# Phase 3 — complete playable flyer roster overhaul

Phase 3 takes the Phase 2 skinned hero pipeline (glTF skinned mesh, 1024 px atlas,
11-bone rig, fallback builders kept for `?proto=a|b|c|d`) and applies it to all
16 flyers in `src/characterCatalog.js`: Noah, The 9-to-5er, Vacation Disaster,
Castaway, Crash Nurse, Dusty Drifter, Jack Crash, Captain Catastrophe, Viper Vale,
Jungle Jinx, Emerald Ace, Midnight Mercy, Riot Rex, Throttle, Bonehead and Chrome
Reaper. The catalog has no other playable characters.

## Sheets

| File | What it shows |
| --- | --- |
| `sheets/character-phase3-after.png` | 4×4 face roster, actual skinned renders from `studio.html?char=<id>&view=face&angle=three&still=1` |
| `sheets/character-phase3-bodies.png` | 4×4 full-body roster, same studio path with `view=body` |
| `sheets/character-phase3-vs-ps2.png` | Side-by-side: `files/character-ps2-after.png` (PS2-style pass) vs the Phase 3 face roster |

The same three images are in `files/` for the chat sources:
`files/character-phase3-after.png`, `files/character-phase3-bodies.png`,
`files/character-phase3-vs-ps2.png`.

## Comparison with `character-ps2-after.png`

At phone width (430 px) the old sheet reads as one head shape with swapped hats,
hair colours and eye swatches. The Phase 3 sheet keeps the same clean early-2000s
console palette but changes the silhouette of every head:

- **Skull and face shapes:** jaw width, chin length, cheekbone height, forehead
  width, face length, neck width, ear size, hairline and head tilt are now
  per-flyer parameters (`PHASE3` in `tools/hero_cfg.py`), not one shared head.
  Examples: Viper Vale has a narrow pointed jaw and thin neck; Dusty Drifter a
  wide square jaw with age lines and a brow scar; Jungle Jinx round cheeks,
  freckles and a small chin; Captain Catastrophe a heavy jaw with a broad
  forehead; Midnight Mercy a narrow face with eyeliner.
- **Eyes and brows:** eye height, tilt, spacing, size, brow thickness and brow
  height vary per flyer (Riot Rex low sharp brows, Crash Nurse high round eyes,
  Viper Vale big tilted eyes, Captain Catastrophe heavy lowered brows).
- **Faces modelled, not painted:** eye globes, lids, lashes, brows, modelled
  nose with nostril wings and bridge, lips with expression, modelled ears with
  helix rim and concha, beards as geometry (pirate moustache curls, full beard
  bands), and glasses (round, shades, eyepatch) in 3D.
- **Textures:** 1024 px atlas with face planes, freckles, blush, age lines,
  scars, under-eye shadow, stubble and rare textures (brushed robot metal,
  porous bone with sutures and a crack, smoked visor, glossy helmet paint,
  woven sash, suit twill, bandage plaster with ink signatures, leather, wool,
  linen, brocade, studded vest, jersey, racing fabric, cargo, ripped denim).
- **Clothing detail:** seams, pocket flaps, tie clip, suit buttons, nurse ID
  badge and cap cross, vest studs and spikes, tunic gold trim, epaulettes and
  braces, boot soles with tread, laces and eyelets, shoe shanks, belt buckles,
  pleated skirt folds and cast wraps.
- **Specific flyers:**
  - **The 9-to-5er:** tailored suit shell with lapels, collar, knotted tie and
    tie clip, pocket flaps and a rebuilt structured briefcase (lid seam, clasps,
    handle, document folder).
  - **Crash Nurse:** nurse dress with apron panel, stethoscope and chest piece,
    ID badge, folded white cap with a red cross that sits on the crown, and
    nurse clogs with thick soles, straps and a red cross.
  - **Castaway:** slimmer layered plaster cast on torso, arm and leg with wrap
    ridges, ink signatures on the bandage texture, arm sling, and a head wrap
    that hugs the forehead with knot and tails.
  - **Captain Catastrophe:** tricorn with gold band, upturned flaps, gold trim,
    skull charm and feather plume; crimson sash, epaulettes with fringe,
    double-breasted coat, cuffs, waistcoat buttons and boots.
  - **Emerald Ace:** fantasy tunic with gold V-neck/hem trim, cap sleeves over a
    cream undershirt, leather belt with pouch, tall boot cuffs, long swept
    pointed ears and a green cap with gold band and long tail.
  - **Riot Rex:** taller 8-spike red mohawk with a shaved side stripe, ear rings,
    eyebrow bar, septum ring and lip ring, studded collar and vest, shoulder
    spikes, wristbands with studs, chain, ripped knees and buckled boots.
  - **Throttle:** lofted full-face motorcycle helmet with a smoked visor band,
    side pivots, chin bar with dark vent grille, padded neck roll, rear spoiler,
    sponsor roundel and painted racing stripes.
  - **Bonehead:** recognisable skull with dark eye sockets and orbital rims,
    brow ridges, cheekbone arches, nasal aperture, upper jaw with two rows of
    teeth (one gold), U-shaped mandible and chin block; skeleton torso with
    spine, five pairs of ribs meeting the sternum, collarbones, scapulae and bow
    tie; bony pelvis with ilium wings, sacrum, hip sockets and pubic arch; thin
    arm and leg bones with joints.
  - **Chrome Reaper:** plated machine head with steel face plate, brow guard,
    glowing sensors, cheek plates, jaw grille, ear discs, cooling slots, panel
    seams, bolts and an antenna; robot torso with core bezel, glowing vents,
    rear power pack and exhaust pipes; exposed ball joints, pistons and glow
    strips on arms and legs.
- **Silhouettes:** body proportions are driven by `shoulder`, `belly`, `chest`,
  `waist`, `hip`, `arm`, `leg` and `neck` per flyer (Captain Catastrophe bulky,
  Viper Vale / Midnight Mercy / Jungle Jinx narrow and light, Chrome Reaper
  broad-shouldered, Bonehead skeletal).

The improvement is visible at normal mobile size: the new sheet shows distinct
facial structures, real geometry for noses, ears, teeth and helmet/visor parts,
and material-specific surface detail where the old sheet shows one repeated
painted face.

## Integration and preservation

- All 16 GLBs live in `public/models/*-hero.glb`; meta in
  `docs/hero-roster/<id>-meta.json` (Noah: `docs/phase2-character-comparison/noah-hero-meta.json`).
  Each is within the 8k–15k triangle budget (9,362–14,982) and 1.69–1.87 m tall.
- `src/skinnedHero.js` and the existing main/menu/studio wiring are unchanged in
  behaviour; the same hero GLBs feed the gallery, Choose Your Flyer, store,
  sharing, normal gameplay, Daily Launch, Challenge Arena and replays.
- Catalog IDs, prices, rarity, purchases, progress, selection animations and
  audio identity are untouched. Legacy fallback builders and `?proto=a|b|c|d`
  still work.

## Checks run

- `python3 tools/build_hero_glb.py` — 16/16 built, all inside budget.
- `node test/run-all.mjs --group unit --only skinned-hero,garments,compat,catalog,roster` — 5/5 passed.
- `node test/flyers.mjs`, `test/flyer-rig.mjs`, `test/ragdoll.mjs`,
  `test/prototype-fit.mjs` — all passed.
- `npm run build` — see the Phase 3 summary.

## Not checked

- No real-phone play session (frame rate, touch feel), and the in-game
  gallery/store/Daily Launch screens were not individually re-screenshotted
  after the final rebuild; the studio renders and the automated checks above are
  the visual evidence.
