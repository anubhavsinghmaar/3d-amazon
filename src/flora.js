import * as T from 'three'
import { createTree, createRock, createMeshLOD, bakeImpostor, createImpostor, createHangingPlants, attachTreeWind, generateGroundMaps } from 'threejs-tree-gen'
import { plant, height, riverDist, pathDist, rng, SIZE, ROAM, mix } from './world.js'
import { jungle, groundMaterial } from './materials.js'

const moss = { species: 'Mixed', density: 0.9, minHeight: 0.25, maxAngle: 65, scale: 1.7 }
// far: metres at which each mesh level gives way to the next. The last level is an impostor for trees.
const TREE = [15, 42, 400], MID = [10, 32, 130], PLANT = [6.5, 17, 75], FERN = [3.3, 55], STONE = [8, 30, 150], DEBRIS = [6, 16, 42]
const canopy = [
  ['Kapok', 1.12, { epiphytes: moss, seed: 11 }], ['Red Angelim', 1.05, { epiphytes: moss, seed: 5 }], ['Wild Fig', 1.1, { epiphytes: moss, seed: 21 }],
  ['Dipteryx micrantha', 1.1, { epiphytes: moss, seed: 3 }], ['South American Cedar', 1.05, { seed: 8 }], ['Giant Yellow Fig', 1.1, { epiphytes: moss, seed: 14 }],
]
const mid = [
  ['Mamaku', 0.75], ['Silver Tree Fern', 0.9], ['Walking Palm', 0.95], ['Açaí Palm', 1], ['Oenocarpus bataua', 0.85],
  ['Banana', 1.15], ['Heart of Palm', 0.8], ['Cecropia sciadophylla', 0.95], ['Amazon Grape', 0.8], ['Banana', 0.9, { seed: 91 }],
]
const shrubs = [
  ['Monstera', 1], ['Elephant Ear', 0.8], ['Split Leaf Philodendron', 1], ['Heliconia chartacea', 0.85], ['Hanging Lobster Claw', 0.9],
  ['Philodendron pastazanum', 1.3], ['Dieffenbachia seguine', 1.1], ['Torch Ginger', 0.9], ['Giant Water Taro', 0.85], ['Goeppertia veitchiana', 1.3],
]
const ferns = [['Boston Fern', 1.5], ['Western Sword Fern', 1.1], ['Bird’s Nest Fern', 1.1]]

const vec = new T.Vector3(), quat = new T.Quaternion(), euler = new T.Euler(), scl = new T.Vector3()

// One species. Its instances are sorted into mesh levels around the camera.
class Stand {
  constructor(scene, levels, items, { tall, shadow = levels.length, caster, wind }) {
    this.wind = wind
    this.items = items
    this.radius = tall
    this.matrices = new Float32Array(items.length * 16)
    const m = new T.Matrix4()
    items.forEach((t, i) => m.compose(vec.set(t.x, t.y - (t.sink ?? 0), t.z), quat.setFromEuler(euler.set(t.tiltX ?? 0, t.yaw, t.tiltZ ?? 0)), scl.setScalar(t.scale)).toArray(this.matrices, i * 16))
    this.levels = levels.map(({ meshes, far, impostor }, l) => {
      const matrix = new T.InstancedBufferAttribute(new Float32Array(items.length * 16), 16).setUsage(T.DynamicDrawUsage)
      const colour = new T.InstancedBufferAttribute(new Float32Array(items.length * 3), 3).setUsage(T.DynamicDrawUsage)
      const draws = meshes.map((src) => {
        let mesh = src
        if (!impostor) {
          mesh = new T.InstancedMesh(src.geometry, src.material, 0)
          mesh.customDepthMaterial = src.customDepthMaterial
          mesh.castShadow = l < shadow && !caster
          mesh.receiveShadow = true
        }
        mesh.instanceMatrix = matrix
        if (impostor || src.name === 'leaf' || src.name === 'Hanging plants') mesh.instanceColor = colour
        mesh.frustumCulled = false
        mesh.renderOrder = l // near plants first, so they hide the work behind them
        scene.add(mesh)
        return mesh
      })
      // A lighter copy on layer 1, which only the sun's shadow camera can see.
      if (caster && l < shadow)
        for (const src of caster) {
          const mesh = new T.InstancedMesh(src.geometry, src.material, 0)
          mesh.customDepthMaterial = src.customDepthMaterial
          mesh.castShadow = true
          mesh.instanceMatrix = matrix
          mesh.frustumCulled = false
          mesh.layers.set(1)
          scene.add(mesh)
          draws.push(mesh)
        }
      return { far: far * far, matrix, colour, draws, n: 0, shadow: l < shadow }
    })
  }
  update(eye, frustum, sphere) {
    for (const l of this.levels) l.n = 0
    const last = this.levels.at(-1).far
    const near = []
    this.items.forEach((t, i) => {
      const d = (t.x - eye.x) ** 2 + (t.z - eye.z) ** 2
      if (d < last) near.push([d, t, i])
    })
    near.sort((a, b) => a[0] - b[0])
    for (const [d, t, i] of near) {
      const level = this.levels.find((l) => d < l.far)
      sphere.center.set(t.x, t.y + this.radius * 0.5 * t.scale, t.z)
      sphere.radius = this.radius * 0.75 * t.scale
      if (!(level.shadow && d < 2500) && !frustum.intersectsSphere(sphere)) continue
      for (let k = 0; k < 16; k++) level.matrix.array[level.n * 16 + k] = this.matrices[i * 16 + k]
      level.colour.array.set(t.tint, level.n * 3)
      level.n++
    }
    for (const l of this.levels) {
      for (const d of l.draws) (d.count = l.n), (d.visible = l.n > 0)
      for (const a of [l.matrix, l.colour]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, l.n * a.itemSize)
        a.needsUpdate = true
      }
    }
  }
}

// Vines grown once over a trunk, then shared by every tree of that species.
// The climb happens on a shrunken trunk, which gives the big, sparse leaves of jungle vines.
function climbers(tree, seed, shrink, density) {
  const flat = tree.children[0].geometry.toNonIndexed().attributes.position
  const pos = new Float32Array(flat.count * 3)
  const n = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3()
  const best = Array(5).fill(null)
  for (let i = 0; i < flat.count; i++) pos.set([flat.getX(i), flat.getY(i), flat.getZ(i)], i * 3)
  for (let i = 0; i < flat.count; i += 3) {
    a.fromArray(pos, i * 3); b.fromArray(pos, i * 3 + 3); c.fromArray(pos, i * 3 + 6)
    if (a.y < 0.3 || a.y > 1.3 || Math.hypot(a.x, a.z) > 3) continue
    n.crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize()
    if (n.x * a.x + n.z * a.z < 0) n.negate()
    const k = Math.floor((Math.atan2(a.z, a.x) / 6.2832 + 0.5) * 4.999)
    if (n.length() > 0.5 && (!best[k] || a.y < best[k][1])) best[k] = [a.x, a.y, a.z, n.x, n.y, n.z, 0.25]
  }
  const roots = best.filter(Boolean).slice(0, 4).map((q) => [...q.slice(0, 3).map((v) => v * shrink), ...q.slice(3)])
  if (!roots.length) return null
  const vines = createHangingPlants({ plants: [{ name: 'Golden Pothos' }], roots, climb: 12 * shrink, spread: 1.5 * shrink, size: 1.5, density, seed }, pos.map((v) => v * shrink))
  vines?.geometry.scale(1 / shrink, 1 / shrink, 1 / shrink)
  return vines
}

export async function buildFlora(scene, renderer, time, progress) {
  let rope
  const spots = plant(), r = rng(99), stands = []
  const jobs = []
  const tint = (t, v = 0.3) => {
    const k = 1 - v / 2 + v * t.pick
    return [k * (0.88 + 0.26 * t.s), k, k * (0.8 + 0.25 * t.patch)]
  }
  const share = (list, species, choose) => {
    const groups = species.map(() => [])
    for (const t of list) groups[choose(t)].push(t)
    return groups
  }
  // Neighbours tend to be relatives, as in a real forest.
  const clump = (n, wild) => (t) => Math.floor((r() < wild ? t.pick : (t.patch * 7.3) % 1) * n) % n
  const add = (list, species, far, choose, opts = {}) => {
    share(list, species, choose).forEach((items, i) => {
      if (!items.length) return
      const [name, size, extra] = species[i]
      jobs.push([name, () => {
        const stone = opts.stone
        const tree = (stone ? createRock : createTree)({ species: name, seed: 7 + i, resolution: opts.res ?? 256, ...extra, ...opts.recipe })
        const parts = [tree.children, ...(opts.card ? [] : opts.impostor ? [0.035] : [0.12, 0.04]).map((f) => createMeshLOD(tree, f).children)]
        for (const t of items) {
          t.scale = size * (opts.scale ? opts.scale(t) : 0.78 + 0.5 * t.s)
          t.tint = stone ? [1, 1, 1] : tint(t)
          t.sink = (opts.sink ?? 0.05) * t.scale
          if (opts.tilt) (t.tiltX = (t.pick - 0.5) * opts.tilt), (t.tiltZ = (t.s - 0.5) * opts.tilt)
        }
        const levels = parts.map((p, l) => ({ far: far[l], meshes: p.filter((m) => m.geometry.index.count) }))
        const vineWind = []
        if (opts.vines)
          for (const [l, [shrink, density]] of [[0.42, 0.5], [0.2, 0.3]].entries()) {
            const vines = climbers(tree, i + 1, shrink, density)
            if (!vines) continue
            vineWind.push(attachTreeWind(vines))
            jungle(vines.material, 'leaf')
            levels[l].meshes.push(vines)
          }
        if (opts.impostor) {
          const atlas = bakeImpostor(renderer, tree, { system: 'depth', grid: 5, tile: opts.impostor, supersample: 2, backlight: 0.35 })
          levels.push({ far: far[2], impostor: true, meshes: [createImpostor(atlas, { matrices: new Float32Array(items.length * 16), adaptive: true })] })
        }
        if (opts.card) {
          const card = createTree({ species: name, seed: 7 + i, resolution: 512, planes: 'star' })
          levels.push({ far: far[1], meshes: card.children.filter((m) => m.geometry.index.count) })
          jungle(card.children[1].material, 'leaf')
          stands.push({ update() {}, wind: card.updateWind })
        }
        jungle(tree.children[0].material, stone ? 'stone' : 'bark')
        if (tree.children[1].geometry.index.count) jungle(tree.children[1].material, 'leaf')
        const wind = (...a) => { tree.updateWind(...a); vineWind.forEach((v) => v.update(...a)) }
        stands.push(new Stand(scene, levels, items, { tall: Math.max(tree.bounds.max.y, tree.bounds.max.x * 2), shadow: opts.shadow, wind, caster: opts.impostor && createMeshLOD(tree, 0.015).children }))
      }])
    })
  }
  add(spots.canopy, canopy, TREE, clump(canopy.length, 0.6), { res: 512, impostor: 160, vines: true, sink: 0.35, shadow: 2, scale: (t) => 0.82 + 0.42 * t.s })
  add(spots.mid, mid, MID, clump(mid.length, 0.45), { res: 512, impostor: 128, sink: 0.12, shadow: 2 })
  add(spots.shrubs, shrubs, PLANT, (t) => (riverDist(t.x, t.z) < 2.5 && t.pick < 0.5 ? [1, 8, 3][Math.floor(t.pick * 6)] : clump(shrubs.length, 0.35)(t)), { shadow: 2, tilt: 0.25 })
  add(spots.ferns, ferns, FERN, clump(3, 0.6), { recipe: { detail: 'closeup' }, card: true, shadow: 1, tilt: 0.3 })
  add(spots.litter, [['Oak Leaf Litter', 1.5], ['Scattered Twigs', 1.1]], DEBRIS, (t) => +(t.pick > 0.75), { shadow: 0, sink: 0 })
  add(spots.logs, [['Mossy Fallen Timber', 2.6], ['Fallen Oak Log', 2.2], ['Exposed Root Fan', 1.5]], STONE, (t) => Math.floor(t.pick * 3), { res: 512, shadow: 2 })
  add(spots.rocks, [['Granite Boulder', 1], ['Conglomerate Boulder', 1], ['Glacial Erratic', 1]], STONE, (t) => Math.floor(t.pick * 3), {
    stone: true, res: 512, shadow: 2, sink: 0.35, tilt: 0.7, scale: (t) => (t.z < -56 && riverDist(t.x, t.z) > -8 && t.y > 1.5 ? 1.3 + 2 * t.s : 0.25 + 1.1 * t.s * t.s),
  })

  jobs.push(['Forest floor', () => {
    const n = 420, geo = new T.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2)
    const p = geo.attributes.position, uv = geo.attributes.uv, zone = new Float32Array(p.count * 2)
    const warp = (u) => SIZE * (0.33 * u + 0.67 * u ** 3) // finer triangles near the middle
    for (let i = 0; i < p.count; i++) {
      const x = warp(p.getX(i)), z = warp(p.getZ(i))
      p.setXYZ(i, x, height(x, z), z)
      uv.setXY(i, x / 4, z / 4)
      zone.set([riverDist(x, z), pathDist(x, z)], i * 2)
    }
    geo.setAttribute('zone', new T.BufferAttribute(zone, 2))
    geo.computeVertexNormals()
    const maps = (preset, soil) => generateGroundMaps({ preset, soil, density: 0, seed: 12 }, 1024)
    const floor = new T.Mesh(geo, groundMaterial(maps('woodland', 'litter'), maps('dirt', 'mud'), time))
    floor.receiveShadow = true
    floor.renderOrder = 3
    scene.add(floor)
  }])

  jobs.push(['Lianas', () => {
    const near = spots.canopy.filter((t) => Math.hypot(t.x, t.z) < 90), curves = []
    for (const [i, t] of near.entries()) {
      const top = t.y + 11 + r() * 6
      const mate = near.slice(i + 1).find((q) => Math.hypot(q.x - t.x, q.z - t.z) < 17)
      if (mate && r() < 0.65) {
        const a = new T.Vector3(t.x, top, t.z), b = new T.Vector3(mate.x, mate.y + 10 + r() * 7, mate.z), sag = 3 + r() * 6
        curves.push(Array.from({ length: 9 }, (_, k) => a.clone().lerp(b, k / 8).add(vec.set(r() * 0.5, -sag * 4 * (k / 8) * (1 - k / 8), r() * 0.5))))
      }
      for (let k = r() * 3; k > 1; k--) { // a loose rope from the crown to the ground
        const a = r() * 6.28, x = t.x + Math.cos(a) * (1.6 + r() * 3), z = t.z + Math.sin(a) * (1.6 + r() * 3)
        if (pathDist(x, z) < 1 || riverDist(x, z) < 1) continue
        const foot = height(x, z)
        curves.push(Array.from({ length: 10 }, (_, j) => {
          const f = j / 9
          return new T.Vector3(mix(t.x, x, Math.min(1, f * 2.2)) + Math.sin(j * 1.9 + a) * 0.22, mix(top, foot - 0.2, f), mix(t.z, z, Math.min(1, f * 2.2)) + Math.cos(j * 1.6) * 0.22)
        }))
      }
    }
    const bark = generateBark(), m = jungle(new T.MeshStandardMaterial({ ...bark, roughness: 0.9 }), 'bark')
    rope = m
    for (const points of curves) {
      const mesh = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 40, 0.025 + r() * 0.055, 6), m)
      const uv = mesh.geometry.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 22)
      mesh.castShadow = mesh.receiveShadow = true
      scene.add(mesh)
    }
  }])

  for (const [i, [name, run]] of jobs.entries()) {
    progress(i / jobs.length, name)
    await new Promise((ok) => setTimeout(ok)) // let the loading bar paint
    run()
  }
  const frustum = new T.Frustum(), sphere = new T.Sphere(), wide = new T.PerspectiveCamera(), pv = new T.Matrix4()
  const lastP = new T.Vector3(1e9), lastQ = new T.Quaternion()
  const trunks = [
    ...spots.canopy.map((t) => ({ x: t.x, z: t.z, r: 1.25 * t.scale })),
    ...spots.mid.map((t) => ({ x: t.x, z: t.z, r: 0.45 })),
    ...spots.rocks.filter((t) => t.scale > 0.7).map((t) => ({ x: t.x, z: t.z, r: 0.9 * t.scale })),
  ].filter((t) => Math.hypot(t.x, t.z) < ROAM + 5)
  return {
    trunks,
    rope,
    canopy: spots.canopy,
    stands,
    update(camera, seconds, wind) {
      for (const s of stands) s.wind(seconds, wind, { direction: 25, speed: 0.75 })
      if (camera.position.distanceTo(lastP) < 0.8 && camera.quaternion.angleTo(lastQ) < 0.1) return
      lastP.copy(camera.position)
      lastQ.copy(camera.quaternion)
      wide.copy(camera)
      wide.fov = camera.fov + 22 // the margin covers movement until the next re-sort
      wide.updateProjectionMatrix()
      wide.updateMatrixWorld()
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse))
      for (const s of stands) s.update(camera.position, frustum, sphere)
    },
  }
}

function generateBark() {
  const t = createTree({ species: 'Wild Fig', seed: 2, resolution: 256 })
  const { albedo: map, normal: normalMap } = t.maps.bark
  for (const m of t.children) m.geometry.dispose()
  return { map, normalMap }
}
