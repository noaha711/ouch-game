// The park's green dragon.
//
// One original creature, built from primitives, that circles the whole theme
// park on a closed track: a long body, a horned head with a working jaw, four
// scalloped wings, a spine of plates and a tail that whips behind it. It is
// drawn, not simulated, so it costs the physics world nothing until the flyer
// actually touches it.
//
// The rules it follows:
//
//   It flies a designed track. A closed spline round the fence line, high enough
//   to clear the wheel and the drop tower, with a slow wander on top so no two
//   laps are the same. It never teleports: every change of state moves it through
//   the air it can be seen crossing.
//
//   It breathes fire on its own clock. A cone of particles out of the mouth, a
//   real light at the flame, and a sound. The fire is a picture: it burns nothing,
//   scores nothing and cannot hurt the flyer.
//
//   It can be hit. A swept-sphere test against the flyer's body parts, the same
//   one the birds and the fairies use. A hit knocks it out of the sky, it tumbles
//   and bounces, then climbs back to its track on a curve the player can watch.
//
//   It can never break the level. No rigid body, no collider, no joint. If it is
//   ever lost (a bad number, a fall through the floor) the next frame puts it
//   back on its track.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const HUB = { x: 80, z: 0 };
const FENCE_R = 114;

/** The track, in travel order: a lap of the fence line, inside it. The heights
 *  clear the big wheel (40 m) and the drop tower (36 m) with room for a wing. */
export const DRAGON_PATH = [
  { x: 184, y: 32, z: 0 },     // east, over the midway
  { x: 153, y: 44, z: 73 },    // north-east, over the new land
  { x: 80, y: 46, z: 104 },    // north, over the big wheel
  { x: 7, y: 34, z: 73 },      // north-west
  { x: -24, y: 30, z: 0 },     // west, over the main gate
  { x: 7, y: 34, z: -73 },     // south-west
  { x: 80, y: 34, z: -104 },   // south
  { x: 153, y: 34, z: -73 },   // south-east
];

/** The dragon's own numbers. One table, read by the model, the flight, the fire
 *  and the test. */
export const DRAGON = {
  speed: 13.5,          // metres per second along the track
  cruise: 34,           // the height it returns to after a knock
  hitRadius: 3.6,       // the body sphere the flyer has to reach
  headRadius: 1.9,
  fireEvery: [9, 15],   // seconds between breaths
  fireTime: 1.7,        // how long one breath lasts
  downTime: 3.6,        // seconds on the ground before it climbs back
  recoverTime: 3.4,     // seconds of climbing back to the track
  points: 6000,
};

/**
 * Two creatures, one skeleton. The green dragon keeps the park by day; the ember
 * dragon is the second one: smaller, rust red with a burnt back, paler horn and a
 * blue-white breath that reads against the green one's orange fire. Everything
 * else — the model, the flight, the hit, the recovery — is the same code.
 */
export const DRAGON_PALETTES = {
  green: {
    body: 0x469a52,
    back: 0x2c6b39,
    belly: 0xb9d47a,
    spine: 0x24512f,
    horn: 0xe2d9b6,
    claw: 0x2b2b2b,
    eye: 0xffc23a,
    pupil: 0x141414,
    mouth: 0x8a2b2b,
    tooth: 0xf4eeda,
    wing: 0x4f9a52,
    emissive: 0x1d4a24,
    light: 0xff8a3a,
    fire: [1, 1, 1],
    scale: 1.3,
  },
  ember: {
    body: 0x8f3b26,
    back: 0x5c2417,
    belly: 0xf3c07a,
    spine: 0x3d1710,
    horn: 0xffe8c9,
    claw: 0x241d1a,
    eye: 0xffe14a,
    pupil: 0x1a0f0c,
    mouth: 0x6e1d1d,
    tooth: 0xfff6e6,
    wing: 0xb4482a,
    emissive: 0x4a1a0c,
    light: 0x9fd7ff,
    fire: [0.55, 0.85, 1.45],
    scale: 1.12,
  },
};

// the palette the geometry builders read: set from the variant that is being
// built, so one set of builders paints both creatures
const C = { ...DRAGON_PALETTES.green };

/* ------------------------------------------------------------------ drawing */

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function tint(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** A cloned primitive, placed, coloured and made merge-ready. */
function part(geometry, color, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const geo = geometry.clone();
  geo.deleteAttribute('uv');
  geo.applyMatrix4(_m.compose(
    _p.set(pos[0], pos[1], pos[2]),
    _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])),
    _s.set(scale[0], scale[1], scale[2]),
  ));
  const out = geo.toNonIndexed();
  if (out !== geo) geo.dispose();
  return tint(out, color);
}

function merge(parts) {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/** The second track: an inner circuit over the midway, lower and tighter than
 *  the green dragon's lap of the fence, and turned the other way, so the two
 *  cross a few times a lap instead of flying side by side. */
export const EMBER_PATH = [
  { x: 146, y: 26, z: 20 },
  { x: 118, y: 31, z: 58 },
  { x: 62, y: 28, z: 64 },
  { x: 26, y: 24, z: 32 },
  { x: 22, y: 26, z: -18 },
  { x: 58, y: 30, z: -54 },
  { x: 118, y: 28, z: -48 },
  { x: 150, y: 22, z: -10 },
];

/** The wing's outline, in the plane of the wing: span along +X, chord along Y.
 *  Four fingers with a scallop between each pair, which is what makes a wing
 *  read as a wing and not as a sheet. */
function wingShape() {
  const s = new THREE.Shape();
  s.moveTo(0.15, 0.55);
  s.lineTo(2.3, 0.85);          // the elbow
  s.lineTo(4.6, 1.0);           // the wrist
  s.lineTo(6.7, 0.55);          // finger 1
  s.quadraticCurveTo(6.0, -0.1, 6.3, -0.95);   // scallop, finger 2
  s.quadraticCurveTo(5.4, -1.15, 5.1, -2.0);   // scallop, finger 3
  s.quadraticCurveTo(3.9, -1.7, 3.3, -2.25);   // scallop, finger 4
  s.quadraticCurveTo(1.6, -1.6, 0.5, -1.35);   // trailing edge back to the body
  s.closePath();
  return s;
}

const WING_GEO = new THREE.ShapeGeometry(wingShape(), 18);

/** The bones of one wing: shoulder, upper arm, elbow, forearm, wrist and the
 *  four fingers, as one merged mesh. */
function wingBones() {
  const parts = [
    part(new THREE.SphereGeometry(0.34, 8, 6), C.back, { pos: [0.05, 0, 0] }),
    part(new THREE.CylinderGeometry(0.2, 0.16, 2.3, 6), C.back, { pos: [1.2, 0.42, 0], rot: [0, 0, -1.36] }),
    part(new THREE.SphereGeometry(0.24, 8, 6), C.back, { pos: [2.3, 0.85, 0] }),
    part(new THREE.CylinderGeometry(0.15, 0.11, 2.4, 6), C.back, { pos: [3.45, 0.93, 0], rot: [0, 0, -1.5] }),
    part(new THREE.SphereGeometry(0.18, 8, 6), C.back, { pos: [4.6, 1.0, 0] }),
  ];
  // the fingers, fanned from the wrist to each tip of the outline
  const tips = [[6.7, 0.55], [6.3, -0.95], [5.1, -2.0], [3.3, -2.25]];
  for (const [tx, ty] of tips) {
    const dx = tx - 4.6;
    const dy = ty - 1.0;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    parts.push(part(new THREE.CylinderGeometry(0.075, 0.045, len, 5), C.back, {
      pos: [4.6 + dx / 2, 1.0 + dy / 2, 0],
      rot: [0, 0, ang - Math.PI / 2],
    }));
    parts.push(part(new THREE.SphereGeometry(0.1, 6, 5), C.claw, { pos: [tx, ty, 0] }));
  }
  // the thumb claw at the wrist, so the leading edge has a point on it
  parts.push(part(new THREE.ConeGeometry(0.09, 0.42, 5), C.claw, { pos: [4.75, 1.35, 0], rot: [0, 0, -0.5] }));
  return merge(parts);
}



/** The body, neck, legs, belly and back plates as one merged mesh. */
function bodyGeometry() {
  const parts = [
    // the torso: long, deep in the chest, tapering to the hips
    part(new THREE.SphereGeometry(1, 14, 10), C.body, { pos: [0, 0, 0], scale: [1.35, 1.08, 2.3] }),
    part(new THREE.SphereGeometry(1, 12, 9), C.body, { pos: [0, 0.12, 1.15], scale: [1.22, 1.0, 1.15] }),
    part(new THREE.SphereGeometry(1, 12, 9), C.body, { pos: [0, -0.02, -1.25], scale: [1.02, 0.9, 1.05] }),
    // the neck: four segments climbing forward and up
    part(new THREE.SphereGeometry(1, 10, 8), C.body, { pos: [0, 0.42, 1.85], scale: [0.62, 0.62, 0.72] }),
    part(new THREE.SphereGeometry(1, 10, 8), C.body, { pos: [0, 0.82, 2.25], scale: [0.54, 0.54, 0.66] }),
    part(new THREE.SphereGeometry(1, 10, 8), C.body, { pos: [0, 1.18, 2.6], scale: [0.47, 0.47, 0.6] }),
    part(new THREE.SphereGeometry(1, 10, 8), C.body, { pos: [0, 1.42, 2.92], scale: [0.42, 0.42, 0.5] }),
    // the belly: pale plates, so the underside is not one flat green
    ...Array.from({ length: 6 }, (_, i) => part(
      new THREE.BoxGeometry(1.5 - i * 0.12, 0.16, 0.62),
      C.belly,
      { pos: [0, -0.92 + i * 0.02, 1.25 - i * 0.62], rot: [0.06, 0, 0] },
    )),
    // the spine: a row of plates from the shoulders to the hips
    ...Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      const h = 0.62 - t * 0.34;
      return part(new THREE.ConeGeometry(0.16, h, 4), C.spine, {
        pos: [0, 1.0 - t * 0.18, 1.5 - t * 3.1],
        rot: [-0.28, 0, 0],
      });
    }),
  ];

  // four legs, tucked back under the body as a flying animal carries them
  for (const side of [-1, 1]) {
    for (const [z, s] of [[1.05, 1], [-1.15, 0.92]]) {
      parts.push(part(new THREE.SphereGeometry(0.34 * s, 8, 6), C.body, { pos: [side * 0.85, -0.5, z] }));
      parts.push(part(new THREE.CylinderGeometry(0.2 * s, 0.15 * s, 0.95, 6), C.body, {
        pos: [side * 1.0, -0.95, z - 0.25], rot: [0.5, 0, side * 0.18],
      }));
      parts.push(part(new THREE.CylinderGeometry(0.15 * s, 0.12 * s, 0.8, 6), C.body, {
        pos: [side * 1.05, -1.35, z - 0.72], rot: [1.15, 0, side * 0.1],
      }));
      for (let k = -1; k <= 1; k += 1) {
        parts.push(part(new THREE.ConeGeometry(0.07, 0.34, 5), C.claw, {
          pos: [side * (1.05 + k * 0.12), -1.62, z - 1.05], rot: [1.9, 0, 0],
        }));
      }
    }
  }
  return merge(parts);
}

/** The head: skull, snout, brows, horns, ear fins, eyes, teeth. */
function headGeometry() {
  const parts = [
    part(new THREE.SphereGeometry(1, 12, 10), C.body, { pos: [0, 0, 0], scale: [0.5, 0.46, 0.58] }),
    // the snout: a long box with a rounded nose on the end
    part(new THREE.BoxGeometry(0.46, 0.3, 0.86), C.body, { pos: [0, -0.08, 0.62] }),
    part(new THREE.SphereGeometry(0.24, 8, 6), C.body, { pos: [0, -0.06, 1.02], scale: [1, 0.8, 0.7] }),
    // brow ridges: the angry look comes from these, not from the eyes
    part(new THREE.BoxGeometry(0.24, 0.11, 0.34), C.back, { pos: [0.24, 0.2, 0.34], rot: [0, 0, -0.18] }),
    part(new THREE.BoxGeometry(0.24, 0.11, 0.34), C.back, { pos: [-0.24, 0.2, 0.34], rot: [0, 0, 0.18] }),
    // two horns swept back, and a smaller pair behind them
    part(new THREE.ConeGeometry(0.11, 0.95, 6), C.horn, { pos: [0.26, 0.34, -0.18], rot: [-1.15, 0, -0.12] }),
    part(new THREE.ConeGeometry(0.11, 0.95, 6), C.horn, { pos: [-0.26, 0.34, -0.18], rot: [-1.15, 0, 0.12] }),
    part(new THREE.ConeGeometry(0.07, 0.42, 5), C.horn, { pos: [0.4, 0.06, -0.22], rot: [-1.3, 0, -0.5] }),
    part(new THREE.ConeGeometry(0.07, 0.42, 5), C.horn, { pos: [-0.4, 0.06, -0.22], rot: [-1.3, 0, 0.5] }),
    // ear fins
    part(new THREE.ConeGeometry(0.16, 0.4, 4), C.wing, { pos: [0.44, 0.1, -0.05], rot: [-0.4, 0, -1.2], scale: [1, 1, 0.35] }),
    part(new THREE.ConeGeometry(0.16, 0.4, 4), C.wing, { pos: [-0.44, 0.1, -0.05], rot: [-0.4, 0, 1.2], scale: [1, 1, 0.35] }),
    // eyes: a bright iris with a slit pupil, set under the brow
    part(new THREE.SphereGeometry(0.135, 10, 8), C.eye, { pos: [0.26, 0.1, 0.3] }),
    part(new THREE.SphereGeometry(0.135, 10, 8), C.eye, { pos: [-0.26, 0.1, 0.3] }),
    part(new THREE.SphereGeometry(0.07, 8, 6), C.pupil, { pos: [0.28, 0.1, 0.4], scale: [0.5, 1.3, 0.6] }),
    part(new THREE.SphereGeometry(0.07, 8, 6), C.pupil, { pos: [-0.28, 0.1, 0.4], scale: [0.5, 1.3, 0.6] }),
    // nostrils
    part(new THREE.SphereGeometry(0.045, 6, 5), C.pupil, { pos: [0.1, 0.02, 1.12] }),
    part(new THREE.SphereGeometry(0.045, 6, 5), C.pupil, { pos: [-0.1, 0.02, 1.12] }),
  ];
  // the upper teeth, along both sides of the snout
  for (let i = 0; i < 5; i += 1) {
    const z = 0.35 + i * 0.15;
    for (const side of [-1, 1]) {
      parts.push(part(new THREE.ConeGeometry(0.045, 0.16, 4), C.tooth, {
        pos: [side * 0.2, -0.22, z], rot: [Math.PI, 0, 0],
      }));
    }
  }
  return merge(parts);
}

/** The lower jaw, on its own pivot so it can open. */
function jawGeometry() {
  const parts = [
    part(new THREE.BoxGeometry(0.4, 0.16, 0.78), C.body, { pos: [0, -0.06, 0.36] }),
    part(new THREE.SphereGeometry(0.18, 8, 6), C.body, { pos: [0, -0.04, 0.76], scale: [1, 0.7, 0.7] }),
    part(new THREE.BoxGeometry(0.3, 0.06, 0.6), C.mouth, { pos: [0, 0.03, 0.38] }),
    part(new THREE.ConeGeometry(0.06, 0.3, 5), C.horn, { pos: [0, -0.16, 0.5], rot: [1.2, 0, 0] }),
  ];
  for (let i = 0; i < 4; i += 1) {
    const z = 0.28 + i * 0.16;
    for (const side of [-1, 1]) {
      parts.push(part(new THREE.ConeGeometry(0.04, 0.13, 4), C.tooth, {
        pos: [side * 0.17, 0.06, z],
      }));
    }
  }
  return merge(parts);
}

/** A soft round dot for the flame particles. */
function glowTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Distance from a point to a segment: how a fast body is swept, not sampled. */
function segmentDistance(a, b, p) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / len2)) : 0;
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  const dz = apz - abz * t;
  return Math.hypot(dx, dy, dz);
}

/**
 * @param scene  the world's scene
 * @param audio  the game's audio, or null: every call is optional
 * @param points the score value of one hit
 * @param mobile a phone: fewer flame particles, nothing else changes
 */
export function createDragon(scene, {
  audio = null,
  points = DRAGON.points,
  mobile = false,
  variant = 'green',
  path = null,
  speed = null,
  name = 'dragon',
  voice = null,
  startU = 0.12,
} = {}) {
  const pal = DRAGON_PALETTES[variant] || DRAGON_PALETTES.green;
  // the builders below read this palette, so they are set before anything is built
  Object.assign(C, pal);
  const BODY_MAT = new THREE.MeshLambertMaterial({
    vertexColors: true,
    emissive: pal.emissive,
    emissiveIntensity: 0.5,
  });
  const WING_MAT = new THREE.MeshLambertMaterial({
    color: pal.wing,
    emissive: pal.emissive,
    emissiveIntensity: 0.5,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
  });
  const WING_BONES = wingBones();

  const root = new THREE.Group();
  root.name = name;
  root.rotation.order = 'YXZ';
  // a big creature: 18 m of wing, 8 m of body. At 40 m up it still reads as a
  // dragon from the sling, which is the whole point of it being there.
  const SCALE = pal.scale;
  root.scale.setScalar(SCALE);
  scene.add(root);

  // ---- the body
  const body = new THREE.Mesh(bodyGeometry(), BODY_MAT);
  body.castShadow = false;
  body.receiveShadow = false;
  root.add(body);

  // ---- the head, on a pivot, with a jaw that opens
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.42, 2.95);
  // a shade larger than the body: at 30 m the head is what tells the player
  // this is a creature and not a kite
  headPivot.scale.setScalar(1.16);
  root.add(headPivot);
  const head = new THREE.Mesh(headGeometry(), BODY_MAT);
  headPivot.add(head);
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.16, 0.12);
  headPivot.add(jawPivot);
  jawPivot.add(new THREE.Mesh(jawGeometry(), BODY_MAT));

  // ---- the wings: a shoulder pivot, an elbow pivot, a membrane and its bones
  const wings = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.95, 0.55, 0.75);
    shoulder.rotation.y = side * 0.12;
    root.add(shoulder);

    const inner = new THREE.Group();
    shoulder.add(inner);
    // the wing is drawn flat in its own XY plane, then laid out level: the
    // leading edge (+Y in the shape) has to point forward (+Z in the world)
    const membrane = new THREE.Mesh(WING_GEO, WING_MAT);
    membrane.rotation.x = Math.PI / 2;
    membrane.scale.x = side;
    inner.add(membrane);
    const bones = new THREE.Mesh(WING_BONES, BODY_MAT);
    bones.rotation.x = Math.PI / 2;
    bones.scale.x = side;
    inner.add(bones);

    wings.push({ side, shoulder, inner });
  }

  // ---- the tail: a chain of segments, each one a pivot for the next
  const tail = [];
  let parent = root;
  for (let i = 0; i < 9; i += 1) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 0.05 : 0, i === 0 ? -2.0 : -0.62);
    parent.add(seg);
    const r = 0.62 * (1 - i / 10);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), BODY_MAT);
    mesh.scale.set(r, r * 0.92, 0.46);
    mesh.position.z = -0.3;
    seg.add(mesh);
    // a spine plate on each segment, shrinking down the tail
    const plate = new THREE.Mesh(new THREE.ConeGeometry(0.11 * (1 - i / 12), 0.4 * (1 - i / 12), 4), BODY_MAT);
    plate.position.set(0, r * 0.8, -0.3);
    plate.rotation.x = -0.3;
    seg.add(plate);
    tail.push(seg);
    parent = seg;
  }
  // the spade at the end of the tail
  const spade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.5, 4), WING_MAT);
  spade.position.set(0, 0, -0.75);
  spade.rotation.x = -Math.PI / 2;
  spade.scale.set(1, 1, 0.22);
  parent.add(spade);

  // ---- the flame: one Points cloud, recycled, plus one real light
  const FLAME = mobile ? 70 : 120;
  const flamePos = new Float32Array(FLAME * 3);
  const flameCol = new Float32Array(FLAME * 3);
  const flameVel = new Float32Array(FLAME * 3);
  const flameLife = new Float32Array(FLAME);
  const flameMax = new Float32Array(FLAME);
  for (let i = 0; i < FLAME; i += 1) flamePos[i * 3 + 1] = -999;
  const flameGeo = new THREE.BufferGeometry();
  flameGeo.setAttribute('position', new THREE.BufferAttribute(flamePos, 3));
  flameGeo.setAttribute('color', new THREE.BufferAttribute(flameCol, 3));
  const flameMat = new THREE.PointsMaterial({
    size: 1.15,
    map: glowTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const flame = new THREE.Points(flameGeo, flameMat);
  flame.frustumCulled = false;
  flame.renderOrder = 3;
  flame.visible = false;
  scene.add(flame);

  // the flame's light is always in the scene at zero on desktop, never switched
  // on and off: adding a light changes the light count, and three then recompiles
  // every material in the park, which is a visible hitch. Phase 28: a phone
  // leaves this zero-intensity light out of the shader entirely for its whole
  // life (the flame particles still show), saving two always-on point lights in
  // the theme park without a recompile.
  const fireLight = new THREE.PointLight(pal.light, 0, 55, 2);
  fireLight.visible = !mobile;
  scene.add(fireLight);

  // ---- the track
  const curve = new THREE.CatmullRomCurve3(
    (path || DRAGON_PATH).map((p) => new THREE.Vector3(p.x, p.y, p.z)),
    true,
    'catmullrom',
    0.5,
  );
  const len = Math.max(60, curve.getLength());

  const d = {
    root,
    curve,
    len,
    u: startU,
    speed: speed ?? DRAGON.speed,
    state: 'fly',          // fly | hit | recover
    time: 0,
    flap: 0,
    flapRate: 2.5,
    glide: 0,
    glideIn: 5,
    yaw: 0,
    pitch: 0,
    roll: 0,
    prevYaw: 0,
    bob: 0,
    jaw: 0,
    breath: 0,             // seconds of fire left
    fireTime: variant === 'ember' ? 1.15 : DRAGON.fireTime,
    fireGap: variant === 'ember' ? [6, 10] : DRAGON.fireEvery,
    fireIn: 7 + Math.random() * 5,
    callIn: 9 + Math.random() * 8,
    homeU: startU,
    fireClock: 0,
    hitFor: 0,
    recoverFor: 0,
    recoverFrom: new THREE.Vector3(),
    recoverTo: new THREE.Vector3(),
    recoverCtl: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    spin: new THREE.Vector3(),
    lastHit: -99,
    points,
    name,
    variant,
    voice: voice || (variant === 'ember' ? 'ember' : 'green'),
    pal,
    mouth: new THREE.Vector3(),
    forward: new THREE.Vector3(),
    audio,
    bed: null,
    bedAt: 0,
    flameCursor: 0,
    firePulse: 0,
  };

  curve.getPointAt(d.u, root.position);
  const ahead = curve.getPointAt((d.u + 0.01) % 1, new THREE.Vector3());
  d.yaw = Math.atan2(ahead.x - root.position.x, ahead.z - root.position.z);
  d.prevYaw = d.yaw;
  root.rotation.set(0, d.yaw, 0);

  /** The mouth in world space, and the way the head is pointing. */
  function mouthPoint(outPos, outDir) {
    outPos.set(0, -0.02, 1.05);
    headPivot.localToWorld(outPos);
    outDir.set(0, 0, 1).applyQuaternion(headPivot.getWorldQuaternion(_q));
  }

  /** One breath: the jaw opens, the flame starts, the light comes up. */
  function startBreath() {
    d.breath = d.fireTime;
    d.fireClock = 0;
    flame.visible = true;
    fireLight.intensity = 26;
    if (d.audio) d.audio.dragonAt(root.position, 'fire', d.voice);
  }

  /** Put one particle at the mouth, thrown down the head's line. */
  function emitFlame(dt) {
    const rate = mobile ? 90 : 150;
    d.firePulse += dt * rate;
    mouthPoint(d.mouth, d.forward);
    while (d.firePulse >= 1) {
      d.firePulse -= 1;
      const i = d.flameCursor % FLAME;
      d.flameCursor += 1;
      const spread = 0.13;
      const sx = (Math.random() - 0.5) * spread;
      const sy = (Math.random() - 0.5) * spread;
      const speed = 25 + Math.random() * 13;
      const vx = d.forward.x + sx;
      const vy = d.forward.y + sy - 0.06;
      const vz = d.forward.z + sx * 0.5;
      const l = Math.hypot(vx, vy, vz) || 1;
      flamePos[i * 3] = d.mouth.x;
      flamePos[i * 3 + 1] = d.mouth.y;
      flamePos[i * 3 + 2] = d.mouth.z;
      flameVel[i * 3] = (vx / l) * speed;
      flameVel[i * 3 + 1] = (vy / l) * speed;
      flameVel[i * 3 + 2] = (vz / l) * speed;
      flameLife[i] = 0.45 + Math.random() * 0.4;
      flameMax[i] = flameLife[i];
    }
  }

  function updateFlame(dt) {
    let live = false;
    for (let i = 0; i < FLAME; i += 1) {
      if (flameLife[i] <= 0) continue;
      live = true;
      flameLife[i] -= dt;
      const k = Math.max(0, flameLife[i] / flameMax[i]);
      // the flame slows, rises and cools as it goes
      flameVel[i * 3] *= 1 - 0.9 * dt;
      flameVel[i * 3 + 1] = flameVel[i * 3 + 1] * (1 - 0.7 * dt) + 2.4 * dt;
      flameVel[i * 3 + 2] *= 1 - 0.9 * dt;
      flamePos[i * 3] += flameVel[i * 3] * dt;
      flamePos[i * 3 + 1] += flameVel[i * 3 + 1] * dt;
      flamePos[i * 3 + 2] += flameVel[i * 3 + 2] * dt;
      // white-hot at the mouth, orange in the middle, dark red at the end.
      // The tint is the variant's: the ember dragon breathes blue-white.
      const tint = pal.fire;
      const r = (k > 0.55 ? 1 : 0.55 + k * 0.8) * tint[0];
      const g = Math.max(0, k * 1.15 - 0.18) * tint[1];
      const b = Math.max(0, k * 0.55 - 0.42) * tint[2];
      flameCol[i * 3] = Math.min(1.6, r);
      flameCol[i * 3 + 1] = Math.min(1.6, g);
      flameCol[i * 3 + 2] = Math.min(1.6, b);
      if (flameLife[i] <= 0) flamePos[i * 3 + 1] = -999;
    }
    flameGeo.attributes.position.needsUpdate = true;
    flameGeo.attributes.color.needsUpdate = true;
    if (!live && d.breath <= 0) flame.visible = false;
  }

  /** The wing beat: a slow flap with a glide every few seconds. */
  function beat(dt) {
    d.glideIn -= dt;
    if (d.glide > 0) d.glide -= dt;
    else if (d.glideIn <= 0) {
      d.glide = 1.4 + Math.random() * 1.6;
      d.glideIn = 5 + Math.random() * 5;
    }
    const gliding = d.glide > 0;
    d.flap += dt * d.flapRate * (gliding ? 0.35 : 1);
    const swing = gliding ? 0.16 + Math.sin(d.time * 1.6) * 0.06 : Math.sin(d.flap) * 0.62;
    for (const w of wings) {
      w.shoulder.rotation.z = w.side * swing;
      // the outer wing trails the beat by a quarter cycle, which is what makes
      // a wing look like it is pushing air instead of waving
      w.inner.rotation.z = w.side * Math.sin(d.flap - 0.9) * 0.22;
      w.inner.rotation.x = Math.sin(d.flap * 0.5) * 0.06;
    }
  }

  /** The tail: a wave travelling from the hips to the spade. */
  function swayTail(dt) {
    for (let i = 0; i < tail.length; i += 1) {
      const phase = d.time * 2.2 - i * 0.42;
      tail[i].rotation.y = Math.sin(phase) * (0.06 + i * 0.012);
      tail[i].rotation.x = Math.sin(phase * 0.7 + 1) * 0.03;
    }
  }

  /** Back on the track, at the nearest point ahead of where it is now. */
  function backOnTrack() {
    d.state = 'fly';
    d.hitFor = 0;
    d.recoverFor = 0;
    d.landed = false;
    d.vel.set(0, 0, 0);
    d.spin.set(0, 0, 0);
    d.roll = 0;
    d.pitch = 0;
    d.jaw = 0;
    d.breath = 0;
    d.fireIn = 6 + Math.random() * 6;
    flame.visible = false;
    fireLight.intensity = 0;
    root.scale.setScalar(SCALE);
    root.visible = true;
  }

  /** Knocked out of the sky by the flyer. */
  function hit(vx = 0, vy = 0, vz = 0) {
    if (d.state !== 'fly') return false;
    d.state = 'hit';
    d.hitFor = DRAGON.downTime;
    d.breath = 0;
    flame.visible = false;
    fireLight.intensity = 0;
    d.vel.set(
      vx * 0.42 + (Math.random() - 0.5) * 3,
      Math.max(1.2, Math.abs(vy) * 0.2) + 1.5,
      vz * 0.42 + (Math.random() - 0.5) * 3,
    );
    d.spin.set((Math.random() - 0.5) * 4.5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 5.5);
    d.landed = false;
    if (d.audio) d.audio.dragonAt(root.position, 'hit', d.voice);
    return true;
  }

  /** The climb back: a curve from where it fell to a point on the track. */
  function beginRecover() {
    d.state = 'recover';
    d.recoverFor = DRAGON.recoverTime;
    d.recoverFrom.copy(root.position);
    // the track point it is heading for: a little further on, so it rejoins
    // moving forward instead of dropping back into the same place
    const u = (d.u + 0.02) % 1;
    curve.getPointAt(u, d.recoverTo);
    d.recoverCtl.copy(d.recoverFrom).lerp(d.recoverTo, 0.45);
    d.recoverCtl.y = Math.max(d.recoverFrom.y, d.recoverTo.y) + 14;
    if (d.audio) d.audio.dragonAt(root.position, 'roar', d.voice);
  }

  function update(dt) {
    if (!(dt > 0)) return;
    d.time += dt;

    // ---- the fire clock, only while it is flying
    if (d.state === 'fly') {
      if (d.breath > 0) {
        d.breath -= dt;
        d.fireClock += dt;
        emitFlame(dt);
        // the light breathes with the flame, and the jaw opens wide
        d.jaw += (0.55 - d.jaw) * Math.min(1, dt * 12);
        const pulse = 0.75 + Math.sin(d.fireClock * 26) * 0.25;
        fireLight.intensity = 26 * pulse;
        mouthPoint(fireLight.position, d.forward);
        fireLight.position.addScaledVector(d.forward, 1.6);
        if (d.breath <= 0) fireLight.intensity = 0;
      } else {
        d.fireIn -= dt;
        d.jaw += (0 - d.jaw) * Math.min(1, dt * 8);
        if (d.fireIn <= 0) {
          startBreath();
          d.fireIn = d.fireGap[0] + Math.random() * (d.fireGap[1] - d.fireGap[0]);
        }
      }
    } else {
      d.jaw += (0 - d.jaw) * Math.min(1, dt * 8);
    }
    jawPivot.rotation.x = d.jaw;

    if (d.state === 'hit') {
      // ---- tumbling out of the sky
      d.vel.y -= 15 * dt;
      root.position.addScaledVector(d.vel, dt);
      root.rotation.x += d.spin.x * dt;
      root.rotation.z += d.spin.z * dt;
      root.rotation.y += d.spin.y * dt;
      // the wings flail, the tail whips
      for (const w of wings) {
        w.shoulder.rotation.z = w.side * (0.5 + Math.sin(d.time * 22) * 0.7);
        w.inner.rotation.z = w.side * Math.sin(d.time * 19) * 0.5;
      }
      for (let i = 0; i < tail.length; i += 1) {
        tail[i].rotation.y = Math.sin(d.time * 9 - i * 0.5) * 0.22;
      }
      // the ground: a bounce, then it lies there for a moment
      const floor = 1.5 * SCALE;
      if (root.position.y < floor) {
        root.position.y = floor;
        // the body landing is its own sound: a heavy, close thud where it fell
        if (!d.landed && d.vel.y < -6) {
          d.landed = true;
          if (d.audio) d.audio.dragonAt(root.position, 'thud', d.voice);
        }
        if (d.vel.y < -2) {
          d.vel.y = -d.vel.y * 0.32;
          d.vel.x *= 0.6;
          d.vel.z *= 0.6;
          d.spin.multiplyScalar(0.5);
        } else {
          d.vel.y = 0;
          d.vel.x *= 0.86;
          d.vel.z *= 0.86;
          d.spin.multiplyScalar(0.8);
        }
      }
      // never let it leave the park or sink through the floor
      const ox = root.position.x - HUB.x;
      const oz = root.position.z - HUB.z;
      const out = Math.hypot(ox, oz);
      if (out > FENCE_R - 2) {
        root.position.x = HUB.x + (ox / out) * (FENCE_R - 2);
        root.position.z = HUB.z + (oz / out) * (FENCE_R - 2);
        d.vel.x *= -0.4;
        d.vel.z *= -0.4;
      }
      d.hitFor -= dt;
      if (d.hitFor <= 0) beginRecover();
      updateFlame(dt);
      return;
    }

    if (d.state === 'recover') {
      // ---- climbing back to the track, on a curve the player can follow
      d.recoverFor -= dt;
      const t = 1 - Math.max(0, d.recoverFor) / DRAGON.recoverTime;
      const e = t * t * (3 - 2 * t);
      const a = d.recoverFrom;
      const b = d.recoverCtl;
      const c = d.recoverTo;
      const it = 1 - e;
      root.position.set(
        it * it * a.x + 2 * it * e * b.x + e * e * c.x,
        it * it * a.y + 2 * it * e * b.y + e * e * c.y,
        it * it * a.z + 2 * it * e * b.z + e * e * c.z,
      );
      // it levels out as it climbs, so it arrives on the track already flying
      root.rotation.x += (0 - root.rotation.x) * Math.min(1, dt * 3);
      root.rotation.z += (0 - root.rotation.z) * Math.min(1, dt * 3);
      const ahead = curve.getPointAt((d.u + 0.01) % 1, _p);
      const targetYaw = Math.atan2(ahead.x - root.position.x, ahead.z - root.position.z);
      let dy = targetYaw - d.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      d.yaw += dy * Math.min(1, dt * 3);
      root.rotation.y = d.yaw;
      d.flap += dt * 5.5;
      for (const w of wings) {
        w.shoulder.rotation.z = w.side * Math.sin(d.flap) * 0.7;
        w.inner.rotation.z = w.side * Math.sin(d.flap - 0.9) * 0.3;
      }
      swayTail(dt);
      if (d.recoverFor <= 0) {
        backOnTrack();
        d.u = (d.u + 0.02) % 1;
        curve.getPointAt(d.u, root.position);
      }
      updateFlame(dt);
      return;
    }

    // ---- flying the track
    d.u = (d.u + (d.speed * dt) / d.len) % 1;
    curve.getPointAt(d.u, root.position);
    // a slow wander on top of the spline: no two laps fly the same line. Every
    // term starts at zero, so the first frame of a lap is not a jump.
    root.position.x += Math.sin(d.time * 0.31) * 1.6;
    root.position.y += Math.sin(d.time * 0.47) * 0.9;
    root.position.z += (Math.cos(d.time * 0.27) - 1) * 1.6;

    const ahead = curve.getPointAt((d.u + 0.012) % 1, _p);
    const dx = ahead.x - root.position.x;
    const dy = ahead.y - root.position.y;
    const dz = ahead.z - root.position.z;
    const flat = Math.hypot(dx, dz) || 0.001;
    const targetYaw = Math.atan2(dx, dz);
    let turn = targetYaw - d.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    d.yaw += turn * Math.min(1, dt * 2.6);
    const rate = turn / Math.max(dt, 1e-3);
    d.prevYaw = targetYaw;
    const targetPitch = -Math.atan2(dy, flat) * 0.7;
    d.pitch += (targetPitch - d.pitch) * Math.min(1, dt * 2.4);
    const targetRoll = Math.max(-0.55, Math.min(0.55, -rate * 0.5));
    d.roll += (targetRoll - d.roll) * Math.min(1, dt * 2.2);
    root.rotation.set(d.pitch, d.yaw, d.roll);

    // the head leads the turn a little, and dips when it is breathing
    headPivot.rotation.y = Math.sin(d.time * 0.6) * 0.12 + turn * 0.35;
    headPivot.rotation.x = d.breath > 0 ? 0.34 : Math.sin(d.time * 0.8) * 0.05;

    beat(dt);
    swayTail(dt);
    updateFlame(dt);

    // a safety net: a bad number, or a body that somehow left the park, is put
    // back on the track instead of flying off into the night
    if (!Number.isFinite(root.position.x) || !Number.isFinite(root.position.y) || !Number.isFinite(root.position.z)) {
      curve.getPointAt(d.u, root.position);
      root.rotation.set(0, d.yaw, 0);
    }
    const ox = root.position.x - HUB.x;
    const oz = root.position.z - HUB.z;
    const out = Math.hypot(ox, oz);
    if (out > FENCE_R + 6) {
      root.position.x = HUB.x + (ox / out) * (FENCE_R + 6);
      root.position.z = HUB.z + (oz / out) * (FENCE_R + 6);
    }
    if (root.position.y < 12) root.position.y = 12;

    // the flight bed follows the dragon, so it can be heard coming
    if (d.audio && d.audio.dragonBed) {
      d.bedAt -= dt;
      if (d.bedAt <= 0) {
        d.bedAt = 0.1;
        if (!d.bed) d.bed = d.audio.dragonBed(d.voice);
        if (d.bed && d.bed.move) d.bed.move(root.position);
      }
    }

    // a vocalization between breaths: two notes, so a player can find it by ear
    d.callIn -= dt;
    if (d.callIn <= 0) {
      d.callIn = 11 + Math.random() * 9;
      if (d.audio) d.audio.dragonAt(root.position, 'call', d.voice);
    }
  }

  /**
   * Swept test against the flyer, the same rule the birds and the fairies use:
   * each body part's move this frame is a segment, so a fast launch cannot pass
   * through the dragon between two frames.
   */
  const prev = new Map();
  function checkHits(ragdoll) {
    const hits = [];
    if (!ragdoll || !ragdoll.parts || d.state !== 'fly') return hits;
    for (const part of ragdoll.parts) {
      const t = part.body.translation();
      const p = prev.get(part);
      if (!p) {
        prev.set(part, { x: t.x, y: t.y, z: t.z });
        continue;
      }
      const move = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z);
      if (move > 3) {
        p.x = t.x;
        p.y = t.y;
        p.z = t.z;
        continue;
      }
      const c = root.position;
      if (Math.abs(c.x - (t.x + p.x) * 0.5) > 8 || Math.abs(c.y - (t.y + p.y) * 0.5) > 8) {
        p.x = t.x;
        p.y = t.y;
        p.z = t.z;
        continue;
      }
      // the body and the head are two spheres: a hit on the head counts too
      const bodyHit = segmentDistance(p, t, c) <= DRAGON.hitRadius;
      const headHit = segmentDistance(p, t, headPivot.getWorldPosition(_p)) <= DRAGON.headRadius;
      if (!bodyHit && !headHit) {
        p.x = t.x;
        p.y = t.y;
        p.z = t.z;
        continue;
      }
      const vx = t.x - p.x;
      const vy = t.y - p.y;
      const vz = t.z - p.z;
      if (hit(vx, vy, vz)) {
        hits.push({ dragon: d, x: c.x, y: c.y, z: c.z, vx, vy, vz, points: d.points });
      }
      p.x = t.x;
      p.y = t.y;
      p.z = t.z;
    }
    return hits;
  }

  /** Back on the track, out of sight of the previous turn. */
  function reset() {
    prev.clear();
    d.u = d.homeU;
    d.time = 0;
    d.flap = 0;
    d.glide = 0;
    d.glideIn = 5;
    d.fireIn = 6 + Math.random() * 5;
    d.callIn = 9 + Math.random() * 8;
    d.breath = 0;
    d.jaw = 0;
    d.lastHit = -99;
    backOnTrack();
    curve.getPointAt(d.u, root.position);
    const ahead = curve.getPointAt((d.u + 0.01) % 1, _p);
    d.yaw = Math.atan2(ahead.x - root.position.x, ahead.z - root.position.z);
    d.prevYaw = d.yaw;
    root.rotation.set(0, d.yaw, 0);
    for (let i = 0; i < FLAME; i += 1) {
      flameLife[i] = 0;
      flamePos[i * 3 + 1] = -999;
    }
    flameGeo.attributes.position.needsUpdate = true;
    if (d.bed && d.bed.stop) {
      d.bed.stop();
      d.bed = null;
    }
  }

  /** Where it is and what it is doing, for the debug window and the test. */
  function snapshot() {
    return {
      name: d.name,
      variant: d.variant,
      state: d.state,
      x: +root.position.x.toFixed(2),
      y: +root.position.y.toFixed(2),
      z: +root.position.z.toFixed(2),
      u: +d.u.toFixed(3),
      breath: +d.breath.toFixed(2),
      jaw: +d.jaw.toFixed(2),
      wing: +wings[0].shoulder.rotation.z.toFixed(2),
      bed: !!d.bed,
    };
  }

  return {
    root,
    state: d,
    update,
    checkHits,
    reset,
    hit,
    snapshot,
    curve,
    length: len,
    points,
    flame,
    fireLight,
    wings,
    tail,
  };
}
