// Character prototypes for the Phase 3 pipeline test.
//
// Three takes on the same character, built from the same eleven ragdoll bodies
// the game already uses, so each one can be dropped into the existing rig, pose
// system and physics without touching any of them:
//
//   A  realistic        anatomical loft body, sculpted head, painted face texture
//   B  stylized-real    bolder proportions, graphic painted face, chunky clothing
//   C  detail showcase  same head plus geometric eyes, hair cards, tailored coat
//
// Nothing here is used by the shipping roster yet. The game hero and the studio
// both opt in with ?proto=a|b|c, so the comparison is of real models in the real
// renderer, not of drawings.
//
// Geometry is merged per body the same way the shipping characters are: one
// buffer with per-vertex colour and a per-vertex surface record, so cloth, skin,
// leather and metal keep different roughness inside one draw call. The one
// exception is the head mesh that carries the face texture, which needs its own
// material and therefore its own draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { characterAtlas, createCharacterMaterial, writeSurface } from './characterShading.js';

/**
 * Crowd geometry scale. A citizen is read at ten metres through a haze of
 * motion, so the lofts around its body need far fewer segments than the hero's.
 * Everything that builds through this module multiplies its segment counts by
 * this value while it runs; 1 is the full-detail default.
 */
let segScale = 1;
// Far crowd stand-ins skip stitches and pieces too small to see at distance.
let simpleGeometry = false;

function segsFor(segments) {
  return segScale >= 0.999 ? segments : Math.max(simpleGeometry ? 4 : 6, Math.round(segments * segScale));
}

/* ------------------------------------------------------------------ helpers */

export function matrix(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ')),
    new THREE.Vector3(sx, sy, sz)
  );
  return m;
}

function colorAttribute(geometry, color) {
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const count = geometry.attributes.position.count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    data[i * 3] = c.r;
    data[i * 3 + 1] = c.g;
    data[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
}

/**
 * A vertical loft: a stack of rings around the Y axis. `front`/`back` are the
 * depth radii so a torso can be deeper at the sternum than at the spine, which
 * is the difference between a body and a pipe.
 */
export function loftY(sections, seg = 24, opts = {}) {
  seg = segsFor(seg);
  const { capTop = true, capBottom = true } = opts;
  const rings = [];
  for (const s of sections) {
    const ring = [];
    for (let i = 0; i < seg; i += 1) {
      const a = (i / seg) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const depth = sa >= 0 ? (s.front ?? s.rx) : (s.back ?? s.rx);
      let x = ca * s.rx + (s.cx || 0);
      let z = sa * depth + (s.cz || 0);
      let y = s.y;
      if (s.wave) {
        const w = s.wave(x, z, a, y);
        x += w.x || 0;
        y += w.y || 0;
        z += w.z || 0;
      }
      ring.push(new THREE.Vector3(x, y, z));
    }
    rings.push(ring);
  }
  return buildLoft(rings, capTop, capBottom);
}

/**
 * A loft along Z, used for shoes and hands: each section is a rounded rectangle
 * in XY, so the last can be wide at the ball, narrow at the heel and round at the
 * toe instead of being three boxes stacked together.
 */
export function loftZ(sections, seg = 18) {
  seg = segsFor(seg);
  const rings = [];
  for (const s of sections) {
    const ring = [];
    const halfH = (s.top - s.bottom) / 2;
    const cy = (s.top + s.bottom) / 2;
    const round = s.round ?? 0.72;
    for (let i = 0; i < seg; i += 1) {
      const a = (i / seg) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), round) * s.halfW;
      const y = cy + Math.sign(sa) * Math.pow(Math.abs(sa), round) * halfH;
      ring.push(new THREE.Vector3(x, y, s.z));
    }
    rings.push(ring);
  }
  return buildLoft(rings, true, true);
}

function buildLoft(rings, capTop, capBottom) {
  const seg = rings[0].length;
  const positions = [];
  const indices = [];
  for (const ring of rings) {
    for (const p of ring) positions.push(p.x, p.y, p.z);
  }
  for (let r = 0; r < rings.length - 1; r += 1) {
    for (let i = 0; i < seg; i += 1) {
      const a = r * seg + i;
      const b = r * seg + ((i + 1) % seg);
      const c = (r + 1) * seg + ((i + 1) % seg);
      const d = (r + 1) * seg + i;
      // Rings run top to bottom with angle increasing in XZ, which makes the
      // outward winding a-c-b. Verified by measuring the surface normal at the
      // front of the chest: with this backwards every loft is inside out and
      // every garment layered over the body is culled away.
      indices.push(a, c, b, a, d, c);
    }
  }
  const addCap = (ringIndex, flip) => {
    const base = positions.length / 3;
    const ring = rings[ringIndex];
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const p of ring) { cx += p.x; cy += p.y; cz += p.z; }
    cx /= ring.length; cy /= ring.length; cz /= ring.length;
    positions.push(cx, cy, cz);
    for (let i = 0; i < seg; i += 1) {
      const a = ringIndex * seg + i;
      const b = ringIndex * seg + ((i + 1) % seg);
      if (flip) indices.push(base, a, b);
      else indices.push(base, b, a);
    }
  };
  if (capTop) addCap(0, false);
  if (capBottom) addCap(rings.length - 1, true);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  orientOutward(geo);
  return geo;
}

/**
 * Force a closed loft to face outwards.
 *
 * Which winding a loft needs depends on the direction its sections run, and a
 * section list that is assembled at runtime (a garment built from a slice of the
 * body) can end up the other way round. Rather than reason about each one, sum
 * normal · radial for every vertex and flip the whole index buffer when the
 * result says the surface is inside out. This is the bug that made trouser legs
 * vanish while the shirt over them survived.
 */
function orientOutward(geo) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  let dot = 0;
  for (let i = 0; i < pos.count; i += 1) {
    dot += nrm.getX(i) * pos.getX(i) + nrm.getZ(i) * pos.getZ(i);
  }
  if (dot >= 0) return geo;
  const index = geo.index;
  if (index) {
    const arr = index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
    index.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

/** One piece: geometry, colour and the surface type its vertices record. */
export function piece(geo, color, surface = 'cloth', m = null) {
  return { geo, color, surface, matrix: m };
}

/* ------------------------------------------------------------------- palettes */

const PALETTES = {
  a: {
    skin: 0xc79d7f,
    skinWarm: 0xd0a488,
    lip: 0xa86b60,
    hair: 0x33251c,
    brow: 0x2a1d15,
    eye: 0x4a3526,
    shirt: 0xb9bcb6,
    shirtDark: 0x8f938e,
    trouser: 0x2f3742,
    trouserDark: 0x232a33,
    leather: 0x2a2320,
    sole: 0x8d8a84,
    metal: 0xb9b3a4,
  },
  b: {
    skin: 0xb98a68,
    skinWarm: 0xc49573,
    lip: 0x9c5f55,
    hair: 0x1d1712,
    brow: 0x1a1512,
    eye: 0x2e2015,
    jacket: 0x1f6b6a,
    jacketDark: 0x14504f,
    trouser: 0x2b2b35,
    trouserDark: 0x1f1f27,
    leather: 0x3a2f28,
    sole: 0x25262a,
    metal: 0xc9c3b2,
  },
  c: {
    skin: 0xc49a7c,
    skinWarm: 0xcea286,
    lip: 0xa4635a,
    hair: 0x2b1e16,
    brow: 0x241a13,
    eye: 0x3c2a1c,
    coat: 0x3d4a5c,
    coatDark: 0x2b3543,
    trouser: 0x39404a,
    trouserDark: 0x2a3038,
    leather: 0x241d19,
    sole: 0x8a8781,
    metal: 0xcfc7b4,
  },
};

/* ------------------------------------------------------------------- anatomy */

const STYLES = {
  a: { shoulder: 1.0, chest: 1.0, waist: 1.0, hip: 1.0, limb: 1.0, head: 1.0, hand: 1.0, neck: 1.0 },
  b: { shoulder: 1.06, chest: 1.04, waist: 0.92, hip: 0.98, limb: 1.08, head: 1.12, hand: 1.06, neck: 0.94 },
  c: { shoulder: 1.0, chest: 1.0, waist: 0.97, hip: 1.0, limb: 1.02, head: 1.0, hand: 1.0, neck: 1.02 },
};

function buildTorso(style, pal, kind) {
  const w = style.chest;
  const sections = [
    { y: -0.205, rx: 0.124 * style.waist, front: 0.086, back: 0.081 },
    { y: -0.170, rx: 0.129 * style.waist, front: 0.090, back: 0.084 },
    { y: -0.120, rx: 0.136 * style.waist, front: 0.095, back: 0.089 },
    { y: -0.060, rx: 0.146, front: 0.100, back: 0.094 },
    { y: 0.000, rx: 0.155 * w, front: 0.106, back: 0.100 },
    { y: 0.055, rx: 0.168 * w, front: 0.114, back: 0.106 },
    { y: 0.100, rx: 0.176 * w * style.shoulder, front: 0.116, back: 0.108 },
    { y: 0.140, rx: 0.180 * w * style.shoulder, front: 0.106, back: 0.100 },
    { y: 0.168, rx: 0.176 * w * style.shoulder, front: 0.096, back: 0.094 },
    { y: 0.190, rx: 0.148 * w * style.shoulder, front: 0.082, back: 0.082 },
    { y: 0.204, rx: 0.098, front: 0.066, back: 0.066 },
  ];
  const pieces = [];
  pieces.push(piece(loftY(sections, 28), pal.skin, 'skin'));

  // Pec shelf as a shallow, wide volume inside the chest line. It used to be a
  // pair of spheres that broke through every shirt built over the body.
  pieces.push(piece(sphere(0.072, 0.034, 0.016, 12, 8), pal.skin, 'skin', matrix(0, 0.094, 0.100)));

  /* ---- clothing */
  const sleeves = kind === 'b' ? 0.012 : 0.010;
  if (kind === 'a') {
    // plain cotton tee: separate shell, ribbed collar, rolled hem, side seams
    // and chest pocket stitching
    const tee = offset(sections, sleeves, 0.004);
    pieces.push(piece(loftY(rolled(tee, { low: 0.0045, high: 0.003 }), segsFor(28), { capTop: false, capBottom: false }), pal.shirt, 'cotton'));
    pieces.push(piece(new THREE.TorusGeometry(0.057, 0.008, 8, 24), pal.shirtDark, 'cotton',
      matrix(0, 0.198, 0.004, Math.PI / 2, 0, 0)));
    pieces.push(piece(loftY(rolled(offset([
      { y: -0.201, rx: 0.127, front: 0.089, back: 0.087 },
      { y: -0.188, rx: 0.127, front: 0.089, back: 0.087 },
    ], 0.008, 0.006), { low: 0.003, high: 0.003 }), 26, { capTop: false, capBottom: false }), pal.shirtDark, 'rib'));
    for (let i = 0; i < 3; i += 1) {
      pieces.push(piece(new THREE.BoxGeometry(0.10, 0.0022, 0.002), pal.shirtDark, 'cotton',
        matrix(0, -0.085 + i * 0.04, 0.1105, 0.02, 0, 0)));
    }
    // chest pocket with stitched outline
    pieces.push(piece(new THREE.BoxGeometry(0.062, 0.058, 0.004), pal.shirtDark, 'cotton',
      matrix(-0.078, 0.060, 0.115, 0, 0, 0)));
    pieces.push(...stitchPieces([
      [-0.110, 0.090, 0.117], [-0.046, 0.090, 0.117], [-0.046, 0.032, 0.117], [-0.110, 0.032, 0.117], [-0.110, 0.090, 0.117],
    ], pal.shirt, 'cotton', { dash: 0.006, gap: 0.004 }));
    // shoulder and side seams
    for (const sx of [-1, 1]) {
      const side = [];
      for (let i = 0; i <= 8; i += 1) {
        const y = -0.180 + 0.345 * (i / 8);
        let j = 0; while (j < tee.length - 2 && y > tee[j + 1].y) j += 1;
        const a0 = tee[j]; const b0 = tee[Math.min(tee.length - 1, j + 1)];
        const t = Math.max(0, Math.min(1, (y - a0.y) / ((b0.y - a0.y) || 1)));
        const rx = a0.rx + (b0.rx - a0.rx) * t;
        side.push([sx * (rx + 0.0006), y, 0.004]);
      }
      pieces.push(...stitchPieces(side, pal.shirtDark, 'cotton', { dash: 0.006, gap: 0.0045 }));
    }
  } else if (kind === 'b') {
    // bomber jacket: separate shell with rolled hem, ribbed cuffs, zip with
    // teeth and pull, stand collar, slash pockets, shoulder/side seams
    const jacket = offset(sections, 0.020, 0.012);
    pieces.push(piece(loftY(rolled(jacket, { low: 0.005, high: 0.0035 }), segsFor(28), { capTop: false, capBottom: false }), pal.jacket, 'nylon'));
    pieces.push(piece(loftY(rolled(offset([
      { y: -0.224, rx: 0.132, front: 0.096, back: 0.090 },
      { y: -0.200, rx: 0.131, front: 0.095, back: 0.089 },
      { y: -0.160, rx: 0.134, front: 0.098, back: 0.092 },
    ], 0.016, 0.012), { low: 0.004, high: 0.003 }), 26, { capTop: false, capBottom: false }), pal.jacketDark, 'rib'));
    // zipper tape, metal teeth and a pull tab
    pieces.push(piece(new THREE.BoxGeometry(0.018, 0.34, 0.006), pal.jacketDark, 'rib',
      matrix(0, 0.022, 0.127, 0, 0, 0)));
    pieces.push(piece(new THREE.BoxGeometry(0.010, 0.35, 0.007), pal.metal, 'metal',
      matrix(0, 0.020, 0.130, 0, 0, 0)));
    pieces.push(piece(new THREE.BoxGeometry(0.010, 0.020, 0.004), 0xd9dee4, 'metal',
      matrix(0, 0.052, 0.135, 0.12, 0, 0)));
    for (let i = 0; i < 12; i += 1) {
      pieces.push(piece(new THREE.BoxGeometry(0.012, 0.0045, 0.004), pal.metal, 'metal',
        matrix(0, -0.130 + i * 0.028, 0.1325, 0, 0, 0)));
    }
    // stand collar with a rolled top edge
    pieces.push(piece(loftY(rolled(offset([
      { y: 0.176, rx: 0.086, front: 0.062, back: 0.060 },
      { y: 0.206, rx: 0.078, front: 0.060, back: 0.058 },
      { y: 0.218, rx: 0.066, front: 0.052, back: 0.052 },
    ], 0.014, 0.010), { low: 0.0035, high: 0.003 }), 26, { capTop: false, capBottom: false }), pal.jacketDark, 'rib'));
    pieces.push(piece(new THREE.TorusGeometry(0.076, 0.014, 8, 24, Math.PI * 1.1), pal.jacketDark, 'rib',
      matrix(0, 0.200, 0.004, Math.PI / 2, 0, -0.55)));
    // slant pockets with stitched openings
    for (const sx of [-1, 1]) {
      pieces.push(piece(new RoundedBoxGeometry(0.016, 0.086, 0.012, 2, 0.003), pal.jacketDark, 'nylon',
        matrix(sx * 0.098, -0.118, 0.104, 0, 0, sx * 0.35)));
      const pts = [];
      for (let i = 0; i <= 4; i += 1) {
        const t = i / 4;
        pts.push([sx * (0.098 + (t - 0.5) * 0.030), -0.118 + (t - 0.5) * 0.076, 0.111]);
      }
      pieces.push(...stitchPieces(pts, pal.jacketDark, 'cotton', { dash: 0.005, gap: 0.004 }));
    }
    // shoulder seam stitch
    for (const sx of [-1, 1]) {
      pieces.push(...stitchPieces([[sx * 0.075, 0.198, 0.024], [sx * 0.140, 0.176, 0.012], [sx * 0.178, 0.150, 0.004]],
        pal.jacketDark, 'cotton', { dash: 0.005, gap: 0.0045 }));
    }
  } else if (kind === 'c') {
    // tailored coat: separate shell with rolled edges, lapels, thick collar,
    // seam, buttons, pocket flaps and stitching
    const coatSections = offset(sections, 0.026, 0.016);
    pieces.push(piece(loftY(rolled(coatSections, { low: 0.005, high: 0.004 }), segsFor(30), { capTop: false, capBottom: false }), pal.coat, 'nylon'));
    pieces.push(piece(loftY(rolled(offset([
      { y: -0.300, rx: 0.150, front: 0.104, back: 0.098 },
      { y: -0.238, rx: 0.146, front: 0.102, back: 0.096 },
    ], 0.010, 0.008), { low: 0.004, high: 0.002 }), 30, { capTop: false, capBottom: false }), pal.coat, 'nylon'));
    pieces.push(piece(loftY(rolled(offset([
      { y: 0.174, rx: 0.090, front: 0.064, back: 0.062 },
      { y: 0.208, rx: 0.080, front: 0.062, back: 0.060 },
      { y: 0.222, rx: 0.068, front: 0.054, back: 0.054 },
    ], 0.018, 0.012), { low: 0.0035, high: 0.003 }), 26, { capTop: false, capBottom: false }), pal.coatDark, 'nylon'));
    // lapels get a second raised rim so they read as folded cloth, not paper
    for (const sx of [-1, 1]) {
      pieces.push(piece(lapel(sx, pal), pal.coatDark, 'nylon', matrix(0, 0, 0.0035)));
    }
    for (const sx of [-1, 1]) {
      pieces.push(piece(lapel(sx, pal), pal.coat, 'nylon'));
      pieces.push(piece(new THREE.BoxGeometry(0.016, 0.075, 0.008), pal.coatDark, 'nylon',
        matrix(sx * 0.022, 0.150, 0.1155, 0.06, 0, sx * 0.30)));
      pieces.push(piece(new THREE.BoxGeometry(0.062, 0.016, 0.006), pal.coatDark, 'nylon',
        matrix(sx * 0.086, -0.140, 0.101, 0.10, 0, sx * 0.05)));
      pieces.push(piece(new THREE.BoxGeometry(0.058, 0.004, 0.003), pal.coatDark, 'nylon',
        matrix(sx * 0.086, -0.148, 0.1025, 0.10, 0, sx * 0.05)));
      // stitched pocket flap edge
      pieces.push(...stitchPieces([[sx * 0.058, -0.148, 0.106], [sx * 0.114, -0.154, 0.096]], pal.coatDark, 'cotton', { dash: 0.006, gap: 0.004 }));
      for (let i = 0; i < 2; i += 1) {
        pieces.push(piece(new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 10), pal.metal, 'metal',
          matrix(sx * 0.030, 0.020 - i * 0.085, 0.1195, Math.PI / 2, 0, 0)));
      }
    }
    pieces.push(piece(new THREE.TorusGeometry(0.082, 0.012, 8, 26, Math.PI * 1.15), pal.coatDark, 'nylon',
      matrix(0, 0.202, 0.002, Math.PI / 2, 0, 0)));
    pieces.push(piece(new THREE.BoxGeometry(0.012, 0.44, 0.006), pal.coatDark, 'nylon',
      matrix(0, 0.000, 0.1175, 0, 0, 0)));
    pieces.push(...stitchPieces([[0.018, -0.230, 0.108], [0.018, 0.160, 0.122]], pal.coatDark, 'cotton', { dash: 0.007, gap: 0.005 }));
  } else if (kind === 'shirt') {
    // formal shirt for office workers: separate shell with rolled hem, thick
    // stand collar, button placket with real buttons and stitched seams
    pieces.push(piece(loftY(rolled(offset(sections, 0.009, 0.005), { low: 0.004, high: 0.003 }), segsFor(24), { capTop: false, capBottom: false }), pal.shirt, 'cotton'));
    pieces.push(piece(new THREE.TorusGeometry(0.058, 0.008, 6, 20), pal.shirtDark, 'cotton',
      matrix(0, 0.198, 0.004, Math.PI / 2, 0, 0)));
    pieces.push(piece(loftY(rolled(offset([
      { y: 0.178, rx: 0.082, front: 0.060, back: 0.058 },
      { y: 0.206, rx: 0.072, front: 0.056, back: 0.054 },
      { y: 0.216, rx: 0.064, front: 0.050, back: 0.050 },
    ], 0.008, 0.006), { low: 0.003, high: 0.003 }), 24, { capTop: false, capBottom: false }), pal.shirtDark, 'cotton'));
    // the placket stops at the hem instead of hanging over the trousers
    pieces.push(piece(new THREE.BoxGeometry(0.020, 0.26, 0.005), pal.shirtDark, 'cotton',
      matrix(0, 0.055, 0.1175, 0, 0, 0)));
    if (pal.tie) {
      pieces.push(piece(new THREE.BoxGeometry(0.015, 0.19, 0.004), pal.tie, 'lycra',
        matrix(0, 0.078, 0.1205, 0, 0, 0)));
      pieces.push(piece(new THREE.BoxGeometry(0.010, 0.040, 0.004), pal.tie, 'lycra',
        matrix(0, 0.172, 0.1205, 0, 0, 0)));
    }
    for (let i = 0; i < 4; i += 1) {
      pieces.push(piece(new THREE.CylinderGeometry(0.005, 0.005, 0.003, 8), pal.shirtDark, 'cotton',
        matrix(0, 0.100 - i * 0.055, 0.122, Math.PI / 2, 0, 0)));
    }
    pieces.push(...stitchPieces([[-0.075, -0.196, 0.090], [-0.118, -0.060, 0.100], [-0.112, 0.150, 0.096]], pal.shirtDark, 'cotton', { dash: 0.006, gap: 0.0045 }));
    pieces.push(...stitchPieces([[0.075, -0.196, 0.090], [0.118, -0.060, 0.100], [0.112, 0.150, 0.096]], pal.shirtDark, 'cotton', { dash: 0.006, gap: 0.0045 }));
  } else if (kind === 'hoodie') {
    // hooded sweatshirt: separate fleece shell over the body, thick ribbed hem
    // and cuffs, open hood with lining, kangaroo pocket, zip and drawstrings
    const hoodieSections = offset(sections, 0.022, 0.013);
    pieces.push(piece(loftY(rolled(hoodieSections, { low: 0.005, high: 0.0035 }), segsFor(28), { capTop: false, capBottom: false }), pal.jacket, 'fleece'));
    pieces.push(piece(loftY(rolled(offset([
      { y: -0.230, rx: 0.136, front: 0.098, back: 0.092 },
      { y: -0.205, rx: 0.135, front: 0.097, back: 0.091 },
      { y: -0.165, rx: 0.137, front: 0.100, back: 0.094 },
    ], 0.018, 0.014), { low: 0.004, high: 0.003 }), 26, { capTop: false, capBottom: false }), pal.jacketDark, 'rib'));
    // hood: outer shell and darker lining folded back behind the neck
    pieces.push(piece(sphere(0.108, 0.105, 0.092, 16, 12, 0.0001), pal.jacket, 'fleece', matrix(0, 0.205, -0.095, -0.20, 0, 0)));
    pieces.push(piece(sphere(0.088, 0.086, 0.078, 14, 10, 0.0001), pal.jacketDark, 'fleece', matrix(0, 0.200, -0.078, -0.20, 0, 0)));
    pieces.push(piece(new THREE.TorusGeometry(0.090, 0.016, 8, 24), pal.jacketDark, 'rib', matrix(0, 0.214, -0.036, Math.PI / 2, 0, 0.06)));
    // drawstrings with metal tips
    for (const sx of [-1, 1]) {
      pieces.push(piece(new THREE.CylinderGeometry(0.0035, 0.0035, 0.16, 6), pal.shirtDark, 'cotton', matrix(sx * 0.036, 0.110, 0.112, 0.07, 0, sx * 0.05)));
      pieces.push(piece(new THREE.CylinderGeometry(0.005, 0.005, 0.022, 6), pal.metal, 'metal', matrix(sx * 0.032, 0.030, 0.118, 0.07, 0, sx * 0.05)));
    }
    // kangaroo pocket with a raised lip and stitched edges
    pieces.push(piece(new RoundedBoxGeometry(0.190, 0.098, 0.016, 2, 0.008), pal.jacketDark, 'fleece', matrix(0, -0.090, 0.104, 0.03, 0, 0)));
    pieces.push(...stitchPieces([[-0.090, -0.043, 0.114], [0.090, -0.043, 0.114]], pal.jacket, 'cotton', { dash: 0.007, gap: 0.0045 }));
    pieces.push(...stitchPieces([[-0.088, -0.043, 0.113], [-0.086, -0.132, 0.108]], pal.jacket, 'cotton', { dash: 0.006, gap: 0.0045 }));
    pieces.push(...stitchPieces([[0.088, -0.043, 0.113], [0.086, -0.132, 0.108]], pal.jacket, 'cotton', { dash: 0.006, gap: 0.0045 }));
    // zip tape and teeth
    pieces.push(piece(new THREE.BoxGeometry(0.016, 0.33, 0.005), pal.jacketDark, 'rib', matrix(0, 0.030, 0.1275, 0, 0, 0)));
    pieces.push(piece(new THREE.BoxGeometry(0.009, 0.34, 0.006), pal.metal, 'metal', matrix(0, 0.028, 0.1305, 0, 0, 0)));
    for (let i = 0; i < 10; i += 1) {
      pieces.push(piece(new THREE.BoxGeometry(0.011, 0.004, 0.004), 0xb9c0c8, 'metal', matrix(0, -0.110 + i * 0.030, 0.133, 0, 0, 0)));
    }
    pieces.push(piece(new THREE.BoxGeometry(0.010, 0.020, 0.004), 0xd9dee4, 'metal', matrix(0, 0.058, 0.136, 0.12, 0, 0)));
  } else if (kind === 'swim') {
    // a swimmer wears skin. A rash guard or tank covers the torso when the
    // outfit asks for one; otherwise the shape is the body itself.
    if (pal.swimTop) {
      pieces.push(piece(loftY(offset(sections.slice(2), 0.006, 0.004), 24, { capTop: false, capBottom: false }), pal.swimTop, 'cloth'));
      for (const sx of [-1, 1]) {
        pieces.push(piece(new THREE.BoxGeometry(0.008, 0.09, 0.004), pal.swimTop, 'cloth',
          matrix(sx * 0.062, 0.100, 0.098, 0, 0, 0)));
      }
    }
  }
  return pieces;
}

function lapel(sx, pal) {
  const g = new THREE.BufferGeometry();
  const v = [
    [0.000, 0.196, 0.086], [0.070, 0.196, 0.060], [0.088, 0.120, 0.070],
    [0.000, 0.196, 0.086], [0.088, 0.120, 0.070], [0.030, 0.040, 0.108],
  ].map(([x, y, z]) => new THREE.Vector3(x * sx, y, z));
  g.setFromPoints(v);
  g.computeVertexNormals();
  return g;
}

function offset(sections, grow, depthGrow) {
  return sections.map((s) => ({
    ...s,
    rx: s.rx + grow,
    front: s.front + depthGrow,
    back: s.back + depthGrow,
  }));
}

export function sphere(sx, sy, sz, w = 14, h = 10) {
  const a = simpleGeometry ? segsFor(w) : w;
  const b = simpleGeometry ? segsFor(h) : h;
  return new THREE.SphereGeometry(1, a, b).scale(sx, sy, sz);
}

/** Roll the ends of a lofted shell inward: hems, cuffs and collars gain a
 *  visible cloth edge instead of ending as a zero-thickness sheet. */
function rolled(sections, { low = 0.0045, high = 0 } = {}) {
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

/** Raised stitch dashes along a 3D path. Used on hems, flies and pockets. */
function stitchPieces(pts, color, surface = 'cotton', { r = 0.0012, dash = 0.006, gap = 0.004, y = 0 } = {}) {
  const out = [];
  if (simpleGeometry) return out;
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
      out.push(piece(new THREE.BoxGeometry(1, 1, 1), color, surface, m));
    }
  }
  return out;
}

/** Points on the curved front of a profile at x(y), pushed out by offset. */
function frontPoints(sections, xAt, y0, y1, offset, steps = 7) {
  const out = [];
  for (let i = 0; i <= steps; i += 1) {
    const y = y0 + (y1 - y0) * (i / steps);
    const x = xAt(y);
    let j = 0;
    while (j < sections.length - 2 && y > sections[j + 1].y) j += 1;
    const a = sections[j];
    const b = sections[Math.min(sections.length - 1, j + 1)];
    const t = Math.max(0, Math.min(1, (y - a.y) / ((b.y - a.y) || 1)));
    const rx = a.rx + (b.rx - a.rx) * t;
    const front = (a.front ?? a.rx) + ((b.front ?? b.rx) - (a.front ?? a.rx)) * t;
    const back = (a.back ?? a.rx) + ((b.back ?? b.rx) - (a.back ?? a.rx)) * t;
    const bow = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.03, rx)) ** 2));
    out.push([x, y, front * bow + offset]);
  }
  return out;
}

/** A rolled band around an arm/leg/torso section stack. */
function bandAround(sections, { y0, y1, grow = 0.016, seg = 20, low = 0.004, high = 0.003 } = {}) {
  const sg = sections.filter((s) => s.y >= y0 - 1e-5 && s.y <= y1 + 1e-5);
  let secs = sg.length >= 2 ? sg : [
    { ...sections[0], y: y0 }, { ...sections[sections.length - 1], y: y1 },
  ];
  if (secs.length === 2 && y1 < y0) secs = [secs[1], secs[0]];
  secs = offset(secs, grow, grow);
  return loftY(rolled(secs, { low, high }), segsFor(seg), { capTop: false, capBottom: false });
}

function buildPelvis(style, pal, kind) {
  const sections = [
    { y: -0.140, rx: 0.116, front: 0.078, back: 0.084 },
    { y: -0.110, rx: 0.130, front: 0.085, back: 0.094 },
    { y: -0.060, rx: 0.144 * style.hip, front: 0.091, back: 0.100 },
    { y: 0.000, rx: 0.149 * style.hip, front: 0.094, back: 0.098 },
    { y: 0.060, rx: 0.143, front: 0.095, back: 0.093 },
    { y: 0.120, rx: 0.130, front: 0.093, back: 0.087 },
  ];
  const pieces = [piece(loftY(sections, 26), pal.skin, 'skin')];

  // glute volumes: the saddle that keeps hips from reading as a cone
  for (const sx of [-1, 1]) {
    pieces.push(piece(sphere(0.062, 0.058, 0.050), pal.skin, 'skin', matrix(sx * 0.058, -0.048, -0.052, 0.1, 0, 0)));
  }

  if (kind === 'swim') {
    // swimwear: a brief that follows the hips instead of a trouser waist
    pieces.push(piece(loftY(offset(sections.slice(0, 4), 0.008, 0.004), 22, { capBottom: false }), pal.swimBottom || pal.trouser, 'cloth'));
    // the loft's own top ring is the waistband; a separate torus floated free of
    // the hips on shorter bodies, so the trunks are a single shell.
    pieces.push(piece(new THREE.TorusGeometry(0.150, 0.010, 6, 24), pal.swimBottom || pal.trouser, 'cloth',
      matrix(0, 0.026, 0, Math.PI / 2, 0, 0, 1, 0.66, 1)));
  } else if (kind === 'a' || kind === 'shirt' || kind === 'hoodie') {
    pieces.push(piece(loftY(offset(sections, 0.012, 0.006), 26), pal.trouser, 'denim'));
    pieces.push(piece(new THREE.TorusGeometry(0.150, 0.010, 6, 28), pal.leather, 'leather',
      matrix(0, 0.118, 0, Math.PI / 2, 0, 0, 1, 0.68, 1)));
    pieces.push(piece(new THREE.BoxGeometry(0.036, 0.026, 0.010), pal.metal, 'metal',
      matrix(0, 0.116, 0.094, 0, 0, 0)));
  } else if (kind === 'b') {
    pieces.push(piece(loftY(offset(sections, 0.016, 0.010), 26), pal.trouser, 'denim'));
    pieces.push(piece(loftY([
      { y: 0.100, rx: 0.132, front: 0.098, back: 0.092 },
      { y: 0.140, rx: 0.128, front: 0.096, back: 0.090 },
    ], 26), pal.leather, 'leather'));
    pieces.push(piece(new THREE.BoxGeometry(0.050, 0.032, 0.012), pal.metal, 'metal',
      matrix(0, 0.120, 0.098, 0, 0, 0)));
  } else {
    pieces.push(piece(loftY(offset(sections, 0.020, 0.012), 28), pal.trouser, 'denim'));
    pieces.push(piece(new THREE.TorusGeometry(0.152, 0.013, 8, 30), pal.leather, 'leather',
      matrix(0, 0.120, 0, Math.PI / 2, 0, 0, 1, 0.66, 1)));
    pieces.push(piece(new THREE.BoxGeometry(0.044, 0.030, 0.012), pal.metal, 'metal',
      matrix(0, 0.118, 0.100, 0, 0, 0)));
    pieces.push(piece(new THREE.BoxGeometry(0.030, 0.010, 0.004), pal.trouserDark, 'denim',
      matrix(0, -0.150, 0.086, 0, 0, 0)));
    // trouser seams down the outside of the hips
    for (const sx of [-1, 1]) {
      pieces.push(piece(new THREE.BoxGeometry(0.004, 0.20, 0.004), pal.trouserDark, 'denim',
        matrix(sx * 0.146, -0.020, 0.010, 0, 0, 0)));
    }
  }
  if (kind !== 'swim') {
    const deep = kind === 'b' || kind === 'c';
    const zf = deep ? 0.105 : 0.100;
    // fly seam, topstitch, waistband button and belt loops
    pieces.push(...stitchPieces([[-0.038, 0.088, zf - 0.004], [-0.032, -0.010, zf - 0.004], [-0.018, -0.052, zf - 0.016], [0.004, -0.070, zf - 0.028]],
      pal.trouserDark, 'denim', { dash: 0.007, gap: 0.005 }));
    pieces.push(...stitchPieces([[0.000, 0.090, zf], [0.000, -0.092, zf - 0.026]], pal.trouserDark, 'denim', { dash: 0.007, gap: 0.005 }));
    pieces.push(piece(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 12), pal.metal, 'metal',
      matrix(0.018, 0.096, zf + 0.002, Math.PI / 2, 0, 0)));
    for (const sx of [-1, 0, 1]) {
      const x = sx * 0.072;
      const z = sx === 0 ? -0.093 : 0.086;
      pieces.push(piece(new THREE.BoxGeometry(0.012, 0.046, 0.006), pal.trouserDark, 'denim',
        matrix(x, 0.106, z, sx === 0 ? 0 : sx * 0.5, 0, 0)));
      pieces.push(piece(new THREE.BoxGeometry(0.010, 0.040, 0.005), pal.leather, 'leather',
        matrix(sx * 0.138, 0.104, 0.004, 0, sx * 1.2, 0)));
    }
    // front pocket arcs with rivets
    for (const sx of [-1, 1]) {
      pieces.push(...stitchPieces([
        [sx * 0.068, 0.080, 0.094], [sx * 0.086, 0.056, 0.089], [sx * 0.104, 0.026, 0.080], [sx * 0.124, 0.004, 0.066],
      ], pal.trouserDark, 'denim', { dash: 0.006, gap: 0.0045 }));
      pieces.push(piece(sphere(0.006, 0.006, 0.004, 8, 6), pal.metal, 'metal', matrix(sx * 0.072, 0.082, 0.096)));
      pieces.push(piece(sphere(0.006, 0.006, 0.004, 8, 6), pal.metal, 'metal', matrix(sx * 0.122, 0.006, 0.070)));
    }
    // back patch pockets with stitched outlines
    for (const sx of [-1, 1]) {
      pieces.push(piece(new RoundedBoxGeometry(0.082, 0.070, 0.008, 2, 0.006), pal.trouser, 'denim',
        matrix(sx * 0.072, 0.012, -0.097, 0.08, sx * 0.16, 0)));
      pieces.push(...stitchPieces([
        [sx * 0.070, 0.052, -0.101], [sx * 0.114, 0.028, -0.098], [sx * 0.110, -0.026, -0.093], [sx * 0.072, -0.032, -0.091], [sx * 0.032, -0.024, -0.090], [sx * 0.030, 0.030, -0.096], [sx * 0.070, 0.052, -0.101],
      ], pal.trouserDark, 'denim', { dash: 0.006, gap: 0.0045 }));
    }
  }
  return pieces;
}

/**
 * A buried top section for a sleeve: it sits inside the torso, so the sleeve's
 * open top edge disappears into the body instead of ending as a flat shelf on
 * the shoulder.
 */
function shoulderAnchor(side) {
  return { y: 0.212, rx: 0.020, front: 0.022, back: 0.020, cx: -side * 0.098 };
}

function buildUpperArm(side, style, pal, kind) {
  const g = style.limb;
  const sections = [
    { y: 0.198, rx: 0.030, front: 0.033, back: 0.030, cx: -side * 0.076 },
    { y: 0.184, rx: 0.047 * g, front: 0.053 * g, back: 0.049 * g, cx: -side * 0.056 },
    { y: 0.166, rx: 0.057 * g, front: 0.065 * g, back: 0.060 * g, cx: -side * 0.030 },
    { y: 0.142, rx: 0.059 * g, front: 0.067 * g, back: 0.063 * g, cx: -side * 0.012 },
    { y: 0.110, rx: 0.056 * g, front: 0.067 * g, back: 0.060 * g },
    { y: 0.064, rx: 0.051 * g, front: 0.062 * g, back: 0.056 * g },
    { y: 0.008, rx: 0.047 * g, front: 0.053 * g, back: 0.050 * g },
    { y: -0.060, rx: 0.044 * g, front: 0.047 * g, back: 0.050 * g },
    { y: -0.120, rx: 0.040 * g, front: 0.041 * g, back: 0.043 * g },
    { y: -0.150, rx: 0.034 * g, front: 0.035 * g, back: 0.036 * g },
    { y: -0.164, rx: 0.012, front: 0.013, back: 0.012 },
  ];
  const pieces = [piece(loftY(sections, 24), pal.skin, 'skin')];
  const hemBand = (base, y0, y1, grow, color, surface, seg = 20) => {
    const sorted = [...base].sort((a, b) => a.y - b.y);
    const sample = (y) => {
      let j = 0;
      while (j < sorted.length - 2 && y > sorted[j + 1].y) j += 1;
      const a = sorted[j];
      const b = sorted[Math.min(sorted.length - 1, j + 1)];
      const t = Math.max(0, Math.min(1, (y - a.y) / ((b.y - a.y) || 1)));
      return {
        y,
        rx: a.rx + (b.rx - a.rx) * t,
        front: (a.front ?? a.rx) + ((b.front ?? b.rx) - (a.front ?? a.rx)) * t,
        back: (a.back ?? a.rx) + ((b.back ?? b.rx) - (a.back ?? a.rx)) * t,
        cx: (a.cx ?? 0) + ((b.cx ?? 0) - (a.cx ?? 0)) * t,
      };
    };
    const band = offset([sample(y0), sample(y1)], grow, grow);
    return piece(loftY(rolled(band, { low: 0.004, high: 0.003 }), segsFor(seg), { capTop: false, capBottom: false }), color, surface);
  };

  if (kind === 'a') {
    const sleeve = [shoulderAnchor(side), ...sections.slice(0, 7).map((s) => {
      // the sleeve hugs the deltoid at the shoulder and stands off further down,
      // so the seam follows the arm instead of building a shoulder pad
      const g2 = 0.003 + 0.010 * Math.min(1, Math.max(0, (0.19 - s.y) / 0.10));
      return { ...s, rx: s.rx + g2, front: s.front + g2 * 0.8, back: s.back + g2 * 0.8 };
    })];
    pieces.push(piece(loftY(rolled(sleeve, { low: 0.0045 }), segsFor(24), { capTop: false, capBottom: false }), pal.shirt, 'cotton'));
    pieces.push(hemBand(sleeve, 0.000, 0.026, 0.011, pal.shirtDark, 'rib', 20));
    pieces.push(...stitchPieces([[-0.026, 0.004, 0.068], [0.026, 0.004, 0.068]], pal.shirt, 'cotton', { dash: 0.005, gap: 0.0035 }));
  } else if (kind === 'b') {
    const sleeve = [shoulderAnchor(side), ...sections.map((s) => {
      const g2 = 0.005 + 0.014 * Math.min(1, Math.max(0, (0.19 - s.y) / 0.10));
      return { ...s, rx: s.rx + g2, front: s.front + g2, back: s.back + g2 };
    })];
    const body = sleeve.slice(0, 10);
    pieces.push(piece(loftY(rolled(body, { low: 0.005 }), segsFor(24), { capTop: false, capBottom: false }), pal.jacket, 'nylon'));
    pieces.push(hemBand(body, -0.166, -0.138, 0.014, pal.jacketDark, 'rib', 20));
    pieces.push(...stitchPieces([[side * 0.020, 0.060, 0.060], [side * 0.010, -0.070, 0.052]], pal.jacketDark, 'cotton', { dash: 0.006, gap: 0.0045 }));
  } else if (kind === 'shirt') {
    const sleeve = [shoulderAnchor(side), ...sections.slice(0, 9).map((s) => {
      const g2 = 0.004 + 0.010 * Math.min(1, Math.max(0, (0.19 - s.y) / 0.10));
      return { ...s, rx: s.rx + g2, front: s.front + g2 * 0.9, back: s.back + g2 * 0.9 };
    })];
    pieces.push(piece(loftY(rolled(sleeve, { low: 0.004 }), segsFor(22), { capTop: false, capBottom: false }), pal.shirt, 'cotton'));
    pieces.push(hemBand(sleeve, -0.134, -0.102, 0.012, pal.shirtDark, 'cotton', 20));
    pieces.push(piece(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 8), pal.shirtDark, 'cotton', matrix(0, -0.120, 0.047, Math.PI / 2, 0, 0)));
  } else if (kind === 'c' || kind === 'hoodie') {
    const coat = kind === 'c';
    const long = sections.slice(0, 10);
    const sleeve = [shoulderAnchor(side), ...long.map((s) => {
      const g2 = coat ? 0.006 + 0.017 * Math.min(1, Math.max(0, (0.19 - s.y) / 0.10))
        : 0.006 + 0.016 * Math.min(1, Math.max(0, (0.19 - s.y) / 0.10));
      return { ...s, rx: s.rx + g2, front: s.front + g2, back: s.back + g2 };
    })];
    const body = sleeve.slice(0, 10);
    pieces.push(piece(loftY(rolled(body, { low: 0.0045 }), segsFor(coat ? 26 : 24), { capTop: false, capBottom: false }),
      coat ? pal.coat : pal.jacket, coat ? 'nylon' : 'fleece'));
    pieces.push(hemBand(body, -0.164, -0.132, 0.015, coat ? pal.coatDark : pal.jacketDark, coat ? 'nylon' : 'rib', 20));
    if (coat) {
      for (let i = 0; i < 3; i += 1) {
        pieces.push(piece(new THREE.TorusGeometry(0.054 - i * 0.003, 0.0045, 6, 20), pal.coatDark, 'nylon',
          matrix(0, -0.020 - i * 0.030, 0, Math.PI / 2 + 0.05 * i, 0, 0, 1, 0.9, 1)));
      }
      pieces.push(piece(new THREE.CylinderGeometry(0.005, 0.005, 0.004, 8), pal.metal, 'metal', matrix(0, -0.146, 0.045, Math.PI / 2, 0, 0)));
    } else {
      pieces.push(...stitchPieces([[side * 0.020, 0.070, 0.062], [side * 0.010, -0.080, 0.052]], pal.jacketDark, 'cotton', { dash: 0.006, gap: 0.0045 }));
    }
  }
  return pieces;
}

function buildLowerArm(side, style, pal, kind) {
  const g = style.limb;
  const sections = [
    { y: 0.158, rx: 0.013, front: 0.014, back: 0.013 },
    { y: 0.150, rx: 0.045 * g, front: 0.048 * g, back: 0.046 * g },
    { y: 0.128, rx: 0.055 * g, front: 0.060 * g, back: 0.056 * g },
    { y: 0.096, rx: 0.053 * g, front: 0.058 * g, back: 0.053 * g },
    { y: 0.050, rx: 0.046 * g, front: 0.050 * g, back: 0.046 * g },
    { y: 0.000, rx: 0.039 * g, front: 0.043 * g, back: 0.040 * g },
    { y: -0.062, rx: 0.032 * g, front: 0.035 * g, back: 0.032 * g },
    { y: -0.120, rx: 0.028 * g, front: 0.030 * g, back: 0.028 * g },
    { y: -0.150, rx: 0.026 * g, front: 0.029 * g, back: 0.027 * g },
  ];
  const pieces = [piece(loftY(sections, 22), pal.skin, 'skin')];
  // long sleeves continue over the forearm as a separate shell with a real cuff
  if (kind === 'b' || kind === 'c' || kind === 'shirt' || kind === 'hoodie') {
    const coat = kind === 'c';
    const grow = coat ? 0.013 : kind === 'b' ? 0.010 : 0.008;
    const color = kind === 'b' || kind === 'hoodie' ? pal.jacket : kind === 'shirt' ? pal.shirt : pal.coat;
    const surface = kind === 'hoodie' ? 'fleece' : kind === 'b' ? 'nylon' : kind === 'shirt' ? 'cotton' : 'nylon';
    const fore = offset(sections.slice(1), grow, grow * 0.8);
    pieces.push(piece(loftY(rolled(fore, { low: 0.0038 }), segsFor(20), { capTop: false, capBottom: false }), color, surface));
    const cuffColor = kind === 'shirt' ? pal.shirtDark : kind === 'b' || kind === 'hoodie' ? pal.jacketDark : pal.coatDark;
    const cuffSurface = kind === 'shirt' ? 'cotton' : kind === 'b' || kind === 'hoodie' ? 'rib' : 'nylon';
    const cuffSecs = offset(sections.slice(6), grow + 0.008, (grow + 0.008) * 0.85);
    pieces.push(piece(loftY(rolled(cuffSecs, { low: 0.0035, high: 0.003 }), segsFor(18), { capTop: false, capBottom: false }), cuffColor, cuffSurface));
    if (kind === 'shirt' || coat) {
      pieces.push(piece(new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 8), pal.metal, 'metal', matrix(0, -0.120, 0.035, Math.PI / 2, 0, 0)));
    }
    pieces.push(...stitchPieces([[-0.024, -0.136, 0.034], [0.024, -0.136, 0.034]], cuffColor, 'cotton', { dash: 0.005, gap: 0.0035 }));
  }
  const wristY = -0.150;
  // palm: wider than the wrist, deeper at the knuckles, thinner at the edge
  const palm = [
    { y: wristY - 0.004, rx: 0.030, front: 0.024, back: 0.020 },
    { y: wristY - 0.026, rx: 0.040, front: 0.028, back: 0.021 },
    { y: wristY - 0.050, rx: 0.045, front: 0.030, back: 0.020 },
    { y: wristY - 0.070, rx: 0.044, front: 0.028, back: 0.018 },
    { y: wristY - 0.082, rx: 0.038, front: 0.024, back: 0.015 },
  ];
  pieces.push(piece(loftY(palm, 18), pal.skin, 'skin'));
  const knuckle = new THREE.SphereGeometry(1, 8, 6);
  const fingerX = [-0.034, -0.0115, 0.0115, 0.034];
  const lengths = [0.072, 0.084, 0.079, 0.062];
  for (let i = 0; i < 4; i += 1) {
    const len = lengths[i];
    const curl = 0.012 + i * 0.001;
    const finger = loftY([
      { y: 0, rx: 0.0084, front: 0.0094, back: 0.0084, cz: 0.004 },
      { y: -len * 0.36, rx: 0.0080, front: 0.0088, back: 0.0080, cz: 0.006 },
      { y: -len * 0.70, rx: 0.0074, front: 0.0078, back: 0.0074, cz: 0.010 },
      { y: -len * 0.92, rx: 0.0060, front: 0.0064, back: 0.0060, cz: 0.018 },
      { y: -len, rx: 0.0040, front: 0.0044, back: 0.0040, cz: 0.024 + curl },
    ], 8);
    pieces.push(piece(finger, pal.skin, 'skin', matrix(fingerX[i], wristY - 0.080, 0, -0.02, 0, (i - 1.5) * 0.055)));
    pieces.push(piece(knuckle, pal.skin, 'skin',
      matrix(fingerX[i], wristY - 0.077, 0.011, 0, 0, 0, 0.0096, 0.0086, 0.0096)));
  }
  // thumb: two segments at an angle, not a fifth finger
  const thumb = loftY([
    { y: 0, rx: 0.0125, front: 0.0125, back: 0.0125 },
    { y: -0.030, rx: 0.0110, front: 0.0112, back: 0.0110 },
    { y: -0.058, rx: 0.0082, front: 0.0086, back: 0.0082 },
  ], 8);
  pieces.push(piece(thumb, pal.skin, 'skin', matrix(-side * 0.036, wristY - 0.030, 0.020, 0.5, 0, -side * 0.55)));
  // thenar pad
  pieces.push(piece(sphere(0.017, 0.024, 0.016), pal.skin, 'skin',
    matrix(-side * 0.026, wristY - 0.042, 0.018, 0, 0, 0)));
  return pieces;
}

function buildThigh(side, style, pal, kind) {
  const g = style.limb;
  const sections = [
    { y: 0.272, rx: 0.008, front: 0.010, back: 0.010, cx: -side * 0.044 },
    { y: 0.254, rx: 0.030, front: 0.034, back: 0.032, cx: -side * 0.040 },
    { y: 0.236, rx: 0.052, front: 0.058, back: 0.056, cx: -side * 0.034 },
    { y: 0.214, rx: 0.074 * g, front: 0.080 * g, back: 0.078 * g, cx: -side * 0.026 },
    { y: 0.180, rx: 0.076 * g, front: 0.086 * g, back: 0.080 * g, cx: -side * 0.030 },
    { y: 0.130, rx: 0.078 * g, front: 0.090 * g, back: 0.082 * g, cx: -side * 0.020 },
    { y: 0.070, rx: 0.075 * g, front: 0.086 * g, back: 0.076 * g, cx: -side * 0.008 },
    { y: 0.010, rx: 0.068 * g, front: 0.076 * g, back: 0.068 * g },
    { y: -0.060, rx: 0.058 * g, front: 0.063 * g, back: 0.060 * g },
    { y: -0.140, rx: 0.050 * g, front: 0.053 * g, back: 0.053 * g },
    { y: -0.192, rx: 0.046 * g, front: 0.048 * g, back: 0.048 * g },
    { y: -0.208, rx: 0.041 * g, front: 0.043 * g, back: 0.043 * g },
    // the thigh sinks past the knee and covers the shin's top ring: without this
    // the shin's wide, sky-facing collar showed as a pale band across every knee
    { y: -0.228, rx: 0.049 * g, front: 0.052 * g, back: 0.050 * g },
    { y: -0.250, rx: 0.045 * g, front: 0.047 * g, back: 0.047 * g },
  ];
  const pieces = [piece(loftY(sections, 24, { capBottom: false }), pal.skin, 'skin')];
  const trouserGrow = kind === 'c' ? 0.014 : kind === 'b' ? 0.012 : 0.009;
  const cloth = sections.map((s, i) => (i > 2
    ? { ...s, rx: s.rx + trouserGrow, front: s.front + trouserGrow, back: s.back + trouserGrow }
    : s));
  if (kind === 'swim') {
    // shorts stop above the knee; the rest of the leg is skin. Rolled hem.
    const shorts = rolled(cloth.slice(2, 6), { low: 0.0045 });
    pieces.push(piece(loftY(shorts, segsFor(22), { capBottom: false }), pal.swimBottom || pal.trouser, 'nylon'));
    pieces.push(...stitchPieces([[side * 0.055, -0.123, 0.045], [side * 0.0, -0.118, 0.078], [-side * 0.052, -0.123, 0.045]],
      pal.trouserDark || pal.trouser, 'cotton', { dash: 0.006, gap: 0.004 }));
  } else {
    // the trouser stops at the knee even though the skin loft now runs past it
    const legShell = rolled(cloth.slice(2, cloth.length - 2), { low: 0.0045, high: 0.002 });
    pieces.push(piece(loftY(legShell, segsFor(24), { capBottom: false }), pal.trouser, 'denim'));
    // double outseam stitch down the outside of the leg and a knee crease
    pieces.push(...stitchPieces([[side * 0.084, 0.150, 0.010], [side * 0.088, 0.020, 0.006], [side * 0.076, -0.150, 0.004]],
      pal.trouserDark, 'denim', { dash: 0.009, gap: 0.006 }));
    pieces.push(piece(new THREE.TorusGeometry(0.060, 0.004, 6, 18), pal.trouserDark, 'denim',
      matrix(0, -0.150, 0.004, Math.PI / 2, 0, 0, 1, 0.86, 1)));
  }
  if (kind === 'c') {
    pieces.push(piece(new THREE.BoxGeometry(0.003, 0.30, 0.003), pal.trouserDark, 'denim',
      matrix(side * 0.062, -0.020, 0.030, 0, 0, side * 0.04)));
    pieces.push(piece(new THREE.BoxGeometry(0.05, 0.004, 0.004), pal.trouserDark, 'denim',
      matrix(0, -0.150, 0.062, 0.10, 0, 0.06)));
  }
  return pieces;
}

function buildShin(style, pal, kind) {
  const g = style.limb;
  const sections = [
    { y: 0.220, rx: 0.010, front: 0.012, back: 0.011 },
    { y: 0.210, rx: 0.044 * g, front: 0.048 * g, back: 0.046 * g },
    { y: 0.190, rx: 0.056 * g, front: 0.062 * g, back: 0.058 * g },
    { y: 0.160, rx: 0.062 * g, front: 0.070 * g, back: 0.064 * g },
    { y: 0.120, rx: 0.066 * g, front: 0.070 * g, back: 0.076 * g },
    { y: 0.060, rx: 0.058 * g, front: 0.060 * g, back: 0.066 * g },
    { y: 0.000, rx: 0.048 * g, front: 0.050 * g, back: 0.052 * g },
    { y: -0.070, rx: 0.038 * g, front: 0.040 * g, back: 0.040 * g },
    { y: -0.125, rx: 0.034 * g, front: 0.036 * g, back: 0.035 * g },
    { y: -0.152, rx: 0.033 * g, front: 0.035 * g, back: 0.034 * g },
  ];
  const pieces = [piece(loftY(sections, 22, { capTop: false }), pal.skin, 'skin')];
  const trouserGrow = kind === 'c' ? 0.014 : kind === 'b' ? 0.012 : 0.009;
  const cloth = sections.slice(0, 9).map((s, i) => (i > 1
    ? { ...s, rx: s.rx + trouserGrow, front: s.front + trouserGrow, back: s.back + trouserGrow }
    : s));
  if (kind !== 'swim') {
    pieces.push(piece(loftY(rolled(cloth, { low: 0.0045, high: 0.002 }), segsFor(22), { capTop: false, capBottom: false }), pal.trouser, 'denim'));
    // stacked ankle cuff with stitched hem boxes
    pieces.push(piece(loftY(rolled(offset([
      { y: -0.142, rx: 0.041, front: 0.043, back: 0.042 },
      { y: -0.118, rx: 0.042, front: 0.044, back: 0.043 },
    ], 0.007, 0.007), { low: 0.003, high: 0.003 }), segsFor(20), { capTop: false, capBottom: false }), pal.trouserDark, 'denim'));
    pieces.push(...stitchPieces([[0.034, -0.135, 0.028], [0.034, -0.105, 0.036]], pal.trouser, 'denim', { dash: 0.006, gap: 0.004 }));
    pieces.push(...stitchPieces([[-0.099, 0.120, 0.004], [-0.085, 0.000, 0.003], [-0.070, -0.115, 0.004]], pal.trouserDark, 'denim', { dash: 0.009, gap: 0.006 }));
  }

  if (kind === 'swim') {
    // bare foot with a flip-flop: a thin sole, a strap and the foot itself
    pieces.push(piece(loftZ([
      { z: -0.086, halfW: 0.034, bottom: -0.196, top: -0.168, round: 0.8 },
      { z: -0.020, halfW: 0.046, bottom: -0.196, top: -0.166, round: 0.85 },
      { z: 0.060, halfW: 0.048, bottom: -0.196, top: -0.162, round: 0.8 },
      { z: 0.130, halfW: 0.044, bottom: -0.196, top: -0.158, round: 0.75 },
      { z: 0.176, halfW: 0.028, bottom: -0.196, top: -0.164, round: 0.7 },
    ], 16), pal.skin, 'skin', matrix(0, 0.018, 0)));
    pieces.push(piece(loftZ([
      { z: -0.088, halfW: 0.036, bottom: -0.202, top: -0.196, round: 0.8 },
      { z: 0.000, halfW: 0.050, bottom: -0.202, top: -0.196, round: 0.85 },
      { z: 0.100, halfW: 0.050, bottom: -0.202, top: -0.196, round: 0.8 },
      { z: 0.180, halfW: 0.030, bottom: -0.202, top: -0.196, round: 0.7 },
    ], 14), pal.swimBottom || pal.trouser, 'rubber', matrix(0, 0.018, 0)));
    pieces.push(piece(new THREE.BoxGeometry(0.084, 0.010, 0.016), pal.swimBottom || pal.trouser, 'rubber',
      matrix(0, 0.036, 0.030, 0.12, 0, 0)));
    return pieces;
  }

  // shoe: a proper last along Z, wide at the ball, narrow at the heel
  const chunky = kind === 'b' ? 1.10 : 1.0;
  const shoeTop = -0.150;
  const last = [
    { z: -0.088, halfW: 0.036 * chunky, bottom: -0.196, top: -0.120, round: 0.85 },
    { z: -0.062, halfW: 0.044 * chunky, bottom: -0.198, top: -0.098, round: 0.80 },
    { z: -0.020, halfW: 0.048 * chunky, bottom: -0.198, top: -0.086, round: 0.78 },
    { z: 0.030, halfW: 0.050 * chunky, bottom: -0.198, top: -0.088, round: 0.76 },
    { z: 0.082, halfW: 0.052 * chunky, bottom: -0.198, top: -0.094, round: 0.74 },
    { z: 0.126, halfW: 0.050 * chunky, bottom: -0.197, top: -0.100, round: 0.72 },
    { z: 0.160, halfW: 0.042 * chunky, bottom: -0.197, top: -0.110, round: 0.70 },
    { z: 0.184, halfW: 0.028 * chunky, bottom: -0.196, top: -0.122, round: 0.68 },
  ];
  pieces.push(piece(loftZ(last, 20), pal.leather, 'leather', matrix(0, 0.018, 0)));

  // sole: same outline, shallower, in a different material
  const sole = last.map((s) => ({ ...s, bottom: -0.202, top: -0.176 }));
  pieces.push(piece(loftZ(sole, 20), pal.sole, 'sole', matrix(0, 0.018, 0)));

  if (kind === 'c') {
    // welt, laces, heel counter and a stitched toe cap
    pieces.push(piece(loftZ(last.map((s) => ({ ...s, bottom: -0.180, top: -0.174 })), 20),
      pal.leather, 'leather', matrix(0, 0.018, 0)));
    for (let i = 0; i < 4; i += 1) {
      pieces.push(piece(new THREE.BoxGeometry(0.048, 0.004, 0.004), pal.sole, 'cloth',
        matrix(0, 0.034 - i * 0.004, 0.010 + i * 0.026, 0.25, 0, 0)));
    }
    pieces.push(piece(loftZ([
      { z: -0.092, halfW: 0.038, bottom: -0.150, top: -0.104, round: 0.8 },
      { z: -0.060, halfW: 0.042, bottom: -0.150, top: -0.100, round: 0.8 },
    ], 14), pal.leather, 'leather', matrix(0, 0.018, 0)));
  } else if (kind === 'b') {
    pieces.push(piece(new THREE.BoxGeometry(0.006, 0.012, 0.14), pal.sole, 'sole',
      matrix(-0.050, 0.022, 0.03, 0, 0, 0.05)));
    pieces.push(piece(new THREE.BoxGeometry(0.006, 0.012, 0.14), pal.sole, 'sole',
      matrix(0.050, 0.022, 0.03, 0, 0, -0.05)));
  }
  // laces, tongue and a stitched toe cap on every shoe
  pieces.push(piece(new THREE.BoxGeometry(0.040, 0.006, 0.070), pal.leather, 'leather',
    matrix(0, -0.062, 0.050, 0.14, 0, 0)));
  for (let i = 0; i < 4; i += 1) {
    const z = 0.018 + i * 0.024;
    const y = -0.060 - z * 0.10;
    pieces.push(piece(new THREE.BoxGeometry(0.042, 0.0035, 0.0035), pal.sole, 'cotton',
      matrix(0, y + 0.020, z, 0.28 + i * 0.04, 0, 0)));
  }
  pieces.push(...stitchPieces([[-0.040, -0.052, 0.118], [0.0, -0.045, 0.132], [0.040, -0.052, 0.118]], pal.leather, 'cotton', { dash: 0.005, gap: 0.004 }));
  pieces.push(...stitchPieces([[-0.036, 0.030, -0.070], [0.036, 0.030, -0.070]], pal.leather, 'cotton', { dash: 0.005, gap: 0.004 }));
  return pieces;
}

/* ---------------------------------------------------------------- head + face */

const FACE_TEXTURE_CACHE = new Map();

/**
 * Painted face, drawn into a canvas and mapped onto the front of the head.
 *
 * This is the biggest single difference between these prototypes and the current
 * characters: eyes, brows, lips, nostrils and skin shading are drawn as skin
 * detail rather than stuck on as geometry, which is how a real character's face
 * gets its softness. Geometry still provides the planes (brow, cheek, jaw, nose
 * bridge), so the painting follows the form instead of floating in front of it.
 */
// One material per painted face instead of one per citizen: 145 heads sharing
// thirty materials keeps the state changes (and the shader variants) down.
const faceMaterials = new Map();

// A phone draws the same painted faces at a quarter of the pixels, so the crowd
// set can be smaller there without anyone seeing the difference.
let crowdFaceSize = 0;
export function setCrowdFaceSize(px) {
  crowdFaceSize = px > 0 ? Math.round(px) : 0;
}

function makeFaceTexture(kind, pal, faceKey = null) {
  const key = faceKey || kind;
  if (FACE_TEXTURE_CACHE.has(key)) return FACE_TEXTURE_CACHE.get(key);
  // crowd faces are small because a citizen is read at a few metres; the hero
  // keeps the big one. The water park puts 145 citizens in one level, so the key
  // is quantised (skin, hair tone, face shape family, gender) and 192 px each
  // keeps the whole crowd's face memory in single-digit megabytes.
  const size = faceKey ? (crowdFaceSize || 192) : kind === 'b' ? 512 : 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const skin = `#${new THREE.Color(pal.skin).getHexString()}`;
  const warm = `#${new THREE.Color(pal.skinWarm).getHexString()}`;

  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, size, size);

  // skin variation: soft blotches and a warmer mid-face, so the base is not a
  // flat fill (a flat fill is what makes skin read as plastic)
  for (let i = 0; i < 260; i += 1) {
    const r = size * (0.004 + Math.random() * 0.02);
    ctx.globalAlpha = 0.03 + Math.random() * 0.05;
    ctx.fillStyle = Math.random() > 0.5 ? warm : skin;
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Same projection the head mesh writes into its UVs, so the painted features
  // land on the sculpted ones instead of drifting off the face.
  const SPAN_X = 0.95;
  const SPAN_Y = 1.25;
  const cx = size * 0.5;
  const u = (xn) => size * (0.5 + (xn / SPAN_X) * 0.5);
  const v = (yn) => size * (0.5 - (yn / SPAN_Y) * 0.5);
  const S = (n) => (n / SPAN_X) * 0.5 * size;
  const SY = (n) => (n / SPAN_Y) * 0.5 * size;

  // warm cheeks and a slightly darker jaw
  const cheek = ctx.createRadialGradient(u(-0.18), v(0.11), 0, u(-0.18), v(0.11), S(0.14));
  cheek.addColorStop(0, 'rgba(190,110,92,0.20)');
  cheek.addColorStop(1, 'rgba(190,110,92,0)');
  ctx.fillStyle = cheek;
  ctx.fillRect(0, 0, size, size);
  const cheek2 = ctx.createRadialGradient(u(0.18), v(0.11), 0, u(0.18), v(0.11), S(0.14));
  cheek2.addColorStop(0, 'rgba(190,110,92,0.20)');
  cheek2.addColorStop(1, 'rgba(190,110,92,0)');
  ctx.fillStyle = cheek2;
  ctx.fillRect(0, 0, size, size);

  const jaw = ctx.createLinearGradient(0, v(0.22), 0, v(0.50));
  jaw.addColorStop(0, 'rgba(70,45,32,0)');
  jaw.addColorStop(1, 'rgba(70,45,32,0.12)');
  ctx.fillStyle = jaw;
  ctx.fillRect(0, 0, size, size);

  // forehead highlight
  const fh = ctx.createRadialGradient(u(0), v(0.55), 0, u(0), v(0.55), S(0.55));
  fh.addColorStop(0, 'rgba(255,240,220,0.12)');
  fh.addColorStop(1, 'rgba(255,240,220,0)');
  ctx.fillStyle = fh;
  ctx.fillRect(0, 0, size, size);

  // Baked form shading: the sides of a head fall away from the light and the
  // jaw throws a shadow on the neck. Painters do this by hand; without it a
  // painted face reads as a balloon no matter how good the eyes are.
  for (const sx of [-1, 1]) {
    const side = ctx.createLinearGradient(u(sx * 0.30), 0, u(sx * 0.52), 0);
    side.addColorStop(0, 'rgba(60,38,28,0)');
    side.addColorStop(1, 'rgba(60,38,28,0.30)');
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, size, size);
  }
  const underJaw = ctx.createLinearGradient(0, v(-0.55), 0, v(-0.85));
  underJaw.addColorStop(0, 'rgba(52,32,22,0)');
  underJaw.addColorStop(1, 'rgba(52,32,22,0.35)');
  ctx.fillStyle = underJaw;
  ctx.fillRect(0, 0, size, size);
  // temples and the hollow under the cheekbone
  for (const sx of [-1, 1]) {
    const hollow = ctx.createRadialGradient(u(sx * 0.34), v(-0.06), 0, u(sx * 0.34), v(-0.06), S(0.30));
    hollow.addColorStop(0, 'rgba(70,45,32,0.14)');
    hollow.addColorStop(1, 'rgba(70,45,32,0)');
    ctx.fillStyle = hollow;
    ctx.fillRect(0, 0, size, size);
  }

  const eyeY = v(0.10);
  const eyeX = S(0.30);
  const eyeW = S(0.132);
  const eyeH = SY(0.058);

  for (const sx of [-1, 1]) {
    const ex = cx + sx * eyeX;
    // socket shadow
    const socket = ctx.createRadialGradient(ex, eyeY, 0, ex, eyeY, eyeW * 1.15);
    socket.addColorStop(0, 'rgba(60,38,28,0.22)');
    socket.addColorStop(1, 'rgba(60,38,28,0)');
    ctx.fillStyle = socket;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeW * 1.2, eyeH * 1.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // sclera: an almond, not an oval
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex - eyeW, eyeY + eyeH * 0.1);
    ctx.quadraticCurveTo(ex - eyeW * 0.4, eyeY - eyeH * 1.25, ex + eyeW * 0.15, eyeY - eyeH * 0.85);
    ctx.quadraticCurveTo(ex + eyeW * 0.75, eyeY - eyeH * 0.55, ex + eyeW, eyeY + eyeH * 0.15);
    ctx.quadraticCurveTo(ex + eyeW * 0.45, eyeY + eyeH * 1.05, ex - eyeW * 0.25, eyeY + eyeH * 0.95);
    ctx.quadraticCurveTo(ex - eyeW * 0.75, eyeY + eyeH * 0.85, ex - eyeW, eyeY + eyeH * 0.1);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#efe8dc';
    ctx.fill();

    // iris with a radial gradient and a dark limbal ring
    const irisR = eyeH * (kind === 'b' ? 0.92 : 0.80);
    const gx = ex + sx * eyeW * 0.04;
    const iris = ctx.createRadialGradient(gx, eyeY, irisR * 0.15, gx, eyeY, irisR);
    const irisColor = `#${new THREE.Color(pal.eye).getHexString()}`;
    iris.addColorStop(0, '#20140c');
    iris.addColorStop(0.45, irisColor);
    iris.addColorStop(0.9, '#1a1009');
    iris.addColorStop(1, '#0d0805');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(gx, eyeY, irisR, 0, Math.PI * 2);
    ctx.fill();

    // pupil and the catchlight that makes an eye look wet
    ctx.fillStyle = '#080605';
    ctx.beginPath();
    ctx.arc(gx, eyeY, irisR * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(gx - irisR * 0.30, eyeY - irisR * 0.34, irisR * 0.20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.arc(gx + irisR * 0.28, eyeY + irisR * 0.30, irisR * 0.10, 0, Math.PI * 2);
    ctx.fill();

    // lid shadow across the top of the eye and a soft lower lid
    const lid = ctx.createLinearGradient(0, eyeY - eyeH * 1.1, 0, eyeY - eyeH * 0.1);
    lid.addColorStop(0, 'rgba(40,24,16,0.55)');
    lid.addColorStop(1, 'rgba(40,24,16,0)');
    ctx.fillStyle = lid;
    ctx.fillRect(ex - eyeW, eyeY - eyeH * 1.2, eyeW * 2, eyeH * 1.3);
    ctx.restore();

    // lash line, thicker at the outer corner
    ctx.strokeStyle = kind === 'b' ? '#0d0a08' : '#20150f';
    ctx.lineWidth = S(0.006);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.98, eyeY + eyeH * 0.05);
    ctx.quadraticCurveTo(ex - eyeW * 0.35, eyeY - eyeH * 1.15, ex + eyeW * 0.25, eyeY - eyeH * 0.80);
    ctx.quadraticCurveTo(ex + eyeW * 0.80, eyeY - eyeH * 0.45, ex + eyeW * 1.02, eyeY + eyeH * 0.12);
    ctx.stroke();

    // brow: a tapered arc sitting on the brow ridge
    const browY = eyeY - SY(0.20);
    ctx.strokeStyle = `#${new THREE.Color(pal.brow).getHexString()}`;
    ctx.lineWidth = SY(kind === 'b' ? 0.085 : 0.064);
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.95, browY + SY(0.03));
    ctx.quadraticCurveTo(ex - eyeW * 0.2, browY - SY(0.09), ex + eyeW * 0.82, browY + SY(0.01));
    ctx.stroke();
    ctx.lineWidth = SY(0.045);
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(ex - eyeW * 0.92, browY + SY(0.06));
    ctx.quadraticCurveTo(ex - eyeW * 0.2, browY - SY(0.06), ex + eyeW * 0.78, browY + SY(0.04));
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // nose: side shadows, a tip highlight and two nostrils
  const noseY = v(-0.05);
  for (const sx of [-1, 1]) {
    const shadow = ctx.createRadialGradient(cx + sx * S(0.13), noseY, 0, cx + sx * S(0.13), noseY, S(0.10));
    shadow.addColorStop(0, 'rgba(90,55,38,0.22)');
    shadow.addColorStop(1, 'rgba(90,55,38,0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(cx + sx * S(0.13), noseY, S(0.11), SY(0.22), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tip = ctx.createRadialGradient(cx, noseY + SY(0.05), 0, cx, noseY + SY(0.05), S(0.14));
  tip.addColorStop(0, 'rgba(255,235,215,0.18)');
  tip.addColorStop(1, 'rgba(255,235,215,0)');
  ctx.fillStyle = tip;
  ctx.fillRect(0, 0, size, size);
  for (const sx of [-1, 1]) {
    ctx.fillStyle = 'rgba(48,30,22,0.6)';
    ctx.beginPath();
    ctx.ellipse(cx + sx * S(0.105), noseY + SY(0.09), S(0.045), SY(0.024), sx * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  // lips: a lit upper lip, a fuller lower lip, a dark line between them
  const lipY = v(-0.225);
  const lipW = S(kind === 'b' ? 0.190 : 0.168);
  const lipColor = `#${new THREE.Color(pal.lip).getHexString()}`;
  ctx.fillStyle = lipColor;
  ctx.beginPath();
  ctx.moveTo(cx - lipW, lipY);
  ctx.quadraticCurveTo(cx - lipW * 0.45, lipY - SY(0.070), cx - S(0.035), lipY - SY(0.050));
  ctx.quadraticCurveTo(cx, lipY - SY(0.064), cx + S(0.035), lipY - SY(0.050));
  ctx.quadraticCurveTo(cx + lipW * 0.45, lipY - SY(0.070), cx + lipW, lipY);
  ctx.quadraticCurveTo(cx + lipW * 0.4, lipY + SY(0.042), cx, lipY + SY(0.042));
  ctx.quadraticCurveTo(cx - lipW * 0.4, lipY + SY(0.042), cx - lipW, lipY);
  ctx.fill();

  ctx.fillStyle = lipColor;
  ctx.beginPath();
  ctx.moveTo(cx - lipW * 0.96, lipY + SY(0.012));
  ctx.quadraticCurveTo(cx, lipY + SY(0.170), cx + lipW * 0.96, lipY + SY(0.012));
  ctx.quadraticCurveTo(cx, lipY + SY(0.060), cx - lipW * 0.96, lipY + SY(0.012));
  ctx.fill();

  ctx.strokeStyle = 'rgba(52,26,22,0.7)';
  ctx.lineWidth = SY(0.016);
  ctx.beginPath();
  ctx.moveTo(cx - lipW, lipY);
  ctx.quadraticCurveTo(cx, lipY + SY(0.030), cx + lipW, lipY);
  ctx.stroke();

  // lower lip highlight and the shadow under it
  const lipGloss = ctx.createLinearGradient(0, lipY + SY(0.030), 0, lipY + SY(0.140));
  lipGloss.addColorStop(0, 'rgba(255,235,225,0.24)');
  lipGloss.addColorStop(1, 'rgba(255,235,225,0)');
  ctx.fillStyle = lipGloss;
  ctx.beginPath();
  ctx.ellipse(cx, lipY + SY(0.075), lipW * 0.55, SY(0.045), 0, 0, Math.PI * 2);
  ctx.fill();

  // stubble, only for the detailed prototype
  if (kind === 'c') {
    for (let i = 0; i < 2600; i += 1) {
      const x = cx + (Math.random() - 0.5) * S(1.0);
      const y = v(-0.24) + Math.random() * SY(0.45);
      const jaw = 1 - Math.max(0, (y - v(-0.30)) / SY(0.35) - 0.6);
      if (Math.abs(x - cx) > S(0.34) * jaw) continue;
      ctx.fillStyle = `rgba(40,28,22,${0.05 + Math.random() * 0.12})`;
      ctx.fillRect(x, y, S(0.006), SY(0.010));
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  // v runs down the canvas: without this the whole face is upside down on the
  // head (and the lips end up where the eyes belong)
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  FACE_TEXTURE_CACHE.set(key, texture);
  return texture;
}

/**
 * The head: a sphere deformed into a skull, with UVs projected from the front so
 * the painted face lands on the face. Vertices behind the ears get a plain skin
 * patch, which is hidden by hair anyway.
 */
function buildHeadMesh(kind, style, pal, spec = null) {
  const h = style.head;
  const crowd = !!spec;
  const widthSeg = crowd ? (spec.headLod || 26) : kind === 'b' ? 28 : kind === 'c' ? 56 : 44;
  const heightSeg = crowd ? (spec.headLod ? 32 : 34) : kind === 'b' ? 32 : kind === 'c' ? 64 : 52;
  const geo = new THREE.SphereGeometry(1, widthSeg, heightSeg);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const R = 0.118 * h;

  for (let i = 0; i < pos.count; i += 1) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // base skull proportions: taller than wide, deeper at the back
    x *= 0.86;
    y *= 1.02;
    z *= 0.98;

    const face = z > 0 ? z : 0;
    // jaw: taper below the cheekbones, and pull the chin forward
    if (y < 0.15) {
      const t = Math.min(1, (0.15 - y) / 1.05);
      const narrow = 1 - 0.34 * t * t;
      x *= narrow;
      if (z > 0) z *= 1 - 0.12 * t * t;
      if (z > 0) z += 0.075 * Math.max(0, t - 0.66) * (1 - Math.abs(x) * 1.6);
    }
    // occiput
    if (z < 0 && y > -0.2) z *= 1.10;
    // brow ridge and forehead slope
    if (z > 0) {
      const brow = Math.exp(-((y - 0.20) ** 2) / 0.012) * Math.exp(-(x * x) / 0.22);
      z += brow * 0.055;
      const temple = Math.exp(-((y - 0.24) ** 2) / 0.03) * Math.exp(-((Math.abs(x) - 0.62) ** 2) / 0.06);
      z -= temple * 0.03;
    }
    // cheekbones
    const cheek = Math.exp(-((y + 0.02) ** 2) / 0.020) * Math.exp(-((Math.abs(x) - 0.55) ** 2) / 0.05);
    if (z > -0.2) {
      x += Math.sign(x) * cheek * 0.045;
      z += cheek * 0.02;
    }
    // eye sockets: a shallow dip so the painted eyes sit in a shadow
    const socket = Math.exp(-((y - 0.10) ** 2) / 0.006) * Math.exp(-((Math.abs(x) - 0.32) ** 2) / 0.02);
    if (z > 0) z -= socket * 0.028;
    // nose: a narrow ridge from the brow to the tip
    if (z > 0) {
      const ridge = Math.exp(-(x * x) / 0.006) * Math.exp(-((y - 0.02) ** 2) / 0.07);
      z += ridge * 0.055;
      const tipBump = Math.exp(-(x * x) / 0.012) * Math.exp(-((y + 0.075) ** 2) / 0.004);
      z += tipBump * 0.05;
      const alae = Math.exp(-((Math.abs(x) - 0.11) ** 2) / 0.004) * Math.exp(-((y + 0.085) ** 2) / 0.004);
      z += alae * 0.035;
      // mouth: a slight muzzle, then lips
      const muzzle = Math.exp(-((y + 0.19) ** 2) / 0.02) * Math.exp(-(x * x) / 0.03);
      z += muzzle * 0.022;
      const lips = Math.exp(-((y + 0.205) ** 2) / 0.0016) * Math.exp(-(x * x) / 0.015);
      z += lips * 0.018;
    }

    pos.setXYZ(i, x * R, y * R, z * R);

    // UV projection for the painted face
    if (z > 0.0) {
      const u = 0.5 + (x / 0.95) * 0.5;
      const v2 = 0.5 - (y / 1.25) * 0.5;
      uv.setXY(i, THREE.MathUtils.clamp(u, 0.002, 0.998), THREE.MathUtils.clamp(v2, 0.002, 0.998));
    } else {
      // the back of the skull samples a plain skin patch in the corner
      uv.setXY(i, 0.99, 0.02);
    }
  }
  geo.computeVertexNormals();
  const mat = createCharacterMaterial();
  const faceKey = spec ? spec.faceKey : null;
  const cacheKey = faceKey ? `crowd-${faceKey}` : `hero-${kind}`;
  let faceMat = faceMaterials.get(cacheKey);
  if (!faceMat) {
    faceMat = new THREE.MeshStandardMaterial({
      map: makeFaceTexture(kind, pal, faceKey),
      roughness: 0.66,
      metalness: 0.0,
      envMap: mat.envMap || null,
      envMapIntensity: 0.75,
    });
    faceMat.name = cacheKey;
    faceMaterials.set(cacheKey, faceMat);
  }
  const mesh = new THREE.Mesh(geo, faceMat);
  mesh.userData.ownedGeometry = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildHead(style, pal, kind, spec = null) {
  const pieces = [];
  const head = buildHeadMesh(kind, style, pal, spec);
  const R = 0.118 * style.head;

  // neck, so the head does not sit on the collar as a floating ball
  pieces.push(piece(loftY([
    { y: -0.19, rx: 0.052, front: 0.054, back: 0.050 },
    { y: -0.12, rx: 0.050, front: 0.052, back: 0.049 },
    { y: -0.06, rx: 0.054, front: 0.056, back: 0.054 },
  ], 18), pal.skin, 'skin'));

  // ears: plate, helix and lobe, tucked against the skull
  for (const sx of [-1, 1]) {
    const ex = sx * R * 0.855;
    pieces.push(piece(sphere(0.008, 0.021, 0.013), pal.skin, 'skin',
      matrix(ex, 0.012, -0.006, 0, sx * 0.26, sx * 0.10)));
    pieces.push(piece(new THREE.TorusGeometry(0.012, 0.003, 5, 14, Math.PI * 1.25), pal.skin, 'skin',
      matrix(ex + sx * 0.002, 0.014, -0.004, 0, sx * 0.26, sx * 0.20)));
    pieces.push(piece(sphere(0.004, 0.010, 0.007), pal.skinWarm, 'skin',
      matrix(ex - sx * 0.002, 0.012, 0.000, 0, sx * 0.26, 0)));
  }

  if (kind === 'c') {
    // The detailed prototype adds the one form a painted face cannot fake from
    // an angle: a real nose with a bridge, a bulb and alae. Everything else in
    // the face stays painted, because stuck-on brows and lips read worse than
    // painted ones at this scale.
    const nose = loftY([
      { y: 0.046, rx: 0.0088, front: 0.0065, back: 0, cz: 0.1055 },
      { y: 0.026, rx: 0.0100, front: 0.0100, back: 0, cz: 0.1085 },
      { y: 0.004, rx: 0.0124, front: 0.0145, back: 0, cz: 0.1110 },
      { y: -0.010, rx: 0.0158, front: 0.0180, back: 0, cz: 0.1118 },
      { y: -0.020, rx: 0.0172, front: 0.0160, back: 0, cz: 0.1082 },
    ], 20, { capTop: false, capBottom: false });
    pieces.push(piece(nose, pal.skin, 'skin'));
    for (const sx of [-1, 1]) {
      pieces.push(piece(sphere(0.0074, 0.0070, 0.0076), pal.skin, 'skin',
        matrix(sx * 0.0142, -0.0215, 0.1042)));
    }
  }

  return { pieces, head };
}

/* ----------------------------------------------------------------- hair */

function buildHair(kind, style, pal, spec = null) {
  if (spec && spec.hairStyle) return buildHairStyle(spec.hairStyle, pal, style, spec);
  const pieces = [];
  const R = 0.118 * style.head;

  if (kind === 'a') {
    // short cropped hair: a tight cap with a slightly irregular hairline
    pieces.push(piece(loftY([
      { y: 0.032, rx: 0.082, front: 0.086, back: 0.094, cz: -0.003 },
      { y: 0.070, rx: 0.088, front: 0.091, back: 0.100, cz: -0.005 },
      { y: 0.098, rx: 0.086, front: 0.093, back: 0.097, cz: -0.005 },
      { y: 0.124, rx: 0.079, front: 0.088, back: 0.088, cz: -0.003 },
      { y: 0.147, rx: 0.063, front: 0.072, back: 0.071, cz: -0.001 },
      { y: 0.163, rx: 0.040, front: 0.048, back: 0.046 },
      { y: 0.174, rx: 0.015, front: 0.020, back: 0.020 },
    ], 30, { capBottom: false }), pal.hair, 'rubber'));
    // hairline stubble and a side part
    for (let i = 0; i < 26; i += 1) {
      const a = -0.75 + (i / 25) * 1.5;
      const x = Math.sin(a) * 0.098;
      const z = Math.cos(a) * 0.104 - 0.004;
      pieces.push(piece(sphere(0.0035, 0.008, 0.003), pal.hair, 'rubber',
        matrix(x * 0.86, 0.056 + Math.cos(a * 1.4) * 0.008, z * 0.86, 0.3, 0, a * 0.5)));
    }
  } else if (kind === 'b') {
    // undercut with a swept quiff: tight sides, a heavy top
    pieces.push(piece(loftY([
      { y: 0.038, rx: 0.088, front: 0.092, back: 0.098, cz: -0.003 },
      { y: 0.070, rx: 0.092, front: 0.096, back: 0.102, cz: -0.005 },
      { y: 0.104, rx: 0.091, front: 0.100, back: 0.099, cz: -0.003 },
      { y: 0.134, rx: 0.085, front: 0.102, back: 0.090, cz: 0.002 },
      { y: 0.160, rx: 0.070, front: 0.095, back: 0.074, cz: 0.008 },
      { y: 0.178, rx: 0.042, front: 0.070, back: 0.050, cz: 0.012 },
      { y: 0.188, rx: 0.016, front: 0.038, back: 0.024, cz: 0.010 },
    ], 28, { capBottom: false }), pal.hair, 'rubber'));
    // quiff: three chunky locks lifted at the front
    for (let i = 0; i < 3; i += 1) {
      const x = -0.040 + i * 0.042;
      pieces.push(piece(loftY([
        { y: 0.0, rx: 0.024, front: 0.020, back: 0.020 },
        { y: 0.036, rx: 0.020, front: 0.018, back: 0.018 },
        { y: 0.062, rx: 0.008, front: 0.008, back: 0.008 },
      ], 10), pal.hair, 'rubber', matrix(x, 0.148, 0.050, -0.55, 0, x * 1.4)));
    }
  } else {
    // detailed: a cap plus forty hair cards, each a tapered curved strand
    pieces.push(piece(loftY([
      { y: 0.044, rx: 0.085, front: 0.090, back: 0.096, cz: -0.003 },
      { y: 0.076, rx: 0.090, front: 0.094, back: 0.101, cz: -0.005 },
      { y: 0.110, rx: 0.088, front: 0.098, back: 0.099, cz: -0.003 },
      { y: 0.140, rx: 0.081, front: 0.096, back: 0.092, cz: 0.000 },
      { y: 0.164, rx: 0.065, front: 0.084, back: 0.076, cz: 0.004 },
      { y: 0.180, rx: 0.038, front: 0.058, back: 0.048, cz: 0.006 },
    ], 34, { capBottom: false }), pal.hair, 'rubber'));
    for (let i = 0; i < 26; i += 1) {
      const t = i / 25;
      const a = -1.05 + t * 2.10;
      const rr = 0.084 + Math.sin(t * 9.1) * 0.005;
      const x = Math.sin(a) * rr;
      const z = Math.cos(a) * rr - 0.004;
      const lift = 0.060 + Math.abs(Math.sin(t * 5.0)) * 0.028;
      const strand = loftY([
        { y: 0.0, rx: 0.0075, front: 0.0060, back: 0.0060 },
        { y: -0.040 - lift * 0.2, rx: 0.0068, front: 0.0052, back: 0.0052 },
        { y: -0.090 - lift * 0.4, rx: 0.0030, front: 0.0026, back: 0.0026 },
      ], 7);
      pieces.push(piece(strand, pal.hair, 'rubber',
        matrix(x, 0.120 + Math.cos(a) * 0.012, z, 1.15 + lift, a * 0.35, 0)));
    }
  }
  return pieces;
}

/* --------------------------------------------------------------- crowd hair */

const HAIR_CAP = [
  { y: 0.030, rx: 0.082, front: 0.086, back: 0.094, cz: -0.003 },
  { y: 0.070, rx: 0.088, front: 0.092, back: 0.101, cz: -0.005 },
  { y: 0.102, rx: 0.086, front: 0.095, back: 0.098, cz: -0.004 },
  { y: 0.130, rx: 0.078, front: 0.090, back: 0.088, cz: -0.001 },
  { y: 0.156, rx: 0.060, front: 0.074, back: 0.070, cz: 0.001 },
  { y: 0.172, rx: 0.026, front: 0.036, back: 0.034, cz: 0.0 },
];

/**
 * Hair for the crowd: one function, a handful of silhouettes. The point is that
 * a street reads as a crowd of different heads, not one head recoloured, and
 * that each option stays under a couple of hundred triangles.
 */
function buildHairStyle(name, pal, style, spec) {
  const pieces = [];
  const hair = pal.hair;
  const cap = (grow = 0, seg = 20) => piece(loftY(HAIR_CAP.map((s) => ({
    ...s, rx: s.rx + grow, front: s.front + grow, back: s.back + grow,
  })), seg, { capBottom: false }), hair, 'rubber');

  if (name === 'bald') {
    // a little stubble around the crown keeps a bald head from looking polished
    for (let i = 0; i < 10; i += 1) {
      const a = -2.4 + (i / 9) * 4.8;
      pieces.push(piece(sphere(0.006, 0.010, 0.006, 8, 6), hair, 'rubber',
        matrix(Math.sin(a) * 0.072, 0.108 + Math.cos(a * 0.7) * 0.010, Math.cos(a) * 0.078, 0.2, 0, 0)));
    }
    return pieces;
  }

  if (name === 'short' || name === 'buzz') {
    pieces.push(cap(name === 'buzz' ? -0.004 : 0,
      name === 'buzz' ? 14 : 18));
    return pieces;
  }

  if (name === 'spiky') {
    pieces.push(cap(0, 18));
    for (let i = 0; i < 7; i += 1) {
      const a = -1.2 + (i / 6) * 2.4;
      pieces.push(piece(new THREE.ConeGeometry(0.016, 0.048, 6), hair, 'rubber',
        matrix(Math.sin(a) * 0.055, 0.150, Math.cos(a) * 0.060, -0.35, 0, a * 0.4)));
    }
    return pieces;
  }

  if (name === 'long' || name === 'wavy') {
    pieces.push(cap(0.002, 22));
    pieces.push(piece(loftY([
      { y: 0.104, rx: 0.100, front: 0.030, back: 0.112, cz: -0.008 },
      { y: 0.030, rx: 0.104, front: 0.012, back: 0.118, cz: -0.012 },
      { y: -0.050, rx: 0.098, front: 0.0, back: 0.108, cz: -0.012 },
      { y: -0.120, rx: 0.082, front: 0.0, back: 0.090, cz: -0.010 },
      { y: -0.180, rx: 0.052, front: 0.0, back: 0.060, cz: -0.008 },
    ], 22), hair, 'rubber'));
    for (const sx of [-1, 1]) {
      pieces.push(piece(loftY([
        { y: 0.040, rx: 0.026, front: 0.024, back: 0.030, cx: sx * 0.086 },
        { y: -0.040, rx: 0.024, front: 0.020, back: 0.028, cx: sx * 0.088 },
        { y: -0.110, rx: 0.015, front: 0.012, back: 0.018, cx: sx * 0.084 },
      ], 10), hair, 'rubber'));
    }
    return pieces;
  }

  if (name === 'ponytail') {
    pieces.push(cap(0, 18));
    pieces.push(piece(loftY([
      { y: 0.096, rx: 0.028, front: 0.018, back: 0.032, cz: -0.082 },
      { y: 0.030, rx: 0.032, front: 0.018, back: 0.036, cz: -0.100 },
      { y: -0.050, rx: 0.024, front: 0.012, back: 0.028, cz: -0.108 },
      { y: -0.115, rx: 0.010, front: 0.006, back: 0.012, cz: -0.104 },
    ], 12), hair, 'rubber'));
    pieces.push(piece(new THREE.TorusGeometry(0.024, 0.006, 5, 12), pal.tie || pal.hair, 'rubber',
      matrix(0, 0.100, -0.082, 0.4, 0, 0)));
    return pieces;
  }

  if (name === 'bun') {
    pieces.push(cap(0, 18));
    pieces.push(piece(sphere(0.038, 0.036, 0.036, 12, 10), hair, 'rubber', matrix(0, 0.098, -0.100, 0.3, 0, 0)));
    pieces.push(piece(new THREE.TorusGeometry(0.026, 0.006, 5, 12), pal.tie || pal.hair, 'rubber',
      matrix(0, 0.082, -0.082, 0.5, 0, 0)));
    return pieces;
  }

  // curly: the cap plus loose coils, which is what reads as texture in a crowd
  pieces.push(cap(0.004, 18));
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2;
    const rr = 0.076 + Math.sin(i * 2.3) * 0.008;
    pieces.push(piece(sphere(0.020, 0.018, 0.020, 8, 6), hair, 'rubber',
      matrix(Math.sin(a) * rr, 0.116 + Math.cos(i * 1.7) * 0.020, Math.cos(a) * rr * 1.05, 0, 0, 0)));
  }
  return pieces;
}

/* ------------------------------------------------------------------ assembly */

function emptyPart() {
  const group = new THREE.Group();
  const stage = new THREE.Group();
  group.add(stage);
  return { group, stage };
}

const SOLID = createCharacterMaterial({ atlasKey: 'fallback', scope: 'hero', standard: true });

function bakePart(stage, pieces, extraMeshes = [], material = SOLID) {
  const geos = [];
  for (const p of pieces) {
    const src = p.geo;
    if (simpleGeometry) {
      // below roughly two screen pixels at the far-LOD distance a piece cannot
      // read, so rivets, buttons, teeth and tiny clips are not baked at all
      src.computeBoundingSphere();
      let r = src.boundingSphere ? src.boundingSphere.radius : 0;
      if (p.matrix) {
        const e = p.matrix.elements;
        const sx = Math.hypot(e[0], e[1], e[2]);
        const sy = Math.hypot(e[4], e[5], e[6]);
        const sz = Math.hypot(e[8], e[9], e[10]);
        r *= Math.max(sx, sy, sz);
      }
      if (r < 0.06) { src.dispose(); continue; }
    }
    const geo = src.index ? src.toNonIndexed() : src.clone();
    if (src.index) src.dispose();
    // keep (or create) a UV set so the shared fabric atlas can map folds and
    // weave onto every garment instead of one flat tile per mesh
    if (!geo.getAttribute('uv')) {
      const count = geo.attributes.position.count;
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    geo.applyMatrix4(p.matrix || new THREE.Matrix4());
    // centre and scale the UVs of each part a little so identical pieces do
    // not sample the exact same square of the tile
    const uv = geo.getAttribute('uv');
    if (p.geo.userData && p.geo.userData.uvScale) {
      for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * p.geo.userData.uvScale, uv.getY(i) * p.geo.userData.uvScale);
    }
    writeSurface(geo, p.surface);
    colorAttribute(geo, p.color);
    geos.push(geo);
  }
  if (geos.length) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (merged) {
      const mesh = new THREE.Mesh(merged, material);
      mesh.userData.ownedGeometry = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      stage.add(mesh);
    }
  }
  for (const mesh of extraMeshes) stage.add(mesh);
}

/**
 * Build one prototype. Returns the same Map<partName, Group> contract the
 * shipping builder returns, so the ragdoll, the pose system, the costumes and
 * the renderer all treat it as an ordinary character.
 */
export function buildPrototypeCharacter(parts, kind = 'a', spec = null) {
  // A spec lets the crowd builder reuse this pipeline without forking it: it can
  // adjust proportions, repaint the palette, choose how the character is dressed
  // and hang accessories off any of the eleven bodies.
  const style = Object.assign({}, STYLES[kind] || STYLES.a, spec && spec.style);
  const pal = Object.assign({}, PALETTES[kind] || PALETTES.a, spec && spec.pal);
  const wear = (spec && spec.wear) || kind;
  // shared atlas per outfit/palette; crowd builds pass their own shared key
  const scope = (spec && spec.scope) || 'hero';
  const menuPreview = !!(spec && spec.menuPreview);
  const atlasKey = (spec && spec.atlasKey) || `proto-${kind}-${wear}-${pal.skin}-${pal.shirt}-${pal.trouser}`;
  const atlas = (spec && spec.atlas) || characterAtlas({ key: atlasKey, scope, menuPreview });
  const standard = !(spec && spec.standard === false);
  const material = (spec && spec.material) || createCharacterMaterial({ atlas, standard, scope, menuPreview });
  // the crowd is built with fewer radial segments; the hero keeps all of them
  const previousSegScale = segScale;
  const previousSimple = simpleGeometry;
  segScale = (spec && spec.lod) || 1;
  simpleGeometry = !!(spec && spec.far);
  const extra = (name) => (spec && spec.extra ? spec.extra(name) : []);
  const out = new Map();
  const names = (parts || []).map((p) => p.name);
  const has = (n) => names.length === 0 || names.includes(n);

  const add = (name, pieces) => {
    if (!has(name)) return;
    const { group, stage } = emptyPart();
    bakePart(stage, [...pieces, ...extra(name)], [], material);
    out.set(name, group);
  };

  if (has('head')) {
    const { group, stage } = emptyPart();
    const headParts = buildHead(style, pal, kind, spec);
    const pieces = [...headParts.pieces, ...buildHair(kind, style, pal, spec), ...extra('head')];
    bakePart(stage, pieces, [headParts.head], material);
    out.set('head', group);
  }

  add('torso', buildTorso(style, pal, wear));
  add('pelvis', buildPelvis(style, pal, wear));
  add('armUL', buildUpperArm(1, style, pal, wear));
  add('armUR', buildUpperArm(-1, style, pal, wear));
  add('armLL', buildLowerArm(1, style, pal, wear));
  add('armLR', buildLowerArm(-1, style, pal, wear));
  add('thighL', buildThigh(1, style, pal, wear));
  add('thighR', buildThigh(-1, style, pal, wear));
  add('shinL', buildShin(style, pal, wear));
  add('shinR', buildShin(style, pal, wear));
  segScale = previousSegScale;
  simpleGeometry = previousSimple;
  return out;
}

export const PROTOTYPE_KINDS = {
  a: { id: 'a', name: 'Realistic', note: 'anatomical body, sculpted head, painted face' },
  b: { id: 'b', name: 'Stylized-realistic', note: 'bolder proportions, graphic face, bomber jacket' },
  c: { id: 'c', name: 'Detail showcase', note: 'painted face + geometric eyes, hair cards, tailored coat' },
  d: { id: 'd', name: 'Skinned hero candidate', note: 'offline GLB, hand-painted head, continuous skinned body' },
};
