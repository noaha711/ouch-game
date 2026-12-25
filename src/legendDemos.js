// Phase 25 — a current-build example for every legendary challenge.
//
// The catalogue is built from the live challenge definitions, not from a count
// pasted into the menu template. Every actual legendary objective gets either a
// captured frame sequence (setup → contact → success) or a representative
// verified still from the current build with a short instruction.
//
// The first three examples come from the live street shelf and share one real
// captured launch:
//   * FIRST BLOOD     — one prop broken (single action), score event destroyed=1.
//   * STREET SWEEPER  — cumulative props, one contribution and the running counter 1/100.
//   * FREQUENT FLYER  — cumulative distance, one contribution +41 m and counter 41/1,000 m.
//
// Demonstrations are read-only data. Opening or playing one never calls the
// mission store, the wallet, or the scoring code.

import {
  SPECIALS,
  PARK_SPECIALS,
  THEME_SPECIALS,
  LEVEL_NAMES,
} from './missions.js';

/** How long a captured frame sequence plays before it holds the last frame. */
export const LEGEND_DEMO_DURATION = 2400;
export const LEGEND_DEMO_FRAME_MS = 800;

/** Real gameplay stills from the current build, used when no clip exists. */
const VERIFIED_STILLS = {
  downtown: {
    launch: '/reel/urban-launch-wide.jpg',
    crash: '/reel/urban-crash-wide.jpg',
    blast: '/reel/urban-blast-wide.jpg',
    rampage: '/reel/urban-rampage-wide.jpg',
  },
  waterpark: {
    water: '/reel/park-water-wide.jpg',
    dunk: '/reel/splash-dunk-wide.jpg',
    cannon: '/reel/splash-cannon-wide.jpg',
  },
  themepark: {
    rides: '/reel/theme-rides-wide.jpg',
    coaster: '/reel/theme-coaster-wide.jpg',
    dragon: '/reel/theme-dragon-wide.jpg',
  },
};

const LEVELS = ['downtown', 'waterpark', 'themepark'];

/** The three captured examples, all from the same verified downtown launch. */
const CAPTURED_DEMOS = {
  'first-blood': {
    kind: 'frames',
    durationMs: LEGEND_DEMO_DURATION,
    frames: [
      { src: '/demos/first-blood/1.jpg', stage: 'setup', label: 'SETUP · AIM AT THE STREET' },
      { src: '/demos/first-blood/2.jpg', stage: 'contact', label: 'CONTACT · SANDWICH BOARD + SHOPPING CART' },
      { src: '/demos/first-blood/3.jpg', stage: 'success', label: 'SUCCESS · FIRST BLOOD +225 AWARDED' },
    ],
    instruction: 'Pull back, aim at a loose prop and release. One prop break finishes this challenge.',
    accumulated: false,
    contribution: '1 prop broken',
    proof: {
      source: 'current-build launch, actual sling physics',
      impactLogDestroyed: 1,
      recordedMetric: 'destroyed',
      missionAfter: { value: 1, goal: 1, done: true, awarded: true, reward: 225 },
    },
  },
  'street-sweeper': {
    kind: 'frames',
    durationMs: LEGEND_DEMO_DURATION,
    frames: [
      { src: '/demos/street-sweeper/1.jpg', stage: 'setup', label: 'SETUP · AIM AT LOOSE PROPS' },
      { src: '/demos/street-sweeper/2.jpg', stage: 'contact', label: 'CONTACT · ONE PROP BREAKS' },
      { src: '/demos/street-sweeper/3.jpg', stage: 'success', label: 'SUCCESS · ONE BREAK ADDS +1' },
    ],
    instruction: 'Launch into loose props. Each prop you break is one valid contribution; the counter keeps adding up.',
    accumulated: true,
    contribution: '+1 prop from one launch',
    counter: '1 / 100',
    counterNote: '1 prop broken · keep going',
    proof: {
      source: 'same current-build launch as FIRST BLOOD',
      impactLogDestroyed: 1,
      recordedMetric: 'destroyed',
      missionAfter: { value: 1, goal: 100, done: false, reward: 340 },
    },
  },
  'frequent-flyer': {
    kind: 'frames',
    durationMs: LEGEND_DEMO_DURATION,
    frames: [
      { src: '/demos/frequent-flyer/1.jpg', stage: 'setup', label: 'SETUP · FULL-POWER LAUNCH' },
      { src: '/demos/frequent-flyer/2.jpg', stage: 'contact', label: 'CONTACT · FLY THE ARC' },
      { src: '/demos/frequent-flyer/3.jpg', stage: 'success', label: 'SUCCESS · 41 m ADDED TO THE COUNTER' },
    ],
    instruction: 'Launch for distance. Every launch adds its metres to the running total; one launch never needs to finish it.',
    accumulated: true,
    contribution: '+41 m from one launch',
    counter: '41 / 1,000 m',
    counterNote: '41 m flown · keep going',
    proof: {
      source: 'same current-build launch as FIRST BLOOD',
      launchSummaryDistance: 41,
      recordedMetric: 'distance',
      missionAfter: { value: 41, goal: 1000, done: false, reward: 270 },
    },
  },
};

/** Short, accurate action phrase for the metric a challenge reads. */
function actionFor(def) {
  switch (def.metric) {
    case 'destroyed': return def.mode === 'sum' ? 'Launch into loose props and break them.' : 'Wreck props in one launch.';
    case 'distance': return def.mode === 'sum'
      ? 'Launch for distance; each launch adds its metres to the running total.'
      : 'Pull for a full-power launch and steer for distance.';
    case 'topSpeed': return 'Use a full-power launch down a clear run and hold your line.';
    case 'height': return 'Pull high and let the launch arc carry the body upward.';
    case 'airTime': return 'Launch high and steer to stay off the ground.';
    case 'spins': return 'Launch high and let the body turn in the air.';
    case 'bestCombo': return 'Hit things in a quick chain without letting the combo drop.';
    case 'bestImpact': return 'Land one heavy hit on a solid object at speed.';
    case 'vehicles': return 'Aim for vehicles and hit them; every vehicle adds to the counter.';
    case 'vehRun': return 'Hit several vehicles during one launch.';
    case 'billboard': return 'Aim at a billboard and knock it down.';
    case 'boardRun': return 'Take down several billboards during one launch.';
    case 'helicopter': return 'Aim high at the helicopter and bring it down.';
    case 'heliRun': return 'Bring down more than one helicopter during one launch.';
    case 'npc': return 'Steer into bystanders and knock them over.';
    case 'npcRun': return 'Knock over several bystanders during one launch.';
    case 'score': return 'Wreck and chain hits in one launch to build a big score.';
    case 'wreckRun': return 'Wreck props during one launch without stopping.';
    case 'mix': return 'Touch different kinds of objects in one launch.';
    case 'chainKinds': return 'Switch from one kind of target to another in one launch.';
    case 'seqSky': return 'Knock over a bystander first, then bring down the helicopter in the same launch.';
    case 'uniqueProps': return 'Touch as many different props as you can in one launch.';
    case 'bill': return 'Build up injuries in one launch for a high hospital bill.';
    case 'impacts': return 'Keep hitting things; each impact adds to the counter.';
    case 'nearMisses': return 'Pass close to objects without hitting them.';
    case 'pool': return 'Land in a pool; every pool adds to the counter.';
    case 'poolRun': return 'Get into several pools during one launch.';
    case 'slide': return 'Drop onto a flume chute and ride it down.';
    case 'slideRun': return 'Ride several slides during one launch.';
    case 'river': return 'Drop into the lazy river and ride it.';
    case 'riverRun': return 'Take several river rides during one launch.';
    case 'pad': return 'Stand on a splash pad geyser and let it blast you.';
    case 'bucket': return 'Wait under the tipping bucket and let it soak you.';
    case 'bucketRun': return 'Get soaked by the tipping bucket more than once in one launch.';
    case 'bowl': return 'Ride the bowl and let it flush you out.';
    case 'bowlRun': return 'Get flushed out of the bowl more than once in one launch.';
    case 'vent': return 'Drop into an air vent and let it launch you.';
    case 'ventRun': return 'Use several air vents during one launch.';
    case 'animal': return 'Aim at animals and punt them.';
    default: return 'Play a free-play launch and do the action the challenge asks for.';
  }
}

/** The thing one cumulative contribution is counted in. */
function unitFor(def) {
  switch (def.metric) {
    case 'destroyed': return 'prop';
    case 'distance': return 'm';
    case 'vehicles': return 'vehicle';
    case 'billboard': return 'billboard';
    case 'helicopter': return 'helicopter';
    case 'npc': return 'bystander';
    case 'pool': return 'pool';
    case 'slide': return 'slide';
    case 'river': return 'river ride';
    case 'pad': return 'geyser';
    case 'bucket': return 'soak';
    case 'bowl': return 'flush';
    case 'vent': return 'air vent';
    case 'animal': return 'animal';
    case 'impacts': return 'impact';
    case 'nearMisses': return 'near miss';
    default: return 'step';
  }
}

/** Plural form for the running-counter note. */
function pluralUnit(unit, n) {
  if (unit === 'm' || n === 1) return unit;
  if (unit === 'flush') return 'flushes';
  return `${unit}s`;
}

/** Pick the verified current-build still that best represents the action. */
function stillFor(def, level) {
  const m = def.metric;
  if (level === 'waterpark') {
    if (['pad', 'vent', 'ventRun'].includes(m)) return VERIFIED_STILLS.waterpark.cannon;
    if (['pool', 'poolRun', 'bucket', 'bucketRun', 'bowl', 'bowlRun', 'river', 'riverRun', 'slide', 'slideRun'].includes(m)) {
      return VERIFIED_STILLS.waterpark.water;
    }
    return VERIFIED_STILLS.waterpark.dunk;
  }
  if (level === 'themepark') {
    if (['helicopter', 'heliRun', 'score'].includes(m)) return VERIFIED_STILLS.themepark.dragon;
    if (['distance', 'topSpeed', 'height', 'airTime', 'spins'].includes(m)) return VERIFIED_STILLS.themepark.coaster;
    return VERIFIED_STILLS.themepark.rides;
  }
  if (['vehicles', 'vehRun'].includes(m)) return VERIFIED_STILLS.downtown.crash;
  if (['distance', 'topSpeed', 'height', 'airTime', 'spins', 'chainKinds', 'uniqueProps', 'mix', 'seqSky'].includes(m)) {
    return VERIFIED_STILLS.downtown.launch;
  }
  if (['destroyed', 'wreckRun', 'score', 'billboard', 'boardRun', 'helicopter'].includes(m)) {
    return VERIFIED_STILLS.downtown.blast;
  }
  return VERIFIED_STILLS.downtown.rampage;
}

/** Build one read-only demonstration record for a live legendary definition. */
function buildDemo(def, level) {
  const captured = CAPTURED_DEMOS[def.id];
  const name = LEVEL_NAMES[level] || LEVEL_NAMES.downtown;
  if (captured) {
    return {
      ...captured,
      id: def.id,
      level,
      levelName: name,
      name: def.name,
      difficulty: def.difficulty,
      objective: def.text,
      goal: def.goal,
      metric: def.metric,
      mode: def.mode,
      reward: def.reward,
      poster: captured.frames[0].src,
      media: 'captured-frames',
      verified: true,
    };
  }
  const accumulated = def.mode === 'sum' && def.goal > 1;
  const unit = unitFor(def);
  const still = stillFor(def, level);
  return {
    id: def.id,
    level,
    levelName: name,
    name: def.name,
    difficulty: def.difficulty,
    objective: def.text,
    goal: def.goal,
    metric: def.metric,
    mode: def.mode,
    reward: def.reward,
    kind: 'still',
    media: 'verified-still',
    verified: true,
    poster: still,
    frames: [{ src: still, stage: 'still', label: `${name} · ${def.name}` }],
    instruction: `${name} · ${actionFor(def)}`,
    accumulated,
    contribution: accumulated ? `+1 ${unit}` : def.text,
    counter: accumulated ? `adds up to ${def.goal} ${unit === 'm' ? 'm' : pluralUnit(unit, def.goal)}` : '',
    counterNote: accumulated ? `one ${unit} at a time · target ${def.goal}` : '',
    proof: null,
  };
}

/** Every actual legendary objective on one level, derived from its live defs. */
export function demosForLevel(level = 'downtown') {
  const defs = level === 'waterpark' ? PARK_SPECIALS : level === 'themepark' ? THEME_SPECIALS : SPECIALS;
  return defs.map((def) => buildDemo(def, level));
}

/** Every legendary objective across the three levels, keyed by challenge id. */
export const LEGEND_DEMOS = Object.fromEntries(
  LEVELS.flatMap((level) => demosForLevel(level).map((demo) => [demo.id, demo]))
);

/** All examples in shelf order per level, for tests and evidence. */
export function allLegendDemos() {
  return LEVELS.flatMap((level) => demosForLevel(level));
}

/** Look up one example by challenge id. */
export function demoFor(id) {
  return LEGEND_DEMOS[id] || null;
}
