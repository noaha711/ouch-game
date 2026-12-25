// Section 12 — the roller coasters. Headless: the ride clock, the seats, the
// cars on the track, the inversions and repeated boarding cycles.
//
// Run with: node test/coaster.mjs   (exits non-zero when a check fails)
import RAPIER from '@dimforge/rapier3d-compat';
import { createThemeParkLevel, COASTER_HOLD } from '../src/themepark.js';

await RAPIER.init();

const DT = 1 / 60;
const failures = [];
const ok = (cond, label, extra = '') => {
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};

const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = DT;
const level = createThemeParkLevel(RAPIER, world);
const rides = level.rides.coasters;
ok(Array.isArray(rides) && rides.length >= 2, 'the park has two boardable coasters');

/** One second of play, in steps, as the game runs it. */
function run(seconds) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i += 1) {
    level.rides.update(DT);
    world.step();
  }
}

for (const ride of rides) {
  const name = ride.name;
  const carSeats = ride.seats.filter((s) => s.kind === 'coaster');
  ok(carSeats.length === ride.seats.length, `${name}: every seat is a coaster seat`);
  ok(carSeats.length >= 4, `${name}: has seats to land in`, `${carSeats.length}`);
  ok(ride.seats.every((s) => s.name === name), `${name}: seats carry the ride's name`);

  ride.reset();
  let phase = ride.phase();
  ok(!phase.running && phase.t === 0, `${name}: waits at the station first`);
  run(COASTER_HOLD - 0.5);
  phase = ride.phase();
  ok(!phase.running, `${name}: still stopped just before five seconds`);
  run(0.6);
  phase = ride.phase();
  ok(phase.running, `${name}: starts after five seconds`);

  // the whole lap, timed: how long it takes and how fast it moves
  const start = { x: ride.seats[0].x, y: ride.seats[0].y, z: ride.seats[0].z };
  let lapTime = 0;
  let maxStep = 0;
  let moved = { x: 0, z: 0 };
  let last = { x: start.x, z: start.z };
  let back = false;
  for (let i = 0; i < 6000 && !back; i += 1) {
    level.rides.update(DT);
    world.step();
    lapTime += DT;
    const s = ride.seats[0];
    maxStep = Math.max(maxStep, Math.hypot(s.x - last.x, s.z - last.z) / DT);
    last = { x: s.x, z: s.z };
    if (lapTime > 1 && !ride.phase().running) back = true;
  }
  ok(back, `${name}: completes the lap and stops again`);
  ok(lapTime > 10 && lapTime < 90, `${name}: the lap takes a sensible time`, `${lapTime.toFixed(1)} s`);
  // the speed a rider sees: no faster than a fairground coaster, and never stalled
  ok(maxStep > 1.5, `${name}: the cars really move`, `${maxStep.toFixed(1)} m/s`);
  ok(maxStep < 16, `${name}: the cars stay slow enough to watch`, `${maxStep.toFixed(1)} m/s`);

  // stopped for the full five seconds, then away again: three cycles running
  for (let cycle = 0; cycle < 3; cycle += 1) {
    const holdStart = ride.phase().hold;
    ok(!ride.phase().running, `${name}: cycle ${cycle + 1} ends stopped`);
    run(COASTER_HOLD - DT * 2);
    ok(!ride.phase().running, `${name}: cycle ${cycle + 1} is still stopped at 4.9 s`);
    run(0.2);
    ok(ride.phase().running, `${name}: cycle ${cycle + 1} leaves after five seconds`);
    // and back to the station
    let done = false;
    for (let i = 0; i < 6000 && !done; i += 1) {
      level.rides.update(DT);
      world.step();
      if (!ride.phase().running) done = true;
    }
    ok(done, `${name}: cycle ${cycle + 1} returns to the station`);
    ok(holdStart >= 0, `${name}: cycle ${cycle + 1} held a clock`);
  }

  // a body standing in a car at the station is in a seat, and the car is still
  ride.reset();
  run(COASTER_HOLD + 0.1); // leave, then come back
  let back2 = false;
  for (let i = 0; i < 6000 && !back2; i += 1) {
    level.rides.update(DT);
    world.step();
    if (!ride.phase().running) back2 = true;
  }
  const still = ride.seats[0];
  const before = { x: still.x, y: still.y, z: still.z };
  run(0.5);
  const after = ride.seats[0];
  ok(Math.hypot(after.x - before.x, after.z - before.z) < 0.01, `${name}: the stopped car does not drift`);
  const pelvis = { x: still.x, y: still.y + 0.5, z: still.z };
  const seat = level.rides.takeSeat(pelvis);
  ok(seat && seat.kind === 'coaster' && seat.name === name, `${name}: a body inside a car takes a seat`);

  // no car ever leaves the park or drops through the floor
  let minY = 99;
  let maxR = 0;
  ride.reset();
  for (let i = 0; i < 120; i += 1) {
    for (let k = 0; k < 5; k += 1) { level.rides.update(DT); world.step(); }
    for (const s of ride.seats) {
      ok(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z), `${name}: a seat is a real point`);
      minY = Math.min(minY, s.y);
      maxR = Math.max(maxR, Math.hypot(s.x - 80, s.z));
    }
  }
  ok(minY > 0.5, `${name}: the cars never sink through the track`, `${minY.toFixed(1)} m`);
  ok(maxR < 112, `${name}: the whole track stays inside the fence`, `${maxR.toFixed(0)} m`);
}

// the new coaster must really go upside down: one of its frames points down
const loop = rides.find((r) => /LOOP/.test(r.name));
ok(loop, 'the loop coaster exists');
let upsideDown = 0;
for (let i = 0; i <= 480; i += 1) {
  const t = i / 480;
  const p = loop.curve.getPointAt(t);
  const up = loop.upAt(t);
  if (up.y < -0.5 && p.y > 4) upsideDown += 1;
}
ok(upsideDown > 4, 'the loop coaster turns the rider upside down', `${upsideDown} samples`);
const loopLen = loop.curve.getLength();
ok(loopLen > 90 && loopLen < 260, 'the loop coaster is a full circuit', `${loopLen.toFixed(0)} m`);
let top = 0;
for (let i = 0; i <= 480; i += 1) top = Math.max(top, loop.curve.getPointAt(i / 480).y);
ok(top > 14, 'the loop coaster has a big climb', `${top.toFixed(1)} m`);

if (failures.length) {
  console.log(`coaster: ${failures.length} problem(s)`);
  for (const f of failures.slice(0, 20)) console.log(`  FAIL ${f}`);
  process.exit(1);
}
console.log(`OK: ${rides.length} coasters stop for five seconds, run the full track and take a rider`);
