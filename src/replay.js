// OUCH REPLAY STUDIO
//
// A run is recorded as the transform of every body that matters, sampled on a
// fixed clock, and played back by writing those transforms straight onto the
// meshes. Nothing is re-simulated: Rapier keeps its one world, the recording is
// just data, and the replay is a free camera pointed at the past.
//
// Why transforms and not inputs: a ragdoll on 800 bodies is not reproducible
// from a launch vector. Sampling cannot drift, cannot desynchronise and does not
// care what the solver did between frames. The cost is memory, which is why
// subjects are registered lazily: a prop that never moves never allocates a
// single frame.
//
// The two halves are deliberately separate. `createReplayRecorder` knows nothing
// about cameras or the DOM; `createReplayStudio` knows nothing about physics.

const HZ = 20;              // samples per second: a ragdoll limb at 20 Hz + slerp is smooth
const MAX_SECONDS = 45;     // a whole turn, however long the flyer keeps going
const MAX_FRAMES = HZ * MAX_SECONDS;
const MAX_SUBJECTS = 300;   // bodies watched per run (keeps worst-case clip under 8 MiB)
const CHUNK_FRAMES = 120;   // storage grows in six-second steps, not all at once
const STRIDE = 7;           // x y z qx qy qz qw
const MOVE_EPS = 0.002;     // metres before a subject counts as moving
const MAX_EVENTS = 900;     // discrete events per run: impacts, breaks, payouts

/**
 * Normalise one quaternion in place, rejecting only a degenerate value.
 * q and -q are the same rotation, so W may be zero or negative.
 */
export function cleanReplayQuaternion(out) {
  const len = Math.hypot(out.qx, out.qy, out.qz, out.qw);
  if (!Number.isFinite(len) || len < 1e-6) {
    out.qx = 0;
    out.qy = 0;
    out.qz = 0;
    out.qw = 1;
    return out;
  }
  if (Math.abs(len - 1) > 1e-6) {
    out.qx /= len;
    out.qy /= len;
    out.qz /= len;
    out.qw /= len;
  }
  return out;
}

/** Shortest-arc normalised linear interpolation between two rotations. */
export function nlerpReplayQuaternion(a, b, k, out) {
  const dot = a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw;
  const s = dot < 0 ? -1 : 1;
  const x = a.qx + (b.qx * s - a.qx) * k;
  const y = a.qy + (b.qy * s - a.qy) * k;
  const z = a.qz + (b.qz * s - a.qz) * k;
  const w = a.qw + (b.qw * s - a.qw) * k;
  const len = Math.hypot(x, y, z, w) || 1;
  out.qx = x / len;
  out.qy = y / len;
  out.qz = z / len;
  out.qw = w / len;
  return out;
}

/* ------------------------------------------------------------------ recorder */

export function createReplayRecorder() {
  let clip = null;
  let acc = 0;
  let full = false;
  let probeFn = null;

  function moved(init, now) {
    const dx = now.t.x - init[0];
    const dy = now.t.y - init[1];
    const dz = now.t.z - init[2];
    if (dx * dx + dy * dy + dz * dz > MOVE_EPS * MOVE_EPS) return true;
    // a slow spin in place moves no position at all: the quaternion is the tell
    const dot =
      now.r.x * init[3] + now.r.y * init[4] + now.r.z * init[5] + now.r.w * init[6];
    return Math.abs(dot) < 0.99995;
  }

  /**
   * Make room for one more sample without paying for the whole clip up front:
   * a subject that moves for two seconds holds two seconds of frames, and a
   * long run grows its arrays as it goes.
   */
  function ensure(s, frames) {
    if (s.data && s.data.length >= frames * STRIDE) return;
    const had = s.data ? s.data.length / STRIDE : 0;
    const next = Math.min(MAX_FRAMES, Math.max(CHUNK_FRAMES, had * 2, frames));
    const data = new Float32Array(next * STRIDE);
    const vis = new Uint8Array(next);
    if (s.data) {
      data.set(s.data);
      vis.set(s.vis);
    }
    s.data = data;
    s.vis = vis;
  }

  function write7(data, i, x, y, z, qx, qy, qz, qw) {
    const o = i * STRIDE;
    data[o] = x;
    data[o + 1] = y;
    data[o + 2] = z;
    data[o + 3] = qx;
    data[o + 4] = qy;
    data[o + 5] = qz;
    data[o + 6] = qw;
  }

  function visibleOf(s) {
    try {
      return s.getVisible ? s.getVisible() !== false : s.mesh.visible !== false;
    } catch (e) {
      return true;
    }
  }

  function setVisibleOf(s, v) {
    try {
      if (s.setVisible) s.setVisible(v);
      else s.mesh.visible = v;
    } catch (e) { /* visibility must never break playback */ }
  }

  return {
    /** Start a clip. Anything seen before this call is forgotten. */
    begin(meta = {}) {
      clip = {
        meta,
        frames: 0,
        subjects: [],
        focus: null,
        live: 0,
        duration: 0,
        // the run's own timeline, one value per sample: the score it had
        // reached, the combo it was holding, and the flyer's velocity. The
        // transforms say where everything was; these say what it meant.
        score: new Int32Array(MAX_FRAMES),
        mult: new Uint8Array(MAX_FRAMES),
        vel: new Float32Array(MAX_FRAMES * 3),
        // the simulated moment each sample was taken. The step is a fixed 20 Hz
        // and this is what keeps it honest: when a frame takes so long the loop
        // only renders once in 0.4 s, the samples are further apart and the
        // clip still plays back over the run's real length instead of being
        // silently sped up or slowed down.
        times: new Float32Array(MAX_FRAMES),
        t0: 0,
        clock: 0,
        // discrete happenings, stamped to the sample they landed on
        events: [],
        dropped: 0,
      };
      acc = 0;
      full = false;
      probeFn = null;
      return clip;
    },

    /**
     * Supply the run's scalar channels: called on every sample. Keeping it a
     * callback means the recorder still knows nothing about the game.
     */
    probe(fn) {
      probeFn = typeof fn === 'function' ? fn : null;
    },

    /**
     * Stamp one discrete event to the current sample. Anything the replay has to
     * put back on screen — an impact, a break, a payout — is recorded here at the
     * moment it happened, so playback shows the run's events rather than
     * inventing new ones. Returns false once the run's event budget is spent.
     */
    event(type, data = {}) {
      if (!clip || !type) return false;
      if (clip.events.length >= MAX_EVENTS) {
        clip.dropped += 1;
        return false;
      }
      clip.events.push({ f: clip.frames, t: clip.clock, type, ...data });
      return true;
    },

    get clip() {
      return clip;
    },

    /**
     * Watch a body-driven mesh. `readBody()` returns `{ t, r }` — a Rapier
     * translation and rotation — so the recorder never touches the physics
     * libraries itself. Returns the subject, or null once the watch list is full.
     */
    watch(
      kind,
      mesh,
      readBody,
      { focus = false, apply = null, finish = null, restore = null, getVisible = null, setVisible = null } = {}
    ) {
      if (!clip || full || !mesh) return null;
      if (clip.subjects.length >= MAX_SUBJECTS) {
        full = true;
        return null;
      }
      let now;
      try {
        now = readBody();
      } catch (e) {
        return null;
      }
      if (!now || !now.t || !now.r) return null;
      const subject = {
        kind,
        mesh,
        read: readBody,
        data: null,
        vis: null,
        live: false,
        init: [now.t.x, now.t.y, now.t.z, now.r.x, now.r.y, now.r.z, now.r.w],
        // Optional pose adapter: lets the studio drive skeleton bones (or any
        // other visual target) instead of writing the mesh's own transform.
        apply: typeof apply === 'function' ? apply : null,
        finish: typeof finish === 'function' ? finish : null,
        restore: typeof restore === 'function' ? restore : null,
        getVisible: typeof getVisible === 'function' ? getVisible : null,
        setVisible: typeof setVisible === 'function' ? setVisible : null,
      };
      clip.subjects.push(subject);
      if (focus && !clip.focus) clip.focus = subject;
      return subject;
    },

    /** The subject the free camera looks at by default (the flyer's pelvis). */
    setFocus(subject) {
      if (clip && subject) clip.focus = subject;
    },

    /**
     * Call once a frame with the time the simulation advanced. Fills the clip at
     * a fixed 20 Hz whatever the frame rate, and stamps each sample with the
     * moment it belongs to.
     */
    sample(dt, now = null) {
      if (!clip || clip.frames >= MAX_FRAMES) return;
      const step = 1 / HZ;
      acc += dt;
      if (acc < step) return;
      // a stalled frame (a fold, a GC pause) must not burst a dozen samples and
      // push the rest of the run out of the window
      acc = Math.min(acc - step, step * 3);

      const f = clip.frames;
      if (now != null) {
        if (f === 0) clip.t0 = now;
        clip.times[f] = Math.max(clip.clock, now - clip.t0);
        clip.clock = clip.times[f];
      } else {
        clip.times[f] = f / HZ;
        clip.clock = clip.times[f];
      }
      for (const s of clip.subjects) {
        let now;
        try {
          now = s.read();
        } catch (e) {
          continue;
        }
        if (!s.live) {
          if (!moved(s.init, now)) continue;
          s.live = true;
          // a body that only starts moving at sample 300 still needs room for the
          // 300 frames it stood still through, so the buffer is sized first and
          // backfilled after
          ensure(s, f + 1);
          // a body that only started moving at sample 40 was standing still
          // before that: its start pose is the truth for those frames
          for (let i = 0; i < f; i += 1) {
            write7(s.data, i, s.init[0], s.init[1], s.init[2], s.init[3], s.init[4], s.init[5], s.init[6]);
            s.vis[i] = visibleOf(s) ? 1 : 0;
          }
          clip.live += 1;
        }
        ensure(s, f + 1);
        write7(s.data, f, now.t.x, now.t.y, now.t.z, now.r.x, now.r.y, now.r.z, now.r.w);
        s.vis[f] = visibleOf(s) ? 1 : 0;
      }
      if (probeFn) {
        let p = null;
        try {
          p = probeFn();
        } catch (e) {
          p = null;
        }
        if (p) {
          clip.score[f] = Math.round(p.score || 0);
          clip.mult[f] = Math.min(255, Math.max(0, Math.round(p.mult || 0)));
          clip.vel[f * 3] = p.vx || 0;
          clip.vel[f * 3 + 1] = p.vy || 0;
          clip.vel[f * 3 + 2] = p.vz || 0;
        }
      }
      clip.frames = f + 1;
    },

    /** Close the clip. Returns null when nothing moved, which is not worth a replay. */
    finish() {
      if (!clip) return null;
      const out = clip;
      clip = null;
      out.duration = Math.max(0, out.clock || (out.frames - 1) / HZ);
      let bytes = MAX_FRAMES * (4 + 1 + 12) + out.events.length * 96;
      for (const s of out.subjects) {
        if (s.data) bytes += s.data.byteLength + s.vis.byteLength;
      }
      out.bytes = bytes;
      out.scoreTotal = out.score[Math.max(0, out.frames - 1)] || 0;
      out.at = Date.now();
      if (out.frames < 3 || !out.live) return null;
      return out;
    },

    abort() {
      clip = null;
    },

    /** Dev-only: the pose written by the most recent sample, straight from the
     *  bodies it was read from. Playback of that same moment must reproduce it. */
    lastPose() {
      if (!clip || !clip.frames) return null;
      const f = clip.frames - 1;
      const rows = [];
      for (const s of clip.subjects) {
        if (!s.live) continue;
        const o = f * STRIDE;
        rows.push([s.kind, +s.data[o].toFixed(3), +s.data[o + 1].toFixed(3), +s.data[o + 2].toFixed(3)]);
        if (rows.length >= 12) break;
      }
      return { frame: f, t: +(clip.times[f] || 0).toFixed(3), live: clip.live, rows };
    },

    /**
     * The run still in progress, cut at its most recent sample. A read-only
     * view: the recording the live run is still filling carries on untouched,
     * so watching this cannot cost the run a frame.
     */
    current() {
      if (!clip || !clip.frames) return null;
      const f = clip.frames - 1;
      const duration = Math.max(0, clip.times[f] || 0);
      if (f < 2 || duration < 0.35 || !clip.live) return null;
      return { ...clip, duration, scoreTotal: clip.score[f] || 0 };
    },

    stats() {
      if (!clip) return { frames: 0, subjects: 0, live: 0, events: 0, dropped: 0 };
      return {
        frames: clip.frames,
        subjects: clip.subjects.length,
        live: clip.live,
        events: clip.events.length,
        dropped: clip.dropped,
        score: clip.score[Math.max(0, clip.frames - 1)] || 0,
      };
    },
  };
}

/* --------------------------------------------------------------- best moment */

/*
 * Phase 12: one short, honest window into the clip the studio already holds.
 * Nothing here records, re-simulates or rewrites anything: the selector reads
 * the same transforms, velocity channel and timestamped events the full replay
 * plays back. A short view is the full clip started at `start` and stopped at
 * `end`, so at any shared time the two agree by construction.
 */

export const BEST_MOMENT = Object.freeze({
  before: 1.2,          // lead in before the chosen event
  after: 1.8,           // lead out after the consequence
  minClip: 2.0,         // less recorded history than this and the control stays hidden
  spendWindow: 2.4,     // a spend can lead to its fresh impact within this window
  reboundWindow: 3.2,   // a rebound can lead to its next impact within this window
  rideWindow: 3.2,      // a ride exit can lead to its landing within this window
  propWindow: 1.8,      // a moving prop hit can lead to a follow-up within this window
  mergeGap: 0.08,       // duplicate logs of one contact
  freshGap: 0.7,        // repeated resting contacts on the same thing
  minSpeed: 2.0,
  minLandingSpeed: 5.0,
});

/** The sample the playhead is between, read from the clip's own timestamps. */
export function replayFrameAt(clip, t) {
  if (!clip || !clip.frames) return 0;
  const n = clip.frames;
  const times = clip.times;
  if (!times || !times.length || times[n - 1] <= 0) {
    return Math.max(0, Math.min(n - 1, Math.floor(t * HZ)));
  }
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Interpolated recorded pose of one watched subject at clip time `t`. */
export function replayPoseAt(clip, subject, t, out = {}) {
  out.px = 0;
  out.py = 0;
  out.pz = 0;
  out.qx = 0;
  out.qy = 0;
  out.qz = 0;
  out.qw = 1;
  if (!clip || !subject || !subject.live || !subject.data) return out;
  const i0 = replayFrameAt(clip, t);
  const i1 = Math.min(clip.frames - 1, i0 + 1);
  const t0 = clip.times ? clip.times[i0] : i0 / HZ;
  const t1 = clip.times ? clip.times[i1] : i1 / HZ;
  const span = t1 - t0;
  const k = span > 1e-5 ? Math.max(0, Math.min(1, (t - t0) / span)) : 0;
  const o0 = i0 * STRIDE;
  const o1 = i1 * STRIDE;
  const d = subject.data;
  const a = { qx: d[o0 + 3], qy: d[o0 + 4], qz: d[o0 + 5], qw: d[o0 + 6] };
  const b = { qx: d[o1 + 3], qy: d[o1 + 4], qz: d[o1 + 5], qw: d[o1 + 6] };
  out.px = d[o0] + (d[o1] - d[o0]) * k;
  out.py = d[o0 + 1] + (d[o1 + 1] - d[o0 + 1]) * k;
  out.pz = d[o0 + 2] + (d[o1 + 2] - d[o0 + 2]) * k;
  nlerpReplayQuaternion(a, b, k, out);
  cleanReplayQuaternion(out);
  return out;
}

function bestEventTime(ev) {
  if (!ev) return NaN;
  if (typeof ev.t === 'number') return ev.t;
  if (typeof ev.f === 'number') return ev.f / HZ;
  return NaN;
}

/** Every recorded event inside a short view, in the same order and with the same timestamps. */
export function eventsInBestWindow(clip, start, end) {
  const list = (clip && clip.events) || [];
  const from = Number.isFinite(start) ? start : 0;
  const to = Number.isFinite(end) ? end : (clip ? clip.duration : 0);
  return list.filter((ev) => {
    const t = bestEventTime(ev);
    return Number.isFinite(t) && t >= from - 1e-6 && t <= to + 1e-6;
  });
}

function wrapPi(v) {
  let a = v;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function bestFocusPos(clip, t) {
  const s = clip && clip.focus;
  if (!s || !s.live) return null;
  const p = replayPoseAt(clip, s, Math.max(0, Math.min(clip.duration, t)));
  return { x: p.px, y: p.py, z: p.pz };
}

function bestEventPos(ev) {
  if (ev && Number.isFinite(ev.x) && Number.isFinite(ev.y) && Number.isFinite(ev.z)) {
    return { x: ev.x, y: ev.y, z: ev.z };
  }
  return null;
}

/** A noteImpact record. Its `type` field is the prop surface or type, never 'hit'. */
function isImpactRecord(ev) {
  return !!(ev && typeof ev.kind === 'string' && typeof ev.speed === 'number' && Number.isFinite(ev.x));
}

const BEST_CATS = new Set([
  'prop', 'vehicle', 'npc', 'critter', 'landing', 'water', 'chain', 'blast', 'glass', 'destroy', 'biker', 'dragon',
]);

function bestImpactCat(ev) {
  if (!ev || !ev.type) return '';
  if (isImpactRecord(ev)) {
    if (ev.kind === 'landing') {
      return ev.surface === 'water' || ev.type === 'water' || ev.name === 'WATER' ? 'water' : 'landing';
    }
    if (BEST_CATS.has(ev.kind)) return ev.kind;
    return 'prop';
  }
  if (ev.type === 'splash') return 'water';
  if (ev.type === 'glass') return 'glass';
  if (ev.type === 'chain') return 'chain';
  if (ev.type === 'blast') return 'blast';
  if (ev.type === 'biker') return 'biker';
  if (ev.type === 'dragon') return 'dragon';
  if (ev.type === 'npc') return 'npc';
  return '';
}

/**
 * A destroyed prop is recorded as `{type: prop.type, points, x, y, z}` because
 * its payload's `type` replaces the event name. Recognise it by that shape.
 */
function isDestroyRecord(ev) {
  if (!ev || typeof ev.type !== 'string' || !ev.type) return false;
  if (BEST_CATS.has(ev.type) || ev.type === 'fx' || ev.type === 'floater' || ev.type === 'notice') return false;
  if (ev.kind !== undefined || ev.speed !== undefined || ev.fn !== undefined || ev.text !== undefined) return false;
  if (ev.gesture !== undefined || ev.tone !== undefined || ev.mult !== undefined || ev.lane !== undefined) return false;
  if (ev.label !== undefined || ev.id !== undefined || ev.rank !== undefined || ev.strength !== undefined) return false;
  if (ev.shards !== undefined || ev.scale !== undefined) return false;
  return typeof ev.points === 'number' && Number.isFinite(ev.x) && Number.isFinite(ev.y) && Number.isFinite(ev.z);
}

/**
 * Real impacts only: cosmetic particles, score floaters and notices never count.
 * Repeated logs of one contact are merged and repeated resting contacts on the
 * same thing are dropped before any sequence is considered.
 */
export function collectReplayImpacts(clip) {
  const out = [];
  const list = (clip && clip.events) || [];
  for (let i = 0; i < list.length; i += 1) {
    const ev = list[i];
    if (!ev || !ev.type) continue;
    const t = bestEventTime(ev);
    if (!Number.isFinite(t) || t < 0) continue;
    if (t > clip.duration + 0.01) continue;
    let cat = bestImpactCat(ev);
    let src = ev;
    if (!cat && isDestroyRecord(ev)) {
      cat = 'destroy';
      src = ev;
    }
    if (!cat) continue;
    let speed = typeof src.speed === 'number' ? src.speed : 0;
    if (cat === 'water' && !speed) {
      speed = typeof src.size === 'number' ? 4 + src.size * 2 : 6;
    } else if (!speed) {
      speed = cat === 'blast' || cat === 'destroy' || cat === 'glass' || cat === 'chain' ? 4 : 2;
    }
    // resting contacts and tiny touches are not fresh impacts
    if (cat === 'landing' || cat === 'water') {
      const strong = isImpactRecord(src)
        ? src.speed >= BEST_MOMENT.minLandingSpeed || (Number(src.dmg) || 0) >= 8 || (src.surface === 'water' && src.speed >= BEST_MOMENT.minLandingSpeed)
        : true;
      const splashOk = src.type === 'splash' && (typeof src.size === 'number' ? src.size >= 0.8 : true);
      if (!strong && !splashOk) continue;
    } else if (isImpactRecord(src) && speed < BEST_MOMENT.minSpeed && !(src.points > 0) && src.destroyed !== true) {
      continue;
    }
    out.push({
      index: i,
      t,
      cat,
      ev: src,
      type: src.type || '',
      name: src.name || src.label || '',
      kind: src.kind || '',
      id: src.id || '',
      speed: +Math.min(60, speed).toFixed(2),
      points: Math.max(0, Math.round(Number(src.points) || 0)),
      dmg: Math.max(0, Math.round(Number(src.dmg) || 0)),
      destroyed: src.destroyed === true || cat === 'destroy',
      x: src.x,
      y: src.y,
      z: src.z,
      hasPos: Number.isFinite(src.x) && Number.isFinite(src.y) && Number.isFinite(src.z),
    });
  }
  if (out.length < 2) return out;
  out.sort((p, q) => p.t - q.t || p.index - q.index);
  // one contact logged twice (hit + splash, hit + destroy, two parts on the
  // same prop): merge only related records at the same place, never two
  // different props that a fast chain knocked over a few frames apart
  const sameContact = (p, q) => {
    if (p.cat === 'water' && q.cat === 'water') return true;
    if (p.hasPos && q.hasPos) {
      const dist = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
      if (dist > 0.7) return false;
    }
    return p.cat === q.cat || (p.type && p.type === q.type) || (p.name && p.name === q.name);
  };
  const merged = [];
  for (const im of out) {
    const last = merged[merged.length - 1];
    if (last && im.t - last.t <= BEST_MOMENT.mergeGap && sameContact(last, im)) {
      const a = last.points + last.dmg + last.speed * 3;
      const b = im.points + im.dmg + im.speed * 3;
      if (b > a) merged[merged.length - 1] = im;
      continue;
    }
    merged.push(im);
  }
  // repeated resting contacts on the same thing are one contact, not a chain
  const fresh = [];
  const seen = new Map();
  for (const im of merged) {
    const sig = `${im.cat}:${im.type || im.name || ''}`;
    const lastT = seen.get(sig);
    // every contact resets the clock, so a body rattling on one prop never
    // becomes a chain of fresh impacts
    seen.set(sig, im.t);
    if (lastT !== undefined && im.t - lastT < BEST_MOMENT.freshGap) continue;
    fresh.push(im);
  }
  return fresh;
}

function bestIsSpend(ev) {
  if (!ev || !ev.type) return false;
  if (ev.type === 'spend') return true;
  return ev.type === 'floater' && ev.kind === 'spend' && /ouch/i.test(String(ev.text || ''));
}

function bestVelAt(clip, t) {
  if (!clip || !clip.vel || !clip.vel.length) return null;
  const f = replayFrameAt(clip, t);
  const o = f * 3;
  if (o + 2 >= clip.vel.length) return null;
  return { x: clip.vel[o], y: clip.vel[o + 1], z: clip.vel[o + 2] };
}

/** How much the flyer's recorded velocity changes across an event. */
function bestJolt(clip, t) {
  const before = bestVelAt(clip, Math.max(0, t - 0.08));
  const after = bestVelAt(clip, Math.min(clip.duration, t + 0.26));
  if (!before || !after) return 0;
  return Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);
}

/** Was a watched moving prop near the contact? Read straight from the transform buffer. */
function bestPropMovedNear(clip, im) {
  if (!im.hasPos) return false;
  const dur = clip.duration;
  const i0 = replayFrameAt(clip, Math.max(0, im.t - 0.8));
  const i1 = replayFrameAt(clip, Math.min(dur, im.t + 0.8));
  if (i1 <= i0) return false;
  for (const s of clip.subjects || []) {
    if (!s || !s.live || (s.kind !== 'prop' && s.kind !== 'npc') || !s.data) continue;
    const o0 = i0 * STRIDE;
    const o1 = i1 * STRIDE;
    const moved = Math.hypot(s.data[o1] - s.data[o0], s.data[o1 + 1] - s.data[o0 + 1], s.data[o1 + 2] - s.data[o0 + 2]);
    if (moved < 0.2) continue;
    const d0 = Math.hypot(s.data[o0] - im.x, s.data[o0 + 2] - im.z);
    const d1 = Math.hypot(s.data[o1] - im.x, s.data[o1 + 2] - im.z);
    if (Math.min(d0, d1) <= 4.2) return true;
  }
  return false;
}

/** A large hit that can stand alone when nothing earlier in the list happened. */
function bestIsLarge(im) {
  if (im.cat === 'blast') return true;
  if (im.destroyed && im.points >= 120) return true;
  if (im.points >= 250) return true;
  if (im.dmg >= 20) return true;
  return im.speed >= 9;
}

function bestEventRef(ev) {
  if (!ev) return null;
  return {
    type: ev.type || '',
    id: ev.id || '',
    kind: ev.kind || '',
    t: +bestEventTime(ev).toFixed(3),
  };
}

function bestClip(anchorT, consequenceT, duration) {
  const a = Math.max(0, Math.min(duration, anchorT));
  const c = Math.max(a, Math.min(duration, consequenceT));
  const start = Math.max(0, Math.min(duration, a - BEST_MOMENT.before));
  const end = Math.max(start, Math.min(duration, c + BEST_MOMENT.after));
  return { start: +start.toFixed(3), end: +end.toFixed(3) };
}

/**
 * Pick one short sequence from the recorded clip, or null when the clip has no
 * appropriate moment. Priority: a deliberate OUCH spend that led to a fresh
 * impact, then a missed ride that became a second launch, then a coaster exit
 * carried by a moving car, then a moving prop that changed the outcome. A
 * large isolated impact is the fallback.
 */
export function findBestMoment(clip) {
  if (!clip || !(clip.duration >= BEST_MOMENT.minClip) || !(clip.frames >= 4)) return null;
  const duration = clip.duration;
  const list = clip.events || [];
  const impacts = collectReplayImpacts(clip);
  const candidates = [];
  const push = (c) => {
    if (!c || !(c.anchorT >= 0)) return;
    if (!(c.consequenceT >= c.anchorT)) return;
    const win = bestClip(c.anchorT, c.consequenceT, duration);
    if (!(win.end - win.start > 0.05)) return;
    candidates.push({ ...c, ...win });
  };
  const impactAt = (im) => (im.hasPos ? { x: im.x, y: im.y, z: im.z } : bestFocusPos(clip, im.t));

  // 1. a deliberate OUCH spend followed by a fresh impact
  for (let i = 0; i < list.length; i += 1) {
    const ev = list[i];
    if (!bestIsSpend(ev)) continue;
    const t = bestEventTime(ev);
    if (!Number.isFinite(t)) continue;
    let bestHit = null;
    for (const im of impacts) {
      if (im.t > t + BEST_MOMENT.spendWindow) break;
      // events are stamped to a 20 Hz sample, so a spend and the hit it caused
      // can share one timestamp; accept the hit only if it was logged after
      if (im.t < t - 0.001) continue;
      if (im.t <= t + 0.04 && im.index < i) continue;
      const moved = bestPropMovedNear(clip, im);
      const score = 100 + Math.min(20, im.speed) + (im.points > 0 ? 4 : 0) + (moved ? 6 : 0);
      if (!bestHit || score > bestHit.score) bestHit = { im, score, index: im.index };
    }
    if (!bestHit) continue;
    push({
      id: 'spend-impact',
      anchorT: t,
      consequenceT: bestHit.im.t,
      cause: impactAt(bestHit.im),
      score: bestHit.score,
      anchor: bestEventRef(ev),
      consequence: bestEventRef(bestHit.im.ev),
    });
  }

  // 2. a missed ride that became a second launch (the sprung scale rebound)
  for (const ev of list) {
    if (!ev || ev.type !== 'rebound') continue;
    const t = bestEventTime(ev);
    if (!Number.isFinite(t)) continue;
    const next = impacts.find((im) => im.t > t + 0.08 && im.t <= t + BEST_MOMENT.reboundWindow);
    const consequenceT = next ? next.t : Math.min(duration, t + 0.5);
    let cause = bestEventPos(ev);
    if (!cause) {
      const before = impacts.filter((im) => im.t <= t + 0.04 && im.t >= t - 0.4 && im.t >= 0);
      if (before.length) cause = impactAt(before[before.length - 1]);
    }
    if (!cause) cause = bestFocusPos(clip, t);
    push({
      id: 'rebound',
      anchorT: t,
      consequenceT,
      cause,
      score: 90 + Math.min(10, Number(ev.hSpeed) || 0),
      anchor: bestEventRef(ev),
      consequence: next ? bestEventRef(next.ev) : null,
    });
  }

  // 3. a coaster exit: the moving car carried the flyer and let it go
  for (const ev of list) {
    if (!ev || ev.type !== 'seat' || ev.id !== 'ride-exit') continue;
    const t = bestEventTime(ev);
    if (!Number.isFinite(t)) continue;
    const next = impacts.find((im) => im.t > t + 0.08 && im.t <= t + BEST_MOMENT.rideWindow);
    const consequenceT = next ? next.t : Math.min(duration, t + 0.5);
    push({
      id: 'ride-exit',
      anchorT: t,
      consequenceT,
      cause: bestEventPos(ev) || bestFocusPos(clip, t),
      score: 88 + (next ? 4 : 0),
      anchor: bestEventRef(ev),
      consequence: next ? bestEventRef(next.ev) : null,
    });
  }

  // 4. a moving prop that changed the outcome
  for (let k = 0; k < impacts.length; k += 1) {
    const im = impacts[k];
    if (im.cat === 'landing' || im.cat === 'water') continue;
    const follow = impacts.slice(k + 1).find((o) => o.t > im.t + 0.05 && o.t <= im.t + BEST_MOMENT.propWindow
      && !(o.cat === im.cat && (o.type || o.name) === (im.type || im.name)));
    const moved = bestPropMovedNear(clip, im);
    const jolt = bestJolt(clip, im.t);
    const bigCat = im.cat === 'chain' || im.cat === 'destroy' || im.cat === 'glass' || im.cat === 'blast' || im.cat === 'vehicle';
    const changed = moved || !!follow || jolt >= 2.5 || bigCat;
    if (!changed) continue;
    const consequenceT = follow ? follow.t : im.t;
    push({
      id: 'moving-prop',
      anchorT: im.t,
      consequenceT,
      cause: impactAt(im),
      score: 82 + Math.min(14, im.speed) + (moved ? 5 : 0) + (follow ? 4 : 0) + (bigCat ? 3 : 0),
      anchor: bestEventRef(im.ev),
      consequence: follow ? bestEventRef(follow.ev) : null,
    });
  }

  // 5. fallback: a large isolated impact
  for (const im of impacts) {
    if (!bestIsLarge(im)) continue;
    push({
      id: 'big-impact',
      anchorT: im.t,
      consequenceT: im.t,
      cause: impactAt(im),
      score: 50 + Math.min(20, im.speed) + Math.min(12, im.points / 40) + Math.min(8, im.dmg / 3),
      anchor: bestEventRef(im.ev),
      consequence: bestEventRef(im.ev),
    });
  }

  if (!candidates.length) return null;
  candidates.sort((p, q) => q.score - p.score || p.anchorT - q.anchorT || p.id.localeCompare(q.id));
  const best = candidates[0];
  return {
    id: best.id,
    start: best.start,
    end: best.end,
    anchorT: +Number(best.anchorT).toFixed(3),
    consequenceT: +Number(best.consequenceT).toFixed(3),
    cause: best.cause ? { x: +best.cause.x.toFixed(2), y: +best.cause.y.toFixed(2), z: +best.cause.z.toFixed(2) } : null,
    score: +Number(best.score).toFixed(2),
    anchor: best.anchor,
    consequence: best.consequence,
  };
}

/**
 * A readable three-quarter view of the chosen moment: 45 degrees off the
 * recorded direction of travel, looking at the flyer and the cause together.
 * Candidates nearest the current camera angle are tried first. If every one is
 * blocked, null is returned and the studio keeps the captured view.
 */
export function bestMomentView(clip, moment, currentYaw = 0, viewClear = null) {
  if (!clip || !moment) return null;
  const dur = Math.max(0.001, clip.duration || 0);
  const t = Math.max(0, Math.min(dur, moment.consequenceT || 0));
  const ta = Math.max(0, Math.min(dur, moment.anchorT || 0));
  const flyer = bestFocusPos(clip, t) || bestFocusPos(clip, ta);
  if (!flyer) return null;
  const cause = moment.cause && Number.isFinite(moment.cause.x)
    ? { x: moment.cause.x, y: moment.cause.y, z: moment.cause.z }
    : (bestFocusPos(clip, ta) || { ...flyer });
  const sep = Math.hypot(cause.x - flyer.x, cause.y - flyer.y, cause.z - flyer.z);
  const pivot = {
    x: flyer.x * 0.56 + cause.x * 0.44,
    y: flyer.y * 0.58 + cause.y * 0.42 + 0.25,
    z: flyer.z * 0.56 + cause.z * 0.44,
  };
  const dist = Math.max(4.6, Math.min(12, 4.6 + sep * 0.85));
  const pitch = 0.42;
  let travel = null;
  const v = bestVelAt(clip, t);
  if (v && Math.hypot(v.x, v.z) > 1.2) travel = Math.atan2(v.z, v.x);
  if (travel == null) {
    const p0 = bestFocusPos(clip, Math.max(0, ta - 0.3));
    const p1 = bestFocusPos(clip, Math.min(dur, ta + 0.3));
    if (p0 && p1 && Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.35) {
      travel = Math.atan2(p1.z - p0.z, p1.x - p0.x);
    }
  }
  if (travel == null) travel = Number.isFinite(currentYaw) ? currentYaw : 0;
  const offsets = [0.785, -0.785, 1.15, -1.15, 0.45, -0.45];
  const cands = offsets.map((off, i) => ({ yaw: travel + off, off, i }));
  cands.sort((p, q) => Math.abs(wrapPi(p.yaw - currentYaw)) - Math.abs(wrapPi(q.yaw - currentYaw)) || p.i - q.i);
  const cp = Math.cos(pitch);
  for (const c of cands) {
    const pos = {
      x: pivot.x - Math.cos(c.yaw) * dist * cp,
      y: Math.max(0.7, pivot.y + Math.sin(pitch) * dist),
      z: pivot.z - Math.sin(c.yaw) * dist * cp,
    };
    if (typeof viewClear === 'function') {
      let clear = true;
      try {
        clear = viewClear(pos, { x: flyer.x, y: flyer.y + 0.25, z: flyer.z }) !== false
          && viewClear(pos, { x: cause.x, y: cause.y + 0.25, z: cause.z }) !== false
          && viewClear(pos, { x: pivot.x, y: pivot.y, z: pivot.z }) !== false;
      } catch (e) {
        clear = false;
      }
      if (!clear) continue;
    }
    return {
      yaw: wrapPi(c.yaw),
      pitch,
      dist,
      target: pivot,
      flyer: { ...flyer },
      cause: { ...cause },
      offset: c.off,
    };
  }
  return null;
}

/** Replay gag voices only at normal speed, and never stacked on each other. */
export const REPLAY_VOICE_GAP_MS = 700;
export function replayVoiceAllowed({ speed = 1, gapMs = Infinity, scrubbing = false } = {}) {
  if (scrubbing) return false;
  if (Math.abs(speed - 1) > 1e-6) return false;
  return gapMs >= REPLAY_VOICE_GAP_MS;
}

/* -------------------------------------------------------------------- studio */

/*
 * Camera modes. Each one is a function of the recording, never of the camera
 * that came before it, so switching modes at any moment is well defined: the
 * rig eases from wherever it is to where the new mode wants it.
 */
const MODES = {
  // behind the flyer, looking where it is going
  follow: { pitch: 0.2, dist: 9.5, offset: 0 },
  // across the street, the action crossing frame left to right
  side: { pitch: 0.1, dist: 9, offset: Math.PI / 2 },
  // ahead of the flyer, watching it come at the lens
  front: { pitch: 0.14, dist: 8.5, offset: Math.PI },
  // straight down over the street
  top: { pitch: 1.24, dist: 16, offset: 0 },
};

/* The director's shot list: a fresh angle every few seconds, glided into. */
const CINEMA_SHOTS = [
  { yawOff: 0, pitch: 0.24, dist: 10.5 },
  { yawOff: Math.PI * 0.5, pitch: 0.08, dist: 8 },
  { yawOff: Math.PI * 0.75, pitch: -0.08, dist: 6.2 },
  { yawOff: -Math.PI / 3, pitch: 0.9, dist: 14 },
  { yawOff: Math.PI, pitch: 0.16, dist: 7.5 },
  { yawOff: Math.PI * 0.32, pitch: 0.4, dist: 11 },
];
const CINEMA_SHOT_SECONDS = 3.2;

const REPLAY_FOV = 55;
const MIN_DIST = 2.2;
const MAX_DIST = 42;

function fmtTime(v) {
  const s = Math.max(0, v);
  return `${s.toFixed(1)}s`;
}

/** The transport clock: m:ss.t, so a long take still reads at a glance. */
function fmtClock(v) {
  const s = Math.max(0, v);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest < 10 ? '0' : ''}${rest.toFixed(1)}`;
}

/**
 * The Replay Studio screen: transport, speed, camera presets, free-fly gestures
 * and video capture. It drives the camera and the meshes directly and never
 * asks the game to step, so a replay cannot disturb a run.
 */
export function createReplayStudio({ camera, canvas, host = document.body, onExit = null, onPick = null, onSeek = null, viewClear = null, limits = null }) {
  const root = document.createElement('div');
  root.className = 'rp';
  root.hidden = true;
  root.innerHTML = `
    <div class="rp-stage" data-rp="stage"></div>
    <div class="rp-stick" data-rp="stick" hidden>
      <span class="rp-stick-knob" data-rp="knob"></span>
      <span class="rp-stick-label">MOVE</span>
    </div>
    <div class="rp-lift" data-rp="lift" hidden>
      <button class="rp-lift-btn" type="button" data-rp="rise" aria-label="Rise camera">&#9650;</button>
      <button class="rp-lift-btn" type="button" data-rp="sink" aria-label="Lower camera">&#9660;</button>
    </div>
    <div class="rp-turn" data-rp="turn" hidden>
      <button class="rp-turn-btn" type="button" data-rp="turnL" aria-label="Turn the camera left">&#9664;</button>
      <button class="rp-turn-btn" type="button" data-rp="turnR" aria-label="Turn the camera right">&#9654;</button>
      <span class="rp-turn-label">TURN</span>
    </div>
    <header class="rp-head">
      <div class="rp-brand">
        <span class="rp-dot" aria-hidden="true"></span>
        <b>REPLAY STUDIO</b>
        <span class="rp-meta" data-rp="meta">LAUNCH 1</span>
        <span class="rp-score" data-rp="score">0</span>
      </div>
      <div class="rp-head-tools">
        <button class="rp-x rp-more" type="button" data-rp="more" aria-label="More replay options">⋯</button>
        <button class="rp-x" type="button" data-rp="close" aria-label="Exit replay">✕</button>
      </div>
    </header>

    <div class="rp-hint" data-rp="hint">DRAG ORBIT · PINCH ZOOM · 2 FINGERS PAN · TAP TO MOVE THERE</div>

    <div class="rp-bar">
      <div class="rp-moments" data-rp="moments" role="group" aria-label="Key moments"></div>
      <div class="rp-seekrow">
        <span class="rp-clock" data-rp="cur">0:00.0</span>
        <div class="rp-track">
          <div class="rp-marks" data-rp="marks" aria-hidden="true"></div>
          <div class="rp-nodes" data-rp="nodes" aria-label="Key moments"></div>
          <input class="rp-seek" data-rp="seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Replay position" />
        </div>
        <span class="rp-clock rp-dur" data-rp="dur">0:00.0</span>
      </div>

      <div class="rp-transport">
        <button class="rp-btn rp-ctl" type="button" data-rp="restart" aria-label="Restart replay">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.2V2.4L7.4 6.2 12 10V7.2a4.8 4.8 0 1 1-4.8 4.8H4.4A7.6 7.6 0 1 0 12 5.2z" fill="currentColor" /></svg>
        </button>
        <button class="rp-btn rp-ctl" type="button" data-rp="back" aria-label="Rewind one second">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11.2 6v12L2.6 12zM21.4 6v12L12.8 12z" fill="currentColor" /></svg>
        </button>
        <button class="rp-btn rp-play on" type="button" data-rp="play" aria-label="Play or pause"><span data-rp="playicon">❚❚</span></button>
        <button class="rp-btn rp-ctl" type="button" data-rp="fwd" aria-label="Fast-forward one second">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.8 6v12l8.6-6zM2.6 6v12L11.2 12z" fill="currentColor" /></svg>
        </button>
        <button class="rp-btn rp-speed" type="button" data-rp="speedCycle" aria-haspopup="true" aria-expanded="false" aria-label="Playback speed">1×</button>
      </div>

      <div class="rp-speeds" data-rp="speeds" role="group" aria-label="Playback speed" hidden>
        <button class="rp-chip" type="button" data-rp="spd" data-v="0.25">¼×</button>
        <button class="rp-chip" type="button" data-rp="spd" data-v="0.5">½×</button>
        <button class="rp-chip on" type="button" data-rp="spd" data-v="1">1×</button>
        <button class="rp-chip" type="button" data-rp="spd" data-v="2">2×</button>
        <button class="rp-chip" type="button" data-rp="spd" data-v="4">4×</button>
      </div>

      <div class="rp-tools">
        <button class="rp-tool rp-best" type="button" data-rp="best" hidden aria-label="Play the best moment">BEST MOMENT</button>
        <button class="rp-tool" type="button" data-rp="camtoggle" aria-haspopup="true" aria-expanded="false" aria-label="Camera angle">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.4h3.2l1.5-2.1h6.6l1.5 2.1H20a1.6 1.6 0 0 1 1.6 1.6v8.2A1.6 1.6 0 0 1 20 19.8H4a1.6 1.6 0 0 1-1.6-1.6V10A1.6 1.6 0 0 1 4 8.4Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="13.6" r="3.1" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
          <b data-rp="camlabel">FOLLOW</b>
        </button>
        <button class="rp-tool" type="button" data-rp="freeq" aria-pressed="false" aria-label="Free camera">FREE CAM</button>
        <button class="rp-tool rp-minbtn" type="button" data-rp="min" aria-label="Minimize the replay controls">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5 12 15l6-5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span data-rp="minlabel">MINIMIZE</span>
        </button>
      </div>

      <!-- the camera presets live behind the camera button: one small panel,
           only on screen while you are choosing an angle -->
      <div class="rp-cammenu" data-rp="cammenu" role="group" aria-label="Camera mode" hidden>
        <button class="rp-chip on" type="button" data-rp="mode" data-v="follow">FOLLOW</button>
        <button class="rp-chip" type="button" data-rp="mode" data-v="cinema">CINEMA</button>
        <button class="rp-chip" type="button" data-rp="mode" data-v="side">SIDE</button>
        <button class="rp-chip" type="button" data-rp="mode" data-v="top">TOP</button>
        <button class="rp-chip" type="button" data-rp="mode" data-v="front">FRONT</button>
        <button class="rp-chip" type="button" data-rp="mode" data-v="free">FREE</button>
      </div>
    </div>

    <div class="rp-sheet" data-rp="sheet" hidden>
      <div class="rp-sheet-card">
        <b class="rp-sheet-title">REPLAY OPTIONS</b>
        <span class="rp-x-note" data-rp="storage"></span>
        <b class="rp-sheet-title">JUMP TO</b>
        <div class="rp-events" data-rp="eventlist" hidden></div>
        <div class="rp-sheet-row">
          <button class="rp-btn" type="button" data-rp="reset">RESET VIEW</button>
        </div>
        <div class="rp-sheet-row rp-runs" data-rp="runsrow" hidden></div>
        <button class="rp-btn rp-rec" type="button" data-rp="xopen">● EXPORT AS VIDEO</button>
        <button class="rp-btn rp-sheet-done" type="button" data-rp="sheetdone">DONE</button>
      </div>
    </div>

    <div class="rp-xsheet" data-rp="xsheet" hidden>
      <div class="rp-sheet-card rp-xcard">
        <b class="rp-sheet-title">EXPORT VIDEO</b>
        <span class="rp-x-note" data-rp="xnote"></span>

        <b class="rp-sheet-title">CAMERA</b>
        <div class="rp-xrow" data-rp="xcams" role="group" aria-label="Camera for the export"></div>

        <b class="rp-sheet-title">PORTION</b>
        <div class="rp-xrow">
          <button class="rp-btn" type="button" data-rp="setin">SET IN</button>
          <button class="rp-btn" type="button" data-rp="setout">SET OUT</button>
          <button class="rp-btn" type="button" data-rp="xfull">FULL RUN</button>
        </div>
        <span class="rp-x-note" data-rp="xrange"></span>

        <b class="rp-sheet-title">FORMAT</b>
        <div class="rp-xrow" data-rp="xformats" role="group" aria-label="Video format"></div>

        <button class="rp-btn rp-primary rp-xstart" type="button" data-rp="xstart">EXPORT VIDEO</button>
        <button class="rp-btn rp-sheet-done" type="button" data-rp="xdismiss">CANCEL</button>
      </div>
    </div>

    <div class="rp-progress" data-rp="prog" hidden role="status" aria-live="polite">
      <div class="rp-progress-card">
        <b class="rp-progress-title">EXPORTING VIDEO</b>
        <span class="rp-progress-sub" data-rp="progsub">keep this screen open</span>
        <div class="rp-progress-track"><i data-rp="progbar"></i></div>
        <span class="rp-progress-time" data-rp="progtime">0:00.0 / 0:00.0</span>
        <button class="rp-btn" type="button" data-rp="xcancel">CANCEL</button>
      </div>
    </div>

    <div class="rp-save" data-rp="save" hidden>
      <div class="rp-save-card">
        <b class="rp-save-title">VIDEO READY</b>
        <video class="rp-preview" data-rp="preview" playsinline controls preload="metadata"></video>
        <span class="rp-save-note" data-rp="savenote"></span>
        <div class="rp-row">
          <a class="rp-btn rp-primary" data-rp="download" download="ouch-replay">SAVE VIDEO</a>
          <button class="rp-btn" type="button" data-rp="share">SHARE</button>
        </div>
        <div class="rp-row">
          <button class="rp-btn" type="button" data-rp="xagain">EXPORT AGAIN</button>
          <button class="rp-btn" type="button" data-rp="dismiss">DONE</button>
        </div>
      </div>
    </div>
  `;
  host.appendChild(root);

  const el = {
    meta: root.querySelector('[data-rp="meta"]'),
    score: root.querySelector('[data-rp="score"]'),
    runsRow: root.querySelector('[data-rp="runsrow"]'),
    cur: root.querySelector('[data-rp="cur"]'),
    dur: root.querySelector('[data-rp="dur"]'),
    seek: root.querySelector('[data-rp="seek"]'),
    marks: root.querySelector('[data-rp="marks"]'),
    nodes: root.querySelector('[data-rp="nodes"]'),
    momentsRow: root.querySelector('[data-rp="moments"]'),
    eventList: root.querySelector('[data-rp="eventlist"]'),
    play: root.querySelector('[data-rp="play"]'),
    playIcon: root.querySelector('[data-rp="playicon"]'),
    speed: root.querySelector('[data-rp="speedCycle"]'),
    speeds: root.querySelector('[data-rp="speeds"]'),
    storage: root.querySelector('[data-rp="storage"]'),
    follow: root.querySelector('[data-rp="follow"]'),
    rec: root.querySelector('[data-rp="xopen"]'),
    xsheet: root.querySelector('[data-rp="xsheet"]'),
    xnote: root.querySelector('[data-rp="xnote"]'),
    xcams: root.querySelector('[data-rp="xcams"]'),
    xrange: root.querySelector('[data-rp="xrange"]'),
    xformats: root.querySelector('[data-rp="xformats"]'),
    prog: root.querySelector('[data-rp="prog"]'),
    progBar: root.querySelector('[data-rp="progbar"]'),
    progTime: root.querySelector('[data-rp="progtime"]'),
    preview: root.querySelector('[data-rp="preview"]'),
    sheet: root.querySelector('[data-rp="sheet"]'),
    save: root.querySelector('[data-rp="save"]'),
    saveNote: root.querySelector('[data-rp="savenote"]'),
    download: root.querySelector('[data-rp="download"]'),
    stage: root.querySelector('[data-rp="stage"]'),
    stick: root.querySelector('[data-rp="stick"]'),
    bar: root.querySelector('.rp-bar'),
    lift: root.querySelector('[data-rp="lift"]'),
    rise: root.querySelector('[data-rp="rise"]'),
    sink: root.querySelector('[data-rp="sink"]'),
    turn: root.querySelector('[data-rp="turn"]'),
    turnL: root.querySelector('[data-rp="turnL"]'),
    turnR: root.querySelector('[data-rp="turnR"]'),
    knob: root.querySelector('[data-rp="knob"]'),
    hint: root.querySelector('[data-rp="hint"]'),
    cammenu: root.querySelector('[data-rp="cammenu"]'),
    camlabel: root.querySelector('[data-rp="camlabel"]'),
    camtoggle: root.querySelector('[data-rp="camtoggle"]'),
    freeq: root.querySelector('[data-rp="freeq"]'),
    minBtn: root.querySelector('[data-rp="min"]'),
    minLabel: root.querySelector('[data-rp="minlabel"]'),
    best: root.querySelector('[data-rp="best"]'),
  };

  const state = {
    clip: null,
    active: false,
    t: 0,
    playing: true,
    speed: 1,
    follow: true,
    free: false,
    mode: 'follow',
    lastMode: 'follow',
    min: false,
    restore: null,
    camRestore: null,
    ease: 0,
    shot: -1,
    stick: { x: 0, y: 0 },
    lift: 0,
    // -1 or 1 while a turn arrow is held: the camera swings round the pivot
    turn: 0,
    keys: Object.create(null),
    tapDown: null,
    pinned: { x: 0, y: 1.5, z: 0 },
    yaw: 0,
    pitch: MODES.follow.pitch,
    dist: MODES.follow.dist,
    pointers: new Map(),
    capture: null,
    blobUrl: null,
    uiAt: 0,
    heldAt: -1e9,
    moments: [],
    activeMoment: '',
    // phase 12: the short best-moment view, its camera and its voicing hook
    best: null,
    bestOn: false,
    bestPlay: null,
    bestCam: null,
    onSeek: typeof onSeek === 'function' ? onSeek : null,
    viewClear: typeof viewClear === 'function' ? viewClear : null,
    exportState: null,
    exportFrom: 0,
    exportTo: null,
    exportMode: 'follow',
    exportMime: '',
    exportBlocked: '', 
    // the run's event stream: where playback has reached in it, and who wants
    // to hear about it
    evIndex: 0,
    onEvent: null,
    onApply: null,
    recent: [],
    runs: [],
    runIndex: 0,
  };

  /* ------------------------------------------------------------ apply + camera */

  const tmp = { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1 };

  function readAt(s, f, out) {
    const o = f * STRIDE;
    out.px = s.data[o];
    out.py = s.data[o + 1];
    out.pz = s.data[o + 2];
    out.qx = s.data[o + 3];
    out.qy = s.data[o + 4];
    out.qz = s.data[o + 5];
    out.qw = s.data[o + 6];
  }

  const a = { ...tmp };
  const b = { ...tmp };
  const o = { ...tmp };

  /** Sample one subject at time `t` into `out`; returns the lower frame index. */
  function sampleSubject(s, t, out) {
    const clip = state.clip;
    const i0 = frameAt(t);
    const i1 = Math.min(clip.frames - 1, i0 + 1);
    const t0 = clip.times ? clip.times[i0] : i0 / HZ;
    const t1 = clip.times ? clip.times[i1] : i1 / HZ;
    const span = t1 - t0;
    const k = span > 1e-5 ? Math.max(0, Math.min(1, (t - t0) / span)) : 0;
    readAt(s, i0, a);
    readAt(s, i1, b);
    out.px = a.px + (b.px - a.px) * k;
    out.py = a.py + (b.py - a.py) * k;
    out.pz = a.pz + (b.pz - a.pz) * k;
    nlerpReplayQuaternion(a, b, k, out);
    cleanReplayQuaternion(out);
    return i0;
  }

  /** Write the world at time `t` onto the meshes (or the watched bones). */
  function applyAt(t) {
    const clip = state.clip;
    if (!clip) return;
    const finishers = [];
    for (const s of clip.subjects) {
      if (!s.live) continue;
      const i0 = sampleSubject(s, t, o);
      if (s.apply) {
        s.apply(s.mesh, o);
      } else {
        s.mesh.position.set(o.px, o.py, o.pz);
        s.mesh.quaternion.set(o.qx, o.qy, o.qz, o.qw);
      }
      if (s.finish && !finishers.includes(s.finish)) finishers.push(s.finish);
      const vis = !!s.vis[i0];
      if (s.setVisible) {
        s.setVisible(vis);
      } else if (s.mesh.visible !== vis) {
        s.mesh.visible = vis;
      }
    }
    // Matrix/skeleton refresh runs once per watched rig, after every bone in
    // that rig has received its new local transform for this frame.
    for (const fn of finishers) {
      try { fn(); } catch (e) { /* a bad target must not stop playback */ }
    }
    // Phase 07: let the game rebuild visual overlays (launch gesture, delayed
    // reaction, face state, accessory pose) at the playhead. Visual only: the
    // hook must never award points, pay currency or play audio.
    if (typeof state.onApply === 'function') {
      try { state.onApply(t, clip); } catch (e) { /* an overlay must not stop playback */ }
    }
  }

  /** The point the camera circles: the flyer's pelvis, or wherever it was left. */
  function focusPoint(out) {
    const clip = state.clip;
    const s = clip && clip.focus;
    if (state.follow && s && s.live) {
      const i0 = frameAt(state.t);
      readAt(s, i0, a);
      out.x = a.px;
      out.y = a.py;
      out.z = a.pz;
      return out;
    }
    out.x = state.pinned.x;
    out.y = state.pinned.y;
    out.z = state.pinned.z;
    return out;
  }

  const focus = { x: 0, y: 0, z: 0 };
  const clipWant = { x: 0, y: 0, z: 0 };
  const clipFrom = { x: 0, y: 0, z: 0 };

  /** Pull a replay lens in front of walls and props. The studio never steps
   *  physics, so the shared view test against the visible scene is the world
   *  here: one cast when the view is clear, a short bisect when it is not. */
  function clearReplayCamera(fx, fy, fz, x, y, z, out) {
    out.x = x;
    out.y = y;
    out.z = z;
    if (typeof state.viewClear !== 'function') return out;
    const dx = x - fx;
    const dy = y - fy;
    const dz = z - fz;
    const len = Math.hypot(dx, dy, dz);
    if (!(len > 0.6)) return out;
    clipFrom.x = fx;
    clipFrom.y = fy;
    clipFrom.z = fz;
    if (state.viewClear(clipFrom, out) !== false) return out;
    let lo = Math.min(1, 0.35 / len);
    let hi = 1;
    for (let i = 0; i < 7; i += 1) {
      const mid = (lo + hi) * 0.5;
      clipWant.x = fx + dx * mid;
      clipWant.y = fy + dy * mid;
      clipWant.z = fz + dz * mid;
      if (state.viewClear(clipFrom, clipWant) !== false) lo = mid;
      else hi = mid;
    }
    out.x = fx + dx * lo;
    out.y = fy + dy * lo;
    out.z = fz + dz * lo;
    return out;
  }

  function placeCamera() {
    if (!state.clip) return;
    // phase 12: the best-moment view frames the flyer and the cause together.
    // It keeps the orbit state in step so taking the camera never jumps.
    if (state.bestCam) {
      const cam = state.bestCam;
      const s = state.clip.focus;
      let fx = cam.target.x;
      let fy = cam.target.y;
      let fz = cam.target.z;
      let dist = cam.dist;
      if (s && s.live) {
        readAt(s, frameAt(state.t), a);
        const cau = cam.cause;
        fx = a.px * 0.58 + cau.x * 0.42;
        fy = a.py * 0.58 + cau.y * 0.42 + 0.25;
        fz = a.pz * 0.58 + cau.z * 0.42;
        const sep = Math.hypot(cau.x - a.px, cau.y - a.py, cau.z - a.pz);
        dist = Math.max(4.4, Math.min(12.5, 4.4 + sep * 0.85));
      }
      const cp = Math.cos(cam.pitch);
      const x = fx - Math.cos(cam.yaw) * dist * cp;
      const z = fz - Math.sin(cam.yaw) * dist * cp;
      const y = Math.max(0.7, fy + Math.sin(cam.pitch) * dist);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Number.isFinite(fx) && Number.isFinite(fy) && Number.isFinite(fz)) {
        clearReplayCamera(fx, fy + 0.25, fz, x, y, z, clipWant);
        camera.position.set(clipWant.x, clipWant.y, clipWant.z);
        camera.lookAt(fx, fy + 0.25, fz);
        if (Math.abs(camera.fov - REPLAY_FOV) > 0.01) {
          camera.fov = REPLAY_FOV;
          camera.updateProjectionMatrix();
        }
        state.pinned.x = fx;
        state.pinned.y = fy;
        state.pinned.z = fz;
        state.yaw = cam.yaw;
        state.pitch = cam.pitch;
        state.dist = dist;
        return;
      }
    }
    focusPoint(focus);
    // when the camera stops following the flyer, remember where it was looking,
    // so toggling FOLLOW off does not jump the view somewhere else
    // while following, the pivot rides with the flyer; that way letting go of it
    // later leaves the camera exactly where the picture already is
    state.pinned.x = focus.x;
    state.pinned.y = focus.y;
    state.pinned.z = focus.z;
    const cp = Math.cos(state.pitch);
    const x = focus.x - Math.cos(state.yaw) * state.dist * cp;
    const z = focus.z - Math.sin(state.yaw) * state.dist * cp;
    const y = Math.max(0.7, focus.y + Math.sin(state.pitch) * state.dist);
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) && Number.isFinite(focus.x) && Number.isFinite(focus.y) && Number.isFinite(focus.z))) {
      return;
    }
    clearReplayCamera(focus.x, focus.y + 0.35, focus.z, x, y, z, clipWant);
    camera.position.set(clipWant.x, clipWant.y, clipWant.z);
    camera.lookAt(focus.x, focus.y + 0.35, focus.z);
    if (Math.abs(camera.fov - REPLAY_FOV) > 0.01) {
      camera.fov = REPLAY_FOV;
      camera.updateProjectionMatrix();
    }
  }

  /* ----------------------------------------------------------------- events */

  function eventTime(ev) {
    return typeof ev.t === 'number' ? ev.t : ev.f / HZ;
  }

  /**
   * The sample the playhead is between. Clips are dense in the common case and
   * sparse on a slow device, so the index comes from the timestamps rather than
   * from a fixed step: the run plays back over the length it actually took.
   */
  function frameAt(t) {
    return replayFrameAt(state.clip, t);
  }

  /** Put the cursor on the first event at or after `t`. */
  function resetEvents(t) {
    const list = state.clip && state.clip.events;
    state.evIndex = 0;
    if (!list || !list.length) return;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (eventTime(list[mid]) < t - 1e-6) lo = mid + 1;
      else hi = mid;
    }
    state.evIndex = lo;
  }

  /**
   * Hand every event between two moments to the game, in order and exactly once.
   * Events the playhead jumped clean over are skipped rather than replayed late:
   * a replay shows what was happening at the moment it is showing.
   */
  function pumpEvents(from, to) {
    const list = state.clip && state.clip.events;
    if (!list || !list.length || !state.onEvent) return;
    while (state.evIndex < list.length) {
      const ev = list[state.evIndex];
      const t = eventTime(ev);
      if (t > to + 1e-6) break;
      state.evIndex += 1;
      if (t >= from - 1e-6) {
        state.onEvent(ev, { speed: state.speed, best: !!state.bestPlay, scrubbing: false });
        state.recent.push(ev);
        if (state.recent.length > 8) state.recent.shift();
      }
    }
  }

  /** Tell the game to drop whatever the last view was showing (seeks, rewinds). */
  function clearEvents() {
    state.recent = [];
    if (state.onEvent) state.onEvent({ type: 'reset' });
  }

  function buildRuns() {
    const row = el.runsRow;
    if (!row) return;
    const runs = state.runs || [];
    row.innerHTML = '';
    row.hidden = runs.length < 2;
    if (runs.length < 2) return;
    runs.forEach((clip, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rp-btn rp-run';
      b.dataset.rp = 'run';
      b.dataset.v = String(i);
      b.textContent = `LAUNCH ${clip.meta && clip.meta.turn ? clip.meta.turn : i + 1}`;
      if (i === state.runIndex) b.classList.add('on');
      row.appendChild(b);
    });
  }

  /* ---------------------------------------------------------------- timeline */

  /*
   * Events become ticks on the track. A run can log hundreds of hits, so they
   * are bucketed by position and only the most interesting one in each bucket
   * survives: an explosion outranks the twenty taps that led to it.
   */
  const MARK_RANK = {
    launch: 0,
    blast: 1,
    destroy: 2,
    fx: 3,
    chain: 4,
    beat: 5,
    floater: 6,
    glass: 7,
    biker: 8,
    npc: 9,
    splash: 10,
    hit: 11,
  };

  const JUMP_LABELS = {
    launch: 'LAUNCH',
    blast: 'EXPLOSION',
    destroy: 'DESTROYED',
    fx: 'IMPACT',
    chain: 'CHAIN',
    beat: 'SCORE',
    floater: 'SCORE',
    glass: 'SMASH',
    biker: 'BIKER',
    npc: 'BYSTANDER',
    splash: 'SPLASH',
  };

  /** One event, one human word: an fx record knows whether it was a hit or a break. */
  function markLabel(ev) {
    if (ev.type === 'fx') {
      if (ev.fn === 'shatter') return 'SMASH';
      if (ev.fn === 'impact') return 'IMPACT';
      return 'FX';
    }
    return JUMP_LABELS[ev.type] || ev.type.toUpperCase();
  }

  function buildMarks() {
    const clip = state.clip;
    if (!el.marks || !clip) return;
    el.marks.textContent = '';
    const dur = Math.max(0.001, clip.duration);
    const bucket = Math.max(0.02, dur / 48);
    const best = new Map();
    for (const ev of clip.events || []) {
      const rank = MARK_RANK[ev.type];
      if (rank === undefined || !(ev.t >= 0) || ev.t > dur + 0.01) continue;
      const key = Math.floor(ev.t / bucket);
      const held = best.get(key);
      if (!held || MARK_RANK[held.type] > rank) best.set(key, ev);
    }
    const list = [...best.values()].sort((p, q) => p.t - q.t);
    el.marks.hidden = list.length === 0;
    for (const ev of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rp-mark';
      btn.dataset.rp = 'mark';
      btn.dataset.k = ev.type === 'fx' ? ev.fn || 'fx' : ev.type;
      btn.dataset.t = String(ev.t);
      btn.style.left = `${Math.max(0.7, Math.min(99.3, (ev.t / dur) * 100))}%`;
      btn.setAttribute('aria-label', `${markLabel(ev)} at ${fmtClock(ev.t)}`);
      el.marks.appendChild(btn);
    }
  }

  function buildEventList() {
    const clip = state.clip;
    if (!el.eventList) return;
    el.eventList.textContent = '';
    const events = ((clip && clip.events) || []).filter((ev) => JUMP_LABELS[ev.type]);
    const list = events.slice(0, 12);
    el.eventList.hidden = list.length === 0;
    for (const ev of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rp-btn rp-jump';
      btn.dataset.rp = 'jump';
      btn.dataset.t = String(ev.t);
      const name = document.createElement('span');
      name.textContent = markLabel(ev);
      const when = document.createElement('span');
      when.className = 'rp-jump-t';
      when.textContent = fmtClock(ev.t);
      btn.append(name, when);
      el.eventList.appendChild(btn);
    }
  }

  /* ----------------------------------------------------------------- moments */

  /*
   * Spectacular moments are not a separate recording: they are read back out of
   * the one we already have. A collision is a kink in the flyer's velocity, a
   * combo is a peak in the multiplier channel, a landing is the pelvis coming
   * back down to the street. Whatever the event log adds, it adds on top.
   */
  const MOMENT_STYLE = {
    launch: { text: 'SLINGSHOT', kind: 'launch', rank: 10 },
    destruction: { text: 'DESTRUCTION', kind: 'destruction', rank: 9 },
    major: { text: 'BIG HIT', kind: 'major', rank: 8 },
    firstHit: { text: 'FIRST HIT', kind: 'hit', rank: 7 },
    combo: { text: 'COMBO', kind: 'combo', rank: 6 },
    fastest: { text: 'FASTEST', kind: 'fast', rank: 5 },
    landing: { text: 'LANDING', kind: 'landing', rank: 4 },
    finish: { text: 'FINISH', kind: 'finish', rank: 3 },
  };

  const IMPACT_TYPES = new Set(['fx', 'hit', 'npc', 'biker', 'destroy', 'glass', 'blast', 'chain', 'splash']);
  const BREAK_TYPES = new Set(['destroy', 'glass', 'blast', 'chain']);

  function findMoments(clip) {
    const list = [];
    if (!clip) return list;
    const dur = Math.max(0.001, clip.duration);
    const n = clip.frames || 0;
    if (n < 2) return list;
    const at = (i) => (clip.times ? clip.times[i] : i / HZ);
    const push = (key, t, detail) => {
      const style = MOMENT_STYLE[key];
      if (!style) return;
      list.push({
        key,
        kind: style.kind,
        rank: style.rank,
        label: style.text,
        detail: detail || '',
        t: Math.max(0, Math.min(dur, Number.isFinite(t) ? t : 0)),
      });
    };

    // the release itself
    push('launch', 0, clip.meta && clip.meta.speed ? `${Math.round(clip.meta.speed)} m/s` : '');

    const vel = clip.vel;
    if (vel && vel.length >= n * 3) {
      let fast = 0;
      let fastT = 0;
      let jolt = 0;
      let joltT = 0;
      for (let i = 1; i < n; i += 1) {
        const vx = vel[i * 3];
        const vy = vel[i * 3 + 1];
        const vz = vel[i * 3 + 2];
        const speed = Math.hypot(vx, vy, vz);
        // the release is already the SLINGSHOT moment; the fastest moment is
        // whatever happened after it
        if (speed > fast && at(i) > 0.8) {
          fast = speed;
          fastT = at(i);
        }
        const dv = Math.hypot(vx - vel[(i - 1) * 3], vy - vel[(i - 1) * 3 + 1], vz - vel[(i - 1) * 3 + 2]);
        if (dv > jolt) {
          jolt = dv;
          joltT = at(i);
        }
      }
      if (fast > 6) push('fastest', fastT, `${Math.round(fast)} m/s`);
      // a hit hard enough to bend the trajectory: gravity alone never goes past ~1
      if (jolt > 3) push('major', joltT, `${Math.round(jolt)} m/s jolt`);
    }

    // combo: the peak of the multiplier channel, and the biggest one-second payout
    let peakMult = 0;
    let peakMultT = 0;
    if (clip.mult && clip.mult.length >= n) {
      for (let i = 0; i < n; i += 1) {
        if (clip.mult[i] > peakMult) {
          peakMult = clip.mult[i];
          peakMultT = at(i);
        }
      }
    }
    let payout = 0;
    let payoutT = 0;
    if (clip.score && clip.score.length >= n) {
      for (let i = 0; i < n; i += 1) {
        const from = clip.score[i];
        let j = i;
        while (j + 1 < n && at(j + 1) - at(i) <= 1) j += 1;
        const gain = clip.score[j] - from;
        if (gain > payout) {
          payout = gain;
          payoutT = at(i);
        }
      }
    }
    if (peakMult > 1) push('combo', peakMultT, `x${peakMult}`);
    else if (payout > 0) push('combo', payoutT, `+${payout.toLocaleString('en-US')}`);

    // the event log, where it has something to say
    const events = clip.events || [];
    const impact = events.find((ev) => IMPACT_TYPES.has(ev.type) && ev.t > 0.02);
    if (impact) push('firstHit', impact.t, markLabel(impact).toLowerCase());
    const breaks = events.filter((ev) => BREAK_TYPES.has(ev.type));
    if (breaks.length) push('destruction', breaks[0].t, breaks.length > 1 ? `${breaks.length} breaks` : markLabel(breaks[0]).toLowerCase());

    // the landing: the last time the pelvis was clearly up, and when it came down
    const subject = clip.focus;
    if (subject && subject.live) {
      const probe = { ...tmp };
      const ys = new Float32Array(n);
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < n; i += 1) {
        readAt(subject, i, probe);
        ys[i] = probe.py;
        if (probe.py < minY) minY = probe.py;
        if (probe.py > maxY) maxY = probe.py;
      }
      if (maxY - minY > 0.9) {
        const high = minY + Math.min(1.1, (maxY - minY) * 0.5);
        for (let i = n - 1; i > 0; i -= 1) {
          if (ys[i] >= high) {
            for (let j = i; j < n; j += 1) {
              if (ys[j] <= minY + 0.45) {
                push('landing', at(j), '');
                break;
              }
            }
            break;
          }
        }
      }
    }

    push('finish', dur, '');

    // a landing and the impact it caused are one event, and "hard landing" is the
    // more useful name for it
    const landing = list.find((m) => m.key === 'landing');
    if (landing) {
      const near = list.filter(
        (m) => (m.key === 'firstHit' || m.key === 'major') && Math.abs(m.t - landing.t) < 0.25
      );
      if (near.length) {
        const big = near.find((m) => m.key === 'major');
        landing.rank = 9;
        landing.label = big ? 'HARD LANDING' : 'LANDING';
        if (big) landing.detail = big.detail;
        for (const m of near) list.splice(list.indexOf(m), 1);
      }
    }

    // two moments a frame apart are one moment: keep the more spectacular
    list.sort((p, q) => p.t - q.t || q.rank - p.rank);
    const kept = [];
    for (const m of list) {
      const last = kept[kept.length - 1];
      if (last && Math.abs(m.t - last.t) < 0.15) {
        if (m.rank > last.rank) kept[kept.length - 1] = m;
        continue;
      }
      kept.push(m);
    }
    return kept.slice(0, 9);
  }

  function buildMoments() {
    const clip = state.clip;
    const list = findMoments(clip);
    state.moments = list;
    if (el.momentsRow) {
      el.momentsRow.textContent = '';
      el.momentsRow.hidden = list.length === 0;
    }
    if (el.nodes) el.nodes.textContent = '';
    if (!clip || !list.length) return;
    const dur = Math.max(0.001, clip.duration);
    for (const m of list) {
      if (el.momentsRow) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'rp-moment';
        chip.dataset.rp = 'moment';
        chip.dataset.k = m.kind;
        chip.dataset.t = String(m.t);
        chip.dataset.key = m.key;
        chip.textContent = m.label;
        chip.setAttribute('aria-label', `${m.label} at ${fmtClock(m.t)}${m.detail ? `, ${m.detail}` : ''}`);
        el.momentsRow.appendChild(chip);
      }
      if (el.nodes) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'rp-node';
        node.dataset.rp = 'moment';
        node.dataset.k = m.kind;
        node.dataset.t = String(m.t);
        node.dataset.key = m.key;
        node.style.left = `${Math.max(0.8, Math.min(99.2, (m.t / dur) * 100))}%`;
        node.setAttribute('aria-label', `${m.label} at ${fmtClock(m.t)}`);
        el.nodes.appendChild(node);
      }
    }
  }

  /* --------------------------------------------------------------------- ui */

  function syncUI(force = false) {
    const now = performance.now();
    if (!force && now - state.uiAt < 120) return;
    state.uiAt = now;
    const clip = state.clip;
    if (!clip) return;
    el.cur.textContent = fmtClock(state.t);
    el.dur.textContent = fmtClock(clip.duration);
    if (!state.dragging) {
      el.seek.value = String(Math.round((state.t / Math.max(0.001, clip.duration)) * 1000));
    }
    if (el.playIcon) el.playIcon.textContent = state.playing ? '❚❚' : '▶';
    el.play.classList.toggle('on', state.playing);
    if (el.follow) el.follow.classList.toggle('on', state.follow);
    if (el.camlabel) el.camlabel.textContent = state.mode.toUpperCase();
    if (el.freeq) {
      const free = state.mode === 'free';
      el.freeq.classList.toggle('on', free);
      el.freeq.setAttribute('aria-pressed', String(free));
    }
    if (el.speed) el.speed.textContent = speedLabel(state.speed);
    if (el.speeds) {
      for (const b of el.speeds.querySelectorAll('[data-rp="spd"]')) {
        b.classList.toggle('on', Number(b.dataset.v) === state.speed);
      }
    }
    root.querySelectorAll('[data-rp="mode"]').forEach((btn) => {
      btn.classList.toggle('on', btn.dataset.v === state.mode);
    });
    // the moment you are standing on, so the strip always tells you where you are
    let near = '';
    let bestGap = 0.32;
    for (const m of state.moments) {
      const gap = Math.abs(m.t - state.t);
      if (gap <= bestGap) {
        bestGap = gap;
        near = m.key;
      }
    }
    if (near !== state.activeMoment) {
      state.activeMoment = near;
      root.querySelectorAll('[data-rp="moment"]').forEach((btn) => {
        btn.classList.toggle('on', !!near && btn.dataset.key === near);
      });
    }
    if (el.stick) el.stick.hidden = state.mode !== 'free';
    if (el.lift) el.lift.hidden = state.mode !== 'free';
    if (el.turn) el.turn.hidden = state.mode !== 'free';
    if (el.score) {
      const i = frameAt(state.t);
      const sc = clip.score ? clip.score[i] || 0 : 0;
      const mul = clip.mult ? clip.mult[i] || 0 : 0;
      el.score.textContent = `${sc.toLocaleString('en-US')}${mul > 1 ? ` · x${mul}` : ''}`;
      el.score.classList.toggle('paid', sc > 0);
    }
  }

  function speedLabel(v) {
    if (v === 0.25) return '¼×';
    if (v === 0.5) return '½×';
    if (v === 4) return '4×';
    if (v === 2) return '2×';
    return '1×';
  }

  function setSpeed(v) {
    state.speed = v;
    syncUI(true);
  }

  /* fastest first, then down into slow motion: one chip walks the whole ladder */
  const SPEEDS = [1, 2, 4, 0.5, 0.25];

  function cycleSpeed() {
    const i = SPEEDS.indexOf(state.speed);
    setSpeed(SPEEDS[(i + 1) % SPEEDS.length]);
  }

  /** The library line in the options sheet: how much recording is being held. */
  function renderStorage() {
    if (!el.storage) return;
    const runs = state.runs || [];
    let bytes = 0;
    for (const run of runs) bytes += run.bytes || 0;
    const caps = limits || { runs: 3, bytes: 8 * 1024 * 1024 };
    el.storage.textContent = `LIBRARY ${runs.length} OF ${caps.runs} RUNS · ${(bytes / 1048576).toFixed(1)} OF ${(caps.bytes / 1048576).toFixed(0)} MB · OLDEST RUNS ARE DROPPED FIRST`;
  }

  /* ------------------------------------------------------------ best moment */

  function releaseBestCam() {
    if (state.bestCam) state.bestCam = null;
  }

  /** Leaving the short view by any timeline control: back to full replay. */
  function leaveBest() {
    if (state.bestPlay) state.bestPlay = null;
    if (state.bestOn) {
      state.bestOn = false;
      if (el.best) el.best.classList.remove('on');
    }
    releaseBestCam();
  }

  /** The short view is the same clip, started at `start` and stopped at `end`. */
  function playBestMoment() {
    const clip = state.clip;
    const best = state.best;
    if (!clip || !best) return;
    if (state.exportState) cancelExport();
    state.bestPlay = { start: best.start, end: best.end };
    state.bestOn = true;
    if (el.best) el.best.classList.add('on');
    state.speed = 1;
    state.t = Math.max(0, Math.min(clip.duration, best.start));
    state.playing = true;
    clearEvents();
    resetEvents(state.t);
    const view = bestMomentView(clip, best, state.yaw, state.viewClear);
    state.bestCam = view
      ? { yaw: view.yaw, pitch: view.pitch, dist: view.dist, target: { ...view.target }, cause: { ...view.cause } }
      : null;
    applyAt(state.t);
    placeCamera();
    syncUI(true);
  }

  function seekTo(t) {
    if (!state.clip) return;
    const target = Math.max(0, Math.min(state.clip.duration, t));
    leaveBest();
    if (state.onSeek) {
      try { state.onSeek(target); } catch (e) { /* a seek hook must not stop the seek */ }
    }
    // jumping backwards drops what the screen was showing and picks the stream
    // up again at the new moment
    if (target < state.t - 1e-4) clearEvents();
    state.t = target;
    applyAt(state.t);
    placeCamera();
    resetEvents(state.t);
    // scrubbing out of an export's range ends the take rather than recording it
    if (state.exportState && state.t >= state.exportState.to - 1e-3) stopExport();
    syncUI(true);
  }

  function togglePlay() {
    if (!state.clip) return;
    if (!state.playing && state.t >= state.clip.duration - 1e-3) state.t = 0;
    state.playing = !state.playing;
    syncUI(true);
  }

  /** Back to the beginning, playing from the top. */
  function restart() {
    if (!state.clip) return;
    if (state.exportState) cancelExport();
    leaveBest();
    if (state.onSeek) {
      try { state.onSeek(0); } catch (e) { /* a seek hook must not stop the restart */ }
    }
    state.t = 0;
    state.playing = true;
    clearEvents();
    resetEvents(0);
    applyAt(0);
    placeCamera();
    syncUI(true);
  }

  const shotPos = { x: 0, y: 0, z: 0 };

  /** Where the camera wants to be, for a mode, at a moment in the clip. */
  function targetFor(mode, t) {
    const clip = state.clip;
    const subject = clip && clip.focus;
    let px = 0;
    let py = 1.5;
    let pz = 0;
    if (subject && subject.live) {
      readAt(subject, frameAt(t), a);
      px = a.px;
      py = a.py;
      pz = a.pz;
    }
    shotPos.x = px;
    shotPos.y = py;
    shotPos.z = pz;
    // the direction the flyer is actually travelling, so "behind" and "in front"
    // mean what they should rather than a fixed compass angle
    const i = frameAt(t);
    const vx = clip && clip.vel ? clip.vel[i * 3] || 0 : 0;
    const vz = clip && clip.vel ? clip.vel[i * 3 + 2] || 0 : 0;
    const speed = Math.hypot(vx, vz);
    const travel = speed > 1.2 ? Math.atan2(vz, vx) : 0;

    if (mode === 'cinema') {
      const index = Math.floor(t / CINEMA_SHOT_SECONDS) % CINEMA_SHOTS.length;
      const shot = CINEMA_SHOTS[index];
      // a slow drift and a wider frame at speed keep the shot from feeling canned
      return {
        yaw: travel + shot.yawOff + Math.sin(t * 0.55) * 0.1,
        pitch: shot.pitch + Math.sin(t * 0.37) * 0.04,
        dist: shot.dist * (1 + Math.min(0.5, speed / 70)) + Math.sin(t * 0.3) * 0.4,
        x: px,
        y: py,
        z: pz,
        index,
      };
    }

    const m = MODES[mode] || MODES.follow;
    return {
      yaw: travel + m.offset,
      pitch: m.pitch,
      dist: m.dist,
      x: px,
      y: py,
      z: pz,
      index: -1,
    };
  }

  function wrapAngle(v) {
    let a2 = v;
    while (a2 > Math.PI) a2 -= Math.PI * 2;
    while (a2 < -Math.PI) a2 += Math.PI * 2;
    return a2;
  }

  /** One frame of camera smoothing. Runs whether the clip is playing or paused. */
  function stepRig(dt) {
    if (!state.clip || state.mode === 'free') return;
    const want = targetFor(state.mode, state.t);
    if (state.mode === 'cinema' && want.index !== state.shot) {
      // a new shot is a reason to take the long way round
      state.shot = want.index;
      state.ease = Math.max(state.ease, 0.85);
    }
    state.ease = Math.max(0, state.ease - dt);
    const tau = state.ease > 0 ? 0.55 : 0.2;
    const k = 1 - Math.exp(-Math.max(0, Math.min(0.5, dt)) / tau);
    state.yaw = wrapAngle(state.yaw + wrapAngle(want.yaw - state.yaw) * k);
    state.pitch += (want.pitch - state.pitch) * k;
    state.dist += (want.dist - state.dist) * k;
    state.pinned.x += (want.x - state.pinned.x) * k;
    state.pinned.y += (want.y - state.pinned.y) * k;
    state.pinned.z += (want.z - state.pinned.z) * k;
  }

  /** Jump straight to a mode's framing: used when the studio opens. */
  function snapRig() {
    if (!state.clip || state.mode === 'free') return;
    const want = targetFor(state.mode, state.t);
    state.yaw = wrapAngle(want.yaw);
    state.pitch = want.pitch;
    state.dist = want.dist;
    state.pinned.x = want.x;
    state.pinned.y = want.y;
    state.pinned.z = want.z;
    state.ease = 0;
    placeCamera();
  }

  /* ------------------------------------------------------- the camera menu */

  function closeCamMenu() {
    if (!el.cammenu || el.cammenu.hidden) return;
    el.cammenu.hidden = true;
    if (el.camtoggle) {
      el.camtoggle.setAttribute('aria-expanded', 'false');
      el.camtoggle.classList.remove('on');
    }
  }

  function toggleCamMenu() {
    if (!el.cammenu || state.min) return;
    el.cammenu.hidden = !el.cammenu.hidden;
    if (el.camtoggle) {
      el.camtoggle.setAttribute('aria-expanded', String(!el.cammenu.hidden));
      el.camtoggle.classList.toggle('on', !el.cammenu.hidden);
    }
  }

  /* ------------------------------------------------------- minimize / expand */

  // remembered for the session: once a player has asked for the room, the next
  // replay opens the same way instead of making them ask again
  let minPref = false;

  // the gesture reminder is worth six seconds and not a frame more: it fades
  // itself away so the street has the top of the screen back
  let hintTimer = 0;

  function showHint() {
    if (!el.hint) return;
    clearTimeout(hintTimer);
    el.hint.classList.remove('is-faded');
    hintTimer = setTimeout(() => el.hint.classList.add('is-faded'), 6000);
  }

  /**
   * Collapse the bar to one thin row — play, the timeline and the way back — so
   * the street fills the screen. Nothing about the camera is switched off: the
   * stage keeps every gesture, and the free camera keeps its stick and lift.
   */
  function setMin(v) {
    state.min = !!v;
    minPref = state.min;
    root.classList.toggle('is-min', state.min);
    if (el.minLabel) el.minLabel.textContent = state.min ? 'CONTROLS' : 'MINIMIZE';
    if (el.minBtn) {
      el.minBtn.setAttribute('aria-label', state.min ? 'Show the full replay controls' : 'Minimize the replay controls');
      el.minBtn.classList.toggle('is-restore', state.min);
    }
    // the presets and the speed ladder belong to the full bar: close them on
    // the way in and on the way back out, so neither is left floating
    closeCamMenu();
    if (el.speeds) el.speeds.hidden = true;
    syncUI(true);
  }

  function setMode(name) {
    if (name !== 'free' && name !== 'cinema' && !MODES[name]) return;
    releaseBestCam();
    const was = state.mode;
    if (name !== 'free') state.lastMode = name;
    state.mode = name;
    state.free = name === 'free';
    state.follow = name !== 'free';
    state.stick.x = 0;
    state.stick.y = 0;
    state.turn = 0;
    if (name === 'free') {
      // hand the picture over exactly as it is
      state.ease = 0;
    } else if (was !== name) {
      state.ease = 0.9;
      state.shot = -1;
    }
    placeCamera();
    syncUI(true);
  }

  /* ------------------------------------------------------------ free camera */

  /**
   * Take manual control. Nothing about the run changes: this only decides where
   * the camera sits and what it looks at.
   */
  function enterFree() {
    releaseBestCam();
    if (!state.free) {
      focusPoint(focus);
      state.pinned.x = focus.x;
      state.pinned.y = focus.y;
      state.pinned.z = focus.z;
      state.free = true;
      state.follow = false;
      state.mode = 'free';
      syncUI(true);
    }
  }

  /** Send the camera to a point in the level: tap a tree, a wall, the road. */
  function lookAtPoint(p) {
    if (!p || !state.clip) return;
    enterFree();
    state.pinned.x = p.x;
    state.pinned.y = p.y;
    state.pinned.z = p.z;
    placeCamera();
    syncUI(true);
  }

  /** Pan: slide the point the camera circles, in its own left/right and up axes. */
  function panBy(dx, dy) {
    enterFree();
    state.pinned.x -= (Math.cos(state.yaw + Math.PI / 2) * dx + Math.cos(state.yaw) * dy) * 0.02;
    state.pinned.z -= (Math.sin(state.yaw + Math.PI / 2) * dx + Math.sin(state.yaw) * dy) * 0.02;
    state.pinned.y = Math.max(0.2, state.pinned.y - dy * 0.02);
  }

  /**
   * Fly: the stick, or WASD on a keyboard, moves the camera through the level
   * along its own axes — forward is always into the screen. The pivot comes with
   * it, so the view keeps looking where it was looking.
   */
  function flyStep(dt) {
    let mx = state.stick.x;
    let mz = state.stick.y;
    let vy = state.lift || 0;
    const k = state.keys;
    if (k.KeyW) mz -= 1;
    if (k.KeyS) mz += 1;
    if (k.KeyA) mx -= 1;
    if (k.KeyD) mx += 1;
    if (k.KeyQ) vy -= 1;
    if (k.KeyE) vy += 1;
    const mag = Math.hypot(mx, mz);
    if (mag < 0.02 && !vy) return false;
    if (!Number.isFinite(mx) || !Number.isFinite(mz) || !Number.isFinite(vy)) return false;
    enterFree();
    // the further out the camera is, the faster it travels, so a close inspection
    // is fine-grained and a trip across the street is not a chore
    const speed = Math.max(2.5, Math.min(18, state.dist * 0.55)) * dt;
    // the camera's own axes, read off its world matrix
    const e = camera.matrixWorld.elements;
    const fx = -e[8];
    const fz = -e[10];
    const rx = e[0];
    const rz = e[2];
    const flen = Math.hypot(fx, fz) || 1;
    const rlen = Math.hypot(rx, rz) || 1;
    const clamp1 = Math.min(1, mag);
    const nx = (-mz / (mag || 1)) * (fx / flen) * clamp1 + (mx / (mag || 1)) * (rx / rlen) * clamp1;
    const nz = (-mz / (mag || 1)) * (fz / flen) * clamp1 + (mx / (mag || 1)) * (rz / rlen) * clamp1;
    state.pinned.x += nx * speed;
    state.pinned.z += nz * speed;
    state.pinned.y = Math.max(0.2, state.pinned.y + vy * speed * 0.7);
    return true;
  }

  /* ---------------------------------------------------------------- gestures */

  function stagePointers() {
    return [...state.pointers.values()];
  }

  el.stage.addEventListener('pointerdown', (e) => {
    if (!state.active) return;
    e.preventDefault();
    // any touch on the picture takes the camera at once, even mid best moment
    releaseBestCam();
    el.stage.setPointerCapture?.(e.pointerId);
    state.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.pointers.size === 1) {
      state.tapDown = { x: e.clientX, y: e.clientY, at: performance.now(), id: e.pointerId };
    } else {
      state.tapDown = null;
    }
  });

  el.stage.addEventListener('pointermove', (e) => {
    const p = state.pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    const pts = stagePointers();
    if (pts.length >= 2) {
      // two fingers: pinch to dolly, drag together to pan
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      if (state.pinch) {
        const k = state.pinch / dist;
        state.dist = Math.max(MIN_DIST, Math.min(MAX_DIST, state.dist * k));
      }
      state.pinch = dist;
      panBy(dx, dy);
    } else {
      // Phase 09: a one-finger drag takes the camera, like a pinch or a pan
      // already do. Without this the follow, cinema and preset shots pulled
      // the view straight back on the next frame and the drag did nothing.
      enterFree();
      state.yaw -= dx * 0.007;
      state.pitch = Math.max(-0.35, Math.min(1.3, state.pitch + dy * 0.005));
      state.pinch = 0;
    }
    placeCamera();
  });

  function dropPointer(e) {
    const tap = state.tapDown;
    state.pointers.delete(e.pointerId);
    if (state.pointers.size < 2) state.pinch = 0;
    // a tap, not a drag: send the camera to whatever was under the finger
    if (tap && tap.id === e.pointerId && state.pointers.size === 0 && onPick) {
      const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
      if (moved < 12 && performance.now() - tap.at < 420) {
        const p = onPick(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
        if (p) lookAtPoint(p);
      }
    }
    if (state.pointers.size === 0) state.tapDown = null;
  }
  el.stage.addEventListener('pointerup', dropPointer);
  el.stage.addEventListener('pointercancel', dropPointer);
  el.stage.addEventListener('lostpointercapture', dropPointer);
  function stickMove(e) {
    const r = el.stick.getBoundingClientRect();
    const rad = Math.max(1, r.width / 2 - 12);
    let dx = (e.clientX - (r.left + r.width / 2)) / rad;
    let dy = (e.clientY - (r.top + r.height / 2)) / rad;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    state.stick.x = dx;
    state.stick.y = dy;
    if (el.knob) el.knob.style.transform = `translate(${(dx * rad * 0.6).toFixed(1)}px, ${(dy * rad * 0.6).toFixed(1)}px)`;
  }

  el.stick.addEventListener('pointerdown', (e) => {
    if (!state.active) return;
    e.preventDefault();
    e.stopPropagation();
    try { el.stick.setPointerCapture?.(e.pointerId); } catch (err) { /* capture refused */ }
    state.stickId = e.pointerId;
    releaseBestCam();
    stickMove(e);
  });

  el.stick.addEventListener('pointermove', (e) => {
    if (state.stickId !== e.pointerId) return;
    e.preventDefault();
    stickMove(e);
  });

  function stickEnd(e) {
    if (state.stickId !== e.pointerId) return;
    state.stickId = null;
    state.stick.x = 0;
    state.stick.y = 0;
    if (el.knob) el.knob.style.transform = 'translate(0, 0)';
  }
  el.stick.addEventListener('pointerup', stickEnd);
  el.stick.addEventListener('pointercancel', stickEnd);
  el.stick.addEventListener('lostpointercapture', stickEnd);

  /* The bar grows and shrinks (speed menu, moments, library), so the free camera's
     controls are anchored to its measured height instead of a guessed offset. */
  if (el.bar && typeof ResizeObserver === 'function') {
    const measure = () => {
      const h = el.bar.offsetHeight;
      if (h > 0) root.style.setProperty('--rp-bar', `${Math.round(h)}px`);
    };
    measure();
    new ResizeObserver(measure).observe(el.bar);
  }

  /* Rise and sink: the one axis a pinch and a stick cannot cover on a phone. */
  const liftHold = (btn, dir) => {
    if (!btn) return;
    const on = (e) => {
      e.preventDefault();
      state.lift = dir;
      btn.classList.add('on');
      try { btn.setPointerCapture?.(e.pointerId); } catch (err) { /* capture refused */ }
    };
    const off = () => {
      if (state.lift === dir) state.lift = 0;
      btn.classList.remove('on');
    };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('lostpointercapture', off);
  };
  liftHold(el.rise, 1);
  liftHold(el.sink, -1);

  /* Turn: the free camera swings round its pivot, a full circle and on round.
     A hold keeps turning; a tap is a small nudge, so one press is never a
     no-op. Only the camera moves — the clip and the body are untouched. */
  const TURN_RATE = 1.9; // radians a second, a little over half a turn
  const turnHold = (btn, dir) => {
    if (!btn) return;
    const on = (e) => {
      e.preventDefault();
      enterFree();
      state.turn = dir;
      state.yaw = wrapAngle(state.yaw + dir * 0.09);
      btn.classList.add('on');
      try { btn.setPointerCapture?.(e.pointerId); } catch (err) { /* capture refused */ }
    };
    const off = () => {
      if (state.turn === dir) state.turn = 0;
      btn.classList.remove('on');
    };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('lostpointercapture', off);
  };
  turnHold(el.turnL, -1);
  turnHold(el.turnR, 1);

  el.stage.addEventListener('wheel', (e) => {
    if (!state.active) return;
    e.preventDefault();
    releaseBestCam();
    state.dist = Math.max(MIN_DIST, Math.min(MAX_DIST, state.dist * (1 + e.deltaY * 0.0012)));
    placeCamera();
  }, { passive: false });

  /* ------------------------------------------------------------------- export */

  /*
   * Export is canvas capture, not screen recording: the WebGL canvas goes into a
   * MediaStream, a MediaRecorder encodes it, and the result is a real video file.
   * Only the 3D view lands in the file — the controls never do, whatever the
   * player is touching — and because the camera mode is set before recording
   * starts, the file shows the angle that was chosen.
   *
   * The browser decides the container. Safari records MP4 (and, since 18.4,
   * WebM); Chrome and Firefox record WebM. Whichever is available is offered,
   * and the one that is not is shown greyed out rather than hidden, so the
   * limitation is visible instead of surprising.
   */
  const EXPORT_FPS = 30;

  const FORMATS = [
    { id: 'mp4', mime: 'video/mp4;codecs=avc1.42001E', label: 'MP4', note: 'plays everywhere, uploads as-is' },
    { id: 'webm', mime: 'video/webm;codecs=vp9', label: 'WEBM', note: 'smaller files, Chrome and Android' },
  ];

  const EXPORT_CAMERAS = [
    ['follow', 'FOLLOW'],
    ['cinema', 'CINEMA'],
    ['side', 'SIDE'],
    ['top', 'TOP'],
    ['front', 'FRONT'],
  ];

  function captureSupported() {
    return typeof canvas.captureStream === 'function' && typeof window.MediaRecorder === 'function';
  }

  function formatSupport(fmt) {
    if (!window.MediaRecorder || !window.MediaRecorder.isTypeSupported) return false;
    try {
      return window.MediaRecorder.isTypeSupported(fmt.mime);
    } catch (e) {
      return false;
    }
  }

  function usableFormats() {
    return FORMATS.filter(formatSupport);
  }

  function chosenFormat() {
    const list = usableFormats();
    if (!list.length) return null;
    return list.find((f) => f.id === state.exportMime) || list[0];
  }

  function exportDims() {
    return { w: canvas.width || 1, h: canvas.height || 1 };
  }

  function exportBounds() {
    const clip = state.clip;
    const dur = clip ? clip.duration : 0;
    const to = Math.min(dur, state.exportTo == null ? dur : state.exportTo);
    const from = Math.max(0, Math.min(to - 0.1, state.exportFrom));
    return { from, to };
  }

  function renderExport() {
    const clip = state.clip;
    if (!clip) return;
    const { from, to } = exportBounds();
    const dims = exportDims();
    const supported = captureSupported();
    const formats = usableFormats();

    if (el.xcams) {
      el.xcams.textContent = '';
      for (const pair of EXPORT_CAMERAS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-chip';
        b.dataset.rp = 'xcam';
        b.dataset.v = pair[0];
        if (pair[0] === state.exportMode) b.classList.add('on');
        b.textContent = pair[1];
        el.xcams.appendChild(b);
      }
    }

    if (el.xformats) {
      el.xformats.textContent = '';
      for (const f of FORMATS) {
        const ok = formatSupport(f);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-chip';
        b.dataset.rp = 'xformat';
        b.dataset.v = f.id;
        b.disabled = !ok;
        const pick = chosenFormat();
        if (ok && pick && pick.id === f.id) b.classList.add('on');
        b.textContent = ok ? f.label : f.label + ' ✕';
        el.xformats.appendChild(b);
      }
    }

    if (el.xrange) {
      el.xrange.textContent = `IN ${fmtClock(from)}   OUT ${fmtClock(to)}   ${(to - from).toFixed(1)}s`;
    }
    if (el.xnote) {
      el.xnote.textContent = supported
        ? `${formats.length ? formats.map((f) => f.label).join(' / ') : 'no format'} · ${dims.w}×${dims.h} · up to ${EXPORT_FPS} fps · recorded in real time`
        : 'THIS BROWSER CANNOT RECORD CANVAS VIDEO — THE RUN CAN STILL BE VIEWED, BUT NOT EXPORTED HERE';
    }
    const startBtn = root.querySelector('[data-rp="xstart"]');
    if (startBtn) {
      startBtn.disabled = !supported || !formats.length;
      startBtn.textContent = supported ? 'EXPORT VIDEO' : 'EXPORT NOT SUPPORTED';
    }
  }

  function openExport() {
    if (!state.clip || state.exportState) return;
    if (el.sheet) el.sheet.hidden = true;
    if (el.save) el.save.hidden = true;
    state.playing = false;
    state.exportFrom = 0;
    state.exportTo = state.clip.duration;
    state.exportMode = state.mode === 'free' ? 'follow' : state.mode;
    el.xsheet.hidden = false;
    renderExport();
  }

  function startExport() {
    const clip = state.clip;
    if (!clip || state.exportState) return;
    const fmt = chosenFormat();
    if (!captureSupported() || !fmt) {
      renderExport();
      return;
    }
    const { from, to } = exportBounds();
    if (to - from < 0.2) {
      if (el.xrange) el.xrange.textContent = 'PICK AT LEAST 0.2s OF RUN';
      return;
    }
    // the chosen angle is in place before a single frame is captured
    setMode(state.exportMode === 'free' ? 'follow' : state.exportMode);
    snapRig();
    let stream;
    let track = null;
    try {
      // one frame per rendered frame rather than a 30 Hz clock: on a device that
      // cannot paint 30 times a second a timed capture drops frames and the file
      // ends up shorter than the moment it was supposed to show
      stream = canvas.captureStream(0);
      track = stream.getVideoTracks()[0];
      if (!track || typeof track.requestFrame !== 'function') {
        stream.getTracks().forEach((t) => t.stop());
        stream = canvas.captureStream(EXPORT_FPS);
        track = stream.getVideoTracks()[0] || null;
      }
    } catch (e) {
      try {
        stream = canvas.captureStream(EXPORT_FPS);
        track = stream.getVideoTracks()[0] || null;
      } catch (e2) {
        if (el.xnote) el.xnote.textContent = 'THIS BROWSER REFUSED THE CANVAS STREAM';
        return;
      }
    }
    let recorder = null;
    try {
      recorder = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: 8000000 });
    } catch (e) {
      try {
        recorder = new MediaRecorder(stream, { videoBitsPerSecond: 8000000 });
      } catch (e2) {
        stream.getTracks().forEach((t) => t.stop());
        if (el.xnote) el.xnote.textContent = 'THIS BROWSER REFUSED TO START THE RECORDER';
        return;
      }
    }
    const dims = exportDims();
    const chunks = [];
    const job = { recorder, stream, track, from, to, mode: state.exportMode, chunks, cancelled: false, dims, captures: 0, captureGap: 0, lastCaptureAt: 0 };
    state.exportState = job;
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      state.exportState = null;
      if (el.prog) el.prog.hidden = true;
      if (job.cancelled) {
        el.xsheet.hidden = state.active ? false : true;
        renderExport();
        return;
      }
      if (!chunks.length) {
        el.xsheet.hidden = false;
        if (el.xnote) el.xnote.textContent = 'THE RECORDER PRODUCED NO DATA — TRY AGAIN';
        return;
      }
      const type = recorder.mimeType || fmt.mime;
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const gap = job.captures > 1 ? job.captureGap / (job.captures - 1) : 0;
      showClip(new Blob(chunks, { type }), ext, {
        seconds: to - from,
        w: dims.w,
        h: dims.h,
        mode: job.mode,
        captureFps: gap > 0 ? Math.round(1000 / gap) : EXPORT_FPS,
        slow: gap > 1000 / 18,
      });
    };

    state.t = from;
    state.speed = 1;
    state.playing = true;
    clearEvents();
    resetEvents(from);
    state.recent = [];
    applyAt(from);
    placeCamera();
    if (el.xsheet) el.xsheet.hidden = true;
    if (el.prog) el.prog.hidden = false;
    syncUI(true);
    updateProgress();
    try {
      recorder.start(200);
    } catch (e) {
      state.exportState = null;
      if (el.prog) el.prog.hidden = true;
      if (el.xnote) el.xnote.textContent = 'THE RECORDER WOULD NOT START';
    }
  }

  function updateProgress() {
    const job = state.exportState;
    if (!job) return;
    const span = Math.max(0.001, job.to - job.from);
    const done = Math.max(0, Math.min(span, state.t - job.from));
    if (el.progBar) el.progBar.style.width = `${((done / span) * 100).toFixed(1)}%`;
    if (el.progTime) el.progTime.textContent = `${fmtClock(done)} / ${fmtClock(span)}`;
  }

  function stopExport() {
    const job = state.exportState;
    state.playing = false;
    if (!job) return;
    try {
      if (job.recorder.state !== 'inactive') job.recorder.stop();
    } catch (e) {
      state.exportState = null;
      if (el.prog) el.prog.hidden = true;
    }
  }

  function cancelExport() {
    const job = state.exportState;
    if (!job) return;
    job.cancelled = true;
    stopExport();
  }

  function showClip(blob, ext, info) {
    if (state.blobUrl) URL.revokeObjectURL(state.blobUrl);
    const url = URL.createObjectURL(blob);
    state.blobUrl = url;
    state.blob = blob;
    state.ext = ext;
    el.download.href = url;
    el.download.download = `ouch-replay-${Date.now()}.${ext}`;
    if (el.preview) {
      el.preview.src = url;
      el.preview.hidden = false;
      // MediaRecorder streams a WebM without a duration in its header, which some
      // players show as infinity; asking for a seek past the end makes the browser
      // measure it and the scrubber reads a real length
      el.preview.onloadedmetadata = () => {
        const v = el.preview;
        if (!v || Number.isFinite(v.duration)) return;
        const settle = () => {
          v.currentTime = 0;
          v.removeEventListener('timeupdate', settle);
        };
        v.addEventListener('timeupdate', settle);
        try { v.currentTime = 1e101; } catch (e) { /* ignore */ }
      };
    }
    const dims = info || { seconds: 0, w: exportDims().w, h: exportDims().h };
    const slow = dims.slow ? ` · CAPTURED AT ${dims.captureFps} FPS` : '';
    el.saveNote.textContent = `${(blob.size / 1048576).toFixed(2)} MB · ${ext.toUpperCase()} · ${dims.w}×${dims.h} · ${dims.seconds.toFixed(1)}s · ${dims.mode || ''} CAMERA${slow}`;
    el.save.hidden = false;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve(result.slice(result.indexOf(',') + 1));
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Sharing, in the order that actually reaches people:
   *   1. a packaged app (Capacitor) writes the file into the app cache and hands
   *      the path to the iOS share sheet, which is where YouTube, TikTok and
   *      Instagram are;
   *   2. the Web Share API, which on a phone opens that same sheet;
   *   3. a plain download, which is all a desktop browser can honestly do.
   */
  async function shareVideo() {
    const blob = state.blob;
    if (!blob) return;
    const name = `ouch-replay-${Date.now()}.${state.ext || 'webm'}`;
    const file = new File([blob], name, { type: blob.type || 'video/webm' });
    const cap = window.Capacitor;
    if (cap && cap.Plugins && cap.Plugins.Share && cap.Plugins.Filesystem) {
      try {
        const data = await blobToBase64(blob);
        const path = `ouch-replays/${name}`;
        await cap.Plugins.Filesystem.writeFile({ path, data, directory: 'CACHE', recursive: true });
        const uri = await cap.Plugins.Filesystem.getUri({ path, directory: 'CACHE' });
        await cap.Plugins.Share.share({ title: 'OUCH REPLAY', files: [uri.uri] });
        return;
      } catch (e) {
        /* no native bridge after all: fall through to the web path */
      }
    }
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'OUCH REPLAY' });
        return;
      } catch (e) {
        /* the player closed the sheet, or it failed: the download is the fallback */
      }
    }
    el.download.click();
  }

  /* ------------------------------------------------------------------ events */

  root.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-rp]');
    // a tap anywhere else puts the camera menu away, like any other popover
    if (!btn) {
      closeCamMenu();
      return;
    }
    const act = btn.dataset.rp;
    // a finger already orbiting or panning the camera must not also pause or
    // restart the run when it happens to lift over a button
    if (state.pointers.size > 0 && (act === 'play' || act === 'restart')) return undefined;
    if (act === 'close') return close();
    if (act === 'best') return playBestMoment();
    if (act === 'play') return togglePlay();
    if (act === 'back' || act === 'fwd') {
      // a press already stepped back (and may have kept stepping); don't do it twice
      if (performance.now() - state.heldAt < 500) return;
      return seekTo(state.t + (act === 'back' ? -1 : 1));
    }
    if (act === 'mark') return seekTo(Number(btn.dataset.t));
    if (act === 'moment') return seekTo(Number(btn.dataset.t));
    if (act === 'jump') {
      el.sheet.hidden = true;
      return seekTo(Number(btn.dataset.t));
    }
    if (act === 'speedCycle') {
      if (!el.speeds) return cycleSpeed();
      const next = el.speeds.hidden;
      el.speeds.hidden = !next;
      el.speed.setAttribute('aria-expanded', String(next));
      if (next) syncUI(true);
      return undefined;
    }
    if (act === 'spd') {
      setSpeed(Number(btn.dataset.v));
      if (el.speeds) el.speeds.hidden = true;
      el.speed.setAttribute('aria-expanded', 'false');
      return undefined;
    }
    if (act === 'restart') return restart();
    if (act === 'mode') {
      setMode(btn.dataset.v);
      return closeCamMenu();
    }
    if (act === 'camtoggle') return toggleCamMenu();
    if (act === 'min') return setMin(!state.min);
    if (act === 'freeq') {
      // one tap between the free camera and the last preset that was in use
      setMode(state.mode === 'free' ? state.lastMode || 'follow' : 'free');
      return closeCamMenu();
    }
    if (act === 'more') {
      el.sheet.hidden = !el.sheet.hidden;
      if (!el.sheet.hidden) {
        buildEventList();
        renderStorage();
      }
      return undefined;
    }
    if (act === 'sheetdone') {
      el.sheet.hidden = true;
      return undefined;
    }
    if (act === 'reset') {
      setMode('follow');
      snapRig();
      placeCamera();
      return syncUI(true);
    }
    if (act === 'xopen') return openExport();
    if (act === 'xcam') {
      state.exportMode = btn.dataset.v;
      return renderExport();
    }
    if (act === 'xformat') {
      state.exportMime = btn.dataset.v;
      return renderExport();
    }
    if (act === 'setin') {
      state.exportFrom = state.t;
      if (state.exportTo != null && state.exportTo <= state.exportFrom + 0.2) state.exportTo = state.clip.duration;
      if (state.exportFrom > state.clip.duration - 0.2) state.exportFrom = Math.max(0, state.clip.duration - 1);
      return renderExport();
    }
    if (act === 'setout') {
      state.exportTo = state.t;
      if (state.exportTo <= state.exportFrom + 0.2) state.exportFrom = 0;
      return renderExport();
    }
    if (act === 'xfull') {
      state.exportFrom = 0;
      state.exportTo = state.clip.duration;
      return renderExport();
    }
    if (act === 'xstart') return startExport();
    if (act === 'xdismiss') {
      el.xsheet.hidden = true;
      return undefined;
    }
    if (act === 'xcancel') return cancelExport();
    if (act === 'xagain') return openExport();
    if (act === 'run') {
      const i = Number(btn.dataset.v);
      const clip = state.runs[i];
      if (!clip || clip === state.clip) return;
      open(clip, { runs: state.runs, runIndex: i });
      return;
    }
    if (act === 'dismiss') {
      el.save.hidden = true;
      return;
    }
    if (act === 'share') {
      shareVideo();
      return;
    }
  });

  // tapping the dimmed backdrop of the options sheet puts it away
  el.sheet.addEventListener('click', (e) => {
    if (e.target === el.sheet) el.sheet.hidden = true;
  });
  if (el.xsheet) {
    el.xsheet.addEventListener('click', (e) => {
      if (e.target === el.xsheet) el.xsheet.hidden = true;
    });
  }

  /*
   * The step buttons are also scrub handles: hold one and the playhead keeps
   * moving in that direction until the finger comes off. One tap is still one
   * second, because the first step happens immediately on press.
   */
  let holdTimer = 0;
  function stopHold() {
    if (holdTimer) {
      clearInterval(holdTimer);
      holdTimer = 0;
    }
  }
  root.addEventListener(
    'pointerdown',
    (e) => {
      const btn = e.target.closest && e.target.closest('[data-rp="back"], [data-rp="fwd"]');
      if (!btn) return;
      const dir = btn.dataset.rp === 'back' ? -1 : 1;
      state.heldAt = performance.now();
      stopHold();
      seekTo(state.t + dir * 1);
      holdTimer = setInterval(() => {
        if (!state.clip) return stopHold();
        if (dir < 0 && state.t <= 0) return stopHold();
        if (dir > 0 && state.t >= state.clip.duration) return stopHold();
        seekTo(state.t + dir * 0.5);
      }, 110);
    },
    { passive: true }
  );
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    root.addEventListener(ev, stopHold);
  }

  el.seek.addEventListener('pointerdown', () => {
    state.dragging = true;
  });
  el.seek.addEventListener('input', () => {
    if (!state.clip) return;
    const frac = Number(el.seek.value) / 1000;
    state.playing = false;
    seekTo(frac * state.clip.duration);
  });
  const endDrag = () => {
    state.dragging = false;
  };
  el.seek.addEventListener('pointerup', endDrag);
  el.seek.addEventListener('pointercancel', endDrag);
  el.seek.addEventListener('change', endDrag);

  window.addEventListener('keyup', (e) => {
    state.keys[e.code] = false;
  });

  window.addEventListener('keydown', (e) => {
    if (!state.active) return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.code === 'ArrowLeft') {
      seekTo(state.t - 0.5);
    } else if (e.code === 'ArrowRight') {
      seekTo(state.t + 0.5);
    } else if (e.code === 'KeyW' || e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD' || e.code === 'KeyQ' || e.code === 'KeyE') {
      state.keys[e.code] = true;
      e.preventDefault();
    } else if (e.code === 'KeyR') {
      restart();
    } else if (e.code === 'Escape') {
      if (!el.sheet.hidden) el.sheet.hidden = true;
      else close();
    }
  });

  /* ------------------------------------------------------------------- api */

  function captureCamera() {
    return {
      p: [camera.position.x, camera.position.y, camera.position.z],
      q: [camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w],
      fov: camera.fov,
      zoom: camera.zoom ?? 1,
      near: camera.near,
      far: camera.far,
      aspect: camera.aspect,
    };
  }

  function restoreCamera() {
    const c = state.camRestore;
    if (!c) return;
    state.camRestore = null;
    camera.position.set(c.p[0], c.p[1], c.p[2]);
    camera.quaternion.set(c.q[0], c.q[1], c.q[2], c.q[3]);
    if (Number.isFinite(c.fov)) camera.fov = c.fov;
    if (Number.isFinite(c.zoom)) camera.zoom = c.zoom;
    if (Number.isFinite(c.near)) camera.near = c.near;
    if (Number.isFinite(c.far)) camera.far = c.far;
    if (Number.isFinite(c.aspect)) camera.aspect = c.aspect;
    if (typeof camera.updateProjectionMatrix === 'function') camera.updateProjectionMatrix();
    if (typeof camera.updateMatrixWorld === 'function') camera.updateMatrixWorld(true);
  }

  /** Hand every borrowed mesh and the camera back exactly as they were found. */
  function restoreScene() {
    const refreshers = [];
    if (state.restore) {
      for (const r of state.restore) {
        const m = r.mesh;
        m.position.set(r.p[0], r.p[1], r.p[2]);
        m.quaternion.set(r.q[0], r.q[1], r.q[2], r.q[3]);
        if (r.s && m.scale && typeof m.scale.set === 'function') m.scale.set(r.s[0], r.s[1], r.s[2]);
        const subject = r.subject;
        if (subject && subject.setVisible) {
          try { subject.setVisible(r.v); } catch (e) { m.visible = r.v; }
        } else {
          m.visible = r.v;
        }
        const fn = subject && (subject.restore || subject.finish);
        if (fn && !refreshers.includes(fn)) refreshers.push(fn);
      }
      state.restore = null;
    }
    // Rebuild skeleton matrices once every bone is back on its saved pose.
    for (const fn of refreshers) {
      try { fn(); } catch (e) { /* restore must finish even if a rig is gone */ }
    }
    restoreCamera();
  }

  function open(clip, meta = {}) {
    if (!clip) return false;
    // Switching clips while already open: put the previous borrow back first so
    // the new restore snapshot cannot capture a replay-modified pose.
    if (state.active) restoreScene();
    state.clip = clip;
    // remember where every borrowed mesh stands, so the run can be handed back
    // exactly as it was found — a finished run included, and a run still in
    // progress most of all: its physics pose must survive a look at the replay
    state.restore = [];
    for (const s of clip.subjects || []) {
      if (!s || !s.mesh) continue;
      const m = s.mesh;
      let v = m.visible;
      if (s.getVisible) {
        try { v = s.getVisible() !== false; } catch (e) { v = m.visible !== false; }
      }
      state.restore.push({
        subject: s,
        mesh: m,
        p: [m.position.x, m.position.y, m.position.z],
        q: [m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w],
        s: m.scale && typeof m.scale.set === 'function' ? [m.scale.x, m.scale.y, m.scale.z] : null,
        v,
      });
    }
    state.camRestore = captureCamera();
    state.onEvent = typeof meta.onEvent === 'function' ? meta.onEvent : state.onEvent;
    if (typeof meta.onApply === 'function') state.onApply = meta.onApply;
    if (Array.isArray(meta.runs)) state.runs = meta.runs;
    if (typeof meta.runIndex === 'number') state.runIndex = meta.runIndex;
    state.t = 0;
    state.playing = true;
    state.speed = 1;
    state.follow = true;
    state.free = false;
    state.mode = 'follow';
    state.best = null;
    state.bestOn = false;
    state.bestPlay = null;
    state.bestCam = null;
    state.turn = 0;
    state.shot = -1;
    el.sheet.hidden = true;
    root.hidden = false;
    closeCamMenu();
    state.active = true;
    host.classList.add('replay-open');
    buildRuns();
    clearEvents();
    resetEvents(0);
    state.recent = [];
    buildMarks();
    buildMoments();
    // phase 12: offer the short view only when the clip has a moment worth it
    state.best = findBestMoment(clip);
    if (el.best) {
      el.best.hidden = !state.best;
      el.best.classList.remove('on');
    }
    buildEventList();
    renderStorage();
    snapRig();
    el.meta.textContent =
      meta.label || `LAUNCH ${(clip.meta && clip.meta.turn) || 1} · ${clip.duration.toFixed(1)}S`;
    el.save.hidden = true;
    el.download.hidden = false;
    applyAt(0);
    placeCamera();
    syncUI(true);
    setMin(minPref);
    showHint();
    return true;
  }

  function close() {
    if (!state.active) return;
    if (state.exportState) cancelExport();
    // hand the meshes and camera back in the exact state they were found in,
    // whatever point of the clip the playhead was showing
    restoreScene();
    clearEvents();
    state.active = false;
    state.clip = null;
    leaveBest();
    state.best = null;
    if (el.best) el.best.hidden = true;
    state.turn = 0;
    state.pointers.clear();
    clearTimeout(hintTimer);
    closeCamMenu();
    el.sheet.hidden = true;
    root.hidden = true;
    el.save.hidden = true;
    // the exported video can be several megabytes: let it go with the studio
    if (state.blobUrl) {
      try { URL.revokeObjectURL(state.blobUrl); } catch (e) { /* nothing left to revoke */ }
      state.blobUrl = null;
    }
    state.blob = null;
    if (el.preview) {
      try { el.preview.pause(); } catch (e) { /* not playing */ }
      el.preview.removeAttribute('src');
      if (typeof el.preview.load === 'function') {
        try { el.preview.load(); } catch (e) { /* nothing to reload */ }
      }
      el.preview.hidden = true;
    }
    host.classList.remove('replay-open');
    if (onExit) onExit();
  }

  /** One frame while the studio is open. The game's own loop does nothing else. */
  function update(dt) {
    const clip = state.clip;
    if (!clip) return;
    // playback is timed by the wall clock, not by the physics step: on a slow
    // device the clip still takes as long as the run did
    const step = Math.min(0.5, Math.max(0, dt));
    stepRig(step);
    flyStep(step);
    // the turn arrows: a smooth swing round the pivot, in free camera only
    if (state.mode === 'free' && state.turn) {
      state.yaw = wrapAngle(state.yaw + state.turn * TURN_RATE * step);
    }
    if (state.playing) {
      const from = state.t;
      // An export is captured one rendered frame at a time. Advancing the playhead
      // by the wall clock lets it race ahead of the recorder on a slow device, which
      // leaves the file holding a couple of stills instead of the run. Capping the
      // step at one capture frame puts every moment of the clip in the file; on a
      // device that cannot draw 30 fps the file simply plays slower than life.
      let adv = step;
      const cap = state.exportState;
      if (cap) {
        adv = Math.min(step, 1 / EXPORT_FPS);
        const at = performance.now();
        if (cap.lastCaptureAt) {
          cap.captureGap += at - cap.lastCaptureAt;
          cap.captures += 1;
        }
        cap.lastCaptureAt = at;
      }
      state.t += adv * state.speed;
      // the short view stops at the end of its window; the full replay is untouched
      if (state.bestPlay && state.playing && state.t >= state.bestPlay.end - 1e-4) {
        state.t = Math.max(state.bestPlay.start, Math.min(clip.duration, state.bestPlay.end));
        state.playing = false;
        state.bestPlay = null;
        state.bestOn = false;
        if (el.best) el.best.classList.remove('on');
        releaseBestCam();
      }
      if (state.t >= clip.duration) {
        state.t = clip.duration;
        state.playing = false;
        // the playhead can only reach the end during an export when the export was
        // asked for the whole run: finish the file rather than throwing it away
        if (state.exportState) stopExport();
      }
      applyAt(state.t);
      // the run's own events, put back on screen at the moment they happened
      pumpEvents(from, state.t);
      syncUI();
      const job = state.exportState;
      if (job) {
        if (state.t >= job.to) {
          state.t = job.to;
          applyAt(state.t);
          stopExport();
        } else if (job.track && job.track.requestFrame) {
          // every rendered frame goes into the file, at the pace the device can draw
          try { job.track.requestFrame(); } catch (e) { /* track gone */ }
        }
        updateProgress();
      }
    }
    placeCamera();
  }

  function targetReportPos(m) {
    if (m && m.isBone && m.matrixWorld) {
      const e = m.matrixWorld.elements;
      return [e[12], e[13], e[14]];
    }
    return [m.position.x, m.position.y, m.position.z];
  }

  return {
    open,
    close,
    update,
    /** live until the studio is closed; main.js skips the sim while true */
    get active() {
      return state.active;
    },
    get captureSupported() {
      return captureSupported();
    },
    // test and diagnostics surface
    debug() {
      return {
        active: state.active,
        t: +state.t.toFixed(2),
        playing: state.playing,
        speed: state.speed,
        follow: state.follow,
        free: state.free,
        mode: state.mode,
        moments: state.moments.map((m) => ({ key: m.key, t: Number(m.t.toFixed(2)), label: m.label, detail: m.detail })),
        best: state.best
          ? {
              id: state.best.id,
              start: state.best.start,
              end: state.best.end,
              anchorT: state.best.anchorT,
              consequenceT: state.best.consequenceT,
              cause: state.best.cause,
              score: state.best.score,
              anchor: state.best.anchor,
              consequence: state.best.consequence,
            }
          : null,
        bestOn: state.bestOn,
        bestShown: el.best ? !el.best.hidden : false,
        bestCam: !!state.bestCam,
        pivot: [+state.pinned.x.toFixed(2), +state.pinned.y.toFixed(2), +state.pinned.z.toFixed(2)],
        stick: [+state.stick.x.toFixed(2), +state.stick.y.toFixed(2)],
        stickShown: el.stick ? !el.stick.hidden : false,
        lift: state.lift,
        liftShown: el.lift ? !el.lift.hidden : false,
        sheet: !el.sheet.hidden,
        duration: state.clip ? +state.clip.duration.toFixed(2) : 0,
        frames: state.clip ? state.clip.frames : 0,
        subjects: state.clip ? state.clip.subjects.filter((s) => s.live).length : 0,
        bytes: state.clip ? state.clip.bytes : 0,
        events: state.clip ? state.clip.events.length : 0,
        recent: state.recent.map((ev) => (ev.text ? `${ev.type}:${ev.text}` : ev.type)),
        score: state.clip ? state.clip.score[frameAt(state.t)] || 0 : 0,
        runs: state.runs.length,
        runIndex: state.runIndex,
        // where the watched flyer's mesh actually is right now: the proof that
        // playback drives the scene rather than the physics
        focus: (() => {
          const m = state.clip && state.clip.focus && state.clip.focus.mesh;
          if (!m) return null;
          const p = targetReportPos(m);
          return [+p[0].toFixed(2), +p[1].toFixed(2), +p[2].toFixed(2)];
        })(),
        // the pose playback has just written onto the targets, plus a checksum of
        // every moving subject: two identical hashes mean the same world state
        pose: (() => {
          const out = [];
          const cl = state.clip;
          if (cl) {
            for (const s of cl.subjects) {
              if (!s.live) continue;
              const p = targetReportPos(s.mesh);
              out.push([s.kind, +p[0].toFixed(3), +p[1].toFixed(3), +p[2].toFixed(3)]);
              if (out.length >= 12) break;
            }
          }
          return out;
        })(),
        poseHash: (() => {
          let h = 0;
          const cl = state.clip;
          if (cl) {
            for (const s of cl.subjects) {
              if (!s.live) continue;
              const p = targetReportPos(s.mesh);
              h += p[0] + p[1] * 7 + p[2] * 13 + (s.mesh.visible === false ? 0 : 0.5);
            }
          }
          return +h.toFixed(4);
        })(),
        // interpolated recorded world pose for every live flyer part at the
        // playhead: the truth the visible bones must match
        recordedParts: (() => {
          const cl = state.clip;
          if (!cl) return [];
          const out = { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
          const rows = [];
          for (const s of cl.subjects) {
            if (!s.live || s.kind !== 'part') continue;
            sampleSubject(s, state.t, out);
            rows.push({
              name: s.mesh.name || '',
              p: [+out.px.toFixed(4), +out.py.toFixed(4), +out.pz.toFixed(4)],
              q: [+out.qx.toFixed(5), +out.qy.toFixed(5), +out.qz.toFixed(5), +out.qw.toFixed(5)],
            });
          }
          return rows;
        })(),
        cam: [+camera.position.x.toFixed(2), +camera.position.y.toFixed(2), +camera.position.z.toFixed(2)],
        yaw: +state.yaw.toFixed(2),
        dist: +state.dist.toFixed(1),
      };
    },
    seek: seekTo,
  };
}
