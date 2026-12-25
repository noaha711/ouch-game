# Part 11 — The theme park, laid out as a park

The theme park was a ring of nice objects with no plan. This part gives it a plan:
five lands, a gate sequence, one midway, one ride district, one haunted district,
and a castle that is the first thing a player sees.

## What a real park does (the rules this layout copies)

Read from park-planning practice and from how the big operators plan a gate:

1. **Gate, then a court, then a landmark.** A guest walks in, sees one big thing
   straight away, and the whole park is beyond it. The landmark is a destination,
   not a decoration.
2. **One main street, one hub.** The gate road runs to a hub; the lands leave the
   hub like spokes. A guest never has to learn a maze.
3. **One land, one idea.** Games in one place, family rides in one place, thrill
   rides in one place. Zoning is what makes a park read as designed.
4. **Cluster the food.** A food court beats twelve lonely carts: one service yard,
   one queue, one smell.
5. **Screened haunts.** A haunted house goes on a perimeter plot, behind fencing
   and planting, so its queue and its screams do not spill into the family area.
6. **A back ring.** Service, maintenance and the coasters that cross lands run on
   an outer ring, out of the walking routes.

## The plan (hub at 80, 0; fence r 114; ring road r 58)

| Land | Where it is | What is in it |
| --- | --- | --- |
| MAIN GATE | west, deg 180 | entrance arch at −30,0 · ticket booths · gift shop (−14, 24) · ice-cream parlour (2, 24) · park map board (62, −10.5) |
| CASTLE COURT | south-west of the gate, deg 214, r 62 → castle at (52, −34) | the castle, its forecourt at x 28, lamps, topiary, bunting, benches |
| THE MIDWAY | east lane, x 92–150, z ±12 | 9 game booths on the south side (z −10), 9 food-court stalls behind (z 20), 12 game slots (z 10), prize booth (148, 18), 6 tents, 5 food trucks (z 30), side shows (96, ±6), smash spots (106, 0) and (132, 0) |
| HAUNTED HOLLOW | south-west plot, manor at (34, −84) | iron fence with a gap, 12 leaning stones, bare trees, violet lanterns, pumpkins, low fog, own gate sign at (56, −62) |
| RIDE DISTRICT | north half, deg 88 | big wheel (80, 84) · swing tower (84, 70° ≈ 108.7, 78.9) · balloon gondolas (124°) · windmill swings (138°) · kiddie loop (108°) · volcano (53°) · drop tower (38°) · dodgem (60°, family ring 39) · funhouse (150°, family ring 36) · carousel (34, 90° = 80, 34) |
| OUTER RING | r 100 / r 109 | the big coaster on r 100, the park express train on r 109 |

The sling stands on the entry court at **x 20**, inside the gate, aimed east down
the main street: the castle is the first landmark to the left of the view, and the
street, the hub and every land are ahead of the shot. Launch speed for this level
is 1.55 (reach 166 m on a full pull, lands at x 186 against the fence at 194).

## What moved, and what was removed

* **Castle** (150, 0) → **(52, −34)**, beside the gate, wings running north–south
  so the launch lane at z ≈ 0 stays open. Its forecourt, lamps and bunting moved
  with it.
* **Haunted manor** (150, −34) → **(34, −84)**, on a screened plot of its own,
  ~53 m from the castle and well away from the midway.
* **Sling** (62, 0) → **(20, 0)**, so the whole park is in front of the player.
* **Midway**: every stall, tent, prize stand, food truck and the games used to be
  spread round the fountain. They are now one lane east of the hub, with a gate
  sign on the ring road.
* **Rides**: the flat rides were scattered on the north lawn; they are now one
  district round the wheel, with a family ring inside the road for the carousel,
  teacups, dodgem and funhouse.
* **Removed**: the small decorative ring coaster that circled the fountain and
  cut across every land. The big circuit on r 100 stays.
* **New dressing**: zone gates (“THE MIDWAY”, “RIDE DISTRICT”, “HAUNTED HOLLOW”),
  the haunted hollow fence, stones, trees, fog and lanterns, the castle court,
  benches, bins, boards and planters along every path, food-court furniture, and
  a redrawn park map board with the five lands on it.

## Ride functionality audit

Everything below is what the code does and what the tests check. The rides are
built from the tables at the top of `src/themepark.js`, so a test can prove they
do not overlap and that each one has a collider and a sound.

| Ride | Moves | Collider | Sound | Boarding |
| --- | --- | --- | --- | --- |
| Big wheel | cabins ride the rim, 18 cabins | mast, legs, cabins | wheel | **yes** — landing in a gondola pays (ferris seat) |
| Teacups | cups turn on a kinematic platform, cups spin | 8 cup bodies, floor + 12 wall pieces each | teacup | **yes** — landing in a cup pays and spins it harder |
| Park express | train runs the r 109 ring | cars, track | coaster × 6 | **yes** — landing in a carriage pays; hit the keg to be flung out |
| Carousel | deck, horses and canopy turn; 5 riders aboard | deck drum, canopy | carousel | scenery: land on it, it carries nothing |
| Swing tower | the flyer turns and the swings fly out | drum, arms | swing | scenery |
| Balloon gondolas | the gondolas rise and fall on their ring | drum, gondolas | wheel | scenery |
| Windmill swings | the mill turns | tower, arms | swing | scenery |
| Kiddie loop | cars run a 12-station circuit | track, deck | coaster | scenery |
| Big coaster | cars run the r 100 circuit | track pylons | coaster | scenery |
| Volcano racer | cars run their own loop round the cone | cone, track | coaster | scenery |
| Drop tower | car climbs and drops | tower, car | wheel | scenery |
| Dodgem | cars circle under the canopy | floor, rim, canopy | wheel | scenery |
| Funhouse | the tilted house turns | shell | carousel | scenery |

“Scenery” means: it has a collider, it moves, it makes its sound, and a body can
hit it, land on it and be thrown off it — but no seat pays a score. That is
deliberate: those rides' moving parts are visual, and a seat that paid without a
moving collider would lie about the physics.

## Riders and crowd

The rides are not empty. Small seated figures ride with every moving part, and
they are merged into the car or cup they ride in, so a full circuit costs one
draw per colour and not one per limb.

* Big wheel: two people in every gondola. Teacups: two in every cup.
  Carousel: eight of the ten horses carry a child. Sky balloon: two in the
  basket. Swing tower, windmill swings and balloon gondolas: a pair on every arm.
* Coaster cars (the big circuit, the kiddie loop and the volcano racer): two
  riders a car. Dodgem: a driver in every car. Drop tower: seven of the eight
  seats are taken, so the player has one to land in.

The crowd is 157 people, up from 111: three deep at every ride queue, two at
every game, walkers on the ring road and the main street, benches, the castle
court, the haunted path, the midway lane and the lawns round the wheel, the
kiddie loop, the drop tower and the volcano.

## Checks

* `test/park-zones.mjs` — lands, castle by the gate, castle away from manor and
  midway, midway containment, no stall overlaps, haunted door and exit, ride
  footprint separation, ride seat kinds, ride sounds, a clear launch lane, the
  sling position.
* `test/prop-audit.mjs` — no prop inside a wall, floating, or outside the park.
* `test/npc-audit.mjs` — no visitor clipped, crowded or on a blocked route.
* `test/launch-envelope.mjs` — the pull reaches the fence, not the void.
* `test/world-audit.mjs`, `test/perf-audit.mjs` — the level loads and stays in
  budget.
