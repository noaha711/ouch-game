# PART 7 — the currency, redrawn

Ouch Bucks were a cartoon wad of green paper: a stack edge and a rubber band,
the number printed in the corner. They are now printed notes.

## What the money is

One drawing, eight denominations, in `src/banknotes.js`:

| value | colour |
| --- | --- |
| 1 | young green |
| 5 | teal |
| 10 | amber |
| 20 | salmon |
| 50 | violet |
| 100 | OUCH green |
| 500 | gold |
| 1000 | steel blue |

Each note is an SVG built from one template, following the parts of a real
banknote:

- three frame lines — a heavy one, a hairline, and a dashed "microtext" band;
- a corner ornament struck in all four corners;
- an engraved security tint (two families of fine waves) and a rosette of
  ellipses behind the printing;
- a portrait window with a hatched ring and OUCH's own bust: a crash-test head
  with a bandage across the brow and a plaster on the cheek. It is fictitious
  and drawn from scratch — no real portrait, seal or country identifier;
- the amount printed large on a printed panel, with its written word under it;
- **OUCH BUCKS** across the top, OUCH under the portrait, a serial number and a
  small **OB** seal.

## Three renderings, one drawing

`noteSvg(note, mode)`:

- `full` — the whole note. Cards, prize ladders, sheets.
- `chip` — paper, frame, rosette and the amount, without the portrait or the
  fine print. Used at 18–24 px, where a bust beside a number turns to mud.
- `plain` — paper, tint and frame only. Used for the bills behind the front one
  in a fan, so a stack of three does not print three serial numbers.

## Where it shows

`noteMark(amount)` prints the biggest bill the amount is worth, `noteFan(amount,
n)` prints a fan (biggest on top, fully printed, the others showing their
edges). Both replace the old `<i class="note">` box, so the wallet chip, the
store bundles, the bundle rows, mission and legendary rewards, the daily sweep,
the daily prize card, the prize ladder, the launch wheel chips, the character
and gallery prices, the purchase sheets and the in-game award banner all use the
same art.

Plain `i.note` placeholders that the markup carries are printed by
`decorateNotes()`, which reads the figure in the same row so a price shows its
own bill. `paintWallet()` prints the wallet chip's bill from the balance.

No balance, price, package or reward value was changed. The palette only
decided which note art an amount shows; `topNote`, `fanNotes` and the economy
tables are untouched apart from the two added denominations (500 and 1000).

## Checked

Built and looked at on the dev server at phone width: title wallet chip, store
(with the bundle fan), daily challenges, legendary shelf, character screen,
daily launch, and the daily prize ladder. A separate sheet rendered all
denominations at 250 px, 56 px and 20 px to judge the art at interface sizes.

Not checked: a real phone, and the 40 px sheet fan in a live purchase flow (the
sheet itself was checked in earlier phases with the old art).
