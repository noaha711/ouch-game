// Prop visuals: each type is drawn from cheap primitives around the body origin,
// matching the collider boxes set up in level.js.
import * as THREE from 'three';
import { makeBillboardTexture, makeCrateTexture, makeExplosiveCrateTexture, makePropaneTexture } from './textures.js';
import { mergeStatic, mergeColoredTree, mergeColoredDeep } from './merge.js';

const LAMB = new Map();
// One tone per prop, chosen before it is built, so a row of crates varies without
// splitting any single prop across three materials (and three draw calls).
const TONES = [0.95, 1, 1.05];
let tone = 1;
function m(color) {
  let set = LAMB.get(color);
  if (!set) {
    set = TONES.map((k) => {
      const c = new THREE.Color(color);
      const hsl = { h: 0, s: 0, l: 0 };
      c.getHSL(hsl);
      c.setHSL(hsl.h, Math.min(1, hsl.s * (1 + (k - 1) * 0.6)), Math.min(1, hsl.l * k));
      const mat = new THREE.MeshLambertMaterial({ color: c });
      // a whisper of self-light, so faces turned away from the sun keep their
      // material instead of flattening to the same grey
      mat.emissive.copy(c).multiplyScalar(0.05);
      return mat;
    });
    LAMB.set(color, set);
  }
  return set[tone % 3];
}

/** Lighten or darken a hex tone, for foliage and bark variants. */
function shade(hex, k) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.04), Math.max(0.03, Math.min(1, hsl.l * k)));
  return c.getHex();
}
const GLOW = new Map();
function glow(color) {
  if (!GLOW.has(color)) GLOW.set(color, new THREE.MeshBasicMaterial({ color }));
  return GLOW.get(color);
}

const G = {};

function geos() {
  if (G.box) return G;
  G.box = new THREE.BoxGeometry(1, 1, 1);
  G.cyl = new THREE.CylinderGeometry(1, 1, 1, 16);
  G.taper = new THREE.CylinderGeometry(0.85, 1, 1, 16);
  G.sphere = new THREE.SphereGeometry(1, 14, 10);
  // a coarser ball just for foliage: half the triangles, still reads as a blob
  G.leaf = new THREE.SphereGeometry(1, 9, 7);
  G.torus = new THREE.TorusGeometry(1, 0.09, 8, 18);
  // a fatter one for inflatables: a ring that looks like it holds air
  G.ring = new THREE.TorusGeometry(1, 0.34, 10, 20);
  G.cone = new THREE.ConeGeometry(1, 1, 14);
  G.wheel = new THREE.CylinderGeometry(1, 1, 1, 14);
  return G;
}

let crateTex = null;
let crateMat = null;
let hazardTex = null;
let hazardMat = null;
let propaneTex = null;
let propaneMat = null;
function timber() {
  if (!crateMat) {
    crateTex = makeCrateTexture();
    crateMat = new THREE.MeshLambertMaterial({ map: crateTex });
  }
  return crateMat;
}

/** The face of every explosive crate in the city: one look, learned once. */
function hazard() {
  if (!hazardMat) {
    hazardTex = makeExplosiveCrateTexture();
    hazardMat = new THREE.MeshLambertMaterial({ map: hazardTex });
  }
  return hazardMat;
}

/** The propane bottle's enamel, with its red collar and stencil. */
function propane() {
  if (!propaneMat) {
    propaneTex = makePropaneTexture();
    propaneMat = new THREE.MeshLambertMaterial({ map: propaneTex });
  }
  return propaneMat;
}

/** A stable tone per prop, so a row of barrels is not all one colour. */
function toneOf(id) {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) % 997;
  return h;
}

function put(parent, geo, color, mat, { pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0] } = {}) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(mesh);
  return mesh;
}
const box = (p, color, o) => put(p, G.box, color, m(color), o);
const cyl = (p, color, o) => put(p, G.cyl, color, m(color), o);
const sph = (p, color, o) => put(p, G.sphere, color, m(color), o);

function crate(g, prop) {
  const b = prop.boxes[0] || { half: { x: 0.4, y: 0.4, z: 0.4 } };
  const { x, y, z } = b.offset || { x: 0, y: 0, z: 0 };
  const w = b.half.x * 2;
  const h = b.half.y * 2;
  const d = b.half.z * 2;
  // timber boards, not a grey cube: the texture carries the plank grain
  const body = new THREE.Mesh(G.box, prop.explosive ? hazard() : timber());
  body.position.set(x, y, z);
  body.scale.set(w, h, d);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  if (prop.explosive) {
    // steel strapping down every corner and across the lid and floor: it reads
    // as a case built to take a hit, which is exactly what it is
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(g, 0x3a3d42, {
          pos: [x + sx * (w / 2 - 0.018), y, z + sz * (d / 2 - 0.018)],
          scale: [0.052, h * 1.015, 0.052],
        });
      }
    }
    for (const sy of [-1, 1]) {
      box(g, 0x3a3d42, { pos: [x, y + sy * (h / 2 - 0.022), z], scale: [w * 1.008, 0.045, d * 1.008] });
    }
    // a stub of fuse on the lid, so it is unmistakable even from above
    cyl(g, 0x4a4d52, { pos: [x + w * 0.2, y + h / 2 + 0.045, z], scale: [0.032, 0.11, 0.032] });
    cyl(g, 0xe0762a, { pos: [x + w * 0.2, y + h / 2 + 0.115, z], scale: [0.042, 0.055, 0.042] });
    return;
  }

  const dark = 0x5c3d22;
  for (const sy of [-1, 1]) {
    box(g, dark, { pos: [x, y + sy * (h / 2 - 0.03), z], scale: [w * 1.02, 0.06, d * 1.02] });
  }
  for (const sx of [-1, 1]) {
    box(g, dark, { pos: [x + sx * (w / 2 - 0.02), y, z], scale: [0.05, h * 1.02, d * 1.02] });
  }
  {
    // a stencilled shipping mark on the front face
    box(g, 0x6b4826, { pos: [x, y + 0.02, z + d / 2 + 0.007], scale: [w * 0.44, h * 0.2, 0.012] });
  }
}

/** Street-food carts: a painted box, four little wheels, a striped canopy and a
 *  tray of the food it sells. A strapped gas bottle makes the explosive bit read
 *  before the player ever touches it. */
function wreckingBall(g, prop) {
  const r = prop.radius || 0.9;
  // Dark forged steel with two safety-orange bands: it reads instantly against
  // the sky, which is the whole point of hanging it out on the jib.
  sph(g, 0x394049, { scale: [r * 0.995, r * 0.995, r * 0.995] });
  for (const y of [0.2, -0.28]) {
    put(g, G.torus, 0xf0a12b, m(0xf0a12b), {
      pos: [0, y * r, 0],
      scale: [r * 1.005, r * 1.005, r * 1.005],
      rot: [Math.PI / 2, 0, 0],
    });
  }
  sph(g, 0x8e99a4, { pos: [0, r * 0.75, 0], scale: [r * 0.34, r * 0.2, r * 0.34] });
  cyl(g, 0x707a85, { pos: [0, r + 0.08, 0], scale: [0.13, 0.3, 0.13] });
  put(g, G.torus, 0x8e99a4, m(0x8e99a4), {
    pos: [0, r + 0.3, 0], scale: [0.24, 0.24, 0.24], rot: [0, 0, 0],
  });
}

function foodCart(g, prop) {
  const kind = prop.foodKind || 'taco';
  const body = prop.color || 0xd9482f;
  const accent = prop.accent || 0xf2b632;
  const food = kind === 'gelato' ? [0xff9ecb, 0xfff0d2, 0x7de0d2]
    : kind === 'lemonade' ? [0xffe24a, 0xfff6b0, 0x9be36a]
    : [0xf2b632, 0x5fa64b, 0xd14b2e];

  // cart body and a scrubbed wooden counter
  box(g, body, { scale: [1.32, 0.74, 0.96] });
  box(g, 0xf3ead8, { pos: [0, 0.38, 0], scale: [1.38, 0.08, 1.02] });
  box(g, 0x5b3d29, { pos: [0, -0.3, 0.49], scale: [1.14, 0.16, 0.02] });
  box(g, accent, { pos: [0, -0.1, 0.5], scale: [1.0, 0.08, 0.02] });

  // four wheels tucked under the chassis, each on its own hub so it rolls
  const wheels = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const hub = new THREE.Group();
      hub.position.set(sx * 0.48, -0.51, sz * 0.35);
      const tyre = new THREE.Mesh(G.wheel, m(0x25282c));
      tyre.scale.set(0.2, 0.07, 0.2);
      tyre.rotation.x = Math.PI / 2;
      tyre.castShadow = true;
      hub.add(tyre);
      const cap = new THREE.Mesh(G.wheel, m(0xa8a397));
      cap.scale.set(0.07, 0.09, 0.07);
      cap.rotation.x = Math.PI / 2;
      hub.add(cap);
      g.add(hub);
      wheels.push({ node: hub, rate: 0.2 });
    }
  }
  g.userData.wheels = wheels;

  // canopy: four poles and a bright striped roof
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cyl(g, 0x6b6256, { pos: [sx * 0.58, 0.9, sz * 0.4], scale: [0.035, 0.7, 0.035] });
    }
  }
  box(g, 0xf5efe2, { pos: [0, 1.29, 0], scale: [1.55, 0.07, 1.15] });
  for (let i = -2; i <= 2; i += 1) {
    box(g, i % 2 ? 0xf5efe2 : accent, {
      pos: [i * 0.3, 1.35, 0], scale: [0.24, 0.05, 1.17],
    });
  }
  box(g, body, { pos: [0, 1.41, 0.58], scale: [1.38, 0.18, 0.04] });

  // tray of food: the shape changes with the cart, the colours carry the theme
  if (kind === 'gelato') {
    for (let i = 0; i < 3; i += 1) {
      sph(g, food[i], { pos: [-0.24 + i * 0.24, 0.5, 0.2], scale: [0.12, 0.12, 0.12] });
      put(g, G.cone, 0xd9b98a, m(0xd9b98a), {
        pos: [-0.24 + i * 0.24, 0.36, 0.2], scale: [0.08, 0.18, 0.08],
      });
    }
    box(g, 0x6fb7ad, { pos: [0.15, 0.37, -0.16], scale: [0.5, 0.28, 0.45] });
  } else if (kind === 'lemonade') {
    for (let i = 0; i < 4; i += 1) {
      cyl(g, i % 2 ? 0xffe24a : 0xfff6b0, { pos: [-0.42 + i * 0.28, 0.5, 0.18], scale: [0.1, 0.18, 0.1] });
      sph(g, 0x9be36a, { pos: [-0.42 + i * 0.28, 0.6, 0.18], scale: [0.07, 0.04, 0.07] });
    }
    cyl(g, 0xd7c48a, { pos: [0.3, 0.5, -0.18], scale: [0.18, 0.22, 0.18] });
  } else {
    for (let i = 0; i < 3; i += 1) {
      put(g, G.sphere, 0xf2b632, m(0xf2b632), {
        pos: [-0.32 + i * 0.32, 0.5, 0.16], scale: [0.16, 0.08, 0.12],
      });
      sph(g, food[1], { pos: [-0.32 + i * 0.32, 0.55, 0.16], scale: [0.1, 0.04, 0.08] });
      sph(g, food[2], { pos: [-0.32 + i * 0.32, 0.56, 0.16], scale: [0.08, 0.03, 0.06] });
    }
    box(g, 0x8a6a42, { pos: [0.28, 0.43, -0.2], scale: [0.5, 0.1, 0.38] });
  }

  // the reason it goes bang: a gas bottle strapped to the back
  cyl(g, 0xc23a22, { pos: [0.38, 0.02, -0.52], scale: [0.14, 0.34, 0.14] });
  cyl(g, 0x8e2618, { pos: [0.38, 0.36, -0.52], scale: [0.06, 0.12, 0.06] });
  box(g, 0xf0c452, { pos: [0.38, 0.02, -0.66], scale: [0.18, 0.14, 0.02] });
  box(g, 0x2a2a2c, { pos: [0.38, 0.02, -0.673], scale: [0.12, 0.03, 0.01] });
}

/** Four explosives, four silhouettes: a hazard crate, a gas bottle, a fireworks
 *  rack and a gas grill. Same blast, but the street reads at a glance. */
function boomVisual(g, prop) {
  const b = prop.boxes[0] || { half: { x: 0.4, y: 0.4, z: 0.4 } };
  const hx = b.half.x;
  const hy = b.half.y;
  const hz = b.half.z;
  const kind = prop.boomKind || 'crate';

  if (kind === 'mine') {
    // A depth charge: a black iron ball, a red hazard band, a row of stubby
    // spikes and a lamp on top. It floats, so it reads against the water.
    const r = Math.min(hx, hz) * 0.94;
    sph(g, 0x2f3a44, { pos: [0, 0, 0], scale: [r, hy * 0.98, r] });
    put(g, G.torus, 0xd2452c, m(0xd2452c), {
      pos: [0, 0, 0], scale: [r * 1.01, r * 1.01, r * 1.01], rot: [Math.PI / 2, 0, 0],
    });
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const ring = i < 4;
      cyl(g, 0x4a5560, {
        pos: [Math.cos(a) * r * 0.86, ring ? hy * 0.3 : 0, Math.sin(a) * r * 0.86],
        scale: [0.075, hy * 0.42, 0.075],
        rot: [Math.PI / 2, a, 0],
      });
    }
    // the lamp: a red bulb in a little cage, so it stands out from the sling
    sph(g, 0xff5f4a, { pos: [0, hy * 0.92, 0], scale: [r * 0.34, r * 0.3, r * 0.34] });
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2;
      cyl(g, 0x8b9099, { pos: [Math.cos(a) * r * 0.34, hy * 1.02, Math.sin(a) * r * 0.34], scale: [0.035, hy * 0.24, 0.035] });
    }
    return;
  }

  if (kind === 'dynamite') {
    // A bundle of three red sticks: waxed paper cartridges, a black band round
    // the middle, and a fuse curling off the top. Small, bright, unmistakable.
    const r = Math.min(hx, hz) * 0.6;
    const h = hy * 1.9;
    for (const [sx, sz] of [[-0.55, -0.35], [0.55, -0.35], [0, 0.55]]) {
      cyl(g, 0xc8402a, { pos: [sx * r, 0, sz * r], scale: [r, h, r] });
      cyl(g, 0xe8dcc4, { pos: [sx * r, h * 0.42, sz * r], scale: [r * 0.98, h * 0.1, r * 0.98] });
    }
    box(g, 0x2a2622, { pos: [0, 0, 0], scale: [r * 3.0, h * 0.16, r * 2.6] });
    cyl(g, 0x4a443c, { pos: [0, h * 0.62, 0], scale: [0.028, h * 0.34, 0.028], rot: [0, 0, 0.4] });
    sph(g, 0xffb347, { pos: [r * 0.35, h * 0.78, 0], scale: [r * 0.3, r * 0.3, r * 0.3] });
    return;
  }

  if (kind === 'canister') {
    // A propane bottle: cream enamel body, domed shoulder, a red collar band
    // with PROPANE stencilled on it, a steel valve cage and a brass valve.
    // narrower than its collider, the way a bottle really sits inside a case
    const r = Math.min(hx, hz) * 0.82;
    const body = new THREE.Mesh(G.cyl, propane());
    body.position.set(0, -hy * 0.08, 0);
    body.scale.set(r, hy * 1.5, r);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    // the shoulder is the shape that says "gas bottle" more than anything else
    put(g, G.taper, 0xefe9da, m(0xefe9da), {
      pos: [0, hy * 0.68, 0], scale: [r * 1.02, hy * 0.2, r * 1.02],
    });
    sph(g, 0xefe9da, { pos: [0, hy * 0.76, 0], scale: [r * 0.86, r * 0.34, r * 0.86] });
    // welded foot ring
    put(g, G.torus, 0x54585f, m(0x54585f), {
      pos: [0, -hy * 0.91, 0], scale: [r * 1.0, r * 1.0, r * 0.5], rot: [Math.PI / 2, 0, 0],
    });
    // the cage that stops the valve getting knocked off in a fall
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      cyl(g, 0x8b9099, {
        pos: [Math.cos(a) * r * 0.52, hy * 0.8, Math.sin(a) * r * 0.52],
        scale: [0.032, hy * 0.32, 0.032],
      });
    }
    put(g, G.torus, 0x8b9099, m(0x8b9099), {
      pos: [0, hy * 0.92, 0], scale: [r * 0.52, r * 0.52, r * 0.3], rot: [Math.PI / 2, 0, 0],
    });
    // brass valve and its red handwheel
    cyl(g, 0xc9a24a, { pos: [0, hy * 0.86, 0], scale: [r * 0.18, hy * 0.18, r * 0.18] });
    put(g, G.torus, 0xc03a22, m(0xc03a22), {
      pos: [0, hy * 0.95, 0], scale: [r * 0.28, r * 0.28, r * 0.12], rot: [Math.PI / 2, 0, 0],
    });
    return;
  }
  if (kind === 'fireworks') {
    box(g, 0x6a4a2a, { scale: [hx * 2, hy * 0.5, hz * 2], pos: [0, -hy * 0.62, 0] });
    for (let i = 0; i < 6; i += 1) {
      const tx = -hx * 0.6 + (i % 3) * hx * 0.6;
      const tz = -hz * 0.45 + Math.floor(i / 3) * hz * 0.9;
      cyl(g, 0xd2452c, { pos: [tx, 0, tz], scale: [hx * 0.22, hy * 1.6, hz * 0.33] });
      cyl(g, [0xe3b23c, 0x4f8f6a, 0x3f6e9e][i % 3], { pos: [tx, hy * 0.75, tz], scale: [hx * 0.2, 0.05, hz * 0.3] });
    }
    box(g, 0xf0c452, { pos: [0, -hy * 0.1, hz + 0.02], scale: [hx * 1.2, hy * 0.3, 0.02] });
    return;
  }
  if (kind === 'bbq') {
    box(g, 0x2f3439, { scale: [hx * 2, hy * 1.1, hz * 2], pos: [0, -hy * 0.28, 0] });
    box(g, 0x9aa0a8, { pos: [0, hy * 0.52, 0], scale: [hx * 2.05, hy * 0.44, hz * 2.05] });
    box(g, 0x1f2226, { pos: [0, hy * 0.2, 0], scale: [hx * 1.7, hy * 0.1, hz * 1.7] });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        cyl(g, 0x3b4148, { pos: [sx * hx * 0.78, -hy * 0.9, sz * hz * 0.78], scale: [0.04, hy * 0.9, 0.04] });
      }
    }
    box(g, 0xd2452c, { pos: [hx + 0.01, hy * 0.2, 0], scale: [0.02, hy * 0.5, hz * 0.3] });
    return;
  }
  crate(g, prop);
}

const STRIPES = new Map();
/** A striped awning, like the market umbrellas round a resort pool. One texture
 *  per colour, shared by every parasol that asks for it. */
function stripeCanopy(color) {
  let mat2 = STRIPES.get(color);
  if (!mat2) {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 8;
    const c = canvas.getContext('2d');
    const dark = new THREE.Color(color);
    const light = dark.clone().lerp(new THREE.Color(0xffffff), 0.62);
    for (let i = 0; i < 12; i += 1) {
      c.fillStyle = (i % 2 ? dark : light).getStyle();
      c.fillRect(i * 8, 0, 8, 8);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    mat2 = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    STRIPES.set(color, mat2);
  }
  return mat2;
}

/** Plaza cafe furniture: a table with a parasol through it. */
function parasol(g, prop) {
  const color = prop.color || 0xd9534f;
  cyl(g, 0x9aa0a8, { pos: [0, 0, 0], scale: [0.05, 1.5, 0.05] });
  cyl(g, 0x6a4a32, { pos: [0, -0.28, 0], scale: [0.52, 0.07, 0.52] });
  cyl(g, 0x8a6a48, { pos: [0, -0.62, 0], scale: [0.08, 0.28, 0.08] });
  if (prop.stripes) {
    const canopy = new THREE.Mesh(G.cone, stripeCanopy(color));
    canopy.position.set(0, 0.66, 0);
    canopy.scale.set(1.25, 0.42, 1.25);
    canopy.castShadow = true;
    g.add(canopy);
  } else {
    put(g, G.cone, color, m(color), { pos: [0, 0.66, 0], scale: [1.25, 0.42, 1.25] });
  }
  put(g, G.cone, 0xf4f1e8, m(0xf4f1e8), { pos: [0, 0.74, 0], scale: [0.22, 0.14, 0.22] });
  sph(g, 0xd9d2c2, { pos: [0, -0.2, 0], scale: [0.1, 0.07, 0.1] });
}

const BARREL_TONES = [0x3f6f8f, 0x8f3f3a, 0x4f6f4a, 0x8a7a3a, 0x6f7278];

function barrel(g, prop) {
  const r = prop.radius || 0.36;
  const h = (prop.halfHeight || 0.45) * 2;
  const color = BARREL_TONES[toneOf(prop.id) % BARREL_TONES.length];
  cyl(g, color, { scale: [r, h, r] });
  for (const y of [-0.28, 0.28]) {
    put(g, G.torus, 0x5c616a, m(0x5c616a), { pos: [0, y * h * 2, 0], scale: [r * 1.01, r * 1.01, r * 0.5], rot: [Math.PI / 2, 0, 0] });
  }
  cyl(g, 0x565b63, { pos: [0, h / 2 - 0.01, 0], scale: [r * 0.92, 0.03, r * 0.92] });
}

function dumpster(g, prop) {
  const body = prop.boxes[0];
  const lid = prop.boxes[1] || body;
  box(g, prop.color, { scale: [body.half.x * 2, body.half.y * 2, body.half.z * 2], pos: [0, body.offset.y, 0] });
  box(g, 0x5f646c, { scale: [lid.half.x * 2.02, lid.half.y * 2, lid.half.z * 2.02], pos: [0, lid.offset.y, 0] });
  for (const sx of [-0.6, 0.6]) {
    for (const sz of [-0.45, 0.45]) {
      sph(g, 0x232529, { pos: [sx * body.half.x, -body.half.y + 0.02, sz * body.half.z], scale: [0.09, 0.09, 0.06] });
    }
  }
  box(g, 0x4d525a, { pos: [0, 0.1, body.half.z * 1.01], scale: [body.half.x * 1.3, 0.06, 0.03] });
}

function bin(g, prop) {
  const r = prop.radius || 0.3;
  const h = (prop.halfHeight || 0.48) * 2;
  put(g, G.taper, prop.color, m(prop.color), { scale: [r, h, r] });
  cyl(g, 0x4d5259, { pos: [0, h / 2 - 0.02, 0], scale: [r * 1.08, 0.05, r * 1.08] });
  cyl(g, 0x6d737b, { pos: [0, h / 2 + 0.03, 0], scale: [r * 0.82, 0.05, r * 0.82] });
  box(g, 0x6d737b, { pos: [0, h / 2 + 0.09, 0], scale: [r * 0.7, 0.04, 0.05] });
  for (const y of [-0.3, 0.1]) {
    put(g, G.torus, 0x5c616a, m(0x5c616a), { pos: [0, y, 0], scale: [r * 1.02, r * 1.02, r * 0.4], rot: [Math.PI / 2, 0, 0] });
  }
}

function chair(g, prop) {
  const c = prop.color;
  // seat at the body's origin, back rising behind it, four slim legs
  box(g, c, { scale: [0.44, 0.06, 0.44] });
  box(g, c, { pos: [0, 0.26, -0.19], scale: [0.44, 0.46, 0.05] });
  box(g, 0x6d737b, { pos: [0, 0.26, -0.19], scale: [0.34, 0.28, 0.045] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(g, 0x4f545c, { pos: [sx * 0.18, -0.22, sz * 0.18], scale: [0.035, 0.44, 0.035] });
    }
  }
  box(g, 0x4f545c, { pos: [0, -0.2, 0.18], scale: [0.38, 0.03, 0.03] });
  box(g, 0x4f545c, { pos: [0, -0.2, -0.18], scale: [0.38, 0.03, 0.03] });
}

/* Water park toys: a beach ball, a pool ring and a sun lounger. They share the
   furniture build so they sit in the same visual world as the street. */
function beachBall(g, prop) {
  const r = prop.radius || 0.4;
  sph(g, 0xf7f3ea, { scale: [r, r, r] });
  const bands = [prop.color || 0xff6b4a, 0xffd75e, 0x37b6e8];
  bands.forEach((c, i) => {
    put(g, G.torus, c, m(c), {
      pos: [0, 0, 0],
      scale: [r * 1.01, r * 1.01, r * 0.16],
      rot: [Math.PI / 2, 0, (i * Math.PI) / 3],
    });
  });
  sph(g, 0xffffff, { pos: [r * 0.34, r * 0.55, r * 0.3], scale: [r * 0.16, r * 0.16, r * 0.16] });
}

function poolTube(g, prop) {
  const c = prop.color || 0xff6b4a;
  const rx = prop.half ? prop.half.x : 0.6;
  const rz = prop.half ? prop.half.z : 0.6;
  const mid = (rx + rz) * 0.5;
  // a fat, over-stuffed torus: the old one was scaled so thin it read as a
  // washer lying on the water rather than an air-filled ring
  put(g, G.ring, c, m(c), { scale: [rx, rz, mid], rot: [Math.PI / 2, 0, 0] });
  put(g, G.torus, 0xf7f3ea, m(0xf7f3ea), { scale: [rx * 0.97, rz * 0.97, 0.6], rot: [Math.PI / 2, 0, 0] });
  sph(g, 0xe8e2d4, { pos: [rx * 0.72, 0.1, 0], scale: [0.06, 0.06, 0.06] });
}

/** A long air-filled tube: the lilo you lie across in the lazy river. */
function lilo(g, prop) {
  const c = prop.color || 0xffd75e;
  const hx = prop.half ? prop.half.x : 0.95;
  const hz = prop.half ? prop.half.z : 0.22;
  const r = hz * 0.95;
  put(g, G.cyl, c, m(c), { pos: [0, 0, 0], scale: [r, hx * 2 - r, r], rot: [0, 0, Math.PI / 2] });
  for (const sx of [-1, 1]) {
    sph(g, c, { pos: [sx * (hx - r * 0.6), 0, 0], scale: [r, r, r] });
    // a white seam band near each end, so it reads as inflated and not as a log
    put(g, G.torus, 0xf7f3ea, m(0xf7f3ea), {
      pos: [sx * hx * 0.55, 0, 0], scale: [r * 0.99, r * 0.99, 0.35], rot: [0, Math.PI / 2, 0],
    });
  }
  cyl(g, 0xe8e2d4, { pos: [0, r * 0.9, 0], scale: [0.05, 0.08, 0.05] });
}

/** A hard-sided ice cooler: white lid, coloured tub, a latch and a carry handle.
 *  The little box every beach day is built around, and light enough to boot. */
function cooler(g, prop) {
  const hx = prop.half ? prop.half.x : 0.34;
  const hy = prop.half ? prop.half.y : 0.24;
  const hz = prop.half ? prop.half.z : 0.22;
  const c = prop.color || 0xf2f5f7;
  box(g, c, { scale: [hx * 2, hy * 1.75, hz * 2] });
  // the lid sits proud of the tub, so the seam catches the light
  box(g, 0xfbfdfe, { pos: [0, hy * 0.95, 0], scale: [hx * 2.08, hy * 0.3, hz * 2.08] });
  // latch on the front, handle on each end
  box(g, 0x3a3d42, { pos: [0, hy * 0.5, hz * 1.02], scale: [hx * 0.55, hy * 0.24, 0.028] });
  for (const sx of [-1, 1]) {
    box(g, 0x3a3d42, { pos: [sx * hx * 1.03, hy * 0.12, 0], scale: [0.03, hy * 0.55, hz * 0.34] });
  }
  // a sliver of ice showing under the lid, so it reads as full
  box(g, 0xbfefff, { pos: [0, hy * 0.74, hz * 1.008], scale: [hx * 1.5, hy * 0.05, 0.012] });
}

/** A wave-pool marker buoy: a bright float, a white band and a stub mast, so a
 *  line of them is readable from the top of the sling. */
function buoy(g, prop) {
  const r = prop.radius || 0.26;
  sph(g, prop.color || 0xff6b4a, { scale: [r, r * 0.92, r] });
  put(g, G.torus, 0xf7f3ea, m(0xf7f3ea), { scale: [r * 1.02, r * 1.02, 0.34], rot: [Math.PI / 2, 0, 0] });
  cyl(g, 0xf7f3ea, { pos: [0, r * 1.15, 0], scale: [0.035, r * 0.75, 0.035] });
  sph(g, 0xffd75e, { pos: [0, r * 1.52, 0], scale: [0.055, 0.055, 0.055] });
}

/** A beach towel, laid out on the sand: a striped rectangle with a rolled head
 *  and a fringed foot. Light enough that a landing body flicks it into the air. */
function beachTowel(g, prop) {
  const c = prop.color || 0xff6b4a;
  const hx = prop.half ? prop.half.x : 0.62;
  const hz = prop.half ? prop.half.z : 0.4;
  box(g, c, { scale: [hx * 2, 0.03, hz * 2] });
  // two cream bands across the middle, the way a striped beach towel reads
  for (const s of [-1, 1]) {
    box(g, 0xf7f3ea, { pos: [0, 0.019, s * hz * 0.5], scale: [hx * 1.98, 0.012, hz * 0.2] });
  }
  // a rolled head at one end and a fringe at the other
  put(g, G.cyl, 0xe8e2d4, m(0xe8e2d4), {
    pos: [hx * 0.9, 0.07, 0], scale: [0.075, hz * 1.9, 0.075], rot: [Math.PI / 2, 0, 0],
  });
  for (let i = 0; i < 5; i += 1) {
    box(g, 0xf7f3ea, { pos: [-hx + 0.03, 0.01, -hz * 0.8 + i * hz * 0.4], scale: [0.12, 0.008, 0.05] });
  }
}

/** A volleyball: white leather with its panel seams, small enough to disappear
 *  into a bush and light enough to keep going. */
function volleyball(g, prop) {
  const r = prop.radius || 0.11;
  const seam = prop.color || 0x2f6fae;
  sph(g, 0xf7f3ea, { scale: [r, r, r] });
  for (let i = 0; i < 3; i += 1) {
    put(g, G.torus, seam, m(seam), {
      pos: [0, 0, 0], scale: [r * 1.006, r * 1.006, r * 0.07], rot: [Math.PI / 2, 0, (i * Math.PI) / 3],
    });
  }
  sph(g, 0xffffff, { pos: [r * 0.3, r * 0.55, r * 0.28], scale: [r * 0.18, r * 0.18, r * 0.18] });
}

/* ------------------------------------------------ the pool-deck detail kit
   The things a water park leaves lying about between swims: foam toys, rescue
   gear, the ladder out of the water and the signs that ask you not to run.
   Every one is a real body, so a bad landing sends it across the deck. */

function poolNoodle(g, prop) {
  const c = prop.color || 0xff6b4a;
  const hx = prop.half ? prop.half.x : 1.0;
  const r = 0.085;
  // a foam tube lying flat, with a bend at one end: it is never quite straight
  put(g, G.cyl, c, m(c), { scale: [r, hx * 1.8, r], rot: [0, 0, Math.PI / 2] });
  put(g, G.cyl, c, m(c), { pos: [hx * 0.82, 0.05, 0], scale: [r, 0.3, r], rot: [0, 0, Math.PI / 2 - 0.6] });
  // the hollow core, visible at each cut end
  for (const sx of [-1, 1]) {
    put(g, G.cyl, 0x24424d, m(0x24424d), {
      pos: [sx * hx * 0.94, 0, 0], scale: [r * 0.42, 0.02, r * 0.42], rot: [0, 0, Math.PI / 2],
    });
  }
  // pale bands down the foam, so it reads as a noodle and not a length of pipe
  for (let i = 0; i < 5; i += 1) {
    put(g, G.torus, 0xf7f3ea, m(0xf7f3ea), {
      pos: [-hx * 0.6 + i * hx * 0.3, 0, 0], scale: [r * 1.04, r * 1.04, 0.16], rot: [0, Math.PI / 2, 0],
    });
  }
}

function kickboard(g, prop) {
  const c = prop.color || 0xffd75e;
  const hx = prop.half ? prop.half.x : 0.3;
  const hz = prop.half ? prop.half.z : 0.24;
  box(g, c, { scale: [hx * 2, 0.06, hz * 2] });
  // rounded ends, so it is a board and not a brick
  for (const sx of [-1, 1]) {
    put(g, G.cyl, c, m(c), { pos: [sx * (hx - hz), 0, 0], scale: [hz, 0.06, hz] });
  }
  // the grip band and the two hand holds
  box(g, 0xf7f3ea, { pos: [0, 0.034, 0], scale: [hx * 1.2, 0.012, hz * 0.45] });
  for (const sx of [-1, 1]) {
    box(g, 0x2f4f5a, { pos: [sx * 0.09, 0.036, 0], scale: [0.1, 0.01, 0.055] });
  }
}

/** A lifeguard's rescue can: a torpedo float with a white grab line and a rope
 *  loop. Bright orange, because it is meant to be seen across a whole pool. */
function rescueCan(g, prop) {
  const c = prop.color || 0xff7a3d;
  const hx = prop.half ? prop.half.x : 0.4;
  const r = prop.half ? prop.half.y : 0.2;
  put(g, G.cyl, c, m(c), { scale: [r, hx * 1.5, r], rot: [0, 0, Math.PI / 2] });
  for (const sx of [-1, 1]) sph(g, c, { pos: [sx * hx * 0.74, 0, 0], scale: [r, r, r] });
  for (const sz of [-1, 1]) {
    box(g, 0xf7f3ea, { pos: [0, r * 0.94, sz * r * 0.62], scale: [hx * 1.32, 0.02, 0.03] });
  }
  // the rope loop and its grab handle
  put(g, G.torus, 0xf7f3ea, m(0xf7f3ea), { pos: [hx * 0.55, r * 1.16, 0], scale: [0.14, 0.14, 0.5] });
  put(g, G.torus, 0xf7f3ea, m(0xf7f3ea), { pos: [-hx * 0.55, r * 1.16, 0], scale: [0.14, 0.14, 0.5] });
}

/** A rescue board: long, white, with orange rails and a dark deck pad. */
function rescueBoard(g, prop) {
  const c = prop.color || 0xf4f1e8;
  const hx = prop.half ? prop.half.x : 1.15;
  const hz = prop.half ? prop.half.z : 0.32;
  box(g, c, { scale: [hx * 2, 0.1, hz * 2] });
  for (const sx of [-1, 1]) {
    put(g, G.cyl, c, m(c), { pos: [sx * (hx - hz), 0, 0], scale: [hz, 0.1, hz * 0.92] });
  }
  for (const sz of [-1, 1]) {
    box(g, 0xff7a3d, { pos: [0, 0.06, sz * (hz - 0.045)], scale: [hx * 1.82, 0.05, 0.08] });
  }
  box(g, 0x2f4f5a, { pos: [0.04, 0.062, 0], scale: [hx * 1.1, 0.02, hz * 1.3] });
  // the leash, trailing off the tail
  cyl(g, 0xd8d2c4, { pos: [-hx - 0.16, 0.02, 0], scale: [0.02, 0.46, 0.02], rot: [0, 0, Math.PI / 2] });
}

/** The ladder out of a pool: two steel rails, three treads and a step plate at
 *  the top. Solid enough to topple with a clang when something lands on it. */
function deckLadder(g, prop) {
  const steel = 0xdce3e8;
  const hy = prop.half ? prop.half.y : 1.05;
  const hx = prop.half ? prop.half.x : 0.36;
  const gap = hx - 0.06;
  for (const sx of [-1, 1]) {
    cyl(g, steel, { pos: [sx * gap, 0, 0], scale: [0.045, hy * 2, 0.045] });
    // the top bend, curling over the coping toward the water
    cyl(g, steel, { pos: [sx * gap, hy, 0.17], scale: [0.045, 0.4, 0.045], rot: [1.15, 0, 0] });
    cyl(g, 0x3a4048, { pos: [sx * gap, -hy + 0.04, 0], scale: [0.07, 0.08, 0.07] });
  }
  for (let i = 0; i < 3; i += 1) {
    cyl(g, steel, {
      pos: [0, -hy + 0.32 + i * 0.52, 0], scale: [0.032, gap * 2, 0.032], rot: [0, 0, Math.PI / 2],
    });
  }
  box(g, 0xaab3ba, { pos: [0, hy - 0.16, 0.07], scale: [gap * 2, 0.05, 0.3] });
}

const SIGN_FACES = new Map();
const ZONE_FACES = new Map();
/** One painted sign face per wording and colour, shared by every sign that uses
 *  it. Canvas text, same as the station plates, so the wording is legible at a
 *  distance without another texture per sign. */
function signFace(text, bg, fg) {
  const key = `${text}|${bg}|${fg}`;
  if (SIGN_FACES.has(key)) return SIGN_FACES.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  const bgHex = `#${new THREE.Color(bg).getHexString()}`;
  const fgHex = `#${new THREE.Color(fg).getHexString()}`;
  c.fillStyle = bgHex;
  c.fillRect(0, 0, 512, 256);
  c.strokeStyle = fgHex;
  c.lineWidth = 12;
  c.strokeRect(16, 16, 480, 224);
  c.fillStyle = fgHex;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '700 26px sans-serif';
  c.fillText('SPLASH CITY', 256, 46);
  const words = String(text).split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length > 11 && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  c.font = `900 ${lines.length > 1 ? 62 : 76}px sans-serif`;
  lines.slice(0, 2).forEach((l, i) => {
    c.fillText(l, 256, lines.length > 1 ? 122 + i * 68 : 134);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat2 = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
  SIGN_FACES.set(key, mat2);
  return mat2;
}

/** A painted park sign: two posts, a framed board and the same face on both
 *  sides. "NO RUNNING" does not stop anyone, but it is worth points. */
/** Phase 10: the springy pool bell that hangs above the Kraken landing pool.
 *  A gold dome with a bright rim band (so the target reads from the deck and
 *  from the water), a dark clapper under the mouth and a little crown loop the
 *  tether ties to. Local origin = the bell centre, mouth down. */
function poolBell(g, prop) {
  const r = prop.radius || 0.3;
  // the shell: a tapered dome, mouth down
  put(g, G.taper, 0xffd75e, m(0xffd75e), { pos: [0, r * 0.05, 0], scale: [r * 0.98, r * 1.75, r * 0.98] });
  // the wide painted rim: a target band right around the mouth
  put(g, G.ring, 0xff6b4a, m(0xff6b4a), { pos: [0, -r * 0.72, 0], scale: [r * 0.9, r * 0.9, r * 0.55], rot: [Math.PI / 2, 0, 0] });
  put(g, G.ring, 0xfff3b0, m(0xfff3b0), { pos: [0, r * 0.42, 0], scale: [r * 0.62, r * 0.62, r * 0.4], rot: [Math.PI / 2, 0, 0] });
  // the clapper hangs below the mouth in shadow
  sph(g, 0x5b4632, { pos: [0, -r * 0.98, 0], scale: [r * 0.3, r * 0.3, r * 0.3] });
  // the crown loop on top, where the tether meets it
  put(g, G.torus, 0xf7f3ea, m(0xf7f3ea), { pos: [0, r * 0.98, 0], scale: [r * 0.34, r * 0.34, r * 0.55], rot: [0, 0, Math.PI / 2] });
  // a highlight boss so the gold reads even in flat light
  sph(g, 0xfff6c8, { pos: [r * 0.42, r * 0.42, r * 0.32], scale: [r * 0.16, r * 0.16, r * 0.16] });
}

/** Phase 11: the sprung carnival luggage scale at the Big Coaster platform
 *  edge. A bright weighing pan on a visible spring over a big round dial, red
 *  and cream striped posts, an oversized needle and a small bell on top.
 *  `g.userData.p11` keeps the moving parts (pan, coil, dial, needle, bell) so
 *  the station module can drive the compression, dial spin and needle wobble.
 *  Local origin = the middle of its collider; local +z is the dial face. */
function luggageScale(g, prop) {
  const red = 0xd94a3d, cream = 0xf4e6d2, steel = 0x6d737b, gold = 0xe6b23c, dark = 0x20242b;
  box(g, steel, { pos: [0, -0.89, 0], scale: [1.02, 0.12, 0.72] });
  for (const sx of [-0.38, 0.38]) {
    box(g, red, { pos: [sx, -0.34, 0], scale: [0.11, 1.02, 0.11] });
    for (let k = 0; k < 3; k += 1) box(g, cream, { pos: [sx, -0.66 + k * 0.34, 0.006], scale: [0.125, 0.10, 0.125] });
  }
  box(g, steel, { pos: [0, 0.22, 0], scale: [0.92, 0.10, 0.20] });
  box(g, dark, { pos: [0, 0.42, 0], scale: [0.34, 0.30, 0.26] });
  // the visible spring between the crossbar and the pan
  const coil = new THREE.Group();
  coil.position.set(0, 0.40, 0);
  for (let k = 0; k < 4; k += 1) {
    put(coil, G.torus, steel, m(steel), { pos: [0, -0.16 + k * 0.11, 0], scale: [0.17, 0.17, 0.26], rot: [Math.PI / 2, 0, 0] });
  }
  g.add(coil);
  // the bright weighing pan, the part a flyer lands on
  const pan = new THREE.Group();
  pan.position.set(0, 0.72, 0);
  put(pan, G.cyl, gold, m(gold), { pos: [0, 0, 0], scale: [0.46, 0.08, 0.41] });
  put(pan, G.torus, 0xfff3b0, m(0xfff3b0), { pos: [0, 0.03, 0], scale: [0.44, 0.34, 0.30], rot: [Math.PI / 2, 0, 0] });
  box(pan, 0x2a2e36, { pos: [0, 0.052, 0], scale: [0.24, 0.025, 0.20] });
  g.add(pan);
  // big round dial on the face that looks at the sling approach
  const dial = new THREE.Group();
  dial.position.set(0, 0.0, 0.19);
  put(dial, G.cyl, cream, m(cream), { pos: [0, 0, 0], scale: [0.43, 0.08, 0.43], rot: [Math.PI / 2, 0, 0] });
  put(dial, G.torus, red, m(red), { pos: [0, 0, 0.045], scale: [0.41, 0.41, 0.34] });
  for (let k = 0; k < 12; k += 1) {
    const a = (k / 12) * Math.PI * 2;
    box(dial, dark, { pos: [Math.sin(a) * 0.33, Math.cos(a) * 0.33, 0.05], scale: [0.035, 0.085, 0.02], rot: [0, 0, -a] });
  }
  g.add(dial);
  // the oversized needle rides over the dial and wobbles on its own
  const needle = new THREE.Group();
  needle.position.set(0, 0.0, 0.25);
  box(needle, red, { pos: [0, 0.16, 0], scale: [0.085, 0.54, 0.035] });
  put(needle, G.cyl, dark, m(dark), { pos: [0, 0, 0], scale: [0.08, 0.06, 0.08], rot: [Math.PI / 2, 0, 0] });
  sph(needle, gold, { pos: [0, -0.10, 0], scale: [0.07, 0.07, 0.05] });
  g.add(needle);
  // little bell on an arm above the pan
  box(g, steel, { pos: [0.38, 0.62, 0], scale: [0.36, 0.07, 0.07] });
  const bell = new THREE.Group();
  bell.position.set(0.50, 0.58, 0);
  put(bell, G.taper, gold, m(gold), { pos: [0, -0.10, 0], scale: [0.15, 0.22, 0.15] });
  sph(bell, 0xfff3b0, { pos: [0, -0.22, 0], scale: [0.05, 0.05, 0.05] });
  g.add(bell);
  g.userData.p11 = { pan, coil, dial, needle, bell };
}

function parkSign(g, prop) {
  const post = 0x2f6f6a;
  const w = prop.half ? prop.half.x : 1.0;
  const h = prop.half ? prop.half.y : 0.85;
  for (const sx of [-1, 1]) {
    box(g, post, { pos: [sx * (w - 0.14), 0, 0], scale: [0.12, h * 2, 0.12] });
  }
  // the board sits high on the posts, with the painted face proud of the frame
  box(g, 0x1f4f55, { pos: [0, h * 0.3, 0], scale: [w * 1.96, h * 1.16, 0.1] });
  const face = prop.signText
    ? signFace(prop.signText, prop.signBg || 0x1f6f78, prop.signFg || 0xfdf6e6)
    : m(prop.color || 0xffd75e);
  for (const sz of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.84, h * 1.06), face);
    panel.position.set(0, h * 0.3, sz * 0.07);
    panel.rotation.y = sz > 0 ? 0 : Math.PI;
    panel.castShadow = true;
    g.add(panel);
  }
  // a cap rail across the top and little feet under each post
  box(g, post, { pos: [0, h * 0.92, 0], scale: [w * 2.02, 0.09, 0.2] });
  for (const sx of [-1, 1]) {
    box(g, 0x3a4048, { pos: [sx * (w - 0.14), -h + 0.04, 0], scale: [0.2, 0.08, 0.24] });
  }
}

/** The face of a zone sign: one line of heavy dark type on a flat colour, the
 *  same paint the scenery signs used, so the park reads the same. */
function zoneFace(text, bg) {
  const key = `${text}|${bg}`;
  if (ZONE_FACES.has(key)) return ZONE_FACES.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#10222b';
  c.fillRect(0, 0, 512, 128);
  c.fillStyle = `#${new THREE.Color(bg).getHexString()}`;
  c.fillRect(8, 8, 496, 112);
  c.fillStyle = '#10222b';
  c.font = '900 58px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
  ZONE_FACES.set(key, face);
  return face;
}

/** A zone sign: the wide painted board on two white posts that names each part of
 *  the park. Same paint as the scenery signs, but it is a real prop now, so it
 *  stands until something hits it and then comes apart. */
function zoneSign(g, prop) {
  const w = (prop.half ? prop.half.x : 3.2) * 2;
  const h = (prop.half ? prop.half.y : 1.95) * 2;
  const postH = 3.2;
  const postY = -h / 2 + postH / 2;
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, postH, 6), m(0xf7f3ea));
    post.position.set(sx * w * 0.4, postY, 0);
    post.castShadow = true;
    g.add(post);
  }
  const boardH = w * 0.25;
  const boardY = h / 2 - boardH / 2 - 0.12;
  box(g, 0x10222b, { pos: [0, boardY, 0], scale: [w + 0.16, boardH + 0.16, 0.1] });
  const face = zoneFace(prop.signText || '', prop.signBg || 0x37b6e8);
  for (const sz of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, boardH), face);
    panel.position.set(0, boardY, sz * 0.06);
    panel.rotation.y = sz > 0 ? 0 : Math.PI;
    panel.castShadow = true;
    g.add(panel);
  }
}

/** A crate of soda: shallow, plastic and light, with four bottle necks poking
 *  out of the top. Concession stock that is much more fun on the floor. */
function sodaCrate(g, prop) {
  const c = prop.color || 0xd94b3f;
  const hx = prop.half ? prop.half.x : 0.3;
  const hy = prop.half ? prop.half.y : 0.16;
  const hz = prop.half ? prop.half.z : 0.22;
  box(g, c, { scale: [hx * 2, hy * 1.7, hz * 2] });
  box(g, 0x2f4f5a, { pos: [0, hy * 0.86, 0], scale: [hx * 1.7, 0.02, hz * 1.7] });
  const caps = [0x2f6f9e, 0x9be36a, 0xffd75e, 0xf7f3ea];
  for (let i = 0; i < 2; i += 1) {
    for (let j = 0; j < 2; j += 1) {
      sph(g, caps[i * 2 + j], {
        pos: [(i - 0.5) * hx * 0.95, hy * 1.16, (j - 0.5) * hz * 0.95], scale: [0.06, 0.06, 0.06],
      });
    }
  }
  for (const sx of [-1, 1]) {
    box(g, 0x2f4f5a, { pos: [sx * hx, hy * 0.1, 0], scale: [0.03, 0.1, hz * 0.55] });
  }
}

/** A pool skimmer: a long pole, a hoop and a mesh bag. Leaning against a wall it
 *  is scenery; knocked over it is a lever with a net on the end. */
function skimmer(g, prop) {
  const pole = 0xdfe6ea;
  const hy = prop.half ? prop.half.y : 1.05;
  cyl(g, pole, { scale: [0.03, hy * 2, 0.03], rot: [0, 0, 0.1] });
  put(g, G.torus, 0xffd75e, m(0xffd75e), { pos: [0.1, hy * 0.84, 0], scale: [0.24, 0.24, 0.24], rot: [Math.PI / 2, 0, 0] });
  sph(g, 0xbfe8d8, { pos: [0.1, hy * 0.78, -0.17], scale: [0.2, 0.16, 0.14] });
  cyl(g, 0x3a4048, { pos: [-0.02, -hy * 0.88, 0], scale: [0.05, 0.3, 0.05] });
}

/** A deck bucket: tapered, bright, a wire handle and a slosh of water in the
 *  bottom. The cheapest thing on this list and the one that flies furthest. */
function deckBucket(g, prop) {
  const c = prop.color || 0xff6b4a;
  const r = prop.radius || 0.22;
  const hy = prop.halfHeight || 0.22;
  put(g, G.taper, c, m(c), { scale: [r, hy * 2, r] });
  cyl(g, 0xf7f3ea, { pos: [0, hy - 0.02, 0], scale: [r * 1.03, 0.05, r * 1.03] });
  put(g, G.torus, 0x3a4048, m(0x3a4048), { pos: [0, hy + 0.07, 0], scale: [r * 0.95, r * 0.95, 0.16], rot: [Math.PI / 2, 0, 0] });
  cyl(g, 0x5fc3dc, { pos: [0, hy * 0.5, 0], scale: [r * 0.74, 0.02, r * 0.74] });
}

/** A diving board: a concrete foot, a pivot and a board cantilevered out over
 *  the water. Heavy enough to stand its ground, springy enough to launch a
 *  ragdoll that lands on the tip. */
function divingBoard(g, prop) {
  const hx = prop.half ? prop.half.x : 1.5;
  const c = prop.color || 0xf7f3ea;
  // a tall concrete pedestal and a steel pivot, so it reads as a springboard
  // standing at the water's edge rather than a bench that happens to be blue
  box(g, 0xdfe6ea, { pos: [-hx * 0.62, -0.16, 0], scale: [hx * 0.5, 0.78, 0.86] });
  box(g, 0x2f4f5a, { pos: [-hx * 0.31, 0.32, 0], scale: [0.28, 0.36, 0.5] });
  // the board cantilevered out over the water, its tip turned up a touch
  const board = box(g, c, { pos: [hx * 0.16, 0.5, 0], scale: [hx * 1.44, 0.1, 0.48] });
  board.rotation.z = 0.06;
  box(g, 0x2f4f5a, { pos: [hx * 0.16, 0.56, 0], scale: [hx * 1.2, 0.012, 0.32] });
  box(g, 0x37b6e8, { pos: [hx * 0.84, 0.58, 0], scale: [0.56, 0.02, 0.46] });
  // hand rails either side of the approach, and the ladder rungs down the back
  for (const sz of [-1, 1]) {
    cyl(g, 0xd7dee4, { pos: [-hx * 0.8, 0.42, sz * 0.4], scale: [0.035, 1.0, 0.035] });
  }
  for (let i = 0; i < 3; i += 1) {
    box(g, 0xb6bdc4, { pos: [-hx * 0.98, -0.06 - i * 0.3, 0], scale: [0.3, 0.035, 0.26] });
  }
}

function lounger(g, prop) {
  const c = prop.color || 0xf7f3ea;
  // a long reclining slab, with a raised back at one end
  box(g, c, { pos: [0, 0, 0.05], scale: [1.86, 0.12, 0.66] });
  const back = box(g, c, { pos: [0, 0.3, -0.34], scale: [1.86, 0.12, 0.56] });
  back.rotation.x = -0.62;
  for (const sx of [-0.8, 0.8]) {
    box(g, 0x8d939b, { pos: [sx, -0.22, 0.24], scale: [0.06, 0.34, 0.06] });
    box(g, 0x8d939b, { pos: [sx, -0.1, -0.3], scale: [0.06, 0.5, 0.06] });
  }
  box(g, 0x8d939b, { pos: [0, -0.26, 0.24], scale: [1.7, 0.05, 0.05] });
}

/* Inflatables: an air-filled raft, a floating lounger and a pool toy animal.
   Round, over-stuffed and seam-striped, so they read as rubber rather than as
   furniture with the legs taken off. */
function raft(g, prop) {
  const c = prop.color || 0xff6b4a;
  const hx = prop.half ? prop.half.x : 0.95;
  const hz = prop.half ? prop.half.z : 0.7;
  const r = 0.17;
  // the two side chambers and the two end chambers that close the ring
  for (const sz of [-1, 1]) {
    put(g, G.cyl, c, m(c), { pos: [0, 0, sz * (hz - r)], scale: [r, hx * 2, r], rot: [0, 0, Math.PI / 2] });
  }
  for (const sx of [-1, 1]) {
    put(g, G.cyl, c, m(c), { pos: [sx * (hx - r), 0, 0], scale: [r, (hz - r) * 2, r], rot: [Math.PI / 2, 0, 0] });
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) sph(g, c, { pos: [sx * (hx - r), 0, sz * (hz - r)], scale: [r, r, r] });
  }
  // the drop-stitch floor you sit on, a shade lighter than the chambers
  box(g, 0xf7f3ea, { pos: [0, -0.05, 0], scale: [hx * 1.5, 0.06, hz * 1.5] });
  // white seams down each chamber, and the valve on the stern
  for (const sz of [-1, 1]) {
    box(g, 0xf7f3ea, { pos: [0, 0.15, sz * (hz - r)], scale: [hx * 1.2, 0.05, 0.07] });
  }
  for (const sx of [-1, 1]) {
    box(g, 0xf7f3ea, { pos: [sx * (hx - r), 0.15, 0], scale: [0.07, 0.05, hz * 1.2] });
  }
  cyl(g, 0xe8e2d4, { pos: [hx - 0.32, 0.14, 0], scale: [0.06, 0.1, 0.06] });
}

function floatLounge(g, prop) {
  const c = prop.color || 0xffd75e;
  const hx = prop.half ? prop.half.x : 0.95;
  const hz = prop.half ? prop.half.z : 0.34;
  // a long air mattress with a headrest tilted up at one end
  box(g, c, { pos: [0, 0, 0.05], scale: [hx * 1.9, 0.26, hz * 1.7] });
  const back = box(g, c, { pos: [0, 0.22, -hz * 1.1], scale: [hx * 1.9, 0.22, hz * 1.1] });
  back.rotation.x = -0.62;
  for (const sz of [-1, 1]) {
    box(g, 0xf7f3ea, { pos: [0, 0.08, sz * hz * 0.75], scale: [hx * 1.82, 0.05, 0.05] });
  }
  box(g, 0xf7f3ea, { pos: [0, 0.34, -hz * 1.2], scale: [hx * 0.7, 0.14, hz * 0.6] });
  for (const sx of [-1, 1]) {
    sph(g, c, { pos: [sx * hx * 0.92, 0, 0.05], scale: [0.14, 0.14, hz * 0.85] });
  }
}

function floatAnimal(g, prop) {
  const c = prop.color || 0x37b6e8;
  const s = prop.scale || 1;
  sph(g, c, { pos: [0, 0.05 * s, 0], scale: [0.82 * s, 0.32 * s, 0.4 * s] });
  sph(g, 0xf7f3ea, { pos: [0, -0.06 * s, 0.02 * s], scale: [0.6 * s, 0.18 * s, 0.3 * s] });
  // flukes at the back, a dorsal fin, and eyes on the sides of the head
  for (const sz of [-1, 1]) {
    const fluke = put(g, G.cone, c, m(c), { pos: [-0.78 * s, 0.06 * s, sz * 0.16 * s], scale: [0.14 * s, 0.32 * s, 0.08 * s] });
    fluke.rotation.set(0, 0, -1.15);
  }
  const fin = put(g, G.cone, c, m(c), { pos: [-0.05 * s, 0.28 * s, 0], scale: [0.12 * s, 0.26 * s, 0.24 * s] });
  fin.rotation.z = -0.25;
  for (const sz of [-1, 1]) {
    sph(g, 0x101820, { pos: [0.52 * s, 0.12 * s, sz * 0.24 * s], scale: [0.045 * s, 0.045 * s, 0.03 * s] });
  }
  // a smiling snout, because a pool toy with no face is a body bag
  box(g, 0xf7f3ea, { pos: [0.66 * s, 0.02 * s, 0], scale: [0.16 * s, 0.06 * s, 0.16 * s] });
}

/* Loose food: the little things on the counters and tables that can be knocked
   into the air. Every one is a handful of primitives, sized to its collider. */
function foodItem(g, prop) {
  const kind = prop.foodKind || 'hotdog';
  const bun = 0xe0a35c;
  if (kind === 'hotdog') {
    box(g, bun, { scale: [0.26, 0.09, 0.12] });
    put(g, G.cyl, 0xc0503a, m(0xc0503a), { pos: [0, 0.05, 0], scale: [0.048, 0.3, 0.048], rot: [0, 0, Math.PI / 2] });
    box(g, 0xffd75e, { pos: [0, 0.095, 0.025], scale: [0.22, 0.018, 0.018] });
  } else if (kind === 'burger') {
    put(g, G.sphere, bun, m(bun), { pos: [0, 0.045, 0], scale: [0.15, 0.075, 0.15] });
    box(g, 0x5a3b22, { pos: [0, 0.0, 0], scale: [0.24, 0.05, 0.24] });
    box(g, 0x7dbf4a, { pos: [0, 0.03, 0], scale: [0.27, 0.022, 0.27] });
    box(g, 0xffc94a, { pos: [0, 0.012, 0.02], scale: [0.22, 0.014, 0.2] });
    put(g, G.sphere, bun, m(bun), { pos: [0, 0.055, 0], scale: [0.13, 0.055, 0.13] });
  } else if (kind === 'fries') {
    box(g, 0xe8573f, { scale: [0.13, 0.19, 0.1] });
    box(g, 0xf7f3ea, { pos: [0, 0.0, 0.052], scale: [0.09, 0.06, 0.006] });
    for (let i = 0; i < 6; i += 1) {
      box(g, 0xffd75e, {
        pos: [-0.045 + (i % 3) * 0.045, 0.11 + (i % 2) * 0.03, -0.02 + Math.floor(i / 3) * 0.05],
        scale: [0.026, 0.16, 0.026], rot: [0, 0, (i - 2.5) * 0.09],
      });
    }
  } else if (kind === 'pizza') {
    box(g, 0xe8b46a, { scale: [0.26, 0.032, 0.26] });
    box(g, 0xc0392b, { pos: [0, 0.022, 0], scale: [0.22, 0.014, 0.22] });
    put(g, G.cyl, 0xe8d07a, m(0xe8d07a), { pos: [0, 0.032, 0], scale: [0.075, 0.014, 0.075] });
    for (const [dx, dz] of [[-0.06, -0.05], [0.06, 0.04], [0.02, -0.08], [-0.05, 0.07]]) {
      put(g, G.cyl, 0xb03a2e, m(0xb03a2e), { pos: [dx, 0.036, dz], scale: [0.022, 0.012, 0.022] });
    }
  } else if (kind === 'icecream') {
    put(g, G.cone, 0xd8a05a, m(0xd8a05a), { pos: [0, -0.06, 0], scale: [0.07, 0.16, 0.07] });
    put(g, G.sphere, 0xfff1e0, m(0xfff1e0), { pos: [0, 0.045, 0], scale: [0.085, 0.085, 0.085] });
    put(g, G.sphere, 0xff9ac4, m(0xff9ac4), { pos: [0.02, 0.11, 0.01], scale: [0.055, 0.055, 0.055] });
    put(g, G.sphere, 0xc0392b, m(0xc0392b), { pos: [0, 0.15, 0], scale: [0.02, 0.02, 0.02] });
  } else if (kind === 'cup') {
    put(g, G.cyl, prop.color || 0x37b6e8, m(prop.color || 0x37b6e8), { pos: [0, 0, 0], scale: [0.062, 0.2, 0.062] });
    put(g, G.cyl, 0xf7f3ea, m(0xf7f3ea), { pos: [0, 0.1, 0], scale: [0.068, 0.02, 0.068] });
    put(g, G.cyl, 0xf7f3ea, m(0xf7f3ea), { pos: [0, 0.2, 0], scale: [0.014, 0.2, 0.014], rot: [0, 0, 0.22] });
  } else if (kind === 'popcorn') {
    box(g, 0xf7f3ea, { scale: [0.15, 0.22, 0.15] });
    for (let i = 0; i < 3; i += 1) {
      box(g, 0xe8573f, { pos: [0, -0.06 + i * 0.07, 0.077], scale: [0.15, 0.05, 0.004] });
    }
    for (let i = 0; i < 5; i += 1) {
      put(g, G.sphere, 0xffe9a8, m(0xffe9a8), {
        pos: [-0.06 + (i % 3) * 0.06, 0.13 + (i % 2) * 0.03, -0.04 + Math.floor(i / 3) * 0.06],
        scale: [0.045, 0.04, 0.045],
      });
    }
  } else if (kind === 'candy') {
    put(g, G.sphere, 0xff6fa8, m(0xff6fa8), { pos: [0, 0, 0], scale: [0.11, 0.07, 0.09] });
    for (const sx of [-1, 1]) {
      put(g, G.cone, 0xffd75e, m(0xffd75e), { pos: [sx * 0.12, 0, 0], scale: [0.05, 0.07, 0.05], rot: [0, 0, sx * Math.PI / 2] });
    }
  } else {
    // nachos: a tray of chips with a well of cheese
    box(g, 0x3a4048, { scale: [0.28, 0.04, 0.22] });
    for (let i = 0; i < 7; i += 1) {
      box(g, 0xf0b84a, {
        pos: [-0.09 + (i % 4) * 0.06, 0.04, -0.05 + Math.floor(i / 4) * 0.07],
        scale: [0.07, 0.03, 0.06], rot: [0, (i - 3) * 0.3, 0],
      });
    }
    put(g, G.cyl, 0xffc94a, m(0xffc94a), { pos: [0.05, 0.055, 0.03], scale: [0.05, 0.02, 0.05] });
  }
}

function table(g, prop) {
  box(g, prop.color, { pos: [0, 0.26, 0], scale: [0.8, 0.06, 0.8] });
  box(g, 0x9aa0a8, { pos: [0, 0.22, 0], scale: [0.68, 0.03, 0.68] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(g, 0x4f545c, { pos: [sx * 0.32, -0.02, sz * 0.32], scale: [0.04, 0.5, 0.04] });
    }
  }
  box(g, 0x4f545c, { pos: [0, -0.24, 0], scale: [0.62, 0.03, 0.62] });
}

function lamp(g, prop) {
  const c = prop.color || 0x4a5057;
  box(g, 0x3d4249, { pos: [0, -1.66, 0], scale: [0.36, 0.12, 0.36] });
  cyl(g, c, { pos: [0, -0.15, 0], scale: [0.06, 3.3, 0.06] });
  box(g, c, { pos: [0, 1.42, 0.1], scale: [0.06, 0.06, 0.3] });
  box(g, 0x2f343a, { pos: [0, 1.36, 0.26], scale: [0.22, 0.1, 0.34] });
  box(g, 0xffe9b0, { pos: [0, 1.31, 0.26], scale: [0.17, 0.02, 0.28] });
  put(g, G.sphere, 0xffe0a0, glow(0xffe0a0), { pos: [0, 1.31, 0.26], scale: [0.09, 0.03, 0.14] });
}

function streetSign(g, prop) {
  const c = prop.color || 0xd8dde3;
  cyl(g, 0x8d939b, { pos: [0, 0, 0], scale: [0.045, 2.2, 0.045] });
  box(g, c, { pos: [0, 1.0, 0.05], scale: [0.62, 0.34, 0.03] });
  box(g, 0x2f6f9e, { pos: [0, 1.0, 0.07], scale: [0.56, 0.24, 0.02] });
  box(g, 0xe8eef4, { pos: [0, 1.0, 0.085], scale: [0.34, 0.06, 0.01] });
  box(g, c, { pos: [0, 0.55, 0.05], scale: [0.3, 0.3, 0.03], rot: [0, 0, Math.PI / 4] });
  cyl(g, 0x8d939b, { pos: [0, -1.1, 0], scale: [0.12, 0.06, 0.12] });
}

/** Parked cars: one shell, a glasshouse, four wheels and two doors on their own
 *  pivots, so a hit can pop them open. Different kinds are different colliders, so
 *  the same build reads as a hatch, a sedan, a pickup, a compact or a van. */
function vehicle(g, prop) {
  const body = prop.boxes[0];
  const cabin = prop.boxes[1] || body;
  const c = prop.color ?? 0x9b3b3b;
  const kind = prop.kind || 'sedan';
  const glass = 0x2c4354;
  const trim = 0x33383f;

  const bx = body.offset ? body.offset.x : 0;
  const by = body.offset ? body.offset.y : 0;
  const bz = body.offset ? body.offset.z : 0;
  const hx = body.half.x;
  const hy = body.half.y;
  const hz = body.half.z;

  const cx = cabin.offset ? cabin.offset.x : bx;
  const cy = cabin.offset ? cabin.offset.y : by;
  const cz = cabin.offset ? cabin.offset.z : bz;
  const chx = cabin.half.x;
  const chy = cabin.half.y;
  const chz = cabin.half.z;

  // The collider is the footprint on the road; the paint stops short of it. The
  // tub is drawn narrower than the wheel track and only up to the shoulder line,
  // so the glasshouse sits on the body instead of on top of a second storey:
  // that is what turns a box with a lid into a car.
  const lift = 0.13;
  const w = hz * 0.93;                    // painted side panels
  const sill = by - hy + lift;            // underside of the paint
  const shellTop = Math.max(sill + 0.3, Math.min(by + hy, cy - chy * 0.72));
  const glassH = chy * 1.55;
  const roofY = cy + chy + lift * 0.2;

  // tub, rocker panel and bumpers
  box(g, c, { pos: [bx, (sill + shellTop) / 2, bz], scale: [hx * 2, shellTop - sill, w * 2] });
  box(g, trim, { pos: [bx, sill + 0.05, bz], scale: [hx * 2 - 0.04, 0.1, w * 2 + 0.02] });
  for (const sx of [-1, 1]) {
    box(g, trim, { pos: [bx + sx * (hx - 0.04), sill + 0.17, bz], scale: [0.16, 0.24, w * 2 + 0.03] });
    box(g, 0xe8eef4, { pos: [bx + sx * (hx + 0.03), sill + 0.27, bz], scale: [0.02, 0.13, 0.42] });
  }

  // bonnet and boot decks: three-box cars get a front and a tail, not one slab
  const deck = (x0, x1, y) => {
    if (x1 - x0 < 0.22) return;
    box(g, c, {
      pos: [(x0 + x1) / 2, (shellTop + y) / 2, bz],
      scale: [x1 - x0, Math.max(0.02, y - shellTop), w * 2],
    });
  };
  const frontX = cx + chx;
  const rearX = cx - chx;
  if (kind === 'sedan' || kind === 'compact') {
    deck(frontX, bx + hx, shellTop + 0.03);
    deck(bx - hx, rearX, shellTop + 0.08);
  } else if (kind === 'hatch') {
    deck(frontX, bx + hx, shellTop + 0.03);
  }

  // glasshouse: a glass band under a painted roof, with corner pillars, a
  // centre pillar on each side and a pale sky strip across the screens, so the
  // cabin reads as separate windows instead of one dark box
  box(g, glass, { pos: [cx, cy + lift * 0.2, cz], scale: [chx * 2 * 0.92, glassH, chz * 2 * 0.86] });
  box(g, 0x4d6d82, { pos: [cx, cy + lift * 0.2 + glassH * 0.28, cz], scale: [chx * 2 * 0.9, glassH * 0.18, chz * 2 * 0.865] });
  box(g, c, { pos: [cx, roofY, cz], scale: [chx * 2 * 0.99, 0.15, chz * 2 * 1.0] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(g, c, { pos: [cx + sx * chx * 0.9, cy + lift * 0.2, cz + sz * chz * 0.88], scale: [0.1, glassH, 0.09] });
    }
  }
  for (const sz of [-1, 1]) {
    // B-pillar in the middle of each side, plus the window sill strip
    box(g, c, { pos: [cx - chx * 0.08, cy + lift * 0.2, cz + sz * chz * 0.88], scale: [0.11, glassH, 0.08] });
    box(g, trim, { pos: [cx, cy + lift * 0.2 - glassH * 0.5, cz + sz * chz * 0.89], scale: [chx * 2 * 0.94, 0.06, 0.055] });
  }
  // roof drip rails front and rear frame the windscreen and rear glass
  for (const sx of [-1, 1]) {
    box(g, c, { pos: [cx + sx * chx * 0.9, cy + lift * 0.2, cz], scale: [0.1, glassH, chz * 2 * 0.9] });
  }

  // lamps front and back, mirrors, and the pickup's bed walls
  for (const sz of [-1, 1]) {
    box(g, 0xfff0c8, { pos: [bx + hx + 0.01, sill + 0.28, bz + sz * w * 0.6], scale: [0.05, 0.14, 0.3] });
    box(g, 0xc2352c, { pos: [bx - hx - 0.01, sill + 0.28, bz + sz * w * 0.6], scale: [0.05, 0.12, 0.26] });
    box(g, c, { pos: [cx + chx * 0.82, cy - chy * 0.35, cz + sz * (chz + 0.09)], scale: [0.12, 0.08, 0.12] });
  }
  if (kind === 'pickup') {
    for (const extra of prop.boxes.slice(2)) {
      box(g, c, {
        pos: [extra.offset.x, extra.offset.y, extra.offset.z],
        scale: [extra.half.x * 2, extra.half.y * 2, extra.half.z * 2],
      });
    }
  }

  // The glass company's van: its name on the cargo flanks and the back doors, and
  // the rack the sheets on the roof stand in. The sheets themselves are their own
  // breakable props, so the rack here is only the steel around them.
  if (prop.livery === 'glass') {
    for (const sz of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), liveryMaterial());
      sign.position.set(bx - hx * 0.63, (sill + shellTop) / 2 - 0.02, bz + sz * (w + 0.02));
      sign.rotation.y = sz > 0 ? 0 : Math.PI;
      g.add(sign);
    }
    const rear = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.6), liveryMaterial());
    rear.position.set(bx - hx - 0.02, (sill + shellTop) / 2 - 0.02, bz);
    rear.rotation.y = -Math.PI / 2;
    g.add(rear);
    // a blue band along the skirt, so the van reads as the company's from afar
    for (const sz of [-1, 1]) {
      box(g, 0x2f7cc0, { pos: [bx, sill + 0.14, bz + sz * (w + 0.005)], scale: [hx * 2 - 0.06, 0.17, 0.012] });
    }
    // the rack over the cab, and the uprights the sheets lean against
    for (const sz of [-1, 1]) {
      box(g, 0x8f97a1, { pos: [cx, 1.2, cz + sz * 0.46], scale: [chx * 2, 0.07, 0.07] });
      for (const sx of [-1, 1]) {
        box(g, 0x8f97a1, { pos: [cx + sx * chx * 0.82, 1.42, cz + sz * 0.46], scale: [0.07, 0.5, 0.07] });
      }
    }
  }

  // wheels: one group each, so they stay round and can be spun later. They sit
  // proud of the painted sides, otherwise they vanish inside the bodywork.
  // Dark arch liners ring each wheel on the painted flank, and the tyre bottoms
  // sit on the road instead of floating above it.
  const wr = Math.min(0.36, Math.max(0.26, hy * 0.92));
  const hubY = by - hy + wr;
  const wheels = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wx = bx + sx * hx * 0.6;
      const wz = bz + sz * (w + 0.04);
      const hub = new THREE.Group();
      hub.position.set(wx, hubY, wz);
      const tyre = new THREE.Mesh(G.wheel, m(0x1b1d21));
      tyre.scale.set(wr, 0.2, wr);
      tyre.rotation.x = Math.PI / 2;
      tyre.castShadow = true;
      hub.add(tyre);
      const rim = new THREE.Mesh(G.wheel, m(0x9aa0a8));
      rim.scale.set(wr * 0.52, 0.24, wr * 0.52);
      rim.rotation.x = Math.PI / 2;
      hub.add(rim);
      g.add(hub);
      wheels.push({ node: hub, rate: 0 });
      const arch = new THREE.Mesh(G.torus, m(0x181b1f));
      arch.scale.set(wr * 1.24, wr * 1.24, 0.9);
      arch.position.set(wx, hubY + 0.01, bz + sz * (w + 0.055));
      g.add(arch);
    }
  }
  g.userData.wheels = wheels;

  // doors stay out of the static merge: each hangs off a pivot so it can swing open
  const doors = [];
  const dw = Math.min(1.05, hx * 0.55);
  const dh = shellTop - sill - 0.04;
  for (const sz of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(bx + hx * 0.28, (sill + shellTop) / 2, bz + sz * (w + 0.01));
    const panel = new THREE.Mesh(G.box, m(c));
    panel.scale.set(dw, dh, 0.05);
    panel.position.set(-dw / 2, 0, 0);
    panel.castShadow = true;
    hinge.add(panel);
    const win = new THREE.Mesh(G.box, m(glass));
    win.scale.set(dw * 0.78, dh * 0.32, 0.02);
    win.position.set(-dw / 2, dh * 0.3, 0.04);
    hinge.add(win);
    g.add(hinge);
    doors.push({ node: hinge, side: sz, angle: 0, vel: 0, target: 0 });
  }
  g.userData.doors = doors;
}

function canopy(g, prop) {
  // A cafe awning: striped canvas roof, a hanging scalloped valance, and the
  // frame posts that hold it off the pavement. The first four boxes are the
  // posts (fixed stalls) and the last is the roof slab.
  const stripe = [0xd9534f, 0xf4f1e8];
  const top = prop.boxes[prop.boxes.length - 1];
  const posts = prop.boxes.slice(0, -1);
  const pale = 0xa9633f;
  for (const b of posts) {
    box(g, pale, { pos: [b.offset.x, b.offset.y, b.offset.z], scale: [b.half.x * 2, b.half.y * 2, b.half.z * 2] });
    box(g, 0x353b42, { pos: [b.offset.x, b.offset.y - b.half.y + 0.06, b.offset.z], scale: [b.half.x * 2 + 0.14, 0.12, b.half.z * 2 + 0.14] });
  }
  box(g, 0x5c4030, { pos: [top.offset.x, top.offset.y, top.offset.z], scale: [top.half.x * 2, top.half.y * 2, top.half.z * 2] });
  const tiles = Math.max(5, Math.round((top.half.x * 2) / 0.46));
  const tw = (top.half.x * 2 - 0.08) / tiles;
  for (let i = 0; i < tiles; i += 1) {
    const sx = top.offset.x - top.half.x + 0.1 + i * tw;
    box(g, stripe[i % 2], { pos: [sx + tw / 2, top.offset.y + top.half.y + 0.025, top.offset.z], scale: [tw, 0.035, top.half.z * 2 - 0.1] });
    // scalloped valance hanging from the front and back edges
    for (const sz of [-1, 1]) {
      const zz = top.offset.z + sz * (top.half.z + 0.02);
      box(g, stripe[i % 2], { pos: [sx + tw / 2, top.offset.y + top.half.y - 0.14, zz], scale: [tw, 0.28, 0.035] });
      box(g, stripe[i % 2], { pos: [sx + tw / 2, top.offset.y + top.half.y - 0.33, zz], scale: [tw * 0.72, 0.12, 0.03] });
    }
  }
  // side valances in the same stripes
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const zz = top.offset.z - top.half.z + 0.25 + i * ((top.half.z * 2 - 0.5) / 3);
      box(g, stripe[i % 2], { pos: [top.offset.x + sx * (top.half.x + 0.02), top.offset.y + top.half.y - 0.14, zz], scale: [0.035, 0.28, (top.half.z * 2 - 0.5) / 3 - 0.03] });
    }
  }
}

function hangingSign(g, prop) {
  const half = prop.half;
  box(g, prop.color, { scale: [half.x * 2, half.y * 2, half.z * 2] });
  box(g, 0x2f6f9e, { pos: [0.02, 0, 0], scale: [0.02, half.y * 1.6, half.z * 1.7] });
  box(g, 0xe8eef4, { pos: [0.035, 0.02, 0], scale: [0.01, half.y * 0.5, half.z * 1.2] });
  for (const sz of [-1, 1]) {
    cyl(g, 0x3d4249, { pos: [0, half.y + 0.14, sz * half.z * 0.6], scale: [0.015, 0.28, 0.015] });
  }
}

const BARK_TONES = [0x6b4b33, 0x5d452e, 0x745639, 0x614834];

/** Four silhouettes, one per prop id: a round street tree, a tall poplar, a wide
 *  elm and a spring blossom. Same triangle budget per tree, so there are more
 *  shapes on the block for the same cost. */
function tree(g, prop) {
  const seed = toneOf(prop.id);
  const species = seed % 4;
  const bark = BARK_TONES[seed % BARK_TONES.length];
  const barkDark = shade(bark, 0.78);
  const leaf = prop.color;
  const leafLight = shade(leaf, 1.22);
  const leafDark = shade(leaf, 0.76);
  const blob = (color, x, y, z, sx, sy = sx, sz = sx, yy = 0) =>
    put(g, G.leaf, color, m(color), { pos: [x, y, z], scale: [sx, sy, sz], rot: [0, yy, 0] });

  // trunk, root flare and a couple of limbs for every species
  const trunkH = species === 1 ? 2.8 : 2.2;
  cyl(g, bark, { pos: [0, trunkH / 2, 0], scale: [0.21, trunkH, 0.21] });
  put(g, G.taper, barkDark, m(barkDark), { pos: [0, 0.2, 0], scale: [0.34, 0.4, 0.34] });
  cyl(g, bark, { pos: [0.26, trunkH - 0.1, 0.1], scale: [0.09, 0.85, 0.09], rot: [0.28, 0, -0.6] });
  cyl(g, bark, { pos: [-0.22, trunkH, -0.14], scale: [0.08, 0.75, 0.08], rot: [-0.32, 0, 0.52] });

  if (species === 1) {
    // poplar: a narrow column of foliage, tallest thing on the pavement
    blob(leafDark, 0, 2.75, 0, 0.72, 0.82, 0.72);
    blob(leaf, 0.16, 3.35, 0.1, 0.68, 0.8, 0.66);
    blob(leafLight, -0.12, 3.95, -0.08, 0.6, 0.72, 0.58);
    blob(leaf, 0.05, 4.5, 0.02, 0.42, 0.55, 0.42);
  } else if (species === 2) {
    // elm: wide and flat, so the street canopy reads as varied from the sling
    blob(leafDark, 0, 2.8, 0, 1.05, 0.62, 1.02);
    blob(leaf, 0.85, 2.9, 0.3, 0.72, 0.5, 0.7);
    blob(leaf, -0.82, 2.84, -0.24, 0.7, 0.48, 0.68);
    blob(leafLight, 0.2, 3.3, -0.5, 0.78, 0.52, 0.74);
    blob(leaf, -0.4, 3.26, 0.48, 0.68, 0.46, 0.66);
    blob(leafLight, 0.5, 3.5, 0.4, 0.52, 0.4, 0.5);
    // a low shrub at the base, where the pavement meets the trunk
    blob(leafDark, 0.55, 0.34, 0.3, 0.36, 0.28, 0.34);
  } else if (species === 3) {
    // blossom tree: a small green crown with warm flower clusters on top
    const petal = [0xe8b3bd, 0xf0cdc8, 0xdfa4b4][seed % 3];
    blob(leaf, 0, 2.72, 0, 0.86, 0.8, 0.84);
    blob(leafDark, -0.5, 2.62, -0.3, 0.6, 0.55, 0.58);
    blob(petal, 0.38, 3.16, 0.24, 0.56, 0.46, 0.54);
    blob(petal, -0.36, 3.22, 0.02, 0.5, 0.42, 0.48);
    blob(shade(petal, 1.08), 0.02, 3.52, -0.16, 0.44, 0.36, 0.42);
    blob(leafLight, 0.5, 2.6, -0.4, 0.46, 0.42, 0.44);
  } else {
    // round broadleaf: the classic street tree, now with a lit top and shaded skirt
    blob(leaf, 0, 2.95, 0, 1.0, 0.92, 0.98);
    blob(leafDark, -0.6, 2.66, -0.34, 0.68, 0.6, 0.66);
    blob(leaf, 0.62, 2.62, 0.34, 0.7, 0.64, 0.68);
    blob(leafLight, 0.1, 3.34, -0.2, 0.76, 0.66, 0.72);
    blob(leafDark, 0.28, 2.58, 0.5, 0.52, 0.48, 0.5);
    blob(leafLight, -0.3, 3.2, 0.46, 0.48, 0.42, 0.46);
  }
}

const adTextures = [];
function adTexture(i) {
  if (!adTextures[i]) adTextures[i] = makeBillboardTexture(i);
  return adTextures[i];
}

/** the ad canvas, so the boards can be shattered into pieces of the picture */
export function billboardTexture(i) {
  return adTexture(i || 0);
}

function billboard(g, prop) {
  const w = 4.9;
  const h = 2.2;
  // posts
  for (const sx of [-1, 1]) {
    box(g, 0x5a5f66, { pos: [sx * 1.85, 1.35, 0], scale: [0.2, 2.7, 0.2] });
    box(g, 0x494e55, { pos: [sx * 1.85, 0.06, 0], scale: [0.42, 0.12, 0.42] });
  }
  // frame + panel
  box(g, 0x33383f, { pos: [0, 2.75, -0.02], scale: [w, h, 0.16] });
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.16, h - 0.16),
    new THREE.MeshLambertMaterial({ map: adTexture(prop.ad || 0) })
  );
  face.position.set(0, 2.75, 0.075);
  g.add(face);
  // lamps on top
  for (const sx of [-1.2, 1.2]) {
    box(g, 0x2b3037, { pos: [sx, 3.95, 0.12], scale: [0.5, 0.1, 0.22] });
  }
  // ladder rungs down the back
  for (let i = 0; i < 4; i += 1) {
    box(g, 0x6d737b, { pos: [-1.85, 0.6 + i * 0.6, -0.16], scale: [0.42, 0.05, 0.06] });
  }
}

let liveryMat = null;
/** The glass company's livery: a pane of glass, the name and the promise. One
 *  texture, shared by both flanks and the back doors of the van. */
function liveryMaterial() {
  if (liveryMat) return liveryMat;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  c.fillStyle = '#f4f9ff';
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#2f7cc0';
  c.fillRect(0, 214, 512, 42);
  // a sheet of glass, blue with a white glint
  c.fillStyle = 'rgba(126, 198, 234, 0.65)';
  c.fillRect(30, 42, 118, 148);
  c.fillStyle = 'rgba(255, 255, 255, 0.8)';
  c.beginPath();
  c.moveTo(46, 186);
  c.lineTo(96, 46);
  c.lineTo(126, 46);
  c.lineTo(76, 186);
  c.closePath();
  c.fill();
  c.strokeStyle = '#1f5d96';
  c.lineWidth = 8;
  c.strokeRect(30, 42, 118, 148);
  c.fillStyle = '#123a5e';
  c.font = 'bold 74px Helvetica, Arial, sans-serif';
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText('GLASS CO.', 168, 104);
  c.fillStyle = '#2f7cc0';
  c.font = 'bold 27px Helvetica, Arial, sans-serif';
  c.fillText('WE FIT IT - YOU BREAK IT', 170, 158);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  liveryMat = new THREE.MeshLambertMaterial({ map: tex });
  return liveryMat;
}

/** A sheet of glass off a glazier's rack: a clear pane with a steel edge, so it
 *  reads as stock being carried rather than a window in a wall. */
function carriedSheet(g, prop) {
  const b = prop.boxes[0];
  const w = b.half.x * 2;
  const h = b.half.y * 2;

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.06, h - 0.06),
    new THREE.MeshLambertMaterial({
      color: 0xc4e8f7,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  glass.renderOrder = 2;
  g.add(glass);

  const glare = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.2, h * 1.1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })
  );
  glare.position.set(-w * 0.2, 0, 0.01);
  glare.rotation.z = 0.24;
  glare.renderOrder = 3;
  g.add(glare);

  // the steel edge and a blue corner label, like a supplier's sticker
  box(g, 0x9aa3ad, { pos: [0, h / 2 - 0.02, 0], scale: [w, 0.05, 0.05] });
  box(g, 0x9aa3ad, { pos: [0, -h / 2 + 0.02, 0], scale: [w, 0.05, 0.05] });
  for (const sx of [-1, 1]) box(g, 0x9aa3ad, { pos: [sx * (w / 2 - 0.02), 0, 0], scale: [0.05, h, 0.05] });
  box(g, 0x2f7cc0, { pos: [-w * 0.26, h * 0.16, 0.035], scale: [w * 0.3, 0.11, 0.01] });
}

/** Shopfront glazing: genuinely see-through, so the shelves and the counter are
 *  visible from the street and the entrance hole reads as an entrance. */
function windowPane(g, prop) {
  const b = prop.boxes[0];
  const w = b.half.x * 2;
  const h = b.half.y * 2;

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.18, h - 0.18),
    new THREE.MeshLambertMaterial({
      color: 0xd2ecf7,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  glass.position.set(0, 0, -0.02);
  glass.renderOrder = 2;
  g.add(glass);

  // a long glare streak, so the pane still reads as glass from a distance
  const glare = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.26, h * 1.2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide })
  );
  glare.position.set(-w * 0.24, 0, -0.012);
  glare.rotation.z = 0.2;
  g.add(glare);

  // white frames, a transom band, mullions and a sill
  const frame = 0xeef2f5;
  box(g, frame, { pos: [0, h / 2 - 0.06, 0], scale: [w, 0.12, 0.18] });
  box(g, frame, { pos: [0, h * 0.22, 0], scale: [w, 0.08, 0.16] });
  for (const sx of [-1, 1]) box(g, frame, { pos: [sx * (w / 2 - 0.06), 0, 0], scale: [0.12, h, 0.18] });
  for (const sx of [-1, 0, 1]) box(g, frame, { pos: [sx * (w / 3.2), 0, -0.02], scale: [0.07, h, 0.14] });
  box(g, 0xdfe4e8, { pos: [0, -h / 2 - 0.05, -0.04], scale: [w + 0.24, 0.12, 0.34] });
}

/* ------------------------------------------------------- street furniture */

function bench(g, prop) {
  const c = prop.color;
  for (let i = 0; i < 3; i += 1) {
    box(g, c, { pos: [0, 0.18, -0.18 + i * 0.18], scale: [1.9, 0.06, 0.15] });
  }
  for (let i = 0; i < 2; i += 1) {
    box(g, c, { pos: [0, 0.4 + i * 0.16, -0.3], scale: [1.9, 0.12, 0.05] });
  }
  for (const sx of [-0.78, 0.78]) {
    box(g, 0x3d4249, { pos: [sx, 0.06, 0.14], scale: [0.08, 0.36, 0.08] });
    box(g, 0x3d4249, { pos: [sx, 0.06, -0.2], scale: [0.08, 0.36, 0.08] });
    box(g, 0x3d4249, { pos: [sx, 0.34, -0.28], scale: [0.06, 0.62, 0.06] });
  }
}

function planter(g, prop) {
  box(g, prop.color, { scale: [1.0, 0.8, 1.0] });
  box(g, 0x6f5f4c, { pos: [0, 0.36, 0], scale: [1.04, 0.1, 1.04] });
  box(g, 0x3f3226, { pos: [0, 0.4, 0], scale: [0.86, 0.05, 0.86] });
  sph(g, 0x4f7a3d, { pos: [0, 0.62, 0], scale: [0.42, 0.3, 0.42] });
  sph(g, 0x5f8c47, { pos: [0.2, 0.55, 0.16], scale: [0.26, 0.2, 0.26] });
}

function hydrant(g, prop) {
  const c = prop.color;
  cyl(g, c, { pos: [0, -0.02, 0], scale: [0.15, 0.52, 0.15] });
  cyl(g, c, { pos: [0, 0.28, 0], scale: [0.11, 0.12, 0.11] });
  sph(g, c, { pos: [0, 0.36, 0], scale: [0.11, 0.09, 0.11] });
  for (const sz of [-1, 1]) {
    put(g, G.cyl, 0x8d939b, m(0x8d939b), { pos: [0, 0.08, sz * 0.16], scale: [0.06, 0.16, 0.06], rot: [Math.PI / 2, 0, 0] });
  }
  box(g, 0x8d939b, { pos: [0, 0.02, 0], scale: [0.42, 0.05, 0.05] });
  box(g, 0x3d4249, { pos: [0, -0.38, 0], scale: [0.34, 0.07, 0.34] });
}

function mailbox(g, prop) {
  const c = prop.color;
  box(g, 0x4a5057, { pos: [0, -0.34, 0], scale: [0.09, 0.82, 0.09] });
  box(g, c, { pos: [0, 0.34, 0], scale: [0.62, 0.6, 0.5] });
  box(g, 0x1e2530, { pos: [0, 0.5, 0.26], scale: [0.42, 0.07, 0.03] });
  box(g, 0xe8eef4, { pos: [0, 0.28, 0.255], scale: [0.22, 0.12, 0.02] });
  box(g, 0x3d4249, { pos: [0, 0.03, 0], scale: [0.66, 0.04, 0.54] });
}

function newsbox(g, prop) {
  box(g, prop.color, { scale: [0.6, 0.8, 0.5] });
  box(g, 0x2a2f36, { pos: [0, 0.14, 0.255], scale: [0.46, 0.32, 0.03] });
  box(g, 0xe8eef4, { pos: [0, 0.3, 0.27], scale: [0.3, 0.05, 0.02] });
  box(g, 0x3d4249, { pos: [0, -0.36, 0], scale: [0.5, 0.08, 0.42] });
}

function cone(g, prop) {
  box(g, 0x2a2d32, { pos: [0, -0.28, 0], scale: [0.38, 0.06, 0.38] });
  put(g, G.cone, prop.color, m(prop.color), { pos: [0, 0.02, 0], scale: [0.2, 0.6, 0.2] });
  put(g, G.cyl, 0xe8eef4, m(0xe8eef4), { pos: [0, 0.04, 0], scale: [0.12, 0.1, 0.12] });
}

/** A lifeguard tower: four braced legs, a platform, a high seat and a roof. */
function lifeguardTower(g, prop) {
  const h = prop.half ? prop.half.y : 1.6;
  for (const sx of [-0.8, 0.8]) {
    for (const sz of [-0.8, 0.8]) {
      box(g, 0xf7f3ea, { pos: [sx, -h * 0.36, sz], scale: [0.13, h * 1.28, 0.13] });
    }
    box(g, 0xe0453e, { pos: [sx * 0.6, -h * 0.5, 0], scale: [0.42, 0.09, 0.09] });
  }
  box(g, 0xf7f3ea, { pos: [0, 0.5, 0], scale: [2.0, 0.14, 2.0] });
  box(g, 0xe0453e, { pos: [0, 0.72, -0.88], scale: [1.4, 0.86, 0.12] });
  for (const sx of [-0.66, 0.66]) {
    box(g, 0xf7f3ea, { pos: [sx, 0.82, -0.84], scale: [0.09, 1.2, 0.09] });
  }
  box(g, 0xe0453e, { pos: [0, h * 0.86, -0.1], scale: [2.3, 0.16, 2.2] });
  box(g, 0xf7f3ea, { pos: [0, h * 0.86 - 0.12, -0.1], scale: [2.34, 0.08, 2.24] });
}

/** A volleyball net: two posts, a white top band and the mesh between them. */
function volleyNet(g, prop) {
  const w = prop.half ? prop.half.x : 2.0;
  const h = prop.half ? prop.half.y : 1.05;
  for (const sx of [-w + 0.08, w - 0.08]) {
    box(g, 0x3d4249, { pos: [sx, 0, 0], scale: [0.11, h * 2, 0.11] });
    box(g, 0xffd75e, { pos: [sx, h * 0.94, 0], scale: [0.17, 0.12, 0.17] });
  }
  box(g, 0xf4f1e6, { pos: [0, h * 0.78, 0], scale: [w * 2 - 0.2, 0.13, 0.06] });
  for (let i = 0; i < 5; i += 1) {
    box(g, 0xe8e4d8, { pos: [0, 0.08 + i * 0.3, 0], scale: [w * 2 - 0.24, 0.045, 0.035] });
  }
  for (let i = -3; i <= 3; i += 1) {
    box(g, 0xe8e4d8, { pos: [i * (w * 0.28), 0.3, 0], scale: [0.035, h * 1.3, 0.035] });
  }
}

/** A pool cabana: four posts, a striped fabric roof and a curtain at the back. */
function cabana(g, prop) {
  const c = prop.color || 0xff6b4a;
  const h = prop.half ? prop.half.y : 1.05;
  for (const sx of [-0.92, 0.92]) {
    for (const sz of [-0.92, 0.92]) {
      box(g, 0xf7f3ea, { pos: [sx, 0, sz], scale: [0.1, h * 2, 0.1] });
    }
  }
  for (let i = 0; i < 4; i += 1) {
    box(g, i % 2 ? 0xf7f3ea : c, { pos: [0, h - 0.1, -0.9 + i * 0.6], scale: [2.25, 0.16, 0.6] });
  }
  box(g, c, { pos: [0, h - 0.34, 0], scale: [2.1, 0.28, 2.1] });
  box(g, 0xf7f3ea, { pos: [0, 0, -0.94], scale: [1.9, h * 1.7, 0.06] });
}

function barrier(g, prop) {
  for (let i = 0; i < 5; i += 1) {
    box(g, i % 2 ? 0xc2352c : prop.color, { pos: [-0.8 + i * 0.4, 0.18, 0], scale: [0.4, 0.3, 0.12] });
  }
  box(g, 0x8d939b, { pos: [0, -0.3, 0.3], scale: [0.08, 0.32, 0.08] });
  box(g, 0x8d939b, { pos: [0, -0.3, -0.3], scale: [0.08, 0.32, 0.08] });
  box(g, 0x8d939b, { pos: [0, -0.44, 0], scale: [1.5, 0.07, 0.09] });
}

function pallet(g, prop) {
  const wood = 0xa9803f;
  for (let i = 0; i < 5; i += 1) {
    box(g, wood, { pos: [0, 0.05, -0.4 + i * 0.2], scale: [1.2, 0.05, 0.14] });
  }
  for (const sx of [-0.5, 0, 0.5]) {
    box(g, 0x8a6633, { pos: [sx, -0.02, 0], scale: [0.13, 0.08, 1.0] });
  }
}

function meter(g, prop) {
  cyl(g, prop.color, { pos: [0, 0.1, 0], scale: [0.06, 1.6, 0.06] });
  box(g, 0x2f343a, { pos: [0, 0.6, 0], scale: [0.24, 0.32, 0.16] });
  box(g, 0xc9d6e2, { pos: [0, 0.64, 0.09], scale: [0.16, 0.12, 0.02] });
  box(g, 0x2f343a, { pos: [0, -0.62, 0], scale: [0.18, 0.22, 0.18] });
}

/** The vehicles working their way down the street: sedans, a hatch, pickups, a van. */
function trafficCar(g, prop) {
  const c = prop.color;
  const body = prop.boxes[0];
  const halfX = body.half.x;
  const halfZ = body.half.z;
  const halfY = body.half.y;
  const kind = prop.kind || 'sedan';
  const glass = 0x2c4354;
  const trim = 0x3a4048;

  const lights = (front) => {
    for (const sz of [-1, 1]) {
      box(g, 0xf6eccb, { pos: [front + 0.02, -0.05, sz * halfZ * 0.6], scale: [0.06, 0.17, 0.32] });
      box(g, 0xc2352c, { pos: [-front - 0.02, -0.05, sz * halfZ * 0.6], scale: [0.06, 0.15, 0.28] });
    }
    box(g, trim, { pos: [front - 0.03, -halfY + 0.04, 0], scale: [0.16, 0.2, halfZ * 2.02] });
    box(g, trim, { pos: [-front + 0.03, -halfY + 0.04, 0], scale: [0.16, 0.2, halfZ * 2.02] });
    // number plates
    box(g, 0xe8eef4, { pos: [front - 0.01, -halfY + 0.22, 0], scale: [0.03, 0.13, 0.4] });
    box(g, 0xe8eef4, { pos: [-front + 0.01, -halfY + 0.22, 0], scale: [0.03, 0.13, 0.4] });
  };

  if (kind === 'pickup') {
    // chassis and bed floor
    box(g, c, { pos: [0, 0, 0], scale: [halfX * 2, halfY * 2, halfZ * 2] });
    box(g, 0x2b2f34, { pos: [-1.15, halfY - 0.02, 0], scale: [1.62, 0.06, halfZ * 2 - 0.16] });
    // cab: glasshouse and roof, with painted windscreen and door pillars
    box(g, glass, { pos: [0.8, 0.86, 0], scale: [1.42, 0.46, 1.44] });
    box(g, 0x4d6d82, { pos: [0.8, 0.96, 0], scale: [1.36, 0.08, 1.445] });
    box(g, c, { pos: [0.8, 1.18, 0], scale: [1.56, 0.18, halfZ * 2 - 0.04] });
    box(g, c, { pos: [0.22, 0.5, 0], scale: [0.24, 0.72, halfZ * 2] });
    for (const sz of [-1, 1]) {
      box(g, c, { pos: [0.8, 0.86, sz * (halfZ - 0.035)], scale: [0.09, 0.5, 0.05] });
      box(g, trim, { pos: [0.8, 0.64, sz * (halfZ + 0.005)], scale: [1.46, 0.055, 0.055] });
    }
    for (const px of [0.42, 1.2]) box(g, c, { pos: [px, 0.86, 0], scale: [0.07, 0.5, halfZ * 2 - 0.03] });
    // bed walls and tailgate
    for (const sz of [-1, 1]) {
      box(g, c, { pos: [-1.15, 0.56, sz * 0.79], scale: [1.8, 0.34, 0.1] });
    }
    box(g, c, { pos: [-2.02, 0.54, 0], scale: [0.08, 0.3, halfZ * 2] });
    // a little cargo in the back, and side steps
    box(g, 0xa9803f, { pos: [-1.4, 0.6, 0.3], scale: [0.5, 0.34, 0.5] });
    box(g, 0x8a6633, { pos: [-1.5, 0.6, -0.36], scale: [0.4, 0.3, 0.42] });
    for (const sz of [-1, 1]) {
      box(g, trim, { pos: [0.1, -halfY - 0.06, sz * (halfZ + 0.02)], scale: [1.4, 0.08, 0.12] });
    }
    lights(halfX);
  } else if (kind === 'van') {
    box(g, c, { pos: [0, 0.28, 0], scale: [halfX * 2 - 0.3, halfY * 2 + 0.45, halfZ * 2] });
    box(g, c, { pos: [halfX - 0.5, -0.08, 0], scale: [1.0, 0.72, halfZ * 2 - 0.02] });
    box(g, glass, { pos: [halfX - 0.05, 0.52, 0], scale: [0.16, 0.56, halfZ * 2 - 0.2] });
    box(g, 0x55788e, { pos: [halfX + 0.045, 0.56, 0], scale: [0.03, 0.36, halfZ * 2 - 0.34] });
    for (const sz of [-1, 1]) {
      box(g, glass, { pos: [halfX - 1.0, 0.66, sz * halfZ], scale: [1.5, 0.5, 0.04] });
      box(g, 0x4d6d82, { pos: [halfX - 1.0, 0.74, sz * (halfZ + 0.012)], scale: [1.4, 0.09, 0.035] });
      // door pillar and window frames break the side glass into two panes
      box(g, c, { pos: [halfX - 1.0, 0.66, sz * (halfZ + 0.024)], scale: [0.09, 0.53, 0.05] });
      for (const px of [halfX - 1.72, halfX - 0.28]) {
        box(g, c, { pos: [px, 0.66, sz * (halfZ + 0.024)], scale: [0.08, 0.53, 0.05] });
      }
      box(g, trim, { pos: [halfX - 1.0, 0.4, sz * (halfZ + 0.022)], scale: [1.52, 0.05, 0.06] });
    }
    box(g, 0x2b2f34, { pos: [-0.2, -0.24, 0], scale: [halfX * 2 - 0.2, 0.14, halfZ * 2 + 0.02] });
    box(g, 0x8d939b, { pos: [0.2, 1.06, 0], scale: [2.6, 0.08, 0.9] });
    lights(halfX);
  } else if (kind === 'hatch') {
    box(g, c, { pos: [0, 0, 0], scale: [halfX * 2, halfY * 2, halfZ * 2] });
    box(g, glass, { pos: [-0.1, 0.56, 0], scale: [1.34, 0.4, 1.3] });
    box(g, 0x4d6d82, { pos: [-0.1, 0.63, 0], scale: [1.28, 0.08, 1.305] });
    box(g, c, { pos: [-0.1, 0.8, 0], scale: [1.44, 0.16, halfZ * 2 - 0.1] });
    box(g, c, { pos: [-halfX + 0.28, 0.32, 0], scale: [0.5, 0.34, halfZ * 2 - 0.06] });
    for (const sz of [-1, 1]) {
      box(g, c, { pos: [-0.16, 0.56, sz * (halfZ - 0.03)], scale: [0.09, 0.44, 0.05] });
      box(g, trim, { pos: [-0.1, 0.35, sz * (halfZ + 0.004)], scale: [1.38, 0.05, 0.055] });
    }
    for (const px of [-0.72, 0.52]) box(g, c, { pos: [px, 0.56, 0], scale: [0.07, 0.44, halfZ * 2 - 0.03] });
    lights(halfX);
  } else {
    // sedan: bonnet, roof, boot
    box(g, c, { pos: [0, 0, 0], scale: [halfX * 2, halfY * 2, halfZ * 2] });
    box(g, c, { pos: [halfX - 0.3, halfY - 0.02, 0], scale: [0.66, 0.14, halfZ * 2 - 0.02] });
    box(g, c, { pos: [-halfX + 0.34, halfY - 0.02, 0], scale: [0.72, 0.12, halfZ * 2 - 0.02] });
    box(g, glass, { pos: [-0.2, 0.62, 0], scale: [1.64, 0.38, 1.32] });
    box(g, 0x4d6d82, { pos: [-0.2, 0.685, 0], scale: [1.58, 0.075, 1.325] });
    box(g, c, { pos: [-0.2, 0.86, 0], scale: [1.56, 0.16, halfZ * 2 - 0.12] });
    box(g, 0x8d939b, { pos: [0, halfY + 0.01, 0], scale: [1.2, 0.04, 0.5] });
    for (const sz of [-1, 1]) {
      box(g, c, { pos: [-0.26, 0.62, sz * (halfZ - 0.03)], scale: [0.09, 0.42, 0.05] });
      box(g, trim, { pos: [-0.2, 0.415, sz * (halfZ + 0.004)], scale: [1.68, 0.05, 0.055] });
    }
    for (const px of [-0.9, 0.42]) box(g, c, { pos: [px, 0.62, 0], scale: [0.07, 0.42, halfZ * 2 - 0.03] });
    lights(halfX);
  }

  // wheels: one group each so they can spin with the road speed. The hub sits
  // so the bottom of the tyre is at route height minus body drop; the dark arch
  // liner rings the wheel on the body side so contact reads at a glance.
  const wheelR = kind === 'van' ? 0.4 : 0.34;
  const hubY = -halfY - 0.02;
  const wheels = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wx = sx * halfX * 0.62;
      const wz = sz * (halfZ - 0.04);
      const hub = new THREE.Group();
      hub.position.set(wx, hubY, wz);
      const tyre = new THREE.Mesh(G.wheel, m(0x1b1d21));
      tyre.scale.set(wheelR, 0.18, wheelR);
      tyre.rotation.x = Math.PI / 2;
      tyre.castShadow = true;
      hub.add(tyre);
      const rim = new THREE.Mesh(G.wheel, m(0x9aa0a8));
      rim.scale.set(wheelR * 0.5, 0.2, wheelR * 0.5);
      rim.rotation.x = Math.PI / 2;
      hub.add(rim);
      g.add(hub);
      wheels.push({ node: hub, rate: wheelR });
      const arch = new THREE.Mesh(G.torus, m(0x171a1e));
      arch.scale.set(wheelR * 1.24, wheelR * 1.24, 0.9);
      arch.position.set(wx, hubY + 0.01, sz * (halfZ - 0.005));
      g.add(arch);
    }
  }
  g.userData.wheels = wheels;
  g.userData.wheelRadius = wheelR;
}

/** A rider on a bike, using the pavement like a sensible person. */
function bicycle(g, prop) {
  const c = prop.color;
  const dark = 0x22262b;
  const wheels = [];
  for (const sx of [-0.56, 0.56]) {
    const hub = new THREE.Group();
    hub.position.set(sx, -0.36, 0);
    const tyre = new THREE.Mesh(G.torus, m(dark));
    tyre.scale.setScalar(0.32);
    tyre.castShadow = true;
    hub.add(tyre);
    const rim = new THREE.Mesh(G.torus, m(0x9aa0a8));
    rim.scale.setScalar(0.25);
    hub.add(rim);
    g.add(hub);
    wheels.push({ node: hub, rate: 0 });
  }
  // frame
  box(g, c, { pos: [0, -0.12, 0], scale: [0.9, 0.06, 0.06] });
  box(g, c, { pos: [0.2, 0.02, 0], scale: [0.06, 0.44, 0.06], rot: [0, 0, 0.34] });
  box(g, c, { pos: [-0.28, 0.0, 0], scale: [0.06, 0.48, 0.06], rot: [0, 0, -0.2] });
  // bars and saddle
  box(g, dark, { pos: [0.5, 0.24, 0], scale: [0.06, 0.06, 0.46] });
  box(g, dark, { pos: [-0.3, 0.2, 0], scale: [0.26, 0.06, 0.14] });
  // Riders are separate anatomical models (see initBikeRigs) so the cyclist is
  // held to the same face, body and costume standard as every pedestrian.
  g.userData.wheels = wheels;
}

/** A delivery handcart: timber flatbed on two steel spoked wheels, a tall push
 *  handle, a kick stand and two cartons ready for the shop round. It starts
 *  the handcart → loose boxes → parked van door route on the south pavement. */
function handcart(g, prop) {
  const wood = 0xa47a48;
  const woodDark = 0x6e5030;
  const steel = 0x3b424a;
  const brass = 0xb9944e;
  // deck planks and the steel chassis under them
  for (let i = 0; i < 4; i += 1) {
    box(g, i % 2 ? wood : shade(wood, 0.92), { pos: [0, -0.16, -0.27 + i * 0.18], scale: [1.08, 0.07, 0.16] });
  }
  for (const sz of [-1, 1]) {
    box(g, steel, { pos: [0, -0.22, sz * 0.34], scale: [1.16, 0.07, 0.06] });
  }
  for (const sx of [-0.46, 0.48]) {
    box(g, steel, { pos: [sx, -0.22, 0], scale: [0.07, 0.07, 0.72] });
  }
  // two big wheels and their hubs, on their own hubs so they roll with the cart
  const wheels = [];
  for (const sz of [-1, 1]) {
    const hub = new THREE.Group();
    hub.position.set(-0.08, -0.31, sz * 0.41);
    const tyre = new THREE.Mesh(G.cyl, m(0x1c1f23));
    tyre.scale.set(0.31, 0.11, 0.31);
    tyre.rotation.x = Math.PI / 2;
    tyre.castShadow = true;
    hub.add(tyre);
    const rim = new THREE.Mesh(G.cyl, m(0x9ba1a8));
    rim.scale.set(0.14, 0.04, 0.14);
    rim.position.z = sz * 0.06;
    rim.rotation.x = Math.PI / 2;
    hub.add(rim);
    for (let i = 0; i < 4; i += 1) {
      const a = i * Math.PI / 4;
      box(hub, steel, { pos: [Math.sin(a) * 0.16, Math.cos(a) * 0.16, sz * 0.045], scale: [0.035, 0.24, 0.025], rot: [0, 0, -a] });
    }
    g.add(hub);
    wheels.push({ node: hub, rate: 0.31 });
  }
  // front resting legs and a small swivel castor
  for (const sz of [-1, 1]) {
    box(g, steel, { pos: [0.46, -0.4, sz * 0.29], scale: [0.06, 0.42, 0.06] });
  }
  {
    const castor = new THREE.Group();
    castor.position.set(0.47, -0.53, 0);
    const tyre = new THREE.Mesh(G.cyl, m(0x1c1f23));
    tyre.scale.set(0.1, 0.08, 0.1);
    tyre.rotation.x = Math.PI / 2;
    castor.add(tyre);
    g.add(castor);
    wheels.push({ node: castor, rate: 0.1 });
  }
  g.userData.wheels = wheels;
  // push handle: two uprights, a cross grip and a brace
  for (const sz of [-1, 1]) {
    box(g, steel, { pos: [-0.54, 0.1, sz * 0.32], scale: [0.055, 1.0, 0.055], rot: [0, 0, -0.16] });
    box(g, steel, { pos: [-0.4, -0.02, sz * 0.32], scale: [0.04, 0.52, 0.04], rot: [0, 0, 0.72] });
  }
  box(g, woodDark, { pos: [-0.615, 0.58, 0], scale: [0.075, 0.075, 0.78] });
  box(g, 0x2b2e33, { pos: [-0.615, 0.58, 0], scale: [0.08, 0.08, 0.22] });
  // load: two cartons and a coiled strap
  box(g, 0xbf9560, { pos: [0.08, 0.015, 0.1], scale: [0.42, 0.27, 0.38] });
  box(g, 0xd2ab76, { pos: [0.06, 0.16, 0.1], scale: [0.445, 0.02, 0.405] });
  box(g, brass, { pos: [0.08, 0.155, 0.1], scale: [0.45, 0.015, 0.07] });
  box(g, 0xa97f4f, { pos: [0.24, 0.02, -0.2], scale: [0.34, 0.23, 0.26] });
  box(g, brass, { pos: [0.24, 0.14, -0.2], scale: [0.36, 0.015, 0.06] });
  cyl(g, 0x8a6a3f, { pos: [-0.3, -0.08, 0.16], scale: [0.11, 0.06, 0.11] });
}

/** A supermarket trolley: a wire basket on castors, light enough to send flying. */
function shoppingCart(g, prop) {
  const c = prop.color || 0x9aa2aa;
  // basket floor and four wire sides
  box(g, c, { pos: [0, -0.1, 0], scale: [0.82, 0.05, 0.6] });
  for (const sz of [-1, 1]) {
    box(g, c, { pos: [0, 0.15, sz * 0.3], scale: [0.86, 0.5, 0.035] });
    for (let i = 0; i < 5; i += 1) {
      box(g, 0xb6bdc4, { pos: [-0.32 + i * 0.16, 0.15, sz * 0.305], scale: [0.022, 0.48, 0.018] });
    }
  }
  for (const sx of [-1, 1]) {
    box(g, c, { pos: [sx * 0.41, 0.15, 0], scale: [0.035, 0.5, 0.6] });
    for (let i = 0; i < 3; i += 1) {
      box(g, 0xb6bdc4, { pos: [sx * 0.412, 0.15, -0.18 + i * 0.18], scale: [0.018, 0.48, 0.022] });
    }
  }
  // red handle, child-seat flap and a dark chassis
  box(g, 0xc94a3a, { pos: [-0.5, 0.34, 0], scale: [0.06, 0.44, 0.52], rot: [0, 0, 0.15] });
  box(g, 0x2b3036, { pos: [0.05, -0.36, 0], scale: [0.8, 0.04, 0.54] });
  // four castors on their own hubs, so a rolling trolley spins its wheels
  const wheels = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const hub = new THREE.Group();
      hub.position.set(sx * 0.32, -0.42, sz * 0.22);
      const wheel = new THREE.Mesh(G.wheel, m(0x1f2226));
      wheel.scale.set(0.085, 0.05, 0.085);
      wheel.rotation.x = Math.PI / 2;
      wheel.castShadow = false;
      hub.add(wheel);
      g.add(hub);
      wheels.push({ node: hub, rate: 0.085 });
    }
  }
  g.userData.wheels = wheels;
}

/** A temporary site fence: steel feet, posts, rails and a mesh panel. */
function siteFence(g, prop) {
  const c = prop.color || 0xe07a2a;
  for (const sx of [-1, 1]) {
    box(g, c, { pos: [sx * 0.96, 0.02, 0], scale: [0.09, 1.78, 0.09] });
    box(g, 0x6d737b, { pos: [sx * 0.96, -0.86, 0], scale: [0.42, 0.08, 0.62] });
  }
  for (const sy of [-1, 1]) box(g, c, { pos: [0, sy * 0.78, 0], scale: [1.92, 0.08, 0.07] });
  for (let i = 0; i < 9; i += 1) {
    box(g, 0xb6bdc4, { pos: [-0.84 + i * 0.21, -0.02, 0], scale: [0.025, 1.54, 0.03] });
  }
  for (let i = 0; i < 4; i += 1) {
    box(g, 0xb6bdc4, { pos: [0, -0.6 + i * 0.4, 0.02], scale: [1.8, 0.025, 0.025] });
  }
  // a hazard stripe on the top rail
  for (let i = 0; i < 5; i += 1) {
    box(g, 0xf0e6c8, { pos: [-0.7 + i * 0.35, 0.78, 0.04], scale: [0.17, 0.06, 0.02] });
  }
}

/** A stack of steel pipe lengths, ready to roll off the pile. */
function pipeStack(g, prop) {
  const c = prop.color || 0x8d939b;
  const lay = (x, y, z, tone) => {
    put(g, G.cyl, tone, m(tone), { pos: [x, y, z], scale: [0.16, 2.24, 0.16], rot: [0, 0, Math.PI / 2] });
    for (const sx of [-1.1, 1.1]) {
      put(g, G.cyl, 0x6d737b, m(0x6d737b), {
        pos: [x + sx, y, z], scale: [0.19, 0.07, 0.19], rot: [0, 0, Math.PI / 2],
      });
    }
  };
  lay(0, -0.16, -0.22, c);
  lay(0, -0.16, 0.22, 0x9aa2aa);
  lay(0, 0.16, 0, 0xa9784a);
}

/** A small site mixer: drum, frame, wheels and a tow bar. */
function cementMixer(g, prop) {
  const c = prop.color || 0xe0a52f;
  const steel = 0x6d737b;
  // frame and wheels
  box(g, steel, { pos: [-0.02, -0.55, 0], scale: [1.1, 0.12, 0.62] });
  for (const sz of [-1, 1]) {
    box(g, steel, { pos: [0.1, -0.25, sz * 0.34], scale: [0.09, 0.52, 0.09], rot: [sz * 0.18, 0, 0] });
    put(g, G.wheel, 0x1f2226, m(0x1f2226), {
      pos: [-0.42, -0.48, sz * 0.4], scale: [0.2, 0.1, 0.2], rot: [Math.PI / 2, 0, 0],
    });
  }
  // the drum, tipped up so the mouth faces the driver
  put(g, G.cyl, c, m(c), { pos: [0.02, 0.12, 0], scale: [0.5, 0.62, 0.5], rot: [0, 0, 0.52] });
  put(g, G.cyl, 0x3b4148, m(0x3b4148), { pos: [0.27, 0.42, 0], scale: [0.36, 0.05, 0.36], rot: [0, 0, 0.52] });
  box(g, 0xc94a3a, { pos: [0.24, -0.02, 0], scale: [0.1, 0.5, 0.66], rot: [0, 0, 0.2] });
  // motor and tow bar
  box(g, 0x3b4148, { pos: [-0.45, 0.08, 0.24], scale: [0.32, 0.3, 0.24] });
  box(g, steel, { pos: [-0.72, -0.5, 0], scale: [0.4, 0.08, 0.12] });
  box(g, steel, { pos: [-0.9, -0.42, 0], scale: [0.07, 0.07, 0.52] });
}

/** A couple of rubbish bags and a flattened box: alley clutter, not a bin. */
function rubbish(g, prop) {
  sph(g, 0x3f4740, { pos: [-0.14, -0.02, 0.05], scale: [0.3, 0.27, 0.28] });
  sph(g, 0x4b544b, { pos: [0.15, -0.05, -0.1], scale: [0.27, 0.24, 0.27] });
  sph(g, 0x353d37, { pos: [0.1, 0.16, 0.12], scale: [0.22, 0.18, 0.2] });
  box(g, 0xa9784a, { pos: [0.02, -0.2, 0.12], scale: [0.44, 0.16, 0.32], rot: [0, 0.28, 0] });
  box(g, 0x8a6633, { pos: [0.02, -0.09, 0.12], scale: [0.44, 0.05, 0.05], rot: [0, 0.28, 0] });
}

/** A sandwich board outside a shop. */
function sandwichBoard(g, prop) {
  const c = prop.color || 0xc94a3a;
  for (const sz of [-1, 1]) {
    box(g, 0xf1ede2, { pos: [0, 0.02, sz * 0.12], scale: [0.78, 0.9, 0.045], rot: [sz * 0.2, 0, 0] });
    box(g, c, { pos: [0, 0.34, sz * 0.155], scale: [0.66, 0.16, 0.02], rot: [sz * 0.2, 0, 0] });
    box(g, 0x3d4249, { pos: [0, -0.49, sz * 0.21], scale: [0.72, 0.06, 0.05] });
  }
  for (const sx of [-1, 1]) {
    box(g, 0x3d4249, { pos: [sx * 0.34, -0.44, 0], scale: [0.05, 0.2, 0.46] });
  }
  // a chalked price line on the front
  box(g, 0x6a655c, { pos: [0, -0.04, 0.158], scale: [0.46, 0.05, 0.015], rot: [-0.2, 0, 0] });
  box(g, 0x6a655c, { pos: [0, -0.18, 0.178], scale: [0.36, 0.04, 0.015], rot: [-0.2, 0, 0] });
}

/** A clay pot: a tapered body, a lip and a ring of soil. Without this the smash
 *  spots' pots were drawn as small crates, which read as a delivery, not a stall. */
function clayPot(g, prop) {
  const c = prop.color || 0xc4753f;
  const r = prop.half ? Math.max(prop.half.x, prop.half.z) : 0.3;
  const hy = prop.half ? prop.half.y : 0.32;
  put(g, G.taper, c, m(c), { scale: [r, hy * 2, r] });
  put(g, G.torus, 0xa85c2e, m(0xa85c2e), { pos: [0, hy * 0.94, 0], scale: [r * 0.88, r * 0.88, 0.22], rot: [Math.PI / 2, 0, 0] });
  cyl(g, 0x4a3626, { pos: [0, hy * 0.99, 0], scale: [r * 0.7, 0.05, r * 0.7] });
}

/** A tin can or a milk bottle: a straight cylinder with two ribs, so the bottle
 *  alley and the tin stack both read as something a fair would knock down. */
function tinCan(g, prop) {
  const c = prop.color || 0xe9eef4;
  const r = prop.half ? Math.max(prop.half.x, prop.half.z) : 0.2;
  const hy = prop.half ? prop.half.y : 0.24;
  cyl(g, c, { scale: [r, hy * 2, r] });
  for (const y of [hy * 0.62, -hy * 0.62]) {
    put(g, G.torus, 0xb9c2cc, m(0xb9c2cc), { pos: [0, y, 0], scale: [r * 1.02, r * 1.02, 0.13], rot: [Math.PI / 2, 0, 0] });
  }
}

export function buildPropVisual(prop) {
  geos();
  tone = toneOf(prop.id);
  const g = new THREE.Group();
  switch (prop.type) {
    case 'barrel': barrel(g, prop); break;
    case 'dumpster': dumpster(g, prop); break;
    case 'bin': bin(g, prop); break;
    case 'chair': chair(g, prop); break;
    case 'ball': beachBall(g, prop); break;
    case 'tube': poolTube(g, prop); break;
    case 'lounger': lounger(g, prop); break;
    case 'cooler': cooler(g, prop); break;
    case 'buoy': buoy(g, prop); break;
    case 'towel': beachTowel(g, prop); break;
    case 'volley': volleyball(g, prop); break;
    case 'noodle': poolNoodle(g, prop); break;
    case 'kickboard': kickboard(g, prop); break;
    case 'rescueCan': rescueCan(g, prop); break;
    case 'rescueBoard': rescueBoard(g, prop); break;
    case 'ladder': deckLadder(g, prop); break;
    case 'parkSign': parkSign(g, prop); break;
    case 'poolBell': poolBell(g, prop); break;
    case 'luggageScale': luggageScale(g, prop); break;
    case 'zoneSign': zoneSign(g, prop); break;
    case 'sodaCrate': sodaCrate(g, prop); break;
    case 'skimmer': skimmer(g, prop); break;
    case 'bucket': deckBucket(g, prop); break;
    case 'diveBoard': divingBoard(g, prop); break;
    case 'raft': raft(g, prop); break;
    case 'floatLounge': floatLounge(g, prop); break;
    case 'floatToy': floatAnimal(g, prop); break;
    case 'lilo': lilo(g, prop); break;
    case 'food': foodItem(g, prop); break;
    case 'table': table(g, prop); break;
    case 'lamp': lamp(g, prop); break;
    case 'street': streetSign(g, prop); break;
    case 'vehicle': vehicle(g, prop); break;
    case 'car': trafficCar(g, prop); break;
    case 'bike': bicycle(g, prop); break;
    case 'bench': bench(g, prop); break;
    case 'planter': planter(g, prop); break;
    case 'hydrant': hydrant(g, prop); break;
    case 'mailbox': mailbox(g, prop); break;
    case 'newsbox': newsbox(g, prop); break;
    case 'cone': cone(g, prop); break;
    case 'barrier': barrier(g, prop); break;
    case 'lifeguardTower': lifeguardTower(g, prop); break;
    case 'volleyNet': volleyNet(g, prop); break;
    case 'cabana': cabana(g, prop); break;
    case 'pallet': pallet(g, prop); break;
    case 'meter': meter(g, prop); break;
    case 'canopy': canopy(g, prop); break;
    case 'sign': hangingSign(g, prop); break;
    case 'tree': tree(g, prop); break;
    case 'billboard': billboard(g, prop); break;
    case 'window': windowPane(g, prop); break;
    case 'vanGlass': carriedSheet(g, prop); break;
    case 'boom': boomVisual(g, prop); break;
    case 'foodcart': foodCart(g, prop); break;
    case 'wreckingBall': wreckingBall(g, prop); break;
    case 'parasol': parasol(g, prop); break;
    case 'cart': shoppingCart(g, prop); break;
    case 'handcart': handcart(g, prop); break;
    case 'fence': siteFence(g, prop); break;
    case 'pipes': pipeStack(g, prop); break;
    case 'mixer': cementMixer(g, prop); break;
    case 'trash': rubbish(g, prop); break;
    case 'board': sandwichBoard(g, prop); break;
    case 'pot': clayPot(g, prop); break;
    case 'can': tinCan(g, prop); break;
    default: crate(g, prop);
  }
  // one draw call per material instead of one per little box, then every plain
  // painted part folded into one vertex-coloured mesh: a six-plank crate is two
  // draws (timber + frame), a barrel is one, a car loses its wheels' second draw
  mergeStatic(g);
  // Phase 8: every prop without animated wheels or doors can bake all of its
  // painted parts into one vertex-coloured mesh, even when they sit inside
  // nested groups. Cars, vans and carts keep their wheel/door groups so those
  // parts still turn or swing; everything else (crates, barrels, booths, deck
  // furniture) drops to one draw call per material.
  const animated = g.userData.wheels || g.userData.doors;
  if (!animated) mergeColoredDeep(g);
  else mergeColoredTree(g);
  return g;
}
