import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createCharacterMaterial, surfaceTuple, characterMaterialFor, applyPs2Output } from './characterShading.js';

/*
 * Phase 2 test model: Noah only.
 *
 * This is deliberately a visual-first prototype. The node names and local
 * origins match src/character.js, so the existing eleven-body ragdoll,
 * animation solver and preview choreography keep driving the same groups.
 * No physics bodies, colliders, joints or tuning values are touched here.
 */

// One physically based material for every body: the surface itself (roughness,
// metalness, micro-detail) travels in the geometry's aSurf attribute, so skin,
// denim and a polished buckle still share one draw call.
const MAT = createCharacterMaterial({ atlasKey: 'fallback', scope: 'hero', standard: true });
const LENS_MAT = new THREE.MeshBasicMaterial({
  color: 0xdce6e5,
  transparent: true,
  opacity: 0.16,
  depthWrite: false,
});

// Per-character polygon budget: the hero build may spend up to 250,000 triangles.
// Lofts carry the silhouette, so they get the extra segments while small trim
// pieces stay where they are.
const SEG_BOOST = 2.0;
const denseSeg = (n) => Math.max(n, Math.round(n * SEG_BOOST));

const BASE_C = {
  skin: 0xd9a77e,
  skinWarm: 0xc98a68,
  skinShade: 0xaa7058,
  hair: 0x3a261d,
  hairLight: 0x51352a,
  hoodie: 0x17191e,
  hoodieLight: 0x282b32,
  hoodieDark: 0x0d0f13,
  tank: 0xeee9dd,
  tankShade: 0xd8d0c1,
  jeans: 0x38536c,
  jeansLight: 0x4a6882,
  jeansDark: 0x263b50,
  belt: 0x22252b,
  shoe: 0x15171b,
  shoeLight: 0x2d3138,
  sole: 0xdad5c8,
  soleShade: 0xb9b2a4,
  frame: 0x6f716c,
  eye: 0xf5f1e7,
  iris: 0x2b6074,
  pupil: 0x080a0c,
  eyeBrown: 0x5b3824,
  lip: 0xa5625b,
  brow: 0x2e1d16,
  nail: 0xe6b997,
  metal: 0x9a9c98,
};

// The shared palette for the current build. buildFlyer swaps this before a
// character is assembled and restores it afterwards, so every helper can keep
// referring to C without passing a palette through every geometry call.
let C = { ...BASE_C };

/* Colour -> surface class. Rebuilt with the palette so a citizen with an olive
 * shirt and olive skin still gets skin on the skin and cloth on the shirt: the
 * colour alone is not enough to tell them apart, the palette key is. */
let SURF = new Map();
function buildSurfaceMap() {
  const m = new Map();
  // earlier entries win: a flyer whose jeans or top share their skin colour
  // must still get skin, not denim, on the face and hands
  const put = (colors, name) => {
    for (const c of colors) if (c !== undefined && !m.has(c)) m.set(c, name);
  };
  put([C.skin, C.skinWarm, C.skinShade], 'skin');
  put([C.lip], 'lip');
  put([C.nail], 'nail');
  put([C.hair, C.hairLight, C.brow], 'hair');
  put([C.jeans, C.jeansLight, C.jeansDark], 'denim');
  put([C.metal, C.frame], 'metal');
  put([C.eye, C.iris, C.pupil], 'iris');
  put([C.shoe, C.shoeLight], 'rubber');
  put([C.sole, C.soleShade], 'sole');
  put([C.hoodie, C.hoodieLight, C.hoodieDark], 'fleece');
  put([C.tank, C.tankShade], 'cotton');
  put([C.belt], 'leather');
  SURF = m;
}
buildSurfaceMap();

function surfaceName(color) {
  return SURF.get(color) || 'cloth';
}

function tint(hex, k) {
  return new THREE.Color(hex).multiplyScalar(k).getHex();
}

function mix(hex, target, t) {
  return new THREE.Color(hex).lerp(new THREE.Color(target), t).getHex();
}

function applyPalette(palette = {}, style = {}) {
  // The key light is bright; pull the raw palette skin down a little so faces
  // and limbs keep their tan instead of washing out to pale cream.
  const rawSkin = palette.skin ?? BASE_C.skin;
  const skin = new THREE.Color(rawSkin).multiplyScalar(0.40).getHex();
  const rawHair = style.hairColor ?? palette.hair ?? BASE_C.hair;
  const hair = new THREE.Color(rawHair).multiplyScalar(0.80).getHex();
  C = {
    ...BASE_C,
    ...palette,
    skin,
    skinWarm: mix(skin, 0xff8a63, 0.18),
    skinShade: tint(skin, 0.74),
    hair,
    hairLight: mix(hair, 0xffffff, 0.14),
    brow: tint(hair, 0.52),
    nail: mix(skin, 0xffffff, 0.18),
    lip: mix(skin, 0xa44d4a, 0.35),
    frame: style.frameColor ?? BASE_C.frame,
    eyeBrown: style.eyeColor ?? BASE_C.eyeBrown,
  };
  buildSurfaceMap();
}

/*
 * One shared anatomical rig, many silhouettes. These are visual-only frame,
 * face and proportion factors: they scale the meshes (and their attached
 * costume stages) but never touch a collider, joint anchor or mass.
 */
export function bodyShape(style = {}) {
  const build = style.build || style.body || 'average';
  const gender = style.gender || 'male';
  const f = {
    torso: 1, hip: 1, arm: 1, leg: 1, waist: 1, chest: 1,
    jaw: 1, cheek: 1, chin: 1, neck: 1, eye: 1, brow: 1, lip: 1, nose: 1,
    eyeGap: 1, lashes: false, colorEyes: false, headW: 0.99, headH: 0.975,
  };
  if (build === 'huge') Object.assign(f, { torso: 1.12, hip: 1.04, arm: 1.12, leg: 1.04, jaw: 1.04, neck: 1.08 });
  else if (build === 'heavy') Object.assign(f, { torso: 1.07, hip: 1.04, arm: 1.07, leg: 1.0, waist: 1.05, jaw: 1.02 });
  else if (build === 'stocky') Object.assign(f, { torso: 1.06, hip: 1.03, arm: 1.05, leg: 0.98, waist: 1.04, jaw: 1.01 });
  else if (build === 'athletic') Object.assign(f, { torso: 1.02, hip: 0.99, arm: 1.03, leg: 1.02, jaw: 1.01 });
  else if (build === 'slim') Object.assign(f, { torso: 0.94, hip: 0.99, arm: 0.9, leg: 0.95, jaw: 0.97 });
  else if (build === 'wiry') Object.assign(f, { torso: 0.9, hip: 0.96, arm: 0.82, leg: 0.92, jaw: 0.95 });
  else if (build === 'curvy') Object.assign(f, { torso: 1.0, hip: 1.06, arm: 0.9, leg: 1.04, waist: 0.92 });
  else if (build === 'tall') Object.assign(f, { torso: 0.98, hip: 0.99, arm: 0.96, leg: 1.0, headW: 0.97, headH: 0.97 });

  if (gender === 'male') {
    // Broader shoulders and chest, narrower hips: the male silhouette.
    f.torso *= 1.03;
    f.chest *= 1.035;
    f.hip *= 0.97;
    f.arm *= 1.03;
    f.jaw *= 1.01;
    f.neck *= 1.03;
  }
  if (gender === 'female') {
    // A clear hourglass: narrower shoulders and waist, wider hips, slimmer arms
    // and a softer, smaller jaw. Clothing is cut from the same shape, so every
    // outfit follows the figure instead of hanging as a straight tube.
    f.torso *= 0.92;
    f.hip *= 1.14;
    f.arm *= 0.85;
    f.leg *= 1.035;
    f.chest *= 1.06;
    f.waist *= 0.82;
    f.jaw *= 0.82;
    f.cheek *= 1.05;
    f.chin *= 0.84;
    f.neck *= 0.84;
    f.eye *= 1.16;
    f.brow *= 0.72;
    f.lip *= 1.38;
    f.nose *= 0.90;
    f.eyeGap *= 0.97;
    f.lashes = true;
    f.headW *= 0.97;
    f.headH *= 0.985;
  }

  const face = style.face || 'oval';
  if (face === 'square') Object.assign(f, { jaw: f.jaw * 1.04, cheek: f.cheek * 1.03, chin: f.chin * 1.05, brow: f.brow * 1.10, headW: f.headW * 1.01 });
  else if (face === 'long') Object.assign(f, { jaw: f.jaw * 0.97, cheek: f.cheek * 0.96, chin: f.chin * 1.03, headW: f.headW * 0.95, headH: f.headH * 1.03 });
  else if (face === 'heart') Object.assign(f, { jaw: f.jaw * 0.92, cheek: f.cheek * 1.05, chin: f.chin * 0.93, headW: f.headW * 1.02 });
  else if (face === 'round') Object.assign(f, { jaw: f.jaw * 0.99, cheek: f.cheek * 1.08, chin: f.chin * 0.90, headW: f.headW * 1.03, headH: f.headH * 0.98 });
  else if (face === 'angular') Object.assign(f, { jaw: f.jaw * 1.02, cheek: f.cheek * 1.00, chin: f.chin * 0.98 });
  // Resting expression travels with the face: it drives the painted brows,
  // dot eyes and mouth, so every flyer has their own look and lip position.
  f.expression = style.expression || 'chill';
  // Some flyers get a coloured iris ring inside the cartoon dot.
  f.colorEyes = style.colorEyes === true;

  return Object.assign(f, style.shape || {});
}

function col(hex) {
  return new THREE.Color(hex);
}

function paint(geometry, hex, shade) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const base = col(hex);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = nor ? nor.getX(i) : 0;
    const ny = nor ? nor.getY(i) : 1;
    const nz = nor ? nor.getZ(i) : 0;
    const k = shade ? shade(x, y, z, nx, ny, nz) : 1;
    colors[i * 3] = base.r * k;
    colors[i * 3 + 1] = base.g * k;
    colors[i * 3 + 2] = base.b * k;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function matrix(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
}

function piece(geometry, color, shade, transform, surface) {
  return { geometry, color, shade, transform, surface };
}

function combine(pieces) {
  const prepared = [];
  for (const item of pieces) {
    let g = item.geometry.clone();
    if (g.index) {
      const flat = g.toNonIndexed();
      g.dispose();
      g = flat;
    }
    if (item.transform) g.applyMatrix4(item.transform);
    paint(g, item.color, item.shade);
    // the physical surface rides along per vertex, so this one geometry can hold
    // matte cloth, glossy eye and brushed metal at once
    const [rough, detail, metal, fabric] = surfaceTuple(item.surface || surfaceName(item.color));
    const count = g.attributes.position.count;
    const surf = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) {
      surf[i * 4] = rough;
      surf[i * 4 + 1] = detail;
      surf[i * 4 + 2] = metal;
      surf[i * 4 + 3] = fabric;
    }
    g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4));
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) throw new Error('Noah model: failed to merge a body part');
  // Do NOT recompute normals here. The merge is non-indexed, so a recompute
  // averages nothing and gives every triangle its own normal: the whole body
  // comes out faceted, which is exactly the low-poly look this model is
  // supposed to have left behind. Each piece arrives with the normals it was
  // built with (smooth for lofts and spheres, flat for boxes) and applyMatrix4
  // has already rotated them, so the merged part keeps that shading.
  return merged;
}

function addPart(out, name) {
  const group = new THREE.Group();
  group.name = name;
  const stage = new THREE.Group();
  // The physics rig puts the shoulders on ±X, so the face must look along Z.
  // The old primitive stage turned the face onto the shoulder axis; this test
  // model keeps the anatomical front and the joint axes aligned.
  stage.rotation.y = 0;
  group.add(stage);
  out.set(name, group);
  return stage;
}

function addMesh(stage, geometry, material = MAT) {
  // figure out the surface from the merged attribute (used by flatten's batching)
  if (geometry.attributes.aSurf) geometry.userData.surfaced = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.ownedGeometry = true;
  stage.add(mesh);
  return mesh;
}

/*
 * Loft a human form through horizontal anatomical sections. Each section has
 * a front and back depth so the chest, back, jaw, calves and hips are not
 * simple round cylinders. The duplicated seam gives clean UVs for later
 * texture work without changing the geometry style.
 */
export function loft(sections, segments = 18, opts = {}) {
  segments = denseSeg(segments);
  const position = [];
  const uv = [];
  const index = [];
  const capBottom = opts.capBottom !== false;
  const capTop = opts.capTop !== false;

  for (let j = 0; j < sections.length; j += 1) {
    const s = sections[j];
    for (let i = 0; i <= segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      const rx = s.rx;
      const depth = sn >= 0 ? s.front ?? s.rz ?? s.rx : s.back ?? s.rz ?? s.rx;
      let x = (s.cx ?? 0) + rx * cs;
      let z = (s.cz ?? 0) + depth * sn;
      if (s.wave) {
        const w = s.wave(x, z, a, s.y);
        x += w.x;
        z += w.z;
      }
      const y = s.y + (s.yWave ? s.yWave(a) : 0);
      position.push(x, y, z);
      uv.push(i / segments, j / Math.max(1, sections.length - 1));
    }
  }

  for (let j = 0; j < sections.length - 1; j += 1) {
    for (let i = 0; i < segments; i += 1) {
      const a = j * (segments + 1) + i;
      const b = a + 1;
      const c = a + segments + 1;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }

  if (capBottom) {
    const s = sections[0];
    const center = position.length / 3;
    position.push(s.cx ?? 0, s.y, s.cz ?? 0);
    uv.push(0.5, 0);
    const base = (sections.length - 1) * (segments + 1);
    for (let i = 0; i < segments; i += 1) {
      index.push(center, i, i + 1);
    }
  }
  if (capTop) {
    const s = sections[sections.length - 1];
    const center = position.length / 3;
    position.push(s.cx ?? 0, s.y, s.cz ?? 0);
    uv.push(0.5, 1);
    const base = (sections.length - 1) * (segments + 1);
    for (let i = 0; i < segments; i += 1) {
      index.push(center, base + i + 1, base + i);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  weldSeamNormals(geometry, segments, sections.length);
  orientLoft(geometry, segments, sections.length);
  return geometry;
}

/**
 * A loft's winding follows the order of its section list: a shell whose rings
 * run from the waist down comes out inside out, so it is culled from the
 * outside and whatever is behind it shows through. That is the bug that made
 * skirts, tunics and long coats look see-through while the shorts and sleeves
 * over the same body read solid. Measure the surface against the piece's own
 * centre and flip the whole index buffer when it faces inwards.
 */
function orientLoft(geometry, segments, rings) {
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pos.count; i += 1) {
    cx += pos.getX(i);
    cz += pos.getZ(i);
  }
  cx /= pos.count;
  cz /= pos.count;
  let dot = 0;
  for (let i = 0; i < pos.count; i += 1) {
    dot += nrm.getX(i) * (pos.getX(i) - cx) + nrm.getZ(i) * (pos.getZ(i) - cz);
  }
  // Near-flat lofts (a brim, a strap) have no radial facing to judge: leave them.
  if (dot >= 0) return;
  const arr = geometry.index.array;
  for (let i = 0; i < arr.length; i += 3) {
    const t = arr[i + 1];
    arr[i + 1] = arr[i + 2];
    arr[i + 2] = t;
  }
  geometry.index.needsUpdate = true;
  geometry.computeVertexNormals();
  weldSeamNormals(geometry, segments, rings);
}

/**
 * The loft duplicates its first ring vertex at the seam so the UVs can run 0..1.
 * Those two vertices are in the same place but each only sees the faces on its
 * own side of the seam, so their normals diverge and the seam draws as a crease
 * down the outside of every arm, leg and torso. Averaging the pair costs nothing
 * and removes the line.
 */
function weldSeamNormals(geometry, segments, rings) {
  const nrm = geometry.attributes.normal;
  for (let r = 0; r < rings; r += 1) {
    const a = r * (segments + 1);
    const b = a + segments;
    const x = nrm.getX(a) + nrm.getX(b);
    const y = nrm.getY(a) + nrm.getY(b);
    const z = nrm.getZ(a) + nrm.getZ(b);
    const len = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(a, x / len, y / len, z / len);
    nrm.setXYZ(b, x / len, y / len, z / len);
  }
  nrm.needsUpdate = true;
}

/**
 * A loft along Z: each section is a rounded rectangle in XY at a given depth.
 * Feet, boot toes and straps are horizontal shapes; building them on the Y loft
 * could only ever produce a vertical tube with a box glued on the front.
 */
export function loftZ(sections, segments = 20) {
  segments = denseSeg(segments);
  const rings = [];
  for (const s of sections) {
    const cy = (s.top + s.bottom) / 2;
    const halfH = (s.top - s.bottom) / 2;
    const round = s.round ?? 0.62;
    const ring = [];
    for (let i = 0; i < segments; i += 1) {
      const a = (i / segments) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), round) * s.halfW + (s.cx ?? 0);
      const y = cy + Math.sign(sa) * Math.pow(Math.abs(sa), round) * halfH;
      ring.push(new THREE.Vector3(x, y, s.z));
    }
    rings.push(ring);
  }

  const position = [];
  const uv = [];
  const index = [];
  for (let r = 0; r < rings.length; r += 1) {
    for (let i = 0; i < rings[r].length; i += 1) {
      const p = rings[r][i];
      position.push(p.x, p.y, p.z);
      // the body lofts carry UVs, so every piece merged into the same buffer
      // must carry them too or the whole part fails to merge
      uv.push(i / segments, r / Math.max(1, rings.length - 1));
    }
  }
  for (let r = 0; r < rings.length - 1; r += 1) {
    for (let i = 0; i < segments; i += 1) {
      const a = r * segments + i;
      const b = r * segments + ((i + 1) % segments);
      const c = (r + 1) * segments + i;
      const d = (r + 1) * segments + ((i + 1) % segments);
      index.push(a, b, c, b, d, c);
    }
  }
  // Close both ends so a shoe is a solid, not an open pipe. The rings run
  // counter-clockwise seen from +Z, so (a, b) faces +Z: the front cap needs that
  // order and the heel cap the reverse. With these two swapped the caps faced
  // inwards, were backface-culled, and the sneaker underneath showed through
  // every boot as a white notch at the toe.
  const cap = (ringIndex, front) => {
    const base = position.length / 3;
    const ring = rings[ringIndex];
    let cx = 0; let cy = 0; let cz = 0;
    for (const p of ring) { cx += p.x; cy += p.y; cz += p.z; }
    cx /= ring.length; cy /= ring.length; cz /= ring.length;
    position.push(cx, cy, cz);
    uv.push(0.5, front ? 1 : 0);
    for (let i = 0; i < segments; i += 1) {
      const a = ringIndex * segments + i;
      const b = ringIndex * segments + ((i + 1) % segments);
      if (front) index.push(base, a, b);
      else index.push(base, b, a);
    }
  };
  cap(0, false);
  cap(rings.length - 1, true);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  // Force the closed shell to face outwards, whichever way the rings run: a
  // shoe whose upper is inside out disappears and leaves only its sole.
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  let cx = 0; let cy = 0; let cz = 0;
  for (let i = 0; i < pos.count; i += 1) { cx += pos.getX(i); cy += pos.getY(i); cz += pos.getZ(i); }
  cx /= pos.count; cy /= pos.count; cz /= pos.count;
  let dot = 0;
  for (let i = 0; i < pos.count; i += 1) {
    dot += nrm.getX(i) * (pos.getX(i) - cx) + nrm.getY(i) * (pos.getY(i) - cy) + nrm.getZ(i) * (pos.getZ(i) - cz);
  }
  if (dot < 0) {
    const arr = geometry.index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
    geometry.index.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  return geometry;
}

function profileAt(sections, y) {
  if (y <= sections[0].y) return sections[0];
  for (let i = 1; i < sections.length; i += 1) {
    if (y <= sections[i].y) {
      const a = sections[i - 1];
      const b = sections[i];
      const t = (y - a.y) / (b.y - a.y);
      return {
        y,
        rx: a.rx + (b.rx - a.rx) * t,
        rz: (a.rz ?? a.rx) + ((b.rz ?? b.rx) - (a.rz ?? a.rx)) * t,
        front: (a.front ?? a.rz ?? a.rx) + ((b.front ?? b.rz ?? b.rx) - (a.front ?? a.rz ?? a.rx)) * t,
        back: (a.back ?? a.rz ?? a.rx) + ((b.back ?? b.rz ?? b.rx) - (a.back ?? a.rz ?? a.rx)) * t,
        cz: (a.cz ?? 0) + ((b.cz ?? 0) - (a.cz ?? 0)) * t,
        cx: (a.cx ?? 0) + ((b.cx ?? 0) - (a.cx ?? 0)) * t,
      };
    }
  }
  return sections[sections.length - 1];
}

/*
 * A fitted cloth panel is a curved grid laid just off the body surface. It
 * follows the torso profile instead of being a flat rectangle attached to it.
 */
function curvedPanel({
  y0,
  y1,
  widthAt,
  frontAt,
  offset = 0.004,
  color,
  shade,
  surface,
  rows = 6,
  cols = 6,
}) {
  const position = [];
  const uv = [];
  const index = [];
  for (let j = 0; j <= rows; j += 1) {
    const ty = j / rows;
    const y = y0 + (y1 - y0) * ty;
    const half = widthAt(y);
    for (let i = 0; i <= cols; i += 1) {
      const tx = i / cols;
      const x = -half + half * 2 * tx;
      const front = frontAt(y);
      const bow = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.02, front.rx)) ** 2));
      const z = front.cz + front.front * bow + offset;
      position.push(x, y, z);
      uv.push(tx, ty);
    }
  }
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const a = j * (cols + 1) + i;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      // Grid rows run bottom-to-top and columns left-to-right; this winding
      // faces the visible front of the torso instead of culling the panel.
      index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return piece(geometry, color, shade, null, surface);
}

/* ------------------------------------------------------- garment geometry */

/** Interpolated slices of a profile between two heights, low to high. */
function sliceProfile(profile, y0, y1) {
  const lo = Math.min(y0, y1);
  const hi = Math.max(y0, y1);
  const p = [...profile].sort((a, b) => a.y - b.y);
  return [profileAt(p, lo), ...p.filter((s) => s.y > lo + 1e-5 && s.y < hi - 1e-5), profileAt(p, hi)];
}

function growProfile(sections, grow, depthGrow = grow) {
  return sections.map((s) => ({
    ...s,
    rx: s.rx + grow,
    front: (s.front ?? s.rx) + depthGrow,
    back: (s.back ?? s.rx) + depthGrow,
  }));
}

/**
 * A closed garment shell with rolled edges at its ends: the ring turns inward
 * instead of stopping as a zero-thickness sheet, so a hem or cuff has a visible
 * lip from the side and underneath.
 */
function rolledShell(profile, {
  y0, y1, grow = 0.014, depthGrow = grow, seg = 20,
  bottom = true, top = false, roll = 0.0045,
} = {}) {
  const base = growProfile(sliceProfile(profile, y0, y1), grow, depthGrow);
  const sections = [];
  if (bottom) {
    const b = base[0];
    sections.push({ ...b, y: b.y - roll, rx: b.rx - roll * 1.1, front: b.front - roll * 1.1, back: b.back - roll * 1.1 });
    sections.push({ ...b, y: b.y - roll * 0.35, rx: b.rx + 0.0018, front: b.front + 0.0018, back: b.back + 0.0018 });
  }
  for (const s of base) sections.push(s);
  if (top) {
    const t = base[base.length - 1];
    sections.push({ ...t, y: t.y + roll * 0.35, rx: t.rx + 0.0018, front: t.front + 0.0018, back: t.back + 0.0018 });
    sections.push({ ...t, y: t.y + roll, rx: t.rx - roll * 1.1, front: t.front - roll * 1.1, back: t.back - roll * 1.1 });
  }
  return loft(sections, seg, { capTop: false, capBottom: false });
}

/** A ribbed band around a body profile: hem, cuff or collar. */
function ribbedBand(profile, { y0, y1, grow = 0.018, depthGrow = grow, seg = 18, roll = 0.004 } = {}) {
  return rolledShell(profile, { y0, y1, grow, depthGrow, seg, bottom: true, top: true, roll });
}

/** Flip a partial shell if its normals point toward the body axis. */
function orientOpenShell(geometry) {
  geometry.computeVertexNormals();
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  let dot = 0;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    dot += nrm.getX(i) * x + nrm.getZ(i) * z;
  }
  if (dot >= 0) return geometry;
  const arr = geometry.index.array;
  for (let i = 0; i < arr.length; i += 3) {
    const t = arr[i + 1];
    arr[i + 1] = arr[i + 2];
    arr[i + 2] = t;
  }
  geometry.index.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * An open-front garment: a cardigan, hoodie or jacket body. Unlike a closed
 * loft it wraps from one front edge round the back to the other, leaving a real
 * opening down the chest, and carries an outer wall, a darker inner facing and
 * a rolled rim along both front edges.
 */
function openShellParts(profile, {
  y0, y1, grow = 0.018, depthGrow = grow, thickness = 0.006,
  gap = 0.20, seg = 24, bottom = false, top = false,
} = {}) {
  seg = denseSeg(seg);
  const base = sliceProfile(profile, y0, y1);
  const outerSections = growProfile(base, grow, depthGrow);
  const innerSections = growProfile(base, grow - thickness, depthGrow - thickness);
  const a0 = Math.PI / 2 + gap;
  const a1 = Math.PI / 2 + Math.PI * 2 - gap;
  const build = (sections, inward) => {
    const position = [];
    const uv = [];
    const index = [];
    const cols = seg + 1;
    for (let j = 0; j < sections.length; j += 1) {
      const s = sections[j];
      for (let i = 0; i <= seg; i += 1) {
        const a = a0 + (a1 - a0) * (i / seg);
        const cs = Math.cos(a);
        const sn = Math.sin(a);
        const depth = sn >= 0 ? s.front : s.back;
        position.push((s.cx ?? 0) + s.rx * cs, s.y, (s.cz ?? 0) + depth * sn);
        uv.push(i / seg, j / Math.max(1, sections.length - 1));
      }
    }
    for (let j = 0; j < sections.length - 1; j += 1) {
      for (let i = 0; i < seg; i += 1) {
        const a = j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (inward) index.push(a, b, c, b, d, c);
        else index.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    if (inward) g.computeVertexNormals();
    else orientOpenShell(g);
    return g;
  };
  const outerGeo = build(outerSections, false);
  const innerGeo = build(innerSections, true);
  // orient inner toward the body axis
  {
    const pos = innerGeo.attributes.position;
    const nrm = innerGeo.attributes.normal;
    let dot = 0;
    for (let i = 0; i < pos.count; i += 1) dot += nrm.getX(i) * pos.getX(i) + nrm.getZ(i) * pos.getZ(i);
    if (dot > 0) {
      const arr = innerGeo.index.array;
      for (let i = 0; i < arr.length; i += 3) { const t = arr[i + 1]; arr[i + 1] = arr[i + 2]; arr[i + 2] = t; }
      innerGeo.index.needsUpdate = true;
      innerGeo.computeVertexNormals();
    }
  }
  // front edge rims: double-sided strips so no angle shows a missing edge
  const rimPos = [];
  const rimUv = [];
  const rimIdx = [];
  const addRim = (edgeI) => {
    const baseIdx = rimPos.length / 3;
    for (let j = 0; j < outerSections.length; j += 1) {
      const s = outerSections[j];
      const si = innerSections[j];
      const a = a0 + (a1 - a0) * (edgeI / seg);
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      const depth = sn >= 0 ? s.front : s.back;
      const idepth = sn >= 0 ? si.front : si.back;
      rimPos.push((s.cx ?? 0) + s.rx * cs, s.y, (s.cz ?? 0) + depth * sn);
      rimPos.push((si.cx ?? 0) + si.rx * cs, s.y, (si.cz ?? 0) + idepth * sn);
      rimUv.push(0, j / Math.max(1, outerSections.length - 1), 1, j / Math.max(1, outerSections.length - 1));
    }
    for (let j = 0; j < outerSections.length - 1; j += 1) {
      const a = baseIdx + j * 2;
      const b = a + 1;
      const c = a + 2;
      const d = c + 1;
      rimIdx.push(a, b, c, b, d, c, a, c, b, b, c, d);
    }
  };
  addRim(0);
  addRim(seg);
  if (bottom) addCapRim(outerSections, innerSections, a0, a1, seg, rimPos, rimUv, rimIdx, false);
  if (top) addCapRim(outerSections, innerSections, a0, a1, seg, rimPos, rimUv, rimIdx, true);
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimPos, 3));
  edgeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rimUv, 2));
  edgeGeo.setIndex(rimIdx);
  edgeGeo.computeVertexNormals();
  return { outer: outerGeo, inner: innerGeo, edge: edgeGeo };
}

function addCapRim(outerSections, innerSections, a0, a1, seg, position, uv, index, top) {
  const j = top ? outerSections.length - 1 : 0;
  const s = outerSections[j];
  const si = innerSections[j];
  const baseIdx = position.length / 3;
  for (let i = 0; i <= seg; i += 1) {
    const a = a0 + (a1 - a0) * (i / seg);
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    const depth = sn >= 0 ? s.front : s.back;
    const idepth = sn >= 0 ? si.front : si.back;
    position.push((s.cx ?? 0) + s.rx * cs, s.y, (s.cz ?? 0) + depth * sn);
    position.push((si.cx ?? 0) + si.rx * cs, si.y, (si.cz ?? 0) + idepth * sn);
    uv.push(i / seg, 0, i / seg, 1);
  }
  for (let i = 0; i < seg; i += 1) {
    const a = baseIdx + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = c + 1;
    index.push(a, b, c, b, d, c, a, c, b, b, c, d);
  }
}

/** A run of raised stitches along a 3D polyline. */
function stitchRun(points, color, { r = 0.0014, dash = 0.006, gap = 0.003, surface = 'cotton', shade = null } = {}) {
  // keep the stitch rhythm readable without spending a box every 9 mm
  gap = Math.max(gap, 0.0145);
  dash = Math.max(dash, 0.0065);
  const out = [];
  const dashGeo = new THREE.BoxGeometry(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const prev = new THREE.Vector3();
  const next = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let k = 0; k < points.length - 1; k += 1) {
    prev.fromArray(points[k]);
    next.fromArray(points[k + 1]);
    dir.subVectors(next, prev);
    const len = dir.length();
    if (len < 1e-6) continue;
    dir.multiplyScalar(1 / len);
    const n = Math.max(1, Math.floor(len / (dash + gap)));
    for (let i = 0; i < n; i += 1) {
      const t = (i + 0.5) / n;
      mid.lerpVectors(prev, next, t);
      q.setFromUnitVectors(up, dir);
      const m = new THREE.Matrix4().compose(mid.clone(), q, new THREE.Vector3(r, Math.min(dash, len / n * 0.62), r));
      out.push(piece(dashGeo, color, shade, m, surface));
    }
  }
  return out;
}

/** A small curved strip on the front of the torso, for zipper tape or pocket lips. */
function frontRibbon(shape, { y0, y1, halfW, cx = 0, offset = 0.024, color, shade, surface, rows = 6 }) {
  return curvedPanel({
    y0, y1,
    widthAt: () => halfW,
    frontAt: (y) => profileAt(torsoAt(shape), y),
    offset,
    color, shade, surface, rows, cols: 4,
  });
}

/** The torso profile with shape modifiers applied (shared by panels and shells). */
function torsoAt(shape = {}, y) {
  const waist = shape.waist ?? 1;
  const chest = shape.chest ?? 1;
  const p = TORSO_PROFILE.map((s) => {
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
  return p;
}

// Shading is driven by the surface normal and the distance from the centre
// line only. An earlier version also brightened downward using the part's local
// y, which put a pale band across every knee and elbow where two parts meet:
// each limb restarted its own gradient at the joint.
const skinShade = (x, y, z, nx, ny, nz) => {
  let k = 0.86 + Math.max(0, ny) * 0.15 + Math.max(0, nz) * 0.07;
  k -= Math.max(0, Math.abs(x) - 0.065) * 0.42;
  k -= Math.max(0, -ny) * 0.10;
  return Math.min(1.08, k);
};

const clothShade = (x, y, z, nx, ny, nz) => {
  let k = 0.84 + Math.max(0, ny) * 0.11;
  k += Math.sin(y * 47 + x * 34) * 0.028;
  k -= Math.max(0, -ny) * 0.075;
  return Math.min(1.04, k);
};

const denimShade = (x, y, z, nx, ny, nz) => {
  let k = 0.88 + Math.max(0, ny) * 0.09;
  k += Math.sin(y * 62 + x * 41) * 0.035;
  k -= Math.max(0, -ny) * 0.05;
  return k;
};

const hairShade = (x, y, z, nx, ny, nz) => {
  let k = 0.74 + Math.max(0, ny) * 0.24 + Math.max(0, nz) * 0.09;
  k += Math.sin(x * 85 + y * 31) * 0.055;
  // A soft side-part groove painted into the cap avoids a floating geometry
  // line while still breaking up the smooth helmet silhouette.
  if (z > 0.02 && y > 0.09 && x > -0.042 && x < -0.022) k *= 0.78;
  return k;
};


/* --------------------------------------------------- painted face texture */

// Face projection in head-local metres. The painted canvas uses this same box
// so every drawn feature lands on the sculpted form underneath it.
// The painted face covers just the face, not a wide empty rectangle around it.
// Tight UVs give a 256 px PS2 face map the useful texel density of a 512 px
// one, so eyes, brows and lips stay crisp instead of blurring into blobs.
const FACE_SPAN_X = 0.105;
const FACE_SPAN_Y = 0.135;
const FACE_SPAN_Y0 = 0.010;
const FACE_CACHE = new Map();

function css(hex, a = 1) {
  // THREE.Color stores linear values; canvas paint needs sRGB bytes.
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
}

function mixHex(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}

/**
 * Resting expressions. Each one moves the brows, dot eyes and mouth, so the
 * roster reads as different people instead of one face with different hair.
 * Values are in head-local metres unless noted.
 */
const FACE_EXPRESSIONS = {
  chill: { mouthW: 1.00, smile: 0.10, smirk: 0.14, open: 0, lipY: 0, lipThick: 1.00, browLift: 0.0010, browTilt: -0.10, browArch: 0.90, browThick: 1.00, eyeScale: 1.00, eyeLift: -0.0004, eyeTilt: 0.10 },
  tired: { mouthW: 0.94, smile: -0.06, smirk: 0, open: 0, lipY: -0.0010, lipThick: 0.95, browLift: -0.0012, browTilt: 0.18, browArch: 0.60, browThick: 1.05, eyeScale: 0.94, eyeLift: -0.0012, eyeTilt: 0.06 },
  cheerful: { mouthW: 1.05, smile: 0.22, smirk: 0, open: 0.0046, lipY: 0.0008, lipThick: 1.10, browLift: 0.0030, browTilt: 0.10, browArch: 1.35, browThick: 0.95, eyeScale: 1.06, eyeLift: 0.0008, eyeTilt: 0.12 },
  grin: { mouthW: 1.12, smile: 0.26, smirk: 0, open: 0.0074, lipY: 0.0004, lipThick: 1.05, browLift: 0.0024, browTilt: 0.05, browArch: 1.25, browThick: 1.00, eyeScale: 1.05, eyeLift: 0.0004, eyeTilt: 0.12 },
  smug: { mouthW: 1.04, smile: 0.12, smirk: 0.42, open: 0, lipY: 0.0004, lipThick: 1.00, browLift: 0.0010, browTilt: -0.18, browArch: 1.00, browThick: 1.05, eyeScale: 0.98, eyeLift: 0.0000, eyeTilt: 0.14, browWink: 0.7 },
  cool: { mouthW: 1.02, smile: 0.14, smirk: 0.30, open: 0, lipY: 0.0002, lipThick: 1.05, browLift: 0.0008, browTilt: -0.12, browArch: 1.05, browThick: 1.00, eyeScale: 0.98, eyeLift: 0.0002, eyeTilt: 0.12 },
  stern: { mouthW: 1.02, smile: -0.04, smirk: 0, open: 0, lipY: -0.0006, lipThick: 0.95, browLift: -0.0008, browTilt: -0.38, browArch: 0.70, browThick: 1.35, eyeScale: 0.95, eyeLift: 0.0000, eyeTilt: 0.08 },
  determined: { mouthW: 0.98, smile: 0.02, smirk: 0.10, open: 0, lipY: 0.0000, lipThick: 0.95, browLift: -0.0004, browTilt: -0.28, browArch: 0.85, browThick: 1.25, eyeScale: 1.00, eyeLift: 0.0002, eyeTilt: 0.10 },
  wobbly: { mouthW: 0.95, smile: 0.12, smirk: -0.12, open: 0.0026, lipY: 0.0000, lipThick: 1.00, browLift: 0.0032, browTilt: 0.42, browArch: 1.20, browThick: 1.00, eyeScale: 1.08, eyeLift: 0.0006, eyeTilt: 0.08 },
  mischief: { mouthW: 1.06, smile: 0.24, smirk: 0.18, open: 0.0060, lipY: 0.0004, lipThick: 1.08, browLift: 0.0018, browTilt: -0.14, browArch: 1.20, browThick: 1.00, eyeScale: 1.06, eyeLift: 0.0004, eyeTilt: 0.14 },
  heroic: { mouthW: 1.04, smile: 0.18, smirk: 0, open: 0.0054, lipY: 0.0006, lipThick: 1.05, browLift: 0.0022, browTilt: 0.14, browArch: 1.10, browThick: 1.20, eyeScale: 1.02, eyeLift: 0.0004, eyeTilt: 0.10 },
  deadpan: { mouthW: 0.90, smile: 0.00, smirk: 0, open: 0, lipY: -0.0008, lipThick: 0.95, browLift: 0.0006, browTilt: -0.12, browArch: 0.55, browThick: 0.90, eyeScale: 0.96, eyeLift: 0.0002, eyeTilt: 0.06 },
  snarl: { mouthW: 1.08, smile: 0.06, smirk: -0.16, open: 0.0064, lipY: -0.0004, lipThick: 1.00, browLift: -0.0010, browTilt: -0.45, browArch: 0.70, browThick: 1.30, eyeScale: 0.98, eyeLift: 0.0008, eyeTilt: 0.12 },
};

/**
 * Draw a painted character face into a canvas: skin mottling, baked form
 * shading, cartoon dot eyes, expression brows, nostrils and lips.
 * This is the PS2-era painted-face approach: the planes come from geometry and
 * the soft detail (dot eyes, brows, lip colour) comes from the map.
 */
/**
 * PS2-style painted face: a 256 px hand-painted map with baked plane lighting,
 * big readable eyes, chunky brows, flat lips and stubble. The research pass
 * pulled traits from Max Payne (baked photo-style shading and stubble), Half-Life
 * PS2 (low-res readable face maps), Jak & Daxter (big expressive cartoon eyes)
 * and FlatOut (bold, simple low-poly driver faces). The face geometry supplies
 * the nose and jaw; this map supplies the painted planes and features.
 */
function paintedFaceTexture(eyeColor, face, opts = {}) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const female = face.lashes === true;
  const ex = FACE_EXPRESSIONS[face.expression] || FACE_EXPRESSIONS.chill;
  const frame = opts.frame || 'open';
  const key = ['ps2', C.skin, C.hair, C.brow, C.lip, eyeColor, face.jaw, face.cheek, face.chin,
    face.eye, face.brow, face.lip, face.nose, face.eyeGap, face.lashes, face.colorEyes ? 1 : 0,
    face.expression || 'chill', opts.beard || 'none', opts.beardColor ?? '', frame].join('|');
  if (FACE_CACHE.has(key)) return FACE_CACHE.get(key);

  // PS2 hero faces commonly used a 256 px map. At 256 the painted shapes stay
  // bold instead of dissolving into smooth airbrushed gradients.
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let seed = 0;
  for (let i = 0; i < key.length; i += 1) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const X = (x) => size * (0.5 + x / (2 * FACE_SPAN_X));
  const Y = (y) => size * (0.5 - (y - FACE_SPAN_Y0) / (2 * FACE_SPAN_Y));
  const RX = (r) => Math.max(0.7, r * size / (2 * FACE_SPAN_X));
  const RY = (r) => Math.max(0.7, r * size / (2 * FACE_SPAN_Y));
  // One screen pixel of the old soft map now covers about 2.2 px here, so
  // line widths are scaled up to keep the bold painted PS2 edges.
  const K = size / 112;
  const ell = (x, y, rx, ry, rot = 0) => {
    ctx.beginPath();
    ctx.ellipse(X(x), Y(y), RX(rx), RY(ry), rot, 0, Math.PI * 2);
  };
  const fillEll = (x, y, rx, ry, color, rot = 0) => {
    ell(x, y, rx, ry, rot); ctx.fillStyle = color; ctx.fill();
  };
  const poly = (pts, color) => {
    ctx.beginPath();
    ctx.moveTo(X(pts[0][0]), Y(pts[0][1]));
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(X(pts[i][0]), Y(pts[i][1]));
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  };
  const stroke = (pts, color, width, alpha = 1) => {
    ctx.strokeStyle = css(color, alpha);
    ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(X(pts[0][0]), Y(pts[0][1]));
    if (pts.length === 3) ctx.quadraticCurveTo(X(pts[1][0]), Y(pts[1][1]), X(pts[2][0]), Y(pts[2][1]));
    else for (let i = 1; i < pts.length; i += 1) ctx.lineTo(X(pts[i][0]), Y(pts[i][1]));
    ctx.stroke();
  };

  // Limited, punchy skin palette. PS2 artists painted with a handful of tones
  // and let the texture carry the light, instead of relying on a smooth shader.
  const skinBase = mixHex(C.skin, C.skinWarm, 0.04);
  const skinLight = mixHex(C.skin, 0xffe8c8, 0.20);
  const skinHi = mixHex(C.skin, 0xfff2da, 0.30);
  const skinWarm = mixHex(C.skinWarm, 0xc85545, 0.28);
  const skinDark = mixHex(C.skinShade, 0x2a1710, 0.30);
  const skinDeep = mixHex(C.skinShade, 0x1a0d09, 0.56);

  ctx.fillStyle = css(skinBase);
  ctx.fillRect(0, 0, size, size);

  // Broad brush dabs: hand-painted unevenness, not pores or film grain.
  for (let i = 0; i < 56; i += 1) {
    const x = (rnd() * 2 - 1) * FACE_SPAN_X;
    const y = (rnd() * 2 - 1) * FACE_SPAN_Y;
    const pick = rnd();
    const col = pick < 0.36 ? skinWarm : pick < 0.70 ? skinDark : skinLight;
    fillEll(x, y, 0.007 + rnd() * 0.018, 0.006 + rnd() * 0.016, css(col, 0.035 + rnd() * 0.05));
  }
  for (let i = 0; i < 90; i += 1) {
    const x = (rnd() * 2 - 1) * 0.070;
    const y = 0.012 + (rnd() * 2 - 1) * 0.055;
    fillEll(x, y, 0.0010, 0.0010, css(mixHex(C.skin, 0x5f3828, 0.45), 0.10 + rnd() * 0.10));
  }

  // --- Baked plane lighting -------------------------------------------------
  // Side planes roll into shadow.
  for (const side of [-1, 1]) {
    const g = ctx.createLinearGradient(X(side * 0.048), 0, X(side * 0.122), 0);
    g.addColorStop(0, css(skinDark, 0));
    g.addColorStop(0.55, css(skinDark, 0.16));
    g.addColorStop(1, css(skinDeep, 0.32));
    ctx.fillStyle = g;
    ctx.fillRect(side > 0 ? X(0.048) : 0, 0, X(0.122) - X(0.048), size);
  }
  // Shadow cast by the hairline on the top of the forehead.
  {
    const g = ctx.createLinearGradient(0, Y(0.112), 0, Y(0.068));
    g.addColorStop(0, css(skinDeep, 0.24));
    g.addColorStop(0.55, css(skinDark, 0.12));
    g.addColorStop(1, css(skinDark, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, Y(0.060));
  }
  // Forehead highlight and temple shade: a broad flat lit plane.
  fillEll(-0.004, 0.078, 0.048, 0.020, css(skinLight, 0.12));
  for (const sx of [-1, 1]) {
    fillEll(sx * 0.062, 0.072, 0.015, 0.022, css(skinDark, 0.12));
    // brow ridge drops into a socket shadow
    fillEll(sx * 0.034, 0.047, 0.024, 0.009, css(skinDark, 0.15));
  }

  // Eye sockets, cheeks, hollows, jaw and chin planes.
  const eyeGap = face.eyeGap ?? 1;
  const eyeSize = face.eye ?? 1;
  const eyeX = 0.0338 * eyeGap;
  const eyeY = 0.0258 + (ex.eyeLift ?? 0);
  const eyScale = eyeSize * (ex.eyeScale ?? 1);
  for (const sx of [-1, 1]) {
    fillEll(sx * 0.052, -0.020, 0.023, 0.016, css(skinWarm, 0.14));
    poly([[sx * 0.058, -0.024], [sx * 0.088, -0.036], [sx * 0.079, -0.068], [sx * 0.060, -0.052]], css(skinDark, 0.10));
    fillEll(sx * 0.064, -0.084, 0.023, 0.029, css(skinDark, 0.12));
  }
  // Nose planes: soft side walls and a shadow under the tip.
  for (const sx of [-1, 1]) {
    poly([[sx * 0.0048, 0.040], [sx * 0.013, 0.035], [sx * 0.018, -0.010], [sx * 0.011, -0.019], [sx * 0.0056, -0.013]], css(skinDark, 0.18));
  }
  fillEll(0, -0.034, 0.018, 0.0065, css(skinDark, 0.24));
  fillEll(0, -0.0405, 0.008, 0.004, css(skinDark, 0.11));
  // Under-jaw shadow and chin block.
  {
    const g = ctx.createLinearGradient(0, Y(-0.096), 0, Y(-0.165));
    g.addColorStop(0, css(skinDark, 0));
    g.addColorStop(0.55, css(skinDark, 0.16));
    g.addColorStop(1, css(skinDeep, 0.32));
    ctx.fillStyle = g;
    ctx.fillRect(0, Y(-0.094), size, size - Y(-0.094));
  }
  fillEll(0, -0.099, 0.022, 0.013, css(skinLight, 0.14));

  // Stubble and beard foundation, painted before the lips so the mouth stays
  // crisp on top. This is the gritty Max Payne / FlatOut lower-face shadow.
  const beardTone = mixHex(opts.beardColor ?? C.brow, C.skinShade, 0.46);
  if (opts.beard === 'full') {
    ctx.fillStyle = css(beardTone, 0.40);
    ctx.fillRect(0, Y(-0.028), size, size - Y(-0.028));
    for (const sx of [-1, 1]) fillEll(sx * 0.060, -0.036, 0.040, 0.042, css(beardTone, 0.42));
  } else if (!female) {
    {
      const g = ctx.createLinearGradient(0, Y(-0.028), 0, Y(-0.135));
      const top = opts.beard === 'stubble' ? 0 : 0.02;
      const bot = opts.beard === 'stubble' ? 0.20 : 0.09;
      g.addColorStop(0, css(beardTone, 0));
      g.addColorStop(0.5, css(beardTone, (top + bot) * 0.55));
      g.addColorStop(1, css(beardTone, bot));
      ctx.fillStyle = g;
      ctx.fillRect(0, Y(-0.026), size, Y(-0.140) - Y(-0.026));
    }
    fillEll(0, -0.0415, 0.026, 0.0055, css(beardTone, opts.beard === 'stubble' ? 0.16 : 0.07));
    for (let i = 0; i < 150; i += 1) {
      const x = (rnd() * 2 - 1) * 0.060;
      const y = -0.031 - rnd() * 0.082;
      if (Math.abs(x) < 0.025 && y > -0.063) continue;
      ctx.fillStyle = css(beardTone, 0.10 + rnd() * 0.14);
      ctx.fillRect(X(x), Y(y), 1, 1);
    }
  }

  // --- Eyes: big flat PS2 cartoon eyes, Jak & Daxter style ----------------
  const sw = 0.0140 * eyScale;
  const sh = 0.0120 * eyScale;
  const irisR = 0.0114 * eyScale;
  const colorEyes = face.colorEyes === true;
  const baseEye = colorEyes ? eyeColor : (C.eyeBrown ?? eyeColor);
  const rimCol = mixHex(baseEye, 0x0b0706, colorEyes ? 0.70 : 0.62);
  const irisCol = colorEyes ? mixHex(eyeColor, 0x103a52, 0.40) : mixHex(baseEye, 0xa06c3c, 0.50);
  const irisDark = mixHex(irisCol, 0x140b08, 0.55);
  const scleraCol = mixHex(C.eye, 0xe8d6ba, 0.52);
  const blink = frame === 'blink';
  const wideEye = ['wobbly', 'cheerful', 'grin', 'mischief', 'heroic', 'snarl'].includes(face.expression);
  const tiredEye = face.expression === 'tired';
  // An almond eye opening: wide, with an arched upper lid and a round lower lid.
  // The iris is clipped by this shape, so the eyelid covers its top naturally
  // instead of a separate skin patch being painted over the eye.
  const topH = sh * (wideEye ? 1.00 : tiredEye ? 0.68 : 0.82);
  const botH = sh * (wideEye ? 1.04 : tiredEye ? 0.90 : 0.98);
  for (const sx of [-1, 1]) {
    const ex0 = sx * eyeX;
    const eyePath = (scale, extra = 0) => {
      const w = sw * scale;
      const th = topH * scale + extra;
      const bh = botH * scale + extra;
      ctx.beginPath();
      ctx.moveTo(X(ex0 - w), Y(eyeY - 0.0004));
      ctx.quadraticCurveTo(X(ex0 - w * 0.42), Y(eyeY + th * 1.10), X(ex0), Y(eyeY + th));
      ctx.quadraticCurveTo(X(ex0 + w * 0.42), Y(eyeY + th * 1.10), X(ex0 + w), Y(eyeY - 0.0004));
      ctx.quadraticCurveTo(X(ex0 + w * 0.46), Y(eyeY - bh * 1.08), X(ex0), Y(eyeY - bh));
      ctx.quadraticCurveTo(X(ex0 - w * 0.46), Y(eyeY - bh * 1.08), X(ex0 - w), Y(eyeY - 0.0004));
      ctx.closePath();
    };
    if (blink) {
      ctx.strokeStyle = css(rimCol, 0.96);
      ctx.lineWidth = 3.4 * K; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(X(ex0 - sw), Y(eyeY - 0.0004));
      ctx.quadraticCurveTo(X(ex0), Y(eyeY - sh * 0.66), X(ex0 + sw), Y(eyeY - 0.0004));
      ctx.stroke();
      stroke([[ex0 - sw * 0.8, eyeY - sh * 0.36], [ex0, eyeY - sh * 0.80], [ex0 + sw * 0.8, eyeY - sh * 0.36]], mixHex(rimCol, skinWarm, 0.4), 1.2 * K, 0.5);
    } else {
      // heavy dark eye rim, warm sclera, then clip the iris to the almond
      ctx.fillStyle = css(rimCol);
      eyePath(1.13, 0.0022); ctx.fill();
      ctx.fillStyle = css(scleraCol);
      eyePath(1.0); ctx.fill();
      ctx.save();
      eyePath(1.0); ctx.clip();
      const ix = ex0;
      const iy = eyeY - 0.0005;
      // The iris fills almost the whole eye, like Jak & Daxter: only small
      // cream corners of sclera show, so the eye never reads as a googly ring.
      ctx.fillStyle = css(mixHex(rimCol, 0x070504, 0.35));
      ell(ix, iy, irisR + 0.0007, irisR + 0.0007); ctx.fill();
      ctx.fillStyle = css(irisCol);
      ell(ix, iy, irisR, irisR); ctx.fill();
      ctx.fillStyle = css(irisDark, 0.24);
      ell(ix, iy + irisR * 0.72, irisR * 0.96, irisR * 0.44); ctx.fill();
      ctx.fillStyle = css(mixHex(irisCol, 0x050403, 0.95));
      ell(ix, iy, irisR * 0.46, irisR * 0.48); ctx.fill();
      // crisp catchlight: one big dot, one tiny
      ctx.fillStyle = 'rgba(255,252,240,0.96)';
      ell(ix - irisR * 0.34, iy + irisR * 0.34, irisR * 0.22, irisR * 0.22); ctx.fill();
      ctx.fillStyle = 'rgba(255,250,236,0.46)';
      ell(ix + irisR * 0.32, iy - irisR * 0.32, irisR * 0.09, irisR * 0.09); ctx.fill();
      ctx.restore();
      // thick upper lash line on the arched lid and a thin lower lid line
      ctx.strokeStyle = css(rimCol, 0.98);
      ctx.lineWidth = 2.2 * K; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(X(ex0 - sw), Y(eyeY - 0.0004));
      ctx.quadraticCurveTo(X(ex0 - sw * 0.42), Y(eyeY + topH * 1.10), X(ex0), Y(eyeY + topH));
      ctx.quadraticCurveTo(X(ex0 + sw * 0.42), Y(eyeY + topH * 1.10), X(ex0 + sw), Y(eyeY - 0.0004));
      ctx.stroke();
      ctx.strokeStyle = css(mixHex(skinShade, 0x5c2f22, 0.3), 0.50);
      ctx.lineWidth = 1.2 * K; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(X(ex0 - sw), Y(eyeY - 0.0004));
      ctx.quadraticCurveTo(X(ex0 - sw * 0.46), Y(eyeY - botH * 1.08), X(ex0), Y(eyeY - botH));
      ctx.quadraticCurveTo(X(ex0 + sw * 0.46), Y(eyeY - botH * 1.08), X(ex0 + sw), Y(eyeY - 0.0004));
      ctx.stroke();
    }
    if (female) {
      for (let i = 0; i < 2; i += 1) {
        const lx = sx * (eyeX + sw * (0.78 + i * 0.18));
        const ly = eyeY + sh * (0.42 - i * 0.34);
        stroke([[lx, ly], [lx + sx * 0.0042, ly + 0.0026], [lx + sx * 0.0060, ly + 0.0040]], rimCol, 1.8 * K, 0.88);
      }
    }

    // --- Chunky painted eyebrow, shaped by the expression -------------------
    const browLift = (ex.browLift ?? 0) + (face.eye - 1) * 0.004;
    const browThick = 2.9 * K * (face.brow ?? 1) * (ex.browThick ?? 1);
    const tiltB = (ex.browTilt ?? 0) * 0.0065;
    const arch = (ex.browArch ?? 1) * 0.0052;
    const wink = sx > 0 ? (ex.browWink ?? 0) : 0;
    const b0 = [sx * (eyeX - sw * 0.86), eyeY + 0.0184 + browLift + tiltB + wink * 0.0030];
    const b2 = [sx * (eyeX + sw * 1.02), eyeY + 0.0194 + browLift - tiltB * 0.35 + wink * 0.0030];
    const b1 = [sx * (eyeX + sw * 0.10), eyeY + 0.0192 + browLift + arch + wink * 0.0030];
    const browCol = mixHex(C.brow, 0x1c110c, 0.36);
    stroke([b0, b1, b2], browCol, browThick, 0.98);
    // one lighter upper stroke and a darker underside give the brow a painted edge
    stroke([[b0[0] + sx * 0.001, b0[1] + 0.0010], [b1[0], b1[1] + 0.0012], [b2[0] - sx * 0.001, b2[1] + 0.0008]], mixHex(C.brow, C.skin, 0.24), 1.1 * K, 0.45);
    stroke([[b0[0], b0[1] - 0.0012], [b1[0], b1[1] - 0.0010], [b2[0], b2[1] - 0.0010]], skinDeep, 1.0 * K, 0.22);
  }

  // Nose finishing: crisp nostrils and alar crease.
  for (const sx of [-1, 1]) {
    fillEll(sx * 0.0085, -0.0268, 0.0026, 0.0015, css(skinDeep, 0.88), sx * 0.25);
    stroke([[sx * 0.0122, -0.013], [sx * 0.0160, -0.021], [sx * 0.0124, -0.029]], skinDeep, 1.2 * K, 0.42);
  }

  // --- Flat painted mouth ----------------------------------------------------
  const mouthW = 0.0248 * Math.min(1.25, Math.max(0.82, face.lip ?? 1)) * (ex.mouthW ?? 1);
  const lipY = -0.0530 + (ex.lipY ?? 0);
  const smile = (ex.smile ?? 0.1) * mouthW;
  const smirk = (ex.smirk ?? 0) * mouthW;
  const openH = ex.open ?? 0;
  const cornerL = lipY + smile - smirk;
  const cornerR = lipY + smile + smirk;
  const midY = lipY - smile * 0.55;
  const ctrlY = midY * 2 - (cornerL + cornerR) * 0.5;
  const lipBase = mixHex(C.lip, female ? 0xab4450 : 0x8a3934, female ? 0.50 : 0.42);
  const upperCol = mixHex(lipBase, C.skinShade, 0.12);
  const lowerCol = mixHex(lipBase, 0xffc1b0, 0.14);
  const lipT = ex.lipThick ?? 1;
  const upperH = 0.0058 * lipT;
  const lowerH = 0.0082 * lipT;
  const mouthLine = mixHex(lipBase, 0x1e0a0a, 0.72);
  // upper lip
  ctx.beginPath();
  ctx.moveTo(X(-mouthW), Y(cornerL));
  ctx.quadraticCurveTo(X(-mouthW * 0.5), Y(midY + upperH * 1.15), X(-0.0030), Y(midY + upperH * 0.92));
  ctx.quadraticCurveTo(X(0), Y(midY + upperH * 0.62), X(0.0030), Y(midY + upperH * 0.92));
  ctx.quadraticCurveTo(X(mouthW * 0.5), Y(midY + upperH * 1.15), X(mouthW), Y(cornerR));
  ctx.quadraticCurveTo(X(0), Y(ctrlY), X(-mouthW), Y(cornerL));
  ctx.closePath();
  ctx.fillStyle = css(upperCol); ctx.fill();
  // lower lip: flat fill, then one painted highlight block
  ctx.beginPath();
  ctx.moveTo(X(-mouthW * 0.94), Y(cornerL - 0.0004));
  ctx.quadraticCurveTo(X(0), Y(ctrlY + 0.0006), X(mouthW * 0.94), Y(cornerR - 0.0004));
  ctx.quadraticCurveTo(X(mouthW * 0.55), Y(midY - lowerH * 1.15), X(0), Y(midY - lowerH));
  ctx.quadraticCurveTo(X(-mouthW * 0.55), Y(midY - lowerH * 1.15), X(-mouthW * 0.94), Y(cornerL - 0.0004));
  ctx.closePath();
  ctx.fillStyle = css(lowerCol); ctx.fill();
  fillEll(-mouthW * 0.10, midY - lowerH * 0.44, mouthW * 0.36, 0.0016, css(mixHex(lowerCol, 0xffffff, 0.5), 0.42));

  if (openH > 0.0008) {
    const top = midY + 0.0012;
    const bot = midY - openH;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(X(-mouthW * 0.86), Y(cornerL + 0.0002));
    ctx.quadraticCurveTo(X(0), Y(top + 0.0008), X(mouthW * 0.86), Y(cornerR + 0.0002));
    ctx.quadraticCurveTo(X(mouthW * 0.55), Y(bot), X(0), Y(bot - 0.0008));
    ctx.quadraticCurveTo(X(-mouthW * 0.55), Y(bot), X(-mouthW * 0.86), Y(cornerL + 0.0002));
    ctx.closePath();
    ctx.fillStyle = css(mixHex(lipBase, 0x160808, 0.80)); ctx.fill();
    ctx.clip();
    // single block of upper teeth with two painted tooth gaps
    const teethH = Math.min(openH * 0.54, 0.0044);
    ctx.fillStyle = 'rgba(246,238,220,0.97)';
    ctx.beginPath();
    ctx.ellipse(X(0), Y(top + 0.0006), RX(mouthW * 0.78), RY(teethH), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = css(skinDark, 0.55);
    ctx.lineWidth = 1.1 * K;
    for (const tx of [-0.5, 0, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(X(mouthW * tx), Y(top + 0.0014));
      ctx.lineTo(X(mouthW * tx), Y(top - teethH * 0.9));
      ctx.stroke();
    }
    // hint of tongue at the bottom of big laughs
    if (openH > 0.0052) fillEll(0, bot + 0.0005, mouthW * 0.40, Math.min(0.0026, openH * 0.36), css(mixHex(lipBase, 0xc45a58, 0.3), 0.8));
    ctx.restore();
  }
  // bold painted parting line and dark corners
  stroke([[-mouthW, cornerL], [0, ctrlY], [mouthW, cornerR]], mouthLine, 1.9 * K, 0.90);
  for (const [sx, cy] of [[-1, cornerL], [1, cornerR]]) {
    fillEll(sx * mouthW, cy + 0.0002, 0.0022, 0.0018, css(skinDeep, 0.55));
  }
  // shadow under the lower lip
  fillEll(0, midY - lowerH - 0.0065, 0.024, 0.0062, css(skinDeep, 0.36));
  // laugh lines
  for (const sx of [-1, 1]) {
    stroke([[sx * 0.016, -0.036], [sx * 0.026, -0.045], [sx * 0.031, -0.058]], skinDeep, 1.2 * K, 0.28);
  }
  // frown lines between the brows for the tougher expressions
  if (['stern', 'determined', 'snarl', 'smug'].includes(face.expression)) {
    for (const sx of [-1, 1]) stroke([[sx * 0.006, 0.050], [sx * 0.005, 0.056], [sx * 0.0045, 0.061]], skinDeep, 1.2 * K, 0.32);
  }

  // Reserved plain-skin swatch in the top-left corner for the back of the skull
  // and other places that should not show a face feature.
  ctx.fillStyle = css(skinBase);
  ctx.fillRect(0, 0, 8, 8);

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  // PS2 textures were point/bilinear with no anisotropic filtering.
  texture.anisotropy = 1;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  texture.userData = { faceTexture: true, ps2Face: true, size };
  if (FACE_CACHE.size > 48) {
    const old = FACE_CACHE.keys().next().value;
    const oldTex = FACE_CACHE.get(old);
    if (oldTex && oldTex.dispose) oldTex.dispose();
    FACE_CACHE.delete(old);
  }
  FACE_CACHE.set(key, texture);
  return texture;
}

function applyFaceUV(geometry) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > -0.02) {
      const u = 0.5 + x / (2 * FACE_SPAN_X);
      const v = 0.5 - (y - FACE_SPAN_Y0) / (2 * FACE_SPAN_Y);
      uv.setXY(i, Math.min(0.995, Math.max(0.005, u)), Math.min(0.995, Math.max(0.005, v)));
    } else {
      // back of the skull samples the plain skin swatch (hidden by hair/caps)
      uv.setXY(i, 0.014, 0.014);
    }
  }
  uv.needsUpdate = true;
}

/** Add the painted head mesh on its own material, after the body part merge. */
function addPaintedFace(stage, pieces, mat, eyeColor, opts = {}) {
  const geo = pieces.faceGeo;
  if (!geo) return null;
  const tex = paintedFaceTexture(eyeColor, opts.face || {}, opts);
  if (!tex) return null;
  const material = applyPs2Output(new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 1.0,
    metalness: 0.0,
    envMap: mat.envMap || null,
    envMapIntensity: 0.0,
  }), 'ouch-ps2-face-1');
  material.name = (opts.faceKey || 'flyer') + '-face';
  material.userData = { characterMaterial: 'face', ps2Face: true };
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.ownedGeometry = true;
  mesh.userData.faceMesh = true;
  stage.add(mesh);
  // Remember what the face needs to blink. The texture is swapped between the
  // open and closed frames, so the face is alive without rebuilding geometry.
  let seed = 0;
  const faceKey = opts.faceKey || 'flyer';
  for (let i = 0; i < faceKey.length; i += 1) seed = (seed * 31 + faceKey.charCodeAt(i)) >>> 0;
  stage.userData.faceAnim = {
    mesh, eyeColor, face: opts.face || {}, opts, seed: seed % 1000, frame: 'open', blink: null,
  };
  return mesh;
}

/**
 * Blink the painted face on a head group. Call once per frame with a time in
 * seconds. Each character has its own blink rhythm, so faces never move as one.
 */
export function animateFace(headGroup, time) {
  if (!headGroup) return;
  const stage = headGroup.children && headGroup.children[0] ? headGroup.children[0] : headGroup;
  const anim = stage && stage.userData && stage.userData.faceAnim;
  if (!anim || !anim.mesh) return;
  const seed = anim.seed || 0;
  const period = 2.9 + (seed % 9) * 0.33;
  const phase = ((time + seed * 0.137) % period + period) % period;
  const want = phase < 0.12 ? 'blink' : 'open';
  if (want === anim.frame) return;
  if (want === 'blink' && !anim.blink) {
    anim.blink = paintedFaceTexture(anim.eyeColor, anim.face, { ...anim.opts, frame: 'blink' });
  }
  const tex = want === 'blink' ? anim.blink : paintedFaceTexture(anim.eyeColor, anim.face, anim.opts);
  if (!tex) return;
  anim.frame = want;
  anim.mesh.material.map = tex;
  anim.mesh.material.needsUpdate = true;
}

function buildHead(eyeColor = C.eyeBrown, opts = {}) {
  const face = Object.assign({
    jaw: 1, cheek: 1, chin: 1, neck: 1, eye: 1, brow: 1, lip: 1, nose: 1,
    eyeGap: 1, lashes: false,
  }, opts.face || {});
  // The jaw and cheek zones are different parts of the same skull, so a narrow
  // feminine jaw can sit under the same forehead a square male face uses.
  const faceWidth = (y) => {
    const jaw = Math.min(1, Math.max(0, (0.02 - y) / 0.14));
    const cheek = Math.exp(-(((y + 0.018) / 0.065) ** 2));
    const crown = Math.min(1, Math.max(0, (y - 0.055) / 0.08));
    // 0.95 keeps the skull in proportion with a 0.22 m head: the earlier 1.0
    // made every character look like a child with a wide face
    // cheeks get a little width at their own height, so the skull has a
    // cheekbone line instead of a single egg-shaped curve
    // The jaw and chin factors are deliberately gentle: a strong multiplier
    // here gave every flyer the same heavy lantern jaw.
    return 0.93 * (1 + (face.jaw - 1) * jaw * 0.42 + (face.cheek - 1) * cheek * 0.38
      + face.cheek * cheek * 0.012
      + (face.chin - 1) * jaw * 0.08 + (face.neck - 1) * crown * 0.2);
  };
  const faceDepth = (y) => {
    const jaw = Math.min(1, Math.max(0, (0.02 - y) / 0.14));
    return 1 + (face.jaw - 1) * jaw * 0.18 + (face.chin - 1) * jaw * 0.10;
  };
  const skullSections = [
    // A human head is roughly two-thirds as wide as it is deep and barely
    // wider than a hand. The old 0.110 half-width made a 22 cm wide face on a
    // 24 cm tall head, which is why every character read as a mask.
    { y: -0.106, rx: 0.022, front: 0.040, back: 0.030, cz: 0.016 },
    { y: -0.097, rx: 0.036, front: 0.056, back: 0.042, cz: 0.012 },
    { y: -0.084, rx: 0.054, front: 0.078, back: 0.060, cz: 0.008 },
    { y: -0.070, rx: 0.066, front: 0.088, back: 0.074, cz: 0.004 },
    { y: -0.054, rx: 0.075, front: 0.095, back: 0.085, cz: 0.002 },
    { y: -0.032, rx: 0.084, front: 0.101, back: 0.094, cz: 0.000 },
    { y: -0.008, rx: 0.091, front: 0.104, back: 0.099, cz: -0.001 },
    { y: 0.020, rx: 0.086, front: 0.102, back: 0.103, cz: -0.003 },
    { y: 0.054, rx: 0.078, front: 0.098, back: 0.104, cz: -0.005 },
    { y: 0.086, rx: 0.071, front: 0.090, back: 0.099, cz: -0.007 },
    { y: 0.112, rx: 0.060, front: 0.072, back: 0.083, cz: -0.008 },
    { y: 0.130, rx: 0.034, front: 0.040, back: 0.048, cz: -0.008 },
  ].map((s) => ({
    ...s,
    rx: s.rx * faceWidth(s.y),
    front: s.front * faceDepth(s.y),
    back: s.back * faceDepth(s.y),
  }));
  // A point on the front of the skull at an x fraction (0 centre, +/-1 edge),
  // so stubble follows the real jaw instead of floating beside it.
  const skullAt = (y) => {
    if (y <= skullSections[0].y) return skullSections[0];
    for (let i = 1; i < skullSections.length; i += 1) {
      const a = skullSections[i - 1];
      const b = skullSections[i];
      if (y <= b.y) {
        const t = (y - a.y) / (b.y - a.y);
        return {
          y,
          rx: a.rx + (b.rx - a.rx) * t,
          front: a.front + (b.front - a.front) * t,
          cz: a.cz + (b.cz - a.cz) * t,
        };
      }
    }
    return skullSections[skullSections.length - 1];
  };
  const facePoint = (fx, y, out = 0.0035) => {
    const f = skullAt(y);
    const q = Math.sqrt(Math.max(0.02, 1 - fx * fx));
    return [fx * f.rx, y, f.cz + f.front * q + out];
  };
  // PS2 heads were built from a few dozen faces per ring. Fewer segments keep
  // the silhouette and shading planes readable instead of glass-smooth.
  const skull = loft(skullSections, 44);

  const pieces = [];
  const painted = typeof document !== 'undefined' && typeof document.createElement === 'function';
  if (painted) {
    applyFaceUV(skull);
    pieces.faceGeo = skull;
    pieces.faceOpts = { eyeColor, face };
  } else {
    pieces.push(piece(skull, C.skin, skinShade));
  }

  // Round the underside of the jaw so the head does not end on a flat cap
  // when the menu camera looks slightly upward.
  const chinUnder = loft(
    [
      { y: -0.122, rx: 0.010, front: 0.026, back: 0.018, cz: 0.022 },
      { y: -0.112, rx: 0.022, front: 0.040, back: 0.028, cz: 0.018 },
      { y: -0.101, rx: 0.036, front: 0.054, back: 0.040, cz: 0.013 },
      { y: -0.089, rx: 0.050, front: 0.070, back: 0.054, cz: 0.008 },
    ].map((s) => ({ ...s, rx: s.rx * face.chin * 0.74, front: s.front * (1 + (face.chin - 1) * 0.3) })),
    18,
    { capTop: false }
  );
  pieces.push(piece(chinUnder, C.skin, skinShade));

  // Neck bridge. The torso also has a neck; the overlap is intentional so the
  // eleven-body ragdoll cannot show a gap during a tumble.
  const neck = loft(
    [
      { y: -0.205, rx: 0.064, front: 0.066, back: 0.061, cz: -0.002 },
      { y: -0.160, rx: 0.061, front: 0.063, back: 0.058, cz: -0.002 },
      { y: -0.115, rx: 0.058, front: 0.060, back: 0.056, cz: 0.0 },
    ].map((s) => ({ ...s, rx: s.rx * face.neck * 0.88, front: s.front * face.neck * 0.88, back: s.back * face.neck * 0.88 })),
    20,
    { capBottom: false, capTop: false }
  );
  pieces.push(piece(neck, C.skin, skinShade));

  // Sculpted nose: a continuous bridge rising from the brow, a rounded tip and
  // two alar wings. The paint adds the side shadow, tip highlight and nostrils.
  const noseTip = new THREE.SphereGeometry(1, 14, 10);
  pieces.push(piece(noseTip, C.skin, skinShade, matrix(0, -0.0168, 0.1018, 0, 0, 0,
    0.0120 * face.nose, 0.0098 * face.nose, 0.0098 * face.nose), 'skin'));
  const noseBridge = loft(
    [
      { y: 0.032, rx: 0.0075, front: 0.0025, back: 0.0030, cz: 0.0955 },
      { y: 0.018, rx: 0.0090, front: 0.0042, back: 0.0030, cz: 0.0975 },
      { y: 0.002, rx: 0.0115, front: 0.0064, back: 0.0030, cz: 0.0995 },
      { y: -0.010, rx: 0.0145, front: 0.0082, back: 0.0030, cz: 0.1008 },
      { y: -0.018, rx: 0.0165, front: 0.0094, back: 0.0030, cz: 0.1012 },
    ].map((r) => ({ ...r, rx: r.rx * face.nose, front: r.front * face.nose })),
    12,
    { capTop: false, capBottom: false }
  );
  pieces.push(piece(noseBridge, C.skin, skinShade, null, 'skin'));
  // Nostrils are painted on the skull; separate alar balls looked like a
  // clown nose, so the bridge and tip carry the whole shape.

  // The lips are painted on the skull surface (PS2-style) so the mouth stays
  // soft and follows the face instead of sitting on it as a separate blob.

  // Ear: a plate, a helix rim, a concha hollow and a lobe. Four small volumes
  // instead of one ellipsoid, so the profile view has an ear on it.
  const earPlate = new THREE.SphereGeometry(1, 10, 8);
  for (const sx of [-1, 1]) {
    const yaw = sx * 0.22;
    const ex = sx * 0.0775;
    // plate, helix rim (a squashed ring), concha hollow and lobe
    pieces.push(piece(earPlate, C.skin, skinShade, matrix(ex, 0.008, -0.001, 0, yaw, sx * 0.10,
      0.0095, 0.0215, 0.0140), 'skin'));
    pieces.push(piece(earPlate, C.skin, skinShade, matrix(ex + sx * 0.0034, 0.012, 0.000, 0, yaw, sx * 0.30,
      0.0042, 0.0175, 0.0110), 'skin'));
    pieces.push(piece(earPlate, C.skinShade, null, matrix(ex - sx * 0.0016, 0.006, 0.0028, 0, yaw, 0,
      0.0044, 0.0105, 0.0060), 'skin'));
    pieces.push(piece(earPlate, C.skin, skinShade, matrix(ex, -0.0115, 0.0012, 0, yaw, 0,
      0.0066, 0.0062, 0.0072), 'skin'));
    // helix rim: a thin curved ridge round the top and back of the ear
    const helix = new THREE.TorusGeometry(1, 0.20, 5, 12, Math.PI * 1.35);
    pieces.push(piece(helix, C.skin, skinShade, matrix(ex + sx * 0.0028, 0.010, -0.002, 0, yaw, sx * 0.35,
      0.0105, 0.0185, 0.0105), 'skin'));
  }

  // Hair is a swept cap plus a few heavier locks, avoiding a featureless dome.
  const hairStyle = opts.hair ?? 'swept';
  const beardStyle = opts.beard ?? 'none';
  if (hairStyle !== 'bald') addStyledHair(pieces, hairStyle, opts);

  if (beardStyle !== 'none') addBeard(pieces, beardStyle, opts, facePoint);

  if (opts.glasses !== false) {
    // Glasses are part of the head so they follow every ragdoll rotation. The
    // lenses are a second transparent mesh, kept out of the opaque merge.
    const ring = new THREE.TorusGeometry(1, 0.046, 6, 14);
    const ringMatrix = (x) => matrix(x, 0.024, 0.1075, 0, 0, 0, 0.033, 0.033, 0.08);
    pieces.push(piece(ring, C.frame, null, ringMatrix(-0.040)));
    pieces.push(piece(ring, C.frame, null, ringMatrix(0.040)));
    const bridge = new THREE.BoxGeometry(0.017, 0.0045, 0.005);
    pieces.push(piece(bridge, C.frame, null, matrix(0, 0.026, 0.1075)));
    // Thin side arms finish the glasses at three-quarter and profile angles.
    const temple = new THREE.BoxGeometry(0.004, 0.004, 0.1);
    pieces.push(piece(temple, C.frame, null, matrix(-0.078, 0.026, 0.063, 0, 0.15, 0)));
    pieces.push(piece(temple, C.frame, null, matrix(0.078, 0.026, 0.063, 0, -0.15, 0)));
  }


  return pieces;
}

/*
 * A hairline cap: a loft whose bottom edge rises over the brow and dips at the
 * temples and nape. That edge is the whole difference between hair and a bowl
 * put on the head, and it is why every style starts from this and not from a
 * sphere.
 */
function hairCap({ sides = 1, lift = 0, front = 1, back = 1, ridge = 1, forehead = 0 } = {}) {
  const wave = (x, z, a, y) => {
    const r = (Math.sin(a * 11 + y * 30) * 0.0026 + Math.sin(a * 19 - y * 44) * 0.0012) * ridge;
    return { x: Math.cos(a) * r + Math.cos(a * 5 + y * 55) * 0.0018 * ridge, z: Math.sin(a) * r + Math.sin(a * 4 + y * 48) * 0.0018 * ridge };
  };
  // Rows follow the skull with a little hair thickness on top. The old cap
  // kept a near-constant 10 cm radius all the way up, which is why every
  // style read as a mushroom or a helmet. Now the hairline sits 4-5 mm off
  // the head and the crown rounds over instead of flaring out.
  return loft([
    {
      y: 0.052 + lift, rx: 0.084 * sides, front: 0.100 * front, back: 0.112 * back, cz: -0.006,
      // the hairline: higher at the brow, lower at the temples and nape, with a
      // soft dip in the centre so it is not a straight band across the forehead
      yWave: (a) => (0.026 + forehead) * Math.max(0, Math.sin(a)) - 0.008 * Math.pow(Math.abs(Math.cos(a)), 1.5) - 0.003 * Math.abs(Math.sin(a * 2)) + 0.0014 * Math.sin(a * 5 + 0.5),
      wave,
    },
    { y: 0.082 + lift, rx: 0.083 * sides, front: 0.098 * front, back: 0.112 * back, cz: -0.007, wave,
      yWave: (a) => 0.010 * Math.max(0, Math.sin(a)) },
    { y: 0.106 + lift, rx: 0.078 * sides, front: 0.093 * front, back: 0.105 * back, cz: -0.007, wave },
    { y: 0.128 + lift, rx: 0.064 * sides, front: 0.081 * front, back: 0.089 * back, cz: -0.005, wave },
    { y: 0.148 + lift, rx: 0.048 * sides, front: 0.064 * front, back: 0.071 * back, cz: -0.002, wave },
    { y: 0.162 + lift, rx: 0.028 * sides, front: 0.040 * front, back: 0.044 * back, cz: -0.002, wave },
  ], 34, { capBottom: false });
}

/** The mass at the back of the skull that closes the cap behind the ears. */
function hairBackMass(bottom = -0.012) {
  const wave = (x, z, a, y) => ({ x: Math.cos(a * 5 + y * 55) * 0.0006, z: Math.sin(a * 4 + y * 48) * 0.0006 });
  return loft([
    { y: bottom, rx: 0.058, front: 0.003, back: 0.078, cz: -0.032, wave },
    { y: 0.020, rx: 0.076, front: 0.004, back: 0.090, cz: -0.034, wave },
    { y: 0.056, rx: 0.088, front: 0.005, back: 0.098, cz: -0.032, wave },
    { y: 0.086, rx: 0.090, front: 0.006, back: 0.098, cz: -0.026, wave },
  ], 30, { capBottom: false, capTop: false });
}

/* A slim tapered tube for a sculpted strand or groove on the hair surface. */
function strandGeo(points, radius = 0.0030, seg = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const radial = 8;
  const geo = new THREE.TubeGeometry(curve, seg, radius, radial, false);
  // Taper both ends to a point so locks read as hair clumps, not cut tubes.
  const pos = geo.attributes.position;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    const ring = Math.floor(i / (radial + 1));
    const t = Math.min(1, ring / seg);
    const taper = 0.18 + 0.82 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.55);
    curve.getPointAt(t, c);
    v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(taper).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/* A flattened, tapered lock swept along a 3D path. Its width spans the hair
 * surface and its thickness points outward, so overlapping locks layer like
 * hair instead of reading as round tubes or solid blocks. */
function lockGeo(points, width = 0.014, thick = 0.008, seg = 16, taperBoth = false) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const radial = 10;
  const pos = [];
  const uv = [];
  const idx = [];
  const centres = [];
  const centre = new THREE.Vector3(0, 0.105, -0.004);
  const p = new THREE.Vector3();
  const tang = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const bin = new THREE.Vector3();
  for (let i = 0; i <= seg; i += 1) {
    const t = i / seg;
    curve.getPointAt(t, p);
    centres.push(p.clone());
    curve.getTangentAt(t, tang).normalize();
    nrm.copy(p).sub(centre);
    nrm.addScaledVector(tang, -nrm.dot(tang));
    if (nrm.lengthSq() < 1e-6) nrm.set(0, 1, 0).addScaledVector(tang, -tang.y);
    nrm.normalize();
    bin.crossVectors(tang, nrm).normalize();
    // Full at the root (hidden inside the cap), thickest near the first third,
    // then narrowing to a soft point at the tip. A roll tapers at both ends.
    const root = 0.55 + 0.45 * Math.min(1, t / 0.16);
    const tip = Math.pow(Math.max(0, 1 - Math.max(0, (t - 0.48) / 0.52)), 0.62);
    const taper = taperBoth
      ? Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + 0.88 * t)), 0.5)
      : root * Math.max(0.035, tip);
    for (let j = 0; j < radial; j += 1) {
      const a = (j / radial) * Math.PI * 2;
      const ox = Math.cos(a) * width * taper;
      const oy = Math.sin(a) * thick * taper;
      pos.push(
        p.x + bin.x * ox + nrm.x * oy,
        p.y + bin.y * ox + nrm.y * oy,
        p.z + bin.z * ox + nrm.z * oy
      );
      uv.push(j / radial, t);
    }
  }
  for (let i = 0; i < seg; i += 1) {
    for (let j = 0; j < radial; j += 1) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + ((j + 1) % radial);
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Make sure the lock faces outwards whichever way the path turns.
  const nr = geo.attributes.normal;
  const ps = geo.attributes.position;
  let dot = 0;
  for (let i = 0; i <= seg; i += 1) {
    const c = centres[i];
    for (let j = 0; j < radial; j += 1) {
      const k = i * radial + j;
      dot += nr.getX(k) * (ps.getX(k) - c.x) + nr.getY(k) * (ps.getY(k) - c.y) + nr.getZ(k) * (ps.getZ(k) - c.z);
    }
  }
  if (dot < 0) {
    const arr = geo.index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
    geo.index.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return geo;
}

/* Hair variants share the same anatomical head; only the silhouette changes. */
function addStyledHair(pieces, style, opts = {}) {
  const bump = new THREE.SphereGeometry(1, style === 'curly' ? 8 : 20, style === 'curly' ? 6 : 14);
  const strandColor = mix(C.hair, C.hairLight, 0.24);
  const darkStrand = mix(C.hair, 0x000000, 0.22);
  // The cap's ellipse at height y, so every lock can lie on the hair surface
  // instead of floating off the head like a horn.
  const CAP_ROWS = [
    [0.052, 0.084, 0.100, 0.112], [0.082, 0.083, 0.098, 0.112], [0.106, 0.078, 0.093, 0.105],
    [0.128, 0.064, 0.081, 0.089], [0.148, 0.048, 0.064, 0.071], [0.162, 0.028, 0.040, 0.044],
  ];
  const capAt = (a, y, out = 0.003) => {
    let i = 1;
    while (i < CAP_ROWS.length - 1 && y > CAP_ROWS[i][0]) i += 1;
    const A = CAP_ROWS[i - 1];
    const B = CAP_ROWS[i];
    const t = Math.min(1, Math.max(0, (y - A[0]) / (B[0] - A[0])));
    const rx = A[1] + (B[1] - A[1]) * t + out;
    const front = A[2] + (B[2] - A[2]) * t + out;
    const back = A[3] + (B[3] - A[3]) * t + out;
    return [Math.cos(a) * rx, y, -0.006 + Math.sin(a) * (Math.sin(a) >= 0 ? front : back)];
  };
  // A lock that follows the cap from angle a0/y0 to a1/y1.
  const capLock = (a0, y0, a1, y1, r, color = C.hair, out = 0.004, seg = 12) => {
    const pts = [];
    for (let i = 0; i <= 4; i += 1) {
      const t = i / 4;
      pts.push(capAt(a0 + (a1 - a0) * t, y0 + (y1 - y0) * t, out));
    }
    strand(pts, r, seg, color);
  };
  const strand = (pts, r, seg = 12, color = C.hair) => {
    pieces.push(piece(strandGeo(pts, r, seg), color, hairShade, null, 'hair'));
  };
  // A flat lock lying on the head.
  const lock = (pts, width, thick, color = C.hair) => {
    pieces.push(piece(lockGeo(pts, width, thick, 16), color, hairShade, null, 'hair'));
  };
  // A thick roll that tapers into the hair at both ends.
  const roll = (pts, width, thick, color = C.hair) => {
    pieces.push(piece(lockGeo(pts, width, thick, 22, true), color, hairShade, null, 'hair'));
  };
  // A path sampled on the cap surface, and a flat ribbon following it.
  const capPath = (a0, y0, a1, y1, out = 0.003, steps = 5) => {
    const pts = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      pts.push(capAt(a0 + (a1 - a0) * t, y0 + (y1 - y0) * t, typeof out === 'function' ? out(t) : out));
    }
    return pts;
  };
  const capRibbon = (a0, y0, a1, y1, width, thick, color = C.hair, out = 0.003) => {
    pieces.push(piece(lockGeo(capPath(a0, y0, a1, y1, out), width, thick, 14), color, hairShade, null, 'hair'));
  };
  const cap = (o = {}) => pieces.push(piece(hairCap(o), C.hair, hairShade));
  // A side-swept fringe from a left part across the right brow.
  const sideBangs = (lift = 0, r = 1) => {
    strand([
      [-0.044, 0.130 + lift, 0.052], [-0.018, 0.106 + lift, 0.086],
      [0.020, 0.096 + lift, 0.090], [0.060, 0.086 + lift, 0.072], [0.088, 0.076 + lift, 0.040],
    ], 0.0076 * r, 18);
    strand([
      [-0.040, 0.114 + lift, 0.072], [-0.004, 0.098 + lift, 0.094],
      [0.040, 0.088 + lift, 0.084], [0.080, 0.075 + lift, 0.050],
    ], 0.0066 * r, 18, strandColor);
    strand([
      [-0.032, 0.102 + lift, 0.084], [0.004, 0.090 + lift, 0.096],
      [0.044, 0.082 + lift, 0.082], [0.082, 0.072 + lift, 0.044],
    ], 0.0056 * r, 16);
  };
  // A short sideburn wisp in front of each ear. It starts on the cap edge and
  // follows the skull down, so it softens the hairline instead of floating.
  const sideburns = (drop = 0.052, r = 0.0034, color = C.hair) => {
    for (const sx of [-1, 1]) {
      strand([
        [sx * 0.076, 0.062, 0.010],
        [sx * 0.081, 0.046, 0.016],
        [sx * 0.083, 0.028, 0.017],
        [sx * 0.081, 0.062 - drop, 0.012],
      ], r, 12, color);
    }
  };
  // Several soft side-swept fringe locks, ending at different points.
  const softFringe = () => {
    const locks = [
      [2.18, 0.112, 0.58, 0.082, 0.0064, 0.0034, C.hair, 0.0026],
      [2.08, 0.104, 0.72, 0.077, 0.0066, 0.0032, strandColor, 0.0038],
      [1.98, 0.097, 0.86, 0.073, 0.0062, 0.0032, C.hair, 0.0030],
      [1.84, 0.092, 1.00, 0.070, 0.0060, 0.0030, C.hair, 0.0036],
      [1.72, 0.098, 1.16, 0.071, 0.0062, 0.0032, strandColor, 0.0032],
      [1.56, 0.106, 1.36, 0.075, 0.0064, 0.0034, C.hair, 0.0028],
      [2.28, 0.102, 1.60, 0.077, 0.0058, 0.0032, C.hair, 0.0026],
    ];
    for (const [a0, y0, a1, y1, w, th, c, out] of locks) capRibbon(a0, y0, a1, y1, w, th, c, out);
  };

  if (style === 'swept') {
    // Short tousled crop with a side-swept fringe: the starter's hair.
    cap({ lift: 0.004, sides: 0.995, front: 0.995, back: 1.0 });
    // layered side-swept fringe crossing the hairline at different lengths
    capRibbon(2.16, 0.112, 0.64, 0.082, 0.0070, 0.0034, C.hair, 0.0028);
    capRibbon(2.06, 0.104, 0.78, 0.077, 0.0072, 0.0032, strandColor, 0.0038);
    capRibbon(1.94, 0.097, 0.94, 0.073, 0.0066, 0.0030, C.hair, 0.0030);
    capRibbon(1.76, 0.100, 1.12, 0.071, 0.0064, 0.0030, C.hair, 0.0036);
    capRibbon(2.26, 0.105, 1.52, 0.075, 0.0064, 0.0030, strandColor, 0.0028);
    // soft crown locks lying flat and sweeping front to back
    capRibbon(1.50, 0.124, -0.42, 0.126, 0.0090, 0.0028, strandColor, 0.0022);
    capRibbon(1.18, 0.116, -0.78, 0.112, 0.0086, 0.0026, C.hair, 0.0026);
    capRibbon(0.80, 0.108, -1.00, 0.102, 0.0080, 0.0024, strandColor, 0.0022);
    capRibbon(1.88, 0.114, 0.20, 0.114, 0.0076, 0.0024, C.hair, 0.0024);
    capRibbon(1.34, 0.134, -0.24, 0.130, 0.0074, 0.0022, C.hair, 0.0020);
    sideburns(0.048, 0.0030);
  } else if (style === 'quiff') {
    // Short back and sides, with the top brushed up off the brow and swept
    // back over the crown in overlapping layers instead of one solid block.
    cap({ lift: 0, sides: 0.985, front: 0.978, back: 0.99, ridge: 0 });
    const qwave = (x, z, a, y) => {
      const r = Math.sin(a * 10 + y * 60) * 0.0014 + Math.sin(a * 18 - y * 38) * 0.0007;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r };
    };
    // The lower rows clear the skull by a few millimetres, then the crown
    // lifts and pushes forward into a swept-back wave with no shelf where it
    // meets the short sides.
    const shellRows = [
      { y: 0.070, rx: 0.087, front: 0.104, back: 0.114, cz: -0.006, wave: qwave,
        yWave: (a) => 0.010 * Math.max(0, Math.sin(a)) - 0.006 * Math.pow(Math.abs(Math.cos(a)), 1.5) - 0.002 * Math.max(0, -Math.sin(a)) },
      { y: 0.100, rx: 0.087, front: 0.104, back: 0.114, cz: -0.007, wave: qwave },
      { y: 0.128, rx: 0.079, front: 0.101, back: 0.107, cz: -0.008, wave: qwave },
      { y: 0.150, rx: 0.066, front: 0.094, back: 0.090, cz: -0.010, wave: qwave },
      { y: 0.164, rx: 0.040, front: 0.060, back: 0.058, cz: -0.008, wave: qwave },
      { y: 0.168, rx: 0.016, front: 0.024, back: 0.024, cz: -0.006, wave: qwave },
    ];
    pieces.push(piece(loft(shellRows, 34, { capBottom: false }), C.hair, hairShade));
    // Five thick rolls arc across the head from temple to temple. The front
    // roll lifts off the brow, and each roll behind sits a little further back
    // and higher before stepping down the crown, so the hair reads as brushed
    // up and swept back in distinct layers.
    const hi = mix(C.hair, 0xffffff, 0.05);
    const lo = mix(C.hair, 0x000000, 0.055);
    roll([[-0.066, 0.086, 0.048], [-0.058, 0.110, 0.070], [-0.034, 0.124, 0.082], [0, 0.130, 0.086], [0.034, 0.124, 0.082], [0.058, 0.110, 0.070], [0.066, 0.086, 0.048]], 0.0170, 0.0085, C.hair);
    roll([[-0.070, 0.098, 0.026], [-0.062, 0.128, 0.048], [-0.036, 0.156, 0.056], [0, 0.166, 0.058], [0.036, 0.156, 0.056], [0.062, 0.128, 0.048], [0.070, 0.098, 0.026]], 0.0190, 0.0085, C.hair);
    roll([[-0.072, 0.104, 0.000], [-0.064, 0.138, 0.016], [-0.038, 0.166, 0.020], [0, 0.176, 0.020], [0.038, 0.166, 0.020], [0.064, 0.138, 0.016], [0.072, 0.104, 0.000]], 0.0200, 0.0085, hi);
    roll([[-0.070, 0.104, -0.026], [-0.062, 0.136, -0.022], [-0.036, 0.166, -0.024], [0, 0.176, -0.026], [0.036, 0.166, -0.024], [0.062, 0.136, -0.022], [0.070, 0.104, -0.026]], 0.0190, 0.0080, lo);
    roll([[-0.058, 0.094, -0.048], [-0.052, 0.122, -0.054], [-0.030, 0.152, -0.060], [0, 0.168, -0.062], [0.030, 0.152, -0.060], [0.052, 0.122, -0.054], [0.058, 0.094, -0.048]], 0.0180, 0.0085, hi);
    sideburns(0.050, 0.0026);
  } else if (style === 'combed') {
    // Neat office cut: short back and sides, a clean side part and overlapping
    // combed waves sweeping from the part across the top.
    cap({ lift: -0.006, sides: 0.985, front: 0.985, back: 0.99 });
    // the part line itself, from the left temple back over the crown
    capRibbon(2.34, 0.094, 2.16, 0.152, 0.0028, 0.0024, darkStrand, 0.0028);
    // soft swept locks from the part across the forehead to the right
    capRibbon(2.20, 0.098, 0.66, 0.078, 0.0068, 0.0031, C.hair, 0.0026);
    capRibbon(2.10, 0.102, 0.80, 0.074, 0.0066, 0.0029, strandColor, 0.0032);
    capRibbon(1.98, 0.096, 0.96, 0.071, 0.0060, 0.0028, C.hair, 0.0028);
    // overlapping combed waves across the crown
    capRibbon(2.12, 0.116, 0.55, 0.108, 0.0078, 0.0029, strandColor, 0.0022);
    capRibbon(2.06, 0.128, 0.62, 0.120, 0.0074, 0.0027, C.hair, 0.0020);
    capRibbon(2.18, 0.104, 0.48, 0.096, 0.0066, 0.0025, C.hair, 0.0018);
    capRibbon(2.00, 0.140, 0.72, 0.132, 0.0062, 0.0024, strandColor, 0.0018);
    sideburns(0.044, 0.0028, strandColor);
  } else if (style === 'buzz') {
    // Very short cropped hair: a close cap that follows the skull.
    cap({ lift: -0.010, sides: 0.99, front: 0.99, back: 0.995, ridge: 0.8 });
  } else if (style === 'shag') {
    // Messy medium mop: layered locks over the brow, ears and nape.
    cap({ lift: 0.002, sides: 1.01, front: 1.0, back: 1.03 });
    // side locks over the ears and down to the nape (the forehead is under
    // the head bandage, so no fringe locks poke through it)
    for (const sx of [-1, 1]) {
      const a = sx > 0 ? 0.22 : Math.PI - 0.22;
      const b = sx > 0 ? -0.30 : Math.PI + 0.30;
      capLock(a, 0.104, b, 0.056, 0.0058, strandColor, 0.005);
      strand([[sx * 0.070, 0.056, 0.026], [sx * 0.076, 0.030, 0.014], [sx * 0.074, 0.002, 0.000]], 0.0054, 12, C.hair);
      const c = sx > 0 ? -0.55 : Math.PI + 0.55;
      const d = sx > 0 ? -1.05 : Math.PI + 1.05;
      capLock(c, 0.100, d, 0.050, 0.0056, strandColor, 0.005);
      strand([[sx * 0.052, 0.050, -0.062], [sx * 0.050, 0.016, -0.070], [sx * 0.040, -0.014, -0.066]], 0.0052, 12, C.hair);
    }
    // crown tufts
    capLock(1.45, 0.140, -0.45, 0.132, 0.0054, strandColor, 0.004);
    capLock(1.05, 0.134, -0.85, 0.124, 0.0050, C.hair, 0.004);
  } else if (style === 'wavy') {
    // Swept-back medium hair: full at the sides and nape, off the forehead.
    cap({ lift: 0.002, sides: 1.0, front: 1.0, back: 1.01 });
    // swept-back top locks
    capLock(1.75, 0.104, -0.35, 0.126, 0.0064, C.hair, 0.004);
    capLock(1.45, 0.100, -0.55, 0.132, 0.0066, strandColor, 0.004);
    capLock(1.15, 0.100, -0.75, 0.128, 0.0062, C.hair, 0.004);
    capLock(0.85, 0.102, -0.95, 0.118, 0.0058, strandColor, 0.004);
    // wavy side locks behind the ears and a fuller nape
    for (const sx of [-1, 1]) {
      const a = sx > 0 ? 0.28 : Math.PI - 0.28;
      const b = sx > 0 ? -0.25 : Math.PI + 0.25;
      capLock(a, 0.104, b, 0.058, 0.0068, strandColor, 0.005);
      strand([[sx * 0.070, 0.058, 0.024], [sx * 0.076, 0.030, 0.010], [sx * 0.072, 0.000, -0.006]], 0.0064, 12, C.hair);
      const c = sx > 0 ? -0.50 : Math.PI + 0.50;
      const d = sx > 0 ? -1.00 : Math.PI + 1.00;
      capLock(c, 0.100, d, 0.054, 0.0064, C.hair, 0.005);
      strand([[sx * 0.050, 0.054, -0.062], [sx * 0.048, 0.018, -0.070], [sx * 0.038, -0.014, -0.064]], 0.0060, 12, strandColor);
    }
    pieces.push(piece(loft([
      { y: -0.030, rx: 0.050, front: 0.004, back: 0.072, cz: -0.030, yWave: (a) => 0.008 * Math.sin(a * 5) },
      { y: 0.020, rx: 0.068, front: 0.005, back: 0.084, cz: -0.032 },
      { y: 0.060, rx: 0.078, front: 0.006, back: 0.094, cz: -0.030 },
    ], 26, { capBottom: false, capTop: false }), C.hair, hairShade));
    sideburns(0.050, 0.0034, strandColor);
  } else if (style === 'ponytail') {
    // High side ponytail with a side fringe, face-framing locks and crown
    // grooves that all pull back toward the tie.
    cap({ lift: 0.002, sides: 0.995, front: 0.995 });
    softFringe();
    sideburns(0.056, 0.0034, strandColor);
    // crown grooves running back to the tie
    capLock(1.55, 0.150, -0.55, 0.118, 0.0040, C.hair, 0.002);
    capLock(1.25, 0.142, -0.75, 0.112, 0.0040, strandColor, 0.002);
    capLock(1.85, 0.142, -0.35, 0.112, 0.0038, C.hair, 0.002);
    // High side ponytail: gathered above the left ear, swinging out and down
    // over the shoulder so it is visible from the front, with a side fringe
    // and two face-framing locks.
    pieces.push(piece(loft([
      { y: 0.110, rx: 0.034, front: 0.032, back: 0.036, cx: -0.044, cz: -0.078 },
      { y: 0.080, rx: 0.043, front: 0.040, back: 0.044, cx: -0.084, cz: -0.084 },
      { y: 0.036, rx: 0.042, front: 0.038, back: 0.042, cx: -0.118, cz: -0.082 },
      { y: -0.030, rx: 0.038, front: 0.034, back: 0.038, cx: -0.132, cz: -0.072 },
      { y: -0.100, rx: 0.031, front: 0.027, back: 0.031, cx: -0.128, cz: -0.058 },
      { y: -0.160, rx: 0.020, front: 0.017, back: 0.020, cx: -0.114, cz: -0.046 },
      { y: -0.205, rx: 0.008, front: 0.007, back: 0.008, cx: -0.098, cz: -0.038 },
    ], 22), C.hair, hairShade));
    const tailStrands = [
      [[-0.060, 0.102, -0.112], [-0.100, 0.068, -0.128], [-0.136, 0.020, -0.114], [-0.150, -0.046, -0.100], [-0.140, -0.120, -0.082], [-0.112, -0.182, -0.062]],
      [[-0.076, 0.096, -0.116], [-0.116, 0.060, -0.132], [-0.148, 0.010, -0.118], [-0.158, -0.058, -0.104], [-0.146, -0.132, -0.086], [-0.116, -0.192, -0.066]],
      [[-0.094, 0.090, -0.110], [-0.130, 0.052, -0.124], [-0.158, 0.000, -0.112], [-0.164, -0.064, -0.100], [-0.150, -0.140, -0.082], [-0.118, -0.198, -0.062]],
    ];
    for (const pts of tailStrands) strand(pts, 0.0044, 14, strandColor);
    const tie = new THREE.TorusGeometry(1, 0.22, 8, 24);
    pieces.push(piece(tie, C.hoodieDark, null, matrix(-0.080, 0.076, -0.078, 1.10, 0.70, 0.35, 0.042, 0.046, 0.030)));
  } else if (style === 'curly') {
    // A full curly crown: one ruffled base shape, then big soft clumps and
    // shorter curls round the hairline. Bigger clumps on a narrower crown keep
    // it from reading as a round helmet covered in dots.
    const ruffle = (x, z, a, y) => {
      const r = Math.sin(a * 9 + y * 70) * 0.0074 + Math.sin(a * 15 - y * 52) * 0.0042;
      return { x: Math.cos(a) * r, z: Math.sin(a) * r };
    };
    pieces.push(piece(loft([
      { y: 0.050, rx: 0.082, front: 0.095, back: 0.104, cz: -0.006, wave: ruffle,
        yWave: (a) => 0.010 * Math.sin(a) - 0.007 * Math.pow(Math.abs(Math.cos(a)), 1.5) - 0.003 * Math.abs(Math.sin(a * 2)) + 0.005 * Math.sin(a * 5 + 1) },
      { y: 0.074, rx: 0.088, front: 0.099, back: 0.108, cz: -0.007, wave: ruffle },
      { y: 0.102, rx: 0.086, front: 0.098, back: 0.106, cz: -0.006, wave: ruffle },
      { y: 0.128, rx: 0.076, front: 0.090, back: 0.097, cz: -0.004, wave: ruffle },
      { y: 0.150, rx: 0.058, front: 0.073, back: 0.079, cz: -0.002, wave: ruffle },
      { y: 0.168, rx: 0.032, front: 0.044, back: 0.048, cz: 0.0, wave: ruffle },
    ], 30, { capBottom: false }), C.hair, hairShade));
    // big overlapping clumps over the crown, skipping the face opening
    const curlRows = [
      [0.050, 0.082, 0.095, 0.104], [0.074, 0.088, 0.099, 0.108], [0.102, 0.086, 0.098, 0.106],
      [0.128, 0.076, 0.090, 0.097], [0.150, 0.058, 0.073, 0.079], [0.168, 0.032, 0.044, 0.048],
    ];
    const curlAt = (a, y, out = 0.002) => {
      let i = 1;
      while (i < curlRows.length - 1 && y > curlRows[i][0]) i += 1;
      const A = curlRows[i - 1];
      const B = curlRows[i];
      const t = Math.min(1, Math.max(0, (y - A[0]) / (B[0] - A[0])));
      const rx = A[1] + (B[1] - A[1]) * t + out;
      const front = A[2] + (B[2] - A[2]) * t + out;
      const back = A[3] + (B[3] - A[3]) * t + out;
      return [Math.cos(a) * rx, y, -0.006 + Math.sin(a) * (Math.sin(a) >= 0 ? front : back)];
    };
    for (let band = 0; band < 13; band += 1) {
      const y = 0.052 + band * 0.0090;
      const count = Math.max(9, Math.round(30 * Math.sin(Math.min(1, (y - 0.045) / 0.13) * Math.PI * 0.92 + 0.12)));
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2 + band * 0.49 + (((i * 13 + band * 7) % 5) - 2) * 0.010;
        const p = curlAt(a, y + Math.sin(i * 1.7 + band) * 0.0020, 0.0002);
        if (p[2] > 0.044 && y < 0.080) continue;
        const sc = 0.0062 + ((i * 7 + band * 3) % 5) * 0.00055;
        pieces.push(piece(bump, (i + band) % 12 === 0 ? strandColor : C.hair, hairShade, matrix(
          p[0], p[1], p[2], 0, 0, 0, sc, sc * 0.86, sc * 0.95
        )));
      }
    }
    // short curls round the hairline, so the edge is soft and irregular
    for (let i = 0; i < 15; i += 1) {
      const a = 0.32 + (i / 14) * 2.50;
      const y = 0.057 + Math.sin(i * 1.9) * 0.0045;
      const p = curlAt(a, y, 0.0012);
      const sc = 0.0060 + (i % 3) * 0.0006;
      pieces.push(piece(bump, i % 4 === 0 ? strandColor : C.hair, hairShade, matrix(p[0], p[1], p[2], 0, 0, 0, sc, sc * 0.86, sc)));
    }
    // two loose ringlets at the nape, behind each ear
    for (const sx of [-1, 1]) {
      strand([[sx * 0.064, 0.046, -0.052], [sx * 0.074, 0.018, -0.062], [sx * 0.070, -0.012, -0.058], [sx * 0.060, -0.034, -0.048]], 0.0052, 14, sx > 0 ? C.hair : strandColor);
    }
  } else if (style === 'undercut') {
    // Tight at the sides, heavy swept quiff on top.
    pieces.push(piece(hairCap({ sides: 0.995, lift: -0.010 }), C.hair, hairShade));
    const quiff = [
      { pts: [[-0.084, 0.090, 0.022], [-0.060, 0.114, 0.052], [-0.012, 0.130, 0.056], [0.044, 0.124, 0.040], [0.082, 0.102, 0.010]], r: 0.0115 },
      { pts: [[-0.078, 0.098, 0.046], [-0.042, 0.120, 0.070], [-0.002, 0.132, 0.068], [0.048, 0.120, 0.050]], r: 0.0100 },
      { pts: [[-0.090, 0.078, -0.020], [-0.060, 0.108, 0.018], [-0.014, 0.128, 0.030], [0.044, 0.126, 0.020], [0.086, 0.098, -0.010]], r: 0.0100 },
      { pts: [[-0.036, 0.142, 0.020], [0.006, 0.146, 0.032], [0.050, 0.136, 0.014]], r: 0.0085 },
    ];
    for (const { pts, r } of quiff) strand(pts, r, 14);
    // faint faded lines on the shaved sides
    for (const sx of [-1, 1]) {
      for (const zz of [0.018, 0.046, 0.072]) {
        strand([[sx * 0.092, 0.070, zz - 0.012], [sx * 0.096, 0.058, zz], [sx * 0.090, 0.038, zz - 0.006]], 0.0026, 8, mix(C.hair, C.hairLight, 0.25));
      }
    }
  } else if (style === 'spikes') {
    // Mohawk: a row of tall tapered blades down the crown, leaning back, with
    // shorter flanking spikes so the crest reads as a thick fin from the front.
    const row = [
      { z: 0.036, h: 0.070, lean: 0.022, t: 0.0120 },
      { z: 0.016, h: 0.088, lean: 0.030, t: 0.0140 },
      { z: -0.006, h: 0.096, lean: 0.036, t: 0.0140 },
      { z: -0.028, h: 0.088, lean: 0.036, t: 0.0130 },
      { z: -0.048, h: 0.074, lean: 0.032, t: 0.0120 },
      { z: -0.066, h: 0.056, lean: 0.026, t: 0.0100 },
    ];
    for (let i = 0; i < row.length; i += 1) {
      const s = row[i];
      lock([
        [0, 0.128, s.z],
        [0, 0.128 + s.h * 0.55, s.z - s.lean * 0.28],
        [0, 0.128 + s.h, s.z - s.lean],
      ], 0.0065, s.t, i % 2 ? strandColor : C.hair);
    }
    // shorter flanking spikes, rooted inside the crown
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 5; i += 1) {
        const z = 0.028 - i * 0.019;
        const h = 0.040 + (i % 2) * 0.010;
        const lean = 0.020 + (i % 2) * 0.008;
        lock([
          [sx * 0.010, 0.127, z],
          [sx * 0.014, 0.127 + h * 0.55, z - lean * 0.3],
          [sx * 0.018, 0.127 + h, z - lean],
        ], 0.0048, 0.0100, i % 2 ? C.hair : strandColor);
      }
    }
  } else if (style === 'sidepart') {
    // Short, practical hair parted on one side and pushed off the forehead.
    // A higher hairline shows the brow, layered waves sit on top, and thin
    // grey strands give the older, weathered look.
    const grey = mix(opts.hairGrey ?? 0x938d84, C.hair, 0.35);
    cap({ lift: -0.004, sides: 0.990, front: 0.995, back: 1.0, forehead: 0.010 });
    // swept locks from the left part across the brow, some grey-streaked
    capRibbon(2.30, 0.096, 2.16, 0.154, 0.0028, 0.0022, darkStrand, 0.0022);
    capRibbon(2.20, 0.098, 0.66, 0.077, 0.0068, 0.0032, mix(C.hair, grey, 0.35), 0.0026);
    capRibbon(2.08, 0.102, 0.80, 0.074, 0.0066, 0.0030, C.hair, 0.0034);
    capRibbon(1.95, 0.096, 0.96, 0.071, 0.0060, 0.0028, mix(C.hair, grey, 0.30), 0.0028);
    // overlapping waves combed from the part across the crown
    capRibbon(2.14, 0.116, 0.56, 0.110, 0.0082, 0.0030, mix(C.hair, grey, 0.25), 0.0022);
    capRibbon(2.08, 0.128, 0.62, 0.122, 0.0078, 0.0028, C.hair, 0.0020);
    capRibbon(2.00, 0.140, 0.72, 0.134, 0.0070, 0.0026, mix(C.hair, grey, 0.35), 0.0018);
    capRibbon(2.22, 0.104, 0.46, 0.098, 0.0068, 0.0026, C.hair, 0.0018);
  } else if (style === 'bun') {
    // A high side bun that shows beside the crown, with a fringe and wisps.
    cap({ lift: 0.002, sides: 0.995, front: 0.995 });
    softFringe();
    sideburns(0.054, 0.0034, strandColor);
    pieces.push(piece(bump, C.hair, hairShade, matrix(-0.054, 0.128, -0.058, 0, 0, 0, 0.050, 0.046, 0.048)));
    pieces.push(piece(bump, C.hair, hairShade, matrix(-0.070, 0.140, -0.068, 0, 0, 0, 0.036, 0.032, 0.034)));
    const tie = new THREE.TorusGeometry(1, 0.2, 8, 24);
    pieces.push(piece(tie, C.hoodieDark, null, matrix(-0.040, 0.112, -0.060, 1.30, 0.30, 0.45, 0.040, 0.040, 0.028)));
    for (const pts of [
      [[-0.108, 0.112, -0.082], [-0.094, 0.140, -0.108], [-0.064, 0.150, -0.116], [-0.034, 0.140, -0.108], [-0.020, 0.112, -0.082]],
      [[-0.102, 0.128, -0.048], [-0.100, 0.154, -0.056], [-0.078, 0.166, -0.066], [-0.052, 0.160, -0.066]],
    ]) strand(pts, 0.0038, 12, strandColor);
    for (const sx of [-1, 1]) {
      strand([[sx * 0.070, 0.082, 0.044], [sx * 0.076, 0.052, 0.042], [sx * 0.072, 0.022, 0.036]], 0.0044, 12, strandColor);
    }
  } else if (style === 'long') {
    // Long hair with a soft side fringe, face-framing curtains that curl in
    // toward the jaw and a full back sheet with long strand grooves.
    cap({ lift: 0.002, sides: 0.995, front: 0.995, back: 1.0 });
    softFringe();
    sideburns(0.070, 0.0036, strandColor);
    // Face-framing curtains built from three overlapping flat locks per side,
    // rooted inside the cap and curling in to soft points at the jaw.
    for (const sx of [-1, 1]) {
      const shade = sx > 0 ? strandColor : C.hair;
      const dark = sx > 0 ? darkStrand : C.hair;
      // The hair falls in several narrow overlapping locks rather than one
      // broad column, so the curtain tapers and curls in toward the jaw.
      lock([
        [sx * 0.072, 0.094, 0.012], [sx * 0.086, 0.060, 0.012], [sx * 0.094, 0.010, 0.010],
        [sx * 0.094, -0.050, 0.006], [sx * 0.090, -0.110, 0.000], [sx * 0.080, -0.165, -0.006], [sx * 0.066, -0.205, -0.010],
      ], 0.0150, 0.0075, shade);
      lock([
        [sx * 0.070, 0.088, 0.040], [sx * 0.083, 0.050, 0.048], [sx * 0.090, -0.010, 0.046],
        [sx * 0.088, -0.075, 0.036], [sx * 0.082, -0.135, 0.026], [sx * 0.070, -0.180, 0.014], [sx * 0.056, -0.198, 0.006],
      ], 0.0120, 0.0065, dark);
      lock([
        [sx * 0.066, 0.082, 0.056], [sx * 0.079, 0.040, 0.062], [sx * 0.084, -0.020, 0.060],
        [sx * 0.081, -0.090, 0.052], [sx * 0.074, -0.140, 0.042], [sx * 0.062, -0.166, 0.036],
      ], 0.0090, 0.0055, shade);
      lock([
        [sx * 0.074, 0.084, -0.008], [sx * 0.086, 0.040, -0.012], [sx * 0.092, -0.030, -0.014],
        [sx * 0.088, -0.100, -0.018], [sx * 0.078, -0.160, -0.020], [sx * 0.062, -0.188, -0.020],
      ], 0.0140, 0.0070, dark);
      // a thin wispy lock curling in front of the ear toward the jaw
      strand([
        [sx * 0.074, 0.060, 0.048], [sx * 0.082, 0.010, 0.050],
        [sx * 0.082, -0.050, 0.044], [sx * 0.074, -0.112, 0.034], [sx * 0.062, -0.152, 0.026],
      ], 0.0022, 14, shade);
    }
    const sheetWave = (x, z, a, y) => ({ x: Math.sin(a * 6 + y * 40) * 0.0024, z: Math.cos(a * 5 + y * 34) * 0.0024 });
    pieces.push(piece(loft([
      { y: 0.060, rx: 0.078, front: 0.010, back: 0.098, cz: -0.026 },
      { y: -0.040, rx: 0.084, front: 0.008, back: 0.104, cz: -0.032, wave: sheetWave },
      { y: -0.140, rx: 0.080, front: 0.006, back: 0.096, cz: -0.032, wave: sheetWave },
      { y: -0.250, rx: 0.054, front: 0.004, back: 0.072, cz: -0.026, yWave: (a) => 0.014 * Math.sin(a * 4) },
    ], 24, { capBottom: false, capTop: false }), C.hair, hairShade));
    for (const x of [-0.060, -0.030, 0.030, 0.060]) {
      strand([
        [x, 0.048, -0.134], [x * 1.02, -0.040, -0.144],
        [x * 0.94, -0.140, -0.136], [x * 0.66, -0.234, -0.108],
      ], 0.0036, 14, x < 0 ? strandColor : C.hair);
    }
  } else if (style === 'hero') {
    // Center-parted Hylian hair: floppy bangs sweep off a middle part and
    // frame the temples, with longer locks falling past the cheeks.
    const top = mix(C.hair, C.hairLight, 0.30);
    // Layered floppy bangs sweeping left and right off a centre part.
    cap({ lift: -0.006, sides: 0.985, front: 0.985, back: 0.99 });
    const bangs = [
      [1.62, 0.108, 0.90, 0.082, 0.0085, 0.0042, top, 0.0036],
      [1.59, 0.102, 1.00, 0.074, 0.0080, 0.0040, C.hair, 0.0042],
      [1.55, 0.096, 1.12, 0.070, 0.0076, 0.0038, top, 0.0038],
      [1.70, 0.098, 0.72, 0.076, 0.0070, 0.0038, top, 0.0034],
      [1.52, 0.108, 2.24, 0.082, 0.0085, 0.0042, top, 0.0036],
      [1.55, 0.102, 2.14, 0.074, 0.0080, 0.0040, C.hair, 0.0042],
      [1.59, 0.096, 2.02, 0.070, 0.0076, 0.0038, top, 0.0038],
      [1.44, 0.098, 2.42, 0.076, 0.0070, 0.0038, top, 0.0034],
    ];
    for (const [a0, y0, a1, y1, w, th, c, out] of bangs) capRibbon(a0, y0, a1, y1, w, th, c, out);
    // centre part groove
    strand([[-0.002, 0.106, 0.078], [0.000, 0.094, 0.088], [0.002, 0.078, 0.092]], 0.0024, 10, mix(C.hair, 0x000000, 0.20));
    // short locks at the temples, lying on the hair
    capRibbon(0.35, 0.100, 0.10, 0.070, 0.0060, 0.0040, top, 0.0036);
    capRibbon(2.79, 0.100, 3.04, 0.070, 0.0060, 0.0040, top, 0.0036);
  } else {
    // Unknown style: a plain short cap keeps the head dressed.
    cap({ lift: 0.002 });
    sideBangs(0.002, 0.9);
  }
}

function addBeard(pieces, style, opts, facePoint) {
  const beardColor = opts.beardColor ?? mix(C.hair, C.skinShade, 0.22);
  // A thin, soft band on the upper lip, built from the face surface. It tapers
  // to points at the corners so it reads as a moustache, not a flat tape.
  const moustacheBand = (color, halfW = 0.56, yTop = -0.0385, thick = 0.0095) => {
    const rows = 2;
    const cols = 10;
    const pos = [];
    const uv = [];
    const idx = [];
    for (let j = 0; j <= rows; j += 1) {
      const v = j / rows;
      for (let i = 0; i <= cols; i += 1) {
        const tx = i / cols;
        const fx = (tx * 2 - 1) * halfW;
        const t = Math.abs(fx / halfW);
        const top = yTop + 0.0040 * t * t;
        const bot = top - thick * (1 - 0.72 * t * t);
        const y = top + (bot - top) * v;
        const p = facePoint(fx, y, 0.0050);
        pos.push(p[0], p[1], p[2]);
        uv.push(tx, v);
      }
    }
    for (let j = 0; j < rows; j += 1) {
      for (let i = 0; i < cols; i += 1) {
        const a = j * (cols + 1) + i;
        const b = a + 1;
        const c = a + cols + 1;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    pieces.push(piece(g, color, null, null, 'hair'));
  };

  if (style === 'stubble') {
    // Short beard shadow: a shallow shell just proud of the jaw, rising to the
    // sideburns and dipping under the lower lip so the mouth stays clear.
    const tone = mix(beardColor, C.skin, 0.62);
    moustacheBand(tone, 0.42, -0.0385, 0.0070);
  } else if (style === 'goatee') {
    const chin = loft([
      { y: -0.178, rx: 0.012, front: 0.016, back: 0.012, cz: 0.060 },
      { y: -0.152, rx: 0.026, front: 0.028, back: 0.022, cz: 0.062 },
      { y: -0.122, rx: 0.034, front: 0.034, back: 0.026, cz: 0.058 },
      { y: -0.096, rx: 0.030, front: 0.030, back: 0.022, cz: 0.056 },
    ], 18, { capTop: false });
    pieces.push(piece(chin, beardColor, null));
    moustacheBand(beardColor, 0.52, -0.0385, 0.0100);
  } else if (style === 'full') {
    // A full sculpted beard: one continuous shell that rises to the sideburns,
    // dips under the lower lip and tapers under the chin. It reads as hair on
    // the jaw, not as stacked balls or rods.
    const beardShell = loft([
      { y: -0.124, rx: 0.010, front: 0.030, back: 0.022, cz: 0.022 },
      { y: -0.113, rx: 0.022, front: 0.044, back: 0.032, cz: 0.018 },
      { y: -0.098, rx: 0.036, front: 0.060, back: 0.046, cz: 0.012 },
      { y: -0.080, rx: 0.050, front: 0.074, back: 0.060, cz: 0.006 },
      { y: -0.056, rx: 0.060, front: 0.086, back: 0.074, cz: 0.002 },
      {
        y: -0.026, rx: 0.068, front: 0.098, back: 0.086, cz: 0.000,
        yWave: (a) => -0.060 * Math.pow(Math.max(0, Math.sin(a)), 1.6),
      },
    ], 30, { capTop: false, capBottom: true });
    const beardTone = mix(beardColor, C.skin, 0.42);
    pieces.push(piece(beardShell, beardTone, null));
    moustacheBand(mix(beardTone, C.skin, 0.22), 0.46, -0.0375, 0.0060);
    if (false && opts.beardGrey) {
      // Salt-and-pepper streaks: grey waves down the chin and a grey centre
      // to the moustache, the way an older survivor's beard greys first.
      const grey = mix(opts.beardGrey, beardColor, 0.45);
      const rows = [
        { y: -0.166, rx: 0.020, front: 0.042, cz: 0.020 },
        { y: -0.150, rx: 0.038, front: 0.064, cz: 0.016 },
        { y: -0.128, rx: 0.054, front: 0.082, cz: 0.012 },
        { y: -0.104, rx: 0.066, front: 0.092, cz: 0.008 },
        { y: -0.080, rx: 0.075, front: 0.099, cz: 0.004 },
      ];
      const shellZ = (y, x) => {
        const i = rows.findIndex((r) => y <= r.y);
        const a = rows[Math.max(0, i - 1)];
        const b = rows[Math.max(0, i)];
        const t = a === b ? 0 : (y - a.y) / (b.y - a.y);
        const rx = a.rx + (b.rx - a.rx) * t;
        const front = a.front + (b.front - a.front) * t;
        const cz = a.cz + (b.cz - a.cz) * t;
        return cz + front * Math.sqrt(Math.max(0.12, 1 - (x / rx) ** 2));
      };
      const streak = (xz, r) => pieces.push(piece(strandGeo(
        xz.map(([x, y]) => [x, y, shellZ(y, x) + 0.0014]), r, 12), grey, null, null, 'hair'));
      streak([[0.002, -0.154], [0.001, -0.132], [-0.002, -0.108], [0.000, -0.086]], 0.0030);
      for (const sx of [-1, 1]) {
        streak([[sx * 0.026, -0.148], [sx * 0.031, -0.126], [sx * 0.034, -0.104], [sx * 0.031, -0.084]], 0.0026);
        streak([[sx * 0.056, -0.092], [sx * 0.059, -0.076]], 0.0022);
      }
      moustacheBand(grey, 0.34, -0.0366, 0.0042);
    }
  }
}

/*
 * The anatomical profiles every surface is built from.
 *
 * They are exported because clothes have to be cut from the same measurements
 * as the body: a garment is an offset shell over one of these stacks, not a
 * cylinder that happens to be about the right size. When a profile changes, the
 * body and everything worn over it change together.
 */
export const TORSO_PROFILE = [
  { y: -0.185, rx: 0.124, front: 0.086, back: 0.092, cz: -0.002 },
  { y: -0.155, rx: 0.136, front: 0.091, back: 0.098, cz: -0.002 },
  { y: -0.115, rx: 0.142, front: 0.096, back: 0.102, cz: -0.001 },
  { y: -0.070, rx: 0.137, front: 0.096, back: 0.098, cz: 0.000 },
  { y: -0.030, rx: 0.144, front: 0.102, back: 0.099, cz: -0.002 },
  { y: 0.010, rx: 0.153, front: 0.112, back: 0.103, cz: -0.004 },
  { y: 0.048, rx: 0.165, front: 0.123, back: 0.109, cz: -0.006 },
  { y: 0.086, rx: 0.172, front: 0.128, back: 0.113, cz: -0.007 },
  { y: 0.118, rx: 0.169, front: 0.123, back: 0.112, cz: -0.006 },
  { y: 0.146, rx: 0.163, front: 0.111, back: 0.106, cz: -0.004 },
  { y: 0.170, rx: 0.146, front: 0.097, back: 0.094, cz: -0.002 },
  { y: 0.188, rx: 0.114, front: 0.079, back: 0.079, cz: -0.001 },
  { y: 0.200, rx: 0.078, front: 0.060, back: 0.064, cz: 0.0 },
].map((s) => ({ ...s, rx: s.rx * 0.96, front: s.front * 0.96, back: s.back * 0.96 }));

function buildTorso(opts = {}) {
  const hooded = opts.hood !== false;
  const tanked = opts.tank !== false;
  const shape = opts.shape || {};
  const waist = shape.waist ?? 1;
  const chest = shape.chest ?? 1;
  // Torso as an anatomical stack, not a barrel: iliac crest, waist hollow,
  // ribcage flare, pectoral shelf, clavicle line, trapezius slope.
  const torsoProfile = TORSO_PROFILE.map((s) => {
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
  const torso = loft(torsoProfile.map((s) => ({
    ...s,
    wave: (x, z, a, y) => {
      // the ribcage is wider than it is deep, and the flanks hollow in above the
      // iliac crest: two low-frequency terms give the trunk an hourglass read
      const flank = Math.max(0, Math.cos(a)) * Math.max(0, 1 - Math.abs(y + 0.02) / 0.12);
      const breath = Math.sin(a * 2 + y * 5) * 0.0016;
      return {
        x: Math.cos(a * 3 + y * 37) * 0.0014 + flank * 0.004 * Math.sign(x),
        z: breath,
      };
    },
  })), 40);
  const pieces = [piece(torso, C.hoodie, clothShade)];

  if (hooded) {
  // The hood is sculpted, not a sphere behind the neck.
  const hood = loft(
    [
      { y: 0.07, rx: 0.12, front: 0.07, back: 0.11, cz: -0.052 },
      { y: 0.105, rx: 0.14, front: 0.08, back: 0.13, cz: -0.06 },
      { y: 0.145, rx: 0.135, front: 0.075, back: 0.125, cz: -0.062 },
      { y: 0.176, rx: 0.105, front: 0.06, back: 0.1, cz: -0.058 },
      { y: 0.195, rx: 0.062, front: 0.04, back: 0.064, cz: -0.05 },
    ],
    18,
    { capBottom: false, capTop: false }
  );
  pieces.push(piece(hood, C.hoodieLight, clothShade));

  const hoodEdge = loft(
    [
      { y: 0.095, rx: 0.111, front: 0.078, back: 0.083, cz: -0.048 },
      { y: 0.13, rx: 0.124, front: 0.082, back: 0.09, cz: -0.052 },
      { y: 0.165, rx: 0.108, front: 0.068, back: 0.078, cz: -0.05 },
    ],
    16,
    { capBottom: false, capTop: false }
  );
  pieces.push(piece(hoodEdge, C.hoodieDark, clothShade));
  }

  if (tanked) {
  // White tank visible through the open hoodie.
  const tank = curvedPanel({
    y0: -0.14,
    y1: 0.085,
    widthAt: (y) => {
      const t = Math.min(1, Math.max(0, (y + 0.14) / 0.225));
      return 0.078 + Math.sin(t * Math.PI) * 0.016 - t * 0.01;
    },
    frontAt: (y) => profileAt(torsoProfile, y),
    offset: 0.024,
    color: C.tank,
    shade: clothShade,
    rows: 12,
    cols: 10,
  });
  pieces.push(tank);
  } else {
    // A plain shirt keeps the torso readable under vests, coats and tunics
    // without inheriting Noah's hood and tank layers.
    const placket = new THREE.BoxGeometry(0.006, 0.255, 0.007);
    pieces.push(piece(placket, C.hoodieLight, null, matrix(0, 0.0, 0.127)));
  }

  // Keep the white tank as a single readable layer. Separate straps and
  // zipper bars were reading as suspenders at gameplay distance.

  // Ribbed hem. The tank is deliberately uninterrupted; the hoodie edge is
  // conveyed by the silhouette and collar rather than floating bars.

  const hem = loft(
    [
      { y: -0.18, rx: 0.136, front: 0.098, back: 0.096 },
      { y: -0.162, rx: 0.143, front: 0.101, back: 0.099 },
      { y: -0.145, rx: 0.147, front: 0.102, back: 0.1 },
    ],
    24,
    { capBottom: false, capTop: false }
  );
  pieces.push(piece(hem, C.hoodieLight, clothShade));

  // Neck and collarbone area, visible above the hoodie.
  const neck = loft(
    [
      { y: 0.150, rx: 0.056, front: 0.056, back: 0.053, cz: -0.002 },
      { y: 0.196, rx: 0.053, front: 0.054, back: 0.051, cz: -0.002 },
      { y: 0.235, rx: 0.053, front: 0.055, back: 0.051, cz: 0.0 },
      { y: 0.262, rx: 0.052, front: 0.054, back: 0.051, cz: 0.0 },
    ],
    20,
    { capBottom: false, capTop: false }
  );
  pieces.push(piece(neck, C.skin, skinShade));

  // The trapezius slope lives in TORSO_PROFILE (it rises to y 0.200 and closes),
  // so an extra cone on top of it was only ever an open rim: its top edge showed
  // past every costume as a thin wire arcing behind the shoulders.

  const collar = loft(
    [
      { y: 0.138, rx: 0.068, front: 0.076, back: 0.068, cz: -0.003 },
      { y: 0.158, rx: 0.074, front: 0.081, back: 0.072, cz: -0.003 },
      { y: 0.170, rx: 0.069, front: 0.076, back: 0.068, cz: -0.003 },
    ],
    20,
    { capBottom: false, capTop: false }
  );
  pieces.push(piece(collar, hooded ? C.hoodieDark : C.hoodieLight, clothShade));

  return pieces;
}

/* ---------------------------------------------------- dressed body builders */

/* A smooth ball centred exactly on a physics joint anchor. Because a sphere
 * looks the same from every angle, it fills the seam between two rigid limb
 * shells no matter how far the joint bends: the shoulder, elbow, hip, knee and
 * neck can never open a hole into the body. */
const JOINT_BALL = new THREE.SphereGeometry(1, 24, 18);
function jointCap(x, y, z, sx, sy, sz, color, surface, shade = null) {
  return piece(JOINT_BALL, color, shade, matrix(x, y, z, 0, 0, 0, sx, sy, sz), surface);
}
// A smoother, slightly smaller filler for the knee. It stays just inside the
// leg surface when the leg is straight, so it does not draw a ring around the
// knee; when the knee bends it rounds the fold instead of opening a hole.
const KNEE_BALL = new THREE.SphereGeometry(1, 28, 20);
function kneeCap(x, y, z, sx, sy, sz, color, surface, shade = null) {
  return piece(KNEE_BALL, color, shade, matrix(x, y, z, 0, 0, 0, sx, sy, sz), surface);
}

/** A thin tube following a 3D path; drawstrings, zipper tape, piping. */
function tubeOn(points, r, color, surface = 'cotton', shade = null, seg = 7) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return piece(new THREE.TubeGeometry(curve, Math.max(8, points.length * 3), r, seg, false), color, shade, null, surface);
}

/** A point on the curved front of the torso at (x, y), pushed out by offset. */
function torsoPoint(shape, x, y, offset = 0.02) {
  const s = profileAt(torsoAt(shape), y);
  const bow = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.03, s.rx)) ** 2));
  return [x, y, (s.cz ?? 0) + (s.front ?? s.rx) * bow + offset];
}

/**
 * The torso with real garment layers. The body underneath is skin; the tank and
 * hoodie are separate shells with thickness, the hoodie is genuinely open down
 * the front, and every opening carries a rolled edge, zip, pocket and stitches.
 * Flyers get the skin torso only and their wardrobe adds the clothes.
 */
function buildDressedTorso(opts = {}) {
  const hooded = opts.hood !== false;
  const tanked = opts.tank !== false;
  const shape = opts.shape || {};
  const torsoProfile = torsoAt(shape);
  const pieces = [];

  // Inner body: skin, with the same ribcage and flank shaping the clothes use.
  const body = loft(torsoProfile.map((s) => ({
    ...s,
    wave: (x, z, a, y) => {
      const flank = Math.max(0, Math.cos(a)) * Math.max(0, 1 - Math.abs(y + 0.02) / 0.12);
      const breath = Math.sin(a * 2 + y * 5) * 0.0016;
      return {
        x: Math.cos(a * 3 + y * 37) * 0.0014 + flank * 0.004 * Math.sign(x),
        z: breath,
      };
    },
    }) ), 24);
  pieces.push(piece(body, C.skin, skinShade, null, 'skin'));
  // Pectoral line so the bare torso still reads as anatomy through the opening.
  for (const sx of [-1, 1]) {
    pieces.push(piece(new THREE.SphereGeometry(1, 18, 12), C.skin, skinShade,
      matrix(sx * 0.068, 0.072, 0.098, 0, 0, 0, 0.056, 0.028, 0.014), 'skin'));
  }

  // Neck and collarbone are skin and stay visible above every garment.
  const neck = loft([
    { y: 0.150, rx: 0.056, front: 0.056, back: 0.053, cz: -0.002 },
    { y: 0.196, rx: 0.053, front: 0.054, back: 0.051, cz: -0.002 },
    { y: 0.235, rx: 0.053, front: 0.055, back: 0.051, cz: 0.0 },
    { y: 0.262, rx: 0.052, front: 0.054, back: 0.051, cz: 0.0 },
  ], 18, { capBottom: false, capTop: false });
  pieces.push(piece(neck, C.skin, skinShade, null, 'skin'));
  // Joint fillers at the real physics anchors (shoulder ±0.19, 0.13; neck 0, 0.18).
  // The hoodie covers its own shoulder in fleece; a bare torso shows a deltoid.
  const shoulderCol = hooded ? C.hoodie : C.skin;
  const shoulderShade = hooded ? clothShade : skinShade;
  const shoulderSurf = hooded ? 'fleece' : 'skin';
  for (const sx of [-1, 1]) {
    // Tucked just under the garment shoulder line: it fills the armpit when
    // the arm lifts without sitting on top of the sleeve as a shoulder pad.
    pieces.push(jointCap(sx * 0.182, 0.116, 0, 0.055, 0.050, 0.055, shoulderCol, shoulderSurf, shoulderShade));
  }
  pieces.push(jointCap(0, 0.19, -0.003, 0.060, 0.056, 0.058, C.skin, 'skin', skinShade));

  if (!hooded && !tanked) return pieces;

  if (tanked) {
    // Tank top: a real cotton layer with its own hem and neck binding.
    const tank = rolledShell(torsoProfile, {
      y0: -0.192, y1: 0.112, grow: 0.0048, seg: 16, bottom: true, top: false, roll: 0.003,
    });
    pieces.push(piece(tank, C.tank, clothShade, null, 'cotton'));
    pieces.push(piece(ribbedBand(torsoProfile, {
      y0: -0.202, y1: -0.181, grow: 0.0092, seg: 14, roll: 0.0032,
    }), C.tankShade, clothShade, null, 'rib'));
    pieces.push(piece(ribbedBand(torsoProfile, {
      y0: 0.092, y1: 0.110, grow: 0.0082, seg: 14, roll: 0.0028,
    }), C.tankShade, clothShade, null, 'rib'));
    // Stitched neckline and side seams on the tank.
    const thread = mix(C.tankShade, 0xffffff, 0.28);
    for (const sx of [-1, 1]) {
      const side = [];
      for (let i = 0; i <= 8; i += 1) {
        const y = -0.175 + (0.088 + 0.175) * (i / 8);
        const s = profileAt(torsoProfile, y);
        side.push([sx * (s.rx + 0.0050), y, (s.cz ?? 0) + 0.003 * sx]);
      }
      pieces.push(...stitchRun(side, thread, { r: 0.0011, dash: 0.006, gap: 0.0045, surface: 'cotton' }));
    }
  }

  if (hooded) {
    const gap = 0.205;
    const grow = 0.019;
    // Open-front hoodie shell: outer fleece, inner facing, rolled front rims.
    const shell = openShellParts(torsoProfile, {
      y0: -0.198, y1: 0.186, grow, thickness: 0.0065, gap, seg: 20,
    });
    pieces.push(piece(shell.outer, C.hoodie, clothShade, null, 'fleece'));
    pieces.push(piece(shell.inner, C.hoodieDark, clothShade, null, 'fleece'));
    pieces.push(piece(shell.edge, C.hoodieLight, clothShade, null, 'rib'));

    // Ribbed hem band, open at the front like the body of the hoodie.
    const hem = openShellParts(torsoProfile, {
      y0: -0.214, y1: -0.180, grow: grow + 0.0045, depthGrow: grow + 0.0045,
      thickness: 0.008, gap: gap + 0.008, seg: 18, top: true,
    });
    pieces.push(piece(hem.outer, C.hoodieLight, clothShade, null, 'rib'));
    pieces.push(piece(hem.inner, C.hoodieDark, clothShade, null, 'rib'));
    pieces.push(piece(hem.edge, C.hoodieDark, clothShade, null, 'rib'));
    // vertical rib lines along the hem band
    for (let i = 0; i < 12; i += 1) {
      const a = Math.PI / 2 + gap + 0.12 + (Math.PI * 2 - gap * 2 - 0.24) * (i / 11);
      const s = profileAt(torsoProfile, -0.198);
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      const depth = sn >= 0 ? s.front : s.back;
      const x = (s.cx ?? 0) + (s.rx + grow + 0.007) * cs;
      const z = (s.cz ?? 0) + (depth + grow + 0.007) * sn;
      pieces.push(piece(new THREE.BoxGeometry(0.0018, 0.026, 0.0018), C.hoodieDark, null,
        matrix(x, -0.198, z, 0, -a, 0), 'rib'));
    }

    // Collar: a thick open band round the neck, with a ribbed inner edge.
    const collar = openShellParts(torsoProfile, {
      y0: 0.140, y1: 0.202, grow: grow + 0.005, depthGrow: grow + 0.003,
      thickness: 0.0075, gap: 0.56, seg: 14, bottom: true, top: true,
    });
    pieces.push(piece(collar.outer, C.hoodie, clothShade, null, 'fleece'));
    pieces.push(piece(collar.inner, C.hoodieDark, clothShade, null, 'fleece'));
    pieces.push(piece(collar.edge, C.hoodieLight, clothShade, null, 'rib'));

    // The hood itself: outer shell, darker lining and a rolled rim.
    const hoodRings = [
      { y: 0.100, rx: 0.122, front: 0.072, back: 0.114, cz: -0.052 },
      { y: 0.135, rx: 0.142, front: 0.082, back: 0.132, cz: -0.060 },
      { y: 0.175, rx: 0.136, front: 0.076, back: 0.126, cz: -0.062 },
      { y: 0.206, rx: 0.106, front: 0.061, back: 0.101, cz: -0.058 },
      { y: 0.226, rx: 0.063, front: 0.041, back: 0.065, cz: -0.050 },
    ];
    pieces.push(piece(loft(hoodRings, 10, { capBottom: false, capTop: false }), C.hoodieLight, clothShade, null, 'fleece'));
    pieces.push(piece(loft(hoodRings.map((s) => ({
      ...s, rx: s.rx - 0.008, front: s.front - 0.006, back: s.back - 0.008, y: s.y + 0.004,
    })), 10, { capBottom: false, capTop: false }), C.hoodieDark, clothShade, null, 'fleece'));
    pieces.push(piece(loft(hoodRings.map((s) => ({
      ...s, rx: s.rx + 0.006, front: s.front + 0.006, back: s.back + 0.006,
      y: s.y + (s.y > 0.17 ? 0.004 : -0.002),
    })).slice(0, 4), 10, { capBottom: false, capTop: false }), C.hoodieDark, clothShade, null, 'rib'));
    // hood seam across the crown
    pieces.push(...stitchRun([
      [0, 0.160, -0.126], [0, 0.188, -0.112], [0, 0.216, -0.090], [0, 0.232, -0.060],
    ], mix(C.hoodieLight, 0xffffff, 0.18), { r: 0.0013, dash: 0.007, gap: 0.004, surface: 'fleece' }));

    // Drawstrings hanging from the collar into the opening.
    const stringColor = mix(C.tank, 0xffffff, 0.35);
    for (const sx of [-1, 1]) {
      const pts = [
        torsoPoint(shape, sx * 0.026, 0.150, grow + 0.006),
        torsoPoint(shape, sx * 0.030, 0.118, grow + 0.011),
        torsoPoint(shape, sx * 0.025, 0.084, grow + 0.012),
        torsoPoint(shape, sx * 0.031, 0.056, grow + 0.012),
      ];
      pieces.push(tubeOn(pts, 0.0032, stringColor, 'cotton', null, 6));
      const tip = pts[pts.length - 1];
      pieces.push(piece(new THREE.CylinderGeometry(0.0036, 0.0036, 0.022, 16), C.metal, null,
        matrix(tip[0], tip[1] - 0.010, tip[2]), 'metal'));
    }

    // Kangaroo pocket: two curved fleece panels either side of the opening,
    // each with a rolled top lip and a row of stitches.
    const pocketShape = (sx) => ({
      y0: -0.166, y1: -0.050, cx: sx * 0.086, halfW: (y) => 0.052 - Math.max(0, (y + 0.09)) * 0.06,
      offset: grow + 0.0075, rows: 8, cols: 7,
    });
    for (const sx of [-1, 1]) {
      const p = pocketShape(sx);
      pieces.push(curvedPanel({
        y0: p.y0, y1: p.y1,
        widthAt: (y) => p.halfW(y),
        frontAt: (y) => profileAt(torsoProfile, y),
        offset: p.offset,
        color: C.hoodieLight, shade: clothShade, surface: 'fleece', rows: 5, cols: 5,
      }));
      // top lip of the pocket opening
      const lip = [];
      for (let i = 0; i <= 6; i += 1) {
        const x = sx * 0.086 + (-0.050 + 0.100 * (i / 6));
        lip.push(torsoPoint(shape, x, -0.050, grow + 0.010));
      }
      pieces.push(tubeOn(lip, 0.0026, C.hoodieDark, 'rib', null, 4));
      // stitch row just below the opening and down the outer edge
      pieces.push(...stitchRun(lip.map(([x, y, z]) => [x, y - 0.007, z + 0.001]),
        mix(C.hoodieLight, 0xffffff, 0.32), { r: 0.0011, dash: 0.005, gap: 0.004, surface: 'cotton' }));
      const side = [];
      const s0 = p.halfW(-0.10);
      for (let i = 0; i <= 6; i += 1) {
        const y = -0.156 + (0.100) * (i / 6);
        side.push(torsoPoint(shape, sx * (0.086 + s0), y, grow + 0.0085));
      }
      pieces.push(...stitchRun(side, mix(C.hoodieLight, 0xffffff, 0.25),
        { r: 0.001, dash: 0.005, gap: 0.0045, surface: 'cotton' }));
    }

    // Zipper tapes, teeth and pull down both front edges.
    const edgeX = (y) => profileAt(torsoProfile, y).rx * Math.sin(gap);
    for (const sx of [-1, 1]) {
      const pts = [];
      const teeth = [];
      for (let i = 0; i <= 8; i += 1) {
        const y = -0.190 + 0.366 * (i / 8);
        const s = profileAt(torsoProfile, y);
        const x = sx * edgeX(y);
        const z = (s.cz ?? 0) + (s.front + grow) * Math.cos(gap);
        pts.push([x, y, z + 0.0045]);
        teeth.push([x - sx * 0.006, y, z + 0.0075]);
      }
      pieces.push(tubeOn(pts, 0.0034, C.hoodieDark, 'rib', null, 4));
      pieces.push(...stitchRun(teeth, C.metal, { r: 0.0017, dash: 0.0032, gap: 0.0042, surface: 'metal' }));
    }
    const pullP = torsoPoint(shape, -0.028, 0.078, grow + 0.012);
    pieces.push(piece(new RoundedBoxGeometry(0.012, 0.026, 0.006, 1, 0.002), C.metal, null,
      matrix(pullP[0], pullP[1], pullP[2], 0, 0, 0), 'metal'));
    pieces.push(piece(new THREE.TorusGeometry(0.010, 0.0022, 5, 8), C.metal, null,
      matrix(pullP[0], pullP[1] - 0.022, pullP[2]), 'metal'));

    // Side seams: a raised stitch run from under the arm to the hem.
    for (const sx of [-1, 1]) {
      const seam = [];
      for (let i = 0; i <= 10; i += 1) {
        const y = -0.170 + 0.315 * (i / 10);
        const s = profileAt(torsoProfile, y);
        seam.push([sx * (s.rx + grow + 0.0008), y, (s.cz ?? 0) + 0.001 * sx]);
      }
      pieces.push(...stitchRun(seam, mix(C.hoodieLight, 0xffffff, 0.22),
        { r: 0.001, dash: 0.006, gap: 0.0045, surface: 'fleece' }));
    }
  }

  return pieces;
}

export const PELVIS_PROFILE = [
  {
    y: -0.128, rx: 0.078, front: 0.070, back: 0.078, cz: -0.004,
    yWave: (a) => 0.034 * Math.abs(Math.cos(a)),
  },
  {
    y: -0.112, rx: 0.114, front: 0.088, back: 0.096, cz: -0.006,
    yWave: (a) => 0.014 * Math.abs(Math.cos(a)),
  },
  { y: -0.098, rx: 0.146, front: 0.100, back: 0.106, cz: -0.008 },
  { y: -0.070, rx: 0.154, front: 0.104, back: 0.112, cz: -0.008 },
  { y: -0.030, rx: 0.148, front: 0.101, back: 0.108, cz: -0.006 },
  { y: 0.008, rx: 0.142, front: 0.098, back: 0.101, cz: -0.004 },
  { y: 0.052, rx: 0.134, front: 0.094, back: 0.094, cz: -0.002 },
  { y: 0.100, rx: 0.126, front: 0.089, back: 0.089, cz: 0.0 },
  { y: 0.124, rx: 0.121, front: 0.086, back: 0.086, cz: 0.0 },
].map((s) => ({ ...s, rx: s.rx * 0.96, front: s.front * 0.96, back: s.back * 0.96 }));

function buildPelvis() {
  // Hips are a saddle, not a cylinder: the glutes sit behind, the iliac crest
  // flares at the top, and the crotch closes between the legs.
  const profile = PELVIS_PROFILE;
  const pelvis = loft(profile.map((s) => ({
    ...s,
    wave: (x, z, a) => {
      // gluteal swell behind, and a soft hollow where the thigh meets the hip
      const back = Math.max(0, -Math.sin(a));
      const side = Math.abs(Math.cos(a));
      return { x: side * back * 0.0035 * Math.sign(x), z: back * Math.sin(Math.abs(x) * 46) * 0.004 };
    },
  })), 34);
  const pieces = [piece(pelvis, C.jeans, denimShade)];

  const waistband = loft(
    [
      { y: 0.102, rx: 0.132, front: 0.097, back: 0.098 },
      { y: 0.116, rx: 0.132, front: 0.097, back: 0.098 },
      { y: 0.13, rx: 0.127, front: 0.092, back: 0.093 },
    ],
    24,
    { capBottom: false, capTop: false }
  );
  pieces.push(piece(waistband, C.belt, clothShade));
  // The belt stays clean; small loops read as loose tabs at gameplay distance.

  // Two short denim leg roots bridge the hip shell into the thigh meshes. They
  // overlap both, so the pelvis no longer ends in a visible skirt-like hem.
  const legRoot = loft(
    [
      { y: -0.070, rx: 0.058, front: 0.072, back: 0.068, cz: -0.002 },
      { y: -0.100, rx: 0.066, front: 0.082, back: 0.076, cz: -0.002 },
      { y: -0.140, rx: 0.070, front: 0.086, back: 0.080, cz: -0.002 },
      { y: -0.175, rx: 0.066, front: 0.080, back: 0.076, cz: -0.001 },
    ],
    22,
    { capBottom: false, capTop: false }
  );
  pieces.push(piece(legRoot, C.jeans, denimShade, matrix(-0.084, 0, 0)));
  pieces.push(piece(legRoot, C.jeans, denimShade, matrix(0.084, 0, 0)));

  const fly = new THREE.BoxGeometry(0.006, 0.09, 0.005);
  pieces.push(piece(fly, C.jeansDark, null, matrix(0, 0.02, 0.128, 0, 0, 0)));
  const button = new THREE.SphereGeometry(0.008, 16, 12);
  pieces.push(piece(button, C.metal, null, matrix(0, 0.083, 0.127, 0, 0, 0, 1, 1, 0.35), 'metal'));
  // A real buckle: the one polished piece of metal on the body, so the eye has
  // something to find at the waist and the belt stops reading as a stripe.
  const buckle = new RoundedBoxGeometry(0.042, 0.030, 0.012, 2, 0.005);
  pieces.push(piece(buckle, C.metal, null, matrix(0, 0.114, 0.101, 0, 0, 0), 'metal'));
  const buckleHole = new THREE.BoxGeometry(0.020, 0.010, 0.014);
  pieces.push(piece(buckleHole, C.belt, null, matrix(0, 0.114, 0.101), 'cloth'));
  // Two rivets on the front pockets, worn bright the way denim actually wears.
  const rivet = new THREE.SphereGeometry(0.0042, 16, 12);
  pieces.push(piece(rivet, C.metal, null, matrix(-0.092, 0.056, 0.098, 0, 0, 0, 1, 1, 0.5), 'metal'));
  pieces.push(piece(rivet, C.metal, null, matrix(0.092, 0.056, 0.098, 0, 0, 0, 1, 1, 0.5), 'metal'));

  // Front pocket bars were reading as scratches at gameplay distance; the
  // fly, button and waistband already carry the jeans read.

  // Clean seat: the small rectangular pockets read as patches at gameplay
  // distance and fought the hip silhouette.

  return pieces;
}

export function upperArmProfile(side) {
  // Upper arm: a deltoid that rolls inward under the trapezius, then a biceps
  // belly at the front and a triceps mass at the back, tapering into a narrow
  // elbow. The roll is part of this profile so the shoulder is ONE volume:
  // a separate deltoid cap on top of an arm that already had a shoulder made a
  // double bulge that read as a shoulder pad.
  return [
    { y: 0.182, rx: 0.010, front: 0.011, back: 0.010, cx: -side * 0.060 },
    { y: 0.170, rx: 0.026, front: 0.030, back: 0.028, cx: -side * 0.052 },
    { y: 0.154, rx: 0.041, front: 0.046, back: 0.044, cx: -side * 0.042 },
    { y: 0.136, rx: 0.049, front: 0.055, back: 0.052, cx: -side * 0.034 },
    { y: 0.116, rx: 0.051, front: 0.058, back: 0.054, cx: -side * 0.028 },
    { y: 0.086, rx: 0.049, front: 0.056, back: 0.052, cx: -side * 0.024 },
    { y: 0.042, rx: 0.046, front: 0.052, back: 0.048, cx: -side * 0.020 },
    { y: -0.010, rx: 0.044, front: 0.048, back: 0.046, cx: -side * 0.018 },
    { y: -0.070, rx: 0.041, front: 0.044, back: 0.046, cx: -side * 0.016 },
    { y: -0.120, rx: 0.038, front: 0.039, back: 0.041, cx: -side * 0.014 },
    { y: -0.145, rx: 0.033, front: 0.034, back: 0.035, cx: -side * 0.012 },
    { y: -0.153, rx: 0.012, front: 0.013, back: 0.012, cx: -side * 0.012 },
  ].map((s) => ({ ...s, rx: s.rx * 0.92, front: s.front * 0.92, back: s.back * 0.92 }));
}

function buildUpperArm(side, sleeve = 'long', deltoidPad = false) {
  const profile = upperArmProfile(side);
  const arm = loft(profile.map((s) => ({
    ...s,
    wave: (x, z, a, y) => {
      // deltoid crease and biceps groove: shallow, but they break the tube
      const delt = Math.max(0, 1 - Math.abs(y - 0.13) / 0.05);
      const bic = Math.max(0, 1 - Math.abs(y - 0.06) / 0.07);
      const groove = Math.sin(a * 2 + 0.4) * 0.0035;
      return { x: groove * delt, z: groove * bic };
    },
  })), 26, { capTop: false });
  const sleeved = sleeve === 'long' || sleeve === 'full';
  const pieces = [piece(arm, sleeved ? C.hoodie : C.skin, sleeved ? clothShade : skinShade)];
  if (sleeve === 'long') {
    const cuff = loft(
      [
        { y: -0.148, rx: 0.047, front: 0.05, back: 0.049 },
        { y: -0.132, rx: 0.052, front: 0.055, back: 0.054 },
      ],
      16,
      { capBottom: false, capTop: false }
    );
    pieces.push(piece(cuff, C.hoodieLight, clothShade));
  } else if (sleeve === 'short') {
    // A real short sleeve: the arm is skin underneath, with a soft cloth tube
    // over the deltoid and a hem where the sleeve ends.
    const short = profile.filter((p) => p.y >= 0.04).map((p) => ({
      ...p,
      rx: p.rx + 0.004,
      front: (p.front ?? p.rx) + 0.004,
      back: (p.back ?? p.rx) + 0.004,
    }));
    const sleeveGeo = loft(short, 24, { capTop: false, capBottom: false });
    pieces.push(piece(sleeveGeo, C.hoodie, clothShade));
    // The hem band sits on the sleeve it belongs to. A centred ring here used to
    // stand 3 cm outboard of the arm profile and read as a floating shoulder pad.
    const hem = loft(
      [
        { y: 0.036, rx: 0.0505, front: 0.056, back: 0.053, cx: -side * 0.019 },
        { y: 0.054, rx: 0.0525, front: 0.058, back: 0.055, cx: -side * 0.020 },
      ],
      18,
      { capBottom: false, capTop: false }
    );
    pieces.push(piece(hem, C.hoodieLight, clothShade));
  }

  // The shoulder is one continuous sleeve volume now. The old outer seam and
  // raglan bar are gone: at roster distance they read as a separate shoulder
  // pad rather than cloth folding over the deltoid.
  return pieces;
}

export const LOWER_ARM_PROFILE = [
  // The forearm reaches a little past the elbow joint: two pointed ends met at a
  // single point, so any bend opened a visible notch between them.
  // The top two rings sit just inside the upper-arm shell: buried while the arm
  // hangs, but wide enough to keep the joint filled when the elbow folds.
  { y: 0.174, rx: 0.034, front: 0.037, back: 0.035 },
  { y: 0.160, rx: 0.034, front: 0.038, back: 0.035 },
  { y: 0.142, rx: 0.036, front: 0.041, back: 0.038 },
  { y: 0.120, rx: 0.043, front: 0.048, back: 0.044 },
  { y: 0.085, rx: 0.046, front: 0.051, back: 0.047 },
  { y: 0.040, rx: 0.041, front: 0.045, back: 0.041 },
  { y: 0.0, rx: 0.036, front: 0.040, back: 0.037 },
  { y: -0.06, rx: 0.032, front: 0.035, back: 0.032 },
  { y: -0.112, rx: 0.028, front: 0.031, back: 0.029 },
  { y: -0.138, rx: 0.026, front: 0.029, back: 0.027 },
  { y: -0.150, rx: 0.011, front: 0.012, back: 0.011 },
].map((s) => ({ ...s, rx: s.rx * 0.92, front: s.front * 0.92, back: s.back * 0.92 }));

function buildLowerArm(side, sleeve = 'long') {
  // Forearm: the flexor mass sits high under the elbow, then the arm tapers to a
  // wrist half the width of the elbow — that taper is most of what makes a limb
  // read as an arm rather than a pipe.
  const profile = LOWER_ARM_PROFILE;
  const full = sleeve === 'full';
  const arm = loft(profile, 24, { capTop: false });
  const pieces = [piece(arm, full ? C.hoodie : C.skin, full ? clothShade : skinShade)];

  if (sleeve === 'long') {
    // Noah's rolled hoodie cuff at the elbow.
    const cuff = loft(
      [
        { y: 0.142, rx: 0.055, front: 0.06, back: 0.056 },
        { y: 0.154, rx: 0.06, front: 0.064, back: 0.061 },
      ],
      16,
      { capBottom: false, capTop: true }
    );
    pieces.push(piece(cuff, C.hoodie, clothShade));
  } else if (full) {
    // A full sleeve reaches the wrist; the hand remains skin below it.
    const cuff = loft(
      [
        { y: -0.138, rx: 0.034, front: 0.037, back: 0.034 },
        { y: -0.118, rx: 0.039, front: 0.042, back: 0.039 },
      ],
      16,
      { capBottom: false, capTop: false }
    );
    pieces.push(piece(cuff, C.hoodieLight, clothShade));
  }

  // Palm and individual fingers. They are merged into the forearm so the
  // existing rigid-body hierarchy still only has one visible hand.
  //
  // A hand at the end of a hanging arm is not a flat paddle with four spikes on
  // it: the palm is a narrow wedge, the knuckles follow an arc, and every finger
  // rests in a shallow curl. The curl is what stops the hand reading as a rake
  // of separate tubes, which is exactly how the straight version looked.
  const palm = loft(
    [
      { y: -0.135, rx: 0.034, front: 0.026, back: 0.025, cz: 0.001 },
      { y: -0.163, rx: 0.044, front: 0.032, back: 0.029, cz: 0.004 },
      { y: -0.192, rx: 0.046, front: 0.033, back: 0.028, cz: 0.007 },
      { y: -0.210, rx: 0.043, front: 0.031, back: 0.025, cz: 0.009 },
    ],
    16
  );
  pieces.push(piece(palm, C.skin, skinShade));

  const fingerX = [-0.0300, -0.0100, 0.0100, 0.0300];
  const fingerLength = [0.070, 0.081, 0.077, 0.061];
  const knuckle = new THREE.SphereGeometry(1, 16, 12);
  for (let i = 0; i < 4; i += 1) {
    const len = fingerLength[i];
    // The four segments curl forward by nearly a centimetre each: enough that
    // the gaps between the fingers close and the hand reads as a fist at rest.
    const finger = loft(
      [
        { y: 0, rx: 0.0112, front: 0.0120, back: 0.0112, cz: 0 },
        { y: -len * 0.34, rx: 0.0106, front: 0.0114, back: 0.0106, cz: 0.008 },
        { y: -len * 0.64, rx: 0.0098, front: 0.0106, back: 0.0098, cz: 0.019 },
        { y: -len * 0.86, rx: 0.0086, front: 0.0092, back: 0.0086, cz: 0.032 },
        { y: -len, rx: 0.0062, front: 0.0066, back: 0.0062, cz: 0.044 },
      ],
      9
    );
    pieces.push(piece(finger, C.skin, skinShade, matrix(fingerX[i], -0.201, 0.0055, 0.10, 0, side * 0.02)));
    // knuckle at the base of each finger, on the arc of the palm head
    pieces.push(piece(knuckle, C.skin, skinShade, matrix(fingerX[i], -0.198, 0.014, 0, 0, 0,
      0.0128, 0.0108, 0.0128), 'skin'));
  }
  // thenar pad and the heel of the hand
  const thenar = new THREE.SphereGeometry(1, 20, 16);
  pieces.push(piece(thenar, C.skin, skinShade, matrix(-side * 0.026, -0.186, 0.020, 0, 0, 0,
    0.022, 0.029, 0.021), 'skin'));

  // Thumb: it comes off the side of the palm and lies across it, not beside it.
  const thumb = loft(
    [
      { y: -0.170, rx: 0.0155, front: 0.0165, back: 0.0150, cz: 0.014 },
      { y: -0.192, rx: 0.0136, front: 0.0146, back: 0.0136, cz: 0.028 },
      { y: -0.212, rx: 0.0104, front: 0.0112, back: 0.0104, cz: 0.041 },
      { y: -0.224, rx: 0.0072, front: 0.0078, back: 0.0072, cz: 0.052 },
    ],
    9
  );
  pieces.push(piece(thumb, C.skin, skinShade, matrix(-side * 0.036, 0, 0, 0.30, 0, side * 0.34)));

  // Small nail plates keep the hand from reading as a mitten at close range.
  const nail = new THREE.BoxGeometry(0.0092, 0.0075, 0.003);
  for (let i = 0; i < 4; i += 1) {
    const len = fingerLength[i];
    pieces.push(piece(nail, C.nail, null, matrix(fingerX[i], -0.201 - len * 0.88, 0.041, 0.55, 0, 0)));
  }

  return pieces;
}

export function thighProfile(side = 1) {
  return [
    { y: 0.278, rx: 0.008, front: 0.010, back: 0.010, cz: -0.002, cx: -side * 0.044 },
    { y: 0.258, rx: 0.026, front: 0.030, back: 0.028, cz: -0.002, cx: -side * 0.040 },
    { y: 0.242, rx: 0.048, front: 0.054, back: 0.052, cz: -0.002, cx: -side * 0.036 },
    { y: 0.216, rx: 0.077, front: 0.082, back: 0.084, cz: -0.002, cx: -side * 0.028 },
    { y: 0.207, rx: 0.073, front: 0.078, back: 0.079, cz: -0.002, cx: -side * 0.026 },
    { y: 0.19, rx: 0.065, front: 0.074, back: 0.073, cz: -0.003, cx: -side * 0.030 },
    { y: 0.145, rx: 0.075, front: 0.082, back: 0.083, cz: -0.003, cx: -side * 0.022 },
    { y: 0.09, rx: 0.081, front: 0.086, back: 0.082, cz: -0.002, cx: -side * 0.012 },
    { y: 0.025, rx: 0.074, front: 0.084, back: 0.074, cz: 0.0, cx: -side * 0.004 },
    { y: -0.06, rx: 0.063, front: 0.069, back: 0.066, cz: 0.002 },
    { y: -0.145, rx: 0.054, front: 0.058, back: 0.058, cz: 0.002 },
    { y: -0.196, rx: 0.045, front: 0.047, back: 0.048, cz: 0.001 },
    // The thigh keeps going past the knee joint, then rounds off *inside* the
    // shin. Its last full ring is as wide as the shin's knee ring, so the fold
    // where the shin takes over is a level line instead of a pointed flap, and
    // the rounded end is swallowed by the calf below it.
    { y: -0.210, rx: 0.044, front: 0.045, back: 0.046, cz: 0.001 },
    { y: -0.226, rx: 0.040, front: 0.041, back: 0.042, cz: 0.001 },
    { y: -0.240, rx: 0.033, front: 0.034, back: 0.035, cz: 0.001 },
    { y: -0.252, rx: 0.023, front: 0.024, back: 0.025, cz: 0.001 },
    { y: -0.264, rx: 0.011, front: 0.012, back: 0.012, cz: 0.001 },
  ].map((s) => ({ ...s, rx: s.rx * 0.92, front: s.front * 0.92, back: s.back * 0.92 }));
}

function buildThigh(side = 1) {
  const profile = thighProfile(side);
  const thigh = loft(profile.map((s) => ({
    ...s,
    wave: (x, z, a, y) => {
      const fold = Math.max(0, 1 - Math.abs(y + 0.08) / 0.12);
      return { x: Math.cos(a * 3 + y * 42) * 0.0018 * fold, z: Math.sin(a * 3 + y * 38) * 0.0018 * fold };
    },
  })), 26);
  const pieces = [piece(thigh, C.jeans, denimShade)];

  // No painted seam down the outside of the thigh and no bar across the knee:
  // at roster distance a straight dark line on a leg reads as a stray wire and
  // a knee stripe reads as a joint in a mannequin. The shape carries the leg.

  return pieces;
}

export const SHIN_PROFILE = [
  // The knee end is deliberately narrow: the thigh above it is wider, so the two
  // lofts meet inside one another. A calf-width ring this high cut a lens-shaped
  // patch through the front of every knee, which read as a moulded knee pad.
  { y: 0.208, rx: 0.036, front: 0.038, back: 0.037, cz: 0.0 },
  { y: 0.196, rx: 0.042, front: 0.043, back: 0.043, cz: 0.0 },
  { y: 0.178, rx: 0.045, front: 0.045, back: 0.047, cz: -0.001 },
  { y: 0.150, rx: 0.048, front: 0.046, back: 0.054, cz: -0.002 },
  { y: 0.115, rx: 0.050, front: 0.045, back: 0.068, cz: -0.005 },
  { y: 0.075, rx: 0.055, front: 0.045, back: 0.080, cz: -0.008 },
  { y: 0.030, rx: 0.050, front: 0.041, back: 0.069, cz: -0.006 },
  { y: -0.045, rx: 0.040, front: 0.037, back: 0.051, cz: -0.002 },
  { y: -0.120, rx: 0.033, front: 0.033, back: 0.037, cz: 0.0 },
  { y: -0.152, rx: 0.032, front: 0.034, back: 0.035, cz: 0.0 },
  { y: -0.158, rx: 0.011, front: 0.012, back: 0.012, cz: 0.0 },
].map((s) => ({ ...s, rx: s.rx * 0.92, front: s.front * 0.92, back: s.back * 0.92 }));

/** The sneaker last every shoe, boot and slipper is cut from. */
export const SHOE_LAST = [
  { z: -0.086, halfW: 0.032, bottom: -0.170, top: -0.086, round: 0.60 },
  { z: -0.058, halfW: 0.042, bottom: -0.174, top: -0.084, round: 0.62 },
  { z: -0.016, halfW: 0.047, bottom: -0.176, top: -0.082, round: 0.62 },
  { z: 0.028, halfW: 0.049, bottom: -0.177, top: -0.086, round: 0.62 },
  { z: 0.070, halfW: 0.048, bottom: -0.177, top: -0.093, round: 0.60 },
  { z: 0.108, halfW: 0.045, bottom: -0.176, top: -0.101, round: 0.58 },
  { z: 0.142, halfW: 0.038, bottom: -0.175, top: -0.112, round: 0.56 },
  { z: 0.170, halfW: 0.026, bottom: -0.173, top: -0.123, round: 0.54 },
  { z: 0.184, halfW: 0.012, bottom: -0.171, top: -0.134, round: 0.50 },
].map((s) => ({ ...s, z: s.z * 0.94, halfW: s.halfW * 0.90 }));

function buildShin() {
  const profile = SHIN_PROFILE;
  const shin = loft(profile.map((s) => ({
    ...s,
    wave: (x, z, a, y) => {
      const fold = Math.max(0, 1 - Math.abs(y + 0.06) / 0.11);
      return { x: Math.cos(a * 3 + y * 44) * 0.0016 * fold, z: Math.sin(a * 3 + y * 39) * 0.0016 * fold };
    },
  })), 24);
  const pieces = [piece(shin, C.jeans, denimShade)];

  const crease = new THREE.BoxGeometry(0.034, 0.003, 0.003);
  pieces.push(piece(crease, C.jeansDark, null, matrix(-0.010, -0.03, 0.043, 0.06, 0, 0.09)));

  // Sneaker: one lofted last from heel to toe. The upper, the midsole and the
  // outsole share the same outline, which is what stops a shoe reading as a box
  // balanced on a white slab.
  // Heel and instep are tall, the toe box drops away: that slope is what makes
  // a shoe read as footwear instead of a slipper with a flat top.
  const last = SHOE_LAST;
  pieces.push(piece(loftZ(last, 22), C.shoe, clothShade));

  // the white midsole runs the whole length and wraps a little past the upper
  pieces.push(piece(loftZ(last.map((s) => ({
    ...s, halfW: s.halfW + 0.0035, bottom: -0.166, top: -0.150,
  })), 22), mix(C.sole, 0x9aa0a6, 0.35), clothShade));
  // outsole, slightly proud of the midsole so it reads as a separate part
  pieces.push(piece(loftZ(last.map((s) => ({
    ...s, halfW: s.halfW + 0.0025, bottom: -0.182, top: -0.163,
  })), 22), mix(C.sole, 0x6e747a, 0.62), clothShade));

  // toe bumper and heel tab, the two rubber parts a sneaker actually has
  pieces.push(piece(loftZ([
    { z: 0.142, halfW: 0.040, bottom: -0.168, top: -0.106, round: 0.56 },
    { z: 0.166, halfW: 0.029, bottom: -0.167, top: -0.116, round: 0.54 },
    { z: 0.181, halfW: 0.014, bottom: -0.166, top: -0.128, round: 0.50 },
  ], 18), mix(C.shoe, 0xf4f0e4, 0.22), clothShade));
  pieces.push(piece(new RoundedBoxGeometry(0.020, 0.034, 0.014, 2, 0.005), C.shoeLight, clothShade,
    matrix(0, -0.106, -0.086)));

  // laces sit on the instep, where the throat of the shoe is
  const lace = new THREE.CylinderGeometry(0.0035, 0.0035, 0.072, 12);
  for (let i = 0; i < 3; i += 1) {
    pieces.push(piece(lace, C.soleShade, null, matrix(0, -0.092 + i * 0.002, 0.088 - i * 0.026, 0, 0, Math.PI / 2)));
  }

  // a small side flash on each flank: the one bit of brand colour on the shoe
  for (const sx of [-1, 1]) {
    pieces.push(piece(loftZ([
      { z: 0.010, halfW: 0.0505, bottom: -0.140, top: -0.118, round: 0.62 },
      { z: 0.052, halfW: 0.0515, bottom: -0.142, top: -0.120, round: 0.62 },
      { z: 0.086, halfW: 0.0495, bottom: -0.142, top: -0.120, round: 0.60 },
    ], 12), C.sole, null, matrix(-sx * 0.0016, 0, 0)));
  }

  return pieces;
}

/* ------------------------------------------------- dressed limb builders */

/** A point on the front of the pelvis, pushed out by offset. */
function pelvisPoint(x, y, offset = 0.014) {
  const s = profileAt(PELVIS_PROFILE, y);
  const bow = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.03, s.rx)) ** 2));
  return [x, y, (s.cz ?? 0) + (s.front ?? s.rx) * bow + offset];
}

/** A point on the back of the pelvis. */
function pelvisBackPoint(x, y, offset = 0.014) {
  const s = profileAt(PELVIS_PROFILE, y);
  const bow = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.03, s.rx)) ** 2));
  return [x, y, (s.cz ?? 0) - (s.back ?? s.rx) * bow - offset];
}

/**
 * Pelvis with separate jeans: bare skin underneath, a denim shell over it with a
 * rolled waistband, belt with a real buckle and keeper loops, fly stitch, front
 * pocket arcs, rivets and two stitched back pockets.
 */
function buildDressedPelvis({ trousers = true } = {}) {
  const bodyProfile = PELVIS_PROFILE;
  const body = loft(bodyProfile.map((s) => ({
    ...s,
    wave: (x, z, a) => {
      const back = Math.max(0, -Math.sin(a));
      const side = Math.abs(Math.cos(a));
      return { x: side * back * 0.0035 * Math.sign(x), z: back * Math.sin(Math.abs(x) * 46) * 0.004 };
    },
  })), 16);
  const pieces = [piece(body, C.skin, skinShade, null, 'skin')];
  // Rounded hip sockets at the thigh anchors, so a raised or split leg never
  // exposes a flat cut edge under the pelvis shell.
  for (const sx of [-1, 1]) {
    pieces.push(jointCap(sx * 0.11, -0.10, 0, 0.079, 0.084, 0.082,
      trousers ? C.jeans : C.skin, trousers ? 'denim' : 'skin', trousers ? denimShade : skinShade));
  }
  if (!trousers) return pieces;

  const grow = 0.0125;
  // denim shell with a rolled top and bottom
  pieces.push(piece(rolledShell(bodyProfile, {
    y0: -0.124, y1: 0.124, grow, seg: 18, bottom: true, top: false, roll: 0.0035,
  }), C.jeans, denimShade, null, 'denim'));
  // yoke seam across the hips: turns the shell edge into a designed jeans seam
  const yoke = [];
  for (let i = 0; i <= 8; i += 1) {
    const x = -0.122 + 0.244 * (i / 8);
    yoke.push(pelvisPoint(x, -0.094 + Math.abs(x) * 0.16, grow + 0.0015));
  }
  pieces.push(...stitchRun(yoke, C.jeansLight, { r: 0.0013, dash: 0.006, gap: 0.004, surface: 'denim' }));
  // The thigh shells reach up into this shell and the pelvis body closes the crotch.

  // denim waistband, then the leather belt over it
  pieces.push(piece(ribbedBand(bodyProfile, {
    y0: 0.101, y1: 0.130, grow: grow + 0.004, seg: 18, roll: 0.0032,
  }), C.jeansDark, denimShade, null, 'denim'));
  pieces.push(piece(ribbedBand(bodyProfile, {
    y0: 0.108, y1: 0.126, grow: grow + 0.0085, seg: 16, roll: 0.0022,
  }), C.belt, clothShade, null, 'leather'));
  // belt loops: front pair and side pair
  for (const sx of [-1, 1]) {
    pieces.push(piece(new RoundedBoxGeometry(0.010, 0.036, 0.009, 1, 0.002), C.jeansDark, null,
      matrix(sx * 0.062, 0.117, 0.101, 0.08, 0, 0), 'denim'));
    pieces.push(piece(new RoundedBoxGeometry(0.011, 0.038, 0.009, 1, 0.002), C.jeansDark, null,
      matrix(sx * 0.130, 0.117, 0.006, 0, 0, 0), 'denim'));
    pieces.push(piece(new RoundedBoxGeometry(0.010, 0.036, 0.009, 1, 0.002), C.jeansDark, null,
      matrix(sx * 0.060, 0.117, -0.099, -0.08, 0, 0), 'denim'));
  }
  // fly seam and button
  const fly = [];
  for (let i = 0; i <= 6; i += 1) {
    const t = i / 6;
    const y = 0.096 - 0.135 * t;
    const x = 0.014 + 0.006 * Math.sin(t * Math.PI) + (t > 0.72 ? (t - 0.72) * -0.05 : 0);
    fly.push(pelvisPoint(x, y, grow + 0.002));
  }
  pieces.push(...stitchRun(fly, C.jeansLight, { r: 0.0015, dash: 0.007, gap: 0.0035, surface: 'denim' }));
  const flyFace = pelvisPoint(0.012, 0.055, grow + 0.001);
  pieces.push(tubeOn([[flyFace[0], 0.096, flyFace[2]], [flyFace[0] - 0.001, 0.074, flyFace[2]], [flyFace[0] + 0.001, 0.048, flyFace[2]]],
    0.0022, C.jeansDark, 'denim', null, 5));
  const buttonP = pelvisPoint(0, 0.102, grow + 0.012);
  pieces.push(piece(new THREE.SphereGeometry(0.0095, 18, 12), C.metal, null,
    matrix(buttonP[0], buttonP[1], buttonP[2], 0, 0, 0, 1, 1, 0.42), 'metal'));
  pieces.push(piece(new THREE.TorusGeometry(0.0072, 0.0015, 5, 12), C.jeansDark, null,
    matrix(buttonP[0], buttonP[1], buttonP[2] + 0.002, 0, 0, 0), 'denim'));
  // real buckle over the belt
  const buckle = new RoundedBoxGeometry(0.044, 0.032, 0.012, 1, 0.005);
  const bp = pelvisPoint(0, 0.117, grow + 0.011);
  pieces.push(piece(buckle, C.metal, null, matrix(0, 0.117, bp[2], 0, 0, 0), 'metal'));
  pieces.push(piece(new THREE.BoxGeometry(0.021, 0.011, 0.016), C.belt, null,
    matrix(0, 0.117, bp[2] + 0.002), 'leather'));
  pieces.push(tubeOn([[-0.021, 0.117, bp[2] + 0.0075], [0.021, 0.117, bp[2] + 0.0075]], 0.0018, C.metal, 'metal', null, 5));

  // front pocket arcs, coin pocket and rivets
  for (const sx of [-1, 1]) {
    const arc = [];
    for (let i = 0; i <= 7; i += 1) {
      const t = i / 7;
      const y = 0.092 - 0.078 * t;
      const x = sx * (0.082 + 0.044 * Math.sin(t * Math.PI * 0.62));
      arc.push(pelvisPoint(x, y, grow + 0.002));
    }
    pieces.push(...stitchRun(arc, C.jeansLight, { r: 0.0013, dash: 0.006, gap: 0.0035, surface: 'denim' }));
    const rivetP = pelvisPoint(sx * 0.088, 0.088, grow + 0.005);
    pieces.push(piece(new THREE.SphereGeometry(0.0046, 16, 12), C.metal, null,
      matrix(rivetP[0], rivetP[1], rivetP[2], 0, 0, 0, 1, 1, 0.55), 'metal'));
  }
  // small coin pocket inside the right front pocket
  const coin = [
    pelvisPoint(0.070, 0.074, grow + 0.003), pelvisPoint(0.098, 0.068, grow + 0.003),
    pelvisPoint(0.086, 0.048, grow + 0.003),
  ];
  pieces.push(...stitchRun(coin, C.jeansLight, { r: 0.0012, dash: 0.005, gap: 0.0035, surface: 'denim' }));

  // two stitched patch pockets on the seat
  for (const sx of [-1, 1]) {
    const cx = sx * 0.070;
    const outline = [
      pelvisBackPoint(cx - 0.036, 0.018, grow + 0.003), pelvisBackPoint(cx + 0.036, 0.018, grow + 0.003),
      pelvisBackPoint(cx + 0.031, -0.040, grow + 0.003), pelvisBackPoint(cx, -0.052, grow + 0.003),
      pelvisBackPoint(cx - 0.031, -0.040, grow + 0.003), pelvisBackPoint(cx - 0.036, 0.018, grow + 0.003),
    ];
    pieces.push(...stitchRun(outline, C.jeansLight, { r: 0.0013, dash: 0.006, gap: 0.0035, surface: 'denim' }));
    pieces.push(...stitchRun([
      pelvisBackPoint(cx - 0.034, 0.006, grow + 0.003), pelvisBackPoint(cx + 0.034, 0.006, grow + 0.003),
    ], C.jeansLight, { r: 0.0012, dash: 0.006, gap: 0.0035, surface: 'denim' }));
    // a subtle back seam from waistband into the seat
    pieces.push(...stitchRun([
      pelvisBackPoint(sx * 0.012, 0.100, grow + 0.001), pelvisBackPoint(sx * 0.010, 0.040, grow + 0.001),
      pelvisBackPoint(sx * 0.006, -0.060, grow + 0.001),
    ], C.jeansDark, { r: 0.0011, dash: 0.006, gap: 0.004, surface: 'denim' }));
  }
  return pieces;
}

function buildDressedThigh(side = 1, { trousers = true } = {}) {
  const profile = thighProfile(side);
  const skin = loft(profile.map((s) => ({
    ...s,
    wave: (x, z, a, y) => {
      const fold = Math.max(0, 1 - Math.abs(y + 0.08) / 0.12);
      return { x: Math.cos(a * 3 + y * 42) * 0.0018 * fold, z: Math.sin(a * 3 + y * 38) * 0.0018 * fold };
    },
  })), 18);
  const pieces = [piece(skin, C.skin, skinShade, null, 'skin')];
  // Smooth knee filler on the real knee hinge (thigh local y = -0.19). Kept
  // inside the leg surface so the straight leg has no ring around the knee.
  // A smooth, low-profile knee filler on the hinge (thigh local y = -0.19).
  // It sits just inside the leg surface in a straight leg, so no ball or ring
  // shows around the knee; it only closes the fold when the knee bends.
  pieces.push(kneeCap(0, -0.19, 0,
    trousers ? 0.0580 : 0.047, trousers ? 0.074 : 0.060, trousers ? 0.0605 : 0.049,
    trousers ? C.jeans : C.skin, trousers ? 'denim' : 'skin', trousers ? denimShade : skinShade));
  if (!trousers) return pieces;
  const grow = 0.0125;
  // The denim widens toward the hip so the shell tucks under the pelvis. At
  // the knee it uses the same even thickness as the skin profile: the thigh
  // shell carries on below the knee and narrows inside the wider shin shell,
  // while the shin shell carries on above the knee inside the thigh shell, so
  // neither ends in an open ledge and the two surfaces cross smoothly.
  const growAt = (y) => grow + Math.max(0, y - 0.120) * 0.055;
  const legSections = sliceProfile(profile, -0.240, 0.258).map((s) => {
    const g = growAt(s.y);
    return { ...s, rx: s.rx + g, front: (s.front ?? s.rx) + g, back: (s.back ?? s.rx) + g };
  });
  pieces.push(piece(loft(legSections, 14, { capBottom: false, capTop: false }), C.jeans, denimShade, null, 'denim'));
  // Round off the lower end of the thigh shell inside the shin.
  const thighTail = legSections[0];
  pieces.push(piece(KNEE_BALL, C.jeans, denimShade,
    matrix(0, thighTail.y, 0, 0, 0, 0, thighTail.rx * 0.96, 0.010, (thighTail.front + thighTail.back) * 0.5 * 0.96), 'denim'));
  // outer leg seam, double-stitched like a pair of jeans
  const seam = [];
  for (let i = 0; i <= 10; i += 1) {
    const y = 0.244 - 0.405 * (i / 10);
    const s = profileAt(profile, y);
    seam.push([(s.cx ?? 0) + (s.rx + grow + 0.0008), y, (s.cz ?? 0) + 0.002]);
  }
  pieces.push(...stitchRun(seam, C.jeansLight, { r: 0.0014, dash: 0.007, gap: 0.004, surface: 'denim' }));
  const seam2 = seam.map(([x, y, z]) => [x - 0.0028, y, z + 0.0035]);
  pieces.push(...stitchRun(seam2, C.jeansDark, { r: 0.0011, dash: 0.006, gap: 0.0045, surface: 'denim' }));
  // knee crease lines across the front thigh
  const crease = [];
  for (let i = 0; i <= 5; i += 1) {
    const t = i / 5;
    const x = -0.052 + 0.104 * t;
    const y = -0.178 + Math.sin(t * Math.PI) * 0.006;
    const s = profileAt(profile, y);
    const bow = Math.sqrt(Math.max(0.04, 1 - (x / Math.max(0.03, s.rx)) ** 2));
    crease.push([x, y, (s.cz ?? 0) + (s.front + grow) * bow + 0.001]);
  }
  pieces.push(tubeOn(crease, 0.0017, C.jeansDark, 'denim', null, 5));
  return pieces;
}

function buildDressedShin({ trousers = true } = {}) {
  const profile = SHIN_PROFILE;
  // The skin leg stops at the knee hinge too, so a bent knee never swings a
  // skin-coloured cap out in front of the trouser leg.
  const skinProfile = [
    ...profile.filter((s) => s.y < 0.189),
    { y: 0.190, rx: 0.0430, front: 0.0440, back: 0.0443, cz: 0.0 },
  ].sort((a, b) => a.y - b.y);
  const skin = loft(skinProfile, 18);
  const pieces = [piece(skin, C.skin, skinShade, null, 'skin')];
  // The thigh's knee ball covers the hinge from above; the shin's own top
  // ring tucks inside it, so the shin needs no second cap here.
  if (trousers) {
    const grow = 0.0125;
    // The shin shell stops at the knee hinge itself (world y 0), where the
    // smooth denim knee filler hides its top edge. It does not reach up the
    // thigh, so a bent knee never pushes a circular cut end out at the front.
    const shinShellProfile = skinProfile;
    pieces.push(piece(rolledShell(shinShellProfile, {
      y0: -0.142, y1: 0.190, grow, seg: 16, bottom: true, top: false, roll: 0.0042,
    }), C.jeans, denimShade, null, 'denim'));
    pieces.push(piece(KNEE_BALL, C.jeans, denimShade,
      matrix(0, 0.190, 0, 0, 0, 0, 0.0560, 0.012, 0.0572), 'denim'));
    // stacked hem at the ankle: a second, slightly wider denim fold
    pieces.push(piece(rolledShell(profile, {
      y0: -0.152, y1: -0.124, grow: grow + 0.0035, seg: 16, bottom: true, top: true, roll: 0.0032,
    }), C.jeansLight, denimShade, null, 'denim'));
    // outseam and a topstitched hem line
    const seam = [];
    for (let i = 0; i <= 8; i += 1) {
      const y = 0.186 - 0.318 * (i / 8);
      const s = profileAt(shinShellProfile, y);
      seam.push([(s.cx ?? 0) + (s.rx + grow + 0.0008), y, (s.cz ?? 0) + 0.002]);
    }
    pieces.push(...stitchRun(seam, C.jeansLight, { r: 0.0013, dash: 0.006, gap: 0.004, surface: 'denim' }));
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const s = profileAt(profile, -0.128);
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      const depth = sn >= 0 ? s.front : s.back;
      pieces.push(piece(new THREE.BoxGeometry(0.0014, 0.0022, 0.0055), C.jeansDark, null,
        matrix((s.cx ?? 0) + (s.rx + grow + 0.0049) * cs, -0.132, (s.cz ?? 0) + (depth + grow + 0.0049) * sn, 0, -a + Math.PI / 2, 0), 'denim'));
    }
  }

  // sneaker: last, midsole, outsole, toe bumper, heel tab, laces, side flash
  const last = SHOE_LAST;
  pieces.push(piece(loftZ(last, 10), C.shoe, clothShade, null, 'rubber'));
  pieces.push(piece(loftZ(last.map((s) => ({
    ...s, halfW: s.halfW + 0.0035, bottom: -0.166, top: -0.150,
  })), 10), mix(C.sole, 0x9aa0a6, 0.35), clothShade, null, 'sole'));
  pieces.push(piece(loftZ(last.map((s) => ({
    ...s, halfW: s.halfW + 0.0025, bottom: -0.182, top: -0.163,
  })), 10), mix(C.sole, 0x6e747a, 0.62), clothShade, null, 'sole'));
  pieces.push(piece(loftZ([
    { z: 0.142, halfW: 0.040, bottom: -0.168, top: -0.106, round: 0.56 },
    { z: 0.166, halfW: 0.029, bottom: -0.167, top: -0.116, round: 0.54 },
    { z: 0.181, halfW: 0.014, bottom: -0.166, top: -0.128, round: 0.50 },
  ], 8), mix(C.shoe, 0xf4f0e4, 0.22), clothShade, null, 'rubber'));
  pieces.push(piece(new RoundedBoxGeometry(0.020, 0.034, 0.014, 1, 0.005), C.shoeLight, clothShade,
    matrix(0, -0.106, -0.086), 'rubber'));
  const lace = new THREE.CylinderGeometry(0.0035, 0.0035, 0.072, 12);
  for (let i = 0; i < 3; i += 1) {
    pieces.push(piece(lace, C.soleShade, null,
      matrix(0, -0.092 + i * 0.002, 0.088 - i * 0.026, 0, 0, Math.PI / 2), 'cotton'));
  }
  // eyelet stitching rows either side of the laces
  for (const sx of [-1, 1]) {
    const eye = [];
    for (let i = 0; i <= 3; i += 1) eye.push([sx * 0.026, -0.100 + i * 0.012, 0.048 + i * 0.023]);
    pieces.push(...stitchRun(eye, C.soleShade, { r: 0.0011, dash: 0.0045, gap: 0.0035, surface: 'rubber' }));
  }
  for (const sx of [-1, 1]) {
    pieces.push(piece(loftZ([
      { z: 0.010, halfW: 0.0505, bottom: -0.140, top: -0.118, round: 0.62 },
      { z: 0.052, halfW: 0.0515, bottom: -0.142, top: -0.120, round: 0.62 },
      { z: 0.086, halfW: 0.0495, bottom: -0.142, top: -0.120, round: 0.60 },
    ], 8), C.sole, null, matrix(-sx * 0.0016, 0, 0), 'leather'));
  }
  // toe cap seam
  pieces.push(piece(new RoundedBoxGeometry(0.086, 0.004, 0.008, 1, 0.002), C.shoeLight, null,
    matrix(0, -0.124, 0.114, 0.55, 0, 0), 'rubber'));
  return pieces;
}

/**
 * Upper arm: bare skin with real deltoid/biceps volume, plus (for Noah) a
 * separate fleece sleeve with a rolled ribbed cuff and a stitched seam.
 */
function buildDressedUpperArm(side, sleeve = 'full') {
  const profile = upperArmProfile(side);
  const skin = loft(profile.map((s) => ({
    ...s,
    wave: (x, z, a, y) => {
      const delt = Math.max(0, 1 - Math.abs(y - 0.13) / 0.05);
      const bic = Math.max(0, 1 - Math.abs(y - 0.06) / 0.07);
      const groove = Math.sin(a * 2 + 0.4) * 0.0032;
      return { x: groove * delt, z: groove * bic };
    },
  })), 16, { capTop: false });
  const pieces = [piece(skin, C.skin, skinShade, null, 'skin')];
  // Rounded elbow at the real hinge, matching whichever layer covers the arm.
  const coverArm = sleeve === 'long';
  pieces.push(jointCap(0, -0.15, 0, 0.043, 0.046, 0.043,
    coverArm ? C.hoodie : C.skin, coverArm ? 'fleece' : 'skin', coverArm ? clothShade : skinShade));
  if (sleeve !== 'long') return pieces;
  const grow = 0.011;
  // separate sleeve shell over the arm
  pieces.push(piece(rolledShell(profile, {
    y0: -0.158, y1: 0.200, grow, seg: 18, bottom: true, top: false, roll: 0.0032,
  }), C.hoodie, clothShade, null, 'fleece'));
  // rolled ribbed cuff, attached at the sleeve end above the elbow
  pieces.push(piece(ribbedBand(profile, {
    y0: -0.174, y1: -0.132, grow: grow + 0.0065, seg: 24, roll: 0.004,
  }), C.hoodieLight, clothShade, null, 'rib'));
  // cuff ribs
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2;
    const s = profileAt(profile, -0.152);
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    const depth = sn >= 0 ? s.front : s.back;
    pieces.push(piece(new THREE.BoxGeometry(0.0018, 0.030, 0.0018), C.hoodieDark, null,
      matrix((s.cx ?? 0) + (s.rx + grow + 0.0085) * cs, -0.154, (s.cz ?? 0) + (depth + grow + 0.0085) * sn, 0, -a, 0), 'rib'));
  }
  // outer sleeve seam
  const seam = [];
  for (let i = 0; i <= 9; i += 1) {
    const y = 0.172 - 0.306 * (i / 9);
    const s = profileAt(profile, y);
    seam.push([(s.cx ?? 0) + (s.rx + grow + 0.0008), y, (s.cz ?? 0) + 0.002]);
  }
  pieces.push(...stitchRun(seam, mix(C.hoodieLight, 0xffffff, 0.24),
    { r: 0.0012, dash: 0.006, gap: 0.0045, surface: 'fleece' }));
  return pieces;
}

/**
 * Forearm, palm and articulated fingers. Fingers are spaced with visible gaps
 * and fan slightly; the thumb comes off the side of the palm. For Noah the
 * rolled sleeve cuff sits round the forearm above the elbow.
 */
function buildDressedLowerArm(side, sleeve = 'full') {
  const profile = LOWER_ARM_PROFILE;
  const arm = loft(profile, 16, { capTop: false });
  const pieces = [piece(arm, C.skin, skinShade, null, 'skin')];
  if (sleeve === 'long') {
    // short rolled sleeve section covering the top of the forearm, with a cuff
    pieces.push(piece(rolledShell(profile, {
      y0: 0.060, y1: 0.168, grow: 0.0115, seg: 12, bottom: true, top: false, roll: 0.0035,
    }), C.hoodie, clothShade, null, 'fleece'));
    pieces.push(piece(ribbedBand(profile, {
      y0: 0.046, y1: 0.086, grow: 0.017, seg: 12, roll: 0.0038,
    }), C.hoodieLight, clothShade, null, 'rib'));
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const s = profileAt(profile, 0.066);
      const cs = Math.cos(a);
      const sn = Math.sin(a);
      const depth = sn >= 0 ? s.front : s.back;
      pieces.push(piece(new THREE.BoxGeometry(0.0016, 0.028, 0.0016), C.hoodieDark, null,
        matrix((s.cx ?? 0) + (s.rx + 0.019) * cs, 0.064, (s.cz ?? 0) + (depth + 0.019) * sn, 0, -a, 0), 'rib'));
    }
  }

  // Palm: a narrow wedge, then four separated fingers with knuckle arcs.
  const palm = loft([
    { y: -0.135, rx: 0.034, front: 0.026, back: 0.025, cz: 0.001 },
    { y: -0.163, rx: 0.045, front: 0.032, back: 0.029, cz: 0.004 },
    { y: -0.192, rx: 0.047, front: 0.033, back: 0.028, cz: 0.007 },
    { y: -0.210, rx: 0.044, front: 0.031, back: 0.025, cz: 0.009 },
  ], 12);
  pieces.push(piece(palm, C.skin, skinShade, null, 'skin'));

  const fingerX = [-0.0320, -0.0108, 0.0108, 0.0320];
  const fingerLength = [0.070, 0.081, 0.077, 0.061];
  const knuckle = new THREE.SphereGeometry(1, 16, 12);
  for (let i = 0; i < 4; i += 1) {
    const len = fingerLength[i];
    const r = 0.0086;
    const finger = loft([
      { y: 0, rx: r, front: r * 1.08, back: r, cz: 0 },
      { y: -len * 0.34, rx: r * 0.96, front: r * 1.02, back: r * 0.96, cz: 0.008 },
      { y: -len * 0.64, rx: r * 0.88, front: r * 0.94, back: r * 0.88, cz: 0.019 },
      { y: -len * 0.86, rx: r * 0.78, front: r * 0.84, back: r * 0.78, cz: 0.032 },
      { y: -len, rx: r * 0.58, front: r * 0.62, back: r * 0.58, cz: 0.044 },
    ], 6);
    const splay = (i - 1.5) * 0.055;
    pieces.push(piece(finger, C.skin, skinShade,
      matrix(fingerX[i], -0.201, 0.0055, 0.10, 0, splay), 'skin'));
    pieces.push(piece(knuckle, C.skin, skinShade, matrix(fingerX[i], -0.198, 0.014, 0, 0, 0,
      0.0098, 0.0086, 0.0100), 'skin'));
  }
  const thenar = new THREE.SphereGeometry(1, 16, 12);
  pieces.push(piece(thenar, C.skin, skinShade, matrix(-side * 0.026, -0.186, 0.020, 0, 0, 0,
    0.019, 0.026, 0.018), 'skin'));
  const thumb = loft([
    { y: -0.170, rx: 0.0125, front: 0.0135, back: 0.0120, cz: 0.014 },
    { y: -0.192, rx: 0.0108, front: 0.0118, back: 0.0108, cz: 0.028 },
    { y: -0.212, rx: 0.0084, front: 0.0092, back: 0.0084, cz: 0.041 },
    { y: -0.224, rx: 0.0058, front: 0.0064, back: 0.0058, cz: 0.052 },
  ], 9);
  pieces.push(piece(thumb, C.skin, skinShade, matrix(-side * 0.036, 0, 0, 0.30, 0, side * 0.34), 'skin'));
  const nail = new THREE.BoxGeometry(0.0088, 0.0072, 0.003);
  for (let i = 0; i < 4; i += 1) {
    const len = fingerLength[i];
    const splay = (i - 1.5) * 0.055;
    pieces.push(piece(nail, C.nail, null,
      matrix(fingerX[i] + Math.sin(splay) * len * 0.9, -0.201 - len * 0.86, 0.040, 0.55, 0, splay), 'nail'));
  }
  return pieces;
}

/* --------------------------------------------------------------- skeleton */

/** A tube between local points, used for ribs, clavicles and small bones. */
function boneTube(points, radius, color, shade) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return piece(new THREE.TubeGeometry(curve, 18, radius, 9, false), color, shade);
}

/**
 * Bonehead is deliberately not a human volume recoloured white. He is built
 * from a real skull, spine, ribcage, pelvis and long bones, with open gaps
 * where a body would be, so the silhouette reads as a skeleton from every
 * angle and still breaks into the same eleven ragdoll bodies.
 */
function buildSkeleton(parts) {
  const out = new Map();
  const BONE = C.skin;
  const OLD = 0xd8cbaa;
  const SOCKET = 0x17130f;
  const TOOTH = 0xf3efe2;
  const sphere = new THREE.SphereGeometry(1, 34, 24);
  const joint = new THREE.SphereGeometry(1, 30, 22);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 28);

  // Skull, jaw, cheekbones, dark sockets and a gold tooth.
  const head = addPart(out, 'head');
  const skullPieces = [];
  skullPieces.push(piece(sphere, BONE, null, matrix(0, 0.035, 0.0, 0, 0, 0, 0.098, 0.108, 0.108)));
  skullPieces.push(piece(sphere, BONE, null, matrix(0, -0.025, 0.038, 0, 0, 0, 0.084, 0.072, 0.082)));
  // Brow ridge and cheekbones give the face structure instead of a smooth egg.
  skullPieces.push(piece(sphere, BONE, null, matrix(-0.052, 0.058, 0.075, 0, 0, -0.16, 0.045, 0.021, 0.038)));
  skullPieces.push(piece(sphere, BONE, null, matrix(0.052, 0.058, 0.075, 0, 0, 0.16, 0.045, 0.021, 0.038)));
  skullPieces.push(piece(sphere, BONE, null, matrix(-0.062, -0.022, 0.062, 0, 0, -0.2, 0.028, 0.035, 0.028)));
  skullPieces.push(piece(sphere, BONE, null, matrix(0.062, -0.022, 0.062, 0, 0, 0.2, 0.028, 0.035, 0.028)));
  for (const sx of [-1, 1]) {
    skullPieces.push(piece(sphere, SOCKET, null, matrix(sx * 0.040, 0.027, 0.095, 0, 0, 0, 0.030, 0.032, 0.018)));
    skullPieces.push(piece(sphere, BONE, null, matrix(sx * 0.040, 0.055, 0.092, 0, 0, 0, 0.038, 0.010, 0.012)));
    skullPieces.push(piece(sphere, BONE, null, matrix(sx * 0.057, -0.048, 0.075, 0, 0, 0, 0.018, 0.040, 0.024)));
  }
  skullPieces.push(piece(new THREE.ConeGeometry(1, 1, 8), SOCKET, null, matrix(0, -0.018, 0.106, 1.35, 0, 0, 0.017, 0.028, 0.012)));
  // Upper jaw and a separate lower jaw with individually readable teeth.
  skullPieces.push(piece(sphere, BONE, null, matrix(0, -0.064, 0.065, 0, 0, 0, 0.064, 0.026, 0.054)));
  skullPieces.push(piece(new RoundedBoxGeometry(0.10, 0.036, 0.075, 2, 0.012), BONE, null, matrix(0, -0.092, 0.052, 0.05, 0, 0)));
  for (const sx of [-1, 1]) {
    skullPieces.push(piece(cylinder, BONE, null, matrix(sx * 0.056, -0.062, 0.016, 0.18, 0, sx * 0.1, 0.014, 0.06, 0.014)));
  }
  for (let i = 0; i < 6; i += 1) {
    skullPieces.push(piece(new THREE.BoxGeometry(0.016, 0.025, 0.012), i === 4 ? 0xd9b44a : TOOTH, null,
      matrix(-0.043 + i * 0.0172, -0.068, 0.108, 0.02, 0, 0)));
  }
  // A short cervical column keeps the skull attached to the ribcage.
  for (let i = 0; i < 3; i += 1) {
    skullPieces.push(piece(sphere, BONE, null, matrix(0, -0.13 + i * 0.026, -0.005, 0, 0, 0, 0.024, 0.016, 0.022)));
  }
  addMesh(head, combine(skullPieces));

  // Spine, sternum, clavicles, scapulae and a ribcage that wraps in two halves.
  const torso = addPart(out, 'torso');
  const torsoPieces = [];
  for (let i = 0; i < 11; i += 1) {
    torsoPieces.push(piece(sphere, BONE, null, matrix(0, 0.17 - i * 0.033, -0.017, 0, 0, 0, 0.023, 0.017, 0.021)));
  }
  // Two lumbar vertebrae carry the column down to the sacrum. Without them the
  // ribcage stopped at the waist and the skeleton showed a 4 cm gap between the
  // torso and pelvis the moment the ragdoll bent.
  for (let i = 0; i < 2; i += 1) {
    const r = 0.021 - i * 0.002;
    torsoPieces.push(piece(sphere, BONE, null, matrix(0, -0.193 - i * 0.031, -0.014, 0, 0, 0, r, 0.016, r * 0.9)));
  }
  torsoPieces.push(piece(new THREE.BoxGeometry(1, 1, 1), BONE, null, matrix(0, 0.045, 0.077, 0, 0, 0, 0.032, 0.20, 0.022)));
  for (let i = 0; i < 7; i += 1) {
    const y = 0.125 - i * 0.030;
    const w = 0.150 - i * 0.007;
    const front = 0.075 + Math.sin(i * 0.55) * 0.008;
    for (const sx of [-1, 1]) {
      torsoPieces.push(boneTube([
        [0, y - 0.008, -0.02],
        [sx * w * 0.45, y - 0.010, 0.015],
        [sx * w, y - 0.006, 0.045],
        [sx * w * 0.72, y - 0.017, front],
        [0, y - 0.021, front + 0.012],
      ], 0.0085, BONE, null));
    }
  }
  for (const sx of [-1, 1]) {
    torsoPieces.push(boneTube([
      [0, 0.158, 0.045], [sx * 0.07, 0.155, 0.04], [sx * 0.145, 0.142, 0.0],
    ], 0.010, BONE, null));
    torsoPieces.push(piece(sphere, BONE, null, matrix(sx * 0.105, 0.075, -0.072, 0, 0, sx * 0.2, 0.055, 0.07, 0.018)));
    torsoPieces.push(piece(joint, BONE, null, matrix(sx * 0.155, 0.145, 0, 0, 0, 0, 0.043, 0.043, 0.043)));
  }
  addMesh(torso, combine(torsoPieces));

  // Pelvis: sacrum, iliac wings and hip sockets.
  const pelvis = addPart(out, 'pelvis');
  const pelvisPieces = [];
  pelvisPieces.push(piece(sphere, BONE, null, matrix(0, -0.018, -0.012, 0, 0, 0, 0.052, 0.075, 0.045)));
  for (const sx of [-1, 1]) {
    // Flattened iliac blades read as a pelvis rather than three loose balls.
    pelvisPieces.push(piece(sphere, BONE, null, matrix(sx * 0.068, -0.018, 0.004, 0.08, sx * 0.18, sx * 0.42, 0.092, 0.096, 0.032)));
    pelvisPieces.push(piece(sphere, BONE, null, matrix(sx * 0.078, -0.048, 0.002, 0, sx * 0.3, sx * 0.2, 0.060, 0.055, 0.038)));
    pelvisPieces.push(piece(joint, BONE, null, matrix(sx * 0.083, -0.10, 0, 0, 0, 0, 0.035, 0.035, 0.035)));
  }
  addMesh(pelvis, combine(pelvisPieces));

  // Long bones with knuckles at every joint and skeletal hands and feet.
  for (const side of [1, -1]) {
    const upper = addPart(out, side > 0 ? 'armUL' : 'armUR');
    const upperPieces = [
      piece(cylinder, side < 0 ? OLD : BONE, null, matrix(0, 0.015, 0, 0, 0, 0, 0.026, 0.265, 0.026)),
      piece(joint, BONE, null, matrix(0, 0.145, 0, 0, 0, 0, 0.040, 0.040, 0.038)),
      piece(joint, BONE, null, matrix(0, -0.132, 0, 0, 0, 0, 0.035, 0.035, 0.034)),
    ];
    addMesh(upper, combine(upperPieces));

    const lower = addPart(out, side > 0 ? 'armLL' : 'armLR');
    const lowerPieces = [
      piece(cylinder, side < 0 ? OLD : BONE, null, matrix(-0.014, 0.015, 0.006, 0, 0, 0.03, 0.014, 0.245, 0.014)),
      piece(cylinder, side < 0 ? OLD : BONE, null, matrix(0.015, 0.012, 0.004, 0, 0, -0.04, 0.012, 0.235, 0.012)),
      piece(joint, BONE, null, matrix(0, -0.138, 0.004, 0, 0, 0, 0.029, 0.026, 0.026)),
      piece(new THREE.BoxGeometry(1, 1, 1), BONE, null, matrix(0, -0.174, 0.008, 0, 0, 0, 0.055, 0.052, 0.028)),
    ];
    for (let i = 0; i < 4; i += 1) {
      lowerPieces.push(piece(cylinder, BONE, null, matrix(
        -0.027 + i * 0.018, -0.225 - (i === 1 ? 0.006 : 0), 0.014,
        0.18, 0, side * 0.03, 0.007, 0.060, 0.007,
      )));
    }
    lowerPieces.push(piece(cylinder, BONE, null, matrix(-side * 0.035, -0.19, 0.025, 0.45, 0, side * 0.3, 0.009, 0.045, 0.009)));
    addMesh(lower, combine(lowerPieces));

    const thigh = addPart(out, side > 0 ? 'thighL' : 'thighR');
    const thighPieces = [
      piece(cylinder, BONE, null, matrix(0, 0.03, 0, 0, 0, 0, 0.032, 0.29, 0.032)),
      piece(joint, BONE, null, matrix(0, 0.185, 0, 0, 0, 0, 0.044, 0.042, 0.042)),
      piece(joint, BONE, null, matrix(0, -0.165, 0, 0, 0, 0, 0.042, 0.040, 0.040)),
    ];
    addMesh(thigh, combine(thighPieces));

    const shin = addPart(out, side > 0 ? 'shinL' : 'shinR');
    const shinPieces = [
      piece(cylinder, BONE, null, matrix(-0.018, 0.02, 0.008, 0, 0, 0.02, 0.021, 0.285, 0.021)),
      piece(cylinder, BONE, null, matrix(0.020, 0.01, 0.005, 0, 0, -0.025, 0.011, 0.265, 0.011)),
      piece(joint, BONE, null, matrix(0, -0.145, 0.005, 0, 0, 0, 0.028, 0.025, 0.026)),
      piece(new THREE.BoxGeometry(1, 1, 1), BONE, null, matrix(0, -0.165, 0.075, 0.0, 0, 0, 0.065, 0.026, 0.135)),
    ];
    for (let i = 0; i < 4; i += 1) {
      shinPieces.push(piece(cylinder, BONE, null, matrix(-0.029 + i * 0.019, -0.183, 0.155, 0.2, 0, side * 0.04, 0.008, 0.065, 0.008)));
    }
    addMesh(shin, combine(shinPieces));
    for (const name of [side > 0 ? 'armUL' : 'armUR', side > 0 ? 'armLL' : 'armLR',
      side > 0 ? 'thighL' : 'thighR', side > 0 ? 'shinL' : 'shinR']) {
      out.get(name).userData.stretch = true;
    }
  }

  for (const { name } of parts) {
    if (!out.has(name)) {
      const stage = addPart(out, name);
      addMesh(stage, combine([piece(new THREE.SphereGeometry(0.03, 16, 12), BONE, null)]));
    }
  }
  return out;
}

function buildHumanoid(parts, options = {}) {
  const out = new Map();
  const eyeColor = options.eyeColor ?? C.eyeBrown;
  const sleeve = options.sleeve ?? 'long';
  const shape = options.shape || {};

  const torsoStage = addPart(out, 'torso');
  addMesh(torsoStage, combine(buildTorso({
    hood: options.hood !== false,
    tank: options.tank !== false,
    shape,
  })));

  const pelvisStage = addPart(out, 'pelvis');
  addMesh(pelvisStage, combine(buildPelvis()));

  const headStage = addPart(out, 'head');
  // Slightly smaller visual head improves the flyer's adult proportions while
  // the physics head collider and neck joint stay exactly where they were.
  const headScale = options.headScale ?? [0.99, 0.97, 0.99];
  headStage.scale.set(headScale[0], headScale[1], headScale[2]);
  // The chin sat level with the trapezius, so every flyer read as having no
  // neck. The head collider and neck joint stay put; only the drawn head lifts,
  // and only by a centimetre: a helmet or a skull that carries its own costume
  // shell has to stay welded to the shoulders.
  headStage.position.y = options.headLift ?? 0.010;
  const headPieces = buildHead(eyeColor, {
    hair: options.hair ?? 'swept',
    beard: options.beard ?? 'none',
    beardColor: options.beardColor,
    hairGrey: options.hairGrey,
    beardGrey: options.beardGrey,
    glasses: options.glasses !== false,
    face: shape,
  });
  addMesh(headStage, combine(headPieces));
  addPaintedFace(headStage, headPieces, MAT, eyeColor, {
    face: shape, beard: options.beard ?? 'none', faceKey: options.faceKey || 'humanoid',
  });
  if (options.glasses !== false) {
    const lens = new THREE.CircleGeometry(1, 24);
    const lensMesh = new THREE.Mesh(lens, LENS_MAT);
    lensMesh.scale.set(0.0295, 0.0295, 1);
    lensMesh.position.set(-0.040, 0.024, 0.109);
    lensMesh.userData.ownedGeometry = true;
    headStage.add(lensMesh);
    const lensMesh2 = new THREE.Mesh(lens.clone(), LENS_MAT);
    lensMesh2.scale.set(0.0295, 0.0295, 1);
    lensMesh2.position.set(0.040, 0.024, 0.109);
    lensMesh2.userData.ownedGeometry = true;
    headStage.add(lensMesh2);
  }

  // The rig's L parts live on +X. Keep that geometric side explicit so the
  // deltoid, thumb, sleeve seam and shoe stripes face outward on both arms.
  for (const side of [1, -1]) {
    const upper = addPart(out, side > 0 ? 'armUL' : 'armUR');
    // The arm artwork is authored around its physics joint anchors (shoulder at
    // −0.06 from the body centre, elbow at 0), so it is NOT shifted inboard:
    // the visual hinge and the real hinge are the same point and the seam
    // cannot swing open.
    upper.position.x = 0;
    addMesh(upper, combine(buildUpperArm(side, sleeve, options.deltoid === true)));
    const lower = addPart(out, side > 0 ? 'armLL' : 'armLR');
    lower.position.x = 0;
    addMesh(lower, combine(buildLowerArm(side, sleeve)));
    const thigh = addPart(out, side > 0 ? 'thighL' : 'thighR');
    addMesh(thigh, combine(buildThigh(side)));
    const shin = addPart(out, side > 0 ? 'shinL' : 'shinR');
    addMesh(shin, combine(buildShin()));
    // Preserve the existing cartoon squash/stretch on fast-swinging limbs.
    for (const name of [side > 0 ? 'armUL' : 'armUR', side > 0 ? 'armLL' : 'armLR',
      side > 0 ? 'thighL' : 'thighR', side > 0 ? 'shinL' : 'shinR']) {
      out.get(name).userData.stretch = true;
    }
  }

  // Keep the expected part keys even if a caller hands us a reduced list.
  for (const { name } of parts) {
    if (!out.has(name)) {
      const stage = addPart(out, name);
      const fallback = new THREE.SphereGeometry(0.05, 16, 12);
      addMesh(stage, combine([piece(fallback, C.hoodie, null)]));
    }
  }

  // Visual-only body shaping. The stage is also the parent of the character's
  // costume, so sleeves, shorts, boots and coats follow the same waist, hip and
  // shoulder change without a second fitting pass. No joint or collider moves.
  const factorFor = (name) => {
    if (name === 'torso') return shape.torso ?? 1;
    if (name === 'pelvis') return shape.hip ?? 1;
    if (name.startsWith('arm')) return shape.arm ?? 1;
    if (name.startsWith('thigh') || name.startsWith('shin')) return shape.leg ?? 1;
    return 1;
  };
  for (const [name, group] of out) {
    if (name === 'head') continue;
    const fit = factorFor(name);
    if (fit === 1) continue;
    // Keep most of the arm's front-view width so the sleeve still meets the
    // shoulder socket; slim arms lose depth instead of drifting off the torso.
    const x = name.startsWith('arm') ? 1 - (1 - fit) * 0.3 : fit;
    group.children[0].scale.set(x, 1, fit);
  }

  return out;
}

/**
 * The dressed humanoid builder. Every part is built as bare skin first and the
 * garments are cut over it as separate shells with thickness, seams, pockets
 * and hardware. The part names, pivots, stretch flags and shape scaling are the
 * same contract the ragdoll has always driven.
 */
function buildDressedHumanoid(parts, options = {}) {
  const out = new Map();
  const eyeColor = options.eyeColor ?? C.eyeBrown;
  const shape = options.shape || {};
  const sleeves = options.sleeve ?? 'none';
  const trousers = options.trousers !== false;
  const mat = options.material || MAT;

  const torsoStage = addPart(out, 'torso');
  addMesh(torsoStage, combine(buildDressedTorso({
    hood: options.hood !== false,
    tank: options.tank !== false,
    shape,
  })), mat);

  const pelvisStage = addPart(out, 'pelvis');
  addMesh(pelvisStage, combine(buildDressedPelvis({ trousers })), mat);

  const headStage = addPart(out, 'head');
  const headScale = options.headScale ?? [0.99, 0.97, 0.99];
  headStage.scale.set(headScale[0], headScale[1], headScale[2]);
  headStage.position.y = options.headLift ?? 0.010;
  const headPieces = buildHead(eyeColor, {
    hair: options.hair ?? 'swept',
    beard: options.beard ?? 'none',
    beardColor: options.beardColor,
    hairGrey: options.hairGrey,
    beardGrey: options.beardGrey,
    glasses: options.glasses !== false,
    face: shape,
  });
  addMesh(headStage, combine(headPieces), mat);
  addPaintedFace(headStage, headPieces, mat, eyeColor, {
    face: shape, beard: options.beard ?? 'none', faceKey: options.faceKey || 'flyer',
  });
  if (options.glasses !== false) {
    const lens = new THREE.CircleGeometry(1, 24);
    const lensMesh = new THREE.Mesh(lens, LENS_MAT);
    lensMesh.scale.set(0.0295, 0.0295, 1);
    lensMesh.position.set(-0.040, 0.024, 0.109);
    lensMesh.userData.ownedGeometry = true;
    headStage.add(lensMesh);
    const lensMesh2 = new THREE.Mesh(lens.clone(), LENS_MAT);
    lensMesh2.scale.set(0.0295, 0.0295, 1);
    lensMesh2.position.set(0.040, 0.024, 0.109);
    lensMesh2.userData.ownedGeometry = true;
    headStage.add(lensMesh2);
  }

  for (const side of [1, -1]) {
    const upper = addPart(out, side > 0 ? 'armUL' : 'armUR');
    // Draw the arm on its physics anchors: the shoulder ball sits at −0.06
    // (world ±0.19) and the elbow at 0 (world ±0.25). The old 3 cm inboard
    // shift put both visible hinges off their pivots, which is what let the
    // sleeve and forearm swing away from the body.
    upper.position.x = 0;
    addMesh(upper, combine(buildDressedUpperArm(side, sleeves)), mat);
    const lower = addPart(out, side > 0 ? 'armLL' : 'armLR');
    lower.position.x = 0;
    addMesh(lower, combine(buildDressedLowerArm(side, sleeves)), mat);
    const thigh = addPart(out, side > 0 ? 'thighL' : 'thighR');
    addMesh(thigh, combine(buildDressedThigh(side, { trousers })), mat);
    const shin = addPart(out, side > 0 ? 'shinL' : 'shinR');
    addMesh(shin, combine(buildDressedShin({ trousers })), mat);
    for (const name of [side > 0 ? 'armUL' : 'armUR', side > 0 ? 'armLL' : 'armLR',
      side > 0 ? 'thighL' : 'thighR', side > 0 ? 'shinL' : 'shinR']) {
      out.get(name).userData.stretch = true;
    }
  }

  for (const { name } of parts) {
    if (!out.has(name)) {
      const stage = addPart(out, name);
      const fallback = new THREE.SphereGeometry(0.05, 16, 12);
      addMesh(stage, combine([piece(fallback, C.hoodie, null)]), mat);
    }
  }

  const factorFor = (name) => {
    if (name === 'torso') return shape.torso ?? 1;
    if (name === 'pelvis') return shape.hip ?? 1;
    if (name.startsWith('arm')) return shape.arm ?? 1;
    if (name.startsWith('thigh') || name.startsWith('shin')) return shape.leg ?? 1;
    return 1;
  };
  for (const [name, group] of out) {
    if (name === 'head') continue;
    const fit = factorFor(name);
    if (fit === 1) continue;
    const x = name.startsWith('arm') ? 1 - (1 - fit) * 0.3 : fit;
    group.children[0].scale.set(x, 1, fit);
  }
  out.userData = { material: mat, atlas: mat.userData.fabricAtlas || null };
  return out;
}

/** A palette signature so two identical outfits share one NPC/character atlas. */
export function paletteAtlasKey(palette = {}, style = {}) {
  return [palette.skin, palette.hoodie, palette.jeans, palette.shoe, palette.tank, style.sleeves]
    .map((v) => (v === undefined ? '' : Number(v).toString(16))).join('-') || 'default';
}

export function buildNoah(parts, options = {}) {
  const previous = C;
  applyPalette({}, options.style || {});
  try {
    const material = characterMaterialFor('noah', {
      scope: options.menuPreview ? 'menu' : 'hero',
      menuPreview: !!options.menuPreview,
    });
    return buildDressedHumanoid(parts, {
      ...options,
      material,
      hood: true,
      tank: true,
      trousers: true,
      hair: 'swept',
      beard: 'none',
      glasses: true,
      sleeve: 'long',
      headScale: [0.93, 0.95, 0.93],
      faceKey: 'noah',
    });
  } finally {
    C = previous;
  }
}

/** Characters whose lower half is bare legs or fully covered by a costume. */
const NO_TROUSERS = new Set([
  'viper-vale', 'jungle-jinx', 'crash-nurse', 'castaway', 'vacation-disaster', 'throttle', 'marisol-vega', 'vesper-hex', 'simone-sparks',
]);

/**
 * A full-quality playable flyer. The same anatomical base Noah uses is rebuilt
 * with the character's palette, build, hair, beard and glasses; trousers (when
 * the character wears them) are a separate denim garment and their costume
 * pieces are layered on top by dressCharacter().
 */
export function buildFlyer(parts, character, options = {}) {
  const style = character.style || {};
  const previous = C;
  applyPalette(character.palette || {}, style);
  if (character.id === 'bonehead') {
    try {
      return buildSkeleton(parts);
    } finally {
      C = previous;
    }
  }
  const shape = bodyShape(style);
  const palette = character.palette || {};
  const bareLegs = NO_TROUSERS.has(character.id) || (palette.jeans !== undefined && palette.jeans === palette.skin);
  try {
    const material = characterMaterialFor(`flyer-${character.id}-${paletteAtlasKey(palette, style)}`, {
      scope: options.menuPreview ? 'menu' : 'hero',
      menuPreview: !!options.menuPreview,
    });
    return buildDressedHumanoid(parts, {
      ...options,
      material,
      hood: false,
      tank: false,
      trousers: !bareLegs,
      hair: style.hair || 'swept',
      beard: style.beard || 'none',
      beardColor: style.beardColor,
      hairGrey: style.hairGrey,
      beardGrey: style.beardGrey,
      glasses: style.glasses === true,
      // Flyers' sleeves are real garments from their wardrobe, not the body.
      sleeve: 'none',
      eyeColor: style.eyeColor ?? C.eyeBrown,
      headScale: [shape.headW * 0.93, shape.headH * 0.95, shape.headW * 0.93],
      shape,
      deltoid: true,
      faceKey: character.id,
    });
  } finally {
    C = previous;
  }
}
