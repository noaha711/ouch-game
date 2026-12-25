// Headless checks for this phase: the shop entrance is actually open once the
// glass is gone, the body slides like ice after it lands, and the traffic is on
// its own collision layer.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel, SHOPS, SHOP, GROUND, CHIMNEYS } from '../src/level.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, events, level, ragdoll };
}

// --- 1. every shop is enterable once the glass is gone -----------------------
{
  const { world, level } = makeWorld();
  // scene queries only see colliders after the first step has built the broad phase
  const events = new RAPIER.EventQueue(true);
  world.step(events);
  const byCollider = new Map();
  for (const p of level.props) for (const c of p.colliders) byCollider.set(c.handle, p);

  for (const s of SHOPS) {
    const front = s.z + s.face * SHOP.halfD;
    // a chest-high ray from the pavement, straight at the shop
    const ray = new RAPIER.Ray({ x: s.x, y: 1.2, z: front + s.face * 2.5 }, { x: 0, y: 0, z: -s.face * 1 });
    const hit = world.castRay(ray, 12, true);
    const prop = hit ? byCollider.get(hit.collider.handle) : null;
    if (!prop || prop.type !== 'window') {
      fail(`shop ${s.id}: the first thing in the doorway is ${prop ? prop.id : 'nothing'}, not the glass`);
      continue;
    }

    // break the glass exactly like breakProp does, then look again
    const win = level.props.find((p) => p.id === s.windowId);
    for (const c of win.colliders) c.setEnabled(false);
    world.step(events); // let the broad phase drop the smashed glass
    const ray2 = new RAPIER.Ray({ x: s.x, y: 1.2, z: front + s.face * 2.5 }, { x: 0, y: 0, z: -s.face * 1 });
    const hit2 = world.castRay(ray2, 12, true);
    const toi = hit2 ? hit2.timeOfImpact : 12;
    // the back wall is 4.4 m behind the glass line, so a clear doorway reads ~7 m
    const clear = toi > 2.5 + SHOP.halfD * 2 - 0.6;
    console.log(
      `shop ${s.id}: glass at ${hit.timeOfImpact.toFixed(2)} m, open behind it ` +
      `${hit2 ? toi.toFixed(2) : '12+'} m -> ${clear ? 'enterable' : 'BLOCKED'}`
    );
    if (!clear) fail(`shop ${s.id}: something still blocks the entrance (${hit2 ? byCollider.get(hit2.collider.handle)?.id || 'unknown' : 'none'} at ${toi.toFixed(2)} m)`);
  }
}

// --- 2. the body glides after it lands, then still comes to rest -------------
// The roadworks chain added in phase 5 runs down the centre line (z = 0) from
// x -6.4 to 43.2, so the old fixture at z = 0 slid straight into chainCone2 and
// chainBarrier2 and stopped after 3.9 m. That is an obstacle, not the friction:
// the same push on a clear stretch of the same road glides about 7 m. Drop the
// body further east at x = 88, z = 1.2, clear of the chain and between the two
// traffic lanes; it drifts about a metre toward the centre while falling.
{
  const { world, events, level, ragdoll } = makeWorld();
  level.reset();
  const drop = { x: 88, y: 1.4, z: 1.2 };
  const blockers = level.props.filter((p) => {
    if (p.traffic || p.challenge) return false;
    const t = p.home && p.home.pos ? p.home.pos : p.body.translation();
    return t.x > drop.x - 1 && t.x < drop.x + 10 && Math.abs(t.z) < 1.5;
  });
  if (blockers.length) fail(`the ice-slide stretch is not clear: ${blockers.map((p) => p.id).join(', ')}`);
  // drop it onto the road from just above and let it settle, then shove it
  // along at 8 m/s — a real landing, not a body spawned inside the asphalt
  ragdoll.place(drop, 0);
  ragdoll.setDynamic();
  for (let i = 0; i < 1.6 / h; i += 1) world.step(events);
  ragdoll.pushAir(8, 0, 0);

  const start = ragdoll.pelvisPos();
  const x0 = start.x;
  let stopAt = -1;
  for (let i = 0; i < 12 / h; i += 1) {
    world.step(events);
    events.drainCollisionEvents(() => {});
    const speed = ragdoll.coreSpeeds();
    if (stopAt < 0 && speed.linear < CONFIG.turn.restSpeed && i > 0.5 / h) stopAt = i * h;
  }
  const slid = ragdoll.pelvisPos().x - x0;
  console.log(`ice slide: ${slid.toFixed(1)} m of glide from 8 m/s, settled ${stopAt < 0 ? 'never' : stopAt.toFixed(1) + ' s'}`);
  if (slid < 4) fail(`the body barely slid (${slid.toFixed(1)} m)`);
  if (slid > 26) fail(`the body slid absurdly far (${slid.toFixed(1)} m)`);
  if (stopAt < 0) fail('the body never came to rest');
}

// --- 3. traffic exists, is kinematic, and only collides with the flyer -------
{
  const { level } = makeWorld();
  const cars = level.props.filter((p) => p.route);
  const bikes = cars.filter((p) => p.type === 'bike');
  console.log(`traffic: ${cars.length - bikes.length} vehicles, ${bikes.length} cyclists on routes`);
  if (cars.length < 5) fail('not enough traffic on the street');
  if (bikes.length < 1) fail('no cyclist on the pavement');
  for (const p of cars) {
    if (!p.body.isKinematic()) fail(`${p.id} is not kinematic`);
    const groups = p.colliders[0].collisionGroups();
    // membership 0x0004 (seen by the hero's filter), filter 0x0002 (hero only)
    if (groups !== 0x00040002) fail(`${p.id} is on the wrong collision layer (${groups})`);
  }
}

// --- 4. a car driving into the body is a real, fast contact ------------------
{
  const { world, events, level, ragdoll } = makeWorld();
  level.reset();
  const car = level.props.find((p) => p.id === 'drive1');
  const route = car.route;
  // start the car just short of the body lying in the near lane
  route.t = (-8 - route.from.x) / (route.to.x - route.from.x);
  car.body.setTranslation({ x: -8, y: route.from.y, z: route.from.z }, true);
  ragdoll.place({ x: 0, y: 0.08, z: 2.3 }, 0);
  ragdoll.setDynamic();

  const carColliders = new Set(car.colliders.map((c) => c.handle));
  const ragColliders = new Set(ragdoll.parts.map((p) => p.collider.handle));
  let best = 0;
  let measured = 0;
  for (let i = 0; i < 4 / h; i += 1) {
    level.snapshot();
    // the same route step the game runs every physics tick
    route.t += (h * route.speed) / route.length;
    const cx = route.from.x + (route.to.x - route.from.x) * route.t;
    car.body.setNextKinematicTranslation({ x: cx, y: route.from.y, z: route.from.z });
    world.step(events);
    measured = Math.max(measured, Math.hypot(car.prev.x, car.prev.z));
    events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const carHit = carColliders.has(h1) || carColliders.has(h2);
      const bodyHit = ragColliders.has(h1) || ragColliders.has(h2);
      if (!carHit || !bodyHit) return;
      const part = ragdoll.parts.find((p) => p.collider.handle === h1 || p.collider.handle === h2);
      if (!part) return;
      best = Math.max(best, Math.hypot(part.prev.x - car.prev.x, part.prev.y - car.prev.y, part.prev.z - car.prev.z));
    });
  }
  console.log(`traffic hit: car measured at ${measured.toFixed(1)} m/s, closest contact ${best.toFixed(1)} m/s`);
  if (measured < 3) fail(`the moving car does not report its speed (${measured.toFixed(1)} m/s)`);
  if (best < CONFIG.score.minImpactSpeed) fail(`a car driving into the body is too soft to register (${best.toFixed(1)} m/s)`);
}

// --- 5. the chimneys are open at the top and tall enough to fall into ---------
{
  const stacks = CHIMNEYS;
  const wanted = SHOPS.filter((s) => s.chimney).length;
  console.log(`chimneys: ${stacks.length} stacks on ${stacks.map((c) => c.shop).join(', ')}`);
  if (stacks.length !== wanted) fail(`${stacks.length} chimneys for ${wanted} flagged shops`);
  for (const c of stacks) {
    const mouth = c.inner * 2;
    if (mouth < 0.7) fail(`chimney ${c.shop} mouth is only ${mouth.toFixed(2)} m wide`);
    if (c.top - c.base < CONFIG.chimney.depth) fail(`chimney ${c.shop} is shorter than the body can drop`);
    if (c.colliders.length !== 4) fail(`chimney ${c.shop} has ${c.colliders.length} walls`);
    // the walls must leave a hole in the middle, not a plug
    const wall = c.colliders[0];
    if (Math.abs(wall.hx) < 0.1 || Math.abs(wall.hy) < 0.5) fail(`chimney ${c.shop} walls are wrong`);
    if (c.top < SHOP.wallH + 1.4) fail(`chimney ${c.shop} barely clears the roof`);
  }
}

// --- 6. the world got bigger, and the old bounds moved with it ---------------
{
  console.log(`block: x ${GROUND.xMin}..${GROUND.xMax}, z ${GROUND.zMin}..${GROUND.zMax}`);
  if (GROUND.xMax - GROUND.xMin < 160) fail('the block did not get wider');
}

if (failures === 0) console.log('\nOK: shops are enterable, the floor is icy, traffic is on its own layer');
else { console.log(`\n${failures} failure(s)`); process.exitCode = 1; }
