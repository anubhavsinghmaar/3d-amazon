// Downloads the repos this jungle was made from into sources/, each at the exact version used.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('../sources/', import.meta.url))
const repos = {
  ProcThreeTree: ['SamG-Coder/ProcThreeTree', '0a246aff3b4439c457edbe6ea6d10490749690b3'],
  'threejs-skills': ['CloudAI-X/threejs-skills', '9dd1234d3a3bbc23be6d0d46bce63c2962b940c6'],
  '3dviz-pro-max': ['viettranx/3dviz-pro-max', 'd077e0e68915c25be8e71d74684d3144fd1c2aca'],
  'threejs-cinematic-skill-for-agents': ['michaelheina/threejs-cinematic-skill-for-agents', '97cabb3a2703d4793ac7ae94aba950fd8318267a'],
  AstrobotanyJS: ['AdamJSturrock/AstrobotanyJS', 'b0306fa94cb6e23c854ea4ed17eb0b86e273afb8'],
  'crayon-humans': ['hyp3rclaw/crayon-humans', '981ae1af7c30320dabbd6199372987884667cacc'],
  humanoit: ['azakhary/humanoit', '959065747c8c8a414a30b73dd648870ffa357086'],
}
for (const [name, [repo, commit]] of Object.entries(repos)) {
  const at = dir + name, git = (...a) => execFileSync('git', ['-C', at, ...a], { stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim()
  if (!existsSync(at + '/.git')) { mkdirSync(at, { recursive: true }); git('init', '-q') }
  let now
  try { now = execFileSync('git', ['-C', at, 'rev-parse', '-q', '--verify', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch {}
  if (now !== commit) {
    console.log(`Downloading ${repo}`)
    git('fetch', '-q', '--depth', '1', `https://github.com/${repo}.git`, commit)
    git('checkout', '-q', '--detach', commit) // stops rather than overwrite local edits
  }
  console.log(`${name} ready`)
}

const soldier = dir + 'src3/Soldier.glb', sha = 'dfb230fc1f942f259dd00281a1186953ad602fc5d69067ce63e24b2aa439736b'
const ok = (b) => createHash('sha256').update(b).digest('hex') === sha
if (!existsSync(soldier) || !ok(readFileSync(soldier))) {
  const r = await fetch('https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/models/gltf/Soldier.glb')
  const b = Buffer.from(await r.arrayBuffer())
  if (!r.ok || !ok(b)) throw Error(`Soldier.glb did not download correctly (${r.status})`)
  mkdirSync(dir + 'src3', { recursive: true }); writeFileSync(soldier, b)
}
mkdirSync(dir + 'chars', { recursive: true })
console.log('Motion clips ready. Everything is in sources/')
