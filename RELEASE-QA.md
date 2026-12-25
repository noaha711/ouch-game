# OUCH! — Release QA and Readiness Report

**Date:** 18 December 2026 (Phase 1 audit update)
**Scope:** all three playable levels — **Urban Jungle** (street / `downtown`), **Splash World** (water park / `waterpark`) and **Theme Park** (`themepark`) — plus the character, rule, shop, save and audio systems covered by the automated suites.
**Archive audited:** `ouch-full-2026-12-18.zip` (907+ files; 90 automated test scripts)
**Backup before Phase 1 changes:** `backups/backup-before-phase1-2026-12-18.tar.gz`

This report is a summary of the Phase 1 engineering audit and of the earlier level audits in
`LEVEL-AUDIT.md`, `docs/audit-three-levels-part20.md` and `docs/qa-part21.md`. It does not
replace a person playing the game on a real device.

---

## How the words "tested" are used here

| Term | What it means in this report |
| --- | --- |
| **Automated** | A Node script drives the real game modules and exits non-zero on failure. Run all of them with `npm test` (the new `test/run-all.mjs` runner). |
| **Simulated** | A headless harness builds the real level, ragdoll and physics world and drives scripted throws at the game's 120 Hz: `stress-urban`, `stress-splash`, `stress-extreme`. It measures physics, not feel. |
| **Unit** | Pure data, rules, audio maths and model checks that do not start Rapier (`npm run test:unit`). |
| **Live gameplay** | A person opens a level in a browser or on a device and plays it. A cloud-browser load and pointer-drag check was recorded in `docs/qa-part21.md`; no physical phone or tablet play session has been done. |
| **Manual verification** | Anything that still needs eyes, ears or a real device. Listed in section 6. |

---

## 1. Phase 1 — audit findings and confirmed fixes

| # | Finding | Root cause | Correction | Verification |
| --- | --- | --- | --- | --- |
| 1 | **Human Bowling:** one pin was knocked over before the player touched anything (`props sleep upright, not knocked over` failed 1 !== 0) | The bowling rack at `x = 30, z = 0` overlapped the phase 5 roadworks chain (`chainBarrier6`, `chainCone7`). The renderer cleared level furniture inside a challenge in `main.js`, but the headless arena spawn did not, and the test spawned every challenge in one shared world (Explosive Frenzy's core barrel also sits at `x = 30, z = 0`). | Moved the clear-zone logic into `challengeArena.js` (`challengeClearZone`, `clearChallengeArea`). `spawnChallengeArena` now clears the same colliders as the game before the first physics step; `main.js` shares the helper and hides the matching meshes. No score auto-reset was added. Test uses one isolated level+world per challenge, checks all 10 pins upright at **2.5 s, 5 s and 10 s**, and repeats after a restart (`level.reset()`), also at 2.5 / 5 / 10 s. | `test/challenge-arena.mjs`: 11 passed, 0 failed |
| 2 | **Airborne Assault:** test expected 150 for a 60 m flight; configured scoring paid 210 | The test assumed the generic fallback (35 m free, 6/metre). Airborne Assault intentionally sets `distanceFree: 30`, `distancePerMetre: 7` to match its larger downtown flight course (Ferris Launch similarly sets 40/5). The economy was correct. | Kept the game economy unchanged. Rewrote the test to assert the configured values (60 m → (60−30)×7 = **210**), added a free-distance check, a Ferris Launch check, and separate fallback tests for a mode with no distance strip (60 m → (60−35)×6 = **150**) and a partial override. | `test/challenge-rules.mjs`: 24 passed, 0 failed |
| 3 | **Urban Jungle ice slide:** body slid 3.9 m from 8 m/s; test expected at least 4 m | Not friction or damping. The fixture dropped the body at `z = 0` in the middle of the road, straight into the phase 5 roadworks chain (`chainCone2`, `chainBarrier2`). On a clear stretch of the same road the same push slides about 7 m. | Preserved all surface/ragdoll physics and normal ground movement. Moved the fixture to a verified clear stretch of road east of the chain (`x = 88, z = 1.2`, settling between the two traffic lanes), added a guard that fails if the stretch is not clear, and kept the 4 m minimum and 26 m maximum. Result: **7.2 m glide, settles at 1.7 s**. | `test/city.mjs`: passes (7.2 m) |
| 4 | **Road chain conflict:** `critters` road clearance failed on 10 objects (`chainCone*`, `chainBarrier*`) | The roadworks chain down the centre line is intentional gameplay furniture (8 cones + 8 barriers), not stray props. The clearance test did not distinguish median props. | Tagged the chain props `median: true` in `level.js`. Updated the clearance test to ignore median props and separately assert: 16 expected chain props are inside the centre strip (`|z| ≤ 0.35 m`), no traffic path overlaps any of them (**tightest clearance 1.24 m**), and a low 11 m/s hit on the centre line starts a chain reaction (**chainCone1 → chainBarrier1** both displaced > 0.3 m). No props were removed. | `test/critters.mjs`: passes; `low-launch chain: chainCone1 -> chainBarrier1` |
| 5 | **Character material compatibility:** `compat` failed with `noah: torso uses the shared cheap materials` | Outdated assertion. Characters now use the shared PS2 character material (`MeshStandardMaterial` with the fabric atlas, matte roughness floor 0.62, PS2 dithering) introduced by the character/PS2 shading pass; costume pieces are batched into it by `flattenCharacter`. A latent shape-bound check also had to allow the intentional curvy pelvis scale of 1.21 (was capped at 1.20). | Kept the improved character graphics. Updated `compat.mjs` to test the final runtime build after `flattenCharacter`: every standard material is either the shared fabric material or the marked painted face (`ps2Face`), all body parts share one material instance, one compiled shader program key per pipeline, atlas texture reuse, cache cap of 16, phone atlas limits (hero/roster/menu ≤ 1K, crowd ≤ 256), desktop sizes, and `disposeCharacterVisual` frees merged geometry only (never the shared material/atlas). | `test/compat.mjs`: **5,992 checks passed** |
| 6 | **Default `npm test` ran only 23 of 90 scripts** | The script was a hand-written `&&` chain and had no per-test timeouts, durations or failure summary. | Added `test/run-all.mjs`: discovers all 90 scripts, runs each in its own Node process, splits **unit** (40, no Rapier), **physics** (47, includes audits and heavy harnesses) and **stress** (3: `stress-urban`, `stress-splash`, `stress-extreme`). Prints per-test status, duration, failed assertion lines, timeouts (killed, never counted as pass), environment limitations and a final summary; `--group`, `--only`, `--timeout` (seconds), `--list`, `--verbose`, `--json report.json`. Package scripts: `npm test` (all), `npm run test:unit`, `npm run test:physics`, `npm run test:stress`. Timeouts: unit 60 s, physics 300 s, heavy physics 900 s, stress 1800 s. | 90/90 pass after the two harness corrections below; forced-timeout check reported `TIMEOUT` and exit 1 |
| 6a | **Extra harness finding from the full run:** `park-attractions` failed `every flume works, not just the big one` — `twin-blue (entered, 3.6 m)` | The test only simulated 420 frames (3.5 s) per flume. The long blue twin spiral needs about 6.5 s to carry a body to the pool; a single-flume probe showed it reaching the pool (11.5 m drop) by 6.5 s, so the ride itself works. | Extended the flume test window to 900 frames (7.5 s). No game physics or flume geometry changed. | `park-attractions` re-run: PASS (7.1 m); all 22 flumes finish |
| 6b | **Extra runner finding:** `pool-entry` reported `TIMEOUT` at 300 s | The pool-entry harness is a heavy multi-step simulation and needs about 5.2 minutes on the test machine; it was not in the heavy-timeout set. | Added `pool-entry`, `water-play`, `lazy-river`, `park-attractions`, `coaster`, `phase3` and the other long simulations to the heavy-physics set; heavy limit is 900 s (15 min), stress limit is 1800 s (30 min). Timeouts still always fail. | `pool-entry` re-run under the new limit: PASS (5.2 m) |
| 7 | **`RELEASE-QA.md` outdated:** said Theme Park was an unavailable placeholder and described only two levels | Document predated the Theme Park level and the PS2 pass. | Regenerated this report: all three playable levels included, Phase 1 fixes recorded, retested results recorded, remaining manual verification listed. | This file |

No game engines were migrated. Character IDs, prices, ownership, saves, level layouts and the
scoring economy were not changed. All edits are in `src/challengeArena.js`, `src/main.js`,
`src/level.js`, `src/noahModel.js` (material marker only), `test/challenge-arena.mjs`,
`test/challenge-rules.mjs`, `test/city.mjs`, `test/critters.mjs`, `test/compat.mjs`,
`test/park-attractions.mjs` (simulation window only), `test/run-all.mjs` (new), `package.json` (test scripts) and this report.

---

## 2. Automated test results on this build

**Runner:** `npm test` → `node test/run-all.mjs`
**Environment:** Node v24.22.1, Linux x64, 4 CPUs, 7.8 GB RAM, headless (no browser DOM, WebGL/GPU, speaker or touch input).

| Group | Scripts | Passed | Failed | Timed out | Errors | Result |
| --- | --- | --- | --- | --- | --- | --- |
| Unit | 40 | 40 | 0 | 0 | 0 | PASS |
| Physics | 47 | 47 | 0 | 0 | 0 | PASS |
| Stress | 3 | 3 | 0 | 0 | 0 | PASS |
| **Total** | **90** | **90** | **0** | **0** | **0** | **PASS** |

**Run details:**
- Unit: 40/40 passed, 0 failed, 28 s.
- Physics: first full run gave 45 passed, 1 failed (`park-attractions`, fixed in 6a) and
  1 timed out (`pool-entry` at 300 s, fixed in 6b). Both were re-run on the corrected code and
  limits and passed (`park-attractions` 7.1 m, `pool-entry` 5.2 m). Final physics result:
  **47/47 passed, 0 failed, 0 timed out, 0 errors**.
- Stress: 3/3 passed in 9.5 m total — `stress-extreme` 3.7 m (96/96 checks), `stress-splash`
  3.8 m (no anomalies in 227 s of stress, 143 s simulated play, 936 bodies, 924 props) and
  `stress-urban` 2.0 m (every launch stayed finite, kept its joints, hit its target and came
  to rest).
- Total automated: **90/90 pass**.

**Build:** `npm run build` — exit 0 (`vite v5.4.10`, built in ~9 s; output `dist/assets/index-*.js`, chunk-size warning only).

**Runner behaviour checks:**
- A forced short timeout (`node test/run-all.mjs --only aim --timeout 0.01`) is reported as `TIMEOUT`
  and the runner exits non-zero; a timeout is never converted into a pass.
- The runner rejects unknown test/group names and an empty selection with a non-zero exit.

**Phase 1 focused checks (all pass):**

| Script | Result |
| --- | --- |
| `node test/challenge-arena.mjs` | 11 passed, 0 failed — all 10 pins upright at 2.5 / 5 / 10 s and after restart |
| `node test/challenge-rules.mjs` | 24 passed, 0 failed — configured Airborne Assault 210, Ferris 150, fallback 150, partial override |
| `node test/city.mjs` | passes — ice slide 7.2 m, settles 1.7 s; shops enterable; traffic on own layer |
| `node test/critters.mjs` | passes — 0 stray road props, 16 median props, 1.24 m lane clearance, low-launch chain reaction |
| `node test/compat.mjs` | 5,992 checks passed — shared materials, one shader key, atlas reuse/caps, mobile limits, safe disposal |

**Environment limitations of the automated suites:**
- No browser DOM, WebGL canvas, GPU, speakers or touch input. Tests that mention
  `window`/`document`/Web Audio use their own stubs or pure models.
- Visual output, real-phone frame rate, heat, battery and control feel are not covered.
- Screenshots and manual visual review are not automated.

---

## 3. Level-by-level status

The level numbers below come from the earlier measured audits
(`docs/audit-three-levels-part20.md`, `docs/qa-part21.md`, `LEVEL-AUDIT.md`). Phase 1 did not
change level content, NPCs, physics tuning or assets; the automated suite re-ran the headless
level, prop, NPC, performance, interaction, collision and clipping audits on this build.

### A. Urban Jungle — street (`?level=street`)

- **Playable content:** a single east–west street with shops (enterable shells with breakable
  glass), junction, plaza with fountain and stage, basketball court, hotel with rooftop pool,
  fenced construction yard, pier/sea, live two-lane traffic that stops at the crossing, two
  cyclists, and the elevated train.
- **Measured in the part 20 audit:** 324 loose props, 63 explosives, 93 breakables, 193 movable
  props, 51 NPCs, 10 parked vehicles plus traffic; 378 dynamic bodies / 692 colliders; physics
  step 0.35 ms asleep, 2.34 ms all awake; 624 world-audit throws with 0 buried, 0 in mid-air,
  0 off the map. The final QA pass counted 358 total props, 51 NPCs, 1,030 bodies.
- **Earlier fixes in this level:** rooftop stacks on all seven shops, two roof explosives and a
  hotel roof service corner; 406 structural colliders added for roofs, fire escapes, lamp posts,
  traffic lights, cranes and subway; NPC duplicate/blocked-route fixes; boundary fix; phase 5
  centre-line roadworks chain (16 median props) and new service-yard/back-lane prop sets.
- **Phase 1:** fixed the road chain interference with Human Bowling and verified the intentional
  chain is clear of traffic; fixed the ice-slide fixture; verified all street challenge arenas.
- **Still open from earlier audits (not addressed in Phase 1):** pier water and the `drown`
  ending still cannot happen (ground slab closes the sea; design decision needed); hotel roof
  pool has no water response; thin colliders still inflated by `MIN_WALL_HALF`; some low-severity
  visual/collision notes (street plane 5 mm above collider, hidden deck box draw, bus-shelter
  glazing, roof coping overhang, hand-coupled colliders); no `webglcontextlost` handler.

### B. Splash World — water park (`?level=waterpark`)

- **Playable content:** nine pools including the main pool, wave pool, lazy river, the bowl,
  deep dunk and splash pad/children's pools; 22 flumes/slides; food court; decks; three water
  systems kept separate (pool buoyancy, wave push, river current); depth charges in every pool
  so no pool traps a body.
- **Measured in the part 20 audit:** 534 loose props, 24 explosives, 37 breakables, 382 movable
  props, 172 NPCs, 687 dynamic bodies / 3,454 colliders; physics step 2.02 ms asleep, 3.25 ms at
  rest, 6.77 ms all awake. Final QA pass counted 617 total props, 172 NPCs, 2,083 bodies,
  4,853 colliders; sling view 1,246 draw calls / 609k triangles after the water-park performance
  pass. World-audit: 1,152 throws, 0 buried, 0 in mid-air, 391 in water (correct), 7 off the map
  over the far fence (the sea).
- **Earlier fixes in this level:** water response and pool exit, 22 flumes carried safely (ride
  guard, chute re-entry, drop slides), 27 bathers above their floors, wave-pool bathers riding
  the crest, missing colliders (cabanas, signs, gateways, parasols, palapas, bucket frame,
  tower posts), float LOD (59 of 59 far floats sleep), draw calls 3,631 → 1,662 in the earlier
  pass and further reduced later, and six deck wreck deliveries.
- **Phase 1:** no gameplay changes; all water, pool, river, ride and stress checks re-run green.
- **Still open from earlier audits:** ripple can slightly clip a floating body at a trough;
  `PARK_BOUNDS` exported but unused; dead `void ny;`; coplanar decals may z-fight on some GPUs;
  park edge reads as a boundary; no righting for a floating body; mobile texture load (~106 MB)
  and draw-call count remain the main device risk; no `webglcontextlost` handler.

### C. Theme Park — third level (`?level=themepark`)

**Status:** fully playable level, not a placeholder. It is built by `src/themepark.js` and has
its own ground, fence, lighting, audio beds, props, NPCs, rides, hazards, challenges and launch
sling.

- **Layout:** a round park of radius 114 m around a hub at `(80, 0)` (`THEME_HUB`), with a ring
  road and a perimeter fence. Five planned lands: main gate, castle court, midway, ride district,
  haunted hollow; gate/entrance arch, ticket booths and launch pad on the entry court
  (`THEME_SLING = (-26, 14, 0)`), aimed east down the main street at the fountain hub.
- **Playable content and interactions:**
  - Blue-roofed castle with gold spires on the south side, built in marked sections that break
    off under a blast (`level.breakCastle`), with crates at the marked walls.
  - Midway with game booths, food stalls, prize stands, smash spots (powder kegs, bottle alley),
    clay pots/tins with their own visuals, explosive stacks.
  - Haunted hollow / manor with graveyard, its own weather, a doorway that swallows a flyer and
    a chimney that fires it back out; stacked crates, pots and a barrel on the porch.
  - Ride district: 40 m big wheel with 18 rideable gondolas, two roller coasters (big coaster
    `r 100`, loop coaster), teacups, drop tower, erupting volcano with eruption chamber, park
    express train, band stage, food trucks that explode when reached by an explosive, fountain
    hub and lawns.
  - Green dragon: flies a 650 m lap at 30–46 m, breathes fire every 9–15 s, can be knocked out
    of the sky and recovers on its own.
  - Flying fairies (6 on the phone profile) that move, can be hit, pay points and recover.
  - 117 NPCs (final QA count; earlier audit 157), queuing and walking the boulevard; 9 mascot
    props (bunny, cow, wasp, elf).
  - 274 props, 1,629 physics bodies, 2,021 colliders (final QA count); 129+ movable props after
    `prepareProp`; 30 breakables, 11+ explosives; clay pot and tin visuals.
  - Dusk/night valley lighting with warm bulb strings, cobalt roofs, low moon, painted distant
    range and out-of-bounds landscape; per-ride audio beds, crowd, midway callers, dragon voice,
    train and volcano.
  - **Challenges on Theme Park (Park Mayhem cup):** Carnival Bowling, Ferris Launch, Teacup
    Landing, Castle Demolition — all build on `themepark`.
- **Measured performance (final QA pass):** 515 draw calls, 425k triangles, 34 programs,
  1,629 bodies, 328 MB heap — the cheapest of the three levels on physics (0.96 ms all awake in
  the part 20 audit) though the most open/sparse by design (4.5 hit-able things per occupied
  16 m cell).
- **Earlier fixes in the level:** `prepareProp` over every prop (129 movable), haunted hollow
  and ride district/midway prop sets, explosives support, pot/tin visuals, coaster/ride/zone/
  dragon/fairy/audio/landscape systems, theme test suite.
- **Phase 1:** `challenge-arena` spawns Carnival Bowling in an isolated Theme Park world; its
  ten pins stand from 2.5 s to 10 s. All theme-park automated suites (zones, coasters, audio,
  distant land, dragon, fairies, launch envelope, Carnival Bowling) pass.
- **Still open / manual only:** no human has played the Theme Park level on hardware; NPC
  movement and mascot gestures were sampled, not watched frame by frame; castle destruction was
  driven by API in QA, not by a live blast throw; audio was checked for calls, never listened to;
  same shared limitations (no context-loss handler, iPad profile, far plane/fog).

---

## 4. Shared systems and PS2 character pass

- **Characters (16 flyers):** all share the same eleven-body Rapier ragdoll; cosmetics are visual
  only; no per-character physics values (`compat`, `roster`, `flyers`, `flyer-rig`, `catalog`,
  `garments` pass).
- **PS2-style face/material pass (before Phase 1):** painted 256 px faces with baked shading,
  stubble/beard, chunky brows, almond eyes; matte character material with roughness floor 0.62,
  low env intensity, RGB555 ordered dithering; crowd keeps its cheaper Lambert pipeline. Before/
  after photos and research notes are in `files/ps2-*` and `PS2-faces/` in the archive.
- **Phase 1 compatibility fix (Task 5):** confirmed the new material design is shared, cached,
  uses one compiled shader program, reuses atlas textures with a capped cache, fits phone atlas
  budgets, and disposes per-model geometry without freeing shared materials/textures.
- **Save/economy/ownership:** character IDs, prices, owns, saves, wallet, store, daily launch and
  mission logic untouched by Phase 1; all their unit suites pass.

---

## 5. What was retested in Phase 1

- Full build: `npm run build` exit 0.
- All 90 automated scripts through `node test/run-all.mjs` in three groups (results in section 2),
  including the six focus areas: `challenge-arena`, `challenge-rules`, `city`, `critters`,
  `compat` and the runner’s own forced-timeout/argument checks (forced timeout on `aim` →
  `TIMEOUT`, exit 1; unknown test/group → exit 2).
- Headless level harnesses re-ran on this build: world, prop, NPC, performance, interaction,
  collision and clipping audits; three stress harnesses (see section 2).
- Re-ran after corrections: `park-attractions` (PASS 7.1 m, 900-frame flume window) and
  `pool-entry` (PASS 5.2 m, 900 s heavy limit).

## 6. Still requires manual verification

1. **Real-device play** on at least an iPhone, an iPad and an Android phone: frame rate,
   thermals, battery, load time, memory (water park ~106 MB textures), and touch sling feel.
2. **iPad quality profile:** any coarse pointer currently gets the phone profile (1K shadow map,
   hard shadows); confirm that is acceptable or change it.
3. **Human play session on all three levels**, including all 15 challenge games, rides, water
   park slides/river/wave pool, Theme Park rides/castle/dragon/manor, and the save/shop flows.
4. **Audio by ear** in each level (mix, ride beds, dragon/volcano, ambience); automated tests use
   models/mocks and speakers are not available in the runner.
5. **Visual review on a real GPU:** PS2 faces in motion, coplanar water decals, fog/far plane,
   any z-fighting; screenshots exist but are not a live session.
6. **WebGL context loss:** no `webglcontextlost` handler exists; needs an implementation and a
   forced-loss test.
7. **Open design decisions:** Urban Jungle pier water/`drown` ending, hotel roof pool response,
   floating-body righting in Splash World, and the remaining low-severity audit notes in
   section 3.

## 7. Readiness summary

| | Urban Jungle | Splash World | Theme Park |
| --- | --- | --- | --- |
| Build | pass | pass | pass |
| Automated suites (this build) | pass (city, critters, clearance, challenge-arena, world/prop/NPC audits, all 40 unit) | pass (park-attractions 7.1 m, park-perf, pool-entry 5.2 m, water-play, lazy-river, world/NPC audits) | pass (park-launch, park-zones, park-perf, theme/coaster/dragon/fairies/distant-land suites, challenge-arena) |
| Headless stress/simulation | pass (stress-urban 2.0 m, stress-extreme 3.7 m) | pass (stress-splash 3.8 m, stress-extreme 3.7 m) | pass in automated park suites (no dedicated stress harness) |
| Real-device play | not done | not done | not done |
| Human play session | not done | not done | not done |
| Audio by ear | not done | not done | not done |

**Readiness:** all three levels are **playable and pass the full automated suite**, but none
should be labelled a release candidate until the manual/device checks above are done. Urban
Jungle still carries the open pier-water design item; Theme Park still needs its first real
device/human play session; all levels share the missing WebGL context-loss handler.

---

## 8. Reproduce

```bash
# all automated tests (unit -> physics -> stress), with timings and summary
npm test

# just the short unit tests / physics / stress harnesses
npm run test:unit
npm run test:physics
npm run test:stress

# single tests or a longer/shorter timeout
node test/run-all.mjs --only challenge-arena,city,critters,compat
node test/run-all.mjs --group physics --timeout 300 --json report.json
node test/run-all.mjs --list

# production build
npm run build
```

Backup before Phase 1: `backups/backup-before-phase1-2026-12-18.tar.gz` (sources, tests, docs,
tools, deploy files, config; excludes `node_modules`, `dist`, `tmp`, `files`, `backups`).
