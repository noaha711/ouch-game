// Phase 01 live-physics matrix: real Rapier levels and ragdoll, real GLB
// skeleton data, bindFlightDetails on a fresh actor. Logs the world positions
// of footL/footR/shinL/shinR and the Rapier shins before release, in flight,
// at first impact and in replay (including backwards scrub), and the foot
// error (must stay within 1 cm of the shin ankle at local (0, -0.19, 0)).
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll, PART_DEFS } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { createParkLevel } from '../src/park.js';
import { createThemeParkLevel } from '../src/themepark.js';
import { createDailyLevel } from '../src/dailyArena.js';
import { aimSpeed, aimDirection, launchScale } from '../src/aim.js';
import { CHARACTERS } from '../src/roster.js';
import { bindFlightDetails } from '../src/bindFlightDetails.js';
import { syncSkinnedHero, applySkinnedHeroWorldPoses, refreshSkinnedHero } from '../src/skinnedHero.js';

const OUT = 'files/phase01-release-flyer';
mkdirSync(OUT, { recursive: true });
await RAPIER.init();
const h = CONFIG.physics.timestep;
const DRIVER_NAMES = PART_DEFS.map((p) => p.name);
const ANKLE = new THREE.Vector3(0, -0.19, 0);

function buildActor(id) {
  const file = id === 'noah' ? 'noah-hero.glb' : `${id}-hero.glb`;
  const buf = readFileSync(`public/models/${file}`);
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
  root.name = id + 'Hero';
  const bones = new Map();
  const list = [];
  for (const ji of skin.joints) {
    const node = gltf.nodes[ji];
    const bone = new THREE.Bone();
    bone.name = node.name;
    const t = node.translation || [0, 0, 0];
    bone.position.set(t[0], t[1], t[2]);
    if (node.scale) bone.scale.set(node.scale[0], node.scale[1], node.scale[2]);
    root.add(bone);
    bones.set(node.name, bone);
    list.push(bone);
  }
  const skeleton = new THREE.Skeleton(list, boneInverses);
  root.updateMatrixWorld(true);
  const actor = { id, root, bones, skeleton, meshes: [] };
  bindFlightDetails(actor);
  return actor;
}

const bonePos = (actor, name) => new THREE.Vector3().setFromMatrixPosition(actor.bones.get(name).matrixWorld).toArray();
const rot = (qr, v) => {
  const q = Array.isArray(qr) ? { x: qr[0], y: qr[1], z: qr[2], w: qr[3] } : qr;
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
};
const ankleOf = (pose) => { const r = rot(pose.q, ANKLE); return [pose.t[0] + r.x, pose.t[1] + r.y, pose.t[2] + r.z]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const r4 = (v) => v.map((x) => +x.toFixed(4));

function bodyPoses(ragdoll) {
  const out = {};
  for (const part of ragdoll.parts) {
    const t = part.body.translation(); const q = part.body.rotation();
    out[part.name] = { t: [t.x, t.y, t.z], q: [q.x, q.y, q.z, q.w] };
  }
  return out;
}

function makeWorld(levelId) {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = levelId === 'waterpark' ? createParkLevel(RAPIER, world)
    : levelId === 'themepark' ? createThemeParkLevel(RAPIER, world)
      : levelId === 'daily' ? createDailyLevel(RAPIER, world)
        : createLevel(RAPIER, world);
  if (level.reset) level.reset();
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, events, level, ragdoll };
}

function simulate({ name, levelId, power, flyerId }) {
  const { world, events, ragdoll } = makeWorld(levelId);
  const actor = buildActor(flyerId);
  ragdoll.hold(CONFIG.launch.origin, 0);
  syncSkinnedHero(actor, ragdoll);
  const before = {
    bones: { footL: bonePos(actor, 'footL'), footR: bonePos(actor, 'footR'), shinL: bonePos(actor, 'shinL'), shinR: bonePos(actor, 'shinR') },
    rapier: { shinL: bodyPoses(ragdoll).shinL, shinR: bodyPoses(ragdoll).shinR },
  };
  const scale = launchScale(levelId);
  const speed = aimSpeed(power, scale);
  const dir = aimDirection(0, CONFIG.launch.pitchBase);
  const spin = 1.1 + power * 0.9;
  ragdoll.launch(dir, speed, spin);
  const samples = [];
  const poses = [];
  let prevVy = 0, impactIdx = -1, flightIdx = -1;
  const maxSteps = Math.round(14 / h);
  for (let i = 0; i < maxSteps; i += 1) {
    if (ragdoll.pelvisPos().y > CONFIG.anim.minY) ragdoll.flail(h, i * h);
    ragdoll.clampSpeeds();
    world.step(events);
    ragdoll.clampSpeeds();
    syncSkinnedHero(actor, ragdoll);
    const t = (i + 1) * h;
    if (i % 4 === 0) {
      const bp = bodyPoses(ragdoll);
      const b = { footL: bonePos(actor, 'footL'), footR: bonePos(actor, 'footR'), shinL: bonePos(actor, 'shinL'), shinR: bonePos(actor, 'shinR') };
      poses.push(bp);
      const eL = dist(b.footL, ankleOf(bp.shinL));
      const eR = dist(b.footR, ankleOf(bp.shinR));
      const vy = b.shinL ? (bp.pelvis.t[1] - (samples.length ? samples[samples.length - 1].pelvisY : bp.pelvis.t[1])) / (4 * h) : 0;
      samples.push({ t: +t.toFixed(3), footL: b.footL, footR: b.footR, shinL: b.shinL, shinR: b.shinR, rapierShinL: bp.shinL, rapierShinR: bp.shinR, eL, eR, pelvisY: bp.pelvis.t[1] });
      if (flightIdx < 0 && t >= 0.35) flightIdx = samples.length - 1;
      if (impactIdx < 0 && t > 0.6 && prevVy < -1.5 && vy > prevVy + 1.2) impactIdx = samples.length - 1;
      prevVy = vy;
    }
  }
  const maxErr = samples.reduce((m, s) => Math.max(m, s.eL, s.eR), 0);
  // replay playback through the real recorder/hooks path: world poses in, bones out
  const replayTimes = [impactIdx >= 0 ? samples[impactIdx].t : 2.5, samples[flightIdx] ? samples[flightIdx].t : 0.35, samples[2] ? samples[2].t : 0.1, 0];
  const replay = replayTimes.map((t) => {
    const idx = Math.max(0, samples.findIndex((s) => s.t >= t));
    const bp = poses[idx];
    const worldPoses = new Map(Object.entries(bp).map(([k, v]) => [k, { x: v.t[0], y: v.t[1], z: v.t[2], qx: v.q[0], qy: v.q[1], qz: v.q[2], qw: v.q[3] }]));
    applySkinnedHeroWorldPoses(actor, worldPoses);
    const b = { footL: bonePos(actor, 'footL'), footR: bonePos(actor, 'footR'), shinL: bonePos(actor, 'shinL'), shinR: bonePos(actor, 'shinR') };
    return { t: samples[idx].t, footL: b.footL, footR: b.footR, shinL: b.shinL, shinR: b.shinR, eL: dist(b.footL, ankleOf(bp.shinL)), eR: dist(b.footR, ankleOf(bp.shinR)) };
  });
  refreshSkinnedHero(actor);
  syncSkinnedHero(actor, ragdoll);
  const restored = { eL: dist(bonePos(actor, 'footL'), ankleOf(bodyPoses(ragdoll).shinL)), eR: dist(bonePos(actor, 'footR'), ankleOf(bodyPoses(ragdoll).shinR)) };
  const at = (s) => s ? { t: s.t, footL: r4(s.footL), footR: r4(s.footR), shinL: r4(s.shinL), shinR: r4(s.shinR), rapierShinL: { t: r4(s.rapierShinL.t), q: r4(s.rapierShinL.q) }, rapierShinR: { t: r4(s.rapierShinR.t), q: r4(s.rapierShinR.q) }, eL: s.eL, eR: s.eR } : null;
  const flight = samples[flightIdx >= 0 ? flightIdx : Math.min(3, samples.length - 1)];
  const impact = samples[impactIdx >= 0 ? impactIdx : samples.length - 1];
  const row = {
    name, levelId, power, flyerId, helpersBound: actor.flightDetailCount,
    samples: samples.length, maxFootErrM: maxErr, impactFound: impactIdx >= 0,
    before: { bones: { footL: r4(before.bones.footL), footR: r4(before.bones.footR), shinL: r4(before.bones.shinL), shinR: r4(before.bones.shinR) }, rapier: { shinL: { t: r4(before.rapier.shinL.t), q: r4(before.rapier.shinL.q) }, shinR: { t: r4(before.rapier.shinR.t), q: r4(before.rapier.shinR.q) } } },
    flight: at(flight), impact: at(impact),
    replay: replay.map((x) => ({ t: x.t, footL: r4(x.footL), footR: r4(x.footR), shinL: r4(x.shinL), shinR: r4(x.shinR), eL: x.eL, eR: x.eR })),
    restored,
  };
  return row;
}

const rows = [];
const modes = [
  { name: 'urban-1', levelId: 'downtown', power: 0.01, flyerId: 'noah' },
  { name: 'urban-15', levelId: 'downtown', power: 0.15, flyerId: 'noah' },
  { name: 'urban-60', levelId: 'downtown', power: 0.60, flyerId: 'noah' },
  { name: 'urban-100', levelId: 'downtown', power: 1.00, flyerId: 'noah' },
  { name: 'splash-1', levelId: 'waterpark', power: 0.01, flyerId: 'crash-nurse' },
  { name: 'splash-15', levelId: 'waterpark', power: 0.15, flyerId: 'crash-nurse' },
  { name: 'splash-60', levelId: 'waterpark', power: 0.60, flyerId: 'crash-nurse' },
  { name: 'splash-100', levelId: 'waterpark', power: 1.00, flyerId: 'crash-nurse' },
  { name: 'theme-1', levelId: 'themepark', power: 0.01, flyerId: 'chrome-reaper' },
  { name: 'theme-15', levelId: 'themepark', power: 0.15, flyerId: 'chrome-reaper' },
  { name: 'theme-60', levelId: 'themepark', power: 0.60, flyerId: 'chrome-reaper' },
  { name: 'theme-100', levelId: 'themepark', power: 1.00, flyerId: 'chrome-reaper' },
  { name: 'daily-60', levelId: 'daily', power: 0.60, flyerId: 'noah' },
  { name: 'challenge-human-bowling-60', levelId: 'downtown', power: 0.60, flyerId: 'noah' },
];
for (const m of modes) {
  const row = simulate(m);
  rows.push(row);
  console.log(`${m.name.padEnd(30)} max foot err ${(row.maxFootErrM * 100).toFixed(5)} cm  samples ${row.samples}  impact ${row.impactFound}`);
}
const flyerRows = [];
for (const c of CHARACTERS) {
  const row = simulate({ name: `flyer-${c.id}`, levelId: 'downtown', power: 0.6, flyerId: c.id });
  flyerRows.push({ flyerId: c.id, helpersBound: row.helpersBound, maxFootErrM: row.maxFootErrM, replayMaxErrM: row.replay.reduce((m, r) => Math.max(m, r.eL, r.eR), 0), restoredMaxErrM: Math.max(row.restored.eL, row.restored.eR), samples: row.samples });
  console.log(`flyer ${c.id.padEnd(22)} helpers ${String(row.helpersBound).padStart(2)}  foot err ${(row.maxFootErrM * 100).toFixed(5)} cm  replay ${(flyerRows[flyerRows.length - 1].replayMaxErrM * 100).toFixed(5)} cm`);
}
writeFileSync(`${OUT}/logs.json`, JSON.stringify({ generatedBy: 'tools/phase01_flyer_matrix.mjs', modes: rows, flyers: flyerRows }, null, 2));
const worst = Math.max(...rows.map((r) => r.maxFootErrM), ...flyerRows.map((r) => r.maxFootErrM));
console.log(`worst foot error over ${rows.length + flyerRows.length} runs: ${(worst * 100).toFixed(6)} cm`);
