// Stylised human built from cheap primitives: dark hair, stubble, round glasses,
// white tank under a black hoodie, jeans and trainers. Every part is a Group that
// the renderer drives with the ragdoll body's position and rotation.
import * as THREE from 'three';

const SKIN = 0xc98a63;
const SKIN_DARK = 0xb9784f;
const HAIR = 0x241d1b;
const BEARD = 0x352a25;
const FRAME = 0xd9dee4;
const LENS = 0xbcd6e8;
const TANK = 0xf0efeb;
const HOODIE = 0x1b1c20;
const JEANS = 0x2f3746;
const SHOE = 0x141518;
const EYE = 0x201a17;

// shared unit geometries, scaled per mesh
const G = {};
function geos() {
  if (G.sphere) return G;
  G.sphere = new THREE.SphereGeometry(1, 16, 12);
  G.dome = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.36);
  G.band = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI * 0.61, Math.PI * 0.27);
  G.cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  G.taper = new THREE.CylinderGeometry(0.82, 1, 1, 14);
  G.box = new THREE.BoxGeometry(1, 1, 1);
  G.torus = new THREE.TorusGeometry(1, 0.085, 8, 20);
  G.circle = new THREE.CircleGeometry(1, 20);
  G.cone = new THREE.ConeGeometry(1, 1, 12);
  G.wrap = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true, -0.66, 1.32);
  return G;
}

const mats = new Map();
function mat(color, opts) {
  const key = `${color}|${opts ? JSON.stringify(opts) : ''}`;
  if (!mats.has(key)) mats.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
  return mats.get(key);
}

function add(parent, geometry, color, { pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0], opts, mat: custom } = {}) {
  const mesh = new THREE.Mesh(geometry, custom || mat(color, opts));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(mesh);
  return mesh;
}

/** One body part: outer group follows the body, inner stage turns the model so
 *  its face looks along the body's +x (the direction it is launched). */
function part(out, name, stretch = false) {
  const group = new THREE.Group();
  const stage = new THREE.Group();
  stage.rotation.y = Math.PI / 2;
  group.add(stage);
  group.userData.stretch = stretch;
  out.set(name, group);
  return stage;
}

/* ------------------------------------------------------------- hair styles */

function hairSwept(g, c) {
  add(g, G.dome, c, { pos: [0, 0.008, -0.004], scale: [0.127, 0.129, 0.127] });
  add(g, G.sphere, c, { pos: [0, 0.03, -0.028], scale: [0.114, 0.105, 0.11] });
  add(g, G.sphere, c, { pos: [0.018, 0.064, 0.056], scale: [0.094, 0.042, 0.072], rot: [0, 0, 0.1] });
  add(g, G.sphere, c, { pos: [-0.099, 0.012, -0.028], scale: [0.03, 0.05, 0.065] });
  add(g, G.sphere, c, { pos: [0.099, 0.012, -0.028], scale: [0.03, 0.05, 0.065] });
}

function hairBuzz(g, c) {
  add(g, G.dome, c, { pos: [0, 0.006, 0], scale: [0.118, 0.12, 0.12] });
  add(g, G.band, c, { pos: [0, 0.006, 0], scale: [0.121, 0.121, 0.121] });
}

function hairLong(g, c) {
  add(g, G.dome, c, { pos: [0, 0.008, -0.004], scale: [0.129, 0.131, 0.13] });
  add(g, G.sphere, c, { pos: [0, 0.012, -0.05], scale: [0.126, 0.15, 0.1] });
  for (const sx of [-1, 1]) {
    add(g, G.box, c, { pos: [sx * 0.105, -0.09, -0.03], scale: [0.045, 0.26, 0.08], rot: [0, 0, sx * 0.05] });
    add(g, G.sphere, c, { pos: [sx * 0.105, -0.2, -0.02], scale: [0.045, 0.06, 0.06] });
  }
}

function hairMohawk(g, c) {
  add(g, G.band, c, { pos: [0, 0.01, 0], scale: [0.12, 0.12, 0.12] });
  for (let i = 0; i < 5; i += 1) {
    const t = i / 4;
    add(g, G.cone, c, {
      pos: [0, 0.1 + Math.sin(t * Math.PI) * 0.055, 0.07 - t * 0.16],
      scale: [0.024, 0.09 + Math.sin(t * Math.PI) * 0.05, 0.035],
      rot: [-0.15, 0, 0],
    });
  }
}

function hairBun(g, c) {
  add(g, G.dome, c, { pos: [0, 0.006, -0.004], scale: [0.121, 0.123, 0.122] });
  add(g, G.sphere, c, { pos: [0, 0.03, -0.09], scale: [0.072, 0.07, 0.065] });
  add(g, G.sphere, c, { pos: [0, 0.085, -0.115], scale: [0.055, 0.055, 0.05] });
}

function hairPonytail(g, c) {
  add(g, G.dome, c, { pos: [0, 0.008, -0.004], scale: [0.122, 0.124, 0.123] });
  add(g, G.sphere, c, { pos: [0, 0.03, -0.07], scale: [0.075, 0.075, 0.06] });
  add(g, G.sphere, c, { pos: [0, 0.01, -0.125], scale: [0.058, 0.075, 0.058] });
  add(g, G.sphere, c, { pos: [0, -0.085, -0.15], scale: [0.052, 0.095, 0.052] });
  add(g, G.sphere, c, { pos: [0, -0.18, -0.16], scale: [0.038, 0.07, 0.038] });
  add(g, G.torus, 0x2a2f36, { pos: [0, 0.0, -0.1], scale: [0.045, 0.045, 0.03], rot: [1.2, 0, 0] });
}

function hairUndercut(g, c) {
  add(g, G.band, c, { pos: [0, 0.0, 0], scale: [0.118, 0.118, 0.118] });
  add(g, G.dome, c, { pos: [0, 0.03, 0.006], scale: [0.121, 0.105, 0.12] });
  add(g, G.sphere, c, { pos: [0.012, 0.07, 0.05], scale: [0.088, 0.038, 0.07], rot: [0, 0, 0.14] });
  add(g, G.box, 0x1a1512, { pos: [0, 0.045, 0.085], scale: [0.1, 0.012, 0.05] });
}

function hairSpikes(g, c) {
  add(g, G.band, 0x1a1512, { pos: [0, 0.0, 0], scale: [0.117, 0.117, 0.117] });
  for (let i = 0; i < 6; i += 1) {
    const t = i / 5;
    const h = Math.sin(t * Math.PI);
    add(g, G.cone, c, {
      pos: [0, 0.115 + h * 0.06, 0.075 - t * 0.17],
      scale: [0.033, 0.13 + h * 0.08, 0.042],
      rot: [-0.22, 0, 0],
    });
  }
}

function hairCurly(g, c) {
  add(g, G.dome, c, { pos: [0, 0.008, 0], scale: [0.126, 0.128, 0.126] });
  const puffs = [
    [-0.08, 0.075, 0.03, 0.055], [0.02, 0.1, 0.02, 0.058], [0.09, 0.06, 0.02, 0.05],
    [-0.1, 0.03, -0.04, 0.05], [0.1, 0.03, -0.05, 0.05], [0, 0.05, -0.09, 0.062],
  ];
  for (const [x, y, z, r] of puffs) add(g, G.sphere, c, { pos: [x, y, z], scale: [r, r, r] });
}

const HAIR_STYLES = {
  swept: hairSwept,
  buzz: hairBuzz,
  long: hairLong,
  mohawk: hairMohawk,
  spikes: hairSpikes,
  bun: hairBun,
  ponytail: hairPonytail,
  undercut: hairUndercut,
  curly: hairCurly,
  bald: () => {},
};

/* ------------------------------------------------------------ facial hair */

function beardStubble(g, c) {
  add(g, G.sphere, c, { pos: [0, -0.05, 0.008], scale: [0.099, 0.076, 0.1] });
  add(g, G.sphere, c, { pos: [0, -0.077, 0.048], scale: [0.058, 0.032, 0.05] });
  add(g, G.box, c, { pos: [0, -0.036, 0.098], scale: [0.048, 0.012, 0.02] });
}

function beardFull(g, c) {
  add(g, G.sphere, c, { pos: [0, -0.06, 0.012], scale: [0.106, 0.09, 0.108] });
  add(g, G.sphere, c, { pos: [0, -0.105, 0.05], scale: [0.062, 0.06, 0.05] });
  add(g, G.box, c, { pos: [0, -0.036, 0.1], scale: [0.07, 0.018, 0.022] });
  for (const sx of [-1, 1]) add(g, G.box, c, { pos: [sx * 0.1, -0.02, 0.03], scale: [0.026, 0.09, 0.06] });
}

function beardGoatee(g, c) {
  add(g, G.sphere, c, { pos: [0, -0.09, 0.055], scale: [0.043, 0.05, 0.04] });
  add(g, G.box, c, { pos: [0, -0.036, 0.1], scale: [0.055, 0.012, 0.02] });
}

const BEARD_STYLES = { stubble: beardStubble, full: beardFull, goatee: beardGoatee, none: () => {} };

function buildHead(out, style = {}) {
  const g = part(out, 'head');
  const R = 0.115;
  const hair = style.hairColor ?? HAIR;
  const beard = style.beardColor ?? BEARD;

  // skull + jaw
  add(g, G.sphere, SKIN, { scale: [R, R * 1.06, R * 1.02] });
  add(g, G.sphere, SKIN, { pos: [0, -0.045, 0.012], scale: [R * 0.86, R * 0.72, R * 0.9] });

  (HAIR_STYLES[style.hair] || hairSwept)(g, hair);
  (BEARD_STYLES[style.beard] || beardStubble)(g, beard);

  // nose, eyes, brows
  add(g, G.cone, SKIN, { pos: [0, -0.012, 0.104], scale: [0.026, 0.05, 0.03], rot: [Math.PI / 2, 0, 0] });
  add(g, G.sphere, EYE, { pos: [-0.044, 0.026, 0.092], scale: [0.017, 0.015, 0.01] });
  add(g, G.sphere, EYE, { pos: [0.044, 0.026, 0.092], scale: [0.017, 0.015, 0.01] });
  add(g, G.box, hair, { pos: [-0.046, 0.05, 0.093], scale: [0.042, 0.009, 0.012], rot: [0, 0, -0.08] });
  add(g, G.box, hair, { pos: [0.046, 0.05, 0.093], scale: [0.042, 0.009, 0.012], rot: [0, 0, 0.08] });

  // round glasses: lenses, rims, bridge and temples
  if (style.glasses !== false) {
    for (const sx of [-1, 1]) {
      add(g, G.circle, LENS, {
        pos: [sx * 0.05, 0.024, 0.104], scale: [0.052, 0.05, 1],
        mat: mat(LENS, { transparent: true, opacity: 0.34 }),
      });
      add(g, G.torus, FRAME, { pos: [sx * 0.05, 0.024, 0.107], scale: [0.052, 0.05, 0.045] });
      add(g, G.box, FRAME, { pos: [sx * 0.098, 0.028, 0.062], scale: [0.012, 0.007, 0.1], rot: [0, sx * 0.12, 0] });
    }
    add(g, G.box, FRAME, { pos: [0, 0.03, 0.107], scale: [0.03, 0.006, 0.006] });
  }

  // ears
  add(g, G.sphere, SKIN_DARK, { pos: [-0.108, 0.005, -0.01], scale: [0.014, 0.03, 0.022] });
  add(g, G.sphere, SKIN_DARK, { pos: [0.108, 0.005, -0.01], scale: [0.014, 0.03, 0.022] });
}

function buildTorso(out) {
  const g = part(out, 'torso');

  // hoodie shell, a touch narrower at the waist than the chest
  add(g, G.cyl, HOODIE, { scale: [0.166, 0.31, 0.116] });
  add(g, G.sphere, HOODIE, { pos: [-0.14, 0.115, 0], scale: [0.062, 0.058, 0.1] });
  add(g, G.sphere, HOODIE, { pos: [0.14, 0.115, 0], scale: [0.062, 0.058, 0.1] });
  // hood bunched behind the neck
  add(g, G.sphere, HOODIE, { pos: [0, 0.125, -0.095], scale: [0.115, 0.08, 0.07] });

  // white tank wrapped around the chest, between the open hoodie panels
  add(g, G.wrap, TANK, { pos: [0, -0.005, 0], scale: [0.169, 0.3, 0.12] });
  add(g, G.box, TANK, { pos: [0, -0.02, -0.112], scale: [0.17, 0.25, 0.024] });
  add(g, G.box, TANK, { pos: [-0.062, 0.135, 0.052], scale: [0.052, 0.045, 0.12] });
  add(g, G.box, TANK, { pos: [0.062, 0.135, 0.052], scale: [0.052, 0.045, 0.12] });

  // neck + collar
  add(g, G.cyl, SKIN, { pos: [0, 0.2, 0], scale: [0.048, 0.1, 0.048] });
  add(g, G.cyl, HOODIE, { pos: [0, 0.163, 0], scale: [0.062, 0.035, 0.058] });

  // collar zip line
  add(g, G.box, 0x0d0e10, { pos: [0, -0.02, 0.108], scale: [0.008, 0.26, 0.008] });
}

function buildPelvis(out) {
  const g = part(out, 'pelvis');
  add(g, G.cyl, JEANS, { scale: [0.142, 0.235, 0.102], pos: [0, 0, 0] });
  add(g, G.box, 0x1b1f27, { pos: [0, 0.086, 0], scale: [0.28, 0.032, 0.2] });
  add(g, G.sphere, JEANS, { pos: [0, -0.055, 0], scale: [0.15, 0.1, 0.105] });
}

function buildArm(out, side) {
  // side: +1 anatomical left, -1 right
  const upper = part(out, side > 0 ? 'armUL' : 'armUR', true);
  add(upper, G.sphere, HOODIE, { pos: [0, 0.13, 0], scale: [0.072, 0.07, 0.072] });
  add(upper, G.taper, HOODIE, { pos: [0, -0.005, 0], scale: [0.062, 0.29, 0.062] });
  add(upper, G.cyl, HOODIE, { pos: [0, -0.135, 0], scale: [0.055, 0.04, 0.055] });

  const lower = part(out, side > 0 ? 'armLL' : 'armLR', true);
  add(lower, G.taper, SKIN, { pos: [0, 0.02, 0], scale: [0.05, 0.24, 0.05] });
  add(lower, G.sphere, SKIN, { pos: [0, -0.115, 0.004], scale: [0.052, 0.055, 0.045] });
}

function buildLeg(out, side) {
  const thigh = part(out, side > 0 ? 'thighL' : 'thighR', true);
  add(thigh, G.taper, JEANS, { pos: [0, 0.005, 0], scale: [0.082, 0.37, 0.082] });

  const shin = part(out, side > 0 ? 'shinL' : 'shinR', true);
  add(shin, G.taper, JEANS, { pos: [0, 0.02, 0], scale: [0.068, 0.32, 0.068] });
  add(shin, G.box, SHOE, { pos: [0, -0.158, 0.04], scale: [0.1, 0.075, 0.21] });
  add(shin, G.sphere, SHOE, { pos: [0, -0.155, 0.14], scale: [0.05, 0.04, 0.055] });
  add(shin, G.box, 0x9ea3aa, { pos: [0, -0.192, 0.042], scale: [0.102, 0.018, 0.215] });
}

const HERO = { hoodie: HOODIE, tank: TANK, jeans: JEANS, shoe: SHOE, skin: SKIN };

/** Swap the palette of a freshly built body (used for the pier's bystanders). */
function recolour(out, palette) {
  const map = new Map();
  if (palette.hoodie !== undefined) map.set(HERO.hoodie, palette.hoodie);
  if (palette.tank !== undefined) map.set(HERO.tank, palette.tank);
  if (palette.jeans !== undefined) map.set(HERO.jeans, palette.jeans);
  if (palette.shoe !== undefined) map.set(HERO.shoe, palette.shoe);
  if (palette.skin !== undefined) map.set(HERO.skin, palette.skin);
  if (!map.size) return;
  const cached = new Map();
  const swap = (mat) => {
    const target = map.get(mat.color.getHex());
    if (target === undefined) return mat;
    if (!cached.has(target)) cached.set(target, new THREE.MeshLambertMaterial({ color: target }));
    return cached.get(target);
  };
  for (const group of out.values()) {
    group.traverse((o) => {
      if (!o.isMesh) return;
      if (Array.isArray(o.material)) return;
      o.material = swap(o.material);
    });
  }
}

export function buildCharacter(parts, palette, style = {}) {
  geos();
  const out = new Map();
  buildHead(out, style);
  buildTorso(out);
  buildPelvis(out);
  buildArm(out, 1);
  buildArm(out, -1);
  buildLeg(out, 1);
  buildLeg(out, -1);

  // keep only parts the physics actually has
  const names = new Set(parts.map((p) => p.name));
  for (const name of [...out.keys()]) if (!names.has(name)) out.delete(name);
  if (palette) recolour(out, palette);

  // a slimmer frame for the athletic builds: visuals only, same colliders
  if (style.frame === 'slim') {
    for (const [name, group] of out) {
      if (name === 'head') continue;
      const stage = group.children[0];
      if (stage) stage.scale.set(0.9, 1, 0.92);
    }
  }
  return out;
}

/** The rotated stage inside a part group, where cosmetics are attached. */
export function stageOf(out, name) {
  const group = out.get(name);
  return group ? group.children[0] : null;
}
