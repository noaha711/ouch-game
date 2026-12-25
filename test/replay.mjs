// Replay recorder and skinned-hero playback checks.
//
// The recorder must keep sampling the real Rapier body transforms, replay must
// accept every valid quaternion (including W = 0 and W < 0), and recorded world
// poses must drive visible skeleton bones correctly through parent transforms.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import {
  createReplayRecorder,
  cleanReplayQuaternion,
  nlerpReplayQuaternion,
} from '../src/replay.js';
import {
  applySkinnedHeroWorldPoses,
  refreshSkinnedHero,
} from '../src/skinnedHero.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
const near = (a, b, m, eps = 1e-5) => {
  assert.ok(Math.abs(a - b) <= eps, `${m}: ${a} vs ${b}`);
  checks += 1;
};

/* ------------------------------------------------ quaternion validity/interp */

// A 180 degree rotation about X has W = 0 and is perfectly valid.
const zeroW = cleanReplayQuaternion({ qx: 1, qy: 0, qz: 0, qw: 0 });
near(zeroW.qx, 1, 'W=0 quaternion keeps its axis');
near(zeroW.qw, 0, 'W=0 quaternion keeps W=0');

// Negative W is the same rotation as the negated positive-W quaternion.
const negW = cleanReplayQuaternion({ qx: -0.5, qy: -0.5, qz: -0.5, qw: -0.5 });
near(negW.qx, -0.5, 'negative-W x kept');
near(negW.qy, -0.5, 'negative-W y kept');
near(negW.qz, -0.5, 'negative-W z kept');
near(negW.qw, -0.5, 'negative-W w kept');
near(Math.hypot(negW.qx, negW.qy, negW.qz, negW.qw), 1, 'negative-W quaternion is unit length');

// An unnormalised quaternion is normalised without forcing W positive.
const unnorm = cleanReplayQuaternion({ qx: 0, qy: 0, qz: -2, qw: -2 });
near(unnorm.qz, -Math.SQRT1_2, 'unnormalised qz');
near(unnorm.qw, -Math.SQRT1_2, 'unnormalised qw stays negative');

// A degenerate quaternion is the only value replaced by identity.
const bad = cleanReplayQuaternion({ qx: 0, qy: 0, qz: 0, qw: 0 });
near(bad.qw, 1, 'zero-length quaternion falls back to identity');
ok(Number.isFinite(bad.qx) && Number.isFinite(bad.qy) && Number.isFinite(bad.qz), 'fallback is finite');

// Interpolating between a positive-W and a negative-W quaternion must stay
// near the real rotations, not jump to identity.
const qa = { qx: 0.2, qy: 0.3, qz: 0.4, qw: 0.842615 };
const qb = { qx: -0.2, qy: -0.3, qz: -0.4, qw: -0.842615 };
const out = { qx: 0, qy: 0, qz: 0, qw: 1 };
nlerpReplayQuaternion(qa, qb, 0.5, out);
cleanReplayQuaternion(out);
near(Math.abs(out.qw), qa.qw, 'same rotation at the far sign', 1e-4);
near(Math.hypot(out.qx, out.qy, out.qz, out.qw), 1, 'interpolated quaternion is unit length');
const half = { qx: 0, qy: 0, qz: 0, qw: 0 };
nlerpReplayQuaternion(
  { qx: 0, qy: 0, qz: 0, qw: 1 },
  { qx: 1, qy: 0, qz: 0, qw: 0 },
  0.5,
  half
);
cleanReplayQuaternion(half);
near(half.qw, Math.SQRT1_2, 'half turn interpolation W');
near(half.qx, Math.SQRT1_2, 'half turn interpolation X');

/* --------------------------------------------------------- recorder sampling */

const recorder = createReplayRecorder();
recorder.begin({ level: 'test', turn: 1 });
const bodyState = {
  t: { x: 1, y: 2, z: 3 },
  // negative W from the first frame
  r: { x: 0, y: 0, z: 0, w: -1 },
};
const target = { name: 'pelvis' };
const applied = [];
let finished = 0;
let restored = 0;
const subject = recorder.watch(
  'part',
  target,
  () => ({ t: bodyState.t, r: bodyState.r }),
  {
    focus: true,
    apply: (mesh, pose) => {
      applied.push({ mesh, p: [pose.px, pose.py, pose.pz], q: [pose.qx, pose.qy, pose.qz, pose.qw] });
    },
    finish: () => { finished += 1; },
    restore: () => { restored += 1; },
  }
);
ok(subject && subject && recorder.clip.focus === subject, 'watched subject is recorded and focused');
// The first tick moves the body off its watch pose, so the clip goes live.
bodyState.t = { x: 1.5, y: 2, z: 3 };
bodyState.r = { x: 0, y: 0, z: 0, w: -1 };
recorder.sample(0.06);
bodyState.t = { x: 4, y: 5, z: 6 };
bodyState.r = { x: 1, y: 0, z: 0, w: 0 };
recorder.sample(0.06);
bodyState.t = { x: 7, y: 8, z: 9 };
bodyState.r = { x: 0, y: 0, z: 0, w: -1 };
recorder.sample(0.06);
const clip = recorder.finish();
ok(clip && clip.frames === 3 && clip.live === 1, 'three moving frames recorded');
const data = clip.subjects[0].data;
near(data[0], 1.5, 'frame 0 x is the Rapier translation');
near(data[1], 2, 'frame 0 y is the Rapier translation');
near(data[2], 3, 'frame 0 z is the Rapier translation');
near(data[6], -1, 'frame 0 keeps negative-W rotation from Rapier');
near(data[7], 4, 'frame 1 x is the new Rapier translation');
near(data[10], 1, 'frame 1 keeps zero-W rotation from Rapier');
near(data[13], 0, 'frame 1 zero-W stays zero');

// A second recorder pass proves a target without apply hooks (legacy path)
// still receives direct mesh transforms through the same data format.
const legacyRec = createReplayRecorder();
legacyRec.begin({ level: 'test', turn: 2 });
const legacyMesh = new THREE.Group();
legacyMesh.name = 'head';
const legacyBody = { t: { x: 7, y: 8, z: 9 }, r: { x: 0, y: 0, z: 0, w: -1 } };
const legacySubject = legacyRec.watch('part', legacyMesh, () => ({ t: legacyBody.t, r: legacyBody.r }));
ok(legacySubject && legacySubject.apply === null, 'legacy watch keeps the direct-mesh path');
legacyBody.t = { x: 7.5, y: 8, z: 9 };
legacyRec.sample(0.06);
legacyBody.t = { x: 10, y: 11, z: 12 };
legacyRec.sample(0.06);
legacyBody.t = { x: 13, y: 14, z: 15 };
legacyRec.sample(0.06);
const legacyClip = legacyRec.finish();
near(legacyClip.subjects[0].data[0], 7.5, 'legacy path still records world translation');

/* ------------------------------------------ skinned hero world -> local bones */

// Fake skeleton: root has a parent transform, and bones are nested so the
// parent-inverse path is tested for both root children and child bones.
const heroParent = new THREE.Group();
heroParent.position.set(12, -4, 6);
heroParent.rotation.set(0.35, -0.7, 0.2);
heroParent.scale.setScalar(1.6);
const root = new THREE.Group();
heroParent.add(root);
const pelvis = new THREE.Bone();
pelvis.name = 'pelvis';
pelvis.position.set(0, 1, 0);
root.add(pelvis);
const torso = new THREE.Bone();
torso.name = 'torso';
torso.position.set(0, 0.8, 0);
pelvis.add(torso);
const restLocal = {
  pelvisP: pelvis.position.clone(),
  pelvisQ: pelvis.quaternion.clone(),
  torsoP: torso.position.clone(),
  torsoQ: torso.quaternion.clone(),
};
let skeletonUpdates = 0;
const hero = {
  root,
  bones: new Map([['pelvis', pelvis], ['torso', torso]]),
  meshes: [{ skeleton: { update() { skeletonUpdates += 1; } } }],
};

// World poses with signs chosen to cover negative W and zero W.
const qPelvis = new THREE.Quaternion(0.3, -0.4, 0.5, -0.7071).normalize();
const qTorso = new THREE.Quaternion(1, 0, 0, 0); // W = 0
const wPelvis = new THREE.Vector3(20, 5, -2);
const wTorso = new THREE.Vector3(20.5, 6.2, -1.4);
applySkinnedHeroWorldPoses(hero, new Map([
  ['pelvis', { x: wPelvis.x, y: wPelvis.y, z: wPelvis.z, qx: qPelvis.x, qy: qPelvis.y, qz: qPelvis.z, qw: qPelvis.w }],
  ['torso', { x: wTorso.x, y: wTorso.y, z: wTorso.z, qx: qTorso.x, qy: qTorso.y, qz: qTorso.z, qw: qTorso.w }],
]));

const gotP = new THREE.Vector3();
const gotQ = new THREE.Quaternion();
pelvis.getWorldPosition(gotP);
pelvis.getWorldQuaternion(gotQ);
near(gotP.x, wPelvis.x, 'nested hero pelvis world x', 1e-4);
near(gotP.y, wPelvis.y, 'nested hero pelvis world y', 1e-4);
near(gotP.z, wPelvis.z, 'nested hero pelvis world z', 1e-4);
ok(Math.abs(gotQ.dot(qPelvis)) > 0.9999, 'pelvis world rotation matches recorded negative-W quaternion');
torso.getWorldPosition(gotP);
torso.getWorldQuaternion(gotQ);
near(gotP.x, wTorso.x, 'nested hero torso world x', 1e-4);
near(gotP.y, wTorso.y, 'nested hero torso world y', 1e-4);
near(gotP.z, wTorso.z, 'nested hero torso world z', 1e-4);
ok(Math.abs(gotQ.dot(qTorso)) > 0.9999, 'torso world rotation matches recorded zero-W quaternion');
ok(skeletonUpdates >= 1, 'skeleton is refreshed after applying replay poses');

// Restoring the saved locals and refreshing puts the original pose back.
pelvis.position.copy(restLocal.pelvisP);
pelvis.quaternion.copy(restLocal.pelvisQ);
torso.position.copy(restLocal.torsoP);
torso.quaternion.copy(restLocal.torsoQ);
refreshSkinnedHero(hero);
// Recompute the parent world matrix after restore.
heroParent.updateMatrixWorld(true);
const wantRestPelvis = new THREE.Vector3(0, 1, 0).applyMatrix4(heroParent.matrixWorld);
pelvis.getWorldPosition(gotP);
near(gotP.x, wantRestPelvis.x, 'restored pelvis world x', 1e-4);
near(gotP.y, wantRestPelvis.y, 'restored pelvis world y', 1e-4);
near(gotP.z, wantRestPelvis.z, 'restored pelvis world z', 1e-4);

/* --------------------------------------------------------------- source wiring */

const mainSrc = readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8');
const replaySrc = readFileSync(path.join(ROOT, 'src', 'replay.js'), 'utf8');
const skinnedSrc = readFileSync(path.join(ROOT, 'src', 'skinnedHero.js'), 'utf8');
ok(/hero\.bones\.get\(part\.name\)/.test(mainSrc), 'recording targets visible skinned bones');
ok(/ragMeshes\.get\(part\.name\)/.test(mainSrc), 'legacy ragMeshes fallback stays in place');
ok(/applySkinnedHeroWorldPoses/.test(mainSrc) && /applySkinnedHeroWorldPoses/.test(skinnedSrc), 'replay applies recorded poses to skinned bones');
ok(/refreshSkinnedHero/.test(mainSrc) && /refreshSkinnedHero/.test(skinnedSrc), 'replay restores and refreshes the skeleton');
ok(!/!\(o\.qw > 0\)/.test(replaySrc), 'replay no longer rejects non-positive W');
ok(/restoreScene\(\)/.test(replaySrc) && /state\.camRestore/.test(replaySrc), 'replay restores scene and camera on close');

console.log(`replay: ${checks} checks passed`);
