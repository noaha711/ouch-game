// Headless check: the cats and dogs are real ragdolls that can be knocked flying,
// the pickups have a bed to land in, and the roadway itself is clear of props.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';
import { createAnimals } from '../src/animals.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = h;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
const events = new RAPIER.EventQueue(true);
const level = createLevel(RAPIER, world);
const scene = new THREE.Scene();
const animals = createAnimals(scene, { RAPIER, world });
const RIGID = RAPIER.RigidBodyType;

// 1. every animal is a complete little ragdoll, held up on the pavement
for (const a of animals.animals) {
  const names = [...a.bodies.keys()].sort().join(',');
  if (names !== 'head,legBL,legBR,legFL,legFR,tail,torso') fail(`${a.kind} parts: ${names}`);
  for (const [name, body] of a.bodies) {
    if (body.bodyType() !== RIGID.Fixed) fail(`${a.kind} ${name} should start held`);
  }
  const t = a.bodies.get('torso').translation();
  // the loop crosses the street at the junction (x 44.4), everything else is pavement
  if (Math.abs(t.z) < 7 && t.x < 40) fail(`${a.kind} torso is in the road at z ${t.z.toFixed(2)}`);
  if (t.y < 0.2 || t.y > 0.9) fail(`${a.kind} torso sits at y ${t.y.toFixed(2)}`);
}
console.log(`critters: ${animals.animals.length} animals x ${animals.colliders.length / animals.animals.length} collider parts, all held`);

// 2. knock one flying: everything goes dynamic and it actually travels
const dog = animals.animals[0];
const start = dog.bodies.get('torso').translation();
const launched = animals.launch(dog, { x: 9, y: 1.5, z: 0 });
if (!launched) fail('launch refused on a standing animal');
for (const [name, body] of dog.bodies) {
  if (body.bodyType() !== RIGID.Dynamic) fail(`${name} did not go dynamic`);
}
for (let i = 0; i < Math.round(1.2 / h); i++) {
  world.step(events);
  events.drainCollisionEvents(() => {});
}
const end = dog.bodies.get('torso').translation();
const flew = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
const settledY = end.y;
if (flew < 1.5) fail(`animal only moved ${flew.toFixed(2)} m`);
if (!Number.isFinite(end.x) || !Number.isFinite(end.y)) fail('animal went NaN');
if (settledY < -1 || settledY > 3) fail(`animal ended at y ${settledY.toFixed(2)}`);
console.log(`knocked a dog: it flew ${flew.toFixed(1)} m and came to rest at y ${settledY.toFixed(2)}`);

// 3. a second hit on a loose animal does not relaunch it
if (animals.launch(dog, { x: 9, y: 1, z: 0 })) fail('a loose animal was launched twice');

// 4. pickups exist and carry a real bed volume
const pickups = level.props.filter((p) => p.bed);
if (pickups.length < 1) fail('no pickup with a bed in the level');
for (const p of pickups) {
  const b = p.bed;
  if (!(b.x1 > b.x0 && b.z > 0.4 && b.y1 > b.y0)) fail(`bad bed on ${p.id}`);
}
console.log(`pickups with an open bed: ${pickups.map((p) => p.id).join(', ')}`);

// 5. the roadway is clear of stray props: only traffic and the intentional
//    roadworks chain down the centre line may stand between the kerbs
const medians = level.props.filter((p) => p.median);
const road = level.props.filter((p) => {
  // traffic and parked vehicles belong here; so does anything hanging overhead
  if (p.traffic || p.type === 'vehicle') return false;
  // the roadworks chain (cones and barriers) is deliberate median furniture:
  // it is checked separately below for lane clearance and chain reactions
  if (p.median) return false;
  const t = p.body.translation();
  return Math.abs(t.z) < 4.3 && t.x > -14 && t.x < 24 && t.y < 2;
});
if (road.length) fail(`props still in the road: ${road.map((p) => `${p.id}(${p.body.translation().z.toFixed(1)})`).join(', ')}`);
console.log(`roadway between the kerbs: ${road.length} stray props, ${medians.length} median roadworks props`);

// 5a. Phase 14: the roadworks chain no longer walls off the centre line. The
//     first cone and barrier stay at the sling rig; the other pairs sit in the
//     kerbside gutters, clear of every traffic lane (including the cross street)
//     and with only the first pair inside the centre strip.
if (medians.length !== 16) fail(`expected the 8 cone + 8 barrier chain, found ${medians.length}`);
let centrePair = 0;
for (const p of medians) {
  if (!/^chain(Cone|Barrier)\d+$/.test(p.id)) fail(`${p.id} is tagged median but is not part of the roadworks chain`);
  if (p.type !== 'cone' && p.type !== 'barrier') fail(`${p.id} has an unexpected type ${p.type}`);
  const t = p.home.pos;
  let zMin = Infinity, zMax = -Infinity;
  for (const b of p.boxes) {
    zMin = Math.min(zMin, t.z + b.offset.z - b.half.z);
    zMax = Math.max(zMax, t.z + b.offset.z + b.half.z);
  }
  const centred = Math.abs(zMin) <= 0.35 && Math.abs(zMax) <= 0.35;
  if (centred) {
    centrePair += 1;
    if (!/^chain(Cone|Barrier)1$/.test(p.id)) fail(`${p.id} is still blocking the centre line`);
  } else {
    const id = Number(p.id.replace(/^chain(Cone|Barrier)/, ''));
    if (id < 2) fail(`${p.id} should be the one remaining centre pair`);
    // kerbside roadworks pockets sit in the gutter, outside the traffic lanes
    const gutter = 3.7 <= Math.abs(t.z) && Math.abs(t.z) <= 4.45;
    if (!gutter) fail(`${p.id} is neither centre pair nor kerbside worksite (z ${zMin.toFixed(2)}..${zMax.toFixed(2)})`);
  }
}
if (centrePair !== 2) fail(`the centre line should keep only the first cone + barrier, found ${centrePair} centre props`);
console.log(`roadworks: ${centrePair} centre pair, ${medians.length - centrePair} kerbside worksite props`);
// every traffic route swept over its whole path must miss every median prop
let tightest = Infinity;
for (const car of level.props.filter((p) => p.traffic && p.route)) {
  const r = car.route;
  const alongX = Math.abs(r.from.z - r.to.z) < 1e-6;
  for (const b of car.boxes) {
    const swept = alongX
      ? { x0: Math.min(r.from.x, r.to.x) + b.offset.x - b.half.x, x1: Math.max(r.from.x, r.to.x) + b.offset.x + b.half.x, z0: r.from.z + b.offset.z - b.half.z, z1: r.from.z + b.offset.z + b.half.z }
      : { x0: r.from.x + b.offset.x - b.half.x, x1: r.from.x + b.offset.x + b.half.x, z0: Math.min(r.from.z, r.to.z) + b.offset.z - b.half.z, z1: Math.max(r.from.z, r.to.z) + b.offset.z + b.half.z };
    for (const p of medians) {
      const t = p.home.pos;
      const mb = p.boxes[0];
      const mx0 = t.x + mb.offset.x - mb.half.x, mx1 = t.x + mb.offset.x + mb.half.x;
      const mz0 = t.z + mb.offset.z - mb.half.z, mz1 = t.z + mb.offset.z + mb.half.z;
      const gapX = Math.max(swept.x0 - mx1, mx0 - swept.x1, 0);
      const gapZ = Math.max(swept.z0 - mz1, mz0 - swept.z1, 0);
      const gap = Math.hypot(gapX, gapZ);
      if (gap === 0) fail(`${car.id}'s path overlaps ${p.id}`);
      tightest = Math.min(tightest, gap);
    }
  }
}
console.log(`median chain clearance to the tightest traffic path: ${tightest.toFixed(2)} m`);

// 5b. a low shot down the centre line starts the chain: the first cone takes
//     the hit and pushes the barrier behind it (two props move)
{
  const chainProps = medians.slice().sort((a, b) => a.home.pos.x - b.home.pos.x);
  const before = chainProps.map((p) => ({ ...p.body.translation() }));
  const shot = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-11, 0.45, 0).setLinvel(11, 0, 0).setCcdEnabled(true));
  world.createCollider(RAPIER.ColliderDesc.ball(0.32).setDensity(260).setFriction(0.4).setRestitution(0.2), shot);
  for (let i = 0; i < Math.round(2.5 / h); i++) world.step(events);
  const moved = chainProps.filter((p, i) => {
    const t = p.body.translation();
    return Math.hypot(t.x - before[i].x, t.y - before[i].y, t.z - before[i].z) > 0.3;
  });
  if (moved.length < 2) fail(`a low launch moved only ${moved.length} chain prop(s): ${moved.map((p) => p.id).join(', ') || 'none'}`);
  const ids = moved.map((p) => p.id);
  if (!(ids.includes('chainCone1') && ids.includes('chainBarrier1'))) fail(`the first low hit did not pass down the chain (${ids.join(', ') || 'nothing moved'})`);
  console.log(`low-launch chain: ${moved.map((p) => p.id).join(' -> ')}`);
}

// 6. traffic is a proper mixed fleet, each with its own shape
const kinds = new Set(level.props.filter((p) => p.traffic && p.type === 'car').map((p) => p.kind));
const colors = new Set(level.props.filter((p) => p.traffic && p.type === 'car').map((p) => p.color));
for (const k of ['sedan', 'hatch', 'pickup', 'van']) {
  if (!kinds.has(k)) fail(`no ${k} in traffic`);
}
if (colors.size < 6) fail(`only ${colors.size} vehicle colours`);
console.log(`fleet: ${[...kinds].join(', ')} in ${colors.size} colours`);

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nOK: animals ragdoll, pickups have beds, the road belongs to traffic');
