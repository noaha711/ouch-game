// The OUCH Store: the three shelves, the prices on them, and the rule that a
// purchase happens once, at the listed price, and never takes a balance below
// zero or charges for something already owned.
import assert from 'node:assert/strict';
import {
  LEVEL_PRODUCTS, FREE_LEVEL, SHOP_TABS, TEST_LEVEL_ACCESS, createLevelAccess, levelPrice, levelProduct,
  purchaseState,
} from '../src/shop.js';
import { createWallet } from '../src/wallet.js';
import { createRoster, characterById } from '../src/roster.js';
import { createBackdrops, backdropById } from '../src/backdrops.js';
import { formatBucks } from '../src/economy.js';

let checks = 0;
function ok(cond, message) {
  assert.ok(cond, message);
  checks += 1;
}
function eq(a, b, message) {
  assert.equal(a, b, message);
  checks += 1;
}

const memory = () => {
  const map = new Map();
  return { get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, v) };
};

/* --------------------------------------------------------------- the shelf */

eq(SHOP_TABS.length, 3, 'the store has three sections');
eq(SHOP_TABS.join(), 'characters,backdrops,levels', 'in the order characters, backdrops, levels');
eq(LEVEL_PRODUCTS.length, 3, 'three levels are for sale or included');
eq(new Set(LEVEL_PRODUCTS.map((p) => p.id)).size, 3, 'every level id is unique');

{
  const free = levelProduct('downtown');
  ok(free && free.free === true, 'Urban Jungle is the free level');
  eq(free.name, 'URBAN JUNGLE', 'the free level keeps its name');
  eq(free.price, 0, 'the free level has no price');
  eq(FREE_LEVEL, 'downtown', 'the free level is the street');

  const water = levelProduct('waterpark');
  const theme = levelProduct('themepark');
  eq(water.price, 80000, 'Splash World costs 80,000 Ouch Bucks');
  eq(theme.price, 80000, 'the theme park costs 80,000 Ouch Bucks');
  eq(formatBucks(water.price), '80,000', 'the price reads exactly 80,000');
  eq(formatBucks(theme.price), '80,000', 'and the same for the theme park');
  ok(!water.free && !theme.free, 'the two paid levels are not free');
  eq(levelPrice('downtown'), 0, 'the price of the free level is zero');
  eq(levelPrice('waterpark'), 80000, 'the price of a paid level is its price');
  eq(levelPrice('nowhere'), 0, 'an unknown level costs nothing');

  for (const p of LEVEL_PRODUCTS) {
    ok(p.name && p.tag && p.pitch, `${p.id}: has a name, a tag and a line of copy`);
    ok(typeof p.photo === 'string' && p.photo.includes('levels/'), `${p.id}: has level artwork`);
    ok(/^#[0-9a-f]{6}$/i.test(p.accent), `${p.id}: has its own accent colour`);
  }
  ok(levelProduct('nowhere') === null, 'an unknown level is null');
}

/* ------------------------------------------------------- what a card says */

{
  eq(purchaseState({ owned: true, price: 30000, balance: 0 }).status, 'owned', 'owned beats every other fact');
  eq(purchaseState({ owned: false, price: 0, balance: 0 }).status, 'included', 'a zero price is included');
  eq(purchaseState({ price: 30000, balance: 30000 }).status, 'affordable', 'the exact balance is enough');
  const short = purchaseState({ price: 30000, balance: 10000 });
  eq(short.status, 'short', 'too little money is short');
  eq(short.missing, 20000, 'and says how much is missing');
  eq(purchaseState({ price: -5, balance: 10 }).status, 'included', 'a broken price cannot be bought');
  eq(purchaseState({ price: NaN, balance: 10 }).status, 'included', 'a NaN price cannot be bought');
  eq(purchaseState({ price: 30000, balance: -99 }).missing, 30000, 'a broken balance is read as zero');
}

/* ------------------------------------------------------------ level record */

function fakeWallet(balance = 30000) {
  let money = balance;
  const owned = new Set();
  return {
    balance: () => money,
    owns: (id) => owned.has(id),
    buy({ id, price }) {
      if (owned.has(id)) return { ok: false, reason: 'owned', balance: money };
      if (price > money) return { ok: false, reason: 'insufficient', balance: money };
      money -= price;
      owned.add(id);
      return { ok: true, spent: price, balance: money };
    },
    grant(id) { owned.add(id); },
  };
}

{
  const storage = memory();
  const wallet = fakeWallet(80000);
  const levels = createLevelAccess({ wallet, storage });

  ok(levels.owns('downtown'), 'the free level is owned on a fresh save');
  ok(!levels.owns('waterpark'), 'the water park starts locked');
  ok(!levels.owns('themepark'), 'the theme park starts locked');
  eq(levels.list().filter((p) => p.owned).length, 1, 'exactly one level is owned at the start');

  const bought = levels.buy('waterpark');
  ok(bought.ok === true, 'a level unlocks with enough Ouch Bucks');
  eq(bought.spent, 80000, 'the full price is charged');
  eq(wallet.balance(), 0, 'the balance drops by exactly the price');
  ok(levels.owns('waterpark'), 'the level is owned immediately');
  ok(wallet.owns('level:waterpark'), 'the wallet remembers the level too');

  const twice = levels.buy('waterpark');
  eq(twice.ok, false, 'the same level cannot be bought twice');
  eq(twice.reason, 'owned', 'the second attempt is refused as owned');
  eq(wallet.balance(), 0, 'the second attempt takes nothing');

  const other = levels.buy('themepark');
  eq(other.reason, 'insufficient', 'an empty wallet cannot buy the other level');
  eq(wallet.balance(), 0, 'a refused purchase leaves the balance alone');
  ok(!levels.owns('themepark'), 'a refused purchase grants nothing');

  ok(!levels.buy('downtown').ok, 'the free level is not for sale');
  eq(levels.buy('nowhere').reason, 'unknown', 'an unknown level cannot be bought');

  const reloaded = createLevelAccess({ wallet, storage });
  ok(reloaded.owns('waterpark'), 'the unlock survives a reload');
  ok(!reloaded.owns('themepark'), 'and the locked level stays locked');

  // a lost levels key is not a lost level: the wallet holds the same fact
  const wiped = createLevelAccess({ wallet, storage: memory() });
  ok(wiped.owns('waterpark'), 'the wallet keeps the level when the shelf record is lost');
}

{
  // a save that cannot be read gives the free level and nothing else
  const broken = { get: () => '{not json', set: () => {} };
  const levels = createLevelAccess({ wallet: fakeWallet(0), storage: broken });
  ok(levels.owns('downtown'), 'unreadable storage still owns the free level');
  ok(!levels.owns('waterpark'), 'and grants no paid level');
}

{
  const levels = createLevelAccess({ wallet: fakeWallet(80000), storage: memory() });
  let fired = 0;
  const stop = levels.subscribe(() => { fired += 1; });
  levels.buy('waterpark');
  eq(fired, 1, 'a purchase tells the screens once');
  stop();
  levels.buy('themepark');
  eq(fired, 1, 'an unsubscribed listener stops hearing');
}


/* ------------------------------------- test access: playable, never a purchase */

{
  const storage = memory();
  const wallet = fakeWallet(0);
  const levels = createLevelAccess({ wallet, storage });

  ok(TEST_LEVEL_ACCESS.includes('waterpark') && TEST_LEVEL_ACCESS.includes('themepark'),
    'both paid levels are on test access in this build');
  ok(!levels.owns('waterpark'), 'test access is not ownership');
  ok(levels.testAccess('waterpark'), 'the water park reports test access');
  ok(levels.canPlay('waterpark') && levels.canPlay('themepark'), 'both levels can be entered');
  ok(levels.canPlay('downtown'), 'the free level can still be entered');
  ok(!levels.canPlay('nowhere'), 'an unknown level still cannot be entered');
  eq(levels.list().filter((p) => p.owned).length, 1, 'test access adds no owned level');
  eq(storage.get('ouch.levels.v1') ?? null, null, 'entering writes no level record');
  eq(wallet.balance(), 0, 'entering takes no Ouch Bucks');

  // the price is still the price: the shelf never shows the test access
  eq(levelProduct('waterpark').price, 80000, 'Splash World still shows 80,000');
  eq(levelProduct('themepark').price, 80000, 'the theme park still shows 80,000');

  // a build with the list emptied goes back to normal locked purchasing
  const locked = createLevelAccess({ wallet: fakeWallet(80000), storage: memory(), tests: [] });
  ok(!locked.canPlay('waterpark'), 'with no test list the water park is locked again');
  ok(!locked.owns('waterpark'), 'and still not owned');
  ok(locked.buy('waterpark').ok, 'and can be bought at the listed price');
  ok(locked.owns('waterpark') && locked.canPlay('waterpark'), 'a real purchase still unlocks it');
}

/* ------------------------------------------------- all three shelves, one wallet */

{
  const walletStore = memory();
  const wallet = createWallet({ storage: walletStore });
  wallet.grant('seed', 200000);
  const roster = createRoster({ wallet, storage: memory() });
  const rooms = createBackdrops({ storage: memory() });
  const levels = createLevelAccess({ wallet, storage: memory() });

  const flyer = characterById('nine-to-five');
  const room = backdropById('bigtop');

  ok(roster.buy(flyer.id).ok, 'a flyer is bought from the character shelf');
  eq(wallet.balance(), 200000 - flyer.price, 'the flyer price leaves the wallet');
  ok(roster.owns(flyer.id), 'the flyer is owned');
  ok(rooms.buy(room.id, wallet).ok, 'a backdrop is bought from the room shelf');
  eq(wallet.balance(), 200000 - flyer.price - room.price, 'the room price leaves the wallet');
  ok(rooms.owns(room.id) && rooms.chosen().id === room.id, 'a bought room is owned and hung');
  ok(levels.buy('waterpark').ok, 'a level is bought from the level shelf');
  eq(wallet.balance(), 200000 - flyer.price - room.price - 80000, 'the level price leaves the wallet');

  // every shelf refuses a second charge for the same thing
  const before = wallet.balance();
  eq(roster.buy(flyer.id).ok, false, 'the flyer cannot be bought twice');
  eq(rooms.buy(room.id, wallet).ok, false, 'the room cannot be bought twice');
  eq(levels.buy('waterpark').ok, false, 'the level cannot be bought twice');
  eq(wallet.balance(), before, 'three repeat taps take nothing');
  ok(wallet.balance() >= 0, 'the balance never goes below zero');

  const theme = levels.buy('themepark');
  eq(theme.ok, true, 'the last level is affordable with the change');
  eq(wallet.balance(), before - 80000, 'and takes exactly its price');

  const reloaded = createWallet({ storage: walletStore });
  eq(reloaded.balance(), wallet.balance(), 'the balance survives a reload');
  ok(reloaded.owns(`char:${flyer.id}`), 'the flyer is still owned after a reload');
  ok(reloaded.owns('level:waterpark'), 'the water park is still owned after a reload');
  ok(reloaded.owns('level:themepark'), 'the theme park is still owned after a reload');
}

/* ------------------------------------------- a room cannot be paid for twice */

{
  // two copies of the game, opened before either bought anything: the second
  // copy must not be able to charge for the same room again
  const shelfStore = memory();
  const wallet = createWallet({ storage: memory() });
  wallet.grant('seed', 5000);
  const first = createBackdrops({ storage: shelfStore });
  const second = createBackdrops({ storage: shelfStore });
  const room = backdropById('bigtop');
  ok(first.buy(room.id, wallet).ok, 'the first copy buys the room');
  const repeat = second.buy(room.id, wallet);
  eq(repeat.ok, false, 'the second copy cannot buy the same room');
  eq(wallet.balance(), 5000 - room.price, 'the room is charged exactly once');
  ok(second.owns(room.id), 'and both copies see it as owned');
}

if (checks === 0) {
  console.log('shop: nothing was checked');
  process.exitCode = 1;
} else {
  console.log(`shop: ${checks} checks passed`);
}
