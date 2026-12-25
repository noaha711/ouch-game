# Character pass — physics fit, roster audit, Nurse and 9-to-5er prototypes

This phase touched only how characters look. The game still renders with the
same Three.js scene and simulates with the same Rapier world; no engine,
dependency or collider was replaced. Every costume piece is a mesh parented to
one of the eleven existing part groups, so the ragdoll never learns that a
character is dressed.

Evidence below is from the game itself (`test/prototype-fit.mjs`, a live
downtown launch) and from the studio harness (`/studio.html?char=<id>`).

---

## 1. Physics compatibility

### What was checked, and how

| Check | Method | Result |
| --- | --- | --- |
| Accessory attachment | Every costume mesh is a child of a part's stage group; the test walks all eleven groups and asserts no cosmetic carries a body or collider | Pass — 0 loose pieces |
| Hand positioning | Nearest-vertex distance from the held prop's anchor to the hand geometry in that arm's local frame | Clipboard **3.34 cm**, briefcase handle **4.74 cm** |
| Clothing clipping | Four-angle studio renders at rest + in-game launch; no physics cloth, so this is a visual check | No visible body-through-cloth on either prototype |
| Limb movement | Same 10 joints, same limits; sleeves split at the elbow for the suit so the hinge keeps its range | `test/rig.mjs`: 535 checks, seams ≤ 2.1 cm at extreme poses |
| Ragdoll transitions | Real 11-body ragdoll, dressed, dynamic, hard impulse, 240 steps | 0.0000 mm visual drift between bodies and meshes |
| Object detachment | Props are decorative children, not bodies; nothing to detach. Physical props (wrecking ball, breakables) are untouched | By design, props stay in the hand |
| High-speed collisions | `applyImpulse(26, 34, -16)` + torque on every part, 240 fast steps; live downtown launch reaching 47,989 points | Finite transforms, no explosion, no stretching |
| Slingshot interactions | Live downtown run: pull to 74 %, release, flight, landing, scoring | Works with the new costume |

### The numbers

- Both prototypes: **15 colliders**, **11 rigid bodies** — identical to the
  undressed build. Dressing adds no mass and no collision.
- **23** costume meshes on the core (torso + pelvis) alone; all draw calls merge
  as before.
- Visual-to-physics drift after 240 stepped frames of a violent launch:
  **0.0000 mm** on every part.
- `node test/prototype-fit.mjs` → **13,748 checks, 0 failures**.
- Existing suites unchanged and green: `test/rig.mjs` 535, `test/flyer-rig.mjs`
  1,873, `test/roster.mjs` 2,522.

Live proof (`files/proto-upgraded/nurse-launch.png`): the Nurse mid-flight after
a 74 % slingshot pull, dress and clipboard following the limbs, cap on the head.

### What this does not cover

- Costumes are not simulated cloth, so a deep joint bend can still push a sleeve
  through a torso. That was checked by eye at rest and in flight, not by a
  collision solver.
- The 14 other characters were not flown in-game this pass; only the two
  prototypes were.

---

## 2. Roster audit

Sixteen characters, each rendered front-on from the current build
(`files/roster-sheet.png`). Findings are grouped by the categories the brief
asked for and ranked by how much they hurt the silhouette at gameplay distance.

### Poor body proportions

| Character | Problem | Severity |
| --- | --- | --- |
| Bonehead | Pelvis is a wide white box, wider than the ribcage, so the skeleton reads bottom-heavy | High |
| Captain Catastrophe | Coat widens the torso to almost the hat's width; shoulders look inflated | High |
| Midnight Mercy | Coat turns the whole body into one straight black column; no waist, no hem movement | High |
| Vacation Disaster | Shirt shell stops at the deltoid, leaving bare shoulder balls that read as holes | Medium |
| Jack Crash | Jacket sleeves are wide tubes, thicker than the chest line | Medium |

### Unclear visual identities

| Character | Problem | Severity |
| --- | --- | --- |
| Emerald Ace | Archer with no bow and no quiver — the one prop that would name the character is missing | High |
| Castaway | Reads as a hospital patient (white wrap, bandages, casts), not a marooned traveller | Medium |
| Noah | Deliberately plain starter, but the black top has no hood, collar or hem detail, so it reads as a placeholder | Low |
| Dusty Drifter | Satchel is a thin plank at the hip; the explorer kit does not read without it | Medium |

### Incorrectly modelled clothing

| Character | Problem | Severity |
| --- | --- | --- |
| Midnight Mercy | Trench coat is a plain cylinder — no lapels, no opening, no hem line | High |
| Vacation Disaster | Board shorts are so short they read as underwear; shirt hem is a flat cut | High |
| Castaway | Wrap has a perfectly straight hem and the leg cast is an oversized box | Medium |
| Jungle Jinx | Leaf skirt is a ring of flat triangles floating over the hips | Medium |
| Jack Crash | No collar on the leather jacket, so it reads as a brown sweater | Medium |
| Nine-to-Five | (fixed this pass) | — |

### Poorly sized accessories

| Character | Problem | Severity |
| --- | --- | --- |
| Captain Catastrophe | Tricorn is wider than the shoulders; reads as a costume hat | High |
| Riot Rex | Vest patches are a few millimetres across and vanish at any distance | Medium |
| Dusty Drifter | Satchel and canteen are undersized against the torso | Medium |
| Jungle Jinx | Boots are oversized next to the leaf skirt | Low |
| Vacation Disaster | Camera is a cluster of tiny boxes with a hairline strap | Medium |
| Crash Nurse | (fixed this pass) cap, cross, clipboard, glove cuffs | — |

### Objects held unnaturally

- **Crash Nurse** — clipboard used to float beside the hip; now rides the
  forearm with the hand over the board.
- **Nine-to-Five** — briefcase used to hang behind the hand; the rebuilt case
  puts the handle through the fingers.
- No other character holds anything. Emerald Ace should (bow or quiver), and
  that is the strongest missing-prop case on the roster.

### Needing substantial redesign

1. **Captain Catastrophe** — hat, coat width and shirt front all need rescaling
   together; piecemeal fixes will not hold.
2. **Midnight Mercy** — the coat needs a real opening, lapels and hem before any
   other detail matters.
3. **Vacation Disaster** — shoulder coverage, shirt hem and shorts length.
4. **Emerald Ace** — add the bow/quiver and rebalance the pauldron.

### Priority order for the next pass

1. Captain Catastrophe (hat + coat scale)
2. Midnight Mercy (coat structure)
3. Vacation Disaster (shoulders + shorts)
4. Emerald Ace (missing weapon)
5. Jack Crash (collar + sleeve width)
6. Castaway (wrap hem + cast)
7. Jungle Jinx (leaf skirt)
8. Bonehead (pelvis), Riot Rex (patch size), Dusty Drifter (satchel)
9. Chrome Reaper (night contrast), Noah (top detail)

---

## 3. Prototypes: the Nurse and the 9-to-5er

Both were rebuilt inside `src/costume.js` only, on the same eleven part groups.
Nothing in `ragdoll.js`, `noahModel.js` colliders or the joint list moved.

### Crash Nurse — before → after

| Before | After |
| --- | --- |
| White cylinder dress over trousers, flat visor cap, black boxing-glove hands, clip-board plank | A-line skirt with red waistband and hem trim, fitted bodice with collar and red placket, pocket cross, ID badge, cap sleeve with a rolled cuff, nurse cap with red cross, stethoscope with chest piece, nitrile cuffs, clipboard carried in the hand |

Still true to the brief: the silhouette is unmistakably medical from all four
angles, and the cap/cross survive the flight tumbling.

### The 9-to-5er — before → after

| Before | After |
| --- | --- |
| White slab shirt, giant red cone tie, sleeve tubes, thin briefcase floating at the hip, chunky sneakers | Navy jacket shell with lapels and a white shirt placket, tapered tie and knot, jacket sleeves ending at white cuffs, wristwatch, a five-part briefcase (lid, base rail, clasps, handle, nameplate) gripped in the hand, low black shoes |

The briefcase is the centrepiece: 0.30 × 0.235 m body, hinged lid, two brass
clasps, a handle loop at the palm and a brass nameplate. All four views show the
case from a different side, and the handle-to-hand distance is under 5 cm.

### The standard this sets for the rest of the roster

1. One clear silhouette cue per character (cap + dress, jacket + tie + case).
2. Every held prop must be inside the hand, not beside it.
3. Accessories sized against the body, not against the head.
4. Costume pieces split at the elbow and knee so the ragdoll keeps its range.
5. No physics changes — if a costume cannot be drawn on the existing parts, it
   does not ship.

### Where to look

- `files/prototype-compare.png` — original vs upgraded, four angles each.
- `files/proto-original/`, `files/proto-upgraded/` — full-size frames.
- `files/proto-upgraded/nurse-launch.png`, `9to5-launch.png` — in-game flights.
- `files/roster-sheet.png` — the whole roster, front view, current build.

### Not done, on purpose

The remaining fourteen characters are untouched. The prototype direction needs
to be reviewed before it is applied to the roster, as the brief asked.
