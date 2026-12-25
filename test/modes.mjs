// The mode contract: what a mini-game has to provide, and the proof that a new
// one can be added with a file and a def rather than an edit to the runtime.
//
// The demo mode at the bottom is deliberately written the way a contributor
// would: no imports from main.js, no knowledge of the street, just the standard
// surface. It registers, runs through createRun and produces HUD text and a
// result card exactly like the six shipped games.
import assert from 'node:assert/strict';

const { createRun, launchWord, modeDetail, listModes, registerMode } = await import('../src/challengeRules.js');
const { markerHit, markerEvent, checkMarkers, checkZone } = await import('../src/modes/markers.js');
const { zoneSpec, challengeById, CHALLENGES } = await import('../src/challenges.js');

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

const SIX = ['pin', 'blast', 'bumper', 'wave', 'hunt', 'air'];
const HOOKS = ['frame', 'bump', 'explode', 'destroy', 'npc', 'bounce', 'waterEntry', 'afterThrow', 'countsPins'];

/* --------------------------------------------------------------- registry */

check('the six shipped games are registered, once each', () => {
  const ids = listModes().map((m) => m.id);
  assert.deepEqual(ids.slice(0, 6), SIX);
  assert.equal(new Set(ids).size, ids.length);
});

check('every mode carries the full surface the runtime calls', () => {
  for (const mode of listModes()) {
    for (const key of ['id', 'label', 'event', 'throwEnd', 'progress', 'extra', 'lines']) {
      assert.ok(mode[key], `${mode.id} has ${key}`);
    }
    assert.equal(typeof mode.state, 'function', `${mode.id} state is a factory`);
    assert.equal(typeof mode.event, 'function', `${mode.id} event is a function`);
  }
});

check('a mode only uses world hooks the runtime knows', () => {
  for (const mode of listModes()) {
    for (const key of Object.keys(mode.world || {})) {
      assert.ok(HOOKS.includes(key), `${mode.id} uses unknown hook ${key}`);
    }
  }
});

check('launch words come from the mode, not a branch in the HUD', () => {
  assert.equal(launchWord('pin'), 'BALLS');
  assert.equal(launchWord('pin', false), 'BALL');
  assert.equal(launchWord('blast'), 'THROWS');
  assert.equal(launchWord('nonsense'), 'THROWS');
  assert.equal(modeDetail(challengeById('human-bowling')), '3 FRAMES');
});

check('every def with a mode resolves to a registered game', () => {
  for (const def of CHALLENGES) {
    if (!def.mode) continue;
    const run = createRun(def);
    assert.ok(SIX.includes(run.mode), `${def.id} resolves ${run.mode}`);
    assert.equal(run.value(), 0);
    assert.ok(run.progress().length > 0);
    assert.ok(run.extra().length > 0);
    assert.ok(run.lines().length >= 1);
  }
});

check('a def without a mode still gives an inert run', () => {
  const run = createRun(challengeById('cannonball'));
  assert.equal(run.mode, null);
  assert.equal(run.value(), 0);
  assert.equal(run.extra(), '');
  assert.deepEqual(run.lines(), []);
});

/* --------------------------------------------------------------- guards */

check('an incomplete descriptor is refused at boot', () => {
  assert.throws(() => registerMode({ id: 'half-a-game', label: 'HALF', state: () => ({}) }), /missing/);
  assert.throws(() => registerMode({ id: 'bad id', label: 'X', state() {}, event() {}, throwEnd() {}, progress() {}, extra() {}, lines() {} }), /lower-case/);
});

check('registering the same id twice is refused', () => {
  assert.throws(() => registerMode({ ...listModes()[0] }), /already registered/);
});

/* -------------------------------------------------------------- markers */

check('markers map to the right rule event', () => {
  assert.equal(markerEvent('ring'), 'ring');
  assert.equal(markerEvent('buoy'), 'checkpoint');
  assert.equal(markerEvent('pad'), 'pad');
});

check('a buoy only counts at the surface', () => {
  const m = { kind: 'buoy', x: 10, z: 0, r: 1.7 };
  assert.equal(markerHit('buoy', { x: 10, y: 0.4, z: 0 }, m), true);
  assert.equal(markerHit('buoy', { x: 10, y: 9, z: 0 }, m), false, 'a body flying over it is not a checkpoint');
});

check('the marker sweep pays once per marker and floats the note', () => {
  const def = challengeById('wave-rider');
  const rules = createRun(def);
  const c = { markers: def.markers.map((m) => ({ ...m, hit: false })) };
  const floated = [];
  const helpers = { floater: (t) => floated.push(t), refresh() {} };
  checkMarkers(c, { x: 22, y: 0.3, z: -8 }, rules, helpers);
  assert.equal(rules.state.checkpoints.length, 1);
  assert.equal(rules.state.score, 600);
  assert.equal(floated.length, 1);
  checkMarkers(c, { x: 22, y: 0.3, z: -8 }, rules, helpers);
  assert.equal(rules.state.checkpoints.length, 1, 'standing on the buoy does not pay twice');
});

check('the bonus zone is data and pays once', () => {
  const def = challengeById('human-pinball');
  assert.deepEqual(zoneSpec(def), def.zone);
  assert.equal(zoneSpec(challengeById('human-bowling')), null);
  const rules = createRun(def);
  const c = { zone: def.zone, zoneHit: false };
  const helpers = { floater() {}, refresh() {} };
  checkZone(c, { x: 30, y: 0.2, z: -8.4 }, rules, helpers);
  assert.equal(rules.state.score, 800);
  assert.equal(rules.state.padHit, true);
  checkZone(c, { x: 30, y: 0.2, z: -8.4 }, rules, helpers);
  assert.equal(rules.state.score, 800);
});

/* ------------------------------------------------------------ new mode */

check('a brand-new mode plugs in without touching the runtime', () => {
  const demo = registerMode({
    id: 'demo-lob',
    label: 'LOBS',
    catalog: { one: 'LOB', many: 'LOBS', detail: 'DEMO' },
    state: () => ({ lands: 0, best: 0 }),
    event(ctx, kind, data) {
      if (kind !== 'land') return null;
      ctx.st.lands += 1;
      ctx.st.best = Math.max(ctx.st.best, data.m || 0);
      ctx.add(Math.round(data.m || 0) * 2);
      return ctx.note(`LANDED +${Math.round((data.m || 0) * 2)}`);
    },
    throwEnd: (ctx) => ({ pins: 0, closed: true, runOver: ctx.st.lands >= 2, frame: 1, text: '', nextFrame: false }),
    progress: (ctx) => `${Math.round(ctx.st.score)} PTS`,
    extra: (ctx) => `${ctx.st.lands} LANDS · BEST ${Math.round(ctx.st.best)} m`,
    lines: (ctx) => [`${ctx.st.lands} LANDS`, `FURTHEST ${Math.round(ctx.st.best)} m`],
  });
  assert.equal(demo.id, 'demo-lob');
  assert.equal(launchWord('demo-lob', false), 'LOB');

  // and it runs through the same createRun the six shipped games use
  const run = createRun({ id: 'demo-game', mode: 'demo-lob', launches: 2, medals: { bronze: 40 } });
  const note = run.event('land', { m: 30 });
  assert.match(note.text, /LANDED \+60/);
  assert.equal(run.value(), 60);
  assert.equal(run.extra(), '1 LANDS · BEST 30 m');
  assert.ok(run.fill() > 0);
  assert.match(run.lines()[0], /1 LANDS/);
  const first = run.throwEnd();
  assert.equal(first.runOver, false, 'one land is not the run');
  run.event('land', { m: 10 });
  const second = run.throwEnd();
  assert.equal(second.runOver, true, 'two lands ends it');
  assert.equal(run.value(), 80);
});

check('shared payouts reach every mode, including a new one', () => {
  for (const id of ['human-bowling', 'target-hunt', 'explosive-frenzy', 'human-pinball', 'wave-rider', 'airborne-assault']) {
    const run = createRun(challengeById(id));
    const before = run.value();
    run.event('destroy');
    assert.equal(run.value() - before, 40, `${id} pays for wreckage`);
    const pad = run.event('pad');
    if (pad) assert.match(pad.text, /\+800$/);
  }
});

console.log(`\nmodes: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
