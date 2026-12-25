// Phase 13: Splash World slides, landing area, water polish and retry.
// Repeatable headless checks for all 22 chute paths, ordinary sling shots,
// false catches, reset/retry, the bowl, paired air vents, race lanes, the full
// lazy-river lap under its bridges, wave direction, neutral pools, breakable
// signs and swim controls. Visual changes are checked by the build/browser, not
// here; this file checks the gameplay and level data behind them.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel, POOLS, CHUTES, BOWL } from '../src/park.js';
import { RIVER, riverPath, riverAt } from '../src/river.js';
import { VENTS, VENT_CONFIG, ventPath, ventMouth, ventSample } from '../src/vents.js';
import { aimSpeed, aimDirection, pouchOrigin, launchScale, launchDrag } from '../src/aim.js';
import { createBreakables, kindOf } from '../src/breakable.js';
import fs from 'node:fs/promises';
import path from 'node:path';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const G = Math.abs(CONFIG.physics.gravity);
const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
world.timestep = DT;
const level = createParkLevel(RAPIER, world, { crowdDensity: 0, waterDetail: 0.35 });
const ragdoll = createRagdoll(RAPIER, world, CONFIG);

let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log(`  ok: ${msg}`);
  else { failures += 1; console.log(`  FAIL: ${msg}`); }
};
const fmt = (p) => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`;
const dynBodies = () => ragdoll.parts.map((p) => p.body || p).filter((b) => b.isDynamic && b.isDynamic());
const pelvis = () => ragdoll.pelvisPos();
const quiet = () => { for (const p of level.props) if (p.body.isDynamic()) p.body.sleep(); };
const disableCrowd = () => { for (const p of level.props) if (p.npc && p.body) p.body.setEnabled(false); };
disableCrowd();
quiet();
const fresh = () => { level.reset(); disableCrowd(); quiet(); };

let sim = 0;
const DT_USE = () => world.timestep || DT;
function stepAll(steer = null, events = null) {
  const dt = DT_USE();
  world.step();
  const st = { dt };
  st.ride = level.ride(dt, ragdoll, sim);
  level.buoyancy(dt);
  level.current(dt);
  st.water = level.playerWater(dt, ragdoll, sim, steer);
  st.vent = level.ventRide(dt, ragdoll, sim);
  st.bowl = level.bowlRide(dt, ragdoll, sim);
  level.tickFx(dt);
  sim += dt;
  if (events) events(st);
  return st;
}
const poolBox = (id) => POOLS.find((p) => p.id === id);
const endPoolOf = (c) => {
  const end = c.ride.pts[c.ride.pts.length - 1];
  const p = POOLS.find((q) => !q.channel && end.x >= q.x0 && end.x <= q.x1 && end.z >= q.z0 && end.z <= q.z1);
  return p ? p.id : null;
};
const setVel = (vx, vy, vz) => { for (const b of dynBodies()) b.setLinvel({ x: vx, y: vy, z: vz }, true); };

/* ================================================================ 1. chutes */
console.log('\n1. all 22 chute paths: off-centre entry from above the mouth, progress, exit, pool contact, control:');
const chuteRows = [];
async function runChute(c, side) {
  fresh();
  const pts = c.ride.pts;
  const t0 = c.ride.tans[0];
  const tl = Math.hypot(t0.x, t0.z);
  const lx = tl > 0.05 ? -t0.z / tl : 1;
  const lz = tl > 0.05 ? t0.x / tl : 0;
  const off = c.width * 0.34 * side;
  const p0 = pts[0];
  ragdoll.place({ x: p0.x + lx * off, y: p0.y + 1.2, z: p0.z + lz * off }, 0);
  setVel(t0.x * 6 - lx * 2.8 * side, Math.min(0, t0.y * 6) - 0.2, t0.z * 6 - lz * 2.8 * side);
  let entered = null, exit = null, maxFrac = 0, wet = null, wetFrames = 0;
  let maxStep = 0;
  let prev = { ...pelvis() };
  let t = 0;
  const want = endPoolOf(c);
  for (let i = 0; i < 1200; i += 1) {
    const st = stepAll(null);
    if (st.ride?.enter && !entered) entered = { id: st.ride.enter.id, t };
    if (st.ride?.exit) exit = { id: st.ride.exit.id, t };
    const p = pelvis();
    maxStep = Math.max(maxStep, Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z));
    prev = { x: p.x, y: p.y, z: p.z };
    const rs = level.rideState();
    if (rs.chute === c.id) maxFrac = Math.max(maxFrac, rs.i / (pts.length - 1));
    const wi = level.waterInfo();
    if (wi.poolId === want) {
      if (!wet) wet = { id: wi.poolId, t };
      wetFrames += 1;
      if (exit && wetFrames >= 42) break;
    } else wetFrames = 0;
    t += DT;
  }
  const rs0 = level.rideState();
  // control returned: once out of the chute and afloat, a normal swim velocity
  // has to move the body; nothing may still own it or pin it in a wall.
  let moved = 0;
  if (exit && wet && rs0.chute === null) {
    const a = { ...pelvis() };
    setVel(2.4, 0, 0);
    for (let i = 0; i < 36; i += 1) stepAll(null);
    const b = pelvis();
    moved = Math.hypot(b.x - a.x, b.z - a.z);
  }
  const wi = level.waterInfo();
  const control = rs0.chute === null && wi.poolId === want && wi.inWater > 0 && moved > 0.15;
  return {
    chute: c.id, kind: c.kind, side, entered, exit, maxFrac: +maxFrac.toFixed(3),
    maxStep: +maxStep.toFixed(3), wet, want, control, moved: +moved.toFixed(2),
    t: +t.toFixed(2), end: { ...pelvis() },
  };
}
for (const c of CHUTES) {
  const pair = [];
  for (const side of [1, -1]) {
    const r = await runChute(c, side);
    chuteRows.push(r);
    pair.push(r);
    const good = r.entered?.id === c.id && r.exit?.id === c.id && r.maxFrac >= 0.78
      && r.wet?.id === r.want && r.control && r.maxStep < 1.6;
    ok(good, `${c.id} side ${side > 0 ? '+1' : '-1'}: enter ${r.entered?.id ?? '-'} -> exit ${r.exit?.id ?? '-'}`
      + ` progress ${r.maxFrac}, wet ${r.wet?.id ?? '-'}/${r.want}, control ${r.control} (moved ${r.moved} m),`
      + ` max step ${r.maxStep} m, ${r.t.toFixed(1)} s`);
  }
}
console.log(`  chute paths passed: ${chuteRows.filter((r) => r.entered?.id === r.chute && r.exit?.id === r.chute && r.maxFrac >= 0.78 && r.wet?.id === r.want && r.control).length}/${chuteRows.length} off-centre runs (22 paths x 2 sides)`);

/* ======================================================= 2. false catches */
console.log('\n2. false catches: beside the plastic, under the floor, above a tube roof, past the exit:');
const falseRows = [];
const ventTravel = [];
async function noCatch(label, x, y, z, vx, vy, vz, seconds = 0.4) {
  fresh();
  ragdoll.place({ x, y, z }, 0);
  setVel(vx, vy, vz);
  let enter = null;
  const n = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < n; i += 1) {
    const st = stepAll(null);
    if (st.ride?.enter) enter = st.ride.enter.id;
  }
  falseRows.push({ label, enter });
  return enter;
}
for (const c of CHUTES) {
  const pts = c.ride.pts;
  const mid = Math.floor(pts.length * 0.5);
  const q = pts[mid];
  const tan = c.ride.tans[mid];
  const tl = Math.hypot(tan.x, tan.z) || 1;
  // Pick the side of the trough with the most room from neighbouring chutes:
  // race lanes and junior slides sit close together, so the other side of one
  // lane can be inside the next lane's real trough.
  const lx = -tan.z / tl, lz = tan.x / tl;
  const lat = c.width * 0.62 + 0.22;
  const others = CHUTES.filter((k) => k.id !== c.id).flatMap((k) => k.ride.pts);
  const clearance = (sx, sz) => Math.min(...others.map((o) => Math.hypot(q.x + sx - o.x, q.z + sz - o.z)));
  const side = clearance(lx * lat, lz * lat) >= clearance(-lx * lat, -lz * lat) ? 1 : -1;
  const e = await noCatch(`${c.id}:beside`, q.x + lx * lat * side, q.y + 0.35, q.z + lz * lat * side,
    tan.x * 4, tan.y * 4, tan.z * 4, 0.4);
  if (e) ok(false, `${c.id}: body outside the trough beside plastic must not catch (caught ${e})`);
  if (c.kind !== 'drop') {
    const e2 = await noCatch(`${c.id}:under`, q.x, q.y - 0.85, q.z, 0, 0, 0, 0.3);
    if (e2) ok(false, `${c.id}: body under the chute floor must not catch (caught ${e2})`);
  }
}
{
  const tube = CHUTES.find((c) => c.kind === 'tube');
  const pts = tube.ride.pts;
  const mid = Math.floor(pts.length * 0.5);
  const q = pts[mid];
  const e = await noCatch(`${tube.id}:roof`, q.x, q.y + tube.width * 1.05, q.z, 0, 0, 0, 0.3);
  ok(e === null, `${tube.id}: a body above the closed tube roof is not caught through the plastic (caught ${e ?? 'none'})`);
  for (const id of ['kraken-main', 'minnow-main', 'viper-tube', 'racer-right', 'twin-blue']) {
    const c = CHUTES.find((k) => k.id === id);
    const end = c.ride.pts[c.ride.pts.length - 1];
    const pool = POOLS.find((p) => !p.channel && end.x >= p.x0 && end.x <= p.x1 && end.z >= p.z0 && end.z <= p.z1);
    const e2 = await noCatch(`${id}:exit`, end.x, (pool ? pool.surface : -0.2) - 0.1, end.z + 0.15, 0, 0, 0, 0.6);
    ok(e2 === null, `${id}: floating in the exit pool does not re-attach to the chute (caught ${e2 ?? 'none'})`);
  }
}
console.log(`  false-catch probes: ${falseRows.length}, caught from outside: ${falseRows.filter((r) => r.enter).length}`);

/* ================================================== 3. ordinary sling shots */
console.log('\n3. ordinary sling shots (real aim speed, direction, pouch origin and drag):');
const slingShots = [];
async function shoot(power, yaw, pitch = CONFIG.launch.pitchBase, maxT = 7) {
  fresh();
  const at = pouchOrigin(power, yaw, pitch);
  ragdoll.place(at, yaw);
  const dir = aimDirection(yaw, pitch);
  const speed = aimSpeed(power, launchScale('waterpark'));
  const damp = launchDrag('waterpark');
  for (const b of dynBodies()) {
    b.setLinearDamping(damp);
    b.setAngularDamping(CONFIG.ragdoll.angularDamping);
  }
  ragdoll.launch(dir, speed, 1.1 + power * 0.9);
  let entered = null, exit = null, maxFrac = 0, wet = null, wetAt = null, deckTouch = null;
  let t = 0;
  for (let i = 0; i < Math.round(maxT / DT); i += 1) {
    const st = stepAll(null);
    if (st.ride?.enter && !entered) entered = st.ride.enter.id;
    if (st.ride?.exit) exit = st.ride.exit.id;
    if (st.ride && level.rideState().chute) {
      const c = CHUTES.find((k) => k.id === level.rideState().chute);
      if (c) maxFrac = Math.max(maxFrac, level.rideState().i / (c.ride.pts.length - 1));
    }
    const wi = level.waterInfo();
    const cur = pelvis();
    if (!deckTouch && !wi.poolId && cur.y < 1.0) deckTouch = { x: +cur.x.toFixed(1), z: +cur.z.toFixed(1), t: +t.toFixed(2) };
    if (wi.poolId && !wet) { wet = { id: wi.poolId, x: +cur.x.toFixed(1), z: +cur.z.toFixed(1) }; wetAt = t; }
    t += DT;
    const v = ragdoll.pelvisLinvel();
    if (t > 1.8 && Math.hypot(v.x, v.y, v.z) < 0.35 && !level.rideState().chute) break;
    if (wetAt != null && t > wetAt + 1.1 && Math.hypot(v.x, v.z) < 0.45) break;
  }
  const p = pelvis();
  const control = level.rideState().chute === null;
  const row = {
    power, yaw, pitch, speed: +speed.toFixed(1), entered, exit, maxFrac: +maxFrac.toFixed(2),
    deckTouch, wet, x: +p.x.toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1), t: +t.toFixed(1), control,
  };
  slingShots.push(row);
  return row;
}
{
  const short = await shoot(0.18, 0, CONFIG.launch.pitchBase, 4);
  ok(short.entered === null && short.control && short.deckTouch
    && short.deckTouch.x > 4.5 && short.deckTouch.x < 8.5,
    `short launch lands on the deck target at (${short.deckTouch?.x ?? '-'}, ${short.deckTouch?.z ?? '-'}) after ${short.deckTouch?.t ?? '-'} s, no false catch, control returned`);
  const pool = await shoot(0.36, 0, CONFIG.launch.pitchBase, 5);
  ok(pool.entered === null && pool.wet?.id === 'main' && pool.control,
    `pool landing shot hits the main pool at ${fmt({ x: pool.x, y: pool.y, z: pool.z })}, no chute attached`);
  const far = await shoot(0.65, 0, CONFIG.launch.pitchBase, 7.5);
  ok(far.entered === null && far.control && far.x > 62,
    `far-exit shot crosses the river to x=${far.x} (wet ${far.wet?.id ?? '-'}), no false catch, control returned`);
  for (const yaw of [-0.3, 0.3]) {
    const side = await shoot(0.36, yaw, CONFIG.launch.pitchBase, 5);
    ok(side.entered === null && side.control, `sling shot at yaw ${yaw} acquires no chute and returns control`);
  }
  console.log('  ordinary sling shots: ' + slingShots.map((s) => `p${s.power}/y${s.yaw}: ${s.entered ?? 'no chute'}${s.wet ? ' wet ' + s.wet.id : ''} -> (${s.x},${s.z}) ${s.t}s`).join(' | '));
}

/* ============================================== 4. landing area / targets */
console.log('\n4. landing-area equipment, runway and next targets:');
{
  const byId = new Map(level.props.map((p) => [p.id, p]));
  const need = {
    raftMain1: 'raft', coolerLanding: 'cooler', rescueBoard: 'rescueBoard', rescueCan: 'rescueCan',
    tubeStack1: 'tube', tubeStack2: 'tube', tubeStack3: 'tube', towelCheckin: 'towel',
  };
  ok(!!byId.get('raftMain1') && byId.get('raftMain1').type === 'raft', 'main pool has a bright landing raft (raftMain1)');
  const raft = byId.get('raftMain1');
  const mp = poolBox('main');
  ok(raft && raft.home.pos.x > mp.x0 && raft.home.pos.x < mp.x1 && raft.home.pos.z > mp.z0 && raft.home.pos.z < mp.z1,
    `landing raft floats inside the main pool at (${raft?.home.pos.x.toFixed(1)}, ${raft?.home.pos.z.toFixed(1)})`);
  ok(byId.get('rescueBoard-checkin')?.type === 'rescueBoard' && byId.get('rescueCan-checkin')?.type === 'rescueCan',
    'lifeguard check-in has a rescue board and rescue can on the south shoulder');
  const board = byId.get('rescueBoard-checkin');
  const can = byId.get('rescueCan-checkin');
  ok(board && can && board.home.pos.z < -5 && can.home.pos.z < -5, 'rescue kit sits on the south shoulder (z < -5)');
  ok(byId.get('coolerLanding')?.type === 'cooler' && byId.get('coolerLanding').home.pos.z > 5,
    'cooler sits on the north shoulder (z > 5)');
  const tubes = [1, 2, 3].map((i) => byId.get(`tubeStack${i}`));
  ok(tubes.every((t) => t && t.type === 'tube' && t.home.pos.z > 5),
    'three stacked pool tubes sit on the north shoulder (z > 5)');
  const road = level.props.filter((p) => p.type === 'cone' || p.type === 'board');
  ok(road.length === 0, `no road cones or sandwich boards remain in Splash World (found ${road.length})`);
  const laneProps = level.props.filter((p) => {
    const q = p.home.pos;
    return q.x > CONFIG.launch.origin.x + 1 && q.x < 15.5 && Math.abs(q.z) < 2.2;
  });
  ok(laneProps.length === 0, `centre throw lane is clear of loose props (${laneProps.length} in the lane)`);
  const laneStatics = level.statics.filter((s) => {
    if (s.decor || s.pos.y + s.half.y < 0.35) return false;
    return s.pos.x > CONFIG.launch.origin.x + 7 && s.pos.x < 15.5 && Math.abs(s.pos.z) < 2.2;
  });
  ok(laneStatics.length === 0, `centre throw lane is clear of static furniture (${laneStatics.length} in the lane)`);
  const gate = level.statics.filter((s) => Math.abs(s.pos.x - 62.2) < 0.5 && Math.abs(s.pos.z - 3.8) < 3.2 && s.pos.y > 4);
  ok(gate.length > 0, 'far-exit gateway beam stands across the promenade at (62.2, 3.8)');
}

/* ======================================================= 5. reset and retry */
console.log('\n5. reset, retry and cleared state:');
const resetRows = [];
{
  fresh();
  // get a body genuinely riding kraken-main, then reset while it is on the slide
  const c = CHUTES.find((k) => k.id === 'kraken-main');
  const p0 = c.ride.pts[0];
  ragdoll.place({ x: p0.x + 0.5, y: p0.y + 1.2, z: p0.z }, 0);
  setVel(c.ride.tans[0].x * 6, -0.4, c.ride.tans[0].z * 6);
  let riding = null;
  for (let i = 0; i < 180; i += 1) {
    stepAll(null);
    const rs = level.rideState();
    if (rs.chute === 'kraken-main' && rs.i > 2) { riding = rs; break; }
  }
  ok(!!riding, `setup: body is mid-ride on kraken-main (index ${riding?.i ?? '-'})`);
  // also arm a water kick and let the wave machine run before resetting
  const main = poolBox('main');
  ragdoll.place({ x: 30, y: main.surface + 0.35, z: 0 }, 0);
  for (let i = 0; i < 140; i += 1) stepAll(null);
  level.swimKick(1, 0, 1.5);
  for (let i = 0; i < 4; i += 1) stepAll(null);
  const before = {
    chute: level.rideState().chute, kicked: level.waterInfo().kicked,
    pool: level.waterInfo().poolId, waves: level.waveInfo().seq, vent: level.ventState().phase,
  };
  ok(before.kicked === true && before.pool === 'main', `setup: water kick is active in the main pool before reset (kicked ${before.kicked}, pool ${before.pool})`);
  level.reset();
  const rs = level.rideState();
  const wi = level.waterInfo();
  const wv = level.waveInfo();
  const vs = level.ventState();
  ok(rs.chute === null && rs.i === 0 && rs.speed === 0, 'reset clears the active chute, index and speed');
  ok(wi.poolId === null && wi.inWater === 0 && wi.kicked === false, 'reset clears water ownership, clocks and the pending kick');
  ok(wv.seq === 0 && wv.count === 0, 'reset clears the wave machine sequence and crests');
  ok(vs.phase === 'idle' && vs.from === null && vs.to === null && vs.cool === 0 && vs.dir === 1,
    `reset clears vent phase, stale ownership, cooldown and direction (phase ${vs.phase}, from ${vs.from}, to ${vs.to}, cool ${vs.cool}, dir ${vs.dir})`);
  resetRows.push({ before, after: { rs, wi, wv, vent: { phase: vs.phase, cool: vs.cool, dir: vs.dir } } });
  // fresh run: the exact same mouth is available immediately, with no stale owner
  quiet();
  ragdoll.place({ x: p0.x + 0.5, y: p0.y + 1.2, z: p0.z }, 0);
  setVel(c.ride.tans[0].x * 6, -0.4, c.ride.tans[0].z * 6);
  let again = null;
  for (let i = 0; i < 60; i += 1) {
    stepAll(null);
    if (level.rideState().chute === 'kraken-main') { again = level.rideState(); break; }
  }
  ok(again?.chute === 'kraken-main', 'fresh run after reset re-acquires kraken-main immediately');
  // exit cooldown: finish a short chute, reset, and enter again with no stale lock
  fresh();
  const cc = CHUTES.find((k) => k.id === 'cove-mini-b');
  ragdoll.place({ x: cc.ride.pts[0].x, y: cc.ride.pts[0].y + 1.2, z: cc.ride.pts[0].z }, 0);
  setVel(cc.ride.tans[0].x * 6, -0.4, cc.ride.tans[0].z * 6);
  let exited = false;
  for (let i = 0; i < 240 && !exited; i += 1) {
    const st = stepAll(null);
    if (st.ride?.exit?.id === 'cove-mini-b') exited = true;
  }
  ok(exited, 'fresh run finishes cove-mini-b into the cove');
  level.reset();
  quiet();
  ragdoll.place({ x: cc.ride.pts[0].x, y: cc.ride.pts[0].y + 1.2, z: cc.ride.pts[0].z }, 0);
  setVel(cc.ride.tans[0].x * 6, -0.4, cc.ride.tans[0].z * 6);
  let retry = null;
  for (let i = 0; i < 60; i += 1) {
    stepAll(null);
    if (level.rideState().chute === 'cove-mini-b') { retry = level.rideState(); break; }
  }
  ok(retry?.chute === 'cove-mini-b', 'after an exit and reset, the chute accepts a new rider with no stale cooldown');
}

/* ====================================================== 6. bowl, vents, lanes */
console.log('\n6. toilet-bowl spiral, drop, paired air vents and race lanes:');
{
  // bowl spiral: enter at the rim with tangential speed, watch it orbit and drop
  fresh();
  const r0 = BOWL.rim - 0.7;
  ragdoll.place({ x: BOWL.x + r0, y: BOWL.top + 0.6, z: BOWL.z }, 0);
  setVel(0, 0, 5.0);
  let entered = false, laps = 0, dropped = false, maxY = -99, minR = 99;
  for (let i = 0; i < 1200 && !dropped; i += 1) {
    const st = stepAll(null);
    if (st.bowl?.enter) entered = true;
    if (st.bowl?.lap) laps += 1;
    if (st.bowl?.drop) dropped = true;
    const p = pelvis();
    maxY = Math.max(maxY, p.y);
    minR = Math.min(minR, Math.hypot(p.x - BOWL.x, p.z - BOWL.z));
  }
  ok(entered && laps >= 1 && dropped, `bowl: enters, makes ${laps} splash lap(s), spirals in to r=${minR.toFixed(1)} and drops`);
  // after the drop, land in the bowl pool and give control back
  let wet = null;
  for (let i = 0; i < 240 && !wet; i += 1) {
    stepAll(null);
    const wi = level.waterInfo();
    if (wi.poolId === 'bowl') wet = wi;
  }
  ok(!!wet && level.rideState().chute === null, 'bowl: drop lands in the bowl pool and returns control');
  // reset while the bowl orbit is active, then a fresh entry works
  fresh();
  ragdoll.place({ x: BOWL.x + r0, y: BOWL.top + 0.6, z: BOWL.z }, 0);
  setVel(0, 0, 5.0);
  let inBowl = false;
  for (let i = 0; i < 120 && !inBowl; i += 1) {
    const st = stepAll(null);
    if (st.bowl?.enter) inBowl = true;
  }
  ok(inBowl, 'setup: bowl orbit active');
  level.reset();
  quiet();
  ragdoll.place({ x: BOWL.x + r0, y: BOWL.top + 0.6, z: BOWL.z }, 0);
  setVel(0, 0, 5.0);
  let reenter = false;
  for (let i = 0; i < 120 && !reenter; i += 1) {
    const st = stepAll(null);
    if (st.bowl?.enter) reenter = true;
  }
  ok(reenter, 'reset during a bowl orbit clears ownership so a fresh bowl entry works immediately');

  // paired air vents: both directions, no teleport, reset clears state and cooldown
  async function ventRun(fromId, stop = null) {
    fresh();
    const m = ventMouth(fromId);
    ragdoll.place({ x: m.x + m.dirX * 2.0, y: 2.6, z: m.z + m.dirZ * 2.0 }, 0);
    let enter = null, launch = null, maxStep = 0, prev = { ...pelvis() }, t = 0;
    const launchAt = 0;
    let launchedAt = null;
    for (let i = 0; i < Math.round((stop ?? 14) / DT); i += 1) {
      const st = stepAll(null);
      if (st.vent?.enter) enter = st.vent.enter;
      if (st.vent?.launch && !launch) { launch = st.vent.launch; launchedAt = t; }
      if (stop) { t += DT; if (t >= stop) break; continue; }
      const p = pelvis();
      maxStep = Math.max(maxStep, Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z));
      prev = { x: p.x, y: p.y, z: p.z };
      t += DT;
      if (launch && launchedAt != null && t - launchedAt > 1.3) break;
    }
    const p = pelvis();
    ventTravel.push({ fromId, enter, launch, maxStep: +maxStep.toFixed(2), to: launch?.to ?? null, end: { x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1) }, t: +t.toFixed(1) });
    return { enter, launch, maxStep, p, t };
  }
  const w = await ventRun('west');
  ok(w.enter && w.launch && w.launch.to === 'east' && w.maxStep < 1.2,
    `air vent west -> east: enters, fires out the east mouth, max body step ${w.maxStep.toFixed(2)} m`);
  const e = await ventRun('east');
  ok(e.enter && e.launch && e.launch.to === 'west' && e.maxStep < 1.2,
    `air vent east -> west: enters, fires out the west mouth, max body step ${e.maxStep.toFixed(2)} m`);
  // reset mid-suck clears the trip and its cooldown, then a fresh trip still fires
  fresh();
  const mw = ventMouth('west');
  ragdoll.place({ x: mw.x + mw.dirX * 2.0, y: 2.6, z: mw.z + mw.dirZ * 2.0 }, 0);
  let active = false;
  for (let i = 0; i < 240 && !active; i += 1) {
    stepAll(null);
    if (level.ventState().phase !== 'idle') active = true;
  }
  ok(active, 'setup: air vent trip is active');
  level.reset();
  const vs = level.ventState();
  ok(vs.phase === 'idle' && vs.from === null && vs.to === null && vs.cool === 0 && vs.dir === 1,
    'reset during a vent trip clears phase, ownership, cooldown and direction');
  const w2 = await ventRun('west', 14);
  ok(w2.enter && w2.launch && w2.launch.to === 'east', 'after reset a fresh west -> east vent trip fires again');

  // race lanes: each lane catches only its own body and lands in the race runout
  const raceIds = ['race-1', 'race-2', 'race-3', 'race-4'];
  let raceGood = 0;
  for (const id of raceIds) {
    const c = CHUTES.find((k) => k.id === id);
    const rows = chuteRows.filter((r) => r.chute === id);
    const good = rows.length === 2 && rows.every((r) => r.entered?.id === id && r.exit?.id === id && r.wet?.id === 'race');
    if (good) raceGood += 1;
    else ok(false, `race lane ${id} did not keep its own rider on both sides (${rows.map((r) => r.entered?.id).join(',')})`);
  }
  ok(raceGood === 4, `race lanes: all 4 lanes keep their own rider on both sides and land in the race runout (${raceGood}/4)`);
  const dropIds = ['kraken-drop', 'cove-drop', 'plummet'];
  const dropGood = dropIds.every((id) => chuteRows.filter((r) => r.chute === id).every((r) => r.exit?.id === id && r.control && r.maxStep < 1.6));
  ok(dropGood, 'drop slides: all three drop paths exit, reach their pool and return control');
}

/* ============================================= 7. river, waves, neutral pools */
console.log('\n7. full lazy-river lap, wave direction, neutral pools, signs and swim controls:');
const riverLap = {};
{
  // Full river lap with a real floating ragdoll. Use 1/60 only for this long,
  // gentle drift (all precision checks above ran at the game's 1/120 step).
  fresh();
  world.timestep = 1 / 60;
  const rp = riverPath();
  const start = rp.pts[Math.floor(rp.pts.length * 0.02)];
  const bridgePts = RIVER.bridges.map((b) => {
    let best = rp.pts[0];
    let bd = Infinity;
    for (const q of rp.pts) {
      const d = Math.hypot(q.x - b.at[0], q.z - b.at[1]);
      if (d < bd) { bd = d; best = q; }
    }
    return { at: b.at, x: best.x, z: best.z, s: best.s / rp.length, crossed: false };
  });
  ragdoll.place({ x: start.x, y: RIVER.surface + 0.3, z: start.z }, 0);
  let progress = 0, prevFrac = start.s / rp.length, laps = 0, outside = 0, back = 0;
  let prevIdx = rp.pts.indexOf(start);
  let t = 0, stall = 0, maxStall = 0;
  let wetFrames = 0;
  const posAt = () => { const p = pelvis(); return { x: p.x, z: p.z }; };
  const near0 = () => {
    // nearest sample index, fast enough for a 360-point loop
    const p = posAt();
    let bi = 0, bd = Infinity;
    for (let i = 0; i < rp.pts.length; i += 1) {
      const q = rp.pts[i];
      const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  };
  for (let i = 0; i < Math.round(280 / (1 / 60)); i += 1) {
    stepAll(null);
    const dt = world.timestep;
    t += dt;
    const p = pelvis();
    const at = riverAt(p.x, p.z);
    if (!at.inside) outside += 1;
    if (level.waterInfo().poolId === 'river') wetFrames += 1;
    const idx = near0();
    let d = idx - prevIdx;
    if (d > rp.pts.length / 2) d -= rp.pts.length;
    if (d < -rp.pts.length / 2) d += rp.pts.length;
    if (d < 0) back += -d;
    progress += d;
    prevIdx = idx;
    stall = d === 0 ? stall + dt : 0;
    maxStall = Math.max(maxStall, stall);
    for (const b of bridgePts) {
      if (!b.crossed && Math.hypot(p.x - b.x, p.z - b.z) < 2.2) b.crossed = true;
    }
    if (progress >= rp.pts.length) { laps = 1; break; }
    if (t > 10 && progress <= 0) break;
  }
  world.timestep = DT;
  riverLap.laps = laps;
  riverLap.seconds = +t.toFixed(1);
  riverLap.progressSamples = +progress.toFixed(0);
  riverLap.totalSamples = rp.pts.length;
  riverLap.outsideFrames = outside;
  riverLap.backwardSamples = back;
  riverLap.maxStall = +maxStall.toFixed(2);
  riverLap.wetFraction = +(wetFrames / Math.max(1, Math.round(t / (1 / 60)))).toFixed(2);
  riverLap.bridges = bridgePts.map((b) => ({ at: b.at, crossed: b.crossed }));
  ok(laps === 1, `lazy river: a floating body completes a full lap in ${riverLap.seconds} s (${riverLap.progressSamples}/${riverLap.totalSamples} samples)`);
  ok(bridgePts.every((b) => b.crossed), `lazy river: lap passes under all ${bridgePts.length} footbridges (${bridgePts.filter((b) => b.crossed).length}/${bridgePts.length})`);
  ok(outside <= 2 && back < 12 && maxStall < 3.0,
    `lazy river: stays in the channel (${outside} outside frames), no reversal (${back} samples back) and no stall (${maxStall.toFixed(2)} s)`);
}

{
  // wave direction: crests run from the east machine to the west beach
  fresh();
  const wp = poolBox('wave');
  ragdoll.place({ x: wp.x0 + 18, y: wp.surface + 0.3, z: 0 }, 0);
  for (let i = 0; i < 60; i += 1) stepAll(null);
  const x0 = pelvis().x;
  let dx = 0, waves = null;
  for (let i = 0; i < Math.round(11 / DT); i += 1) {
    stepAll(null);
    const p = pelvis();
    dx = p.x - x0;
    waves = level.waveInfo();
    if (dx < -0.18) break;
  }
  ok(CONFIG && wp.x0 < wp.x1 && waves && waves.seq >= 1 && dx < -0.18,
    `wave pool: swells fire (${waves?.seq ?? 0} so far) and carry the body west toward the beach (dx ${dx.toFixed(2)} m)`);
}

{
  // neutral pools: no current, no involuntary drift
  const neutral = ['main', 'landing', 'junior'].map(poolBox);
  const neutralRows = [];
  for (const p of neutral) {
    fresh();
    const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
    ragdoll.place({ x: cx, y: p.surface + 0.3, z: cz }, 0);
    for (let i = 0; i < 180; i += 1) stepAll({ x: 0, z: 0 });
    const a = { ...pelvis() };
    for (let i = 0; i < Math.round(2 / DT); i += 1) stepAll({ x: 0, z: 0 });
    const b = pelvis();
    const drift = Math.hypot(b.x - a.x, b.z - a.z);
    const wet = level.inWater(b);
    neutralRows.push({ pool: p.id, drift: +drift.toFixed(3), wet: wet?.id ?? null });
    ok(!!wet && wet.id === p.id && drift < 0.4,
      `${p.id}: neutral pool holds a body with no current drift (${drift.toFixed(3)} m in 2 s)`);
  }
}

{
  // breakable signs: real park signs register and break, and reset restores them
  const breakers = createBreakables();
  const sign = level.props.find((p) => p.id === 'zoneSign-main') || level.props.find((p) => p.type === 'parkSign');
  const reg = breakers.register(sign);
  const ref = CONFIG.score.referenceSpeed;
  const hit = breakers.hit(sign, 9 / ref);
  ok(kindOf('parkSign') === 'sign' && kindOf('zoneSign') === 'sign' && reg === 'sign',
    'park and zone signs register as breakable signs');
  ok(hit && hit.broke, 'a solid hit breaks a Splash World sign');
  breakers.restore();
  level.reset();
  ok(!sign.broken, 'level reset restores the broken sign for the next run');
  const signCount = level.props.filter((p) => p.type === 'parkSign' || p.type === 'zoneSign').length;
  ok(signCount >= 15, `the park still carries its breakable sign set (${signCount} signs)`);
}

{
  // swim controls: free paddle, kick, release, and no involuntary climb
  fresh();
  const p = poolBox('main');
  const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
  ragdoll.place({ x: cx - 5, y: p.surface + 0.35, z: cz }, 0);
  for (let i = 0; i < 72; i += 1) stepAll({ x: 0, z: 0 });
  const a = { ...pelvis() };
  let climbed = false;
  for (let i = 0; i < Math.round(1.1 / DT); i += 1) {
    const st = stepAll({ x: 1, z: 0 });
    if (st.water?.climb) climbed = true;
  }
  const b = pelvis();
  ok(b.x - a.x > 0.55 && !climbed, `swim controls: held paddle moves ${(b.x - a.x).toFixed(2)} m with no involuntary climb`);
  const kick = level.swimKick(1, 0, 1.5);
  ok(!!kick && level.waterInfo().kicked, 'swim controls: the flick activates the water kick');
  const k0 = { ...pelvis() };
  for (let i = 0; i < Math.round(0.6 / DT); i += 1) stepAll(null);
  const k1 = pelvis();
  ok(k1.x - k0.x > 0.8, `swim controls: the flick carries the body ${(k1.x - k0.x).toFixed(2)} m`);
  level.reset();
  ok(level.waterInfo().kicked === false && level.waterInfo().poolId === null,
    'swim controls: reset clears a live kick and stale water ownership');
}

/* ============================================================== 8. source */
console.log('\n8. visual/technical guardrails in park.js:');
{
  const src = await fs.readFile(new URL('../src/park.js', import.meta.url), 'utf8');
  ok(/function shallowHintVisual/.test(src) && /function outletFoamVisual/.test(src) && /function floatMarkerVisuals/.test(src),
    'water polish helpers exist: shallow hints, outlet foam, floating markers');
  ok(/InstancedMesh/.test(src) && /outletFoamTex/.test(src), 'floating shadows/ripples are instanced and outlet foam scrolls');
  ok(!/WebGLRenderTarget|CubeCamera|PMREMGenerator|Reflector/.test(src),
    'no full-scene real-time reflection or render target is used in the park');
  ok(/function landingArea/.test(src) && /LIFEGUARD \/ CHECK-IN/.test(src) && /TOWELS/.test(src),
    'landing-area scenery includes the lifeguard check-in and towel cart');
  ok(/SHORT \/ TARGET/.test(src) && /raftMain1/.test(src) && /RIVER WALK · FOOD COURT/.test(src),
    'the short target, pool raft target and far-exit gateway are all present');
}

/* ================================================================ summary */
const dir = path.resolve('files/phase13');
await fs.mkdir(dir, { recursive: true });
await fs.writeFile(path.join(dir, 'metrics.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  chuteRuns: chuteRows.length,
  chutePass: chuteRows.filter((r) => r.entered?.id === r.chute && r.exit?.id === r.chute && r.maxFrac >= 0.78 && r.wet?.id === r.want && r.control).length,
  chutes: chuteRows,
  falseCatches: falseRows,
  slingShots,
  resetRows,
  riverLap,
  ventTravel,
}, null, 2));

console.log('\nsummary:');
console.log(`  chute off-centre runs: ${chuteRows.filter((r) => r.entered?.id === r.chute && r.exit?.id === r.chute && r.maxFrac >= 0.78 && r.wet?.id === r.want && r.control).length}/${chuteRows.length}`);
console.log(`  river lap: ${riverLap.laps ?? 0} in ${riverLap.seconds ?? '-'} s, bridges ${(riverLap.bridges ?? []).filter((b) => b.crossed).length}/${(riverLap.bridges ?? []).length}`);
if (failures) {
  console.log(`\nFAILED: ${failures} Phase 13 check(s)`);
  process.exit(1);
}
console.log('\nOK: Phase 13 slides, landing area, water checks and retry pass');
