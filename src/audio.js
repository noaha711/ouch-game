// Phase 14: sound design.
//
// Every sound is synthesised with the Web Audio API, so the game ships no audio
// files and there is nothing to license. The mixer gives each family its own bus
// (world sfx, ambience, UI) under a master volume and a limiter, and a small
// policy keeps the mix from piling up: a voice budget, per-sound cooldowns, and
// priority so a heavy impact is never buried by a dozen light ones.
//
// The sounds here are the vocabulary the game speaks in: launch, flight wind,
// body and object impacts by surface, breaking, vehicles, the city bed and UI.
//
// Since the audio overhaul the recordings in samples.js come first: where a real
// take is decoded it plays, and the synth below covers everything else (voices,
// stings, music, and the first moments of a cold start before the library lands).

import { createSampleBank } from './samples.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const nowMs = () =>
  typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
const rnd = (a, b) => a + Math.random() * (b - a);

/** The material a hit landed on, from the type of the thing that was hit. */
export function surfaceOf(type) {
  switch (type) {
    case 'crate':
    case 'table':
    case 'chair':
    case 'board':
    case 'cart':
    case 'foodcart':
    case 'trash':
    case 'bench':
    case 'stall':
      return 'wood';
    case 'barrel':
    case 'bin':
    case 'dumpster':
    case 'lamp':
    case 'sign':
    case 'fence':
    case 'pipes':
    case 'mixer':
    case 'hydrant':
    case 'scaffold':
    case 'wreckingBall':
    case 'newsbox':
    case 'mailbox':
    case 'meter':
    case 'billboard':
    case 'barrier':
    case 'ladder':
    case 'skimmer':
    case 'bucket':
      return 'metal';
    case 'window':
    case 'glass':
      return 'glass';
    case 'canopy':
    case 'awning':
    case 'parasol':
    case 'umbrella':
    // foam toys and rescue gear land with the same dull slap as a folded awning
    case 'noodle':
    case 'kickboard':
    case 'rescueCan':
    case 'rescueBoard':
    case 'towel':
    case 'volley':
      return 'cloth';
    case 'npc':
    case 'bystander':
    case 'biker':
    case 'dog':
    case 'cat':
      return 'flesh';
    case 'car':
    case 'truck':
    case 'bus':
    case 'taxi':
    case 'vehicle':
      return 'vehicle';
    case 'tree':
    case 'bush':
      return 'foliage';
    case 'planter':
      // a concrete pot with a shrub in it: stone first, leaves after
      return 'stone';
    default:
      return 'wood';
  }
}

/**
 * The mix policy: a voice budget plus cooldown gates.
 *
 * Voices are the building blocks (tones and noise bursts) currently sounding.
 * Low-priority sounds are dropped once the mix is busy; a heavy impact can
 * always get through, up to a hard ceiling. Gates stop the same sound being
 * retriggered faster than it can read: a slide along a wall must not become a
 * machine gun.
 */
/**
 * The reference levels the whole mix is balanced against, in one place so the
 * audit in test/mix.mjs checks the numbers the engine actually uses rather than
 * a copy of them. Beds additionally pass through a layer level; `bed` is what a
 * five-layer bed sums to, relative to one recording.
 */
/**
 * The menu band's mix.
 *
 * The recorded menu track arrives as a lo-fi master: mean about -12 dB with only
 * a 4 dB crest (so its transients are already flattened) and a spectrum that
 * falls away hard above a kilohertz - measured on the shipped file, 2 kHz sits
 * about 5 dB and 8 kHz about 10 dB under the bass. The drums, bass and guitars
 * are all in there; the guitars and the snare are just buried behind a wall of
 * low midrange, which is why the mix reads as a thump rather than a band.
 *
 * This chain is the mix it should have had: keep the weight down low, take the
 * mud out from above it, and put the presence and air back on top so the pick
 * attack and the snare sit in front. It lives on the menu bus, so the synth band
 * that answers when the recording is missing gets the same treatment - both
 * versions of the menu sound like the same group.
 *
 * `trim` is not a taste: the file peaks at 0 dBFS, so the boosts need headroom
 * going in and the makeup brings the level back to where it was.
 */
export const MUSIC_MASTER = {
  trim: 0.62,                                // -4.2 dB into the chain
  rumble: { freq: 30, q: 0.6 },              // sub-rumble out, before it eats headroom
  thump: { freq: 95, gain: 1.4 },            // kick body and bass fundamentals
  mud: { freq: 330, q: 1.0, gain: -3.2 },    // where the guitars and snare are buried
  bite: { freq: 2300, q: 0.85, gain: 5.6 },  // pick attack, snare crack
  air: { freq: 6200, gain: 4.6 },            // hats and cymbal wash
  glue: { threshold: -14, knee: 6, ratio: 2.0, attack: 0.012, release: 0.16 },
  makeup: 1.18,                              // level back up, clear of the limiter
};

export const MIX_REFERENCE = {
  buses: { sfx: 0.92, amb: 0.58, ui: 0.48 },
  bed: 0.6,
};

export function createMixPolicy({ limit = 24, now = nowMs } = {}) {
  let ends = []; // { end, tag } — tag lets the performance bus release its own voices
  const gates = new Map();

  // Voices are pushed in the order they start, not the order they finish: a
  // long sample can sit in front of a run of short ones. Filtering on the first
  // entry alone therefore left expired voices in the budget and refused every
  // new impact until that long voice was over. Check them all instead; the
  // budget is tiny, so the scan costs nothing.
  const prune = (t) => {
    if (ends.length) ends = ends.filter((e) => e.end >= t);
    return ends.length;
  };

  return {
    /** Is there room for a voice of this priority? Priority 0 ambience, 1 sfx,
     *  2 heavy sfx, 3 event stings. */
    allowVoice(duration = 0.25, priority = 1, tag = '') {
      const t = now();
      const active = prune(t);
      const cap = priority >= 2 ? limit * 1.6 : priority >= 1 ? limit : limit * 0.72;
      if (active >= cap) return false;
      ends.push({ end: t + Math.max(0.02, duration) * 1000, tag });
      return true;
    },

    /** Free the voice budget of one tag immediately (a cancelled performance). */
    release(tag = '') {
      if (!tag) return 0;
      const before = ends.length;
      ends = ends.filter((e) => e.tag !== tag);
      return before - ends.length;
    },

    /** True at most once per `ms` for this key. */
    gate(key, ms) {
      const t = now();
      const last = gates.get(key);
      if (last !== undefined && t - last < ms) return false;
      gates.set(key, t);
      return true;
    },

    active() {
      return prune(now());
    },

    reset() {
      ends = [];
      gates.clear();
    },
  };
}

/**
 * Every voice the roster can ask for. Each entry is a hand-built synth pattern:
 * original sound design, no samples, no licensed audio, no voice clips. Keeping
 * the names in one place lets the roster tests prove each flyer is mapped to a
 * deliberate profile rather than silently falling through to the default.
 */
export const CHARACTER_CUE_PROFILES = [
  'casual', 'machine', 'western', 'hero', 'snake', 'jungle', 'punk', 'sunny',
  'spooky', 'sea', 'reaper', 'drifter', 'fantasy', 'action', 'gritty', 'nurse',
  'bone', 'pirate', 'office', 'racing', 'cast', 'tourist', 'gothic', 'glamour', 'hex', 'spark',
  'wrench', 'tide', 'encore',
];

/* ---------------------------------------------------------- flying screams */

/**
 * A thrown body's scream is a voice, and a voice is three things: a buzzy
glottal source, a mouth that colours it, and a pitch that tells you whether the
person is having a good time. Every number below is original sound design — no
samples, no voice clips, nothing to license.
 *
 * The mouth is three bandpass filters sitting at the formants of a vowel. `ah`
is wide open; `ee` is a tight, bright squeal. Morphing from one to the other
across the shout is most of what makes a yell read as human.
 */
const VOWELS = {
  ah: [730, 1090, 2440],
  aa: [700, 1220, 2600],
  aw: [570, 840, 2410],
  ay: [660, 1720, 2410],
  ee: [270, 2290, 3010],
  eh: [530, 1840, 2480],
  ih: [390, 1990, 2550],
  oh: [570, 840, 2410],
  oo: [300, 870, 2240],
  uh: [640, 1190, 2390],
};

/**
 * One scream per flyer. They all share the same engine, so they stay in the same
 * family, but each is shaped to the character: the reaper grinds, the drifter
 * yodels, the tourist's is a slide whistle, nine-to-five cuts himself off.
 *
 *   base     the pitch of the voice at rest, Hz
 *   curve    the pitch shape across the shout, as multipliers of base
 *   vowel    [start, end] of the mouth shape
 *   vib      [rate Hz, depth as a fraction of base]
 *   rough    growl, 0-1      breath  air in the throat, 0-1
 *   formant  head size, 1 is an adult; smaller is bigger
 *   laugh    amplitude pulses per second, 0 for a straight scream
 *   echo     a throw of the shout back off the buildings, 0-1
 */
export const SCREAMS = {
  // NOAH: caught mid-thought, then decides he is having a good time
  casual: {
    note: 'a flat little whoa-oh that turns into a nervous laugh',
    base: 168, dur: 0.92, gain: 0.5, curve: [0.94, 1.0, 1.07, 1.02, 0.96, 0.9],
    vowel: ['oh', 'ah'], vib: [4.4, 0.025], rough: 0.1, breath: 0.32, formant: 1.06, q: 8, laugh: 5.2,
  },
  // CHROME REAPER: a machine finding out it can shout
  reaper: {
    note: 'a grinding metal bellow with a servo wobble',
    base: 96, dur: 1.15, gain: 0.44, curve: [0.92, 1.06, 1.14, 1.08, 0.98, 0.9],
    vowel: ['aw', 'ih'], vib: [13, 0.05], rough: 0.52, breath: 0.18, formant: 0.78, q: 14,
    wave: 'square', bright: 0.5,
  },
  // DUSTY DRIFTER: the yodel breaks on the way up
  drifter: {
    note: 'a yee-haw with a yodel break in the middle',
    base: 196, dur: 0.98, gain: 0.5, curve: [0.9, 1.3, 1.18, 1.34, 1.26, 1.0],
    vowel: ['ah', 'ee'], vib: [5.6, 0.05], rough: 0.18, breath: 0.2, formant: 1.02, q: 9, laugh: 6.2,
  },
  // EMERALD ACE: a chest-out battle cry, held for the crowd
  fantasy: {
    note: 'a heroic huzzah from the chest, held for the crowd',
    base: 132, dur: 1.22, gain: 0.55, curve: [0.92, 1.05, 1.12, 1.18, 1.2, 1.12],
    vowel: ['ah', 'oh'], vib: [5.0, 0.035], rough: 0.08, breath: 0.18, formant: 0.92, q: 8,
  },
  // VIPER VALE: one sharp bark, then the whoop under control
  action: {
    note: 'a short bark that opens into a controlled whoop',
    base: 236, dur: 0.8, gain: 0.5, curve: [1.0, 1.32, 1.2, 1.36, 1.4, 1.05],
    vowel: ['eh', 'oo'], vib: [6.4, 0.04], rough: 0.16, breath: 0.26, formant: 1.04, q: 10,
  },
  // JUNGLE JINX: an animal ululation, all wobble
  jungle: {
    note: 'a wild wavering ululation',
    base: 300, dur: 1.12, gain: 0.46, curve: [0.96, 1.2, 1.1, 1.28, 1.12, 1.34],
    vowel: ['ee', 'ah'], vib: [9.5, 0.075], rough: 0.3, breath: 0.3, formant: 1.16, q: 11, laugh: 7.5,
  },
  // JACK CRASH: gravel and bad decisions
  gritty: {
    note: 'a gravel roar that starts in the boots',
    base: 118, dur: 1.05, gain: 0.55, curve: [0.94, 1.06, 1.1, 1.04, 0.96, 0.9],
    vowel: ['aw', 'uh'], vib: [4.0, 0.03], rough: 0.62, breath: 0.4, formant: 0.85, q: 7, bright: 0.35,
  },
  // RIOT REX: sneering the whole way down
  punk: {
    note: 'a sneer that is halfway to a laugh',
    base: 205, dur: 0.88, gain: 0.48, curve: [1.1, 1.28, 1.18, 1.3, 1.16, 0.95],
    vowel: ['eh', 'ih'], vib: [7.2, 0.06], rough: 0.45, breath: 0.22, formant: 1.08, q: 12,
    wave: 'square', bright: 0.45,
  },
  // CRASH NURSE: bright, delighted, absolutely unprofessional
  nurse: {
    note: 'a bright wheee, delighted and unprofessional',
    base: 286, dur: 1.0, gain: 0.46, curve: [0.9, 1.24, 1.36, 1.3, 1.2, 1.1],
    vowel: ['ee', 'ah'], vib: [5.8, 0.04], rough: 0.06, breath: 0.24, formant: 1.12, q: 9,
  },
  // MIDNIGHT MERCY: a long breathy one, more sigh than scream
  gothic: {
    note: 'a long breathy moan-whoop, more sigh than scream',
    base: 148, dur: 1.25, gain: 0.46, curve: [0.88, 1.02, 1.1, 1.06, 0.98, 0.86],
    vowel: ['oo', 'ah'], vib: [3.6, 0.02], rough: 0.12, breath: 0.55, formant: 0.9, q: 6,
  },
  // MARISOL VEGA: a warm, amused red-carpet whoop
  glamour: {
    note: 'a warm bright whoop that curls into an amused laugh',
    base: 218, dur: 0.95, gain: 0.46, curve: [0.95, 1.04, 1.12, 1.08, 1.0, 0.94],
    vowel: ['ah', 'oh'], vib: [5.0, 0.03], rough: 0.14, breath: 0.26, formant: 1.12, q: 8, laugh: 5.8,
  },
  // VESPER HEX: a low, dry, deadpan stage voice that stays almost flat
  hex: {
    note: 'a low dry oh that stays almost flat, with a little theatrical resonance',
    base: 158, dur: 0.95, gain: 0.44, curve: [0.94, 1.0, 1.05, 1.02, 0.97, 0.92],
    vowel: ['oh', 'ah'], vib: [3.8, 0.018], rough: 0.16, breath: 0.38, formant: 0.98, q: 9, bright: 0.15,
  },
  // SIMONE SPARKS: a bright, high arena-cheer whoop with a competitive edge
  spark: {
    note: 'a high bright cheer whoop that pops up and punches the last note',
    base: 268, dur: 0.9, gain: 0.46, curve: [0.96, 1.08, 1.22, 1.30, 1.12, 0.98],
    vowel: ['eh', 'ee'], vib: [5.6, 0.025], rough: 0.10, breath: 0.22, formant: 1.2, q: 9, bright: 0.35,
  },
  // ZINA TORQUE: a cocky two-beat whoop with a little metal rattle
  wrench: {
    note: 'a cocky garage whoop with a bright metallic edge',
    base: 224, dur: 0.88, gain: 0.46, curve: [1.02, 1.18, 1.30, 1.14, 1.22, 0.98],
    vowel: ['eh', 'ah'], vib: [6.8, 0.045], rough: 0.2, breath: 0.24, formant: 1.08, q: 9, bright: 0.4,
  },
  // INÊS MARÉ: a clear open-air whoop that rises like a dive
  tide: {
    note: 'a clear open-air whoop that rises like a dive and falls away',
    base: 244, dur: 1.14, gain: 0.44, curve: [0.94, 1.12, 1.28, 1.20, 1.32, 1.02],
    vowel: ['ah', 'ee'], vib: [7.4, 0.06], rough: 0.12, breath: 0.34, formant: 1.14, q: 10, echo: 0.25,
  },
  // RUBY ENCORE: a stage-bright note with a laugh on the end
  encore: {
    note: 'a stage-bright held note that curls into a delighted laugh',
    base: 196, dur: 1.2, gain: 0.5, curve: [1.0, 1.12, 1.26, 1.36, 1.24, 1.18],
    vowel: ['oh', 'ah'], vib: [5.2, 0.05], rough: 0.14, breath: 0.2, formant: 1.02, q: 8, laugh: 4.8, echo: 0.15,
  },
  // BONEHEAD: hollow, rattling, delighted
  bone: {
    note: 'a hollow rattling laugh with no lungs behind it',
    base: 214, dur: 0.98, gain: 0.44, curve: [1.02, 1.16, 1.1, 1.2, 1.08, 0.96],
    vowel: ['eh', 'ee'], vib: [6.0, 0.03], rough: 0.35, breath: 0.42, formant: 1.08, q: 16, laugh: 8.4,
  },
  // CAPTAIN CATASTROPHE: rolling, growly, pleased with himself
  pirate: {
    note: 'a rolling yarr that enjoys its own echo',
    base: 142, dur: 1.15, gain: 0.52, curve: [0.92, 1.16, 1.24, 1.18, 1.06, 0.92],
    vowel: ['ah', 'oo'], vib: [4.2, 0.055], rough: 0.5, breath: 0.3, formant: 0.88, q: 9, bright: 0.3,
  },
  // NINE TO FIVE: cuts himself off before anyone hears
  office: {
    note: 'a restrained oh-no that cuts itself off',
    base: 176, dur: 0.62, gain: 0.38, curve: [0.98, 1.06, 1.08, 0.96, 0.86, 0.8],
    vowel: ['uh', 'ah'], vib: [5.2, 0.012], rough: 0.06, breath: 0.36, formant: 1.02, q: 8,
  },
  // THROTTLE: a gear change in the middle of a shout
  racing: {
    note: 'a shout that changes gear halfway',
    base: 168, dur: 0.95, gain: 0.5, curve: [1.0, 1.34, 1.2, 1.44, 1.3, 1.1],
    vowel: ['oh', 'ee'], vib: [8.4, 0.05], rough: 0.32, breath: 0.24, formant: 1.0, q: 10, laugh: 9,
    wave: 'square', bright: 0.55,
  },
  // CASTAWAY: alone out here, and the buildings answer
  cast: {
    note: 'a lone shout that the street throws back',
    base: 208, dur: 1.02, gain: 0.5, curve: [0.95, 1.14, 1.18, 1.1, 0.98, 0.9],
    vowel: ['ay', 'ah'], vib: [4.8, 0.03], rough: 0.14, breath: 0.26, formant: 1.0, q: 9, echo: 0.32, echoDelay: 0.19,
  },
  // VACATION DISASTER: a slide whistle with a person attached
  tourist: {
    note: 'a slide-whistle wheee with a person attached',
    base: 330, dur: 0.92, gain: 0.42, curve: [0.86, 1.4, 1.24, 1.5, 1.3, 1.15],
    vowel: ['ee', 'ih'], vib: [6.8, 0.03], rough: 0.04, breath: 0.34, formant: 1.2, q: 13,
  },
};

/**
 * The recorded pool each gender draws its launch scream from. Every take in the
 * female pool is a woman and every take in the male pool is a man (samples.js
 * tags each take), so a flyer is never handed the other sex's voice.
 */
const SCREAM_TAKES = { female: 'voice:scream', male: 'voice:yell' };

/** Piecewise-linear lookup through a shape table, u in 0..1. */
function shapeAt(list, u) {
  if (!list || !list.length) return 1;
  if (list.length === 1) return list[0];
  const x = Math.max(0, Math.min(1, u)) * (list.length - 1);
  const i = Math.min(list.length - 2, Math.floor(x));
  return list[i] + (list[i + 1] - list[i]) * (x - i);
}

export function createAudio() {
  let ctx = null;
  let master = null;
  let limiter = null;
  let clipper = null;
  let sfxBus = null;
  let perfBus = null;
  let ambBus = null;
  let parkRoom = null;
  let parkWet = null;
  let uiBus = null;
  let noiseBuf = null;
  let volume = 0.85;
  let muted = false;
  let ambientOn = false;
  let ambientTimer = 0;
  let ambientNodes = [];
  let ambientDuck = 1;
  let menuMode = false;
  let ambientDuckTimer = 0;
  let flight = null;
  let flightLevel = 0;
  let wind = null;            // the recorded flight bed, when it has decoded
  let lastVoice = null;       // the profile of the flyer currently in the sling
  let lastGender = null;      // ...and which recorded pool their voice comes from
  let tensionStep = 0;        // how far into the pull the tension creaks have gone
  let lastHeavy = -1e9;
  let lastLungeVoice = -1e9;   // the last time an Ouch made the body complain
  let cuePending = false;
  let cueBus = null;
  let musicBus = null;
  let musicGtr = null;
  let musicVolume = 0.55;
  let musicOn = false;
  let musicTimer = 0;
  let musicNext = 0;
  let musicStep = 0;
  let menuTrack = null;       // the recorded menu track, streaming when it can
  let menuTrackCount = 0;     // how many menu players were ever made (must stay 1)
  let menuTrackHeld = false;  // the song was stopped for a level and must start over
  let liftBus = null;
  let liftTimer = 0;
  let liftNext = 0;
  let liftStep = 0;
  let liftOn = false;
  let parkBus = null;
  let parkMusicOn = false;
  let parkMusicTimer = 0;
  let parkNext = 0;
  let parkStep = 0;
  let dailyBus = null;
  let dailyMusicOn = false;
  let dailyEl = null;
  let dailyFallback = false;
  const mix = createMixPolicy({ limit: 24 });
  let runningFns = [];
  let bank = null;            // the recorded library (samples.js)
  let streetLoop = null;      // the city traffic bed, when it is playing
  let poolLoop = null;        // the pool bed, when it is playing

  const LINES = ['Ouch!', 'Watch it!', 'Hey!', 'What is your problem!', 'My back!', 'Are you crazy?'];

  /* -------------------------------------------------------------- engine */

  function makeNoise(c) {
    const len = Math.floor(c.sampleRate * 2);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.5;
    }
    return buf;
  }

  /** iOS plays Web Audio through the "ambient" session by default, which the
   *  ring/silent switch mutes. "playback" makes the game actually audible. The
   *  call can be refused before the page has been touched, so it is retried on
   *  every unlock, not just when the context is first built. */
  function usePlaybackSession() {
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch (e) { /* older Safari */ }
  }

  /**
   * The safety curve: unity up to 0.62 (-4.2 dBFS), then a tanh shoulder that
   * flattens to 0.98 and never past it. Values above 1 are clamped by the shaper
   * itself, so nothing in the graph can reach full scale.
   */
  function softClipCurve(points = 4096) {
    const curve = new Float32Array(points);
    const knee = 0.62;
    const ceiling = 0.98;
    for (let i = 0; i < points; i += 1) {
      const x = (i / (points - 1)) * 2 - 1;
      const a = Math.abs(x);
      const y = a <= knee ? a : knee + (ceiling - knee) * Math.tanh((a - knee) / (ceiling - knee));
      curve[i] = Math.sign(x) * Math.min(ceiling, y);
    }
    return curve;
  }

  function ensure() {
    if (ctx) return ctx;
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    usePlaybackSession();
    ctx = new AC();

    // master volume -> limiter -> soft clipper -> speakers. The compressor does
    // the musical work; the clipper is the guarantee. A measured stress test
    // (three over-driven tones, 2.7x full scale) still reached 1.08 through the
    // compressor alone, so the last stage bends anything past -4 dBFS instead of
    // letting it leave the graph. Below that it is bit-for-bit a straight wire.
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.22;
    clipper = ctx.createWaveShaper();
    clipper.curve = softClipCurve();
    clipper.oversample = '4x';
    master.connect(limiter);
    limiter.connect(clipper);
    clipper.connect(ctx.destination);

    // one bus per family, balanced against each other, never the raw output
    sfxBus = ctx.createGain();
    sfxBus.gain.value = MIX_REFERENCE.buses.sfx;
    sfxBus.connect(master);
    ambBus = ctx.createGain();
    ambBus.gain.value = 0.0001;
    ambBus.connect(master);
    // the park's own room: an open-air tail made here, sample by sample, so the
    // crowd and the rides sit in a place with walls far away and nothing is
    // licensed. It is a send, so the dry mix keeps its clarity.
    if (ctx.createConvolver) {
      parkRoom = ctx.createConvolver();
      parkRoom.buffer = parkImpulse();
      parkWet = ctx.createGain();
      parkWet.gain.value = 0.3;
      ambBus.connect(parkWet);
      parkWet.connect(parkRoom);
      parkRoom.connect(master);
    }
    // the bus level is only ever written by updateAmbienceGain, so a menu opened
    // before the first sound still gets the menu's reduced street level
    updateAmbienceGain();
    uiBus = ctx.createGain();
    uiBus.gain.value = MIX_REFERENCE.buses.ui;
    uiBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.gain.value = musicOn ? musicLevel() : 0.0001;
    // the menu band goes through its own mix before the master: weight, no mud,
    // presence and air, then a gentle glue so the kick and the bass lock together
    // instead of fighting (see MUSIC_MASTER for why each band is where it is)
    const mTrim = ctx.createGain();
    mTrim.gain.value = MUSIC_MASTER.trim;
    const mRumble = ctx.createBiquadFilter();
    mRumble.type = 'highpass';
    mRumble.frequency.value = MUSIC_MASTER.rumble.freq;
    mRumble.Q.value = MUSIC_MASTER.rumble.q;
    const mThump = ctx.createBiquadFilter();
    mThump.type = 'lowshelf';
    mThump.frequency.value = MUSIC_MASTER.thump.freq;
    mThump.gain.value = MUSIC_MASTER.thump.gain;
    const mMud = ctx.createBiquadFilter();
    mMud.type = 'peaking';
    mMud.frequency.value = MUSIC_MASTER.mud.freq;
    mMud.Q.value = MUSIC_MASTER.mud.q;
    mMud.gain.value = MUSIC_MASTER.mud.gain;
    const mBite = ctx.createBiquadFilter();
    mBite.type = 'peaking';
    mBite.frequency.value = MUSIC_MASTER.bite.freq;
    mBite.Q.value = MUSIC_MASTER.bite.q;
    mBite.gain.value = MUSIC_MASTER.bite.gain;
    const mAir = ctx.createBiquadFilter();
    mAir.type = 'highshelf';
    mAir.frequency.value = MUSIC_MASTER.air.freq;
    mAir.gain.value = MUSIC_MASTER.air.gain;
    const mGlue = ctx.createDynamicsCompressor();
    mGlue.threshold.value = MUSIC_MASTER.glue.threshold;
    mGlue.knee.value = MUSIC_MASTER.glue.knee;
    mGlue.ratio.value = MUSIC_MASTER.glue.ratio;
    mGlue.attack.value = MUSIC_MASTER.glue.attack;
    mGlue.release.value = MUSIC_MASTER.glue.release;
    const mMakeup = ctx.createGain();
    mMakeup.gain.value = MUSIC_MASTER.makeup;
    musicBus.connect(mTrim);
    mTrim.connect(mRumble);
    mRumble.connect(mThump);
    mThump.connect(mMud);
    mMud.connect(mBite);
    mBite.connect(mAir);
    mAir.connect(mGlue);
    mGlue.connect(mMakeup);
    mMakeup.connect(master);

    // the water park's own speakers, up on the flume tower: a narrower band than
    // the menu track and a little further away, so the pool stays in front
    parkBus = ctx.createGain();
    parkBus.gain.value = 0.0001;
    const parkHi = ctx.createBiquadFilter();
    parkHi.type = 'highpass';
    parkHi.frequency.value = 150;
    const parkLo = ctx.createBiquadFilter();
    parkLo.type = 'lowpass';
    parkLo.frequency.value = 4600;
    parkBus.connect(parkHi);
    parkHi.connect(parkLo);
    parkLo.connect(master);

    // the daily launch's own speakers: a recorded carnival track on its own
    // bus, so the music slider and the mute switch own it like the radio.
    dailyBus = ctx.createGain();
    dailyBus.gain.value = 0.0001;
    dailyBus.connect(master);

    // the lift music comes out of a little ceiling speaker, so the whole bus
    // runs through a narrow band before the master
    liftBus = ctx.createGain();
    liftBus.gain.value = 0.0001;
    const hiPass = ctx.createBiquadFilter();
    hiPass.type = 'highpass';
    hiPass.frequency.value = 170;
    const loPass = ctx.createBiquadFilter();
    loPass.type = 'lowpass';
    loPass.frequency.value = 3400;
    liftBus.connect(hiPass);
    hiPass.connect(loPass);
    loPass.connect(master);

    noiseBuf = makeNoise(ctx);

    // the recorded library: fetched and decoded in the background, impacts
    // first. Nothing waits for it - until a take is ready the synth answers, so
    // a cold start on a slow connection still makes every sound it should.
    bank = createSampleBank({ ctx, busOf, allow: (dur, priority) => mix.allowVoice(dur, priority) });
    bank.load();

    // the browser can take the graph away again (a phone call, the app going to
    // the background, iOS interrupting the session). Whatever was waiting to
    // sound starts the moment it is allowed to run, with no second tap.
    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', () => { flushRunning(); });
    }
    return ctx;
  }

  function busOf(name) {
    if (name === 'amb') return ambBus;
    if (name === 'ui') return uiBus;
    if (name === 'music') return musicBus;
    return sfxBus;
  }

  function applyMaster() {
    if (!master || !ctx) return;
    master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
  }

  /** Everything that was asked for while the browser was holding audio back:
   *  the menu or lift track, and any listener waiting for the mix to run. */
  function flushRunning() {
    if (!ctx || ctx.state !== 'running') return false;
    if (musicOn) startMusic();
    if (liftOn) startLiftMusic();
    if (parkMusicOn) startParkMusic();
    if (dailyMusicOn) startDailyMusic();
    const waiting = runningFns;
    runningFns = [];
    for (const fn of waiting) {
      try { fn(); } catch (e) { /* a listener must never break the mix */ }
    }
    return true;
  }

  /** Build the output chain now instead of at the first tap, and let it run if
   *  the browser already trusts this page (a returning visitor, an installed
   *  app). Returns true when sound is already audible. */
  function prime() {
    ensure();
    return flushRunning();
  }

  /** True when the graph is audible right now. */
  function running() {
    return !!(ctx && ctx.state === 'running');
  }

  /** Run `cb` as soon as the mix is allowed to run (immediately, if it already
   *  is). Ambience lives outside this module, so it waits on this. */
  function onRunning(cb) {
    if (typeof cb !== 'function') return;
    if (running()) {
      try { cb(); } catch (e) { /* ignore */ }
      return;
    }
    runningFns.push(cb);
  }

  /** A gesture: ask the browser to let the graph run. Called from every kind of
   *  input, because a touch is not the only thing that counts — a key press, a
   *  click or a wheel unlocks it just as well. */
  function resume() {
    ensure();
    if (!ctx) return false;
    usePlaybackSession();
    if (ctx.state !== 'running') {
      const pending = ctx.resume();
      // still locked: the next gesture tries again, quietly
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    }
    if (cuePending && ctx.state === 'running') {
      cuePending = false;
      window.setTimeout(() => { if (ctx && ctx.state === 'running') playCue(); }, 80);
    }
    flushRunning();
    return true;
  }

  function setVolume(v) {
    volume = clamp01(Number(v) || 0);
    // A voice already speaking cannot be lowered by the master gain: stop it
    // when the slider reaches silence.
    if (volume <= 0.001) {
      stopPerformanceCue();
      cancelSpeech();
    }
    if (!ctx) return;
    applyMaster();
  }

  function setMusicVolume(v) {
    musicVolume = clamp01(Number(v) || 0);
    if (!ctx) return;
    if (musicBus) musicBus.gain.setTargetAtTime(musicOn ? musicLevel() : 0.0001, ctx.currentTime, 0.05);
    if (liftBus) liftBus.gain.setTargetAtTime(liftOn ? musicLevel() * 0.85 : 0.0001, ctx.currentTime, 0.05);
    if (parkBus) parkBus.gain.setTargetAtTime(parkMusicOn ? musicLevel() * 0.7 : 0.0001, ctx.currentTime, 0.05);
    if (dailyBus) dailyBus.gain.setTargetAtTime(dailyMusicOn ? musicLevel() * 0.7 : 0.0001, ctx.currentTime, 0.05);
  }

  function setMuted(on) {
    muted = !!on;
    if (muted) stopPerformanceCue();
    // speech lives outside Web Audio, so the mute switch cancels it here too
    if (muted) cancelSpeech();
    if (!ctx) return;
    applyMaster();
  }

  /** A short, dark, decorrelated tail: 1.6 s of noise under a decay. Built in
   *  code, so the park has a room without shipping a recording of one. */
  function parkImpulse(seconds = 1.6) {
    const rate = ctx.sampleRate || 44100;
    const len = Math.max(256, Math.floor(rate * seconds));
    const buf = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c += 1) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i += 1) {
        const u = i / len;
        const env = Math.pow(1 - u, 2.6) * (u < 0.003 ? u / 0.003 : 1);
        d[i] = (Math.random() * 2 - 1) * env * (c ? 0.95 : 1);
      }
    }
    return buf;
  }

  function out(node, pan = 0, bus = 'sfx') {
    const dest = bus && typeof bus === 'object' ? bus : busOf(bus);
    if (!dest) return;
    if (pan && ctx && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      p.connect(dest);
      return;
    }
    node.connect(dest);
  }

  /** One voice check for the whole tone. Returns false when the mix is full. */
  function room(dur, priority, tag = '') {
    return mix.allowVoice(dur, priority, tag);
  }

  function tone({
    freq, to = null, type = 'sine', dur = 0.2, gain = 0.2, when = 0, pan = 0,
    curve = 0.008, cutoff = 0, bus = 'sfx', priority = 1, tag = '',
  }) {
    // a suspended graph (the browser has not been touched yet, or the tab is
    // in the background) would bank this voice up and fire it all at once on
    // the unlock, so it is dropped instead
    if (!ctx || ctx.state !== 'running' || !room(dur + when, priority, tag)) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + curve);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    if (cutoff) {
      // a low-passed horn sounds far away; open it up and it is right beside you
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cutoff;
      f.Q.value = 0.6;
      g.connect(f);
      out(f, pan, bus);
    } else {
      out(g, pan, bus);
    }
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
    // Safari keeps a node graph alive until every node is disconnected, not just
    // until the source stops. Let the whole branch go when the voice ends, or a
    // long session on a phone collects one dead branch per sound.
    osc.onended = () => {
      try { osc.disconnect(); } catch (e) { /* already gone */ }
      try { g.disconnect(); } catch (e) { /* already gone */ }
    };
  }

  function noise({
    dur = 0.15, gain = 0.3, freq = 800, to = null, type = 'lowpass', when = 0, q = 1,
    pan = 0, attack = 0.002, bus = 'sfx', priority = 1, tag = '',
  }) {
    if (!ctx || ctx.state !== 'running' || !room(dur + when, priority, tag)) return;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(60, to), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    out(g, pan, bus);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
    src.onended = () => {
      try { src.disconnect(); } catch (e) { /* already gone */ }
      try { f.disconnect(); } catch (e) { /* already gone */ }
      try { g.disconnect(); } catch (e) { /* already gone */ }
    };
  }

  /** Pull the city back for a beat so a big hit lands in front of it. */
  function duck(level = 0.55, ms = 420) {
    ambientDuck = level;
    updateAmbienceGain();
    clearTimeout(ambientDuckTimer);
    ambientDuckTimer = setTimeout(() => {
      ambientDuck = 1;
      updateAmbienceGain();
    }, ms);
  }

  /**
   * The one place the ambience bus level is written. It has to come from
   * MIX_REFERENCE: hard-coding it here meant the first duck after a big hit threw
   * the bus back to the old level and undid the rebalance.
   */
  function updateAmbienceGain() {
    if (!ambBus || !ctx) return;
    const g = MIX_REFERENCE.buses.amb * ambientDuck * (1 - 0.28 * flightLevel) * (menuMode ? 0.5 : 1);
    ambBus.gain.setTargetAtTime(g, ctx.currentTime, 0.12);
  }

  /** Menus keep the street audible but well behind the music and the clicks. */
  function setMenuMode(on) {
    menuMode = !!on;
    updateAmbienceGain();
  }

  /* -------------------------------------------------------------- voices */

  function woodThud(k = 1) {
    noise({ dur: 0.09, gain: 0.34 * k, freq: 1100, to: 220 });
    tone({ freq: 165, to: 70, dur: 0.16, gain: 0.28 * k, type: 'triangle' });
  }

  function metalBoing(k = 1) {
    tone({ freq: 320, to: 120, dur: 0.34, gain: 0.2 * k, type: 'square' });
    tone({ freq: 660, to: 520, dur: 0.28, gain: 0.08 * k, type: 'triangle', when: 0.02 });
    noise({ dur: 0.12, gain: 0.14 * k, freq: 2400, to: 600, type: 'bandpass', q: 2 });
  }

  function clang(partials, dur = 0.5, k = 1) {
    partials.forEach((f, i) => {
      tone({ freq: f * rnd(0.97, 1.03), dur: dur - i * 0.05, gain: (0.1 / (i * 0.5 + 1)) * k, type: 'triangle', when: i * 0.012 });
    });
    noise({ dur: 0.1, gain: 0.2 * k, freq: 1800, to: 400, type: 'bandpass', q: 1.5 });
  }

  function twang(k = 1) {
    tone({ freq: 1180, to: 900, dur: 0.5, gain: 0.12 * k, type: 'triangle' });
    tone({ freq: 1560, to: 1200, dur: 0.42, gain: 0.06 * k, type: 'sine' });
    noise({ dur: 0.06, gain: 0.12 * k, freq: 3000, to: 900, type: 'bandpass', q: 3 });
  }

  function clatter(k = 1) {
    for (let i = 0; i < 4; i += 1) {
      noise({ dur: 0.06, gain: (0.2 - i * 0.03) * k, freq: 2200 - i * 200, to: 700, type: 'bandpass', when: i * 0.055, q: 2 });
      tone({ freq: 380 + i * 90, to: 240, dur: 0.08, gain: 0.1 * k, type: 'square', when: i * 0.055 });
    }
  }

  function cloth(k = 1) {
    noise({ dur: 0.22, gain: 0.2 * k, freq: 900, to: 300, type: 'bandpass', q: 0.8 });
  }

  function boing(k = 1) {
    tone({ freq: 240, to: 620, dur: 0.22, gain: 0.2 * k, type: 'sine' });
    tone({ freq: 620, to: 260, dur: 0.2, gain: 0.12 * k, type: 'sine', when: 0.1 });
  }

  function glassTinkle(k = 1) {
    for (let i = 0; i < 4; i += 1) {
      tone({ freq: 2600 + i * 520 + rnd(-90, 90), dur: 0.22 + i * 0.05, gain: 0.035 * k, type: 'sine', when: i * 0.018, priority: 2 });
    }
    noise({ dur: 0.16, gain: 0.12 * k, freq: 4200, to: 1800, type: 'highpass', priority: 2 });
  }

  function carAlarm() {
    // two-tone alarm, the classic "wee-woo" of a bumped car
    for (let i = 0; i < 9; i += 1) {
      tone({
        freq: i % 2 ? 620 : 890,
        dur: 0.17,
        gain: 0.075,
        type: 'square',
        when: i * 0.18,
        curve: 0.02,
        priority: 2,
      });
    }
    noise({ dur: 0.18, gain: 0.22, freq: 900, to: 300, type: 'bandpass', q: 1.2 });
    tone({ freq: 120, to: 60, dur: 0.22, gain: 0.22, type: 'triangle' });
  }

  function speak(gender = null) {
    // The browser voice sits outside the Web Audio graph, so the mute switch and
    // the master volume cannot reach it: both are applied here.
    if (muted || volume <= 0.001) return;
    const line = LINES[(Math.random() * LINES.length) | 0];
    try {
      if (!window.speechSynthesis) throw new Error('no speech');
      const u = new SpeechSynthesisUtterance(line);
      // the browser's own voice is the same one for everybody, so pitch it to
      // the bystander who was actually hit instead of yelping in one voice
      u.pitch = gender === 'male' ? 0.78 + Math.random() * 0.14
        : gender === 'female' ? 1.22 + Math.random() * 0.18
        : 1.05 + Math.random() * 0.35;
      u.rate = 1.02 + Math.random() * 0.2;
      u.volume = Math.max(0.05, Math.min(1, volume));
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {
      // cartoon fallback: a surprised yelp
      tone({ freq: 420, to: 620, dur: 0.16, gain: 0.2, type: 'sawtooth' });
      tone({ freq: 320, to: 180, dur: 0.24, gain: 0.14, type: 'triangle', when: 0.14 });
    }
  }

  /* -------------------------------------------------------------- public */

  /* ---------------------------------------------------- recorded library */

  /** The recording for a prop hit, if that material is decoded already. */
  function sampleImpact(type, strength, pan) {
    if (!bank) return false;
    const s = strength;
    const surface = surfaceOf(type);
    const key =
      surface === 'wood' ? (s >= 1.5 ? 'wood_h' : s >= 0.95 ? 'wood_m' : 'wood_l')
      : surface === 'metal' ? (s >= 1.5 ? 'metal_h' : s >= 0.95 ? 'metal_m' : 'metal_l')
      : surface === 'glass' ? (s >= 1.35 ? 'glass_h' : s >= 0.85 ? 'glass_m' : 'glass_l')
      : surface === 'flesh' ? (s >= 1.3 ? 'punch_h' : 'punch_m')
      : surface === 'cloth' ? 'generic_l'
      : surface === 'vehicle' ? (s >= 1.4 ? 'plate_h' : 'plate_m')
      : null;
    if (!key) return false;
    return bank.play(`impacts:${key}`, {
      gain: 0.45 + Math.min(1, s / 2) * 0.4,
      pan,
      priority: s >= 1.8 ? 2 : 1,
    });
  }

  /** A body part landing: the flesh takes the hit, the surface answers under it. */
  function sampleThump(rank, head, surface) {
    if (!bank) return false;
    const key = rank >= 2 ? 'punch_h' : rank >= 1 ? 'punch_m' : 'soft_m';
    const played = bank.play(`impacts:${key}`, {
      // deliberately under the prop impacts: a rolling body touches the ground
      // constantly, and a recording is far more present than the tone it replaces
      gain: 0.36 + rank * 0.14,
      rate: head ? 1.12 : 1,
      pan: rnd(-0.18, 0.18),
      priority: rank >= 2 ? 2 : 1,
      jitter: 0.08,
    });
    if (!played) return false;
    const material =
      surface === 'metal' ? (rank >= 2 ? 'metal_m' : 'metal_l')
      : surface === 'glass' ? 'glass_m'
      : surface === 'wood' ? 'wood_l'
      : surface === 'vehicle' ? 'plate_m'
      : null;
    if (material) bank.play(`impacts:${material}`, { gain: 0.22, rate: 1.06, pan: rnd(-0.2, 0.2), priority: 1 });
    // The weight of a landing is its own sound; a lighter contact is the body
    // bouncing off whatever it hit rather than a landing at all.
    if (rank >= 2) {
      if (mix.gate('land', 200)) {
        bank.play('body:land', {
          gain: 0.3 + Math.min(3, rank) * 0.07, rate: head ? 1.06 : 0.94,
          pan: rnd(-0.15, 0.15), priority: 2, jitter: 0.06,
        });
      }
    } else if (rank >= 1 && mix.gate('bounce', 260)) {
      bank.play('body:bounce', { gain: 0.17, rate: 1.02, pan: rnd(-0.2, 0.2), priority: 1, jitter: 0.08 });
    }
    // The voice reacts to the size of the hit, not to every touch: a hard one
    // is a yelp of pain, a middling one is sometimes an effortful grunt.
    if (rank >= 2) {
      voiceSay('pain', { gain: 0.3 + Math.min(3, rank) * 0.06, gate: 900 });
    } else if (rank === 1 && Math.random() < 0.3) {
      voiceSay('grunt', { gain: 0.2, gate: 1200 });
    }
    return true;
  }

  /** Wood, panel or glass coming apart: the break, then the pieces falling. */
  function sampleBreak(kind, strength) {
    if (!bank) return false;
    // stone and metal have no break recording of their own: the recorded impact
    // plus the rubble / falling-panel layers carry them, so they never borrow
    // the wood crack
    const key = kind === 'glass' ? 'glass_breaking' : kind === 'panel' ? 'breaking' : kind === 'wood' ? 'wood_breaking' : null;
    if (!key) return false;
    if (!bank.play(`breaks:${key}`, { gain: 0.55 + Math.min(1, strength) * 0.25, priority: 2 })) return false;
    bank.play('breaks:falling', { gain: 0.22, delay: 0.12, priority: 1, jitter: 0.1 });
    return true;
  }

  /** A car taking a body: panel, chassis, and a window if it was hard enough. */
  function sampleVehicle(strength) {
    if (!bank) return false;
    if (!bank.play('impacts:plate_h', { gain: 0.42, rate: 0.95, priority: 2, jitter: 0.06 })) return false;
    bank.play('impacts:metal_m', { gain: 0.3, rate: 0.92, priority: 2, jitter: 0.08 });
    if (strength >= 1.6) bank.play('breaks:glass', { gain: 0.24, delay: 0.05, priority: 2, jitter: 0.12 });
    return true;
  }

  /**
   * A prop was struck. Strength scales the weight of the sound, and the type
   * picks the material. Cooldowns are per type, and a heavy hit buys a longer
   * silence, so a crate tumbling down a stack does not chatter.
   */
  /**
   * The material detail on top of a recorded impact: splintering, a rattle, a
   * panel bending, leaves and branches. It plays beside the impact, not instead
   * of it, so a crate still sounds like a crate while it also cracks.
   */
  function materialLayer(type, s, pan = 0) {
    if (!bank) return;
    const surface = surfaceOf(type);
    const loud = s >= 1.4;
    if (type === 'tree' || type === 'bush') {
      bank.play('nat:leaves', { gain: 0.5, pan, priority: 1, delay: 0.02 });
      if (loud) bank.play('nat:branch', { gain: 0.4, pan, priority: 1, delay: 0.06 });
      return;
    }
    if (type === 'planter') {
      bank.play('dst:wall', { gain: 0.45, pan, priority: 1 });
      bank.play('nat:leaves', { gain: 0.4, pan, priority: 1, delay: 0.04 });
      return;
    }
    if (surface === 'wood') {
      if (loud) bank.play('dst:splinter', { gain: 0.4, pan, priority: 1, delay: 0.03 });
      return;
    }
    if (surface === 'metal') {
      if (s >= 1.7) {
        bank.play('dst:bend', { gain: 0.3, pan, priority: 1, delay: 0.08 });
      } else if (s < 1.1) {
        bank.play('dst:rattle', { gain: 0.3, pan, priority: 0, delay: 0.05 });
      }
      return;
    }
    if (surface === 'glass') {
      bank.play('dst:glass', { gain: 0.35, pan, priority: 1, delay: 0.09, rate: rnd(1.05, 1.3) });
      return;
    }
    if (surface === 'cloth') {
      bank.play('dst:rattle', { gain: 0.16, pan, priority: 0, delay: 0.05, rate: 1.2 });
      return;
    }
    if (surface === 'flesh') {
      // a body is not a prop: a soft thud, a rustle of clothes, and on a real
      // hit the meaty version a frame later. Without this an NPC collision was
      // only a yelp with nothing hitting it.
      bank.play('impacts:soft_m', { gain: 0.34 + Math.min(0.22, s * 0.12), pan, priority: 2, jitter: 0.06 });
      bank.play('dst:rattle', { gain: 0.1, pan, delay: 0.035, rate: 1.3, priority: 0 });
      if (loud) bank.play('impacts:punch_h', { gain: 0.3, pan, delay: 0.02, priority: 2, rate: 0.96, jitter: 0.05 });
      return;
    }
    if (surface === 'stone') {
      bank.play('dst:wall', { gain: loud ? 0.4 : 0.24, pan, priority: loud ? 1 : 0, delay: 0.02, rate: loud ? 1 : 1.06 });
    }
  }

  function hit(type, { strength = 1, gender = null } = {}) {
    if (!ctx) return;
    // Phase 10: the pool bell has its own voice (poolBell); the generic impact
    // switch would add a boing on top of the double ding
    if (type === 'poolBell') return;
    const s = Math.max(0.4, Math.min(3, Number(strength) || 1));
    const priority = s >= 1.8 ? 2 : 1;
    if (!mix.gate('hit', priority === 2 ? 30 : 55)) return;
    if (!mix.gate(`hit:${type}`, priority === 2 ? 80 : 150)) return;
    const k = 0.8 + Math.min(1, s / 2) * 0.3;
    const pan = rnd(-0.28, 0.28);
    materialLayer(type, s, pan);
    if (type !== 'npc' && surfaceOf(type) !== 'vehicle' && sampleImpact(type, s, pan)) return;
    switch (type) {
      case 'crate':
      case 'boom':
        woodThud(k);
        break;
      case 'barrel':
        metalBoing(k);
        break;
      case 'bin':
        clang([620, 940, 1310], 0.55, k);
        break;
      case 'dumpster':
        clang([240, 380, 560, 820], 0.7, k);
        break;
      case 'vehicle':
      case 'car':
      case 'truck':
      case 'taxi':
        vehicleHit(s);
        return;
      case 'lamp':
      case 'sign':
      case 'parkSign':
        twang(k);
        break;
      case 'tube':
      case 'floatToy':
        boing(k * 0.9);
        break;
      case 'towel':
        cloth(k * 0.55);
        break;
      case 'sodaCrate':
      case 'can':
        clatter(k * 0.75);
        break;
      case 'table':
      case 'chair':
      case 'cart':
      case 'foodcart':
        clatter(k);
        break;
      case 'fence':
      case 'pipes':
        clang([420, 700, 980, 1320], 0.55, k);
        break;
      case 'mixer':
        clang([150, 240, 360, 520], 0.7, k);
        break;
      case 'wreckingBall':
        clang([92, 148, 226, 342], 0.95, k);
        break;
      case 'trash':
      case 'board':
        woodThud(k);
        break;
      case 'canopy':
        cloth(k);
        break;
      case 'window':
      case 'glass':
        glassTinkle(k);
        break;
      case 'hydrant':
        noise({ dur: 0.5, gain: 0.16 * k, freq: 2400, to: 700, type: 'bandpass', q: 0.9 });
        clang([520, 780, 1160], 0.4, k * 0.7);
        break;
      case 'tree':
      case 'bush':
        noise({ dur: 0.3, gain: 0.14 * k, freq: 1500, to: 500, type: 'bandpass', q: 0.6 });
        woodThud(k * 0.8);
        break;
      case 'planter':
        noise({ dur: 0.16, gain: 0.16 * k, freq: 1100, to: 380, type: 'bandpass', q: 1.2 });
        woodThud(k * 0.5);
        break;
      case 'parasol':
        cloth(k);
        break;
      case 'cooler':
        // a hard plastic tub: hollow, with the lid rattling on top
        clatter(k * 0.8);
        tone({ freq: 330, to: 210, dur: 0.1, gain: 0.05 * k, type: 'triangle' });
        break;
      case 'buoy':
        // air in a shell: the same bonk a beach ball makes, an octave lower
        boing(k * 0.85);
        break;
      case 'npc':
        if (mix.gate('speak', 1200)) speak(gender);
        // the rubbery bonk under the yelp: the reason a body hit is funny
        tone({ freq: 190 + rnd(-20, 20), to: 80, dur: 0.17, gain: 0.11 * k, type: 'triangle', priority: 1 });
        tone({ freq: 560, to: 200, dur: 0.1, gain: 0.045 * k, type: 'square', when: 0.02, priority: 1 });
        break;
      default:
        boing(k);
    }
    if (type !== 'npc') {
      noise({ dur: 0.06, gain: 0.06 * k, freq: 2600, to: 1200, type: 'highpass', pan });
    }
    // The place answers a big one. A crowd that has just watched something break
    // gasps, laughs or claps, quietly and only every few seconds, so the street
    // feels watched without turning every impact into a pantomime. It rides the
    // ambience bus, so a level with no crowd has nothing to hear.
    if (s >= 2.1 && mix.gate('crowd:react', 5200)) {
      const r = Math.random();
      if (r < 0.42) crowdGasp();
      else if (r < 0.76) crowdLaugh();
      else crowdClap();
    }
  }

  /* ------------------------------------------------------------- voices */

  /** The pitch this flyer's voice sits at, from the character's own profile. */
  function voiceRate(variation = 0.03) {
    const base = (lastVoice && lastVoice.base) || 170;
    return Math.max(0.76, Math.min(1.34, base / 175)) * (1 + rnd(-variation, variation));
  }

  /**
   * A vocal reaction from the recorded pool: grunt, pain, surprise, swim. The
   * pool rotates and each take is pitched to the flyer, so a body that grunts
   * ten times on the way down never grunts the same way twice.
   */
  function voiceSay(kind, {
    gain = 0.34, rate = voiceRate(), pan = 0, priority = 2, gate = 800, delay = 0,
    gender = lastGender,
  } = {}) {
    if (!ctx || !bank) return false;
    if (!mix.gate(`voice:${kind}`, gate)) return false;
    if (!mix.allowVoice(1.1, priority)) return false;
    const opts = { gain, rate, pan, priority, delay, jitter: 0.04 };
    // the takes are split by gender: a woman's grunt never leaves a man's mouth
    if (gender && bank.play(`voice:${kind}:${gender}`, opts)) return true;
    return bank.play(`voice:${kind}`, opts);
  }

  /* ------------------------------------------------------------ the sling */

  /**
   * A body being dropped into the pouch and the rig taking its weight: the
   * latch, the leather, the fork settling under it. Once per turn, when the aim
   * begins — the sound that says the slingshot is loaded and waiting.
   */
  /* ----------------------------------------------------------- the pull */
  // A pull is a held gesture, not a series of clicks. One rig rises with the
  // band: a saw that tightens, noise being held under tension, and a fibre
  // squeak that only appears when the pull is nearly lost. The recorded creaks
  // sit on top as accents, faster and higher the further back the band goes.
  let pullRig = null;
  let pullStep = 0;
  let pullAccentAt = 0;

  function pullStart() {
    ensure();
    if (!ctx || ctx.state !== 'running') return;
    pullEnd(false);
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);

    const saw = ctx.createOscillator();          // the band's own weight
    saw.type = 'sawtooth';
    saw.frequency.value = 52;
    const sawLp = ctx.createBiquadFilter();
    sawLp.type = 'lowpass';
    sawLp.frequency.value = 380;
    sawLp.Q.value = 6;

    const rub = ctx.createBufferSource();        // rubber held under tension
    rub.buffer = noiseBuf;
    rub.loop = true;
    const rubBp = ctx.createBiquadFilter();
    rubBp.type = 'bandpass';
    rubBp.frequency.value = 700;
    rubBp.Q.value = 3.4;
    const rubG = ctx.createGain();
    rubG.gain.value = 0.2;

    const squeak = ctx.createOscillator();       // the fibre complaining at the top
    squeak.type = 'triangle';
    squeak.frequency.value = 1200;
    const sqG = ctx.createGain();
    sqG.gain.value = 0.0001;

    saw.connect(sawLp); sawLp.connect(g);
    rub.connect(rubBp); rubBp.connect(rubG); rubG.connect(g);
    squeak.connect(sqG); sqG.connect(g);
    g.connect(sfxBus || master);
    saw.start(t); rub.start(t); squeak.start(t);
    pullRig = { g, saw, sawLp, rub, rubBp, rubG, squeak, sqG };
    pullStep = 0;
    pullAccentAt = 0;
  }

  /** 0 at rest, 1 at full stretch. Called every frame while dragging. */
  function setPull(power = 0) {
    const p = clamp01(power);
    if (!pullRig || !ctx) return;
    const { g, saw, sawLp, rubBp, rubG, squeak, sqG } = pullRig;
    const t = ctx.currentTime;
    // eased, not linear: even a short pull has to be felt, or the band only
    // wakes up when the player has already committed
    g.gain.setTargetAtTime(0.0001 + Math.pow(p, 0.62) * 0.1, t, 0.05);
    saw.frequency.setTargetAtTime(52 + p * 78, t, 0.07);
    sawLp.frequency.setTargetAtTime(360 + p * 980, t, 0.07);
    rubBp.frequency.setTargetAtTime(680 + p * 1700, t, 0.07);
    rubG.gain.setTargetAtTime(0.16 + p * 0.55, t, 0.07);
    sqG.gain.setTargetAtTime(p > 0.84 ? (p - 0.84) * 0.55 : 0.0001, t, 0.08);
    squeak.frequency.setTargetAtTime(1150 + p * 1000, t, 0.09);

    // the band complaining on its way back: denser as it tightens
    const now = performance.now();
    if (p > 0.1 && now - pullAccentAt > 165 - p * 75 && bank) {
      pullAccentAt = now;
      bank.play('sling:creak', { gain: 0.15 + p * 0.28, rate: 0.78 + p * 0.55, pan: rnd(-0.12, 0.12), priority: 1, jitter: 0.05 });
    }
    // four notches, so a long pull climbs instead of droning
    const step = p >= 0.95 ? 4 : p >= 0.7 ? 3 : p >= 0.46 ? 2 : p >= 0.22 ? 1 : 0;
    if (step > pullStep) {
      pullStep = step;
      if (bank) bank.play('sling:tension', { gain: 0.18 + step * 0.065, rate: 0.9 + step * 0.06, priority: 2, jitter: 0.03 });
    }
  }

  /** Let the rig go: a snap when the band fires, a sigh when the pull is dropped. */
  function pullEnd(fired = false) {
    if (!pullRig || !ctx) { pullRig = null; return; }
    const rig = pullRig;
    pullRig = null;
    const t = ctx.currentTime;
    rig.g.gain.cancelScheduledValues(t);
    rig.g.gain.setTargetAtTime(0.0001, t, fired ? 0.012 : 0.06);
    const stopAt = t + (fired ? 0.1 : 0.3);
    for (const n of [rig.saw, rig.rub, rig.squeak]) {
      try { n.stop(stopAt); } catch (e) { /* already stopped */ }
    }
    window.setTimeout(() => { try { rig.g.disconnect(); } catch (e) { /* gone */ } }, 500);
  }

  function slingLoad() {
    if (!ctx) return;
    tensionStep = 0;
    if (!bank) return;
    bank.play('sling:latch', { gain: 0.4, rate: 0.94, pan: rnd(-0.15, 0.15), priority: 2, jitter: 0.04 });
    bank.play('sling:thump', { gain: 0.26, rate: 1.06, delay: 0.04, priority: 1, jitter: 0.05 });
    bank.play('sling:creak', { gain: 0.2, rate: 0.8, delay: 0.07, priority: 1, jitter: 0.06 });
    bank.play('air:flap', { gain: 0.14, rate: 0.9, delay: 0.05, priority: 0, jitter: 0.1 });
  }

  /** A body rolling down the road: a wheel of noise under the raps of the limbs. */
  function bodyRoll(speed = 6) {
    if (!ctx || !bank) return;
    if (!mix.gate('bodyRoll', 300)) return;
    const s = Math.max(0, Math.min(1, (speed - 3) / 14));
    bank.play('body:roll', { gain: 0.12 + s * 0.26, rate: 0.82 + s * 0.34, pan: rnd(-0.3, 0.3), priority: 1, jitter: 0.05 });
  }

  /** A body skidding flat on asphalt: a scrape with no tumble in it. */
  function bodySlide(speed = 8) {
    if (!ctx || !bank) return;
    if (!mix.gate('bodySlide', 340)) return;
    const s = Math.max(0, Math.min(1, (speed - 4) / 16));
    bank.play('body:slide', { gain: 0.1 + s * 0.22, rate: 0.85 + s * 0.25, pan: rnd(-0.28, 0.28), priority: 1, jitter: 0.06 });
  }

  /** The sling letting go: rubber snap, the pouch cracking forward, the body
   *  leaving with a low punch. Power scales the punch. */
  function launch(power = 1) {
    if (!ctx) return;
    const p = clamp01(power);
    if (!mix.gate('launch', 140)) return;
    tensionStep = 0;
    // Not one sound but three, scaled by the pull: the band snapping forward,
    // the pouch and body taking the load, and the air being pushed aside.
    let snapped = false;
    if (bank) {
      snapped = bank.play('sling:release', { gain: 0.46 + p * 0.3, rate: 0.94 + p * 0.12, priority: 2, jitter: 0.03 });
      bank.play('sling:thump', { gain: 0.5 + p * 0.34, rate: 0.92 + p * 0.06, delay: 0.015, priority: 2, jitter: 0.04 });
      bank.play('air:whoosh', { gain: 0.3 + p * 0.3, rate: 1.02 + p * 0.08, delay: 0.03, priority: 2, jitter: 0.07 });
    }
    if (!snapped) noise({ dur: 0.05, gain: 0.28, freq: 6200, to: 2400, type: 'highpass', priority: 2 });
    if (!snapped) noise({ dur: 0.22, gain: 0.3, freq: 3800, to: 700, type: 'bandpass', q: 1.4, when: 0.006, priority: 2 });
    tone({ freq: 540, to: 120, dur: 0.26, gain: 0.2, type: 'sawtooth', curve: 0.004, priority: 2 });
    tone({ freq: 150, to: 50, dur: 0.24 + p * 0.12, gain: 0.24 + p * 0.1, type: 'triangle', priority: 2 });
    tone({ freq: 68, to: 34, dur: 0.42, gain: 0.16 + p * 0.12, type: 'sine', when: 0.01, priority: 2 });
    // the air being pushed aside as the body leaves
    noise({ dur: 0.34, gain: 0.1 + p * 0.12, freq: 900, to: 240, type: 'lowpass', when: 0.02, priority: 1 });
    // a full-power launch clears everything out of its way for longer
    duck(0.7 - p * 0.1, 320 + p * 200);
  }

  /** The wind of a fast flight. Called every frame with 0..1 intensity; the gain
   *  and body are ramped here, so the loop itself never clicks. */
  function setFlight(k, pan = 0) {
    if (!ctx) return;
    const v = clamp01(k);
    flightLevel = v;
    if (v > 0.03) startFlightLoop();
    if (flight) {
      const t = ctx.currentTime;
      flight.g.gain.setTargetAtTime(0.13 * v, t, 0.1);
      flight.band.frequency.setTargetAtTime(360 + 1700 * v, t, 0.15);
      flight.whistle.frequency.setTargetAtTime(900 + 1500 * v, t, 0.15);
      flight.wg.gain.setTargetAtTime(0.012 * Math.max(0, v - 0.55), t, 0.12);
    }
    // the recorded bed, if it has decoded; pan follows the body across the screen
    if (!wind && bank) wind = bank.loopBuffer('air:wind', { fade: 0.6 });
    if (wind) {
      wind.setLevel(0.0001 + 0.24 * v * v, 0.12);
      wind.setRate(0.82 + 0.5 * v);
      wind.setPan(pan * 0.8);
    }
    updateAmbienceGain();
  }

  function startFlightLoop() {
    ensure();
    if (!ctx || flight) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 500;
    band.Q.value = 0.9;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(band);
    band.connect(lp);
    lp.connect(g);
    out(g);

    const whistle = ctx.createOscillator();
    whistle.type = 'sine';
    whistle.frequency.value = 1100;
    const wg = ctx.createGain();
    wg.gain.value = 0.0001;
    whistle.connect(wg);
    out(wg);

    src.start();
    whistle.start();
    flight = { src, band, g, whistle, wg };
  }

  function stopFlight() {
    flightLevel = 0;
    if (wind) {
      wind.stop();
      wind = null;
    }
    if (!flight || !ctx) {
      updateAmbienceGain();
      return;
    }
    const f = flight;
    flight = null;
    const t = ctx.currentTime;
    f.g.gain.cancelScheduledValues(t);
    f.g.gain.setTargetAtTime(0.0001, t, 0.06);
    f.wg.gain.cancelScheduledValues(t);
    f.wg.gain.setTargetAtTime(0.0001, t, 0.06);
    try {
      f.src.stop(t + 0.5);
      f.whistle.stop(t + 0.5);
    } catch (e) { /* already stopped */ }
    updateAmbienceGain();
  }

  function whoosh() {
    if (!ctx) return;
    if (!mix.gate('whoosh', 260)) return;
    if (bank && bank.play('air:whoosh', {
      gain: 0.3, rate: rnd(0.88, 1.16), pan: rnd(-0.35, 0.35), priority: 1, jitter: 0.08,
    })) return;
    noise({ dur: 0.55, gain: 0.22, freq: 320, to: 2400, type: 'bandpass', q: 1.1 });
    tone({ freq: 90, to: 150, dur: 0.4, gain: 0.1, type: 'sine' });
  }

  /**
   * A ride heard from across the park. `pan` puts it left or right, `level` is
   * what is left of its loudness at that distance, and `opts` carries the ride's
   * own id (so several rides can sound at the same time), a `cutoff` that dulls
   * it as the player walks away, and a rate wobble so a loop never sounds
   * stamped out.
   *
   * Returns the level it used, or 0 when the voice was skipped. The mixer reads
   * it back, and so do the tests.
   */
  const RIDE_GAPS = {
    wheel: 820, coaster: 620, teacup: 620, carousel: 1150, swing: 760,
    drop: 2100, dodgem: 560, funhouse: 880, haunted: 2600, games: 700,
    prize: 1600, train: 640, band: 1500, volcano: 1700,
  };

  function rideAt(kind, pan = 0, level = 0.6, opts = {}) {
    if (!ctx || ctx.state !== 'running') return 0;
    const g = Math.max(0, Math.min(1, Number(level) || 0));
    if (g < 0.05) return 0;
    const id = opts.id || kind;
    if (!mix.gate(`ride:${id}:${kind}`, RIDE_GAPS[kind] || 600)) return 0;
    const p = Math.max(-0.9, Math.min(0.9, Number(pan) || 0));
    // air eats the top end first: the same ride from the gate is a dull thump
    const cut = Math.max(400, Math.min(12000, Number(opts.cutoff) || 0));
    const top = (v) => (cut ? Math.min(v, cut) : v);
    const J = (v) => v * (1 + (opts.rate || 0));

    if (kind === 'wheel') {
      // the big wheel: a slow motor under a cable creak as a cabin goes past
      noise({ dur: 0.9, gain: 0.045 * g, freq: 220, to: 320, type: 'bandpass', q: 2.4, pan: p, priority: 0 });
      tone({ freq: 74, to: 61, dur: 1.1, gain: 0.045 * g, type: 'sawtooth', cutoff: top(280), pan: p, priority: 0 });
      tone({ freq: 760 + rnd(-40, 40), to: 640, dur: 0.5, gain: 0.011 * g, type: 'sine', when: 0.28, pan: p, priority: 0 });
    } else if (kind === 'coaster') {
      // the train crossing its own track: a rumble, a rattle, and the wind it
      // pushes in front of it. The chain lift ticks under the first two cars.
      noise({ dur: 1.25, gain: 0.055 * g, freq: top(320), to: top(860), type: 'bandpass', q: 1.1, pan: p, priority: 0 });
      noise({ dur: 0.9, gain: 0.03 * g, freq: top(2400), to: top(700), type: 'bandpass', q: 0.8, when: 0.1, pan: p, priority: 0 });
      for (let i = 0; i < 6; i += 1) {
        noise({ dur: 0.06, gain: 0.024 * g, freq: 1500, to: 900, type: 'bandpass', q: 3, when: i * 0.14, pan: p, priority: 0 });
      }
      for (let i = 0; i < 3; i += 1) {
        tone({ freq: 120 + i * 8, dur: 0.07, gain: 0.02 * g, type: 'square', cutoff: top(900), when: 0.42 + i * 0.09, pan: p, priority: 0 });
      }
    } else if (kind === 'teacup') {
      // the cups' own little waltz on a music box, over the platform motor
      const waltz = [660, 784, 880, 784, 660, 587];
      waltz.forEach((f, i) => {
        tone({ freq: J(f), dur: 0.3, gain: 0.028 * g, type: 'triangle', cutoff: top(3200), when: i * 0.26, pan: p, priority: 0 });
        if (i % 3 === 0) tone({ freq: J(f) / 2, dur: 0.4, gain: 0.014 * g, type: 'sine', when: i * 0.26, pan: p, priority: 0 });
      });
      tone({ freq: 208, to: 252, dur: 0.8, gain: 0.02 * g, type: 'triangle', cutoff: top(900), pan: p, priority: 0 });
      noise({ dur: 0.7, gain: 0.014 * g, freq: 900, to: 1250, type: 'bandpass', q: 4, pan: p, priority: 0 });
    } else if (kind === 'swing') {
      // the swing tower: a long airy sweep as the seats come round, and the
      // motor climbing under it
      noise({ dur: 1.4, gain: 0.05 * g, freq: top(500), to: top(1600), type: 'bandpass', q: 1.6, pan: p, priority: 0 });
      tone({ freq: 320, to: 460, dur: 1.2, gain: 0.014 * g, type: 'sine', pan: p, priority: 0 });
      tone({ freq: 96, to: 118, dur: 1.3, gain: 0.02 * g, type: 'sawtooth', cutoff: top(420), pan: p, priority: 0 });
    } else if (kind === 'carousel') {
      // a fairground tune on a music box: eight notes and a bass, no recording
      const notes = [523, 659, 784, 659, 587, 523, 494, 587];
      notes.forEach((f, i) => {
        tone({ freq: J(f), dur: 0.26, gain: 0.03 * g, type: 'triangle', cutoff: top(2800), when: i * 0.19, pan: p, priority: 0 });
        tone({ freq: J(f) * 2, dur: 0.12, gain: 0.009 * g, type: 'sine', when: i * 0.19 + 0.02, pan: p, priority: 0 });
        if (i % 2 === 0) tone({ freq: J(f) / 4, dur: 0.34, gain: 0.016 * g, type: 'triangle', cutoff: top(900), when: i * 0.19, pan: p, priority: 0 });
      });
    } else if (kind === 'drop') {
      // the drop tower: the carriage climbing, then the brakes biting at the
      // bottom and the car banging into its stops
      noise({ dur: 1.5, gain: 0.03 * g, freq: top(300), to: top(600), type: 'bandpass', q: 1.2, pan: p, priority: 0 });
      for (let i = 0; i < 4; i += 1) {
        noise({ dur: 0.05, gain: 0.018 * g, freq: 1800, to: 1100, type: 'bandpass', q: 3, when: i * 0.18, pan: p, priority: 0 });
      }
      noise({ dur: 0.55, gain: 0.07 * g, freq: top(900), to: top(260), type: 'lowpass', when: 1.1, pan: p, priority: 0 });
      tone({ freq: 84, to: 46, dur: 0.5, gain: 0.06 * g, type: 'sine', when: 1.12, pan: p, priority: 0 });
      // and the scream that comes off the top of the tower
      if (g > 0.25) {
        tone({ freq: 620, to: 380, dur: 0.7, gain: 0.012 * g, type: 'triangle', cutoff: top(2200), when: 0.5, pan: p * 0.8, priority: 0 });
        tone({ freq: 940, to: 560, dur: 0.6, gain: 0.007 * g, type: 'sine', when: 0.55, pan: p * 0.8, priority: 0 });
      }
    } else if (kind === 'dodgem') {
      // the dodgem rink: an electric whine that surges, and a soft bump
      tone({ freq: 132 + rnd(-6, 6), to: 158, dur: 0.7, gain: 0.02 * g, type: 'square', cutoff: top(1400), pan: p, priority: 0 });
      tone({ freq: 66, dur: 0.7, gain: 0.016 * g, type: 'sawtooth', cutoff: top(500), pan: p, priority: 0 });
      noise({ dur: 0.16, gain: 0.028 * g, freq: top(700), to: top(200), type: 'lowpass', when: 0.3, pan: p, priority: 0 });
      tone({ freq: 1480, to: 1660, dur: 0.1, gain: 0.006 * g, type: 'square', cutoff: top(3000), when: 0.32, pan: p, priority: 0 });
    } else if (kind === 'funhouse') {
      // the funhouse: a wonky organ, and the laugh the mirrors get out of you
      const wonky = [392, 466, 523, 466, 440, 392];
      wonky.forEach((f, i) => {
        tone({ freq: J(f) * (i % 2 ? 1.02 : 0.99), dur: 0.28, gain: 0.024 * g, type: 'square', cutoff: top(1800), when: i * 0.22, pan: p, priority: 0 });
      });
      for (let i = 0; i < 5; i += 1) {
        tone({ freq: 300 - i * 12, dur: 0.08, gain: 0.022 * g, type: 'triangle', cutoff: top(1600), when: 1.35 + i * 0.11, pan: p, priority: 0 });
      }
    } else if (kind === 'haunted') {
      // the manor: wind in the eaves, a hinge, and something screaming far off
      noise({ dur: 2.6, gain: 0.035 * g, freq: top(240), to: top(420), type: 'bandpass', q: 2.2, pan: p, priority: 0 });
      tone({ freq: 62, to: 54, dur: 2.4, gain: 0.03 * g, type: 'sine', pan: p, priority: 0 });
      tone({ freq: 1180, to: 940, dur: 0.9, gain: 0.008 * g, type: 'sawtooth', cutoff: top(1200), when: 0.6, pan: p, priority: 0 });
      if (g > 0.2) {
        tone({ freq: 700, to: 300, dur: 1.1, gain: 0.01 * g, type: 'triangle', cutoff: top(1400), when: 1.4, pan: p * 0.7, priority: 0 });
      }
    } else if (kind === 'volcano') {
      // the volcano: a low rumble felt before the glowing rim is seen, with a
      // slow pulse of hot air and a few pebbles ticking down the flank
      noise({ dur: 2.4, gain: 0.075 * g, freq: top(70), to: top(120), type: 'lowpass', q: 0.8, pan: p, priority: 0 });
      tone({ freq: 41, to: 34, dur: 2.5, gain: 0.08 * g, type: 'sine', pan: p, priority: 0 });
      tone({ freq: 58, to: 50, dur: 1.9, gain: 0.03 * g, type: 'triangle', cutoff: top(220), when: 0.35, pan: p, priority: 0 });
      noise({ dur: 0.9, gain: 0.022 * g, freq: top(260), to: top(180), type: 'bandpass', q: 2.2, when: 0.9, pan: p * 0.8, priority: 0 });
      if (g > 0.3) {
        for (let i = 0; i < 3; i += 1) {
          noise({ dur: 0.09, gain: 0.014 * g, freq: top(1100), to: top(500), type: 'bandpass', q: 3, when: 1.15 + i * 0.22, pan: p, priority: 0 });
        }
      }
    } else if (kind === 'games') {
      // the games lane: a bell, a buzzer and a barker working the crowd
      tone({ freq: J(1046), dur: 0.5, gain: 0.03 * g, type: 'triangle', cutoff: top(3600), pan: p, priority: 0 });
      tone({ freq: J(1568), dur: 0.4, gain: 0.018 * g, type: 'sine', when: 0.02, pan: p, priority: 0 });
      tone({ freq: 220, to: 300, dur: 0.16, gain: 0.018 * g, type: 'square', cutoff: top(1800), when: 0.34, pan: p, priority: 0 });
      noise({ dur: 0.5, gain: 0.016 * g, freq: top(1500), to: top(700), type: 'bandpass', q: 1.4, when: 0.5, pan: p * 0.6, priority: 0 });
    } else if (kind === 'prize') {
      // the prize booth: the till, then a squeak out of the plush shelf
      tone({ freq: 1318, dur: 0.16, gain: 0.026 * g, type: 'triangle', cutoff: top(4000), pan: p, priority: 0 });
      tone({ freq: 1760, dur: 0.3, gain: 0.018 * g, type: 'sine', when: 0.09, pan: p, priority: 0 });
      noise({ dur: 0.12, gain: 0.02 * g, freq: top(600), to: top(240), type: 'lowpass', when: 0.18, pan: p, priority: 0 });
      tone({ freq: 900, to: 1320, dur: 0.18, gain: 0.008 * g, type: 'sine', when: 0.3, pan: p, priority: 0 });
    } else if (kind === 'train') {
      // the park express: four clacks and a two-tone whistle
      for (let i = 0; i < 4; i += 1) {
        noise({ dur: 0.06, gain: 0.024 * g, freq: 1400, to: 800, type: 'bandpass', q: 2.6, when: i * 0.2, pan: p, priority: 0 });
        tone({ freq: 90, dur: 0.07, gain: 0.02 * g, type: 'triangle', cutoff: top(600), when: i * 0.2, pan: p, priority: 0 });
      }
      tone({ freq: 392, dur: 0.5, gain: 0.024 * g, type: 'sine', cutoff: top(2600), when: 0.86, pan: p, priority: 0 });
      tone({ freq: 311, dur: 0.55, gain: 0.02 * g, type: 'sine', cutoff: top(2600), when: 1.16, pan: p, priority: 0 });
    } else if (kind === 'band') {
      // the bandstand on the plaza: a short march, two bars, then it breathes
      const march = [392, 392, 523, 392, 440, 523, 587, 523];
      march.forEach((f, i) => {
        tone({ freq: J(f), dur: 0.22, gain: 0.022 * g, type: 'sawtooth', cutoff: top(2200), when: i * 0.24, pan: p, priority: 0 });
        if (i % 2 === 0) tone({ freq: J(f) / 2, dur: 0.24, gain: 0.014 * g, type: 'triangle', cutoff: top(1200), when: i * 0.24, pan: p, priority: 0 });
      });
    } else {
      // a booth calling out: a bright two-note chirp
      tone({ freq: 880, to: 1180, dur: 0.12, gain: 0.03 * g, type: 'square', cutoff: top(3000), pan: p, priority: 0 });
      tone({ freq: 1320, dur: 0.1, gain: 0.018 * g, type: 'triangle', when: 0.1, pan: p, priority: 0 });
    }
    return g;
  }

  /** Stone coming off a wall: heavy, dusty and slower than a crate. */
  function stoneBreak(pan = 0) {
    if (!ctx) return;
    if (!mix.gate('stoneBreak', 260)) return;
    noise({ dur: 1.1, gain: 0.1, freq: 300, to: 90, type: 'lowpass', pan, priority: 2 });
    tone({ freq: 96, to: 46, dur: 0.6, gain: 0.07, type: 'sine', pan, priority: 2 });
    for (let i = 0; i < 6; i += 1) {
      noise({ dur: 0.12, gain: 0.045, freq: 700 + Math.random() * 900, to: 380, type: 'bandpass', q: 2, pan, when: 0.14 + i * 0.13, priority: 1 });
    }
  }

  /** The manor's front door: a long dry hinge, then the wood settling shut. */
  function hauntDoor(pan = 0) {
    if (!ctx) return;
    if (!mix.gate('hauntDoor', 650)) return;
    noise({ dur: 0.85, gain: 0.075, freq: 520, to: 880, type: 'bandpass', q: 6, pan, priority: 1 });
    tone({ freq: 188, to: 126, dur: 0.7, gain: 0.028, type: 'sawtooth', pan, priority: 1 });
    tone({ freq: 72, to: 44, dur: 0.5, gain: 0.11, type: 'sine', when: 0.5, pan, priority: 1 });
    noise({ dur: 0.3, gain: 0.03, freq: 380, to: 160, type: 'lowpass', when: 0.5, pan, priority: 1 });
  }

  /** The manor's timbers complaining as a flyer nears the door: quiet and slow
   *  far off, louder, higher and more frequent as the porch gets close. */
  function hauntCreak(pan = 0, power = 0.5) {
    if (!ctx) return;
    const pw = clamp01(power);
    if (!mix.gate('hauntCreak', 460 - pw * 150)) return;
    noise({ dur: 0.7 + pw * 0.55, gain: 0.022 + pw * 0.058, freq: 340 + pw * 260, to: 560 + pw * 420, type: 'bandpass', q: 5 + pw * 3.5, pan, priority: 1 });
    tone({ freq: 148 + pw * 30, to: 94 + pw * 18, dur: 0.55 + pw * 0.45, gain: 0.01 + pw * 0.028, type: 'sawtooth', cutoff: 1500 + pw * 900, pan, priority: 1 });
    if (pw > 0.55) {
      tone({ freq: 64, to: 42, dur: 0.5, gain: 0.035 + (pw - 0.55) * 0.14, type: 'sine', when: 0.35, pan, priority: 1 });
    }
  }

  /** A ghost going past: soft air rising and falling with a shiver in it. */
  function hauntGhost(pan = 0) {
    if (!ctx) return;
    if (!mix.gate('hauntGhost', 450)) return;
    noise({ dur: 1.05, gain: 0.05, freq: 420, to: 1500, type: 'bandpass', q: 2.4, pan, priority: 1 });
    for (let i = 0; i < 4; i += 1) {
      const f = 505 + i * 86;
      tone({ freq: f, to: f * 1.32, dur: 0.2, gain: 0.018, type: 'sine', when: 0.08 + i * 0.15, pan, priority: 1 });
    }
  }

  /** A small laugh out of the dark: playful, never a growl. */
  function hauntLaugh(pan = 0) {
    if (!ctx) return;
    if (!mix.gate('hauntLaugh', 900)) return;
    const base = 540;
    for (let i = 0; i < 4; i += 1) {
      const f = base * (1 + (i % 2 ? -0.13 : 0.07)) + i * 18;
      tone({ freq: f, to: f * 0.8, dur: 0.09, gain: 0.02, type: 'triangle', cutoff: 2600, when: i * 0.1, pan, priority: 1 });
    }
  }

  /** Leather and rubber complaining as the band is stretched back. */
  /** The launcher's arms hitting their stops: a hard steel knock with the whole
   *  frame behind it. The pull sets how hard it lands. */
  function launcherClank(k = 1) {
    if (!ctx) return;
    const p = clamp01(k);
    if (!mix.gate('launcherClank', 220)) return;
    if (bank) bank.play('sling:latch', { gain: 0.32 + p * 0.3, rate: 0.98 + p * 0.06, priority: 2, jitter: 0.04 });
    clang([196, 412, 663, 1041], 0.55, 0.45 + p * 0.55);
    tone({ freq: 92, to: 44, dur: 0.34, gain: 0.18 + p * 0.12, type: 'triangle', priority: 2 });
    noise({ dur: 0.2, gain: 0.14 + p * 0.1, freq: 2100, to: 340, type: 'bandpass', q: 1.3, priority: 2 });
  }

  function creak(power) {
    if (!ctx) return;
    if (!mix.gate('creak', 55)) return;
    const p = Math.max(0, Math.min(1, power));
    // The recording carries the stretch; the synth tick under it is the band
    // itself complaining. Three steps mark the pull being won, so a full pull
    // climbs instead of repeating one creak.
    if (bank) {
      bank.play('sling:creak', { gain: 0.2 + p * 0.24, rate: 0.86 + p * 0.3, pan: rnd(-0.12, 0.12), priority: 1, jitter: 0.06 });
      const step = p >= 0.88 ? 3 : p >= 0.66 ? 2 : p >= 0.38 ? 1 : 0;
      if (step > tensionStep) {
        tensionStep = step;
        bank.play('sling:tension', { gain: 0.22 + step * 0.07, rate: 0.92 + step * 0.06, priority: 2, jitter: 0.04 });
      }
    }
    const base = 760 + p * 640 + Math.random() * 240;
    noise({
      dur: 0.05 + Math.random() * 0.04,
      gain: 0.03 + p * 0.065,
      freq: base * 1.7,
      to: base * 0.9,
      type: 'bandpass',
      q: 7,
      priority: 0,
    });
    tone({ freq: base, to: base * 1.28, dur: 0.055, gain: 0.018 + p * 0.032, type: 'sine', curve: 0.006, priority: 0 });
  }

  function lunge() {
    if (!ctx) return;
    if (!mix.gate('lunge', 110)) return;
    boing();
    // An Ouch shoves the whole body, and a body treated like that complains.
    // Not on every lunge — that becomes a tic — and never twice in a row:
    // roughly one in three, then five seconds of quiet. Sitting well under the
    // impacts in the mix, because this is a person in the scene, not a sound
    // effect bolted to a button.
    const now = nowMs();
    if (now - lastLungeVoice < 5000) return;
    if (Math.random() > 0.34) return;
    lastLungeVoice = now;
    const effort = Math.random() < 0.25;
    voiceSay(effort ? 'grunt' : 'pain', {
      gain: effort ? 0.14 : 0.19,
      rate: voiceRate(0.02) * 0.92,
      gate: 2200,
      delay: 0.05 + Math.random() * 0.08,
    });
  }

  /**
   * A body lying hurt: a groan, a grunt, and the breath around it.
   *
   * This is not an impact sound. It is the person in the scene, so it sits under
   * everything else and never lands on a beat the ear can count. `level` is 0..1:
   * how badly the launch has hurt them, which sets the gap, the pitch, the gain
   * and how much air is in the voice. A body with three broken bones complains
   * about twice as often as one that has only been knocked about.
   */
  let lastAche = -1e9;
  function ache(level = 0.5, { pan = 0, delay = 0 } = {}) {
    if (!ctx) return false;
    const p = clamp01(level);
    const now = nowMs();
    const gapMs = 3600 - p * 2100;
    if (now - lastAche < gapMs) return false;
    lastAche = now;
    // a groan is the default; a grunt is the shorter, more effortful one
    const kind = Math.random() < 0.6 ? 'pain' : 'grunt';
    const said = voiceSay(kind, {
      gain: 0.13 + p * 0.17,
      rate: voiceRate(0.03) * (0.9 + Math.random() * 0.1),
      pan,
      gate: 1400,
      delay,
    });
    hurtBreath(p, { pan, delay });
    return said;
  }

  /** The air around a groan: a short, low exhale, so the voice has a body under it. */
  function hurtBreath(level = 0.5, { pan = 0, delay = 0 } = {}) {
    if (!ctx) return;
    if (!mix.gate('hurtBreath', 2400)) return;
    const p = clamp01(level);
    noise({
      dur: 0.42 + p * 0.3,
      gain: 0.022 + p * 0.03,
      freq: 620 - p * 180,
      to: 240,
      type: 'bandpass',
      q: 1.6,
      pan,
      when: delay,
      priority: 0,
    });
    tone({
      freq: 118 - p * 22,
      to: 86,
      dur: 0.34,
      gain: 0.02 + p * 0.02,
      type: 'sine',
      pan,
      when: delay,
      priority: 0,
    });
  }

  /**
   * A hurt body turning over on the road: a soft scrape, not a skid.
   *
   * It is the same recorded slide the tumble uses, at half its gain and on the
   * lowest priority, so it sits well under the impacts. A body rolling over is
   * a small sound next to a body hitting a car.
   */
  let lastScrape = -1e9;
  function scrape(level = 0.6, { pan = 0 } = {}) {
    if (!ctx) return false;
    const p = clamp01(level);
    const now = nowMs();
    if (now - lastScrape < 900) return false;
    lastScrape = now;
    if (bank) {
      bank.play('body:slide', {
        gain: 0.06 + p * 0.07,
        rate: 0.86 + Math.random() * 0.12,
        pan,
        priority: 0,
        jitter: 0.07,
      });
    }
    // the grit under the body, so the scrape has a floor to it
    noise({
      dur: 0.34 + p * 0.22,
      gain: 0.014 + p * 0.012,
      freq: 820,
      to: 240,
      type: 'bandpass',
      q: 1.5,
      pan,
      priority: 0,
    });
    return true;
  }

  /**
   * The effort of trying to get up: a breath in, then a grunt as the chest rises.
   * Both are quiet — this is a person on the ground, not a collision.
   */
  let lastStrain = -1e9;
  function strain(level = 0.6, { pan = 0 } = {}) {
    if (!ctx) return false;
    const p = clamp01(level);
    const now = nowMs();
    if (now - lastStrain < 1500) return false;
    lastStrain = now;
    hurtBreath(p, { pan });
    voiceSay('grunt', {
      gain: 0.09 + p * 0.07,
      rate: voiceRate(0.02) * 0.95,
      pan,
      gate: 900,
      delay: 0.16,
      priority: 1,
    });
    return true;
  }

  /**
   * Giving up: a small, short whimper, then a breath out. The quietest thing the
   * body does, and always under the impact sounds.
   */
  let lastWhimper = -1e9;
  function whimper(level = 0.5, { pan = 0 } = {}) {
    if (!ctx) return false;
    const p = clamp01(level);
    const now = nowMs();
    if (now - lastWhimper < 1200) return false;
    lastWhimper = now;
    voiceSay('pain', {
      gain: 0.07 + p * 0.06,
      rate: voiceRate(0.04) * 1.06,
      pan,
      gate: 900,
      delay: 0.02,
      priority: 0,
    });
    hurtBreath(p * 0.8, { pan, delay: 0.22 });
    return true;
  }

  /**
   * A body part hit something. Rank 0..3 is the strength, part picks the pitch,
   * surface picks the material. Rank 2+ ducks the city and silences light knocks
   * for a moment, so a big collision reads.
   */
  function thump(rank = 1, part = 'torso', surface = 'road') {
    if (!ctx) return;
    const p = Math.max(0, Math.min(3, rank));
    const head = part === 'head';
    const heavy = p >= 2;
    const now = nowMs();

    if (!mix.gate(heavy ? 'thump:heavy' : 'thump:light', heavy ? 40 : 95)) return;
    if (!heavy && now - lastHeavy < 160) return;
    if (heavy) {
      lastHeavy = now;
      duck(0.6, 380);
    }

    // a recorded body hit, with the surface under it, before any synth
    if (sampleThump(p, head, surface)) return;

    const base = (head ? 300 : 165) - p * 24 + rnd(-14, 14);
    tone({
      freq: base,
      to: base * 0.45,
      dur: 0.13 + p * 0.07,
      gain: 0.05 + p * 0.055,
      type: head ? 'triangle' : 'sine',
      curve: 0.004,
      priority: heavy ? 2 : 1,
    });
    noise({
      dur: 0.04 + p * 0.03,
      gain: 0.035 + p * 0.03,
      freq: 700 + p * 500,
      to: 180,
      type: 'bandpass',
      q: 1.1,
      priority: heavy ? 2 : 1,
    });

    // the material answers, brighter on metal and glass, wetter in water
    switch (surface) {
      case 'metal':
        tone({ freq: 1450 + rnd(-120, 220), dur: 0.4, gain: 0.045 + p * 0.01, type: 'triangle', priority: 2 });
        noise({ dur: 0.05, gain: 0.09, freq: 4200, to: 1800, type: 'highpass', priority: 2 });
        break;
      case 'vehicle':
        noise({ dur: 0.18, gain: 0.14 + p * 0.02, freq: 1800, to: 260, type: 'bandpass', q: 1.1, priority: 2 });
        tone({ freq: 190, to: 70, dur: 0.25, gain: 0.12, type: 'square', priority: 2 });
        break;
      case 'wood':
        noise({ dur: 0.06, gain: 0.1, freq: 2200, to: 700, type: 'bandpass', q: 2 });
        break;
      case 'glass':
        glassTinkle(0.7);
        break;
      case 'water':
        noise({ dur: 0.3, gain: 0.16, freq: 1400, to: 300, type: 'lowpass' });
        tone({ freq: 320, to: 110, dur: 0.26, gain: 0.1, type: 'sine', when: 0.01 });
        break;
      case 'cloth':
        cloth(0.5);
        break;
      case 'foliage':
        noise({ dur: 0.18, gain: 0.09, freq: 1600, to: 500, type: 'bandpass', q: 0.7 });
        break;
      case 'flesh':
        break;
      default:
        // road: grit and a little high tick
        noise({ dur: 0.05 + p * 0.02, gain: 0.06 + p * 0.025, freq: 1100, to: 260, type: 'bandpass', q: 1.4 });
    }
  }

  /**
   * Bone giving way: a dry snap over the body's own thud, louder for a shattered
   * bone than a crack. It plays under the impact that broke it, never over it.
   */
  function crack(rank = 1) {
    if (!ctx) return;
    const p = Math.max(1, Math.min(3, Math.round(rank) || 1));
    if (!mix.gate('crack', 60)) return;
    noise({
      dur: 0.05 + p * 0.012,
      gain: 0.1 + p * 0.03,
      freq: 3200 - p * 400,
      to: 900,
      type: 'bandpass',
      q: 2.4,
      priority: 2,
    });
    tone({ freq: 210 + p * 30, to: 90, dur: 0.11 + p * 0.03, gain: 0.06 + p * 0.02, type: 'triangle', priority: 2 });
    if (p >= 2) noise({ dur: 0.09, gain: 0.05, freq: 1500, to: 500, type: 'bandpass', q: 1.2, when: 0.055, priority: 1 });
    if (p >= 3) noise({ dur: 0.12, gain: 0.045, freq: 1100, to: 380, type: 'bandpass', q: 1, when: 0.1, priority: 1 });
  }

  /** Wood, panel or glass coming apart. Heavier than the impact that broke it. */
  function breakSound(kind = 'wood', strength = 1) {
    if (!ctx) return;
    const s = Math.max(0.5, Math.min(3, Number(strength) || 1));
    const priority = 2;
    if (!mix.gate(`break:${kind}`, kind === 'glass' ? 70 : 95)) return;
    if (!mix.gate('break', 55)) return;
    duck(0.62, 420);
    if (bank) {
      // what the material does after it gives way: shards, splinters, rubble,
      // or a bent panel falling
      if (kind === 'glass') bank.play('dst:glass', { gain: 0.5, delay: 0.14, priority: 2, rate: rnd(1.0, 1.2) });
      else if (kind === 'stone' || kind === 'concrete') bank.play('dst:rubble', { gain: 0.75, priority: 2 });
      else if (kind === 'metal') bank.play('dst:metal_fall', { gain: 0.5, delay: 0.08, priority: 2 });
      else {
        bank.play('dst:splinter', { gain: 0.5, delay: 0.02, priority: 2 });
        bank.play('dst:metal_fall', { gain: 0.22, delay: 0.24, priority: 1 });
      }
    }
    if (sampleBreak(kind, s)) return;
    const k = 0.85 + s * 0.15;

    if (kind === 'glass') {
      glassTinkle(1.3);
      noise({ dur: 0.4, gain: 0.2, freq: 5200, to: 2200, type: 'highpass', priority });
      for (let i = 0; i < 5; i += 1) {
        tone({ freq: rnd(1800, 4200), dur: 0.28, gain: 0.025, type: 'sine', when: i * 0.03, priority });
      }
      return;
    }

    if (kind === 'stone' || kind === 'concrete') {
      // masonry: a low crump, grit, then chunks hitting the ground
      noise({ dur: 0.24, gain: 0.34 * k, freq: 900, to: 180, type: 'lowpass', priority });
      tone({ freq: 84, to: 32, dur: 0.36, gain: 0.3, type: 'sine', priority });
      for (let i = 0; i < 4; i += 1) {
        noise({ dur: rnd(0.05, 0.12), gain: 0.09, freq: rnd(1200, 2600), to: 480, type: 'bandpass', when: 0.1 + i * 0.07, q: 1.6 });
      }
      return;
    }

    if (kind === 'panel') {
      // a barrier: the boards snap, then clatter down
      noise({ dur: 0.09, gain: 0.3 * k, freq: 2600, to: 900, type: 'bandpass', q: 1.6, priority });
      tone({ freq: 190, to: 70, dur: 0.2, gain: 0.22, type: 'triangle', priority });
      clatter(0.8);
      return;
    }

    // wood: a dry crack, splinters, and the pieces hitting the road
    noise({ dur: 0.1, gain: 0.32 * k, freq: 2400, to: 600, type: 'bandpass', q: 1.4, priority });
    tone({ freq: 150, to: 55, dur: 0.22, gain: 0.24, type: 'triangle', priority });
    for (let i = 0; i < 3; i += 1) {
      noise({ dur: 0.05, gain: 0.09, freq: 1800 + i * 400, to: 700, type: 'bandpass', when: 0.04 + i * 0.04, q: 2 });
    }
    noise({ dur: 0.2, gain: 0.08, freq: 420, to: 180, type: 'lowpass', when: 0.12 });
  }

  /** Something heavy tipped over: wood clatters, metal rings, everything thumps. */
  function topple(type = 'wood') {
    if (!ctx) return;
    if (!mix.gate('topple', 75)) return;
    const surface = surfaceOf(type);
    const k = 0.85;
    const fall = surface === 'metal' ? 'breaks:metal' : surface === 'glass' ? 'breaks:glass' : 'breaks:wooden';
    if (bank && bank.play(fall, { gain: 0.5, priority: 1, jitter: 0.09 })) {
      bank.play('impacts:generic_l', { gain: 0.2, delay: 0.06, priority: 1 });
      if (surface === 'metal') bank.play('dst:metal_fall', { gain: 0.5, delay: 0.1, priority: 1, rate: 0.95 });
      else if (surface === 'wood') {
        bank.play('dst:splinter', { gain: 0.4, delay: 0.04, priority: 1 });
        bank.play('dst:rattle', { gain: 0.22, delay: 0.2, priority: 0, rate: 0.92 });
      } else if (surface === 'glass') bank.play('dst:glass', { gain: 0.5, delay: 0.12, priority: 1 });
      else if (surface === 'foliage') bank.play('nat:leaves', { gain: 0.5, delay: 0.04, priority: 1 });
      return;
    }
    if (surface === 'metal') {
      clang([300, 470, 700, 980], 0.6, k);
      noise({ dur: 0.3, gain: 0.12, freq: 900, to: 200, type: 'bandpass', q: 0.9 });
    } else if (surface === 'glass') {
      glassTinkle(0.8);
    } else {
      clatter(k);
      tone({ freq: 120, to: 48, dur: 0.3, gain: 0.18, type: 'sine' });
      noise({ dur: 0.24, gain: 0.14, freq: 700, to: 180, type: 'bandpass', q: 1 });
    }
  }

  /** A barrel or bin rolling along the road: a soft, low wheel of noise. */
  function roll(type = 'barrel') {
    if (!ctx) return;
    if (!mix.gate('roll', 110)) return;
    const metal = surfaceOf(type) === 'metal';
    noise({ dur: 0.34, gain: 0.06, freq: metal ? 700 : 300, to: metal ? 420 : 220, type: 'bandpass', q: metal ? 2.4 : 0.8, priority: 0 });
    if (metal) {
      tone({ freq: 240 + rnd(-30, 30), to: 190, dur: 0.22, gain: 0.03, type: 'triangle', priority: 0 });
    }
  }

  /** An object dropped or thrown landing: the material's own small impact. */
  function drop(type = 'crate', strength = 1) {
    if (!ctx) return;
    const s = Math.max(0.3, Math.min(2, Number(strength) || 1));
    if (!mix.gate('drop', 45)) return;
    if (!mix.gate(`drop:${type}`, 120)) return;
    const surface = surfaceOf(type);
    if (sampleImpact(type, 0.6 + s * 0.4, rnd(-0.3, 0.3))) {
      if (bank) {
        if (surface === 'metal') bank.play('dst:metal_fall', { gain: 0.3, delay: 0.05, priority: 1, rate: rnd(0.95, 1.1) });
        else if (surface === 'glass') bank.play('dst:glass', { gain: 0.4, delay: 0.07, priority: 1 });
        else if (surface === 'foliage') bank.play('nat:leaves', { gain: 0.45, delay: 0.03, priority: 1 });
      }
      return;
    }
    noise({ dur: 0.09, gain: 0.1 + s * 0.06, freq: surface === 'metal' ? 2600 : 1400, to: 400, type: 'bandpass', q: 1.4 });
    tone({ freq: 110 + rnd(-10, 10), to: 55, dur: 0.12 + s * 0.05, gain: 0.06 + s * 0.05, type: 'sine' });
    if (surface === 'glass') glassTinkle(0.5);
    if (surface === 'metal') tone({ freq: 900 + rnd(-90, 90), dur: 0.24, gain: 0.03, type: 'triangle' });
  }

  /** A car taking a body: the chassis, the panels and the suspension, all at once. */
  function vehicleHit(strength = 1) {
    if (!ctx) return;
    const s = Math.max(0.5, Math.min(3, Number(strength) || 1));
    if (!mix.gate('vehicle-hit', 90)) return;
    duck(0.6, 420);
    const k = 0.9 + s * 0.12;
    if (sampleVehicle(s)) {
      // the engine catches, then a window goes if the hit was hard enough
      bank.play('veh:engine', { gain: 0.32, delay: 0.1, rate: 0.92, priority: 1 });
      if (s >= 1.5) bank.play('dst:glass', { gain: 0.4, delay: 0.18, rate: 1.15, priority: 1 });
      return;
    }
    noise({ dur: 0.22, gain: 0.26 * k, freq: 1500, to: 180, type: 'bandpass', q: 1, priority: 2 });
    tone({ freq: 96, to: 42, dur: 0.3, gain: 0.26 * k, type: 'square', priority: 2 });
    tone({ freq: 240, to: 150, dur: 0.35, gain: 0.09, type: 'triangle', when: 0.01, priority: 2 });
    noise({ dur: 0.3, gain: 0.1, freq: 280, to: 90, type: 'lowpass', priority: 2 });
    // a hard enough hit loses a window and flexes a panel
    if (s >= 1.6) {
      for (let i = 0; i < 3; i += 1) {
        tone({ freq: rnd(2000, 3600), dur: 0.24, gain: 0.025, type: 'sine', when: 0.06 + i * 0.03, priority: 2 });
      }
      clang([520, 780], 0.4, 0.5);
    }
  }

  /** Bumped parked car alarm. Only one in the block at a time, or it is chaos. */
  function alarm() {
    if (!ctx) return;
    if (!mix.gate('alarm', 3200)) return;
    carAlarm();
  }

  /**
   * An explosion. The caller says how big it is: a canister popping is 0.6, a
   * chimney going up is 1.6. Each one draws a different take at a different
   * pitch, and a heavy one adds a deeper layer, an echo off the blocks, a
   * debris tail and a rubble settle, so two explosions are never the same event.
   * Under all of it sits a synthesised sub: that is what makes a bang land in
   * the chest, and it costs nothing from the phone's budget.
   */
  function boom(size = 1) {
    if (!ctx) return;
    const s = Math.max(0.4, Math.min(2, Number(size) || 1));
    const heavy = s >= 1.4;
    const small = s <= 0.85;
    if (!mix.gate('boom', heavy ? 55 : small ? 35 : 45)) return;
    const k = 0.75 + s * 0.25;
    const pan = rnd(-0.35, 0.35);
    duck(heavy ? 0.4 : small ? 0.68 : 0.55, heavy ? 950 : 650);

    if (bank) {
      const played = bank.play(small ? 'fx:pop' : heavy ? 'fx:heavy' : 'fx:blast', {
        gain: (small ? 0.75 : heavy ? 0.95 : 0.85) * k,
        rate: heavy ? rnd(0.82, 0.92) : rnd(0.94, 1.1),
        pan,
        priority: 3,
      });
      if (played) {
        if (heavy) {
          bank.play('fx:heavy', { gain: 0.5, rate: rnd(0.7, 0.78), pan: -pan, delay: 0.03, priority: 3 });
          bank.play('fx:far', { gain: 0.6, delay: rnd(0.35, 0.6), pan: rnd(-0.85, 0.85), priority: 2 });
          bank.play('fx:crackle', { gain: 0.45, delay: rnd(0.5, 0.9), pan, priority: 1 });
          bank.play('dst:rubble', { gain: 0.5, delay: 0.4, pan, priority: 2 });
        } else if (!small) {
          bank.play('fx:far', { gain: 0.3, delay: rnd(0.3, 0.55), pan: rnd(-0.7, 0.7), priority: 1 });
          bank.play('fx:crackle', { gain: 0.3, delay: rnd(0.3, 0.6), pan, priority: 1 });
        } else {
          bank.play('fx:pop', { gain: 0.35, delay: rnd(0.06, 0.16), rate: rnd(1.1, 1.3), pan: -pan, priority: 1 });
        }
        tone({ freq: 104, to: 30, dur: heavy ? 1.3 : 0.9, gain: (heavy ? 0.5 : 0.34) * k, type: 'sine', priority: 3, pan });
        noise({ dur: heavy ? 1.1 : 0.6, gain: (heavy ? 0.34 : 0.22) * k, freq: 1200, to: 110, type: 'lowpass', q: 0.8, priority: 3, pan });
        return;
      }
    }

    if (bank && bank.play('breaks:explosion', { gain: 0.8, priority: 3 })) {
      duck(0.45, 700);
      return;
    }
    duck(0.45, 700);
    noise({ dur: 0.9, gain: 0.5, freq: 1400, to: 120, type: 'lowpass', q: 0.8, priority: 3 });
    tone({ freq: 110, to: 28, dur: 1.1, gain: 0.42, type: 'sine', priority: 3 });
    tone({ freq: 70, to: 22, dur: 0.8, gain: 0.3, type: 'triangle', when: 0.04, priority: 3 });
    for (let i = 0; i < 5; i += 1) {
      noise({ dur: 0.14, gain: 0.09, freq: 900 - i * 120, to: 300, type: 'bandpass', when: 0.12 + i * 0.08, q: 1.4, priority: 2 });
    }
  }

  /**
   * A firework shell leaving the rack: the pop of the lift charge, then a whistle
   * that climbs and thins as the shell goes up.
   */
  function fireworkLaunch(pan = 0) {
    if (!ctx) return;
    if (!mix.gate('fwlaunch', 55)) return;
    noise({ dur: 0.12, gain: 0.2, freq: 1600, to: 520, type: 'bandpass', q: 1.3, pan, priority: 2 });
    tone({ freq: rnd(360, 440), to: rnd(1250, 1550), dur: 1.05, gain: 0.11, type: 'sine', pan, priority: 1 });
    noise({ dur: 1.0, gain: 0.04, freq: 2600, to: 950, type: 'bandpass', q: 2.2, pan, priority: 1 });
    // the lift charge: a short thump under the pop, felt as much as heard
    tone({ freq: 120, to: 48, dur: 0.22, gain: 0.1, type: 'sine', pan, priority: 2 });
  }

  /**
   * A shell bursting high over the castle. Four layers: the crack of the lift, a
   * low body under it, a scatter of soft ticks and, for a willow, a long falling
   * hiss. The size of the shell sets the weight of all four.
   */
  function fireworkBurst(size = 1, kind = 'peony') {
    if (!ctx) return;
    const s = Math.max(0.6, Math.min(1.6, Number(size) || 1));
    if (!mix.gate('fwburst', 26)) return;
    const pan = rnd(-0.55, 0.55);
    duck(0.55, 520);
    if (bank) {
      bank.play('fx:blast', { gain: 0.48 + s * 0.3, rate: rnd(0.86, 1.02), pan, priority: 2 });
      bank.play('fx:far', { gain: 0.32, delay: rnd(0.25, 0.55), pan: rnd(-0.95, 0.95), priority: 1 });
      bank.play('fx:crackle', {
        gain: kind === 'crackle' ? 0.62 : 0.3,
        delay: rnd(0.18, 0.4),
        rate: rnd(0.9, 1.2),
        pan,
        priority: 1,
      });
    }
    // the crack at the shell, then the weight under it, then the long roll away
    noise({ dur: 0.08, gain: 0.22 * s, freq: 6200, to: 2200, type: 'highpass', pan, priority: 2 });
    tone({ freq: 96, to: 26, dur: 0.75, gain: 0.26 * s, type: 'sine', pan, priority: 2 });
    tone({ freq: 58, to: 19, dur: 1.15, gain: 0.2 * s, type: 'sine', when: 0.02, pan, priority: 1 });
    noise({ dur: 0.6, gain: 0.18 * s, freq: 2300, to: 180, type: 'bandpass', q: 0.7, pan, priority: 2 });
    noise({ dur: 1.6, gain: 0.06 * s, freq: 420, to: 90, type: 'lowpass', when: 0.2, pan, priority: 1 });
    // the tail: sparks ticking down over about a second
    const ticks = kind === 'willow' ? 18 : kind === 'crackle' ? 26 : 11;
    for (let i = 0; i < ticks; i += 1) {
      noise({
        dur: 0.05,
        gain: 0.024 + Math.random() * 0.045,
        freq: rnd(2200, 5800),
        type: 'bandpass',
        q: 3,
        when: 0.1 + Math.random() * 1.15,
        pan: rnd(-0.85, 0.85),
        priority: 0,
      });
    }
    if (kind === 'willow') {
      tone({ freq: rnd(900, 1300), to: rnd(300, 470), dur: 1.9, gain: 0.04, type: 'sine', pan, priority: 0 });
    }
  }

  /**
   * The end of the show: one long rolling rumble under a run of shells, so the
   * finale lands as a wall of sound instead of a row of separate pops.
   */
  function fireworkFinale(hold = 2.4) {
    if (!ctx) return;
    if (!mix.gate('fwfinale', 800)) return;
    duck(0.4, 1200);
    noise({ dur: hold, gain: 0.16, freq: 320, to: 60, type: 'lowpass', priority: 2 });
    noise({ dur: hold * 0.8, gain: 0.05, freq: 2400, to: 400, type: 'bandpass', q: 0.6, when: 0.1, priority: 1 });
    for (let i = 0; i < 5; i += 1) {
      tone({ freq: 70 - i * 6, to: 20, dur: 0.7, gain: 0.12, type: 'sine', when: i * 0.22, priority: 1 });
    }
  }

  /** The body going into the water. */
  function splash(size = 1) {
    if (!ctx) return;
    if (!mix.gate('splash', 200)) return;
    const k = Math.max(0.5, Math.min(2, size));
    if (bank && bank.play('water:splash', {
      gain: 0.3 + k * 0.28,
      rate: 1.18 - k * 0.16,
      priority: 2,
      jitter: 0.07,
    })) {
      duck(0.75, 380);
      // coming up for air, a beat after the water takes the body
      voiceSay('swim', { gain: 0.24, gate: 1400, delay: 0.1 });
      return;
    }
    noise({ dur: 0.5, gain: 0.26 * k, freq: 2400, to: 500, type: 'bandpass', q: 0.7, priority: 2 });
    noise({ dur: 0.4, gain: 0.22 * k, freq: 800, to: 150, type: 'lowpass', priority: 2 });
    tone({ freq: 380, to: 90, dur: 0.3, gain: 0.12, type: 'sine', priority: 2 });
    for (let i = 0; i < 3; i += 1) {
      tone({ freq: rnd(500, 900), to: rnd(300, 600), dur: 0.09, gain: 0.03, type: 'sine', when: 0.18 + i * 0.13, priority: 0 });
    }
    voiceSay('swim', { gain: 0.24, gate: 1400, delay: 0.1 });
    duck(0.75, 380);
  }

  /* -------------------------------------------------------------- UI + score */

  /** Menu and HUD feedback. Quiet, short, and never over the world. */
  function ui(kind = 'tap') {
    if (!ctx) return;
    if (!mix.gate('ui', 45)) return;
    const bus = 'ui';
    const take =
      kind === 'start' ? 'confirmation'
      : kind === 'back' ? 'back'
      : kind === 'select' ? 'select'
      : kind === 'pause' ? 'close'
      : 'click';
    if (bank && bank.play(`ui:${take}`, {
      gain: kind === 'start' ? 1 : 0.7,
      bus,
      priority: 0,
      jitter: 0.03,
    })) return;
    switch (kind) {
      case 'start':
        tone({ freq: 520, dur: 0.06, gain: 0.06, type: 'triangle', bus, priority: 0 });
        tone({ freq: 780, dur: 0.08, gain: 0.05, type: 'sine', when: 0.05, bus, priority: 0 });
        tone({ freq: 1040, dur: 0.12, gain: 0.035, type: 'sine', when: 0.1, bus, priority: 0 });
        break;
      case 'back':
        tone({ freq: 560, to: 380, dur: 0.1, gain: 0.055, type: 'triangle', bus, priority: 0 });
        break;
      case 'select':
        tone({ freq: 820, dur: 0.045, gain: 0.045, type: 'sine', bus, priority: 0 });
        noise({ dur: 0.02, gain: 0.03, freq: 3200, type: 'highpass', bus, priority: 0 });
        break;
      case 'pause':
        tone({ freq: 440, to: 300, dur: 0.12, gain: 0.05, type: 'triangle', bus, priority: 0 });
        break;
      default:
        // tap: a tiny wooden click
        noise({ dur: 0.022, gain: 0.045, freq: 3000, to: 1600, type: 'highpass', bus, priority: 0 });
        tone({ freq: 900, to: 620, dur: 0.04, gain: 0.03, type: 'sine', bus, priority: 0 });
    }
  }

  /**
   * A pane of glass for the menus.
   *
   * Every button in the hub and on the pause card breaks one, on every press. It
   * is the joke that tells a new player the menus are part of the game, and it is
   * deliberately kept out of gameplay: a player presses PAUSE or RETRY in the
   * middle of a shot, and a smash there would fight the world instead of scoring
   * a joke. The break is a real recording from the library, with four bright
   * shards on top so the smash has a tail instead of a thud.
   */
  function glass() {
    if (!ctx) return;
    if (!mix.gate('ui', 70)) return;
    const played = bank && bank.play('breaks:glass', {
      gain: 0.5,
      bus: 'ui',
      priority: 1,
      jitter: 0.1,
      rate: rnd(0.92, 1.1),
    });
    if (!played) {
      // no sample loaded: a bright crash built from a noise burst and a fall
      noise({ dur: 0.18, gain: 0.14, freq: 5200, to: 2200, type: 'highpass', bus: 'ui', priority: 1 });
      tone({ freq: 2600, to: 900, dur: 0.14, gain: 0.05, type: 'triangle', bus: 'ui', priority: 1 });
    }
    for (let i = 0; i < 4; i += 1) {
      tone({
        freq: 2400 + i * 540 + rnd(-80, 80),
        dur: 0.2 + i * 0.04,
        gain: 0.028,
        type: 'sine',
        when: 0.02 + i * 0.02,
        bus: 'ui',
        priority: 1,
      });
    }
  }

  /** A combo step: the pitch climbs with the multiplier, so a chain sings. */
  function combo(multiplier = 1.5) {
    if (!ctx) return;
    if (!mix.gate('combo', 90)) return;
    const m = Math.max(1, Math.min(8, Number(multiplier) || 1));
    const base = 420 * (1 + (m - 1) * 0.14);
    tone({ freq: base, dur: 0.07, gain: 0.06, type: 'triangle', priority: 0 });
    tone({ freq: base * 1.5, dur: 0.1, gain: 0.04, type: 'sine', when: 0.045, priority: 0 });
  }

  /**
   * A sector divider going past the pointer on the daily prize wheel. Not a hit:
   * a dry wooden tick with a little mechanism under it, quiet enough to live
   * behind the fairground bed. Its own 42 ms gate means even a wheel sent
   * spinning by a hard landing cannot machine-gun the mixer, and the pitch
   * follows `speed` (0-1 of the wheel's top speed), so a slowing wheel sounds
   * like one instead of clicking at the same note until it stops.
   */
  function wheelTick(speed = 1) {
    ensure();
    if (!ctx) return;
    if (!mix.gate('wheelTick', 42)) return;
    const rate = Math.max(0, Math.min(1.4, Number.isFinite(speed) ? speed : 1));
    const bus = 'amb';
    const freq = 1450 + rate * 620;
    // the flapper on the divider: a short band-passed snap
    noise({ dur: 0.026, gain: 0.042 + rate * 0.02, freq, to: freq * 0.6, type: 'bandpass', q: 4.2, bus, priority: 0 });
    // the wheel's mass under it, so the tick has a body and not just a hiss
    tone({ freq: freq * 0.42, to: freq * 0.3, dur: 0.05, gain: 0.016, type: 'triangle', bus, priority: 0 });
  }

  /** Every thousand points: a small chime, not a fanfare. */
  function milestone() {
    if (!ctx) return;
    if (!mix.gate('milestone', 700)) return;
    tone({ freq: 660, dur: 0.09, gain: 0.07, type: 'triangle', priority: 1 });
    tone({ freq: 990, dur: 0.13, gain: 0.05, type: 'sine', when: 0.09, priority: 1 });
  }

  /* ---------------------------------------------------------------- ambience */

  function honk() {
    // a car horn: two-note buzz, sometimes right next to you, sometimes blocks away
    const pan = rnd(-0.95, 0.95);
    const near = Math.random() < 0.38;
    const base = 300 + Math.random() * 170;
    const level = near ? 0.115 : 0.055;
    const cutoff = near ? 3200 : 1100 + Math.random() * 600;
    const long = Math.random() < 0.22;
    const beeps = long ? 1 : Math.random() < 0.55 ? 1 : Math.random() < 0.75 ? 2 : 3;
    const len = long ? 0.6 + Math.random() * 0.45 : 0.1 + Math.random() * 0.13;
    const gap = 0.19 + Math.random() * 0.09;

    for (let i = 0; i < beeps; i += 1) {
      const at = i * gap;
      tone({ freq: base, dur: len, gain: level, type: 'sawtooth', when: at, pan, cutoff, curve: 0.014, bus: 'amb', priority: 0 });
      tone({ freq: base * 1.26, dur: len * 0.95, gain: level * 0.55, type: 'sawtooth', when: at + 0.006, pan, cutoff, curve: 0.014, bus: 'amb', priority: 0 });
      tone({ freq: base * 0.5, dur: len * 0.9, gain: level * 0.3, type: 'square', when: at, pan, cutoff: cutoff * 0.6, curve: 0.014, bus: 'amb', priority: 0 });
    }
  }

  function siren() {
    const pan = rnd(-0.7, 0.7);
    for (let i = 0; i < 3; i += 1) {
      tone({ freq: 700, to: 980, dur: 0.55, gain: 0.035, type: 'sine', when: i * 1.1, pan, bus: 'amb', priority: 0 });
      tone({ freq: 980, to: 700, dur: 0.55, gain: 0.03, type: 'sine', when: i * 1.1 + 0.55, pan, bus: 'amb', priority: 0 });
    }
  }

  function traffic() {
    const pan = rnd(-0.9, 0.9);
    noise({ dur: 2.6, gain: 0.07, freq: 260, to: 900, type: 'bandpass', q: 0.6, pan, bus: 'amb', priority: 0 });
    noise({ dur: 2.6, gain: 0.05, freq: 1400, to: 260, type: 'bandpass', q: 0.6, when: 0.05, pan, bus: 'amb', priority: 0 });
  }

  function dog() {
    const pan = rnd(-0.7, 0.7);
    for (let i = 0; i < 2; i += 1) {
      noise({ dur: 0.11, gain: 0.09, freq: 620, to: 320, type: 'bandpass', when: i * 0.24, q: 1.6, pan, bus: 'amb', priority: 0 });
    }
  }

  /** A road drill somewhere off down the block: the city never stops building. */
  function roadworks() {
    const pan = rnd(-0.6, 0.6);
    for (let i = 0; i < 6; i += 1) {
      noise({ dur: 0.07, gain: 0.05, freq: 1500, to: 700, type: 'bandpass', q: 2.2, when: i * 0.13, pan, bus: 'amb', priority: 0 });
      tone({ freq: 120, to: 90, dur: 0.06, gain: 0.03, type: 'square', when: i * 0.13, pan, bus: 'amb', priority: 0 });
    }
    tone({ freq: 1800, to: 1500, dur: 0.3, gain: 0.018, type: 'triangle', when: 0.9, pan, bus: 'amb', priority: 0 });
  }

  /** Two people talking on the far pavement: formless, but it reads as a crowd. */
  function chatter() {
    const pan = rnd(-0.8, 0.8);
    for (let i = 0; i < 5; i += 1) {
      tone({ freq: 210 + Math.random() * 120, to: 190 + Math.random() * 90, dur: 0.09, gain: 0.012, type: 'sawtooth', when: i * 0.16, cutoff: 700, pan, bus: 'amb', priority: 0 });
    }
  }

  function ambienceTick() {
    const r = Math.random();
    if (r < 0.52) honk();
    else if (r < 0.72) traffic();
    else if (r < 0.8) dog();
    else if (r < 0.87) roadworks();
    else if (r < 0.95) chatter();
    else siren();
  }

  /**
   * The first two seconds of a level belong to the place, not the player: the
   * crowd leans in, a car goes past, a gull complains. It is a flourish, not an
   * effect — quiet, behind everything, gone before the first pull.
   */
  function arrive(kind = 'street') {
    ensure();
    if (!ctx) return;
    // a level can boot before the first gesture: hold the flourish until the
    // browser lets the graph run rather than losing it
    if (ctx.state !== 'running') {
      onRunning(() => arrive(kind));
      return;
    }
    if (!mix.gate('arrive', 5000)) return;
    if (kind === 'park') {
      if (bank) {
        bank.play('wp:crowd', { gain: 0.42, rate: 0.95, bus: 'amb', priority: 1, jitter: 0.02 });
        bank.play('water:splash', { gain: 0.26, delay: 0.55, bus: 'amb', priority: 1, jitter: 0.04 });
        bank.play('wp:whistle', { gain: 0.18, delay: 1.2, bus: 'amb', priority: 1, rate: 1.07 });
        bank.play('wp:kid', { gain: 0.2, delay: 1.9, bus: 'amb', priority: 1, jitter: 0.04 });
      }
      noise({ dur: 1.8, gain: 0.05, freq: 700, to: 2500, type: 'bandpass', q: 0.7, attack: 0.9, bus: 'amb', priority: 0 });
      return;
    }
    if (bank) {
      bank.play('veh:pass', { gain: 0.3, delay: 0.3, bus: 'amb', priority: 1, rate: 0.95 });
      bank.play('uj:birds', { gain: 0.22, delay: 0.8, bus: 'amb', priority: 1 });
      bank.play('uj:car', { gain: 0.26, delay: 1.1, bus: 'amb', priority: 1 });
      bank.play('uj:bell', { gain: 0.18, delay: 1.9, bus: 'amb', priority: 1, rate: 0.98 });
    }
    noise({ dur: 2, gain: 0.045, freq: 240, to: 900, type: 'lowpass', attack: 1, bus: 'amb', priority: 0 });
  }

  /**
   * The level's introduction: the sound of the card landing.
   *
   * Four things, in the order the eye sees them: air pulled in for a quarter of
   * a second, an impact with real weight when the letters hit, three short zaps
   * as the neon comes on and settles to a hum, and a sweep as the card leaves at
   * 2.4 s. It is over inside the card's three seconds and it ducks the park for
   * a beat, so the reminder is heard in front of the crowd.
   */
  function introSting() {
    ensure();
    if (!ctx) return;
    // a level can boot before the first gesture: hold it, once, rather than
    // losing the one sound that belongs to this load
    if (ctx.state !== 'running') {
      onRunning(() => introSting());
      return;
    }
    if (!mix.gate('intro', 1200)) return;
    // the riser
    noise({ dur: 0.26, gain: 0.15, freq: 420, to: 5200, type: 'bandpass', q: 1.2, attack: 0.19, priority: 2 });
    tone({ freq: 180, to: 760, dur: 0.24, gain: 0.08, type: 'sawtooth', cutoff: 2400, priority: 2 });
    // the impact: a sub drop and a metal crack together, then the room
    tone({ freq: 124, to: 33, dur: 0.6, gain: 0.3, type: 'sine', when: 0.24, curve: 0.004, priority: 2 });
    noise({ dur: 0.5, gain: 0.22, freq: 5200, to: 700, type: 'bandpass', q: 0.9, when: 0.24, priority: 2 });
    noise({ dur: 0.9, gain: 0.09, freq: 300, to: 120, type: 'lowpass', when: 0.25, priority: 1 });
    // the neon: three zaps, then the tube settling
    for (let i = 0; i < 3; i += 1) {
      tone({ freq: 960 - i * 70, dur: 0.06, gain: 0.055, type: 'square', cutoff: 3200, when: 0.32 + i * 0.05, priority: 1 });
    }
    tone({ freq: 62, dur: 1.1, gain: 0.045, type: 'sawtooth', cutoff: 190, when: 0.3, priority: 0 });
    // the exit
    noise({ dur: 0.5, gain: 0.075, freq: 600, to: 4200, type: 'bandpass', q: 1.4, when: 2.35, priority: 1 });
    duck(0.82, 420);
  }

  function startAmbient() {
    if (!ctx || ambientOn) return;
    ambientOn = true;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    lp.Q.value = 0.8;
    const rumble = ctx.createBiquadFilter();
    rumble.type = 'peaking';
    rumble.frequency.value = 90;
    rumble.gain.value = 9;
    const g = ctx.createGain();
    g.gain.value = 0.16;
    src.connect(lp);
    lp.connect(rumble);
    rumble.connect(g);
    g.connect(ambBus);
    src.start();

    // a second, mid-band layer so the street reads on a phone speaker too
    const air = ctx.createBufferSource();
    air.buffer = noiseBuf;
    air.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 620;
    band.Q.value = 0.6;
    const ag = ctx.createGain();
    ag.gain.value = 0.036;
    air.connect(band);
    band.connect(ag);
    ag.connect(ambBus);
    air.start();
    ambientNodes = [src, air];
    // and the real street underneath: a field recording of traffic, streamed
    streetLoop = bank ? bank.loop('ambience:city_traffic', { gain: 0.42 }) : null;

    const loop = () => {
      if (!ctx) return;
      ambienceTick();
      ambientTimer = window.setTimeout(loop, 1500 + Math.random() * 3200);
    };
    ambientTimer = window.setTimeout(loop, 500);
    startUrbanJungle();
  }

  // ---- Urban Jungle: a living city layered over the street bed -------------
  /*
   * One street recording would be a backdrop, not a city. Instead the block is
   * built from separate layers, each with its own slow breath so the mix moves:
   * a crowd around the corner, birds on the wires, rail behind the buildings,
   * air moving between the blocks, plant hum off a roof. Everything sits under
   * the traffic bed rather than replacing it.
   *
   * Passes and the railway are events on their own slower clock: a car, a bus, a
   * scooter, a site working, a siren going past, and now and then a train that
   * arrives, sounds its warning and leaves.
   */
  // Levels are kept deliberately under the effects: measured on the master, the
  // street should sit about 7 dB below a light impact so a footstep still reads.
  const UJ_LAYERS = [
    { name: 'crowd', key: 'uj:crowd', level: 0.45, hz: 0.031, depth: 0.22, fade: 4 },
    { name: 'birds', key: 'uj:birds', level: 0.22, hz: 0.047, depth: 0.45, fade: 5 },
    { name: 'rail', key: 'uj:rail', level: 0.27, hz: 0.023, depth: 0.3, fade: 5 },
    { name: 'wind', key: 'uj:wind', level: 0.18, hz: 0.017, depth: 0.35, fade: 6 },
    { name: 'hum', key: 'uj:hum', level: 0.15, hz: 0.037, depth: 0.25, fade: 4 },
  ];
  let ujOn = false;
  let ujHandles = null;
  let ujTimer = 0;
  let ujBreathTimer = 0;
  let ujRetryTimer = 0;
  let ujClock = 0;

  /** A train arriving from one side of the block, warning, then gone again. */
  function trainPass() {
    if (!bank) return;
    if (!mix.gate('train', 26000)) return;
    const pan = rnd(-0.6, 0.6);
    // distant bell first, then the horn, then the body of it: quiet and slow as
    // it comes, loudest and fastest as it crosses, quieter as it leaves
    bank.play('uj:bell', { gain: 0.28, pan: pan * 0.8, delay: 0.1, priority: 1, bus: 'amb' });
    bank.play('uj:warn', { gain: 0.4, pan, delay: 3.4, priority: 1, bus: 'amb' });
    bank.play('uj:train', { gain: 0.32, pan: pan * 0.7, delay: 5.2, priority: 1, rate: 0.93, bus: 'amb' });
    bank.play('uj:train', { gain: 0.5, pan, delay: 7.2, priority: 2, rate: 1.0, bus: 'amb' });
    bank.play('uj:train', { gain: 0.26, pan: pan * 0.6, delay: 10.4, priority: 1, rate: 1.05, bus: 'amb' });
    duck(0.88, 1400);
  }

  /** One thing happening in the block: a pass, a site, a siren, a train. */
  function ujEvent() {
    if (!ctx || !bank) return;
    const r = Math.random();
    // street traffic belongs to the ambience, not the effects: it has to duck
    // with the street and dim behind a menu, or a train horn lands at gameplay
    // volume in the middle of character select
    if (r < 0.3) bank.play('uj:car', { gain: 0.55, pan: rnd(-0.85, 0.85), priority: 1, bus: 'amb' });
    else if (r < 0.46) bank.play('uj:bus', { gain: 0.45, pan: rnd(-0.75, 0.75), priority: 1, rate: rnd(0.96, 1.04), bus: 'amb' });
    else if (r < 0.58) bank.play('veh:pass', { gain: 0.38, pan: rnd(-0.9, 0.9), priority: 1, bus: 'amb' });
    else if (r < 0.7) bank.play('uj:jack', { gain: 0.45, pan: rnd(-0.8, 0.8), delay: 0.1, priority: 1, bus: 'amb' });
    else if (r < 0.8) bank.play('uj:siren', { gain: 0.35, pan: rnd(-0.9, 0.9), priority: 1, bus: 'amb' });
    else if (r < 0.9) bank.play('uj:bell', { gain: 0.3, pan: rnd(-0.7, 0.7), priority: 1, bus: 'amb' });
    else trainPass();
  }

  function startUrbanJungle() {
    if (!ctx || ujOn) return;
    ujOn = true;
    ujClock = 0;
    // the beds are decoded takes, so they land a little after the stream: keep
    // trying for a few seconds rather than opening on a silent city
    // takes decode at different moments, so a layer joins the bed the moment its
    // buffer exists instead of waiting for the slowest one
    const attach = (attempt = 0) => {
      if (!ctx || !ujOn) return;
      if (!ujHandles) ujHandles = [];
      for (const layer of UJ_LAYERS) {
        if (ujHandles.some((entry) => entry.layer === layer)) continue;
        const h = bank ? bank.loopBuffer(layer.key, { gain: 0.0001, bus: 'amb', fade: 0.9 }) : null;
        if (!h) continue;
        h.setLevel(layer.level, Math.max(1.2, layer.fade));
        ujHandles.push({ layer, h });
      }
      const missing = UJ_LAYERS.length - ujHandles.length;
      if (missing > 0) {
        // a slow connection can still be decoding a minute in: keep the door open
        if (attempt < 120) ujRetryTimer = window.setTimeout(() => attach(attempt + 1), 700);
        if (!ujHandles.length) return;
      }
      if (ujBreathTimer) return;
      const breathe = () => {
        if (!ctx || !ujHandles) return;
        ujClock += 0.5;
        for (const { layer, h } of ujHandles) {
          const wave = Math.sin(ujClock * Math.PI * 2 * layer.hz + layer.name.length);
          h.setLevel(layer.level * (1 - layer.depth / 2 + (layer.depth / 2) * wave), 0.9);
        }
        ujBreathTimer = window.setTimeout(breathe, 500);
      };
      breathe();
      const tick = () => {
        if (!ctx || !ujOn) return;
        ujEvent();
        ujTimer = window.setTimeout(tick, 6000 + Math.random() * 9000);
      };
      ujTimer = window.setTimeout(tick, 2500);
    };
    attach();
  }

  function stopUrbanJungle() {
    ujOn = false;
    if (ujTimer) window.clearTimeout(ujTimer);
    if (ujBreathTimer) window.clearTimeout(ujBreathTimer);
    if (ujRetryTimer) window.clearTimeout(ujRetryTimer);
    ujTimer = 0;
    ujBreathTimer = 0;
    ujRetryTimer = 0;
    if (ujHandles) {
      for (const { h } of ujHandles) {
        try { h.stop(); } catch (e) { /* already gone */ }
      }
    }
    ujHandles = null;
  }

  // ---- the water park: pools, fountains and a crowd, not a street -------------
  let parkOn = false;
  let parkTimer = 0;
  let parkNodes = [];
  let slideLoop = null;

  /** Running water from a fountain head or a spout: a bright falling hiss. */
  function fountain(size = 1) {
    if (!ctx) return;
    const s = Math.max(0.4, Math.min(2, size));
    if (!mix.gate('fountain', 380)) return;
    noise({ dur: 0.7, gain: 0.05 * s, freq: 2400, to: 900, type: 'bandpass', q: 0.8, priority: 1 });
    noise({ dur: 0.4, gain: 0.028 * s, freq: 5200, to: 3400, type: 'bandpass', q: 1.3, when: 0.05, priority: 1 });
    tone({ freq: 400 + Math.random() * 140, to: 250, dur: 0.26, gain: 0.02 * s, type: 'sine', when: 0.02, priority: 1 });
  }

  /**
   * A kid somewhere down the deck: two or three shouted syllables that rise and
   * then come down again. Nothing intelligible and nothing sampled - a small
   * bright voice at a distance, which is most of what a water park sounds like.
   */
  function kidCry() {
    if (!ctx) return;
    const pan = rnd(-0.85, 0.85);
    const base = 480 + Math.random() * 320;
    const far = 0.6 + Math.random() * 0.5;
    const shape = Math.random() < 0.5
      ? [[1, 0], [1.16, 0.16], [0.94, 0.33]]
      : [[0.9, 0], [1.08, 0.12], [1.24, 0.23], [1.02, 0.38]];
    for (const [mult, at] of shape) {
      const f = base * mult;
      tone({ freq: f, to: f * 0.86, dur: 0.15, gain: 0.02 * far, type: 'triangle', cutoff: 2400, when: at, pan, bus: 'amb', priority: 0 });
      tone({ freq: f * 2, to: f * 1.7, dur: 0.1, gain: 0.006 * far, type: 'sine', when: at + 0.01, pan, bus: 'amb', priority: 0 });
    }
    noise({ dur: 0.42, gain: 0.007 * far, freq: 1900, to: 900, type: 'bandpass', q: 1.6, when: 0.02, pan, bus: 'amb', priority: 0 });
  }

  /** A child's laugh: five quick blips running up and then tumbling down. */
  function giggle() {
    if (!ctx) return;
    const pan = rnd(-0.75, 0.75);
    const base = 690 + Math.random() * 260;
    for (let i = 0; i < 5; i += 1) {
      const up = i < 2 ? 1 + i * 0.09 : 1.18 - (i - 2) * 0.1;
      const f = base * up;
      tone({ freq: f, to: f * 0.9, dur: 0.08, gain: 0.017, type: 'triangle', cutoff: 2600, when: i * 0.085, pan, bus: 'amb', priority: 0 });
    }
  }

  /*
   * The rest of the crowd's vocabulary. The street and the park beds were written
   * by ear with their own voices; these five are the shared ones a level spec can
   * ask for, so a fairground and a midway can sound like two different crowds
   * without either of them recording anything. All of them sit on the ambience
   * bus at priority 0: they are the place breathing, never an event the player is
   * meant to react to.
   */

  /** A crowd's breath catching: a short intake, then a murmur under it. */
  function crowdGasp() {
    if (!ctx) return;
    const pan = rnd(-0.8, 0.8);
    noise({ dur: 0.26, gain: 0.02, freq: 900, to: 2400, type: 'bandpass', q: 1.1, attack: 0.05, pan, bus: 'amb', priority: 0 });
    tone({ freq: 300 + Math.random() * 120, to: 240, dur: 0.16, gain: 0.008, type: 'triangle', cutoff: 1600, when: 0.06, pan, bus: 'amb', priority: 0 });
  }

  /** Three people laughing at once, at three different pitches. */
  function crowdLaugh() {
    if (!ctx) return;
    const pan = rnd(-0.7, 0.7);
    for (let v = 0; v < 3; v += 1) {
      const base = 220 + Math.random() * 180;
      for (let i = 0; i < 4; i += 1) {
        const f = base * (1 + i * 0.06);
        tone({ freq: f, to: f * 0.88, dur: 0.07, gain: 0.011, type: 'sawtooth', cutoff: 1400, when: v * 0.09 + i * 0.075, pan: pan + (v - 1) * 0.12, bus: 'amb', priority: 0 });
      }
    }
  }

  /** Applause: a wash of small claps that thins out as it goes. */
  function crowdClap() {
    if (!ctx) return;
    const pan = rnd(-0.6, 0.6);
    for (let i = 0; i < 14; i += 1) {
      noise({
        dur: 0.03,
        gain: 0.012 * (1 - i / 18),
        freq: 1800 + Math.random() * 1400,
        to: 900,
        type: 'bandpass',
        q: 1.6,
        when: i * 0.055 + Math.random() * 0.03,
        pan: pan + rnd(-0.25, 0.25),
        bus: 'amb',
        priority: 0,
      });
    }
  }

  /** One wordless shout from somewhere in the crowd. */
  function crowdShout() {
    if (!ctx) return;
    const pan = rnd(-0.9, 0.9);
    const f = 190 + Math.random() * 120;
    tone({ freq: f, to: f * 1.18, dur: 0.22, gain: 0.016, type: 'sawtooth', cutoff: 1200, pan, bus: 'amb', priority: 0 });
    tone({ freq: f * 1.5, to: f * 1.2, dur: 0.18, gain: 0.006, type: 'triangle', when: 0.02, pan, bus: 'amb', priority: 0 });
  }

  /** A long sigh: the sound of a queue that has not moved. */
  function crowdSigh() {
    if (!ctx) return;
    const pan = rnd(-0.8, 0.8);
    noise({ dur: 0.7, gain: 0.012, freq: 700, to: 380, type: 'bandpass', q: 1.4, attack: 0.18, pan, bus: 'amb', priority: 0 });
  }

  /** Grown-ups talking by the loungers: lower, slower and warmer than the kids. */
  function adultsTalk() {
    if (!ctx) return;
    const pan = rnd(-0.7, 0.7);
    for (let i = 0; i < 6; i += 1) {
      const f = 150 + Math.random() * 90;
      tone({ freq: f, to: f * 0.88, dur: 0.12, gain: 0.016, type: 'sawtooth', cutoff: 950, when: i * 0.19, pan, bus: 'amb', priority: 0 });
      if (i % 2 === 0) tone({ freq: f * 2.1, to: f * 1.9, dur: 0.07, gain: 0.006, type: 'triangle', cutoff: 2000, when: i * 0.19 + 0.03, pan, bus: 'amb', priority: 0 });
    }
  }

  /** Water hitting water away from the sling: the same wash as a body-drop but
   *  without the duck, so the pool keeps its bed under the game. */
  function parkSplash(size = 0.6, pan = 0, when = 0) {
    if (!ctx) return;
    const k = Math.max(0.3, Math.min(1.6, size));
    noise({ dur: 0.45, gain: 0.1 * k, freq: 2200, to: 620, type: 'bandpass', q: 0.8, when, pan, bus: 'amb', priority: 0 });
    noise({ dur: 0.3, gain: 0.07 * k, freq: 700, to: 220, type: 'lowpass', when: when + 0.02, pan, bus: 'amb', priority: 0 });
    for (let i = 0; i < 3; i += 1) {
      tone({ freq: rnd(520, 900), to: rnd(300, 560), dur: 0.09, gain: 0.014 * k, type: 'sine', when: when + 0.14 + i * 0.12, pan, bus: 'amb', priority: 0 });
    }
  }

  /** Someone coming down a flume: water and a body crossing the park from one
   *  side to the other, then the splash at the bottom of the drop. */
  function slidePass() {
    if (!ctx) return;
    if (!mix.gate('slidePass', 4200)) return;
    const dir = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < 4; i += 1) {
      noise({
        dur: 0.8, gain: 0.022, freq: 700 + i * 420, to: 1500 + i * 320,
        type: 'bandpass', q: 0.9, when: i * 0.4, pan: dir * (-0.65 + i * 0.42),
        bus: 'amb', priority: 0,
      });
    }
    parkSplash(0.85 + Math.random() * 0.4, dir * 0.5, 1.35);
  }

  /** The shallow end losing its mind about something: a little crowd cheer. */
  function poolCheer() {
    if (!ctx) return;
    const pan = rnd(-0.6, 0.6);
    for (let i = 0; i < 6; i += 1) {
      const f = 470 + Math.random() * 420;
      tone({ freq: f, to: f * 0.8, dur: 0.19, gain: 0.013, type: 'triangle', cutoff: 2200, when: i * 0.08, pan, bus: 'amb', priority: 0 });
    }
    noise({ dur: 0.7, gain: 0.016, freq: 2300, to: 1100, type: 'bandpass', q: 0.7, when: 0.05, pan, bus: 'amb', priority: 0 });
  }

  /** A lifeguard's whistle, twice: the park's own punctuation. */
  function lifeguardWhistle() {
    if (!ctx) return;
    if (!mix.gate('whistle', 9000)) return;
    const pan = rnd(-0.85, 0.85);
    for (const at of [0, 0.3]) {
      tone({ freq: 2480, to: 2740, dur: 0.17, gain: 0.016, type: 'sine', when: at, pan, bus: 'amb', priority: 0 });
      tone({ freq: 2740, to: 2480, dur: 0.15, gain: 0.01, type: 'sine', when: at + 0.02, pan, bus: 'amb', priority: 0 });
      noise({ dur: 0.15, gain: 0.006, freq: 3100, to: 2700, type: 'bandpass', q: 2, when: at, pan, bus: 'amb', priority: 0 });
    }
  }

  /** One background beat of the water park: people, water, far-off rides. */
  function parkTick() {
    const r = Math.random();
    if (r < 0.15) kidCry();
    else if (r < 0.29) giggle();
    else if (r < 0.43) adultsTalk();
    else if (r < 0.56) parkSplash(0.35 + Math.random() * 0.6, rnd(-0.8, 0.8));
    else if (r < 0.68) slidePass();
    else if (r < 0.78) fountain(0.5 + Math.random());
    else if (r < 0.87) poolCheer();
    else if (r < 0.93) lifeguardWhistle();
    else if (r < 0.97) whoosh();
    else slidePass();
  }

  /**
   * One continuous park layer: a loop of noise through a filter, breathing
   * slowly so it reads as water moving rather than a hiss, and optionally
   * drifting across the stereo field. Three of these sit under the events - the
   * far pools, the flume tower, and the queue talking - and they are what makes
   * the park sound like a place instead of a set of one-shots.
   */
  function parkLayer({ type = 'bandpass', freq, q = 0.7, gain, lfoHz = 0.1, depth = 0.005, panHz = 0 }, nodes = parkNodes) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f);
    f.connect(g);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = lfoHz;
    const amt = ctx.createGain();
    amt.gain.value = depth;
    lfo.connect(amt);
    amt.connect(g.gain);

    const t = ctx.currentTime;
    if (panHz && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      g.connect(panner);
      panner.connect(ambBus);
      const panLfo = ctx.createOscillator();
      panLfo.type = 'sine';
      panLfo.frequency.value = panHz;
      const pamt = ctx.createGain();
      pamt.gain.value = 0.6;
      panLfo.connect(pamt);
      pamt.connect(panner.pan);
      panLfo.start(t);
      nodes.push(panLfo);
    } else {
      g.connect(ambBus);
    }
    src.start(t);
    lfo.start(t);
    nodes.push(src, lfo);
  }

  // ---- level beds: one ambience per level, from the same palette -----------
  /*
   * The street and the water park are hand-written above, tuned by ear against
   * their own level. Every level after them is a spec instead: a few continuous
   * layers and a weighted list of events drawn from the voices in this module.
   * A level brings its own spec (see src/level-ambience.js), so a new place can
   * never borrow the weather of an old one.
   */
  /** A distant PA: a chime, then a voice too far away to make out. Two tones of
   *  herald, then formant bursts behind a mouth-sized lowpass, so it reads as an
   *  announcement and never as words. It sits on the ambience bus and carries
   *  across the park from wherever the speaker hangs. */
  function parkAnnounce() {
    if (!ctx) return;
    if (!mix.gate('park:announce', 9000)) return;
    const pan = rnd(-0.55, 0.55);
    const far = rnd(2600, 5200);          // the speaker is not next to you
    tone({ freq: 784, dur: 0.16, gain: 0.05, type: 'sine', cutoff: far, pan, bus: 'amb', priority: 0 });
    tone({ freq: 1046, dur: 0.24, gain: 0.045, type: 'sine', cutoff: far, when: 0.18, pan, bus: 'amb', priority: 0 });
    // the voice: a handful of syllables, muffled and drifting in pitch
    const syllables = 4 + Math.floor(Math.random() * 5);
    let when = 0.55;
    for (let i = 0; i < syllables; i += 1) {
      const base = rnd(150, 250);
      const dur = rnd(0.14, 0.26);
      tone({ freq: base, to: base * rnd(0.86, 1.12), dur, gain: 0.022, type: 'sawtooth', cutoff: Math.min(far, 1400), when, pan, bus: 'amb', priority: 0 });
      noise({ dur: dur * 0.8, gain: 0.012, freq: Math.min(far, 2200), to: 900, type: 'bandpass', q: 1.6, when, pan, bus: 'amb', priority: 0 });
      when += dur + rnd(0.03, 0.1);
    }
  }

  /** A child laughing somewhere off the path: three or four falling pips, which
   *  is the one shape a laugh has that a synth can get right. */
  function kidLaugh() {
    if (!ctx) return;
    if (!mix.gate('park:kid', 5200)) return;
    const pan = rnd(-0.85, 0.85);
    const base = rnd(420, 620);
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i += 1) {
      const f = base * (1 - i * 0.05);
      tone({ freq: f, to: f * 0.72, dur: 0.09, gain: 0.03, type: 'triangle', cutoff: 3400, when: i * 0.14, pan, priority: 0 });
    }
  }

  /** A rider's reaction carried across the park: someone shouting on the way
   *  round, with the crowd answering it. */
  function rideReaction() {
    if (!ctx) return;
    if (!mix.gate('park:react', 7000)) return;
    const pan = rnd(-0.9, 0.9);
    const base = rnd(380, 520);
    tone({ freq: base, to: base * 1.3, dur: 0.5, gain: 0.026, type: 'sawtooth', cutoff: 2600, pan, priority: 0 });
    tone({ freq: base * 0.5, to: base * 0.62, dur: 0.6, gain: 0.014, type: 'triangle', cutoff: 1600, when: 0.04, pan, priority: 0 });
    for (let i = 0; i < 3; i += 1) {
      noise({ dur: 0.3, gain: 0.01, freq: 900, to: 1400, type: 'bandpass', q: 0.9, when: 0.5 + i * 0.16, pan: rnd(-0.7, 0.7), priority: 0 });
    }
  }

  /** A barker working the midway: a shouted phrase on a rising, cheerful line. */
  function hawker() {
    if (!ctx) return;
    if (!mix.gate('park:hawker', 8000)) return;
    const pan = rnd(-0.8, 0.8);
    const base = rnd(160, 230);
    const notes = [1, 1.12, 1.26, 1.12];
    notes.forEach((mul, i) => {
      tone({ freq: base * mul, to: base * mul * 1.04, dur: 0.16, gain: 0.024, type: 'sawtooth', cutoff: 2000, when: i * 0.2, pan, priority: 0 });
    });
  }

  /** A booth bell: the sound that says somebody just won something. */
  function boothBell() {
    if (!ctx) return;
    if (!mix.gate('park:bell', 4200)) return;
    const pan = rnd(-0.75, 0.75);
    tone({ freq: 1046, dur: 0.42, gain: 0.028, type: 'triangle', cutoff: 4200, pan, priority: 0 });
    tone({ freq: 1568, dur: 0.3, gain: 0.015, type: 'sine', when: 0.03, pan, priority: 0 });
  }

  /** Phase 10: the pool bell on the Kraken exit. A solid strike gives ONE comic
   *  double ding (two bright hits, the second a shade higher and softer); a
   *  glancing contact on the bell only tinkles once, short and quiet. */
  function poolBell(kind = 1) {
    if (!ctx) return;
    const ring = kind === true || kind === 'ring' || kind === 1 || kind > 0.8;
    if (!mix.gate('kraken:bell', ring ? 1300 : 900)) return;
    const pan = 0.2;
    if (ring) {
      const hits = [[0, 1], [0.17, 1.122]];
      for (const [when, f] of hits) {
        tone({ freq: 1318 * f, dur: 0.5, gain: 0.075, type: 'sine', cutoff: 5200, pan, when, priority: 2 });
        tone({ freq: 2637 * f, dur: 0.32, gain: 0.03, type: 'triangle', cutoff: 5600, pan, when, priority: 2 });
        tone({ freq: 3951 * f, dur: 0.18, gain: 0.014, type: 'sine', cutoff: 6200, pan, when, priority: 2 });
      }
    } else {
      tone({ freq: 2093, dur: 0.16, gain: 0.028, type: 'triangle', cutoff: 5000, pan, priority: 1 });
    }
  }

  const BED_VOICES = {
    chatter: () => chatter(),
    adults: () => adultsTalk(),
    kid: () => kidCry(),
    giggle: () => giggle(),
    cheer: () => poolCheer(),
    gasp: () => crowdGasp(),
    laugh: () => crowdLaugh(),
    clap: () => crowdClap(),
    shout: () => crowdShout(),
    sigh: () => crowdSigh(),
    whistle: () => lifeguardWhistle(),
    slide: () => slidePass(),
    splash: (size) => parkSplash(size || 0.6),
    fountain: (size) => fountain(size || 1),
    whoosh: () => whoosh(),
    drop: (kind) => drop(kind || 'crate', 0.4),
    // the theme park's own voices: a PA in the trees, children on the path,
    // someone coming round on a ride, a barker and a winner's bell
    announce: () => parkAnnounce(),
    kidlaugh: () => kidLaugh(),
    ridescream: () => rideReaction(),
    hawker: () => hawker(),
    bell: () => boothBell(),
  };

  let bedOn = false;
  let bedTimer = 0;
  let bedNodes = [];
  let bedSpec = null;
  let bedKind = null;

  /** Phase 11: the Big Coaster station cue. One small, clear bell at the end of
   *  the five-bulb dwell, a beat before the train leaves. */
  function stationBell() {
    if (!ctx) return;
    if (!mix.gate('coaster:dwell', 1800)) return;
    tone({ freq: 1760, dur: 0.34, gain: 0.06, type: 'triangle', cutoff: 5200, pan: 0.12, priority: 2 });
    tone({ freq: 2637, dur: 0.20, gain: 0.02, type: 'sine', cutoff: 6000, when: 0.012, pan: 0.12, priority: 2 });
  }

  /** Phase 11: the luggage scale's own clank and tink when it takes a hit. */
  function scaleBell() {
    if (!ctx) return;
    if (!mix.gate('coaster:scale', 1100)) return;
    noise({ dur: 0.16, gain: 0.07, freq: 320, to: 140, type: 'lowpass', q: 0.8, priority: 2 });
    tone({ freq: 1320, dur: 0.30, gain: 0.05, type: 'triangle', cutoff: 4200, pan: -0.15, priority: 2 });
    tone({ freq: 1980, dur: 0.20, gain: 0.02, type: 'sine', cutoff: 5600, when: 0.02, pan: -0.15, priority: 2 });
  }

  function playBedEvent() {
    const events = bedSpec && bedSpec.events;
    if (!events || !events.length) return;
    let total = 0;
    for (const e of events) total += e[1];
    let r = Math.random() * total;
    for (const [voice, weight, arg] of events) {
      r -= weight;
      if (r > 0) continue;
      const fn = BED_VOICES[voice];
      if (fn) fn(arg);
      return;
    }
  }

  /** Start a level's own bed from a spec: layers first, then events on a timer. */
  function startCustomAmbience(spec = {}) {
    if (!ctx || bedOn) return;
    stop();
    bedOn = true;
    bedSpec = spec;
    bedKind = spec.name || 'custom';
    const nodes = [];
    for (const layer of spec.layers || []) parkLayer(layer, nodes);
    bedNodes = nodes;

    const [lo, hi] = spec.gap || [2000, 5000];
    const tick = () => {
      if (!ctx || !bedOn) return;
      playBedEvent();
      bedTimer = window.setTimeout(tick, lo + Math.random() * (hi - lo));
    };
    bedTimer = window.setTimeout(tick, spec.firstMs ?? 1200);
  }

  function stopCustomAmbience() {
    bedOn = false;
    bedSpec = null;
    bedKind = null;
    if (bedTimer) window.clearTimeout(bedTimer);
    bedTimer = 0;
    for (const node of bedNodes) {
      try { node.stop(); } catch (e) { /* already stopped */ }
    }
    bedNodes = [];
  }

  /** Start the park's own bed: pool water lapping, a fountain hiss under it. */
  function startParkAmbience() {
    if (!ctx || parkOn) return;
    stop();
    parkOn = true;
    const t = ctx.currentTime;

    // the pool itself: filtered noise, slowly breathing so it laps
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1000;
    lp.Q.value = 0.5;
    const bed = ctx.createGain();
    bed.gain.value = 0.085;
    src.connect(lp);
    lp.connect(bed);
    bed.connect(ambBus);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11;
    const depth = ctx.createGain();
    depth.gain.value = 0.03;
    lfo.connect(depth);
    depth.connect(bed.gain);
    src.start(t);
    lfo.start(t);

    // a tighter band on top: water spilling, hoses, the fountains
    const pour = ctx.createBufferSource();
    pour.buffer = noiseBuf;
    pour.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2900;
    band.Q.value = 1.1;
    const pourGain = ctx.createGain();
    pourGain.gain.value = 0.022;
    pour.connect(band);
    band.connect(pourGain);
    pourGain.connect(ambBus);
    pour.start(t);

    // and the crowd, held just under the water
    const crowd = ctx.createBufferSource();
    crowd.buffer = noiseBuf;
    crowd.loop = true;
    const crowdBand = ctx.createBiquadFilter();
    crowdBand.type = 'bandpass';
    crowdBand.frequency.value = 700;
    crowdBand.Q.value = 0.5;
    const crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.018;
    crowd.connect(crowdBand);
    crowdBand.connect(crowdGain);
    crowdGain.connect(ambBus);
    crowd.start(t);

    parkNodes = [src, lfo, pour, crowd];
    // the real pool underneath the synth layers: bathers, water, a summer day
    poolLoop = bank ? bank.loop('ambience:pool', { gain: 0.38 }) : null;

    // the rest of the park, standing still: the far pools washing, the flume
    // tower running, and the queue at the shallow end talking over it
    parkLayer({ type: 'lowpass', freq: 340, q: 0.6, gain: 0.05, lfoHz: 0.05, depth: 0.022, panHz: 0.031 });
    parkLayer({ freq: 1250, q: 0.65, gain: 0.02, lfoHz: 0.07, depth: 0.012, panHz: 0.043 });
    parkLayer({ freq: 1900, q: 1.4, gain: 0.013, lfoHz: 0.21, depth: 0.008, panHz: 0.07 });

    const loop = () => {
      if (!ctx || !parkOn) return;
      parkTick();
      parkTimer = window.setTimeout(loop, 1500 + Math.random() * 2600);
    };
    parkTimer = window.setTimeout(loop, 1200);
    startParkLayers();
  }

  // ---- Splashworld: the park's own recorded beds --------------------------
  /*
   * A water park is not one wash of water. Under the synth layers sit five
   * recorded ones: the crowd on the deck, children somewhere off the path, the
   * river's current, the wave pool breathing, and the plant that keeps all of it
   * running. Each drifts at its own rate so the park never settles into a hum.
   */
  const PARK_LAYERS = [
    { name: 'crowd', key: 'wp:crowd', level: 0.42, hz: 0.027, depth: 0.25, fade: 5 },
    { name: 'kids', key: 'wp:kids', level: 0.22, hz: 0.061, depth: 0.5, fade: 4 },
    { name: 'river', key: 'wp:river', level: 0.2, hz: 0.019, depth: 0.2, fade: 6 },
    { name: 'waves', key: 'wp:waves', level: 0.26, hz: 0.013, depth: 0.45, fade: 7 },
    { name: 'pump', key: 'wp:pump', level: 0.11, hz: 0.031, depth: 0.18, fade: 6 },
  ];
  let parkLayerHandles = null;
  let parkEventTimer = 0;
  let parkBreathTimer = 0;
  let parkRetryTimer = 0;
  let parkClock = 0;
  let slideRush = null;
  let ventAir = null;
  let underwaterLoop = null;

  /** One thing happening somewhere in the park. */
  function parkEvent() {
    if (!ctx || !bank) return;
    const r = Math.random();
    if (r < 0.16) { lifeguardWhistle(); bank.play('wp:whistle', { gain: 0.3, pan: rnd(-0.7, 0.7), priority: 1, delay: 0.25 }); }
    else if (r < 0.3) bank.play('wp:kid', { gain: 0.28, pan: rnd(-0.85, 0.85), priority: 1, rate: rnd(1.02, 1.16) });
    else if (r < 0.42) bank.play('wp:crash', { gain: 0.35, pan: rnd(-0.9, 0.9), priority: 1, rate: rnd(0.95, 1.1) });
    else if (r < 0.54) fountain(rnd(0.6, 1.4));
    else if (r < 0.64) bank.play('wp:drip', { gain: 0.3, pan: rnd(-0.8, 0.8), priority: 1 });
    else if (r < 0.74) chatter();
    else if (r < 0.82) bank.play('wp:rush', { gain: 0.28, pan: rnd(-0.9, 0.9), priority: 1, rate: rnd(0.95, 1.08) });
    else if (r < 0.9) parkSplash(rnd(0.4, 0.8), rnd(-0.7, 0.7));
    else if (r < 0.96) bank.play('wp:register', { gain: 0.2, pan: rnd(-0.9, 0.9), priority: 0 });
    else bank.play('wp:fry', { gain: 0.22, pan: rnd(-0.9, 0.9), priority: 0 });
  }

  function startParkLayers() {
    if (!ctx || parkLayerHandles) return;
    parkLayerHandles = [];
    parkClock = 0;
    const attach = (attempt = 0) => {
      if (!ctx || !parkOn) return;
      for (const layer of PARK_LAYERS) {
        if (parkLayerHandles.some((entry) => entry.layer === layer)) continue;
        const h = bank ? bank.loopBuffer(layer.key, { gain: 0.0001, bus: 'amb', fade: 0.9 }) : null;
        if (!h) continue;
        h.setLevel(layer.level, Math.max(1.2, layer.fade));
        parkLayerHandles.push({ layer, h });
      }
      if (PARK_LAYERS.length - parkLayerHandles.length > 0 && attempt < 120) {
        parkRetryTimer = window.setTimeout(() => attach(attempt + 1), 700);
        if (!parkLayerHandles.length) return;
      }
      if (parkBreathTimer) return;
      const breathe = () => {
        if (!ctx || !parkOn) return;
        parkClock += 0.5;
        for (const { layer, h } of parkLayerHandles) {
          const wave = Math.sin(parkClock * Math.PI * 2 * layer.hz + layer.name.length);
          h.setLevel(layer.level * (1 - layer.depth / 2 + (layer.depth / 2) * wave), 0.9);
        }
        parkBreathTimer = window.setTimeout(breathe, 500);
      };
      breathe();
      const tick = () => {
        if (!ctx || !parkOn) return;
        parkEvent();
        parkEventTimer = window.setTimeout(tick, 4000 + Math.random() * 7000);
      };
      parkEventTimer = window.setTimeout(tick, 1800);
    };
    attach();
  }

  function stopParkLayers() {
    if (parkEventTimer) window.clearTimeout(parkEventTimer);
    if (parkBreathTimer) window.clearTimeout(parkBreathTimer);
    if (parkRetryTimer) window.clearTimeout(parkRetryTimer);
    parkEventTimer = 0;
    parkBreathTimer = 0;
    parkRetryTimer = 0;
    if (parkLayerHandles) {
      for (const { h } of parkLayerHandles) {
        try { h.stop(); } catch (e) { /* already gone */ }
      }
    }
    parkLayerHandles = null;
    if (slideRush) { try { slideRush.stop(); } catch (e) { /* gone */ } slideRush = null; }
    if (ventAir) { try { ventAir.stop(); } catch (e) { /* gone */ } ventAir = null; }
    if (underwaterLoop) { try { underwaterLoop.stop(); } catch (e) { /* gone */ } underwaterLoop = null; }
  }

  /**
   * The wave machine: a swell is born, water heaves, and for the big ones a
   * lifeguard's whistle cuts across the pool before it breaks.
   */
  function waveBirth(big = false) {
    if (!ctx) return;
    if (!mix.gate('wave-birth', big ? 400 : 260)) return;
    const pan = rnd(-0.5, 0.5);
    if (bank) {
      bank.play('wp:crash', { gain: big ? 0.95 : 0.5, pan, priority: big ? 2 : 1, rate: big ? 0.92 : rnd(1.0, 1.12) });
      if (big) bank.play('wp:crash', { gain: 0.45, pan: -pan, delay: 0.35, priority: 1, rate: 1.05 });
    }
    if (big) {
      // three short blasts: this one is worth getting out of the way of
      bank.play('wp:whistle', { gain: 0.4, pan, priority: 2 });
      bank.play('wp:whistle', { gain: 0.4, pan, delay: 0.42, priority: 2, rate: 1.04 });
      bank.play('wp:whistle', { gain: 0.4, pan, delay: 0.84, priority: 2, rate: 0.98 });
      duck(0.72, 900);
    }
    parkSplash(big ? 1.4 : 0.55, pan);
  }

  /** The Riptide's air system taking a body: the duct wakes up and pulls. */
  function ventEnter() {
    if (!ctx) return;
    if (!mix.gate('vent-enter', 900)) return;
    if (bank) {
      bank.play('wp:suck', { gain: 0.75, priority: 2, rate: 0.9 });
      bank.play('wp:pump', { gain: 0.5, priority: 1, delay: 0.15, rate: 1.15 });
      if (!ventAir) ventAir = bank.loopBuffer('wp:air', { gain: 0.0001, bus: 'amb', fade: 0.3 });
      if (ventAir) ventAir.setLevel(0.5, 0.25);
    }
    whoosh(1.2);
    duck(0.6, 500);
  }

  /** Fired out of the far mouth: the air lets go and the body is in the open. */
  function ventExit() {
    if (!ctx) return;
    if (ventAir) {
      ventAir.setLevel(0.0001, 0.18);
      const air = ventAir;
      ventAir = null;
      window.setTimeout(() => { try { air.stop(); } catch (e) { /* gone */ } }, 700);
    }
    if (bank) {
      bank.play('wp:suck', { gain: 0.6, priority: 2, rate: 1.35 });
      bank.play('wp:rush', { gain: 0.35, delay: 0.05, priority: 1, rate: 1.2 });
    }
    whoosh(1.5);
  }

  /** Head under the water in a pool: the park goes muffled and bubbly. */
  function setUnderwater(on) {
    if (!ctx || !bank) return;
    if (on && !underwaterLoop) {
      underwaterLoop = bank.loopBuffer('wp:bubbles', { gain: 0.0001, bus: 'amb', fade: 0.4 });
      if (underwaterLoop) {
        underwaterLoop.setLevel(0.35, 0.35);
        duck(0.5, 500);
      }
    } else if (!on && underwaterLoop) {
      const loop = underwaterLoop;
      underwaterLoop = null;
      loop.setLevel(0.0001, 0.3);
      window.setTimeout(() => { try { loop.stop(); } catch (e) { /* gone */ } }, 900);
    }
  }

  function stopParkAmbience() {
    parkOn = false;
    if (parkTimer) window.clearTimeout(parkTimer);
    parkTimer = 0;
    if (poolLoop) { poolLoop.stop(); poolLoop = null; }
    for (const node of parkNodes) {
      try { node.stop(); } catch (e) { /* already stopped */ }
    }
    parkNodes = [];
    setSlideWater(false);
    stopParkLayers();
  }

  /** Water rushing under a body on a flume. Toggled, never re-created per frame. */
  function setSlideWater(on) {
    if (!ctx) return;
    // the recorded flume over the synth wash: water actually rushing down a slide
    if (on && !slideRush && bank) {
      slideRush = bank.loopBuffer('wp:rush', { gain: 0.0001, bus: 'amb', fade: 0.35 });
      if (slideRush) slideRush.setLevel(0.45, 0.3);
    } else if (!on && slideRush) {
      const rush = slideRush;
      slideRush = null;
      rush.setLevel(0.0001, 0.2);
      window.setTimeout(() => { try { rush.stop(); } catch (e) { /* gone */ } }, 600);
    }
    if (on && !slideLoop) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1300;
      band.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      src.connect(band);
      band.connect(g);
      out(g);
      src.start();
      g.gain.setTargetAtTime(0.05, ctx.currentTime, 0.12);
      slideLoop = { src, band, g };
    } else if (!on && slideLoop) {
      const s = slideLoop;
      slideLoop = null;
      const t = ctx.currentTime;
      s.g.gain.cancelScheduledValues(t);
      s.g.gain.setTargetAtTime(0.0001, t, 0.1);
      try { s.src.stop(t + 0.6); } catch (e) { /* already stopped */ }
    }
  }

  function stop() {
    if (ambientTimer) window.clearTimeout(ambientTimer);
    ambientTimer = 0;
    ambientOn = false;
    if (streetLoop) { streetLoop.stop(); streetLoop = null; }
    stopUrbanJungle();
    stopParkLayers();
    if (poolLoop) { poolLoop.stop(); poolLoop = null; }
    for (const node of ambientNodes) {
      try { node.stop(); } catch (e) { /* already stopped */ }
    }
    ambientNodes = [];
  }

  function playCue() {
    tone({ freq: 200, to: 640, dur: 0.3, gain: 0.24, type: 'triangle', priority: 2 });
    tone({ freq: 640, to: 960, dur: 0.24, gain: 0.14, type: 'sine', when: 0.13, priority: 2 });
    noise({ dur: 0.2, gain: 0.14, freq: 1600, to: 5200, type: 'bandpass', q: 1.4, when: 0.03, priority: 2 });
    tone({ freq: 1320, dur: 0.55, gain: 0.06, type: 'sine', when: 0.2, priority: 2 });
    tone({ freq: 1980, dur: 0.35, gain: 0.03, type: 'sine', when: 0.26, priority: 2 });
  }

  /**
   * A flyer's signature sting, played when they are picked in the roster.
   * Ten profiles, each pitched per character, all synthesised: no voice files,
   * no licensing, a few hundred bytes of code per sound.
   */
  function characterCue(profile = 'casual', pitch = 1) {
    ensure();
    if (!ctx || muted) return false;
    if (!mix.gate('character-cue', 160)) return false;
    const p = Math.max(0.5, Math.min(1.6, Number(pitch) || 1));

    // the previous flyer's sting fades before the next one starts, so flicking
    // through the rail never stacks two signature sounds on top of each other
    if (cueBus) {
      const previous = cueBus;
      cueBus = null;
      try {
        const now = ctx.currentTime;
        previous.gain.cancelScheduledValues(now);
        previous.gain.setValueAtTime(previous.gain.value, now);
        previous.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      } catch (e) { /* already torn down */ }
      setTimeout(() => { try { previous.disconnect(); } catch (e) { /* gone */ } }, 240);
    }

    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(sfxBus);
    cueBus = bus;
    setTimeout(() => {
      if (cueBus === bus) cueBus = null;
      try { bus.disconnect(); } catch (e) { /* gone */ }
    }, 2400);

    const cTone = (opts) => tone({ ...opts, bus });
    const cNoise = (opts) => noise({ ...opts, bus });

    switch (profile) {
      case 'machine':
        cTone({ freq: 220 * p, to: 660 * p, dur: 0.16, gain: 0.14, type: 'square', priority: 2 });
        cTone({ freq: 660 * p, to: 330 * p, dur: 0.14, gain: 0.1, type: 'square', when: 0.14, priority: 2 });
        cNoise({ dur: 0.2, gain: 0.05, freq: 3600, to: 900, type: 'bandpass', q: 2, priority: 2 });
        break;
      case 'western':
        cTone({ freq: 660 * p, to: 440 * p, dur: 0.34, gain: 0.12, type: 'sawtooth', cutoff: 2200, priority: 2 });
        cTone({ freq: 880 * p, to: 590 * p, dur: 0.22, gain: 0.06, type: 'triangle', when: 0.04, priority: 2 });
        cTone({ freq: 160, to: 90, dur: 0.18, gain: 0.1, type: 'sine', when: 0.3, priority: 2 });
        break;
      case 'hero':
        cTone({ freq: 392 * p, dur: 0.2, gain: 0.13, type: 'triangle', priority: 2 });
        cTone({ freq: 587 * p, dur: 0.22, gain: 0.1, type: 'triangle', when: 0.1, priority: 2 });
        cTone({ freq: 784 * p, dur: 0.4, gain: 0.08, type: 'triangle', when: 0.2, priority: 2 });
        break;
      case 'snake':
        cNoise({ dur: 0.34, gain: 0.09, freq: 5200, to: 1600, type: 'highpass', priority: 2 });
        cTone({ freq: 180 * p, to: 120 * p, dur: 0.4, gain: 0.1, type: 'sine', priority: 2 });
        break;
      case 'jungle':
        [523, 659, 784].forEach((f, i) => {
          cTone({ freq: f * p, dur: 0.16, gain: 0.1, type: 'triangle', when: i * 0.08, priority: 2 });
        });
        cNoise({ dur: 0.3, gain: 0.04, freq: 2400, to: 800, type: 'bandpass', q: 1.2, priority: 2 });
        break;
      case 'punk':
        cTone({ freq: 110 * p, dur: 0.28, gain: 0.12, type: 'sawtooth', cutoff: 900, priority: 2 });
        cTone({ freq: 165 * p, dur: 0.28, gain: 0.09, type: 'sawtooth', cutoff: 900, priority: 2 });
        cNoise({ dur: 0.16, gain: 0.1, freq: 1200, to: 300, type: 'lowpass', priority: 2 });
        break;
      case 'sunny':
        [1046, 1318, 1568].forEach((f, i) => {
          cTone({ freq: f * p, dur: 0.3, gain: 0.07, type: 'sine', when: i * 0.07, priority: 2 });
        });
        break;
      case 'spooky':
        cTone({ freq: 196 * p, dur: 0.7, gain: 0.11, type: 'sine', priority: 2 });
        cTone({ freq: 207 * p, dur: 0.7, gain: 0.07, type: 'triangle', priority: 2 });
        cTone({ freq: 98 * p, dur: 0.8, gain: 0.09, type: 'sine', when: 0.06, priority: 2 });
        break;
      case 'sea':
        cTone({ freq: 147 * p, to: 110 * p, dur: 0.55, gain: 0.14, type: 'sawtooth', cutoff: 700, priority: 2 });
        cTone({ freq: 220 * p, dur: 0.5, gain: 0.06, type: 'triangle', when: 0.06, priority: 2 });
        cNoise({ dur: 0.4, gain: 0.05, freq: 900, to: 300, type: 'lowpass', priority: 2 });
        break;
      case 'reaper':
        cTone({ freq: 55, to: 110, dur: 0.55, gain: 0.13, type: 'sine', priority: 2 });
        cNoise({ dur: 0.4, gain: 0.05, freq: 400, to: 1800, type: 'bandpass', q: 1.5, priority: 2 });
        cTone({ freq: 240, to: 780, dur: 0.3, gain: 0.08, type: 'square', cutoff: 1400, when: 0.35, priority: 2 });
        cTone({ freq: 780, to: 300, dur: 0.25, gain: 0.06, type: 'square', cutoff: 1200, when: 0.7, priority: 2 });
        cTone({ freq: 880, dur: 0.07, gain: 0.07, type: 'square', when: 0.98, priority: 2 });
        cTone({ freq: 1320, dur: 0.09, gain: 0.06, type: 'square', when: 1.06, priority: 2 });
        cNoise({ dur: 0.22, gain: 0.09, freq: 320, to: 110, type: 'lowpass', when: 1.2, priority: 2 });
        cTone({ freq: 92, to: 58, dur: 0.24, gain: 0.1, type: 'sine', when: 1.22, priority: 2 });
        break;
      case 'drifter':
        [392, 523, 659].forEach((f, i) => {
          cTone({ freq: f * p, dur: 0.24, gain: 0.09, type: 'triangle', when: i * 0.08, priority: 2 });
        });
        cNoise({ dur: 0.16, gain: 0.05, freq: 3200, to: 1200, type: 'bandpass', q: 0.8, when: 0.12, priority: 2 });
        cTone({ freq: 150 * p, to: 95 * p, dur: 0.17, gain: 0.08, type: 'sawtooth', cutoff: 700, when: 0.3, priority: 2 });
        cTone({ freq: 130, to: 80, dur: 0.2, gain: 0.08, type: 'sine', when: 0.55, priority: 2 });
        break;
      case 'fantasy':
        [523, 659, 784, 1046].forEach((f, i) => {
          cTone({ freq: f * p, dur: 0.42, gain: 0.07, type: 'triangle', when: i * 0.07, priority: 2 });
        });
        cNoise({ dur: 0.5, gain: 0.03, freq: 4200, to: 6000, type: 'highpass', when: 0.1, priority: 2 });
        cTone({ freq: 1568 * p, dur: 0.55, gain: 0.045, type: 'sine', when: 0.36, priority: 2 });
        cTone({ freq: 131, dur: 0.5, gain: 0.06, type: 'sine', priority: 2 });
        break;
      case 'action':
        cNoise({ dur: 0.24, gain: 0.07, freq: 300, to: 2600, type: 'bandpass', q: 1, priority: 2 });
        cTone({ freq: 110, to: 70, dur: 0.12, gain: 0.11, type: 'sine', when: 0.28, priority: 2 });
        cTone({ freq: 260 * p, to: 175 * p, dur: 0.13, gain: 0.05, type: 'square', cutoff: 900, when: 0.32, priority: 2 });
        cTone({ freq: 96, to: 62, dur: 0.14, gain: 0.1, type: 'sine', when: 0.52, priority: 2 });
        cTone({ freq: 880 * p, dur: 0.14, gain: 0.05, type: 'triangle', when: 0.7, priority: 2 });
        break;
      case 'gritty':
        cTone({ freq: 82, dur: 0.3, gain: 0.12, type: 'sawtooth', cutoff: 800, priority: 2 });
        cTone({ freq: 123, dur: 0.3, gain: 0.07, type: 'sawtooth', cutoff: 900, priority: 2 });
        for (const when of [0.18, 0.27]) {
          cNoise({ dur: 0.04, gain: 0.1, freq: 1800, type: 'highpass', when, priority: 2 });
        }
        cTone({ freq: 130 * p, to: 85 * p, dur: 0.16, gain: 0.07, type: 'sawtooth', cutoff: 650, when: 0.36, priority: 2 });
        cTone({ freq: 70, to: 48, dur: 0.22, gain: 0.09, type: 'sine', when: 0.62, priority: 2 });
        break;
      case 'nurse':
        cNoise({ dur: 0.03, gain: 0.12, freq: 2600, type: 'highpass', priority: 2 });
        cNoise({ dur: 0.12, gain: 0.05, freq: 2000, to: 3200, type: 'bandpass', q: 1, when: 0.06, priority: 2 });
        cTone({ freq: 1046 * p, dur: 0.22, gain: 0.07, type: 'triangle', when: 0.2, priority: 2 });
        cTone({ freq: 1318 * p, dur: 0.26, gain: 0.06, type: 'triangle', when: 0.29, priority: 2 });
        cTone({ freq: 440 * p, to: 520 * p, dur: 0.16, gain: 0.05, type: 'triangle', when: 0.52, priority: 2 });
        cTone({ freq: 392 * p, to: 294 * p, dur: 0.3, gain: 0.05, type: 'sine', when: 0.9, priority: 2 });
        break;
      case 'bone':
        for (let i = 0; i < 7; i += 1) {
          const when = i * 0.045;
          cNoise({ dur: 0.04, gain: 0.09, freq: 2400 + i * 200, type: 'highpass', when, priority: 2 });
          cTone({ freq: 320 + (i % 3) * 90, dur: 0.05, gain: 0.06, type: 'triangle', when: when + 0.01, priority: 2 });
        }
        cTone({ freq: 220, to: 180, dur: 0.3, gain: 0.06, type: 'sawtooth', cutoff: 900, when: 0.18, priority: 2 });
        cTone({ freq: 392 * p, dur: 0.16, gain: 0.06, type: 'triangle', when: 0.55, priority: 2 });
        cTone({ freq: 587 * p, dur: 0.3, gain: 0.05, type: 'triangle', when: 0.66, priority: 2 });
        break;
      case 'pirate':
        [262, 330, 392, 523].forEach((f, i) => {
          cTone({ freq: f * p, dur: 0.2, gain: 0.08, type: 'sawtooth', cutoff: 1200, when: i * 0.11, priority: 2 });
        });
        cTone({ freq: 98, to: 60, dur: 0.22, gain: 0.1, type: 'sine', when: 0.0, priority: 2 });
        cNoise({ dur: 0.3, gain: 0.05, freq: 2600, to: 900, type: 'bandpass', q: 1.2, when: 0.45, priority: 2 });
        cTone({ freq: 1050, to: 720, dur: 0.22, gain: 0.035, type: 'sine', when: 0.62, priority: 2 });
        break;
      case 'office':
        for (const when of [0, 0.07, 0.16]) {
          cNoise({ dur: 0.03, gain: 0.08, freq: 3200, type: 'highpass', when, priority: 2 });
        }
        cTone({ freq: 880 * p, dur: 0.09, gain: 0.05, type: 'sine', when: 0.24, priority: 2 });
        cTone({ freq: 1174 * p, dur: 0.12, gain: 0.04, type: 'sine', when: 0.33, priority: 2 });
        cNoise({ dur: 0.45, gain: 0.05, freq: 900, to: 300, type: 'lowpass', when: 0.5, priority: 2 });
        cTone({ freq: 330 * p, to: 262 * p, dur: 0.4, gain: 0.04, type: 'triangle', when: 0.56, priority: 2 });
        break;
      case 'racing':
        cTone({ freq: 70, to: 190, dur: 0.3, gain: 0.1, type: 'sawtooth', cutoff: 700, priority: 2 });
        cTone({ freq: 90, to: 240, dur: 0.25, gain: 0.08, type: 'square', cutoff: 900, when: 0.3, priority: 2 });
        cTone({ freq: 240, to: 90, dur: 0.4, gain: 0.08, type: 'sawtooth', cutoff: 800, when: 0.55, priority: 2 });
        cNoise({ dur: 0.3, gain: 0.05, freq: 1400, to: 2600, type: 'bandpass', q: 0.9, when: 0.5, priority: 2 });
        cTone({ freq: 660, dur: 0.08, gain: 0.05, type: 'square', when: 0.95, priority: 2 });
        break;
      case 'cast':
        cNoise({ dur: 0.3, gain: 0.07, freq: 1600, to: 3200, type: 'bandpass', q: 0.7, priority: 2 });
        cTone({ freq: 180, to: 120, dur: 0.22, gain: 0.06, type: 'sawtooth', cutoff: 800, when: 0.2, priority: 2 });
        cTone({ freq: 110, to: 70, dur: 0.2, gain: 0.09, type: 'sine', when: 0.42, priority: 2 });
        cTone({ freq: 240 * p, to: 160 * p, dur: 0.2, gain: 0.05, type: 'square', cutoff: 900, when: 0.5, priority: 2 });
        cTone({ freq: 523 * p, dur: 0.2, gain: 0.05, type: 'triangle', when: 0.8, priority: 2 });
        break;
      case 'tourist':
        cNoise({ dur: 0.03, gain: 0.12, freq: 3800, type: 'highpass', priority: 2 });
        cTone({ freq: 120, dur: 0.05, gain: 0.08, type: 'square', when: 0.02, priority: 2 });
        cNoise({ dur: 0.05, gain: 0.05, freq: 2400, type: 'highpass', when: 0.08, priority: 2 });
        [784, 988, 1175].forEach((f, i) => {
          cTone({ freq: f * p, dur: 0.22, gain: 0.05, type: 'triangle', when: 0.18 + i * 0.07, priority: 2 });
        });
        cTone({ freq: 440 * p, to: 349 * p, dur: 0.35, gain: 0.04, type: 'triangle', when: 0.7, priority: 2 });
        break;
      case 'gothic':
        cTone({ freq: 110 * p, dur: 1.0, gain: 0.1, type: 'sine', priority: 2 });
        cTone({ freq: 165 * p, dur: 0.95, gain: 0.05, type: 'sine', priority: 2 });
        cTone({ freq: 880 * p, dur: 1.1, gain: 0.045, type: 'sine', when: 0.08, priority: 2 });
        cNoise({ dur: 0.5, gain: 0.04, freq: 3200, to: 5000, type: 'highpass', when: 0.3, priority: 2 });
        cTone({ freq: 220 * p, to: 196 * p, dur: 0.4, gain: 0.05, type: 'triangle', when: 1.0, priority: 2 });
        break;
      case 'glamour':
        cTone({ freq: 392 * p, dur: 0.2, gain: 0.08, type: 'triangle', priority: 2 });
        cTone({ freq: 494 * p, dur: 0.24, gain: 0.07, type: 'sine', when: 0.12, priority: 2 });
        cTone({ freq: 587 * p, dur: 0.3, gain: 0.055, type: 'sine', when: 0.24, priority: 2 });
        cNoise({ dur: 0.22, gain: 0.035, freq: 2600, to: 4200, type: 'bandpass', when: 0.3, priority: 2 });
        cTone({ freq: 523 * p, to: 587 * p, dur: 0.34, gain: 0.05, type: 'triangle', when: 0.52, priority: 2 });
        break;
      case 'hex':
        // low, dry stage sting: a cool minor two-note with a soft card flick
        cTone({ freq: 220 * p, dur: 0.28, gain: 0.09, type: 'triangle', priority: 2 });
        cTone({ freq: 261.6 * p, dur: 0.30, gain: 0.06, type: 'sine', when: 0.14, priority: 2 });
        cNoise({ dur: 0.10, gain: 0.04, freq: 2400, to: 1400, type: 'bandpass', q: 2.0, when: 0.22, priority: 2 });
        cTone({ freq: 196 * p, to: 174.6 * p, dur: 0.42, gain: 0.055, type: 'sine', when: 0.40, priority: 2 });
        break;
      case 'spark': {
        // bright pep-team triangle run and a pom swish
        cTone({ freq: 440 * p, dur: 0.16, gain: 0.085, type: 'triangle', priority: 2 });
        cTone({ freq: 523.3 * p, dur: 0.16, gain: 0.08, type: 'triangle', when: 0.11, priority: 2 });
        cTone({ freq: 659.3 * p, dur: 0.20, gain: 0.07, type: 'triangle', when: 0.22, priority: 2 });
        cNoise({ dur: 0.20, gain: 0.04, freq: 3200, to: 1400, type: 'bandpass', when: 0.04, priority: 2 });
        cTone({ freq: 784 * p, dur: 0.34, gain: 0.06, type: 'triangle', when: 0.40, priority: 2 });
        break;
      }
      case 'wrench': {
        // garage sting: two bright metallic taps then a rising cocky third
        cTone({ freq: 660 * p, dur: 0.12, gain: 0.09, type: 'square', cutoff: 2000, priority: 2 });
        cNoise({ dur: 0.06, gain: 0.06, freq: 3600, to: 1800, type: 'bandpass', q: 2.4, priority: 2 });
        cTone({ freq: 880 * p, dur: 0.14, gain: 0.075, type: 'triangle', when: 0.16, priority: 2 });
        cTone({ freq: 1175 * p, dur: 0.28, gain: 0.06, type: 'triangle', when: 0.3, priority: 2 });
        break;
      }
      case 'tide': {
        // open-air sea swoosh with two soft rising notes
        cNoise({ dur: 0.55, gain: 0.075, freq: 500, to: 2600, type: 'bandpass', q: 0.9, priority: 2 });
        cTone({ freq: 330 * p, to: 494 * p, dur: 0.34, gain: 0.065, type: 'triangle', when: 0.1, priority: 2 });
        cTone({ freq: 494 * p, dur: 0.36, gain: 0.045, type: 'sine', when: 0.42, priority: 2 });
        break;
      }
      case 'encore': {
        // stage flourish: bright rising triad and a little cymbal lift
        cTone({ freq: 523.3 * p, dur: 0.18, gain: 0.08, type: 'triangle', priority: 2 });
        cTone({ freq: 659.3 * p, dur: 0.2, gain: 0.07, type: 'triangle', when: 0.12, priority: 2 });
        cTone({ freq: 784 * p, dur: 0.3, gain: 0.06, type: 'triangle', when: 0.24, priority: 2 });
        cTone({ freq: 1046.5 * p, dur: 0.4, gain: 0.045, type: 'sine', when: 0.38, priority: 2 });
        cNoise({ dur: 0.34, gain: 0.035, freq: 4200, to: 6800, type: 'highpass', when: 0.05, priority: 2 });
        break;
      }
      case 'casual':
        cNoise({ dur: 0.2, gain: 0.04, freq: 1100, to: 500, type: 'lowpass', priority: 2 });
        cTone({ freq: 262 * p, dur: 0.18, gain: 0.09, type: 'triangle', priority: 2 });
        cTone({ freq: 330 * p, dur: 0.22, gain: 0.06, type: 'triangle', when: 0.14, priority: 2 });
        cTone({ freq: 294 * p, to: 262 * p, dur: 0.34, gain: 0.05, type: 'sine', when: 0.34, priority: 2 });
        break;
      default:
        cTone({ freq: 330 * p, to: 392 * p, dur: 0.16, gain: 0.1, type: 'triangle', priority: 2 });
        cTone({ freq: 494 * p, dur: 0.2, gain: 0.07, type: 'sine', when: 0.1, priority: 2 });
        break;
    }
    return true;
  }

  /**
   * Phase 3 performance markers.  Each finished flyer's clip names its own
   * sound beats (frame click, boot plant, chain, swish, heel click, bone rattle,
   * jaw click) and the controller fires each marker once, in clip time.  All
   * are synthesised on the existing sfx bus, so the volume slider and mute
   * switch already own them.  Returns false while muted or before unlock.
   */
  function performanceBusNode() {
    if (!ctx) return null;
    if (!perfBus) {
      perfBus = ctx.createGain();
      perfBus.gain.value = 1;
      const dest = busOf('sfx');
      if (dest) perfBus.connect(dest);
    }
    return perfBus;
  }

  /** Stop every scheduled performance voice at once (cancel, switch, replay, mute). */
  function stopPerformanceCue() {
    let stopped = false;
    mix.release('perf');
    if (ctx && perfBus) {
      const old = perfBus;
      perfBus = null;
      const now = ctx.currentTime;
      try {
        old.gain.cancelScheduledValues(now);
        old.gain.setValueAtTime(old.gain.value, now);
        old.gain.linearRampToValueAtTime(0.0001, now + 0.02);
      } catch (e) { /* already gone */ }
      setTimeout(() => { try { old.disconnect(); } catch (e) { /* already gone */ } }, 80);
      stopped = true;
    }
    return stopped;
  }

  // Phase 03 recovery lines: dry one-liners for the three rebuilt women.
  const RECOVERY_LINES = {
    'north-now': { text: 'That’s north now.', pitch: 1.08, rate: 1.0, note0: 330, note1: 392 },
    'two-minutes-early': { text: 'Two minutes early.', pitch: 0.86, rate: 0.92, note0: 262, note1: 220 },
    'felt-that': { text: 'Good news. I felt that.', pitch: 1.04, rate: 0.98, note0: 294, note1: 392 },
    // Phase 04: Marisol Vega's warm, amused second-take line
    'did-you-get-that': { text: 'Did you get that?', pitch: 1.06, rate: 0.96, note0: 349, note1: 294 },
    // Phase 05: Vesper Hex's low, dry stage lines
    'exactly-as-rehearsed': { text: 'Exactly as rehearsed.', pitch: 0.82, rate: 0.90, note0: 220, note1: 185 },
    'wrong-pocket': { text: 'Wrong pocket.', pitch: 0.80, rate: 0.92, note0: 208, note1: 174 },
    // Phase 06: Simone Sparks' count-in, quiet finish and short exertion sound
    'count-five-six-seven': { text: 'Five, six, seven…', pitch: 1.06, rate: 1.10, note0: 440, note1: 523 },
    'quiet-eight': { text: '…eight.', pitch: 1.02, rate: 0.88, note0: 523, note1: 659 },
    'simone-exert': { text: 'Oof!', pitch: 1.08, rate: 1.15, note0: 300, note1: 236 },
    // Phase 07: extra in-character comeback variants so the full voiced gag
    // varies from run to run. Same synthesis path, same mute gate.
    'second-take': { text: 'Second take. Better angle.', pitch: 1.06, rate: 0.98, note0: 349, note1: 392 },
    'no-flash-needed': { text: 'No flash needed. I still look good.', pitch: 1.08, rate: 0.96, note0: 392, note1: 349 },
    'off-script': { text: 'That was not in the rehearsal.', pitch: 0.82, rate: 0.90, note0: 233, note1: 196 },
    'call-it-a-detour': { text: 'Call it a detour.', pitch: 0.90, rate: 0.95, note0: 294, note1: 262 },
    'still-got-it': { text: 'Still got it.', pitch: 0.88, rate: 0.92, note0: 277, note1: 330 },
    'map-was-right': { text: 'The map was right. I was not.', pitch: 1.06, rate: 1.0, note0: 330, note1: 294 },
    'scenic-route': { text: 'I meant the scenic route.', pitch: 1.07, rate: 1.02, note0: 349, note1: 392 },
    'chart-it': { text: 'I will chart that.', pitch: 1.04, rate: 0.98, note0: 294, note1: 349 },
    'still-on-shift': { text: 'Still on shift. Unfortunately.', pitch: 1.02, rate: 0.96, note0: 294, note1: 262 },
    'right-on-time': { text: 'Right on time.', pitch: 0.86, rate: 0.92, note0: 262, note1: 294 },
    'ahead-of-schedule': { text: 'Ahead of schedule.', pitch: 0.86, rate: 0.94, note0: 262, note1: 330 },
  };

  function performanceCue(kind = '', gain = 1) {
    ensure();
    if (!ctx || muted) return false;
    if (volume <= 0.001) return false;
    const g = Math.max(0.1, Math.min(1.4, Number(gain) || 1));
    if (!mix.gate(`perf:${kind}`, 35)) return false;
    const bus = performanceBusNode();
    const t = (opts) => tone({ priority: 2, tag: 'perf', bus, ...opts, gain: (opts.gain ?? 0.1) * g });
    const n = (opts) => noise({ priority: 2, tag: 'perf', bus, ...opts, gain: (opts.gain ?? 0.1) * g });
    switch (kind) {
      case 'frame-click':
        n({ dur: 0.022, gain: 0.07, freq: 3600, type: 'highpass' });
        t({ freq: 1760, to: 1320, dur: 0.035, gain: 0.07, type: 'triangle' });
        break;
      case 'shrug':
        n({ dur: 0.16, gain: 0.035, freq: 700, to: 1500, type: 'bandpass', q: 1.2 });
        break;
      case 'boot-plant':
        t({ freq: 96, to: 58, dur: 0.14, gain: 0.16, type: 'sine' });
        n({ dur: 0.1, gain: 0.09, freq: 320, to: 120, type: 'lowpass' });
        break;
      case 'boot-push':
        n({ dur: 0.16, gain: 0.1, freq: 520, to: 180, type: 'lowpass' });
        t({ freq: 72, to: 150, dur: 0.14, gain: 0.1, type: 'sawtooth', cutoff: 500 });
        break;
      case 'boot-impact':
        t({ freq: 118, to: 44, dur: 0.22, gain: 0.22, type: 'sine' });
        n({ dur: 0.14, gain: 0.14, freq: 460, to: 110, type: 'lowpass' });
        t({ freq: 210, to: 92, dur: 0.08, gain: 0.08, type: 'triangle' });
        break;
      case 'chain':
        for (let i = 0; i < 4; i += 1) {
          n({ dur: 0.022, gain: 0.05, freq: 2800 + i * 420, type: 'highpass', when: i * 0.032 });
          t({ freq: 1900 + (i % 2) * 560, dur: 0.045, gain: 0.03, type: 'triangle', when: i * 0.032 + 0.006 });
        }
        break;
      case 'guard-ring':
        t({ freq: 1480, dur: 0.26, gain: 0.055, type: 'sine' });
        t({ freq: 2220, dur: 0.2, gain: 0.035, type: 'triangle', when: 0.01 });
        n({ dur: 0.03, gain: 0.04, freq: 4200, type: 'highpass' });
        break;
      case 'swish':
        n({ dur: 0.26, gain: 0.085, freq: 520, to: 2900, type: 'bandpass', q: 1.4 });
        n({ dur: 0.12, gain: 0.035, freq: 2400, to: 900, type: 'bandpass', q: 1.8, when: 0.1 });
        break;
      case 'heel-click':
        n({ dur: 0.018, gain: 0.11, freq: 3800, type: 'highpass' });
        t({ freq: 2100, to: 1700, dur: 0.04, gain: 0.08, type: 'triangle' });
        t({ freq: 190, to: 120, dur: 0.05, gain: 0.08, type: 'sine', when: 0.004 });
        break;
      case 'bone-rattle':
        for (let i = 0; i < 3; i += 1) {
          n({ dur: 0.03, gain: 0.045, freq: 2300 + i * 380, type: 'bandpass', q: 2.4, when: i * 0.028 });
          t({ freq: 360 + i * 70, dur: 0.045, gain: 0.035, type: 'triangle', when: i * 0.028 + 0.004 });
        }
        break;
      case 'jaw-click':
        t({ freq: 1720, to: 980, dur: 0.05, gain: 0.1, type: 'square', cutoff: 2400 });
        n({ dur: 0.02, gain: 0.12, freq: 3000, type: 'highpass' });
        t({ freq: 290, to: 170, dur: 0.055, gain: 0.11, type: 'triangle', when: 0.006 });
        break;
      case 'latch-click':
        n({ dur: 0.025, gain: 0.085, freq: 3400, type: 'highpass' });
        t({ freq: 1650, to: 1120, dur: 0.04, gain: 0.075, type: 'triangle' });
        t({ freq: 230, to: 145, dur: 0.06, gain: 0.1, type: 'sine', when: 0.006 });
        break;
      case 'leather-creak':
        n({ dur: 0.24, gain: 0.045, freq: 380, to: 760, type: 'bandpass', q: 2.6 });
        n({ dur: 0.16, gain: 0.03, freq: 900, to: 520, type: 'bandpass', q: 2.0, when: 0.14 });
        break;
      case 'leather-sigh':
        n({ dur: 0.42, gain: 0.03, freq: 700, to: 1100, type: 'bandpass', q: 1.2 });
        t({ freq: 260, to: 190, dur: 0.36, gain: 0.025, type: 'sine' });
        break;
      case 'strap-settle':
        n({ dur: 0.2, gain: 0.035, freq: 480, to: 1100, type: 'bandpass', q: 1.8 });
        break;
      case 'shutter-click':
        n({ dur: 0.02, gain: 0.12, freq: 4200, type: 'highpass' });
        t({ freq: 1900, to: 1250, dur: 0.04, gain: 0.09, type: 'square', cutoff: 2800 });
        t({ freq: 420, to: 260, dur: 0.055, gain: 0.1, type: 'triangle', when: 0.008 });
        break;
      case 'camera-swish':
        n({ dur: 0.22, gain: 0.04, freq: 600, to: 1400, type: 'bandpass', q: 1.6 });
        break;
      case 'cast-scrape':
        n({ dur: 0.26, gain: 0.07, freq: 240, to: 140, type: 'lowpass' });
        n({ dur: 0.16, gain: 0.035, freq: 780, to: 420, type: 'bandpass', q: 1.2, when: 0.04 });
        break;
      case 'cast-squeak':
        t({ freq: 1320, to: 1680, dur: 0.075, gain: 0.035, type: 'sine' });
        t({ freq: 2640, to: 2280, dur: 0.05, gain: 0.016, type: 'triangle', when: 0.02 });
        break;
      case 'cast-thud':
        t({ freq: 84, to: 52, dur: 0.19, gain: 0.16, type: 'sine' });
        n({ dur: 0.13, gain: 0.065, freq: 340, to: 150, type: 'lowpass' });
        break;
      case 'pen-tick':
        n({ dur: 0.016, gain: 0.075, freq: 3200, type: 'highpass' });
        t({ freq: 1380, to: 1040, dur: 0.035, gain: 0.065, type: 'triangle' });
        break;
      case 'pen-tick-2':
        n({ dur: 0.016, gain: 0.08, freq: 3000, type: 'highpass' });
        t({ freq: 1280, to: 980, dur: 0.038, gain: 0.068, type: 'triangle' });
        break;
      case 'paper-turn':
        n({ dur: 0.24, gain: 0.045, freq: 900, to: 2300, type: 'bandpass', q: 1.3 });
        break;
      case 'buckle-knock':
        n({ dur: 0.02, gain: 0.1, freq: 3100, type: 'highpass' });
        t({ freq: 1500, to: 980, dur: 0.045, gain: 0.075, type: 'triangle' });
        t({ freq: 208, to: 132, dur: 0.075, gain: 0.12, type: 'sine', when: 0.006 });
        t({ freq: 1640, to: 1180, dur: 0.03, gain: 0.045, type: 'square', cutoff: 2400, when: 0.03 });
        break;
      case 'fabric-rub':
        n({ dur: 0.2, gain: 0.05, freq: 420, to: 1250, type: 'bandpass', q: 1.1 });
        n({ dur: 0.14, gain: 0.035, freq: 1100, to: 520, type: 'bandpass', q: 1.6, when: 0.13 });
        break;
      case 'radio-chirp':
        n({ dur: 0.03, gain: 0.055, freq: 2700, type: 'bandpass', q: 1.4 });
        t({ freq: 1760, to: 2140, dur: 0.075, gain: 0.085, type: 'square', cutoff: 3200, when: 0.015 });
        t({ freq: 2140, to: 1620, dur: 0.06, gain: 0.07, type: 'square', cutoff: 3000, when: 0.105 });
        n({ dur: 0.05, gain: 0.035, freq: 1900, type: 'bandpass', q: 1.2, when: 0.17 });
        break;
      case 'sole-skid':
        n({ dur: 0.2, gain: 0.085, freq: 1700, to: 420, type: 'bandpass', q: 1.3 });
        n({ dur: 0.11, gain: 0.055, freq: 620, to: 240, type: 'lowpass' });
        t({ freq: 126, to: 86, dur: 0.09, gain: 0.07, type: 'triangle', when: 0.018 });
        break;
      case 'palm-contact':
        t({ freq: 108, to: 58, dur: 0.13, gain: 0.16, type: 'sine' });
        n({ dur: 0.07, gain: 0.1, freq: 720, to: 300, type: 'bandpass', q: 0.9 });
        n({ dur: 0.14, gain: 0.03, freq: 1300, to: 700, type: 'bandpass', q: 1.5, when: 0.025 });
        break;
      case 'paper-rustle':
        n({ dur: 0.34, gain: 0.055, freq: 1600, to: 3400, type: 'bandpass', q: 0.9 });
        n({ dur: 0.16, gain: 0.04, freq: 2900, to: 1200, type: 'bandpass', q: 1.4, when: 0.14 });
        n({ dur: 0.09, gain: 0.03, freq: 3700, type: 'highpass', when: 0.26 });
        break;
      case 'bead-tick':
        n({ dur: 0.018, gain: 0.08, freq: 4200, type: 'highpass' });
        t({ freq: 2100, to: 1560, dur: 0.05, gain: 0.065, type: 'triangle' });
        t({ freq: 2650, to: 2240, dur: 0.035, gain: 0.04, type: 'sine', when: 0.045 });
        break;
      case 'boot-thud':
        t({ freq: 92, to: 48, dur: 0.19, gain: 0.17, type: 'sine' });
        n({ dur: 0.12, gain: 0.07, freq: 380, to: 140, type: 'lowpass' });
        t({ freq: 170, to: 96, dur: 0.07, gain: 0.075, type: 'triangle', when: 0.006 });
        break;
      case 'shield-tick':
        n({ dur: 0.02, gain: 0.085, freq: 3600, type: 'highpass' });
        t({ freq: 1720, to: 1220, dur: 0.055, gain: 0.075, type: 'triangle' });
        t({ freq: 2840, to: 2360, dur: 0.045, gain: 0.04, type: 'sine', when: 0.03 });
        t({ freq: 205, to: 150, dur: 0.07, gain: 0.065, type: 'sine', when: 0.004 });
        break;
      case 'coat-sweep':
        n({ dur: 0.42, gain: 0.05, freq: 300, to: 780, type: 'bandpass', q: 0.9 });
        n({ dur: 0.26, gain: 0.033, freq: 720, to: 260, type: 'bandpass', q: 1.2, when: 0.2 });
        break;
      case 'watch-tick':
        n({ dur: 0.014, gain: 0.085, freq: 4600, type: 'highpass' });
        t({ freq: 2520, to: 1980, dur: 0.038, gain: 0.07, type: 'triangle' });
        t({ freq: 210, to: 165, dur: 0.045, gain: 0.045, type: 'sine', when: 0.005 });
        break;
      case 'engine-rev':
        t({ freq: 74, to: 122, dur: 0.16, gain: 0.09, type: 'sawtooth', cutoff: 620 });
        t({ freq: 148, to: 320, dur: 0.3, gain: 0.065, type: 'sawtooth', cutoff: 1100, when: 0.12 });
        t({ freq: 296, to: 640, dur: 0.26, gain: 0.035, type: 'square', cutoff: 1500, when: 0.18 });
        n({ dur: 0.28, gain: 0.035, freq: 320, to: 900, type: 'bandpass', q: 1.0, when: 0.12 });
        t({ freq: 210, to: 90, dur: 0.24, gain: 0.05, type: 'sawtooth', cutoff: 700, when: 0.5 });
        break;
      case 'servo-tick':
        n({ dur: 0.018, gain: 0.07, freq: 3600, type: 'highpass' });
        t({ freq: 620, to: 500, dur: 0.045, gain: 0.055, type: 'square', cutoff: 1900 });
        break;
      case 'servo-whine':
        t({ freq: 320, to: 580, dur: 0.34, gain: 0.04, type: 'sawtooth', cutoff: 1600 });
        t({ freq: 640, to: 1160, dur: 0.22, gain: 0.024, type: 'triangle', when: 0.1 });
        n({ dur: 0.18, gain: 0.03, freq: 1200, to: 2400, type: 'bandpass', q: 2.2, when: 0.12 });
        break;
      case 'hydraulic-lock':
        t({ freq: 110, to: 64, dur: 0.16, gain: 0.12, type: 'sine' });
        n({ dur: 0.03, gain: 0.1, freq: 2400, type: 'highpass', when: 0.02 });
        t({ freq: 430, to: 280, dur: 0.09, gain: 0.06, type: 'square', cutoff: 1500, when: 0.025 });
        n({ dur: 0.16, gain: 0.04, freq: 900, to: 380, type: 'bandpass', q: 1.4, when: 0.1 });
        break;
      case 'crate-impact':
        t({ freq: 62, to: 34, dur: 0.28, gain: 0.2, type: 'sine' });
        n({ dur: 0.2, gain: 0.085, freq: 260, to: 86, type: 'lowpass' });
        t({ freq: 148, to: 76, dur: 0.12, gain: 0.075, type: 'triangle', when: 0.01 });
        n({ dur: 0.06, gain: 0.04, freq: 620, to: 280, type: 'bandpass', q: 1.6, when: 0.08 });
        break;
      case 'found-the-exit': {
        // Viper's dry one-liner on the first hard landing of a run: short, low
        // and flat.  A browser without a speech voice gets a deadpan two-note
        // answer on the performance bus instead.
        let spoken = false;
        try {
          if (window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function') {
            const u = new window.SpeechSynthesisUtterance('Found the exit.');
            u.pitch = 0.9;
            u.rate = 0.95;
            u.volume = Math.max(0.05, Math.min(1, 0.9 * g * volume));
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(u);
            spoken = true;
          }
        } catch (e) { spoken = false; }
        if (!spoken) {
          t({ freq: 300, to: 252, dur: 0.11, gain: 0.10, type: 'triangle' });
          t({ freq: 252, to: 206, dur: 0.16, gain: 0.09, type: 'triangle', when: 0.13 });
        }
        break;
      }
      case 'north-now':
      case 'two-minutes-early':
      case 'felt-that':
      case 'did-you-get-that':
      case 'exactly-as-rehearsed':
      case 'wrong-pocket':
      case 'count-five-six-seven':
      case 'quiet-eight':
      case 'simone-exert':
      case 'second-take':
      case 'no-flash-needed':
      case 'off-script':
      case 'call-it-a-detour':
      case 'still-got-it':
      case 'map-was-right':
      case 'scenic-route':
      case 'chart-it':
      case 'still-on-shift':
      case 'right-on-time':
      case 'ahead-of-schedule': {
        // Phase 03: one dry recovery line per woman on her first hard landing
        // of a run.  A browser without a speech voice gets a short two-note
        // answer on the performance bus instead.
        const line = RECOVERY_LINES[kind] || RECOVERY_LINES['north-now'];
        let spoken = false;
        try {
          if (window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function') {
            const u = new window.SpeechSynthesisUtterance(line.text);
            u.pitch = line.pitch;
            u.rate = line.rate;
            u.volume = Math.max(0.05, Math.min(1, 0.9 * g * volume));
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(u);
            spoken = true;
          }
        } catch (e) { spoken = false; }
        if (!spoken) {
          t({ freq: line.note0, to: line.note0 * 0.84, dur: 0.11, gain: 0.10, type: 'triangle' });
          t({ freq: line.note1, to: line.note1 * 0.82, dur: 0.16, gain: 0.09, type: 'triangle', when: 0.13 });
        }
        break;
      }
      // Phase 9: Marisol Vega's photo-act cues (all synthesised)
      case 'heel-tap':
        t({ freq: 880, to: 520, dur: 0.05, gain: 0.12, type: 'triangle' });
        n({ dur: 0.03, gain: 0.06, freq: 2400, type: 'highpass' });
        break;
      case 'shade-click':
        n({ dur: 0.02, gain: 0.05, freq: 3200, type: 'highpass' });
        t({ freq: 1320, to: 990, dur: 0.04, gain: 0.06, type: 'triangle' });
        break;
      case 'shade-slip':
        n({ dur: 0.05, gain: 0.04, freq: 1800, to: 900, type: 'bandpass', q: 4 });
        t({ freq: 660, to: 440, dur: 0.07, gain: 0.05, type: 'triangle' });
        break;
      case 'hair-swoosh':
        n({ dur: 0.18, gain: 0.05, freq: 600, to: 2200, type: 'bandpass', q: 1.0 });
        break;
      case 'glint-tink':
        t({ freq: 2637, dur: 0.10, gain: 0.06, type: 'sine' });
        t({ freq: 3520, dur: 0.16, gain: 0.045, type: 'sine', when: 0.05 });
        break;
      // Phase 05: Vesper Hex's card act (all synthesised paper sounds)
      case 'card-flip':
        n({ dur: 0.07, gain: 0.05, freq: 1200, to: 3200, type: 'bandpass', q: 1.2 });
        t({ freq: 740, to: 980, dur: 0.05, gain: 0.035, type: 'triangle' });
        break;
      case 'card-snap':
        n({ dur: 0.025, gain: 0.09, freq: 4200, type: 'highpass' });
        t({ freq: 520, to: 260, dur: 0.06, gain: 0.07, type: 'triangle' });
        break;
      case 'card-pop':
        t({ freq: 380, to: 1040, dur: 0.07, gain: 0.08, type: 'triangle' });
        n({ dur: 0.04, gain: 0.045, freq: 2600, type: 'highpass', when: 0.01 });
        break;
      case 'card-peel':
        n({ dur: 0.22, gain: 0.045, freq: 900, to: 2800, type: 'bandpass', q: 3.2 });
        t({ freq: 300, to: 420, dur: 0.18, gain: 0.03, type: 'triangle' });
        break;
      case 'card-flutter':
        for (let k = 0; k < 5; k += 1) n({ dur: 0.045, gain: 0.035 - k * 0.004, freq: 1800 + k * 260, to: 2600, type: 'bandpass', q: 2.0, when: 0.08 + k * 0.10 });
        break;
      // Phase 06: Simone Sparks' cheer-act cues (all synthesised)
      case 'pom-clap':
        n({ dur: 0.03, gain: 0.13, freq: 2400, to: 900, type: 'bandpass', q: 1.1 });
        n({ dur: 0.05, gain: 0.055, freq: 5200, type: 'highpass', when: 0.006 });
        t({ freq: 280, to: 150, dur: 0.045, gain: 0.06, type: 'triangle' });
        break;
      case 'pom-squeak':
        t({ freq: 1240, to: 2140, dur: 0.09, gain: 0.06, type: 'sine' });
        t({ freq: 2480, to: 3100, dur: 0.055, gain: 0.028, type: 'triangle', when: 0.05 });
        n({ dur: 0.04, gain: 0.028, freq: 3800, type: 'highpass', when: 0.02 });
        break;
      case 'court-stamp':
        t({ freq: 84, to: 44, dur: 0.16, gain: 0.2, type: 'sine' });
        n({ dur: 0.09, gain: 0.09, freq: 420, to: 140, type: 'lowpass' });
        n({ dur: 0.025, gain: 0.04, freq: 2800, type: 'highpass', when: 0.01 });
        break;
      default:
        return false;
    }
    return true;
  }

  /* ------------------------------------------------------ flying screams */

  /**
   * One synthesised voice. Three sources feed three formant bands, the pitch
   * rides a single glide curve, and a growl LFO rides the amplitude. Everything
   * is scheduled on the audio clock, so a big frame cannot smear the shape.
   */
  function screamVoice(cfg, p, when = 0, level = 1) {
    if (!ctx || !sfxBus) return false;
    const t0 = ctx.currentTime + when;
    const dur = Math.max(0.25, cfg.dur || 0.9);
    const tail = 0.32;
    const end = t0 + dur + tail + 0.1;
    const base = Math.max(40, (cfg.base || 180) * p);
    const head = cfg.formant || 1;

    // the voice has to sit over the launch transient without burying it: the
    // formant bands throw most of the source energy away, so it is lifted back
    const bus = ctx.createGain();
    bus.gain.value = (cfg.gain || 0.5) * level * 1.35;
    out(bus, cfg.pan || 0, 'sfx');

    // the throat: a saw for the buzz, a square for grit, a sine for the chest
    const src = ctx.createOscillator();
    src.type = cfg.wave || 'sawtooth';
    const buzz = ctx.createGain();
    buzz.gain.value = 0.6;
    src.connect(buzz);

    const grit = ctx.createOscillator();
    grit.type = 'square';
    grit.detune.value = -6;
    const gritGain = ctx.createGain();
    gritGain.gain.value = 0.22 + (cfg.bright || 0) * 0.3;
    grit.connect(gritGain);

    const chest = ctx.createOscillator();
    chest.type = 'sine';
    const chestGain = ctx.createGain();
    chestGain.gain.value = 0.42;
    chest.connect(chestGain);

    // the pitch shape is the excitement: one curve drives every source
    const n = Math.max(12, Math.round(dur * 60));
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i += 1) curve[i] = base * shapeAt(cfg.curve, i / (n - 1));
    const chestCurve = new Float32Array(n);
    for (let i = 0; i < n; i += 1) chestCurve[i] = curve[i] * 0.5;
    src.frequency.setValueCurveAtTime(curve, t0, dur);
    grit.frequency.setValueCurveAtTime(curve, t0, dur);
    chest.frequency.setValueCurveAtTime(chestCurve, t0, dur);

    // a wobble on the way down: nobody holds a scream perfectly straight
    if (cfg.vib && cfg.vib[1] > 0) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = cfg.vib[0];
      const depth = ctx.createGain();
      depth.gain.value = base * cfg.vib[1];
      lfo.connect(depth);
      depth.connect(src.frequency);
      depth.connect(grit.frequency);
      lfo.start(t0);
      lfo.stop(end);
    }

    // the mouth: three resonant bands, sliding from one vowel to the other
    const voice = ctx.createGain();
    voice.gain.value = 1;
    const from = VOWELS[cfg.vowel && cfg.vowel[0]] || VOWELS.ah;
    const to = VOWELS[(cfg.vowel && cfg.vowel[1]) || 'ah'] || from;
    const bands = [1, 0.52, 0.28];
    const qBase = cfg.q || 9;
    for (let f = 0; f < 3; f += 1) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const a = from[f] * head;
      const b = to[f] * head;
      bp.frequency.value = a;
      const morph = new Float32Array(9);
      for (let i = 0; i < morph.length; i += 1) {
        const u = i / (morph.length - 1);
        // the mouth opens early and settles late, so the vowel reads as speech
        morph[i] = a + (b - a) * Math.min(1, Math.pow(u, 0.7));
      }
      bp.frequency.setValueCurveAtTime(morph, t0, dur);
      bp.Q.value = qBase * (1 + f * 0.18);
      const g = ctx.createGain();
      g.gain.value = bands[f];
      buzz.connect(bp);
      gritGain.connect(bp);
      chestGain.connect(bp);
      bp.connect(g);
      g.connect(voice);
    }

    // envelope, with the growl summed on top of it
    const amp = ctx.createGain();
    amp.gain.value = 0.0001;
    voice.connect(amp);
    amp.connect(bus);
    const attack = 0.025;
    const hold = dur * 0.72;
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(0.9, t0 + attack + 0.03);
    amp.gain.setValueAtTime(0.9, t0 + hold);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + tail);

    // a laugh is the same scream with holes punched in it
    if (cfg.laugh) {
      const step = 1 / cfg.laugh;
      for (let u = attack + 0.03; u < hold - step; u += step) {
        amp.gain.setValueAtTime(0.9, t0 + u);
        amp.gain.linearRampToValueAtTime(0.42, t0 + u + step * 0.45);
        amp.gain.linearRampToValueAtTime(0.9, t0 + u + step * 0.9);
      }
    }

    if (cfg.rough > 0) {
      const growl = ctx.createOscillator();
      growl.type = 'square';
      growl.frequency.value = 26 + cfg.rough * 30;
      const growlGain = ctx.createGain();
      growlGain.gain.value = cfg.rough * 0.42;
      growl.connect(growlGain);
      growlGain.connect(amp.gain);
      growl.start(t0);
      growl.stop(end);
    }

    // air in the throat, and the rasp of it leaving
    if (cfg.breath > 0 && noiseBuf) {
      const air = ctx.createBufferSource();
      air.buffer = noiseBuf;
      air.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850 * head;
      bp.Q.value = 1.1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.17 * cfg.breath, t0 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.9);
      air.connect(bp);
      bp.connect(g);
      g.connect(bus);
      air.start(t0);
      air.stop(end);
    }

    // the street throws the shout back off the shop fronts
    if (cfg.echo) {
      const delay = ctx.createDelay(1);
      delay.delayTime.value = cfg.echoDelay || 0.18;
      const fb = ctx.createGain();
      fb.gain.value = 0.22;
      const wet = ctx.createGain();
      wet.gain.value = cfg.echo;
      bus.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      out(wet, -(cfg.pan || 0), 'sfx');
    }

    src.start(t0);
    grit.start(t0);
    chest.start(t0);
    src.stop(end);
    grit.stop(end);
    chest.stop(end);
    window.setTimeout(() => {
      try { bus.disconnect(); } catch (e) { /* torn down with the context */ }
    }, Math.round((when + dur + tail + 1) * 1000));
    return true;
  }

  /**
   * The flyer's scream on release. Keyed by the same profile as the signature
   * sting, so each character has one voice from the roster to the sling.
   *
   * The recorded takes are split into a male pool and a female pool, and the
   * flyer's own gender picks it: a man screams like a man, a woman like a woman.
   * The pool's takes are pinned per profile so two neighbours do not share a
   * recording, then pitched to the character's own voice.
   */
  function characterScream(profile = 'casual', pitch = 1, gender = 'male') {
    ensure();
    if (!ctx || !sfxBus) return false;
    const cfg = SCREAMS[profile] || SCREAMS.casual;
    if (!mix.gate('scream', 280)) return false;
    if (!mix.allowVoice((cfg.dur || 0.9) + 0.35, 2)) return false;
    const p = Math.max(0.6, Math.min(1.6, Number(pitch) || 1));
    lastVoice = cfg;
    lastGender = gender === 'female' ? 'female' : 'male';
    if (bank) {
      const order = Object.keys(SCREAMS).indexOf(profile);
      const played = bank.play(SCREAM_TAKES[lastGender], {
        gain: 0.44,
        rate: Math.max(0.74, Math.min(1.4, ((cfg.base || 170) / 185) * p)),
        priority: 2, jitter: 0.02, choose: order < 0 ? 0 : order,
      });
      if (played) return true;
    }
    return screamVoice(cfg, p);
  }

  /** A purchase landed: a cash-register ching, then two bright notes upward. */
  function purchase() {
    ensure();
    if (!ctx) return;
    mix.gate('purchase', 500);
    // the money itself lands first, then the chime
    if (bank) {
      // the Ouch Bucks themselves: notes counted out, a coin of change on top
      bank.play('cash:paper', { gain: 0.5, bus: 'ui', priority: 3, jitter: 0.04 });
      bank.play('cash:flip', { gain: 0.55, bus: 'ui', priority: 3, delay: 0.14, jitter: 0.04 });
      bank.play('coins:chipsStack', { gain: 0.34, bus: 'ui', priority: 3, delay: 0.3, jitter: 0.05 });
    }
    noise({ dur: 0.08, gain: 0.12, freq: 5200, to: 2400, type: 'bandpass', q: 2.2, priority: 3 });
    tone({ freq: 1180, dur: 0.5, gain: 0.1, type: 'triangle', priority: 3 });
    tone({ freq: 1760, dur: 0.42, gain: 0.06, type: 'sine', when: 0.012, priority: 3 });
    tone({ freq: 2640, dur: 0.3, gain: 0.032, type: 'sine', when: 0.02, priority: 3 });
    tone({ freq: 880, to: 1320, dur: 0.12, gain: 0.12, type: 'square', when: 0.16, priority: 2 });
    tone({ freq: 1320, to: 1980, dur: 0.16, gain: 0.09, type: 'square', when: 0.26, priority: 2 });
  }

  /* ------------------------------------------------------- cash and menus */

  /**
   * Ouch Bucks are banknotes, so the money in this game is paper: one note
   * snapping, a handful of them moving, a stack squared up on the counter, or
   * a run of them being counted. Recorded, never synthesised.
   */
  function cash(kind = 'note', { gain = 0.5, delay = 0, jitter = 0.05 } = {}) {
    if (!bank) return false;
    const take =
      kind === 'paper' ? 'paper'
      : kind === 'flip' ? 'flip'
      : kind === 'stack' ? 'stack'
      : 'note';
    return !!bank.play(`cash:${take}`, { gain, bus: 'ui', priority: 1, delay, jitter });
  }

  /**
   * A screen arriving. Not a click: each menu gets its own short phrase, so
   * walking from the title to the store to the roster never sounds like the
   * same button pressed three times.
   */
  function menu(moment = 'title') {
    ensure();
    if (!ctx) return;
    if (!mix.gate(`menu:${moment}`, 260)) return;
    switch (moment) {
      case 'title':
        // the house lights coming up: an airy swell, a rising third, and paper
        noise({ dur: 0.85, gain: 0.05, freq: 380, to: 2600, type: 'bandpass', q: 0.8, attack: 0.42 });
        tone({ freq: 262, to: 392, dur: 0.6, gain: 0.055, type: 'triangle' });
        tone({ freq: 523, dur: 0.5, gain: 0.035, type: 'sine', when: 0.2 });
        tone({ freq: 784, dur: 0.42, gain: 0.024, type: 'sine', when: 0.33 });
        cash('paper', { gain: 0.22, delay: 0.18, jitter: 0.1 });
        break;
      case 'levels':
        noise({ dur: 0.26, gain: 0.05, freq: 2400, to: 700, type: 'bandpass', q: 1.1, attack: 0.05 });
        tone({ freq: 740, to: 520, dur: 0.11, gain: 0.05, type: 'triangle', when: 0.05 });
        break;
      case 'characters':
        tone({ freq: 880, dur: 0.06, gain: 0.045, type: 'sine' });
        tone({ freq: 1174, dur: 0.08, gain: 0.03, type: 'sine', when: 0.055 });
        break;
      case 'store':
        // the counter: a note set down, then the register's little lift
        cash('note', { gain: 0.4 });
        tone({ freq: 622, dur: 0.12, gain: 0.045, type: 'triangle', when: 0.09 });
        tone({ freq: 932, dur: 0.16, gain: 0.03, type: 'sine', when: 0.17 });
        break;
      case 'daily':
        tone({ freq: 740, dur: 0.14, gain: 0.05, type: 'triangle' });
        tone({ freq: 1108, dur: 0.13, gain: 0.034, type: 'sine', when: 0.08 });
        tone({ freq: 1480, dur: 0.12, gain: 0.022, type: 'sine', when: 0.16 });
        break;
      case 'legends':
        tone({ freq: 494, dur: 0.2, gain: 0.055, type: 'triangle' });
        tone({ freq: 740, dur: 0.18, gain: 0.036, type: 'sine', when: 0.07 });
        cash('flip', { gain: 0.26, delay: 0.2, jitter: 0.08 });
        break;
      case 'options':
      case 'credits':
      case 'gallery':
        noise({ dur: 0.03, gain: 0.03, freq: 2800, to: 1500, type: 'highpass' });
        tone({ freq: 700, dur: 0.05, gain: 0.03, type: 'sine' });
        break;
      default:
        return;
    }
  }

  /** A character leaving the shop as yours: a note snapped flat, then the chime. */
  function unlock() {
    ensure();
    if (!ctx) return;
    if (!mix.gate('unlock', 400)) return;
    cash('note', { gain: 0.5 });
    cash('flip', { gain: 0.3, delay: 0.3, jitter: 0.02 });
    tone({ freq: 660, dur: 0.3, gain: 0.06, type: 'triangle', when: 0.06, priority: 2 });
    tone({ freq: 880, dur: 0.3, gain: 0.05, type: 'triangle', when: 0.14, priority: 2 });
    tone({ freq: 1320, dur: 0.42, gain: 0.038, type: 'sine', when: 0.23, priority: 2 });
    noise({ dur: 0.3, gain: 0.022, freq: 5200, to: 7600, type: 'highpass', when: 0.24, priority: 1 });
  }

  /** Ouch Bucks landing in the wallet. Subtle: it happens constantly. */
  function reward(kind = 'bucks') {
    ensure();
    if (!ctx) return;
    if (!mix.gate(`reward:${kind}`, 240)) return;
    if (kind === 'cash') {
      // a payout: the stack goes down, the notes move, then they're counted
      cash('stack', { gain: 0.55 });
      cash('paper', { gain: 0.4, delay: 0.08 });
      cash('flip', { gain: 0.34, delay: 0.34 });
      tone({ freq: 990, dur: 0.26, gain: 0.05, type: 'sine', when: 0.03, priority: 2 });
      tone({ freq: 1480, dur: 0.3, gain: 0.034, type: 'sine', when: 0.12, priority: 2 });
      return;
    }
    cash('note', { gain: 0.44 });
    tone({ freq: 1174, dur: 0.15, gain: 0.055, type: 'triangle', priority: 2 });
    tone({ freq: 1760, dur: 0.22, gain: 0.03, type: 'sine', when: 0.055, priority: 2 });
  }

  /** A challenge closing: three rising notes, and the pay counted out. */
  function challenge(kind = 'done') {
    ensure();
    if (!ctx) return;
    if (!mix.gate(`challenge:${kind}`, 500)) return;
    const sweep = kind === 'sweep';
    if (sweep) duck(0.7, 1400);
    const notes = sweep ? [523, 659, 784, 1046] : [523, 659, 784];
    notes.forEach((freq, i) => {
      tone({ freq, dur: 0.26 + i * 0.06, gain: 0.062 - i * 0.006, type: 'triangle', when: i * 0.085, priority: 3 });
      tone({ freq: freq * 2, dur: 0.2, gain: 0.022, type: 'sine', when: i * 0.085 + 0.01, priority: 2 });
    });
    cash('flip', { gain: sweep ? 0.4 : 0.3, delay: sweep ? 0.36 : 0.3, jitter: 0.03 });
    if (sweep) cash('stack', { gain: 0.4, delay: 0.52, jitter: 0.03 });
  }

  /**
   * The daily launch's prize card. One rising phrase, fanned out by what the
   * wheel paid: a small win is a bright two-note lift, a big one gets the full
   * run and the chime, and the jackpot gets the arcade — a six-note fanfare, the
   * money counted out twice and a crowd that means it. The bed ducks under the
   * bigger two so the win lands over the fairground rather than inside it.
   */
  function prize(tier = 'small') {
    ensure();
    if (!ctx) return;
    const kind = tier === 'jackpot' ? 'jackpot' : tier === 'big' ? 'big' : 'small';
    if (!mix.gate(`prize:${kind}`, 600)) return;
    const bus = 'ui';
    const isJackpot = kind === 'jackpot';
    const isBig = kind === 'big';
    if (kind !== 'small') duck(isJackpot ? 0.45 : 0.62, 1400);

    const notes = isJackpot ? [523, 659, 784, 1046, 1318, 1568]
      : isBig ? [523, 659, 784, 1046]
      : [659, 880];
    const step = isJackpot ? 0.075 : 0.095;
    notes.forEach((freq, i) => {
      tone({
        freq, dur: 0.22 + i * 0.05, gain: Math.max(0.03, 0.062 - i * 0.004),
        type: 'triangle', when: i * step, bus, priority: 3,
      });
      tone({ freq: freq * 2, dur: 0.16, gain: 0.02, type: 'sine', when: i * step + 0.012, bus, priority: 2 });
    });
    // the sparkle on top, so even the smallest win has a shine
    tone({ freq: 2093, dur: 0.34, gain: 0.02, type: 'sine', when: notes.length * step, bus, priority: 2 });
    // the payout itself: a stack squared up, then the notes flipped through
    cash('stack', { gain: 0.4, delay: 0.1, jitter: 0.04 });
    cash('flip', { gain: 0.3, delay: notes.length * step + 0.05, jitter: 0.03 });
    if (isJackpot) {
      noise({ dur: 1.1, gain: 0.05, freq: 2600, to: 7200, type: 'highpass', when: 0.1, attack: 0.5, bus, priority: 1 });
      cash('stack', { gain: 0.36, delay: 0.48, jitter: 0.03 });
      cash('paper', { gain: 0.3, delay: 0.72, jitter: 0.05 });
      // the room reacting, not a recorded crowd: the same voice the park bed uses
      poolCheer();
    }
  }

  /**
   * The launch is over. A wreck that ended on a record still gets the good
   * version; a wasted launch gets a shrug, not a scolding.
   */
  function results(kind = 'win') {
    ensure();
    if (!ctx) return;
    if (!mix.gate('results', 400)) return;
    const lose = kind === 'lose';
    duck(lose ? 0.6 : 0.5, 1200);
    if (lose) {
      const fall = [392, 311, 233];
      fall.forEach((freq, i) => {
        tone({ freq, dur: 0.34, gain: 0.075 - i * 0.01, type: 'triangle', when: i * 0.16, priority: 3 });
        tone({ freq: freq / 2, dur: 0.4, gain: 0.045, type: 'sine', when: i * 0.16, priority: 2 });
      });
      tone({ freq: 120, to: 62, dur: 0.5, gain: 0.16, type: 'sine', when: 0.3, priority: 3 });
      cash('paper', { gain: 0.16, delay: 0.5, jitter: 0.1 });
      return;
    }
    const rise = [523, 659, 784, 1046];
    rise.forEach((freq, i) => {
      tone({ freq, dur: 0.24 + i * 0.08, gain: 0.06, type: 'triangle', when: i * 0.075, priority: 3 });
    });
    tone({ freq: 2093, dur: 0.36, gain: 0.022, type: 'sine', when: 0.24, priority: 2 });
    cash('flip', { gain: 0.34, delay: 0.3, jitter: 0.03 });
    cash('flip', { gain: 0.26, delay: 0.62, jitter: 0.03 });
  }

  /** the cartoon sting when the production logo lands; browsers that block
   *  audio before a tap get it the moment sound is allowed instead */
  /**
   * The production card. A body whistles in, the wall lets go, and the studio
   * mark gets a chord of its own. Four stages, timed by the cutscene.
   */
  function brandCue(stage = 'impact') {
    ensure();
    if (!ctx) return;
    if (!mix.gate(`brand:${stage}`, 90)) return;

    if (stage === 'whoosh') {
      // the incoming whistle, then wind over the shoulder
      noise({ dur: 1.05, gain: 0.2, freq: 300, to: 2600, type: 'bandpass', q: 0.7, attack: 0.3, priority: 2 });
      tone({ freq: 620, to: 1480, dur: 0.7, gain: 0.06, type: 'sine', when: 0.1, priority: 2 });
      tone({ freq: 930, to: 2100, dur: 0.5, gain: 0.03, type: 'triangle', when: 0.24, priority: 1 });
      noise({ dur: 0.5, gain: 0.05, freq: 1400, to: 3600, type: 'highpass', when: 0.35, priority: 1 });
      return;
    }

    if (stage === 'impact') {
      duck(0.4, 900);
      // the wall: a sub thump, a low body of noise, then a hundred bricks
      tone({ freq: 150, to: 26, dur: 0.95, gain: 0.5, type: 'sine', priority: 3 });
      noise({ dur: 0.7, gain: 0.46, freq: 2100, to: 110, type: 'lowpass', q: 0.9, priority: 3 });
      noise({ dur: 0.28, gain: 0.3, freq: 5200, to: 1400, type: 'highpass', priority: 3 });
      // the funny part: a rubbery bonk right behind the crunch
      tone({ freq: 330, to: 78, dur: 0.26, gain: 0.2, type: 'triangle', when: 0.07, priority: 2 });
      tone({ freq: 660, to: 170, dur: 0.14, gain: 0.09, type: 'square', when: 0.06, priority: 2 });
      tone({ freq: 120, to: 210, dur: 0.18, gain: 0.1, type: 'sine', when: 0.2, priority: 2 });
      for (let i = 0; i < 14; i += 1) {
        noise({
          dur: 0.06 + Math.random() * 0.05,
          gain: 0.1 + Math.random() * 0.08,
          freq: 2600 - i * 110, to: 640 + Math.random() * 500,
          type: 'bandpass', q: 2.2, when: i * 0.028, pan: rnd(-0.7, 0.7), priority: 2,
        });
      }
      for (let i = 0; i < 8; i += 1) {
        noise({ dur: 0.05, gain: 0.045, freq: 3400, to: 1300, type: 'highpass', when: 0.32 + i * 0.085, pan: rnd(-0.85, 0.85), priority: 1 });
      }
      return;
    }

    if (stage === 'settle') {
      // the pile easing down, and one last brick finding the floor
      noise({ dur: 1.3, gain: 0.12, freq: 240, to: 90, type: 'lowpass', attack: 0.12, priority: 1 });
      for (let i = 0; i < 5; i += 1) {
        noise({ dur: 0.07, gain: 0.06, freq: 1900 - i * 180, to: 500, type: 'bandpass', q: 2, when: i * 0.16 + Math.random() * 0.08, pan: rnd(-0.6, 0.6), priority: 1 });
      }
      tone({ freq: 96, to: 60, dur: 0.5, gain: 0.1, type: 'sine', when: 0.05, priority: 1 });
      return;
    }

    // reveal: a warm major chord, soft attack, with a shimmer on top
    if (stage === 'reveal') {
      const notes = [196, 293.7, 392, 493.9];
      notes.forEach((f, i) => {
        tone({ freq: f, dur: 2.2, gain: 0.055, type: 'sine', when: i * 0.07, curve: 0.22, priority: 2 });
        tone({ freq: f * 2, dur: 1.5, gain: 0.018, type: 'triangle', when: i * 0.07 + 0.02, curve: 0.3, priority: 1 });
      });
      noise({ dur: 1.4, gain: 0.03, freq: 3200, to: 6200, type: 'highpass', attack: 0.3, priority: 1 });
      tone({ freq: 1046.5, dur: 1.6, gain: 0.02, type: 'sine', when: 0.3, curve: 0.4, priority: 1 });
    }
  }


  /* --------------------------------------------------------------- music */

  /*
   * The menu gets a real punk band when its recording is there: a CC0 track
   * (annandistance, "Fast Cheerful punk rock lo-fi", OpenGameArt) streamed
   * through musicBus, so nothing is decoded into phone memory and the MUSIC
   * slider owns it. The synth below stays as the fallback for a missing or
   * failed file, and for the moment before audio unlocks.
   */
  // "Nerve Damage" by Punk Rock Opera (Free Music Archive, CC BY 4.0) was the
  // menu and background track before the playlist. It is now the fallback for a
  // playlist where every file failed, not one of the songs in the cycle.
  //
  // public/nerve-damage-loop.mp3 is the same recording prepared for looping:
  // the 1.1 s of dead air at the head is gone, and the last 60 ms are blended
  // back over the first 60 ms with an equal-power fade, so the file ends on the
  // exact sample the next repetition starts on. The song itself is untouched;
  // public/nerve-damage-half.mp3 is the original and stays as the fallback.
  const MENU_TRACK = 'music:nerve_damage';
  const MENU_TRACK_FALLBACK = 'music:nerve_damage_full';
  const MENU_TRACK_GAIN = 1.0;
  const MUSIC_BPM = 172;
  const MUSIC_STEP = 60 / MUSIC_BPM / 4;
  const MUSIC_BARS = 8;
  const MUSIC_CHORDS = [82.41, 82.41, 98.0, 110.0, 82.41, 82.41, 98.0, 123.47]; // E E G A E E G B
  const MUSIC_GTR = [1, 0, 0.5, 0, 0.7, 0, 1, 0, 0.85, 0, 0.5, 0, 0.7, 0, 0.95, 0];
  const MUSIC_KICK = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0];
  const MUSIC_SNARE = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
  const MUSIC_HAT = [1, 0, 0.45, 0, 0.85, 0, 0.45, 0, 1, 0, 0.45, 0, 0.85, 0, 0.45, 0.6];

  /* ------------------------------------------------------- music playlist */

  /*
   * Eight recorded tracks, shipped in public/music and played through musicBus, so
   * the MUSIC slider and the mute in OPTIONS keep working without a second volume
   * chain. One <audio> element carries the whole list: it owns its own position,
   * so a screen change never restarts a song, and the player's place in the list
   * and the mute choice survive a reload.
   */
  const PLAYLIST = [
    { file: 'music/profiteers-instrumental.mp3', title: 'Profiteers (Instrumental)', artist: 'Lemon Knife' },
    { file: 'music/ship-of-theseus.mp3', title: 'Ship of Theseus', artist: 'Lemon Knife' },
    { file: 'music/punk-rock-holiday.mp3', title: 'Punk Rock Holiday', artist: 'Mr Smith' },
    { file: 'music/beachside-rebels.mp3', title: "California Sunny Commercial Punk 'Beachside Rebels'", artist: 'Vlad Annenkov' },
    // the second batch joins the end of the list, so the cycle reaches them
    // after the first four and then wraps back to the top
    { file: 'music/insatiable-human.mp3', title: 'Insatiable Human (Ser Humano es Insaciable)', artist: 'David J. Barrios' },
    { file: 'music/johnny-silverhand-instrumental.mp3', title: 'Johnny Silverhand (Instrumental)', artist: 'Franzi Kruth' },
    { file: 'music/elizabeth-instrumental.mp3', title: 'Elizabeth (Instrumental)', artist: 'Franzi Kruth' },
    { file: 'music/two-atomic-heroes-instrumental.mp3', title: 'Two Atomic Heroes (Instrumental)', artist: 'Lemon Knife' },
  ];
  const PLAYLIST_KEY = 'ouch.music.v1';

  let trackEl = null;
  let trackGain = null;
  let trackFadeTimer = 0;     // a fade to silence that a quick return must cancel
  let trackIndex = 0;
  let trackMuted = false;
  let trackFailures = 0;
  let playlistBroken = false;
  let resumeMusicOnVisible = false;
  const musicListeners = new Set();

  function musicState() {
    return {
      index: trackIndex,
      title: PLAYLIST[trackIndex].title,
      artist: PLAYLIST[trackIndex].artist,
      muted: trackMuted,
      playing: !!trackEl && !trackEl.paused && !trackEl.ended,
    };
  }

  /** Tell the one radio bar about a real change: track, mute, play or pause. */
  function notifyMusic() {
    for (const fn of [...musicListeners]) {
      try { fn(); } catch (e) { /* a listener must never break the music */ }
    }
  }

  const trackSaved = (() => {
    try { return JSON.parse(localStorage.getItem(PLAYLIST_KEY) || '{}') || {}; } catch (e) { return {}; }
  })();
  if (Number.isInteger(trackSaved.index) && trackSaved.index >= 0 && trackSaved.index < PLAYLIST.length) {
    trackIndex = trackSaved.index;
  }
  trackMuted = !!trackSaved.muted;

  function saveTrack() {
    try {
      localStorage.setItem(PLAYLIST_KEY, JSON.stringify({ index: trackIndex, muted: trackMuted }));
    } catch (e) { /* private mode */ }
  }

  function trackUrl(i) {
    return new URL(PLAYLIST[i].file, document.baseURI).href;
  }

  /** One element, one media source, one gain: built the first time a song is
   *  asked for, and kept for the whole session. */
  function mountTrack() {
    if (trackEl) return true;
    if (!ctx || !musicBus) return false;
    // no media element outside a browser (a headless test, an old webview):
    // the bank track and the synth take the shift instead of throwing
    if (typeof Audio !== 'function') return false;
    const el = new Audio();
    el.preload = 'auto';
    el.loop = false;
    el.volume = 1;
    let node;
    try {
      node = ctx.createMediaElementSource(el);
    } catch (e) {
      return false;
    }
    const g = ctx.createGain();
    g.gain.value = trackMuted ? 0.0001 : 1;
    node.connect(g);
    g.connect(musicBus);
    el.addEventListener('ended', () => { trackSkip(1); notifyMusic(); });
    el.addEventListener('error', onTrackError);
    // any real play, pause or source change updates the radio bar at once
    for (const name of ['play', 'playing', 'pause', 'loadedmetadata', 'seeked']) {
      el.addEventListener(name, notifyMusic);
    }
    trackEl = el;
    trackGain = g;
    return true;
  }

  /** A missing or unreadable file skips to the next song; if every file fails,
   *  the bank track and the synth take the shift back. */
  function onTrackError() {
    trackFailures += 1;
    if (trackFailures >= PLAYLIST.length) {
      playlistBroken = true;
      if (musicOn) startMusic();
      return;
    }
    trackSkip(1);
  }

  function trackLoad(i, play = true) {
    if (!mountTrack()) return false;
    trackIndex = ((i % PLAYLIST.length) + PLAYLIST.length) % PLAYLIST.length;
    const want = trackUrl(trackIndex);
    if (trackEl.src !== want) {
      // stop the old song before the new source is set: a media element with a
      // new src is silent immediately, and this makes that explicit, so a quick
      // press cannot leave the last track leaking under the new one
      try { trackEl.pause(); } catch (e) { /* nothing to pause */ }
      trackEl.src = want;
      trackEl.load();
    } else if (play) {
      // the same song is asked for again (PREVIOUS to the track that is known):
      // start it from the top rather than keep playing its middle
      try { trackEl.currentTime = 0; } catch (e) { /* not seekable yet */ }
    }
    saveTrack();
    if (play) trackResume();
    notifyMusic();
    return true;
  }

  function trackResume() {
    if (!trackEl) return false;
    // a song that was fading out for a level comes back at full level
    cancelTrackFade();
    const p = trackEl.play();
    // a browser that blocks this is answered again by the next gesture, as
    // startMusic runs once more when the sound unlocks
    if (p && p.catch) p.catch(() => {});
    notifyMusic();
    return true;
  }

  /*
   * Random play, with a memory. A song ends (or NEXT is pressed) and the next
   * one is drawn from the list, never the song that just played and never one of
   * the last few, so a short list still feels varied. PREVIOUS walks back through
   * the songs that actually played, so it returns the real last track instead of
   * drawing another random one. One <audio> element carries all of it, so a skip
   * can never leave two songs playing.
   */
  const playHistory = [];
  let historyAt = -1;
  const RECENT_SKIP = 3;
  let lastSkipAt = 0;

  function rememberTrack(i) {
    if (historyAt >= 0 && playHistory[historyAt] === i) return;
    playHistory.length = Math.max(0, historyAt + 1);
    playHistory.push(i);
    historyAt = playHistory.length - 1;
    if (playHistory.length > 40) {
      playHistory.shift();
      historyAt -= 1;
    }
  }

  /** The next song: a random one that is not the song playing now and not one
   *  of the last few, unless the list is too short for that. */
  function randomNextIndex() {
    const n = PLAYLIST.length;
    if (n <= 1) return trackIndex;
    const recent = new Set(playHistory.slice(Math.max(0, historyAt - RECENT_SKIP + 1), historyAt + 1));
    recent.add(trackIndex);
    let pool = [];
    for (let i = 0; i < n; i += 1) if (!recent.has(i)) pool.push(i);
    if (!pool.length) {
      pool = [];
      for (let i = 0; i < n; i += 1) if (i !== trackIndex) pool.push(i);
    }
    return pool[(Math.random() * pool.length) | 0];
  }

  function playNew(i) {
    if (!mountTrack()) return false;
    const ok = trackLoad(i, true);
    if (ok) rememberTrack(trackIndex);
    return ok;
  }

  function trackSkip(dir = 1) {
    if (!mountTrack()) return false;
    // a hammered button should step the list, not restart a load ten times:
    // two presses inside a tenth of a second count as one
    const now = performance.now();
    if (now - lastSkipAt < 100) return false;
    lastSkipAt = now;
    if (dir < 0) {
      // back through what actually played this session, never a fresh draw
      if (historyAt <= 0) return false;
      historyAt -= 1;
      return trackLoad(playHistory[historyAt], true);
    }
    return playNew(randomNextIndex());
  }

  function startPlaylist() {
    if (playlistBroken) return false;
    if (!mountTrack()) return false;
    if (trackEl.src !== trackUrl(trackIndex)) {
      const ok = trackLoad(trackIndex, true);
      if (ok) rememberTrack(trackIndex);
      return ok;
    }
    if (historyAt < 0) rememberTrack(trackIndex);
    if (trackEl.paused) return trackResume();
    return true;
  }

  function pausePlaylist() {
    if (trackEl && !trackEl.paused) {
      trackEl.pause();
      notifyMusic();
    }
  }

  /** The radio bar on the title screen reads and drives the list through this. */
  const musicPlayer = {
    tracks: PLAYLIST,
    now: () => musicState(),
    next: () => trackSkip(1),
    prev: () => trackSkip(-1),
    select: (i) => (Number.isInteger(i) ? playNew(i) : false),
    toggleMute: () => {
      trackMuted = !trackMuted;
      if (trackGain && ctx) {
        trackGain.gain.setTargetAtTime(trackMuted ? 0.0001 : 1, ctx.currentTime, 0.04);
      }
      saveTrack();
      notifyMusic();
      return trackMuted;
    },
    // one subscriber per control that shows the state; returns an unsubscribe
    subscribe: (fn) => {
      if (typeof fn !== 'function') return () => {};
      musicListeners.add(fn);
      return () => musicListeners.delete(fn);
    },
    muted: () => trackMuted,
    paused: () => !trackEl || trackEl.paused,
    // dev handle: the element itself, so a test can run a song to its end
    el: () => trackEl,
  };

  // Leaving the app pauses the one playlist element where it stands. Coming
  // back resumes the same song at the same position; it never starts over and
  // never makes a second player. The audio owner keeps the position and state.
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (musicOn && trackEl && !trackEl.paused) {
          resumeMusicOnVisible = true;
          try { trackEl.pause(); } catch (e) { /* already paused */ }
          notifyMusic();
        }
      } else if (resumeMusicOnVisible) {
        resumeMusicOnVisible = false;
        if (musicOn && trackEl && trackEl.paused) trackResume();
        else notifyMusic();
      }
    });
  }

  function musicLevel() {
    return Math.max(0.0001, musicVolume * 0.5);
  }

  function ensureMusicChain() {
    if (musicGtr || !ctx || !musicBus) return;
    const shaper = ctx.createWaveShaper();
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 6) * 0.85;
    }
    shaper.curve = curve;
    shaper.oversample = '2x';
    const cab = ctx.createBiquadFilter();
    cab.type = 'lowpass';
    cab.frequency.value = 2300;
    cab.Q.value = 0.7;
    musicGtr = ctx.createGain();
    musicGtr.gain.value = 0.5;
    musicGtr.connect(shaper);
    shaper.connect(cab);
    cab.connect(musicBus);
  }

  /** A power chord: root, fifth, octave, all through one distortion pedal. */
  function gtrChord(root, when, dur, vel) {
    ensureMusicChain();
    if (!musicGtr) return;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(0.16 * vel, when + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    for (const [mult, detune] of [[1, -7], [1.4983, 6], [2, 0]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = root * 2 * mult;
      o.detune.value = detune;
      o.connect(env);
      o.start(when);
      o.stop(when + dur + 0.04);
    }
    env.connect(musicGtr);
  }

  function bassNote(freq, when, dur, vel) {
    if (!musicBus) return;
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.value = freq;
    const grit = ctx.createOscillator();
    grit.type = 'square';
    grit.frequency.value = freq * 2;
    const gritGain = ctx.createGain();
    gritGain.gain.value = 0.14;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(0.34 * vel, when + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    body.connect(env);
    grit.connect(gritGain);
    gritGain.connect(env);
    env.connect(lp);
    lp.connect(musicBus);
    body.start(when);
    grit.start(when);
    body.stop(when + dur + 0.03);
    grit.stop(when + dur + 0.03);
  }

  function kickHit(when, vel = 1) {
    if (!musicBus) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(138, when);
    o.frequency.exponentialRampToValueAtTime(44, when + 0.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.42 * vel, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.2);
    o.connect(g);
    g.connect(musicBus);
    o.start(when);
    o.stop(when + 0.22);
  }

  function snareHit(when, vel = 1) {
    if (!musicBus || !noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.2 * vel, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.13);
    src.connect(hp);
    hp.connect(g);
    g.connect(musicBus);
    src.start(when);
    src.stop(when + 0.16);
    // a little body under the wires
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(196, when);
    body.frequency.exponentialRampToValueAtTime(150, when + 0.07);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.12 * vel, when);
    bg.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
    body.connect(bg);
    bg.connect(musicBus);
    body.start(when);
    body.stop(when + 0.1);
  }

  function hatHit(when, vel = 1, open = false) {
    if (!musicBus || !noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;
    const g = ctx.createGain();
    const dur = open ? 0.22 : 0.045;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.09 * vel, when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(musicBus);
    src.start(when);
    src.stop(when + dur + 0.02);
  }

  function playMusicStep(step, when) {
    const bar = Math.floor(step / 16) % MUSIC_BARS;
    const i = step % 16;
    const root = MUSIC_CHORDS[bar];

    const hit = MUSIC_GTR[i];
    if (hit) gtrChord(root, when, 0.1 + hit * 0.1, hit);
    if (i % 2 === 0) bassNote(root, when, MUSIC_STEP * 1.7, i % 4 === 0 ? 1 : 0.8);

    if (MUSIC_KICK[i]) kickHit(when, 1);
    if (MUSIC_SNARE[i]) snareHit(when, 1);
    if (MUSIC_HAT[i]) hatHit(when, MUSIC_HAT[i], i === 0 && bar % 4 === 0);

    // last bar ends on a fill, so the loop lands like a live band turning around
    if (bar === MUSIC_BARS - 1 && i >= 13) {
      snareHit(when, 0.55 + (i - 13) * 0.15);
    }
  }

  function musicTick() {
    if (!ctx || !musicOn || ctx.state !== 'running') return;
    const ahead = ctx.currentTime + 0.6;
    while (musicNext < ahead) {
      playMusicStep(musicStep, musicNext);
      musicStep = (musicStep + 1) % (MUSIC_BARS * 16);
      musicNext += MUSIC_STEP;
    }
  }

  /** Stop scheduling the synth without touching the menu track or the bus. */
  function stopMusicSynth() {
    if (musicTimer) {
      window.clearInterval(musicTimer);
      musicTimer = 0;
    }
    musicStep = 0;
    musicNext = 0;
  }

  function startMusic() {
    musicOn = true;
    // a return from a level cancels the fade the level started
    cancelTrackFade();
    if (!ctx || ctx.state !== 'running') return;
    if (musicBus) musicBus.gain.setTargetAtTime(musicLevel(), ctx.currentTime, 0.12);
    // the playlist owns the background music. The single bank track and the
    // synth only answer when the files themselves cannot be played.
    if (startPlaylist()) {
      stopMusicSynth();
      return;
    }
    // one instance for the whole session. A menu change, a trip into a level
    // and a return all reuse this handle: the song is never restarted and a
    // second copy is never made.
    if (menuTrack) {
      // a menu change keeps the song running, but a return from a level starts
      // it again from the top: the player asked for the main menu to open on
      // the first bar, not on the bar the level interrupted
      if (menuTrackHeld) {
        menuTrackHeld = false;
        if (menuTrack.seek) menuTrack.seek(0);
      }
      if (menuTrack.resume) menuTrack.resume();
      stopMusicSynth();
      return;
    }
    // the recorded track is the menu music; the synthesised bar loop is only
    // what answers when the file is missing or the browser will not stream it
    if (bank) {
      menuTrack = bank.loop(MENU_TRACK, { gain: MENU_TRACK_GAIN, bus: 'music', fade: 0.9 })
        || bank.loop(MENU_TRACK_FALLBACK, { gain: MENU_TRACK_GAIN, bus: 'music', fade: 0.9 });
      if (menuTrack) menuTrackCount += 1;
    }
    if (menuTrack) {
      stopMusicSynth();
      return;
    }
    if (musicTimer) return;
    if (musicNext < ctx.currentTime) {
      musicNext = ctx.currentTime + 0.15;
      musicStep = 0;
    }
    musicTimer = window.setInterval(musicTick, 120);
    musicTick();
  }

  /** Put the playlist gain back to where the mute choice says it belongs. */
  function cancelTrackFade() {
    if (trackFadeTimer) {
      window.clearTimeout(trackFadeTimer);
      trackFadeTimer = 0;
    }
    if (trackGain && ctx) {
      trackGain.gain.cancelScheduledValues(ctx.currentTime);
      trackGain.gain.setValueAtTime(trackMuted ? 0.0001 : 1, ctx.currentTime);
    }
  }

  /** Fade the playlist element to silence, then pause it where it stands. */
  function fadePlaylistOut(fade) {
    if (!trackEl || trackEl.paused) return;
    if (!trackGain || !ctx) {
      try { trackEl.pause(); } catch (e) { /* already gone */ }
      return;
    }
    const t = ctx.currentTime;
    trackGain.gain.cancelScheduledValues(t);
    trackGain.gain.setValueAtTime(Math.max(0.0001, trackGain.gain.value), t);
    trackGain.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.05, fade));
    if (trackFadeTimer) window.clearTimeout(trackFadeTimer);
    trackFadeTimer = window.setTimeout(() => {
      trackFadeTimer = 0;
      try { trackEl.pause(); } catch (e) { /* already gone */ }
      // the gain returns to full while the song is paused, so the next resume
      // is heard at once instead of climbing out of the fade
      if (trackGain && ctx) trackGain.gain.setValueAtTime(trackMuted ? 0.0001 : 1, ctx.currentTime);
      notifyMusic();
    }, Math.max(80, fade * 1000 + 40));
  }

  /**
   * Stop the menu soundtrack for a level.
   *
   * The playlist fades out over `fade` seconds and keeps its place in the song,
   * the recorded menu track and the synth stop, and the music bus closes. The
   * level's own music (the park band, the lift muzak) has its own bus, so none
   * of it is touched: only the menu song goes quiet.
   */
  function stopMenuMusic(fade = 0.5) {
    musicOn = false;
    stopMusicSynth();
    fadePlaylistOut(fade);
    // paused, not destroyed: the element holds the song and its position, so
    // the next menu carries on from the same bar instead of starting over
    if (menuTrack) {
      if (menuTrack.pause) {
        menuTrack.pause();
        menuTrackHeld = true;
      } else {
        menuTrack.stop();
        menuTrack = null;
      }
    }
    if (musicBus && ctx) {
      musicBus.gain.cancelScheduledValues(ctx.currentTime);
      musicBus.gain.setTargetAtTime(0.0001, ctx.currentTime, Math.max(0.05, fade / 3));
    }
  }

  /** The old name for the same stop, kept for callers that want it at once. */
  function stopMusic() {
    stopMenuMusic(0.09);
  }


  /* ---------------------------------------------------------- lift music */

  /*
   * The loading card gets its own track: eight bars of lobby muzak at 100 BPM,
   * electric piano comping ninths, a bass walking the roots, brushes on two and
   * four, and a vibes line that wanders in from the sixth floor. Deliberately
   * the calmest thing in the game, and the only music that is not angry.
   */
  const LIFT_BPM = 100;
  const LIFT_STEP = 60 / LIFT_BPM / 4;
  const LIFT_BARS = 8;
  const LIFT_CHORDS = [
    [261.63, 329.63, 392.0, 493.88],   // Cmaj9
    [220.0, 261.63, 329.63, 392.0],    // Am9
    [293.66, 349.23, 440.0, 523.25],   // Dm9
    [196.0, 246.94, 293.66, 349.23],   // G13
    [261.63, 329.63, 392.0, 587.33],   // Cmaj9
    [220.0, 261.63, 329.63, 493.88],   // Am9
    [349.23, 440.0, 523.25, 659.26],   // Fmaj9
    [196.0, 246.94, 293.66, 415.3],    // G9
  ];
  const LIFT_ROOTS = [65.41, 55.0, 73.42, 49.0, 65.41, 55.0, 43.65, 49.0];
  const LIFT_MELODY = {
    1: [[4, 659.26], [10, 587.33]],
    2: [[0, 523.25], [6, 587.33], [12, 659.26]],
    3: [[2, 493.88], [8, 440.0], [14, 392.0]],
    4: [[0, 440.0], [6, 493.88]],
    5: [[4, 523.25], [10, 493.88]],
    6: [[0, 392.0], [8, 349.23]],
  };

  function liftTone(freq, when, dur, gain, type = 'sine', attack = 0.05, bus = null) {
    if (!liftBus) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(gain, when + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(env);
    env.connect(bus || liftBus);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  /** A soft electric-piano chord, rolled slightly from the bottom up. */
  function liftChord(notes, when, dur) {
    notes.forEach((f, i) => {
      const at = when + i * 0.018;
      liftTone(f, at, dur, 0.075, 'triangle', 0.02);
      liftTone(f * 2, at, dur * 0.6, 0.012, 'sine', 0.02);
    });
  }

  function liftBrush(when, vel = 1) {
    if (!liftBus || !noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.05 * vel, when + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.2);
    src.connect(bp);
    bp.connect(g);
    g.connect(liftBus);
    src.start(when);
    src.stop(when + 0.24);
  }

  function liftHat(when, vel = 1) {
    if (!liftBus || !noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.022 * vel, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
    src.connect(hp);
    hp.connect(g);
    g.connect(liftBus);
    src.start(when);
    src.stop(when + 0.08);
  }

  function liftKick(when) {
    if (!liftBus) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(92, when);
    o.frequency.exponentialRampToValueAtTime(48, when + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.14, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.2);
    o.connect(g);
    g.connect(liftBus);
    o.start(when);
    o.stop(when + 0.22);
  }

  function playLiftStep(step, when) {
    const bar = Math.floor(step / 16) % LIFT_BARS;
    const i = step % 16;

    if (i === 0 || i === 8) liftChord(LIFT_CHORDS[bar], when, i === 0 ? 1.5 : 1.1);
    if (i === 6) liftChord(LIFT_CHORDS[bar].slice(1, 3), when, 0.5);

    if (i === 0 || i === 6) liftTone(LIFT_ROOTS[bar], when, 0.85, 0.16, 'sine', 0.03);
    if (i === 10) liftTone(LIFT_ROOTS[bar] * 1.5, when, 0.5, 0.1, 'sine', 0.04);

    if (i === 4 || i === 12) liftBrush(when, 1);
    if (i % 2 === 0) liftHat(when, i === 0 || i === 8 ? 1 : 0.55);
    if (i === 0 || i === 8) liftKick(when);

    const phrase = LIFT_MELODY[bar];
    if (phrase) {
      for (const [at, freq] of phrase) {
        if (at === i) liftTone(freq, when, 0.9, 0.045, 'sine', 0.06);
      }
    }
  }

  function liftTick() {
    if (!ctx || !liftOn || ctx.state !== 'running') return;
    const ahead = ctx.currentTime + 0.6;
    while (liftNext < ahead) {
      playLiftStep(liftStep, liftNext);
      liftStep = (liftStep + 1) % (LIFT_BARS * 16);
      liftNext += LIFT_STEP;
    }
  }

  /** The loading card's music: lobby stuff, out of a ceiling speaker. */
  function startLiftMusic() {
    liftOn = true;
    if (!ctx || ctx.state !== 'running') return;
    if (liftBus) liftBus.gain.setTargetAtTime(musicLevel() * 0.85, ctx.currentTime, 0.15);
    if (liftTimer) return;
    if (liftNext < ctx.currentTime) {
      liftNext = ctx.currentTime + 0.12;
      liftStep = 0;
    }
    liftTimer = window.setInterval(liftTick, 120);
    liftTick();
  }

  function stopLiftMusic() {
    liftOn = false;
    if (liftTimer) {
      window.clearInterval(liftTimer);
      liftTimer = 0;
    }
    if (liftBus && ctx) {
      liftBus.gain.cancelScheduledValues(ctx.currentTime);
      liftBus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
    }
    liftStep = 0;
    liftNext = 0;
  }

  /* ---------------------------------------------------------- park music */

  /*
   * SPLASHWORLD's own tune: a poolside band at 112 BPM. Marimba keys bouncing
   * over a soft tuba bass, a shaker, a handclap on two and four, and a lifeguard
   * whistle turning the phrase around at the end of the loop. Bright and silly,
   * but deliberately quieter than the menu track: the water, the kids and the
   * slides are the subject, and this is the song coming out of the speakers by
   * the wave pool, not a soundtrack laid over the top of them.
   */
  const PARK_BPM = 112;
  const PARK_STEP = 60 / PARK_BPM / 4;
  const PARK_BARS = 8;
  const PARK_BASS = [65.41, 55.0, 43.65, 49.0, 65.41, 55.0, 43.65, 49.0];
  const PARK_TRIADS = [
    [523.25, 659.26, 783.99],   // C
    [440.0, 523.25, 659.26],    // Am
    [349.23, 440.0, 523.25],    // F
    [392.0, 493.88, 587.33],    // G
    [523.25, 659.26, 783.99],
    [440.0, 523.25, 659.26],
    [349.23, 440.0, 523.25],
    [392.0, 493.88, 587.33],
  ];
  // which key of the triad the off-beat comp plays, per sixteenth
  const PARK_COMP = [-1, -1, 0, -1, -1, -1, 1, -1, -1, -1, 2, -1, -1, -1, 1, -1];
  const PARK_MELODY = {
    0: [[0, 659.26], [3, 783.99], [6, 880.0], [8, 783.99], [11, 659.26]],
    1: [[0, 523.25], [4, 659.26], [6, 783.99], [10, 659.26]],
    2: [[0, 880.0], [3, 1046.5], [6, 880.0], [8, 783.99], [12, 659.26]],
    3: [[0, 783.99], [4, 587.33], [8, 493.88], [12, 587.33]],
    4: [[0, 1046.5], [2, 880.0], [4, 783.99], [8, 659.26], [10, 783.99]],
    5: [[0, 880.0], [4, 1046.5], [8, 880.0], [12, 659.26]],
    6: [[0, 698.46], [2, 880.0], [4, 1046.5], [8, 880.0]],
    7: [[0, 587.33], [2, 783.99], [4, 987.77], [8, 1174.66]],
  };

  /** A marimba key: a wooden thump, a bright octave on top of it, both gone
   *  before the next sixteenth arrives. */
  function parkMarimba(freq, when, dur = 0.4, gain = 0.05) {
    if (!parkBus || !ctx) return;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(gain, when + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;

    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.value = freq;

    const ring = ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.value = freq * 2;
    const ringEnv = ctx.createGain();
    ringEnv.gain.setValueAtTime(0.0001, when);
    ringEnv.gain.linearRampToValueAtTime(gain * 0.45, when + 0.004);
    ringEnv.gain.exponentialRampToValueAtTime(0.0001, when + dur * 0.4);

    body.connect(env);
    ring.connect(ringEnv);
    ringEnv.connect(lp);
    env.connect(lp);
    lp.connect(parkBus);
    body.start(when);
    ring.start(when);
    body.stop(when + dur + 0.04);
    ring.stop(when + dur * 0.4 + 0.04);
  }

  /** A soft tuba: round and low, a little of the second harmonic so it carries. */
  function parkBass(freq, when, dur = 0.5, gain = 0.13) {
    if (!parkBus || !ctx) return;
    const body = ctx.createOscillator();
    body.type = 'sine';
    body.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = freq * 2;
    const o2g = ctx.createGain();
    o2g.gain.value = 0.18;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(gain, when + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    body.connect(env);
    o2.connect(o2g);
    o2g.connect(env);
    env.connect(lp);
    lp.connect(parkBus);
    body.start(when);
    o2.start(when);
    body.stop(when + dur + 0.04);
    o2.stop(when + dur + 0.04);
  }

  function parkPerc(when, freq, dur, gain, type = 'bandpass') {
    if (!parkBus || !noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(gain, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f);
    f.connect(g);
    g.connect(parkBus);
    src.start(when);
    src.stop(when + dur + 0.02);
  }

  /** A handclap on the backbeat: three hands, not quite together. */
  function parkClap(when, vel = 1) {
    parkPerc(when, 1600, 0.1, 0.045 * vel);
    parkPerc(when + 0.011, 1900, 0.09, 0.03 * vel);
    parkPerc(when + 0.023, 2200, 0.08, 0.022 * vel);
  }

  function parkThump(when) {
    if (!parkBus || !ctx) return;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(96, when);
    o.frequency.exponentialRampToValueAtTime(52, when + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.1, when + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
    o.connect(g);
    g.connect(parkBus);
    o.start(when);
    o.stop(when + 0.2);
  }

  /** A lifeguard's whistle turning the loop around, vibrato and all. */
  function parkWhistleSolo(when) {
    if (!parkBus || !ctx) return;
    for (const [at, f] of [[0, 1567.98], [0.16, 2093.0], [0.34, 1567.98]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const vib = ctx.createOscillator();
      vib.type = 'sine';
      vib.frequency.value = 22;
      const vg = ctx.createGain();
      vg.gain.value = 12;
      vib.connect(vg);
      vg.connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when + at);
      g.gain.linearRampToValueAtTime(0.028, when + at + 0.012);
      g.gain.setValueAtTime(0.028, when + at + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, when + at + 0.15);
      o.connect(g);
      g.connect(parkBus);
      o.start(when + at);
      vib.start(when + at);
      o.stop(when + at + 0.17);
      vib.stop(when + at + 0.17);
    }
  }

  function playParkStep(step, when) {
    const bar = Math.floor(step / 16) % PARK_BARS;
    const i = step % 16;
    const root = PARK_BASS[bar];
    const triad = PARK_TRIADS[bar];

    // the tuba bounce: root, fifth, root, fifth
    if (i === 0) parkBass(root, when, 0.55, 0.15);
    if (i === 6) parkBass(root * 1.5, when, 0.3, 0.11);
    if (i === 8) parkBass(root, when, 0.4, 0.12);
    if (i === 13) parkBass(root * 1.5, when, 0.22, 0.1);

    // marimba comping on the off-beats
    const key = PARK_COMP[i];
    if (key >= 0) parkMarimba(triad[key], when, 0.3, 0.03);

    // the tune itself
    const phrase = PARK_MELODY[bar];
    if (phrase) {
      for (const [at, freq] of phrase) {
        if (at === i) parkMarimba(freq, when, 0.45, 0.055);
      }
    }

    // shaker on the eighths, handclaps on two and four, a soft thump on one
    if (i % 2 === 0) parkPerc(when, 6200, 0.05, i === 0 || i === 8 ? 0.026 : 0.016, 'highpass');
    if (i === 4 || i === 12) parkClap(when, i === 12 ? 1 : 0.85);
    if (i === 0 || i === 8) parkThump(when);

    // the whistle takes the last bar out: the park's own full stop
    if (bar === PARK_BARS - 1 && i === 12) parkWhistleSolo(when);
  }

  function parkMusicTick() {
    if (!ctx || !parkMusicOn || ctx.state !== 'running') return;
    const ahead = ctx.currentTime + 0.6;
    while (parkNext < ahead) {
      playParkStep(parkStep, parkNext);
      parkStep = (parkStep + 1) % (PARK_BARS * 16);
      parkNext += PARK_STEP;
    }
  }

  /** The water park's music: started with its ambience and left to run, because
   *  on this level the tune and the pool are the same sound. */
  function startParkMusic() {
    parkMusicOn = true;
    if (!ctx || ctx.state !== 'running') return;
    if (parkBus) parkBus.gain.setTargetAtTime(musicLevel() * 0.7, ctx.currentTime, 0.2);
    if (parkMusicTimer) return;
    if (parkNext < ctx.currentTime) {
      parkNext = ctx.currentTime + 0.2;
      parkStep = 0;
    }
    parkMusicTimer = window.setInterval(parkMusicTick, 120);
    parkMusicTick();
  }

  function stopParkMusic() {
    parkMusicOn = false;
    if (parkMusicTimer) {
      window.clearInterval(parkMusicTimer);
      parkMusicTimer = 0;
    }
    if (parkBus && ctx) {
      parkBus.gain.cancelScheduledValues(ctx.currentTime);
      parkBus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
    }
    parkStep = 0;
    parkNext = 0;
  }

  /* --------------------------------------------------------- daily music */

  /*
   * OUCH! DAILY LAUNCH's own track: "Clowning Around" by Shane Ivers, a big
   * steam-calliope carnival piece that builds and turns keys at the end. It is
   * licensed CC BY 4.0 and credited in the credit roll, like the radio tracks.
   * It lives on its own bus so the MUSIC slider and the mute switch own it, and
   * it only plays in the Daily Launch venue.
   */
  const DAILY_TRACK = {
    file: 'music/clowning-around.mp3',
    title: 'Clowning Around',
    artist: 'Shane Ivers',
    source: 'Silverman Sound',
  };

  function mountDailyTrack() {
    if (dailyEl) return true;
    if (!ctx || !dailyBus) return false;
    // no media element outside a browser (a headless test, an old webview):
    // the park band stands in instead of throwing
    if (typeof Audio !== 'function') return false;
    const el = new Audio();
    el.preload = 'auto';
    el.loop = true;
    el.volume = 1;
    let node;
    try {
      node = ctx.createMediaElementSource(el);
    } catch (e) {
      return false;
    }
    const g = ctx.createGain();
    g.gain.value = 1;
    node.connect(g);
    g.connect(dailyBus);
    dailyEl = el;
    return true;
  }

  /** Start the Daily Launch track. It loops for the whole visit. */
  function startDailyMusic() {
    dailyMusicOn = true;
    if (!ctx || ctx.state !== 'running') return;
    if (dailyBus) dailyBus.gain.setTargetAtTime(musicLevel() * 0.7, ctx.currentTime, 0.2);
    if (mountDailyTrack()) {
      if (dailyFallback) {
        dailyFallback = false;
        stopParkMusic();
      }
      const base = (typeof document !== 'undefined' && document.baseURI) || 'http://localhost/';
      const want = new URL(DAILY_TRACK.file, base).href;
      if (dailyEl.src !== want) {
        try { dailyEl.pause(); } catch (e) { /* nothing to pause */ }
        dailyEl.src = want;
        dailyEl.load();
      }
      const p = dailyEl.play();
      if (p && p.catch) p.catch(() => {});
      return;
    }
    // no media element: the park's own band keeps the room from going silent
    dailyFallback = true;
    startParkMusic();
  }

  function stopDailyMusic() {
    dailyMusicOn = false;
    if (dailyEl) {
      try { dailyEl.pause(); } catch (e) { /* already paused */ }
    }
    if (dailyBus && ctx) {
      dailyBus.gain.cancelScheduledValues(ctx.currentTime);
      dailyBus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
    }
    if (dailyFallback) {
      dailyFallback = false;
      stopParkMusic();
    }
  }

  function splashCue() {
    ensure();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      cuePending = true;
      ctx.resume();
      return;
    }
    playCue();
  }

  /* ---------------------------------------------------- the hanging sign */
  // The menu wordmark is a physical neon board: it hums while it is being handled,
  // thumps when tapped and crackles when shaken. Everything rides the UI bus at a
  // low gain, so the existing mute switch and volume already cover it, and nothing
  // is created at all until the player first touches the sign.
  const neonRig = { hum: null, gain: null, filter: null, osc: [], lastCrackle: 0 };

  function neonHumStart() {
    ensure();
    if (!ctx || neonRig.hum || muted) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    filter.connect(gain);
    gain.connect(uiBus || master);
    const osc = [];
    [[118, 'sawtooth', 1], [236, 'square', 0.3], [59, 'sine', 0.5]].forEach(([f, type, level]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = level;
      o.connect(g);
      g.connect(filter);
      o.start();
      osc.push(o);
    });
    neonRig.hum = true;
    neonRig.gain = gain;
    neonRig.filter = filter;
    neonRig.osc = osc;
  }

  function neonHumStop() {
    if (!neonRig.hum || !ctx) return;
    const { gain, osc } = neonRig;
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
    osc.forEach((o) => { try { o.stop(ctx.currentTime + 0.45); } catch (err) { /* already gone */ } });
    neonRig.hum = null;
    neonRig.gain = null;
    neonRig.filter = null;
    neonRig.osc = [];
  }

  /** Everything the sign needs, in one call, so the menu layer stays dumb. */
  function neon(kind, value = 0) {
    if (kind === 'release') { neonHumStop(); return; }
    ensure();
    if (!ctx) return;
    if (kind === 'grab') {
      neonHumStart();
      tone({ freq: 320, to: 240, dur: 0.09, gain: 0.045, type: 'triangle', priority: 1 });
      return;
    }
    if (kind === 'heat') {
      if (!neonRig.hum) neonHumStart();
      if (!neonRig.gain) return;
      const h = clamp01(value);
      neonRig.gain.gain.setTargetAtTime(0.012 + h * 0.05, ctx.currentTime, 0.1);
      if (neonRig.filter) neonRig.filter.frequency.setTargetAtTime(420 + h * 1400, ctx.currentTime, 0.2);
      return;
    }
    if (muted) return;
    if (kind === 'tap') {
      // the board's own thump: a soft body, then the glassy tick of the tube
      tone({ freq: 190, to: 92, dur: 0.14, gain: 0.085, type: 'sine', priority: 2 });
      noise({ dur: 0.045, gain: 0.05, freq: 2400, to: 800, type: 'bandpass', q: 1.6, priority: 2 });
      return;
    }
    if (kind === 'throw') {
      const s = clamp01(Math.abs(value) / 2400);
      tone({ freq: 230, to: 340 + 200 * s, dur: 0.24, gain: 0.045 + 0.045 * s, type: 'triangle', priority: 2 });
      tone({ freq: 430, to: 300, dur: 0.42, gain: 0.03, type: 'sine', when: 0.03, priority: 1 });
      return;
    }
    if (kind === 'rainbow') {
      // the easter egg: a rising sparkle, the only time the sign sings
      [523, 659, 784, 1046, 1318].forEach((f, i) => {
        tone({ freq: f, dur: 0.45, gain: 0.06, type: 'triangle', when: i * 0.06, priority: 3 });
      });
      noise({ dur: 0.45, gain: 0.045, freq: 5200, to: 1800, type: 'bandpass', q: 1.1, priority: 2 });
      return;
    }
    if (kind === 'crackle') {
      const t = ctx.currentTime;
      if (t - neonRig.lastCrackle < 0.06) return;
      neonRig.lastCrackle = t;
      const s = clamp01(value);
      noise({ dur: 0.035 + 0.03 * s, gain: 0.028 + 0.04 * s, freq: 3200 + 1200 * s, type: 'highpass', priority: 1 });
      if (s > 0.8) tone({ freq: 90 + Math.random() * 60, dur: 0.05, gain: 0.025, type: 'square', priority: 1 });
      return;
    }
    if (kind === 'smash') {
      // the board lets go of the wall: a heavy clatter, then the tubes popping
      tone({ freq: 128, to: 54, dur: 0.36, gain: 0.13, type: 'sine', priority: 3 });
      noise({ dur: 0.32, gain: 0.1, freq: 1900, to: 340, type: 'bandpass', q: 0.9, priority: 3 });
      [1560, 1220, 940, 720].forEach((f, i) => {
        tone({ freq: f, to: f * 0.55, dur: 0.22, gain: 0.05, type: 'triangle', when: 0.07 + i * 0.07, priority: 2 });
      });
      noise({ dur: 0.5, gain: 0.04, freq: 6200, to: 2400, type: 'highpass', when: 0.09, priority: 1 });
      return;
    }
    if (kind === 'rebuild') {
      // a new board set down on the hooks, and the gas catching again
      tone({ freq: 310, to: 520, dur: 0.18, gain: 0.045, type: 'triangle', priority: 2 });
      tone({ freq: 170, to: 108, dur: 0.18, gain: 0.09, type: 'sine', when: 0.11, priority: 2 });
      noise({ dur: 0.16, gain: 0.03, freq: 3000, to: 1500, type: 'bandpass', when: 0.12, priority: 1 });
      return;
    }
  }

  /**
   * A theme-park fairy: a bright chime walking up four notes, a breath of
   * shimmer over it, and a soft pop underneath so the hit still has weight.
   * `spawn` is the quiet version a fairy makes when it comes back on its lane.
   */
  function fairy(kind = 'hit') {
    if (!ctx) return;
    if (kind === 'spawn') {
      [1568, 2093].forEach((f, i) => {
        tone({ freq: f, dur: 0.3, gain: 0.04, type: 'sine', when: i * 0.05, priority: 2 });
      });
      return;
    }
    [1046, 1318, 1568, 2093].forEach((f, i) => {
      tone({ freq: f, to: f * 1.02, dur: 0.34, gain: 0.05, type: 'triangle', when: i * 0.045, priority: 3 });
    });
    noise({ dur: 0.5, gain: 0.05, freq: 6400, to: 2200, type: 'bandpass', q: 1.4, priority: 2 });
    tone({ freq: 220, to: 90, dur: 0.2, gain: 0.1, type: 'sine', priority: 2 });
  }

  /* ------------------------------------------------------------ the dragon */
  /*
   * One creature with its own voice, placed in the park. Every sound it makes
   * goes through a PannerNode, so the player hears it come round the wheel and
   * go away behind the castle. The listener is the camera, moved each frame by
   * main.js, so the whole park is heard from where the player is looking.
   */

  function setPannerPos(p, at) {
    if (!p || !at) return;
    if (p.positionX) {
      p.positionX.value = at.x;
      p.positionY.value = at.y;
      p.positionZ.value = at.z;
    } else if (p.setPosition) {
      p.setPosition(at.x, at.y, at.z);
    }
  }

  /** Where the ears are: the camera, and the way it looks. */
  function setListener(pos, forward) {
    if (!ctx || !pos) return;
    const l = ctx.listener;
    if (!l) return;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      if (forward) {
        l.forwardX.value = forward.x;
        l.forwardY.value = forward.y;
        l.forwardZ.value = forward.z;
        l.upX.value = 0;
        l.upY.value = 1;
        l.upZ.value = 0;
      }
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      if (forward && l.setOrientation) l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  /** A panner at a point in the park: near sounds are loud, far ones fade. */
  function dragonPanner(at) {
    if (!ctx || !ctx.createPanner) return null;
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 22;
    p.maxDistance = 320;
    p.rolloffFactor = 1.15;
    setPannerPos(p, at);
    p.connect(sfxBus);
    return p;
  }

  /** One dragon voice, at a point in the world. Two creatures, two voices: the
   *  ember dragon is smaller, so its roar sits higher with more rasp on it. */
  function dragonAt(at, kind = 'roar', voice = 'green') {
    if (!ctx || ctx.state !== 'running') return;
    const v = voice === 'ember' ? { pitch: 1.45, bright: 1.6 } : { pitch: 1, bright: 1 };
    const p = dragonPanner(at);
    if (!p) return;
    // the panner is the root of this voice's whole branch: when the longest part
    // of a breath is over, drop the branch. Called every few seconds for a whole
    // lap, an undropped panner is a node leak that only Safari shows.
    window.setTimeout(() => { try { p.disconnect(); } catch (e) { /* already gone */ } }, 2600);
    const t0 = ctx.currentTime;

    if (kind === 'roar') {
      if (!room(1.6, 2)) return;
      for (const [f, det] of [[150 * v.pitch, 0], [152 * v.pitch, 7], [75 * v.pitch, -5]]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, t0);
        o.frequency.exponentialRampToValueAtTime(f * 0.55, t0 + 1.5);
        o.detune.value = det;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(900 * v.bright, t0);
        lp.frequency.exponentialRampToValueAtTime(320 * v.bright, t0 + 1.5);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5);
        o.connect(lp);
        lp.connect(g);
        g.connect(p);
        o.start(t0);
        o.stop(t0 + 1.55);
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 420 * v.bright;
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t0);
      ng.gain.exponentialRampToValueAtTime(0.085, t0 + 0.15);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(p);
      src.start(t0);
      src.stop(t0 + 1.55);
      return;
    }

    if (kind === 'fire') {
      if (!room(1.9, 2)) return;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1300 * v.bright, t0);
      bp.frequency.exponentialRampToValueAtTime(360 * v.bright, t0 + 1.7);
      bp.Q.value = 0.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.75);
      src.connect(bp);
      bp.connect(g);
      g.connect(p);
      src.start(t0);
      src.stop(t0 + 1.8);
      // the crackle in the flame: short bright bursts over the roar
      for (let i = 0; i < 7; i += 1) {
        const at2 = t0 + 0.12 + Math.random() * 1.4;
        const c = ctx.createBufferSource();
        c.buffer = noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 2200 * v.bright;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.0001, at2);
        cg.gain.exponentialRampToValueAtTime(0.05, at2 + 0.01);
        cg.gain.exponentialRampToValueAtTime(0.0001, at2 + 0.06);
        c.connect(hp);
        hp.connect(cg);
        cg.connect(p);
        c.start(at2);
        c.stop(at2 + 0.08);
      }
      return;
    }

    if (kind === 'wing') {
      if (!room(0.6, 0)) return;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(700 * v.bright, t0);
      lp.frequency.exponentialRampToValueAtTime(180 * v.bright, t0 + 0.55);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
      src.connect(lp);
      lp.connect(g);
      g.connect(p);
      src.start(t0);
      src.stop(t0 + 0.6);
      return;
    }

    // the body hitting the park: a heavy boom, a skid of scale, a settled rumble
    if (kind === 'thud') {
      if (!room(1.4, 2)) return;
      const boom = ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(90 * v.pitch, t0);
      boom.frequency.exponentialRampToValueAtTime(26, t0 + 0.55);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, t0);
      bg.gain.exponentialRampToValueAtTime(0.3, t0 + 0.012);
      bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
      boom.connect(bg);
      bg.connect(p);
      boom.start(t0);
      boom.stop(t0 + 0.75);

      const skid = ctx.createBufferSource();
      skid.buffer = noiseBuf;
      skid.loop = true;
      const sf = ctx.createBiquadFilter();
      sf.type = 'bandpass';
      sf.frequency.setValueAtTime(1400 * v.bright, t0);
      sf.frequency.exponentialRampToValueAtTime(300, t0 + 0.6);
      sf.Q.value = 0.9;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, t0);
      sg.gain.exponentialRampToValueAtTime(0.13, t0 + 0.02);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
      skid.connect(sf);
      sf.connect(sg);
      sg.connect(p);
      skid.start(t0);
      skid.stop(t0 + 0.7);
      return;
    }

    // a call between breaths: two falling notes, the ember dragon's is sharper
    if (kind === 'call') {
      if (!room(2.2, 1)) return;
      for (let n = 0; n < 2; n += 1) {
        const t1 = t0 + n * 0.42;
        const f0 = (620 - n * 190) * v.pitch;
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f0, t1);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.62, t1 + 0.4);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t1);
        g.gain.exponentialRampToValueAtTime(0.075, t1 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.42);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1100 * v.bright;
        bp.Q.value = 2.2;
        o.connect(bp);
        bp.connect(g);
        g.connect(p);
        o.start(t1);
        o.stop(t1 + 0.45);
      }
      return;
    }

    // the hit: a heavy thud, a crack of scale and a yelp
    if (!room(0.8, 3)) return;
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(110 * v.pitch, t0);
    thud.frequency.exponentialRampToValueAtTime(38 * v.pitch, t0 + 0.4);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, t0);
    tg.gain.exponentialRampToValueAtTime(0.26, t0 + 0.01);
    tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    thud.connect(tg);
    tg.connect(p);
    thud.start(t0);
    thud.stop(t0 + 0.5);

    const crack = ctx.createBufferSource();
    crack.buffer = noiseBuf;
    const cf = ctx.createBiquadFilter();
    cf.type = 'bandpass';
    cf.frequency.value = 1800 * v.bright;
    cf.Q.value = 1.2;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.0001, t0);
    cg.gain.exponentialRampToValueAtTime(0.16, t0 + 0.008);
    cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    crack.connect(cf);
    cf.connect(cg);
    cg.connect(p);
    crack.start(t0);
    crack.stop(t0 + 0.25);

    const yelp = ctx.createOscillator();
    yelp.type = 'square';
    yelp.frequency.setValueAtTime(340 * v.pitch, t0 + 0.03);
    yelp.frequency.exponentialRampToValueAtTime(170 * v.pitch, t0 + 0.32);
    const yg = ctx.createGain();
    yg.gain.setValueAtTime(0.0001, t0 + 0.03);
    yg.gain.exponentialRampToValueAtTime(0.06, t0 + 0.05);
    yg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
    yelp.connect(yg);
    yg.connect(p);
    yelp.start(t0 + 0.03);
    yelp.stop(t0 + 0.36);
  }

  /**
   * The dragon's flight bed: a low, breathing wingbeat that follows it round the
   * park. It is one looping voice, so a dragon heard from across the park costs
   * one node, not a sound per wingbeat.
   */
  function dragonBed(voice = 'green') {
    if (!ctx || ctx.state !== 'running' || !ctx.createPanner) return null;
    const ember = voice === 'ember';
    const p = dragonPanner({ x: 0, y: 30, z: 0 });
    if (!p) return null;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = ember ? 470 : 260;
    f.Q.value = ember ? 1.3 : 0.8;
    const g = ctx.createGain();
    g.gain.value = ember ? 0.042 : 0.05;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = ember ? 1.05 : 0.7;
    const amt = ctx.createGain();
    amt.gain.value = 0.022;
    lfo.connect(amt);
    amt.connect(g.gain);
    src.connect(f);
    f.connect(g);
    g.connect(p);
    src.start();
    lfo.start();
    return {
      move(at) { setPannerPos(p, at); },
      stop() {
        try { src.stop(); lfo.stop(); } catch (e) { /* already stopped */ }
        try { p.disconnect(); } catch (e) { /* already gone */ }
      },
    };
  }

  function cancelSpeech() {
    try { if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* no voice */ }
  }

  return {
    cancelSpeech,
    resume,
    neon,
    prime,
    running,
    onRunning,
    setVolume,
    setMuted,
    setMenuMode,
    pullStart,
    setPull,
    pullEnd,
    arrive,
    introSting,
    startAmbient,
    stop,
    hit,
    fairy,
    setListener,
    dragonAt,
    dragonBed,
    alarm,
    whoosh,
    rideAt,
    stoneBreak,
    hauntDoor,
    hauntCreak,
    hauntGhost,
    hauntLaugh,
    launch,
    slingWhip: () => launch(0.85),
    launcherClank,
    setFlight,
    stopFlight,
    slingLoad,
    bodyRoll,
    bodySlide,
    creak,
    lunge,
    ache,
    scrape,
    strain,
    whimper,
    thump,
    crack,
    breakSound,
    topple,
    roll,
    drop,
    vehicleHit,
    boom,
    fireworkLaunch,
    fireworkBurst,
    fireworkFinale,
    splash,
    ui,
    glass,
    music: musicPlayer,
    menu,
    unlock,
    reward,
    challenge,
    prize,
    wheelTick,
    results,
    cash,
    combo,
    milestone,
    purchase,
    characterCue,
    performanceCue,
    stopPerformanceCue,
    characterScream,
    splashCue,
    fountain,
    poolBell,
    stationBell,
    scaleBell,
    startParkAmbience,
    stopParkAmbience,
    startCustomAmbience,
    stopCustomAmbience,
    ambienceKind: () => (bedOn ? bedKind : parkOn ? 'park' : ambientOn ? 'street' : null),
    setSlideWater,
    waveBirth,
    ventEnter,
    ventExit,
    setUnderwater,
    brandCue,
    startMusic,
    stopMusic,
    stopMenuMusic,
    seekMusic: (t) => { if (menuTrack && menuTrack.seek) menuTrack.seek(t); },
    setMusicVolume,
    startLiftMusic,
    stopLiftMusic,
    startParkMusic,
    stopParkMusic,
    startDailyMusic,
    stopDailyMusic,
    liftState: () => ({ on: liftOn, playing: !!liftTimer }),
    parkMusicState: () => ({ on: parkMusicOn, volume: musicVolume, playing: !!parkMusicTimer }),
    dailyMusicState: () => ({
      on: dailyMusicOn,
      volume: musicVolume,
      playing: !!(dailyEl && !dailyEl.paused && !dailyEl.ended) || (dailyFallback && !!parkMusicTimer),
      track: DAILY_TRACK.title,
      artist: DAILY_TRACK.artist,
      source: DAILY_TRACK.source,
      fallback: dailyFallback,
      at: dailyEl && typeof dailyEl.currentTime === 'number' ? +dailyEl.currentTime.toFixed(2) : 0,
      len: dailyEl && Number.isFinite(dailyEl.duration) ? +dailyEl.duration.toFixed(2) : 0,
    }),
    musicState: () => ({
      on: musicOn,
      volume: musicVolume,
      playing: !!musicTimer,
      track: menuTrack ? MENU_TRACK : null,
      ctx: ctx ? ctx.state : null,
      live: menuTrack && menuTrack.playing ? menuTrack.playing() : false,
      at: menuTrack && menuTrack.position ? +menuTrack.position().toFixed(2) : 0,
      len: menuTrack && menuTrack.duration ? +menuTrack.duration().toFixed(2) : 0,
      instances: menuTrackCount,
    }),
    state: () => ({ volume, muted }),
    debug: () => ({
      ctx,
      master,
      // the end of the chain, so a check can meter what actually leaves the game
      limiter,
      clipper,
      mix: { active: mix.active(), limit: 24, reference: MIX_REFERENCE },
      state: { volume, muted, ambience: ambientOn, flight: flightLevel, ambGain: ambBus ? +ambBus.gain.value.toFixed(3) : null, menuMode },
      // the hanging wordmark's hum, so a check can see it start and stop
      neon: { hum: !!neonRig.hum, gain: neonRig.gain ? +neonRig.gain.gain.value.toFixed(4) : null, osc: neonRig.osc.length },
      bank: bank ? bank.status() : null,
      // the live bank, so a test can watch which recordings a hit actually pulls
      bankApi: bank || null,
      // which Urban Jungle layers are actually running, and the two schedulers,
      // so a check can fire them without waiting a minute for a train
      urbanLayers: ujHandles ? ujHandles.map(({ layer, h }) => layer.name) : [],
      urbanTest: { event: () => ujEvent(), train: () => trainPass() },
      boomTest: (size) => boom(size),
      // the same for the water park
      parkLayers: parkLayerHandles ? parkLayerHandles.map(({ layer }) => layer.name) : [],
      parkTest: {
        event: () => parkEvent(),
        wave: (big) => waveBirth(!!big),
        vent: () => { ventEnter(); window.setTimeout(() => ventExit(), 900); },
        underwater: (on) => setUnderwater(!!on),
      },
    }),
  };
}
