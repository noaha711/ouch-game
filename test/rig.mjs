// Phase 3 rig validation: the visual Noah model must stay bound to the same
// eleven-body ragdoll through rest, selection poses, launch, flight, impacts,
// tumbling, bounces and landing.
//
// This is deliberately a geometry + physics test, not a screenshot test. It
// checks the contracts that a good-looking model can still break:
//   - every visible group exists once and carries no physics objects
//   - the head faces +Z, the L/R parts mirror each other
//   - adjacent parts overlap at rest instead of leaving a seam
//   - every joint keeps surface geometry near the joint at its full limits
//   - the stretched visuals never pull apart during a real simulated launch
import assert from 'node:assert/strict';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { buildNoah } from '../src/noahModel.js';
import { flattenCharacter } from '../src/mergeCharacter.js';
import { SEQUENCES } from '../src/poses.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let checks = 0;
const failures = [];
const ok = (cond, message) => {
  if (!cond) failures.push(message);
  checks += 1;
};
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const v = (p) => new THREE.Vector3(p.x, p.y, p.z);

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

const rig = makeWorld().ragdoll;
const parts = new Map(rig.parts.map((p) => [p.name, p]));
const PART_NAMES = [...parts.keys()];
const built = buildNoah(rig.parts);
flattenCharacter(built);

/* The visual map must match the exact physics hierarchy, not just names. */
ok(rig.parts.length === 11, `physics creates ${rig.parts.length} bodies, expected 11`);
ok(rig.bodies.size === 11, `physics body map has ${rig.bodies.size} entries`);
ok(rig.joints.length === 10, `physics creates ${rig.joints.length} joints, expected 10`);
const bodyName = new Map(rig.parts.map((p) => [p.body.handle, p.name]));
const expectedPairs = [
  'pelvis-torso', 'torso-head', 'torso-armUL', 'armUL-armLL', 'torso-armUR',
  'armUR-armLR', 'pelvis-thighL', 'thighL-shinL', 'pelvis-thighR', 'thighR-shinR',
].sort();
const actualPairs = rig.joints.map((j) => [bodyName.get(j.body1().handle), bodyName.get(j.body2().handle)].join('-')).sort();
k(() => JSON.stringify(actualPairs) === JSON.stringify(expectedPairs), `joint hierarchy is ${actualPairs.join(', ')}`);
for (const name of PART_NAMES) {
  const p = parts.get(name);
  ok(p.body && p.collider && p.home && p.half, `${name}: body, collider, home and half are all present`);
  const he = p.collider.halfExtents();
  ok(near(he.x, p.half.x, 1e-5) && near(he.y, p.half.y, 1e-5) && near(he.z, p.half.z, 1e-5),
    `${name}: collider matches its rig half extents`);
}

/* --------------------------------------------------------------- inventory */

ok(built.size === PART_NAMES.length, `model has ${built.size} parts, expected ${PART_NAMES.length}`);
ok(new Set(built.keys()).size === PART_NAMES.length, 'model part names are unique');
for (const name of PART_NAMES) {
  const group = built.get(name);
  ok(!!group, `missing visual group: ${name}`);
  ok(group.isGroup, `${name}: visual root is a Group`);
  ok(group.children.length === 1, `${name}: exactly one stage, no loose visuals`);
  ok(group.children[0].isGroup, `${name}: stage is a Group`);
  ok(group.position.x === 0 && group.position.y === 0 && group.position.z === 0,
    `${name}: group origin is the physics body origin`);
  group.traverse((o) => {
    ok(!o.isRigidBody && !o.body && !o.collider, `${name}: visual contains no physics object`);
    if (o.isMesh) {
      ok(o.geometry && o.material, `${name}: mesh has geometry and material`);
      const pos = o.geometry.attributes.position;
      ok(pos && pos.count > 0, `${name}: mesh has vertices`);
      for (let i = 0; i < pos.count; i += 1) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          ok(false, `${name}: non-finite vertex`);
          break;
        }
      }
    }
  });
}

let meshes = 0;
for (const group of built.values()) group.traverse((o) => { if (o.isMesh) meshes += 1; });
ok(meshes === 13, `model uses ${meshes} draw meshes, expected 13 (11 merged + 2 lenses)`);

/* ----------------------------------------------------------- rest alignment */

function setHome() {
  for (const [name, group] of built) {
    const p = parts.get(name);
    group.position.set(p.home.x, p.home.y, p.home.z);
    group.quaternion.identity();
    group.scale.set(1, 1, 1);
  }
  for (const group of built.values()) group.updateWorldMatrix(true, true);
}

function bounds(group) {
  group.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  group.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  return box;
}

function k(check, message) {
  ok(check(), message);
}

function aabbGap(a, b) {
  const dx = Math.max(a.min.x - b.max.x, b.min.x - a.max.x, 0);
  const dy = Math.max(a.min.y - b.max.y, b.min.y - a.max.y, 0);
  const dz = Math.max(a.min.z - b.max.z, b.min.z - a.max.z, 0);
  return Math.hypot(dx, dy, dz);
}

const CHAIN = [
  ['pelvis', 'torso'], ['torso', 'head'],
  ['torso', 'armUL'], ['armUL', 'armLL'],
  ['torso', 'armUR'], ['armUR', 'armLR'],
  ['pelvis', 'thighL'], ['thighL', 'shinL'],
  ['pelvis', 'thighR'], ['thighR', 'shinR'],
];

setHome();
let worstRestGap = 0;
for (const [a, b] of CHAIN) {
  const gap = aabbGap(bounds(built.get(a)), bounds(built.get(b)));
  worstRestGap = Math.max(worstRestGap, gap);
  ok(gap < 0.02, `${a}-${b}: ${(gap * 100).toFixed(1)} cm gap at rest`);
}

/* Face direction: the lenses sit on the +Z side, not the shoulder axis. */
{
  const head = bounds(built.get('head'));
  ok(head.max.z > 0.10, `head: face front is on +Z (max z ${head.max.z.toFixed(3)})`);
  ok(head.min.z < -0.08, 'head: the skull has a real back volume');
  const lensMeshes = [];
  built.get('head').traverse((o) => { if (o.isMesh && o.material.transparent) lensMeshes.push(o); });
  ok(lensMeshes.length === 2, `head: both glasses lenses survive batching (${lensMeshes.length})`);
  for (const lens of lensMeshes) {
    const p = lens.getWorldPosition(new THREE.Vector3());
    ok(p.z > 0.09, 'head: glasses lens is in front of the face');
  }
}

/* Left/right mirror: the physics uses +X for L and -X for R. */
for (const [l, r] of [['armUL', 'armUR'], ['armLL', 'armLR'], ['thighL', 'thighR'], ['shinL', 'shinR']]) {
  const a = bounds(built.get(l));
  const b = bounds(built.get(r));
  ok(near(a.min.x, -b.max.x, 0.012) && near(a.max.x, -b.min.x, 0.012),
    `${l}/${r}: mirrored across the shoulder/hip axis`);
  ok(near(a.min.y, b.min.y, 0.016) && near(a.max.y, b.max.y, 0.016),
    `${l}/${r}: same vertical extent`);
  ok(near(a.min.z, b.min.z, 0.016) && near(a.max.z, b.max.z, 0.016),
    `${l}/${r}: same front/back extent`);
}

/* Collider agreement: the long limb meshes must not drift outside their bones. */
for (const name of ['torso', 'pelvis', 'head', 'armUL', 'armLL', 'thighL', 'shinL']) {
  const group = built.get(name);
  const p = parts.get(name);
  const b = bounds(group);
  const c = {
    min: { x: p.home.x - p.half.x, y: p.home.y - p.half.y, z: p.home.z - p.half.z },
    max: { x: p.home.x + p.half.x, y: p.home.y + p.half.y, z: p.home.z + p.half.z },
  };
  const overlap = {
    x: Math.min(b.max.x, c.max.x) - Math.max(b.min.x, c.min.x),
    y: Math.min(b.max.y, c.max.y) - Math.max(b.min.y, c.min.y),
    z: Math.min(b.max.z, c.max.z) - Math.max(b.min.z, c.min.z),
  };
  ok(overlap.x > 0 && overlap.y > 0 && overlap.z > 0, `${name}: visual leaves its collider volume`);
}

/* ------------------------------------------------------ joint surface tests */

function worldPoints(group, step = 1) {
  const points = [];
  group.updateWorldMatrix(true, true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const stride = Math.max(1, Math.floor((pos.count / 900) * step));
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
  for (const p of a) {
    for (const q of b) gap = Math.min(gap, p.distanceTo(q));
  }
  return { gap, parentPoints: a.length, childPoints: b.length };
}

const JOINTS = [
  { a: 'pelvis', b: 'torso', anchorA: { x: 0, y: 0.12, z: 0 }, anchorB: { x: 0, y: -0.18, z: 0 } },
  { a: 'torso', b: 'head', anchorA: { x: 0, y: 0.18, z: 0 }, anchorB: { x: 0, y: -0.13, z: 0 } },
  { a: 'torso', b: 'armUL', anchorA: { x: 0.19, y: 0.13, z: 0 }, anchorB: { x: -0.06, y: 0.15, z: 0 } },
  { a: 'armUL', b: 'armLL', anchorA: { x: 0, y: -0.15, z: 0 }, anchorB: { x: 0, y: 0.14, z: 0 } },
  { a: 'torso', b: 'armUR', anchorA: { x: -0.19, y: 0.13, z: 0 }, anchorB: { x: 0.06, y: 0.15, z: 0 } },
  { a: 'armUR', b: 'armLR', anchorA: { x: 0, y: -0.15, z: 0 }, anchorB: { x: 0, y: 0.14, z: 0 } },
  { a: 'pelvis', b: 'thighL', anchorA: { x: 0.11, y: -0.10, z: 0 }, anchorB: { x: 0, y: 0.19, z: 0 } },
  { a: 'thighL', b: 'shinL', anchorA: { x: 0, y: -0.19, z: 0 }, anchorB: { x: 0, y: 0.19, z: 0 } },
  { a: 'pelvis', b: 'thighR', anchorA: { x: -0.11, y: -0.10, z: 0 }, anchorB: { x: 0, y: 0.19, z: 0 } },
  { a: 'thighR', b: 'shinR', anchorA: { x: 0, y: -0.19, z: 0 }, anchorB: { x: 0, y: 0.19, z: 0 } },
];
const LIMITS = [
  { X: [-0.55, 0.55], Y: [-0.7, 0.7], Z: [-0.78, 0.78] },
  { X: [-0.75, 0.75], Y: [-1.05, 1.05], Z: [-1.15, 1.15] },
  { X: [-1.15, 1.15], Y: [-1.3, 1.3], Z: [-2.3, 2.3] },
  { X: [-0.22, 0.22], Y: [-0.22, 0.22], Z: [-2.45, 2.45] },
  { X: [-1.15, 1.15], Y: [-1.3, 1.3], Z: [-2.3, 2.3] },
  { X: [-0.22, 0.22], Y: [-0.22, 0.22], Z: [-2.45, 2.45] },
  { X: [-0.85, 0.85], Y: [-0.7, 0.7], Z: [-1.85, 1.85] },
  { X: [-0.16, 0.16], Y: [-0.16, 0.16], Z: [-2.35, 2.35] },
  { X: [-0.85, 0.85], Y: [-0.7, 0.7], Z: [-1.85, 1.85] },
  { X: [-0.16, 0.16], Y: [-0.16, 0.16], Z: [-2.35, 2.35] },
];

function poseChild(joint, angles) {
  setHome();
  const a = parts.get(joint.a);
  const b = parts.get(joint.b);
  const parent = built.get(joint.a);
  const child = built.get(joint.b);
  const jointPoint = new THREE.Vector3(
    a.home.x + joint.anchorA.x,
    a.home.y + joint.anchorA.y,
    a.home.z + joint.anchorA.z
  );
  const r = new THREE.Quaternion().setFromEuler(new THREE.Euler(angles.X || 0, angles.Y || 0, angles.Z || 0));
  const localB = new THREE.Vector3(joint.anchorB.x, joint.anchorB.y, joint.anchorB.z).applyQuaternion(r);
  child.position.copy(jointPoint).sub(localB);
  child.quaternion.copy(r);
  parent.updateWorldMatrix(true, true);
  child.updateWorldMatrix(true, true);
  return { parent, child, jointPoint };
}

let worstSeam = 0;
let worstSeamAt = '';
for (let i = 0; i < JOINTS.length; i += 1) {
  const joint = JOINTS[i];
  const lim = LIMITS[i];
  const poses = [
    { X: lim.X[0] }, { X: lim.X[1] }, { Y: lim.Y[0] }, { Y: lim.Y[1] }, { Z: lim.Z[0] }, { Z: lim.Z[1] },
    { X: lim.X[0], Y: lim.Y[0], Z: lim.Z[0] },
    { X: lim.X[1], Y: lim.Y[1], Z: lim.Z[1] },
    { X: lim.X[0], Z: lim.Z[1] },
    { X: lim.X[1], Z: lim.Z[0] },
  ];
  for (const angles of poses) {
    const { parent, child, jointPoint } = poseChild(joint, angles);
    const s = seam(parent, child, jointPoint, 0.12);
    if (s.gap > worstSeam) {
      worstSeam = s.gap;
      worstSeamAt = `${joint.a}-${joint.b}`;
    }
    ok(s.parentPoints >= 2, `${joint.a}-${joint.b}: parent loses surface at the joint (${JSON.stringify(angles)})`);
    ok(s.childPoints >= 2, `${joint.a}-${joint.b}: child loses surface at the joint (${JSON.stringify(angles)})`);
    ok(s.gap < 0.035, `${joint.a}-${joint.b}: ${(s.gap * 100).toFixed(1)} cm surface gap at ${JSON.stringify(angles)}`);
  }
}

/* Selection choreography is the only standing movement the hero supports. */
setHome();
for (const step of SEQUENCES.noah) {
  for (const [name, group] of built) {
    const p = parts.get(name);
    group.position.set(p.home.x, p.home.y, p.home.z);
    group.quaternion.identity();
    group.scale.set(1, 1, 1);
  }
  built.get('torso').rotation.set(step.leanX || 0, 0, step.leanZ || 0);
  built.get('head').rotation.set(step.headX || 0, step.headY || 0, step.headZ || 0);
  built.get('armUL').rotation.set(step.armLX || 0, 0, step.armL || 0);
  built.get('armUR').rotation.set(step.armRX || 0, 0, step.armR || 0);
  built.get('armLL').rotation.z = step.elbowL || 0;
  built.get('armLR').rotation.z = step.elbowR || 0;
  for (const group of built.values()) group.updateWorldMatrix(true, true);
  for (const [a, b] of [['torso', 'head'], ['torso', 'armUL'], ['torso', 'armUR'], ['armUL', 'armLL'], ['armUR', 'armLR']]) {
    const gap = aabbGap(bounds(built.get(a)), bounds(built.get(b)));
    ok(gap < 0.025, `selection pose: ${a}-${b} opens ${(gap * 100).toFixed(1)} cm`);
  }
}

/* ---------------------------------------------------------- physics flight */

function syncVisuals(activeRig = rig) {
  for (const part of activeRig.parts) {
    const group = built.get(part.name);
    const t = part.body.translation();
    const r = part.body.rotation();
    group.position.set(t.x, t.y, t.z);
    group.quaternion.set(r.x, r.y, r.z, r.w);
    if (group.userData.stretch) {
      const w = part.body.angvel();
      const s = 1 + Math.min(0.26, Math.hypot(w.x, w.y, w.z) * 0.018);
      const thin = 1 / Math.sqrt(s);
      group.scale.set(thin, s, thin);
    } else {
      group.scale.set(1, 1, 1);
    }
  }
  for (const group of built.values()) group.updateWorldMatrix(true, true);
}

function anchorGap(j) {
  const rot = (q, p) => new THREE.Vector3(p.x, p.y, p.z).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  const t1 = j.body1().translation();
  const t2 = j.body2().translation();
  const r1 = rot(j.body1().rotation(), j.anchor1());
  const r2 = rot(j.body2().rotation(), j.anchor2());
  return Math.hypot(t1.x + r1.x - t2.x - r2.x, t1.y + r1.y - t2.y - r2.y, t1.z + r1.z - t2.z - r2.z);
}

const dir = (pitch, yaw) => {
  const cp = Math.cos(pitch);
  return { x: cp * Math.cos(yaw), y: Math.sin(pitch), z: cp * Math.sin(yaw) };
};

function jointPoint(activeRig, joint) {
  const p = activeRig.bodies.get(joint.a);
  const t = p.body.translation();
  const q = p.body.rotation();
  const local = new THREE.Vector3(joint.anchorA.x, joint.anchorA.y, joint.anchorA.z)
    .applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  return new THREE.Vector3(t.x, t.y, t.z).add(local);
}

function fly(speed, pitch, yaw, seconds = 7) {
  const { world, events, level, ragdoll } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  ragdoll.launch(dir(pitch, yaw), speed, 0);
  let maxMeshGap = 0;
  let maxSeam = 0;
  let maxAnchor = 0;
  let nan = false;
  let landed = false;
  let minY = Infinity;
  let rest = 0;
  for (let i = 0; i < Math.round(seconds / h); i += 1) {
    if (ragdoll.pelvisPos().y > CONFIG.anim.minY && rest < CONFIG.turn.restTime) ragdoll.flail(h, i * h);
    ragdoll.clampSpeeds();
    world.step(events);
    ragdoll.clampSpeeds();
    if (i % 3 === 0) {
      for (const j of ragdoll.joints) maxAnchor = Math.max(maxAnchor, anchorGap(j));
      syncVisuals(ragdoll);
      for (const [a, b] of CHAIN) {
        maxMeshGap = Math.max(maxMeshGap, aabbGap(bounds(built.get(a)), bounds(built.get(b))));
      }
      if (i % 12 === 0) {
        for (const joint of JOINTS) {
          const s = seam(built.get(joint.a), built.get(joint.b), jointPoint(ragdoll, joint), 0.14);
          maxSeam = Math.max(maxSeam, s.gap);
        }
      }
    }
    const p = ragdoll.pelvisPos();
    if (![p.x, p.y, p.z].every(Number.isFinite)) nan = true;
    if (p.y < 1.0) landed = true;
    if (landed) minY = Math.min(minY, p.y);
    const sp = ragdoll.speeds();
    if (sp.linear < CONFIG.turn.restSpeed && sp.angular < CONFIG.turn.restAngular) rest += h;
    else rest = 0;
  }
  return { maxMeshGap, maxSeam, maxAnchor, nan, landed, minY };
}

const cases = [
  { name: 'medium', speed: 18, pitch: 0.45, yaw: 0 },
  { name: 'high', speed: 30, pitch: 0.45, yaw: 0 },
  { name: 'side', speed: 30, pitch: 0.35, yaw: 0.5 },
];
for (const c of cases) {
  const r = fly(c.speed, c.pitch, c.yaw);
  ok(!r.nan, `${c.name}: no NaN in the simulation`);
  ok(r.landed, `${c.name}: the body reached the street`);
  ok(r.minY > -0.05, `${c.name}: body did not sink through the deck (${r.minY.toFixed(2)})`);
  ok(r.maxAnchor < 0.30, `${c.name}: joint anchor stretched ${(r.maxAnchor * 100).toFixed(0)} cm`);
  ok(r.maxMeshGap < 0.10, `${c.name}: visible parts opened ${(r.maxMeshGap * 100).toFixed(0)} cm`);
  ok(r.maxSeam < 0.08, `${c.name}: joint surface opened ${(r.maxSeam * 100).toFixed(0)} cm in flight`);
  console.log(`${c.name}: mesh ${(r.maxMeshGap * 100).toFixed(1)} cm, seam ${(r.maxSeam * 100).toFixed(1)} cm, anchor ${(r.maxAnchor * 100).toFixed(1)} cm`);
}

/* Impact: the fold reaction must not open a joint while the body is crumpling. */
{
  const { world, events, level, ragdoll } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  ragdoll.launch(dir(0.1, 0), 24, 0);
  for (let i = 0; i < Math.round(0.5 / h); i += 1) {
    ragdoll.clampSpeeds();
    world.step(events);
  }
  ragdoll.fold(1.6);
  ragdoll.react('torso', 1.2, dir(0.1, 0), 0.4);
  let worst = 0;
  for (let i = 0; i < Math.round(1.2 / h); i += 1) {
    ragdoll.clampSpeeds();
    world.step(events);
    if (i % 12 === 0) {
      syncVisuals(ragdoll);
      for (const joint of JOINTS) {
        worst = Math.max(worst, seam(built.get(joint.a), built.get(joint.b), jointPoint(ragdoll, joint), 0.14).gap);
      }
    }
  }
  ok(worst < 0.06, `impact fold opens a ${(worst * 100).toFixed(1)} cm joint surface gap`);
  console.log(`impact/reaction: joint surface ${(worst * 100).toFixed(1)} cm`);
}

/* Recovery: hold puts every visual and body back on the sling. */
{
  const { world, events, level, ragdoll } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  ragdoll.launch(dir(0.35, 0), 24, 3);
  for (let i = 0; i < Math.round(1.5 / h); i += 1) {
    ragdoll.clampSpeeds();
    world.step(events);
  }
  ragdoll.hold(CONFIG.launch.origin, 0);
  for (let i = 0; i < Math.round(0.35 / h); i += 1) world.step(events);
  const p = ragdoll.pelvisPos();
  const drift = Math.hypot(p.x - CONFIG.launch.origin.x, p.y - CONFIG.launch.origin.y, p.z - CONFIG.launch.origin.z);
  ok(drift < 0.05, `reset: body is ${(drift * 100).toFixed(1)} cm off the sling`);
  syncVisuals(ragdoll);
  const b = bounds(built.get('pelvis'));
  ok(b.min.y > 1.0, 'reset: the visual body is back at the sling height');
}

/* -------------------------------------------------------------------- report */

console.log(`rest seam max ${(worstRestGap * 100).toFixed(1)} cm, joint seam max ${(worstSeam * 100).toFixed(1)} cm (${worstSeamAt || 'n/a'})`);
if (failures.length) {
  console.log(`\n${failures.length} failure(s):`);
  for (const f of failures.slice(0, 40)) console.log(`  - ${f}`);
  process.exitCode = 1;
} else {
  console.log(`OK: ${checks} rig checks passed`);
}
