// Phase 11: score and combos.
//
// A launch pays for distance, how hard each hit lands, how many different things
// it touches, topples, wrecks, chains and near misses. A combo multiplies the
// clever part of that: consecutive qualifying collisions inside a short window.
//
// This module is pure arithmetic and sets. The game feeds it events and it answers
// with points, the running combo and the one callout that event deserves. Every
// per-launch set lives here, so a one-off bonus (new object, new type, a topple, a
// destroyed prop, a chain pair, a near miss) can never be paid twice.

import { CONFIG } from './config.js';
import { scoreProfile } from './scoreProfiles.js';
import { impactTier, tierRank } from './impact.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** 2 -> "2", 2.5 -> "2.5": multipliers stay short on a phone screen. */
export function multiplierText(value) {
  const n = Math.round((Number.isFinite(value) ? value : 1) * 10) / 10;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/**
 * The callout a real event earns, or null when the hit was too ordinary to shout
 * about. Specific events win over the generic tier words: a wreck reads as SMASH,
 * a chain as CHAIN REACTION, and only then does the impact tier speak.
 */
function noticeFor({ rank = 0, destroyed = false, chain = false, isVehicle = false, comboCount = 0, multiplier = 1, qualifying = false } = {}) {
  if (destroyed) {
    return { text: rank >= 3 ? 'WRECKING BALL' : 'SMASH', tone: 'destroy' };
  }
  if (chain) return { text: 'CHAIN REACTION', tone: 'chain' };
  if (isVehicle && rank >= 2) return { text: 'WRECKING BALL', tone: 'vehicle' };
  if (rank >= 3) return { text: 'MASSIVE COLLISION', tone: 'massive' };
  if (rank === 2) return { text: 'BIG IMPACT', tone: 'impact' };
  if (qualifying && comboCount >= 2 && multiplier >= 1.5) {
    return { text: `COMBO x${multiplierText(multiplier)}`, tone: 'combo' };
  }
  return null;
}

export function createScoring(config = CONFIG, levelId = null) {
  // Phase F: a named level resolves its own sheet; no level keeps the config
  // block, so pure tests and the daily launch work exactly as before.
  const cfg = levelId ? scoreProfile(levelId) : (config.score || {});
  const combo = cfg.combo || {};
  const awards = cfg.awards || {};
  const tierBonus = awards.tier || {};
  const window = combo.window ?? 3.0;
  const milestones = combo.milestones || [];

  let start = { x: 0, y: 0, z: 0 };
  let maxDistance = 0;
  let distancePoints = 0;
  const hits = new Set();
  const types = new Set();
  const knocked = new Set();
  const destroyed = new Set();
  const chains = new Set();
  const misses = new Set();
  const vehicleAt = new Map();
  const milestonesDone = new Set();

  let impacts = 0;
  let vehicleCollisions = 0;
  let bestImpact = 0;
  let comboCount = 0;
  let multiplier = 1;
  let bestCombo = 1;
  let lastCombo = -99;
  let comboActive = false;

  /** A new throw, from the sling: every per-launch counter starts clean. */
  function reset(origin = null) {
    start = origin && Number.isFinite(origin.x)
      ? { x: origin.x, y: origin.y || 0, z: origin.z || 0 }
      : { x: 0, y: 0, z: 0 };
    maxDistance = 0;
    distancePoints = 0;
    hits.clear();
    types.clear();
    knocked.clear();
    destroyed.clear();
    chains.clear();
    misses.clear();
    vehicleAt.clear();
    milestonesDone.clear();
    impacts = 0;
    vehicleCollisions = 0;
    bestImpact = 0;
    comboCount = 0;
    multiplier = 1;
    bestCombo = 1;
    lastCombo = -99;
    comboActive = false;
  }

  function currentMultiplier() {
    return comboActive ? multiplier : 1;
  }

  /** One qualifying collision extends the combo; a light touch never starts one.
   *  `qualify` is set for a real prop hit: every prop in the park is heavy
   *  enough to keep a chain alive, whatever its own strength score is. */
  function bump(time, strength, qualify = false) {
    const minStrength = combo.minStrength ?? 0.5;
    if (!(strength >= minStrength) && !qualify) {
      return { qualifying: false, count: comboCount, multiplier: currentMultiplier(), milestone: 0 };
    }
    if (!comboActive || time - lastCombo > window) {
      comboActive = true;
      comboCount = 1;
      multiplier = 1;
    } else {
      comboCount += 1;
      multiplier = Math.min(combo.maxMultiplier ?? 8, 1 + (comboCount - 1) * (combo.step ?? 0.5));
    }
    lastCombo = time;
    if (multiplier > bestCombo) bestCombo = multiplier;
    let milestone = 0;
    for (const m of milestones) {
      if (m.count === comboCount && !milestonesDone.has(m.count)) {
        milestonesDone.add(m.count);
        milestone = m.bonus || 0;
      }
    }
    return { qualifying: true, count: comboCount, multiplier, milestone };
  }

  /**
   * A scored body-into-prop collision. Returns the points it earned, the combo it
   * is now part of, and the callout to show. `isVehicle` adds the vehicle bonus on
   * a per-vehicle cooldown, so grinding along one car cannot farm it.
   */
  function impact({ time = 0, id = null, type = null, speed = 0, strength = 0, isVehicle = false, qualify = false } = {}) {
    const empty = {
      points: 0, base: 0, oneOff: 0, multiplier: currentMultiplier(), comboCount,
      comboActive, tier: 'light', rank: 0, notice: null, milestone: 0,
      newObject: false, newType: false,
    };
    if (!(speed > 0)) return empty;

    impacts += 1;
    const tier = impactTier(strength);
    const rank = tierRank(tier);
    const cb = bump(time, strength, qualify);

    const reference = cfg.referenceSpeed || 6;
    const factor = clamp(speed / reference, cfg.minSpeedFactor ?? 0.25, cfg.maxSpeedFactor ?? 3);
    const base = Math.round((cfg.basePoints ?? 10) * factor) + (tierBonus[tier] || 0);

    let oneOff = 0;
    let newObject = false;
    if (id && !hits.has(id)) {
      hits.add(id);
      newObject = true;
      oneOff += awards.newObject || 0;
    }
    let newType = false;
    if (type && !types.has(type)) {
      types.add(type);
      newType = true;
      oneOff += awards.newType || 0;
    }

    let vehicleBonus = 0;
    if (isVehicle && id) {
      vehicleCollisions += 1;
      const last = vehicleAt.get(id) ?? -99;
      if (time - last >= (awards.vehicleCooldown ?? 1.2)) {
        vehicleAt.set(id, time);
        vehicleBonus = awards.vehicle || 0;
      }
    }

    const multiplied = Math.round((base + vehicleBonus) * cb.multiplier);
    const points = multiplied + oneOff + cb.milestone;
    if (multiplied > bestImpact) bestImpact = multiplied;

    return {
      points,
      base,
      oneOff,
      multiplier: cb.multiplier,
      comboCount: cb.count,
      comboActive,
      tier,
      rank,
      milestone: cb.milestone,
      newObject,
      newType,
      notice: noticeFor({
        rank, isVehicle, comboCount: cb.count, multiplier: cb.multiplier, qualifying: cb.qualifying,
      }),
    };
  }

  /**
   * A scored moment that is not a prop collision: the body going into water,
   * riding a flume, an air lift firing, the bowl flushing. These are the water
   * park's own moves, so they extend the combo and are multiplied by it exactly
   * like a hit is - a clean landing in the pool keeps a chain alive rather than
   * dropping it.
   */
  function beat({ time = 0, points = 0, strength = 0.7 } = {}) {
    const cb = bump(time, strength);
    const multiplied = Math.round(points * cb.multiplier);
    return {
      points: multiplied + cb.milestone,
      base: points,
      multiplier: cb.multiplier,
      comboCount: cb.count,
      comboActive,
      qualifying: cb.qualifying,
      milestone: cb.milestone,
      notice: noticeFor({ comboCount: cb.count, multiplier: cb.multiplier, qualifying: cb.qualifying }),
    };
  }

  /** An object leaving the world. Paid once per prop, whatever broke it. */
  function destroyedEvent({ id = null, strength = 1 } = {}) {
    if (!id || destroyed.has(id)) return { points: 0, notice: null, total: destroyed.size };
    destroyed.add(id);
    const rank = tierRank(impactTier(strength));
    const points = Math.round((awards.destroy ?? 140) * currentMultiplier());
    return {
      points,
      total: destroyed.size,
      notice: noticeFor({ rank, destroyed: true }),
    };
  }

  /** A prop tipped past its feet. Once per prop per launch. */
  function toppled({ id = null } = {}) {
    if (!id || knocked.has(id)) return { points: 0, total: knocked.size };
    knocked.add(id);
    return {
      points: Math.round((awards.topple ?? 45) * currentMultiplier()),
      total: knocked.size,
    };
  }

  /**
   * One prop (or a flying chunk) damaging another. The caller supplies a stable
   * key so the same pair cannot pay twice, and a chain keeps an open combo alive.
   */
  function chain({ time = 0, key = null } = {}) {
    if (!key || chains.has(key)) return { points: 0, notice: null, total: chains.size };
    chains.add(key);
    if (comboActive) lastCombo = time;
    return {
      points: Math.round((awards.chain ?? 60) * currentMultiplier()),
      total: chains.size,
      notice: noticeFor({ chain: true }),
    };
  }

  /** A close pass at speed, once per prop per launch. */
  function nearMiss({ id = null } = {}) {
    if (!id || misses.has(id)) return { points: 0, total: misses.size };
    misses.add(id);
    return { points: awards.nearMiss || 0, total: misses.size };
  }

  /**
   * Distance is paid on the furthest point reached, not the path length, so a
   * pinball run through the block cannot out-earn a clean long shot. Returns only
   * the points not already paid.
   *
   * `active === false` freezes the furthest-point mark while the body is idle,
   * perched, floating or submerged, so drifting in a current cannot bank ground
   * and then be cashed in later by one stroke.
   */
  function trackDistance(pos, active = true) {
    if (active === false) return 0;
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return 0;
    const distance = Math.hypot(pos.x - start.x, pos.z - start.z);
    if (!(distance > maxDistance)) return 0;
    maxDistance = distance;
    const free = awards.distanceFree ?? 8;
    const total = Math.round(Math.max(0, distance - free) * (awards.distancePerMetre ?? 6));
    const gain = total - distancePoints;
    if (gain > 0) distancePoints = total;
    return gain > 0 ? gain : 0;
  }

  /** Expire the combo once the player has stopped hitting things. */
  function tick(time = 0) {
    if (!comboActive) return false;
    if (time - lastCombo <= window) return false;
    comboActive = false;
    comboCount = 0;
    multiplier = 1;
    return true;
  }

  function comboState(time = 0) {
    const active = comboActive && time - lastCombo <= window;
    const elapsed = active ? Math.max(0, time - lastCombo) : window;
    return {
      active,
      count: active ? comboCount : 0,
      multiplier: active ? multiplier : 1,
      best: bestCombo,
      remaining: active ? Math.max(0, window - elapsed) : 0,
      fraction: active ? clamp(1 - elapsed / window, 0, 1) : 0,
    };
  }

  /** The end-of-launch summary: everything the results card shows. */
  function summary() {
    return {
      distance: Math.round(maxDistance),
      distancePoints,
      impacts,
      objectsHit: hits.size,
      knockedOver: knocked.size,
      destroyed: destroyed.size,
      vehicleCollisions,
      chains: chains.size,
      nearMisses: misses.size,
      uniqueTypes: types.size,
      bestCombo,
      bestImpact,
    };
  }

  return {
    reset,
    impact,
    beat,
    destroyed: destroyedEvent,
    toppled,
    chain,
    nearMiss,
    trackDistance,
    tick,
    comboState,
    summary,
    finish: summary,
  };
}
