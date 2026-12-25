// The stamped words only fire on props that exist: a typo in the table would leave
// a prop silent forever, so pin every key to a real type in one of the two levels.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';
import { createParkLevel } from '../src/park.js';

await RAPIER.init();
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createLevel(RAPIER, world);
const types = new Set(level.props.map((p) => p.type));
// the park is the other level, and it is where the pool-deck kit lives
const parkWorld = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
const park = createParkLevel(RAPIER, parkWorld, { crowdDensity: 1, waterDetail: 1 });
for (const p of park.props) types.add(p.type);

const words = CONFIG.flash.words;
const keys = Object.keys(words);
const missing = keys.filter((k) => !types.has(k));
console.log(`callouts: ${keys.length} props (${keys.join(', ')})`);
console.log(`the two levels have ${types.size} prop types between them`);
if (missing.length) fail(`these callouts never fire, no such prop: ${missing.join(', ')}`);
if (!types.has('hydrant')) fail('the street lost its hydrants');
if (!types.has('car')) fail('the street lost its cars');

for (const [type, word] of Object.entries(words)) {
  if (!Array.isArray(word) || typeof word[0] !== 'string' || !word[0].length) {
    fail(`${type}: a callout needs a word`);
  }
  if (!/^#[0-9a-f]{6}$/i.test(word[1] || '')) fail(`${type}: "${word[1]}" is not a colour`);
  if (word[0].length > 12) fail(`${type}: "${word[0]}" is too long to read on a phone`);
}

if (!(CONFIG.flash.minSpeed > CONFIG.score.minImpactSpeed)) {
  fail('the callout threshold should sit above the scoring threshold, so a lean does not shout');
}
if (CONFIG.flash.cooldown < 1) fail('the callout cooldown is too short: the screen would fill up');

if (failures === 0) {
  console.log(`OK: every callout maps to a real prop, readable, and fires only on a proper whack (${CONFIG.flash.minSpeed} m/s)`);
} else {
  console.log(`${failures} failure(s)`);
  process.exitCode = 1;
}
