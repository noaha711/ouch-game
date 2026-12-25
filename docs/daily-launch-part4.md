# OUCH! DAILY LAUNCH — PART 4

Working notes for the four interface and environment items, and the audit. All of
it stays inside the existing system: same spinner, same reward logic, same daily
cooldown, same character control, same save keys.

## 4.1 Second spin

The paid second shot already existed in `src/dailyLaunch.js` and
`src/menu.js` (confirmation sheet, entitlement, roll-back). This pass is the
presentation and one bug fix.

> **Updated (part 5).** The day is now three attempts: one free, then 500, then
> 1,000 Ouch Bucks, and no fourth. The save keeps `paidBought` and `paidTaken`,
> both scoped to the day's window. The offer card and the popup read the next
> attempt from `dailyLaunch.offer()`. This also fixed the reason the 500 offer
> went missing: `paidUsed` from an earlier day was never cleared, so the card
> read **SECOND SPIN USED TODAY** on every day after the first.

* The offer is now a lit gold card under the LAUNCH button rather than a grey
  bar (`src/menu.js` markup, `.launch-extra*` in `style.css`):
  - badge, headline **TRY ANOTHER SPIN!**, price pill with the Ouch Bucks note
    artwork and **500 OUCH BUCKS**, one line of reason, and
    **YOUR BALANCE: n OUCH BUCKS** read live from the wallet.
  - the card states change with the day: `TRY ANOTHER SPIN!` → `SECOND SPIN
    READY` → `SECOND SPIN USED TODAY`, and it is disabled unless it can be bought.
* The confirmation sheet is unchanged in behaviour: cost, balance, what is left
  after, CANCEL, CONFIRM, and, when the balance is short, **NOT ENOUGH OUCH
  BUCKS**, how short the player is, and **GET OUCH BUCKS** opening the store.
* Money moves only after CONFIRM, entitlement first, then the charge; a failed
  charge releases the entitlement. One purchase per spent window: a second tap,
  a reload or a second tab is refused by `dailyLaunch.buyPaid()`.

Bug fixed: the daily launch screen never repainted its wallet chip, so the
header showed **0** over a real balance. `show()` in `src/menu.js` now calls
`paintWallet()` for `daily-launch` like every other screen that shows money.

## 4.2 Reward artwork

* The instructions card (`showIntroCard`, `src/dailyPrize.js`) built its prize
  ladder from a 9 px circle painted in each sector's colour. Those dots are
  gone. Each value now carries the green Ouch Bucks wad (`i.note
  .daily-home-note`) that the wallet, the store and the bundles use, under the
  line **EVERY PRIZE ON THE WHEEL IS OUCH BUCKS**.
* The prize card shows the same wad beside the amount, in em units, so it grows
  with the number (`i.note .daily-prize-money`).
* The miss and waiting cards lost their grey dot: it marked nothing that a
  colour can explain.

## 4.3 Environment

`buildDailyScene` in `src/dailyArena.js` now builds a big top instead of a grey
box. None of it has a collider, so no shot behaves differently.

* Canvas walls: painted panels with candy stripes and a seam line, a wainscot at
  the foot, three lit posters a side advertising 2,500 / 500 / 750 Ouch Bucks
  with the bill artwork, and a bulb over each.
* A crowd: two tiers of stands above the low walls, with 136 spectators in two
  instanced meshes (bodies and heads, colours from the game palette) and a neon
  rail at the front.
* Bunting: three ropes of flags across the lane and four strings of bulbs, each
  with its own wire, all instanced, all static.
* Overhead: a dark painted ceiling at 12.4 m with three lamp shades and bulbs,
  so the top of the frame has light and no void.
* The sign: the `OUCH! DAILY LAUNCH` banner moved to 9.95 m so it clears the top
  of the wheel, and its frame no longer fights with the plane for the same spot.
* The floor gained a runway of chevrons pointing at the wheel.
* Lighting: a warm ambient fill and two warm lamps over the lane, on top of the
  magenta and cyan washes and the spot that were already there.
* The venue gets its own night background and fog band (`0x0a0712`,
  `Fog(0x0d0918, 30, 86)`), set in `buildDailyScene`, safe because a level
  switch reloads the page.
* The how-to pill moved from the top centre — where it covered the wheel and the
  sign — to the top left, and fades out nine seconds into a visit.

## 4.4 Out-of-bounds

`dailyColliders()` in `src/dailyArena.js` returns the visible walls and, with a
`hide: true` flag that `buildDailyScene` skips, an invisible cage:

* the side walls carried from the painted 2.9 m up to 12.8 m, on the same line
  as the visible wall, so there is no dead strip behind it;
* a roof at 12.8 m over the whole room;
* a wall behind the sling, the one side with no visible wall;
* the far end carried above the backstop, and the backstop's own sides up to
  the roof.

The cage uses the same friction and low restitution as the visible walls, so a
rare contact slides instead of firing the body back. It sits outside every
normal arc and everything inside the lane is untouched, so steering and every
sector stay reachable.

`tmp/daily-bounds.mjs` throws a 0.34 m ball at 32 m/s (faster than a full pull)
in 238 directions from the sling and from mid-lane, 15 s each, and checks every
frame: nothing left the room. Closest approaches: side wall 0.27 m, behind the
sling 1.38 m, far wall 1.00 m, roof 0.05 m.

## 4.5 Audit

Checked by running, not by reading:

* `npm run build` passes.
* `npm test` (challenge rules, challenges, challenge arena, modes) passes.
* `test/daily-launch.mjs`, `test/daily-arena.mjs`, `test/daily-air.mjs`,
  `test/hints.mjs` pass.
* `tmp/daily-bounds.mjs` passes.
* In the browser at 368 x 587 and 812 x 375: the intro card with the new
  reward artwork, the offer card, the confirmation sheet, the short state with
  the store button, one charge of 1,200 → 700 from one confirm, a refused second
  tap, the used state, a real launch that paid 200 into 1,200 → 1,400, and the
  arena in both orientations.

Fixed on the way:

* the daily launch wallet chip showing 0 (see 4.1);
* the prize card's currency art colliding with the `.daily-prize-note` paragraph
  style, which squashed the card's status line — the art now has its own class;
* a `style.css` brace left unbalanced by the first edit, which stopped the whole
  stylesheet from loading;
* the bunting flags were edge-on to the player;
* the banner was hidden behind the wheel.

Not verified: a real iPhone or Android device, and the arena's frame rate on a
low-end phone. The added scenery is about forty draw calls and no new shadow
map, but that is an estimate, not a measurement.
