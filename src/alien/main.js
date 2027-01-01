// An alien world grown by AstrobotanyJS, walked by a Crayon Humans explorer.
import * as T from 'three/webgpu'
import { emissive, mrt, output, pass } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { createGovernor, createWorld, sharperSteps, step as touchGround } from 'astrobotanyjs/three/index'
import growerURL from 'astrobotanyjs/world/worker?worker&url'
import { loadExplorer } from './explorer.js'
import { startSound } from './sound.js'
import { trunksIn, canStand } from './ground.js'

const $ = (id) => document.getElementById(id), ask = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches
const clamp = T.MathUtils.clamp, ease = (k, dt) => 1 - Math.exp(-k * dt)
const PLANET = ask.get('planet') ?? 'Ultraviolet coast', SEED = +(ask.get('seed') ?? 12), DAY = 0.36, DUSK = 0.8
const fail = (e) => { console.error(e); $('what').textContent = 'This world could not be drawn. Reload the page, or try a newer browser.' }

async function start() {
  const quality = ask.get('quality') ?? (touch ? 'low' : 'medium'), canvas = $('view')
  const renderer = new T.WebGPURenderer({ canvas, antialias: true, powerPreference: 'high-performance', forceWebGL: ask.has('webgl') })
  await renderer.init()
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(55, 1, 0.1, 3200)
  let hour = +(ask.get('time') ?? DUSK), goal = hour
  const world = createWorld({ seed: SEED, planet: PLANET, renderer, scene, quality, time: hour, worker: growerURL, parts: { door: false } })
  const plan = world.plan, spawn = plan.spawn, soft = plan.climate.liquid?.kind
  $('name').textContent = plan.name
  $('about').textContent = plan.about

  const her = await loadExplorer()
  scene.add(her.body)
  const me = { x: spawn.x, y: plan.height(spawn.x, spawn.z), z: spawn.z, vx: 0, vz: 0, vy: 0, air: false, yaw: spawn.yaw, tilt: 0.02, boom: 3.9, steps: 0 }
  her.place(me.x, me.y, me.z, Math.PI / 2 - me.yaw + Math.PI)
  const pull = clamp(9.81 * (plan.planet.gravity ?? 1), 2.5, 14)

  // Bloom for everything that glows, unless the machine is short of time.
  let pipeline = null
  if (quality !== 'low') {
    pipeline = new T.RenderPipeline(renderer)
    const view = pass(scene, camera, { samples: 4 })
    view.setMRT(mrt({ output, emissive }))
    pipeline.bare = view.getTextureNode('output')
    pipeline.full = pipeline.bare.add(bloom(view.getTextureNode('emissive'), 0.34, 0.5, 0))
    pipeline.outputNode = pipeline.full
  }
  let now = null
  const fit = () => {
    const ratio = Math.min(devicePixelRatio, quality === 'low' ? 1.5 : 2) * (now?.pixels ?? 1)
    renderer.setPixelRatio(Math.min(ratio, devicePixelRatio))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.fov = innerWidth < innerHeight ? 66 : 54
    camera.updateProjectionMatrix()
  }
  const { steps, full } = sharperSteps(quality === 'low' ? 1.5 : 2, devicePixelRatio)
  const governor = createGovernor({ steps, start: full, apply(s) {
    now = s
    fit()
    world.tune(s)
    const want = s.post > 0.5 ? pipeline?.full : pipeline?.bare
    if (pipeline && pipeline.outputNode !== want) (pipeline.outputNode = want), (pipeline.needsUpdate = true)
  } })
  now = governor.step
  world.tune(now, true)
  addEventListener('resize', fit)
  fit()

  const keys = new Set(), fingers = new Map(), held = (...k) => k.some((c) => keys.has(c))
  let walking = false, sound = null
  const night = () => { goal = Math.abs(goal - DAY) < 0.01 ? DUSK : DAY }
  const lamp = () => { her.lamp.intensity = her.lamp.intensity ? 0 : 60 }
  const begin = () => {
    walking = true
    her.act.Greeting.time = 0
    document.body.classList.add('in')
    try { sound ??= startSound() } catch (e) { console.warn('No sound:', e) }
    canvas.focus()
    if (!touch) canvas.requestPointerLock?.()?.catch?.(() => {}) // dragging still works
  }
  addEventListener('keydown', (e) => {
    if (!walking) return
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault()
    if (!e.repeat) ({ KeyN: night, KeyF: lamp, KeyM: () => sound?.toggle() })[e.code]?.()
    keys.add(e.code)
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  addEventListener('blur', () => keys.clear())
  const look = (dx, dy, k) => { me.yaw += dx * k; me.tilt = clamp(me.tilt - dy * k, -1.1, 1.2) }
  canvas.addEventListener('pointerdown', (e) => {
    if (!walking) return
    fingers.set(e.pointerId, [e.clientX, e.clientY])
    if (e.pointerType === 'mouse' && !document.pointerLockElement) canvas.requestPointerLock?.()?.catch?.(() => {})
  })
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, (e) => fingers.delete(e.pointerId))
  addEventListener('pointermove', (e) => {
    if (document.pointerLockElement === canvas) return look(e.movementX, e.movementY, 0.0021)
    const last = fingers.get(e.pointerId)
    if (!last) return
    look(e.clientX - last[0], e.clientY - last[1], 0.004)
    fingers.set(e.pointerId, [e.clientX, e.clientY])
  })

  const trunks = trunksIn(plan), floor = (x, z) => {
    const h = plan.height(x, z), w = plan.water(x, z)
    return w === null ? h : plan.climate.liquid.frozen ? Math.max(h, w) : Math.max(h, w - 0.7)
  }
  function walk(dt) {
    let f = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + (fingers.size > 1), s = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft')
    const l = Math.hypot(f, s) || 1, wet = plan.water(me.x, me.z), wading = wet !== null && !plan.climate.liquid.frozen && wet > me.y + 0.15
    const top = (held('ShiftLeft', 'ShiftRight') ? 5.4 : 2.1) * (wading ? 0.55 : 1), c = Math.cos(me.yaw), n = Math.sin(me.yaw)
    const grip = ease(me.air ? 1.2 : 7, dt)
    me.vx += (((c * f - n * s) / l) * top - me.vx) * grip
    me.vz += (((n * f + c * s) / l) * top - me.vz) * grip
    const near = trunks(me.x, me.z), free = (x, z) => canStand(plan, me, x, z) && !near.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.28 && Math.hypot(t.x - x, t.z - z) < Math.hypot(t.x - me.x, t.z - me.z))
    const nx = me.x + me.vx * dt, nz = me.z + me.vz * dt
    if (free(nx, me.z)) me.x = nx; else me.vx = 0
    if (free(me.x, nz)) me.z = nz; else me.vz = 0
    const g = floor(me.x, me.z), speed = Math.hypot(me.vx, me.vz)
    if (!me.air && held('Space')) (me.vy = Math.sqrt(2 * pull * (1.1 + 0.9 / (pull / 9.81)))), (me.air = true)
    if (me.air) {
      me.vy -= pull * dt
      me.y += me.vy * dt
      if (me.y <= g && me.vy < 0) (me.y = g), (me.air = false), (me.vy = 0), touchGround(me.x, me.z), sound?.step(true)
    } else if (me.y - g > 0.6) me.air = true // walked off an edge
    else me.y += (g - me.y) * ease(14, dt)
    me.steps += me.air ? 0 : speed * dt
    if (me.steps > (speed > 3.5 ? 1.5 : 0.75)) (me.steps = 0), touchGround(me.x, me.z), sound?.step(speed > 3.5)
    if (speed > 0.25) {
      const to = Math.atan2(me.vx, me.vz), d = Math.atan2(Math.sin(to - her.yaw), Math.cos(to - her.yaw))
      her.yaw += d * ease(9, dt)
    }
    return speed
  }
  const aim = new T.Vector3(), eye = new T.Vector3()
  function follow(dt) {
    const c = Math.cos(me.yaw), n = Math.sin(me.yaw), ct = Math.cos(me.tilt), st = Math.sin(me.tilt), near = trunks(me.x, me.z)
    aim.set(me.x - n * 0.45, me.y + 1.42, me.z + c * 0.45)
    const at = (d) => eye.set(aim.x - c * ct * d, aim.y - st * d + 0.1, aim.z - n * ct * d)
    let far = 3.9
    for (let d = 0.6; d <= 3.9; d += 0.2) {
      at(d)
      if (eye.y < floor(eye.x, eye.z) + 0.25 || near.some((t) => t.tall && Math.hypot(t.x - eye.x, t.z - eye.z) < t.r + 0.1)) { far = Math.max(0.6, d - 0.2); break }
    }
    me.boom += (far - me.boom) * ease(far < me.boom ? 20 : 4, dt)
    camera.position.copy(at(me.boom))
    camera.lookAt(eye.x + c * ct, eye.y + st, eye.z + n * ct)
  }
  // Before the first step the camera waits in front of her, with the land behind.
  function wait(t) {
    const a = me.yaw + Math.PI + 0.28 * Math.sin(t * 0.11) - 0.35, d = innerWidth < innerHeight ? 3.6 : 3
    camera.position.set(me.x + Math.cos(a) * d, me.y + 1.5, me.z + Math.sin(a) * d)
    camera.lookAt(me.x, me.y + 1.25, me.z)
  }

  wait(0)
  await world.ready(camera, (d) => { $('bar').style.transform = `scaleX(${0.15 + d * 0.85})` })
  let last = performance.now(), time = 0
  const frame = (t) => {
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000))
    last = t
    time += dt
    if (world.stats().toGrow) governor.hush(0.6)
    governor.frame(t)
    if (Math.abs(hour - goal) > 0.001) { const d = ((goal - hour + 1.5) % 1) - 0.5; hour += d * ease(1.4, dt); world.setTime(hour) }
    const speed = walking ? walk(dt) : 0
    her.body.position.set(me.x, me.y, me.z)
    her.update(dt, time, speed, me.air, me.vy, floor)
    const free = window.alien.free
    if (free) camera.position.set(...free.slice(0, 3)), camera.lookAt(...free.slice(3))
    else walking ? follow(dt) : wait(time)
    world.update(camera, dt)
    pipeline ? pipeline.render() : renderer.render(scene, camera)
  }
  window.alien = { world, plan, her, me, camera, renderer, governor, scene, keys, night, lamp, frame, free: null } // handy in the console
  frame(last)
  document.body.classList.add('ready')
  $('go').disabled = false
  $('go').onclick = begin
  renderer.setAnimationLoop(frame)
}
start().catch(fail)
