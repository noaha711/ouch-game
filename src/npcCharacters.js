// Citizens built on the Phase 3 character pipeline.
//
// The crowd used to wear the Phase 2 body: correct proportions but blocky forms
// and a face made of stuck-on primitives. This module maps a citizen identity
// (body build, face, hair, skin, outfit) onto the prototype-B pipeline — the one
// chosen in the Phase 3 comparison — and adds the accessories that make a street
// or a water park read as a place with people in it.
//
// Every citizen still builds into the same eleven ragdoll bodies, so collision,
// ragdolling, the pose system and the score hooks are untouched.
import * as THREE from 'three';
import { buildPrototypeCharacter, piece, matrix, sphere, loftY } from './prototypeCharacters.js';

/* Body builds. Height is fixed by the rig, so variety comes from girth,
 * shoulder width and head size — the three things that actually read at distance. */
const BUILDS = {
  average: { girth: 1.0, shoulder: 1.0, head: 1.0, belly: 0.0 },
  slim: { girth: 0.9, shoulder: 0.93, head: 1.0, belly: 0.0 },
  stocky: { girth: 1.12, shoulder: 1.06, head: 1.02, belly: 0.5 },
  heavy: { girth: 1.22, shoulder: 1.03, head: 1.02, belly: 1.0 },
  tall: { girth: 0.97, shoulder: 1.03, head: 0.95, belly: 0.0 },
  wiry: { girth: 0.86, shoulder: 0.9, head: 0.99, belly: 0.0 },
  athletic: { girth: 1.04, shoulder: 1.12, head: 0.97, belly: 0.0 },
  curvy: { girth: 1.09, shoulder: 0.95, head: 1.0, belly: 0.25 },
};

const SWIM_KEYS = ['trunks', 'onePiece', 'rashGuard', 'kidSwim', 'lifeguardKit'];
const COAT_KEYS = ['cloak', 'poncho', 'junkyardSuit'];
const JACKET_KEYS = ['flightJacket', 'leatherVest', 'studdedVest', 'basketball'];

function colorOf(hex) {
  return new THREE.Color(hex);
}

function shift(hex, target, amount) {
  return colorOf(hex).lerp(colorOf(target), amount).getHex();
}

function lighten(hex, amount = 0.18) {
  return shift(hex, 0xffffff, amount);
}

function darken(hex, amount = 0.22) {
  return shift(hex, 0x000000, amount);
}

/** Pick the outfit pipeline the identity's costume list implies. */
function wearFor(identity) {
  const keys = identity.costume || [];
  if (keys.includes('hoodie')) return 'hoodie';
  if (keys.some((k) => SWIM_KEYS.some((s) => k.startsWith(s)))) return 'swim';
  if (keys.some((k) => COAT_KEYS.some((s) => k.startsWith(s)))) return 'c';
  if (keys.some((k) => JACKET_KEYS.some((s) => k.startsWith(s)))) return 'b';
  if (keys.some((k) => k === 'officeShirt' || k === 'tie')) return 'shirt';
  return 'a';
}

function has(identity, ...names) {
  return (identity.costume || []).some((k) => names.includes(k));
}

/**
 * Accessories are geometry hung on the body they belong to. They are part of the
 * same merged buffer, so a cap costs triangles but never a draw call.
 */
function accessoryPart(identity) {
  const keys = identity.costume || [];
  return (partName) => {
    const out = [];
    const cloth = identity.palette.tank;
    if (partName === 'head') {
      if (has(identity, 'flightCap', 'nurseCap')) {
        const capColor = has(identity, 'nurseCap') ? 0xf4f6f8 : darken(cloth, 0.25);
        out.push(piece(sphere(0.094, 0.058, 0.100, 18, 10), capColor, 'cloth',
          matrix(0, 0.128, -0.002)));
        out.push(piece(new THREE.BoxGeometry(0.150, 0.012, 0.070), capColor, 'cloth',
          matrix(0, 0.104, 0.070, 0.10, 0, 0)));
      } else if (has(identity, 'hardHat')) {
        // a hard hat: yellow dome, a proud brim all the way round, one rib over
        // the crown. The shape is what reads from the sling, not the label.
        out.push(piece(sphere(0.082, 0.056, 0.086, 16, 10), 0xf2c230, 'rubber',
          matrix(0, 0.126, 0.000)));
        out.push(piece(new THREE.CylinderGeometry(0.118, 0.124, 0.012, 20), 0xf2c230, 'rubber',
          matrix(0, 0.100, 0.004, 0.03, 0, 0)));
        out.push(piece(new THREE.BoxGeometry(0.028, 0.010, 0.150), 0xe0ae24, 'rubber',
          matrix(0, 0.170, 0.000)));
      } else if (has(identity, 'sunHat', 'cowboyHat', 'pithHelmet')) {
        const hatColor = has(identity, 'pithHelmet') ? 0xd9c9a3 : 0xe6d6ae;
        out.push(piece(new THREE.CylinderGeometry(0.140, 0.148, 0.010, 20), hatColor, 'cloth',
          matrix(0, 0.104, 0.004, 0.04, 0, 0)));
        out.push(piece(sphere(0.074, 0.042, 0.078, 16, 10), hatColor, 'cloth',
          matrix(0, 0.126, 0.000)));
      } else if (has(identity, 'sunVisor')) {
        out.push(piece(new THREE.CylinderGeometry(0.100, 0.104, 0.014, 18), cloth, 'cloth',
          matrix(0, 0.132, 0, 0.05, 0, 0)));
        out.push(piece(new THREE.BoxGeometry(0.140, 0.008, 0.060), cloth, 'cloth',
          matrix(0, 0.126, 0.082, 0.12, 0, 0)));
      }
      if (has(identity, 'shades')) {
        // proud of the painted face, or the lenses sink into the head and the
        // citizen reads as if they were never wearing any
        for (const sx of [-1, 1]) {
          out.push(piece(new THREE.BoxGeometry(0.040, 0.020, 0.007), 0x11151a, 'glass',
            matrix(sx * 0.031, 0.016, 0.104)));
        }
        out.push(piece(new THREE.BoxGeometry(0.022, 0.005, 0.005), 0x11151a, 'glass',
          matrix(0, 0.020, 0.104)));
      }
      if (has(identity, 'swimCap')) {
        out.push(piece(sphere(0.088, 0.062, 0.092, 16, 10), lighten(cloth, 0.1), 'rubber',
          matrix(0, 0.120, 0.000)));
      }
      if (has(identity, 'studdedBand')) {
        out.push(piece(new THREE.TorusGeometry(0.086, 0.008, 6, 16), 0x1b1b22, 'leather',
          matrix(0, 0.086, 0, Math.PI / 2, 0, 0)));
      }
      if (has(identity, 'bandana')) {
        // a tied band across the forehead, with the knot at the back
        out.push(piece(new THREE.TorusGeometry(0.090, 0.017, 6, 18), 0x9b3b3b, 'cloth',
          matrix(0, 0.072, 0, Math.PI / 2, 0, 0)));
        out.push(piece(new THREE.BoxGeometry(0.040, 0.030, 0.020), 0x9b3b3b, 'cloth',
          matrix(0, 0.070, -0.092, 0.2, 0, 0)));
      }
      if (has(identity, 'motoHelmet')) {
        // a full-face helmet: the racer is the one citizen who shows no face. The
        // shell is wider than the skull so it covers the hair as well, and the
        // chin bar closes the front.
        out.push(piece(sphere(0.120, 0.130, 0.118, 16, 12), 0x1b1f26, 'rubber',
          matrix(0, 0.056, -0.006)));
        out.push(piece(new THREE.BoxGeometry(0.172, 0.064, 0.022), 0x2f6fb0, 'glass',
          matrix(0, 0.050, 0.104, 0.04, 0, 0)));
        out.push(piece(new THREE.BoxGeometry(0.132, 0.046, 0.058), 0x1b1f26, 'rubber',
          matrix(0, -0.052, 0.060)));
      }
      if (keys.includes('choker')) {
        out.push(piece(new THREE.TorusGeometry(0.052, 0.006, 5, 14), 0x1a1620, 'leather',
          matrix(0, -0.070, 0, Math.PI / 2, 0, 0)));
      }
    }
    if (partName === 'torso') {
      if (has(identity, 'backpack', 'satchel')) {
        const bag = has(identity, 'satchel') ? 0x6b4a2f : 0x2b3440;
        out.push(piece(new THREE.BoxGeometry(0.150, 0.190, 0.075), bag, 'leather',
          matrix(0, 0.010, -0.118, 0.05, 0, 0)));
        if (has(identity, 'backpack')) {
          out.push(piece(new THREE.BoxGeometry(0.020, 0.120, 0.016), bag, 'leather',
            matrix(-0.060, 0.030, 0.070)));
          out.push(piece(new THREE.BoxGeometry(0.020, 0.120, 0.016), bag, 'leather',
            matrix(0.060, 0.030, 0.070)));
        }
      }
      if (has(identity, 'lifeguardKit')) {
        out.push(piece(new THREE.BoxGeometry(0.120, 0.120, 0.006), 0xe23b3b, 'cloth',
          matrix(0, 0.030, 0.114, 0, 0, 0)));
        out.push(piece(new THREE.BoxGeometry(0.020, 0.100, 0.004), 0xf4f6f8, 'cloth',
          matrix(0, 0.030, 0.118)));
        out.push(piece(new THREE.BoxGeometry(0.070, 0.018, 0.004), 0xf4f6f8, 'cloth',
          matrix(0, 0.036, 0.118)));
        out.push(piece(new THREE.TorusGeometry(0.036, 0.004, 5, 12), 0xd9d5c8, 'metal',
          matrix(0, 0.150, 0.086, 1.1, 0, 0)));
      }
      if (has(identity, 'utilityBelt', 'chestStrap')) {
        out.push(piece(new THREE.BoxGeometry(0.210, 0.026, 0.012), 0x4a3524, 'leather',
          matrix(0, -0.130, 0.104, 0, 0, 0)));
      }
      if (has(identity, 'hiVis')) {
        // hi-vis tabard: a bright front and back panel with two reflective bands
        for (const sz of [1, -1]) {
          out.push(piece(new THREE.BoxGeometry(0.170, 0.210, 0.012), 0xf07a1e, 'cloth',
            matrix(0, 0.000, sz * 0.100, 0, 0, 0)));
          for (const sy of [0.052, -0.040]) {
            out.push(piece(new THREE.BoxGeometry(0.176, 0.022, 0.006), 0xe8f2a8, 'cloth',
              matrix(0, sy, sz * 0.108)));
          }
        }
        for (const sx of [-1, 1]) {
          out.push(piece(new THREE.BoxGeometry(0.026, 0.180, 0.180), 0xf07a1e, 'cloth',
            matrix(sx * 0.084, 0.000, 0)));
        }
      }
      if (has(identity, 'towel')) {
        out.push(piece(new THREE.BoxGeometry(0.120, 0.230, 0.010), 0xf0e2c8, 'cloth',
          matrix(-0.060, 0.030, -0.100, 0.06, 0, 0.10)));
      }
      if (has(identity, 'scarf')) {
        out.push(piece(new THREE.TorusGeometry(0.062, 0.014, 6, 16), 0x9b3b3b, 'cloth',
          matrix(0, 0.168, 0.002, Math.PI / 2, 0, 0)));
      }
      if (has(identity, 'camera')) {
        // a tourist camera on a neck strap: body, lens ring, flash and the strap
        out.push(piece(new THREE.BoxGeometry(0.086, 0.060, 0.040), 0x22262c, 'rubber',
          matrix(0, 0.020, 0.108)));
        out.push(piece(new THREE.CylinderGeometry(0.026, 0.028, 0.030, 14), 0x14181d, 'metal',
          matrix(0, 0.020, 0.132, Math.PI / 2, 0, 0)));
        out.push(piece(new THREE.CylinderGeometry(0.017, 0.017, 0.006, 12), 0x9fd8ff, 'glass',
          matrix(0, 0.020, 0.148, Math.PI / 2, 0, 0)));
        out.push(piece(new THREE.BoxGeometry(0.030, 0.014, 0.010), 0xe8e2d4, 'cloth',
          matrix(0, 0.052, 0.108)));
        for (const sx of [-1, 1]) {
          out.push(piece(new THREE.BoxGeometry(0.014, 0.160, 0.010), 0x2a2320, 'leather',
            matrix(sx * 0.058, 0.105, 0.098, 0.20, 0, sx * 0.15)));
        }
      }
      if (has(identity, 'lanyard')) {
        // a staff pass: two thin straps over the chest and the card between them
        for (const sx of [-1, 1]) {
          out.push(piece(new THREE.BoxGeometry(0.010, 0.150, 0.006), 0x2f6fb0, 'cloth',
            matrix(sx * 0.030, 0.100, 0.096, 0.10, 0, -sx * 0.12)));
        }
        out.push(piece(new THREE.BoxGeometry(0.052, 0.070, 0.006), 0xf4f6f8, 'cloth',
          matrix(0, 0.020, 0.100)));
      }
    }
    // Props that only read on the limb that holds or wears them: gloves and a
    // watch on the hands, a briefcase hanging from the left one, knee pads on the
    // thighs. The crowd used to ignore these costume keys entirely, so a courier
    // and a punk wore the same bare hands.
    if (partName === 'armLL' || partName === 'armLR') {
      const left = partName === 'armLL';
      // the glove runs from the cuff to the last knuckle, so the hand inside it
      // is covered rather than poking out of a bracelet
      if (has(identity, 'gloves')) {
        out.push(piece(new THREE.CylinderGeometry(0.050, 0.042, 0.145, 12), 0x1b1f26, 'leather',
          matrix(0, -0.2225, 0)));
        out.push(piece(new THREE.TorusGeometry(0.049, 0.009, 6, 14), 0x14181d, 'leather',
          matrix(0, -0.152, 0, Math.PI / 2, 0, 0)));
      }
      if (has(identity, 'examGloves')) {
        out.push(piece(new THREE.CylinderGeometry(0.049, 0.041, 0.145, 12), 0xbfe3f2, 'rubber',
          matrix(0, -0.2225, 0)));
        out.push(piece(new THREE.TorusGeometry(0.048, 0.008, 6, 14), 0xa8d4e8, 'rubber',
          matrix(0, -0.152, 0, Math.PI / 2, 0, 0)));
      }
      if (left && has(identity, 'briefcase')) {
        out.push(piece(new THREE.BoxGeometry(0.150, 0.110, 0.045), 0x4a3524, 'leather',
          matrix(0, -0.300, 0.020)));
        out.push(piece(new THREE.TorusGeometry(0.026, 0.006, 5, 12), 0x2a2320, 'metal',
          matrix(0, -0.238, 0.020)));
        out.push(piece(new THREE.BoxGeometry(0.030, 0.010, 0.048), 0x8a6a35, 'metal',
          matrix(0, -0.300, 0.020)));
      }
      if (!left && has(identity, 'watch')) {
        out.push(piece(new THREE.TorusGeometry(0.036, 0.007, 6, 14), 0x2a2320, 'leather',
          matrix(0, -0.126, 0, Math.PI / 2, 0, 0)));
        out.push(piece(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 10), 0xd9d5c8, 'metal',
          matrix(0, -0.126, 0.034, Math.PI / 2, 0, 0)));
      }
    }
    if (partName === 'thighL' || partName === 'thighR') {
      if (has(identity, 'kneePads')) {
        out.push(piece(sphere(0.056, 0.062, 0.050, 12, 8), 0x22262c, 'rubber',
          matrix(0, -0.190, 0.030)));
        out.push(piece(new THREE.TorusGeometry(0.052, 0.008, 6, 14), 0x15181d, 'leather',
          matrix(0, -0.150, 0, Math.PI / 2, 0, 0)));
      }
    }
    return out;
  };
}

/** Build one citizen with the prototype body, clothing and painted face. */
export function buildNpcCharacter(parts, identity, opts = {}) {
  const build = BUILDS[identity.style.build] || BUILDS.average;
  const female = identity.style.gender === 'female';
  const wear = wearFor(identity);
  const skin = identity.palette.skin;
  const shirt = identity.palette.hoodie;
  const trouser = identity.palette.jeans;
  const shoe = identity.palette.shoe;
  const hair = identity.style.hairColor;

  const style = {
    chest: build.girth,
    waist: build.girth * (female ? 0.9 : 0.98),
    hip: build.girth * (female ? 1.07 : 1.0),
    limb: build.girth * (female ? 0.92 : 1.0),
    shoulder: build.shoulder * (female ? 0.93 : 1.0),
    head: build.head,
    hand: build.girth,
    neck: 1,
  };

  const bare = identity.palette.jeans === skin || identity.palette.hoodie === skin;
  const swim = has(identity, 'trunksBlue', 'trunksPink', 'trunksGreen', 'trunksNavy')
    || (identity.costume || []).some((k) => k.startsWith('onePiece') || k.startsWith('kidSwim') || k.startsWith('lifeguard'));
  const rashGuard = (identity.costume || []).find((k) => k.startsWith('rashGuard'));
  // Swimwear colour comes from the outfit, not the palette: a bare outfit paints
  // the whole palette in skin, which used to leave swimmers in skin-coloured
  // trunks that read as no trunks at all.
  const SWIM_COLORS = {
    trunksBlue: 0x2f6fb0, trunksPink: 0xff7ab8, trunksGreen: 0x2fa07a, trunksNavy: 0x22335c,
    onePieceTeal: 0x1f8a8a, onePieceCoral: 0xff6f61, onePieceMint: 0x8fe3c8, onePieceLilac: 0xb79ae0,
    kidSwimBlue: 0x4a8fe0, kidSwimPink: 0xff9ec4, lifeguardKit: 0xd93b3b,
  };
  const swimKey = (identity.costume || []).find((k) => SWIM_COLORS[k]);
  const swimColor = swimKey ? SWIM_COLORS[swimKey] : 0x2f6fb0;
  const onePiece = (identity.costume || []).some((k) => k.startsWith('onePiece') || k.startsWith('lifeguard'));

  const pal = {
    skin,
    skinWarm: lighten(skin, 0.08),
    lip: shift(skin, 0x8a4a44, 0.5),
    hair,
    brow: darken(hair, 0.3),
    eye: identity.style.eyeColor || 0x3a2a1e,
    shirt,
    shirtDark: darken(shirt, 0.18),
    trouser,
    trouserDark: darken(trouser, 0.2),
    leather: 0x2a2320,
    metal: 0xb9b3a4,
    sole: shoe,
    coat: shirt,
    coatDark: darken(shirt, 0.2),
    jacket: shirt,
    jacketDark: darken(shirt, 0.2),
    swimTop: rashGuard ? (rashGuard.includes('Aqua') ? 0x2fb3b0 : 0x3a6fb0) : onePiece ? swimColor : null,
    swimBottom: swim ? swimColor : (bare ? swimColor : trouser || 0x2f3742),
    tie: has(identity, 'tie') ? 0x8a2f3a : null,
    cap: shirt,
  };

  // Quantised so the crowd shares a small set of face textures instead of one
  // 192px texture per citizen: hair tone collapses to dark/mid/light and the six
  // named face shapes collapse to three families.
  const hairTone = colorOf(hair).getHSL({}).l < 0.25 ? 0 : colorOf(hair).getHSL({}).l < 0.5 ? 1 : 2;
  const faceFamily = ['oval', 'round', 'heart'].includes(identity.style.face) ? 0
    : ['square', 'long'].includes(identity.style.face) ? 1 : 2;
  const faceKey = `${skin}-${hairTone}-${female ? 'f' : 'm'}-${faceFamily}`;
  const hairStyle = hairStyleFor(identity, female);

  // Shared crowd atlas: quantise the main palette colours so nearby citizens
  // reuse one fabric atlas/program instead of each generating its own texture.
  const quant = (hex) => {
    const c = colorOf(hex ?? 0);
    return [c.r, c.g, c.b].map((v) => Math.round(v * 10).toString(16)).join('');
  };
  const atlasKey = opts.atlasKey || `crowd-${wear}-${quant(shirt)}-${quant(trouser)}-${quant(skin)}-${quant(shoe)}`;
  return buildPrototypeCharacter(parts, 'b', {
    style,
    pal,
    wear: wear === 'swim' ? 'swim' : wear,
    faceKey,
    scope: 'crowd',
    standard: false,
    atlasKey,
    // crowd geometry: about three quarters of the radial segments of the hero
    lod: opts.lod || 0.78,
    headLod: opts.headLod || 24,
    far: !!opts.far,
    hairStyle,
    extra: accessoryPart(identity),
  });
}

/** Map the identity's named hairstyle onto a crowd silhouette. */
function hairStyleFor(identity, female) {
  const hair = identity.style.hair;
  const map = {
    swept: 'short',
    undercut: 'short',
    spikes: 'spiky',
    bald: 'bald',
    bun: 'bun',
    long: 'long',
    ponytail: 'ponytail',
    curly: 'curly',
  };
  if (map[hair]) return map[hair];
  return female ? 'long' : 'short';
}


