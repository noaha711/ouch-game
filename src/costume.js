// Costume pieces, layered onto the shared body rig.
//
// Every piece is a handful of primitives attached to an existing part group
// (head, torso, arms, legs), so a character can look like a cowboy, a robot or
// a nurse without a new rig, a new material system or a texture. Nothing here
// has a collider: the ragdoll physics never sees any of it.
//
// One character is on screen at a time, each piece is a few dozen triangles and
// geometries/materials are cached, so the whole roster costs less than a single
// parked car.
import * as THREE from 'three';
import { stageOf } from './character.js';
import { dressPiece, WARDROBE } from './wardrobe.js';

const G = {};
function geos() {
  if (G.box) return G;
  G.box = new THREE.BoxGeometry(1, 1, 1);
  G.sphere = new THREE.SphereGeometry(1, 14, 10);
  G.dome = new THREE.SphereGeometry(1, 16, 9, 0, Math.PI * 2, 0, Math.PI * 0.5);
  G.cyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  // a truncated cone: sleeves, skirt and tie blades taper with the body
  G.taper = new THREE.CylinderGeometry(0.62, 1, 1, 14);
  G.cone = new THREE.ConeGeometry(1, 1, 12);
  G.torus = new THREE.TorusGeometry(1, 0.14, 8, 18);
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

function put(parent, geo, color, { pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0], glow = false } = {}) {
  if (!parent) return null;
  const mesh = new THREE.Mesh(geo, glow ? glowMat(color) : mat(color));
  if (glow) mesh.userData.glow = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------------- hats */

const HATS = {
  cowboyHat(head) {
    put(head, G.cyl, 0xa06a34, { pos: [0, 0.075, 0], scale: [0.245, 0.016, 0.245] });
    put(head, G.cyl, 0x7d5027, { pos: [0, 0.115, 0], scale: [0.135, 0.085, 0.128] });
    put(head, G.cyl, 0x33261a, { pos: [0, 0.078, 0], scale: [0.14, 0.022, 0.132] });
  },
  flightCap(head) {
    put(head, G.sphere, 0x5a3b22, { pos: [0, 0.045, -0.005], scale: [0.127, 0.125, 0.128] });
    put(head, G.cyl, 0x2a1f16, { pos: [0, 0.085, 0.02], scale: [0.095, 0.03, 0.095], rot: [0.25, 0, 0] });
    put(head, G.cyl, 0xd9dee4, { pos: [0, 0.115, 0.06], scale: [0.055, 0.012, 0.055] });
  },
  pithHelmet(head) {
    put(head, G.dome, 0xc9b184, { pos: [0, 0.035, 0], scale: [0.14, 0.125, 0.14] });
    put(head, G.cyl, 0xb59c70, { pos: [0, 0.05, 0], scale: [0.225, 0.012, 0.225] });
    put(head, G.cyl, 0x6b5a3c, { pos: [0, 0.055, 0], scale: [0.145, 0.022, 0.145] });
  },
  starHelmet(head) {
    put(head, G.sphere, 0xe23b2e, { pos: [0, 0.03, 0], scale: [0.132, 0.13, 0.134] });
    put(head, G.box, 0xffe27a, { pos: [0, 0.06, 0.115], scale: [0.07, 0.07, 0.012], rot: [0, 0, 0.78] });
    put(head, G.box, 0xffe27a, { pos: [0, 0.06, 0.117], scale: [0.07, 0.07, 0.012], rot: [0, 0, -0.78] });
    put(head, G.box, 0x201a17, { pos: [0, 0.005, 0.096], scale: [0.13, 0.028, 0.02] });
  },
  nurseCap(head) {
    // a soft cloth cap perched on the crown, red cross on the front slope
    put(head, G.dome, 0xf7f9fb, { pos: [0, 0.108, 0.004], scale: [0.116, 0.092, 0.11], rot: [0.16, 0, 0] });
    put(head, G.cyl, 0xe3e9ef, { pos: [0, 0.112, 0.004], scale: [0.117, 0.016, 0.111], rot: [0.16, 0, 0] });
    put(head, G.box, 0xd8394a, { pos: [0, 0.132, 0.101], scale: [0.048, 0.014, 0.013], rot: [-0.42, 0, 0] });
    put(head, G.box, 0xd8394a, { pos: [0, 0.132, 0.101], scale: [0.014, 0.048, 0.013], rot: [-0.42, 0, 0] });
  },
  captainHat(head) {
    put(head, G.cyl, 0x1c2430, { pos: [0, 0.1, 0.01], scale: [0.165, 0.045, 0.16] });
    put(head, G.cyl, 0x131a24, { pos: [0, 0.122, 0.015], scale: [0.15, 0.03, 0.148] });
    put(head, G.cyl, 0x0d1118, { pos: [0, 0.09, 0.09], scale: [0.17, 0.012, 0.1] });
    put(head, G.sphere, 0xffd166, { pos: [0, 0.12, 0.13], scale: [0.03, 0.03, 0.012] });
  },
  strawHat(head) {
    put(head, G.cyl, 0xd9c07a, { pos: [0, 0.075, 0], scale: [0.255, 0.014, 0.255] });
    put(head, G.cone, 0xc9ae63, { pos: [0, 0.125, 0], scale: [0.13, 0.095, 0.13] });
    put(head, G.cyl, 0x8a6a35, { pos: [0, 0.085, 0], scale: [0.135, 0.018, 0.135] });
  },
  sunVisor(head) {
    put(head, G.cyl, 0xff7ab8, { pos: [0, 0.085, 0.02], scale: [0.215, 0.014, 0.215] });
    put(head, G.cyl, 0xf4f6f8, { pos: [0, 0.098, 0.02], scale: [0.13, 0.022, 0.13] });
  },
  motoHelmet(head) {
    put(head, G.sphere, 0x1b1f26, { pos: [0, 0.012, 0], scale: [0.14, 0.145, 0.145] });
    put(head, G.box, 0x6f7f90, { pos: [0, 0.02, 0.09], scale: [0.13, 0.075, 0.09] });
    put(head, G.box, 0xd8394a, { pos: [0, 0.115, 0.02], scale: [0.03, 0.02, 0.15] });
  },
  chromeHead(head) {
    put(head, G.sphere, 0xb9c3cc, { pos: [0, 0.02, 0], scale: [0.13, 0.135, 0.135] });
    put(head, G.box, 0x121820, { pos: [0, 0.028, 0.098], scale: [0.16, 0.05, 0.045] });
    put(head, G.box, 0x7df0ff, { pos: [0, 0.03, 0.12], scale: [0.1, 0.014, 0.012] });
    put(head, G.cyl, 0x8c97a3, { pos: [0, 0.16, -0.02], scale: [0.012, 0.09, 0.012] });
    put(head, G.sphere, 0xff4d4d, { pos: [0, 0.21, -0.02], scale: [0.022, 0.022, 0.022] });
  },
  hood(head) {
    put(head, G.sphere, 0x181c26, { pos: [0, 0.03, -0.02], scale: [0.148, 0.155, 0.15] });
    put(head, G.box, 0x0f1218, { pos: [0, -0.01, 0.088], scale: [0.13, 0.075, 0.05] });
    put(head, G.cone, 0x181c26, { pos: [0, 0.15, -0.1], scale: [0.09, 0.16, 0.09], rot: [-0.7, 0, 0] });
  },
  studdedBand(head) {
    put(head, G.cyl, 0x15181d, { pos: [0, 0.06, 0], scale: [0.122, 0.03, 0.122] });
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      put(head, G.cone, 0xc9ced6, {
        pos: [Math.cos(a) * 0.12, 0.09, Math.sin(a) * 0.12],
        scale: [0.016, 0.04, 0.016],
      });
    }
  },
  skullFace(head) {
    put(head, G.sphere, 0xe8e2d2, { pos: [0, 0.0, 0.015], scale: [0.116, 0.12, 0.118] });
    for (const sx of [-1, 1]) {
      put(head, G.sphere, 0x101216, { pos: [sx * 0.045, 0.02, 0.098], scale: [0.03, 0.034, 0.022] });
    }
    put(head, G.cone, 0x101216, { pos: [0, -0.02, 0.11], scale: [0.018, 0.03, 0.018], rot: [1.4, 0, 0] });
    put(head, G.box, 0x2a2622, { pos: [0, -0.06, 0.1], scale: [0.09, 0.012, 0.012] });
    for (let i = 0; i < 4; i += 1) {
      put(head, G.box, 0xd8d2c2, { pos: [-0.033 + i * 0.022, -0.078, 0.104], scale: [0.016, 0.03, 0.012] });
    }
  },

  /* -- the water park: hats that keep the sun off -- */
  sunHat(head) {
    put(head, G.cyl, 0xf0d79a, { pos: [0, 0.082, 0], scale: [0.3, 0.012, 0.29] });
    put(head, G.dome, 0xf0d79a, { pos: [0, 0.086, 0], scale: [0.133, 0.105, 0.132] });
    put(head, G.cyl, 0xe8573f, { pos: [0, 0.09, 0], scale: [0.136, 0.02, 0.135] });
  },
  swimCap(head) {
    put(head, G.dome, 0x37b6e8, { pos: [0, 0.046, 0], scale: [0.134, 0.128, 0.137] });
    put(head, G.box, 0xf7f3ea, { pos: [0, 0.05, 0.122], scale: [0.05, 0.018, 0.008] });
  },
};

const COATS = {
  poncho(torso) {
    put(torso, G.cyl, 0x8a5a2b, { pos: [0, -0.09, 0], scale: [0.205, 0.4, 0.155] });
    put(torso, G.torus, 0x6f4520, { pos: [0, 0.12, 0], scale: [0.085, 0.085, 0.08], rot: [1.57, 0, 0] });
    put(torso, G.box, 0xd8394a, { pos: [0, -0.03, 0.158], scale: [0.19, 0.035, 0.02] });
    put(torso, G.box, 0xffd166, { pos: [0, -0.075, 0.158], scale: [0.19, 0.012, 0.018] });
    for (let i = 0; i < 5; i += 1) {
      put(torso, G.cone, 0x8a5a2b, {
        pos: [-0.16 + i * 0.08, -0.3, 0.06],
        scale: [0.035, 0.08, 0.03],
        rot: [Math.PI, 0, 0],
      });
    }
  },
  flightJacket(torso) {
    put(torso, G.cyl, 0x5a3b22, { pos: [0, 0, 0], scale: [0.19, 0.32, 0.135] });
    put(torso, G.cyl, 0xd9c9a8, { pos: [0, 0.185, 0], scale: [0.16, 0.05, 0.13] });
    put(torso, G.box, 0x2f241a, { pos: [0, 0.02, 0.12], scale: [0.02, 0.28, 0.02] });
    put(torso, G.box, 0xffb02e, { pos: [0.11, 0.09, 0.09], scale: [0.05, 0.04, 0.01] });
  },
  racingSuit(torso) {
    put(torso, G.cyl, 0x1c6fd0, { pos: [0, 0, 0], scale: [0.178, 0.33, 0.128] });
    put(torso, G.box, 0xf4f6f8, { pos: [0, 0.02, 0.118], scale: [0.03, 0.28, 0.012] });
    put(torso, G.box, 0xffd166, { pos: [0, 0.11, 0.11], scale: [0.12, 0.05, 0.012] });
  },
  safariShirt(torso) {
    put(torso, G.cyl, 0x9c8a5a, { pos: [0, 0, 0], scale: [0.176, 0.32, 0.126] });
    for (const sx of [-1, 1]) {
      put(torso, G.box, 0x8a7748, { pos: [sx * 0.08, 0.04, 0.11], scale: [0.07, 0.08, 0.014] });
    }
    put(torso, G.box, 0x5a4a28, { pos: [0, -0.12, 0], scale: [0.32, 0.04, 0.24] });
  },
  junkyardSuit(torso) {
    put(torso, G.cyl, 0xd8551f, { pos: [0, 0, 0], scale: [0.18, 0.33, 0.13] });
    put(torso, G.box, 0x2a2f36, { pos: [0, 0, 0.116], scale: [0.03, 0.3, 0.012] });
    put(torso, G.box, 0xffe27a, { pos: [-0.1, 0.1, 0.1], scale: [0.06, 0.04, 0.012] });
  },
  studdedVest(torso) {
    put(torso, G.cyl, 0x171b21, { pos: [0, 0, 0], scale: [0.19, 0.3, 0.133] });
    put(torso, G.box, 0x0f1216, { pos: [0, -0.02, 0.124], scale: [0.035, 0.27, 0.012] });
    for (let i = 0; i < 5; i += 1) {
      put(torso, G.cone, 0xc9ced6, { pos: [-0.12 + i * 0.06, 0.115, 0.11], scale: [0.016, 0.04, 0.016] });
    }
  },
  scrubs(torso) {
    put(torso, G.cyl, 0x2fb7a8, { pos: [0, 0, 0], scale: [0.176, 0.325, 0.126] });
    put(torso, G.box, 0x1f8d82, { pos: [0, 0.12, 0.108], scale: [0.16, 0.06, 0.012] });
    for (const sx of [-1, 1]) {
      put(torso, G.box, 0x1f8d82, { pos: [sx * 0.09, -0.07, 0.11], scale: [0.07, 0.09, 0.012] });
    }
  },
  cloak(torso) {
    put(torso, G.cyl, 0x2a2340, { pos: [0, -0.08, 0], scale: [0.215, 0.46, 0.16] });
    put(torso, G.box, 0x1a1528, { pos: [0, 0.06, 0.13], scale: [0.07, 0.34, 0.02] });
    put(torso, G.cone, 0x2a2340, { pos: [0, -0.3, -0.02], scale: [0.24, 0.18, 0.16], rot: [3.14, 0, 0] });
  },
  captainCoat(torso) {
    put(torso, G.cyl, 0x1d3a5c, { pos: [0, -0.02, 0], scale: [0.195, 0.38, 0.135] });
    put(torso, G.box, 0xd9b44a, { pos: [0, 0.02, 0.12], scale: [0.03, 0.3, 0.014] });
    for (const sx of [-1, 1]) {
      put(torso, G.box, 0xffd166, { pos: [sx * 0.09, 0.02, 0.115], scale: [0.03, 0.02, 0.012] });
      put(torso, G.box, 0xd9b44a, { pos: [sx * 0.17, 0.16, 0], scale: [0.1, 0.03, 0.14] });
    }
  },
  officeShirt(torso) {
    put(torso, G.cyl, 0xe8eef4, { pos: [0, 0, 0], scale: [0.172, 0.32, 0.124] });
    put(torso, G.box, 0x8fa0af, { pos: [0, 0.12, 0.112], scale: [0.1, 0.05, 0.012] });
  },
  basketballHome(torso) {
    put(torso, G.cyl, 0xb0342c, { pos: [0, 0, 0], scale: [0.174, 0.3, 0.124] });
    put(torso, G.box, 0xf4f0e4, { pos: [0, 0.11, 0.112], scale: [0.18, 0.035, 0.014] });
    put(torso, G.box, 0xf4f0e4, { pos: [-0.085, -0.02, 0.112], scale: [0.028, 0.24, 0.014] });
    put(torso, G.box, 0xf4f0e4, { pos: [0.085, -0.02, 0.112], scale: [0.028, 0.24, 0.014] });
    put(torso, G.sphere, 0xf4f0e4, { pos: [0, 0.06, 0.122], scale: [0.035, 0.045, 0.012] });
  },
  basketballAway(torso) {
    put(torso, G.cyl, 0x245b86, { pos: [0, 0, 0], scale: [0.174, 0.3, 0.124] });
    put(torso, G.box, 0xffd166, { pos: [0, 0.11, 0.112], scale: [0.18, 0.035, 0.014] });
    put(torso, G.box, 0xffd166, { pos: [-0.085, -0.02, 0.112], scale: [0.028, 0.24, 0.014] });
    put(torso, G.box, 0xffd166, { pos: [0.085, -0.02, 0.112], scale: [0.028, 0.24, 0.014] });
    put(torso, G.sphere, 0xffd166, { pos: [0, 0.06, 0.122], scale: [0.035, 0.045, 0.012] });
  },
  leatherVest(torso) {
    put(torso, G.cyl, 0x2a2019, { pos: [0, 0, 0], scale: [0.19, 0.3, 0.134] });
    put(torso, G.box, 0x5a3b22, { pos: [0, 0.02, 0.126], scale: [0.16, 0.24, 0.02] });
    put(torso, G.sphere, 0xc9ced6, { pos: [0.1, 0.09, 0.11], scale: [0.035, 0.035, 0.012] });
  },
  tornShirt(torso) {
    put(torso, G.cyl, 0xcdbb96, { pos: [0, 0, 0], scale: [0.172, 0.31, 0.124] });
    for (let i = 0; i < 4; i += 1) {
      put(torso, G.cone, 0xcdbb96, {
        pos: [-0.1 + i * 0.07, -0.17, 0.06],
        scale: [0.03, 0.09, 0.03],
        rot: [3.14, 0, 0],
      });
    }
    put(torso, G.torus, 0x8a6a35, { pos: [0, -0.12, 0], scale: [0.18, 0.18, 0.12], rot: [1.57, 0, 0] });
  },
  hawaiianShirt(torso) {
    put(torso, G.cyl, 0x2f8f8a, { pos: [0, 0, 0], scale: [0.176, 0.32, 0.126] });
    const dots = [[-0.1, 0.06], [0.02, 0.13], [0.11, 0.02], [-0.05, -0.06], [0.08, -0.12], [-0.13, -0.13]];
    for (const [x, y] of dots) {
      put(torso, G.sphere, 0xffd166, { pos: [x, y, 0.122], scale: [0.022, 0.022, 0.01] });
      put(torso, G.sphere, 0xff7ab8, { pos: [x + 0.02, y - 0.02, 0.121], scale: [0.014, 0.014, 0.008] });
    }
  },
  chromeArmor(torso) {
    put(torso, G.box, 0xb9c3cc, { pos: [0, 0.02, 0.1], scale: [0.3, 0.26, 0.08] });
    put(torso, G.box, 0x8c97a3, { pos: [0, 0.15, 0.02], scale: [0.34, 0.06, 0.19] });
    put(torso, G.sphere, 0x7df0ff, { pos: [0, 0.03, 0.15], scale: [0.045, 0.045, 0.02] });
    for (const sx of [-1, 1]) {
      put(torso, G.box, 0x8c97a3, { pos: [sx * 0.16, 0.13, 0], scale: [0.09, 0.14, 0.18] });
    }
  },
  skeletonRibs(torso) {
    put(torso, G.sphere, 0xe8e2d2, { pos: [0, 0, 0], scale: [0.115, 0.28, 0.075] });
    for (let i = 0; i < 4; i += 1) {
      put(torso, G.torus, 0xd8d2c2, {
        pos: [0, 0.09 - i * 0.06, 0.07],
        scale: [0.13 - i * 0.008, 0.055, 0.125],
        rot: [1.5, 0, 0],
      });
    }
    put(torso, G.box, 0xf0ead8, { pos: [0, 0.02, 0.09], scale: [0.035, 0.32, 0.03] });
    for (const sx of [-1, 1]) {
      put(torso, G.box, 0xd8d2c2, { pos: [sx * 0.12, 0.12, 0], scale: [0.03, 0.06, 0.14] });
    }
  },
};

/* ------------------------------------------------------------- accessories */

const EXTRAS = {
  scarf(torso) {
    put(torso, G.cyl, 0xd8394a, { pos: [0, 0.19, 0], scale: [0.13, 0.06, 0.11] });
    put(torso, G.box, 0xd8394a, { pos: [0.13, 0.06, -0.12], scale: [0.07, 0.3, 0.02], rot: [0, 0, -0.5] });
  },
  bandana(torso) {
    put(torso, G.cyl, 0xd8394a, { pos: [0, 0.19, 0], scale: [0.125, 0.055, 0.11] });
    put(torso, G.cone, 0xd8394a, { pos: [0, 0.13, 0.1], scale: [0.06, 0.08, 0.03], rot: [3.14, 0, 0] });
  },
  stethoscope(torso) {
    // tubing round the neck, a Y at the sternum, chest piece on the left
    put(torso, G.torus, 0x2a2f36, { pos: [0, 0.175, 0.015], scale: [0.098, 0.09, 0.05], rot: [1.45, 0, 0] });
    for (const sx of [-1, 1]) {
      put(torso, G.cyl, 0x2a2f36, { pos: [sx * 0.05, 0.09, 0.132], scale: [0.008, 0.15, 0.008], rot: [0.1, 0, sx * -0.2] });
    }
    put(torso, G.cyl, 0x2a2f36, { pos: [0.032, 0.0, 0.14], scale: [0.008, 0.15, 0.008], rot: [0.1, 0, -0.26] });
    put(torso, G.cyl, 0xc9ced6, { pos: [0.045, -0.065, 0.15], scale: [0.03, 0.016, 0.03], rot: [1.4, 0, 0] });
  },
  tie(torso) {
    // knot at the collar, tapered blade hanging over the shirt. The blade sits
    // ON the shirt panel (z 0.150): at 0.162 it floated a centimetre off the chest.
    put(torso, G.box, 0x8a1c2b, { pos: [0, 0.164, 0.152], scale: [0.030, 0.036, 0.016] });
    put(torso, G.taper, 0x8a1c2b, { pos: [0, 0.062, 0.150], scale: [0.032, 0.19, 0.008] });
    put(torso, G.box, 0x7a1522, { pos: [0, 0.055, 0.155], scale: [0.010, 0.13, 0.003], rot: [0, 0, 0.06] });
  },
  lanyard(torso) {
    put(torso, G.box, 0x2f8f8a, { pos: [0, 0.16, 0.128], scale: [0.08, 0.02, 0.01] });
    put(torso, G.box, 0xf4f6f8, { pos: [0, 0.05, 0.14], scale: [0.06, 0.085, 0.012] });
    put(torso, G.box, 0x2f8f8a, { pos: [0, 0.11, 0.136], scale: [0.012, 0.15, 0.01], rot: [0, 0, 0.2] });
    put(torso, G.box, 0x2f8f8a, { pos: [0, 0.11, 0.136], scale: [0.012, 0.15, 0.01], rot: [0, 0, -0.2] });
  },
  chain(neck) {
    put(neck, G.torus, 0xc9ced6, { pos: [0, 0.02, 0.02], scale: [0.09, 0.06, 0.09], rot: [1.3, 0, 0] });
  },
  backpack(torso) {
    put(torso, G.box, 0x5a4a28, { pos: [0, 0.0, -0.16], scale: [0.26, 0.3, 0.12] });
    put(torso, G.box, 0x6b5a3c, { pos: [0, 0.02, -0.225], scale: [0.2, 0.18, 0.03] });
    for (const sx of [-1, 1]) {
      put(torso, G.box, 0x3f3420, { pos: [sx * 0.11, 0.02, -0.02], scale: [0.035, 0.26, 0.03] });
    }
  },
  camera(torso) {
    // a tourist camera on a neck strap: a body, a lens ring, a flash and the
    // strap that runs over both shoulders, so it hangs on the chest
    put(torso, G.box, 0x1b1f26, { pos: [0, -0.06, 0.155], scale: [0.13, 0.085, 0.055] });
    put(torso, G.box, 0x2c323a, { pos: [0, -0.02, 0.15], scale: [0.06, 0.02, 0.05] });
    put(torso, G.cyl, 0x3a4652, { pos: [0, -0.06, 0.19], scale: [0.032, 0.03, 0.032], rot: [1.57, 0, 0] });
    put(torso, G.cyl, 0x0f1218, { pos: [0, -0.06, 0.205], scale: [0.022, 0.02, 0.022], rot: [1.57, 0, 0] });
    put(torso, G.box, 0xf4f6f8, { pos: [0.045, -0.015, 0.157], scale: [0.03, 0.014, 0.03] });
    // the strap: two bands from the camera up over the shoulders
    for (const sx of [-1, 1]) {
      put(torso, G.box, 0x8a5a2b, { pos: [sx * 0.045, 0.09, 0.115], scale: [0.014, 0.19, 0.012], rot: [0, 0, sx * 0.42] });
      put(torso, G.box, 0x8a5a2b, { pos: [sx * 0.1, 0.17, 0.05], scale: [0.014, 0.1, 0.012], rot: [0.5, 0, sx * 0.3] });
    }
  },
  mug(hand) {
    put(hand, G.cyl, 0xf4f6f8, { pos: [0, -0.16, 0.03], scale: [0.04, 0.075, 0.04] });
    put(hand, G.torus, 0xf4f6f8, { pos: [0.04, -0.16, 0.03], scale: [0.03, 0.03, 0.02], rot: [1.57, 0, 0] });
  },
  gloves(handL, handR) {
    for (const h of [handL, handR]) {
      put(h, G.sphere, 0x15181d, { pos: [0, -0.13, 0.004], scale: [0.055, 0.06, 0.05] });
      put(h, G.cyl, 0x15181d, { pos: [0, -0.05, 0], scale: [0.052, 0.06, 0.052] });
    }
  },
  examGloves(handL, handR) {
    // thin nitrile gloves: pale blue over the hand with a cuffed wrist
    for (const h of [handL, handR]) {
      // a cuff of nitrile at the wrist: no mitten over the fingers
      put(h, G.cyl, 0xa8c8d8, { pos: [0, -0.088, 0.002], scale: [0.053, 0.075, 0.053] });
      put(h, G.torus, 0x9fbfd0, { pos: [0, -0.052, 0.002], scale: [0.054, 0.054, 0.012], rot: [1.57, 0, 0] });
    }
  },
  boots(shinL, shinR) {
    for (const s of [shinL, shinR]) {
      put(s, G.box, 0x3a2a1c, { pos: [0, -0.14, 0.03], scale: [0.115, 0.16, 0.22] });
      put(s, G.box, 0x2a1f16, { pos: [0, -0.2, 0.03], scale: [0.12, 0.03, 0.23] });
    }
  },
  kneePads(thighL, thighR) {
    for (const t of [thighL, thighR]) {
      put(t, G.sphere, 0x2a2f36, { pos: [0, -0.15, 0.05], scale: [0.075, 0.085, 0.06] });
    }
  },
  visor(head) {
    put(head, G.box, 0x0f1218, { pos: [0, 0.03, 0.1], scale: [0.17, 0.06, 0.05] });
    put(head, G.box, 0x39e0c0, { pos: [0, 0.035, 0.126], scale: [0.13, 0.018, 0.01] });
  },
};

/* ------------------------------------------------- Part 2 character kits */

/* Swimwear, built on the same wearable-parts convention as every other piece:
 * they are fitted shells over the body, so a swimmer is the same anatomy as the
 * hero, just not wearing trousers. */
const trunksFor = (color, accent = 0xf7f3ea) => (out) => {
  const p = stageOf(out, 'pelvis');
  put(p, G.cyl, color, { pos: [0, -0.005, 0], scale: [0.152, 0.2, 0.112] });
  put(p, G.box, accent, { pos: [0, 0.088, 0.108], scale: [0.2, 0.032, 0.018] });
  for (const name of ['thighL', 'thighR']) {
    const thigh = stageOf(out, name);
    put(thigh, G.cyl, color, { pos: [0, 0.122, 0], scale: [0.092, 0.115, 0.092] });
    put(thigh, G.cyl, accent, { pos: [0, 0.045, 0], scale: [0.094, 0.016, 0.094] });
  }
};

const onePieceFor = (color, accent = 0xf7f3ea) => (out) => {
  put(stageOf(out, 'pelvis'), G.cyl, color, { pos: [0, -0.01, 0], scale: [0.154, 0.23, 0.113] });
  const t = stageOf(out, 'torso');
  put(t, G.cyl, color, { pos: [0, -0.015, 0], scale: [0.18, 0.29, 0.129] });
  put(t, G.box, accent, { pos: [0, 0.05, 0.131], scale: [0.09, 0.028, 0.012] });
  for (const sx of [-1, 1]) put(t, G.box, color, { pos: [sx * 0.075, 0.165, 0.02], scale: [0.036, 0.13, 0.1] });
};

const rashGuardFor = (color, accent = 0xf7f3ea) => (out) => {
  const t = stageOf(out, 'torso');
  put(t, G.cyl, color, { pos: [0, 0, 0], scale: [0.179, 0.31, 0.127] });
  put(t, G.box, accent, { pos: [0, 0.09, 0.129], scale: [0.12, 0.028, 0.012] });
  for (const name of ['armUL', 'armUR']) {
    put(stageOf(out, name), G.cyl, color, { pos: [0, 0.05, 0], scale: [0.075, 0.12, 0.075] });
  }
};

const kidSwimFor = (color, accent = 0xffd75e) => (out) => {
  const p = stageOf(out, 'pelvis');
  put(p, G.cyl, color, { pos: [0, -0.005, 0], scale: [0.14, 0.19, 0.105] });
  put(p, G.box, accent, { pos: [0, 0.08, 0.1], scale: [0.18, 0.03, 0.016] });
  for (const name of ['thighL', 'thighR']) {
    put(stageOf(out, name), G.cyl, color, { pos: [0, 0.115, 0], scale: [0.085, 0.1, 0.085] });
  }
  // inflatable armbands: the universal sign of a small person in water
  for (const name of ['armUL', 'armUR']) {
    put(stageOf(out, name), G.torus, accent, { pos: [0, 0.03, 0], scale: [0.085, 0.085, 0.085], rot: [1.57, 0, 0] });
  }
};

const FULL = {
  /* -- Chrome Reaper: exposed industrial frame, dark chrome, glowing eyes */
  reaperHead(out) {
    const h = stageOf(out, 'head');
    put(h, G.sphere, 0x8894a0, { pos: [0, 0.018, -0.004], scale: [0.127, 0.133, 0.13] });
    put(h, G.box, 0x626e7a, { pos: [0, -0.07, 0.045], scale: [0.155, 0.07, 0.115] });
    put(h, G.box, 0x4a5560, { pos: [0, 0.055, 0.088], scale: [0.2, 0.05, 0.06] });
    for (const sx of [-1, 1]) {
      put(h, G.box, 0x9df6ff, { glow: true, pos: [sx * 0.046, 0.028, 0.113], scale: [0.05, 0.018, 0.014] });
      put(h, G.cyl, 0x626e7a, { pos: [sx * 0.117, 0.0, 0], scale: [0.032, 0.05, 0.032], rot: [0, 0, 1.57] });
      for (let i = 0; i < 3; i += 1) {
        put(h, G.box, 0x35404a, { pos: [sx * 0.085, -0.03 - i * 0.02, 0.095], scale: [0.045, 0.008, 0.012] });
      }
    }
    put(h, G.cyl, 0xb4c0cc, { pos: [0, 0.155, -0.03], scale: [0.012, 0.07, 0.012] });
    put(h, G.sphere, 0xff4d4d, { pos: [0, 0.2, -0.03], scale: [0.02, 0.02, 0.02] });
    put(h, G.box, 0x9a5f36, { pos: [0.105, 0.06, 0.05], scale: [0.03, 0.03, 0.012] });
  },
  reaperFrame(out) {
    const t = stageOf(out, 'torso');
    put(t, G.box, 0x75828f, { pos: [0, 0, 0.03], scale: [0.075, 0.44, 0.06] });
    for (let i = 0; i < 4; i += 1) {
      put(t, G.torus, 0xa6b4c2, {
        pos: [0, 0.13 - i * 0.075, 0.01], scale: [0.185 - i * 0.01, 0.085, 0.16], rot: [1.5, 0, 0],
      });
    }
    put(t, G.sphere, 0x9df6ff, { glow: true, pos: [0, 0.0, 0.1], scale: [0.045, 0.045, 0.03] });
    put(t, G.torus, 0x8894a0, { pos: [0, 0.0, 0.085], scale: [0.07, 0.07, 0.05], rot: [1.5, 0, 0] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0x8894a0, { pos: [sx * 0.115, 0.06, 0.07], scale: [0.09, 0.2, 0.05], rot: [0, 0, sx * 0.08] });
      put(t, G.box, 0x75828f, { pos: [sx * 0.155, 0.16, 0], scale: [0.1, 0.05, 0.19], rot: [0, 0, sx * -0.18] });
      put(t, G.cyl, 0x3a4550, { pos: [sx * 0.055, 0.08, 0.12], scale: [0.012, 0.2, 0.012], rot: [0, 0, sx * 0.3] });
      put(t, G.box, 0x9a5f36, { pos: [sx * 0.13, -0.12, 0.09], scale: [0.04, 0.03, 0.012] });
    }
    put(t, G.cyl, 0x626e7a, { pos: [0, 0.21, 0], scale: [0.055, 0.06, 0.055] });
  },
  reaperJoints(out) {
    for (const name of ['armLL', 'armLR']) {
      put(stageOf(out, name), G.torus, 0xb4c0cc, { pos: [0, -0.02, 0], scale: [0.062, 0.062, 0.05], rot: [1.57, 0, 0] });
    }
    for (const name of ['shinL', 'shinR']) {
      put(stageOf(out, name), G.torus, 0xb4c0cc, { pos: [0, 0.04, 0], scale: [0.078, 0.078, 0.05], rot: [1.57, 0, 0] });
    }
    for (const name of ['armUL', 'armUR']) {
      put(stageOf(out, name), G.sphere, 0x8894a0, { pos: [0, 0.125, 0], scale: [0.08, 0.075, 0.08] });
    }
    for (const name of ['thighL', 'thighR']) {
      put(stageOf(out, name), G.box, 0x75828f, { pos: [0, -0.06, 0.02], scale: [0.09, 0.14, 0.07] });
    }
  },

  /* -- Dusty Drifter: worn olive shirt, utility belt, satchel */
  oliveShirt(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x6b6a45, { pos: [0, 0, 0], scale: [0.176, 0.32, 0.126] });
    put(t, G.box, 0x5a5a38, { pos: [0, 0.14, 0.06], scale: [0.14, 0.06, 0.12] });
    put(t, G.box, 0x4a4a30, { pos: [0, 0, 0.124], scale: [0.02, 0.29, 0.012] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0x5f5e3d, { pos: [sx * 0.075, 0.055, 0.121], scale: [0.075, 0.08, 0.014] });
      put(t, G.box, 0x4a4a30, { pos: [sx * 0.075, 0.092, 0.128], scale: [0.072, 0.016, 0.008] });
    }
    put(t, G.box, 0x7a4a2a, { pos: [-0.11, -0.19, 0.08], scale: [0.05, 0.04, 0.014] });
    for (const name of ['armLL', 'armLR']) {
      put(stageOf(out, name), G.cyl, 0x6b6a45, { pos: [0, 0.055, 0], scale: [0.058, 0.055, 0.058] });
    }
  },
  utilityBelt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0x4a3524, { pos: [0, 0.075, 0], scale: [0.155, 0.05, 0.115] });
    put(p, G.box, 0xd9b44a, { pos: [0, 0.075, 0.108], scale: [0.055, 0.05, 0.018] });
    for (const sx of [-1, 1]) {
      put(p, G.box, 0x5a4028, { pos: [sx * 0.115, 0.06, 0.05], scale: [0.065, 0.085, 0.05] });
      put(p, G.box, 0x3a2a1c, { pos: [sx * 0.115, 0.09, 0.078], scale: [0.06, 0.02, 0.016] });
    }
    put(p, G.cyl, 0x8c97a3, { pos: [-0.14, -0.01, 0.02], scale: [0.035, 0.07, 0.035] });
  },
  satchel(out) {
    const t = stageOf(out, 'torso');
    put(t, G.box, 0x4a3524, { pos: [0.02, 0.02, 0.118], scale: [0.055, 0.36, 0.022], rot: [0, 0, 0.66] });
    put(t, G.box, 0x5a4028, { pos: [-0.17, -0.19, 0.02], scale: [0.12, 0.14, 0.085] });
    put(t, G.box, 0x4a3524, { pos: [-0.17, -0.135, 0.03], scale: [0.125, 0.045, 0.09] });
    put(t, G.box, 0xd9b44a, { pos: [-0.17, -0.145, 0.075], scale: [0.03, 0.02, 0.012] });
  },

  /* -- Emerald Ace: green fantasy adventurer */
  greenTunic(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x2f6b3a, { pos: [0, 0, 0], scale: [0.178, 0.33, 0.128] });
    put(t, G.box, 0x24512e, { pos: [0, 0.18, -0.02], scale: [0.28, 0.09, 0.18], rot: [-0.15, 0, 0] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0xd9b44a, { pos: [sx * 0.04, 0.08, 0.128], scale: [0.016, 0.16, 0.012], rot: [0, 0, sx * 0.42] });
    }
    put(t, G.sphere, 0xd9b44a, { pos: [0, 0.15, 0.13], scale: [0.03, 0.03, 0.014] });
    put(t, G.cyl, 0x5a3a20, { pos: [0, -0.13, 0], scale: [0.185, 0.05, 0.135] });
    put(t, G.box, 0xd9b44a, { pos: [0, -0.13, 0.132], scale: [0.05, 0.045, 0.014] });
    put(t, G.cone, 0x24512e, { pos: [0.04, -0.24, 0.1], scale: [0.07, 0.12, 0.05], rot: [0.1, 0, 0.2] });
  },
  fantasyBelt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0x5a3a20, { pos: [0, 0.08, 0], scale: [0.15, 0.045, 0.11] });
    put(p, G.box, 0xd9b44a, { pos: [0, 0.08, 0.104], scale: [0.045, 0.04, 0.016] });
    put(p, G.box, 0x4a2f1a, { pos: [0.11, -0.02, 0.06], scale: [0.045, 0.14, 0.025], rot: [0, 0, -0.1] });
  },
  tallBoots(out) {
    for (const name of ['shinL', 'shinR']) {
      const s = stageOf(out, name);
      put(s, G.cyl, 0x4a3524, { pos: [0, 0.03, 0], scale: [0.078, 0.26, 0.078] });
      put(s, G.cyl, 0x5a4028, { pos: [0, 0.12, 0], scale: [0.092, 0.05, 0.092] });
      put(s, G.box, 0x3a2a1c, { pos: [0, -0.15, 0.045], scale: [0.105, 0.09, 0.2] });
    }
  },
  pauldron(out) {
    const a = stageOf(out, 'armUR');
    put(a, G.box, 0x5a3a22, { pos: [0, 0.14, 0], scale: [0.1, 0.05, 0.15], rot: [0, 0, -0.2] });
    put(a, G.box, 0x4a2f1c, { pos: [0, 0.1, 0], scale: [0.09, 0.03, 0.14], rot: [0, 0, -0.2] });
    const t = stageOf(out, 'torso');
    put(t, G.box, 0x5a3a22, { pos: [0.1, 0.12, 0.07], scale: [0.06, 0.26, 0.02], rot: [0, 0, -0.35] });
    // short cape behind the shoulders
    put(t, G.box, 0x24512e, { pos: [0, -0.1, -0.175], scale: [0.3, 0.46, 0.02], rot: [0.3, 0, 0] });
  },

  /* -- Viper Vale: teal top, shorts, straps */
  tealTop(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x1f8a8a, { pos: [0, 0, 0], scale: [0.174, 0.3, 0.124] });
    put(t, G.box, 0x14706f, { pos: [0, 0, 0.123], scale: [0.016, 0.27, 0.012] });
    put(t, G.box, 0x14706f, { pos: [0, 0.135, 0.05], scale: [0.11, 0.045, 0.11] });
    for (const name of ['armUL', 'armUR']) {
      put(stageOf(out, name), G.cyl, 0x1f8a8a, { pos: [0, 0.06, 0], scale: [0.069, 0.1, 0.069] });
    }
  },
  shorts(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0x22262c, { pos: [0, -0.01, 0], scale: [0.148, 0.2, 0.108] });
    put(p, G.box, 0x14181d, { pos: [0, 0.085, 0], scale: [0.28, 0.04, 0.21] });
    put(p, G.box, 0xd9b44a, { pos: [0, 0.085, 0.112], scale: [0.04, 0.035, 0.014] });
    for (const name of ['thighL', 'thighR']) {
      put(stageOf(out, name), G.cyl, 0x22262c, { pos: [0, 0.13, 0], scale: [0.09, 0.1, 0.09] });
    }
  },
  thighStrap(out) {
    const t = stageOf(out, 'thighR');
    put(t, G.cyl, 0x2a2f36, { pos: [0, -0.08, 0], scale: [0.09, 0.032, 0.09] });
    put(t, G.box, 0x3a4148, { pos: [0.06, -0.08, 0.055], scale: [0.04, 0.06, 0.035] });
  },
  chestStrap(out) {
    const t = stageOf(out, 'torso');
    put(t, G.box, 0x2a2f36, { pos: [0.0, 0.03, 0.126], scale: [0.055, 0.34, 0.02], rot: [0, 0, 0.72] });
    put(t, G.box, 0x3a4148, { pos: [0.09, -0.05, 0.14], scale: [0.05, 0.06, 0.03] });
  },

  /* -- Jungle Jinx: green wrap, leaf skirt, ornaments */
  jungleTop(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x3a7a44, { pos: [0, 0, 0], scale: [0.172, 0.28, 0.122] });
    put(t, G.box, 0x2f6337, { pos: [0, 0.06, 0.12], scale: [0.24, 0.07, 0.02], rot: [0, 0, 0.2] });
    put(t, G.sphere, 0xd9b44a, { pos: [0.08, 0.1, 0.12], scale: [0.028, 0.028, 0.016] });
    for (let i = 0; i < 5; i += 1) {
      put(t, G.cone, 0x4a8a3a, { pos: [-0.13 + i * 0.065, -0.14, 0.1], scale: [0.032, 0.09, 0.02], rot: [0, 0, 0.15] });
    }
    for (const name of ['armLL', 'armLR']) {
      put(stageOf(out, name), G.cyl, 0x3a7a44, { pos: [0, 0.06, 0], scale: [0.056, 0.05, 0.056] });
    }
  },
  leafSkirt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0x2f6337, { pos: [0, 0.04, 0], scale: [0.148, 0.09, 0.105] });
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      put(p, G.cone, i % 2 ? 0x4a8a3a : 0x3a7a44, {
        pos: [Math.cos(a) * 0.135, -0.09, Math.sin(a) * 0.1],
        scale: [0.035, 0.16, 0.03],
        rot: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3],
      });
    }
  },
  ornamentBelt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0xd9b44a, { pos: [0, 0.085, 0], scale: [0.155, 0.035, 0.113] });
    for (let i = 0; i < 5; i += 1) {
      put(p, G.sphere, i % 2 ? 0xd9b44a : 0xff7ab8, { pos: [-0.1 + i * 0.05, 0.04, 0.105], scale: [0.016, 0.02, 0.012] });
    }
    put(p, G.box, 0x8a1c2b, { pos: [0.13, 0.0, 0.05], scale: [0.04, 0.1, 0.02], rot: [0, 0, -0.2] });
  },
  armBands(out) {
    for (const name of ['armUL', 'armUR']) {
      put(stageOf(out, name), G.cyl, 0xd9b44a, { pos: [0, 0.02, 0], scale: [0.072, 0.03, 0.072] });
    }
  },

  /* -- Jack Crash: brown leather jacket, dark pants */
  leatherJacket(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x5a3a22, { pos: [0, 0, 0], scale: [0.184, 0.34, 0.133] });
    put(t, G.box, 0x22262c, { pos: [0, 0.08, 0.136], scale: [0.1, 0.17, 0.018] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0x4a2f1c, { pos: [sx * 0.052, 0.07, 0.14], scale: [0.07, 0.26, 0.024], rot: [0, 0, sx * 0.22] });
      put(t, G.box, 0x4a2f1c, { pos: [sx * 0.145, 0.16, 0], scale: [0.07, 0.045, 0.16] });
    }
    put(t, G.box, 0x3a2516, { pos: [0, 0.175, -0.02], scale: [0.2, 0.055, 0.14], rot: [-0.1, 0, 0] });
    put(t, G.box, 0x8c97a3, { pos: [0, 0, 0.15], scale: [0.012, 0.3, 0.012] });
    put(t, G.box, 0x3a2516, { pos: [0, -0.16, 0], scale: [0.3, 0.045, 0.24] });
    put(t, G.box, 0x7a4a2a, { pos: [0.1, -0.08, 0.135], scale: [0.05, 0.03, 0.012] });
  },

  /* -- Riot Rex: punk vest, piercings */
  punkVest(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x14181d, { pos: [0, 0, 0], scale: [0.19, 0.3, 0.134] });
    put(t, G.cyl, 0x2a2f36, { pos: [0, 0.02, 0.06], scale: [0.11, 0.26, 0.085] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0x0d1013, { pos: [sx * 0.06, 0.05, 0.128], scale: [0.07, 0.24, 0.018], rot: [0, 0, sx * 0.1] });
    }
    const patches = [[-0.1, 0.1, 0xd8394a], [0.09, -0.02, 0xffd166], [-0.08, -0.1, 0x2fb7a8], [0.11, 0.13, 0x9c8a5a]];
    for (const [x, y, c] of patches) {
      put(t, G.box, c, { pos: [x, y, 0.135], scale: [0.06, 0.05, 0.01], rot: [0, 0, 0.2] });
    }
    for (let i = 0; i < 3; i += 1) {
      put(t, G.cyl, 0xc9ced6, { pos: [-0.14 + i * 0.04, -0.13, 0.13], scale: [0.006, 0.05, 0.006], rot: [0, 0, 0.5] });
    }
    for (let i = 0; i < 4; i += 1) {
      put(t, G.cone, 0xc9ced6, { pos: [-0.09 + i * 0.06, 0.13, 0.126], scale: [0.014, 0.035, 0.014] });
    }
  },
  piercings(out) {
    const h = stageOf(out, 'head');
    for (const sx of [-1, 1]) {
      put(h, G.torus, 0xc9ced6, { pos: [sx * 0.086, -0.012, 0.000], scale: [0.022, 0.022, 0.014], rot: [0, 1.57, 0] });
    }
    put(h, G.torus, 0xc9ced6, { pos: [0.010, -0.030, 0.100], scale: [0.011, 0.011, 0.008], rot: [0.4, 0, 0] });
  },

  /* -- Crash Nurse: retro white dress, clipboard */
  retroNurse(out) {
    const t = stageOf(out, 'torso');
    const p = stageOf(out, 'pelvis');
    // fitted bodice with a collar, red neckline and a buttoned placket
    put(t, G.cyl, 0xf7f9fb, { pos: [0, 0.02, 0], scale: [0.17, 0.4, 0.122] });
    put(t, G.cyl, 0xe8eef4, { pos: [0, 0.205, 0], scale: [0.082, 0.045, 0.072] });
    put(t, G.box, 0xd8394a, { pos: [0, 0.182, 0.12], scale: [0.078, 0.011, 0.012] });
    put(t, G.box, 0xe3e9ef, { pos: [0, 0.0, 0.121], scale: [0.028, 0.3, 0.008] });
    for (let i = 0; i < 3; i += 1) {
      put(t, G.sphere, 0xd8394a, { pos: [0, 0.09 - i * 0.085, 0.128], scale: [0.012, 0.012, 0.008] });
    }
    // chest pocket with the ward cross, and the staff badge
    put(t, G.box, 0xf7f9fb, { pos: [0.084, 0.02, 0.126], scale: [0.062, 0.065, 0.01] });
    put(t, G.box, 0xd8394a, { pos: [0.084, 0.024, 0.132], scale: [0.036, 0.011, 0.008] });
    put(t, G.box, 0xd8394a, { pos: [0.084, 0.024, 0.132], scale: [0.011, 0.036, 0.008] });
    put(t, G.box, 0xf7f9fb, { pos: [-0.092, 0.075, 0.126], scale: [0.052, 0.066, 0.008] });
    put(t, G.box, 0x2f8f8a, { pos: [-0.092, 0.098, 0.131], scale: [0.052, 0.014, 0.006] });
    put(t, G.box, 0xb9c3cc, { pos: [-0.092, 0.066, 0.131], scale: [0.036, 0.02, 0.006] });
    put(p, G.cyl, 0xd8394a, { pos: [0, 0.095, 0], scale: [0.176, 0.036, 0.148] });
    // a real skirt instead of white trousers: it hangs off the pelvis, above the knee,
    // and rises high enough to meet the bodice so no waistband shows through
    put(p, G.taper, 0xf7f9fb, { pos: [0, -0.13, 0.005], scale: [0.25, 0.46, 0.185] });
    put(p, G.cyl, 0xd8394a, { pos: [0, -0.352, 0.005], scale: [0.252, 0.016, 0.188] });
    // short cap sleeves: a deltoid cap plus a tapered band, no floating cuff
    for (const name of ['armUL', 'armUR']) {
      const arm = stageOf(out, name);
      put(arm, G.sphere, 0xf7f9fb, { pos: [0, 0.168, 0], scale: [0.066, 0.058, 0.065] });
      put(arm, G.cyl, 0xf7f9fb, { pos: [0, 0.105, 0], scale: [0.058, 0.13, 0.058] });
    }
  },
  clipboard(out) {
    const a = stageOf(out, 'armLL');
    // carried in the left hand: the board hangs from the palm, its top edge
    // inside the closed fingers, and the face of it rests against the hip
    // turned a little out of the body, so the board reads as a board from the
    // front instead of an edge, with its top corner inside the closed fingers
    const tiltZ = 0.085;
    const rot = [0.12, -0.5, 0.06];
    put(a, G.box, 0x8a5a2b, { pos: [0.004, -0.19, tiltZ], scale: [0.155, 0.225, 0.014], rot });
    put(a, G.box, 0xf7f8fa, { pos: [0.004, -0.195, tiltZ + 0.011], scale: [0.132, 0.195, 0.006], rot });
    put(a, G.box, 0x8c97a3, { pos: [0.004, -0.068, tiltZ + 0.006], scale: [0.078, 0.022, 0.012], rot });
    for (let i = 0; i < 4; i += 1) {
      put(a, G.box, 0xb9c3cc, { pos: [-0.006, -0.24 + i * 0.042, tiltZ + 0.017], scale: [0.09, 0.004, 0.003], rot });
    }
    put(a, G.cyl, 0x2f8f8a, { pos: [0.058, -0.12, tiltZ + 0.02], scale: [0.008, 0.11, 0.008], rot: [0.12, -0.5, 0.5] });
  },

  /* -- Midnight Mercy: gothic coat, choker, dark makeup */
  gothicCoat(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x15121c, { pos: [0, -0.02, 0], scale: [0.196, 0.4, 0.138] });
    put(t, G.cyl, 0x2a2340, { pos: [0, 0.02, 0.06], scale: [0.11, 0.26, 0.08] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0x0f0d14, { pos: [sx * 0.075, 0.06, 0.13], scale: [0.06, 0.3, 0.02], rot: [0, 0, sx * 0.12] });
      put(t, G.cone, 0x15121c, { pos: [sx * 0.15, 0.19, -0.01], scale: [0.07, 0.17, 0.07], rot: [0, 0, sx * 0.25] });
      put(t, G.sphere, 0xc9ced6, { pos: [sx * 0.07, 0.04, 0.135], scale: [0.014, 0.014, 0.01] });
      put(t, G.sphere, 0xc9ced6, { pos: [sx * 0.07, -0.06, 0.135], scale: [0.014, 0.014, 0.01] });
    }
    put(t, G.cone, 0x15121c, { pos: [0.08, -0.32, 0.06], scale: [0.16, 0.18, 0.08], rot: [3.14, 0, 0.2] });
    put(t, G.box, 0x2a2340, { pos: [0, -0.14, 0.125], scale: [0.24, 0.035, 0.02] });
  },
  choker(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x0f0d14, { pos: [0, 0.185, 0], scale: [0.062, 0.03, 0.06] });
    put(t, G.sphere, 0xc9ced6, { pos: [0, 0.17, 0.055], scale: [0.018, 0.022, 0.012] });
  },
  gothicFace() {
    // Dark brows and lipstick are painted into the face texture now; the old
    // floating boxes sat off the curved face and read as loose bars.
  },

  /* -- Bonehead: visible bones, mismatched bits, a bow tie */
  skeletonLimbs(out) {
    const BONE = 0xe8e2d2;
    const OLD = 0xd8cbaa;
    for (const [name, side] of [['armUL', 1], ['armUR', -1]]) {
      const a = stageOf(out, name);
      put(a, G.sphere, BONE, { pos: [0, 0.13, 0], scale: [0.07, 0.065, 0.07] });
      put(a, G.cyl, side > 0 ? BONE : OLD, { pos: [0, 0.02, 0], scale: [0.048, 0.24, 0.048] });
      put(a, G.sphere, BONE, { pos: [0, -0.12, 0], scale: [0.055, 0.055, 0.055] });
    }
    for (const name of ['armLL', 'armLR']) {
      const a = stageOf(out, name);
      put(a, G.cyl, BONE, { pos: [0, 0.02, 0], scale: [0.042, 0.22, 0.042] });
      put(a, G.box, BONE, { pos: [0, -0.115, 0.01], scale: [0.075, 0.07, 0.04] });
      for (let i = 0; i < 3; i += 1) {
        put(a, G.box, BONE, { pos: [-0.025 + i * 0.024, -0.17, 0.02], scale: [0.018, 0.06, 0.02] });
      }
    }
    for (const [name, tint] of [['thighL', OLD], ['thighR', BONE]]) {
      const t = stageOf(out, name);
      put(t, G.cyl, tint, { pos: [0, 0.01, 0], scale: [0.062, 0.34, 0.062] });
      put(t, G.sphere, BONE, { pos: [0, -0.16, 0], scale: [0.075, 0.07, 0.075] });
    }
    for (const name of ['shinL', 'shinR']) {
      const s = stageOf(out, name);
      put(s, G.cyl, BONE, { pos: [0, 0.02, 0], scale: [0.052, 0.3, 0.052] });
      put(s, G.sphere, BONE, { pos: [0, -0.14, 0], scale: [0.06, 0.055, 0.06] });
      for (let i = 0; i < 3; i += 1) {
        put(s, G.box, BONE, { pos: [-0.03 + i * 0.03, -0.18, 0.11], scale: [0.024, 0.035, 0.09] });
      }
    }
    const p = stageOf(out, 'pelvis');
    put(p, G.box, BONE, { pos: [0, -0.02, 0], scale: [0.25, 0.1, 0.17] });
    for (const sx of [-1, 1]) {
      put(p, G.sphere, BONE, { pos: [sx * 0.11, -0.06, 0], scale: [0.06, 0.06, 0.06] });
    }
  },
  boneAccessory(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cone, 0x1a1f24, { pos: [-0.04, 0.2, 0.11], scale: [0.05, 0.07, 0.02], rot: [0, 0, 1.57] });
    put(t, G.cone, 0x1a1f24, { pos: [0.04, 0.2, 0.11], scale: [0.05, 0.07, 0.02], rot: [0, 0, -1.57] });
    put(t, G.box, 0x1a1f24, { pos: [0, 0.2, 0.115], scale: [0.032, 0.035, 0.025] });
    put(t, G.cone, 0xd8cbaa, { pos: [0.12, 0.02, 0.11], scale: [0.03, 0.08, 0.025], rot: [0, 0, 0.5] });
    const h = stageOf(out, 'head');
    put(h, G.box, 0xffd166, { pos: [0.03, -0.062, 0.104], scale: [0.018, 0.022, 0.01] });
    put(h, G.box, 0x2a2622, { pos: [-0.06, 0.075, 0.088], scale: [0.008, 0.05, 0.008], rot: [0, 0, 0.5] });
    put(h, G.box, 0x2a2622, { pos: [0.07, 0.05, 0.09], scale: [0.008, 0.04, 0.008], rot: [0, 0, -0.4] });
    put(h, G.box, 0x2a2622, { pos: [0.052, 0.096, 0.06], scale: [0.008, 0.03, 0.008], rot: [0, 0, 0.2] });
  },

  /* -- Captain Catastrophe: tricorn, coat, sash, eyepatch */
  pirateHat(out) {
    const h = stageOf(out, 'head');
    // the brim sits ON the hair, not above it: a tricorn rests on the crown
    put(h, G.cyl, 0x1a2430, { pos: [0, 0.046, 0], scale: [0.27, 0.018, 0.26] });
    put(h, G.cyl, 0x1a2430, { pos: [0, 0.096, 0], scale: [0.145, 0.1, 0.135] });
    put(h, G.cyl, 0xd9b44a, { pos: [0, 0.053, 0], scale: [0.15, 0.022, 0.14] });
    for (const [x, rot] of [[-0.2, 0.5], [0.2, -0.5], [0, 0.2]]) {
      put(h, G.box, 0x131a24, {
        pos: [x, 0.101, -0.05 + Math.abs(x) * 0.4], scale: [0.13, 0.11, 0.02], rot: [0, 0, rot],
      });
    }
    put(h, G.box, 0xd9b44a, { pos: [0, 0.111, 0.14], scale: [0.05, 0.05, 0.012], rot: [0, 0, 0.78] });
    put(h, G.box, 0xd9b44a, { pos: [0, 0.111, 0.142], scale: [0.05, 0.05, 0.012], rot: [0, 0, -0.78] });
    put(h, G.cone, 0xd8394a, { pos: [0.15, 0.05, -0.08], scale: [0.03, 0.16, 0.03], rot: [0, 0, -0.7] });
  },
  pirateCoat(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x1d3a5c, { pos: [0, -0.02, 0], scale: [0.196, 0.4, 0.136] });
    put(t, G.cyl, 0xe8e2d2, { pos: [0, 0.02, 0.075], scale: [0.11, 0.27, 0.08] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0x152c46, { pos: [sx * 0.065, 0.06, 0.132], scale: [0.07, 0.3, 0.022], rot: [0, 0, sx * 0.16] });
      for (let i = 0; i < 3; i += 1) {
        put(t, G.sphere, 0xd9b44a, { pos: [sx * 0.055, 0.09 - i * 0.08, 0.15], scale: [0.018, 0.018, 0.012] });
      }
      put(t, G.box, 0xd9b44a, { pos: [sx * 0.16, 0.18, 0], scale: [0.1, 0.035, 0.14] });
      put(t, G.sphere, 0xd9b44a, { pos: [sx * 0.21, 0.19, 0], scale: [0.028, 0.02, 0.028] });
      put(t, G.cyl, 0xd8394a, { pos: [sx * 0.09, 0.01, 0], scale: [0.088, 0.06, 0.088] });
    }
    put(t, G.cone, 0x1d3a5c, { pos: [0, 0.2, -0.01], scale: [0.2, 0.14, 0.16] });
    put(t, G.cone, 0x152c46, { pos: [0.07, -0.37, 0.04], scale: [0.17, 0.2, 0.09], rot: [3.14, 0, 0.16] });
    put(t, G.box, 0x152c46, { pos: [0, -0.18, 0], scale: [0.4, 0.05, 0.29] });
  },
  pirateBelt(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0x3a2a1c, { pos: [0, 0.075, 0], scale: [0.158, 0.06, 0.116] });
    put(p, G.box, 0xd9b44a, { pos: [0, 0.075, 0.112], scale: [0.075, 0.065, 0.02] });
    put(p, G.box, 0x8a1c2b, { pos: [0.11, -0.04, 0.06], scale: [0.07, 0.2, 0.02], rot: [0, 0, -0.15] });
    put(p, G.box, 0x3a2a1c, { pos: [-0.12, 0.02, 0.06], scale: [0.06, 0.1, 0.04] });
  },
  eyepatch(out) {
    const h = stageOf(out, 'head');
    put(h, G.sphere, 0x0f0d14, { pos: [0.046, 0.03, 0.105], scale: [0.045, 0.036, 0.012] });
    put(h, G.cyl, 0x0f0d14, { pos: [0, 0.038, 0], scale: [0.119, 0.014, 0.119] });
  },

  /* -- The 9-to-5er: watch, loafers, briefcase */
  briefcase(out) {
    const a = stageOf(out, 'armLR');
    const tilt = 0.05;
    // a proper hinged case: lid, body, base rail, two clasps and a nameplate.
    // It hangs in front of the leg with the handle closed inside the hand.
    put(a, G.box, 0x4a3a28, { pos: [0.012, -0.262, 0.105], scale: [0.235, 0.185, 0.070], rot: [0, 0.1, tilt] });
    put(a, G.box, 0x5c4a34, { pos: [0.012, -0.169, 0.105], scale: [0.237, 0.026, 0.073], rot: [0, 0.1, tilt] });
    put(a, G.box, 0x3a2c1e, { pos: [0.012, -0.353, 0.105], scale: [0.237, 0.022, 0.073], rot: [0, 0.1, tilt] });
    for (const sx of [-1, 1]) {
      put(a, G.box, 0xc9a24a, { pos: [sx * 0.068 + 0.012, -0.18, 0.141], scale: [0.036, 0.024, 0.012], rot: [0, 0.1, tilt] });
      put(a, G.box, 0x3a2c1e, { pos: [sx * 0.104 + 0.012, -0.348, 0.141], scale: [0.025, 0.038, 0.014], rot: [0, 0.1, tilt] });
    }
    // the handle passes through the closed hand
    put(a, G.torus, 0x2e2418, { pos: [0.012, -0.14, 0.1], scale: [0.048, 0.047, 0.024], rot: [0, 0.1, tilt] });
    put(a, G.box, 0xc9a24a, { pos: [0.012, -0.247, 0.141], scale: [0.052, 0.018, 0.005], rot: [0, 0.1, tilt] });
  },
  watch(out) {
    const a = stageOf(out, 'armLL');
    put(a, G.cyl, 0x2a2f36, { pos: [0, -0.075, 0], scale: [0.056, 0.022, 0.056] });
    put(a, G.box, 0xf4f6f8, { pos: [0, -0.075, 0.05], scale: [0.032, 0.032, 0.01] });
    put(a, G.box, 0x8c97a3, { pos: [0, -0.075, 0.058], scale: [0.012, 0.008, 0.004] });
  },
  officeShoes(out) {
    for (const name of ['shinL', 'shinR']) {
      const s = stageOf(out, name);
      // low black oxford, sized to sit over the sculpted shoe rather than inside it
      put(s, G.box, 0x141920, { pos: [0, -0.198, 0.06], scale: [0.148, 0.048, 0.312] });
      put(s, G.box, 0x2b333d, { pos: [0, -0.105, 0.05], scale: [0.142, 0.15, 0.272] });
      put(s, G.box, 0x1b222a, { pos: [0, -0.118, 0.1], scale: [0.072, 0.026, 0.08], rot: [0.24, 0, 0] });
      put(s, G.box, 0x3a444f, { pos: [0, -0.113, 0.01], scale: [0.115, 0.014, 0.07] });
    }
  },

  officeSuit(out) {
    const t = stageOf(out, 'torso');
    const NAVY = 0x232c39;
    const DARK = 0x1a212b;
    const SHIRT = 0xeef3f8;
    // the jacket is a shell around the body, open across the chest, not two slabs
    put(t, G.cyl, NAVY, { pos: [0, 0.0, 0], scale: [0.188, 0.44, 0.142] });
    // the shirt showing through the opening: collar, placket, buttons, pocket
    put(t, G.box, SHIRT, { pos: [0, 0.02, 0.138], scale: [0.112, 0.37, 0.014] });
    put(t, G.cyl, 0xf7fafc, { pos: [0, 0.215, 0.005], scale: [0.078, 0.04, 0.07] });
    put(t, G.box, 0xdfe7ee, { pos: [0, 0.02, 0.146], scale: [0.026, 0.28, 0.008] });
    for (let i = 0; i < 4; i += 1) {
      put(t, G.sphere, 0x9fb0c0, { pos: [0, 0.1 - i * 0.065, 0.151], scale: [0.009, 0.009, 0.006] });
    }
    put(t, G.box, SHIRT, { pos: [0.085, 0.08, 0.147], scale: [0.045, 0.055, 0.008] });
    // lapels: two dark blades crossing the shirt opening in a V
    for (const sx of [-1, 1]) {
      put(t, G.box, DARK, { pos: [sx * 0.062, 0.12, 0.149], scale: [0.05, 0.17, 0.016], rot: [0, 0, sx * 0.55] });
      put(t, G.box, DARK, { pos: [sx * 0.052, 0.195, 0.086], scale: [0.06, 0.05, 0.03], rot: [0, 0, sx * 0.3] });
      put(t, G.box, DARK, { pos: [sx * 0.095, -0.13, -0.02], scale: [0.02, 0.3, 0.1] });
    }
    put(t, G.box, DARK, { pos: [0, 0.21, -0.02], scale: [0.13, 0.05, 0.13] });
    put(t, G.sphere, 0xd9b44a, { pos: [0, -0.075, 0.154], scale: [0.013, 0.013, 0.008] });
    // cuffs of the shirt at the wrists, below the jacket sleeve
    for (const name of ['armLL', 'armLR']) {
      put(stageOf(out, name), G.cyl, 0xf7fafc, { pos: [0, -0.155, 0], scale: [0.062, 0.026, 0.062] });
    }
    // jacket sleeves in two pieces, so the elbow hinge keeps working
    for (const [name, y, h, r] of [['armUL', 0.025, 0.32, 0.068], ['armUR', 0.025, 0.32, 0.068], ['armLL', -0.01, 0.3, 0.06], ['armLR', -0.01, 0.3, 0.06]]) {
      const arm = stageOf(out, name);
      put(arm, G.cyl, NAVY, { pos: [0, y, 0], scale: [r, h, r] });
      // a padded elbow bridges the two sleeve halves when the hinge opens
      put(arm, G.sphere, NAVY, { pos: [0, 0.14, 0], scale: [r * 0.98, r * 0.9, r * 0.98] });
    }
    // a rounded shoulder joins the sleeve to the jacket instead of a flat cut
    for (const name of ['armUL', 'armUR']) {
      put(stageOf(out, name), G.sphere, NAVY, { pos: [0, 0.155, 0], scale: [0.068, 0.06, 0.067] });
    }
  },

  /* -- Throttle: full racing suit and helmet */
  racingSuit(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0xff7a1f, { pos: [0, 0, 0], scale: [0.18, 0.33, 0.13] });
    put(t, G.box, 0xf4f6f8, { pos: [0, 0.02, 0.126], scale: [0.03, 0.3, 0.014], rot: [0, 0, 0.25] });
    put(t, G.box, 0x1a1f24, { pos: [0, -0.14, 0], scale: [0.31, 0.045, 0.23] });
    put(t, G.box, 0xf4f6f8, { pos: [0.09, 0.06, 0.133], scale: [0.07, 0.07, 0.012] });
    put(t, G.box, 0x1a1f24, { pos: [0.09, 0.06, 0.142], scale: [0.018, 0.05, 0.006] });
    put(t, G.box, 0x1a1f24, { pos: [0.112, 0.06, 0.142], scale: [0.018, 0.05, 0.006] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0xf4f6f8, { pos: [sx * 0.13, -0.01, 0.09], scale: [0.05, 0.12, 0.012] });
      put(t, G.box, 0x2f8f8a, { pos: [sx * 0.06, 0.1, 0.132], scale: [0.05, 0.04, 0.01] });
    }
    for (const name of ['armUL', 'armUR']) {
      put(stageOf(out, name), G.cyl, 0xff7a1f, { pos: [0, 0.02, 0], scale: [0.068, 0.2, 0.068] });
    }
    for (const name of ['thighL', 'thighR']) {
      put(stageOf(out, name), G.box, 0x1a1f24, { pos: [0, -0.15, 0.06], scale: [0.09, 0.09, 0.04] });
    }
  },
  racingHelmet(out) {
    const h = stageOf(out, 'head');
    put(h, G.sphere, 0xff7a1f, { pos: [0, 0.015, 0], scale: [0.145, 0.15, 0.15] });
    put(h, G.box, 0xf4f6f8, { pos: [0, 0.15, 0.0], scale: [0.05, 0.02, 0.24] });
    put(h, G.box, 0x1a1f24, { pos: [0, 0.03, 0.115], scale: [0.19, 0.085, 0.07] });
    put(h, G.box, 0x7df0ff, { pos: [0, 0.035, 0.15], scale: [0.15, 0.035, 0.012] });
    put(h, G.box, 0xff7a1f, { pos: [0, -0.05, 0.13], scale: [0.16, 0.05, 0.05] });
    put(h, G.box, 0x1a1f24, { pos: [0, 0.08, -0.14], scale: [0.16, 0.09, 0.02], rot: [0.4, 0, 0] });
  },

  /* -- Castaway: gown, casts, bandages */
  hospitalGown(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0xcfe0ea, { pos: [0, 0, 0], scale: [0.184, 0.33, 0.132] });
    put(t, G.box, 0xb8ccd8, { pos: [0, 0.02, 0.132], scale: [0.02, 0.3, 0.012] });
    put(t, G.box, 0xb8ccd8, { pos: [0, 0.16, 0.04], scale: [0.16, 0.05, 0.13] });
    for (const sx of [-1, 1]) {
      put(t, G.box, 0xf4f6f8, { pos: [sx * 0.06, 0.13, 0.1], scale: [0.05, 0.03, 0.02] });
    }
    put(t, G.cone, 0xcfe0ea, { pos: [0.05, -0.34, 0.06], scale: [0.15, 0.16, 0.08], rot: [3.14, 0, 0.2] });
  },
  armCast(out) {
    const a = stageOf(out, 'armLR');
    put(a, G.cyl, 0xf4f0e4, { pos: [0, 0.0, 0], scale: [0.072, 0.26, 0.072] });
    put(a, G.sphere, 0xf4f0e4, { pos: [0, -0.13, 0.01], scale: [0.075, 0.075, 0.06] });
    put(a, G.box, 0xd8394a, { pos: [0, -0.04, 0.06], scale: [0.03, 0.012, 0.008] });
    put(a, G.box, 0x2a2f36, { pos: [0.02, 0.02, 0.062], scale: [0.02, 0.014, 0.008], rot: [0, 0, 0.4] });
    put(stageOf(out, 'armUR'), G.cyl, 0xe8dcc4, { pos: [0, 0.03, 0], scale: [0.07, 0.08, 0.07] });
    const t = stageOf(out, 'torso');
    put(t, G.box, 0xe8dcc4, { pos: [0.04, 0.06, 0.135], scale: [0.06, 0.34, 0.016], rot: [0, 0, -0.55] });
  },
  legCast(out) {
    const s = stageOf(out, 'shinL');
    put(s, G.cyl, 0xfaf6ea, { pos: [0, 0.0, 0], scale: [0.086, 0.19, 0.086] });
    put(s, G.cyl, 0xe8dcc4, { pos: [0, 0.105, 0], scale: [0.09, 0.035, 0.09] });
    put(s, G.box, 0xfaf6ea, { pos: [0, -0.145, 0.08], scale: [0.108, 0.085, 0.17] });
    put(s, G.box, 0x2a2f36, { pos: [0, -0.02, 0.075], scale: [0.05, 0.012, 0.008] });
    put(s, G.box, 0x2a2f36, { pos: [0, 0.06, 0.08], scale: [0.04, 0.012, 0.008], rot: [0, 0, 0.5] });
    put(stageOf(out, 'thighL'), G.cyl, 0xe8dcc4, { pos: [0, -0.1, 0], scale: [0.092, 0.08, 0.092] });
  },
  bandages(out) {
    const t = stageOf(out, 'torso');
    put(t, G.box, 0xe8dcc4, { pos: [0, 0.0, 0.135], scale: [0.24, 0.07, 0.016], rot: [0, 0, 0.2] });
    put(t, G.box, 0xe8dcc4, { pos: [0, -0.1, 0.132], scale: [0.24, 0.06, 0.016], rot: [0, 0, -0.2] });
    put(t, G.box, 0xd8ccb4, { pos: [0, 0.05, -0.13], scale: [0.22, 0.05, 0.014] });
    put(stageOf(out, 'armUL'), G.cyl, 0xe8dcc4, { pos: [0, 0.04, 0], scale: [0.072, 0.09, 0.072] });
  },
  headBandage(out) {
    const h = stageOf(out, 'head');
    // A narrow band across the forehead, under the hairline, so it wraps the
    // skull instead of sitting on top of it like a ring.
    put(h, G.cyl, 0xf4f0e4, { pos: [0, 0.05, 0], scale: [0.117, 0.024, 0.117] });
    put(h, G.box, 0xf4f0e4, { pos: [0.092, -0.025, 0.045], scale: [0.045, 0.06, 0.018], rot: [0, 0, 0.45] });
    put(h, G.box, 0xd8ccb4, { pos: [0.108, 0.055, 0.045], scale: [0.03, 0.028, 0.012], rot: [0, 0, 0.5] });
  },

  /* -- Vacation Disaster: shorts, sandals, shades */
  boardShorts(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0xff7ab8, { pos: [0, -0.01, 0], scale: [0.15, 0.19, 0.11] });
    put(p, G.box, 0xf4f6f8, { pos: [0, 0.08, 0.104], scale: [0.26, 0.035, 0.02] });
    for (const [x, y] of [[-0.06, -0.04], [0.05, -0.09], [0.07, 0.02], [-0.09, 0.03]]) {
      put(p, G.sphere, 0xf4f6f8, { pos: [x, y, 0.108], scale: [0.022, 0.022, 0.01] });
    }
    for (const name of ['thighL', 'thighR']) {
      put(stageOf(out, name), G.cyl, 0xff7ab8, { pos: [0, 0.12, 0], scale: [0.09, 0.11, 0.09] });
    }
  },
  sandals(out) {
    for (const name of ['shinL', 'shinR']) {
      const s = stageOf(out, name);
      put(s, G.box, 0xd9b44a, { pos: [0, -0.185, 0.05], scale: [0.11, 0.025, 0.23] });
      put(s, G.box, 0x8a5a2b, { pos: [0, -0.16, 0.04], scale: [0.1, 0.02, 0.03] });
      put(s, G.box, 0x8a5a2b, { pos: [0, -0.165, 0.09], scale: [0.02, 0.02, 0.09] });
    }
  },
  shades(out) {
    const h = stageOf(out, 'head');
    for (const sx of [-1, 1]) {
      put(h, G.box, 0x0f1218, { pos: [sx * 0.032, 0.027, 0.1035], scale: [0.032, 0.020, 0.005] });
    }
    put(h, G.box, 0x0f1218, { pos: [0, 0.031, 0.105], scale: [0.012, 0.004, 0.005] });
  },
  /* -- the water park: swimwear and lifeguards -- */
  trunksBlue: trunksFor(0x37b6e8),
  trunksPink: trunksFor(0xff7ab8),
  trunksGreen: trunksFor(0x7df0c6, 0x2f8f8a),
  trunksSun: trunksFor(0xffd75e, 0xff9a3c),
  trunksNavy: trunksFor(0x2f4f72),
  onePieceTeal: onePieceFor(0x2fb7a8),
  onePieceCoral: onePieceFor(0xff6b4a),
  onePieceMint: onePieceFor(0x7df0c6),
  onePieceNavy: onePieceFor(0x2f4f72),
  onePieceLilac: onePieceFor(0x9b7ad8),
  rashGuardAqua: rashGuardFor(0x37b6e8),
  rashGuardSun: rashGuardFor(0xffd75e, 0xff9a3c),
  kidSwimBlue: kidSwimFor(0x37b6e8, 0xffd75e),
  kidSwimPink: kidSwimFor(0xff7ab8, 0x7df0c6),
  lifeguardKit(out) {
    trunksFor(0xe8573f, 0xf7f3ea)(out);
    rashGuardFor(0xe8573f, 0xf7f3ea)(out);
    const t = stageOf(out, 'torso');
    // the cross on the chest, and the whistle they never blow in time
    put(t, G.box, 0xf7f3ea, { pos: [0, 0.04, 0.128], scale: [0.05, 0.016, 0.012], rot: [0, 0, 0.79] });
    put(t, G.box, 0xf7f3ea, { pos: [0, 0.04, 0.128], scale: [0.05, 0.016, 0.012], rot: [0, 0, -0.79] });
    put(t, G.box, 0x2a2f36, { pos: [0, 0.17, 0.075], scale: [0.1, 0.012, 0.012] });
    put(t, G.sphere, 0xd9b44a, { pos: [0, 0.13, 0.1], scale: [0.026, 0.03, 0.02] });
  },
};

/* -- Marisol Vega: glossy cherry red-carpet racing kit (fallback dressing;
   the physics hero uses the skinned Phase 9 model). */
Object.assign(FULL, {
  /* -- Vesper Hex: satin violet sweetheart corset, black shorts, purple hip drape,
        tights, platform boots, silver choker and one stage card (fallback dressing;
        the physics hero uses the skinned Phase 05 model). -- */
  satinCorset(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x70349e, { pos: [0, 0.03, 0], scale: [0.158, 0.155, 0.112] });
    put(t, G.cyl, 0xd6d8e4, { pos: [0, 0.108, 0], scale: [0.150, 0.012, 0.108] });
    put(t, G.cyl, 0xd6d8e4, { pos: [0, -0.048, 0], scale: [0.160, 0.012, 0.114] });
    put(t, G.box, 0xd6d8e4, { pos: [0, 0.03, 0.108], scale: [0.010, 0.14, 0.010] });
    put(t, G.box, 0xd6d8e4, { pos: [0.060, 0.03, 0.098], scale: [0.008, 0.13, 0.010], rot: [0, 0, 0.18] });
    put(t, G.box, 0xd6d8e4, { pos: [-0.060, 0.03, 0.098], scale: [0.008, 0.13, 0.010], rot: [0, 0, -0.18] });
  },
  hexShorts(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0x1a161e, { pos: [0, -0.04, 0], scale: [0.170, 0.24, 0.116] });
    put(p, G.box, 0xd6d8e4, { pos: [0, 0.088, 0], scale: [0.30, 0.016, 0.226] });
    for (const name of ['thighL', 'thighR']) {
      put(stageOf(out, name), G.cyl, 0x1a161e, { pos: [0, 0.17, 0], scale: [0.086, 0.11, 0.086] });
    }
  },
  hipDrape(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.box, 0x5c288e, { pos: [0.140, -0.085, 0.0], scale: [0.020, 0.32, 0.135], rot: [0.10, 0, -0.10] });
    put(p, G.box, 0xd6d8e4, { pos: [0.148, -0.240, 0.012], scale: [0.018, 0.014, 0.130], rot: [0.10, 0, -0.10] });
  },
  hexTights(out) {
    for (const name of ['thighL', 'thighR', 'shinL', 'shinR']) {
      put(stageOf(out, name), G.cyl, 0x322a3a, { pos: [0, name.startsWith('thigh') ? 0.19 : 0.18, 0], scale: [0.072, 0.20, 0.072] });
    }
  },
  platformBoots(out) {
    for (const name of ['shinL', 'shinR']) {
      const sh = stageOf(out, name);
      put(sh, G.cyl, 0x16121a, { pos: [0, 0.20, 0], scale: [0.082, 0.26, 0.082] });
      put(sh, G.box, 0x16121a, { pos: [0, -0.16, 0.05], scale: [0.082, 0.07, 0.20] });
      put(sh, G.box, 0x16121a, { pos: [0, -0.20, 0.055], scale: [0.088, 0.05, 0.22] });
      put(sh, G.box, 0x16121a, { pos: [0, -0.185, -0.04], scale: [0.052, 0.09, 0.062] });
      put(sh, G.box, 0x8a8c98, { pos: [0, 0.10, 0.082], scale: [0.030, 0.30, 0.012] });
      put(sh, G.box, 0xd6d8e4, { pos: [0, -0.02, 0.0], scale: [0.086, 0.014, 0.086] });
    }
  },
  silverChoker(out) {
    const h = stageOf(out, 'head');
    put(h, G.cyl, 0x18121e, { pos: [0, 0.02, 0.004], scale: [0.054, 0.014, 0.054] });
    put(h, G.box, 0xd6d8e4, { pos: [0, 0.015, 0.058], scale: [0.014, 0.026, 0.010], rot: [0, 0, 0.79] });
  },
  stageCard(out) {
    const hand = stageOf(out, 'armLR');
    put(hand, G.box, 0x4a1c7c, { pos: [0, -0.13, 0.070], scale: [0.066, 0.098, 0.006], rot: [0, 0, 0.14] });
    put(hand, G.box, 0xd6d8e4, { pos: [0, -0.13, 0.075], scale: [0.034, 0.034, 0.004], rot: [0, 0, 0.93] });
  },
  redCarpetTop(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0xc21a26, { pos: [0, 0.02, 0], scale: [0.168, 0.19, 0.118] });
    put(t, G.box, 0xffc24a, { pos: [0, 0.02, 0.121], scale: [0.016, 0.18, 0.012] });
    put(t, G.box, 0xf2e6cc, { pos: [0.075, 0.02, 0.112], scale: [0.014, 0.17, 0.01], rot: [0, 0, -0.18] });
    put(t, G.box, 0xf2e6cc, { pos: [-0.075, 0.02, 0.112], scale: [0.014, 0.17, 0.01], rot: [0, 0, 0.18] });
    put(t, G.cyl, 0xc21a26, { pos: [0, 0.155, 0], scale: [0.108, 0.035, 0.098] });
  },
  redShorts(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cyl, 0xa8121a, { pos: [0, -0.06, 0], scale: [0.172, 0.2, 0.118] });
    put(p, G.box, 0xf2e6cc, { pos: [0, 0.065, 0], scale: [0.3, 0.022, 0.226] });
    for (const name of ['thighL', 'thighR']) {
      put(stageOf(out, name), G.cyl, 0xa8121a, { pos: [0, 0.16, 0], scale: [0.088, 0.1, 0.088] });
    }
  },
  crownShades(out) {
    const h = stageOf(out, 'head');
    put(h, G.box, 0x1a1210, { pos: [0, 0.19, 0.085], scale: [0.14, 0.036, 0.02], rot: [-0.35, 0, 0] });
    put(h, G.box, 0xffc24a, { pos: [0, 0.205, 0.078], scale: [0.15, 0.014, 0.024], rot: [-0.35, 0, 0] });
  },
  redHeels(out) {
    for (const name of ['shinL', 'shinR']) {
      const sh = stageOf(out, name);
      put(sh, G.box, 0xb0141e, { pos: [0, -0.16, 0.05], scale: [0.08, 0.05, 0.19] });
      put(sh, G.box, 0xb0141e, { pos: [0, -0.215, -0.03], scale: [0.02, 0.08, 0.02] });
      put(sh, G.cyl, 0xffc24a, { pos: [0, -0.115, 0.02], scale: [0.052, 0.016, 0.06] });
    }
  },
  checkerPanel(out) {
    const p = stageOf(out, 'pelvis');
    for (let i = 0; i < 2; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        put(p, G.box, (i + j) % 2 ? 0x14100f : 0xf4efe6, { pos: [0.14, 0.005 + j * 0.045, 0.02 - i * 0.045], scale: [0.016, 0.045, 0.045] });
      }
    }
  },

  /* -- Simone Sparks: turquoise cropped performance shell with an ivory and
        tangerine V, pleated skort over shorts, colour-block wrist cuffs,
        high-top court sneakers, orange right and teal left ribbon poms and a
        ponytail cuff (fallback dressing; the physics hero uses the skinned
        Phase 06 model). -- */
  croppedShell(out) {
    const t = stageOf(out, 'torso');
    put(t, G.cyl, 0x12b5b0, { pos: [0, 0.095, 0], scale: [0.150, 0.080, 0.114] });
    put(t, G.box, 0xfff1d6, { pos: [0.044, 0.095, 0.104], scale: [0.022, 0.135, 0.012], rot: [0, 0, 0.58] });
    put(t, G.box, 0xfff1d6, { pos: [-0.044, 0.095, 0.104], scale: [0.022, 0.135, 0.012], rot: [0, 0, -0.58] });
    put(t, G.box, 0xfa7a26, { pos: [0.050, 0.095, 0.106], scale: [0.008, 0.146, 0.012], rot: [0, 0, 0.58] });
    put(t, G.box, 0xfa7a26, { pos: [-0.050, 0.095, 0.106], scale: [0.008, 0.146, 0.012], rot: [0, 0, -0.58] });
    put(t, G.box, 0xfff1d6, { pos: [0.044, 0.095, -0.104], scale: [0.022, 0.135, 0.012], rot: [0, 0, -0.58] });
    put(t, G.box, 0xfff1d6, { pos: [-0.044, 0.095, -0.104], scale: [0.022, 0.135, 0.012], rot: [0, 0, 0.58] });
  },
  pleatedSkort(out) {
    const p = stageOf(out, 'pelvis');
    put(p, G.cone, 0x12b5b0, { pos: [0, -0.08, 0], scale: [0.205, 0.105, 0.165], rot: [Math.PI, 0, 0] });
    put(p, G.cyl, 0xfff1d6, { pos: [0, 0.100, 0], scale: [0.140, 0.012, 0.108] });
    for (const name of ['thighL', 'thighR']) {
      put(stageOf(out, name), G.cyl, 0x0e6b70, { pos: [0, 0.215, 0], scale: [0.080, 0.075, 0.084] });
    }
  },
  wristCuffs(out) {
    put(stageOf(out, 'armLL'), G.cyl, 0x12b5b0, { pos: [0, 0.14, 0], scale: [0.052, 0.038, 0.052] });
    put(stageOf(out, 'armLL'), G.cyl, 0xfff1d6, { pos: [0, 0.14, 0], scale: [0.053, 0.010, 0.053] });
    put(stageOf(out, 'armLR'), G.cyl, 0xfa7a26, { pos: [0, 0.14, 0], scale: [0.052, 0.038, 0.052] });
    put(stageOf(out, 'armLR'), G.cyl, 0xfff1d6, { pos: [0, 0.14, 0], scale: [0.053, 0.010, 0.053] });
  },
  courtSneakers(out) {
    for (const name of ['shinL', 'shinR']) {
      const sh = stageOf(out, name);
      put(sh, G.cyl, 0xf2f0e8, { pos: [0, 0.235, 0], scale: [0.062, 0.060, 0.064] });
      put(sh, G.box, 0xf2f0e8, { pos: [0, -0.165, 0.045], scale: [0.080, 0.070, 0.190] });
      put(sh, G.box, 0x12b5b0, { pos: [0, 0.182, 0], scale: [0.066, 0.014, 0.068] });
      put(sh, G.box, 0xfa7a26, { pos: [0, -0.140, 0.045], scale: [0.084, 0.012, 0.194] });
    }
  },
  poms(out) {
    put(stageOf(out, 'armLR'), G.sphere, 0xfa7a26, { pos: [-0.040, -0.070, 0.020], scale: [0.070, 0.070, 0.070] });
    put(stageOf(out, 'armLL'), G.sphere, 0x12b5b0, { pos: [0.040, -0.070, 0.020], scale: [0.070, 0.070, 0.070] });
  },
  ponyCuff(out) {
    put(stageOf(out, 'head'), G.torus, 0xea741e, { pos: [0, 0.150, -0.070], scale: [0.050, 0.050, 0.050], rot: [0.5, 0, 0] });
    put(stageOf(out, 'head'), G.sphere, 0x1c1210, { pos: [0, 0.190, -0.110], scale: [0.075, 0.080, 0.075] });
  },
});

export const COSTUME_PIECES = new Set([
  ...Object.keys(WARDROBE),
  ...Object.keys(HATS),
  ...Object.keys(COATS),
  ...Object.keys(EXTRAS),
  ...Object.keys(FULL),
]);

export function dressCharacter(out, spec = {}) {
  geos();
  const piece = (name) => {
    // A tailored piece wins: it is cut from the body profile, so it fits the
    // sculpted torso and limbs. The primitive sets below remain for the crowd,
    // whose bodies are built on the simpler rig.
    if (dressPiece(out, name, spec)) return;
    if (FULL[name]) FULL[name](out);
    else if (HATS[name]) HATS[name](stageOf(out, 'head'));
    else if (COATS[name]) COATS[name](stageOf(out, 'torso'));
    else if (EXTRAS[name]) {
      const extra = EXTRAS[name];
      if (name === 'boots') extra(stageOf(out, 'shinL'), stageOf(out, 'shinR'));
      else if (name === 'kneePads') extra(stageOf(out, 'thighL'), stageOf(out, 'thighR'));
      else if (name === 'gloves' || name === 'examGloves') extra(stageOf(out, 'armLL'), stageOf(out, 'armLR'));
      else if (name === 'mug') extra(stageOf(out, 'armLR'));
      else if (name === 'visor') extra(stageOf(out, 'head'));
      else extra(stageOf(out, 'torso'));
    }
  };
  for (const name of spec.costume || []) piece(name);
  return out;
}
