// Ouch Bucks: the balance, exactly-once payouts, spending and ownership.
import {
  DAILY_BONUS,
  DAILY_REWARDS,
  PRICE_BANDS,
  bucks,
  formatBucks,
  specialReward,
} from '../src/economy.js';
import { createWallet } from '../src/wallet.js';
import { ITEMS, inBand, offers } from '../src/catalog.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const memory = () => {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
    dump: () => map,
  };
};

/* --------------------------------------------------------------- balance */

{
  const w = createWallet({ storage: memory() });
  ok(w.balance() === 0, 'a new wallet starts at zero Ouch Bucks');
  ok(!w.hasClaim('daily:2026-12-01:daily-distance'), 'a fresh wallet has claimed nothing');
  ok(w.owns('level-standard') === false, 'and owns nothing');
}

/* --------------------------------------------------- pay once, refuse repeats */

{
  const w = createWallet({ storage: memory() });
  const first = w.grant('daily:2026-12-01:daily-distance', 100, { label: 'LONG SHOT' });
  ok(first.ok && first.paid === 100, 'the first claim pays 100');
  ok(w.balance() === 100, 'the balance reflects the payout');

  const again = w.grant('daily:2026-12-01:daily-distance', 100, { label: 'LONG SHOT' });
  ok(!again.ok && again.duplicate === true, 'the same claim is refused a second time');
  ok(again.paid === 0, 'a refused claim pays nothing');
  ok(w.balance() === 100, 'a refused claim leaves the balance alone');
  ok(w.hasClaim('daily:2026-12-01:daily-distance'), 'the claim is remembered');
}

{
  const w = createWallet({ storage: memory() });
  ok(!w.grant('', 100).ok, 'a claim without an id is refused');
  ok(!w.grant('x', 0).ok, 'a zero reward is refused');
  ok(!w.grant('y', -50).ok, 'a negative reward is refused');
  ok(!w.grant('z', NaN).ok, 'a broken reward is refused');
  ok(w.balance() === 0, 'none of that moved the balance');

  w.grant('fraction', 12.6);
  ok(w.balance() === 13, 'a fractional amount is rounded to a whole buck');
  ok(bucks(-9) === 0, 'a negative amount clamps to zero');
}

/* ------------------------------------------------------------ persistence */

{
  const store = memory();
  const w = createWallet({ storage: store });
  w.grant('legend:first-blood', 1000);
  w.grant('daily:2026-12-01:daily-score', 150);

  const reloaded = createWallet({ storage: store });
  ok(reloaded.balance() === 1150, 'the balance survives a reload');
  ok(reloaded.hasClaim('legend:first-blood'), 'the claim ledger survives a reload');
  ok(!reloaded.grant('legend:first-blood', 1000).ok, 'a reloaded wallet still refuses a paid claim');
}

{
  const store = { get: () => '{not json', set: () => {} };
  const w = createWallet({ storage: store });
  ok(w.balance() === 0, 'unreadable storage falls back to zero instead of locking the player out');
  ok(w.grant('first', 50).ok, 'and the wallet still works');
}

/* ----------------------------------------------------------------- spending */

{
  const store = memory();
  const w = createWallet({ storage: store });
  w.grant('seed', 20000);

  const poor = w.spend(25000);
  ok(!poor.ok && poor.reason === 'insufficient', 'spending more than the balance is refused');
  ok(w.balance() === 20000, 'a refused spend takes nothing');
  ok(!w.spend(0).ok, 'spending zero is refused');
  ok(!w.spend(-5).ok, 'spending a negative is refused');

  const item = { id: 'level-standard', kind: 'level', tier: 'standard', price: 10000 };
  const bought = w.buy(item);
  ok(bought.ok && bought.spent === 10000, 'a purchase takes its price');
  ok(w.balance() === 10000, 'the balance drops by exactly the price');

  const twice = w.buy(item);
  ok(!twice.ok && twice.reason === 'owned', 'the same item cannot be bought twice');
  ok(w.balance() === 10000, 'the second attempt takes nothing');
  ok(w.owns('level-standard'), 'ownership is recorded');

  ok(!w.buy({ id: 'too-dear', price: 30000 }).ok, 'an unaffordable item is refused');
  ok(!w.buy({ price: 100 }).ok, 'an item without an id is refused');
  ok(!w.buy({ id: 'free', price: 0 }).ok, 'a zero price is refused');

  const reloaded = createWallet({ storage: store });
  ok(reloaded.balance() === 10000 && reloaded.owns('level-standard'), 'the purchase survives a reload');
  ok(Object.keys(reloaded.owned()).length === 1, 'only the purchased item is owned');
}

/* ------------------------------------------------------------- live balance */

{
  const w = createWallet({ storage: memory() });
  let seen = null;
  const stop = w.subscribe((b) => { seen = b; });
  w.grant('one', 75);
  ok(seen === 75, 'the balance display hears about a payout');
  stop();
  w.grant('two', 25);
  ok(seen === 75, 'an unsubscribed listener stops hearing');
}

/* ---------------------------------------------- claims are never forgotten */

{
  const store = memory();
  const clock = { t: Date.UTC(2026, 11, 1) };
  const w = createWallet({ storage: store, now: () => clock.t });
  w.grant('legend:first-blood', 1000);
  w.grant('daily:2026-12-01:daily-distance', 100);

  clock.t += 400 * 24 * 60 * 60 * 1000;
  const late = w.grant('daily:2026-12-01:daily-distance', 100);
  ok(!late.ok && late.duplicate === true, 'a claim from a year ago is still refused');
  ok(w.hasClaim('legend:first-blood'), 'legendary claims are kept too');
  ok(w.balance() === 1100, 'a refused replay never moves the money');

  const reloaded = createWallet({ storage: store });
  ok(!reloaded.grant('daily:2026-12-01:daily-distance', 100).ok,
    'and a reloaded wallet still remembers the day');
}

/* ---------------------------------------------- one save, many open copies */

{
  const store = memory();
  const a = createWallet({ storage: store });
  const b = createWallet({ storage: store }); // a second tab, loaded before a's payout

  a.grant('legend:first-blood', 1000);
  const second = b.grant('legend:combo-starter', 1000);

  ok(second.balance === 2000, 'a second copy builds on the saved balance, not its stale one');
  const c = createWallet({ storage: store });
  ok(c.balance() === 2000, 'both payouts are saved');
  ok(!c.grant('legend:first-blood', 1000).ok, 'the first claim is still remembered');
  ok(c.hasClaim('legend:combo-starter'), 'so is the second');
}

/* ------------------------------------------------------- impossible amounts */

{
  const w = createWallet({ storage: memory() });
  ok(!w.grant('huge', Number.MAX_VALUE).ok, 'an absurd reward is refused');
  ok(!w.grant('infinite', Infinity).ok, 'an infinite reward is refused');
  ok(w.balance() === 0, 'and nothing is added');

  w.grant('seed', 100);
  const overflow = w.grant('too-big', Number.MAX_SAFE_INTEGER);
  ok(!overflow.ok && overflow.reason === 'overflow', 'a reward that would overflow is refused');
  ok(w.balance() === 100, 'the balance is untouched');
  ok(bucks(Number.MAX_VALUE) === 0, 'bucks() refuses values it cannot represent');
}

/* --------------------------------------------------------------- the economy */

{
  ok(DAILY_REWARDS.easy === 180, 'an easy daily is worth 180');
  ok(DAILY_REWARDS.medium === 270, 'a medium daily is worth 270');
  ok(DAILY_REWARDS.hard === 360, 'a hard daily is worth 360');
  ok(DAILY_BONUS === 540, 'the all-three sweep is worth 540');
  ok(formatBucks(12345) === '12,345', 'amounts read with thousands separators');

  ok(PRICE_BANDS.level.standard[0] === 9600 && PRICE_BANDS.level.premium[1] === 40000,
    'level bands run 9,600 to 40,000');
  ok(PRICE_BANDS.character.standard[0] === 14400 && PRICE_BANDS.character.rare[1] === 42000,
    'character bands run 14,400 to 42,000');

  ok(ITEMS.length === 0 && offers().length === 0, 'the catalog ships empty: no fake content');
  ok(inBand({ kind: 'level', tier: 'standard', price: 10000 }), 'a price inside its band passes');
  ok(!inBand({ kind: 'level', tier: 'standard', price: 30000 }), 'a price outside its band fails');
  ok(!inBand({ kind: 'hat', tier: 'standard', price: 100 }), 'an unknown kind has no band');

  ok(specialReward('first-blood') === 225, 'legendary rewards are keyed by challenge');
  ok(specialReward('not-a-challenge', 'legendary') === 1688,
    'a challenge without its own reward falls back to its difficulty floor');
}

if (failures === 0) {
  console.log('wallet: all checks passed');
} else {
  console.log(`wallet: ${failures} failure(s)`);
  process.exitCode = 1;
}
