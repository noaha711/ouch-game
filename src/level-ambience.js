// Ambience belongs to the place, not to the game. The street is tyres, sirens and
// a dog two blocks over; the water park is pools, slides and a crowd that will
// not stay dry. Every level names its bed here, and a level with no entry gets no
// bed at all rather than quietly borrowing the sound of the last one.
import { LEVELS } from './menu.js';

/**
 * The two hand-written beds are 'street' and 'park': they are tuned by ear in
 * audio.js against their own level and must stay exactly as they are.
 *
 * A level added later uses kind 'custom' and brings its own spec, so its
 * ambience is written once, next to the level it belongs to:
 *
 *   cityroof: {
 *     kind: 'custom',
 *     name: 'cityroof',
 *     layers: [
 *       { type: 'bandpass', freq: 900, q: 0.7, gain: 0.02, lfoHz: 0.09, depth: 0.008, panHz: 0.05 },
 *       { type: 'lowpass', freq: 300, q: 0.6, gain: 0.05, lfoHz: 0.04, depth: 0.02 },
 *     ],
 *     events: [['wind', 10], ['chatter', 8], ['drop', 4, 'crate'], ['whoosh', 3]],
 *     gap: [1800, 4200],   // ms between events
 *     firstMs: 900,        // the first one, before the layers have settled in
 *   }
 *
 * `events` is [voice, weight, argument] and the voices are the shared palette in
 * audio.js: chatter, adults, kid, giggle, cheer, gasp, laugh, clap, shout, sigh,
 * whistle, slide, splash, fountain, whoosh, drop. Weights set the mix for this
 * level, so two levels can use the same voices and still sound like different
 * places.
 */
export const LEVEL_BEDS = {
  downtown: { kind: 'street' },
  waterpark: { kind: 'park' },

  /*
   * OUCH! DAILY LAUNCH. Not outdoors: a fairground booth built inside a shed.
   * The wheel's motor hums under everything, the room has that dead padded air
   * of a hall, and the top layer is the PA hiss and ticket buzz. The crowd is
   * drawn from the shared voices and kept sparse — one shot every 24 hours
   * should not sound like a busy pier.
   */
  /*
   * OUCH! THEME PARK. A midway on a bright day: a wide crowd that never
   * resolves into words, the stalls' generators under it, the rides hissing at
   * the top, and the trees at the edge of the park. The events lean on children
   * and cheers, because that is what a family park sounds like.
   */
  themepark: {
    kind: 'custom',
    name: 'themepark',
    /*
     * Six layers, each at its own distance. The near crowd is the sound of the
     * people beside you; under it sits the wide body of the midway, then the
     * park's low wash, the children somewhere off the path, the PA hiss from the
     * poles, and the trees at the edge. Every layer breathes at a different rate
     * and drifts across the field at a different rate, so the park never settles
     * into a hum and never sounds like one speaker.
     */
    layers: [
      // the near crowd: voices close enough to hear as voices
      { type: 'bandpass', freq: 780, q: 0.6, gain: 0.03, lfoHz: 0.13, depth: 0.012, panHz: 0.05 },
      // the wide body of the midway, one step further out
      { type: 'bandpass', freq: 560, q: 0.45, gain: 0.032, lfoHz: 0.07, depth: 0.013, panHz: 0.03 },
      // the park itself: feet, compressors, the low wash a busy place makes
      { type: 'lowpass', freq: 220, q: 0.7, gain: 0.05, lfoHz: 0.045, depth: 0.016 },
      // children, off the path somewhere
      { type: 'bandpass', freq: 1700, q: 1.2, gain: 0.009, lfoHz: 0.19, depth: 0.005, panHz: 0.09 },
      // the PA poles and the ride brakes: a thin top that comes and goes
      { type: 'highpass', freq: 2700, q: 0.8, gain: 0.01, lfoHz: 0.11, depth: 0.004, panHz: 0.07 },
      // the trees and the open sky at the fence
      { type: 'bandpass', freq: 1300, q: 1.5, gain: 0.006, lfoHz: 0.028, depth: 0.003, panHz: 0.02 },
    ],
    /*
     * A family park, busy all day: children carry it, the crowd answers, the PA
     * calls a show, a barker sells a game, a bell says somebody won, and every
     * so often someone comes round a ride and shouts about it.
     */
    events: [
      ['chatter', 9], ['adults', 6], ['kid', 5], ['giggle', 5], ['kidlaugh', 5],
      ['cheer', 5], ['laugh', 4], ['clap', 3], ['shout', 3], ['sigh', 2],
      ['whistle', 1], ['whoosh', 2], ['announce', 3], ['ridescream', 3],
      ['hawker', 3], ['bell', 2],
    ],
    gap: [900, 2600],
    firstMs: 500,
  },

  daily: {
    kind: 'custom',
    name: 'daily',
    layers: [
      // the motor and the case lights
      { type: 'bandpass', freq: 240, q: 1.6, gain: 0.02, lfoHz: 0.07, depth: 0.006 },
      // the room: air moving around the rig, low and slow
      { type: 'lowpass', freq: 520, q: 0.6, gain: 0.042, lfoHz: 0.035, depth: 0.013, panHz: 0.02 },
      // the top: PA hiss and the buzz of the light boxes
      { type: 'highpass', freq: 3400, q: 0.7, gain: 0.011, lfoHz: 0.12, depth: 0.004 },
    ],
    // A booth, not a stadium: a handful of people waiting for one shot. The
    // crowd is sparse and mostly quiet, with a gasp when the wheel is hit and a
    // sigh from the back of the room.
    events: [
      ['chatter', 6], ['adults', 4], ['giggle', 3], ['cheer', 2], ['gasp', 2],
      ['laugh', 2], ['sigh', 3], ['shout', 1], ['whistle', 1], ['whoosh', 1],
    ],
    gap: [2600, 5400],
    firstMs: 1400,
  },
};

export function ambienceFor(levelId) {
  return LEVEL_BEDS[levelId] || null;
}

/** Level ids on the picker that would ship with no ambience of their own. */
export function levelsMissingBeds(levels = LEVELS) {
  // an announced level has no ambience to write yet
  return levels
    .filter((level) => level.comingSoon !== true)
    .filter((level) => !LEVEL_BEDS[level.id])
    .map((level) => level.id);
}
