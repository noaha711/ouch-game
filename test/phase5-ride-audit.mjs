// Phase 5 — Theme Park ride scoring and occupancy audit.
// Headless: one boarding event per continuous coaster-car occupation, legit
// exits, once-per-run reset behavior, all ride seat detection, frame-rate
// independent ride clocks, rider retention and deliberate OUCH exits.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createScoring } from '../src/scoring.js';
import { scoreProfile } from '../src/scoreProfiles.js';
import { createThemeParkLevel, COASTER_HOLD, COASTER_LUNGE_LIFT } from '../src/themepark.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const failures = [];
const ok = (cond, label, extra = '') => {
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};
const report = (label, value) => console.log(`  ${label}: ${value}`);

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = DT;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  return world;
}

function makeStudio() {
  const world = makeWorld();
  const level = createThemeParkLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, level, ragdoll };
}

function seatLocal(seat, p) {
  const inv = new THREE.Quaternion(seat.quat.x, seat.quat.y, seat.quat.z, seat.quat.w).invert();
  return new THREE.Vector3(p.x - seat.x, p.y - seat.y, p.z - seat.z).applyQuaternion(inv);
}

function inCoaster(ride, p) {
  return ride.seats.some((seat) => {
    const l = seatLocal(seat, p);
    return Math.abs(l.x) <= 0.85 && Math.abs(l.z) <= 1.3 && l.y > -1.1 && l.y < 1.9;
  });
}

// ---------------------------------------------------------------- 1. occupancy
{
  const world = makeWorld();
  const level = createThemeParkLevel(RAPIER, world);
  const rides = level.rides;

  for (const ride of rides.coasters) {
    ride.reset();
    const car0 = ride.seats.filter((s) => s.index === 0);
    const [a, b] = car0;
    let boardings = 0;
    let paid = null;
    // Jitter between and across both adjacent seat regions of one physical car.
    for (let f = 0; f < 120; f += 1) {
      const u = 0.5 + 0.5 * Math.sin(f * 1.7);
      const p = {
        x: a.x + (b.x - a.x) * u,
        y: a.y + 0.05 * Math.sin(f * 2.3),
        z: a.z + (b.z - a.z) * u,
      };
      const seat = ride.takeSeat(p, 'player');
      if (seat) { boardings += 1; paid = seat; }
    }
    ok(boardings === 1, `${ride.name}: moving between adjacent seats pays once`, `${boardings}`);
    ok(paid && paid.car === 0 && paid.slot === 0, `${ride.name}: the boarding names the physical car and one seat`);
    const mid = {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      z: (a.z + b.z) / 2,
    };
    ok(ride.takeSeat(mid, 'player') === null, `${ride.name}: a second call while aboard returns nothing`);
    ok(ride.occupant('player') && ride.occupant('player').car === 0, `${ride.name}: occupancy is tracked for the flyer and car`);

    // A second flyer in another car is independent, and an exit must not rearm
    // the seat the second flyer still holds.
    const c1 = ride.seats.find((s) => s.index === 1);
    const second = ride.takeSeat({ x: c1.x, y: c1.y, z: c1.z }, 'second');
    ok(second && second.index === 1, `${ride.name}: another flyer can board a different car`);
    ok(ride.occupant('second') && ride.occupant('second').car === 1, `${ride.name}: the second flyer has their own occupancy`);
    ride.takeSeat({ x: a.x + 80, y: a.y, z: a.z + 80 }, 'player');
    ok(ride.occupant('player') === null, `${ride.name}: leaving every car clears the flyer occupancy`);
    ok(ride.occupant('second') && ride.occupant('second').car === 1, `${ride.name}: another flyer keeps their car`);
    ok(ride.seats.find((s) => s.index === 1 && s.used), `${ride.name}: an exit does not rearm another flyer's seat`);

    // A legitimate exit makes the flyer eligible again.
    const again = ride.takeSeat({ x: a.x, y: a.y, z: a.z }, 'player');
    ok(again && again.index === 0, `${ride.name}: re-entry after a real exit is eligible`);

    // Reset clears occupancy and once-per-run flags.
    ride.reset();
    ok(ride.occupant('player') === null && ride.occupant('second') === null, `${ride.name}: reset clears occupancy`);
    ok(ride.seats.every((s) => !s.used), `${ride.name}: reset clears every seat flag`);
    ok(ride.takeSeat({ x: a.x, y: a.y, z: a.z }, 'player'), `${ride.name}: after reset the car is boardable again`);

    // The scoring path runs once: one beat, one combo step, no 6,000 -> 14,880.
    ride.reset();
    const scorer = createScoring(CONFIG, 'themepark');
    let beats = 0;
    let got = null;
    const beat = scorer.beat.bind(scorer);
    scorer.beat = (x) => { beats += 1; got = beat(x); return got; };
    const points = scoreProfile('themepark').coaster;
    for (let f = 0; f < 90; f += 1) {
      const u = 0.5 + 0.5 * Math.sin(f * 1.9);
      const p = {
        x: a.x + (b.x - a.x) * u,
        y: a.y,
        z: a.z + (b.z - a.z) * u,
      };
      if (ride.takeSeat(p, 'player')) {
        got = scorer.beat({ time: f * 0.03, points, strength: 1.2 });
      }
    }
    ok(beats === 1, `${ride.name}: one boarding triggers one scoring beat`, `${beats}`);
    ok(got && got.points === points, `${ride.name}: boarding pays the base coaster award once`, `${got && got.points}`);
    ride.reset();
  }

  // Level restart while occupied also clears occupancy and re-arms the ride.
  const ring = rides.coasters[0];
  const s = ring.seats[0];
  ok(ring.takeSeat({ x: s.x, y: s.y, z: s.z }, 'player'), 'pre-restart boarding taken');
  ok(ring.occupant('player'), 'pre-restart occupancy present');
  level.reset();
  ok(ring.occupant('player') === null && ring.seats.every((x) => !x.used), 'level.reset clears coaster occupancy and seats');
  ok(ring.takeSeat({ x: s.x, y: s.y, z: s.z }, 'player'), 'after level.reset a fresh boarding is possible');

  // Occupancy does not depend on the render frame rate.
  for (const hz of [30, 60, 120]) {
    const ride = rides.coasters[0];
    ride.reset();
    const [a, b] = ride.seats.filter((x) => x.index === 0);
    let count = 0;
    const frames = Math.round(1.5 * hz);
    for (let f = 0; f < frames; f += 1) {
      const u = 0.5 + 0.5 * Math.sin((f / hz) * 17);
      const p = { x: a.x + (b.x - a.x) * u, y: a.y, z: a.z + (b.z - a.z) * u };
      if (ride.takeSeat(p, 'player')) count += 1;
    }
    ok(count === 1, `frame rate ${hz} Hz: one continuous car occupation pays once`, `${count}`);
    ride.reset();
  }
}

// ------------------------------------------------------- 2. other boardable rides
{
  const world = makeWorld();
  const level = createThemeParkLevel(RAPIER, world);
  const rides = level.rides;
  level.reset();

  // Teacups: one cup pays once, leaving its re-arm radius arms it again.
  const cup = rides.teacups.seats[0];
  const cp = { x: cup.x, y: cup.y + 0.3, z: cup.z };
  const cupSeat = rides.takeSeat(cp, 'player');
  ok(cupSeat && cupSeat.kind === 'teacup', 'teacup: landing takes the cup seat');
  ok(rides.takeSeat(cp, 'player') === null, 'teacup: a second call in the same cup pays nothing');
  rides.takeSeat({ x: cp.x + 200, y: cp.y, z: cp.z }, 'player');
  ok(rides.takeSeat(cp, 'player'), 'teacup: leaving the ride rearms the cup');

  // Ferris wheel: one gondola pays once, leaving rearms it.
  level.reset();
  let gondola = rides.ferris.seats[0];
  for (const g of rides.ferris.seats) if (g.y < gondola.y) gondola = g;
  const gp = { x: gondola.x, y: gondola.y + 0.3, z: gondola.z };
  const gSeat = rides.takeSeat(gp, 'player');
  ok(gSeat && gSeat.kind === 'ferris', 'ferris: landing takes the gondola seat');
  ok(rides.takeSeat(gp, 'player') === null, 'ferris: a second call in the same gondola pays nothing');
  rides.takeSeat({ x: gp.x + 200, y: gp.y, z: gp.z }, 'player');
  ok(rides.takeSeat(gp, 'player'), 'ferris: leaving the wheel rearms the gondola');

  // Park express: one carriage pays once; the keg escape resets with the level.
  level.reset();
  const car = level.train.seats[0];
  const tp = { x: car.x, y: car.y + 0.7, z: car.z };
  const tSeat = rides.takeSeat(tp, 'player');
  ok(tSeat && tSeat.kind === 'train', 'train: landing takes the carriage seat');
  ok(rides.takeSeat(tp, 'player') === null, 'train: a second call in the same carriage pays nothing');
  ok(level.train.seated(tp), 'train: seated() agrees with the boarding');
  rides.takeSeat({ x: tp.x + 200, y: tp.y, z: tp.z }, 'player');
  ok(rides.takeSeat(tp, 'player'), 'train: leaving the train rearms the carriage');
  ok(level.train.blow(), 'train: the powder keg can be blown');
  level.reset();
  ok(level.train.kegAt() !== null, 'train: reset restores the powder keg');
  ok(rides.seats.every((x) => !x.used), 'reset clears used flags on every ride seat');

  // Coaster geometric exit helper used by the OUCH lunge.
  level.reset();
  const ring = rides.coasters[0];
  const seat = ring.seats[0];
  ok(rides.seatedOnCoaster({ x: seat.x, y: seat.y, z: seat.z }), 'coaster seated helper is true inside a car');
  ok(!rides.seatedOnCoaster({ x: seat.x + 50, y: seat.y, z: seat.z }), 'coaster seated helper is false away from the track');
}

// ------------------------------------------------- 3. ride clocks at frame rates
{
  const world = makeWorld();
  const level = createThemeParkLevel(RAPIER, world);
  for (const ride of level.rides.coasters) {
    // cfg.lap plus the 1.1 s launch ramp (the eased start adds a fixed fraction)
    const expectedLap = /BIG/.test(ride.name) ? 59.55 : 34.55;
    for (const step of [1 / 30, 1 / 60, 1 / 120]) {
      ride.reset();
      let t = 0;
      while (!ride.phase().running && t < 7) { ride.update(step); t += step; }
      ok(Math.abs(t - COASTER_HOLD) <= step + 1e-6, `${ride.name} at ${Math.round(1 / step)} Hz: five second station hold`, `${t.toFixed(3)}`);
      const start = t;
      while (ride.phase().running && t < start + expectedLap + 3) { ride.update(step); t += step; }
      const lap = t - start;
      ok(!ride.phase().running, `${ride.name} at ${Math.round(1 / step)} Hz: completes the circuit and stops`, `${lap.toFixed(2)} s`);
      ok(Math.abs(lap - expectedLap) < 0.15, `${ride.name} at ${Math.round(1 / step)} Hz: lap time is preserved`, `${lap.toFixed(2)} s vs ${expectedLap}`);
      report(`${ride.name} clock ${Math.round(1 / step)} Hz`, `hold 5 s, lap ${lap.toFixed(2)} s`);
    }
    ride.reset();
  }
}

// --------------------------------------- 4. coaster retention and OUCH exit
for (const index of [0, 1]) {
  const { world, level, ragdoll } = makeStudio();
  const rides = level.rides;
  const ride = rides.coasters[index];
  const step = (seconds) => {
    const n = Math.max(1, Math.round(seconds / DT));
    for (let i = 0; i < n; i += 1) {
      rides.update(DT, ragdoll);
      world.step();
    }
  };
  step(0.3);

  // A rider dropped into the station car stays aboard through launch and the
  // first part of the circuit, then is thrown clear naturally before the lap ends.
  ride.reset();
  step(0.2);
  const seat = ride.seats[0];
  ragdoll.hold({ x: seat.x, y: seat.y + 0.45, z: seat.z }, 0);
  ragdoll.setDynamic();
  step(0.7);
  let launched = false;
  let launchT = 0;
  let t = 0;
  let firstOut = null;
  let prevIn = true;
  for (let i = 0; i < Math.round((COASTER_HOLD + 22) / DT); i += 1) {
    rides.update(DT, ragdoll);
    world.step();
    t += DT;
    const ph = ride.phase();
    if (ph.running && !launched) { launched = true; launchT = t; }
    if (!launched) continue;
    const inside = inCoaster(ride, ragdoll.pelvisPos());
    if (prevIn && !inside && firstOut === null) firstOut = t - launchT;
    prevIn = inside;
  }
  ok(launched, `${ride.name}: launches after the station hold`);
  ok(firstOut !== null, `${ride.name}: rider is eventually ejected, not permanently attached`);
  ok(firstOut !== null && firstOut > 2.0, `${ride.name}: rider stays aboard through launch and into the circuit`, `${firstOut && firstOut.toFixed(2)} s`);
  report(`${ride.name} post-launch aboard`, `${firstOut !== null ? firstOut.toFixed(2) : 'never left'} s`);

  // A deliberate OUCH lunge clears the open-top rim, parked and moving.
  for (const moving of [false, true]) {
    ride.reset();
    step(0.2);
    const s0 = ride.seats[0];
    ragdoll.hold({ x: s0.x, y: s0.y + 0.45, z: s0.z }, 0);
    ragdoll.setDynamic();
    step(0.7);
    if (moving) step(COASTER_HOLD);
    const p = ragdoll.pelvisPos();
    const lift = rides.seatedOnCoaster(p) ? COASTER_LUNGE_LIFT : 0;
    ok(lift === COASTER_LUNGE_LIFT, `${ride.name} ${moving ? 'moving' : 'parked'}: coaster lunge lift applies while seated`);
    const q = ride.seats[0].quat;
    const dir = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
    dir.y = 0;
    if (dir.length() < 1e-4) dir.set(1, 0, 0);
    dir.normalize();
    ragdoll.nudge(dir.x, dir.z, CONFIG.ouch.powerByLunge[0], lift, CONFIG.ouch.bounceStart);
    let left = false;
    let frames = 0;
    for (let i = 0; i < 180; i += 1) {
      rides.update(DT, ragdoll);
      world.step();
      frames += 1;
      if (!inCoaster(ride, ragdoll.pelvisPos())) { left = true; break; }
    }
    ok(left, `${ride.name} ${moving ? 'moving' : 'parked'}: first OUCH lunge leaves the car`, `${frames} frames`);
    report(`${ride.name} ${moving ? 'moving' : 'parked'} OUCH exit`, left ? `${frames} frames` : 'stuck');
  }
}

if (failures.length) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: Phase 5 ride occupancy, scoring, reset, frame-rate, retention and OUCH exit checks pass');
