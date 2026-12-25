// Collision and clipping sweep: drop the real ragdoll on the real colliders of
// every level and check it never ends up inside the geometry. A body that lands
// on a roof, a truck, a fountain wall or a ride must rest on top of it or bounce
// off. The pelvis is probed with insideSolid() — the same test the stuck
// detector uses — and with the support gap.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { createParkLevel } from '../src/park.js';
import { createThemeParkLevel } from '../src/themepark.js';

await RAPIER.init();
const g = Math.abs(CONFIG.physics.gravity);
const h = CONFIG.physics.timestep;
const only = process.argv[2] || 'all';
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };

function makeWorld(build) {
  const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const level = build(world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  world.step(); // update the query pipeline so point tests can see the colliders
  return { world, level, ragdoll };
}

/** Every fixed cuboid worth landing on, as { x, z, top, hx, hz, cx, cz }. */
function landables(world) {
  const out = [];
  world.forEachCollider((c) => {
    const body = c.parent();
    if (!body || !body.isFixed()) return;
    if (c.isSensor && c.isSensor()) return;
    const shape = c.shape;
    if (!shape || shape.type !== RAPIER.ShapeType.Cuboid) return;
    const he = shape.halfExtents;
    if (he.x > 24 || he.z > 24) return; // the ground slab and the walls
    if (he.x < 0.16 || he.z < 0.16) return; // poles and wires
    // only boxes that stand upright: a tilted slab has no single top to land
    // on. A box turned about the vertical axis is kept, with its yaw, so the
    // "over the box" test below uses the box's own footprint, not its AABB.
    const q = c.rotation();
    const upright = Math.abs(q.x) < 0.03 && Math.abs(q.z) < 0.03;
    if (!upright) return;
    const t = c.translation();
    const top = t.y + he.y;
    if (top < 0.35) return;
    out.push({ cx: t.x, cz: t.z, top, hx: he.x, hz: he.z, yaw: 2 * Math.atan2(q.y, q.w) });
  });
  return out;
}

/** Is the drop point free of fixed solids? (A pillar or pole on a platform
 *  makes the exact centre a bad landing spot, not a collision bug.) */
function spawnClear(world, x, y, z) {
  let clear = true;
  world.intersectionsWithPoint({ x, y, z }, (c) => {
    const b = c.parent();
    if (b && b.isFixed() && !(c.isSensor && c.isSensor())) clear = false;
    return true;
  });
  return clear;
}

function settle(env, x, z, top) {
  const { world, level, ragdoll } = env;
  ragdoll.hold({ x, y: top + 1.5, z }, 0);
  ragdoll.setDynamic();
  let insideCount = 0;
  const steps = Math.round(2.4 / h);
  for (let i = 0; i < steps; i += 1) {
    world.step();
    if (level.buoyancy) level.buoyancy(h);
    if (level.playerWater) level.playerWater(h, ragdoll, i * h, null);
    if (i % 12 === 0 && ragdoll.insideSolid(world)) insideCount += 1;
  }
  const p = ragdoll.pelvisPos();
  return { inside: ragdoll.insideSolid(world), insideCount, p, gap: ragdoll.supportGap(world) };
}

function sweep(name, build, max = 28) {
  console.log(`\n== ${name}`);
  const env = makeWorld(build);
  const spots = landables(env.world);
  console.log(`  ${spots.length} landable boxes`);
  // spread the drops over the whole list so every kind of object gets one
  const stride = Math.max(1, Math.floor(spots.length / max));
  let tested = 0;
  let skipped = 0;
  let insideEnd = 0;
  let sunk = 0;
  for (let i = 0; i < spots.length && tested < max; i += stride) {
    const s = spots[i];
    // drop on the first point of the footprint that is clear at spawn height
    // (centre first, then out toward the corners)
    let at = null;
    for (const [ox, oz] of [[0, 0], [0.55, 0], [0, 0.55], [-0.55, 0], [0, -0.55], [0.55, 0.55], [-0.55, 0.55], [0.55, -0.55], [-0.55, -0.55]]) {
      const x = s.cx + ox * s.hx, z = s.cz + oz * s.hz;
      if (spawnClear(env.world, x, s.top + 1.5, z)) { at = { x, z }; break; }
    }
    if (!at) { skipped += 1; continue; }
    tested += 1;
    const r = settle(env, at.x, at.z, s.top);
    // pelvis offset from the box centre, in the box's own (yawed) frame
    const wx = r.p.x - s.cx, wz = r.p.z - s.cz;
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    const dx = Math.abs(wx * c - wz * sn);
    const dz = Math.abs(wx * sn + wz * c);
    const over = dx < s.hx * 0.8 && dz < s.hz * 0.8;
    if (r.inside) {
      insideEnd += 1;
      fail(`${name}: pelvis inside a solid at (${s.cx.toFixed(1)}, ${s.top.toFixed(2)}, ${s.cz.toFixed(1)}) → pelvis y ${r.p.y.toFixed(2)}`);
    } else if (over && r.p.y < s.top - 0.3) {
      sunk += 1;
      fail(`${name}: sank into the box at (${s.cx.toFixed(1)}, ${s.top.toFixed(2)}, ${s.cz.toFixed(1)}) → pelvis y ${r.p.y.toFixed(2)}`);
    }
  }
  console.log(`  dropped on ${tested} boxes: ${insideEnd} inside, ${sunk} sunk${skipped ? ` (${skipped} had no clear spawn point)` : ''}`);
}

if (only === 'all' || only === 'street') sweep('street', (w) => createLevel(RAPIER, w));
if (only === 'all' || only === 'park') sweep('park', (w) => createParkLevel(RAPIER, w, { crowdDensity: 0, waterDetail: 0.35 }), 24);
if (only === 'all' || only === 'theme') sweep('theme', (w) => createThemeParkLevel(RAPIER, w), 24);

if (failures) {
  console.log(`\nFAILED: ${failures} clipping case(s)`);
  process.exit(1);
}
console.log('\nthe body rests on top of every box it lands on, never inside');
