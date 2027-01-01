# 3D Amazon game

A walkable rainforest in the browser, with a river, a waterfall, wildlife and two rangers, JS and AS. It is a static site built with three.js and Vite. There is no backend.

## Play it

Needs [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

| Key | Action |
|---|---|
| W A S D, Shift, mouse | Walk, run, look |
| C | Swap between JS and AS |
| V | See through their eyes |
| M | Sound |

`npm test` runs the checks and `npm run build` writes the finished site to `dist/`.

## Put it on Netlify

Import this repo in Netlify and deploy. `netlify.toml` already holds the build command, the output folder and the Node version, so leave the form as it is. Every push to `main` redeploys.

## What is in here

| Folder | Contents |
|---|---|
| `src/`, `index.html` | The game |
| `public/` | The characters and the macaw |
| `vendor/` | The tree generator, packed from ProcThreeTree |
| `tools/` | Setup and the scripts that made the characters |
| `.claude/skills/` | 32 agent skills. Claude Code loads them when opened in this folder |

## Get the source repos

The game does not need these to run. To study them or change the characters:

```sh
npm run setup
```

This downloads ProcThreeTree, threejs-skills, 3dviz-pro-max, threejs-cinematic-skill-for-agents and Humanoit into `sources/`, each at the exact version used here. three.js itself comes from `npm install`. Git ignores `sources/`.

The `humanoit-*` skills describe Humanoit's own code, so paths in them start from `sources/humanoit/`.

## Change the characters

Needs Google Chrome. Humanoit's setup asks you to accept Epic's terms, then downloads about 83 MB.

```sh
npm run setup
cd sources/humanoit
npm ci
npm run setup:local
HUMANOIT_HOME=~/Humanoit npx vite --mode petite --port 5872 --host 127.0.0.1
```

If you chose a different folder during setup, put it in place of `~/Humanoit`.

Leave that running. In a second terminal, from the top folder:

```sh
node tools/export-characters.mjs
node tools/build-characters.mjs JS public/js.glb
node tools/build-characters.mjs AS public/as.glb
```

Skin, hair, face and clothes are set in `tools/dress-characters.mjs`. Uniform details and motion are in `tools/build-characters.mjs`.

## Licences

Other people's work in this repo keeps its own terms. See [NOTICES.md](NOTICES.md), especially for the two characters.
