// Tailored clothing for the playable roster.
//
// The old costume pieces were primitives sized by eye: a cylinder "shirt" wide
// enough to clear the chest, a box "boot" that sat around the shin like a can.
// On a sculpted body they read as clothes from another model — floating at the
// waist, cutting through the shoulders, ending in hard open edges.
//
// Every garment here is cut instead: it is a shell over the same anatomical
// profile the body is built from, offset outwards by the thickness of the cloth,
// with a rolled hem where the fabric ends. Because the shell follows the waist,
// the shoulder slope and the calf, the clothing and the body move together and
// the silhouette is one object rather than a body wearing barrels.
//
// Staff pieces that are genuinely hard objects (a buckle, a visor, a clipboard)
// stay as primitives. Cloth is never a cylinder.
import * as THREE from 'three';
import {
  TORSO_PROFILE, PELVIS_PROFILE, upperArmProfile, LOWER_ARM_PROFILE,
  thighProfile, SHIN_PROFILE, SHOE_LAST, loft, loftZ, bodyShape,
} from './noahModel.js';
import { stageOf } from './character.js';

/* ------------------------------------------------------------- primitives */

const G = {};
function geos() {
  if (G.box) return G;
  G.box = new THREE.BoxGeometry(1, 1, 1);
  G.sphere = new THREE.SphereGeometry(1, 28, 20);
  // beads are a few millimetres across: a full-resolution sphere for each one
  // spent more triangles than the whole skirt they hang from
  G.bead = new THREE.SphereGeometry(1, 16, 12);
  G.cyl = new THREE.CylinderGeometry(1, 1, 1, 28);
  G.cone = new THREE.ConeGeometry(1, 1, 22);
  G.torus = new THREE.TorusGeometry(1, 0.16, 12, 32);
  G.slab = new THREE.BoxGeometry(1, 1, 1);
  return G;
}

const M = new Map();
function mat(color) {
  if (!M.has(color)) M.set(color, new THREE.MeshLambertMaterial({ color }));
  return M.get(color);
}
const GM = new Map();
function glowMat(color) {
  if (!GM.has(color)) GM.set(color, new THREE.MeshBasicMaterial({ color }));
  return GM.get(color);
}

function put(parent, geo, color, { pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0], glow = false, fabric = null } = {}) {
  if (!parent || !geo) return null;
  const mesh = new THREE.Mesh(geo, glow ? glowMat(color) : mat(color));
  if (glow) mesh.userData.glow = true;
  if (fabric) mesh.userData.fabric = fabric;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(mesh);
  return mesh;
}

/** Raised stitch dashes along a 3D path on a garment. */
function stitchLine(parent, pts, color, { r = 0.0014, dash = 0.006, gap = 0.004, fabric = 'cotton' } = {}) {
  if (!parent || !pts || pts.length < 2) return;
  const up = new THREE.Vector3(0, 1, 0);
  const prev = new THREE.Vector3();
  const next = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let k = 0; k < pts.length - 1; k += 1) {
    prev.fromArray(pts[k]);
    next.fromArray(pts[k + 1]);
    dir.subVectors(next, prev);
    const len = dir.length();
    if (len < 1e-6) continue;
    dir.multiplyScalar(1 / len);
    const n = Math.max(1, Math.floor(len / (dash + gap)));
    for (let i = 0; i < n; i += 1) {
      mid.lerpVectors(prev, next, (i + 0.5) / n);
      q.setFromUnitVectors(up, dir);
      const m = new THREE.Matrix4().compose(mid.clone(), q, new THREE.Vector3(r, Math.min(dash, (len / n) * 0.62), r));
      const mesh = put(parent, G.box, color, { fabric });
      if (!mesh) continue;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(m);
      mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    }
  }
}

/** Curved points on the front of the torso at x(y), for stitching. */
function torsoFrontPoints(shape, xAt, y0, y1, offset, steps = 8) {
  const p = torsoAt(shape);
  const out = [];
  for (let i = 0; i <= steps; i += 1) {
    const y = y0 + (y1 - y0) * (i / steps);
    const x = xAt(y);
    const s = at(p, y);
    const bow = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.03, s.rx)) ** 2));
    out.push([x, y, (s.cz ?? 0) + (s.front ?? s.rx) * bow + offset]);
  }
  return out;
}

/* ---------------------------------------------------------------- profiles */

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.min(1, Math.max(0, t));

function ascending(profile) {
  return profile[0].y <= profile[profile.length - 1].y ? profile : [...profile].reverse();
}

/** The profile at an arbitrary height, interpolated between authored sections. */
function at(profile, y) {
  const p = ascending(profile);
  if (y <= p[0].y) return { ...p[0], y };
  if (y >= p[p.length - 1].y) return { ...p[p.length - 1], y };
  for (let i = 1; i < p.length; i += 1) {
    const a = p[i - 1];
    const b = p[i];
    if (y <= b.y) {
      const t = (y - a.y) / (b.y - a.y || 1);
      return {
        y,
        rx: lerp(a.rx, b.rx, t),
        front: lerp(a.front ?? a.rx, b.front ?? b.rx, t),
        back: lerp(a.back ?? a.rx, b.back ?? b.rx, t),
        cz: lerp(a.cz ?? 0, b.cz ?? 0, t),
        cx: lerp(a.cx ?? 0, b.cx ?? 0, t),
      };
    }
  }
  return { ...p[p.length - 1] };
}

/** A slice of a body profile with cloth thickness added all round. */
function cut(profile, y0, y1, grow = 0.012, depth = grow) {
  const lo = Math.min(y0, y1);
  const hi = Math.max(y0, y1);
  const p = ascending(profile);
  const sections = [at(p, lo), ...p.filter((s) => s.y > lo && s.y < hi), at(p, hi)];
  return sections.map((s) => ({
    ...s,
    rx: s.rx + grow,
    front: (s.front ?? s.rx) + depth,
    back: (s.back ?? s.rx) + depth,
  }));
}

/** Add soft cloth folds to a cut shell: vertical drape plus a few horizontal
 *  creases, so sleeves and legs stop reading as smooth inflated tubes. */
function foldSections(sections, amp = 0.0032) {
  return sections.map((s) => ({
    ...s,
    wave: (x, z, a, y) => {
      const r = Math.sin(a * 7 + y * 34) * amp * 0.55
        + Math.sin(a * 13 - y * 58 + 0.7) * amp * 0.28
        + Math.sin(y * 95 + Math.cos(a) * 2.0) * amp * 0.22;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r };
    },
  }));
}

/** The torso as the body actually shapes it, so a shirt is not a barrel. */
function torsoAt(shape = {}) {
  const waist = shape.waist ?? 1;
  const chest = shape.chest ?? 1;
  return TORSO_PROFILE.map((s) => {
    const waistK = Math.exp(-(((s.y + 0.055) / 0.075) ** 2));
    const chestK = Math.exp(-(((s.y - 0.075) / 0.060) ** 2));
    const ring = 1 - (1 - waist) * waistK * 0.8;
    return {
      ...s,
      rx: s.rx * ring,
      back: s.back * ring,
      front: s.front * (1 + (chest - 1) * chestK * 0.45),
    };
  });
}

/* --------------------------------------------------------------- geometry */

/** Add a rolled lip to the ends of a garment section list: the cloth folds
 *  inward instead of ending as a zero-thickness sheet. */
function rolledEnds(sections, { low = 0.0045, high = 0 } = {}) {
  const out = [];
  if (low > 0 && sections.length) {
    const b = sections[0];
    out.push({ ...b, y: b.y - low, rx: b.rx - low * 1.1, front: b.front - low * 1.1, back: b.back - low * 1.1 });
    out.push({ ...b, y: b.y - low * 0.3, rx: b.rx + 0.0016, front: b.front + 0.0016, back: b.back + 0.0016 });
  }
  for (const s of sections) out.push(s);
  if (high > 0 && sections.length) {
    const t = sections[sections.length - 1];
    out.push({ ...t, y: t.y + high * 0.3, rx: t.rx + 0.0016, front: t.front + 0.0016, back: t.back + 0.0016 });
    out.push({ ...t, y: t.y + high, rx: t.rx - high * 1.1, front: t.front - high * 1.1, back: t.back - high * 1.1 });
  }
  return out;
}

function torsoShell(shape, { y0 = -0.20, y1 = 0.178, grow = 0.013, seg = 36 } = {}) {
  const base = foldSections(cut(torsoAt(shape), y0, y1, grow, grow * 1.02), 0.0085);
  return loft(rolledEnds(base, { low: 0.0048, high: 0.0036 }), seg, { capTop: false, capBottom: false });
}

/** A band around the torso: a belt, a hem, a collar. */
function torsoBand(shape, y, height, grow, seg = 30) {
  return loft(cut(torsoAt(shape), y - height / 2, y + height / 2, grow), seg, { capTop: false, capBottom: false });
}

function pelvisShell(grow = 0.014, { y0 = -0.10, y1 = 0.132, seg = 32 } = {}) {
  return loft(cut(PELVIS_PROFILE, y0, y1, grow), seg, { capTop: false, capBottom: false });
}

function pelvisBand(y, height, grow, seg = 28) {
  return loft(cut(PELVIS_PROFILE, y - height / 2, y + height / 2, grow), seg, { capTop: false, capBottom: false });
}

/**
 * The hip of a pair of shorts. Its hem is pulled in so it tucks inside the two
 * leg shells: ending at the width of the crotch ring left a shelf standing off
 * the thigh, and bare leg showed in the crease under it.
 */
function shortsHip({ y0 = -0.128, y1 = 0.150, grow = 0.014, pinch = 0.86, lift = 0.034, seg = 32 } = {}) {
  const sections = foldSections(cut(PELVIS_PROFILE, y0, y1, grow), 0.0060);
  // The pelvis profile dips at the front and back centre, which on a pair of
  // shorts hung a pointed tongue between the legs. Lift the hem over the crotch
  // and keep the leg openings low at the sides, where they belong.
  const wave = sections[0].yWave;
  sections[0] = {
    ...sections[0],
    rx: sections[0].rx * pinch,
    front: sections[0].front * (0.55 + pinch * 0.45),
    back: sections[0].back * (0.55 + pinch * 0.45),
    yWave: (a) => (wave ? wave(a) : 0) + lift * Math.pow(Math.abs(Math.sin(a)), 2),
  };
  return loft(sections, seg, { capTop: false, capBottom: false });
}

/**
 * A shorts leg. The hem hugs the thigh, but the top flares out into the hip
 * shell: a hugging tube ending under a wider hip leaves a crease of bare leg
 * between the two pieces, which is the skin you could see through the shorts.
 */
function legShell(side, { y0, y1, grow = 0.014, throat = 0.032, band = 0.16, seg = 22 } = {}) {
  const sections = foldSections(cut(thighProfile(side), y0, y1, grow), 0.0072);
  return loft(sections.map((s) => {
    const t = clamp01((s.y - (y1 - band)) / band);
    const extra = throat * t * t;
    return { ...s, rx: s.rx + extra, front: s.front + extra, back: s.back + extra };
  }), seg, { capTop: false, capBottom: false });
}

function armShell(side, { y0 = -0.14, y1 = 0.205, grow = 0.012, seg = 26, hug = 0.9 } = {}) {
  // `hug` pulls the cloth back onto the deltoid as it reaches the shoulder, so a
  // sleeve fades into the body instead of ending as a rim standing off the arm.
  const sections = foldSections(cut(upperArmProfile(side), y0, Math.min(y1, 0.212), grow), 0.0072);
  const shaped = sections.map((s) => {
    const t = clamp01((s.y - (y1 - 0.065)) / 0.065);
    const k = 1 - hug * t * t;
    return {
      ...s,
      rx: s.rx - grow * (1 - k),
      front: s.front - grow * (1 - k),
      back: s.back - grow * (1 - k),
    };
    // The top of the sleeve is closed: an open ring at the shoulder is a hole
    // you can see into from the preview camera.
  });
  // rolled hem at the sleeve opening, thickness visible from below
  return loft(rolledEnds(shaped, { low: 0.0042 }), seg, { capTop: true, capBottom: false });
}

function forearmShell({ y0 = -0.14, y1 = 0.15, grow = 0.011, seg = 24 } = {}) {
  const base = foldSections(cut(LOWER_ARM_PROFILE, y0, y1, grow), 0.0060);
  return loft(rolledEnds(base, { low: 0.0038 }), seg, { capTop: false, capBottom: false });
}

function thighShell(side, { y0 = -0.20, y1 = 0.24, grow = 0.014, seg = 24 } = {}) {
  const base = foldSections(cut(thighProfile(side), y0, y1, grow), 0.0075);
  return loft(rolledEnds(base, { low: 0.0042 }), seg, { capTop: false, capBottom: false });
}

function shinShell({ y0 = -0.04, y1 = 0.20, grow = 0.013, seg = 24 } = {}) {
  const base = foldSections(cut(SHIN_PROFILE, y0, y1, grow), 0.0065);
  return loft(rolledEnds(base, { low: 0.004, high: 0.003 }), seg, { capTop: false, capBottom: false });
}

/** A rolled hem: the fabric folds back on itself instead of ending in a cut. */
function hemRing(profileFn, y, height, grow, seg = 30) {
  return loft(cut(profileFn(), y - height, y + height, grow), seg, { capTop: false, capBottom: false });
}

/**
 * A cloth panel laid on the curved front of the torso: chest pockets, lapels,
 * shirt openings, patches. Flat boxes float off a chest this curved.
 */
function frontPanel(shape, {
  y0, y1, halfW, cx = 0, offset = 0.017, rows = 8, cols = 6, taper = 0,
}) {
  const p = torsoAt(shape);
  const positions = [];
  const uvs = [];
  const index = [];
  for (let j = 0; j <= rows; j += 1) {
    const v = j / rows;
    const y = y0 + (y1 - y0) * v;
    const s = at(p, y);
    const w = (typeof halfW === 'function' ? halfW(y) : halfW) * (1 - taper * v);
    for (let i = 0; i <= cols; i += 1) {
      const u = i / cols;
      const x = cx - w + 2 * w * u;
      const bow = Math.sqrt(Math.max(0.04, 1 - ((x - (s.cx ?? 0)) / Math.max(0.03, s.rx)) ** 2));
      const z = (s.cz ?? 0) + (s.front ?? s.rx) * bow + offset;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const a = j * (cols + 1) + i;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A ribbon on the chest that follows the body: sash, bandolier, bag strap,
 * satchel. Sampled along the diagonal, with its depth taken from the torso
 * profile at every step, so it lies on the chest instead of cutting a corner.
 */
function chestRibbon(shape, {
  from, to, width = 0.04, offset = 0.020, bow = 0.03, steps = 16,
}) {
  const p = torsoAt(shape);
  const positions = [];
  const uvs = [];
  const index = [];
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const px = (-dy / len) * (width / 2);
  const py = (dx / len) * (width / 2);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = lerp(from[0], to[0], t);
    const y = lerp(from[1], to[1], t) - Math.sin(t * Math.PI) * bow;
    const s = at(p, y);
    const curve = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.04, s.rx)) ** 2));
    const z = (s.cz ?? 0) + (s.front ?? s.rx) * curve + offset;
    positions.push(x + px, y + py, z, x - px, y - py, z);
    uvs.push(t, 0, t, 1);
  }
  for (let i = 0; i < steps; i += 1) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A skirt: rings that follow the hip at the waist and flare as they fall. The
 * hem is a folded band, so the inside of the skirt is not visible from below.
 */
/**
 * The widest the body gets anywhere between two heights. A garment hanging from
 * the waist has to clear the hips on its way down, so every ring takes the larger
 * of its own height's width and that maximum. Skirts built from the waist ring
 * alone were narrower than the hips and the hip mesh cut straight through them.
 */
function skirtBase(profile, y, yTop, yBottom) {
  const p = at(profile, y);
  let rx = p.rx;
  let front = p.front ?? p.rx;
  let back = p.back ?? p.rx;
  for (const s of profile) {
    if (s.y > yTop + 1e-4 || s.y < yBottom - 1e-4) continue;
    rx = Math.max(rx, s.rx);
    front = Math.max(front, s.front ?? s.rx);
    back = Math.max(back, s.back ?? s.rx);
  }
  return { rx, front, back };
}

function skirt(profile, { yTop, yBottom, grow = 0.016, flare = 0.10, seg = 34 }) {
  const top = at(profile, yTop);
  const sections = [];
  const steps = 5;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const y = lerp(yTop, yBottom, t);
    const g = grow + flare * Math.pow(t, 1.5);
    const base = skirtBase(profile, y, yTop, yBottom);
    sections.push({
      y,
      rx: base.rx + g,
      front: base.front + g * 0.95,
      back: base.back + g * 0.95,
      cz: (top.cz ?? 0) * (1 - t * 0.5),
    });
  }
  return loft(sections, seg, { capTop: false, capBottom: false });
}

/** The folded hem of a skirt or coat tail. */
function skirtHem(profile, { yTop, yBottom, grow = 0.016, flare = 0.10, seg = 34 }) {
  const base = skirtBase(profile, yBottom, yTop, yBottom);
  const g = grow + flare;
  const sections = [
    { y: yBottom - 0.004, rx: base.rx + g - 0.004, front: base.front + g * 0.95 - 0.004, back: base.back + g * 0.95 - 0.004 },
    { y: yBottom + 0.016, rx: base.rx + g + 0.002, front: base.front + g * 0.95 + 0.002, back: base.back + g * 0.95 + 0.002 },
  ];
  return loft(sections, seg, { capTop: false, capBottom: false });
}

/**
 * A cord along a path: stethoscope tubing, drawstrings, straps. Rings are built
 * perpendicular to the path, so a bend stays round instead of shearing into a
 * row of cylinders at odd angles.
 */
function cord(pts, r, seg = 10) {
  const position = [];
  const uv = [];
  const index = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const a0 = pts[Math.max(0, i - 1)];
    const a1 = pts[Math.min(pts.length - 1, i + 1)];
    const t = new THREE.Vector3(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]).normalize();
    let u = new THREE.Vector3().crossVectors(t, up);
    if (u.lengthSq() < 1e-6) u = new THREE.Vector3(1, 0, 0).cross(t);
    u.normalize();
    const v = new THREE.Vector3().crossVectors(t, u).normalize();
    for (let j = 0; j <= seg; j += 1) {
      const a = (j / seg) * Math.PI * 2;
      position.push(
        p[0] + u.x * Math.cos(a) * r + v.x * Math.sin(a) * r,
        p[1] + u.y * Math.cos(a) * r + v.y * Math.sin(a) * r,
        p[2] + u.z * Math.cos(a) * r + v.z * Math.sin(a) * r,
      );
      uv.push(j / seg, i / Math.max(1, pts.length - 1));
    }
  }
  for (let i = 0; i < pts.length - 1; i += 1) {
    for (let j = 0; j < seg; j += 1) {
      const a = i * (seg + 1) + j;
      const b = a + 1;
      const c = a + seg + 1;
      const d = c + 1;
      index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A leaf: a curved blade, wide in the middle and pointed at the tip. */
function blade(length = 0.17, width = 0.055, curl = 0.035, rows = 5) {
  const positions = [];
  const uvs = [];
  const index = [];
  const cols = 2;
  for (let j = 0; j <= rows; j += 1) {
    const v = j / rows;
    const w = width * Math.sin(Math.PI * (0.16 + v * 0.82));
    const y = -length * v;
    const z = curl * v * v;
    for (let i = 0; i <= cols; i += 1) {
      const u = i / cols;
      positions.push(-w + 2 * w * u, y, z + (u === 0.5 ? 0.004 : 0));
      uvs.push(u, v);
    }
  }
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const a = j * (cols + 1) + i;
      index.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
    }
  }
  // A leaf is a sheet, so seen from behind it does not exist and the gap between
  // two leaves shows the hip. Mirror it just behind itself: the underside of the
  // skirt is then leaf too.
  const front = index.slice();
  const count = positions.length / 3;
  for (let i = 0; i < count; i += 1) {
    positions.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2] - 0.0035);
  }
  for (let i = 0; i < count; i += 1) uvs.push(uvs[i * 2], uvs[i * 2 + 1]);
  for (let i = 0; i < front.length; i += 3) {
    index.push(front[i] + count, front[i + 2] + count, front[i + 1] + count);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The sneaker last, shared by boots, sandals and dress shoes. */
function shoeShell(grow = 0.006, { top = 0.004, bottom = 0.006, z0 = -0.086, z1 = 0.196, zGrow = 0 } = {}) {
  return loftZ(SHOE_LAST
    .filter((s) => s.z >= z0 && s.z <= z1)
    .map((s) => ({
      ...s,
      // push the heel and toe caps past the shoe underneath: two coplanar caps
      // z-fight, and the white outsole wins at the toe as a bright sliver
      z: s.z + Math.sign(s.z) * zGrow,
      halfW: s.halfW + grow,
      bottom: s.bottom - bottom,
      top: s.top + top,
    })), 20);
}

/** A boot: a shaft cut from the shin plus a foot cut from the shoe last. */
function boot(out, name, color, { shaftTop = 0.14, cuff = null, sole = null, toe = null } = {}) {
  const s = stageOf(out, name);
  if (!s) return;
  // The shaft tapers into the ankle rather than sitting on the leg as a can.
  const shaft = cut(SHIN_PROFILE, -0.10, shaftTop, 0.011).map((sec) => {
    const t = clamp01((sec.y + 0.10) / 0.16);
    const k = 0.34 + 0.66 * (1 - t);
    return { ...sec, rx: sec.rx - 0.011 * (1 - k), front: sec.front - 0.011 * (1 - k), back: sec.back - 0.011 * (1 - k) };
  });
  put(s, loft(shaft, 24, { capTop: false, capBottom: false }), color);
  // The upper drops over the toe box instead of capping the last with a dome:
  // a bulbous toe is what made every boot read as a clown shoe.
  put(s, loftZ(SHOE_LAST.map((sec) => {
    const toe = Math.max(0, sec.z - 0.060);
    return {
      ...sec,
      z: sec.z + Math.sign(sec.z) * 0.010,
      // wider at the toe: the shoe underneath wears a bright toe cap that shows
      // through a boot cut flush to the last
      halfW: sec.halfW + 0.008 + Math.max(0, sec.z - 0.080) * 0.24,
      bottom: sec.bottom - 0.004,
      // The boot's toe has to stay above the shoe's toe cap: dropped below it,
      // the training shoe's cream bumper showed as a pale patch on every boot.
      top: Math.min(sec.bottom + 0.100, sec.top + 0.016),
    };
  }), 16), color);
  if (cuff) {
    put(s, loft(cut(SHIN_PROFILE, shaftTop - 0.044, shaftTop + 0.002, 0.016), 24, { capTop: false, capBottom: false }), cuff);
  }
  put(s, loftZ(SHOE_LAST.map((sec) => ({
    ...sec, z: sec.z + Math.sign(sec.z) * 0.010,
    halfW: sec.halfW + 0.011 + Math.max(0, sec.z - 0.080) * 0.14,
    bottom: sec.bottom - 0.010, top: sec.bottom + 0.008,
  })), 16), sole || 0x241a12);
  // heel block and toe-cap seam
  put(s, G.box, sole || 0x241a12, { pos: [0, -0.164, 0.012], scale: [0.082, 0.024, 0.100] });
  put(s, G.box, sole || 0x241a12, { pos: [0, -0.126, 0.104], scale: [0.086, 0.005, 0.009], rot: [0.34, 0, 0] });
  if (toe) put(s, shoeShell(0.009, { top: 0.006, zGrow: 0.011 }), toe);
}

/* ------------------------------------------------------------------ shapes */

function context(spec = {}) {
  return { shape: bodyShape(spec.style || {}), style: spec.style || {}, palette: spec.palette || {} };
}

/* ================================================================ outfits */

export const WARDROBE = {
  /* -- Noah's own layers are part of the body; nothing to add ------------- */

  /* -- Chrome Reaper: an industrial loader, visible frame and all ---------- */
  reaperHead(out) {
    const h = stageOf(out, 'head');
    // A machined skull: a tapered casing, a bolted brow, one sensor bar.
    put(h, loft([
      { y: -0.115, rx: 0.078, front: 0.086, back: 0.082 },
      { y: -0.070, rx: 0.098, front: 0.104, back: 0.100 },
      { y: -0.010, rx: 0.106, front: 0.110, back: 0.108 },
      { y: 0.060, rx: 0.100, front: 0.104, back: 0.106 },
      { y: 0.108, rx: 0.074, front: 0.080, back: 0.086 },
      { y: 0.132, rx: 0.036, front: 0.042, back: 0.046 },
    ], 26), 0x6a727b);
    // face plate
    put(h, loft([
      { y: -0.100, rx: 0.062, front: 0.096, back: 0.0, cz: -0.002 },
      { y: -0.040, rx: 0.082, front: 0.106, back: 0.0, cz: -0.004 },
      { y: 0.020, rx: 0.084, front: 0.108, back: 0.0, cz: -0.004 },
      { y: 0.060, rx: 0.074, front: 0.100, back: 0.0, cz: -0.002 },
    ], 22), 0x59616a);
    for (const sx of [-1, 1]) {
      put(h, G.box, 0x12161b, { pos: [sx * 0.044, 0.026, 0.103], scale: [0.056, 0.032, 0.03] });
      put(h, G.box, 0x9df6ff, { glow: true, pos: [sx * 0.044, 0.028, 0.118], scale: [0.046, 0.012, 0.008] });
      // cheek vents
      for (let i = 0; i < 3; i += 1) {
        put(h, G.box, 0x2c3238, { pos: [sx * 0.062, -0.036 - i * 0.019, 0.088], scale: [0.038, 0.007, 0.012] });
      }
      // hydraulic jaw hinge
      put(h, G.cyl, 0x3a4148, { pos: [sx * 0.098, -0.03, -0.006], scale: [0.018, 0.03, 0.018], rot: [0, 0, Math.PI / 2] });
    }
    put(h, G.box, 0x2c3238, { pos: [0, -0.062, 0.098], scale: [0.086, 0.02, 0.02] });
    put(h, G.box, 0x9df6ff, { glow: true, pos: [0, -0.062, 0.110], scale: [0.05, 0.006, 0.006] });
    put(h, G.box, 0x8c97a3, { pos: [0, 0.114, 0.02], scale: [0.02, 0.018, 0.14] });
    put(h, G.cyl, 0x3a4148, { pos: [0, 0.150, -0.02], scale: [0.010, 0.06, 0.010] });
    put(h, G.sphere, 0xff4d4d, { pos: [0, 0.184, -0.02], scale: [0.016, 0.016, 0.016] });
  },
  reaperFrame(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    // breastplate over the chest, not a slab in front of it
    put(t, torsoShell(shape, { y0: -0.02, y1: 0.17, grow: 0.020 }), 0x4a525a);
    put(t, torsoBand(shape, 0.01, 0.03, 0.030), 0x3a4148);
    // exposed ribs below the plate
    for (let i = 0; i < 3; i += 1) {
      put(t, torsoBand(shape, -0.04 - i * 0.045, 0.016, 0.016 + i * 0.002), 0x77828d);
    }
    put(t, G.sphere, 0x9df6ff, { glow: true, pos: [0, 0.005, 0.128], scale: [0.032, 0.032, 0.022] });
    put(t, G.torus, 0x59616a, { pos: [0, 0.005, 0.116], scale: [0.052, 0.052, 0.03], rot: [0, 0, 0] });
    for (const sx of [-1, 1]) {
      // shoulder yoke
      put(t, G.box, 0x59616a, { pos: [sx * 0.145, 0.152, 0.0], scale: [0.085, 0.05, 0.15], rot: [0, 0, sx * -0.22] });
      put(t, G.cyl, 0x8c97a3, { pos: [sx * 0.10, 0.075, 0.105], scale: [0.012, 0.15, 0.012], rot: [0, 0, sx * 0.16] });
    }
    // pistons along the upper arms
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, G.cyl, 0x77828d, { pos: [-side * 0.02, 0.02, 0.05], scale: [0.013, 0.20, 0.013], rot: [0.05, 0, side * 0.05] });
      put(a, G.cyl, 0x8c97a3, { pos: [-side * 0.02, 0.10, 0.05], scale: [0.019, 0.06, 0.019] });
      put(a, G.sphere, 0x59616a, { pos: [-side * 0.06, 0.15, 0.0], scale: [0.058, 0.055, 0.058] });
    }
  },
  reaperJoints(out, ctx) {
    for (const side of [1, -1]) {
      const low = stageOf(out, side > 0 ? 'armLL' : 'armLR');
      put(low, forearmShell({ y0: -0.135, y1: 0.10, grow: 0.014 }), 0x4a525a);
      put(low, G.torus, 0x8c97a3, { pos: [0, 0.10, 0], scale: [0.05, 0.05, 0.04], rot: [Math.PI / 2, 0, 0] });
    }
    for (const name of ['thighL', 'thighR']) {
      const thigh = stageOf(out, name);
      put(thigh, loft(cut(thighProfile(name === 'thighL' ? 1 : -1), -0.14, 0.22, 0.016), 20, { capTop: false, capBottom: false }), 0x3a4148);
      put(thigh, G.torus, 0x8c97a3, { pos: [0, -0.15, 0], scale: [0.062, 0.062, 0.045], rot: [Math.PI / 2, 0, 0] });
    }
    boot(out, 'shinL', 0x3a4148, { shaftTop: 0.10, cuff: 0x59616a, sole: 0x1a1f24 });
    boot(out, 'shinR', 0x3a4148, { shaftTop: 0.10, cuff: 0x59616a, sole: 0x1a1f24 });
  },

  /* -- Dusty Drifter: worn work shirt, belt, satchel, boots ---------------- */
  oliveShirt(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    put(t, torsoShell(shape, { y0: -0.20, y1: 0.176, grow: 0.014 }), 0x6b6a45);
    put(t, torsoBand(shape, -0.196, 0.03, 0.018), 0x5a5a38);
    // open collar: two points lying on the chest
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: 0.10, y1: 0.176, halfW: 0.030, cx: sx * 0.036, offset: 0.020 }), 0x5f5e3d);
    }
    put(t, frontPanel(shape, { y0: -0.19, y1: 0.15, halfW: 0.010, offset: 0.018 }), 0x4a4a30);
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: 0.03, y1: 0.095, halfW: 0.042, cx: sx * 0.082, offset: 0.019 }), 0x5f5e3d);
      put(t, frontPanel(shape, { y0: 0.095, y1: 0.112, halfW: 0.044, cx: sx * 0.082, offset: 0.021 }), 0x4a4a30);
    }
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: 0.055, y1: 0.205, grow: 0.013 }), 0x6b6a45);
      put(a, armShell(side, { y0: 0.045, y1: 0.075, grow: 0.019 }), 0x5a5a38);
    }
  },
  /* -- Dusty Drifter (Joel look): green checked shirt, rolled sleeves ----- */
  plaidShirt(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    const GREEN = 0x4f6340;
    const DARK = 0x3f5034;
    const KHAKI = 0x9c9a6b;
    const POCKET = 0x5e7250;
    put(t, torsoShell(shape, { y0: -0.202, y1: 0.176, grow: 0.014, seg: 34 }), GREEN);
    put(t, torsoBand(shape, -0.196, 0.030, 0.018), DARK);
    for (const y of [-0.150, -0.088, -0.026, 0.036, 0.098]) {
      put(t, torsoBand(shape, y, 0.012, 0.0148), KHAKI);
    }
    for (const y of [-0.119, -0.057, 0.005, 0.067, 0.125]) {
      put(t, torsoBand(shape, y, 0.005, 0.0152), DARK);
    }
    for (const x of [-0.098, -0.050, 0.050, 0.098]) {
      put(t, frontPanel(shape, { y0: -0.195, y1: 0.155, halfW: 0.006, cx: x, offset: 0.0172, rows: 6, cols: 1 }), KHAKI);
    }
    for (const x of [-0.074, 0.0, 0.074]) {
      put(t, frontPanel(shape, { y0: -0.192, y1: 0.152, halfW: 0.003, cx: x, offset: 0.0178, rows: 6, cols: 1 }), DARK);
    }
    put(t, frontPanel(shape, { y0: -0.19, y1: 0.148, halfW: 0.013, offset: 0.020 }), DARK);
    for (let i = 0; i < 6; i += 1) {
      const y = 0.122 - i * 0.05;
      const bp = torsoFrontPoints(shape, () => 0, y, y, 0.022, 1)[0];
      put(t, G.bead, 0xd9d2b8, { pos: bp, scale: [0.008, 0.008, 0.005] });
    }
    put(t, torsoBand(shape, 0.168, 0.026, 0.019), DARK);
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: 0.122, y1: 0.176, halfW: 0.026, cx: sx * 0.040, offset: 0.021, rows: 4, cols: 4 }), POCKET);
      put(t, frontPanel(shape, { y0: 0.050, y1: 0.122, halfW: 0.040, cx: sx * 0.090, offset: 0.0185, rows: 4, cols: 4 }), POCKET);
      put(t, frontPanel(shape, { y0: 0.118, y1: 0.132, halfW: 0.043, cx: sx * 0.090, offset: 0.0205, rows: 2, cols: 4 }), DARK);
      const pp = torsoFrontPoints(shape, () => sx * 0.092, 0.108, 0.108, 0.022, 1)[0];
      put(t, G.bead, 0xc9c2a4, { pos: pp, scale: [0.007, 0.007, 0.005] });
    }
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: -0.100, y1: 0.208, grow: 0.013 }), GREEN);
      for (const y of [0.076, -0.012, -0.066]) {
        put(a, armShell(side, { y0: y - 0.008, y1: y + 0.008, grow: 0.0145 }), KHAKI);
      }
      put(a, armShell(side, { y0: -0.134, y1: -0.096, grow: 0.015 }), 0x6f8058);
      put(a, armShell(side, { y0: -0.138, y1: -0.125, grow: 0.021 }), KHAKI);
      put(a, armShell(side, { y0: -0.107, y1: -0.097, grow: 0.021 }), KHAKI);
    }
  },
  workBelt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, pelvisBand(0.094, 0.046, 0.022), 0x3a2a1c);
    put(p, G.box, 0x9a8b6a, { pos: [0, 0.094, 0.113], scale: [0.046, 0.038, 0.014] });
    put(p, G.box, 0x2a2220, { pos: [0, 0.094, 0.119], scale: [0.026, 0.020, 0.008] });
    put(p, G.box, 0x4a3524, { pos: [0.152, -0.005, 0.012], scale: [0.052, 0.120, 0.044], rot: [0, 0.25, 0.05] });
    put(p, G.box, 0x3a2a1c, { pos: [0.150, 0.052, 0.014], scale: [0.060, 0.030, 0.052], rot: [0, 0.25, 0.05] });
    put(p, G.box, 0x6a4527, { pos: [0.156, 0.100, 0.018], scale: [0.032, 0.084, 0.038], rot: [0.18, 0.25, 0.38] });
    put(p, G.cyl, 0x6a727c, { pos: [0.170, 0.078, 0.024], scale: [0.024, 0.054, 0.024], rot: [0.20, 0.25, 0.38] });
  },
  utilityBelt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, pelvisBand(0.078, 0.052, 0.029), 0x4a3524);
    put(p, G.box, 0xd9b44a, { pos: [0, 0.078, 0.128], scale: [0.05, 0.042, 0.016] });
    for (const sx of [-1, 1]) {
      put(p, G.box, 0x5a4028, { pos: [sx * 0.114, 0.055, 0.068], scale: [0.052, 0.075, 0.042], rot: [0, sx * 0.5, 0] });
    }
    put(p, G.cyl, 0x8c97a3, { pos: [-0.132, -0.012, 0.034], scale: [0.028, 0.06, 0.028] });
  },
  satchel(out, ctx) {
    const t = stageOf(out, 'torso');
    // the strap hugs the chest and shoulder instead of cutting across it
    put(t, chestRibbon(ctx.shape, { from: [-0.10, 0.168], to: [0.135, -0.185], width: 0.045, offset: 0.031, bow: 0.012 }), 0x4a3524);
    const p = stageOf(out, 'pelvis');
    put(p, G.box, 0x5a4028, { pos: [0.152, -0.005, 0.02], scale: [0.10, 0.135, 0.075], rot: [0, 0.22, 0.04] });
    put(p, G.box, 0x4a3524, { pos: [0.152, 0.052, 0.03], scale: [0.104, 0.04, 0.082], rot: [0, 0.22, 0.04] });
    put(p, G.box, 0xd9b44a, { pos: [0.152, 0.032, 0.070], scale: [0.026, 0.018, 0.012], rot: [0, 0.22, 0] });
  },
  /* -- Dusty Drifter: brown fedora, open leather jacket, coiled whip ----- */
  drifterHat(out) {
    const h = stageOf(out, 'head');
    const FELT = 0x6e4f32;
    const BAND = 0x3e2a1a;
    // Wide felt brim: down at the front, turned up at the back.
    const wave = (a) => -0.014 * Math.max(0, Math.sin(a)) + 0.012 * Math.max(0, -Math.sin(a));
    put(h, loft([
      { y: 0.094, rx: 0.164, front: 0.166, back: 0.164, yWave: wave },
      { y: 0.086, rx: 0.212, front: 0.216, back: 0.204, yWave: wave },
      { y: 0.078, rx: 0.240, front: 0.244, back: 0.226, yWave: wave },
    ], 34, { capTop: false, capBottom: false }), FELT);
    // Pinched crown.
    put(h, loft([
      { y: 0.090, rx: 0.150, front: 0.152, back: 0.148 },
      { y: 0.120, rx: 0.144, front: 0.148, back: 0.140 },
      { y: 0.146, rx: 0.126, front: 0.132, back: 0.122 },
      { y: 0.160, rx: 0.080, front: 0.072, back: 0.096 },
    ], 30), FELT);
    // Darker grosgrain band and the crease in the top.
    put(h, loft([
      { y: 0.096, rx: 0.152, front: 0.155, back: 0.150 },
      { y: 0.113, rx: 0.149, front: 0.153, back: 0.146 },
    ], 30, { capTop: false, capBottom: false }), BAND);
    put(h, G.sphere, BAND, { pos: [0, 0.160, 0.002], scale: [0.048, 0.008, 0.088] });
  },
  adventureJacket(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    const JACKET = 0x5a3a22;
    const DARK = 0x3e2717;
    const SHIRT = 0x6b6a45;
    // Open brown leather jacket: shell over the olive shirt, with the shirt
    // panel down the middle and folded lapels framing it.
    put(t, torsoShell(shape, { y0: -0.202, y1: 0.176, grow: 0.021, seg: 34 }), JACKET);
    put(t, torsoBand(shape, -0.196, 0.030, 0.025), DARK);
    put(t, frontPanel(shape, { y0: -0.194, y1: 0.156, halfW: 0.040, offset: 0.025, rows: 8, cols: 4 }), SHIRT);
    put(t, frontPanel(shape, { y0: -0.194, y1: 0.150, halfW: 0.008, offset: 0.027, rows: 8, cols: 2 }), 0x4a4a30);
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: 0.018, y1: 0.172, halfW: (y) => 0.020 + Math.max(0, y - 0.018) * 0.11, cx: sx * 0.062, offset: 0.028, rows: 6, cols: 4 }), DARK);
      put(t, frontPanel(shape, { y0: 0.130, y1: 0.178, halfW: 0.036, cx: sx * 0.046, offset: 0.023, rows: 4, cols: 4 }), JACKET);
    }
    // shirt buttons following the chest curve
    for (let i = 0; i < 4; i += 1) {
      const y = 0.100 - i * 0.075;
      const bp = torsoFrontPoints(shape, () => 0, y, y, 0.029, 1)[0];
      put(t, G.bead, 0xd9d2b8, { pos: bp, scale: [0.009, 0.009, 0.006] });
    }
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: -0.145, y1: 0.208, grow: 0.017 }), JACKET);
      put(a, armShell(side, { y0: -0.155, y1: -0.128, grow: 0.022 }), DARK);
    }
  },
  whip(out) {
    const p = stageOf(out, 'pelvis');
    const LEATHER = 0x4a2f1c;
    // Coiled bullwhip on the left hip, handle up.
    for (const [i, sx, sy] of [[0, 0.062, 0.088], [1, 0.046, 0.068], [2, 0.032, 0.048]]) {
      put(p, G.torus, i === 2 ? 0x5a3a22 : LEATHER, {
        pos: [-0.158 - i * 0.004, 0.012 - i * 0.006, 0.018 + i * 0.006],
        scale: [sx, sy, 0.050], rot: [0.12, 0.45, 0.10],
      });
    }
    put(p, G.cyl, 0x6e4a2a, { pos: [-0.150, 0.082, 0.038], scale: [0.011, 0.072, 0.011], rot: [0.15, 0.45, 0.16] });
    put(p, G.sphere, 0xd9b44a, { pos: [-0.156, 0.119, 0.045], scale: [0.014, 0.014, 0.014] });
  },
  backpack(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    // Small brown canvas pack on the back with two shoulder straps.
    put(t, G.sphere, 0x6e4f32, { pos: [0, 0.020, -0.152], scale: [0.108, 0.145, 0.072] });
    put(t, G.sphere, 0x5a3f28, { pos: [0, 0.088, -0.146], scale: [0.100, 0.060, 0.062] });
    put(t, G.box, 0x4a3524, { pos: [0, -0.050, -0.195], scale: [0.132, 0.036, 0.038] });
    put(t, G.box, 0xd9b44a, { pos: [0, 0.016, -0.218], scale: [0.028, 0.022, 0.012] });
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: -0.030, y1: 0.168, halfW: 0.013, cx: sx * 0.082, offset: 0.018, rows: 6, cols: 2 }), 0x4a3524);
    }
  },
  archerCap(out) {
    const h = stageOf(out, 'head');
    const GREEN = 0x1f5a2f;
    const DARK = 0x174725;
    const FEATHER = 0x9fd64f;
    const TIP = 0xf0d878;
    // Soft green archer's cap: a turned-up brim, a tall pointed crown and a
    // long feather. A flat beret read as military, not as the Emerald Archer.
    put(h, loft([
      { y: 0.118, rx: 0.132, front: 0.136, back: 0.130 },
      { y: 0.106, rx: 0.168, front: 0.178, back: 0.162, yWave: (a) => 0.012 * Math.max(0, Math.sin(a)) },
      { y: 0.100, rx: 0.182, front: 0.194, back: 0.174, yWave: (a) => 0.014 * Math.max(0, Math.sin(a)) },
    ], 30, { capTop: false, capBottom: false }), DARK);
    put(h, loft([
      { y: 0.108, rx: 0.134, front: 0.138, back: 0.130 },
      { y: 0.140, rx: 0.128, front: 0.130, back: 0.124 },
      { y: 0.172, rx: 0.098, front: 0.096, back: 0.100, cx: 0.010 },
      { y: 0.204, rx: 0.052, front: 0.048, back: 0.056, cx: 0.022 },
      { y: 0.224, rx: 0.014, front: 0.013, back: 0.015, cx: 0.030 },
    ], 26), GREEN);
    put(h, G.sphere, DARK, { pos: [0, 0.104, 0.106], scale: [0.108, 0.018, 0.080], rot: [0.30, 0, 0] });
    // Long feather rising off the left side of the band.
    put(h, G.cone, FEATHER, { pos: [-0.104, 0.225, -0.018], scale: [0.024, 0.190, 0.024], rot: [-0.30, -0.15, 0.62] });
    put(h, G.cone, TIP, { pos: [-0.162, 0.324, -0.048], scale: [0.013, 0.070, 0.013], rot: [-0.30, -0.15, 0.62] });
    put(h, G.sphere, 0xd9b44a, { pos: [-0.058, 0.140, 0.006], scale: [0.016, 0.016, 0.016] });
  },
  archerQuiver(out, ctx) {
    const t = stageOf(out, 'torso');
    const LEATHER = 0x5a3a22;
    const DARK = 0x3e2717;
    // Quiver strap across the chest.
    put(t, chestRibbon(ctx.shape, { from: [0.118, 0.168], to: [-0.122, -0.150], width: 0.034, offset: 0.028, bow: 0.012 }), LEATHER);
    // Quiver slung high on the back, the open end over the right shoulder.
    put(t, G.cyl, LEATHER, { pos: [0.120, 0.062, -0.142], scale: [0.048, 0.285, 0.048], rot: [0.12, 0, -0.52] });
    put(t, G.cyl, DARK, { pos: [0.191, 0.190, -0.158], scale: [0.052, 0.038, 0.052], rot: [0.12, 0, -0.52] });
    const feath = [0x7dbb4a, 0x4fae4f, 0xd9b44a, 0x7dbb4a]; // fletching
    for (let i = 0; i < 4; i += 1) {
      const ox = 0.184 + (i - 1.5) * 0.022;
      const oy = 0.208 + (i % 2 ? 0.014 : 0);
      const oz = -0.186 + (i - 1.5) * 0.008;
      put(t, G.cyl, 0xc9a46a, { pos: [ox, oy, oz], scale: [0.006, 0.140, 0.006], rot: [0.10, 0, -0.34] });
      put(t, G.box, feath[i], { pos: [ox + 0.028, oy + 0.078, oz], scale: [0.026, 0.070, 0.010], rot: [0.10, 0, -0.34] });
      put(t, G.cone, 0xe8e2d2, { pos: [ox + 0.044, oy + 0.103, oz], scale: [0.008, 0.028, 0.008], rot: [0.10, 0, -0.34] });
    }
  },
  boots(out) {
    boot(out, 'shinL', 0x3a2a1c, { shaftTop: 0.10, cuff: 0x5a4028, sole: 0x241a12 });
    boot(out, 'shinR', 0x3a2a1c, { shaftTop: 0.10, cuff: 0x5a4028, sole: 0x241a12 });
  },

  /* -- Emerald Ace: tunic, belt, boots, one pauldron ----------------------- */
  greenTunic(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    put(t, torsoShell(shape, { y0: -0.205, y1: 0.174, grow: 0.015 }), 0x2f6b3a);
    put(t, torsoBand(shape, -0.198, 0.035, 0.020), 0x24512e);
    // V neck with a laced collar
    put(t, frontPanel(shape, { y0: 0.05, y1: 0.172, halfW: (y) => 0.012 + (y - 0.05) * 0.16, offset: 0.019 }), 0x24512e);
    put(t, torsoBand(shape, 0.168, 0.026, 0.022), 0x24512e);
    // gold piping on the collar edge
    put(t, torsoBand(shape, 0.156, 0.008, 0.023), 0xd9b44a);
    for (let i = 0; i < 4; i += 1) {
      put(t, G.box, 0xd9b44a, {
        pos: [0.0, 0.148 - i * 0.026, 0.140], scale: [0.034, 0.006, 0.006], rot: [0, 0, i % 2 ? 0.35 : -0.35],
      });
    }
    // tunic skirt: a short flared fall over the hips
    const p = stageOf(out, 'pelvis');
    put(p, skirt(PELVIS_PROFILE, { yTop: 0.115, yBottom: -0.055, grow: 0.018, flare: 0.030 }), 0x2f6b3a);
    put(p, skirtHem(PELVIS_PROFILE, { yTop: 0.115, yBottom: -0.055, grow: 0.018, flare: 0.032 }), 0xd9b44a);
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: 0.016, y1: 0.205, grow: 0.014 }), 0x2f6b3a);
      put(a, armShell(side, { y0: 0.010, y1: 0.040, grow: 0.020 }), 0x24512e);
      put(a, armShell(side, { y0: 0.011, y1: 0.021, grow: 0.022 }), 0xd9b44a);
    }
  },
  fantasyBelt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, pelvisBand(0.075, 0.05, 0.026), 0x5a3a20);
    put(p, G.box, 0xd9b44a, { pos: [0, 0.075, 0.120], scale: [0.042, 0.038, 0.016] });
    put(p, G.box, 0x4a2f1a, { pos: [0.128, -0.01, 0.05], scale: [0.038, 0.13, 0.022], rot: [0, 0.4, -0.08] });
  },
  tallBoots(out) {
    boot(out, 'shinL', 0x4a3524, { shaftTop: 0.14, cuff: 0x5a4028, sole: 0x2a1f16 });
    boot(out, 'shinR', 0x4a3524, { shaftTop: 0.14, cuff: 0x5a4028, sole: 0x2a1f16 });
  },
  /* -- Emerald Ace (Link look): hero's tunic, belt, boots, cap, gear ------- */
  heroTunic(out, ctx) {
    const t = stageOf(out, 'torso');
    const p = stageOf(out, 'pelvis');
    const { shape } = ctx;
    const GREEN = 0x2f7a3c;
    const DARK = 0x1f5a2f;
    const CREAM = 0xece6d6;
    // Green tunic body with a notched collar over a white undershirt.
    put(t, torsoShell(shape, { y0: -0.205, y1: 0.172, grow: 0.018, seg: 24 }), GREEN);
    put(t, torsoBand(shape, 0.176, 0.022, 0.022), CREAM);
    put(t, torsoBand(shape, 0.190, 0.008, 0.024), 0xdfd8c6);
    put(t, frontPanel(shape, { y0: 0.108, y1: 0.178, halfW: (y) => 0.003 + (y - 0.108) * 0.38, offset: 0.024, rows: 4, cols: 3 }), CREAM);
    // dark green tunic edging round the V-neck
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: 0.116, y1: 0.178, halfW: 0.007, cx: sx * 0.026, offset: 0.0265, rows: 3, cols: 1 }), DARK);
    }
    // subtle front seam down the tunic
    put(t, frontPanel(shape, { y0: -0.160, y1: 0.095, halfW: 0.003, offset: 0.0245, rows: 4, cols: 1 }), DARK);
    // tunic skirt flares over the hips, with a darker hem.
    put(p, skirt(PELVIS_PROFILE, { yTop: 0.112, yBottom: -0.112, grow: 0.019, flare: 0.032, seg: 20 }), GREEN);
    put(p, skirtHem(PELVIS_PROFILE, { yTop: 0.112, yBottom: -0.112, grow: 0.019, flare: 0.032, seg: 20 }), DARK);
    // white undershirt sleeves under short green tunic sleeves, then brown gauntlets.
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      const low = stageOf(out, side > 0 ? 'armLL' : 'armLR');
      put(a, armShell(side, { y0: -0.145, y1: 0.205, grow: 0.012, seg: 16 }), CREAM);
      put(a, armShell(side, { y0: 0.016, y1: 0.204, grow: 0.019, seg: 20 }), GREEN);
      put(a, armShell(side, { y0: 0.008, y1: 0.026, grow: 0.022, seg: 16 }), DARK);
      put(low, forearmShell({ y0: -0.086, y1: 0.142, grow: 0.012, seg: 14 }), CREAM);
      put(low, forearmShell({ y0: -0.158, y1: -0.068, grow: 0.018, seg: 18 }), 0x5a3a22);
      put(low, forearmShell({ y0: -0.158, y1: -0.140, grow: 0.022, seg: 14 }), 0x3f2817);
      put(low, G.box, 0x3f2817, { pos: [side * 0.045, -0.112, 0.012], scale: [0.016, 0.070, 0.054], rot: [0, 0, side * 0.10] });
      put(low, G.bead, 0xd9b44a, { pos: [side * 0.058, -0.112, 0.018], scale: [0.010, 0.010, 0.010] });
    }
  },
  heroBelt(out, ctx) {
    const p = stageOf(out, 'pelvis');
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    // Three-point brown leather belt over the tunic skirt.
    put(p, pelvisBand(0.082, 0.046, 0.025), 0x5a3a22);
    put(p, G.box, 0xd9b44a, { pos: [0, 0.075, 0.124], scale: [0.046, 0.040, 0.016] });
    put(p, G.box, 0x4a2f1c, { pos: [0, 0.075, 0.130], scale: [0.020, 0.024, 0.008] });
    for (const sx of [-1, 1]) {
      put(p, G.box, 0x4a2f1c, { pos: [sx * 0.125, 0.042, 0.028], scale: [0.052, 0.072, 0.036], rot: [0, sx * 0.6, 0] });
      put(p, G.box, 0x5a3a22, { pos: [sx * 0.126, 0.074, 0.030], scale: [0.056, 0.022, 0.040], rot: [0, sx * 0.6, 0] });
    }
    // Leather baldric across the chest for the sword and shield on the back.
    put(t, chestRibbon(shape, { from: [-0.112, 0.162], to: [0.114, -0.148], width: 0.032, offset: 0.030, bow: 0.010 }), 0x5a3a22);
    put(t, chestRibbon(shape, { from: [-0.104, 0.156], to: [0.120, -0.154], width: 0.006, offset: 0.033, bow: 0.010 }), 0x3f2817);
  },
  heroBoots(out) {
    for (const name of ['shinL', 'shinR']) {
      boot(out, name, 0x5a3a22, { shaftTop: 0.170, cuff: 0x8a5a32, sole: 0x2a1c12, toe: 0x6a4528 });
      const s = stageOf(out, name);
      // leather strap round the ankle with a brass buckle
      put(s, loft(cut(SHIN_PROFILE, 0.056, 0.074, 0.017), 14, { capTop: false, capBottom: false }), 0x3a2518);
      put(s, G.box, 0xd9b44a, { pos: [0.046, 0.065, 0.050], scale: [0.018, 0.018, 0.012], rot: [0, 0.5, 0] });
    }
  },
  heroCap(out) {
    const h = stageOf(out, 'head');
    const GREEN = 0x369446;
    const DARK = 0x226b33;
    // Green cap hugging the crown, with a dark seam round the rim.
    put(h, loft([
      { y: 0.092, rx: 0.111, front: 0.114, back: 0.124, cz: -0.006,
        yWave: (a) => 0.016 * Math.sin(a) - 0.006 * Math.abs(Math.cos(a)) - 0.004 * Math.abs(Math.sin(a * 2)) },
      { y: 0.122, rx: 0.109, front: 0.112, back: 0.123, cz: -0.006 },
      { y: 0.158, rx: 0.101, front: 0.102, back: 0.116, cz: -0.008 },
      { y: 0.186, rx: 0.083, front: 0.080, back: 0.106, cz: -0.014 },
      { y: 0.198, rx: 0.058, front: 0.052, back: 0.082, cz: -0.028, cx: 0.004 },
    ], 24), GREEN);
    put(h, loft([
      { y: 0.092, rx: 0.114, front: 0.117, back: 0.127, cz: -0.006,
        yWave: (a) => 0.016 * Math.sin(a) - 0.006 * Math.abs(Math.cos(a)) - 0.004 * Math.abs(Math.sin(a * 2)) },
      { y: 0.100, rx: 0.114, front: 0.116, back: 0.127, cz: -0.006 },
    ], 24, { capTop: false, capBottom: false }), DARK);
    // Long tail bending back and drooping beside the shoulder to a point. Rings
    // run from tip up to root so the faces point outward like every other loft.
    put(h, loft([
      { y: -0.155, rx: 0.004, front: 0.003, back: 0.004, cz: 0.000, cx: 0.196 },
      { y: -0.112, rx: 0.012, front: 0.009, back: 0.012, cz: -0.012, cx: 0.186 },
      { y: -0.050, rx: 0.022, front: 0.017, back: 0.024, cz: -0.034, cx: 0.166 },
      { y: 0.018, rx: 0.032, front: 0.025, back: 0.038, cz: -0.058, cx: 0.135 },
      { y: 0.082, rx: 0.041, front: 0.032, back: 0.052, cz: -0.078, cx: 0.092 },
      { y: 0.140, rx: 0.050, front: 0.040, back: 0.066, cz: -0.085, cx: 0.045 },
      { y: 0.182, rx: 0.058, front: 0.050, back: 0.080, cz: -0.058, cx: 0.020 },
      { y: 0.196, rx: 0.060, front: 0.054, back: 0.085, cz: -0.036, cx: 0.004 },
    ], 22), GREEN);
  },
  pointedEars(out) {
    const h = stageOf(out, 'head');
    const SKIN = 0xe0b48c;
    for (const sx of [-1, 1]) {
      // Long Hylian ear, angled out and up from the side of the head.
      put(h, G.bead, SKIN, { pos: [sx * 0.098, 0.014, 0.004], scale: [0.024, 0.026, 0.020] });
      put(h, G.cone, SKIN, { pos: [sx * 0.136, 0.032, 0.006], scale: [0.031, 0.088, 0.016], rot: [0, 0, -sx * 1.20] });
      put(h, G.cone, 0xc98f72, { pos: [sx * 0.132, 0.030, 0.012], scale: [0.016, 0.056, 0.008], rot: [0, 0, -sx * 1.20] });
    }
  },
  hylianGear(out) {
    const t = stageOf(out, 'torso');
    const Z = -0.166;
    // Hylian shield on the back: blue kite, silver rim, red crest, gold Triforce.
    // Kept low enough that its top rim hides behind the shoulders from the front.
    put(t, G.sphere, 0xc9ced6, { pos: [0, -0.020, Z], scale: [0.176, 0.235, 0.020] });
    put(t, G.cone, 0xc9ced6, { pos: [0, -0.175, Z], scale: [0.188, 0.265, 0.020], rot: [0, 0, Math.PI] });
    put(t, G.sphere, 0x2457b0, { pos: [0, -0.020, Z - 0.006], scale: [0.160, 0.219, 0.024] });
    put(t, G.cone, 0x2457b0, { pos: [0, -0.167, Z - 0.006], scale: [0.172, 0.248, 0.024], rot: [0, 0, Math.PI] });
    // red Loftwing crest in flat plates on the rear face of the shield
    const ZC = Z - 0.026;
    put(t, G.box, 0xb83a32, { pos: [0, -0.075, ZC], scale: [0.042, 0.076, 0.010] });
    put(t, G.cone, 0xb83a32, { pos: [0, -0.140, ZC], scale: [0.034, 0.070, 0.010], rot: [0, 0, Math.PI] });
    put(t, G.cone, 0xb83a32, { pos: [0, -0.033, ZC], scale: [0.030, 0.050, 0.010] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0xb83a32, { pos: [sx * 0.056, -0.045, ZC], scale: [0.110, 0.026, 0.010], rot: [0, 0, sx * 0.35] });
      put(t, G.box, 0xb83a32, { pos: [sx * 0.095, -0.007, ZC], scale: [0.062, 0.020, 0.010], rot: [0, 0, sx * 0.85] });
      put(t, G.box, 0xb83a32, { pos: [sx * 0.040, -0.107, ZC], scale: [0.050, 0.018, 0.010], rot: [0, 0, -sx * 0.45] });
    }
    // gold Triforce on the upper shield
    for (const [dx, dy] of [[0, 0.072], [-0.030, 0.038], [0.030, 0.038]]) {
      put(t, G.cone, 0xe6c84a, { pos: [dx, dy, ZC], scale: [0.028, 0.032, 0.010] });
    }
    // Master Sword in its scabbard, slung diagonally across the back.
    const tilt = -0.56;
    const dx = 0.531;
    const dy = 0.847;
    const swx = 0.020;
    put(t, G.box, 0x26285e, { pos: [swx, 0.020, -0.146], scale: [0.040, 0.520, 0.020], rot: [0, 0, tilt] });
    put(t, G.box, 0xc9ced6, { pos: [swx - dx * 0.230, 0.020 - dy * 0.230, -0.146], scale: [0.046, 0.036, 0.024], rot: [0, 0, tilt] });
    const gx = swx + dx * 0.268;
    const gy = 0.020 + dy * 0.268;
    put(t, G.box, 0xb9c0c8, { pos: [gx, gy, -0.140], scale: [0.134, 0.024, 0.032], rot: [0, 0, tilt] });
    put(t, G.cyl, 0x3b3f9a, { pos: [gx + dx * 0.062, gy + dy * 0.062, -0.140], scale: [0.022, 0.128, 0.022], rot: [0, 0, tilt] });
    put(t, G.sphere, 0xd9b44a, { pos: [gx + dx * 0.135, gy + dy * 0.135, -0.140], scale: [0.028, 0.028, 0.028] });
    put(t, G.box, 0x8a5a2b, { pos: [gx + dx * 0.042, gy + dy * 0.042, -0.140], scale: [0.028, 0.028, 0.028], rot: [0, 0, tilt] });
  },
  pauldron(out) {
    const a = stageOf(out, 'armUR');
    // A shoulder plate, not a dome: it follows the deltoid's slope down the arm
    // instead of rising off the shoulder, which read as a beret perched on it.
    put(a, loft([
      { y: 0.104, rx: 0.084, front: 0.090, back: 0.086, cx: 0.020 },
      { y: 0.132, rx: 0.090, front: 0.096, back: 0.092, cx: 0.026 },
      { y: 0.158, rx: 0.074, front: 0.080, back: 0.076, cx: 0.038 },
      { y: 0.184, rx: 0.030, front: 0.032, back: 0.031, cx: 0.052 },
    ], 26), 0x6a4526);
    // raised rim along the bottom edge, and two rivets holding it to the sleeve
    put(a, loft([
      { y: 0.098, rx: 0.088, front: 0.094, back: 0.090, cx: 0.018 },
      { y: 0.116, rx: 0.092, front: 0.098, back: 0.094, cx: 0.022 },
    ], 26, { capTop: false, capBottom: false }), 0x4a2f1c);
    put(a, G.sphere, 0xc9a24a, { pos: [0.086, 0.132, 0.02], scale: [0.008, 0.008, 0.008] });
    put(a, G.sphere, 0xc9a24a, { pos: [0.078, 0.132, -0.05], scale: [0.008, 0.008, 0.008] });
    const t = stageOf(out, 'torso');
    put(t, chestRibbon({}, { from: [0.10, 0.15], to: [0.11, -0.15], width: 0.035, offset: 0.021, bow: 0.03 }), 0x5a3a22);
    // a short cape hanging off the shoulders
    put(t, loft([
      { y: 0.150, rx: 0.170, front: 0.030, back: 0.128, cz: -0.020 },
      { y: 0.020, rx: 0.196, front: 0.020, back: 0.150, cz: -0.026 },
      { y: -0.150, rx: 0.200, front: 0.014, back: 0.156, cz: -0.030 },
      { y: -0.230, rx: 0.170, front: 0.010, back: 0.130, cz: -0.026 },
    ], 28, { capTop: false, capBottom: false }), 0x24512e);
  },

  /* -- Viper Vale: cropped top, shorts, straps ----------------------------- */
  tealTop(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    put(t, torsoShell(shape, { y0: -0.02, y1: 0.172, grow: 0.012 }), 0x2aa6a1);
    put(t, torsoBand(shape, -0.018, 0.03, 0.016), 0x1a7b77);
    put(t, torsoBand(shape, 0.162, 0.028, 0.018), 0x1a7b77);
    put(t, frontPanel(shape, { y0: -0.01, y1: 0.152, halfW: 0.011, offset: 0.016 }), 0x1a7b77);
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: 0.09, y1: 0.205, grow: 0.012 }), 0x2aa6a1);
      put(a, armShell(side, { y0: 0.082, y1: 0.108, grow: 0.017 }), 0x1a7b77);
    }
  },
  shorts(out) {
    const p = stageOf(out, 'pelvis');
    // The seat below the shell is body, not cloth. On a bare-legged flyer that
    // showed as a skin patch at the crotch, so the shorts carry their own short
    // legs down over the hip roots, and a gusset fills the centre between them.
    put(p, shortsHip({ y1: 0.13 }), 0x8a6a45);
    put(p, G.cyl, 0x8a6a45, { pos: [0, -0.104, 0.000], scale: [0.098, 0.058, 0.078] });
    for (const sx of [-1, 1]) {
      put(p, loft([
        { y: -0.205, rx: 0.070, front: 0.084, back: 0.078, cz: -0.002 },
        { y: -0.165, rx: 0.076, front: 0.088, back: 0.082, cz: -0.002 },
        { y: -0.120, rx: 0.082, front: 0.094, back: 0.088, cz: -0.002 },
      ], 22, { capTop: false, capBottom: false }), 0x8a6a45, { pos: [sx * 0.078, 0, 0] });
    }
    put(p, pelvisBand(0.116, 0.04, 0.021), 0x3a2a1c);
    put(p, G.box, 0xd9b44a, { pos: [0, 0.116, 0.118], scale: [0.036, 0.03, 0.014] });
    for (const side of [1, -1]) {
      const thigh = stageOf(out, side > 0 ? 'thighL' : 'thighR');
      put(thigh, legShell(side, { y0: -0.085, y1: 0.255, grow: 0.015, throat: 0.018 }), 0x8a6a45);
      put(thigh, loft(cut(thighProfile(side), -0.10, -0.075, 0.019), 22, { capTop: false, capBottom: false }), 0x5c442a);
    }
  },
  thighStrap(out) {
    // Two drop-leg holsters, one on each thigh, over khaki shorts.
    for (const side of [1, -1]) {
      const t = stageOf(out, side > 0 ? 'thighL' : 'thighR');
      const prof = thighProfile(side);
      put(t, loft(cut(prof, -0.105, -0.070, 0.020), 20, { capTop: false, capBottom: false }), 0x3a2a1c);
      put(t, loft(cut(prof, -0.155, -0.132, 0.020), 20, { capTop: false, capBottom: false }), 0x3a2a1c);
      put(t, G.box, 0x4a3524, { pos: [side * 0.068, -0.095, 0.034], scale: [0.034, 0.082, 0.038], rot: [0, side * 0.35, 0] });
      // pistol grip and slide showing above the holster
      put(t, G.box, 0x1b1d21, { pos: [side * 0.075, -0.040, 0.040], scale: [0.020, 0.052, 0.024], rot: [0.2, side * 0.35, side * 0.16] });
      put(t, G.box, 0xb9c0c8, { pos: [side * 0.077, -0.034, 0.053], scale: [0.016, 0.010, 0.014], rot: [0.2, side * 0.35, side * 0.16] });
    }
  },
  chestStrap(out, ctx) {
    const t = stageOf(out, 'torso');
    put(t, chestRibbon(ctx.shape, { from: [-0.125, 0.165], to: [0.132, -0.142], width: 0.032, offset: 0.016, bow: 0.012 }), 0x2a2f36);
    put(t, G.box, 0x3a4148, { pos: [0.088, -0.055, 0.126], scale: [0.036, 0.045, 0.024], rot: [0, 0.35, 0] });
  },

  /* -- Jungle Jinx: wrap top, layered leaf skirt --------------------------- */
  jungleTop(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    put(t, torsoShell(shape, { y0: -0.03, y1: 0.168, grow: 0.013 }), 0x3a7a44);
    // a wrapped sash across the chest, one shoulder bare
    put(t, chestRibbon(shape, { from: [-0.14, 0.10], to: [0.12, -0.02], width: 0.09, offset: 0.018, bow: 0.018 }), 0x2f6337);
    put(t, torsoBand(shape, -0.026, 0.03, 0.018), 0x2f6337);
    put(t, G.sphere, 0xd9b44a, { pos: [0.075, 0.098, 0.128], scale: [0.022, 0.022, 0.012] });
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: 0.035, y1: 0.072, grow: 0.016 }), 0x3a7a44);
    }
  },
  leafSkirt(out) {
    const p = stageOf(out, 'pelvis');
    // A solid underskirt behind the leaves, kept tight to the hip so the leaf
    // ring still hangs over it: without it the gaps between the leaves showed
    // bare hip and the dark between the thighs, so the skirt read as holes.
    put(p, pelvisShell(0.003, { y0: -0.100, y1: 0.115, seg: 22 }), 0x2f6337);
    put(p, G.cyl, 0x2f6337, { pos: [0, -0.092, -0.008], scale: [0.090, 0.052, 0.058] });
    put(p, pelvisBand(0.098, 0.06, 0.021), 0x2f6337);
    // three overlapping rows of leaves: a skirt, not a ring of spikes
    const rows = [
      { y: 0.112, n: 8, len: 0.200, w: 0.074, tilt: 0.34, r: 0.006 },
      { y: 0.086, n: 6, len: 0.215, w: 0.078, tilt: 0.26, r: 0.0 },
      { y: 0.062, n: 6, len: 0.180, w: 0.068, tilt: 0.18, r: -0.004 },
    ];
    rows.forEach((row, ri) => {
      for (let i = 0; i < row.n; i += 1) {
        const a = (i / row.n) * Math.PI * 2 + (ri % 2 ? Math.PI / row.n : 0);
        // clear of the underskirt, so the leaves stay the outside silhouette
        const rx = 0.158 + row.r;
        const rz = 0.114 + row.r;
        put(p, blade(row.len, row.w, 0.030 + ri * 0.008), i % 2 ? 0x4a8a3a : 0x3a7a44, {
          pos: [Math.sin(a) * rx, row.y, Math.cos(a) * rz],
          rot: [row.tilt, a, 0],
        });
      }
    });
  },
  ornamentBelt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, pelvisBand(0.112, 0.036, 0.024), 0xd9b44a);
    for (let i = 0; i < 7; i += 1) {
      const a = -0.7 + i * 0.235;
      put(p, G.bead, i % 2 ? 0xd9b44a : 0xff7ab8, {
        pos: [Math.sin(a) * 0.148, 0.078, Math.cos(a) * 0.112], scale: [0.014, 0.018, 0.010],
      });
    }
    put(p, G.box, 0x8a1c2b, { pos: [0.140, 0.045, 0.03], scale: [0.032, 0.09, 0.018], rot: [0, 0.3, -0.16] });
  },
  armBands(out) {
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: 0.045, y1: 0.07, grow: 0.017 }), 0xd9b44a);
    }
  },

  /* -- Jack Crash (Leon look): sheepskin bomber jacket, dark shirt -------- */
  leatherJacket(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    const LEATHER = 0x7a4e2c;
    const LEATHER_DARK = 0x5c3a20;
    const RIB = 0x3e2518;
    const CREAM = 0xd2b88c;
    const CREAM_SHADE = 0xb99f72;
    const SHIRT = 0x232730;
    const SHIRT_LIGHT = 0x2c313b;
    // Fitted tan leather bomber jacket, open over a dark high-neck shirt.
    put(t, torsoShell(shape, { y0: -0.205, y1: 0.176, grow: 0.019, seg: 34 }), LEATHER);
    // Charcoal tactical shirt in the open front, with a high crew neck.
    put(t, frontPanel(shape, { y0: -0.190, y1: 0.168, halfW: 0.070, offset: 0.0255, rows: 8, cols: 4 }), SHIRT);
    put(t, torsoBand(shape, 0.168, 0.034, 0.027), SHIRT);
    put(t, torsoBand(shape, 0.184, 0.014, 0.030), SHIRT_LIGHT);
    // Ribbed knit hem and the brown leather front edges below the lapels.
    put(t, torsoBand(shape, -0.194, 0.044, 0.028), RIB);
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: -0.150, y1: 0.100, halfW: 0.010, cx: sx * 0.072, offset: 0.0295, rows: 5, cols: 2 }), LEATHER_DARK);
    }
    // Big turned-out cream shearling collar wrapping the sides and back.
    put(t, loft([
      { y: 0.146, rx: 0.158, front: 0.082, back: 0.130, cz: -0.030 },
      { y: 0.170, rx: 0.148, front: 0.074, back: 0.122, cz: -0.030 },
      { y: 0.194, rx: 0.130, front: 0.064, back: 0.108, cz: -0.028 },
      { y: 0.212, rx: 0.110, front: 0.054, back: 0.094, cz: -0.026 },
    ], 30, { capTop: false, capBottom: false }), CREAM);
    put(t, loft([
      { y: 0.149, rx: 0.162, front: 0.086, back: 0.134, cz: -0.030 },
      { y: 0.157, rx: 0.160, front: 0.084, back: 0.132, cz: -0.030 },
    ], 30, { capTop: false, capBottom: false }), CREAM_SHADE);
    // Wide cream shearling lapels, narrow at the chest and flaring up to the collar.
    for (const sx of [-1, 1]) {
      const lipW = (y) => 0.011 + Math.max(0, y - 0.078) * 0.33;
      put(t, frontPanel(shape, { y0: 0.078, y1: 0.180, halfW: lipW, cx: sx * 0.075, offset: 0.0325, rows: 7, cols: 4 }), CREAM);
      put(t, frontPanel(shape, { y0: 0.092, y1: 0.174, halfW: (y) => 0.004 + Math.max(0, y - 0.092) * 0.045, cx: sx * 0.075, offset: 0.035, rows: 6, cols: 1 }), CREAM_SHADE);
    }
    // Leather sleeves and long forearms, with cream fleece turn-backs and ribbed cuffs.
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: -0.148, y1: 0.208, grow: 0.018 }), LEATHER);
      const low = stageOf(out, side > 0 ? 'armLL' : 'armLR');
      put(low, forearmShell({ y0: -0.096, y1: 0.142, grow: 0.018 }), LEATHER);
      put(low, forearmShell({ y0: -0.112, y1: -0.090, grow: 0.024 }), CREAM);
      put(low, forearmShell({ y0: -0.134, y1: -0.108, grow: 0.030 }), RIB);
    }
  },
  /* -- Jack Crash (Leon look): cargo pockets, belt, drop-leg holster ------ */
  combatGear(out, ctx) {
    const p = stageOf(out, 'pelvis');
    const PANTS = 0x223247;
    const PANTS_DARK = 0x1b2939;
    const STRAP = 0x3a2518;
    // Webbed belt with a steel buckle and two magazine pouches.
    put(p, pelvisBand(0.090, 0.040, 0.022), 0x1c1f24);
    put(p, G.box, 0x8c97a3, { pos: [0, 0.090, 0.113], scale: [0.050, 0.038, 0.014] });
    for (const sx of [-1, 1]) {
      put(p, G.box, 0x24282e, { pos: [sx * 0.104, 0.074, 0.055], scale: [0.042, 0.062, 0.040], rot: [0, sx * 0.5, 0] });
    }
    // Bellows cargo pockets on both outer thighs.
    for (const side of [1, -1]) {
      const th = stageOf(out, side > 0 ? 'thighL' : 'thighR');
      put(th, G.box, PANTS, { pos: [side * 0.072, 0.012, 0.016], scale: [0.030, 0.102, 0.062], rot: [0, side * 0.35, 0] });
      put(th, G.box, PANTS_DARK, { pos: [side * 0.074, 0.060, 0.016], scale: [0.034, 0.022, 0.068], rot: [0, side * 0.35, 0] });
    }
    // Drop-leg holster with a silver pistol on the right thigh.
    const side = -1;
    const th = stageOf(out, 'thighR');
    put(th, loft(cut(thighProfile(side), -0.112, -0.080, 0.021), 20, { capTop: false, capBottom: false }), STRAP);
    put(th, loft(cut(thighProfile(side), -0.158, -0.128, 0.021), 20, { capTop: false, capBottom: false }), STRAP);
    put(th, G.box, 0x4a3020, { pos: [side * 0.072, -0.086, 0.030], scale: [0.034, 0.096, 0.042], rot: [0, side * 0.35, 0] });
    put(th, G.box, 0x1b1d21, { pos: [side * 0.080, -0.026, 0.040], scale: [0.024, 0.064, 0.028], rot: [0.18, side * 0.35, side * 0.16] });
    put(th, G.box, 0xb9c0c8, { pos: [side * 0.082, -0.018, 0.056], scale: [0.017, 0.012, 0.014], rot: [0.18, side * 0.35, side * 0.16] });
    put(th, G.box, 0xb9c0c8, { pos: [side * 0.098, -0.092, 0.040], scale: [0.016, 0.020, 0.012], rot: [0, side * 0.35, 0] });
    // Black fingerless gloves: wrist cuffs tucked under the ribbed jacket cuffs,
    // with a knuckle strap over the back of each hand.
    for (const [name, sx] of [['armLL', 1], ['armLR', -1]]) {
      const low = stageOf(out, name);
      put(low, forearmShell({ y0: -0.156, y1: -0.128, grow: 0.019 }), 0x15181d);
      put(low, forearmShell({ y0: -0.146, y1: -0.137, grow: 0.022 }), 0x242830);
      put(low, G.box, 0x15181d, { pos: [sx * 0.004, -0.184, 0.040], scale: [0.064, 0.030, 0.016] });
      put(low, G.box, 0x242830, { pos: [sx * 0.004, -0.184, 0.049], scale: [0.026, 0.020, 0.008] });
    }
  },
  combatBoots(out) {
    for (const name of ['shinL', 'shinR']) {
      boot(out, name, 0x15181d, { shaftTop: 0.165, cuff: 0x20242b, sole: 0x0e1014, toe: 0x15181d });
      const s = stageOf(out, name);
      // buckled straps around the boot shaft
      put(s, loft(cut(SHIN_PROFILE, 0.056, 0.074, 0.017), 22, { capTop: false, capBottom: false }), 0x2b3038);
      put(s, loft(cut(SHIN_PROFILE, 0.096, 0.112, 0.017), 22, { capTop: false, capBottom: false }), 0x2b3038);
      put(s, G.box, 0x8c97a3, { pos: [0.045, 0.065, 0.050], scale: [0.020, 0.018, 0.012], rot: [0, 0.5, 0] });
      put(s, G.box, 0x8c97a3, { pos: [0.045, 0.104, 0.050], scale: [0.020, 0.018, 0.012], rot: [0, 0.5, 0] });
    }
  },

  /* -- Riot Rex: patched vest, spikes ------------------------------------- */
  punkVest(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    put(t, torsoShell(shape, { y0: -0.19, y1: 0.172, grow: 0.017 }), 0x14181d);
    put(t, frontPanel(shape, { y0: -0.17, y1: 0.15, halfW: 0.05, offset: 0.020 }), 0x2a2f36);
    put(t, torsoBand(shape, -0.184, 0.03, 0.021), 0x0d1013);
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: -0.05, y1: 0.15, halfW: 0.03, cx: sx * 0.085, offset: 0.021 }), 0x0d1013);
    }
    const patches = [[-0.10, 0.10, 0xd8394a], [0.09, -0.02, 0xffd166], [-0.08, -0.10, 0x2fb7a8], [0.11, 0.13, 0x9c8a5a]];
    for (const [x, y, c] of patches) {
      put(t, frontPanel(shape, { y0: y - 0.028, y1: y + 0.028, halfW: 0.032, cx: x, offset: 0.024, rows: 3, cols: 3 }), c);
    }
    // the studs along the shoulder line
    for (let i = 0; i < 4; i += 1) {
      put(t, G.cone, 0xc9ced6, { pos: [-0.09 + i * 0.06, 0.155, 0.108], scale: [0.012, 0.03, 0.012] });
    }
    for (const [name, list] of [['thighL', 1], ['thighR', -1]]) {
      const thigh = stageOf(out, name);
      put(thigh, G.box, 0x0d1013, { pos: [0, -0.02, 0.058], scale: [0.035, 0.13, 0.02], rot: [0, 0, list * 0.12] });
    }
  },

  /* -- Crash Nurse: fitted dress, cap sleeves, apron ---------------------- */
  retroNurse(out, ctx) {
    const t = stageOf(out, 'torso');
    const p = stageOf(out, 'pelvis');
    const { shape } = ctx;
    const WHITE = 0xf7f9fc;
    const SHADE = 0xe2e9f0;
    const RED = 0xd0394a;
    put(t, torsoShell(shape, { y0: -0.20, y1: 0.172, grow: 0.012 }), WHITE);
    // Red piping round the neck, with a white peter-pan collar folded over it.
    put(t, torsoBand(shape, 0.160, 0.028, 0.016), RED);
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: 0.140, y1: 0.176, halfW: 0.044, cx: sx * 0.045, offset: 0.023, rows: 4, cols: 5 }), WHITE);
    }
    // button placket down the bodice
    put(t, frontPanel(shape, { y0: -0.19, y1: 0.148, halfW: 0.011, offset: 0.014 }), SHADE);
    for (let i = 0; i < 4; i += 1) {
      put(t, G.sphere, RED, { pos: [0.012, 0.112 - i * 0.070, 0.135], scale: [0.010, 0.010, 0.007] });
    }
    // chest pocket with a pen, and the staff ID badge pinned beside it
    put(t, frontPanel(shape, { y0: 0.018, y1: 0.078, halfW: 0.030, cx: 0.082, offset: 0.014 }), SHADE);
    put(t, G.box, 0x2f6fb0, { pos: [0.092, 0.086, 0.139], scale: [0.008, 0.024, 0.008] });
    put(t, G.box, 0xdfe6ee, { pos: [-0.076, 0.064, 0.139], scale: [0.044, 0.026, 0.006] });
    put(t, G.box, 0xf7f9fb, { pos: [-0.076, 0.030, 0.142], scale: [0.060, 0.078, 0.008] });
    put(t, G.box, 0x2f6fb0, { pos: [-0.076, 0.058, 0.147], scale: [0.060, 0.013, 0.004] });
    put(t, G.box, 0xc8d2dc, { pos: [-0.088, 0.028, 0.147], scale: [0.022, 0.028, 0.004] });
    put(t, G.box, 0xd0394a, { pos: [-0.060, 0.014, 0.147], scale: [0.018, 0.006, 0.004] });
    put(t, G.box, 0xd0394a, { pos: [-0.060, 0.014, 0.147], scale: [0.006, 0.018, 0.004] });
    // a red belt at the waist with a small buckle
    put(p, pelvisBand(0.106, 0.040, 0.018), RED);
    put(p, G.box, 0xdfe6ee, { pos: [0, 0.106, 0.126], scale: [0.030, 0.026, 0.010] });
    // A-line skirt that hangs clear of the hands. The trim goes at the very hem
    // and the flare gives it a skirt silhouette; a straight tube with a bright
    // band at the knee reads as a garter around both legs.
    put(p, skirt(PELVIS_PROFILE, { yTop: 0.100, yBottom: -0.240, grow: 0.013, flare: 0.028 }), WHITE);
    put(p, skirtHem(PELVIS_PROFILE, { yTop: 0.100, yBottom: -0.240, grow: 0.013, flare: 0.028 }), SHADE);
    // red stripe just above the hem
    put(p, hemRing(() => PELVIS_PROFILE, -0.214, 0.010, 0.0405), RED);
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      // a short sleeve that ends just above the elbow, with a turned-back cuff
      put(a, armShell(side, { y0: 0.016, y1: 0.205, grow: 0.013 }), WHITE);
      put(a, armShell(side, { y0: 0.012, y1: 0.034, grow: 0.018 }), SHADE);
      put(a, armShell(side, { y0: 0.010, y1: 0.016, grow: 0.020 }), RED);
    }
    // her shoes are part of the uniform, so they dress with it
    WARDROBE.dutyShoes(out);
  },
  /* -- Crash Nurse: white duty shoes, not trainers ------------------------ */
  dutyShoes(out) {
    for (const name of ['shinL', 'shinR']) {
      const s = stageOf(out, name);
      // A white duty shoe: closed vamp over the laces, an instep strap, a low
      // block heel. Drawn over the sneaker so none of it shows through.
      const upper = (grow, tone) => loftZ(SHOE_LAST.map((sec) => {
        const toe = Math.max(0, sec.z - 0.075);
        return {
          ...sec,
          halfW: sec.halfW + grow + Math.max(0, 0.012 - Math.abs(sec.z - 0.062) * 0.10)
            + Math.max(0, sec.z - 0.085) * 0.20,
          bottom: sec.bottom - 0.002,
          top: sec.bottom + 0.090 - toe * 0.28,
        };
      }), 20);
      put(s, upper(0.002, 0), 0xf3f6f9);
      put(s, loftZ(SHOE_LAST.map((sec) => ({
        ...sec, halfW: sec.halfW + 0.004, bottom: sec.bottom - 0.010, top: sec.bottom + 0.026,
      })), 20), 0xdbe2e9);
      put(s, G.box, 0xe4e9ef, { pos: [0, -0.152, 0.020], scale: [0.078, 0.030, 0.100] });
      put(s, G.box, 0xf3f6f9, { pos: [0, -0.101, 0.058], scale: [0.094, 0.012, 0.024], rot: [0.22, 0, 0] });
      put(s, G.box, 0xc3ccd6, { pos: [0.036, -0.101, 0.058], scale: [0.016, 0.016, 0.024], rot: [0.22, 0, 0] });
      put(s, G.box, 0xcfd7df, { pos: [0, -0.106, 0.116], scale: [0.082, 0.005, 0.008], rot: [0.30, 0, 0] });
      // a Mary Jane strap over the instep: covers the shoe's own lace bars and
      // is exactly what a white duty shoe looks like
      put(s, G.box, 0xf3f6f9, { pos: [0, -0.082, 0.062], scale: [0.104, 0.020, 0.034], rot: [0.10, 0, 0] });
      put(s, G.box, 0xc3ccd6, { pos: [0.032, -0.076, 0.062], scale: [0.022, 0.014, 0.030], rot: [0.10, 0, 0] });
    }
  },
  /* -- Stethoscope: tubing round the neck, a Y on the chest ------------- */
  stethoscope(out, ctx) {
    const t = stageOf(out, 'torso');
    const p = torsoAt(ctx.shape);
    const front = (y, x) => {
      const s = at(p, y);
      const curve = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.04, s.rx)) ** 2));
      return (s.cz ?? 0) + (s.front ?? s.rx) * curve;
    };
    const DARK = 0x22262c;
    for (const sx of [-1, 1]) {
      const pts = [
        [sx * 0.030, 0.186, -0.030],
        [sx * 0.055, 0.178, 0.020],
        [sx * 0.058, 0.150, 0.090],
        [sx * 0.050, 0.110, 0.120],
        [sx * 0.034, 0.070, 0.138],
        [sx * 0.014, 0.040, 0.148],
      ].map(([x, y, z]) => [x, y, Math.max(z, front(y, x) + 0.008)]);
      put(t, cord(pts, 0.0072), DARK);
      // ear tube and olive
      put(t, G.cyl, 0xc9ced6, { pos: [sx * 0.028, 0.190, -0.032], scale: [0.009, 0.020, 0.009], rot: [0.35, 0, 0] });
      put(t, G.sphere, DARK, { pos: [sx * 0.052, 0.180, 0.014], scale: [0.010, 0.010, 0.010] });
    }
    // the stem, then the chest piece resting on the sternum
    put(t, cord([[0.0, 0.040, 0.150], [0.014, 0.010, 0.152], [0.030, -0.020, 0.152], [0.040, -0.042, 0.150]], 0.0072), DARK);
    put(t, G.cyl, 0xc9ced6, { pos: [0.042, -0.058, 0.150], scale: [0.030, 0.014, 0.030], rot: [1.44, 0, 0.2] });
    put(t, G.cyl, 0x9aa6b2, { pos: [0.042, -0.058, 0.162], scale: [0.020, 0.006, 0.020], rot: [1.44, 0, 0.2] });
  },

  clipboard(out) {
    const a = stageOf(out, 'armLL');
    const tilt = [0.30, 0.14, 0.05];
    put(a, G.box, 0x8a5a2b, { pos: [0.02, -0.220, 0.115], scale: [0.145, 0.215, 0.012], rot: tilt });
    put(a, G.box, 0xf7f8fa, { pos: [0.02, -0.226, 0.123], scale: [0.122, 0.186, 0.006], rot: tilt });
    put(a, G.box, 0x8c97a3, { pos: [0.02, -0.128, 0.120], scale: [0.072, 0.02, 0.010], rot: tilt });
    for (let i = 0; i < 4; i += 1) {
      put(a, G.box, 0xb9c3cc, { pos: [0.012, -0.285 + i * 0.04, 0.128], scale: [0.082, 0.003, 0.003], rot: tilt });
    }
    put(a, G.cyl, 0x2f8f8a, { pos: [0.062, -0.165, 0.132], scale: [0.007, 0.10, 0.007], rot: [0.3, 0.14, 0.5] });
  },

  /* -- Midnight Mercy: gothic coat with tails ----------------------------- */
  gothicCoat(out, ctx) {
    const t = stageOf(out, 'torso');
    const p = stageOf(out, 'pelvis');
    const { shape } = ctx;
    put(t, torsoShell(shape, { y0: -0.205, y1: 0.176, grow: 0.018 }), 0x15121c);
    put(t, torsoBand(shape, 0.168, 0.03, 0.024), 0x2a2340);
    put(t, frontPanel(shape, { y0: -0.19, y1: 0.15, halfW: 0.042, offset: 0.021 }), 0x2a2340);
    put(t, frontPanel(shape, { y0: -0.19, y1: 0.15, halfW: 0.008, offset: 0.023 }), 0x0f0d14);
    for (let i = 0; i < 3; i += 1) {
      put(t, G.sphere, 0xc9ced6, { pos: [0.02, 0.08 - i * 0.075, 0.150], scale: [0.011, 0.011, 0.008] });
    }
    // high collar behind the neck
    put(t, loft([
      { y: 0.155, rx: 0.105, front: 0.088, back: 0.098, cz: -0.004 },
      { y: 0.205, rx: 0.095, front: 0.070, back: 0.092, cz: -0.012 },
      { y: 0.235, rx: 0.078, front: 0.050, back: 0.080, cz: -0.018 },
    ], 24, { capTop: false, capBottom: false }), 0x15121c);
    // the coat skirt, split into two tails at the back
    // the coat skirt, split into two tails at the back. A wide flare here puts
    // the hem straight through both hands, which read as a bar at the hips.
    put(p, skirt(PELVIS_PROFILE, { yTop: 0.118, yBottom: -0.215, grow: 0.020, flare: 0.018 }), 0x15121c);
    put(p, skirtHem(PELVIS_PROFILE, { yTop: 0.118, yBottom: -0.215, grow: 0.020, flare: 0.018 }), 0x0f0d14);
    // black leather corset belt with a silver buckle
    put(p, pelvisBand(0.104, 0.042, 0.027), 0x0a090e);
    put(p, G.box, 0xc9ced6, { pos: [0, 0.104, 0.132], scale: [0.038, 0.036, 0.012] });
    put(p, G.box, 0x0a090e, { pos: [0, 0.104, 0.140], scale: [0.022, 0.020, 0.008] });
    for (const sx of [-1, 1]) {
      put(p, loft([
        { y: 0.02, rx: 0.055, front: 0.012, back: 0.070, cx: sx * 0.070, cz: -0.040 },
        { y: -0.14, rx: 0.052, front: 0.010, back: 0.062, cx: sx * 0.080, cz: -0.052 },
        { y: -0.30, rx: 0.036, front: 0.008, back: 0.044, cx: sx * 0.086, cz: -0.056 },
      ], 18, { capTop: false, capBottom: false }), 0x12101a);
    }
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: -0.145, y1: 0.206, grow: 0.016 }), 0x15121c);
      // No shoulder cap: the sleeve already has the shoulder volume, and an open
      // cone on top of it showed its rim as a wire hoop behind the shoulder.
    }
  },

  /* -- Captain Catastrophe: tricorn, coat, belt --------------------------- */
  pirateHat(out) {
    const h = stageOf(out, 'head');
    // brim with three upturned points: the shape that makes a tricorn a tricorn
    put(h, loft([
      { y: 0.076, rx: 0.150, front: 0.150, back: 0.150 },
      { y: 0.082, rx: 0.205, front: 0.205, back: 0.205 },
      {
        y: 0.096,
        rx: 0.222,
        front: 0.222,
        back: 0.222,
        yWave: (a) => 0.055 * Math.pow(0.5 + 0.5 * Math.cos(a * 3 + 1.05), 2.0),
      },
    ], 42, { capTop: false, capBottom: false }), 0x1a2430);
    // crown
    put(h, loft([
      { y: 0.082, rx: 0.142, front: 0.140, back: 0.142 },
      { y: 0.110, rx: 0.138, front: 0.136, back: 0.140 },
      { y: 0.140, rx: 0.124, front: 0.122, back: 0.128 },
      { y: 0.158, rx: 0.100, front: 0.098, back: 0.104 },
      { y: 0.166, rx: 0.062, front: 0.062, back: 0.066 },
    ], 30), 0x1a2430);
    // gold trim round the brim edge and a cockade
    put(h, loft([
      { y: 0.100, rx: 0.208, front: 0.208, back: 0.208 },
      { y: 0.108, rx: 0.232, front: 0.232, back: 0.232 },
    ].map((s) => ({ ...s, yWave: (a) => 0.032 * Math.pow(0.5 + 0.5 * Math.cos(a * 3 + 1.05), 2.2) })), 42, { capTop: false, capBottom: false }), 0xd9b44a);
    put(h, G.sphere, 0xd9b44a, { pos: [0, 0.104, 0.222], scale: [0.026, 0.026, 0.012] });
    put(h, G.cone, 0xd8394a, { pos: [0.145, 0.108, -0.14], scale: [0.022, 0.11, 0.022], rot: [0.5, 0, -0.7] });
  },
  pirateCoat(out, ctx) {
    const t = stageOf(out, 'torso');
    const p = stageOf(out, 'pelvis');
    const { shape } = ctx;
    const COAT = 0x1d3a5c;
    put(t, torsoShell(shape, { y0: -0.205, y1: 0.176, grow: 0.020 }), COAT);
    put(t, torsoBand(shape, -0.198, 0.034, 0.025), 0x152c46);
    // A centre placket with two rows of buttons. A cream waistcoat sat under the
    // beard and read as a serviette, so the coat stays closed. The buttons are
    // flat studs: fourteen spheres cost more triangles than the whole coat.
    put(t, frontPanel(shape, { y0: -0.18, y1: 0.132, halfW: 0.032, offset: 0.021 }), 0x12283f);
    // one column of studs down the placket; four columns of dots read as a rash
    for (let i = 0; i < 5; i += 1) {
      put(t, G.cyl, 0xd9b44a, { pos: [0, 0.112 - i * 0.062, 0.156], scale: [0.012, 0.006, 0.012], rot: [1.5708, 0, 0] });
    }
    for (const sx of [-1, 1]) {
      // wide lapels lying on the chest, a tone lighter with a gold edge
      put(t, frontPanel(shape, { y0: 0.0, y1: 0.170, halfW: 0.032, cx: sx * 0.078, offset: 0.026 }), 0x2e5987);
      put(t, frontPanel(shape, { y0: 0.0, y1: 0.170, halfW: 0.006, cx: sx * 0.048, offset: 0.0285, rows: 6, cols: 2 }), 0xd9b44a);
      // gold braid down the opening of the coat
      put(t, frontPanel(shape, { y0: -0.180, y1: 0.150, halfW: 0.008, cx: sx * 0.036, offset: 0.0255, rows: 8, cols: 2 }), 0xd9b44a);
      // epaulette, lying on the slope of the shoulder
      put(t, G.box, 0xd9b44a, { pos: [sx * 0.148, 0.156, 0.0], scale: [0.072, 0.016, 0.105], rot: [0, 0, sx * -0.34] });
      put(t, G.sphere, 0xd9b44a, { pos: [sx * 0.186, 0.166, 0.0], scale: [0.018, 0.014, 0.018] });
    }
    // long coat tails and a turned-back collar. A short hem with a big flare
    // bellied out at wrist height and read as a hoop through both hands.
    put(p, skirt(PELVIS_PROFILE, { yTop: 0.120, yBottom: -0.300, grow: 0.021, flare: 0.045 }), COAT);
    put(p, skirtHem(PELVIS_PROFILE, { yTop: 0.120, yBottom: -0.300, grow: 0.021, flare: 0.045 }), 0xd9b44a);
    put(t, loft([
      { y: 0.150, rx: 0.112, front: 0.086, back: 0.108, cz: -0.010 },
      { y: 0.196, rx: 0.100, front: 0.070, back: 0.100, cz: -0.018 },
      { y: 0.224, rx: 0.082, front: 0.050, back: 0.090, cz: -0.026 },
    ], 24, { capTop: false, capBottom: false }), 0x152c46);
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: -0.145, y1: 0.206, grow: 0.017 }), COAT);
      put(a, armShell(side, { y0: -0.150, y1: -0.110, grow: 0.023 }), 0xd9b44a);
    }
  },
  pirateBelt(out) {
    const p = stageOf(out, 'pelvis');
    const RED = 0x8a1c2b;
    // Wide crimson sash over the coat, a thin gold stripe through it.
    put(p, pelvisBand(0.094, 0.082, 0.045), RED);
    put(p, pelvisBand(0.096, 0.012, 0.047), 0xd9b44a);
    put(p, G.box, 0xd9b44a, { pos: [0, 0.094, 0.140], scale: [0.068, 0.058, 0.016] });
    put(p, G.box, 0x3a2a1c, { pos: [0, 0.094, 0.150], scale: [0.040, 0.032, 0.010] });
    // pouch and hanging sash tail, sitting on the outside of the sash
    put(p, G.box, 0x3a2a1c, { pos: [-0.150, 0.03, 0.070], scale: [0.05, 0.085, 0.036], rot: [0, 0.5, 0.1] });
    put(p, G.box, RED, { pos: [0.145, 0.01, 0.075], scale: [0.052, 0.17, 0.026], rot: [0, 0.4, -0.12] });
    // Two flintlock pistols tucked into the sash.
    for (const sx of [-1, 1]) {
      put(p, G.cyl, 0x3a2416, { pos: [sx * 0.095, 0.070, 0.120], scale: [0.013, 0.15, 0.013], rot: [0.25, sx * 0.35, sx * 0.42] });
      put(p, G.box, 0x8c97a3, { pos: [sx * 0.080, 0.136, 0.128], scale: [0.017, 0.050, 0.017], rot: [0.25, sx * 0.35, sx * 0.42] });
      put(p, G.sphere, 0xc9a24a, { pos: [sx * 0.112, 0.032, 0.130], scale: [0.011, 0.013, 0.011] });
    }
  },

  /* -- The 9-to-5er: suit jacket, tie, shoes ------------------------------ */
  officeSuit(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    const NAVY = 0x2a3446;
    const DARK = 0x1e2632;
    const SHIRT = 0xf1f6fa;
    put(t, torsoShell(shape, { y0: -0.205, y1: 0.176, grow: 0.017 }), NAVY);
    put(t, torsoBand(shape, -0.196, 0.032, 0.022), DARK);
    // The jacket hangs open from the collar to the button point. The shirt shows
    // as a narrow wedge that widens to the collar; the tie fills the middle.
    put(t, frontPanel(shape, {
      y0: -0.02,
      y1: 0.170,
      halfW: (y) => 0.012 + Math.max(0, y + 0.02) * 0.22,
      offset: 0.019,
    }), SHIRT);
    // shirt collar standing round the neck, open at the front for the tie
    put(t, torsoBand(shape, 0.166, 0.022, 0.021), SHIRT);
    for (const sx of [-1, 1]) {
      // A lapel is the jacket's own edge folded back: narrow at the button point,
      // widest at the shoulder, following the chest instead of spanning it. Wide
      // panels meeting in the middle were what read as a black bib.
      put(t, chestRibbon(shape, {
        from: [sx * 0.106, 0.164],
        to: [sx * 0.030, -0.020],
        width: 0.048,
        offset: 0.022,
        bow: 0.006,
      }), DARK);
      // the notch where the collar meets the lapel
      put(t, G.box, DARK, { pos: [sx * 0.100, 0.158, 0.086], scale: [0.028, 0.014, 0.040], rot: [0.2, sx * 0.5, sx * 0.5] });
    }
    // two jacket buttons, and a folded pocket square on the left breast
    for (let i = 0; i < 2; i += 1) {
      put(t, G.sphere, 0x10151d, { pos: [0.032, -0.030 - i * 0.078, 0.152], scale: [0.009, 0.009, 0.006] });
    }
    put(t, G.box, SHIRT, { pos: [-0.084, 0.066, 0.142], scale: [0.028, 0.020, 0.006], rot: [0, 0, 0.22] });
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: -0.154, y1: 0.206, grow: 0.016 }), NAVY);
      const low = stageOf(out, side > 0 ? 'armLL' : 'armLR');
      // the sleeve breaks above the wrist, so a shirt cuff shows under it
      put(low, forearmShell({ y0: -0.112, y1: 0.16, grow: 0.015 }), NAVY);
      put(low, forearmShell({ y0: -0.138, y1: -0.116, grow: 0.009 }), SHIRT);
      put(low, G.box, 0x10151d, { pos: [0, -0.112, 0], scale: [0.030, 0.006, 0.030] });
    }
  },
  officeShoes(out) {
    for (const name of ['shinL', 'shinR']) {
      const s = stageOf(out, name);
      // A black oxford, not a sneaker in dark paint: the upper closes over the
      // laces and the shoe collar underneath, and the welt reaches up over the
      // white midsole. Left uncovered, those two bright bands were what made
      // every dress shoe read as a trainer.
      const upper = (zFrom) => SHOE_LAST.map((sec) => {
        const toe = Math.max(0, sec.z - zFrom);
        return {
          ...sec,
          // the vamp bulges over the instep, which is what swallows the laces
          // of the shoe underneath, and the toe clears its bumper
          halfW: sec.halfW + 0.006 + Math.max(0, 0.012 - Math.abs(sec.z - 0.062) * 0.10)
            + Math.max(0, sec.z - 0.085) * 0.20,
          bottom: sec.bottom - 0.002,
          top: sec.bottom + 0.090 - toe * 0.30,
        };
      });
      put(s, loftZ(upper(0.060), 20), 0x161c25);
      // welt + a leather heel block, so the shoe stands on a sole and a heel
      put(s, loftZ(SHOE_LAST.map((sec) => ({
        ...sec, halfW: sec.halfW + 0.008, bottom: sec.bottom - 0.012, top: sec.bottom + 0.030,
      })), 20), 0x2b333d);
      put(s, G.box, 0x0e131a, { pos: [0, -0.158, 0.018], scale: [0.078, 0.032, 0.104] });
      // toe-cap seam: one line across the vamp, no second skin (two near-coplanar
      // surfaces z-fought and shimmered at the toe)
      put(s, G.box, 0x090d12, { pos: [0, -0.116, 0.100], scale: [0.086, 0.005, 0.010], rot: [0.34, 0, 0] });
      put(s, G.box, 0x11161e, { pos: [0, -0.135, 0.140], scale: [0.076, 0.030, 0.020], rot: [0.30, 0, 0] });
      // A monk strap across the instep instead of laces: it covers the training
      // shoe's lace bars completely, and the little buckle makes it read as a
      // dress shoe rather than a shoe with the laces painted out.
      put(s, G.box, 0x1a212b, { pos: [0, -0.082, 0.062], scale: [0.106, 0.020, 0.034], rot: [0.10, 0, 0] });
      put(s, G.box, 0xc9a24a, { pos: [0.030, -0.076, 0.062], scale: [0.024, 0.014, 0.030], rot: [0.10, 0, 0] });
      put(s, G.box, 0x8a6a2a, { pos: [0.030, -0.074, 0.078], scale: [0.018, 0.008, 0.006], rot: [0.10, 0, 0] });
    }
  },

  /* -- The 9-to-5er: the tie and the watch that go with the suit ---------- */
  tie(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    const RED = 0x8d1f2e;
    const SHADE = 0x6f1522;
    // the knot sits in the collar's V, the blade hangs to the belt line
    put(t, frontPanel(shape, { y0: 0.128, y1: 0.172, halfW: 0.020, offset: 0.028 }), RED);
    put(t, frontPanel(shape, { y0: -0.100, y1: 0.130, halfW: 0.031, offset: 0.027 }), RED);
    put(t, frontPanel(shape, { y0: -0.140, y1: -0.100, halfW: (y) => 0.004 + (y + 0.140) * 0.68, offset: 0.027 }), SHADE);
    // a silk stripe so the blade is not a flat red bar
    put(t, frontPanel(shape, { y0: -0.096, y1: 0.120, halfW: 0.004, offset: 0.030 }), SHADE);
  },
  watch(out) {
    const a = stageOf(out, 'armLL');
    // a wristwatch on the left wrist: strap, steel case, white dial, two hands
    put(a, G.cyl, 0x2a2a32, { pos: [0, -0.120, 0], scale: [0.036, 0.017, 0.032] });
    put(a, G.cyl, 0xc9ced6, { pos: [-0.004, -0.120, 0.031], scale: [0.022, 0.008, 0.022], rot: [1.57, 0, 0] });
    put(a, G.cyl, 0xf7f9fb, { pos: [-0.004, -0.120, 0.036], scale: [0.017, 0.003, 0.017], rot: [1.57, 0, 0] });
    put(a, G.box, 0x14161c, { pos: [-0.004, -0.118, 0.039], scale: [0.002, 0.011, 0.001] });
    put(a, G.box, 0x14161c, { pos: [-0.010, -0.120, 0.039], scale: [0.008, 0.002, 0.001] });
    put(a, G.cyl, 0xc9ced6, { pos: [0.024, -0.120, 0], scale: [0.006, 0.010, 0.006] });
  },
  briefcase(out) {
    const a = stageOf(out, 'armLR');
    const LEATHER = 0x6b4526;
    const LID = 0x7a5130;
    const TRIM = 0x2c1d0e;
    const BRASS = 0xc9a24a;
    // A document case, not a cooler box: 32 x 19 cm in the plane of the body and
    // 9 cm deep, with a lid band, clasps, corner caps and a handle loop that the
    // closed fist passes through. It sits just in front of the thigh so nothing
    // cuts the leg, and the grip bar is inside the curled fingers.
    const CZ = 0.126;
    const TOP = -0.250;
    put(a, G.box, LEATHER, { pos: [0, TOP - 0.095, CZ], scale: [0.320, 0.190, 0.092] });
    put(a, G.box, LID, { pos: [0, TOP - 0.031, CZ], scale: [0.326, 0.062, 0.098] });
    put(a, G.box, TRIM, { pos: [0, TOP - 0.064, CZ], scale: [0.324, 0.006, 0.094] });
    put(a, G.box, TRIM, { pos: [0, TOP - 0.184, CZ], scale: [0.324, 0.014, 0.096] });
    for (const sx of [-1, 1]) {
      put(a, G.box, BRASS, { pos: [sx * 0.148, TOP - 0.176, CZ], scale: [0.018, 0.030, 0.094] });
      put(a, G.box, BRASS, { pos: [sx * 0.092, TOP - 0.030, CZ + 0.048], scale: [0.036, 0.024, 0.010] });
      put(a, G.box, TRIM, { pos: [sx * 0.092, TOP - 0.052, CZ + 0.047], scale: [0.030, 0.014, 0.008] });
    }
    put(a, G.box, BRASS, { pos: [0, TOP - 0.030, CZ + 0.049], scale: [0.048, 0.032, 0.010] });
    put(a, G.box, 0x241708, { pos: [0, TOP - 0.028, CZ + 0.055], scale: [0.009, 0.012, 0.004] });
    put(a, G.box, BRASS, { pos: [0, TOP - 0.106, CZ + 0.047], scale: [0.044, 0.013, 0.006] });
    // handle: a leather loop from the lid top back into the palm, plus the grip bar
    put(a, cord([
      [-0.050, TOP + 0.002, CZ],
      [-0.050, -0.222, 0.086],
      [-0.050, -0.196, 0.044],
      [0, -0.192, 0.042],
      [0.050, -0.196, 0.044],
      [0.050, -0.222, 0.086],
      [0.050, TOP + 0.002, CZ],
    ], 0.0078), TRIM);
    put(a, G.cyl, 0x4a3218, { pos: [0, -0.194, 0.042], scale: [0.010, 0.100, 0.010], rot: [0, 0, Math.PI / 2] });
  },

  /* -- Throttle: racing suit and full-face helmet ------------------------- */
  racingSuit(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    put(t, torsoShell(shape, { y0: -0.205, y1: 0.176, grow: 0.014 }), 0xff7a1f);
    put(t, torsoBand(shape, -0.198, 0.034, 0.019), 0x1a1f24);
    put(t, frontPanel(shape, { y0: -0.18, y1: 0.16, halfW: 0.014, offset: 0.017 }), 0xf4f6f8);
    put(t, torsoBand(shape, 0.166, 0.028, 0.018), 0xf4f6f8);
    put(t, frontPanel(shape, { y0: 0.03, y1: 0.10, halfW: 0.026, cx: 0.088, offset: 0.018 }), 0xf4f6f8);
    put(t, G.box, 0x1a1f24, { pos: [0.088, 0.065, 0.150], scale: [0.04, 0.012, 0.006] });
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: 0.04, y1: 0.115, halfW: 0.022, cx: sx * 0.13, offset: 0.018 }), 0x2f8f8a);
    }
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: -0.154, y1: 0.206, grow: 0.013 }), 0xff7a1f);
      put(a, armShell(side, { y0: 0.02, y1: 0.06, grow: 0.018 }), 0xf4f6f8);
      const low = stageOf(out, side > 0 ? 'armLL' : 'armLR');
      put(low, forearmShell({ y0: -0.145, y1: 0.16, grow: 0.012 }), 0xff7a1f);
      put(low, forearmShell({ y0: 0.06, y1: 0.09, grow: 0.017 }), 0xf4f6f8);
      const thigh = stageOf(out, side > 0 ? 'thighL' : 'thighR');
      put(thigh, loft(cut(thighProfile(side), -0.20, 0.24, 0.014), 22, { capTop: false, capBottom: false }), 0xff7a1f);
      put(thigh, G.box, 0x1a1f24, { pos: [0, -0.16, 0.06], scale: [0.07, 0.075, 0.035], rot: [0, 0, 0] });
    }
    for (const name of ['shinL', 'shinR']) {
      const s = stageOf(out, name);
      put(s, shinShell({ y0: -0.05, y1: 0.2, grow: 0.013 }), 0xff7a1f);
      put(s, shoeShell(0.008, { top: 0.006 }), 0xff7a1f);
      put(s, loftZ(SHOE_LAST.map((sec) => ({
        ...sec, halfW: sec.halfW + 0.012, bottom: sec.bottom - 0.010, top: sec.bottom + 0.012,
      })), 20), 0x1a1f24);
    }
  },
  racingHelmet(out) {
    const h = stageOf(out, 'head');
    put(h, loft([
      { y: -0.120, rx: 0.086, front: 0.090, back: 0.094 },
      { y: -0.060, rx: 0.116, front: 0.120, back: 0.124 },
      { y: 0.010, rx: 0.132, front: 0.136, back: 0.140 },
      { y: 0.080, rx: 0.126, front: 0.128, back: 0.136 },
      { y: 0.130, rx: 0.096, front: 0.100, back: 0.108 },
      { y: 0.158, rx: 0.052, front: 0.056, back: 0.060 },
    ], 30), 0xff7a1f);
    // visor: a curved dark band across the front
    put(h, loft([
      { y: -0.010, rx: 0.112, front: 0.156, back: 0.0, cz: -0.004 },
      { y: 0.020, rx: 0.126, front: 0.162, back: 0.0, cz: -0.006 },
      { y: 0.056, rx: 0.120, front: 0.150, back: 0.0, cz: -0.004 },
    ], 24, { capTop: false, capBottom: false }), 0x1a1f24);
    put(h, G.box, 0x7df0ff, { pos: [0, 0.030, 0.158], scale: [0.13, 0.01, 0.008] });
    // chin bar
    put(h, loft([
      { y: -0.118, rx: 0.070, front: 0.130, back: 0.0, cz: -0.002 },
      { y: -0.092, rx: 0.090, front: 0.142, back: 0.0, cz: -0.002 },
      { y: -0.066, rx: 0.098, front: 0.140, back: 0.0, cz: -0.003 },
    ], 22, { capTop: false, capBottom: false }), 0xff7a1f);
    put(h, G.box, 0xf4f6f8, { pos: [0, 0.108, 0.10], scale: [0.036, 0.010, 0.10], rot: [0.25, 0, 0] });
    put(h, G.box, 0x1a1f24, { pos: [0, 0.02, -0.146], scale: [0.13, 0.08, 0.02], rot: [0.35, 0, 0] });
    put(h, G.box, 0x2f8f8a, { pos: [0.10, 0.06, 0.02], scale: [0.03, 0.05, 0.09] });
  },

  /* -- Castaway: a full plaster body cast from neck to thighs ------------ */
  bodyCast(out, ctx) {
    const t = stageOf(out, 'torso');
    const p = stageOf(out, 'pelvis');
    const { shape } = ctx;
    const PLASTER = 0xf3efe4;
    const SHADE = 0xe2dccb;
    const LIGHT = 0xece6d7;
    // Torso shell of the cast, with a rolled collar under the neck.
    put(t, torsoShell(shape, { y0: -0.208, y1: 0.176, grow: 0.024, seg: 34 }), PLASTER);
    put(t, torsoBand(shape, 0.170, 0.034, 0.029), SHADE);
    put(t, torsoBand(shape, 0.158, 0.012, 0.031), PLASTER);
    put(t, torsoBand(shape, -0.200, 0.026, 0.030), SHADE);
    // Layered plaster wraps around the chest and waist.
    for (const [y, h, col] of [
      [0.108, 0.013, SHADE], [0.045, 0.011, LIGHT], [-0.022, 0.013, SHADE],
      [-0.092, 0.011, LIGHT], [-0.152, 0.013, SHADE],
    ]) {
      put(t, torsoBand(shape, y, h, 0.027), col);
    }
    // Overlapping bandage strips across the chest and back.
    put(t, chestRibbon(shape, { from: [-0.112, 0.170], to: [0.122, -0.180], width: 0.030, offset: 0.031, bow: 0.014 }), LIGHT);
    put(t, chestRibbon(shape, { from: [-0.116, -0.180], to: [0.112, 0.168], width: 0.022, offset: 0.034, bow: 0.014 }), SHADE);
    // Hip section of the cast, covering the tops of both thighs.
    put(p, skirt(PELVIS_PROFILE, { yTop: 0.118, yBottom: -0.180, grow: 0.026, flare: 0.022 }), PLASTER);
    put(p, skirtHem(PELVIS_PROFILE, { yTop: 0.118, yBottom: -0.180, grow: 0.026, flare: 0.022 }), SHADE);
    for (const [y, h, grow, col] of [
      [0.060, 0.014, 0.030, SHADE], [-0.012, 0.012, 0.034, LIGHT],
      [-0.086, 0.014, 0.041, SHADE], [-0.146, 0.012, 0.047, LIGHT],
    ]) {
      put(p, pelvisBand(y, h, grow), col);
    }
    // Marker-pen X and tally marks on the chest plaster.
    put(t, G.box, 0xd8394a, { pos: [-0.060, 0.070, 0.152], scale: [0.032, 0.008, 0.006], rot: [0, 0, 0.55] });
    put(t, G.box, 0xd8394a, { pos: [-0.060, 0.070, 0.152], scale: [0.032, 0.008, 0.006], rot: [0, 0, -0.55] });
    for (let i = 0; i < 3; i += 1) {
      put(t, G.box, 0x3a4148, { pos: [0.058 + i * 0.014, 0.040, 0.153], scale: [0.005, 0.038, 0.006] });
    }
    put(t, G.box, 0x3a4148, { pos: [0.074, 0.040, 0.153], scale: [0.036, 0.005, 0.006], rot: [0, 0, 0.45] });
  },
  /* -- Castaway: gown, casts ---------------------------------------------- */
  hospitalGown(out, ctx) {
    const t = stageOf(out, 'torso');
    const p = stageOf(out, 'pelvis');
    put(t, torsoShell(ctx.shape, { y0: -0.205, y1: 0.174, grow: 0.013 }), 0xcfe0ea);
    put(t, torsoBand(ctx.shape, 0.166, 0.03, 0.016), 0xb8ccd8);
    put(t, frontPanel(ctx.shape, { y0: -0.19, y1: 0.16, halfW: 0.008, offset: 0.015 }), 0xb8ccd8);
    for (const sx of [-1, 1]) {
      put(t, frontPanel(ctx.shape, { y0: 0.115, y1: 0.16, halfW: 0.05, cx: sx * 0.042, offset: 0.015 }), 0xb8ccd8);
    }
    put(p, skirt(PELVIS_PROFILE, { yTop: 0.115, yBottom: -0.26, grow: 0.016, flare: 0.055 }), 0xcfe0ea);
    put(p, skirtHem(PELVIS_PROFILE, { yTop: 0.115, yBottom: -0.26, grow: 0.016, flare: 0.055 }), 0xb8ccd8);
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: 0.016, y1: 0.205, grow: 0.014 }), 0xcfe0ea);
    }
  },
  armCast(out) {
    // Both arms are wrapped in plaster from shoulder to wrist. Fingers stay bare
    // so the thumbs-up still reads.
    for (const side of [1, -1]) {
      const up = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      const lo = stageOf(out, side > 0 ? 'armLL' : 'armLR');
      put(up, armShell(side, { y0: -0.166, y1: 0.208, grow: 0.024 }), 0xf3efe4);
      put(up, armShell(side, { y0: 0.150, y1: 0.186, grow: 0.027 }), 0xe2dccb);
      put(up, armShell(side, { y0: 0.050, y1: 0.066, grow: 0.027 }), 0xece6d7);
      put(up, armShell(side, { y0: -0.060, y1: -0.044, grow: 0.027 }), 0xe2dccb);
      put(up, armShell(side, { y0: -0.162, y1: -0.130, grow: 0.031 }), 0xe2dccb);
      put(lo, forearmShell({ y0: -0.152, y1: 0.136, grow: 0.024 }), 0xf3efe4);
      put(lo, forearmShell({ y0: 0.060, y1: 0.078, grow: 0.027 }), 0xe2dccb);
      put(lo, forearmShell({ y0: -0.020, y1: -0.004, grow: 0.027 }), 0xece6d7);
      put(lo, forearmShell({ y0: -0.154, y1: -0.128, grow: 0.029 }), 0xe2dccb);
    }
  },
  /* -- Castaway: sling strap, gauze pad and tape over the body cast ------- */
  bandages(out, ctx) {
    const t = stageOf(out, 'torso');
    // Sling strap for the right arm, crossing the front of the cast.
    put(t, chestRibbon(ctx.shape, { from: [-0.136, 0.158], to: [0.110, -0.184], width: 0.048, offset: 0.058, bow: 0.014 }), 0xa9bcc6);
    put(t, chestRibbon(ctx.shape, { from: [-0.128, 0.158], to: [0.100, -0.150], width: 0.014, offset: 0.062, bow: 0.014 }), 0x7f95a1);
    // metal ring where the sling meets the cast
    put(t, G.torus, 0x8c97a3, { pos: [-0.020, 0.096, 0.176], scale: [0.026, 0.026, 0.010], rot: [0.2, 0.2, 0] });
    // wad of gauze taped over the shoulder
    put(t, G.sphere, 0xf7f3e8, { pos: [0.128, 0.158, 0.064], scale: [0.040, 0.026, 0.032] });
    put(t, G.box, 0xd8cfbb, { pos: [0.128, 0.158, 0.086], scale: [0.038, 0.009, 0.008], rot: [0, 0, 0.16] });
  },
  legCast(out) {
    // Full casts on both legs: thigh, knee, shin and a cast boot over each foot.
    for (const side of [1, -1]) {
      const thigh = stageOf(out, side > 0 ? 'thighL' : 'thighR');
      const shin = stageOf(out, side > 0 ? 'shinL' : 'shinR');
      put(thigh, thighShell(side, { y0: -0.200, y1: 0.235, grow: 0.022 }), 0xf3efe4);
      put(thigh, legShell(side, { y0: 0.060, y1: 0.082, grow: 0.025, throat: 0 }), 0xe2dccb);
      put(thigh, legShell(side, { y0: -0.050, y1: -0.028, grow: 0.025, throat: 0 }), 0xece6d7);
      put(thigh, legShell(side, { y0: -0.190, y1: -0.160, grow: 0.028, throat: 0 }), 0xe2dccb);
      put(shin, shinShell({ y0: -0.100, y1: 0.200, grow: 0.022 }), 0xf3efe4);
      put(shin, loftZ(SHOE_LAST.map((sec) => ({
        ...sec, halfW: sec.halfW + 0.015, bottom: sec.bottom + 0.001, top: Math.min(sec.top + 0.013, sec.bottom + 0.070),
      })), 20), 0xf3efe4);
      put(shin, shinShell({ y0: 0.170, y1: 0.205, grow: 0.028 }), 0xe2dccb);
      put(shin, shinShell({ y0: 0.070, y1: 0.088, grow: 0.025 }), 0xece6d7);
      put(shin, shinShell({ y0: -0.010, y1: 0.008, grow: 0.025 }), 0xe2dccb);
      put(shin, G.box, 0x2a2f36, { pos: [0, -0.020, 0.068], scale: [0.040, 0.010, 0.006] });
      put(shin, G.box, 0xd8394a, { pos: [side * 0.032, 0.056, 0.060], scale: [0.022, 0.007, 0.006], rot: [0, 0, side * 0.5] });
    }
  },
  headBandage(out) {
    const h = stageOf(out, 'head');
    // Wrap around the forehead and crown, plus a gauze pad on one cheek.
    put(h, loft([
      { y: 0.060, rx: 0.102, front: 0.103, back: 0.109, cz: -0.002 },
      { y: 0.078, rx: 0.106, front: 0.107, back: 0.113, cz: -0.002 },
      { y: 0.096, rx: 0.103, front: 0.106, back: 0.109, cz: -0.002 },
    ], 30, { capTop: false, capBottom: false }), 0xf3efe4);
    put(h, loft([
      { y: 0.082, rx: 0.107, front: 0.109, back: 0.114, cz: -0.002 },
      { y: 0.092, rx: 0.107, front: 0.109, back: 0.114, cz: -0.002 },
    ], 30, { capTop: false, capBottom: false }), 0xe2dccb);
    put(h, G.sphere, 0xf3efe4, { pos: [0.010, 0.106, 0.010], scale: [0.100, 0.013, 0.102], rot: [0, 0.35, 0.16] });
    put(h, G.box, 0xe2dccb, { pos: [0.062, 0.074, 0.084], scale: [0.052, 0.010, 0.008], rot: [0, 0.35, 0.16] });
  },
  /* -- Vacation Disaster: loud shirt, shorts, sandals --------------------- */
  hawaiianShirt(out, ctx) {
    const t = stageOf(out, 'torso');
    const { shape } = ctx;
    const TEAL = 0x2f8f8a;
    const TRIM = 0x1f6b68;
    put(t, torsoShell(shape, { y0: -0.222, y1: 0.174, grow: 0.013 }), TEAL);
    put(t, torsoBand(shape, 0.166, 0.03, 0.017), TRIM);
    put(t, torsoBand(shape, -0.214, 0.020, 0.018), TRIM);
    put(t, frontPanel(shape, { y0: -0.19, y1: 0.15, halfW: 0.008, offset: 0.015 }), TRIM);
    // collar points
    for (const sx of [-1, 1]) {
      put(t, frontPanel(shape, { y0: 0.118, y1: 0.168, halfW: (y) => 0.022 + (y - 0.118) * 0.30, cx: sx * 0.044, offset: 0.017, rows: 4, cols: 4 }), TRIM);
    }
    const frontZ = (x, y, off = 0.016) => {
      const sec = at(torsoAt(shape), y);
      const bow = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.03, sec.rx)) ** 2));
      return (sec.cz ?? 0) + (sec.front ?? sec.rx) * bow + off;
    };
    // leaves first, then layered five-petal blooms that sit on the cloth
    const leaves = [
      [-0.128, 0.086, 0.42], [0.126, 0.084, -0.50], [-0.128, -0.048, -0.30],
      [0.128, -0.072, 0.38], [-0.058, -0.170, -0.18], [0.070, 0.152, 0.35],
    ];
    for (const [x, y, rot] of leaves) {
      put(t, G.sphere, 0x2f7a3a, { pos: [x, y, frontZ(x, y, 0.017)], scale: [0.034, 0.015, 0.006], rot: [0, 0, rot] });
    }
    const blooms = [
      [-0.098, 0.070, 0.030, 0xff5fa2], [0.094, 0.118, 0.027, 0xfff0c8], [0.118, -0.008, 0.028, 0xff8c42],
      [-0.072, -0.062, 0.030, 0xfff0c8], [0.076, -0.126, 0.026, 0xff5fa2], [-0.106, -0.146, 0.027, 0xff8c42],
      [0.004, 0.030, 0.018, 0xff8c42],
    ];
    for (const [x, y, r, petal] of blooms) {
      const z = frontZ(x, y, 0.022);
      for (let k = 0; k < 5; k += 1) {
        const a = (k / 5) * Math.PI * 2 + x * 9;
        put(t, G.bead, petal, {
          pos: [x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, z - 0.001],
          scale: [r * 0.54, r * 0.54, 0.0065], rot: [0, 0, a],
        });
      }
      put(t, G.bead, 0xffd166, { pos: [x, y, z + 0.003], scale: [r * 0.38, r * 0.38, 0.0075] });
    }
    // three dark buttons down the placket
    for (const y of [0.118, 0.046, -0.028]) {
      put(t, G.bead, 0x143f3d, { pos: [0, y, frontZ(0, y, 0.018)], scale: [0.009, 0.009, 0.006] });
    }
    for (const side of [1, -1]) {
      const a = stageOf(out, side > 0 ? 'armUL' : 'armUR');
      put(a, armShell(side, { y0: 0.016, y1: 0.205, grow: 0.012 }), TEAL);
      put(a, armShell(side, { y0: 0.010, y1: 0.040, grow: 0.017 }), TRIM);
    }
  },
  boardShorts(out) {
    const p = stageOf(out, 'pelvis');
    put(p, shortsHip({ y0: -0.140, y1: 0.150 }), 0xff7ab8);
    // the shell stops above the crotch, so the seat is closed against the body
    put(p, G.cyl, 0xff7ab8, { pos: [0, -0.104, 0.000], scale: [0.100, 0.058, 0.082] });
    put(p, pelvisBand(0.130, 0.026, 0.016), 0xe4639a);
    put(p, G.box, 0xf4f6f8, { pos: [0, 0.132, 0.098], scale: [0.110, 0.008, 0.010], rot: [0.12, 0, 0] });
    put(p, G.torus, 0xf4f6f8, { pos: [0, 0.126, 0.100], scale: [0.018, 0.018, 0.008], rot: [1.4, 0, 0] });
    for (const side of [1, -1]) {
      const thigh = stageOf(out, side > 0 ? 'thighL' : 'thighR');
      // board shorts stop above the knee: a looser, longer leg read as a skirt
      put(thigh, legShell(side, { y0: 0.05, y1: 0.255, grow: 0.012, throat: 0.018 }), 0xff7ab8);
      put(thigh, loft(cut(thighProfile(side), 0.038, 0.062, 0.016), 22, { capTop: false, capBottom: false }), 0xf4f6f8);
    }
  },
  sandals(out) {
    for (const name of ['shinL', 'shinR']) {
      const s = stageOf(out, name);
      // A boat shoe: tan canvas upper over the instep, a white rubber sole. Drawn
      // over the whole shoe so the trainer's lace bars read as decks and bow.
      put(s, loftZ(SHOE_LAST.map((sec) => ({
        ...sec,
        halfW: sec.halfW + 0.005 + Math.max(0, 0.012 - Math.abs(sec.z - 0.062) * 0.10),
        bottom: sec.bottom + 0.004,
        top: sec.bottom + 0.086 - Math.max(0, sec.z - 0.060) * 0.30,
      })), 20), 0xc9a877);
      put(s, loftZ(SHOE_LAST.map((sec) => ({
        ...sec, halfW: sec.halfW + 0.007, bottom: sec.bottom - 0.012, top: sec.bottom + 0.030,
      })), 20), 0xf2f4f6);
      put(s, G.box, 0xf4f6f8, { pos: [0, -0.088, 0.062], scale: [0.096, 0.012, 0.030], rot: [0.10, 0, 0] });
      put(s, G.box, 0x8a5a2b, { pos: [0, -0.078, 0.090], scale: [0.026, 0.008, 0.016], rot: [0.10, 0, 0] });
      put(s, G.box, 0x8a5a2b, { pos: [0, -0.150, 0.03], scale: [0.088, 0.008, 0.014], rot: [0.1, 0, 0] });
    }
  },
};

export function hasWardrobePiece(name) {
  return Object.prototype.hasOwnProperty.call(WARDROBE, name);
}

// The main fabric each wardrobe piece is cut from. Pieces can still tag an
// individual mesh with a different fabric through put(..., { fabric }).
const PIECE_FABRIC = {
  reaperHead: 'metal', reaperFrame: 'metal', reaperJoints: 'metal',
  leatherJacket: 'leather', adventureJacket: 'leather', boots: 'leather', tallBoots: 'leather',
  heroTunic: 'cotton', heroBelt: 'leather', heroBoots: 'leather', heroCap: 'cloth', hylianGear: 'metal',
  combatGear: 'leather', combatBoots: 'leather',
  plaidShirt: 'cotton', workBelt: 'leather',
  drifterHat: 'cloth', whip: 'leather', backpack: 'leather', archerCap: 'cloth', archerQuiver: 'leather',
  satchel: 'leather', utilityBelt: 'leather', fantasyBelt: 'leather',
  ornamentBelt: 'leather', pirateBelt: 'leather', briefcase: 'leather',
  choker: 'leather', thighStrap: 'nylon', chestStrap: 'nylon',
  shorts: 'denim', boardShorts: 'denim', officeSuit: 'nylon',
  racingSuit: 'lycra', hawaiianShirt: 'cotton', hospitalGown: 'cotton',
  bodyCast: 'cotton', armCast: 'cotton', legCast: 'cotton', bandages: 'cotton', headBandage: 'cotton',
  dutyShoes: 'leather', officeShoes: 'leather', sandals: 'leather',
  racingHelmet: 'nylon', gloves: 'leather', examGloves: 'rubber',
  chain: 'metal', piercings: 'metal', watch: 'metal', sunglasses: 'glass',
};

/** Build one tailored piece. Returns false when this module does not own it. */
export function dressPiece(out, name, spec = {}) {
  const maker = WARDROBE[name];
  if (!maker) return false;
  geos();
  const before = new Map();
  for (const group of out.values()) {
    const stage = group && group.children && group.children[0];
    if (stage) before.set(stage, stage.children.length);
  }
  maker(out, context(spec));
  const fallback = PIECE_FABRIC[name] || 'cloth';
  for (const [stage, from] of before) {
    for (let i = from; i < stage.children.length; i += 1) {
      const child = stage.children[i];
      if (child && child.isMesh && !child.userData.fabric) child.userData.fabric = fallback;
    }
  }
  return true;
}
