# Phase 14 — Save data and player progression audit

Date: 23 December 2026
Scope: every saved player value: Ouch Bucks, purchased flyers, unlocked levels, selected flyer, high scores, daily and legendary progress, audio settings, control settings and other preferences; plus missing, outdated and corrupted save handling.

Method: source review of `src/save.js`, `src/wallet.js`, `src/roster.js`, `src/missions.js`, `src/challenges.js`, `src/shop.js`, `src/backdrops.js`, `src/career.js`, `src/ledger.js`, `src/bests.js`, `src/audio.js`, `src/hints.js` and `src/menu.js` (options); Node tests (`save`, `stats`, `missions`, `phase27`, `phase28`, full `unit` group); browser checks in the dev preview: change options → reload → confirm applied → restore, visit 12 menu screens and hash all progress keys, reload and hash again, plus open/play/close a replay and compare every progress key.

## What was found and what persists

| Saved value | Storage and behaviour |
| --- | --- |
| Ouch Bucks | `ouch.wallet.v1` in the versioned save slot with `.bak`. Balance, earned lifetime and the claim ledger survive a reload, a daily reset and a replay. Browser: 32,071 balance / 32,071 earned stayed identical across options save + reload, all 12 menu screens, another reload and a replay cycle. `test/save.mjs` buys a character, reloads and confirms balance, ownership and refusal of a second charge. |
| Purchased flyers | Ownership lives in the wallet save (`char:<id>` owned entries); the selected flyer lives in `ouch.roster.v1`. Both survive a restart and a daily reset. `test/save.mjs` covers purchase → restart → second-purchase refusal and ownership surviving a daily rollover. |
| Unlocked levels | `ouch.levels.v1` in a versioned slot with `.bak` (`src/shop.js`). The dev profile has only free/test access, so no paid-level key was present to change in the browser; the slot source and shop tests in the full unit group cover it. |
| Selected flyer | `ouch.roster.v1` in a versioned slot with `.bak`. Browser raw value `{"selected":"noah","v":1}` stayed byte-identical across screen navigation and reload. `test/save.mjs` covers selection surviving a restart and the daily reset. |
| High scores | `ouch.best.<level>` keys (`src/bests.js`). Browser: downtown 13,444, waterpark 111,110 and themepark 103,655 stayed identical across reload. A best only climbs; a zero score cannot lower it. **Fixed:** best scores now also keep a `.bak` copy and recover from it if the primary value is damaged; old single-key saves still read first. |
| Daily challenge progress | `ouch.missions.v1` (one daily slice per level). Progress, done state, awarded flags and the sweep bonus survive reloads; the date key rolls over at local midnight and a backward clock move keeps the newer day. Browser: the 4303-byte missions record hash was identical after visiting all 12 screens and after reload. |
| Legendary challenge progress | Stored in the same `ouch.missions.v1` record (street at the root, park and theme park in their own level slices). `done`, `doneAt` and `awarded` persist; replaying a completed challenge pays nothing. Tests cover restart, daily rollover, level separation and the pre-wallet legacy record. |
| Audio settings | `ouch.options` holds sound volume, music volume and muted; `ouch.music.v1` holds playlist index/muted; `ouch.options` brightness too. Browser: changed brightness 100 → 135, sound 85 → 42, music 55 → 30 and mute ON → OFF; after reload the sliders read the new values, the canvas filter was `brightness(1.35)` and audio state was `volume 0.42, muted true`. Original options were restored after the test. |
| Control settings | No control-setting feature exists in the code. The Options note says `Controls live under HOW TO PLAY`, and How to Play is a read-only guide. This is an intentional product state, not a missing save. |
| Other player preferences | Graphics quality (`ouch.options.quality`, validated to higher/high/low), brightness, gallery fold, hint-seen flags (`ouch.hints.seen` and `ouch.hints.seen.v1`), career totals (`ouch.career.v1` with `.bak`), challenge medals/bests (`ouch.challenges.v1` with `.bak`), backdrops (`ouch.backdrops.v1` with `.bak`), daily-launch state (`ouch.launch.v1` with `.bak`) and purchase ledger (`ouch.iap.v1`). Unknown fields in `ouch.options` are kept. |

## Defects fixed

1. **Corrupted daily/legendary progress wiped instead of recovered.** `src/missions.js` read `ouch.missions.v1` directly with `JSON.parse`, had no backup and no version, and returned a blank store on bad JSON. The next progress event would then overwrite the damaged record. It now uses the shared `createSaveSlot` from `src/save.js`: every write adds `v: 1` and mirrors `ouch.missions.v1.bak`; a damaged primary recovers from the backup and repairs the primary. Old unversioned records (including the street's original top-level layout) still read unchanged and are upgraded in place on the next write. Added checks to `test/save.mjs` for backup creation, version, recovery of legendary completion and reading an unversioned mission save.
2. **Corrupted high scores reset to zero.** `src/bests.js` stored each best as one plain number with no backup. `writeBest` now mirrors `ouch.best.<level>.bak`; `readBest` reads the existing primary key first (so no migration is needed), then falls back to the backup if the primary is missing or invalid, and repairs the primary. Added checks to `test/stats.mjs` for backup write, recovery, legacy single-key read and the next write adding a backup.

No schema version was incremented: existing records are still version 1 and old shapes continue to read. `ouch.options`, music playlist and hint flags were left unchanged: a corrupt options record already falls back to validated defaults without touching progression, and those preferences are not progression.

## Handling missing, outdated and corrupt data

- **Missing keys:** every store returns its empty/default state (`wallet` 0, roster default flyer, missions empty day, bests 0, options defaults). Tests cover fresh-device reads.
- **Outdated records:** versioned slots read a record without `v` as version 1 and upgrade it on the next write; the unversioned wallet/roster test passes. Mission records from before the water park/theme park or wallet still load: street progress stays at the root, park/theme progress in `levels`, and old finished challenges stay complete without back-pay.
- **Corrupt records:** wallet, roster, levels, backdrops, career, challenges, daily launch, and now missions use `createSaveSlot`: bad primary JSON falls back to the valid `.bak`, and a failed write leaves the old primary and backup untouched (`test/save.mjs`). Primary best now has its own recovery. Corrupt options JSON resets GUI values to safe defaults and clamps volumes/brightness; corrupt hint state just restarts tips.
- **No unnecessary overwrite:** `test/save.mjs` checks that unrelated keys stay byte-for-byte identical while wallet and roster save, and that only the two saves and their backups are added. Browser: visiting all 12 screens changed no progress key; opening, playing and closing a replay changed no save key; the options test changed only `ouch.options`.

## Tests

- `node test/save.mjs`: 51 checks passed (previously 46; added missions backup/version/recovery and legacy checks).
- `node test/stats.mjs`: passed, including the new best backup/recovery checks.
- `node test/missions.mjs`: passed.
- `node test/phase27.mjs`: 311 checks passed (includes Options sliders and save/restore source checks).
- `node test/phase28.mjs`: 120 checks passed.
- `node test/run-all.mjs --group unit --json tmp/p13-15-unit.json`: 72 tests passed, 0 failed.
- `npm run build`: passed (14.71 s).

## Limits

- No real browser close/reopen was done on a physical device; refresh/reload was used for the reopen case. The browser dev profile was not signed into any account, so cloud sync does not exist to test (the game is local-storage only by design).
- Paid level unlock was not exercised in the browser because the dev profile has test access; it is covered by `src/shop.js` source and the unit suite.
- `ouch.options` has no backup copy: a corrupted options string resets preferences, not progression. This was left as-is deliberately.
- The dev preview profile's wallet/showcase values were not changed except the temporary options edit, which was restored. No production data, commit, push or deploy.

## Files and backups

Changed: `src/missions.js` (versioned slot + backup recovery), `src/bests.js` (backup mirror + recovery), `test/save.mjs` (new missions backup checks), `test/stats.mjs` (new best backup checks). Originals in `tmp/p13-15-backup/missions.js`, `tmp/p13-15-backup/bests.js`, `tmp/p13-15-backup/save.mjs`, `tmp/p13-15-backup/stats.mjs`. `style.css` was also changed in Phase 15; its original is in the same backup folder. This report is new: `docs/audit-save-phase14.md`.
