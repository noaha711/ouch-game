# Character system audit — Phase 1

Measured on the live dev build, Downtown, at the aim screen (42 NPC rigs spawned, 241 level props).

| Measurement | Value |
|---|---|
| Meshes in scene | 1,703 |
| Draw calls | 1,482 |
| Triangles drawn | 1,133,528 |
| Unique triangles in memory | 1,195,642 |
| Character (Standard) meshes | 696 |
| Prop/city (Lambert) meshes | 952 |
| Glow (Basic) meshes | 55 |
| Shader programs | 23 |
| Hero ragdoll parts | 11 |
| NPC ragdolls | 42 |
| Triangles per character | ~22,000–23,500 |
| Geometry objects | 1,577 |

The headline: **characters are roughly 470 of the 1,482 draw calls and about 85% of all triangles drawn.** The crowd is rendering at hero detail. That single fact shapes most of what follows.

---

## 1. How playable characters are created and rendered

Everything is generated in code at runtime; nothing is imported.

`src/noahModel.js` builds a character from anatomical sections:

- `loft(sections, segments)` — sweeps a ring through a list of profile sections, each with its own front/back depth, so a torso is not a cylinder.
- `curvedPanel()` — a grid fitted to that profile for cloth panels like Noah's tank.
- `piece(geometry, colour, shadeFn, matrix, surface)` — a primitive plus a placement matrix and a shading function.
- `combine(pieces)` — merges a body part's pieces into **one non-indexed BufferGeometry**, painting a per-vertex colour from `shadeFn`, and writing the per-vertex surface record (`aSurf`).
- `buildHumanoid()` / `buildFlyer()` / `buildNoah()` / `buildSkeleton()` — assemble 11 part groups: pelvis, torso, head, two upper arms, two forearms, two thighs, two shins.

At runtime a character is **11 separate `Group`s in the scene**, each holding one merged mesh. Costumes (`src/costume.js`, ~950 lines) add primitive pieces to those same stages; `src/mergeCharacter.js` bakes each part's plain pieces down to vertex colours so each part stays one mesh.

Shading: one shared `MeshStandardMaterial` per part family (`src/characterShading.js`) with vertex colours, a per-vertex roughness/metalness record, a projected micro-normal, a fresnel rim injected through `onBeforeCompile`, and a PMREM sky environment.

Renderer: Three.js r169, `WebGLRenderer`, ACES tone mapping, PCF shadows on a 2048 map updated at 30 Hz, fog. **No post-processing of any kind** — no composer, bloom, SSAO, DOF, TAA or FXAA. Only MSAA, and only on desktop.

## 2. Model formats and asset pipeline

There is no character asset pipeline. No `GLTFLoader`, no GLB/FBX/OBJ, no `TextureLoader` for characters, no `AnimationClip`.

- Characters: code only (`characterCatalog.js` → palette/style/costume → geometry).
- City and props: procedural canvas textures (`textures.js`), ~99 Lambert material declarations.
- Adding a GLB pipeline is possible but would be new infrastructure, not an existing path.

## 3. Skeletal rigs, skinned meshes, bones

**None.** No `SkinnedMesh`, no `Skeleton`, no `Bone`, no `AnimationMixer` anywhere in `src/`.

The "rig" is a physics rig: **11 rigid bodies and 10 joints**. The visual is 11 rigid shells that follow those bodies. There is no continuous surface across a shoulder, elbow, hip or neck — adjacent limbs are separate volumes that overlap by construction and separate when the joints open.

## 4. How animation is handled

Three procedural systems, no clips:

- **Menu choreography** (`poses.js`): per-character keyframe sequences of 6–9 held targets (0.18–0.5 s each), applied to the part groups with smoothstep/snap/linear easing by `menu.js`.
- **NPC idle and walk** (`poseNpc()` in `main.js`, ~line 3675): an analytic cycle — gait stride, knee bend, arm swing, bob, lean, head turn — written straight into the fixed bodies with `npcSet()`. `GAITS` covers stroll/brisk/jog/shuffle.
- **Hero flight** (`ragdoll.js`): physics-driven. `launch()` applies impulse + jitter, `flail()` adds speed-scaled limb torque, `fold()` curls the body on impact, `react()`/`writhe()` handle being hit, `clampSpeeds()` caps it. On top, the render loop applies cartoon squash/stretch to fast-swinging limbs (`mesh.userData.stretch`).

## 5. How meshes connect to Rapier bodies

One-directional, one-to-one:

```js
function syncRigMeshes(rig, meshes) {
  for (const part of rig.parts) {
    const mesh = meshes.get(part.name);
    const t = part.body.translation();
    const r = part.body.rotation();
    mesh.position.set(t.x, t.y, t.z);
    mesh.quaternion.set(r.x, r.y, r.z, r.w);
  }
}
```

The model is authored so each part's local origin sits on its joint anchor, which is why copying the body transform is enough. Body-shape factors scale the part's inner stage, never the collider.

## 6. How joints connect the segments

Ten Rapier `JointData.generic` impulse joints, all linear axes free, with angular limits per axis:

- pelvis–torso, torso–head, torso–upper arm ×2, upper arm–forearm ×2, pelvis–thigh ×2, thigh–shin ×2.
- Elbows and knees are near-hinges: X/Y limited to ±0.16–0.22, Z free to ±2.35–2.45.
- Shoulders and hips are wide; `limitScale` in `CONFIG.ragdoll` scales every cone at once.
- No motors, no springs, no drive targets. Nothing is "animated" by the solver; poses are kinematic.

Colliders are cuboids (hands and feet use round cuboids on a second collider riding the same body, hero only). They are approximations of limb volume, deliberately not the visible model, and they are already independent of the mesh.

## 7. Behaviour through a turn

- **At the sling:** all bodies `Fixed`, `pose()` forward-kinematics to an authored aim pose, joints quiet; `anchorPoint()`/`handPoint()` are used only for aiming maths.
- **Launch:** `setDynamic()`, impulse along the aim vector with jitter, fold/flail torque, damping 0.1 / 0.42, friction 0.3 (min-combine, PAIN-style ice), restitution 0.16.
- **Freefall:** speed-scaled flail, wind streaks, grit trails, camera chase with FOV punch.
- **Impacts:** collision events drive hit-stop, Ouch refunds, flash callouts, `fold()`/`react()`, and material-specific sound layers.
- **Rest:** `restSpeed` / `restAngular` sustained for 0.35 s ends the turn.

## 8. How NPCs are built and integrated

42 rigs, each a **full 11-body ragdoll with a full-detail character model** built by the same `buildFlyer()` + `dressCharacter()` as the hero (`npcCrowd.js: buildNpcVisual`).

- Standing: bodies `Fixed`, colliders disabled, posed analytically every frame.
- Culling: drawn and posed inside 110 m, half-rate 58–110 m, shadows off past 55 m, hidden beyond 110 m. A hidden NPC is still a solid obstacle.
- On contact: `activateNpc()` makes the rig dynamic and it becomes a real ragdoll, can float in pools, and drops held gear.

Identity is deterministic (`npcIdentity(index)`): build, face, hair, skin, outfit and gait from a hash, 20 city outfits and 16 park outfits.

## 9. Lighting, materials, shaders, textures, post

- Lights: hemisphere + warm directional key (shadow caster) + cool directional rim + two pooled blast point lights. Fog ties the far blocks together.
- Materials: 99 Lambert, 53 Basic, 6 Sprite, 3 Standard (characters), 2 Phong, 1 ShaderMaterial (the environment sky).
- Custom shaders: one `onBeforeCompile` patch on the character material (per-vertex roughness/metalness, projected micro-normal, fresnel rim).
- Textures: procedural canvases only — ground, billboards, wood, crates, propane, paving, brick, windows. No character albedo/normal/AO maps.
- Post: none.

## 10. What mobile can realistically support

`deviceProfile()` (coarse pointer, small screen, or ≤4 cores) switches to: crowd density 50%, water detail 0.55, pixel ratio ≤1.5, PCF instead of PCFSoft, 1024 shadow map, debris limit 90.

Against that budget the current scene is heavy: **1,482 draw calls and 1.13 M triangles**, with no character LOD, no instancing and no atlasing. A mid-range phone will spend nearly its whole frame on the crowd.

---

## Why the characters look blocky and unrealistic

Ranked by how much each contributes:

1. **The body is eleven rigid shells, not one skin.** Shoulders, elbows, hips and knees are separate volumes that butt together. This is the deepest reason the result reads as a mannequin; no amount of shading fixes a seam.
2. **Anatomy is a smooth loft.** Ten to twenty sections per limb, plus a few ellipsoids. No clavicle, scapula, tendon, kneecap, knuckle crease or cloth fold. Silhouettes are tubes and balls.
3. **Vertex colour is the only surfacing.** No albedo detail, no per-material normal map, no baked AO. One generic micro-normal is asked to serve skin, denim, leather and rubber.
4. **The face is assembled, not sculpted.** Sphere nose, disc eyes, tube brows and smile; features sit on the surface rather than emerging from it.
5. **Material uniformity.** One material class means skin, hoodie and buckle differ only in roughness numbers.
6. **Proportions.** Deltoid balls, tube arms, a large head relative to the torso.
7. **Crowd at hero cost.** Because 42 NPCs use the hero mesh, the art direction is constrained by the crowd budget rather than by what the hero could afford.
8. **No contact shading.** Without AO or a post pass, nothing sits in its environment; faces read flat even when lit correctly.

## Recommended improvements

**A. Separate the visual from the physics rig properly (highest leverage).**
Build each character as one `SkinnedMesh` with 11 bones placed exactly at the existing body origins, and drive the bones from the Rapier bodies each frame instead of moving 11 groups. Same physics, same colliders, same tuning. Gains: continuous skin across joints, 1 draw call per character instead of 11, and the freedom to author or import real geometry later without touching physics.

**B. Raise the model itself.**
A proper base mesh — 8–12k tris for the hero, with sculpted deltoid-to-arm flow, clavicles, knee and elbow volumes, five fingers with creases, lids with thickness, lip volumes, nostril wings, ear helix — plus 2–3 texture sets (skin, denim, leather) with vertex-masked blending, baked AO and normal maps. This is where "PS3-era" actually lives.

**C. Finish the render.**
Baked AO in vertex colour or a texture, contact shadows, subtle bloom, hair as alpha cards or a shell-textured cap.

**D. Budget the crowd.**
LOD chain (hero ~12k, mid ~4k, far ~800 or a billboard), instanced props where possible, and a cap on simultaneously skinned NPCs. Without this, A and B make the phone experience worse, not better.

## Technical risks

- **Bind pose alignment.** A skinned mesh needs its bind pose to match the bodies' rest transforms exactly, or skin stretches at every joint. The current model is already authored on those origins, which helps.
- **Extreme joint angles.** The ragdoll allows ±2.4 rad at elbows and knees; linear blend skinning pinches there. Expect corrective shapes or accepting visible stretch (PAIN had it too).
- **Costume migration.** ~950 lines of costume.js place primitives on per-part stages. A skinned body invalidates that placement model; this is the largest single cost of option A.
- **Crowd skinned cost.** One draw call each is cheap, but per-vertex skinning for 42 bodies is not — LOD must land with or before the switch.
- **Mobile headroom.** Already at 1.13 M triangles and 1,482 draws with no LOD. Any quality increase must be paired with a crowd budget.
- **Physics must not move.** Colliders, masses, joints and tuning stay untouched; the visual rig is downstream of physics only. Verified by construction: `syncRigMeshes` reads bodies, never writes them.
- **Regression risk in menus.** `menu.js` builds its own renderers and uses `poses.js` against the same part groups; a skinned rebuild has to serve the roster preview too.

## Phase 2 — anatomy pass (in place, same rig)

Rebuilt inside `src/noahModel.js` without touching joint positions, part
contract, palettes, costumes or Rapier colliders, so every NPC, flyer and
ragdoll shares the new anatomy.

What changed:

- **Torso/pelvis**: anatomical stacks (iliac crest, waist hollow, ribcage
  flare, pec shelf, clavicle line, trapezius slope, glute saddle) + low-frequency
  flank/glute waves instead of a tapered box.
- **Shoulders**: the deltoid sphere is gone. The upper arm starts inside the
  ribcage and widens into a deltoid cap, so the sleeve flows out of the torso.
- **Arms**: biceps belly, triceps mass, narrow elbow, forearm flexor mass and a
  wrist half the elbow's width.
- **Hands**: three-segment fingers with a tip curl, knuckle volumes, thenar pad.
- **Legs**: quad sweep, hamstring mass, narrower knee, calf belly high under the
  knee, tapered ankle; thigh and shin lofts now overlap so the joint seam is
  inside the knee instead of a ring on it.
- **Head**: skull narrowed from 0.110 to 0.083 half-width (it was a 22 cm wide
  face on a 24 cm tall head — the root cause of the "mask" read), real jaw and
  chin taper, occiput, brow shelf, cheek line.
- **Face**: continuous lofted nose (bridge, bulb, alae, nostrils), one upper lip
  band with a cupid's bow, lower lip volume, iris dome + pupil in front of the
  sclera, thin lash line and crease, brows on the brow ridge, four-volume ears.
- **Hair**: seven tapered locks on the cap surface sweeping over the crown.
- **Shoes**: smaller sole, lower toe box inside the upper.

Measured: 26.2k tris/character average (was 22.2k); city 42 NPCs ~1.56M tris at
the widest camera, 1,463 draw calls. Build passes, gameplay boots with no
console errors.

Still not professional quality. Known gaps: no facial expression system, no
normal/roughness maps per material yet (surfaces are procedural in-shader), the
hair is still a solid cap with strand grooves rather than cards or sculpted
clumps, hands lack a proper palm arch and the fingers are still separate tubes,
shoe lasts are boxes, and there is no AO/contact shading on the body. The next
pass should be the face (single sculpted surface + a painted face texture),
hair as layered cards, and crowd LOD to pay for the extra triangles.
