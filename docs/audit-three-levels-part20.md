# Part 20 — audit of all three levels, and the comparison with PAIN

This is a measured audit, not an opinion piece. Every number below came from a
headless build of the real level with the real physics world, or from the running
game. The new `test/interaction-audit.mjs` produced the counts and the maps; the
older `world-audit`, `prop-audit`, `npc-audit` and `perf-audit` produced the rest.

Run them with `npm run audit`.

---

## 0. PAIN, and what made it work

PAIN (Idol Minds, PSN, 29 Nov 2007) was a Havok ragdoll sandbox: load a character
into a slingshot, fire it into a city, and score the damage. Research sources are
listed at the end. The design lessons that matter here:

| What PAIN did | Why it worked |
|---|---|
| One **Downtown** sandbox with four layouts (PAINdemonium, Aftermath, Block Party, Demolition) | Familiar ground, new toys; a second launcher point changed the whole game |
| **Dense prop ecology**: dumpsters, mailboxes that explode, vending machines that spill, pipe stacks, water tanks, plate glass, scaffolding, girders, a bowling alley, a construction site, a subway line | Every landing had something within a body length to touch |
| **Chain reactions**: the documented cascade — pipes roll off a roof, crush a water tank, the tank falls on the elevated rails, the rails collapse, the train derails, cars pile in, one big explosion | The player caused it, did not script it; the game was built to make cascades likely |
| **Grab and throw** in flight: snatch a mime out of the air, ride a police car, hang from a girder | Gave the player agency after the launch, when they had none by design |
| **Ooch** (a refilling nudge while still moving) plus Super Ooch | Kept a run alive and rewarded momentum |
| **Score = self damage + world damage, with multipliers**, plus named comedy feedback | Rewarded destruction itself, not just distance |
| **Poses** held for two seconds, plus body-part-specific yelps | Cheap comedy; almost free to author |
| **Replay always recorded**, with a free camera and slow motion | Let the player find the cascade they missed |
| **Modes on top of the sandbox**: Mime Toss, Spank the Monkey, Fun With Explosives, HORSE, Bowling, Darts, Fortress | Reused the same geometry for a different verb |
| **Amusement Park** DLC added a roller coaster you can be run over by, exploding barrels, mascots, teddy bears that dance | A themed level is a set of new verbs, not new paint |

What reviewers criticised: **one launch point** (A.V. Club: players' "ability to
explore and create their own 'lines' is severely limited"), **repetition**, a
**frustrating camera**, an **opaque ooch meter**, and thin content for the price
(IGN 6.8: "one map that has the same routine every time you reset it"). The
lesson for OUCH is the opposite of its strength: OUCH already gives the player a
free aim, a living city, three levels and a story, so it must not become a
one-loop toy.

---

## A. URBAN JUNGLE

### What is there (measured)

| | |
|---|---|
| Loose props | **324** (was 289) |
| Explosives | **63** (was 60) |
| Breakables | **93** (was 69) |
| Props that move when hit | **193** |
| People | 51 |
| Vehicles | 10 parked, plus live traffic and the elevated train |
| Dynamic bodies / colliders | 378 / 692 |
| Physics step | 0.35 ms asleep, 2.34 ms with every prop awake |

### Audit

- **Level design.** A single east–west street between two rows of shops, a
  junction, a plaza with a fountain and a stage, a basketball court, a hotel with
  a rooftop pool, a fenced construction yard, a pier and the sea. Linear but with
  a genuinely different place every 20 m — this is the level's strength.
- **City atmosphere.** Good: brick facades with painted windows, fire escapes,
  awnings, shop signs, a lit elevated station ("UNION STREET / DOWNTOWN LINE"),
  clouds, a sea horizon. The street reads as a place.
- **Density.** 11.7 hit-able things per occupied 16 m cell. The densest of the
  three levels.
- **Props.** 30 kinds, crates and barrels leading. All categorised by weight, all
  shovable, all with their own grip and bounce.
- **Explosives.** 63, in three families (crate, canister, fireworks), plus the
  fountain charges, the propane tanks and the shop bombs.
- **Destructibles.** 93: crates (wood, 7 pieces), barriers (panel, 4 pieces) and
  scored glass panes on the shops, hotel and block (tiled shards).
- **NPCs.** 51, all standing on something, none floating, none clipped.
- **Traffic and train.** Two lanes of cars that stop at the crossing, plus the
  elevated train. Both are kinematic and cannot be derailed, which is a
  deliberate limit (a train that leaves its rails would break the level).
- **Buildings, rooftops, tunnels, balconies.** Shops are enterable shells with
  breakable windows; the hotel has a lobby, a roof pool and a chute; the yard has
  scaffolds; the pier has a shed. The **roofs were the weak point**: nothing sat
  on them, and a full pull peaks near 14 m, so the middle of every arc was empty.
- **Collision and physics.** `world-audit`: 624 throws, 0 buried, 0 in mid-air,
  0 off the map. Every solid is inside the envelope.
- **Sling positioning.** At the near end of the street, aimed down it. The whole
  level is in front of the player; a missed launch still lands in play.
- **Long combos.** Good: the street is long, props are stacked, explosives are
  spread along it, and the bounce/roll systems keep a body alive.
- **Audio and lighting.** Street bed, traffic, crowd, shop hum; warm lamps at
  night, cool sky. The lighting is the best of the three levels.
- **Textures.** Hand-painted canvas textures (brick, paving, shopfronts, sky).

### Empty areas found, and what was done

The 16 m grid showed the north and south strips outside the street as empty —
those are outside the block and are meant to be. The real finding was **vertical**:
of 350 hit-able things, **5 sat between 2 and 8 m** and **none between 8 and 20 m**.

- **Change: rooftop dressing.** Every shop now carries a stack of three crates and
  a barrel on its roof; two shops (hardware and books) carry an **explosive
  crate** on the roof, so a hit at height takes the stack and rains it on the
  street. The hotel's roof has a service corner — three crates, a barrel and an
  explosive — in the clear area east of the pool.
- **Result:** 35 things now sit at 2–8 m and 8 above 20 m, and the city gained 35
  props and 24 breakables.

---

## B. WATERWORLD (Splash World)

### What is there (measured)

| | |
|---|---|
| Loose props | **534** (was 514) |
| Explosives | 24 (chlorine barrels, pool bombs, depth charges) |
| Breakables | **37** (was 17) |
| Props that move when hit | 382 |
| People | 172 |
| Dynamic bodies / colliders | 687 / 3,454 |
| Physics step | 2.02 ms asleep, 3.25 ms at rest, 6.77 ms all awake |

### Audit

- **Pools.** Nine: main pool, wave pool, lazy river, the bowl, deep dunk, the
  splash pad and the children's pools. Each has its own surface, floor, coping
  and tint.
- **Water quality.** Animated ripple and scroll on every surface, a flow texture
  running down every flume, a swirl in the bowl. Water is drawn at the pool's own
  height, so a body enters at the right place.
- **Lazy river.** A real channel with its own path; a body in it is carried along
  the river's direction and boosted at the flume mouths. Unchanged.
- **Wave pool.** Its own swell: buoyancy plus a push that shoves the body with the
  wave. Unchanged.
- **Ordinary pools.** Buoyancy only, no current. Unchanged — verified by
  `test/pool-entry.mjs`, `test/water-play.mjs`, `test/lazy-river.mjs`,
  `test/drift.mjs`, `test/water-lunge.mjs`, `test/pool-bombs.mjs`, all passing.
- **Slides.** Six flumes with their own geometry, a rider that follows the chute,
  and a splash at the end. The slide tower is the level's high point.
- **Buoyancy and directional movement.** Three water systems are kept separate in
  code (pool lift, wave push, river current), so a change to one cannot leak into
  another.
- **NPCs.** 172 — the largest crowd, placed at the queues, decks and the pool edge.
- **Props.** 34 kinds: loungers, tubes, balls, towels, rescue gear, food, coolers,
  soda crates, ladders. The richest prop ecology of the three.
- **Explosives.** 24, including one depth charge in every pool so no pool can trap
  a body.
- **Concessions.** A food court with counters, tables, parasols and 25 individual
  food items that can be knocked off the counters.
- **Collision.** `world-audit`: 1,152 throws, 0 buried, 0 in mid-air, 391 in water
  (correct), 7 off the map over the far fence (the sea).
- **Environmental detail.** Palms, palms on the terraces, signage, bunting,
  changing huts, showers, the lighthouse, a distant hill line.
- **Audio.** Pool noise that rises with the wave, splashes, the river, the crowd,
  the slides, the gulls.
- **Performance.** The most expensive of the three by design (a full water park
  with 514 dynamic props). Float LOD keeps the floaters asleep when the camera is
  away: 43 awake at rest instead of 102.

### Empty areas found, and what was done

The grid showed the perimeter empty (outside the park). The real finding was
**destructibles: 17**, against 69 in the street. A landing in the water park
rarely broke anything; it was all soft furniture.

- **Change: deck wrecks.** Six deliveries on the promenade — two crates and one
  on top of them, with a barrier beside — at the main pool's east deck, the lazy
  river's bank, the mid promenade, the pool entrance and the north walk.
- **Result:** breakables 17 → 37, loose props 534, and every one rests on the deck
  (`prop-audit`: 0 floating, 0 in a wall, 0 on a walk route).

**The water rules were not touched.** No pool, wave, river or buoyancy number was
changed; the additions are crates and barriers on dry deck.

---

## C. THEME PARK

### What is there (measured)

| | |
|---|---|
| Loose props | **152** (was 136) |
| Explosives | **11** (was 9) |
| Breakables | **30** (was 22) |
| Props that move when hit | **129** (was **0**) |
| People | 157 |
| Dynamic bodies / colliders | 386 / 798 |
| Physics step | 0.34 ms asleep, 0.96 ms all awake |

### Audit

- **Map organisation.** A planned park, not a scatter: a round park of radius 114
  round one hub, five named lands (gate, castle court, midway, ride district,
  haunted hollow), a ring road, and a fence. Every piece is placed inside its own
  land by a table, so a stall cannot appear beside the castle.
- **Entrance.** An arch, ticket booths and the launch pad on the entry court,
  aimed east down the main street at the fountain. The whole park is in front of
  the player.
- **Castle.** A blue-roofed castle with gold spires on the south side, built in
  marked sections that can be taken off with a blast. Its crates stand at the
  foot of the marked walls.
- **Midway.** One street of game booths, food stalls, prize stands, side shows
  (powder kegs, bottle alley), two smash spots and a prize station.
- **Haunted house.** A manor in the far south with its own weather (wind, fog, a
  creak, a scream), a graveyard, a doorway that swallows a flyer and a chimney
  that fires it back out.
- **Ride district.** Big wheel (40 m, 18 gondolas you can ride), a big coaster
  (r 100), a loop coaster, teacups, a drop tower, a volcano with an eruption
  chamber, and the park express train.
- **Other attractions.** A band stage, food trucks that explode when something
  explosive reaches them, a fountain hub, lawns.
- **NPCs.** 157, queuing and walking the boulevard.
- **Dragon.** A green dragon flies a 650 m lap at 30–46 m, breathes fire every
  9–15 s, and can be knocked out of the sky and recovers on its own (part 19).
- **Props, destructibles, collision.** All props solid and resting; 22 breakables
  now 30; `world-audit`: 1,784 throws, 0 buried, 0 in mid-air, 0 off the map.
- **Audio.** Per-ride beds, a crowd, the midway callers, the dragon's own voice,
  the train, the volcano.
- **Lighting.** Dusk: warm strings of bulbs, cobalt roofs, a low moon with a halo
  and a painted distant range (parts 17 and 18).
- **Background scenery.** `distantLand`: hills, mountains, a river, a lake, haze.
- **Performance.** The cheapest level (0.96 ms all awake) because it has the
  fewest dynamic bodies.
- **Replayability.** The best of the three: rides that move, five lands, the
  dragon, the manor, the volcano, the castle sections, the games.

### Problems found

1. **No prop in the park was interactive.** `prepareProp` was never called, so a
   bench or a crate in the park was a dynamic body that only the solver could
   nudge. The same bench in town flew. **This was the single biggest gap in the
   game**: the level that looks the most like an amusement park had the least to
   play with.
2. **Haunted hollow had nothing loose in it** — a whole land, and the one the
   crowd walks to last, with no hit targets at all.
3. **Few explosives** (9) for a park with a volcano, a coaster and a castle.
4. **Clay pots and tins were drawn as crates**, so the smash spots read as a
   delivery, not a stall.

### What was done

- `prepareProp` now runs over every park prop at build. **129 props** are movable.
- The park's own types joined the interactive table: clay pots, tins, bottles,
  beach balls, plush, pool rings, tables and pallets, with real masses.
- **Haunted hollow** gained a stack of three crates by the porch, two clay pots,
  a barrel behind the house, and one explosive crate on the north lawn.
- **Ride district** gained a maintenance corner behind the wheel: three crates, a
  barrel, two cones and an explosive.
- **Midway** gained a delivery stack past the second smash spot with an explosive.
- `pot` and `can` now have their own visuals (a tapered pot with a lip and soil; a
  ribbed tin).

---

## D. OUCH against PAIN

The honest summary: **PAIN is denser per square metre and better at cascades;
OUCH is bigger, more varied and more structured, and was, until this part, less
interactive where it mattered most.**

| Question | PAIN | OUCH, after this part |
|---|---|---|
| How much of the environment is interactive | Almost all of it: nearly every object is a physics body with a bespoke reaction (mailbox explodes, vending machine spills, mime is grabbable) | 324 / 534 / 152 loose props, all shovable and scored; 63 / 24 / 11 explosives; 93 / 37 / 30 breakables. Bespoke reactions exist for shops, glass, the fountain, chimneys, vents, pool bombs, food trucks, castle sections, game booths, the volcano, the dragon, the manor |
| Opportunities for chain reactions | Very high: props are stacked, explosives sit among them, and the trains/cars join in | High and now higher: explosives next to stacks on roofs and decks, prop-into-prop damage, debris that chips other props, traffic, a train, a volcano, food trucks and a dragon that can be dropped on things |
| How satisfying the ragdoll feels | The benchmark: Havok, limbs that flop, ooch to keep moving | A 15-part ragdoll with its own bounce, roll, slide, air pose, ooch/nudge, injuries, scream and slow-motion replay. Different in feel: OUCH's body is lighter and more controllable, PAIN's is heavier and more helpless |
| Environmental comedy | Very high: mimes, a granny on the tracks, a cow mascot, the Hotel Coral Essex sign | High but quieter: named achievements, "OUCH!" callouts, the mime-free world of OUCH has its own jokes — the haunted manor, the dragon, the volcano, the drop tower, the prize toys |
| Objects you can destroy or move | Hundreds per level | 1,457 props across three levels; 884 of them movable, 160 breakable, 98 explosive |
| How the environment supports replay | Four layouts of one map, plus modes and leaderboards | Three levels, story chapters, challenges, a daily venue, a shop, a wardrobe, a comet wheel, five lands in the park. Replay comes from content, not from layouts |
| How interesting the levels are to explore | One city, four moods | Three distinct places with their own weather, sound and rules |
| Enough to hit after the launch | Yes — this is PAIN's core strength | Yes now: 11.7 / 8.6 / 4.5 things per occupied cell. The theme park is still the thinnest, and that is deliberate: it is the most open level, and its density is in rides and people, not crates |
| Unexpected situations | Constant, because everything is a body | Common: chains, topples, the dragon, the coaster, the volcano. Less dense than PAIN |
| Rewards experimentation | Score, multipliers, poses, trophies | Score, combos, named recipes, achievements, injuries, the wheel, the shop |

**Where OUCH should stay different.** PAIN's whole loop is one launch point and a
sandbox. OUCH is a slingshot *game* with a story, three venues, a career and a
shop. Copying PAIN's single-map density would mean removing that structure, which
is a bigger change than this part allows. The right move — and what was done — is
to raise the density and the reactivity of each level without touching its
identity.

**The one thing PAIN has that OUCH still lacks**: a *grab* in flight. OUCH lets a
body steer, ooch and pose, but it cannot pick something up and throw it. That is
a new system, not a level fix, and it is not in this part.

---

## E. What was changed, and what was checked

### Changed

| File | Change |
|---|---|
| `src/level.js` | `ROOF_PROPS`: rooftop stacks on all seven shops, two roof explosives, a hotel roof service corner (35 props, 24 breakables) |
| `src/park.js` | `WRECKS`: six deck deliveries with barriers (20 props, 20 breakables) |
| `src/themepark.js` | `prepareProp` over every park prop; haunted hollow, ride district and midway prop sets; explosive support in `createParkProps` |
| `src/config.js` | the park's prop types in the interactive selection, with real masses |
| `src/props.js` | clay pot and tin can visuals |
| `test/interaction-audit.mjs` | new audit: counts, 16 m grid, height bands, and a shove test per level |
| `package.json` | the new audit added to `npm run audit` |

### Checked

- `npm test` — **76 checks, exit 0**. Includes every water test, so the pool,
  wave, lazy river, buoyancy, drift and pool-bomb rules are proven unchanged.
- `npm run audit` — world, prop, NPC, performance and the new interaction audit,
  all exit 0.
- `npx vite build` — exit 0.
- The shove test proves a prop actually moves in each level: city 0.68 m, water
  park 1.00 m, theme park 0.61 m.
- Seen in the running game: the water park's delivery crates and barrier on the
  deck beside the pool; the city's rooftop stacks behind the elevated line; the
  theme park's yard with crates and clay pots by the manor; the pot and tin
  visuals at a smash spot.

### Not checked

- **Audio by ear.** The cloud browser will not start an AudioContext without a
  gesture. Sound changes in this part are none.
- **A real phone.** The performance numbers come from the headless physics step,
  not from a device's frame rate.
- **Every level, every frame.** I looked at the changed areas, not at all three
  levels end to end after the change.
- **PAIN itself.** All PAIN claims come from the published sources below, not from
  playing the game.

---

## Sources

- Wikipedia, *Pain (video game)* — release, DLC list, character unlocks.
- GameSpot review, 7.5/10 — ragdoll feel, grab, ooch, camera criticism, density
  of destructibles.
- IGN review, 6.8/10 — one map, repetition, replay saving.
- Eurogamer review, 8/10 — the cascade observed in replay, cartoon violence.
- Trusted Reviews — the exploding-crate cascade.
- jeuxvideo.com review — the full pipe/water-tank/train cascade.
- A.V. Club review, C — the single launch point and "lines".
- Push Square review, 8/10 — ooch meter, simplicity.
- 4Gamer producer interview (Travis Williams, Jason Coker, SCEA) — the four C's,
  bespoke prop reactions, body-part pain words, community-designed modes.
- PlayStation.Blog posts (Nov 2007, Sep 2008, Mar 2009) — mode design, PAINLabs,
  level-themed props, the object-count reason for no launch-day online.
- GameSpot *Amusement Park* review, 5/10 — DLC level depth.
