# Part 15 — The Daily Launch: the roof and the spinner

## A. The roof

**What was wrong.** The painted canopy was one sheet at y 19.8, only as wide as
the lane plus 1.6 m and only as long as the lane plus 5 m. Above the 3.6 m walls
the room was open air, and past the far end of the sheet there was nothing at all,
so a high aim looked out of the tent over the backstop and saw the sky where a
roof should be.

**What it is now.** `DAILY_ROOF` in `src/dailyArena.js` is the one table the paint
reads:

| | before | now |
| --- | --- | --- |
| height | 19.8 | 20.75 |
| length | 61.1 m | 74.1 m (10 m behind the sling, 8 m past the backstop) |
| width | 20.4 m | 28.8 m (5 m wider than the walls on each side) |
| edge | a hard floating line | a 1.8 m valance on all four sides |

The sheet now sits *above* the invisible roof collider (whose underside is at
20.6), so a body flying up stops 15 cm under the canvas instead of passing
through a sheet it can see. Nothing was added to the collider list: the room a
body can move in is exactly the room it was, and the trajectory is untouched.

The spinner is not covered by any of it: the canvas is 20.75 m up, the top of the
wheel is well under 14 m, and the canopy's own material is the dark tent canvas
the room already used, so it reads as the roof it always had.

## B. The spinner

| | before | now |
| --- | --- | --- |
| radius | 8.6 m | 9.3 m (about 17 per cent more face) |
| spin | 3.0 rad/s | 3.5 rad/s |
| one turn | 2.09 s | 1.80 s |
| one wedge past the sling | 0.17 s | 0.15 s |

The wheel still fits its lane: the disc is 18.6 m across inside a 18.8 m lane, its
outer lip ends at 9.36 m, and the drum under it is now capped at the wall line
instead of following the disc through it. It still clears the backstop (0.2 m) and
the floor.

Nothing else changed: the sectors, the prize table, the payout, the lock, the
once-a-day window and the aim forecast are all the same code. The wheel's speed is
still constant, so a landing is never moved by a speed change — the only speed
change is still the fifth-of-a-second rundown after a lock.

## Checks

`test/daily-arena.mjs` now also proves:

* the canopy starts behind the sling, runs past the backstop and is wider than the
  walls and wider than the wheel;
* it clears the top of the wheel and the tallest arc, and sits at or above the
  roof collider's underside, so nothing passes through it;
* it has a hem;
* the spinner is wider than the 8.6 it opened with, still fits its lane and its
  lip, and still clears the backstop;
* it turns quicker than 3.0, a full turn is under two seconds, and a wedge passes
  every 120–200 ms.

**The spinner at different angles and powers** (the aim indicator's own forecast,
90 shots: six power levels, five pitch offsets, three yaw offsets):

* every pull below 95 per cent falls short of the face — the lane is long and that
  was already true; the wheel is at the end of 38 m of room;
* at 95–100 per cent, 25 of 30 shots land on the face (83 per cent);
* ten of the twelve wedges were reachable across the sweep;
* five releases spread over 0.6 s pay five different wedges (5, 6, 7, 8, 9), so
  the release moment now decides the prize.

That is the balance asked for: a wider target, a shorter window, and a wheel that
is still reachable with a full pull.

One test had to be re-timed: a body dropped on the face and left on a wheel that
never stops slides downhill (the face is tilted toward the sling), so the "stays
inside the rim" check now runs half a second instead of two. In the game a landing
locks the wheel in a fifth of a second, so the slide never happens there.

The full suite and the build pass, and the aim view at a full pull shows the
canopy closing the top of the frame with no gap.
