// Daily challenges and legendary challenges, one set per level.
//
// Two systems, one store:
//   * three daily challenges rotate at local midnight, selected deterministically
//     from that level's pool so everyone gets the same set for a given day, and
//     every day holds one easy, one medium and one hard challenge;
//   * permanent legendary challenges that never reset: twenty for the street,
//     fifteen for the water park.
//
// Both are passive: they read the same end-of-launch summary the results screen
// uses, plus a handful of gameplay events (billboards, helicopter, bystanders,
// riders, flume rides, air lifts) that happen mid-run. A challenge is a
// definition with a metric, a goal and a mode (sum for totals, max for personal
// bests).
//
// The street keeps the original list and the original save layout, so a player
// who has been collecting since before level two keeps every completion. The
// park's progress lives beside it, in its own slice of the same record, and pays
// with its own claim ids: a challenge on one map never advances or pays for
// something done on the other.
//
// Completed challenges pay Ouch Bucks. The payout happens here, at the moment a
// challenge completes, through the wallet's claim ledger: every completion
// carries a claim id, so a repeated event, a clock change or a reload can never
// pay the same thing twice.

import { DAILY_BONUS, DAILY_REWARDS, bucks, specialReward } from './economy.js';
import { wallet as gameWallet } from './wallet.js';
import { createSaveSlot } from './save.js';
import { createKeyValueStore } from './platform.js';

const KEY = 'ouch.missions.v1';
const DAILY_COUNT = 3;
const DAILY_TIERS = ['easy', 'medium', 'hard'];

/** The level the store reads when no level is named. The street is the default,
 *  because that is where every existing save was made. */
export const DEFAULT_LEVEL = 'downtown';

/** The levels that have challenges, and the name the menus show for each. */
export const LEVEL_NAMES = {
  downtown: 'URBAN JUNGLE',
  waterpark: 'SPLASH WORLD',
      themepark: 'OUCH PARK',
};

const fmt = (n) => Math.round(Number.isFinite(n) ? n : 0).toLocaleString('en-US');
const mult = (v) => {
  const n = Math.round((Number.isFinite(v) ? v : 1) * 10) / 10;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};

/** One value, written the way its challenge reads it. */
function unit(metric, value) {
  switch (metric) {
    case 'distance': return `${fmt(value)} m`;
    case 'height': return `${fmt(value)} m`;
    case 'topSpeed': return `${mult(value)} m/s`;
    case 'airTime': return `${mult(value)} s`;
    case 'spins': return `${mult(value)} turns`;
    case 'power': return `${fmt(value)}%`;
    case 'bill': return `$${fmt(value)}`;
    case 'bestCombo': return `x${mult(value)}`;
    default: return fmt(value);
  }
}

/** The four permanent-challenge tiers, easiest first. */
export const DIFFICULTY = {
  common: { label: 'DIFFICULT', rank: 1 },
  rare: { label: 'VERY HARD', rank: 2 },
  epic: { label: 'EXTREME', rank: 3 },
  legendary: { label: 'LEGENDARY', rank: 4 },
};

/** The three daily tiers. */
export const DAILY_DIFFICULTY = {
  easy: { label: 'EASY', rank: 1 },
  medium: { label: 'MEDIUM', rank: 2 },
  hard: { label: 'HARD', rank: 3 },
};

/* ------------------------------------------------------------ the street */

const CITY_SPECIAL_DEFS = [
  { id: 'first-blood', name: 'FIRST BLOOD', text: 'Break your first prop.', metric: 'destroyed', mode: 'sum', goal: 1, difficulty: 'common' },
  { id: 'street-sweeper', name: 'STREET SWEEPER', text: 'Break {goal} props.', metric: 'destroyed', mode: 'sum', goal: 100, difficulty: 'common' },
  { id: 'demolition-day', name: 'DEMOLITION DAY', text: 'Break {goal} props.', metric: 'destroyed', mode: 'sum', goal: 500, difficulty: 'rare' },
  { id: 'wrecking-crew', name: 'WRECKING CREW', text: 'Break {goal} props.', metric: 'destroyed', mode: 'sum', goal: 2000, difficulty: 'epic' },
  // 85 m: the measured ceiling for a full-power launch is about 88-95 m, so the
  // old 100 m could never be reached.
  { id: 'long-shot', name: 'LONG SHOT', text: 'Fly {goal} in a single launch.', metric: 'distance', mode: 'max', goal: 85, difficulty: 'common' },
  { id: 'frequent-flyer', name: 'FREQUENT FLYER', text: 'Cover {goal} in total.', metric: 'distance', mode: 'sum', goal: 1000, difficulty: 'common' },
  { id: 'sky-miles', name: 'SKY MILES', text: 'Cover {goal} in total.', metric: 'distance', mode: 'sum', goal: 10000, difficulty: 'rare' },
  { id: 'combo-starter', name: 'COMBO STARTER', text: 'Reach {goal} combo.', metric: 'bestCombo', mode: 'max', goal: 2.5, difficulty: 'common' },
  { id: 'combo-master', name: 'COMBO MASTER', text: 'Reach {goal} combo.', metric: 'bestCombo', mode: 'max', goal: 5, difficulty: 'rare' },
  { id: 'combo-legend', name: 'COMBO LEGEND', text: 'Reach {goal} combo.', metric: 'bestCombo', mode: 'max', goal: 8, difficulty: 'epic' },
  { id: 'heavy-hitter', name: 'HEAVY HITTER', text: 'Land a single hit worth {goal}.', metric: 'bestImpact', mode: 'max', goal: 5000, difficulty: 'common' },
  { id: 'meteor', name: 'METEOR', text: 'Land a single hit worth {goal}.', metric: 'bestImpact', mode: 'max', goal: 50000, difficulty: 'legendary' },
  { id: 'parking-problem', name: 'PARKING PROBLEM', text: 'Hit {goal} vehicles.', metric: 'vehicles', mode: 'sum', goal: 50, difficulty: 'rare' },
  { id: 'vehicle-graveyard', name: 'VEHICLE GRAVEYARD', text: 'Hit {goal} vehicles.', metric: 'vehicles', mode: 'sum', goal: 250, difficulty: 'legendary' },
  { id: 'ad-blocked', name: 'AD BLOCKED', text: 'Destroy {goal} billboards.', metric: 'billboard', mode: 'sum', goal: 10, difficulty: 'rare' },
  { id: 'billboard-baron', name: 'BILLBOARD BARON', text: 'Destroy {goal} billboards.', metric: 'billboard', mode: 'sum', goal: 50, difficulty: 'legendary' },
  { id: 'chopper-stopper', name: 'CHOPPER STOPPER', text: 'Bring down the helicopter.', metric: 'helicopter', mode: 'sum', goal: 1, difficulty: 'rare' },
  { id: 'air-superiority', name: 'AIR SUPERIORITY', text: 'Bring down {goal} helicopters.', metric: 'helicopter', mode: 'sum', goal: 10, difficulty: 'legendary' },
  { id: 'crowd-surfer', name: 'CROWD SURFER', text: 'Knock over {goal} bystanders.', metric: 'npc', mode: 'sum', goal: 50, difficulty: 'epic' },
  { id: 'ouch-millionaire', name: 'OUCH MILLIONAIRE', text: 'Score {goal} in a single launch.', metric: 'score', mode: 'max', goal: 1000000, difficulty: 'legendary' },

  // ---- the second shelf: one launch, measured on its own terms ------------
  // These are not bigger versions of the counting challenges above. Each one
  // asks for a single launch that did something specific and hard: a speed, a
  // height, a tumble, a chain of different things, a sequence, or a whole
  // street wrecked before the body stops.
  { id: 'speed-demon', name: 'SPEED DEMON', text: 'Reach {goal} in one launch.', metric: 'topSpeed', mode: 'max', goal: 26, difficulty: 'rare' },
  { id: 'terminal-velocity', name: 'TERMINAL VELOCITY', text: 'Reach {goal} in one launch.', metric: 'topSpeed', mode: 'max', goal: 32, difficulty: 'epic' },
  { id: 'high-rise', name: 'HIGH RISE', text: 'Get the body {goal} off the ground.', metric: 'height', mode: 'max', goal: 24, difficulty: 'rare' },
  { id: 'stratosphere', name: 'STRATOSPHERE', text: 'Get the body {goal} off the ground.', metric: 'height', mode: 'max', goal: 30, difficulty: 'legendary' },
  { id: 'hang-time', name: 'HANG TIME', text: 'Stay airborne for {goal} in one launch.', metric: 'airTime', mode: 'max', goal: 5, difficulty: 'rare' },
  { id: 'tumble-dryer', name: 'TUMBLE DRYER', text: 'Turn the ragdoll {goal} in one flight.', metric: 'spins', mode: 'max', goal: 10, difficulty: 'common' },
  { id: 'human-blender', name: 'HUMAN BLENDER', text: 'Turn the ragdoll {goal} in one flight.', metric: 'spins', mode: 'max', goal: 22, difficulty: 'epic' },
  { id: 'one-man-riot', name: 'ONE MAN RIOT', text: 'Wreck {goal} things in a single launch.', metric: 'wreckRun', mode: 'max', goal: 35, difficulty: 'epic' },
  { id: 'combo-titan', name: 'COMBO TITAN', text: 'Hold a {goal} combo in one launch.', metric: 'bestCombo', mode: 'max', goal: 12, difficulty: 'legendary' },
  { id: 'mix-master', name: 'MIX MASTER', text: 'Hit {goal} different kinds of thing in one launch.', metric: 'mix', mode: 'max', goal: 4, difficulty: 'rare' },
  { id: 'full-spectrum', name: 'FULL SPECTRUM', text: 'Hit {goal} different kinds of thing in one launch.', metric: 'mix', mode: 'max', goal: 5, difficulty: 'legendary' },
  { id: 'switchback', name: 'SWITCHBACK', text: 'Change what you are hitting {goal} times in one launch.', metric: 'chainKinds', mode: 'max', goal: 8, difficulty: 'epic' },
  { id: 'sky-priority', name: 'SKY PRIORITY', text: 'Take a bystander down, then the helicopter, in one launch.', metric: 'seqSky', mode: 'max', goal: 1, difficulty: 'legendary' },
  { id: 'convoy', name: 'CONVOY', text: 'Hit {goal} vehicles in a single launch.', metric: 'vehRun', mode: 'max', goal: 4, difficulty: 'rare' },
  { id: 'sign-language', name: 'SIGN LANGUAGE', text: 'Take down {goal} billboards in a single launch.', metric: 'boardRun', mode: 'max', goal: 5, difficulty: 'epic' },
  { id: 'grit', name: 'GRIT', text: 'Touch {goal} different props in a single launch.', metric: 'uniqueProps', mode: 'max', goal: 18, difficulty: 'rare' },
];

/** The street's daily pool. Every entry has its own metric, so a day never asks
 *  the same thing twice. Goals are [easy, medium, hard] and the day seed picks
 *  the tier. */
export const DAILY_POOL = [
  { id: 'daily-distance', name: 'LONG SHOT', metric: 'distance', mode: 'max', goals: [35, 55, 75], text: 'Fly {goal} in a single launch.' },
  { id: 'daily-score', name: 'BIG SCORE', metric: 'score', mode: 'max', goals: [45000, 90000, 150000], text: 'Score {goal} in a single launch.' },
  { id: 'daily-destroy', name: 'DEMOLITION', metric: 'destroyed', mode: 'sum', goals: [8, 14, 22], text: 'Break {goal} props today.' },
  { id: 'daily-vehicles', name: 'TRAFFIC TROUBLE', metric: 'vehicles', mode: 'sum', goals: [2, 4, 6], text: 'Hit {goal} vehicles today.' },
  { id: 'daily-combo', name: 'CHAIN REACTION', metric: 'bestCombo', mode: 'max', goals: [4, 6, 8], text: 'Reach {goal} combo in a launch.' },
  { id: 'daily-impact', name: 'HEAVY HANDS', metric: 'bestImpact', mode: 'max', goals: [3000, 6000, 10000], text: 'Land a hit worth {goal}.' },
  { id: 'daily-billboard', name: 'AD BREAK', metric: 'billboard', mode: 'sum', goals: [1, 2, 3], text: 'Wreck {goal} billboards today.' },
  { id: 'daily-nearmiss', name: 'CLOSE CALL', metric: 'nearMisses', mode: 'sum', goals: [3, 6, 10], text: 'Land {goal} near misses today.' },
  { id: 'daily-bill', name: 'HOSPITAL VISIT', metric: 'bill', mode: 'max', goals: [15000, 30000, 60000], text: 'Run up a {goal} hospital bill in one launch.' },
  { id: 'daily-heli', name: 'CHOPPER', metric: 'helicopter', mode: 'sum', goals: [1, 2, 3], text: 'Bring down {goal} helicopters today.' },
  { id: 'daily-npc', name: 'PEDESTRIAN PROBLEM', metric: 'npc', mode: 'sum', goals: [2, 4, 6], text: 'Knock over {goal} bystanders today.' },
  { id: 'daily-rider', name: 'OFF THE BIKE', metric: 'rider', mode: 'sum', goals: [1, 2, 3], text: 'Unseat {goal} riders today.' },
  { id: 'daily-impacts', name: 'HITMAN', metric: 'impacts', mode: 'sum', goals: [20, 40, 70], text: 'Land {goal} impacts today.' },
];

/* --------------------------------------------------------- the water park */

const PARK_SPECIAL_DEFS = [
  { id: 'first-dunk', name: 'FIRST DUNK', text: 'Get wet for the first time.', metric: 'pool', mode: 'sum', goal: 1, difficulty: 'common' },
  { id: 'park-flume', name: 'FLUME RUNNER', text: 'Ride {goal} slides.', metric: 'slide', mode: 'sum', goal: 25, difficulty: 'common' },
  { id: 'park-river-rat', name: 'RIVER RAT', text: 'Take {goal} rides on the lazy river.', metric: 'river', mode: 'sum', goal: 20, difficulty: 'common' },
  { id: 'park-pad', name: 'GEYSER JUMPER', text: 'Get blasted on the splash pad {goal} times.', metric: 'pad', mode: 'sum', goal: 15, difficulty: 'common' },
  { id: 'park-distance', name: 'ACROSS THE PARK', text: 'Fly {goal} in a single launch.', metric: 'distance', mode: 'max', goal: 85, difficulty: 'common' },
  { id: 'park-bucket', name: 'BUCKET LIST', text: 'Get caught under the tipping bucket {goal} times.', metric: 'bucket', mode: 'sum', goal: 10, difficulty: 'rare' },
  { id: 'park-bowl', name: 'DOWN THE DRAIN', text: 'Get flushed out of the bowl {goal} times.', metric: 'bowl', mode: 'sum', goal: 10, difficulty: 'rare' },
  { id: 'park-flume-run', name: 'SLIDE ADDICT', text: 'Ride {goal} slides.', metric: 'slide', mode: 'sum', goal: 100, difficulty: 'rare' },
  { id: 'park-river-guide', name: 'RIVER GUIDE', text: 'Take {goal} rides on the lazy river.', metric: 'river', mode: 'sum', goal: 100, difficulty: 'rare' },
  { id: 'park-combo', name: 'SPLASH COMBO', text: 'Reach {goal} combo in a launch.', metric: 'bestCombo', mode: 'max', goal: 8, difficulty: 'rare' },
  { id: 'park-airmail', name: 'AIR MAIL', text: 'Launch out of the air vents {goal} times.', metric: 'vent', mode: 'sum', goal: 50, difficulty: 'epic' },
  { id: 'park-poolshark', name: 'POOL SHARK', text: 'Get into {goal} pools.', metric: 'pool', mode: 'sum', goal: 100, difficulty: 'epic' },
  { id: 'park-wreck', name: 'PARK TRASHER', text: 'Smash {goal} things.', metric: 'destroyed', mode: 'sum', goal: 500, difficulty: 'epic' },
  { id: 'park-impact', name: 'BELLY FLOP KING', text: 'Land a single hit worth {goal}.', metric: 'bestImpact', mode: 'max', goal: 50000, difficulty: 'legendary' },
  { id: 'park-millionaire', name: 'SPLASH MILLIONAIRE', text: 'Score {goal} in a single launch.', metric: 'score', mode: 'max', goal: 1000000, difficulty: 'legendary' },

  // ---- the second shelf: the park's own stunts, all inside one launch ------ 
  { id: 'park-poolcrawl', name: 'POOL CRAWL', text: 'Get into {goal} pools in a single launch.', metric: 'poolRun', mode: 'max', goal: 4, difficulty: 'common' },
  { id: 'park-soaked', name: 'SOAKED', text: 'Get caught under the bucket {goal} times in one launch.', metric: 'bucketRun', mode: 'max', goal: 2, difficulty: 'rare' },
  { id: 'park-slide-chain', name: 'SLIDE CHAIN', text: 'Ride {goal} slides in a single launch.', metric: 'slideRun', mode: 'max', goal: 2, difficulty: 'rare' },
  { id: 'park-rapids', name: 'RAPIDS', text: 'Take {goal} river rides in one launch.', metric: 'riverRun', mode: 'max', goal: 3, difficulty: 'rare' },
  { id: 'park-double-flush', name: 'DOUBLE FLUSH', text: 'Get flushed out of the bowl {goal} times in one launch.', metric: 'bowlRun', mode: 'max', goal: 2, difficulty: 'epic' },
  { id: 'park-updraft', name: 'UPDRAFT', text: 'Get launched by {goal} air vents in one launch.', metric: 'ventRun', mode: 'max', goal: 3, difficulty: 'epic' },
  { id: 'park-plunge', name: 'PLUNGE', text: 'Reach {goal} in one launch.', metric: 'topSpeed', mode: 'max', goal: 34, difficulty: 'epic' },
  { id: 'park-high-diver', name: 'HIGH DIVER', text: 'Get the body {goal} off the ground.', metric: 'height', mode: 'max', goal: 24, difficulty: 'epic' },
  { id: 'park-feather', name: 'FEATHER FALL', text: 'Stay airborne for {goal} in one launch.', metric: 'airTime', mode: 'max', goal: 4, difficulty: 'epic' },
  { id: 'park-flip', name: 'FLIP DIVER', text: 'Turn the ragdoll {goal} in one flight.', metric: 'spins', mode: 'max', goal: 12, difficulty: 'rare' },
  { id: 'park-tour', name: 'GRAND TOUR', text: 'Use {goal} different parts of the park in one launch.', metric: 'mix', mode: 'max', goal: 5, difficulty: 'legendary' },
  { id: 'park-demolition', name: 'PARK DEMOLITION', text: 'Wreck {goal} things in a single launch.', metric: 'wreckRun', mode: 'max', goal: 45, difficulty: 'legendary' },
];

/** The park's daily pool, keyed to the things you can only do in the park: the
 *  flumes, the river, the air lifts, the tipping bucket, the bowl and the pad. */
export const PARK_DAILY_POOL = [
  { id: 'daily-park-slide', name: 'FLUME RIDER', metric: 'slide', mode: 'sum', goals: [1, 2, 3], text: 'Ride {goal} slides today.' },
  { id: 'daily-park-vent', name: 'AIR MAIL', metric: 'vent', mode: 'sum', goals: [1, 2, 3], text: 'Launch out of {goal} air vents today.' },
  { id: 'daily-park-river', name: 'TUBE TIME', metric: 'river', mode: 'sum', goals: [1, 2, 3], text: 'Take {goal} rides on the lazy river today.' },
  { id: 'daily-park-pool', name: 'CANNONBALL', metric: 'pool', mode: 'sum', goals: [3, 6, 10], text: 'Get into {goal} pools today.' },
  { id: 'daily-park-bucket', name: 'DUMPED', metric: 'bucket', mode: 'sum', goals: [1, 2, 3], text: 'Get caught under the tipping bucket {goal} times today.' },
  { id: 'daily-park-bowl', name: 'DOWN THE DRAIN', metric: 'bowl', mode: 'sum', goals: [1, 2, 3], text: 'Get flushed out of the bowl {goal} times today.' },
  { id: 'daily-park-pad', name: 'GEYSER HOPPER', metric: 'pad', mode: 'sum', goals: [3, 6, 10], text: 'Get blasted on the splash pad {goal} times today.' },
  { id: 'daily-park-destroy', name: 'PARK TRASHER', metric: 'destroyed', mode: 'sum', goals: [10, 18, 28], text: 'Smash {goal} things today.' },
  { id: 'daily-park-score', name: 'SPLASHDOWN', metric: 'score', mode: 'max', goals: [35000, 70000, 120000], text: 'Score {goal} in a single launch.' },
  { id: 'daily-park-distance', name: 'HORIZON SEEKER', metric: 'distance', mode: 'max', goals: [65, 95, 135], text: 'Fly {goal} in a single launch.' },
  { id: 'daily-park-combo', name: 'CHAIN SPLASH', metric: 'bestCombo', mode: 'max', goals: [5, 8, 11], text: 'Reach {goal} combo in a launch.' },
  { id: 'daily-park-impact', name: 'BELLY FLOP', metric: 'bestImpact', mode: 'max', goals: [2500, 5000, 9000], text: 'Land a hit worth {goal}.' },
  { id: 'daily-park-npc', name: 'CROWD SURFING', metric: 'npc', mode: 'sum', goals: [3, 6, 9], text: 'Knock over {goal} visitors today.' },
  { id: 'daily-park-bill', name: 'HOSPITAL BILL', metric: 'bill', mode: 'max', goals: [12000, 25000, 45000], text: 'Run up a {goal} hospital bill in one launch.' },
  { id: 'daily-park-impacts', name: 'SLAPSTICK', metric: 'impacts', mode: 'sum', goals: [18, 36, 60], text: 'Land {goal} impacts today.' },
  { id: 'daily-park-nearmiss', name: 'CLOSE ONE', metric: 'nearMisses', mode: 'sum', goals: [4, 8, 12], text: 'Land {goal} near misses today.' },
];

/* --------------------------------------------------------- the theme park */

const THEME_SPECIAL_DEFS = [
  { id: 'theme-first-wreck', name: 'FIRST FAILURE', text: 'Break your first prop.', metric: 'destroyed', mode: 'sum', goal: 1, difficulty: 'common' },
  { id: 'theme-park-flier', name: 'PARK FLIER', text: 'Fly {goal} in a single launch.', metric: 'distance', mode: 'max', goal: 85, difficulty: 'common' },
  { id: 'theme-big-top-impact', name: 'BIG TOP BONK', text: 'Land a single hit worth {goal}.', metric: 'bestImpact', mode: 'max', goal: 4500, difficulty: 'common' },
  { id: 'theme-midway-trasher', name: 'MIDWAY TRASHER', text: 'Smash {goal} things.', metric: 'destroyed', mode: 'sum', goal: 120, difficulty: 'rare' },
  { id: 'theme-carousel-combo', name: 'CAROUSEL COMBO', text: 'Reach {goal} combo in a launch.', metric: 'bestCombo', mode: 'max', goal: 5, difficulty: 'rare' },
  { id: 'theme-crowd-control', name: 'CROWD CONTROL', text: 'Knock over {goal} visitors.', metric: 'npc', mode: 'sum', goal: 25, difficulty: 'rare' },
  { id: 'theme-petting-zoo', name: 'PETTING ZOO', text: 'Punt {goal} animals.', metric: 'animal', mode: 'sum', goal: 5, difficulty: 'rare' },
  { id: 'theme-spin-cycle', name: 'SPIN CYCLE', text: 'Turn the ragdoll {goal} in one flight.', metric: 'spins', mode: 'max', goal: 12, difficulty: 'rare' },
  { id: 'theme-sky-drop', name: 'SKY DROP', text: 'Bring down {goal} helicopters today.', metric: 'helicopter', mode: 'sum', goal: 5, difficulty: 'epic' },
  { id: 'theme-loopy', name: 'LOOPY', text: 'Stay airborne for {goal} in one launch.', metric: 'airTime', mode: 'max', goal: 4, difficulty: 'epic' },
  { id: 'theme-big-drop', name: 'BIG DROP', text: 'Get the body {goal} off the ground.', metric: 'height', mode: 'max', goal: 22, difficulty: 'epic' },
  { id: 'theme-ride-rush', name: 'RIDE RUSH', text: 'Reach {goal} in one launch.', metric: 'topSpeed', mode: 'max', goal: 33, difficulty: 'epic' },
  { id: 'theme-crowd-wave', name: 'CROWD WAVE', text: 'Knock over {goal} visitors in a single launch.', metric: 'npcRun', mode: 'max', goal: 8, difficulty: 'epic' },
  { id: 'theme-one-ride-wrecker', name: 'ONE RIDE WRECKER', text: 'Wreck {goal} things in a single launch.', metric: 'wreckRun', mode: 'max', goal: 40, difficulty: 'legendary' },
  { id: 'theme-midway-mayhem', name: 'MIDWAY MAYHEM', text: 'Hold a {goal} combo in one launch.', metric: 'bestCombo', mode: 'max', goal: 12, difficulty: 'legendary' },
  { id: 'theme-showstopper', name: 'SHOWSTOPPER', text: 'Land a single hit worth {goal}.', metric: 'bestImpact', mode: 'max', goal: 45000, difficulty: 'legendary' },
  { id: 'theme-park-legend', name: 'PARK LEGEND', text: 'Score {goal} in a single launch.', metric: 'score', mode: 'max', goal: 900000, difficulty: 'legendary' },
  { id: 'theme-across-the-park', name: 'ACROSS THE PARK', text: 'Fly {goal} in a single launch.', metric: 'distance', mode: 'max', goal: 105, difficulty: 'legendary' },
  { id: 'theme-grand-tour', name: 'GRAND TOUR', text: 'Touch {goal} different props in a single launch.', metric: 'uniqueProps', mode: 'max', goal: 16, difficulty: 'legendary' },
  { id: 'theme-air-show', name: 'AIR SHOW', text: 'Bring down {goal} helicopters in a single launch.', metric: 'heliRun', mode: 'max', goal: 2, difficulty: 'legendary' },
];

/** The theme park's daily pool, keyed to its midway, rides and helicopter shows. */
export const THEME_DAILY_POOL = [
  { id: 'daily-theme-score', name: 'BIG DAY OUT', metric: 'score', mode: 'max', goals: [40000, 80000, 140000], text: 'Score {goal} in a single launch.' },
  { id: 'daily-theme-distance', name: 'PARK HOPPER', metric: 'distance', mode: 'max', goals: [45, 70, 95], text: 'Fly {goal} in a single launch.' },
  { id: 'daily-theme-destroy', name: 'RIDE WRECKER', metric: 'destroyed', mode: 'sum', goals: [9, 16, 25], text: 'Smash {goal} things today.' },
  { id: 'daily-theme-combo', name: 'MIDWAY CHAIN', metric: 'bestCombo', mode: 'max', goals: [5, 7, 10], text: 'Reach {goal} combo in a launch.' },
  { id: 'daily-theme-impact', name: 'BIG TOP BONK', metric: 'bestImpact', mode: 'max', goals: [2800, 5500, 9500], text: 'Land a hit worth {goal}.' },
  { id: 'daily-theme-npc', name: 'CROWD WORK', metric: 'npc', mode: 'sum', goals: [3, 6, 10], text: 'Knock over {goal} visitors today.' },
  { id: 'daily-theme-heli', name: 'CHOPPER CHASER', metric: 'helicopter', mode: 'sum', goals: [1, 2, 3], text: 'Bring down {goal} helicopters today.' },
  { id: 'daily-theme-bill', name: 'PARK PATIENTS', metric: 'bill', mode: 'max', goals: [18000, 36000, 70000], text: 'Run up a {goal} hospital bill in one launch.' },
  { id: 'daily-theme-impacts', name: 'BUMPER DAY', metric: 'impacts', mode: 'sum', goals: [22, 44, 75], text: 'Land {goal} impacts today.' },
  { id: 'daily-theme-nearmiss', name: 'CLOSE ONE', metric: 'nearMisses', mode: 'sum', goals: [4, 7, 11], text: 'Land {goal} near misses today.' },
  { id: 'daily-theme-animal', name: 'CRITTER CATCHER', metric: 'animal', mode: 'sum', goals: [1, 2, 4], text: 'Punt {goal} animals today.' },
  { id: 'daily-theme-airtime', name: 'HANG TIME', metric: 'airTime', mode: 'max', goals: [2.5, 4, 5.5], text: 'Stay airborne for {goal} in one launch.' },
];

const build = (def) => ({
  ...def,
  label: DIFFICULTY[def.difficulty].label,
  text: def.text.replace('{goal}', unit(def.metric, def.goal)),
  reward: specialReward(def.id, def.difficulty),
});

/** Easiest first: the shelf opens on the tier a new player can reach and ends on
 *  the legendary ones. The sort is stable, so the authored order is kept inside
 *  each tier, and a challenge's place never depends on when it was added. */
const byRank = (a, b) => DIFFICULTY[a.difficulty].rank - DIFFICULTY[b.difficulty].rank;

/** The street's permanent list, easiest first. Every one pays its own reward. */
export const SPECIALS = CITY_SPECIAL_DEFS.map(build).sort(byRank);

/** The park's permanent list, easiest first. */
export const PARK_SPECIALS = PARK_SPECIAL_DEFS.map(build).sort(byRank);

/** The theme park's permanent list, easiest first. */
export const THEME_SPECIALS = THEME_SPECIAL_DEFS.map(build).sort(byRank);

/** What each level plays for. */
const POOLS = {
  downtown: { daily: DAILY_POOL, legends: SPECIALS },
  waterpark: { daily: PARK_DAILY_POOL, legends: PARK_SPECIALS },
  themepark: { daily: THEME_DAILY_POOL, legends: THEME_SPECIALS },
};

/** The pools of one level; an unknown level falls back to the street. */
export function poolFor(level = DEFAULT_LEVEL) {
  return POOLS[level] || POOLS[DEFAULT_LEVEL];
}

/** Does this level have its own challenges? */
export function hasLevel(level) {
  return !!POOLS[level];
}

/** Local calendar day, the unit a daily rotation resets on. */
export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dateLabel(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d)
    .toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
    .toUpperCase();
}

/** Small deterministic PRNG so a day's set is the same for everyone. */
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The three challenges for a day key on one level. Pure: same key, same set,
 * same order. One easy, one medium and one hard every day, so a full sweep is
 * always worth the same 675 bucks (90 + 135 + 180, plus the 270 sweep bonus).
 * The level is part of the seed, so the park's day is its own set, not a copy of
 * the street's.
 */
export function dailyFor(key, level = DEFAULT_LEVEL) {
  const pool = poolFor(level).daily;
  const rand = mulberry32(hashSeed(`${level}:${key}`));
  const shuffled = pool
    .map((def) => ({ def, order: rand() }))
    .sort((a, b) => a.order - b.order)
    .map((entry) => entry.def);
  const tiers = DAILY_TIERS
    .map((tier) => ({ tier, order: rand() }))
    .sort((a, b) => a.order - b.order)
    .map((entry) => entry.tier);

  const picked = [];
  const metrics = new Set();
  for (const def of shuffled) {
    if (metrics.has(def.metric)) continue;
    const tier = tiers[picked.length] || 'easy';
    const index = Math.min(DAILY_TIERS.indexOf(tier), def.goals.length - 1);
    const goal = def.goals[index] || def.goals[0];
    picked.push({
      ...def,
      difficulty: tier,
      label: DAILY_DIFFICULTY[tier].label,
      goal,
      reward: bucks(DAILY_REWARDS[tier]),
      text: def.text.replace('{goal}', unit(def.metric, goal)),
    });
    metrics.add(def.metric);
    if (picked.length === DAILY_COUNT) break;
  }
  return picked;
}

const blankLegends = () => ({ progress: {}, done: {}, doneAt: {}, awarded: {} });
const blankSlice = () => ({ daily: null, legends: blankLegends() });
const blank = () => ({ ...blankSlice(), levels: {} });

/** One level's record, with every field the store expects present. */
function normalizeSlice(slice, level) {
  const out = slice && typeof slice === 'object' ? slice : {};
  const daily = out.daily && out.daily.date ? out.daily : null;
  if (daily) {
    daily.progress = daily.progress || {};
    daily.done = daily.done || {};
    daily.doneAt = daily.doneAt || {};
    // a challenge completed before the wallet existed was never paid
    daily.awarded = daily.awarded || {};
    // a day saved before rewards existed: its sweep bonus is not back-paid
    if (daily.bonus === undefined) {
      daily.bonus = dailyFor(daily.date, level).every((def) => daily.done[def.id]);
    }
  }
  const legends = out.legends && out.legends.progress ? out.legends : blankLegends();
  legends.doneAt = legends.doneAt || {};
  legends.awarded = legends.awarded || {};
  return { daily, legends };
}

/**
 * The store. `storage`, `now`, `level` and `wallet` are injectable so the daily
 * reset, level separation, progress rules and payouts can be tested without a
 * browser.
 */
export function createMissions({
  storage = null,
  now = () => new Date(),
  wallet = gameWallet,
  level = DEFAULT_LEVEL,
} = {}) {
  const store = storage === null ? createKeyValueStore() : storage;
  // Daily and legendary progress share the versioned save slot with the
  // wallet: every write keeps a backup, and a damaged primary recovers from it.
  const slot = store ? createSaveSlot({ key: KEY, store }) : null;
  let current = POOLS[level] ? level : DEFAULT_LEVEL;
  let state = load();

  function load() {
    if (!store || !slot) return blank();
    try {
      const parsed = slot.read();
      if (!parsed) return blank();
      // the street's record sits at the top level of the old save, and stays
      // there: a player who has been playing since before the park keeps it
      const base = normalizeSlice(parsed, DEFAULT_LEVEL);
      const out = { daily: base.daily, legends: base.legends, levels: {} };
      if (parsed.levels && typeof parsed.levels === 'object') {
        for (const id of Object.keys(parsed.levels)) {
          out.levels[id] = normalizeSlice(parsed.levels[id], id);
        }
      }
      return out;
    } catch (e) {
      return blank();
    }
  }

  function save() {
    if (!store || !slot) return;
    slot.write(state);
  }

  /**
   * Re-read the saved challenges before reading or changing them, for the same
   * reason the wallet does: a second open copy must not write stale progress over
   * the completions another copy just saved.
   */
  function refresh() {
    if (!store) return;
    state = load();
  }

  /** The level's record: the street's is the root, every other level its own. */
  function sliceOf(lvl) {
    if (lvl === DEFAULT_LEVEL) return state;
    if (!state.levels) state.levels = {};
    if (!state.levels[lvl]) state.levels[lvl] = blankSlice();
    return state.levels[lvl];
  }

  /** Roll one level's daily store over at midnight, local time. */
  function syncDaily(lvl) {
    const slice = sliceOf(lvl);
    const key = dayKey(now());
    if (!slice.daily || slice.daily.date !== key) {
      // a clock or timezone moved backwards must never wipe the current day's
      // progress: the newer day's bucket is kept and returned as it is
      if (slice.daily && typeof slice.daily.date === 'string' && key < slice.daily.date) {
        return slice.daily;
      }
      slice.daily = { date: key, progress: {}, done: {}, doneAt: {}, awarded: {}, bonus: false };
      save();
    }
    return slice.daily;
  }

  /** Claim ids carry the level, so the same day on two maps pays twice; the
   *  street's keep their original shape, so its existing claims still match. */
  function claimFor(lvl, kind, ...parts) {
    return [kind, ...(lvl === DEFAULT_LEVEL ? [] : [lvl]), ...parts].join(':');
  }

  function apply(def, value, bucket, kind, claimId) {
    if (bucket.done[def.id]) return null;
    if (!(value > 0) && def.mode !== 'max') return null;
    const currentValue = Number(bucket.progress[def.id] || 0);
    const next = def.mode === 'max' ? Math.max(currentValue, value) : currentValue + value;
    if (!(next > currentValue)) return null;
    bucket.progress[def.id] = next;
    if (next < def.goal) return null;

    bucket.done[def.id] = true;
    bucket.doneAt = bucket.doneAt || {};
    bucket.doneAt[def.id] = now().toISOString();
    const receipt = wallet.grant(claimId, def.reward, { label: def.name, kind });
    bucket.awarded = bucket.awarded || {};
    bucket.awarded[def.id] = (receipt.paid || 0) > 0;
    // a payout that could not be written is not a completion: clear the flag so
    // a later pass can pay it, where the claim id still refuses a second payment
    if (!(receipt.paid > 0) && receipt.reason === 'unsaved') {
      delete bucket.done[def.id];
      delete bucket.doneAt[def.id];
      return null;
    }
    return {
      kind,
      id: def.id,
      name: def.name,
      difficulty: def.difficulty,
      label: def.label,
      reward: def.reward,
      amount: receipt.paid || 0,
      balance: receipt.balance,
    };
  }

  /** The all-three sweep: paid once per daily cycle and per level, however the
   *  three arrive. */
  function settleSweep(bucket, completed, lvl) {
    if (bucket.bonus) return completed;
    const defs = dailyFor(bucket.date, lvl);
    if (!defs.every((def) => bucket.done[def.id])) return completed;
    bucket.bonus = true;
    const receipt = wallet.grant(claimFor(lvl, 'daily-bonus', bucket.date), DAILY_BONUS, {
      label: 'ALL THREE DAILY CHALLENGES',
      kind: 'BONUS',
    });
    // the bonus could not be written: drop the flag so the next settle retries
    if (receipt.reason === 'unsaved') bucket.bonus = false;
    if (receipt.paid > 0) {
      completed.push({
        kind: 'BONUS',
        id: 'daily-bonus',
        name: 'ALL THREE DAILY CHALLENGES',
        reward: DAILY_BONUS,
        amount: receipt.paid,
        balance: receipt.balance,
      });
    }
    save();
    return completed;
  }

  function view(def, bucket) {
    const raw = Number(bucket.progress[def.id] || 0);
    const done = !!bucket.done[def.id];
    const shown = done ? def.goal : Math.min(raw, def.goal);
    // a combo baseline is x1, so an untouched combo challenge does not read x0
    const display = def.metric === 'bestCombo' ? Math.max(1, shown) : shown;
    return {
      ...def,
      done,
      awarded: !!(bucket.awarded && bucket.awarded[def.id]),
      doneAt: (bucket.doneAt && bucket.doneAt[def.id]) || null,
      fraction: def.goal > 0 ? Math.min(1, raw / def.goal) : 0,
      value: display,
      valueText: `${unit(def.metric, display)} / ${unit(def.metric, def.goal)}`,
    };
  }

  /** The level a call is about: the one it names, or the one being played. */
  function active(lvl) {
    return lvl && POOLS[lvl] ? lvl : current;
  }

  return {
    /** Which level's challenges are being read. */
    level() {
      return current;
    },

    /** Follow the player onto a level. */
    setLevel(id) {
      if (POOLS[id]) current = id;
      return current;
    },

    /** The level's three, with progress and the sweep. */
    daily(lvl = null) {
      const levelId = active(lvl);
      refresh();
      const bucket = syncDaily(levelId);
      const defs = dailyFor(bucket.date, levelId);
      const challenges = defs.map((def) => view(def, bucket));
      return {
        level: levelId,
        name: LEVEL_NAMES[levelId],
        date: bucket.date,
        label: dateLabel(bucket.date),
        challenges,
        done: defs.filter((def) => bucket.done[def.id]).length,
        total: defs.length,
        bonus: {
          amount: DAILY_BONUS,
          done: !!bucket.bonus,
          label: 'COMPLETE ALL THREE',
        },
      };
    },

    /** The level's permanent challenges, easiest first. */
    specials(lvl = null) {
      const levelId = active(lvl);
      refresh();
      const defs = poolFor(levelId).legends;
      const bucket = sliceOf(levelId).legends;
      return {
        level: levelId,
        name: LEVEL_NAMES[levelId],
        challenges: defs.map((def) => view(def, bucket)),
        done: defs.filter((def) => bucket.done[def.id]).length,
        total: defs.length,
      };
    },

    /**
     * One finished launch: every challenge on that level using a launch metric
     * advances. Returns only what was completed by this call, for the
     * announcements.
     */
    recordLaunch(summary = {}, lvl = null) {
      const levelId = active(lvl);
      refresh();
      const slice = sliceOf(levelId);
      const bucket = syncDaily(levelId);
      const completed = [];
      const metrics = (def) => {
        const value = Number(summary[def.metric]);
        return Number.isFinite(value) ? Math.max(0, value) : 0;
      };
      for (const def of dailyFor(bucket.date, levelId)) {
        const done = apply(def, metrics(def), bucket, 'DAILY', claimFor(levelId, 'daily', bucket.date, def.id));
        if (done) completed.push(done);
      }
      settleSweep(bucket, completed, levelId);
      for (const def of poolFor(levelId).legends) {
        const done = apply(def, metrics(def), slice.legends, 'LEGEND', claimFor(levelId, 'legend', def.id));
        if (done) completed.push(done);
      }
      save();
      return completed;
    },

    /**
     * A mid-run event (billboard down, helicopter, bystander, flume ride, air
     * lift). Events are counted immediately so quitting before the launch ends
     * keeps them.
     */
    note(metric, amount = 1, lvl = null) {
      if (!(amount > 0)) return [];
      const levelId = active(lvl);
      refresh();
      const slice = sliceOf(levelId);
      const bucket = syncDaily(levelId);
      const completed = [];
      for (const def of dailyFor(bucket.date, levelId)) {
        if (def.metric !== metric) continue;
        const done = apply(def, amount, bucket, 'DAILY', claimFor(levelId, 'daily', bucket.date, def.id));
        if (done) completed.push(done);
      }
      settleSweep(bucket, completed, levelId);
      for (const def of poolFor(levelId).legends) {
        if (def.metric !== metric) continue;
        const done = apply(def, amount, slice.legends, 'LEGEND', claimFor(levelId, 'legend', def.id));
        if (done) completed.push(done);
      }
      save();
      return completed;
    },
  };
}

/** The game's single store. The level follows the page in src/main.js. */
export const missions = createMissions();
