// Phase 8 — parked vehicles. Real street props in the real physics world: heavy
// mass, a limited shove, suspension rocking, alarms, damage stages, prop pushing
// and a clean reset. No meshes or particles, since a headless test cannot see them.

import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';
import { prepareProp } from '../src/interactive.js';
import { createVehicles, kindOf, profileOf, damageStage } from '../src/vehicles.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log(`  ok  ${msg}`);
  else { failures += 1; console.log(`  FAIL: ${msg}`); }
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const pos = (p) => p.body.translation();
const speedOf = (p) => {
  const v = p.body.linvel();
  return Math.hypot(v.x, v.y, v.z);
};
const tiltOf = (p) => {
  const q = p.body.rotation();
  const up = {
    x: 2 * (q.x * q.y - q.w * q.z),
    y: 1 - 2 * (q.x * q.x + q.z * q.z),
    z: 2 * (q.y * q.z + q.w * q.x),
  };
  return Math.acos(Math.max(-1, Math.min(1, up.y)));
};

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const vehicles = createVehicles();
  for (const prop of level.props) vehicles.register(prop);
  return { world, events, level, vehicles };
}

/** A physics step with the same vehicle suspension the game runs. */
const tick = (world, events, vehicles, n = 1) => {
  for (let i = 0; i < n; i += 1) {
    world.step(events);
    vehicles.step(world.timestep || h);
  }
};

/* --------------------------------------------------------- parked fleet */

{
  const { level, vehicles } = makeWorld();
  const parked = level.props.filter((p) => p.vehicle);
  const kinds = new Set(parked.map((p) => p.vehicle.kind));
  const xs = parked.map((p) => p.home.pos.x);
  console.log(`parked: ${parked.length} (${[...kinds].join(', ')}) spread x ${Math.min(...xs).toFixed(0)}..${Math.max(...xs).toFixed(0)}`);
  ok(parked.length >= 5, 'several vehicles are parked through the level');
  ok(kinds.size >= 4, 'they come in different shapes');
  ok(vehicles.count() === parked.length, 'every parked vehicle is registered');
  ok(kindOf(level.props.find((p) => p.traffic)) === null, 'moving traffic is not treated as a parked car');

  const weights = parked.map((p) => ({ id: p.id, mass: p.body.mass(), kind: p.vehicle.kind }));
  console.log('  masses: ' + weights.map((w) => `${w.kind} ${w.mass.toFixed(0)}kg`).join(', '));
  ok(weights.every((w) => near(w.mass, CONFIG.vehicles.kinds[w.kind].mass, 1)), 'each car weighs its profile');
  ok(weights.every((w) => w.mass >= 800), 'a vehicle is far heavier than a crate (26 kg)');
  ok(profileOf(parked[0]).mass === CONFIG.vehicles.kinds[parked[0].vehicle.kind].mass, 'the profile follows the kind');
}

/* -------------------------------------------------------- weak vs solid */

{
  const { world, events, level, vehicles } = makeWorld();
  const car = level.props.find((p) => p.id === 'car1');
  tick(world, events, vehicles, 240);
  const start = pos(car);

  ok(vehicles.respond(car, { strength: 0.2, speed: 4, dirX: 0, dirZ: 1 }) === null, 'a gentle lean does nothing');
  tick(world, events, vehicles, 120);
  ok(Math.hypot(pos(car).x - start.x, pos(car).z - start.z) < 0.02, 'and the car has not moved');

  const res = vehicles.respond(car, { strength: 2.1, speed: 14, dirX: 0, dirZ: 1 });
  ok(!!res, 'a real hit gets a response');
  ok(res.shift > 0.1 && res.shift <= CONFIG.vehicles.maxShiftSpeed, `the shove is capped (${res.shift.toFixed(2)} m/s)`);
  ok(res.rock > 0.2, 'the hit starts a real rock');

  // follow the rocking for a moment, then let it settle
  let peakLean = 0;
  let peakTilt = 0;
  let peakSpeed = 0;
  const startPos = pos(car);
  for (let i = 0; i < 240; i += 1) {
    tick(world, events, vehicles, 1);
    peakLean = Math.max(peakLean, Math.hypot(car.vehicle.leanX, car.vehicle.leanZ));
    peakTilt = Math.max(peakTilt, tiltOf(car));
    peakSpeed = Math.max(peakSpeed, speedOf(car));
  }
  const moved = Math.hypot(pos(car).x - startPos.x, pos(car).z - startPos.z);
  console.log(`  solid hit: shifted ${moved.toFixed(2)} m, leaned ${(peakLean * 57.3).toFixed(1)}°, ${peakSpeed.toFixed(2)} m/s`);
  ok(peakLean > 0.03, 'the car visibly rocks on its springs');
  ok(peakLean <= CONFIG.vehicles.maxLean + 0.001, 'the rock stops at suspension travel, not a rollover');
  ok(peakTilt < 0.02, 'the body itself stays planted on the road');
  ok(moved > 0.02 && moved < 1.4, 'it shifts a heavy, believable distance');
  ok(peakSpeed <= CONFIG.vehicles.maxSpeed + 0.05, 'the speed ceiling holds');

  tick(world, events, vehicles, 720);
  ok(speedOf(car) < 0.03, 'the car comes to rest');
  ok(tiltOf(car) < 0.01, 'and the body is level');
  ok(Math.hypot(car.vehicle.leanX, car.vehicle.leanZ) < 0.005, 'the suspension settles back level too');
}

/* ------------------------------------------------------- alarms + damage */

{
  const { world, events, level, vehicles } = makeWorld();
  const car = level.props.find((p) => p.id === 'car5') || level.props.find((p) => p.id === 'car1');
  tick(world, events, vehicles, 120);

  const first = vehicles.respond(car, { strength: 1.6, speed: 11, dirX: 1, dirZ: 0 });
  ok(first && first.alarm, 'a solid hit sets the alarm off');
  ok(first.dented && first.stage === 1, 'and leaves a dent');
  const again = vehicles.respond(car, { strength: 1.6, speed: 11, dirX: 1, dirZ: 0 });
  ok(again && again.alarm === false, 'the alarm does not machine-gun on a second hit');
  ok(again.stage >= 1, 'damage keeps adding up');
  ok(damageStage(CONFIG.vehicles.damage.dent + 0.01) === 1, 'stage thresholds map to dents');
  ok(damageStage(CONFIG.vehicles.damage.panel + 0.01) === 2, '...to a popped door');
  ok(damageStage(CONFIG.vehicles.damage.wreck + 0.01) === 3, '...and to a wreck');

  // a few more real hits take it through every stage
  let opened = false;
  let wrecked = false;
  for (let i = 0; i < 4; i += 1) {
    const r = vehicles.respond(car, { strength: 2, speed: 16, dirX: -1, dirZ: 0 });
    if (r && r.opened) opened = true;
    if (r && r.wrecked) wrecked = true;
  }
  ok(opened, 'enough damage pops a door/panel');
  ok(wrecked, 'and eventually leaves it wrecked');
  ok(car.vehicle.stage === 3, 'the stage sticks at wrecked');

  // the alarm can sound again once the cooldown has passed
  tick(world, events, vehicles, 1);
  for (let i = 0; i < 6 / h; i += 1) vehicles.step(h);
  const later = vehicles.respond(car, { strength: 1.6, speed: 11, dirX: 1, dirZ: 0 });
  ok(later && later.alarm, 'after the cooldown the alarm sounds again');

  vehicles.restore();
  ok(car.vehicle.stage === 0 && car.vehicle.damage === 0, 'a level restart cleans every car');
}

/* ----------------------------------------------- vehicles push loose props */

{
  const { world, events, level, vehicles } = makeWorld();
  const car = level.props.find((p) => p.id === 'car1');
  tick(world, events, vehicles, 120);

  // a crate of our own, right against the car's flank
  const t = pos(car);
  const flank = car.boxes[0].half.z + 0.42;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(t.x, 0.42, t.z + flank));
  const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(0.4, 0.4, 0.4).setDensity(40), body);
  const crate = {
    id: 'vehicleTestCrate', type: 'crate', body, colliders: [collider], kinematic: false,
    interactive: null,
  };
  prepareProp(crate, 40);
  const startCrate = body.translation();

  // the car is shoved into it: a heavy car should move the crate, not pass through
  vehicles.respond(car, { strength: 2.4, speed: 30, dirX: 0, dirZ: 1 });
  tick(world, events, vehicles, 180);
  const moved = Math.hypot(body.translation().x - startCrate.x, body.translation().z - startCrate.z);
  console.log(`  car into crate: the crate moved ${moved.toFixed(2)} m`);
  ok(moved > 0.08, 'a shifting vehicle pushes a loose object along');
}

if (failures === 0) {
  console.log('OK: parked vehicles are heavy, rock, dent, alarm and push props without becoming projectiles');
} else {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
