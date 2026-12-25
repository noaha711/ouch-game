// The OUCH Store: the shelf the player spends Ouch Bucks on.
//
// Three sections, and one rule each:
//   characters  bought through the roster, which also equips the flyer
//   backdrops   bought through the shelf, which also hangs the room
//   levels      bought here. A level is the only thing the game owns outright
//               and no other screen keeps a record of it, so this module adds
//               that record in its own save key.
//
// Money only ever moves through the wallet, which refuses an item it already
// owns and a balance that cannot cover the price. Nothing here can charge twice
// or take a balance below zero, because nothing here writes a balance at all.
//
// Urban Jungle is the free starting level. It is listed like the others so the
// shelf has three places on it, but it can never be sold, locked or lost: it is
// free in the look-up, not a row in the save.
import { createSaveSlot } from './save.js';
import { createKeyValueStore } from './platform.js';
import { wallet as gameWallet } from './wallet.js';

const KEY = 'ouch.levels.v1';

/** The level that ships with the game. Never for sale, always playable. */
export const FREE_LEVEL = 'downtown';

/**
 * TEST ACCESS — development only.
 *
 * The levels listed here can be entered without buying them, for testing. This
 * is not ownership: the store still shows the real price, the save still holds
 * no purchase, and nothing is ever charged. The level picker says TEST ACCESS
 * so it is never mistaken for a completed purchase.
 *
 * To restore normal locked purchasing, empty this list:
 *
 *   export const TEST_LEVEL_ACCESS = [];
 *
 * The prices above stay the intended shelf prices either way.
 */
export const TEST_LEVEL_ACCESS = ['waterpark', 'themepark'];

/**
 * The three places on the shelf, in the order the level picker runs.
 *
 * The price here is the single source for the store and for the lock on the
 * level picker. `photo` is the same artwork the picker and the loading card use,
 * so a player never sees two pictures of one level.
 */
export const LEVEL_PRODUCTS = [
  {
    id: 'downtown',
    name: 'URBAN JUNGLE',
    tag: 'STREET',
    price: 0,
    free: true,
    accent: '#ffb02e',
    photo: './levels/downtown.jpg?v=6',
    pitch: 'The street that started it all. Included with the game for good.',
  },
  {
    id: 'waterpark',
    name: 'SPLASH WORLD',
    tag: 'WATER PARK',
    price: 80000,
    free: false,
    accent: '#37b6e8',
    photo: './levels/waterpark.jpg?v=6',
    pitch: 'Slide towers, a lazy river and a wave pool that never stops.',
  },
  {
    id: 'themepark',
    name: 'THEME PARK',
    tag: 'AMUSEMENT PARK',
    price: 80000,
    free: false,
    accent: '#ff9f43',
    photo: './levels/themepark.jpg?v=6',
    pitch: 'A moonlit castle, a looping coaster and a midway full of lights.',
  },
];

/** The three sections of the store, in the order the tabs run. */
export const SHOP_TABS = ['characters', 'backdrops', 'levels'];

// One read-only price catalog for the Store, Gallery and Play confirmations.
for (const product of LEVEL_PRODUCTS) Object.freeze(product);
Object.freeze(LEVEL_PRODUCTS);

export const levelProduct = (id) => LEVEL_PRODUCTS.find((p) => p.id === id) || null;

/** What one level costs. A level that does not exist costs nothing. */
export function levelPrice(id) {
  const p = levelProduct(id);
  return p && !p.free ? p.price : 0;
}

/**
 * What the store should say about one item, from two facts: whether it is
 * already owned, and whether the balance covers the price. Pure, so the same
 * answer can be checked in a test without a screen.
 */
export function purchaseState({ owned = false, price = 0, balance = 0 } = {}) {
  const value = Math.max(0, Math.round(Number(price) || 0));
  const have = Math.max(0, Math.round(Number(balance) || 0));
  if (owned) return { status: 'owned', missing: 0 };
  if (value <= 0) return { status: 'included', missing: 0 };
  if (have >= value) return { status: 'affordable', missing: 0 };
  return { status: 'short', missing: value - have };
}

/**
 * Which levels this player has paid for.
 *
 * Two records hold the same fact. The wallet owns `level:<id>` as part of the
 * purchase that took the money, which is one atomic save. This shelf keeps its
 * own copy so a future change to the wallet cannot lose a level, and so the
 * shelf can be read without asking the money about it. Either record is enough
 * to own the level, which is what makes a lost save key harmless.
 *
 * `storage` and `now` are injectable so the record can be tested without a
 * browser.
 */
export function createLevelAccess({ wallet, storage = null, now = () => Date.now(), tests = TEST_LEVEL_ACCESS } = {}) {
  const store = storage === null ? createKeyValueStore() : storage;
  const slot = createSaveSlot({ key: KEY, store });
  const listeners = new Set();

  function load() {
    const parsed = slot.read();
    const owned = parsed && parsed.owned && typeof parsed.owned === 'object' && !Array.isArray(parsed.owned)
      ? { ...parsed.owned }
      : {};
    return { owned };
  }

  let state = load();

  function save() {
    return slot.write(state);
  }

  function changed() {
    for (const fn of listeners) {
      try {
        fn();
      } catch (e) { /* one broken listener must never block a purchase */ }
    }
  }

  const api = {
    list() {
      return LEVEL_PRODUCTS.map((p) => ({ ...p, owned: api.owns(p.id) }));
    },

    product: levelProduct,

    price: levelPrice,

    /** The free level is owned from the first launch, whatever the save says. */
    owns(id) {
      const p = levelProduct(id);
      if (!p) return false;
      if (p.free) return true;
      if (state.owned[id]) return true;
      return typeof wallet.owns === 'function' ? wallet.owns(`level:${id}`) : false;
    },

    /** Testing access: enterable now, not owned. Never a purchase. */
    testAccess(id) {
      return tests.includes(id);
    },

    /** Can this level be entered right now — bought, free, or on test access? */
    canPlay(id) {
      return api.owns(id) || api.testAccess(id);
    },

    /**
     * Buy a level once, at the listed price.
     *
     * The wallet takes the money and writes its ownership in one save. Only then
     * is the shelf's own record written, so a failed second write leaves the
     * level owned rather than paid for and missing. Nothing is charged for a
     * level that is free, already owned, or beyond the balance.
     */
    buy(id) {
      const p = levelProduct(id);
      if (!p) return { ok: false, reason: 'unknown' };
      if (p.free || p.price <= 0) return { ok: false, reason: 'included' };
      if (api.owns(id)) return { ok: false, reason: 'owned' };
      const res = wallet.buy({ id: `level:${id}`, price: p.price });
      if (!res.ok) return { ok: false, reason: res.reason, balance: res.balance };
      state = { ...state, owned: { ...state.owned, [id]: { price: p.price, at: now() } } };
      save();
      changed();
      return { ok: true, spent: p.price, balance: res.balance };
    },

    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  return api;
}

/** The game's single level record. */
export const levelAccess = createLevelAccess({ wallet: gameWallet });
