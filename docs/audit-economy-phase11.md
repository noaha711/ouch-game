# Phase 11 — Ouch Bucks and store audit

Date: 23 December 2026
Scope: the full Ouch Bucks economy: balance, gameplay rewards, daily and legendary challenge rewards, character and level purchases, purchase confirmations, store navigation, insufficient funds, persistence and purchase safety.

Method: source review of `src/wallet.js`, `src/economy.js`, `src/ledger.js`, `src/purchases.js`, `src/store.js`, `src/roster.js`, `src/characterCatalog.js`, `src/backdrops.js`, `src/shop.js`, `src/dailyLaunch.js`, `src/missions.js`, `src/challenges.js`, `src/main.js` (daily prize collect, run payout) and `src/menu.js` (store, roster purchase sheet, gallery backdrop sheet, flyer audition card, daily-launch offer sheet, IAP sheet); Node tests (`wallet`, `store`, `missions`, `phase7-economy`, `challenges`, `daily-launch`, `phase29` where present, full `unit` group); dev preview browser checks of the store screen, tabs, level shelf and the character insufficient-funds confirmation. No real-money purchase was attempted and no payment sheet was opened.

## What was verified

| Area | Observed behaviour |
| --- | --- |
| Balance accuracy | `ouch.wallet.v1` stores `balance`, `earned`, `claims`, `owned`. `load()` passes `balance` through `bucks()` (whole, non-negative, capped at `MAX_SAFE_INTEGER`). Every operation calls `refresh()` before changing state, then `save()`, then notifies listeners. Dev preview wallet chip showed `32,071 OUCH BUCKS`. |
| Gameplay rewards | `endTurn` computes `runPayout` from the same `score`, `destroyed` and `bestCombo` shown on the results card, using the level sheet. The payout is a wallet claim `run:<level>:<turn>:<timestamp>:<score>`; `runPaid` is the amount actually paid. Mid-run mission payouts and end-of-turn mission/trophy payouts are shown as `CHALLENGES + TROPHIES`; lifetime `earned` is used so spending never lowers it. |
| Daily challenge rewards | `DAILY_REWARDS` easy 90 / medium 135 / hard 180, sweep `DAILY_BONUS` 540 (1,350 for a full set; tests enforce this). Paid by `missions.apply`/`settleSweep` through `wallet.grant` with `daily:<level?>:<date>:<id>` and `daily-bonus:<level?>:<date>`. |
| Legendary challenge rewards | `SPECIAL_REWARDS` = base × `SPECIAL_TRIM` (0.25), then `scaleReward` (0.9 trim, rounded to 5 below 1,000), with a per-difficulty floor. Paid once via `legend:<level?>:<id>`. Tests check the tier bands and that each id pays its configured reward. |
| Character purchases | `roster.buy(id)` refuses free/owned/insufficient/bad price, calls `wallet.buy({ id: 'char:<id>', price })` (debit + ownership in one save), then selects the character and saves the roster key. Store and flyer cards show either EQUIPPED / EQUIP / BUY; owned flyers are in `wallet.owned`. |
| Level purchases | `LEVEL_PRODUCTS`: downtown free, Splash World 80,000, Theme Park 80,000 (unchanged). `levelAccess.buy` calls `wallet.buy({ id: 'level:<id>', price })`, then writes the shelf copy `ouch.levels.v1`. `owns()` accepts either the wallet record or the shelf record; downtown is always owned. |
| Purchase confirmations | Character confirm opens from the flyer card (`shop-flyer-action` → `shop-sheet`), backdrop confirm from the gallery drawer, levels/backdrops from the store card sheet, and IAP bundles from `store-sheet`. Each shows item, price, balance and remaining balance (or exact shortfall); confirm is disabled/hidden when short. Roster, gallery and store commits recheck id, price, ownership and balance fresh, use a busy flag + token + `data-pending` id, and refuse a stale dialog. |
| Store navigation | Dev preview store: tabs `characters` (selected), `backdrops`, `levels`; lede text per tab; counts `4 / 22` flyers, `1 / 12` backdrops, `1 / 3` levels; filter chips all / can buy / owned. Clicking the levels tab rendered: Urban Jungle `FREE FOREVER` / PLAY; Splash World and Theme Park `TEST ACCESS · PLAY NOW` / PLAY. Clicking back to characters restored the flyer cards with states and prices (e.g. Nine To Five 4,000, Vacation Disaster 7,200, Castaway 10,800 OUCH BUCKS). |
| Insufficient funds | Dev preview with 32,071 bucks, opening Riot Rex (32,400): flyer card action read `NEED 329 MORE`; the confirmation sheet showed kicker `NOT ENOUGH OUCH BUCKS`, price `32,400`, balance `32,071`, `Need 329 more Ouch Bucks`, and CONFIRM was both hidden and disabled. Cancelling closed the sheet; balance stayed 32,071. `wallet.buy` returns `insufficient` without changing balance or ownership. |
| Persistence of purchased content | Wallet ownership and balance are one atomic save with a backup slot; `wallet.refresh()` re-reads the save before every read/write, and the `storage` event updates other tabs. Backdrops reconcile their own record with wallet `room:<id>` unlocks and repair a missing shelf copy. Levels read ownership from wallet or shelf. Roster falls back to the starter if the selected id is lost or unowned. Tests cover reload, lost shelf keys, failed saves and two open copies. |
| Real-money purchases | `purchases.js`: native StoreKit provider, web provider (no storefront, refuses), and sandbox provider gated to dev builds via `store=test`. Purchases require a verified transaction, then `ledger.apply` + wallet claim `iap:<txId>`; re-delivery, restore and double taps return duplicate. `busy` lock covers a purchase/restore in flight; the sheet confirm disables while waiting. No real transaction was made. |

## Prevent checks

- **Duplicate currency rewards:** every payout is a wallet claim id (`grant` refuses any id already in `claims`); IAP has a second ledger keyed by Apple's transaction id; missions and sweep use per-level/date/def ids; daily launch has separate free/paid claim ids.
- **Negative balances:** `bucks()` rejects negatives and non-finite values; `spend` and `buy` check `balance >= price`; both restore balance, `earned` and ownership/claim on a failed save.
- **Double purchases / repeated tapping:** wallet `buy` refuses an owned id; `roster.buy`, `backdrops.buy` and `levelAccess.buy` check ownership before charging; UI confirms use `busy` flags/tokens and disabled buttons; flyer audition taps cannot buy; store card taps only open a confirmation; IAP `confirmBuy` disables the button before awaiting the provider and `purchases.purchase` has a `busy` lock.
- **Unlocks disappearing after refresh / balance resets:** separate save keys, backup slot, refresh-before-op, shelf recovery from wallet unlocks, and recovery of an unlaunched daily window (`dailyLaunch.recover`) or uncollected daily prize. Corrupt JSON falls back to a fresh wallet (limitation below).
- **Purchase exploits:** price is always read from the frozen catalog at commit; confirm rejects a changed price; test-access levels never set ownership or charge; `TEST_LEVEL_ACCESS = ['waterpark', 'themepark']` is an explicit development test hook (named TEST ACCESS in the UI and asserted by `test/phase29.mjs`), not a purchase bypass in the save. Removing it restores normal locking with the same 80,000 prices.

## Defects fixed

None in Phase 11. No confirmed balance, price, duplication, persistence or purchase-trigger bug was found in the current code. Prices and reward tables were left unchanged.

## Notes that are not defects

- `src/economy.js` comments above the daily-launch table still mention 600 / 1,200 extra shots and an older 675/270 daily set. The live constants are `SECOND_SPIN_PRICE = 500`, `THIRD_SPIN_PRICE = 1000`, daily 90/135/180, bonus 540. Tests and UI use the live constants.
- In the dev preview, waterpark and themepark show `TEST ACCESS · PLAY NOW` because of `TEST_LEVEL_ACCESS`. This is intentional for development and is not stored as ownership (store counts levels `1 / 3`).
- Free / starter items (Noah, Urban Jungle, default backdrop) are treated as always owned and cannot be charged (`included`, `free`, `bad-price` refusals).

## Tests

- `node test/wallet.mjs`, `test/store.mjs`, `test/missions.mjs`, `test/phase7-economy.mjs`, `test/challenges.mjs`, `test/daily-launch.mjs`: passed.
- `node test/run-all.mjs --group unit --json tmp/p10-12-unit.json`: 72 tests, 72 passed, 0 failed (37.9 s).
- `npm run build`: passed (10.90 s).
- Dev preview browser: store tabs, counts, level shelf and Riot Rex insufficient-funds confirmation checked; no purchase was completed.

## Limits

- No real-money purchase was initiated. The iOS native storefront and the dev sandbox provider (`store=test`) were not driven in the browser this pass; their paths are covered by the Node tests only.
- A completed purchase with a real balance change was not made in the browser (only the shortfall confirmation was exercised there); the debit, ownership and reload paths were checked in unit tests.
- A corrupt wallet save resets to an empty wallet rather than attempting a partial parse; the backup slot mitigates a failed write but a hand-edited/corrupt primary can still lose balance.
- Dev preview profile only (Noah, 32,071 bucks, 4/22 flyers, 1/12 backdrops, 1/3 levels). No production data, commit, push or deploy.

## Files and backups

No source file was changed for Phase 11. The audit report is new: `docs/audit-economy-phase11.md`.
