// Ambience is per level. The street and the water park keep the hand-written
// beds they were tuned with, and every level added after them has to bring its
// own spec: a level with no entry is caught here rather than going out with the
// sound of somebody else's weather.

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Param {
  constructor(v = 0) { this.value = v; }
  setValueAtTime(v) { this.value = v; return this; }
  linearRampToValueAtTime(v) { this.value = v; return this; }
  exponentialRampToValueAtTime(v) { this.value = v; return this; }
  setTargetAtTime(v) { this.value = v; return this; }
  cancelScheduledValues() { return this; }
}

class FakeNode {
  constructor(kind, ctx) {
    this.kind = kind;
    this.ctx = ctx;
    this.gain = new Param(1);
    this.frequency = new Param(440);
    this.detune = new Param(0);
    this.Q = new Param(1);
    this.threshold = new Param(0);
    this.knee = new Param(0);
    this.ratio = new Param(1);
    this.attack = new Param(0);
    this.release = new Param(0);
    this.pan = new Param(0);
    this.buffer = null;
    this.loop = false;
  }
  connect() { return this; }
  start() { this.ctx.started.push(this.kind); }
  stop() { this.ctx.stopped += 1; }
}

class FakeCtx {
  constructor() {
    this.currentTime = 0;
    this.state = 'running';
    this.sampleRate = 44100;
    this.destination = new FakeNode('dest', this);
    this.started = [];
    this.created = [];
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

const { LEVELS } = await import('../src/menu.js');
const { LEVEL_BEDS, ambienceFor, levelsMissingBeds } = await import('../src/level-ambience.js');
const { createAudio } = await import('../src/audio.js');

const audio = createAudio();

// --- the first two levels are untouched -------------------------------------------
ok(ambienceFor('downtown')?.kind === 'street', 'downtown still runs the hand-written street bed');
ok(ambienceFor('waterpark')?.kind === 'park', 'the water park still runs the hand-written pool bed');
for (const id of ['downtown', 'waterpark']) {
  const bed = LEVEL_BEDS[id];
  ok(!bed.layers && !bed.events, `${id} is not moved onto the spec engine, so its sound cannot drift`);
}
ok(
  ['daily', 'downtown', 'waterpark', 'themepark'].every((id) => !!LEVEL_BEDS[id]),
  'only the daily venue has joined the map, and it brings its own spec'
);
ok(LEVEL_BEDS.daily?.kind === 'custom', 'the daily launch runs on the spec engine, not on somebody else\'s bed');
ok(Array.isArray(LEVEL_BEDS.daily.layers) && LEVEL_BEDS.daily.layers.length >= 2, 'the fairground has its own layers');
ok(Array.isArray(LEVEL_BEDS.daily.events) && LEVEL_BEDS.daily.events.length > 0, 'and its own crowd');
ok(!LEVEL_BEDS.daily.events.some((e) => e[0] === 'splash'), 'the wheel booth does not sound like the water park');

// --- every level on the picker has one, and only its own --------------------------
ok(LEVELS.length >= 2, 'the picker still lists the levels');
ok(levelsMissingBeds().length === 0, 'every level on the picker has its own ambience');
ok(levelsMissingBeds([{ id: 'cityroof' }]).join() === 'cityroof', 'a new level with no bed is reported');
ok(ambienceFor('cityroof') === null, 'an unknown level gets no bed at all, never the street one');

// --- what a new level's spec actually does ----------------------------------------
{
  audio.resume();
  const roof = {
    kind: 'custom',
    name: 'cityroof',
    layers: [
      { freq: 900, q: 0.7, gain: 0.02, lfoHz: 0.09, depth: 0.008, panHz: 0.05 },
      { type: 'lowpass', freq: 300, q: 0.6, gain: 0.05, lfoHz: 0.04, depth: 0.02 },
    ],
    events: [['kid', 1], ['splash', 1, 0.9], ['chatter', 1]],
    gap: [20, 40],
    firstMs: 10,
  };

  const before = fake.started.length;
  audio.startCustomAmbience(roof);
  ok(audio.ambienceKind() === 'cityroof', 'a level bed reports the level it belongs to');
  const layers = fake.started.length - before;
  ok(layers >= 4, 'both layers start: noise sources plus their breathing LFOs');
  ok(fake.created.includes('pan'), 'a layer that drifts across the park gets a panner');

  const quietLayers = fake.started.length;
  await sleep(170);
  ok(fake.started.length > quietLayers, 'the level fires its own events on its own timer');

  audio.stopCustomAmbience();
  const quiet = fake.started.length;
  ok(audio.ambienceKind() === null, 'stopping the bed clears the level');
  await sleep(150);
  ok(fake.started.length === quiet, 'nothing keeps firing once the level bed is down');
}

// --- the daily venue's own bed ----------------------------------------------------
{
  // the shipped spec waits a beat and a half before its first voice, which is
  // right in a fairground and far too long for a test: the layers are the real
  // ones, only the timer is sped up here.
  ok(LEVEL_BEDS.daily.firstMs >= 800, 'the booth settles before its first crowd voice');
  ok(LEVEL_BEDS.daily.gap[0] >= 1000, 'and then the crowd is sparse, not a pier');
  const before = fake.started.length;
  audio.startCustomAmbience({ ...LEVEL_BEDS.daily, firstMs: 10, gap: [20, 40] });
  ok(audio.ambienceKind() === 'daily', 'the daily launch reports its own bed, not a borrowed one');
  const layers = fake.started.length - before;
  ok(layers >= 6, 'the fairground layers start: noise sources, their breathing and the room pan');

  const quiet = fake.started.length;
  await sleep(170);
  ok(fake.started.length > quiet, 'the wheel booth draws its own crowd on its own timer');

  audio.stopCustomAmbience();
  ok(audio.ambienceKind() === null, 'the fairground bed stops cleanly');
  const after = fake.started.length;
  await sleep(150);
  ok(fake.started.length === after, 'nothing keeps firing after the booth closes');
}

// --- and the street bed is still the street bed -----------------------------------
{
  audio.startAmbient();
  ok(audio.ambienceKind() === 'street', 'downtown still reports the street bed');
  audio.stop();
  ok(audio.ambienceKind() === null, 'the street bed still stops cleanly');
}

console.log(`ambience: ${LEVELS.length} levels, ${Object.keys(LEVEL_BEDS).length} beds, ${fake.started.length} voices scheduled`);

if (failures) {
  console.log(`FAILED: ${failures} ambience check(s)`);
  process.exit(1);
}
console.log('OK: every level brings its own ambience, and the first two keep theirs');
