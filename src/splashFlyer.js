// Lookup that turns any playable flyer's catalog entry into the palette and
// costume notes used by the hand-drawn production splash. Keeping it separate
// from the canvas code makes every roster flyer testable without a browser.
import { CHARACTERS, characterById } from './characterCatalog.js';

export const SPLASH_FLYER_IDS = CHARACTERS.map((c) => c.id);

const NOAH = {
  skin: 0xc98a63,
  top: 0x1b1c20,
  shirt: 0xf0efeb,
  pants: 0x2f3746,
  shoe: 0xd8dee5,
  hair: 0x241d1b,
  beard: 0x352a25,
  eye: 0x1b1410,
};

const OUTFITS = [
  ['croppedShell', 'sparks'],
  ['redCarpetTop', 'glamour'],
  ['satinCorset', 'hexed'],
  ['officeSuit', 'suit'],
  ['hawaiianShirt', 'hawaiian'],
  ['bodyCast', 'castaway'],
  ['retroNurse', 'nurse'],
  ['plaidShirt', 'drifter'],
  ['leatherJacket', 'biker'],
  ['pirateCoat', 'pirate'],
  ['tealTop', 'courier'],
  ['jungleTop', 'jungle'],
  ['heroTunic', 'hero'],
  ['gothicCoat', 'goth'],
  ['punkVest', 'punk'],
  ['racingSuit', 'racer'],
  ['boneAccessory', 'skeleton'],
  ['reaperFrame', 'robot'],
];

function hex(value, fallback) {
  const n = Number.isInteger(value) ? value : fallback;
  return `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
}

/** Resolve the drawing look for one flyer. Unknown ids fall back to Noah. */
export function splashLookFor(id) {
  const c = characterById(id);
  const p = c.palette || {};
  const s = c.style || {};
  const costume = Array.isArray(c.costume) ? c.costume : [];
  const has = (piece) => costume.includes(piece);
  // Volume 2 clothing is built into the supplied GLB models, so their splash
  // outfits are keyed by the stable flyer id instead of a costume token.
  const v2Outfits = { 'zina-torque': 'mechanic', 'ines-mare': 'diver', 'ruby-encore': 'singer' };
  const outfit = v2Outfits[c.id] || (OUTFITS.find(([piece]) => has(piece)) || [null, 'hoodie'])[1];
  const isNoah = c.id === 'noah';
  const hat = has('racingHelmet') ? 'helmet'
    : has('pirateHat') ? 'pirate'
      : has('nurseCap') ? 'nurse'
        : has('heroCap') ? 'hero'
          : null;
  const gloves = has('gloves') || has('examGloves') || c.id === 'zina-torque';
  const back = has('backpack') ? 'backpack' : has('hylianGear') ? 'sword' : null;
  return {
    id: c.id,
    name: c.name,
    skin: hex(p.skin, isNoah ? NOAH.skin : NOAH.skin),
    top: hex(p.hoodie, isNoah ? NOAH.top : NOAH.top),
    shirt: hex(p.tank, isNoah ? NOAH.shirt : NOAH.shirt),
    pants: hex(p.jeans, isNoah ? NOAH.pants : NOAH.pants),
    shoe: hex(p.shoe, isNoah ? NOAH.shoe : NOAH.shoe),
    hair: hex(s.hairColor, isNoah ? NOAH.hair : NOAH.hair),
    beard: hex(s.beardColor ?? s.hairColor, isNoah ? NOAH.beard : NOAH.beard),
    eye: hex(s.eyeColor, NOAH.eye),
    iris: s.colorEyes ? hex(s.eyeColor, NOAH.eye) : '#1b1410',
    hairStyle: s.hair || 'sweep',
    beardStyle: s.beard || 'none',
    glasses: isNoah ? true : s.glasses === true,
    shades: has('shades'),
    eyepatch: has('eyepatch'),
    pointedEars: has('pointedEars'),
    piercings: has('piercings'),
    hat,
    back,
    outfit,
    gloves,
    gloveColor: has('examGloves') ? '#eef6f7' : '#1f2429',
    sleeves: s.sleeves || 'long',
    bareLegs: ['hawaiian', 'courier', 'jungle', 'glamour', 'sparks', 'mechanic', 'diver', 'singer'].includes(outfit),
    shorts: ['hawaiian', 'courier', 'glamour', 'sparks', 'mechanic', 'diver', 'singer'].includes(outfit),
    shortsColor: outfit === 'hawaiian' ? '#ff7ab8' : outfit === 'glamour' ? '#a8121a' : outfit === 'sparks' ? '#0e6b70' : outfit === 'mechanic' ? '#22252c' : outfit === 'diver' ? '#2f6fb0' : outfit === 'singer' ? '#5a2a8a' : '#1c3136',
    skinTone: s.skinTone || null,
    build: s.build || 'athletic',
  };
}

/**
 * Pick the flyer thrown at the wall for a splash play. Pass a previous id to
 * avoid two identical cards in a row; every roster character remains possible.
 */
export function pickSplashFlyer(rng = Math.random, previousId = null) {
  const n = CHARACTERS.length;
  let i = Math.min(n - 1, Math.max(0, Math.floor(rng() * n)));
  if (previousId && n > 1 && CHARACTERS[i].id === previousId) {
    i = (i + 1 + (Math.floor(rng() * (n - 1)) % (n - 1))) % n;
  }
  return splashLookFor(CHARACTERS[i].id);
}
