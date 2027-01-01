// Dresses the explorer in Crayon Humans, exports her and packs her for the web.
// node tools/build-explorer.mjs          both steps (the editor must be running: see README)
// node tools/build-explorer.mjs pack     only packs sources/chars/explorer.glb again
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { unzipSync } from 'three/addons/libs/fflate.module.js'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, resample, simplifyPrimitive, textureCompress, weldPrimitive } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

const at = (p) => fileURLToPath(new URL('../' + p, import.meta.url)), raw = at('sources/chars/explorer.glb')
const CLIPS = ['Idle_calm_woman_loop', 'Walk_loop', 'Jog_loop', 'Sprint_loop', 'Jump', 'Greeting']
const FACE = /^(eyeBlink|mouthSmile)/

const plate = { mat: 'painted', col: '#d6d9d4', col2: '#e8702a', surf: 'smooth', rough: 0.5, metal: 0.1, coat: 0.3, edge: 'trim', edgeW: 0.35, hard: true, smooth: 90, wear: 0 }
const dark = { mat: 'rubber', col: '#2c3238', edge: 'none' }
const suit = {
  reset: true, outfit: 'tee_slim', hair: { style: 'swept', col: '#3a2418' },
  wear: { top: { k: 'tee', fit: -80, length: -40, col: '#2c3238' }, bottom: { k: 'slim', fit: -90, length: -20, col: '#2c3238' } },
  pieces: [
    { kind: 'suit', name: 'pressure suit', over: true, mat: 'canvas', surf: 'quilt', col: '#46525c', col2: '#46525c', edge: 'none', rough: 0.8, metal: 0, gap: 1, thick: 0.5, smooth: 60, lo: 2, hi: 97, sleeve: 100, size: 0.8, depth: 0.7 },
    { kind: 'boots', ...dark, gap: 1.1, thick: 0.8, rough: 0.7, lo: 79, hi: 97, smooth: 60 },
    { kind: 'gloves', ...dark, gap: 0.12, thick: 0.15, smooth: 0, rough: 0.75 },
    { kind: 'chest', ...plate, gap: 3.4, thick: 1.2, lo: 76, hi: 95 },
    { kind: 'shoulder', ...plate, gap: 2.2, thick: 0.8, hi: 20 },
    { kind: 'bracer', ...plate, gap: 1.8, thick: 0.6 },
    { kind: 'thigh', ...plate, gap: 2.4, thick: 0.6, cover: 'front', lo: 20, hi: 40 },
    { kind: 'knee', ...plate, mat: 'rubber', col: '#e8702a', edge: 'none', gap: 2.2, thick: 0.9 },
    { kind: 'shin', ...plate, gap: 2.6, thick: 0.7, cover: 'front', lo: 57, hi: 76 },
    { kind: 'belt', mat: 'canvas', col: '#22272c', edge: 'none', gap: 2.2, thick: 0.9 },
    { kind: 'collar', ...dark, hard: true, smooth: 90, gap: 2.4, thick: 1.2, lo: 0, hi: 30, rough: 0.5 },
  ],
}

if (process.argv[2] !== 'pack') {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu'] })
  const page = await browser.newPage({ acceptDownloads: true })
  await page.goto(process.env.CRAYON ?? 'http://localhost:8080')
  await page.waitForFunction(() => window.builder)
  const notes = await page.evaluate(async (suit) => {
    await builder.ready()
    await builder.do('person:Survivor-female')
    const made = await CrayonMake.apply(suit)
    await builder.do('shoes:hightop')
    await builder.do('button:export')
    await builder.do('button:animations')
    return made.notes
  }, suit)
  if (notes.length) console.log(notes)
  await page.waitForTimeout(500)
  await page.evaluate(() => builder.do('button:starter-set-49'))
  await page.waitForTimeout(800)
  const wait = page.waitForEvent('download', { timeout: 200000 })
  await page.getByText('Download all, LOD 1').click()
  const files = unzipSync(new Uint8Array(readFileSync(await (await wait).path())))
  writeFileSync(raw, files[Object.keys(files).find((n) => n.endsWith('.glb'))])
  await browser.close()
}

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(raw), root = doc.getRoot()
doc.createExtension(EXTTextureWebP).setRequired(true)
for (const a of root.listAnimations()) {
  if (!CLIPS.includes(a.getName())) { a.listChannels().forEach((c) => c.dispose()); a.listSamplers().forEach((s) => s.dispose()); a.dispose(); continue }
  for (const c of a.listChannels()) if (c.getTargetPath() === 'weights') c.dispose()
}
const lost = CLIPS.filter((c) => !root.listAnimations().some((a) => a.getName() === c))
if (lost.length) throw Error('Missing animations: ' + lost)
for (const m of root.listMeshes()) {
  const names = m.getExtras().targetNames ?? [], keep = names.filter((n) => FACE.test(n))
  for (const p of m.listPrimitives()) {
    p.listTargets().forEach((t, i) => FACE.test(names[i] ?? '') || p.removeTarget(t))
    const ratio = { gloves: 0.35, pressure_suit: 0.5, chest: 0.5, collar: 0.5, boots: 0.6, belt: 0.5 }[m.getName()]
    if (ratio) weldPrimitive(p, {}), simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio, error: 0.003 })
  }
  m.setExtras({ ...m.getExtras(), targetNames: keep }).setWeights(keep.map(() => 0))
}
await doc.transform(prune(), dedup(), resample(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
await io.write(at('public/explorer.glb'), doc)
console.log(root.listMeshes().map((m) => m.getName() + ' ' + m.listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0)).join(', '))
