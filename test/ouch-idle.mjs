// The inactivity rule: ten seconds without a lunge, hit or score starts the
// six-second countdown, then the results open. An empty Ouch meter no longer
// ends the run by itself: it starts the same ten-second inactivity period.
// Any lunge, hit or score cancels the countdown and restarts the ten seconds.
//
// Part one pins the clock itself. Part two runs the same lines the turn loop runs
// (idleTimer plus the grace window, copied from updateTurn in main.js) so the
// scenarios are checked as a system rather than as arithmetic.

import { CONFIG } from '../src/config.js';
import { idleTimer } from '../src/ouch.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const step = 1 / 60;
const cfg = CONFIG.ouch;

// ---- the rule is ten seconds, then six seconds of countdown ---------------------
ok(cfg.idleSeconds === 10, `the inactivity period is exactly 10 seconds (got ${cfg.idleSeconds})`);
ok(CONFIG.turn.outOfOuchGrace === 6, 'the countdown is exactly six seconds');

let clock = { ouch: 4, supported: true, time: 0, out: false };
for (let i = 0; i < 599; i += 1) clock = idleTimer(clock, step);
ok(clock.out === false, '59.98 s of frames never expires the clock');
clock = idleTimer(clock, step);
ok(clock.out === true, 'the ten-second frame expires it, to the frame');

clock = { ouch: 4, supported: false, time: 0, out: false };
for (let i = 0; i < 1200; i += 1) clock = idleTimer(clock, step);
ok(clock.time === 0 && clock.out === false, 'airborne time with Ouch in hand is not inactivity');

clock = { ouch: 0, supported: false, time: 0, out: false };
for (let i = 0; i < 599; i += 1) clock = idleTimer(clock, step);
ok(clock.out === false, 'an empty meter still waits the full ten seconds');
clock = idleTimer(clock, step);
ok(clock.out === true, 'an empty meter expires the ten-second clock to the frame');

clock = idleTimer({ ouch: 4, supported: true, time: 9, out: true }, step);
ok(clock.out === true, 'the expiry latches: it does not toggle frame to frame');
clock = idleTimer({ ouch: 4, supported: true, time: 10, out: true }, 2);
ok(clock.time === 10, 'the clock stops at ten rather than running away');

ok(idleTimer({ ouch: 4, supported: true, time: 4, out: false }, 0).time === 4, 'a zero-length frame changes nothing');
ok(idleTimer({ ouch: 4, supported: true, time: 4, out: false }, NaN).time === 4, 'a broken frame time changes nothing');

// ---- the turn loop, line for line from updateTurn -------------------------------
function makeGame() {
  return { ouch: CONFIG.ouch.start, grace: null, idleTime: 0, idleOut: false, ended: null };
}

/** updateTurn: the clock, then the countdown. */
function advance(g, supported = true) {
  if (g.ended) return;
  const idle = idleTimer({ ouch: g.ouch, supported, time: g.idleTime, out: g.idleOut }, step);
  g.idleTime = idle.time;
  g.idleOut = idle.out;
  if (g.idleOut) {
    if (g.grace === null) g.grace = CONFIG.turn.outOfOuchGrace;
    g.grace -= step;
    if (g.grace <= 0) {
      g.grace = null;
      g.ended = 'ouch';
    }
  } else {
    g.grace = null;
  }
}

/** Any lunge, hit or score: cancel the countdown and restart the ten seconds. */
function activity(g) {
  if (g.ended) return false;
  g.idleTime = 0;
  g.idleOut = false;
  g.grace = null;
  return true;
}

/** the swipe handler: one lunge, and the clock starts over. */
function lunge(g) {
  if (g.ouch <= 0 || g.ended) return false;
  g.ouch -= 1;
  return activity(g);
}

const run = (g, seconds, supported = true) => {
  for (let i = 0; i < Math.round(seconds / step); i += 1) advance(g, supported);
};

// Test A: available and unused for ten seconds -> the countdown runs, then results
{
  const g = makeGame();
  run(g, 10 - 3 * step);
  ok(g.idleOut === false && g.grace === null, 'A: nothing starts before ten seconds');
  run(g, 3 * step);
  ok(g.idleOut === true, 'A: ten seconds of standing still starts the countdown');
  ok(g.grace !== null && g.grace > CONFIG.turn.outOfOuchGrace - 0.1,
    `A: the six-second countdown is running (grace ${g.grace?.toFixed(2)}s)`);
  ok(g.ouch === CONFIG.ouch.start, 'A: the meter is untouched - the player still had Ouch');
  run(g, CONFIG.turn.outOfOuchGrace - 2 * step);
  ok(g.grace !== null && g.grace > 0, 'A: the countdown lasts its full length');
  ok(g.ended === null, 'A: and the turn is still live inside it');
  run(g, 3 * step);
  ok(g.ended === 'ouch', 'A: the countdown runs out and opens the results');
}

// Test B: lunge resumes before ten seconds -> the countdown never starts
{
  const g = makeGame();
  run(g, 9);
  ok(lunge(g), 'B: a lunge is accepted at nine seconds');
  ok(g.ouch === 3 && g.idleTime === 0 && g.grace === null, 'B: it spends Ouch and starts the clock over');
  run(g, 9);
  ok(g.idleOut === false && g.grace === null && g.ended === null, 'B: nine more seconds still no countdown');
  lunge(g);
  run(g, 9);
  ok(g.idleOut === false && g.ended === null, 'B: repeated early lunges never trip it');
}

// Test C: a lunge after the countdown started hands the turn back
{
  const g = makeGame();
  run(g, 10);
  ok(g.idleOut === true && g.grace !== null, 'C: the countdown is running');
  run(g, 2);
  const left = g.grace;
  ok(lunge(g), 'C: the player can still lunge while the countdown runs');
  ok(g.idleOut === false && g.grace === null, 'C: the countdown is dropped, not paused');
  ok(g.ouch === 3, 'C: normal movement works and the lunge is paid for as usual');
  run(g, 9.9);
  ok(g.ended === null && g.grace === null, 'C: play carries on normally after the reset');
  ok(left < CONFIG.turn.outOfOuchGrace, 'C: the cancelled countdown really had been counting down');
}

// Test D: alternating in and out of activity, over and over
{
  const g = makeGame();
  const seen = [];
  for (let round = 0; round < 6; round += 1) {
    g.ouch = CONFIG.ouch.max;
    run(g, 9.5);
    ok(g.idleOut === false, `D: round ${round} does not trip at 9.5 s`);
    lunge(g);
    ok(g.grace === null && g.idleOut === false, `D: round ${round} resets cleanly`);
    run(g, 5);
    lunge(g);
    run(g, 10);
    ok(g.idleOut === true, `D: round ${round} does trip after a full ten seconds`);
    seen.push(g.grace);
    lunge(g);
    ok(g.grace === null && g.idleOut === false, `D: round ${round} takes the turn back`);
  }
  ok(g.ended === null, 'D: six full rounds of alternation never end the turn by accident');
  ok(seen.every((v) => v !== null && v > CONFIG.turn.outOfOuchGrace - 0.1),
    'D: every countdown starts from the full six seconds, never from a stale one');

  const last = makeGame();
  run(last, 10);
  run(last, CONFIG.turn.outOfOuchGrace + 2 * step);
  ok(last.ended === 'ouch', 'D: the rule still ends the turn once, six seconds after ten idle');
}

// ---- spending the last Ouch starts the ten-second clock, not the results --------
{
  const g = makeGame();
  g.ouch = 1;
  lunge(g);
  ok(g.ouch === 0 && g.grace === null && g.idleTime === 0, 'spending the last Ouch starts no countdown');
  run(g, 9.9);
  ok(g.grace === null && g.ended === null, 'an empty meter waits ten seconds before any countdown');
  run(g, 0.2);
  ok(g.idleOut === true && g.grace !== null && g.grace > CONFIG.turn.outOfOuchGrace - 0.3,
    'after ten seconds the six-second countdown starts');
  ok(g.ended === null, 'the run is still live during the countdown');
  run(g, CONFIG.turn.outOfOuchGrace + 2 * step);
  ok(g.ended === 'ouch', 'the results open only after ten seconds idle plus six seconds countdown');
}

// ---- a hit or score during the countdown cancels it and restores play -----------
{
  const g = makeGame();
  g.ouch = 0;
  run(g, 10);
  ok(g.idleOut === true && g.grace !== null, 'a hit test: the countdown is running');
  run(g, 2);
  ok(g.grace < CONFIG.turn.outOfOuchGrace, 'a hit test: the countdown had started falling');
  g.ouch = 2; // a car or prop hands Ouch back
  ok(activity(g), 'a hit during the countdown is activity');
  ok(g.grace === null && g.idleOut === false && g.idleTime === 0, 'the countdown cancels and the ten-second clock resets');
  run(g, 9.9);
  ok(g.grace === null && g.ended === null, 'play carries on for another full ten seconds');
  run(g, 0.2);
  ok(g.idleOut === true, 'and the countdown only returns after the new ten seconds');
}

// ---- a body in the air with Ouch in hand never pays for the wait ----------------
{
  const g = makeGame();
  run(g, 30, false);
  ok(g.idleOut === false && g.grace === null && g.ended === null,
    'a thirty-second flight is the mechanic working, not idling');
  run(g, 9.9);
  ok(g.idleOut === false, 'the clock only starts once the body is back on a surface');
  run(g, 0.2);
  ok(g.idleOut === true, 'and then it counts its ten seconds from there');
}

console.log(
  `ouch idle: ${cfg.idleSeconds}s without activity starts the ` +
  `${CONFIG.turn.outOfOuchGrace}s countdown; a lunge, hit or score resets it`
);

if (failures) {
  console.log(`FAILED: ${failures} ouch idle check(s)`);
  process.exit(1);
}
console.log('OK: empty Ouch waits ten seconds, then six seconds of countdown, and activity cancels it');
