// The runtime of the challenge collection: one run of one mini-game.
//
// The scoring itself lives in ./modes — one module per game, each registering a
// descriptor. This file owns the parts every game shares: the score, the medal
// bar, the "is the run over" logic, and the small dictionary of state the mode
// writes into. It is deliberately ignorant of which mode it is running, so a new
// mini-game never touches it.
//
// Nothing here imports Three.js or Rapier: the rules stay testable in Node.
import { getMode, launchWord, modeDetail, modeLabel, listModes, registerMode } from './modes/index.js';
import { TARGET_POINTS, RING_POINTS, baseState, num, clamp } from './modes/points.js';

export { TARGET_POINTS, RING_POINTS, modeLabel, launchWord, modeDetail, listModes, registerMode };

/** The four events every mode may receive, for documentation and validation. */
export const EVENTS = ['detonate', 'destroy', 'bump', 'target', 'checkpoint', 'ring', 'pad', 'bounce', 'distance'];

/** A run for a def that predates the mode system: it scores nothing itself. */
function inertRun(ctx) {
  return {
    throwEnd: () => ({ pins: 0, closed: true, runOver: false, frame: 1, text: '', nextFrame: false }),
    progress: () => `${num(ctx.st.score)} PTS`,
    extra: () => '',
    lines: () => [],
  };
}

/**
 * One run of one mini-game. `def` is the challenge definition: mode, frames,
 * throw count, marker layout, medal ladder.
 */
export function createRun(def = {}) {
  const mode = getMode(def.mode);
  const st = { ...baseState(), ...(mode ? mode.state(def) : {}) };
  const ctx = {
    st,
    def,
    add(points) {
      st.score += Number(points) || 0;
    },
    note(text, tone = 'combo') {
      return { text, tone };
    },
  };
  const game = mode || inertRun(ctx);

  const run = {
    mode: def.mode || null,
    def,
    state: st,
    /** The world hooks of this mode, or null for a def without one. */
    world: (mode && mode.world) || null,

    /** A prop was knocked flat (bowling pins). */
    knocked(n = 1) {
      if (def.mode === 'pin') st.pinsThisThrow += n;
    },

    /** Live pin count for the strip, while the body is still rolling. */
    setPinsLive(n = 0) {
      if (def.mode === 'pin') st.pinsThisThrow = Math.max(0, Math.round(n));
    },

    throwStart(pinsDown = 0) {
      if (def.mode === 'pin') {
        st.pinsBefore = pinsDown;
        st.pinsThisThrow = 0;
      }
    },

    /**
     * One event from the world. Returns a short note for the HUD floater, or
     * null when it is not worth shouting about.
     */
    event(kind, data = {}) {
      if (st.finished) return null;
      return game.event(ctx, kind, data) || null;
    },

    /** The body came to rest (or the clock ran out). */
    throwEnd(info = {}) {
      return game.throwEnd(ctx, info);
    },

    /** The number the medal ladder is judged on. */
    value() {
      return Math.round(st.score * 10) / 10;
    },

    /** The extra line under the progress bar. */
    extra() {
      return game.extra(ctx) || '';
    },

    /** The big number in the strip. */
    progress() {
      return game.progress(ctx) || `${num(st.score)} PTS`;
    },

    /** Fill for the progress bar: how close the run is to the bronze medal. */
    fill() {
      const bronze = Number(def.medals && def.medals.bronze) || 1;
      return clamp(st.score / bronze, 0, 1);
    },

    /** What the medal card says under the score: the run's own little story. */
    lines() {
      return game.lines(ctx) || [];
    },
  };

  return run;
}
