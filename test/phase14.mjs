// Phase 14 headless checks: denser routes and street life without growing the
// city footprint. Covers prop counts, the three connected impact routes,
// hydrant burst, crossing-pause walkers, traffic tyre contact and the
// kerbside roadworks that replace the centre line of cones.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, TRAFFIC, CITY_FIELD } from '../src/level.js';
import { HYDRANT, hydrantSprayDir, applyHydrantBurst } from '../src/hydrant.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); };

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const owner = new Map();
  for (const p of level.props) for (const c of p.colliders || []) owner.set(c.handle, p.id);
  for (let i = 0; i < Math.round(1.6 / h); i += 1) {
    world.step(events);
    events.drainCollisionEvents(() => {});
  }
  return { world, events, level, owner };
}

function launchBall(world, { x, y, z, vx, vy, vz, r, density }) {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setCcdEnabled(true)
  );
  world.createCollider(
    RAPIER.ColliderDesc.ball(r).setDensity(density).setFriction(0.4).setRestitution(0.2),
    body
  );
}

function stepAndLog(world, events, owner, seconds = 3.2) {
  const hits = new Set();
  for (let i = 0; i < Math.round(seconds / h); i += 1) {
    world.step(events);
    events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = owner.get(h1);
      const b = owner.get(h2);
      if (a && b) hits.add([a, b].sort().join('+'));
    });
  }
  return hits;
}

/* 1. footprint: Phase 14 517 base props / 55 NPCs plus Phase 17's 27 additions */
{
  const { level } = makeWorld();
  const npc = level.props.filter((p) => p.type === 'npc').length;
  const boom = level.props.filter((p) => p.type === 'boom').length;
  const windowProps = level.props.filter((p) => p.type === 'window').length;
  console.log(`footprint: ${level.props.length} base props (browser adds 5 glass panes → 549), ${npc} NPCs, ${boom} boom entries`);
  ok(level.props.length === 544, `expected 544 base prop entries, found ${level.props.length}`);
  ok(npc === 62, `expected 62 NPCs, found ${npc}`);
  ok(boom === 60, `expected 60 boom entries, found ${boom}`);
  ok(windowProps === 11, `expected 11 base window panes, found ${windowProps}`);
  ok(CITY_FIELD.xMin === -16 && CITY_FIELD.xMax === 136 && CITY_FIELD.zMin === -40 && CITY_FIELD.zMax === 34,
    'the playable city field moved');
}

/* 2. route 1: delivery handcart → four loose boxes → parked van door */
{
  const { world, events, level, owner } = makeWorld();
  const byId = Object.fromEntries(level.props.map((p) => [p.id, p]));
  const ids = ['cart5', 'crate12', 'crate17', 'crate11', 'crate4', 'van'];
  ok(byId.cart5.type === 'handcart', 'cart5 is no longer a delivery handcart');
  const chain = ['cart5', 'crate12', 'crate17', 'crate11', 'crate4'];
  for (let i = 0; i < chain.length - 1; i += 1) {
    const a = byId[chain[i]].home.pos;
    const b = byId[chain[i + 1]].home.pos;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    ok(d < 1.35, `${chain[i]} and ${chain[i + 1]} are too far apart (${d.toFixed(2)} m)`);
  }
  launchBall(world, { x: 9.8, y: 0.6, z: -8.51, vx: 17, vy: 0.25, vz: 4.1, r: 0.35, density: 230 });
  const hits = stepAndLog(world, events, owner);
  const need = ['cart5+crate12', 'crate12+crate17', 'crate11+crate17', 'crate11+crate4', 'crate4+van'];
  for (const k of need) ok(hits.has(k), `route 1 chain is missing ${k}`);
  const moved = {};
  for (const id of ids) {
    const p = byId[id];
    const t = p.body.translation();
    moved[id] = +Math.hypot(t.x - p.home.pos.x, t.z - p.home.pos.z).toFixed(2);
  }
  for (const id of ['cart5', 'crate12', 'crate17', 'crate11', 'crate4']) {
    ok(moved[id] > 0.3, `${id} barely moved (${moved[id]} m)`);
  }
  console.log(`route 1: ${need.join(' -> ')} (moved ${moved.cart5} m cart, ${moved.crate4} m last box)`);
  world.free();
}

/* 3. route 2: news rack → two cafe chairs → striped awning */
{
  const { world, events, level, owner } = makeWorld();
  const byId = Object.fromEntries(level.props.map((p) => [p.id, p]));
  ok(byId.canopy2.name === 'CAFE AWNING', 'canopy2 is not the cafe awning');
  const seq = ['news4', 'chair3', 'chair4', 'canopy2'];
  for (let i = 0; i < seq.length - 1; i += 1) {
    const a = byId[seq[i]].home.pos;
    const b = byId[seq[i + 1]].home.pos;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    ok(d < 2.0, `${seq[i]} and ${seq[i + 1]} are too far apart (${d.toFixed(2)} m)`);
  }
  launchBall(world, { x: 20.7, y: 0.44, z: -4.86, vx: 10, vy: 0.05, vz: -6, r: 0.32, density: 120 });
  const hits = stepAndLog(world, events, owner);
  const need = ['chair3+news4', 'chair3+chair4', 'canopy2+chair4'];
  for (const k of need) ok(hits.has(k), `route 2 chain is missing ${k}`);
  const movedNews = Math.hypot(
    byId.news4.body.translation().x - byId.news4.home.pos.x,
    byId.news4.body.translation().z - byId.news4.home.pos.z
  );
  ok(movedNews > 0.1, 'the news rack did not budge');
  console.log(`route 2: ${need.join(' -> ')}`);
  world.free();
}

/* 4. route 3: low hit on hydrant → spray fan → reachable street sign topples */
{
  const { world, events, level, owner } = makeWorld();
  const hyd = level.props.find((p) => p.id === 'hydrant1');
  const sign = level.props.find((p) => p.id === 'street1');
  const origin = hyd.body.translation();
  const dir = hydrantSprayDir(origin, level.props, { x: 1, z: 0 });
  const dSign = Math.hypot(sign.home.pos.x - origin.x, sign.home.pos.z - origin.z);
  ok(dSign < HYDRANT.range, `street sign is out of hydrant range (${dSign.toFixed(2)} m)`);
  const before = sign.body.translation();
  const burst = applyHydrantBurst(origin, level.props, { x: 1, z: 0 }, 1, 8);
  ok(burst.targets.some((t) => t.prop.id === 'street1'), 'the hydrant fan does not reach street1');
  ok(burst.dir.x * (sign.home.pos.x - origin.x) + burst.dir.z * (sign.home.pos.z - origin.z) > 0,
    'hydrant spray points away from the sign');
  for (let i = 0; i < Math.round(2.0 / h); i += 1) {
    world.step(events);
    events.drainCollisionEvents(() => {});
  }
  const after = sign.body.translation();
  const q = sign.body.rotation();
  const tilt = (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180) / Math.PI;
  const movedSign = Math.hypot(after.x - before.x, after.z - before.z);
  ok(tilt > 15 || movedSign > 0.35, `the street sign did not topple (tilt ${tilt.toFixed(0)}°, moved ${movedSign.toFixed(2)} m)`);
  console.log(`route 3: hydrant1 → ${burst.targets.map((t) => t.prop.id).join(', ')}; sign tilt ${tilt.toFixed(0)}° moved ${movedSign.toFixed(2)} m`);
  world.free();
}

/* 5. crossing-pause walkers on working sidewalks */
{
  const { level } = makeWorld();
  for (const id of ['npc3', 'npc12']) {
    const p = level.props.find((q) => q.id === id);
    ok(!!p && !!p.walk, `${id} has no walk`);
    ok(p.walk.crossings && p.walk.crossings.length === 2, `${id} has no kerb crossing stops`);
    for (const c of p.walk.crossings || []) {
      const z = p.walk.from.z + (p.walk.to.z - p.walk.from.z) * c.t;
      ok(Math.abs(Math.abs(z) - 4.6) < 0.8, `${id} crossing pause at t ${c.t} is not at a kerb (z ${z.toFixed(2)})`);
      ok(c.wait >= 1.2, `${id} crossing pause is too short`);
    }
  }
  // the delivery route no longer runs through a pedestrian beat
  for (const w of level.props.filter((p) => p.walk)) {
    const { from, to } = w.walk;
    const z0 = Math.min(from.z, to.z), z1 = Math.max(from.z, to.z);
    const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x);
    const clash = x1 > 10.5 && x0 < 16.2 && z0 < -6.5 && z1 > -8.5;
    // crossers pass over the delivery lane only at the zebra (x 48.8 / 59.3), never along it
    ok(!clash, `${w.id} walk route still runs through the delivery boxes`);
  }
  console.log('walkers: npc3 and npc12 cross at the zebra with two kerb pauses each; delivery lane is clear');
}

/* 6. traffic tyre contact, wheel geometry and spin radius */
{
  for (const t of TRAFFIC) {
    if (t.type !== 'car') continue;
    const halfY = t.boxes[0].half.y;
    const wheelR = t.kind === 'van' ? 0.4 : 0.34;
    const want = +(halfY + 0.02 + wheelR + 0.02).toFixed(2);
    ok(Math.abs(t.route.from.y - want) < 0.011, `${t.id} route height ${t.route.from.y} != tyre contact ${want}`);
    ok(Math.abs(t.route.to.y - want) < 0.011, `${t.id} route end height ${t.route.to.y} != ${want}`);
  }
  const { level } = makeWorld();
  for (const p of level.props.filter((q) => q.vehicle)) {
    const body = p.boxes && p.boxes[0];
    if (!body) continue;
    const by = body.offset ? body.offset.y : 0;
    const bottom = p.home.pos.y + by - body.half.y;
    ok(bottom >= -0.01 && bottom <= 0.09, `${p.id} body sits ${bottom.toFixed(3)} m above the road`);
  }
  console.log(`traffic: ${TRAFFIC.filter((t) => t.type === 'car').length} cars sit on their tyres; ${level.props.filter((q) => q.vehicle).length} parked vehicles rest on the road`);
}

/* 7. centre line no longer a wall of cones: one centre pair, the rest kerbside */
{
  const { level } = makeWorld();
  const medians = level.props.filter((p) => p.median);
  const centre = medians.filter((p) => Math.abs(p.home.pos.z) < 1);
  const kerb = medians.filter((p) => Math.abs(p.home.pos.z) >= 1);
  ok(medians.length === 16, `expected 16 roadworks props, found ${medians.length}`);
  ok(centre.length === 2 && centre.every((p) => /1$/.test(p.id)), `centre line still has ${centre.length} props`);
  for (const p of kerb) {
    ok(Math.abs(p.home.pos.z) >= 3.7 && Math.abs(p.home.pos.z) <= 4.45, `${p.id} is not in a kerbside worksite pocket`);
  }
  // traffic sweep misses every roadworks prop
  let tightest = Infinity;
  for (const car of level.props.filter((p) => p.traffic && p.route)) {
    const r = car.route;
    const alongX = Math.abs(r.from.z - r.to.z) < 1e-6;
    for (const b of car.boxes) {
      const swept = alongX
        ? { x0: Math.min(r.from.x, r.to.x) + b.offset.x - b.half.x, x1: Math.max(r.from.x, r.to.x) + b.offset.x + b.half.x, z0: r.from.z + b.offset.z - b.half.z, z1: r.from.z + b.offset.z + b.half.z }
        : { x0: r.from.x + b.offset.x - b.half.x, x1: r.from.x + b.offset.x + b.half.x, z0: Math.min(r.from.z, r.to.z) + b.offset.z - b.half.z, z1: Math.max(r.from.z, r.to.z) + b.offset.z + b.half.z };
      for (const p of medians) {
        const t = p.home.pos;
        const mb = p.boxes[0];
        const mx0 = t.x + mb.offset.x - mb.half.x, mx1 = t.x + mb.offset.x + mb.half.x;
        const mz0 = t.z + mb.offset.z - mb.half.z, mz1 = t.z + mb.offset.z + mb.half.z;
        const gapX = Math.max(swept.x0 - mx1, mx0 - swept.x1, 0);
        const gapZ = Math.max(swept.z0 - mz1, mz0 - swept.z1, 0);
        const gap = Math.hypot(gapX, gapZ);
        ok(gap > 0.02, `${car.id} path overlaps ${p.id}`);
        tightest = Math.min(tightest, gap);
      }
    }
  }
  console.log(`roadworks: ${centre.length} centre pair, ${kerb.length} kerbside pockets; tightest traffic clearance ${tightest.toFixed(2)} m`);
}

/* 8. moving traffic collisions from both directions and both lanes */
{
  const cases = [
    { id: 'drive1', dir: 1, ballVel: 18 },   // eastbound car, shot chasing from behind
    { id: 'drive1', dir: 1, ballVel: -18 },  // eastbound car, shot head-on from ahead
    { id: 'drive3', dir: -1, ballVel: -18 }, // westbound car, shot chasing from behind
    { id: 'drive3', dir: -1, ballVel: 18 },  // westbound car, shot head-on from ahead
  ];
  for (const c of cases) {
    const { world, events, level, owner } = makeWorld();
    const car = level.props.find((p) => p.id === c.id);
    const t = car.body.translation();
    const bx = t.x - c.dir * 1.8;
    const ball = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(bx, 0.75, t.z).setLinvel(c.ballVel, 0, 0).setCcdEnabled(true)
    );
    const bc = world.createCollider(
      RAPIER.ColliderDesc.ball(0.35).setDensity(120).setFriction(0.3).setRestitution(0.2).setCollisionGroups(0x00020004),
      ball
    );
    owner.set(bc.handle, 'ball');
    const hits = stepAndLog(world, events, owner, 1.4);
    const carHit = hits.has([c.id, 'ball'].sort().join('+'));
    const after = car.body.translation();
    ok(carHit, `${c.id} was not hit by the ${c.ballVel > 0 ? 'eastbound' : 'westbound'} shot`);
    ok(car.body.isKinematic(), `${c.id} left its kinematic traffic lane after the hit`);
    ok(Number.isFinite(after.x) && Math.abs(after.z - t.z) < 0.01, `${c.id} drifted off its lane after the hit`);
    world.free();
  }
  console.log('moving collisions: eastbound and westbound cars hit from behind and head-on, all stay on their lanes');
}

/* 9. parked vehicle collisions from both sides */
{
  for (const dir of [-1, 1]) {
    const { world, events, level, owner } = makeWorld();
    const van = level.props.find((p) => p.id === 'van');
    const t = van.body.translation();
    const ball = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(t.x + dir * 3.0, 0.65, t.z - 0.2).setLinvel(-dir * 14, 0, 0.6).setCcdEnabled(true)
    );
    const bc = world.createCollider(RAPIER.ColliderDesc.ball(0.35).setDensity(150).setFriction(0.3).setRestitution(0.2), ball);
    owner.set(bc.handle, 'ball');
    const hits = stepAndLog(world, events, owner, 2.0);
    const a = van.body.translation();
    ok(hits.has('ball+van') && Number.isFinite(a.x), `parked van did not react to a hit from ${dir < 0 ? 'the west' : 'the east'}`);
    world.free();
  }
  console.log('parked collisions: van takes a hit from the west and from the east');
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nOK: phase 14 routes, hydrant, walkers, traffic contact and kerbside roadworks pass');
