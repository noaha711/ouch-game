# PART 5 — the Legendary shelf

The permanent challenge lists on each map are now a bigger collection, and a
launch can be judged on its own flight, not only on twelve accumulated totals.

## What a launch records now

`endTurn` sends the usual summary to `missions.recordLaunch`, plus numbers that
are sampled once a frame while a launch is live (`trackFlight` in `src/main.js`,
no allocation, only while `game.state === 'live'`):

| metric | meaning |
| --- | --- |
| `topSpeed` | fastest pelvis speed of the launch (m/s) |
| `height` | highest pelvis point (m) |
| `airTime` | seconds above 1.4 m |
| `spins` | full turns of the torso, summed whichever way it turns |
| `uniqueProps` | different props touched |
| `wreckRun` | props destroyed in this launch |
| `mix` | different kinds of thing touched (props, vehicles, billboards, bystanders, helicopter, pools, slides, vents, bucket, bowl, river, pads) |
| `chainKinds` | how often the kind being hit changed |
| `seqSky` | 1 when a bystander went down, then the helicopter, in one launch |
| `vehRun`, `boardRun`, `heliRun`, `npcRun` | vehicles, billboards, helicopter, bystanders in this launch |
| `poolRun`, `slideRun`, `ventRun`, `bucketRun`, `bowlRun`, `riverRun`, `padRun` | the park's own events in this launch |
| `power` | shot power as a percentage |

`noteMission` now also counts into `game.notes` and appends the event to
`game.seq`, which is what `mix`, `chainKinds` and `seqSky` read. A prop hit
appends `'prop'` or `'vehicle'`.

## The collection

- Urban Jungle: 36 legends (20 existing, 16 new).
- Splash World: 27 legends (15 existing, 12 new).

Both lists are sorted by difficulty rank (stable), so the shelf opens on a
common and closes on a legendary no matter when a challenge was added.

New street goals ask for one launch that did something specific: a top speed, a
height, a hang time, a tumble, a mix of kinds, a sequence of kinds, a bystander
and then the helicopter, a convoy, five billboards, a wrecking run. The park's
ask for pools, the bucket, slides, river rides, the bowl, vents, and the same
measured flight goals at the park's own scale.

## Rewards

Each new challenge has its own entry in `SPECIAL_REWARDS`, inside the same
bands as its neighbours (common 1000–2000, rare 2500–4000, epic 4500–6000,
legendary 7500–10000), and no two challenges on a map pay the same. Street
list totals 166,700, park list 111,750.

## Progress

Metric names and the save layout are unchanged: `ouch.missions.v1`,
`legends.progress` / `legends.done` on the street, `levels.<id>.legends` on the
other maps, claims under `legend:<id>` and `legend:<level>:<id>`. Existing
progress and claims load as they are; nothing is reset or re-paid.

## The shelf's presentation

`renderLegends` fills a new `#legend-hero` strip: the map's name, done/total, a
progress bar, how many of the list are legendary, and ouch bucks earned against
the shelf's total. Legendary cards get `.diff-legendary`, a dark gold card with
a gold name and a gold bar; a completed one turns green-gold.

## Measured in a real browser

Two street launches on the dev server, read back from `ouch.missions.v1` and
`window.__ouch.game.flight`:

- full pull: `topSpeed` 23.95 m/s, `height` 21.63 m, `airTime` 4.58 s,
  `spins` 4.39, score 10,573 — HIGH RISE and HANG TIME completed (5,500 paid).
- flat, hard pull: `topSpeed` 29.86 m/s — SPEED DEMON completed.

Goals were set from these numbers, with headroom for a better shot and the
46 m/s air-control cap.

Not yet observed in a real launch: `mix`, `uniqueProps`, `chainKinds`,
`seqSky` and the park event metrics. Synthetic pointer input in the preview
browser did not break a prop, so those paths are covered by `test/missions.mjs`
only.
