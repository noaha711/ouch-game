# Phase 13 — Pause, retry, restart and replay audit

Date: 23 December 2026
Scope: the full gameplay lifecycle: pause, resume, retry, restart level, quit to menu, replay, timers, physics objects, NPCs, destructibles, audio, camera and repeated-session resource use.

Method: source review of `src/main.js` (`openPause`, `resumeGame`, `restartLevel`, `quitToMenu`, `resetTurn`, `resetNpcRigs`, `resetWorldExtras`, `resetBikeRigs`, `clearBlastChains`, `snapCamera`, `openReplay`, `openPauseReplay`), `src/menu.js`, `src/audio.js` and `src/replay.js`; Node tests (`phase26`, `phase27`, `phase28`, `replay`, `audio-memory`, `missions`, `challenges*`, full `unit` group); browser checks in the dev preview at 390 × 844 with real mouse clicks on HUD buttons. No physical device was used.

## What was observed

| Area | Observed behaviour |
| --- | --- |
| Pause suspends gameplay | A real click on `#pause` in live flight changed state `live` → `paused` and showed the pause screen. The body and pelvis stayed at `[58.31, 0.14, 0.1]` across 800 ms. Flight audio level was 0. In a Challenge Arena run (`?challenge=human-bowling`), the challenge clock stayed at 149.7 s across the same 800 ms wait. `openPause` drops live input, stops the flight bed and freezes every queued blast-chain fuse. |
| Resume restores gameplay | A real click on `[data-pause="resume"]` returned state `live`; the body moved to `[60.01, 0.11, 0.19]` and flight audio returned above 0. In the challenge, the clock resumed (149.7 s → 149.62 s after 900 ms of software-rendered play). Resume keeps the same launch, camera and paused state; it does not restart the turn. |
| Retry resets the turn | With NPC 0 knocked and moved during aim, a real click on `#retry` returned state `aim`, kept turn 1, score 0, OUCH 4, the body back at the sling `[-10.23, 2.65, 0]`, NPC rig `active = false` and its prop back at home `[-2.2, 1, 5.6]`. Rapier bodies went from 1372 (debris and dynamic bodies in flight) to 1356 (rest state). Wallet was unchanged. |
| Retry in a challenge | `#retry` in a challenge calls `restartChallenge()` and reloads the challenge page. After the reload: state `aim`, clock 150/150 s, `started = false`, `throwNo = 0`, `score = 0`, `launchesLeft = 6`, turn 1, no countdown and 1366 bodies (the same as the first load). |
| Restart level | Pause → `RESTART LEVEL` opens the confirmation dialog first with focus on `KEEP PLAYING`; it does not reset in one click. Confirming from a polluted state (score 777, turn 4, NPC knocked) returned state `aim`, turn 1, score 0, the NPC at home, 1356 bodies, 23 listeners and 4 loops. `restartLevel` clears the total and launch score, resets the turn and calls `resetTurn(true, false, false)`. |
| Quit to menu disposes the session | Pause → `QUIT TO MENU` shows its own confirmation. Confirming returned the title screen with state `menu`, `app.playing = false`, flight audio 0 and the results panel hidden. The previous run is no longer live or rendered as gameplay. |
| Repeated alternation | Two full title → characters → levels → loading card → gameplay cycles were run through the real UI (`.play-card` → roster → levels CTA → loading card tap). After each cycle: state `aim`, turn 1, score 0, OUCH 4, 1356 bodies, 25 listeners (25 active), 4 loops, 2 WebGL contexts (the game plus the inactive level-picker preview), wallet 32,071 and heap about 1424 MB. No growth across the cycles. |
| Replay reproduces the recording | The recorder samples real Rapier body transforms each frame; replay applies recorded poses to the skinned hero bones and refreshes the skeleton, and restores the scene and camera on close. `node test/replay.mjs`: 44 checks passed, including negative-W and zero-W quaternions and scene/camera restore. Browser: after a 0.5 s launch the results screen offered `WATCH REPLAY — LAUNCH 1 · 0.5S · 45 BODIES · 2 EVENTS`. A real click opened the replay overlay with the matching clip meta. A small scripted launch was used, so only the recorded clip and its metadata were checked in the browser, not long-run accuracy on a phone GPU. |
| Replay awards nothing | After the recorded launch and while the replay was open, played and closed: wallet balance 32,071 and earned 32,071 stayed unchanged. Every player save key (wallet, roster, levels, missions, career, challenges, backdrops, bests) had an identical content hash before opening, during playback and after closing. The results screen stayed visible and the state stayed `over` after close. |
| Timers reset | `resetTurn` clears the turn countdown, settle/idle timers and challenge timers; challenge retry reloads with the full clock. Verified in the browser for the challenge clock (frozen on pause, running on resume, 150 s after retry). Turn countdown resets to `null` on retry/restart. |
| Physics objects reset | `resetTurn` calls `level.reset()`, `resetWorldExtras()`, resets the cart, kraken, seat, fountain, props and restores prop visibility. Browser body count returned to the 1356 rest count after retry, restart and each menu/gameplay cycle. |
| NPCs reset | `resetNpcRigs` clears `active`, hits, reactions, walk and court state, and puts props, hats and gear back. Browser: knocked NPC rig went inactive and its prop returned to its start. |
| Destructibles reset | `resetWorldExtras` clears blasts, debris, dust, effects and helicopters, calls `restorePropVisibility()`, restores shop groups, the crane cable, breakers and vehicle visuals; chimneys re-enable their colliders and props clear `bedUsed`/`chainQueued`. `clearBlastChains` cancels every queued fuse on reset and quit. Checked by source review, phase tests and the observed debris body count drop; every breakable object was not smashed one by one in the browser. |
| Audio resets | Reset calls `audio.stopFlight()`, clears water/underwater beds and stops the flight bed; quit stops flight and leaves menu mode. `node test/audio-memory.mjs`: passed — every sound ends cleanly, the graph does not grow, 0 timers/intervals remain after stop. Pause stops only the flight bed and freezes blast fuses; ambient/menu music continues behind the pause card (existing mix, not a reset failure). |
| Camera resets | `resetTurn` sets `cam.yaw = 0`, calls `snapCamera()` and restores the base FOV. Browser: aim camera `[-20.38, 8.19, 1.25]`, flight camera `[-11.96, 7.75, 0.14]`, and after real `#retry` `[-20.27, 8.11, 1.25]` with FOV back to 70° (the aim settle was still easing). The body and camera were back at the sling framing. |

## Defects fixed

No confirmed lifecycle defect was found in this pass. The existing pause/retry/restart/quit/replay wiring held under real input and repeated transitions, and the focused tests passed.

## Notes that are not defects

- The loading card must be tapped after it becomes ready. A script that waits without tapping leaves the loading card on screen; that is intended, not a stuck load.
- On return to the title screen after quitting free play, the street ambience continues behind the menu music by design; the level music and flight audio do not leak a second live session.
- The dev profile keeps one inactive level-picker WebGL context and its two listeners once the levels screen has been opened. This was present after the first levels visit and did not grow with repeated cycles.

## Tests

- `node test/phase26.mjs`: 94/94 checks passed (pause markup, logic, frozen run, confirmation dialogs, safe areas, short-screen layout).
- `node test/replay.mjs`: 44 checks passed.
- `node test/audio-memory.mjs`: passed.
- `node test/missions.mjs`, `test/challenges.mjs`, `test/challenge-arena.mjs`, `test/challenge-rules.mjs`, `test/phase27.mjs` (311 checks), `test/phase28.mjs` (120 checks), `test/phase29.mjs`: passed.
- `node test/run-all.mjs --group unit --json tmp/p13-15-unit.json`: 72 tests passed, 0 failed, 0 timeout, 0 error.
- `npm run build`: passed (14.71 s; chunk-size warning is pre-existing).

## Limits

- The evidence browser uses software rendering at roughly one tenth of real time, with device pixel ratio 1. Waits were extended, but frame timing is not that of a phone or desktop GPU.
- Replay was opened and checked with a short scripted launch. Full-length replay fidelity, including every sampled transform, was covered by the recorder/studio tests and source review, not by watching a long run on a physical device.
- Destructible reset was verified by source review and body-count evidence, not by breaking every breakable prop in the browser.
- Only the dev preview profile was used. No production data was touched. Nothing was committed, pushed or deployed.

## Files and backups

No source edits were needed for Phase 13. The combined Phase 13–15 edits and their originals are listed in `docs/audit-save-phase14.md` and `docs/audit-mobile-phase15.md`; backups are in `tmp/p13-15-backup/`. This report is new: `docs/audit-lifecycle-phase13.md`.
