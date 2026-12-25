// Phase 4 roster geometry: every playable flyer must use the same eleven-body
// visual hierarchy, face +Z, stay finite and stay inside a sensible triangle
// budget. Human flyers rest without body seams; Bonehead is checked as the
// intentional skeleton exception.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { CHARACTERS } from '../src/characterCatalog.js';
import { createRagdoll } from '../src/ragdoll.js';
import { buildNoah, buildFlyer } from '../src/noahModel.js';
import { dressCharacter } from '../src/costume.js';
import { flattenCharacter } from '../src/mergeCharacter.js';

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = CONFIG.physics.timestep;
const rig = createRagdoll(RAPIER, world, CONFIG);
const parts = new Map(rig.parts.map((p) => [p.name, p]));
const PART_NAMES = [...parts.keys()];

let checks = 0;
const failures = [];
function ok(cond, message) {
  checks += 1;
  if (!cond) failures.push(message);
}

function build(character) {
  const out = character.id === 'noah' ? buildNoah(rig.parts) : buildFlyer(rig.parts, character);
  return out;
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

function setHome(model) {
  for (const [name, group] of model) {
    const p = parts.get(name);
    group.position.set(p.home.x, p.home.y, p.home.z);
    group.quaternion.identity();
    group.scale.set(1, 1, 1);
  }
  for (const group of model.values()) group.updateWorldMatrix(true, true);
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

for (const character of CHARACTERS) {
  const model = build(character);
  ok(model.size === 11, `${character.id}: builds all eleven bodies (${model.size})`);
  for (const name of PART_NAMES) {
    const group = model.get(name);
    ok(!!group && group.isGroup, `${character.id}: ${name} is a group`);
    ok(group.children.length === 1 && group.children[0].isGroup,
      `${character.id}: ${name} has one stage`);
    let meshCount = 0;
    group.traverse((o) => {
      ok(!o.isRigidBody && !o.body && !o.collider, `${character.id}: ${name} has no physics object`);
      if (!o.isMesh) return;
      meshCount += 1;
      const pos = o.geometry.attributes.position;
      ok(pos && pos.count > 0, `${character.id}: ${name} mesh has vertices`);
      for (let i = 0; i < pos.count; i += 1) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          ok(false, `${character.id}: ${name} has a non-finite vertex`);
          break;
        }
      }
    });
    ok(meshCount > 0, `${character.id}: ${name} is not empty`);
  }

  const head = bounds(model.get('head'));
  ok(head.max.z > 0.09, `${character.id}: head faces +Z (max z ${head.max.z.toFixed(3)})`);
  ok(head.min.z < -0.05, `${character.id}: head has a back volume`);

  let triangles = 0;
  let meshes = 0;
  for (const group of model.values()) {
    group.traverse((o) => {
      if (!o.isMesh) return;
      meshes += 1;
      triangles += o.geometry.attributes.position.count / 3;
    });
  }
  ok(triangles < 250000, `${character.id}: ${Math.round(triangles)} triangles stays under 250k`);
  ok(meshes > 8, `${character.id}: ${meshes} body draw meshes`);

  if (character.id !== 'bonehead') {
    setHome(model);
    let worst = 0;
    for (const [a, b] of CHAIN) {
      const gap = aabbGap(bounds(model.get(a)), bounds(model.get(b)));
      worst = Math.max(worst, gap);
      ok(gap < 0.021, `${character.id}: ${a}-${b} rest gap ${(gap * 100).toFixed(1)} cm`);
    }
    ok(worst < 0.021, `${character.id}: worst rest seam ${(worst * 100).toFixed(1)} cm`);
  }

  // The costume must attach to the stage groups and survive the same flatten
  // path gameplay uses.
  // Volume 2 flyers carry their clothing in the supplied GLB (costume: []),
  // so only procedural flyers with listed costume pieces gain torso detail.
  if (character.id !== 'noah' && (character.costume || []).length > 0) {
    dressCharacter(model, character);
    const dressed = model.get('torso');
    let costumeMeshes = 0;
    dressed.traverse((o) => { if (o.isMesh) costumeMeshes += 1; });
    ok(costumeMeshes > 1, `${character.id}: costume adds torso detail`);
  }
  flattenCharacter(model);
  ok(model.size === 11, `${character.id}: flatten keeps eleven bodies`);
  for (const group of model.values()) {
    let mergedMeshes = 0;
    group.traverse((o) => { if (o.isMesh) mergedMeshes += 1; });
    ok(mergedMeshes > 0, `${character.id}: flatten leaves visible geometry`);
    ok(mergedMeshes < 30, `${character.id}: flatten keeps draw meshes bounded`);
  }
}

if (failures.length) {
  console.error(`flyers: ${failures.length} failed of ${checks}`);
  for (const failure of failures.slice(0, 40)) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`flyers: ${checks} checks passed`);
