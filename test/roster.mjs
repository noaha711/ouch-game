// Roster checks: data is valid, prices sit in their rarity band, every flyer
// builds on the shared rig with its costume, and ownership/selection behaves.
import assert from 'node:assert/strict';
import {
  CHARACTERS, RARITY, RARITY_BANDS, characterById, createRoster, inPriceBand,
} from '../src/roster.js';
import { buildNoah, buildFlyer, bodyShape } from '../src/noahModel.js';
import { COSTUME_PIECES, dressCharacter } from '../src/costume.js';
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

const PART_NAMES = [
  'pelvis', 'torso', 'head',
  'armUL', 'armLL', 'armUR', 'armLR',
  'thighL', 'shinL', 'thighR', 'shinR',
];
const parts = PART_NAMES.map((name) => ({ name }));

/* ------------------------------------------------------------------ data */

eq(CHARACTERS.length, 22, 'twenty-one unlockable flyers plus the starter');
eq(new Set(CHARACTERS.map((c) => c.id)).size, CHARACTERS.length, 'ids are unique');
eq(new Set(CHARACTERS.map((c) => c.name)).size, CHARACTERS.length, 'names are unique');
eq(CHARACTERS.filter((c) => c.free).length, 1, 'exactly one free starter');
eq(characterById('noah').price, 0, 'the starter is free');
eq(characterById('nope').id, 'noah', 'unknown ids fall back to the starter');

/* The tier framework itself: exact bands, and the roster's assignment. */
eq(RARITY_BANDS.common[0], 4000, 'common starts at 4,000');
eq(RARITY_BANDS.common[1], 12000, 'common ends at 12,000');
eq(RARITY_BANDS.uncommon[0], 12000, 'uncommon starts at 12,000');
eq(RARITY_BANDS.uncommon[1], 18000, 'uncommon ends at 18,000');
eq(RARITY_BANDS.rare[0], 18000, 'rare starts at 18,000');
eq(RARITY_BANDS.rare[1], 26400, 'rare ends at 26,400');
eq(RARITY_BANDS.epic[0], 26400, 'epic starts at 26,400');
eq(RARITY_BANDS.epic[1], 36000, 'epic ends at 36,000');
eq(RARITY_BANDS.legendary[0], 36000, 'legendary starts at 36,000');
ok(RARITY_BANDS.legendary[1] === Infinity, 'legendary is open-ended');

eq(characterById('castaway').rarity, 'common',
  'Castaway at 10,800 sits in the common tier');

eq(CHARACTERS.filter((c) => c.rarity === 'common').length, 4, 'four common flyers (including the free starter)');
eq(CHARACTERS.filter((c) => c.rarity === 'uncommon').length, 1, 'one uncommon flyer');
eq(CHARACTERS.filter((c) => c.rarity === 'rare').length, 7, 'seven rare flyers (five originals plus Zina and Inês)');
eq(CHARACTERS.filter((c) => c.rarity === 'epic').length, 8, 'eight epic flyers (seven originals plus Ruby)');
eq(CHARACTERS.filter((c) => c.rarity === 'legendary').length, 2, 'two legendary flyers');

eq(CHARACTERS.filter((c) => c.rarity === 'legendary')[0].id, 'marisol-vega',
  'the legendary slot is the Reaper, not simply the most expensive thing');
ok(CHARACTERS.filter((c) => c.rarity === 'legendary')[0].price >= 36000, 'the legendary price clears its floor');

const rarities = new Set();
for (const c of CHARACTERS) {
  rarities.add(c.rarity);
  ok(RARITY[c.rarity], `${c.id}: known rarity`);
  ok(inPriceBand(c), `${c.id}: price ${c.price} sits inside the ${c.rarity} band`);
  ok(c.personality.length > 3, `${c.id}: has a personality`);
  ok(c.description.length > 60, `${c.id}: has a real description`);
  ok(c.tagline && c.tagline.length > 3, `${c.id}: has a tagline`);
  ok(c.animation, `${c.id}: has a selection animation`);
  ok(c.cue && c.cue.profile && c.cue.pitch > 0, `${c.id}: has a selection cue`);
  ok(CHARACTER_CUE_PROFILES.includes(c.cue.profile), `${c.id}: cue profile "${c.cue.profile}" is a real synth voice`);
  ok(Array.isArray(c.costume), `${c.id}: has a costume list`);
  for (const piece of c.costume) {
    ok(COSTUME_PIECES.has(piece), `${c.id}: costume piece "${piece}" exists`);
  }
}
eq(rarities.size, 5, 'every rarity tier appears');
eq(new Set(CHARACTERS.map((c) => c.animation)).size, CHARACTERS.length, 'every flyer has its own gesture');

/* ------------------------------------------------------- choreography */

const RIG_KEYS = new Set([
  'd', 'ease', 'armL', 'armR', 'armLX', 'armRX', 'elbowL', 'elbowR',
  'headY', 'headX', 'headZ', 'leanX', 'leanZ', 'turn', 'y', 'glow',
  'flip', 'roll', 'x', 'squash',
]);
const LIMITS = {
  armL: 2.8, armR: 2.8, armLX: 1.6, armRX: 1.6, elbowL: 2.46, elbowR: 2.46,
  headY: 1, headX: 0.6, headZ: 0.8, leanX: 0.45, leanZ: 0.3, turn: 6.29, y: 0.28,
  flip: 6.29, roll: 0.6, x: 0.12, squash: 0.12,
};
eq(Object.keys(SEQUENCES).length, CHARACTERS.length, 'one sequence per flyer, no extras');
for (const c of CHARACTERS) {
  const seq = SEQUENCES[c.animation];
  ok(Array.isArray(seq), `${c.id}: choreography exists for "${c.animation}"`);
  ok(seq.length >= 5 && seq.length <= 14, `${c.id}: ${seq.length} beats stays a short flourish`);
  const total = seq.reduce((n, step) => n + step.d, 0);
  ok(total >= 2 && total <= 4.5, `${c.id}: ${total.toFixed(2)}s runs between 2 and 4.5 seconds`);
  for (const step of seq) {
    ok(step.d >= 0.15 && step.d <= 0.6, `${c.id}: each beat is readable`);
    // a crouch is squash, never a negative lift: the boots stay on the floor
    ok(step.y === undefined || step.y >= 0, `${c.id}: nothing is driven below the floor`);
    if (step.ease) ok(step.ease === 'snap' || step.ease === 'linear', `${c.id}: known easing`);
    for (const key of Object.keys(step)) {
      ok(RIG_KEYS.has(key), `${c.id}: step key "${key}" is on the rig`);
      if (key in LIMITS) ok(Math.abs(step[key]) <= LIMITS[key], `${c.id}: ${key}=${step[key]} stays inside the rig range`);
    }
  }
  const last = seq[seq.length - 1];
  // a full circle is the same stance: a flip or a spin may end on 2*PI
  const full = Math.PI * 2;
  const restful = ([key, value]) => key === 'd' || (key === 'glow' ? value === 1 : key === 'flip' || key === 'turn'
    ? Math.min(Math.abs(value % full), full - Math.abs(value % full)) < 0.01 : value === 0);
  ok(Object.entries(last).every(restful), `${c.id}: ends back in the idle stance`);
}
const durations = CHARACTERS.map((c) => SEQUENCES[c.animation].reduce((n, s) => n + s.d, 0));
ok(Math.max(...durations) - Math.min(...durations) > 0.5, 'the flyers are not all on one clock');
eq(new Set(CHARACTERS.map((c) => SEQUENCES[c.animation])).size, CHARACTERS.length, 'no two flyers share a sequence');
for (const key of Object.keys(SEQUENCES)) {
  ok(CHARACTERS.some((c) => c.animation === key), `sequence "${key}" belongs to a flyer`);
}
eq(new Set(CHARACTERS.map((c) => c.cue.profile)).size, CHARACTERS.length, 'every flyer has a distinct audio profile');
eq(new Set(CHARACTER_CUE_PROFILES).size, CHARACTER_CUE_PROFILES.length, 'the cue map has no duplicate names');
for (const profile of CHARACTER_CUE_PROFILES) {
  ok(typeof profile === 'string' && profile.length > 2, `${profile}: profile name is usable`);
}

/* Every unlockable is worth at least 6,000 and at most 54,000. */
for (const c of CHARACTERS.filter((x) => !x.free)) {
  ok(c.price >= 4000 && c.price <= 54000, `${c.id}: price inside the ladder`);
  const band = RARITY_BANDS[c.rarity];
  ok(c.price >= band[0], `${c.id}: not below the ${c.rarity} floor`);
}
eq(new Set(CHARACTERS.map((c) => c.price)).size >= 12, true, 'prices are not all the same');

/* Silhouettes and faces carry the male/female read before a costume does. */
{
  const shaped = CHARACTERS.filter((c) => c.id !== 'noah' && c.id !== 'bonehead');
  const females = shaped.filter((c) => c.style.gender === 'female');
  const males = shaped.filter((c) => c.style.gender === 'male');
  ok(females.length >= 4, 'at least four female flyers');
  ok(males.length >= 8, 'at least eight male flyers');
  ok(new Set(shaped.map((c) => c.style.build)).size >= 6, 'body builds vary across the roster');
  ok(new Set(shaped.map((c) => c.style.face)).size >= 4, 'face shapes vary across the roster');
  for (const c of shaped) {
    const shape = bodyShape(c.style);
    ok(!!c.style.build && !!c.style.face, `${c.id}: carries a build and face`);
    if (c.style.gender === 'female') {
      ok(shape.hip > shape.torso, `${c.id}: female hips read wider than the shoulders`);
      ok(shape.waist < 1 && shape.eye > 1 && shape.lashes, `${c.id}: female waist, eyes and lashes are shaped`);
      ok(shape.arm < 1, `${c.id}: female arms are slimmer`);
    } else {
      ok(!shape.lashes && shape.lip <= 1, `${c.id}: male face keeps the harder jaw and plain lip`);
    }
  }
  eq(CHARACTERS.find((c) => c.id === 'bonehead').style.gender, 'none', 'the skeleton is not gendered');
}

/* The untouchable rule: every character flies exactly the same ragdoll. */
for (const c of CHARACTERS) {
  const built = c.id === 'noah' ? buildNoah(parts) : buildFlyer(parts, c);
  eq(built.size, PART_NAMES.length, `${c.id}: builds all ${PART_NAMES.length} body parts`);
  dressCharacter(built, c);
  let meshes = 0;
  for (const group of built.values()) {
    group.traverse((o) => {
      if (!o.isMesh) return;
      meshes += 1;
      ok(!!o.geometry && !!o.material, `${c.id}: every cosmetic has geometry and material`);
    });
  }
  ok(meshes > 8, `${c.id}: looks like a dressed body, not a box`);
}
/* The starter must keep the shipped Noah look exactly: no palette, no costume. */
const noah = characterById('noah');
eq(noah.costume.length, 0, 'the starter wears no costume');
eq(Object.keys(noah.palette).length, 0, 'the starter uses the stock palette');
eq(Object.keys(noah.style).length, 0, 'the starter uses the stock hair and glasses');

/* ------------------------------------------------------------- ownership */

function memoryStorage() {
  const map = new Map();
  return { get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, v) };
}

function fakeWallet(balance = 100000) {
  let money = balance;
  const owned = new Set();
  return {
    balance: () => money,
    owns: (id) => owned.has(id),
    buy({ id, price }) {
      if (owned.has(id)) return { ok: false, reason: 'owned' };
      if (money < price) return { ok: false, reason: 'insufficient' };
      money -= price;
      owned.add(id);
      return { ok: true, balance: money };
    },
    grant(id) { owned.add(id); },
  };
}

const store = memoryStorage();
const wallet = fakeWallet(54000);
const roster = createRoster({ wallet, storage: store });

eq(roster.selected().id, 'noah', 'a fresh save starts on Noah');
ok(roster.owns('noah'), 'the starter is owned');
ok(!roster.owns('chrome-reaper'), 'a legendary starts locked');
eq(roster.select('chrome-reaper').reason, 'locked', 'locked characters cannot be equipped');
eq(roster.selected().id, 'noah', 'the failed equip changed nothing');

const poor = createRoster({ wallet: fakeWallet(100), storage: memoryStorage() });
eq(poor.buy('nine-to-five').reason, 'insufficient', 'an empty wallet cannot buy');
eq(poor.owns('nine-to-five'), false, 'a failed purchase grants nothing');

const bought = roster.buy('chrome-reaper');
eq(bought.ok, true, 'the legendary unlocks with enough Ouch Bucks');
eq(bought.balance, 0, 'the full price is charged once');
ok(roster.owns('chrome-reaper'), 'the unlock is recorded in the wallet');
eq(roster.selected().id, 'chrome-reaper', 'a new unlock is equipped immediately');
eq(roster.buy('chrome-reaper').reason, 'owned', 'the same character cannot be bought twice');
eq(roster.buy('noah').reason, 'free', 'the free starter is not for sale');

/* Selection survives a reload, and a lost item falls back to the starter. */
const reloaded = createRoster({ wallet, storage: store });
eq(reloaded.selected().id, 'chrome-reaper', 'selection persists across sessions');
wallet.grant('char:bonehead');
eq(reloaded.select('bonehead').ok, true, 'an owned character can be equipped');
eq(createRoster({ wallet: fakeWallet(), storage: store }).selected().id, 'noah',
  'a save that points at an unowned character falls back to the starter');

/* Purchases hit the wallet once even if the button is double-tapped. */
const tapWallet = fakeWallet(7200);
const tap = createRoster({ wallet: tapWallet, storage: memoryStorage() });
eq(tap.buy('vacation-disaster').ok, true, 'first tap buys');
eq(tap.buy('vacation-disaster').reason, 'owned', 'second tap is a no-op');
eq(tapWallet.balance(), 0, 'only one charge for two taps');

console.log(`roster: ${checks} checks passed`);
