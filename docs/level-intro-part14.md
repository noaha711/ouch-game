# Part 14 — The level introduction

## What it says

**LAUNCH YOUR CHARACTER, CAUSE MAYHEM!** — in capitals, on five words, for
exactly three seconds, every time a level loads.

Players who had tested the game did not always know what to do with it. This is
the answer to that: the one line that says what the sling is for, arriving with
the level rather than buried in a menu.

## When it shows

| Moment | The card |
| --- | --- |
| A level opens from a link or a level switch (`?play=1`) | shows |
| PLAY on the level select | shows |
| Urban Jungle, Splash World (water park), Theme Park, the daily arena | shows |
| The pause menu, resuming, a retry of the turn, a new launch on the same level | never |

The only caller is `startPlaying()` in `src/main.js`, which runs when the player
takes control of a level for the first time in that page load. A pause, a resume
and a relaunch of the turn go somewhere else, so the card cannot come back. The
card itself also refuses a second show for the same level, as a second guard.

## The three seconds

One timeline, on one element:

| Time | What happens |
| --- | --- |
| 0.00 – 0.11 s | the impact flash starts; the streak starts to cut across |
| 0.09 – 0.53 s | the letters slam in from 1.7× and a 6 px blur, overshoot and settle |
| 0.18 – 1.10 s | the neon comes on letter by letter, stutters twice, then holds |
| 0.25 – 1.20 s | eighteen pieces of debris are thrown out of the impact and fade |
| 2.44 – 3.00 s | the whole card lifts, blurs and fades, and the streak wipes away |
| 3.00 s | the exit animation ends and the card removes itself |

The removal is triggered by the end of the card's own exit animation, not by a
timer that a busy frame can delay, with a timer 400 ms later as a backstop. The
card is opaque until 2.44 s and gone at 3.00 s: measured in the live game, it was
still fully opaque at 2.1 s, down to 0.38 at 2.97 s, and out of the page by
3.4 s.

## Where it sits

Top third of the screen, centred, `pointer-events: none`, and above the HUD but
below every menu. The sling, the aim, the score and the buttons are all clear of
it: the card never takes a touch, so a player who pulls back at once still hits
the sling. On a phone on its side (`max-height: 460px`) the type drops and the
card moves up, so it cannot reach the harness.

On `prefers-reduced-motion` the flash, the streak and the debris are dropped and
the card simply fades, still for three seconds.

## The sound

`introSting()` in `src/audio.js`, and it follows the picture:

* air pulled in for 240 ms, then cut;
* a sub drop from 124 Hz to 33 Hz plus a metal crack when the letters hit;
* three short zaps as the neon catches, settling to a low hum;
* a sweep out at 2.35 s as the card leaves.

It ducks the park by 18 per cent for 420 ms so the reminder is heard in front of
the crowd, and it is generated — no samples, nothing to license.

## Checks

`test/intro.mjs` (part of `npm test`) proves the wording to the letter, that the
card is set for 3000 ms, one per level load, that the same level cannot show it
twice, that a new level can, that the exit animation removes it, that a failing
sound does not break it, and that a page without a body is skipped rather than
thrown. `files/intro-preview.html` freezes three frames of the real animation for
a look at the entrance, the hold and the exit.

The full suite and the build pass. In the live game the card appeared once when
the theme park loaded, stayed opaque for 2.4 s, faded out by 3.0 s, and did not
return after a pause and a resume.

## One thing that had to be fixed on the way

The card was first mounted on the page body. It measured correct, kept its
opacity at 1, and did not paint: on this game the WebGL canvas is a composited
layer, and a fixed element beside it at the top level of the page can end up
under it. `elementFromPoint` said `scene`, the canvas, was on top. The card is now
mounted inside the app's own container (`#app`), after the canvas and after the
HUD, where the order is not in doubt. `createLevelIntro({ mount })` takes the
container, and it falls back to the body when there is none.
