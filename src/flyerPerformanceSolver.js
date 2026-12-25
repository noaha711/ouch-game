// Phase 3 full-body solver for the four Phase 2 flyers.
//
// The GLB keeps eleven flat driver bones (plus a few flat helper bones for
// feet, fingers, wrists, jaw and the bow tie).  Every frame this solver builds
// one linked body pose in bind space:
//   pelvis -> torso -> head / arms (two-bone IK) -> wrist -> fingers
//   pelvis -> hips -> knees -> ankles (two-bone IK) -> foot roll about heel/toe
// It then writes each bone's target into that bone's real parent space with the
// correct bind offset (A * T(bindOrigin)), so flat-root GLBs and nested rigs both
// work and no bone length is ever scaled.
import * as THREE from 'three';

export const PERFORMANCE_IDS = ['noah', 'riot-rex', 'captain-catastrophe', 'bonehead',
  'nine-to-five', 'vacation-disaster', 'castaway', 'crash-nurse',
  'dusty-drifter', 'jack-crash', 'viper-vale', 'jungle-jinx',
  'emerald-ace', 'midnight-mercy', 'throttle', 'chrome-reaper', 'marisol-vega', 'vesper-hex', 'simone-sparks'];

export const DRIVER_BONES = [
  'pelvis', 'torso', 'head', 'armUL', 'armLL', 'armUR', 'armLR',
  'thighL', 'shinL', 'thighR', 'shinR',
];

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const BIND = {
  pelvis: V(0, 0, 0), torso: V(0, 0.3, 0), head: V(0, 0.61, 0),
  armUL: V(0.25, 0.28, 0), armLL: V(0.25, -0.01, 0), armUR: V(-0.25, 0.28, 0), armLR: V(-0.25, -0.01, 0),
  thighL: V(0.11, -0.29, 0), shinL: V(0.11, -0.67, 0), thighR: V(-0.11, -0.29, 0), shinR: V(-0.11, -0.67, 0),
};
export const PIVOT = {
  waist: V(0, 0.12, 0), neck: V(0, 0.48, 0),
  shoulderL: V(0.19, 0.43, 0), shoulderR: V(-0.19, 0.43, 0),
  elbowL: V(0.25, 0.13, 0), elbowR: V(-0.25, 0.13, 0),
  hipL: V(0.11, -0.10, 0), hipR: V(-0.11, -0.10, 0),
  kneeL: V(0.11, -0.48, 0), kneeR: V(-0.11, -0.48, 0),
  ankleL: V(0.11, -0.86, 0), ankleR: V(-0.11, -0.86, 0),
  heelL: V(0.11, -0.96, -0.105), heelR: V(-0.11, -0.96, -0.105),
  toeL: V(0.11, -0.95, 0.21), toeR: V(-0.11, -0.95, 0.21),
  wristL: V(0.247, -0.155, 0), wristR: V(-0.247, -0.155, 0),
  jaw: V(0, 0.656, -0.008), bowtie: V(0, 0.47, 0.108),
  tie: V(0, 0.462, 0.142), mark1L: V(0.208, -0.271, 0.099), mark2L: V(0.208, -0.323, 0.099),
  pack: V(0, 0.27, -0.19), radio: V(0.136, 0.446, 0.104),
  map: V(0, 0.20, 0.30), mapFoldL: V(-0.10, 0.20, 0.30), mapFoldR: V(0.10, 0.20, 0.30),
  beads: V(0, 0.47, 0.095),
  shield: V(0.030, 0.262, -0.173), sword: V(-0.020, 0.220, -0.145),
  coatL: V(0.085, 0.080, -0.090), coatR: V(-0.085, 0.080, -0.090),
  watch: V(0.292, -0.086, 0.018), latch: V(-0.088, 0.606, 0.146),
  pistonL: V(0.190, 0.452, -0.044), pistonR: V(-0.190, 0.452, -0.044),
  eyeL: V(0.040, 0.668, 0.114), eyeR: V(-0.040, 0.668, 0.114),
  centerEye: V(0.000, 0.690, 0.124), crate: V(0.000, -0.822, 0.455),
  // Phase 9: Marisol's anchored crown sunglasses, face lock and two hair links
  shades: V(0.000, 0.855, 0.050), lock: V(-0.032, 0.838, 0.036),
  wave1: V(0.075, 0.505, 0.030), wave2: V(0.105, 0.300, 0.070),
  card: V(-0.262, -0.300, 0.080), drape: V(0.100, 0.190, -0.010), fringe: V(-0.020, 0.836, 0.042), bob: V(0.000, 0.720, -0.060),
  // Phase 06: Simone Sparks' two ribbon poms (pivots in her closed fists) and her ponytail links
  pomR: V(-0.232, -0.232, 0.047), pomL: V(0.232, -0.232, 0.047),
  pony: V(0.000, 0.862, -0.058), ponyTip: V(0.000, 0.778, -0.207),
};
const HAND_BIND = { L: V(0.247, -0.235, 0.005), R: V(-0.247, -0.235, 0.005) };
const FINGER_BASE = {
  index: V(0.247, -0.226, 0.036), middle: V(0.247, -0.226, 0.017),
  ring: V(0.247, -0.226, -0.003), little: V(0.247, -0.226, -0.022), thumb: V(0.229, -0.176, 0.029),
};
export const HELPER_REST = {
  footL: PIVOT.ankleL, footR: PIVOT.ankleR,
  wristL: PIVOT.wristL, wristR: PIVOT.wristR,
  jaw: PIVOT.jaw, bowtie: PIVOT.bowtie,
  tie: PIVOT.tie, mark1L: PIVOT.mark1L, mark2L: PIVOT.mark2L,
  pack: PIVOT.pack, radio: PIVOT.radio, map: PIVOT.map,
  mapFoldL: PIVOT.mapFoldL, mapFoldR: PIVOT.mapFoldR, beads: PIVOT.beads,
  shield: PIVOT.shield, sword: PIVOT.sword, coatL: PIVOT.coatL, coatR: PIVOT.coatR,
  watch: PIVOT.watch, latch: PIVOT.latch, pistonL: PIVOT.pistonL, pistonR: PIVOT.pistonR,
  eyeL: PIVOT.eyeL, eyeR: PIVOT.eyeR, centerEye: PIVOT.centerEye, crate: PIVOT.crate,
  shades: PIVOT.shades, lock: PIVOT.lock, wave1: PIVOT.wave1, wave2: PIVOT.wave2,
  card: PIVOT.card, drape: PIVOT.drape, fringe: PIVOT.fringe, bob: PIVOT.bob,
  pomR: PIVOT.pomR, pomL: PIVOT.pomL, pony: PIVOT.pony, ponyTip: PIVOT.ponyTip,
};
for (const s of [1, -1]) {
  const suf = s > 0 ? 'L' : 'R';
  for (const [name, p] of Object.entries(FINGER_BASE)) HELPER_REST[name + suf] = V(s * p.x, p.y, p.z);
}

const ARM_U_LEN = PIVOT.elbowL.distanceTo(PIVOT.shoulderL);       // 0.3059
const ARM_L_LEN = HAND_BIND.L.distanceTo(PIVOT.elbowL);           // 0.3651
export const LEG_LEN = { thigh: PIVOT.hipL.distanceTo(PIVOT.kneeL), shin: PIVOT.kneeL.distanceTo(PIVOT.ankleL) };
export const ARM_LEN = { upper: ARM_U_LEN, lower: ARM_L_LEN };

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();

export function quatEuler(x = 0, y = 0, z = 0) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ'));
}
function trans(x, y, z) {
  return new THREE.Matrix4().makeTranslation(x, y, z);
}
/** T(pivot) * R(q) * T(-pivot): rotation around a bind-space pivot. */
export function about(pivot, q) {
  return trans(pivot.x, pivot.y, pivot.z)
    .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
    .multiply(trans(-pivot.x, -pivot.y, -pivot.z));
}
function chain(parent, pivot, q) {
  return parent.clone().multiply(about(pivot, q));
}
function mapUnit(a, b) {
  return new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
}
function blendMatrices(a, b, t) {
  if (t <= 0) return a.clone();
  if (t >= 1) return b.clone();
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const sa = new THREE.Vector3(), sb = new THREE.Vector3();
  a.decompose(pa, qa, sa); b.decompose(pb, qb, sb);
  pa.lerp(pb, t); qa.slerp(qb, t);
  return new THREE.Matrix4().compose(pa, qa, sa);
}

/** Two-bone IK that never stretches: returns knee/elbow and the reachable end. */
export function solveTwoBone(rootW, targetW, len1, len2, poleW) {
  const dir = targetW.clone().sub(rootW);
  let d = dir.length();
  const max = len1 + len2 - 0.0002;
  const min = Math.abs(len1 - len2) + 0.0002;
  const reach = Math.min(max, Math.max(min, d));
  if (d < 1e-6) { dir.set(0, -1, 0); d = 1; }
  dir.normalize();
  const a = (len1 * len1 - len2 * len2 + reach * reach) / (2 * reach);
  const h = Math.sqrt(Math.max(0, len1 * len1 - a * a));
  const perp = poleW.clone().sub(rootW);
  perp.addScaledVector(dir, -perp.dot(dir));
  if (perp.lengthSq() < 1e-8) {
    perp.set(0, 0, 1).addScaledVector(dir, -dir.z);
  }
  perp.normalize();
  const joint = rootW.clone().addScaledVector(dir, a).addScaledVector(perp, h);
  const end = rootW.clone().addScaledVector(dir, reach);
  return { joint, end, reachRatio: reach / Math.max(1e-6, d) };
}

function footMatrix(sideKey, ch, A_pelvis) {
  const sx = sideKey === 'L' ? 1 : -1;
  const fx = ch[`f${sideKey}x`] || 0, fl = ch[`f${sideKey}l`] || 0, fz = ch[`f${sideKey}z`] || 0;
  const pitch = ch[`f${sideKey}p`] || 0, yaw = ch[`f${sideKey}y`] || 0;
  const air = Math.min(1, Math.max(0, ch[`f${sideKey}air`] || 0));
  const rot = quatEuler(pitch, yaw, 0);
  // grounded: roll about heel (toe-up) or toe (heel-up) so the contact point stays planted
  const pivot = pitch <= 0 ? (sx > 0 ? PIVOT.heelL : PIVOT.heelR) : (sx > 0 ? PIVOT.toeL : PIVOT.toeR);
  const ground = trans(fx, fl, fz).multiply(about(pivot, rot));
  if (air <= 0) return ground;
  // airborne: the foot hangs off the pelvis, so tucks and flips stay attached
  const ankle = sx > 0 ? PIVOT.ankleL : PIVOT.ankleR;
  const body = A_pelvis.clone().multiply(trans(fx, fl, fz)).multiply(about(ankle, rot));
  return blendMatrices(ground, body, air);
}

function defaultElbow(sideKey) {
  return sideKey === 'L' ? V(0.34, -0.05, -0.42) : V(-0.34, -0.05, -0.42);
}

export function restPose() {
  return {
    px: 0, py: -0.018, pz: 0, prx: 0, pry: 0, prz: 0,
    trx: 0, try: 0, trz: 0, hrx: 0, hry: 0, hrz: 0,
    handLx: HAND_BIND.L.x, handLy: HAND_BIND.L.y, handLz: HAND_BIND.L.z,
    handRx: HAND_BIND.R.x, handRy: HAND_BIND.R.y, handRz: HAND_BIND.R.z,
    elbowLx: defaultElbow('L').x, elbowLy: defaultElbow('L').y, elbowLz: defaultElbow('L').z,
    elbowRx: defaultElbow('R').x, elbowRy: defaultElbow('R').y, elbowRz: defaultElbow('R').z,
    fLx: 0, fLl: 0, fLz: 0, fLp: 0, fLy: 0, fLair: 0,
    fRx: 0, fRl: 0, fRz: 0, fRp: 0, fRy: 0, fRair: 0,
    fL_i: 0, fL_m: 0, fL_r: 0, fL_k: 0, fL_t: 0,
    fR_i: 0, fR_m: 0, fR_r: 0, fR_k: 0, fR_t: 0,
    wLx: 0, wLy: 0, wLz: 0, wRx: 0, wRy: 0, wRz: 0,
    jaw: 0, btx: 0, btz: 0,
    tieX: 0, tieZ: 0, mark1: 0, mark2: 0,
    packX: 0, packY: 0, packZ: 0, packLift: 0,
    radioX: 0, radioY: 0, radioZ: 0,
    mapX: 0, mapY: 0, mapZ: 0, mapPx: 0, mapPy: 0, mapPz: 0,
    mapFoldL: 0, mapFoldR: 0, beadsX: 0, beadsZ: 0,
    shieldX: 0, shieldY: 0, shieldZ: 0, shieldRx: 0, shieldRy: 0, shieldRz: 0,
    swordX: 0, swordY: 0, swordZ: 0, swordRx: 0, swordRy: 0, swordRz: 0,
    coatLx: 0, coatLz: 0, coatRx: 0, coatRz: 0,
    watchRx: 0, watchRz: 0,
    latchY: 0, latchZ: 0,
    pistonLx: 0, pistonLz: 0, pistonRx: 0, pistonRz: 0,
    eyeL: 0, eyeR: 0, centerEye: 0, glow: 1, blink: 0,
    crateX: 0, crateY: 0, crateZ: 0, crateRx: 0, crateRy: 0, crateRz: 0, crateScale: 0,
    lockRx: 0, lockRy: 0, lockRz: 0, handRlock: 0,
    shadesX: 0, shadesY: 0, shadesZ: 0, shadesRx: 0, shadesRy: 0, shadesRz: 0, shadesPop: 1,
    flockRx: 0, flockRy: 0, flockRz: 0,
    wave1x: 0, wave1z: 0, wave2x: 0, wave2z: 0,
    cardX: 0, cardY: 0, cardZ: 0, cardRx: 0, cardRy: 0, cardRz: 0, cardScale: 1,
    drapeRx: 0, drapeRy: 0, drapeRz: 0, fringeRx: 0, fringeRz: 0, bobRx: 0, bobRz: 0,
    // Phase 06: Simone Sparks' poms compress about the grip and her ponytail links lag the head
    pomRx: 0, pomRy: 0, pomRz: 0, pomLx: 0, pomLy: 0, pomLz: 0, pomRScale: 1, pomLScale: 1,
    ponyX: 0, ponyZ: 0, ponyTipX: 0, ponyTipZ: 0,
  };
}

/** Linked pose -> one bind-space matrix A per driver/helper bone. */
export function solvePose(pose) {
  const A = new Map();
  const p = pose;
  const pelvisQ = quatEuler(p.prx, p.pry, p.prz);
  const A_pelvis = trans(p.px, p.py, p.pz).multiply(new THREE.Matrix4().makeRotationFromQuaternion(pelvisQ));
  A.set('pelvis', A_pelvis);
  const A_torso = chain(A_pelvis, PIVOT.waist, quatEuler(p.trx, p.try, p.trz));
  A.set('torso', A_torso);
  A.set('head', chain(A_torso, PIVOT.neck, quatEuler(p.hrx, p.hry, p.hrz)));

  // legs: foot matrix -> linked hip/knee/ankle solve, four fixed segment lengths
  for (const sideKey of ['L', 'R']) {
    const sx = sideKey === 'L' ? 1 : -1;
    const hipBind = sideKey === 'L' ? PIVOT.hipL : PIVOT.hipR;
    const kneeBind = sideKey === 'L' ? PIVOT.kneeL : PIVOT.kneeR;
    const ankleBind = sideKey === 'L' ? PIVOT.ankleL : PIVOT.ankleR;
    const A_foot = footMatrix(sideKey, p, A_pelvis);
    const hipW = hipBind.clone().applyMatrix4(A_pelvis);
    const ankleW = ankleBind.clone().applyMatrix4(A_foot);
    const poleW = V(sx * 0.11, 0.05, 0.75).applyMatrix4(A_pelvis);
    const leg = solveTwoBone(hipW, ankleW, LEG_LEN.thigh, LEG_LEN.shin, poleW);
    const thighDir = leg.joint.clone().sub(hipW);
    const shinDir = leg.end.clone().sub(leg.joint);
    const A_thigh = trans(hipW.x, hipW.y, hipW.z)
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(mapUnit(kneeBind.clone().sub(hipBind), thighDir)))
      .multiply(trans(-hipBind.x, -hipBind.y, -hipBind.z));
    const A_shin = trans(leg.joint.x, leg.joint.y, leg.joint.z)
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(mapUnit(ankleBind.clone().sub(kneeBind), shinDir)))
      .multiply(trans(-kneeBind.x, -kneeBind.y, -kneeBind.z));
    A.set('thigh' + sideKey, A_thigh);
    A.set('shin' + sideKey, A_shin);
    A.set('foot' + sideKey, A_foot);
  }

  // arms: two-bone IK from each shoulder to the hand target (targets ride the torso)
  for (const sideKey of ['L', 'R']) {
    const shoulderBind = sideKey === 'L' ? PIVOT.shoulderL : PIVOT.shoulderR;
    const elbowBind = sideKey === 'L' ? PIVOT.elbowL : PIVOT.elbowR;
    const handBind = HAND_BIND[sideKey];
    const targetLocal = V(p['hand' + sideKey + 'x'], p['hand' + sideKey + 'y'], p['hand' + sideKey + 'z']);
    const elbowLocal = V(p['elbow' + sideKey + 'x'], p['elbow' + sideKey + 'y'], p['elbow' + sideKey + 'z']);
    const S = shoulderBind.clone().applyMatrix4(A_torso);
    const localW = targetLocal.applyMatrix4(A_torso);
    // Phase 7: a planted hand can lock to one fixed bind-space point while the
    // body keeps moving over it (Viper's low three-point landing).  The IK
    // target is corrected so the actual hand pivot (not just the wrist joint)
    // lands on the lock point and does not roll with the forearm.
    const lockOn = sideKey === 'R' && (p.handRlock || 0) > 0;
    const lockW = V(p.lockRx || 0, p.lockRy || 0, p.lockRz || 0);
    const lockT = Math.min(1, Math.max(0, p.handRlock || 0));
    let targetW = localW.clone();
    if (lockOn) targetW.lerp(lockW, lockT);
    const poleW = elbowLocal.applyMatrix4(A_torso);
    const wristQ = quatEuler(p['w' + sideKey + 'x'], p['w' + sideKey + 'y'], p['w' + sideKey + 'z']);
    let A_u, A_l, A_wrist;
    for (let pass = 0; pass < 24; pass += 1) {
      const arm = solveTwoBone(S, targetW, ARM_U_LEN, ARM_L_LEN, poleW);
      const upperDir = arm.joint.clone().sub(S);
      const lowerDir = arm.end.clone().sub(arm.joint);
      A_u = trans(S.x, S.y, S.z)
        .multiply(new THREE.Matrix4().makeRotationFromQuaternion(mapUnit(elbowBind.clone().sub(shoulderBind), upperDir)))
        .multiply(trans(-shoulderBind.x, -shoulderBind.y, -shoulderBind.z));
      A_l = trans(arm.joint.x, arm.joint.y, arm.joint.z)
        .multiply(new THREE.Matrix4().makeRotationFromQuaternion(mapUnit(handBind.clone().sub(elbowBind), lowerDir)))
        .multiply(trans(-elbowBind.x, -elbowBind.y, -elbowBind.z));
      A_wrist = chain(A_l, PIVOT['wrist' + sideKey], wristQ);
      if (!lockOn) break;
      const palmW = HAND_BIND[sideKey].clone().applyMatrix4(A_wrist);
      const err = lockW.clone().sub(palmW).multiplyScalar(lockT);
      if (err.length() < 1e-4) break;
      targetW.add(err);
    }
    A.set('armU' + sideKey, A_u);
    A.set('armL' + sideKey, A_l);
    // wrist helper (Captain): the hand and prop can aim separately from the forearm
    A.set('wrist' + sideKey, A_wrist);
    // finger helpers hang off the wrist when present, else the forearm
    const handBase = A.has('wrist' + sideKey) ? A_wrist : A_l;
    const names = [['index', 'i'], ['middle', 'm'], ['ring', 'r'], ['little', 'k'], ['thumb', 't']];
    for (const [fname, fch] of names) {
      const base = HELPER_REST[fname + sideKey] || V(sxOf(sideKey) * FINGER_BASE[fname].x, FINGER_BASE[fname].y, FINGER_BASE[fname].z);
      const curl = p['f' + sideKey + '_' + fch] || 0;
      A.set(fname + sideKey, chain(handBase, base, quatEuler(fname === 'thumb' ? curl * 0.45 : 0, 0, -sxOf(sideKey) * curl)));
    }
  }
  // jaw opens down and forward around the hinge; bow tie can rock on its knot
  A.set('jaw', chain(A.get('head'), PIVOT.jaw, quatEuler(p.jaw, 0, 0)));
  A.set('bowtie', chain(A_torso, PIVOT.bowtie, quatEuler(p.btx, 0, p.btz)));
  // Phase 6 prop helpers: the tie rocks/straightens around its knot; the two
  // nurse check marks scale up around their paper pivots when the pen ticks.
  A.set('tie', chain(A_torso, PIVOT.tie, quatEuler(p.tieX || 0, 0, p.tieZ || 0)));
  for (const key of ['mark1L', 'mark2L']) {
    const sc = Math.max(0.001, p[key === 'mark1L' ? 'mark1' : 'mark2'] || 0);
    const mtx = trans(PIVOT[key].x, PIVOT[key].y, PIVOT[key].z)
      .multiply(new THREE.Matrix4().makeScale(sc, sc, sc))
      .multiply(trans(-PIVOT[key].x, -PIVOT[key].y, -PIVOT[key].z));
    A.set(key, A.get('wristL').clone().multiply(mtx));
  }
  // Phase 7 prop helpers.  The pack and radio ride the torso with their own
  // lag/jitter; the map is held in torso space so both hands and its creases
  // stay readable; the beads swing from their neck anchor.
  const A_pack = A_torso.clone()
    .multiply(trans(0, p.packLift || 0, 0))
    .multiply(about(PIVOT.pack, quatEuler(p.packX || 0, p.packY || 0, p.packZ || 0)));
  A.set('pack', A_pack);
  A.set('radio', chain(A_torso, PIVOT.radio, quatEuler(p.radioX || 0, p.radioY || 0, p.radioZ || 0)));
  const A_map = A_torso.clone()
    .multiply(trans(PIVOT.map.x + (p.mapPx || 0), PIVOT.map.y + (p.mapPy || 0), PIVOT.map.z + (p.mapPz || 0)))
    .multiply(new THREE.Matrix4().makeRotationFromQuaternion(quatEuler(p.mapX || 0, p.mapY || 0, p.mapZ || 0)))
    .multiply(trans(-PIVOT.map.x, -PIVOT.map.y, -PIVOT.map.z));
  A.set('map', A_map);
  A.set('mapFoldL', A_map.clone().multiply(about(PIVOT.mapFoldL, quatEuler(0, p.mapFoldL || 0, 0))));
  A.set('mapFoldR', A_map.clone().multiply(about(PIVOT.mapFoldR, quatEuler(0, p.mapFoldR || 0, 0))));
  A.set('beads', chain(A_torso, PIVOT.beads, quatEuler(p.beadsX || 0, 0, p.beadsZ || 0)));

  // Phase 8 helpers.  Back gear, lagging coat tails, the wristwatch, visor
  // latch, hydraulic shoulder struts, sequential eye covers and the crate all
  // ride real helper bones.
  const A_shield = A_torso.clone()
    .multiply(trans(p.shieldX || 0, p.shieldY || 0, p.shieldZ || 0))
    .multiply(about(PIVOT.shield, quatEuler(p.shieldRx || 0, p.shieldRy || 0, p.shieldRz || 0)));
  A.set('shield', A_shield);
  const A_sword = A_torso.clone()
    .multiply(trans(p.swordX || 0, p.swordY || 0, p.swordZ || 0))
    .multiply(about(PIVOT.sword, quatEuler(p.swordRx || 0, p.swordRy || 0, p.swordRz || 0)));
  A.set('sword', A_sword);
  A.set('coatL', chain(A_torso, PIVOT.coatL, quatEuler(p.coatLx || 0, 0, p.coatLz || 0)));
  A.set('coatR', chain(A_torso, PIVOT.coatR, quatEuler(p.coatRx || 0, 0, p.coatRz || 0)));
  const wristBase = A.has('wristL') ? A.get('wristL') : A.get('armLL');
  A.set('watch', chain(wristBase, PIVOT.watch, quatEuler(p.watchRx || 0, 0, p.watchRz || 0)));
  A.set('latch', chain(A.get('head'), PIVOT.latch, quatEuler(0, p.latchY || 0, p.latchZ || 0)));
  A.set('pistonL', chain(A_torso, PIVOT.pistonL, quatEuler(p.pistonLx || 0, 0, p.pistonLz || 0)));
  A.set('pistonR', chain(A_torso, PIVOT.pistonR, quatEuler(p.pistonRx || 0, 0, p.pistonRz || 0)));
  const scaleAbout = (piv, sc) => trans(piv.x, piv.y, piv.z)
    .multiply(new THREE.Matrix4().makeScale(sc, sc, sc))
    .multiply(trans(-piv.x, -piv.y, -piv.z));
  // Phase 06 sensor blink: rigs with eye helpers (Chrome Reaper) shutter all
  // three lenses briefly; every other rig has no eyelid bone or morph, so the
  // channel stays at 0 there and no fake human blink is applied.
  const blinkOpen = 1 - Math.max(0, Math.min(1, p.blink || 0)) * 0.98;
  A.set('eyeL', A.get('head').clone().multiply(scaleAbout(PIVOT.eyeL, Math.max(0.001, (p.eyeL || 0) * blinkOpen))));
  A.set('eyeR', A.get('head').clone().multiply(scaleAbout(PIVOT.eyeR, Math.max(0.001, (p.eyeR || 0) * blinkOpen))));
  A.set('centerEye', A.get('head').clone().multiply(scaleAbout(PIVOT.centerEye, Math.max(0.001, (p.centerEye || 0) * blinkOpen))));
  const crateScale = Math.max(0.0001, p.crateScale || 0);
  const A_crate = trans(p.crateX || 0, p.crateY || 0, p.crateZ || 0)
    .multiply(about(PIVOT.crate, quatEuler(p.crateRx || 0, p.crateRy || 0, p.crateRz || 0)))
    .multiply(scaleAbout(PIVOT.crate, crateScale));
  A.set('crate', A_crate);
  // Phase 9 helpers: crown sunglasses (one anchored accessory with a glint pop
  // and a crooked slip), the damped face lock and the two hair-chain links.
  const A_shades = A.get('head').clone()
    .multiply(trans(p.shadesX || 0, p.shadesY || 0, p.shadesZ || 0))
    .multiply(about(PIVOT.shades, quatEuler(p.shadesRx || 0, p.shadesRy || 0, p.shadesRz || 0)))
    .multiply(scaleAbout(PIVOT.shades, p.shadesPop ?? 1));
  A.set('shades', A_shades);
  A.set('lock', chain(A.get('head'), PIVOT.lock, quatEuler(p.flockRx || 0, p.flockRy || 0, p.flockRz || 0)));
  A.set('wave1', chain(A_torso, PIVOT.wave1, quatEuler(p.wave1x || 0, 0, p.wave1z || 0)));
  A.set('wave2', chain(A.get('wave1'), PIVOT.wave2, quatEuler(p.wave2x || 0, 0, p.wave2z || 0)));
  // Phase 05: Vesper Hex's one rigid stage card rides the torso in hand and the head on the brow
  // (offset channels), scales to zero when it vanishes, and the hip drape, fringe and bob ends lag on visual helpers.
  const cs = Math.max(0.001, p.cardScale ?? 1);
  const A_card = A.get('head').clone()
    .multiply(trans(p.cardX || 0, p.cardY || 0, p.cardZ || 0))
    .multiply(about(PIVOT.card, quatEuler(p.cardRx || 0, p.cardRy || 0, p.cardRz || 0)))
    .multiply(scaleAbout(PIVOT.card, cs));
  A.set('card', A_card);
  A.set('drape', chain(A_torso, PIVOT.drape, quatEuler(p.drapeRx || 0, p.drapeRy || 0, p.drapeRz || 0)));
  A.set('fringe', chain(A.get('head'), PIVOT.fringe, quatEuler(p.fringeRx || 0, 0, p.fringeRz || 0)));
  A.set('bob', chain(A.get('head'), PIVOT.bob, quatEuler(p.bobRx || 0, 0, p.bobRz || 0)));
  // Phase 06: Simone Sparks' pom helpers ride her wrists and scale about the grip
  // inside the closed fist; her ponytail root and lower cascade are a two-link
  // chain on the head so the tail lags and settles after the landing.
  for (const sk of ['R', 'L']) {
    const key = 'pom' + sk;
    const sc = Math.max(0.001, p[key + 'Scale'] ?? 1);
    const A_pom = chain(A.get(sk === 'R' ? 'wristR' : 'wristL'), PIVOT[key], quatEuler(p[key + 'x'] || 0, p[key + 'y'] || 0, p[key + 'z'] || 0))
      .multiply(scaleAbout(PIVOT[key], sc));
    A.set(key, A_pom);
  }
  A.set('pony', chain(A.get('head'), PIVOT.pony, quatEuler(p.ponyX || 0, 0, p.ponyZ || 0)));
  A.set('ponyTip', chain(A.get('pony'), PIVOT.ponyTip, quatEuler(p.ponyTipX || 0, 0, p.ponyTipZ || 0)));
  return A;
}

function sxOf(sideKey) {
  return sideKey === 'L' ? 1 : -1;
}

/**
 * Write a solved pose into the hero's real bones.  Local = parentSpace^-1 *
 * (A * T(bindOrigin)); for the flat-root GLBs the parent is the model root, so
 * this is simply A * T(bindOrigin) and the helper bones live beside the drivers.
 */
export function applyPerformancePose(hero, pose) {
  if (!hero || !hero.bones) return;
  const A = solvePose(pose);
  const root = hero.root;
  const all = [...DRIVER_BONES, ...Object.keys(HELPER_REST)];
  if (root) root.updateMatrixWorld(true);
  for (const name of all) {
    const bone = hero.bones.get(name);
    if (!bone) continue;
    const bind = HELPER_REST[name] || BIND[name];
    const M = A.get(name).clone().multiply(trans(bind.x, bind.y, bind.z));
    const parent = bone.parent;
    if (parent && parent !== root) {
      // general nested rig: convert into the bone's true parent space. The
      // parent is a driver written earlier in this pass, so refresh its world
      // matrix first (a bound gameplay clone nests its helpers under drivers).
      parent.updateWorldMatrix(true, false);
      const parentInv = parent.matrixWorld.clone().invert();
      if (root) parentInv.multiply(root.matrixWorld);
      M.premultiply(parentInv);
    }
    M.decompose(bone.position, bone.quaternion, bone.scale);
    bone.updateMatrix();
  }
  if (root) root.updateMatrixWorld(true);
  for (const m of hero.meshes || []) {
    if (m && m.skeleton && typeof m.skeleton.update === 'function') m.skeleton.update();
  }
  // Phase 8 glow channel: drives the imported emissive eye/lens material.
  const glow = Math.max(0, Math.min(1.5, pose.glow ?? 1));
  let mats = hero.emissiveMats;
  if (!mats) {
    mats = [];
    for (const m of hero.meshes || []) {
      const list = m && (Array.isArray(m.material) ? m.material : [m.material]);
      for (const mat of list || []) if (mat && mat.emissiveMap) mats.push(mat);
    }
  }
  for (const mat of mats) {
    if (!mat) continue;
    mat.emissiveIntensity = 0.06 + glow * 2.6;
  }
  hero.glow = glow;
}

/**
 * Phase 06 handoff cleanup: restore every bone to the bind transforms saved at
 * build/bind time (including reparented gameplay helpers), clear any active
 * glow override and refresh the skeleton.  No performance joint offset is left
 * behind when Gallery/Choose closes or a run launches immediately after a tap.
 */
export function clearPerformancePose(hero) {
  if (!hero || !hero.bones) return false;
  const bind = hero.bindLocal;
  if (bind && bind.size) {
    for (const [name, bone] of hero.bones) {
      const rest = bind.get(name);
      if (!bone || !rest) continue;
      bone.position.copy(rest.position);
      bone.quaternion.copy(rest.quaternion);
      bone.scale.copy(rest.scale);
      bone.updateMatrix();
    }
  } else {
    for (const [name, bone] of hero.bones) {
      if (!bone) continue;
      const rest = HELPER_REST[name] || BIND[name];
      if (rest) bone.position.copy(rest);
      bone.quaternion.identity();
      if (name === 'crate') bone.scale.set(0.0001, 0.0001, 0.0001);
      else bone.scale.set(1, 1, 1);
      bone.updateMatrix();
    }
  }
  if (hero.root) hero.root.updateMatrixWorld(true);
  for (const m of hero.meshes || []) {
    if (m && m.skeleton && typeof m.skeleton.update === 'function') m.skeleton.update();
  }
  if (hero.emissiveMats) {
    for (const mat of hero.emissiveMats) if (mat) mat.emissiveIntensity = 0.06 + 2.6;
  }
  hero.glow = 1;
  return true;
}
