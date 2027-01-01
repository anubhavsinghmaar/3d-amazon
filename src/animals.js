import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { animals, sculpt } from './sculpt.js'
import { jungle } from './materials.js'
import { riverX, riverW, pathX, height, rng, mix, smooth } from './world.js'

const coats = [
  // Fur: fine streaks running back along the body.
  'float fur=jn(vRest*vec3(260.,260.,45.))*.5+jn(vRest*vec3(90.,90.,22.))*.5; diffuseColor.rgb*=mix(.62+.76*fur,1.,vGloss);',
  // Rosettes on the flanks, solid spots on head and legs.
  `float fur=jn(vRest*vec3(260.,260.,60.)); vec2 q=vec2(atan(vRest.x,vRest.y-.5)*1.5,vRest.z)*9.; float solid=max(smoothstep(.36,.46,vRest.z),smoothstep(.4,.3,vRest.y)); q*=1.+solid*.9;
   q+=.35*vec2(jn(vec3(q,1.)),jn(vec3(q,8.))); vec2 c=floor(q); float near=9.; vec2 cell=c;
   for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){vec2 o=c+vec2(i,j);float l=length(q-o-.25-.5*vec2(jh(vec3(o,2.)),jh(vec3(o,5.))));if(l<near){near=l;cell=o;}}
   float ring=smoothstep(.5,.43,near)*mix(smoothstep(.2,.29,near),1.,solid); ring*=mix(smoothstep(.22,.4,jn(vec3(q*2.3,3.))),1.,solid); ring*=mix(1.,smoothstep(.36,.28,near),solid);
   diffuseColor.rgb*=mix(1.-.22*smoothstep(.3,.2,near)*(1.-solid),1.,vGloss); diffuseColor.rgb=mix(diffuseColor.rgb*(.72+.5*fur),vec3(.012,.009,.007),ring*.95*(1.-vGloss)*smoothstep(-1.3,-1.2,vRest.z)*smoothstep(.69,.63,vRest.z));`,
  // Rows of scutes.
  'vec2 q=vRest.xz*vec2(34.,26.); vec2 f=abs(fract(q)-.5); float sc=smoothstep(.5,.36,max(f.x,f.y)); diffuseColor.rgb*=mix((.35+.85*sc)*(.7+.6*jn(vec3(floor(q),1.))),1.,vGloss>.7?1.:0.);',
  // Poison-frog blotches.
  'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.01,.01,.014),smoothstep(.56,.62,jn(vRest*190.+3.)));',
]
function creature(name, time) {
  const spec = animals[name], s = sculpt(spec), g = new T.BufferGeometry()
  for (const [k, size] of [['position', 3], ['normal', 3], ['color', 3], ['limb', 4]]) g.setAttribute(k, new T.Float32BufferAttribute(s[k], size))
  g.setIndex(s.index)
  return (pose = {}) => {
    const u = { time, gait: { value: 0 }, nod: { value: 0 }, sway: { value: 0 }, breath: { value: 0.0025 }, ...pose }
    const coat = coats[spec.pattern ?? 0]
    const install = (m) => {
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u)
        sh.vertexShader = 'uniform float time,gait,nod,sway,breath; attribute vec4 limb; varying vec3 vRest; varying float vGloss;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vRest=position; vGloss=limb.w; float ph=6.2832*(gait+limb.x),stride=step(1e-4,gait);
          transformed.z+=stride*sin(ph)*.17*limb.z; transformed.y+=stride*max(0.,cos(ph))*.07*limb.z*limb.z;
          transformed+=normalize(position+vec3(0.,.01,0.))*breath*sin(time*2.1)*(1.-limb.z);
          float bend=nod*smoothstep(.16,.46,position.z)*step(.3,position.y); // the head pivots at the shoulders
          vec2 neck=transformed.yz-vec2(.45,.2); transformed.yz=vec2(.45,.2)+vec2(neck.x*cos(bend)-neck.y*sin(bend),neck.x*sin(bend)+neck.y*cos(bend));
          transformed.x+=sway*sin(time*1.6+position.z*3.5)*smoothstep(0.,-1.,position.z);`)
        sh.fragmentShader = 'varying vec3 vRest; varying float vGloss;\n' + sh.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n' + coat)
          .replace('#include <lights_physical_fragment>', 'roughnessFactor=mix(roughnessFactor,.12,vGloss);\n#include <lights_physical_fragment>')
      }
      m.customProgramCacheKey = () => 'animal' + (spec.pattern ?? 0)
      return m
    }
    const mesh = new T.Mesh(g, jungle(install(new T.MeshStandardMaterial({ vertexColors: true, roughness: name === 'caiman' ? 0.35 : 0.85 })), 'pelt'))
    mesh.customDepthMaterial = install(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }))
    mesh.castShadow = mesh.receiveShadow = true
    return Object.assign(mesh, { u, name })
  }
}

export async function buildAnimals(scene, flora, time) {
  const r = rng(77), moves = [], up = new T.Vector3(0, 1, 0), p = new T.Vector3(), q = new T.Vector3()
  const add = (o) => (scene.add(o), o)
  const makers = {}
  const make = (name, pose) => (makers[name] ??= creature(name, time))(pose)
  const away = (o, far) => (eye) => (o.visible = o.position.distanceToSquared(eye) < far * far)

  // Low lianas slung across the river, for everything that climbs.
  const span = (z, clear) => {
    const side = (s) => flora.canopy.filter((t) => Math.sign(t.x - riverX(t.z)) === s).sort((a, b) => Math.hypot(a.x - riverX(z), (a.z - z) * 1.6) - Math.hypot(b.x - riverX(z), (b.z - z) * 1.6))[0]
    const a = side(-1), b = side(1), A = new T.Vector3(a.x, a.y + 9, a.z), B = new T.Vector3(b.x, b.y + 9.6, b.z)
    const sag = (A.y + B.y) / 2 - clear
    const curve = new T.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => A.clone().lerp(B, i / 12).add(p.set((r() - 0.5) * 0.3, -sag * 4 * (i / 12) * (1 - i / 12) + (r() - 0.5) * 0.15, (r() - 0.5) * 0.3))))
    const rope = add(new T.Mesh(new T.TubeGeometry(curve, 90, 0.038, 8), flora.rope))
    const uv = rope.geometry.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 40)
    rope.castShadow = rope.receiveShadow = true
    return curve
  }
  const sit = (o, curve, t, turn = 0, lift = 0) => {
    curve.getPointAt(t, o.position)
    o.position.y += lift
    curve.getTangentAt(t, q)
    o.rotation.set(0, Math.atan2(q.x, q.z) + turn, 0)
    return o
  }

  const first = span(22, 3.4)
  const sloth = add(sit(make('sloth', { breath: { value: 0.004 } }), first, 0.5))
  sloth.scale.setScalar(1.15)
  moves.push((t) => sit(sloth, first, 0.5 + 0.06 * Math.sin(t * 0.012))) // about two centimetres a second

  const second = span(4, 3.3)
  for (const [t, turn] of [[0.47, -1.35], [0.5, -1.8], [0.58, 1.3]]) {
    const bird = add(sit(make('toucan'), second, t, turn, 0.035)), yaw = bird.rotation.y, k = r() * 9
    bird.scale.setScalar(1.15)
    moves.push((s) => (bird.rotation.y = yaw + 0.3 * Math.round(Math.sin(s * 0.4 + k) * 1.4) * smooth(-0.9, 0, Math.sin(s * 0.9 + k))))
  }

  const third = span(-12, 4.3)
  for (const [t, size] of [[0.4, 1], [0.49, 0.8], [0.62, 1.05]]) {
    const ape = add(sit(make('monkey'), third, t)), k = r() * 9, yaw = ape.rotation.y
    ape.scale.setScalar(size)
    ape.rotation.order = 'YXZ'
    moves.push((s) => ape.rotation.set(0.1 * Math.sin(s * 1.1 + k), yaw + 0.15 * Math.sin(s * 0.3 + k), 0.24 * Math.sin(s * 1.7 + k) * (0.5 + 0.5 * Math.sin(s * 0.23 + k))))
  }

  { // Emerald boa coiled round the last one.
    const curve = span(-27, 2.9), turns = 5, side = new T.Vector3(), lift = new T.Vector3(), pts = []
    for (let i = 0; i <= 120; i++) {
      const f = i / 120, a = f * turns * 6.2832, t = 0.47 + 0.055 * f, out = 0.085 + 0.02 * Math.sin(f * 9) + 0.17 * smooth(0.9, 1, f)
      curve.getPointAt(t, p); curve.getTangentAt(t, q)
      side.crossVectors(q, up).normalize(); lift.crossVectors(side, q)
      pts.push(p.clone().addScaledVector(side, Math.cos(a) * out).addScaledVector(lift, Math.sin(a) * out))
    }
    const path = new T.CatmullRomCurve3(pts), n = 420, sides = 12, g = new T.TubeGeometry(path, n, 1, sides), pos = g.attributes.position
    for (let i = 0; i <= n; i++) { // taper to neck and tail
      const f = i / n, w = 0.046 * Math.min(1, 0.12 + f * 4) * mix(1, 0.5, smooth(0.86, 0.97, f)) + 0.016 * smooth(0.965, 0.98, f) * smooth(1.003, 0.988, f)
      path.getPointAt(f, p)
      for (let j = 0; j <= sides; j++) {
        const v = i * (sides + 1) + j
        pos.setXYZ(v, p.x + (pos.getX(v) - p.x) * w, p.y + (pos.getY(v) - p.y) * w, p.z + (pos.getZ(v) - p.z) * w)
      }
    }
    const skin = new T.MeshStandardMaterial({ color: '#2f8f2a', roughness: 0.34 })
    skin.onBeforeCompile = (s) => {
      s.vertexShader = 'varying vec2 vS;\n' + s.vertexShader.replace('void main() {', 'void main() { vS=uv;')
      s.fragmentShader = 'varying vec2 vS;\n' + s.fragmentShader.replace('#include <color_fragment>', `vec2 q=vS*vec2(520.,26.); q.x+=.5*mod(floor(q.y),2.); vec2 f=fract(q)-.5; diffuseColor.rgb*=.55+.65*smoothstep(.55,.2,length(f));
        float bar=smoothstep(.72,.9,sin(vS.x*240.)+.35*sin(vS.y*12.57)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.78,.6),bar*smoothstep(.97,.95,vS.x));`)
    }
    const boa = add(new T.Mesh(g, jungle(skin, 'pelt')))
    boa.castShadow = boa.receiveShadow = true
    const e = new T.Mesh(new T.SphereGeometry(0.008, 10, 8), new T.MeshStandardMaterial({ color: '#c9a521', roughness: 0.1 })), head = path.getPointAt(0.984)
    path.getTangentAt(0.984, q)
    side.crossVectors(q, up).normalize()
    for (const s of [-1, 1]) add(e.clone()).position.copy(head).addScaledVector(side, s * 0.03).addScaledVector(up, 0.016)
  }

  // Capybaras resting and grazing where the trail meets the pool.
  for (const [z, off, turn, size] of [[-37.5, 1.3, -2, 1], [-39.4, 1.9, -1.1, 1.08], [-38.6, 0.5, -0.4, 0.62], [-35.6, 1.5, 2.5, 0.95]]) {
    const o = add(make('capybara')), x = riverX(z) + riverW(z) + off, k = r() * 9
    o.scale.setScalar(size * 1.1)
    o.position.set(x, height(x, z) - 0.01, z)
    o.rotation.y = turn
    moves.push((t) => (o.u.nod.value = 0.8 * smooth(-0.1, 0.5, Math.sin(t * 0.21 + k)) + 0.02 * Math.sin(t * 7 + k)))
  }

  { // A jaguar pacing the game trail on the far bank.
    const cat = add(make('jaguar')), at = (z) => riverX(z) - riverW(z) - 2.9
    let z = -6, dir = 1, yaw = 0
    moves.push((t, eye, dt) => {
      const pause = smooth(0.75, 0.9, Math.sin(t * 0.17)), pace = 0.85 * (1 - pause)
      z += dir * pace * dt
      if (z > 24) dir = -1
      if (z < -34) dir = 1
      const want = Math.atan2(at(z + dir * 0.5) - at(z), dir * 0.5)
      yaw += Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * Math.min(1, dt * 1.5)
      const x = at(z)
      cat.position.set(x, height(x, z), z)
      cat.rotation.set(Math.atan2(height(x - Math.sin(yaw) * 0.4, z - Math.cos(yaw) * 0.4) - height(x + Math.sin(yaw) * 0.4, z + Math.cos(yaw) * 0.4), 0.8), yaw, 0, 'YXZ')
      if (pace > 0.05) cat.u.gait.value = ((cat.u.gait.value + (pace * dt) / 0.95) % 1) || 0.001
      cat.u.nod.value = 0.12 + 0.05 * Math.sin(t * 2)
    })
  }

  { // A caiman idling with only its back and eyes showing.
    const o = add(make('caiman', { sway: { value: 0.07 } }))
    o.scale.setScalar(1.25)
    moves.push((t) => {
      const z = -24 + 9 * Math.sin(t * 0.021), x = riverX(z) + 1.1 * Math.sin(t * 0.05)
      o.position.set(x, -0.085 + 0.012 * Math.sin(t * 0.8), z)
      o.rotation.y = Math.PI / 2 - 1.3 + 0.35 * Math.sin(t * 0.07)
    })
  }

  const o = new T.Object3D(), c = new T.Color()
  const crowd = (mesh, n) => {
    const m = new T.InstancedMesh(mesh.geometry, mesh.material, n)
    m.customDepthMaterial = mesh.customDepthMaterial
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    return add(m)
  }
  { // Poison dart frogs beside the trail. They hop, then sit.
    const spots = Array.from({ length: 34 }, (_, i) => {
      const z = 38 - i * 2.4 + r(), x = pathX(z) + (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.8)
      return { x, z, k: r() * 20, yaw: r() * 6.28 }
    })
    const frogs = crowd(make('frog', { breath: { value: 0.0006 } }), 12)
    const tones = ['#e0301c', '#f2c414', '#2a7de0', '#3fc06a']
    moves.push((t, eye) => {
      spots.sort((a, b) => (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 - (b.x - eye.x) ** 2 - (b.z - eye.z) ** 2)
      spots.slice(0, 12).forEach((s, i) => {
        const beat = (t + s.k) / 5, n = Math.floor(beat), f = smooth(0, 0.07, beat - n), odd = n % 2, go = odd ? 1 - f : f
        const x = s.x + Math.sin(s.yaw) * 0.3 * go, z = s.z + Math.cos(s.yaw) * 0.3 * go
        o.position.set(x, height(x, z) + 0.11 * 4 * f * (1 - f), z)
        o.rotation.set(-0.7 * Math.sin(f * 6.283) * 0.6, s.yaw + (odd ? Math.PI : 0), 0, 'YXZ')
        o.scale.setScalar(1.8)
        o.updateMatrix()
        frogs.setMatrixAt(i, o.matrix)
        frogs.setColorAt(i, c.set(tones[Math.floor(s.k) % 4]))
      })
      frogs.instanceMatrix.needsUpdate = frogs.instanceColor.needsUpdate = true
    })
  }
  { // Leafcutter ants crossing the trail, laden one way and empty the other.
    const n = 300, ants = crowd(make('ant', { breath: { value: 0 } }), n), leaf = new T.CircleGeometry(0.0125, 7, 0, 4.4)
    const leaves = add(new T.InstancedMesh(leaf, new T.MeshStandardMaterial({ color: '#4f8f22', side: T.DoubleSide, roughness: 0.6 }), n))
    leaves.frustumCulled = false
    const list = Array.from({ length: n }, () => [r(), 0.032 + r() * 0.014, r()]), lane = (x) => 27 + 0.35 * Math.sin(x * 1.3) + 0.08 * Math.sin(x * 5)
    const mid = pathX(27)
    moves.push((t, eye) => {
      if (!(ants.visible = leaves.visible = Math.hypot(eye.x - mid, eye.z - 27) < 14)) return
      list.forEach(([a, v, b], i) => {
        const laden = i % 2, f = (a + (t * v) / 6) % 1, x = mid + (laden ? f - 0.5 : 0.5 - f) * 6, z = lane(x) + (laden ? 0.03 : -0.03) + (b - 0.5) * 0.045
        const dir = laden ? 1 : -1
        o.position.set(x, height(x, z) + 0.001, z)
        o.rotation.set(0, Math.atan2(dir, (lane(x + 0.02 * dir) - lane(x)) / 0.02) + 0.2 * Math.sin(t * 9 + a * 50), 0)
        o.scale.setScalar(1.6)
        o.updateMatrix()
        ants.setMatrixAt(i, o.matrix)
        o.position.y += 0.026
        o.rotation.y += Math.PI / 2
        o.rotation.z = 0.35 * (b - 0.5)
        o.scale.setScalar(laden ? 1 + b * 0.6 : 0)
        o.updateMatrix()
        leaves.setMatrixAt(i, o.matrix)
      })
      ants.instanceMatrix.needsUpdate = leaves.instanceMatrix.needsUpdate = true
    })
  }
  { // Small shoals holding against the current.
    const fish = crowd(make('fish'), 60)
    for (let i = 0; i < 60; i++) fish.setColorAt(i, c.set(['#ffffff', '#b9c9a8', '#ffc890'][i % 3]))
    const list = Array.from({ length: 60 }, (_, i) => [[18, 3, -16, -33][i % 4], r() * 6.28, r(), r()])
    moves.push((t) => {
      list.forEach(([z0, a, b, d], i) => {
        const z = z0 + 2.2 * Math.sin(a * 3 + t * 0.07) + 1.5 * Math.cos(a + t * 0.11), x = riverX(z) + (b - 0.5) * 2.6 + 0.3 * Math.sin(t * 0.4 + a)
        o.position.set(x, Math.max(-0.5 + d * 0.28, height(x, z) + 0.08), z)
        o.rotation.set(0, Math.PI + 0.25 * Math.sin(t * 0.4 + a) + 0.16 * Math.sin(t * 9 + a * 7), 0)
        o.scale.setScalar(0.16 + 0.13 * b)
        o.scale.x *= 0.55
        o.updateMatrix()
        fish.setMatrixAt(i, o.matrix)
      })
      fish.instanceMatrix.needsUpdate = true
    })
  }

  // Scarlet macaws (the parrot by mirada, from three.js) flying circuits over the river.
  try {
    const { scene: source, animations } = await new GLTFLoader().loadAsync('/macaw.glb')
    source.traverse((m) => {
      if (!m.isMesh) return
      m.geometry.computeVertexNormals()
      m.material.flatShading = false
      m.material.roughness = 0.65
    })
    for (let i = 0; i < 7; i++) {
      const bird = add(source.clone()), mixer = new T.AnimationMixer(bird), a = mixer.clipAction(animations[0]).play()
      a.time = r()
      a.timeScale = 1.15 + r() * 0.3
      bird.scale.setScalar(0.0135)
      bird.traverse((m) => m.isMesh && (m.castShadow = true, m.frustumCulled = false))
      const lag = i < 5 ? i * 0.055 + r() * 0.03 : 3 + i * 0.07, wide = (r() - 0.5) * 2.4, tall = r() * 1.6
      const route = (t, out) => {
        const u = t * 0.14 - lag, z = -8 + 40 * Math.cos(u)
        return out.set(riverX(z) + 3.2 * Math.sin(u) + wide, 6.4 + tall + 1.1 * Math.sin(u * 2) + 0.15 * Math.sin(t * 1.3 + lag * 9), z)
      }
      moves.push((t, eye, dt) => {
        mixer.update(dt)
        route(t, bird.position)
        bird.lookAt(route(t + 0.2, q))
      })
    }
  } catch (e) {
    console.warn('The macaws did not load:', e)
  }

  const sculpted = scene.children.filter((m) => m.u).map((m) => away(m, 75))
  let last = 0
  return (t, eye) => {
    const dt = Math.min(0.1, t - last)
    last = t
    for (const f of moves) f(t, eye, dt)
    for (const f of sculpted) f(eye)
  }
}
