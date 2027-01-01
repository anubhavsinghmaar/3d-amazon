import test from 'node:test'
import assert from 'node:assert/strict'
import { animals, sculpt } from '../src/sculpt.js'

for (const [name, spec] of Object.entries(animals))
  test(`${name} is a closed, outward-facing skin`, () => {
    const g = sculpt(spec), edges = new Map()
    let volume = 0
    for (let i = 0; i < g.index.length; i += 3) {
      const t = g.index.slice(i, i + 3), [a, b, c] = t.map((v) => g.position.slice(v * 3, v * 3 + 3))
      volume += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
      for (let k = 0; k < 3; k++) edges.set(t[k] + '>' + t[(k + 1) % 3], (edges.get(t[k] + '>' + t[(k + 1) % 3]) ?? 0) + 1)
    }
    assert.ok(volume > 0, 'inside out')
    for (const [e, n] of edges) assert.equal(edges.get(e.split('>').reverse().join('>')), n, 'hole in the skin')
    for (const list of [g.position, g.normal, g.color, g.limb]) assert.ok(list.every(Number.isFinite))
    assert.ok(g.index.length / 3 < 40000, `${g.index.length / 3} triangles`)
  })
