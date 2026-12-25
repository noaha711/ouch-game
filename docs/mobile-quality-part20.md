# Part 20 — mobile quality and performance audit

Scope: the same game on a small outer display, a large inner display, a standard
iPhone, an iPad and a desktop browser. Checked in the cloud browser at 320 × 568,
375 × 667, 390 × 844, 820 × 1180, 844 × 390 (phone on its side), 1180 × 820 and
1366 × 1024.

Every number below was read off the running page. Frame rate could not be
measured: this cloud browser renders with a software rasteriser, so a frame time
here says nothing about a phone. No real device was used.

## What was measured first

For each of the eleven menu screens (title, characters, levels, options, gallery,
store, credits, hints, daily, legends, challenges) at each size:

- the smallest rendered font size and the element that carries it,
- every button drawn under 44 × 44 px,
- the page's horizontal scroll width,
- overlaps between the screen's main blocks.

The same sweep then ran on the play HUD, the pause card and the results card.

## What was wrong, and what was fixed

### 1. Captions below the 8 px floor

63 font sizes were drawn at 6–7.5 px: the challenge difficulty tags (6.5 px), the
shop's bundle captions (6.5–7 px), the level card's index (7–7.5 px), the title's
mode captions (7–7.5 px) and the launch kicker (6.5 px). Every one of them is now
8 px. Measured after: the smallest type on every menu screen is 8 px at 320, 375,
390 and 844 wide, and 8.5–10 px at 820 and 1180.

### 2. No tablet step

An iPad read the same 8 px caption as a phone, from twice the distance. A large
frame (700 px wide and 700 px tall, which covers 820 × 1180, 1180 × 820 and
1366 × 1024) now draws every caption at 10 px: wallet labels, mode captions,
level index and tag, challenge tags and tabs, gallery labels, bundle captions,
mission difficulty, credit kickers and screen kickers. The level screen and the
challenges screen were photographed at 820 and 1180 afterwards: no clipped text,
no overflow, no overlap.

### 3. Chips drawn smaller than a thumb

The app already grew the tap area of the round back buttons, the level arrows and
the PAUSE / RETRY pills to 44 px without changing their drawing. It did not cover
the share pill, the gallery's scene chips, the roster's thumbnails and step dots,
the challenge tabs, the store's buy buttons or the mute button. All of them now
take a 44 px tap. The roster's 16 step dots grow up and down only, so the dot
under the thumb is always the one chosen; verified with `elementFromPoint` on all
16 dots and on all 5 store buttons: 0 wrong hits.

### 4. The options sliders were a 6 px target

Brightness, sound and music were drawn as a 6 px track with a 17 px knob. The box
is now 30 px tall, the track is still drawn 6 px tall in the middle of it and the
knob is 24 px. Verified by dragging: brightness 100 → 143.

### 5. The results card was cut off on a small phone

At 320 × 568 the summary needs 591 px. The card was 568 px tall with
`overflow: hidden`, so SHARE RUN and MAIN MENU were 11 px below the fold with no
way to scroll to them. Two fixes: the card now scrolls if its content is taller
than the screen (all sizes), and at 600 px and shorter the gaps and the score
headline give back the 23 px that were missing. Measured after at 320 × 568:
content 568 px in a 568 px card, both buttons fully on screen.

### 6. SHARE RUN wrapped onto two lines at 320 px

The two secondary buttons now keep one line each below 360 px wide.

### 7. The gallery's roster rail fell below the fold on its side

At 844 × 390 the rail sat at 403–426 px in a 390 px screen. The gallery stage
(minimum 240 px, 190 px on a short screen) now gives up height on a landscape
phone (minimum 140 px). Measured after: the screen no longer scrolls and the rail
is at 353–390.

## What was checked and found already correct

- **Overlaps:** none on any menu screen at any size, and none in the play HUD
  (PAUSE / RETRY, score, OUCH icons, timer, combo, challenge panel).
- **Horizontal page scroll:** the document width equals the window at every size
  tested. The wide elements that cross the edge are the painted decorative layers
  and the two horizontal strips (level cards, gallery scenes), which scroll.
- **Backdrops:** the gallery room uses `background-size: cover` with a fixed focal
  point; the level posters and the title backdrop fill their boxes at every size
  with no letterboxing seen.
- **Character images:** the roster model is drawn from a camera refitted on every
  viewport change; it is centred in the stage at 375 × 667, 820 × 1180 and
  844 × 390 in the screenshots.
- **Sharing:** the native share sheet is used when `navigator.canShare` accepts a
  file, with a saved image as the fallback. Verified the fallback in this browser
  with the share API removed: the gallery's SHARE produced
  `ouch-gallery-noah.jpg`. The native path could not be completed here (no OS
  share sheet in the cloud browser).
- **Audio:** every sound runs through a limiter (threshold −8 dB, ratio 12,
  2 ms attack, 220 ms release) and a soft clipper; the buses are mixed against a
  fixed reference (sfx 0.92, ambience 0.58, UI 0.6); the mix policy allows 24
  sounds at once. Not a listening test — a level check.
- **NPCs:** at the phone profile the theme park builds 1,629 physics bodies, 274
  props and 6 fairies, and the aim view draws 584 calls / 481k triangles. That is
  the established cost of this level, unchanged by this pass.

## Open

- **The urban stress harness fails 3 checks.**
  `npm run stress` → `test/stress-urban.mjs`: "sling matrix: 6/12 launches touched
  nothing", "movable objects: the body hit props but nothing moved 25 cm",
  "object burst: twelve balls landed on a prop cluster and only 1 prop moved". It
  is deterministic (the same three on two runs). This pass changed no gameplay
  code, so the failure is not from it: it is one of the street's own open items,
  not a mobile item.
- **Landscape results card:** at 844 × 390 the summary is 523 px in a 390 px card.
  It scrolls now (it used to clip), but RETRY is one scroll away.
- **The iPad gets the phone quality profile.** That is a deliberate, conservative
  choice from the earlier device plan (1024 shadow map, hard shadows, no MSAA,
  sparser crowd) and it was left alone here: raising it is a quality change that
  cannot be measured without an Apple GPU.
- **No frame rate, heat, memory or touch measurement on real hardware.** This
  environment has no GPU and no OS share sheet.

## Checks

- `npm test` — 0 (8 suites, including the fairy suite).
- `npm run audit` — 0.
- `npm run build` — 0.
- `npm run stress` — 1 (the three urban anomalies above).
