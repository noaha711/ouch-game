// Per-level BEST scores. One key and one reader for the HUD, the results card
// and the stats page, so every screen shows the same number for a level.

export const BEST_PREFIX = 'ouch.best.';

export function bestKey(levelId) {
  return BEST_PREFIX + String(levelId || '');
}

function parseBest(raw) {
  const n = Number(raw || 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function readBest(levelId, storage = null) {
  if (!levelId) return 0;
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return 0;
    const key = bestKey(levelId);
    const primary = parseBest(store.getItem(key));
    if (primary > 0) return primary;
    // A damaged or missing primary falls back to the last good copy. Existing
    // single-key saves still read first, so no migration step is needed.
    const backup = parseBest(store.getItem(`${key}.bak`));
    if (backup > 0) {
      try { store.setItem(key, String(backup)); } catch (e) { /* keep the backup read */ }
    }
    return backup;
  } catch (e) {
    return 0;
  }
}

export function writeBest(levelId, value, storage = null) {
  if (!levelId) return 0;
  const n = Math.round(Number(value) || 0);
  const previous = readBest(levelId, storage);
  // a best only ever climbs: a stale write or an empty run can never reset it
  if (!(n > previous)) return previous;
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (store) {
      const key = bestKey(levelId);
      store.setItem(key, String(n));
      try { store.setItem(`${key}.bak`, String(n)); } catch (e) { /* primary is saved */ }
    }
  } catch (e) { /* private mode: no record saved, no harm */ }
  return n;
}
