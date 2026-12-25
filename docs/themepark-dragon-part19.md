# Part 19 — the green dragon

One original creature, flying the whole park. It is not based on any dragon from
a game or a film: the shape is a long body, a horned head, four scalloped wings
and a spined tail, built from primitives in `src/dragon.js`.

## The model

- **Body**: a long torso with a deep chest, a neck of four segments, pale belly
  plates and a row of nine back plates.
- **Head**: skull, long snout, brow ridges, two swept-back horns and a smaller
  pair, ear fins, amber eyes with slit pupils, nostrils, upper teeth, and a
  **lower jaw on its own pivot** so it can open when it breathes.
- **Wings**: 18 m across. Each is a shoulder pivot, an elbow pivot, four finger
  bones with claws, and a membrane with a scallop between every pair of fingers.
  The outer wing trails the beat by a quarter cycle, so the wing pushes air
  instead of waving.
- **Tail**: nine segments in a chain, each a pivot for the next, with a spine
  plate on every one and a spade at the end. A wave travels down it as it flies.
- **Legs**: four, tucked back under the body the way a flying animal carries them.
- Colours: mid green body, darker back and spines, pale yellow-green belly, bone
  horns and claws, amber eyes. A small emissive keeps it readable in a night park
  without adding a light.

## The flight

A closed spline round the fence line, 650 m a lap, at 30–46 m. The heights are
chosen to clear the big wheel (40 m) and the drop tower (36 m) with room for a
wing. The dragon banks into the turns, pitches with the climb, bobs on a slow
wander and leads with its head. A lap takes about 48 s.

The test flies it for a minute and proves the largest frame step is **0.24 m**:
it never teleports, never leaves the park and never drops below 20 m.

## The fire

Every 9–15 s it takes a breath: the jaw opens, the head dips, and a cone of
particles leaves the mouth at 25–38 m/s. The particles cool from white-hot to
orange to dark red as they travel, and slow and rise as they go. A real
`PointLight` at the flame lights the air and the ground under it, and the light
is always in the scene at zero intensity, so switching it on never recompiles a
material.

The fire is a picture. It has no collider, burns nothing and cannot touch the
flyer.

## The hit

The flyer's body parts are swept against two spheres: the body (3.6 m) and the
head (1.9 m). A hit:

1. interrupts the flight,
2. throws the dragon with the flyer's own velocity plus a kick,
3. tumbles it with a spin on all three axes while the wings flail and the tail
   whips,
4. drops it under gravity, with a bounce off the ground,
5. after 3.6 s, climbs it back to the track on a curve over 3.4 s, with a roar.

It cannot get stuck: the fall is clamped inside the fence and above the floor,
the climb always ends on the track, and a bad number is caught and put back on
the spline. A reset puts it straight back in flight.

A hit scores **6,000** (`CONFIG.score.awards.dragon`), keeps the combo alive and
feeds the named recipes like any other beat. It shows `DRAGON!` and `DRAGON
DOWN!`, throws a gold burst and a shockwave, and shakes the camera.

## Audio

Three positional voices and one bed, all through a `PannerNode` (HRTF, inverse
distance, 22 m reference, 320 m maximum):

- **roar** — three detuned saws falling in pitch, with a noise growl;
- **fire** — a long breathy roar with seven crackles over it;
- **wing** — a short filtered whoosh;
- **hit** — a heavy thud, a crack and a yelp;
- **the bed** — a low, breathing wingbeat that follows the dragon round the park.

The listener is the camera, moved every frame, so the dragon can be heard coming
round the wheel and going away behind the castle.

## Performance

One dragon: about 20 meshes, 120 flame particles (70 on a phone), one point
light. No rigid body, no collider, no joint: the physics world does not know it
exists until the flyer touches it, and even then the reaction is integrated by
hand.

## Checks

- `node test/dragon.mjs` — 30 checks: the track, a minute of flight, the wing
  beat, the tail, the fire, the hit, the fall, the climb back, the reset, and
  that nothing in it is a physics body. Added to `npm test`.
- `npm test` — 0.
- `npx vite build` — 0.

## Seen, and not seen

Seen in the running game: the dragon in flight from the park (a green shape over
the midway, near the moon), a close side view, a front view with the wings spread
and a full fire jet, the tumble after a hit, and the climb back to the track. The
real collision path was run in the page with the real ragdoll: one hit, the
flight interrupted, then flying again 8 s later.

Not seen: the dragon heard. This cloud browser will not start an AudioContext
without a user gesture, so the sounds were checked by their calls, not by ear. No
real phone or GPU was used.
