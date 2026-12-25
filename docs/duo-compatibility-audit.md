# Phase 1 — device & iPhone Duo compatibility audit

Scope: how OUCH currently lays out, sizes, scales and adapts itself, and what
would stop it feeling native on a foldable with a 5.4" outer display and a 7.6"
inner display. **No game code was changed for this report.** It is a read-only
audit plus an emulated measurement pass.

---

## 1. Short version

The game is already **better than most web games** at this: the canvas, the
camera and all 14 menu screens survive every geometry I threw at them, the
safe-area work is thorough (59 `env(safe-area-inset-*)` uses), and there is even
a first-pass fold rule for a two-pane screen.

It is **not yet "professionally developed on every device"** for three reasons,
in order of impact:

1. **The inner display is treated as a big phone.** At 820×880 the title is a
   452 px centred column with 184 px of dead space each side, and the in-game HUD
   is the same 10 px type in the corners. Nothing uses the extra room, so opening
   a Duo makes the game look *stretched*, not *designed*.
2. **A fold is a resize, not a posture.** The app re-sizes correctly but has no
   concept of outer/inner, closed/half-open/tabletop, or a hinge. Menus can land
   across a masked crease, the HUD spans both panels, and the flyer can sit under
   the fold.
3. **The resize path is heavy and a little wrong on a phone.** Every fold
   notification reallocates the WebGL buffer at **1.75×** pixel ratio — above the
   1.5× budget the quality code sets for phones — and the camera FOV snaps
   between values instead of easing.

Plus one concrete defect on the small outer screen: at **812×375 the title
overflows by 136 px**, so *Character Gallery* and the utility row sit below the
fold, and the neon burst is clipped 13 px at the top. The slingshot is best
played in landscape, so this is the posture players will actually use.

---

## 2. How this was audited

* Read: `index.html`, `style.css` (8,926 lines), `src/main.js`,
  `src/menu.js`, `src/prodSplash.js`, `src/config.js`,
  `public/manifest.webmanifest`, `docs/mobile-performance.md`.
* Grepped for every viewport/safe-area/orientation/touch/resolution API in the
  tree.
* Ran the live build in the cloud browser at four emulated geometries
  (mobile emulation, touch on):

  | Profile | CSS viewport | DPR | Represents |
  | --- | --- | --- | --- |
  | Outer 5.4" | 375×812 | 3 | cover display, portrait |
  | Inner 7.6" | 820×880 | 2 | main display, opened |
  | Inner rotated | 880×820 | 2 | main display, landscape |
  | Outer rotated | 812×375 | 3 | cover display, landscape |

* Emulated a hinge with Chromium's `displayFeature` so
  `(horizontal-viewport-segments: 2)` and `(device-posture: …)` really evaluate.

**Limits of the audit, stated plainly:** I could not read real safe-area insets
(they report 0 in emulation), could not run Safari/WebKit, and cannot know the
Duo's exact CSS viewport before it ships. The 5.4" outer figure is modelled on
the 5.4" iPhone 13 mini (375×812); the 7.6" inner on a near-square foldable
(≈820×880). Everything below marked "measured" is from the emulated run;
anything about iOS-specific behaviour is inference from the code.

---

## 3. What already exists (and works)

| Area | Implementation | Verdict |
| --- | --- | --- |
| Viewport meta | `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover` (`index.html:5-8`) | Correct for a full-screen game; `viewport-fit=cover` is what makes `env()` report real insets. |
| Canvas | CSS `inset: 0; width/height: 100%`; Three.js `setSize(w, h, false)` never touches CSS | Correct at all four geometries (verified). |
| Resize triggers | `resize`, `orientationchange` +120 ms, `visualViewport.resize` +80 ms, `ResizeObserver` on `<html>` (`main.js:852-864`) | Unusually complete; the comment already calls out foldables and zero-size frames. |
| Zero-box guard | `if (!window.innerWidth \|\| !window.innerHeight) return;` (`main.js:6834`) | Correct — a fold mid-animation can report 0 for a frame. |
| Camera | FOV blended by aspect from 70 (portrait) to 55 (landscape) over aspect 0.55→1.5 (`main.js:6824-6831`, `config.js:95-97`) | Sensible values; measured 70 @0.462, 64 @0.932, 61.7 @1.073, 55 @2.165. |
| Pixel-ratio budget | `pixelRatioCap()` = min(dpr, 1.5 if CSS area > 900k, else 1.75) (`main.js:640-644`) | Reasonable intent (see F-03 for the bug). |
| Device profile | `deviceProfile()` → crowd density, water detail; `applyQuality()` → shadow map 1024/2048, PCF vs PCF-Soft, no MSAA on mobile, 128 px crowd faces, debris cap (`main.js:649-700`) | Good, real mobile work — but computed once (F-06). |
| Menus as scroll containers | `.screen { overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain }` (`style.css:1042-1066`) | The reason nothing is ever *unreachable* — only below the fold. |
| Short-screen tiers | `@media (max-height: 700/680/620/560/430/400px)` compression, two-column character picker at `max-height: 560px and min-aspect-ratio: 1/1` (`style.css:6056-6150`) | Solid; this is the pattern a Duo pass should extend, not replace. |
| Safe area | 59 uses of `env(safe-area-inset-*)` across HUD, HUD buttons, cards, sheets, splash, toasts | Thorough. No overlay I checked sits in a notch/home-bar zone. |
| iOS chrome | `apple-mobile-web-app-capable`, status-bar style + colourless `.edge-fill` strips so WebKit samples the game's near-black (`index.html:11-19`, `style.css:1086-1110`) | Thoughtful; the exact hack that keeps the clock strip from frosting grey. |
| Two-pane fold | `@media (horizontal-viewport-segments: 2)` moves `.screen` content into the left pane and caps children at the segment width (`style.css:1122-1136`) | **Works.** With an emulated 410 px + 410 px hinge: `padding-right: 410px`, title width 410, x=0. |
| Manifest | `display: fullscreen`, `orientation: any`, theme/background `#06080a`, maskable icon | Right choices for a foldable (no orientation lock). |
| Gesture safety | Pointer events unified, `pointercancel` cancels a pull, `blur`/`visibilitychange` cancel an aim, `gesturestart`/`dblclick` blocked (`main.js:1094-1120`) | Solid. |

---

## 4. Findings

Severity: **P1** = visible or feelable on a Duo in normal use; **P2** = degrades
the experience on some postures/devices; **P3** = polish / hardening.

### F-01 (P1) — No layout tier for the inner display
At 820×880 the title renders the same 452 px column as on a 375 px phone:
`title-wrap` measured **x=184, w=452** — 55 % of the width, 184 px empty on each
side (see `docs` screenshots `files/audit-inner-7.6.png`, `files/audit-inner-wide.png`).
The in-game HUD is identical too: `#pause` 79×30 at x=14, `#ouch-block` 234×49 at
x=572, with ~500 px of empty sky between them.

Nothing in `style.css` reacts to *large* screens except
`@media (min-aspect-ratio: 1/1)` (caps menus at 720 px) and `min-width: 620px`
(one store card). There is no `min-width: 700px` layout, no two-column menu, no
type-scale step, no use of the extra vertical room. A 7.6" inner display is
roughly a small tablet; it currently gets phone typography (7–10 px letterspaced
labels) on a 4.5"-wide canvas.

**Impact:** this is the difference between "the game runs on the Duo" and "the
game was designed for the Duo".

### F-02 (P1) — Folds are handled as resizes, not postures
* Only `horizontal-viewport-segments: 2` exists. **No `vertical-viewport-segments`
  (tabletop), no `device-posture`, no `navigator.devicePosture`.**
* In the **masked-hinge folded posture** Chromium reports
  `horizontal-viewport-segments: 1` while painting a black bar through the middle
  (verified: with a 16 px mask the query flips to 1 and `padding-right` returns to
  0). The centred menu column then straddles the crease.
* The HUD lives outside `.screen`, so on a two-pane continuous posture the score
  is on the left panel and the OUCH meter is on the right, with the crease between
  them; the flyer/sling and the aim arc are not kept out of the hinge.
* The app never records which display it is on. Nothing distinguishes "cover
  display" from "main display", which is the whole point of a Duo.

**Impact:** in the most common half-open posture the game can look split down the
middle, which reads as a bug rather than a fold.

### F-03 (P1) — Pixel ratio exceeds the phone budget after any resize
`initThree()` sets `pixelRatioCap()` (1.75), and `onResize()` re-applies
`pixelRatioCap()` unconditionally (`main.js:6837`), while the mobile cap of 1.5
lives only inside `applyQuality()` (`main.js:670`). Measured at 375×812, dpr 3:
**drawing buffer 656×1421 = 1.75×**, not 1.5×. On a dpr-3 phone that is ~36 % more
fragments than the budget allows; on the inner display it is 1435×1540 ≈ **2.2 M
pixels** at 1.75×.

Because a fold fires `resize` + `visualViewport.resize` + `ResizeObserver`, the
cap is recomputed and the buffer reallocated **several times in one gesture**,
each call doing `setPixelRatio()` *and* `setSize()` (two reallocations) plus a
shadow-map refresh. That is exactly the hitch a player would notice when opening
or closing the phone.

### F-04 (P1) — Outer display in landscape loses half the title screen
Measured at 812×375: `screen[title].scrollHeight = 511` vs 375 → **136 px of
overflow**; *Character Gallery* (y=402), *How To Play / Options / Credits*
(y=463) are below the fold. The neon burst's box starts at **y = -13**, so it is
clipped by the screen edge. `options` overflows by **116 px**. `credits` by 7 px.

The existing `max-height: 560px` tier compresses the hero, but 375 px is not
enough for logo + PLAY + 4 groups + footer. On a 5.4" cover display held sideways
(the natural way to sling) the front door is not a single screenful.

### F-05 (P2) — Camera snaps when the aspect changes
`baseFov` is recomputed instantly in `updateProjection()` (`main.js:6826`). Opening
the Duo moves aspect 0.46 → 0.93 and FOV 70 → 64 in one frame; going to landscape
jumps to 55. There is no clamping for extreme aspects either — the blend saturates
at 1.5, so a 2.16 landscape view uses 55° with no adjustment for the very wide
frame. Professional feel wants a ~200 ms eased FOV/aspect, and a look-at/safe-frame
rule that keeps the sling, flyer and arc inside the *visible* panel.

### F-06 (P2) — Quality profile is frozen at boot and keyed to the wrong signal
`deviceProfile()` is called during boot (`initThree`, `buildScene`,
`initPhysics`) and never recomputed on layout change. Opening the Duo therefore
keeps phone settings (128 px faces, 1024 shadow map, half crowd) on a 7.6" screen
until reload; closing it keeps whatever it booted with.

The mobile test is `coarse || min(w,h) < 620 || cores <= 4`
(`main.js:654-656`). A foldable with a trackpad or mouse attached reports
`pointer: fine`, and 820×880 is not "small", so it can fall through to the
**desktop** profile: full crowd, 2048 shadow map, MSAA, 1.75× ratio — on a fanless
device. `maxTouchPoints > 0` and `deviceMemory` would be steadier signals.

### F-07 (P2) — Gestures are not re-based on a layout change
Aim/steer/orbit store `startX/startY` in old client coordinates
(`main.js:1220-1273`), and `toScreen()` projects into `size.w/size.h`
(`main.js:6814`). If the viewport changes mid-pull (a fold while aiming — very
plausible on a Duo), the release is measured against a different frame: the shot
can fire at the wrong power or direction. `cancelAimPull()` on `blur` and
`visibilitychange` helps, but neither fires on a fold.

### F-08 (P2) — Tap targets under 44 pt
`#pause` and `#retry` are **79×30**. On the 5.4" cover display those are the two
most-used buttons in the game. Menu CTAs are 48–79 px tall and fine; the HUD pills
are not.

### F-09 (P2) — Segment CSS is fragile at the edges
`padding-right: calc(100% - env(viewport-segment-width 0 0, 50%))`
(`style.css:1129`) assumes the browser both supports the fallback and returns a
non-zero width; a 0 return makes the padding 100 % and the content disappears.
`max-width: calc(env(...) - 32px)` can go negative the same way. Using
`env(viewport-segment-right 0 0, 50%)` for the edge and wrapping the arithmetic in
`max(0px, …)` removes the failure mode. (Chromium behaved correctly in my run:
410 px segment, 410 px padding.)

### F-10 (P3) — Canvas buffer is sized from the window, not the canvas
`size` comes from `window.innerWidth/Height` (`main.js:128, 6835`) while the
canvas is CSS-sized to `#app`. In an embedded/iframe or zoomed context those can
differ, giving a stretched or soft image. `canvas.clientWidth/Height` is the
authoritative box.

### F-11 (P3) — Secondary renderers, minor fit issues
* Gallery and roster previews each create a WebGL context at
  `min(dpr, 2)` (`menu.js:1067, 1511`), plus the splash canvas (`prodSplash.js:98`)
  and the game renderer: up to 3 live contexts, each up to dpr 2 on a large inner
  display. Fine today, worth a cap if the inner display is ever 3×.
* `#loading` overflows its viewport by 24–56 px at every size (cosmetic).
* `100vh` is never used (good); `100dvh` appears once (`style.css:8733`). With a
  fixed `inset: 0` app this is not a bug, just an inconsistency.

---

## 5. Device matrix: what happens where

| Posture | Boot | Gameplay | Menus | Verdict |
| --- | --- | --- | --- | --- |
| **Outer, portrait** (375×812) | 1.75× buffer (over budget) | HUD fits, 14 px gap between score and OUCH meter; camera frames the sling well | Every screen fits, no scroll | Good — the reference case |
| **Outer, landscape** (812×375) | 1.75× buffer | HUD fits; framing good at FOV 55 | Title overflows 136 px, burst clipped, Options overflows 116 px | Needs work (F-04) |
| **Inner, opened** (820×880) | Phone profile, phone layout, 2.2 M px at 1.75× | HUD correct but tiny in the corners; huge empty sky | 452 px column in 820 px | Runs, looks stretched (F-01) |
| **Inner, landscape** (880×820) | Same | Same, FOV 61.7 | Same 452 px column, 214 px margins | Same |
| **Book half-open, two panes** | n/a | HUD spans the crease | Content moves into the left pane (verified) | Half done (F-02) |
| **Half-open, masked hinge** | n/a | HUD spans the crease | Centred column sits across the black bar | Not handled (F-02) |
| **Tabletop (~90°)** | n/a | No `vertical-viewport-segments` rule | Buttons can be cut by the horizontal crease | Not handled (F-02) |
| **Fold while aiming** | — | State survives (`aim` → `aim`, verified) but the pull origin is stale | — | Latent bug (F-07) |

---

## 6. Proposed Phase 2 (smallest path to "designed for it")

Ordered so each step is shippable and testable on its own; no save-format, roster,
scoring or physics changes are implied.

1. **One viewport controller** (`src/viewport.js`): single source of truth for
   `{ w, h, dpr, aspect, orientation, profile, posture, segments, inset }`, read
   from `canvas.clientWidth/Height` + `visualViewport`, coalesced into one rAF and
   one 140 ms settle pass, emitting `layoutchange`. Replace the four ad-hoc
   listeners in `main.js`. Fixes F-03's thrash and F-10 in one place.
2. **Quality follows the layout**: derive `deviceProfile()` and the pixel-ratio
   budget from the controller (phone 1.5, tablet/inner 1.75, ≤2 on desktop), with
   hysteresis (only rebuild crowd/shadow when the tier actually changes). Fixes
   F-03 and F-06.
3. **Inner-display tier**: `data-layout="wide"` on `<html>` at `min(w,h) ≥ 700` or
   a `--ui-scale` custom property that lifts the 7–10 px label stack and gives
   menus a real two-column composition (list left, live 3D preview right — the
   roster and gallery already have a WebGL stage to reuse). CSS-first, no markup
   rewrite. Fixes F-01.
4. **Fold postures**: add `vertical-viewport-segments: 2` and `device-posture`
   rules; a masked-hinge fallback that insets content by the reported gap when
   `segments = 1` but posture is folded; HUD pinned into the active segment; a
   safe frame that keeps sling/flyer/arc off the crease. Fixes F-02 and F-09.
5. **Outer landscape fit**: a `max-height: 420px` tier that collapses the hero to
   a one-line mark so PLAY + all entries fit in 375 px, plus a guard on the
   burst's negative top. Fixes F-04.
6. **Feel**: eased aspect/FOV over ~200 ms; cancel/re-base gestures on
   `layoutchange`; 44 pt minimum for pause/retry. Fixes F-05, F-07, F-08.
7. **Verification harness**: the emulation used here (four viewports + `displayFeature`
   hinge + 375×812/812×375 title overflow assertions) as a repeatable script, plus
   a short real-device checklist (Safari insets, standalone status bar, hinge
   masking) that cannot be faked in Chromium.

---

## 7. Open questions before Phase 2

1. Where will this ship — Safari web app (home-screen), a WKWebView wrapper, or
   both? Insets, status bar and `visualViewport` behave differently in each.
2. Should the game *lock* to landscape on the outer display (slingshot posture)
   or stay free? Today the manifest says `orientation: any` and the title does not
   fully fit landscape.
3. On the inner display, is the goal "one bigger screen" (single column, scaled
   up) or "two panes" (menu + preview)? This decides how far F-01 goes.
4. Is there a target minimum: iPhone SE-class 320 px width, or 375 px and up?

---

## 8. Files and evidence

* Audit screenshots (emulated, live build):
  `files/audit-outer-5.4.png`, `files/audit-inner-7.6.png`,
  `files/audit-inner-wide.png`, `files/audit-outer-landscape.png`,
  `files/audit-game-inner.png`, `files/audit-game-outer.png`,
  `files/audit-game-outer-landscape.png`, `files/audit-fold-continuous.png`.
* Code references: `index.html:5-19`, `style.css:1-66` (safe area + fold),
  `style.css:1042-1066` (screen shell), `style.css:6040-6150` (short-screen
  tiers), `style.css:7900-7960` (phone/motion gates), `src/main.js:640-700`
  (profile/quality), `src/main.js:845-870` (resize), `src/main.js:1210-1330`
  (pointer), `src/main.js:6810-6845` (projection/resize),
  `src/config.js:95-97` (FOV), `src/menu.js:1060-1080, 1505-1520` (preview
  renderers), `src/prodSplash.js:95-110` (splash fit),
  `public/manifest.webmanifest`.

---

## Phase 2 status — the outer display

Shipped in `style.css` (end of file, "outer display" section) and one guard in
`src/main.js`.

| Finding | State |
| --- | --- |
| F-04 title overflow at 812×375 (136 px, burst clipped 13 px) | **Fixed.** Two-column poster: sign left, all six doors plus the utility row right. Measured 0 px overflow at 812×375, 667×375 and 568×320. |
| Options overflow at 812×375 (116 px) | **Fixed.** Measured 0 px; the note ends at 352 px in a 375 px viewport. |
| F-08 30 px HUD pills | **Fixed.** 32 px visual, 44 px invisible target (`::after` inset −6 px); a tap 4 px above the pill now lands on it. |
| HUD collision risk | **Fixed.** 37 px gap at 375 wide, 21 px at 320; both blocks step down at ≤360 px. |
| 7 px captions | **Fixed** on the outer display: 8 px floor (7.5 px in the 320-wide tier). |
| F-03 buffer thrash on a fold | **Partly fixed.** `onResize` now returns early when the viewport did not change, so a fold's four notifications reallocate once. The 1.75× ratio is kept on purpose — lowering it to 1.5 would cost sharpness on a 3× screen. |

Not done (Phase 3 territory): the inner-display layout tier (F-01), fold postures
(F-02), FOV easing (F-05), the boot-frozen quality profile (F-06).

---

## Phase 3 status — the inner display

Shipped as one media-query tier at the end of `style.css`:
`(min-width: 700px) and (min-height: 700px) and (max-aspect-ratio: 1.4)` — the
7.6" inner display upright (820×880) and turned (880×820), a tablet, or a square
desktop window. A 16:10 desktop window and every phone fall outside it.

| Requirement | Implementation | Measured |
| --- | --- | --- |
| Expand the gameplay viewing area | The canvas already spans the viewport; the camera keeps its vertical framing, so the wider frame shows more street on both sides | horizontal FOV 35.9° at 375×812 → **60.4°** at 820×880 (+68% span) |
| Recalculate Three.js dimensions | `onResize` → `setPixelRatio` + `setSize` from the new viewport (Phase 2 guard keeps it to one rebuild) | buffer 656×1421 → **1435×1540** on a mid-aim fold |
| Camera aspect + framing | `updateProjection` aspect from the measured viewport; no distortion, no re-centring needed | aspect 0.462 → **0.932**, FOV 70 → 64, character ratio 0.932 = 820/880 |
| Reposition HUD | 24/20 px insets, 36 px pills, score 38–64 px, 46–62 px bandaids, hint 122 px up | left 24..202, right 529..798 — 327 px between them |
| Use the extra space | Title poster turns into two columns (sign left, full deck right) with larger cards; Options becomes a 2×3 board | title 720×547 fitted in 820×880, 0 px overflow; options rows 80/52/68 px |
| Character proportions | perspective camera, aspect from the real viewport, pixel-ratio unchanged at 1.75 | no stretch: buffer aspect 0.9318 vs CSS 0.9318 |
| Visibility / accessibility | every door keeps ≥58 px of height, the deck is one column on the right, no scroll | all nine title buttons on screen at 820×880 and 880×820 |

Still open: fold postures with a masked hinge (F-02), FOV easing on a fold (F-05),
and the boot-frozen quality profile (F-06).

---

## Phase 4 status — folding and unfolding while running

Nothing in the fold path restarts the run: `onResize` touches the renderer, the
projection and the held gesture only. The turn counter, the score, the body and
the physics world are untouched, so a phone opened mid-flight keeps flying.

| Requirement | Implementation | Verified (emulated, 375×812 → 820×880 → back) |
| --- | --- | --- |
| Detect viewport changes | `resize`, `orientationchange`, `visualViewport.resize` and a `ResizeObserver` on `<html>` all feed one `requestViewportUpdate()` | every emulated fold reached the renderer before the next sample |
| Recalculate rendering dimensions | newest box applied at most once per 70 ms, plus a 140 ms settle pass; the buffer is rebuilt from the final box | buffer 656×1421 ↔ 1435×1540, exactly on the new box each way |
| Update the camera | aspect snapped to the new box (no squash); vertical FOV eased 70° → 64° by the frame loop at ~9/s | 70 → 67.8 (50 ms) → 66.4 (100 ms) → 65 (260 ms) → 64.4 |
| Reposition interface | Phase 2/3 media tiers; HUD corners, pause card, title deck all re-flow | HUD 24/20 px insets at 820, 12/14 at 375 |
| Maintain touch | gestures are dropped on a frame change and re-armed on the next press; ids are never left stale | fresh pull on the outer display launched after a fold |
| Preserve gameplay state | no `resetTurn`, no re-seat, no physics reset — the same body keeps its velocity through both folds | `turn` 1 → 1, score kept, pelvis carried on to the same landing |

Two deliberate decisions:

- **An open pull is dropped, not carried across the fold.** The finger's
  coordinates belong to the old frame, so releasing after a fold could fire a
  shot that was never aimed. The pull is discarded (no shot, no Ouch spent) and
  the player pulls again; nothing about the run changes.
- **No device-posture API is used.** Everything works from the viewport box, so
  the game behaves the same on any browser, with or without hinge events.

---

## Phase 5 status — every screen on every frame

Swept with the browser's viewport override at 320×568, 375×812, 568×320,
820×880 and 1280×800, measuring three things per screen: vertical overflow,
horizontal overflow, and the smallest font actually rendered.

| Screen | 320×568 | 375×812 | 568×320 | 820×880 | 1280×800 |
| --- | --- | --- | --- | --- | --- |
| Main menu | fits | fits | fits | 2-column poster | unchanged desktop poster |
| Character Gallery | fits, 8 px floor | fits | fits | fits | fits |
| Character select | fits | fits | stage + sheet | stage + sheet | fits |
| Level select | carousel (next card peeks by design) | fits | fits | fits | fits |
| Ouch Bucks Store | scrolls 526 | scrolls 149 | scrolls 646 | fits, 9 px labels | fits |
| Daily Challenges | list scrolls, 8 px floor | list scrolls, 8 px | list scrolls | list scrolls | list scrolls |
| Daily Launch | fits | fits | scrolls 26 | fits | fits |
| Legends / roster lists | list scrolls | list scrolls | list scrolls | list scrolls | list scrolls |
| Gameplay HUD | Phase 2 | Phase 2 | Phase 2 | Phase 3 | unchanged |
| Pause | fits | fits | **now fits** (was 35 px over) | fits | fits |
| Results / game over | — | fits | — | **centred card** (was stretched) | unchanged |
| Settings | fits | fits | scrolls 40 | fits | fits |

What changed:

1. **A screen never pans sideways.** A `.screen` is a y-scroller, so its computed
   x axis was `auto`: the poster's speed lines made the whole main menu draggable
   40–50 px sideways on phones. `.screen { overflow-x: hidden }` fixes all twelve
   at once; the level carousel still swipes (verified: cards moved from x 2/566
   to −563/2 on a drag).
2. **A type floor.** The store's bundle labels, challenge badges and gallery
   header were set at 6.5–7.5 px — sizes inherited from the densest desktop
   layout. They are now 8 px on phones and 9 px on the inner display, with no
   spacing rule touched, so the same components keep their look.
3. **Pause on short landscape.** Five rows plus the neon logo needed 355 px of
   a 320 px window. The burst is dropped, the logo becomes a wordmark and the
   rows tighten and the hint line is dropped: all five doors now fit without scrolling.
4. **Results on the inner display.** The phone sheet's 100%-width card became a
   620 px centred card with the same corner radius and border language as the
   rest of the interface, instead of a skeleton and bill at opposite ends of
   an 820 px room.

Not exercised: the challenge-complete reward card and the purchase burst need a
real completion or purchase, so their layout is unaudited.

## Phase 6 status — Three.js and Rapier at device size

Scope: the game renderer (`#scene`) and the Rapier world. The menu preview
canvases (`gallery-canvas`, `roster-canvas`) are untouched: they are small,
already capped at 2x, and draw one model.

| Requirement | How it is met |
| --- | --- |
| Renderer resizes correctly | `onResize()` is the only path that rebuilds the buffer. Every signal (window `resize`, `orientationchange`, `visualViewport.resize`, a `ResizeObserver` on the document) funnels into `requestViewportUpdate()`, which coalesces the burst and rebuilds at most once per 70 ms plus once when it settles. A repeated box costs nothing. |
| Camera projection updates | `updateProjection()` re-derives `camera.aspect` from the new box, snaps it, and eases only the vertical field of view (≈9/s) so a fold reads as the camera settling, not a cut. |
| Canvas matches the viewport | `canvas#scene` is `100% × 100%` of a fixed, inset-0 `#app`; the drawing buffer is sized from `window.innerWidth/innerHeight` in the same call that sets the pixel ratio, so CSS size and buffer never disagree. `size.w/h` are also re-read when the renderer is created, covering a box that changed while the bundle was loading. |
| Resolution optimised for mobile | Two limits. Density: never past what the panel can show, and 1.75x is the point past which a phone gains nothing. Budget, phones only: 1.05 MP small screens, 1.45 MP large ones, so shading cost stops scaling with screen area. |
| Device pixel ratio handled | The ratio is capped by density *and* budget, re-evaluated on every rebuild. A density change with no box change (another display, Safari toolbars settling, a fold between panels) is caught by a twice-a-second read in the frame loop, because no browser event reports it. |
| Physics uninterrupted during viewport changes | Nothing in the resize path touches `world`, the ragdoll, the turn or the accumulator: no `world.step`, no body re-seat, no `resetTurn`. The frame loop's `dt` clamp (50 ms) and substep cap absorb the one-off hitch of a buffer reallocation. |
| Touch controls keep their positions | The HUD is DOM: it reflows with the box and nothing is positioned from the old one. Gestures are read in CSS pixels against the live frame, so no coordinate needs converting. |
| No unnecessary physics resets | A rebuild drops an in-progress pull (`dropInputForFold`) only when the box actually moved — a release across a fold cannot fire a shot the player never aimed — and a density-only change now drops nothing at all. |

Measured at the two Duo frames (Chromium viewport override, DPR 3 outer / 2 inner):

| | CSS box | Before | After | Pixels |
| --- | --- | --- | --- | --- |
| Outer display | 375 × 812 | 1.75x, 656 × 1421 | 1.75x, 656 × 1421 | 0.93 MP (unchanged) |
| Inner display | 820 × 880 | 1.75x, 1435 × 1540 | 1.42x, 1162 × 1247 | 2.21 MP → 1.45 MP (−34%) |
| Desktop window | 1280 × 800 | 1.50x | 1.50x | unchanged |

Verified in a live run:

- Unfolding mid-flight: buffer 656 × 1421 → 1162 × 1247, aspect 0.462 → 0.932,
  FOV 70 → 75.2 → 73.5 as it eases. The body kept flying (pelvis −7.44, 5.81 →
  −6.90, 6.59 → −6.35, 7.35), bodies 800 → 800, turn and score unchanged.
- Folding back mid-flight: back to 656 × 1421, aspect 0.462, pelvis continued to
  −5.26, 8.84 with the turn still 1.
- Density change 3 → 1.5 under an unchanged box: ratio 1.75 → 1.5, buffer
  656 × 1421 → 562 × 1218, and the held pull survived — the release still fired.
- HUD controls after unfolding: pause and retry at 24, 20 (87 × 36), inside the
  frame and hit-testable; a tap on pause opens the card while the run stays where
  it was (800 bodies, turn 1).
- A full pull and release drawn on the inner display launches normally
  (aim → live).

Not exercised: real hardware. All of the above is Chromium device emulation, not
an iPhone Duo; the pixel budget is a judgement call from the frame the game has
to shade, not a measurement from a phone GPU.

## Phase 7 status — touchscreens

Every control is the same finger path at every size: the whole screen is the
sling, the whole screen is the stick, and the HUD is DOM that reflows. Nothing
here is a per-screen fork, so the review was about the two places where a fixed
number had been baked in for a phone.

| Control | How it works | Result |
| --- | --- | --- |
| Slingshot aiming | A drag anywhere pulls the pouch; length is power (full power at 40% of the short edge, clamped to 110–200 px), direction is aim. | Registers at every size tested (pull power 0.09–0.12 on an 18 px drag, exactly `18 / dragReach`). A release under the 30 px floor never fires. |
| Character movement | On the deck, a press that travels is the Ouch lunge and a press that stays is the camera; in water the same finger paddles. | Press/hold/drag/release all read correctly; the lunge is gated by the existing Ouch and grounding rules, unchanged. |
| Airborne directional controls | `applyAirControl` leans the body while it is slow enough; the daily arena uses its own stick. | Steer registers and pushes as designed; the air stick now reaches full deflection (below). |
| Camera movement | The chase camera is automatic; a still press on the deck (170 ms) arms a free orbit. | Verified: hold arms it (`orbit` set), a drag moves the camera, release clears it. |
| Virtual joystick | A ring appears under the thumb, with a knob showing the lean. | **Fixed.** The ring is now drawn at the stick's real radius: 112 px on the outer display, 168 px on the inner (see P7-1). |
| Button size | PAUSE / RETRY pills. | **Fixed.** 44 px-plus targets at every size (see P7-2). |
| Browser gestures | `touch-action: none`, `user-select: none`, `overscroll-behavior: none` on the page; `gesturestart` and `dblclick` cancelled. | Measured: no scroll (0,0), visual viewport scale stays 1 after touch, nothing selectable. |

### P7-1 — the stick did not agree with itself

The input radius was 15% of the screen's short edge — 56 px on a phone, but
**123 px** on the 820 px inner display, more than a thumb can reach without
lifting its heel, so a full lean was unreachable there. Meanwhile the ring was a
fixed 132 px and the knob travelled a fixed 44 px, so even on a phone the picture
stopped two thirds of the way to the rim. The radius is now clamped to 48–84 px
and the ring and the knob are drawn from that same number. Measured: 112 px ring
and 20 px knob travel at a 0.71 stick on the outer display, 168 px ring and 39 px
of travel at the same stick on the inner. Physics untouched — this is the mapping
from millimetres of thumb to a −1..1 vector, not the force it produces.

### P7-2 — the 44 px target existed only on small screens

`.retry::after` grew the pills' invisible hit area to 44 px inside
`@media (max-width: 430px), (max-height: 430px)` — so the inner display and
iPads, where a thumb is just as big, got a bare 30–36 px button. The rule now
applies at every size, with 7 px above and below (and only 2 px sideways, so the
two pills keep a 1 px gap and cannot overlap). Measured effective targets: 46 px
tall on the outer display, 50 px on the inner, and `elementFromPoint` 5 px above
and below each pill returns that pill.

## Phase 8 status — tested configurations

All boxes set through the browser's device-metrics override, DPR per device,
touch emulated (`maxTouchPoints` 5, coarse pointer), gestures dispatched through
Chromium's real touch pipeline.

| Configuration | CSS box | DPR | Pixel ratio | Buffer | MP |
| --- | --- | --- | --- | --- | --- |
| Duo outer, portrait | 375 × 812 | 3 | 1.75 | 656 × 1421 | 0.93 |
| Duo outer, landscape | 812 × 375 | 3 | 1.75 | 1421 × 656 | 0.93 |
| Duo inner, portrait | 820 × 880 | 2 | 1.418 | 1162 × 1247 | 1.45 |
| Duo inner, landscape | 880 × 820 | 2 | 1.418 | 1247 × 1162 | 1.45 |
| Partial fold (narrow) | 620 × 800 | 2 | 1.455 | 902 × 1163 | 1.05 |
| Partial fold (wide) | 700 × 600 | 2 | 1.581 | 1106 × 948 | 1.05 |
| iPhone 15 | 390 × 844 | 3 | 1.75 | 682 × 1477 | 1.01 |
| iPhone SE | 375 × 667 | 2 | 1.75 | 656 × 1167 | 0.77 |
| iPhone 15 Pro Max | 430 × 932 | 3 | 1.619 | 696 × 1508 | 1.05 |
| iPad mini | 744 × 1134 | 2 | 1.311 | 975 × 1486 | 1.45 |
| iPad Pro 12.9 | 1024 × 1366 | 2 | 1.018 | 1042 × 1390 | 1.45 |

At every one: the drawing buffer is exactly `CSS box × pixel ratio`, `camera.aspect`
matches `width / height` to four decimals, both HUD pills are fully inside the
frame with a 44 px-plus target, and a touch pull registers and a short release
does not fire.

Then, on top of the matrix: a full launch from a touch pull (aim → live), an
airborne steer while in flight, the daily air stick at both displays, a held press
arming the camera orbit, and a fold mid-flight with the turn, score, body and
physics body count preserved.

### What still needs a real device

- **Partial fold is invisible to the web.** iOS exposes no fold-posture API to
  Safari, so a hinge at 90° is simply a viewport the browser reports. The two
  intermediate boxes above are what the game actually receives; how the game is
  *laid out across a hinge* cannot be tested in a browser.
- **Frame rate is not measurable here.** This environment renders in software:
  0.5 s per frame at inner-display resolution, 3 ms at 360 × 640. The resolution
  budget and the shadow/LOD choices are reasoned from pixel counts, not from a
  measurement on an Apple GPU.
- **Chromium is not Safari.** Touch was faithful (real touch events, real hit
  testing), but iOS-only behaviours — rubber-band scrolling, the long-press
  callout, the left-edge back swipe, the home-indicator strip, Dynamic Island
  safe areas, `visualViewport` settling while the toolbar animates — were not
  reproduced. The settings that suppress them are in place and verified
  (`touch-action`, `user-select`, `overscroll-behavior`, `gesturestart`,
  `dblclick`, `apple-mobile-web-app-capable`), but only a device can confirm it.
- **The left-edge back swipe is a system gesture.** A pull that starts within a
  few pixels of the left edge of Safari can navigate back; web content cannot
  cancel it. Installed to the home screen (standalone) the gesture does not
  exist. Worth checking by hand.
- **Haptics and audio unlock** were not part of this pass.

## Phase 9 status — preservation

Nothing was redesigned. Across Phases 2–7 the changed files are `style.css`
(layout, type floor, touch targets), `src/main.js` (viewport scheduler, pixel
ratio, air-stick radius, one dev-only diagnostic), `src/airControl.js` (stick
radius and ring geometry) and `src/menu.js` (two extra resize listeners).

Untouched: character models and the character catalog, prices, Ouch Bucks and
wallet/save formats, `CONFIG` physics, level and prop geometry, ragdoll poses and
joints, the Three.js + Rapier architecture, scoring, missions and every store
screen's content. The physics step, timestep and substep budget are unchanged;
the only thing the renderer changes is how many pixels a frame has.

Suites re-run after the Phase 6–7 changes, all passing: `merge` (1555 checks,
inside the 32,000-triangle budget), `scoring`, `clearance`, `air-vents`,
`aim`, `daily-air`, `daily-launch`. `compat` still fails on a pre-existing
unrelated assertion (`noah: torso uses the shared cheap materials`).

# OUCH Replay Studio

A completed launch can be watched again from any camera angle, scrubbed, slowed
down and exported as a video. It is a replay system, not a screen recording: the
run is recorded, and the studio plays the recording back while the physics world
holds still.

## How it works

| Part | Where | What it does |
| --- | --- | --- |
| Recorder | `src/replay.js` → `createReplayRecorder` | Watches the bodies a launch can move — the ragdoll's parts, every non-fixed prop, and any bystander or cyclist that comes apart mid-run — and samples their position and rotation at a fixed 20 Hz. |
| Clip | in memory | A clip is `{ subjects[], frames, duration }`. Each moving subject owns a `Float32Array` of `frames × 7` (position + quaternion) plus a visibility byte per frame. |
| Player | `src/replay.js` → `createReplayStudio` | Writes the interpolated transforms straight onto the meshes (position lerp, shortest-arc quaternion nlerp) and drives a free camera. Rapier is never stepped. |
| Entry | results screen | "REPLAY THIS LAUNCH" appears on the summary with the clip's length and how many bodies moved. It opens only for a finished run (`game.state === 'over'`). |
| Capture | MediaRecorder | `canvas.captureStream(30)` while the clip plays from the top: MP4/H.264 where the browser has it (Safari and Chromium both do), WebM otherwise, then a save link and the share sheet. |

Design decisions worth knowing:

- **Transforms, not inputs.** A ragdoll spread over 800 bodies cannot be
  re-simulated from a launch vector. Recording poses cannot drift or desync, and
  it does not care what the solver did between frames.
- **The clock is the physics clock.** Sampling is driven by `simTime`, not the
  render clock, so a slow frame — which drops accumulator in the main loop —
  cannot make a clip play faster than the run did. Verified: 6 samples over 0.30 s
  of simulated time, exactly 20 Hz.
- **Memory follows the mayhem.** A prop that never moves never allocates a frame;
  only bodies that actually move get an array. A busy downtown launch watches 263
  bodies and keeps 45 of them, about 0.5 MB at the 20 s ceiling (worst case 2.5 MB).
- **The clip is capped at 20 s** and the watch list at 360 bodies, so a pathological
  run cannot grow the heap without bound.
- **Nothing in a replay can touch the run.** `frame()` returns before the physics
  step while the studio is open; the input handlers ignore every gesture; and on
  close the world is written back to the final frame so the meshes match the
  frozen bodies.

## Controls

| Input | Action |
| --- | --- |
| Drag anywhere | Orbit the camera around the flyer |
| Pinch | Zoom (2.2–42 m) |
| Two-finger drag | Pan, and let go of the flyer (FOLLOW turns off) |
| Mouse wheel | Zoom |
| Scrubber | Seek; dragging to the end finishes a capture |
| ❚❚ / ▶ | Play, pause |
| « » | One second back or forward |
| ¼× · ½× · 1× | Playback speed, for the impact worth studying |
| CHASE · SIDE · FRONT · LOW · TOP | Camera presets |
| FOLLOW FLYER | Lock the camera to the pelvis, or hold the view where it is |
| RESET VIEW | Back to the chase preset, following |
| ● RECORD THIS CLIP AS VIDEO | Capture from the top at real speed, then save or share |
| Space · ← · → · Esc | Play/pause, step, close (desktop) |

## Verified

- A touch launch → recording starts at the release → the summary offers
  "REPLAY THIS LAUNCH · 0.3S · 45 MOVING".
- Opening it: the world freezes (800 bodies unchanged, turn 1, `state: over`),
  the studio overlay appears with 14 controls, the smallest 44 px.
- Playback advances the playhead and moves the flyer's mesh
  (−9.57, 2.57 → −7.91, 5.06 in 0.15 s of clip).
- Scrubbing to 0 / middle / end puts the body at three different places.
- SIDE moves the camera to yaw 1.57 and x −7.36 without moving the world.
- Play/pause toggles; speed presets set 0.25 / 0.5 / 1.
- Record → stop produces "0.1 MB · MP4" with a blob download named
  `ouch-replay-….mp4`.
- Closing returns the results card, clears `active`, restores the game's own FOV
  and leaves the world at the end of the run.
- Folding **while the studio is open** (375 → 820) keeps the clip, the playhead
  and the camera, and rebuilds the buffer at 1.418× (1162 × 1247).
- On the inner display the bar centres at 660 px with 48 px controls, no clipping
  and no element below the viewport.
- `vite build` passes; `aim`, `merge`, `scoring`, `air-vents` and `daily-air`
  suites pass; `compat` still fails on its pre-existing assertion.

## Limits

- **Movers only.** Debris chips are pooled and reused, so they are deliberately not
  recorded; glass and dust are gone in a replay, the bodies are not.
- **Scene motion is frozen**: crowd idle, birds, water and the rotors hold still
  while a replay is open. The run is what plays.
- **The clip is the launch, not the session.** Each release records one launch and
  the studio keeps the last one.
- **Frame rate is not measurable here** (software rendering), but capture writes at
  30 fps from the canvas and the file size shown is real.
- **Audio is not in the video.** `captureStream` records the canvas only.
- Real-device checks still needed: MediaRecorder's MP4 output on iOS Safari, the
  share sheet with a file, and the save-to-Photos path.

# Phase 2 — automatic recording

Every launch is recorded from the moment the sling lets go, whether or not the
player ever opens the studio. There is nothing to arm and nothing to start: a run
that happened can always be watched again, and the summary carries it.

The recording is the run, not a fresh one. Replaying never re-simulates physics,
never rolls a die and never re-derives a single number: playback writes the
recorded transforms onto the meshes and re-fires the recorded events, so the
replay is the same launch.

## What a run records

| Captured | How | Where |
| --- | --- | --- |
| Character, ragdoll parts, moving props, bystander and cyclist rigs | position + rotation of every body-driven mesh, sampled at a fixed 20 Hz | per-subject `Float32Array` (7 floats/sample) |
| Visibility per frame | a subject that leaves the world (glass, a broken crate, a parked body) stays gone in the replay | 1 byte/sample |
| Character velocity | the flyer's linear velocity, sampled with everything else | 3 floats/sample |
| Score and combo | the launch score and the live multiplier, sampled with everything else | `Int32Array` + `Uint8Array` |
| Slingshot launch | power, release speed, spin, direction, the character, the level | clip metadata + a `launch` event |
| Collision events | scored prop hits with closing speed and the point of contact | `hit` events |
| Destruction, glass, chains | every break, window and chain reaction, with its position and payout | `destroy`, `glass`, `chain` |
| Score beats and combos | water, flumes, air lifts, bowls, and every named combo | `beat` events |
| Environmental objects | bystanders woken, cyclists knocked off, splashes, explosions | `npc`, `biker`, `splash`, `blast` |
| Visual effects | every impact, shatter and shockwave the run drew, with its arguments | `fx` events |
| Score and popup text | every floater and banner the HUD showed, at its place on screen | `floater`, `notice` |

Static level geometry is never recorded. It is rebuilt by the game exactly as it
was, every time; only bodies that can move are sampled, and a prop that never
moves never allocates a single frame.

## How it stays honest

- **Fixed 20 Hz sampling on the simulation clock.** The step is not the frame
  rate and not the render clock, so a dropped frame cannot change the pace of a
  clip.
- **Every sample carries its own timestamp.** When a device is too slow to
  render twenty frames a second, the samples are further apart and playback
  interpolates between their real times. A clip therefore plays back over the
  length the run actually took instead of being silently sped up. (This was
  caught in testing: without it, a 5.2 s run was recorded as a 1.8 s clip.)
- **Playback is timed by the wall clock**, so a slow device still shows the run
  at the speed it happened rather than in slow motion.
- **Events are stamped to the sample they landed on** and fired once, in order,
  as the playhead passes them. A rewind clears what was on screen and picks the
  stream up again.
- **Nothing in a replay can touch the run.** Physics is not stepped, the input
  handlers are inert, and no score is awarded: the replay re-fires drawing calls
  and labels, not gameplay.

## Memory and storage

| Limit | Value | Why |
| --- | --- | --- |
| Clip length | 20 s | Longer runs keep the first 20 seconds rather than growing |
| Watched bodies | 360 per run | Bounds the worst case; downtown watches 263 and keeps ~50 |
| Events per run | 900, with a drop counter | A pathological run cannot flood the log |
| Kept runs | 3 clips, 8 MB total | The summary offers this run and the two before it |

A body only allocates when it first moves, so a clip costs what its mayhem costs:
a 2 s downtown launch with 49 moving bodies is about 0.56 MB, almost all of it
the first 20 seconds' worth of storage for those bodies. Clips live in memory only
— nothing is written to disk until the player exports a video.

## Verified

- A launch records automatically; the summary reads
  "REPLAY THIS LAUNCH 1.6S · 49 MOVING · 3 EVENTS".
- The clip carries `launch: { power, speed, spin, dir, hero, level }`, a score
  channel ending on the run's final score, and the events in order.
- Playback re-fires the recorded events: the recorded notice, floater and impact
  appear on screen at the moment they were recorded, and the studio's score
  readout tracks the recording (0 → 4,008).
- A clip recorded from a 2.2 s run plays back over 1.64 s of recorded samples in
  1.64 s of wall time and stops at the end, paused.
- Rewinding resets the stream and the playhead returns to the requested moment.
- Two launches are kept: the studio shows LAUNCH 2 / LAUNCH 1 and switching moves
  the studio to the other clip (duration 1.85 → 1.75).
- Closing restores the results card, `state: over`, 800 bodies and the game's own
  camera.
- `vite build` passes and the `aim` suite still passes.

## Limits

- **Hooks for scored prop hits and destruction** are wired at their single call
  sites but were not observed end-to-end here: the software-rendered test device
  only manages a second or two of flight per run, which is not long enough to hit
  a scored prop. The file-drop path they feed is proven by the floater, notice and
  effect events, which use the same recorder.
- **Particles that are physical debris** (glass chips, splinters) are pooled and
  not recorded; the meshes and the recorded shatter effects carry the moment.
- **Procedural idle animation** (crowd standing, birds) is not recorded: only the
  bodies that come apart join a clip.
- **Clips are in memory and last as long as the page.** Exporting a video is the
  way to keep one.

# Phase 3 — the results screen

The summary of a run is now also the way back into it. Nothing on the old screen
was removed: the score, the six stats, the X-ray and the bill are all where they
were, and RETRY, SHARE and the way out still do exactly what they did.

## The five answers

| Button | When | What it does |
| --- | --- | --- |
| **WATCH REPLAY** | whenever this run was recorded | Opens the studio on **this** run, from the top |
| **RETRY** | always | Reloads the launch on the same street |
| **NEXT LEVEL** | when a level follows this one | Loads the next level with `?play=1` |
| **SHARE RUN** | always | The share card, as before |
| **MAIN MENU** | always | Back to the menu, as before |

WATCH REPLAY is the hero: a full-width pill under the bill, a pink play badge, the
title in caps and a second line that says exactly what is behind it —
"LAUNCH 3 · 4.2S · 52 BODIES · 118 EVENTS". It sits above the four square buttons
so the eye lands on it first, and it uses the same coral-to-amber the rest of
OUCH uses for rewards.

NEXT LEVEL only exists when there is a level to move on to: the last level in the
picker, a challenge and the daily launch have no next level, so the button is
absent rather than a button that would reload the same street. When it is absent,
RETRY takes the whole row.

## Only that run, and nothing else

Opening the studio is gated three ways: a clip must exist, the game must be at
`over`, and the results card must actually be on screen. The clip it opens is the
one the summary was built from, not "the last clip the recorder happens to hold".

If a run cannot be recorded, the summary says so and offers nothing: the button is
replaced by

> REPLAY UNAVAILABLE — THIS RUN COULD NOT BE RECORDED

and the stale clip is dropped at the same moment, so tapping where the button used
to be can never open an earlier run. A run that recorded but in which nothing
moved says "NO REPLAY — NOTHING MOVED THIS LAUNCH" instead.

The studio's "LAUNCH 2 / LAUNCH 1" chips still exist for browsing earlier runs of
the session, but they are only reachable from inside the studio and each one is
labelled with its launch number; the results screen never opens one by itself.

## Verified

- Results renders WATCH REPLAY with "LAUNCH 1 · 0.6S · 46 BODIES · 3 EVENTS", and
  the four buttons RETRY / NEXT LEVEL / SHARE RUN / MAIN MENU.
- Tapping WATCH REPLAY opens the studio on that clip (duration 0.64 s, matching
  the summary), with the run chips hidden because only one run exists.
- Closing returns to the results card.
- A launch ended before it could be sampled hides the button, shows
  "REPLAY UNAVAILABLE — THIS RUN COULD NOT BE RECORDED", and leaves no clip
  behind for a later tap to find.
- RETRY from that state returns to the sling on the same street.
- NEXT LEVEL from downtown navigates to `?level=waterpark&play=1`.
- `vite build` passes; `aim`, `merge`, `scoring` and `daily-air` pass.

## Limits

- NEXT LEVEL's last-level, challenge and daily cases were reasoned from the level
  list rather than clicked through on each screen.
- SHARE RUN is the existing results-card share; sharing a *video* is done from
  inside the studio, where the clip is being played.

# Phase 4 — the Replay Studio screen

WATCH REPLAY opens a screen of its own. The street is still the street — the
Studio draws the real level, the real props and the recorded bodies in the same
3D scene — but the game underneath it is stopped and everything on screen belongs
to the replay: its own camera, its own clock, its own transport and its own score
readout.

## Controls

| Control | Where | Gesture |
| --- | --- | --- |
| Play / pause / resume | big round button, centre of the transport row | one tap |
| Restart | round arrow, left of the row | one tap: back to 0 and playing |
| Rewind | « one second back | tap; the scrubber is the fast way to anywhere else |
| Fast-forward | » one second on | tap |
| Playback speed | 1× chip, right of the row | tap cycles 1× → ½× → ¼× → 2× |
| Timeline | full-width scrubber under the header, with elapsed and total | drag |
| Camera | CHASE · SIDE · FRONT · LOW · TOP chips | tap |
| Free camera | FREE chip, or just drag the picture | drag to orbit, pinch to zoom, two fingers to pan |
| Follow flyer / reset view | the MORE sheet | tap |
| Record video | the MORE sheet | tap |
| Exit | ✕, top right | tap |

Three rows, 174 px tall on a 375 pt screen: the scrubber, the transport, the
camera chips. Everything secondary — follow, reset, the run chips, video capture —
lives behind a single "⋯" sheet, so the controls that matter are never fought over
by the ones that do not. Every tap target is at least 44 pt, the transport buttons
are 46 pt and the play button is 58 pt.

## The whole run

The clip cap was raised from 20 to 45 seconds, which is longer than any turn can
last, so a replay always holds the entire run rather than just its opening. The
frames are no longer allocated up front either: storage grows in six-second steps
per body, so a clip costs what its run lasted. Measured on the recorder directly:
44.9 seconds of simulated time, 40 bodies that move, 899 samples, **1.01 MB**.

## Verified

- The Studio opens on WATCH REPLAY with the recorded score in the header and the
  clip's own duration on the scrubber.
- Layout measured at 375 × 812: bar 174 px tall, six camera chips all inside the
  screen (right-most edge 354 of 375), no control under 44 pt.
- Restart from 1.2 s (paused) lands at 0 and plays.
- Speed cycles 1× → ½× → ¼× → 2× → 1× with the label following.
- FREE clears the follow and lights its own chip; SIDE sets the camera to yaw 1.57
  and lights SIDE.
- The options sheet opens with FOLLOW FLYER, RESET VIEW, RECORD and DONE, hides the
  run chips while there is only one run, and closes.
- The recorder handles a 45-second run without overflowing: 899 samples, correct
  duration, 1.01 MB for 40 moving bodies.
- `vite build` passes; `merge` and `aim` suites pass.

## Limits

- The scrubber is the only way to jump a long way; rewind and fast-forward move a
  second at a time rather than scrubbing while held.
- Camera presets orbit the flyer; they do not cut to another part of the street.
- Capture records the canvas only, as in Phase 2: no audio in the exported video.

# Phase 5 — the free camera

The replay camera is a free camera in the plain sense: a pivot in the world, an
angle to it and a distance from it. Nothing about it is tied to the flyer. The
run plays on its own clock while the camera does whatever the player asks, and no
camera input touches the recording, the world or the score.

## The rig

```
pivot (x, y, z)      — the point being inspected, anywhere in the level
yaw, pitch, distance — where the camera stands relative to it
```

Every gesture moves one of those four numbers and then re-places the camera. The
recorded transforms are read-only to all of it.

## Every control

| Wanted | Touch | Keyboard |
| --- | --- | --- |
| Orbit around the character | drag the picture | arrow keys are transport; drag on desktop |
| Rotate horizontally | drag left/right | — |
| Rotate vertically | drag up/down (pitch −0.35 … 1.3) | — |
| Zoom in / out | pinch, or mouse wheel | — |
| Pan left / right | two fingers dragged sideways | — |
| Pan up / down | two fingers dragged up or down | — |
| Move forward / backward | **MOVE stick**, push up/down | W / S |
| Move left / right | MOVE stick, push sideways | A / D |
| Move up / down | — | Q / E |
| Jump to a place in the level | **tap the scene** | — |

The stick appears the moment the camera becomes the player's (FREE, a pan or a
tap) and hides again on a preset. Its speed scales with the camera's distance —
2.5 m/s close in, up to 18 m/s when pulled back — so lining up a close inspection
is fine-grained and crossing the street is not a chore.

## What can never change

The camera only reads. A replay's frames, playhead, recorded meshes, score and
events are untouched by any camera input, and physics is not stepping at all.
Measured while the camera flew 30 m across the street: `frames 30`, `t 1.45`,
`bodies 800`, `state over`, and the recorded pelvis stayed at the same coordinate
to the centimetre.

## Two bugs this phase found and fixed

- **A replay could come back black.** Storage now grows in chunks, and a body that
  only started moving after the first chunk was allocated had its earlier frames
  written past the end of the buffer. Those frames then read as zero positions and
  zero quaternions — a whole street of collapsed matrices. The buffer is now sized
  for the frames already elapsed *before* it is backfilled, a non-identity
  quaternion falls back to identity, and a non-finite camera placement is refused
  rather than handed to the renderer.
- **FREE used to jump the view.** Pressing the chip set "not following" before
  reading the point it was following, so the camera snapped to a stale pivot near
  the sling. The pivot now rides with the flyer while following and is captured
  before control changes hands: FREE leaves the picture exactly where it was.

## Verified

- Orbit: a drag took yaw from 0 to −0.76 and the camera from x 5.05 to 19.31.
- Zoom: wheel moved the distance 9.5 → 12.2.
- Pan: two fingers moved the pivot from (0, 1.5, 0) to (23.9, 0.2, −1.98).
- FREE: pivot and camera unchanged as control changed hands, stick shown.
- Stick forward: pivot travelled 24.61 → 36.02 along the view, camera following,
  distance constant.
- Tap: the pivot jumped to the tapped point (44.65, 0.35, −2.98).
- Keyboard: W flew the camera 26.78 → 41.18.
- Throughout every one of those: 30 frames, t 1.45 s, 800 bodies, `state: over`,
  and the recorded flyer's mesh did not move.
- `vite build` passes.

## Limits

- The tap picker raycasts against the visible scene, so a tap on the sky does
  nothing (there is nothing there to inspect).
- Flying forward far enough can put the camera inside a building; there is no
  collision for the free camera, which is the usual trade for being able to go
  anywhere.
- Touch pinch and two-finger pan were exercised through emulated touch, not on a
  physical screen.

# Phase 6 — camera modes

Six modes, one row, switchable at any moment — playing, paused, or scrubbed to a
stop. Each mode is a pure function of the recording (where the subject is, which
way it is travelling at this instant), never of the camera that came before it, so
picking a mode twice always gives the same shot and picking one mid-glide is
well defined.

| Mode | What it does |
| --- | --- |
| **FOLLOW** | Rides behind the flyer, aimed where it is heading. |
| **CINEMA** | A director: a new framing every 3.2 s — behind, side, low, high, head-on, three-quarter — each glided into, with a slow drift so nothing is dead still. The frame widens with speed. |
| **SIDE** | Perpendicular to the direction of travel, action crossing frame. |
| **TOP** | Straight down over the street, 16 m up. |
| **FRONT** | Ahead of the flyer, watching it come at the lens. |
| **FREE** | Manual, unchanged from Phase 5. |

"Behind" and "in front" are derived from the recorded flyer velocity, not a fixed
compass direction, so they stay correct when a shot goes up a side street.

## Transitions

The rig is `pivot + yaw + pitch + distance`, and every mode only sets a target for
it. The camera eases toward that target every frame — whether or not the clip is
playing — with a time constant of 0.2 s for tracking and 0.55 s right after a mode
change or a new cinema shot. Nothing snaps, including a switch mid-flight, and a
paused replay still resolves its camera move.

Switching *into* FREE deliberately does not ease: the picture is handed over
exactly as the previous mode left it, which is what makes "free" feel like grabbing
the camera rather than being thrown somewhere.

## Verified

- FOLLOW at t 1.2 s: camera 9.3 m behind the pelvis, yaw 0.02.
- TOP: 2.1 m → 9.9 m → 15.4 m height across successive frames after the tap (a
  glide, not a cut), settling at 16 m.
- SIDE: camera (21.50, 1.13, −8.86) for a pivot at (21.64, …) — 9 m across.
- FRONT: camera 8.4 m ahead of the pelvis, yaw 3.13 (looking back at it).
- CINEMA: shot 0 at t 1.0 is behind and wide (dist 13.7, y 3.6); shot 1 at t 3.6 is
  across the street (yaw 1.67, dist 9.5) — the director changes angle on schedule.
- Switching FOLLOW → CINEMA while playing: mid-glide at t 3.0 (yaw 0.05, dist 11.2),
  landed on the side shot by t 3.65 (yaw 1.66, dist 9.5).
- FREE handover: camera identical before and after the switch, stick shown, and a
  drag then moved the camera (yaw 1.57 → 0.99) with the recorded pivot untouched.
- At 375 × 812: all six chips 51 × 44 px with no overflow, bar 174 px.
- 800 bodies, 74 frames and the recorded transforms unchanged across every switch.
- `vite build`, `test/aim.mjs` and `test/merge.mjs` pass.

## Limits

- Cinema shots do not avoid props: a lamp post can end up between the lens and the
  flyer. It is a shot, not a cinematographer.
- Shot changes are on a fixed 3.2 s cadence rather than cut to impact events; a
  cut on a hard hit is the obvious next refinement.
- LOW as a separate chip is gone: the director's low shot covers it, and the row
  is the six the brief asked for.

# Phase 7 — timeline and transport

The rail is the run. It is 248 px wide on a 375 px phone, reads `m:ss.t` at both
ends, and carries the run's events as ticks you can tap.

```
0:00.3  ═════════╪════════●══════════════════  0:04.1
         launch  impact   ▲ playhead
```

## What the rail shows

Every event the recorder logged (launch, impacts, smashes, explosions, chains,
score payouts, bystander and biker hits, splashes) is a tick at its own moment,
coloured by kind and taller the more important it is. A run can log hundreds of
hits, so ticks are bucketed along the rail and only the most interesting event in
each bucket survives — an explosion outranks the twenty taps that led to it. Each
tick is a 22 × 44 px target; tapping it seeks to the exact hundredth of a second
the event happened.

The options sheet also lists the run's notable moments with their timestamps, as
one-tap jumps, for when a tick is too small to hit.

## Transport

| Control | What it does |
| --- | --- |
| ⟲ restart | Back to 0:00 and playing. |
| ◀◀ rewind | Tap: back one second. **Hold: keeps rewinding** until you let go, and stops at the top. |
| ▶ / ❚❚ | Pause at any moment, resume from exactly there. |
| ▶▶ forward | Tap: forward one second. **Hold: keeps scanning forward**, stops at the end. |
| rail | Drag anywhere to scrub; playback pauses under the finger. |
| speed chip | 1× → 2× → 4× → ½× → ¼× → 1×. |

The hold-to-scan and the tap share a button: the first step happens on press, and
the click that follows a press is swallowed so a tap is always exactly one second.

## Slow motion cannot destabilise anything

There is no physics in a replay. The playhead walks the recording, poses are
interpolated between the two samples that bracket it, and Rapier is not stepped at
all — not at 4×, not at ¼×. The speed only changes how fast the playhead moves, so
the run cannot drift, collapse or solve differently. Verified: at t = 1.5 s the
recorded pelvis is (21.000, 0.110, 0.100) at 1×, 2×, 4×, ½× and ¼×, identical to
the millimetre, with 83 frames and 800 world bodies throughout.

## Verified

- Clock: `0:00.3 / 0:04.1` while paused at the impact.
- Pause holds the playhead; resume continues from the same frame.
- Dragging the rail to 60% landed on 2.46 s of a 4.10 s clip.
- Tapping the impact tick sought to 0.300 s exactly; the jump list's LAUNCH entry
  went to 0.000 and closed the sheet.
- Speed chip: 2×, 4×, ½×, ¼×, 1× — one press each, in order.
- Hold forward from 0 for 0.8 s reached 2.0 s; hold rewind from 2.0 s returned to 0
  and stopped there.
- Restart resumed playback from the top.
- Quarter speed: 0.88 s of clip in 4.8 s of wall time on this ~2 fps software
  renderer (each frame's step is capped at 0.5 s, which slows everything on a
  machine this slow); 800 bodies, 83 frames, `state: over` unchanged.
- `vite build`, `test/aim.mjs`, `test/merge.mjs`, `test/scoring.mjs` pass.

## Limits

- The recorder logs a handful of event kinds, so a quiet run can have only a
  launch and one impact tick. The rail shows what the recording actually knows.
- Ticks within one bucket hide each other; the sheet list is the fallback.
- Scrubbing by rail is driven by the range input, not by a custom drag surface, so
  it inherits the browser's slider feel.

# Phase 8 — spectacular moments

Nothing new is recorded for this. The moments are read back out of the run that
is already on disk in memory:

| Moment | How it is found |
| --- | --- |
| **SLINGSHOT** | t = 0, with the release speed if the recorder kept it. |
| **FIRST HIT** | the first impact in the event log. |
| **BIG HIT** | the largest sudden change in the flyer's velocity. Gravity bends a fall by about 0.5 m/s per sample; a collision bends it by 5–15. Anything over 3 m/s counts. |
| **COMBO** | the peak of the multiplier channel; failing that, the biggest score gained inside one second. |
| **DESTRUCTION** | the first `destroy` / `glass` / `blast` / `chain` event, with a count if there were several. |
| **FASTEST** | the highest flyer speed after the first 0.8 s — the release is already the slingshot, so the interesting one is what happens in flight. |
| **LANDING** | the last time the pelvis was clearly above the street, and the moment it came back down. |
| **FINISH** | the end of the recording. |

Detected from the data rather than from the events where it matters: a run that
never logs an impact still gets a BIG HIT, because the velocity curve knows.

Where a landing *is* the impact (a flat launch that touches down hard), the two
collapse into one **HARD LANDING** node carrying the jolt figure, instead of two
nodes a tenth of a second apart.

## Finding them

Two places, always visible together:

- A **strip of named chips** above the timeline — SLINGSHOT, COMBO, FASTEST, BIG
  HIT, HARD LANDING, FINISH, coloured by kind and scrolling sideways when there
  are more than fit. Tapping one seeks to the exact moment. The chip nearest the
  playhead lights up magenta, so the strip doubles as a "where am I".
- **Diamond nodes** at the same moments on the rail itself, on a layer above the
  event ticks, each a 44 × 44 px target.

## Verified

- Flat launch: SLINGSHOT 0.00, COMBO +3,617 at 0.17, LANDING 0.35, FASTEST 25 m/s
  at 0.82, BIG HIT 13 m/s jolt at 3.35, FINISH 4.55 — six distinct moments from one
  run with only three logged events, i.e. most of them derived from the recording.
- Medium arc: SLINGSHOT, COMBO +815 at 1.00, HARD LANDING 2.59 ("8 m/s jolt"),
  FINISH — the landing and the impact it caused merged into one node.
- Tapping the FASTEST chip sought to 0.817 s; tapping the COMBO chip and the COMBO
  node both sought to 1.00 s.
- Six chips and six nodes rendered for the flat run; strip 622 px of scrollable
  content, bar 230 px tall.
- `vite build`, `test/aim.mjs`, `test/merge.mjs`, `test/scoring.mjs` pass.

## Limits

- DESTRUCTION needs a run that actually breaks something; none of the verification
  launches did, so that one path is implemented but was not seen in action.
- The fastest moment of a fall is usually the landing, so FASTEST and LANDING often
  merge into one node — which is honest, they are the same instant.
- A run that is still airborne at the end has no LANDING; the recording stops where
  it stops.
- Up to nine moments are kept; anything within 0.15 s of another is treated as the
  same instant.

# Phase 9 — video export

This replaces the single "record this clip" button from Phase 3 with a real export
pipeline: choose the camera, choose the portion, choose the format, record, then
save or share a video file.

## How it works

The replay is drawn into the WebGL canvas, so the canvas itself is the recorder's
source. `canvas.captureStream(0)` gives a video track; the studio calls
`requestFrame()` once per rendered frame, and a `MediaRecorder` encodes those frames
into a real container. Nothing in the DOM is captured, so the controls never appear
in the file, and the camera mode is set *before* the recorder starts, so the file
shows the chosen angle rather than whatever the gameplay camera was doing.

Recording happens in real time (the run plays while it records). A progress card
shows the take filling up, and CANCEL throws the partial file away.

## The export interface

```
EXPORT VIDEO
WEBM · 830×1012 · up to 30 fps · recorded in real time
CAMERA   [FOLLOW] [CINEMA] [SIDE] [TOP] [FRONT]
PORTION  [SET IN] [SET OUT] [FULL RUN]      IN 0:00.0  OUT 0:03.2  3.2s
FORMAT   [MP4 ✕] [WEBM]
[EXPORT VIDEO]  [CANCEL]
```

- **Camera** — the five scripted modes. FREE is deliberately not offered: nobody
  can fly it while the recorder is running.
- **Portion** — SET IN and SET OUT take the current playhead, FULL RUN resets.
  The take is clamped to the recording and must be at least 0.2 s.
- **Format** — whatever the browser can actually encode. MP4 is offered on Safari,
  WebM on Chrome and Firefox; the unsupported one is shown greyed out with a ✕ so
  the limitation is visible rather than hidden.
- **Result** — a card with the video playing in it, size/format/dimensions/length,
  SAVE VIDEO (download), SHARE, EXPORT AGAIN and DONE.

## Sharing and uploading

`shareVideo()` tries, in order:

1. **Packaged app (Capacitor):** write the blob to the app cache with
   `Filesystem.writeFile` and hand the `file://` URI to `Share.share({ files })`.
   On iOS that presents `UIActivityViewController`, which is exactly the sheet that
   lists YouTube, TikTok, Instagram and Save to Photos.
2. **Web Share API:** `navigator.share({ files })` opens the same system sheet in
   mobile Safari and Chrome.
3. **Download:** the only honest desktop fallback.

Direct upload to YouTube (Data API v3, OAuth + resumable upload) is not implemented
and cannot be from a static preview: it needs a registered client ID, a consent
flow and a token exchange. The share sheet is the supported route, and on iOS the
YouTube app receives the file from it.

## What was verified, and with what

- The export dialogue renders with the camera row, portion readout and format
  availability (`WEBM` selectable, `MP4 ✕` disabled in this Chromium build).
- A take from 0.4 s to 2.4 s with the SIDE camera exported to **129,127 bytes**,
  saved through SAVE VIDEO, and the saved file was inspected on disk: EBML magic
  `1a45dfa3`, DocType `webm`, video codec `V_VP9`, with frame data.
- That same saved file was fetched back and decoded in a `<video>` element:
  `loadeddata`, 830 × 1012, played through, and a frame drawn from it measured
  67/255 average luminance with 97% non-black pixels — real gameplay pixels, not a
  black rectangle.
- A second export with the CINEMA camera (0.9 s → 2.1 s) produced a 0.11 MB file
  whose first frame is the cinematic city view, i.e. the chosen camera, not the
  gameplay camera.
- With `window.MediaRecorder` removed the dialogue says "THIS BROWSER CANNOT RECORD
  CANVAS VIDEO" and the button becomes a disabled "EXPORT NOT SUPPORTED".
- `vite build`, `test/aim.mjs`, `test/merge.mjs`, `test/scoring.mjs` pass.

## Limits

- **Frame rate follows the renderer.** This VM is software-rendered at roughly
  2.5 fps, so a 2.0 s take contains only a handful of frames and the file reports
  a length near 0.9 s. On a device that paints 60 times a second the file matches
  the take. This is the single biggest caveat on the software renderer.
- **WebM from MediaRecorder has no duration in its header**, so some players show
  ∞ or 0:00 until they scan to the end. The studio forces the browser to measure it
  for the preview card, but the saved file keeps the header as the browser wrote it.
  Safari's MP4 path does not have this problem.
- **Resolution is the canvas's own size** (830 × 1012 here, a phone-shaped
  390 × 844 at DPR 2 on a phone). Rendering a different resolution would mean
  resizing the live canvas mid-run or rendering offscreen; neither is worth the
  risk for this feature, so the export matches what the player is looking at.
- **Real time only.** A 30 s take takes 30 s to export. Frame-accurate offline
  rendering (WebCodecs `VideoEncoder` + an MP4 muxer) would remove that, but WebCodecs
  is not on iOS Safari before 17 and the muxer is a dependency this game does not
  have.

# Platform notes — iOS, packages and formats

- **Web, Chrome/Firefox/Android:** `MediaRecorder` + `canvas.captureStream` produces
  WebM (VP8/VP9). This is the shipped path.
- **Web, iOS Safari:** `MediaRecorder` has been available since iOS 14.5 and records
  MP4; Safari 18.4 added WebM and fragmented MP4 with H.264/HEVC/AV1. Watch the
  `video/mp4` branch in the UI — it lights up there and the file uploads to
  Instagram/TikTok/YouTube as-is.
- **Packaged iPhone app (Capacitor/WKWebView):** WebKit's canvas-captured video
  track has a long-standing defect (WebKit bug 181663) where frames come out invalid
  or `stop()` hangs, which is why several production recorders disable canvas capture
  inside WKWebView entirely. For a packaged build the reliable path is native: encode
  with `AVAssetWriter` (or ReplayKit for a direct screen recording), then hand the
  file to `UIActivityViewController`. The bridge for that is already stubbed in
  `shareVideo()`: it uses `@capacitor/share` + `@capacitor/filesystem` when
  `window.Capacitor` exists, so the same button opens the iOS share sheet in the app
  and the browser`'`s sheet on the web.
- **Formats and resolutions for mobile:** portrait, device-sized (a 390 × 844 phone
  exports 780 × 1688 at DPR 2) is the shape Shorts, Reels and TikTok want. H.264 MP4
  at ~8 Mbps is the safest upload format; VP9 WebM is smaller but some editors and
  older iOS versions will not open it.

# Phase 10 — the phone and the tablet

Every control is sized for a thumb first, then checked on an iPad.

| 375 × 812 phone | size |
| --- | --- |
| Play | 64 × 64 |
| Restart / rewind / forward | 59 × 52 |
| Speed chip | 60 × 52 |
| Camera chips | 51 × 46 |
| Moment chips | 32 tall |
| Speed menu chips | 62 × 48 |
| Event tick / moment node | 22 × 44 / 44 × 44 |

| 1024 × 1366 and 1366 × 1024 iPad | size |
| --- | --- |
| Panel | 760 × 270, centred |
| Play | 68 × 68 |
| Transport buttons | 152 × 56 |
| Camera chips | 100 × 50 |
| Moment chips | 94 × 34 |

## Spacing and safe areas

The bar sits 8 px from the sides on a phone and 12 px above the home indicator
(`env(safe-area-inset-bottom)`), and the whole panel is `user-select: none`. On a
phone held sideways (`max-height: 520px`) the hint disappears and the transport
drops to 44 px so the bar still fits. On an expanded display the bar becomes a
760 px centred panel with 56 px buttons instead of stretching a phone layout.

## Not fighting each other

- The stage is `touch-action: none` and every button is `touch-action:
  manipulation`, so a drag never scrolls or double-tap-zooms the page.
- Transport buttons have an 8 px gap and never overlap (measured).
- **A camera drag can never pause or restart the run.** While any finger is down on
  the scene, taps that reach play or restart are ignored. Verified: pressing on the
  scene and clicking play left playback untouched; releasing and tapping play
  resumed it.
- Gestures are separated by contact count: one finger orbits, two pan, a pinch
  dollies, a short tap moves the pivot. The move stick only exists in FREE.
- Speed is five named buttons in a popover instead of one button that cycles, so
  the choice is visible rather than remembered.

# Phase 11 — performance and storage

Recording is measured, not assumed:

- **Cost per sample:** 109 samples over a 3.4 s run averaged **0.103 ms**, worst
  case 0.8 ms. At 20 Hz that is ~2 ms of every second of gameplay, about 0.2% of a
  60 fps frame budget.
- **Size:** that run — 263 registered bodies, 51 of them moving — recorded
  **200,124 bytes** for 3.4 s, ~59 KB/s, with **0 dropped samples**.
- **Static geometry is never stored.** A subject is registered the first time it
  moves and not before, so the level, the road and the shopfronts cost nothing;
  only the 51 bodies that actually moved were recorded.
- **Physics is not touched at all.** Sampling reads transforms after the step; it
  never writes to Rapier or to any body.

## Limits and policy

| Limit | Value |
| --- | --- |
| Sample rate | 20 Hz on the simulated clock |
| Longest recording | 45 s |
| Bodies watched | 320 |
| Runs kept | 3 |
| Storage cap | 8 MB |

At ~59 KB/s a full 45 s run is about 2.6 MB, so the 8 MB cap holds three long runs
or dozens of short ones. Oldest runs are dropped first, and the most recent run is
the one the results screen opens. The options sheet shows the current usage
("LIBRARY 1 OF 3 RUNS · 0.2 OF 8 MB"), so the cap is visible rather than a surprise.

20 Hz is fixed rather than configurable on purpose: the replay interpolates between
samples and carries per-sample timestamps, so 20 Hz is smooth at every playback
speed and a lower rate would only save memory the cap already bounds. Storing
positions as quantised 16-bit values is the obvious next halving and is not done.

# Phase 12 — iOS and App Store readiness

| Piece | Status in WKWebView / Capacitor |
| --- | --- |
| Three.js (WebGL2) | Works; the studio renders into the same canvas the game uses. No extra context or renderer is created. |
| Rapier 3D (WASM) | Works; the replay never steps it, so it cannot interact with replay code at all. |
| Pointer/touch input | `pointerdown/move/up` with `touch-action`, no pointer lock, no hover, no keyboard-only action. |
| Canvas capture + MediaRecorder | Works in Safari 14.5+ (MP4). Inside a packaged WKWebView canvas capture is the shaky part (WebKit bug 181663), which is why the export has a native branch. |
| Native share | `shareVideo()` feature-detects `window.Capacitor` and uses `@capacitor/share` + `@capacitor/filesystem` to present `UIActivityViewController`. |
| Save to Photos | Same share sheet offers Save Video; `@capacitor-community/media` can write straight to the camera roll if that is preferred later. |

Nothing in the studio requires a desktop: every feature has a touch path, the
keyboard shortcuts are optional extras, and the browser build is the primary target
— the native bridges are detected at runtime, so `npm run dev` still works exactly
as before.

# Phase 13 — preservation audit

Touched files: `src/replay.js` (new, the studio), `src/main.js` (additive hooks:
recording, event capture, results wiring, diagnostics), `index.html` (the results
screen's action buttons), `style.css` (appended blocks only), and this document.

Not touched: physics, slingshot, levels, models, prices, wallet, progression,
scoring, menus.

Evidence, from the project's own suites after all of the above:

```
aim        OK   scoring    OK   sim      OK   save     OK
merge      OK   wallet     OK   store    OK   roster   OK
modes      OK   ragdoll    OK   compat   fails (pre-existing)
```

`ragdoll` failed once while several suites ran in parallel and passed on its own,
which is the same nondeterminism it has shown before under load.

# Phase 14 — testing the replay system in the running game

Everything below was run against the live build served at `127.0.0.1:3000`, driven
through a real touch launch on the downtown level, not through unit stubs. The
machine it ran on is the development VM, which renders at roughly **1–2.5 fps**
(median frame 944 ms, measured). That number matters for the export result.

Two dev-only readouts were added to make this testable instead of arguable:
`__ouch.replayLastPose()` (the pose of the last recorded sample, read straight
from the bodies) and `pose` / `poseHash` in the studio's debug object (the pose
playback has just written, plus a checksum over every moving subject). Neither
exists in a production build.

## Recording

| # | Check | Result |
| --- | --- | --- |
| 1 | Recording starts when a character launches | Before the release: `frames 0, subjects 0`, no pose. After: `frames 1`, 263 subjects registered, 44 already moving, `launch` event at t = 0. |
| 2 | The entire run is captured | 84 samples over a 4.14 s run — 20 Hz over its exact length — with **0 dropped samples**, a `finish` event at 4.14 s and the final score (1,836) matching the summary screen. |

The clip clock starts on the first rendered frame, so on a device this slow the
first ~0.6 s of flight is folded into the opening sample: frame 0 is the sling
pose and playback starts from it. At 30 fps and above the gap is one or two
frames. This is a fidelity note, not a failure — the run is complete from the
release onward and the launch is stored separately as an event.

## Reproduction

| # | Check | Result |
| --- | --- | --- |
| 3 | Character movement reproduced | At t = 1.1 s the recorded pelvis and all ten limbs match playback to **0.001 m** on every axis. |
| 4 | Ragdoll movement reproduced | Same 11-part comparison, mid-flight and at rest — identical, including the folded landing pose. |
| 5 | Collisions reproduced | The recorded impact (`fx` at 2.4 s) and `HARD LANDING · 6 m/s jolt` at 2.51 s fire again at those moments during playback, and the score curve replays with them. |
| 6 | Environmental interactions reproduced | 54 bodies were recorded moving: the 11 ragdoll parts plus 41 props, NPCs and bikes. All are driven from the same clip path. In this run the flyer landed clear of loose props, so the only recorded prop moved 1.6 cm — the prop-versus-prop collision was **not** isolated in this test. |
| 7 | The replay corresponds to the original run | Recorded pose versus playback pose: max deviation 1 mm (one interpolated sample). Score matches at the same moments. Seeking away and back returns an identical checksum, which a re-simulation could never do. |

## Playback and transport

| # | Check | Result |
| --- | --- | --- |
| 8 | Timeline | Clicking 20 % and 80 % of the rail lands at 0.9 s and 3.38 s of a 4.14 s clip (the rail is inset, so the mapping is proportional, not exact). |
| 9 | Pause / resume | Paused at 2.5 s, still 2.5 s after 2.2 s of waiting, then resumed and ran on to the end. |
| 10 | Rewind / fast-forward | From 2.0 s: back → 1.0 s, forward → 2.0 s, forward → 3.0 s. ±1 s per tap, and stepping pauses playback. |
| 11 | Slow motion | Measured in-page over rendered frames: 1× → 0.81, ½× → 0.41, ¼× → 0.20 of a real second, i.e. exactly 1 : 0.5 : 0.25. The absolute rate is capped by this VM's ~1 fps. |

## Camera

| # | Check | Result |
| --- | --- | --- |
| 12 | Camera presets | Follow, cinema, side, top and front each produce a distinct camera (e.g. top at y 19.6, side at z −9.1) with the **same pose checksum** at the same instant. |
| 13 | Free camera independent | In FREE, an orbit drag moved the camera from (10.24, 5.67, −0.72) to (5.06, 7.16, −7.55) and a wheel zoom took the distance from 8.5 to 4.7. |
| 14 | Camera movement does not alter the replay | Pause, orbit, zoom, every preset and a seek round-trip all left `poseHash` at 1833.5285 and the playhead at the same value. The camera is a view of the clip, not an input to it. |

## Export and sharing

| # | Check | Result |
| --- | --- | --- |
| 15 | Export produces a playable file | Real file, 159,697 bytes, EBML header, VP9 at 830×1012, decodes in the browser (`readyState 4`). **But it holds only 2 frames** (verified twice: `requestVideoFrameCallback` and an EBML block count). |
| 16 | Save / share | SAVE VIDEO downloads the file (that is how it reached `files/replay-export-p14.webm`). `navigator.canShare({files})` is true and the SHARE button calls through, but this environment has no OS share target, so the sheet itself is **unverified**. |

The frame count is the honest limit of canvas-capture export on this hardware: a
frame is only captured when the device actually draws one, and this VM draws about
one per second, so a 2 s range yields 2 frames. The phase 9 sample on disk has 3.
The file is valid and plays; it is a slideshow here, and would be ~30–60 frames per
second on a phone. That claim is arithmetic, not measured — no fast device was
available. One related quirk: exporting while the tab is not animating produces no
chunks at all and the sheet says `THE RECORDER PRODUCED NO DATA — TRY AGAIN`; the
successful run above needed the tab in front.

## Storage and cost

| # | Check | Result |
| --- | --- | --- |
| 17 | Storage is managed | Library went 1 → 2 → 3 runs; a fourth run dropped the oldest (launch 1, 203 KB) and kept three, bytes falling 481,572 → 425,796. The options sheet reads `LIBRARY 3 OF 3 RUNS · 0.4 OF 8 MB · OLDEST RUNS ARE DROPPED FIRST`, and the launch chips list 6, 5, 4 newest first. The 8 MB byte ceiling uses the same eviction loop but was not exercised — three runs never approach it. |
| 18 | Gameplay performance | 159 recording samples averaged **0.108 ms**, worst 1.4 ms, 0 dropped. Frame pacing on this VM is 944 ms median with the replay code loaded — unchanged from before it, and the physics step is never touched by recording. |

## Existing gameplay

| # | Check | Result |
| --- | --- | --- |
| 19 | Gameplay still works | A full run scored 1,836, the summary screen appeared with its stats, RETRY returned to the sling and re-launched. `test/aim`, `scoring`, `merge`, `sim`, `modes`, `ragdoll`, `save`, `wallet`, `store` and `roster` all pass; `compat` still fails, as it did before any replay work. |

## Verdict

Recording, playback, camera control, storage and export were each exercised
separately, and nothing is claimed on the strength of the interface existing:

- **Solid:** recording lifecycle, whole-run capture, pose-accurate reproduction,
  transport, presets, free camera, camera independence, storage eviction.
- **Limited by this hardware:** export is a valid 2-frame file rather than a watchable
  video, and all playback rates run at ~1 fps.
- **Unverified:** the native share sheet, the 8 MB byte ceiling, and prop-versus-prop
  collision replay (no large prop moved in the recorded run).

# Final creative pass — making the studio the feature, not the screen

The aim was a replay and cinematic editor that a player opens straight off an
outrageous run: pause, fly the camera anywhere, zoom into the collision, watch the
moment in slow motion, then leave with a video. Testing the last phase turned up
three things standing between that and the current build, and this pass fixes two
of them and documents the third.

## 1. A full-run export was being thrown away

An export whose range ended exactly at the end of the clip hit the same branch as a
viewer walking the playhead to the last frame — `cancelExport()` — so the recorder
was stopped as *cancelled*, the save card never appeared and the file was discarded.
Exporting a 2 s range out of a 4 s run worked; exporting the whole run silently
produced nothing. `stopExport()` now finishes the file instead.

## 2. Exports captured two stills instead of the run

The playhead advanced with the wall clock while frames were only captured when the
device drew one, so on a slow machine the whole clip elapsed in two renders: a
159,697-byte WebM holding **2 frames**. The export now advances at most one capture
frame (1/30 s) per rendered frame, which keeps every moment of the run in the file.

Measured on the same machine, same clip length:

| | before | after |
| --- | --- | --- |
| Clip range | 0.4 s | 0.4 s |
| Frames in the file | 2 | **11** |
| Size | 0.15 MB | 0.29 MB |
| Card | none (cancelled) | `0.29 MB · WEBM · 830×1012 · 0.4s · CINEMA CAMERA · CAPTURED AT 1 FPS` |

The trade-off is honest and labelled: a device that cannot draw 30 fps gets a file
that plays slower than life, and the card says at what rate it was captured. On a
phone at 30–60 fps each frame lands a 30th of a second apart and the file is
real-time. The capture rate is still bounded by what the device renders — no code
change can invent frames a renderer never drew.

## 3. The free camera could not leave the ground on a phone

The stick moved along the ground, two fingers panned, a pinch dollied, and height
came only from orbiting the pivot — so on touch there was no way to rise above the
street or drop to a curb. A **rise / sink pad** now sits beside the move stick in
FREE, and it is anchored to the measured height of the bar (`ResizeObserver` →
`--rp-bar`), so it never sits on the transport at any screen size.

Verified: holding rise took the pivot from y 5.5 to 18.7 m and the camera from 7.9
to 22.6 m while the playhead stayed at the same frame and `poseHash` stayed at
1308.5179 — the camera moved, the run did not. At 375×812 the pad sits at 447–541 px
with the bar starting at 553; at 664×810, 452–550 against a bar at 571. No overlap.

Pointer capture is now wrapped: a capture refusal (a synthetic event, a vanished
touch) used to abort the handler before it set anything, which made the control dead
on any device that refused it.

## What the studio is, as it stands

- Opens from the summary screen on the run just played; the last three runs stay
  available in the options sheet.
- The run plays from stored transforms at 20 Hz, never re-simulated: the same frame
  always looks the same, whatever the camera did in between.
- Transport with ±1 s stepping, a draggable rail, popover speeds of ¼× to 4×, and
  eight auto-detected moments to jump between.
- Five preset cameras that glide between each other, and a free camera with orbit,
  pan, pinch, tap-to-move, a fly stick and rise/sink — usable while the clip runs.
- Export with a camera choice and an in/out range, MP4 where the browser offers it,
  a saved-file card with download and share.

## Still open, honestly

- **No camera-move recording.** You can fly the camera, but you cannot keyframe a
  move and play it back; a cinematic pass has to be flown live during export.
- **The share sheet is unverified.** `canShare({files})` is true and the button calls
  through, but this environment has no OS share target to open.
- **Capture rate is the device's.** The file is complete but slow on a slow renderer.
- **The moments are detected, not authored.** They are the four to eight best
  moments the recorder found; there is no manual in/out marking beyond the range.
