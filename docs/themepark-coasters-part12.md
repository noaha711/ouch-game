# Part 12 — The roller coasters

## What was wrong

The big coaster ran one lap in about 22 seconds, which is 28 m/s across a 630 m
ring: a blur. It had no station, no seats and no colliders, so there was nothing
to aim at and nothing to board.

## The boarding cycle

Both big coasters now work a station. The cycle is one clock per ride:

1. The cars stand at the station for **five seconds** (`COASTER_HOLD`).
2. During the stop the player can land in a car: the cars have real colliders and
   2.24 m of floor each, so a body that lands in one is carried.
3. The lap runs at a constant, slower speed.
4. The cars stop at the station again, for another full five seconds.
5. The cycle repeats.

| Coaster | Cars | Seats | Lap | Speed | Station |
| --- | --- | --- | --- | --- | --- |
| BIG COASTER | 4 | 8 | 70 s | 9 m/s (was 28) | 80, 100 in the ride district |
| LOOP COASTER (new) | 3 | 6 | 34 s | 5.3 m/s | 110, −62 on the south-east lawn |

The small kiddie loop and the volcano racer work the same cycle at their own pace
(26 s and 30 s), drawn only: no seats.

## The new LOOP COASTER

A compact circuit on the south-east lawn: a ground-level station, a 17 m lift, a
steep drop, a vertical loop, a climbing turn, a barrel roll twelve metres long and
a banked run home. The vertical loop and the roll turn a rider upside down; the
car's floor and walls are physical, so a body can fall out at the top and be
thrown across the park.

## How the cars are held to the track

* One curve per coaster, shared by the drawing and the physics, so the rails, the
  cars and the seats cannot drift apart.
* Rotation-minimising frames (the up vector is carried along the track, not taken
  from the curve's curvature), with the leftover twist spread over the lap, so a
  car never snaps when the track straightens or when it comes back to the station.
* The car position comes from the curve itself, never from a sampled table: a
  frame table stepped the car a metre at a time.
* Cars are kinematic bodies with a floor and four low walls: the player collides
  with them, rides them, and is ejected by the physics when the track turns over.

## Checks

`test/coaster.mjs` builds the level headless and proves, for both coasters:

* the ride waits, starts exactly after five seconds, runs the whole track, comes
  back and waits five seconds again, over three cycles;
* the lap takes 10–90 s and the cars move at 1.5–16 m/s (watched, not a blur);
* a stopped car does not drift, and a body standing in it takes a seat;
* every seat point is real, the cars never sink below 0.5 m and the track stays
  inside the fence;
* the loop coaster really turns upside down (samples with a down-facing up vector)
  and has a big climb.

The full suite, the prop, world, NPC and performance audits and the build pass.
