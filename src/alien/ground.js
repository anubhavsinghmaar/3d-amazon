// What the explorer can walk on and bump into. Plain data, no three.js, so it can be tested in node.
const WIDE = 32
// trunks(x, z): the trees and stones within a few metres, read from the plan one 32 m square at a time.
export function trunksIn(plan) {
  const squares = new Map()
  const square = (cx, cz) => {
    const key = cx + ',' + cz
    if (!squares.has(key)) {
      const { instances: a } = plan.chunk(cx, cz, 0), list = []
      for (let i = 0; i < a.length; i += 10) {
        const kind = plan.species[a[i + 7]], stone = kind.role === 'stone', tall = kind.height > 3.5 && !stone
        if (tall || stone) list.push({ x: a[i], z: a[i + 2], r: Math.min(1.6, (kind.foot * a[i + 4]) / kind.scale), tall })
      }
      squares.set(key, list)
    }
    return squares.get(key)
  }
  return (x, z) => {
    const out = [], [i0, i1] = [x - 5, x + 5].map((v) => Math.floor(v / WIDE)), [j0, j1] = [z - 5, z + 5].map((v) => Math.floor(v / WIDE))
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const t of square(i, j)) if (Math.abs(t.x - x) < 6 && Math.abs(t.z - z) < 6) out.push(t)
    return out
  }
}
// Cliffs, deep liquid and the edge of the map stop her.
export function canStand(plan, from, x, z) {
  const half = plan.size / 2 - 12
  if (Math.abs(x) > half || Math.abs(z) > half) return false
  const h = plan.height(x, z), w = plan.water(x, z), liquid = plan.climate.liquid
  if (w !== null && !liquid.frozen && w - h > (liquid.kind === 'lava' ? 0.05 : 1.2)) return false
  return from.air ? h < from.y + 0.3 : (h - plan.height(from.x, from.z)) / (Math.hypot(x - from.x, z - from.z) || 1e-6) < 1.6
}
