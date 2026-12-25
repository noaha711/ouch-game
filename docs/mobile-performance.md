# Phase 7 — mobile performance

The upgraded citizens cost more than the primitives they replaced, and the water
park puts 145 of them in one level. This pass keeps the detail where a player
looks and takes it away where they cannot.

## What was measured first

The crowd is the draw-call budget: a citizen is eleven ragdoll bodies plus a
painted head, so one near citizen is **12 draw calls**. Before this pass the city
measured 1,463 calls / 1.56M triangles and the park 1,665 / 1.09M at the start
view, with 42 and 145 citizens respectively.

Numbers below are from the running game in this cloud browser, which has no GPU
(software rasteriser). Absolute frame times there are not phone numbers; the
draw calls, triangle counts and the *relative* frame times are the honest part.

## Techniques, and what each one bought

**Distance LOD (new).** `src/npcLod.js` bakes a citizen into two buffers — one
vertex-coloured body, one painted head — standing at the origin in the rest pose.
Past `performance.npcFar` (34 m desktop, 26 m phone) a standing citizen is drawn
as that pair instead of their twelve live meshes: **12 draws → 2**. Geometry is
built at 32% of the radial segments and welded back into an indexed buffer, so a
far citizen is ~10.5k triangles in ~5.6k vertices instead of 14.4k loose ones.
The replacement happens only for standing citizens: the moment one is hit it
snaps back to the real rig, so anything the player can knock over is always the
full version. Buffers are cached per identity signature and capped at 96.

**Crowd geometry LOD (new).** `setCrowdLod` scales the radial segment count of
every loft in the character builder while a citizen is built. Citizens build at
0.78, far stand-ins at 0.32. One citizen went from 16,826 to **14,416**
triangles with no visible change at gameplay distance; the hero still builds at
1.0.

**Shared materials (new).** The body already used one shared character material
for every character. The painted face did not: each head created its own
`MeshStandardMaterial`. Faces are now cached by their quantised key (skin tone,
hair tone band, face family, gender), so 145 heads share a few dozen materials.

**Texture sizes (changed).** Crowd faces are 192 px on desktop and **128 px on a
phone**, keyed by the same quantised signature. A phone draws them at a third of
the pixels, so nothing is lost. (These faces are generated on a canvas at load,
so there is no file to compress — the lever is resolution, not a codec.)

**Shadows (changed).** The phone previously kept the 2048 shadow map. It now
gets 1024, which is still finer than a 390 px wide screen can show, plus PCF
instead of PCF Soft and no MSAA (both from earlier phases). Citizens stop casting
shadows past 55 m (`npcShadow`) and are not drawn past 110 m (`npcCull`).

**Animation and update distance (already in place, kept).** Citizens pose at full
rate up close, every other frame past 58 m, never past the cull line. Far
citizens now skip the pose maths entirely — they are the baked stand-in.

**Physics (already in place, verified).** A parked citizen's eleven bodies are
fixed and their colliders disabled (`ragdoll.hold`), so 145 standing visitors are
one static collider each rather than 1,595 live bodies. Twenty simultaneous
ragdolls add 220 dynamic bodies and cost one extra pass of the crowd loop.

**Not done, deliberately:** no skeletal retargeting (the rig is eleven rigid
bodies by design, and skinning would change the ragdoll feel), no impostor
billboards (bad fit for a game where everyone can be knocked over), no reduction
of the hero's own quality.

## Results

Start view, `?play=1`, same machine, software rasteriser:

| scene | before | after | |
| --- | --- | --- | --- |
| Urban Jungle, 42 citizens | 1,463 calls / 1.56M tris | **1,019 / 700k** | −30% calls, −55% tris |
| behind Phase 6, same build | 1,353 / 941k | **1,019 / 700k** | −25% calls, −26% tris |
| Splash City, 145 citizens | 1,665 / 1.09M | **1,188 / 813k** | −29% calls, −25% tris |
| Splash City, phone profile (114 citizens) | — | **703 / 448k** | |
| median frame, city (software GL) | 1,782 ms | **1,370 ms** | −23% |
| median frame, park on a phone-sized viewport | 540 ms | **402 ms** | −26% |

Stress test: 20 citizens woken into ragdolls simultaneously (220 dynamic bodies)
in the park moved the frame from 1,165 to 1,274 draw calls and 813k to 842k
triangles, with every body simulated and no errors — a live ragdoll costs about
what a near citizen costs, and none of them are ever the cheap stand-in.

Phone profile check (390×844): context with `antialias: false`, pixel ratio
capped at 1.5, 1024 shadow map, crowd density 0.5, and the far swap at 26 m.

## Files

- `src/npcLod.js` — far stand-in baking, geometry cache, identity signature.
- `src/prototypeCharacters.js` — `segScale`, `setCrowdFaceSize`, face-material cache.
- `src/npcCharacters.js` — crowd build LOD and head detail options.
- `src/main.js` — `setNpcFar`, far/rig swap in `syncNpcRigs`, phone shadow and face sizes.
- `src/config.js` — `performance.npcFar`, `performance.npcFarLow`.
