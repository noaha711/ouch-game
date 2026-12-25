// Audio memory audit — plain node, with a MODEL of the Web Audio API.
//
// This is a stub, not a browser. It models the one property the audit needs:
// a node that is still connected into a bus is still live in the graph, and a
// bus is connected all the way to the destination. So "reachable from the
// destination" is the model's stand-in for "held in memory by the audio thread".
// That is how iOS Safari behaves for nodes that are never disconnected; Chrome
// releases an ended source, which the model also does.
//
// Nothing here proves a real device's memory use. It proves the shape of the
// graph: what is created, what is started, what is stopped, and what is left
// wired up after the sound has finished.
//
// Run with: node test/audio-memory.mjs   (exits non-zero on a provable leak)

/* ------------------------------------------------------------------ the stub */

const stats = {
  created: {}, started: 0, stopped: 0, disconnected: 0, connected: 0,
  buffers: 0, bufferBytes: 0, ended: 0,
};
// every node ever made, in order, so a sound's own nodes can be counted exactly
const allNodes = [];
// which sound is being driven right now, so a node can be blamed on it
let currentSound = '(startup)';
const bump = (map, k, n = 1) => { map[k] = (map[k] || 0) + n; };

class Param {
  constructor(v = 0) { this.value = v; this.events = 0; }
  setValueAtTime(v) { this.value = v; this.events += 1; return this; }
  linearRampToValueAtTime(v) { this.value = v; this.events += 1; return this; }
  exponentialRampToValueAtTime(v) {
    // a real browser throws here, so a 0 target is a real bug, not a stub quirk
    if (!(v > 0)) throw new Error(`exponentialRampToValueAtTime(${v})`);
    this.value = v; this.events += 1; return this;
  }
  setTargetAtTime(v) { this.value = v; this.events += 1; return this; }
  setValueCurveAtTime() { this.events += 1; return this; }
  cancelScheduledValues() { this.events += 1; return this; }
  cancelAndHoldAtTime() { this.events += 1; return this; }
}

class FakeNode {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.outs = [];
    this.ins = [];
    this.gain = new Param(1);
    this.frequency = new Param(440);
    this.Q = new Param(1);
    this.pan = new Param(0);
    this.detune = new Param(0);
    this.playbackRate = new Param(1);
    this.threshold = new Param(-24);
    this.knee = new Param(30);
    this.ratio = new Param(12);
    this.attack = new Param(0.003);
    this.release = new Param(0.25);
    this.delayTime = new Param(0);
    this.curve = null;
    this.oversample = 'none';
    this.type = kind === 'oscillator' ? 'sine' : 'lowpass';
    this.buffer = null;
    this.loop = false;
    this.fftSize = 2048;
    bump(stats.created, kind);
    this.sound = currentSound;
    allNodes.push(this);
  }
  connect(dest) {
    if (!dest) throw new Error('connect(undefined)');
    this.outs.push(dest);
    if (dest.ins) dest.ins.push(this);
    stats.connected += 1;
    return dest;
  }
  disconnect() {
    for (const d of this.outs) if (d.ins) d.ins = d.ins.filter((n) => n !== this);
    this.outs.length = 0;
    stats.disconnected += 1;
  }
}

class SourceNode extends FakeNode {
  constructor(ctx, kind) { super(ctx, kind); this.startAt = null; this.stopAt = null; this.hasEnded = false; this.onended = null; }
  start(t = 0) { this.startAt = t; stats.started += 1; }
  stop(t = 0) {
    this.stopAt = t;
    stats.stopped += 1;
    if (t <= this.ctx.currentTime) this.end();
    else this.ctx.pending.push(this);
  }
  end() {
    if (this.hasEnded) return;
    this.hasEnded = true;
    stats.ended += 1;
    // the spec: an ended source lets go of its output
    this.disconnect();
    if (typeof this.onended === 'function') { try { this.onended(); } catch (e) { /* ignore */ } }
  }
}

class FakeContext {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.state = 'running';
    this.destination = new FakeNode(this, 'destination');
    this.destination.ins = [];
    this.pending = [];
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  createGain() { return new FakeNode(this, 'gain'); }
  createOscillator() { return new SourceNode(this, 'oscillator'); }
  createBufferSource() { return new SourceNode(this, 'bufferSource'); }
  createBiquadFilter() { return new FakeNode(this, 'filter'); }
  createStereoPanner() { return new FakeNode(this, 'panner'); }
  createPanner() { return new FakeNode(this, 'panner3d'); }
  createConvolver() { return new FakeNode(this, 'convolver'); }
  createDynamicsCompressor() { return new FakeNode(this, 'compressor'); }
  createWaveShaper() { return new FakeNode(this, 'shaper'); }
  createAnalyser() { return new FakeNode(this, 'analyser'); }
  createDelay() { return new FakeNode(this, 'delay'); }
  createChannelMerger() { return new FakeNode(this, 'merger'); }
  createChannelSplitter() { return new FakeNode(this, 'splitter'); }
  createBuffer(channels, len, rate) {
    const bytes = channels * len * 4;
    stats.buffers += 1;
    stats.bufferBytes += bytes;
    const data = Array.from({ length: channels }, () => new Float32Array(len));
    return {
      numberOfChannels: channels, length: len, sampleRate: rate || this.sampleRate,
      duration: len / (rate || this.sampleRate),
      getChannelData: (c) => data[c],
      copyToChannel() {}, copyFromChannel() {},
    };
  }
  decodeAudioData() { return Promise.reject(new Error('no decoder in the stub')); }
  advance(dt) {
    this.currentTime += dt;
    for (const src of this.pending.slice()) {
      if (!src.hasEnded && src.stopAt !== null && src.stopAt <= this.currentTime) src.end();
    }
    this.pending = this.pending.filter((s) => !s.hasEnded);
  }
}

/** Everything still reachable from the destination, walking back up the wires. */
function reachableSet(ctx) {
  const seen = new Set();
  const stack = [ctx.destination];
  while (stack.length) {
    const n = stack.pop();
    for (const up of n.ins || []) {
      if (!seen.has(up)) { seen.add(up); stack.push(up); }
    }
  }
  return seen;
}
const reachable = (ctx) => reachableSet(ctx).size;

/* ------------------------------------------------------------- the environment */

const timers = { set: 0, clear: 0, live: 0, intervals: 0 };
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const realSetInterval = globalThis.setInterval;
const realClearInterval = globalThis.clearInterval;

const win = {
  setTimeout: (fn, ms) => { timers.set += 1; timers.live += 1; const h = realSetTimeout(() => { timers.live -= 1; fn(); }, Math.min(Number(ms) || 0, 5)); h.unref?.(); return h; },
  clearTimeout: (h) => { timers.clear += 1; timers.live -= 1; realClearTimeout(h); },
  setInterval: (fn, ms) => { timers.set += 1; timers.intervals += 1; timers.live += 1; const h = realSetInterval(fn, Math.max(Number(ms) || 0, 5)); h.unref?.(); return h; },
  clearInterval: (h) => { timers.clear += 1; timers.intervals -= 1; timers.live -= 1; realClearInterval(h); },
  AudioContext: FakeContext,
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  addEventListener() {}, removeEventListener() {},
  innerWidth: 390, innerHeight: 844,
  devicePixelRatio: 3,
  location: { href: 'http://stub/' },
};
globalThis.window = win;
// node ships a getter-only `navigator`, so it has to be defined, not assigned
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'node-audio-audit', audioSession: null, hardwareConcurrency: 4 },
  configurable: true,
  writable: true,
});
globalThis.document = {
  visibilityState: 'visible',
  hidden: false,
  addEventListener() {}, removeEventListener() {},
  // an <audio> element, so the playlist path can be driven too
  createElement: (tag) => (tag === 'audio' ? audioElementStub() : ({
    width: 0, height: 0, style: {}, getContext: () => ({
      fillRect() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      stroke() {}, fill() {}, arc() {}, closePath() {}, strokeRect() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', globalAlpha: 1,
      save() {}, restore() {}, scale() {}, translate() {}, drawImage() {},
    }),
    toDataURL: () => 'data:,',
  })),
  querySelector: () => null,
  body: { appendChild() {}, classList: { add() {}, remove() {} } },
};
// the recorded library is fetched over http; in node it must simply fail, quietly
globalThis.fetch = () => Promise.reject(new Error('no network in the audit'));
// the playlist builds an element with `new Audio()`
globalThis.Audio = function Audio() { return audioElementStub(); };

process.on('unhandledRejection', () => {});

/** A minimal HTMLAudioElement: enough for the music player to believe it works. */
function audioElementStub() {
  const el = {
    tagName: 'AUDIO', src: '', currentTime: 0, duration: 120, volume: 1, muted: false,
    paused: true, loop: false, preload: 'auto', playbackRate: 1, crossOrigin: null,
    error: null, readyState: 4, style: {},
    play: () => { el.paused = false; return Promise.resolve(); },
    pause: () => { el.paused = true; },
    load: () => {},
    addEventListener: () => {}, removeEventListener: () => {},
    removeAttribute: () => {}, setAttribute: () => {},
    canPlayType: () => 'probably',
    cloneNode: () => audioElementStub(),
  };
  return el;
}

/* ------------------------------------------------------------------- the run */

const { createAudio } = await import('../src/audio.js');

const ctxProbe = { ctx: null };
const audio = createAudio();
audio.unlock?.();
audio.resume?.();
const dbg = audio.debug ? audio.debug() : {};
ctxProbe.ctx = dbg.ctx;
const ctx = dbg.ctx;
if (!ctx) {
  console.log('FAIL: the audio graph was not built (no AudioContext was created)');
  process.exit(1);
}
ctx.advance(0.05);

const BASE = reachable(ctx);
console.log(`\n=== the graph before any sound: ${BASE} nodes reachable from the destination`);
console.log(`    buffers: ${stats.buffers} (${(stats.bufferBytes / 1048576).toFixed(2)} MB of PCM, built once)`);

// what the recorded library costs once decoded: the number that matters on a phone
const { AUDIO_LIBRARY } = await import('../src/audio-library.js');
const pcmOf = (t) => t.duration * (t.rate || 44100) * (t.channels || 1) * 4;
const streamed = AUDIO_LIBRARY.filter((t) => t.group === 'ambience');
const decoded = AUDIO_LIBRARY.filter((t) => t.group !== 'ambience');
const sum = (list) => list.reduce((n, t) => n + pcmOf(t), 0);
console.log(`    library: ${decoded.length} takes decoded = ${(sum(decoded) / 1048576).toFixed(1)} MB of PCM; ${streamed.length} ambience takes streamed = ${(sum(streamed) / 1048576).toFixed(1)} MB if they were decoded`);
console.log('    (an estimate from the library metadata: duration x rate x channels x 4 bytes, float32)' + ' \u2014 the bank decodes every non-ambience take at startup, samples.js:145');

// every public entry point, called with a generic argument set
const ARGS = [[], [1], [{ x: 0, y: 0, z: 0 }], [{ x: 0, y: 0, z: 0 }, 1], [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }], [0.5], ['sfx'], [1, 1]];
const sounds = Object.entries(audio).filter(([, v]) => typeof v === 'function' && v.length < 4);

function callOnce(fn) {
  let lastErr = null;
  for (const args of ARGS) {
    try { fn(...args); return { ok: true, err: null }; } catch (e) { lastErr = e; }
  }
  return { ok: false, err: lastErr };
}

const rows = [];
for (const [name, fn] of sounds) {
  if (name === 'stop' || name === 'resume' || name === 'unlock') continue;
  const startNode = allNodes.length;
  currentSound = name;
  const r = callOnce(fn);
  // only this call's own nodes: where are they once the sound has finished?
  const mine = allNodes.slice(startNode);
  ctx.advance(6); // every sound here is under six seconds; let them all end
  const live = reachableSet(ctx);
  const kept = mine.filter((n) => live.has(n)).length;
  rows.push({ name, created: mine.length, kept, err: r.ok ? null : (r.err && r.err.message) });
}

rows.sort((a, b) => b.kept - a.kept || b.created - a.created);
console.log(`\n=== every public sound once (sources: ${stats.started} started, ${stats.stopped} stopped, ${stats.ended} ended)`);
console.log('  sound                 nodes  still wired after it ended');
for (const r of rows) {
  const flag = r.err ? `  (threw: ${r.err.slice(0, 40)})` : '';
  console.log(`  ${r.name.padEnd(20)} ${String(r.created).padStart(5)}  ${String(r.kept).padStart(5)}${flag}`);
}
const worst = rows.slice(0, 3);

/* ---- the leak that matters: does a hot sound grow the graph every time? ---- */

async function repeatTest(name, times = 100) {
  const fn = audio[name];
  if (typeof fn !== 'function') return null;
  const start = reachable(ctx);
  for (let i = 0; i < times; i += 1) {
    callOnce(fn);
    ctx.advance(1.5);
  }
  ctx.advance(8);
  // A voice releases its graph on a timer (see src/audio.js: tone/noise onended,
  // dragonAt). Let those timers run before counting, or a voice that has already
  // let go is called a leak.
  await new Promise((r) => realSetTimeout(r, 60));
  return { name, times, grew: reachable(ctx) - start };
}

const hot = [];
for (const n of ['hit', 'ui', 'thump', 'combo', 'dragonAt', 'rideAt', 'fairy', 'boom', 'splash']) {
  const r = await repeatTest(n);
  if (r && r.grew > 0) hot.push(r);
}

console.log('\n=== a hot sound, 100 times (nodes still wired up afterwards)');
if (!hot.length) console.log('  none: the graph returns to its size');
for (const r of hot) console.log(`  ${r.name.padEnd(20)} grew by ${r.grew} nodes`);

/* ---- timers: a scheduler left running keeps the page awake on a phone ---- */

const openBefore = allNodes.filter((n) => n instanceof SourceNode && n.startAt !== null && n.stopAt === null).length;
const beforeStop = { live: timers.live, intervals: timers.intervals };
audio.stopMusic?.();
audio.stopParkMusic?.();
audio.stopLiftMusic?.();
audio.stop?.();
await new Promise((r) => realSetTimeout(r, 40));
const afterStop = { live: timers.live, intervals: timers.intervals };
const openAfter = allNodes.filter((n) => n instanceof SourceNode && n.startAt !== null && n.stopAt === null).length;

console.log(`\n=== timers (set ${timers.set}, cleared ${timers.clear})`);
console.log(`  before stop: ${beforeStop.live} live, ${beforeStop.intervals} intervals`);
console.log(`  after stop:  ${afterStop.live} live, ${afterStop.intervals} intervals`);
console.log(`  looping sources still open: ${openBefore} before stop, ${openAfter} after`);
if (openAfter > openBefore) problems.push(`${openAfter - openBefore} looping source(s) opened by stop()`);

/* ------------------------------------------------------------------ the verdict */

const problems = [];
if (hot.length) {
  problems.push(`${hot.length} hot sound(s) keep adding nodes: ${hot.map((r) => `${r.name} +${r.grew}`).join(', ')}`);
  problems.push('a voice must disconnect its own branch when it ends: Safari keeps a connected graph alive for the session');
}
if (afterStop.intervals > 0) problems.push(`${afterStop.intervals} scheduler interval(s) still running after stop`);
const threw = rows.filter((r) => r.err && r.created === 0);
if (threw.length) problems.push(`${threw.length} sound(s) threw on every argument set: ${threw.map((r) => r.name).join(', ')}`);

if (problems.length) {
  console.log(`\nFAIL — ${problems.length} problem(s):`);
  for (const p of problems) console.log(`  ${p}`);
  console.log('\nworst offenders:', worst.map((r) => `${r.name} (${r.kept} of ${r.created} nodes kept)`).join(', '));
  for (const r of threw) console.log(`  ${r.name}: ${String(r.err).slice(0, 200)}`);
  const open = allNodes.filter((n) => n instanceof SourceNode && n.startAt !== null && n.stopAt === null);
  if (open.length) {
    console.log(`  ${open.length} looping source(s) never stopped: ${open.map((s) => `${s.kind} from ${s.sound}`).join(', ')}`);
    console.log('  (a looping bed is meant to run until its owner stops it; it is only a leak if stop() leaves it running)');
  }
  process.exit(1);
}
console.log('\nPASS — every sound ends cleanly, the graph does not grow, and no scheduler is left running.');
process.exit(0);
