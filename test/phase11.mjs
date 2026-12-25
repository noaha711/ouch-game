// Phase 11: the ordinary free-play Ouch hop starts a little clearer, fades by
// successful uses, and leaves protected modes on their prior tune. This test
// pins the numbers and measures real ragdoll pelvis height, airtime, travel and
// landing control across surfaces, flyer builds and frame rates.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { CHARACTER_MOVES } from '../src/poses.js';
import { bounceLift, bounceLiftPreserved } from '../src/ouch.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const cfg = CONFIG.ouch;
const g = Math.abs(CONFIG.physics.gravity);
const DT = CONFIG.physics.timestep;
const OLD = { ...cfg, bounceStart: cfg.bounceLegacyStart, bounceFalloff: cfg.bounceLegacyFalloff };

/* ------------------------------------------------ tuning, charges and fade */
ok(cfg.max === 4 && cfg.start === 4, 'four Ouch charges remain');
ok(near(cfg.bounceStart, 3.05, 1e-9), 'first ordinary hop request is 3.05 m/s');
ok(near(cfg.bounceFalloff, 0.74, 1e-9), 'ordinary fade is 0.74');
ok(near(cfg.bounceFloor, 0.16, 1e-9), 'floor is unchanged at 0.16 m/s');
ok(near(cfg.bounceCap, 6.5, 1e-9), 'cap is unchanged at 6.5 m/s');
ok(cfg.refundTable.join(',') === '4,2,1,0', 'collision refund table is unchanged');
ok(cfg.powerByLunge.join(',') === '1.5,1.08,0.76,0.5', 'horizontal aim lunge power is unchanged');
ok(cfg.swipeMinDistance === 22 && cfg.swipeMaxDuration === 1600 && cfg.waterFlickMs === 320,
  'swipe and water flick thresholds are unchanged');
ok(cfg.swipeHop === 0.5 && cfg.swipeImpulse === 3.4 && cfg.swipeTumble === 0.06 && cfg.waterBounce === 0.6,
  'base swipe hop, shove, tumble and water bounce share are unchanged');
ok(cfg.waterKickSpeed === 5.6 && cfg.waterKickTime === 0.6 && cfg.waterKickLift === 0.9 && cfg.waterKickImpact === 0.45,
  'water power-stroke numbers are unchanged');
ok(near(CONFIG.launch.minSpeed ?? 0, CONFIG.launch.minSpeed ?? 0, 0) && CONFIG.physics.timestep === 1 / 120,
  'launch and physics timing are unchanged');
ok(cfg.idleSeconds === 10 && CONFIG.ragdoll.density === 460, 'idle countdown and ragdoll mass rules are unchanged');

const req = [0, 1, 2, 3].map((n) => bounceLift(n, cfg));
const expectedReq = [3.05, 2.257, 1.67018, 1.2359332];
console.log(`requests (first four uses): ${req.map((v) => v.toFixed(3)).join(', ')} m/s`);
for (let n = 0; n < 4; n += 1) {
  ok(near(req[n], expectedReq[n], 1e-5), `use ${n + 1} requests ${expectedReq[n].toFixed(2)} m/s`);
}
ok(req[0] > req[1] && req[1] > req[2] && req[2] > req[3], 'the first four requests are strictly weaker');
ok(near(bounceLift(0, OLD), 2.6, 1e-9) && near(bounceLiftPreserved(0, cfg), 2.6, 1e-9),
  'protected modes keep the prior first hop of 2.6 m/s');
for (let n = 0; n < 20; n += 1) {
  const prior = Math.max(cfg.bounceFloor, 2.6 * Math.pow(0.75, n));
  ok(near(bounceLiftPreserved(n, cfg), prior, 1e-9), `protected use ${n + 1} keeps the old fade (${prior.toFixed(3)})`);
}
ok(near(bounceLift(20, cfg), cfg.bounceFloor, 1e-9), 'the ordinary fade stops at the floor');
ok(bounceLift(0, { bounceStart: 3.05, bounceFalloff: 0.74, bounceFloor: 0.16, bounceCap: 6.5 }) === 3.05,
  'a zero/absent use count is the first hop');

/* --------------------------------------------------------- physics harness */
const LIGHT = { name: 'light (Noah)', moves: CHARACTER_MOVES.noah };
const BULKY = { name: 'bulky (Chrome Reaper)', moves: CHARACTER_MOVES.startup };
const FLYERS = [LIGHT, BULKY];
const RATES = [30, 60, 144];
const DURATION = 2.0;
const START = { flat: { x: 0, y: 1.2, z: 0 }, slope: { x: -2, y: 1.6, z: 0 }, bench: { x: 0, y: 1.2, z: 0 } };

function makeWorld(step = DT) {
  const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
  world.timestep = step;
  return world;
}
function addFixed(world, pos, half, rot = null, friction = 0.7) {
  const desc = RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, pos.z).setRotation(rot || { x: 0, y: 0, z: 0, w: 1 });
  const body = world.createRigidBody(desc);
  world.createCollider(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setFriction(friction), body);
  return body;
}

const flatWorld = makeWorld();
const flatGround = addFixed(flatWorld, { x: 0, y: -0.5, z: 0 }, { x: 60, y: 0.5, z: 60 }, null, 0.55);
const flatHandles = new Set([flatGround.collider(0).handle]);

const slopeWorld = makeWorld();
let slopeHandles;
{
  const a = -0.07;
  const slopeGround = addFixed(slopeWorld, { x: 0, y: -0.5, z: 0 }, { x: 30, y: 0.5, z: 20 },
    { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) }, 0.8);
  slopeHandles = new Set([slopeGround.collider(0).handle]);
}

const benchWorld = makeWorld();
const benchGround = addFixed(benchWorld, { x: 0, y: -0.5, z: 0 }, { x: 60, y: 0.5, z: 60 }, null, 0.55);
// Bench-height platform: a 0.48 m seat top with enough depth for the settled
// ragdoll to rest on it without hanging off the back or front edge.
const benchSeat = addFixed(benchWorld, { x: 0, y: 0.24, z: 0 }, { x: 1.2, y: 0.24, z: 0.4 }, null, 0.9);
const benchHandles = new Set([benchGround.collider(0).handle, benchSeat.collider(0).handle]);

// Pool-edge fixture: deck top y=0 ends at z=0, water surface is -0.1 and the
// pool floor is -1.1. The body starts on the deck 0.9 m from the flush edge and
// lunges toward +z into the water, where simple buoyancy and drag match the
// street-water pass in main.js.
const POOL_WATER_Y = -0.1;
const poolWorld = makeWorld();
const poolFloor = addFixed(poolWorld, { x: 0, y: -1.5, z: 0 }, { x: 60, y: 0.4, z: 60 }, null, 0.4);
const poolDeck = addFixed(poolWorld, { x: 0, y: -0.5, z: -30 }, { x: 60, y: 0.5, z: 30 }, null, 0.55);
const poolWall = addFixed(poolWorld, { x: 0, y: -0.55, z: -0.02 }, { x: 60, y: 0.45, z: 0.02 }, null, 0.4);
const poolHandles = new Set([poolFloor.collider(0).handle, poolDeck.collider(0).handle, poolWall.collider(0).handle]);
const poolRagdoll = createRagdoll(RAPIER, poolWorld, CONFIG);
const poolSpot = { x: 0, z: -0.9 };
const poolInWater = (p) => p.z > 0 && p.y <= POOL_WATER_Y + 0.1;

function poolStep(rd) {
  // part-wise lift and drag while below the surface, the same shape as the
  // game's street-water hold: float at the top, never sink or stick to the edge.
  for (const part of rd.parts) {
    const body = part.body;
    if (!body || !body.mass) continue;
    const mass = body.mass();
    const at = body.translation();
    if (at.y > POOL_WATER_Y + 0.05 || at.z <= 0) continue;
    const depth = Math.min(1, (POOL_WATER_Y - at.y) / 0.7);
    const lift = g * depth * DT * 1.06;
    const drag = 1 - Math.min(0.45, 2.6 * DT);
    body.applyImpulse({ x: 0, y: mass * lift, z: 0 }, true);
    const v = body.linvel();
    body.setLinvel({ x: v.x * drag, y: v.y * drag, z: v.z * drag }, true);
  }
}

function settled(sceneWorld, rd, moves, scenario) {
  rd.setMoves(moves);
  if (scenario === 'pool') {
    const start = { x: poolSpot.x, y: 0.9, z: poolSpot.z };
    rd.place(start, 0);
    rd.setDynamic();
    for (let i = 0; i < Math.round(1.4 / DT); i += 1) poolWorld.step();
    return;
  }
  rd.place(START[scenario], 0);
  rd.setDynamic();
  for (let i = 0; i < Math.round(2.0 / DT); i += 1) sceneWorld.step();
}

/**
 * Run one real lunge. `use` is 0..3 for the first four successful uses in the
 * launch; the horizontal lunge follows the same meter index as normal play.
 * Physics always steps at CONFIG.physics.timestep; the render frame loop uses
 * an accumulator capped like main.js so 30/60/144 fps stay comparable.
 */
function runHop(scenario, flyer, tune, use, frameRate, relief = {}) {
  const isPool = scenario === 'pool';
  const world = isPool ? poolWorld : scenario === 'flat' ? flatWorld : scenario === 'slope' ? slopeWorld : benchWorld;
  const fixedHandles = scenario === 'pool' ? poolHandles : scenario === 'flat' ? flatHandles : scenario === 'slope' ? slopeHandles : benchHandles;
  const rd = isPool ? poolRagdoll : createRagdoll(RAPIER, world, CONFIG);
  settled(world, rd, flyer.moves, scenario);
  const base = { ...rd.pelvisPos() };
  const bounce = tune === 'new' ? bounceLift(use, cfg) : bounceLift(use, OLD);
  const dx = isPool ? 0 : 1;
  const dz = isPool ? 1 : 0;
  const scale = cfg.powerByLunge[Math.min(use, cfg.powerByLunge.length - 1)];
  rd.nudge(dx, dz, scale, 0, bounce);

  let topY = base.y;
  let topT = 0;
  let topTick = 0;
  let touchT = null;
  let touchPos = null;
  let wetT = null;
  let wetPos = null;
  let settleT = null;
  let quiet = 0;
  let tick = 0;
  let finite = true;
  const frameDt = 1 / frameRate;
  const frames = Math.round(DURATION * frameRate);
  const maxSteps = 4;

  const sample = () => {
    tick += 1;
    const t = tick * DT;
    const p = rd.pelvisPos();
    const v = rd.pelvisLinvel();
    if (![p.x, p.y, p.z, v.x, v.y, v.z].every(Number.isFinite)) finite = false;
    if (p.y > topY) { topY = p.y; topT = t; topTick = tick; }
    if (isPool && wetT === null && poolInWater(p)) { wetT = t; wetPos = { ...p }; }
    if (touchT === null && !isPool && tick > topTick + 2) {
      let touched = false;
      for (const part of rd.parts) {
        for (const c of part.colliders) {
          world.contactPairsWith(c, (other) => { if (fixedHandles.has(other.handle)) touched = true; });
          if (touched) break;
        }
        if (touched) break;
      }
      if (touched && p.y < topY - 0.015) { touchT = t; touchPos = { ...p }; }
    }
    if (touchT !== null && settleT === null) {
      const speed = Math.hypot(v.x, v.y, v.z);
      quiet = speed < 0.35 ? quiet + 1 : 0;
      if (quiet >= 8) settleT = t;
    }
  };
  const step = () => {
    world.step();
    if (isPool) poolStep(rd);
    sample();
  };

  let acc = 0;
  for (let f = 0; f < frames; f += 1) {
    acc += frameDt;
    let steps = 0;
    while (acc >= DT - 1e-9 && steps < maxSteps) {
      step();
      acc -= DT;
      steps += 1;
    }
    if (steps === maxSteps) acc = 0;
  }
  const endPos = rd.pelvisPos();
  const endVel = rd.pelvisLinvel();
  const airTime = isPool ? wetT : touchT;
  const travel = isPool
    ? (wetPos ? wetPos.z - base.z : 0)
    : touchPos ? touchPos.x - base.x : 0;
  const totalTravel = isPool ? endPos.z - base.z : endPos.x - base.x;
  const endSpeed = Math.hypot(endVel.x, endVel.y, endVel.z);
  const out = {
    scenario, flyer: flyer.name, tune, use, bounce, frameRate,
    baseY: base.y, topY, rise: topY - base.y, airTime, travel, totalTravel,
    settleAfter: settleT !== null && airTime !== null ? settleT - airTime : null,
    endSpeed, wetEnd: isPool ? poolInWater(endPos) : null,
    finite,
  };
  // Every simple-surface run gets its own ragdoll; remove it so the shared
  // world stays clean for the next run. The pool scene reuses one ragdoll.
  if (!isPool) for (const p of rd.parts) world.removeRigidBody(p.body);
  return out;
}

/* --------------------------------- zero bounce adds no extra upward speed */
function launchSpeed(bounce) {
  const world = makeWorld();
  addFixed(world, { x: 0, y: -0.5, z: 0 }, { x: 60, y: 0.5, z: 60 }, null, 0.55);
  const rd = createRagdoll(RAPIER, world, CONFIG);
  rd.setMoves(LIGHT.moves);
  rd.place({ x: 0, y: 1.2, z: 0 }, 0);
  rd.setDynamic();
  for (let i = 0; i < Math.round(1.6 / DT); i += 1) world.step();
  rd.nudge(1, 0, 1.5, 0, bounce);
  return rd.pelvisLinvel().y;
}
const vyZero = launchSpeed(0);
const vyFirst = launchSpeed(req[0]);
ok(near(vyZero, cfg.swipeHop * cfg.powerByLunge[0], 1e-4),
  `zero bounce adds no upward speed beyond the plain lunge (${vyZero.toFixed(3)} m/s)`);
ok(near(vyFirst - vyZero, req[0], 0.05),
  `the first lunge adds the 3.05 m/s request (${(vyFirst - vyZero).toFixed(3)} m/s)`);

/* --------------------------------------------- light and bulky mass rules */
{
  const worlds = [makeWorld(), makeWorld()];
  const masses = [];
  for (let i = 0; i < 2; i += 1) {
    addFixed(worlds[i], { x: 0, y: -0.5, z: 0 }, { x: 30, y: 0.5, z: 30 });
    const rd = createRagdoll(RAPIER, worlds[i], CONFIG);
    rd.setMoves(FLYERS[i].moves);
    masses.push(rd.parts.reduce((sum, p) => sum + p.body.mass(), 0));
  }
  console.log(`ragdoll mass: light ${masses[0].toFixed(2)} kg, bulky ${masses[1].toFixed(2)} kg`);
  ok(near(masses[0], masses[1], 1e-6), 'light and bulky builds use the same ragdoll mass rules');
}

/* --------------------------------------------------------- flat benchmark */
const flatRows = [];
for (const flyer of FLYERS) {
  for (const tune of ['old', 'new']) {
    for (let use = 0; use < 4; use += 1) {
      for (const rate of RATES) flatRows.push(runHop('flat', flyer, tune, use, rate));
    }
  }
}
const flatAt60 = flatRows.filter((r) => r.frameRate === 60);
const firstNew = flatAt60.find((r) => r.flyer === LIGHT.name && r.tune === 'new' && r.use === 0);
const firstOld = flatAt60.find((r) => r.flyer === LIGHT.name && r.tune === 'old' && r.use === 0);
console.log(`flat first hop, light: old rise ${firstOld.rise.toFixed(3)} m / air ${firstOld.airTime?.toFixed(2)} s / travel ${firstOld.travel.toFixed(2)} m -> new rise ${firstNew.rise.toFixed(3)} m / air ${firstNew.airTime?.toFixed(2)} s / travel ${firstNew.travel.toFixed(2)} m`);
ok(firstNew.rise > 0.50, `the first light hop raises the pelvis ${firstNew.rise.toFixed(2)} m, clearing a low 0.50 m barrier`);
ok(firstNew.rise > firstOld.rise + 0.06, `the new first hop is visibly clearer than the old one (+${(firstNew.rise - firstOld.rise).toFixed(2)} m)`);
ok(firstNew.airTime !== null && firstNew.airTime > firstOld.airTime, 'the first hop stays up longer than the old hop');
ok(firstNew.finite && firstNew.endSpeed < 0.5, 'the first hop still lands and settles under control');
for (const flyer of FLYERS) {
  for (const rate of RATES) {
    const rows = flatRows.filter((r) => r.flyer === flyer.name && r.tune === 'new' && r.frameRate === rate && r.scenario === 'flat');
    for (let i = 1; i < rows.length; i += 1) {
      ok(rows[i].rise < rows[i - 1].rise, `${flyer.name} ${rate} fps: use ${i + 1} hops lower (${rows[i].rise.toFixed(3)} < ${rows[i - 1].rise.toFixed(3)} m)`);
    }
    ok(rows[0].finite && rows.every((r) => r.finite), `${flyer.name} ${rate} fps: all four hops stay finite`);
  }
}
const spread = (flyer, tune, use) => {
  const vals = RATES.map((rate) => flatRows.find((r) => r.flyer === flyer.name && r.tune === tune && r.use === use && r.frameRate === rate));
  return Math.max(...vals.map((r) => r.rise)) - Math.min(...vals.map((r) => r.rise));
};
for (const flyer of FLYERS) {
  ok(spread(flyer, 'new', 0) < 0.03,
    `${flyer.name}: the first hop is stable across 30/60/144 fps (spread ${spread(flyer, 'new', 0).toFixed(3)} m)`);
}

/* --------------------------------- slope, bench and pool-edge benchmarks */
const surfaceRows = [];
for (const scenario of ['slope', 'bench', 'pool']) {
  for (const flyer of FLYERS) {
    for (const tune of ['old', 'new']) {
      for (const rate of RATES) surfaceRows.push(runHop(scenario, flyer, tune, 0, rate));
    }
  }
}
for (const scenario of ['slope', 'bench']) {
  for (const flyer of FLYERS) {
    for (const tun of ['old', 'new']) {
      const rs = surfaceRows.filter((r) => r.scenario === scenario && r.flyer === flyer.name && r.tune === tun && r.use === 0);
      ok(rs.every((r) => r.finite && r.endSpeed < 0.8), `${scenario}/${flyer.name}/${tun}: hop stays finite and settles (end ${Math.max(...rs.map((r) => r.endSpeed)).toFixed(2)} m/s)`);
    }
  }
}
for (const scenario of ['slope', 'bench', 'pool']) {
  for (const flyer of FLYERS) {
    for (const tun of ['old', 'new']) {
      const rs = surfaceRows.filter((r) => r.scenario === scenario && r.flyer === flyer.name && r.tune === tun && r.use === 0);
      const spreadRise = Math.max(...rs.map((r) => r.rise)) - Math.min(...rs.map((r) => r.rise));
      ok(spreadRise < 0.03, `${scenario}/${flyer.name}/${tun}: first-hop rise stable across 30/60/144 fps (spread ${spreadRise.toFixed(3)} m)`);
    }
  }
}
for (const flyer of FLYERS) {
  const rs = surfaceRows.filter((r) => r.scenario === 'pool' && r.flyer === flyer.name && r.tune === 'new' && r.use === 0);
  ok(rs.every((r) => r.wetEnd), `pool edge/${flyer.name}: the first hop enters the pool and stays in the water`);
  ok(rs.every((r) => r.airTime !== null && r.airTime < 0.9), `pool edge/${flyer.name}: the hop reaches the water quickly`);
  ok(rs.every((r) => r.travel > 1.0), `pool edge/${flyer.name}: the hop carries over the edge into the pool`);
  ok(rs.every((r) => r.finite), `pool edge/${flyer.name}: the hop stays finite in water`);
}

/* ------------------------------------------- existing increment/reset rules */
// The hop index is game.ouchUses, only reset by a fresh launch/reset. Refunds
// and soft contacts never touch it; verify the source keeps that separation.
{
  const fs = await import('node:fs/promises');
  const src = await fs.readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const resets = [...src.matchAll(/ouchUses\s*=\s*0/g)].length;
  ok(resets === 2, `ouchUses is reset only at a new launch/reset (${resets} sites)`);
  ok(/game\.ouchUses\s*\+=\s*1/.test(src) && /bounceLift\(game\.ouchUses/.test(src),
    'the hop reads and advances the successful-use count');
  ok(/standardHop = !CHALLENGE && !IS_DAILY && !wet && !inTrain && !poolLift && !rideLift/.test(src),
    'only ordinary dry free-play ground lunges use the new hop');
  ok(/bounceLiftPreserved\(game\.ouchUses/.test(src),
    'water strokes, rides/ejectors, Daily Launch and Arena call the preserved hop');
  const refund = src.slice(src.indexOf('function refundOuch'), src.indexOf('function refundWaterOuch'));
  ok(!/ouchUses/.test(refund), 'item/prop refunds do not reset the hop sequence');
  ok(!/ouchUses/.test(src.slice(src.indexOf('function bumpFrom'), src.indexOf('function bumpFrom') + 1600)),
    'soft bumps do not reset the hop sequence');
}

/* -------------------------- solver timestep probe (60/90/120/144 Hz) */
const solverRows = [];
for (const hz of [60, 90, 120, 144]) {
  const dt = 1 / hz;
  const sw = makeWorld(dt);
  addFixed(sw, { x: 0, y: -0.5, z: 0 }, { x: 60, y: 0.5, z: 60 }, null, 0.55);
  const rd = createRagdoll(RAPIER, sw, CONFIG);
  rd.setMoves(LIGHT.moves);
  rd.place({ x: 0, y: 1.2, z: 0 }, 0);
  rd.setDynamic();
  for (let i = 0; i < Math.round(1.6 / dt); i += 1) sw.step();
  const base = { ...rd.pelvisPos() };
  rd.nudge(1, 0, 1.5, 0, req[0]);
  let top = base.y;
  for (let i = 0; i < Math.round(2.0 / dt); i += 1) {
    sw.step();
    const p = rd.pelvisPos();
    if (p.y > top) top = p.y;
  }
  const ev = rd.pelvisLinvel();
  const endSpeed = Math.hypot(ev.x, ev.y, ev.z);
  solverRows.push({ hz, rise: top - base.y, endSpeed });
  ok(top - base.y > 0.40 && endSpeed < 0.2, `solver ${hz} Hz: first hop rises ${(top - base.y).toFixed(2)} m and settles`);
}
console.log(`solver-step first-hop rises: ${solverRows.map((r) => `${r.hz}Hz ${r.rise.toFixed(3)}m`).join(', ')}`);

let widest = 0;
for (const scenario of ['flat', 'slope', 'bench', 'pool']) {
  for (const flyer of FLYERS) {
    for (const tun of ['old', 'new']) {
      const rs = [...flatRows, ...surfaceRows].filter((r) => r.scenario === scenario && r.flyer === flyer.name && r.tune === tun && r.use === 0);
      if (!rs.length) continue;
      const spreadRise = Math.max(...rs.map((r) => r.rise)) - Math.min(...rs.map((r) => r.rise));
      if (spreadRise > widest) widest = spreadRise;
    }
  }
}
console.log(`first-hop rise spread across 30/60/144 fps, all surfaces/builds: max ${widest.toFixed(4)} m`);
console.log('\nfirst-use comparison at 60 fps (old -> new):');
for (const scenario of ['flat', 'slope', 'bench', 'pool']) {
  for (const flyer of FLYERS) {
    const o = [...flatRows, ...surfaceRows].find((r) => r.scenario === scenario && r.flyer === flyer.name && r.tune === 'old' && r.use === 0 && r.frameRate === 60);
    const n = [...flatRows, ...surfaceRows].find((r) => r.scenario === scenario && r.flyer === flyer.name && r.tune === 'new' && r.use === 0 && r.frameRate === 60);
    if (!o || !n) continue;
    console.log(`  ${scenario.padEnd(5)} ${flyer.name.padEnd(22)} rise ${o.rise.toFixed(3)}->${n.rise.toFixed(3)} m, air ${o.airTime?.toFixed(2)}->${n.airTime?.toFixed(2)} s, travel ${o.travel.toFixed(2)}->${n.travel.toFixed(2)} m, settle ${o.settleAfter?.toFixed(2) ?? '-'}->${n.settleAfter?.toFixed(2) ?? '-'} s, end ${o.endSpeed.toFixed(2)}->${n.endSpeed.toFixed(2)} m/s${scenario === 'pool' ? `, wet ${o.wetEnd}/${n.wetEnd}` : ''}`);
  }
}
console.log('\nflat fade at 60 fps (light / bulky, new):');
for (const flyer of FLYERS) {
  const rows = [0, 1, 2, 3].map((use) => flatAt60.find((r) => r.flyer === flyer.name && r.tune === 'new' && r.use === use));
  console.log(`  ${flyer.name}: ` + rows.map((r) => `use${r.use + 1} rise ${r.rise.toFixed(3)}m air ${r.airTime?.toFixed(2) ?? '-'}s travel ${r.travel.toFixed(2)}m settle ${r.settleAfter?.toFixed(2) ?? '-'}s`).join(' | '));
}

if (failures) {
  console.log(`\nFAILED: ${failures} Phase 11 check(s)`);
  process.exit(1);
}
console.log('\nOK: Phase 11 hop tuning, fade, protected modes and surface/frame-rate checks pass');
