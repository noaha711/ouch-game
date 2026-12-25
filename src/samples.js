// The recorded sound library.
//
// Everything under public/audio is a real recording, all of it CC0 (public
// domain) — see AUDIO-CREDITS.md for the pack it came from. The synth in
// audio.js is still there, and still the fallback: a synthesised thump can say
// "something hit", but only a recording says "a crate of oranges". Where the
// library has a sound, it is played; where it does not (or where the buffer has
// not arrived yet), the synth answers instead and the game never goes silent.
//
// Files are grouped by family and, inside a family, by variant. A variant is a
// set of interchangeable takes: three wood impacts, six glass shatters. The
// player should never hear the same take twice in a row if a second one exists.

import { AUDIO_LIBRARY as LIBRARY } from './audio-library.js';

/** Group order for loading: what a turn needs first, ambience last. */
export const LOAD_ORDER = ['voice', 'sling', 'air', 'body', 'impacts', 'breaks', 'dst', 'veh', 'nat', 'fx', 'uj', 'wp', 'ui', 'coins', 'cash', 'water', 'ambience'];

/**
 * The variant key for a library entry, from its file name:
 *   impactWood_heavy_000  -> impacts:wood_h
 *   footstep_concrete_000 -> impacts:step_concrete
 *   brk_glass_breaking_01 -> breaks:glass_breaking
 *   crash_explosion       -> breaks:explosion
 *   water_splash_03       -> water:splash
 *   ui_click_001          -> ui:click
 *   coin_chipsStack1      -> coins:chipsStack
 *   amb_city_traffic      -> ambience:city_traffic
 */
export function variantKey(entry) {
  const name = String(entry.name || '');
  const group = entry.group;
  if (group === 'impacts') {
    const step = /^footstep_([a-z]+)_\d+$/i.exec(name);
    if (step) return `impacts:step_${step[1].toLowerCase()}`;
    const hit = /^impact([A-Za-z]+)_(heavy|medium|light)_\d+$/.exec(name);
    if (hit) return `impacts:${hit[1].toLowerCase()}_${hit[2][0].toLowerCase()}`;
    return null;
  }
  // music is a whole track keyed by its own name, not a numbered take
  if (group === 'music') return `music:${name.replace(/^music_/, '')}`;
  const stripped = name.replace(/^(voice|sl|air|body|brk|crash|dst|veh|nat|fx|uj|wp|water|ui|coin|cash|amb)_/, '').replace(/_?\d+$/, '');
  return stripped && stripped !== name ? `${group}:${stripped}` : null;
}

/** Every variant the library offers, as a map of key -> takes. */
export function indexLibrary(library = LIBRARY) {
  const index = new Map();
  for (const entry of library) {
    const key = variantKey(entry);
    if (!key) continue;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(entry);
    // voices are also indexed by gender, so a caller can ask for "a male grunt"
    // and never be handed the other pool
    const gender = entry.group === 'voice' ? takeGender(entry.name) : null;
    if (gender) {
      const gendered = `${key}:${gender}`;
      if (!index.has(gendered)) index.set(gendered, []);
      index.get(gendered).push(entry);
    }
  }
  return index;
}

/**
 * Who each recorded voice take belongs to. A scream is not interchangeable: a
 * man with a woman's scream reads as a bug, not a joke. The tags come from the
 * source packs (see AUDIO-CREDITS.md), not from guessing, and new takes are
 * added here when they join the library.
 */
export const VOICE_TAKES = {
  // qubodup, "15 vocal male strain / hurt / pain / jump"
  voice_grunt_01: 'male', voice_grunt_02: 'male', voice_grunt_03: 'male', voice_grunt_04: 'male',
  voice_pain_01: 'male', voice_pain_02: 'male', voice_pain_03: 'male',
  // Nocturnal_Vanguard, "Female hurt grunts and groans"
  voice_grunt_05: 'female', voice_grunt_06: 'female',
  voice_pain_04: 'female', voice_pain_05: 'female',
  // BigSoundBank cry of pain, "argh of a man"
  voice_pain_06: 'male',
  // WuxiaScrub and Nocturnal_Vanguard female scream packs
  voice_scream_01: 'female', voice_scream_02: 'female', voice_scream_03: 'female',
  voice_scream_04: 'female', voice_scream_05: 'female', voice_scream_06: 'female',
  // BigSoundBank breathless man / woman
  voice_surprise_01: 'male', voice_surprise_02: 'male',
  voice_surprise_03: 'female', voice_surprise_04: 'female',
  voice_swim_01: 'male', voice_swim_02: 'female',
  // HaelDB, "Male grunt/yelling sounds" (CC0), plus the Wilhelm yell
  voice_yell_01: 'male', voice_yell_02: 'male', voice_yell_03: 'male',
  voice_yell_04: 'male', voice_yell_05: 'male', voice_yell_06: 'male', voice_yell_07: 'male',
};

/** The gender a take was recorded as, or null for a take that is not a voice. */
export function takeGender(name) {
  return VOICE_TAKES[name] || null;
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * The sample bank. Decodes on demand in the background, plays one-shots through
 * the same buses as the synth, and streams ambience instead of decoding a
 * minute of stereo into memory.
 */
export function createSampleBank({
  ctx,
  busOf,
  allow = () => true,
  library = LIBRARY,
  baseUrl = '',
  concurrency = 4,
} = {}) {
  const index = indexLibrary(library);
  const buffers = new Map();
  const failed = new Set();
  const playing = new Set();
  const loops = new Set();
  const loopCache = new Map();
  let started = false;
  let finished = false;
  let plays = 0;
  let bufferLoops = 0;        // decoded loops running (flight wind), unlike streamed ambience

  if (!ctx) {
    return { load() {}, loadGroup() {}, play: () => false, loop: () => null, loopBuffer: () => null, ready: () => false, status: () => ({ loaded: 0, total: index.size, failed: 0, plays: 0 }) };
  }

  // Ambience is streamed by loop() instead of decoded: a minute of stereo is
  // 20 MB of PCM, and it is only ever played as a bed. The two level-only packs
  // (Urban Jungle `uj` and Splash World `wp`) are also deferred: each is about
  // 20 MB of PCM that the menu and the other levels never use. They decode the
  // first time their level asks for a sound, while the shared sounds still load
  // up front in family order so the first turn is ready quickly.
  const LAZY_GROUPS = new Set(['uj', 'wp']);
  const queue = [];
  const queuedGroups = new Set();
  const queuedTakes = new Set();
  let running = 0;
  let pumping = false;

  function enqueueGroup(group, front = false) {
    if (queuedGroups.has(group)) return false;
    queuedGroups.add(group);
    const takes = [];
    for (const [key, list] of index) {
      if (!key.startsWith(`${group}:`)) continue;
      for (const take of list) {
        // Voices are also indexed by gender, so the same take can appear under
        // two keys. Queue each recording once so it is never fetched twice.
        if (queuedTakes.has(take.name)) continue;
        queuedTakes.add(take.name);
        takes.push(take);
      }
    }
    if (front) queue.unshift(...takes);
    else queue.push(...takes);
    return true;
  }

  function triggerGroup(key) {
    const group = String(key || '').split(':')[0];
    if (LAZY_GROUPS.has(group)) loadGroup(group);
  }

  function pump() {
    if (pumping) return;
    pumping = true;
    while (running < Math.max(1, concurrency) && queue.length) {
      const take = queue.shift();
      if (buffers.has(take.name) || failed.has(take.name)) continue;
      running += 1;
      (async () => {
        try {
          const res = await fetch(baseUrl + take.file);
          if (!res.ok) throw new Error(`http ${res.status}`);
          const bytes = await res.arrayBuffer();
          buffers.set(take.name, await ctx.decodeAudioData(bytes));
        } catch (e) {
          failed.add(take.name);
        } finally {
          running -= 1;
          pump();
        }
      })();
    }
    pumping = false;
    if (started && running === 0 && queue.length === 0) finished = true;
  }

  for (const group of LOAD_ORDER) {
    if (group === 'ambience' || LAZY_GROUPS.has(group)) continue;
    enqueueGroup(group);
  }

  /** Fetch and decode every take, in priority order, a few at a time. */
  function load() {
    if (started) return;
    started = true;
    if (!queue.length) {
      finished = true;
      return;
    }
    pump();
  }

  /** Decode one deferred level pack when that level first needs it. */
  function loadGroup(group) {
    if (!LAZY_GROUPS.has(group) || queuedGroups.has(group)) return;
    // Put the active level's pack ahead of the shared takes still waiting, so
    // its ambience and cues do not sit behind the whole library.
    enqueueGroup(group, true);
    if (started) {
      finished = false;
      pump();
    }
  }

  /** The takes of a variant that are decoded and ready to play. */
  function readyTakes(key) {
    const takes = index.get(key);
    if (!takes) return [];
    return takes.filter((take) => buffers.has(take.name));
  }

  /**
   * Play one take of a variant. Returns false when nothing could be played, so
   * the caller can fall back to the synth. `bus` is a mixer bus name, `pan` is
   * -1..1, `rate` shifts pitch (and length), `jitter` adds take-to-take variance
   * so a repeated sound never lands on exactly the same pitch.
   */
  function play(key, {
    gain = 1, rate = 1, pan = 0, bus = 'sfx', priority = 1, jitter = 0.05, delay = 0, reserve = true, choose = null,
  } = {}) {
    if (!ctx || ctx.state !== 'running') return false;
    const takes = readyTakes(key);
    if (!takes.length) {
      triggerGroup(key);
      return false;
    }
    // `choose` pins a take: a character keeps its own voice without repeating
    // the same recording as its neighbour. Without it, the pool rotates at random.
    const take = choose === null
      ? takes[(Math.random() * takes.length) | 0]
      : takes[Math.abs(Math.floor(choose)) % takes.length];
    const buffer = buffers.get(take.name);
    if (!buffer) return false;
    const dur = buffer.duration / Math.max(0.5, rate);
    if (reserve && !allow(dur + delay, priority)) return false;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = clamp(rate * (1 + rnd(-jitter, jitter)), 0.5, 2);
    const g = ctx.createGain();
    // A recording starts and ends wherever the take happens to be cut, which is
    // rarely at zero: without these two ramps every hit lands with a click. 8 ms
    // in is short enough to keep a transient sharp, and the same fade out means
    // a one-shot never chops off mid-waveform.
    const target = clamp(gain * (take.gain || 1), 0.0001, 4);
    const t0 = ctx.currentTime + Math.max(0, delay);
    const rampIn = Math.min(0.008, dur * 0.2);
    const rampOut = Math.min(0.02, dur * 0.25);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(target, t0 + rampIn);
    g.gain.setValueAtTime(target, t0 + Math.max(rampIn, dur - rampOut));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let tail = g;
    if (pan) {
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (p) {
        p.pan.value = clamp(pan, -1, 1);
        g.connect(p);
        tail = p;
      }
    }
    const dest = busOf(bus);
    if (!dest) return false;
    src.connect(g);
    tail.connect(dest);
    try {
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    } catch (e) {
      return false;
    }
    plays += 1;
    playing.add(src);
    src.onended = () => { playing.delete(src); };
    return true;
  }

  /**
   * Loop a recording as a bed (ambience). Streamed through a media element
   * rather than decoded: a minute of stereo pool noise is 20 MB of PCM, and the
   * phone has better uses for that. Returns a handle, or null when the file is
   * missing or the browser refuses to start it before a gesture.
   */
  function loop(key, { gain = 1, bus = 'amb', fade = 1.4 } = {}) {
    const takes = index.get(key);
    if (!ctx || !takes || !takes.length || typeof Audio === 'undefined') return null;
    const el = new Audio(baseUrl + takes[0].file);
    el.loop = true;
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    el.setAttribute('playsinline', '');
    let node;
    try {
      node = ctx.createMediaElementSource(el);
    } catch (e) {
      return null;
    }
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    node.connect(g);
    g.connect(busOf(bus));
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.max(0.05, fade));
    const start = () => {
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    };
    start();
    // a bed whose first play() lands before the element has any data would
    // otherwise stay silent for good: try once more as soon as it can play
    el.addEventListener('canplay', start);
    let stopped = false;
    loops.add(g);
    return {
      setGain(v) {
        if (ctx) g.gain.setTargetAtTime(Math.max(0.0001, v), ctx.currentTime, 0.3);
      },
      /** Hold the bed where it is. The element keeps its position and its
       *  buffer, so resuming costs nothing and never starts a second copy. */
      pause() {
        if (stopped) return;
        try { el.pause(); } catch (e) { /* already gone */ }
      },
      resume() {
        if (stopped) return;
        start();
      },
      playing() {
        return !stopped && !el.paused && !el.ended;
      },
      position() {
        return el.currentTime || 0;
      },
      duration() {
        return Number.isFinite(el.duration) ? el.duration : 0;
      },
      /** Jump inside the bed. Used by the diagnostics to reach the seam. */
      seek(t) {
        if (stopped) return;
        try { el.currentTime = Math.max(0, Number(t) || 0); } catch (e) { /* not seekable yet */ }
      },
      /** The element itself, for a caller that needs to watch the seam. */
      element() {
        return el;
      },
      stop() {
        if (stopped) return;
        stopped = true;
        loops.delete(g);
        const now = ctx.currentTime;
        try {
          g.gain.cancelScheduledValues(now);
          g.gain.setTargetAtTime(0.0001, now, 0.25);
        } catch (e) { /* context gone */ }
        setTimeout(() => {
          try { el.pause(); el.src = ''; } catch (e) { /* already gone */ }
        }, Math.max(400, fade * 1200));
      },
    };
  }

  /**
   * A seamless loop from a decoded take, for wind and rolling beds. The tail is
   * folded back over the head with a short crossfade and the result is cached,
   * so the seam is gone before the source ever reaches the mixer. Returns null
   * until that take has decoded, which lets the caller keep its synth fallback.
   */
  function loopBuffer(key, { fade = 0.45, gain = 0.0001, bus = 'sfx' } = {}) {
    if (!ctx) return null;
    const takes = readyTakes(key);
    if (!takes.length) {
      triggerGroup(key);
      return null;
    }
    const take = takes[0];
    let buf = loopCache.get(take.name);
    if (!buf) {
      const src = buffers.get(take.name);
      if (!src) return null;
      const fold = Math.max(64, Math.min(Math.floor(fade * src.sampleRate), Math.floor(src.length / 3)));
      buf = ctx.createBuffer(src.numberOfChannels, src.length - fold, src.sampleRate);
      for (let ch = 0; ch < src.numberOfChannels; ch += 1) {
        const s = src.getChannelData(ch);
        const d = buf.getChannelData(ch);
        d.set(s.subarray(0, d.length));
        // the last `fold` samples dissolve into the first `fold` samples
        for (let i = 0; i < fold; i += 1) {
          const t = i / fold;
          d[i] = s[i] * t + s[d.length + i] * (1 - t);
        }
      }
      loopCache.set(take.name, buf);
    }
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.loop = true;
    const g = ctx.createGain();
    g.gain.value = Math.max(0.0001, gain);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) {
      node.connect(g);
      g.connect(pan);
      pan.connect(busOf(bus));
    } else {
      node.connect(g);
      g.connect(busOf(bus));
    }
    try {
      node.start();
    } catch (e) {
      return null;
    }
    let stopped = false;
    bufferLoops += 1;
    const handle = {
      setLevel(v, tau = 0.12) {
        if (ctx) g.gain.setTargetAtTime(Math.max(0.0001, v), ctx.currentTime, tau);
      },
      setRate(r) {
        if (node.playbackRate) node.playbackRate.setTargetAtTime(clamp(r, 0.5, 2), ctx.currentTime, 0.15);
      },
      setPan(p) {
        if (pan) pan.pan.setTargetAtTime(clamp(p, -1, 1), ctx.currentTime, 0.12);
      },
      stop() {
        if (stopped) return;
        stopped = true;
        bufferLoops -= 1;
        try {
          g.gain.cancelScheduledValues(ctx.currentTime);
          g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.09);
          node.stop(ctx.currentTime + 0.4);
        } catch (e) { /* already gone */ }
      },
    };
    return handle;
  }

  function ready(key) {
    return readyTakes(key).length > 0;
  }

  function status() {
    return {
      ready: finished,
      loaded: buffers.size,
      failed: failed.size,
      variants: index.size,
      playing: playing.size,
      loops: loops.size,
      bufferLoops,
      plays,
    };
  }

  return { load, loadGroup, play, loop, loopBuffer, ready, status };
}
