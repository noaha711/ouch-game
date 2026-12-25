# Phase 19 — Extended Stress and Regression Testing

Date: 23–24 December 2026
Build under test: the uncommitted working tree after the Phase 18 fixes (no source files changed in Phase 19).

## What changed

- Added `test/menu-first-tap.mjs`: a regression test for the main menu first-tap fix
  already present in `src/menu.js`. It has 45 checks and runs as part of the `unit` group.
- No source files were edited in this phase, so no backups under `tmp/p19-backup/` were needed.
- Report written to `docs/stress-regression-phase19.md`.

## How it was tested

- Automated browser tests: Playwright (Chromium) in the cloud workspace against the dev
  preview server. Viewport 368 × 603 portrait, pixel ratio 1, software WebGL, Node v24.22.1.
- Real page errors were recorded for every call with `page.on('pageerror', ...)`.
- Game actions were driven two ways:
  - Real taps: `page.mouse.click` at the on-screen centre of each control, with
    `scrollIntoView` first where a control was below the 603 px fold.
  - Dev hooks on `window.__ouch` (`slingFire`, `stepSim`, `detonate`, `knockNpc`,
    `trafficHit`, `hydrantSpray`, `replaySeek`, etc.) where the scenario needed exact
    power, fast-forward, or a long stress loop. A launch that was still `live` after a
    22 s fast-forward was closed with `endRun()` and counted as "forced".
- Unit tests: `node test/run-all.mjs --group unit --json tmp/p19-unit.json`
  (log: `tmp/p19-unit.log`).
- Build: `npm run build` (log: `tmp/p19-build.log`).

## Environment limits (read before the table)

This browser runs software WebGL without speakers, a physical GPU, or a real touch screen.
During heavy scenes it rendered at roughly 1–3 frames per second, and `stepSim` blocks the
page while it runs. Frame-rate and timing numbers therefore do not describe real hardware.
Items that could not be checked here are listed under "Untested" at the end.

## Results

| # | Scenario | Result | Evidence |
|---|----------|--------|----------|
| 1 | Cold game startup | PASS | Fresh `?diag=1` page: API ready 7.4 s, title visible 13.4 s, 0 page errors, `graphics.available` true, recovery visible false, route `cold` reached title, 14 visible title buttons. |
| 2 | Every main menu button | PASS | 14 controls found and each used with real taps: hints (how to play), options, stats, credits dialog, radio panel pill, play-card → characters, gallery, store, challenge arena, quests, daily launch, wallet chip → bucks, radio next, radio prev. |
| 3 | 20 single taps per main menu button | PASS | 14 × 20 = 280 taps, all 280 opened or acted on the first tap, 0 page errors. Each tap used a fresh rectangle and returned to title between taps. Time per 20 taps: 11.7–21.5 s. |
| 4 | First-tap regression test | PASS | `test/menu-first-tap.mjs`: 45/45 checks. Unit group: 73 tests, 73 passed, 0 failed (36.8 s). The new test is listed as `menu-first-tap` PASS. |
| 5 | Cold page finger-roll first tap | PASS | Press, 24 px roll inside the play card, release: opened characters on the first tap (3,101 ms). |
| 6 | Every playable flyer | PASS (4 of 4 owned) | 22 flyers cycled in the roster, 0 errors, none used the 2D fallback. Owned: noah, zina-torque, ines-mare, ruby-encore (4 / 22 OWNED). Each owned flyer launched through the real UI (characters → PLAY → levels → PLAY → loading → tap → aim → pause → quit → title); hero id matched the route flyer each time; 0 errors. Loading → aim: noah 4.5 s (resumed), zina-torque 33.9 s, ines-mare 15.4 s, ruby-encore 23.3 s. |
| 7 | Every available level | PASS (load + one launch each) | Load to aim, 0 page errors: downtown 13.4 s (549 props, 62 NPCs, 63 armed explosives); waterpark 12.6 s (921 / 144 / 33); themepark 14.0 s (1,233 / 116 / 64); daily 6.5 s (mode `daily`, 0 / 0 / 0). One launch at power 0.45 on each: waterpark `over` at 22.4 s sim, results true, 9 impacts, score 4,163, replay clip yes, park ambience on, playlist off. Themepark `over` at 22.4 s sim, results true, 9 impacts, score 4,863, replay clip yes, `themepark` ambience, playlist off. Daily `over` at 4.46 s sim, `dailyShot` true, 5 impacts, score 188, no replay clip, results card flag false (daily flow), `daily` ambience with daily track playing. All returned to aim after restart. |
| 8 | Multiple consecutive launches | PASS | 17 launches on one downtown page via real `slingFire` + `stepSim`: powers 0.05–1.0, yaw −0.3 to +0.3, turns 3–20. All fired, all reached `over` with results visible, all returned to aim after restart. 10 ended naturally, 7 were forced after the 22 s cap while the body was still moving. No NaN body position, 0 errors. |
| 9 | Maximum-power launches | PASS | Power 1.0 at yaw −0.25, 0, +0.25: scores 12,344 / 84,992 / 12,299; the yaw-0 shot hit FOUNTAIN CHARGE for a 60,000 best impact; all ended, 0 errors. Max-power flights lasted about 18–22+ s sim and often needed the forced end. |
| 10 | Minimum-power launches | PASS | Power 0.05 at yaw 0, +0.15, −0.15: scores 7,816 / 4,349 / 2,750; 3–4 impacts each; all ended naturally with results; 0 errors. |
| 11 | Repeated impacts | PASS | 3–14 impacts per launch across 17 launches. Five vehicles hit repeatedly with `trafficHit`: rank 1 gave stage 1, 1 dent mesh, no crack; rank 2 gave stage 3, 3 meshes, cracked glass; further calls stayed at stage 3 with no growth. Three hydrant sprays hit 5 / 2 / 3 targets. 0 errors. |
| 12 | Multiple explosions | PASS | 15 sequential detonations: armed explosives 63 → 48, 15 blasts, 180,000 points, debris 56. Then a burst of 8: 48 → 40 armed, 23 blasts total, 324,000 points, best impact 60,000 (FIREWORKS). Named objects included EXPLOSIVE CRATE, PROPANE TANK, FIREWORKS RACK, FIREWORKS, FOUNTAIN CHARGE, DYNAMITE. Aim-state detonations did not open results. 0 errors. |
| 13 | High NPC interaction | PASS | All 62 `knockNpc` calls succeeded. In a live run all 62 rigs became active at once; a 2.2 s `stepSim` completed under them; crowd floor had 10 entries; render loop stayed active; context loss 0; 0 errors. Pause → restart level → confirm reset crowd floor to 0. |
| 14 | Pause and resume | PASS | 10 of 10 real-tap cycles: pause screen shown, `pauseState()` true, sim frozen across 220 ms, all live input slots cleared, resume returned to `aim` with no screen. Also passed at 844 × 390 landscape. |
| 15 | Repeated retry and restart | PASS | HUD `#retry` × 5: each returned to aim with 549 props and no screen. Pause → RESTART LEVEL → confirm (button text "RESTART LEVEL") × 3: each returned to aim, props 549, turn 1, score 0, ouch 4, pause closed. Results RETRY after replay also returned to aim. |
| 16 | Replay playback | PASS (one sub-check untested) | Results replay button visible ("WATCH REPLAY LAUNCH 1 · 19.8S · 49 BODIES…"): clip 19.76 s, 396 frames, played t 1.08 → 2.12 in 700 ms real time; close returned to results; RETRY returned to aim. Pause-card replay in a live run: button enabled ("WATCH THIS RUN"), 1.6 s clip opened playing at t 1 → reached end 1.6 s; seek to 0.8 s gave 0.8 s; speed menu 2× set speed 2 and label "2×"; close returned to the pause screen; resume returned live. With no clip after a restart the button was disabled ("LAUNCH FIRST") and tapping returned to pause. Library capped at 3 clips (17.8–23.0 s, 360–463 frames, 1.4–2.1 MB). Recorder cost: 0.216 ms average, 15.8 ms max per sample. |
| 17 | Returning to the main menu repeatedly | PASS | 8 of 8 cycles (start → pause → QUIT TO MENU → confirm → title): title shown, game state `menu`, playlist playing, park/daily music off, pause false. Plus one full tap-driven round trip title → characters → PLAY → levels → PLAY → loading (5.8 s) → tap → aim (6.9 s) → pause → quit → confirm → title (9.0 s total): playlist playing, level downtown. 0 errors. |
| 18 | Browser refresh | PASS | Reload at title: API ready 8.5 s, title visible 13.2 s, 0 page errors; first tap after reload opened characters ("RUBY ENCORE"). |
| 19 | Save data restoration | PASS | All `ouch.*` localStorage keys had the same size and preview before and after reload (wallet.v1 8,579 bytes, roster.v1, options, missions.v1, career.v1, challenges.v1, music.v1, launch.v1, hints.seen, backdrops.v1, best.downtown / waterpark / themepark, and their `.bak` copies). Wallet "OUCH 41,327 +" was identical after reload; selected flyer and equipped flyer survived. Later, changing the selected flyer to noah was saved as `{"selected":"noah","v":1}`. Wallet balance rose during play (41,327 → 45,416 → 46,319) and stayed consistent across fresh loads. |
| 20 | Rapid menu navigation | PASS | 300 `screens.show` switches in 4.04 s ended on title and a real gallery tap still worked; 12 alternating screens 16 ms apart ended on title. 0 errors. |
| 21 | Rapid repeated button tapping | PASS | 20 taps 40 ms apart on the play card: characters opened and stayed open, equipped flyer unchanged (ruby-encore); fresh taps on gallery and store worked afterwards. Radio next × 30 (40 ms apart): track changed from "Ship of Theseus" to "Insatiable Human (Ser Humano es Insaciable)", playing true. Radio prev × 15: changed to "Punk Rock Holiday", playing true. No accidental purchase or selection. 0 errors. |
| 22 | Device orientation changes | PASS (viewport resize) | Title at 844 × 390: canvas buffer [844, 390] matched CSS [844, 390.4], 14 of 24 title buttons in view, gallery tap opened gallery. Back at 368 × 603: buffer [368, 603], gallery tap worked. In game at 844 × 390: buffer [844, 390], pause button 75 × 32 at (14, 12) opened pause, resume worked; back at 368 × 603: buffer [368, 603], state aim, no screen. Context loss 0, errors 0. Screenshots: `tmp/p19-landscape-title.png`, `tmp/p19-landscape-aim.png`. |
| 23 | Backgrounding and reopening | PASS (tab switch) | Title: hidden 1.6 s, visibility `hidden`, rAF frames +0 while hidden; on return `visible`, loop active, playlist playing, real tap opened quests. In game mid-flight: hidden 1.8 s, frames +1; after return frames +6 in 1.3 s, state still `live`, sim advanced 2.31 → 2.54 s (+0.23 s), context not lost, gameplay loop active, ambience gain 0.482, playlist off. 0 errors. |
| 24 | Extended gameplay sessions | PASS within harness limits | 4 real-time-launched turns over 52.1 s wall (powers 0.5, 0.8, 0.25, 1.0; 2 detonations and 6 NPC knocks per turn; one real pause/resume cycle: pause screen → paused, resume → live, no screen). Real-time waits of 2 s expired while flights were still `live` on the software renderer, so each turn was finished with `stepSim(22)` → `over` with results; scores 90,803 / 76,428 / 46,943 / 133,467; 11–14 impacts per turn; 3–4 blasts per turn; replay clips recorded. Renderer memory start → end: geometries 2,058 → 2,058, textures 238 → 238, programs 42 → 42; draw calls 1,304 → 1,302; props 549; debris 0; context loss 0; replay library 3; 0 errors. Earlier on one downtown page, about 10 minutes of work (17 launches, 23 blasts, 62 NPC knockouts, 8 quit cycles, 3 level restarts, 2 replay sessions, 300 rapid nav switches) also ended with 0 errors and no context loss. |

## Regression test added for the main menu first tap

File: `test/menu-first-tap.mjs` (45 checks, runs in the `unit` group).

It locks these rules in `src/menu.js`:

- `tapOrigin` is kept until the click and is not cleared on `pointerup` by a timer.
- There is no 12 px / `hypot` travel limit between press and release.
- A click is accepted when the press and click are on the same control (or a child of it).
- A click is swallowed only when the press started on a different control.
- The click must have `e.detail > 0` and happen less than 1,500 ms after the press.
- The modal guard is tied to the press (`modalGuardLeft()`), so a fresh tap is never swallowed; `MODAL_GUARD_SPAN` is 600 ms.
- Every title button has `type="button"` and a valid `data-go` screen.
- `onUiTap` uses a capture-phase `pointerdown` listener.
- `#boot-splash.leaving` has `pointer-events: none`.
- `retireBootCard` removes the boot card after 320 ms.

## Unit tests and build

- Unit group: 73 tests selected, 73 passed, 0 failed, 0 timed out, 0 errors (36.8 s).
  New test: `menu-first-tap` PASS.
  Files: `tmp/p19-unit.log`, `tmp/p19-unit.json`.
- Build: `npm run build` exited 0, built in 5.14 s. Log: `tmp/p19-build.log`.

## Untested (not checked in this environment)

- Real phone or tablet hardware; real touch screens (finger roll was simulated with a
  synthetic 24 px pointer move, and taps used a mouse pointer); multi-touch, pinch,
  palm rejection and touch latency.
- Physical rotation (accelerometer / orientation lock), notch and safe-area insets, and
  the visual look of the rotation transition.
- Real OS backgrounding: app switched away, process killed by the OS, and reopened from
  the home screen icon; platform-specific BFCache behaviour.
- Real GPU frame rate, long unassisted real-time play (10+ minutes of continuous
  launching without fast-forward), battery use and thermals. No speed claims are made.
- Audio actually heard by a person (all checks read mixer/state values; there are no
  speakers here).
- The 18 locked flyers were not launched because they are not owned / not playable.
- Challenge arena runs and Daily Launch scoring UI were not played in depth; the daily
  level was only loaded and given one launch (observed: no replay clip, results flag
  false for the HUD card).
- In-game play/pause toggle during a replay clip was only exercised when the clip had
  already reached its end, so toggling pause in the middle of a clip is unconfirmed.
- Save-data failure paths: corrupted JSON recovery and quota-full storage were not tested
  in the browser this phase.
- Real network latency, offline start and install prompts were not tested.

## Page errors

0 page errors were recorded across the Phase 19 browser calls.
