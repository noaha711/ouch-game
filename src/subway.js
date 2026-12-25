// OUCH STREET station: an elevated line that runs the whole length of the block,
// from a tunnel mouth at the west end to a tunnel mouth at the east end. The
// train is a three-car electric unit: it comes out of one tunnel, runs the
// viaduct past the station, and disappears into the other. It never pops in or
// out of the world: a carriage fades into the dark of the bore before it is
// recycled, and the service waits in the tunnel while the world carries on.
// Hit it hard enough and the carriages come off the rails.
import * as THREE from 'three';
import { CROSS } from './level.js';
import { mergeStatic, mergeColored } from './merge.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => clamp(v, 0, 1);

// Same collision layers the street traffic uses: the train meets the flyer and
// the world, never the loose props, so it cannot bulldoze the level every lap.
const TRAIN_GROUP = 0x00040002;
const WORLD_GROUP = 0x00010007;

/**
 * Where the line runs. Everything below is authored from these numbers: the
 * deck, the rails, the station, the two portals and the train itself.
 */
export const SUBWAY = {
  z: 10.75,          // centre of the track, over the right-hand pavement edge
  deckY: 4.05,       // underside of the viaduct deck
  deckZ: 10.2,       // deck centre: shifted street-ward so it clears the shopfronts
  deckHalfW: 2.3,
  railTop: 4.75,     // running surface
  platformW: 1.4,    // platform on the street side of the track
  street: -1,        // which way the road lies from the track
  x0: 2,             // west tunnel mouth, past the rig so it is not overhead
  x1: 92,            // east tunnel mouth, past the plaza at the end of the block
  bore: 14,          // how far the covered way runs behind each mouth
  fade: 5.0,         // a carriage is gone this far inside the bore
  mouthHalf: 2.2,    // half width of the arch opening
  springY: 7.45,     // where the arch starts to curve
  station: { x0: 12.5, x1: 27.5 },
  speed: 11.5,       // m/s: a real metro pace, quick enough to matter
  cars: 3,
  carLen: 13.2,
  carGap: 0.62,
  carHalfW: 1.35,
  carH: 3.05,        // body height above the floor
  cap: 0.16,         // how far the roof pod stands above the crown
  floor: 5.85,       // car floor: level with the platform, railTop + 1.1
  dwell: 3.0,        // seconds the service is out of sight in the tunnels
  derailSpeed: 5.5,  // how hard the body has to arrive to rip it off the rails
};

// Derived once so the shell, the collider and the test all agree.
export const CAR = {
  len: SUBWAY.carLen,
  halfLen: SUBWAY.carLen / 2,
  halfW: SUBWAY.carHalfW,
  floor: SUBWAY.floor,
  crown: SUBWAY.floor + SUBWAY.carH,          // the curved roof itself
  roof: SUBWAY.floor + SUBWAY.carH + SUBWAY.cap, // and the pod standing on it
  bottom: SUBWAY.railTop + 0.55,   // underframe skirt
};
CAR.height = CAR.roof - CAR.bottom;
CAR.centreY = (CAR.bottom + CAR.roof) / 2;

// How the train comes apart. A hit above the derail speed sheds parts; a harder
// one takes the struck carriage down to these pieces: the underframe, both body
// sides, the livery bands, the roof halves and pod, the doors, the end walls, two
// bogies and four wheels. Every piece is one Rapier body, so 18 per carriage is
// the ceiling and a whole consist wrecks into 54 bodies at most.
const WRECK = {
  cream: 0xe9e2cf,
  red: 0xc0392b,
  dark: 0x2b3036,
  roof: 0xdad3c2,
  pod: 0xbfb8a6,
  door: 0xdfd8c4,
  wheel: 0x5b6167,
  frame: 0x2a2f35,
  shedSpeed: 9.0,     // m/s: the struck carriage loses its loose parts
  wreckSpeed: 11.5,   // m/s: ...and then comes apart
  wreckAllSpeed: 15.0, // m/s: the carriage next to it goes too
};
const WRECK_GEO = new THREE.BoxGeometry(1, 1, 1);

const MAT = new Map();
function lam(color) {
  if (!MAT.has(color)) MAT.set(color, new THREE.MeshLambertMaterial({ color }));
  return MAT.get(color);
}
const UMAT = new Map();
/** Unlit paint: tunnel lamps, headlights, lit windows. */
function glow(color, key = color) {
  if (!UMAT.has(key)) UMAT.set(key, new THREE.MeshBasicMaterial({ color }));
  return UMAT.get(key);
}

function box(parent, color, pos, scale, rot = null, material = null) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material || lam(color));
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cyl(parent, color, pos, scale, rot = null) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12), lam(color));
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** A plane that hangs in the world; kept out of the static merge when it moves. */
function plane(parent, material, w, h, pos, rotY = 0) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.y = rotY;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
  return mesh;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function textureOf(c) {
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The station name board, drawn once and used on the canopy, portals and car. */
let signTex = null;
function signTexture() {
  if (typeof document === 'undefined') return null;
  if (signTex) return signTex;
  const c = canvas(256, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#12324a';
  g.fillRect(0, 0, 256, 64);
  g.strokeStyle = '#e9e3d2';
  g.lineWidth = 3;
  g.strokeRect(3, 3, 250, 58);
  g.fillStyle = '#f4efe0';
  g.font = 'bold 27px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('OUCH  STREET', 128, 26);
  g.fillStyle = '#e0a63c';
  g.font = 'bold 13px Arial, Helvetica, sans-serif';
  g.fillText('DOWNTOWN  LINE', 128, 50);
  signTex = textureOf(c);
  return signTex;
}

/** The destination blind on the cab front: the far terminus is the plaza. */
let destTex = null;
function destinationTexture() {
  if (typeof document === 'undefined') return null;
  if (destTex) return destTex;
  const c = canvas(256, 48);
  const g = c.getContext('2d');
  g.fillStyle = '#101619';
  g.fillRect(0, 0, 256, 48);
  g.fillStyle = '#ffd98a';
  g.font = 'bold 24px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('OUCH  STREET', 128, 25);
  destTex = textureOf(c);
  return destTex;
}

/**
 * The platform departure board. `due` lights up while the service is in the
 * station, so the board answers the train instead of sitting there inert.
 */
function departureTexture(due) {
  if (typeof document === 'undefined') return null;
  const c = canvas(256, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#0c1113';
  g.fillRect(0, 0, 256, 64);
  g.strokeStyle = '#2b353a';
  g.lineWidth = 4;
  g.strokeRect(2, 2, 252, 60);
  g.fillStyle = due ? '#ffcf6b' : '#4d7a63';
  g.font = 'bold 15px Arial, Helvetica, sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(due ? 'TRAIN ARRIVING' : 'NEXT TRAIN', 16, 24);
  g.fillStyle = due ? '#fff0c4' : '#7fa08f';
  g.font = 'bold 12px Arial, Helvetica, sans-serif';
  g.fillText(due ? 'STAND BACK' : 'DOWNTOWN LINE', 16, 46);
  g.fillStyle = due ? '#ff9d3c' : '#2c4a3c';
  g.beginPath();
  g.arc(222, 32, 11, 0, Math.PI * 2);
  g.fill();
  return textureOf(c);
}

/** Brick for the tunnel's closed gable ends. The two ends used to be plain
 *  brown boxes, so the west end (right beside the sling) read as a blank wall.
 *  This gives the masonry courses, soot and a few repairs; no document in the
 *  headless tests falls back to the original flat colour. */
let gableMat = null;
function gableMaterial() {
  if (gableMat) return gableMat;
  if (typeof document === 'undefined') {
    gableMat = new THREE.MeshLambertMaterial({ color: 0x6d5b4a });
    gableMat.name = 'tunnel-gable-brick';
    return gableMat;
  }
  const c = canvas(512, 704);
  const g = c.getContext('2d');
  g.fillStyle = '#806b57';
  g.fillRect(0, 0, 512, 704);
  const r = (() => { let s = 1407; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; })();
  const bh = 26;
  const bw = 68;
  for (let row = 0; row < Math.ceil(704 / bh); row += 1) {
    const off = (row % 2) * (bw / 2);
    for (let col = -1; col < Math.ceil(512 / bw) + 1; col += 1) {
      const x = col * bw + off;
      const y = row * bh;
      const tone = 0.86 + r() * 0.24;
      g.fillStyle = `rgb(${Math.round(128 * tone)},${Math.round(107 * tone)},${Math.round(87 * tone)})`;
      g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
      if (r() < 0.13) {
        g.fillStyle = 'rgba(52,42,35,0.22)';
        g.fillRect(x + 4, y + 4, bw - 8, bh - 8);
      }
    }
  }
  // mortar joints
  g.strokeStyle = 'rgba(178,160,139,0.42)';
  g.lineWidth = 2;
  for (let y = 0; y <= 704; y += bh) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
  }
  for (let row = 0; row < Math.ceil(704 / bh); row += 1) {
    const off = (row % 2) * (bw / 2);
    for (let x = -off; x <= 512; x += bw) {
      g.beginPath(); g.moveTo(x, row * bh); g.lineTo(x, row * bh + bh); g.stroke();
    }
  }
  // soot running down from the cornice and rising off the track
  const top = g.createLinearGradient(0, 0, 0, 130);
  top.addColorStop(0, 'rgba(36,31,27,0.55)');
  top.addColorStop(1, 'rgba(36,31,27,0)');
  g.fillStyle = top;
  g.fillRect(0, 0, 512, 130);
  const low = g.createLinearGradient(0, 704, 0, 560);
  low.addColorStop(0, 'rgba(30,27,24,0.5)');
  low.addColorStop(1, 'rgba(30,27,24,0)');
  g.fillStyle = low;
  g.fillRect(0, 560, 512, 144);
  for (let i = 0; i < 7; i += 1) {
    const x = 30 + r() * 450;
    const w = 8 + r() * 16;
    const h = 80 + r() * 170;
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(34,29,25,0.35)');
    gr.addColorStop(1, 'rgba(34,29,25,0)');
    g.fillStyle = gr;
    g.fillRect(x, 0, w, h);
  }
  gableMat = new THREE.MeshLambertMaterial({ map: textureOf(c), emissive: 0x2a2119, emissiveIntensity: 0.5 });
  gableMat.name = 'tunnel-gable-brick';
  return gableMat;
}

/**
 * The viaduct, the station and the two tunnels: solid, merged and collidable.
 * The body can land on the station deck, which is half the fun of putting it here.
 */
function buildStructure(scene, RAPIER, world) {
  const S = SUBWAY;
  const C = CAR;
  const root = new THREE.Group();
  const z = S.z;
  const x0 = S.x0;
  const x1 = S.x1;
  const bore = S.bore;
  const endW = x0 - bore;          // underside of the line: through both bores
  const endE = x1 + bore;
  const span = endE - endW;
  const mid = (endW + endE) / 2;
  const deckTop = S.deckY + 0.42;

  // --- deck: a slab with a kerb each side, cantilevered off the pavement row
  const dz = S.deckZ;
  box(root, 0x8d8579, [mid, S.deckY + 0.21, dz], [span, 0.42, S.deckHalfW * 2]);
  for (const side of [-1, 1]) {
    box(root, 0x6f6a61, [mid, deckTop + 0.14, dz + side * (S.deckHalfW - 0.12)], [span, 0.28, 0.24]);
  }
  // under-deck ribs, so it reads as a built thing from beneath
  for (let x = endW + 1.6; x < endE; x += 3.2) {
    box(root, 0x726c62, [x, S.deckY - 0.1, dz], [0.3, 0.34, S.deckHalfW * 2 - 0.4]);
  }
  // a heavier edge beam on the street side, where the platform hangs off it
  box(root, 0x5f5a52, [mid, S.deckY - 0.1, dz + S.deckHalfW - 0.1], [span, 0.36, 0.2]);

  // --- permanent way: a ballast bed, sleepers, two rails in three parts, a
  // third rail with its insulators and a cable trough down the far edge
  box(root, 0x4a4741, [mid, deckTop + 0.05, z], [span, 0.12, 3.5]);
  const railY = S.railTop;
  for (let x = endW + 0.4; x < endE; x += 0.64) {
    box(root, 0x5a4b3c, [x, deckTop + 0.10, z], [0.24, 0.16, 2.5]);
    // a fastening plate at each rail on every other sleeper
    if (Math.round((x - endW) / 0.64) % 2 === 0) {
      for (const side of [-1, 1]) {
        box(root, 0x3c3f44, [x, deckTop + 0.21, z + side * 0.72], [0.16, 0.05, 0.28]);
      }
    }
  }
  for (const side of [-1, 1]) {
    const rz = z + side * 0.72;
    box(root, 0x6e7278, [mid, railY - 0.125, rz], [span, 0.04, 0.24]);   // foot
    box(root, 0x8a8f96, [mid, railY - 0.07, rz], [span, 0.1, 0.08]);     // web
    box(root, 0xb2b7bd, [mid, railY - 0.025, rz], [span, 0.05, 0.13]);   // running head
  }
  // third rail on the far side, with a timber cover board over its top
  const trz = z + 1.12;
  box(root, 0x6a6f76, [mid, railY - 0.16, trz], [span, 0.1, 0.12]);
  for (let x = endW + 1; x < endE; x += 2.6) {
    box(root, 0xa79a80, [x, railY - 0.24, trz], [0.2, 0.12, 0.2]);
  }
  box(root, 0x5b5a4a, [mid, railY + 0.02, trz + 0.22], [span, 0.05, 0.3]);
  // cable trough along the far kerb, with a lid segment every couple of metres
  const troughZ = dz + S.deckHalfW - 0.5;
  box(root, 0x53514a, [mid, deckTop + 0.22, troughZ], [span, 0.36, 0.4]);
  for (let x = endW + 0.8; x < endE; x += 1.9) {
    box(root, 0x6b6860, [x, deckTop + 0.41, troughZ], [1.6, 0.05, 0.44]);
  }

  // --- columns on the pavement, braced back to the shopfront line. None in the
  // junction: the deck spans the side street on its own girder.
  const postBoxes = [];
  for (let x = endW + 2; x < endE - 1; x += 7.2) {
    if (x > CROSS.x0 - 1 && x < CROSS.x1 + 1) continue;
    const cz = z - S.street * 1.35;
    cyl(root, 0x5d5a54, [x, S.deckY / 2, cz], [0.26, S.deckY, 0.26]);
    postBoxes.push({ hx: 0.26, hy: S.deckY / 2, hz: 0.26, x, y: S.deckY / 2, z: cz });
    // capital and a cross brace, so the post reads as engineered ironwork
    box(root, 0x5d5a54, [x, S.deckY - 0.3, cz], [0.6, 0.26, 0.6]);
    box(root, 0x5d5a54, [x, S.deckY - 0.85, cz + 0.55], [0.34, 0.24, 1.5]);
    box(root, 0x4a4740, [x, 0.06, cz], [0.72, 0.12, 0.72]);
    // a lamp bracket under the deck: the street below is not a black slot
    box(root, 0x3f4348, [x, S.deckY - 0.22, cz - 0.9], [0.12, 0.12, 1.2]);
    box(root, 0xffe0a8, [x, S.deckY - 0.32, cz - 1.35], [0.26, 0.1, 0.26], null, glow(0xffe0a8));
  }

  // --- the station: a platform level with the car floor, a canopy, nameboards
  const st = S.station;
  const stMid = (st.x0 + st.x1) / 2;
  const stLen = st.x1 - st.x0;
  const side = S.street;
  const platformY = C.floor;
  const pz = z + side * (C.halfW + S.platformW / 2 + 0.06);
  const ph = platformY - deckTop;
  // the platform is a block, not a plank: the step up from the deck is real
  box(root, 0x9a938a, [stMid, deckTop + ph / 2, pz], [stLen, ph, S.platformW]);
  box(root, 0xb5ada0, [stMid, platformY - 0.03, pz], [stLen, 0.06, S.platformW]);
  // a pale coping, then the tactile strip along the car edge
  box(root, 0xd8cfae, [stMid, platformY + 0.015, pz + side * (S.platformW / 2 - 0.14)], [stLen, 0.03, 0.2]);
  box(root, 0xe0bd52, [stMid, platformY + 0.02, pz - side * (S.platformW / 2 - 0.16)], [stLen, 0.03, 0.26]);
  // safety rail along the road side of the platform
  box(root, 0x3d5a44, [stMid, platformY + 1.0, pz + side * (S.platformW / 2 - 0.08)], [stLen, 0.06, 0.06]);
  for (let x = st.x0 + 0.4; x <= st.x1; x += 1.6) {
    box(root, 0x3d5a44, [x, platformY + 0.5, pz + side * (S.platformW / 2 - 0.08)], [0.07, 1.0, 0.07]);
  }
  // canopy: a shallow roof on posts, high enough to clear the train roof
  const canopyY = C.roof + 0.95;
  box(root, 0x38505f, [stMid, canopyY, pz - 0.06], [stLen, 0.14, S.platformW + 0.34]);
  box(root, 0x2b3d49, [stMid, canopyY - 0.13, pz + side * (S.platformW / 2 + 0.12)], [stLen, 0.24, 0.14]);
  for (let x = st.x0 + 0.6; x <= st.x1 - 0.4; x += 3.4) {
    box(root, 0x5b5f66, [x, (platformY + canopyY) / 2, pz + side * (S.platformW / 2 - 0.22)], [0.14, canopyY - platformY, 0.14]);
    postBoxes.push({ hx: 0.14, hy: (canopyY - platformY) / 2, hz: 0.14, x, y: (platformY + canopyY) / 2, z: pz + side * (S.platformW / 2 - 0.22) });
  }
  // a warm strip under the canopy: the platform is lit, not just shaded
  box(root, 0xffe3b2, [stMid, canopyY - 0.11, pz - 0.2], [stLen - 1.2, 0.03, 0.3], null, glow(0xffe3b2));
  // benches, a bin and a ticket machine: somewhere for the crowd to wait
  for (const x of [st.x0 + 2.6, st.x1 - 2.6]) {
    box(root, 0x6d5138, [x, platformY + 0.46, pz + side * -0.3], [1.5, 0.09, 0.42]);
    box(root, 0x6d5138, [x, platformY + 0.7, pz + side * -0.5], [1.5, 0.4, 0.08]);
    for (const dx of [-0.55, 0.55]) {
      box(root, 0x43474d, [x + dx, platformY + 0.22, pz + side * -0.3], [0.08, 0.44, 0.36]);
    }
  }
  cyl(root, 0x3f4a44, [stMid, platformY + 0.4, pz + side * -0.5], [0.24, 0.8, 0.24]);
  box(root, 0x3d4a52, [st.x1 - 0.8, platformY + 0.62, pz + side * -0.44], [0.7, 1.24, 0.44]);
  box(root, 0x8fb7c4, [st.x1 - 0.8, platformY + 0.9, pz + side * -0.68], [0.46, 0.34, 0.03]);

  // the nameboards, hanging under the canopy and facing the street
  const signTex = signTexture();
  for (const x of [st.x0 + 3.2, st.x1 - 3.2]) {
    for (const back of [0, 1]) {
      const mat = back
        ? new THREE.MeshLambertMaterial({ color: 0x12324a })
        : signTex
          ? new THREE.MeshBasicMaterial({ map: signTex })
          : new THREE.MeshLambertMaterial({ color: 0x12324a });
      plane(root, mat, 3.2, 0.8, [x, platformY + 3.45, pz + (back ? 0.09 : 0.11)], back ? 0 : Math.PI);
    }
  }

  // --- the two tunnels: a faced portal, a lined bore and a solid cover over it,
  // so the line leaves the block inside masonry and comes back out of it
  const openHalf = S.mouthHalf;
  // the arch springs high enough that the curve clears the car roof at its
  // widest point, not just at the centre: 9.19 m over the car's 9.06 m shoulder
  const springY = S.springY;
  const crownY = springY + openHalf;
  const faceTop = crownY + 0.75;
  for (const dir of [-1, 1]) {
    const mouth = dir < 0 ? x0 : x1;
    const outward = dir;               // the way the tunnel runs, away from the street
    const fx = mouth + outward * 1.1;  // centre of the 2.2 m thick face
    const back = mouth + outward * bore;
    // the face: one arched plate of masonry with the mouth cut clean through it,
    // so the opening is a real arch and not a rectangle with blocks on it
    const shape = new THREE.Shape();
    shape.moveTo(-4.15, deckTop - 0.35);
    shape.lineTo(4.15, deckTop - 0.35);
    shape.lineTo(4.15, faceTop);
    shape.lineTo(-4.15, faceTop);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-openHalf, deckTop - 0.2);
    hole.lineTo(openHalf, deckTop - 0.2);
    hole.lineTo(openHalf, springY);
    hole.absarc(0, springY, openHalf, 0, Math.PI, false);
    hole.lineTo(-openHalf, deckTop - 0.2);
    shape.holes.push(hole);
    const faceGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 2.2, bevelEnabled: false, curveSegments: 16,
    });
    faceGeo.rotateY(outward > 0 ? Math.PI / 2 : -Math.PI / 2);
    faceGeo.translate(mouth, 0, z);
    const faceMesh = new THREE.Mesh(faceGeo, new THREE.MeshLambertMaterial({ color: 0x6d5b4a }));
    faceMesh.castShadow = true;
    faceMesh.receiveShadow = true;
    root.add(faceMesh);
    // pilasters on the face, so the brickwork has some relief
    for (const s of [-1, 1]) {
      const outer = z + s * 4.15;
      box(root, 0x7f6a56, [mouth - outward * 0.1, (deckTop + faceTop - 0.5) / 2, outer - s * 0.3],
        [0.26, faceTop - deckTop - 0.5, 0.55]);
      // a stone plinth at the foot of each pilaster
      box(root, 0xa79c88, [mouth - outward * 0.12, deckTop + 0.3, outer - s * 0.3], [0.34, 0.6, 0.7]);
    }
    // the coping above the face
    box(root, 0xa79c88, [fx, faceTop + 0.14, z], [2.5, 0.28, 8.6]);
    box(root, 0x8b7f6c, [fx - outward * 0.1, faceTop - 0.32, z], [2.6, 0.24, 8.7]);
    // the arch ring: stone voussoirs round the mouth
    for (let i = 0; i < 9; i += 1) {
      const a = ((i + 0.5) / 9) * Math.PI;
      box(root, 0x9a9184,
        [mouth - outward * 0.12, springY + Math.sin(a) * (openHalf + 0.2), z - Math.cos(a) * (openHalf + 0.2)],
        [0.34, 0.46, 0.52], [a - Math.PI / 2, 0, 0]);
    }
    // keystone and two lamps over the mouth
    box(root, 0xb0a695, [mouth - outward * 0.14, springY + openHalf + 0.02, z], [0.4, 0.46, 0.44]);
    for (const s of [-1, 1]) {
      box(root, 0x2f3438, [mouth - outward * 0.16, springY + 0.35, z + s * 2.1], [0.14, 0.2, 0.3]);
      box(root, 0xffd79a, [mouth - outward * 0.16, springY + 0.33, z + s * 2.1], [0.1, 0.14, 0.24], null, glow(0xffd79a));
    }
    // the name over the mouth, so the line belongs to the block
    if (signTex) {
      plane(root, new THREE.MeshBasicMaterial({ map: signTex }), 3.4, 0.48,
        [mouth - outward * 0.22, crownY + 0.5, z], outward > 0 ? -Math.PI / 2 : Math.PI / 2);
    }

    // --- the covered way: a brick shed over the bore, with a pitched roof. It
    // hides the tunnel from above and reads as a building the line runs through,
    // not a giant plain box over the pavement.
    const coverY = crownY + 0.05;
    const wallTop = faceTop + 0.2;
    const shedCx = (mouth + back) / 2;
    const shedLen = bore + 0.4;
    for (const s of [-1, 1]) {
      const wz = z + s * (openHalf + 0.25);
      box(root, 0x6d5b4a, [shedCx, (deckTop + wallTop) / 2, wz], [shedLen, wallTop - deckTop, 0.5]);
      // band course, pilasters and soot: the wall is built, not extruded
      box(root, 0xa79c88, [shedCx, deckTop + 1.75, wz + s * 0.22], [shedLen, 0.18, 0.14]);
      for (let i = 0; i < 5; i += 1) {
        const px = mouth + outward * (1.6 + i * ((bore - 2) / 4));
        box(root, 0x7f6a56, [px, (deckTop + wallTop) / 2, wz + s * 0.28], [0.42, wallTop - deckTop - 0.3, 0.16]);
      }
      // a row of high windows, mostly dark, one or two with a lamp behind
      for (let i = 0; i < 4; i += 1) {
        const px = mouth + outward * (3.2 + i * ((bore - 4) / 3));
        box(root, 0x2a3339, [px, wallTop - 0.85, wz + s * 0.26], [1.3, 0.75, 0.08]);
        if (i % 2 === 0) box(root, 0xe6c98c, [px, wallTop - 0.85, wz + s * 0.31], [1.1, 0.6, 0.04], null, glow(0xe6c98c));
      }
      // soot streaks over the mouth, where the trains breathe
      box(root, 0x3a332c, [mouth + outward * 1.2, wallTop - 0.5, wz - s * 0.2], [1.6, 1.1, 0.06]);
    }
    // the pitched roof: two slopes and a ridge cap
    for (const s of [-1, 1]) {
      box(root, 0x5a5049, [shedCx, (wallTop + 1.25 + wallTop) / 2 - 0.1, z + s * 1.42],
        [shedLen + 0.7, 0.18, 3.05], [s * 0.45, 0, 0]);
    }
    box(root, 0x49413b, [shedCx, wallTop + 1.32, z], [shedLen + 0.8, 0.16, 0.34]);
    // the far end: a brick gable, closed. It faces back up the street, right
    // beside the sling at the west end, so it is finished as a piece of railway
    // architecture instead of a blank slab: textured masonry, stone base and
    // bands, corner quoins, narrow service windows, a station board, a clock,
    // wall lanterns, drainpipes and corbels under the roof.
    const gableH = wallTop + 1.2 - deckTop;
    const gableMidY = deckTop + gableH / 2;
    const gx = back + outward * 0.15;
    const faceX = back + outward * 0.43;
    const outFace = outward > 0 ? Math.PI / 2 : -Math.PI / 2;
    box(root, 0x6d5b4a, [gx, gableMidY, z], [0.5, gableH, 5.4]);
    const brick = new THREE.Mesh(new THREE.PlaneGeometry(5.34, gableH - 0.06), gableMaterial());
    brick.position.set(faceX, gableMidY, z);
    brick.rotation.y = outFace;
    brick.castShadow = true;
    brick.receiveShadow = true;
    root.add(brick);
    // stone plinth and string courses tie it to the portal face
    box(root, 0x8b7f6c, [back + outward * 0.38, deckTop + 0.34, z], [0.26, 0.68, 5.48]);
    box(root, 0xa79c88, [back + outward * 0.42, deckTop + 0.71, z], [0.18, 0.13, 5.52]);
    box(root, 0xa79c88, [back + outward * 0.42, wallTop + 0.52, z], [0.18, 0.16, 5.52]);
    // corner quoins and two shallow brick ribs give the wall real relief
    for (const s of [-1, 1]) {
      const qz = z + s * 2.62;
      for (let i = 0; i < 6; i += 1) {
        const qy = deckTop + 0.9 + i * 1.08;
        if (qy > wallTop + 0.7) break;
        box(root, i % 2 ? 0xb0a28d : 0x928573, [back + outward * 0.46, qy, qz], [0.16, 0.52, 0.42]);
      }
      box(root, 0x7f6a56, [back + outward * 0.4, gableMidY, z + s * 1.08], [0.18, gableH - 1.0, 0.34]);
      box(root, 0xa79c88, [back + outward * 0.44, deckTop + 1.0, z + s * 1.08], [0.24, 0.18, 0.48]);
      box(root, 0xa79c88, [back + outward * 0.44, wallTop + 0.16, z + s * 1.08], [0.24, 0.18, 0.48]);
    }
    // narrow round-headed service windows either side of the board
    for (const s of [-1, 1]) {
      const wz = z + s * 1.78;
      const wy = deckTop + 2.0;
      box(root, 0x9a9184, [back + outward * 0.45, wy, wz], [0.16, 1.92, 0.88]);
      box(root, 0xb0a695, [back + outward * 0.5, wy + 0.98, wz], [0.2, 0.18, 0.98]);
      box(root, 0xa79c88, [back + outward * 0.5, wy - 0.96, wz], [0.22, 0.14, 0.96]);
      box(root, 0x27343c, [back + outward * 0.53, wy, wz], [0.06, 1.58, 0.6]);
      box(root, 0xdfc78e, [back + outward * 0.57, wy, wz], [0.04, 1.36, 0.42], null, glow(0xdfc78e, 0xdfc78e));
      box(root, 0x4a3626, [back + outward * 0.59, wy, wz], [0.04, 1.56, 0.05]);
      box(root, 0x4a3626, [back + outward * 0.59, wy + 0.22, wz], [0.04, 0.05, 0.58]);
    }
    // louvred vent low on the wall, one each side, dark slots in a pale frame
    for (const s of [-1, 1]) {
      const vz = z + s * 1.72;
      box(root, 0x2c3237, [back + outward * 0.46, deckTop + 0.98, vz], [0.12, 0.44, 0.7]);
      for (let i = 0; i < 4; i += 1) {
        box(root, 0x6d737b, [back + outward * 0.52, deckTop + 0.82 + i * 0.1, vz], [0.05, 0.04, 0.62]);
      }
    }
    // station board and its dark iron frame, shifted toward the avenue side of
    // the gable so the whole name stays in the opening frame
    const focalZ = z - 0.85;
    const boardY = deckTop + 3.62;
    box(root, 0x33383f, [back + outward * 0.46, boardY, focalZ], [0.18, 0.78, 3.58]);
    if (signTex) {
      const sign = plane(root, new THREE.MeshBasicMaterial({ map: signTex }), 3.34, 0.62,
        [back + outward * 0.56, boardY, focalZ], outFace);
      sign.material.name = 'tunnel-gable-sign';
    } else {
      box(root, 0x12324a, [back + outward * 0.56, boardY, focalZ], [0.06, 0.56, 3.24]);
    }
    // clock over the board; hands set to a quarter to three
    const clockY = wallTop - 0.28;
    cyl(root, 0x33383f, [back + outward * 0.45, clockY, focalZ], [0.52, 0.16, 0.52], [0, 0, Math.PI / 2]);
    cyl(root, 0xe8dfca, [back + outward * 0.53, clockY, focalZ], [0.42, 0.08, 0.42], [0, 0, Math.PI / 2]);
    box(root, 0x2a2f35, [back + outward * 0.57, clockY + 0.13, focalZ - 0.1], [0.04, 0.34, 0.055], [0.55, 0, 0]);
    box(root, 0x2a2f35, [back + outward * 0.57, clockY, focalZ + 0.13], [0.04, 0.075, 0.34]);
    // warm wall lanterns on scroll brackets either side of the board
    for (const s of [-1, 1]) {
      const lz = focalZ + s * 0.48;
      box(root, 0x2f3438, [back + outward * 0.52, boardY - 0.72, lz], [0.34, 0.07, 0.07]);
      box(root, 0x2f3438, [back + outward * 0.67, boardY - 0.88, lz], [0.16, 0.28, 0.16]);
      box(root, 0xffd79a, [back + outward * 0.67, boardY - 0.88, lz], [0.1, 0.2, 0.1], null, glow(0xffd79a));
    }
    // corbels under the eaves and a cast-iron downpipe at each corner
    for (const s of [-1, 0, 1]) {
      box(root, 0x7f6a56, [back + outward * 0.33, wallTop + 0.42, z + s * 2.3], [0.42, 0.26, 0.44]);
    }
    for (const s of [-1, 1]) {
      const pz2 = z + s * 2.46;
      box(root, 0x353b40, [back + outward * 0.47, deckTop + 2.8, pz2], [0.14, gableH - 1.0, 0.14]);
      for (let i = 0; i < 3; i += 1) {
        box(root, 0x4a5057, [back + outward * 0.5, deckTop + 1.2 + i * 1.9, pz2], [0.2, 0.09, 0.22]);
      }
      // a little soot streak below the gutter outlet
      box(root, 0x3a332c, [back + outward * 0.455, wallTop - 0.18, pz2], [0.08, 0.62, 0.2]);
    }
    // the dark inside of the bore: one flat near-black plane for the back wall,
    // the ceiling and each side, all facing the mouth. Looking in you see night.
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x0a0d10 });
    const boreCx = (mouth + back) / 2;
    const boreH = coverY - deckTop;
    const inside = (w, h, pos, rotX, rotY) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), darkMat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.set(rotX, rotY, 0);
      m.castShadow = false;
      m.receiveShadow = false;
      root.add(m);
    };
    // the end wall, seen straight down the track from the street
    inside((openHalf + 0.2) * 2, boreH, [back - outward * 0.3, deckTop + boreH / 2, z], 0, outward > 0 ? -Math.PI / 2 : Math.PI / 2);
    // ceiling and both side walls
    inside(bore + 0.1, (openHalf + 0.2) * 2, [boreCx, coverY - 0.02, z], Math.PI / 2, 0);
    inside(bore + 0.1, boreH, [boreCx, deckTop + boreH / 2, z - openHalf - 0.05], 0, 0);
    inside(bore + 0.1, boreH, [boreCx, deckTop + boreH / 2, z + openHalf + 0.05], 0, Math.PI);
    // two dim lamps just inside, so the mouth reads as depth and not a black card
    for (const d of [1.2, 3.1]) {
      box(root, 0x3a3126, [mouth + outward * d, coverY - 0.45, z - 1.6], [0.5, 0.1, 0.24], null, glow(0x3a3126));
      box(root, 0x8a6a3a, [mouth + outward * d, coverY - 0.5, z - 1.6], [0.42, 0.08, 0.2], null, glow(0x8a6a3a));
    }
    // drainage channel and a walkway kerb down the bore
    box(root, 0x3d3a35, [(mouth + back) / 2, deckTop + 0.02, z - openHalf + 0.2], [bore, 0.06, 0.5]);

    // --- the signal on the approach, guarding the mouth
    const sx = mouth - outward * 4.2;
    const sgz = z + 1.55;
    cyl(root, 0x3b3f44, [sx, deckTop + 1.5, sgz], [0.09, 3.0, 0.09]);
    box(root, 0x24282c, [sx, deckTop + 3.1, sgz], [0.3, 0.86, 0.26]);
    box(root, 0xd84a35, [sx - outward * 0.14, deckTop + 3.35, sgz], [0.04, 0.16, 0.16], null, glow(0xd84a35));
    box(root, 0x2f5f3c, [sx - outward * 0.14, deckTop + 2.95, sgz], [0.04, 0.16, 0.16], null, glow(0x2f5f3c));
  }

  mergeStatic(root);
  scene.add(root);

  // the departure board answers the service, so it is built after the merge
  let board = null;
  const due = departureTexture(true);
  const next = departureTexture(false);
  if (due && next) {
    const mat = new THREE.MeshBasicMaterial({ map: next });
    board = plane(root, mat, 2.4, 0.6, [stMid, platformY + 3.3, pz - 0.78], Math.PI);
    board.userData.due = due;
    board.userData.next = next;
  }

  // --- colliders: the deck (walkable), the platform, the portals, the posts
  const staticBox = (hx, hy, hz, cx, cy, cz) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), body);
    col.setCollisionGroups(WORLD_GROUP);
    return col;
  };
  staticBox(span / 2, 0.21, S.deckHalfW, mid, S.deckY + 0.21, S.deckZ);
  staticBox(stLen / 2, ph / 2, S.platformW / 2, stMid, deckTop + ph / 2, pz);
  for (const dir of [-1, 1]) {
    const mouth = dir < 0 ? x0 : x1;
    // the face: the two piers and the band over the arch
    for (const s of [-1, 1]) {
      staticBox(1.1, (faceTop - deckTop) / 2, 0.975, mouth + dir * 1.1, (deckTop + faceTop) / 2, z + s * (openHalf + 0.475));
    }
    // the masonry over the crown of the arch
    staticBox(1.1, (faceTop - crownY) / 2, openHalf, mouth + dir * 1.1, (crownY + faceTop) / 2, z);
    // the back of the bore, so nothing can leave the world through a tunnel
    staticBox(0.3, (crownY - deckTop) / 2, 2.3, mouth + dir * (bore + 0.3), (deckTop + crownY) / 2, z);
    // the finished gable end is a full wall too, from the deck to the roof
    staticBox(0.28, (faceTop + 1.0 - deckTop) / 2, 2.7, mouth + dir * (bore + 0.2), (deckTop + faceTop + 1.0) / 2, z);
  }
  for (const b of postBoxes) staticBox(b.hx, b.hy, b.hz, b.x, b.y, b.z);

  return { board };
}

/** One carriage: shell, glazing, doors, cab, bogies and wheels. */
function buildCarriage(index, total) {
  const S = SUBWAY;
  const C = CAR;
  const lead = index === 0;
  const tail = index === total - 1;
  const dirs = [lead ? 1 : 0, tail ? -1 : 0];   // cab ends: +x for the head car, -x for the last

  const g = new THREE.Group();
  const paint = new THREE.Group();
  const len = C.len;
  const hl = C.halfLen;
  const w = C.halfW;
  const FLOOR = C.floor;
  const ROOF = C.crown;
  const RAIL = S.railTop;
  const cream = 0xe9e2cf;
  const red = 0xc0392b;
  const dark = 0x2b3036;
  const pillar = 0xd6cfbb;

  // --- shell: underframe skirt, body, rounded roof
  box(paint, dark, [0, (RAIL + 0.55 + FLOOR) / 2, 0], [len - 0.34, FLOOR - RAIL - 0.55, w * 2 - 0.12]);
  box(paint, cream, [0, (FLOOR + ROOF - 0.62) / 2, 0], [len, ROOF - 0.62 - FLOOR, w * 2]);
  // the roof is a squashed cylinder laid along the car: a real curve, not a cap
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16), lam(0xdad3c2));
  roof.geometry.rotateZ(Math.PI / 2);
  roof.position.set(0, ROOF - 0.62, 0);
  roof.scale.set(len - 0.04, 0.62, w);
  roof.castShadow = true;
  roof.receiveShadow = true;
  paint.add(roof);
  // a dark roof walkway and the air-conditioning pod
  box(paint, 0x5b6167, [0, ROOF - 0.02, 0], [len - 2.4, 0.06, w * 0.6]);
  box(paint, 0xbfb8a6, [-0.6, ROOF + 0.07, 0], [2.0, 0.22, 1.1]);
  for (const dx of [-0.35, 0.35]) box(paint, 0x4a5055, [-0.6 + dx, ROOF + 0.175, 0], [0.3, 0.03, 0.9]);

  // --- livery: the red band and the grime line along the sills
  for (const s of [-1, 1]) {
    box(paint, red, [0, FLOOR + 0.95, s * (w + 0.012)], [len, 0.26, 0.03]);
    box(paint, 0x3a3f44, [0, FLOOR + 0.28, s * (w + 0.008)], [len - 0.1, 0.16, 0.02]);
  }

  // --- windows: a recessed band, then individual panes and their pillars
  const winY = FLOOR + 1.78;
  const glassPanes = [];
  const litPanes = [];
  for (const s of [-1, 1]) {
    box(paint, 0x22292e, [0, winY, s * (w + 0.005)], [len - 1.2, 1.06, 0.03]);
    const n = 7;
    const step = (len - 1.6) / n;
    for (let i = 0; i < n; i += 1) {
      const x = -hl + 0.8 + step * (i + 0.5);
      glassPanes.push({ s, x, y: winY, w: step - 0.2, h: 0.92 });
      // every other pane has someone's reading light on behind it
      if (i % 2 === 0) litPanes.push({ s, x, y: winY, w: step - 0.34, h: 0.78 });
      if (i > 0) box(paint, pillar, [x - step / 2, winY, s * (w + 0.018)], [0.16, 1.02, 0.03]);
    }
    box(paint, pillar, [hl - 0.72, winY, s * (w + 0.018)], [0.3, 1.02, 0.03]);
  }

  // --- doors: a dark rubber surround, the leaf, its window and the step edge
  for (const s of [-1, 1]) {
    for (const dx of [-hl * 0.55, hl * 0.55]) {
      box(paint, 0x20262b, [dx, FLOOR + 1.03, s * (w + 0.016)], [1.34, 2.06, 0.02]);
      box(paint, 0xdfd8c4, [dx, FLOOR + 1.03, s * (w + 0.028)], [1.22, 1.94, 0.02]);
      box(paint, red, [dx, FLOOR + 0.22, s * (w + 0.03)], [1.22, 0.1, 0.02]);
      box(paint, 0xd8b84a, [dx, FLOOR + 0.06, s * (w + 0.032)], [1.16, 0.05, 0.02]);
      glassPanes.push({ s, x: dx, y: FLOOR + 1.62, w: 0.92, h: 0.72, door: true });
      box(paint, 0xe0a63c, [dx, FLOOR + 2.2, s * (w + 0.03)], [0.2, 0.12, 0.03]);
      // the door handle rebate, so the leaf is not a flat card
      box(paint, 0xb9b2a0, [dx - 0.5, FLOOR + 1.02, s * (w + 0.034)], [0.05, 1.5, 0.02]);
    }
  }

  // --- the ends: end walls, gangways and the cab
  for (const s of [-1, 1]) {
    box(paint, cream, [s * (hl - 0.07), (FLOOR + ROOF - 0.62) / 2, 0], [0.14, ROOF - 0.62 - FLOOR, w * 2 - 0.06]);
  }
  for (const end of [-1, 1]) {
    const cab = end > 0 ? lead : tail;
    if (!cab) {
      // gangway to the next car
      box(paint, 0x24282c, [end * (hl + S.carGap * 0.5), FLOOR + 1.35, 0], [S.carGap + 0.1, 2.4, 1.6]);
      for (const dz2 of [-0.5, 0, 0.5]) {
        box(paint, 0x171a1d, [end * (hl + S.carGap * 0.5), FLOOR + 1.35, dz2], [S.carGap + 0.14, 2.3, 0.1]);
      }
      continue;
    }
    // the cab end is a shallow nose with a raked screen and its lamps
    box(paint, cream, [end * (hl + 0.06), (FLOOR + ROOF - 0.8) / 2, 0], [0.16, ROOF - 0.8 - FLOOR, w * 2 - 0.2]);
    box(paint, 0x1d2429, [end * (hl + 0.13), FLOOR + 2.12, 0], [0.06, 0.98, w * 1.72], [0, 0, end * -0.1]);
    box(paint, 0x2f353a, [end * (hl + 0.14), FLOOR + 2.64, 0], [0.06, 0.2, w * 1.9]);
    // wipers
    for (const dz2 of [-0.55, 0.55]) {
      box(paint, 0x14181b, [end * (hl + 0.17), FLOOR + 1.95, dz2], [0.03, 0.5, 0.05], [0, 0, end * 0.5]);
    }
    // headlights and the marker lamps
    litPanes.push({ cab: true, end, x: end * (hl + 0.16), y: FLOOR + 0.78, z: 0.88, kind: end > 0 ? 'head' : 'tail' });
    litPanes.push({ cab: true, end, x: end * (hl + 0.16), y: FLOOR + 0.78, z: -0.88, kind: end > 0 ? 'head' : 'tail' });
    // coupler, buffer beam and the front skirt
    box(paint, 0x1f2428, [end * (hl + 0.26), RAIL + 0.56, 0], [0.5, 0.32, 0.66]);
    box(paint, 0x2b3036, [end * (hl + 0.1), RAIL + 0.38, 0], [0.3, 0.34, w * 1.5]);
  }
  // the destination blind, on a small plane of its own so it can glow
  const dests = [];
  for (const end of [-1, 1]) {
    const cab = end > 0 ? lead : tail;
    if (!cab) continue;
    const tex = destinationTexture();
    dests.push({ end, x: end * (hl + 0.17), tex });
  }

  const paintMat = new THREE.MeshLambertMaterial({
    vertexColors: true, emissive: 0x0a0a0a, transparent: true, opacity: 1,
  });

  // glazing: one merged mesh per car, so a whole car fades as one
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x3b4c57, transparent: true, opacity: 0.78 });
  const glass = new THREE.Group();
  for (const p of glassPanes) {
    box(glass, 0x3b4c57, [p.x, p.y, p.s * (w + (p.door ? 0.04 : 0.035))], [p.w, p.h, 0.02], null, glassMat);
  }
  mergeStatic(glass, { castShadow: false });
  for (const m of glass.children) m.castShadow = false;
  g.add(glass);

  // interior lights, headlights and tail lamps: unlit, so they read at night too
  const litMat = new THREE.MeshBasicMaterial({ color: 0xffe3b0, transparent: true, opacity: 1 });
  const lit = new THREE.Group();
  for (const p of litPanes) {
    if (p.cab) {
      const col = p.kind === 'head' ? 0xfff6d8 : 0xd8442f;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 10),
        new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(p.x, p.y, p.z);
      m.rotation.z = Math.PI / 2;
      lit.add(m);
      continue;
    }
    box(lit, 0xffe3b0, [p.x, p.y, p.s * (w + 0.012)], [p.w, p.h, 0.02], null, litMat);
  }
  if (lit.children.length) g.add(lit);

  // destination blind
  const destMats = [];
  for (const d of dests) {
    const mat = d.tex
      ? new THREE.MeshBasicMaterial({ map: d.tex, transparent: true, opacity: 1 })
      : new THREE.MeshBasicMaterial({ color: 0x101619, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.3), mat);
    mesh.position.set(d.x, FLOOR + 2.86, 0);
    mesh.rotation.y = d.end > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(mesh);
    destMats.push(mat);
  }

  // --- bogies and wheels: two axles a bogie, each one its own turning mesh
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x5b6167, transparent: true, opacity: 1 });
  const axleMat = new THREE.MeshLambertMaterial({ color: 0x3d4247, transparent: true, opacity: 1 });
  const axles = [];
  for (const bx of [-hl * 0.62, hl * 0.62]) {
    box(paint, 0x2a2f35, [bx, RAIL + 0.86, 0], [2.6, 0.36, w * 1.3]);
    for (const s of [-1, 1]) box(paint, 0x3a4047, [bx, RAIL + 0.76, s * 0.78], [2.5, 0.4, 0.12]);
    for (const ax of [-0.82, 0.82]) {
      const axle = new THREE.Group();
      axle.position.set(bx + ax, RAIL + 0.365, 0);
      // the axle rod and the two wheels, merged into one turning mesh
      cyl(axle, 0x3d4247, [0, 0, 0], [0.075, 1.5, 0.075], [Math.PI / 2, 0, 0]);
      for (const s of [-1, 1]) {
        cyl(axle, 0x5b6167, [0, 0, s * 0.7], [0.365, 0.13, 0.365], [Math.PI / 2, 0, 0]);
        cyl(axle, 0x2a2f35, [0, 0, s * 0.77], [0.2, 0.06, 0.2], [Math.PI / 2, 0, 0]);
      }
      for (const m of axle.children) m.material = m.material === lam(0x3d4247) ? axleMat : wheelMat;
      mergeStatic(axle, { castShadow: true });
      for (const m of axle.children) m.material = m.material === axleMat ? axleMat : wheelMat;
      g.add(axle);
      axles.push(axle);
      // the axle box and its spring, on the frame and not on the wheel
      for (const s of [-1, 1]) {
        box(paint, 0x24292e, [bx + ax, RAIL + 0.6, s * 0.9], [0.3, 0.34, 0.2]);
        cyl(paint, 0x6f747a, [bx + ax, RAIL + 0.9, s * 0.9], [0.09, 0.3, 0.09]);
      }
    }
  }

  // the painted shell is merged last, once every part is on the group
  mergeColored(paint);
  const paintMesh = paint.children.find((c) => c.isMesh && c.material && c.material.vertexColors);
  if (paintMesh) paintMesh.material = paintMat;
  g.add(paint);

  return {
    group: g,
    axles,
    mats: [paintMat, glassMat, litMat, wheelMat, axleMat, ...destMats],
    setOpacity(a) {
      const v = clamp01(a);
      for (const m of this.mats) {
        m.opacity = v;
        m.depthWrite = v > 0.5;
      }
      g.visible = v > 0.015;
      return v;
    },
  };
}

/**
 * Build the station and the train. Returns a small controller the game steps
 * each substep: motion, the hit test that derails it, and a reset for a new turn.
 */
export function createSubway(RAPIER, world, scene, opts = {}) {
  const S = SUBWAY;
  const C = CAR;
  const built = buildStructure(scene, RAPIER, world);
  const TMP = new THREE.Vector3();
  const QINV = new THREE.Quaternion();

  const consistLen = S.cars * C.len + (S.cars - 1) * S.carGap;
  const startHead = S.x0 - S.fade - C.halfLen;
  const lastHead = S.x1 + S.fade + consistLen - C.halfLen - 0.0;
  const route = lastHead - startHead;

  const cars = [];
  for (let i = 0; i < S.cars; i += 1) {
    const build = buildCarriage(i, S.cars);
    scene.add(build.group);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, CAR.centreY, S.z)
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(C.halfLen - 0.06, CAR.height / 2, C.halfW).setFriction(0.6),
      body
    );
    col.setCollisionGroups(TRAIN_GROUP);
    cars.push({
      visual: build.group,
      axles: build.axles,
      setOpacity: (a) => build.setOpacity(a),
      body,
      col,
      offset: i * (C.len + S.carGap),
      derailed: false,
      wrecked: false,
      opacity: 0,
    });
  }

  let travel = 0;
  let derailed = false;
  let cooldown = 0;
  let impactTick = 0;
  let hidden = 0.35;       // a short beat before the service first appears
  let announceT = 0;
  let announcing = false;
  let wreckCount = 0;
  const wreckPieces = [];  // every piece a carriage has come apart into

  /** How visible a carriage is: full in the street, gone once it is in a bore. */
  function opacityAt(x) {
    const front = x + C.halfLen;
    const rear = x - C.halfLen;
    if (rear > S.x1) return clamp01(1 - (rear - S.x1) / S.fade);
    if (front < S.x0) return clamp01(1 - (S.x0 - front) / S.fade);
    return 1;
  }

  function place(car) {
    const x = startHead + travel - car.offset;
    car.x = x;
    const a = opacityAt(x);
    car.opacity = car.setOpacity(a);
    car.visual.position.set(x, 0, S.z);
    const on = a > 0.5;
    if (car.col.isEnabled() !== on) car.col.setEnabled(on);
    car.body.setNextKinematicTranslation({ x, y: CAR.centreY, z: S.z });
    if (on) {
      for (const axle of car.axles) axle.rotation.z = -travel / 0.365;
    }
  }

  /* ---------------------------------------------------------- the wreckage */

  /** Drop one piece of a carriage into the world as its own body. */
  function addPiece(x, y, z, size, color, vel, spin, density) {
    // a little tone spread, so a pile of panels is not one flat colour
    const tone = new THREE.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    tone.getHSL(hsl);
    tone.setHSL(hsl.h, hsl.s, Math.min(1, hsl.l * (0.9 + Math.random() * 0.2)));
    const mat = new THREE.MeshLambertMaterial({ color: tone });
    const mesh = new THREE.Mesh(WRECK_GEO, mat);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinearDamping(0.22)
        .setAngularDamping(0.5)
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
        .setDensity(density)
        .setFriction(0.85)
        .setRestitution(0.12),
      body
    );
    // the same layer the street props use, so a flying panel meets the road,
    // the kerb and everything standing on them
    col.setCollisionGroups(WORLD_GROUP);
    body.setLinvel(vel, true);
    body.setAngvel(spin, true);
    wreckPieces.push({ mesh, body, mat, col });
    // the game can listen for the piece, so a flying panel chips what it lands on
    if (opts.onPiece) opts.onPiece({ mesh, body, collider: col });
    return body;
  }

  /** The pieces a carriage becomes, in its own frame: 20 of them, no more. */
  function carPieces() {
    const hl = C.halfLen;
    const w = C.halfW;
    const cy = CAR.centreY;
    const dy = (y) => y - cy;
    const bodyMid = (C.floor + C.crown - 0.62) / 2;
    const bodyH = C.crown - 0.62 - C.floor;
    const list = [
      // the underframe, the heaviest piece and the one that carries the rest
      [0, dy(S.railTop + 0.55 + (C.floor - S.railTop - 0.55) / 2), 0, C.len - 0.34, C.floor - S.railTop - 0.55, w * 2 - 0.12, WRECK.dark, 7, 0],
      // both body sides, in halves, so each panel reads as a panel in the air
      [-hl / 2, dy(bodyMid), w - 0.05, hl - 0.2, bodyH * 0.62, 0.12, WRECK.cream, 2.2, 1],
      [hl / 2, dy(bodyMid), w - 0.05, hl - 0.2, bodyH * 0.62, 0.12, WRECK.cream, 2.2, 1],
      [-hl / 2, dy(bodyMid), -(w - 0.05), hl - 0.2, bodyH * 0.62, 0.12, WRECK.cream, 2.2, -1],
      [hl / 2, dy(bodyMid), -(w - 0.05), hl - 0.2, bodyH * 0.62, 0.12, WRECK.cream, 2.2, -1],
      // the red livery bands
      [0, dy(C.floor + 0.95), w + 0.02, C.len - 0.2, 0.26, 0.1, WRECK.red, 1.4, 1],
      [0, dy(C.floor + 0.95), -(w + 0.02), C.len - 0.2, 0.26, 0.1, WRECK.red, 1.4, -1],
      // the roof, in two halves, and the pod on top
      [-hl / 2, dy(C.crown - 0.4), 0, hl - 0.3, 0.5, w * 1.7, WRECK.roof, 1.8, 0],
      [hl / 2, dy(C.crown - 0.4), 0, hl - 0.3, 0.5, w * 1.7, WRECK.roof, 1.8, 0],
      [-0.6, dy(C.crown + 0.07), 0, 2.0, 0.22, 1.1, WRECK.pod, 1.6, 0],
      // two door leaves
      [-hl * 0.55, dy(C.floor + 1.03), w * 0.98, 1.22, 1.9, 0.1, WRECK.door, 1.8, 1],
      [hl * 0.55, dy(C.floor + 1.03), -w * 0.98, 1.22, 1.9, 0.1, WRECK.door, 1.8, -1],
      // the two end walls
      [hl - 0.07, dy(cy), 0, 0.14, bodyH, w * 1.9, WRECK.cream, 2.0, 0],
      [-hl + 0.07, dy(cy), 0, 0.14, bodyH, w * 1.9, WRECK.cream, 2.0, 0],
      // the two bogie frames
      [-hl * 0.62, dy(S.railTop + 0.86), 0, 2.6, 0.4, w * 1.3, WRECK.frame, 6, 0],
      [hl * 0.62, dy(S.railTop + 0.86), 0, 2.6, 0.4, w * 1.3, WRECK.frame, 6, 0],
    ];
    for (const bx of [-hl * 0.62, hl * 0.62]) {
      for (const s of [-1, 1]) {
        list.push([bx, dy(S.railTop + 0.365), s * 0.7, 0.7, 0.24, 0.7, WRECK.wheel, 4, s]);
      }
    }
    return list;
  }

  /** Take one carriage apart: hide it, park its body, hand its pieces to the world. */
  function wreckCar(car, dir, power) {
    if (!car || car.wrecked) return 0;
    const t = car.body.translation();
    car.wrecked = true;
    car.setOpacity(0);
    car.visual.visible = false;
    car.col.setEnabled(false);
    car.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    car.body.setTranslation({ x: t.x, y: CAR.centreY, z: t.z }, true);
    const drive = 2.0 + 3.4 * power;
    const up = 1.1 + 1.6 * power;
    const pieces = carPieces();
    for (const [dx, dyy, dz, sx, sy, sz, color, density, out] of pieces) {
      addPiece(
        t.x + dx,
        t.y + dyy,
        t.z + dz,
        [sx, sy, sz],
        color,
        {
          x: dir.x * drive * 0.7 + (Math.random() - 0.5) * 1.8 + out * 0.6,
          y: up * (0.35 + Math.random() * 0.8),
          z: dir.z * drive * 0.8 + (Math.random() - 0.5) * 1.4 + out * (1.2 + power * 1.6),
        },
        {
          x: (Math.random() - 0.5) * (1.5 + power * 2.2),
          y: (Math.random() - 0.5) * (1.5 + power * 2.2),
          z: (Math.random() - 0.5) * (1.5 + power * 2.2),
        },
        density
      );
    }
    wreckCount += 1;
    return pieces.length;
  }

  /** A hard but not fatal hit: the loose parts come off, the carriage stays whole. */
  function shedParts(car, dir) {
    const t = car.body.translation();
    const hl = C.halfLen;
    const w = C.halfW;
    const side = Math.sign(dir.z) || 1;
    const list = [
      [-0.6, C.crown + 0.07, 0, 2.0, 0.22, 1.1, WRECK.pod, 1.6],
      [-hl * 0.55, C.floor + 1.03, w * 0.98, 1.22, 1.9, 0.1, WRECK.door, 1.8],
      [hl * 0.55, C.floor + 1.03, -w * 0.98, 1.22, 1.9, 0.1, WRECK.door, 1.8],
      [hl * 0.5, C.crown - 0.4, 0, hl - 0.3, 0.5, w * 1.7, WRECK.roof, 1.8],
    ];
    for (const [dx, y, dz, sx, sy, sz, color, density] of list) {
      addPiece(
        t.x + dx,
        y,
        t.z + dz,
        [sx, sy, sz],
        color,
        {
          x: dir.x * 2.4 + (Math.random() - 0.5) * 1.6,
          y: 1.2 + Math.random() * 1.6,
          z: dir.z * 2.4 + side * (1 + Math.random()),
        },
        { x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 3, z: (Math.random() - 0.5) * 4 },
        density
      );
    }
    return list.length;
  }

  function clearWreck() {
    for (const p of wreckPieces) {
      if (opts.onPieceGone) opts.onPieceGone(p.col.handle);
      scene.remove(p.mesh);
      world.removeRigidBody(p.body);
      p.mat.dispose();
    }
    wreckPieces.length = 0;
    wreckCount = 0;
  }

  function reset() {
    cooldown = 0;
    announcing = false;
    clearWreck();
    if (!derailed) return;
    derailed = false;
    travel = 0;
    hidden = 1.2;
    for (const car of cars) {
      car.derailed = false;
      car.wrecked = false;
      car.visual.visible = true;
      car.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
      car.col.setCollisionGroups(TRAIN_GROUP);
      car.col.setEnabled(true);
      car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      car.body.setLinearDamping(0);
      car.body.setAngularDamping(0);
      car.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      car.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      car.visual.quaternion.set(0, 0, 0, 1);
      car.setOpacity(1);
      place(car);
      car.body.setTranslation({ x: car.x, y: CAR.centreY, z: S.z }, true);
    }
  }

  /** Pull the consist off the rails, and take it apart in proportion to the hit. */
  function derail(dir = { x: 0, z: -1 }, power = 1, hitIndex = -1, speed = 0) {
    if (derailed) return false;
    derailed = true;
    hidden = 0;
    const hit = hitIndex >= 0 && hitIndex < cars.length ? cars[hitIndex] : null;
    for (const car of cars) {
      if (car.wrecked) continue;
      car.derailed = true;
      car.setOpacity(1);
      car.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      // once it is off the rails it has to meet the street, the kerb and the props
      car.col.setCollisionGroups(WORLD_GROUP);
      car.col.setEnabled(true);
      // a carriage behind the one that was hit has lost its coupling, so it
      // rolls on past and piles up at its own speed
      const lag = hit ? Math.max(0, car.offset - hit.offset) : 0;
      const push = 4.4 * power + lag * 0.35;
      // it does not skate down the street: the wreck piles up near the station
      car.body.setLinearDamping(1.8);
      car.body.setAngularDamping(1.5);
      car.body.setLinvel(
        {
          x: S.speed * 0.22 + dir.x * push,
          y: 1.9 * power + lag * 0.12,
          z: dir.z * push + Math.sign(dir.z) * lag * 0.28,
        },
        true
      );
      // tip over the platform rail and down into the road
      car.body.setAngvel({ x: -2.9 * power, y: 0.5, z: 1.1 * power }, true);
    }
    // the damage, in proportion: loose parts, then the whole carriage, then the
    // carriage behind it as well
    if (hit) {
      if (speed >= WRECK.wreckSpeed) {
        const pieces = wreckCar(hit, dir, power);
        if (pieces && opts.onWreck) opts.onWreck({ x: hit.x, y: S.railTop + 1.4, z: S.z }, speed, pieces);
        if (speed >= WRECK.wreckAllSpeed) {
          const rest = cars.filter((c) => c !== hit && !c.wrecked)
            .sort((a, b) => Math.abs(a.offset - hit.offset) - Math.abs(b.offset - hit.offset));
          if (rest[0]) {
            const more = wreckCar(rest[0], dir, power * 0.85);
            if (more && opts.onWreck) opts.onWreck({ x: rest[0].x, y: S.railTop + 1.4, z: S.z }, speed * 0.8, more);
          }
        }
      } else if (speed >= WRECK.shedSpeed) {
        const pieces = shedParts(hit, dir);
        if (pieces && opts.onShed) opts.onShed({ x: hit.x, y: S.railTop + 1.4, z: S.z }, speed, pieces);
      }
    }
    return true;
  }

  /** Advance the service. Called before the physics step. */
  function step(h) {
    // the impact cooldown keeps running while the wreck is off the rails too,
    // or a carriage could never be hit a second time and come apart
    cooldown = Math.max(0, cooldown - h);
    if (derailed) {
      // the wrecks are the physics engine's problem now; just move their meshes
      for (const car of cars) {
        if (car.wrecked) continue;
        const t = car.body.translation();
        const r = car.body.rotation();
        car.visual.position.set(t.x, t.y - CAR.centreY, t.z);
        car.visual.quaternion.set(r.x, r.y, r.z, r.w);
      }
      // and every loose piece follows its body
      for (const p of wreckPieces) {
        const t = p.body.translation();
        const r = p.body.rotation();
        p.mesh.position.set(t.x, t.y, t.z);
        p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      }
      return;
    }
    if (hidden > 0) {
      hidden -= h;
      for (const car of cars) car.setOpacity(0);
      if (hidden <= 0) {
        travel = 0;
        for (const car of cars) place(car);
      }
    } else {
      travel += S.speed * h;
      if (travel > route) {
        // the last car is inside the east bore: the service waits out of sight,
        // then the next run starts in the west tunnel
        travel = route;
        hidden = S.dwell;
        for (const car of cars) {
          place(car);
          car.setOpacity(0);
          car.col.setEnabled(false);
        }
      } else {
        for (const car of cars) place(car);
      }
    }

    // the departure board lights up while the service is at the platform
    if (built.board) {
      announceT -= h;
      const head = startHead + travel;
      const near = hidden <= 0 && head > S.station.x0 - 14 && head < S.station.x1 + 8;
      if (near !== announcing && announceT <= 0) {
        announcing = near;
        announceT = 0.4;
        built.board.material.map = near ? built.board.userData.due : built.board.userData.next;
        built.board.material.needsUpdate = true;
      }
    }
  }

  /**
   * Did the flyer arrive on the train hard enough to take it off the rails?
   * Also lifts any limb that has been pushed inside a carriage back out again,
   * so a hard hit can never leave the body stuck in the train.
   */
  function checkImpact(ragdoll) {
    if (!ragdoll) return false;
    impactTick += 1;
    for (let ci = 0; ci < cars.length; ci += 1) {
      const car = cars[ci];
      if (car.wrecked) continue;
      if (!car.derailed && car.opacity <= 0.5) continue;
      const t = car.body.translation();
      const rot = car.body.rotation();
      // test in the carriage's own frame: an upright car has no rotation, and a
      // tipped one is still hit where it actually lies
      QINV.set(rot.x, rot.y, rot.z, rot.w).invert();
      for (const part of ragdoll.parts) {
        const p = part.body.translation();
        TMP.set(p.x - t.x, p.y - t.y, p.z - t.z).applyQuaternion(QINV);
        const dx = TMP.x;
        const dz = TMP.z;
        const dy = TMP.y;
        if (Math.abs(dx) > C.halfLen + 1.1 || Math.abs(dz) > C.halfW + 1.1) continue;
        if (Math.abs(dy) > CAR.height / 2 + 1.1) continue;
        // inside the body: push it back out the nearer side, never leave it stuck
        if (!car.derailed && Math.abs(dx) < C.halfLen - 0.25 && Math.abs(dz) < C.halfW - 0.25 &&
            Math.abs(dy) <= CAR.height / 2 + 0.05) {
          // always shove clear of the carriage on the side away from the platform,
          // so a centered body cannot be pushed into the platform block
          const side = -S.street;
          const v = part.body.linvel();
          const inSpeed = Math.hypot(v.x, v.y, v.z);
          // a fast arrival still takes the train off the rails; a slow lean is
          // just lifted out, and its landing speed is not a hit on the carriage
          // overlapping the shell scrubs some of the arrival speed in the solver;
          // only a real fast launch tears the train off from the inside
          const launchSpeed = ragdoll.launchSpeed ? ragdoll.launchSpeed() : inSpeed;
          if (inSpeed >= S.derailSpeed && launchSpeed >= S.derailSpeed && cooldown <= 0) {
            const dir = { x: Math.sign(v.x) * 0.35, z: side };
            derail(dir, clamp(inSpeed / 18, 0.55, 1.5), ci, inSpeed);
            cooldown = 1.2;
            if (opts.onDerail) opts.onDerail({ x: t.x, y: S.railTop + 1.4, z: S.z }, inSpeed);
            return true;
          }
          part._trainEject = impactTick + 70;
          part.body.setTranslation(
            { x: p.x, y: p.y, z: t.z + side * (C.halfW + 0.85) },
            true
          );
          part.body.setLinvel({ x: v.x * 0.4, y: Math.abs(v.y) * 0.2 + 0.9, z: side * 3.2 }, true);
          continue;
        }
        if (cooldown > 0) continue;
        if (part._trainEject > impactTick) continue;
        const v = part.body.linvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        const dir = { x: Math.sign(v.x) * 0.35, z: Math.sign(dz) || 1 };
        if (!car.derailed) {
          if (speed < S.derailSpeed) continue;
          // the body shoves the train the way it was going, and off the near side
          derail(dir, clamp(speed / 18, 0.55, 1.5), ci, speed);
          cooldown = 1.2;
          if (opts.onDerail) opts.onDerail({ x: t.x, y: S.railTop + 1.4, z: S.z }, speed);
          return true;
        }
        // a loose carriage takes a second, harder hit: this is where it comes apart.
        // The solver has already braked the body against the carriage by the time
        // this runs, so measure the speed it arrived with (part.prev is the
        // pre-step velocity kept by the ragdoll snapshot) as well as what is left.
        const pv = part.prev || { x: 0, y: 0, z: 0 };
        const hitSpeed = Math.max(speed, Math.hypot(pv.x, pv.y, pv.z));
        if (hitSpeed < WRECK.shedSpeed) continue;
        const power = clamp(hitSpeed / 18, 0.7, 1.6);
        const pieces = wreckCar(car, dir, power);
        cooldown = 0.7;
        if (pieces && opts.onWreck) opts.onWreck({ x: t.x, y: t.y, z: t.z }, hitSpeed, pieces);
        return true;
      }
    }
    return false;
  }

  /** For the camera and effects: where the service currently is. */
  function trainX() {
    return startHead + travel;
  }

  // the service starts just inside the west bore, and runs
  for (const car of cars) {
    car.x = startHead - car.offset;
    car.setOpacity(0);
    car.visual.position.set(car.x, 0, S.z);
    car.col.setEnabled(false);
  }

  return {
    root: null,
    cars,
    step,
    checkImpact,
    reset,
    derail,
    trainX,
    wreckPieces,
    get wreckedCars() { return wreckCount; },
    get pieces() { return wreckPieces.length; },
    get derailed() { return derailed; },
    get hidden() { return hidden > 0; },
    get travel() { return travel; },
    get route() { return route; },
    config: S,
    car: C,
  };
}
