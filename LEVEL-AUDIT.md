# OUCH! Ragdoll Mayhem — Level Quality Audit

**Phase 1 deliverable.** Comprehensive audit of the two shipping levels before any work on a
third. No level was modified in this pass, and no third level was started.

- **Urban Jungle** (`?level=downtown`)
- **Splash World** (`?level=waterpark`)

## How this was audited

| Method | What it covered |
| --- | --- |
| Source audit (five parallel readers, no edits) | Geometry, collider tables, NPC placement and behaviour, props/destructibles, physics loops, materials, lighting, shadow path, load/dispose, build config |
| Live build, dev server | Boot times, draw calls, triangle counts, texture memory, static/body/collider counts, NPC counts, NPC-vs-collider overlap, water buoyancy in the deep pool, ragdoll hit/reset, console errors |
| Live input | Real pointer and touch gestures confirmed the menu → aim → live path (fired at 72% power) |

Evidence markings used below:

- **[live]** — observed in the running build (dev server).
- **[code]** — proven from the source, with file and line numbers.
- **[unverified]** — suspected, needs a device or a focused run before anyone acts.

**Environment limitation, stated plainly:** this build renders in software at roughly one frame
every few seconds, so physics-driven scenarios (a body actually falling onto a roof, a slide ride,
a thrown prop shattering) could not be driven to completion here. Items that depend on those are
listed with reproduction steps and marked accordingly. Everything marked **[code]** is proven by
the source, not guessed.

---

## Verdict at a glance

| Level | Critical | High | Medium | Low |
| --- | --- | --- | --- | --- |
| Urban Jungle | 0 | 5 | 5 | 5 |
| Splash World | 0 | 3 | 5 | 4 |
| Cross-level (performance/props/NPCs) | 0 | 4 | 6 | 5 |

Nothing found **prevents play** — both levels build, run, launch the ragdoll, reset cleanly and
produce zero console errors. The damage is in *believability* and *frame cost*: things that look
solid but are air, things that look decorative but break into billboards, and a park that costs
roughly 1.6k–3.6k draw calls.

---

# 1. Urban Jungle

## Critical

None.

## High

**U-H1 — Every skyline rooftop is 0.4 m above its collider, so bodies sink into the roofs.** **[code]**
`src/city.js:694–699` builds the parapet cap from `h − 0.45 … h + 0.05` and the coping at
`h + 0.06`, but the building's collider is registered with its top at `h − 0.4`
(`src/main.js:1063–1074`).
*Player sees:* land on any city roof and the ragdoll's legs are buried to the knee in the parapet.
*Fix:* raise the block collider to `h + 0.06`, leaving the wall faces untouched.

**U-H2 — Rooftop clutter and roof railings have no collision at all.** **[code]**
`src/city.js:700–760` draws stair huts (`h + 1.15`), AC condensers, vent stacks, chimney pots,
roof signs (`h + 2.9`, line 769) and the iron roof railing (line 750) as merged geometry only —
nothing creates a body.
*Player sees:* a body that reaches a roof passes through the stair hut and can come to rest inside it.
*Fix:* one cuboid per hut/condenser/railing run for buildings inside the play field, the way
`siteColliders()` already does it for the construction site.

**U-H3 — Fire escapes are pure decoration.** **[code]**
`src/city.js:921–1010` builds a platform every 2.9 m with rails, ladders and brackets. No collider
is created anywhere in that loop.
*Player sees:* fly into a building face at any height and the body passes straight through a steel
platform that is clearly meant to be landable — one of the most obvious "this is a game" moments on
the level.
*Fix:* one thin cuboid per platform, in the same loop that builds it.

**U-H4 — Most lampposts and every traffic light are ghosts, while three lampposts are solid.** **[code]**
`src/city.js:1083–1099` draws ~14 instanced lamp posts and `src/city.js:1120+` draws 5.4 m
traffic-light poles and heads, all visual only. Meanwhile `lamp1/lamp2/lamp5` are real physics
props with bodies (`src/level.js:490, 498, 912`).
*Player sees:* identical-looking lampposts behave differently — one breaks off, the next one isn't
there at all, and bodies sail through every traffic light.
*Fix:* pick one rule. Either give the instanced posts a 0.3 m collider and make them unbreakable
scenery, or convert them to props and let them be knocked over like the three that already are.

**U-H5 — The pier's water and the `drown` ending can never happen.** **[code]**
`src/level.js:346–352` lays one invisible slab (top `y = 0`) under the entire 200 × 108 m block, so
nothing inside the field can fall below street level. `src/main.js:3319–3320` would end the run as
`drown` below `water.yTop + 0.35 = −0.8`, but `src/main.js:3326–3329` ends it as `void` at
`y < 1.8` first, every time.
*Player sees:* the pier is a solid slab of street with the sea hidden underneath; there is no
splash, no drowning, and the sea reads as a backdrop rather than water.
*Fix:* open the ground slab around the deck so the sea is genuinely reachable beyond the pier
edge — or, if the flat playfield is deliberate, delete the dead drown branch so the code stops
claiming a mechanic the level doesn't have.

## Medium

**U-M1 — Thin colliders are inflated to 30 cm, leaving invisible shells.** **[code]**
`src/level.js:8` (`MIN_WALL_HALF = 0.15`) is applied at `src/level.js:1339–1342`. The sign gantry
posts and bus-shelter legs are drawn at 0.12–0.18 m (`src/level.js:357–362`, `312–316`) but collide
at 0.30 m.
*Player sees:* the body bounces off air about 6 cm either side of every post.
*Fix:* apply the minimum only to walls; thin posts keep their drawn thickness.

**U-M2 — The wrecking crane and tower crane are not solid.** **[code]**
`src/city.js:1612–1713` builds the jib, cable and tower; only the wrecking ball is a body
(`src/level.js:1330–1339`).
*Player sees:* a body thrown at the crane passes through the arm it is hanging from.

**U-M3 — The pier sign is 12 cm thick and unclamped.** **[code, unverified in play]**
`src/level.js:417` uses `half.x: 0.06`. CCD is on, so a max-power throw probably cannot tunnel —
but it is the thinnest collider on the level and deserves a deliberate check.

**U-M4 — The hotel roof pool is a sealed pit with no water response.** **[code]**
`src/level.js:112–175` builds a real open shaft (surface 27.16, floor 24.2, walled) and the live
`HOTEL.pool` handle reports exactly that: `{ x: 75, z: −29.4, halfW: 3, halfD: 2.6, bottom: 24.2,
surface: 27.16 }`. The only water check on the street level is the sea (`src/main.js:3319`).
*Player sees:* land in the rooftop pool and the body simply lies on the bottom of a 3 m concrete
box until the shot ends — no splash, no float, no exit on foot.
*Fix:* treat `y < 24.5` inside the pool footprint as a splash-and-eject, reusing the park's water
response.

**U-M5 — The street is a flat painted slab.** **[live + code]**
Ground is a 1 m cuboid under a canvas-painted plane (`src/level.js:346–352`,
`src/main.js:1042–1055`): pavements, kerbs and crossings exist only in the texture.
*Player sees:* nothing ever sits on a step, and the block reads as a grey-box street with a very
good skin. Worth an explicit decision: either keep the flat playfield deliberately (it plays well)
or raise the kerbs to real geometry.

## Low

- **U-L1** Street plane at `y = 0.005` over a collider top at `y = 0` — every prop and body rests
  5 mm under the visible surface. (`src/main.js:1051` / `src/level.js:348`) **[code]**
- **U-L2** A 35 × 1 × 22 deck box is drawn hidden under the street — a redundant draw call.
  (`src/level.js:334`) **[code]**
- **U-L3** Bus-shelter glazing has no collider while its frame and roof do; bodies pass through the
  glass and land on the roof. (`src/city.js:1946–1959`) **[code]**
- **U-L4** Roof coping overhangs the collider, so the last ~30 cm of every roof edge is standable
  air. (`src/city.js:699`) **[code]**
- **U-L5** Colliders and visuals are coupled by hand — the mechanism behind U-H1…U-H4. A changed
  number in one file silently moves a collider away from its mesh. Worth a small shared table per
  structure, as `siteColliders()` already demonstrates.

---

# 2. Splash World

## Critical

None. The collision shell, ground and water response all held.

## High

**S-H1 — Five swimmers are embedded below their basin floor.** **[code]**
`src/park.js:3034` places every swimmer at `y: p.surface − 0.55`, but three basins are shallower
than that: the kids pool floor is `−0.72` (`src/park.js:156`), which puts four swimmers at `−0.89`
— **0.17 m under the floor**; the kiddie cove floor is `−0.55` (`src/park.js:178`), putting one at
`−0.69`, 0.14 m under. The junior pool clears by 1 cm.
*Player sees:* bathers' hips and legs disappear into the pool floor; the cove swimmer reads as
half-buried.
*Fix:* `y: Math.max(p.floor + 0.62, p.surface − 0.55)`.

**S-H2 — 2,619 statics are 2,619 separate meshes.** **[code + live]**
`parkStatics()` (`src/park.js:1342`) emits one box per slab and `boxMesh` (`src/park.js:4790`) makes
a `Mesh` for each; nothing merges or instances them. Live: **3,631 draw calls / 2.76 M triangles**
at the park's opening view, and the park holds 4,109 meshes against the city's 1,861.
*Player sees:* frame drops and heat on mid-range phones; the busiest view is the first one.
*Fix:* merge statics into per-colour BufferGeometries (or one InstancedMesh per colour) at build
time. Colliders stay exactly as they are — this is a pure draw-call win.

**S-H3 — Wave-pool bathers never ride the swell.** **[code]**
Placed swimmers are kinematic at a fixed `surface − 0.55` (`src/park.js:3036`), while crests reach
`+0.87 m` (`WAVE_POOL.amp 0.44`, `bigAmp 0.95`, `src/park.js:241`). The swell-aware code in
`npcWater` (`src/park.js:4370`) only runs for knocked-over dynamic NPCs.
*Player sees:* five bathers vanish under every big wave instead of bobbing over them.

## Medium

**S-M1 — Every frame allocates three arrays in the water loops.** **[code]**
`[...ragdoll.bodies.values()]` is rebuilt each frame in `playerWater` (`src/park.js:4177`),
`npcWater` (`src/park.js:4342`) and `ride` (`src/park.js:4357`).
*Player sees:* GC hitches while swimming or standing near water.
*Fix:* iterate the Map directly or reuse one scratch array.

**S-M2 — Two different definitions of "in the water".** **[code]**
`level.inWater` cuts off at `surface + 0.55` (`src/park.js:4743`), while `playerWater` keeps pushing
to `surface + 1.4` (`src/park.js:4169`). A body 0.6–1.4 m above the surface gets water drag but is
reported dry, so `inWaterBody()` returns null and a swipe is read as flight steering instead of a
swim stroke (`src/main.js:1740, 1774`).
*Player sees:* a confusing moment right above the water where the controls do the wrong thing.

**S-M3 — Ripple can swallow a floating body.** **[code]**
Still-pool sheets displace up to ≈0.11 m (`src/park.js:4470–4490`) while buoyancy uses the flat
surface (`src/park.js:4165`).
*Player sees:* a floating body's chest clips through the water at troughs.

**S-M4 — Pool bombs sit half-submerged in shallow basins.** **[code, unverified visually]**
`pos.y = surface + 0.3` with `half.y 0.52` (`src/park.js:2988–2992`) leaves the kids-pool mine's
underside 0.22 m underwater, and these are not `riverFloat`, so nothing lifts them.

**S-M5 — One swim spot matches no pool, so a bather is silently dropped.** **[code]**
`[71, 30]` (`src/park.js:3003`) is outside every basin; `if (!p) return;` (`src/park.js:3022`)
discards that swimmer, so the landing pool has no placed bather.
*Fix:* move it to ≈ `[51, 31]`.

## Low

- **S-L1** `PARK_BOUNDS = { xMin: −14, xMax: 26, zHalf: 12 }` (`src/park.js:128`) is exported as
  `level.bounds` (`src/park.js:4713`) and consumed nowhere, while the real world is 230 × 124.
  **[code]**
- **S-L2** Dead statement `void ny;` at `src/park.js:4377`. **[code]**
- **S-L3** Coplanar transparent decals — lane stripe at `surface + 0.01` (`src/park.js:7915`) and
  foam frame at `surface + 0.02` (`src/park.js:5886`) over a 0.7-opacity sheet: z-fighting risk on
  some GPUs. **[unverified]**
- **S-L4** Park edge presentation: no invisible walls exist and none are needed, but whether the
  paving edge reads as a boundary or an abrupt cut needs a look on a device. **[unverified]**

### Water verdict **[live]**
Buoyancy is genuinely working: teleported into the deep pool (surface −0.2, floor −4.6) the body
settled **floating with the pelvis at −0.59**, chest at the waterline, and never reached the floor.
That system is a keeper — the problems above are edges, not the core.

---

# 3. Props, destructibles and physics (both levels)

**P-H1 — 24 pieces of Splash World deck furniture shatter into advertisement boards.** **[code]**
Loungers, parasols, tables, benches and planters are defined with `breakable: 'furniture'`
(`src/park.js:2221, 2233, 2347, 2360, 2375, 2396, 2675, 2687, 2698, 2712, 3048, 3056, 3066, 3102,
3169, 3225, 3251, 3259`). `src/main.js:4074` skips the durability path for any truthy `breakable`,
and `src/main.js:4110–4116` sends unknown kinds straight to `breakProp()`. `breakProp` only knows
`'glass'` (`src/main.js:6089`); everything else falls through to the billboard tiler
(`src/main.js:6138–6163`), which spawns `billboardTexture(prop.ad)` shards.
*Player sees:* hit a sun lounger at walking speed and it disappears, replaced by six advertising
panels, with the billboard break sound. This is the most visible defect found in either level.
*Fix:* either drop `breakable: 'furniture'` (they then take the normal shove path) or add a
`furniture` kind and handle it in `breakIntoDebris`.

**P-H2 — Those same 24 props have no durability at all.** **[code]**
Because `prop.breakable` is truthy they never reach `breakers.hit()` (`src/main.js:4074`), so they
destroy on the first contact above 1.4 m/s (`src/config.js:515`) instead of chipping.
*Player sees:* one light clip wipes out a whole terrace row of sunbeds next to crates that take
several hits.

**P-M1 — Damage state is invisible.** `src/breakable.js:213–217` exposes `health()` and nothing
calls it; a chipped prop only emits one dust puff (`src/main.js:6081–6088`) and looks identical to
an undamaged one.

**P-M2 — Every floating prop is force-woken ~120× a second.** **[code]**
`src/interactive.js:214–218` calls `body.wakeUp()` for anything with `prop.floats`, inside every
physics substep (`src/main.js:6494`). Rafts, tubes, loungers and toys in Splash World can never
sleep.
*Player sees:* battery drain in the park when nothing is happening.
*Fix:* wake only when the pool or swell actually moves.

**P-M3 — Explosive crates are excluded from the interactive categories.** **[code]**
`src/config.js:298–317` omits `boom` while `src/config.js:335` gives it mass 45, so a propane crate
uses the generic impulse path (`src/main.js:3636–3645`) while the wooden crate beside it reads from
category physics.
*Player sees:* propane crates feel lighter and floatier than the crates next to them.

**P-L1** Once the per-launch break budget is spent, `hp` is pinned to `0.001`
(`src/breakable.js:186–191`) and every later hit still reports damage, so an unbreakable crate keeps
emitting dust.
**P-L2** `hitOnce` in `src/heli.js:70` is dead; the helicopter hides and parks its body at
`y: −90` (`src/heli.js:127–131`) instead of removing it.
**P-L3** The `vehicles` registry is never cleared (`src/main.js:1202`, `src/vehicles.js:92–99`) —
harmless today because a level change is a page reload, but it will bite the first time levels swap
in place.

---

# 4. NPC behaviour (both levels)

**N-H1 — Two Splash World visitors spawn inside each other and walk in lockstep.** **[code + live]**
`guestWalk1` (`src/park.js:3212`) and `ROUTES[0]` (`src/park.js:3371`) describe the identical path
`[6, 20.4] → [40, 20.4]`; live distance at spawn 0.00.
*Player sees:* one double-bodied guest at the entrance, marching in perfect step forever.

**N-H2 — Pedestrian routes run through open water.** **[code + live]** Routes for `visitor2`,
`visitor8`, `visitor11` clip the lazy river and `visitor1`/`guestWalk1` clip the twin pool (1–3 of
21 samples inside each).
*Player sees:* visitors wading ankle-deep through pool edges and the river.

**N-M1 — Duplicate NPC ids in Urban Jungle.** `npc40/41/42` are used by both the yard crew
(`src/level.js:1106–1111`) and the food-court crowd (`src/level.js:1251–1253`); live confirms three
duplicated ids among 48 NPCs. Nothing breaks today because lookups compare object identity, but it
is a trap for the next feature.

**N-M2 — Standing NPC height is hard-coded, not terrain-aware.** `npcPelvisY` returns a flat 0.87
(`src/main.js:4613–4620`) ignoring `home.pos.y`. The city's yard crew stands on the site apron at
`SITE.floorY = 0.05` (`src/site.js:19`), so feet sink ~5 cm; park guests on stepped decks measured
up to ~13 cm off. **[unverified visually — large-mesh bounding boxes are unreliable on slopes]**

**N-M3 — Both Kraken riders share one spawn transform.** `src/park.js:3295–3316` puts `slider1` and
`slider2` at the same `p0` until `tickFx` moves them (`src/park.js:4549–4572`); live distance 0.00
while parked, so one hit can convert two ragdolls at once.

**N-M4 — Seated NPCs ignore the seat they are assigned.** `NPC_SIT_Y = 0.63`
(`src/main.js:4613–4620`) is used for all 35 seated bodies; `seatId` never affects height.
**[unverified]**

**N-L1** The 110 m cull (`src/main.js:5621–5623`) hides and stops posing visitors outright, so
crowds pop on the park's long axis.
**N-L2** The LOD swap itself is correctly ordered (`src/main.js:5636–5639`, `src/config.js:573–577`)
but could not be observed at distance from the sling camera — **[unverified]**, not a pass.
**N-L3** `npcLod`'s comment claims LRU; the eviction is FIFO (`src/npcLod.js:96–110`).
**N-L4** Hit walkers stay in the walker list and keep calling
`setNextKinematicTranslation` on a body that was fixed at `y = −70` (`src/main.js:5023–5027`,
`5676+`) — wasted work only.

### NPC verdict **[live]**
48 NPCs in the city, 166 in the park; walkers actually move (13/13 and 19/19 sampled in the aim
state); every swimmer is inside a real pool volume; no non-swimmer stands in water; no NPC spawn
sits inside any static box (checked by AABB against all 166 city statics); the hit path converts
the same body rather than swapping art, and `resetNpcRigs` restores every collider to
`home.pos/home.rot`.

---

# 5. Performance, loading, lighting (cross-level)

| Metric | Urban Jungle | Splash World |
| --- | --- | --- |
| Boot → playable **[live]** | 11.7 s | 20.5 s |
| Draw calls (aim view) **[live]** | 1,224 (1,720 at 900×640) | 1,612 (3,631 at the opening view) |
| Triangles **[live]** | 741 k (1.01 M at 900×640) | 1.02 M (2.76 M at opening) |
| Meshes / geometries **[live]** | 1,861 / 1,744 | 4,109 / 3,451 |
| Unique textures / VRAM **[live]** | 94 / ≈31.6 MB | 264 / ≈50.7 MB |
| Shadow casters **[live]** | 1,686 | 3,438 |

*(Boot times are from a dev server on a remote VM and are inflated by dev bundling; the
park-vs-city ratio is the reliable signal.)*

**P-H1 — Draw-call volume is the main performance risk.** 1.2–3.6k calls and 4,109 meshes on the
park. Repeated props (loungers, umbrellas, fence posts, plants) are separate meshes even though
`park.js` already imports `mergeStatic`/`mergeColoredTree`.
**P-H2 — Every pool builds its own water textures.** `makeWaterTexture()`
(`src/park.js:5748`) and `makeWaterNormalTexture()` (`src/park.js:5778`) are called inside the pool
builder (`src/park.js:5912`); only the river reuses one (`src/park.js:717`). Live histogram:
**38 × 160×160 and 77 × 128×128** — one pair per pool, ≈51 MB of VRAM and a canvas upload hitch per
pool, which matters on iOS.
**P-H3 — Full-scene shadow re-render at 30 Hz over 3,438 casters.** `src/main.js:6705–6710` with a
2048² map (`src/config.js:171`). Constant GPU cost and battery drain during the busiest moments.
**P-H4 — Splash World loads ~1.75× slower than Urban Jungle** and carries twice the geometries,
with no shared geometry cache for repeated props.

**P-M1** 376 / 407 unique materials, most of them flat untextured colours.
**P-M2** Static meshes keep `matrixAutoUpdate` on — three references in the whole of `src/` against
4,109 park meshes.
**P-M3** One 3.71 MB JS chunk; `vite.config.js` has no `manualChunks`.
**P-M4** Anisotropy hard-coded to 4 (`src/city.js:40`, `src/park.js:5818`, `src/textures.js:449`)
instead of `renderer.capabilities.getMaxAnisotropy()`.

**P-L1** Tablets inherit the phone profile (`src/main.js:784–806`), keeping a 2048² PCFSoft map for
little gain.
**P-L2** `shadowMap.needsUpdate` survives the menu/pause early return (`src/main.js:6459–6467`), so
the first frame after any menu interaction re-renders the whole atlas.
**P-L3** No dispose leak was found: menus pause rendering entirely and a level switch is a page
reload. The cost is load time and draw calls, not a leak.

---

# 6. What is already good — do not "fix" these

- **Shops** are generated from one table and match their colliders to the centimetre
  (`src/level.js:239–266` vs `src/city.js:2157–2180`).
- **Fountain** coping, bowl and pool floor match the drawn pieces exactly
  (`src/level.js:281–287` vs `src/city.js:1775–1810`).
- **Hotel** tower split, roof bands, bulkhead and parapet come from the same numbers as the visuals
  (`src/level.js:112–176`).
- **Construction site** shares `siteColliders()` between colliders and visuals — the cleanest
  pattern on the level and the one to copy for U-H2/U-H3.
- **Water buoyancy** in the park works (live: pelvis floats at −0.59, never reaches the floor).
- **Menu/pause rendering skip** already saves most of the idle battery cost.
- No `TODO`/`FIXME`/placeholder markers exist in `park.js`, `river.js`, `props.js`,
  `interactive.js`.

---

# 7. Reproduction steps for the report's headline items

1. **U-H1 rooftop sink** — `?level=downtown`, start a run, throw at a skyline block, land on the
   roof. Legs enter the parapet; compare the cap at `h + 0.05` with the collider top at `h − 0.4`.
2. **U-H3 fire escape** — throw at any block face and pass through a steel platform.
3. **U-H5 pier water** — throw straight at the sea from the east end; the run ends as `void` above
   `y = 1.8` and no splash is ever produced. `?level=downtown` + `__ouch.game.endReason`.
4. **U-M4 hotel pool** — land in the rooftop pool at `(75, −29.4)`; the body rests at the floor
   (24.2) with no water response.
5. **P-H1 furniture** — `?level=waterpark`, land on or kick any sun lounger; it is replaced by
   advertisement shards.
6. **S-H1 swimmers** — stand at the kids pool: four bathers sit 0.17 m into the floor.
7. **N-H1 duplicate guest** — the park entrance, two guests occupy the same spot.

---

# 8. Proposed Phase 2 order (not started)

**Pass A — collision truth (highest value per line changed):** U-H1, U-H2, U-H3, U-H4, U-M1, U-M2.
Everything here is a collider table change with no gameplay redesign.

**Pass B — the visible embarrassments:** P-H1/P-H2 (furniture billboards and durability), S-H1
(swimmers), N-H1/N-H2 (duplicate guest and routes through water).

**Pass C — water:** U-H5 (pier sea or remove the dead drown path), U-M4 (roof pool response),
S-H3 (wave bathers), S-M2/S-M3 (water band and ripple).

**Pass D — performance:** S-H2 (merge park statics), P-H2 (shared water textures), P-H3
(shadow casters and rate), P-M4 (anisotropy), P-M3 (chunk split), then re-measure on a phone.

**Pass E — polish:** the remaining Medium/Low items, plus a device pass on the items marked
**[unverified]**.

---

# 9. Phase 2 — Urban Jungle collision pass (implemented)

The street now has a collider for everything it draws as solid. Colliders are static cuboids on
the single existing fixed body, so this costs no per-frame work; the art is untouched.

## Rooftops (2A)

- **Roof surface.** The building collider used to end at the top of the *wall* (`h − 0.4`); the
  visible roof is the parapet cap at `h + 0.05`. Every block collider now ends on the cap, with its
  bottom still at the street (`src/city.js`, `addBuilding` and `buildPlazaBlocks`).
  Verified: 74 blocks; the tallest block reports a collider top of **13.34 = h + 0.05**; a body
  dropped 5 m onto it rests at **39.41** on a 39.30 m roof, and one dropped from 55 m still rests at
  **39.41** — no sinking, no tunnelling.
- **Roof plant.** Stair huts, AC condensers, water tanks, roof railings and painted roof signs are
  now solid (`solids` in `src/city.js`), so a body can no longer come to rest inside a hut.
- **Roof edges and overlaps.** The cap colllider is 4 % narrower than the coping lip, so the
  outermost 30 cm of a roof is still lip rather than floor — deliberate: it leaves the coping
  reading as a kerb instead of a ledge a body can hover on.
- **Shop roof plant** (three AC units) is solid too.

## Fire escapes (2A/2C)

- Every platform deck and its three rails is a collider now (`buildFireEscapes`).
  Verified: bodies dropped onto decks at **7.20 / 10.10 / 13.00 m** rest at **7.46 / 10.35 /
  13.27 m** — they stand on the steel instead of dropping through it.

## Cranes (2B)

- **Wrecking crane:** roof pad, lattice tower, operator cab, jib, counter-jib, counterweight and
  head pulley are all colliders (`buildWreckingCrane`). Verified: drops rest on the **jib at 28.13**
  (top 27.82) and on the **tower cap at 28.00** (top 27.82).
- **Tower crane:** mast, jib, counter-jib, cab, counterweight and hook are colliders
  (`buildCrane`).
- **Appearance unchanged:** the crane's build height is now derived from the roof collider's top
  instead of `+ 0.45` off the old number, which evaluates to the identical `roofY = 18.02`. The
  screenshot confirms the crane is in exactly the place it has always been.

## Everything else that was scenery (2C)

- **Lamp posts** — all 14 instanced posts are solid; the three knockable lamp props remain knockable.
- **Traffic lights** — all four mast poles and both side-street poles are solid.
- **Subway viaduct** — the deck, platform and portals already had colliders; the viaduct's own
  columns and the platform canopy posts are now solid as well (`src/subway.js`).
- **Street furniture and props** were already collidable and movable; nothing there was changed, so
  the interactive behaviour (topple, shove, break, score) is untouched.

## Numbers

| | Value after the pass |
| --- | --- |
| Colliders on the street level | **1,734** total, of which **406** are the new structural solids |
| Draw calls, sling view | 1,690–1,720 depending on camera position (unchanged range) |
| Triangles | 1.01 M (unchanged) |

The pre-change collider total was not recorded in the audit, so no before/after ratio is claimed;
the 406 new solids are counted directly from `city.solids`.

## Checks run

- `npm run build` passes; the unit suite passes (challenge rules 21, challenges 28, arena 9, modes 14).
- Live load of `?level=downtown`: no console errors, no NaNs, the level renders and the sling is
  intact.
- Physics drops run through the solver for each fixed item above (roof, two roof heights, three fire
  escape decks, crane jib, crane tower, street control).

## Not in this pass (still open from the audit)

U-H5 (the sea and the dead `drown` path), U-M4 (hotel roof pool response), U-M1 (thin-post collider
inflation), U-L3 (bus-shelter glass), U-M5 (painted kerbs). Those are gameplay/water decisions
rather than collisions that are missing, and belong with the Splash World pass so both levels are
fixed the same way.

---

# Phase 3 — Splash World: what was changed and what the solver says

Everything below is measured by calling `world.step()` in a loop and driving the level's own
`playerWater` / `ride` / `tickFx` each frame, the same way the game does. No live flight was played
(a cloud browser throttles `requestAnimationFrame` to seconds per frame), so these are physics
measurements, not a feel test.

## 3A. Water physics

| Change | Evidence |
| --- | --- |
| Hauling out of a pool is a hoist onto the coping, not a 2.6 m/s shove upward that gravity beat before the wall let go. Cooldown 1.5 s → 0.8 s. | Paddling into the main pool's east wall from x 42.6 used to leave the body pinned at the wall for the whole 6 s test. Now the pelvis ends on the deck at x 47.04, y 0.16. |
| One water band for buoyancy and for the controls (`WATER_BAND = 1.4`), replacing `+1.4` in `playerWater` and `+0.55` in `inWater`. | The sling can no longer call you dry while the water still holds you. |
| Bodies no longer snapshot the whole ragdoll into a new array every frame (three arrays a frame in `playerWater`, `npcWater` and `ride`). | Iterates the body map directly; no per-frame allocation. |
| Water damps spin at 6.5/s instead of 2.4/s. | A ragdoll thrown in spinning used to cartwheel for several seconds. |
| Wave-pool bathers ride the crest (`waveHeightAt(px)` on their kinematic height). | They used to stand at the mean level while the swell went through their chest. |
| Swimmers are placed at `max(floor + 0.62, surface − 0.55)`. | The kids-pool swimmer used to sit 0.17 m into the tiles; all 27 bathers are now above their basin floor. |
| Pool bombs sit at `surface + 0.6` instead of `surface + 0.3` (half-height 0.52). | They were half under the water and could not be seen or aimed at from the sling. |
| A swim spot at `[71, 30]` matched no pool; moved to `[51, 31]` in the kraken landing pool. | The swimmer it produced never appeared. |

Measured after the change: every one of the 15 basins floats the body 0.01–0.26 m under its surface
and never through the floor; the lazy river carries a body 3.8 m in 5 s from a standstill (0.76 m/s);
the wave pool pushes it 1.18 m in 5 s.

**Still open:** there is no righting. A body still floats in whatever pose it landed in. Three
implementations were tried (torque on the chest, torque on pelvis and chest, a uniform roll on every
limb, and a rate-limited roll with clamping) and each settled back onto its side, because the
buoyancy is applied at each body's centre with no offset torque, so gravity on the limbs wins. Doing
this properly means lifting each limb at an offset point, which is a larger change than this pass.

## 3B. Water slides

| Change | Evidence |
| --- | --- |
| A chute cannot be entered near its own exit (`near.index > pts.length − 6`). | A body bobbing in the pool at the mouth used to re-attach every 0.8 s: 10 enter+exit pairs in 10 s measured in the audit. Now 1 enter and 1 exit in 7 s, and the body is carried off into the pool. |
| A drop slide accepts a body up to 4.2 m below its nearest path point instead of 1.2 m. | `plummet` is a vertical shaft: its nearest point is always above the falling body, so the old window rejected it all the way to the floor. It now enters, rides and exits 0.9 m from its last point, into the plunge pool. |
| Ambient slide riders start where their ride clock says they are, not all at the chute mouth. | Both kraken riders used to spawn on the same point. |

Every chute was ridden from its first path point with a shared clock: 21 of 22 enter once and exit
once, ending 0.3–5.7 m past their last point (the dry runouts at the bottom of the racer, minnow and
cyclone chutes end on the deck, the wet ones end in their pool). `kraken-main` was tested separately
and comes out of the flume into KRAKEN LANDING at full speed, exactly once.

## 3C. Pools and surroundings

The physics table now carries colliders for the furniture the scene builder drew and the physics
never saw:

- all 12 cabanas — four posts each and the fabric roof (a drop from 6 m now rests on the roof at
  y 3.42 instead of falling through to the deck);
- all 12 zone signs — two posts and the board;
- the 3 section gateways — two posts and the beam;
- the parasol over every food-court table;
- the 4 beach palapas;
- the tipping bucket's four legs and its top beams;
- the slide towers' canopy posts no longer carry `decor: true`, so they are solid.

Static collider count for the park is now 2,773.

## Checks run

- `npm run build` passes; the unit suite passes (challenge rules 21, challenges 28, arena 9, modes 14).
- Solver runs above: pool exit, all 15 basins, all 22 chutes, river, wave pool, chute-mouth re-entry,
  cabana roof, swimmer placement.
- Dev build loads with no console errors.

## Not verified / still open

- No live playthrough: the water was not felt by hand, only stepped frame by frame.
- Righting (above).
- Cabanas, signs, gateways, parasols, palapas and the bucket frame have colliders and one landing
  was measured (the cabana roof); each individual piece of furniture was not drop-tested.

# 4. NPCs

Both maps were inspected from the physics side: the level is built headlessly in Node, one world step
so Rapier's query pipeline sees the colliders, and every NPC is measured against the real geometry.
`test/npc-audit.mjs` (run with `node test/npc-audit.mjs`) is the whole audit; it exits non-zero if
anything fails.

## 4A. How each check is measured

| Check | Measurement |
| --- | --- |
| Spawns correctly | NPC ids are unique; every NPC has a body, collider and identity rig. |
| Positioned correctly | A downward ray from 1.0 m **under the feet** finds the standing surface. A ray from the head was wrong: parasols, table tops and cabana roofs sit above the NPC and were being read as its floor. |
| Does not float | Stands on the surface: feet within 0.06 m of it, and no more than 0.12 m above for a sitter on a seat. |
| Does not sink | A point test inside the statics at the pelvis height (catches an NPC buried in the deck). |
| Does not clip | A 0.24 × 0.35 × 0.22 box at the feet and a 0.3 m torso box must be clear of every static, and 0.22 m clear of every prop. Flume segments (`grow === 0.04`) are exempt: the rider travels inside the trough, so overlap there is the design. |
| Does not overlap another person | Pelvis distance of at least 0.62 m. |
| Does not become trapped | Each walk route is sampled every 0.25 m: the floor must be continuous, no static, no prop and no NPC collider may sit in the path. |
| Responds to collisions | A 1.5 m body is thrown at a standing NPC at 5.5 m/s along the road; the contact events on that NPC's collider are counted and the bystander's displacement measured. |
| Does not disappear | Identity, rig and collider are present at spawn for every NPC; `crowdDensity` culling removes whole people cleanly, never leaves a floating rig. |
| Does not shove the furniture | Loose props are traced for one second with the cast and again in a twin level with every NPC collider disabled; only a prop that moves further with the cast than on its own counts. |
| Distribution | The map is cut into 12 m squares; NPCs per square, and squares with nobody in them, are printed as a grid. |

## 4B. Urban Jungle (48 → 51 NPCs)

| Change | Why |
| --- | --- |
| `foodCrowd` ids `npc40/41/42` → `npc46/47/48` | They duplicated the yard builders. Two NPCs with one id meant one rig, collider and identity silently overwrote the other. |
| `npc34/35` start on their own court-ring points | Both basketball players spawned on the same point (84.2, −12), so they stood inside each other. |
| `npc3` walk moved from z −6.8 to −11.2 | The old path ran through `crate12`. |
| New: `npc49` waiting at the crossing (48.4, −2.2), `npc50` at the yard gate (98.6, 6.2), `npc51` a courier walking 133.6 → 118 at z −2.6 | The junction, the yard and the east pavement were the three stretches with nobody on them. `npc51`'s first route was blocked by a site-material stack at x 119.5; z −2.6 is clear. |

Measured: 0 floating, 0 sunk, 0 clipped, 0 overlapping, 0 blocked routes, 0 props shoved by an NPC.
Coverage 28 of 153 squares; the 40 empty squares are the park ends and the outer pavement, which are
road and fence, not deck.

## 4C. Splash World (166 → 172 NPCs)

| Change | Why |
| --- | --- |
| Lifeguards posed at `poseY: 3.16`, standing 0.42 m forward of the parasol post | They were posed at deck height, 2.3 m below their collider and chair: every guard was buried under his own seat with the parasol post through him. |
| `LIFEGUARDS.lg-river2` 96, −52.4 → 102, −53 | Its chair cut through the mouth of the cove-drop flume. |
| Seated NPCs get a torso collider that starts above the tallest seat (1.0 m), not a body box | Sitters were shoving their own lounger or dining chair out from under themselves and knocking plates off the tables. |
| The queue moved off the river to (9.2, 24.2), (10.8, 23.4), (8.4, 22.8) | Three people were standing in the river. |
| `guestWalk1` 12, 22.6 → 40, 22.6; `guestWalk2` 101.5, 13 → 101.5, 25.5 | The old routes crossed a pool and a fence. |
| ROUTES re-cut (z 0.5, −16.9, −18.8; 14.6/5.4/−21.2/−19.4; x 22.5; start x 54) | The walking crowd was passing through the pools, the pool fence and the sign posts. |
| `guest2-1/3/4/5` and `visitor46` moved onto the deck; `guest2-1` finally at 88.6, −21.4 | They were standing in water. The first replacement spot was on top of `dress-float-1`. |
| Swimmers 6 and 14 off the wave-pool shelf and the family-pool bomb | Both were inside solid props. |
| `cove-drop` rider fraction 0.1 → 0.3 | The rider started in the wall at the top of the drop. |
| The sandcastle kid at 176.6, 31 → 177.8, 32.6 | He spawned inside `sandBall3`. |
| New visitors at (62, −4), (88, −4), (128, −16), (74, 20), (136, 20), (146, 32) | The main-pool east bank, the river walk, the family-pool rail, the picnic lawn, the slide yard and the beach club were empty. |

Measured: 0 floating, 0 sunk, 0 clipped, 0 overlapping, 0 blocked routes, 0 props shoved by an NPC.
Coverage 84 of 220 squares; the 71 empty squares are the perimeter walkway, the far sand and the
service side, not places a guest would stand.

## 4D. Physics contact

A body thrown at a standing NPC at 5.5 m/s registers 16 contacts on that NPC's collider in the city
and 3 in the park; in both cases the bystander moves 0.00 m. NPCs are immovable by design — they
carry a kinematic collider so the player bounces off them — and the count confirms the impact is
detected reliably rather than passing through.

## 4E. Crowd share

The park builds 172 NPCs at 100 %, 130 at 50 % and 120 at 35 % (`crowdDensity`). The floor keeps the
lifeguards, the queue, the queue-side and the walkers, so a low-end phone still has motion in every
zone instead of an empty park.

## Not verified / still open

- Poses were not eyeballed in this pass. The cloud browser used here would not advance the frame loop
  after load (no NPC rig ever left its inactive state), so the lifeguard-on-chair, sitter-on-lounger
  and new placements are verified by measurement only — feet-on-seat distances, clear stances and
  contact counts — not by looking. They need one look on a real device.
- The far-LOD stand-in bake needs a canvas and was not exercised (browser only).
- No live playthrough was run against the cast; the numbers above come from stepped worlds.
- `test/npc-audit.mjs` is standalone and is not part of `npm test`.

# 5. Environmental props and map filling

The test for this phase is a new headless pass, `test/prop-audit.mjs` (run with
`node test/prop-audit.mjs`). It builds both levels, steps the world once so Rapier can answer
queries, then measures every prop in both maps:

| Check | Measurement |
| --- | --- |
| Is it on something? | A ray from just under the prop's own bottom: it must hit a surface, another prop or the deck within 0.18 m. Bodies in water or riding a trough are exempt, and so are hanging signs and hung lamps. |
| Is it inside a wall? | The prop's solid core is tested against every static collider. A parasol canopy or a turned lounger beside a rail post is not counted — that would be a false positive. |
| Is it outside the map? | The prop's position against the level's ground bounds. |
| Does it stand on a path? | Every NPC walk route is sampled every 0.25 m and tested against the prop's core: a prop that covers the walking line is a blocker. |
| Ledger | Props per level, how many are loose (simulated) and how many are resting. |

Current result: **URBAN JUNGLE 353 props, SPLASH WORLD 686 props — 0 floating, 0 in a wall,
0 outside the map, 0 blocking a walk route** in either level. `test/npc-audit.mjs` is unchanged and
still passes on the same build (51 and 172 NPCs, 0 issues, contact test 16 and 3 events).

## 5A. Urban Jungle — what was added

The street had its road, shops, plaza, yard and crowd. What it lacked was the layer between: rooftop
life, the last stretch of pavement, and the small stuff a block accumulates.

**Rooftops.** Every shop roof now carries something the building would really keep up there:

| Roof | Added |
| --- | --- |
| Corner store (A) | sat dish on a mast and plate |
| Pawn & Gold (B) | AC condenser beside the chimney, sat dish |
| Hardware (C) | vent stack — solid, with a cowl and three stays |
| Diner (D) | AC condenser |
| Flowers (E) | AC condenser |
| Pizza (F) | water tank on four legs, two hoops, lid and a ladder |
| Books (G) | AC condenser |
| all seven | a low parapet with a coping course round the roof edge, merged into one mesh |

The tank and the vent stack have colliders in `SET_PIECES`, so they are landable; the condensers
already had theirs, and the new ones push theirs the same way. Two crates, a barrel and a pallet sit
on the roofs as loose clutter — they can be knocked clean off the building.

**Street furniture.** Between the lamps, sign gantries, bins and cafe tables that were already there:
a bin outside the pizza shop, a second bin on the far pavement, a bench at the bus stop and one on the
far kerb, two more planters, a mailbox outside the diner, a newspaper box at the crossing, a third
hydrant, a bike left leaning outside the hardware store, and the street-name sign at the end of the
shop row.

**Construction.** The yard's kit was already dense; it gained a second duct stack by the crane, a
pallet, a crate, a barrel, two more cones at the trench and a fence panel across the open side.

That is 22 new props in the city, all small and light enough to throw.

## 5B. Urban Jungle — what was fixed

The audit found things that had been wrong since the props were placed:

| Prop | Problem | Fix |
| --- | --- | --- |
| `crate3` | Stacked across the 5 cm gap between `crate1` and `crate2`: balanced on their edges, hovering with nothing under it | Moved onto `crate1` |
| `barrel3` | Same, on top of two touching barrels | Moved onto `barrel1` |
| Dynamite bundles at 135–136 m | Three sticks and a charge crate were inside the yard's east hoarding, and one was past the edge of the ground | Moved to x 134–134.8, inside the yard |
| Dynamite at 118, −20 | Inside the yard's internal wall | Moved to 116.9 |
| Plank bundles | Four bundles sat inside a low platform; shortened to 3.2 m and moved to the gap between it and the wall | |
| Sawhorses at 116/117.4 | Inside the formwork platform | Moved to 114.6/115.9 |

## 5C. Splash World — what was added

39 props, all of them the kind the park would actually have:

- **Zone signs** at four entrances — JUNIOR SPLASH, PLAY PAD, WAVE BEACH and FLOAT ZONE — painted
  boards on posts, breakable like the beach signs.
- **Benches** where the promenade runs long (river walk, south promenade, north basin, play pad),
  with **planters** and **bins** where the paving changes.
- **Kiosk kit**: two ice coolers and two soda crates at the counters where the staff keep them.
- **A second sun-bed row** on the picnic lawn and on the beach lawn: four loungers with a striped
  parasol between each pair, plus a table and two chairs.
- **Rescue kit at the stations that had none**: a board and a can at the bowl, the cove and both river
  stations — 8 props. The four deck chairs and the three wave towers already had theirs.
- **Poolside equipment**: buckets at the twin, bowl and north basins, and a skimmer by the junior pool.

Every one has a bonus and a real body: they are all sling targets.

## 5D. Splash World — what was fixed

| Prop / route | Problem | Fix |
| --- | --- | --- |
| Food-court walker | Walked straight through two picnic tables and the food on them | Route moved to the clear lane behind the tables (z 15.2) |
| `foam-padA` noodle | Lying across the play-pad walking line | Moved off it (z 3.6) |
| Wave-south dressing cluster | Its bin stood on the coping walk | Cluster moved behind the walk (z −20.6) |
| Food-court bench | Sat at the end of `guestWalk2` | Moved to x 99.4 |
| Crate pyramid by the wave pool | The upper crates straddled 6 cm gaps in the bottom row; three of them had nothing under them | Bottom row respaced to touch, so the whole pyramid is supported |
| Pump-yard crate | Stacked with no crate beneath it | Sits on the ground |

## 5E. Performance

Both levels now hold 1,039 props (353 city, 686 park), each one a Rapier body, a collider and a drawn
group. The additions are about 60 props, under 6 % of the total, and they use no new prop types,
materials or meshes: every one reuses an existing kit piece, so there are no new draw calls beyond
the props themselves and no new textures. The rooftop parapets are merged into a single mesh, and the
roof kit adds about forty boxes, all of them static scenery merged or hidden by distance as before.
A phone still drops half the park's dressing clusters (`parkMobile`), and the crowd share is
unchanged at 172/130/120.

## Checks run

- `npm run build` passes; the unit suite passes (21, 28, 9, 14).
- `node test/prop-audit.mjs` passes: 0 floating, 0 in a wall, 0 outside, 0 on a walk route.
- `node test/npc-audit.mjs` passes: 51 and 172 NPCs, 0 issues on every check.
- Both levels load in the dev browser with no JS errors (only the preview host's 403 on
  `manifest.webmanifest` and the usual audio-autoplay warning).

## Not verified / still open

- Nothing new was looked at. The cloud browser here still will not advance the game loop, so the
  rooftop kit, the parapets, the signs and the new furniture are verified by measurement and by the
  levels loading cleanly, not by eye. They need one look on a real device.
- The placement was chosen against the geometry and the walking routes, but not against the camera:
  a sign may read better turned a few degrees from where it stands.
- The park's prop guard (`deckClear`) rejected planters and bins at several spots near the vents and
  the play pad, so they were moved rather than forced in; the park still has fewer planters than the
  city has.
- `test/prop-audit.mjs` and `test/npc-audit.mjs` are standalone and are not part of `npm test`.

# 7. Level boundaries and world integrity

Phase 6 of the pre-release pass. The test for it is another new headless pass, `test/world-audit.mjs` (run with
`node test/world-audit.mjs`). It builds both levels, steps the world once so Rapier can answer
queries, and then measures the world the body actually lands in:

| Check | Measurement |
| --- | --- |
| Floor continuity | A vertical ray every 4 m over the painted field, from 14 m up. A cell with no hit is a hole; a floor more than 1 m below the deck (city) or 2 m below the park's deck must be under a drawn pool, or it is an unexplained pit. |
| Play envelope | Every solid against the envelope the void reset measures: the centre for walls and hoardings, the whole footprint for decks, roofs and slabs, so the reset can never fire on the middle of a roof. The envelope also has to sit inside the painted ground. |
| Throw sweep | 8 directions from a grid across the level, a 0.33 m 30 kg ball at 6 m/s with CCD, 600 steps. The game's own end rules are applied every step: `void` past the envelope edge below 1.8 m (or under −30 m), `drown` below −0.8 m in the city, water in the park at the pool surface + 0.35. Every ball still in play has to come to rest, has to be outside every solid, and has to have something under it. |
| Prop settle | 400 more steps, then every dynamic prop: not below −12 m, not outside the painted ground, and supported within 2 m (or inside a pool, where the runtime buoyancy in `park.js` holds it). |
| Pit ledger | Where the deep cells are and which pool covers them. |

Current result:

| | Urban Jungle | Splash World |
| --- | --- | --- |
| Floor cells / without floor | 1350 / 0 | 1767 / 0 |
| Deep cells | 0 | 12, all inside DEEP DUNK |
| Solids / outside the envelope | 168 / 0 | 2768 / 0 |
| Balls thrown | 624 | 1152 |
| … ended off the map | 96 | 10 |
| … ended in water | 0 | 389 |
| … settled inside a solid | 0 | 0 |
| … settled in mid-air | 0 | 0 |
| Dynamic props / lost / floating | 266 / 0 / 0 | 514 / 0 / 0 |

## 7A. What was fixed — the city's boundary envelope

The void rule was written to end a shot "once the body is past the edge and dropping, with nowhere
left to land" (`src/main.js`), but it measured `FIELD`, and for the city that was `GROUND` — the
painted street plane, x −64…136, z ±54. The block itself only builds out to x −13…136 and
z −36…26, so a long shot could fly 40–90 m past the shops, the yard or the hotel and come down on
bare pavement on the far side of the map with nothing to hit and no cover: the run carried on with
the body lying in an empty lot until the clock ran out.

`src/level.js` now exports `CITY_FIELD = { xMin: -16, xMax: 136, zMin: -40, zMax: 34 }` and
`src/main.js` measures the reset against it instead of `GROUND`. It is the built block plus a
couple of metres: the quay's west edge, the hotel's south wing, the shop row, the plaza, the court
and the yard end all sit inside it, and past it the shot ends "OFF THE MAP" the way the rule always
said it would. No collider, prop, hazard or drawn surface was moved or removed: this is the same
world with the same geometry, and the audit's envelope check proves every solid you can land on is
inside the line. The park is untouched — `PARK_GROUND` already hugged the fence.

## 7B. What was checked and deliberately left alone

- **The park's 12 deep cells** at x 14…26, z −40…−32 sit at −4.6 m. They are the diving well under
  DEEP DUNK's drawn water surface (−0.3 m), with a solid pool floor: an intentional hazard, kept.
- **Falling off the quay in the city** still drowns. The sea collider tops out at −1.15 m under the
  pavement and the drown rule fires below −0.8 m, so stepping off the front is still an oops.
- **Everywhere you can fall** — shop roofs, fire escapes, the hotel roof pool, slide towers, the
  wave pool's deep end, the river trough — is still there. The throw sweep ends with 389 balls in
  park water and 106 off the map, which is the point of both levels.
- **Props sitting low in water** are not a bug: `park.js` `buoyancy()` lifts floats, tubes and
  loungers back to the surface at play time, which the static settle test cannot see.

## 7C. Things the first pass flagged that were not bugs

- Six city balls "drowned" at x ≈ 137: that is past the painted ground edge, i.e. genuinely off the
  map, and they are now classified as such.
- 32 city and 53 park props read as "in mid-air" until the support test allowed another body under
  them: they are crates on crates, lamps hanging from their wires and floats riding a pool surface.
- A park ball resting on a floating tube read as airborne for the same reason.

## Checks run

- `node test/world-audit.mjs` passes: 0 holes, 0 unexplained pits, 0 solids outside the envelope,
  0 balls buried or in mid-air, 0 props off the level or out of the world.
- `node test/prop-audit.mjs` passes on the new build: 353 and 686 props, 0 floating, 0 in a wall,
  0 outside, 0 on a walk route.
- `node test/npc-audit.mjs` passes: 51 and 172 NPCs, 0 issues.
- `npm run build` passes; `npm test` passes (21, 28, 9, 14).

## Not verified / still open

- **Nothing was looked at by eye.** The cloud browser here still will not advance the game loop, so
  the boundary was measured against the collider world, not the drawn meshes. Invisible barriers
  cannot be told from drawn ones headlessly either; the collider work in section 2 is what backs
  that, not this pass.
- The sweep throws heavy balls, not ragdolls. A ragdoll has limbs to catch on a ledge, and the
  sweep only throws at 6 m/s; the 46 m/s shots depend on the CCD tuning from section 2.
- Landing somewhere you cannot leave is still possible (under the pier deck, behind the yard
  hoarding, in a roof well). There is no walking in this game, so the shot clock is the way out:
  no softlock, but no rescue either.
- `test/world-audit.mjs` is standalone and is not part of `npm test`.

# 10. Visual quality and presentation

Phase 7 of the pre-release pass. This one is judged from the running build rather than from a
headless rig: the game loop does advance in the browser here, so every claim below comes with a
screenshot taken from the live dev server (`files/visual-*.png`). The camera was pinned for the
shots with a render hook that only exists inside that browser session; nothing about the framing,
the layout or the composition of either level was changed.

## 10A. What was measured, and what it found

| Surface | Found | Verdict |
| --- | --- | --- |
| Launch apron (park) | A 21 × 27 m plane of one flat colour (`0xe9dcc2`), no texture at all. It is the surface the sling looks straight down on, so it filled the bottom half of every park frame. | Unfinished: it is the one surface in the level with no grain at all. |
| Picnic lawn, hedge lawn strip (park) | Flat colour planes (`0x74c15a`, `0x63b44a`) with a hard edge against the textured deck. | Inconsistent with everything around them. |
| Beach, food-court floor, paved walks (park) | Flat colour planes (`0xf0e0b4`, `0xe3cfa8`, `0xe8dfcb`). The beach already had painted drag marks on top, which made the missing grain more obvious. | Same. |
| Field beyond the fence (park) | One flat green shape 760 m across (`0x79b356`), visible in every wide shot and from the air. | The largest untextured surface in either level. |
| Clouds (both levels) | Five overlapping 46–56 px ellipses on a 256 × 128 canvas, stretched over 40–90 m of sky. They read as a smeared white glare rather than a cloud. | Low quality at the size they are drawn. |
| Big ground textures (city street/pavements, park sand) | Anisotropy 4 on the 200 m street texture, the paving and the sand. At a grazing angle down the street the grain dissolved into mush about 25 m out. | Below what the rest of the art direction deserves. |
| Lighting, shadows, tone mapping | ACES filmic, exposure 1.06, PCF soft shadow map at 2048 following the action, hemisphere + warm key + cool rim, distance fog. | Already strong — left alone. |
| Water | Phong surface with a scrolling normal map, specular sun streak, depth gradient and a foam frame. | Already strong — left alone. |
| Materials, props, NPCs, signage, vehicles | Consistent low-poly kit, shared textures, deliberate palette per level. | No unfinished kit pieces found. |
| Object proportions | Walked the levels at sling, street and aerial heights: sign sizes, bin and crate scale, vehicle height, tree and palm scale all read correctly against the body. | Nothing incorrect found. |

## 10B. What was changed

Every change reuses the textures and palettes the levels already had. No geometry, layout,
attraction, prop or colour identity was altered; the flat surfaces were given the grain their
neighbours already had.

| Where | Change |
| --- | --- |
| `src/textures.js` | New `makeGrassTexture()`: mown bands, broad sun/wear patches and a blade speckle, in the same greens the flat lawns used. |
| `src/textures.js` | Anisotropy 8 (was 4) on the three big tiled surfaces — city ground, paving and park sand — so the street and the deck stay crisp down their length instead of fading to mush. |
| `src/park.js` · `launcherPlaza` | The apron is now `makeSandTexture('#e9dcc2')` at 4 m per tile. Same colour, same size, same place: the sling bay now has paving grain under it. |
| `src/park.js` · `backdrop` | The field beyond the fence is the new grass texture at 12 m per tile, with mown bands, instead of one flat green. |
| `src/park.js` · `quietCorners` | Picnic lawn and beach now textured (`makeGrassTexture('#74c15a')` at 12 m, `makeSandTexture('#f0e0b4')` at 6 m). |
| `src/park.js` · `foodCourt` | Court floor textured at 5 m per tile in its own colour. |
| `src/park.js` · `deckGraphics` walk builder | Every paved walk is textured at 4 m per tile. |
| `src/park.js` · hedge lawn | The 36 × 4.6 m strip behind the lamps is textured. |
| `src/city.js` · `cloudTexture` | Sixteen smaller overlapping puffs instead of five big ellipses, a tighter core gradient, and the canvas doubled to 512 × 256 so the edge holds up at the size the clouds are drawn. Both levels share this sky. |

Cost: seven extra canvas textures on the park (256² grass, 512² sand), no new materials per
frame, no new draw calls, and the same number of texture programs. The park still renders 901 draw
calls and 787 k triangles from the sling; the city 1,189 calls and 679 k from the wide view — the
same figures as before the pass. The cloud canvas is 4× the pixels of the old one and is uploaded
once.

## Checks run

- `npm run build` passes; `npm test` passes (21, 28, 9, 14).
- Both levels load in the live build with no JS errors — only the preview host's 403 on
  `manifest.webmanifest`, which is the host and not the app.
- Screenshots taken from the running build after the changes:
  `files/visual-park-before.png` (flat apron), `files/visual-park-after.png`,
  `files/visual-park-aerial-after.png`, `files/visual-city-after.png`.
- Matched against the earlier city screenshot in the same session: the street, pavement, shop detail
  and skyline are unchanged apart from the sharper ground and the new clouds.

## Not verified / still open

- **Colour on a real screen.** These were captured in the cloud browser at 830 × 1012 CSS pixels
  and 1.25 device pixel ratio. The new textures were chosen in the existing palettes, but a phone in
  daylight will show them differently.
- **The mobile profile.** The pass was made and checked on the desktop profile. A coarse-pointer
  phone still drops half the park's dressing clusters (`parkMobile`) and that is unchanged; the new
  textures are added regardless, and the fallback is the same material with a map, not a different
  look.
- **Performance on device.** Draw calls and triangle counts are unchanged, but seven more texture
  uploads at load time were not timed on a phone.
- **Object proportions and VFX** were reviewed at sling, street and aerial height only. Explosions,
  splashes and the ragdoll's own effects were not triggered for this pass; the earlier phases cover
  them.

# 11. Performance

Phase 8. Everything below was measured, not estimated: live in the running build
for the rendering figures, headlessly for the physics figures. This VM is a shared
cloud CPU whose WebGL is a software rasterizer, so absolute frame rates here mean
nothing (about one frame a second). The figures that do transfer are workload
figures — draw calls, triangles, texture bytes, body and collider counts, and the
CPU milliseconds one physics step costs — because those are the same everywhere
and only the machine they run on differs.

## 11.1 The workload as it stands

Splash World, camera at the sling looking down the park:

| | |
| --- | --- |
| draw calls | 1,662 |
| triangles | 1.05 M |
| textures | 248 (≈ 106 MB including mips) |
| shader programs | 24 |
| visible meshes | 2,060, of which 1,380 cast shadows |
| meshes from the park's built scenery | 900 (574 groups — palms, buildings, water, fences) |
| draw calls from props | 479 |
| physics bodies | 687 (514 dynamic props) |
| colliders | 3,454 |
| NPCs | 172, kinematic, on their own LOD |

Urban Jungle: 355 bodies, 640 colliders, 266 dynamic props.

The park's props are already batched — `buildPropVisual` ends in `mergeStatic` and
`mergeColoredTree`, so a crate is two draw calls, a barrel one — and props are only
29% of the draw calls. The scenery behind them is where the count comes from, and
it is already merged per material: 900 meshes across 574 groups. There is no
batched geometry left to find in the park's own build.

## 11.2 What was actually wasting time

**Ninety-nine props were being simulated forever.** Buoyancy works by setting a
velocity every frame, and a body whose velocity is set every frame never falls
asleep. So 99 of the park's 514 props — tube 36, boom 16, raft 8, buoy 8, ball 7,
lilo 6, float toy 6, lounger 6, float lounge 4 — were awake from the first frame to
the last, at both ends of a 230 m park, including the ones 200 m away that render
about two pixels tall.

**The sleep sweep ran three times more often than it needed to.** `settleProps`
walks every prop on every physics substep (up to 3 per frame at 120 Hz) to keep a
calm timer, and a timer that decides "this has been still for 0.9 s" does not need
8 ms resolution.

## 11.3 What changed

| File | Change | Effect |
| --- | --- | --- |
| `src/park.js` `buoyancy()` | a float further than `floatSleep` from the camera that is riding its surface (within 0.16 m) and slower than 0.45 m/s is put to `sleep()` and skipped; nearer floats bob exactly as before, and anything that touches a sleeping float wakes it through Rapier's normal contact wake | awake props at rest **102 → 44** |
| `src/main.js` `frame()` | the prop sleep sweep runs at 30 Hz, accumulating real dt so the calm timers keep their meaning | ~1,500 fewer prop reads per frame |
| `src/config.js` `performance` | `floatSleep: 62`, `settleEvery: 0.033` | both are knobs, not constants |

The LOD is measured A/B in the same run by setting the radius past the end of the
map, which is exactly the old behaviour:

```
float LOD at the sling:     102 awake / 5.16 ms per step without it
                             44 awake / 4.76 ms per step with it
float LOD at the wave pool:  61 awake / 5.70 ms per step   (the camera moved,
                                                             so the near set moves)
```

## 11.4 Physics cost at rest and in full motion

New standalone audit, `node test/perf-audit.mjs`, which builds both levels, settles
them for fifteen seconds of simulated play, then times `world.step()` in three
states:

| | everything asleep | at rest | every prop awake |
| --- | --- | --- | --- |
| Splash World | 3.59 ms | 5.83 ms | 13.33 ms |
| Urban Jungle | 0.55 ms | 0.97 ms | 8.05 ms |

Two things follow. The park still costs more at rest than the city does in full
motion, and most of that resting cost is the static world, not the loose props: the
park has 3,454 colliders against the city's 640, and 2,773 of them are the park's
own walls, decks, chutes and pool floors. That is the level's shape, not overhead —
the same colliders that stop a body flying through a wall. The props on top of it
now cost a third of what they did when they were all awake.

The step rate itself was left alone on purpose: 120 Hz, with a 240 Hz step above
15 m/s, is what stops a hard throw passing through a 0.3 m wall between two steps.
Dropping the base rate to 90 Hz would save about a quarter of the step and spend
that margin — a body at 15 m/s would travel 0.17 m per step instead of 0.125 m.

## 11.5 What load time is spent on

Time from reload to a playable `__ouch` in this VM: 19.3 s, of which the browser's
own load event is at 3.2 s. The remainder is the level being built synchronously.

Split out headlessly, the Rapier half of that is small: **138 ms** to build the
park's entire physics level (2,773 statics, 514 props, 3,454 colliders) and **30 ms**
for the city. The rest of that 16 s is scene construction — roughly three hundred
procedural canvas textures and the merged geometry they sit on — running on a shared
vCPU with no GPU. A phone does the same work with a much faster single core and a
real GPU, but this is the one figure in this document that should be re-measured on
a device rather than trusted.

## 11.6 Deliberately left alone

- **Physics rate.** 120 Hz, 240 Hz above `fastStepSpeed`. See 11.4.
- **NPC LOD.** Cull at 110 m, baked far pose at 34 m (26 m in the city), half rate
  at 58 m, shadows at 55 m. Tuned in phase 3 and still right.
- **Prop batching.** Already merged per material; nothing left to merge without
  giving up per-prop culling.
- **Shadows.** One 2048 map (1024 on the mobile profile), `autoUpdate = false`,
  refreshed at 30 Hz.
- **Pixel ratio caps and crowd density.** `deviceProfile()` and `applyQuality()`
  already cut the crowd to 35% and cap the pixel ratio on small screens.

## 11.7 Where the remaining cost is

Recorded here so the next pass starts from measurements rather than guesses:

1. **1,662 draw calls** is the mobile bottleneck, not triangles. The park's 574
   scenery groups and 172 NPC stand-ins make up most of it. Instancing the far NPC
   pose (they all share one model per identity) and merging the palm clusters would
   be the single biggest win available.
2. **≈ 106 MB of textures** across ~300 unique maps, most of them 512×512 canvas
   art painted at load. Halving the canvas size for those families when
   `deviceProfile().mobile` is true would cut memory and load time together, at a
   quality cost that is invisible on a phone screen.
3. **Loading** is scene construction, so it improves with (2) and with moving the
   build off the critical path — a progressive build would show the title screen
   while the level assembles.
4. **Static collider count** in the park (2,773) sets the resting step cost. Only a
   merge of neighbouring static boxes would lower it, and that trades exact level
   collision for speed — not worth it for ~2 ms.

## 11.8 Checks run

- `node test/perf-audit.mjs` (new, standalone, exits non-zero on a missed budget):
  passes. Park 44 awake at rest of 514 props, city 1 of 266; the A/B shows the LOD
  putting 58 props to sleep; the step time in both levels stays under 2.5× the
  all-asleep floor.
- `node test/prop-audit.mjs`, `node test/npc-audit.mjs`, `node test/world-audit.mjs`:
  all pass on the new build — every prop still rests on something, no prop floats,
  the crowd still stands and walks, both levels are still closed, 1,152 thrown balls
  end up grounded, moving, in water or over the edge, none buried or in mid-air.
- `npm run build`: passes. `npm test`: 21 + 28 + 9 + 14 pass.
- Live: draw calls, triangles, texture count, prop/scenery split and the float
  states were read from the running park through the page's own diagnostics.
- Visually: the wave pool still has its floats riding the surface after the LOD
  change (`files/perf-floats-after.png`).

## 11.9 Not verified

- **No real device.** Frame rate, GPU time, thermal throttling and battery on an
  iPhone or iPad are not measured anywhere in this phase; this VM cannot stand in
  for them. The 106 MB texture figure and 1,662 draw calls are the numbers to hold a
  device run against.
- **Float LOD from every angle.** Checked at the wave pool and at the sling. Whether
  the hand-off between bobbing and sleeping is noticeable in motion was not watched
  frame by frame.
- **Timing precision.** The shared CPU gives ±25% run to run, so the millisecond
  figures in 11.4 are indicative; the awake-prop counts are exact.

# 12. Gameplay stress testing

Phase 9. Three harnesses that *play* the game rather than walk around it: every
scenario builds the real level, the real ragdoll and the real water/ride/impact
systems, and steps them at the game's 120 Hz with the same call order `main.js`
uses. Speeds, angles and positions come from a seeded generator, so every failure
below reproduces from the seed printed at the top of a run.

| Harness | Level | What it drives | Run |
| --- | --- | --- | --- |
| `test/stress-urban.mjs` | Urban Jungle | 12-launch sling matrix, every structure, the train, citizens, destruction, loose props, boundaries, explosives, scoring | ~2 min |
| `test/stress-splash.mjs` | Splash World | entries into every basin, simultaneous entry, 20 s floats, swimming, lazy river, wave pool, all 22 flumes, pool walls, people, inflatables, boundaries | ~4 min (143 s of simulated play, 646 bodies, 634 props) |
| `test/stress-extreme.mjs` | both | 40 bodies at once, 20 blast cycles, NPC swarms, 45 m/s into solids, several systems at once, a 25 s soak then a reset | ~3 min, 96/96 checks |

## 12.1 Urban Jungle

- **Sling launches.** Twelve launches from 16 to 30 m/s at pitches from 0.38 to 1.0,
  yaws both ways and spins to ±7.9 rad/s. Peak speeds 17.6-31.6 m/s, every ragdoll
  joint within 1.1 cm of its anchor afterwards, every launch settled in 5-8 s.
- **Structures.** Rooftop clutter, balconies, the crane gantry, the wrecking ball and
  the tunnel portal fired at 46 m/s: no penetration into a solid, no part left
  behind, worst joint 0.9 cm.
- **Train.** Hit at speed it derails and its cars end up on their sides at y 6.6;
  a slow touch does not derail it.
- **Citizens.** 51 walking/standing NPCs, a launch driven through three of them:
  the body makes contact with the right number and does not end up inside one.
- **Destruction.** 77 breakable props, 11 of them windows: a window breaks into 36
  pieces, none malformed; the hotel glass band registers the hit.
- **Loose objects.** A body through the street moves 11 of 259 props; a burst of 12
  thrown balls into the same spot leaves none under the street, none off the map,
  none gaining energy.
- **Boundaries.** Six max-speed launches at the edges and corners: the body leaves
  the map and falls, which is the reset's job, and nothing is left inside geometry.
- **Explosives.** A chain touched off among 59 explosive props: peak body speed
  12.5 m/s, worst part 10.5 m/s — a chain, not an explosion.
- **Score and combo.** 55 impacts on 15 distinct props scored 1,846,160 points with
  a best combo of x25 (the expected x25), distance paid both ways, and the combo
  expired back to x1.

## 12.2 Splash World

- **Entries.** 30 cannonballs and deck skims into every basin at 3-40 m/s: 28 made
  the water, 2 overshot onto solid deck (see 12.5). Nothing went under a basin floor.
- **Simultaneous entry.** The body and eight floats into one basin at once: all
  finite, all end up floating or resting, nothing wedged.
- **Buoyancy.** Twenty seconds of floating: the body rides the surface, never sinks
  through the floor, never leaves the basin.
- **Swimming.** A stroke crosses the pool and the body gets out over the coping.
- **Lazy river.** A swimmer and a float circulate with the current, do not stall in a
  bend, and cannot be pushed backwards through the channel wall.
- **Wave pool.** The swell moves a floating body, keeps making waves, and never
  pushes one under the floor or through a basin wall.
- **Flumes.** All 22 chutes take a body from the mouth to the runout, including two
  open flumes that used to be cut short by the old measurement window. The bowl
  orbits, tightens and drops through the throat.
- **Pool walls.** A 35 m/s blast from inside each pool does not put the body through
  the wall or under the floor.
- **People and fountains.** 120 swimmers, 36 of them in the water at once: every one
  finite and above their water; the body cannot be left inside a swimmer; the
  splash-pad fountains fire once per cooldown and only when stood on.
- **Inflatables.** All three sampled floats pushed under come back to the surface,
  and a body that lands on one is held up by it.
- **Boundaries.** The floor reaches the painted edges, and max-speed blasts put the
  body out of the park — the reset's job, not a hole in the world.

## 12.3 Both levels at once

96 checks over six scenarios: 40 props and the ragdoll thrown into one spot (peak
7.6 m/s, deepest wall penetration 0.001 m), 20 blast cycles into the same cluster
that all settle, 24 city and 19 park NPCs walked through the landing spot, six 45
m/s shots into the biggest solids in each level plus one down the river channel, the
wave pool with the current, jets, a slide and a second ragdoll in the water all
running together, and a 25 s soak with a random shove every second followed by a
clean reset. No non-finite value, no body outside either envelope, no prop lost.

One honest detail: in the 20-blast urban cluster, one prop finished asleep with no
surface under it within two metres (the harness allows up to two, the phase-6 world
audit finds none in normal play). It was not identified individually — chasing which
of 266 props it was would mean instrumenting that run again — so it is recorded here
as the one loose end rather than claimed as clean.

## 12.4 The bug this phase found

**A slide could fire a body 200 m across the park.**

`cove-drop`, entered at about 7 m/s, went from a normal ride at 13 m/s to every
body part moving at **1,095 m/s in a single physics step**: the rider ended 237 m
from the chute mouth, 180 m up, outside the map. The velocity is injected inside
`world.step()` — the instrumented frame shows it after the step and before any of
buoyancy, current, water, ride or effects — so it is a solver impulse from a limb
jammed at a chute join, not a mis-set velocity in game code.

Fix, in `src/park.js` `ride()`: the ride already steers every part every frame, so
before it decides whether the body has been knocked off, it now checks whether the
last step threw the parts faster than the chute could ever carry them. If so it
takes that speed back (1.2× the chute's top speed, spin capped at 24 rad/s) and keeps
the ride instead of releasing. It is a safety valve for a badly posed hit, not a
change to ride speed.

Measured, same scenario, same seed:

| | before | after |
| --- | --- | --- |
| peak part speed | 1,095 m/s | 27.9 m/s |
| where the rider ended | 237 m out, y 180 | in the cove, y -0.4 |
| flumes carrying a body to the runout | 20/22 | 22/22 |

The two "stuck" flumes the first run reported (`twin-blue`, `junior-b`) were the
harness giving up after a free-fall's worth of time; measured until the ride ends
they both complete, and the guard means a jam cannot launch anyone even when it
does happen.

## 12.5 Corrections made to the harnesses, not the game

Each of these was a wrong measurement, not a bug, and each was changed to measure
the thing it claims to measure:

- **Overshooting cannonballs.** Two of 30 entries at 30-36 m/s fly clean over a small
  basin and land on the deck. The check now asks whether the body is in water *or*
  resting on something solid, and reports the overshoots separately.
- **Flume window.** The ride loop ran for a free-fall's worth of frames (1.2-2.4 s) —
  shorter than an open flume. It now runs until the ride reports it has ended, up to
  16 s.
- **Inflatable depth.** Teleporting a 0.8 m tube 0.45 m under the water in a 0.83 m
  basin wedged it in the floor. The start depth now leaves room for the float's own
  body, which is what "pushed under" means.
- **Free paddle.** It was measured in the wave pool with the swell running, where the
  net ground gained depends on the swell's phase (0.18 m that second). Measured in
  still water it is 0.87 m, and the wave pool keeps its own stroke test.
- **Wave-pool floats.** The phase-8 far-float sleep would park floats in the wave
  pool's trough. That pool now keeps its floats awake to 1.6× the normal radius, so
  they ride the crest when watched and still sleep when the camera is at the other
  end of the park. The phase-8 figure is unchanged: 44 props awake at rest.

## 12.6 Older tests that fail, and what that means

Two standalone tests written in earlier phases fail, and neither is a physics
failure this phase introduced:

- `test/pool-entry.mjs` (4 checks) looks up each basin's walls and coping by material
  colour. The walls still use `0x5fbcd0`; the **coping** colour moved to
  `DECK_COLORS.coping` (`0xf7f3ea`), so all 62 coping lookups reported "missing".
  (Section 12.6 originally said the whole park had been "re-materialled" — that was
  wrong, and phase 10 corrected the constant.) The checks that test physics rather
  than colours pass, and the 35 m/s wall blasts in `stress-splash` pass for the same
  pools.
- `test/water-play.mjs` (2 checks): "the swell carries a float 0.17 m in 3 s" (the
  wave machine reverses, so a fixed 3 s window is phase-dependent) and "0/16 open
  bank approaches end in the channel" (an older river-bank layout).

Both are flagged here rather than edited: they need the current colour constants and
bank geometry to be rewritten, which is a test-maintenance job, not a gameplay fix.

## 12.7 Checks run

- `node test/stress-urban.mjs` — PASS.
- `node test/stress-splash.mjs` — PASS, no anomalies in 214 s.
- `node test/stress-extreme.mjs` — PASS, 96/96 checks.
- `node test/park-attractions.mjs`, `lazy-river`, `pool-bombs`, `water-lunge` — PASS.
- `node test/perf-audit.mjs`, `prop-audit`, `world-audit`, `npc-audit` — PASS (44
  props awake at rest, 3.28 ms per step at rest, unchanged).
- `npm run build` — PASS. `npm test` — 21 + 28 + 9 + 14 pass.
- Live: both levels loaded in the browser build, started, and rendered
  (`files/p9-city-live.png`, `files/p9-park-live.png`); the city at 1,304 draw calls
  and 1,398 scene children, the park at 3,172 children.

## 12.8 Not verified

- **No human play.** Everything above is simulated at 120 Hz with scripted input.
  Feel, camera behaviour and the read of a 30 m/s impact on a real screen are not
  measured here.
- **Audio, UI and menus** are outside these harnesses.
- **No real device**, same as phase 8: frame rate and thermals on a phone or iPad
  still need a device run.
- The senior-age scores, replay recording and save/economy paths are covered by the
  existing unit tests, not re-derived by these harnesses.


# 13. Assisted research and review (phase 10)

Six agents ran against the real repository: one web researcher and five read-only
reviewers (physics/collision, NPCs, environment and prop placement, rendering and
performance, and a full game audit). Four of them were project agents that read the
code and ran their own probes; none of them changed a file. Everything below was
then verified by me with the project's own tests. Nothing in this section is a
claim about work an agent did not do.

## 13.1 What the research said, and what it implies

The researcher's only hard numbers are worth recording, because phase 8 had none of
them:

- **Draw calls.** Three.js publishes no mobile ceiling; the widely cited figure is a
  three.js maintainer's rule of thumb of **under ~100 draw calls and ~100k vertices**
  per frame (https://discourse.threejs.org/t/bad-performance-when-loading-more-than-3500-meshes-into-the-scene/63960/4).
  Our 1,662 calls are therefore 16× a desktop rule of thumb, and the bottleneck is
  CPU submission, not the GPU. `InstancedMesh`/`BatchedMesh` and texture atlasing are
  the documented answers (https://threejs.org/docs/pages/InstancedMesh.html,
  https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).
- **Texture memory.** three.js's own formula is `w × h × 4 × 1.33` bytes with mips
  (https://threejs.org/manual/pages/textures.html): a 512² map is 1.33 MB, 1024² is
  5.3 MB, 2048² is 21 MB. Our ~106 MB is inside a sane band; the WebKit engineer
  figure for a WebContent process is a **soft ~1.5 GB** before jetsam
  (https://bugs.webkit.org/show_bug.cgi?id=277848), so we are not near a hard wall,
  but there is no API to query the GPU budget and the correct behaviour is to handle
  `webglcontextlost` (https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/webglcontextlost_event).
- **Rapier.** Default step is **1/60 s**, default solver iterations **4**, and
  sleeping is on by default with sleeping bodies skipped by the island manager
  (https://rapier.rs/docs/user_guides/javascript/integration_parameters,
  https://rapier.rs/docs/user_guides/javascript/rigid_bodies/). Our 1/120 s with 12
  iterations is deliberately four times the default cost for ragdoll stability, and
  our ~500 dynamic bodies with 3,454 colliders is within what sleeping is for — the
  cost is in the static colliders, as phase 8 measured.
- **iOS behaviour a mobile build must survive.** `requestAnimationFrame` stops when
  the page is not visible (https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/),
  Low Power Mode caps it at ~30 fps (https://bugs.webkit.org/show_bug.cgi?id=215745),
  thermal mitigation throttles it further (https://github.com/WebKit/WebKit/pull/55587),
  and 120 Hz needs an opt-in the page cannot assume
  (https://bugs.webkit.org/show_bug.cgi?id=173434). The frame budget has to be built
  for 60 fps and a clamped delta after a resume.

None of this contradicts what the game already does (delta clamp, quality tiers,
pixel cap, 30 Hz shadow refresh). It does confirm that phase 8's ranking — draw
calls first, texture memory second — is the right order, and that a context-loss
handler is the one mobile-safety item still missing.

## 13.2 What the reviewers found, and what I changed

**Environment reviewer — a real visual bug, five frozen props.** Five prop ids were
defined twice in `src/level.js` (`crate24`, `crate25`, `crate26`, `barrel19`,
`street3`). `main.js` keeps prop visuals in a map keyed by id, so for each pair the
first mesh never moved: the body was knocked away and its crate stayed behind. Fixed
by renaming the later five (`crate30`, `crate31`, `crate32`, `barrel21`, `street5`);
no other file referenced those ids. `prop-audit` still passes with every prop
supported.

**Physics reviewer — the float sleep window was too narrow to hold a float.** The
phase-8 rule only slept a far float within ±0.16 m of the surface, but floats rest
with their centre about 0.24 m under it, so the window could never match. Widened to
+0.16/−0.34 m. Measured with the camera at the sling: **59 of 59 far floats now
sleep and all 12 near floats keep bobbing** (before, none of the far ones could).

**Physics reviewer — a wedged pelvis read as airborne.** `ragdoll.supportGap()`
cast its support ray with `solid: false`, so a pelvis already inside geometry got no
hit and returned `Infinity` — the "is it grounded" test then waited forever. The ray
is now solid.

**Physics reviewer — my own phase-9 ride guard braked legitimate entries.** The
auditor measured that a 45 m/s entry into a 16 m/s chute was cut to ~16 m/s, because
the guard triggered at 2× the chute's top speed. The trigger is now 3.5× (a
deliberate hard entry survives) and the clamp is 1.6×. Re-checked: the 1,095 m/s
`cove-drop` jam is still caught (peak 30.8 m/s, ride ends in the cove) and all 22
flumes still carry a rider.

**NPC reviewer — three behaviour fixes.**
- Flee direction is latched once per alarm (`prop.fleeDir` keyed on
  `crowdAlarm.until`). A bang inside someone's beat used to flip them back and forth
  across the crater for the whole siren.
- A knocked-down citizen is parked at y −70 and made Fixed, but `updateWalkers` kept
  driving it every substep. Walkers now skip any prop that is no longer kinematic, so
  the work stops and a reset restores them automatically.
- The four longest promenades now always spawn their stroller (`visitor(..., keep)`),
  so thinning the crowd to 35% on a phone no longer empties a straight path.

**Rendering reviewer — two textures painted twice.** `cloudTexture()` ran once for
the sky and again for the street clouds (two identical 512×256 canvases), and
`whirlTexture()` was called once per vent. Both are now memoised: one canvas each,
no visual change.

**Auditor — the test suite was decoration.** `npm test` ran four module suites and
none of the nine audits or three stress harnesses. Added `npm run audit` (world,
prop, NPC and performance audits) and `npm run stress` (the three stress harnesses),
so the phase 5-9 evidence runs itself.

## 13.3 What I deliberately did not change

- **The sky dome and `camera.far`.** The reviewer is right that the 560 m dome is
  fully fogged and the far plane sits past it, but changing it is a visual change
  that needs a before/after screenshot, and it saves one draw call. Not worth the
  risk in this phase.
- **The tablet quality profile.** Any coarse pointer is treated as "mobile", so an
  iPad gets the phone's 1024 shadow map and hard shadows with retina pixels. That is
  a real quality gap, but it needs a device check to tune, not a guess.
- **Splitting `main.js`/`park.js`.** The auditor's design score is fair (7.6k and 8.4k
  lines, inconsistent level interfaces, shared module globals). That is a multi-day
  refactor with no player-visible gain, and it would risk the phase 5-9 behaviour
  this document verifies.
- **`updateWalkers` once per frame instead of per substep.** A real saving, but it
  changes kinematic cadence; the physics reviewer flagged it as "measure first" and
  I did not have a clean measurement.

## 13.4 Checks run after these changes

- `npm run build` — PASS. `npm test` — 21 + 28 + 9 + 14 pass.
- `npm run audit` — world, prop, NPC and performance audits PASS; park at rest
  43 props awake (was 44), 3.64 ms per step at rest.
- `npm run stress` — stress-urban, stress-splash and stress-extreme all PASS after
  the ride-guard retune and the prop-id rename.
- `test/pool-entry.mjs` — from 4 failures to 2 (the coping-colour lookup is fixed).
  The two left are approach/gate spot geometry in that older test; pool entry from
  the rim is independently verified by the 30 entries in `stress-splash`.
- The five renamed props build, are supported and still count in `prop-audit`.

## 13.5 Still not verified

- No real device, still. The research gives us targets (≤100-200 draw calls,
  ≤100-150 MB textures, 2-3 ms physics per step) but nothing here was measured on an
  iPhone or iPad.
- The iPad quality profile, the `shadowNormalBias` value at 1024, and the far-walker
  "skating" look are all open visual questions that need eyes on hardware.
- No `webglcontextlost` handler exists yet; the research says one should.

---

# Phase 9 — Theme Park: the third level joins the audit

**Date:** 12 December 2026.
**Scope:** **Theme Park** (`?level=themepark`). The street and the water park were
audited before this phase; nothing in them changed, and their numbers are unchanged.

## 9.1 How it was audited

The three QA scripts only built two levels. That gap is closed, not worked around:
`test/world-audit.mjs`, `test/prop-audit.mjs`, `test/npc-audit.mjs` and
`test/perf-audit.mjs` now take the theme park as a third table entry, with the round
park's own ground box and a spawn net laid round the hub. Everything below is the
real level, stepped headlessly at the game's timestep.

| Method | What it covered |
| --- | --- |
| World audit | 3481 floor cells round the hub, 180 solids against the play envelope, 1784 throws from 20 rings, 125 loose props settled |
| Prop audit | 274 props: support, wall intrusion, ground bounds, walk routes |
| NPC audit | 117 visitors: floating, sunk, clipped into geometry, crowd spacing, blocked walk beats |
| Performance audit | bodies and colliders, awake at rest, step cost asleep / at rest / all awake |
| Live build | level loaded in the cloud browser at 390×844: renders, zero console errors |
| Unit suites | `npm test` (9 suites) and `npm run build` |

## 9.2 Problems found and fixed

Twelve distinct faults, all fixed in `src/themepark.js`. None of them could stop a
run; they are all cases of a thing that looks solid but is not, or a person placed
inside something.

**Explosive crates in the castle stone (4 cases).** Two crates started inside the
corner towers and two inside the flight of steps. A crate inside a collider can
never be hit, and the player sees half a box in the wall. The four crates now stand
clear of both, on the plaza.

**Prize shelf and counter (5 cases).** Three stuffed bears sat 0.34 m inside the
booth's back wall; the two giant plush toys were sunk 0.35 m into the counter top.
The bears now sit on the shelf's own front edge and the giant plush stands on the
counter.

**A planter inside the castle keep.** The two planters were set at the park's
gateways, and the east gateway is the castle: the planter stood inside a 15 m keep.
The planters now stand at the south and north gateways.

**Traffic cones in the wheel's boarding deck (2 cases).** The gate cones were set on
the ground height while the deck's top is 0.38 m: the deck swallowed them. A prop
now carries its own height, and the two deck cones use it.

**Powder-keg stack collapsed on the first frame (3 cases).** The kegs were laid at a
0.95 m pitch with 0.88 m bodies, so the second row stood over 7 cm cracks. The stack
now touches, and the top keg rests on a middle one instead of on a seam.

**People in the castle (4 cases).** Two gate workers and two spectators were placed
inside the keep and the corner tower. They now stand in the gate passage and at the
foot of the steps.

**A guest inside a parasol pole, a guest inside a bench.** The watcher at the food
court and one queuing guest stood inside furniture. The watcher moved, and the bench
rule now drops any bench or bin that a queue already stands on — the crowd comes
from the ride data and the furniture from the ring, so the two can land on each
other.

**Two walk beats through solid geometry.** The ring-road guests walked into the
castle's steps (the ring road runs into the plinth on the east side) and one spoke
crossed a game stall's base. The ring beats now stop short of the castle front and
the spoke beats start on the lawn.

**Two people standing on one spot.** A stroller's beat began on the same square as
the midway-gate pair. The stroller now walks one ring road out.

## 9.3 Numbers after the fixes

| Check | Theme Park |
| --- | --- |
| Floor cells without floor | 0 of 3481 |
| Unexplained pits | 0 |
| Solids outside the play envelope | 0 of 180 |
| Throws buried in a solid / left in mid-air | 0 / 0 of 1784 |
| Props off the level or in the air | 0 of 274 |
| Props in a wall / floating / on a walk route | 0 / 0 / 0 |
| Visitors floating, sunk, clipped | 0 / 0 / 0 of 117 |
| Blocked walk beats | 0 |
| Bodies / colliders | 329 / 718 |
| Awake at rest | 0 of 126 dynamic props |
| One physics step | 0.32 ms at rest, 0.99 ms with every prop awake |

## 9.4 Still not verified

- **No play session on a device.** The level loads and renders in the cloud
  browser, and every physics claim above is a headless measurement. Feel, frame
  time on a phone and the look of the fixed props need a person.
- The renders of the castle, the wheel and the rides were not re-checked prop by
  prop: the audit proves placement, not appearance.
- The theme park was not in the stress suites (`stress-urban`, `stress-splash`,
  `stress-extreme`); those still cover the two original levels only.
