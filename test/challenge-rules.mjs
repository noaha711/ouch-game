// The rule book of the challenge collection: strikes and spares, chain
// multipliers, pinball combos, buoys, target values and stunt payouts. No
// renderer and no physics: every number here is arithmetic over events.
import assert from 'node:assert/strict';

const { createRun, TARGET_POINTS, RING_POINTS } = await import('../src/challengeRules.js');
const { challengeById } = await import('../src/challenges.js');

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (e) {
    fail += 1;
    console.error(`FAIL ${name}: ${e.message}`);
  }
}

const bowl = () => createRun(challengeById('human-bowling'));

/* ------------------------------------------------------------- bowling */

check('a strike closes the frame and pays ten', () => {
  const run = bowl();
  const end = run.throwEnd({ pins: 10, remaining: 0 });
  assert.equal(end.closed, true);
  assert.equal(end.runOver, false);
  assert.equal(end.frame, 2);
  assert.match(end.text, /STRIKE/);
  assert.equal(run.value(), 10);
  assert.equal(run.state.strikes, 1);
});

check('consecutive strikes pay more each time', () => {
  const run = bowl();
  run.throwEnd({ pins: 10 });
  run.throwEnd({ pins: 10 });
  run.throwEnd({ pins: 10 });
  const frames = run.state.frames.map((f) => f.points);
  assert.deepEqual(frames, [10, 15, 20], 'strike bonus climbs');
  assert.equal(run.value(), 45);
  assert.equal(run.state.strikes, 3);
  assert.equal(run.state.finished, true, 'three frames ends the run');
});

check('two balls make a spare, and a spare breaks the strike streak', () => {
  const run = bowl();
  const first = run.throwEnd({ pins: 6 });
  assert.equal(first.closed, false, 'frame stays open with pins up');
  assert.equal(first.nextFrame, false);
  const second = run.throwEnd({ pins: 4 });
  assert.equal(second.closed, true);
  assert.match(second.text, /SPARE/);
  assert.equal(run.value(), 13);
  assert.equal(run.state.spares, 1);
  assert.equal(run.state.strikeStreak, 0);
});

check('an open frame pays what it knocked', () => {
  const run = bowl();
  run.throwEnd({ pins: 6 });
  const end = run.throwEnd({ pins: 2, remaining: 2 });
  assert.equal(end.closed, true);
  assert.equal(run.value(), 8);
  assert.equal(run.state.spares, 0);
});

check('the run ends after three frames, whatever they were', () => {
  const run = bowl();
  for (let f = 0; f < 3; f += 1) {
    run.throwEnd({ pins: 3 });
    run.throwEnd({ pins: 2 });
  }
  assert.equal(run.state.finished, true);
  assert.equal(run.value(), 15);
  assert.equal(run.state.frames.length, 3);
});

check('the bowling HUD says the frame and the strikes', () => {
  const run = bowl();
  run.throwEnd({ pins: 10 });
  assert.match(run.extra(), /FRAME 2\/3/);
  assert.match(run.extra(), /1 STRIKE/);
  assert.match(run.progress(), /PINS THIS BALL/);
  assert.ok(run.fill() > 0 && run.fill() <= 1);
  assert.equal(run.lines().length, 2);
  assert.match(run.lines()[0], /F1 X/);
});

/* ---------------------------------------------------------- explosions */

check('detonations pay, and a chain pays more', () => {
  const run = createRun(challengeById('explosive-frenzy'));
  const one = run.event('detonate', { chain: 1 });
  assert.equal(one.amount, undefined);
  assert.match(one.text, /BLAST/);
  const before = run.value();
  run.event('detonate', { chain: 4 });
  assert.ok(run.value() > before, 'a deeper chain pays more');
  assert.equal(run.state.bestChain, 4);
  assert.equal(run.state.detonations, 2);
});

check('wrecked scenery adds to the score', () => {
  const run = createRun(challengeById('explosive-frenzy'));
  run.event('detonate', { chain: 1 });
  const before = run.value();
  run.event('destroy');
  run.event('destroy');
  assert.equal(run.value() - before, 80);
  assert.equal(run.state.destroyed, 2);
  assert.match(run.lines()[1], /2 OBJECTS WRECKED/);
});

check('a full ring chain is worth the gold', () => {
  const run = createRun(challengeById('explosive-frenzy'));
  for (let i = 1; i <= 10; i += 1) run.event('detonate', { chain: i });
  assert.ok(run.value() >= 3600, `a full chain reaches gold (${run.value()})`);
});

/* ------------------------------------------------------------- pinball */

check('bumpers escalate and reset when the streak breaks', () => {
  const run = createRun(challengeById('human-pinball'));
  run.event('bump', { t: 10 });
  const one = run.value();
  run.event('bump', { t: 10.6 });
  assert.equal(run.value() - one, 375, 'the second bumper pays half again');
  run.event('bump', { t: 12.0 });
  assert.equal(run.state.bestMult, 2);
  const kept = run.value();
  run.event('bump', { t: 20 });
  assert.equal(run.value() - kept, 250, 'a late bump is back to the base');
  assert.equal(run.state.combo, 1);
});

check('the multiplier is capped', () => {
  const run = createRun(challengeById('human-pinball'));
  for (let i = 0; i < 12; i += 1) run.event('bump', { t: i * 0.5 });
  assert.equal(run.state.bestMult, 4);
});

check('the bonus zone pays once', () => {
  const run = createRun(challengeById('human-pinball'));
  const a = run.event('pad', { label: 'BONUS ZONE' });
  assert.equal(a.text, 'BONUS ZONE +800');
  assert.equal(run.event('pad'), null);
  assert.equal(run.value(), 800);
});

/* ---------------------------------------------------------------- water */

check('buoys pay in order and out of order', () => {
  const run = createRun(challengeById('wave-rider'));
  assert.equal(run.event('checkpoint', { index: 0 }).text, 'CHECKPOINT 1 +600');
  assert.equal(run.event('checkpoint', { index: 2 }).text, 'CHECKPOINT 3 +400', 'out of order pays less');
  assert.equal(run.event('checkpoint', { index: 2 }), null, 'a buoy only pays once');
  assert.equal(run.value(), 1000);
});

check('a full buoy run banks a time bonus at the end of the throw', () => {
  const run = createRun(challengeById('wave-rider'));
  for (let i = 0; i < 4; i += 1) run.event('checkpoint', { index: i });
  assert.equal(run.value(), 2400);
  const end = run.throwEnd({ timeLeft: 30 });
  assert.equal(end.runOver, false);
  assert.equal(run.value(), 2400 + 750);
  assert.match(run.lines()[1], /TIME BONUS/);
});

/* ----------------------------------------------------------------- hunt */

check('targets are worth what they are worth', () => {
  const run = createRun(challengeById('target-hunt'));
  run.event('target', { tag: 'plain' });
  assert.equal(run.value(), TARGET_POINTS.plain);
  run.event('target', { tag: 'hidden' });
  assert.equal(run.value(), TARGET_POINTS.plain + TARGET_POINTS.hidden);
  run.event('target', { tag: 'bonus' });
  run.event('target', { tag: 'npc' });
  assert.equal(run.state.bonusHits, 1);
  assert.equal(run.state.npcHits, 1);
  assert.equal(run.state.hits, 4);
});

check('the hunt multiplier climbs every four targets', () => {
  const run = createRun(challengeById('target-hunt'));
  for (let i = 0; i < 4; i += 1) run.event('target', { tag: 'plain' });
  const before = run.value();
  const note = run.event('target', { tag: 'plain' });
  assert.match(note.text, /×1\.5/);
  assert.equal(run.value() - before, 150);
});

/* ------------------------------------------------------------------ air */

check('rings pay in the order they are laid out', () => {
  const run = createRun(challengeById('airborne-assault'));
  assert.equal(run.event('ring', { index: 0 }).text, `RING 1 +${RING_POINTS[0]}`);
  assert.equal(run.event('ring', { index: 1 }).text, `RING 2 +${RING_POINTS[1]}`);
  assert.equal(run.event('ring', { index: 2 }).text, `RING 3 +${RING_POINTS[2]}`);
  assert.equal(run.event('ring', { index: 2 }), null, 'a ring only pays once');
  assert.equal(run.value(), 2500);
});

check('the landing zone pays once, and bounces pay per hit', () => {
  const run = createRun(challengeById('airborne-assault'));
  assert.equal(run.event('pad').text, 'LANDING ZONE +800');
  assert.equal(run.event('pad'), null);
  run.event('bounce');
  run.event('bounce');
  assert.equal(run.value(), 800 + 500);
  for (let i = 0; i < 20; i += 1) run.event('bounce');
  assert.equal(run.state.bounces, 8, 'bounces are capped');
});

// Airborne Assault carries its own distance strip: 30 m free, then 7 a metre.
// That is the configured economy (the same way Ferris Launch sets 40 m / 5),
// so the test checks the configured values instead of the generic fallback.
check('airborne assault pays distance on its configured strip', () => {
  const def = challengeById('airborne-assault');
  assert.equal(def.distanceFree, 30);
  assert.equal(def.distancePerMetre, 7);
  const run = createRun(def);
  run.event('distance', { m: 60 });
  run.event('distance', { m: 40 });
  assert.equal(run.state.distance, 60, 'the furthest flight counts');
  run.throwEnd();
  assert.equal(run.value(), (60 - def.distanceFree) * def.distancePerMetre);
  assert.equal(run.value(), 210);
});

check('a flight inside the free distance pays nothing extra', () => {
  const run = createRun(challengeById('airborne-assault'));
  run.event('distance', { m: 30 });
  run.throwEnd();
  assert.equal(run.value(), 0);
});

check('ferris launch pays distance on its own configured strip', () => {
  const run = createRun(challengeById('ferris-launch'));
  run.event('distance', { m: 70 });
  run.throwEnd();
  assert.equal(run.value(), (70 - 40) * 5);
});

check('a mode with no distance strip falls back to 35 m free and 6 a metre', () => {
  const fallback = createRun({ mode: 'air' });
  fallback.event('distance', { m: 60 });
  fallback.event('distance', { m: 40 });
  assert.equal(fallback.state.distance, 60);
  fallback.throwEnd();
  assert.equal(fallback.value(), (60 - 35) * 6);
  assert.equal(fallback.value(), 150);
  // a partial override keeps the configured half and falls back on the other
  const partial = createRun({ mode: 'air', distanceFree: 45 });
  partial.event('distance', { m: 60 });
  partial.throwEnd();
  assert.equal(partial.value(), (60 - 45) * 6);
});

check('a gold stunt run adds up', () => {
  const run = createRun(challengeById('airborne-assault'));
  run.event('ring', { index: 0 });
  run.event('ring', { index: 1 });
  run.event('ring', { index: 2 });
  run.event('pad');
  run.event('distance', { m: 70 });
  run.event('bounce');
  run.throwEnd();
  assert.ok(run.value() >= 3400, `rings, pad, distance and a bounce pay (${run.value()})`);
});

/* ---------------------------------------------------------------- shape */

check('every rule-driven game reports a score, a bar and a story', () => {
  for (const id of ['human-bowling', 'explosive-frenzy', 'human-pinball', 'wave-rider', 'target-hunt', 'airborne-assault']) {
    const def = challengeById(id);
    const run = createRun(def);
    assert.ok(Number.isFinite(run.value()) && run.value() === 0, `${id} starts at zero`);
    assert.ok(run.progress().length > 0, `${id} progress text`);
    assert.ok(run.extra().length > 0, `${id} extra line`);
    assert.ok(run.fill() >= 0 && run.fill() <= 1, `${id} fill`);
    assert.ok(Array.isArray(run.lines()) && run.lines().length >= 1, `${id} result lines`);
    assert.equal(run.def, def);
  }
});

console.log(`\nchallenge-rules: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
