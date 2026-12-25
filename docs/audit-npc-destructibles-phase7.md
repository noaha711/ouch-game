# Phase 7 — NPC and destructible object audit

Date: 2026-12-23

## 1. What was checked

I ran the existing NPC, activity, destructible, explosion and scoring tests, plus
the stress test for the water park. I read the code paths for NPC hits, the
basketball activity, explosions, chain fuses, destroyed-prop scoring and the
reset path. I also wrote a small script that throws the real body at interactive
people to check that they can be struck.

Headless only: no browser or preview pass was done in this phase (see Limits).

## 2. Test runs

- Unit group: **72 tests, 72 passed** (includes scoring, combos, rewards,
  challenge-rules, modes, save, stats, missions, floor-life, stop-coverage).
- Batch 1 (17 tests): challenges, combos, floor-life, rewards, scoring,
  stop-coverage, breakable, challenge-arena, interaction-audit, interactive,
  npc-audit, npc-reaction, phase09-urban-cart, pool-bombs, prop-audit, wrecking
  passed. **boom failed once** (see section 4), then passed after the test fix.
- Batch 2 (19 tests): challenge-rules, crash-presentation, fairies, missions,
  modes, save, score-scale, stats, creatures, critters, flash, impact,
  impact-log, lazy-river, park-attractions, park-launch, park-perf, pool-entry,
  water-play — **all 19 passed**.
- `npc-audit.mjs` run directly: **passed** (numbers in section 3).
- `stress-splash.mjs`: **passed** — "no anomalies in 190 s of stress
  (146 s of simulated play, 1009 bodies, 997 props)".
- `npm run build`: **passed** (7.20 s).

## 3. Results per requested item

- **NPC collision detection** — npc-audit: a thrown body hits a standing
  bystander (18 contacts in Urban Jungle, 1 in Splash World); the bystander does
  not move. My strike script (real body thrown at 6 m/s) hit every target:
  basketball player (16 contacts), Urban bystander (17), Splash lifeguard
  guard1 (3) and guard2 (14), park guest (2), two Theme Park visitors (16, 15).
  Kinematic people stayed exactly in place (0.000 m moved) and each contact
  registered.
- **Lifeguards and interactive NPCs can be struck** — both raised lifeguard
  guards registered contacts; the standing NPCs on all three maps do too.
- **Floating / sinking / clipping** — npc-audit over 62 (Urban), 184 (Splash)
  and 224 (Theme) NPCs: floating 0, sunk 0, clipped 0, overlapping people 0,
  blocked routes 0.
- **Walk routes** — blocked routes 0 on every map (straight beats checked every
  0.3 m against solids and loose props; the Phase 6 Big Top route fix holds).
- **Density** — Urban 62, Splash 184, Theme 224 people. Park crowd scaling:
  100% → 184, 50% → 144, 35% → 135 (test requires at least 60). Empty deck
  squares in the 12 m grid: 36 / 70 / 81, all on the outer edges of each map.
- **Walking animations** — not viewed (no renderer); the animation code reads
  the same prop actions the tests exercise (`courtAction`, `walk.t`, pauses).
  The reset latches below are what the animations depend on between sessions.
- **Reset between sessions** — level.reset() restores bodies, walker `t`/`dir`,
  breaks, armed flags and chain flags; resetNpcRigs() clears downed people,
  panic, reactions and the court. Found one gap (latches carried over), fixed
  below. Scoring unit test confirms counters clear on a new launch.
- **Sports, swimming, activities** — challenge-arena, park-attractions,
  pool-entry, water-play and lazy-river passed. The basketball activity had a
  real issue when a player is knocked down (fixed below).
- **Destructibles respond to impacts** — breakable, wrecking, interactive,
  impact and impact-log passed; prop-audit and stop-coverage passed.
- **Explosions and chain reactions** — pool-bombs and boom passed. The chain
  code queues each armed crate once (`chainQueued`), and `explode()` returns
  early when a crate is already spent (`armed = false`), so a chain cannot loop.
  stress-splash ran 190 s with 997 props and 1009 bodies and reported no
  anomalies.
- **Destroyed objects do not pay twice** — scoring unit test: second
  `destroyed()` for the same id pays 0; same for topple; new-object and
  new-type bonuses pay once per launch. Code check: `creditDestroy` goes
  through that guard, and a broken prop's body is parked under the map and
  hidden, with `prop.broken`/`felled` checks before any further hit.
- **Interactive props respond to the flyer** — interaction-audit, interactive,
  prop-audit and stop-coverage passed.

## 4. Changes made

### Game fix — `src/main.js`

1. **Basketball activity kept playing after a player was knocked down.**
   `updateCourt()` moved all three players every frame and never checked for a
   downed one. A struck bystander's prop body is parked under the map and made
   Fixed, so the play carried on with a ghost player and `syncBasketball()`
   could pull the ball down to that parked spot.
   Fix: `updateCourt()` now sees a non-kinematic player, stops the play and sets
   `courtPlay.down`. `syncBasketball()` drops the ball to the floor and leaves it
   there until the reset. `initCourtPlay()` and `resetNpcRigs()` clear the flag.
   Checked: `npm run build` passes. Not run in a browser this phase, so the fix
   was not watched in play.
2. **Walker latches carried over a reset.**
   `resetNpcRigs()` did not clear per-walker kerb/shop stop latches, pause,
   startle or face state, so the first kerb stop of a new run could be skipped
   after an old run. It now clears `walk.pause`, `walk.crossDone`,
   `walk.stopDone`, `startle`, `faceYaw`, `atStop`, `wasPanic`, `fleeFor` and
   `fleeDir`.

### Test repair — `test/boom.mjs`

The "distant props disturbed" check only excused props touched by the thrown
body. In the boom2 case, barrel9 (inside the blast) rolled into chainCone2
(7.5 m from the crate), so a real two-step chain was reported as the shockwave
reaching outside the blast. The test now tracks prop-into-prop contacts and
excludes props nudged by a prop the blast moved; it prints how many were nudged
that way. boom now passes (direct run and through run-all).

Backups of both edited files are in `tmp/p7-backup/`.

## 5. Limits

- Headless only. No browser or preview run was made this phase, so walking
  animations, lifeguard reactions, the basketball fix and the reset latches were
  **not seen working**. They are code changes checked by the build and by the
  headless tests listed above.
- Node tests do not load `main.js` (it needs the browser), so the two
  `main.js` fixes have no automated execution check.
- No real phone test was done.
- The test profile was not touched (Node tests only). No commit, push or deploy.
