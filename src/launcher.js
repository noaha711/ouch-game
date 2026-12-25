// The OUCH! launcher.
//
// A human-scale, original slingshot built to throw a full-size flyer. The rig is
// authored in metres in the root's own space, so the flyer and the machine share
// one scale (no hidden shrink on the frame):
//
//   base        ground skids, bolted foot plates and a turntable pedestal
//   yoke        the rotating deck: straight rails, bolted fork anchor plates and
//               two braced forks; the whole yoke turns with the aim
//   carriage    a padded, wheeled carriage on those rails, with a waist pad,
//               hand grips and toe/heel supports fitted to the flyer
//   elastic     one flat elastic strap per side from a fork anchor to the pouch
//
// One normalised pull (`load` 0..1) moves the carriage, flexes the pouch, drives
// the gauge beacon and hands the same number to `loadingPose()`, which loads the
// flyer through hips and knees. Negative load is the release stroke: the carriage
// snaps forward into the front stop.
import * as THREE from 'three';
import { mergeColored } from './merge.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const UP = new THREE.Vector3(0, 1, 0);
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * World scale of the rig. This is deliberately 1: the frame, the flyer, the
 * draw and the straps are all real metres. The old build scaled the frame to
 * 0.55 while the flyer stayed full size, which shrank the draw to 0.58 m.
 */
export const RIG_SCALE = 1;

/** World-space launcher dimensions (metres), in the rig's root space. */
export const LAUNCHER = {
  x: -10.1,
  deckY: 1.77,              // top of the carriage pad: the flyer's soles stand here
  sledX: -0.4,              // turntable / carriage centre at rest, local to root
  travel: 1.05,             // visible full draw (world metres)
  railTop: 1.593,           // top of the straight rails
  railZ: 0.56,              // rail centres, outboard of the carriage deck
  wheelRadius: 0.14,
  fork: {
    baseX: 0.48,
    baseZ: 0.82,
    tip: { x: 0.17, y: 3.04, z: 0.94 },
    top: 3.2,
  },
  pouch: { x: -0.3, y: 0.78, z: 0.46 },    // band ears, relative to carriage origin
  harness: { x: -0.2, y: 0.82, z: 0.66 },  // legacy waist-bar reference (local to carriage)
  strap: { width: 0.075, thick: 0.02 },    // flat elastic: 7.5 cm wide, 2 cm thick
};

/**
 * The flyer's loaded pose. Joint rotations are authored in the flyer's own
 * aiming frame (`swing` is the current aim yaw), so a strained lean always
 * follows the rails instead of twisting sideways when the yoke turns.
 *
 * `entry` blends from standing on the deck to settled on the carriage.
 * `load` is the same normalised pull that moves the carriage:
 *   low power  -> knees and hips compress into a coiled, lower stance
 *   full draw  -> knees stay bent, hips load into the pad, torso leans back,
 *                 arms pull taut; every frame the shoe soles stay flat
 */
export function loadingPose(load = 0, entry = 1, moves = null, swing = 0) {
  const l = clamp(load, 0, 1);
  const e = clamp(entry, 0, 1);
  const m = (moves && moves.launch) || {};
  const crouchK = m.crouch ?? 1;
  // compression peaks at low power (~15%) and is zero at rest; strain takes over
  // near full draw. Subtracting the rest value keeps 0% a tall ready stance.
  const restComp = Math.exp(-Math.pow(0.15 / 0.27, 2));
  const compress = clamp(
    (Math.exp(-Math.pow((l - 0.15) / 0.27, 2)) - restComp) / (1 - restComp),
    0, 1
  );
  const strain = smooth(0.45, 1, l);

  // pelvis loads back into the pad; chest coils forward at low power and opens
  // into a braced lean at full draw
  const tilt = (0.055 + 0.14 * strain - 0.045 * compress) * e + (m.lean ?? 0) * e;
  const torso = (-0.015 - 0.17 * compress + 0.16 * strain) * e;

  // knees bend, hips sink; the shins cancel thigh + pelvis tilt so soles are flat
  const thighBase = (0.3 + 0.68 * compress + 0.16 * strain) * e * crouchK
    + (m.knee ?? 0) * e * 0.5;
  const thighL = thighBase + (m.thighL ?? 0) * e;
  const thighR = thighBase + (m.thighR ?? 0) * e;

  // arms reach out to the carriage grips, elbows bending in at low power and
  // straightening as the pull comes on
  const reach = (0.5 + 0.1 * compress + 0.25 * strain) * e;
  const spread = (0.14 + 0.05 * strain - 0.03 * compress) * e;
  const elbow = (0.2 + 0.15 * compress - 0.14 * strain) * e;
  const legY = (0.2 + (m.legSpread ?? 0)) * e;
  const head = (0.05 + 0.11 * compress - 0.22 * strain) * e + (m.head ?? 0) * e;

  return {
    yaw: Math.PI / 2 - swing,
    frameYaw: -swing,
    tilt,
    joints: {
      torso: { z: torso, x: 0.02 * e },
      head: { z: head, x: (m.headX ?? 0) * e },
      armUL: { x: reach + (m.armL ?? 0) * e, z: spread + (m.armZ ?? 0) * e },
      armUR: { x: -(reach + (m.armR ?? 0) * e), z: spread * 0.9 },
      armLL: { x: elbow + (m.armLL ?? 0) * e },
      armLR: { x: -(elbow + (m.armLL ?? 0) * e) },
      thighL: { z: thighL, y: legY },
      thighR: { z: thighR, y: -legY },
      shinL: { z: -(thighL + tilt) },
      shinR: { z: -(thighR + tilt) },
    },
  };
}

/** Sit a unit-height cylinder between two points. */
function spanRod(mesh, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz) || 1e-4;
  mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  mesh.quaternion.setFromUnitVectors(UP, new THREE.Vector3(dx / len, dy / len, dz / len));
  mesh.scale.set(1, len, 1);
}

/**
 * Build the rig. `options.sign` is an optional texture for the deck plate.
 */
export function buildLauncher(options = {}) {
  const signMap = options.sign || null;

  const M = {
    orange: new THREE.MeshLambertMaterial({ color: 0xd95a1f }),
    orangeDark: new THREE.MeshLambertMaterial({ color: 0x9d3d14 }),
    steel: new THREE.MeshLambertMaterial({ color: 0x56616b }),
    dark: new THREE.MeshLambertMaterial({ color: 0x252b31 }),
    light: new THREE.MeshLambertMaterial({ color: 0x9aa5ae }),
    chrome: new THREE.MeshLambertMaterial({ color: 0xc6ced5 }),
    brass: new THREE.MeshLambertMaterial({ color: 0xc79a45 }),
    rubber: new THREE.MeshLambertMaterial({ color: 0x242427 }),
    pad: new THREE.MeshLambertMaterial({ color: 0x7d3229 }),
    leather: new THREE.MeshLambertMaterial({ color: 0x8a4a28 }),
    canvas: new THREE.MeshLambertMaterial({ color: 0xd2b98a }),
    hazard: new THREE.MeshLambertMaterial({ color: 0xf2c230 }),
  };
  const beaconMat = new THREE.MeshLambertMaterial({ color: 0x8a2016, emissive: 0x2a0604 });
  const signMat = signMap
    ? new THREE.MeshLambertMaterial({ map: signMap })
    : new THREE.MeshLambertMaterial({ color: 0x23282d });

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const addBox = (parent, size, pos, mat, rot = null) => {
    const m = new THREE.Mesh(boxGeo, mat);
    m.scale.set(size[0], size[1], size[2]);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const addCyl = (parent, rTop, rBot, h, pos, mat, rot = null, seg = 12) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const rod = (parent, a, b, r, mat, seg = 8) => {
    const ax = new THREE.Vector3(a[0], a[1], a[2]);
    const bx = new THREE.Vector3(b[0], b[1], b[2]);
    const len = ax.distanceTo(bx) || 1e-4;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
    m.position.copy(ax).add(bx).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, bx.clone().sub(ax).normalize());
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const bolt = (parent, pos, axis, mat = M.chrome, r = 0.03) => {
    const rot = axis[0] ? [0, 0, -Math.PI / 2] : axis[2] ? [Math.PI / 2, 0, 0] : null;
    addCyl(parent, r, r, 0.04, [pos[0] + (axis[0] ? -axis[0] * 0.02 : 0), pos[1] + (axis[1] ? -axis[1] * 0.02 : 0), pos[2] + (axis[2] ? -axis[2] * 0.02 : 0)], mat, rot, 6);
  };

  const root = new THREE.Group();
  root.name = 'slingRig';

  /* -------------------------------------------------------------- the base */
  // Ground skids and a turntable pedestal. This part does not rotate with aim.
  const base = new THREE.Group();
  base.name = 'slingBase';
  const BF = new THREE.Group();
  for (const s of [-1, 1]) {
    addBox(BF, [2.7, 0.16, 0.22], [0, 0.16, s * 0.86], M.dark);
    addBox(BF, [2.5, 0.05, 0.24], [0, 0.25, s * 0.86], M.orange);
    for (let i = 0; i < 7; i += 1) {
      addBox(BF, [0.2, 0.06, 0.245], [-1.05 + i * 0.35, 0.25, s * 0.86], i % 2 ? M.dark : M.hazard);
    }
    for (const x of [-0.92, 0.92]) {
      addBox(BF, [0.44, 0.07, 0.44], [x, 0.035, s * 0.86], M.steel);
      for (const dx of [-0.14, 0.14]) for (const dz of [-0.14, 0.14]) {
        bolt(BF, [x + dx, 0.08, s * 0.86 + dz], [0, 1, 0], M.chrome, 0.028);
      }
    }
  }
  for (const x of [-0.92, 0.92]) {
    addBox(BF, [0.24, 0.14, 1.92], [x, 0.15, 0], M.steel);
    addBox(BF, [0.16, 0.06, 2.0], [x, 0.23, 0], M.orangeDark);
  }
  // pedestal column, flange, gussets and the turntable ring
  addCyl(BF, 0.46, 0.58, 0.95, [0, 0.72, 0], M.steel, null, 18);
  addCyl(BF, 0.72, 0.72, 0.10, [0, 0.29, 0], M.dark, null, 20);
  addCyl(BF, 0.58, 0.58, 0.12, [0, 1.24, 0], M.brass, null, 20);
  addCyl(BF, 0.5, 0.5, 0.05, [0, 1.31, 0], M.chrome, null, 20);
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    const cx = Math.cos(a) * 0.5;
    const cz = Math.sin(a) * 0.5;
    addBox(BF, [0.12, 0.62, 0.5], [cx, 0.56, cz], M.orangeDark, [0, -a, 0.62]);
  }
  for (let i = 0; i < 8; i += 1) {
    const a = i * Math.PI * 0.25;
    bolt(BF, [Math.cos(a) * 0.44, 1.34, Math.sin(a) * 0.44], [0, 1, 0], M.chrome, 0.035);
  }
  // hazard collar on the pedestal
  for (let i = 0; i < 10; i += 1) {
    const a = i * Math.PI * 0.2;
    addBox(BF, [0.05, 0.34, 0.24], [Math.cos(a) * 0.45, 0.8, Math.sin(a) * 0.45], i % 2 ? M.hazard : M.dark, [0, -a, 0]);
  }
  BF.position.x = LAUNCHER.sledX;
  mergeColored(BF);
  base.add(BF);
  root.add(base);

  /* -------------------------------------------------------------- the yoke */
  // Everything that aims: deck, straight rails, bolted fork plates and forks.
  // Its pivot is the launch point itself (root local x = sledX), so turning the
  // yoke never slides the carriage sideways off its rails.
  const yoke = new THREE.Group();
  yoke.name = 'slingYoke';
  yoke.position.x = LAUNCHER.sledX;
  root.add(yoke);

  const YF = new THREE.Group();
  // deck plate: top at y = 1.44
  addBox(YF, [2.95, 0.12, 2.16], [-0.55, 1.38, 0], M.steel);
  addBox(YF, [2.75, 0.035, 1.96], [-0.55, 1.445, 0], M.dark);
  for (const s of [-1, 1]) {
    addBox(YF, [2.95, 0.13, 0.08], [-0.55, 1.38, s * 1.06], M.orange);
    for (let i = 0; i < 8; i += 1) {
      addBox(YF, [0.2, 0.135, 0.085], [-1.78 + i * 0.36, 1.38, s * 1.065], i % 2 ? M.dark : M.hazard);
    }
  }
  // rear dash and sign, facing the camera. The dash stays below the wheel tops
  // so the wheels on the straight rails read from behind at every pull.
  addBox(YF, [0.08, 0.38, 1.34], [-2.02, 1.56, 0], M.orangeDark);
  addBox(YF, [0.08, 0.16, 0.32], [-2.02, 1.79, 0], M.steel);
  if (signMap) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.22), signMat);
    sign.position.set(-2.065, 1.54, 0);
    sign.rotation.y = -Math.PI / 2;
    YF.add(sign);
  }

  // straight rails on bolted sleepers, with hard end stops
  const railLen = 2.42;
  const railX = -0.41;
  for (const s of [-1, 1]) {
    const z = s * LAUNCHER.railZ;
    addBox(YF, [railLen, 0.10, 0.13], [railX, 1.505, z], M.steel);
    addBox(YF, [railLen, 0.035, 0.09], [railX, 1.575, z], M.chrome);
    for (let i = 0; i < 5; i += 1) {
      const x = -1.47 + i * 0.56;
      addBox(YF, [0.18, 0.09, 0.3], [x, 1.475, z], M.dark);
      addBox(YF, [0.14, 0.055, 0.19], [x, 1.53, z], M.light);
      bolt(YF, [x, 1.56, s * 0.69], [0, 1, 0], M.chrome, 0.024);
      bolt(YF, [x, 1.56, s * 0.43], [0, 1, 0], M.chrome, 0.024);
    }
    // end stops: rear at full draw, front where the carriage snaps forward
    addBox(YF, [0.14, 0.24, 0.24], [-1.62, 1.68, z], M.orange);
    addBox(YF, [0.07, 0.2, 0.2], [-1.54, 1.68, z], M.rubber);
    addBox(YF, [0.14, 0.24, 0.24], [0.79, 1.68, z], M.orange);
    addBox(YF, [0.07, 0.2, 0.2], [0.71, 1.68, z], M.rubber);
  }

  // Two braced forks bolted to the deck. Each fork is a bolted base plate, a
  // main post, front and rear diagonal braces, and a split head carrying a
  // bolted anchor plate that the flat elastic cleats into.
  const tipLocal = [];
  for (const s of [-1, 1]) {
    const z = s * LAUNCHER.fork.baseZ;
    // base plate + four deck bolts
    addBox(YF, [0.38, 0.05, 0.4], [LAUNCHER.fork.baseX, 1.485, z], M.brass);
    for (const dx of [-0.14, 0.14]) for (const dz of [-0.15, 0.15]) {
      bolt(YF, [LAUNCHER.fork.baseX + dx, 1.52, z + dz], [0, 1, 0], M.chrome, 0.03);
    }
    // main post and its split head
    rod(YF, [LAUNCHER.fork.baseX, 1.5, z], [0.34, 2.52, s * 0.93], 0.078, M.orange, 10);
    addCyl(YF, 0.12, 0.12, 0.16, [0.34, 2.54, s * 0.93], M.dark, [0, 0, 0], 10);
    rod(YF, [0.34, 2.54, s * 0.96], [0.3, 3.1, s * 1.24], 0.056, M.orange, 9);
    rod(YF, [0.34, 2.54, s * 0.86], [0.3, 3.1, s * 0.61], 0.056, M.orange, 9);
    addCyl(YF, 0.07, 0.07, 0.07, [0.3, 3.12, s * 1.24], M.steel, null, 9);
    addCyl(YF, 0.07, 0.07, 0.07, [0.3, 3.12, s * 0.61], M.steel, null, 9);
    // diagonal braces to bolted shoes on the deck
    for (const bx of [0.05, 0.91]) {
      addBox(YF, [0.18, 0.06, 0.2], [bx, 1.48, z], M.steel);
      bolt(YF, [bx - 0.05, 1.515, z], [0, 1, 0], M.chrome, 0.024);
      bolt(YF, [bx + 0.05, 1.515, z], [0, 1, 0], M.chrome, 0.024);
      rod(YF, [bx, 1.5, z], [0.37, 2.16, s * 0.92], 0.042, M.light, 8);
    }
    // anchor plate bolted across the fork tines, offset out of the flight path
    addBox(YF, [0.07, 0.2, 0.34], [0.265, 3.04, s * 0.92], M.brass);
    addBox(YF, [0.1, 0.075, 0.27], [0.21, 3.04, s * 0.92], M.steel);
    for (const dy of [-0.06, 0.06]) for (const dz of [-0.125, 0.125]) {
      bolt(YF, [0.21, 3.04 + dy, s * 0.92 + dz], [-1, 0, 0], M.chrome, 0.026);
    }
    // clevis and band lug behind the plate
    addBox(YF, [0.15, 0.12, 0.14], [0.17, 3.04, s * 0.94], M.dark);
    addCyl(YF, 0.042, 0.042, 0.2, [0.115, 3.04, s * 0.94], M.chrome, [0, 0, Math.PI / 2], 10);
    tipLocal.push(new THREE.Vector3(LAUNCHER.fork.tip.x, LAUNCHER.fork.tip.y, s * LAUNCHER.fork.tip.z));
  }
  // low front tie beam under the forks, below the flight path
  addBox(YF, [0.16, 0.1, 1.72], [0.74, 1.47, 0], M.steel);

  // aim vane and tension gauge on the deck (both outside the flight corridor)
  const vane = new THREE.Group();
  vane.position.set(-1.86, 1.76, 0.52);
  vane.name = 'slingVane';
  const vaneShaft = addCyl(vane, 0.035, 0.035, 0.5, [0, 0.2, 0], M.dark, null, 8);
  vaneShaft.castShadow = true;
  addBox(vane, [0.06, 0.06, 0.06], [0, 0.46, 0], M.steel);
  addBox(vane, [0.36, 0.035, 0.28], [0.05, 0.63, 0], M.hazard, [0.0, 0, 0]);
  addBox(vane, [0.14, 0.05, 0.34], [-0.08, 0.63, 0], M.orangeDark);
  mergeColored(vane);
  yoke.add(vane);

  const gauge = new THREE.Group();
  gauge.position.set(-2.07, 1.88, 0);
  gauge.name = 'slingGauge';
  addCyl(gauge, 0.15, 0.15, 0.07, [0, 0, 0], M.steel, [0, 0, Math.PI / 2], 16);
  addCyl(gauge, 0.12, 0.12, 0.02, [-0.045, 0, 0], M.canvas, [0, 0, Math.PI / 2], 16);
  const needle = addBox(gauge, [0.015, 0.12, 0.02], [0, 0.05, 0], M.orange);
  const gaugePivot = new THREE.Group();
  gaugePivot.position.set(-0.06, 0, 0);
  gauge.remove(needle);
  gaugePivot.add(needle);
  needle.position.set(0, 0.045, 0);
  mergeColored(gauge);
  gauge.add(gaugePivot);
  yoke.add(gauge);

  const beacon = new THREE.Group();
  beacon.position.set(0.34, 2.72, 1.02);
  beacon.name = 'slingBeacon';
  addCyl(beacon, 0.06, 0.07, 0.09, [0, 0, 0], M.dark, null, 10);
  const beaconLamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), beaconMat);
  beaconLamp.position.y = 0.085;
  beacon.add(beaconLamp);
  addCyl(beacon, 0.07, 0.07, 0.035, [0, 0.175, 0], M.orange, null, 10);
  yoke.add(beacon);

  mergeColored(YF);
  yoke.add(YF);

  /* ---------------------------------------------------------- the carriage */
  // `sled` is the padded carriage. Its origin is the pad top under the flyer's
  // hips, so y=0 is the standing surface. It slides only along local x; z stays 0
  // at every yaw, so it never leaves the centre of the rails.
  const sled = new THREE.Group();
  sled.name = 'slingCarriage';
  sled.position.set(0, LAUNCHER.deckY, 0);
  yoke.add(sled);

  const CF = new THREE.Group();
  // steel carriage frame and padded standing deck (top at local y = 0). It
  // reaches forward under the shoes so the toe stops sit on the deck.
  addBox(CF, [1.32, 0.07, 0.96], [0.16, -0.055, 0], M.steel);
  addBox(CF, [1.24, 0.04, 0.86], [0.16, -0.02, 0], M.rubber);
  for (const s of [-1, 1]) {
    addBox(CF, [1.34, 0.11, 0.07], [0.16, -0.01, s * 0.45], M.orange);
    addBox(CF, [1.1, 0.065, 0.1], [0.16, -0.14, s * LAUNCHER.railZ], M.dark);
    addBox(CF, [0.2, 0.05, 0.09], [-0.42, -0.01, s * 0.45], M.hazard);
    addBox(CF, [0.2, 0.05, 0.09], [0.72, -0.01, s * 0.45], M.hazard);
  }
  // padded carriage back: an open, low cradle. Two bolted side uprights carry
  // leather hip bolsters; the centre stays open so the flyer's hips, bent knees
  // and planted shoes read from behind, with the tensioned pouch slung below.
  addBox(CF, [0.08, 0.09, 0.82], [-0.285, 0.2, 0], M.steel);
  for (const s of [-1, 1]) {
    addBox(CF, [0.08, 0.7, 0.08], [-0.285, 0.55, s * 0.39], M.orange);
    bolt(CF, [-0.285, 0.84, s * 0.39], [-1, 0, 0], M.chrome, 0.03);
    bolt(CF, [-0.285, 0.27, s * 0.39], [-1, 0, 0], M.chrome, 0.03);
    addBox(CF, [0.2, 0.07, 0.06], [-0.19, 0.23, s * 0.34], M.dark);
    // padded hip bolster with two stitched leather rolls
    addBox(CF, [0.15, 0.42, 0.15], [-0.235, 0.56, s * 0.31], M.leather);
    addBox(CF, [0.04, 0.38, 0.045], [-0.315, 0.56, s * 0.31], M.pad);
    addBox(CF, [0.13, 0.06, 0.16], [-0.235, 0.79, s * 0.31], M.pad);
    addBox(CF, [0.13, 0.06, 0.16], [-0.235, 0.33, s * 0.31], M.pad);
  }
  // rear push/tow handle under the pad, below the body
  addBox(CF, [0.08, 0.08, 0.74], [-0.5, 0.06, 0], M.steel);
  addBox(CF, [0.07, 0.24, 0.07], [-0.5, -0.06, -0.34], M.dark);
  addBox(CF, [0.07, 0.24, 0.07], [-0.5, -0.06, 0.34], M.dark);
  mergeColored(CF);
  sled.add(CF);

  // four steel wheels riding the straight rails
  const wheels = [];
  const wheelR = LAUNCHER.wheelRadius;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.34, LAUNCHER.railTop + wheelR - LAUNCHER.deckY, sz * LAUNCHER.railZ);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.09, 14), M.rubber);
    tire.rotation.x = Math.PI / 2;
    tire.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.56, wheelR * 0.56, 0.11, 10), M.brass);
    hub.rotation.x = Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.2, wheelR * 0.2, 0.13, 8), M.orange);
    cap.rotation.x = Math.PI / 2;
    pivot.add(tire, hub, cap);
    mergeColored(pivot);
    sled.add(pivot);
    wheels.push(pivot);
  }

  // A tensioned leather/canvas pouch slung under the hips across the open back
  // of the carriage. Side wings rise to the two band ears at pouchEarLocal;
  // scaling from one pull value pulls the pouch taut as the straps load.
  const pouch = new THREE.Group();
  pouch.name = 'slingPouch';
  pouch.position.set(0, 0.68, 0);
  const pouchParts = new THREE.Group();
  addBox(pouchParts, [0.06, 0.2, 0.62], [-0.3, -0.06, 0], M.leather);
  addBox(pouchParts, [0.03, 0.14, 0.5], [-0.34, -0.06, 0], M.canvas);
  addBox(pouchParts, [0.075, 0.055, 0.66], [-0.3, 0.05, 0], M.pad);
  addBox(pouchParts, [0.075, 0.055, 0.66], [-0.3, -0.17, 0], M.pad);
  for (const s of [-1, 1]) {
    addBox(pouchParts, [0.07, 0.09, 0.24], [-0.3, 0.04, s * 0.16], M.leather);
    addBox(pouchParts, [0.06, 0.26, 0.15], [-0.3, 0.03, s * 0.375], M.leather, [s * 0.78, 0, 0]);
    addBox(pouchParts, [0.025, 0.16, 0.1], [-0.335, 0.03, s * 0.375], M.canvas, [s * 0.78, 0, 0]);
    addBox(pouchParts, [0.09, 0.16, 0.15], [-0.3, 0.1, s * 0.46], M.leather);
    addCyl(pouchParts, 0.06, 0.06, 0.1, [-0.3, 0.1, s * 0.545], M.brass, [Math.PI / 2, 0, 0], 10);
    addBox(pouchParts, [0.045, 0.065, 0.075], [-0.35, 0.0, s * 0.22], M.brass);
  }
  mergeColored(pouchParts);
  pouch.add(pouchParts);
  sled.add(pouch);

  // hand grips, fitted to the flyer by setHands(); each is tied to the carriage
  // frame by a steel grip rod
  const grips = [];
  const gripRods = [];
  const gripMounts = [
    new THREE.Vector3(-0.24, 0.64, -0.42),
    new THREE.Vector3(-0.24, 0.64, 0.42),
  ];
  for (let i = 0; i < 2; i += 1) {
    const grip = new THREE.Group();
    grip.name = i === 0 ? 'slingGripL' : 'slingGripR';
    addCyl(grip, 0.038, 0.038, 0.19, [0, 0, 0], M.leather, [Math.PI / 2, 0, 0], 10);
    addCyl(grip, 0.022, 0.022, 0.23, [0, 0, 0], M.chrome, [Math.PI / 2, 0, 0], 8);
    addCyl(grip, 0.052, 0.052, 0.035, [0, 0, -0.1], M.orange, [Math.PI / 2, 0, 0], 10);
    mergeColored(grip);
    grip.position.copy(gripMounts[i]).setZ(i === 0 ? -0.66 : 0.66);
    sled.add(grip);
    grips.push(grip);
    const rodMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 8), M.steel);
    rodMesh.castShadow = true;
    sled.add(rodMesh);
    gripRods.push(rodMesh);
  }

  // foot supports: toe stops and heel cups under each actual shoe sole, fitted
  // by setFeet() every frame so the support follows the planted sole
  const feet = [];
  for (let i = 0; i < 2; i += 1) {
    const foot = new THREE.Group();
    foot.name = i === 0 ? 'slingFootL' : 'slingFootR';
    const fp = new THREE.Group();
    addBox(fp, [0.05, 0.075, 0.17], [0.255, 0.0375, 0], M.orange);
    addBox(fp, [0.085, 0.035, 0.19], [0.22, 0.018, 0], M.steel);
    addBox(fp, [0.035, 0.06, 0.15], [-0.055, 0.03, 0], M.steel);
    addBox(fp, [0.2, 0.022, 0.035], [0.09, 0.011, 0.095], M.dark);
    addBox(fp, [0.2, 0.022, 0.035], [0.09, 0.011, -0.095], M.dark);
    mergeColored(fp);
    foot.add(fp);
    sled.add(foot);
    feet.push(foot);
  }

  /* -------------------------------------------------------- dimensions/data */
  const H = LAUNCHER.harness;
  const harnessLocal = [
    new THREE.Vector3(LAUNCHER.pouch.x, LAUNCHER.pouch.y, -LAUNCHER.pouch.z),
    new THREE.Vector3(LAUNCHER.pouch.x, LAUNCHER.pouch.y, LAUNCHER.pouch.z),
  ];
  const barLocal = [
    new THREE.Vector3(H.x, H.y + 0.04, -H.z),
    new THREE.Vector3(H.x, H.y + 0.04, H.z),
  ];
  const pouchLocal = new THREE.Vector3(0, 0.85, 0);
  const tipRoot = tipLocal.map((p) => p.clone().add(new THREE.Vector3(LAUNCHER.sledX, 0, 0)));
  const earRoot = harnessLocal.map((p) => p.clone().add(new THREE.Vector3(LAUNCHER.sledX, LAUNCHER.deckY, 0)));

  let load = 0;
  let pull = 0;

  /** Drive the whole rig from one normalised pull: 1 is a full draw, <0 is the snap. */
  function setLoad(value, swing = 0) {
    load = clamp(value, -0.21, 1.06);
    pull = clamp(load, 0, 1.06);
    const v = load;
    // carriage travels only on local x, backed by one normalised value
    sled.position.x = -v * LAUNCHER.travel;
    sled.position.z = 0;
    // the yoke turns with the aim; the carriage stays centred on its straight rails
    yoke.rotation.y = -swing;
    // wheels roll with the carriage
    const roll = -sled.position.x / wheelR;
    for (const w of wheels) w.rotation.z = roll;
    // gauge needle climbs with pull; beacon heats with tension
    gaugePivot.rotation.x = clamp(pull, 0, 1) * Math.PI * 1.25 - Math.PI * 0.62;
    const bright = clamp(pull, 0, 1);
    beaconMat.emissive.setRGB(0.16 + bright * 0.9, 0.02 + bright * 0.22, 0.02);
    // the pouch pulls taut and narrow as the straps take the load
    const t = clamp(load, 0, 1);
    pouch.scale.set(1 + 0.08 * t, 1 + 0.04 * t, 1 - 0.055 * t);
    root.updateMatrixWorld(true);
  }

  const hands = [null, null];
  const tmp = new THREE.Vector3();

  /** Fit the grips to the flyer's hands (world points), and tie them to the carriage.
   *  Passing null resets that grip to its mount, clearing the cached hand fit. */
  function setHands(a, b) {
    hands[0] = a || null;
    hands[1] = b || null;
    root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i += 1) {
      const hand = hands[i];
      if (!hand) {
        grips[i].position.copy(gripMounts[i]).setZ(i === 0 ? -0.66 : 0.66);
        tmp.copy(grips[i].position);
        spanRod(gripRods[i], gripMounts[i], tmp);
        continue;
      }
      tmp.copy(hand);
      sled.worldToLocal(tmp);
      grips[i].position.copy(tmp);
      spanRod(gripRods[i], gripMounts[i], tmp);
    }
  }

  /** Fit the toe/heel supports under the flyer's actual shoe soles (world points).
   *  Passing null clears the cached sole point and returns the support to rest. */
  function setFeet(a, b) {
    const pts = [a, b];
    root.updateMatrixWorld(true);
    for (let i = 0; i < 2; i += 1) {
      if (!pts[i]) {
        feet[i].position.set(0.09, 0.03, i === 0 ? -0.11 : 0.11);
        delete feet[i].userData.sole;
        continue;
      }
      tmp.copy(pts[i]);
      sled.worldToLocal(tmp);
      feet[i].position.set(tmp.x, tmp.y, tmp.z);
      feet[i].userData.sole = tmp.clone();
    }
  }

  /** Drop every flyer-fitted offset before handing the elastic back to the pouch. */
  function clearHeld() {
    setHands(null, null);
    setFeet(null, null);
  }

  /** The two live elastic endpoints: fork tip and the moving pouch ear. */
  function bandEnds(i, outTip, outEar) {
    tipPoint(i, outTip);
    pouchEar(i, outEar);
  }

  function tipPoint(i, out) {
    return yoke.localToWorld(out.copy(tipLocal[i]));
  }
  function pouchEar(i, out) {
    return sled.localToWorld(out.copy(harnessLocal[i]));
  }
  // Legacy helper: when hands have been fitted the elastic reference follows
  // them; the live band ends come from pouchEar(). Without hands it is the ear.
  function harnessPoint(i, out) {
    const hand = hands[i];
    if (hand) return out.set(hand.x + 0.03, hand.y, hand.z);
    return pouchEar(i, out);
  }
  function barPoint(i, out) {
    return sled.localToWorld(out.copy(barLocal[i]));
  }
  function pouchPoint(out) {
    return sled.localToWorld(out.copy(pouchLocal));
  }
  function gripPoint(i, out) {
    return grips[i].localToWorld(out.set(0, 0, 0));
  }
  function faceNormal(out) {
    yoke.getWorldQuaternion(dummyQuat);
    return out.set(1, 0, 0).applyQuaternion(dummyQuat).normalize();
  }
  const dummyQuat = new THREE.Quaternion();

  setLoad(0);
  setHands(null, null);
  root.updateMatrixWorld(true);

  return {
    root,
    base,
    yoke,
    sled,
    carriage: sled,
    pouch,
    grips,
    wheels,
    beacon,
    vane,
    gauge,
    forks: [],
    arms: [],
    get load() { return load; },
    get pull() { return clamp(load, 0, 1); },
    setLoad,
    setHands,
    setFeet,
    clearHeld,
    bandEnds,
    get hands() { return hands; },
    get feet() { return feet; },
    deckTop: LAUNCHER.deckY * RIG_SCALE,
    tipPoint,
    pouchEar,
    pouchPoint,
    harnessPoint,
    barPoint,
    gripPoint,
    faceNormal,
    // overall world-space dimensions
    height: LAUNCHER.fork.top,
    width: 2.48,
    draw: LAUNCHER.travel * RIG_SCALE,
    strap: { ...LAUNCHER.strap },
    rail: { z: LAUNCHER.railZ, top: LAUNCHER.railTop, length: railLen },
    restPouch: harnessLocal.map((p) => p.clone().add(new THREE.Vector3(LAUNCHER.sledX, LAUNCHER.deckY, 0))),
    restTip: tipRoot,
    restHarness: harnessLocal,
    bandRest: tipRoot.map((p, i) => Math.hypot(
      p.x - earRoot[i].x,
      p.y - earRoot[i].y,
      p.z - earRoot[i].z
    )),
  };
}
