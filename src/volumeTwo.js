// OUCH Flyers Volume 2 asset catalogue and URL helpers.
//
// The three supplied flyers live in a versioned asset folder so they never
// collide with the original nineteen hero GLBs. Paths are relative to the
// game page, exactly like heroGlbUrl in skinnedHero.js, and carry the hero
// art version so a stale browser cache cannot mix old and new files.
export const VOLUME_TWO_FLYERS = Object.freeze([
  { id: 'zina-torque', hero: 'zina-torque-hero.glb', prop: 'zina-torque-prop.glb', portrait: 'zina-torque.webp' },
  { id: 'ines-mare', hero: 'ines-mare-hero.glb', prop: 'ines-mare-prop.glb', portrait: 'ines-mare.webp' },
  { id: 'ruby-encore', hero: 'ruby-encore-hero.glb', prop: 'ruby-encore-prop.glb', portrait: 'ruby-encore.webp' },
]);

export const VOLUME_TWO_IDS = VOLUME_TWO_FLYERS.map((flyer) => flyer.id);
const BY_ID = new Map(VOLUME_TWO_FLYERS.map((flyer) => [flyer.id, flyer]));

// The whole roster now uses Volume 2 models. Each of the other flyers shows
// one of the supplied Volume 2 models until it gets its own GLB file: map the
// flyer id to the model id it uses. To give one flyer its own file, add it to
// VOLUME_TWO_FLYERS and point its line here at its own id (or remove the line);
// every screen, Store portrait and gameplay slot follows automatically.
export const FLYER_MODEL_ALIASES = Object.freeze({
  noah: 'zina-torque',
  'marisol-vega': 'ruby-encore',
  'chrome-reaper': 'zina-torque',
  'dusty-drifter': 'ines-mare',
  'emerald-ace': 'ines-mare',
  'simone-sparks': 'zina-torque',
  'vesper-hex': 'ruby-encore',
  'viper-vale': 'zina-torque',
  'jungle-jinx': 'ines-mare',
  'jack-crash': 'zina-torque',
  'riot-rex': 'ruby-encore',
  'crash-nurse': 'ruby-encore',
  'midnight-mercy': 'ruby-encore',
  bonehead: 'ines-mare',
  'captain-catastrophe': 'ines-mare',
  'nine-to-five': 'zina-torque',
  throttle: 'zina-torque',
  castaway: 'ines-mare',
  'vacation-disaster': 'ines-mare',
});

// Proposed prices for the three supplied flyers, pending approval. They sit
// inside the existing rarity bands and are read by the catalog entry, so the
// Store, Gallery, Choose Your Flyer, purchase guard and save all show the same
// number. Change a value here and every screen follows; existing flyers are
// not touched.
export const VOLUME_TWO_PRICES_PENDING = Object.freeze({
  'zina-torque': 21600,
  'ines-mare': 24000,
  'ruby-encore': 31200,
});

export function volumeTwoPrice(id) {
  const price = VOLUME_TWO_PRICES_PENDING[id];
  return Number.isFinite(price) ? price : 0;
}

/** The supplied Volume 2 model that shows this flyer, or null if none maps. */
export function volumeTwoModelFor(id) {
  const key = String(id || '');
  if (BY_ID.has(key)) return key;
  const alias = FLYER_MODEL_ALIASES[key];
  return alias && BY_ID.has(alias) ? alias : null;
}

export function isVolumeTwoFlyer(id) {
  return volumeTwoModelFor(id) !== null;
}

export function volumeTwoFlyer(id) {
  return BY_ID.get(volumeTwoModelFor(id)) || null;
}

export function volumeTwoHeroUrl(id, version = 'v2') {
  const flyer = volumeTwoFlyer(id);
  return flyer ? `./models/v2/${flyer.hero}?v=${version}` : '';
}

export function volumeTwoPropUrl(id, version = 'v2') {
  const flyer = volumeTwoFlyer(id);
  return flyer ? `./models/v2/props/${flyer.prop}?v=${version}` : '';
}

export function volumeTwoPortraitUrl(id, version = 'v2') {
  const flyer = volumeTwoFlyer(id);
  return flyer ? `./models/v2/portraits/${flyer.portrait}?v=${version}` : '';
}
