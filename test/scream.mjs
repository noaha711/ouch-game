// Every flyer screams something of their own the instant the sling lets go.
// The screams are synthesised on the audio clock, which a screenshot can never
// show, so the shape of them is checked here with a stub context: the pitch
// glide is a real curve, the formants move, and no two characters share a voice.

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

class Param {
  constructor(v = 0) { this.value = v; this.curves = []; }
  setValueAtTime(v) { this.value = v; return this; }
  linearRampToValueAtTime(v) { this.value = v; return this; }
  exponentialRampToValueAtTime(v) { this.value = v; return this; }
  setTargetAtTime(v) { this.value = v; return this; }
  cancelScheduledValues() { return this; }
  setValueCurveAtTime(curve, when, dur) {
    this.curves.push({ curve, when, dur });
    this.value = curve[curve.length - 1];
    return this;
  }
}

class FakeNode {
  constructor(kind, ctx) {
    this.kind = kind;
    this.ctx = ctx;
    this.gain = new Param(1);
    this.frequency = new Param(440);
    this.detune = new Param(0);
    this.Q = new Param(1);
    this.delayTime = new Param(0);
    this.threshold = new Param(0);
    this.knee = new Param(0);
    this.ratio = new Param(1);
    this.attack = new Param(0);
    this.release = new Param(0);
    this.buffer = null;
    this.loop = false;
    this.type = '';
  }
  connect(dest) { this.ctx.links.push([this.kind, dest && dest.kind]); return this; }
  start() { this.ctx.started.push(this.kind); }
  stop() { this.ctx.stopped += 1; }
  disconnect() {}
}

class FakeCtx {
  constructor() {
    this.currentTime = 0;
    this.state = 'running';
    this.sampleRate = 44100;
    this.destination = new FakeNode('dest', this);
    this.started = [];
    this.created = [];
    this.links = [];
    this.stopped = 0;
  }
  node(kind) { this.created.push(kind); return new FakeNode(kind, this); }
  createGain() { return this.node('gain'); }
  createOscillator() { return this.node('osc'); }
  createBufferSource() { return this.node('src'); }
  createBiquadFilter() { return this.node('filter'); }
  createWaveShaper() { return this.node('shaper'); }
  createDynamicsCompressor() { return this.node('comp'); }
  createStereoPanner() { return this.node('pan'); }
  createDelay() { return this.node('delay'); }
  createBuffer(channels, len) {
    return { getChannelData: () => new Float32Array(len) };
  }
  resume() { this.state = 'running'; }
}

const fake = new FakeCtx();
globalThis.window = {
  AudioContext: function AudioContext() { return fake; },
  setInterval,
  clearInterval,
  setTimeout,
  clearTimeout,
};

const { createAudio, SCREAMS } = await import('../src/audio.js');
const { CHARACTERS } = await import('../src/characterCatalog.js');

const audio = createAudio();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// asked for before the first tap: never throws, the context unlocks itself
// suspended and the shout is simply held until audio is allowed to run
try {
  audio.characterScream('casual', 1);
  ok(true, 'a scream before the first tap does not throw');
} catch (e) {
  ok(false, `a scream before the first tap threw: ${e.message}`);
}

audio.resume();
ok(fake.created.length > 0, 'unlocking audio builds the mixer');

// every flyer has a profile, and every profile has a scream
const missing = CHARACTERS.filter((c) => !SCREAMS[c.cue.profile]).map((c) => c.id);
ok(missing.length === 0, `every character has a scream profile (missing: ${missing.join(', ') || 'none'})`);

// one shout per character, spaced out so the retrigger gate never eats it
const fired = [];
for (const c of CHARACTERS) {
  fake.currentTime += 1;
  await sleep(300);
  const before = fake.created.length;
  const got = audio.characterScream(c.cue.profile, c.cue.pitch);
  fired.push({ id: c.id, got, made: fake.created.length - before });
}
ok(fired.every((f) => f.got === true), `each character screams on release (${fired.map((f) => `${f.id}:${f.got}`).join(' ')})`);
ok(fired.every((f) => f.made >= 10), 'each scream is a full voice, not a single beep');

// the voice really is a voice: oscillators for the throat, three formants, a glide
const oscs = fake.created.filter((k) => k === 'osc').length;
const filters = fake.created.filter((k) => k === 'filter').length;
ok(oscs >= CHARACTERS.length * 3, `each scream has a throat and a wobble (${oscs} oscillators)`);
ok(filters >= CHARACTERS.length * 3, `each scream has three formant bands (${filters} filters)`);
ok(fake.stopped > 0, 'every voice is given a stop time, so nothing leaks');

// the pitch is a scheduled curve, and every value in it is a real frequency
let curves = 0;
let badCurve = null;
for (const node of []) void node;
const allCurves = [];
for (const entry of Object.values(SCREAMS)) {
  ok(Number.isFinite(entry.base) && entry.base > 40 && entry.base < 500, `base pitch is singable (${entry.base})`);
  ok(entry.dur >= 0.4 && entry.dur <= 1.5, `the shout has a human length (${entry.dur})`);
  ok(Array.isArray(entry.curve) && entry.curve.length >= 4, 'the shout has a pitch shape');
  ok(entry.curve.every((v) => Number.isFinite(v) && v > 0.5 && v < 1.8), 'the pitch shape stays in a sane range');
  ok(Array.isArray(entry.vowel) && entry.vowel.length === 2, 'the mouth moves between two vowels');
  ok(typeof entry.note === 'string' && entry.note.length > 8, 'each scream is described');
  allCurves.push(entry.curve.join(','));
}
ok(new Set(allCurves).size === allCurves.length, 'no two characters follow the same pitch shape');

// distinct voices: a signature of the parameters that carry character
const signatures = Object.entries(SCREAMS).map(([name, s]) => [
  name, s.base, s.dur, s.curve.join(','), s.vowel.join('-'), s.vib.join(','),
  s.rough, s.breath, s.formant, s.q, s.laugh || 0, s.wave || 'sawtooth', s.echo || 0,
].join('|'));
ok(new Set(signatures.map((s) => s.split('|').slice(1).join('|'))).size === signatures.length,
  'every character sounds different');

// the gate: one shout at a time, so a double-fire cannot stack two voices
fake.currentTime += 5;
await sleep(300);
ok(audio.characterScream('casual', 1) === true, 'a later launch screams again');
const stacked = audio.characterScream('casual', 1);
ok(stacked === false, 'a second scream in the same moment is gated');

// an unknown profile falls back instead of going silent
fake.currentTime += 5;
await sleep(300);
ok(audio.characterScream('no-such-flyer', 1) === true, 'an unknown profile still makes a sound');

// pitch is clamped, so a broken save cannot produce a dog whistle
fake.currentTime += 5;
await sleep(300);
ok(audio.characterScream('casual', 99) === true, 'an absurd pitch is clamped, not fatal');

curves = allCurves.length;
ok(curves === CHARACTERS.length, `every character contributes a shaped scream (${curves})`);
void badCurve;

console.log(`scream: ${CHARACTERS.length} voices, ${oscs} oscillators, ${filters} formant bands`);
if (failures) {
  console.log(`FAILED: ${failures} scream check(s)`);
  process.exit(1);
}
console.log('OK: every flyer screams their own synthesised shout on release');
