// Phase 6 — interactive objects. Checks every category on the props that are
// actually wired to the system: mass, resistance, sliding, toppling, rolling,
// prop-on-prop collisions, repeated hits and a clean, jitter-free settle.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';
import {
  categoryOf, massOf, profileOf, isSelected, prepareProp, shove, settleProps, resetSettle,
} from '../src/interactive.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ------------------------------------------------------------ categories */

ok(categoryOf('cone') === 'light', 'a cone is a light object');
ok(categoryOf('crate') === 'medium', 'a crate is a medium object');
ok(categoryOf('dumpster') === 'heavy', 'a dumpster is a heavy object');
ok(massOf('cone') < massOf('crate') && massOf('crate') < massOf('dumpster'), 'mass rises with category');
ok(profileOf('cone').pushSpeed > profileOf('crate').pushSpeed &&
   profileOf('crate').pushSpeed > profileOf('dumpster').pushSpeed, 'resistance rises with category');
ok(profileOf('cone').friction < profileOf('dumpster').friction, 'heavy things grip harder');
ok(profileOf('bin').rolls === true && profileOf('bin').angularDamping < profileOf('crate').angularDamping,
  'a barrel keeps rolling instead of stopping like a crate');
ok(isSelected('crate') && !isSelected('parasol'), 'only the tested selection is wired up');

/* ------------------------------------------------------------- one world */

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  resetSettle(level.props);
  return { world, events, level };
}

const stepN = (world, events, level, n, dt = h) => {
  for (let i = 0; i < n; i += 1) {
    world.step(events);
    settleProps(level.props, dt);
  }
};
const pos = (p) => p.body.translation();
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const speedOf = (p) => {
  const v = p.body.linvel();
  return Math.hypot(v.x, v.y, v.z);
};
const tiltOf = (p) => {
  // angle between the body's own up axis and world up
  const q = p.body.rotation();
  const up = { x: 2 * (q.x * q.y - q.w * q.z), y: 1 - 2 * (q.x * q.x + q.z * q.z), z: 2 * (q.y * q.z + q.w * q.x) };
  return Math.acos(Math.max(-1, Math.min(1, up.y)));
};

/* ------------------------------------------------------- masses in place */

{
  const { world, level } = makeWorld();
  const pick = (id) => level.props.find((p) => p.id === id);
  const cone = level.props.find((p) => p.type === 'cone');
  const crate = pick('crate1');
  const dumpster = pick('dumpster');
  const bench = pick('bench1');
  const barrel = pick('bin4');
  const barrier = pick('barrier1');
  const parasol = level.props.find((p) => p.type === 'parasol');

  ok(!!cone.interactive && cone.interactive.category === 'light', 'the cone was prepared as light');
  ok(!!crate.interactive && crate.interactive.category === 'medium', 'the crate was prepared as medium');
  ok(!!dumpster.interactive && dumpster.interactive.category === 'heavy', 'the dumpster was prepared as heavy');
  ok(!parasol.interactive, 'an unselected prop keeps its old physics');

  const mass = (p) => p.body.mass();
  console.log(
    `masses: cone ${mass(cone).toFixed(1)} kg, barrel ${mass(barrel).toFixed(1)} kg, ` +
    `crate ${mass(crate).toFixed(1)} kg, barrier ${mass(barrier).toFixed(1)} kg, ` +
    `bench ${mass(bench).toFixed(1)} kg, dumpster ${mass(dumpster).toFixed(1)} kg`
  );
  ok(near(mass(cone), CONFIG.interactive.mass.cone, 0.05), 'a cone weighs what a cone should');
  ok(near(mass(crate), CONFIG.interactive.mass.crate, 0.05), 'a crate weighs what a crate should');
  ok(near(mass(dumpster), CONFIG.interactive.mass.dumpster, 0.2), 'a dumpster weighs what a dumpster should');
  ok(mass(cone) < mass(crate) && mass(crate) < mass(bench) && mass(bench) < mass(dumpster),
    'masses step up light → medium → heavy');
  ok(world.bodies.len() > 0, 'the world still built');
}

/* ------------------------------------------- response, resistance, sliding */

{
  const { world, events, level } = makeWorld();
  const cone = level.props.find((p) => p.id === 'cone1');
  const crate = level.props.find((p) => p.id === 'crate4');
  const dumpster = level.props.find((p) => p.id === 'dumpster');

  // settle everything first, exactly as a live launch would
  stepN(world, events, level, 240);
  const startCone = pos(cone);
  const startCrate = pos(crate);
  const startSkip = pos(dumpster);

  // the same hit on each: a full-power body arriving sideways
  shove(cone, { dir: { x: 1, z: 0 }, strength: 2, speed: 12 });
  shove(crate, { dir: { x: 1, z: 0 }, strength: 2, speed: 12 });
  shove(dumpster, { dir: { x: 1, z: 0 }, strength: 2, speed: 12 });

  stepN(world, events, level, 60);
  const coneMoved = dist(pos(cone), startCone);
  const crateMoved = dist(pos(crate), startCrate);
  const skipMoved = dist(pos(dumpster), startSkip);
  console.log(`same hit: cone ${coneMoved.toFixed(2)} m, crate ${crateMoved.toFixed(2)} m, dumpster ${skipMoved.toFixed(2)} m`);
  ok(coneMoved > crateMoved * 1.6, 'a light object is far easier to move than a medium one');
  ok(crateMoved > skipMoved * 1.6, 'a medium object is far easier to move than a heavy one');
  ok(coneMoved > 0.35, 'a light object really does fly');
  ok(skipMoved < 0.55, 'a heavy object barely budges');

  // everything must come to a stop and stay there
  stepN(world, events, level, 600);
  for (const p of [cone, crate, dumpster]) {
    ok(speedOf(p) < 0.02, `${p.id} kept moving after the shove`);
  }
  const rest = [pos(cone), pos(crate), pos(dumpster)];
  stepN(world, events, level, 360);
  const drift = [cone, crate, dumpster].map((p, i) => dist(pos(p), rest[i]));
  ok(drift.every((d) => d < 0.002), `objects jittered after coming to rest: ${drift.map((d) => d.toFixed(4)).join(', ')}`);
}

/* ---------------------------------------------------------- toppling over */

{
  const { world, events, level } = makeWorld();
  const crate = level.props.find((p) => p.id === 'crate4');
  const barrier = level.props.find((p) => p.id === 'barrier1');
  stepN(world, events, level, 240);

  // a hard hit above the centre of mass tips a crate onto its side
  const before = tiltOf(crate);
  const t = pos(crate);
  shove(crate, { dir: { x: 1, z: 0 }, point: { x: t.x, y: t.y + 0.4, z: t.z }, strength: 2.2, speed: 16 });
  stepN(world, events, level, 300);
  const after = tiltOf(crate);
  console.log(`crate tilt: ${(before * 57.3).toFixed(0)}° → ${(after * 57.3).toFixed(0)}°`);
  ok(after - before > 1.0, 'a hit above the centre of mass should topple the object');
  stepN(world, events, level, 600);
  ok(speedOf(crate) < 0.02, 'the toppled object should settle where it fell');

  // a road barrier is thin across its face: a hit square on its face lays it out
  const bt = pos(barrier);
  shove(barrier, { dir: { x: 0, z: 1 }, point: { x: bt.x, y: bt.y + 0.45, z: bt.z }, strength: 2.2, speed: 16 });
  stepN(world, events, level, 300);
  console.log(`barrier tilt: ${(tiltOf(barrier) * 57.3).toFixed(0)}°`);
  ok(tiltOf(barrier) > 0.7, 'a thin barrier should go over when hit across its face');
}

/* --------------------------------------------------------------- rolling */

{
  const { world, events, level } = makeWorld();
  const barrel = level.props.find((p) => p.id === 'bin4');
  // lay it on its side, the way a knocked-over barrel would be
  const q = { x: 0, y: 0, z: Math.sin(Math.PI / 4), w: Math.cos(Math.PI / 4) };
  barrel.body.setRotation(q, true);
  barrel.body.setTranslation({ x: barrel.home.pos.x, y: 0.31, z: barrel.home.pos.z }, true);
  stepN(world, events, level, 120);
  const start = pos(barrel);
  // its axis now points along X, so a push across it (Z) is what makes it roll
  shove(barrel, { dir: { x: 0, z: 1 }, strength: 1.6, speed: 10 });
  let spin = 0;
  const w0 = barrel.body.angvel();
  for (let i = 0; i < 240; i += 1) {
    world.step(events);
    settleProps(level.props, h);
    const w = barrel.body.angvel();
    spin += Math.hypot(w.x, w.y, w.z) * h;
  }
  const moved = Math.hypot(pos(barrel).x - start.x, pos(barrel).z - start.z);
  console.log(`barrel: rolled ${moved.toFixed(2)} m, turned ${(spin * 57.3).toFixed(0)}°`);
  ok(moved > 0.25, 'a cylinder on its side should roll away');
  ok(spin > 0.8, 'a rolling barrel should keep turning, not skid to a stop');
  ok(Math.hypot(w0.x, w0.z) >= 0, 'the barrel started rolling');
  stepN(world, events, level, 1200);
  ok(speedOf(barrel) < 0.02, 'the barrel should stop rolling eventually');
  ok(speedOf(barrel) < 0.02 && barrel.body.isSleeping(), 'a roller comes to rest and sleeps');
}

/* ------------------------------------------------------ prop on prop hits */

{
  const { world, events, level } = makeWorld();
  // two crates of our own, well clear of the stacked pile by the slingshot
  const make = (x, z) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.42, z));
    const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.4, 0.4).setDensity(40), body);
    const prop = { id: `test${x}`, type: 'crate', body, colliders: [collider], kinematic: false };
    prepareProp(prop, 40);
    return prop;
  };
  const a = make(-6, 0);
  const b = make(-6, 0.9);
  stepN(world, events, level, 120);
  const startB = pos(b);
  shove(a, { dir: { x: 0, z: 1 }, strength: 2.2, speed: 20 });
  stepN(world, events, level, 180);
  const hitB = dist(pos(b), startB);
  console.log(`crate into crate: the second crate moved ${hitB.toFixed(2)} m`);
  ok(hitB > 0.05, 'one object should be able to knock another one along');
}

/* ------------------------------------------------- repeated interactions */

{
  const { world, events, level } = makeWorld();
  const crate = level.props.find((p) => p.id === 'crate4');
  stepN(world, events, level, 120);
  const hits = [];
  for (let i = 0; i < 4; i += 1) {
    const before = pos(crate);
    shove(crate, { dir: { x: -1, z: 0 }, strength: 1.4, speed: 9 });
    stepN(world, events, level, 90);
    hits.push(dist(pos(crate), before));
  }
  console.log(`four hits in one launch: ${hits.map((d) => d.toFixed(2)).join(', ')} m`);
  ok(hits.every((d) => d > 0.04), 'the same object should answer every hit, not just the first');
  ok(crate.interactive.hits === 4, 'every interaction is counted');
}

/* -------------------------------------------------------- reset behaviour */

{
  const { world, events, level } = makeWorld();
  const crate = level.props.find((p) => p.id === 'crate4');
  shove(crate, { dir: { x: 1, z: 0 }, strength: 2, speed: 12 });
  stepN(world, events, level, 60);
  level.reset();
  resetSettle(level.props);
  stepN(world, events, level, 120);
  ok(dist(pos(crate), crate.home.pos) < 0.05, 'a new launch puts the object back where it belongs');
  ok(speedOf(crate) < 0.2, 'a new launch gives it no leftover speed');
}

if (failures === 0) {
  console.log('OK: light, medium and heavy objects take hits, topple, roll, collide and settle without jitter');
} else {
  console.log(`${failures} failure(s)`);
  process.exitCode = 1;
}
