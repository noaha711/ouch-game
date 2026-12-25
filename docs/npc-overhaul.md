# Phase 6 — NPC graphics overhaul

Prototype **B (stylized-realistic)** from Phase 3 is now the crowd character. Every
citizen is built with the same anatomical pipeline as the player: lofted torso and
pelvis stacks, tapered limbs with real joints, sculpted hands, a deformed skull with
a painted face, and a full head of hair. Nothing in the physics, pose, scoring or
ragdoll code changed: a citizen still has the same eleven `PART_DEFS` bodies, so
every reaction the game already had keeps working.

## What produces the variety

`src/npcCharacters.js` maps an identity from `src/npcCrowd.js` onto the prototype
builder through a `spec`, so one code path covers the whole roster.

| axis | source | range |
| --- | --- | --- |
| build | `body` on the outfit entry | lean, average, stocky, tall, short, heavy, slim |
| skin | palette | 8 tones |
| hair | `hairStyleFor()` | bald, buzz, short, spiky, curly, long, ponytail, bun |
| hair colour | palette | 7 tones from black to blond to grey |
| face | painted canvas texture | 6 skull shapes × brow/lip/eye variation |
| outfit | `wearFor()` | hoodie, tee, shirt + tie, bomber, coat, rash guard, tanks, swim |
| legs | palette | jeans, shorts, board shorts, trousers, swim trunks |
| shoes | palette | sneakers, boots, sandals, flip-flops, bare feet |
| accessories | `accessoryPart()` | caps, sun hats, visors, shades, swim caps, headbands, chokers, backpacks, lifeguard cross + whistle, utility belts, towels, scarves |

Accessories are extra geometry merged into the body part they belong to, so a cap or
a backpack costs triangles but never a draw call.

## Casts

Urban Jungle keeps its 20-entry pedestrian roster (office workers, couriers,
skate kids, dog walkers, tourists, construction, security) and now reads as a crowd
of different people rather than the same figure recoloured.

Splash City adds a park roster: swimmers in trunks and one-pieces, rash-guard
surfers, sun-hat tourists in Hawaiian shirts, kids in kids' swimwear, and lifeguards
in red with a white cross on the chest, a whistle and a sun hat.

## Cost

Measured in the running game (`?level=…&play=1`, start view):

| level | NPCs | draw calls | triangles |
| --- | --- | --- | --- |
| Urban Jungle | 42 | 1,353 (was 1,463) | 941k (was 1.56M) |
| Splash City | 145 | 1,665 | 1.09M |

One citizen is 16,826 triangles in 12 meshes, down from roughly 26k for the old
primitive path. Face textures are 192 px and keyed by a quantised signature
(skin tone, hair tone band, face family, gender), so the 145-strong park shares a
few dozen textures instead of one per citizen.

## Verification

- `npm run build` exits 0.
- Both levels load with no page errors and no missing-part warnings.
- The player launch still scores (838 in a downtown run).
- Eleven citizens woken by hand in the running game ragdoll correctly: the meshes
  follow all eleven bodies, limbs flail, and the figures fall and settle.
- Hit reactions, blast clears, colliders and combo scoring use the untouched
  `activateNpc` / `poseNpc` paths.

## Known roughness

- Shoulder caps on long-sleeved outfits still read slightly padded, especially on
  stocky builds.
- Swim trunks are a single lofted shell; on very short builds the waistband sits a
  centimetre low.
- Sandals keep the shoe colour of the outfit palette, which is sometimes brighter
  than a real flip-flop.
