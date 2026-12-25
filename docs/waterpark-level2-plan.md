# SPLASHWORLD — Water Park Level 2 plan

Implementation notes for the lazy river and the two connected air vents, and how
they sit inside the existing water-park level rather than beside it.

The level already exists (`src/park.js`, `src/river.js`, `src/vents.js`), so this
document is both the audit that placed them and the record of what was built.

Guiding rule, from the brief: **the river and the lifts are part of Level 2, not
separate competing systems.** They register with the same level object the slides
and pools use, push the same ragdoll bodies through the same physics step, and
share the deck, collider list, prop list, FX clock and audio mix.

---

## 1. Level audit

### 1.1 What is on the ground already

| Zone | Bounds (x, z) | Notes |
| --- | --- | --- |
| Wave pool | 10 … 46, −17 … 13 | wave machine on the west edge |
| Splash lagoon | 54 … 72, −41 … −23 | centre of the park, wood play structure |
| Kids cove | 54 … 72, −41 … −23 → east side | shallow basin + slides |
| Float zone | 78 … 96, −36 … −24 | inflatables |
| Play / splash pad | 98 … 132, −15 … 3 | cannons, bucket, arch |
| Family pool | 108 … 132, −34 … −16 | |
| Deep end | 10 … 28, −44 … −28 | |
| Toilet bowl | −33 … −19, −23 … −9 | ride funnel |
| Food court | 84 … 114, 6 … 24 | ten kiosks |
| Launcher plaza | −22 … 0, −14 … 14 | the slingshot |
| Slide yard | 30 … 120, 26 … 52 | six towers, tallest roof at y ≈ 17.2 |
| Beach club / picnic lawn | 93 … 127, 15 … 37 and west of the wave pool | quiet corners |

Ground: `PARK_GROUND` = x −40 … 136, z −62 … 62. Everything sits on a paving
grid cut around the basins.

### 1.2 Where the river can go

A river that touches every zone would have to cross the wave pool, the lagoon or
the food court. It does not: it **rings the splash lagoon**, which is what lets it
pass the most attractions without crossing a single basin.

Route: a closed oval with two wiggly legs and elliptical turns —

* west leg at x ≈ 49.9, east leg at x ≈ 75.0
* north run at z ≈ 3.0, south run at z ≈ −41.0
* turns reach 7.2 m past those lines, so the channel bulges out at the corners

Measured: **151.2 m** of channel, 169 centreline samples, sharpest turn 10.6°
per sample (radius ≈ 4.9 m — a gentle bend, not a corner).

Clearances to the nearest edge of the other water (channel half-width 1.7 m +
0.32 m wall already subtracted):

| Pool | Clearance |
| --- | --- |
| float zone | 0.72 m |
| kids cove | 0.97 m |
| wave pool | 1.30 m |
| food court kiosks | 5.76 m |

No sample falls outside the park ground.

### 1.3 Where the air lifts go

The lifts need open deck, far apart, and a clear line between them.

| Station | Position | Nearest solid obstacle | Why here |
| --- | --- | --- | --- |
| Vent A | −16, 40 | 18.4 m | west lawn, north of the wave pool, on the main promenade |
| Vent B | 127, 45 | 7.1 m | north-east corner behind the slide towers |

Separation: **143 m** straight line, 173 m of duct. The straight line between them
passes over a maximum static height of **10.4 m** (slide-yard structure), so the
duct runs at **15.4 m** — 5 m of air over every roof in the park.

Both mouths face across the park, so whichever end fires a body, it lands in the
middle of the park rather than out over the hedge.

---

## 2. Lazy river — how it is built

### 2.1 Config (`src/river.js`)

```js
RIVER = {
  width: 3.4, surface: -0.28, floor: -1.45,   // a body floats, does not drag
  coping: 0.24, wall: 0.32,                   // tiled wall + a ledge to sit on
  speed: 1.75,                                // m/s, the current; the one knob
  sample: 0.9,                                // centreline resolution
  legs: { … },                                // the oval's shape parameters
  boosts: [3 entries], spouts: [3], exits: [3], bridges: [4],
}
```

Shape is data, not geometry: `loopPoints()` walks the two legs and four turns,
`riverPath()` samples it into `{pts, tans, s, length}`.

### 2.2 The current

`riverCurrent(x, z, now)` returns `{speed, dirX, dirZ}` for the nearest point on
the path, direction taken from the tangent at that sample, plus the local boost
if the player is inside one of the three accelerations. Because the direction is
the path tangent, the current follows the curves exactly — a body is never
pushed into a wall by a straight-line approximation.

The player is pushed by the same function the visuals use (`level.current()` per
frame, `level.playerWater()` while wet), with a lerped channel blend
`1 - exp(-dt * 14)` so entering the water is a shove, not a teleport, and limbs
keep their own momentum.

### 2.3 Water, walls and the deck

* The channel is a `POOLS` entry with `channel: true`, so splashes, buoyancy and
  `poolAt()` treat it as water with no code changes.
* Ground slabs and paving tiles are **cut by the channel footprint**
  (`riverSpansInBand`, `riverSpansInColumn`), not by a bounding rectangle: the
  deck only loses the strip the water actually runs through.
* Water, bed, wall and coping are ribbon meshes along the path (one mesh each),
  with a paving collar that meets the coping so no seam shows.
* Four bridges, three exit steps, boulders, planters, "LAZY RIVER / RIVER ENTRY /
  RIVER EXIT" signs, three pulsing water spouts.

### 2.4 Floats and visitors

9 rings, 3 rafts, 3 toys, 6 floating visitors — all ordinary props with
`riverFloat: true`. `level.current()` carries them at `dt * 9` blend; the player
bumps them (the contact shoves them off their spot and bounces the body), and
they are heavy enough not to be pushed through walls.

---

## 3. Air lifts — how the transport works

### 3.1 Config (`src/vents.js`)

```js
VENT_CONFIG = {
  shaft: 2.35, wall: 0.34, top: 11.0,   // the stack the duct passes through
  duct: 15.4, tube: 1.55,               // the run over the park
  speed: 26,                            // m/s through the duct — tunable
  suckRange: 4.8, suckLat: 2.35, suckTime: 0.8,
  mouthY: 2.2, mouthW: 3.5, mouthH: 3.7,
  exit: { out: 9.5, up: 10.6, spin: 6.5 },   // the launch — tunable
  cooldown: 1.8,
}
```

### 3.2 The duct

A Catmull-Rom curve through control points: in through a mouth, up the back of
its stack, out of the shoulder at 11 m, across at 15.4 m, down the far stack and
out of the far mouth. `ventPath()` samples it every 0.45 m and caches arc length,
so `ventSample(distance)` gives position + tangent in one binary search.

### 3.3 The ride

`createVentRide()` is a small state machine, called once a frame from
`level.ventRide()` (the same call site as `ride()` and `bowlRide()`):

1. **idle** — a body with its pelvis inside the mouth's cone (`suckRange` out,
   `suckLat` across, ±2 m vertically) is taken.
2. **suck** — 0.8 s of suction: every dynamic body gets a velocity toward a point
   inside the throat. Nothing is moved directly.
3. **tunnel** — the body is carried: each part gets `tangent * speed` plus a
   spring toward the centreline, tumbling. Per-frame movement ≈ 0.43 m; the
   longest single-frame move measured over a whole trip is **0.29 m**.
4. **launch** — all parts get `out * 9.5` along the mouth direction plus
   `up * 10.6` with a small spread and spin, then it is ordinary physics again.

The trip takes ≈ 6.9 s over 173 m. Speed and exit impulse are one number each;
halving the speed measured 13.5 s, and setting `exit.up` to 4.5 measured 4.5 m/s.

### 3.4 What is solid, what is not

* The housings are colliders in the level's existing statics list (apron, two
  sides, back, two jambs, header) — you can hit them, bounce off them and land
  on the apron. The mouth is a real hole between the jambs.
* The duct is **not** collidable: the body inside it is carried by velocity, and
  a solid 175 m tube at 15 m would only add solver work and bug potential.
* The pylon masts are visual only (0.2 m radius, 15 m above the deck).

---

## 4. Ragdoll, collisions, momentum, and what must not break

| Requirement | How it is met | Checked by |
| --- | --- | --- |
| Works with the ragdoll | every part is steered by `setLinvel`/`setAngvel`, never posed or parented | `test/lazy-river.mjs`, `test/air-vents.mjs` |
| Works with collision detection | river walls/banks are cuboids in the existing static body; vents use the same statics path | `test/air-vents.mjs` (housing solid, mouth open), `test/park-attractions.mjs` |
| Preserves momentum | the current *adds* to existing velocity; the duct carries the arc-length speed and hands it back as a real impulse | vent test measures launch velocity |
| Does not break the slingshot | no change to `launcher.js`, `aim.js` or the shot pipeline | full suite passes, including launch tests |
| Does not interfere with slides or pools | river clearance ≥ 0.72 m from every basin; `channel` flag keeps `poolAt()` honest; vent mouths 7 m+ from anything solid | `test/lazy-river.mjs` clearance assert, vent placement asserts |
| Uses existing systems | `POOLS` channel entry, `current()`, `playerWater()`, prop shove, `tickFx`, `audio.whoosh/launch`, camera shake, HUD notices, points | tests + code review |
| No teleporting | every transition is velocity-driven; a trip never moves a body more than one frame's worth at 26 m/s | both new tests |

---

## 5. Performance budget (iPhone target)

The park is already a large scene; these two features were built to be a small
addition to it, and to get cheaper on a phone through the existing
`deviceProfile()` (`opts.mobile` passed into `createParkLevel`).

Measured on this machine, production build, park level, phone-sized viewport
(mobile profile active):

| Metric | Value |
| --- | --- |
| park build (level + colliders) | 233–275 ms |
| static colliders in the world | 1 924 |
| colliders added by the vents | 12 |
| air-lift meshes | 29 |
| air-lift triangles | ≈ 20 100 |
| whole-scene draw calls | ≈ 1 400 |
| whole-scene triangles | ≈ 943 000 |

The same feature on the desktop profile costs ≈ 84 meshes (ribs every 3.4 m
instead of 7.5 m, bands every 4th instead of 8th, 6 fan blades instead of 4,
three air rings instead of one, braced pylons, catwalk, ladder and plant hut).
**Phones get the same stations at about a third of the draw calls.**

Other choices that keep it cheap:

* river water/bed/wall/coping are four ribbon meshes, not per-segment meshes
* the river adds no dynamic bodies; floats are existing props
* the duct is one `TubeGeometry`; ribs/bands are shared geometry + shared material
* fans, rings and the burst animate from the existing `tickFx` clock — no new
  per-frame allocation
* the ride does one nearest-sample search per frame (binary search over cached
  arc length), never a per-body curve query

---

## 6. Tuning knobs

| What | Where | Now |
| --- | --- | --- |
| river current speed | `RIVER.speed` | 1.75 m/s |
| river boosts | `RIVER.boosts` | 3 sections |
| river path shape | `RIVER.legs` | oval, 151 m |
| duct speed | `VENT_CONFIG.speed` | 26 m/s |
| launch impulse | `VENT_CONFIG.exit.up` / `.out` | 10.6 / 9.5 m/s |
| suction reach | `VENT_CONFIG.suckRange` | 4.8 m |
| station positions | `VENTS[].x/z`, `.dir` | see §1.3 |

---

## 7. Verification checklist

* `node test/lazy-river.mjs` — shape, current direction, carried round the
  bends, no teleport, floats carried, exits on the water side, clearance
* `node test/air-vents.mjs` — placement, duct sampling, solid housing with an
  open mouth, ride both ways, launch velocity, configurable speed and impulse,
  one trip per entry
* `node test/park-attractions.mjs` — every other attraction still works
* full `test/*.mjs` suite and `npm run build`
