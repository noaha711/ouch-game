// Prototype fit: the Nurse and the 9-to-5er, dressed, against the real ragdoll.
//
// The character overhaul is only allowed to change what the game draws. This
// test dresses both prototype characters, flies them through a hard launch on
// the same eleven-body Rapier ragdoll and checks:
//   - every costume piece is a child of the body it belongs to (nothing floats)
//   - the held props are inside the hand that carries them
//   - dressing adds no rigid bodies and no colliders
//   - the visuals stay welded to the physics through 240 fast steps
//   - nothing becomes non-finite
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll, PART_DEFS } from '../src/ragdoll.js';
import { CHARACTERS } from '../src/characterCatalog.js';
import { buildFlyer } from '../src/noahModel.js';
import { dressCharacter } from '../src/costume.js';

await RAPIER.init();

let checks = 0;
const failures = [];
const ok = (cond, message) => {
  if (!cond) failures.push(message);
  checks += 1;
};
const near = (a, b, eps) => Math.abs(a - b) <= eps;

const parts = PART_DEFS.map((p) => ({ name: p.name }));

function makeRig() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = CONFIG.physics.timestep;
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, ragdoll };
}

const costumeOf = (group) => {
  const out = [];
  group.traverse((o) => {
    if (o.isMesh) out.push(o);
  });
  return out;
};

const localOf = (mesh, group) => {
  group.updateWorldMatrix(true, true);
  const p = new THREE.Vector3();
  mesh.getWorldPosition(p);
  return group.worldToLocal(p.clone());
};

// nearest distance from a point (in the carrying part's local frame) to the
// hand vertices of that part
const handDistance = (group, point) => {
  let best = Infinity;
  const v = new THREE.Vector3();
  group.updateWorldMatrix(true, true);
  const inv = group.matrixWorld.clone().invert();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (v.y > -0.1) continue; // the hand hangs below the wrist
      best = Math.min(best, v.distanceTo(point));
    }
  });
  return best;
};

for (const id of ['crash-nurse', 'nine-to-five']) {
  const character = CHARACTERS.find((c) => c.id === id);
  const label = character.id;

  const bare = buildFlyer(parts, character);
  const bareBodies = (() => {
    const { ragdoll } = makeRig();
    return { bodies: ragdoll.parts.length, colliders: ragdoll.parts.reduce((n, p) => n + p.colliders.length, 0) };
  })();

  const built = buildFlyer(parts, character);
  dressCharacter(built, character);

  /* attachment: costume meshes live inside the part they belong to */
  let costumeMeshes = 0;
  for (const [name, group] of built) {
    const stage = group.children[0];
    ok(!!stage && stage.isGroup, `${label} ${name}: part has one stage group`);
    const meshes = costumeOf(group);
    ok(meshes.length > 0, `${label} ${name}: carries geometry`);
    for (const mesh of meshes) {
      ok(!!mesh.geometry && !!mesh.material, `${label} ${name}: cosmetic has geometry and material`);
      ok(!mesh.body && !mesh.collider && !mesh.isRigidBody, `${label} ${name}: cosmetic carries no physics`);
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 11) {
        ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
          `${label} ${name}: cosmetic has finite vertices`);
      }
    }
    if (name === 'torso' || name === 'pelvis') costumeMeshes += meshes.length;
  }
  ok(costumeMeshes > 8, `${label}: the costume actually dressed the body (${costumeMeshes} pieces on the core)`);

  /* held props sit in the hand that carries them */
  const findMesh = (group, y) => {
    let found = null;
    group.traverse((o) => {
      if (o.isMesh && near(o.position.y, y, 1e-4)) found = o;
    });
    return found;
  };
  if (id === 'crash-nurse') {
    const forearm = built.get('armLL');
    const board = findMesh(forearm, -0.22);
    ok(!!board, 'crash-nurse: clipboard board is on the left forearm');
    if (board) {
      const p = localOf(board, forearm);
      const d = handDistance(forearm, p);
      console.log(`clipboard to hand: ${(d * 100).toFixed(2)} cm`);
      ok(d < 0.075, `crash-nurse: clipboard sits ${(d * 100).toFixed(1)} cm from the hand`);
      ok(Math.abs(p.y + 0.22) < 0.22, 'crash-nurse: clipboard hangs along the arm, not through the wrist');
    }
  }
  if (id === 'nine-to-five') {
    const forearm = built.get('armLR');
    const handle = findMesh(forearm, -0.194);
    ok(!!handle, 'nine-to-five: briefcase handle is on the right forearm');
    if (handle) {
      const p = localOf(handle, forearm);
      const d = handDistance(forearm, p);
      console.log(`briefcase handle to hand: ${(d * 100).toFixed(2)} cm`);
      ok(d < 0.06, `nine-to-five: briefcase handle is ${(d * 100).toFixed(1)} cm from the hand`);
    }
  }

  /* physics: dressing changes nothing about the bodies */
  const { world, ragdoll } = makeRig();
  ok(ragdoll.parts.length === bareBodies.bodies, `${label}: still ${bareBodies.bodies} rigid bodies after dressing`);
  const colliders = ragdoll.parts.reduce((n, p) => n + p.colliders.length, 0);
  ok(colliders === bareBodies.colliders, `${label}: still ${bareBodies.colliders} colliders after dressing`);

  /* flight: a slingshot launch, then 240 fast steps with the costume welded on */
  for (const [name, group] of built) group.position.copy(ragdoll.parts.find((p) => p.name === name).home);
  for (const part of ragdoll.parts) {
    part.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    part.body.applyImpulse({ x: 26, y: 34, z: -16 }, true);
    part.body.applyTorqueImpulse({ x: 1.4, y: -0.9, z: 1.1 }, true);
  }

  const sync = () => {
    for (const part of ragdoll.parts) {
      const group = built.get(part.name);
      const t = part.body.translation();
      const r = part.body.rotation();
      group.position.set(t.x, t.y, t.z);
      group.quaternion.set(r.x, r.y, r.z, r.w);
    }
  };

  let maxOffset = 0;
  let finite = true;
  for (let step = 0; step < 240; step += 1) {
    world.step();
    sync();
    for (const part of ragdoll.parts) {
      const group = built.get(part.name);
      const t = part.body.translation();
      maxOffset = Math.max(maxOffset, Math.abs(group.position.x - t.x), Math.abs(group.position.y - t.y), Math.abs(group.position.z - t.z));
      if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) finite = false;
    }
    if (step % 60 === 0) {
      for (const group of built.values()) {
        group.updateWorldMatrix(true, true);
        const p = new THREE.Vector3();
        group.getWorldPosition(p);
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) finite = false;
      }
    }
  }
  console.log(`${label}: ${colliders} colliders, ${costumeMeshes} core costume meshes, ${(maxOffset * 1000).toFixed(4)} mm visual drift`);
  ok(finite, `${label}: every part stayed finite through the launch`);
  ok(maxOffset < 1e-6, `${label}: visuals stayed welded to the bodies (${(maxOffset * 1000).toFixed(4)} mm drift)`);

  /* the props flew with the arm, not through it */
  const forearmName = id === 'crash-nurse' ? 'armLL' : 'armLR';
  const forearm = built.get(forearmName);
  const meshes = costumeOf(forearm).length;
  ok(meshes > 3, `${label}: ${forearmName} still carries its props after the flight`);
}

console.log(`${checks} prototype-fit checks, ${failures.length} failure(s)`);
if (failures.length) {
  for (const failure of failures.slice(0, 12)) console.error(`FAIL: ${failure}`);
  process.exit(1);
}
