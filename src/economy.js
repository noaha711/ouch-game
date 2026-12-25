// The Ouch Bucks economy, in one place.
//
// Every number a player can earn or spend lives here, so balancing is an edit to
// this file and never a change to logic:
//   * daily challenge rewards by difficulty, and the all-three sweep bonus;
//   * the twenty permanent legendary payouts;
//   * the price bands future levels and characters will sit inside.
//
// Nothing here knows about the game. src/wallet.js moves the money, and
// src/missions.js decides when a challenge has been finished.

export const CURRENCY = {
  name: 'OUCH BUCKS',
};

/**
 * The economy trim, and it is one number on purpose.
 *
 * Every reward the game pays is now multiplied by this before it reaches the
 * wallet. 0.9 is a ten per cent cut: enough to slow the long-run balance and
 * give saving a point again, far too small to make a run feel worthless. Shop
 * prices, character prices and level prices are untouched, so the same money
 * buys exactly what it bought before.
 *
 * The balance targets this file now aims for:
 *   a good run (one legendary challenge)   450-2,250
 *   a full set of three dailies             1,350  (twice the old 675)
 *   one daily launch (EV)                     780
 *   a 80,000-buck level                 34 good daily rounds
 *   the 600 / 1,200 extra shots         under one launch's value (780)
 * Because the cut is one multiplier, a later change is a one-line edit, and a
 * reward that is added tomorrow is trimmed with the rest without another pass.
 */
export const REWARD_SCALE = 0.9;

/**
 * A reward, after the trim. Small amounts land on a five so a payout still
 * reads like money (55, not 54); anything from 1,000 is exact.
 */
export function scaleReward(n) {
  const value = Math.round(Number(n) || 0);
  if (value <= 0) return 0;
  const cut = value * REWARD_SCALE;
  return value < 1000 ? Math.max(5, Math.round(cut / 5) * 5) : Math.round(cut);
}

/** Paid the moment an individual daily challenge is completed. A full set is now
 *  worth about one good run, so the daily habit pays as much as the big tier. */
export const DAILY_REWARDS = {
  easy: scaleReward(200),
  medium: scaleReward(300),
  hard: scaleReward(400),
};

/** Paid once per cycle when all three dailies are done, on top of the three above. */
export const DAILY_BONUS = scaleReward(600);

/**
 * The one-off legendary payouts were far too rich beside the shelf: two of them
 * bought a 40,000-buck level. They are cut to about a third so one legendary is
 * worth a good run (2,700 at the very top) and a level is roughly fifteen to
 * twenty good runs away.
 */
export const SPECIAL_TRIM = 0.25;

/**
 * The twenty permanent challenges, keyed by challenge id so a reward always
 * travels with its challenge. Scaled by difficulty:
 *   difficult 1,000-2,000 · very difficult 2,500-3,500 ·
 *   extreme 4,500-6,000 · legendary 7,500-10,000
 * No two legendary rewards are identical.
 */
const SPECIAL_BASE = {
  'first-blood': 1000,
  'street-sweeper': 1500,
  'demolition-day': 3000,
  'wrecking-crew': 6000,
  'long-shot': 2000,
  'frequent-flyer': 1200,
  'sky-miles': 3000,
  'combo-starter': 1000,
  'combo-master': 2800,
  'combo-legend': 5000,
  'heavy-hitter': 1500,
  'meteor': 9000,
  'parking-problem': 2600,
  'vehicle-graveyard': 8000,
  'ad-blocked': 2500,
  'billboard-baron': 8500,
  'chopper-stopper': 3000,
  'air-superiority': 9500,
  'crowd-surfer': 5500,
  'ouch-millionaire': 10000,

  // Splashworld: the same bands, its own list. The park pays for the things
  // that only exist there — the flumes, the river, the air lifts, the bucket
  // and the bowl — as well as its own share of breaking things.
  'first-dunk': 1000,
  'park-flume': 1400,
  'park-river-rat': 1800,
  'park-pad': 1600,
  'park-distance': 1200,
  'park-bucket': 2600,
  'park-bowl': 3200,
  'park-flume-run': 3000,
  'park-river-guide': 2800,
  'park-combo': 3500,
  'park-airmail': 5200,
  'park-poolshark': 4600,
  'park-wreck': 5800,
  'park-impact': 8000,
  'park-millionaire': 9500,

  // The second shelf: one launch, measured on its own terms. Same bands as
  // their neighbours above, and no two on a map pay the same.
  'speed-demon': 2700,
  'terminal-velocity': 5200,
  'high-rise': 2650,
  'stratosphere': 7800,
  'hang-time': 2850,
  'tumble-dryer': 1800,
  'human-blender': 5600,
  'one-man-riot': 5800,
  'combo-titan': 8200,
  'mix-master': 2900,
  'full-spectrum': 8600,
  'switchback': 5100,
  'sky-priority': 9000,
  'convoy': 3200,
  'sign-language': 5400,
  'grit': 3300,

  'park-poolcrawl': 1900,
  'park-soaked': 2700,
  'park-slide-chain': 2550,
  'park-rapids': 3100,
  'park-double-flush': 5000,
  'park-updraft': 4800,
  'park-plunge': 5300,
  'park-high-diver': 5600,
  'park-feather': 4700,
  'park-flip': 3400,
  'park-tour': 8300,
  'park-demolition': 9200,

  // Themepark: its own shelf, with its own unique payouts.
  'theme-first-wreck': 1340,
  'theme-park-flier': 1560,
  'theme-big-top-impact': 1780,
  'theme-midway-trasher': 2660,
  'theme-carousel-combo': 2760,
  'theme-crowd-control': 2940,
  'theme-petting-zoo': 3160,
  'theme-spin-cycle': 3340,
  'theme-sky-drop': 4880,
  'theme-loopy': 5060,
  'theme-big-drop': 5340,
  'theme-ride-rush': 5560,
  'theme-crowd-wave': 5740,
  'theme-one-ride-wrecker': 7820,
  'theme-midway-mayhem': 8220,
  'theme-showstopper': 8700,
  'theme-park-legend': 9020,
  'theme-across-the-park': 9240,
  'theme-grand-tour': 9600,
  'theme-air-show': 9860,
};

/** The table above, at the paid amounts: the one-off trim, then the common cut. */
export const SPECIAL_REWARDS = Object.fromEntries(
  Object.entries(SPECIAL_BASE).map(([id, value]) => [id, Math.round(scaleReward(Math.round(value * SPECIAL_TRIM)) / 5) * 5])
);

/**
 * OUCH! DAILY LAUNCH — the twelve prize sectors, clockwise from the pointer.
 *
 * The one free launch per day lands on one of these. The distribution is shaped
 * so most days are a modest win and the big ones are worth the wait:
 *
 *   45 x3 · 90 x2 · 180 x2 · 315 x2 · 450 x1 · 675 x1 · 2,250 x1 (JACKPOT)
 *
 * Expected value: 390 a day (4,680 across the twelve). One launch in four pays
 * the floor, one in twelve pays the jackpot.
 *
 * Scale check against the rest of the economy: the three daily challenges pay
 * 90 / 135 / 180 plus a 270 sweep (675 for a full set), characters cost
 * 4,000-54,000, and the permanent challenges pay 900-9,000 once each. So a
 * launch is worth a little over half a full daily set for one pull, and about
 * twelve launches buy a standard character on their own. That is deliberately
 * generous — the wheel is the game's daily treat — but it is the lever to pull
 * first if the economy ever needs tightening: the two 315s are the cheapest
 * tier to trim without flattening the shape.
 *
 * The numbers live here; the colours and the jackpot's dressing live in
 * src/dailyLaunch.js and src/dailyArena.js.
 */
const LAUNCH_BASE = [
  100, 200, 700, 100, 400, 1000, 100, 700, 200, 1500, 400, 5000,
];

/** The wheel above, at the paid amounts. Expected value 780 a launch: the 600
 *  second shot is good value and the 1,200 third is a fair gamble. */
export const DAILY_LAUNCH_PRIZES = LAUNCH_BASE.map(scaleReward);

/** Floors, used only if a challenge is ever added without its own reward. */
export const DIFFICULTY_FLOOR = {
  common: 1000,
  rare: 2500,
  epic: 4500,
  legendary: 7500,
};

/**
 * Placeholder price bands for content that does not exist yet. A future level or
 * character picks a kind and a tier, and its price sits inside that range.
 *
 * Every price the game charges went up by twenty per cent, so these bands went
 * up by the same twenty per cent: a shelf item still fits the band it did.
 */
export const PRICE_BANDS = {
  level: {
    standard: [9600, 14400],
    advanced: [14400, 21600],
    premium: [21600, 40000],
  },
  character: {
    standard: [14400, 21600],
    advanced: [21600, 30000],
    rare: [30000, 42000],
  },
};

/**
 * The ceiling for a single amount and for the balance. Far beyond anything the
 * game can pay or charge, it is here so a bad number can never push the wallet
 * into floating-point territory, where adding 1 stops changing anything.
 */
export const MAX_BALANCE = Number.MAX_SAFE_INTEGER;

/** A whole, non-negative number of bucks. Everything that touches money goes through this. */
export const bucks = (n) => {
  const value = Math.round(Number(n));
  return Number.isFinite(value) && value > 0 && value <= MAX_BALANCE ? value : 0;
};

/** The balance as a player reads it: 1,250. */
export const formatBucks = (n) => bucks(n).toLocaleString('en-US');

export function dailyReward(difficulty) {
  return bucks(DAILY_REWARDS[difficulty]);
}

export function specialReward(id, difficulty = 'common') {
  return bucks(SPECIAL_REWARDS[id]) || scaleReward(Math.round(DIFFICULTY_FLOOR[difficulty] * SPECIAL_TRIM));
}

/**
 * Phase 4 — a main run pays Ouch Bucks, and the results card shows the math.
 *
 * The payout is small beside a daily or a challenge, so ordinary throwing is a
 * top-up and not the main earn path: 1 Buck per 1,000 score, 10 per destroyed
 * prop, and 20 per combo step above x1. A good run (around 100,000 score, a
 * dozen wrecks and an x8 combo) pays about 360; a 1,000,000 legendary run pays
 * about 1,300, beside the 450-2,250 a legendary challenge pays once.
 */
export const RUN_PAYOUT = {
  scorePerBuck: 1000,
  wreckedPerBuck: 10,
  comboStepPerBuck: 20,
};

/**
 * Phase F: each level's run payout sheet. A bigger map pays a little less per
 * point, per wreck and per combo step, so one good launch feels worth about
 * the same whichever place it happened on and no park is the obvious farm.
 */
export const RUN_PAYOUT_BY_LEVEL = {
  downtown: { scorePerBuck: 1000, wreckedPerBuck: 10, comboStepPerBuck: 20 },
  waterpark: { scorePerBuck: 900, wreckedPerBuck: 18, comboStepPerBuck: 18 },
  themepark: { scorePerBuck: 950, wreckedPerBuck: 18, comboStepPerBuck: 17 },
};

/** The rates for one level, or the street's sheet when none is named. */
export function runPayoutRates(level = null) {
  return (level && RUN_PAYOUT_BY_LEVEL[level]) || RUN_PAYOUT;
}

/** The itemised Ouch Bucks math for one finished free-play launch. */
export function runPayout({ score = 0, destroyed = 0, bestCombo = 1, level = null } = {}) {
  const rates = runPayoutRates(level);
  const points = Math.max(0, Math.floor(Number(score) || 0));
  const wrecked = Math.max(0, Math.floor(Number(destroyed) || 0));
  const combo = Math.max(1, Number(bestCombo) || 1);
  const comboText = Number.isInteger(combo) ? String(combo) : combo.toFixed(1);
  const scoreBucks = Math.floor(points / rates.scorePerBuck);
  const wreckBucks = wrecked * rates.wreckedPerBuck;
  const comboBucks = Math.floor((combo - 1) * rates.comboStepPerBuck + 1e-9);
  const lines = [
    {
      key: 'score',
      label: 'SCORE',
      detail: `${points.toLocaleString('en-US')} / ${rates.scorePerBuck}`,
      amount: scoreBucks,
    },
    {
      key: 'wrecked',
      label: 'DESTROYED',
      detail: `${wrecked} x ${rates.wreckedPerBuck}`,
      amount: wreckBucks,
    },
    {
      key: 'combo',
      label: 'BEST COMBO',
      detail: `(x${comboText} - 1) x ${rates.comboStepPerBuck}`,
      amount: comboBucks,
    },
  ];
  return {
    total: scoreBucks + wreckBucks + comboBucks,
    score: points,
    destroyed: wrecked,
    bestCombo: combo,
    level: level || null,
    rates,
    lines,
  };
}

/** The range a future item of this kind and tier should be priced inside. */
export function priceBand(kind, tier) {
  return PRICE_BANDS[kind]?.[tier] || null;
}
