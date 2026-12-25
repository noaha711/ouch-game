// Character save checks: balance, unlocks and selection survive restarts,
// daily resets cannot take them, purchases cannot double-charge, and the
// versioned slots recover/migrate without touching unrelated player data.
import assert from 'node:assert/strict';
import { createWallet } from '../src/wallet.js';
import { createRoster } from '../src/roster.js';
import { createMissions } from '../src/missions.js';
import { CHARACTERS } from '../src/characterCatalog.js';
import { SAVE_VERSION, createSaveSlot, saveVersion } from '../src/save.js';

let checks = 0;
function ok(cond, message) {
  assert.ok(cond, message);
  checks += 1;
}
function eq(a, b, message) {
  assert.equal(a, b, message);
  checks += 1;
}

// the price comes from the catalog, so a re-price can never make this guard
// compare a purchase against a stale number and abort the rest of the checks
const PRICE = CHARACTERS.find((c) => c.id === 'vacation-disaster').price;

const WALLET = 'ouch.wallet.v1';
const ROSTER = 'ouch.roster.v1';
const MISSIONS = 'ouch.missions.v1';

function memory(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, String(v)),
  };
}

/* ------------------------------------------- purchase + selection survive */

{
  const store = memory();
  const wallet = createWallet({ storage: store });
  wallet.grant('seed', 50000);
  const roster = createRoster({ wallet, storage: store });

  const bought = roster.buy('vacation-disaster');
  ok(bought.ok, 'a character can be bought');
  eq(roster.selected().id, 'vacation-disaster', 'a new unlock is equipped');

  const reloadWallet = createWallet({ storage: store });
  const reloadRoster = createRoster({ wallet: reloadWallet, storage: store });
  eq(reloadWallet.balance(), 50000 - PRICE, 'the balance survives a restart');
  ok(reloadWallet.owns('char:vacation-disaster'), 'the unlock survives a restart');
  eq(reloadRoster.selected().id, 'vacation-disaster', 'the selection survives a restart');
  eq(JSON.parse(store.get(WALLET)).v, SAVE_VERSION, 'the wallet save is versioned');
  eq(JSON.parse(store.get(ROSTER)).v, SAVE_VERSION, 'the roster save is versioned');

  const twice = reloadRoster.buy('vacation-disaster');
  ok(!twice.ok && twice.reason === 'owned', 'a reloaded save refuses a second purchase');
  eq(reloadWallet.balance(), 50000 - PRICE, 'the second attempt charges nothing');
  eq(reloadRoster.selected().id, 'vacation-disaster', 'the second attempt changes nothing');

  const direct = reloadWallet.buy({ id: 'char:vacation-disaster', price: PRICE });
  ok(!direct.ok && direct.reason === 'owned', 'the wallet itself also refuses a double buy');
  eq(reloadWallet.balance(), 50000 - PRICE, 'the direct second buy charges nothing');
}

/* --------------------------------------------- daily reset keeps ownership */

{
  const store = memory();
  const wallet = createWallet({ storage: store });
  wallet.grant('seed', 40000);
  const roster = createRoster({ wallet, storage: store });
  const BONEHEAD = CHARACTERS.find((c) => c.id === 'bonehead').price;
  roster.buy('bonehead');
  eq(roster.selected().id, 'bonehead', 'the skeleton is equipped');

  let now = new Date('2026-12-01T12:00:00');
  const missions = createMissions({ storage: store, wallet, now: () => now });
  const dayOne = missions.daily();
  eq(dayOne.date, '2026-12-01', 'the first day is saved');

  const walletBefore = store.get(WALLET);
  const rosterBefore = store.get(ROSTER);
  now = new Date('2026-12-02T12:00:00');
  const tomorrow = createMissions({ storage: store, wallet, now: () => now });
  const dayTwo = tomorrow.daily();
  eq(dayTwo.date, '2026-12-02', 'the daily store rolls over');
  eq(store.get(WALLET), walletBefore, 'the daily reset does not touch the wallet save');
  eq(store.get(ROSTER), rosterBefore, 'the daily reset does not touch the roster save');

  const reloadWallet = createWallet({ storage: store });
  const reloadRoster = createRoster({ wallet: reloadWallet, storage: store });
  ok(reloadWallet.owns('char:bonehead'), 'ownership survives the daily reset');
  eq(reloadRoster.selected().id, 'bonehead', 'selection survives the daily reset');
  eq(reloadWallet.balance(), 40000 - BONEHEAD, 'the balance survives the daily reset');
}

/* ------------------------------------------ unrelated data is left alone */

{
  const seed = {
    'ouch.bestLaunch': '1842',
    'ouch.hints.seen': JSON.stringify({ swipe: true }),
    'ouch.settings': JSON.stringify({ sound: false, quality: 'low' }),
    MISSIONS: JSON.stringify({ daily: { date: '2026-12-01', progress: {}, done: {} }, legends: { progress: {}, done: {}, doneAt: {}, awarded: {} } }),
  };
  const store = memory(seed);
  const before = new Map(store.map);
  const wallet = createWallet({ storage: store });
  wallet.grant('quest', CHARACTERS.find((c) => c.id === 'jack-crash').price + 5000);
  const roster = createRoster({ wallet, storage: store });
  roster.buy('jack-crash');
  roster.select('jack-crash');

  for (const key of Object.keys(seed)) {
    eq(store.get(key), before.get(key), `${key} is byte-for-byte untouched`);
  }
  eq([...store.map.keys()].filter((k) => !before.has(k)).sort().join(','),
    [ROSTER, `${ROSTER}.bak`, WALLET, `${WALLET}.bak`].sort().join(','),
    'only the two character saves and their own backups are added');
}

/* --------------------------------------------- unversioned saves migrate */

{
  const store = memory({
    [WALLET]: JSON.stringify({
      balance: 12345,
      claims: { 'legend:first-blood': { amount: 500, at: 1, label: 'FIRST BLOOD' } },
      owned: { 'char:bonehead': { price: 30000, at: 2 } },
    }),
    [ROSTER]: JSON.stringify({ selected: 'bonehead' }),
  });

  const wallet = createWallet({ storage: store });
  eq(wallet.balance(), 12345, 'an old wallet keeps its balance');
  ok(wallet.owns('char:bonehead'), 'an old wallet keeps its unlocks');
  ok(wallet.hasClaim('legend:first-blood'), 'an old wallet keeps its claim ledger');
  const roster = createRoster({ wallet, storage: store });
  eq(roster.selected().id, 'bonehead', 'an old roster keeps its selection');

  const before = JSON.parse(store.get(WALLET));
  eq(saveVersion(before), 1, 'a save without a version reads as version 1');
  wallet.grant('daily:2026-12-01:daily-distance', 100);
  const after = JSON.parse(store.get(WALLET));
  eq(after.v, SAVE_VERSION, 'the next write upgrades the save in place');
  eq(after.balance, 12445, 'the upgrade keeps the balance');
  ok(after.owned['char:bonehead'], 'the upgrade keeps ownership');
  ok(after.claims['legend:first-blood'], 'the upgrade keeps old claims');
  ok(after.claims['daily:2026-12-01:daily-distance'], 'and adds the new claim');

  roster.select('bonehead');
  eq(JSON.parse(store.get(ROSTER)).selected, 'bonehead', 'the roster upgrades selection in place');
}

/* ------------------------------------------- damaged saves use the backup */

{
  const store = memory();
  const wallet = createWallet({ storage: store });
  wallet.grant('seed', CHARACTERS.find((c) => c.id === 'riot-rex').price + 5000);
  const roster = createRoster({ wallet, storage: store });
  roster.buy('riot-rex');

  const goodBalance = wallet.balance();
  ok(store.get(`${WALLET}.bak`), 'a wallet backup exists');
  ok(store.get(`${ROSTER}.bak`), 'a roster backup exists');

  store.set(WALLET, '{broken');
  store.set(ROSTER, 'not json');
  const recoveredWallet = createWallet({ storage: store });
  const recoveredRoster = createRoster({ wallet: recoveredWallet, storage: store });
  eq(recoveredWallet.balance(), goodBalance, 'the wallet recovers from its backup');
  ok(recoveredWallet.owns('char:riot-rex'), 'the recovered wallet keeps the purchase');
  eq(recoveredRoster.selected().id, 'riot-rex', 'the roster recovers the selection');
  eq(JSON.parse(store.get(WALLET)).v, SAVE_VERSION, 'the recovered copy is readable again');
}

/* -------------------------- daily/legend progress recovers from its backup */

{
  const store = memory();
  const now = new Date('2026-12-12T12:00:00');
  const wallet = createWallet({ storage: store });
  const missions = createMissions({ storage: store, wallet, now: () => now });
  missions.note('helicopter', 1);
  ok(store.get(`${MISSIONS}.bak`), 'a missions backup exists');
  eq(JSON.parse(store.get(MISSIONS)).v, SAVE_VERSION, 'the missions save is versioned');

  store.set(MISSIONS, '{broken');
  const recovered = createMissions({
    storage: store, wallet: createWallet({ storage: store }), now: () => now,
  });
  ok(recovered.specials().challenges.find((c) => c.id === 'chopper-stopper').done,
    'legend progress recovers from its backup');
  eq(recovered.specials().done, 1, 'the recovered copy keeps its completion count');

  const old = memory({
    [MISSIONS]: JSON.stringify({ legends: { progress: { 'first-blood': 1 }, done: { 'first-blood': true } } }),
  });
  const oldRead = createMissions({ storage: old, wallet: createWallet({ storage: old }), now: () => now });
  eq(oldRead.specials().done, 1, 'an unversioned missions save still reads');
}

/* A failed write leaves the previous save untouched. */
{
  const store = memory();
  store.set(WALLET, JSON.stringify({ balance: 777, claims: {}, owned: {} }));
  const failing = {
    get: (k) => store.get(k),
    set: () => { throw new Error('quota'); },
  };
  const slot = createSaveSlot({ key: WALLET, store: failing });
  eq(slot.write({ balance: 0, claims: {}, owned: {} }), false, 'a failed write reports failure');
  eq(JSON.parse(store.get(WALLET)).balance, 777, 'the old save is still intact');

  const wallet = createWallet({ storage: failing });
  const res = wallet.buy({ id: 'char:bonehead', price: 30000 });
  ok(!res.ok && res.reason === 'insufficient', 'the wallet still reads the old balance');
  eq(wallet.balance(), 777, 'nothing was charged');
}

console.log(`save: ${checks} checks passed`);
