# OUCH Bucks economy — Phase 1 review and conversion proposal

Reviewed against the current build: five real-money bundles, sixteen flyers, two
levels, the wallet/ledger, the storefront bridge and every Ouch Bucks payout.

No gameplay, wallet, ledger or storefront code has been changed for this phase.

---

## 1. What the store sells today

`src/store.js`. Apple is the only source of a real price; `priceHintUsd` is
planning metadata and is never shown. The amounts below are confirmed by
`test/store.mjs`.

| Bundle | Base | Bonus | Total | Bonus | Planning price | Bucks per $ | 20,000-level | 45,000-legendary | Whole roster (313,000) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pocket Change | 500 | 0 | **500** | 0% | $1.99 | 251 | $79.60 | $179.10 | $1,246 |
| A Handful | 1,000 | 200 | **1,200** | +20% | $3.99 | 301 | $66.50 | $149.63 | $1,041 |
| A Pile (featured) | 2,400 | 600 | **3,000** | +25% | $7.99 | 376 | $53.27 | $119.85 | $834 |
| A Heap | 5,600 | 1,900 | **7,500** | +34% | $14.99 | 500 | $39.97 | $89.94 | $626 |
| The Ouch Vault | 12,500 | 5,500 | **18,000** | +44% | $29.99 | 600 | $33.32 | $74.97 | $521 |

The value curve is healthy in shape — each tier is strictly better per dollar,
2.4× from entry to top. The problem is the **absolute scale**: the largest pack
on the shelf cannot buy a 20,000 level.

## 2. What the characters cost

`src/characterCatalog.js`. Noah is free and owned from the start; the other
fifteen are paid.

| Rarity | Flyers | Prices |
| --- | --- | --- |
| Common | Nine-to-Five, Vacation Disaster, Castaway | 5,000 · 6,000 · 9,000 |
| Uncommon | Crash Nurse | 12,000 |
| Rare | Dusty Drifter, Jack Crash, Captain Catastrophe, Viper Vale | 18,000 · 18,000 · 20,000 · 20,000 |
| Epic | Jungle Jinx, Emerald Ace, Midnight Mercy, Riot Rex, Throttle, Bonehead | 24,000 – 30,000 |
| Legendary | Chrome Reaper | 45,000 |

**Total to own every flyer: 313,000 Ouch Bucks.**

At today's best rate that is **$521**, and the legendary alone is **$75**. For a
16-character mobile arcade that is far outside what players expect to spend.

`economy.js` also carries `PRICE_BANDS.character` (12,000–35,000) which no
longer describes this ladder: the catalog starts at 5,000 and ends at 45,000.
Worth correcting when the economy change lands, so future flyers do not get
priced against a stale table.

## 3. What levels cost

There are two levels — Urban Jungle and Splashworld — and **both are free**.
There is no level purchase path in the code: the level card shows a name, a
blurb and a photo, no price and no lock (confirmed in `menu.js`).

So the proposed **20,000 per level** is a new sink, not a change to an existing
one. It fits the existing planning band (`PRICE_BANDS.level.premium` is
18,000–25,000), but nothing else in the economy is currently scaled for a
20,000 purchase.

## 4. What players earn

`src/economy.js` and `src/challenges.js`:

| Source | Amount | Frequency |
| --- | --- | --- |
| Daily challenge (easy / medium / hard) | 100 / 150 / 200 | per challenge, daily |
| Daily sweep (all three) | 300 | once per day |
| Daily total | **750 typical, 900 if all hard** | per day |
| 35 permanent challenges | **141,800** in total (1,000 – 10,000 each) | one-off, permanent |
| 14 missions | **7,250** | one-off |
| 8 achievements | **7,700** | one-off |
| Medals (11 games × bronze 60 / silver 150 / gold 320) | **5,830** | one-off |
| Featured challenge bonus | 250 | per rotation |

**One-off pool: 162,580** — about eight levels' worth, or half the roster.
There is no Ouch Bucks payout for raw gameplay score; everything is mission-,
medal- or challenge-driven.

Time to afford, on dailies alone at 750/day:

| Target | Days |
| --- | --- |
| 20,000 level | 27 |
| 45,000 legendary | 60 |
| All 15 paid flyers (313,000) | 417 |

Balances start at 0 for a new player; the wallet caps at `MAX_SAFE_INTEGER`;
nothing is seeded.

## 5. Purchasing today

- **iOS only.** `purchases.js` pays out only after a verified StoreKit
  transaction; on the web the store is readable but shows `iOS ONLY`.
- **Ledger is idempotent.** Apple's transaction id is the key; a replay or a
  restore never pays twice. Currency is only granted after `tx.verified`.
- **Wallet is atomic.** `wallet.buy()` subtracts and records ownership in one
  save; a failed write rolls both back.
- **Prices are Apple's.** The shop prints StoreKit's localised price at runtime;
  changing what a pack carries does not require a price string in the game.
- **Characters are already purchasable in-game** — on the Characters screen
  reached from PLAY: `UNLOCK · price` opens a confirmation sheet with price,
  balance and the balance after, then `roster.buy()` → `wallet.buy()`. If the
  player is short, the button sends them to the store.
- **The Character Gallery does not sell anything.** It shows the model, rarity,
  description and the price line, but has no button. That is the gap in the
  second objective.

---

## 6. Diagnosis

1. **The benchmark is above the shelf.** The Ouch Vault (18,000) cannot buy a
   20,000 level. The biggest purchase still ends in "need 2,000 more".
2. **Everything is 3–5× too expensive for what it buys.** A level costs $33 at
   the best rate; the legendary $75; the roster $521.
3. **The entry pack is close to pointless.** 500 is 2.5% of a level and 10% of
   the cheapest flyer.
4. **The curve is fine; the unit is wrong.** The 2.4× entry-to-top ratio is
   reasonable. The dollar-per-buck base is what needs rebasing.
5. **The gallery advertises a price with nowhere to spend it.**
6. **The character price bands are stale** against the actual catalog.

---

## 7. Recommendation

Anchor the whole economy on one sentence: **20,000 Ouch Bucks is one level**,
and price a level near **$10**, a legendary near **$20**, and the whole roster
around **$120**.

### Option A — rebase the price points (recommended)

Five packs, same product ids, same five slots, new price points and amounts.
Every tier is strictly better value than the one below it (2.6× entry to top),
and the middle pack is exactly one level.

| Bundle | Price | Base + bonus | Total | Bonus | Bucks per $ | Buys |
| --- | --- | --- | --- | --- | --- | --- |
| Pocket Change | $1.99 | 2,000 + 0 | **2,000** | 0% | 1,005 | 40% of the cheapest flyer |
| A Handful | $4.99 | 8,000 + 1,000 | **9,000** | +13% | 1,804 | a common flyer, with change |
| A Pile (featured) | $9.99 | 18,000 + 3,000 | **21,000** | +17% | 2,102 | **one level (20,000) + 1,000** |
| A Heap | $19.99 | 38,000 + 8,000 | **46,000** | +21% | 2,301 | two levels, or the legendary |
| The Ouch Vault | $49.99 | 100,000 + 30,000 | **130,000** | +30% | 2,601 | ~6.5 levels, ~42% of the roster |

What that means per item at the realistic pack rates:

| Item | Cost |
| --- | --- |
| Level (20,000) | $7.69 – $9.90 |
| Legendary flyer (45,000) | $17.30 – $22.30 |
| Rare flyer (18,000–20,000) | $6.90 – $9.90 |
| Every flyer (313,000) | ~$120 |
| Skip 27 days of dailies | one $9.99 pack |

The daily grind and the store now meet in the same place: a level is either
27 days of dailies or about ten dollars.

**Operational note:** this needs five App Store Connect price changes. The
product ids stay the same (Apple ties a purchase to the id, not the price), and
the shop already reads the localised price at runtime, so no display code
changes. If price points must not be touched right now, use Option B.

### Option B — keep the five current price points

Only the amounts change, so nothing needs editing in App Store Connect.

| Bundle | Price | Total | Bucks per $ | Level equivalent |
| --- | --- | --- | --- | --- |
| Pocket Change | $1.99 | 2,000 | 1,005 | 10% |
| A Handful | $3.99 | 6,000 | 1,504 | 30% |
| A Pile | $7.99 | 14,000 | 1,752 | 70% |
| A Heap | $14.99 | 30,000 | 2,001 | 1.5 levels |
| The Ouch Vault | $29.99 | 66,000 | 2,201 | 3.3 levels |

Level $9.09–$19.90 · legendary $20.45–$44.77 · roster ~$142. Better than today,
but no single pack is exactly a level, so the story is harder to explain.

### Guardrails for either option

- Bundle data only: no game, wallet, ledger or storefront logic changes.
- Existing purchases are unaffected — the ledger keys by Apple's transaction id;
  new totals apply to new purchases.
- `test/store.mjs` encodes the current amounts and curve and must be updated
  with the new numbers (five hard-coded totals, the bonus-growth check and the
  "top pack is >2× the entry rate" rule).
- Prices shown to players remain Apple's localised prices.

---

## 8. Phase 2 — buying characters in the Character Gallery

**Today:** the Gallery is a showcase (spinnable model, rarity, description,
price text) with no action. The only purchase surface is the Characters screen
behind PLAY.

**Proposed change, reusing the existing purchase path:**

- One primary action under the gallery plate, matching the Characters sheet:
  `PLAY` when this flyer is equipped, `EQUIP` when owned, `UNLOCK · 20,000` when
  not owned.
- `UNLOCK` opens the same confirmation sheet used by the roster: price, current
  balance, balance after, `CONFIRM`.
- Confirm calls `roster.buy(id)` → `wallet.buy()` — the same atomic purchase,
  no new money code.
- Short on funds: the sheet says how much is missing and offers the store,
  returning to the Gallery afterwards (the store already remembers where it came
  from).
- Success: unlock cue, the button becomes `EQUIP`, the balance chip updates
  through the existing wallet subscription.
- Keep drag-to-spin, the arrows and the price line; the button sits in the
  plate's existing empty space.
- Edge cases already handled by the roster path: double taps, balance changing
  while the sheet is open, leaving the screen mid-confirm, unsaved storage.
- Tests: extend `test/roster.mjs` coverage for a gallery purchase using the
  memory wallet, and assert that a failed save grants nothing.

No Three.js, Rapier, progression or navigation changes are involved.

## Applied (Phase 2)

Shipped:

- Bundles rebased to Option A; ids, order and featured slot unchanged. A Pile is
  now exactly one 20,000 level plus 1,000.
- Store cards: taglines read LOOSE CHANGE / SMALL TOP-UP / ONE LEVEL / TWO
  LEVELS / THE BEST RATE, and each blurb says what that pack buys.
- `test/store.mjs` totals moved to 2,000 / 9,000 / 21,000 / 46,000 / 130,000,
  including the a-pile (21,000) and a-heap (46,000) purchase flows.
- Character Gallery: the plate now carries PLAY / EQUIP / UNLOCK · price,
  using the roster's confirmation sheet and `roster.buy()`. The sheet moved out
  of the Characters screen into the menu root so both doors share one dialog
  (and one set of double-tap, stale-balance and unsaved-storage guards).
- Short on funds: the Gallery says how much is missing and opens the store,
  which returns to the Gallery on back.
- Manual follow-up: the five App Store Connect price points
  ($1.99 / $4.99 / $9.99 / $19.99 / $49.99) still need editing before release;
  the app displays Apple's localised price.

## Pack redesign (Phase 2, approved)

Final ladder: a flat base of 2,000 Ouch Bucks per dollar, plus a rising bonus.

| Tier | Pack | Price | Base | Bonus | Total | Per $ |
| --- | --- | --- | --- | --- | --- | --- |
| Small | Pocket Change | $1.99 | 4,000 | +1,000 (25%) | 5,000 | 2,513 |
| Medium | A Handful | $4.99 | 10,000 | +4,000 (40%) | 14,000 | 2,806 |
| Large | A Pile | $9.99 | 20,000 | +10,000 (50%) | 30,000 | 3,003 |
| Premium | A Heap | $19.99 | 40,000 | +24,000 (60%) | 64,000 | 3,202 |
| Ultimate | The Ouch Vault | $49.99 | 100,000 | +75,000 (75%) | 175,000 | 3,501 |

- Entry buys the cheapest flyer; $4.99 covers anything up to 14,000; $9.99 covers
  18,000-30,000; the 45,000 legendary is $19.99 (or two $9.99 packs).
- One 20,000 level: the $9.99 pack covers it with 10,000 left; effective $6.66
  a level. The full roster (313,000) is $94.95 in an exact mix.
- Cards now carry the tier (SMALL..ULTIMATE), base + bonus + percentage, a value
  multiple against the entry pack, and "what it buys in levels". The Vault gets
  a gold BEST VALUE flag; the Large pack keeps MOST POPULAR.
- The confirmation sheet adds BALANCE AFTER, so the purchase's effect is visible
  before paying.
- test/store.mjs asserts the tier chain, the rising bonus, the per-dollar curve
  and the 20,000-level coverage.
- Still manual: the five App Store Connect prices must be set to
  $1.99 / $4.99 / $9.99 / $19.99 / $49.99 before release.

## Gallery purchasing (Phase 3)

- Unowned flyers show their price under the description plus a
  `PURCHASE · 18,000` button; owned ones show `OWNED`, and the selected one
  shows `EQUIPPED` as a teal badge rather than an action.
- Short on funds: the plate states `BALANCE 8,000 · NEED 10,000 MORE` and the
  button becomes `VISIT STORE`, which opens the store and returns to the same
  flyer on back.
- Affordable: the button opens the shared confirmation sheet —
  "PURCHASE DUSTY DRIFTER?", the price, `YOUR BALANCE: 30,000 · AFTER: 12,000`,
  CANCEL / CONFIRM.
- The purchase runs through `roster.buy()` → `wallet.buy()`: one atomic write,
  ownership re-checked at confirm, the button disabled while busy. A double tap
  on CONFIRM pays once (30,000 → 12,000 for an 18,000 flyer, verified).
- After buying, the plate reads `OWNED` / `EQUIPPED`, the balance updates, and
  a reload keeps both. The roster screen is untouched and picks up the new
  ownership when opened.
