// Two air vents, one duct: a body that goes into either mouth has to come out
// of the other end with a real shove, without a single teleport on the way.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel } from '../src/park.js';
import { VENTS, VENT_CONFIG, ventPath, ventMouth, ventSample } from '../src/vents.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); else console.log('  ok:', msg); };

const g = Math.abs(CONFIG.physics.gravity);
const h = CONFIG.physics.timestep;

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
  world.timestep = h;
  const level = createParkLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, level, ragdoll };
}

/** One second of game, in the same order main.js runs it. */
function stepAll(state, now) {
  const { world, level, ragdoll } = state;
  world.step();
  level.buoyancy(h);
  level.current(h);
  level.playerWater(h, ragdoll, now, null);
  level.ride(h, ragdoll, now);
  const ev = level.ventRide(h, ragdoll, now);
  level.bowlRide(h, ragdoll, now);
  level.tickFx(h);
  return ev;
}

/** Ride the system from one mouth and report everything that happened. */
function ride(state, fromId, { speed = null, exit = null, entryVel = null, frames = Math.ceil(24 / h) } = {}) {
  const { level, ragdoll } = state;
  const keepSpeed = VENT_CONFIG.speed;
  const keepExit = VENT_CONFIG.exit;
  if (speed != null) VENT_CONFIG.speed = speed;
  if (exit != null) VENT_CONFIG.exit = exit;
  const m = ventMouth(fromId);
  // drop in from above the mouth: a body spawned with its legs inside the deck
  // pops out of the floor and enters the duct in a different pose every time
  ragdoll.place({ x: m.x + m.dirX * 2.0, y: 2.6, z: m.z + m.dirZ * 2.0 }, 0);
  if (entryVel) {
    const list = ragdoll.bodies instanceof Map ? [...ragdoll.bodies.values()] : ragdoll.parts;
    for (const part of list) {
      const b = part.body || part;
      if (b && b.isDynamic && b.isDynamic()) b.setLinvel(entryVel, true);
    }
  }
  let now = 0;
  let enter = null;
  let launch = null;
  let maxStep = 0;
  let prev = null;
  let launchMouth = null;
  let lowY = Infinity;
  let highY = -Infinity;
  let launchedAt = -1;
  let afterMove = 0;
  let launchVel = null;
  let rest = null;
  const waterAt = (x, z) => {
    const pool = level.pools.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
    if (pool) return pool.id;
    return level.inWater(x, z) ? 'river' : null;
  };
  for (let i = 0; i < frames; i += 1) {
    const ev = stepAll(state, now);
    now += h;
    if (ev && ev.enter) enter = ev.enter;
    if (ev && ev.launch) {
      launch = ev.launch;
      launchMouth = ventMouth(ev.launch.to);
      launchedAt = now;
      const v = ragdoll.pelvisLinvel();
      launchVel = { ...v };
    }
    const p = ragdoll.pelvisPos();
    if (prev) maxStep = Math.max(maxStep, Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z));
    prev = { x: p.x, y: p.y, z: p.z };
    const st = level.ventState();
    if (st.phase !== 'idle' || (launch && now - launchedAt < 1.4)) {
      lowY = Math.min(lowY, p.y);
      highY = Math.max(highY, p.y);
    }
    if (launch && now - launchedAt > 1.4) {
      afterMove = Math.hypot(p.x - launchMouth.x, p.z - launchMouth.z);
      // keep watching until the body comes to rest, so the test knows where the
      // exit line actually put it
      const v = ragdoll.pelvisLinvel();
      if (now - launchedAt > 2.2 && Math.hypot(v.x, v.y, v.z) < 0.7) {
        rest = { x: p.x, y: p.y, z: p.z, t: now - launchedAt, water: waterAt(p.x, p.z) };
        break;
      }
      if (now - launchedAt > 10) {
        rest = { x: p.x, y: p.y, z: p.z, t: now - launchedAt, water: waterAt(p.x, p.z) };
        break;
      }
    }
  }
  VENT_CONFIG.speed = keepSpeed;
  VENT_CONFIG.exit = keepExit;
  return { enter, launch, maxStep, lowY, highY, trip: launchedAt >= 0 ? launchedAt - (enter ? 0 : 0) : 0, afterMove, launchVel, rest };
}

/* --------------------------------------------------------------- placement */
{
  ok(VENTS.length === 2, 'there are two air vents');
  const [a, b] = VENTS;
  const dist = Math.hypot(a.x - b.x, a.z - b.z);
  ok(dist > 120, `they stand ${dist.toFixed(0)} m apart, at opposite ends of the park`);
  const dx = (b.x - a.x) / dist;
  const dz = (b.z - a.z) / dist;
  // both mouths face across the park, so whichever one fires you, you land in
  // the middle of it rather than out into the hedge
  ok(a.dir.x * dx + a.dir.z * dz > 0.4, 'the west mouth faces across the park');
  ok(b.dir.x * dx + b.dir.z * dz < -0.4, 'and the east mouth faces back the other way');
  ok(VENT_CONFIG.exit.up > 6, 'the launch has real lift on it');
  ok(VENT_CONFIG.speed > 10, 'the duct is fast enough to be a shortcut');
}

/* ----------------------------------------------------------------- the duct */
{
  const path = ventPath();
  ok(path.length > 150, `the duct is ${path.length.toFixed(0)} m of tube`);
  let worst = 0;
  for (let i = 1; i < path.pts.length; i += 1) {
    const a = path.pts[i - 1];
    const b = path.pts[i];
    worst = Math.max(worst, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  ok(worst < 1.0, `it is sampled in ordinary steps (longest ${worst.toFixed(2)} m)`);
  const mid = ventSample(path.length / 2);
  ok(mid.y > 12, `the long run is up at ${mid.y.toFixed(1)} m, over the roofs`);
  const west = ventMouth('west');
  const east = ventMouth('east');
  const start = path.pts[0];
  const end = path.pts[path.pts.length - 1];
  ok(Math.hypot(start.x - west.x, start.z - west.z) < 1.5, 'the duct starts at the west mouth');
  ok(Math.hypot(end.x - east.x, end.z - east.z) < 3.0, 'and finishes just outside the east mouth');
}

/* ---------------------------------------------------------- the housings */
{
  const { level } = makeWorld();
  for (const v of VENTS) {
    const m = ventMouth(v.id);
    const near = level.statics.filter(
      (s) => Math.hypot(s.pos.x - v.x, s.pos.z - v.z) < 9 && s.pos.y + s.half.y > 6,
    );
    ok(near.length >= 3, `the ${v.id} housing is a tall solid structure (${near.length} pieces)`);
    // nothing is in the mouth itself: that hole is how you get in
    const inside = level.statics.filter((s) => {
      if (s.quat) return false;
      const half = s.half;
      return (
        m.x > s.pos.x - half.x && m.x < s.pos.x + half.x &&
        m.z > s.pos.z - half.z && m.z < s.pos.z + half.z &&
        m.y > s.pos.y - half.y && m.y < s.pos.y + half.y
      );
    });
    ok(inside.length === 0, `the ${v.id} mouth is an open hole, not a wall`);
  }
}

/* ----------------------------------------------------------- a ride, west to east */
{
  const state = makeWorld();
  const r = ride(state, 'west');
  ok(!!r.enter, 'a body in front of the west mouth is taken');
  ok(r.enter && r.enter.to === 'east', 'it is the east vent that will receive it');
  ok(!!r.launch, 'and it is fired out of the far end');
  if (r.launch) {
    ok(r.launch.to === 'east', 'the launch is out of the east station');
    const m = ventMouth('east');
    const at = r.launch.at;
    ok(Math.hypot(at.x - m.x, at.z - m.z) < 2.0, 'the launch happens at the east mouth');
    ok(r.launchVel && r.launchVel.y > 4, `with the body thrown upwards (${(r.launchVel ? r.launchVel.y : 0).toFixed(1)} m/s)`);
    const out = r.launchVel
      ? r.launchVel.x * m.dirX + r.launchVel.z * m.dirZ
      : 0;
    ok(out > 3, `and outwards through the mouth (${out.toFixed(1)} m/s)`);
    ok(r.trip > 3 && r.trip < 14, `the trip takes ${r.trip.toFixed(1)} s`);
  }
  ok(r.afterMove > 4, `the body keeps flying after it comes out (${r.afterMove.toFixed(1)} m)`);
  ok(r.maxStep < 1.6, `nothing teleports: the biggest single-frame move is ${r.maxStep.toFixed(2)} m`);
  ok(r.lowY > 0.9, `it never drops through the deck (lowest ${r.lowY.toFixed(1)} m)`);
  ok(r.highY > 12, `it really goes up over the park (highest ${r.highY.toFixed(1)} m)`);
  ok(!!r.rest, 'the body comes back down and settles');
  if (r.rest) {
    ok(r.rest.water === 'river', `the exit line drops it in the lazy river (${r.rest.water || 'dry deck'} at ${r.rest.x.toFixed(1)}, ${r.rest.z.toFixed(1)})`);
    ok(Math.hypot(r.rest.x - ventMouth('east').x, r.rest.z - ventMouth('east').z) > 20, 'a good 20 m or more into the park');
  }
}

/* ------------------------------------------------------------ and back again */
{
  const state = makeWorld();
  const r = ride(state, 'east');
  ok(!!r.enter && r.enter.to === 'west', 'the east mouth takes a body too');
  ok(!!r.launch && r.launch.to === 'west', 'and it comes out of the west station');
  ok(r.afterMove > 4, 'the reverse trip carries the body out into the park too');
  ok(r.maxStep < 1.6, `and it does not teleport either (biggest step ${r.maxStep.toFixed(2)} m)`);
  if (r.launchVel) {
    // the west exit is turned off the mouth's own axis, which is what makes the
    // two ends go somewhere different
    const wm = ventMouth('west');
    const flat = Math.hypot(r.launchVel.x, r.launchVel.z) || 1;
    const cos = (r.launchVel.x * wm.dirX + r.launchVel.z * wm.dirZ) / flat;
    const deg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    ok(deg > 8 && deg < 26, `the west exit is aimed off its mouth's axis by ${deg.toFixed(0)} degrees`);
  }
  ok(!!r.rest, 'the reverse body comes back down and settles');
  if (r.rest) {
    ok(r.rest.water === 'twin', `the west exit line drops it in the twin pool (${r.rest.water || 'dry deck'} at ${r.rest.x.toFixed(1)}, ${r.rest.z.toFixed(1)})`);
  }
}

/* ---------------------------------------------------------------- tuning */
{
  const fast = ride(makeWorld(), 'west', { speed: 26 });
  const slow = ride(makeWorld(), 'west', { speed: 13 });
  ok(fast.trip && slow.trip, 'both speeds complete');
  ok(slow.trip > fast.trip * 1.5, `halving the speed takes longer (${fast.trip.toFixed(1)} s -> ${slow.trip.toFixed(1)} s)`);

  const gentle = ride(makeWorld(), 'west', { exit: { out: 3, up: 4.5, spin: 0 } });
  ok(gentle.launchVel && Math.abs(gentle.launchVel.y - 4.5) < 2.5, 'the exit impulse is configurable');
}

/* --------------------------------------------- momentum in, momentum out */
{
  // a body hurled into the mouth comes out harder than one that just fell in
  const m0 = ventMouth('west');
  const r1 = ride(makeWorld(), 'west', { entryVel: { x: -m0.dirX * 18, y: 0, z: -m0.dirZ * 18 } });
  const r2 = ride(makeWorld(), 'west');
  ok(!!r1.launch && !!r2.launch, 'both a fast entry and a soft one complete');
  if (r1.launchVel && r2.launchVel) {
    const fastUp = r1.launchVel.y;
    const softUp = r2.launchVel.y;
    ok(fastUp >= softUp - 0.6, `a hard entry is thrown at least as hard (${softUp.toFixed(1)} -> ${fastUp.toFixed(1)} m/s)`);
    ok(r1.trip <= r2.trip + 0.4, `and it is carried no slower (${r2.trip.toFixed(1)} s -> ${r1.trip.toFixed(1)} s)`);
  }
}

/* --------------------------------------------------------- no double trips */
{
  const state = makeWorld();
  const { level, ragdoll } = state;
  const m = ventMouth('west');
  ragdoll.place({ x: m.x + m.dirX * 2, y: 1.6, z: m.z + m.dirZ * 2 }, 0);
  let now = 0;
  let enters = 0;
  for (let i = 0; i < Math.ceil(20 / h); i += 1) {
    const ev = stepAll(state, now);
    now += h;
    if (ev && ev.enter) enters += 1;
  }
  ok(enters === 1, `one trip per entry (${enters} take${enters === 1 ? '' : 's'})`);
}

if (failures) {
  console.log(`\nFAIL: ${failures} air vent check(s) failed`);
  process.exit(1);
}
console.log('\nthe air lifts work');
