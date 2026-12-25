// The purchase ledger: a permanent record of every App Store transaction that
// has paid out, and of every attempt that did not.
//
// Its whole job is to make a grant happen once. Apple can re-deliver a finished
// transaction, a restore can hand back the last year of purchases, and a player
// can tap BUY twice; the ledger refuses the same transaction id every time, and
// the wallet refuses the same claim a second time underneath it. Two independent
// layers, so a cleared key or a lost write still cannot pay twice.
//
// Only verified transactions are recorded as paid. Refusals go into `attempts`,
// kept for support and debugging, and can never be mistaken for a purchase.

import { bucks } from './economy.js';
import { createKeyValueStore } from './platform.js';

const KEY = 'ouch.iap.v1';
const MAX_ATTEMPTS = 120;

const blank = () => ({ transactions: {}, attempts: [] });

export function createLedger({ wallet, storage = null, now = () => Date.now() } = {}) {
  const store = storage === null ? createKeyValueStore() : storage;

  function load() {
    if (!store) return blank();
    try {
      const raw = store.get(KEY);
      if (!raw) return blank();
      const parsed = JSON.parse(raw);
      const map = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
      return {
        transactions: map(parsed.transactions),
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts.slice(-MAX_ATTEMPTS) : [],
      };
    } catch (e) {
      // a corrupt ledger must not lock a paying player out of their balance;
      // the wallet's own claims still refuse a double grant
      return blank();
    }
  }

  let state = load();

  function save() {
    if (!store) return;
    try {
      store.set(KEY, JSON.stringify(state));
    } catch (e) { /* private mode: this session still refuses duplicates in memory */ }
  }

  function refresh() {
    if (!store) return;
    state = load();
  }

  function attempt(entry) {
    state.attempts.push({ at: now(), ...entry });
    if (state.attempts.length > MAX_ATTEMPTS) state.attempts = state.attempts.slice(-MAX_ATTEMPTS);
    save();
  }

  return {
    /**
     * Pay out a transaction, exactly once.
     *
     * `tx` is what the storefront reported: { id, productId, bundleId, amount,
     * provider, verified }. Nothing is paid unless `verified` is true; a
     * transaction id already in the ledger is refused without touching the
     * balance; Apple's transaction id — not ours — is the key, so a re-delivery
     * or a restore always lands on the same record.
     */
    apply(tx = {}) {
      refresh();
      const id = typeof tx.id === 'string' ? tx.id.trim() : '';
      const amount = bucks(tx.amount);
      const base = {
        id,
        productId: tx.productId || '',
        bundleId: tx.bundleId || '',
        amount,
        provider: tx.provider || 'unknown',
      };

      if (!id) {
        attempt({ ...base, status: 'failed', reason: 'no-transaction-id' });
        return { ok: false, status: 'failed', reason: 'no-transaction-id', amount: 0, balance: wallet.balance() };
      }

      if (state.transactions[id]) {
        // already paid: a restore, a replay, or a double tap. Never pay again.
        return { ok: false, status: 'duplicate', amount: 0, balance: wallet.balance(), at: state.transactions[id].at };
      }

      if (!tx.verified) {
        attempt({ ...base, status: 'unverified' });
        return { ok: false, status: 'unverified', amount: 0, balance: wallet.balance() };
      }

      if (!amount) {
        attempt({ ...base, status: 'failed', reason: 'bad-amount' });
        return { ok: false, status: 'failed', reason: 'bad-amount', amount: 0, balance: wallet.balance() };
      }

      const paid = wallet.grant(`iap:${id}`, amount, {
        label: tx.label || tx.bundleId || 'OUCH BUCKS',
        kind: 'iap',
      });

      if (!paid.ok) {
        // the wallet refuses a claim it has seen before; if its ledger and ours
        // disagree, trust the money and record it as a duplicate, never a grant
        const status = paid.duplicate ? 'duplicate' : 'failed';
        attempt({ ...base, status, reason: paid.reason || '' });
        return { ok: false, status, amount: 0, balance: wallet.balance() };
      }

      state.transactions[id] = {
        id,
        productId: base.productId,
        bundleId: base.bundleId,
        amount,
        provider: base.provider,
        at: now(),
      };
      save();
      return { ok: true, status: 'granted', amount, balance: paid.balance };
    },

    has(id) {
      refresh();
      return !!state.transactions[id];
    },

    /** Newest first, for the support screen or a future receipt list. */
    list() {
      refresh();
      return Object.values(state.transactions).sort((a, b) => b.at - a.at);
    },

    /** Refused or failed attempts, newest last. Never counted as purchases. */
    attempts() {
      refresh();
      return state.attempts.slice();
    },

    /** Total Ouch Bucks this device has bought, for diagnostics only. */
    totalPurchased() {
      refresh();
      return Object.values(state.transactions).reduce((sum, t) => sum + (t.amount || 0), 0);
    },
  };
}
