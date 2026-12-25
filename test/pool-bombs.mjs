// Every pool has to have a way out. The depth charges are ordinary explosives
// bobbing in the water: touch one and it throws the body clear. This checks one
// is actually in the water of every pool, armed, and not sitting in the middle
// where a landing body would smash into it blind.
import RAPIER from '@dimforge/rapier3d-compat';
import { createParkLevel, POOLS } from '../src/park.js';

await RAPIER.init();

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const world = new RAPIER.World({ x: 0, y: -8, z: 0 });
const level = createParkLevel(RAPIER, world);
const bombs = level.props.filter((p) => p.type === 'boom' && p.explosive && p.boomKind === 'mine');

ok(bombs.length >= POOLS.length, `${bombs.length} depth charges for ${POOLS.length} pools`);

for (const pool of POOLS) {
  const mine = bombs.filter((b) => {
    const t = b.body.translation();
    const at = level.inWater({ x: t.x, y: 0, z: t.z });
    return at && at.id === pool.id;
  });
  ok(mine.length >= 1, `${pool.name} has a depth charge in the water`);
  for (const bomb of mine) {
    ok(bomb.armed === true, `${pool.name}: the charge is armed and will fire`);
    const t = bomb.body.translation();
    // off the middle: a bomb under a landing body goes off before it can be used
    const cx = (pool.x0 + pool.x1) / 2;
    const cz = (pool.z0 + pool.z1) / 2;
    if (!pool.channel) {
      const off = Math.hypot(t.x - cx, t.z - cz);
      const reach = Math.min(pool.x1 - pool.x0, pool.z1 - pool.z0) * 0.15;
      ok(off > reach, `${pool.name}: the charge sits off the landing spot`);
    }
  }
}

// the two biggest basins get a second one, so a swimmer is never far from a way out
for (const id of ['wave', 'family']) {
  const pool = POOLS.find((p) => p.id === id);
  const inPool = bombs.filter((b) => {
    const t = b.body.translation();
    const at = level.inWater({ x: t.x, y: 0, z: t.z });
    return at && at.id === pool.id;
  });
  ok(inPool.length >= 2, `${pool.name} has a charge at each end`);
}

console.log(`pool bombs: ${bombs.length} charges across ${POOLS.length} pools`);

if (failures) {
  console.log(`FAILED: ${failures} pool bomb check(s)`);
  process.exit(1);
}
console.log('OK: every pool has a depth charge to get out with');
