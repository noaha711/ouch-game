// Ouch Bucks: the player's balance, what they own, and the claim ledger that
// makes every payout happen exactly once.
//
// The wallet knows nothing about challenges. It is handed a claim id and an
// amount, pays the first time it sees that id and refuses every repeat, so a
// reload, a duplicated completion event or a replayed daily cycle cannot pay
// twice. The balance only ever moves through grant(), spend() and buy().
//
// Stored under its own key, separate from challenge progress: currency has to
// survive any future change to a challenge store, and a shop or an optional
// rewarded ad later has a clean place to pay into.

import { MAX_BALANCE, bucks } from './economy.js';
import { createSaveSlot } from './save.js';
import { createKeyValueStore } from './platform.js';

const KEY = 'ouch.wallet.v1';

/**
 * Claims are kept for good rather than pruned. A played day is four claims at
 * most (three challenges and the sweep), a few kilobytes a year, and keeping
 * them is what stops a moved clock from replaying a day already paid for.
 */

const blank = () => ({ balance: 0, earned: 0, claims: {}, owned: {} });

/**
 * Another tab writing the save fires `storage` in every other document, so the
 * balance on screen can follow it instead of waiting for a menu to reopen.
 */
function watchStorage(refreshState, notify) {
  if (typeof window === 'undefined' || !window.addEventListener) return;
  window.addEventListener('storage', (event) => {
    if (!event || event.key !== KEY) return;
    refreshState();
    notify();
  });
}

/**
 * `storage` and `now` are injectable so payouts, persistence and pruning can be
 * tested without a browser.
 */
export function createWallet({ storage = null, now = () => Date.now(), start = 0, watch = false } = {}) {
  const store = storage === null ? createKeyValueStore() : storage;
  const slot = createSaveSlot({ key: KEY, store });
  let state = load();
  const listeners = new Set();

  function load() {
    const fresh = () => (start > 0 ? { ...blank(), balance: bucks(start) } : blank());
    // A missing version is an existing unversioned save, not a reason to reset.
    const parsed = slot.read();
    if (!parsed) return fresh();
    const map = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
    return {
      balance: Math.min(MAX_BALANCE, bucks(parsed.balance)),
      earned: Math.max(0, Math.floor(Number(parsed.earned) || 0)),
      claims: map(parsed.claims),
      owned: map(parsed.owned),
    };
  }

  function save() {
    // The slot writes a backup first, so even a failed write leaves the old
    // balance and unlocks recoverable.
    return slot.write(state);
  }

  /**
   * Re-read the saved wallet before changing it. A second tab, a restored page or
   * a duplicated app instance would otherwise write a stale copy over a payout it
   * never saw, losing that claim and letting it be paid a second time.
   */
  function refresh() {
    if (!store) return;
    state = load();
  }

  function changed() {
    for (const fn of listeners) {
      try {
        fn(state.balance);
      } catch (e) { /* one broken listener must never block a payout */ }
    }
  }

  if (watch) watchStorage(refresh, changed);

  return {
    balance() {
      refresh();
      return state.balance;
    },

    /** Everything ever paid in, lifetime, across every claim. */
    earned() {
      refresh();
      return state.earned;
    },

    hasClaim(id) {
      refresh();
      return !!state.claims[id];
    },

    /**
     * Pay a claim exactly once. The id identifies the event for good:
     * `daily:<date>:<challenge>`, `daily-bonus:<date>`, `legend:<challenge>`.
     */
    grant(id, amount, meta = {}) {
      refresh();
      const value = bucks(amount);
      if (typeof id !== 'string' || !id || value <= 0) {
        return { ok: false, paid: 0, balance: state.balance, reason: 'invalid' };
      }
      if (state.claims[id]) {
        return { ok: false, paid: 0, balance: state.balance, duplicate: true, reason: 'claimed' };
      }
      if (state.balance + value > MAX_BALANCE) {
        return { ok: false, paid: 0, balance: state.balance, reason: 'overflow' };
      }
      state.balance += value;
      state.earned = (Number(state.earned) || 0) + value;
      state.claims[id] = {
        amount: value,
        at: now(),
        label: meta.label || '',
        kind: meta.kind || '',
      };
      if (!save()) {
        // the payout could not be written: take it back rather than hand out
        // money a reload would lose, or a claim that could be paid twice
        state.balance -= value;
        state.earned = Math.max(0, (Number(state.earned) || 0) - value);
        delete state.claims[id];
        return { ok: false, paid: 0, balance: state.balance, reason: 'unsaved' };
      }
      changed();
      return { ok: true, paid: value, balance: state.balance };
    },

    canAfford(amount) {
      refresh();
      const value = bucks(amount);
      return value > 0 && state.balance >= value;
    },

    /** Take money out. Only a purchase or an explicit charge should call this. */
    spend(amount, reason = 'purchase') {
      refresh();
      const value = bucks(amount);
      if (value <= 0) return { ok: false, spent: 0, balance: state.balance, reason: 'invalid' };
      if (state.balance < value) {
        return { ok: false, spent: 0, balance: state.balance, reason: 'insufficient' };
      }
      state.balance -= value;
      if (!save()) {
        // nothing was written, so nothing may be lost: give the money back and
        // report the failure, exactly as a refused purchase does
        state.balance += value;
        return { ok: false, spent: 0, balance: state.balance, reason: 'unsaved' };
      }
      changed();
      return { ok: true, spent: value, balance: state.balance, reason };
    },

    owns(id) {
      refresh();
      return !!state.owned[id];
    },

    /**
     * Buy something once. Refuses an item already owned, a price that is not a
     * real price, and a purchase the balance cannot cover, and takes the money
     * once.
     */
    buy(item = {}) {
      refresh();
      const id = typeof item.id === 'string' ? item.id : '';
      const price = bucks(item.price);
      if (!id) return { ok: false, balance: state.balance, reason: 'unknown-item' };
      if (state.owned[id]) return { ok: false, balance: state.balance, reason: 'owned' };
      if (price <= 0) return { ok: false, balance: state.balance, reason: 'bad-price' };
      if (state.balance < price) {
        return { ok: false, balance: state.balance, reason: 'insufficient' };
      }
      state.balance -= price;
      const record = { price, at: now() };
      // Optional recovery metadata (for example which room was bought to hang).
      // It is written in the same atomic save as the debit and the unlock.
      if (item.meta && typeof item.meta === 'object') {
        if (item.meta.chosen === true) record.chosen = true;
      }
      state.owned[id] = record;
      if (!save()) {
        // the purchase could not be written: put the money and ownership back
        state.balance += price;
        delete state.owned[id];
        return { ok: false, balance: state.balance, reason: 'unsaved' };
      }
      changed();
      return { ok: true, spent: price, balance: state.balance };
    },

    owned() {
      refresh();
      return { ...state.owned };
    },

    /** A UI hook: called with the new balance after every change. */
    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** The game's single wallet. */
export const wallet = createWallet({ watch: true });
