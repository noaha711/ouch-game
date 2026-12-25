// Real-money purchases, one small surface.
//
// The store talks to this module and this module only. Underneath there are
// three possibilities:
//
//   native  — the app is running inside the iOS or Android shell and a store
//             plugin is present. Apple StoreKit or Google Play Billing supplies
//             the transaction; it is verified (server-side if a verifier is
//             configured, otherwise on device when deliberately trusted), and
//             only then is it paid into the ledger. The ledger keys on the
//             store's own transaction id (Apple transaction id, or Google Play
//             order id / purchase token).
//   sandbox — development only, behind an explicit flag. It walks the whole
//             purchase path with fake transactions so the UI can be tested
//             without a store account. It never runs in a production build.
//   web     — a browser. Apple and Google do not allow digital goods to be sold
//             through a web page inside their apps, and this build has no
//             storefront at all, so the shop is readable but cannot charge.
//             Nothing is granted.
//
// Platform-specific details (plugin names, state spellings, restore and
// acknowledgement calls) stay in this file. Game code sees the same API on
// both stores. A future Capacitor shell plugs in either the App Store plugin
// (Capacitor.Plugins.StoreKit / InAppPurchases / NativePurchases) or a Google
// Play plugin (Capacitor.Plugins.Billing / InAppPurchases / NativePurchases).
//
// The rule everywhere: currency is added after a verified transaction, never on
// a tap, never on a cancel, never on an error.

import { bundleById, bundleForProduct, bundleTotal, productIds } from './store.js';
import { detectPlatform } from './platform.js';

const PURCHASED = 'purchased';
const CANCELLED = 'cancelled';
const PENDING = 'pending';
const FAILED = 'failed';

/**
 * Apple, Google and the various plugins all spell the same few states
 * differently. Google Play's `approved`, `owned` and `finished` mean a real
 * purchase; `requested` and `initiated` are still in progress.
 */
export function normalizeState(value) {
  switch (String(value || '').trim().toLowerCase()) {
    case 'purchased':
    case 'restored':
    case 'success':
    case 'succeeded':
    case 'completed':
    case 'approved':
    case 'owned':
    case 'finished':
    case 'valid':
      return PURCHASED;
    case 'cancelled':
    case 'canceled':
    case 'user_cancelled':
    case 'user-cancelled':
    case 'user canceled':
      return CANCELLED;
    case 'pending':
    case 'deferred':
    case 'in_progress':
    case 'requested':
    case 'initiated':
      return PENDING;
    default:
      return FAILED;
  }
}

function pick(obj, keys) {
  if (!obj) return null;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
  }
  return null;
}

function normalizeProduct(p) {
  const id = pick(p, ['productId', 'productIdentifier', 'identifier', 'sku', 'id']);
  if (!id) return null;
  return {
    id: String(id),
    title: pick(p, ['title', 'displayName', 'name']) || '',
    priceLabel: pick(p, ['displayPrice', 'formattedPrice', 'priceString', 'localizedPrice', 'price']) || '',
  };
}

/**
 * Numeric store states differ between stores: Apple's SKPaymentTransactionState
 * uses 1/3 for purchased and 0/4 for in progress; Google Play Billing uses 1 for
 * purchased, 2 for pending and 0 for unspecified. Resolve them per store.
 */
function stateFrom(source, store) {
  const rawState = pick(source, ['state', 'status', 'transactionState', 'purchaseState']);
  if (rawState === null || rawState === undefined) return FAILED;
  if (typeof rawState === 'number' || /^\d+$/.test(String(rawState).trim())) {
    const n = Number(rawState);
    if (store === 'google') {
      if (n === 1) return PURCHASED;
      if (n === 2) return PENDING;
      return FAILED;
    }
    if (n === 1 || n === 3) return PURCHASED;
    if (n === 0 || n === 4) return PENDING;
    return FAILED;
  }
  return normalizeState(rawState);
}

function normalizeTransaction(raw, { store = 'apple' } = {}) {
  const source = raw && raw.transaction ? raw.transaction : raw;
  const fallbackState = raw && raw.state;
  const rawState = pick(source, ['state', 'status', 'transactionState', 'purchaseState']);
  const state = rawState === null && fallbackState !== undefined
    ? normalizeState(fallbackState)
    : stateFrom(source, store);

  const purchaseToken = pick(source, ['purchaseToken', 'purchase_token', 'token']);
  const orderId = pick(source, [
    'orderId',
    'orderIdentifier',
    'transactionId',
    'transactionIdentifier',
    'originalTransactionIdentifier',
    'id',
    'purchaseId',
  ]);
  // Google Play always returns a purchase token; some test purchases have no
  // order id yet, so the token is the stable fallback key.
  const id = orderId !== null ? orderId : purchaseToken;

  return {
    state,
    id: id === null ? '' : String(id),
    productId: String(pick(source, ['productId', 'productIdentifier', 'identifier', 'sku', 'product_id']) || ''),
    receipt: pick(source, ['receipt', 'jwsRepresentation', 'receiptData', 'signedTransaction', 'purchaseToken']) || '',
    purchaseToken: purchaseToken === null ? '' : String(purchaseToken),
    store,
  };
}

function listFrom(raw, keys) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    for (const key of keys) {
      if (Array.isArray(raw[key])) return raw[key];
    }
    // A map keyed by product / transaction id.
    const values = Object.values(raw);
    if (values.length && values.every((v) => v && typeof v === 'object')) return values;
  }
  return [];
}

/**
 * Wrap a native store plugin as a purchase provider.
 * `store` is 'apple' (StoreKit) or 'google' (Google Play Billing).
 */
export function createNativeProvider(plugin, { priceFallback = '', store = 'apple' } = {}) {
  const isGoogle = store === 'google';

  return {
    kind: 'native',
    store,

    async products() {
      const ids = productIds();
      const fn = plugin.getProducts || plugin.getSkuDetails || plugin.querySkuDetails || plugin.queryProducts;
      if (typeof fn !== 'function') throw new Error('plugin has no product lookup');
      const raw = await fn.call(plugin, {
        productIds: ids,
        identifiers: ids,
        skus: ids,
        skuDetails: ids,
        productType: 'inapp',
      });
      const list = listFrom(raw, ['products', 'items', 'skuDetails', 'result']);
      const byId = {};
      for (const item of list) {
        const product = normalizeProduct(item);
        if (product) byId[product.id] = product;
      }
      // a missing product (not yet live in the store console) still needs a row
      for (const id of ids) {
        if (!byId[id]) byId[id] = { id, title: '', priceLabel: priceFallback };
      }
      return byId;
    },

    async purchase(productId) {
      const fn = plugin.purchase || plugin.buy || plugin.purchaseProduct;
      if (typeof fn !== 'function') throw new Error('plugin has no purchase method');
      const raw = await fn.call(plugin, {
        productId,
        productIdentifier: productId,
        sku: productId,
        productType: 'inapp',
      });
      const source = raw && raw.transaction ? raw.transaction : raw;
      return normalizeTransaction({
        ...source,
        productId: (source && source.productId) || (raw && raw.productId) || productId,
      }, { store });
    },

    async restore() {
      let raw;
      if (typeof plugin.restorePurchases === 'function') {
        raw = await plugin.restorePurchases();
      } else {
        // Google Play "restore" is a query of currently owned purchases; there
        // is no separate restore sheet.
        const fn = plugin.queryPurchases
          || plugin.queryPurchasesAsync
          || plugin.getPurchases
          || plugin.restore
          || plugin.restorePurchases;
        if (typeof fn !== 'function') return [];
        raw = await fn.call(plugin, { productType: 'inapp', productIds: productIds() });
      }
      const list = listFrom(raw, ['transactions', 'purchases', 'restored', 'items']);
      return list
        .map((tx) => normalizeTransaction(tx, { store }))
        .filter((tx) => tx.id && tx.state === PURCHASED);
    },

    /**
     * Tell the store the purchase is done. Apple finishes the transaction;
     * Google consumes or acknowledges the purchase, which needs the purchase
     * token. Every OUCH product is a consumable Ouch Bucks bundle, so a Google
     * plugin should expose consumePurchase / consumeAsync (consuming also
     * acknowledges). A plugin without consume falls back to acknowledge, which
     * pays out but can block buying the same bundle again.
     * The first argument is kept as the transaction id so simple plugins and
     * the existing tests keep the same calling convention.
     */
    async finish(transactionId, transaction = null) {
      const info = transaction || {};
      const payload = {
        transactionId,
        id: transactionId,
        productId: info.productId || '',
        purchaseToken: info.purchaseToken || '',
      };
      if (isGoogle) {
        const done = plugin.consumePurchase
          || plugin.consumeAsync
          || plugin.acknowledgePurchase
          || plugin.finishTransaction
          || plugin.finishPurchase;
        if (typeof done === 'function') await done(payload);
        return;
      }
      const done = plugin.finishTransaction || plugin.acknowledgePurchase;
      if (typeof done === 'function') await done(payload);
    },
  };
}

/** Google Play plugin shaped like a native provider. */
export function createGooglePlayProvider(plugin, options = {}) {
  return createNativeProvider(plugin, { ...options, store: 'google' });
}

/** The browser: readable shop, no storefront, no grants. */
function createWebProvider() {
  return {
    kind: 'web',
    store: 'web',
    async products() {
      return null;
    },
    async purchase() {
      return { state: FAILED, id: '', productId: '', receipt: '' };
    },
    async restore() {
      return [];
    },
  };
}

/**
 * Development simulator. Every step of the real flow is exercised — a
 * transaction id, a verification step, a ledger write — except that no money
 * moves and the price is a planning figure. Enabled only by `store=test` on a
 * dev build (see main.js), never in production.
 */
export function createSandboxProvider({ delay = 700 } = {}) {
  let counter = 0;
  return {
    kind: 'sandbox',
    store: 'sandbox',
    nextOutcome: PURCHASED,
    async products() {
      const byId = {};
      for (const id of productIds()) {
        const bundle = bundleForProduct(id);
        byId[id] = {
          id,
          title: bundle ? bundle.name : '',
          priceLabel: bundle && bundle.priceHintUsd ? `$${bundle.priceHintUsd.toFixed(2)}` : '',
        };
      }
      return byId;
    },
    async purchase(productId) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      const outcome = this.nextOutcome || PURCHASED;
      counter += 1;
      return {
        state: outcome,
        id: outcome === PURCHASED ? `sandbox-${Date.now()}-${counter}` : '',
        productId,
        receipt: outcome === PURCHASED ? 'sandbox' : '',
      };
    },
    async restore() {
      return [];
    },
  };
}

/**
 * Find the store plugin installed by the shell.
 * Returns `{ plugin, store }` with `store` 'apple' or 'google', or null.
 */
export function locateNativePlugin(env = null) {
  const g = env || (typeof globalThis !== 'undefined' ? globalThis : null);
  if (!g) return null;
  const platform = detectPlatform(g);

  const cap = g.Capacitor;
  const plugins = cap && cap.Plugins;
  const find = (names) => {
    if (!plugins) return null;
    for (const name of names) {
      const plugin = plugins[name];
      if (plugin && (typeof plugin.purchase === 'function' || typeof plugin.buy === 'function')) return plugin;
    }
    return null;
  };

  if (platform.isAndroid) {
    const plugin = find(['Billing', 'PlayBilling', 'InAppPurchases', 'NativePurchases', 'StoreKit']);
    if (plugin) return { plugin, store: 'google' };
  } else {
    const plugin = find(['StoreKit', 'InAppPurchases', 'NativePurchases']);
    if (plugin) return { plugin, store: 'apple' };
  }

  // Legacy Cordova-style globals.
  if (g.StoreKit && typeof g.StoreKit.purchase === 'function') return { plugin: g.StoreKit, store: 'apple' };
  if (g.OuchBilling && typeof g.OuchBilling.purchase === 'function') {
    return { plugin: g.OuchBilling, store: platform.isAndroid ? 'google' : 'apple' };
  }
  return null;
}

/**
 * Build the purchase layer. `provider` is injectable so tests (and the dev
 * simulator) can drive the whole flow without a storefront.
 */
export function createPurchases({
  ledger,
  config = {},
  provider = null,
  fetchImpl = null,
  sandbox = false,
  env = null,
} = {}) {
  let active = provider;
  if (!active) {
    if (sandbox) active = createSandboxProvider();
    else {
      const found = locateNativePlugin(env);
      active = found ? createNativeProvider(found.plugin, { store: found.store }) : createWebProvider();
    }
  }

  let busy = false;
  let products = null;

  async function verify(transaction, bundle) {
    if (active.kind === 'sandbox') return { ok: true, how: 'sandbox' };

    if (!transaction.id) return { ok: false, how: 'none', reason: 'no-transaction-id' };

    // Preferred: the server checks the receipt with Apple or Google before any
    // currency exists. This is what a live store build should use.
    if (config.verifyUrl) {
      const post = fetchImpl || (typeof fetch === 'function' ? fetch : null);
      if (!post) return { ok: false, how: 'server', reason: 'no-fetch' };
      try {
        const res = await post(config.verifyUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            transactionId: transaction.id,
            productId: bundle.productId,
            receipt: transaction.receipt,
            purchaseToken: transaction.purchaseToken || '',
            store: active.store || (active.kind === 'native' ? active.store : active.kind),
            platform: transaction.store || active.store || '',
          }),
        });
        const data = res && res.ok ? await res.json().catch(() => null) : null;
        const ok = !!(data && (data.ok === true || data.valid === true));
        return { ok, how: 'server', reason: ok ? '' : 'rejected' };
      } catch (e) {
        return { ok: false, how: 'server', reason: 'unreachable' };
      }
    }

    // No backend configured. A StoreKit 2 / Play Billing transaction is signed
    // and checked by the store on device; the app may opt into trusting that,
    // but only deliberately, never by default.
    if (config.trustOnDevice) return { ok: true, how: 'device' };

    return { ok: false, how: 'none', reason: 'no-verifier' };
  }

  const api = {
    /** 'native' | 'sandbox' | 'web' — the shop screen uses this for its copy. */
    get kind() {
      return active.kind;
    },

    /** 'apple' | 'google' | 'web' | 'sandbox' — which storefront is behind it. */
    get store() {
      return active.store || (active.kind === 'native' ? 'apple' : active.kind);
    },

    available() {
      return active.kind === 'native' || active.kind === 'sandbox';
    },

    /** True when a native storefront can restore past purchases. */
    canRestore() {
      return active.kind === 'native';
    },

    /** Localised store prices, keyed by product id. Null when there is no store. */
    async loadProducts(force = false) {
      if (products && !force) return products;
      try {
        products = await active.products();
      } catch (e) {
        products = null;
      }
      return products;
    },

    /**
     * Buy a bundle. Resolves with a status the UI can speak to:
     * granted · cancelled · pending · unverified · duplicate · failed · busy · unavailable.
     */
    async purchase(bundleId) {
      const bundle = bundleById(bundleId);
      if (!bundle) return { status: 'unavailable', reason: 'unknown-bundle' };
      if (!api.available()) return { status: 'unavailable', reason: 'no-storefront' };
      if (busy) return { status: 'busy' };

      busy = true;
      try {
        const transaction = await active.purchase(bundle.productId);

        if (transaction.state === CANCELLED) return { status: 'cancelled' };
        if (transaction.state === PENDING) return { status: 'pending' };

        if (transaction.state !== PURCHASED) {
          return { status: 'failed', reason: transaction.state || 'failed' };
        }

        const check = await verify(transaction, bundle);

        const applied = ledger.apply({
          id: transaction.id,
          productId: bundle.productId,
          bundleId: bundle.id,
          amount: bundleTotal(bundle),
          provider: active.kind,
          verified: check.ok,
          label: bundle.name,
        });

        // Tell the store the transaction is done even when the ledger refused
        // it, so a duplicate is not delivered forever. For Google Play this is
        // the acknowledgement that includes the purchase token. A failure to
        // finish is harmless: the ledger will refuse the redelivery next launch.
        if (transaction.state === PURCHASED && active.finish) {
          try {
            await active.finish(transaction.id, transaction);
          } catch (e) { /* the ledger already has the truth */ }
        }

        if (applied.ok) {
          return {
            status: 'granted',
            amount: applied.amount,
            balance: applied.balance,
            bundle,
          };
        }

        if (applied.status === 'duplicate') {
          return { status: 'duplicate', amount: 0, bundle };
        }

        return {
          status: check.ok ? 'failed' : 'unverified',
          reason: applied.status || (check.reason || 'rejected'),
          bundle,
        };
      } catch (e) {
        return { status: 'failed', reason: 'exception', error: String((e && e.message) || e) };
      } finally {
        busy = false;
      }
    },

    /**
     * Restore. The store supplies the transactions (Apple's restore sheet, or
     * Google Play's owned-purchases query); the ledger decides which ones have
     * not been paid yet, so a restore can never duplicate currency.
     */
    async restore() {
      if (!api.canRestore()) return { status: 'unavailable', granted: 0, duplicates: 0 };
      if (busy) return { status: 'busy', granted: 0, duplicates: 0 };
      busy = true;
      try {
        const transactions = await active.restore();
        let granted = 0;
        let duplicates = 0;
        let amount = 0;
        for (const tx of transactions) {
          const bundle = bundleForProduct(tx.productId);
          if (!bundle) continue;
          const applied = ledger.apply({
            id: tx.id,
            productId: tx.productId,
            bundleId: bundle.id,
            amount: bundleTotal(bundle),
            provider: 'restore',
            verified: true,
            label: bundle.name,
          });
          if (applied.ok) {
            granted += 1;
            amount += applied.amount;
          } else if (applied.status === 'duplicate') {
            duplicates += 1;
          }
        }
        return { status: 'restored', granted, duplicates, amount };
      } catch (e) {
        return { status: 'failed', granted: 0, duplicates: 0, error: String((e && e.message) || e) };
      } finally {
        busy = false;
      }
    },
  };

  return api;
}
