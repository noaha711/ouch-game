# Part 18 — the moon and the land past the fence

Two changes, one idea: the theme park now stands in a valley at night, and the
night is part of the place instead of a backdrop.

## The moon

The moon used to hang at 40° above the horizon, on a line that ran over the
player's shoulder. From the sling it sat at the top edge of the frame, and in
landscape it was cut in half.

| | before | after |
| --- | --- | --- |
| elevation | 39.8° | **10.5°** |
| bearing (0 = east, the way the sling looks) | 36.3° | **5.0°** |
| distance | 300 m | 300 m |
| radius | 34 m (13.0° wide) | 26 m (9.9° wide) |
| where it sits | over the rides | **in a pass in the range, over the main street** |

All four numbers now live in one table, `MOON` in `src/distantLand.js`. The land
reads the same table: the mountain range keeps a notch on the moon's bearing, so
the moon rises out of the pass instead of behind a peak. The test measures the
highest ridge on the moon's line and proves the whole disc clears it
(**4.4° ridge + 5.0° half disc < 10.5° moon**).

Where it lands on the screen from the sling, measured in the running page:

| view | across | up |
| --- | --- | --- |
| landscape (1100 × 680) | 0.23 | 0.76 |
| portrait (420 × 780) | 0.51 | 0.57 |

(0 is the left or bottom edge, 1 the right or top. Before this change it was at
0.92 up in landscape: half of it was cut off by the top of the frame.)

The key light was left where it was. It stands high so the park keeps the shadow
length it was balanced for; a low moon with high shadows is a compromise every
night scene makes, and here it is invisible: the light is blue and the park is
lit mostly by its own lamps.

The halo is stronger (0.55 at the centre instead of 0.4), so the moon reads as a
light in the sky and not as a sticker.

## The land past the fence

The old far country was a green plane, three rings of squashed spheres and a
wood. It is replaced by one height field (new file, `src/distantLand.js`):

- **Rolling hills** from the fence out: two octaves of value noise, ±10 m, held
  dead level for the first 13 m so the park's own field disc can overlap it
  without a seam.
- **Foothills** that lift from 150 m out, then a **mountain range** between 268 m
  and 448 m: ridged noise for sharp crests, a second finer ridge for crags, and
  peaks that reach **127 m at 380 m** from the hub (about 18° above the horizon).
- **A pass** on the moon's bearing and an **open approach** on the gate side, so
  the two directions that matter are held open on purpose.
- **Rivers** are cut into that same field. Three full rivers run from the range
  toward the park and one of them ends in a **lake** at 198 m; two short narrow
  **water trails** fall off the high slopes. A cut can only ever lower the
  ground, so no channel floats off a hillside.
- **Water always runs downhill.** Each course is sampled every 3 m; the level is
  forced non-increasing, smoothed, then clamped back under its own bank. The test
  proves it on every sample of every course.
- **Foam where it drops.** A segment with more than 0.22 m of fall in 3 m turns
  from deep blue to white water, so the steep sections read as rapids and the
  trails read as falls.
- **Snow and rock** by height and slope, with a moon path lying across the lake.
- **The air**: two haze bands standing on the plain, a sheet of ground mist and
  fog out to 460 m. The land's last ring is at 452 m, so the edge is always
  inside the haze and never shows.

## Performance

The far country is **7 meshes**: land, water, two instanced tree meshes, two haze
bands and the mist. On the phone profile that is **7,612 triangles** for the whole
out-of-bounds landscape, and there is no texture in the file at all: the land and
the water are vertex-coloured and the haze is a shader gradient.

- Rings are spaced by a power curve: about **4 m at the fence, 20 m at the rim**.
- A phone gets 92 segments and 26 rings instead of 132 and 34, and 150 trees
  instead of 240.
- Fog from 100 m to 460 m is the draw distance; the land ends at 452 m.
- **No physics.** `distantLand.js` does not import Rapier, and nothing it builds
  is added to the world: no collider, no body. The test walks the built group and
  fails if any object carries one.

Measured in the running page at the start view (software rasteriser, so frame
time is not a phone number): **1,610 draw calls / 662k triangles** with the theme
park before this change and after it. The far land's cost is inside that figure;
it is not a new budget line.

## Checks

- `node test/distant-land.mjs` — 30 checks: moon position, the pass, the land
  profile, every river's samples, the lake, and the build's mesh/triangle budget.
  Added to `npm test`.
- `npm test` — 0.
- `npx vite build` — 0.

## Seen, and not seen

Seen in the running game: the start view down the main street in landscape and in
portrait (moon full in frame, above the pass), the aerial over the east valley
(lake, river, hills, trees), a low look across the lake, and a west-to-east view
of the park with the moon between two mountain flanks.

One thing seen and not touched: a flat lilac panel stands beside the sling in the
start view. It is not part of the far land (it stays when the far land is hidden)
and it was there before this pass, so it is left alone here.

Not seen: a real phone, a real GPU, and the landscape during a long flight to the
fence. Frame time in this cloud browser comes from a software rasteriser and
says nothing about a phone.
