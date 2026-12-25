// The career record: what the player has done in the street, the park and the
// pier, counted over every launch and never reset.
//
// The mini-game side of CHALLENGE ARENA keeps its own record (medals, bests,
// cup sweeps). This file is the other half: the free-play launches. It stores
// lifetime totals and personal bests, which is what the trophy shelf reads.
//
// One key, `ouch.career.v1`, written after every launch. Nothing here touches
// the wallet: a trophy pays through the challenge store's claim ledger.
import { createSaveSlot } from './save.js';
import { createKeyValueStore } from './platform.js';

const KEY = 'ouch.career.v1';

const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

/** Lifetime counters. Each one is a sum over every launch. */
export const CAREER_TOTALS = [
  'launches', 'wrecks', 'impacts', 'bill', 'distance',
  'props', 'npc', 'animals', 'heli', 'vehicles', 'boards',
  'pools', 'slides', 'vents', 'buckets', 'bowls', 'rivers', 'pads',
  'skySeq', 'perfectSky',
];

/** Personal bests, one launch each. */
export const CAREER_BESTS = [
  'score', 'combo', 'impact', 'dist', 'speed', 'height', 'air', 'spins',
  'wreck', 'chain', 'mix', 'unique', 'bill',
];

function blank() {
  const totals = {};
  const bests = {};
  for (const k of CAREER_TOTALS) totals[k] = 0;
  for (const k of CAREER_BESTS) bests[k] = 0;
  return { totals, bests, levels: {} };
}

export function createCareer({ storage = null, key = KEY } = {}) {
  const slot = createSaveSlot({ key, store: storage === null ? createKeyValueStore() : storage });
  let state = load();
  // One real new best, held only in memory until the next Stats visit counts it
  // up. It is deliberately not saved: the save format stays untouched, a reload
  // never replays the count-up, and reopening Stats cannot show it twice.
  let pendingRecord = null;

  function load() {
    const raw = slot.read() || {};
    const out = blank();
    const totals = raw.totals && typeof raw.totals === 'object' ? raw.totals : {};
    const bests = raw.bests && typeof raw.bests === 'object' ? raw.bests : {};
    for (const k of CAREER_TOTALS) out.totals[k] = num(totals[k]);
    for (const k of CAREER_BESTS) out.bests[k] = num(bests[k]);
    // an old save may have the counters at the root: read them in as well
    for (const k of CAREER_TOTALS) if (!totals[k] && num(raw[k])) out.totals[k] = num(raw[k]);
    if (raw.levels && typeof raw.levels === 'object') {
      for (const [id, n] of Object.entries(raw.levels)) out.levels[id] = num(n);
    }
    return out;
  }

  function save() {
    return slot.write({ v: 1, totals: state.totals, bests: state.bests, levels: state.levels });
  }

  /**
   * One finished launch. `s` is the same summary the results card and the
   * mission store read, so every number here already exists in the game.
   */
  function record(s = {}, { level = null } = {}) {
    // re-read first so a second open tab's launches are never overwritten
    state = load();
    const add = (k, v) => { state.totals[k] += num(v); };
    const keep = (k, v) => { state.bests[k] = Math.max(state.bests[k], num(v)); };
    const scoreBefore = state.bests.score;

    state.totals.launches += 1;
    add('wrecks', s.destroyed);
    add('impacts', s.impacts);
    add('bill', s.bill);
    add('distance', s.distance);
    add('props', s.propsHit);
    add('npc', s.npcRun);
    add('animals', s.animalRun);
    add('heli', s.heliRun);
    add('vehicles', s.vehRun);
    add('boards', s.boardRun);
    add('pools', s.poolRun);
    add('slides', s.slideRun);
    add('vents', s.ventRun);
    add('buckets', s.bucketRun);
    add('bowls', s.bowlRun);
    add('rivers', s.riverRun);
    add('pads', s.padRun);
    add('skySeq', s.seqSky);
    if (s.seqSky && s.npcRun > 0 && s.heliRun > 0) state.totals.perfectSky += 1;

    keep('score', s.score);
    keep('combo', s.bestCombo);
    keep('impact', s.bestImpact);
    keep('dist', s.distance);
    keep('speed', s.topSpeed);
    keep('height', s.height);
    keep('air', s.airTime);
    keep('spins', s.spins);
    keep('wreck', s.wreckRun);
    keep('chain', s.chainKinds);
    keep('mix', s.mix);
    keep('unique', s.uniqueProps);
    keep('bill', s.bill);

    if (level) state.levels[level] = (state.levels[level] || 0) + 1;
    // A strictly higher score is a real new record. Equal or lower scores leave
    // any waiting record alone so the latest true best still gets its one count.
    if (state.bests.score > scoreBefore && state.bests.score > 0) {
      pendingRecord = {
        from: Math.round(scoreBefore),
        to: Math.round(state.bests.score),
        level: level || null,
      };
    }
    save();
    return stats();
  }

  function stats() {
    return {
      ...state.totals,
      levelCount: Object.keys(state.levels).length,
      launchesOn: { ...state.levels },
      // the trophy shelf reads these two bags by name
      best: { ...state.bests },
      total: { ...state.totals },
    };
  }

  /** Consume the one pending new-record count-up, if there is one. */
  function takeNewRecord() {
    const out = pendingRecord;
    pendingRecord = null;
    return out;
  }

  return {
    record,
    stats,
    takeNewRecord,
    key,
    reset: () => { state = blank(); pendingRecord = null; save(); },
  };
}

/** The game's single career record. */
export const career = createCareer();
