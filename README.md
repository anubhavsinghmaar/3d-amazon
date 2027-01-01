# 3D Amazon game

Two worlds to walk in the browser: the Amazon at `/`, and an alien world at `/alien.html`. Each start screen links to the other.

| The Amazon | The alien world |
|---|---|
| ![A waterfall in the rainforest with sunbeams through the trees](docs/amazon-waterfall.jpg) | ![The explorer walking towards glowing lantern trees and a river at dusk](docs/alien-dusk.jpg) |

It is a static site built with three.js and Vite. There is no backend.

## Play it

Needs [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

`npm test` runs the checks and `npm run build` writes the finished site to `dist/`.

Both worlds use W A S D to walk, Shift to run, the mouse to look and M for sound. On a phone, drag to look and hold two fingers to walk.

## The Amazon

A walkable rainforest with a river, a waterfall, wildlife and two rangers, JS and AS.

![The two rangers on the forest trail](docs/amazon-rangers.jpg)

| On the trail | Capybaras by the river |
|---|---|
| ![A ranger walking a leafy trail](docs/amazon-trail.jpg) | ![Capybaras on the bank below the waterfall](docs/amazon-river.jpg) |

| Key | Action |
|---|---|
| C | Swap between JS and AS |
| V | See through their eyes |

## The alien world

Lantern forests, a river and a broken moon, grown from a seed by AstrobotanyJS. You play an explorer made with Crayon Humans.

| The explorer | By day |
|---|---|
| ![The explorer in her suit by the river](docs/alien-explorer.jpg) | ![The explorer looking over the lantern forest by day](docs/alien-day.jpg) |

| Key | Action |
|---|---|
| Space | Jump |
| N | Change between dusk and day |
| F | Lamp |

Add `?planet=Reef%20sky` or `?seed=7` to the address for other worlds. Planet names are in `sources/AstrobotanyJS/docs/PLANETS.md` after `npm run setup`. It needs a browser with WebGPU or WebGL 2.

To change the explorer, edit `tools/build-explorer.mjs`. Then run `npm start` in `sources/crayon-humans`, and `node tools/build-explorer.mjs` from the top folder in a second terminal.

The pictures of the explorer are made with [Crayon Humans](https://github.com/hyp3rclaw/crayon-humans) by Crayon.

## Put it on Netlify

Import this repo in Netlify and deploy. `netlify.toml` already holds the build command, the output folder and the Node version, so leave the form as it is. Every push to `main` redeploys.

## What is in here

| Folder | Contents |
|---|---|
| `src/`, `index.html` | The Amazon |
| `src/alien/`, `alien.html` | The alien world |
| `public/` | The characters and the macaw |
| `docs/` | The pictures on this page |
| `vendor/` | The plant libraries, packed from ProcThreeTree and AstrobotanyJS |
| `tools/` | Setup and the scripts that made the characters |
| `.claude/skills/` | 32 agent skills. Claude Code loads them when opened in this folder |

## Get the source repos

The game does not need these to run. To study them or change the characters:

```sh
npm run setup
```

This downloads ProcThreeTree, threejs-skills, 3dviz-pro-max, threejs-cinematic-skill-for-agents, AstrobotanyJS, Crayon Humans and Humanoit (about 1.2 GB) into `sources/`, each at the exact version used here. three.js itself comes from `npm install`. Git ignores `sources/`.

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
