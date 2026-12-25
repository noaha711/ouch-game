// The mix contract. The library is balanced once, at build time, and this is the
// check that keeps it balanced: foreground hits read above the beds, the beds
// match each other, nothing peaks near full scale, and the whole thing is small
// enough to ship to a phone.
//
// Levels are the measured mean/peak of each shipped MP3 times that recording's
// gain, then the bus gain the engine actually uses (imported, not copied), then
// the bed's combined layer level for anything that plays as ambience.

import { AUDIO_LIBRARY } from '../src/audio-library.js';
import { createMixPolicy, MIX_REFERENCE } from '../src/audio.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const db = (v) => 20 * Math.log10(Math.max(1e-6, v));
const rms = (e) => e.meanDb + db(e.gain || 1);
const peak = (e) => (e.peakDb ?? e.meanDb) + db(e.gain || 1);
const by = (group) => AUDIO_LIBRARY.filter((e) => e.group === group);
const p90 = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.9))] : -Infinity;
};
const AMB = new Set(['ambience', 'uj', 'wp']);
const UI = new Set(['ui', 'cash', 'coins']);
/** What a family actually reaches in the mix, in dBFS RMS. */
const effective = (group) => {
  const bus = AMB.has(group) ? MIX_REFERENCE.buses.amb
    : UI.has(group) ? MIX_REFERENCE.buses.ui
    : MIX_REFERENCE.buses.sfx;
  const bed = AMB.has(group) ? db(MIX_REFERENCE.bed) : 0;
  return p90(by(group).map(rms)) + db(bus) + bed;
};

// ---- nothing can clip on its own -------------------------------------------
{
  const hot = AUDIO_LIBRARY.filter((e) => peak(e) > -0.2);
  ok(hot.length === 0, `no take peaks above -0.2 dBFS after its gain (${hot.map((e) => e.name).slice(0, 4).join(', ')})`);
  const absurd = AUDIO_LIBRARY.filter((e) => (e.gain || 1) > 2.5 || (e.gain || 1) < 0.4);
  ok(absurd.length === 0, `every take plays within 0.4x-2.5x (${absurd.map((e) => e.name).slice(0, 4).join(', ')})`);
  const loudest = Math.max(...AUDIO_LIBRARY.map(peak));
  ok(loudest <= -0.2, `the hottest single take leaves ${(-loudest).toFixed(1)} dB of headroom`);
}

// ---- the two base beds match, and both sit under everything ----------------
{
  const traffic = AUDIO_LIBRARY.find((e) => e.name === 'amb_city_traffic');
  const pool = AUDIO_LIBRARY.find((e) => e.name === 'amb_pool');
  ok(!!traffic && !!pool, 'both base ambience beds are in the library');
  if (traffic && pool) {
    const gap = Math.abs(rms(traffic) - rms(pool));
    ok(gap <= 2, `the street and the pool beds match to within 2 dB (${gap.toFixed(1)} dB apart)`);
  }
  const amb = effective('ambience');
  for (const group of ['impacts', 'breaks', 'sling', 'body', 'voice', 'fx', 'dst', 'veh', 'water', 'air']) {
    ok(effective(group) > amb + 6, `${group} reads at least 6 dB above the street bed (${effective(group).toFixed(1)} vs ${amb.toFixed(1)})`);
  }
}

// ---- explosions and destruction sit with the hits, not over them -----------
{
  const impacts = effective('impacts');
  ok(Math.abs(effective('fx') - impacts) <= 8, `explosions sit within 8 dB of an impact (${effective('fx').toFixed(1)} vs ${impacts.toFixed(1)})`);
  ok(Math.abs(effective('dst') - impacts) <= 8, `material destruction sits within 8 dB of an impact (${effective('dst').toFixed(1)} vs ${impacts.toFixed(1)})`);
  ok(effective('voice') > impacts + 2, `vocals stay in front of the hits (${effective('voice').toFixed(1)} vs ${impacts.toFixed(1)})`);
}

// ---- menus and money are quiet, and stay that way --------------------------
{
  const hits = effective('impacts');
  ok(effective('ui') < hits - 2, `menus are quieter than gameplay hits (${effective('ui').toFixed(1)} vs ${hits.toFixed(1)})`);
  ok(effective('cash') < effective('fx') - 6, `Ouch Bucks are subtle next to an explosion (${effective('cash').toFixed(1)} vs ${effective('fx').toFixed(1)})`);
}

// ---- no family has one freak take 30 dB off its siblings -------------------
// A light tap may be quieter than a heavy crash; what is not allowed is one take
// in a family coming from a different game. Beds are excluded: a hedge bed and a
// train bed are deliberately far apart.
{
  const WINDOW = { impacts: 16, breaks: 20, voice: 14, ui: 14, coins: 14, cash: 12, water: 16, body: 24, fx: 22, dst: 24, sling: 24 };
  for (const [group, window] of Object.entries(WINDOW)) {
    const levels = by(group).map(rms);
    if (levels.length < 2) continue;
    const spread = Math.max(...levels) - Math.min(...levels);
    ok(spread <= window, `${group} spread is ${spread.toFixed(1)} dB, inside its ${window} dB window`);
  }
}

// ---- the download stays inside the phone budget ----------------------------
{
  const bytes = AUDIO_LIBRARY.reduce((n, e) => n + (e.bytes || 0), 0);
  const pcm = AUDIO_LIBRARY.reduce((n, e) => n + (e.duration || 0) * 44100 * 2, 0);
  ok(bytes <= 6 * 1024 * 1024, `the library is ${(bytes / 1048576).toFixed(2)} MiB, under the 6 MiB budget`);
  ok(bytes / pcm < 0.12, `compression keeps it at ${((bytes / pcm) * 100).toFixed(1)}% of decoded size`);
  const stereo = AUDIO_LIBRARY.filter((e) => e.channels && e.channels > 1);
  ok(stereo.length === 0, `every take is mono, so a phone only decodes half the PCM (${stereo.length} stereo)`);
}

// ---- the voice budget really does refuse a crowd ---------------------------
{
  const light = createMixPolicy({ limit: 24, now: () => 1000 });
  let lightN = 0;
  while (lightN < 200 && light.allowVoice(0.5, 1)) lightN += 1;
  ok(lightN < 200, `light sounds are cut off once the mix is busy (${lightN} allowed)`);
  const heavy = createMixPolicy({ limit: 24, now: () => 1000 });
  let heavyN = 0;
  while (heavyN < 100 && heavy.allowVoice(0.5, 2)) heavyN += 1;
  ok(heavyN > lightN, `heavy sounds get a bigger budget than light ones (${heavyN} vs ${lightN})`);
  ok(heavyN < 100, `even heavy sounds stop at a hard ceiling (${heavyN})`);
  const quiet = createMixPolicy({ limit: 24, now: () => 1000 });
  let quietN = 0;
  while (quietN < 200 && quiet.allowVoice(0.5, 0)) quietN += 1;
  ok(quietN < lightN, `ambience gets the smallest budget of all (${quietN})`);
}

console.log(failures === 0
  ? 'OK: the mix is balanced, headroom-safe and small enough to ship'
  : `FAILED: ${failures} mix check(s)`);
if (failures) process.exit(1);
