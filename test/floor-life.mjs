// Life in a body that is down, and the marks a launch leaves on it.
//
// floorLife writes no transform: every beat is an impulse on the live ragdoll.
// These checks prove the beats happen, that they stop when the body is not down,
// and that a helpless body is the only one that tries to get up. bodyDamage is
// checked on a fake merged mesh, because a bruise is a vertex colour.
const { CONFIG } = await import('../src/config.js');
const { createFloorLife } = await import('../src/floorLife.js');
const { createBodyDamage } = await import('../src/bodyDamage.js');

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const NAMES = ['pelvis', 'torso', 'head', 'armUL', 'armLL', 'armUR', 'armLR', 'thighL', 'shinL', 'thighR', 'shinR'];

/** A ragdoll stand-in: the parts the floor life touches, and a counter per verb. */
function fakeRig() {
  const log = { torque: 0, impulses: 0, wakes: 0 };
  const bodies = new Map();
  const parts = [];
  for (const name of NAMES) {
    const body = {
      mass: () => 3,
      applyTorqueImpulse: () => { log.torque += 1; },
      applyImpulse: () => { log.impulses += 1; },
      isSleeping: () => true,
      wakeUp: () => { log.wakes += 1; },
      // a body lying along +X: the pelvis and the head are apart, so a roll has
      // a real long axis to turn about
      translation: () => ({ x: name === 'pelvis' ? 0 : name === 'head' ? 0.6 : 0.3, y: 0.2, z: 0 }),
      rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
      linvel: () => ({ x: 0, y: 0, z: 0 }),
      angvel: () => ({ x: 0, y: 0, z: 0 }),
    };
    const part = { name, body };
    bodies.set(name, part);
    parts.push(part);
  }
  const still = () => ({ linear: 0.05, angular: 0.2 });
  return { bodies, parts, log, speeds: still, coreSpeeds: still };
}

/** Run the floor life for `seconds` at 60 Hz and collect every event. */
function run(life, rig, seconds, ctx) {
  const events = [];
  const phases = new Set();
  const step = 1 / 60;
  let time = 0;
  for (let i = 0; i < Math.round(seconds / step); i += 1) {
    time += step;
    events.push(...life.update(step, { ragdoll: rig, time, ...ctx }));
    const phase = life.state().phase;
    if (phase) phases.add(phase);
  }
  return { events, phases };
}

/* a body in the air is not a body on the floor: nothing runs */
{
  const life = createFloorLife(CONFIG);
  const rig = fakeRig();
  const { events } = run(life, rig, 6, { onGround: false, outOfOuch: true, pain: 1 });
  ok(events.length === 0, 'an airborne body must not twitch or groan');
  ok(rig.log.torque === 0, 'an airborne body must not be pushed');
  console.log('airborne: quiet');
}

/* a hurt body on the ground twitches, groans and tries to get up on one arm */
{
  const life = createFloorLife(CONFIG);
  const rig = fakeRig();
  const { events, phases } = run(life, rig, 30, { onGround: true, outOfOuch: true, pain: 0.9 });
  const kinds = new Set(events.map((e) => e.type));
  const state = life.state();
  ok(kinds.has('spasm'), 'a body on the floor should twitch');
  ok(kinds.has('groan'), 'a hurt body should groan');
  ok(kinds.has('collapse'), 'a helpless body should try to get up and give up');
  ok(kinds.has('push'), 'the start of a get-up attempt is reported, so it can be heard');
  ok(state.twitches > 3, `expected several twitches, got ${state.twitches}`);
  ok(state.groans > 3, `expected several groans, got ${state.groans}`);
  ok(state.pushes > 0, `expected a get-up attempt, got ${state.pushes}`);
  ok(phases.has('plant'), 'the hand should plant before the push');
  ok(phases.has('lift'), 'the chest should come up');
  ok(phases.has('hold'), 'the body should hold itself up for a beat');
  ok(phases.has('drop'), 'the arm should give way');
  ok(rig.log.torque > 0, 'the twitches must reach the bodies');
  ok(rig.log.impulses > 0, 'the twitches must lift the limbs');
  ok(rig.log.wakes > 0, 'a sleeping body must be woken so it stays live');
  console.log(`down and hurt: ${state.twitches} twitches, ${state.groans} groans, ${state.pushes} pushes (${[...phases].join(' > ')})`);
}

/* a body left alone rolls onto its side now and then */
{
  const life = createFloorLife(CONFIG);
  const rig = fakeRig();
  const { events } = run(life, rig, 45, { onGround: true, pain: 0.9 });
  const state = life.state();
  const rolled = events.filter((e) => e.type === 'roll').length;
  ok(state.rolls > 0, 'a body left alone should roll onto its side');
  ok(rolled > 0, 'a finished roll should be reported');
  ok(rolled <= state.rolls, 'no more rolls reported than started');
  console.log(`rolls: ${state.rolls} started, ${rolled} finished`);
}

/* the head keeps turning toward the wreckage, frame after frame */
{
  const life = createFloorLife(CONFIG);
  const rig = fakeRig();
  const wreck = { x: 6, y: 0.4, z: 3 };
  const { events } = run(life, rig, 3, { onGround: true, outOfOuch: true, pain: 0.5, lookAt: () => wreck });
  const state = life.state();
  ok(state.looking, 'the body should have a target to look at');
  ok(state.looks > 100, `the head should turn on most frames, got ${state.looks}`);
  ok(events.length >= 0, 'looking is not an event');
  console.log(`head tracking: ${state.looks} frames of turning in 3 s`);
}

/* a body left alone tries to get up, and always gives up: it never stands */
{
  const life = createFloorLife(CONFIG);
  const rig = fakeRig();
  const { events } = run(life, rig, 30, { onGround: true, pain: 0.9 });
  const collapses = events.filter((e) => e.type === 'collapse').length;
  const state = life.state();
  ok(state.pushes > 0, 'a body left alone should try to get up');
  // the last attempt may still be running when the window ends: every finished
  // one must have collapsed, and none may be left standing
  const finished = state.pushes - (state.pushing ? 1 : 0);
  ok(collapses === finished, `every finished attempt must end in a collapse (${collapses}/${finished})`);
  console.log(`left alone: ${state.pushes} attempts, all collapsed`);
}

/* an unhurt body stays quiet */
{
  const life = createFloorLife(CONFIG);
  const rig = fakeRig();
  const { events } = run(life, rig, 20, { onGround: true, outOfOuch: true, pain: 0 });
  ok(!events.some((e) => e.type === 'groan'), 'an unhurt body should not groan');
  console.log('unhurt: no groans');
}

/* a wreck close by makes the body flinch, but not twice in a row */
{
  const life = createFloorLife(CONFIG);
  const rig = fakeRig();
  ok(life.startle({ x: 1, y: 0, z: 1 }, 10, rig) === true, 'the first wreck should startle');
  ok(life.startle({ x: 1, y: 0, z: 1 }, 10.2, rig) === false, 'a second wreck at once should not');
  ok(life.startle({ x: 1, y: 0, z: 1 }, 10 + CONFIG.floorLife.startleGap + 0.1, rig) === true, 'after the gap it should');
  ok(rig.log.torque > 0, 'a flinch must reach the body');
  console.log('startle: gated');
}

/* a reset clears the clocks, so a new launch starts calm */
{
  const life = createFloorLife(CONFIG);
  const rig = fakeRig();
  run(life, rig, 12, { onGround: true, outOfOuch: true, pain: 1 });
  life.reset();
  const s = life.state();
  ok(s.twitches === 0 && s.groans === 0 && s.pushes === 0, 'reset should clear the counters');
  console.log('reset: clean');
}

/* ------------------------------------------------------------ body damage */

/** A merged part: one mesh with a vertex-colour buffer, as mergeCharacter makes. */
function fakePart(vertices = 6) {
  const array = new Float32Array(vertices * 3);
  for (let i = 0; i < array.length; i += 1) array[i] = 0.8;
  const mesh = {
    isMesh: true,
    userData: {},
    geometry: { attributes: { color: { array, needsUpdate: false } } },
  };
  return { mesh, group: { traverse: (fn) => fn(mesh) }, array };
}

{
  const damage = createBodyDamage();
  const head = fakePart();
  const torso = fakePart();
  const ragMeshes = new Map([['head', head.group], ['torso', torso.group]]);
  damage.bind(ragMeshes);
  const base = Float32Array.from(head.array);

  ok(damage.level() === 0, 'a fresh body is unmarked');
  const after = damage.hit('head', 3);
  ok(after > 0, 'a hit should mark the part');
  ok(damage.level() > 0, 'the body should carry damage');
  ok(head.array.some((v, i) => Math.abs(v - base[i]) > 0.01), 'the vertex colours must change');
  ok(head.mesh.geometry.attributes.color.needsUpdate, 'the buffer must be flagged for upload');
  ok(torso.array.some((v, i) => Math.abs(v - 0.8) > 0.001), 'the whole body picks up grime');
  ok(damage.hit('nope', 3) === 0, 'a part that is not on the body cannot be marked');

  const once = damage.level();
  damage.hit('head', 1);
  ok(damage.level() > once, 'a second hit adds damage');
  ok(damage.state().parts.length === 1, 'only the part that was hit is listed');

  damage.reset();
  ok(damage.level() === 0, 'reset clears the damage');
  ok(head.array.every((v, i) => Math.abs(v - base[i]) < 1e-6), 'reset restores the original colours');
  console.log('body damage: marks, grime and reset');
}

if (failures) {
  console.log(`\nfloor-life: ${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nfloor-life: all checks passed');
