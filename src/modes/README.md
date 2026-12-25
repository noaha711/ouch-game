# CHALLENGE ARENA — how a mini-game is put together

This folder is the whole scoring surface of the challenge collection. Each file
is one mini-game; `registry.js` is the only thing that knows they exist.

The point of the design: **a new game is a new file plus a data entry, not a
change to the engine.** `main.js` never asks "which mode is this?" — it asks the
run for its hooks. `challenges.js` never scores anything — it only declares a
layout. That is what keeps adding the ten games on the roadmap from turning into
another rebuild.

## The four layers

```
challenges.js      one def per game: mode id, level, medals, layout, markers
      │
      ▼
modes/<game>.js    the rules: state, event payouts, throw end, HUD and card copy,
      │            plus optional world hooks (per-frame checks, bump, splash…)
      ▼
challengeRules.js  one run: owns the score, the medal bar, the "is it over"
      │            logic, and hands the mode a small context
      ▼
main.js            the world: physics, sling, HUD, results card. Calls the
                   hooks, never the mode by name.
```

Pure data (no code) drives the arena:

| field | meaning |
| --- | --- |
| `layout` | props to spawn: `pins`, `barrels`, `bumpers`, `hunt`, `park-boards`, `ring` |
| `markers` | non-solid furniture: `ring` (fly through), `buoy` (touch at the surface), `pad` (land on) |
| `zone` | one painted bonus circle that pays as a `pad` |
| `medals` | `{ bronze, silver, gold }` in the game's own points |
| `frames`, `launches`, `time` | run shape |
| `goal` | the line on the card, `{goal}` substituted |

## The mode contract

A descriptor passed to `registerMode()`:

| key | required | what it does |
| --- | --- | --- |
| `id` | yes | lower-case dashed id, matches `def.mode` |
| `label` | yes | one word for the hub card (`BOWLING`, `BUOYS`) |
| `catalog` | no | `{ one, many, detail }` — the launch noun and the card's detail line |
| `state(def)` | yes | the mode's own fields, merged into `run.state` |
| `event(ctx, kind, data)` | yes | price one world event; returns `{ text }` for a floater or `null` |
| `throwEnd(ctx, info)` | yes | bank the throw; return `{ closed, runOver, text }` |
| `progress(ctx)` | yes | the big number in the strip |
| `extra(ctx)` | yes | the small line under the bar |
| `lines(ctx)` | yes | the two lines on the medal card |
| `world` | no | engine hooks, see below |

`ctx` is `{ st, def, add(points), note(text) }`. Nothing else. A mode cannot
reach the renderer, the physics world or the DOM, which is why every rule is
testable in Node (`test/challenge-rules.mjs`, `test/modes.mjs`).

### World hooks (optional)

| hook | when | receives |
| --- | --- | --- |
| `frame` | every frame while a throw is live | `{ c, rules, helpers, p, t }` |
| `countsPins` | a flag, not a function | tells main to rack the pins each ball |
| `afterThrow` | a throw just ended | `{ c, end, pins, helpers }` |
| `bump` | the body touched a prop tagged `bumper` | `{ prop, t, helpers }` |
| `waterEntry` | the body hit water | `{ at, fall }` |
| `npc` | a bystander was taken out | `{ helpers }` |
| `bounce` | a heavy landing | `{ closing, t }` |

`helpers` is deliberately small: `countKnocked()`, `knockedOut(prop)`,
`resetPins()`, `floater(text, x, y, z)`, `refresh()` (redraw the strip),
`pelvis()`, `launchOrigin()`. Anything else a mode needs is a new helper, added
in one place.

### Events a mode can be sent

`detonate`, `destroy`, `bump`, `target`, `checkpoint`, `ring`, `pad`, `bounce`,
`distance`. The last four plus `destroy` have standard prices in
`points.js → commonEvent`, so a new mode gets landing zones, bounces, distance
and wreckage for free by calling `commonEvent(ctx, kind, data)` first.

## Adding a game

1. **Write `src/modes/your-game.js`** — `registerMode({ id, label, state,
   event, throwEnd, progress, extra, lines, world? })`. Copy the closest shipped
   mode; `hunt.js` is the smallest with a world hook, `air.js` shows markers.
2. **Import it in `src/modes/index.js`** — one line.
3. **Add a def in `challenges.js`** — `mode: 'your-game'`, a `layout` or
   `markers`, three medal thresholds, `time`, `launches`, and a `goal` line.
4. **Price it** — bronze at roughly 55–65 % of a good run, gold where a clean
   run lands. `node test/challenges.mjs` checks the ladder is ordered.
5. **Test it** — add the id to the lists in `test/modes.mjs` if it is shipped;
   the contract test proves the surface is complete before a browser is opened.

Nothing in `main.js`, `menu.js` or `challengeArena.js` changes. The hub card,
the strip, the medal ladder, missions, rotations, achievements and the result
card all read from the def and the run.

## The ten planned games, and what each actually needs

Feasibility is stated honestly: six of the ten run on what exists today, four
need one small engine capability first. The capability is always a hook, never a
rewrite.

| # | Game | Mode | Reuses | Needs | Effort |
| --- | --- | --- | --- | --- | --- |
| 1 | **Mime Mayhem** | `mime` | `bump`/`bumpers` as throwables, `ring` markers, `pad` | NPC bodies must be grabbable: expose `ragdoll.hold` for a rig and let a held rig be launched. New hooks: `world.grab`, `world.release` | Engine, then small |
| 2 | **Hot and Cold** | `hunt` (new def) | Hunt panels, hidden panels, `floater` | A `world.hint` hook that reads the nearest unhit panel's distance and writes the strip line ("WARMER", "FREEZING") | Small — data + one hook |
| 3 | **Domino Effect** | `domino` | `barrels`-style layout, ordered `checkpoint` pricing | Ordered prop knock detection: a `frame` hook that watches a `def.sequence` of prop ids. No engine change | Small |
| 4 | **Human Wrecking Ball** | `blast` (new def) | Barrels, breakables, `destroy` payout, chain maths | A `layout: { type: 'tower' }` of stacked breakable crates; the breaker system already exists | Small–medium |
| 5 | **Poolside Bowling** | `poolpin` | All of `pin.js` | Pins that float: a buoyancy scalar on the prop spec (`float: 0.6`) applied per frame in the arena builder. Scoring is `pin.js` verbatim | Small |
| 6 | **Window Breaker** | `air` (new def) | `ring` markers, distance, bounces | A `pane` marker kind: same sweep as `ring`, pays and shatters (a debris burst, no collider) | Small |
| 7 | **Long Distance Launch** | `range` | `distance` event, air steering | Nothing new. `event('distance')` already pays; medals in metres | Trivial |
| 8 | **Perfect Landing** | `range` (new def) | `pad` marker, bullseye radius | Nothing new — reuse the splash-bullseye measurement against a pad | Trivial |
| 9 | **Don't Touch the Ground** | `noground` | `bounce`, `ring` | A `groundTouch` hook (the collision router already reports the ground) that ends the run or docks points | Small |
| 10 | **Obstacle Course** | `course` | `ring` markers, ordered checkpoints, timer | Nothing new. Rings in sequence, time bonus on the last one | Trivial |

Order to build them in, if the goal is variety per unit of work:
`range` → `course` → `poolpin` → `mime` → `domino` → `noground`. The first three
are data plus a hundred lines; `mime` is the one that touches the ragdoll.

## Rules of the road

- **Scoring is points.** Never a raw seconds or metres number, so one medal
  ladder and one progress bar work for every game.
- **The arena is data.** If a new game needs a shape, add a `LAYOUTS` entry in
  `challenges.js`; do not build props inside `main.js`.
- **Markers are free.** They are distance checks, no colliders: a course of ten
  rings costs nothing in physics.
- **Do not touch the sling, the ragdoll, the combo system or the prices.** The
  challenge layer is a reader of those systems, not a modifier.
- **Calibrate against a simulation, not a feeling.** Each shipped mode's medals
  were set from the maximum a scripted clean run reached; a new game should get
  the same treatment before its numbers go in.
