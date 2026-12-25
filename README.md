# OUCH! Ragdoll Mayhem

Complete web game: source code, all assets, 3D models, audio, tests, docs and
tools. Ready to open, run and change.

Live copy: https://ouch-game-new.beacon.host (temporary Beacon hosting, expires
26 Dec 2026, 05:17 UTC).

## Quick start

You need Node.js 18 or newer.

```sh
npm install        # installs three, rapier and vite (from package-lock.json)
npm run dev        # starts the game at http://localhost:5173
npm run build      # writes the production site to dist/
npm run preview    # serves dist/ locally
```

## What is in this repository

```
index.html             Vite entry page (HUD, menus, overlays)
style.css              all game styles
src/                   123 game modules (three.js + Rapier physics)
public/                all game assets: audio, music, models (GLB), textures,
                       levels, backdrops, demo reels
test/                  150 test files
docs/                  design and audit notes for every phase
tools/                 asset build scripts (Python / Node) and source art
ouch-tools/            texture/model bake scripts for the Godot port
ouch-godot/            Godot 4.4.1 project of the port (work in progress)
package.json           scripts and dependencies
package-lock.json      exact dependency versions
vite.config.js         build config (code-splitting rules)
*.md (root)            audio credits/licensing, level audit, release QA notes
```

`node_modules/` and `dist/` are not stored here. `npm install` and
`npm run build` create them.

The Godot port in `ouch-godot/` is a separate, unfinished project. The web game
is the one in `src/`.

## How to play

1. Open the title screen and press PLAY.
2. Drag back from the character to aim the slingshot, then release to fly.
3. Fly into people and props to cause damage and score.
4. Use the menus for store, characters, levels, challenges, daily launch,
   gallery and options.

Controls work with mouse, touch and keyboard.

## Recent changes (25 Dec 2026)

- Every enabled button, card and arrow now responds on the first tap or click.
  This is done by `src/instantTap.js` (installed from `initInput()` in
  `src/main.js`). It fires the action on a clean pointer-up and swallows the
  browser's duplicate click. Level picker arrows now use the normal click
  path (`stepLevel(dir)` in `src/menu.js`).
- The glass shatter animation and sound on menu/pause/retry buttons were
  removed. Breaking glass inside gameplay is unchanged.
- `npm run build` passes and the live site was republished from this code.

## Tests

```sh
npm run test:unit                      # unit group
node test/instant-tap.mjs             # 67 checks: instant tap layer
node test/menu-first-tap.mjs           # 45 checks: first-tap menu behaviour
node test/phase29.mjs                  # level picker checks
npm test                               # full runner (some groups are heavy)
```

Known pre-existing failure: the `platform` unit test fails because
`src/trajDebug.js` uses `Array.prototype.at`. It is unrelated to the button work.

## Notes for whoever picks this up

- The game is a Vite + three.js 0.169 + Rapier 0.14 web app. No backend.
- Save data is stored in the browser (localStorage).
- `src/audio.js` is large (~230 KB) and holds the procedural audio system.
- Assets are large: `public/models` is 72 MB and `public/music` is 36 MB.
- Audio credits and licences are in `AUDIO-CREDITS.md` and
  `AUDIO-LICENSING-REGISTER.md`.
