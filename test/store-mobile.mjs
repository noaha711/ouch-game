// Phase 21: store-neutral purchases — Google Play provider, state spellings and
// plugin lookup alongside the existing Apple/StoreKit path.
import assert from 'node:assert/strict';
import { createWallet } from '../src/wallet.js';
import { createLedger } from '../src/ledger.js';
import {
  createPurchases,
  createNativeProvider,
  createGooglePlayProvider,
  normalizeState,
  locateNativePlugin,
} from '../src/purchases.js';
import { bundleById, bundleForProduct, bundleTotal, productIds } from '../src/store.js';

const memory = () => {
  const map = new Map();
  return { get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, v) };
};

const POCKET = bundleById('pocket-change');
const PILE = bundleById('a-pile');
assert.ok(POCKET && PILE, 'test bundles exist');

const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/* ------------------------------------------------------------- state spellings */
{
  for (const word of ['approved', 'owned', 'finished', 'valid', 'APPROVED', 'Finished']) {
    assert.equal(normalizeState(word), 'purchased', `${word} is a real purchase`);
  }
  for (const word of ['requested', 'initiated']) {
    assert.equal(normalizeState(word), 'pending', `${word} is still in progress`);
  }
  assert.equal(normalizeState('nonsense'), 'failed', 'unknown states stay failed');
  assert.equal(normalizeState(''), 'failed');
}

/* ------------------------------------------------------------ Google Play shape */
function makeGooglePlugin() {
  const calls = { ack: [], restored: 0, lastPurchase: null, lastProducts: null };
  const plugin = {
    async getProducts(options) {
      calls.lastProducts = options;
      return {
        products: [
          { sku: POCKET.productId, title: 'Pocket Change', formattedPrice: '$1.99' },
          { sku: PILE.productId, title: 'A Pile', formattedPrice: '$9.99', price: '$9.99' },
        ],
      };
    },
    async purchase(options) {
      calls.lastPurchase = options;
      return {
        purchaseState: 1,
        orderId: 'GPA.1234-5678',
        purchaseToken: 'tok-abc',
        sku: options.sku,
        productId: options.productId,
      };
    },
    async queryPurchases() {
      calls.restored += 1;
      return {
        purchases: [
          { purchaseState: 1, orderId: 'GPA.old', purchaseToken: 'tok-old', sku: PILE.productId },
          { purchaseState: 2, orderId: 'GPA.pending', purchaseToken: 'tok-pending', sku: POCKET.productId },
          { purchaseState: 0, orderId: 'GPA.none', purchaseToken: 'tok-none', sku: POCKET.productId },
        ],
      };
    },
    async acknowledgePurchase(payload) {
      calls.ack.push(payload);
    },
  };
  return { plugin, calls };
}

{
  const { plugin, calls } = makeGooglePlugin();
  const provider = createGooglePlayProvider(plugin);
  assert.equal(provider.kind, 'native');
  assert.equal(provider.store, 'google');

  const products = await provider.products();
  assert.ok(calls.lastProducts.productIds.includes(POCKET.productId), 'product ids are requested');
  assert.ok(calls.lastProducts.skus.includes(POCKET.productId), 'and sent as skus too');
  assert.equal(products[POCKET.productId].title, 'Pocket Change');
  assert.equal(products[POCKET.productId].priceLabel, '$1.99');
  assert.equal(products[PILE.productId].priceLabel, '$9.99');
  const missing = productIds().find((id) => id !== POCKET.productId && id !== PILE.productId);
  assert.ok(missing, 'a product not returned by the store exists in the catalogue');
  assert.equal(products[missing].priceLabel, '', 'no fallback price is invented for a missing product');

  const tx = await provider.purchase(POCKET.productId);
  assert.equal(calls.lastPurchase.sku, POCKET.productId);
  assert.equal(tx.state, 'purchased', 'purchaseState 1 is purchased');
  assert.equal(tx.id, 'GPA.1234-5678', 'the Google order id is the ledger key');
  assert.equal(tx.productId, POCKET.productId);
  assert.equal(tx.purchaseToken, 'tok-abc', 'the purchase token is kept for acknowledgement');
  assert.equal(tx.store, 'google');

  const pending = await provider.restore();
  assert.equal(calls.restored, 1, 'Google restore queries owned purchases');
  assert.equal(pending.length, 1, 'only purchased rows are restored');
  assert.equal(pending[0].id, 'GPA.old');
  assert.equal(pending[0].productId, PILE.productId);

  await provider.finish('GPA.1234-5678', tx);
  assert.equal(calls.ack.length, 1, 'Google falls back to acknowledgePurchase when no consume method exists');
  assert.equal(calls.ack[0].transactionId, 'GPA.1234-5678');
  assert.equal(calls.ack[0].purchaseToken, 'tok-abc', 'acknowledgement carries the purchase token');
  assert.equal(calls.ack[0].productId, POCKET.productId);

  // Consumable currency bundles: consuming is preferred over plain acknowledge.
  const consumed = [];
  const consuming = createGooglePlayProvider({
    consumePurchase: async (payload) => { consumed.push(payload); },
    acknowledgePurchase: async () => { throw new Error('acknowledge must not run when consume is available'); },
  });
  await consuming.finish('GPA.1234-5678', tx);
  assert.equal(consumed.length, 1, 'consumePurchase is used for consumable Ouch Bucks bundles');
  assert.equal(consumed[0].purchaseToken, 'tok-abc');
  assert.equal(consumed[0].productId, POCKET.productId);
}

{
  // A token-only purchase (no order id yet): the token is the stable key.
  const tokenOnly = createGooglePlayProvider({
    purchase: async () => ({ purchaseState: 1, purchaseToken: 'tok-only', sku: POCKET.productId }),
  });
  const tx = await tokenOnly.purchase(POCKET.productId);
  assert.equal(tx.id, 'tok-only');
  assert.equal(tx.purchaseToken, 'tok-only');

  const pending = createGooglePlayProvider({ purchase: async () => ({ purchaseState: 2, purchaseToken: 'tok-p' }) });
  assert.equal((await pending.purchase(POCKET.productId)).state, 'pending', 'purchaseState 2 is pending');

  const unspecified = createGooglePlayProvider({ purchase: async () => ({ purchaseState: 0, purchaseToken: 'tok-0' }) });
  assert.equal((await unspecified.purchase(POCKET.productId)).state, 'failed', 'purchaseState 0 is not a purchase');

  const words = createGooglePlayProvider({ purchase: async () => ({ state: 'approved', purchaseToken: 'tok-w', productId: POCKET.productId }) });
  assert.equal((await words.purchase(POCKET.productId)).state, 'purchased', 'cordova-style approved is purchased');

  const cancelled = createGooglePlayProvider({ purchase: async () => ({ state: 'user_cancelled' }) });
  assert.equal((await cancelled.purchase(POCKET.productId)).state, 'cancelled');

  const missingAck = createGooglePlayProvider({ purchase: async () => ({ purchaseState: 1, purchaseToken: 't' }) });
  await missingAck.finish('t', { purchaseToken: 't' }); // no acknowledge method: harmless no-op

  const noProducts = createGooglePlayProvider({ purchase: async () => ({}) });
  await assert.rejects(() => noProducts.products(), /no product lookup/);
}

{
  // Apple numeric transactionState and existing shape still work.
  const apple = createNativeProvider({
    async purchase() {
      return { transactionState: 3, transactionIdentifier: 'apple-restored', productId: POCKET.productId };
    },
  });
  const tx = await apple.purchase(POCKET.productId);
  assert.equal(tx.state, 'purchased', 'Apple transactionState 3 (restored) is purchased');
  assert.equal(tx.id, 'apple-restored');
  assert.equal(tx.store, 'apple');

  const failed = createNativeProvider({ async purchase() { return { transactionState: 2 } } });
  assert.equal((await failed.purchase(POCKET.productId)).state, 'failed', 'Apple transactionState 2 is failed');

  const iosPlugin = {
    getProducts: async () => [{ productId: POCKET.productId, displayPrice: '$1.99', title: 'Pocket Change' }],
    purchase: async () => ({ state: 'purchased', transactionId: 'apple-1', productId: POCKET.productId }),
    restorePurchases: async () => [{ transactionId: 'apple-old', state: 'purchased', productId: PILE.productId }],
    finishTransaction: async (payload) => { globalThis.__appleFinish = payload; },
  };
  const provider = createNativeProvider(iosPlugin);
  assert.equal(provider.store, 'apple');
  await provider.finish('apple-1', tx);
  assert.equal(globalThis.__appleFinish.transactionId, 'apple-1', 'Apple finish payload keeps the transaction id');
  delete globalThis.__appleFinish;
}

/* --------------------------------------------------------- purchases with Google */
{
  const { plugin, calls } = makeGooglePlugin();
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({
    ledger,
    provider: createGooglePlayProvider(plugin),
    config: { trustOnDevice: true },
  });
  assert.equal(purchases.kind, 'native');
  assert.equal(purchases.store, 'google');
  assert.equal(purchases.available(), true);
  assert.equal(purchases.canRestore(), true);

  const before = wallet.balance();
  const first = await purchases.purchase('pocket-change');
  assert.equal(first.status, 'granted');
  assert.equal(first.amount, bundleTotal(POCKET));
  assert.equal(wallet.balance(), before + bundleTotal(POCKET));
  assert.equal(calls.ack.length, 1, 'a granted purchase is acknowledged');
  assert.equal(calls.ack[0].purchaseToken, 'tok-abc');

  // Same Google order id delivered again: duplicate, no second grant.
  const again = await purchases.purchase('pocket-change');
  assert.equal(again.status, 'duplicate');
  assert.equal(wallet.balance(), before + bundleTotal(POCKET), 'a duplicate never adds currency');
  assert.equal(calls.ack.length, 2, 'the duplicate is still acknowledged so it is not redelivered');

  // Restore through the Google owned-purchases query.
  const restored = await purchases.restore();
  assert.equal(restored.status, 'restored');
  assert.equal(restored.granted, 1, 'the old purchase pays once');
  assert.equal(restored.duplicates, 0);
  assert.equal(wallet.balance(), before + bundleTotal(POCKET) + bundleTotal(PILE));
  const restoredAgain = await purchases.restore();
  assert.equal(restoredAgain.granted, 0);
  assert.equal(restoredAgain.duplicates, 1, 'the same old purchase is refused on the next restore');
}

{
  // Server verification receives the Google purchase token and store name.
  const { plugin } = makeGooglePlugin();
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = { url, body: JSON.parse(init.body) };
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const purchases = createPurchases({
    ledger,
    provider: createGooglePlayProvider(plugin),
    fetchImpl,
    config: { verifyUrl: 'https://example.test/verify' },
  });
  const res = await purchases.purchase('pocket-change');
  assert.equal(res.status, 'granted');
  assert.equal(seen.body.transactionId, 'GPA.1234-5678');
  assert.equal(seen.body.productId, POCKET.productId);
  assert.equal(seen.body.purchaseToken, 'tok-abc', 'the verifier can check the Google token');
  assert.equal(seen.body.store, 'google');
  assert.equal(seen.body.platform, 'google');
}

{
  // A crashing consume/acknowledge never blocks the grant: the ledger is the truth.
  const { plugin } = makeGooglePlugin();
  plugin.acknowledgePurchase = async () => { throw new Error('billing unavailable'); };
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({
    ledger,
    provider: createGooglePlayProvider(plugin),
    config: { trustOnDevice: true },
  });
  const res = await purchases.purchase('pocket-change');
  assert.equal(res.status, 'granted', 'a failed finish still keeps the paid grant');
  assert.equal(wallet.balance(), bundleTotal(POCKET));
}

{
  // No server and no trust flag: never grants.
  const { plugin } = makeGooglePlugin();
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const purchases = createPurchases({ ledger, provider: createGooglePlayProvider(plugin) });
  const res = await purchases.purchase('pocket-change');
  assert.equal(res.status, 'unverified');
  assert.equal(wallet.balance(), 0);
}

/* ------------------------------------------------------------ plugin lookup */
{
  const androidEnv = {
    navigator: { userAgent: ANDROID_UA, platform: 'Linux armv8l', maxTouchPoints: 5 },
    Capacitor: {
      getPlatform: () => 'android',
      isNativePlatform: () => true,
      Plugins: { Billing: { purchase: async () => ({}) }, StoreKit: { purchase: async () => ({}) } },
    },
  };
  const found = locateNativePlugin(androidEnv);
  assert.equal(found.store, 'google', 'Android shell picks the Google Play plugin');
  assert.equal(found.plugin, androidEnv.Capacitor.Plugins.Billing);

  const iosEnv = {
    navigator: { userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5 },
    Capacitor: {
      getPlatform: () => 'ios',
      isNativePlatform: () => true,
      Plugins: { StoreKit: { purchase: async () => ({}) } },
    },
  };
  const iosFound = locateNativePlugin(iosEnv);
  assert.equal(iosFound.store, 'apple', 'iOS shell picks the StoreKit plugin');
  assert.equal(iosFound.plugin, iosEnv.Capacitor.Plugins.StoreKit);

  assert.equal(locateNativePlugin({ navigator: { userAgent: WINDOWS_UA } }), null, 'a browser has no native plugin');
  const legacy = { navigator: { userAgent: ANDROID_UA }, OuchBilling: { purchase: async () => ({}) } };
  assert.equal(locateNativePlugin(legacy).store, 'google', 'the legacy bridge follows the platform');

  // createPurchases builds the provider from the shell environment.
  const wallet = createWallet({ storage: memory() });
  const ledger = createLedger({ wallet, storage: memory() });
  const auto = createPurchases({ ledger, env: iosEnv, config: { trustOnDevice: true } });
  assert.equal(auto.kind, 'native');
  assert.equal(auto.store, 'apple');
  assert.equal(auto.canRestore(), true);

  const web = createPurchases({ ledger, env: { navigator: { userAgent: WINDOWS_UA } } });
  assert.equal(web.kind, 'web');
  assert.equal(web.store, 'web');
  assert.equal(web.available(), false);
  const noStore = await web.purchase('pocket-change');
  assert.equal(noStore.status, 'unavailable');
  assert.equal(wallet.balance(), 0, 'the browser never grants');
}

console.log('store-mobile: all checks passed');
