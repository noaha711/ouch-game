// Phase 02: launch Viper with the previous model GLB and the new model GLB on
// the same street level, same inputs and same Rapier step, and compare the
// physical trajectory and every skin bone through launch, flight and first impact.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { aimSpeed, aimDirection, launchScale } from '../src/aim.js';
import { bindFlightDetails } from '../src/bindFlightDetails.js';
import { syncSkinnedHero } from '../src/skinnedHero.js';

const OLD = 'files/phase02/before/viper-vale-hero.glb';
const NEW = 'public/models/viper-vale-hero.glb';
const ID = 'viper-vale';

function loadGlb(path) {
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const skin = gltf.skins[0];
  const ibmAcc = gltf.accessors[skin.inverseBindMatrices];
  const ibmView = gltf.bufferViews[ibmAcc.bufferView];
  const ibmOff = binStart + (ibmView.byteOffset || 0) + (ibmAcc.byteOffset || 0);
  const boneInverses = [];
  for (let j = 0; j < ibmAcc.count; j += 1) {
    const arr = [];
    for (let k = 0; k < 16; k += 1) arr.push(buf.readFloatLE(ibmOff + j * 64 + k * 4));
    boneInverses.push(new THREE.Matrix4().fromArray(arr));
  }
  const root = new THREE.Group();
  const bones = new Map();
  const list = [];
  for (const ji of skin.joints) {
    const node = gltf.nodes[ji];
    const bone = new THREE.Bone();
    bone.name = node.name;
    const t = node.translation || [0, 0, 0];
    bone.position.set(t[0], t[1], t[2]);
    root.add(bone);
    bones.set(node.name, bone);
    list.push(bone);
  }
  const skeleton = new THREE.Skeleton(list, boneInverses);
  root.updateMatrixWorld(true);
  const actor = { id: ID, root, bones, skeleton, meshes: [] };
  bindFlightDetails(actor);
  const prim = gltf.meshes[0].primitives[0];
  const triAcc = gltf.accessors[prim.indices];
  const ibmArr = boneInverses.map((m) => m.elements.map((v) => +v.toFixed(6)));
  return { actor, tris: triAcc.count / 3, joints: skin.joints.length, ibm: ibmArr, nodes: skin.joints.map((j) => gltf.nodes[j].name) };
}

const bonePos = (actor, name) => new THREE.Vector3().setFromMatrixPosition(actor.bones.get(name).matrixWorld).toArray();
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const r5 = (v) => v.map((x) => +x.toFixed(5));

async function run(path, label) {
  // seed Math.random so the ragdoll's launch jitter and flail wobble are identical per run
  let seed = 0x5eed1234;
  Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const { actor, tris, joints, ibm, nodes } = loadGlb(path);
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = CONFIG.physics.timestep;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  if (level.reset) level.reset();
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  ragdoll.hold(CONFIG.launch.origin, 0);
  const power = 0.8;
  const speed = aimSpeed(power, launchScale('street'));
  const dir = aimDirection(0, CONFIG.launch.pitchBase);
  const spin = 1.1 + power * 0.9;
  ragdoll.launch(dir, speed, spin);
  const h = CONFIG.physics.timestep;
  const samples = [];
  let prevY = ragdoll.pelvisPos().y, prevVy = 0, firstHit = null;
  const marks = [0, 0.3, 0.6, 1.0, 1.5, 2.0, 2.5, 3.0, 3.6, 4.5, 6.0];
  for (let i = 0; i < Math.round(6.0 / h); i += 1) {
    if (ragdoll.pelvisPos().y > CONFIG.anim.minY) ragdoll.flail(h, i * h);
    ragdoll.clampSpeeds();
    world.step(events);
    ragdoll.clampSpeeds();
    syncSkinnedHero(actor, ragdoll);
    actor.root.updateMatrixWorld(true);
    const t = (i + 1) * h;
    const p = ragdoll.pelvisPos();
    const vy = (p.y - prevY) / h;
    if (!firstHit && t > 0.6 && prevVy < -1.5 && vy > prevVy + 1.0) {
      firstHit = { t: +t.toFixed(3), pelvis: r5([p.x, p.y, p.z]), vyBefore: +prevVy.toFixed(2), vyAfter: +vy.toFixed(2) };
    }
    prevVy = vy; prevY = p.y;
    const mark = marks.find((m) => Math.abs(t - m) < h * 0.5);
    if (mark !== undefined) {
      const bones = {};
      for (const n of ['pelvis', 'torso', 'head', 'footL', 'footR', 'shinL', 'shinR', 'wristL', 'wristR', 'indexR', 'thumbR', 'thighL']) bones[n] = r5(bonePos(actor, n));
      // accessory helper error: foot helper vs shin ankle (local 0,-0.19,0)
      const ankleErr = [];
      for (const side of ['L', 'R']) {
        const shin = actor.bones.get('shin' + side);
        const q = new THREE.Quaternion(); const tp = new THREE.Vector3();
        shin.matrixWorld.decompose(tp, q, new THREE.Vector3());
        const want = new THREE.Vector3(0, -0.19, 0).applyQuaternion(q).add(tp);
        ankleErr.push(+want.distanceTo(new THREE.Vector3().setFromMatrixPosition(actor.bones.get('foot' + side).matrixWorld)).toFixed(4));
      }
      samples.push({ t: mark, pelvis: r5([p.x, p.y, p.z]), bones, ankleErr });
    }
  }
  return { label, file: path, tris, joints, nodes, ibm, samples, firstHit };
}

await RAPIER.init();
mkdirSync('files/phase02', { recursive: true });
const oldRunA = await run(OLD, 'previous-a');
const oldRunB = await run(OLD, 'previous-b');
const newRun = await run(NEW, 'new');
const selfDiff = Math.max(...oldRunA.samples.map((a, i) => dist(a.pelvis, oldRunB.samples[i].pelvis)));
console.log('same-GLB repeat max pelvis diff (m):', selfDiff.toFixed(6));
const oldRun = oldRunA;
let maxBoneDiff = 0, maxPelvisDiff = 0, maxAnkleErrOld = 0, maxAnkleErrNew = 0;
for (let i = 0; i < oldRun.samples.length; i += 1) {
  const a = oldRun.samples[i], b = newRun.samples[i];
  maxPelvisDiff = Math.max(maxPelvisDiff, dist(a.pelvis, b.pelvis));
  for (const k of Object.keys(a.bones)) maxBoneDiff = Math.max(maxBoneDiff, dist(a.bones[k], b.bones[k]));
  maxAnkleErrOld = Math.max(maxAnkleErrOld, ...a.ankleErr);
  maxAnkleErrNew = Math.max(maxAnkleErrNew, ...b.ankleErr);
}
const summary = {
  sameInputs: { level: 'street', power: 0.8, direction: 'straight 0 rad', speed: +aimSpeed(0.8, launchScale('street')).toFixed(4), spin: +(1.1 + 0.8 * 0.9).toFixed(3) },
  previous: { tris: oldRun.tris, joints: oldRun.joints, firstHit: oldRun.firstHit },
  next: { tris: newRun.tris, joints: newRun.joints, firstHit: newRun.firstHit },
  repeatSameGlbMaxPelvisDiffM: selfDiff, maxPelvisDiffM: maxPelvisDiff, maxBoneDiffM: maxBoneDiff,
  sameJointNames: JSON.stringify(oldRun.nodes) === JSON.stringify(newRun.nodes),
  sameBindMatrices: JSON.stringify(oldRun.ibm) === JSON.stringify(newRun.ibm),
  maxAccessoryAnkleErr: { previous: maxAnkleErrOld, next: maxAnkleErrNew },
  samples: newRun.samples.map((s, i) => ({ t: s.t, pelvisPrev: oldRun.samples[i].pelvis, pelvisNext: s.pelvis, ankleErrPrev: oldRun.samples[i].ankleErr, ankleErrNext: s.ankleErr })),
};
writeFileSync('files/phase02/flight-compare.json', JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, samples: summary.samples.length }, null, 1));
