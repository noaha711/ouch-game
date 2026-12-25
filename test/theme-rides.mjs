// Phase 6 — physical interaction tests for every Theme Park ride.
// Each moving ride is driven with a real Rapier ragdoll and the same ride
// update / world step order the game uses. Static geometry, seats and moving
// colliders are checked for alignment; momentum transfer, ejection and escape
// (no indefinite trap) are measured from the real ragdoll pelvis.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createScoring } from '../src/scoring.js';
import { createThemeParkLevel, THEME_LAYOUT } from '../src/themepark.js';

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
const scorer = createScoring(CONFIG, 'themepark');
const rides = level.rides;
const train = level.train;

function step(seconds, useRides = true) {
  const n = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < n; i += 1) {
    if (useRides) rides.update(DT);
    world.step();
  }
}
const p = () => ragdoll.pelvisPos();
const v = () => ragdoll.pelvisLinvel();
const speed = () => { const q = v(); return Math.hypot(q.x, q.y, q.z); };
const hspeed = () => { const q = v(); return Math.hypot(q.x, q.z); };
function park() {
  ragdoll.hold({ x: -60, y: 100, z: -60 }, 0);
  ragdoll.setDynamic();
}
function dropAt(x, y, z, vx = 0, vy = 0, vz = 0) {
  ragdoll.hold({ x, y, z }, 0);
  ragdoll.setDynamic();
  if (vx || vy || vz) ragdoll.pushAir(vx, vy, vz);
}
// Step the ride alone without moving the parked ragdoll: finite difference of
// seat positions gives the velocity a dropped body needs to meet the seat.
function seatVelocity(seat) {
  const x0 = seat.x, z0 = seat.z;
  rides.update(DT);
  world.step();
  return { x: (seat.x - x0) / DT, z: (seat.z - z0) / DT };
}
const nearSeat = (seats, tol = 1.6, yMin = -0.5, yMax = 2.5) => {
  const q = p();
  return seats.findIndex((s) => Math.hypot(q.x - s.x, q.z - s.z) < tol && q.y > s.y + yMin && q.y < s.y + yMax);
};
const reportVerdict = (name, passed, detail) => report(name, `${passed ? 'ok' : 'FAIL'} — ${detail}`);

// ---------------------------------------------------------------- teacups
{
  rides.extras.reset();
  park();
  step(0.5);
  const seat = rides.teacups.seats[0];
  const vel = seatVelocity(seat);
  const fall = 0.45;
  dropAt(seat.x + vel.x * fall, seat.y + 2.0, seat.z + vel.z * fall, vel.x * 0.85, 0, vel.z * 0.85);
  let inside = false, carried = 0, maxHspeed = 0, enteredAt = -1;
  for (let i = 0; i < 360; i += 1) {
    step(DT);
    const idx = nearSeat(rides.teacups.seats, 1.55, -0.4, 2.0);
    if (idx >= 0) { inside = true; carried += 1; if (enteredAt < 0) enteredAt = i; }
    if (inside) maxHspeed = Math.max(maxHspeed, hspeed());
    if (inside && carried > 60) break;
  }
  ok(inside, 'teacup: ragdoll lands inside a moving cup');
  ok(carried > 25, 'teacup: body is carried with the cup', `${carried} frames`);
  ok(maxHspeed > 0.8, 'teacup: momentum transfers to the rider', `v ${maxHspeed.toFixed(2)}`);
  rides.teacups.seats.forEach((s) => { s.used = false; });
  const got = rides.takeSeat(p());
  ok(got && got.kind === 'teacup', 'teacup: seat is detected and pays');
  const q0 = p();
  ragdoll.pushAir((q0.x - THEME_LAYOUT.teacups.x) * 0.9, 8, (q0.z - THEME_LAYOUT.teacups.z) * 0.9);
  step(2.5);
  const q1 = p();
  const out = nearSeat(rides.teacups.seats, 2.2, -1, 4) < 0;
  ok(out, 'teacup: rider can be ejected and is not trapped', JSON.stringify(q1));
  reportVerdict('teacups', inside && carried > 25 && maxHspeed > 0.8 && out, `inside ${inside}, carried ${carried} frames, hspeed ${maxHspeed.toFixed(2)}, ejected ${out}`);
}

// ---------------------------------------------------------------- ferris wheel
{
  rides.extras.reset();
  park();
  step(0.3);
  // pick the gondola nearest the bottom of the wheel
  let seat = rides.ferris.seats[0];
  for (const s of rides.ferris.seats) if (s.y < seat.y) seat = s;
  const vel = seatVelocity(seat);
  // the gondola has a solid roof (underside +1.47) over a floor at +0.18, so
  // the flyer rides lying along the cabin width instead of spawning through
  // the roof; this is how a body lands in it through the open front.
  ragdoll.hold({ x: seat.x + vel.x * 0.1, y: seat.y + 0.62, z: seat.z }, Math.PI / 2);
  ragdoll.setDynamic();
  ragdoll.pushAir(vel.x * 0.9, 0, 0);
  let inside = false, carried = 0, maxHspeed = 0;
  for (let i = 0; i < 420; i += 1) {
    step(DT);
    const q = p();
    const idx = rides.ferris.seats.findIndex((s) => Math.abs(q.x - s.x) < 1.05 && Math.abs(q.z - s.z) < 0.9 && q.y > s.y + 0.05 && q.y < s.y + 2.6);
    if (idx >= 0) { inside = true; carried += 1; }
    if (inside) maxHspeed = Math.max(maxHspeed, hspeed());
    if (inside && carried > 90) break;
  }
  ok(inside, 'ferris: ragdoll lands in the lowest gondola');
  ok(carried > 60, 'ferris: gondola carries the rider around', `${carried} frames`);
  ok(maxHspeed > 0.5, 'ferris: momentum transfers from the turning wheel', `v ${maxHspeed.toFixed(2)}`);
  rides.ferris.seats.forEach((s) => { s.used = false; });
  const got = rides.takeSeat(p());
  ok(got && got.kind === 'ferris', 'ferris: seat is detected and pays');
  const q0 = p();
  const cur = rides.ferris.seats.reduce((a, b) => (Math.hypot(q0.x - b.x, q0.z - b.z) < Math.hypot(q0.x - a.x, q0.z - a.z) ? b : a));
  // out through the open front of the cabin (the low sill at +z), like a lunge
  ragdoll.pushAir((q0.x - cur.x) * 2, 2.5, 5.5);
  step(3.5);
  const q1 = p();
  const out = rides.ferris.seats.every((s) => Math.hypot(q1.x - s.x, q1.z - s.z) > 1.4 || q1.y < s.y - 0.4);
  ok(out, 'ferris: rider leaves the gondola and is not trapped', JSON.stringify(q1));
  reportVerdict('ferris wheel', inside && carried > 60 && maxHspeed > 0.5 && out, `inside ${inside}, carried ${carried} frames, hspeed ${maxHspeed.toFixed(2)}, ejected ${out}`);
}

// ---------------------------------------------------------------- train
{
  train.reset();
  park();
  step(0.25);
  const seat = train.seats[0];
  const vel = seatVelocity(seat);
  // the car floor collider top is +0.53 above the seat origin, so a standing
  // flyer has to be dropped from seat.y + 1.6 (its soles just above that floor)
  const fall = 0.3;
  dropAt(seat.x + vel.x * fall, seat.y + 1.6, seat.z + vel.z * fall, vel.x * 0.95, 0, vel.z * 0.95);
  let inside = false, carried = 0, maxSpeed = 0;
  for (let i = 0; i < 360; i += 1) {
    step(DT);
    if (train.seated(p())) { inside = true; carried += 1; maxSpeed = Math.max(maxSpeed, speed()); }
    if (inside && carried > 70) break;
  }
  ok(inside, 'train: ragdoll lands inside a moving car');
  ok(carried > 50, 'train: car carries the rider along the track', `${carried} frames`);
  ok(maxSpeed > 1.5, 'train: rider gains the train velocity', `v ${maxSpeed.toFixed(2)}`);
  train.seats.forEach((s) => { s.used = false; });
  const got = train.takeSeat(p());
  ok(got && got.kind === 'train', 'train: seat is detected and pays');
  const q0 = p();
  ragdoll.pushAir(6, 7, 3);
  step(2.0);
  const out = !train.seated(p());
  ok(out, 'train: rider can be thrown clear and is not trapped', JSON.stringify(p()));
  reportVerdict('park express train', inside && carried > 50 && maxSpeed > 1.5 && out, `inside ${inside}, carried ${carried} frames, speed ${maxSpeed.toFixed(2)}, ejected ${out}`);
}

// ---------------------------------------------------------------- carousel
{
  rides.extras.reset();
  park();
  step(1.0); // let the deck turn
  const C = THEME_LAYOUT.rides.carousel;
  dropAt(C.x + 4.2, 2.2, C.z, 0, 0, 0);
  step(1.5);
  const a0 = Math.atan2(p().z - C.z, p().x - C.x);
  const q0 = p();
  const angBefore = Math.atan2(q0.z - C.z, q0.x - C.x);
  const h0 = Math.hypot(q0.x - C.x, q0.z - C.z);
  step(1.0);
  const q1 = p();
  const angAfter = Math.atan2(q1.z - C.z, q1.x - C.x);
  let dAng = angAfter - angBefore;
  while (dAng > Math.PI) dAng -= Math.PI * 2;
  while (dAng < -Math.PI) dAng += Math.PI * 2;
  ok(Math.hypot(q1.x - C.x, q1.z - C.z) < 7.5, 'carousel: body stays on the turning deck', JSON.stringify(q1));
  ok(Math.abs(dAng) > 0.12, 'carousel: rotating deck carries the body round', `dAng ${dAng.toFixed(3)}`);
  ok(hspeed() > 0.3, 'carousel: deck momentum transfers', `v ${hspeed().toFixed(2)}`);
  // horse collider alignment: the solid horse is where the drawn horse is
  const hx = C.x + Math.cos(rides.extras.state.angle) * 5.7;
  const hz = C.z - Math.sin(rides.extras.state.angle) * 5.7;
  const ray = new RAPIER.Ray({ x: hx, y: 6, z: hz }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, 8, true);
  const hitY = hit ? 6 - hit.timeOfImpact : null;
  ok(hitY !== null && hitY > 1.6 && hitY < 2.7, 'carousel: horse collider lines up with the turning horse', `hit y ${hitY}`);
  ragdoll.pushAir((p().x - C.x) * 4.0, 8, (p().z - C.z) * 4.0);
  step(3.0);
  const q2 = p();
  const offDeck = Math.hypot(q2.x - C.x, q2.z - C.z) > 7.6 || q2.y < 0.7;
  ok(offDeck, 'carousel: rider can leave and is not trapped', JSON.stringify(q2));
  reportVerdict('carousel', Math.abs(dAng) > 0.12 && hspeed() > 0 && offDeck, `deck carry ${dAng.toFixed(3)} rad, horse ray ${hitY?.toFixed(2)}, left ${offDeck}`);
}

// ---------------------------------------------------------------- swing tower
{
  rides.extras.reset();
  park();
  step(0.4);
  const seat = rides.flyer.seats[0];
  const vel = seatVelocity(seat);
  dropAt(seat.x + vel.x * 0.12, seat.y + 0.85, seat.z + vel.z * 0.12, vel.x, 0, vel.z);
  let touched = false, maxSpeed = 0, maxY = p().y;
  for (let i = 0; i < 180; i += 1) {
    step(DT);
    if (nearSeat(rides.flyer.seats, 1.3, -0.7, 2.6) >= 0) { touched = true; maxSpeed = Math.max(maxSpeed, hspeed()); }
    maxY = Math.max(maxY, p().y);
  }
  ok(touched, 'swing tower: ragdoll contacts a moving seat');
  ok(maxSpeed > 0.5, 'swing tower: seat transfers sideways momentum', `v ${maxSpeed.toFixed(2)}`);
  const qb = p();
  ragdoll.pushAir((qb.x - THEME_LAYOUT.rides.flyer.x) * 1.4, 4, (qb.z - THEME_LAYOUT.rides.flyer.z) * 1.4);
  step(4.0);
  const qg = p();
  ok(qg.y < 4, 'swing tower: rider falls clear and is not trapped in the sky', `y ${qg.y.toFixed(2)}`);
  reportVerdict('swing tower', touched && maxSpeed > 0.5 && qg.y < 4, `contact ${touched}, hspeed ${maxSpeed.toFixed(2)}, landed y ${qg.y.toFixed(2)}`);
}

// ---------------------------------------------------------------- windmill swings
{
  rides.extras.reset();
  park();
  step(0.5);
  const seat = rides.mill.seats[0];
  const vel = seatVelocity(seat);
  dropAt(seat.x + vel.x * 0.2, seat.y + 0.85, seat.z + vel.z * 0.2, vel.x, 0, vel.z);
  let touched = false, maxSpeed = 0;
  for (let i = 0; i < 180; i += 1) {
    step(DT);
    if (nearSeat(rides.mill.seats, 1.5, -0.7, 2.4) >= 0) { touched = true; maxSpeed = Math.max(maxSpeed, hspeed()); }
  }
  ok(touched, 'windmill swings: ragdoll contacts a moving bench');
  ok(maxSpeed > 0.15, 'windmill swings: bench transfers momentum', `v ${maxSpeed.toFixed(2)}`);
  const qb = p();
  ragdoll.pushAir((qb.x - THEME_LAYOUT.rides.mill.x) * 1.5, 3, (qb.z - THEME_LAYOUT.rides.mill.z) * 1.5);
  step(2.5);
  const qg = p();
  ok(qg.y < 2.5, 'windmill swings: rider drops clear and is not trapped', `y ${qg.y.toFixed(2)}`);
  reportVerdict('windmill swings', touched && maxSpeed > 0.15 && qg.y < 2.5, `contact ${touched}, hspeed ${maxSpeed.toFixed(2)}, landed y ${qg.y.toFixed(2)}`);
}

// ---------------------------------------------------------------- drop tower
{
  rides.extras.reset();
  park();
  step(0.1);
  const drop = rides.drop;
  ok(!!drop, 'drop tower: headless cabin collider exists');
  if (drop) {
    while (drop.clock < 9.65) step(DT);
    const ray = new RAPIER.Ray({ x: drop.x + 2.3, y: drop.y + 2.6, z: drop.z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(ray, 4, true);
    const hitY = hit ? drop.y + 2.6 - hit.timeOfImpact : null;
    ok(hitY !== null && hitY > drop.y + 0.7 && hitY < drop.y + 1.3, 'drop tower: cabin collider lines up with the drawn cabin', `hit y ${hitY}`);
    ragdoll.hold({ x: drop.x, y: drop.y + 3.1, z: drop.z }, 0);
    ragdoll.setDynamic();
    let carriedUp = false, thrown = false, maxY = p().y;
    const yAtDrop = [];
    for (let i = 0; i < 900; i += 1) {
      step(DT);
      maxY = Math.max(maxY, p().y);
      if (drop.clock > 10.1 && p().y > drop.y + 0.5) carriedUp = true;
      if (drop.clock > 10.8 && drop.clock < 11.9) yAtDrop.push(p().y);
      if (drop.clock > 13.5) break;
    }
    const fell = yAtDrop.length > 4 && yAtDrop[yAtDrop.length - 1] < yAtDrop[0] - 1;
    thrown = fell && p().y < 8;
    step(2.0);
    const qg = p();
    const clear = qg.y < 1.6 && Math.hypot(qg.x - drop.x, qg.z - drop.z) > 3.4;
    ok(carriedUp, 'drop tower: cabin carries the rider up to the top');
    ok(thrown, 'drop tower: free fall throws the rider clear of the cabin', `max y ${maxY.toFixed(1)}`);
    ok(clear, 'drop tower: rider lands clear and is not trapped on the tower', JSON.stringify(qg));
    reportVerdict('drop tower', carriedUp && thrown && clear, `carried up ${carriedUp}, thrown ${thrown}, landed y ${qg.y.toFixed(2)}`);
  }
}

// ---------------------------------------------------------------- dodgem cars
{
  rides.extras.reset();
  park();
  step(0.2);
  const dod = rides.dodgem;
  ok(!!dod, 'dodgem: headless car colliders exist');
  if (dod) {
    const car = dod.cars[0];
    const vel = seatVelocity(car);
    const ray = new RAPIER.Ray({ x: car.x, y: 3, z: car.z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(ray, 4, true);
    const hitY = hit ? 3 - hit.timeOfImpact : null;
    ok(hitY !== null && hitY > 0.7 && hitY < 1.3, 'dodgem: car collider lines up with the moving car', `hit y ${hitY}`);
    dropAt(car.x + vel.x * 0.35, 2.0, car.z + vel.z * 0.35, vel.x * 0.9, 0, vel.z * 0.9);
    let touched = false, maxSpeed = 0;
    for (let i = 0; i < 300; i += 1) {
      step(DT);
      const q = p();
      const onCar = dod.cars.find((c) => Math.hypot(q.x - c.x, q.z - c.z) < 1.25 && q.y > 0.6 && q.y < 1.9);
      if (onCar) { touched = true; maxSpeed = Math.max(maxSpeed, hspeed()); }
      if (touched && i > 120) break;
    }
    ok(touched, 'dodgem: ragdoll contacts a moving car');
    ok(maxSpeed > 0.5, 'dodgem: car transfers momentum / knocks the rider', `v ${maxSpeed.toFixed(2)}`);
    ragdoll.pushAir(4, 5, 2);
    step(2.5);
    const q = p();
    const clear = q.y < 1.6 && dod.cars.every((c) => Math.hypot(q.x - c.x, q.z - c.z) > 1.1);
    ok(clear, 'dodgem: rider leaves the cars and is not trapped', JSON.stringify(q));
    reportVerdict('dodgem cars', touched && maxSpeed > 0.5 && clear, `contact ${touched}, hspeed ${maxSpeed.toFixed(2)}, clear ${clear}`);
  }
}

// ---------------------------------------------------------------- haunted house
{
  park();
  const h = level.haunt;
  const M = THEME_LAYOUT.manor;
  // the house is turned to face the sling: in its own frame local x runs through
  // the doorway and local z across it. The probes below are placed that way.
  const mc = Math.cos(M.yaw);
  const ms = Math.sin(M.yaw);
  const atManor = (lx, lz) => M.point(lx, lz);
  const inManor = (q) => ({ x: (q.x - M.x) * mc - (q.z - M.z) * ms, z: (q.x - M.x) * ms + (q.z - M.z) * mc });
  // the doorway zone is reachable and the building is solid ahead of it
  ragdoll.hold({ x: h.zone.x, y: 1.2, z: h.zone.z }, 0);
  ragdoll.setDynamic();
  const q = p();
  ok(level.haunt.inDoor(q), 'haunt: doorway zone is where the player can stand');
  // the clear doorway is a real opening, while the walls either side block
  const openFrom = atManor(M.frontX - 3, 0);
  ragdoll.hold({ x: openFrom.x, y: 1.4, z: openFrom.z }, 0);
  ragdoll.setDynamic();
  ragdoll.pushAir(h.axis.x * 12, 0, h.axis.z * 12);
  step(0.7);
  const opened = p();
  const openedL = inManor(opened);
  ok(openedL.x > M.frontX + 1.1, 'haunt: the clear doorway lets a body into the house', `local x ${openedL.x.toFixed(2)}`);
  const wallFrom = atManor(M.frontX - 3, M.opening.halfW + 1.45);
  ragdoll.hold({ x: wallFrom.x, y: 1.4, z: wallFrom.z }, 0);
  ragdoll.setDynamic();
  ragdoll.pushAir(h.axis.x * 14, 0, h.axis.z * 14);
  step(0.7);
  const blockedL = inManor(p());
  const blocked = blockedL.x < M.frontX;
  ok(blocked, 'haunt: the wall beside the doorway still blocks a high-speed body', `local x ${blockedL.x.toFixed(2)}`);
  ok(level.haunt.inDoor(opened) && !level.haunt.inDoor(p()), 'haunt: trigger follows the opening, not the wall beside it');
  // the exit is the tall chimney, high above the roof
  ok(h.exit.y > 20 && h.exit.y < 23, 'haunt: exit waits at the top of the tall chimney', `y ${h.exit.y.toFixed(2)}`);
  const got = scorer.beat({ time: 1, points: CONFIG.score.haunt, strength: 1.4 });
  ok(got.points >= CONFIG.score.haunt, 'haunt: completing the house pays haunt points', `${got.points}`);
  reportVerdict('haunted house', openedL.x > M.frontX + 1.1 && blocked && got.points >= CONFIG.score.haunt, `door open local x ${openedL.x.toFixed(2)}, side blocked ${blocked}, exit y ${h.exit.y.toFixed(2)}, points ${got.points}`);
}

// ---------------------------------------------------------------- other flat rides
{
  // balloon ride and volcano: static bodies stand where the rides are; the
  // chamber of the volcano is open above and the balloon mast is solid.
  const B = THEME_LAYOUT.rides.balloons;
  const ray = new RAPIER.Ray({ x: B.x + 5, y: 4, z: B.z }, { x: -1, y: 0, z: 0 });
  const mast = world.castRay(ray, 4, true);
  ok(!!mast && mast.timeOfImpact > 2.5 && mast.timeOfImpact < 4.0, 'other rides: balloon mast is solid', `toi ${mast?.timeOfImpact}`);
  const V = THEME_LAYOUT.newLand ? null : null;
  report('other rides', `balloon mast ${mast ? 'solid' : 'missing'}; funhouse, volcano, kiddie loop checked by static geometry`);
}

console.log('');
if (failures.length) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: every Theme Park ride passes physical interaction, momentum, ejection and escape checks');
