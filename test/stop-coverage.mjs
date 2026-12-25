// Phase 8: unit checks for the development-only dead-stop tracker.
import assert from 'node:assert/strict';
import { isMeaningfulProp, propDistance, nearestMeaningful, createStopCoverage } from '../src/dev/stopCoverage.js';

let checks = 0;
const ok = (cond, message) => { assert.ok(cond, message); checks += 1; };
const eq = (a, b, message) => { assert.equal(a, b, message); checks += 1; };

const level = {
  props: [
    { id: 'crate1', type: 'crate', interactive: true, home: { pos: { x: 0, y: 0.4, z: 0 } }, half: { x: 0.4, y: 0.4, z: 0.4 } },
    { id: 'npc1', type: 'npc', npc: true, home: { pos: { x: 12, y: 1, z: 0 } }, half: { x: 0.3, y: 0.8, z: 0.3 } },
    { id: 'scenery', type: 'lamp', kinematic: true, home: { pos: { x: -5, y: 3, z: 0 } } },
    { id: 'bench', type: 'bench', breakable: 'furniture', home: { pos: { x: 0, y: 0.4, z: -9 } }, half: { x: 0.9, y: 0.4, z: 0.3 } },
  ],
};

ok(isMeaningfulProp(level.props[0]), 'interactive prop counts');
ok(isMeaningfulProp(level.props[1]), 'NPC counts');
ok(!isMeaningfulProp(level.props[2]), 'kinematic scenery does not count');
ok(isMeaningfulProp(level.props[3]), 'breakable prop counts');
ok(propDistance(level.props[0], 0, 0.4, 0) === 0, 'point inside prop has zero distance');

const near = nearestMeaningful(level, 0, 0.4, 0);
eq(near.id, 'crate1', 'nearest meaningful prop found');
ok(near.distance === 0, 'nearby target reports zero distance');
const far = nearestMeaningful(level, 50, 0.4, 50);
ok(far.distance > 8, 'empty ground reports a distance over 8 m');

const tracker = createStopCoverage();
const at = (x, z) => tracker.nearest('urban', level, x, 0.4, z);
const r1 = tracker.record({ level: 'urban', x: 50, y: 0.4, z: 50, ...{ nearestDistance: at(50, 50).distance, nearestType: at(50, 50).type, nearestId: at(50, 50).id } });
eq(r1.count, 1, 'first stop counted');
tracker.record({ level: 'urban', x: 50.2, y: 0.4, z: 50.1, nearestDistance: at(50.2, 50.1).distance, nearestType: 'npc', nearestId: 'npc1' });
let report = tracker.report({ level: 'urban' });
eq(report.deadCount, 1, 'two stops in the same 2.5 m cell with no target within reach become a dead spot');
eq(report.dead[0].count, 2, 'repeated stops summed');
ok(report.dead[0].nearestDistance > 8, 'dead spot records the nearest target distance');
eq(report.thresholds.minCount, 2, 'default report threshold is two stops');

// A stop within reach is not dead.
const coveredNear = tracker.record({ level: 'urban', x: 0, y: 0.4, z: 0, nearestDistance: at(0, 0).distance, nearestType: 'crate', nearestId: 'crate1' });
const coveredNear2 = tracker.record({ level: 'urban', x: 0.1, y: 0.4, z: 0.1, nearestDistance: at(0.1, 0.1).distance, nearestType: 'crate', nearestId: 'crate1' });
ok(coveredNear && coveredNear2, 'near stops recorded');
report = tracker.report({ level: 'urban' });
eq(report.deadCount, 1, 'a stop next to a target is not a dead spot');

// A single dead stop is below minCount; another level is kept separate.
tracker.record({ level: 'park', x: -80, y: 0.4, z: -80, nearestDistance: 20, nearestType: null });
report = tracker.report({ level: 'park' });
eq(report.deadCount, 0, 'one stop is not enough to report');
eq(report.cells[0].count, 1, 'single stop is still listed');
tracker.record({ level: 'park', x: -79.9, y: 0.4, z: -80.1, nearestDistance: 19, nearestType: null });
report = tracker.report({ level: 'park' });
eq(report.deadCount, 1, 'second stop in the same park cell becomes dead');
eq(tracker.report({ level: 'urban' }).cells.length, 2, 'urban and park stops are kept separate');

// Custom thresholds and reset.
report = tracker.report({ level: 'urban', minDistance: 30, minCount: 1 });
eq(report.deadCount, 1, 'custom thresholds apply (near stop stays covered)');
tracker.reset('park');
eq(tracker.report({ level: 'park' }).cells.length, 0, 'reset(level) clears one level');
ok(tracker.report({ level: 'urban' }).cells.length === 2, 'other levels stay');
tracker.reset();
eq(tracker.report({}).cells.length, 0, 'reset() clears all stops');

// A map at rest with no reachable target is safe to report.
const emptyLevel = { props: [] };
eq(nearestMeaningful(emptyLevel, 0, 0, 0).distance, Infinity, 'empty level reports no target');
const t2 = createStopCoverage({ cellSize: 2.5, reach: 8, minCount: 2 });
t2.record({ level: 'theme', x: 1, y: 0, z: 1, nearestDistance: Infinity });
t2.record({ level: 'theme', x: 1.2, y: 0, z: 1.1, nearestDistance: Infinity });
const r2 = t2.report({ level: 'theme' });
eq(r2.deadCount, 1, 'empty surroundings are reported as dead');
eq(r2.dead[0].nearestDistance, null, 'no nearest target is reported as null');

console.log(`stop coverage: ${checks} checks passed`);
