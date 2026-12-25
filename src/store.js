// The Ouch Bucks store: what is for sale, and how each bundle reads.
//
// Money is not here. A bundle knows how many Ouch Bucks it carries, how much of
// that is a bonus, and which App Store product it maps to. Apple is the only
// place a price exists, so the shop reads the localised price from StoreKit at
// runtime instead of printing one into the game — a price typed here would be
// wrong in every country and stale the day a tier changes.
//
// `priceHintUsd` is planning metadata, never shown to a player: it records the
// App Store price point the bundle was balanced against, so the value curve can
// be checked (see test/store.mjs) and so the offline store simulator in
// development has something to display.

export const CURRENCY_NAME = 'OUCH BUCKS';

/** Product ids are permanent. Apple ties a purchase to the id for the life of the app. */
const PREFIX = 'com.almeida.ouch.bucks';

export const STORE_BUNDLES = [
  {
    id: 'pocket-change',
    productId: `${PREFIX}.pocket`,
    tier: 'SMALL',
    name: 'POCKET CHANGE',
    tagline: 'START HERE',
    blurb: 'Enough for the cheapest flyer outright.',
    base: 4000,
    bonus: 1000,
    art: 'few',
    featured: false,
    enabled: true,
    priceHintUsd: 1.99,
  },
  {
    id: 'a-handful',
    productId: `${PREFIX}.handful`,
    tier: 'MEDIUM',
    name: 'A HANDFUL',
    tagline: 'QUICK BOOST',
    blurb: 'A common flyer, with change left over.',
    base: 10000,
    bonus: 4000,
    art: 'handful',
    featured: false,
    enabled: true,
    priceHintUsd: 4.99,
  },
  {
    id: 'a-pile',
    productId: `${PREFIX}.pile`,
    tier: 'LARGE',
    name: 'A PILE',
    tagline: 'THE RARE PACK',
    blurb: 'A rare flyer, with change left over.',
    base: 20000,
    bonus: 10000,
    art: 'pile',
    featured: true,
    enabled: true,
    priceHintUsd: 9.99,
  },
  {
    id: 'a-heap',
    productId: `${PREFIX}.heap`,
    tier: 'PREMIUM',
    name: 'A HEAP',
    tagline: 'BIG SPENDER',
    blurb: 'Most of a level, or the legendary flyer with change.',
    base: 40000,
    bonus: 24000,
    art: 'heap',
    featured: false,
    enabled: true,
    priceHintUsd: 19.99,
  },
  {
    id: 'ouch-vault',
    productId: `${PREFIX}.vault`,
    tier: 'ULTIMATE',
    name: 'THE OUCH VAULT',
    tagline: 'BEST VALUE',
    blurb: 'Two levels and change, at the best rate in the shop.',
    base: 100000,
    bonus: 75000,
    art: 'vault',
    featured: false,
    enabled: true,
    priceHintUsd: 49.99,
  },
];

/** Everything on sale, in display order. Disabled bundles stay in the file. */
export function storeBundles() {
  return STORE_BUNDLES.filter((b) => b.enabled !== false);
}

export function bundleById(id) {
  return STORE_BUNDLES.find((b) => b.id === id) || null;
}

export function bundleForProduct(productId) {
  return STORE_BUNDLES.find((b) => b.productId === productId) || null;
}

/** What the player actually receives: base plus bonus. */
export function bundleTotal(bundle) {
  if (!bundle) return 0;
  return Math.round(bundle.base + bundle.bonus);
}

/** The bonus as a share of the base, for the "+25% BONUS" line. */
export function bonusPercent(bundle) {
  if (!bundle || !bundle.base || !bundle.bonus) return 0;
  return Math.round((bundle.bonus / bundle.base) * 100);
}

/** How many Ouch Bucks a dollar buys at the planning price. Value curve only. */
export function bucksPerDollar(bundle) {
  if (!bundle || !bundle.priceHintUsd) return 0;
  return bundleTotal(bundle) / bundle.priceHintUsd;
}

/** The product ids the app asks StoreKit about, in one array. */
export function productIds() {
  return storeBundles().map((b) => b.productId);
}
