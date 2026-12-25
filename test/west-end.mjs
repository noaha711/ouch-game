// Part 16 — the west end behind the slingshot.
//
// The sling stands at x -10.5 and the city wall closes the ground at x -16, so the
// strip between them is the only place a backwards throw can land. This test
// proves four things about the props that were put there:
//
//   1. there are enough of them, and every one has a collider;
//   2. they sit on the pavement behind the kerb, inside the playable ground, and
//      clear of the crowd's route and of each other (nothing is born overlapping,
//      so the solver never throws the kit across the street on the first frame);
//   3. the explosives are armed, and a bang reaches the bottles and the shop
//      stack it should reach;
//   4. a blast at the delivery stack actually throws the stock beside it.
//
// Run with: node test/west-end.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, CITY_FIELD } from '../src/level.js';
import { applyBlast } from '../src/blast.js';

await RAPIER.init();

const fail = [];
const ok = [];
const check = (name, pass, detail = '') => {
  (pass ? ok : fail).push(detail ? `${name} — ${detail}` : name);
};

const world = new RAPIER.World({ x: 0, y: -Math.abs(CONFIG.physics.gravity), z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createLevel(RAPIER, world);
world.step();

// the strip: from the wall face to the lane the sling throws down
const WALL = CITY_FIELD.xMin + 0.5;    // the wall slab's face
const SLING = CONFIG.launch.origin.x;  // 10.5
const KERB = 4.2;                      // the pavement starts here, in |z|

// every loose thing that stands behind the sling, whatever its name: the kit added
// for this part plus the two charges that used to lie loose on the empty pavement
const west = level.props.filter(
  (p) => !p.npc && !p.traffic && p.home.pos.x < SLING
);
const explosives = west.filter((p) => p.explosive);

// 1 ------------------------------------------------------------------------
check('the west end has a real kit of props', west.length >= 20, `${west.length} props`);
check('every west prop has a collider', west.every((p) => p.colliders.length > 0));
check(
  'every west prop is a body that can be hit',
  west.every((p) => p.body && !p.kinematic && p.body.isDynamic()),
  `${west.length} dynamic`
);
check('the west end has explosives', explosives.length >= 3, `${explosives.length} charges`);
check('every west charge is armed', explosives.every((p) => p.armed));

// 2 ------------------------------------------------------------------------
const out = [];
for (const p of west) {
  const t = p.body.translation();
  // a round prop (a bin) carries a radius and no box, exactly as level.js builds it
  const boxes = p.boxes && p.boxes.length
    ? p.boxes
    : [{ offset: { x: 0, y: 0, z: 0 }, half: p.radius ? { x: p.radius, y: p.halfHeight || p.radius, z: p.radius } : p.half }];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, t.x + b.offset.x - b.half.x);
    maxX = Math.max(maxX, t.x + b.offset.x + b.half.x);
    minZ = Math.min(minZ, t.z + b.offset.z - b.half.z);
    maxZ = Math.max(maxZ, t.z + b.offset.z + b.half.z);
    minY = Math.min(minY, t.y + b.offset.y - b.half.y);
  }
  if (minX < WALL) out.push(`${p.id} into the wall (${minX.toFixed(2)})`);
  if (maxX > SLING) out.push(`${p.id} in front of the sling (${maxX.toFixed(2)})`);
  if (Math.min(Math.abs(minZ), Math.abs(maxZ)) < KERB && Math.sign(minZ) === Math.sign(maxZ)) {
    out.push(`${p.id} in the road (z ${minZ.toFixed(2)}..${maxZ.toFixed(2)})`);
  }
  // a table, a sign and a canopy stand on legs: the legs are what touch the
  // ground, so the check is that something of the prop is on it, not that the
  // body's centre is
  if (minY < -0.12) out.push(`${p.id} sunk (${minY.toFixed(2)})`);
}
check('every west prop stands on the pavement between the wall and the sling', out.length === 0, out.join('; '));

// the crowd's route past the west end: a prop on it would be shoved on frame one
const npcPaths = level.props.filter((p) => p.npc && p.walk).map((p) => ({ p, from: p.walk.from, to: p.walk.to }));
const onPath = [];
for (const p of west) {
  const t = p.body.translation();
  for (const r of npcPaths) {
    const dx = r.to.x - r.from.x;
    const dz = r.to.z - r.from.z;
    const len = Math.hypot(dx, dz) || 1;
    const u = Math.max(0, Math.min(1, ((t.x - r.from.x) * dx + (t.z - r.from.z) * dz) / (len * len)));
    const d = Math.hypot(t.x - (r.from.x + dx * u), t.z - (r.from.z + dz * u));
    if (d < 1.0) onPath.push(`${p.id} near ${r.p.id} (${d.toFixed(2)} m)`);
  }
}
check('no west prop stands on a pedestrian route', onPath.length === 0, onPath.join('; '));

// nothing is born inside anything else: let the world settle, then look for a prop
// that had to be pushed out of the way
const home = new Map(west.map((p) => [p.id, { ...p.body.translation() }]));
for (let i = 0; i < 120; i += 1) world.step();
const shoved = [];
for (const p of west) {
  const t = p.body.translation();
  const h = home.get(p.id);
  const d = Math.hypot(t.x - h.x, t.y - h.y, t.z - h.z);
  if (d > 0.06) shoved.push(`${p.id} moved ${d.toFixed(2)} m`);
}
check('the west kit stays where it is put (no overlap on the first frames)', shoved.length === 0, shoved.join('; '));

// 3 ------------------------------------------------------------------------
// a bang only chains what is inside the chain radius, so the bottles by the
// dumpster have to be that close to each other, and the delivery stack has to be
// within reach of the newsstand the player would hit first
const chain = CONFIG.explosion.chainRadius;
const pairs = [];
for (const a of explosives) {
  for (const b of explosives) {
    if (a === b) continue;
    const ta = a.body.translation();
    const tb = b.body.translation();
    if (Math.hypot(ta.x - tb.x, ta.y - tb.y, ta.z - tb.z) <= chain) pairs.push(`${a.id}->${b.id}`);
  }
}
check('the west charges are inside each other\'s chain radius', pairs.length >= 2, pairs.join(' '));

// 4 ------------------------------------------------------------------------
// one bang at the delivery stack: the stock beside it is inside the prop radius,
// so applyBlast has to move it. The ragdoll is left out of it on purpose.
const shopBoom = level.props.find((p) => p.id === 'boom10');
const centre = shopBoom.body.translation();
const near = west.filter((p) => p !== shopBoom && !p.explosive).filter((p) => {
  const t = p.body.translation();
  return Math.hypot(t.x - centre.x, t.y - centre.y, t.z - centre.z) <= CONFIG.explosion.propRadius;
});
const before = new Map(near.map((p) => [p.id, { ...p.body.translation() }]));
applyBlast({ parts: [] }, level.props, shopBoom, centre, CONFIG.explosion);
for (let i = 0; i < 30; i += 1) world.step();
const shifted = near.filter((p) => {
  const t = p.body.translation();
  const h = before.get(p.id);
  return Math.hypot(t.x - h.x, t.y - h.y, t.z - h.z) > 0.1;
});
check('the delivery stack is inside the blast of its own charge', near.length >= 3, `${near.length} props in reach`);
check('a bang at the shop throws the stock beside it', shifted.length >= 3, `${shifted.length} moved`);

for (const line of ok) console.log('ok   -', line);
for (const line of fail) console.log('FAIL -', line);
console.log(`\nwest-end: ${ok.length} passed, ${fail.length} failed`);
if (fail.length) process.exit(1);
