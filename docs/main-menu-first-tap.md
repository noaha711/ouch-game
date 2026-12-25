# Main Menu First Tap — Why Buttons Needed Two Taps, and How It Was Fixed

Date: 24 December 2026
File changed: `src/menu.js`. Regression test: `test/menu-first-tap.mjs`.
Full audit report: `docs/final-audit-phase20.md`.

## What the player saw

On a phone, the first tap on a main menu button often did nothing. The player
tapped again, usually more carefully, and it worked. After a dialog closed, a
very quick next tap could also do nothing. The buttons were not broken. The
menu was throwing the click away.

## Cause 1 — the 12 px travel limit (main cause)

The menu has a guard that stops a drag from firing a button. On touch, the
browser sends a press, a release, and then a click. The click lands on the
nearest common ancestor of the press and release point. The click also carries
the release coordinates.

The old code saved only the press point, then rejected the click if the release
point was more than 12 px away:

```js
let tapOrigin = null;
root.addEventListener('pointerdown', (e) => {
  tapOrigin = { x: e.clientX, y: e.clientY };
}, true);
root.addEventListener('pointerup', () => {
  // the click event follows this, so clear on the next tick
  setTimeout(() => { tapOrigin = null; }, 0);
}, true);
root.addEventListener('pointercancel', () => { tapOrigin = null; }, true);

// in the click handler
if (tapOrigin) {
  const moved = Math.hypot(e.clientX - tapOrigin.x, e.clientY - tapOrigin.y);
  tapOrigin = null;
  if (moved > 12) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
}
```

Why this dropped real taps:

- A finger almost never lifts on the exact pixel where it landed. A thumb roll
  of 12 px is about 3 mm on a phone. Title buttons are large, so this is easy.
- `moved` measured finger-down to finger-up distance, not whether the tap
  stayed on the same button.
- When `moved > 12`, the guard treated the tap as a swipe and cancelled the
  click. The button never received it.
- The second attempt usually had a steadier finger and stayed inside 12 px.
  That is why the menu seemed to need two taps.

The timer added a second weakness. `pointerup` cleared the press record on the
next tick. The click arrives after `pointerup`. If the timer ran first, the
record was gone and the guard did nothing. If the click ran first and the
finger had rolled, the tap was rejected. The same press could pass or fail
based on event timing.

## Cause 2 — the fixed 220 ms guard after a dialog closed

`closeModalLock()` set `modalGuardUntil = performance.now() + 220`. Two click
listeners rejected every click while `performance.now() < modalGuardUntil`.
That guard stops the click that closes a dialog from landing on the screen
under it. But it also blocked a fresh tap made within 220 ms of the close.

## How it was fixed

All changes are in `src/menu.js`.

1. **Keep the press until its click arrives.** `pointerdown` records the
   pressed element, the time and the coordinates. `pointerup` no longer clears
   it. `pointercancel` clears it. A new press replaces it.
2. **Check the control, not the distance.** A real pointer click
   (`e.detail > 0`) less than 1,500 ms after the press is swallowed only when
   the pressed element and the clicked element are not the same element and
   neither contains the other. A finger roll inside one control is accepted.
3. **Remove the 12 px rule.** `Math.hypot` and `moved > 12` are gone.
4. **Ignore secondary mouse buttons.** `pointerType === 'mouse' && e.button
   !== 0` does not start a record.
5. **Tie the dialog guard to the press.** `modalGuardLeft()` returns time left
   in `MODAL_GUARD_SPAN` (600 ms) only while the latest press is still the
   press that closed the dialog. A fresh press gets 0. Only a real click-through
   (`e.detail > 0`) from the closing press is blocked.
6. **Simplify the click listeners.** One capture guard handles the open dialog
   and click-through. One main handler handles the tap record and then the
   button actions.

The fading studio card already had `#boot-splash.leaving { pointer-events:
none; }` and was already removed after 320 ms. Title buttons already had
`type="button"` and real `data-go` screens. The regression test now locks those
in.

## Proof

- 14 main menu buttons × 20 real taps = 280/280 first-time activations, 0 page
  errors (`docs/stress-regression-phase19.md`).
- A press with a 24 px synthetic roll inside the play card opened Characters on
  the first tap.
- After reload, the first tap opened Characters.
- 20 fast taps on the play card kept one screen open, changed no flyer and made
  no purchase. The next fresh tap opened Store and Gallery.
- `test/menu-first-tap.mjs`: 45 checks pass. Unit group: 73/73 pass.
- No physical touch screen was used. Real finger roll and palm rejection still
  need a device test.
