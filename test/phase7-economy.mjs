// PHASE 7 — isolated-wallet audit of the active economy.
// No browser storage, no real save keys: every wallet, level record and Daily
// Launch clock below uses its own in-memory store. Nothing here changes a price.
import { formatBucks } from '../src/economy.js';
import { createWallet } from '../src/wallet.js';
import {
  FREE_LEVEL,
  LEVEL_PRODUCTS,
  TEST_LEVEL_ACCESS,
  createLevelAccess,
  levelProduct,
  purchaseState,
} from '../src/shop.js';
import { BACKDROPS } from '../src/backdrops.js';
import {
  COOLDOWN_MS,
  JACKPOT_SECTOR,
  MAX_ATTEMPTS,
  PAID_PRICES,
  SECOND_SPIN_PRICE,
  SECTORS,
  THIRD_SPIN_PRICE,
  TOP_PRIZE,
  createDailyLaunch,
} from '../src/dailyLaunch.js';

let checks = 0;
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { checks += 1; if (!cond) fail(m); };
const eq = (a, b, m) => ok(a === b, `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

const memory = () => {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
    dump: () => map,
  };
};

const HOUR = 60 * 60 * 1000;
const T0 = 1_767_000_000_000;

/* ------------------------------------------------ displayed names and prices */

{
  const water = levelProduct('waterpark');
  const theme = levelProduct('themepark');
  const urban = levelProduct('downtown');

  eq(water.name, 'SPLASH WORLD', 'the store calls the level Splash World');
  ok(!/SPLASHWORLD|WATER WORLD/i.test(LEVEL_PRODUCTS.map((p) => p.name).join(' ')), 'no visible level name uses Splashworld or Water World');
  ok(!/SPLASHWORLD|WATER WORLD/i.test(BACKDROPS.map((b) => b.name).join(' ')), 'no gallery backdrop uses Splashworld or Water World');
  eq(water.price, 80000, 'Splash World is priced 80,000');
  eq(theme.price, 80000, 'Theme Park is priced 80,000');
  eq(formatBucks(water.price), '80,000', 'Splash World reads 80,000 on the shelf');
  eq(formatBucks(theme.price), '80,000', 'Theme Park reads 80,000 on the shelf');
  eq(urban.price, 0, 'Urban Jungle is free');
  eq(urban.free, true, 'Urban Jungle is flagged free');
  eq(FREE_LEVEL, 'downtown', 'the free level id is unchanged');
  ok(TEST_LEVEL_ACCESS.includes('waterpark') && TEST_LEVEL_ACCESS.includes('themepark'), 'test access remains on for Splash World and Theme Park');
}

/* -------------------------------------- level purchase, cancel, duplicate taps */

{
  const walletStore = memory();
  const levelStore = memory();
  const wallet = createWallet({ storage: walletStore, start: 160000 });
  const levels = createLevelAccess({ wallet, storage: levelStore });

  ok(levels.owns('downtown'), 'the free Urban Jungle is owned from the start');
  eq(levels.buy('downtown').reason, 'included', 'the free level can never be sold');
  eq(wallet.balance(), 160000, 'the free level takes nothing');

  ok(levels.testAccess('waterpark') && levels.testAccess('themepark'), 'both paid levels report test access');
  ok(levels.canPlay('waterpark') && !levels.owns('waterpark'), 'test access lets a player in without owning the level');
  eq(wallet.balance(), 160000, 'test access charges nothing');

  // opening the buy sheet only reads the listed price: cancelling changes nothing
  const listed = levelProduct('waterpark');
  const plan = purchaseState({ price: listed.price, balance: wallet.balance() });
  eq(plan.status, 'affordable', 'the sheet sees the listed 80,000 as affordable');
  eq(wallet.balance(), 160000, 'reading the price and cancelling takes nothing');
  ok(!levels.owns('waterpark'), 'cancelling leaves Splash World unowned');

  const bought = levels.buy('waterpark');
  ok(bought.ok, 'Splash World unlocks with enough Ouch Bucks');
  eq(bought.spent, listed.price, 'the charge matches the displayed 80,000');
  eq(wallet.balance(), 80000, 'the wallet drops by exactly 80,000');
  eq(wallet.owned()['level:waterpark'].price, 80000, 'the wallet records the same 80,000 price');

  // a duplicate tap is refused and takes nothing
  const duplicate = levels.buy('waterpark');
  eq(duplicate.ok, false, 'a second tap on the same level is refused');
  eq(duplicate.reason, 'owned', 'the duplicate is refused as already owned');
  eq(wallet.balance(), 80000, 'the duplicate tap takes nothing');

  const second = levels.buy('themepark');
  ok(second.ok, 'Theme Park unlocks for the remaining 80,000');
  eq(second.spent, 80000, 'Theme Park charges the displayed 80,000');
  eq(wallet.balance(), 0, 'the wallet is empty after both levels at 80,000 each');

  // reload keeps both ownership records
  const reloadedWallet = createWallet({ storage: walletStore });
  const reloadedLevels = createLevelAccess({ wallet: reloadedWallet, storage: levelStore });
  eq(reloadedWallet.balance(), 0, 'the balance survives a reload');
  ok(reloadedLevels.owns('waterpark') && reloadedLevels.owns('themepark'), 'both level unlocks survive a reload');
  eq(reloadedWallet.owned()['level:waterpark'].price, 80000, 'the wallet ownership record keeps the paid price');
}

/* ------------------------------------------------------ insufficient balance */

{
  const walletStore = memory();
  const levelStore = memory();
  const wallet = createWallet({ storage: walletStore, start: 79999 });
  const levels = createLevelAccess({ wallet, storage: levelStore });
  const price = levelProduct('waterpark').price;
  const plan = purchaseState({ price, balance: wallet.balance() });
  eq(plan.status, 'short', 'one Buck short reads as short');
  eq(plan.missing, 1, 'the shortfall is 1 Ouch Buck');

  const refused = levels.buy('waterpark');
  eq(refused.ok, false, 'a short wallet cannot buy Splash World');
  eq(refused.reason, 'insufficient', 'the refusal reason is insufficient');
  eq(wallet.balance(), 79999, 'a refused level purchase takes nothing');
  ok(!levels.owns('waterpark'), 'and grants nothing');
}

/* ------------------------------------------------------- Daily Launch prices */

{
  eq(SECOND_SPIN_PRICE, 500, 'the second launch costs 500');
  eq(THIRD_SPIN_PRICE, 1000, 'the third launch costs 1,000');
  eq(PAID_PRICES.join(','), '500,1000', 'the two paid offers are 500 then 1,000');
  eq(MAX_ATTEMPTS, 3, 'the day has three attempts');
  eq(COOLDOWN_MS, 86400000, 'the free window resets after 24 hours');
  eq(TOP_PRIZE, 4500, 'the highest wheel reward is 4,500');
  eq(formatBucks(TOP_PRIZE), '4,500', 'the highest wheel reward reads 4,500');
  eq(Math.max(...SECTORS.map((s) => s.value)), TOP_PRIZE, 'no sector pays more than 4,500');
  eq(SECTORS.filter((s) => s.value === 4500).length, 1, 'exactly one sector pays 4,500');
  eq(JACKPOT_SECTOR.value, 4500, 'the jackpot sector carries the displayed 4,500');
}

/* -------------------- Daily Launch: cancel, insufficient, duplicates, limit */

{
  const walletStore = memory();
  const launchStore = memory();
  let now = T0;
  const wallet = createWallet({ storage: walletStore, start: 5000 });
  const day = createDailyLaunch({ storage: launchStore, now: () => now });

  ok(day.canLaunch(), 'a fresh day starts with the free launch');
  eq(day.consume().ok, true, 'the free launch is taken');
  eq(wallet.balance(), 5000, 'taking the free launch does not charge the wallet');

  // the offer and its sheet: cancelling changes neither money nor entitlement
  const offer1 = day.offer();
  eq(offer1.price, SECOND_SPIN_PRICE, 'the sheet offers the second launch at 500');
  eq(formatBucks(offer1.price), '500', 'the sheet displays 500');
  eq(wallet.balance(), 5000, 'opening the sheet takes nothing');
  eq(day.state().paidBought, 0, 'cancelling the sheet buys no attempt');
  eq(wallet.balance(), 5000, 'cancelling still leaves the balance untouched');

  // confirm: entitlement first, then charge — exactly as the menu does
  const ent1 = day.buyPaid();
  const charge1 = wallet.spend(offer1.price, 'second-spin');
  ok(ent1.ok && charge1.ok, 'confirming the second launch buys and charges it');
  eq(charge1.spent, offer1.price, 'the wallet is charged the displayed 500');
  eq(wallet.balance(), 4500, '5,000 minus 500 leaves 4,500');

  // duplicate confirm while the bought attempt is still unlaunched
  const entDup = day.buyPaid();
  eq(entDup.ok, false, 'a duplicate tap on the second launch is refused');
  eq(entDup.reason, 'owned', 'the duplicate is refused while an attempt is in hand');
  eq(wallet.balance(), 4500, 'the duplicate confirm charges nothing');

  ok(day.consumePaid().ok, 'the second launch is taken');
  const offer2 = day.offer();
  eq(offer2.price, THIRD_SPIN_PRICE, 'the final launch is offered at 1,000');
  eq(offer2.final, true, 'and is marked as the final offer');
  eq(formatBucks(offer2.price), '1,000', 'the sheet displays 1,000');

  const ent2 = day.buyPaid();
  const charge2 = wallet.spend(offer2.price, 'third-spin');
  ok(ent2.ok && charge2.ok, 'confirming the third launch buys and charges it');
  eq(charge2.spent, 1000, 'the wallet is charged the displayed 1,000');
  eq(wallet.balance(), 3500, '4,500 minus 1,000 leaves 3,500');
  ok(day.consumePaid().ok, 'the third launch is taken');

  // third-attempt limit: no fourth offer and no further charge
  eq(day.paid().allUsed, true, 'all three attempts are used');
  eq(day.offer(), null, 'no fourth attempt is offered');
  const ent3 = day.buyPaid();
  eq(ent3.ok, false, 'a fourth purchase is refused');
  eq(wallet.balance(), 3500, 'the refused fourth purchase takes nothing');

  // 24-hour reset: closed one second before, open at 24 hours, prices restart
  now = T0 + COOLDOWN_MS - 1000;
  eq(day.canLaunch(), false, 'one second before 24 hours the free launch is still closed');
  now = T0 + COOLDOWN_MS;
  eq(day.canLaunch(), true, 'exactly 24 hours later the free launch returns');
  eq(wallet.balance(), 3500, 'the reset itself costs nothing');
  eq(day.consume().ok, true, 'the next day\'s free launch is taken');
  eq(day.state().paidTaken, 0, 'the new day starts with no paid attempt taken');
  eq(day.state().paidBought, 0, 'and none bought');
  const freshOffer = day.offer();
  eq(freshOffer.price, 500, 'the new day offers 500 again, not 1,000');
  eq(freshOffer.final, false, 'and it is not the final offer');
}

/* ------------------------------------- insufficient wallet and rollback path */

{
  const walletStore = memory();
  const launchStore = memory();
  const now = T0 + 1000;
  const wallet = createWallet({ storage: walletStore, start: 499 });
  const day = createDailyLaunch({ storage: launchStore, now: () => now });
  day.consume();
  const offer = day.offer();
  eq(offer.price, 500, 'the second launch asks for 500');
  eq(purchaseState({ price: offer.price, balance: wallet.balance() }).missing, 1, '499 is 1 Buck short');

  // menu guard: a short wallet returns before buying the entitlement
  if (wallet.balance() >= offer.price) day.buyPaid();
  eq(day.state().paidBought, 0, 'a short wallet buys no entitlement');
  eq(wallet.balance(), 499, 'a short wallet is not charged');

  // and if the charge fails after the entitlement, the rollback puts it back
  const ent = day.buyPaid();
  ok(ent.ok, 'the entitlement is written before the charge');
  const charge = wallet.spend(offer.price, 'second-spin');
  eq(charge.ok, false, 'the short wallet refuses the 500 charge');
  eq(charge.reason, 'insufficient', 'the refusal is insufficient');
  ok(day.releasePaid().ok, 'the failed charge releases the entitlement');
  eq(day.state().paidBought, 0, 'nothing is left bought');
  eq(day.paid().ready, false, 'nothing is left to launch');
  eq(wallet.balance(), 499, 'the balance is untouched');
}

/* ---------------------------------------- wheel payout matches the display */

{
  const walletStore = memory();
  const launchStore = memory();
  const now = T0 + 2000;
  const wallet = createWallet({ storage: walletStore, start: 0 });
  const day = createDailyLaunch({ storage: launchStore, now: () => now });
  const shot = day.consume();
  const claim = day.claimId(shot.window);
  const before = wallet.balance();
  const payout = wallet.grant(claim, JACKPOT_SECTOR.value, { kind: 'daily-launch' });
  ok(payout.ok, 'the jackpot pays through the wallet');
  eq(payout.paid, 4500, 'the 4,500 sector pays exactly 4,500');
  eq(wallet.balance(), before + 4500, 'and the balance rises by the displayed 4,500');
  const repeat = wallet.grant(claim, JACKPOT_SECTOR.value, { kind: 'daily-launch' });
  eq(repeat.duplicate, true, 'the same launch cannot pay twice');
  eq(wallet.balance(), 4500, 'a duplicate payout adds nothing');
}

/* --------------------------------------------- isolation and save protection */

{
  const walletStore = memory();
  const levelStore = memory();
  const launchStore = memory();
  const wallet = createWallet({ storage: walletStore, start: 1000 });
  const levels = createLevelAccess({ wallet, storage: levelStore });
  const day = createDailyLaunch({ storage: launchStore, now: () => T0 });
  wallet.grant('audit-seed', 500);
  levels.testAccess('waterpark');
  day.consume();

  ok([...walletStore.dump().keys()].every((k) => k === 'ouch.wallet.v1' || k === 'ouch.wallet.v1.bak'), 'the isolated wallet only writes its own save key');
  ok([...levelStore.dump().keys()].every((k) => k === 'ouch.levels.v1' || k.startsWith('ouch.levels.v1')), 'the isolated level record only writes its own save key');
  ok([...launchStore.dump().keys()].every((k) => k === 'ouch.launch.v1' || k.startsWith('ouch.launch.v1')), 'the isolated Daily Launch only writes its own save key');
  ok(wallet.balance() === 1500, 'the isolated wallet starts from its own seeded memory');
  ok(levels.owns('downtown'), 'Urban Jungle is free in isolation too');
  eq(TEST_LEVEL_ACCESS.includes('waterpark'), true, 'test access is maintained');
}

if (failures > 0) {
  console.log(`phase7-economy: ${failures} FAILED of ${checks} checks`);
  process.exitCode = 1;
} else if (checks === 0) {
  console.log('phase7-economy: nothing was checked');
  process.exitCode = 1;
} else {
  console.log(`phase7-economy: ${checks} checks passed`);
}
