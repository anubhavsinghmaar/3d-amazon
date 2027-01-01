// The explorer: a Crayon Humans character with a helmet, pack and chest unit added here.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { reach } from '../rig.js'

const ease = (k, dt) => 1 - Math.exp(-k * dt)
const a = new T.Vector3(), b = new T.Vector3(), up = new T.Vector3(0, 1, 0), n = new T.Vector3(), q = new T.Quaternion(), w = new T.Quaternion()

export async function loadExplorer() {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/explorer.glb')
  return new Explorer(gltf)
}
class Explorer {
  yaw = 0
  sink = 0
  lift = [0, 0]
  hold = [null, null] // where each planted foot stays
  slip = [new T.Vector2(), new T.Vector2()]
  blink = 2
  air = 0
  greet = 0
  constructor({ scene, animations }) {
    this.body = scene
    const bones = (this.bones = {}), faces = (this.faces = [])
    scene.traverse((o) => {
      if (o.isBone) bones[o.name] = o
      if (!o.isMesh) return
      o.frustumCulled = false
      o.receiveShadow = true
      o.castShadow = !/lash|brow|eye|cornea|tear|teeth|tongue/i.test(o.name)
      if (o.morphTargetDictionary) faces.push(o)
      if (/hightop|shoes02/i.test(o.name)) o.material.color.multiplyScalar(0.45)
      if (/hair/i.test(o.name)) o.material.color.setRGB(2.5, 2.1, 1.9) // her strands are stored very dark
    })
    this.mixer = new T.AnimationMixer(scene)
    this.act = Object.fromEntries(animations.map((c) => [c.name.split('_')[0], this.mixer.clipAction(c)]))
    for (const k of Object.values(this.act)) k.play().setEffectiveWeight(0)
    this.pace = Object.fromEntries(['Walk', 'Jog', 'Sprint'].map((k) => [k, this.measure(k)]))
    this.act.Idle.setEffectiveWeight(1)
    this.mixer.setTime(0)
    scene.updateMatrixWorld(true)
    this.soles = ['l', 'r'].map((s) => bones['foot_' + s].getWorldPosition(new T.Vector3()).y)
    this.equip()
  }
  // Ground speed of a clip that walks on the spot: how fast the lower foot travels back.
  measure(name) {
    const act = this.act[name], clip = act.getClip(), feet = ['ball_l', 'ball_r'].map((k) => this.bones[k]), steps = 40, speeds = []
    for (const k of Object.values(this.act)) k.setEffectiveWeight(k === act ? 1 : 0)
    let old
    for (let i = 0; i <= steps; i++) {
      act.time = (i / steps) * clip.duration
      this.mixer.update(0)
      this.body.updateMatrixWorld(true)
      const now = feet.map((f) => f.getWorldPosition(new T.Vector3())), low = now[0].y < now[1].y ? 0 : 1
      if (old) speeds.push(((old[low].z - now[low].z) * steps) / clip.duration)
      old = now
    }
    act.setEffectiveWeight(0).time = 0
    return speeds.sort((x, y) => x - y)[Math.floor(speeds.length * 0.55)]
  }
  equip() {
    const shell = new T.MeshStandardMaterial({ color: 0xd6d9d4, roughness: 0.45, metalness: 0.1 }), dark = new T.MeshStandardMaterial({ color: 0x23282d, roughness: 0.6, metalness: 0.3 }), orange = new T.MeshStandardMaterial({ color: 0xe8702a, roughness: 0.5 })
    const light = (c, k) => new T.MeshStandardMaterial({ color: 0x0a0d10, emissive: c, emissiveIntensity: k, roughness: 0.3 })
    const cyan = light(0x5ff5e6, 2.2), amber = light(0xffa040, 2)
    const on = (bone, parts) => {
      const g = new T.Group()
      for (const [geo, mat, x, y, z, rx = 0] of parts) {
        const m = new T.Mesh(geo, mat)
        m.position.set(x, y, z)
        m.rotation.x = rx
        m.castShadow = !mat.transparent
        m.receiveShadow = true
        g.add(m)
      }
      this.body.add(g)
      g.updateMatrixWorld(true)
      this.bones[bone].attach(g)
      return g
    }
    const box = (x, y, z, r = 0.02) => new RoundedBoxGeometry(x, y, z, 3, r), ring = (r, t) => new T.TorusGeometry(r, t, 12, 56)
    const head = this.bones.head.getWorldPosition(new T.Vector3()), chest = this.bones.spine_05.getWorldPosition(new T.Vector3()), flat = Math.PI / 2
    const hx = head.x, hy = head.y + 0.095, hz = head.z + 0.035
    const glass = new T.MeshStandardMaterial({ color: 0xbfe9ff, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.13, depthWrite: false, envMapIntensity: 2 })
    this.helmet = on('head', [
      [new T.SphereGeometry(0.2, 48, 32, 0, Math.PI * 2, 0, 2.46), glass, hx, hy, hz],
      [new T.SphereGeometry(0.204, 40, 24, Math.PI + 0.35, Math.PI - 0.7, 0.3, 2.1), shell, hx, hy, hz], // the back of the helmet
      [ring(0.13, 0.019), dark, hx, hy - 0.158, hz, flat], [ring(0.137, 0.006), orange, hx, hy - 0.14, hz, flat],
    ])
    const face = new T.PointLight(0xffe2c4, 0.14, 0.7, 2)
    face.position.set(hx, hy + 0.06, hz + 0.19)
    this.body.add(face)
    face.updateMatrixWorld(true)
    this.bones.head.attach(face)
    const cx = chest.x, pz = chest.z - 0.2, py = chest.y - 0.03
    on('spine_05', [
      [box(0.3, 0.42, 0.13, 0.035), shell, cx, py, pz], [box(0.24, 0.1, 0.15, 0.03), dark, cx, py - 0.2, pz], [box(0.31, 0.03, 0.135, 0.01), orange, cx, py + 0.1, pz],
      [new T.CapsuleGeometry(0.04, 0.26, 6, 16), dark, cx - 0.17, py - 0.02, pz], [new T.CapsuleGeometry(0.04, 0.26, 6, 16), dark, cx + 0.17, py - 0.02, pz],
      [box(0.012, 0.2, 0.01, 0.004), cyan, cx - 0.07, py - 0.02, pz - 0.064], [box(0.012, 0.2, 0.01, 0.004), cyan, cx + 0.07, py - 0.02, pz - 0.064],
    ])
    const a0 = new T.Raycaster(new T.Vector3(cx, chest.y + 0.01, chest.z + 0.6), new T.Vector3(0, 0, -1)), chestMesh = []
    this.body.traverse((o) => o.isSkinnedMesh && /^chest/.test(o.name) && chestMesh.push(o))
    const front = (a0.intersectObjects(chestMesh, false)[0]?.point.z ?? chest.z + 0.17) + 0.012, cy = chest.y - 0.02 // also covers small gaps the export leaves in the plate
    on('spine_05', [
      [box(0.3, 0.13, 0.05, 0.02), dark, cx, cy, front], [box(0.085, 0.05, 0.01, 0.004), cyan, cx - 0.048, cy + 0.01, front + 0.024],
      ...[0, 1, 2].map((i) => [new T.CylinderGeometry(0.008, 0.008, 0.012, 16), i ? amber : orange, cx + 0.03 + i * 0.028, cy + 0.01, front + 0.024, flat]),
      [box(0.26, 0.012, 0.01, 0.003), orange, cx, cy - 0.044, front + 0.024],
    ])
    const fill = new T.PointLight(0xbfd4ff, 2.4, 5, 1.6) // keeps her readable against the dark
    fill.position.set(0.5, 2.3, -1.2)
    this.body.add(fill)
    this.lamp = new T.SpotLight(0xe6f4ff, 0, 34, 0.55, 0.7, 1.4)
    this.lamp.position.set(0, 1.72, 0.25)
    this.lamp.target.position.set(0, 0.5, 8)
    this.body.add(this.lamp, this.lamp.target)
  }
  place(x, y, z, yaw) { this.body.position.set(x, y, z); this.yaw = yaw; this.body.rotation.y = yaw }
  // speed on the ground, height above it and a ground(x, z) to stand on.
  update(dt, time, speed, air, rise, ground) {
    const { act, pace, body, bones } = this, set = (k, v) => act[k].setEffectiveWeight(v)
    this.air += ((air ? 1 : 0) - this.air) * ease(air ? 14 : 9, dt)
    this.greet = Math.max(0, speed > 0.2 || air ? this.greet - dt * 4 : this.greet)
    const go = Math.min(1, speed / 0.9), jog = T.MathUtils.smoothstep(speed, pace.Walk * 1.35, pace.Jog), run = T.MathUtils.smoothstep(speed, pace.Jog * 1.1, pace.Sprint * 0.95)
    const land = 1 - this.air, move = { Walk: (1 - jog) * go, Jog: jog * (1 - run), Sprint: run }
    const wave = Math.min(1, this.greet) * land
    set('Idle', (1 - go) * land * (1 - wave)); set('Greeting', wave); set('Jump', this.air)
    // The gaits share one stride, so their feet agree while they blend.
    const own = pace.Walk * move.Walk + pace.Jog * move.Jog + pace.Sprint * move.Sprint, len = ['Walk', 'Jog', 'Sprint'].reduce((s, k) => s + act[k].getClip().duration * move[k], 0)
    if (own > 0.01) this.phase = ((this.phase ?? 0) + (dt * Math.min(1.7, Math.max(0.55, speed / (own / go)))) / (len / go)) % 1
    for (const k of ['Walk', 'Jog', 'Sprint']) set(k, move[k] * land), (act[k].timeScale = 0), (act[k].time = (this.phase ?? 0) * act[k].getClip().duration)
    act.Jump.timeScale = 0
    act.Jump.time = act.Jump.getClip().duration * T.MathUtils.clamp(0.47 - rise * 0.03, 0.34, 0.62)
    if (this.greet > 0) this.greet = act.Greeting.time > act.Greeting.getClip().duration - 0.5 ? Math.max(0, this.greet - dt * 2.5) : this.greet
    this.mixer.update(dt)

    this.blink -= dt
    const shut = Math.max(0, 1 - Math.abs(this.blink + 0.07) / 0.07)
    if (this.blink < -0.14) this.blink = 1.5 + Math.random() * 4
    for (const f of this.faces) for (const [k, i] of Object.entries(f.morphTargetDictionary)) f.morphTargetInfluences[i] = /Blink/.test(k) ? shut : 0.14 + 0.25 * wave

    body.rotation.y = this.yaw
    body.updateMatrixWorld(true)
    // Each sole goes to the ground under it; the hips come down for the lower one.
    const base = body.position.y, feet = ['l', 'r'].map((s) => bones['foot_' + s]), at = feet.map((f) => f.getWorldPosition(new T.Vector3()))
    at.forEach((p, i) => {
      const planted = !air && p.y - base - this.soles[i] < 0.05, s = this.slip[i]
      if (planted) {
        this.hold[i] ??= new T.Vector2(p.x + s.x, p.z + s.y)
        s.set(this.hold[i].x - p.x, this.hold[i].y - p.z)
        if (s.length() > 0.22) (this.hold[i] = null), s.setLength(0.22)
      } else (this.hold[i] = null), s.multiplyScalar(1 - ease(12, dt))
      p.x += s.x
      p.z += s.y
    })
    const want = at.map((p) => (air ? 0 : T.MathUtils.clamp(ground(p.x, p.z) - base, -0.4, 0.45)))
    for (const i of [0, 1]) this.lift[i] += (want[i] - this.lift[i]) * ease(16, dt)
    this.sink += (Math.min(0, this.lift[0], this.lift[1]) - this.sink) * ease(12, dt)
    bones.pelvis.getWorldPosition(a)
    a.y += this.sink
    bones.pelvis.position.copy(bones.pelvis.parent.worldToLocal(a))
    bones.pelvis.updateWorldMatrix(false, true)
    feet.forEach((f, i) => {
      const s = 'lr'[i], keep = f.getWorldQuaternion(new T.Quaternion())
      reach(bones['thigh_' + s], bones['calf_' + s], f, b.copy(at[i]).setY(at[i].y + this.lift[i]))
      // Put the sole back flat, then tilt it with the slope while it is down.
      const down = 1 - T.MathUtils.smoothstep(at[i].y - base - this.soles[i], 0.01, 0.09), e = 0.12, { x, z } = at[i]
      n.set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize()
      q.setFromUnitVectors(up, n).slerp(w.identity(), 1 - down)
      f.parent.getWorldQuaternion(w).invert()
      f.quaternion.copy(w.multiply(q.multiply(keep)))
      f.updateWorldMatrix(false, true)
    })
  }
}
