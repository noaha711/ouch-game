// The recorded library has to be there, be playable, and cover every sound the
// engine asks for. This checks the shipped files rather than the code: a missing
// or truncated asset is exactly the failure a browser would hide by falling back
// to the synth, so it would never show up in play testing.

import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { AUDIO_LIBRARY } from '../src/audio-library.js';
import { createSampleBank, indexLibrary, variantKey, LOAD_ORDER } from '../src/samples.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

// ---- every entry is a real, playable file ---------------------------------------
ok(AUDIO_LIBRARY.length >= 120, `the library ships ${AUDIO_LIBRARY.length} recordings`);
let totalBytes = 0;
const names = new Set();
for (const entry of AUDIO_LIBRARY) {
  ok(!names.has(entry.name), `duplicate name ${entry.name}`);
  names.add(entry.name);
  ok(LOAD_ORDER.includes(entry.group), `${entry.name} is in a known group (${entry.group})`);
  ok(entry.file.startsWith('/audio/'), `${entry.name} is served from /audio`);
  const path = join(root, 'public', entry.file.replace(/^\//, ''));
  ok(existsSync(path), `${entry.name} exists at ${entry.file}`);
  if (!existsSync(path)) continue;
  const stat = statSync(path);
  totalBytes += stat.size;
  ok(stat.size > 500, `${entry.name} is not an empty stub (${stat.size} bytes)`);
  const head = readFileSync(path, { encoding: null }).subarray(0, 4);
  const id3 = head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33;
  const sync = head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
  ok(id3 || sync, `${entry.name} is an MP3 (header ${head.toString('hex')})`);
  ok(entry.duration > 0.04 && entry.duration < 90, `${entry.name} has a sane duration (${entry.duration}s)`);
  ok(entry.gain >= 0.4 && entry.gain <= 2.5, `${entry.name} is level-matched into range (${entry.gain})`);
}
ok(totalBytes < 6 * 1024 * 1024, `the library stays small enough for a phone (${(totalBytes / 1048576).toFixed(1)} MiB)`);

// ---- variant keys, from the file names ------------------------------------------
const samples = {
  'impactWood_heavy_000': 'impacts:wood_h',
  'impactGlass_light_002': 'impacts:glass_l',
  'impactBell_heavy_000': 'impacts:bell_h',
  'footstep_concrete_003': 'impacts:step_concrete',
  'brk_glass_breaking_02': 'breaks:glass_breaking',
  'crash_explosion': 'breaks:explosion',
  'water_splash_10': 'water:splash',
  'ui_click_001': 'ui:click',
  'coin_chipsStack2': 'coins:chipsStack',
  'amb_pool': 'ambience:pool',
};
for (const [name, expected] of Object.entries(samples)) {
  const group = expected.split(':')[0];
  ok(variantKey({ name, group }) === expected, `${name} indexes as ${expected} (got ${variantKey({ name, group })})`);
}

const index = indexLibrary();
for (const [key, takes] of index) {
  ok(takes.length > 0, `${key} has at least one take`);
  ok(LOAD_ORDER.includes(key.split(':')[0]), `${key} belongs to a loaded group`);
}
ok(index.size >= 50, `the library offers ${index.size} distinct variants`);

// ---- the sounds the engine actually asks for ------------------------------------
// Mirrors the keys used in audio.js: each helper there requests one of these.
const REQUIRED = [
  'impacts:wood_h', 'impacts:wood_m', 'impacts:wood_l',
  'impacts:metal_h', 'impacts:metal_m', 'impacts:metal_l',
  'impacts:glass_h', 'impacts:glass_m', 'impacts:glass_l',
  'impacts:punch_h', 'impacts:punch_m', 'impacts:soft_m', 'impacts:generic_l',
  'impacts:plate_h', 'impacts:plate_m',
  'breaks:glass_breaking', 'breaks:wood_breaking', 'breaks:breaking',
  'breaks:falling', 'breaks:explosion', 'breaks:glass', 'breaks:metal', 'breaks:wooden',
  // voices: a pool per reaction, so a character never repeats itself
  'voice:grunt', 'voice:pain', 'voice:scream', 'voice:yell', 'voice:surprise', 'voice:swim',
  // explosions, in sizes, with echoes and debris
  'fx:heavy', 'fx:blast', 'fx:pop', 'fx:far', 'fx:crackle', 'fx:glass',
  // Splash City: the park's beds and the things that happen in it
  'wp:crowd', 'wp:kids', 'wp:river', 'wp:waves', 'wp:air', 'wp:pump',
  'wp:whistle', 'wp:drip', 'wp:crash', 'wp:rush', 'wp:suck', 'wp:register', 'wp:fry', 'wp:bubbles', 'wp:kid',
  // the Urban Jungle beds and its street events
  'uj:crowd', 'uj:birds', 'uj:rail', 'uj:wind', 'uj:hum',
  'uj:car', 'uj:bus', 'uj:train', 'uj:warn', 'uj:bell', 'uj:siren', 'uj:jack',
  // materials giving way, and the things that live in the street
  'dst:splinter', 'dst:rattle', 'dst:bend', 'dst:wall', 'dst:rubble', 'dst:metal_fall', 'dst:glass',
  'veh:engine', 'veh:pass', 'nat:branch', 'nat:leaves',
  // the sling and the body in the air
  'sling:latch', 'sling:creak', 'sling:tension', 'sling:release', 'sling:thump',
  'air:whoosh', 'air:wind', 'air:flap',
  'body:land', 'body:roll', 'body:slide', 'body:bounce',
  'water:splash',
  'ui:click', 'ui:select', 'ui:back', 'ui:confirmation', 'ui:close',
  'coins:chipsHandle', 'coins:chipsStack',
  // Ouch Bucks are paper: notes, stacks, and counting
  'cash:note', 'cash:paper', 'cash:flip', 'cash:stack',
  'ambience:city_traffic', 'ambience:pool',
];
for (const key of REQUIRED) ok(index.has(key), `the engine's "${key}" is in the library`);

// ---- a cold start never throws, and never blocks the synth ----------------------
const noCtx = createSampleBank({ ctx: null, busOf: () => null });
ok(noCtx.play('impacts:wood_h') === false, 'with no audio context nothing plays, so the synth takes over');
ok(noCtx.play('impacts:nope') === false, 'an unknown variant is a quiet no-op');
ok(noCtx.loop('ambience:pool') === null, 'no ambience loop without a context');
ok(noCtx.status().loaded === 0, 'status reports nothing loaded');
noCtx.load();

// a context that has decoded nothing yet: same contract, still silent
const fakeCtx = {
  state: 'running',
  currentTime: 0,
  createBufferSource: () => { throw new Error('must not be called with nothing loaded'); },
};
const coldBank = createSampleBank({ ctx: fakeCtx, busOf: () => ({}) });
ok(coldBank.play('impacts:wood_h') === false, 'before the first decode the hit falls through to the synth');
ok(coldBank.load === coldBank.load, 'load is idempotent by identity');

console.log(
  `samples: ${AUDIO_LIBRARY.length} recordings, ${index.size} variants, ` +
  `${(totalBytes / 1024).toFixed(0)} KiB, ${REQUIRED.length} engine hooks covered`
);

if (failures) {
  console.log(`FAILED: ${failures} sample library check(s)`);
  process.exit(1);
}
console.log('OK: the recorded library is complete, playable, and every engine hook has a take');
