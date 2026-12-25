# Phase 6 — Level and environment audit (all playable maps)

Date: 2026-12-23

## 1. What was checked

I ran the existing headless physics and environment tests for every map:
Urban Jungle (downtown city), Water Park (Splash World), Theme Park, and the
Daily and challenge layouts. I also wrote small measurement scripts for the
places the tests flagged.

Every test was run on the real game levels with the real ragdoll. No preview or
browser render pass was done in this phase (see Limits).

## 2. Test evidence

### First full sweep

Batch 1 — 24 of 25 passed:
daily-air, air-vents, breakable, castle, city, clearance, coaster-ragdoll,
daily-arena, drift, grounding, interactive, npc-reaction, park-attractions,
park-zones, phase6-collisions, phase6-env, pool-bombs, street-water, subway,
urban-phase7, vehicles, water-lunge, west-end, wrecking.
Failed: theme-rides (3 checks).

Batch 2 — passed:
dragon, coaster, collision-audit, creatures, critters, interaction-audit,
lazy-river, npc-audit, phase16-extra-rides, phase5-ride-audit, sim, water-play,
world-audit, stress-urban.
Failed: clipping-sweep (1), phase11-coaster (3), prop-audit (2).

### After the fixes below

All of these were run again and passed:

- theme-rides, phase11-coaster, prop-audit, clipping-sweep, park-zones
- clearance, coaster-ragdoll, interaction-audit, npc-audit, npc-reaction,
  phase6-collisions, phase6-env
- world-audit, creatures, critters, stress-urban
- collision-audit, phase5-ride-audit, phase16-extra-rides, park-attractions
- castle, sim, phase15
- `npm run build` passes (vite build, 5.34 s).

Result for the final state: **0 failing checks** in every test run for this phase.

### What the tests cover, per map

- **Urban Jungle**: city blocks, streets and sidewalks (city, clearance,
  collision-audit, world-audit, prop-audit, clipping-sweep), train and tunnel
  route (subway, theme-rides has the park train), vehicles and grounding
  (vehicles, grounding, drift), breakable and explosive props (breakable,
  wrecking, interactive, street-water), west end and phase 7 city changes
  (west-end, urban-phase7), flyer vs. buildings (collision-audit, stress-urban).
- **Water Park**: slides and pool entry (water-play, park-attractions), lazy
  river current (lazy-river), pool explosives (pool-bombs), air vents
  (air-vents), wave pool and water lunge (water-lunge), zones and clearance
  (park-zones, phase6-collisions, phase6-env), loose props (prop-audit), drop
  test on 24 platforms (clipping-sweep).
- **Theme Park**: rides (theme-rides, coaster, coaster-ragdoll,
  phase11-coaster, phase16-extra-rides, phase5-ride-audit, dragon), creatures
  (creatures, critters), castle (castle), volcano and manor entry (phase15),
  props (prop-audit), drop test on 24 platforms (clipping-sweep), collisions and
  zones (collision-audit, phase6-collisions, phase6-env, park-zones, clearance,
  world-audit, stress-urban, sim), NPC and prop interaction (npc-audit,
  npc-reaction, interaction-audit).
- **Daily and challenge layouts**: daily-air, daily-arena.

## 3. Real defects found and fixed (Theme Park, `src/themepark.js`)

1. **Planetarium and Big Top walls were at the wrong place.**
   In `outerSolids()` the drum entries set `z: 0` and `z: 1`, which replaced
   the real z of the two buildings. As a result a 12-piece, 4.6 m tall ring
   stood in open ground at (145.8, 0) instead of the planetarium at
   (145.8, -29.3), and a 3 m tall ring stood at (167.7, 1) instead of the Big
   Top at (167.7, 20.2). The drawn buildings themselves had no wall colliders,
   so a flyer went straight through them.
   Fix: use a separate `door` flag for the Big Top opening, so the rings keep
   the real x and z of the buildings.
   Checked: shooting the ragdoll at 14 m/s at the Big Top east wall and at the
   planetarium wall bounces it back outside (rests 1.1-1.4 m outside the wall).
   Walking in at 4 m/s through the Big Top west opening ends inside the tent
   (6.71 m from the centre). No colliders remain at the two old spots.

2. **A crate pile and a cafe table stood inside the planetarium.**
   With the real walls in place, prop-audit found the 5-crate pile `ringX`
   inside the planetarium, and the table `ringTable2` poking into its wall
   (with its chair `ringChair3`).
   Fix: crate pile moved from deg 340 to deg 350 at r 74 (open grass south of
   the dome); table and chair moved to deg 330 r 64.5 and deg 331.5 r 63.1.

3. **A walking guest went through the Big Top back wall.**
   `walkTop` walked from deg 8 to deg 20 at r 96, a straight line through the
   tent. Fix: moved to deg 24 to deg 34 at r 96 (clear open path, checked
   against every static and prop).

4. **A park bench sat inside the funhouse front wall.**
   The inner stop item bench at (50.04, 12.36) overlapped the rotated front
   wall piece of the funhouse. Fix: the stop moved from (49.2, 11.5) to
   (45.5, 7.5), which is clear on all sides.

5. **Volcano rock colliders stood up to 1.1 m outside the drawn rock.**
   Each of the six rock rings was centred on the drawn radius, so its outer
   face was 0.5 m proud of the rock (and its 18-gon corners about 1.1 m out).
   This made a thin invisible wall around the volcano, and the explosive crate
   `volcanoBoom2` spawned 0.21 m inside the lower ring (it settled 0.2 m on
   load).
   Fix: ring radii tightened so each ring's outer face sits on the drawn rock
   surface and reaches in to the next shelf.
   Checked: prop-audit now finds 0 props in a wall, 0 floating, 0 outside.

6. **The FIREWORKS board and its post stood inside the volcano rock.**
   The board of the firework rack was 0.4-0.7 m inside the drawn lower rock
   skirt. (The rack collider itself was clear; the earlier flag was a false
   reading from unrotated box maths.)
   Fix: `SHOW_RACK` moved 1.6 m radially out, from (139, 76) to (140.1, 77.16).
   Checked: board and posts now stand at r 10.7+ from the volcano centre, the
   rock there is about 9.8 m, and phase15 and prop-audit pass.

## 4. Test-only repairs (no game change)

- `test/theme-rides.mjs`: the train and ferris checks used old geometry
  (floor height and an open top). Train drop raised from `seat.y + 1.25` to
  `seat.y + 1.6`; ferris lands a lying body inside the roofed gondola and
  shoves it out through the open front.
- `test/phase11-coaster.mjs`: the flyer size was measured while the ragdoll
  was still dynamic at the origin and scattered; it is now held in its rest
  pose first.
- `test/clipping-sweep.mjs`: a platform with a pole at its centre now gets a
  clear spawn point instead of the pole; the "sank into the box" check now uses
  the box's own rotated footprint.
- `test/prop-audit.mjs`: the in-wall check now uses the static's rotation, so a
  turned wall is not read as its unrotated box.

## 5. Limits

- This phase was headless only. I did not look at the game in a browser, so
  **textures, z-fighting, floating look and exact visual alignment were not
  checked by eye**. The fixes above rest on measured coordinates and physics
  runs.
- No real phone test was done.
- Drop tests (clipping-sweep) sample 24 boxes per map, not every object one by
  one.
- The pre-existing uncommitted edits in the worktree were left as they were.
  No commit, push or deploy was made. Backups of the five edited files are in
  `tmp/p6-backup/`.
