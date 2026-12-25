# Phase 8 — Flyer and character system audit

Date: 2026-12-23

## 1. What was checked

I ran the character, roster, selection, rig, preview, audio, store, wallet and
character-gated test files. I read `src/characterCatalog.js`, `src/roster.js`,
`src/volumeTwo.js`, `src/volumeTwo/flyerPreview.js`,
`src/volumeTwo/previewExpression.js`, `src/skinnedHero.js`,
`src/mergeCharacter.js`, the preview code in `src/menu.js`, `src/audio.js`
(cue profiles) and `src/main.js` (hero spawn path).

I also opened the live dev preview in the browser at 390 × 844 (touch
emulation) and walked the real screens: Choose Your Flyer, Character Gallery,
Store, the Store flyer sheet, and the Urban Jungle play route with a launched
flyer. I took screenshots at each step (`files/p8-*.png`).

The three Volume 2 GLB flyers (Zina Torque, Inês Maré, Ruby Encore) and all
their assets were preserved: no model, texture, portrait or prop file was
changed. No flyer was replaced with a placeholder.

## 2. Test runs

- Character/selection batch (19 tests): **19 passed** after the test fix in
  section 5 — catalog, roster, flyers, flyer-selection, flyer-rig, rig,
  skinned-hero, skinned-cache, skinned-priority, splash-flyers, garments,
  volume-two-mobile, phase08-roster, phase08-audition, flight-details,
  air-pose, intro, shop, merge.
- Audio/economy/ragdoll batch (28 tests): **28 passed** — shop, store, wallet,
  save, modes, audio, audio-lazy, audio-memory, music, scream, ragdoll, replay,
  ouch, ouch-bounce, ouch-idle, ouch-recharge, flyer-performance,
  prototype-fit, mobile-profile, challenge-rules, challenges, rewards,
  phase5-commerce, phase7-economy, crash-presentation, injuries,
  gallery-manual, scoring.
- Direct runs: `test/flyers.mjs` — 2567 checks passed;
  `test/volume-two-mobile.mjs` — 76 checks passed.
- `npm run build`: **passed** (8.99 s).
- Browser console: no character or asset errors. The only messages were the
  preview host's 403 for `manifest.webmanifest` (it returns 200 from the local
  dev server) and the expected `AudioContext` autoplay warning.

## 3. Results per requested item

### Character models load correctly — pass
- All 22 roster entries built a skinned model in Choose Your Flyer:
  `load: ready`, `volumeTwoPreview: true`, `propAttached: true` for every
  flyer after its download settled (the longest, Crash Nurse, needed more than
  the 1.3 s step I gave it; it was ready on the next pass).
- Asset cache stats after cycling the whole roster: 23 loads, 20 evictions,
  **0 failures**. The preview scene held 4 meshes / 4 textures / 1 skinned
  mesh, so disposal keeps memory bounded.
- All referenced files exist: `public/models/v2/*-hero.glb`,
  `public/models/v2/props/*-prop.glb`, `public/models/v2/portraits/*.webp`.

### Materials and textures display correctly — pass (visual)
- The 2048 × 1024 base-colour atlases, skin, hair, cloth and metal read
  correctly in menu and gameplay captures (`p8-roster-zina.png`,
  `p8-gallery-zina-idle.png`, `p8-play-zina-fly2.png`, `p8-store-zina-sheet.png`).
- Inês Maré keeps both skinned primitives, including the alpha-blended clear
  heels (`p8-gallery-ines-r1.png`; the GLB material check is in
  `volume-two-mobile`, which passes).

### Body parts are correctly aligned — pass
- Rest pose, menu poses, Showtime and Ragdoll flight show no detached or
  offset parts (screenshots above and `p8-play-ruby-fly.png`).

### Characters face the intended direction — pass
- Menu previews open at yaw 0 facing the player; all three models face the
  camera in the roster, Gallery and Store captures. In gameplay the flyer
  faces the travel direction (away from the chase camera) in the flight
  captures.
- Manual drag turned Zina to 86.6° in Gallery and the side view stayed
  coherent (`p8-gallery-zina-rot.png`).

### Character proportions are appropriate — pass
- Standing height fill in previews is 0.768–0.785 for every flyer; feet sit on
  the preview floor (floorY −0.96 for Zina/Ruby/aliases, −0.9577 for the Inês
  set). No stretching or shrinking between flyers.

### Animations do not distort geometry — pass (visual)
- Idle, Showtime, mid-air flight and the landed pose show no spikes, torn
  faces or stretched limbs in the captured frames. Extreme-pose seam limits
  were already checked in the supplied Verification.txt; I did not repeat a
  full pose sweep in the browser.

### Accessories remain correctly attached — pass
- Menu props load on demand and attach to the hand:
  - Zina: wrench is held through Showtime (`p8-store-zina-sheet.png`,
    `p8-gallery-zina-replay.png`).
  - Inês: rubber duck leaves the hand and returns (`p8-gallery-ines-r1.png`).
  - Ruby: microphone is in hand for the bow (`p8-gallery-ruby-r1.png`).
- Every roster entry reported `propAttached: true`. Gameplay clones do not
  carry the menu prop (checked in `volume-two-mobile`).

### Character selection previews function correctly — pass
- Choose Your Flyer: prev/next arrows and tap work; tap on the actor played
  Showtime and logged the cue; tapping outside the actor did nothing.
- Character Gallery: next-arrow cycling and Replay Performance worked;
  `#gallery-replay` restarted Showtime and logged `source: gallery-replay`.
- Store flyer sheet: 3D preview + prop rendered; tapping the stage logged
  `source: shop-tap` and played the performance.
- Fallback: with the V2 GLB requests blocked, the Gallery showed the existing
  procedural stand-in with a "RETRY FULL PREVIEW" control and
  `load.status: error`, then recovered when requests were allowed. The
  transparent WebP portrait is used as the fallback while the GLB loads.

### Idle animations function correctly — pass
- After Showtime ends the model returns to the Idle loop in roster and Gallery
  (`p8-roster-idle-return.png`, `p8-gallery-zina-after.png`). Blink and BrowLift
  morphs are driven by `previewExpression`.

### Unique selection animations function correctly — pass, with a note
- The three V2 Showtime clips work and return to Idle.
- Because all 22 flyers currently show one of the three V2 models (an earlier
  request: "make the other flyers have the same 3d models as the new woman
  characters"), every flyer now plays the Showtime clip of the model it is
  aliased to (Zina's, Inês's or Ruby's). The per-flyer pose sequences in
  `src/poses.js` still exist as the fallback path and are covered by tests, but
  they are not what the menu shows while a V2 model is in use.

### Character-specific audio lines function correctly — pass (logic + cue log)
- Every selection in Gallery and Choose Your Flyer logged its own catalog cue
  profile, delivered: e.g. NOAH `casual`, THE 9-TO-5ER `office`, VACATION
  DISASTER `tourist`, DUSTY DRIFTER `drifter`, ZINA `wrench`, INÊS `tide`,
  RUBY `encore`, with the catalogue pitch. The audio test suite passes.
- I could not hear the output: the headless browser blocks the AudioContext
  without a real user gesture, so audible playback was not verified by ear.

### Purchased characters remain selectable — pass
- In the preview with test access on, Zina showed EQUIPPED/EQUIP flows: from
  Gallery I clicked EQUIP, `equippedId` changed from `noah` to `zina-torque`,
  and it stayed `zina-torque` after a page reload. I later restored `noah`.
- The catalogue/roster/store unit tests cover buy → equip → save paths.

### Locked characters remain appropriately locked — pass
- With test access off (`?v2=0`): owned list was only `noah`; Zina (RARE,
  21,600), Inês (RARE, 24,000) and Ruby (EPIC, 31,200 → shortfall 4,417) all
  showed their purchase state and could not be equipped.
- Pressing the buy button for Ruby, whose price is above the balance, went to
  the Get Ouch Bucks screen. Pressing it for Zina opened the confirm sheet with
  the correct price and balance and CANCEL left balance and ownership
  unchanged.
- The dev-only `?v2=1` test access grants the three V2 flyers on the dev
  server only; the production build disables it (`import.meta.env.DEV` check).

### Character rarity and pricing display correctly — pass
- All 22 Store cards and roster entries showed the catalogue rarity and price
  (COMMON 4,000 → 10,800; UNCOMMON 14,400; RARE 21,600 → 24,000; EPIC 28,800
  → 36,000; LEGENDARY 48,000 and 54,000), and every entry sits in its rarity
  price band (`catalog`/`roster` tests pass).

### Selected characters appear correctly in gameplay — pass
- Equipped Zina: play route actor was `zina-torque` (skinned) in the sling,
  then in flight (`p8-play-zina-aim.png`, `p8-play-zina-fly1.png`,
  `p8-play-zina-fly2.png`).
- Equipped Inês and Ruby: actor was `ines-mare` / `ruby-encore`, visible in the
  sling and flight (`p8-play-ines-fly.png`, `p8-play-ruby-fly.png`,
  `p8-play-ruby-fly2.png`), with a clean landed pose on the Ruby capture.
- Aliased Noah showed the Zina model in the same way (`p8-play-start.png`).

### Ragdoll collision bodies align with character geometry — pass
- At rest/aim and in live flight, all 11 primary bones sat exactly on their
  Rapier bodies (distance 0.0000) and matched the body rotations, for Zina,
  Inês, Ruby and the aliased Noah. The 14 detail bones (wrists, fingers, feet)
  ride their drivers: `detailBindings` returned `follows: true` for footL,
  footR, wristL and wristR in the gameplay actor.
- The same 11-part ragdoll and masses are shared by all flyers; no collision
  proxy was changed.

## 4. Architecture for future GLB replacements

Current state: all 22 flyers map to one of the three supplied V2 models through
`FLYER_MODEL_ALIASES` in `src/volumeTwo.js` (the earlier user request). Each
flyer keeps its own name, rarity, price, cue profile, animation key and save id.

Adding a flyer's own GLB later is a small data change:
1. Put `public/models/v2/<id>-hero.glb` (and optionally a prop and portrait).
2. Add `{ id, hero, prop, portrait }` to `VOLUME_TWO_FLYERS` in
   `src/volumeTwo.js` (its own id as `id`).
3. Remove that flyer's line from `FLYER_MODEL_ALIASES` (or leave it; the
   flyer's own `BY_ID` entry wins).

No menu, physics, store or progression code needs to change: the Gallery,
Choose Your Flyer, Store cards, thumbnail/portrait fallback, asset cache,
gameplay spawn and replay all look up the id through `isVolumeTwoFlyer`,
`volumeTwoHeroUrl`, `volumeTwoPortraitUrl`, `volumeTwoPropUrl` and the catalog.
The catalog price stays the flyer's existing price. The GLB must use the same
11 driver bones (pelvis, torso, head, arms, forearms, thighs, shins) and feet
to the −0.96 sole line, as the supplied models do.

Gap fixed in this phase: `src/volumeTwo/flyerPreview.js` used to throw
"Incompatible volume 2 preview" for any id other than the supplied three,
which would have left a future GLB as a static menu model with no Idle or
Showtime. It now accepts any id: the new model gets the embedded Idle/Showtime
clips and the hand-prop grip movement (the three supplied models keep their
own choreography unchanged).

Remaining limitation for later: the asset cache is keyed by flyer id, so
several aliased flyers each hold a separate copy of the same GLB (bounded by
the cache limit, 3 on phones / 4 default). That costs memory but does not break
anything; keying by model id would be an optimisation for the GLB phase.

## 5. Changes made

1. **`test/flyers.mjs` — stale test assertion (test fix).**
   The test required `costume` to add torso detail for every flyer except
   Noah. The three V2 flyers carry their clothing inside the GLB and have
   `costume: []` by design, so the check now runs only when a flyer has listed
   costume pieces. All other checks (parts, facing, seams, triangle budget,
   flatten) still run for all 22. Before: 3 failures of 2570; after: 2567
   checks pass.
2. **`src/volumeTwo/flyerPreview.js` — future GLB support (architecture).**
   Unknown model ids no longer fail the preview; they use the generic
   hand-grip prop move. Verified by `volume-two-mobile` (76 checks),
   a small smoke script (`tmp/p8-future-glb.mjs`) and the Store flyer sheet
   preview after the change.

No confirmed rendering, selection, ownership, pricing or ragdoll defect was
found in the character system, so no other game code was changed.
Backups: `tmp/p8-backup/flyers.mjs`, `tmp/p8-backup/flyerPreview.js`.

## 6. Limits

- Visual checks were done on the mobile viewport (390 × 844) in the Urban
  Jungle map only. Splash World, Theme Park, challenge modes, replays and
  desktop sizes were not re-viewed in the browser this phase (covered only by
  the headless rig/physics tests where they exist).
- Audio could not be heard in the headless browser; only the cue log and the
  audio tests verify it.
- No physical phone was used; touch was emulated by the browser.
- The production build was built but not loaded in the browser. The dev-only
  V2 test access in production is verified by code reading only.
- The preview profile changed during testing: balance rose from 23,364 to
  26,783 from a test launch, and the equipped flyer was restored to `noah`.
  No purchase was confirmed.
- `manifest.webmanifest` returned 403 from the preview host only (200 from the
  local dev server); this is unrelated to the character system.
- Not committed, pushed or deployed.
