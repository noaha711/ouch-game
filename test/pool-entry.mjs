// Pools are open water, not walled tanks. A body arriving from the deck has to
// fall in from any side, and the basin still has to hold the water: no ledge to
// drape over at the edge, no hole around the rim, and no swimming out through a
// wall. This walks every basin in the park.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel, POOLS, COVE } from '../src/park.js';

await RAPIER.init();
const g = Math.abs(CONFIG.physics.gravity);
const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createParkLevel(RAPIER, world, { crowdDensity: 0, waterDetail: 0.35 });
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const dt = CONFIG.physics.timestep;

let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log('  ok:', msg);
  else { failures += 1; console.log('  FAIL:', msg); }
};

let sim = 0;
const step = (seconds, steer = { x: 0, z: 0 }) => {
  for (let i = 0; i < Math.round(seconds / dt); i += 1) {
    world.step();
    sim += dt;
    level.playerWater(dt, ragdoll, sim, steer);
    level.buoyancy(dt);
  }
};
const shove = (dx, dz, speed) => {
  for (const part of ragdoll.parts) {
    const b = part.body || part;
    if (!b.isDynamic || !b.isDynamic()) continue;
    b.setLinvel({ x: dx * speed, y: 0, z: dz * speed }, true);
  }
};

const pools = POOLS.filter((p) => !p.channel);

// --- the rim is flush ---------------------------------------------------------
// The coping stone may stand a centimetre or two proud of the paving; a knee-high
// lip is a ledge, and a ledge is what stopped a body at the edge. Check the wall
// and coping of all four edges directly: this is the geometry that used to top
// out at p.coping (22-34 cm above the deck).
console.log('the wall and coping sit at deck level:');
const boxAt = (color, x, z) => level.statics.find((s) => s.color === color
  && Math.abs(s.pos.x - x) < 0.02 && Math.abs(s.pos.z - z) < 0.02);
let tallestRim = 0;
const rimMisses = [];
for (const p of pools) {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  const edges = [
    ['south', cx, p.z0 - 0.12, cx, p.z0 - 0.45],
    ['north', cx, p.z1 + 0.12, cx, p.z1 + 0.45],
    ['west', p.x0 - 0.12, cz, p.x0 - 0.45, cz],
    ['east', p.x1 + 0.12, cz, p.x1 + 0.45, cz],
  ];
  for (const [name, wx, wz, cxp, czp] of edges) {
    const wall = boxAt(0x5fbcd0, wx, wz);
    const coping = boxAt(0xf7f3ea, cxp, czp);
    if (!wall || !coping) { rimMisses.push(`${p.id} ${name} (missing)`); continue; }
    const wallTop = wall.pos.y + wall.half.y;
    const copingTop = coping.pos.y + coping.half.y;
    tallestRim = Math.max(tallestRim, wallTop, copingTop);
    // and the wall still has to reach below the waterline to hold the pool
    const wallBottom = wall.pos.y - wall.half.y;
    if (wallBottom > p.floor + 0.05) rimMisses.push(`${p.id} ${name} (wall does not reach the floor)`);
  }
}
ok(rimMisses.length === 0, `every basin has a wall and coping${rimMisses.length ? ` (${rimMisses.join(', ')})` : ''}`);
ok(tallestRim <= 0.06, `nothing at a pool edge stands proud of the deck (tallest ${(tallestRim * 100).toFixed(0)} cm)`);

// --- the deck reaches the water ----------------------------------------------
// Dropping onto the strip just outside the coping used to find a hole in the
// paving where the basin had been cut wider than the wall.
console.log('\nthe deck outside each coping is solid:');
for (const p of pools) {
  const cx = (p.x0 + p.x1) / 2;
  ragdoll.place({ x: cx, y: 1.1, z: p.z0 - 0.35 }, 0);
  step(1.2);
  const y = ragdoll.pelvisPos().y;
  ok(y > -0.5, `${p.id}: a body dropped on the rim outside the water rests at ${y.toFixed(2)} m`);
}

// --- every side leads into the water -----------------------------------------
// A couple of places have a real structure on one side - the wave machine, the
// slide chutes ending at the main pool, the kiddie cove's fence and the fixed
// prop at its gate - so those sides are walked at a clear spot instead.
// two sides have no opening at all by design: the wave machine is the east wall
// of the wave pool, and the kiddie cove is fenced with its gate on the north
const noOpening = new Set(['wave:east', 'cove:west']);
const spotFor = (p, side) => {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  if (p.id === 'cove' && side === 'north') return [COVE.gate.x, p.z1 + 0.8, 0, -1];
  if (p.id === 'junior' && side === 'north') return [cx + 3, p.z1 + 0.8, 0, -1];
  if (p.id === 'main' && side === 'north') return [cx + 5, p.z1 + 0.8, 0, -1];
  if (p.id === 'main' && side === 'west') return [p.x0 - 0.8, cz + 4, 1, 0];
  if (p.id === 'wave' && side === 'east') return [cx, p.z1 + 0.8, 0, -1];
  return side === 'south' ? [cx, p.z0 - 0.8, 0, 1]
    : side === 'north' ? [cx, p.z1 + 0.8, 0, -1]
      : side === 'west' ? [p.x0 - 0.8, cz, 1, 0]
        : [p.x1 + 0.8, cz, -1, 0];
};

console.log('\nentering from the deck, one side at a time:');
let entered = 0;
let approaches = 0;
for (const p of pools) {
  for (const side of ['south', 'north', 'west', 'east']) {
    if (noOpening.has(`${p.id}:${side}`)) continue;
    const [x, z, dx, dz] = spotFor(p, side);
    ragdoll.place({ x, y: 0.9, z }, 0);
    step(0.25);
    shove(dx, dz, 8);
    step(2.0);
    const pos = ragdoll.pelvisPos();
    const wet = level.inWater(pos);
    approaches += 1;
    if (wet) entered += 1;
    else console.log(`     ${p.id} ${side}: stopped at (${pos.x.toFixed(1)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(1)})`);
  }
}
ok(entered === approaches, `${entered}/${approaches} approaches from the deck end in the water`);

// the kiddie cove's gate is a way in, not a wall
{
  const p = pools.find((q) => q.id === 'cove');
  ragdoll.place({ x: COVE.gate.x, y: 0.9, z: p.z1 + 0.8 }, 0);
  step(0.25);
  shove(0, -1, 5.5);
  step(2.2);
  ok(!!level.inWater(ragdoll.pelvisPos()), 'the kiddie cove gate opens into the water');
}

// --- the water stays in ---------------------------------------------------
// Swimming hard at a wall must not take a body through it; climbing out over the
// top is the water's own haul-out and is not a leak.
console.log('\nthe walls still hold the water:');
for (const p of pools) {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  const sides = [
    ['south', cx, (p.z0 + cz) / 2, 0, -1],
    ['north', cx, (p.z1 + cz) / 2, 0, 1],
    ['west', (p.x0 + cx) / 2, cz, -1, 0],
    ['east', (p.x1 + cx) / 2, cz, 1, 0],
  ];
  let leaked = null;
  for (const [name, x, z, dx, dz] of sides) {
    ragdoll.place({ x, y: p.surface + 0.3, z }, 0);
    step(0.5);
    shove(dx, dz, 6);
    for (let i = 0; i < Math.round(1.6 / dt); i += 1) {
      world.step();
      sim += dt;
      level.playerWater(dt, ragdoll, sim, { x: dx * 0.6, z: dz * 0.6 });
      level.buoyancy(dt);
      const q = ragdoll.pelvisPos();
      const outside = q.x < p.x0 - 0.35 || q.x > p.x1 + 0.35 || q.z < p.z0 - 0.35 || q.z > p.z1 + 0.35;
      if (outside && q.y < 0.05) leaked = `${name} at y ${q.y.toFixed(2)}`;
    }
  }
  ok(!leaked, `${p.id}: nothing passes through the basin wall${leaked ? ` (${leaked})` : ''}`);
}

// --- and the water still floats you --------------------------------------
console.log('\nbuoyancy is untouched:');
for (const p of pools.slice(0, 5)) {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  ragdoll.place({ x: cx, y: p.surface + 2.2, z: cz }, 0);
  step(2.4);
  const y = ragdoll.pelvisPos().y;
  ok(y > p.surface - 0.9 && y < p.surface + 0.9, `${p.id}: the body floats at the surface (${(y - p.surface).toFixed(2)} m from it)`);
}

if (failures) {
  console.log(`\nFAILED: ${failures} check(s)`);
  process.exit(1);
}
console.log('\npool entry is open from the deck, and the basins still hold');
