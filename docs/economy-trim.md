# SECTION 10 — the Ouch Bucks trim

The game paid too much. Not by a lot, and not in one place: every source was a
little generous, so the balance grew faster than the shop could use it and
saving stopped meaning anything. This is the audit and the adjustment that was
made. It is deliberately small.

## What was audited

| Source | Where it lives | Before | After |
| --- | --- | --- | --- |
| Main run Ouch Bucks | `src/economy.js` `runPayout` | none (Phase 4 adds it) | score ÷ 1,000 + 10 per wreck + 20 per combo step |
| Easy / medium / hard daily | `src/economy.js` `DAILY_REWARDS` | 100 / 150 / 200 | 90 / 135 / 180 |
| All three dailies done | `DAILY_BONUS` | 300 | 270 |
| Daily Launch wheel | `DAILY_LAUNCH_PRIZES` | 50 – 2,500, EV 433 | 45 – 2,250, EV 390 |
| Bronze / silver / gold medal | `src/challenges.js` `MEDALS` | 60 / 150 / 320 | 55 / 135 / 290 |
| Every game in a cup | `CUP_BONUS` | 600 | 540 |
| Today's pick | `FEATURED_BONUS` | 250 | 225 |
| This week's pick | `rotationSlots()` | 500 | 450 |
| This month's pick | `rotationSlots()` | 1,000 | 900 |
| Missions | `MISSIONS` | 300 – 750 | 270 – 675 |
| Trophies | `ACHIEVEMENTS` | 200 – 5,000 | 180 – 4,500 |
| One-off challenges | `SPECIAL_REWARDS` | 1,000 – 10,000 | 900 – 9,000 |
| Real-money bundles | `src/store.js` | not an earn source | unchanged |

Real-money bundles were checked and left alone: they sell Ouch Bucks to the
player, they do not pay the player, and changing them would change what money
buys. The second launch on the wheel costs a fixed price of Bucks and was also
left alone.

## The adjustment

One number, in `src/economy.js`:

```js
export const REWARD_SCALE = 0.9;   // ten per cent
export function scaleReward(n) { ... }
```

Every payout table passes through `scaleReward`. Small amounts land on a five
(55, not 54); anything from 1,000 is exact. Nothing else moved:

- **Store prices** — characters, levels and backdrops cost exactly what they did.
- **Saved balances** — nothing is read back or clawed in; a wallet keeps every
  Buck it has.
- **The save keys** — unchanged, so old saves load as they are.
- **No reward was removed.** Every medal, mission, trophy, cup, launch sector and
  one-off still pays, and every one still pays once.

## What a player earns now

| | Before | After |
| --- | --- | --- |
| Held three dailies | 750 | 675 |
| Three dailies and the day's pick | 950 | 855 |
| One free launch (expected value) | 433 | 390 |
| A casual day (dailies + launch) | 1,183 | 1,065 |
| A full daily round (+ pick) | 1,433 | 1,290 |
| An engaged month (+ weekly and monthly picks) | ≈45,900 | ≈41,400 |
| A standard 25,000 character | ≈17 days | ≈19 days |
| The 45,000 flagship | ≈31 days | ≈35 days |

The month loses about ten per cent. A new level is two to four weeks of play; a
character is most of a month. The one-off pot — every challenge, mission and
trophy a dedicated player can clear once — is still worth more than four months
of daily play, so there is a long runway of big goals.

## Why a smaller cut, and why one multiplier

The brief asked for a modest reduction, so ten per cent it is: a little over a
day's launch, a little under a week's saving on a character. Bigger than that
and a run that pays 55 would read as stingy; smaller and the balance keeps
outrunning the shelf.

Keeping it to one multiplier also means the next adjustment is one line, and
any reward added later is trimmed with the rest without another audit.

## Testing

`node test/rewards.mjs` is the new progression test. It checks:

- the multiplier and the rounding at every boundary;
- each table at its new figure, and that the cut on the comparable tables sits
  between 88% and 92%;
- every payout in the game is a whole positive number and a clean step of five;
- the daily, monthly and launch totals, and the size of the once-only pot
  against a month of play;
- the days a player needs for the cheapest flyer, a standard character, the
  flagship and a new level — the numbers in the table above;
- a snapshot of every character and level price, so an accidental price change
  fails the test;
- the run payout math (score, wreckage, combo) adds up line by line and grows
  with every term;
- that the game itself pays from exactly two places — the Daily Launch and the
  main-run payout — while every other reward is a challenge, medal or trophy
  table in its own module.

`npm test` covers the challenge rules, and `test/missions.mjs`,
`test/challenges.mjs`, `test/daily-launch.mjs`, `test/daily-arena.mjs`,
`test/wallet.mjs`, `test/shop.mjs` and `test/store.mjs` were re-run against the
new figures.

## Notes on older documents

`docs/currency-part7.md` and `DAILY-LAUNCH-LIMITS.md` quote the pre-trim figures.
They describe how those systems were designed, so they were not rewritten; the
table above is the current money.
