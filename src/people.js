// JS and AS: bodies, hair and clothes from Humanoit, motion capture from the three.js soldier.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { reach, turn } from './rig.js'
import { height, clamp } from './world.js'

const UP = new T.Vector3(0, 1, 0), v = new T.Vector3(), u = new T.Vector3(), s = new T.Vector3(), q = new T.Quaternion(), e = new T.Quaternion(), flat = new T.Quaternion()
const damp = (k, dt) => 1 - Math.exp(-k * dt)
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x))

class Person {
  pos = new T.Vector3()
  vel = new T.Vector2()
  yaw = 0
  gaze = [0, 0]
  lift = [0, 0]
  slip = [new T.Vector2(), new T.Vector2()] // how far each planted foot is held from where the clip puts it
  hold = [null, null]
  sink = 0
  phase = 0
  blink = 2
  look = null // a world point worth looking at
  constructor(name, gltf, seed) {
    this.name = name
    this.body = gltf.scene
    this.seed = seed
    const bones = {}, faces = []
    let info
    this.body.traverse((o) => {
      if (o.userData.Walk) info = o.userData
      if (o.isBone) bones[o.name.replace('mixamorig', '')] = o
      if (!o.isMesh) return
      o.castShadow = !/lash|brow|eye/i.test(o.name + o.material.name)
      o.receiveShadow = true
      o.material.shadowSide = T.BackSide // thin cloth would stripe itself otherwise
      o.frustumCulled = false
      if (o.morphTargetDictionary) faces.push(o)
      if (o.material.alphaTest) o.material.alphaToCoverage = true
      o.material.envMapIntensity = 0.7
    })
    Object.assign(this, { bones, faces, info })
    this.mixer = new T.AnimationMixer(this.body)
    this.act = Object.fromEntries(gltf.animations.map((a) => [a.name, this.mixer.clipAction(a).play()]))
    this.legs = ['Left', 'Right'].map((k) => ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map((j) => bones[k + j]))
    this.tail = [1, 2, 3].map((i) => bones['Tail' + i]).filter(Boolean).map((bone) => ({ bone, tip: new T.Vector3(), old: new T.Vector3(), rest: bone.quaternion.clone() }))
    this.act.Idle.time = seed * 1.3
  }
  face(key, value) {
    for (const m of this.faces) if (key in m.morphTargetDictionary) m.morphTargetInfluences[m.morphTargetDictionary[key]] = value
  }
  place(x, z, yaw) {
    this.pos.set(x, height(x, z), z)
    this.yaw = yaw
    this.fresh = true
  }
  update(dt, t) {
    const speed = this.vel.length(), { Walk, Run } = this.info
    if (speed > 0.15) this.yaw += wrap(Math.atan2(this.vel.x, this.vel.y) - this.yaw) * damp(9, dt)
    // Blend by speed. Walk and run share one stride phase, so feet never fight, and the stride covers the ground exactly.
    const run = clamp((speed - Walk.speed * 1.25) / (Run.speed - Walk.speed * 1.25), 0, 1), go = clamp(speed / 0.7, 0, 1)
    this.phase = (this.phase + (dt * speed) / (Walk.speed * Walk.length * (1 - run) + Run.speed * Run.length * run)) % 1
    this.act.Idle.setEffectiveWeight(1 - go)
    for (const [k, w] of [['Walk', go * (1 - run)], ['Run', go * run]]) {
      this.act[k].setEffectiveWeight(w).setEffectiveTimeScale(0)
      this.act[k].time = this.phase * this.info[k].length
    }
    this.mixer.update(dt)
    const ground = Math.max(this.pos.y, -1.1)
    this.body.rotation.y = this.yaw
    this.body.position.set(this.pos.x, ground - this.info.sole + 0.004, this.pos.z)
    this.body.updateWorldMatrix(true, true)

    // Feet meet the slope: lower the hips to the deeper foot, then bend each leg to its own ground.
    const still = this.fresh ? 1 : damp(14, dt)
    this.legs.forEach(([, , foot], i) => {
      foot.getWorldPosition(v)
      this.lift[i] += (clamp(height(v.x, v.z) - this.pos.y, -0.32, 0.32) - this.lift[i]) * still
    })
    this.sink += (Math.min(0, ...this.lift) - this.sink) * still
    this.body.position.y += this.sink
    this.body.updateWorldMatrix(true, true)
    this.legs.forEach(([thigh, shin, foot, toe], i) => {
      foot.getWorldPosition(v)
      v.y += this.lift[i] - this.sink
      // A foot on the ground stays where it landed until the clip lifts it.
      toe.getWorldPosition(u)
      const slip = this.slip[i], down = !this.fresh && speed > 0.15 && u.y - this.body.position.y < 0.045
      if (down) {
        this.hold[i] ??= new T.Vector2(u.x + slip.x, u.z + slip.y)
        slip.set(this.hold[i].x - u.x, this.hold[i].y - u.z)
        if (slip.length() > 0.14) this.hold[i].set(u.x, u.z).add(slip.setLength(0.14))
      } else {
        this.hold[i] = null
        slip.multiplyScalar(this.fresh ? 0 : 1 - damp(14, dt))
      }
      v.x += slip.x
      v.z += slip.y
      foot.getWorldQuaternion(flat)
      reach(thigh, shin, foot, v)
      foot.getWorldQuaternion(q)
      turn(foot, e.copy(flat).multiply(q.invert()))
      foot.getWorldPosition(v); toe.getWorldPosition(u)
      // A planted sole lies along the hill; a swinging one stays as captured.
      const planted = clamp(1 - (u.y - height(u.x, u.z) - 0.06) / 0.08, 0, 1)
      s.set(height(v.x - 0.1, v.z) - height(v.x + 0.1, v.z), 0.2, height(v.x, v.z - 0.1) - height(v.x, v.z + 0.1)).normalize()
      turn(foot, e.setFromUnitVectors(UP, s).slerp(q.identity(), 1 - planted * 0.85))
    })

    // Head and eyes: glance about, or turn to whatever holds their attention.
    let gy = 0.35 * Math.sin(t * 0.31 + this.seed) * Math.sin(t * 0.17 + this.seed * 2), gp = 0.06 * Math.sin(t * 0.23 + this.seed)
    if (this.look) {
      this.bones.Head.getWorldPosition(v)
      u.subVectors(this.look, v)
      const a = wrap(Math.atan2(u.x, u.z) - this.yaw)
      if (Math.abs(a) < 1.9) (gy = clamp(a, -1.05, 1.05)), (gp = clamp(-Math.atan2(u.y, Math.hypot(u.x, u.z)), -0.4, 0.4))
    }
    this.gaze[0] += (gy - this.gaze[0]) * damp(4, dt)
    this.gaze[1] += (gp - this.gaze[1]) * damp(4, dt)
    for (const [bone, k] of [[this.bones.Spine2, 0.15], [this.bones.Neck, 0.35], [this.bones.Head, 0.5]]) {
      turn(bone, q.setFromAxisAngle(UP, this.gaze[0] * k))
      turn(bone, q.setFromAxisAngle(s.set(Math.cos(this.yaw + this.gaze[0]), 0, -Math.sin(this.yaw + this.gaze[0])), this.gaze[1] * k))
    }
    this.blink -= dt
    if (this.blink < -0.16) this.blink = 1.6 + Math.random() * 3.6
    const shut = this.blink < 0 ? Math.sin((-this.blink / 0.16) * Math.PI) : 0
    this.face('eyeBlinkLeft', shut); this.face('eyeBlinkRight', shut)
    const smile = 0.16 + 0.14 * Math.sin(t * 0.13 + this.seed * 3)
    this.face('mouthSmileLeft', smile); this.face('mouthSmileRight', smile)
    this.face('browInnerUp', 0.12 + 0.1 * Math.sin(t * 0.4 + this.seed))

    // Ponytail: each bone chases its own swinging tip.
    for (const k of this.tail) {
      k.bone.quaternion.copy(k.rest)
      k.bone.updateWorldMatrix(false, true)
      k.bone.getWorldPosition(v)
      k.bone.localToWorld(u.set(0, -0.11, 0))
      if (this.fresh || k.tip.distanceToSquared(u) > 1) k.tip.copy(u), k.old.copy(u)
      s.copy(k.tip).sub(k.old).multiplyScalar(Math.exp(-3.2 * dt))
      k.old.copy(k.tip)
      k.tip.add(s).addScaledVector(s.subVectors(u, k.tip), damp(7, dt))
      k.tip.y -= 2.2 * dt * dt
      k.tip.sub(v).setLength(0.11)
      const lag = k.tip.angleTo(u.sub(v)) // stays clear of the back and the hat
      q.setFromUnitVectors(u.normalize(), s.copy(k.tip).normalize()).slerp(e.identity(), lag > 0.6 ? 1 - 0.6 / lag : 0)
      turn(k.bone, q)
      k.tip.add(v)
    }
    this.fresh = false
  }
}

export async function buildPeople(scene) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  return Promise.all(['JS', 'AS'].map(async (name, i) => {
    const p = new Person(name, await loader.loadAsync(`/${name.toLowerCase()}.glb`), 1 + i * 2.7)
    scene.add(p.body)
    return p
  }))
}
