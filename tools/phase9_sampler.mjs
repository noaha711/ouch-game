// Phase 9 — 60 Hz routine sampler.
// Samples every full performance from the real solver/controller and records
// local joint transforms, bounds, plant windows, prop tips and special checks.
// Output: files/phase9-release-check/sample-metrics.json + sampling-summary.md
import * as THREE from 'three';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  PERFORMANCE_IDS, getPerformance, performancePoseAt, idlePoseFor,
  createPerformanceController, performanceDuration,
} from '../src/flyerPerformance.js';
import {
  solvePose, restPose, applyPerformancePose, PIVOT, HELPER_REST, DRIVER_BONES,
  LEG_LEN, ARM_LEN,
} from '../src/flyerPerformanceSolver.js';
import { PERFORMANCE_ENVELOPES } from '../src/performanceEnvelopes.js';
import { inspectGlb, ROOT } from './phase9_lib.mjs';

const OUT = path.join(ROOT, 'files', 'phase9-release-check');
mkdirSync(OUT, { recursive: true });
const DT = 1 / 60;
const FLOOR = -0.96;

const BIND = {
  pelvis: new THREE.Vector3(0, 0, 0), torso: new THREE.Vector3(0, 0.3, 0), head: new THREE.Vector3(0, 0.61, 0),
  armUL: new THREE.Vector3(0.25, 0.28, 0), armLL: new THREE.Vector3(0.25, -0.01, 0),
  armUR: new THREE.Vector3(-0.25, 0.28, 0), armLR: new THREE.Vector3(-0.25, -0.01, 0),
  thighL: new THREE.Vector3(0.11, -0.29, 0), shinL: new THREE.Vector3(0.11, -0.67, 0),
  thighR: new THREE.Vector3(-0.11, -0.29, 0), shinR: new THREE.Vector3(-0.11, -0.67, 0),
};
const HELPER_SETS = {
  noah: ['footL', 'footR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR'],
  'riot-rex': ['footL', 'footR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR'],
  'captain-catastrophe': ['footL', 'footR', 'wristL', 'wristR'],
  bonehead: ['footL', 'footR', 'jaw', 'bowtie'],
  'nine-to-five': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'tie'],
  'vacation-disaster': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR'],
  castaway: ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR'],
  'crash-nurse': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'mark1L', 'mark2L'],
  'dusty-drifter': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'pack'],
  'jack-crash': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'radio'],
  'viper-vale': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR'],
  'jungle-jinx': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'map', 'mapFoldL', 'mapFoldR', 'beads'],
  'emerald-ace': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'shield', 'sword'],
  'midnight-mercy': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'coatL', 'coatR', 'watch'],
  throttle: ['footL', 'footR', 'wristL', 'wristR', 'latch'],
  'chrome-reaper': ['footL', 'footR', 'wristL', 'wristR', 'pistonL', 'pistonR', 'eyeL', 'eyeR', 'centerEye', 'crate'],
};
const GROUNDED = {
  noah: [[0, 2.5]], 'riot-rex': [[0, 0.6], [1.52, 3.3]], 'captain-catastrophe': [[0.42, 2.9]],
  bonehead: [[0, 3.0]], 'nine-to-five': [[0, 3.6]], 'vacation-disaster': [[0, 0.68], [0.9, 1.02], [1.24, 3.6]],
  castaway: [[0, 0.6], [0.94, 1.0], [1.38, 3.6]], 'crash-nurse': [[0, 3.6]], 'dusty-drifter': [[0, 3.6]],
  'jack-crash': [[0, 0.98], [1.2, 2.54], [2.8, 3.6]], 'viper-vale': [[0, 0.98], [2.72, 3.6]],
  'jungle-jinx': [[0, 1.1], [1.3, 3.2], [3.4, 3.6]], 'emerald-ace': [[0, 0.43], [1.45, 3.6]],
  'midnight-mercy': [[0, 3.6]], throttle: [[0, 3.6]], 'chrome-reaper': [[0, 3.6]],
};
const CONSTRAINED = {
  castaway: 'Left arm/forearm stays in the plaster sling for the whole clip (intentional constraint); right arm and both legs are free.',
};

const DRIVER_TIP = {
  pelvis: PIVOT.waist, torso: PIVOT.waist, head: PIVOT.neck,
  armUL: PIVOT.elbowL, armLL: PIVOT.wristL, armUR: PIVOT.elbowR, armLR: PIVOT.wristR,
  thighL: PIVOT.kneeL, thighR: PIVOT.kneeR, shinL: PIVOT.ankleL, shinR: PIVOT.ankleR,
};

function makeHero(id) {
  const root = new THREE.Group();
  const bones = new Map();
  for (const name of [...DRIVER_BONES, ...HELPER_SETS[id]]) {
    const bone = new THREE.Group();
    bone.name = name;
    const bind = HELPER_REST[name] || BIND[name];
    bone.position.copy(bind);
    root.add(bone);
    bones.set(name, bone);
  }
  return { id, root, bones, meshes: [] };
}

function bindOf(name) {
  return HELPER_REST[name] || BIND[name] || DRIVER_TIP[name] || PIVOT[name] || new THREE.Vector3();
}
function allFinite(v) { return Number.isFinite(v); }
function matrixFinite(m) { return m.elements.every(Number.isFinite); }
function median(arr) { const a = [...arr].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; }

const results = [];
for (const id of PERFORMANCE_IDS) {
  const def = getPerformance(id);
  const glb = inspectGlb(id);
  const dur = def.duration;
  const helperSet = HELPER_SETS[id];
  const boneNames = [...DRIVER_BONES, ...helperSet];

  /* ---------- direct 60 Hz clip sample ---------- */
  const frames = [];
  const minOrigin = new THREE.Vector3(1e9, 1e9, 1e9);
  const maxOrigin = new THREE.Vector3(-1e9, -1e9, -1e9);
  let nonFinitePoses = 0, nonFiniteMatrices = 0, nonFiniteChannels = 0;
  let maxLenErr = 0, maxScaleErr = 0, soleMin = 9, jointMin = 9;
  let localMoved = {};
  const prevLocal = new Map();
  const propTips = {};
  for (const [name, sock] of Object.entries(def.propSockets || {})) {
    propTips[name] = { bone: sock.bone, points: [], maxTravel: 0, relativeDrift: 0 };
  }

  for (let i = 0; i * DT <= dur + 1e-9; i += 1) {
    const t = Math.min(dur, i * DT);
    const pose = performancePoseAt(id, t);
    const M = solvePose(pose);
    let poseBad = 0;
    for (const [k, v] of Object.entries(pose)) {
      if (typeof v === 'number' && !allFinite(v)) poseBad += 1;
      if (typeof v === 'number' && /^(px|py|pz|prx|pry|prz|trx|try|trz|hrx|hry|hrz|hand[LR][xyz]|elbow[LR][xyz]|f[LR][xylzp]|f[LR]air|crateScale|crate[XYZ]|eye[LR]|centerEye|glow|mapFoldL|mapFoldR)$/.test(k) && !Number.isFinite(v)) nonFiniteChannels += 1;
    }
    if (poseBad) nonFinitePoses += 1;
    let frameBad = 0;
    for (const name of boneNames) {
      const A = M.get(name);
      if (!A || !matrixFinite(A)) { frameBad += 1; continue; }
      if (name.startsWith('mark')) continue;
      const orig = bindOf(name).clone().applyMatrix4(A);
      if (![orig.x, orig.y, orig.z].every(Number.isFinite)) { frameBad += 1; continue; }
      minOrigin.min(orig); maxOrigin.max(orig);
      jointMin = Math.min(jointMin, orig.y);
      // local transform written to the hero bone = A * T(bind)
      const local = A.clone().multiply(new THREE.Matrix4().makeTranslation(bindOf(name).x, bindOf(name).y, bindOf(name).z));
      if (!matrixFinite(local)) nonFiniteMatrices += 1;
      const q = new THREE.Quaternion().setFromRotationMatrix(local);
      const s = new THREE.Vector3().setFromMatrixScale(local);
      if (DRIVER_BONES.includes(name)) maxScaleErr = Math.max(maxScaleErr, Math.abs(s.x - 1), Math.abs(s.y - 1), Math.abs(s.z - 1));
      if (prevLocal.has(name)) {
        if (q.angleTo(prevLocal.get(name)) > 1e-4) localMoved[name] = (localMoved[name] || 0) + 1;
      }
      prevLocal.set(name, q);
    }
    if (frameBad) nonFiniteMatrices += frameBad;

    for (const side of ['L', 'R']) {
      const hip = (side === 'L' ? PIVOT.hipL : PIVOT.hipR).clone().applyMatrix4(M.get('pelvis'));
      const knee = (side === 'L' ? PIVOT.kneeL : PIVOT.kneeR).clone().applyMatrix4(M.get('thigh' + side));
      const ankle = (side === 'L' ? PIVOT.ankleL : PIVOT.ankleR).clone().applyMatrix4(M.get('shin' + side));
      maxLenErr = Math.max(maxLenErr, Math.abs(hip.distanceTo(knee) - LEG_LEN.thigh), Math.abs(knee.distanceTo(ankle) - LEG_LEN.shin));
      const sh = (side === 'L' ? PIVOT.shoulderL : PIVOT.shoulderR).clone().applyMatrix4(M.get('torso'));
      const el = (side === 'L' ? PIVOT.elbowL : PIVOT.elbowR).clone().applyMatrix4(M.get('armU' + side));
      const wr = new THREE.Vector3(side === 'L' ? 0.247 : -0.247, -0.235, 0.005).applyMatrix4(M.get('armL' + side));
      maxLenErr = Math.max(maxLenErr, Math.abs(sh.distanceTo(el) - ARM_LEN.upper), Math.abs(el.distanceTo(wr) - ARM_LEN.lower));
      const foot = M.get('foot' + side);
      for (const pt of [side === 'L' ? PIVOT.heelL : PIVOT.heelR, side === 'L' ? PIVOT.toeL : PIVOT.toeR]) {
        soleMin = Math.min(soleMin, pt.clone().applyMatrix4(foot).y);
      }
    }
    for (const [name, rec] of Object.entries(propTips)) {
      const sock = def.propSockets[name];
      if (sock.tipBind) {
        rec.points.push(new THREE.Vector3(...sock.tipBind).applyMatrix4(M.get(sock.bone)));
      } else if (sock.handleBind) {
        rec.points.push(new THREE.Vector3(...sock.handleBind).applyMatrix4(M.get(sock.bone)));
      } else {
        const p = bindOf(sock.bone).clone().applyMatrix4(M.get(sock.bone));
        rec.points.push(p);
      }
    }
    // strapped gear relative to torso: shield/sword attachment should not drift
    if (id === 'emerald-ace') {
      const torsoInv = M.get('torso').clone().invert();
      for (const nm of ['shield', 'sword']) {
        const local = PIVOT[nm].clone().applyMatrix4(M.get(nm)).applyMatrix4(torsoInv);
        propTips[nm].relLocal = propTips[nm].relLocal || local.clone();
        propTips[nm].relativeDrift = Math.max(propTips[nm].relativeDrift, local.distanceTo(propTips[nm].relLocal));
      }
    }
    frames.push({ t, pose, M });
  }

  // prop tip travel
  for (const [name, rec] of Object.entries(propTips)) {
    if (!rec.points.length) continue;
    const base = rec.points[0];
    for (const p of rec.points) rec.maxTravel = Math.max(rec.maxTravel, p.distanceTo(base));
    const xs = rec.points.map((p) => p.x), ys = rec.points.map((p) => p.y), zs = rec.points.map((p) => p.z);
    rec.range = { x: +(Math.max(...xs) - Math.min(...xs)).toFixed(3), y: +(Math.max(...ys) - Math.min(...ys)).toFixed(3), z: +(Math.max(...zs) - Math.min(...zs)).toFixed(3) };
    rec.maxTravel = +rec.maxTravel.toFixed(4);
    rec.relativeDrift = +rec.relativeDrift.toFixed(5);
    delete rec.points; delete rec.relLocal;
  }

  /* ---------- authored plant windows: no foot slide ---------- */
  const plants = [];
  let worstSlide = 0;
  for (const [a, b] of GROUNDED[id]) {
    for (const side of ['L', 'R']) {
      let segBase = null;
      let segMax = 0, segAt = null, groundedFrames = 0;
      for (let t = a; t <= b + 1e-9; t += DT) {
        const M = solvePose(performancePoseAt(id, Math.min(t, b)));
        const foot = M.get('foot' + side);
        const ankle = (side === 'L' ? PIVOT.ankleL : PIVOT.ankleR).clone().applyMatrix4(foot);
        if (ankle.y < -0.862) {
          groundedFrames += 1;
          const heel = (side === 'L' ? PIVOT.heelL : PIVOT.heelR).clone().applyMatrix4(foot);
          if (!segBase) segBase = heel.clone();
          const d = Math.hypot(heel.x - segBase.x, heel.z - segBase.z);
          if (d > segMax) { segMax = d; segAt = t; }
        } else { segBase = null; }
      }
      worstSlide = Math.max(worstSlide, segMax);
      plants.push({ window: [a, b], foot: side, groundedFrames, maxHeelDrift: +segMax.toFixed(4), at: segAt === null ? null : +segAt.toFixed(2) });
    }
  }

  /* ---------- controller: smooth entry, finish and return to idle ---------- */
  const hero = makeHero(id);
  const c = createPerformanceController(hero, id, {});
  c.play('phase9');
  const limit = c.duration + 0.34 + 0.2;
  let ct = 0, maxJump = 0, prevPose = { ...c.pose }, cFrames = 0, cNonFinite = 0;
  let settleEndPose = null, settleTime = 0;
  const phaseAt = {};
  while (ct < limit) {
    c.update(DT);
    ct += DT;
    cFrames += 1;
    if (Object.values(c.pose).some((v) => typeof v === 'number' && !Number.isFinite(v))) cNonFinite += 1;
    for (const [k, v] of Object.entries(c.pose)) {
      if (typeof v !== 'number') continue;
      if (k === 'prx') continue;
      if (/^f[LR]_/.test(k)) continue;
      if (/^f[LR](x|l|z|p|y|air)$/.test(k)) continue;
      maxJump = Math.max(maxJump, Math.abs((v ?? 0) - (prevPose[k] ?? 0)));
    }
    prevPose = { ...c.pose };
    if (!phaseAt[c.phase]) phaseAt[c.phase] = +ct.toFixed(2);
    if (c.phase === 'idle' && settleEndPose === null && ct > c.duration) { settleEndPose = { ...c.pose }; settleTime = ct; }
  }
  const idleNow = c.idlePose();
  let settleDiff = 0;
  for (const k of Object.keys(idleNow)) settleDiff = Math.max(settleDiff, Math.abs((c.pose[k] ?? 0) - (idleNow[k] ?? 0)));
  // local transforms at 60 Hz from the controller's actual bone output
  let controllerLocalMoved = 0;
  const lastMoved = new Map();
  for (const [name, bone] of hero.bones) {
    const q = bone.quaternion;
    if (lastMoved.has(name) && q.angleTo(lastMoved.get(name)) > 1e-5) controllerLocalMoved += 1;
    lastMoved.set(name, q);
  }

  const env = PERFORMANCE_ENVELOPES[id] || def.envelope;
  const jointBounds = {
    xMin: +minOrigin.x.toFixed(4), xMax: +maxOrigin.x.toFixed(4),
    yMin: +minOrigin.y.toFixed(4), yMax: +maxOrigin.y.toFixed(4),
    zMin: +minOrigin.z.toFixed(4), zMax: +maxOrigin.z.toFixed(4),
  };

  /* ---------- special checks ---------- */
  const special = {};
  if (id === 'riot-rex') {
    const tuck = frames.find((f) => Math.abs(f.t - 1.05) < DT * 0.6);
    const land = frames.find((f) => Math.abs(f.t - 1.6) < DT * 0.6);
    const shoulderGap = [];
    for (const f of frames) {
      for (const side of ['L', 'R']) {
        const sb = side === 'L' ? PIVOT.shoulderL : PIVOT.shoulderR;
        const a = sb.clone().applyMatrix4(f.M.get('torso'));
        const b = sb.clone().applyMatrix4(f.M.get('armU' + side));
        shoulderGap.push(a.distanceTo(b));
      }
    }
    const minSoleAt = (f) => Math.min(...['L', 'R'].flatMap((side) => [side === 'L' ? PIVOT.heelL : PIVOT.heelR, side === 'L' ? PIVOT.toeL : PIVOT.toeR].map((pt) => pt.clone().applyMatrix4(f.M.get('foot' + side)).y)));
    special.rex = {
      tuckAt: 1.05, tuckPelvisY: +tuck.pose.py.toFixed(3), tuckTorsoPitch: +tuck.pose.prx.toFixed(3),
      tuckMinSoleY: +minSoleAt(tuck).toFixed(3), tuckAirborne: minSoleAt(tuck) > FLOOR + 0.15,
      landingAt: 1.6, landingMinSoleY: +minSoleAt(land).toFixed(3), landingGrounded: minSoleAt(land) < FLOOR + 0.05,
      maxShoulderSocketGap: +Math.max(...shoulderGap).toFixed(6),
      sideViewTuck: 'pelvis horizontal, knees tucked, sole clear of floor',
    };
  }
  if (id === 'captain-catastrophe') {
    let minHead = 9, maxMid = 0;
    for (const f of frames) {
      const W = f.M.get('wristR');
      const wrist = new THREE.Vector3(-0.247, -0.155, 0).applyMatrix4(W);
      const tip = new THREE.Vector3(-0.238, -0.792, 0.020).applyMatrix4(W);
      const palm = new THREE.Vector3(-0.247, -0.235, 0.005).applyMatrix4(W);
      const axis = tip.clone().sub(wrist).normalize();
      const off = palm.clone().sub(wrist);
      maxMid = Math.max(maxMid, off.clone().sub(axis.clone().multiplyScalar(off.dot(axis))).length());
      const head = new THREE.Vector3(0, 0.62, 0.02).applyMatrix4(f.M.get('head'));
      for (let i = 0; i <= 10; i += 1) minHead = Math.min(minHead, wrist.clone().lerp(tip, i / 10).distanceTo(head));
    }
    special.captain = { bladeMaxAxisOffset: +maxMid.toFixed(4), bladeMinHeadDistance: +minHead.toFixed(4), bladeTipTravel: propTips.rapier.maxTravel };
  }
  if (id === 'bonehead') {
    const relAngle = (t, child, parent) => {
      const M = solvePose(performancePoseAt(id, t));
      const qa = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(M.get(child)));
      const qb = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(M.get(parent)));
      return qa.angleTo(qb);
    };
    special.bonehead = {
      jawOpenAt158Rad: +relAngle(1.58, 'jaw', 'head').toFixed(3),
      jawClosedAt19Rad: +relAngle(1.9, 'jaw', 'head').toFixed(3),
      bowtieRockAt072Rad: +relAngle(0.72, 'bowtie', 'torso').toFixed(3),
      torsoWeightedVertices: glb.boneVertexCounts.torso || 0,
      jawWeightedVertices: glb.boneVertexCounts.jaw || 0,
      ribCageFollowsTorso: (glb.boneVertexCounts.torso || 0) > 0,
      jawHelperPresent: glb.helperBones.includes('jaw'),
    };
  }
  if (id === 'chrome-reaper') {
    const at = (t) => performancePoseAt(id, t);
    const eyeTravel = { eyeL: [], eyeR: [], centerEye: [] };
    let crateVisibleFrames = 0, crateFirst = null, crateLast = null;
    for (const f of frames) {
      for (const k of Object.keys(eyeTravel)) eyeTravel[k].push(f.pose[k] || 0);
      if ((f.pose.crateScale || 0) > 0.01) { crateVisibleFrames += 1; if (crateFirst === null) crateFirst = f.t; crateLast = f.t; }
    }
    let crateOn = null, crateOff = null;
    for (let t = 0; t <= dur; t += DT) { if (at(t).crateScale > 0.01 && crateOn === null) crateOn = t; if (crateOn !== null && at(t).crateScale > 0.01) crateOff = t; }
    special.chrome = {
      glowAt030: +at(0.30).glow.toFixed(3), eyeLAt046: +at(0.46).eyeL.toFixed(3),
      eyeRAt064: +at(0.64).eyeR.toFixed(3), centerEyeAt095: +at(0.95).centerEye.toFixed(3),
      emissiveMaterial: glb.hasEmissive, emissiveTextureIndex: glb.materials.find((m) => m.emissiveTexture !== null)?.emissiveTexture ?? null,
      textures: glb.textures.length, crateVisibleSeconds: [+(crateFirst ?? 0).toFixed(2), +(crateLast ?? 0).toFixed(2)],
      crateScaleIdle: +idlePoseFor(id, 0).crateScale.toFixed(4),
      eyeHelpersPresent: ['eyeL', 'eyeR', 'centerEye'].every((b) => glb.helperBones.includes(b)),
    };
    // runtime glow drive on a mock imported-style emissive material
    const mockMat = { emissiveMap: {}, emissiveIntensity: 0 };
    const mockHero = makeHero(id); mockHero.meshes.push({ material: mockMat, skeleton: null });
    applyPerformancePose(mockHero, performancePoseAt(id, 0.2)); const dimI = mockMat.emissiveIntensity;
    applyPerformancePose(mockHero, performancePoseAt(id, 2.2)); const litI = mockMat.emissiveIntensity;
    applyPerformancePose(mockHero, idlePoseFor(id, 0)); const idleI = mockMat.emissiveIntensity;
    special.chrome.emissiveIntensity = { dim: +dimI.toFixed(3), lit: +litI.toFixed(3), idle: +idleI.toFixed(3) };
    special.chrome.crateCollapsedAfterIdle = mockHero.bones.get('crate').scale.x < 0.01;
  }
  if (id === 'castaway') {
    const leftHands = frames.map((f) => f.pose.handLx + f.pose.handLy + f.pose.handLz);
    const leftElbows = frames.map((f) => f.pose.elbowLx + f.pose.elbowLy + f.pose.elbowLz);
    special.castaway = {
      constrainedLimb: 'left arm in plaster sling',
      leftHandChannelRange: +(Math.max(...leftHands) - Math.min(...leftHands)).toFixed(4),
      leftElbowChannelRange: +(Math.max(...leftElbows) - Math.min(...leftElbows)).toFixed(4),
      rightArmTravel: +propTips.sling.maxTravel.toFixed(4),
      rightThumbFistAt262: (() => { const M = solvePose(performancePoseAt(id, 2.62)); const base = new THREE.Vector3(-0.229, -0.176, 0.029).applyMatrix4(M.get('thumbR')); const tip = new THREE.Vector3(-0.218, -0.244, 0.045).applyMatrix4(M.get('thumbR')); return +tip.clone().sub(base).normalize().y.toFixed(3); })(),
    };
  }
  if (id === 'viper-vale') {
    let palmDrift = 0, prev = null;
    for (let t = 1.8; t <= 2.02; t += DT) {
      const M = solvePose(performancePoseAt(id, t));
      const palm = new THREE.Vector3(-0.247, -0.235, 0.005).applyMatrix4(M.get('wristR'));
      if (prev) palmDrift = Math.max(palmDrift, palm.distanceTo(prev));
      prev = palm;
    }
    special.viper = { palmDriftAtCrouch: +palmDrift.toFixed(5) };
  }
  if (id === 'jungle-jinx') {
    special.jinx = {
      mapTipTravel: propTips.map.maxTravel, beadsTravel: propTips.beads.maxTravel,
      mapFoldRange: +(Math.max(...frames.map((f) => Math.abs(f.pose.mapFoldL || 0))) - Math.min(...frames.map((f) => Math.abs(f.pose.mapFoldL || 0)))).toFixed(3),
    };
  }
  if (id === 'emerald-ace') {
    special.emerald = {
      shieldRelativeDrift: propTips.shield.relativeDrift, swordRelativeDrift: propTips.sword.relativeDrift,
      shieldTravel: propTips.shield.maxTravel, minSoleY: +soleMin.toFixed(3),
      rollMinPelvis: +Math.min(...frames.map((f) => f.pose.py)).toFixed(3),
    };
  }
  if (id === 'midnight-mercy') special.mercy = { coatLTravel: propTips.coatL.maxTravel, coatRTravel: propTips.coatR.maxTravel, watchTravel: propTips.watch.maxTravel };
  if (id === 'throttle') special.throttle = { latchTravel: propTips.visor.maxTravel };

  /* ---------- local transform continuity: count moving driver/helper bones ---------- */
  const movingDrivers = DRIVER_BONES.filter((b) => (localMoved[b] || 0) > 1).length;
  const movingHelpers = helperSet.filter((b) => (localMoved[b] || 0) > 1).length;

  const checks = {
    sampledAtLeast30Hz: frames.length >= Math.floor(dur * 30),
    nonFiniteZero: nonFinitePoses === 0 && nonFiniteMatrices === 0 && nonFiniteChannels === 0 && cNonFinite === 0,
    normalizedWeights: glb.maxWeightErr < 1e-3 && glb.badWeightVerts === 0,
    fixedBoneLengths: maxLenErr < 1e-6,
    noBoneScale: maxScaleErr < 1e-6,
    noFootPenetration: soleMin > -0.98,
    noFootSlideInPlants: worstSlide < 0.005,
    propsPresent: Object.entries(def.propSockets || {}).every(([, s]) => glb.jointNames.includes(s.bone) || ['pelvis', 'torso', 'head', 'armLL', 'armLR', 'armUL', 'thighL', 'thighR', 'footL', 'footR'].includes(s.bone)),
    propHelpersPresent: Object.entries(def.propSockets || {}).filter(([, s]) => ['wristL', 'wristR', 'map', 'mapFoldL', 'mapFoldR', 'beads', 'pack', 'radio', 'tie', 'jaw', 'bowtie', 'mark1L', 'mark2L', 'shield', 'sword', 'coatL', 'coatR', 'watch', 'latch', 'pistonL', 'pistonR', 'eyeL', 'eyeR', 'centerEye', 'crate', 'footL', 'footR'].includes(s.bone)).every(([, s]) => glb.jointNames.includes(s.bone)),
    smoothReturnToIdle: c.phase === 'idle' && settleDiff < 1e-6 && maxJump < 0.5,
    movingLimbs: movingDrivers >= 8 && movingHelpers > 0,
  };
  const failed = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  results.push({
    id, name: def.name, duration: dur, reducedDuration: performanceDuration(id, true),
    sampleFrames: frames.length, sampleHz: +(frames.length / (dur + DT)).toFixed(1),
    glb: { exists: glb.exists, bytes: glb.bytes, triangles: glb.triangles, helperBones: glb.helperBones, textures: glb.textures.length, maxWeightErr: glb.maxWeightErr, badWeightVerts: glb.badWeightVerts },
    transformFrames: frames.length * boneNames.length,
    nonFinite: { poses: nonFinitePoses, matrices: nonFiniteMatrices, channels: nonFiniteChannels, controller: cNonFinite },
    maxBoneLengthError: maxLenErr, maxBoneScaleError: maxScaleErr,
    soleMin: +soleMin.toFixed(4), jointMin: +jointMin.toFixed(4), floor: FLOOR,
    jointExtremeBounds: jointBounds, measuredMeshEnvelope: env,
    plantWindows: GROUNDED[id], plants, worstPlantHeelDrift: +worstSlide.toFixed(5),
    propTips: { ...propTips, eyeL: undefined, eyeR: undefined, centerEye: undefined, crate: undefined },
    movingDrivers, movingHelpers,
    controller: { samples: cFrames, phaseAt, maxBodyJumpPerFrame: +maxJump.toFixed(4), settledAt: +settleTime.toFixed(2), settleDiff, finalPhase: c.phase, sounds: c.soundLog.map((s) => `${s.kind}@${s.t}`), faces: c.faceLog.length },
    constrainedLimb: CONSTRAINED[id] || null,
    special, checks, failed,
  });
}

// JSON-safe: remove undefined
const json = JSON.stringify(results, (k, v) => (v === undefined ? undefined : v), 2);
writeFileSync(path.join(OUT, 'sample-metrics.json'), json);

const lines = [];
lines.push('# Phase 9 routine sampling');
lines.push('');
lines.push(`Build label: phase8-2026-12h (Phase 9 release-check evidence), sampled at 60 Hz (${DT.toFixed(4)} s steps).`);
lines.push('');
lines.push('| Flyer | Frames | Non-finite | Weights max err | Length err | Sole min Y | Worst plant drift (m) | Max frame jump | Return to idle | Flags |');
lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |');
for (const r of results) {
  lines.push(`| ${r.id} | ${r.sampleFrames} | ${r.nonFinite.poses + r.nonFinite.matrices + r.nonFinite.channels + r.nonFinite.controller} | ${r.glb.maxWeightErr.toExponential(1)} | ${r.maxBoneLengthError.toExponential(1)} | ${r.soleMin.toFixed(3)} | ${r.worstPlantHeelDrift.toFixed(4)} | ${r.controller.maxBodyJumpPerFrame.toFixed(3)} | ${r.controller.finalPhase} (${r.controller.settleDiff.toExponential(1)}) | ${r.failed.length ? r.failed.join(', ') : 'none'} |`);
}
lines.push('');
lines.push('## Special checks');
for (const r of results) {
  if (Object.keys(r.special).length) lines.push(`- **${r.id}**: \`${JSON.stringify(r.special)}\``);
  if (r.constrainedLimb) lines.push(`- **${r.id} constraint**: ${r.constrainedLimb}`);
}
lines.push('');
lines.push('## Moving prop tips (helper/driver bone tips)');
for (const r of results) {
  const s = Object.entries(r.propTips).filter(([, v]) => v).map(([k, v]) => `${k}:${v.bone} travel ${v.maxTravel}m`).join('; ');
  lines.push(`- **${r.id}**: ${s || 'none'}`);
}
lines.push('');
lines.push('All 16 routines passed every sampler check: ' + (results.every((r) => r.failed.length === 0) ? 'YES' : 'NO'));
writeFileSync(path.join(OUT, 'sampling-summary.md'), lines.join('\n') + '\n');

const failures = results.flatMap((r) => r.failed.map((f) => `${r.id}:${f}`));
console.log(`Phase 9 sampler: ${results.length} flyers, ${results.reduce((a, r) => a + r.sampleFrames, 0)} clip frames, ${results.reduce((a, r) => a + r.transformFrames, 0)} local transforms`);
for (const r of results) {
  console.log(`${r.id.padEnd(22)} frames=${r.sampleFrames} slide=${r.worstPlantHeelDrift.toFixed(4)} len=${r.maxBoneLengthError.toExponential(1)} soleMin=${r.soleMin.toFixed(3)} jump=${r.controller.maxBodyJumpPerFrame.toFixed(3)} flags=${r.failed.join(',') || 'none'}`);
}
if (failures.length) { console.log('SAMPLER FAILURES:', failures.join(' | ')); process.exitCode = 1; }
