// The theme park's sound: one bed built from six layers, a palette that carries
// the park's own voices, a ride voice for every attraction, and a mixer where
// distance and side both matter. Nothing here is a recording: every voice is
// synthesised in audio.js, so there is nothing to license.

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Param {
  constructor(v = 0) { this.value = v; }
  setValueAtTime(v) { this.value = v; return this; }
  linearRampToValueAtTime(v) { this.value = v; return this; }
  exponentialRampToValueAtTime(v) { this.value = Math.max(0.0001, v); return this; }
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
  start() { this.ctx.started.push(this); }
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
  node(kind) {
    const n = new FakeNode(kind, this);
    this.created.push(n);
    return n;
  }
  createGain() { return this.node('gain'); }
  createOscillator() { return this.node('osc'); }
  createBufferSource() { return this.node('src'); }
  createBiquadFilter() { return this.node('filter'); }
  createWaveShaper() { return this.node('shaper'); }
  createDynamicsCompressor() { return this.node('comp'); }
  createStereoPanner() { return this.node('pan'); }
  createConvolver() { return this.node('conv'); }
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

const { LEVEL_BEDS } = await import('../src/level-ambience.js');
const { createAudio } = await import('../src/audio.js');
const { THEME_RIDE_SOUNDS, THEME_COASTER_STATIONS, mixRideHeard } = await import('../src/themepark.js');

const audio = createAudio();
audio.resume();

// --- the bed: layers at their own distances, and the park's own voices --------
const bed = LEVEL_BEDS.themepark;
ok(bed && bed.kind === 'custom', 'the theme park still brings its own bed');
ok(bed.layers.length >= 6, 'the bed is six layers deep, not one wash');
ok(bed.layers.filter((l) => l.panHz).length >= 3, 'several layers drift across the field');
ok(new Set(bed.layers.map((l) => l.lfoHz)).size >= 5, 'every layer breathes at its own rate');
ok(bed.layers.some((l) => l.type === 'lowpass' && l.freq < 300), 'a low layer carries the bass');
ok(bed.layers.some((l) => l.type === 'bandpass' && l.freq > 1400), 'a children band sits above it');
ok(bed.layers.every((l) => l.gain > 0 && l.gain < 0.1), 'no one layer is loud enough to mask the park');

const voices = bed.events.map((e) => e[0]);
for (const wanted of ['chatter', 'adults', 'kid', 'giggle', 'kidlaugh', 'cheer',
  'announce', 'ridescream', 'hawker', 'bell']) {
  ok(voices.includes(wanted), `the park's bed can fire ${wanted}`);
}
const gaps = bed.gap;
ok((gaps[0] + gaps[1]) / 2 < 2600, 'the park is busy: an event every couple of seconds');

// --- the room: generated, not recorded ---------------------------------------
ok(fake.created.some((n) => n.kind === 'conv'), 'the park has a room (a convolver with a built tail)');

// --- every attraction has a voice of its own ---------------------------------
const kinds = new Set(THEME_RIDE_SOUNDS.map((s) => s.kind));
for (const kind of ['wheel', 'coaster', 'teacup', 'carousel', 'swing', 'drop',
  'dodgem', 'funhouse', 'haunted', 'games', 'prize', 'train', 'band']) {
  ok(kinds.has(kind), `the ${kind} ride is on the sound map`);
}
ok(THEME_RIDE_SOUNDS.every((s) => s.radius > 8), 'every ride keeps a radius its sound carries');
ok(THEME_COASTER_STATIONS.length === 2, 'both big coasters have a station voice');

// --- distance, side and variation --------------------------------------------
const near = audio.rideAt('drop', 0, 0.95, { id: 'tower', cutoff: 9000 });
const far = audio.rideAt('drop', 0, 0.2, { id: 'tower-far', cutoff: 700 });
ok(near > 0, 'the drop tower beside you is heard');
ok(far > 0, 'the drop tower across the park is heard too, not muted');
ok(near > far * 2, 'and it is much louder close up than far away');
ok(audio.rideAt('drop', 0, 0.9, { id: 'tower' }) === 0, 'the same ride cannot retrigger inside its gap');
ok(audio.rideAt('drop', 0, 0.0, { id: 'nowhere' }) === 0, 'a ride out of range makes no sound');

// a far ride loses its top end: its filters sit under the cutoff it was given.
// The mixer budgets voices, so the ones above are given time to finish first.
{
  await sleep(2600);
  const before = fake.created.length;
  audio.rideAt('prize', 0.2, 0.6, { id: 'far-prize', cutoff: 900 });
  const made = fake.created.slice(before);
  const filters = made.filter((n) => n.kind === 'filter');
  ok(filters.length > 0, 'a distance filter is built for each voice that needs one');
  ok(filters.every((f) => f.frequency.value <= 900), 'and nothing in it is brighter than the cutoff');
  const pans = made.filter((n) => n.kind === 'pan');
  ok(pans.length > 0 && pans.every((p) => Math.abs(p.pan.value) <= 0.9), 'the voice is placed on its side');
}

// three rides at once, which the old mixer could not do
{
  const a = audio.rideAt('wheel', -0.6, 0.8, { id: 'wheel-main' });
  const b = audio.rideAt('games', 0.5, 0.7, { id: 'games-lane' });
  const c = audio.rideAt('teacup', 0.1, 0.6, { id: 'cups' });
  ok(a > 0 && b > 0 && c > 0, 'three rides can sound at the same time');
}

// --- the mixer: distance, side, brightness, and never more than three --------
{
  const right = { x: 1, z: 0 };
  const spots = [
    { kind: 'wheel', x: 0, z: 6, radius: 40 },              // dead ahead, close
    { kind: 'games', x: -24, z: 0, radius: 40 },            // to the left
    { kind: 'teacup', x: 28, z: 2, radius: 40 },            // to the right, far
    { kind: 'haunted', x: 0, z: 90, radius: 40 },           // out of range
    { kind: 'prize', x: 2, z: -4, radius: 40 },             // right beside you
  ];
  const heard = mixRideHeard(spots, 0, 0, right, 3);
  ok(heard.length === 3, `three voices, not five (${heard.length})`);
  ok(!heard.some((h) => h.ride.kind === 'haunted'), 'a ride out of its radius is not heard at all');
  ok(heard[0].ride.kind === 'prize', 'the ride beside you is the loudest in the mix');
  const left = heard.find((h) => h.ride.kind === 'games');
  const farRight = heard.find((h) => h.ride.kind === 'teacup');
  if (left) ok(left.pan < -0.05, 'a ride on the left is panned left');
  if (farRight) {
    ok(farRight.pan > 0.05, 'a ride on the right is panned right');
    ok(farRight.level < heard[0].level, 'and it is quieter than the one beside you');
    ok(farRight.cutoff < heard[0].cutoff, 'and duller: distance eats the top end first');
  }
  const behind = mixRideHeard([{ kind: 'wheel', x: 0, z: 39, radius: 40 }], 0, 0, right, 3);
  ok(behind.length === 0, 'a ride at the very edge of its radius is dropped, not left as a whisper');
  const facingLeft = mixRideHeard([{ kind: 'wheel', x: 20, z: 0, radius: 40 }], 0, 0, { x: -1, z: 0 }, 3);
  ok(facingLeft[0].pan < 0, 'the side a ride is on follows the camera, not the compass');
}

// --- the bed actually fires its own palette ----------------------------------
{
  const spec = {
    kind: 'custom',
    name: 'theme-audio-test',
    layers: [{ type: 'bandpass', freq: 700, q: 0.6, gain: 0.02, lfoHz: 0.1, depth: 0.006 }],
    events: [['announce', 1], ['kidlaugh', 1], ['hawker', 1], ['bell', 1], ['ridescream', 1]],
    gap: [30, 60],
    firstMs: 10,
  };
  // let the mixer's voices above finish, or the budget is still full
  await sleep(3000);
  audio.startCustomAmbience(spec);
  const quiet = fake.started.length;
  await sleep(240);
  ok(fake.started.length > quiet, 'the park bed fires announcements, children, barkers and bells');
  audio.stopCustomAmbience();
  const after = fake.started.length;
  await sleep(120);
  ok(fake.started.length === after, 'and stops firing when the bed comes down');
}

if (failures) {
  console.log(`FAILED: ${failures} audio checks`);
  process.exit(1);
}
console.log('OK: the theme park is six layers deep, every ride has its own voice, and distance and side both work');
