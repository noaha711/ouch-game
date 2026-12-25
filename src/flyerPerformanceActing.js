// Phase 06 — shared acting layer for the 16 flyer performances.
//
// Every clip keeps its authored body tracks, signature pose, sounds and face
// cues.  This table adds what a performer needs across Gallery and Choose Your
// Flyer: an explicit four-part acting phrase (anticipation, action, reaction,
// recovery), head/arm overlap timing, which rigs support a sensor blink, and
// the finger contacts that close a hand around a handled prop.
export const ACTING = {
  noah: {
    action: 'Adjusts his glasses with two straight fingers, half-shrugs, glances back and loses his confidence.',
    signature: 'Two-finger glasses push and half shrug (one tiny frame click).',
    phases: { anticipation: [0, 0.4], action: [0.4, 1.0], reaction: [1.0, 1.9], recovery: [1.9, 2.5] },
    overlap: { gain: 1.0, lag: 0.07 },
    blinkSupported: false,
  },
  'riot-rex': {
    action: 'Plants, sinks into a deep crouch, drives up into a compact full backflip, lands on bent knees, then throws rock horns and two headbangs.',
    signature: 'Low crouch, compact -2PI backflip, bent-knee landing and rock-horns hold (chain and boot impact).',
    phases: { anticipation: [0, 0.62], action: [0.62, 1.56], reaction: [1.56, 2.72], recovery: [2.72, 3.3] },
    overlap: { gain: 1.0, lag: 0.08 },
    blinkSupported: false,
  },
  'captain-catastrophe': {
    action: 'Takes a fencer stance, holds a theatrical rapier salute with the right hand closed on the grip, flourishes, clicks his heels and bows.',
    signature: 'Closed-grip guard salute, sweeping flourish, heel click and tricorn bow (guard ring, swish, heel click).',
    phases: { anticipation: [0, 0.5], action: [0.5, 1.75], reaction: [1.75, 2.9], recovery: [2.9, 3.4] },
    overlap: { gain: 0.9, lag: 0.07 },
    blinkSupported: false,
  },
  bonehead: {
    action: 'Knocks his knees and rattles his ribcage, straightens his bow tie, bows deeply, clacks his jaw late, catches his chin, shows a gold tooth and springs upright.',
    signature: 'Ribcage rattle, bow-tie fix, late jaw clack and gold-tooth reveal (bone rattle and jaw click).',
    phases: { anticipation: [0, 0.56], action: [0.56, 1.62], reaction: [1.62, 2.32], recovery: [2.32, 3.0] },
    overlap: { gain: 1.25, lag: 0.06 },
    blinkSupported: false,
  },
  'nine-to-five': {
    action: 'Briefly lifts and checks his briefcase, checks his watch with a double-take, hurries, swings and arrests the case, straightens his tie and sighs.',
    signature: 'Briefcase check and impatient watch look, toe taps, case arrest with bent elbow, tie pull and heavy sigh.',
    phases: { anticipation: [0, 0.34], action: [0.34, 1.12], reaction: [1.12, 2.95], recovery: [2.95, 3.6] },
    overlap: { gain: 1.0, lag: 0.07 },
    blinkSupported: false,
  },
  'vacation-disaster': {
    action: 'Looks around, steps back, hauls his camera up, grins, takes a shutter, recoils and inspects the result in horror as the camera drops.',
    signature: 'Two step-backs, high camera selfie grin, shutter click, horror recoil and dropping strap settle.',
    phases: { anticipation: [0, 1.15], action: [1.15, 1.9], reaction: [1.9, 3.0], recovery: [3.0, 3.6] },
    overlap: { gain: 0.9, lag: 0.075 },
    blinkSupported: false,
  },
  castaway: {
    action: 'Wobbles on stiff legs, takes two planted stiff steps, nearly tips over, recovers and offers a valiant thumbs-up that wavers.',
    signature: 'Stiff planted steps, near tumble recovery and wavering thumbs-up (ship-board creaks and soft thud).',
    phases: { anticipation: [0, 0.58], action: [0.58, 1.52], reaction: [1.52, 2.9], recovery: [2.9, 3.6] },
    overlap: { gain: 1.05, lag: 0.07 },
    blinkSupported: false,
  },
  'crash-nurse': {
    action: 'Lifts her clipboard, checks the file with two quick pen ticks, turns the board toward the viewer, offers the pen and holds a bright smile that freezes in place while she checks one more box.',
    signature: 'Two clipboard ticks with pen pinch, board turn and pen offer under a frozen smile (pen clicks and clipboard slap).',
    phases: { anticipation: [0, 0.62], action: [0.62, 1.36], reaction: [1.36, 2.9], recovery: [2.9, 3.6] },
    overlap: { gain: 0.9, lag: 0.07 },
    blinkSupported: false,
  },
  'dusty-drifter': {
    action: 'His pack slips, he catches the strap, bends his knees into a low dip, hitches the pack, straightens, brushes off dust and studies the horizon.',
    signature: 'Strap catch, low loaded knee dip, pack hitch and dust brush (leather creak and pack thump).',
    phases: { anticipation: [0, 0.4], action: [0.4, 1.62], reaction: [1.62, 2.75], recovery: [2.75, 3.6] },
    overlap: { gain: 1.1, lag: 0.085 },
    blinkSupported: false,
  },
  'jack-crash': {
    action: 'Strikes a chest-out rookie pose, flinches at a radio chirp, turns to listen, braces on his back foot, tugs his collar and recovers smug.',
    signature: 'Chest-out confidence, startled radio listen, back-foot brace, collar tug and pretend-casual smug hold.',
    phases: { anticipation: [0, 0.55], action: [0.55, 1.62], reaction: [1.62, 2.78], recovery: [2.78, 3.6] },
    overlap: { gain: 1.0, lag: 0.07 },
    blinkSupported: false,
  },
  'viper-vale': {
    action: 'Reaches up and pulls her pack strap with a deep elbow bend, lets it settle, flicks a quick side glance down at a ridiculous landing as the ponytail follows through and settles, then lifts her chin into one cocky nod.',
    signature: 'Strap tug with a deep elbow bend, quick side glance with ponytail follow-through and settle, cocky chin-up nod (leather creak, strap settle, fabric rub).',
    phases: { anticipation: [0, 0.56], action: [0.56, 1.34], reaction: [1.34, 2.26], recovery: [2.26, 3.6] },
    overlap: { gain: 1.0, lag: 0.085 },
    blinkSupported: false,
  },
  'jungle-jinx': {
    action: 'Raises and unfolds her map, studies it, takes a confident wrong step, turns the map the other way up, confidently points the wrong way and grins, then refolds and steps back.',
    signature: 'Map unfold, assured wrong-way step, upside-down map flip, confident wrong-way point and refold (paper rustle and bead tick).',
    phases: { anticipation: [0, 0.52], action: [0.52, 1.5], reaction: [1.5, 3.0], recovery: [3.0, 3.6] },
    overlap: { gain: 0.9, lag: 0.07 },
    blinkSupported: false,
  },
  'emerald-ace': {
    action: 'Tucks her chin, pushes off into a shoulder roll, lands on one knee, rises into a high salute, wobbles slightly and recovers.',
    signature: 'Shoulder roll, one-knee landing and high compact salute with a small wobble (armour clatter and salute snap).',
    phases: { anticipation: [0, 0.48], action: [0.48, 1.5], reaction: [1.5, 2.9], recovery: [2.9, 3.6] },
    overlap: { gain: 1.1, lag: 0.08 },
    blinkSupported: false,
  },
  'midnight-mercy': {
    action: 'Loads a precise pivot with lagging coat tails, raises her wrist, checks the watch, gives the viewer a deadpan look, dismisses the danger with a wrist flick and steps into position.',
    signature: 'Precise pivot with coat follow-through, wristwatch check, deadpan stare and dismissive hand flick (watch tick and coat brush).',
    phases: { anticipation: [0, 0.96], action: [0.96, 1.56], reaction: [1.56, 2.6], recovery: [2.6, 3.6] },
    overlap: { gain: 0.85, lag: 0.09 },
    blinkSupported: false,
  },
  throttle: {
    action: 'Taps a boot, reaches up to press the visor latch, tightens and pulls a glove, twists a rev, leans in, braces the corner and snaps upright.',
    signature: 'Visor latch press, glove tighten, rev twist and corner brace with overshoot settle (latch click and engine rev).',
    phases: { anticipation: [0, 0.54], action: [0.54, 1.4], reaction: [1.4, 2.6], recovery: [2.6, 3.6] },
    overlap: { gain: 1.0, lag: 0.06 },
    blinkSupported: false,
  },
  'chrome-reaper': {
    action: 'Runs a stiff servo self-test with three quick sensor blinks and ticking head checks, ignites left, right and centre eyes in sequence, pauses, then takes a delayed shoulder jolt that locks the hydraulics before the heavy squat, crate hoist and set-down.',
    signature: 'Sequential eye ignition, stiff self-test ticks, delayed hydraulic shoulder jolt and bassy crate hoist (servo ticks, lock, crate impact).',
    phases: { anticipation: [0, 0.42], action: [0.42, 1.34], reaction: [1.34, 2.98], recovery: [2.98, 3.6] },
    overlap: { gain: 0.7, lag: 0.05 },
    blinkSupported: true,
  },
  'marisol-vega': {
    action: 'Taps her heel twice on the right foot, turns toward an imaginary photographer, touches her crown shades and winks, holds the smile for the shutter, lets a gust flip her face lock across her face, parts it and holds the pose for a glint. Then the second take: the shades slip crooked and she pushes them straight with one finger without breaking the pose.',
    signature: 'Two heel taps, turn, shades touch and wink, shutter click, gust flips the face lock, glint, and a crooked-shades second take fixed without breaking the pose (heel taps, shade clicks, shutter, hair swoosh, glint tink).',
    phases: { anticipation: [0, 0.56], action: [0.56, 1.34], reaction: [1.34, 2.28], recovery: [2.28, 2.8] },
    overlap: { gain: 0.95, lag: 0.07 },
    blinkSupported: false,
  },
  'vesper-hex': {
    action: 'Holds one violet card with a silver diamond between index and middle finger, turns her wrist and lets it vanish with a soft snap. It reappears stuck to her forehead; the audience sees it a beat before she does. She freezes, slow blinks, peels the card off, holds her composure and lets it vanish into the wrong pocket.',
    signature: 'One card trick: wrist turn, soft snap vanish, forehead reappearance, a poised beat, slow blink, slow peel and a rueful dry smile (card flip, snap, pop, peel, flutter, silver glint).',
    phases: { anticipation: [0, 0.34], action: [0.34, 0.80], reaction: [0.80, 1.82], recovery: [1.82, 2.6] },
    overlap: { gain: 0.92, lag: 0.06 },
    blinkSupported: false,
  },
  'simone-sparks': {
    action: 'Snaps two sharp pom claps, calls five, six, seven, hits a high V, catches her left pom unfolding late with a squeak, shoots it a look, snaps back and lands the last beat with flexing knees, hips over her planted foot and a confident grin while her ponytail settles.',
    signature: 'Two pom claps and a count-in, high V, a late pom that unfolds with a squeak and gets a side-eye, then a landed last beat with flexing knees, shifting hips, a bouncing ponytail and a competitive grin (pom clap, count-in, squeak, landing thump).',
    phases: { anticipation: [0, 0.44], action: [0.44, 1.08], reaction: [1.08, 1.98], recovery: [1.98, 2.5] },
    overlap: { gain: 1.0, lag: 0.07 },
    blinkSupported: false,
  },
};

export const PHASE_ORDER = ['anticipation', 'action', 'reaction', 'recovery'];

export function getActing(id) {
  return ACTING[id] || null;
}

/** Which phrase of the act is on screen at authored clip time t. */
export function actingPhaseAt(id, t) {
  const acting = ACTING[id];
  if (!acting) return 'action';
  const phases = acting.phases;
  let out = 'anticipation';
  for (const name of PHASE_ORDER) {
    const [a, b] = phases[name];
    if (t >= a && t <= b + 1e-9) return name;
    if (t > b) out = name;
  }
  return out;
}

/** Does this flyer's rig have sensors/eyelids that can express a blink? */
export function supportsBlink(id) {
  return !!(ACTING[id] && ACTING[id].blinkSupported);
}

// Finger contacts that keep a hand closed on a handled prop.  Each entry is
// merged only where the clip does not already author that channel, so existing
// bespoke finger acting (Noah's glasses push, Riot's rock horns, Castaway's
// thumbs-up, Jinx's map and point) is never overwritten.
const CURL = (values) => values.map(([t, v, ease]) => [t, v, ease || 'smooth']);

const FINGER_CONTACT = {
  'captain-catastrophe': {
    idle: { fR_i: 1.06, fR_m: 1.08, fR_r: 1.08, fR_k: 1.06, fR_t: 0.84 },
    tracks: {
      fR_i: CURL([[0, 1.06], [0.34, 1.08], [0.72, 1.20, 'snap'], [0.98, 1.20], [1.30, 1.10], [1.62, 1.12], [2.12, 1.18], [2.60, 1.06], [3.12, 1.06], [3.4, 1.06]]),
      fR_m: CURL([[0, 1.08], [0.34, 1.10], [0.72, 1.24, 'snap'], [0.98, 1.24], [1.30, 1.12], [1.62, 1.14], [2.12, 1.20], [2.60, 1.08], [3.12, 1.08], [3.4, 1.08]]),
      fR_r: CURL([[0, 1.08], [0.34, 1.10], [0.72, 1.24, 'snap'], [0.98, 1.24], [1.30, 1.14], [1.62, 1.16], [2.12, 1.22], [2.60, 1.08], [3.12, 1.08], [3.4, 1.08]]),
      fR_k: CURL([[0, 1.06], [0.34, 1.08], [0.72, 1.22, 'snap'], [0.98, 1.22], [1.30, 1.12], [1.62, 1.14], [2.12, 1.18], [2.60, 1.06], [3.12, 1.06], [3.4, 1.06]]),
      fR_t: CURL([[0, 0.84], [0.34, 0.86], [0.72, 0.98, 'snap'], [0.98, 0.98], [1.30, 0.88], [1.62, 0.90], [2.12, 0.96], [2.60, 0.84], [3.12, 0.84], [3.4, 0.84]]),
    },
  },
  'nine-to-five': {
    idle: { fR_i: 0.98, fR_m: 1.0, fR_r: 1.0, fR_k: 0.98, fR_t: 0.78 },
    tracks: {
      fR_i: CURL([[0, 0.98], [0.10, 1.0], [0.18, 1.12, 'snap'], [0.28, 1.12], [0.42, 0.98], [2.02, 0.98], [2.08, 1.08, 'snap'], [2.30, 1.08], [2.52, 0.98], [3.6, 0.98]]),
      fR_m: CURL([[0, 1.0], [0.10, 1.02], [0.18, 1.14, 'snap'], [0.28, 1.14], [0.42, 1.0], [2.02, 1.0], [2.08, 1.10, 'snap'], [2.30, 1.10], [2.52, 1.0], [3.6, 1.0]]),
      fR_r: CURL([[0, 1.0], [0.10, 1.02], [0.18, 1.14, 'snap'], [0.28, 1.14], [0.42, 1.0], [2.02, 1.0], [2.08, 1.10, 'snap'], [2.30, 1.10], [2.52, 1.0], [3.6, 1.0]]),
      fR_k: CURL([[0, 0.98], [0.10, 1.0], [0.18, 1.12, 'snap'], [0.28, 1.12], [0.42, 0.98], [2.02, 0.98], [2.08, 1.08, 'snap'], [2.30, 1.08], [2.52, 0.98], [3.6, 0.98]]),
      fR_t: CURL([[0, 0.78], [0.10, 0.80], [0.18, 0.90, 'snap'], [0.28, 0.90], [0.42, 0.78], [2.02, 0.78], [2.08, 0.86, 'snap'], [2.30, 0.86], [2.52, 0.78], [3.6, 0.78]]),
    },
  },
  'vacation-disaster': {
    idle: { fR_i: 0.55, fR_m: 0.60, fR_r: 0.65, fR_k: 0.70, fR_t: 0.40 },
    tracks: {
      fR_i: CURL([[0, 0.55], [1.16, 0.60], [1.34, 1.12], [2.86, 1.12], [3.06, 0.66], [3.30, 0.55], [3.6, 0.55]]),
      fR_m: CURL([[0, 0.60], [1.16, 0.64], [1.34, 1.16], [2.86, 1.16], [3.06, 0.72], [3.30, 0.60], [3.6, 0.60]]),
      fR_r: CURL([[0, 0.65], [1.16, 0.68], [1.34, 1.18], [2.86, 1.18], [3.06, 0.76], [3.30, 0.65], [3.6, 0.65]]),
      fR_k: CURL([[0, 0.70], [1.16, 0.74], [1.34, 1.20], [2.86, 1.20], [3.06, 0.82], [3.30, 0.70], [3.6, 0.70]]),
      fR_t: CURL([[0, 0.40], [1.16, 0.44], [1.34, 0.86], [2.86, 0.86], [3.06, 0.50], [3.30, 0.40], [3.6, 0.40]]),
    },
  },
  'crash-nurse': {
    idle: {
      fL_i: 0.90, fL_m: 0.92, fL_r: 0.90, fL_k: 0.88, fL_t: 0.64,
      fR_i: 0.86, fR_m: 0.94, fR_r: 1.04, fR_k: 1.10, fR_t: 0.72,
    },
    tracks: {
      fL_i: CURL([[0, 0.90], [3.6, 0.90]]), fL_m: CURL([[0, 0.92], [3.6, 0.92]]),
      fL_r: CURL([[0, 0.90], [3.6, 0.90]]), fL_k: CURL([[0, 0.88], [3.6, 0.88]]),
      fL_t: CURL([[0, 0.64], [3.6, 0.64]]),
      fR_i: CURL([[0, 0.86], [3.6, 0.86]]), fR_m: CURL([[0, 0.94], [3.6, 0.94]]),
      fR_r: CURL([[0, 1.04], [3.6, 1.04]]), fR_k: CURL([[0, 1.10], [3.6, 1.10]]),
      fR_t: CURL([[0, 0.72], [3.6, 0.72]]),
    },
  },
  'viper-vale': {
    idle: {
      fL_i: 0.24, fL_m: 0.28, fL_r: 0.32, fL_k: 0.36, fL_t: 0.18,
      fR_i: 0.24, fR_m: 0.28, fR_r: 0.32, fR_k: 0.36, fR_t: 0.18,
    },
    tracks: {
      fR_i: CURL([[0, 0.24], [1.50, 0.20], [1.64, -0.06, 'snap'], [2.04, -0.08], [2.20, 0.04, 'out'], [2.40, 0.24], [3.6, 0.24]]),
      fR_m: CURL([[0, 0.28], [1.50, 0.24], [1.64, -0.05, 'snap'], [2.04, -0.07], [2.20, 0.06, 'out'], [2.40, 0.28], [3.6, 0.28]]),
      fR_r: CURL([[0, 0.32], [1.50, 0.28], [1.64, -0.04, 'snap'], [2.04, -0.06], [2.20, 0.08, 'out'], [2.40, 0.32], [3.6, 0.32]]),
      fR_k: CURL([[0, 0.36], [1.50, 0.32], [1.64, -0.03, 'snap'], [2.04, -0.05], [2.20, 0.10, 'out'], [2.40, 0.36], [3.6, 0.36]]),
      fR_t: CURL([[0, 0.18], [1.50, 0.16], [1.64, 0.10, 'snap'], [2.04, 0.12], [2.20, 0.16, 'out'], [2.40, 0.18], [3.6, 0.18]]),
    },
  },
};

FINGER_CONTACT['simone-sparks'] = {
  // both fists stay closed on the pom handles through the whole act; the
  // clap squeezes slightly tighter and the landing re-grips
  idle: { fL_i: 0.66, fL_m: 0.70, fL_r: 0.72, fL_k: 0.74, fL_t: 0.56, fR_i: 0.66, fR_m: 0.70, fR_r: 0.72, fR_k: 0.74, fR_t: 0.56 },
  tracks: {
    fL_i: CURL([[0, 0.66], [0.08, 0.78, 'snap'], [0.14, 0.66], [0.28, 0.78, 'snap'], [0.34, 0.66], [2.04, 0.66], [2.10, 0.80, 'snap'], [2.22, 0.66], [2.5, 0.66]]),
    fL_t: CURL([[0, 0.56], [0.08, 0.66, 'snap'], [0.14, 0.56], [0.28, 0.66, 'snap'], [0.34, 0.56], [2.04, 0.56], [2.10, 0.68, 'snap'], [2.22, 0.56], [2.5, 0.56]]),
    fR_i: CURL([[0, 0.66], [0.08, 0.78, 'snap'], [0.14, 0.66], [0.28, 0.78, 'snap'], [0.34, 0.66], [2.04, 0.66], [2.10, 0.80, 'snap'], [2.22, 0.66], [2.5, 0.66]]),
    fR_t: CURL([[0, 0.56], [0.08, 0.66, 'snap'], [0.14, 0.56], [0.28, 0.66, 'snap'], [0.34, 0.56], [2.04, 0.56], [2.10, 0.68, 'snap'], [2.22, 0.56], [2.5, 0.56]]),
  },
};

export const FINGER_CONTACT_IDS = Object.keys(FINGER_CONTACT);

/** Merge Phase 06 finger contacts into the clip registry (missing channels only). */
export function applyActingDefaults(clips) {
  for (const [id, contact] of Object.entries(FINGER_CONTACT)) {
    const clip = clips[id];
    if (!clip) continue;
    clip.idle = clip.idle || {};
    for (const [key, value] of Object.entries(contact.idle || {})) {
      if (clip.idle[key] === undefined) clip.idle[key] = value;
    }
    clip.tracks = clip.tracks || {};
    for (const [key, keys] of Object.entries(contact.tracks || {})) {
      if (!clip.tracks[key]) clip.tracks[key] = keys.map((k) => [...k]);
    }
  }
  return clips;
}

/** Finger-contact metadata exposed to the menu summary and Phase 06 tests. */
export function fingerContactFor(id) {
  return FINGER_CONTACT[id] || null;
}
