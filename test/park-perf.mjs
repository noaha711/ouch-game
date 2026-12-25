// The park has to fit in a phone. These checks keep the mobile profile honest:
// the crowd shrinks by a configurable share, the cast is the same every visit,
// the queues and guards survive the cut, and the numbers that decide what to
// draw stay in a sane relationship to each other.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createParkLevel } from '../src/park.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.log('  FAIL:', msg);
};
const ok = (cond, msg) => { if (!cond) fail(msg); else console.log('  ok:', msg); };

const build = (opts) => {
  const world = new RAPIER.World({ x: 0, y: -Math.abs(CONFIG.physics.gravity), z: 0 });
  return { world, level: createParkLevel(RAPIER, world, opts) };
};

const npcsOf = (level) => level.props.filter((p) => p.npc);
const guardsOf = (level) => npcsOf(level).filter((p) => String(p.look || '').toLowerCase().includes('lifeguard'));

// 1. the device profile is a real dial, and it only touches the background cast
const full = build({ crowdDensity: 1, waterDetail: 1 });
const phone = build({ crowdDensity: CONFIG.performance.crowdDensityLow, waterDetail: CONFIG.performance.waterDetailLow });
const fullN = npcsOf(full.level).length;
const phoneN = npcsOf(phone.level).length;
console.log(`  crowd: ${fullN} visitors on a desktop, ${phoneN} on a phone`);
ok(phoneN < fullN, 'the phone profile carries a smaller crowd');
ok(phoneN > fullN * 0.45, 'the park still feels populated on a phone');
ok(guardsOf(phone.level).length === guardsOf(full.level).length, 'the guards on duty are never thinned out');
ok(phone.level.props.filter((p) => p.activity === 'wait' && p.sit !== true).length > 0, 'the queues are still there');

// 2. the same people turn up every time: the pick is a hash, not a shuffle
const again = build({ crowdDensity: CONFIG.performance.crowdDensityLow, waterDetail: 1 });
const ids = (level) => npcsOf(level).map((p) => p.id).join(',');
ok(ids(again.level) === ids(phone.level), 'the phone crowd is the same on every load');

// 3. a silly density is clamped instead of emptying (or overflowing) the park
const tiny = build({ crowdDensity: 0.01, waterDetail: 0.01 });
ok(npcsOf(tiny.level).length > 0, 'a density of 0.01 still leaves people in the park');
const big = build({ crowdDensity: 5, waterDetail: 5 });
ok(npcsOf(big.level).length === fullN, 'a density above 1 does not add people who are not there');

// 4. the knobs relate to each other the way the frame loop assumes
const p = CONFIG.performance;
ok(p.npcCull > p.npcHalf && p.npcHalf > p.npcShadow, 'cull distance > half-rate distance > shadow distance');
ok(p.npcShadow > 0 && p.npcCull < 200, 'the cull line leaves the visible half of the park alone');
ok(p.waterCull > p.npcCull, 'pools keep rippling further out than people are drawn');

// 5. fewer visitors means fewer bodies in the level's own world (the ragdolls
//    themselves are built on top of it), so the saving is real, not hidden
const bodiesOf = (world) => {
  let count = 0;
  world.forEachRigidBody(() => { count += 1; });
  return count;
};
const fullBodies = bodiesOf(full.world);
const phoneBodies = bodiesOf(phone.world);
console.log(`  level bodies: ${fullBodies} on a desktop, ${phoneBodies} on a phone`);
ok(fullBodies - phoneBodies === fullN - phoneN, 'every thinned visitor takes their body with them');

if (failures) {
  console.log(`FAIL: ${failures} park performance check(s) failed`);
  process.exit(1);
}
console.log('OK: the park scales down for a phone without emptying out');
