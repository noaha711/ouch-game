# OUCH! Ragdoll Mayhem — device compatibility audit and plan

Scope: make the game a properly optimised mobile game across Apple devices, with
the iPhone Duo as the primary target — compact layout on the cover display, a
deliberate expanded layout when unfolded, and the compact layout back again with
no interruption.

This document is the audit and the proposed plan. **No game file has been
changed for it.** Everything below quotes a measurement or a file, and where a
claim cannot be tested without hardware it says so.

---

## 1. What is already in place

Phases 1–8 of this project already delivered, and verified in browser emulation:

| Area | State |
| --- | --- |
| Duo outer display (375 × 812) | Its own layout tier: two-column title in landscape, a 320 px tier, options on short screens, HUD pills, an 8 px type floor on the captions it covered. |
| Duo inner display (820 × 880) | An expanded tier at `min-width: 700px and min-height: 700px and max-aspect-ratio: 1.4`: sign beside the doors, a 2 × 3 options board, 24/20 px HUD insets, a centred 620 × 780 results card. |
| Folding while playing | One coalesced rebuild path (`requestViewportUpdate` → `onResize`): aspect snaps, FOV eases at ~9/s, the turn, score, body and physics body count are untouched. An open pull is dropped only when the box moves. |
| Renderer | Buffer always equals CSS box × pixel ratio; density capped by panel and by a pixel budget (1.05 MP small, 1.45 MP large); a density change under an unchanged box is caught by a twice-a-second check. |
| Touch | Whole-screen sling, whole-screen stick, hold-to-orbit camera, 44 px-plus HUD targets (46 outer / 50 inner measured), stick ring sized to its real radius (112 / 168 px). |
| Browser gestures | `touch-action: none`, `overscroll-behavior: none`, `user-select: none`, `gesturestart` and `dblclick` cancelled; no page scroll or zoom after touch. |
| Safe areas | 75 uses of `env(safe-area-inset-*)` across the HUD, menus and cards. |
| Persistence | Versioned save slots with a `.bak` mirror per key; a damaged primary cannot start a player over. |

Tested configurations so far: Duo outer portrait/landscape, Duo inner
portrait/landscape, two partial-fold boxes, iPhone SE / 15 / 15 Pro Max, iPad
mini, iPad Pro 12.9.

---

## 2. Findings

Severity is about what a player would experience on real hardware, not about how
hard each fix is.

### F-01 — High — A lost WebGL context is unrecoverable

There is no `webglcontextlost` or `webglcontextrestored` handler anywhere in
`src/` (verified by search). iOS Safari drops WebGL contexts under memory
pressure, after long backgrounding, and when a phone is low on RAM — sometimes
for a single tab that also runs a Rapier world and a crowd. When that happens
the canvas stays black: the frame loop keeps running, the DOM HUD keeps updating,
and nothing brings the picture back except a page reload, which loses the run.

This is the only finding that is a defect rather than polish. It matters most
exactly where the project is pointed: a foldable running a 1.45 MP frame with
the inner display open is the heaviest moment the game has.

Proposed: listen for `webglcontextlost` (prevent default, so a restore is
possible), and on `webglcontextrestored` re-apply size and pixel ratio, re-create
the shadow map, and flag every material for recompilation. If no restore arrives
within a few seconds, show one unobtrusive "tap to restore view" card that
reloads the current level at the same turn — never silently.

### F-02 — Medium — The type floor has holes

Measured smallest rendered font on the title screen, per configuration:

| Configuration | Smallest font | Text |
| --- | --- | --- |
| iPad Air 820 × 1180 | 8 px | OUCH BUCKS |
| iPad Pro 1366 × 1024 | 8 px | OUCH BUCKS |
| Split View 320 × 1024 | 6.5 px | 100% RAGDOLL |
| iPhone 16 Pro Max 440 × 956 | 6.5 px | TOP PRIZE |

Phase 5 set a floor (8 px phones, 9 px at 700 px and wider) but it was applied to
a named list of selectors, and these four are outside it. On an iPhone that is a
caption nobody can read; on a 13" iPad an 8 px label is far below where iOS text
sits on the same screen.

Proposed: finish the floor properly rather than by selector list — a rule that
covers every caption-sized class on the two menu surfaces, and a tablet step that
lifts labels by ~2 px at 700 px and wider. Nothing about layout or spacing
changes; only the smallest type grows.

### F-03 — Medium — The HUD and menus have no tablet type or control scale in landscape

The expanded tier is gated on `max-aspect-ratio: 1.4`, so an iPad in landscape
(1366 × 1024, aspect 1.33 — inside) qualifies, but an iPad in the other landscape
shape (1134 × 744, aspect 1.52) does not, and neither does a wide desktop window.
Those frames fall back to the phone/desktop composition: a 30 px pill and 10 px
labels on a 1366 px-wide screen. Controls are still big enough to hit (measured:
no target under 40 px on the title screen at any size), but the composition reads
as a small interface in a large frame.

Proposed: split the tier's gate — keep the existing "squarish" gate for the
*poster* layout, and add a separate "large frame" gate (min-width 1000 or
min-height 900) that only scales HUD and menu type and control padding. Same
parts, same colours, same spacing rhythm; roughly 10–15% larger.

### F-04 — Medium — Cold start flashes, and the install is thinner than it could be

`public/` has the 180 px apple-touch-icon and 192/512 manifest icons but no
`apple-touch-startup-image`, so an installed copy shows a blank frame while the
bundle and Rapier load (the HTML boot card paints fast, but iOS shows its own
launch surface before that). The manifest also has no `display_override`,
`screenshots` or `categories`.

Proposed: launch images for the Duo frames and the two common iPhone shapes
(portrait and landscape), plus `display_override` and a browser-rich install
entry. Cheap, purely additive.

### F-05 — Low — Save durability under iOS storage eviction

Saves live in `localStorage` with a `.bak` mirror and a version field, which
covers corruption but not eviction: iOS can clear site data for sites that have
not been used for about a week. A returning player could find their wallet and
roster gone with no warning.

Proposed (needs a decision): leave as is and accept the platform behaviour, or
add a one-tap "save a restore code" in settings. The second is a new feature, so
it is listed rather than planned.

### F-06 — Low — Reduced motion and Low Power Mode

`prefers-reduced-motion` is honoured in five CSS blocks (menus and cards) but the
3D layer ignores it, and nothing reacts to iOS Low Power Mode (which halves the
frame rate — the `dt` clamp already absorbs that safely, so this is comfort, not
correctness). The Low quality preset does persist and is the real battery lever.

Proposed: leave the 3D as is unless asked; note it as a known gap.

### F-07 — Info — Crowd density is chosen by pointer type, not by screen

`deviceProfile()` treats anything with a coarse pointer as a phone, so an iPad and
the inner display get the phone-class crowd density and the coarser water sheet.
That is defensible (it is the conservative choice) but on a 13" screen a sparser
crowd is more noticeable than on a 5.4" one. A decision, not a bug: leave it, or
give large frames the higher density once F-03 lands.

---

## 3. Plan

Four batches, in this order. Each is independently shippable and reversible, and
each ends with the same checks: `vite build`, the six physics/asset suites, and a
measured sweep of the configuration matrix.

**Batch A — resilience (F-01).** Context-loss handling in `src/main.js` plus a
restore card. Verification: force a context loss with `WEBGL_lose_context` in
Chromium, confirm the picture returns and the run continues; confirm the fallback
card appears when a restore is suppressed.

**Batch B — legibility (F-02, F-03).** Complete the type floor and add the large
frame scale step. Verification: smallest rendered font per screen at 320 × 568,
375 × 812, 440 × 956, 620 × 800, 820 × 880, 820 × 1180, 1134 × 744, 1366 × 1024,
plus zero horizontal overflow and no target under 44 px.

**Batch C — install polish (F-04).** Launch images and manifest fields.
Verification: manifest parse, asset presence at the exact sizes iOS asks for, and
a manual cold-start check on hardware.

**Batch D — decisions (F-05, F-06, F-07).** Only what is approved: a restore code
for saves, reduced-motion coverage for 3D effects, or a larger-screen crowd
density. Default is to do none.

**Then: Phase 8b regression.** A full sweep — 12 configurations × 12 screens for
fit, type and targets; the fold/unfold run test mid-flight; the touch suite; the
six suites; a production build.

### What the plan does not touch

Character models and the character catalog, prices, Ouch Bucks and save formats,
`CONFIG` physics, level and prop geometry, ragdoll poses and joints, the Three.js
+ Rapier architecture, scoring, missions, store content and every existing
feature. The renderer work changes how many pixels a frame has, never what is in
it.

### What still needs a real device, whatever this plan delivers

- The hinge. iOS exposes no fold-posture API to Safari: a partly folded device is
  a viewport, so layout *across* a hinge cannot be tested in a browser.
- Frame rate on an Apple GPU. This environment renders in software.
- Safari-only behaviours: the left-edge back swipe, rubber-band scroll, the
  long-press callout, Dynamic Island safe areas, and the toolbar's viewport
  settling. The settings that suppress them are in place and verified; only a
  device confirms them.
- Cold-start launch images (F-04) and true multi-tasking (Split View, Slide Over,
  Stage Manager), which need iPad hardware.
