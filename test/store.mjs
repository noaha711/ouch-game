// The Ouch Bucks store: bundle maths, the purchase ledger, and the rule that
// nothing is ever paid without a verified transaction.
import { bucks } from '../src/economy.js';
import { createWallet } from '../src/wallet.js';
import { createLedger } from '../src/ledger.js';
import { createPurchases, normalizeState } from '../src/purchases.js';
import {
  STORE_BUNDLES,
  bonusPercent,
  bucksPerDollar,
  bundleForProduct,
  bundleById,
  bundleTotal,
  productIds,
  storeBundles,
} from '../src/store.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const memory = () => {
  const map = new Map();
  return { get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, v) };
};

/* ------------------------------------------------------------- the bundles */

{
  const list = storeBundles();
  ok(list.length === 5, 'five bundles are on sale');
  ok(list.map((b) => b.id).join() === 'pocket-change,a-handful,a-pile,a-heap,ouch-vault',
    'they run smallest to largest');
  ok(new Set(list.map((b) => b.id)).size === 5, 'every bundle id is unique');
  ok(new Set(list.map((b) => b.productId)).size === 5, 'every App Store product id is unique');
  ok(list.every((b) => b.productId.startsWith('com.')), 'product ids are permanent reverse-DNS ids');
  ok(list.every((b) => b.name && b.tagline && b.blurb && b.art), 'every bundle can be drawn and described');
  ok(list.every((b) => b.enabled !== false), 'all five are enabled');

  ok(bundleTotal(list[0]) === 5000, 'Pocket Change is 5,000 Ouch Bucks (the cheapest flyer)');
  ok(bundleTotal(list[1]) === 14000, 'A Handful is 14,000');
  ok(bundleTotal(list[2]) === 30000, 'A Pile is 30,000 (a rare flyer with change)');
  ok(bundleTotal(list[3]) === 64000, 'A Heap is 64,000 (most of an 80,000 level, or the legendary flyer)');
  ok(bundleTotal(list[4]) === 175000, 'The Ouch Vault is 175,000');

  ok(bundleTotal(list[0]) < bundleTotal(list[1])
    && bundleTotal(list[1]) < bundleTotal(list[2])
    && bundleTotal(list[2]) < bundleTotal(list[3])
    && bundleTotal(list[3]) < bundleTotal(list[4]), 'the bundles only ever get bigger');

  ok(list[0].bonus > 0, 'even the entry tier carries a welcome bonus');
  for (let i = 1; i < list.length; i += 1) {
    ok(bonusPercent(list[i]) > bonusPercent(list[i - 1]),
      `the bonus grows at every step (${list[i].id})`);
  }
  ok(bonusPercent(list[4]) >= 70, 'the top tier carries a headline bonus');
  ok(list.every((b) => b.tier), 'every bundle names its tier');
  ok(list.map((b) => b.tier).join() === 'SMALL,MEDIUM,LARGE,PREMIUM,ULTIMATE',
    'the tiers run small to ultimate');

  // the stated value curve: each dollar buys strictly more the higher you go
  for (let i = 1; i < list.length; i += 1) {
    ok(bucksPerDollar(list[i]) > bucksPerDollar(list[i - 1]),
      `each tier is better value per dollar (${list[i].id})`);
  }
  ok(bucksPerDollar(list[4]) > bucksPerDollar(list[0]) * 1.25,
    'the top bundle is worth at least a quarter more per dollar than the entry');

  ok(list.filter((b) => b.featured).length === 1, 'exactly one bundle is highlighted');
  ok(list.find((b) => b.featured).id === 'a-pile', 'the popular tier is the middle bundle');

  ok(bundleById('a-pile').name === 'A PILE', 'a bundle is found by id');
  ok(bundleById('nope') === null, 'an unknown bundle is null');
  ok(bundleForProduct(list[3].productId).id === 'a-heap', 'a product id finds its bundle');
  ok(productIds().length === 5, 'StoreKit is asked about all five products');

  ok(list.every((b) => b.bonus >= 0 && b.base > 0), 'no bundle carries a negative base or bonus');
  ok(list.every((b) => bundleTotal(b) === b.base + b.bonus), 'the total is always base plus bonus');

  // Copy matches the real shelf: 4,000 entry flyer, 80,000 paid level.
  ok(bundleTotal(list[0]) >= 4000, 'the entry pack covers the cheapest flyer');
  ok(bundleTotal(list[2]) >= 24000, 'the large pack covers a rare flyer');
  ok(bundleTotal(list[3]) >= 54000, 'the premium pack covers the legendary flyer');
  ok(bundleTotal(list[4]) >= 160000, 'the top pack covers two 80,000 levels');
  ok(!/three levels|nine levels|1\.5 levels/i.test(list.map((b) => b.blurb).join(' ')), 'no pack blurb quotes the old level count');
}

/* --------------------------------------------------------------- the ledger */

const verifiedTx = (id, amount = 3000) => ({
  id,
  productId: 'com.almeida.ouch.bucks.pile',
  bundleId: 'a-pile',
  amount,
  provider: 'sandbox',
  verified: true,
});

{
  const store = memory();
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: store });

  const first = ledger.apply(verifiedTx('tx-1'));
  ok(first.ok && first.amount === 3000, 'a verified transaction pays its Ouch Bucks');
  ok(wallet.balance() === 3000, 'the balance moves by exactly the bundle amount');
  ok(ledger.has('tx-1'), 'the transaction is remembered');

  const again = ledger.apply(verifiedTx('tx-1'));
  ok(!again.ok && again.status === 'duplicate', 'the same transaction id is refused');
  ok(wallet.balance() === 3000, 'a repeated transaction pays nothing');

  const reloaded = createLedger({ wallet, storage: store });
  ok(reloaded.has('tx-1'), 'the record survives a reload');
  ok(!reloaded.apply(verifiedTx('tx-1')).ok, 'and is still refused after a reload');
  ok(wallet.balance() === 3000, 'the balance is untouched by the replay');

  // the wallet's own claim ledger is the second line of defence: wipe the
  // purchase ledger and the money still refuses to be paid twice
  const wiped = createLedger({ wallet, storage: memory() });
  const afterWipe = wiped.apply(verifiedTx('tx-1'));
  ok(!afterWipe.ok && afterWipe.status === 'duplicate',
    'a lost purchase ledger still cannot re-pay a wallet claim');
  ok(wallet.balance() === 3000, 'and the balance stays put');
}

{
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });

  const unverified = ledger.apply({ ...verifiedTx('tx-u'), verified: false });
  ok(!unverified.ok && unverified.status === 'unverified', 'an unverified transaction pays nothing');
  ok(wallet.balance() === 0, 'the balance is still zero');

  const missingId = ledger.apply({ ...verifiedTx(''), verified: true });
  ok(!missingId.ok && missingId.status === 'failed', 'a transaction without an id is refused');

  const zero = ledger.apply({ ...verifiedTx('tx-zero', 0) });
  ok(!zero.ok, 'a zero-amount transaction is refused');

  const negative = ledger.apply({ ...verifiedTx('tx-neg', -500) });
  ok(!negative.ok, 'a negative amount is refused');

  ok(wallet.balance() === 0, 'none of the refused attempts moved the balance');
  ok(ledger.list().length === 0, 'nothing was recorded as a purchase');
  ok(ledger.attempts().length >= 3, 'the refusals are kept for support');

  // a refused transaction can be verified properly later, and pays once
  const retry = ledger.apply({ ...verifiedTx('tx-u') });
  ok(retry.ok && wallet.balance() === 3000, 'a later verified attempt with the same id pays once');
  ok(ledger.list().length === 1, 'and is recorded exactly once');
}

{
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });

  // a restore hands back a year of purchases in one go
  for (const tx of [verifiedTx('old-1', 1200), verifiedTx('old-2', 3000), verifiedTx('old-3', 18000)]) {
    ok(ledger.apply(tx).ok, `a restored transaction pays (${tx.id})`);
  }
  ok(wallet.balance() === 22200, 'the restored balance adds up');
  ok(!ledger.apply(verifiedTx('old-2', 3000)).ok, 'restoring the same list again pays nothing');
  ok(wallet.balance() === 22200, 'the second restore changes nothing');
  ok(ledger.totalPurchased() === 22200, 'the ledger totals what was actually bought');
}

/* -------------------------------------------------------------- the bridge */

{
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const calls = [];
  const provider = {
    kind: 'native',
    async products() { return {}; },
    async purchase(productId) { calls.push(productId); return { state: 'purchased', id: 'apple-1', productId }; },
    async restore() { return []; },
    async finish(id) { calls.push(`finish:${id}`); },
  };
  const purchases = createPurchases({ ledger, config: { trustOnDevice: true }, provider });

  const res = await purchases.purchase('a-pile');
  ok(res.status === 'granted' && res.amount === 30000, 'a purchased transaction is granted');
  ok(wallet.balance() === 30000, 'the balance updates immediately');
  ok(calls.includes('com.almeida.ouch.bucks.pile'), 'StoreKit is asked for the bundle product');
  ok(calls.includes('finish:apple-1'), 'the transaction is finished with the store');

  const twice = await purchases.purchase('a-pile');
  ok(twice.status === 'duplicate', 'buying the same transaction twice pays once');
  ok(wallet.balance() === 30000, 'the duplicate leaves the balance alone');
}

{
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({
    ledger,
    config: { trustOnDevice: true },
    provider: {
      kind: 'native',
      async products() { return {}; },
      async purchase() { return { state: 'cancelled', id: '', productId: '' }; },
    },
  });
  const res = await purchases.purchase('a-pile');
  ok(res.status === 'cancelled', 'a cancelled purchase is reported as cancelled');
  ok(wallet.balance() === 0, 'a cancelled purchase grants nothing');
}

{
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({
    ledger,
    config: { trustOnDevice: true },
    provider: {
      kind: 'native',
      async products() { return {}; },
      async purchase() { throw new Error('store unavailable'); },
    },
  });
  const res = await purchases.purchase('a-heap');
  ok(res.status === 'failed', 'a storefront error is a failure');
  ok(wallet.balance() === 0, 'a failure grants nothing');
}

{
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({
    ledger,
    config: { trustOnDevice: true },
    provider: {
      kind: 'native',
      async products() { return {}; },
      async purchase(productId) { return { state: 'pending', productId }; },
    },
  });
  const res = await purchases.purchase('a-handful');
  ok(res.status === 'pending', 'a deferred purchase is reported as pending');
  ok(wallet.balance() === 0, 'a pending purchase grants nothing yet');
}

{
  // a live build with no verifier must not pay on the strength of a tap
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({
    ledger,
    config: {},
    provider: {
      kind: 'native',
      async products() { return {}; },
      async purchase(productId) { return { state: 'purchased', id: 'apple-2', productId }; },
    },
  });
  const res = await purchases.purchase('a-pile');
  ok(res.status === 'unverified', 'an unverifiable purchase is refused');
  ok(wallet.balance() === 0, 'and pays nothing');
  ok(ledger.list().length === 0, 'and is never recorded as a purchase');
}

{
  // a browser has no storefront at all
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({
    ledger,
    provider: {
      kind: 'web',
      async products() { return null; },
      async purchase() { return { state: 'failed', id: '', productId: '' }; },
      async restore() { return []; },
    },
  });
  ok(!purchases.available(), 'the web build cannot sell anything');
  const res = await purchases.purchase('ouch-vault');
  ok(res.status === 'unavailable', 'a web purchase is unavailable');
  ok(wallet.balance() === 0, 'and nothing is granted');
}

{
  // a server verifier is consulted when one is configured
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  let seen = null;
  const purchases = createPurchases({
    ledger,
    config: { verifyUrl: 'https://example.test/verify' },
    fetchImpl: async (url, init) => {
      seen = { url, body: JSON.parse(init.body) };
      return { ok: true, json: async () => ({ ok: true }) };
    },
    provider: {
      kind: 'native',
      async products() { return {}; },
      async purchase(productId) { return { state: 'purchased', id: 'apple-3', productId, receipt: 'jws' }; },
    },
  });
  const res = await purchases.purchase('a-heap');
  ok(res.status === 'granted', 'a server-verified purchase is granted');
  ok(seen.url === 'https://example.test/verify', 'the verifier receives the receipt');
  ok(seen.body.transactionId === 'apple-3' && seen.body.receipt === 'jws',
    'the verifier sees the transaction id and receipt');
  ok(wallet.balance() === 64000, 'the balance matches the bundle');
}

{
  // a verifier that says no means no money
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({
    ledger,
    config: { verifyUrl: 'https://example.test/verify' },
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: false }) }),
    provider: {
      kind: 'native',
      async products() { return {}; },
      async purchase(productId) { return { state: 'purchased', id: 'apple-4', productId }; },
    },
  });
  const res = await purchases.purchase('ouch-vault');
  ok(res.status === 'unverified', 'a rejected receipt is unverified');
  ok(wallet.balance() === 0, 'and grants nothing');
}

/* ----------------------------------------------------------- state mapping */

{
  ok(normalizeState('PURCHASED') === 'purchased', 'Apple state spellings normalise');
  ok(normalizeState('user_cancelled') === 'cancelled', 'a user cancel normalises');
  ok(normalizeState('deferred') === 'pending', 'a deferred payment is pending');
  ok(normalizeState('nonsense') === 'failed', 'an unknown state is a failure, never a purchase');
}

/* ---------------------------------------------------------------- rounding */

{
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const res = ledger.apply({ ...verifiedTx('tx-frac', 12.6) });
  ok(res.ok && wallet.balance() === 13, 'a fractional amount rounds like every other buck');
  ok(bucks(0) === 0, 'bucks() still refuses zero');
}

if (failures === 0) {
  console.log('store: all checks passed');
} else {
  console.log(`store: ${failures} failure(s)`);
  process.exitCode = 1;
}
