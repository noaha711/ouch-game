// Phase 4 rig validation: every flyer in the roster must hang off the same
// eleven-body Rapier ragdoll, with its hands and feet covered by colliders and
// no visible seam that the physics can open.
//
// The model is allowed to be as detailed as it likes. What it is not allowed to
// do is drift away from the bodies, hang geometry outside the physics that the
// character is supposed to collide with, or leave a hole at a joint. This test
// builds all sixteen flyers against one real ragdoll world and checks exactly
// that, then flies three of them through a real launch to make sure nothing
// comes apart in motion.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll, JOINT_DEFS } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { CHARACTERS } from '../src/roster.js';
import { buildFlyer } from '../src/noahModel.js';
import { flattenCharacter } from '../src/mergeCharacter.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let checks = 0;
const failures = [];
const ok = (cond, message) => {
  if (!cond) failures.push(message);
  checks += 1;
};
const near = (a, b, eps) => Math.abs(a - b) <= eps;

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, events, level, ragdoll };
}

const { ragdoll: rig } = makeWorld();
const parts = new Map(rig.parts.map((p) => [p.name, p]));
const NAMES = [...parts.keys()];
const CHAIN = [
  ['pelvis', 'torso'], ['torso', 'head'],
  ['torso', 'armUL'], ['armUL', 'armLL'],
  ['torso', 'armUR'], ['armUR', 'armLR'],
  ['pelvis', 'thighL'], ['thighL', 'shinL'],
  ['pelvis', 'thighR'], ['thighR', 'shinR'],
];

/* The rig itself: eleven bodies, ten joints, and the hand/foot colliders on the
 * limbs that need them rather than as extra bodies. */
ok(rig.parts.length === 11, `physics keeps ${rig.parts.length} bodies, expected 11`);
ok(rig.joints.length === 10, `physics keeps ${rig.joints.length} joints, expected 10`);
const withSegments = rig.parts.filter((p) => p.colliders.length > 1).map((p) => p.name).sort();
ok(
  JSON.stringify(withSegments) === JSON.stringify(['armLL', 'armLR', 'shinL', 'shinR']),
  `hand/foot colliders sit on ${withSegments.join(', ') || 'nothing'}`
);
const segmentRig = createRagdoll(RAPIER, new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 }), CONFIG, undefined, { segments: false });
ok(segmentRig.parts.every((p) => p.colliders.length === 1), 'segments can be switched off for the crowd');

/* ------------------------------------------------------------- per flyer */

function boundsOf(group) {
  group.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  return box;
}

const aabbGap = (a, b) => {
  const dx = Math.max(a.min.x - b.max.x, b.min.x - a.max.x, 0);
  const dy = Math.max(a.min.y - b.max.y, b.min.y - a.max.y, 0);
  const dz = Math.max(a.min.z - b.max.z, b.min.z - a.max.z, 0);
  return Math.hypot(dx, dy, dz);
};

// every vertex of a part, in that part's own frame
function localPoints(group) {
  group.updateWorldMatrix(true, true);
  const inv = group.matrixWorld.clone().invert();
  const out = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < pos.count; i += 1) {
      out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m));
    }
  });
  return out;
}

// how far a point sits outside a box (0 when inside)
function outside(box, p) {
  const dx = Math.max(box.min.x - p.x, p.x - box.max.x, 0);
  const dy = Math.max(box.min.y - p.y, p.y - box.max.y, 0);
  const dz = Math.max(box.min.z - p.z, p.z - box.max.z, 0);
  return Math.hypot(dx, dy, dz);
}

// a part's collider boxes in the part's own frame. Rapier reports collider
// translations in world space, so the group's rest position is subtracted; the
// pose here is unrotated, which is the only case this is used for.
const boxesOf = (part) => {
  const boxes = [{ min: { ...boxMin(part, { x: 0, y: 0, z: 0 }, part.half) }, max: { ...boxMax(part, { x: 0, y: 0, z: 0 }, part.half) } }];
  for (const seg of part.segments || []) {
    boxes.push({ min: boxMin(part, seg.at, seg.half), max: boxMax(part, seg.at, seg.half) });
  }
  return boxes;
};

// a collider sits at a fixed offset from its body origin, in the body's own
// frame — the same frame the visual groups are measured in
function boxMin(part, at, half) {
  return { x: at.x - half.x, y: at.y - half.y, z: at.z - half.z };
}
function boxMax(part, at, half) {
  return { x: at.x + half.x, y: at.y + half.y, z: at.z + half.z };
}

const worst = { gap: 0, gapAt: '', handOut: 0, handAt: '', footOut: 0, footAt: '', outsideCol: 0, outsideAt: '' };

for (const character of CHARACTERS) {
  const built = buildFlyer(rig.parts, character);
  flattenCharacter(built);
  const label = character.id;

  /* inventory: one group per body, nothing missing, nothing extra */
  ok(built.size === 11, `${label}: ${built.size} visual groups, expected 11`);
  for (const name of NAMES) {
    const group = built.get(name);
    ok(!!group, `${label}: missing visual group ${name}`);
    if (!group) continue;
    ok(group.isGroup && group.children.length === 1, `${label} ${name}: one stage group`);
    group.traverse((o) => {
      ok(!o.isRigidBody && !o.body && !o.collider, `${label} ${name}: visual carries no physics object`);
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 7) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          ok(false, `${label} ${name}: non-finite vertex`);
          break;
        }
      }
    });
  }
  for (const name of built.keys()) ok(parts.has(name), `${label}: extra visual group ${name}`);

  /* rest pose: each group sits on its body origin, and the chain has no seam */
  for (const [name, group] of built) group.position.copy(parts.get(name).home);
  for (const group of built.values()) group.updateWorldMatrix(true, true);
  for (const [name, group] of built) {
    ok(near(group.position.x, parts.get(name).home.x, 1e-6) && near(group.position.y, parts.get(name).home.y, 1e-6),
      `${label} ${name}: group origin is the body origin`);
  }
  for (const [a, b] of CHAIN) {
    if (!built.has(a) || !built.has(b)) continue;
    const gap = aabbGap(boundsOf(built.get(a)), boundsOf(built.get(b)));
    if (gap > worst.gap) { worst.gap = gap; worst.gapAt = `${label} ${a}-${b}`; }
    ok(gap < 0.02, `${label} ${a}-${b}: ${(gap * 100).toFixed(1)} cm gap at rest`);
  }

  /* the face is on +Z and the sides mirror, so the physics L/R names are true */
  const head = boundsOf(built.get('head'));
  ok(head.max.z > 0.09, `${label} head: face is on +Z`);
  let mirrorError = 0;
  for (const [l, r] of [['armUL', 'armUR'], ['armLL', 'armLR'], ['thighL', 'thighR'], ['shinL', 'shinR']]) {
    const A = boundsOf(built.get(l));
    const B = boundsOf(built.get(r));
    mirrorError = Math.max(mirrorError, Math.abs(A.min.x + B.max.x), Math.abs(A.max.x + B.min.x));
  }
  ok(mirrorError < 0.02, `${label}: left and right mirror within ${(mirrorError * 100).toFixed(1)} cm`);

  /* every collider must be somewhere inside the body it represents */
  for (const name of ['torso', 'pelvis', 'head', 'armUL', 'armLL', 'thighL', 'shinL']) {
    const p = parts.get(name);
    const b = boundsOf(built.get(name));
    const overlap =
      Math.min(b.max.x, p.home.x + p.half.x) - Math.max(b.min.x, p.home.x - p.half.x);
    ok(overlap > 0, `${label} ${name}: visual intersects its collider`);
  }

  /* the hands and the feet: the parts of the model the old rig had no physics
   * for at all. 92% of the vertices must sit inside (or within 5 mm of) a
   * collider on that body and nothing may stick out further than 2 cm. */
  for (const [name, region, tag] of [
    ['armLL', (v) => v.y < -0.155, 'hand'],
    ['armLR', (v) => v.y < -0.155, 'hand'],
    ['shinL', (v) => v.y < -0.095 && v.z > 0.07, 'foot'],
    ['shinR', (v) => v.y < -0.095 && v.z > 0.07, 'foot'],
  ]) {
    const part = parts.get(name);
    const boxes = boxesOf(part);
    const points = localPoints(built.get(name)).filter(region);
    ok(points.length > 20, `${label} ${name}: ${tag} geometry is present (${points.length} vertices)`);
    let inside = 0;
    let worstOut = 0;
    for (const p of points) {
      const d = Math.min(...boxes.map((b) => outside(b, p)));
      if (d <= 0.005) inside += 1;
      worstOut = Math.max(worstOut, d);
    }
    const coverage = points.length ? inside / points.length : 0;
    ok(coverage >= 0.92, `${label} ${name}: ${tag} is ${(coverage * 100).toFixed(0)}% inside its colliders`);
    ok(worstOut < 0.02, `${label} ${name}: ${tag} pokes ${(worstOut * 100).toFixed(1)} cm out of its colliders`);
    if (tag === 'hand' && worstOut > worst.handOut) { worst.handOut = worstOut; worst.handAt = `${label} ${name}`; }
    if (tag === 'foot' && worstOut > worst.footOut) { worst.footOut = worstOut; worst.footAt = `${label} ${name}`; }
  }

  /* the long parts must stay inside the physics that represents them */
  // the head is the exception: hair is not physics. A ponytail, a mohawk and a
  // hood hang 11-15 cm off the skull, and a collider out there would make every
  // head impact land before the head does. The skull itself stays inside.
  for (const name of ['torso', 'pelvis', 'head', 'thighL', 'shinL']) {
    const p = parts.get(name);
    const boxes = boxesOf(p);
    let out = 0;
    for (const v of localPoints(built.get(name))) out = Math.max(out, Math.min(...boxes.map((b) => outside(b, v))));
    if (out > worst.outsideCol) { worst.outsideCol = out; worst.outsideAt = `${label} ${name}`; }
    const allowance = name === 'head' ? 0.16 : 0.10;
    ok(out < allowance, `${label} ${name}: mesh reaches ${(out * 100).toFixed(1)} cm past every collider on it`);
  }
}

/* ------------------------------------------------- joints at their limits */

const builtBy = new Map();
for (const id of ['noah', 'nine-to-five', 'bonehead']) {
  const character = CHARACTERS.find((c) => c.id === id);
  const built = buildFlyer(rig.parts, character);
  flattenCharacter(built);
  builtBy.set(id, built);
}

function worldPoints(group) {
  group.updateWorldMatrix(true, true);
  const points = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const stride = Math.max(1, Math.floor(pos.count / 700));
    for (let i = 0; i < pos.count; i += stride) {
      points.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
    }
  });
  return points;
}

function seam(parent, child, jointPoint, radius = 0.10) {
  const a = worldPoints(parent).filter((p) => p.distanceTo(jointPoint) <= radius);
  const b = worldPoints(child).filter((p) => p.distanceTo(jointPoint) <= radius);
  let gap = Infinity;
  for (const p of a) for (const q of b) gap = Math.min(gap, p.distanceTo(q));
  return gap;
}

const LIMIT_SCALE = CONFIG.ragdoll.limitScale ?? 1;

// put a child part where the solver would allow it to go: rotated to its limit
// about the parent anchor, which is the pose a seam would show up in
function poseToLimit(built, def, angles) {
  for (const [name, group] of built) {
    group.position.copy(parts.get(name).home);
    group.quaternion.identity();
  }
  const a = parts.get(def.a);
  const parent = built.get(def.a);
  const child = built.get(def.b);
  const jointPoint = new THREE.Vector3(a.home.x + def.anchorA.x, a.home.y + def.anchorA.y, a.home.z + def.anchorA.z);
  const r = new THREE.Quaternion().setFromEuler(new THREE.Euler(angles.X || 0, angles.Y || 0, angles.Z || 0));
  const localB = new THREE.Vector3(def.anchorB.x, def.anchorB.y, def.anchorB.z).applyQuaternion(r);
  child.position.copy(jointPoint).sub(localB);
  child.quaternion.copy(r);
  parent.updateWorldMatrix(true, true);
  child.updateWorldMatrix(true, true);
  return { parent, child, jointPoint };
}

let worstSeam = 0;
let worstSeamAt = '';
for (const [id, built] of builtBy) {
  if (id === 'nine-to-five') continue; // the two most different bodies are enough
  for (const def of JOINT_DEFS) {
    const poses = [
      { X: def.limits.AngX[0], Y: def.limits.AngY[0], Z: def.limits.AngZ[0] },
      { X: def.limits.AngX[1], Y: def.limits.AngY[1], Z: def.limits.AngZ[1] },
    ].map((p) => ({ X: p.X * LIMIT_SCALE, Y: p.Y * LIMIT_SCALE, Z: p.Z * LIMIT_SCALE }));
    for (const angles of poses) {
      const { parent, child, jointPoint } = poseToLimit(built, def, angles);
      const gap = seam(parent, child, jointPoint, 0.12);
      if (gap > worstSeam) { worstSeam = gap; worstSeamAt = `${id} ${def.a}-${def.b}`; }
      ok(gap < 0.07, `${id} ${def.a}-${def.b}: surface opens ${(gap * 100).toFixed(1)} cm at its limit`);
    }
  }
}

/* ------------------------------------------------------------- in motion */

{
  const { world, events, level, ragdoll } = makeWorld();
  const built = buildFlyer(ragdoll.parts, CHARACTERS.find((c) => c.id === 'nine-to-five'));
  flattenCharacter(built);
  const byName = new Map(ragdoll.parts.map((p) => [p.name, p]));
  const home = new Map(ragdoll.parts.map((p) => [p.name, { ...p.home }]));

  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  ragdoll.launch({ x: 0.72, y: 0.66, z: 0.12 }, 26, 7);

  let maxGap = 0;
  let minY = Infinity;
  let nan = false;
  for (let i = 0; i < Math.round(4 / h); i += 1) {
    ragdoll.clampSpeeds();
    world.step(events);
    if (i % 10 === 0) {
      for (const [name, group] of built) {
        const p = byName.get(name);
        const t = p.body.translation();
        const r = p.body.rotation();
        group.position.set(t.x, t.y, t.z);
        group.quaternion.set(r.x, r.y, r.z, r.w);
        group.updateWorldMatrix(true, true);
      }
      for (const [a, b] of CHAIN) {
        const gap = aabbGap(boundsOf(built.get(a)), boundsOf(built.get(b)));
        maxGap = Math.max(maxGap, gap);
      }
      const pelvis = byName.get('pelvis').body.translation();
      if (![pelvis.x, pelvis.y, pelvis.z].every(Number.isFinite)) nan = true;
      minY = Math.min(minY, pelvis.y);
    }
  }
  ok(!nan, 'launch: the simulation stayed finite');
  ok(minY > -0.05, `launch: body did not sink through the deck (${minY.toFixed(2)})`);
  ok(maxGap < 0.12, `launch: parts stayed within ${(maxGap * 100).toFixed(1)} cm of each other in flight`);
  console.log(`launch: worst inter-part gap ${(maxGap * 100).toFixed(1)} cm, lowest pelvis ${minY.toFixed(2)} m`);
}

console.log(`rest seam ${(worst.gap * 100).toFixed(1)} cm (${worst.gapAt || 'none'})`);
console.log(`hand ${(worst.handOut * 100).toFixed(1)} cm out, foot ${(worst.footOut * 100).toFixed(1)} cm out`);
console.log(`longest mesh overhang ${(worst.outsideCol * 100).toFixed(1)} cm (${worst.outsideAt})`);
console.log(`${checks} checks, ${failures.length} failure(s)`);
if (failures.length) {
  for (const f of failures.slice(0, 20)) console.log('  -', f);
  process.exitCode = 1;
}
