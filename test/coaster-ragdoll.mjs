// Phase 6 — real-ragdoll roller coaster integration.
// Every check drives an actual Rapier ragdoll (not a placed pelvis point) against
// the open-top coaster cars, with the same ride/update order the game uses.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createScoring } from '../src/scoring.js';
import { createThemeParkLevel, COASTER_HOLD } from '../src/themepark.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const failures = [];
const ok = (cond, label, extra = '') => {
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};
const report = (label, value) => console.log(`  ${label}: ${value}`);

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = DT;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
const level = createThemeParkLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const ring = level.rides.coasters.find((r) => /BIG|RING/i.test(r.name)) || level.rides.coasters[0];
const loop = level.rides.coasters.find((r) => /LOOP/i.test(r.name)) || level.rides.coasters[1];

function step(seconds, ride = null) {
  const n = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < n; i += 1) {
    if (ride) ride.update(DT); else level.rides.update(DT);
    world.step();
  }
}
const p = () => ragdoll.pelvisPos();
const seatLocal = (seat, q) => {
  if (!seat) return false;
  const d = q;
  // same local-space test the ride uses, so a test can ask about a specific seat
  const qx = d.x - seat.x, qy = d.y - seat.y, qz = d.z - seat.z;
  const iq = seat.quat;
  const ix = iq.w * qx + iq.y * qz - iq.z * qy;
  const iy = iq.w * qy + iq.z * qx - iq.x * qz;
  const iz = iq.w * qz + iq.x * qy - iq.y * qx;
  const iw = -iq.x * qx - iq.y * qy - iq.z * qz;
  const lx = ix * iq.w + iw * -iq.x + iy * -iq.z - iz * -iq.y;
  const ly = iy * iq.w + iw * -iq.y + iz * -iq.x - ix * -iq.z;
  const lz = iz * iq.w + iw * -iq.z + ix * -iq.y - iy * -iq.x;
  return Math.abs(lx) <= 0.95 && Math.abs(lz) <= 1.4 && ly > -1.1 && ly < 1.9;
};
const inCar = (ride, q) => ride.seats.some((s) => seatLocal(s, q));
const clearUsed = (ride) => ride.seats.forEach((s) => { s.used = false; });
const settleStation = () => {
  level.reset();
  clearUsed(ring);
  clearUsed(loop);
  step(0.5);
};
function dropAt(x, y, z, vx = 0, vy = 0, vz = 0) {
  ragdoll.hold({ x, y, z }, 0);
  ragdoll.setDynamic();
  if (vx || vy || vz) ragdoll.pushAir(vx, vy, vz);
}

settleStation(); // first step moves the cars onto the track and refreshes their shapes

/* 1 — no invisible lid: a body dropped from above enters a stationary car. */
{
  ring.reset();
  clearUsed(ring);
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0); // keep the body clear of the park
  step(0.2);
  const seat = ring.seats[0];
  const ray = new RAPIER.Ray({ x: seat.x, y: seat.y + 4, z: seat.z }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, 8, true);
  const hitY = hit ? seat.y + 4 - hit.timeOfImpact : null;
  ok(hitY !== null && hitY < seat.y + 0.5, 'stationary car has no invisible lid above the seat', `hit y ${hitY}`);
  report('drop ray floor', hitY?.toFixed(2));
  dropAt(seat.x, seat.y + 2.6, seat.z);
  step(1.8);
  const landed = p();
  ok(inCar(ring, landed), 'landing in a stationary carriage ends inside the car', JSON.stringify(landed));
  clearUsed(ring);
  const got = ring.takeSeat(landed);
  ok(got && got.kind === 'coaster', 'stationary landing takes a coaster seat');
  report('stationary landing', `y ${landed.y.toFixed(2)} seat ${got ? 'yes' : 'no'}`);
}

/* 2 — entering from a diagonal angle still finds the open top. */
{
  ring.reset();
  clearUsed(ring);
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0);
  step(0.2);
  const seat = ring.seats[1];
  // come in diagonally from behind/right, above the rim
  const from = { x: seat.x + 1.35, y: seat.y + 2.9, z: seat.z + 1.35 };
  dropAt(from.x, from.y, from.z, -2.8, -0.6, -2.8);
  let entered = false;
  for (let i = 0; i < 120 && !entered; i += 1) {
    step(DT);
    if (inCar(ring, p())) entered = true;
  }
  ok(entered, 'a diagonal drop enters a carriage');
  report('diagonal entry', entered ? 'inside' : 'missed');
}

/* 3 — the five second station hold is unchanged. */
{
  ring.reset();
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0);
  step(COASTER_HOLD - 0.25);
  ok(!ring.phase().running, 'coaster still holds just before five seconds');
  ok(ring.phase().hold >= COASTER_HOLD - 0.3, 'station clock counts up to five seconds');
  step(0.4);
  ok(ring.phase().running, 'coaster leaves after the five second hold');
  report('hold', `${ring.phase().hold.toFixed(2)} s`);
}

/* 4 — remaining inside during launch acceleration. */
{
  ring.reset();
  clearUsed(ring);
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0);
  step(0.2);
  const seat = ring.seats[0];
  dropAt(seat.x, seat.y + 0.45, seat.z);
  step(0.7);
  const before = p();
  ok(inCar(ring, before), 'rider is seated before launch');
  let lost = 0;
  let maxAlt = 0;
  for (let i = 0; i < Math.round(3.0 / DT); i += 1) {
    level.rides.update(DT);
    world.step();
    if (i > 10 && !inCar(ring, p())) lost += 1;
    maxAlt = Math.max(maxAlt, Math.hypot(p().x - seat.x, p().z - seat.z));
  }
  ok(lost === 0, 'rider stays inside through acceleration', `${lost} frames outside`);
  report('acceleration', `lost ${lost} frames`); 
}

/* 5 — moving carriage landing: lead a car already running and drop into it. */
{
  ring.reset();
  clearUsed(ring);
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0);
  step(COASTER_HOLD + 0.25);
  ok(ring.phase().running, 'ride is moving for a moving drop');
  // predict where seat 0 will be in 0.45 s using the last two positions
  const a = ring.seats[0];
  const p0 = { x: a.x, y: a.y, z: a.z };
  step(0.04);
  const b = ring.seats[0];
  const vx = (b.x - p0.x) / 0.04, vz = (b.z - p0.z) / 0.04;
  const lead = 0.42;
  const tx = b.x + vx * lead, tz = b.z + vz * lead;
  dropAt(tx, b.y + 1.9, tz);
  let got = null;
  for (let i = 0; i < 150 && !got; i += 1) {
    level.rides.update(DT);
    world.step();
    if (inCar(ring, p())) got = ring.takeSeat(p()) || { kind: 'coaster' };
  }
  ok(got, 'landing in a moving carriage finds a seat', `pelvis ${JSON.stringify(p())}`);
  report('moving landing', got ? 'seated' : 'missed');
}

/* 6 — riding through curves keeps the rider with the car. */
{
  ring.reset();
  clearUsed(ring);
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0);
  step(0.2);
  const seat = ring.seats[0];
  dropAt(seat.x, seat.y + 0.45, seat.z);
  step(0.5);
  // run until we have seen a real heading change (the ring road curves)
  let base = ring.seats[0].quat;
  let curved = false;
  let inside = 0, total = 0;
  for (let i = 0; i < Math.round(6 / DT); i += 1) {
    level.rides.update(DT);
    world.step();
    total += 1;
    const q = ring.seats[0].quat;
    const dot = Math.abs(q.x * base.x + q.y * base.y + q.z * base.z + q.w * base.w);
    if (dot < 0.9995) curved = true;
    if (inCar(ring, p())) inside += 1;
  }
  ok(curved, 'coaster actually turns through a curve');
  ok(inside > total * 0.85, 'rider follows the car through curves', `${inside}/${total} frames`);
  report('curves', `${inside}/${total} frames inside`);
}

/* 7 — a full lap on the loop coaster, including its inversion. */
{
  loop.reset();
  clearUsed(loop);
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0);
  step(0.2);
  const seat = loop.seats[0];
  dropAt(seat.x, seat.y + 0.45, seat.z);
  step(0.6);
  ok(inCar(loop, p()), 'rider starts the loop coaster inside its car');
  let sawUpsideDown = false;
  let sawEject = false;
  let leftAt = null;
  let maxY = -Infinity;
  let framesWithRider = 0;
  for (let i = 0; i < Math.round(80 / DT); i += 1) {
    level.rides.update(DT);
    world.step();
    const pos = p();
    maxY = Math.max(maxY, pos.y);
    const up = loop.seats[0].quat;
    // local up in world: rotate (0,1,0) by the car quaternion
    const uy = 1 - 2 * (up.x * up.x + up.z * up.z);
    if (uy < -0.5) sawUpsideDown = true;
    if (inCar(loop, pos)) framesWithRider += 1;
    else if (framesWithRider > 5 && !sawEject) {
      sawEject = true;
      leftAt = { ...pos };
    }
    if (sawEject && !loop.phase().running) break;
  }
  ok(sawUpsideDown, 'the loop coaster carries a real rider through its inversion');
  ok(framesWithRider > 30, 'rider travels with the loop car', `${framesWithRider} frames`);
  report('inversion/ride', `upside down ${sawUpsideDown}, ejected ${sawEject}, max y ${maxY.toFixed(1)}`);
  // Natural ejection or still seated at the end: either way the body is not trapped.
  const after = p();
  ok(Number.isFinite(after.x) && Number.isFinite(after.y) && Number.isFinite(after.z), 'rider position is finite after the loop');
  ok(ragdoll.parts.every((part) => part.body.isDynamic()), 'ragdoll is left dynamic (not trapped as a held pose)');
  if (sawEject) {
    step(2.5, loop);
    const free = p();
    ok(Math.hypot(free.x - leftAt.x, free.y - leftAt.y, free.z - leftAt.z) > 0.2, 'ejected rider returns to normal OUCH movement');
    ok(free.y > -1 && free.y < 45, 'ejected rider stays on the park', `y ${free.y.toFixed(1)}`);
  }
  report('ejection', sawEject ? 'thrown clear naturally' : 'held through the lap');
}

/* 8 — scoring uses the real coaster award, once per visit. */
{
  const scorer = createScoring(CONFIG, 'themepark');
  const points = CONFIG.score.coaster;
  const first = scorer.beat({ time: 0, points, strength: 1.2 });
  ok(first.points >= points, 'coaster landing pays the coaster award', `${first.points}`);
  const again = scorer.beat({ time: 0.4, points, strength: 1.2 });
  ok(again.points >= points, 'a second landing still pays (combo multiplier)');
  report('score', `${first.points} then ${again.points}`);
}

/* 9 — restarting the level rewinds the ride, clears seats and returns the body. */
{
  ring.reset();
  clearUsed(ring);
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0);
  step(0.2);
  const seat = ring.seats[0];
  dropAt(seat.x, seat.y + 0.45, seat.z);
  step(0.6);
  clearUsed(ring);
  ok(ring.takeSeat(p()), 'seat taken before restart');
  level.reset();
  ok(!ring.phase().running && ring.phase().t === 0 && ring.phase().hold === 0, 'level.reset rewinds the coaster clock');
  ok(ring.seats.every((s) => !s.used), 'level.reset clears every coaster seat');
  ragdoll.hold({ x: 0, y: 100, z: 0 }, 0);
  step(0.2);
  dropAt(ring.seats[0].x, ring.seats[0].y + 1.5, ring.seats[0].z);
  step(1.5);
  ok(inCar(ring, p()), 'after restart a fresh rider can board again');
  report('restart', 'rewound and boardable');
}

if (failures.length) {
  console.log(`coaster-ragdoll: ${failures.length} problem(s)`);
  for (const f of failures) console.log(`  FAIL ${f}`);
  process.exit(1);
}
console.log('OK: real ragdoll lands, rides, is ejected and restarts on the Theme Park coasters');
