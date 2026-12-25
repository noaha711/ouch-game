// Sound design (phase 14): the mix policy is pure arithmetic, so it can be tested
// without a speaker. The engine itself must also be safe to create and call
// before any audio context exists (boot, a locked browser, node).
const { createAudio, createMixPolicy, surfaceOf } = await import('../src/audio.js');

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

// --- surfaces --------------------------------------------------------------------
{
  ok(surfaceOf('crate') === 'wood', 'a crate is wood');
  ok(surfaceOf('bin') === 'metal', 'a bin is metal');
  ok(surfaceOf('window') === 'glass', 'a window is glass');
  ok(surfaceOf('canopy') === 'cloth', 'a canopy is cloth');
  ok(surfaceOf('npc') === 'flesh', 'a bystander is flesh');
  ok(surfaceOf('car') === 'vehicle', 'a car is a vehicle');
  ok(surfaceOf('tree') === 'foliage', 'a tree is foliage');
  ok(surfaceOf('something-new') === 'wood', 'an unknown prop still has a sensible surface');
  console.log('surfaces: each prop type maps to a material for its impact');
}

// --- cooldown gates ---------------------------------------------------------------
{
  let t = 0;
  const mix = createMixPolicy({ now: () => t });
  ok(mix.gate('hit:crate', 100) === true, 'the first hit is allowed');
  t = 40;
  ok(mix.gate('hit:crate', 100) === false, 'a repeat inside the cooldown is dropped');
  ok(mix.gate('hit:bin', 100) === true, 'a different sound is not blocked');
  t = 140;
  ok(mix.gate('hit:crate', 100) === true, 'the sound returns after its cooldown');
  console.log('cooldowns: repeats are gated per sound, not globally');
}

// --- voice budget -----------------------------------------------------------------
{
  let t = 0;
  const mix = createMixPolicy({ limit: 4, now: () => t });
  ok(mix.allowVoice(0.5, 1) && mix.allowVoice(0.5, 1), 'the first voices fit');
  ok(mix.allowVoice(0.5, 1) && mix.allowVoice(0.5, 1), 'the mix fills to its limit');
  ok(!mix.allowVoice(0.5, 1), 'an ordinary sound is refused once the mix is full');
  ok(mix.allowVoice(0.5, 3), 'a heavy event can still be heard over a full mix');
  ok(mix.allowVoice(0.5, 0) === false, 'ambience never takes the last voices');
  t = 600;
  ok(mix.allowVoice(0.5, 1), 'voices free up once their sounds are over');
  mix.reset();
  ok(mix.active() === 0, 'reset empties the budget');

  // A long voice followed by a run of short ones leaves the list out of order.
  // Every expired short voice still has to free its slot while the long one is
  // sounding, or one sample silences the impacts that follow it.
  t = 0;
  const mixed = createMixPolicy({ limit: 24, now: () => t });
  ok(mixed.allowVoice(2, 1), 'a long impact starts');
  for (let i = 0; i < 23; i += 1) mixed.allowVoice(0.1, 1);
  t = 500;
  ok(mixed.active() === 1, 'short voices expire even behind a longer one');
  ok(mixed.allowVoice(0.1, 1), 'a new impact is allowed while the long voice is still sounding');
  console.log('voice budget: full mixes drop small sounds, heavy events get through');
}

// --- the engine without an audio context ------------------------------------------
{
  const audio = createAudio();
  const state = audio.state();
  ok(state.volume === 0.85, 'sound starts at a sensible volume');
  ok(state.muted === false, 'sound starts unmuted');

  audio.setVolume(2.5);
  ok(audio.state().volume === 1, 'volume is clamped at 1');
  audio.setVolume(-1);
  ok(audio.state().volume === 0, 'volume is clamped at 0');
  audio.setVolume(0.7);
  audio.setMuted(true);
  ok(audio.state().muted === true, 'mute is remembered');
  audio.setMuted(false);

  ok(audio.resume() === false, 'resume is safe when the browser has no audio context');
  const calls = [
    () => audio.launch(1), () => audio.slingWhip(), () => audio.setFlight(0.8),
    () => audio.stopFlight(), () => audio.hit('crate', { strength: 2 }), () => audio.hit('npc'),
    () => audio.thump(2, 'head', 'metal'), () => audio.breakSound('glass', 1.5),
    () => audio.topple('bin'), () => audio.roll('barrel'), () => audio.drop('crate', 1),
    () => audio.vehicleHit(2), () => audio.alarm(), () => audio.boom(), () => audio.splash(1),
    () => audio.whoosh(), () => audio.creak(0.5), () => audio.lunge(),
    () => audio.ui('start'), () => audio.combo(3), () => audio.milestone(),
    () => audio.splashCue(),
    // the daily launch: a wheel tick that repeats and a prize sting per tier
    () => audio.wheelTick(), () => audio.wheelTick(0), () => audio.wheelTick(3),
    () => audio.prize(), () => audio.prize('small'), () => audio.prize('big'),
    () => audio.prize('jackpot'), () => audio.prize('not-a-tier'),
    () => audio.brandCue('whoosh'), () => audio.brandCue('impact'),
    () => audio.brandCue('settle'), () => audio.brandCue('reveal'),
    () => audio.startAmbient(), () => audio.stop(),
  ];
  ok(typeof audio.wheelTick === 'function', 'the prize wheel has its own tick cue');
  ok(typeof audio.prize === 'function', 'the daily prize card has its own sting');
  let threw = null;
  try {
    for (const call of calls) call();
    // a wheel spun by a hard landing can ask for a tick every frame: the cue has
    // to swallow that, not stack a thousand voices on the mixer
    for (let i = 0; i < 240; i += 1) audio.wheelTick(1);
  } catch (e) { threw = e; }
  ok(threw === null, `every sound must be safe before audio exists (threw: ${threw && threw.message})`);
  ok(audio.debug().ctx === null, 'no context is created just by calling sounds');
  console.log('engine: volume, mute and every sound are safe before the first tap');
}

// --- the menu band's mix ------------------------------------------------------------
{
  const { MUSIC_MASTER: M } = await import('../src/audio.js');
  const dbOf = (g) => 20 * Math.log10(Math.max(1e-6, g));
  ok(M.thump.freq < M.mud.freq, 'the kick and bass shelf sits below the mud cut');
  ok(M.mud.freq >= 200 && M.mud.freq <= 500, 'the mud cut lands where guitars and snare are buried');
  ok(M.mud.gain < 0, 'and it takes that mud out rather than adding to it');
  ok(M.bite.freq >= 1500 && M.bite.freq <= 3500, 'the presence boost lands on pick attack and snare crack');
  ok(M.bite.gain > 0, 'and it is a boost');
  ok(M.air.freq > M.bite.freq, 'the air shelf sits above the presence peak');
  ok(M.air.gain > 0, 'and lifts the hats with it');
  for (const [name, gain] of [['thump', M.thump.gain], ['mud', M.mud.gain], ['bite', M.bite.gain], ['air', M.air.gain]]) {
    ok(Math.abs(gain) <= 8, `${name} stays inside a sane EQ range (${gain} dB)`);
  }
  ok(M.trim < 1, 'the chain trims into the boosts: the track already peaks at full scale');
  ok(M.makeup > 1, 'and makes the level back up on the way out');
  const netDb = dbOf(M.makeup) + dbOf(M.trim);
  ok(Math.abs(netDb) <= 4, `the menu keeps roughly its old loudness (net ${netDb.toFixed(1)} dB)`);
  ok(M.glue.ratio >= 1.5 && M.glue.ratio <= 4, 'the glue is gentle: it locks the band together, it does not squash it');
  ok(M.glue.attack >= 0.005 && M.glue.attack <= 0.03, 'a slow-ish attack lets the kick transient through');
  ok(M.glue.threshold < 0 && M.glue.threshold > -30, 'the compressor only engages over the music');
  console.log('music: the menu chain adds weight and presence, takes out mud, and keeps its loudness');
}

if (failures === 0) console.log('OK: sound mix is limited, gated and safe before audio starts');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
