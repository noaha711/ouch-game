# Part 16 — Urban Jungle: the west end behind the slingshot

## What was there

The sling stands at x -10.5. The playable ground closes at x -16, where an
invisible wall runs the whole length of the map. That leaves a strip five metres
deep between the back of the sling and the wall — and a body thrown backwards, or
blown backwards by a crate, lands in it.

It used to hold two loose charges and a garbage can, on open pavement.

## What is there now

The strip is the west end of the same block, dressed the way a real pavement end
is: a shop's delivery stack, a newsstand, a cafe corner, and the service bay the
kitchen door opens onto. Twenty-six loose pieces, every one a body with colliders
in the same list as the rest of the street.

**Shopfront (north, by the hardware's west wall):**
a delivery stack of two crates, the sandwich board in the doorway, a bin, an
explosive crate on the delivery, and a street sign on the corner.

**Newsstand (north):**
a striped stall canopy on four posts, three newspaper crates (one stack of two),
the paper box at its open side, a bench against the wall, and the parking meter at
the kerb.

**Cafe corner (north, by the next doorway):**
a table and two chairs turned to it.

**Service bay (south):**
the dumpster against the wall, two propane bottles beside it, the trash bags, the
pallet the delivery came on, and the corner sign.

**Street furniture (south):**
the hydrant, the mailbox, and a shopping cart that never made it back to the trolley
park.

## Why these places

* Everything stands **behind the kerb** (|z| 4.2 and out), not in the traffic
  lanes at z ±2.3, so no car or cyclist drives through it. The cyclists' route runs
  at z ±7.6, so the bay pieces sit behind that line too.
* Nothing overlaps anything else at spawn: the whole kit moves less than 6 cm in
  the first two seconds of a run.
* Nothing stands on a pedestrian's route.
* The strip is between the sling lane and the wall: no prop is in front of the
  sling, so the launch and the aim are untouched, and no new collider was added
  outside that strip. The street, the shops, the yard and the crowd are unchanged.
* The shopfront and the bay are the two ends of the strip, so what a player reaches
  first when thrown backwards is the delivery stack, and what they reach last is the
  dumpster: the two heaviest and the two loudest things are at opposite ends.

## The explosives

Three charges stand in the strip:

| charge | place | why there |
| --- | --- | --- |
| `boom10` crate | on the shop's delivery | a crate of stock by a doorway |
| `boom11` propane | by the dumpster | the kitchen's gas bottle |
| `westBoom2` propane | 0.9 m from `boom11` | the second bottle of the pair |

They are the same charges the street already uses: same `boom` type, same
`EXPLOSIVE` name, `armed` on spawn, the same 4.5 m shove on the ragdoll, the same
6 m throw on nearby props, the same 12,000 bonus and the same chain. The two
bottles are inside each other's 6.2 m chain radius, so one bang lifts the other a
tenth of a second later; the delivery crate is far enough from the bay that the
west end is two separate events, not one domino.

## Checks

`test/west-end.mjs` (now part of `npm test`) builds the street headless and proves:

* every prop behind the sling has a collider and is a dynamic body;
* every one stands between the wall face and the sling lane, behind the kerb, on
  the ground;
* none stands on a pedestrian route;
* the kit does not move more than 6 cm in the first two seconds (no overlap);
* there are three charges, all armed, and the two bottles are inside each other's
  chain radius;
* one blast at the delivery crate throws the stock beside it (13 props in reach,
  all 13 shifted).

`test/prop-audit.mjs` and `test/world-audit.mjs` pass unchanged: every prop on
something, out of the walls, inside the map, off the walk routes.

The screenshots show the stand, the delivery stack, the bench and the cafe table
from above the street, and the dumpster with its bottles from the same height.
