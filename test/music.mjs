// The menu track is scheduled, not played back: a lookahead timer hands bars to
// the audio clock. That logic is testable with a stub context, which is worth
// doing because "no sound came out" is the one bug a screenshot cannot catch.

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

const { createAudio } = await import('../src/audio.js');

const audio = createAudio();

// asked for before there is any audio: nothing is created, nothing throws
audio.startMusic();
ok(audio.musicState().on === true, 'the menu asks for music before audio exists');
ok(audio.debug().ctx === null, 'asking for music must not force an audio context');

// the first tap unlocks audio, and the music starts with it
audio.resume();
ok(audio.debug().ctx === fake, 'resuming audio creates the context');
await sleep(20);
const afterStart = fake.started.filter((k) => k === 'osc').length;
ok(afterStart > 0, 'the music starts once audio is unlocked');
ok(fake.created.includes('shaper'), 'the guitar runs through a distortion stage');
ok(fake.started.includes('src'), 'the drums are real voices');

// the lookahead keeps scheduling as the clock moves
const t0 = fake.currentTime;
fake.currentTime = 2;
const before = fake.started.length;
await sleep(180);
ok(fake.started.length > before, 'the scheduler keeps feeding the clock');

// off really means off
audio.stopMusic();
const quiet = fake.started.length;
fake.currentTime = 5;
await sleep(180);
ok(fake.started.length === quiet, 'no notes are scheduled once the music is stopped');
ok(audio.musicState().playing === false, 'stopping the music clears the scheduler');

// the level control, including silence
audio.setMusicVolume(1);
ok(audio.musicState().volume === 1, 'music volume reaches full');
audio.setMusicVolume(0);
ok(audio.musicState().volume === 0, 'music volume can be turned all the way off');
audio.setMusicVolume(0.4);
ok(Math.abs(audio.musicState().volume - 0.4) < 1e-6, 'music volume sits where it is set');

// and it comes back on the next menu visit
audio.startMusic();
fake.currentTime = 6;
await sleep(180);
ok(fake.started.length > quiet, 'starting again resumes the track');
audio.stopMusic();

ok(fake.stopped > 0, 'notes are given a stop time, so nothing leaks');

// --- the loading card has its own track ------------------------------------------
{
  const beforeLift = fake.started.length;
  audio.startLiftMusic();
  ok(audio.liftState().on === true, 'the loading card asks for its own music');
  fake.currentTime += 2;
  await sleep(180);
  ok(fake.started.length > beforeLift, 'lobby muzak is scheduled while loading');

  audio.stopLiftMusic();
  const quietLift = fake.started.length;
  fake.currentTime += 5;
  await sleep(180);
  ok(fake.started.length === quietLift, 'the lift music stops when the level is ready');
  ok(audio.liftState().playing === false, 'the lift scheduler is cleared');

  // and the menu track stays off while the card is up
  audio.startLiftMusic();
  fake.currentTime += 3;
  await sleep(180);
  ok(audio.musicState().playing === false, 'the punk track does not run under the loading card');
  audio.stopLiftMusic();
}
// --- the water park has its own poolside track -------------------------------------
{
  const beforePark = fake.started.length;
  audio.startParkMusic();
  ok(audio.parkMusicState().on === true, 'the water park asks for its own music');
  fake.currentTime += 2;
  await sleep(180);
  ok(fake.started.length > beforePark, 'the pool tune is scheduled when the park opens');
  ok(audio.musicState().playing === false, 'the street-punk theme does not run in the water park');

  // its own bus, so it can be taken down without touching the menu track
  audio.stopParkMusic();
  const quietPark = fake.started.length;
  fake.currentTime += 5;
  await sleep(180);
  ok(fake.started.length === quietPark, 'no park notes are scheduled once it is stopped');
  ok(audio.parkMusicState().playing === false, 'the park scheduler is cleared');

  audio.startParkMusic();
  audio.setMusicVolume(0.3);
  ok(Math.abs(audio.parkMusicState().volume - 0.3) < 1e-6, 'the music slider owns the park track too');
  audio.stopParkMusic();
  audio.setMusicVolume(0.4);
}

// --- starting as early as the browser allows ---------------------------------------
{
  // A fresh engine behind a graph the browser has not released yet: the state
  // every browser starts the page in until the player does something.
  const locked = new FakeCtx();
  locked.state = 'suspended';
  const RealAC = globalThis.window.AudioContext;
  globalThis.window.AudioContext = function AudioContext() { return locked; };

  const late = createAudio();
  let woke = 0;

  late.startMusic();
  ok(late.prime() === false, 'priming a locked browser reports that nothing is playing yet');
  ok(late.running() === false, 'the mix is not counted as running while it is locked');

  const banked = locked.started.length;
  late.hit('crate', { strength: 2 });
  late.splash(1);
  ok(locked.started.length === banked, 'sounds are dropped while suspended, never banked up to fire at once');

  late.onRunning(() => { woke += 1; });
  ok(woke === 0, 'the wake-up is held until audio is actually allowed');

  // the first gesture anywhere: resume, and everything that was waiting starts
  locked.state = 'running';
  late.resume();
  ok(woke === 1, 'the queued wake-up runs on the unlock, so ambience starts with the music');
  await sleep(30);
  ok(locked.started.length > banked, 'the menu track begins on that same unlock');
  ok(late.running() === true, 'running reports the mix is audible');

  // and returning to a suspended tab restarts the track without another tap
  late.stopMusic();
  locked.state = 'suspended';
  ok(late.running() === false, 'a suspended graph is not reported as playing');
  late.startMusic();               // the menu asks for its track while silent
  late.resume();                   // the focus/pageshow retry
  ok(late.musicState().playing === true, 'music comes back on the next resume');
  ok(late.running() === true, 'resume brings the graph back to running');
  late.stopMusic();

  globalThis.window.AudioContext = RealAC;
}

console.log(`music: ${afterStart} voices from the first bar, ${fake.started.length} scheduled in total`);

if (failures) {
  console.log(`FAILED: ${failures} music check(s)`);
  process.exit(1);
}
console.log('OK: a copyright-free punk loop is scheduled, stoppable and volume controlled');
