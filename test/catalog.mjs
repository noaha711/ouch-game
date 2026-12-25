// Character catalog checks: every flyer is described by one data entry, its
// art/animation/audio references resolve, and the screen-facing catalog carries
// live ownership/selection without the rail hard-coding anyone.
import assert from 'node:assert/strict';
import { createWallet } from '../src/wallet.js';
import { createRoster } from '../src/roster.js';
import {
  CHARACTERS, RARITY, RARITY_BANDS, characterById, charactersByRarity, inPriceBand, validateCharacter,
} from '../src/characterCatalog.js';
import { COSTUME_PIECES } from '../src/costume.js';
import { SEQUENCES } from '../src/poses.js';
import { CHARACTER_CUE_PROFILES } from '../src/audio.js';

let checks = 0;
function ok(cond, message) {
  assert.ok(cond, message);
  checks += 1;
}
function eq(a, b, message) {
  assert.equal(a, b, message);
  checks += 1;
}
function same(a, b, message) {
  assert.deepEqual(a, b, message);
  checks += 1;
}

function memory() {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, String(v)),
  };
}

/* ---------------------------------------------------------- complete data */

eq(CHARACTERS.length, 22, 'the catalog holds twenty-two flyers (nineteen originals plus Volume 2)');
eq(new Set(CHARACTERS.map((c) => c.id)).size, CHARACTERS.length, 'catalog ids are unique');
eq(new Set(CHARACTERS.map((c) => c.name)).size, CHARACTERS.length, 'catalog names are unique');

for (const c of CHARACTERS) {
  ok(c.id && c.name && c.description && c.tagline, `${c.id}: has its own identity and copy`);
  ok(RARITY[c.rarity], `${c.id}: has a known rarity`);
  ok(Number.isFinite(c.price) && c.price >= 0, `${c.id}: has a real price`);
  ok(inPriceBand(c), `${c.id}: price sits in its rarity band`);
  ok(SEQUENCES[c.animation], `${c.id}: preview animation "${c.animation}" exists`);
  ok(c.cue && CHARACTER_CUE_PROFILES.includes(c.cue.profile), `${c.id}: cue "${c.cue && c.cue.profile}" exists`);
  ok(Number.isFinite(c.cue.pitch) && c.cue.pitch > 0, `${c.id}: cue has a pitch`);
  ok(c.palette && typeof c.palette === 'object', `${c.id}: palette reference exists`);
  ok(c.style && typeof c.style === 'object', `${c.id}: style reference exists`);
  ok(Array.isArray(c.costume), `${c.id}: costume list exists`);
  for (const piece of c.costume) ok(COSTUME_PIECES.has(piece), `${c.id}: costume "${piece}" exists`);
  eq(c.model || 'shared-rig', 'shared-rig', `${c.id}: uses the one gameplay rig`);
}

const free = CHARACTERS.filter((c) => c.free);
eq(free.length, 1, 'one free starter');
eq(free[0].id, 'noah', 'the starter is Noah');
eq(free[0].price, 0, 'the starter costs nothing');
for (const c of CHARACTERS.filter((x) => !x.free)) {
  ok(c.price >= RARITY_BANDS[c.rarity][0], `${c.id}: price is above the floor of its tier`);
  ok(c.price <= RARITY_BANDS[c.rarity][1], `${c.id}: price is inside the ceiling of its tier`);
}
eq(charactersByRarity('legendary').length, 2, 'two legendary flyers in this roster');
eq(characterById('not-a-flyer').id, 'noah', 'unknown ids fall back to the starter');

/* ----------------------------------------------- resolved catalog entries */

const store = memory();
const wallet = createWallet({ storage: store });
wallet.grant('seed', 100000);
const roster = createRoster({ wallet, storage: store });
const entries = roster.catalog();

eq(entries.length, CHARACTERS.length, 'the catalog resolves every character');
same(entries.map((e) => e.id), CHARACTERS.map((c) => c.id), 'catalog order drives the rail');
eq(entries.filter((e) => e.ownership.selected).length, 1, 'exactly one selected flyer');
eq(entries.find((e) => e.ownership.selected).id, 'noah', 'the starter is selected by default');
ok(entries.find((e) => e.id === 'noah').ownership.owned, 'the starter is owned');
ok(!entries.find((e) => e.id === 'chrome-reaper').ownership.owned, 'a premium flyer starts locked');

for (const entry of entries) {
  const source = characterById(entry.id);
  eq(entry.model, 'shared-rig', `${entry.id}: resolved onto the shared rig`);
  eq(entry.assets.model, 'shared-rig', `${entry.id}: asset reference names the rig`);
  same(entry.assets.palette, source.palette, `${entry.id}: palette reference is carried through`);
  same(entry.assets.style, source.style, `${entry.id}: style reference is carried through`);
  same(entry.assets.costume, source.costume, `${entry.id}: costume references are carried through`);
  eq(entry.preview.animation, source.animation, `${entry.id}: preview names its sequence`);
  same(entry.audio, source.cue, `${entry.id}: audio reference is carried through`);
  ok(Array.isArray(entry.effects), `${entry.id}: effects is a list even when unused`);
  ok(entry.meta && typeof entry.meta === 'object', `${entry.id}: future metadata is a slot`);
  eq(typeof entry.ownership.owned, 'boolean', `${entry.id}: ownership is resolved`);
  eq(typeof entry.ownership.selected, 'boolean', `${entry.id}: selection is resolved`);
  eq(entry.ownership.unlockedAt, null, `${entry.id}: a locked flyer has no unlock time`);
}

/* Buying one updates the resolved status without a second data source. */
const bought = roster.buy('chrome-reaper');
ok(bought.ok, 'the premium flyer can be bought');
const ownedEntry = roster.entry('chrome-reaper');
ok(ownedEntry.ownership.owned, 'the catalog shows the unlock');
ok(ownedEntry.ownership.selected, 'the catalog shows the new selection');
ok(Number.isFinite(ownedEntry.ownership.unlockedAt), 'the catalog carries the unlock time');
eq(roster.catalog().filter((e) => e.ownership.selected).length, 1, 'still exactly one selected flyer');

const reloaded = createRoster({ wallet: createWallet({ storage: store }), storage: store });
const reloadedEntry = reloaded.entry('chrome-reaper');
ok(reloadedEntry.ownership.owned && reloadedEntry.ownership.selected,
  'resolved ownership and selection survive a reload');

/* ------------------------------------------------ adding a flyer is data */

const future = {
  ...CHARACTERS[1],
  id: 'future-flyer',
  name: 'FUTURE FLYER',
  description: 'A test-only entry proving the rail grows from data.',
  animation: 'noah',
  cue: { profile: 'casual', pitch: 1 },
  effects: ['sparkle'],
  meta: { season: 1, event: 'test' },
};
eq(future.effects[0], 'sparkle', 'optional effects ride along with the data');
eq(future.meta.season, 1, 'optional metadata rides along with the data');

CHARACTERS.push(future);
try {
  const grown = roster.catalog();
  eq(grown.length, 23, 'adding one data entry grows the catalog');
  eq(grown[grown.length - 1].id, 'future-flyer', 'the new flyer appears in order');
  ok(!grown[grown.length - 1].ownership.owned, 'and resolves as locked until bought');
  eq(validateCharacter(future).length, 0, 'the new entry passes the same schema');
} finally {
  CHARACTERS.pop();
}
eq(roster.catalog().length, 22, 'the test entry is removed again');

/* Validation catches incomplete data before it reaches the rail. */
const broken = { ...CHARACTERS[0] };
delete broken.id;
delete broken.name;
delete broken.description;
broken.rarity = 'mythic';
broken.price = -1;
broken.animation = '';
broken.cue = {};
broken.palette = null;
broken.style = null;
broken.costume = null;
const errors = validateCharacter(broken);
for (const field of ['id', 'name', 'description', 'rarity', 'price', 'animation', 'cue', 'palette', 'style', 'costume']) {
  ok(errors.includes(field), `validation reports the missing ${field}`);
}

console.log(`catalog: ${checks} checks passed`);
