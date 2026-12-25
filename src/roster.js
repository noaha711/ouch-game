// The roster: player state for the sixteen flyers.
//
// Character definitions live in characterCatalog.js. This module only resolves
// ownership and selection against them: ownership lives in the wallet
// (`char:<id>`), the equipped character in its own small save key, so a roster
// change can never break challenge progress. Nothing here touches physics:
// every character uses the same ragdoll, mass and colliders.

import { wallet as gameWallet } from './wallet.js';
import { createSaveSlot } from './save.js';
import { createKeyValueStore } from './platform.js';
import {
  CHARACTERS, RARITY, RARITY_BANDS,
  characterById, charactersByRarity, describeCharacter, inPriceBand,
} from './characterCatalog.js';

export { CHARACTERS, RARITY, RARITY_BANDS, characterById, charactersByRarity, inPriceBand };


const KEY = 'ouch.roster.v1';
const STARTER = 'noah';

// Development-only test access for the Volume 2 flyers. It is off unless the
// page is opened with ?v2=1 (or ?testFlyers=vol2), which sets a small local
// flag so the three new flyers stay selectable through a test session without
// touching wallet ownership, production entitlements or save data.
const VOLUME_TWO_TEST = new Set(['zina-torque', 'ines-mare', 'ruby-encore']);
// QA builds can open the whole catalog to testers. It is off unless the build
// sets VITE_TEST_ALL_FLYERS=1, so a normal release keeps wallet ownership.
const ALL_FLYERS_TEST_BUILD = (() => {
  try { return !!(import.meta && import.meta.env && import.meta.env.VITE_TEST_ALL_FLYERS === '1'); } catch (e) { return false; }
})();
const ALL_FLYER_IDS = new Set(CHARACTERS.map((c) => c.id));
const VOLUME_TWO_TEST_BUILD = (() => {
  try { return !!(import.meta && import.meta.env && import.meta.env.DEV); } catch (e) { return false; }
})();
let volumeTwoTestCache = null;
export function volumeTwoTestAccess() {
  // Production builds never grant test access, even if the URL or local flag is set.
  if (!VOLUME_TWO_TEST_BUILD) return false;
  if (volumeTwoTestCache !== null) return volumeTwoTestCache;
  let on = false;
  try {
    if (typeof window !== 'undefined' && window.location) {
      const q = new URLSearchParams(window.location.search);
      if (q.get('v2') === '0') {
        try { localStorage.removeItem('ouch.dev.vol2'); } catch (e) { /* private mode */ }
      } else {
        on = q.get('v2') === '1' || q.get('testFlyers') === 'vol2';
        if (on) {
          try { localStorage.setItem('ouch.dev.vol2', '1'); } catch (e) { /* private mode */ }
        } else {
          try { on = localStorage.getItem('ouch.dev.vol2') === '1'; } catch (e) { on = false; }
        }
      }
    }
  } catch (e) {
    on = false;
  }
  volumeTwoTestCache = on;
  return on;
}

export function createRoster({ wallet, storage = null, testAccess = volumeTwoTestAccess } = {}) {
  const store = storage === null ? createKeyValueStore() : storage;
  const slot = createSaveSlot({ key: KEY, store });
  const listeners = new Set();
  let state = load();

  function load() {
    // A missing version is the original selection save; read it as-is.
    const parsed = slot.read();
    if (!parsed) return { selected: STARTER };
    return { selected: typeof parsed.selected === 'string' ? parsed.selected : STARTER };
  }

  function save() {
    return slot.write(state);
  }

  function notify() {
    for (const fn of listeners) {
      try {
        fn(api.selected());
      } catch (e) { /* one broken listener must not stop the roster */ }
    }
  }

  function describeWithState(character, ownedMap, selectedId) {
    const record = ownedMap[`char:${character.id}`];
    return describeCharacter(character, {
      owned: api.owns(character.id),
      selected: character.id === selectedId,
      unlockedAt: record && Number.isFinite(record.at) ? record.at : null,
    });
  }

  const api = {
    owns(id) {
      if (id === STARTER) return true;
      if (ALL_FLYERS_TEST_BUILD && ALL_FLYER_IDS.has(id)) return true;
      if (VOLUME_TWO_TEST.has(id) && typeof testAccess === 'function' && testAccess()) return true;
      return wallet.owns(`char:${id}`);
    },

    /** The character the player is flying. A lost or invalid save falls back. */
    selected() {
      const wanted = characterById(state.selected);
      return api.owns(wanted.id) ? wanted : characterById(STARTER);
    },

    /**
     * Every catalog entry with its asset references and live ownership /
     * selection state. This is the screen-facing view: adding a character to
     * CHARACTERS adds it to the rail, gallery and previews automatically.
     */
    catalog() {
      const ownedMap = typeof wallet.owned === 'function' ? wallet.owned() : {};
      const selectedId = api.selected().id;
      return CHARACTERS.map((c) => describeWithState(c, ownedMap, selectedId));
    },

    /** One resolved entry, for code that already knows the id it needs. */
    entry(id) {
      const ownedMap = typeof wallet.owned === 'function' ? wallet.owned() : {};
      return describeWithState(characterById(id), ownedMap, api.selected().id);
    },

    select(id) {
      const character = characterById(id);
      if (!api.owns(character.id)) return { ok: false, reason: 'locked' };
      state.selected = character.id;
      save();
      notify();
      return { ok: true, character };
    },

    /** Wallet purchase: once, at the listed price, and only if it is for sale. */
    buy(id) {
      const character = characterById(id);
      if (character.free || character.price <= 0) return { ok: false, reason: 'free' };
      if (api.owns(character.id)) return { ok: false, reason: 'owned' };
      const res = wallet.buy({ id: `char:${character.id}`, price: character.price });
      if (!res.ok) return res;
      state.selected = character.id;
      save();
      notify();
      return { ok: true, character, balance: res.balance };
    },

    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  return api;
}

export const roster = createRoster({ wallet: gameWallet });
