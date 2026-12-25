# Phase 20 — Final Audit Report

Date: 24 December 2026
Scope: the full audit cycle of 23–24 December 2026 (Phases 6–19) on the current
working tree. Phase 20 adds this report only. No game code was changed in Phase 20.

I read the audit reports for Phases 6–19, the current source, and the working
tree differences against `HEAD`. Every bug listed below was confirmed by a test,
a measurement, a live browser check or source review in the phase named in the
table. Phase 11 and Phase 13 found no confirmed game bug.

How I applied the severity bands:

- **CRITICAL** — crash, data loss, broken core gameplay, or screens that cannot be reached.
- **HIGH** — major gameplay, navigation or progression defect.
- **MEDIUM** — noticeable bug that does not stop play.
- **LOW** — small visual, audio or polish issue.

Where a bug only affects one device class, the scope is written in the row.

---

## 1–7. Confirmed bugs, severity, root cause, files, changes and tests

### Summary counts

| Severity | Count |
| --- | ---: |
| CRITICAL | 3 |
| HIGH | 6 |
| MEDIUM | 11 |
| LOW | 10 |
| **Total game bugs** | **30** |

Test-suite defects fixed along the way are listed separately in section 6; they
are not game bugs.

### Phase 6 — Levels (Theme Park)

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B6-1 | Planetarium and Big Top wall colliders were in the wrong place. The drawn buildings had no wall colliders, so a flyer went through them. | HIGH | `outerSolids()` set `z: 0` and `z: 1` on the drum entries, replacing the real z. A 12-piece 4.6 m ring stood at (145.8, 0) instead of (145.8, −29.3); a 3 m ring stood at (167.7, 1) instead of (167.7, 20.2). | `src/themepark.js` (Theme Park collision) | Used a separate `door` flag for the Big Top opening so rings keep the real x and z. Thrown body at 14 m/s bounced and rested 1.1–1.4 m outside the wall; walking in at 4 m/s through the west opening ended 6.71 m from the centre; old colliders gone. |
| B6-2 | A 5-crate pile stood inside the planetarium and a cafe table with its chair poked into the wall. | MEDIUM | Prop positions were placed before the real wall rings existed. | `src/themepark.js` (props) | Crate pile moved from deg 340 to 350 at r 74; table and chair moved to deg 330 r 64.5 and deg 331.5 r 63.1. `prop-audit`: 0 props in a wall, 0 floating, 0 outside. |
| B6-3 | A walking guest path went through the Big Top back wall. | MEDIUM | `walkTop` ran deg 8–20 at r 96, straight through the tent. | `src/themepark.js` (guest route) | Moved to deg 24–34 at r 96; blocked routes 0. |
| B6-4 | A park bench sat inside the funhouse front wall. | LOW | Inner stop bench at (49.2, 11.5) overlapped the rotated front wall piece. | `src/themepark.js` (props) | Stop moved to (45.5, 7.5); clear on all sides. |
| B6-5 | Volcano rock colliders stood 0.5–1.1 m outside the drawn rock. This made an invisible wall; `volcanoBoom2` spawned 0.21 m inside the lower ring. | MEDIUM | Each ring was centred on the drawn radius, so its outer face was proud of the rock and its 18-gon corners were up to 1.1 m out. | `src/themepark.js` (volcano collision) | Ring radii tightened so each outer face sits on the drawn rock and reaches in to the next shelf. `prop-audit` clean. |
| B6-6 | The FIREWORKS board and posts stood inside the volcano rock. | LOW | `SHOW_RACK` was 0.4–0.7 m inside the lower rock skirt. | `src/themepark.js` (firework rack) | `SHOW_RACK` moved 1.6 m out, from (139, 76) to (140.1, 77.16). `phase15` and `prop-audit` pass. |

Tests: 42 level/environment tests in two batches (25 + 17), re-run after fixes;
0 failing checks at the end. Build passed in 5.34 s.

### Phase 7 — NPCs and destructibles

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B7-1 | The basketball activity kept playing after a player was knocked down. A ghost player stayed in the play and the ball could be pulled to a parked body under the map. | MEDIUM | `updateCourt()` moved all three players every frame and never checked for a non-kinematic (downed) player; `syncBasketball()` followed the parked body. | `src/main.js` (court play) | `updateCourt()` stops the play and sets `courtPlay.down`; `syncBasketball()` drops the ball to the floor until reset; `initCourtPlay()` and `resetNpcRigs()` clear the flag. Build passed. This fix had no browser execution check in Phase 7. |
| B7-2 | First kerb or shop stop of a new run could be skipped. | LOW | `resetNpcRigs()` did not clear walker latches (`walk.pause`, `crossDone`, `stopDone`, `startle`, `faceYaw`, `atStop`, `wasPanic`, `fleeFor`, `fleeDir`). | `src/main.js` (walker reset) | All listed fields cleared on reset. Build passed; not watched in a browser in Phase 7. |

Tests: unit group 72/72; batches of 17 and 19 passed; `npc-audit` passed
(62 / 184 / 224 NPCs; floating 0, sunk 0, clipped 0, overlapping 0, blocked
routes 0); `stress-splash` 190 s with 1,009 bodies and 997 props, no anomalies;
build 7.20 s.

### Phase 8 — Flyers and characters

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B8-1 | A future flyer with its own GLB would have thrown `Incompatible volume 2 preview` and shown a static menu model with no Idle or Showtime. | LOW (latent; no current flyer affected) | `flyerPreview.js` accepted only the three supplied ids. | `src/volumeTwo/flyerPreview.js` (preview animation) | Any id is accepted now; unknown ids use the generic hand-grip prop move. Checked by `volume-two-mobile` (76 checks), `tmp/p8-future-glb.mjs` and the Store flyer sheet preview. |

No confirmed rendering, selection, ownership, pricing or ragdoll defect was
found in this phase. All 22 roster entries built a skinned model; 23 asset
loads, 20 evictions, 0 failures; 0 character or asset errors on the page.

### Phase 9 — Camera and mobile control

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B9-1 | Gameplay chase/orbit camera clipped through buildings and world solids. | MEDIUM | `updateCamera()` had no collision test. Reproduced with the lens at (69.30, 3.29, −24.92), on the far side of a building from the flyer. | `src/main.js`, `src/config.js` (camera) | Added `clipCamera`: one Rapier ray from the chest to the wanted lens, ignoring sensors and the flyer's own bodies; first solid pulls the lens in front with a 0.45 m margin (near limit 0.14 m). Aim, launch hold, vent duct, theme assists, trolley frame, Kraken hint and bowling lane cameras skip the clip. After: camera at (86.56, 1.06, −28.60), 0 of 41 samples inside the building footprint. |
| B9-2 | Replay one-finger orbit did not hold in FOLLOW, CINEMA and preset camera modes. | MEDIUM | `stepRig()` rewrote yaw, pitch and distance every frame, overwriting the drag (yaw stayed 0 after an 80 px drag). | `src/replay.js` (replay camera) | One-finger drag now calls `enterFree()`. After: follow yaw 0.07 → free yaw −0.49, still −0.49 after 350 ms. |
| B9-3 | Replay camera clipped through world geometry. | MEDIUM | Replay camera had no collision test. | `src/replay.js` (replay camera) | Added `clearReplayCamera`, using the existing `viewClear` raycast with a bisect from the focus point to the lens; used by normal orbit/free and the best-moment camera. Passed tests; not reproduced in the browser in that pass. |
| B9-4 | HUD hint said `DRAG TO STEER` while the player was orbiting the camera in the air. | LOW | The hint only checked for an orbit on the deck. | `src/main.js` (HUD hint) | Shows `LOOKING — DRAG TO SWING THE VIEW` whenever an orbit is active, including in the air. Deck text unchanged. |
| B9-5 | How to Play did not describe all controls, and level hints about looking around were wrong. | LOW | Copy was behind the features: aim spin (second finger, mouse wheel), air orbit, water move-first rule, free look at zero OUCH, pause/retry/replay controls and camera pull-in were missing. Old hints said to drag the sky while aiming, which pulls the sling instead. | `src/menu.js`, `style.css` (How to Play, level hints) | Rewrote AIM, STEER, WATER MOVEMENT and LOOK AROUND rows; added a PAUSE AND RETRY / REPLAY block and `.ctrl-extra` styling; corrected level hints to "Hold still in the air, then drag…". `phase27`: 311 checks passed. |
| B9-6 | Retry did not clear the Daily Launch air stick. | LOW | `resetTurn()` did not clear `airSteer.id`, its start point, held keys or the stick display. | `src/main.js` (Daily input, retry) | `resetTurn()` clears all of them. `phase27` checks pass. |

Tests: `phase27` 311 checks, `replay` 44, `phase09-urban-cart` 122,
`hints`, `aim`, `mobile-profile`, `ui-glass`; unit 72/72; build 5.24 s.

### Phase 10 and Phase 12 — Scoring and challenges

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B10-1 | Two theme-park challenges could never complete: `theme-petting-zoo` (PETTING ZOO, punt 5 animals) and the daily `daily-theme-animal` (CRITTER CATCHER). | HIGH (progression defect; reward could not be earned) | `hitCritter` and `hitBird` wrote `game.notes.animal` only. The mission store reads the `animal` metric only from `missions.note`, not from the launch summary (`animalRun` is a separate key). The Theme Park has birds, not `createAnimals` critters, so `noteMission('animal')` was never called. | `src/main.js` (critter/bird hits), `test/missions.mjs` | Both handlers now call `noteMission('animal')` instead of writing `game.notes.animal` directly. `noteMission` still increments `game.notes.animal`, so `animalRun`, career and summary are unchanged. Added a guard in `test/missions.mjs` that checks every metric in all daily and legendary pools has a summary key or a `noteMission('<metric>')` hook. `missions` tests and the guard pass. |

Phase 12 found no other challenge bug. Checked: 60 days × 3 levels = 180 daily
sets, every day had 3 unique ids, metrics and difficulties and no `{goal}`
placeholder; reward claims, sweep bonus (540, total 1,350), rollover and level
separation pass in tests; Dev Quests screen showed 3 daily cards and 36 street
legends. The animal fix was checked by tests and the wiring guard, not by
hitting birds in the browser.

### Phase 11 — Ouch Bucks and store

No confirmed bug. Wallet balance, reward claims, purchase confirmations,
insufficient-funds refusal (Riot Rex: price 32,400, balance 32,071, `NEED 329
MORE`, CONFIRM hidden and disabled), ownership and persistence matched source
and tests. Store tabs, counts and level shelf checked in the browser. No
purchase was completed in the browser and no real-money purchase was attempted.

### Phase 13 — Lifecycle (pause, retry, restart, replay)

No confirmed bug. Real clicks verified pause freeze (body at
[58.31, 0.14, 0.1] across 800 ms; flight audio 0; challenge clock 149.7 s
frozen), resume, retry (bodies 1,372 → 1,356; NPC at home), restart level with
confirmation, quit to menu, repeated menu → game cycles (bodies 1,356,
colliders 2,222, 25 listeners, 4 loops, no growth) and replay (wallet and all
save keys unchanged through play).

### Phase 14 — Save data

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B14-1 | A damaged daily/legendary mission record was wiped instead of recovered. If the next progress event came, it overwrote the damaged record. | CRITICAL (data loss) | `src/missions.js` read `ouch.missions.v1` with plain `JSON.parse`, with no backup and no version; bad JSON returned a blank store. | `src/missions.js` (missions save), `test/save.mjs` | Uses `createSaveSlot` from `src/save.js`: every write adds `v: 1` and mirrors `ouch.missions.v1.bak`; a bad primary recovers from the backup and repairs the primary; old unversioned records still read and upgrade on next write. `save` test: 51 checks (was 46), including backup, version, recovery and legacy reads. |
| B14-2 | A damaged high-score key reset that level's best score to zero. | CRITICAL (limited data loss: best scores only) | `src/bests.js` stored each best as one plain number, with no backup. | `src/bests.js` (bests), `test/stats.mjs` | `writeBest` mirrors `ouch.best.<level>.bak`; `readBest` reads the primary first, then the backup if the primary is missing or invalid, and repairs the primary; old single-key saves read unchanged. `stats` tests pass with new checks. |

Schema stayed at version 1; old shapes still read. `ouch.options`, music and
hint flags were left unbacked on purpose (see section 9).

### Phase 15 — Mobile compatibility

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B15-1 | Challenge Arena header was clipped on narrow phones: at 280 px the wallet chip was 34.85 px off the right edge (right edge 314.85 on a 280 px viewport), with no way to pan to it; at 320 px there was a 5 px horizontal overflow. | HIGH (narrow phones only) | Header rows did not wrap and side padding was too wide; `.screen` clips overflow. | `style.css` (challenge header) | New `@media (max-width: 340px)` rule: smaller hero side padding (with safe-area insets), wrapping `.chal-hero-top` and `.chal-hero-actions`, tighter HOW TO PLAY pill. At 280 × 653 the header wraps to two rows (86 px); action row x 12–249, wallet chip x 136–249; scroll width equals client width. 320 / 360 / 390 px stay on one row and fit. |
| B15-2 | 35 caption declarations used text sizes of 6.5–7.5 px, below the project's 8 px floor (store rarity/equipped, quests PLAY, stats STREET, career captions, pause kicker/sub and others), plus the `.career-map-score.is-xlong` clamp minimum. | LOW | Late-added cards and labels were given sizes below the floor. | `style.css` (captions) | All 35 declarations and the clamp minimum raised to 8 px; a `@media (min-width: 700px)` rule raises them to 10 px on tablets. DOM scan found no visible text under 8 px on any tested screen or size. |

Browser sweep: 12 screens × 7–9 sizes (280×653, 320×568, 360×640, 390×844,
768×1024, 1024×1366, 820×880, 844×390, 932×430) plus challenge guide, pause,
results, replay and roster sheet; no horizontal overflow, no visible text under
8 px, controls reachable.

### Phase 16 — Performance

These are performance defects, not functional bugs.

| ID | Confirmed issue | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B16-1 | Far visitors cost too many triangles: 48 far stand-ins averaged 15,949 triangles each (765,540 total, about 65% of the frame). | MEDIUM (performance on low-end devices) | The far bake used `lod: 0.32`, but spheres, shoe lofts, stitches, rivets, buttons and small accessories ignored that scale. | `src/npcLod.js`, `src/npcCharacters.js`, `src/prototypeCharacters.js` | Far stand-in uses `lod: 0.24`, `headLod: 8`, `far: true`; skips pieces with a bounding radius under 6 cm; segment floor 4; spheres scale with LOD; crowd LOD in `loftZ`. Far average now 4,608 triangles (221,184 total, −71.1%). Near visitors, hero, collision and gameplay unchanged. |
| B16-2 | Static geometry was pushed in many small meshes: shopfronts and street dressing merged only per material (about 20 meshes and 20 materials per shop); static boxes merged only in the water park. | LOW (efficiency) | Merging was per material and limited to one level. | `src/city.js`, `src/main.js` | `mergeStaticTree` now merges shopfronts, street dressing and visible `level.statics` boxes on every level. Textured, transparent and animated parts stay separate. Draw calls −89 (−6.5%); scene meshes −120; geometries −74. |

### Phase 17 — Initialization and WebGL

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B17-1 | On a device without WebGL the game never reached a menu. The recovery card had generic text, RETRY reloaded into the same failure and BACK booted the same way, so both buttons looped. | CRITICAL (all screens inaccessible on those devices) | `boot()` threw when `THREE.WebGLRenderer` could not create a context; `boot().catch` showed the card and the menu never built. | `src/main.js`, `src/menu.js`, `index.html`, `src/gfx.js`, `src/route.js` | Added `hasWebGLSupport` probe at the start of `boot()`. Without WebGL the game boots a menu-only shell: skips hero preload, Rapier, physics, input and the 3D frame loop; `createScreens` gets a safe empty `getParts`; 2D splash, title, levels, options, store and static previews work. PLAY shows the recovery card via `startPlaying` / `playBlocked`; copy names WebGL and gives practical steps; BACK lands on the matching working menu. Live check: no-WebGL root reached title in about 7.5 s with 0 page errors; `?play=1` showed the recovery card with WebGL guidance; BACK returned to a working levels screen; Retry reloaded into the card with destination kept. |
| B17-2 | A roster or gallery preview canvas that could not create a WebGL context took down the whole page: the game showed the 3D recovery card with the characters screen behind it and the fallback hidden. | HIGH (characters/gallery inaccessible on affected devices) | `buildGallery` and `buildRosterView` called `new THREE.WebGLRenderer()` without a guard. | `src/menu.js` (gallery, roster previews) | Added `createPreviewRenderer`, which catches errors and returns null. New `galleryUnavailable` / `rosterUnavailable` states keep the screen open with the portrait fallback, kicker `3D PREVIEW UNAVAILABLE`, text "<name>'s 3D preview is not available on this device. Your choice is safe." and `RETRY PREVIEW`; arrows and keyboard browsing still work. Live check: blocking only the roster or gallery canvas opened the screen normally, fallback visible, next arrow worked, retry stayed on fallback, 0 page errors. |
| B17-3 | A stalled startup left the studio loading card on screen forever, with no error card and no retry. | HIGH (game unreachable, user gets no message) | There was no startup timeout. | `index.html` (startup watchdog), `src/main.js` (`__ouchBootReady`) | 25 s timer while booting. If the module or `boot()` stalls, the studio card is removed and `STARTUP TIMED OUT` / `COULD NOT START THE GAME` shows with "Startup did not finish within 25 seconds." and RETRY. `__ouchBootReady()` clears the timer and dismisses a late timeout card; the watchdog never replaces another recovery card; script-error card and its buttons still work. Live check: stalled `/src/main.js` card became `STARTUP TIMED OUT` about 27.3 s after navigation; Retry after unblocking loaded the splash and set `menu-open`; 0 page errors. |

### Phase 18 — Audio and visual polish

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| B18-1 | The water-park band played over the main menu at the same time as the title playlist. | MEDIUM | `quitToMenu()` in `src/main.js` called only `audio.stopFlight()`; `stopParkMusic()` and `stopDailyMusic()` existed but were never called from `main.js`. Also `startAmbience()` started the park band whenever the bed started, including on a page that opens on the title. | `src/main.js` (audio route), `src/audio.js` | Added `startLevelMusic()` next to `startAmbience()`: starts the Daily track on Daily Launch and the park band when the level bed is `park`; called from `startPlaying()` after menu music stops. `startAmbience()` starts the park band only when the page opens straight into play (`AUTO_START`). `quitToMenu()` now calls `stopParkMusic()`, `stopDailyMusic()`, `cancelSpeech()` and `stopPerformanceCue()`. Live check: water-park title after first tap → playlist playing, park off; PLAY → park on, playlist off; pause → park on; QUIT → park off, playlist on; PLAY again → park on. |
| B18-2 | Speech (bystander lines and recovery lines) ignored mute, ignored the volume slider and was not cancelled on mute or zero volume. | MEDIUM (privacy/accessibility) | Browser speech synthesis sits outside the Web Audio graph, so the master gain does not reach it. `speak()` used `u.volume = 1` with no mute check; `performanceCue()` speech branches scaled volume by cue gain only. | `src/audio.js` (speech, performance cue) | `speak()` returns early when muted or `volume <= 0.001`, and sets `u.volume = Math.max(0.05, Math.min(1, volume))`. `performanceCue()` returns false at `volume <= 0.001`; speech branches use `Math.max(0.05, Math.min(1, 0.9 * g * volume))`. `setMuted(true)` calls `stopPerformanceCue()` and `cancelSpeech()`; `setVolume(v)` at `v <= 0.001` calls both. Live spy check: muted → 0 utterances; volume 0.05 → utterance at 0.05; 0.85 → 0.85; cue at 0.85 → 0.765; volume 0 → 0 utterances; `setMuted(true)` and `setVolume(0)` after a line started each called `cancel` once. |
| B18-3 | Painted sign textures were lighter and less saturated than the painted colours. | LOW | `paintBoard()` in `src/site.js` and `signTexture()` in `src/themepark.js` made `CanvasTexture` objects without setting `colorSpace`, so they were treated as linear. | `src/site.js`, `src/themepark.js` | Added `if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;` in both functions. Live scene audit: all 340 canvas maps in downtown report `srgb` (14 basic, 247 Lambert, 79 standard). No before/after close-up was taken. |

### Main menu first tap (fixed before Phase 19)

| ID | Confirmed bug | Severity | Root cause | Files and systems | Change and check |
| --- | --- | --- | --- | --- | --- |
| BM-1 | The first tap on a main menu button often did nothing; the button needed a second, steadier press. | HIGH (navigation defect on all menus) | The old tap guard dropped any click whose release point was more than 12 px from its press point (`Math.hypot(...) > 12`). A real thumb roll on a big title button was enough. The press record was also cleared on `pointerup` with `setTimeout(..., 0)`, so whether the check ran at all depended on event timing. | `src/menu.js` (menu tap guard: pointer and click listeners) | The press record is kept until the click consumes it (or a new press replaces it); `pointercancel` clears it. A real pointer click (`e.detail > 0`) less than 1,500 ms after the press is swallowed only when the click is not for the pressed control (same element, or one contains the other). Secondary mouse buttons do not start a record; keyboard activation is untouched. Live check in Phase 19: 280/280 first taps across 14 menu buttons; a 24 px synthetic roll inside the play card opened characters on the first tap. Regression test `test/menu-first-tap.mjs` 45 checks pass. |
| BM-2 | After a dialog closed, a fresh tap in the next 220 ms was ignored. | MEDIUM | `closeModalLock()` set `modalGuardUntil = performance.now() + 220`; two click listeners rejected every click while `now < modalGuardUntil`, even a click from a brand-new press. | `src/menu.js` (modal guard) | Replaced the clock window with `modalGuardLeft()`: it returns time left (max `MODAL_GUARD_SPAN = 600 ms`) only while the latest press is the press that closed the dialog; any fresh `pointerdown` gets a zero guard. The capture guard blocks only a click-through (`e.detail > 0 && modalGuardLeft() > 0`) or a click outside the open dialog. Debug `guardMs` uses `modalGuardLeft()`. Covered by `test/menu-first-tap.mjs`. |

The dedicated explanation of BM-1 and BM-2 is in the section "Why the main menu
previously needed multiple taps" below.

---

## 6 (continued). Test-suite defects fixed (not game bugs)

| Phase | File | What was wrong | Result |
| --- | --- | --- | --- |
| 6 | `test/theme-rides.mjs` | Train drop used old floor height/geometry; ferris check used an open top. | Dropped from `seat.y + 1.25` to `+1.6`; ferris now lands in the roofed gondola. Passes. |
| 6 | `test/phase11-coaster.mjs` | Flyer size was measured while the ragdoll was still dynamic and scattered. | Flyer is held in its rest pose first. Passes. |
| 6 | `test/clipping-sweep.mjs` | A spawn point could sit on a pole; the sink check used the unrotated box. | Clear spawn point and rotated footprint used. Passes. |
| 6 | `test/prop-audit.mjs` | In-wall check used an unrotated box, so a turned wall gave a false reading. | Uses the static's rotation. Passes. |
| 7 | `test/boom.mjs` | A real two-step chain (barrel rolled into a cone) was reported as shockwave reach. | Tracks prop-into-prop contacts and excludes props nudged by moved props. Passes. |
| 8 | `test/flyers.mjs` | Required costume torso detail for V2 flyers, whose clothing is inside the GLB (`costume: []`). | Check runs only when costume pieces are listed. Before 3 failures of 2,570; after 2,567 checks pass. |

---

## 6a. Tests performed and results (by phase)

All test files are Node checks under `test/`. "Unit group" is
`node test/run-all.mjs --group unit --json <file>`.

| Phase | Focused tests and browser checks | Unit group | Build |
| --- | --- | --- | --- |
| 6 | 42 level/environment tests in two batches (25 + 17), re-run after fixes: 0 failing checks | — | Pass, 5.34 s |
| 7 | 17 + 19 tests; `npc-audit`; `stress-splash` (190 s, 1,009 bodies, 997 props, no anomalies) | 72/72 | Pass, 7.20 s |
| 8 | 19 character/selection tests; 28 audio/economy/ragdoll tests; `flyers` 2,567 checks; `volume-two-mobile` 76 checks; browser preview walk of 22 flyers, 23 loads / 20 evictions / 0 failures | — | Pass, 8.99 s |
| 9 | `phase27` 311; `replay` 44; `phase09-urban-cart` 122; `hints`, `aim`, `mobile-profile`, `ui-glass` pass; browser camera/drag/pause checks + 2 screenshots | 72/72 | Pass, 5.24 s |
| 10 | `score-scale`, `combos`, `impact-log`, `wallet`, `store`, `missions`, `phase7-economy`, `challenges`, `daily-launch`, `challenge-arena`, `challenge-rules`, `daily-air`, `launch-envelope` pass; `missions` with new guard passes; browser results/restart check | 72/72 | Pass, 10.90 s |
| 11 | `wallet`, `store`, `missions`, `phase7-economy`, `challenges`, `daily-launch` pass; browser store tabs, counts and insufficient-funds sheet | 72/72 | Pass, 10.90 s |
| 12 | `missions` (with guard), `wallet`, `store`, `challenges`, `daily-air`, `launch-envelope` pass; 60 days × 3 levels rotation check; browser Quests screen | 72/72 | Pass, 10.90 s |
| 13 | `phase26` 94/94; `replay` 44; `audio-memory`; `missions`, `challenges`, `challenge-arena`, `challenge-rules`, `phase27` 311, `phase28` 120, `phase29`; browser pause/resume/retry/restart/quit/replay cycles | 72/72 | Pass, 14.71 s |
| 14 | `save` 51 checks; `stats`; `missions`; `phase27` 311; `phase28` 120; browser options change → reload → restore, 12 screens hashed, replay hashed | 72/72 | Pass, 14.71 s |
| 15 | `mobile-profile`, `volume-two-mobile` 76, `phase26` 94/94, `phase27` 311, `phase28` 120, `phase29`; browser sweep 12 screens × 7–9 sizes + 5 extra views | 72/72 | Pass, 14.71 s |
| 16 | `perf-audit`, `npc-reaction`, `npc-audit` (62/184/224), `city`, `skinned-cache` 60, `gfx` 70, `mobile-profile`, `phase26`, `phase28`, `phase29`; browser four restart cycles | 72/72 (42.6 s) | Pass, 8.35 s |
| 17 | `gfx` 70, `route` 113, `gallery-manual` 19, `phase08-roster` 22, `phase08-audition` 33, `volume-two-mobile` 76, `flyer-selection` 21; 12 browser failure/recovery cases (see report) | 72/72 (45.9 s) | Pass, 9.96 s |
| 18 | 12 focused audio/visual tests; first run failed one text check in `flyer-performance`, fixed wording, then 1,070/1,070 pass; browser audio/spy/options checks; 7 screenshots reviewed | 72/72 (38.6 s) | Pass, 11.09 s |
| 19 | 24 browser scenario groups (cold start, 280 menu taps, 22 flyers, 4 levels, 17 launches, explosions, 62 NPCs, pause/resume, retry/restart, replay, quit cycles, refresh, save, rapid nav/taps, orientation, background, extended session); 0 page errors | 73/73 (36.8 s) with `menu-first-tap` 45/45 | Pass, 5.14 s |
| 20 | This report only; no code change. Re-verified the tap-guard and modal-guard source against `git diff`. | Not re-run (no code change since 73/73) | Not re-run |

Build times differ between runs because the shared machine is loaded; they are
not speed claims. Page errors: 0 in every browser case that reports them
(Phase 8 noted only a preview-host 403 for `manifest.webmanifest` and the
expected autoplay warning).

---

## 8. Before-and-after performance measurements

### Phase 16 — Downtown aim, fresh reload, 390 × 844, software rendering, quality low

| Metric | Before | After | Change |
| --- | ---: | ---: | ---: |
| Aim draw calls | 1,362 | 1,273 | −89 (−6.5%) |
| Aim triangles | 1,183,352 | 648,282 | −535,070 (−45.2%) |
| Far stand-in geometry, average | 15,949 tris | 4,608 tris | −71.1% |
| Far stand-ins, total visible triangles | 765,540 | 221,184 | −71.1% |
| Scene meshes | 2,540 | 2,420 | −120 |
| Renderer geometries | 1,707 | 1,633 | −74 (−4.3%) |
| Renderer textures / texture memory | 211 / 66 MB | 211 / 66 MB | unchanged |
| Software rAF median (relative signal only) | 350 ms | 250 ms | −28.6% relative |

Notes: draw calls after the NPC LOD change alone were 1,342; the static merge
removed 69 more. The rAF figure comes from a software rasteriser and is not a
phone frame rate.

Physics (no change made): sleeping works on all maps. Water park 1,047 bodies,
3,830 colliders, 21 awake at rest, 3.25 ms asleep / 4.25 ms rest / 12.24 ms all
awake. Downtown 546 bodies, 913 colliders, 0 awake, 1.12 / 0.69 / 5.02 ms.
Theme park 1,437 bodies, 2,307 colliders, 0 awake, 2.56 / 1.84 / 9.01 ms.
Four restart cycles kept bodies at 1,356, colliders 2,222, geometries 1,725,
textures 214 and heap 1,912–1,914 MB (flat).

### Other measured before/after results

| Item | Before | After |
| --- | --- | --- |
| Gameplay camera at the test wall (Phase 9) | Lens at (69.30, 3.29, −24.92), behind the wall; wall blocked the view | Lens at (86.56, 1.06, −28.60); 0 of 41 chest-to-lens samples inside the building |
| Replay one-finger drag in FOLLOW mode (Phase 9) | Yaw stayed 0 after an 80 px drag | Free yaw −0.49, still −0.49 after 350 ms |
| Challenge Arena header at 280 px (Phase 15) | Wallet chip 34.85 px off the right edge; 5 px overflow at 320 px | Header wraps to two rows (86 px); all actions inside x 12–249; scroll width equals client width |
| Smallest visible caption text (Phase 15) | 6.5–7.5 px in 35 declarations | No visible text under 8 px; 10 px on tablet rules |
| Theme Park wall test (Phase 6) | Flyer went through drawn buildings | 14 m/s throw rests 1.1–1.4 m outside; 4 m/s walk through the west opening ends 6.71 m from centre |
| Replay recorder cost (Phase 19) | — | 0.216 ms average, 15.8 ms max per sample; library capped at 3 clips (17.8–23.0 s, 360–463 frames, 1.4–2.1 MB) |
| Extended session resources (Phase 19, 4 turns, 52.1 s) | Start: geometries 2,058 / textures 238 / programs 42 / draw calls 1,304 | End: 2,058 / 238 / 42 / 1,302; props 549; debris 0; context losses 0 |
| Load times (Phases 17 and 19, software VM) | — | Normal WebGL boot about 7–14 s; no-WebGL title about 7.5 s; startup timeout card at about 27.3 s with a stalled script; Phase 19 cold start API 7.4 s / title 13.4 s; reload 8.5 s / 13.2 s; level loads 6.5–14.0 s |

No performance before/after exists for the save, audio, initialization,
menu-tap or CSS fixes; only test and state evidence exists.

---

## Why the main menu previously needed multiple taps

This is the dedicated explanation requested for the first-tap problem.

### What the player saw

On a phone, the first tap on a main menu button often did nothing. The player
pressed the same button again, usually more carefully, and it worked. After
closing a dialog, a very quick next tap could also do nothing. The buttons were
never broken; the menu was discarding the click.

### Cause 1 — the 12 px travel limit (the main cause)

The menu has a guard that stops a drag or a swipe from firing a button. It was
written for touch, where the browser reports a press, a release and then a
synthetic `click` on the nearest common ancestor of the pressed and released
elements.

The old code:

```js
let tapOrigin = null;
root.addEventListener('pointerdown', (e) => {
  tapOrigin = { x: e.clientX, y: e.clientY };
}, true);
root.addEventListener('pointerup', () => {
  setTimeout(() => { tapOrigin = null; }, 0);
}, true);
root.addEventListener('pointercancel', () => { tapOrigin = null; }, true);

// in the click handler
if (tapOrigin) {
  const moved = Math.hypot(e.clientX - tapOrigin.x, e.clientY - tapOrigin.y);
  tapOrigin = null;
  if (moved > 12) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
}
```

Why this dropped real taps:

- A finger almost never lifts on the exact pixel where it landed. A normal thumb
  roll of 12 px (about 3 mm on a phone) is common, and the title buttons are
  large targets.
- The click event carries the release coordinates. So `moved` measured the
  distance between the finger-down point and the finger-up point, not whether
  the tap stayed on the same button.
- When `moved > 12`, the guard treated the tap as a swipe and cancelled the
  click. The button never received it.
- The next attempt usually had a steadier finger, stayed inside 12 px, and
  worked. That is why the menu appeared to "need two taps".

A second weakness in the same code: the press record was cleared on `pointerup`
by `setTimeout(..., 0)`. The click normally arrives after `pointerup`, so the
guard depended on which happened first. If the timer won, the record was lost
and the guard did nothing; if the click came first and the finger had rolled,
the tap was rejected. The same press could pass or fail depending on timing.

### Cause 2 — the fixed 220 ms guard after a dialog closed

`closeModalLock()` set `modalGuardUntil = performance.now() + 220`. Both click
listeners rejected every click while `performance.now() < modalGuardUntil`.
That guard exists to stop the click that closes a dialog from landing on the
screen the dialog uncovered. But it also blocked a brand-new tap made within
220 ms of the close. The second tap then worked because the clock had run out.

### How it was resolved (in `src/menu.js`)

1. **The press is kept until its click is consumed.** `pointerdown` records the
   pressed element, the time and the coordinates. `pointerup` no longer clears
   it, and `pointercancel` clears it. The next press replaces it. Keyboard
   activation never uses this record.
2. **The guard checks the control, not the distance.** A real pointer click
   (`e.detail > 0`) within 1,500 ms of the press is swallowed only when the
   pressed element and the clicked element are not the same element and neither
   contains the other. If the press and the click belong to the same control, a
   finger roll of any distance inside the button is accepted.
3. **The 12 px check is gone.** `Math.hypot` and `moved > 12` no longer exist.
4. **Secondary mouse buttons are ignored** (`pointerType === 'mouse' && e.button
   !== 0`), so a right-click does not start a tap record.
5. **The dialog guard is tied to the press that closed the dialog.**
   `modalGuardLeft()` returns the time left in `MODAL_GUARD_SPAN` (600 ms) only
   while the latest press is still the press that set it. A fresh press gets 0,
   so the first tap after a dialog close is never swallowed. Only a real
   click-through (`e.detail > 0`) from the closing press is blocked.
6. **The two click listeners were simplified** into one capture guard (open
   dialog and click-through) and one main handler (tap record, then actions).

The fading studio card (`#boot-splash.leaving { pointer-events: none; }`, removed
after 320 ms) and the title buttons (`type="button"`, valid `data-go` screens)
were already correct. The new regression test now locks them in so a future
change cannot remove them.

### Proof

- Phase 19 browser checks: 14 main menu buttons × 20 real taps = 280/280
  first-time activations, 0 page errors. A press with a 24 px synthetic roll
  inside the play card opened Characters on the first tap.
- After reload, the first tap opened Characters.
- Repeated fast tapping: 20 taps on the play card kept one screen open, changed
  no selection and no purchase; the next fresh tap opened Store and Gallery.
- `test/menu-first-tap.mjs`: 45 checks, all pass; part of the unit group
  (73/73). It guards the tap record, the no-timer-clear rule, the no-12 px rule,
  the same/contains rule, the 1,500 ms and `detail > 0` conditions, the modal
  guard rule, every title button, the capture pointerdown audio/glass hook and
  the boot-card fade rule.

---

## 9. Remaining unresolved issues

These are known limits and open items. None is a new confirmed blocking bug.

1. **Camera:** replay FREE camera can still move its pivot into geometry (the
   lens stays in front of walls). Gameplay camera collision is skipped on
   purpose for the aim view, launch hold, vent duct, theme-park assists, trolley
   frame, Kraken hint and bowling lane. Replay camera collision was tested by
   code/tests but not reproduced live in the browser.
2. **Scoring behaviour:** a named combo can pay again in a later chain of the
   same launch (existing design; needs new props and time). The 85 m street
   LONG SHOT target (against a 75 m plain full-pull reach), the 60,000 hospital
   bill and x12 spins were checked against config, launch envelopes and tests,
   not by live shots.
3. **Stale comments:** `src/economy.js` and `src/missions.js` comments still
   quote older reward figures (675/270, 600/1,200) while the live tables and
   tests use 90/135/180, 540 sweep (1,350 per set), 500 then 1,000 paid
   attempts. Behaviour is correct; the comments can mislead.
4. **Save:** `ouch.options`, `ouch.music.v1` and hint flags have no backup
   copy. A bad options record falls back to validated defaults (preferences
   lost, not progression). If both the primary and `.bak` of a versioned slot
   are unreadable, that store falls back to empty. Paid level unlock was not
   exercised in the browser because the dev profile has test access; it is
   covered by source and unit tests. Saves are local-only; there is no cloud
   sync.
5. **Economy:** real-money purchase paths (iOS StoreKit, web, dev sandbox) were
   not driven in a browser; only Node tests cover them. No purchase was made.
6. **Challenges:** a launch before local midnight that ends after midnight is
   recorded to the new day (mid-run events before midnight go to the old day).
   A forward clock change can open a new day early. The theme-park `animal`
   fix was checked by tests and the wiring guard, not by hitting birds in live
   play. Not every daily or legendary goal was replayed live.
7. **Mobile:** pinch zoom and text selection are disabled across the game by
   the existing viewport/CSS policy. The How to Play SVG diagram text uses
   `font-size="4.6"` in user units (about 9 px rendered) and was left as is.
   Safe-area insets resolve to 0 in the desktop browser, so notch and Dynamic
   Island layouts rest on CSS coverage and tests. No foldable hinge was
   available.
8. **Flyers and assets:** the preview asset cache is keyed by flyer id, so
   aliased V2 flyers each keep a copy of the same GLB (bounded to 3 on phones,
   4 by default). All 22 flyers share the three supplied V2 models and
   Showtime clips by earlier request. `manifest.webmanifest` returned 403 from
   the preview host only (200 from the local dev server).
9. **Performance:** texture memory (66 MB) is unchanged. Far visitors now
   deliberately lack tiny details (stitches, rivets, pocket outlines, buttons,
   tiny clips). Only downtown at aim was re-measured; the water park, theme
   park, flight, results and challenge states were not re-benchmarked. Theme
   park high-quality shadows, gallery and roster previews, and real phone frame
   rate, thermals and battery were not measured. The 60 FPS target is not
   verified on a device.
10. **Audio and visuals:** the World Showcase sphere on the theme park horizon
    still reads like a pale second moon at night (intentional art left
    unchanged). The arrival flourish still plays when a menu-page ambience bed
    first unlocks. The sign colour-space fix was checked by live material state
    (all 340 downtown canvas maps `srgb`), not by a before/after close-up.
    Audio during replay, the Daily Launch track, lift music and button sounds
    was checked by source and tests, not live in Phase 18. Impact and
    explosion visuals were not played live in Phase 18.
11. **Initialization:** a device where a WebGL context exists but the GPU
    process fails later may show a different error detail. Menu-only mode was
    checked on title, characters, gallery, levels, options, store and the
    Play/Back/Retry recovery path, not every menu flow or screen size. The
    fixed 25 s startup watchdog was tested with a stalled module request, not
    with a real slow connection. The production build was built and passed but
    not served for a separate browser pass.
12. **Test coverage:** `test/menu-first-tap.mjs` reads source text with regular
    expressions; it does not execute the DOM. A harmless refactor of
    `menu.js` could break it without a behaviour change, and it cannot alone
    prove a tap works. The live browser taps used a mouse pointer and one
    synthetic 24 px pointer move, not real touch hardware.
13. **Dev-only behaviour:** `__ouch.resume()` resumes the game state but does
    not hide the pause screen (the real RESUME button does). `?v2=1` test
    access and `TEST_LEVEL_ACCESS` (waterpark, themepark) exist in dev builds
    only; the production build disables them.
14. **Profile data:** the dev preview profile changed during testing (wallet
    balance and claimed rewards rose, flyers were bought/selected during the
    audit). The equipped flyer was restored to `noah` at the end of Phase 19.
    No production data, commit, push or deploy was made.

---

## 10. Issues requiring physical-device testing

Nothing in the audit used a physical phone, tablet, GPU or speaker. These
items still need a real device:

1. Real touch: thumb roll, light taps, palm rejection, multi-touch pinch/drag,
   touch latency and the feel of the 12 px limit removal (does a drag that
   stays inside a big button ever fire it by accident?).
2. Real iOS Safari and Android Chrome: URL-bar resize, rubber-band behaviour,
   BFCache, viewport units, safe-area insets and notches/Dynamic Island.
3. Physical rotation, orientation lock, foldable hinge and dual-screen posture.
4. Real OS backgrounding: switch away, OS memory kill, reopen from the home
   screen icon, and audio focus loss on interruption (call, alarm, headphones).
5. Real GPU frame rate, adaptive quality changes, thermals, battery drain and
   long unassisted play (10+ minutes without fast-forward). Far-LOD pop at the
   26–34 m swap distance should be looked at by eye.
6. Real WebGL driver loss or GPU process failure, and devices with WebGL off.
7. Sound actually heard by a person: music mix, speech volume at the 5% floor,
   speech cancellation, park band and daily track starts, replay audio.
8. Real StoreKit / Google Play purchases, restore and interrupted purchases.
9. Real slow or offline network: the 25 s startup watchdog, script retry, and
   first-load time on a mid-range phone.
10. Narrow real phones (about 280–320 px CSS width) for the Challenge Arena
    header and long text in every card.
11. Physical notched layout for the HUD, pause, results and replay controls.

---

## 11. Potential risks introduced by the changes

| Area | Risk | Mitigation / note |
| --- | --- | --- |
| Menu tap guard | A press-drag-release that starts and ends within one large button now counts as a tap (for example a mouse or stylus drag inside the Play card). Native browsers cancel `click` when a touch scroll starts, so touch scrolling should not fire buttons; a mouse/stylus drag inside one button now will. | Intended trade for reliable first taps. If needed, add a small movement limit only when the pointer stays down longer than a tap (for example 350 ms) or when the pointer type is mouse. |
| Menu tap guard | A press held longer than 1,500 ms is not checked against its click. A very slow drag that ends over a different control is only protected by the browser's normal click target (the common ancestor), not by the guard. | Low risk. Re-check if nested buttons are ever added. |
| Menu tap guard | The source-text regression test can fail on harmless renames or formatting, and can pass while behaviour breaks. | Add a DOM-level browser test (see section 12). |
| Modal guard | A fresh tap is now allowed immediately after a dialog closes. Click-through protection depends on the press record holding the closing press. Synthetic clicks with `detail === 0` bypass the guard. | Real pointer clicks have `detail > 0`; keyboard activation has no click-through path. |
| Camera collision | One extra Rapier ray each frame adds small CPU cost; the lens can move in or out quickly near a wall. | Special designed framings skip the clip. Watch for camera jitter on a real device. |
| Replay drag | A one-finger drag in FOLLOW/CINEMA now switches the camera to FREE mode. | Expected behaviour; the camera menu shows the active mode. |
| Save slots | Mission and best saves now write `.bak` copies (more storage writes, first write adds a backup). Recovery from a damaged primary may restore a state one save older than the last write. | Better than losing all progress. Both primary and backup must be readable JSON for recovery to fail into an empty store. |
| Startup watchdog | A very slow device or network can show `STARTUP TIMED OUT` while boot is still running. | A late success calls `__ouchBootReady()` and dismisses the card; the user can tap RETRY. Consider a longer limit or a progress note for slow networks. |
| Menu-only (no WebGL) mode | New branches in boot, input, start and menu previews. Combinations such as daily or challenge start on a no-WebGL device were not all tested. | Play/Back/Retry recovery path and the main menus were tested. Add a browser test matrix for no-WebGL routes. |
| Preview renderer guards | Gallery and roster keep running in a fallback state when a preview context fails; new states and retry path. | Checked with blocked roster and gallery canvases; next arrow and retry worked. |
| Far visitor LOD | Small details vanish at distance; a visible detail pop is possible at the sample swap distance. | Detail is below about two screen pixels at that distance according to the Phase 16 math, but no pixel diff or up-close A/B was done. |
| Static geometry merge | Merged shopfront and static meshes change the scene graph. Future animated or toggled parts added to those trees could be merged by mistake. | Current doors, fountains, shop visibility handles and transparent/textured parts stay separate; `city` and phase tests pass. |
| CSS text and header changes | Raising sizes to 8 px / 10 px and the ≤340 px wrap rule change line lengths and header height; dense cards could wrap differently at untested widths or with longer text. | Sweep of 12 screens × 7–9 sizes showed no overflow; re-check if text or languages are added. |
| Audio changes | Park or Daily music now starts only from `startPlaying()`. A future level start path that skips that function will have no level music. The 5% floor means very low volume still produces quiet speech; volume 0 stops it fully. | Keep level start on `startPlaying()` and add an audio check for any new start route. |
| Phase 19 test addition | Adds one test file to the unit group (36.8 s run); no runtime risk. | — |

---

## 12. Recommended future improvements

1. Add an automated browser test for the menu tap guard, dialog close guard,
   rapid tapping and the no-WebGL preview fallback. Keep `menu-first-tap.mjs` as
   a fast source guard, but let a DOM test execute real pointer sequences
   (press, roll, release, click).
2. Key the skinned preview asset cache by model id instead of flyer id, so
   aliased flyers share one downloaded GLB and use less memory.
3. Give preferences (`ouch.options`, `ouch.music.v1`, hint flags) a backup or
   move all player state into one versioned save schema with a shared recovery
   path; add a browser test for damaged primary and backup files.
4. Improve the startup watchdog: a retry button is already present, but show a
   slow-connection message after a shorter delay and keep the timer adaptive to
   device speed. Test with throttled network in a real browser.
5. Finish camera collision for the replay FREE pivot, and check the wall
   camera, replay camera and special shots on a real device for smoothness.
6. Build a real-device test checklist and a simple measurement screen: FPS,
   frame time, memory, startup time and context loss on iOS Safari and Android
   Chrome, including notch, rotation, background kill and reopen.
7. Do an up-close before/after check of far visitors at the 26–34 m swap
   distance. Only then consider further texture-memory work (currently 66 MB);
   keep art quality unless it is approved.
8. Clean up stale comments in `src/economy.js` and `src/missions.js`; document
   `TEST_LEVEL_ACCESS`, `?v2=1`, `__ouch.resume()` and other dev hooks in one
   place.
9. Run an end-to-end purchase and restore test in the iOS sandbox (StoreKit)
   and web storefront path; verify double-tap and interrupted purchase safety
   on a device.
10. Replay-verify representative long-shot, hospital-bill and spin challenges
    in live play, and decide by design whether a named combo may pay again in
    a later chain of the same launch.
11. Review the global pinch-zoom and text-selection block. Consider a user
    setting or restoring zoom on menus only, and check large-text accessibility.
12. Take visual regression screenshots of painted signs after the sRGB fix and
    of key backgrounds. Decide whether to change the World Showcase sphere at
    night and the arrival flourish on menu pages, or record them as intended.

---

## Files and backups

- Report: `docs/final-audit-phase20.md`.
- Phase reports: `docs/audit-*-phase6..17.md`, `docs/audio-visual-polish-phase18.md`,
  `docs/stress-regression-phase19.md`.
- Backups made before edits in each phase: `tmp/p6-backup/`, `tmp/p7-backup/`,
  `tmp/p8-backup/`, `tmp/p9-backup/`, `tmp/p10-12-backup/`,
  `tmp/p13-15-backup/`, `tmp/p16-backup/`, `tmp/p17-backup/`,
  `tmp/p18-backup/`. Phase 19 and Phase 20 changed no game source, so no
  `tmp/p19-backup/` or `tmp/p20-backup/` was needed.
- Test logs and JSON: `tmp/p10-12-unit.*`, `tmp/p13-15-unit.*`,
  `tmp/p16-unit.json`, `tmp/p17-unit.*`, `tmp/p18-unit.*`, `tmp/p19-unit.*`,
  build logs `tmp/p18-build.log`, `tmp/p19-build.log`.
- Screenshots: `tmp/p17-shots/`, `tmp/p18-*.png`,
  `tmp/p19-landscape-title.png`, `tmp/p19-landscape-aim.png`,
  `tmp/p19-title-final.png`.
- No commit, push or deploy was made.
