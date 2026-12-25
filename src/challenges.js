// CHALLENGE ARENA: the mini-game collection that sits beside the free-play
// levels. Everything here is data plus the small amount of machinery the mode
// needs: the cups and their challenges, the medal rules, the save record, the
// Ouch Bucks payouts, and the props each challenge puts in the world.
//
// The games themselves are not separate scenes. A challenge is played on one of
// the two real levels, with the real sling, ragdoll and physics, and this module
// only decides what is standing in front of the player, what counts as a hit,
// when the clock runs out and what the score is worth. That keeps the mode inside
// the existing game instead of beside it: no second renderer, no second world.
//
// A challenge is a definition with:
//   kind      the objective: knock / bump / score / splash / ring
//   medals    the three thresholds, lowest first (ring counts down, not up)
//   time      seconds on the clock once the first launch is released
//   launches  how many throws the run is worth
//   layout    the props that go in the world, if any
//
// Progress is a small record under its own save key, paid through the wallet's
// claim ledger so a medal can never pay twice. Cups open in order: three medals
// in the cup before, and the next one is yours.

import { createSaveSlot } from './save.js';
import { createKeyValueStore } from './platform.js';
import { scaleReward } from './economy.js';
import { wallet as gameWallet } from './wallet.js';
import { bucks } from './economy.js';
import { career } from './career.js';

export const CHALLENGE_KEY = 'ouch.challenges.v1';

/** The three medals, easiest first. `amount` is the Ouch Bucks payout. */
export const MEDALS = [
  { id: 'bronze', label: 'BRONZE', amount: scaleReward(60) },
  { id: 'silver', label: 'SILVER', amount: scaleReward(150) },
  { id: 'gold', label: 'GOLD', amount: scaleReward(320) },
];

export const MEDAL_RANK = { bronze: 1, silver: 2, gold: 3 };

/** Every challenge in a cup cleared is worth this on top of the medals. */
export const CUP_BONUS = scaleReward(600);

/** One challenge carries a bonus every day, and the pick moves on at midnight. */
export const FEATURED_BONUS = scaleReward(250);

/** The calendar day, as a stable key (`2026-12-06`). */
export function dayStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Today's featured challenge. The daily rotation slot is the one source for the
 * pick: the card, the hub and the rotation bonus all name the same game, so they
 * can never disagree. `options.unlockedCups` keeps the pick inside the cups the
 * player has opened; without it the whole shelf walks in calendar order.
 */
export function featuredChallenge(date = new Date(), options = {}) {
  return rotationSlots(date, options)[0].game;
}

const fmt = (n) => Math.round(Number.isFinite(n) ? n : 0).toLocaleString('en-US');

/** The three cups. `unlock` is the number of medals needed to open the cup. */
export const CUPS = [
  {
    id: 'street',
    name: 'STREET MAYHEM',
    tag: 'URBAN JUNGLE',
    level: 'downtown',
    blurb: 'A bowling lane painted down a closed street, barrels in the road and targets down the block.',
    unlock: 0,
  },
  {
    id: 'splash',
    name: 'SPLASH MAYHEM',
    tag: 'SPLASH WORLD',
    level: 'waterpark',
    blurb: 'A target ring in the main pool, the biggest splash in the park, and targets on the deck.',
    unlock: 3,
  },
  {
    id: 'total',
    name: 'TOTAL MAYHEM',
    tag: 'BOTH WORLDS',
    level: 'downtown',
    blurb: 'Bumpers, wreckage and a park-wide rampage. Everything the game has, at once.',
    unlock: 6,
  },
  {
    id: 'themepark',
    name: 'PARK MAYHEM',
    tag: 'THEME PARK',
    level: 'themepark',
    blurb: 'A carnival lane, a flight through the big wheel, a landing on the teacups and the castle itself.',
    unlock: 9,
  },
];

/* --------------------------------------------------------------- the games */

const CHALLENGE_DEFS = [
  // ---- STREET MAYHEM --------------------------------------------------------
  {
    id: 'human-bowling',
    cup: 'street',
    level: 'downtown',
    name: 'HUMAN BOWLING',
    tagline: 'Ten pins. Three frames.',
    brief: 'Bowl your body down the lane. Two balls a frame, three frames, one score.',
    hint: 'Flat and fast down the middle. A strike pays more when the frame before it was a strike too.',
    mode: 'pin',
    kind: 'knock',
    unit: 'PTS',
    frames: 3,
    medals: { bronze: 20, silver: 32, gold: 42 },
    time: 150,
    launches: 6,
    // the lane is painted down the closed street, the pins stand at its far end
    layout: { type: 'pins', at: { x: 30, z: 0 }, pinScale: 1.25 },
    goal: 'SCORE {goal} PTS',
  },
  {
    id: 'target-hunt',
    cup: 'street',
    level: 'downtown',
    name: 'TARGET HUNT',
    tagline: 'Eight targets. Some hide.',
    brief: 'Smash the panels down the street. Purple ones are hidden, gold ones are worth the most.',
    hint: 'Three throws and forty seconds. The purple panels are tucked behind the street furniture, so throw low and wide.',
    mode: 'hunt',
    kind: 'knock',
    unit: 'PTS',
    medals: { bronze: 900, silver: 1500, gold: 2000 },
    time: 40,
    launches: 3,
    layout: { type: 'hunt', at: { x: 26, z: 0 } },
    goal: 'SCORE {goal} PTS',
  },
  {
    id: 'explosive-frenzy',
    cup: 'street',
    level: 'downtown',
    name: 'EXPLOSIVE FRENZY',
    tagline: 'Eleven barrels. Two throws.',
    brief: 'Set the ring off and keep the chain going. Wreckage pays too.',
    hint: 'Hit the middle of the ring and the blast walks around it. A long chain is worth more than a wide one.',
    mode: 'blast',
    kind: 'knock',
    unit: 'PTS',
    medals: { bronze: 1800, silver: 2800, gold: 3600 },
    time: 45,
    launches: 2,
    layout: { type: 'barrels', at: { x: 30, z: 0 } },
    goal: 'SCORE {goal} PTS',
  },

  // ---- SPLASH MAYHEM --------------------------------------------------------
  {
    id: 'splash-bullseye',
    cup: 'splash',
    level: 'waterpark',
    name: 'SPLASH BULLSEYE',
    tagline: 'A ring in the pool. You are the dart.',
    brief: 'Land as close to the middle of the ring as you can. Three throws, best one counts.',
    hint: 'The ring floats in the main pool, straight ahead. A flat, fast throw holds its line; a high one drops short. A landing on the deck does not count.',
    kind: 'ring',
    unit: 'M',
    lowerIsBetter: true,
    medals: { bronze: 6, silver: 3.5, gold: 1.8 },
    time: 60,
    launches: 3,
    layout: { type: 'ring', at: { x: 30, z: -2 }, radius: 2.4 },
    goal: 'LAND WITHIN {goal} m OF THE RING',
  },
  {
    id: 'cannonball',
    cup: 'splash',
    level: 'waterpark',
    name: 'CANNONBALL',
    tagline: 'The judges only score the splash.',
    brief: 'Hit the water as hard as you can. Two throws, the biggest splash counts.',
    hint: 'The main pool is straight ahead and it is deep enough for a big entry. Fall from high, and go in flat or feet first. The deck does not count.',
    kind: 'splash',
    unit: 'M/S',
    medals: { bronze: 8, silver: 10.5, gold: 13 },
    time: 45,
    launches: 2,
    layout: null,
    goal: 'SPLASH AT {goal} M/S',
  },
  {
    id: 'deck-dash',
    cup: 'splash',
    level: 'waterpark',
    name: 'DECK DASH',
    tagline: 'Targets on the pool deck.',
    brief: 'Smash the target panels along the main pool deck in two throws.',
    hint: 'They line the north bank. A long, flat throw skims the deck and takes two or three.',
    kind: 'knock',
    unit: 'TARGETS',
    medals: { bronze: 3, silver: 5, gold: 6 },
    time: 45,
    launches: 2,
    // along the west rim of the main pool, where the deck is clear and wide
    layout: { type: 'park-boards', at: { x: 14.4, z: 0 } },
    goal: 'SMASH {goal} TARGETS',
  },
  {
    id: 'wave-rider',
    cup: 'splash',
    level: 'waterpark',
    name: 'WAVE RIDER',
    tagline: 'Four buoys. One body.',
    brief: 'Hit the water and swim the four floating buoys before the clock runs out.',
    hint: 'A flick off the water is a kick: spend them to cross the pool. Every buoy in order pays extra.',
    mode: 'wave',
    kind: 'score',
    unit: 'PTS',
    medals: { bronze: 1600, silver: 2400, gold: 3200 },
    time: 80,
    launches: 2,
    layout: null,
    // the buoys sit in the main pool, in a lap you can swim off one landing
    markers: [
      { kind: 'buoy', x: 22, z: -8, r: 1.7, index: 0 },
      { kind: 'buoy', x: 28, z: -2, r: 1.7, index: 1 },
      { kind: 'buoy', x: 34, z: 4, r: 1.7, index: 2 },
      { kind: 'buoy', x: 39, z: -7, r: 1.7, index: 3 },
    ],
    goal: 'BANK {goal} PTS',
  },

  // ---- TOTAL MAYHEM ---------------------------------------------------------
  {
    id: 'human-pinball',
    cup: 'total',
    level: 'downtown',
    name: 'HUMAN PINBALL',
    tagline: 'The street is the table.',
    brief: 'Bounce off the bumpers, smash the targets and finish on the bonus zone.',
    hint: 'Every bumper inside three seconds doubles the next one. Keep the body moving and it snowballs.',
    mode: 'bumper',
    kind: 'bump',
    // the painted bonus zone is data, so a new mode can have one too
    zone: { x: 30, z: -8.4, r: 3.2, y: 0.1, label: 'BONUS ZONE' },
    unit: 'PTS',
    medals: { bronze: 2500, silver: 4500, gold: 6000 },
    time: 50,
    launches: 3,
    layout: { type: 'bumpers', at: { x: 30, z: 0 } },
    goal: 'SCORE {goal} PTS',
  },
  {
    id: 'demolition-derby',
    cup: 'total',
    level: 'downtown',
    name: 'DEMOLITION DERBY',
    tagline: 'Thirty seconds. One street.',
    brief: 'Score as much as you can in a single throw before the clock runs out.',
    hint: 'Everything pays. The crosswalk, the shops and the hotel roof are all in range.',
    kind: 'score',
    unit: 'PTS',
    medals: { bronze: 40000, silver: 70000, gold: 100000 },
    // Phase F: each level's own score sheet changes what a medal is worth here.
    time: 30,
    launches: 1,
    layout: null,
    goal: 'SCORE {goal} PTS',
  },
  {
    id: 'park-rampage',
    cup: 'total',
    level: 'waterpark',
    name: 'PARK RAMPAGE',
    tagline: 'The whole park, forty seconds.',
    brief: 'One throw, forty seconds, as much wreckage as the water park will give you.',
    hint: 'The pool crowds, the food court and the slide yard all pay. Pick a line before you pull.',
    kind: 'score',
    unit: 'PTS',
    medals: { bronze: 27000, silver: 50000, gold: 82000 },
    time: 40,
    launches: 1,
    layout: null,
    goal: 'SCORE {goal} PTS',
  },
  {
    id: 'airborne-assault',
    cup: 'total',
    level: 'downtown',
    name: 'AIRBORNE ASSAULT',
    tagline: 'Three rings. One flight.',
    brief: 'Thread the floating rings, then land in the zone. Distance and bounces pay as well.',
    hint: 'Pull deep and aim through the first ring. Steer in the air: the landing zone is past the last ring.',
    mode: 'air',
    kind: 'score',
    unit: 'PTS',
    medals: { bronze: 2400, silver: 3400, gold: 4600 },
    distanceFree: 30,
    distancePerMetre: 7,
    time: 90,
    launches: 2,
    layout: null,
    // rings over the street, on the arc a full pull flies, then a landing pad
    markers: [
      { kind: 'ring', x: 10, y: 7, z: 0, r: 2.9, index: 0 },
      { kind: 'ring', x: 24, y: 8.6, z: 0, r: 2.9, index: 1 },
      { kind: 'ring', x: 38, y: 7, z: 0, r: 2.9, index: 2 },
      { kind: 'pad', x: 54, y: 0.1, z: 0, r: 3.8 },
    ],
    goal: 'SCORE {goal} PTS',
  },

  // ---- PARK MAYHEM ----------------------------------------------------------
  {
    id: 'carnival-bowling',
    cup: 'themepark',
    level: 'themepark',
    name: 'CARNIVAL BOWLING',
    tagline: 'Ten pins on the midway.',
    brief: 'Bowl your body down the carnival lane. Two balls a frame, three frames, one score.',
    hint: 'The lane is painted on the main street, in front of the castle. Flat and fast down the middle: a strike pays more when the frame before it was a strike too.',
    mode: 'pin',
    kind: 'knock',
    unit: 'PTS',
    frames: 3,
    medals: { bronze: 22, silver: 35, gold: 46 },
    time: 150,
    launches: 6,
    layout: { type: 'pins', at: { x: 24, z: 0 }, arenaR: 9, pinScale: 1.55 },
    goal: 'SCORE {goal} PTS',
  },
  {
    id: 'ferris-launch',
    cup: 'themepark',
    level: 'themepark',
    name: 'FERRIS LAUNCH',
    tagline: 'Three hoops, then the wheel.',
    brief: 'Fly through hoops 1, 2 and 3 in order, then land on the pad under the big wheel.',
    hint: 'Pull deep and aim through the first hoop. Steer in the air: the pad sits past the last hoop, on the lawn in front of the big wheel.',
    mode: 'air',
    kind: 'score',
    unit: 'PTS',
    medals: { bronze: 2700, silver: 3900, gold: 5200 },
    distanceFree: 40,
    distancePerMetre: 5,
    time: 90,
    launches: 2,
    layout: null,
    markers: [
      { kind: 'ring', x: 40, y: 6.2, z: 22, r: 2.9, index: 0 },
      { kind: 'ring', x: 54, y: 7.6, z: 36, r: 2.9, index: 1 },
      { kind: 'ring', x: 68, y: 8.4, z: 50, r: 2.9, index: 2 },
      { kind: 'pad', x: 78, y: 0.1, z: 64, r: 3.8 },
    ],
    goal: 'SCORE {goal} PTS',
  },
  {
    id: 'teacup-landing',
    cup: 'themepark',
    level: 'themepark',
    name: 'TEACUP LANDING',
    tagline: 'The cups are the target.',
    brief: 'Land as close to the middle of the teacup ring as you can. Three throws, the best one counts.',
    hint: 'The ring is painted round a teacup on the ride district lawn, west of the carousel. A flat, fast throw holds its line; a high one drops short.',
    kind: 'ring',
    unit: 'M',
    lowerIsBetter: true,
    medals: { bronze: 5.5, silver: 3.2, gold: 1.6 },
    time: 60,
    launches: 3,
    layout: { type: 'ring', at: { x: 60, z: 32 }, radius: 2.4, cup: true },
    goal: 'LAND WITHIN {goal} m OF THE RING',
  },
  {
    id: 'castle-demolition',
    cup: 'themepark',
    level: 'themepark',
    name: 'CASTLE DEMOLITION',
    tagline: 'One throw at the keep.',
    brief: 'One throw, forty seconds. Take the castle apart and score as much as you can.',
    hint: 'The castle closes the main street, dead ahead of the launch pad. Aim high and long: the keep, the towers and the wings all pay.',
    kind: 'score',
    unit: 'PTS',
    medals: { bronze: 24000, silver: 46000, gold: 76000 },
    time: 40,
    launches: 1,
    layout: null,
    goal: 'SCORE {goal} PTS',
  },
];

/**
 * The modes whose score is "wreck the place": scenery pays into them because
 * wrecking is the job. A bowling lane or a target hunt is judged on its own
 * props, so a bench that happens to break must not buy a medal there.
 */
export const SCENERY_MODES = new Set(['blast', 'air', 'bumper', 'wave']);

/** Every challenge, in cup order and then in the order it is listed. */
export const CHALLENGES = CHALLENGE_DEFS.map((def, i) => ({
  ...def,
  order: i,
  cupName: (CUPS.find((c) => c.id === def.cup) || CUPS[0]).name,
}));

export const CHALLENGE_BY_ID = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));

export function challengeById(id) {
  return (id && CHALLENGE_BY_ID[id]) || null;
}

export function challengesInCup(cupId) {
  return CHALLENGES.filter((c) => c.cup === cupId);
}

/** The challenge after this one, across cups, or null at the very end. */
export function nextChallenge(def) {
  if (!def) return null;
  return CHALLENGES[def.order + 1] || null;
}

/** The goal line in the brief, written for the bronze medal. */
export function goalText(def) {
  const goal = def.medals.bronze;
  return (def.goal || '').replace('{goal}', def.lowerIsBetter ? String(goal) : fmt(goal));
}

/** A value written the way the challenge reads it. */
export function formatValue(def, value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (def.kind === 'score') return fmt(value);
  if (def.unit === 'M') return value.toFixed(1);
  if (def.unit === 'M/S') return value.toFixed(1);
  return fmt(value);
}

/** What the HUD says this run is worth right now. */
export function metricText(def, value) {
  return `${formatValue(def, value)} ${def.unit}`;
}

/** The best of two values, given which direction the challenge scores in. */
export function bestValue(def, a, b) {
  if (a === null || a === undefined) return b;
  if (b === null || b === undefined) return a;
  return def.lowerIsBetter ? Math.min(a, b) : Math.max(a, b);
}

/** The medal this value earns, or null for a run that falls short. */
export function medalFor(def, value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const m = def.medals;
  if (def.lowerIsBetter) {
    if (value <= m.gold) return 'gold';
    if (value <= m.silver) return 'silver';
    if (value <= m.bronze) return 'bronze';
    return null;
  }
  if (value >= m.gold) return 'gold';
  if (value >= m.silver) return 'silver';
  if (value >= m.bronze) return 'bronze';
  return null;
}

/** The medal a record already holds, by rank. */
export function medalRank(medal) {
  return MEDAL_RANK[medal] || 0;
}

/* ---------------------------------------------------- the rest of the mode */

/**
 * Every game gets a face: a two-colour tile and a glyph for the hub cards. The
 * art is drawn in the UI (no textures, no downloads), so a card costs nothing
 * and still reads at a glance on a phone.
 */
export const GAME_ART = {
  'human-bowling': { difficulty: 'EASY', icon: 'pin', from: 'fbbf24', to: 'b45309' },
  'target-hunt': { difficulty: 'MEDIUM', icon: 'target', from: '38bdf8', to: '1d4ed8' },
  'explosive-frenzy': { difficulty: 'MEDIUM', icon: 'boom', from: 'fb923c', to: 'b91c1c' },
  'splash-bullseye': { difficulty: 'MEDIUM', icon: 'ring', from: '2dd4bf', to: '0e5e6e' },
  cannonball: { difficulty: 'HARD', icon: 'splash', from: '60a5fa', to: '1e3a8a' },
  'deck-dash': { difficulty: 'MEDIUM', icon: 'board', from: 'a3e635', to: '15803d' },
  'wave-rider': { difficulty: 'MEDIUM', icon: 'wave', from: '22d3ee', to: '0e7490' },
  'human-pinball': { difficulty: 'HARD', icon: 'bumper', from: 'c084fc', to: '6d28d9' },
  'demolition-derby': { difficulty: 'HARD', icon: 'wreck', from: 'a16207', to: '451a03' },
  'park-rampage': { difficulty: 'BRUTAL', icon: 'park', from: '34d399', to: '065f46' },
  'airborne-assault': { difficulty: 'HARD', icon: 'heli', from: 'a78bfa', to: '4c1d95' },
  'carnival-bowling': { difficulty: 'EASY', icon: 'tent', from: 'fde047', to: 'ca8a04' },
  'ferris-launch': { difficulty: 'HARD', icon: 'gate', from: 'f472b6', to: '9d174d' },
  'teacup-landing': { difficulty: 'MEDIUM', icon: 'cup', from: 'fb7185', to: '881337' },
  'castle-demolition': { difficulty: 'BRUTAL', icon: 'castle', from: 'e2e8f0', to: '475569' },
};

/**
 * Special missions: one shot goals on top of a mini-game's medal ladder, each
 * paying once. They are checked against the same value the medal is, so there
 * is nothing extra to measure during a run.
 */
export const MISSIONS = [
  { id: 'strike', game: 'human-bowling', title: 'STRIKE', brief: 'Score 32 in the lanes.', mode: 'gte', target: 32, reward: scaleReward(300), difficulty: 'MEDIUM' },
  { id: 'full-house', game: 'human-bowling', title: 'FULL HOUSE', brief: 'Score 42: three frames of strikes.', mode: 'gte', target: 42, reward: scaleReward(600), difficulty: 'HARD' },
  { id: 'scatter', game: 'target-hunt', title: 'SCATTER SHOT', brief: 'Bank 1,200 hunting panels.', mode: 'gte', target: 1200, reward: scaleReward(350), difficulty: 'MEDIUM' },
  { id: 'clean-sweep', game: 'target-hunt', title: 'CLEAN SWEEP', brief: 'Take every panel on the street.', mode: 'gte', target: 2000, reward: scaleReward(650), difficulty: 'HARD' },
  { id: 'fuse-lit', game: 'explosive-frenzy', title: 'FUSE LIT', brief: 'Bank 2,600 in one run.', mode: 'gte', target: 2600, reward: scaleReward(350), difficulty: 'MEDIUM' },
  { id: 'chain-king', game: 'explosive-frenzy', title: 'CHAIN KING', brief: 'Take the whole ring with one hit.', mode: 'gte', target: 3600, reward: scaleReward(750), difficulty: 'BRUTAL' },
  { id: 'pinpoint', game: 'splash-bullseye', title: 'PINPOINT', brief: 'Land within 1.5 m of the ring centre.', mode: 'lte', target: 1.5, reward: scaleReward(550), difficulty: 'HARD' },
  { id: 'big-splash', game: 'cannonball', title: 'BIG SPLASH', brief: 'Hit the water at 12 m/s.', mode: 'gte', target: 12, reward: scaleReward(500), difficulty: 'HARD' },
  { id: 'deck-sweep', game: 'deck-dash', title: 'DECK SWEEP', brief: 'Smash all six deck targets.', mode: 'gte', target: 6, reward: scaleReward(550), difficulty: 'HARD' },
  { id: 'buoy-run', game: 'wave-rider', title: 'BUOY RUN', brief: 'Take all four buoys in order.', mode: 'gte', target: 2400, reward: scaleReward(400), difficulty: 'MEDIUM' },
  { id: 'bumper-cars', game: 'human-pinball', title: 'BUMPER CARS', brief: 'Bank 3,500 on the table.', mode: 'gte', target: 3500, reward: scaleReward(450), difficulty: 'MEDIUM' },
  { id: 'ring-master', game: 'airborne-assault', title: 'RING MASTER', brief: 'Thread all three rings and land.', mode: 'gte', target: 3300, reward: scaleReward(600), difficulty: 'HARD' },
  { id: 'six-figures', game: 'demolition-derby', title: 'SIX FIGURES', brief: 'Score 100,000 in one throw.', mode: 'gte', target: 100000, reward: scaleReward(600), difficulty: 'HARD' },
  { id: 'park-bill', game: 'park-rampage', title: 'PARK BILL', brief: 'Score 82,000 in one throw.', mode: 'gte', target: 82000, reward: scaleReward(600), difficulty: 'HARD' },
  { id: 'midway-turkey', game: 'carnival-bowling', title: 'MIDWAY TURKEY', brief: 'Score 35 in the carnival lane.', mode: 'gte', target: 35, reward: scaleReward(300), difficulty: 'MEDIUM' },
  { id: 'wheel-run', game: 'ferris-launch', title: 'WHEEL RUN', brief: 'Thread all three hoops and land.', mode: 'gte', target: 3900, reward: scaleReward(600), difficulty: 'HARD' },
  { id: 'in-the-cup', game: 'teacup-landing', title: 'IN THE CUP', brief: 'Land within 2 m of the teacup ring.', mode: 'lte', target: 2, reward: scaleReward(500), difficulty: 'HARD' },
  { id: 'keep-down', game: 'castle-demolition', title: 'KEEP DOWN', brief: 'Score 60,000 at the castle.', mode: 'gte', target: 60000, reward: scaleReward(600), difficulty: 'HARD' },
];

export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

/** Has this mission's goal been met by a run worth `value`? */
export function missionDone(def, value) {
  if (!def || !Number.isFinite(value)) return false;
  return def.mode === 'lte' ? value <= def.target : value >= def.target;
}

export function missionsForGame(id) {
  return MISSIONS.filter((m) => m.game === id);
}

/**
 * Lifetime achievements: the long tail that keeps a shelf of medals worth
 * coming back to. `value(store)` reads the record, `goal` is what it takes, and
 * every one of them pays once through the wallet.
 */
/** The free-play record the trophies read. One function, so a trophy is a
 *  one-line reading of it and nothing has to be threaded through the store. */
const C = () => career.stats();

/** A best from the store, for the views that carry only part of the record. */
const bestOf = (s, id) => (s && typeof s.best === 'function' ? s.best(id) ?? 0 : 0);

export const ACHIEVEMENTS = [
  /* -- the mini-game shelf ------------------------------------------------ */
  { id: 'first-blood', cat: 'MINI-GAMES', title: 'FIRST BLOOD', brief: 'Earn your first medal.', goal: 1, value: (s) => s.totalMedals(), reward: scaleReward(200), icon: 'medal' },
  { id: 'hat-trick', cat: 'MINI-GAMES', title: 'HAT TRICK', brief: 'Hold medals in three games.', goal: 3, value: (s) => s.totalMedals(), reward: scaleReward(300), icon: 'medal' },
  { id: 'cup-runner', cat: 'MINI-GAMES', title: 'CUP RUNNER', brief: 'Clear a whole cup.', goal: 1, value: (s) => s.cupClears(), reward: scaleReward(600), icon: 'cup' },
  { id: 'gold-standard', cat: 'MINI-GAMES', title: 'GOLD STANDARD', brief: 'Earn five gold medals.', goal: 5, value: (s) => s.golds(), reward: scaleReward(800), icon: 'gold' },
  { id: 'ten-runs', cat: 'MINI-GAMES', title: 'TEN ROUNDS', brief: 'Finish ten challenge runs.', goal: 10, value: (s) => s.stats().runs, reward: scaleReward(400), icon: 'run' },
  { id: 'half-shelf', cat: 'MINI-GAMES', title: 'HALF THE SHELF', brief: 'Hold half the medals on the shelf.', goal: Math.ceil((CHALLENGES.length * MEDALS.length) / 2), value: (s) => s.totalMedals(), reward: scaleReward(900), icon: 'medal' },
  { id: 'all-gold', cat: 'MINI-GAMES', title: 'ALL THAT GLITTERS', brief: 'Earn nine gold medals.', goal: 9, value: (s) => s.golds(), reward: scaleReward(1500), icon: 'gold' },
  { id: 'grand-slam', cat: 'MINI-GAMES', title: 'GRAND SLAM', brief: 'Hold every medal on the shelf.', goal: CHALLENGES.length * MEDALS.length, value: (s) => s.totalMedals(), reward: scaleReward(3000), icon: 'cup' },
  { id: 'fifty-runs', cat: 'MINI-GAMES', title: 'ARCADE REGULAR', brief: 'Finish fifty challenge runs.', goal: 50, value: (s) => s.stats().runs, reward: scaleReward(900), icon: 'run' },
  { id: 'golds-twelve', cat: 'MINI-GAMES', title: 'GOLDEN TOUCH', brief: 'Earn every gold medal.', goal: CHALLENGES.length, value: (s) => s.golds(), reward: scaleReward(1400), icon: 'gold' },
  // every cup on the shelf counts, so the target follows CUPS (four today)
  { id: 'cups-three', cat: 'MINI-GAMES', title: 'CUPBOARD FULL', brief: 'Clear every cup.', goal: CUPS.length, value: (s) => s.cupClears(), reward: scaleReward(2200), icon: 'cup' },
  { id: 'dead-centre', cat: 'MINI-GAMES', title: 'DEAD CENTRE', brief: 'Drop inside 1 m of the bullseye.', goal: 1, inverse: true, value: (s) => bestOf(s, 'splash-bullseye'), reward: scaleReward(900), icon: 'target' },
  { id: 'nailed-it', cat: 'MINI-GAMES', title: 'NAILED IT', brief: 'Drop inside 0.6 m of the bullseye.', goal: 0.6, inverse: true, value: (s) => bestOf(s, 'splash-bullseye'), reward: scaleReward(1800), icon: 'target' },

  /* -- the first flights -------------------------------------------------- */
  { id: 'first-launch', cat: 'FLIGHT', title: 'FIRST FLIGHT', brief: 'Take your first launch.', goal: 1, value: () => C().launches, reward: scaleReward(250), icon: 'run' },
  { id: 'ten-launches', cat: 'FLIGHT', title: 'WARMING UP', brief: 'Take ten launches.', goal: 10, value: () => C().launches, reward: scaleReward(400), icon: 'run' },
  { id: 'fifty-launches', cat: 'FLIGHT', title: 'REGULAR', brief: 'Take fifty launches.', goal: 50, value: () => C().launches, reward: scaleReward(800), icon: 'run' },
  { id: 'five-hundred', cat: 'FLIGHT', title: 'COMMUTER', brief: 'Take five hundred launches.', goal: 500, value: () => C().launches, reward: scaleReward(2600), icon: 'run' },
  { id: 'long-haul', cat: 'FLIGHT', title: 'LONG HAUL', brief: 'Fly 250 m in one launch.', goal: 250, value: () => C().best.dist, reward: scaleReward(700), icon: 'run' },
  { id: 'sky-high', cat: 'FLIGHT', title: 'SKY HIGH', brief: 'Reach 30 m in one launch.', goal: 30, value: () => C().best.height, reward: scaleReward(900), icon: 'bolt' },
  { id: 'breakneck', cat: 'FLIGHT', title: 'BREAKNECK', brief: 'Reach 30 m/s in one launch.', goal: 30, value: () => C().best.speed, reward: scaleReward(1000), icon: 'bolt' },
  { id: 'hang-six', cat: 'FLIGHT', title: 'HANG TIME', brief: 'Stay airborne for 6 s.', goal: 6, value: () => C().best.air, reward: scaleReward(750), icon: 'wave' },
  { id: 'spin-twenty', cat: 'FLIGHT', title: 'HUMAN BLENDER', brief: 'Turn 20 times in one flight.', goal: 20, value: () => C().best.spins, reward: scaleReward(900), icon: 'ring' },

  /* -- score and combo ---------------------------------------------------- */
  { id: 'ten-grand', cat: 'SCORE', title: 'TEN GRAND', brief: 'Score 10,000 in one launch.', goal: 10000, value: () => C().best.score, reward: scaleReward(500), icon: 'gold' },
  { id: 'six-figures-award', cat: 'SCORE', title: 'SIX FIGURES', brief: 'Score 100,000 in one launch.', goal: 100000, value: () => C().best.score, reward: scaleReward(1600), icon: 'gold' },
  { id: 'ouch-millionaire', cat: 'SCORE', title: 'OUCH MILLIONAIRE', brief: 'Score 1,000,000 in one launch.', goal: 1000000, value: () => C().best.score, reward: scaleReward(5000), icon: 'gold' },
  { id: 'combo-cooking', cat: 'SCORE', title: 'COMBO COOKING', brief: 'Hold a x5 combo.', goal: 5, value: () => C().best.combo, reward: scaleReward(400), icon: 'ring' },
  { id: 'combo-king', cat: 'SCORE', title: 'COMBO KING', brief: 'Hold a x10 combo.', goal: 10, value: () => C().best.combo, reward: scaleReward(950), icon: 'boom' },
  { id: 'medical-bill', cat: 'SCORE', title: 'MEDICAL BILL', brief: 'Break $100,000 in injuries.', goal: 100000, value: () => C().bill, reward: scaleReward(1200), icon: 'cash' },

  /* -- destruction -------------------------------------------------------- */
  { id: 'demo-crew', cat: 'CHAOS', title: 'DEMOLITION CREW', brief: 'Wreck 100 things in total.', goal: 100, value: () => C().wrecks, reward: scaleReward(400), icon: 'wreck' },
  { id: 'wrecking-ball', cat: 'CHAOS', title: 'WRECKING BALL', brief: 'Wreck 1,000 things in total.', goal: 1000, value: () => C().wrecks, reward: scaleReward(1300), icon: 'wreck' },
  { id: 'riot-run', cat: 'CHAOS', title: 'RIOT RUN', brief: 'Wreck 25 things in one launch.', goal: 25, value: () => C().best.wreck, reward: scaleReward(700), icon: 'wreck' },
  { id: 'chain-gang', cat: 'CHAOS', title: 'CHAIN GANG', brief: 'Change target 10 times in one launch.', goal: 10, value: () => C().best.chain, reward: scaleReward(1100), icon: 'chain' },
  { id: 'everything-at-once', cat: 'CHAOS', title: 'EVERYTHING AT ONCE', brief: 'Hit 5 kinds of thing in one launch.', goal: 5, value: () => C().best.mix, reward: scaleReward(1700), icon: 'bolt' },

  /* -- the crowd ---------------------------------------------------------- */
  { id: 'crowd-surfing', cat: 'CROWD', title: 'CROWD SURFING', brief: 'Knock over 10 bystanders.', goal: 10, value: () => C().npc, reward: scaleReward(450), icon: 'crowd' },
  { id: 'people-person', cat: 'CROWD', title: 'PEOPLE PERSON', brief: 'Knock over 100 bystanders.', goal: 100, value: () => C().npc, reward: scaleReward(1500), icon: 'crowd' },
  { id: 'skyfall', cat: 'CROWD', title: 'SKYFALL', brief: 'Bring the helicopter down once.', goal: 1, value: () => C().heli, reward: scaleReward(800), icon: 'heli' },
  { id: 'air-traffic', cat: 'CROWD', title: 'AIR TRAFFIC CONTROL', brief: 'Bring down 10 helicopters.', goal: 10, value: () => C().heli, reward: scaleReward(2600), icon: 'heli' },
  { id: 'collateral', cat: 'CROWD', title: 'COLLATERAL', brief: 'Take a bystander, then the helicopter.', goal: 1, value: () => C().skySeq, reward: scaleReward(3000), icon: 'heli' },
  { id: 'ad-blocker', cat: 'CROWD', title: 'AD BLOCKER', brief: 'Take down 25 billboards.', goal: 25, value: () => C().boards, reward: scaleReward(600), icon: 'board' },
  { id: 'traffic-jam', cat: 'CROWD', title: 'TRAFFIC JAM', brief: 'Hit 25 vehicles.', goal: 25, value: () => C().vehicles, reward: scaleReward(600), icon: 'bumper' },

  /* -- the park ----------------------------------------------------------- */
  { id: 'pool-hopper', cat: 'PARK', title: 'POOL HOPPER', brief: 'Enter 20 pools.', goal: 20, value: () => C().pools, reward: scaleReward(500), icon: 'splash' },
  { id: 'slide-rider', cat: 'PARK', title: 'SLIDE RIDER', brief: 'Ride 10 slides.', goal: 10, value: () => C().slides, reward: scaleReward(500), icon: 'splash' },
  { id: 'wind-rider', cat: 'PARK', title: 'WIND RIDER', brief: 'Get thrown by 15 air vents.', goal: 15, value: () => C().vents, reward: scaleReward(600), icon: 'wave' },
  { id: 'river-rat', cat: 'PARK', title: 'RIVER RAT', brief: 'Take 15 river rides.', goal: 15, value: () => C().rivers, reward: scaleReward(600), icon: 'splash' },
  { id: 'world-tour', cat: 'PARK', title: 'WORLD TOUR', brief: 'Launch from all three maps.', goal: 3, value: () => C().levelCount, reward: scaleReward(1000), icon: 'cup' },
];

/* ------------------------------------------------------------- the clock */

const pad2 = (n) => String(n).padStart(2, '0');

/** ISO week key, `2026-W49`: the week rolls over on Monday. */
export function weekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad2(week)}`;
}

export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

/** Midnight tonight, next Monday, and the first of next month. */
function endOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
}
function endOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay() || 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (8 - day));
}
function endOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 1);
}

/**
 * The three rotation slots. The pick for each one is fixed for a player's open
 * cups on that day/week/month and walks that pool, so nothing is random and
 * nothing repeats before the pool is walked.
 *
 * The store passes the cups the player has unlocked, so a new player's daily,
 * weekly and monthly picks are the three Street Mayhem games and every card is
 * playable. Without `unlockedCups` (pure calendar reads and tests) the whole
 * shelf is the pool, in its shipped order.
 */
export function rotationSlots(date = new Date(), { unlockedCups = null } = {}) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  const week = weekKey(date);
  const month = monthKey(date);
  const weekNum = Number(week.slice(-2)) + Number(week.slice(0, 4)) * 53;
  const monthNum = date.getFullYear() * 12 + date.getMonth();
  // The draw pool is the games in the cups this player has opened. The first
  // cup is always open, so the pool is never empty; a bad set falls back to the
  // shelf just as a broken save should never hide every pick.
  const open = unlockedCups ? new Set(unlockedCups) : null;
  const opened = open ? CHALLENGES.filter((c) => open.has(c.cup)) : CHALLENGES;
  const shelf = opened.length ? opened : CHALLENGES;
  // Walk the pool for each slot, and step past any game an earlier slot on
  // the same day already picked: the three cards can never name the same game.
  const used = new Set();
  const pick = (n) => {
    let idx = ((n % shelf.length) + shelf.length) % shelf.length;
    let guard = 0;
    while (used.has(shelf[idx].id) && guard < shelf.length) {
      idx = (idx + 1) % shelf.length;
      guard += 1;
    }
    used.add(shelf[idx].id);
    return shelf[idx];
  };
  return [
    {
      id: 'daily',
      label: 'DAILY PICK',
      short: 'DAY',
      bonus: FEATURED_BONUS,
      game: pick(day),
      claim: `challenge-featured:${dayStamp(date)}`,
      endsAt: endOfDay(date),
    },
    {
      id: 'weekly',
      label: 'WEEKLY PICK',
      short: 'WEEK',
      bonus: scaleReward(500),
      game: pick(weekNum * 4 + 1),
      claim: `challenge-weekly:${week}`,
      endsAt: endOfWeek(date),
    },
    {
      id: 'monthly',
      label: 'MONTHLY PICK',
      short: 'MONTH',
      bonus: scaleReward(1000),
      game: pick(monthNum * 5 + 2),
      claim: `challenge-monthly:${month}`,
      endsAt: endOfMonth(date),
    },
  ];
}

/* ------------------------------------------------------------- the save */

const isMap = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/**
 * The player's challenge record: the best value and the best medal per game,
 * and the cup sweeps already paid. `storage` and `wallet` are injectable so the
 * whole thing can be tested without a browser, and so a payout can be checked
 * without moving real money.
 */
export function createChallengeStore({ storage = null, wallet = gameWallet, now = () => new Date() } = {}) {
  const slot = createSaveSlot({ key: CHALLENGE_KEY, store: storage === null ? createKeyValueStore() : storage });
  let state = load();

  function load() {
    const raw = slot.read() || {};
    const stats = isMap(raw.stats);
    return {
      best: { ...isMap(raw.best) },
      medals: { ...isMap(raw.medals) },
      cups: { ...isMap(raw.cups) },
      missions: { ...isMap(raw.missions) },
      awards: { ...isMap(raw.awards) },
      stats: {
        runs: Number.isFinite(stats.runs) ? stats.runs : 0,
        bucks: Number.isFinite(stats.bucks) ? stats.bucks : 0,
      },
    };
  }

  function save() {
    return slot.write(state);
  }

  // Re-read before changing the record: a second open tab must not have its
  // medals, bests, missions or awards overwritten by a stale copy
  function refresh() {
    state = load();
  }

  function medal(id) {
    return state.medals[id] || null;
  }

  function best(id) {
    const v = state.best[id];
    return Number.isFinite(v) ? v : null;
  }

  function cupMedals(cupId) {
    return challengesInCup(cupId).reduce((n, c) => n + (medal(c.id) ? 1 : 0), 0);
  }

  function totalMedals() {
    return CHALLENGES.reduce((n, c) => n + (medal(c.id) ? 1 : 0), 0);
  }

  function golds() {
    return CHALLENGES.reduce((n, c) => n + (medal(c.id) === 'gold' ? 1 : 0), 0);
  }

  function cupCleared(cupId) {
    const list = challengesInCup(cupId);
    return list.length > 0 && list.every((c) => !!medal(c.id));
  }

  function cupClears() {
    return CUPS.filter((c) => cupCleared(c.id)).length;
  }

  function unlocked(cupId) {
    const cup = CUPS.find((c) => c.id === cupId);
    if (!cup) return false;
    return totalMedals() >= (cup.unlock || 0);
  }

  /** The cups this player has opened: every rotating pick is drawn from these. */
  function unlockedCupIds() {
    return CUPS.filter((c) => unlocked(c.id)).map((c) => c.id);
  }

  function missionState() {
    return MISSIONS.map((m) => ({ ...m, done: !!state.missions[m.id], at: state.missions[m.id] || null }));
  }

  /** Has this trophy's condition been met? Most are "reach the goal"; the
   *  precision ones are "get under it", so they say how they are read. */
  function awardMet(a, value) {
    if (a.inverse) return value > 0 && value <= a.goal;
    return value >= a.goal;
  }

  function awardProgress(a, value) {
    if (a.inverse) {
      if (!(value > 0)) return 0;
      return Math.max(0, Math.min(1, (a.goal * 4 - value) / (a.goal * 3)));
    }
    return Math.max(0, Math.min(1, value / a.goal));
  }

  function awardState(api) {
    return ACHIEVEMENTS.map((a) => {
      const value = Math.max(0, a.value(api));
      // an award the record already satisfies reads as earned, even before the
      // wallet has settled it (the player earned it either way)
      return {
        ...a,
        value,
        met: awardMet(a, value),
        done: !!state.awards[a.id] || awardMet(a, value),
        awarded: !!state.awards[a.id],
        at: state.awards[a.id] || null,
        progress: awardProgress(a, value),
      };
    });
  }

  /** Pay once, and keep a running total of what the mode has handed out.
   *  Returns null when the payout could not be recorded (so nothing is marked
   *  done and the next pass can try again); a claim the wallet already holds
   *  comes back as a duplicate with amount 0, which still counts as done. */
  function pay(claim, amount, label, tier, kind = tier) {
    if (!wallet || !wallet.grant) return { tier, kind, amount: 0, label, recordOnly: true };
    const res = wallet.grant(claim, amount, { label, kind: 'challenge' });
    if (!res) return null;
    if (!(res.paid > 0)) {
      return res.duplicate ? { tier, kind, amount: 0, label, duplicate: true } : null;
    }
    state.stats.bucks += res.paid;
    return { tier, kind, amount: res.paid, label };
  }

  function runMissions(def, value) {
    const out = [];
    for (const m of missionsForGame(def.id)) {
      if (state.missions[m.id]) continue;
      if (!missionDone(m, value)) continue;
      const paid = pay(`challenge-mission:${m.id}`, m.reward, m.title, 'mission');
      if (!paid) continue;
      state.missions[m.id] = dayStamp();
      if (paid.amount > 0) out.push({ kind: 'mission', title: m.title, amount: paid.amount });
    }
    return out;
  }

  function runRotations(def, date, earned) {
    const out = [];
    // a rotation bonus is for finishing the game, not for showing up at it
    if (!earned) return out;
    for (const slot of rotationSlots(date, { unlockedCups: unlockedCupIds() })) {
      if (slot.game.id !== def.id) continue;
      // a pick inside a cup that is still locked cannot be played or paid
      if (!unlocked(def.cup)) continue;
      const paid = pay(slot.claim, slot.bonus, `${slot.label} · ${def.name}`, slot.id);
      if (paid && paid.amount > 0) out.push({ kind: 'rotation', title: slot.label, amount: paid.amount });
    }
    return out;
  }

  function runAwards(api) {
    const out = [];
    for (const a of ACHIEVEMENTS) {
      if (state.awards[a.id]) continue;
      if (!awardMet(a, Math.max(0, a.value(api)))) continue;
      const paid = pay(`challenge-award:${a.id}`, a.reward, a.title, 'award');
      if (!paid) continue;
      state.awards[a.id] = dayStamp();
      if (paid.amount > 0) out.push({ kind: 'award', title: a.title, amount: paid.amount });
    }
    return out;
  }

  /**
   * Record one finished run and pay whatever it earned: the medal ladder, any
   * special missions it completed, a rotation bonus if it was today's/this
   * week's/this month's pick, and any achievement the record now satisfies.
   * Every payout is a claim id, so nothing can ever pay twice.
   */
  function run(def, value, { date = now() } = {}) {
    if (!def) return { medal: null, rewards: [], unlocks: [], best: null };
    refresh();
    state.stats.runs += 1;

    const previous = medal(def.id);
    const earned = medalFor(def, value);
    const improved = medalRank(earned) > medalRank(previous);
    if (improved) state.medals[def.id] = earned;

    const bestPrevious = best(def.id);
    const bestNow = bestValue(def, bestPrevious, value);
    const bestImproved = bestNow !== bestPrevious && Number.isFinite(value);
    if (bestImproved) state.best[def.id] = bestNow;
    const cleared = cupCleared(def.cup);
    save();

    const rewards = [];
    const rank = Math.max(medalRank(previous), medalRank(earned));
    for (const m of MEDALS) {
      if (rank < MEDAL_RANK[m.id]) continue;
      const paid = pay(`challenge:${def.id}:${m.id}`, m.amount, `${def.name} · ${m.label}`, m.id, 'medal');
      if (paid && paid.amount > 0) rewards.push(paid);
    }

    if (cleared && !state.cups[def.cup]) {
      const paid = pay(`challenge-cup:${def.cup}`, CUP_BONUS, `${def.cupName} cleared`, 'cup');
      if (paid) {
        state.cups[def.cup] = true;
        save();
        if (paid.amount > 0) rewards.push(paid);
      }
    }

    const unlocks = [...runMissions(def, value), ...runRotations(def, date, earned)];
    save();
    unlocks.push(...runAwards(api));
    save();

    return {
      medal: earned,
      previous,
      improved,
      best: bestNow,
      bestPrevious,
      bestImproved,
      rewards,
      unlocks,
      cupCleared: cleared,
    };
  }

  /**
   * A returning player may already satisfy trophies from an older save, so the
   * record is settled once on load. The claim ledger makes this safe to repeat.
   */
  function catchUp() {
    if (!wallet || !wallet.grant) return;
    const view = { totalMedals, golds, cupClears, best, stats: () => ({ ...state.stats }) };
    if (runAwards(view).length) save();
  }

  catchUp();

  const api = {
    medal,
    best,
    cupMedals,
    totalMedals,
    golds,
    cupCleared,
    cupClears,
    unlocked,
    missionState,
    awardState: () => awardState(api),
    rotations: (date = now()) => rotationSlots(date, { unlockedCups: unlockedCupIds() }),
    stats: () => ({ ...state.stats }),
    /** Settle any trophy the record now satisfies. Returns only what paid. */
    settleAwards: () => {
      refresh();
      const out = runAwards(api);
      if (out.length) save();
      return out;
    },
    run,
    state: () => {
      refresh();
      return {
        best: { ...state.best },
        medals: { ...state.medals },
        cups: { ...state.cups },
        missions: { ...state.missions },
        awards: { ...state.awards },
        stats: { ...state.stats },
      };
    },
  };

  return api;
}

/* ------------------------------------------------------------- the props */

/**
 * The things a challenge puts in the world. Each entry is a complete description
 * of a prop: where it stands, what shape it is and how it should feel to hit.
 * The level builders make the bodies from these, so the same layout works on
 * either level and in a headless test.
 */

const pinRow = (at, layout = {}) => {
  const out = [];
  // a bowling triangle pointing downrange (+x), one row of 1, 2, 3 and 4 across.
  // A carnival lane can ask for funfair-sized pins: a bigger body and a bigger
  // collider together, so they read from the sling and still fall the same way.
  const s = layout.pinScale || 1;
  let n = 0;
  for (let row = 0; row < 4; row += 1) {
    for (let k = 0; k <= row; k += 1) {
      out.push({
        id: `bowlpin-${n}`,
        tag: 'pin',
        name: 'PIN',
        type: 'pin',
        shape: 'box',
        half: { x: 0.28 * s, y: 0.87 * s, z: 0.28 * s },
        pos: { x: at.x + row * 1.05 * s, y: 0.87 * s, z: at.z + (k - row / 2) * 1.15 * s },
        // light enough that a body rolling through the rack clears it like a
        // bowling ball instead of stopping dead against a row of boulders
        density: 0.35,
        friction: 0.22,
        restitution: 0.3,
        color: 0xf7f3ea,
      });
      n += 1;
    }
  }
  return out;
};

// Eight panels staggered down the street, four each side of the lane. They are
// clear of the kerbs, the bollards and the plaza, so a throw either finds them
// or misses them: nothing else gets in the way.
const STREET_BOARDS = [
  [20, -2.4], [25, -2.4], [30, -2.4], [35, -2.4],
  [22.5, 2.4], [27.5, 2.4], [32.5, 2.4], [37.5, 2.4],
];

/**
 * A target panel: a board on a post with a foot plate, so it stands on its own
 * and still goes over when a body hits it. The body origin is at the middle of
 * the post; the panel is the piece that reads as the target.
 */
const boardPanel = (i, x, z, ground = 0) => ({
  id: `target-${i}`,
  tag: 'target',
  name: 'TARGET',
  type: 'target',
  shape: 'box',
  // thin down the lane (x) and wide across it (z), so the face looks at the sling.
  // The board hangs low (0.12 m off the ground) and is light on its feet, so even
  // a body sliding along the road hits it and brings it down.
  half: { x: 0.1, y: 0.72, z: 0.62 },
  pos: { x, y: ground + 0.7, z },
  density: 10,
  friction: 0.32,
  restitution: 0.15,
  color: 0x2ec5c0,
  accent: 0xffd75e,
  extras: [
    { half: { x: 0.07, y: 0.62, z: 0.07 }, offset: { x: 0.12, y: 0, z: 0 }, density: 16 },
    { half: { x: 0.24, y: 0.05, z: 0.58 }, offset: { x: 0, y: -0.64, z: 0 }, density: 14 },
  ],
  parts: {
    panel: { offset: { x: 0, y: 0.14, z: 0 }, half: { x: 0.1, y: 0.72, z: 0.62 } },
    post: { offset: { x: 0.12, y: 0, z: 0 }, half: { x: 0.07, y: 0.62, z: 0.07 } },
    foot: { offset: { x: 0, y: -0.64, z: 0 }, half: { x: 0.24, y: 0.05, z: 0.58 } },
  },
});

const streetsBoards = () => STREET_BOARDS.map(([x, z], i) => boardPanel(i, x, z));

const barrels = (at) => {
  // one in the middle, so a body straight down the lane always starts the chain
  const out = [{
    id: 'frenzy-barrel-core',
    tag: 'barrel',
    name: 'EXPLOSIVE BARREL',
    type: 'barrel',
    shape: 'cylinder',
    half: { x: 0.36, y: 0.55, z: 0.36 },
    radius: 0.36,
    halfHeight: 0.55,
    pos: { x: at.x, y: 0.56, z: at.z },
    density: 30,
    friction: 0.65,
    restitution: 0.12,
    color: 0xff7a18,
    explosive: true,
    boomKind: 'barrel',
  }];
  const n = 10;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    out.push({
      id: `frenzy-barrel-${i}`,
      tag: 'barrel',
      name: 'EXPLOSIVE BARREL',
      type: 'barrel',
      shape: 'cylinder',
      half: { x: 0.36, y: 0.55, z: 0.36 },
      radius: 0.36,
      halfHeight: 0.55,
      pos: { x: at.x + Math.cos(a) * 4.6, y: 0.56, z: at.z + Math.sin(a) * 4.6 },
      density: 30,
      friction: 0.65,
      restitution: 0.12,
      color: 0xe8573f,
      explosive: true,
      boomKind: 'barrel',
    });
  }
  return out;
};

const bumpers = (at) => {
  const spots = [[-4, -3.2], [0, -4.2], [4, -3.2], [-4, 3.2], [0, 4.2], [4, 3.2]];
  return spots.map(([dx, dz], i) => ({
    id: `bumper-${i}`,
    tag: 'bumper',
    name: 'BUMPER',
    type: 'bumper',
    shape: 'cylinder',
    fixed: true,
    half: { x: 0.62, y: 1.15, z: 0.62 },
    radius: 0.62,
    halfHeight: 1.15,
    pos: { x: at.x + dx, y: 1.15, z: at.z + dz },
    density: 40,
    friction: 0.4,
    restitution: 0.92,
    color: 0xffd75e,
    accent: 0xe8573f,
  }));
};

const PARK_BOARDS = [[14.2, -9], [14.2, -5.4], [14.2, -1.8], [14.2, 1.8], [14.2, 5.4], [14.2, 9]];
const parkBoards = () => PARK_BOARDS.map(([x, z], i) => boardPanel(i, x, z, 0));

/* TARGET HUNT: the easy panels stand in the open, two hide behind the street
   furniture and two hang high enough to need a real arc. The colours are the
   language: teal is a target, purple is hidden, gold is a bonus. */
const HUNT_SPOTS = [
  [18, -3.4, 'plain', 0],
  [23, 3.4, 'plain', 0],
  [29, -3.4, 'plain', 0],
  [35, 3.4, 'plain', 0],
  [13.5, 5.6, 'hidden', 0],
  [40, -5.8, 'hidden', 0],
  [26.5, 0.4, 'bonus', 0],
  [37.0, -1.8, 'bonus', 0],
];

const huntTargets = () => HUNT_SPOTS.map(([x, z, kind, ground], i) => {
  const panel = boardPanel(i, x, z, ground);
  return {
    ...panel,
    id: `hunt-${i}`,
    target: kind,
    color: kind === 'hidden' ? 0x8b5cf6 : kind === 'bonus' ? 0xffb02e : 0x2ec5c0,
    accent: kind === 'hidden' ? 0xc4b5fd : 0xffd75e,
  };
});

const LAYOUTS = {
  pins: pinRow,
  boards: streetsBoards,
  barrels,
  bumpers,
  hunt: huntTargets,
  'park-boards': parkBoards,
  ring: () => [],
};

/** The props for a challenge, in world coordinates. */
export function arenaSpecs(def) {
  if (!def || !def.layout) return [];
  const make = LAYOUTS[def.layout.type];
  return make ? make(def.layout.at || { x: 0, z: 0 }, def.layout) : [];
}

/**
 * The non-solid parts of an arena: the rings a body flies through, the buoys it
 * has to touch, the landing pad. They are positions and radii, checked once a
 * frame, so flying through a ring costs nothing in physics.
 */
export function markerSpecs(def) {
  return (def && def.markers) || [];
}

/** The bonus zone of a pinball table, if it has one. */
export function zoneSpec(def) {
  return (def && def.zone) || null;
}

/** The target ring, if this challenge has one. */
export function ringSpec(def) {
  if (!def || !def.layout || def.layout.type !== 'ring') return null;
  return {
    x: def.layout.at.x,
    z: def.layout.at.z,
    radius: def.layout.radius || 2.2,
    surface: def.layout.surface ?? -0.1,
  };
}

/**
 * Has this prop been knocked out of its place? Pins tip, panels fall, barrels
 * are gone. A small displacement is a wobble, not a hit, so the thresholds are
 * deliberately generous.
 */
export function knockedOut(prop) {
  if (!prop || !prop.body) return false;
  if (prop.challenge && prop.challenge.tag === 'barrel') {
    // a barrel counts when it goes off, not when it is merely nudged
    return prop.armed === false || prop.destroyed === true;
  }
  // a target panel is a light board on a narrow foot: a body that shoves it off
  // its mark has hit it, even if it did not tip all the way over
  if (prop.challenge && prop.challenge.tag === 'target') {
    const r = prop.body.rotation();
    const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
    const t = prop.body.translation();
    const home = prop.home && prop.home.pos ? prop.home.pos : null;
    const moved = home ? Math.hypot(t.x - home.x, t.z - home.z) : 0;
    const dropped = home ? t.y < home.y - 0.3 : false;
    return upY < 0.8 || moved > 0.22 || dropped;
  }
  const t = prop.body.translation();
  const r = prop.body.rotation();
  // the local up axis, rotated: 1 is upright, 0 is lying flat
  const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
  const home = prop.home && prop.home.pos ? prop.home.pos : null;
  const moved = home ? Math.hypot(t.x - home.x, t.z - home.z) : 0;
  const dropped = home ? t.y < home.y - 0.35 : false;
  return upY < 0.55 || moved > 0.85 || dropped;
}

/** Tell a player what a target is, in the HUD and on the results card. */
export function tagLabel(tag) {
  return {
    pin: 'PINS',
    target: 'TARGETS',
    barrel: 'BARRELS',
    bumper: 'BUMPS',
  }[tag] || 'HITS';
}

/** How many of the spawned props are out. */
export function countKnocked(props) {
  let n = 0;
  for (const p of props) if (knockedOut(p)) n += 1;
  return n;
}
