# Phase 15 — Mobile compatibility and responsiveness audit

Date: 23 December 2026
Scope: phone, tablet, foldable and desktop viewports; portrait and landscape; orientation changes; touch input guards; hitboxes; menu scaling; text readability; safe areas; edge controls; all important UI reachable.

Method: source review of `index.html`, `style.css`, `src/main.js` (input, resize/orientation handlers, gesture guards), `src/menu.js`, `src/replay.js`; Node tests (`mobile-profile`, `volume-two-mobile`, `phase26`, `phase27`, `phase28`, `phase29`, full `unit` group); browser sweeps in desktop Chromium through the dev preview at 280 × 653, 320 × 568, 360 × 640, 390 × 844, 768 × 1024, 1024 × 1366, 820 × 880, 844 × 390 and 932 × 430. No physical iPhone, iPad or Android device was used.

## What was observed

| Area | Observed behaviour |
| --- | --- |
| Screen sizes and aspect ratios | 12 menu screens (title, levels, characters, store, quests, options, hints, stats, challenges, daily-launch, bucks, gallery) plus the challenge guide, pause screen, results screen, replay studio and the roster info sheet were measured. Document horizontal overflow was 0 at every tested size after the fixes. Controls were scrolled into view and hit-tested inside the viewport. |
| Narrow phones (280 / 320 / 360 px) | Before fixes, the Challenge Arena header was 34.85 px off the right edge at 280 px (wallet chip right edge 314.85 for a 280 px viewport; `.screen` clipped it and hides horizontal overflow) and the challenge screen had a 5 px horizontal overflow at 320 px. After the fix, at 280 × 653 the header wraps to two rows (86 px tall), the action row spans x 12–249 and the wallet chip x 136–249; the screen's scroll width equals its client width. At 320/360/390 the header stays on one row and fits. |
| Text readability | Before fixes, computed text sizes below the project's 8 px floor were observed in late-added cards and labels: store `COMMON` 6.5 px at ≤360 px, `EQUIPPED` 6.5–7.5 px, quests `PLAY` 7.5 px, stats `STREET` 6.5 px, career captions 6.5–7.5 px, pause kicker/sub 7–7.5 px, among 35 declarations. All CSS `font-size` values below 8 px (and the 7.5 px clamp minimum on the long score) are now 8 px; a tablet rule gives those late-added captions 10 px at ≥700 px. A DOM scan of visible text found no visible text under 8 px on any tested screen or size, including pause, results, replay and the roster sheet. |
| Landscape | 844 × 390 and 932 × 430: no horizontal overflow, no visible text under 8 px, all pause buttons inside the 844 × 390/932 × 430 viewport, results buttons reachable, replay controls inside the screen, challenge guide fits. |
| Foldables and tablets | Simulated 820 × 880 inner display and 768 × 1024 / 1024 × 1366 tablets: layout fits, tablet caption step applies at ≥700 px, gameplay HUD moves to its tablet spacing (pause pill 78 × 34 at 820 × 880). No fold hinge cutout was available to test. |
| Safe-area insets and cutouts | `index.html` sets `viewport-fit=cover`; `style.css` has 208 `env(safe-area-inset-*)` uses covering menu screens, HUD corners, pause, results, replay header/bar/hint, store sheets and the new narrow challenges rule. In the desktop browser all insets resolve to 0, so notch/cutout placement was verified from source and existing tests, not visually on a device with a notch. |
| Orientation and viewport changes | Live resize 390 × 844 → 844 × 390 → 820 × 880 → 390 × 844 during gameplay kept state `aim`, no scroll (`scrollX/Y = 0`), no horizontal overflow, canvas backing size followed the viewport and `camera.aspect` changed 0.462 → 2.164 → 0.932 → 0.462. The pause pill moved with the viewport and stayed in its corner. Source uses coalesced `resize`, `orientationchange` and `visualViewport.resize` handling. |
| Touch input and browser gestures | Runtime computed styles at 390 × 844: `html` and `body` `touch-action: none`, `user-select: none`, `overscroll-behavior: none`, `overflow: hidden`; menu screens `touch-action: pan-y`, `overscroll-behavior: contain`; replay stage `touch-action: none`. A double-click on the gameplay field left selection empty, visual viewport scale 1, scroll 0 and viewport width unchanged. Source cancels `gesturestart` and `dblclick`, blocks `contextmenu` on the canvas and drops input on blur/hidden. |
| Touch scrolling in menus | Menu screens keep `touch-action: pan-y` with `overscroll-behavior: contain`, so vertical scrolling works inside menus while page-level pull/scroll and horizontal panning stay blocked. `test/volume-two-mobile.mjs` (76 checks) and the layout sweep confirm content is reachable. |
| Button hitboxes and edge controls | Pause and Retry pills are 30–32 px tall visually and use `.retry::after { inset: -7px -2px }` to give a 44 px thumb target without overlap. Replay close button measured 46 × 46 px; options range inputs measured 44 px tall. Pause and Retry sat inside the viewport at every tested size. The sweep found no control outside the viewport on any menu screen at any tested size. |
| Accessibility outside gameplay | Menus remain vertically scrollable; inputs keep their wrapping labels; buttons have text or `aria-label`; pause and dialogs use `role="dialog"`/`aria-modal`; the replay seek and close controls have labels. The existing full-screen game policy disables pinch zoom via the viewport meta and text selection on the root element for menus as well as gameplay; it was kept because removing it would restore browser zoom/selection gestures across the game. This is a known trade-off, listed under limits. |

## Defects fixed

1. **Challenge Arena header clipped on narrow phones.** At 280 px the wallet chip was cut off 34.85 px past the right edge with no way to pan to it, and at 320 px the header created a 5 px internal horizontal overflow. `style.css` now has a `@media (max-width: 340px)` rule that reduces the hero side padding (including safe-area insets), lets `.chal-hero-top` and `.chal-hero-actions` wrap, and slightly tightens the HOW TO PLAY pill. At 280 px the header now wraps cleanly and every action is inside the viewport; wider phones are unchanged.
2. **Sub-8 px caption text regressions.** 35 `font-size` declarations from 6.5 px to 7.5 px in late shop, gallery, career, quests, launch, pause and flyer-card CSS were raised to the 8 px floor, including the `.career-map-score.is-xlong` clamp minimum. A `@media (min-width: 700px)` rule raises those captions to 10 px on tablet-size frames. After the change, no visible text under 8 px remained in any tested screen or size. The How to Play SVG diagram text (`font-size="4.6"` in SVG user units, rendered at roughly 9 px by its viewBox scaling) was left unchanged.

No new layout overflow or control clipping was introduced at any tested size.

## Tests

- `node test/mobile-profile.mjs`: passed (pixel budget, light profile selection, tablet/trackpad signal behaviour).
- `node test/volume-two-mobile.mjs`: 76 checks passed.
- `node test/phase26.mjs`: 94/94 checks passed (including pause safe-area and short-screen layout checks).
- `node test/phase27.mjs`: 311 checks passed.
- `node test/phase28.mjs`: 120 checks passed.
- `node test/phase29.mjs`: passed.
- `node test/run-all.mjs --group unit --json tmp/p13-15-unit.json`: 72 tests passed, 0 failed.
- `npm run build`: passed (14.71 s; pre-existing chunk-size warning).
- Browser sweeps: 12 screens × 7–9 sizes plus challenge guide, pause, results, replay and roster sheet, with no horizontal overflow, no text under 8 px, and all checked controls reachable.

## Limits

- No physical iPhone, iPad or Android device, and therefore no real Mobile Safari or mobile Chrome run. Safari-specific viewport, URL-bar resize, rubber-band and 120 Hz touch feel were not observed.
- The evidence browser is desktop Chromium with software rendering and `devicePixelRatio = 1`. `env(safe-area-inset-*)` resolved to 0, so notched/cutout and Dynamic Island layouts were verified from CSS coverage and existing tests, not physically.
- Foldable 820 × 880 and landscape sizes were simulated with viewport resizing; a physical hinge/dual-screen posture and real device rotation were not available.
- Touch gestures were verified by computed CSS rules, gesture handlers and existing tests; synthetic pointer events were used in earlier phases. Real thumb feel and palm rejection were not tested here.
- The viewport meta blocks pinch zoom and root CSS disables text selection in menus as well as gameplay (existing full-screen game policy). Text can still be read because of the 8 px floor and tablet sizing, and menu scrolling remains enabled; this limitation is documented rather than changed.
- Dev preview profile only. No production data, commit, push or deploy.

## Files and backups

Changed: `style.css` (35 sub-8 px declarations and one clamp minimum raised to 8 px; new narrow Challenge Arena wrap rule; tablet 10 px caption rule). Original in `tmp/p13-15-backup/style.css`. Shared Phase 13–15 originals are in `tmp/p13-15-backup/`. This report is new: `docs/audit-mobile-phase15.md`.
