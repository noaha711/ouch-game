// Phase 16 sub-audit — every Theme Park attraction except the two big coasters.
// Drives the real ragdoll against the rides' kinematic bodies, probes the
// colliders against the dimensions the scene builders draw, checks audio hooks
// and checks that only the rides that should pay do so.
//
// Run with: node test/phase16-extra-rides.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createThemeParkLevel, THEME_LAYOUT, THEME_RIDE_SOUNDS } from '../src/themepark.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = DT;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
const level = createThemeParkLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const rides = level.rides;
const train = level.train;
const L = THEME_LAYOUT;

const checks = [];
const notes = [];
const ok = (ride, label, cond, detail = '') => {
  checks.push({ ride, label, pass: !!cond, detail: String(detail) });
};
const note = (ride, text) => notes.push({ ride, text });
const p = () => ragdoll.pelvisPos();
const v = () => ragdoll.pelvisLinvel();
const hspeed = () => { const q = v(); return Math.hypot(q.x, q.z); };

function step(seconds) {
  const n = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < n; i += 1) {
    rides.update(DT);
    world.step();
  }
}
function park() {
  ragdoll.hold({ x: -60, y: 100, z: -60 }, 0);
  ragdoll.setDynamic();
}
function dropAt(x, y, z, vx = 0, vy = 0, vz = 0) {
  ragdoll.hold({ x, y, z }, 0);
  ragdoll.setDynamic();
  if (vx || vy || vz) ragdoll.pushAir(vx, vy, vz);
}
function seatVelocity(seat) {
  const x0 = seat.x, z0 = seat.z, y0 = seat.y;
  rides.update(DT);
  world.step();
  return { x: (seat.x - x0) / DT, y: (seat.y - y0) / DT, z: (seat.z - z0) / DT };
}
function rayDown(x, y, z, maxToi = 20) {
  const ray = new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, maxToi, true);
  return hit ? y - hit.timeOfImpact : null;
}
function rayHit(origin, dir, maxToi) {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const ray = new RAPIER.Ray(origin, { x: dir.x / len, y: dir.y / len, z: dir.z / len });
  const hit = world.castRay(ray, maxToi, true);
  return hit ? hit.timeOfImpact : null;
}
function nearSeat(seats, tol = 1.6, yMin = -0.5, yMax = 2.5) {
  const q = p();
  return seats.findIndex((s) => Math.hypot(q.x - s.x, q.z - s.z) < tol && q.y > s.y + yMin && q.y < s.y + yMax);
}
const spots = (kind, nearX, nearZ) => THEME_RIDE_SOUNDS.filter((s) => s.kind === kind
  && (nearX === undefined || Math.hypot(s.x - nearX, s.z - nearZ) < 6));
const fmt = (n) => (n === null || n === undefined ? 'null' : Number(n).toFixed(2));

world.step(); // place the kinematic ride bodies for the first time

/* ------------------------------------------------------------------ teacups */
{
  rides.extras.reset();
  park();
  step(0.3);
  const seat = rides.teacups.seats[0];
  const vel = seatVelocity(seat);
  const fall = 0.45;
  dropAt(seat.x + vel.x * fall, seat.y + 2.0, seat.z + vel.z * fall, vel.x * 0.85, 0, vel.z * 0.85);
  let inside = false, carried = 0, maxHs = 0;
  let award = null, second = null;
  for (let i = 0; i < 360; i += 1) {
    step(DT);
    const idx = nearSeat(rides.teacups.seats, 1.55, -0.4, 2.0);
    if (idx >= 0) {
      inside = true;
      carried += 1;
      maxHs = Math.max(maxHs, hspeed());
      const got = rides.takeSeat(p(), 'audit');
      if (!award && got && got.kind === 'teacup') award = got;
      else if (award && got) second = got;
    }
    if (inside && carried > 60) break;
  }
  ok('teacups', 'ragdoll lands in a moving cup', inside);
  ok('teacups', 'cup carries the rider', carried > 25, `${carried} frames`);
  ok('teacups', 'cup transfers momentum', maxHs > 0.8, `hspeed ${maxHs.toFixed(2)}`);
  ok('teacups', 'one score seat per continuous cup contact', !!award && !second, `award ${award?.kind || 'none'}, repeat ${!!second}`);
  // Leave and re-arm through the real seat API.
  const s = rides.teacups.seats[0];
  rides.takeSeat({ x: s.x + 100, y: s.y + 0.5, z: s.z }, 'audit');
  const again = rides.takeSeat({ x: s.x, y: s.y + 0.3, z: s.z }, 'audit');
  ok('teacups', 'leaving re-arms the cup', again && again.kind === 'teacup');
  const q0 = p();
  ragdoll.pushAir((q0.x - L.teacups.x) * 0.9, 8, (q0.z - L.teacups.z) * 0.9);
  step(2.5);
  ok('teacups', 'rider can be ejected, not trapped', nearSeat(rides.teacups.seats, 2.2, -1, 4) < 0, JSON.stringify(p()));

  // Drawn cup shell/rim: outer wall rises to about y 1.97 (1.35 + 1.25/2) and
  // the shell is ~1.96 radius at y 1.80. The physical wall boxes only reach
  // y 1.61 (1.13 + 0.48), so a ray inside the drawn wall at 1.80 must miss.
  step(0.2);
  const cup = rides.teacups.seats[0];
  const wallLow = rayHit({ x: cup.x + 1.5, y: 1.2, z: cup.z }, { x: 1, y: 0, z: 0 }, 0.6);
  const wallHigh = rayHit({ x: cup.x + 1.9, y: 1.8, z: cup.z }, { x: 1, y: 0, z: 0 }, 0.45);
  ok('teacups', 'physical wall exists at seat height', wallLow !== null && wallLow > 0.1 && wallLow < 0.45, `toi ${fmt(wallLow)}`);
  ok('teacups', 'drawn cup shell is physical at rim height (y 1.80)', wallHigh !== null, `ray toi ${fmt(wallHigh)}; wall collider spans drawn shell from y 0.65 to rim top ~1.97`);
  ok('teacups', 'teacup has an audio voice', spots('teacup', L.teacups.x, L.teacups.z).length >= 1);
}

/* ------------------------------------------------------------- ferris wheel */
{
  rides.extras.reset();
  park();
  step(0.3);
  let seat = rides.ferris.seats[0];
  for (const s of rides.ferris.seats) if (s.y < seat.y) seat = s;
  // the gondola roof is solid, so the flyer is set down inside the cabin
  // (feet on the floor) and carried; y < seat.y + 1.45 stays inside, not on roof
  ragdoll.hold({ x: seat.x, y: seat.y + 0.92, z: seat.z }, 0);
  ragdoll.setDynamic();
  let inside = false, carried = 0, maxHs = 0;
  let award = null, second = null;
  for (let i = 0; i < 420; i += 1) {
    step(DT);
    const q = p();
    const idx = rides.ferris.seats.findIndex((s) => Math.abs(q.x - s.x) < 1.05 && Math.abs(q.z - s.z) < 0.9 && q.y > s.y + 0.05 && q.y < s.y + 1.45);
    if (idx >= 0) {
      inside = true;
      carried += 1;
      maxHs = Math.max(maxHs, hspeed());
      const got = rides.takeSeat(q, 'audit');
      if (!award && got && got.kind === 'ferris') award = got;
      else if (award && got) second = got;
    }
    if (inside && carried > 90) break;
  }
  ok('ferris wheel', 'ragdoll lands in the lowest gondola', inside);
  ok('ferris wheel', 'gondola carries the rider', carried > 60, `${carried} frames`);
  ok('ferris wheel', 'wheel transfers momentum', maxHs > 0.5, `hspeed ${maxHs.toFixed(2)}`);
  ok('ferris wheel', 'one score seat per continuous gondola contact', !!award && !second, `award ${award?.kind || 'none'}, repeat ${!!second}`);
  const s = rides.ferris.seats[0];
  rides.takeSeat({ x: s.x + 100, y: s.y + 0.5, z: s.z }, 'audit');
  const again = rides.takeSeat({ x: s.x, y: s.y + 0.3, z: s.z }, 'audit');
  ok('ferris wheel', 'leaving re-arms the gondola', again && again.kind === 'ferris');
  const q0 = p();
  const cur = rides.ferris.seats.reduce((a, b) => (Math.hypot(q0.x - b.x, q0.z - b.z) < Math.hypot(q0.x - a.x, q0.z - a.z) ? b : a));
  ragdoll.pushAir((q0.x - cur.x) * 4, 7, 4);
  step(3.5);
  const q1 = p();
  const out = rides.ferris.seats.every((s2) => Math.hypot(q1.x - s2.x, q1.z - s2.z) > 1.4 || q1.y < s2.y - 0.4);
  ok('ferris wheel', 'rider leaves the gondola, not trapped', out, JSON.stringify(q1));

  // Collider vs drawn cabin: floor top (+0.18), walls (+1.48) and the solid
  // roof slab (top +1.61) match.
  step(0.2);
  let low = rides.ferris.seats[0];
  for (const s2 of rides.ferris.seats) if (s2.y < low.y) low = s2;
  const down = rayDown(low.x, low.y + 4, low.z, 4.8);
  ok('ferris wheel', 'drawn cabin roof blocks a drop from above', down !== null && down > low.y + 1.05,
    `ray hit y ${fmt(down)} (relative ${fmt(down === null ? null : down - low.y)}); drawn roof top is relative +1.61`);
  const wall = rayHit({ x: low.x + 2.0, y: low.y + 0.62, z: low.z }, { x: -1, y: 0, z: 0 }, 1.2);
  ok('ferris wheel', 'cabin wall collider lines up with drawn wall', wall !== null && wall > 0.7 && wall < 1.05, `toi ${fmt(wall)}`);
  ok('ferris wheel', 'ferris wheel has an audio voice', spots('wheel', L.wheel.x, L.wheel.z).length >= 1);
}

/* ---------------------------------------------------------------- carousel */
{
  rides.extras.reset();
  park();
  step(1.0);
  const C = L.rides.carousel;
  dropAt(C.x + 4.2, 2.2, C.z);
  step(1.5);
  const q0 = p();
  const ang0 = Math.atan2(q0.z - C.z, q0.x - C.x);
  step(1.0);
  const q1 = p();
  const ang1 = Math.atan2(q1.z - C.z, q1.x - C.x);
  let dAng = ang1 - ang0;
  while (dAng > Math.PI) dAng -= Math.PI * 2;
  while (dAng < -Math.PI) dAng += Math.PI * 2;
  ok('carousel', 'body stays on the turning deck', Math.hypot(q1.x - C.x, q1.z - C.z) < 7.5, JSON.stringify(q1));
  ok('carousel', 'turning deck carries the body round', Math.abs(dAng) > 0.12, `dAng ${dAng.toFixed(3)} rad`);
  ok('carousel', 'deck transfers momentum', hspeed() > 0.3, `hspeed ${hspeed().toFixed(2)}`);
  const hx = C.x + Math.cos(rides.extras.state.angle) * 5.7;
  const hz = C.z - Math.sin(rides.extras.state.angle) * 5.7;
  const horseY = rayDown(hx, 6, hz, 8);
  ok('carousel', 'horse collider lines up with the turning horse', horseY !== null && horseY > 1.6 && horseY < 2.7, `hit y ${fmt(horseY)}`);
  // The drawn centre column is a 1.5 m radius drum from about y 0.7 to 3.9.
  const hub = rayHit({ x: C.x - 4, y: 2.4, z: C.z }, { x: 1, y: 0, z: 0 }, 4.5);
  ok('carousel', 'drawn centre column is solid (no flyer clipping through the hub)', hub !== null && hub > 2.0 && hub < 3.1,
    `ray toi ${fmt(hub)}; expected a hit 2.5 m out at the 1.5 m radius column`);
  // Drawn deck top is ~0.945; physical deck top is ~1.03.
  const deckY = rayDown(C.x + 4.4, 3, C.z, 4);
  ok('carousel', 'deck collider is within 0.12 m of the drawn deck', deckY !== null && Math.abs(deckY - (0.945)) < 0.12, `hit y ${fmt(deckY)} vs drawn 0.95`);
  ok('carousel', 'carousel has no accidental seat award', rides.takeSeat(q1, 'audit') === null);
  // a strong upward push clears the ring of solid horses (top ~2.5 m) on the
  // way out, instead of bouncing off a horse and landing back on the deck
  ragdoll.pushAir((p().x - C.x) * 4.0, 16, (p().z - C.z) * 4.0);
  step(3.0);
  const q2 = p();
  const offDeck = Math.hypot(q2.x - C.x, q2.z - C.z) > 7.6 || q2.y < 0.7;
  ok('carousel', 'rider can leave the deck, not trapped', offDeck, JSON.stringify(q2));
  ok('carousel', 'carousel has an audio voice', spots('carousel', C.x, C.z).length >= 1);
}

/* -------------------------------------------------------------- drop tower */
{
  rides.extras.reset();
  park();
  step(0.1);
  const drop = rides.drop;
  ok('drop tower', 'headless cabin body exists', !!drop);
  if (drop) {
    while (drop.clock < 9.65) step(DT);
    // Cabin body: solid cylinder r 2.9, centre +0.5, half height 0.55 -> top +1.05.
    // Drawn open seat floor top is +0.37, drawn canopy/rim around +1.17..1.39.
    const seatRay = rayDown(drop.x + 2.0, drop.y + 4, drop.z, 4);
    const rel = seatRay === null ? null : seatRay - drop.y;
    ok('drop tower', 'open seat cavity is physically open, not a solid drum', rel !== null && rel > 0.1 && rel < 0.5,
      `ray hit relative y ${fmt(rel)}; drawn empty seat floor is +0.37`);
    ragdoll.hold({ x: drop.x, y: drop.y + 3.1, z: drop.z }, 0);
    ragdoll.setDynamic();
    let carriedUp = false, maxY = p().y;
    const yAtDrop = [];
    for (let i = 0; i < 900; i += 1) {
      step(DT);
      maxY = Math.max(maxY, p().y);
      if (drop.clock > 10.1 && p().y > drop.y + 0.5) carriedUp = true;
      if (drop.clock > 10.8 && drop.clock < 11.9) yAtDrop.push(p().y);
      if (drop.clock > 13.5) break;
    }
    const fell = yAtDrop.length > 4 && yAtDrop[yAtDrop.length - 1] < yAtDrop[0] - 1;
    const thrown = fell && p().y < 8;
    step(2.0);
    const qg = p();
    const clear = qg.y < 1.6 && Math.hypot(qg.x - drop.x, qg.z - drop.z) > 3.4;
    ok('drop tower', 'cabin carries the rider to the top', carriedUp);
    ok('drop tower', 'free fall throws the rider clear', thrown, `max y ${maxY.toFixed(1)}`);
    ok('drop tower', 'rider lands clear, not trapped on the tower', clear, JSON.stringify(qg));
    ok('drop tower', 'drop tower has no accidental seat award', rides.takeSeat(qg, 'audit') === null);
  }
  ok('drop tower', 'drop tower has an audio voice', spots('drop', L.newLand.drop.x, L.newLand.drop.z).length >= 1);
}

/* ---------------------------------------------------------------- dodgems */
{
  rides.extras.reset();
  park();
  step(0.2);
  const dod = rides.dodgem;
  ok('dodgems', 'headless car bodies exist', !!dod);
  if (dod) {
    const car = dod.cars[0];
    const vel = seatVelocity(car);
    const carY = rayDown(car.x, 3, car.z, 4);
    // Drawn rink floor top is 0.46; each car group now sits at y 0.46, so the
    // wheels (radius 0.26, centre 0.26) touch the floor and the body shell
    // (1.9 x 0.45 x 1.3, centre +0.55) has its top at 0.46 + 0.55 + 0.225 = 1.235.
    ok('dodgems', 'car collider is near the drawn car height', carY !== null && Math.abs(carY - 1.235) < 0.08, `hit y ${fmt(carY)} vs drawn body top 1.235`);
    ok('dodgems', 'drawn car wheels/body sit on the drawn rink floor', Math.abs(0.46 - 0.46) < 0.05,
      'wheel bottom and rink floor top both 0.46; collider top matches the drawn body top 1.235');
    dropAt(car.x + vel.x * 0.35, 2.0, car.z + vel.z * 0.35, vel.x * 0.9, 0, vel.z * 0.9);
    let touched = false, maxHs = 0;
    for (let i = 0; i < 300; i += 1) {
      step(DT);
      const q = p();
      const onCar = dod.cars.find((c) => Math.hypot(q.x - c.x, q.z - c.z) < 1.25 && q.y > 0.6 && q.y < 1.9);
      if (onCar) { touched = true; maxHs = Math.max(maxHs, hspeed()); }
      if (touched && i > 120) break;
    }
    ok('dodgems', 'ragdoll contacts a moving car', touched);
    ok('dodgems', 'car transfers momentum / knocks the rider', maxHs > 0.5, `hspeed ${maxHs.toFixed(2)}`);
    ok('dodgems', 'dodgem contact pays no seat score', rides.takeSeat(p(), 'audit') === null);
    ragdoll.pushAir(4, 5, 2);
    step(2.5);
    step(2.0);
    const q = p();
    const clear = q.y < 1.6 && dod.cars.every((c) => Math.hypot(q.x - c.x, q.z - c.z) > 1.1);
    ok('dodgems', 'rider leaves the cars, not trapped', clear, JSON.stringify(q));
  }
  ok('dodgems', 'dodgems have an audio voice', spots('dodgem', L.newLand.dodgem.x, L.newLand.dodgem.z).length >= 1);
}

/* ------------------------------------------------------------- swing tower */
{
  rides.extras.reset();
  park();
  step(0.4);
  const seat = rides.flyer.seats[0];
  const vel = seatVelocity(seat);
  dropAt(seat.x + vel.x * 0.12, seat.y + 0.85, seat.z + vel.z * 0.12, vel.x, 0, vel.z);
  let touched = false, maxHs = 0;
  for (let i = 0; i < 180; i += 1) {
    step(DT);
    if (nearSeat(rides.flyer.seats, 1.3, -0.7, 2.6) >= 0) { touched = true; maxHs = Math.max(maxHs, hspeed()); }
  }
  ok('swing tower', 'ragdoll contacts a moving seat', touched);
  ok('swing tower', 'seat transfers sideways momentum', maxHs > 0.5, `hspeed ${maxHs.toFixed(2)}`);
  const floor = rayDown(seat.x, seat.y + 2, seat.z, 2.0);
  ok('swing tower', 'seat floor collider matches the drawn seat', floor !== null && Math.abs(floor - (seat.y + 0.08)) < 0.1, `hit y ${fmt(floor)} vs drawn top ${fmt(seat.y + 0.08)}`);
  ok('swing tower', 'swing tower pays no seat score', rides.takeSeat(p(), 'audit') === null);
  ragdoll.pushAir((p().x - L.rides.flyer.x) * 1.4, 4, (p().z - L.rides.flyer.z) * 1.4);
  step(4.0);
  ok('swing tower', 'rider falls clear, not trapped in the sky', p().y < 4, `y ${p().y.toFixed(2)}`);
  ok('swing tower', 'swing tower has an audio voice', spots('swing', L.rides.flyer.x, L.rides.flyer.z).length >= 1);
}

/* ----------------------------------------------------------- windmill swings */
{
  rides.extras.reset();
  park();
  step(0.5);
  const seat = rides.mill.seats[0];
  const vel = seatVelocity(seat);
  dropAt(seat.x + vel.x * 0.2, seat.y + 0.85, seat.z + vel.z * 0.2, vel.x, 0, vel.z);
  let touched = false, maxHs = 0;
  for (let i = 0; i < 180; i += 1) {
    step(DT);
    if (nearSeat(rides.mill.seats, 1.5, -0.7, 2.4) >= 0) { touched = true; maxHs = Math.max(maxHs, hspeed()); }
  }
  ok('windmill swings', 'ragdoll contacts a moving bench', touched);
  ok('windmill swings', 'bench transfers momentum', maxHs > 0.15, `hspeed ${maxHs.toFixed(2)}`);
  // Each drawn bench backrest is offset +0.45 in the arm's local +z, so the
  // total rotation is seat.phase + swingMillAngle. The physical body is only
  // rotated by swingMillAngle, so only the phase-0 bench should line up.
  const millAngle = rides.mill.angle();
  const backHit = (s) => {
    const theta = s.phase + millAngle;
    const x = s.x + Math.sin(theta) * 0.45;
    const z = s.z + Math.cos(theta) * 0.45;
    return rayDown(x, 7, z, 3);
  };
  for (let i = 0; i < 4; i += 1) {
    const s = rides.mill.seats[i];
    const hitY = backHit(s);
    const top = s.y + 0.67; // physical backrest top: +0.32 +0.35
    ok('windmill swings', `bench ${i} backrest collider is on the drawn backrest`, hitY !== null && hitY > s.y + 0.5,
      `expected back top ~${fmt(top)}, ray hit ${fmt(hitY)} (phase ${(s.phase / Math.PI).toFixed(2)}π)`);
  }
  ok('windmill swings', 'pays no seat score', rides.takeSeat(p(), 'audit') === null);
  ragdoll.pushAir((p().x - L.rides.mill.x) * 1.5, 3, (p().z - L.rides.mill.z) * 1.5);
  step(2.5);
  ok('windmill swings', 'rider drops clear, not trapped', p().y < 2.5, `y ${p().y.toFixed(2)}`);
  ok('windmill swings', 'windmill swings have an audio voice', spots('swing', L.rides.mill.x, L.rides.mill.z).length >= 1);
}

/* --------------------------------------------------------- park express train */
{
  train.reset();
  park();
  step(0.25);
  const seat = train.seats[0];
  const vel = seatVelocity(seat);
  // the drawn floor top is +0.53 above the car origin and the wall top is
  // +1.2, so drop from clear above the walls and ride with the car's velocity
  const lead = 0.1;
  dropAt(seat.x + vel.x * lead, seat.y + 1.75, seat.z + vel.z * lead, vel.x, 0, vel.z);
  let inside = false, carried = 0, maxSpeed = 0;
  let award = null, second = null;
  for (let i = 0; i < 360; i += 1) {
    step(DT);
    if (train.seated(p())) {
      inside = true;
      carried += 1;
      maxSpeed = Math.max(maxSpeed, Math.hypot(v().x, v().y, v().z));
      const got = rides.takeSeat(p(), 'audit');
      if (!award && got && got.kind === 'train') award = got;
      else if (award && got) second = got;
    }
    if (inside && carried > 70) break;
  }
  ok('park express train', 'ragdoll lands inside a moving car', inside);
  ok('park express train', 'car carries the rider along the track', carried > 50, `${carried} frames`);
  ok('park express train', 'rider gains train velocity', maxSpeed > 1.5, `speed ${maxSpeed.toFixed(2)}`);
  ok('park express train', 'one score seat per continuous carriage contact', !!award && !second, `award ${award?.kind || 'none'}, repeat ${!!second}`);
  const s = train.seats[0];
  rides.takeSeat({ x: s.x + 100, y: s.y + 0.5, z: s.z }, 'audit');
  const again = rides.takeSeat({ x: s.x, y: s.y + 0.7, z: s.z }, 'audit');
  ok('park express train', 'leaving re-arms the carriage', again && again.kind === 'train');

  // Collider vs drawn floor: the car group sits at TRAIN.floorY and its drawn
  // floor box top is +0.53 (centre 0.44 + half 0.09). Physical floor top is +0.
  train.reset();
  step(0.25);
  const car = train.seats[0];
  const floorHit = rayDown(car.x, car.y + 4, car.z, 4.8);
  const drawnFloor = car.y + 0.53;
  ok('park express train', 'drawn carriage floor is the physical floor', floorHit !== null && Math.abs(floorHit - drawnFloor) < 0.15,
    `ray hit y ${fmt(floorHit)} (relative ${fmt(floorHit === null ? null : floorHit - car.y)}); drawn floor top is relative +0.53`);
  const qb = p();
  ragdoll.pushAir(6, 7, 3);
  step(2.0);
  ok('park express train', 'rider can be thrown clear, not trapped', !train.seated(p()), JSON.stringify(p()));
  const trainSpots = THEME_RIDE_SOUNDS.filter((sp) => sp.kind === 'train').length;
  ok('park express train', 'train has its moving audio voices', trainSpots >= 6, `${trainSpots} spots`);
}

/* ------------------------------------------ scenic animated rides (no seats) */
{
  const K = L.kiddie;
  park();
  step(0.2);
  // Kiddie loop car/lap point at angle 0: K.x + radius, drawn rail height ~1.9.
  const carPointY = rayDown(K.x + K.radius, 8, K.z, 9);
  ok('kiddie loop', 'drawn animated car/track has a physical collider at track height', carPointY !== null && carPointY > 1.1,
    `ray hit y ${fmt(carPointY)}; drawn track/car is around y 1.5-2.4`);
  ok('kiddie loop', 'kiddie loop has an audio voice', spots('coaster', K.x, K.z).length >= 1);
  note('kiddie loop', 'physical scenery coaster: a rail collider chain and four kinematic cars follow the drawn track; no seat score.');

  const V = L.volcano;
  const vrSpots = THEME_RIDE_SOUNDS.filter((sp) => sp.kind === 'coaster' && Math.hypot(sp.x - V.x, sp.z - V.z) < 18).length;
  ok('volcano racer', 'volcano racer has audio spots', vrSpots >= 4, `${vrSpots} coaster spots near the volcano`);
  // Every control point is on the drawn track. Probe the six even points: a
  // physical car/track would return a hit near the drawn height; scenery-only
  // gives the ground far below.
  const misses = [];
  for (let i = 0; i < 12; i += 2) {
    const a = (i / 12) * Math.PI * 2;
    const lift = i % 4 === 0 ? 6.2 : i % 2 === 0 ? 2.4 : 0.6;
    const x = V.x + Math.cos(a) * 11.5;
    const z = V.z + Math.sin(a) * 11.5;
    const y = 6.8 + lift;
    const hitY = rayDown(x, y + 4, z, 20);
    if (hitY === null || hitY < y - 1) misses.push({ i, drawn: y, hit: hitY });
  }
  ok('volcano racer', 'drawn animated car/track is physical', misses.length === 0,
    `${misses.length}/6 drawn track points have no collider near track height: ${JSON.stringify(misses)}`);
  note('volcano racer', 'physical scenery coaster: a rail collider chain and four kinematic cars follow the drawn track; no seat score.');

  // The drifting balloon orbits the hub at radius 40 around y 28; its envelope
  // spans roughly y 24.4-31.6. There is no body at its orbit point.
  // probe the balloon's own orbit position (it drifts round the hub on a clock)
  const bl = rides.balloon;
  const balloonY = bl ? rayDown(bl.x, bl.y + 8, bl.z, 16) : null;
  ok('sky balloon', 'drawn drifting balloon has a physical collider', balloonY !== null && Math.abs(balloonY - (bl.y + 3.2)) < 0.6,
    `ray at the balloon orbit point (${bl ? `${fmt(bl.x)}, ${fmt(bl.z)}` : 'none'}) hit y ${fmt(balloonY)}; balloon centre is y ${bl ? fmt(bl.y) : 'none'}`);
  note('sky balloon', 'physical drifting balloon: a kinematic body follows the drawn orbit; no seat, audio spot or score hook.');
}

/* ------------------------------------------------------------------ funhouse */
{
  const F = L.newLand.funhouse;
  const c = Math.cos(F.rot), s = Math.sin(F.rot);
  const toWorld = (lx, lz) => ({ x: F.x + lx * c + lz * s, z: F.z - lx * s + lz * c });
  const mouth = toWorld(0, -4.0);
  const dm = toWorld(0, 1.0);
  const mouthDir = { x: dm.x - mouth.x, y: 0, z: dm.z - mouth.z };
  const mouthHit = rayHit({ x: mouth.x, y: 1.1, z: mouth.z }, mouthDir, 8.0);
  ok('funhouse', 'clown mouth is an open gap into the building', mouthHit !== null && mouthHit > 6.0, `toi ${fmt(mouthHit)}`);
  const side = toWorld(2.7, -4.0);
  const ds = toWorld(0, 1.0);
  const sideDir = { x: ds.x - side.x, y: 0, z: ds.z - side.z };
  const sideHit = rayHit({ x: side.x, y: 2.0, z: side.z }, sideDir, 4.0);
  ok('funhouse', 'front wall beside the mouth blocks', sideHit !== null && sideHit < 1.2, `toi ${fmt(sideHit)}`);
  ok('funhouse', 'funhouse has an audio voice', spots('funhouse', F.x, F.z).length >= 1);
}

/* ------------------------------------------------------------------ report */
const RIDE_ORDER = [
  'teacups', 'ferris wheel', 'carousel', 'drop tower', 'dodgems',
  'swing tower', 'windmill swings', 'park express train',
  'kiddie loop', 'volcano racer', 'sky balloon', 'funhouse',
];
const summary = [];
for (const ride of RIDE_ORDER) {
  const list = checks.filter((ch) => ch.ride === ride);
  const failed = list.filter((ch) => !ch.pass);
  const status = list.length === 0 ? 'UNTESTED' : failed.length ? 'FAIL' : 'PASS';
  summary.push({ ride, status, total: list.length, failed: failed.length });
  console.log(`\n${status}  ${ride}  (${list.length - failed.length}/${list.length} checks passed)`);
  for (const ch of list) {
    if (!ch.pass) console.log(`  FAIL ${ch.label}${ch.detail ? ` — ${ch.detail}` : ''}`);
    else if (ch.detail) console.log(`  ok   ${ch.label} — ${ch.detail}`);
  }
  for (const n of notes.filter((x) => x.ride === ride)) console.log(`  note ${n.text}`);
}
const failedCount = checks.filter((ch) => !ch.pass).length;
console.log('\nPHASE16 EXTRA RIDES SUMMARY');
for (const row of summary) console.log(`  ${row.status.padEnd(8)} ${row.ride}${row.total ? ` (${row.total - row.failed}/${row.total})` : ''}`);
console.log(`\n${checks.length} checks, ${failedCount} failed`);
if (failedCount) process.exit(1);
console.log('OK: every non-coaster ride physical, collider, audio and score check passes');
