# THEME PARK — Level 3 plan and system map

Status: **inspection complete, no game code changed yet.**
Method: static reading of the working tree on 2026-12-08 by three read-only
inspectors plus the main agent. No gameplay was run for this document. Every
line number is from that tree and will drift as soon as code moves.

Two blockers are recorded at the end. They must be cleared before the level is
built as asked.

---

## 1. How the existing game is put together

Engine: Three.js for drawing, Rapier 3D for physics. No other engine is present
and none will be added.

| System | Entry point | Notes |
| --- | --- | --- |
| Boot / level id | `src/main.js:21-36` | Reads `?level=`; only `waterpark` and `daily` are recognised, anything else falls back to `downtown`. |
| Scene build | `buildScene()` `src/main.js:1030` | Draws `level.statics`, then branches: street, park (`buildParkScene`), or daily. |
| Level contract | `src/level.js:1671` and `src/park.js:5101-5140` | Returns `{ statics, props, shops, bounds, reset, snapshot }`; the park adds water, pools, chutes, jets and buoyancy. |
| Props | `src/props.js:1707-1763` | A prop type with no `buildPropVisual` case draws nothing. |
| NPCs | `src/npcCrowd.js`, `src/npcCharacters.js` | NPCs are props with `type:'npc'`, posed by `initNpcRigs` (`main.js:4993`). |
| Breakables | `src/breakable.js`, `src/config.js:386` | Only `crate`, `barrier`, `window`, `vanGlass` map to a break kind. |
| Ragdoll | `src/ragdoll.js:104`, built `main.js:1185` | Slingshot maths is pure and testable in `src/aim.js`. |
| Scoring / results | `src/scoring.js`, `hud.showResults` | Fed from `main.js:3143-3193`. |
| Replay | `src/replay.js:28` | 20 Hz, 45 s, 320 subjects, ~8 MB worst case. |
| Audio | `src/audio.js:359` | Menu loop plus a Splash World synth band; beds per level in `src/level-ambience.js:32`. |
| Wallet / save | `src/wallet.js`, `src/roster.js`, `src/challenges.js`, `src/dailyLaunch.js`, `src/missions.js` | All `localStorage`. |

### Save data that must never be lost

`ouch.wallet.v1`, `ouch.iap.v1`, `ouch.roster.v1`, `ouch.challenges.v1`,
`ouch.missions.v1`, `ouch.launch.v1`, `ouch.launch.intro.v1`, `ouch.options`,
`ouch.hints.seen`, `ouch.bestLaunch`.

A new level must only **read** these. No new level may clear or rewrite a key
that another system owns.

---

## 2. What a third level needs to be first-class

Checklist taken from the code, not from preference:

1. Id recognised at boot (`main.js:21-27`) and in `FIELD` (`main.js:49`).
2. A factory branch (`main.js:1177-1181`) and a scene branch (`main.js:1037`).
3. `{ statics, props, shops, bounds, reset, snapshot }` returned from the level.
4. A ground rect for the out-of-bounds rule.
5. Prop visuals for every new prop type.
6. NPC props for the crowd, with rig poses.
7. Break kinds for destructible structures.
8. `LEVEL_BEDS` entry (`src/level-ambience.js:32`), or the level is silent.
9. `LEVEL_COMBOS` entry (`src/combos.js:13-36`), or `test/combos.mjs` fails.
10. Loading hints in `LEVELS` (`menu.js:799`) — the empty list today shows the
    fallback line.
11. Card photo in `public/levels/`.
12. A launch strength in `config.js:49`.
13. `reset()` restoring props, shop walls and kinematic routes.
14. The `comingSoon` flag removed from `menu.js:829` **last**, when the level is
    actually playable.

## 3. Every place that assumes exactly two levels

Code changes required for a third id, found by search:

- `main.js:21-27, 28, 33, 49, 967, 1037, 1177-1181, 1225, 1756, 3318, 4369,
  4433, 4813, 5831, 5939, 6567, 7177-7229`
- `menu.js:2603` (`locationOf` ternary), `menu.js:771` (`LEVELS`)
- `missions.js:39` (`LEVEL_NAMES`), `missions.js:177-178` (reward pools)
- `challenges.js:69-281` (every challenge carries `level:'downtown'|'waterpark'`)
- `combos.js:13, 22`
- `level-ambience.js:32-33`
- `aim.js:47`, `config.js:45, 49`
- `economy.js` `SPECIAL_REWARDS`: 20 street ids, 15 park ids, zero Theme Park ids
- `test/ambience.mjs` asserts the bed keys are exactly `daily, downtown, waterpark`
- `test/world-audit.mjs:22-45` and `test/npc-audit.mjs:33-34` hold literal
  two-entry level tables

## 4. How a third level hooks into the test harnesses

Existing: `world-audit`, `prop-audit`, `npc-audit`, `perf-audit`,
`stress-urban`, `stress-splash`, `stress-extreme`.

A new level needs its own stress case (`test/stress-themepark.mjs`) plus an entry
in the audit tables, or the harnesses silently keep testing two worlds. The
`extreme` sweep already covers both current levels and is the cheapest place to
add a third.

## 5. Staged build order

Each stage ends with `npm run build` and the smallest test that covers it.

1. **Plumbing** — id, factory, scene branch, `FIELD`, empty but valid level,
   `LEVEL_BEDS`, `LEVEL_COMBOS`, `config.js` speed. `comingSoon` stays on, so the
   card still cannot load it.
2. **Ground, sky, layout** — paths, plazas, terraces, boundary, spawn, camera and
   fog tuned for the new map size.
3. **Landmark structures** — the big silhouette pieces from the reference
   photographs.
4. **Rides as props** — carousel, ferris wheel, teacups, swinging ship. These are
   kinematic props first; a rideable coaster is a later, separate step.
5. **Carnival games and food stands** — destructible and interactive.
6. **Crowd and NPC beats.**
7. **Destructibles and physics set pieces.**
8. **Audio bed and one-shot SFX.**
9. **Rewards** — challenges, combos, special reward ids.
10. **QA** — audits, stress, [LEVEL-AUDIT.md] and [RELEASE-QA.md] sections,
    then the `comingSoon` flag is removed.

## 6. Blockers

1. **The six reference photographs are not in this chat.** The source list has
   only game screenshots and the Theme Park card art I made earlier. The brief
   says to use the photographs for atmosphere, attractions, layout, colour and
   architecture. Building the level without them would be inventing a generic
   park, which the brief forbids.
2. **The request stops after PART 1.** There is no PART 2 onwards: no list of the
   polish changes for menu, logo, currency, gallery, challenges, trophies, music,
   level select, loading, Daily Launch, characters, replay or results, and no
   Theme Park specification.

## PROGRESS

**Stages 1 and 2, first pass — 2026-12-08.** Built from the three supplied
photographs (castle, daylight midway, dusk fairground).

- `src/themepark.js` added: `THEME_GROUND` (162 m x 92 m), `themeSolids()`,
  `createThemeParkLevel()`, `buildThemeParkScene()`.
- Wired into `main.js`: level id, `IS_THEME`, `FIELD`, level factory, scene branch.
- Level name in `missions.js` (`OUCH! PARK`) and the menu's `locationOf`.
- Launch power in `config.js` (`themepark: 1.45`).
- In the park so far: paved floor with a lighter boulevard, entrance arch and two
  ticket booths, fountain with flower beds, 12 striped food stands, 8 big tops,
  lamp posts with bunting, a 14-cabin ferris wheel with boarding deck, the
  blue-roofed castle with gold spires and gatehouse, and a post-and-rail fence.
- Physics: 48 solids, none thinner than 0.15, none outside the bounds, a floor
  whose top is exactly y = 0. A downward ray hits the castle at 26.0, the wheel
  deck at 0.7, a stall at 2.7, a big top at 2.8, and the open boulevard at 0.0.
- Drawing: 728 meshes / 13,606 triangles / 46 groups, no NaN positions, bounds
  x -34..152, y 0..41.7, z -58..58.

**Second pass — the ride photographs.** Added, and seen on screen in the browser:

- Swing tower: 33 m mast, lit crown, ten arms with paired chains and seats, turns
  at 0.5 rad/s.
- Balloon ride: pink column, six striped balloons over wicker baskets, bobbing on
  a sine per gondola, turning at 0.32 rad/s.
- Windmill: wooden tower, eight-sail mill head turning at 1.15 rad/s, and four
  wooden bench swings under it.
- Little striped game booths down the near end of the boulevard, strings of bulbs
  across it, planters and benches along both edges.
- Castle windows, a gold-ringed rose window, and the castle moved from x = 124 to
  x = 100 so it closes the view instead of sitting in the haze.
- The park got its own fog band (150-520 m) so the far end is not washed out.
- Ride animation is one hook in `main.js`: `themeRoot.userData.update(dt, simTime)`.

**Third pass — the carousel and coaster photographs.** Added:

- Carousel pavilion: stone base, red drum, ten horses on gold poles, a striped
  canopy from a shared canvas texture, bulb ring and finial. Turns at 0.26 rad/s.
- Red coaster: one closed Catmull-Rom curve, two rails as a single instanced mesh
  (840 instances), ties, 35 posts, and a four-car train that runs the loop. The
  track is decoration; it has no collider yet.
- Hot-air balloon drifting over the park, and hedges round the plaza.
- Equations checked in Node: 1,299 meshes, 30,384 triangles, 9 turning groups, and
  no NaN position or quaternion after 600 update frames.

Still plain on screen: the light is flat, the castle reads as a mass, the near
boulevard is wide and empty, and the helicopter that circles every level sits
right over the entrance here. The coaster's two crossings were raised to 16 m so
they arc over the view instead of cutting the castle in half.

What the screenshots show and what it still is not: the park reads as a fairground
now, but the light is flat, the castle is still a simple mass, and there is not one
loose prop to hit. 1,160 meshes is also too many draw calls for a phone; the tents
and fences need merging before this ships on mobile.

Still open, in brief order: props and stalls that can be hit, a carousel and the
coaster, the crowd, the audio bed (`LEVEL_BEDS`), combos, rewards, a stress case,
mesh merging for the phone profile, and only then removing `comingSoon` from the
card. The level has no loose props, no NPCs and no sound of its own, so the card
stays COMING SOON.

## Polish gaps already visible in the code

These are facts from the code, not from watching the game.

- Loading: a fixed 3 s timer unrelated to real build time (`menu.js:2941`).
- Level picker: the `1 / 3` counter counts an unplayable card; hint text is
  hardcoded; no lock or price state although `PRICE_BANDS.level` exists unused.
- Wallet: `bucks()` turns a negative into 0 silently (`economy.js`), and the
  per-screen chip repaint scans the whole document (`menu.js:2897`).
- Gallery: `1 / 16` is hardcoded in markup until first paint; every arrow tap
  disposes and rebuilds the model.
- Trophies: no dedicated screen — only the legends list.
- Replay: memory only, lost on reload; the 320-subject cap stops recording with
  no on-screen warning; caps are not per level.
- Audio: no third music identity; a volume change while a level tune plays is
  not sample-accurate.
- Device: an iPad is classed as a phone and gets a 1024 shadow map
  (`main.js:770-781`).
- Aim: the drawn arc re-implements the integrator (`aim.js:104-125`), so it can
  disagree with the real shot.
