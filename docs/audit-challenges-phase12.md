# Phase 12 — Daily and legendary challenges audit

Date: 23 December 2026
Scope: the three daily challenges per day and the permanent legendary challenges per level: generation, descriptions, progress, completion, rewards, the 3/3 sweep bonus, reset timing, persistence and level separation.

Method: source review of `src/missions.js`, `src/economy.js`, `src/wallet.js`, `src/main.js` (`noteMission`, `launchSummary`, `endTurn`, `resetTurn`, park/theme event hooks, critter and bird hits) and `src/menu.js` (`renderDaily`, `renderSweep`, `renderLegends`); Node tests (`missions`, `wallet`, `challenges`, `daily-air`, full `unit` group); a 60-day rotation check for each of the three levels; dev preview browser check of the Quests screen (daily cards, sweep data, legend list count). No physical device was used.

## What was verified

| Area | Observed behaviour |
| --- | --- |
| Daily challenge generation | `dailyFor(key, level)` seeds `mulberry32` with `"<level>:<YYYY-MM-DD>"`, shuffles that level's pool, picks three entries with distinct metrics, and assigns one easy, one medium and one hard tier. Same inputs give the same set; the level is part of the seed so each map has its own day. |
| Three per day | `DAILY_COUNT = 3`; the loop stops at three and skips any metric already picked. Checked for 60 consecutive days on each of downtown, waterpark and themepark: every day had 3 entries with 3 distinct ids, 3 distinct metrics and 3 distinct difficulties (180 days, no failure). The dev preview Quests screen for Wednesday, Dec 23 showed three daily cards. |
| Descriptions | Each daily replaces `{goal}` with the formatted tier goal through `unit(metric, goal)` (m, turns, m/s, s, x-multiplier, dollars, plain counts). Legends have their goals written in at build time. Tests check no literal `{goal}` remains and every card has text; the browser cards read e.g. `CLOSE CALL HARD — Land 10 near misses today.`, `LONG SHOT MEDIUM — Fly 55 m in a single launch.`, `CHOPPER EASY — Bring down 1 helicopters today.` |
| Progress tracking | `recordLaunch(summary)` adds/maxes the launch metrics for the current day's dailies and the level's legends; `note(metric, amount)` handles mid-run events (bystanders, riders, billboards, helicopter, slide, pool, river, pad, bucket, vent, bowl, animal) and saves immediately. Sum mode adds; max mode keeps the larger value. `view()` clamps display at the goal and exposes `value`, `valueText`, `fraction`. |
| Completion detection | `apply` marks `done` only when the new total reaches `goal` (or max value ≥ goal). `doneAt` is recorded. `done` is not set for zero/negative progress. The daily card showed `55 m / 55 m` with `AWARDED` for the already-completed LONG SHOT. |
| Individual rewards | Dailies pay `DAILY_REWARDS` easy 90 / medium 135 / hard 180; legends pay `SPECIAL_REWARDS[id]`. `apply` calls `wallet.grant(claimFor(...), reward)` and stores `awarded` from `receipt.paid > 0`. Claims: `daily:<level?>:<date>:<id>` and `legend:<level?>:<id>`. |
| Daily 3/3 bonus | `settleSweep` pays `DAILY_BONUS` (540) once when all three of the day's definitions are done, whichever order they complete in; claim `daily-bonus:<level?>:<date>`. Tests check both completion orders, the bonus event count (1), total 1,350 paid, and that the sweep still reads awarded after a restart. |
| Daily reset timing | `dayKey(date)` is the local calendar day. `syncDaily` compares the stored date with today's key and rolls over at local midnight. A clock moved backwards (key < stored date) keeps the newer day's bucket instead of wiping progress. Tests step 23:00 Dec 6 → Dec 7 and check fresh progress, a new sweep and new payouts, while permanent legends are untouched. |
| Legendary progress | One permanent slice per level: `legends` at the street root (original layout) and `levels.<id>.legends` for the water park and theme park. Legends accept sum or max metrics, including one-launch metrics (distance, score, bestCombo, bestImpact, topSpeed, height, airTime, spins, mix, wreckRun, uniqueProps, chainKinds, seqSky, npcRun, heliRun, ...). `recordLaunch` and `note` complement without overlap (see below). |
| Legendary completion and persistence | `done`/`awarded` persist in `ouch.missions.v1`; wallet claims persist in `ouch.wallet.v1`. Tests cover completion, reload, replay after restart (no second pay), daily rollover leaving legends intact, park/street separation, and an old save completed before the wallet existed (kept as complete, not back-paid). |
| Reward persistence | Missions and wallet each re-read their save before every read/write (`refresh()`), so a second open copy cannot clobber the other's completion; a test drives two mission stores on one storage and confirms one payout and both completions kept. |
| Rewards on the live screen | Dev preview Quests screen listed 36 street legends, three daily cards with progress bars and a `+270 AWARDED` card for the finished medium daily. |

## Prevent checks

- **Premature resets:** only a date-string change resets the daily bucket; a backward clock move is refused for the day; legendary slices never reset on daily rollover. Each level has its own bucket and claim namespace.
- **Unintended duplicates:** daily ids and metrics are unique across all three pools (checked in Node); the daily picker skips a repeated metric; the seed includes the level; every claim id includes the level when it is not downtown, plus the date and challenge id (or `legend` prefix).
- **Impossible objectives:** the metric-source guard (below) confirms every metric in every pool is actually fed by the game. Distance goals were compared with `test/launch-envelope.mjs` reaches: downtown full pull 75 m covers daily 35/55/75; waterpark 148 m covers daily 65/95/135 and park legend 85; themepark 132 m covers daily 45/70/95 and legends 85/105. The street `long-shot` 85 m was tuned in an earlier phase against the measured flight ceiling (plain full pull 75 m).
- **Progress being lost:** every `note`/`recordLaunch` saves the mission store; a failed wallet save clears the `done`/`doneAt` flags so the completion can be retried (the wallet claim still refuses any double payment); a legacy completed daily or legend without `awarded` stays complete and is not back-paid.
- **Duplicate rewards:** all rewards go through `wallet.grant` claim ids; `done` guards completion; `bucket.bonus` guards the sweep; a duplicate wallet receipt marks the challenge done/awarded false but pays 0.
- **Completed challenges becoming incomplete:** `normalizeSlice` keeps `done`, `doneAt` and `awarded`; a two-store test confirms a completion saved by one copy is still there after a fresh load; daily rollover only replaces the daily bucket.
- **Rewards before requirements:** both modes require `next >= goal` (or max ≥ goal) before `done` and before any grant; `note` ignores non-positive amounts; `apply` refuses values that do not increase progress in max mode.
- **Tracking unrelated actions:** `noteMission` returns before `missions.note` while a Challenge Arena run is active; `missions.recordLaunch` is called only from the free-play `endTurn` (not from the daily prize wheel or arena). Mid-run metrics are read only from `note()` and their summary counterparts use separate `*Run` keys, so one launch cannot advance the same challenge twice.

## Defect fixed

1. **`animal` challenges were impossible on the theme park.** The `animal` metric is a sum metric used by the legendary `theme-petting-zoo` (PETTING ZOO, punt 5 animals) and the daily `daily-theme-animal` (CRITTER CATCHER, 1/2/4 animals). The theme park has no `createAnimals` critters; its only animals are birds. `hitBird` (and `hitCritter` on the street) only incremented `game.notes.animal`, which feeds `animalRun`, and never called `noteMission('animal')`. The mission store therefore never received an `animal` value and both challenges stayed at 0. Both handlers in `src/main.js` now call `noteMission('animal')` instead of writing `game.notes.animal` directly. `noteMission` still increments `game.notes.animal` (so `animalRun`/career are unchanged) and the mission store now sees the event. The goal and reward tables were not changed.
2. **Metric-source regression guard.** `test/missions.mjs` now reads the `launchSummary` object in `src/main.js` and asserts that every metric in `DAILY_POOL`, `PARK_DAILY_POOL`, `THEME_DAILY_POOL`, `SPECIALS`, `PARK_SPECIALS` and `THEME_SPECIALS` either appears as a summary key or has a `noteMission('<metric>')` hook in `main.js`. This catches a challenge being added without a source, or a hook being removed.

## Notes that are not defects

- Comments in `src/missions.js` still describe an older 675-buck daily set (90 + 135 + 180 + 270). The live table is 90/135/180 plus a 540 sweep = 1,350, which is what the tests enforce and the UI pays.
- A launch that starts before midnight and ends after midnight is recorded against the new day; mid-run `note()` events before midnight went to the old day and were already paid if they completed. This is the normal local-midnight boundary.
- In private mode or when storage throws, progress lives only in memory for that session; a failed save is reported through the existing rollback path.

## Tests

- `node test/missions.mjs`: passed, including the new metric-source guard.
- `node test/wallet.mjs`, `test/store.mjs`, `test/challenges.mjs`, `test/daily-air.mjs`, `test/launch-envelope.mjs`: passed.
- `node test/run-all.mjs --group unit --json tmp/p10-12-unit.json`: 72 tests, 72 passed, 0 failed (37.9 s).
- `npm run build`: passed (10.90 s).
- Rotation check: 60 days × 3 levels — every day had 3 unique ids, metrics and difficulties, and no `{goal}` placeholders.
- Dev preview browser: Quests screen showed the dated daily cards, a completed and awarded daily, current progress fractions, and 36 street legends.

## Limits

- Every daily and legendary objective was not replayed in live gameplay. Wiring, goals, rewards, persistence, reset and rotation were checked by source review, Node tests and the browser Quests screen; distance goals were compared with the launch-envelope table.
- The theme-park `animal` fix was verified by the new wiring guard and the mission-store tests, not by hitting birds in the browser.
- Local-midnight reset depends on the device clock/time zone, as designed; a forward clock change can open a new day early (existing local-only limitation, same as the daily launch window).
- Dev preview profile only; no production data, commit, push or deploy.

## Files and backups

Changed: `src/main.js` (two animal hooks), `test/missions.mjs` (theme pool imports + metric-source guard). Originals in `tmp/p10-12-backup/main.js` and `tmp/p10-12-backup/missions.mjs`. This report is new: `docs/audit-challenges-phase12.md`.
