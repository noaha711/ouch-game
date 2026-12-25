# Part 21 + 22 — mobile audit, and how the work was split

## How to read this

Every finding says where the evidence came from. These are different things and
they are not interchangeable:

| Tag | What it means here |
|---|---|
| **CODE** | I read the source and reasoned about it. No test proved it. |
| **TEST** | An automated test in `test/` proves or measures it, headlessly. |
| **BROWSER** | I ran the game in the preview browser at desktop size. |
| **EMULATION** | Chromium with iPhone device metrics (390×844 at 3×, 320×568 at 2×, 844×390 landscape, touch emulated). It is not an iPhone: it renders on a software GPU and it has no notch, no iOS safe areas and no iOS WebGL. |
| **DEVICE** | A physical iPhone. **None was used.** Nothing in this document is a claim of real-device testing. |

---

## 1. What was already right (CODE + TEST)

The project was mobile-first before this part:

- `viewport-fit=cover`, `maximum-scale=1`, `apple-mobile-web-app-*` and a manifest.
- **132 uses of `env(safe-area-inset-*)`** in `style.css`, and two `edge-fill`
  strips that give iOS its status-bar colour.
- A **pixel budget**: `pixelRatioCap()` keeps every phone under 1.05 M drawing
  pixels and every tablet under 1.45 M, and never drops below 1.0. New test
  `test/mobile-profile.mjs` proves it on eight real device sizes.
- A **light device profile** for phones: fewer background people, coarser water
  mesh, no shadows on the low preset.
- `touch-action: none` on the game, `touch-action: pan-y` on every menu screen so
  a landscape phone can scroll its menu.

## 2. What was wrong, and what was done

### 2.1 The title menu could not be scrolled to its last buttons (EMULATION → FIXED)

At **320×568** the music pill sat at y=628 in a 568 px screen, and in
**landscape (844×390)** HOW TO PLAY, OPTIONS, CREDITS and the music pill were all
past the bottom. The screen was a scroll container, but the menu was centered
with `justify-content: center` and `margin: 0 auto`, and a centered flex item
that is taller than its box overflows past the *top*, where no scroll can reach
it. Measured: `scrollHeight` 390 for 489 px of content.

**Fix** (`style.css`, `.screen[data-screen="title"] .title-wrap`): `margin: auto
auto`. Auto margins centre the menu when it fits and give it up when it does not.

**Re-measured after the fix (EMULATION):** at 320×568 the screen scrolls
(652 > 568) and the music pill lands at 544, inside the view; in landscape it
scrolls (489 > 390) and the pill lands at 372. Screenshot:
`files/p21-title-landb.png`.

### 2.2 The dragon left a panner node behind on every call (TEST → FIXED)

`dragonAt()` built a `PannerNode` per roar, breath and impact and never
disconnected it. Chrome collects it; **Safari keeps a connected graph alive for
the session**, so on an iPhone a full park lap grows the audio graph without
limit. `tone()` and `noise()` had the same shape: their gain/filter branch was
never disconnected (5 of `hit()`'s 8 nodes stayed wired).

**Fix** (`src/audio.js`): `tone()` and `noise()` disconnect their branch from
`onended`; `dragonAt()` drops its panner after the longest part of the voice.

**Measured** by the new `test/audio-memory.mjs`: 100 calls of `dragonAt` used to
add **+100 nodes** and now add **+13 created, +0 left wired**. The whole sound
library ends cleanly: "every sound ends cleanly, the graph does not grow, and no
scheduler is left running."

### 2.3 The character gallery ran at full frame rate (CODE + FIXED)

`startGallery()` redrew a 3D canvas every frame at 60 fps, with no hidden-tab
guard. The roster loop next to it already capped itself. **Fix** (`src/menu.js`):
30 fps, none while the tab is hidden. This is the largest battery cost I found on
a menu screen, and it is now halved.

### 2.4 The credits roll could start two scroll loops (CODE → FIXED)

`rollStart()` scheduled an untracked `requestAnimationFrame`, so a second tap
started a second `rollTick` chain that could not be cancelled, and the roll
scrolled at 2×. **Fix** (`src/menu.js`): the outer handle is stored in `rollRaf`.

### 2.5 Two gates disagreed about what a phone is (TEST → REPORTED, NOT CHANGED)

`pixelRatioCap()` decides "phone" from `maxTouchPoints`; `deviceProfile()` decides
from `(pointer: coarse)`. A tablet with a trackpad gets the phone pixel budget and
the full crowd. `test/mobile-profile.mjs` prints this note. I did not change it:
the safe rewrite needs a size test that does not also catch a desktop with a
touchscreen, and the current behaviour is wrong only in comfort, not in safety.

## 3. What was checked, and what it showed

### Layout (EMULATION)

- **390×844 @3×**: no element off-screen, no real overlap. The pairs that look
  like overlaps are parents and their own children (`.top-left` contains PAUSE,
  RETRY and SCORE). HUD: PAUSE and RETRY 78×32.
- **PAUSE and RETRY are 32 px tall**, under Apple's 44 pt. They have a `::after`
  hit area of `inset: -7px`, which makes the **touch target 46 px** — so the
  target is legal and `style.css` says so. I left it alone rather than inflate the
  pill.
- **320×568** and **844×390**: the title menu did not fit before the fix and does
  now (§2.1).

### Rendering budget (TEST)

`test/mobile-profile.mjs` passes on eight sizes. iPhone 13: 390×844 at 1.75× =
1,008,053 pixels, inside 1.05 M. iPad Pro: 1.02×, inside 1.45 M. Desktop: 1:1 and
the full profile. In the emulated page the renderer reported ratio **1.75** for a
390×844 box — the same number the test predicts.

### Draw calls (EMULATION, one sample)

The city at 390×844 reported **1,147 draw calls** and about 780 k triangles. That
is high for a phone (Apple's guidance is a few hundred calls). I did not change
it: merging more of the city's static meshes is a level-wide refactor, not a
mobile fix, and it belongs with the level builder rather than with this pass.
This is the top performance risk left.

### Frame rate (EMULATION — NOT TRUSTWORTHY)

I tried to measure it and the browser produced inconsistent numbers (an average
above 700 fps and a 90th percentile of 783 ms in the same sample), because the
page had been through a 120-second stall and the software GPU is not a phone GPU.
**I have no trustworthy frame-rate number for any device.** A real iPhone is the
only way to get one.

### Canvas capture (EMULATION — limitation)

In the emulated tab the canvas came back as flat grey from both
`page.screenshot()` and `toDataURL()` after a device-metrics change, while the
renderer still reported 1,147 draw calls. The same capture method worked in this
browser at desktop size earlier in the session, so I treat this as a software-GL
artifact of the emulated tab, not a game bug — but I could not prove the scene
draws correctly at iPhone size, so I am not claiming it.

### Audio memory (TEST)

`test/audio-memory.mjs` is a model of the Web Audio API in plain node, not a real
browser. It measured:

- **265 takes, about 120 MB of float32 PCM decoded at startup.** This is the
  largest memory line in the game on a phone.
- Session buffers built in code: 2, about 0.95 MB.
- After the fix: no sound leaves nodes wired, no timers left running after
  `stop()`.

**Not fixed, and it should be next:** decode the library by group on first use
(the `LOAD_ORDER` already exists) and cap total decoded MiB. That is a change to
`src/samples.js` and the boot path, with a real risk of a sound playing before
its group is ready, so it needs its own staged pass with a device to test on.

### Leaks and battery (CODE)

A full review of `main.js`, `hud.js`, `menu.js`, `replay.js`, `effects.js`,
`debris.js` and `npcCrowd.js` found **no unbounded growth and no per-level
leak**: the replay library is capped (320 subjects, 900 events, 8 MB, runs popped
oldest-first), debris bodies are paired, blast lights come from a fixed pool,
floaters are capped at 26, and a level change reloads the page so the whole heap
goes with it. The only per-frame garbage worth naming is two `new Vector3` calls
per contact in the daily venue and a `setTimeout` per HUD floater; both are small
and were left alone.

---

## 4. Section 22 — the multi-agent workflow

Five agents worked in parallel. To avoid two agents editing one file, ownership
was exclusive and every report came back to me before any shared file changed.

| Agent | Owned | Did |
|---|---|---|
| **Audio memory** | `test/audio-memory.mjs` (new) | Built the Web Audio model, drove every sound, found the `dragonAt` leak and the `tone`/`noise` non-disconnect, measured the 120 MB library |
| **Mobile profile** | `test/mobile-profile.mjs` (new) | Modelled the pixel budget and the device profile over eight device sizes, parsed the source constants so the test fails if they drift |
| **Leak review** | nothing (read-only) | Reviewed seven modules for listeners, timers, caches, per-frame allocations and undisposed GPU objects; found the gallery loop and the credits roll |
| **PAIN research** (part 20) | nothing (read-only) | Multi-source research on PAIN: 15 sources, including the 4Gamer producer interview |
| **Level audits** (part 20) | nothing (read-only) | Interaction counts and density maps per level, used for the three-level audit |

Staging:

1. **Audit** — evidence only, no edits, in parallel.
2. **Report** — every agent returned numbers and file:line, not opinions.
3. **Triage** — I ranked by what breaks a phone first (unreachable buttons,
   audio graph growth), then by battery.
4. **Implement** — shared files (`style.css`, `src/audio.js`, `src/menu.js`)
   edited in one place by me, in small patches, each with its own test run.
5. **Verify** — `npm test` (133 checks) and `npx vite build`, then re-measured the
   fixed layouts in emulation.

## 5. What is still open, in the order I would do it

1. **Decode audio by group** — the 120 MB startup decode (TEST).
2. **Draw calls** — 1,147 in the city at phone size; merge more static geometry
   per level (EMULATION sample).
3. **A real device pass** — nothing here replaces an iPhone: safe areas, the
   notch, iOS WebGL, thermal throttling, battery drain and the audio unlock are
   all untested on hardware.
4. **The two gates** in §2.5, once there is a device to check the result on.

## 6. Files changed in this part

| File | Change |
|---|---|
| `style.css` | title menu can scroll on a short or landscape screen |
| `src/audio.js` | voices disconnect their branch; the dragon's panner is released |
| `src/menu.js` | gallery 30 fps and pauses when hidden; credits roll handle tracked |
| `test/audio-memory.mjs` | new: 1 model, every sound, leak check |
| `test/mobile-profile.mjs` | new: 8 device sizes, budget and profile |
| `package.json` | both tests added to `npm test` |
| `docs/mobile-audit-part21.md` | this document |
