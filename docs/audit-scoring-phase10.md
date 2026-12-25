# Phase 10 — Scoring, combos and results audit

Date: 23 December 2026
Scope: impact points, destruction points, NPC collision points, combos, best scores, distance, best impact, fractures, hospital bill, Ouch Bucks earned, challenge progress and the results screen.

Method: source review of `src/scoring.js`, `src/scoreProfiles.js`, `src/impactLog.js`, `src/injuries.js`, `src/antiFarm.js`, `src/combos.js`, `src/bests.js`, `src/economy.js`, `src/main.js` (`registerHit`, `noteLanding`, `noteLandings`, `creditDestroy`, `creditGlassBreak`, `fellTree`, `creditChain`, `updateTopples`, `updateNearMisses`, `scoreBeat`, `addPoints`, `trackFlight`, `endTurn`, `resetTurn`), `src/hud.js` (`showResults`) and `src/share.js`; Node tests (`score-scale`, `combos`, `impact-log`, `missions`, `wallet`, `store`, `phase7-economy`, `challenges`, `daily-launch`, `challenge-arena`, `challenge-rules`, `daily-air`, `launch-envelope`, full `unit` group); dev preview browser checks of the results screen after a launch and after a restart. No physical device was used.

## What was verified

| Area | Observed behaviour |
| --- | --- |
| Impact points | `createScoring.impact` pays `round(basePoints × speed factor) + tier bonus`, then × combo, plus one-off new object / new type, vehicle bonus on a 1.2 s per-vehicle cooldown and combo milestone. `registerHit` adds the prop bonus and NPC bonus, then writes the same `gained` value to the HUD and the impact log. `score-scale` and `combos` pass. |
| Destruction points | `creditDestroy` pays the level sheet's destroy award × current combo, once per prop id (per-launch `destroyed` set). Glass cascade and timber cascade tables sit alongside it. `creditDestroy` logs a `destroyed: true` entry with the same points. A hit and its destroy in the same frame merge into one impact-log entry (same `prop:<id>` key, ≤ 0.12 s). Results `DESTROYED` counts impact-log entries with `destroyed`. |
| NPC collision points | `registerHit` on an `npc` prop logs `kind: 'npc'`, pays the normal impact + `npcBonus` with no prop bonus, and `activateNpc` calls `noteMission('npc')` only once per rig (`rig.active` guard). `blastNpcs` reuses `activateNpc` for inactive rigs only. |
| Combo multipliers | Step 0.5, window 3.0 s, cap x25 on the street; each level profile has its own milestone list (7/12/18/24/32/42/52 on the street, etc.). `bump` resets to count 1 / x1 after the window; `tick` expires the combo and resets count and multiplier; `bestCombo` keeps the peak. Multiplying in `impact`, `beat`, `destroyedEvent`, `toppled` and `chain` is consistent with `comboState`. |
| Best scores | `bests.js` `writeBest` only climbs (reads current, ignores lower or zero). `levelBest` loads from `ouch.best.<level>`; `endTurn` flags `isBest` only for `score > previousBest && score > 0` and writes `max`; results shows `max(previousBest, levelBest, score)`. |
| Distance travelled | `trackDistance` measures horizontal distance from the level's sling origin, freezes while `game.scoringIdle` is set, and pays only the increase over the furthest point already paid (free zone plus per-metre rate from the level sheet). `resetTurn` resets the scorer origin and counters per launch. `launch-envelope` passes for all four maps (full-pull reach: downtown 75 m, waterpark 148 m, themepark 132 m, daily 34 m). |
| Best impact | `stats.bestImpact = max(scored.bestImpact, logged.bestImpact)`. The log stores the full `points` paid by each event (`gained` includes prop/NPC bonus and milestone), so the results card, the mission store and the career best all read one number. |
| Fracture tracking | `injuries.hit` maps 11 body parts to bones, ignores light hits, and escalates a second break on the same bone by one rank (cap 3). `noteLanding` throttles per part (`landingCooldown` 0.35 s) and `noteLandings` skips a landing within 0.12 s of a prop hit (`part.lastImpact`), so one contact is not counted twice. `resetTurn` resets injuries and `resetLandingTrack` clears part history at release. |
| Hospital bill | Severity costs 1,150 / 4,900 / 12,800 × the bone factor; ambulance 850 once if any bone broke. `injuries.total()` is used by `endTurn` (mission `bill`), `hud.showResults` (fracture rows and `FRACTURES $x + AMBULANCE $850 = $y`) and the share card. |
| Ouch Bucks earned | `runPayout` uses the level sheet (downtown 1,000 / 10 / 20; waterpark 900 / 18 / 18; themepark 950 / 18 / 17). `endTurn` computes `extras` from lifetime `wallet.earned()` minus the baseline saved in `resetTurn`, before the run payout; `stats.earned` includes run payout + mission/trophy payouts. Spending does not lower `earned`. The card prints each payout line plus `CHALLENGES + TROPHIES` = earned − runPaid, and the total. |
| Challenge progress | `launchSummary` carries the end-of-launch metrics; the mid-run events (`npc`, `rider`, `billboard`, `helicopter`, `slide`, `pool`, `river`, `pad`, `bucket`, `vent`, `bowl`, `animal`) go through `noteMission`. Note-only metrics have no matching summary key, so nothing is counted twice in one launch. |
| Results screen | Dev preview, downtown, empty launch via `__ouch.endRun('ouch')`: kicker `LAUNCH 1 · OUT OF OUCH`, score `0`, best `13,444` (saved best), distance `0 m`, impacts `0`, destroyed `0`, combo `x1`, bucks `0`, best impact `0`, fractures `0`, bill `$0`. A second `endRun` while `over` kept state `over` and score `0`. After `__ouch.restart()`: state `aim`, results hidden, wallet balance unchanged (32,071). |

## Prevent checks

- **Duplicate point awards:** per-launch sets in `createScoring` (`hits`, `types`, `knocked`, `destroyed`, `chains`, `misses`, `vehicleAt`, `milestonesDone`) reset in `reset()`; `registerHit` has a 0.3 s per-prop cooldown; impact log merges one contact inside 0.12 s; `addPoints` ignores values ≤ 0 and is the only score door.
- **Infinite scoring exploits:** landings pay only the first 3 with 0.45 falloff; drag points need a real traffic contact by an active dry body; idle/perched/floating freezes distance; near misses pay once per prop per launch; named combos pay once per chain; milestone counts pay once per launch; prop one-offs are keyed by id/type; challenge runs do not enter `endTurn` and never touch free-play bests, career or missions.
- **Incorrect combo multipliers:** `bump`, `tick` and `comboState` agree on window and reset; unit tests cover the cap and milestones; the HUD shows `comboState`; each level uses its own profile through `scoreProfile`.
- **Negative scores:** `addPoints` drops non-positive values; `runPayout` floors all inputs at 0; `bucks()` clamps to 0…`MAX_SAFE_INTEGER`; no code path subtracts score.
- **Incorrect distance:** origin is the sling (`CONFIG.launch.origin` after the level override), distance is planar from the start and paid on the furthest point, not path length; soft retries reset the scorer.
- **Incorrect results after restart:** `resetTurn` clears score, score bank flag, hit/vehicle sets, notes/sequence, flight counters, landing cap, drag, combos, milestones (scorer reset), impact log, injuries, landing history, tree/glass cascade counters, fountain state (full reset) and `runEarnedBase`; `hud.hideResults()` runs on retry/restart. `restartLevel` also resets total/launch/turn. The results DOM kept the last run only until the next `showResults`.
- **Rewards issued multiple times:** `endTurn` returns when `game.state === 'over'`; the personal best only climbs; the run payout uses a wallet claim; missions and trophies use the wallet claim ledger; wallet `grant` refuses a duplicate id and rolls back on a failed save.
- **Statistics carrying over:** all per-launch state listed above is reset in `resetTurn`; `levelBest` and lifetime career totals are the only persisted counters and are meant to persist.

## Defect fixed

1. **Theme-park animal challenges could never complete.** `src/main.js` incremented `game.notes.animal` directly in `hitCritter` (street dogs/cats) and `hitBird` (birds, the only animals on the theme park, which has no `createAnimals`). The `animal` mission metric is only read by `missions.note`, never from the launch summary (`animalRun` is a separate key), so `theme-petting-zoo` (PETTING ZOO, punt 5 animals) and the daily `daily-theme-animal` (CRITTER CATCHER) stayed at 0 forever. Both handlers now call `noteMission('animal')`, which still increments `game.notes.animal` (so `animalRun`, career and the launch summary are unchanged) and also feeds the mission store. The call happens before the challenge-run early return, so arena runs still record `animalRun` without touching missions.
2. **Wiring guard added.** `test/missions.mjs` now reads the launch-summary block in `src/main.js` and checks that every metric in the three daily pools and three legendary lists either has a summary key or a live `noteMission('<metric>')` hook. This would have failed on the `animal` bug. All mission tests pass with the guard.

## Notes that are not defects

- Landings after the third still extend the combo even though they pay 0 points. This is deliberate (the card's BEST COMBO counts every impact) and does not add score by itself; milestone bonuses still need 7–52 qualifying beats in one 3 s chain.
- `stats.fractures` (impact-log unique bones) is only used for the launch summary; the results screen and bill use the live `injuries` object, so the two cannot mismatch on screen. No mission reads `fractures`.
- Some old comments in `src/economy.js` and `src/missions.js` still quote older reward figures (675/270, 600/1,200). The live tables and tests use 90/135/180, 540 bonus (1,350 per set), and daily-launch paid attempts 500 then 1,000. Behaviour was not changed.

## Tests

- `node test/score-scale.mjs`, `combos`, `impact-log`, `wallet`, `store`, `missions`, `phase7-economy`, `challenges`, `daily-launch`, `challenge-arena`, `challenge-rules`, `daily-air`, `launch-envelope`: passed.
- `node test/missions.mjs`: passed, including the new metric-source guard.
- `node test/run-all.mjs --group unit --json tmp/p10-12-unit.json`: 72 tests, 72 passed, 0 failed (37.9 s).
- `npm run build`: passed (10.90 s; chunk-size warning pre-existing).
- Dev preview browser: results screen and restart checked on the empty launch; results DOM elements matched the state above.

## Limits

- The evidence browser runs with software rendering at roughly one tenth of real time. A full scoring flight was not replayed in the browser this pass; the launch-envelope and scoring unit tests cover the arithmetic, and the empty-launch results screen covered the DOM wiring.
- Named combos use `chainTypes` cleared when the combo window expires, so a named combo can pay again in a later chain of the same launch. This is existing behaviour and not reachable indefinitely without new props/time.
- Some objectives (e.g. 85 m LONG SHOT on the street against a 75 m plain full-pull envelope, 60,000 hospital bill, x12 spins) were checked against config, tests and launch envelopes, not by replaying a real shot for each one.
- Dev preview profile only (equipped Noah, balance 32,071, saved best 13,444); no production data, commit, push or deploy.

## Files and backups

Changed: `src/main.js` (two animal lines), `test/missions.mjs` (imports + wiring guard). Originals saved in `tmp/p10-12-backup/main.js` and `tmp/p10-12-backup/missions.mjs`.
