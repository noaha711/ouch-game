# PART 9 — trophies and weekly challenges

## 9.1 The trophy collection

The shelf is `ACHIEVEMENTS` in `src/challenges.js`: 45 trophies in six
shelves (MINI-GAMES, FLIGHT, SCORE, CHAOS, CROWD, PARK). Every entry has a
unique id, a name, a one-line condition, an icon, a goal and a reward in Ouch
Bucks. The mini-game trophies read the challenge store (medals, golds, cup
sweeps, best ring drop). Everything about free play reads the career record.

### The career record (`src/career.js`)

`career.record(summary, { level })` is called once from `endTurn` in
`src/main.js`, with the same summary object the mission store and the results
card use. It adds lifetime totals (launches, wrecks, injuries, distance,
bystanders, helicopters, vehicles, billboards, pools, slides, vents, rivers,
pads, sky sequences) and keeps personal bests (score, combo, impact, distance,
speed, height, air time, spins, wreck run, target changes, kinds of thing,
unique props, bill), plus a per-level launch count.

Saved under `ouch.career.v1`. It never touches the wallet.

### Reading a trophy

`awardState()` returns each trophy with `value`, `progress`, `met`, `done`
and `awarded`. A trophy is `done` when the record meets it or the ledger has
paid it; `awarded` only when the ledger has paid it. The two `target` trophies
read backwards (a ring drop under 1 m and under 0.6 m) and use `inverse: true`
for that.

## 9.2 The reward on every card

Each card carries the printed Ouch Bucks note for its exact amount
(`rewardNote(amount)` in `src/banknotes.js`, which prints the figure in the
colours of the bill that would pay it), the amount, and a state chip:
LOCKED, READY (goal met, payment pending) or AWARDED. The shelf header shows
how many are paid and how much of the whole 50,800 pool has been handed out.

Payouts go through `wallet.grant` with the claim id `challenge-award:<id>`, so
a trophy pays once, ever. `settleAwards()` is public and is called:

- at the end of every free-play launch, after `career.record`, in `endTurn`;
- at the end of every challenge run, through `run()`;
- once on store load (`catchUp`), for a returning player.

Completed trophies are kept in `state.awards`, so a trophy stays earned after
the record is satisfied again.

## 9.3 Weekly challenges

The FEATURED tab is now WEEKLY. The section leads with the weekly pick, says
that the collection turns over every Monday, shows the bonus on a printed
note, and runs a live countdown to the reset (updated every second while the
tab is open). The daily and monthly picks stay under "ALSO RUNNING" so nothing
that is currently live is hidden.

Progress is unchanged: `rotationSlots()` still locks the three picks to the
day, and the claim ledger (`challenge-rotation:<id>:<stamp>`) still pays each
pick once per period, so a replay cannot pay twice.
