// Phase 28 — the measured HIGHER preset's +10% linear resolution trial.
//
// The trial is deliberately slow: it needs six clean windows in a row under
// both a median and a slowest-5% ceiling, then waits through a cooldown before
// it can try again. The two thresholds are separate so a frame time between
// them neither raises nor lowers the trial. The main governor owns the three
// quality levels; this module only decides whether the optional resolution
// step is on, and when to take it back.
//
// A window is 50 frames, sampled in main.js. 10% more linear scale is
// (1.10)^2 = 1.21, about 21% more rendered pixels.

export const BOOST_STEP = 0.10;
export const BOOST_PIXEL_FACTOR = (1 + BOOST_STEP) ** 2;

export const BOOST_LIMITS = Object.freeze({
  // Raise only on sustained headroom (at 60 Hz vsync, a clean 16.7 ms median).
  raiseMedianMs: 17.2,
  raiseSlowMs: 19.5,
  // Lower on a clearly slower picture; the gap is the hysteresis band.
  lowerMedianMs: 19.8,
  lowerSlowMs: 26.0,
  streak: 6,
  cooldown: 10,
  maxFails: 2,
  memoryGrowthMB: 96,
});

/**
 * @param {Partial<typeof BOOST_LIMITS>} limits
 */
export function createBoostGovernor(limits = {}) {
  const L = Object.freeze({ ...BOOST_LIMITS, ...limits });
  const s = {
    active: false,
    streak: 0,
    cooldown: 0,
    fails: 0,
    blocked: null,
    heapBase: null,
    lastReason: null,
    trials: 0,
    reverts: 0,
  };

  const info = () => ({
    active: s.active,
    ratio: +(s.active ? 1 + BOOST_STEP : 1).toFixed(3),
    pixelFactor: +BOOST_PIXEL_FACTOR.toFixed(3),
    streak: s.streak,
    cooldown: s.cooldown,
    fails: s.fails,
    blocked: s.blocked,
    lastReason: s.lastReason,
    trials: s.trials,
    reverts: s.reverts,
    limits: { ...L },
  });

  return {
    get active() { return s.active; },
    get ratio() { return s.active ? 1 + BOOST_STEP : 1; },
    info,

    /** A preset change starts from a clean slate. */
    reset() {
      s.active = false;
      s.streak = 0;
      s.cooldown = 0;
      s.fails = 0;
      s.blocked = null;
      s.heapBase = null;
      s.lastReason = null;
      s.trials = 0;
      s.reverts = 0;
    },

    /**
     * Take the trial back. Context loss and repeated failures block further
     * trials for this preset; a plain governor level change does not.
     */
    revert(reason = 'manual', { block = true } = {}) {
      const was = s.active;
      s.active = false;
      s.streak = 0;
      if (was) {
        s.reverts += 1;
        s.lastReason = reason;
      }
      if (block) s.blocked = reason;
      return was;
    },

    /**
     * Observe one completed sample window.
     * @param {{ medianMs: number, slowMs: number, level?: number, heapMB?: number|null, canRaise?: boolean }} w
     * @returns {'wait'|'streak'|'trial'|'hold'|'cooldown'|'blocked'|'revert:slow'|'revert:memory'|'revert:level'}
     */
    observe({ medianMs, slowMs, level = 0, heapMB = null, canRaise = true } = {}) {
      if (!(medianMs >= 0) || !(slowMs >= 0)) return 'wait';

      // A trial that grows the JS heap by more than the budget is not free
      // sharpness: take it back and stop trying this session.
      if (s.active && heapMB !== null && s.heapBase !== null
        && heapMB - s.heapBase > L.memoryGrowthMB) {
        s.active = false;
        s.reverts += 1;
        s.fails += 1;
        s.streak = 0;
        s.cooldown = L.cooldown;
        s.lastReason = 'memory';
        s.blocked = 'memory';
        return 'revert:memory';
      }

      // The main governor needed a lower level: the trial no longer applies.
      if (s.active && level > 0) {
        s.active = false;
        s.reverts += 1;
        s.streak = 0;
        s.cooldown = L.cooldown;
        s.lastReason = 'level';
        return 'revert:level';
      }

      if (s.active) {
        // A slow median or a bad slowest-5% tail takes the increase back.
        if (medianMs > L.lowerMedianMs || slowMs > L.lowerSlowMs) {
          s.active = false;
          s.reverts += 1;
          s.fails += 1;
          s.streak = 0;
          s.cooldown = L.cooldown;
          s.lastReason = 'slow';
          if (s.fails >= L.maxFails) s.blocked = 'slow';
          return 'revert:slow';
        }
        s.streak = 0;
        return 'hold';
      }

      if (s.cooldown > 0) {
        s.cooldown -= 1;
        return 'cooldown';
      }
      if (s.blocked) {
        s.streak = 0;
        return 'blocked';
      }
      if (level !== 0 || !canRaise) {
        s.streak = 0;
        return 'wait';
      }
      if (medianMs <= L.raiseMedianMs && slowMs <= L.raiseSlowMs) {
        s.streak += 1;
        if (s.streak >= L.streak) {
          s.active = true;
          s.trials += 1;
          s.streak = 0;
          s.heapBase = heapMB === null ? null : heapMB;
          s.lastReason = 'trial';
          return 'trial';
        }
        return 'streak';
      }
      s.streak = 0;
      return 'wait';
    },
  };
}
