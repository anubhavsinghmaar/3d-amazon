import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { reach, Trail } from '../src/rig.js'

test('a leg reaches its foothold and keeps its bone lengths and knee direction', () => {
  const root = new T.Group(), [hip, knee, foot] = [new T.Bone(), new T.Bone(), new T.Bone()]
  root.rotation.y = 0.7
  hip.position.y = 0.9; knee.position.set(0, -0.42, 0.03); foot.position.set(0, -0.42, -0.03)
  root.add(hip); hip.add(knee); knee.add(foot); root.updateMatrixWorld(true)
  for (const goal of [[0.05, 0.2, 0.1], [0, 0.07, 0], [-0.1, 0.35, -0.2]].map((g) => new T.Vector3(...g))) {
    reach(hip, knee, foot, goal)
    const k = knee.getWorldPosition(new T.Vector3()), f = foot.getWorldPosition(new T.Vector3())
    assert.ok(f.distanceTo(goal) < 2e-3, `missed by ${f.distanceTo(goal)}`)
    assert.ok(Math.abs(k.distanceTo(f) - 0.421) < 1e-3)
    assert.ok(root.worldToLocal(k).z > root.worldToLocal(hip.getWorldPosition(new T.Vector3()).lerp(f, 0.5)).z, 'knee bent backwards')
  }
})
test('the companion catches up along the trail and stops short', () => {
  const t = new Trail(), at = [0, 0]
  for (let i = 0; i <= 200; i++) t.drop(Math.sin(i / 40) * 3, i * 0.1)
  for (let i = 0; i < 1500; i++) { const [x, z] = t.follow(...at, 1.7, 5); at[0] += x / 60; at[1] += z / 60 }
  const d = Math.hypot(at[0] - t.points.at(-1)[0], at[1] - t.points.at(-1)[1])
  assert.ok(d > 1 && d < 2, `${d}`)
})
for (const who of ['js', 'as']) test(`${who}.glb has the full rig, clips and blink shapes`, () => {
  const b = readFileSync(new URL(`../public/${who}.glb`, import.meta.url)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)))
  assert.deepEqual(j.animations.map((a) => a.name).sort(), ['Idle', 'Run', 'Walk'])
  assert.ok(j.skins.some((s) => s.joints.length === 52))
  assert.ok(j.meshes.some((m) => m.extras?.targetNames?.includes('eyeBlinkLeft')))
})
