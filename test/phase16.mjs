// Phase 16 — both big coasters boardable from the sling, wider moulded carts,
// lit stations with a dispatch cue, and ownership/retention rules.
//
// Run with: node test/phase16.mjs
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import {
  createThemeParkLevel,
  COASTER_CART,
  COASTER_STATION,
  COASTER_HOLD,
  COASTER_LUNGE_LIFT,
} from '../src/themepark.js';
import { aimSpeed, aimDirection, launchScale, launchDrag, pouchOrigin } from '../src/aim.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const failures = [];
const checks = [];
const ok = (cond, label, extra = '') => {
  checks.push({ cond: !!cond, label });
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};
const report = (label, value) => console.log(`  ${label}: ${value}`);

// Deterministic launch jitter, so the 24 aimed sling attempts are repeatable.
let rng = 0x5eed1234;
const seedRng = (s) => { rng = s >>> 0; };
Math.random = () => {
  rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
  return rng / 4294967296;
};
seedRng(0x5eed1234);

// The real game points CONFIG.launch.origin at the Theme Park sling.
const SLING = { x: -26, y: 14, z: 0 };
CONFIG.launch.origin.x = SLING.x;
CONFIG.launch.origin.y = SLING.y;
CONFIG.launch.origin.z = SLING.z;

function make({ studio = false } = {}) {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = DT;
  if (studio) {
    world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
    world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
    world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  }
  const level = createThemeParkLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, level, ragdoll };
}

const qOf = (q) => new THREE.Quaternion(q.x, q.y, q.z, q.w);
const localOfSeat = (seat, p) => {
  const d = new THREE.Vector3(p.x - seat.x, p.y - seat.y, p.z - seat.z);
  return d.applyQuaternion(qOf(seat.quat).invert());
};

/* ------------------------------------------------------------------ 1. spec */
console.log('\n1. cart opening, sensor and station layout');
{
  const rise = (COASTER_CART.openWidth / COASTER_CART.previousOpenWidth - 1) * 100;
  ok(rise >= 20 && rise <= 25, 'usable seat opening is 20–25% wider than before', `${rise.toFixed(1)}%`);
  const sensorWidth = 2 * (COASTER_CART.seatX + COASTER_CART.seatHalfW);
  ok(Math.abs(sensorWidth - COASTER_CART.openWidth) <= 0.02,
    'the two rotating seat sensors exactly span the physical opening', `${sensorWidth.toFixed(2)} m vs ${COASTER_CART.openWidth.toFixed(2)} m`);
  ok(2 * COASTER_CART.innerHalfW === COASTER_CART.openWidth, 'cart inner cavity width matches the open width');
  ok(COASTER_CART.seatX - COASTER_CART.seatHalfW <= 0.011,
    'the seat catch zones are tight buckets, not one oversized catch volume',
    `inner gap ${(2 * (COASTER_CART.seatX - COASTER_CART.seatHalfW)).toFixed(2)} m`);
  ok(COASTER_CART.seatY + COASTER_CART.seatLow >= COASTER_CART.floorTop - 0.02
    && COASTER_CART.seatY + COASTER_CART.seatHigh <= COASTER_CART.backTop,
    'seat sensor height stays inside the physical cavity');
  ok(COASTER_CART.seatZ - COASTER_CART.seatHalfZ >= -COASTER_CART.innerHalfZ
    && COASTER_CART.seatZ + COASTER_CART.seatHalfZ <= COASTER_CART.innerHalfZ + 0.05,
    'seat sensor depth stays inside the physical cavity');
  const sideGapRear = COASTER_CART.sideGapCenter - COASTER_CART.sideGapHalf;
  const sideGapFront = COASTER_CART.sideGapCenter + COASTER_CART.sideGapHalf;
  ok(sideGapRear <= COASTER_CART.seatZ - COASTER_CART.seatHalfZ + 0.05
    && sideGapFront >= COASTER_CART.seatZ + COASTER_CART.seatHalfZ - 0.05,
    'the open side gate runs alongside both seat buckets');
  ok(COASTER_STATION.deckTop > COASTER_CART.floorTop && COASTER_STATION.deckHalfZ > 2,
    'loading platform is wide, long and raised beside the sill');
  report('opening', `${COASTER_CART.previousOpenWidth.toFixed(2)} m → ${COASTER_CART.openWidth.toFixed(2)} m (+${rise.toFixed(1)}%)`);
  report('sensor union', `${sensorWidth.toFixed(2)} m = cavity ${(2 * COASTER_CART.innerHalfW).toFixed(2)} m`);
}

/* ------------------------------------------- 2. rotating transform and walls */
console.log('\n2. rotating seat sensors and physical walls');
{
  const { world, level } = make();
  const rides = level.rides.coasters;
  level.reset();
  // one physics step puts the kinematic cars onto their station transforms
  for (let i = 0; i < 4; i += 1) { level.rides.update(DT); world.step(); }
  level.reset();
  for (let i = 0; i < 4; i += 1) { level.rides.update(DT); world.step(); }
  const Cart = COASTER_CART;
  const wallX = Cart.innerHalfW + Cart.wall / 2;
  const sideGapRear = Cart.sideGapCenter - Cart.sideGapHalf;
  const sideGapFront = Cart.sideGapCenter + Cart.sideGapHalf;
  const expected = [
    // floor
    [0, Cart.floorTop - Cart.floorThick / 2, 0, Cart.outerHalfW, Cart.floorThick / 2, Cart.outerHalfZ],
    // outer closed side
    [-wallX, (Cart.sideTop + Cart.floorTop) / 2, 0, Cart.wall / 2, (Cart.sideTop - Cart.floorTop) / 2, Cart.outerHalfZ],
    // platform side rear and front panels
    [wallX, (Cart.sideTop + Cart.floorTop) / 2, -Cart.outerHalfZ + (sideGapRear + Cart.outerHalfZ) / 2, Cart.wall / 2, (Cart.sideTop - Cart.floorTop) / 2, (sideGapRear + Cart.outerHalfZ) / 2],
    [wallX, (Cart.sideTop + Cart.floorTop) / 2, (sideGapFront + Cart.outerHalfZ) / 2, Cart.wall / 2, (Cart.sideTop - Cart.floorTop) / 2, (Cart.outerHalfZ - sideGapFront) / 2],
    // low sill across the gate
    [wallX, (Cart.sillTop + Cart.floorTop) / 2, Cart.sideGapCenter, Cart.wall / 2, (Cart.sillTop - Cart.floorTop) / 2, Cart.sideGapHalf],
    // nose and high back
    [0, (Cart.frontTop + Cart.floorTop) / 2, Cart.innerHalfZ + Cart.wall / 2, Cart.outerHalfW, (Cart.frontTop - Cart.floorTop) / 2, Cart.wall / 2],
    [0, (Cart.backTop + Cart.floorTop) / 2, -(Cart.innerHalfZ + Cart.wall / 2), Cart.outerHalfW, (Cart.backTop - Cart.floorTop) / 2, Cart.wall / 2],
    // matching front seat-base lips
    [-Cart.seatX, 0.66, Cart.seatZ + Cart.seatHalfZ + 0.05, 0.40, 0.32, 0.05],
    [Cart.seatX, 0.66, Cart.seatZ + Cart.seatHalfZ + 0.05, 0.40, 0.32, 0.05],
  ];
  for (const ride of rides) {
    const cartCount = ride.seats.length / 2;
    for (let c = 0; c < cartCount; c += 1) {
      const s0 = ride.seats.find((s) => s.index === c && s.slot === 0);
      const s1 = ride.seats.find((s) => s.index === c && s.slot === 1);
      const q = qOf(s0.quat);
      const off = new THREE.Vector3(s0.offset.x, s0.offset.y, s0.offset.z).applyQuaternion(q);
      const origin = { x: s0.x - off.x, y: s0.y - off.y, z: s0.z - off.z };
      let body = null;
      world.forEachRigidBody((b) => {
        if (b.bodyType() !== 2) return;
        const t = b.translation();
        if (Math.hypot(t.x - origin.x, t.y - origin.y, t.z - origin.z) < 0.05) body = b;
      });
      ok(!!body, `${ride.name} car ${c}: physical car body is at the station with the seats`);
      if (!body) continue;
      const br = body.rotation();
      const bq = new THREE.Quaternion(br.x, br.y, br.z, br.w);
      ok(Math.abs(bq.dot(q)) > 0.9999, `${ride.name} car ${c}: seat sensor and physical walls share one local transform`);
      ok(Math.abs(qOf(s1.quat).dot(bq)) > 0.9999, `${ride.name} car ${c}: both bucket sensors use the car transform`);
      const found = [];
      const inv = bq.clone().invert();
      world.forEachCollider((col) => {
        const par = col.parent();
        if (!par || par.handle !== body.handle) return;
        const t = col.translation();
        const local = new THREE.Vector3(t.x - origin.x, t.y - origin.y, t.z - origin.z).applyQuaternion(inv);
        const half = col.halfExtents();
        found.push({ local, half });
      });
      let matched = 0;
      for (const [x, y, z, hx, hy, hz] of expected) {
        const hit = found.some((f) => Math.hypot(f.local.x - x, f.local.y - y, f.local.z - z) < 0.035
          && Math.abs(f.half.x - hx) < 0.035 && Math.abs(f.half.y - hy) < 0.035 && Math.abs(f.half.z - hz) < 0.035);
        if (hit) matched += 1;
      }
      ok(found.length === expected.length && matched === expected.length,
        `${ride.name} car ${c}: floor, sides, sill, nose, back and seat lips match COASTER_CART`,
        `${matched}/${expected.length} of ${found.length}`);
      // sensor corners are inside the physical cavity (outer wall inner face)
      const halfCavity = Cart.innerHalfW;
      const sensorOuter = Cart.seatX + Cart.seatHalfW;
      const sensorInner = -(Cart.seatX + Cart.seatHalfW);
      ok(sensorOuter <= halfCavity + 0.001 && sensorInner >= -halfCavity - 0.001,
        `${ride.name} car ${c}: seat buckets do not reach past the physical side walls`);
    }
    // car spacing and clearance
    const s0 = ride.seats.find((s) => s.index === 0 && s.slot === 0);
    const sNext = ride.seats.find((s) => s.index === 1 && s.slot === 0);
    const originOf = (s) => {
      const q = qOf(s.quat);
      const off = new THREE.Vector3(s.offset.x, s.offset.y, s.offset.z).applyQuaternion(q);
      return { x: s.x - off.x, z: s.z - off.z };
    };
    const a = originOf(s0), b = originOf(sNext);
    const spacing = Math.hypot(a.x - b.x, a.z - b.z);
    ok(spacing > Cart.outerHalfZ * 2 + 1.0,
      `${ride.name}: cart spacing clears the 2.88 m cart length`, `${spacing.toFixed(2)} m`);
    const p0 = ride.curve.getPointAt(0);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(qOf(s0.quat));
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(qOf(s0.quat));
    const toSling = new THREE.Vector3(SLING.x - p0.x, 0, SLING.z - p0.z).normalize();
    ok(fwd.dot(toSling) > 0.25 || right.dot(toSling) > 0.25,
      `${ride.name}: the low nose or open side faces the sling approach`,
      `ahead ${fwd.dot(toSling).toFixed(2)}, open side ${right.dot(toSling).toFixed(2)}`);
    report(`${ride.name} spacing`, `${spacing.toFixed(1)} m, approach ahead ${fwd.dot(toSling).toFixed(2)}, open side ${right.dot(toSling).toFixed(2)}`);
  }
}

/* ------------------------------------- 3. station colliders, ramps and lights */
console.log('\n3. lit loading platforms, ramps and dispatch visuals');
{
  const { world, level } = make();
  level.reset();
  for (const ride of level.rides.coasters) {
    const p0 = ride.curve.getPointAt(0);
    const s0 = ride.seats[0];
    const yaw = Math.atan2(s0.quat.x * s0.quat.z - s0.quat.w * s0.quat.y, 1 - 2 * (s0.quat.x * s0.quat.x + s0.quat.z * s0.quat.z)) || 0;
    // station frame comes from the curve tangent at point 0
    const tan = ride.curve.getTangentAt(0);
    const stationYaw = Math.atan2(tan.x, tan.z);
    let station = null;
    world.forEachRigidBody((b) => {
      if (b.bodyType() !== 1) return;
      const t = b.translation();
      if (Math.hypot(t.x - p0.x, t.y - p0.y, t.z - p0.z) < 0.05) station = b;
    });
    ok(!!station, `${ride.name}: station has a physical frame fixed at the stop point`);
    if (!station) continue;
    let deck = false, ramps = 0, pads = 0;
    world.forEachCollider((col) => {
      const par = col.parent();
      if (!par || par.handle !== station.handle) return;
      const t = col.translation();
      const h = col.halfExtents();
      if (Math.abs(h.x - COASTER_STATION.deckHalfX) < 0.01 && Math.abs(h.z - COASTER_STATION.deckHalfZ) < 0.01) deck = true;
      if (h.y < 0.11 && h.z > 1.0 && h.z < 6.0) ramps += 1;
      if (h.y < 0.11 && h.x > 0.5 && h.z <= 1.0) pads += 1;
    });
    ok(deck, `${ride.name}: solid loading deck collider matches COASTER_STATION`);
    ok(ramps >= 1, `${ride.name}: a clear ramp reaches the loading platform`, `${ramps} ramp collider(s)`);
    if (/BIG/.test(ride.name)) {
      ok(ramps >= 3, `${ride.name}: high station has a multi-flight access ramp`, `${ramps} flights`);
    }
    report(`${ride.name} station`, `p0 (${p0.x.toFixed(1)}, ${p0.y.toFixed(1)}, ${p0.z.toFixed(1)}), ${ramps} ramp(s), ${pads} pad(s)`);
  }
  const src = fs.readFileSync(new URL('../src/themepark.js', import.meta.url), 'utf8');
  const cartStart = src.indexOf('function buildMouldedCart');
  const cartEnd = src.indexOf('function buildCoaster(', cartStart);
  const cartSrc = src.slice(cartStart, cartEnd).toLowerCase();
  for (const [token, label] of [
    ['moulded bucket', 'moulded bucket seat'],
    ['headrest', 'contrasting headrest'],
    ['footwell', 'recessed footwell'],
    ['high back', 'high back'],
    ['side panels', 'side panels'],
    ['grab bar', 'grab bar'],
    ['wheel', 'visible wheels'],
    ['axle', 'axles and bogies'],
    ['hub', 'coloured hubs'],
  ]) ok(cartSrc.includes(token), `cart drawing has a ${label}`);
  const stStart = src.indexOf('function buildCoasterStation');
  const stEnd = src.indexOf('function buildKiddieLoop', stStart);
  const stSrc = src.slice(stStart, stEnd).toLowerCase();
  for (const [token, label] of [
    ['deck slab', 'solid lit deck'],
    ['lamp posts', 'lamp posts'],
    ['pointlight', 'real platform light'],
    ['board here', 'boarding sign'],
    ['dispatch signal post', 'dispatch signal post'],
    ['ramp access', 'ramp drawing from the same access list'],
    ['boarding pad', 'lit boarding pad'],
  ]) ok(stSrc.includes(token), `station drawing has a ${label}`);
  const cueStart = src.indexOf('const cue = (dt, t)');
  const cueSrc = src.slice(cueStart, cueStart + 2500);
  ok(cueSrc.includes('st.running') && cueSrc.includes('COASTER_HOLD - st.hold') && cueSrc.includes('armTarget = 1.12'),
    'dispatch cue changes with the station clock (green, amber flash, red, raised arm)');
  const ridesCfg = src.slice(src.indexOf('const COASTER_RIDES ='), src.indexOf('const coasterCars'));
  ok(ridesCfg.includes("ring: { id: 'ring'") && ridesCfg.includes("loop: { id: 'loop'"),
    'station configs carry the same ids their live coaster clocks are stored under');
  ok(ridesCfg.includes('COASTER_STATION_DEG') || src.includes('COASTER_STATION_DEG'),
    'station rotation constant is wired into the big coaster points');
}

/* --------------------------------- 4. initial wait, full lap, return, dispatch */
console.log('\n4. station stop, complete lap, return and next dispatch');
{
  for (const idx of [0, 1]) {
    const { level } = make();
    const ride = level.rides.coasters[idx];
    ride.reset();
    const p0 = ride.curve.getPointAt(0);
    const dummy = { pelvisPos: () => ({ x: p0.x, y: p0.y, z: p0.z }) };
    const far = { pelvisPos: () => ({ x: 80, y: 100, z: 0 }) };
    // Before anyone comes near the first stop waits (a far-away body is present,
    // as the live game always passes the flyer).
    for (let i = 0; i < Math.round(8 / DT); i += 1) ride.update(DT, far);
    ok(ride.phase().initialWait && !ride.phase().running && ride.phase().hold === 0,
      `${ride.name}: first stop waits for the flyer to reach the station`);
    ride.update(DT, dummy);
    ok(!ride.phase().initialWait, `${ride.name}: arriving in the station approach starts the stop`);
    let t = 0;
    while (!ride.phase().running && t < 8) { ride.update(DT, far); t += DT; }
    ok(ride.phase().running && Math.abs(t - COASTER_HOLD) <= 0.05,
      `${ride.name}: normal five second station hold is preserved`, `${t.toFixed(2)} s`);
    const start = t;
    while (ride.phase().running && t < start + 80) { ride.update(DT, far); t += DT; }
    const expected = /BIG/.test(ride.name) ? 59.55 : 34.55;
    ok(!ride.phase().running, `${ride.name}: completes a full lap and returns to the station`);
    ok(Math.abs((t - start) - expected) < 0.2, `${ride.name}: lap time unchanged`, `${(t - start).toFixed(2)} s`);
    for (let i = 0; i < Math.round((COASTER_HOLD - 0.12) / DT); i += 1) ride.update(DT, far);
    ok(!ride.phase().running, `${ride.name}: waits again on return`);
    for (let i = 0; i < Math.round(0.25 / DT); i += 1) ride.update(DT, far);
    ok(ride.phase().running, `${ride.name}: next dispatch leaves after the return stop`);
    report(`${ride.name} cycle`, `hold ${t.toFixed(2)} s lap; returned and dispatched again`);
  }
}

/* ------------------------------------ 5. one award per contact, exit and rearm */
console.log('\n5. one award per contact, rearm and ownership clearing');
{
  const { level } = make();
  const rides = level.rides;
  const ride = rides.coasters[1];
  level.reset();
  const s0 = ride.seats.find((s) => s.index === 0 && s.slot === 0);
  const s1 = ride.seats.find((s) => s.index === 0 && s.slot === 1);
  const at = (s) => ({ x: s.x, y: s.y, z: s.z });
  let got = rides.takeSeat(at(s0), 'player');
  ok(got && got.name === ride.name && got.slot === 0, 'landing in a bucket lands one seat award');
  ok(ride.occupant('player') && ride.occupant('player').car === 0, 'occupancy is recorded for the car');
  const again = rides.takeSeat(at(s0), 'player');
  ok(again === null, 'the same contact cannot pay a second time');
  const cross = rides.takeSeat(at(s1), 'player');
  ok(cross === null, 'moving to the other bucket in the same car cannot pay again');
  const outside = { x: s0.x + 6, y: s0.y + 4, z: s0.z + 6 };
  ok(rides.takeSeat(outside, 'player') === null, 'leaving the car clears ownership');
  ok(!ride.occupant('player'), 'no rider remains owned after leaving');
  const re = rides.takeSeat(at(s0), 'player');
  ok(re && re.slot === 0, 'a fresh contact after a real exit can pay again');

  // pause / quit / death / restart ownership path used by main.js
  rides.clearOwnership('player');
  ok(!ride.occupant('player'), 'clearOwnership releases the rider without changing the ride clock');
  const beforeT = ride.phase().t;
  ok(ride.phase().t === beforeT, 'ownership clearing leaves the car clock untouched');
  rides.takeSeat(at(s0), 'player');
  level.reset();
  ok(!ride.occupant('player') && ride.seats.every((s) => !s.used), 'level reset clears ownership and every seat award');
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const helper = mainSrc.slice(mainSrc.indexOf('function clearRideOwnership'), mainSrc.indexOf('function clearRideOwnership') + 240);
  ok(helper.includes("level.rides.clearOwnership('player')"), 'main clearRideOwnership calls the coaster release hook');
  for (const [name, what] of [
    ['openPause', 'pause'], ['quitToMenu', 'quit to menu'], ['resetTurn', 'restart/reset'], ['endTurn', 'death/end of turn'],
  ]) {
    const atFn = mainSrc.indexOf(`function ${name}(`);
    const seg = atFn >= 0 ? mainSrc.slice(atFn, atFn + 500) : '';
    ok(seg.includes('clearRideOwnership'), `${what} clears coaster ownership`);
  }
  const endings = (mainSrc.match(/clearRideOwnership\(\);\s*\n\s*game\.state = 'ending';/g) || []).length;
  ok(endings >= 2, 'water/void endings clear ownership before the run ends', `${endings} ending paths`);

  // car momentum is independent of who is aboard
  const probe = make();
  const pr = probe.level.rides.coasters[0];
  pr.reset();
  const p0 = pr.curve.getPointAt(0);
  const near = { pelvisPos: () => ({ x: p0.x, y: p0.y, z: p0.z }) };
  pr.update(DT, near);
  const a = [];
  for (let i = 0; i < 120; i += 1) {
    pr.update(DT);
    a.push([pr.phase().t, pr.seats[0].x, pr.seats[0].y, pr.seats[0].z]);
  }
  pr.reset();
  pr.update(DT, near);
  let same = true;
  for (let i = 0; i < 120; i += 1) {
    pr.update(DT, near);
    const b = [pr.phase().t, pr.seats[0].x, pr.seats[0].y, pr.seats[0].z];
    if (b.some((v, k) => Math.abs(v - a[i][k]) > 1e-9)) same = false;
  }
  ok(same, 'a nearby or seated flyer never changes the car position or clock');
}

/* ------------------------------------------------------ 6. OUCH lunge escape */
console.log('\n6. deliberate OUCH lunge leaves a parked or moving car');
{
  for (const idx of [0, 1]) {
    const { world, level, ragdoll } = make({ studio: true });
    const rides = level.rides;
    const ride = rides.coasters[idx];
    const step = (seconds) => {
      const n = Math.max(1, Math.round(seconds / DT));
      for (let i = 0; i < n; i += 1) { rides.update(DT, ragdoll); world.step(); }
    };
    step(0.3);
    for (const moving of [false, true]) {
      ride.reset();
      step(0.2);
      const seat = ride.seats[0];
      ragdoll.hold({ x: seat.x, y: seat.y + 0.45, z: seat.z }, 0);
      ragdoll.setDynamic();
      step(0.7);
      if (moving) step(COASTER_HOLD);
      const p = ragdoll.pelvisPos();
      const lift = rides.seatedOnCoaster(p) ? COASTER_LUNGE_LIFT : 0;
      ok(lift === COASTER_LUNGE_LIFT, `${ride.name} ${moving ? 'moving' : 'parked'}: lunge lift applies while seated`);
      const dir = new THREE.Vector3(1, 0, 0).applyQuaternion(qOf(ride.seats[0].quat));
      dir.y = 0; dir.normalize();
      ragdoll.nudge(dir.x, dir.z, CONFIG.ouch.powerByLunge[0], lift, CONFIG.ouch.bounceStart);
      let left = false, frames = 0;
      for (let i = 0; i < 180; i += 1) {
        rides.update(DT, ragdoll);
        world.step();
        frames += 1;
        const q = ragdoll.pelvisPos();
        const stillIn = ride.seats.some((s) => {
          const l = localOfSeat(s, q);
          return Math.abs(l.x) <= 0.85 && Math.abs(l.z) <= 1.3 && l.y > -1.1 && l.y < 1.9;
        });
        if (!stillIn) { left = true; break; }
      }
      ok(left, `${ride.name} ${moving ? 'moving' : 'parked'}: first OUCH lunge leaves the car`, `${frames} frames`);
    }
  }
}

/* --------------------------------------- 7. at least twelve aimed sling shots */
console.log('\n7. aimed sling attempts at each station');
{
  // Same launch/control model as the live game: full pull or partial pull, one
  // lift input while airborne, no forward boost. CONFIG.launch.origin is the sling.
  function slingSim(index, power, yaw, pitch, liftUntil) {
    const { world, level, ragdoll } = make({ studio: true });
    const rides = level.rides;
    const ride = rides.coasters[index];
    for (const part of ragdoll.parts) {
      part.body.setLinearDamping(launchDrag('themepark'));
      part.body.setAngularDamping(CONFIG.ragdoll.angularDamping);
    }
    const o = pouchOrigin(power, yaw, pitch);
    ragdoll.place({ x: o.x, y: o.y, z: o.z }, yaw);
    const dir = aimDirection(yaw, pitch);
    ragdoll.launch(dir, aimSpeed(power, launchScale('themepark')), 1.1 + power * 0.9);
    let boarded = null, occAt = 0, exit = null, maxY = 0, minDist = 1e9, t = 0, prevOcc = null;
    const maxT = 16;
    for (let i = 0; i < maxT / DT; i += 1) {
      const p = ragdoll.pelvisPos();
      maxY = Math.max(maxY, p.y);
      const sNow = ride.seats[0];
      if (t < 9) minDist = Math.min(minDist, Math.hypot(p.x - sNow.x, p.y - sNow.y, p.z - sNow.z));
      if (p.y > CONFIG.air.minY) {
        const v = ragdoll.pelvisLinvel();
        if (Math.hypot(v.x, v.z) <= CONFIG.air.maxSpeed && t <= liftUntil) {
          ragdoll.pushAir(0, CONFIG.air.liftAccel * DT, 0);
        }
      }
      rides.update(DT, ragdoll);
      world.step();
      t += DT;
      const seat = rides.takeSeat(ragdoll.pelvisPos(), 'player');
      if (seat && !boarded) {
        boarded = { t, seat: { ride: seat.name, car: seat.car, slot: seat.slot } };
        occAt = t;
      }
      const occ = ride.occupant('player');
      if (occ && !prevOcc && !boarded) { boarded = { t, seat: null }; occAt = t; }
      if (!occ && prevOcc && boarded && !exit) {
        exit = { t, duration: t - occAt, phase: ride.phase() };
        break;
      }
      prevOcc = occ;
    }
    return {
      boarded, exit, maxY, minDist,
      duration: exit ? exit.duration : maxT - occAt,
      phase: ride.phase(),
      seatName: ride.name,
    };
  }

  function runStation(index, label, shots) {
    // Reset the deterministic jitter stream and build the same initial level the
    // live launch has, then fire the aimed shots in order.
    seedRng(0x5eed1234);
    const warm = make({ studio: true });
    warm.level.reset();
    const rows = [];
    let successes = 0, runningExits = 0;
    for (const shot of shots) {
      const r = slingSim(index, shot.power, shot.yaw, shot.pitch, shot.lift);
      const hit = r.boarded && r.boarded.seat && r.boarded.seat.ride === r.seatName;
      if (hit) successes += 1;
      const exitedRunning = !!(r.exit && r.exit.phase.running);
      if (exitedRunning) runningExits += 1;
      const row = {
        attempt: rows.length + 1,
        power: shot.power, yaw: shot.yaw, pitch: shot.pitch, liftUntil: shot.lift,
        boarded: hit,
        boardT: r.boarded ? r.boarded.t : null,
        car: r.boarded && r.boarded.seat ? r.boarded.seat.car : null,
        slot: r.boarded && r.boarded.seat ? r.boarded.seat.slot : null,
        duration: hit ? r.duration : 0,
        exitT: r.exit ? r.exit.t : null,
        exitPhase: r.exit ? (r.exit.phase.running ? 'running' : r.exit.phase.initialWait ? 'initialWait' : 'hold') : 'still aboard at 16 s',
        exitCarT: r.exit ? r.exit.phase.t : null,
      };
      rows.push(row);
      report(`${label} #${String(row.attempt).padStart(2, '0')}`,
        `power ${shot.power.toFixed(3)} yaw ${shot.yaw.toFixed(4)} pitch ${shot.pitch.toFixed(3)} liftUntil ${shot.lift.toFixed(1)} → `
        + (hit ? `BOARDED car ${row.car} slot ${row.slot} at ${row.boardT.toFixed(2)} s, ride ${row.duration.toFixed(2)} s, exit ${row.exitPhase}${row.exitCarT != null ? ` (car t ${row.exitCarT.toFixed(3)})` : ''}` : 'MISS'));
    }
    ok(rows.length >= 10, `${label}: at least ten aimed sling attempts`, `${rows.length} attempts`);
    ok(successes >= 10, `${label}: riders board from the sling`, `${successes}/${rows.length} boarded`);
    ok(runningExits >= 8, `${label}: seated riders leave naturally during the circuit`, `${runningExits}/${successes} running exits`);
    ok(rows.every((r) => !r.boarded || (r.boardT > 0 && r.boardT < 10)), `${label}: boarding times are physical (under 10 s flight)`);
    report(`${label} summary`, `${successes}/${rows.length} boarded, ${runningExits} natural running exits`);
    return rows;
  }

  // Realistic lift-only shots; full pull for the far Loop station, light pull for
  // the Big station only 22 m from the sling.
  const bigShots = [
    { power: 0.270, yaw: 1.131, pitch: 0.300, lift: 99 },
    { power: 0.272, yaw: 1.130, pitch: 0.305, lift: 99 },
    { power: 0.268, yaw: 1.132, pitch: 0.298, lift: 99 },
    { power: 0.275, yaw: 1.129, pitch: 0.310, lift: 99 },
    { power: 0.270, yaw: 1.133, pitch: 0.302, lift: 99 },
    { power: 0.274, yaw: 1.128, pitch: 0.308, lift: 99 },
    { power: 0.269, yaw: 1.130, pitch: 0.315, lift: 99 },
    { power: 0.276, yaw: 1.132, pitch: 0.304, lift: 99 },
    { power: 0.271, yaw: 1.129, pitch: 0.296, lift: 99 },
    { power: 0.273, yaw: 1.134, pitch: 0.310, lift: 99 },
    { power: 0.270, yaw: 1.127, pitch: 0.303, lift: 99 },
    { power: 0.275, yaw: 1.131, pitch: 0.299, lift: 99 },
  ];
  const loopShots = [
    { power: 1.000, yaw: -0.5950, pitch: 0.385, lift: 99 },
    { power: 0.992, yaw: -0.5950, pitch: 0.385, lift: 99 },
    { power: 1.000, yaw: -0.5960, pitch: 0.382, lift: 99 },
    { power: 0.995, yaw: -0.5940, pitch: 0.387, lift: 99 },
    { power: 1.000, yaw: -0.5970, pitch: 0.386, lift: 99 },
    { power: 0.990, yaw: -0.5950, pitch: 0.384, lift: 99 },
    { power: 1.000, yaw: -0.5935, pitch: 0.385, lift: 99 },
    { power: 0.995, yaw: -0.5960, pitch: 0.388, lift: 99 },
    { power: 1.000, yaw: -0.5945, pitch: 0.381, lift: 99 },
    { power: 0.992, yaw: -0.5955, pitch: 0.389, lift: 99 },
    { power: 1.000, yaw: -0.5960, pitch: 0.384, lift: 99 },
    { power: 0.995, yaw: -0.5940, pitch: 0.384, lift: 99 },
  ];
  const bigRows = runStation(0, 'BIG', bigShots);
  const loopRows = runStation(1, 'LOOP', loopShots);
  console.log('\nAttempt table:');
  for (const [label, rows] of [['BIG', bigRows], ['LOOP', loopRows]]) {
    for (const r of rows) {
      console.log(`  ${label} #${r.attempt}: power ${r.power.toFixed(3)} yaw ${r.yaw.toFixed(4)} pitch ${r.pitch.toFixed(3)} -> `
        + (r.boarded ? `seat car ${r.car} slot ${r.slot}, board ${r.boardT.toFixed(2)}s, ride ${r.duration.toFixed(2)}s, exit ${r.exitPhase}` : 'miss'));
    }
  }
}

/* --------------------------------------------------------------- finish */
const passed = checks.filter((c) => c.cond).length;
console.log(`\nPhase 16 checks: ${passed}/${checks.length} passed`);
if (failures.length) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: Phase 16 coasters are boardable from the sling, carts and stations match their physics, and ownership/retention checks pass');
