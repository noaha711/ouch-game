# Phase 16 — Performance and memory optimization

Date: 23 December 2026
Scope: gameplay and menu frame cost, draw calls, triangles, scene resources, texture memory, NPC geometry, physics cost and sleeping, long-session stability, loading and stutter sources.

Method: source review of the frame loop and renderers (`src/main.js`, `src/merge.js`, `src/city.js`, `src/npcLod.js`, `src/npcCharacters.js`, `src/prototypeCharacters.js`, `src/characterShading.js`, `src/config.js`); Node performance checks (`perf-audit`, `park-perf`, `flyer-performance`, `gfx`, `skinned-cache`, full `unit` group); Chromium DevTools CPU profiling in the dev preview, with and without the WebGL draw; fresh-load browser measurements at 390 × 844 in desktop Chromium software rendering (`quality low`, mobile profile, `devicePixelRatio = 1`) in downtown `?play=1&diag=1&v2=1` at the aim state, with all 48 far visitors built and shown. No physical phone or GPU device was used.

## What was observed before changes

| Area | Observed behaviour |
| --- | --- |
| Aim frame cost | Fresh-load aim snapshot: **1,362 draw calls**, **1,183,352 triangles**, 1,707 renderer geometries, 211 renderer textures, 123 scene textures, 66 MB texture memory, 2,540 meshes, 5,493 objects, 22 programs. Software-rendered rAF gaps: median 350 ms (samples 333–383 ms). |
| Distant visitors | The 48 far visitor stand-ins averaged **15,949 triangles each** and totalled **765,540 triangles**, about 65% of the whole frame. A near visitor averaged 21,560 triangles across 11 body groups. The old far bake used `lod: 0.32`, but sphere helpers, shoe lofts, stitches, rivets, buttons and small accessories ignored that scale. |
| CPU-only frame | With `renderer.render` replaced by a no-op: 241 frames in 4,006 ms, median 16.7 ms, p95 16.7 ms. CPU profile hotspots were small: Rapier wasm about 11% combined; `frame` 43 ms, `syncMeshes` 33 ms, `level.snapshot` 27 ms, `npcSet` 27 ms, `onQuaternionChange` 22 ms, `syncRigMeshes` 19 ms, `poseNpc` 17 ms, `syncNpcRigs` 16 ms over a 5 s aim profile. The frame loop already has adaptive quality, pixel-ratio steps, prop distance culling, NPC near/far LOD, settle sweeps and menu render skipping. |
| Draw-call sources | Shopfronts were merged only per material, so each shop still kept about 20 meshes and 20 materials. Street dressing used the same per-material merge. Static level boxes were merged only in the water park; downtown added its 17 visible boxes directly to the scene. |
| Texture memory | 66 MB on the low/mobile profile. Crowd faces and fabric atlases are already quantised and shared (`src/characterShading.js`, face cache). No leak was seen: across four `__ouch.restart()` cycles renderer textures stayed at 214 and texture memory stayed at 66 MB. |
| Physics and sleeping | `test/perf-audit.mjs`: water park 1,047 bodies, 3,830 colliders, 845 dynamic props, 21 awake at rest, 3.25 ms asleep / 4.25 ms rest / 12.24 ms all awake; downtown 546 bodies, 913 colliders, 446 props, 0 awake, 1.12 / 0.69 / 5.02 ms; theme park 1,437 bodies, 2,307 colliders, 1,085 props, 0 awake, 2.56 / 1.84 / 9.01 ms. Sleeping works. No physics change was needed. |
| Long-session stability | Four restart cycles: bodies stayed 1,356, colliders 2,222, renderer geometries 1,725, renderer textures 214, heap 1,912–1,914 MB (flat, not growing). Phase 13 already verified 25 listeners, 4 loops and 2 contexts across menu/game cycles. |

## Changes made

1. **Far visitor LOD now really is low geometry.** `src/npcLod.js` builds the stand-in with `lod: 0.24`, `headLod: 8` and `far: true`; `src/npcCharacters.js` passes that flag. In `src/prototypeCharacters.js` the far build:
   - skips stitch geometry, rivets and other pieces whose bounding radius is under 6 cm (about two screen pixels at the far-LOD distance);
   - lowers the segment floor from 6 to 4, scales spheres with the LOD, and uses the existing crowd LOD in `loftZ` (near crowd shoes drop from 18 to 14 radial segments; the hero is unchanged at scale 1);
   - keeps the same proportions, outfit colours, painted face texture, head, hands/feet silhouette and large accessories such as hats and backpacks.
   Near visitors, the playable hero, collision and gameplay are not changed. The far-swap distances (`npcFarLow: 26`, `npcFar: 34`) and the hit-to-real-rig rule are unchanged. Each far bake is also cheaper, so the two-per-frame background fill finishes faster and causes less stutter.
2. **More static geometry is merged into vertex-coloured meshes.** `src/city.js` now calls `mergeStaticTree` for each shopfront and for street dressing; `src/main.js` merges visible `level.statics` boxes on every level, not only the water park. Plain painted parts become one vertex-coloured mesh with the same geometry and colours; textured and transparent parts keep their own materials. Animated fountain `top`/water, doors and shop visibility handles remain separate.

## Before and after measurements

Same fresh reload, viewport, state and far-visitor count (48 built and shown):

| Metric | Before | After | Change |
| --- | ---: | ---: | ---: |
| Aim draw calls | 1,362 | 1,273 | −89 (−6.5%) |
| Aim triangles | 1,183,352 | 648,282 | −535,070 (−45.2%) |
| Far stand-in geometry, average | 15,949 tris | 4,608 tris | −71.1% |
| Far stand-ins, total visible triangles | 765,540 | 221,184 | −71.1% |
| Scene meshes | 2,540 | 2,420 | −120 |
| Renderer geometries | 1,707 | 1,633 | −74 (−4.3%) |
| Renderer textures / texture MB | 211 / 66 MB | 211 / 66 MB | unchanged |
| Software rAF median (390 × 844) | 350 ms | 250 ms | −28.6% relative |

Draw calls after the NPC LOD change alone were 1,342; the static merge removed 69 more. The software rAF number is a relative signal from the software rasteriser, not a device FPS result. The screenshot of downtown aim after the changes matched the earlier layout: street, shopfronts, NPCs, HUD and hero were intact.

## Tests

- `node test/run-all.mjs --group unit --json tmp/p16-unit.json`: **72 tests passed, 0 failed** (42.6 s).
- `node test/perf-audit.mjs`: passed. Sleeping and physics-step cost unchanged within noise.
- `node test/npc-reaction.mjs`: passed (ragdoll wake and reset still work).
- `node test/npc-audit.mjs`: passed for all three levels (62 / 184 / 224 NPCs; no floating, sunk, clipped or blocked visitors).
- `node test/city.mjs`: passed (shops still enterable, glass, ice, traffic and chimneys intact).
- `node test/skinned-cache.mjs`: 60 checks passed.
- `node test/gfx.mjs`: 70 checks passed.
- `node test/mobile-profile.mjs`, `phase26`, `phase28`, `phase29`: passed (also in the unit group).
- `npm run build`: passed in 8.35 s (pre-existing chunk-size warning only).
- Browser: downtown aim screenshot inspected; four restart cycles kept bodies, colliders, geometries and textures flat.

## Limits

- No physical phone, tablet or desktop GPU was available. All browser numbers come from desktop Chromium software rendering at `devicePixelRatio = 1`; absolute frame times and the 60 FPS target on real devices were not measured. The triangle and draw-call reductions are deterministic; the software rAF change shows the direction but not the real-device size.
- Only downtown at the aim state was measured before and after. The water park, theme park, flight, results and challenge states were not re-benchmarked in the browser after the changes. Park statics used the same merge path before; theme park statics are mostly `visual: false`.
- The far visitor cut was checked in the downtown screenshot, not by a pixel diff or up-close A/B at the LOD switch distance. Small details (stitches, rivets, pocket outlines, buttons, tiny clips) are intentionally absent on far visitors only; colours, proportions, face texture and large accessories remain.
- Texture memory (66 MB) was measured and left unchanged because lowering faces or atlases would alter the art. Menus already skip rendering when not dirty, and adaptive resolution, debris caps and physics sleeping already existed and were left as-is. Physics timings vary between runs by roughly 1–2 ms from machine noise.
- Dev preview profile only. No production data, commit, push or deploy.

## Files and backups

Changed: `src/npcLod.js`, `src/npcCharacters.js`, `src/prototypeCharacters.js`, `src/city.js`, `src/main.js`. Originals are in `tmp/p16-backup/`; the intermediate NPC-only versions are in `tmp/p16-opt/`. This report is new: `docs/audit-performance-phase16.md`.
