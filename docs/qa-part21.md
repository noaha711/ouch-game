# Part 21 — final QA and testing

Three kinds of test, kept apart in every line below:

- **Automated** — a Node script runs the real game modules, no browser (`npm test`,
  `test/*.mjs`).
- **Simulated** — a Node harness builds the real level, ragdoll and physics world
  and drives them with scripted throws at 120 Hz (`npm run stress`, `test/sim.mjs`).
- **Actual gameplay** — a browser loads the game and a real pointer drag pulls the
  sling, in the cloud browser. No physical device was used: this environment has
  no GPU and no OS share sheet, so frame rate, heat, touch feel and the native
  share sheet are not tested.

Browsers used: Chromium in the cloud browser at 390 × 844 and 375 × 667, game
loaded from the chat's dev server. Where a test needed a clean save, a new
browser context was created; the chat profile's own save was read, one grant was
put back, and no key was cleared.

## 1. Character gallery — actual gameplay

| Test | Result | Evidence |
| --- | --- | --- |
| Character selection | **PASS** | thumbnail 3 → VACATION DISASTER (3 / 16); next arrow → CASTAWAY (4 / 16) |
| Swiping between characters | **PASS on the roster screen, N/A on the gallery** | on CHOOSE YOUR FLYER a left drag moved NOAH → THE 9-TO-5ER and a right drag moved back; the gallery's own drag spins the model (`DRAG TO SPIN · TAP A SCENE`), which is the design |
| Backdrop selection | **PASS** | owned chip tap → "URBAN JUNGLE HUNG", chip marked hanging, save `chosen:"street"` |
| Backdrop purchasing | **PASS** | SPLASH WORLD: confirm bar 3,500 → balance 30,000 → 26,500, chip unlocked, note "SPLASH WORLD UNLOCKED" |
| Backdrop equipping | **PASS** | bought THEME PARK (2,500) then re-hung URBAN JUNGLE: no charge, one chip hangs at a time, save follows |
| Purchase confirmation | **PASS** | CANCEL closed the bar with 0 charged (30,000 → 30,000) |
| Insufficient funds | **PASS** | with 0 bucks a locked chip showed "NEED 3,500 MORE OUCH BUCKS" and did not open the buy bar |
| Character purchase | **PASS** | confirm sheet: price 5,000, "AFTER PURCHASE: 15,000"; CANCEL left 20,000; CONFIRM took 5,000 and equipped the flyer; reload kept it |
| Composition | **PASS** | the shot is keyed by flyer + backdrop and rebuilt when either changes |
| Sharing | **PASS (fallback), native path unverified** | with `navigator.share` removed the gallery's SHARE saved `ouch-gallery-noah.jpg`; the native share sheet cannot open here |
| Exported image quality | **PASS** | gallery photo 1080 × 1350 JPEG, about 258 KB |

## 2. Daily launch — actual gameplay, with a seeded save for stages 2 and 3

| Test | Result | Evidence |
| --- | --- | --- |
| Free daily attempt | **PASS** | release wrote `ouch.launch.v1` with `lastAt` and `nextAt` 24 h later; screen went to "NEXT FREE LAUNCH: 23:59:39", 1 OF 3 USED |
| Second attempt, 500 | **PASS** | offer "ONE MORE GO · 500 OUCH BUCKS"; sheet price 500, "AFTER PURCHASE: 19,500"; balance 20,000 → 19,500 |
| Third attempt, 1,000 | **PASS** | sheet kicker "FINAL SPIN", price 1,000, balance 5,000 → 4,000, save `paidBought:2` |
| Confirmation and cancellation | **PASS** | CANCEL charged nothing and closed the sheet; CONFIRM charged once |
| Insufficient currency | **PASS** | wallet 300: "SHORT BY 200 OUCH BUCKS", "NOT ENOUGH OUCH BUCKS", CONFIRM hidden, GET OUCH BUCKS shown, nothing charged |
| Currency deductions | **PASS** | 500 and 1,000 taken once each; the paid launch then paid 250 and 250 back through the wallet |
| Attempt persistence | **PASS** | `paidBought` / `paidTaken` kept across reloads; the tile row reads FREE / 500 / 1,000 with TAKEN or TAKE IT |
| Daily cooldown | **PASS** | countdown counts down and the LAUNCH button stays disabled while cooling |
| Maximum three attempts | **PASS** | 3 OF 3 USED, "ALL THREE ATTEMPTS USED TODAY", offer becomes "BACK TOMORROW", venue shows "DAILY LAUNCH COMPLETED FOR TODAY" |

Not exercised: the prize card's COLLECT button on a free miss-to-win run. The
first real free launch was still in flight when the test set moved on, so the
payout was only seen on the two paid launches (balance +250 each).

## 3. Challenge Arena — all 15 mini-games, actual gameplay boot

Every game was loaded from `?challenge=<id>&play=1` and its HUD read:

| Game | Cup | Goal shown | Throws | Built |
| --- | --- | --- | --- | --- |
| Human Bowling | STREET MAYHEM | SCORE 20 PTS | 6 OF 6 BALLS | yes |
| Target Hunt | STREET MAYHEM | SCORE 900 PTS | 3 OF 3 THROWS | yes |
| Explosive Frenzy | STREET MAYHEM | SCORE 1,800 PTS | 2 OF 2 THROWS | yes |
| Splash Bullseye | SPLASH MAYHEM | LAND WITHIN 6 m OF THE RING | 3 OF 3 THROWS | yes |
| Cannonball | SPLASH MAYHEM | SPLASH AT 8 M/S | 2 OF 2 THROWS | yes |
| Deck Dash | SPLASH MAYHEM | SMASH 3 TARGETS | 2 OF 2 THROWS | yes |
| Wave Rider | SPLASH MAYHEM | BANK 1,600 PTS | 2 OF 2 THROWS | yes |
| Human Pinball | TOTAL MAYHEM | SCORE 2,500 PTS | 3 OF 3 THROWS | yes |
| Demolition Derby | TOTAL MAYHEM | SCORE 40,000 POINTS | ONE THROW | yes |
| Park Rampage | TOTAL MAYHEM | SCORE 30,000 POINTS | ONE THROW | yes |
| Airborne Assault | TOTAL MAYHEM | SCORE 2,400 PTS | 2 OF 2 THROWS | yes |
| Carnival Bowling | PARK MAYHEM | SCORE 20 PTS | 6 OF 6 BALLS | yes |
| Ferris Launch | PARK MAYHEM | SCORE 2,400 PTS | 2 OF 2 THROWS | yes |
| Teacup Landing | PARK MAYHEM | LAND WITHIN 6 m OF THE RING | 3 OF 3 THROWS | yes |
| Castle Demolition | PARK MAYHEM | SCORE 25,000 POINTS | ONE THROW | yes |

- **Instructions:** each HUD states the cup, the game name, one plain goal, the
  throws left and a live progress line ("0 PINS THIS BALL · 0 PTS", "0 / 3
  RINGS · 0 m", "FRAME 1/3 · 0 STRIKES"). No page error on any of the 15 loads.
- **Dedicated environments:** a challenge loads its own level with its own arena.
  Human Bowling on downtown builds 368 props against 358 in plain Play, so the
  ten arena props exist only in the challenge, and plain Play has none of them.
- **Real throw:** one full drag in Human Bowling released at power 0.99 and scored
  168 points; the score metric stayed 0 pins and the run kept waiting for ball 2 of
  6, which is the designed six-ball loop. One throw into all 15 games was not
  driven — the 3D loads in this software renderer are slow.
- **Theme Park challenges:** all three (Carnival Bowling, Ferris Launch, Teacup
  Landing, plus Castle Demolition) build on `themepark` with 274 props and the park
  HUD, separate from plain Play on the same level.

## 4. Theme Park — actual gameplay

| Test | Result | Evidence |
| --- | --- | --- |
| Castle destruction | **PASS for the destruction path, partly** | `level.breakCastle({x:150,y:7,z:0})` broke 2 sections (`battlement--1`, `battlement-1`), hid them and removed their bodies. Not driven by a real blast in the browser. |
| Castle collisions | **not directly tested** | the castle sections have fixed cuboid colliders; a real throw into the castle was not made in this pass |
| NPC movement | **not shown in this pass** | 117 NPC rigs exist; the four sampled were idle standers (chat / look) and did not move in 2.2 s. The NPC audit (`test/npc-audit.mjs`) passes |
| Mascots | **PASS (present)** | 9 mascot props, four kinds: bunny, cow, wasp, elf. Their walk/gesture animation was not watched frame by frame |
| Environmental props | **PASS** | 274 props, 1629 bodies, 2021 colliders; scoring on prop contact seen (176 → 1,747) |
| Flying fairies | **PASS** | 6 on the phone profile; every sampled fairy moved between samples (e.g. fountain 88.57,6.03,2.04 → 88.39,6.02,2.76) |
| Fairy collisions and scoring | **PASS (hit path), swept test automated** | a fairy hit while the turn was live paid 1,200: launch score 0 → 1,200, HUD "1,200" and "+1,200 this launch", notice "FAIRY DUST!", `chainTypes` = `["fairy"]`. The swept hit test itself is covered by `test/fairies.mjs` (passes) |
| Combo scoring | **PASS (first hit)** | the combo chip stays hidden until the second hit; the first fairy hit registers the chain type and the notice |
| Audio | **partly** | `audio.fairy()`, `audio.combo()` and the level ambience calls all ran without error; the profile is muted, so nothing was heard, and no listening test was done |
| Ride interactions | **PASS (train)** | the park express keg moved (185.37,−4.71) → (185.59,−3.34) over 2.2 s, so the train runs and carries its seats |
| Performance | **measured** | aim view: 515 draw calls, 425k triangles, 34 programs, 1629 bodies, 328 MB heap |

## 5. All three levels — actual gameplay

| Test | Level | Result |
| --- | --- | --- |
| Slingshot power 0–15 % | Urban Jungle | 14.1 % pull released, body left the sling and settled at (−9.1, 1.6, 0) inside the field, Ouch 4, score 0 |
| Normal launch | Splash World | 39 % pull, body to (−5.9, 1.3, 0), score 0 → 84, within field |
| High-power launch | Urban Jungle | 100 % pull, 29.97 m/s, body stays in the field (x −3.2), score 176 → 1,747 |
| Collisions | all | prop contacts scored on both street launches; water park scored 84 on landing |
| NPC behaviour | all | 51 NPCs downtown, 132 in the water park, 117 in the theme park; the NPC audit passes; no NPC was deliberately run over in this pass |
| Environmental props | all | 358 downtown, 617 water park, 274 theme park |
| Audio | all | every sound call returns without error; no audible check (muted profile, no speakers) |
| Performance | all | downtown 1087 calls / 657k tris / 1030 bodies; water park 1246 / 609k / 2083 bodies / 4853 colliders; theme park 515 / 425k / 1629 bodies |
| Level boundaries | all | the body stayed within `xMin..xMax`, `±zHalf` on every measured launch |
| Ragdoll | all | automated `test/ragdoll.mjs` reports one failure ("high: no bounce off the deck at all"); `test/sim.mjs` passes 10/10 launches, no NaN, no torn joints |

## 6. Automated and simulated suites

**Automated, all passing (0):** challenge-rules, challenges, challenge-arena,
modes, launch-envelope, aim, combos, fairies, daily-launch, daily-arena,
daily-air, store, catalog, roster, save, wallet, park-attractions, park-launch,
wrecking, breakable, collision-audit, npc-audit, perf-audit, world-audit,
prop-audit, sim, modes (14 checks), audio, ambience, music, scream.

**Automated, failing:**

- `test/ragdoll.mjs` — "high: no bounce off the deck at all" (1 failure).
- `test/mix.mjs` — 3 failures: library 11.88 MiB against a 6 MiB budget;
  compression at 18.1 % of decoded size; 3 stereo takes where a phone expects mono.

**Simulated, failing:**

- `npm run stress` → `test/stress-urban.mjs`: "sling matrix: 6/12 launches touched
  nothing", "movable objects: the body hit props but nothing moved 25 cm",
  "object burst: twelve balls landed on a prop cluster and only 1 prop moved".
  Deterministic across two runs.
- `stress-splash` and `stress-extreme` pass.

None of these failures were introduced by this QA pass: no game file was changed
to run these tests. They are open items in the street's physics expectations and
in the shipped audio library.
