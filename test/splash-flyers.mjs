// Splash flyer roster — plain node, no browser.
//
// Checks that every playable character can be picked for the production
// splash, that each one resolves to a complete and distinct drawn look, and
// that Noah's original palette and look are preserved exactly.
import { readFileSync } from 'node:fs';
import { CHARACTERS } from '../src/characterCatalog.js';
import { SPLASH_FLYER_IDS, splashLookFor, pickSplashFlyer } from '../src/splashFlyer.js';

const checks = [];
let failed = 0;
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  if (!ok) failed += 1;
  console.log(`${ok ? '  ok' : 'FAIL'}: ${name}${detail ? ` (${detail})` : ''}`);
}

const ids = CHARACTERS.map((c) => c.id);
check('roster has twenty-two playable flyers', ids.length === 22 && new Set(ids).size === 22, `${ids.length}`);
check('splash flyer list matches the full roster', ids.every((id) => SPLASH_FLYER_IDS.includes(id)) && SPLASH_FLYER_IDS.length === ids.length);

const hex = /^#[0-9a-f]{6}$/;
const looks = ids.map((id) => splashLookFor(id));
check('every roster flyer resolves to its own look', looks.every((l, i) => l.id === ids[i] && l.name));
check('every look has valid palette colours', looks.every((l) => [l.skin, l.top, l.shirt, l.pants, l.shoe, l.hair, l.beard, l.iris].every((v) => hex.test(v))));
check('every flyer has a complete hair, beard, sleeves and outfit style', looks.every((l) => l.hairStyle && l.beardStyle && l.outfit && l.sleeves));
check('all twenty-two costumes are distinct', new Set(looks.map((l) => l.outfit)).size === 22, `${new Set(looks.map((l) => l.outfit)).size}`);
check('all twenty-two flyers have distinct palettes', new Set(looks.map((l) => [l.skin, l.top, l.pants].join('|'))).size === 22);

const covered = new Set();
for (let i = 0; i < ids.length; i += 1) {
  const picked = pickSplashFlyer(() => (i + 0.5) / ids.length, null);
  covered.add(picked.id);
}
check('the random picker can select every roster flyer', ids.every((id) => covered.has(id)), `${covered.size}/${ids.length}`);

const zero = pickSplashFlyer(() => 0, null);
check('rng 0 picks the first flyer', zero.id === ids[0], zero.id);
const afterZero = pickSplashFlyer(() => 0, ids[0]);
check('the same flyer is not picked twice in a row', afterZero.id !== ids[0], afterZero.id);
const high = pickSplashFlyer(() => 0.999, null);
check('rng near 1 still stays inside the roster', ids.includes(high.id), high.id);
const wrapped = pickSplashFlyer(() => 0.999, ids[ids.length - 1]);
check('wrapping past the end still avoids a repeat', wrapped.id !== ids[ids.length - 1], wrapped.id);
check('unknown ids fall back to a valid look', splashLookFor('not-a-flyer').id === 'noah');

const noah = splashLookFor('noah');
check('Noah keeps his original palette', noah.skin === '#c98a63' && noah.top === '#1b1c20' && noah.shirt === '#f0efeb' && noah.pants === '#2f3746' && noah.shoe === '#d8dee5' && noah.hair === '#241d1b');
check('Noah keeps round glasses and the swept hairstyle', noah.glasses === true && noah.hairStyle === 'sweep' && noah.outfit === 'hoodie');

const byId = Object.fromEntries(looks.map((l) => [l.id, l]));
check('Throttle brings the racing helmet', byId.throttle.hat === 'helmet' && byId.throttle.outfit === 'racer');
check('Captain Catastrophe brings the pirate hat and eyepatch', byId['captain-catastrophe'].hat === 'pirate' && byId['captain-catastrophe'].eyepatch);
check('Crash Nurse brings the nurse cap and gloves', byId['crash-nurse'].hat === 'nurse' && byId['crash-nurse'].gloves);
check('Emerald Ace brings pointed ears, hero cap and sword', byId['emerald-ace'].pointedEars && byId['emerald-ace'].hat === 'hero' && byId['emerald-ace'].back === 'sword');
check('Vacation Disaster brings shades and bare legs', byId['vacation-disaster'].shades && byId['vacation-disaster'].bareLegs && byId['vacation-disaster'].shorts);
check('Jungle Jinx is bare-legged with no sleeves', byId['jungle-jinx'].bareLegs && byId['jungle-jinx'].sleeves === 'none');
check('Bonehead and Chrome Reaper use their special heads', byId.bonehead.outfit === 'skeleton' && byId['chrome-reaper'].outfit === 'robot');
check('Riot Rex has red spikes and piercings', byId['riot-rex'].hairStyle === 'spikes' && byId['riot-rex'].piercings);

const splashSource = readFileSync(new URL('../src/prodSplash.js', import.meta.url), 'utf8');
check('the splash imports the roster picker and look resolver', splashSource.includes('pickSplashFlyer') && splashSource.includes('splashLookFor'));
check('the splash picks a flyer for each play', /function rollLook[\s\S]*?pickSplashFlyer\(/.test(splashSource) && /play\(flyerId = null\)[\s\S]*?rollLook\(/.test(splashSource));
check('all twenty-two costume outfits have drawing branches', looks.every((l) => splashSource.includes(`case '${l.outfit}'`) || l.outfit === 'hoodie'));
check('Marisol Vega brings a cherry red-carpet look', byId['marisol-vega'].outfit === 'glamour' && byId['marisol-vega'].shorts && byId['marisol-vega'].bareLegs);
check('Vesper Hex brings a violet stage look with covered legs', byId['vesper-hex'].outfit === 'hexed' && !byId['vesper-hex'].bareLegs && !byId['vesper-hex'].shorts);
check('Simone Sparks brings a turquoise cheer look with bare legs and shorts', byId['simone-sparks'].outfit === 'sparks' && byId['simone-sparks'].bareLegs && byId['simone-sparks'].shorts && byId['simone-sparks'].shortsColor === '#0e6b70');
check('Simone Sparks keeps her own rosette colours (turquoise shell, ivory tank, teal shorts)', byId['simone-sparks'].top === '#12b5b0' && byId['simone-sparks'].shirt === '#fff1d6' && byId['simone-sparks'].pants === '#0e6b70');

console.log(`\nSplash flyers: ${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
