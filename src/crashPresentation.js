// Phase 07 — shared crash presentation for the seven women.
//
// Each of the seven women owns one launch anticipation (a standing-flavoured
// gesture that blends out the moment she is released and is dropped at the
// first real hit) and one optional delayed reaction after a qualifying hard
// hit.  The body itself is always owned by Rapier from release to impact: the
// gestures below only add arm and head rotations on top of the physics pose
// for a visual beat, never a fall or a stand-up.
//
// The voiced comeback is a separate, pure state machine so it can be tested
// without a browser.  Rules:
//   - the material hit sound plays first (audio.thump happens in main.js
//     before this module is asked to schedule anything);
//   - a qualifying hit is rank >= 2 and NOT water; a slow contact (rank 1)
//     only gets a small flinch and never a voice;
//   - the comeback is scheduled 0.30-0.70 s after the hit;
//   - another major hit, water, a transition (state leaves live) or a new
//     launch cancels a pending comeback before it speaks;
//   - the full voiced gag plays at most once per run; a later hit after a
//     cancelled attempt may schedule a fresh one;
//   - mute keeps the visual reaction and skips the voice;
//   - the chosen variant and time are returned to main.js so they can be
//     recorded in the replay clip, where the overlay can be rebuilt after a
//     seek without re-triggering score, currency or audio.

export const CRASH_WOMEN = [
  'marisol-vega', 'vesper-hex', 'simone-sparks', 'viper-vale',
  'jungle-jinx', 'crash-nurse', 'midnight-mercy',
];

// Gesture lengths in seconds.  The envelope (fade in, hold, fade out) lives in
// skinnedHero.applyCrashGesture and in ramp() below.
export const GESTURE_DURATION = {
  wave: 1.70,
  flick: 0.95,
  cheer: 0.95,
  strap: 0.95,
  point: 0.95,
  board: 0.95,
  watch: 0.95,
  'second-take': 1.05,
  glance: 1.00,
  map: 1.05,
  check: 1.05,
  dismiss: 0.90,
  flinch: 0.42,
  // handled by the existing overlays in skinnedHero / main.js
  'card-drop': 0.95,
  poms: 1.05,
};

export function gestureDuration(gesture) {
  return GESTURE_DURATION[gesture] || 0.95;
}

// gap arrays are in seconds after the hit; every entry stays inside 0.30-0.70
export const CRASH_PRESENTATION = {
  'marisol-vega': {
    flavor: 'red-carpet',
    antic: { gesture: 'wave', label: 'red-carpet wave' },
    reaction: { gesture: 'second-take', label: 'second-take shades fix' },
    face: 'brow',
    voice: ['did-you-get-that', 'second-take', 'no-flash-needed'],
    gaps: [0.38, 0.52, 0.62],
  },
  'vesper-hex': {
    flavor: 'stage-magic',
    antic: { gesture: 'flick', label: 'card-hand flick' },
    reaction: { gesture: 'card-drop', label: 'card flutters to her boot' },
    face: 'blink',
    voice: ['exactly-as-rehearsed', 'wrong-pocket', 'off-script'],
    gaps: [0.42, 0.56, 0.64],
  },
  'simone-sparks': {
    flavor: 'arena-cheer',
    antic: { gesture: 'cheer', label: 'interrupted cheer' },
    reaction: { gesture: 'poms', label: 'quiet "...eight." wrist lift' },
    face: 'blink',
    voice: ['quiet-eight'],
    gaps: [0.46],
    // her finish waits for the first quiet rest (restTimer > 0.45) instead of
    // a fixed gap, exactly as built in Phase 06
    restDriven: true,
  },
  'viper-vale': {
    flavor: 'deadpan',
    antic: { gesture: 'strap', label: 'pack-strap tug' },
    reaction: { gesture: 'glance', label: 'deadpan glance' },
    face: 'brow',
    voice: ['found-the-exit', 'call-it-a-detour', 'still-got-it'],
    gaps: [0.36, 0.50, 0.60],
  },
  'jungle-jinx': {
    flavor: 'wrong-way',
    antic: { gesture: 'point', label: 'confident wrong-way point' },
    reaction: { gesture: 'map', label: 'upside-down map peer' },
    face: 'blink',
    voice: ['north-now', 'map-was-right', 'scenic-route'],
    gaps: [0.40, 0.54, 0.66],
  },
  'crash-nurse': {
    flavor: 'triage',
    antic: { gesture: 'board', label: 'clipboard up' },
    reaction: { gesture: 'check', label: 'clipboard check' },
    face: 'brow',
    voice: ['felt-that', 'chart-it', 'still-on-shift'],
    gaps: [0.44, 0.58, 0.68],
  },
  'midnight-mercy': {
    flavor: 'watch',
    antic: { gesture: 'watch', label: 'watch check' },
    reaction: { gesture: 'dismiss', label: 'deadpan wrist flick' },
    face: 'blink',
    voice: ['two-minutes-early', 'right-on-time', 'ahead-of-schedule'],
    gaps: [0.42, 0.56, 0.64],
  },
};

export const CRASH_GESTURES = [
  'wave', 'flick', 'cheer', 'strap', 'point', 'board', 'watch',
  'second-take', 'glance', 'map', 'check', 'dismiss', 'flinch',
];

export function isCrashWoman(id) {
  return CRASH_WOMEN.includes(id);
}

export function crashFor(id) {
  return CRASH_PRESENTATION[id] || null;
}

/** Fade in over `inS`, hold, fade out over the last `outS` of the gesture. */
export function ramp(age, duration, inS = 0.14, outS = 0.26) {
  if (!(age >= 0) || age >= duration) return 0;
  const up = inS > 0 ? Math.min(1, age / inS) : 1;
  const down = age > duration - outS ? Math.max(0, 1 - (age - (duration - outS)) / outS) : 1;
  const k = Math.min(up, down);
  return k * k * (3 - 2 * k);
}

/** Closedness of an eyelid blink for a face state age. 0 = open, 1 = closed. */
export function blinkAmount(age) {
  if (!(age >= 0) || age >= 0.22) return 0;
  if (age < 0.05) return age / 0.05;
  if (age < 0.10) return 1;
  return Math.max(0, 1 - (age - 0.10) / 0.12);
}

/** Raised-brow amount for a face state age: up fast, hold, settle. */
export function browAmount(age) {
  if (!(age >= 0) || age >= 0.42) return 0;
  if (age < 0.09) return age / 0.09;
  if (age < 0.26) return 1;
  return Math.max(0, 1 - (age - 0.26) / 0.16);
}

/** Pick a voice variant and gap for a woman. `roll()` returns 0..1 (two calls). */
export function pickComeback(id, roll = Math.random) {
  const c = CRASH_PRESENTATION[id];
  if (!c || !c.voice.length) return null;
  const r1 = Math.max(0, Math.min(0.999999, Number(roll()) || 0));
  const r2 = Math.max(0, Math.min(0.999999, Number(roll()) || 0));
  const variant = Math.min(c.voice.length - 1, Math.floor(r1 * c.voice.length));
  const gap = c.gaps[Math.min(c.gaps.length - 1, Math.floor(r2 * c.gaps.length))];
  return { key: c.voice[variant], variant, gap };
}

/** Fresh per-run track created at launch. Returns null for non-cast flyers. */
export function createCrashState(id, at = 0) {
  const c = CRASH_PRESENTATION[id];
  if (!c) return null;
  return {
    id,
    anticAt: at,
    anticGesture: c.antic.gesture,
    anticDuration: gestureDuration(c.antic.gesture),
    anticDone: false,
    hitAt: null,
    lastHitAt: -99,
    pending: null,
    spoken: false,
    muted: false,
    variant: null,
    lineAt: null,
    reactionAt: null,
    reactionGesture: null,
    reactionDuration: 0,
    faceAt: null,
    faceKind: c.face,
    flinchAt: null,
    cancels: [],
  };
}

/** A real hit ends the launch anticipation immediately (wave included). */
export function endCrashAntic(s) {
  if (!s) return false;
  const was = s.anticAt != null && !s.anticDone;
  s.anticAt = null;
  s.anticDone = true;
  return was;
}

export function cancelComeback(s, reason, at) {
  if (!s || !s.pending) return false;
  s.cancels.push({ reason, at });
  if (s.cancels.length > 8) s.cancels.shift();
  s.pending = null;
  return true;
}

/**
 * One real contact happened.  `rank` is 0..3 (tierRank of the impact),
 * `surface` is 'ground', 'roof', 'prop' or 'water'.
 */
export function noteCrashHit(s, { at = 0, rank = 0, surface = 'ground', roll = Math.random } = {}) {
  if (!s) return null;
  s.lastHitAt = at;
  const c = CRASH_PRESENTATION[s.id];
  // any real hit ends the launch flourish
  endCrashAntic(s);
  if (rank >= 2) {
    if (surface === 'water') {
      cancelComeback(s, 'water', at);
      return { scheduled: false, reason: 'water' };
    }
    if (s.hitAt == null) s.hitAt = at;
    if (c.restDriven) return { scheduled: false, reason: 'rest-driven' };
    if (s.spoken) {
      cancelComeback(s, 'major-hit', at);
      return { scheduled: false, reason: 'spent' };
    }
    // a second major hit makes an earlier pending comeback stale; this hit
    // is itself qualifying, so a fresh one is scheduled from here
    cancelComeback(s, 'major-hit', at);
    const pick = pickComeback(s.id, roll);
    s.pending = { at: at + pick.gap, hitAt: at, key: pick.key, variant: pick.variant, gap: pick.gap };
    return { scheduled: true, pending: s.pending };
  }
  if (rank >= 1) {
    // slow contact: small flinch, no voice, does not stale a pending comeback
    if (s.flinchAt == null || at >= s.flinchAt + gestureDuration('flinch')) s.flinchAt = at;
    return { scheduled: false, flinch: true };
  }
  return { scheduled: false };
}

/**
 * Called every live frame.  Returns the pending comeback when it is due in a
 * quiet gap, or null.  Water during the wait cancels it for good.
 */
export function comebackDue(s, now, { live = true, water = false, quiet = true, hitStop = false } = {}) {
  if (!s || !s.pending) return null;
  if (!live) return null;
  if (water) { cancelComeback(s, 'water', now); return null; }
  if (!quiet || hitStop) return null;
  if (now + 1e-6 < s.pending.at) return null;
  return s.pending;
}

/**
 * Speak/act on the pending comeback.  The caller plays the voice only when
 * the result says so; the visual reaction always plays (mute included).
 */
export function fireComeback(s, now, { muted = false } = {}) {
  if (!s || !s.pending) return null;
  const p = s.pending;
  s.pending = null;
  s.spoken = true;
  s.muted = !!muted;
  s.variant = p.variant;
  s.lineAt = now;
  const c = CRASH_PRESENTATION[s.id];
  s.reactionAt = now;
  s.reactionGesture = c.reaction.gesture;
  s.reactionDuration = gestureDuration(c.reaction.gesture);
  s.faceAt = now;
  return {
    key: p.key,
    variant: p.variant,
    gap: p.gap,
    hitAt: p.hitAt,
    at: now,
    gesture: s.reactionGesture,
    duration: s.reactionDuration,
    face: s.faceKind,
    voice: muted ? null : p.key,
  };
}

/** Phase 06 Simone's rest-driven finish, folded into the same track. */
export function fireRestComeback(s, now, { muted = false, port = 'L' } = {}) {
  if (!s || s.spoken) return null;
  const gap = s.pending ? Math.max(0, +(now - s.pending.hitAt).toFixed(3)) : 0;
  s.pending = null;
  s.spoken = true;
  s.muted = !!muted;
  s.variant = 0;
  s.lineAt = now;
  const c = CRASH_PRESENTATION[s.id];
  s.reactionAt = now;
  s.reactionGesture = c.reaction.gesture;
  s.reactionDuration = gestureDuration(c.reaction.gesture);
  s.faceAt = now;
  return {
    key: c.voice[0],
    variant: 0,
    gap,
    at: now,
    gesture: c.reaction.gesture,
    duration: s.reactionDuration,
    face: s.faceKind,
    port,
    voice: muted ? null : c.voice[0],
  };
}

/**
 * Rebuild the visual overlay state at replay time `t` from the recorded clip
 * events.  No audio, score or currency is touched here: the replay only needs
 * to know which gesture (if any) was on screen at `t` and how old it was.
 *
 * Recorded events used:
 *   crashAntic    { gesture, at, duration }
 *   crashReaction { gesture, variant, at, duration, port? }
 *   crashFlinch   { at }
 *   hit/ground/roof/prop { t, kind, speed }  (first real hit ends the gesture)
 */
export function replayCrashOverlay(events, t, id) {
  const list = Array.isArray(events) ? events : [];
  const c = CRASH_PRESENTATION[id];
  if (!c) return null;
  // Clip time base: every recorded event carries its frame time in `t` (the
  // replay clock).  `at` is the sim time inside the run (recorded for replay
  // labels and tests) and is never mixed with the replay playhead.
  let firstHit = Infinity;
  let antic = null;
  let reaction = null;
  let flinch = null;
  let cardDrop = null;
  for (const ev of list) {
    if (!ev || !ev.type || typeof ev.t !== 'number') continue;
    // Real hits are recorded by noteImpact with kind + speed; the recorder
    // stores the surface as `type` (ground / roof / water / prop...), so a
    // plain 'hit' type is accepted too.
    if (ev.type === 'hit' || (typeof ev.kind === 'string' && typeof ev.speed === 'number')) {
      if (ev.t < firstHit) firstHit = ev.t;
    } else if (ev.type === 'crashAntic') {
      antic = ev;
    } else if (ev.type === 'crashReaction') {
      if (ev.t > t + 1e-6) continue;
      if (ev.gesture === 'card-drop') {
        // Vesper's card is an accessory: it leaves her hand once, at the first
        // hit, and stays at her boot for the rest of the run.  A later voiced
        // reaction does not restart the drop.
        if (!cardDrop) cardDrop = ev;
      } else if (reaction == null || ev.t >= reaction.t) {
        reaction = ev;
      }
    } else if (ev.type === 'crashFlinch') {
      if (ev.t <= t + 1e-6 && (flinch == null || ev.t >= flinch.t)) flinch = ev;
    }
  }
  let out = null;
  const cardAge = cardDrop ? Math.max(0, t - cardDrop.t) : null;
  if (cardDrop && cardAge < gestureDuration('card-drop')) {
    // the card is still fluttering down
    out = { gesture: 'card-drop', age: cardAge, duration: gestureDuration('card-drop'), face: c.face, faceAge: cardAge, cardAge };
  }
  if (antic) {
    const age = t - antic.t;
    const dur = antic.duration ?? gestureDuration(antic.gesture);
    if (age >= 0 && age < dur && t < firstHit - 1e-6) {
      out = { gesture: antic.gesture, age, duration: dur, face: null, faceAge: 0 };
    }
  }
  if (flinch) {
    const age = t - flinch.t;
    const fd = gestureDuration('flinch');
    if (age >= 0 && age < fd) {
      out = { gesture: 'flinch', age, duration: fd, face: 'blink', faceAge: age };
    }
  }
  if (reaction) {
    const age = t - reaction.t;
    const dur = reaction.duration ?? gestureDuration(reaction.gesture);
    if (age >= 0 && age < dur) {
      out = {
        gesture: reaction.gesture, age, duration: dur,
        port: reaction.port || 'L',
        variant: reaction.variant ?? null,
        face: c.face, faceAge: age,
      };
    }
  }
  if (cardAge != null) {
    // the dropped card stays at her boot even after the drop animation ends
    if (!out) out = { gesture: null, age: 0, duration: 0, face: null, faceAge: 0 };
    out.cardAge = cardAge;
  }
  return out;
}

/** What the recorded clip says was chosen, for replay labels and tests. */
export function replayCrashVariant(events) {
  const list = Array.isArray(events) ? events : [];
  let found = null;
  for (const ev of list) {
    if (ev && ev.type === 'crashReaction' && typeof ev.at === 'number' && ev.variant != null) {
      found = { variant: ev.variant, key: ev.key || null, gesture: ev.gesture || null, at: ev.at, port: ev.port || null };
    }
  }
  return found;
}
