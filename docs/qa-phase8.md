# Phase 8 — final quality assurance

Everything here was checked on the rendered game, not on the code. The browser
available in this cloud environment has no GPU (software rasteriser: a blank page
runs at 61 fps, the game at 1 fps at 1000×640), so interaction tests were run at
420–560 px with shadows off to get the simulation to advance in real time, and
frame timings are relative, not phone numbers.

## What was inspected

**Proportions.** In-game close-ups of citizens in both levels, front and back.
Adults read as adults: shoulders, torso, hips and legs are in proportion, and the
build variants (lean / stocky / tall / short) are visible in the crowd. Nothing
looks like a primitive stand-in.

**Faces.** A painted face at 0.6 m: eyes with iris and pupil, brows, nose
shading, lips, ears. No seams, no texture stretching, no missing patches. The
nose is painted, not modelled (that is prototype B by design; prototype C carries
the modelled nose), which is the right trade for a crowd.

**Clothing.** Shirts show collars, plackets, buttons and cuffs; jackets show
zips, pockets and seams; trousers show hem and belt; swimwear shows one-piece
panels, briefs and straps. Two defects were found here and fixed (below).

**Textures.** Crowd faces are 192 px on desktop / 128 px on phone, shared by a
quantised key; 74 textures bound in the park with 114 citizens, no visible
sampling artefacts at gameplay distance.

**Lighting and materials.** One key light with shadows to 55 m, hemisphere fill,
rim light, ACES tone mapping. Skin, cloth, denim, rubber and metal separate
correctly under the same material (per-vertex surface record). Highlights roll
off instead of clipping; the far stand-in meshes sit under exactly the same light
as the near rigs, so the LOD swap does not change a citizen's shading.

**Animation.** A walking citizen sampled 1.4 s apart: thigh and arm quaternions
swap sign between samples (legs alternate, arms counter-swing) and the step phase
advances by ~1.5 rad. Idle reactions (look, cower, wave) play in the crowd.

## Physics results (six citizens woken at once, 14 m/s pushes)

| check | result |
| --- | --- |
| mesh ↔ body sync error | 0.000 m across 66 parts |
| non-finite transforms | 0 |
| lowest part after ~10 s | y = 0.051 (on the ground, nothing through it) |
| parts below the floor | 0 |
| separated joints (any pair > 0.62 m) | 0 |
| peak speed after impact | 7.0 m/s decaying from 14+ |
| parts per citizen | 11 (full rig) |

A second run with 20 citizens woken at once (220 dynamic bodies) raised the park
from 1,165 to 1,274 draw calls with no errors, and every body simulated.

**Player → citizen interaction.** A launch was made from the sling (score 1,884,
climbing to 7,035 as it destroyed scenery), then the flying hero was dropped onto
a standing citizen: that citizen's ragdoll activated, the body went limp, and the
bystander payout fired. So the hit → ragdoll → score path works end to end.

## Defects found and fixed in this phase

1. **Pale collar at every knee.** The shin's wide top ring stood 1.2 cm proud of
   the thigh's narrow bottom and caught the sky light, reading as a bandage on
   every character. The thigh now sinks past the knee and covers that ring, with
   the end caps removed and the trouser hem held at the old knee line.
2. **Shirt placket hanging over the trousers.** The 34 cm strip ran past the
   shirt hem; it is now 26 cm and stops at the hem.

## Mobile numbers on the final build

| scene | draw calls | triangles | citizens |
| --- | --- | --- | --- |
| Splash City, 390×844 (phone profile) | 705 | 449k | 114 |
| Splash City, 900×620 | 1,158 | 772k | 145 |
| Urban Jungle, 1000×640 | 1,019 | 700k | 42 |

No MSAA, pixel ratio capped at 1.5, 1024 shadow map and 128 px faces on the
phone profile. Both levels load with no page errors on the deployed build.

## Still rough, and honest about it

- Elbow and knee seams show as faint creases when the joint is bent hard, e.g. a
  citizen riding a slide with knees folded. Invisible at gameplay distance,
  visible in a 0.6 m close-up.
- Hands are simple mitten-and-finger shapes; fingers read as separate digits at
  arm's length, as a rake at extreme close-up.
- Jumpers and slide riders pose with folded joints where the two lofted parts
  overlap rather than with a skinned deformation — the rig is eleven rigid
  bodies by design, and skinning would change how the ragdoll feels.
- Tested on a software rasteriser only. Frame rate on a real iPhone was not
  measured; the draw-call and triangle counts above are the evidence available.
