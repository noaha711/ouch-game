// Phase 3 — ONE reusable performance controller for Character Gallery and
// Play -> Choose Your Flyer.
//
// Each of the four finished flyers has a registry entry (see
// flyerPerformanceClips.js): idle, one-shot performance with time-based tracks
// and explicit holds, contact timing, prop sockets, face cues, sound markers,
// measured local bounds and a reduced-motion alternative.  The controller owns
// one clip at a time: a second tap never stacks clips or cues, swipe cancels
// cleanly, the end blends back into that flyer's own idle, and the whole thing
// only drives display bones — never Rapier, colliders, replay or scoring.
import { CLIPS } from './flyerPerformanceClips.js';
import { PERFORMANCE_IDS, restPose, applyPerformancePose, clearPerformancePose } from './flyerPerformanceSolver.js';
import { PERFORMANCE_ENVELOPES } from './performanceEnvelopes.js';
import { ACTING, actingPhaseAt } from './flyerPerformanceActing.js';

export { PERFORMANCE_IDS };
export { ACTING, actingPhaseAt } from './flyerPerformanceActing.js';

export function getPerformance(id) {
  const clip = CLIPS[id];
  if (!clip) return null;
  const envelope = (PERFORMANCE_ENVELOPES && PERFORMANCE_ENVELOPES[id]) || null;
  return { ...clip, envelope };
}

export function hasPerformance(id) {
  return !!CLIPS[id];
}

/** Measured animated envelope for camera framing (bind space around the hero root). */
export function performanceEnvelope(id) {
  const clip = CLIPS[id];
  if (!clip) return null;
  return (PERFORMANCE_ENVELOPES && PERFORMANCE_ENVELOPES[id]) || null;
}

export function allPerformanceMeta() {
  return PERFORMANCE_IDS.map((id) => {
    const def = getPerformance(id);
    return {
      id, name: def.name, duration: def.duration, reducedDuration: def.reduced.duration,
      beats: def.beats.length, sounds: def.sounds.length, faceCues: def.faceCues.length,
      contacts: def.contacts.length, propSockets: Object.keys(def.propSockets),
      envelope: def.envelope,
    };
  });
}

function easeCurve(ease, u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  switch (ease) {
    case 'linear': return u;
    case 'in': return u * u;
    case 'out': return 1 - (1 - u) * (1 - u);
    // Phase 06: quintic ease for smooth recoveries, and a crisp fast-out for
    // stiff servo steps that stop dead on their target.
    case 'smoother': return u * u * u * (u * (u * 6 - 15) + 10);
    case 'snap': return 1 - Math.pow(1 - u, 5);
    case 'hold': return u >= 1 ? 1 : 0;
    default: return u * u * (3 - 2 * u);
  }
}

/** Evaluate one channel track at t. Before the first key / after the last key
 *  the nearest key value holds; an omitted key never snaps to neutral. */
export function evaluateTrack(keys, t) {
  if (!keys || !keys.length) return undefined;
  if (t <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < keys.length; i += 1) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b[0]) {
      const span = b[0] - a[0];
      const u = span > 1e-9 ? (t - a[0]) / span : 1;
      const k = easeCurve(b[2] || 'smooth', u);
      return a[1] + (b[1] - a[1]) * k;
    }
  }
  return last[1];
}

export function blendChannels(a, b, t) {
  const k = Math.min(1, Math.max(0, t));
  if (k <= 0) return { ...a };
  if (k >= 1) return { ...b };
  const out = {};
  for (const key of Object.keys(a)) out[key] = (a[key] ?? 0) + (((b[key] ?? 0) - (a[key] ?? 0)) * k);
  for (const key of Object.keys(b)) if (!(key in out)) out[key] = b[key] * k;
  return out;
}

function smooth01(u) {
  const t = Math.min(1, Math.max(0, u));
  return t * t * (3 - 2 * t);
}

function smoother01(u) {
  const t = Math.min(1, Math.max(0, u));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

const clampNum = (v, a, b) => Math.max(a, Math.min(b, v));

// Phase 06 overlap pass: head and arms trail torso/hip motion by a short lag.
// It is zero at the start and fades out before the end so the clip still starts
// and finishes on the flyer's own idle.  The raw clip remains available with
// { overlap: false } for diagnostics and tests.
function applyOverlap(id, def, t, out, reduced) {
  const acting = ACTING[id];
  const cfg = acting && acting.overlap;
  if (!cfg) return;
  const lag = cfg.lag ?? 0.07;
  const lagT = Math.max(0, t - lag);
  const raw = (channel, at) => {
    const keys = def.tracks[channel];
    if (!keys) return 0;
    return evaluateTrack(keys, Math.max(0, Math.min(def.duration, at))) || 0;
  };
  const fadeIn = smooth01(t / 0.10);
  const fadeOut = 1 - smooth01((t - (def.duration - 0.14)) / 0.14);
  const gain = (reduced ? 0.4 : 1) * (cfg.gain ?? 1) * fadeIn * fadeOut;
  if (gain <= 0) return;
  const dYaw = raw('try', lagT) - raw('try', t);
  const dTilt = raw('trz', lagT) - raw('trz', t);
  const dPitch = raw('trx', lagT) - raw('trx', t);
  const dRise = raw('py', lagT) - raw('py', t);
  out.hry += clampNum(dYaw * 0.42, -0.075, 0.075) * gain;
  out.hrz += clampNum(dTilt * 0.55, -0.045, 0.045) * gain;
  out.hrx += clampNum(dPitch * 0.30, -0.055, 0.055) * gain;
  // A planted palm (Viper's lock) owns its arm completely: keep overlap on the
  // head only so the contact point cannot drift while the body moves over it.
  const planted = clampNum(raw('handRlock', t), 0, 1);
  if (planted < 0.999) {
    out.handLz += clampNum(dYaw * 0.14, -0.025, 0.025) * gain;
    out.handRz -= clampNum(dYaw * 0.14, -0.025, 0.025) * gain;
    out.elbowLy += clampNum(dRise * 0.12 + dPitch * 0.05, -0.03, 0.03) * gain;
    out.elbowRy += clampNum(dRise * 0.12 - dPitch * 0.05, -0.03, 0.03) * gain;
  }
}

/** The flyer's own idle: slow breath, weight on one hip, relaxed arms. */
export function idlePoseFor(id, time = 0, reduced = false) {
  const def = getPerformance(id);
  const out = restPose();
  if (!def) return out;
  const p = def.idle;
  const r = p.rate || 1;
  const amp = reduced ? 0.4 : 1;
  const t = time * r + (p.phase || 0);
  const breath = Math.sin(t * 1.05);
  const sway = Math.sin(t * 0.52 + 0.7);
  const slow = Math.sin(t * 0.31 + 0.2);
  out.px = (p.hipX || 0) * (1 + 0.25 * sway) * amp;
  out.py = (p.py ?? -0.02) - Math.abs(breath) * 0.004 * (p.breath || 0.006) * 150 * amp;
  out.prz = (p.hipTilt || 0) * (1 + 0.18 * slow) * amp;
  out.trx = (p.baseTorsoX || 0) + breath * (p.breath || 0.006) * amp;
  out.trz = (p.baseTorsoZ || 0) + sway * 0.018 * amp;
  out.try = (p.baseTorsoY || 0) + slow * 0.03 * amp;
  out.hrx = (p.baseHeadX || 0) + Math.sin(t * 0.27 + 1.1) * 0.03 * (p.headAmp || 1) * amp;
  out.hry = Math.sin(t * 0.33) * 0.10 * (p.headAmp || 1) * amp;
  out.hrz = Math.sin(t * 0.37 + 0.6) * 0.025 * (p.headAmp || 1) * amp;
  const swing = (p.armSwing || 0.015) * amp;
  const outArm = (p.armOut || 0) * amp;
  out.handLx = restPose().handLx + outArm + sway * swing;
  out.handLy = restPose().handLy + breath * swing * 0.7;
  out.handLz = restPose().handLz + Math.sin(t * 0.61 + 0.4) * swing;
  out.handRx = restPose().handRx - outArm - sway * swing;
  out.handRy = restPose().handRy + breath * swing * 0.7;
  out.handRz = restPose().handRz + Math.sin(t * 0.57 + 1.9) * swing;
  out.elbowLx = restPose().elbowLx + outArm * 0.6;
  out.elbowRx = restPose().elbowRx - outArm * 0.6;
  // Phase 6: a flyer can hold a prop in its idle.  Any explicit idle channel
  // overrides the default arm formula and still breathes with the body.
  for (const key of ['handLx', 'handLy', 'handLz', 'handRx', 'handRy', 'handRz',
    'elbowLx', 'elbowLy', 'elbowLz', 'elbowRx', 'elbowRy', 'elbowRz']) {
    if (p[key] === undefined) continue;
    const drift = key.startsWith('hand') ? (key.endsWith('x') ? sway * swing * 0.45 : breath * swing * 0.5) : 0;
    out[key] = p[key] + drift;
  }
  for (const key of ['wLx', 'wLy', 'wLz', 'wRx', 'wRy', 'wRz', 'tieX', 'tieZ']) {
    if (p[key] === undefined) continue;
    out[key] = p[key] + Math.sin(t * 0.58 + (key.charCodeAt(1) || 0)) * 0.012 * amp;
  }
  for (const key of ['fL_i', 'fL_m', 'fL_r', 'fL_k', 'fL_t', 'fR_i', 'fR_m', 'fR_r', 'fR_k', 'fR_t']) {
    if (p[key] === undefined) continue;
    out[key] = p[key] + Math.sin(t * 0.7 + 1.3) * 0.035 * amp;
  }
  // Phase 7: idle stance overrides (forefoot, planted step), prop helpers and
  // folded map / bead drifts keep their authored values while breathing.
  for (const key of ['fLx', 'fLl', 'fLz', 'fLp', 'fLy', 'fLair', 'fRx', 'fRl', 'fRz', 'fRp', 'fRy', 'fRair']) {
    if (p[key] === undefined) continue;
    out[key] = p[key] + (key.endsWith('p') ? Math.sin(t * 0.6) * 0.008 * amp : 0);
  }
  for (const key of ['packX', 'packY', 'packZ', 'radioX', 'radioY', 'radioZ',
    'mapX', 'mapY', 'mapZ', 'mapPx', 'mapPy', 'mapPz', 'mapFoldL', 'mapFoldR',
    'shieldX', 'shieldY', 'shieldZ', 'shieldRx', 'shieldRy', 'shieldRz',
    'swordX', 'swordY', 'swordZ', 'swordRx', 'swordRy', 'swordRz',
    'coatLx', 'coatLz', 'coatRx', 'coatRz', 'watchRx', 'watchRz',
    'latchY', 'latchZ', 'pistonLx', 'pistonLz', 'pistonRx', 'pistonRz',
    'eyeL', 'eyeR', 'centerEye', 'glow']) {
    if (p[key] === undefined) continue;
    out[key] = p[key];
  }
  // Phase 8: the crate is a showcase-only prop, never part of the idle.
  out.crateScale = 0;
  if (p.tapAmp) out.fRp = (p.fRp || 0) + Math.max(0, Math.sin(t * 5.4)) * p.tapAmp * amp;
  if (p.coatLx !== undefined) out.coatLx = p.coatLx + Math.sin(t * 0.9 + 0.3) * 0.035 * amp;
  if (p.coatRx !== undefined) out.coatRx = p.coatRx + Math.sin(t * 0.83 + 1.1) * 0.035 * amp;
  if (p.beadsX !== undefined) out.beadsX = p.beadsX + Math.sin(t * 0.8 + 0.5) * 0.025 * amp;
  if (p.beadsZ !== undefined) out.beadsZ = p.beadsZ + Math.sin(t * 0.9 + 0.2) * 0.035 * amp;
  if (p.mark1 !== undefined) out.mark1 = p.mark1;
  if (p.mark2 !== undefined) out.mark2 = p.mark2;
  return out;
}

/** Reduced-motion scaling: keep the story beats, shrink root travel and flare. */
export function applyReducedGain(pose, gain) {
  if (!gain) return pose;
  const out = { ...pose };
  const base = restPose();
  for (const key of Object.keys(gain)) {
    if (!(key in out)) continue;
    const k = gain[key];
    out[key] = (base[key] ?? 0) + ((out[key] ?? 0) - (base[key] ?? 0)) * k;
  }
  return out;
}

/** Evaluate the authored clip at time t (no idle blend), with the shared overlap pass. */
export function performancePoseAt(id, t, { reduced = false, overlap = true } = {}) {
  const def = getPerformance(id);
  if (!def) return null;
  const out = restPose();
  for (const [channel, keys] of Object.entries(def.tracks)) {
    const v = evaluateTrack(keys, t);
    if (v !== undefined) out[channel] = v;
  }
  if (overlap) applyOverlap(id, def, t, out, reduced);
  return reduced ? applyReducedGain(out, def.reduced.gain) : out;
}

/** The short, low-amplitude alternative used when reduced motion is requested. */
export function performanceDuration(id, reduced = false) {
  const def = getPerformance(id);
  if (!def) return 0;
  return reduced ? def.reduced.duration : def.duration;
}

export function createPerformanceController(hero, id, opts = {}) {
  const def = getPerformance(id);
  if (!def) return null;
  let reduced = !!opts.reducedMotion;
  const onSound = typeof opts.onSound === 'function' ? opts.onSound : null;
  const onFaceCue = typeof opts.onFaceCue === 'function' ? opts.onFaceCue : null;
  const onBeat = typeof opts.onBeat === 'function' ? opts.onBeat : null;
  const onSilence = typeof opts.onSilence === 'function' ? opts.onSilence : null;
  let playing = false;
  let phase = 'idle'; // idle | playing | settle
  let time = 0;
  let idleTime = Number(opts.idleTime) || 0;
  let settleT = 0;
  let settleDur = 0.32;
  let settleFrom = null;
  let soundIndex = 0;
  let faceIndex = 0;
  let beatIndex = -1;
  let pose = idlePoseFor(id, idleTime, reduced);
  const log = [];
  const soundLog = [];
  const faceLog = [];
  let source = '';

  function durationScale() {
    return reduced ? def.reduced.duration / def.duration : 1;
  }

  function fireMarkers(prevT, nextT) {
    const scale = durationScale();
    while (soundIndex < def.sounds.length) {
      const marker = def.sounds[soundIndex];
      if (marker.t * scale > nextT + 1e-9) break;
      soundIndex += 1;
      // a marker that belongs to the first frame or crossed during this step fires once
      const entry = { t: marker.t, at: time, kind: marker.kind, gain: marker.gain ?? 1, id };
      soundLog.push(entry);
      if (onSound) onSound({ ...entry, source });
    }
    while (faceIndex < def.faceCues.length) {
      const marker = def.faceCues[faceIndex];
      if (marker.t * scale > nextT + 1e-9) break;
      faceIndex += 1;
      const entry = { t: marker.t, at: time, cue: marker.cue, id };
      faceLog.push(entry);
      if (onFaceCue) onFaceCue({ ...entry, source });
    }
    if (onBeat) {
      // fire every beat crossed in this frame, in authored order (close beats
      // like Chrome's servo ticks can share a 30 fps frame)
      while (beatIndex + 1 < def.beats.length && def.beats[beatIndex + 1].t * scale <= nextT + 1e-9) {
        beatIndex += 1;
        onBeat({ ...def.beats[beatIndex], id, source });
      }
    }
  }

  function note(entry) {
    log.push(entry);
    if (log.length > 60) log.shift();
  }

  function silence(reason = '') {
    if (onSilence) onSilence({ id, source, reason });
  }

  function begin(src, type, extra = {}) {
    // stop any scheduled tail from the previous act before new cues can fire
    silence(type === 'replay' || type === 'play' ? 'restart' : type);
    playing = true;
    phase = 'playing';
    time = 0;
    settleFrom = null;
    soundIndex = 0;
    faceIndex = 0;
    beatIndex = -1;
    source = src || 'tap';
    note({ type, source, at: Date.now(), ...extra });
  }

  function play(src = 'tap') {
    if (playing) return false; // a second tap never stacks clips or cues
    begin(src, 'play');
    return true;
  }

  /** Replay button: always restarts from zero, cancelling whatever was running. */
  function replay(src = 'replay') {
    const interrupted = playing || phase === 'settle';
    begin(src || 'replay', 'replay', { interrupted });
    return true;
  }

  function cancel(reason = 'cancel') {
    if (!playing) return false;
    playing = false;
    phase = 'settle';
    settleFrom = { ...pose };
    settleT = 0;
    settleDur = 0.16; // quick clean blend after a swipe
    silence('cancel');
    note({ type: 'cancel', reason, at: Math.round(time * 1000) / 1000 });
    return true;
  }

  function finish() {
    playing = false;
    phase = 'settle';
    settleFrom = { ...pose };
    settleT = 0;
    settleDur = reduced ? 0.2 : 0.34;
    note({ type: 'finish', at: Math.round(time * 1000) / 1000 });
  }

  function update(dt = 0, options = {}) {
    if (typeof options.reducedMotion === 'boolean' && options.reducedMotion !== reduced) {
      reduced = options.reducedMotion;
    }
    const step = Math.min(0.1, Math.max(0, Number(dt) || 0));
    if (options.paused) {
      // background: clocks pause, nothing fires, the last pose stays put
      return pose;
    }
    idleTime += step;
    const idle = idlePoseFor(id, idleTime, reduced);
    if (playing) {
      const prevT = time;
      time = Math.min(time + step, reduced ? def.reduced.duration : def.duration);
      const scale = durationScale();
      const clip = performancePoseAt(id, time / scale, { reduced });
      fireMarkers(prevT, time);
      const intro = smooth01(time / 0.10);
      pose = blendChannels(idle, clip, intro);
      if (time >= (reduced ? def.reduced.duration : def.duration) - 1e-9) finish();
    } else if (phase === 'settle' && settleFrom) {
      settleT += step;
      const k = smoother01(settleT / settleDur);
      pose = blendChannels(settleFrom, idle, k);
      if (settleT >= settleDur) {
        phase = 'idle';
        settleFrom = null;
        pose = idle;
      }
    } else {
      phase = 'idle';
      pose = idle;
    }
    if (hero) applyPerformancePose(hero, pose);
    return pose;
  }

    /** Hand the actor back clean: stop voices and restore every bind transform. */
  function handoff(reason = 'handoff') {
    const wasActive = playing || phase === 'settle';
    playing = false;
    phase = 'idle';
    settleFrom = null;
    time = 0;
    silence(reason);
    if (hero) clearPerformancePose(hero);
    pose = restPose();
    note({ type: 'handoff', reason, at: Math.round(idleTime * 1000) / 1000 });
    return wasActive;
  }

  function dispose() {
    handoff('dispose');
  }

  function currentBeat() {
    if (!playing) return null;
    const scale = durationScale();
    let name = null;
    for (const b of def.beats) if (b.t * scale <= time + 1e-9) name = b.name;
    return name;
  }

  function currentStage() {
    if (playing) return actingPhaseAt(id, time / durationScale());
    return phase === 'settle' ? 'settle' : 'idle';
  }

  return {
    id, def,
    play, replay, cancel, update, dispose, handoff,
    isPlaying: () => playing,
    get phase() { return phase; },
    get stage() { return currentStage(); },
    get actingPhase() { return playing ? actingPhaseAt(id, time / durationScale()) : currentStage(); },
    get time() { return time; },
    get duration() { return reduced ? def.reduced.duration : def.duration; },
    get pose() { return pose; },
    get beat() { return currentBeat(); },
    get log() { return log; }
,
    get soundLog() { return soundLog; },
    get faceLog() { return faceLog; },
    get reduced() { return reduced; },
    setReducedMotion(v) { reduced = !!v; },
    idlePose: () => idlePoseFor(id, idleTime, reduced),
  };
}
