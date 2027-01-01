import * as T from 'three'
import { buildFlora } from './flora.js'
import { buildWater } from './water.js'
import { buildPost } from './post.js'
import { buildMotes, buildLife } from './life.js'
import { buildAnimals } from './animals.js'
import { buildPeople } from './people.js'
import { Trail } from './rig.js'
import { startAudio } from './audio.js'
import { height, pathX, riverX, ROAM, clamp } from './world.js'

const $ = (id) => document.getElementById(id)
const renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' })
renderer.toneMapping = T.NoToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFShadowMap
renderer.shadowMap.autoUpdate = false
renderer.info.autoReset = false

const scene = new T.Scene(), overlay = new T.Scene(), motes = new T.Scene()
const camera = new T.PerspectiveCamera(62, 1, 0.08, 500)
camera.rotation.order = 'YXZ'

const sunDir = new T.Vector3(0.42, 0.86, -0.5).normalize()
const sun = new T.DirectionalLight(0xffe2b4, 9)
sun.castShadow = true
sun.shadow.mapSize.set(3072, 3072)
sun.shadow.camera.layers.enable(1)
sun.shadow.bias = -0.0006
sun.shadow.normalBias = 0.03
const REACH = 46
Object.assign(sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 1, far: 190 })
scene.add(sun, sun.target, new T.HemisphereLight(0xbfd8d0, 0x566a2a, 2.3))

const time = { value: 0 }
const uniforms = {
  tScene: { value: null }, tDepth: { value: null }, res: { value: new T.Vector2() }, time,
  invP: { value: camera.projectionMatrixInverse }, invV: { value: camera.matrixWorld }, projM: { value: camera.projectionMatrix }, viewM: { value: camera.matrixWorldInverse },
  eye: { value: camera.position }, sunDir: { value: sunDir }, sunColor: { value: sun.color.clone().multiplyScalar(4.2) },
  tShadow: { value: null }, shadowM: { value: sun.shadow.matrix },
}

{ // Soft green-and-sky surroundings for the sheen on wet leaves.
  const env = new T.Scene()
  const dome = new T.Mesh(new T.SphereGeometry(5, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 d;void main(){float y=normalize(d).y;vec3 c=mix(vec3(.05,.07,.025),vec3(.16,.22,.09),smoothstep(-.3,.4,y));gl_FragColor=vec4(mix(c,vec3(1.5,1.8,2.),smoothstep(.55,.95,y)),1.);}',
  }))
  env.add(dome)
  const pm = new T.PMREMGenerator(renderer)
  scene.environment = pm.fromScene(env, 0.03).texture
  scene.environmentIntensity = 0.55
}

const post = buildPost(renderer, uniforms)
buildWater(overlay, uniforms)
buildMotes(motes, uniforms)
const life = buildLife(scene)
const flora = await buildFlora(scene, renderer, time, (f, name) => {
  $('bar').style.transform = `scaleX(${f})`
  $('what').textContent = name
})

$('what').textContent = 'Animals'
await new Promise((ok) => setTimeout(ok))
const fauna = await buildAnimals(scene, flora, time)

$('what').textContent = 'JS and AS'
const people = await buildPeople(scene)

// Render scale follows the frame rate, so slower machines lose sharpness and not smoothness.
let quality = 1
const resize = () => {
  const w = innerWidth, h = innerHeight
  const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2e6 / (w * h))) * quality
  renderer.setPixelRatio(ratio)
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  post.resize(Math.floor(w * ratio), Math.floor(h * ratio))
}
addEventListener('resize', resize)
resize()

const player = { pos: new T.Vector3(pathX(34), 0, 34), yaw: 0, pitch: 0.03, vel: new T.Vector2(), stride: 0 }
player.yaw = Math.atan2(player.pos.x - pathX(22), 12) // along the trail
let [lead, mate] = people, eyes = false // eyes: first-person view
const trail = new Trail()
lead.place(player.pos.x - 0.45, 34, player.yaw + Math.PI)
mate.place(player.pos.x + 0.45, 34.2, player.yaw + Math.PI)
const swap = () => {
  ;[lead, mate] = [mate, lead]
  player.pos.copy(lead.pos)
  player.vel.copy(lead.vel)
  trail.points.length = 0
}
const keys = new Set()
let walking = false, audio = null
const typing = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1 }
addEventListener('keydown', (e) => {
  if (!walking) return
  if (typing[e.code]) e.preventDefault()
  if (e.code === 'KeyM' && !e.repeat) audio?.toggle()
  if (e.code === 'KeyC' && !e.repeat) swap()
  if (e.code === 'KeyV' && !e.repeat) eyes = !eyes
  keys.add(e.code)
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => keys.clear())
const enter = (name) => {
  if (lead.name !== name) swap()
  player.pos.copy(lead.pos)
  walking = true
  document.body.classList.add('in')
  try { audio ??= startAudio() } catch (e) { console.warn('No sound:', e) }
  $('view').focus()
  if (matchMedia('(pointer: fine)').matches) $('view').requestPointerLock?.()?.catch?.(() => {}) // dragging still works
}
for (const b of document.querySelectorAll('#start button')) (b.disabled = false), (b.onclick = () => enter(b.value))
const look = (dx, dy, k) => {
  player.yaw -= dx * k
  player.pitch = clamp(player.pitch - dy * k, -1.45, 1.45)
}
const view = $('view'), touches = new Map()
view.addEventListener('pointerdown', (e) => {
  if (!walking) return
  touches.set(e.pointerId, [e.clientX, e.clientY])
  if (e.pointerType === 'mouse' && !document.pointerLockElement) view.requestPointerLock?.()?.catch?.(() => {})
})
addEventListener('pointerup', (e) => touches.delete(e.pointerId))
addEventListener('pointercancel', (e) => touches.delete(e.pointerId))
addEventListener('pointermove', (e) => {
  if (document.pointerLockElement === view) return look(e.movementX, e.movementY, 0.0021)
  const last = touches.get(e.pointerId)
  if (!last) return
  look(e.clientX - last[0], e.clientY - last[1], 0.004)
  touches.set(e.pointerId, [e.clientX, e.clientY])
})

const step = new T.Vector2()
function walk(dt) {
  const on = (...c) => c.some((k) => keys.has(k))
  const f = +(on('KeyW', 'ArrowUp') || touches.size > 1) - +on('KeyS', 'ArrowDown'), s = +on('KeyD', 'ArrowRight') - +on('KeyA', 'ArrowLeft')
  const wade = height(player.pos.x, player.pos.z) < -0.1 ? 0.5 : 1
  step.set(s * Math.cos(player.yaw) - f * Math.sin(player.yaw), -s * Math.sin(player.yaw) - f * Math.cos(player.yaw))
  if (step.lengthSq()) step.normalize().multiplyScalar((on('ShiftLeft', 'ShiftRight') ? 4.6 : 1.9) * wade)
  player.vel.lerp(step, 1 - Math.exp(-dt * 8))
  const here = height(player.pos.x, player.pos.z)
  // Try each axis alone, so walls and trunks are slid along.
  for (const [ax, v] of [['x', player.vel.x], ['z', player.vel.y]]) {
    const next = { x: player.pos.x, z: player.pos.z }
    next[ax] += v * dt
    const y = height(next.x, next.z)
    const steep = (y - here) / Math.max(1e-4, Math.abs(v * dt)) > 1.3
    const bump = flora.trunks.some((t) => Math.hypot(t.x - next.x, t.z - next.z) < t.r && Math.hypot(t.x - next.x, t.z - next.z) < Math.hypot(t.x - player.pos.x, t.z - player.pos.z))
    if (!steep && !bump && y > -1.15 && Math.hypot(next.x, next.z) < ROAM) player.pos[ax] = next[ax]
  }
  const ground = Math.max(height(player.pos.x, player.pos.z), -1.1)
  player.pos.y += (ground - player.pos.y) * (1 - Math.exp(-dt * 12))
  const speed = player.vel.length()
  player.stride += speed * dt * 2.1
  const bob = Math.min(1, speed / 2.3)
  lead.pos.copy(player.pos)
  lead.vel.copy(player.vel)
  trail.drop(player.pos.x, player.pos.z)
  if (eyes) {
    camera.position.set(player.pos.x, player.pos.y + 1.64 + Math.abs(Math.sin(player.stride)) * 0.045 * bob, player.pos.z)
    camera.rotation.set(player.pitch, player.yaw, Math.sin(player.stride) * 0.0035 * bob)
    return
  }
  // Over the shoulder, pulled in when a trunk or the ground is in the way.
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw), cp = Math.cos(player.pitch)
  let far = 2.9
  const at = (d) => q.set(player.pos.x + cy * 0.42 + sy * cp * d, player.pos.y + 1.55 - Math.sin(player.pitch) * d, player.pos.z - sy * 0.42 + cy * cp * d)
  for (let d = 0.5; d < 2.9; d += 0.2) {
    at(d + 0.2)
    if (q.y < height(q.x, q.z) + 0.2 || flora.trunks.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < t.r)) { far = d; break }
  }
  boom += (far - boom) * (1 - Math.exp(-dt * (far < boom ? 18 : 4)))
  camera.position.copy(at(boom))
  camera.rotation.set(player.pitch, player.yaw, 0)
}
let boom = 2.9
function accompany(dt) {
  const gap = trail.points.length ? 1.7 : 0
  step.fromArray(walking ? trail.follow(mate.pos.x, mate.pos.z, gap, 5) : [0, 0])
  mate.vel.lerp(step, 1 - Math.exp(-dt * 7))
  // Side by side is fine, inside each other is not.
  const dx = mate.pos.x - lead.pos.x, dz = mate.pos.z - lead.pos.z, d = Math.hypot(dx, dz) || 1, push = Math.max(0, 0.62 - d) * 4
  mate.pos.x += (mate.vel.x + (dx / d) * push) * dt
  mate.pos.z += (mate.vel.y + (dz / d) * push) * dt
  mate.pos.y += (Math.max(height(mate.pos.x, mate.pos.z), -1.1) - mate.pos.y) * (1 - Math.exp(-dt * 12))
  const idle = lead.vel.length() < 0.3
  mate.look = !walking ? camera.position : idle && Math.sin(time.value * 0.4) > 0 ? headOf.copy(lead.pos).setY(lead.pos.y + 1.6) : null
  lead.look = !walking ? camera.position : idle ? ahead.set(0, 0, -12).applyEuler(camera.rotation).add(camera.position) : null
  lead.body.visible = !(walking && eyes)
  for (const p of people) p.update(dt, time.value)
}
const headOf = new T.Vector3(), ahead = new T.Vector3()
// Before anyone steps in, the camera waits on the trail in front of JS and AS.
function drift(t) {
  const x = (people[0].pos.x + people[1].pos.x) / 2, y = people[0].pos.y, a = player.yaw + 0.22 * Math.sin(t * 0.13)
  camera.position.set(x - Math.sin(a) * 2.7, y + 1.45 + 0.06 * Math.sin(t * 0.3), 34 - Math.cos(a) * 2.7)
  camera.lookAt(x + Math.cos(player.yaw) * 0.0, y + 1.18, 34)
}

player.pos.y = height(player.pos.x, player.pos.z)
const texel = (2 * REACH) / 3072, q = new T.Vector3()
let last = performance.now(), frames = 0, slow = 0, since = last
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  time.value += dt
  const free = window.jungle.free
  if (free) camera.position.set(free[0], free[1], free[2]), camera.rotation.set(free[4], free[3], 0) // [x, y, z, yaw, pitch]
  else walking ? walk(dt) : drift(time.value)
  accompany(dt)
  camera.updateMatrixWorld()
  flora.update(camera, time.value, 0.3 + 0.16 * Math.sin(time.value * 0.17))
  life(time.value, camera.position)
  fauna(time.value, camera.position)
  // Keep the shadow box ahead of the eye and locked to its own texels, so edges do not crawl.
  if (frames++ % 3 === 0) {
    camera.getWorldDirection(q).setY(0).normalize().multiplyScalar(26).add(camera.position)
    const snap = texel * 32
    sun.target.position.set(Math.round(q.x / snap) * snap, 3, Math.round(q.z / snap) * snap)
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 95)
    sun.target.updateMatrixWorld()
    renderer.shadowMap.needsUpdate = true
  }
  renderer.info.reset()
  uniforms.tShadow.value = sun.shadow.map?.depthTexture ?? null
  post.render(scene, overlay, motes, camera)
  audio?.move(camera.position)
  if (frames % 90 === 0) {
    const fps = 90000 / (now - since)
    since = now
    window.jungle.fps = fps
    slow = fps < 45 ? slow + 1 : fps > 57 ? slow - 0.25 : 0
    const next = slow >= 2 ? Math.max(0.55, quality - 0.12) : slow <= -1.5 ? Math.min(1, quality + 0.06) : quality
    if (next !== quality && !document.hidden) (quality = next), (slow = 0), resize()
  }
}
window.jungle = { people, get lead() { return lead }, get mate() { return mate }, camera, flora, player, renderer, sun, post, scene, tick, free: null, get quality() { return quality } } // handy in the console
// One frame before the curtain lifts compiles every shader.
renderer.shadowMap.needsUpdate = true
tick(performance.now())
document.body.classList.add('ready')
renderer.setAnimationLoop(tick)
