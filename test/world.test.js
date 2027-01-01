import test from 'node:test'
import assert from 'node:assert/strict'
import { plant, height, slope, pathX, riverX, riverDist, pathDist, TOP, FALLS_Z } from '../src/world.js'

test('the trail is dry, gentle and free of trunks', () => {
  const { canopy, mid } = plant()
  for (let z = -50; z <= 90; z++) {
    const x = pathX(z)
    assert.ok(height(x, z) > 0.2, `flooded at z=${z}`)
    assert.ok(slope(x, z) < 0.6, `too steep at z=${z}: ${slope(x, z)}`)
  }
  for (const t of [...canopy, ...mid]) assert.ok(pathDist(t.x, t.z) >= 2 && riverDist(t.x, t.z) > 1.5)
})
test('the river holds water and drops over the falls', () => {
  for (let z = -56; z < 150; z++) assert.ok(height(riverX(z), z) < -0.3, `dry bed at z=${z}`)
  for (let z = -150; z < FALLS_Z - 5; z++) assert.ok(height(riverX(z), z) < TOP, `dry channel at z=${z}`)
})
test('planting is repeatable and dense', () => {
  const a = plant(), b = plant()
  assert.deepEqual(a, b)
  for (const [k, n] of Object.entries({ canopy: 300, mid: 500, shrubs: 3000, ferns: 5000, rocks: 150 })) assert.ok(a[k].length > n, `${k}: ${a[k].length}`)
})
