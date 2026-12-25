# Daily Launch — what the 24-hour clock can and cannot guarantee

The Daily Launch is one free shot every 24 hours. This note says exactly how
that is enforced, and where the limit is, so nobody mistakes it for something it
is not.

## There is no server

This game is a static client: it has no backend, no accounts and no network
writes. Every stored thing — the wallet, the roster, the daily window — lives in
the browser's `localStorage` under the game's origin. So there is no
authoritative timestamp to ask for, and there is nothing here that can be made
cheat-proof against a player who opens devtools. What follows is the safest
arrangement a local-only game can have, described honestly.

## What is enforced, and how

**One window, spent by the shot.** `ouch.launch.v1` holds
`{ lastAt, nextAt, window, v }`.

- Walking into the venue does not spend the day. The 24 hours start at the
  release (`dailyLaunch.consume()` inside `fire()`), so a player who lines a pull
  up and backs out has lost nothing.
- `nextAt = lastAt + 24h` is stored as an absolute timestamp, not as a counter.
  There is no "attempts owed" field anywhere: unclaimed attempts cannot pile up,
  because there is only ever one open window.
- Opening the venue while `nextAt` is in the future stows the sling and shows the
  countdown; it does not offer a second shot.

**Paid at most once.** The payout does not depend on the window alone. Every
grant goes through the wallet's permanent claim ledger (`ouch.wallet.v1`) under
the id `daily-launch:<window>`. `wallet.grant()` refuses an id it has already
paid, so a replayed page, a second tab, or a reload mid-animation cannot pay the
same launch twice. The window id is also locked inside the run
(`dailyRun.locked`, the first wheel contact), so bouncing between sectors cannot
re-score.

**A clock wound backwards does not reopen a spent window.** Readiness is checked
against the stored `lastAt` as well as the stored `nextAt`: if the device clock
reads earlier than the launch that was already taken (by more than five seconds
of jitter), the window stays closed until the clock catches up
(`CLOCK_SLACK` in `src/dailyLaunch.js`, covered by `test/daily-launch.mjs`).

**Persisted and restored.** The window is re-read on every load, so closing the
browser, restarting the machine or clearing the tab does not hand out a new shot.

## The limit

**A clock wound forwards cannot be stopped.** Setting the device clock a day
ahead will satisfy `nextAt` and open the window. Nothing in a local-only game can
tell that apart from a real day passing. What the absolute `nextAt` does buy is
that each jump buys exactly one shot and then moves `nextAt` a further 24 hours
into the fake future — so there is no rapid farming loop, only the same one shot
per (believed) day.

If this ever needs to be cheat-proof, the fix is server-side and not a local
patch: an authoritative clock plus per-account attempt records. That needs
accounts, a backend and a decision about what identity means for the player —
none of which this game has today.
