// Urban Jungle water: the two basins a launch can actually reach.
//
// The sea under the block stays a backdrop (one ground slab holds every body at
// street level), so the reachable water is the hotel's roof pool and the plaza
// fountain. This harness drops the real ragdoll into both, in the real Rapier
// world the game builds, and checks three things:
//
//   1. the body gets below the surface and inside the basin (the geometry lines
//      up with the colliders, not just with the drawings)
//   2. the query calls it wet while it is in there, and dry on the street
//   3. the entry splash fires once, and again after leaving and coming back
//
// Run: node test/street-water.mjs

import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, HOTEL, FOUNTAIN } from '../src/level.js';
import { createRagdoll } from '../src/ragdoll.js';
import { STREET_WATER, inStreetWater, enterStreetWater } from '../src/city.js';

await RAPIER.init();

const STEP = CONFIG.physics.timestep;
const failures = [];
const ok = (pass, what) => {
  if (pass) console.log(`  ok   ${what}`);
  else {
    failures.push(what);
    console.log(`  FAIL ${what}`);
  }
};
const n = (v, d = 2) => Number(v).toFixed(d);

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = STEP;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
const level = createLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);

/** Drop the body straight down at a point and report where it ended up. */
function dropAt(x, y, z, seconds) {
  ragdoll.hold({ x, y, z }, 0);
  ragdoll.launch({ x: 0, y: -1, z: 0 }, 2, 0);
  let minY = Infinity;
  let wetFrames = 0;
  let basin = null;
  let entered = 0;
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    world.step();
    const p = ragdoll.pelvisPos();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) break;
    minY = Math.min(minY, p.y);
    const w = inStreetWater(p);
    if (w) {
      wetFrames += 1;
      basin = w.id;
    }
    if (enterStreetWater(p, 1000 + i * (STEP * 1000))) entered += 1;
  }
  return { minY, wetFrames, basin, entered, y: ragdoll.pelvisPos().y };
}

console.log('\n# Urban Jungle water');

ok(STREET_WATER.pool.surface === HOTEL.pool.surface, 'the pool query uses the pool surface the level draws');
ok(STREET_WATER.fountain.surface === FOUNTAIN.surface, 'the fountain query uses the fountain surface the level draws');
ok(inStreetWater({ x: 0, y: 0.4, z: 0 }) === null, 'the street is dry');
ok(inStreetWater({ x: HOTEL.pool.x, y: HOTEL.pool.surface + 3, z: HOTEL.pool.z }) === null,
  'the air above the pool is dry');

// --- the hotel roof pool ---------------------------------------------------
console.log('\n  hotel roof pool');
const pool = dropAt(HOTEL.pool.x, HOTEL.pool.surface + 1.6, HOTEL.pool.z, 4);
ok(pool.minY < HOTEL.pool.surface - 0.2,
  `the body gets under the surface (lowest pelvis ${n(pool.minY)} m, surface ${n(HOTEL.pool.surface)} m)`);
ok(pool.basin === 'pool', `the query calls it the pool (${pool.basin})`);
ok(pool.wetFrames > 30, `it is wet for a while, not one frame (${pool.wetFrames} frames)`);
ok(pool.entered === 1, `one splash on the way in (${pool.entered})`);
ok(pool.minY > HOTEL.pool.bottom - 0.6,
  `it stays above the tiled floor (${n(pool.minY)} m vs floor ${n(HOTEL.pool.bottom)} m)`);

// --- the plaza fountain ----------------------------------------------------
console.log('\n  plaza fountain');
// the centrepiece tiers cover the middle of the bowl, so the water a body can
// get into is the ring between them and the coping
const f = dropAt(FOUNTAIN.x + 2.45, FOUNTAIN.surface + 1.2, FOUNTAIN.z, 3);
ok(f.minY < FOUNTAIN.surface, `the body gets into the bowl (${n(f.minY)} m, surface ${n(FOUNTAIN.surface)} m)`);
ok(f.basin === 'fountain', `the query calls it the fountain (${f.basin})`);
ok(f.entered === 1, `one splash on the way in (${f.entered})`);

// --- the float: the same hold main.js runs, on the real ragdoll ------------
// main.js cannot be imported in Node (it owns the renderer and the page), so the
// six lines of holdStreetWater are repeated here. They are kept together in one
// place so a change on either side is obvious.
function floatHold(step) {
  const p = ragdoll.pelvisPos();
  const w = inStreetWater(p);
  if (!w || p.y >= w.surface - 0.04) return;
  // the same lift the park's own buoyancy uses: 18 m/s^2, well above gravity, so
  // the body settles with the waterline across its chest
  const depth = Math.min(1, (w.surface - p.y) / 0.55);
  const lift = 18 * depth * step;
  const drag = 1 - Math.min(0.45, 2.6 * step);
  for (const part of ragdoll.parts) {
    const body = part.body;
    if (!body || !body.mass) continue;
    const mass = body.mass();
    if (body.translation().y > w.surface + 0.05) continue;
    body.applyImpulse({ x: 0, y: mass * lift, z: 0 }, true);
    const v = body.linvel();
    body.setLinvel({ x: v.x * drag, y: v.y * drag, z: v.z * drag }, true);
  }
}

console.log('\n  floating in the roof pool');
ragdoll.hold({ x: HOTEL.pool.x, y: HOTEL.pool.surface + 1.6, z: HOTEL.pool.z }, 0);
ragdoll.launch({ x: 0, y: -1, z: 0 }, 2, 0);
let peak = -Infinity;
for (let i = 0; i < Math.round(6 / STEP); i++) {
  world.step();
  floatHold(STEP);
  const p = ragdoll.pelvisPos();
  if (!Number.isFinite(p.y)) break;
  peak = Math.max(peak, p.y);
}
const rest = ragdoll.pelvisPos();
ok(rest.y > HOTEL.pool.surface - 0.8,
  `the body ends up floating near the top, not on the floor (pelvis ${n(rest.y)} m, surface ${n(HOTEL.pool.surface)} m)`);
ok(rest.y < HOTEL.pool.surface + 2.2, `the lift does not fire it out of the pool (peak ${n(peak)} m)`);
ok(Number.isFinite(rest.x) && Number.isFinite(rest.y) && Number.isFinite(rest.z), 'the float stays finite');

// --- one splash per entry --------------------------------------------------
console.log('\n  splash bookkeeping');
const first = enterStreetWater({ x: HOTEL.pool.x, y: HOTEL.pool.surface - 0.5, z: HOTEL.pool.z }, 5000);
const again = enterStreetWater({ x: HOTEL.pool.x, y: HOTEL.pool.surface - 0.5, z: HOTEL.pool.z }, 5400);
const out = enterStreetWater({ x: 0, y: 0.4, z: 0 }, 6000);
const back = enterStreetWater({ x: HOTEL.pool.x, y: HOTEL.pool.surface - 0.5, z: HOTEL.pool.z }, 7000);
ok(first && first.id === 'pool', 'the first frame in is an entry');
ok(again === null, 'the next frame in is not a second splash');
ok(out === null, 'the street is not an entry');
ok(back && back.id === 'pool', 'leaving and coming back splashes again');

console.log('');
if (failures.length) {
  console.log(`street-water: ${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('street-water: all checks passed');
