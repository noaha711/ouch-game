# Part 17 — the train, the line and the two tunnels

The old train was a 3-box stand-in on a 78 m viaduct that ended in two small
portal boxes. It looked like a placeholder because it was one: 9.4 m carriages
with a flat roof, a painted window stripe, 4 wheels a side and a 1.8 m "tunnel"
the whole consist wrapped around inside.

Part 17 replaces the train and the line together.

## The route

- The line now runs **90 m between two tunnel mouths**: x 2 (west, just past the
  sling) and x 92 (east, past the plaza, at the end of the block).
- Each mouth is a **faced masonry portal with a real arch**: an extruded plate
  with the mouth cut through it, nine stone voussoirs, a keystone, a coping,
  a nameplate, two lamps and a two-aspect signal on the approach. The arch
  springs at 7.45 m, so its curve clears the car roof at the shoulder (9.19 m
  against the 9.06 m roof), not only on the centre line.
- Behind each mouth a **14 m covered way**: brick side walls with pilasters and
  high windows, a pitched slate roof, a closed gable and a near-black lining
  with a black end wall. Looking in you see night, never the street behind it,
  and the shed hides the bore from above.
- The track is a real permanent way: ballast bed, sleepers at 0.64 m with
  fastening plates, each rail in three parts (foot, web, head), a third rail
  with insulators and a cover board, and a cable trough down the far kerb.
- The station platform is now **level with the car floor** (1.38 m above the
  deck). Before, the floor was 0.72 m above the platform.
- The deck, columns, canopy and station furniture were rebuilt around the new
  heights: canopy above the car roof, tactile edge, bench, bin, ticket machine,
  warm canopy lighting, nameboards above the windows and a departure board that
  lights up "TRAIN ARRIVING" while the service is in the station.
- The news helicopter now circles at 13.4 m, above the station canopy and the
  two shed ridges (11.7 m). It used to fly through the old canopy and would have
  flown through the new covered ways.

## The train

Three cars, 13.2 m each, 40.84 m of consist:

- a curved roof (a squashed cylinder along the car), not a flat cap;
- cream body with the red livery band, grime line and yellow step edges;
- seven windows a side with pillars and a recessed band, plus door windows;
  every other window has a warm reading light behind the glass;
- two double doors a side with a rubber surround, red band and indicator;
- a proper cab end: raked windscreen, wipers, destination blind, two headlights
  and the red tail lamps;
- gangways between the cars and a coupler and skirt at each cab;
- two bogies a car, two axles a bogie, with axle boxes and springs. **Every axle
  turns with the train**, at speed / wheel radius;
- roof walkway, air-conditioning pod, grilles and roof duct.

All the paint of one car bakes into one vertex-coloured mesh, so the car is a
few draw calls, not a hundred.

## Movement

- 11.5 m/s, the same continuous run in both directions of the loop, no
  teleporting carriages in view.
- A carriage only becomes visible **as it comes out of the west bore** and only
  fades out **once the whole carriage is inside the east bore**. The fade is
  5 m long, inside the 14 m covered way, so no carriage ever pokes out the back
  of the masonry.
- When the last carriage is in the east tunnel the service waits **3 s out of
  sight**, then the next run comes out of the west tunnel. That is the through
  journey the player actually sees.
- On a new turn the service keeps running. Only a derailed train is put back,
  and it comes back out of the tunnel rather than appearing on the rails.

## Collision

- The collider is now the **visible body**: 13.08 m long, 1.8 m half-height,
  1.35 m half-width, from the underframe skirt to the top of the roof pod. The
  old one was 1.62 m too high and 0.42 m too low.
- The collider follows the kinematic body every substep, so it cannot drift from
  the model.
- Collision is **switched off while a carriage is invisible** (inside a bore),
  so there is never an invisible wall over the track.
- A limb that ends up inside a carriage is **lifted out the near side** on the
  next substep, with the inward speed cancelled, so nothing can be trapped in
  the train.
- A hit above 5.5 m/s still takes the consist off the rails: the cars become
  dynamic, meet the street and the props, and reset rebuilds the service.

## Checks

`test/subway.mjs` (now part of `npm test`):

1. the line is at least 85 m mouth to mouth and the consist is shorter than it;
2. a carriage is gone before the back of the bore, and the arch clears the car
   at the shoulder;
3. the mouth is wide enough for the car;
4. the viaduct deck has a collider;
5. the visible body and its collider agree in top, floor, width and length;
6. nothing of the car hangs below the rail;
7. a carriage only ever becomes visible at the west bore, never in the street;
8. over 43 s of running the service reaches the viaduct, is seen past the
   station, and is fully hidden at some point;
9. a visible car always has a collider and an invisible car never does;
10. no visible car jumps more than 0.35 m in one step, and none is ever seen
    beyond the mouths;
11. the collision body never trails the visible car by more than 2 cm;
12. the car body does not overhang the platform;
13. a body inside a car is pushed out of it;
14. a body held at body height in the train's path is shoved clear, not passed
    through;
15. a hard hit derails the train and a reset puts it back.

## Not covered

- A real launch into the side of the train in the live game: the derail, the
  push and the anti-trap move are proved headless.
- The screenshots were taken from fixed cameras with the game loop frozen; the
  motion itself was watched only as numbers in the test.
