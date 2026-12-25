// THE YARD: the construction sector at the east end of the street.
//
// The street ends at the plaza, and past the crossing the paving runs on to a
// timber hoarding: behind it is the yard the city is being rebuilt from. A halp-
// finished shell, three timber scaffolds, a tower crane, a site cabin, heaps of
// sand and stacks of timber. Everything structural is collidable (siteColliders
// is fed straight into the level's static boxes) and everything is merged down
// to a handful of draw calls, because this is still a phone game.
import * as THREE from 'three';
import { mergeParts } from './merge.js';

/** The yard, in world metres. The gate faces the street on the west side. */
export const SITE = {
  x0: 100,
  x1: 136,
  z0: -26,
  z1: 26,
  gateZ: 5.4,
  // The mouth in the west hoarding: the one way a body can roll in from the
  // street. Seven metres of clear opening, so a tumbling ragdoll fits through it
  // however it arrives.
  gateW: 7.0,
  floorY: 0.05,
};

/** The gate mouth, in world z. Both the fence and its physics use these. */
const mouthZ0 = SITE.gateZ - SITE.gateW / 2;
const mouthZ1 = SITE.gateZ + SITE.gateW / 2;

// The city's paint is dark and textured; a flat mid-grey under this key light
// clips to white, so the yard's palette is deliberately half a stop down.
const COL = {
  slab: 0x5d5a52,
  slabLine: 0x4c4942,
  ply: 0x5a4227,
  wood: 0x8a6c3c,
  darkWood: 0x412f1b,
  steel: 0x3b424b,
  hazard: 0xc09220,
  orange: 0xa8501d,
  cream: 0x8d887b,
  brick: 0x6b4632,
  concrete: 0x6f6b62,
  pipe: 0x64635d,
  sand: 0x6d5c40,
  rust: 0x5f3823,
};

// --- geometry collection -----------------------------------------------------

function makeBin() {
  const geos = new Map();
  const box = (w, h, d, x, y, z, color, rot) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (rot && rot.rz) geo.rotateZ(rot.rz);
    if (rot && rot.ry) geo.rotateY(rot.ry);
    if (rot && rot.rx) geo.rotateX(rot.rx);
    geo.translate(x, y, z);
    if (!geos.has(color)) geos.set(color, []);
    geos.get(color).push(geo);
  };
  const cyl = (rad, h, x, y, z, color, axis) => {
    const geo = new THREE.CylinderGeometry(rad, rad, h, 12);
    if (axis === 'x') geo.rotateZ(Math.PI / 2);
    if (axis === 'z') geo.rotateX(Math.PI / 2);
    geo.translate(x, y, z);
    if (!geos.has(color)) geos.set(color, []);
    geos.get(color).push(geo);
  };
  const cone = (rad, h, x, y, z, color) => {
    const geo = new THREE.ConeGeometry(rad, h, 14);
    geo.translate(x, y, z);
    if (!geos.has(color)) geos.set(color, []);
    geos.get(color).push(geo);
  };
  return { geos, box, cyl, cone };
}

/**
 * The static colliders the yard adds to the level. Pure data (no three.js), so
 * level.js can take it without a renderer.
 */
export function siteColliders() {
  const out = [];
  // visual: false — the yard draws its own timber and steel; these boxes are the
  // physics only, or they'd render as blank white slabs over the real geometry
  const solid = (x, y, z, hx, hy, hz) =>
    out.push({ pos: { x, y, z }, half: { x: hx, y: hy, z: hz }, visual: false });
  const S = SITE;

  // The hoarding: three closed runs and one open mouth. The west run is split
  // around the gate, so the fence and the physics leave the same hole.
  const hz = (S.z1 - S.z0) / 2;
  const midX = (S.x0 + S.x1) / 2;
  solid(S.x1 - 0.1, 1.36, (S.z0 + S.z1) / 2, 0.12, 1.36, hz);
  for (const s of [-1, 1]) {
    solid(midX, 1.36, s > 0 ? S.z1 - 0.1 : S.z0 + 0.1, (S.x1 - S.x0) / 2, 1.36, 0.12);
  }
  // west run, south of the mouth and north of it
  solid(S.x0 + 0.1, 1.36, (S.z0 + mouthZ0) / 2, 0.12, 1.36, (mouthZ0 - S.z0) / 2);
  solid(S.x0 + 0.1, 1.36, (mouthZ1 + S.z1) / 2, 0.12, 1.36, (S.z1 - mouthZ1) / 2);
  // the two gate posts, so the mouth has a solid edge to bounce off
  for (const pz of [mouthZ0, mouthZ1]) solid(S.x0 + 0.1, 1.8, pz, 0.22, 1.8, 0.22);
  // water barriers and stock on the approach, so the props there are felt
  for (const s of [-1, 1]) solid(98.4, 0.5, s > 0 ? mouthZ1 + 1.15 : mouthZ0 - 1.15, 0.95, 0.5, 0.28);
  solid(98.6, 0.45, mouthZ0 - 5.6, 0.7, 0.45, 0.55);
  solid(98.6, 0.85, mouthZ1 + 5.2, 0.7, 0.85, 1.75);

  // scaffolds: four legs and the three decks a body can actually land on
  for (const [tx, tz] of SCAFFOLDS) {
    for (const dx of [-1, 1]) {
      for (const dz of [-1, 1]) {
        solid(tx + dx * 2.35, 4.2, tz + dz * 1.05, 0.11, 4.2, 0.11);
      }
    }
    for (let i = 1; i <= 3; i += 1) solid(tx, i * 2.8, tz, 2.5, 0.1, 1.2);
  }

  // the half-built shell: three walls and an upper slab
  const sh = SHELL;
  solid(sh.x + sh.halfW, 2.9, sh.z, 0.22, 2.9, sh.halfD);
  solid(sh.x, 2.9, sh.z - sh.halfD, sh.halfW, 2.9, 0.22);
  solid(sh.x, 2.9, sh.z + sh.halfD, sh.halfW, 2.9, 0.22);
  solid(sh.x - sh.halfW * 0.45, 4.62, sh.z, sh.halfW * 0.5, 0.12, sh.halfD);
  solid(sh.x + sh.halfW * 0.55, 4.62, sh.z, sh.halfW * 0.42, 0.12, sh.halfD);

  // crane mast, site cabin, pipe stack, sand heaps, barriers
  solid(CRANE.x, 12, CRANE.z, 0.9, 12, 0.9);
  for (const c of CABINS) solid(c.x, 1.65, c.z, 3.0, 1.65, 1.7);
  solid(PIPES.x, 1.1, PIPES.z, 2.9, 1.1, 1.5);
  for (const h of HEAPS) solid(h.x, 0.55, h.z, 2.3, 0.55, 2.3);
  for (const b of BARRIERS) solid(b.x, 0.6, b.z, 1.2, 0.6, 0.3);

  return out;
}

// --- layout ------------------------------------------------------------------

// the first scaffold used to stand at (108, 9): its legs and the planks leaning
// on them filled the view through the new gate mouth, so it moved south of the
// lane. The entrance has to read as an open way in, not as a boarded-off corner.
const SCAFFOLDS = [
  [108, -10],
  [117.5, -8],
  [127, 9],
];
const SHELL = { x: 126, z: -17, halfW: 4.6, halfD: 4.0 };
const CRANE = { x: 113, z: 19 };
const CABINS = [
  { x: 103.4, z: 18 },
  { x: 103.4, z: 12.4 },
];
const PIPES = { x: 123, z: -22.5 };
const HEAPS = [
  { x: 109.5, z: -2 },
  { x: 119.5, z: 3 },
  { x: 124, z: -20 },
];
// the two barrier rails sit either side of the gate mouth, never in it
const BARRIERS = [
  { x: 101.6, z: 0.4 },
  { x: 101.6, z: 10.4 },
];

// --- the build ---------------------------------------------------------------

export function buildConstructionSite(scene) {
  const B = makeBin();
  const S = SITE;

  // ---- the yard floor: a concrete apron with expansion joints, a dirt border
  B.box(S.x1 - S.x0, 0.12, S.z1 - S.z0, (S.x0 + S.x1) / 2, 0, (S.z0 + S.z1) / 2, COL.slab);
  for (let gx = S.x0 + 6; gx < S.x1; gx += 6) {
    B.box(0.12, 0.02, S.z1 - S.z0 - 0.4, gx, 0.065, (S.z0 + S.z1) / 2, COL.slabLine);
  }
  for (let gz = S.z0 + 6; gz < S.z1; gz += 6) {
    B.box(S.x1 - S.x0 - 0.4, 0.02, 0.12, (S.x0 + S.x1) / 2, 0.065, gz, COL.slabLine);
  }
  // a dirt strip just inside the hoarding, so the yard does not read as a car park
  for (const s of [-1, 1]) {
    B.box(S.x1 - S.x0 - 1.2, 0.06, 2.6, (S.x0 + S.x1) / 2, 0.05, s > 0 ? S.z1 - 1.5 : S.z0 + 1.5, COL.sand);
  }

  // ---- the hoarding: plywood panels, steel posts, a hazard band on top
  const hoard = (cx, cz, len, along) => {
    const w = along === 'x' ? len : 0.18;
    const d = along === 'x' ? 0.18 : len;
    B.box(w, 2.6, d, cx, 1.35, cz, COL.ply);
    B.box(w + 0.02, 0.26, d + 0.02, cx, 2.72, cz, COL.hazard);
    // posts every 2.4 m, on the yard side of the panel
    const n = Math.max(2, Math.round(len / 2.4));
    for (let i = 0; i <= n; i += 1) {
      const t = -len / 2 + (len * i) / n;
      B.box(0.16, 2.9, 0.16, cx + (along === 'x' ? t : 0), 1.45, cz + (along === 'x' ? 0 : t), COL.steel);
    }
  };
  hoard(S.x1 - 0.1, (S.z0 + S.z1) / 2, S.z1 - S.z0, 'z');
  hoard((S.x0 + S.x1) / 2, S.z1 - 0.1, S.x1 - S.x0, 'x');
  hoard((S.x0 + S.x1) / 2, S.z0 + 0.1, S.x1 - S.x0, 'x');
  // the west run stops either side of the gate mouth
  hoard(S.x0 + 0.1, (S.z0 + mouthZ0) / 2, mouthZ0 - S.z0, 'z');
  hoard(S.x0 + 0.1, (mouthZ1 + S.z1) / 2, S.z1 - mouthZ1, 'z');

  /* ---- the entrance -------------------------------------------------------
     Four posts' worth of steel and a proper mouth: two gate posts with a header
     beam and a sign over it, the leaves swung back inside, a concrete approach
     with painted chevrons, water barriers on the shoulders and a board of stock
     either side. The opening itself stays clear, so the player can roll in. */
  const gx = S.x0 + 0.1;
  for (const pz of [mouthZ0, mouthZ1]) {
    // footing, post, and two hazard bands up the post
    B.box(0.62, 0.22, 0.62, gx, 0.11, pz, COL.concrete);
    B.box(0.34, 3.5, 0.34, gx, 1.86, pz, COL.steel);
    B.box(0.4, 0.42, 0.4, gx, 0.52, pz, COL.hazard);
    B.box(0.4, 0.24, 0.4, gx, 1.32, pz, COL.hazard);
    // a work lamp on the yard side of the post, over the mouth
    B.box(0.3, 0.18, 0.24, gx + 0.34, 3.42, pz + (pz > S.gateZ ? -0.34 : 0.34), COL.hazard);
  }
  // header beam across the mouth, with a hazard lip on top
  B.box(0.34, 0.34, S.gateW + 1.0, gx, 3.72, S.gateZ, COL.steel);
  B.box(0.42, 0.12, S.gateW + 1.1, gx, 3.95, S.gateZ, COL.hazard);

  // the leaves: each hinged on a post and swung back into the yard, so the
  // opening is never closed. Frame, mesh, hazard band top and bottom.
  const leafLen = S.gateW / 2 - 0.16;
  const swing = 1.22;
  for (const s of [-1, 1]) {
    const hz = s > 0 ? mouthZ1 : mouthZ0;
    const dx = Math.sin(swing);
    const dz = -s * Math.cos(swing);
    const cx = gx + 0.22 + (dx * leafLen) / 2;
    const cz = hz + (dz * leafLen) / 2;
    const ry = s > 0 ? Math.PI - swing : swing;
    B.box(0.1, 2.25, leafLen, cx, 1.4, cz, COL.darkWood, { ry });
    B.box(0.13, 0.22, leafLen, cx, 2.58, cz, COL.hazard, { ry });
    B.box(0.13, 0.2, leafLen, cx, 0.28, cz, COL.hazard, { ry });
    B.box(0.14, 0.14, leafLen, cx, 1.4, cz, COL.steel, { ry });
    // the two stiles and a diagonal, so the leaf reads as a real gate
    for (const t of [-1, 1]) {
      B.box(0.16, 2.35, 0.16, cx + Math.sin(ry) * t * leafLen * 0.46, 1.42, cz + Math.cos(ry) * t * leafLen * 0.46, COL.steel);
    }
  }

  // the approach: a concrete apron with painted chevrons pointing in, so the
  // way to the gate is obvious from the plaza
  B.box(7.2, 0.03, S.gateW - 0.4, S.x0 - 3.6, 0.02, S.gateZ, COL.slab);
  for (let i = 0; i < 4; i += 1) {
    for (const s of [-1, 1]) {
      B.box(0.5, 0.02, 1.9, S.x0 - 1.6 - i * 1.5, 0.045, S.gateZ + s * 1.05, COL.hazard, { ry: s * 0.32 });
    }
  }
  // a shallow steel ramp plate over the lip of the yard slab
  B.box(0.9, 0.06, S.gateW - 0.3, S.x0 - 0.3, 0.03, S.gateZ, COL.steel);

  // water-filled barriers on the two shoulders, clear of the opening
  for (const s of [-1, 1]) {
    const bz = s > 0 ? mouthZ1 + 1.15 : mouthZ0 - 1.15;
    B.box(1.9, 0.95, 0.5, 98.4, 0.5, bz, 0xa8382c);
    B.box(1.94, 0.16, 0.54, 98.4, 0.96, bz, COL.cream);
    B.box(0.5, 0.06, 0.56, 98.4, 1.05, bz, COL.hazard);
  }
  // stock on the approach shoulders: block pallet one side, pipe bundle the other
  for (let i = 0; i < 3; i += 1) {
    B.box(1.3, 0.24, 1.0, 98.6, 0.17 + i * 0.26, mouthZ0 - 5.6, COL.brick);
    B.box(1.36, 0.06, 1.06, 98.6, 0.06 + i * 0.26, mouthZ0 - 5.6, COL.wood);
  }
  for (let i = 0; i < 3; i += 1) {
    B.cyl(0.34, 3.4, 98.6, 0.4 + i * 0.66, mouthZ1 + 5.2 + (i - 1) * 0.09, COL.pipe, 'z');
  }

  // cones down both sides of the approach lane
  for (let i = 0; i < 4; i += 1) {
    for (const s of [-1, 1]) {
      B.box(0.46, 0.06, 0.46, S.x0 - 7.5 + i * 2.1, 0.03, S.gateZ + s * 3.0, 0x2b2b2b);
      B.cone(0.24, 0.72, S.x0 - 7.5 + i * 2.1, 0.4, S.gateZ + s * 3.0, 0xe0612c);
      B.box(0.26, 0.1, 0.26, S.x0 - 7.5 + i * 2.1, 0.5, S.gateZ + s * 3.0, COL.cream);
    }
  }

  // ---- three timber scaffolds: legs, ledgers, decks, toe boards, braces
  for (const [tx, tz] of SCAFFOLDS) {
    for (const dx of [-1, 1]) {
      for (const dz of [-1, 1]) {
        B.box(0.2, 8.5, 0.2, tx + dx * 2.35, 4.25, tz + dz * 1.05, COL.wood);
      }
    }
    for (let i = 1; i <= 3; i += 1) {
      const y = i * 2.8;
      B.box(5.0, 0.16, 2.5, tx, y, tz, COL.wood);
      B.box(5.0, 0.05, 2.5, tx, y + 0.11, tz, COL.darkWood);
      for (const dz of [-1, 1]) {
        B.box(5.0, 0.14, 0.1, tx, y + 0.55, tz + dz * 1.2, COL.wood);
        B.box(5.0, 0.14, 0.1, tx, y + 1.05, tz + dz * 1.2, COL.wood);
        for (let k = -2; k <= 2; k += 1) {
          B.box(0.1, 1.05, 0.1, tx + k * 1.2, y + 0.55, tz + dz * 1.2, COL.wood);
        }
      }
      // a diagonal brace on the street face of every lift
      B.box(3.0, 0.13, 0.13, tx, y - 1.35, tz + 1.22, COL.darkWood, { rz: 0.72 });
    }
    // timber planks leaning against the legs: the yard's stock, in use
    for (let k = 0; k < 3; k += 1) {
      B.box(0.12, 4.6, 1.4, tx - 2.6 - k * 0.22, 2.1, tz - 1.9, COL.wood, { rz: 0.22 });
    }
  }

  // ---- the half-built shell: brick walls, a poured slab, rebar waiting
  const sh = SHELL;
  B.box(0.45, 5.8, sh.halfD * 2, sh.x + sh.halfW, 2.9, sh.z, COL.brick);
  for (const s of [-1, 1]) {
    B.box(sh.halfW * 2, 5.8, 0.45, sh.x, 2.9, sh.z + s * sh.halfD, COL.brick);
    // a window opening: two piers with a timber lintel
    for (const dx of [-1, 1]) {
      B.box(sh.halfW * 0.9, 2.2, 0.5, sh.x + dx * sh.halfW * 0.5, 4.7, sh.z + s * sh.halfD, COL.brick);
    }
    B.box(sh.halfW * 2.02, 0.24, 0.55, sh.x, 3.5, sh.z + s * sh.halfD, COL.wood);
  }
  B.box(sh.halfW * 2, 0.24, sh.halfD * 2, sh.x, 4.6, sh.z, COL.concrete);
  B.box(sh.halfW * 0.9, 0.24, sh.halfD * 2, sh.x - sh.halfW * 0.5, 6.0, sh.z, COL.concrete);
  for (let k = -3; k <= 3; k += 1) {
    B.box(0.06, 1.1, 0.06, sh.x + sh.halfW + 0.05, 6.35, sh.z + k * 1.1, COL.rust);
    B.box(0.06, 1.1, 0.06, sh.x + k * 1.2, 6.15, sh.z - sh.halfD - 0.1, COL.rust);
  }
  // block stacks and a cement mixer's leavings by the shell
  for (let i = 0; i < 3; i += 1) {
    B.box(1.2, 0.5 * (i + 1), 0.9, sh.x - 1.5, 0.25 * (i + 1) + 0.05, sh.z + sh.halfD + 1.4, COL.concrete);
  }
  // a timber formwork frame standing against the front wall
  B.box(3.4, 0.18, 1.6, sh.x - 2.0, 1.9, sh.z + sh.halfD + 2.4, COL.wood, { rz: 0.18 });

  // ---- the tower crane: lattice mast, jib, counter-jib, hook block
  B.box(2.0, 0.5, 2.0, CRANE.x, 0.3, CRANE.z, COL.concrete);
  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      B.box(0.18, 24, 0.18, CRANE.x + dx * 0.75, 12.25, CRANE.z + dz * 0.75, COL.steel);
    }
  }
  for (let y = 2; y < 24; y += 2) {
    for (const dz of [-1, 1]) B.box(1.7, 0.1, 0.1, CRANE.x, y, CRANE.z + dz * 0.75, COL.steel);
    for (const dx of [-1, 1]) B.box(0.1, 0.1, 1.7, CRANE.x + dx * 0.75, y, CRANE.z, COL.steel);
    B.box(2.1, 0.08, 0.08, CRANE.x, y + 0.9, CRANE.z, COL.steel, { rz: 0.62 });
  }
  // the slewing platform and the operator's cab
  B.box(2.4, 0.5, 2.4, CRANE.x, 24.4, CRANE.z, COL.steel);
  B.box(1.6, 1.7, 1.6, CRANE.x + 1.7, 25.4, CRANE.z, COL.orange);
  B.box(1.5, 0.7, 1.4, CRANE.x + 1.75, 26.1, CRANE.z, COL.steel);
  // the jib (west, over the yard) and the counter-jib with its weights
  for (const s of [-1, 1]) B.box(17, 0.5, 0.22, CRANE.x - 8.5, 25.1, CRANE.z + s * 0.6, COL.steel);
  // the trolley the hook runs from, and the rope down to the block
  B.box(1.1, 0.3, 2.2, CRANE.x - 12, 24.8, CRANE.z, COL.darkWood);
  for (let i = 0; i < 9; i += 1) {
    B.box(0.1, 0.5, 1.3, CRANE.x - 1 - i * 2, 24.9, CRANE.z, COL.steel);
    B.box(1.9, 0.1, 0.1, CRANE.x - 1.9 - i * 2, 24.7, CRANE.z, COL.steel);
  }
  B.box(6, 0.3, 0.5, CRANE.x + 4.2, 25.1, CRANE.z, COL.steel);
  B.box(1.5, 1.1, 1.8, CRANE.x + 5.6, 24.7, CRANE.z, COL.concrete);
  // hook block on its cable, hanging over the middle of the yard
  B.box(0.08, 14, 0.08, CRANE.x - 12, 18, CRANE.z, COL.steel);
  B.box(1.0, 1.1, 0.8, CRANE.x - 12, 10.4, CRANE.z, COL.orange);
  B.box(1.2, 0.2, 0.3, CRANE.x - 12, 11.15, CRANE.z, COL.steel);

  // ---- site cabins: two storeys of portacabin with a stair between them
  for (const c of CABINS) {
    B.box(6.0, 2.7, 3.4, c.x, 1.4, c.z, COL.cream);
    B.box(6.1, 0.2, 3.5, c.x, 2.85, c.z, COL.steel);
    B.box(6.2, 0.3, 3.6, c.x, 0.2, c.z, COL.steel);
    B.box(0.9, 2.0, 0.12, c.x + 2.2, 1.2, c.z + 1.72, COL.darkWood);
    for (const dx of [-1.4, 0, 1.4]) B.box(0.9, 0.8, 0.1, c.x + dx, 1.9, c.z + 1.73, COL.steel);
  }
  B.box(1.2, 4.6, 3.2, 106.6, 2.4, 15.2, COL.steel);
  B.box(1.4, 0.16, 3.2, 106.6, 4.7, 15.2, COL.wood);

  // ---- sand heaps, a pipe stack, wheelbarrows' worth of clutter
  for (const h of HEAPS) {
    B.cone(2.6, 1.5, h.x, 0.72, h.z, COL.sand);
    B.cone(2.2, 0.9, h.x + 2.4, 0.45, h.z + 1.6, COL.sand);
  }
  for (let row = 0; row < 3; row += 1) {
    for (let i = 0; i < 3 - (row === 2 ? 1 : 0); i += 1) {
      const rad = 0.62;
      B.cyl(rad, 5.6, PIPES.x, 0.68 + row * 1.15, PIPES.z + (i - 1) * 1.35, COL.pipe, 'x');
    }
  }
  // steel reinforcement bundles and pallets of bricks
  for (let i = 0; i < 4; i += 1) {
    B.box(5.2, 0.16, 0.5, 118 + i * 1.0, 0.28, -21 - i * 0.6, COL.rust, { ry: 0.12 });
  }
  for (let i = 0; i < 5; i += 1) {
    B.box(1.2, 0.55, 1.0, 115 + i * 1.5, 0.34, 21.4, COL.brick);
    B.box(1.25, 0.06, 1.05, 115 + i * 1.5, 0.1, 21.4, COL.wood);
  }

  // ---- barriers by the gate, and yard lights on tall poles
  for (const b of BARRIERS) {
    B.box(2.3, 0.1, 0.12, b.x, 0.95, b.z, COL.hazard);
    B.box(2.3, 0.1, 0.12, b.x, 0.55, b.z, COL.hazard);
    for (const s of [-1, 1]) {
      B.box(0.1, 1.15, 0.1, b.x + s * 1.0, 0.6, b.z, COL.steel);
      B.box(0.1, 0.1, 0.7, b.x + s * 1.0, 0.05, b.z, COL.steel);
    }
  }
  for (const [lx, lz] of [[106, -22], [124, 22], [133, 2], [110, 22]]) {
    B.box(0.16, 7.5, 0.16, lx, 3.8, lz, COL.steel);
    B.box(1.1, 0.16, 0.5, lx, 7.6, lz, COL.steel);
    B.box(0.8, 0.3, 0.36, lx, 7.4, lz, COL.hazard);
  }

  // ---- a working bench by the crane: a timber table with a saw on it, and a
  // formwork stack beside it, because a yard is a place where things get made
  B.box(4.0, 0.16, 1.4, 111.0, 0.95, 15.2, COL.wood);
  for (const [dx, dz] of [[-1.8, -0.55], [1.8, -0.55], [-1.8, 0.55], [1.8, 0.55]]) {
    B.box(0.16, 0.95, 0.16, 111.0 + dx, 0.47, 15.2 + dz, COL.darkWood);
  }
  B.box(1.5, 0.5, 0.9, 111.6, 1.3, 15.2, COL.steel);
  B.cyl(0.34, 0.06, 111.6, 1.58, 15.2, COL.rust, 'y');
  for (let i = 0; i < 5; i += 1) {
    B.box(0.1, 2.2, 1.3, 108.2 + i * 0.24, 1.15, 17.4, COL.wood, { rx: 0.1 });
  }
  // stacked formwork panels against the shell, and a pile of props under them
  for (let i = 0; i < 4; i += 1) {
    B.box(2.4, 0.12, 1.2, 124.0, 0.35 + i * 0.14, -10.6, COL.ply, { rx: 0.03 });
  }
  for (let i = 0; i < 6; i += 1) {
    B.box(0.14, 1.6, 0.14, 121.4 + i * 0.5, 0.85, -9.2, COL.wood, { rz: 0.12 });
  }

  // ---- the signs: painted boards, so the sector announces itself
  if (typeof document !== 'undefined') {
    const paintBoard = (w, h, worldW, draw) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      draw(ctx, w, h);
      const tex = new THREE.CanvasTexture(canvas);
      // painted signs are sRGB, like every other colour map in the city
      if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(worldW, (worldW * h) / w),
        new THREE.MeshLambertMaterial({ map: tex })
      );
      mesh.castShadow = false;
      mesh.rotation.y = -Math.PI / 2; // faces the street
      return mesh;
    };
    const hang = (mesh, x, y, z) => {
      if (!mesh) return;
      mesh.position.set(x, y, z);
      scene.add(mesh);
    };

    // the banner over the mouth
    hang(paintBoard(1024, 128, 7.4, (g, w, h) => {
      g.fillStyle = '#d9a81e';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1c1712';
      g.fillRect(0, 0, w, 9);
      g.fillRect(0, h - 9, w, h);
      g.font = 'bold 74px Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('SITE ENTRANCE', w / 2, h / 2 - 6);
      g.font = 'bold 26px Arial, sans-serif';
      g.fillText('OUCH CONSTRUCTION CO.  ·  KEEP THE GATE CLEAR', w / 2, h - 28);
    }), S.x0 - 0.14, 4.42, S.gateZ);
    // the stubs that hold the banner up off the header beam
    for (const s of [-1, 1]) B.box(0.12, 0.62, 0.12, S.x0 + 0.02, 4.18, S.gateZ + s * 3.3, COL.steel);

    // DANGER board on the hoarding south of the mouth
    hang(paintBoard(512, 384, 2.0, (g, w, h) => {
      g.fillStyle = '#f2ede1';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#b3281c';
      g.fillRect(0, 0, w, 96);
      g.fillStyle = '#f2ede1';
      g.font = 'bold 66px Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('DANGER', w / 2, 50);
      g.fillStyle = '#1c1712';
      g.font = 'bold 44px Arial, sans-serif';
      g.fillText('CONSTRUCTION SITE', w / 2, 160);
      g.font = 'bold 30px Arial, sans-serif';
      g.fillText('AUTHORISED PERSONNEL ONLY', w / 2, 216);
      g.fillStyle = '#b3281c';
      g.fillRect(0, h - 92, w, 92);
      g.fillStyle = '#f2ede1';
      g.font = 'bold 34px Arial, sans-serif';
      g.fillText('HARD HATS MUST BE WORN', w / 2, h - 46);
    }), S.x0 + 0.02, 1.85, mouthZ0 - 2.6);

    // PPE board north of the mouth
    hang(paintBoard(512, 384, 2.0, (g, w, h) => {
      g.fillStyle = '#d9a81e';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1c1712';
      g.font = 'bold 58px Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('SITE RULES', w / 2, 58);
      g.font = 'bold 40px Arial, sans-serif';
      g.fillText('HARD HAT', w / 2, 150);
      g.fillText('HI-VIS VEST', w / 2, 210);
      g.fillText('SAFETY BOOTS', w / 2, 270);
      g.font = 'bold 28px Arial, sans-serif';
      g.fillText('NO PPE  ·  NO ENTRY', w / 2, 332);
    }), S.x0 + 0.02, 1.85, mouthZ1 + 2.0);

    // a free-standing board beside the approach lane, pointing the way in
    hang(paintBoard(512, 256, 1.9, (g, w, h) => {
      g.fillStyle = '#f2ede1';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1f4d2f';
      g.fillRect(0, 0, w, 62);
      g.fillStyle = '#f2ede1';
      g.font = 'bold 40px Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('SITE ACCESS', w / 2, 32);
      g.fillStyle = '#1c1712';
      g.font = 'bold 34px Arial, sans-serif';
      g.fillText('DELIVERIES  ·  PLANT', w / 2, 120);
      g.fillStyle = '#b3281c';
      g.beginPath();
      g.moveTo(w / 2 - 120, 186);
      g.lineTo(w / 2 + 40, 186);
      g.lineTo(w / 2 + 40, 156);
      g.lineTo(w / 2 + 150, 200);
      g.lineTo(w / 2 + 40, 244);
      g.lineTo(w / 2 + 40, 214);
      g.lineTo(w / 2 - 120, 214);
      g.closePath();
      g.fill();
    }), S.x0 - 4.6, 2.15, S.gateZ - 3.1);
    // its two legs, planted on the apron
    for (const s of [-1, 1]) B.box(0.12, 2.7, 0.12, S.x0 - 4.6, 1.3, S.gateZ - 3.1 + s * 0.85, COL.steel);
  }

  // ---- bake it down to one mesh per colour
  const group = new THREE.Group();
  group.name = 'constructionSite';
  for (const [color, geos] of B.geos) {
    const mat = new THREE.MeshLambertMaterial({ color });
    const mesh = mergeParts(geos, mat);
    if (mesh) group.add(mesh);
  }
  scene.add(group);
  return group;
}
