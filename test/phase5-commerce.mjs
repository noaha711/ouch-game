// Phase 5: isolated wallet, backdrop ownership recovery, same-name product
// separation and price authority. Fake balances and storage fixtures only.
import assert from 'node:assert/strict';
import { createWallet } from '../src/wallet.js';
import { createBackdrops, backdropWalletId, BACKDROPS, backdropById } from '../src/backdrops.js';
import { LEVEL_PRODUCTS, createLevelAccess, levelPrice, purchaseState } from '../src/shop.js';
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
  let fail = null;
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => {
      if (fail && fail(k, v)) throw new Error('simulated storage interruption');
      map.set(k, v);
    },
    failWhen: (fn) => { fail = fn; },
    raw: (k) => (map.has(k) ? map.get(k) : null),
    put: (k, v) => map.set(k, v),
    remove: (k) => map.delete(k),
  };
};

const seedWallet = (store, balance, owned = {}) => {
  const json = JSON.stringify({ balance, earned: balance, claims: {}, owned, v: 1 });
  store.put('ouch.wallet.v1', json);
  store.put('ouch.wallet.v1.bak', json);
};

const seedBackdrops = (store, record, backup = undefined) => {
  if (record === null) store.remove('ouch.backdrops.v1');
  else store.put('ouch.backdrops.v1', typeof record === 'string' ? record : JSON.stringify(record));
  if (backup === undefined) return;
  if (backup === null) store.remove('ouch.backdrops.v1.bak');
  else store.put('ouch.backdrops.v1.bak', typeof backup === 'string' ? backup : JSON.stringify(backup));
};

/* ---------------------------------------------- 1. previews and exact prices */
{
  eq(formatBucks(1200), '1,200', 'shortfall formatting uses the exact comma form');
  const price = backdropById('splash').price;
  eq(price, 4200, 'Splash World backdrop keeps its 4,200 price');

  const zero = purchaseState({ price, balance: 0 });
  eq(zero.status, 'short', 'zero balance is short');
  eq(zero.missing, 4200, 'zero balance reports the full price missing');
  eq(`Need ${formatBucks(zero.missing)} more Ouch Bucks`, 'Need 4,200 more Ouch Bucks', 'zero reading exact');

  const oneShort = purchaseState({ price, balance: 4199 });
  eq(oneShort.status, 'short', 'one short is refused');
  eq(oneShort.missing, 1, 'one short reports the exact shortfall');
  eq(`Need ${formatBucks(oneShort.missing)} more Ouch Bucks`, 'Need 1 more Ouch Bucks', 'one short reading exact');

  const exact = purchaseState({ price, balance: 4200 });
  eq(exact.status, 'affordable', 'exact price is affordable');
  eq(4200 - price, 0, 'exact price leaves zero');

  const plenty = purchaseState({ price, balance: 46000 });
  eq(plenty.status, 'affordable', 'more than enough is affordable');
  eq(46000 - price, 41800, 'more than enough leaves 41,800');
}

/* ---------------------------------------------- 2. catalog is pricing authority */
{
  ok(Object.isFrozen(BACKDROPS), 'backdrop catalog array is frozen');
  ok(BACKDROPS.every((b) => Object.isFrozen(b)), 'every backdrop product is frozen');
  ok(Object.isFrozen(LEVEL_PRODUCTS), 'level catalog array is frozen');
  ok(LEVEL_PRODUCTS.every((p) => Object.isFrozen(p)), 'every level product is frozen');
  eq(backdropById('splash').price, 4200, 'backdrop price from catalog');
  eq(backdropById('bigtop').price, 3000, 'Theme Park backdrop price from catalog');
  eq(levelPrice('waterpark'), 80000, 'same-named level has its own price');
  eq(levelPrice('themepark'), 80000, 'Theme Park level has its own price');
  let threw = false;
  try { backdropById('splash').price = 1; } catch (e) { threw = true; }
  ok(threw || backdropById('splash').price === 4200, 'catalog price cannot be changed');
  eq(backdropById('splash').price, 4200, 'Splash World backdrop price remains 4,200');
}

/* ---------------------------------------------- 3. 46,000 -> 41,800 once; re-equip free */
{
  const store = memory();
  const w = createWallet({ storage: store });
  w.grant('fixture-seed', 46000);
  const b = createBackdrops({ storage: store, wallet: w });
  eq(b.owns('splash'), false, 'Splash World starts locked');
  eq(b.chosen().id, 'street', 'Urban Jungle starts equipped');
  eq(w.balance(), 46000, 'cancel/leave leaves funds alone');

  const stale = b.buy('splash', w, { expectedPrice: 4199 });
  eq(stale.ok, false, 'wrong expected price is refused');
  eq(stale.reason, 'price-changed', 'wrong price reports price-changed');
  eq(w.balance(), 46000, 'price mismatch charges nothing');
  eq(w.owns(backdropWalletId('splash')), false, 'price mismatch unlocks nothing');

  const first = b.buy('splash', w, { expectedPrice: 4200 });
  eq(first.ok, true, 'Splash World purchase succeeds');
  eq(first.spent, 4200, 'purchase spends 4,200');
  eq(first.balance, 41800, 'wallet ends at 41,800');
  eq(first.shelfSaved, true, 'shelf copy saved');
  eq(w.balance(), 41800, 'wallet balance is 41,800');
  eq(w.owns('room:splash'), true, 'wallet owns room:splash');
  eq(w.owns('level:waterpark'), false, 'backdrop purchase does not unlock the level');
  eq(b.owns('splash'), true, 'shelf owns Splash World');
  eq(b.chosen().id, 'splash', 'Splash World is hanging after purchase');
  eq(Object.keys(w.owned()).filter((k) => k === 'room:splash').length, 1, 'exactly one room:splash unlock');

  const again = b.buy('splash', w, { expectedPrice: 4200 });
  eq(again.ok, false, 'second purchase is refused');
  eq(again.reason, 'owned', 'second purchase reports owned');
  eq(w.balance(), 41800, 'second attempt debits nothing');
  const directAgain = w.buy({ id: 'room:splash', price: 4200 });
  eq(directAgain.ok, false, 'wallet also refuses a duplicate unlock');
  eq(w.balance(), 41800, 'direct duplicate takes nothing');

  const w2 = createWallet({ storage: store });
  const b2 = createBackdrops({ storage: store, wallet: w2 });
  eq(w2.balance(), 41800, 'relaunch keeps 41,800');
  eq(b2.owns('splash'), true, 'relaunch keeps Splash World');
  eq(b2.chosen().id, 'splash', 'relaunch keeps Splash World hanging');

  eq(b2.choose('street').ok, true, 'switching to free Urban Jungle succeeds');
  eq(b2.chosen().id, 'street', 'Urban Jungle is equipped');
  const reequip = b2.choose('splash');
  eq(reequip.ok, true, 're-equipping owned Splash World succeeds');
  eq(reequip.chosen, 'splash', 'Splash World is equipped again');
  eq(w2.balance(), 41800, 're-equipping charges nothing');
  eq(b2.buy('splash', w2).reason, 'owned', 're-equip path never sells it twice');
  eq(w2.balance(), 41800, 'still 41,800 after re-equip');
}

/* ---------------------------------------------- 4. one atomic wallet save with duplicate confirm */
{
  const base = memory();
  let writesWithRoom = 0;
  const storage = {
    get: base.get,
    set: (k, v) => {
      if (k === 'ouch.wallet.v1' && typeof v === 'string' && v.includes('room:splash')) writesWithRoom += 1;
      base.set(k, v);
    },
    failWhen: base.failWhen,
    raw: base.raw,
    put: base.put,
    remove: base.remove,
  };
  const w = createWallet({ storage });
  w.grant('seed', 46000);
  const b = createBackdrops({ storage, wallet: w });
  b.buy('splash', w);
  b.buy('splash', w);
  eq(writesWithRoom, 1, 'only one wallet save writes the room:splash unlock');
  eq(base.raw('ouch.wallet.v1').includes('room:splash'), true, 'wallet save holds the unlock');
  eq(w.balance(), 41800, 'exactly one debit for double confirm');
  eq(Object.keys(w.owned()).filter((k) => k === 'room:splash').length, 1, 'exactly one unlock for double confirm');

  const store = memory();
  seedWallet(store, 46000);
  const w3 = createWallet({ storage: store });
  const b3 = createBackdrops({ storage: store, wallet: w3 });
  const results = [b3.buy('splash', w3), b3.buy('splash', w3), b3.buy('splash', w3)];
  eq(results.filter((r) => r.ok).length, 1, 'three rapid confirms give one successful charge');
  eq(results.filter((r) => r.reason === 'owned').length, 2, 'the other two are refused as owned');
  eq(w3.balance(), 41800, 'rapid confirms debit once');
}

/* ---------------------------------------------- 5. storage failures and relaunch */
{
  // Wallet save failure: atomic rollback, no unlock, no shelf ownership.
  const store = memory();
  seedWallet(store, 46000);
  const w = createWallet({ storage: store });
  const b = createBackdrops({ storage: store, wallet: w });
  store.failWhen((k) => k.startsWith('ouch.wallet.v1'));
  const res = b.buy('splash', w);
  eq(res.ok, false, 'wallet storage failure refuses the purchase');
  eq(res.reason, 'unsaved', 'wallet storage failure reports unsaved');
  eq(w.balance(), 46000, 'failed save restores the full balance');
  eq(w.owns('room:splash'), false, 'failed save records no unlock');
  eq(b.owns('splash'), false, 'failed save grants no shelf ownership');
  eq(b.chosen().id, 'street', 'failed save changes no equipped room');
  store.failWhen(null);
  const reloadedW = createWallet({ storage: store });
  const reloadedB = createBackdrops({ storage: store, wallet: reloadedW });
  eq(reloadedW.balance(), 46000, 'relaunch after failed wallet save keeps the balance');
  eq(reloadedB.owns('splash'), false, 'relaunch after failed wallet save has no room');
  eq(reloadedW.owns('room:splash'), false, 'relaunch wallet has no room unlock');
}

{
  // Shelf save failure after the atomic wallet commit: wallet keeps both debit
  // and unlock, shelf repairs on next load, and the player is never charged again.
  const store = memory();
  seedWallet(store, 46000);
  const w = createWallet({ storage: store });
  const b = createBackdrops({ storage: store, wallet: w });
  store.failWhen((k) => k.startsWith('ouch.backdrops.v1'));
  const res = b.buy('splash', w, { expectedPrice: 4200 });
  eq(res.ok, true, 'commit succeeds when only the shelf copy fails');
  eq(res.spent, 4200, 'one debit on shelf failure');
  eq(res.balance, 41800, 'balance 41,800 after shelf failure');
  eq(res.shelfSaved, false, 'shelf reports the interrupted write');
  eq(w.balance(), 41800, 'wallet keeps the single debit');
  eq(w.owns('room:splash'), true, 'wallet keeps the atomic unlock');
  const shelfBefore = JSON.parse(store.raw('ouch.backdrops.v1'));
  eq(!!shelfBefore.owned.splash, false, 'interrupted shelf copy has no splash yet');

  const w2 = createWallet({ storage: store });
  const b2 = createBackdrops({ storage: store, wallet: w2 });
  eq(b2.owns('splash'), true, 'relaunch recovers Splash World from the wallet unlock');
  eq(b2.chosen().id, 'splash', 'relaunch hangs the recovered room');
  eq(b2.recovery().pendingRepair, true, 'repair remains pending while storage fails');
  eq(w2.balance(), 41800, 'recovery charged nothing');

  store.failWhen(null);
  const rec = b2.recovery();
  eq(rec.repaired, true, 'storage recovery writes the shelf back');
  eq(rec.owned.includes('splash'), true, 'repaired shelf lists Splash World');
  eq(rec.chosen, 'splash', 'repaired shelf keeps Splash World chosen');
  const primary = JSON.parse(store.raw('ouch.backdrops.v1'));
  const backup = JSON.parse(store.raw('ouch.backdrops.v1.bak'));
  eq(primary.owned.splash, true, 'primary shelf record repaired');
  eq(backup.owned.splash, true, 'backup shelf record repaired');
  eq(primary.chosen, 'splash', 'primary chosen repaired');
  eq(backup.chosen, 'splash', 'backup chosen repaired');
  eq(primary.v, 1, 'repaired record carries version');
  eq(w2.balance(), 41800, 'repair never charges');
  eq(b2.buy('splash', w2).reason, 'owned', 'recovered room cannot be bought again');
  eq(w2.balance(), 41800, 'still 41,800 after repair');
}

/* ---------------------------------------------- 6. scenario 2: repair Theme Park backdrop free */
{
  // A: primary record removed, backup retained.
  const store = memory();
  seedWallet(store, 9000, { 'room:bigtop': { price: 3000, at: 111, chosen: true } });
  seedBackdrops(store, null, { owned: { street: true, bigtop: true }, chosen: 'bigtop', v: 1 });
  const w = createWallet({ storage: store });
  const b = createBackdrops({ storage: store, wallet: w });
  eq(b.owns('bigtop'), true, 'Theme Park survives a missing primary record via backup');
  eq(b.chosen().id, 'bigtop', 'Theme Park selection restored from backup');
  eq(w.balance(), 9000, 'restoring from backup charges nothing');
  const rec = b.recovery();
  eq(rec.repaired, true, 'missing primary repaired');
  eq(JSON.parse(store.raw('ouch.backdrops.v1')).owned.bigtop, true, 'primary rewritten with Theme Park');
  eq(JSON.parse(store.raw('ouch.backdrops.v1.bak')).owned.bigtop, true, 'backup remains intact');

  // B: both separate backdrop records removed; wallet room:bigtop restores free.
  const store2 = memory();
  seedWallet(store2, 9000, { 'room:bigtop': { price: 3000, at: 222, chosen: true } });
  seedBackdrops(store2, null, null);
  const w2 = createWallet({ storage: store2 });
  const b2 = createBackdrops({ storage: store2, wallet: w2 });
  eq(b2.owns('bigtop'), true, 'wallet unlock restores Theme Park after both shelf records are lost');
  eq(b2.chosen().id, 'bigtop', 'recovered Theme Park is equipped');
  eq(w2.balance(), 9000, 'wallet recovery charges nothing');
  eq(JSON.parse(store2.raw('ouch.backdrops.v1')).owned.bigtop, true, 'recovered primary has Theme Park');
  eq(JSON.parse(store2.raw('ouch.backdrops.v1.bak')).owned.bigtop, true, 'recovered backup has Theme Park');
  eq(w2.owns('room:bigtop'), true, 'wallet unlock kept');
  eq(b2.buy('bigtop', w2).reason, 'owned', 'recovered Theme Park cannot be charged for');
  eq(w2.balance(), 9000, 'no charge for recovery');
}

/* ---------------------------------------------- 7. unowned selection rejected; chosen is not ownership */
{
  const store = memory();
  seedWallet(store, 0, {});
  seedBackdrops(store, { owned: { street: true }, chosen: 'bigtop', v: 1 });
  const w = createWallet({ storage: store });
  const b = createBackdrops({ storage: store, wallet: w });
  eq(b.owns('bigtop'), false, 'a selected unowned id grants no ownership');
  eq(b.chosen().id, 'street', 'unowned selection falls back to free Urban Jungle');
  eq(JSON.parse(store.raw('ouch.backdrops.v1')).chosen, 'street', 'fallback selection repaired');
  eq(b.choose('bigtop').ok, false, 'choosing unowned Theme Park is refused');
  eq(b.chosen().id, 'street', 'refused choose leaves Urban Jungle');

  const store2 = memory();
  seedWallet(store2, 0, {});
  seedBackdrops(store2, { owned: { street: true, bigtop: true }, chosen: 'splash', v: 1 });
  const b2 = createBackdrops({ storage: store2, wallet: createWallet({ storage: store2 }) });
  eq(b2.owns('bigtop'), true, 'existing Theme Park purchase preserved');
  eq(b2.owns('splash'), false, 'unowned Splash World still not granted');
  ok(b2.chosen().id === 'street' || b2.chosen().id === 'bigtop', 'unowned selection falls back to an owned scene');

  const store3 = memory();
  seedWallet(store3, 0, {});
  seedBackdrops(store3, { owned: { street: true, bigtop: true }, chosen: 'atlantis', v: 1 });
  const b3 = createBackdrops({ storage: store3, wallet: createWallet({ storage: store3 }) });
  eq(b3.chosen().id, 'street', 'unknown selected id falls back to Urban Jungle');
  eq(b3.owns('bigtop'), true, 'unknown selection preserves existing purchases');
}

/* ---------------------------------------------- 8. legacy records preserved */
{
  const store = memory();
  seedWallet(store, 0, {});
  seedBackdrops(store, { unlocked: ['bigtop', 'not-a-room'], chosen: 'bigtop' }, null);
  const w = createWallet({ storage: store });
  const b = createBackdrops({ storage: store, wallet: w });
  eq(b.owns('street'), true, 'legacy record keeps free Urban Jungle');
  eq(b.owns('bigtop'), true, 'legacy unlocked purchase preserved');
  eq(b.owns('not-a-room'), false, 'unknown legacy entry ignored');
  eq(b.chosen().id, 'bigtop', 'legacy chosen owned room restored');
  eq(w.balance(), 0, 'legacy recovery charges nothing');
  const repaired = JSON.parse(store.raw('ouch.backdrops.v1'));
  eq(repaired.v, 1, 'legacy record upgraded to version 1');
  eq(repaired.owned.bigtop, true, 'legacy unlocked purchase written as owned');
  eq(repaired.chosen, 'bigtop', 'legacy selection kept');
  eq(JSON.parse(store.raw('ouch.backdrops.v1.bak')).owned.bigtop, true, 'legacy backup mirror repaired');

  const store2 = memory();
  seedWallet(store2, 0, {});
  seedBackdrops(store2, { owned: { bigtop: true }, chosen: 'bigtop' }, null);
  const b2 = createBackdrops({ storage: store2, wallet: createWallet({ storage: store2 }) });
  eq(b2.owns('bigtop'), true, 'unversioned owned object preserved');
  eq(b2.chosen().id, 'bigtop', 'unversioned chosen preserved');
}

/* ---------------------------------------------- 9. backdrop vs same-named level isolation */
{
  const store = memory();
  seedWallet(store, 1000, {
    'level:waterpark': { price: 80000, at: 1 },
    'level:themepark': { price: 80000, at: 2 },
  });
  seedBackdrops(store, { owned: { street: true }, chosen: 'splash', v: 1 });
  const w = createWallet({ storage: store });
  const b = createBackdrops({ storage: store, wallet: w });
  const levels = createLevelAccess({ wallet: w, storage: store, tests: [] });
  eq(levels.owns('waterpark'), true, 'level SPLASH WORLD entitlement stays intact');
  eq(levels.owns('themepark'), true, 'level THEME PARK entitlement stays intact');
  eq(b.owns('splash'), false, 'level:waterpark does not unlock room:splash');
  eq(b.owns('bigtop'), false, 'level:themepark does not unlock room:bigtop');
  eq(b.chosen().id, 'street', 'selected splash rejected without room entitlement');
  eq(b.buy('splash', w, { expectedPrice: 4200 }).ok, false, 'insufficient wallet for splash room is refused');
  eq(w.balance(), 1000, 'refused room purchase charges nothing');
  ok(levels.owns('waterpark') && levels.owns('themepark'), 'levels remain untouched after room refusal');

  seedWallet(store, 9000, { 'level:themepark': { price: 80000, at: 2 } });
  const w2 = createWallet({ storage: store });
  const b2 = createBackdrops({ storage: store, wallet: w2 });
  const beforeLevels = JSON.parse(store.raw('ouch.wallet.v1')).owned['level:themepark'];
  const roomBuy = b2.buy('bigtop', w2, { expectedPrice: 3000 });
  eq(roomBuy.ok, true, 'Theme Park backdrop purchase succeeds');
  eq(w2.balance(), 6000, 'backdrop purchase debits its own 3,000 price');
  eq(w2.owns('room:bigtop'), true, 'backdrop purchase records room unlock');
  eq(w2.owns('level:themepark'), true, 'same-named level entitlement remains');
  eq(JSON.stringify(w2.owned()['level:themepark']), JSON.stringify(beforeLevels), 'level entitlement record unchanged');
  eq(roomBuy.balance, 6000, 'balance after backdrop purchase');
  const levels2 = createLevelAccess({ wallet: w2, storage: store, tests: [] });
  eq(levels2.owns('themepark'), true, 'level Theme Park still owned');
  eq(w2.owns('room:bigtop'), true, 'room Theme Park owned separately');
  eq(levels2.owns('bigtop'), false, 'backdrop id is not a level product');
}

/* ---------------------------------------------- 10. no charge for recovery under missing records */
{
  const store = memory();
  seedWallet(store, 12345, { 'room:bigtop': { price: 3000, at: 333, chosen: true } });
  const w = createWallet({ storage: store });
  const balanceBefore = w.balance();
  const ownedBefore = JSON.stringify(w.owned()['room:bigtop']);
  seedBackdrops(store, null, null);
  const b = createBackdrops({ storage: store, wallet: w });
  for (let i = 0; i < 5; i += 1) {
    ok(b.owns('bigtop'), `recovery owns Theme Park on pass ${i}`);
    eq(b.chosen().id, 'bigtop', `recovery chosen Theme Park on pass ${i}`);
  }
  eq(w.balance(), balanceBefore, 'repeated recovery never charges');
  eq(JSON.stringify(w.owned()['room:bigtop']), ownedBefore, 'recovery keeps the original unlock record');
  eq(b.choose('street').ok, true, 'free Urban Jungle selectable');
  eq(b.choose('bigtop').ok, true, 'recovered Theme Park selectable again free');
  eq(w.balance(), balanceBefore, 're-selecting recovered room costs nothing');
}

console.log(`phase5-commerce: ${checks} checks passed`);
