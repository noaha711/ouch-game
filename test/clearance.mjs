// Level layout checks: props must not start inside each other, walking citizens
// must have a clear line, and the hotel shell must actually be solid.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createLevel, HOTEL } from '../src/level.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createLevel(RAPIER, world);
const events = new RAPIER.EventQueue(true);
level.reset();
world.step(events);

const q = new THREE.Quaternion();
const m = new THREE.Matrix4();
const v = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);

function boxAABB(prop, b, at) {
  q.set(prop.home.rot.x, prop.home.rot.y, prop.home.rot.z, prop.home.rot.w);
  m.compose(v.set(at.x + b.offset.x, at.y + b.offset.y, at.z + b.offset.z), q, one);
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const p = new THREE.Vector3(b.half.x * sx, b.half.y * sy, b.half.z * sz).applyMatrix4(m);
    min.min(p);
    max.max(p);
  }
  return { min, max };
}
const boxesOf = (p, at = p.home.pos) => p.boxes.map((b) => boxAABB(p, b, at));
const overlaps = (a, b) => (
  a.min.x < b.max.x - 0.02 && a.max.x > b.min.x + 0.02 &&
  a.min.y < b.max.y - 0.02 && a.max.y > b.min.y + 0.02 &&
  a.min.z < b.max.z - 0.02 && a.max.z > b.min.z + 0.02
);

// --- no two loose props start inside each other ------------------------------
const props = level.props.filter((p) => !p.traffic);
let overlapsFound = 0;
for (let i = 0; i < props.length; i += 1) {
  for (let j = i + 1; j < props.length; j += 1) {
    const a = props[i];
    const b = props[j];
    if (a.type === 'npc' && b.type === 'npc') continue;
    if (boxesOf(a).some((x) => boxesOf(b).some((y) => overlaps(x, y)))) {
      overlapsFound += 1;
      fail(`${a.id} starts inside ${b.id}`);
    }
  }
}
console.log(`initial prop overlaps: ${overlapsFound}`);

// --- every walking citizen has a clear route ---------------------------------
let routeHits = 0;
for (const npc of level.props.filter((p) => p.walk)) {
  const { from, to } = npc.walk;
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.05);
  const hits = new Set();
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    const at = { x: from.x + (to.x - from.x) * t, y: from.y, z: from.z + (to.z - from.z) * t };
    const body = boxesOf(npc, at)[0];
    for (const p of props) {
      if (p === npc || p.type === 'npc' || p.traffic) continue;
      if (boxesOf(p).some((b) => overlaps(body, b))) hits.add(p.id);
    }
  }
  if (hits.size) {
    routeHits += 1;
    fail(`${npc.id}'s walk crosses ${[...hits].join(', ')}`);
  }
}
console.log(`walking routes blocked: ${routeHits}`);

// --- the hotel shell is solid -------------------------------------------------
// The plaza blocks are built with the city visuals in main.js; the hotel shell is
// part of the level itself, so its wall is the one a headless ray can check.
const ray = (from, dir, max) => world.castRay(new RAPIER.Ray(from, dir), max, true);
const hotelHit = ray({ x: HOTEL.x, y: 5, z: HOTEL.frontZ + 4 }, { x: 0, y: 0, z: -1 }, 10);
console.log(`hotel front wall: ${hotelHit ? hotelHit.timeOfImpact.toFixed(1) + ' m' : 'MISS'}`);
if (!hotelHit) fail('a throw can pass straight through the hotel');

if (failures === 0) console.log('OK: props, walk routes and the hotel wall are clear and solid');
else { console.log(`\n${failures} failure(s)`); process.exitCode = 1; }
