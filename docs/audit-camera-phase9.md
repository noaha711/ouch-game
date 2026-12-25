# Phase 9 — Camera and mobile control audit

Date: 23 December 2026
Scope: every camera mode and control mechanism in the game, the hold-to-drag camera, button safety, camera collision and the How to Play screen.

Method: source review of `src/main.js`, `src/config.js`, `src/replay.js`, `src/menu.js`, `src/hud.js` and `style.css`; Node tests (`node test/<name>.mjs`, `node test/run-all.mjs --group unit`); browser checks in the dev preview at 368 × 603 with real mouse events and synthetic pointer/touch events, plus two screenshots. No physical phone or tablet was used.

## What was checked

| Area | Observed behaviour |
| --- | --- |
| Launch camera | Downtown aim framing gives `(-20.39, 8.20, 1.25)` for the flyer at the sling. `slingFire` starts a live flight; the camera leaves the aim framing through the launch blend (`launchLerp`, `launchCatchup`) and settles behind the flying body. No cut observed. |
| Ragdoll follow camera | Chase distance grows with speed and pulls back when the body stops; `minHeight` keeps it at 1.7 m or higher. Follows the pelvis through flight and after placement on the ground. |
| Hold-to-drag camera | Deck: press, hold still 170 ms, drag → `probe.orbit` becomes the pointer id, the camera moves and OUCH is unchanged; release clears orbit and never reaches the lunge handler. Air: same result (orbit 62 after 240 ms hold, camera moved about 1 m relative to the pelvis). Water: same result (orbit 111), OUCH and `ouchUses` unchanged. |
| Drag-first gestures | Air quick drag steers (`probe.steer` = pointer id, cleared on release, no orbit). Water drag-first paddles free (`steer` set, `swipe.water` true, no OUCH after a slow release); a quick flick spent 1 OUCH (4 → 3, uses 1). Deck quick swipe lunged (OUCH 4 → 3, uses 1). |
| No-OUCH free look | With `game.ouch = 0` on the ground, `orbitOk` is true and a drag becomes an orbit with no hold delay; OUCH is not spent (it rose 0 → 1 only from a gameplay refund). The heading holds after release. |
| Aim spin | Source: second finger drag (`spinId`, ±170 px → full spin) and mouse wheel (`onWheel`, 0.002 rad per delta) change `spinValue` while aiming. Not mentioned on screen before this phase; now documented in How to Play. |
| Camera transitions | Launch blend, follow, orbit release and special cameras reviewed. Orbit release in the air eases back behind the flight; on the ground the heading stays where the player left it (and at zero OUCH it stays put). |
| Camera reset | HUD RETRY while orbiting: state returns to `aim`, orbit/steer/lookHold cleared, camera snaps to the aim position `(-20.39, 8.20, 1.25)` and stays there. `resetTurn` also clears the Daily air-stick state now. Replay sheet RESET VIEW calls `setMode('follow')` + `snapRig()` (source). |
| Replay camera | Opened from the pause card once the clip had at least 3 frames and 0.35 s duration. Modes: FOLLOW, CINEMA, SIDE, TOP, FRONT, FREE. One-finger drag orbits, two-finger pinch dollies + pans, wheel zooms, tap sends the camera to a picked point, FREE CAM shows stick/lift/turn controls, keyboard Space/arrows/R/Esc/WASD/QE wired. Closing the replay returns to the paused pause card with the camera restored. |
| Zoom | Gameplay has no zoom control. Replay zoom: pinch or wheel, clamped to 2.2–42 m. Observed wheel `deltaY = -400` at 9.5 m → 5.7 m; pinch 9.5 m → 5.5 m. Zoom limits read from the clamps (MIN_DIST 2.2, MAX_DIST 42). |
| Touch sensitivity | Gameplay orbit: yaw 0.008 rad/px (≈ 0.46°/px), pitch 0.005 rad/px (≈ 0.29°/px), pitch clamp −0.55…0.85 rad. Replay orbit: yaw 0.007 rad/px, pitch 0.005 rad/px, pitch clamp −0.35…1.3 rad. An 80 px replay drag changed yaw by 0.56 rad and held; a 50 px vertical drag raised the camera about 2.25 m at 9.5 m. Pinch ratio is applied to the distance directly. |
| Pause | Real tap on PAUSE while orbiting: `paused` and state become `paused`, orbit is dropped. Camera moved 0.000 m over 500 ms and a pointer drag did nothing. Real tap on RESUME returns to `live` and the camera continues moving. Retry/restart controls keep `stopPropagation` on `pointerdown`. |
| Retry | Real tap on RETRY from live: state `aim`, OUCH restored to 4, probe idle, camera at the aim framing. |
| Buttons not pressed by camera drags | Real mouse press on the picture, 320 ms hold (orbit active), drag across the HUD and release on PAUSE: game stayed `live` and unpaused, orbit ran normally, no lunge (OUCH stayed 4). A drag that starts on a button never starts the camera because `onPointerDown` ignores button targets. |
| Camera collision before fix | Reproduced in downtown: flyer placed at `(86.6, 0.3, -28.6)` beside a building box spanning x 78–84, z −35.5…−21.5; hold-drag put the camera at `(69.30, 3.29, −24.92)` on the far side of that building with the building between the lens and the flyer. Screenshot `files/p9-before-clip.png` shows the wall blocking the view. |
| Camera collision after fix | Same scenario: camera at `(86.56, 1.06, −28.60)`, 0 of 41 samples along the chest-to-camera line inside the building footprint. Screenshot `files/p9-after-clip.png`. |

## Defects fixed

1. **Chase/orbit camera clipped through the world.** `updateCamera` had no collision test. Added `clipCamera` in `src/main.js`: one Rapier ray from the flyer's chest (`pelvis + 0.75 m`) to the wanted lens, ignoring sensors and the flyer's own ragdoll bodies. The first solid (building, terrain, vehicle, prop) pulls the lens in front of it with a 0.45 m margin (`CONFIG.camera.collisionMargin`, near limit 0.14 m). Both `camera.position` and the smoothed `cam.pos` take the clipped point so it eases back out when the obstruction clears. Aim, launch hold, the vent duct, the theme-park assists, the trolley frame, the Kraken pool hint and the bowling-lane camera skip the clip so their designed framings stay exact.
2. **Replay one-finger orbit was pulled back in auto modes.** In FOLLOW, CINEMA and the preset modes, `stepRig()` rewrote yaw/pitch/dist every frame, so a drag on the stage did not hold (before the fix: yaw stayed 0 after an 80 px drag). `src/replay.js` now calls `enterFree()` on a one-finger drag, as pinch, pan and tap already did. After the fix: follow yaw 0.07 → free yaw −0.49, still −0.49 350 ms later; camera position moved accordingly.
3. **Replay camera clipped through the world.** Added `clearReplayCamera` in `src/replay.js`, using the existing `viewClear` scene raycast (already used by the best-moment picker) with a bisect from the focus point to the wanted lens; applied to the normal orbit/free camera and the best-moment camera. The replay never steps physics, so the visible scene is the world here.
4. **HUD hint while orbiting in the air.** `src/main.js` now shows `LOOKING — DRAG TO SWING THE VIEW` whenever an orbit is active, including in the air, instead of leaving `DRAG TO STEER` up. On the deck the previous text is unchanged.
5. **How to Play did not describe all controls.** `src/menu.js` (+ `.ctrl-extra` styling in `style.css`):
   - AIM now names up/down arc and the spin controls (second finger drag, mouse wheel while aiming).
   - STEER now says a still press first swings the camera, and names the Daily Launch stick and arrow keys/WASD.
   - WATER MOVEMENT now says to move first, because a still press becomes a camera look.
   - LOOK AROUND now names the free drag at zero OUCH, the release behaviour on ground vs air, and the camera collision pull-in.
   - New PAUSE AND RETRY and REPLAY block: pause freezes the camera and drops drags, resume, retry/restart camera reset, how to open the replay, replay drag/pinch/pan/tap and keyboard controls.
   - Level hints that said “Drag the empty sky before you pull to look around the street/park” were wrong (an aim drag pulls the sling; looking needs a live state). They now say “Hold still in the air, then drag to look around the street/park.”
6. **Retry did not clear the Daily air stick.** `resetTurn` now clears `airSteer.id`, its start point, held keys and hides the stick.

## Tests

- `node test/phase27.mjs`: 311 checks passed. Added checks for the new copy, the corrected level hints, collision config/ray filters, the clip wiring in `updateCamera`, replay bisect and replay drag entering free mode.
- `node test/replay.mjs`: 44 checks passed.
- `node test/phase09-urban-cart.mjs`: 122/122 passed (camera source asserts still hold).
- `node test/hints.mjs`, `test/aim.mjs`, `test/mobile-profile.mjs`, `test/ui-glass.mjs`: passed.
- `node test/run-all.mjs --group unit --json tmp/p9-unit2.json`: 72 tests, 72 passed, 0 failed (35.0 s).
- `npm run build`: passed (5.24 s; the chunk-size warning is pre-existing).

## Limits

- The evidence browser runs with software rendering at roughly one tenth of real time; waits were extended but frame timing is not that of a phone. Touch was exercised through synthetic pointer events and CDP touch dispatch; the physical feel and sensitivity on a real device were not tested.
- Replay camera collision shares the existing `viewClear` path but a blocked replay camera was not reproduced in the browser in this pass (the main camera clip was reproduced and measured).
- Replay FREE camera moves its pivot through geometry; the lens is kept in front of walls but the pivot itself can still be flown into a building. Camera collision in gameplay is also skipped for the designed special shots listed above.
- The dev-only `__ouch.resume()` hook does not hide the pause screen DOM (the real RESUME button does); this only affects scripted testing, not player input.
- Browser test runs touched the dev preview profile only (equipped Noah; wallet and local scores may have changed from test launches). No production data was touched. Nothing was committed, pushed or deployed.

## Files and backups

Changed: `src/main.js`, `src/config.js`, `src/replay.js`, `src/menu.js`, `style.css`, `test/phase27.mjs`. Originals saved in `tmp/p9-backup/`. Evidence: `files/p9-before-clip.png`, `files/p9-after-clip.png`, `files/p9-hints-extra.png`.
