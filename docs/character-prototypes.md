# Phase 3 — character prototypes

Three candidate character pipelines, built as real models inside OUCH! and rendered
by the game's own renderer, lighting and surface shader. Nothing is a drawing.

Switch between them with a query parameter, in the game or in the studio harness:

```
/?proto=a&level=downtown&play=1        prototype A as the playable hero
/studio.html?proto=b&view=face         face close-up
/studio.html?proto=c&view=body&turn=0.7 three-quarter body
```

`?proto=` swaps only the visual bodies. It never touches the ragdoll, the joints,
the launch physics or the pose system, so what is being compared is art direction
and cost, not behaviour.

## What each one is

**A — Realistic** (`proto=a`)
Anatomical loft body: stacked torso sections (iliac crest, waist hollow, ribcage
flare, pec shelf, clavicle line), deltoid that flows out of the ribcage instead of
a ball on the shoulder, biceps and triceps bellies, forearm that tapers to a wrist
half the elbow's width, quad and hamstring mass, calf high under the knee.
Head is a deformed sphere (jaw taper, occiput, brow ridge, cheekbone, nose bridge,
lip volume) with a painted face: eyes with iris, pupil and catchlight, lash line,
brows, nose shading, lips, baked side and jaw shading. Cotton tee, dark trousers,
leather belt, low sneakers.

**B — Stylized-realistic** (`proto=b`)
The same anatomy with bolder proportions: wider shoulders, thicker limbs, a larger
head (1.12x), tighter waist. Face is painted with more graphic features (heavier
brows, bigger iris). Outfit is a bomber jacket with ribbed hem and cuffs, zip,
slash pockets, over dark cargo trousers and chunky boots.

**C — Detail showcase** (`proto=c`)
Highest density: 30-segment body lofts, a tailored coat with lapels, collar,
centre seam, buttons and pocket flaps, a lofted geometric nose on top of the
painted face, jeans with seams and creases, boots with welt, laces and heel
counter, and 26 hair cards over the cap.

All three share: one merged buffer per ragdoll body with per-vertex colour and a
per-vertex surface record (`aSurf`), so cloth, denim, leather, skin, hair and metal
keep different roughness inside a single draw call. The textured head is the one
extra draw call per character.

## Measured

| | A realistic | B stylized | C detailed | Current roster |
|---|---|---|---|---|
| Triangles | 26,994 | 18,248 | 28,202 | 26,168 |
| Meshes (draw calls) | 12 | 12 | 12 | 11 |
| Head texture | 1024² | 512² | 1024² | none |
| Distinct materials | 2 | 2 | 2 | 1 |

In-game (downtown, launch view): 705 draw calls, 490k triangles with B as the hero;
score accrued on launch, so the body survived the physics path.

## Compatibility

- **Rapier ragdoll:** all three build into the same eleven bodies at the same local
  origins (`PART_DEFS`), so joints, colliders, launch impulse, fold, flail and
  landing behave identically. Verified by playing with `?proto=b`: the hero launched,
  tumbled and scored.
- **Animation:** the NPC pose system and the hero's sling pose operate on the same
  eleven groups, so hop, walk, panic and flail all drive these bodies unchanged.
- **Costumes:** `dressCharacter()` expects the primitive part contract; these bodies
  deliberately do not use it. Hats, glasses and coats would need to be re-fitted for
  whichever prototype ships.

## Verdict

**B is the one to take to the roster**, with A's surface detail where the budget
allows.

- *Visual quality:* C wins on close inspection (coat construction, geometric nose,
  hair cards), B reads best at gameplay distance because its bolder shapes survive
  the wide camera, A is the most "correct" but also the plainest.
- *Proportions:* B and A both read as people now; B's exaggerated shoulders and
  larger head sell the arcade tone better than A's naturalism.
- *Performance:* B is 10.9k triangles cheaper than the current roster character and
  costs one extra draw call. A and C are 0.8k–2k triangles more expensive than the
  current model — affordable for the hero, not for 42 citizens without a crowd LOD.
- *Physics:* identical across all three (same bodies), so this is not a
  differentiator.
- *Animation:* identical across all three, same reason.

## Honest gaps

The head is the weak point in all three. The painted face is a real improvement
over stuck-on geometry, but the skull is still a deformed sphere: no jaw angle, no
brow shelf that reads in profile, no eyelids with thickness. Hands are still four
tapered tubes on a palm block. Hair is a cap with either grooves or cards, not
groomed clumps. There is no normal map per material, no contact AO, and no
expression system.

Before a roster rollout the head needs one real modelling pass (a sculpted head
mesh with proper edge flow, or a higher-resolution deformed base with a normal
map), and the crowd needs a lower-detail LOD to pay for it.
