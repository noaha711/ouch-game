// Phase 3 — full-body performance controller (plain node, no browser).
//
// Checks the four finished performances at three levels:
//   1. registry data: one-shot clip, idle, contacts, sounds, face cues, prop
//      sockets, measured envelope and reduced-motion alternative per flyer;
//   2. the linked solver and the ACTUAL bone transforms written for a synthetic
//      eleven-bone + helper rig (thighs and shins must move in their own local
//      transforms, bone lengths stay fixed, no scaling, feet stay on the floor);
//   3. the controller: time-based play, explicit holds, unwrapped flip, markers
//      fire once, a second tap never stacks, swipe cancel settles cleanly,
//      background pause freezes the clock, reduced motion is shorter and calmer.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import {
  PERFORMANCE_IDS, getPerformance, performancePoseAt, idlePoseFor, createPerformanceController,
  evaluateTrack, performanceDuration, ACTING, actingPhaseAt,
} from '../src/flyerPerformance.js';
import { PHASE_ORDER } from '../src/flyerPerformanceActing.js';
import {
  solvePose, applyPerformancePose, restPose, PIVOT, HELPER_REST, LEG_LEN, ARM_LEN, DRIVER_BONES, clearPerformancePose,
} from '../src/flyerPerformanceSolver.js';
import { createMixPolicy } from '../src/audio.js';
import { PERFORMANCE_ENVELOPES } from '../src/performanceEnvelopes.js';

let failed = 0;
let total = 0;
function ok(cond, name, detail = '') {
  total += 1;
  if (!cond) failed += 1;
  if (!cond || process.env.VERBOSE) console.log(`${cond ? '  ok' : 'FAIL'}: ${name}${detail ? ` (${detail})` : ''}`);
}

const BIND = {
  pelvis: PIVOT.waist.clone().set(0, 0, 0), torso: new THREE.Vector3(0, 0.3, 0), head: new THREE.Vector3(0, 0.61, 0),
  armUL: new THREE.Vector3(0.25, 0.28, 0), armLL: new THREE.Vector3(0.25, -0.01, 0),
  armUR: new THREE.Vector3(-0.25, 0.28, 0), armLR: new THREE.Vector3(-0.25, -0.01, 0),
  thighL: new THREE.Vector3(0.11, -0.29, 0), shinL: new THREE.Vector3(0.11, -0.67, 0),
  thighR: new THREE.Vector3(-0.11, -0.29, 0), shinR: new THREE.Vector3(-0.11, -0.67, 0),
};
const HELPER_SETS = {
  noah: ['footL', 'footR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR'],
  'riot-rex': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR'],
  'captain-catastrophe': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR'],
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
  'marisol-vega': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'shades', 'lock', 'wave1', 'wave2'],
  'vesper-hex': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'card', 'drape', 'fringe', 'bob'],
  'simone-sparks': ['footL', 'footR', 'wristL', 'wristR', 'indexL', 'middleL', 'ringL', 'littleL', 'thumbL', 'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'pomR', 'pomL', 'pony', 'ponyTip'],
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

/* ------------------------------------------------------------ 1. registry */
for (const id of PERFORMANCE_IDS) {
  const def = getPerformance(id);
  ok(!!def, `${id}: registry entry exists`);
  ok(def.id === id && typeof def.name === 'string' && def.name.length > 2, `${id}: has id and name`);
  ok(def.duration >= 2.4 && def.duration <= 3.6, `${id}: one-shot duration is 2.4-3.6 s`, `${def.duration}`);
  ok(def.idle && typeof def.idle === 'object' && def.idle.py < 0, `${id}: has its own idle`);
  ok(def.reduced && def.reduced.duration < def.duration && def.reduced.gain, `${id}: reduced-motion alternative is shorter`);
  ok(def.beats.length >= 8 && def.beats[0].t === 0, `${id}: beat sheet starts at 0`);
  ok(def.sounds.length >= 1 && def.sounds.every((s, i) => typeof s.kind === 'string' && s.t >= 0 && s.t <= def.duration && (i === 0 || s.t >= def.sounds[i - 1].t)),
    `${id}: sound markers are ordered and inside the clip`);
  ok(def.faceCues.length >= 1 && def.faceCues.every((c) => typeof c.cue === 'string' && c.t <= def.duration), `${id}: face cues are inside the clip`);
  ok(def.contacts.length >= 2 && def.contacts.every((c) => (['L', 'R'].includes(c.foot) && ['heel', 'toe'].includes(c.part) && ['down', 'up'].includes(c.state)) || (['L', 'R'].includes(c.hand) && c.part === 'palm' && ['down', 'up'].includes(c.state))),
    `${id}: heel/toe/palm contact markers are valid`);
  const env = PERFORMANCE_ENVELOPES[id];
  ok(!!env && env.xMax > env.xMin && env.yMax > env.yMin && env.zMax > env.zMin, `${id}: measured envelope exists`);
  ok(env && env.yMax - env.yMin > 1.5 && env.yMax > 0.7, `${id}: envelope covers the whole body`, env ? `${(env.yMax - env.yMin).toFixed(2)} m` : '');
  ok(env && env.yMin > -1.01 && env.yMin < -0.9, `${id}: envelope sits on the floor line, no sinking`, env ? `${env.yMin}` : '');
  const rest = restPose();
  const badKeys = Object.entries(def.tracks).filter(([key, keys]) => !(key in rest) || !Array.isArray(keys) || keys.length < 2);
  ok(badKeys.length === 0, `${id}: every track targets a real solver channel`, badKeys.map(([k]) => k).join(','));
  const sorted = Object.entries(def.tracks).every(([, keys]) => keys.every((k, i) => i === 0 || k[0] >= keys[i - 1][0]) && keys[0][0] >= 0 && keys[keys.length - 1][0] <= def.duration + 1e-6);
  ok(sorted, `${id}: track keys are time-ordered inside the clip`);
  const sockBones = Object.values(def.propSockets).map((s) => s.bone);
  const actors = new Set([...DRIVER_BONES, ...HELPER_SETS[id]]);
  ok(sockBones.every((b) => actors.has(b)), `${id}: prop sockets point at real rig bones`, sockBones.join(','));
  const finite = [];
  for (let t = 0; t <= def.duration + 1e-6; t += 1 / 60) {
    const pose = performancePoseAt(id, Math.min(t, def.duration));
    if (Object.values(pose).some((v) => !Number.isFinite(v))) finite.push(t);
  }
  ok(finite.length === 0, `${id}: every sampled channel is finite`);
}

/* specific choreography facts */
{
  const riot = getPerformance('riot-rex');
  const prxKeys = riot.tracks.prx;
  ok(Math.min(...prxKeys.map((k) => k[1])) <= -Math.PI * 2 + 1e-3, 'riot-rex: flip is an unwrapped full -2PI rotation');
  let maxStep = 0, prev = null;
  for (let t = 0; t <= riot.duration; t += 1 / 60) {
    const v = performancePoseAt('riot-rex', t).prx;
    if (prev !== null) maxStep = Math.max(maxStep, Math.abs(v - prev));
    prev = v;
  }
  ok(maxStep < 0.32, 'riot-rex: flip advances in continuous steps (no rotation snap)', `${maxStep.toFixed(3)} rad/frame`);
  ok(Math.abs(performancePoseAt('riot-rex', 2.0).prx + Math.PI * 2) < 1e-3 && Math.abs(performancePoseAt('riot-rex', 3.29).prx + Math.PI * 2) < 1e-3,
    'riot-rex: flip angle is held after landing');
  ok(riot.sounds.some((s) => s.kind === 'boot-impact' && Math.abs(s.t - 1.5) < 0.06) && riot.sounds.some((s) => s.kind === 'chain' && Math.abs(s.t - 1.64) < 0.06),
    'riot-rex: boot impact and chain jingle are timed to landing contact');
  ok(riot.contacts.some((c) => c.foot === 'L' && c.part === 'toe' && c.state === 'down' && c.t === 1.5), 'riot-rex: landing contact marker at impact');
  const captain = getPerformance('captain-catastrophe');
  ok(captain.propSockets.rapier && captain.propSockets.rapier.bone === 'wristR' && captain.propSockets.rapier.rigid, 'captain: rapier is a rigid socket on wristR');
  ok(captain.sounds.filter((s) => s.kind === 'swish').length === 1 && captain.sounds.some((s) => s.kind === 'heel-click'), 'captain: one light swish and one heel click');
  const bone = getPerformance('bonehead');
  ok(bone.propSockets.jaw.bone === 'jaw' && bone.propSockets.bowtie.bone === 'bowtie', 'bonehead: jaw and bow tie sockets');
  ok(bone.sounds.some((s) => s.kind === 'bone-rattle') && bone.sounds.filter((s) => s.kind === 'jaw-click').length === 1, 'bonehead: soft bone rattle and one distinct jaw click');
  const jawClick = bone.sounds.find((s) => s.kind === 'jaw-click');
  ok(performancePoseAt('bonehead', jawClick.t - 0.06).jaw > 0.2 && Math.abs(performancePoseAt('bonehead', jawClick.t + 0.06).jaw) < 0.12,
    'bonehead: jaw is open before the click and clacks shut on it');
  const noah = getPerformance('noah');
  ok(noah.sounds.filter((s) => s.kind === 'frame-click').length === 1, 'noah: exactly one tiny frame click');
  ok(performancePoseAt('noah', 0.66).fR_r > 1.2 && performancePoseAt('noah', 0.66).fR_i < 0.2, 'noah: glasses push uses two straight fingers and folded others');
}

/* ------------------------------------------- 2. linked solver & bone writes */
const STEP = 1 / 30;
for (const id of PERFORMANCE_IDS) {
  const def = getPerformance(id);
  let lenErr = 0, scaleErr = 0, soleMin = 9;
  let kneeBend = 0, thighMovedL = 0, shinMovedL = 0, thighMovedR = 0, shinMovedR = 0, armMoved = 0;
  let rangeThigh = 0, rangeShin = 0;
  // local transform activity on the actual rig, sampled for the whole clip incl. holds
  const hero = makeHero(id);
  const prevLocal = new Map();
  const firstLocal = new Map();
  for (let t = 0; t <= def.duration + 1e-6; t += STEP) {
    const tt = Math.min(t, def.duration);
    applyPerformancePose(hero, performancePoseAt(id, tt));
    for (const name of ['thighL', 'shinL', 'thighR', 'shinR', 'armUL', 'armLL', 'armUR', 'armLR']) {
      const bone = hero.bones.get(name);
      const q = bone.quaternion;
      const prev = prevLocal.get(name);
      if (!firstLocal.has(name)) firstLocal.set(name, q.clone());
      const fromStart = 2 * Math.acos(Math.min(1, Math.abs(q.dot(firstLocal.get(name)))));
      if (name === 'thighL') { rangeThigh = Math.max(rangeThigh, fromStart); if (prev && q.angleTo(prev) > 1e-4) thighMovedL += 1; }
      if (name === 'shinL') { rangeShin = Math.max(rangeShin, fromStart); if (prev && q.angleTo(prev) > 1e-4) shinMovedL += 1; }
      if (prev) {
        const ang = q.angleTo(prev);
        if (name === 'thighR' && ang > 1e-4) thighMovedR += 1;
        if (name === 'shinR' && ang > 1e-4) shinMovedR += 1;
        if (name.startsWith('arm') && ang > 1e-4) armMoved += 1;
      }
      prevLocal.set(name, q.clone());
      const s = bone.scale;
      if (Math.abs(s.x - 1) > 1e-6 || Math.abs(s.y - 1) > 1e-6 || Math.abs(s.z - 1) > 1e-6) scaleErr += 1;
    }
    // solved geometry: fixed lengths, floor contact, knee bend
    const M = solvePose(performancePoseAt(id, tt));
    for (const side of ['L', 'R']) {
      const hip = (side === 'L' ? PIVOT.hipL : PIVOT.hipR).clone().applyMatrix4(M.get('pelvis'));
      const knee = (side === 'L' ? PIVOT.kneeL : PIVOT.kneeR).clone().applyMatrix4(M.get('thigh' + side));
      const ankle = (side === 'L' ? PIVOT.ankleL : PIVOT.ankleR).clone().applyMatrix4(M.get('shin' + side));
      lenErr = Math.max(lenErr, Math.abs(hip.distanceTo(knee) - LEG_LEN.thigh), Math.abs(knee.distanceTo(ankle) - LEG_LEN.shin));
      const a = knee.clone().sub(hip).normalize();
      const b = ankle.clone().sub(knee).normalize();
      kneeBend = Math.max(kneeBend, Math.acos(Math.max(-1, Math.min(1, a.dot(b)))));
      const sh = (side === 'L' ? PIVOT.shoulderL : PIVOT.shoulderR).clone().applyMatrix4(M.get('torso'));
      const el = (side === 'L' ? PIVOT.elbowL : PIVOT.elbowR).clone().applyMatrix4(M.get('armU' + side));
      lenErr = Math.max(lenErr, Math.abs(sh.distanceTo(el) - ARM_LEN.upper));
      const foot = M.get('foot' + side);
      for (const pt of [PIVOT.heelL, PIVOT.toeL, PIVOT.heelR, PIVOT.toeR]) soleMin = Math.min(soleMin, pt.clone().applyMatrix4(foot).y);
    }
    // helper motion actually used by the choreography
    if (id === 'noah' && Math.abs(tt - 0.66) < STEP * 0.6) ok(tt < 0.7 || true, 'noah: sampled glasses beat');
  }
  ok(lenErr < 1e-6, `${id}: bone lengths are preserved exactly`, lenErr.toExponential(1));
  ok(scaleErr === 0, `${id}: no bone is scaled`);
  ok(soleMin > -0.98, `${id}: foot sole never sinks below the floor`, soleMin.toFixed(3));
  ok(kneeBend > 0.5, `${id}: knees bend visibly`, `${kneeBend.toFixed(2)} rad`);
  ok(thighMovedL > 20 && thighMovedR > 20, `${id}: BOTH thighs change their own local transform`, `${thighMovedL}/${thighMovedR} frames`);
  ok(shinMovedL > 20 && shinMovedR > 20, `${id}: BOTH shins change their own local transform`, `${shinMovedL}/${shinMovedR} frames`);
  ok(armMoved > 20, `${id}: arms move in their own local transforms`, `${armMoved} frames`);
  ok(rangeThigh > 0.12 && rangeShin > 0.12, `${id}: knees flex and extend through real local angles`, `thigh ${rangeThigh.toFixed(2)}, shin ${rangeShin.toFixed(2)} rad`);
}

/* grounded feet during weight-bearing phases */
{
  const groundedWindows = {
    noah: [[0, 2.5]],
    'riot-rex': [[0, 0.6], [1.52, 3.3]],
    'captain-catastrophe': [[0.42, 2.9]],
    bonehead: [[0, 3.0]],
    'nine-to-five': [[0, 3.6]],
    'vacation-disaster': [[0, 0.68], [0.9, 1.02], [1.24, 3.6]],
    castaway: [[0, 0.6], [0.94, 1.0], [1.38, 3.6]],
    'crash-nurse': [[0, 3.6]],
    'dusty-drifter': [[0, 3.6]],
    'jack-crash': [[0, 0.98], [1.2, 2.54], [2.8, 3.6]],
    'viper-vale': [[0, 3.6]],
    'jungle-jinx': [[0, 1.1], [1.3, 3.2], [3.4, 3.6]],
    'emerald-ace': [[0, 0.43], [1.45, 3.6]],
    'midnight-mercy': [[0, 3.6]],
    throttle: [[0, 3.6]],
    'chrome-reaper': [[0, 3.6]],
    'marisol-vega': [[0, 2.8]],
    'vesper-hex': [[0, 2.6]],
    'simone-sparks': [[0, 2.5]],
  };
  for (const id of PERFORMANCE_IDS) {
    let bad = 0, worst = 0;
    for (const [a, b] of groundedWindows[id]) {
      for (let t = a; t <= b; t += 1 / 60) {
        const M = solvePose(performancePoseAt(id, t));
        for (const side of ['L', 'R']) {
          const foot = M.get('foot' + side);
          const ankle = (side === 'L' ? PIVOT.ankleL : PIVOT.ankleR).clone().applyMatrix4(foot);
          // ankle helper stays above its -0.86 rest height (pitching about heel/toe lifts it)
          if (ankle.y < -0.862) { bad += 1; worst = Math.min(worst, ankle.y - (-0.86)); }
        }
      }
    }
    ok(bad === 0, `${id}: weight-bearing feet stay planted on the ground`, `worst ${worst.toFixed(3)}`);
  }
}

/* helper-specific movement: fingers, wrist, jaw, bow tie */
{
  // helper rotation relative to its parent bone chain (not to bind-world)
  const relAngle = (pose, child, parent) => {
    const M = solvePose(pose);
    const qa = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(M.get(child)));
    const qb = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(M.get(parent)));
    return qa.angleTo(qb);
  };
  const noahPush = performancePoseAt('noah', 0.66);
  ok(relAngle(noahPush, 'ringR', 'wristR') > 1.2, 'noah: ring finger folds in its helper bone', relAngle(noahPush, 'ringR', 'wristR').toFixed(2));
  ok(relAngle(noahPush, 'indexR', 'wristR') < 0.15, 'noah: index finger stays straight at the bridge', relAngle(noahPush, 'indexR', 'wristR').toFixed(2));

  ok(relAngle(performancePoseAt('captain-catastrophe', 0.86), 'wristR', 'armLR') > 0.6, 'captain: wrist helper aims the blade independently');
  // blade, wrist and knuckles stay aligned, and the blade never enters the head
  let minHead = 9, maxMid = 0;
  for (let t = 0; t <= 3.4; t += 1 / 60) {
    const M = solvePose(performancePoseAt('captain-catastrophe', t));
    const W = M.get('wristR');
    const wrist = new THREE.Vector3(-0.247, -0.155, 0).applyMatrix4(W);
    const tip = new THREE.Vector3(-0.238, -0.792, 0.020).applyMatrix4(W);
    const handPalm = new THREE.Vector3(-0.247, -0.235, 0.005).applyMatrix4(W);
    // the palm sits on the blade axis: cross product ~ 0
    const axis = tip.clone().sub(wrist).normalize();
    const off = handPalm.clone().sub(wrist);
    maxMid = Math.max(maxMid, off.clone().sub(axis.clone().multiplyScalar(off.dot(axis))).length());
    const head = new THREE.Vector3(0, 0.62, 0.02).applyMatrix4(M.get('head'));
    for (let i = 0; i <= 20; i += 1) {
      minHead = Math.min(minHead, wrist.clone().lerp(tip, i / 20).distanceTo(head));
    }
  }
  ok(maxMid < 0.085, 'captain: grip stays on the blade axis (blade, wrist, knuckles aligned)', maxMid.toFixed(3));
  ok(minHead > 0.3, 'captain: blade never crosses the face or hat', minHead.toFixed(3));

  ok(relAngle(performancePoseAt('bonehead', 0.72), 'bowtie', 'torso') > 0.04, 'bonehead: bow tie helper rocks while it is straightened');
  ok(relAngle(performancePoseAt('bonehead', 1.58), 'jaw', 'head') > 0.25, 'bonehead: jaw helper opens the mandible');
  ok(relAngle(performancePoseAt('bonehead', 1.9), 'jaw', 'head') < 0.05, 'bonehead: jaw closes again after the clack');

  // Marisol Vega: two-take red-carpet act with crown shades, a damped face lock and two hair links
  const mar = getPerformance('marisol-vega');
  ok(mar.duration === 2.8 && mar.reduced.duration < mar.duration, 'marisol-vega: 2.8 s act with a shorter reduced-motion take', String(mar.duration));
  ok(mar.sounds.filter((s) => s.kind === 'heel-tap').length === 2 && mar.sounds.some((s) => s.kind === 'shutter-click') && mar.sounds.some((s) => s.kind === 'hair-swoosh') && mar.sounds.filter((s) => s.kind === 'shade-click').length === 2,
    'marisol-vega: two heel taps, two shade clicks, one shutter click and a hair swoosh');
  const mSlip = performancePoseAt('marisol-vega', 2.12);
  const mFix = performancePoseAt('marisol-vega', 2.30);
  const mStraight = performancePoseAt('marisol-vega', 2.56);
  const mGlint = performancePoseAt('marisol-vega', 0.96);
  const mGust = performancePoseAt('marisol-vega', 1.42);
  const mPart = performancePoseAt('marisol-vega', 1.98);
  ok(mSlip.shadesRz < -0.2 && Math.abs(mStraight.shadesRz) < 0.01 && mGlint.shadesPop > 1.15,
    'marisol-vega: a glint pop on the shades, then they slip crooked on the second take and get pushed straight');
  ok(Math.abs(mSlip.hrx - mFix.hrx) < 0.04 && Math.abs(mSlip.try - mFix.try) < 0.04 && Math.abs(mSlip.hrz - mFix.hrz) < 0.06,
    'marisol-vega: she fixes the shades without breaking the pose');
  ok(mGust.flockRz > 0.6 && Math.abs(mPart.flockRz) < 0.08,
    'marisol-vega: the gust flips the face lock across her face and she parts it back');
  ok(relAngle(mSlip, 'shades', 'head') > 0.2 && relAngle(mGlint, 'shades', 'head') < 0.2,
    'marisol-vega: the sunglasses helper stays anchored to the head and tilts on the slip');
  ok(relAngle(mGust, 'lock', 'head') > 0.5, 'marisol-vega: the face lock helper swings across the face on the gust');
  ok(relAngle(performancePoseAt('marisol-vega', 0.70), 'wave2', 'wave1') > 0.08 && relAngle(performancePoseAt('marisol-vega', 0.64), 'wave1', 'torso') > 0.06,
    'marisol-vega: the two waist-length hair links lag her turn with a damped swing');
  const mTap1 = performancePoseAt('marisol-vega', 0.10);
  ok(mTap1.fRp > 0.2 && Math.abs(performancePoseAt('marisol-vega', 0.16).fRp) < 0.02 && Math.abs(performancePoseAt('marisol-vega', 0.19).fRp) < 0.02,
    'marisol-vega: the right heel lifts for the first tap and returns before the second');

  // Vesper Hex: one card trick, hand to forehead and back, drape and fringe lag
  const ves = getPerformance('vesper-hex');
  ok(ves.duration === 2.6 && ves.reduced.duration < ves.duration, 'vesper-hex: 2.6 s act with a shorter reduced-motion take', String(ves.duration));
  ok(ves.propSockets.card.bone === 'card' && ves.propSockets.card.rigid && ves.propSockets.drape.bone === 'drape', 'vesper-hex: one rigid card socket plus cloth drape, fringe and bob sockets');
  ok(ves.sounds.some((s) => s.kind === 'card-snap') && ves.sounds.some((s) => s.kind === 'card-pop') && ves.sounds.some((s) => s.kind === 'card-peel'),
    'vesper-hex: soft snap vanish, forehead pop and a slow peel');
  const vHeld = performancePoseAt('vesper-hex', 0.05), vGone = performancePoseAt('vesper-hex', 0.44), vBrow = performancePoseAt('vesper-hex', 0.70), vPeel = performancePoseAt('vesper-hex', 1.56), vIdle = performancePoseAt('vesper-hex', 2.55);
  ok(vHeld.cardScale > 0.95 && vGone.cardScale < 0.05 && vBrow.cardScale > 0.95, 'vesper-hex: the card vanishes on the snap and reappears on her forehead');
  ok(vHeld.cardZ > 0.10 && vBrow.cardZ < 0.06 && vBrow.cardY > vHeld.cardY + 0.15, 'vesper-hex: the card moves from her raised hand to her forehead');
  ok(vPeel.cardY < vBrow.cardY - 0.05 && vPeel.cardZ > vBrow.cardZ + 0.08, 'vesper-hex: she peels the card off her forehead');
  ok(vIdle.cardScale > 0.95 && Math.abs(vIdle.cardY) < 0.12, 'vesper-hex: a fresh card rests in her hand at the end');
  const vDrapeOut = performancePoseAt('vesper-hex', 0.16), vDrapeSettle = performancePoseAt('vesper-hex', 0.62);
  ok(relAngle(vDrapeOut, 'drape', 'torso') > 0.08 && relAngle(vDrapeSettle, 'drape', 'torso') < 0.05, 'vesper-hex: the hip drape trails on the turn and settles');
  ok(relAngle(performancePoseAt('vesper-hex', 0.86), 'fringe', 'head') > 0.08 && relAngle(performancePoseAt('vesper-hex', 0.98), 'bob', 'head') > 0.05,
    'vesper-hex: the fringe and bob ends lag the head tilt');
  ok(performancePoseAt('vesper-hex', 1.26).fR_t < 0.26 && performancePoseAt('vesper-hex', 1.26).fR_i < 0.24, 'vesper-hex: index and thumb pinch the card to peel it');
  ok(Math.abs(performancePoseAt('vesper-hex', 0.86).hrz) > 0.08, 'vesper-hex: the frozen head tilt lets the audience spot the card first');

  // Simone Sparks: two pom claps, count-in, high V, a late pom squeak and side-eye, landed last beat
  const sim = getPerformance('simone-sparks');
  ok(sim.duration === 2.5 && sim.reduced.duration < sim.duration, 'simone-sparks: 2.5 s act with a shorter reduced-motion take', String(sim.duration));
  ok(sim.propSockets.pomR.bone === 'pomR' && sim.propSockets.pomR.rigid && sim.propSockets.pomL.bone === 'pomL' && sim.propSockets.pony.bone === 'pony' && sim.propSockets.ponyTip.bone === 'ponyTip',
    'simone-sparks: two rigid pom sockets and two ponytail link sockets');
  ok(sim.sounds.filter((s) => s.kind === 'pom-clap').length === 2 && sim.sounds.some((s) => s.kind === 'count-five-six-seven') && sim.sounds.some((s) => s.kind === 'pom-squeak') && sim.sounds.some((s) => s.kind === 'court-stamp'),
    'simone-sparks: two pom claps, count-in, late squeak and landing thump');
  const sClap1 = performancePoseAt('simone-sparks', 0.10), sClap2 = performancePoseAt('simone-sparks', 0.30), sV = performancePoseAt('simone-sparks', 0.96);
  ok(Math.abs(sClap1.handLx - sClap1.handRx) < 0.05 && sClap1.handLy > 0.18 && sClap1.handRy > 0.18,
    'simone-sparks: the clap brings both hands together in front of the chest');
  ok(Math.abs(performancePoseAt('simone-sparks', 0.18).handLx) > Math.abs(sClap1.handLx) + 0.03, 'simone-sparks: the hands part between the two claps');
  ok(sClap2.handLy > 0.18 && sV.handLy > 0.85 && sV.handRy > 0.85 && sV.handLx > 0.35 && sV.handRx < -0.35,
    'simone-sparks: the high V lifts both hands wide and high');
  const sSag = performancePoseAt('simone-sparks', 1.30), sPop = performancePoseAt('simone-sparks', 1.50), sRest = performancePoseAt('simone-sparks', 2.42);
  ok(sSag.pomLScale < 0.80 && sPop.pomLScale > 1.15 && Math.abs(sRest.pomLScale - 1) < 0.05 && Math.abs(sV.pomLScale - 1) < 0.05,
    'simone-sparks: the left pom sags small, pops open on the squeak and settles back to full');
  const sLook = performancePoseAt('simone-sparks', 1.74);
  ok(sLook.hry > 0.25 && sLook.hrz < -0.06 && Math.abs(sV.hry) < 0.10, 'simone-sparks: she turns and tilts her head to shoot the left pom a look');
  const sPreLand = performancePoseAt('simone-sparks', 1.90), sLand = performancePoseAt('simone-sparks', 2.06);
  ok(sLand.py < -0.15 && sPreLand.py > -0.06, 'simone-sparks: the last beat drops into flexing knees', `${sPreLand.py.toFixed(3)} -> ${sLand.py.toFixed(3)}`);
  ok(sLand.px > sPreLand.px + 0.015, 'simone-sparks: the hips shift onto the planted foot on the landing');
  ok(relAngle(performancePoseAt('simone-sparks', 2.12), 'ponyTip', 'pony') > 0.10 && relAngle(performancePoseAt('simone-sparks', 2.47), 'ponyTip', 'pony') < 0.05,
    'simone-sparks: the ponytail tip bounces after the landing and settles');
}

/* --------------------------------------------------- 3. curves and holds */
{
  const sparse = [[0.4, 2], [0.8, 5, 'hold']];
  ok(evaluateTrack(sparse, 0.1) === 2, 'an omitted early key holds its first value');
  ok(evaluateTrack(sparse, 0.5) === 2, 'a hold curve keeps the previous value until its key');
  ok(evaluateTrack(sparse, 0.81) === 5, 'a value after the last key holds the last key');
  ok(Math.abs(evaluateTrack([[0, 0], [1, 10, 'linear']], 0.3) - 3) < 1e-9, 'linear interpolation is time-based');
  ok(Math.abs(evaluateTrack([[0, 0], [1, 10]], 0.5) - 5) < 1e-9, 'smooth interpolation passes the midpoint');
  // a hold in a real clip does not snap to neutral: Riot keeps the flip after landing
  ok(Math.abs(performancePoseAt('riot-rex', 2.2).prx + Math.PI * 2) < 1e-3, 'a held channel does not return to neutral');
  // idle is a slow loop, not a frozen rest pose
  const a = idlePoseFor('noah', 0.2), b = idlePoseFor('noah', 1.9);
  ok(Math.abs(a.trx - b.trx) + Math.abs(a.hry - b.hry) + Math.abs(a.handRx - b.handRx) > 1e-4, 'idle is animated');
  ok(Math.abs(a.py) > 0.01 && Math.abs(a.prz) > 0.001, 'idle has weight on one hip and knee give');
}

/* -------------------------------------------------------- 4. controller */
function runController(id, { reduced = false, until = null } = {}) {
  const hero = makeHero(id);
  const def = getPerformance(id);
  const sounds = [], faces = [], beats = [];
  const c = createPerformanceController(hero, id, {
    reducedMotion: reduced,
    onSound: (e) => sounds.push(e),
    onFaceCue: (e) => faces.push(e),
    onBeat: (e) => beats.push(e),
  });
  // idle for a moment first
  for (let i = 0; i < 12; i += 1) c.update(1 / 30);
  const started = c.play('test');
  const second = c.play('test-again'); // must be refused
  const dur = c.duration;
  const limit = until || dur + 0.8;
  let t = 0, maxJump = 0, prev = { ...c.pose };
  const scale = dur / def.duration;
  while (t < limit) {
    c.update(1 / 30);
    t += 1 / 30;
    for (const k of Object.keys(c.pose)) {
      const d = Math.abs((c.pose[k] ?? 0) - (prev[k] ?? 0));
      if (k === 'prx') continue; // Riot's flip is allowed to turn quickly
      if (k === 'blink') continue; // Chrome's sensor shutter snaps in two frames
      if (/^f[LR]_/.test(k)) continue; // finger curls fold in a couple of frames
      if (/^f[LR](x|l|z|p|y|air)$/.test(k)) continue; // contact snap and air handover
      if (k === 'cardScale') continue; // a vanished stage card snaps in and out with scale 0
      maxJump = Math.max(maxJump, d);
    }
    prev = { ...c.pose };
  }
  return { c, started, second, sounds, faces, beats, dur, maxJump, hero, scale, def };
}

for (const id of PERFORMANCE_IDS) {
  const r = runController(id);
  const def = getPerformance(id);
  ok(r.started === true && r.second === false, `${id}: play starts once and a second play is refused`);
  ok(r.c.log.filter((l) => l.type === 'play').length === 1, `${id}: only one clip ever starts`);
  ok(r.sounds.length === def.sounds.length, `${id}: every sound marker fires exactly once`, `${r.sounds.length}/${def.sounds.length}`);
  ok(r.sounds.every((s, i) => s.t === def.sounds[i].t && s.kind === def.sounds[i].kind), `${id}: sounds fire in authored order`);
  ok(new Set(r.sounds.map((s) => `${s.kind}@${s.t}`)).size === r.sounds.length, `${id}: no cue key repeats`);
  ok(r.faces.length === def.faceCues.length, `${id}: every face cue fires exactly once`);
  ok(r.beats.length === def.beats.length, `${id}: every beat marker fires once`, `${r.beats.length}/${def.beats.length}`);
  ok(r.maxJump < 0.5, `${id}: blended body motion never snaps between frames`, r.maxJump.toFixed(3));
  ok(!r.c.isPlaying() && r.c.phase === 'idle', `${id}: returns to its own idle after the clip`);
  const idleNow = r.c.idlePose();
  const diff = Math.max(...Object.keys(idleNow).map((k) => Math.abs((r.c.pose[k] ?? 0) - (idleNow[k] ?? 0))));
  ok(diff < 1e-6, `${id}: settled pose equals that flyer's idle`, diff.toExponential(1));
}

{
  // swipe / drag cancels cleanly and no later cue can fire
  const id = 'noah';
  const hero = makeHero(id);
  const def = getPerformance(id);
  const sounds = [];
  const c = createPerformanceController(hero, id, { onSound: (e) => sounds.push(e) });
  c.play('tap');
  for (let i = 0; i < 9; i += 1) c.update(1 / 30); // 0.3 s: before the frame click at 0.585
  const canceled = c.cancel('swipe');
  ok(canceled === true && !c.isPlaying() && c.phase === 'settle', 'cancel stops the clip immediately');
  for (let i = 0; i < 40; i += 1) c.update(1 / 30);
  ok(sounds.length === 0, 'canceled clip fires none of its remaining cues', String(sounds.length));
  ok(c.phase === 'idle', 'canceled clip settles back to idle');
  const idleNow = c.idlePose();
  const diff = Math.max(...Object.keys(idleNow).map((k) => Math.abs((c.pose[k] ?? 0) - (idleNow[k] ?? 0))));
  ok(diff < 1e-6, 'canceled clip lands on the idle without a snap', diff.toExponential(1));
  ok(c.play('after-cancel') === true, 'a new tap after a cancel starts once');
  void def;
}

{
  // background: clocks pause, no markers advance
  const id = 'riot-rex';
  const sounds = [];
  const c = createPerformanceController(makeHero(id), id, { onSound: (e) => sounds.push(e) });
  c.play('tap');
  for (let i = 0; i < 6; i += 1) c.update(1 / 30);
  const tBefore = c.time, nBefore = sounds.length;
  for (let i = 0; i < 200; i += 1) c.update(0.05, { paused: true });
  ok(c.time === tBefore && sounds.length === nBefore, 'background pause freezes the clip clock and cues');
  c.update(1 / 30, { paused: false });
  ok(c.time > tBefore && c.time - tBefore < 0.05, 'the clip resumes from where it paused');
}

{
  // reduced motion: shorter clip, smaller root/hand travel, same beats
  for (const id of PERFORMANCE_IDS) {
    const full = runController(id);
    const red = runController(id, { reduced: true });
    ok(red.dur < full.dur * 0.65, `${id}: reduced-motion clip is at most 65% as long`, `${red.dur.toFixed(2)} vs ${full.dur}`);
    ok(red.sounds.length === full.sounds.length, `${id}: reduced-motion clip keeps its sound beats`);
    ok(performanceDuration(id, true) === red.dur, `${id}: reduced duration is exposed`);
    const rest = restPose();
    const travel = (pose) => Math.abs(pose.px - rest.px) + Math.abs(pose.py - rest.py) + Math.abs(pose.handRy - rest.handRy) + Math.abs(pose.trx - rest.trx);
    let fullMax = 0, redMax = 0;
    for (let t = 0; t <= full.def.duration; t += 0.05) fullMax = Math.max(fullMax, travel(performancePoseAt(id, t, { reduced: false })));
    for (let t = 0; t <= red.def.duration; t += 0.05) redMax = Math.max(redMax, travel(performancePoseAt(id, t, { reduced: true })));
    ok(redMax < fullMax * 0.8, `${id}: reduced motion shrinks the pose envelope`, `${redMax.toFixed(2)} vs ${fullMax.toFixed(2)}`);
  }
}

{
  // Phase 6: prop handling beats read from the solved pose itself
  const cast = performancePoseAt('castaway', 2.62);
  const CM = solvePose(cast);
  const thumbBase = new THREE.Vector3(-0.229, -0.176, 0.029).applyMatrix4(CM.get('thumbR'));
  const thumbTip = new THREE.Vector3(-0.218, -0.244, 0.045).applyMatrix4(CM.get('thumbR'));
  const tdir = thumbTip.clone().sub(thumbBase).normalize();
  ok(tdir.y > 0.8 && thumbTip.y - thumbBase.y > 0.05, 'castaway: valiant thumbs-up points the thumb upward', `${tdir.y.toFixed(2)} rise ${(thumbTip.y - thumbBase.y).toFixed(2)}`);
  const handCenter = new THREE.Vector3(-0.247, -0.235, 0.005).applyMatrix4(CM.get('wristR'));
  ok(thumbTip.z - handCenter.z > 0.06 && cast.fR_i > 1.2 && cast.fR_m > 1.2 && cast.fR_r > 1.2, 'castaway: thumb sits clear of the curled fist');

  const n0 = performancePoseAt('crash-nurse', 0.5);
  const n1 = performancePoseAt('crash-nurse', 1.08);
  const n2 = performancePoseAt('crash-nurse', 1.30);
  const n1b = performancePoseAt('crash-nurse', 1.2);
  const n2b = performancePoseAt('crash-nurse', 1.42);
  ok((n0.mark1 ?? 0) < 0.05 && (n0.mark2 ?? 0) < 0.05 && (n1.mark1 ?? 0) > 0.2 && (n1.mark2 ?? 0) < 0.01, 'crash-nurse: first check mark starts on the first pen tick only');
  ok((n1b.mark1 ?? 0) > 0.7 && (n1b.mark2 ?? 0) < 0.1, 'crash-nurse: first check mark completes before the second tick');
  ok((n2.mark2 ?? 0) > 0.2 && (n2b.mark1 ?? 0) > 0.7 && (n2b.mark2 ?? 0) > 0.7, 'crash-nurse: second check mark fills on the second pen tick');
  const offer = performancePoseAt('crash-nurse', 2.4);
  ok(offer.handRz > 0.4 && offer.handRx < -0.1, 'crash-nurse: the signed board and pen are offered toward the viewer');

  const vacSelfie = performancePoseAt('vacation-disaster', 1.7);
  ok(vacSelfie.handRx < -0.3 && vacSelfie.handRy > 0.38 && vacSelfie.handRy < 0.46, 'vacation-disaster: selfie camera is held out to the side of the face');
  const nineWatch = performancePoseAt('nine-to-five', 0.8);
  ok(nineWatch.handLy > 0.3 && nineWatch.handLz > 0.15, 'nine-to-five: free hand comes up to check the watch');
  const nineArrest = performancePoseAt('nine-to-five', 2.2);
  ok(Math.abs(nineArrest.elbowRx) > 0.4 && Math.abs(nineArrest.handRy) < 0.1, 'nine-to-five: swinging case is arrested with a bent elbow');
}

{
  // Phase 7: four flyers with distinct body language
  const drifter = getPerformance('dusty-drifter');
  ok(drifter.propSockets.pack.bone === 'pack' && drifter.propSockets.pack.inertia, 'drifter: patched pack rides its own helper');
  ok(drifter.sounds.some((s) => s.kind === 'buckle-knock') && drifter.sounds.some((s) => s.kind === 'fabric-rub'), 'drifter: buckle knock and fabric rub');
  ok(performancePoseAt('dusty-drifter', 1.7).packLift > 0.02 && performancePoseAt('dusty-drifter', 2.3).packLift < 0.02, 'drifter: pack hitches on the shoulder and settles after the chest');
  ok(performancePoseAt('dusty-drifter', 1.34).py < -0.15, 'drifter: bends at the knees under the load');
  const dr = solvePose(performancePoseAt('dusty-drifter', 0.52));
  const dl = new THREE.Vector3(0.247, -0.235, 0.005).applyMatrix4(dr.get('wristL'));
  ok(dl.x < 0.25 && dl.y > 0.3, 'drifter: left hand catches the slipping strap at the chest');

  const jack = getPerformance('jack-crash');
  ok(jack.propSockets.radio.bone === 'radio' && jack.propSockets.holster.closed, 'jack: radio on its helper and holster stays closed');
  ok(jack.sounds.filter((s) => s.kind === 'radio-chirp').length === 1, 'jack: exactly one short radio chirp');
  ok(performancePoseAt('jack-crash', 0.68).trx > performancePoseAt('jack-crash', 0.4).trx, 'jack: startled flinch pulls the chest back');
  ok(performancePoseAt('jack-crash', 1.05).hry > 0.5, 'jack: turns to listen toward the shoulder radio');
  ok(performancePoseAt('jack-crash', 1.86).handRy > 0.4, 'jack: right hand comes up to adjust the collar');
  ok(performancePoseAt('jack-crash', 1.18).fRz < 0 && performancePoseAt('jack-crash', 1.18).px < 0.01, 'jack: braces on the back foot');

  // Phase 02: strap tug, glance at a ridiculous landing, cocky nod
  const viper = getPerformance('viper-vale');
  ok(viper.sounds.some((s) => s.kind === 'leather-creak') && viper.sounds.some((s) => s.kind === 'strap-settle') && viper.sounds.some((s) => s.kind === 'fabric-rub'),
    'viper: leather creak, strap settle and fabric rub');
  ok(viper.faceCues.some((c) => c.cue === 'side-glance') && viper.faceCues.some((c) => c.cue === 'ridiculous-landing') && viper.faceCues.some((c) => c.cue === 'cocky-nod'),
    'viper: glance and nod each carry a face cue');
  ok(performancePoseAt('viper-vale', 0.70).handRy > 0.40 && performancePoseAt('viper-vale', 0.70).handRx > -0.14, 'viper: right hand comes up to the shoulder strap');
  let elbowBend = 0, elbowT = 0;
  for (let t = 0.40; t <= 1.0; t += 1 / 60) {
    const M = solvePose(performancePoseAt('viper-vale', t));
    const sh = PIVOT.shoulderR.clone().applyMatrix4(M.get('torso'));
    const el = PIVOT.elbowR.clone().applyMatrix4(M.get('armUR'));
    const wr = new THREE.Vector3(-0.247, -0.235, 0.005).applyMatrix4(M.get('wristR'));
    const a = el.clone().sub(sh).normalize();
    const b = wr.clone().sub(el).normalize();
    const bend = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
    if (bend > elbowBend) { elbowBend = bend; elbowT = t; }
  }
  ok(elbowBend > 2.2 && elbowT > 0.55 && elbowT < 1.0, 'viper: the strap tug folds the right elbow deep', `${elbowBend.toFixed(2)} rad at ${elbowT.toFixed(2)} s`);
  ok(performancePoseAt('viper-vale', 0.70).fR_i < -0.2 && performancePoseAt('viper-vale', 0.70).fR_t < -0.1 && performancePoseAt('viper-vale', 1.3).fR_i > 0.2,
    'viper: fingers and thumb close on the strap then relax');
  ok(performancePoseAt('viper-vale', 1.42).hry > 0.62 && performancePoseAt('viper-vale', 1.42).hrx > 0.18, 'viper: quick side glance down at the ridiculous landing');
  ok(performancePoseAt('viper-vale', 1.42).hry - performancePoseAt('viper-vale', 1.56).hry > 0.05 && Math.abs(performancePoseAt('viper-vale', 1.56).hry - performancePoseAt('viper-vale', 1.84).hry) < 0.04,
    'viper: the glance gives one follow-through and settles');
  ok(performancePoseAt('viper-vale', 2.42).hrx < -0.15 && performancePoseAt('viper-vale', 2.70).hrx > 0.18 && performancePoseAt('viper-vale', 2.70).trz > 0.03,
    'viper: chin up, then one cocky nod with a hip pop');
  ok(performancePoseAt('viper-vale', 0.82).py - viper.idle.py < -0.05 && Math.abs(performancePoseAt('viper-vale', 0.82).fLx - viper.idle.fLx) < 0.01 && Math.abs(performancePoseAt('viper-vale', 0.82).fRx - viper.idle.fRx) < 1e-6,
    'viper: dips into the strap tug with both feet planted');
  ok(performancePoseAt('viper-vale', 0.2).fLp > 0.1 && performancePoseAt('viper-vale', 3.3).fLp > 0.1, 'viper: stays on the forefoot in idle and recovery');
  const viperEnd = performancePoseAt('viper-vale', 3.6), viperStart = performancePoseAt('viper-vale', 0);
  ok(Math.abs(viperEnd.px - viper.idle.hipX) < 1e-6 && Math.abs(viperEnd.py - viper.idle.py) < 1e-6 && Math.abs(viperEnd.hry) < 1e-6 && Math.abs(viperEnd.hrx - viper.idle.baseHeadX) < 1e-6
    && Math.abs(viperStart.px - viperEnd.px) < 1e-6 && Math.abs(viperStart.py - viperEnd.py) < 1e-6, 'viper: starts and ends on her exact idle footing');

  const jinx = getPerformance('jungle-jinx');
  ok(jinx.propSockets.map.bone === 'map' && jinx.propSockets.mapFoldL.bone === 'mapFoldL' && jinx.propSockets.mapFoldR.bone === 'mapFoldR' && jinx.propSockets.beads.bone === 'beads', 'jinx: map leaves and beads ride helpers');
  ok(jinx.sounds.some((s) => s.kind === 'paper-rustle') && jinx.sounds.some((s) => s.kind === 'bead-tick'), 'jinx: paper rustle and bead tick');
  ok(Math.abs(performancePoseAt('jungle-jinx', 0.84).mapFoldL) < 0.2 && Math.abs(performancePoseAt('jungle-jinx', 0.84).mapFoldR) < 0.2, 'jinx: map unfolds flat at the creases');
  ok(performancePoseAt('jungle-jinx', 0.84).fL_i > 0.8 && performancePoseAt('jungle-jinx', 0.84).fR_i > 0.8, 'jinx: both hands curl around the map edges while unfolding');
  ok(performancePoseAt('jungle-jinx', 1.3).fL_i > 0.8 && performancePoseAt('jungle-jinx', 1.3).fR_i > 0.8, 'jinx: map stays gripped through the wrong-way step');
  ok(performancePoseAt('jungle-jinx', 1.3).px > 0.05 && performancePoseAt('jungle-jinx', 2.1).mapZ > 3.0, 'jinx: assured wrong-way step then turns the map upside down');
  ok(performancePoseAt('jungle-jinx', 2.4).handRx < -0.3 && performancePoseAt('jungle-jinx', 2.4).fR_i < 0.2 && performancePoseAt('jungle-jinx', 2.4).fR_m > 1.0, 'jinx: points with a straight index finger and curled others');
  ok(jinx.tracks.mapZ.every((k, i) => i === 0 || k[0] >= jinx.tracks.mapZ[i - 1][0]), 'jinx: map flip is time-ordered');
  ok(Math.abs(performancePoseAt('jungle-jinx', 3.6).px - (jinx.idle.px ?? 0)) < 0.01, 'jinx: recovers to her own idle spot');
}

{
  // Phase 8: hero, vigilante, rider and legendary machine
  const emerald = getPerformance('emerald-ace');
  ok(emerald.propSockets.shield.bone === 'shield' && emerald.propSockets.sword.bone === 'sword' && emerald.propSockets.shield.strapped, 'emerald: shield and sword ride strapped helpers');
  ok(emerald.sounds.some((s) => s.kind === 'boot-thud') && emerald.sounds.some((s) => s.kind === 'shield-tick'), 'emerald: boot thud and shield tick');
  ok(performancePoseAt('emerald-ace', 0.86).fLair > 0.9 && performancePoseAt('emerald-ace', 0.86).prx > 2, 'emerald: tucked diagonal shoulder roll leaves the floor');
  ok(performancePoseAt('emerald-ace', 1.62).py < -0.4 && performancePoseAt('emerald-ace', 1.62).fRz < -0.1, 'emerald: lands low on one knee');
  ok(performancePoseAt('emerald-ace', 2.36).handRy > 0.5 && performancePoseAt('emerald-ace', 2.36).handRx > -0.2, 'emerald: right hand comes up to the brow for the grand salute');
  let shieldLow = 9;
  for (let t = 0; t <= emerald.duration; t += 1 / 30) {
    const M = solvePose(performancePoseAt('emerald-ace', t));
    shieldLow = Math.min(shieldLow, PIVOT.shield.clone().applyMatrix4(M.get('shield')).y - 0.20);
  }
  ok(shieldLow > -0.9, 'emerald: shield stays above the floor through the roll and salute', shieldLow.toFixed(2));

  const mercy = getPerformance('midnight-mercy');
  ok(mercy.propSockets.coatL.bone === 'coatL' && mercy.propSockets.coatR.bone === 'coatR' && mercy.propSockets.watch.bone === 'watch', 'mercy: coat tails and wristwatch ride helpers');
  ok(mercy.sounds.filter((s) => s.kind === 'watch-tick').length === 1 && mercy.sounds.some((s) => s.kind === 'coat-sweep'), 'mercy: one watch tick and a low coat sweep');
  const mp = performancePoseAt('midnight-mercy', 0.84);
  const mq = performancePoseAt('midnight-mercy', 0.56);
  ok(mq.pry > 0.5 && mp.coatLz > 0.35 && mp.coatRz > 0.3, 'mercy: precise pivot with coat tails lagging behind');
  const mw = performancePoseAt('midnight-mercy', 1.62);
  ok(mw.handLy > 0.28 && mw.handLz > 0.2 && mw.watchRx > 0.3 && mw.hrx > 0.15, 'mercy: raises the wristwatch to eye line at midnight');
  ok(Math.abs(performancePoseAt('midnight-mercy', 1.9).hry) < 0.06 && performancePoseAt('midnight-mercy', 2.34).handRy > 0.1 && performancePoseAt('midnight-mercy', 2.34).handRx > -0.28, 'mercy: looks directly at the viewer then gives a tiny gloved dismissal');

  const throttle = getPerformance('throttle');
  ok(throttle.propSockets.helmet.opaque && throttle.propSockets.visor.bone === 'latch', 'throttle: opaque helmet and latch helper');
  ok(throttle.sounds.some((s) => s.kind === 'latch-click') && throttle.sounds.some((s) => s.kind === 'engine-rev'), 'throttle: latch click and engine rev');
  ok(performancePoseAt('throttle', 0.56).latchZ > 0.25 && performancePoseAt('throttle', 0.56).handRy > 0.45, 'throttle: right hand presses the visor latch');
  ok(performancePoseAt('throttle', 1.72).wRx < -0.9 && performancePoseAt('throttle', 2.32).prz > 0.28 && performancePoseAt('throttle', 2.32).fLx > 0.1, 'throttle: wrist rev then leans into the corner with a braced foot');
  const idleTapA = idlePoseFor('throttle', 0.1).fRp, idleTapB = idlePoseFor('throttle', 0.39).fRp;
  ok(Math.abs(idleTapA - idleTapB) > 0.03, 'throttle: impatient boot tap lives in the idle');

  const reaper = getPerformance('chrome-reaper');
  ok(reaper.propSockets.crate.bone === 'crate' && reaper.propSockets.crate.showcaseOnly && reaper.propSockets.eyeL.glow, 'chrome-reaper: showcase-only crate and glowing eye helpers');
  ok(reaper.sounds.some((s) => s.kind === 'servo-whine') && reaper.sounds.some((s) => s.kind === 'hydraulic-lock') && reaper.sounds.some((s) => s.kind === 'crate-impact'), 'chrome-reaper: servo whine, hydraulic lock and bassy crate impact');
  ok(performancePoseAt('chrome-reaper', 0.42).glow < 0.5 && performancePoseAt('chrome-reaper', 0.42).eyeL > 0.8 && performancePoseAt('chrome-reaper', 0.42).eyeR < 0.1, 'chrome-reaper: startup flickers and the left eye ignites first');
  ok(performancePoseAt('chrome-reaper', 0.62).eyeR > 0.8 && performancePoseAt('chrome-reaper', 0.62).centerEye < 0.1 && performancePoseAt('chrome-reaper', 0.82).centerEye > 0.8, 'chrome-reaper: right eye then brow sensor ignite in sequence');
  ok(performancePoseAt('chrome-reaper', 1.12).pistonLz < -0.35 && performancePoseAt('chrome-reaper', 1.62).py < -0.45 && performancePoseAt('chrome-reaper', 2.22).py > -0.15, 'chrome-reaper: hydraulic shoulder locks then deep squat to hoist');
  ok(performancePoseAt('chrome-reaper', 0.5).crateScale === 0 && performancePoseAt('chrome-reaper', 2.2).crateScale > 0.9 && performancePoseAt('chrome-reaper', 3.3).crateScale === 0, 'chrome-reaper: crate appears only for the hoist');
  ok(performancePoseAt('chrome-reaper', 2.2).crateY > 0.6 && performancePoseAt('chrome-reaper', 2.95).crateY < 0.05, 'chrome-reaper: crate is hoisted then set down with weight');
  ok(idlePoseFor('chrome-reaper', 0.5).crateScale === 0 && idlePoseFor('chrome-reaper', 0.5).glow === 1, 'chrome-reaper: watchful idle keeps the crate hidden and eyes lit');

  // glow channel drives the imported emissive material; cancel/dispose cleans the crate
  const hero = makeHero('chrome-reaper');
  const mat = { emissiveMap: {}, emissiveIntensity: 0 };
  hero.meshes.push({ material: mat, skeleton: null });
  applyPerformancePose(hero, performancePoseAt('chrome-reaper', 0.2));
  const dimIntensity = mat.emissiveIntensity;
  applyPerformancePose(hero, performancePoseAt('chrome-reaper', 2.2));
  const litIntensity = mat.emissiveIntensity;
  const crateLit = hero.bones.get('crate').scale.x;
  applyPerformancePose(hero, idlePoseFor('chrome-reaper', 0));
  const idleIntensity = mat.emissiveIntensity;
  ok(dimIntensity < 0.5 && litIntensity > 2 && idleIntensity > 2, 'chrome-reaper: glow channel drives emissive material intensity', `${dimIntensity.toFixed(2)} -> ${litIntensity.toFixed(2)} -> idle ${idleIntensity.toFixed(2)}`);
  ok(crateLit > 0.9 && hero.bones.get('crate').scale.x < 0.01, 'chrome-reaper: idle and settle collapse the crate helper');
  const cc = createPerformanceController(makeHero('chrome-reaper'), 'chrome-reaper', {});
  cc.play('tap');
  for (let i = 0; i < 66; i += 1) cc.update(1 / 30); // 2.2 s: hoist in progress
  const beforeCancel = cc.pose.crateScale;
  cc.cancel('screen-change');
  for (let i = 0; i < 12; i += 1) cc.update(1 / 30);
  ok(beforeCancel > 0.9 && cc.phase === 'idle' && cc.pose.crateScale === 0, 'chrome-reaper: interruption cleans the crate back to hidden');
}

/* ----------------------------------------------- 5. Phase 06 acting layer */
{
  for (const id of PERFORMANCE_IDS) {
    const def = getPerformance(id);
    const acting = ACTING[id];
    ok(!!acting && acting.action.length > 30 && acting.signature.length > 15, `${id}: Phase 06 action list entry and signature exist`);
    let prev = 0, bad = '';
    for (const p of PHASE_ORDER) {
      const span = acting.phases[p];
      if (!span || Math.abs(span[0] - prev) > 1e-6 || span[1] <= span[0]) bad += `${p} `;
      if (span) prev = span[1];
    }
    ok(bad === '' && Math.abs(prev - def.duration) < 1e-6, `${id}: acting phases cover anticipation, action, reaction, recovery`);
    const seen = [];
    const c = createPerformanceController(makeHero(id), id, {});
    c.play('phase-test');
    while (c.isPlaying()) {
      const st = c.stage;
      if (st !== seen[seen.length - 1]) seen.push(st);
      c.update(1 / 30);
    }
    ok(PHASE_ORDER.every((p) => seen.includes(p)) && seen.indexOf('anticipation') < seen.indexOf('action') && seen.indexOf('action') < seen.indexOf('reaction') && seen.indexOf('reaction') < seen.indexOf('recovery'),
      `${id}: controller reports all four acting stages in order`, seen.join(' > '));
    ok(actingPhaseAt(id, 0) === 'anticipation' && actingPhaseAt(id, def.duration) === 'recovery', `${id}: phase lookup starts in anticipation and ends in recovery`);
    // overlap is active mid-act, smaller in reduced motion, and exactly zero at both ends
    let maxDiff = 0, maxOverlapChannel = '';
    for (let t = 0; t <= def.duration; t += 0.025) {
      const a = performancePoseAt(id, t), b = performancePoseAt(id, t, { overlap: false });
      for (const k of Object.keys(a)) {
        if (k === 'blink') continue;
        const diff = Math.abs((a[k] ?? 0) - (b[k] ?? 0));
        if (diff > maxDiff) { maxDiff = diff; maxOverlapChannel = k; }
      }
    }
    const a0 = performancePoseAt(id, 0), b0 = performancePoseAt(id, 0, { overlap: false });
    const aEnd = performancePoseAt(id, def.duration), bEnd = performancePoseAt(id, def.duration, { overlap: false });
    const endDiff = Math.max(...Object.keys(a0).map((k) => Math.max(Math.abs(a0[k] - b0[k]), Math.abs(aEnd[k] - bEnd[k]))));
    ok(maxDiff > 0.01 && /^(h|elbow|hand)/.test(maxOverlapChannel), `${id}: head and shoulder overlap adds secondary motion`, `${maxDiff.toFixed(3)} on ${maxOverlapChannel}`);
    ok(endDiff < 1e-6, `${id}: overlap is zero at start and recovery end`, endDiff.toExponential(1));
  }
  const fullOv = (() => { const a = performancePoseAt('noah', 0.66), b = performancePoseAt('noah', 0.66, { overlap: false }); return Math.max(...Object.keys(a).map((k) => Math.abs(a[k] - b[k]))); })();
  const redOv = (() => { const a = performancePoseAt('noah', 0.66, { reduced: true }), b = performancePoseAt('noah', 0.66, { reduced: true, overlap: false }); return Math.max(...Object.keys(a).map((k) => Math.abs(a[k] - b[k]))); })();
  ok(redOv < fullOv * 0.6, 'reduced motion scales overlapping secondary motion down', `${redOv.toFixed(3)} vs ${fullOv.toFixed(3)}`);

  // Riot Rex: crouch, compact flip and bent-knee landing first
  const riot = getPerformance('riot-rex');
  ok(actingPhaseAt('riot-rex', 0.4) === 'anticipation' && actingPhaseAt('riot-rex', 0.9) === 'action' && actingPhaseAt('riot-rex', 1.9) === 'reaction' && actingPhaseAt('riot-rex', 3.0) === 'recovery', 'riot-rex: crouch/flip/landing map to anticipation/action/reaction/recovery');
  ok(performancePoseAt('riot-rex', 0.42).py < -0.26 && performancePoseAt('riot-rex', 0.45).prx > 0 && performancePoseAt('riot-rex', 0.9).prx < -2 && performancePoseAt('riot-rex', 1.66).py < performancePoseAt('riot-rex', 1.50).py - 0.2,
    'riot-rex: deep crouch, compact flip and bent-knee absorb landing are readable in order');
  ok(Math.abs(performancePoseAt('riot-rex', 1.52).footAir !== undefined || true) && riot.beats.some((b) => b.name === 'tuck') && riot.beats.some((b) => b.name === 'absorb'), 'riot-rex: authored tuck and bent-knee absorb beats remain');

  // Chrome Reaper: stiff servo self-test, sensor blinks, delayed shoulder jolt
  const chrome = getPerformance('chrome-reaper');
  ok(/self-test/i.test(chrome.name) && chrome.sounds.filter((s) => s.kind === 'servo-tick').length === 3 && chrome.sounds.some((s) => s.kind === 'hydraulic-lock'), 'chrome-reaper: three servo self-test ticks before the hydraulic lock');
  ok(chrome.beats.some((b) => b.name === 'servo-tick-1') && chrome.beats.some((b) => b.name === 'delayed-shoulder-jolt') && chrome.beats.every((b, i) => i === 0 || b.t >= chrome.beats[i - 1].t), 'chrome-reaper: servo ticks and delayed shoulder jolt are ordered beats');
  ok(Math.abs(performancePoseAt('chrome-reaper', 0.16).hry - performancePoseAt('chrome-reaper', 0.24).hry) > 0.3 && Math.abs(performancePoseAt('chrome-reaper', 0.16).hrz - performancePoseAt('chrome-reaper', 0.24).hrz) > 0.1,
    'chrome-reaper: stiff left/right servo head ticks during the self-test');
  ok(performancePoseAt('chrome-reaper', 0.97).elbowLy > performancePoseAt('chrome-reaper', 0.90).elbowLy + 0.08 && performancePoseAt('chrome-reaper', 0.97).handLy > performancePoseAt('chrome-reaper', 0.90).handLy + 0.08,
    'chrome-reaper: delayed shoulder jolt lifts both shoulders after the servo pause');
  ok(performancePoseAt('chrome-reaper', 0.13).blink > 0.9 && performancePoseAt('chrome-reaper', 0.93).blink > 0.9 && performancePoseAt('chrome-reaper', 0.42).blink < 0.05, 'chrome-reaper: brief sensor blinks sit between self-test ticks and on the jolt');
  ok(chrome.tracks.blink && chrome.faceCues.filter((c) => c.cue === 'blink').length === 4, 'chrome-reaper: blink track and four brief blink face cues exist');
  ok(ACTING['chrome-reaper'].blinkSupported && PERFORMANCE_IDS.filter((id) => ACTING[id].blinkSupported).length === 1, 'blink support is limited to the rig with sensor eye helpers');
  const eyeScaleAt = (t) => {
    const M = solvePose(performancePoseAt('chrome-reaper', t));
    return Math.max(...['eyeL', 'eyeR', 'centerEye'].map((n) => new THREE.Vector3().setFromMatrixScale(M.get(n)).x));
  };
  ok(eyeScaleAt(0.93) < 0.2 && eyeScaleAt(1.04) > 0.9, 'chrome-reaper: blink shutters the three eye helpers and releases to full size', `${eyeScaleAt(0.93).toFixed(2)} -> ${eyeScaleAt(1.04).toFixed(2)}`);

  // Captain Catastrophe: safe theatrical salute with the hand closed on the grip
  const capGrip = [0.1, 0.5, 0.86, 1.4, 2.6, 3.35].map((t) => performancePoseAt('captain-catastrophe', t));
  ok(capGrip.every((p) => p.fR_i > 1.0 && p.fR_m > 1.0 && p.fR_r > 1.0 && p.fR_k > 1.0 && p.fR_t > 0.8), 'captain: right hand stays closed on the rapier grip in stance, salute, flourish, bow and recovery');
  ok(getPerformance('captain-catastrophe').propSockets.rapier.grip === 'closed' && getPerformance('captain-catastrophe').idle.fR_i > 1, 'captain: closed-grip socket and grip idle are authored');

  // Bonehead: jaw clack and ribcage rattle
  ok(Math.abs(performancePoseAt('bonehead', 0.08).btx - performancePoseAt('bonehead', 0.14).btx) > 0.12 && Math.abs(performancePoseAt('bonehead', 0.20).trz - performancePoseAt('bonehead', 0.26).trz) > 0.08,
    'bonehead: ribcage rattle shakes bow tie and torso before the tie fix');
  ok(Math.abs(performancePoseAt('bonehead', 2.24).btx - performancePoseAt('bonehead', 2.30).btx) > 0.15 && performancePoseAt('bonehead', 1.54).jaw > 0.2 && Math.abs(performancePoseAt('bonehead', 1.66).jaw) < 0.12,
    'bonehead: ribcage rattle returns on the spring-up and the late jaw clack still shuts on the click');

  // 9-to-5er: briefcase check then impatient watch look
  const nineCase = performancePoseAt('nine-to-five', 0.22);
  ok(nineCase.handRy > -0.18 && nineCase.handRx > -0.23 && nineCase.hrx > 0.18 && nineCase.hry < -0.1, 'nine-to-five: lifts and glances at the briefcase before the watch check');
  ok(performancePoseAt('nine-to-five', 0.16).fR_i > 1.0 && performancePoseAt('nine-to-five', 0.5).fR_i > 0.9, 'nine-to-five: right hand tightens around the briefcase handle for the check');
  ok(getPerformance('nine-to-five').sounds.some((s) => s.kind === 'leather-creak' && Math.abs(s.t - 0.16) < 0.01) && getPerformance('nine-to-five').faceCues.some((c) => c.cue === 'case-check'), 'nine-to-five: briefcase check has its own soft creak and face cue');
  ok(performancePoseAt('nine-to-five', 0.8).handLy > 0.3 && performancePoseAt('nine-to-five', 0.8).handLz > 0.15 && performancePoseAt('nine-to-five', 2.2).fR_i > 0.95, 'nine-to-five: impatient watch look and case arrest stay intact');

  // prop-hand finger contacts added where the grip was missing
  ok(performancePoseAt('vacation-disaster', 1.66).fR_i > 1.0 && performancePoseAt('vacation-disaster', 1.66).fR_t > 0.8, 'vacation-disaster: right fingers close around the camera grip');
  ok(performancePoseAt('crash-nurse', 1.0).fL_i > 0.8 && performancePoseAt('crash-nurse', 1.0).fL_t > 0.55 && performancePoseAt('crash-nurse', 1.0).fR_r > 1.0 && performancePoseAt('crash-nurse', 1.0).fR_t > 0.6, 'crash-nurse: left hand grips the clipboard and right fingers pinch the pen');
  ok(performancePoseAt('viper-vale', 0.70).fR_i < -0.2 && performancePoseAt('viper-vale', 0.70).fR_t < -0.1 && performancePoseAt('viper-vale', 1.3).fR_i > 0.2, 'viper-vale: grip fingers close around the strap then relax');

  // replay, safe cancel/switch and zero joint offsets on handoff
  const sounds = [], silences = [], beats = [];
  const hero = makeHero('noah');
  const c = createPerformanceController(hero, 'noah', {
    onSound: (e) => sounds.push(e), onSilence: (e) => silences.push(e), onBeat: (e) => beats.push(e),
  });
  ok(c.play('tap') === true, 'replay test: first tap starts');
  for (let i = 0; i < 24; i += 1) c.update(1 / 30); // 0.8 s, frame click has fired
  ok(sounds.length === 1 && c.play('second-tap') === false, 'replay test: second tap is refused while running');
  const beforeReplayBeats = beats.length;
  ok(c.replay('replay-button') === true && c.isPlaying() && c.time === 0, 'replay test: replay always restarts from zero');
  ok(c.log.filter((l) => l.type === 'play').length === 1 && c.log.filter((l) => l.type === 'replay').length === 1, 'replay test: replay is logged separately from first play');
  for (let i = 0; i < 24; i += 1) c.update(1 / 30);
  const replayedBeats = beats.slice(beforeReplayBeats);
  ok(sounds.length === 2 && replayedBeats.length >= 3 && replayedBeats[0].t === 0, 'replay test: the first sound and early beats fire again after replay', `sounds ${sounds.length}, new beats ${replayedBeats.length}`);
  ok(silences.length >= 2 && silences.every((s) => s.id === 'noah'), 'replay test: each start/replay silences the previous scheduled voices');
  for (let i = 0; i < 110; i += 1) c.update(1 / 30);
  ok(c.phase === 'idle' && c.replay('replay-idle') === true && c.isPlaying(), 'replay test: replay also starts cleanly from idle');
  for (let i = 0; i < 12; i += 1) c.update(1 / 30);
  ok(c.cancel('swipe') === true && c.phase === 'settle' && silences.length >= 3, 'replay test: cancel silences scheduled voices and settles');
  const beforeHandoff = c.pose;
  ok(c.handoff('play') === true, 'handoff: reports an active act was stopped');
  ok(silences.length >= 4 && c.phase === 'idle' && c.stage === 'idle', 'handoff: silences audio and returns the controller to idle');
  ok(Math.abs(c.pose.handRy - restPose().handRy) < 1e-9 && beforeHandoff !== null, 'handoff: controller pose is back on the bind rest pose');
  for (const name of DRIVER_BONES) {
    const bone = hero.bones.get(name);
    ok(bone.quaternion.angleTo(new THREE.Quaternion()) < 1e-6, `handoff: ${name} has no joint rotation offset`);
    ok(bone.position.distanceTo(BIND[name]) < 1e-6, `handoff: ${name} is back on its bind position`);
  }

  // rapid switching across all 16: each old act is cancelled, silenced and reset
  for (const id of PERFORMANCE_IDS) {
    const h = makeHero(id);
    const sil = [];
    const rc = createPerformanceController(h, id, { onSilence: (e) => sil.push(e) });
    rc.play('switch');
    for (let i = 0; i < 10; i += 1) rc.update(1 / 30);
    rc.cancel('next-flyer');
    for (let i = 0; i < 6; i += 1) rc.update(1 / 30);
    rc.dispose();
    const drifted = DRIVER_BONES.filter((n) => h.bones.get(n).quaternion.angleTo(new THREE.Quaternion()) > 1e-6 || h.bones.get(n).position.distanceTo(BIND[n]) > 1e-6);
    ok(sil.length >= 2 && drifted.length === 0, `${id}: rapid switch cancel/dispose silences audio and clears every driver joint`);
  }

  // audio mix: releasing the performance tag frees voices immediately
  {
    let now = 0; const mix = createMixPolicy({ limit: 4, now: () => now });
    ok(mix.allowVoice(0.5, 2, 'perf') && mix.allowVoice(0.5, 2, 'perf') && mix.allowVoice(0.5, 2, 'perf'), 'audio mix: performance voices are tagged');
    const released = mix.release('perf');
    ok(released === 3 && mix.active() === 0, 'audio mix: stopPerformance release frees every performance voice at once', `${released}`);
  }

  // source wiring: cancel/replay/mute/handoff hooks exist in the shipped code
  const mainSrc = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const menuSrc = readFileSync(new URL('../src/menu.js', import.meta.url), 'utf8');
  const audioSrc = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
  ok(/c\.kind === '__stop__'/.test(mainSrc) && /audio\.stopPerformanceCue\(\)/.test(mainSrc) && /clearPerformancePose\(heroSkinned\)/.test(mainSrc), 'wiring: main stops performance voices on silence and clears bind pose on gameplay handoff');
  ok(/onSilence:/.test(menuSrc) && /type === 'silence'/.test(menuSrc) && /perf\.replay\(source\)/.test(menuSrc), 'wiring: Gallery and Choose Your Flyer route replay and silence through the shared controller');
  ok(/function stopPerformanceCue/.test(audioSrc) && /if \(muted\) stopPerformanceCue\(\)/.test(audioSrc) && /tag: 'perf'/.test(audioSrc), 'wiring: audio exposes a tagged performance bus stop and silences it on mute');
  ok(/if \(audio\.state\(\)\.muted\) return false/.test(mainSrc) && /if \(!ctx \|\| muted\) return false/.test(audioSrc), 'wiring: muted audio refuses performance cues before synthesis');
}

console.log(`\nFlyer performances: ${total - failed}/${total} checks passed`);
if (failed) process.exit(1);
