// What Ouch Bucks will buy, once there is something to buy.
//
// The catalog is deliberately empty: no placeholder levels or characters are
// listed, so nothing can appear purchasable before it actually exists. When real
// content arrives it is one entry per item, and the wallet already handles the
// purchase:
//
//   { id: 'level-rooftops', kind: 'level', name: 'ROOFTOPS', tier: 'advanced', price: 14000 }
//
// Keeping each price inside the band for its kind and tier is what keeps the
// economy consistent; test/wallet.mjs checks the bands.

import { PRICE_BANDS } from './economy.js';

/** The real catalog. Empty by design until content ships. */
export const ITEMS = [];

export function bandFor(kind, tier) {
  return PRICE_BANDS[kind]?.[tier] || null;
}

/** True when an item's price sits inside the published range for its kind and tier. */
export function inBand(item) {
  const band = bandFor(item.kind, item.tier);
  if (!band) return false;
  return item.price >= band[0] && item.price <= band[1];
}

export function itemById(id) {
  return ITEMS.find((item) => item.id === id) || null;
}

/** Everything currently on offer. */
export function offers() {
  return ITEMS.slice();
}
