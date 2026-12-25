// Phase F: one scoring sheet per level.
//
// The shared block in CONFIG.score is the street's sheet and the fallback for
// a mode with no level (the daily launch). Every playable level is resolved
// through here, so scoring, the HUD tiers and the tests all read the same
// numbers for the level being played.
import { CONFIG } from './config.js';

export const SCORE_LEVELS = ['downtown', 'waterpark', 'themepark'];
export const DEFAULT_SCORE_LEVEL = 'downtown';

function resolve(levelId) {
  const base = CONFIG.score || {};
  const tables = base.levels || {};
  const id = tables[levelId] ? levelId : DEFAULT_SCORE_LEVEL;
  const over = tables[id] || {};
  return {
    ...base,
    ...over,
    combo: { ...(base.combo || {}), ...(over.combo || {}) },
    awards: { ...(base.awards || {}), ...(over.awards || {}) },
    nearMiss: { ...(base.nearMiss || {}), ...(over.nearMiss || {}) },
    bestTargets: { ...(base.bestTargets || {}), ...(over.bestTargets || {}) },
    tiers: over.tiers || base.tiers || [],
  };
}

const cache = new Map();

/** The complete scoring sheet for a level. Unknown ids fall back to the street. */
export function scoreProfile(levelId) {
  const id = String(levelId || DEFAULT_SCORE_LEVEL);
  if (!cache.has(id)) cache.set(id, resolve(id));
  return cache.get(id);
}

/** A level's score targets: weak, medium, full and legendary. */
export function scoreTargets(levelId) {
  return scoreProfile(levelId).bestTargets || {};
}
