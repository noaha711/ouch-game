// Grounded-state checks: a landed body must know it has a support under it,
// whether that support is the street, a shop roof or the hotel roof. This is the
// regression guard for the "still windmilling on a roof" bug.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, HOTEL } from '../src/level.js';
import { createRagdoll } from '../src/ragdoll.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); };

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const events = new RAPIER.EventQueue(true);

/** Drop the body on a spot and let it settle. */
function settleAt(pos, seconds = 2) {
  ragdoll.hold(pos, 0);
  ragdoll.setDynamic();
  for (let i = 0; i < Math.round(seconds / CONFIG.physics.timestep); i += 1) world.step(events);
  return ragdoll.supportGap(world);
}

const street = settleAt({ x: 0, y: 2.2, z: 0 });
console.log(`street support gap: ${street.toFixed(2)} m`);
ok(street <= CONFIG.anim.groundGap, 'a body on the street counts as grounded');

const roof = settleAt({ x: HOTEL.x, y: HOTEL.height + 1.8, z: -24.5 });
console.log(`hotel roof support gap: ${roof.toFixed(2)} m`);
ok(roof <= CONFIG.anim.groundGap, 'a body on the hotel roof counts as grounded');

ragdoll.hold({ x: 0, y: 18, z: 0 }, 0);
const air = ragdoll.supportGap(world);
console.log(`air support gap: ${Number.isFinite(air) ? air.toFixed(2) + ' m' : 'none'}`);
ok(air > CONFIG.anim.groundGap, 'a body in the air reads as airborne');

// The pool is a real shaft, not a puddle: a ray from above the roof reaches the
// basin floor about three metres down, and three bombs wait on that floor.
const poolRay = world.castRay(
  new RAPIER.Ray({ x: HOTEL.pool.x, y: HOTEL.height + 1, z: HOTEL.pool.z }, { x: 0, y: -1, z: 0 }),
  10,
  false
);
const depth = poolRay ? poolRay.timeOfImpact : 0;
console.log(`pool shaft depth: ${depth.toFixed(2)} m`);
ok(depth > 3.2, 'the pool shaft drops more than three metres');
const bombs = level.props.filter((p) => p.inPool && p.explosive && p.armed);
ok(bombs.length === 3, 'three armed explosives sit in the pool');
ok(bombs.every((b) => b.body.translation().y < HOTEL.pool.surface - 1.5),
  'the pool bombs are submerged near the basin floor');

if (failures === 0) console.log('OK: grounded on every surface, and the pool is deep with three bombs');
else { console.log(`\n${failures} failure(s)`); process.exitCode = 1; }
