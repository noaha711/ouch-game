// City citizens.
//
// The crowd deliberately uses the same anatomy builder as the playable flyers:
// one shared 11-body ragdoll, one human face, real hair, body-shape factors and
// costumes fitted to the stage. A citizen is not a second art pipeline. Only the
// identity changes, so a knocked-over bystander still folds and flops exactly
// like the hero.
import { buildNpcCharacter } from './npcCharacters.js';

const SKIN = [0xf1c9a5, 0xe0b08a, 0xc98a63, 0xa86a42, 0x8c5736, 0x6b3e28, 0xd8a27a, 0xb97a55];
const HAIR = [0x171310, 0x2a1c14, 0x3a2a1e, 0x5a3b22, 0x7a5a34, 0xc9a15a, 0x8a8f96, 0x1c2430];
const EYES = [0x3a2a1e, 0x4a2f1e, 0x3f5a44, 0x3f6b7a, 0x4a6d88, 0x5b3824];
const SHIRTS = [0x2f4f72, 0x8c5a2b, 0x3c7a5a, 0x9b3b3b, 0xd9b23c, 0x4a7f6a, 0xe8e2d4, 0x5a4a6a, 0x2f6f9e, 0xb05a8a];
const PANTS = [0x30353d, 0x24282e, 0x3a4048, 0x4a3524, 0x1b1f26, 0x5a5f66, 0x2f3742];
const SHOES = [0x1a1f24, 0x3a2a1c, 0x8a6a35, 0xe8e2d4, 0x2a2019];

const BUILDS = ['average', 'stocky', 'tall', 'slim', 'athletic', 'heavy', 'wiry', 'curvy'];
const FACES = ['oval', 'square', 'long', 'heart', 'round', 'angular'];
const MALE_HAIR = ['swept', 'undercut', 'spikes', 'bald', 'bun', 'long', 'swept'];
const FEMALE_HAIR = ['long', 'ponytail', 'bun', 'curly', 'swept', 'long'];

// Genders are interleaved so the pavement does not become a row of clones.
const GENDERS = [
  'male', 'female', 'male', 'female', 'male', 'male', 'female', 'male', 'female',
  'male', 'female', 'male', 'female', 'male', 'female', 'male', 'female', 'male',
];

// Each entry is a different silhouette and a different set of clothes. The same
// costume can appear twice in a large crowd, but never on the same body, hair and
// palette: the combination is what makes a citizen read as an individual.
const OUTFITS = [
  {
    key: 'office', costume: ['officeShirt', 'tie', 'officeShoes', 'watch'],
    sleeves: 'long', shirt: 0xe8eef4, pants: 0x2f3742, shoe: 0x1a1f24,
    gait: 'brisk', idle: 'phone',
  },
  {
    key: 'courier', costume: ['flightJacket', 'satchel', 'boots', 'flightCap'],
    sleeves: 'long', shirt: 0x5a3b22, pants: 0x30353d, shoe: 0x3a2a1c,
    gait: 'brisk', idle: 'wait',
  },
  {
    key: 'tourist', costume: ['hawaiianShirt', 'boardShorts', 'sandals', 'shades', 'camera'],
    sleeves: 'short', shirt: 0x2f8f8a, pants: 0xe0a87a, shoe: 0x8a6a35,
    gait: 'stroll', idle: 'look',
  },
  {
    key: 'punk', costume: ['studdedVest', 'studdedBand', 'boots', 'gloves'],
    sleeves: 'short', shirt: 0x171b21, pants: 0x1b1f26, shoe: 0x15181d,
    gait: 'stroll', idle: 'cool',
  },
  {
    key: 'goth', costume: ['cloak', 'choker', 'gothicFace', 'boots'],
    sleeves: 'long', shirt: 0x15121c, pants: 0x0f0d14, shoe: 0x0a090e,
    gait: 'stroll', idle: 'sulk',
  },
  {
    key: 'nurse', costume: ['retroNurse', 'nurseCap', 'stethoscope', 'examGloves'],
    sleeves: 'short', shirt: 0xf4f6f8, pants: 0xf4f6f8, shoe: 0xf4f6f8,
    gait: 'brisk', idle: 'busy',
  },
  {
    // a builder: hi-vis tabard over a bright work shirt, hard hat, tool belt
    key: 'builder', costume: ['hardHat', 'hiVis', 'utilityBelt', 'boots', 'gloves'],
    sleeves: 'long', shirt: 0xf07a1e, pants: 0x2f3a48, shoe: 0x3a2a1c,
    gait: 'brisk', idle: 'look',
  },
  {
    key: 'worker', costume: ['safariShirt', 'utilityBelt', 'boots', 'sunVisor'],
    sleeves: 'long', shirt: 0x9c8a5a, pants: 0x4a3524, shoe: 0x3a2a1c,
    gait: 'stroll', idle: 'look',
  },
  {
    key: 'student', costume: ['hoodie', 'backpack', 'scarf', 'boots'],
    sleeves: 'long', shirt: 0x9b3b3b, pants: 0x30353d, shoe: 0x1a1f24,
    gait: 'stroll', idle: 'phone',
  },
  {
    key: 'business', costume: ['officeSuit', 'tie', 'briefcase', 'officeShoes', 'watch'],
    sleeves: 'long', shirt: 0xe8eef4, pants: 0x24282e, shoe: 0x1a1f24,
    gait: 'brisk', idle: 'phone',
  },
  {
    key: 'musician', costume: ['leatherVest', 'studdedBand', 'boots', 'gloves'],
    sleeves: 'short', shirt: 0x2a2019, pants: 0x1b1f26, shoe: 0x15181d,
    gait: 'stroll', idle: 'chat',
  },
  {
    key: 'busker', costume: ['poncho', 'cowboyHat', 'boots'],
    sleeves: 'long', shirt: 0x8a5a2b, pants: 0x3a4048, shoe: 0x3a2a1c,
    gait: 'stroll', idle: 'chat',
  },
  {
    key: 'mechanic', costume: ['junkyardSuit', 'kneePads', 'gloves', 'boots'],
    sleeves: 'long', shirt: 0xd8551f, pants: 0x2f3742, shoe: 0x1a1f24,
    gait: 'brisk', idle: 'busy',
  },
  {
    key: 'runner', costume: ['tealTop', 'shorts', 'chestStrap', 'boots'],
    sleeves: 'short', shirt: 0x1f8a8a, pants: 0xc98a63, shoe: 0x2a2019,
    gait: 'brisk', idle: 'look',
  },
  {
    key: 'photographer', costume: ['safariShirt', 'camera', 'pithHelmet', 'backpack'],
    sleeves: 'short', shirt: 0x9c8a5a, pants: 0x5a5f66, shoe: 0x3a2a1c,
    gait: 'stroll', idle: 'look',
  },
  {
    key: 'shopper', costume: ['hoodie', 'satchel', 'shades', 'boots'],
    sleeves: 'long', shirt: 0x5a4a6a, pants: 0x24282e, shoe: 0x1a1f24,
    gait: 'stroll', idle: 'chat',
  },
  {
    key: 'delivery', costume: ['flightJacket', 'backpack', 'flightCap', 'boots'],
    sleeves: 'long', shirt: 0x5a3b22, pants: 0x30353d, shoe: 0x3a2a1c,
    gait: 'brisk', idle: 'phone',
  },
  {
    key: 'gardener', costume: ['safariShirt', 'utilityBelt', 'sunVisor', 'boots'],
    sleeves: 'short', shirt: 0x4a7f6a, pants: 0x4a3524, shoe: 0x3a2a1c,
    gait: 'stroll', idle: 'look',
  },
  {
    key: 'neighbour', costume: ['hoodie', 'scarf', 'boots'],
    sleeves: 'long', shirt: 0x8c5a2b, pants: 0x30353d, shoe: 0x2a2019,
    gait: 'stroll', idle: 'chat',
  },
  {
    key: 'basketballHome', costume: ['basketballHome', 'shorts', 'officeShoes'],
    sleeves: 'short', shirt: 0xb0342c, pants: 0x22262c, shoe: 0xe8e2d4,
    gait: 'shuffle', idle: 'wait',
  },
  {
    key: 'basketballAway', costume: ['basketballAway', 'shorts', 'officeShoes'],
    sleeves: 'short', shirt: 0x245b86, pants: 0x22262c, shoe: 0xffd166,
    gait: 'shuffle', idle: 'wait',
  },
  // Seven more silhouettes, so a long street does not repeat its cast. Each one
  // brings a prop the crowd builder can actually hang on the body (a lanyard, a
  // camera, knee pads), which is what makes a citizen read as a person with a
  // job rather than a body in a coloured shirt.
  {
    key: 'tourGuide', costume: ['lanyard', 'sunVisor', 'shorts', 'boots'],
    sleeves: 'short', shirt: 0x2f6fb0, pants: 0x3a4048, shoe: 0x1a1f24,
    gait: 'brisk', idle: 'chat',
  },
  {
    key: 'paramedic', costume: ['scrubs', 'examGloves', 'boots'],
    sleeves: 'short', shirt: 0x2f8f8a, pants: 0x2f8f8a, shoe: 0x1a1f24,
    gait: 'brisk', idle: 'wait',
  },
  {
    key: 'skater', costume: ['tornShirt', 'kneePads', 'boots', 'bandana'],
    sleeves: 'short', shirt: 0x5a4a6a, pants: 0x30353d, shoe: 0x2a2019,
    gait: 'stroll', idle: 'look',
  },
  {
    key: 'officeLanyard', costume: ['officeShirt', 'lanyard', 'officeShoes'],
    sleeves: 'long', shirt: 0xd8e2ea, pants: 0x2f3742, shoe: 0x1a1f24,
    gait: 'brisk', idle: 'phone',
  },
  {
    key: 'security', costume: ['officeSuit', 'shades', 'boots', 'lanyard'],
    sleeves: 'long', shirt: 0x1f242b, pants: 0x1b1f26, shoe: 0x15181d,
    gait: 'brisk', idle: 'wait',
  },
  {
    key: 'racer', costume: ['racingSuit', 'motoHelmet', 'boots'],
    sleeves: 'long', shirt: 0xb9352a, pants: 0x1b1f26, shoe: 0x15181d,
    gait: 'brisk', idle: 'look',
  },
  {
    key: 'dogWalker', costume: ['leatherJacket', 'boots', 'scarf'],
    sleeves: 'long', shirt: 0x4a3524, pants: 0x30353d, shoe: 0x3a2a1c,
    gait: 'stroll', idle: 'chat',
  },
];

// The water park's own wardrobe. Kept apart from the city outfits so nobody walks
// downtown in a one-piece: a `bare` outfit paints the body in skin (no hoodie,
// no jeans, no shoes) and the swimwear piece is then fitted over it.
const PARK_OUTFITS = [
  {
    key: 'parkSwim', bare: true, gender: 'male', costume: ['trunksBlue', 'sandals', 'shades'],
    sleeves: 'none', gait: 'stroll', idle: 'look',
  },
  {
    key: 'parkSwimPink', bare: true, gender: 'male', costume: ['trunksPink', 'sandals'],
    sleeves: 'none', gait: 'stroll', idle: 'chat',
  },
  {
    key: 'parkSwimGreen', bare: true, gender: 'male', costume: ['trunksGreen', 'sandals', 'sunHat'],
    sleeves: 'none', gait: 'stroll', idle: 'look',
  },
  {
    key: 'parkSwimNavy', bare: true, gender: 'male', costume: ['trunksNavy', 'rashGuardAqua', 'sandals'],
    sleeves: 'none', gait: 'stroll', idle: 'wait',
  },
  {
    key: 'parkSwimF', bare: true, gender: 'female', costume: ['onePieceTeal', 'sandals', 'sunHat'],
    sleeves: 'none', gait: 'stroll', idle: 'look',
  },
  {
    key: 'parkSwimCoral', bare: true, gender: 'female', costume: ['onePieceCoral', 'sandals', 'shades'],
    sleeves: 'none', gait: 'stroll', idle: 'chat',
  },
  {
    key: 'parkSwimMint', bare: true, gender: 'female', costume: ['onePieceMint', 'sandals'],
    sleeves: 'none', gait: 'stroll', idle: 'wait',
  },
  {
    key: 'parkSwimLilac', bare: true, gender: 'female', costume: ['onePieceLilac', 'rashGuardSun', 'sandals', 'sunHat'],
    sleeves: 'none', gait: 'stroll', idle: 'look',
  },
  {
    key: 'parkKid', bare: true, gender: 'male', costume: ['kidSwimBlue', 'sunHat'],
    sleeves: 'none', gait: 'shuffle', idle: 'look',
  },
  {
    key: 'parkKidPink', bare: true, gender: 'female', costume: ['kidSwimPink', 'swimCap'],
    sleeves: 'none', gait: 'shuffle', idle: 'look',
  },
  {
    key: 'parkLifeguard', bare: true, gender: 'male', costume: ['lifeguardKit', 'sunHat', 'shades'],
    sleeves: 'none', gait: 'brisk', idle: 'wait',
  },
  {
    key: 'parkLifeguardF', bare: true, gender: 'female', costume: ['lifeguardKit', 'sunHat'],
    sleeves: 'none', gait: 'brisk', idle: 'look',
  },
  {
    key: 'parkAdult', costume: ['tealTop', 'shorts', 'sandals', 'shades'],
    sleeves: 'short', shirt: 0x1f8a8a, pants: 0x22262c, shoe: 0xd9b44a, gait: 'stroll', idle: 'chat',
  },
  {
    key: 'parkAdultF', costume: ['tealTop', 'boardShorts', 'sandals', 'sunHat'],
    sleeves: 'short', shirt: 0x2f8f8a, pants: 0xff7ab8, shoe: 0xd9b44a, gait: 'stroll', idle: 'look',
  },
  {
    key: 'parkTourist', costume: ['hawaiianShirt', 'boardShorts', 'sandals', 'shades', 'sunHat'],
    sleeves: 'short', shirt: 0x2f8f8a, pants: 0xe0a87a, shoe: 0x8a6a35, gait: 'stroll', idle: 'look',
  },
  {
    key: 'parkSun', costume: ['sunHat', 'shades', 'shorts', 'sandals'],
    sleeves: 'short', shirt: 0xffd75e, pants: 0xff9a3c, shoe: 0xd9b44a, gait: 'stroll', idle: 'chat',
  },
];

function hash(n) {
  let x = (n + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function pick(list, n) {
  return list[n % list.length];
}

/** A deterministic citizen identity. No two indices share the whole look. */
export function npcIdentity(index = 0, salt = 0, wardrobe = null) {
  const seed = hash(index * 97 + salt * 131);
  const chosen = wardrobe
    ? PARK_OUTFITS.find((o) => o.key === wardrobe) || OUTFITS.find((o) => o.key === wardrobe)
    : null;
  const outfit = chosen || OUTFITS[index % OUTFITS.length];
  const gender = outfit.gender || GENDERS[index % GENDERS.length];
  const female = gender === 'female';
  const build = pick(BUILDS, seed + (female ? 3 : 0));
  const face = pick(FACES, seed >>> 3);
  const hair = female ? pick(FEMALE_HAIR, seed >>> 5) : pick(MALE_HAIR, seed >>> 5);
  const beard = female
    ? 'none'
    : ['none', 'stubble', 'goatee', 'full'][seed % 4];
  const skin = pick(SKIN, seed % SKIN.length);
  const hairColor = pick(HAIR, (seed >>> 7) % HAIR.length);
  const eyeColor = pick(EYES, (seed >>> 11) % EYES.length);
  // a swimmer wears skin, not a hoodie: the swimwear costume fits over the body
  const bare = outfit.bare === true;
  const shirt = bare ? skin : outfit.shirt ?? pick(SHIRTS, seed >>> 13);
  const pants = bare ? skin : outfit.pants ?? pick(PANTS, seed >>> 17);
  const shoe = bare ? skin : outfit.shoe ?? pick(SHOES, seed >>> 19);
  return {
    id: `citizen-${index}`,
    name: 'CITIZEN',
    palette: {
      skin,
      hoodie: shirt,
      tank: shirt,
      jeans: pants,
      shoe,
      hair: hairColor,
    },
    style: {
      hair,
      hairColor,
      beard,
      beardColor: hairColor,
      glasses: seed % 7 === 0,
      sleeves: outfit.sleeves,
      gender,
      build,
      face,
      eyeColor,
    },
    costume: [...outfit.costume],
    anim: { gait: outfit.gait, idle: outfit.idle },
  };
}

/**
 * Build one citizen on the Phase 3 pipeline: anatomical body, painted face,
 * varied hair, and an outfit derived from the identity's costume list.
 */
export function buildNpcVisual(parts, identity) {
  return buildNpcCharacter(parts, identity);
}
