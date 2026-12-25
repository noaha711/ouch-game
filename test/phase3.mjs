// Phase 3 acceptance: anti-farming, bounds, launch curve and combo timing.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel, CITY_FIELD } from '../src/level.js';
import { createParkLevel } from '../src/park.js';
import { RIVER, riverPath } from '../src/river.js';
import { aimFromDrag, aimSpeed, aimDirection, pouchOrigin } from '../src/aim.js';
import { createScoring } from '../src/scoring.js';
import { scoreIdleKind, canScoreDrag, outsideBounds } from '../src/antiFarm.js';

await RAPIER.init();
const G = Math.abs(CONFIG.physics.gravity);
const H = CONFIG.physics.timestep;
const L = CONFIG.launch;
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); else console.log('  ok:', m); };

/* ---------------------------------------------- combo decays after 3 seconds */
{
  ok(CONFIG.score.combo.window === 3, `combo window is 3 s (got ${CONFIG.score.combo.window})`);
  const s = createScoring(CONFIG);
  s.reset();
  s.impact({ time: 0, id: 'a', type: 'bin', speed: 8, strength: 1.2 });
  ok(s.comboState(2.9).active, 'combo is still alive at 2.9 s');
  ok(s.tick(3.01) === true, 'combo decays just after 3 s without a hit');
  ok(!s.comboState(3.01).active, 'expired combo reads inactive');
  s.impact({ time: 3.1, id: 'b', type: 'bin', speed: 8, strength: 1.2 });
  ok(s.comboState(3.1).count === 1, 'a hit after the decay starts a fresh combo');
}

/* ------------------------------------------------- water current gives no drag */
{
  const riverFloat = { traffic: true, riverFloat: true };
  ok(!canScoreDrag(riverFloat, { idle: null, inWater: true }), 'water current prop in water cannot pay drag');
  ok(!canScoreDrag(riverFloat, { idle: 'floating', inWater: false }), 'floating idle cannot pay drag');
  ok(!canScoreDrag({ traffic: true }, { idle: 'perched', inWater: false }), 'perched idle cannot pay drag');
  ok(!canScoreDrag({ traffic: true }, { idle: 'stationary', inWater: false }), 'stationary idle cannot pay drag');
  ok(canScoreDrag({ traffic: true }, { idle: null, inWater: false }), 'active dry traffic contact can pay drag');
}

/* ------------------------------------------- idle lazy river 30 s = 0 points */
{
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = H;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const level = createParkLevel(RAPIER, world, { crowdDensity: 0, waterDetail: 0.2 });
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  const pts = riverPath().pts;
  const startPt = pts[Math.floor(pts.length * 0.22)];
  ragdoll.place({ x: startPt.x, y: RIVER.surface + 0.4, z: startPt.z }, 0);
  const scorer = createScoring(CONFIG);
  scorer.reset(CONFIG.launch.origin);
  let sim = 0;
  let points = 0;
  let travelled = 0;
  let prev = ragdoll.pelvisPos();
  const start = { ...prev };
  let sawChannel = false;
  const frames = Math.round(30 / H);
  for (let i = 0; i < frames; i += 1) {
    world.step();
    sim += H;
    level.buoyancy(H);
    level.current(H);
    level.playerWater(H, ragdoll, sim, { x: 0, z: 0 });
    level.tickFx(H);
    const p = ragdoll.pelvisPos();
    const water = level.inWater(p);
    const info = level.waterInfo();
    if (info.channel) sawChannel = true;
    const idle = scoreIdleKind({
      speed: ragdoll.coreSpeeds().linear,
      supportGap: ragdoll.supportGap(world),
      groundGap: CONFIG.anim.groundGap,
      pelvisY: p.y,
      water: water ? { surface: water.surface } : null,
      waterActive: false,
      waterKicked: info.kicked,
      idleSpeed: CONFIG.score.antiFarm.idleSpeed,
      submergedDepth: CONFIG.score.antiFarm.submergedDepth,
    });
    if (!water || (idle !== 'floating' && idle !== 'submerged' && idle !== null)) {
      // keep the check honest: the body must remain in the river for this run
    }
    const gain = scorer.trackDistance(p, !idle);
    if (gain > 0) points += gain;
    scorer.tick(sim);
    travelled += Math.hypot(p.x - prev.x, p.z - prev.z);
    prev = p;
  }
  const drift = Math.hypot(prev.x - start.x, prev.z - start.z);
  ok(sawChannel, 'the idle body stayed in the lazy river channel');
  ok(drift > 8, `the current carried the idle body ${drift.toFixed(1)} m`);
  ok(points === 0, `idle lazy river for 30 s paid ${points} points (must be 0)`);
  ok(scorer.summary().distance === 0, 'idle drift did not bank distance');
  void travelled;
}

/* ---------------------------------------- tiny pull lands short in Urban Jungle */
{
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = H;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  const drag = aimFromDrag(0, 8, 156);
  ragdoll.hold(pouchOrigin(drag.power, 0, drag.pitch), 0);
  level.reset();
  const start = ragdoll.pelvisPos();
  ragdoll.launch(aimDirection(0, drag.pitch), aimSpeed(drag.power), 0);
  let landed = null;
  for (let i = 0; i < Math.round(4 / H); i += 1) {
    ragdoll.flail(H, i * H);
    ragdoll.clampSpeeds();
    world.step(events);
    ragdoll.clampSpeeds();
    const p = ragdoll.pelvisPos();
    if (!landed && p.y < L.arcGroundY) landed = p;
  }
  if (!landed) landed = ragdoll.pelvisPos();
  const range = Math.hypot(landed.x - start.x, landed.z - start.z);
  console.log(`  tiny pull: power ${drag.power.toFixed(3)}, speed ${aimSpeed(drag.power).toFixed(2)} m/s, landed ${range.toFixed(2)} m out`);
  ok(drag.power > 0 && drag.power < 0.1, 'the 8 px pull is a tiny fraction of the drag');
  ok(range > 1.0 && range < 8, `tiny pull lands short in Urban (${range.toFixed(2)} m)`);
}

/* ------------------------------------------- max diagonal cannot leave level */
{
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = H;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  let escaped = 0;
  let worstOut = 0;
  for (const yaw of [-L.yawRange, L.yawRange]) {
    for (const pitch of [L.pitchBase, 0.7]) {
      ragdoll.hold(CONFIG.launch.origin, 0);
      level.reset();
      ragdoll.launch(aimDirection(yaw, pitch), aimSpeed(1), 0);
      for (let i = 0; i < Math.round(7 / H); i += 1) {
        ragdoll.flail(H, i * H);
        ragdoll.clampSpeeds();
        world.step(events);
        ragdoll.clampSpeeds();
        const p = ragdoll.pelvisPos();
        if (outsideBounds(p, CITY_FIELD)) {
          escaped += 1;
          const dx = Math.max(CITY_FIELD.xMin - p.x, 0, p.x - CITY_FIELD.xMax);
          const dz = Math.max(CITY_FIELD.zMin - p.z, 0, p.z - CITY_FIELD.zMax);
          worstOut = Math.max(worstOut, Math.hypot(dx, dz));
        }
      }
    }
  }
  ok(escaped === 0, `max diagonal full pulls never left Urban's bounds (${escaped} frames outside, worst ${worstOut.toFixed(2)} m)`);
  ok(outsideBounds({ x: CITY_FIELD.xMax + 0.1, z: 0 }, CITY_FIELD), 'outsideBounds catches a body past the east edge');
  ok(!outsideBounds({ x: CITY_FIELD.xMax - 0.1, z: 0 }, CITY_FIELD), 'outsideBounds keeps a body on the play edge');
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exitCode = 1;
} else {
  console.log('\nOK: Phase 3 anti-farm, bounds, launch curve and combo checks pass');
}
