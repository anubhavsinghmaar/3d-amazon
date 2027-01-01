// Terrain and planting rules. Pure functions, no three.js, so they can be tested in node.
export const FALLS_Z = -62
export const TOP = 10.4 // water level above the falls; the lower river is y = 0
export const SIZE = 210 // half-width of the terrain, metres
export const ROAM = 95 // how far the visitor can walk from the origin

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function hash(x, y) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y)
  const u = smooth(0, 1, x - i), v = smooth(0, 1, y - j)
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v)
}
export const fbm = (x, y) =>
  noise(x, y) * 0.53 + noise(x * 2.1 + 9, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 5) * 0.13 + noise(x * 9, y * 9) * 0.07

export const riverX = (z) => 8 * Math.sin(z * 0.034 + 0.4) + 3 * Math.sin(z * 0.083 + 1.3)
const pool = (z) => smooth(-46, -53, z) * smooth(-68, -60, z)
export const riverW = (z) => 3.4 + 0.8 * Math.sin(z * 0.11) + 4.2 * pool(z)
export const pathX = (z) => riverX(z) + riverW(z) + 4.3 + 1.1 * Math.sin(z * 0.09)
export const riverDist = (x, z) => Math.abs(x - riverX(z)) - riverW(z)
export const pathDist = (x, z) => (z < -54 || z > 100 ? 99 : Math.abs(x - pathX(z)))

export function height(x, z) {
  const d = Math.abs(x - riverX(z)), w = riverW(z)
  const bank = smooth(w * 0.35, w + 2.4, d)
  const hills = smooth(5, 60, d - w) * 9 * fbm(x * 0.017 + 3, z * 0.017)
  const rim = smooth(120, 200, Math.hypot(x, z)) * 16
  const bumps = (fbm(x * 0.22, z * 0.22) - 0.5) * 1.1 * smooth(0.8, 3, pathDist(x, z))
  const land = 0.95 + hills + rim + bumps
  const bed = -0.75 - 1.1 * pool(z) + (noise(x * 0.8, z * 0.8) - 0.5) * 0.4
  const edge = FALLS_Z - Math.max(0, d - 10) * 0.45 + (noise(x * 0.16, 7) - 0.5) * 7 * smooth(5, 11, d)
  const up = 1 - smooth(edge - 3.6 - Math.max(0, d - 14) * 0.3, edge, z)
  const upper = mix(TOP - 0.5, TOP + 0.9 + hills * 0.6 + rim + bumps, bank)
  // Broken ledges across the cliff face, strongest halfway up.
  const face = up * (1 - up) * 4 * smooth(2.5, 5, d)
  const ledge = (fbm(x * 0.45, z * 0.9) - 0.5) * 5 + (noise(x * 1.3, z * 1.7) - 0.5) * 1.6
  return mix(mix(bed, land, bank), upper, up) + face * ledge
}
export const slope = (x, z) =>
  Math.hypot(height(x + 0.4, z) - height(x - 0.4, z), height(x, z + 0.4) - height(x, z - 0.4)) / 0.8

// Dart throwing with a cell grid. `accept` returns a probability.
function scatter(random, radius, gap, tries, accept) {
  const cells = new Map(), out = []
  for (let n = 0; n < tries; n++) {
    const a = random() * 6.2832, r = Math.sqrt(random()) * radius
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    if (random() > accept(x, z)) continue
    const cx = Math.floor(x / gap), cz = Math.floor(z / gap)
    let ok = true
    for (let i = -1; ok && i < 2; i++)
      for (let j = -1; ok && j < 2; j++) {
        const q = cells.get(cx + i + ',' + (cz + j))
        if (q && Math.hypot(q.x - x, q.z - z) < gap) ok = false
      }
    if (!ok) continue
    const item = { x, z, y: height(x, z), yaw: random() * 6.2832, s: random(), pick: random(), patch: fbm(x * 0.07 + 40, z * 0.07) }
    cells.set(cx + ',' + cz, item)
    out.push(item)
  }
  return out
}

export function plant(seed = 7) {
  const r = rng(seed)
  const flat = (x, z, max) => (slope(x, z) < max ? 1 : 0)
  // An open bank where the trail meets the plunge pool.
  const lookout = (x, z) => (z < -33 && z > -43 && x > riverX(z) && riverDist(x, z) < 4.5) || z < -30 && z > FALLS_Z + 3 && x > riverX(z) - 2 && pathDist(x, z) < 3.4 + (z < -40) * 2
  // Kept low by the jaguar that walks it, on the bank opposite the trail.
  const gameTrail = (x, z) => x < riverX(z) && z > -38 && z < 28 && Math.abs(riverDist(x, z) - 2.6) < 1.5
  const near = (list, x, z, gap) => list.some((t) => Math.abs(t.x - x) < gap && Math.hypot(t.x - x, t.z - z) < gap)
  const canopy = scatter(r, 200, 10, 9000, (x, z) => (riverDist(x, z) > 5.5 && pathDist(x, z) > 4.6 ? flat(x, z, 0.8) : 0))
  const mid = scatter(r, 135, 4.2, 9000, (x, z) =>
    !lookout(x, z) && !gameTrail(x, z) && riverDist(x, z) > 1.6 && pathDist(x, z) > 2 && !near(canopy, x, z, 2.6) ? flat(x, z, 0.9) * (0.35 + smooth(12, 0, riverDist(x, z)) * 0.5) : 0)
  const shrubs = scatter(r, 105, 1.35, 26000, (x, z) => {
    const d = riverDist(x, z)
    if (d < 0.4 || pathDist(x, z) < 2.3 || lookout(x, z) || gameTrail(x, z) || near(canopy, x, z, 1.7)) return 0
    return flat(x, z, 1.5) * (0.25 + 0.75 * smooth(0.38, 0.6, fbm(x * 0.09, z * 0.09 + 20)) + smooth(6, 0, d) * 0.6)
  })
  const ferns = scatter(r, 100, 0.8, 34000, (x, z) => (riverDist(x, z) < 0.6 || pathDist(x, z) < 1.3 || (gameTrail(x, z) && riverDist(x, z) > 1.9) || (lookout(x, z) && riverDist(x, z) < 3.2) ? 0 : 0.3 + smooth(0.4, 0.65, fbm(x * 0.12 + 60, z * 0.12))))
  const litter = scatter(r, 80, 1.2, 14000, (x, z) => (riverDist(x, z) < 1.2 ? 0 : flat(x, z, 0.7) * 0.6))
  const logs = scatter(r, 90, 9, 500, (x, z) => (riverDist(x, z) > 2 && pathDist(x, z) > 3 && !near(canopy, x, z, 3) ? flat(x, z, 0.5) : 0))
  const rocks = scatter(r, 100, 1.5, 16000, (x, z) => {
    const d = riverDist(x, z), cliff = z < FALLS_Z + 5 && z > -92 && slope(x, z) > 0.9
    if (Math.abs(x - riverX(z)) < 3.6 && z < FALLS_Z + 3) return 0 // keep the water sheet clear
    if (cliff) return 0.85
    if (pathDist(x, z) < 1.6 || gameTrail(x, z)) return 0
    return d > -2.4 && d < 1.8 ? 0.2 : 0.008
  })
  return { canopy, mid, shrubs, ferns, litter, logs, rocks }
}
