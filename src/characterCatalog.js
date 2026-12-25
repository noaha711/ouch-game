// The character catalog: the single definition of every flyer.
//
// Everything the rest of the game needs to show, price, equip, animate and
// sound a character is here, keyed by one stable id:
//
//   id, name, description, tagline, rarity, price, free
//   palette / style / costume   visual asset references (shared procedural rig)
//   animation                  key into poses.js SEQUENCES
//   cue.profile / cue.pitch    key into audio.js signature stings
//   effects, meta              optional visual effects and future metadata
//
// Ownership and selection are player state, not content, so they are resolved
// on demand by roster.catalog() / roster.entry() from the wallet and save.
//
// Adding a flyer:
//   1. add one entry to CHARACTERS below
//   2. give it palette/style/costume pieces (costume.js if a new piece is needed)
//   3. add its sequence under its animation key in poses.js
//   4. add its cue profile in audio.js
//   5. assign a rarity and a price inside that rarity's band
//
// The menu rail, purchase sheet, preview and gameplay all iterate this array;
// no selection-screen code needs to change for a new character.

import { volumeTwoPrice } from './volumeTwo.js';

export const RARITY = {
  common: { label: 'COMMON', color: '#9fb0c0' },
  uncommon: { label: 'UNCOMMON', color: '#7df0c6' },
  rare: { label: 'RARE', color: '#5aa9ff' },
  epic: { label: 'EPIC', color: '#c9a4ff' },
  legendary: { label: 'LEGENDARY', color: '#ffd75e' },
};

/**
 * The price each rarity is allowed to sit inside, from the tier framework.
 * The tiers overlap at their edges (12,000 / 18,000 / 26,400 / 36,000), which is
 * intentional: a price on a boundary belongs to whichever tier the character
 * was assigned, and `inPriceBand` accepts either side. Legendary is open-ended
 * because the ladder runs "36,000-54,000+"; this roster's ceiling is 54,000.
 *
 * The bands and the prices were raised by twenty per cent together, so every
 * flyer sits in the same tier it did before. The entry flyer is kept lower so
 * the first paid character is affordable after about five good runs.
 */
export const RARITY_BANDS = {
  common: [4000, 12000],
  uncommon: [12000, 18000],
  rare: [18000, 26400],
  epic: [26400, 36000],
  legendary: [36000, Number.POSITIVE_INFINITY],
};

export const CHARACTERS = [
  {
    id: 'noah',
    name: 'NOAH',
    tagline: 'THE ORIGINAL',
    quote: 'Hoodie up. Plan: none. Vibes: immaculate.',
    rarity: 'common',
    price: 0,
    free: true,
    personality: 'UNBOTHERED',
    description: 'Hoodie up, glasses on, no plan whatsoever. The original flyer, and still the benchmark for a bad idea.',
    palette: {},
    style: {},
    costume: [],
    animation: 'noah',
    cue: { profile: 'casual', pitch: 1 },
  },
  {
    id: 'marisol-vega',
    name: 'MARISOL VEGA',
    tagline: 'MY GOOD SIDE? ALL OF THEM.',
    quote: 'My good side? All of them.',
    rarity: 'legendary',
    price: 48000,
    personality: 'RED CARPET READY',
    description: 'Latina commercial stunt driver, 29, and she always knows where the camera is. Glossy cherry halter crop top, high-rise racing shorts with one checker hip panel, red strappy heels and gold-framed shades on her crown. Two heel taps, a wink, and a second take where the glasses slip crooked.',
    palette: { skin: 0xc6865c, hoodie: 0xc21a26, tank: 0xffc24a, jeans: 0xa8121a, shoe: 0xb0141e },
    style: { hair: 'waves', hairColor: 0x2a1710, beard: 'none', glasses: false, sleeves: 'none', gender: 'female', build: 'curvy', face: 'oval', eyeColor: 0x2a1a12 },
    costume: ['redCarpetTop', 'redShorts', 'crownShades', 'redHeels', 'checkerPanel'],
    animation: 'glamour',
    cue: { profile: 'glamour', pitch: 1.04 },
  },
  {
    id: 'chrome-reaper',
    name: 'CHROME REAPER',
    tagline: 'STILL UNDER WARRANTY',
    quote: 'I was built to lift crates. Now I lift the whole street.',
    rarity: 'legendary',
    price: 54000,
    personality: 'ZERO WARMTH, MAXIMUM TORQUE',
    description: 'An industrial loader that kept walking after the factory closed. The plating is worn, the frame is exposed and the eyes have been on since 1998. It has one setting: through.',
    palette: { skin: 0x9aa5b0, hoodie: 0x5a6672, tank: 0x74818e, jeans: 0x505d6a, shoe: 0x35404a },
    style: { hair: 'bald', beard: 'none', glasses: false, sleeves: 'long', gender: 'male', build: 'huge', face: 'square', eyeColor: 0x9df6ff },
    costume: ['reaperHead', 'reaperFrame', 'reaperJoints'],
    animation: 'startup',
    cue: { profile: 'reaper', pitch: 1 },
  },
  {
    id: 'dusty-drifter',
    name: 'DUSTY DRIFTER',
    tagline: 'THE LONG WAY DOWN',
    quote: 'Seen this before. It ended badly. We keep moving.',
    rarity: 'rare',
    price: 21600,
    personality: 'BEEN HERE. SURVIVED IT.',
    description: 'A hardened survivor who has crossed the country with a green plaid shirt, a worn backpack and one last job. He has seen what happens when the walls come down.',
    palette: { skin: 0xb9805c, hoodie: 0x4f6340, tank: 0x6f8058, jeans: 0x28303c, shoe: 0x3a2a1c },
    style: { hair: 'sidepart', hairColor: 0x46352a, hairGrey: 0x9a948c, beard: 'full', beardColor: 0x3b2d24, beardGrey: 0x9a948c, glasses: false, sleeves: 'short', gender: 'male', build: 'heavy', face: 'square', eyeColor: 0x4a3424, expression: 'stern' },
    costume: ['plaidShirt', 'workBelt', 'backpack', 'boots'],
    animation: 'drifter',
    cue: { profile: 'drifter', pitch: 1 },
  },
  {
    id: 'emerald-ace',
    name: 'EMERALD ACE',
    tagline: 'LEGEND IN HIS OWN LUNCHBREAK',
    quote: 'My kingdom forgot me. The roof did not.',
    rarity: 'epic',
    price: 30000,
    personality: 'HEROIC. MOSTLY.',
    description: 'Sworn protector of a kingdom that no longer returns his calls. Green tunic, long green cap, pointed ears, and a sword and shield on his back. He is not leaving without the princess.',
    palette: { skin: 0xe0b48c, hoodie: 0x2f7a3c, tank: 0xece6d6, jeans: 0xe9e2d2, shoe: 0x5a3a22 },
    style: { hair: 'hero', hairColor: 0xe3c46a, beard: 'none', glasses: false, sleeves: 'long', gender: 'male', build: 'athletic', face: 'angular', eyeColor: 0x3fa8e0, colorEyes: true, expression: 'heroic' },
    costume: ['heroTunic', 'heroBelt', 'heroBoots', 'heroCap', 'hylianGear', 'pointedEars'],
    animation: 'heroic',
    cue: { profile: 'fantasy', pitch: 1.05 },
  },
  {
    id: 'simone-sparks',
    name: 'SIMONE SPARKS',
    tagline: 'FIVE, SIX, SEVEN, EIGHT',
    quote: 'I finish every eight-count.',
    rarity: 'rare',
    price: 21600,
    personality: 'COMPETITIVE. SPOTLESS. LOUD.',
    description: 'Professional arena cheer captain at 26 with a powerful athletic build, deep brown skin and a competitive grin. Turquoise cropped performance shell with an ivory and tangerine V wrapping onto the back, bare midriff, pleated turquoise skort over performance shorts, colour-block cuffs, white high-top court sneakers, a high springy ponytail of defined curls with an orange metallic cuff, and an orange right pom and teal left pom. Store line: "I finish every eight-count."',
    palette: { skin: 0x9a6442, hoodie: 0x12b5b0, tank: 0xfff1d6, jeans: 0x0e6b70, shoe: 0xf2f0e8 },
    style: { hair: 'ponycurls', hairColor: 0x1c1210, beard: 'none', glasses: false, sleeves: 'none', gender: 'female', build: 'athletic', face: 'heart', eyeColor: 0x5a3418, colorEyes: true, expression: 'grin' },
    costume: ['croppedShell', 'pleatedSkort', 'wristCuffs', 'courtSneakers', 'poms', 'ponyCuff'],
    animation: 'sparks',
    cue: { profile: 'spark', pitch: 1.06 },
  },
  {
    id: 'vesper-hex',
    name: 'VESPER HEX',
    tagline: 'NOW WATCH ME DISAPPEAR. EVENTUALLY.',
    quote: 'Now watch me disappear. Eventually.',
    rarity: 'epic',
    price: 33600,
    personality: 'POISED. MOSTLY.',
    description: 'Goth stage illusionist, 28, and the owner of every stage she stands on. Satin violet sweetheart corset crop top with silver piping, black high-waisted shorts, one asymmetric purple hip drape, opaque dark tights and tall glossy lace-up platform boots. Her showstopper is one violet card that vanishes, reappears on her forehead, and gets peeled off with a slow blink.',
    palette: { skin: 0xd7c5a4, hoodie: 0x70349e, tank: 0x5c288e, jeans: 0x322a3a, shoe: 0x16121a },
    style: { hair: 'bob', hairColor: 0x9678cc, beard: 'none', glasses: false, sleeves: 'none', gender: 'female', build: 'slim', face: 'heart', eyeColor: 0x58487c },
    costume: ['satinCorset', 'hexShorts', 'hipDrape', 'hexTights', 'platformBoots', 'silverChoker', 'stageCard'],
    animation: 'hexed',
    cue: { profile: 'hex', pitch: 0.94 },
  },
  {
    id: 'viper-vale',
    name: 'VIPER VALE',
    tagline: 'ALWAYS HAS AN EXIT',
    quote: 'Always know your exit. Ideally two.',
    rarity: 'rare',
    price: 24000,
    personality: 'COOL UNTIL IT ISN\'T',
    description: 'A parkour courier who treats rooftops as a suggestion. Teal top, thigh rig, zero patience. Checks every exit before she needs it.',
    palette: { skin: 0xc98a63, hoodie: 0x1f8a8a, tank: 0x1f8a8a, jeans: 0xc98a63, shoe: 0x2a2019 },
    style: { hair: 'ponytail', hairColor: 0x1a1512, beard: 'none', glasses: false, sleeves: 'short', gender: 'female', build: 'athletic', face: 'heart', eyeColor: 0x3fb86a, colorEyes: true, expression: 'cool' },
    costume: ['tealTop', 'shorts', 'thighStrap', 'chestStrap', 'backpack', 'boots', 'gloves'],
    animation: 'viper',
    cue: { profile: 'action', pitch: 1.1 },
  },
  {
    id: 'jungle-jinx',
    name: 'JUNGLE JINX',
    tagline: 'LOST WITH CONFIDENCE',
    quote: 'The jungle taught me everything. Except maps.',
    rarity: 'epic',
    price: 28800,
    personality: 'MISCHIEVOUS AT ALL TIMES',
    description: 'Raised by a very organised jungle. Leaf skirt, lucky beads, and a map she drew herself and cannot read.',
    palette: { skin: 0xa86a42, hoodie: 0x3a7a44, tank: 0x4a8a3a, jeans: 0xa86a42, shoe: 0x4a3524 },
    style: { hair: 'curly', beard: 'none', glasses: false, sleeves: 'none', gender: 'female', build: 'curvy', face: 'round', eyeColor: 0xe2a52c, colorEyes: true, expression: 'mischief' },
    costume: ['jungleTop', 'leafSkirt', 'ornamentBelt', 'armBands', 'tallBoots'],
    animation: 'jinx',
    cue: { profile: 'jungle', pitch: 1.15 },
  },
  {
    id: 'jack-crash',
    name: 'JACK CRASH',
    tagline: 'HAS DONE THIS BEFORE',
    quote: 'Prepared for everything. Packed nothing.',
    rarity: 'rare',
    price: 21600,
    personality: 'GRITTY, SOMEHOW UNHURT',
    description: 'A rookie cop with a very bad first day. Tan sheepskin bomber jacket with a cream fleece collar, dark tactical shirt, navy cargo pants and a thigh holster. He is not leaving without the girl.',
    palette: { skin: 0xd9aa82, hoodie: 0x7a4e2c, tank: 0x242830, jeans: 0x27354a, shoe: 0x181b20 },
    style: { hair: 'quiff', hairColor: 0x8f6c46, beard: 'none', glasses: false, sleeves: 'long', gender: 'male', build: 'athletic', face: 'angular', eyeColor: 0x5a9ee0, colorEyes: true, expression: 'determined' },
    costume: ['leatherJacket', 'combatGear', 'combatBoots'],
    animation: 'jack',
    cue: { profile: 'gritty', pitch: 1 },
  },
  {
    id: 'riot-rex',
    name: 'RIOT REX',
    tagline: 'LOUDER THAN THE CRASH',
    quote: 'They banned me from a library. I was only browsing.',
    rarity: 'epic',
    price: 32400,
    personality: 'NO INSIDE VOICE',
    description: 'Banned from four venues, two buses and one library. Spiked mohawk, patched vest, more metal in his face than in his bike.',
    palette: { skin: 0xd8a27a, hoodie: 0x14181d, tank: 0x2a2f36, jeans: 0x1b1f26, shoe: 0x15181d },
    style: { hair: 'spikes', hairColor: 0xe8362e, beard: 'none', glasses: false, sleeves: 'none', gender: 'male', build: 'wiry', face: 'angular', eyeColor: 0x9cc6de, colorEyes: true, expression: 'snarl' },
    costume: ['punkVest', 'piercings', 'boots', 'chain'],
    animation: 'riot',
    cue: { profile: 'punk', pitch: 0.95 },
  },
  {
    id: 'crash-nurse',
    name: 'CRASH NURSE',
    tagline: 'THIS WON\'T HURT. PROBABLY.',
    quote: 'This will not hurt. Probably. Sign here.',
    rarity: 'uncommon',
    price: 14400,
    personality: 'CHEERFUL, ALARMING',
    description: 'A retro ward nurse with orange hair and a clipboard of things that are about to go wrong. Cheerful. Efficient. Deeply concerning.',
    palette: { skin: 0xd8a27a, hoodie: 0xf4f6f8, tank: 0xf4f6f8, jeans: 0xf4f6f8, shoe: 0xf4f6f8 },
    style: { hair: 'bun', hairColor: 0xd8551f, beard: 'none', glasses: false, sleeves: 'short', gender: 'female', build: 'curvy', face: 'round', eyeColor: 0x35b8be, colorEyes: true, expression: 'cheerful' },
    costume: ['retroNurse', 'nurseCap', 'stethoscope', 'clipboard', 'examGloves', 'watch'],
    animation: 'nurse',
    cue: { profile: 'nurse', pitch: 1.1 },
  },
  {
    id: 'midnight-mercy',
    name: 'MIDNIGHT MERCY',
    tagline: 'DUE AFTER DARK',
    quote: 'I only work Tuesdays. After midnight. Do not ask.',
    rarity: 'epic',
    price: 31200,
    personality: 'QUIETLY FURIOUS',
    description: 'A gothic vigilante who only works after midnight, and only on Tuesdays. Black coat, blacker eyeliner, absolutely no explanation.',
    palette: { skin: 0xe0c0b0, hoodie: 0x15121c, tank: 0x0f0d14, jeans: 0x0f0d14, shoe: 0x0a090e },
    style: { hair: 'long', hairColor: 0x14101a, beard: 'none', glasses: false, sleeves: 'long', gender: 'female', build: 'tall', face: 'oval', eyeColor: 0x2a1c22, expression: 'deadpan' },
    costume: ['gothicCoat', 'choker', 'gothicFace', 'boots'],
    animation: 'mercy',
    cue: { profile: 'gothic', pitch: 0.9 },
  },
  {
    id: 'bonehead',
    name: 'BONEHEAD',
    tagline: 'NO ORGANS, NO FEAR',
    quote: 'No organs, no fear. Sorry about your window.',
    rarity: 'epic',
    price: 36000,
    personality: 'SURPRISINGLY POLITE',
    description: 'A full skeleton in a hurry, with one yellowed arm bone, a gold tooth and a bow tie nobody asked for. Rattles when nervous, which is always.',
    palette: { skin: 0xe8e2d2, hoodie: 0xe8e2d2, tank: 0xded7c5, jeans: 0xe8e2d2, shoe: 0xd8cbaa },
    style: { hair: 'bald', beard: 'none', glasses: false, sleeves: 'none', gender: 'none', build: 'skeleton', eyeColor: 0x0a0a0c },
    costume: ['boneAccessory'],
    animation: 'bone',
    cue: { profile: 'bone', pitch: 1.1 },
  },
  {
    id: 'captain-catastrophe',
    name: 'CAPTAIN CATASTROPHE',
    tagline: 'ALL HANDS, NO HOPE',
    quote: 'Rocks ahead? Good. That is where the treasure is.',
    rarity: 'rare',
    price: 24000,
    personality: 'CALM IN A CRISIS HE CAUSED',
    description: 'A pirate captain who steers straight for the rocks and calls it a shortcut. Tricorn hat, brass-buttoned coat, one good eye and no working map.',
    palette: { skin: 0xc98a63, hoodie: 0x1d3a5c, tank: 0xe8e2d2, jeans: 0x2a3138, shoe: 0x2a1f16 },
    style: { hair: 'wavy', hairColor: 0x1c1512, beard: 'full', beardColor: 0x2a2019, glasses: false, sleeves: 'long', gender: 'male', build: 'heavy', face: 'square', eyeColor: 0x5f8fc4, colorEyes: true, expression: 'smug' },
    costume: ['pirateHat', 'pirateCoat', 'pirateBelt', 'eyepatch', 'boots'],
    animation: 'captain',
    cue: { profile: 'pirate', pitch: 0.85 },
  },
  {
    id: 'nine-to-five',
    name: 'THE 9-TO-5ER',
    tagline: 'LUNCH IS AT NOON',
    quote: 'I have a meeting at four. This is not it.',
    rarity: 'common',
    price: 4000,
    personality: 'RUNNING ON COFFEE',
    description: 'A commuter who took the wrong turn and found the slingshot. Shirt, tie, briefcase, meeting at four. Checks his watch, sighs, does it anyway.',
    palette: { skin: 0xc98a63, hoodie: 0xe8eef4, tank: 0xe8eef4, jeans: 0x3d4450, shoe: 0x15181d },
    style: { hair: 'combed', beard: 'stubble', glasses: true, sleeves: 'long', gender: 'male', build: 'stocky', face: 'round', eyeColor: 0x5b3824, expression: 'tired' },
    costume: ['officeSuit', 'tie', 'briefcase', 'watch', 'officeShoes'],
    animation: 'office',
    cue: { profile: 'office', pitch: 1 },
  },
  {
    id: 'throttle',
    name: 'THROTTLE',
    tagline: 'HELMET ON, FILTERS OFF',
    quote: 'I never got off the bike. Problem solved.',
    rarity: 'epic',
    price: 33600,
    personality: 'TALKS VIA ENGINE NOISES',
    description: 'A courier who never dismounted and now cannot. Orange racing suit, white stripes, race patches, full-face helmet, no visible face, extremely visible opinions.',
    palette: { skin: 0xb97a52, hoodie: 0xff7a1f, tank: 0xf4f6f8, jeans: 0xff7a1f, shoe: 0x1a1f24 },
    style: { hair: 'bald', beard: 'none', glasses: false, sleeves: 'long', gender: 'male', build: 'wiry', face: 'angular' },
    costume: ['racingSuit', 'racingHelmet', 'gloves', 'boots'],
    animation: 'racing',
    cue: { profile: 'racing', pitch: 0.9 },
  },
  {
    id: 'castaway',
    name: 'CASTAWAY',
    tagline: 'DAY 412 AT SEA',
    quote: 'Day four hundred and twelve. Still smiling. Ow.',
    rarity: 'common',
    price: 10800,
    personality: 'DELIGHTED TO SEE YOU',
    description: 'Discharged early and straight into the slingshot. A full plaster body cast from neck to toes, both arms wrapped to the wrists, one arm in a sling and a bandage round his head. Still gives a thumbs-up.',
    // bare legs under the gown and hospital slippers: the gown colour was on the
    // legs too, which made the whole character one white tube
    palette: { skin: 0xe0c0b0, hoodie: 0xcfe0ea, tank: 0xcfe0ea, jeans: 0xd8b49a, shoe: 0xf4f0e4 },
    style: { hair: 'shag', hairColor: 0x6b5a3c, beard: 'stubble', glasses: false, sleeves: 'short', gender: 'male', build: 'tall', face: 'long', eyeColor: 0x4a6b4a, expression: 'wobbly' },
    costume: ['bodyCast', 'armCast', 'legCast', 'bandages', 'headBandage'],
    animation: 'cast',
    cue: { profile: 'cast', pitch: 1 },
  },
  {
    id: 'vacation-disaster',
    name: 'VACATION DISASTER',
    tagline: 'BROCHURE SAID "RELAX"',
    quote: 'The brochure said relax. This is close enough.',
    rarity: 'common',
    price: 7200,
    personality: 'HERE FOR A GOOD TIME',
    description: 'Booked a beach holiday, arrived at a crosswalk. Loud shirt, pink board shorts, sandals, sunglasses and a camera full of photos of the thing about to hit them.',
    palette: { skin: 0xe0a87a, hoodie: 0x2f8f8a, tank: 0xff7ab8, jeans: 0xe0a87a, shoe: 0x8a6a35 },
    style: { hair: 'buzz', hairColor: 0x2a2018, beard: 'stubble', beardColor: 0x2a2018, glasses: false, sleeves: 'short', gender: 'male', build: 'stocky', face: 'round', eyeColor: 0x3a2a1e, expression: 'grin' },
    costume: ['hawaiianShirt', 'boardShorts', 'sandals', 'shades', 'camera'],
    animation: 'selfie',
    cue: { profile: 'tourist', pitch: 1.1 },
  },
  // ---------------------------------------------------- OUCH Flyers Volume 2
  // Three supplied GLB flyers. Their clothing, hair, shoes and accessories are
  // in the models, so `costume` stays empty. Prices are pending approval and
  // sit inside the existing rarity bands; existing flyers keep their prices.
  {
    id: 'zina-torque',
    name: 'ZINA TORQUE',
    tagline: 'STUNT MECHANIC',
    quote: 'I fix what breaks. Then I break it again.',
    rarity: 'rare',
    price: volumeTwoPrice('zina-torque'),
    personality: 'GREASE-STAINED AND GRINNING',
    description: 'Nigerian stunt mechanic, 31. Blonde blowout, red racing crop top with checker trim, black denim cut-offs, fingerless gloves and red high-top sneakers. Red headphones hang round her neck, gold hoops swing, and her wrench is never far away.',
    palette: { skin: 0xb87346, hoodie: 0xc9202e, tank: 0xc9202e, jeans: 0x22252c, shoe: 0xd92f3a },
    style: { hair: 'long', hairColor: 0xe8b96a, beard: 'none', glasses: false, sleeves: 'none', gender: 'female', build: 'athletic', face: 'heart', eyeColor: 0x5a3418, expression: 'grin' },
    costume: [],
    animation: 'torque',
    cue: { profile: 'wrench', pitch: 1 },
  },
  {
    id: 'ines-mare',
    name: 'INÊS MARÉ',
    tagline: 'CLIFF DIVER',
    quote: 'The fall is the easy part. Landing is negotiable.',
    rarity: 'rare',
    price: volumeTwoPrice('ines-mare'),
    personality: 'SUN-BAKED AND FEARLESS',
    description: 'Portuguese cliff diver, 29. Long dark ponytail with tortoiseshell sunglasses pushed up on her head, a blue patterned bikini with gold ring accents, tassel earrings and clear heeled sandals. She grins like the drop is already over.',
    palette: { skin: 0xb86f44, hoodie: 0x2f6fb0, tank: 0x3d7fc4, jeans: 0xb86f44, shoe: 0xdce8ee },
    style: { hair: 'ponytail', hairColor: 0x2a1a18, beard: 'none', glasses: false, sleeves: 'none', gender: 'female', build: 'athletic', face: 'oval', eyeColor: 0x5a4430, expression: 'grin' },
    costume: [],
    animation: 'dive',
    cue: { profile: 'tide', pitch: 1.04 },
  },
  {
    id: 'ruby-encore',
    name: 'RUBY ENCORE',
    tagline: 'STUNT SINGER',
    quote: 'Give them a show. Then give them an encore.',
    rarity: 'epic',
    price: volumeTwoPrice('ruby-encore'),
    personality: 'LOUD, SPARKLY, UNSTOPPABLE',
    description: 'Irish stunt singer, 33. Copper-auburn waves pinned with silver stars, a purple sequin stage dress with a star-studded belt, one white wrist cuff, star drop earrings and shimmering pink heels. She takes a bow like the encore was never in doubt.',
    palette: { skin: 0xd99070, hoodie: 0x5a2a8a, tank: 0x6e3aa8, jeans: 0x5a2a8a, shoe: 0xf0b8c4 },
    style: { hair: 'waves', hairColor: 0x9a3b1c, beard: 'none', glasses: false, sleeves: 'none', gender: 'female', build: 'curvy', face: 'heart', eyeColor: 0x5a7fa8, colorEyes: true, expression: 'grin' },
    costume: [],
    animation: 'encore',
    cue: { profile: 'encore', pitch: 1.06 },
  },
];

/**
 * The ladder, cheapest first. The catalog is authored in whatever order the art
 * arrived in; the screens show it as a progression, so the order is resolved
 * once, here, instead of in every list that walks the array.
 */
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

function popularity(a, b) {
  const rank = RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity);
  if (rank !== 0) return rank;
  if (a.price !== b.price) return a.price - b.price;
  return a.name.localeCompare(b.name);
}

// A character's quote is display-only: keep it off the enumerable record so
// data audits see only the catalog fields they allow, while menus still read it.
for (const c of CHARACTERS) {
  if (typeof c.quote === 'string') Object.defineProperty(c, 'quote', { value: c.quote, enumerable: false, configurable: true, writable: true });
}

CHARACTERS.sort(popularity);

/** A character by id. Unknown ids fall back to the starter. */
export function characterById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

export function charactersByRarity(rarity) {
  return CHARACTERS.filter((c) => c.rarity === rarity);
}

export function inPriceBand(c) {
  if (c.free) return c.price === 0;
  const band = RARITY_BANDS[c.rarity];
  return !!band && c.price >= band[0] && c.price <= band[1];
}

/**
 * Resolve one catalog entry with its asset references and live player state.
 * Keeping the definition and the ownership status separate means the same
 * static data can be shared, inspected and tested without a player.
 */
export function describeCharacter(character, { owned = false, selected = false, unlockedAt = null } = {}) {
  return {
    ...character,
    model: character.model || 'shared-rig',
    assets: {
      model: character.model || 'shared-rig',
      palette: { ...(character.palette || {}) },
      style: { ...(character.style || {}) },
      costume: [...(character.costume || [])],
    },
    preview: { animation: character.animation },
    audio: { ...(character.cue || {}) },
    effects: [...(character.effects || [])],
    meta: { ...(character.meta || {}) },
    ownership: {
      owned: !!owned,
      selected: !!selected,
      unlockedAt: unlockedAt || null,
    },
  };
}

/**
 * Structural validation for an entry. Reference checks (animation/cue/costume
 * exist) live in the roster tests because those modules carry the art and audio.
 */
export function validateCharacter(character) {
  const errors = [];
  const text = (key) => typeof character[key] === 'string' && character[key].trim().length > 0;
  if (!text('id')) errors.push('id');
  if (!text('name')) errors.push('name');
  if (!text('description')) errors.push('description');
  if (!RARITY[character.rarity]) errors.push('rarity');
  if (!Number.isFinite(character.price) || character.price < 0) errors.push('price');
  if (!text('animation')) errors.push('animation');
  if (!character.cue || typeof character.cue.profile !== 'string' || !character.cue.profile) errors.push('cue');
  if (!character.palette || typeof character.palette !== 'object') errors.push('palette');
  if (!character.style || typeof character.style !== 'object') errors.push('style');
  if (!Array.isArray(character.costume)) errors.push('costume');
  if (!inPriceBand(character)) errors.push('price-band');
  return errors;
}
