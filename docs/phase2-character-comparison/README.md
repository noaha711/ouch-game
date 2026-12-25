# OUCH — Phase 2: Character model architecture and visual quality upgrade

Status: **candidate only** (`?proto=d`). The shipping Noah and the rest of the roster
are unchanged and remain the fallback. Nothing in this phase is committed or pushed.

## What changed

- Added an offline, repeatable character generator in `tools/` (Python 3 + NumPy + Pillow).
  It writes an original glTF 2.0 binary at `public/models/noah-hero.glb` with:
  - one skinned mesh, two primitives (opaque body, nearly clear lenses),
  - 11 bones named exactly like `PART_DEFS` in `src/ragdoll.js` (flat root bones at the
    same rest origins, inverse bind matrices = `-rest`),
  - 14,728 triangles (14,696 opaque + 32 glass), 7,873 vertices, height 1.736 m,
  - 2 materials, embedded 1024×1024 base-colour atlas and 1024×1024 normal map,
  - 1,570,564 bytes (1.50 MiB) on disk.
- Added `src/skinnedHero.js`: loads the GLB with Three's `GLTFLoader`, builds a
  `SkinnedMesh` bundle with the same `Map<part, Group>` shape, copies each Rapier part
  body transform into its bone every frame, and provides authored studio poses.
- `src/main.js`: when `?proto=d` is present, preloads the GLB, adds the skinned root to
  the scene, syncs it from the existing eleven Rapier bodies, and falls back to the
  shipping Noah if the asset cannot load. Joint limits, colliders and physics are not
  changed.
- `src/studio.js`: renders `?proto=d`, supports shared comparison poses for all
  candidates, and exposes the studio internals on `window.__studio`.
- `src/prototypeCharacters.js`: registers prototype `d`.
- `test/skinned-hero.mjs`: validates GLB container, skin, 11 bones and rest origins,
  inverse bind matrices, weight normalisation, triangle budget, bounds, materials,
  1024 px PNG textures, metadata, and runtime wiring / fallback path.
- `docs/phase2-character-comparison/`: meta JSON, atlas/normal previews, 40 individual
  renders, and 8 labelled contact sheets.

Regenerate the runtime asset with:

```bash
python3 tools/build_hero_glb.py
```

## Stage A — available tools and pipeline

- No Blender, trimesh, pygltflib, SciPy, OpenCV or matplotlib in the build environment.
- Available: Python 3.12 with NumPy + Pillow, Node 24, npm, the project's Three.js
  0.169.0 and Rapier 0.14.0. The runtime loads with the existing `GLTFLoader`; no
  Python or Blender is needed on the player's device.
- All geometry, UVs, skin weights, textures and the GLB writer are original code in
  `tools/hero_mesh.py`, `hero_texture.py`, `hero_parts_head.py`,
  `hero_parts_torso.py`, `hero_parts_limbs.py` and `build_hero_glb.py`.
- No external meshes or textures were downloaded or used. Licensing status of the
  delivered asset is therefore the project's own. If a later art pass buys a commercial
  base mesh or scanned clothing, the licence must allow redistribution inside a
  shipped game and modification; none is required for this prototype.

## Stage B — existing prototypes

`?proto=a` (Realistic), `?proto=b` (Stylized-real) and `?proto=c` (Detail showcase)
were rendered and compared with shipping Noah. All three still use rounded / egg-like
heads with painted facial detail, cap-like hair and rigid, visibly segmented limbs
with gaps at elbows and knees. They offer some surface and clothing colour detail but
no authored facial anatomy and no continuous deformation, so none was adopted for the
shipping roster. Their documented budgets in `docs/character-prototypes.md` are also
larger than the gameplay target.

## Stage C/D — new hero prototype

`?proto=d` uses a continuous skinned visual mesh driven by the same eleven Rapier
bodies:

- modelled skull with tapered jaw / chin, cheeks, eye sockets, neck;
- geometric eyeballs with large brown irises / pupils / catchlight, relaxed upper and
  lower eyelids resting on the iris, lashes, expressive eyebrows, ears, a short shaped
  nose with bridge, tip and alae, fuller tapered lips with a seam, and round glasses
  with clear lenses;
- a thin dark under-cap covered by 17 layered swept hair sections: five front sweep
  shingles from a side part, three crown cross-sweeps, six swept-back side layers and
  three nape shingles. Each is a wide, flattened, tapering shingle that overlaps its
  neighbours and lifts at the tip, so the mass reads as stacked hair layers;
- a tank top under an open hoodie with ribbed hem and cuffs, zipper tapes, pocket
  welts, hood roll and back drape, drawstrings and eyelets, denim jeans with pockets
  and rolled cuffs, and constructed sneakers (sole, upper, tongue, laces, seam, heel tab);
- blended skin weights around shoulders, neck, elbows, hips and knees, plus rigid
  hands and feet, and invisible colliders (the Rapier bodies are untouched).

## Stage E — targets

| Target | Result |
| --- | --- |
| Gameplay hero 8,000–15,000 triangles | 14,728 — in budget |
| Gallery variant up to 25,000 | same asset, below cap |
| 1024–2048 textures | 1024×1024 base colour + 1024×1024 normal |
| Efficient materials | 2 (`NoahHeroOpaque`, `NoahHeroGlass`) |
| Original UV-mapped clothing / authored face | yes, all original |
| Mobile compression | **not done**: embedded PNGs only; no KTX2/Basis or mesh compression yet |

## Stage F — visual comparison

All renders were made in the real `studio.html` page from the browser under one fixed
set of lights, background, camera and framing per view. Poses use one shared authored
joint-pose set for all five candidates so silhouettes can be compared. A/B/C and Noah
pose rigidly (their existing architecture); D deforms its skinned mesh.

Contact sheets (all five in the same order: Current Noah, A, B, C, D):

- [01 front upper body](sheets/01-front-upper.png)
- [02 side upper body](sheets/02-side-upper.png)
- [03 three-quarter upper body](sheets/03-three-quarter-upper.png)
- [04 full body](sheets/04-full-body.png)
- [05 facial close-up](sheets/05-face-closeup.png)
- [06 slingshot pose](sheets/06-pose-sling.png)
- [07 mid-flight pose](sheets/07-pose-flight.png)
- [08 ragdoll impact pose](sheets/08-pose-impact.png)

Full-resolution crops for every candidate and view are in `renders/`
(`noah-…`, `a-…`, `b-…`, `c-…`, `d-…`). Atlas previews: `noah-hero-atlas.png`,
`noah-hero-normal.png`; asset metadata: `noah-hero-meta.json`.

### Honest assessment of the actual renders

**What is clearly better in D**

- It is a real authored glTF skinned character, not primitives: the side and
  three-quarter views show a projecting nose, brow/socket depth, round glasses, layered
  swept hair, hood and drawstrings, layered shirt/hoodie and constructed sneakers.
- In slingshot, flight and impact poses the shoulders, elbows, hips and knees bend as
  continuous surfaces. Noah, A, B and C show hard gaps and exposed joint ends at the
  same poses.
- After the face appeal pass, the close-up reads much calmer: the upper lid covers the
  top of the enlarged iris, the brows sit closer to the eyes, the nose is shorter and
  narrower, the lips are fuller with tapered corners and a small smirk, and the hair is
  a clear set of overlapping swept sections instead of a cap with tubes on top.

**What is still weaker than the shipping hero**

- Facial close-up: D is now characterful in a deadpan-nerd way, but it still looks
  more like a stylised puppet than shipping Noah's painted comic face. The round
  glasses dominate, the side hair clumps are chunky, the lips are still fairly flat
  strips, and the face is narrower/longer than Noah's.
- Full body: D is still lankier than Noah and the A/B/C builds; the hoodie reads a
  little mottled at distance; hand/finger anatomy is still simple.
- Gameplay gaps: the skinned mesh has no vertex colours, so the existing bruise /
  body-damage repaint (`bodyDamage`) does not paint on D; the painted blink animation
  is not wired to D's eyes; fingers and shoes are rigid to their hand/foot bones.
- Asset size: 1.50 MiB with uncompressed PNG textures. It meets the texture-resolution
  target but not the mobile-compression target yet.

**Verdict:** the new architecture is a real step forward and is safe to try with
`?proto=d` (it falls back to shipping Noah if loading fails). The face pass fixed the
wide stare, nose/lip balance and cap-like hair, so D is now a credible stylised
candidate. It is still **not a clear all-view upgrade** over current Noah, mainly
because of the narrow face shape and lanky body proportions. Per the brief, the roster
and default Noah were **not** converted. Recommended next pass before any adoption:
body proportion pass, wire blink and damage colour, then texture compression
(KTX2/Basis) with an on-device size/frame check.

## Checks run

- `python3 tools/build_hero_glb.py` — generated 14,728-tri GLB (1.50 MiB).
- `node test/run-all.mjs --group unit --only skinned-hero,garments,compat,catalog`
  — 4/4 passed (`skinned-hero` 0.1 s).
- `npm run build` — passed.
- Browser (Chromium preview) observations: all 40 comparison renders viewed as sheets;
  `index.html?proto=d&play=1` boots without error and shows the skinned hero seated in
  the launcher (the slingshot hold pose), synced from the Rapier bodies.

## Not checked

- No physical iPhone / Android test, touch drag → launch → live ragdoll flight with D,
  audio, or frame-time profiling.
- The pose shots are authored studio poses on the same joint set, not live Rapier
  simulation frames.
- No tests were added for the Bruise/blink gaps noted above because they are absent
  features, not regressions.

## Full roster rollout (16 skinned flyers)

Every playable flyer now has its own skinned GLB built by the same generator:

- `python3 tools/build_hero_glb.py` builds all 16 (`--only <id>` builds one).
- Outputs: `public/models/<id>-hero.glb` (`noah-hero.glb` for Noah), per-flyer
  metadata in `docs/hero-roster/<id>-meta.json`, and the Noah atlas/meta copies
  in this folder.
- Each GLB uses the same 11-bone rig as `PART_DEFS`, 1024 px base-colour and
  normal atlases, and 9,254–14,890 triangles (inside the 8k–15k budget).
- Per-flyer configs live in `tools/hero_cfg.py`; geometry is split across
  `hero_parts_head.py`, `hero_parts_style.py`, `hero_parts_gear.py`,
  `hero_parts_torso.py`, `hero_parts_outfit.py`, `hero_parts_limbs.py` and
  `hero_parts_outfit_limbs.py`; `hero_texture.py` paints the atlas.
- Runtime: `src/skinnedHero.js` caches one asset per flyer, clones a fresh
  skeleton per instance (`SkeletonUtils.clone`), and exposes
  `preloadAllSkinnedHeroes`, `buildSkinnedHero(parts, id)` and
  `applySkinnedMenuPose`. `main.js` preloads all 16 at boot and uses the skinned
  body in gameplay; `menu.js` uses it for roster/gallery/shop models; `studio.js`
  loads the requested `?char=<id>` skinned GLB. `?proto=a|b|c|d` and the old
  builders remain as fallback.
- `test/skinned-hero.mjs` now validates all 16 GLBs and the runtime wiring.
- Browser check: all 16 studio body renders viewed, roster screen shows the
  skinned models with the menu pose, and the game boot requested all 16 GLBs
  with no script errors. Live ragdoll flight with every flyer was not played
  through in this pass.
