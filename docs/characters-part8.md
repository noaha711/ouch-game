# PART 8 — the flyer gallery and a model pass

## 8.1 A quote instead of a paragraph

Every flyer now has a `quote` in `src/characterCatalog.js`: one line in their own
voice, thirty to fifty characters. The long `description` is still in the
catalog (the catalogue and compat tests read it, and it stays as the written
record), but the gallery no longer shows it.

The plate under the flyer now reads, in this order:

1. the rarity, as a coloured dot and a word;
2. the name, 28–40 px, stepped down a size only if it would not fit;
3. `tagline`, 9 px, gold, letter-spaced ("ALL HANDS, NO HOPE");
4. the quote, 13–16 px, weight 800, in white over a rarity rule.

| flyer | quote |
| --- | --- |
| Noah | Hoodie up. Plan: none. Vibes: immaculate. |
| Chrome Reaper | I was built to lift crates. Now I lift the whole street. |
| Dusty Drifter | Seen this temple before. It ended badly. Let us go. |
| Emerald Ace | My kingdom forgot me. The roof did not. |
| Viper Vale | Always know your exit. Ideally two. |
| Jungle Jinx | The jungle taught me everything. Except maps. |
| Jack Crash | Prepared for everything. Packed nothing. |
| Riot Rex | They banned me from a library. I was only browsing. |
| Crash Nurse | This will not hurt. Probably. Sign here. |
| Midnight Mercy | I only work Tuesdays. After midnight. Do not ask. |
| Bonehead | No organs, no fear. Sorry about your window. |
| Captain Catastrophe | Rocks ahead? Good. That is where the treasure is. |
| The 9-to-5er | I have a meeting at four. This is not it. |
| Throttle | I never got off the bike. Problem solved. |
| Castaway | Day four hundred and twelve. Still smiling. Ow. |
| Vacation Disaster | The brochure said relax. This is close enough. |

## 8.2 The layout

- **Portrait phone** keeps the sheet at the bottom, with the larger quote and
  the same rail and one button. The name is never clipped; the price line and
  the "NEED … MORE" line are unchanged.
- **Wide screens** (720 px and up, or any landscape window taller than 560 px)
  switch the screen to two columns: the model on the left, the whole plate on
  the right at 420 px, left-aligned, with a 50 px action button. Landscape
  phones keep their own existing sideways layout.
- The 44 px tap rule for small controls is untouched, and the prices,
  ownership, unlock and purchase flow are the same code.

## 8.3 The model pass

Looked at in the character studio (`studio.html?char=…&view=body&angle=three`)
at 560 × 760, against a plain floor, so the silhouette and the joins are easy to
see. Seven flyers were opened: The 9-to-5er, Crash Nurse, Vacation Disaster,
Captain Catastrophe, Castaway, Bonehead, Riot Rex.

Fixed:

- **The 9-to-5er's briefcase** hung 10 cm below the hand, with the handle out of
  reach. The whole case is raised 0.103 and pulled 0.013 closer, so the handle
  now passes through the closed palm.
- **Crash Nurse's clipboard** floated in front of the hip, clear of the hand.
  It now sits in the palm and is turned 0.5 rad out of the body, so it reads as
  a board from the front instead of a flat edge.
- **Vacation Disaster's camera** was a dark box sunk into the chest with a
  single disc for a lens. It is now a body with a lens ring and a dark front
  element, a flash, and a two-part strap that runs over both shoulders.
- **Vacation Disaster's sunglasses** temple arms floated beside the head; they
  now sit against the skull.
- **Captain Catastrophe's tricorn** floated above the hair. The whole hat is
  lowered 0.029 so the brim rests on the crown.
- **Castaway's head bandage** sat on top of the skull like a ring. It is lowered
  to the forehead and widened to the skull.

What was checked and left as it is: body proportions (head, torso, arm and leg
lengths read as a stylised adult), the sculpted shoes and hands, the coats and
dresses, the shell/cuff construction on the medical and office outfits, and the
ragdoll joints, which are shared by every flyer and unchanged.

Not fixed, seen and judged acceptable: the skeleton's iliac blades read slightly
rounder than a real pelvis, and the punk vest patches sit a few millimetres
proud of the fabric. Both are within the cartoon-realistic direction.

Not checked: how these changes look in motion during a launch and a ragdoll
collapse, and on a real device.
