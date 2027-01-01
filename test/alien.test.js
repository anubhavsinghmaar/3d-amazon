import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createWorldPlan } from 'astrobotanyjs'
import { canStand, trunksIn } from '../src/alien/ground.js'

const plan = createWorldPlan({ planet: 'Ultraviolet coast', seed: 12 }), at = plan.spawn

test('the explorer can walk away from where she arrives', () => {
  const ways = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8).filter((a) => {
    let from = { x: at.x, z: at.z }
    for (let d = 0.2; d < 20; d += 0.2) {
      const x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d
      if (!canStand(plan, from, x, z)) return false
      from = { x, z }
    }
    return true
  })
  assert.ok(ways.length >= 6, `${ways.length} of 16 ways are open`)
})
test('the edge of the map and deep water stop her', () => {
  assert.equal(canStand(plan, at, plan.size, 0), false)
  let deep
  for (let x = -400; x < 400 && !deep; x += 8) for (let z = -400; z < 400; z += 8) { const w = plan.water(x, z); if (w !== null && w - plan.height(x, z) > 1.5) { deep = [x, z]; break } }
  assert.ok(deep)
  assert.equal(canStand(plan, { x: deep[0] - 0.1, z: deep[1] }, ...deep), false)
})
test('nearby trees are found, near the walker, and never stand on the arrival point', () => {
  const near = trunksIn(plan)
  let found = 0
  for (let x = -60; x <= 60; x += 10) for (let z = -60; z <= 60; z += 10) for (const t of near(at.x + x, at.z + z)) { found++; assert.ok(Math.abs(t.x - at.x - x) < 6 && t.r > 0 && t.r <= 1.6) }
  assert.ok(found > 5)
  assert.ok(near(at.x, at.z).every((t) => Math.hypot(t.x - at.x, t.z - at.z) > t.r + 0.28))
})
test('explorer.glb has her clips, skeleton and blink', () => {
  const b = readFileSync(new URL('../public/explorer.glb', import.meta.url)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)))
  assert.deepEqual(j.animations.map((a) => a.name.split('_')[0]).sort(), ['Greeting', 'Idle', 'Jog', 'Jump', 'Sprint', 'Walk'])
  assert.ok(j.skins[0].joints.length > 200)
  assert.ok(j.meshes.some((m) => m.extras?.targetNames?.includes('eyeBlinkLeft')))
})
