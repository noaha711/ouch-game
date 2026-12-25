// The gallery backdrops: the painted set behind the flyer on the shelf.
//
// A backdrop is a scene, not a wallpaper. Every painting in public/backdrops is
// composed as a stage: the sides carry the landmarks and the light, and the
// centre and lower third are left clear, quiet and lit, because that is exactly
// where the flyer stands. Each scene also carries its own camera framing
// (`cam`), so a tall flyer in a low room and a small flyer in a wide one both
// read as the subject of the photograph rather than a sticker on a picture.
//
// `css` is the paint that shows for the first frame, before the image arrives,
// and the whole room if a file is ever missing. Nothing waits on a download.
//
// Ownership and the chosen scene live in their own save key. The money still
// moves through the wallet (`buy` takes it), but the shelf's own record is what
// remembers what was bought and what is hanging behind the flyer, so a future
// change to the wallet cannot lose the room the player paid for.
import { createSaveSlot } from './save.js';
import { createKeyValueStore } from './platform.js';
import { wallet as gameWallet } from './wallet.js';

const KEY = 'ouch.backdrops.v1';

/** The default room: free, owned from the first launch, and always available. */
export const DEFAULT_BACKDROP = 'street';

/**
 * The shelf, in show order: the three starters first, then the far places.
 *
 *   image   the painting, composed with an empty lit centre for the flyer
 *   css     the paint under it, for the first frame and for a missing file
 *   accent  the colour the gallery tints its glow, chips and plate with
 *   cam     the framing: `fill` is the share of the stage the flyer fills,
 *           `lift` raises the camera, `aim` moves the look point up or down
 */
export const BACKDROPS = [
  {
    id: 'street',
    name: 'URBAN JUNGLE',
    blurb: 'Rain on the crosswalk, neon on the bricks, the street the flyers came from.',
    price: 0,
    free: true,
    accent: '#ff4d8d',
    image: '/backdrops/urban-jungle.jpg',
    cam: { fill: 0.70, lift: 0.12, aim: -0.06 },
    stage: { cropY: 62, horizon: 0.6, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 61%, #0d0817 61.5%, #06040a 100%),' +
      'radial-gradient(120% 82% at 50% 0%, #3a1a55 0%, #1a0d2a 55%, #0a0712 100%)',
  },
  {
    id: 'splash',
    name: 'SPLASH WORLD',
    blurb: 'Chlorine blue, two slides and a queue nobody is standing in.',
    price: 4200,
    accent: '#24e7ff',
    image: '/backdrops/splash-world.jpg',
    cam: { fill: 0.66, lift: 0.14, aim: -0.05 },
    stage: { cropY: 58, horizon: 0.85, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 60%, #06202e 60.5%, #03090f 100%),' +
      'radial-gradient(110% 80% at 50% 0%, #12506e 0%, #08202e 58%, #040b12 100%)',
  },
  {
    id: 'bigtop',
    name: 'THEME PARK',
    blurb: 'Candy stripes, sawdust and one very loud ringmaster.',
    price: 3000,
    accent: '#ffd166',
    image: '/backdrops/theme-park.jpg',
    cam: { fill: 0.68, lift: 0.13, aim: -0.05 },
    stage: { cropY: 62, horizon: 0.69, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 62%, #150c20 62.5%, #08050d 100%),' +
      'radial-gradient(90% 70% at 50% 0%, #ff4d8d40 0%, transparent 72%)',
  },
  {
    id: 'desert',
    name: 'DESERT',
    blurb: 'One sun, no shade, and a dune that goes on until it stops being funny.',
    price: 7200,
    accent: '#ffb02e',
    image: '/backdrops/desert.jpg',
    cam: { fill: 0.64, lift: 0.16, aim: -0.04 },
    stage: { cropY: 58, horizon: 0.57, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 58%, #3a1d08 58.5%, #1a0c04 100%),' +
      'linear-gradient(180deg, #6b3a1a 0%, #d98a3a 46%, #f0c070 58%, #3a1d08 100%)',
  },
  {
    id: 'volcano',
    name: 'VOLCANO',
    blurb: 'The floor is warm. The floor is, in fact, lava.',
    price: 9600,
    accent: '#ff6b35',
    image: '/backdrops/volcano.jpg',
    cam: { fill: 0.66, lift: 0.10, aim: -0.08 },
    stage: { cropY: 66, horizon: 0.72, foot: 0.87 },
    css:
      'linear-gradient(180deg, transparent 0 60%, #1a0806 60.5%, #0a0403 100%),' +
      'radial-gradient(110% 78% at 50% 58%, #ff6b3566 0%, transparent 70%),' +
      'radial-gradient(120% 90% at 50% 0%, #3a1030 0%, #150612 60%, #08030a 100%)',
  },
  {
    id: 'canada',
    name: 'CANADA',
    blurb: 'A dock, a lake, the northern lights and a moose with an opinion.',
    price: 10800,
    accent: '#7df0c6',
    image: '/backdrops/canada.jpg',
    cam: { fill: 0.68, lift: 0.12, aim: -0.06 },
    stage: { cropY: 58, horizon: 0.68, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 56%, #071a1e 56.5%, #030a0c 100%),' +
      'linear-gradient(180deg, #0a1a3a 0%, #123a5c 44%, #1d5a6b 56%, #071a1e 100%)',
  },
  {
    id: 'america',
    name: 'AMERICA',
    blurb: 'A barn, a water tower, a road that goes all the way to the horizon.',
    price: 11400,
    accent: '#ff8a5c',
    image: '/backdrops/america.jpg',
    cam: { fill: 0.68, lift: 0.13, aim: -0.05 },
    stage: { cropY: 60, horizon: 0.55, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 58%, #2a1408 58.5%, #120803 100%),' +
      'linear-gradient(180deg, #6a2a12 0%, #c25a20 40%, #f0a040 58%, #2a1408 100%)',
  },
  {
    id: 'rome',
    name: 'ANCIENT ROME',
    blurb: 'Marble, columns and a forum that is suspiciously well swept.',
    price: 12000,
    accent: '#e8c48a',
    image: '/backdrops/rome.jpg',
    cam: { fill: 0.68, lift: 0.12, aim: -0.06 },
    stage: { cropY: 60, horizon: 0.57, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 58%, #2a2010 58.5%, #120c05 100%),' +
      'linear-gradient(180deg, #4a3a1a 0%, #b08a4a 44%, #e8c48a 58%, #2a2010 100%)',
  },
  {
    id: 'pyramids',
    name: 'THE PYRAMIDS',
    blurb: 'Three of them, one obelisk, and sand in absolutely everything.',
    price: 14400,
    accent: '#e0a24a',
    image: '/backdrops/pyramids.jpg',
    cam: { fill: 0.66, lift: 0.13, aim: -0.06 },
    stage: { cropY: 58, horizon: 0.56, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 58%, #2e1608 58.5%, #140903 100%),' +
      'linear-gradient(180deg, #6a2a20 0%, #c25a30 42%, #e8a860 58%, #2e1608 100%)',
  },
  {
    id: 'endworld',
    name: 'END OF THE WORLD',
    blurb: 'A meteor with a face, a hill, and absolutely no plan for tomorrow.',
    price: 21600,
    accent: '#ff4d8d',
    image: '/backdrops/end-of-world.jpg',
    cam: { fill: 0.66, lift: 0.11, aim: -0.07 },
    stage: { cropY: 62, horizon: 0.84, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 62%, #2a0a20 62.5%, #0e0410 100%),' +
      'radial-gradient(80% 60% at 50% 34%, #ffb02e66 0%, transparent 70%),' +
      'radial-gradient(120% 90% at 50% 0%, #4a1040 0%, #1a0620 58%, #08020c 100%)',
  },
  {
    id: 'doomsday',
    name: 'DOOMSDAY',
    blurb: 'The mushroom cloud is the guest of honour. The plaza is empty.',
    price: 26400,
    accent: '#ff5a3c',
    image: '/backdrops/doomsday.jpg',
    cam: { fill: 0.66, lift: 0.11, aim: -0.07 },
    stage: { cropY: 62, horizon: 0.68, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 58%, #1a0a08 58.5%, #0a0403 100%),' +
      'radial-gradient(90% 60% at 50% 40%, #ff3a2a55 0%, transparent 70%),' +
      'radial-gradient(120% 90% at 50% 0%, #3a0a0a 0%, #150404 60%, #080202 100%)',
  },
  {
    id: 'apocalypse',
    name: 'APOCALYPSE',
    blurb: 'The plants took it back. The flyers are still throwing things.',
    price: 31200,
    accent: '#b6c47a',
    image: '/backdrops/apocalypse.jpg',
    cam: { fill: 0.68, lift: 0.12, aim: -0.06 },
    stage: { cropY: 60, horizon: 0.62, foot: 0.86 },
    css:
      'linear-gradient(180deg, transparent 0 58%, #1e1a0c 58.5%, #0c0a05 100%),' +
      'linear-gradient(180deg, #3a321a 0%, #8a7a3a 46%, #c8b878 58%, #1e1a0c 100%)',
  },
];

export const backdropById = (id) => BACKDROPS.find((b) => b.id === id) || null;

// The catalog is the one pricing authority for Gallery, Store and Play.
for (const b of BACKDROPS) Object.freeze(b);
Object.freeze(BACKDROPS);

/** The framing every scene falls back to when it does not name its own. */
export const DEFAULT_CAM = { fill: 0.66, lift: 0.12, aim: -0.06 };

export const cameraFor = (scene) => ({ ...DEFAULT_CAM, ...(scene && scene.cam ? scene.cam : {}) });

/** Wallet ids for backdrops are namespaced away from levels with the same name. */
export const backdropWalletId = (id) => `room:${id}`;

function parseRecord(raw) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch (e) {
    return null;
  }
}

function readRaw(store, key) {
  if (!store) return null;
  try { return store.get(key); } catch (e) { return null; }
}

function addOwnedIds(value, out, product) {
  if (!value) return;
  if (Array.isArray(value)) {
    for (const id of value) if (typeof id === 'string' && product(id)) out.add(id);
    return;
  }
  if (typeof value === 'object') {
    for (const [id, owned] of Object.entries(value)) {
      if (owned !== false && owned !== null && owned !== undefined && product(id)) out.add(id);
    }
  }
}

function recordOwnedIds(record, out, product) {
  if (!record || typeof record !== 'object') return;
  addOwnedIds(record.owned, out, product);
  // Some early saves used a plain list; it is still an ownership record.
  addOwnedIds(record.unlocked, out, product);
  // `chosen` and `selected` are never ownership. A selected id without a
  // purchase or wallet unlock is deliberately ignored.
}

function walletBalance(wallet) {
  return wallet && typeof wallet.balance === 'function' ? Math.max(0, Math.round(Number(wallet.balance()) || 0)) : 0;
}

/**
 * The shelf's own record: which scenes were bought and which one is hanging.
 * Ownership is reconciled with the wallet's atomic `room:<id>` unlocks and
 * with the shelf primary and backup records. The catalog is read-only, and
 * `storage`, `wallet` and `catalog` are injectable for isolated tests.
 */
export function createBackdrops({ storage = null, wallet = null, catalog = BACKDROPS } = {}) {
  const store = storage === null ? createKeyValueStore() : storage;
  const baseWallet = wallet || gameWallet;
  const slot = createSaveSlot({ key: KEY, store });
  const listeners = new Set();
  const product = (id) => catalog.find((b) => b.id === id) || null;
  const freeId = product(DEFAULT_BACKDROP) ? DEFAULT_BACKDROP : (catalog.find((b) => b.free) || catalog[0] || {}).id || DEFAULT_BACKDROP;
  let lastRecovery = { repaired: false, sources: [] };

  function snapshot(walletForCheck) {
    const primaryRaw = readRaw(store, KEY);
    const backupRaw = readRaw(store, `${KEY}.bak`);
    const primary = parseRecord(primaryRaw);
    const backup = parseRecord(backupRaw);
    const ids = new Set();
    if (product(freeId)) ids.add(freeId);
    recordOwnedIds(primary, ids, product);
    recordOwnedIds(backup, ids, product);

    // Valid wallet unlocks are the atomic purchase record. Only room:<id>
    // counts: a level:<id> unlock with the same displayed name is a different
    // product and must never unlock a backdrop.
    const records = new Map();
    for (const rec of [backup, primary]) {
      if (!rec || !rec.owned || typeof rec.owned !== 'object' || Array.isArray(rec.owned)) continue;
      for (const id of ids) {
        if (rec.owned[id] !== false && rec.owned[id] !== null && rec.owned[id] !== undefined) records.set(id, rec.owned[id]);
      }
    }
    const walletOwned = walletForCheck && typeof walletForCheck.owned === 'function' ? walletForCheck.owned() : {};
    let walletChosen = null;
    let walletChosenAt = -Infinity;
    if (walletOwned && typeof walletOwned === 'object') {
      for (const [walletId, rec] of Object.entries(walletOwned)) {
        if (!walletId.startsWith('room:')) continue;
        const id = walletId.slice(5);
        if (!product(id)) continue;
        ids.add(id);
        if (!records.has(id)) records.set(id, true);
        if (rec && typeof rec === 'object' && rec.chosen === true) {
          const at = Number(rec.at) || 0;
          if (at >= walletChosenAt) { walletChosenAt = at; walletChosen = id; }
        }
      }
    }

    const owned = {};
    for (const id of ids) owned[id] = records.has(id) ? records.get(id) : true;

    // A selected id is only valid when it is owned. Unknown or unowned
    // selections fall back to a valid owned scene, otherwise Urban Jungle.
    // When the shelf copy could not be written after a wallet purchase, the
    // wallet's atomic `room:<id>` record carries the newer chosen timestamp.
    const selections = [
      { id: primary && primary.chosen, at: Number(primary && primary.chosenAt) || 0 },
      { id: backup && backup.chosen, at: Number(backup && backup.chosenAt) || 0 },
      { id: walletChosen, at: Number.isFinite(walletChosenAt) ? walletChosenAt : 0 },
    ];
    let chosen = null;
    let chosenAt = 0;
    for (const sel of selections) {
      if (typeof sel.id !== 'string' || !product(sel.id) || !owned[sel.id]) continue;
      if (!chosen || sel.at > chosenAt) { chosen = sel.id; chosenAt = sel.at; }
    }
    if (!chosen && owned[freeId]) chosen = freeId;
    if (!chosen) {
      const firstOwned = catalog.find((b) => owned[b.id]);
      chosen = firstOwned ? firstOwned.id : freeId;
    }

    const primaryOwned = primary && primary.owned && typeof primary.owned === 'object' && !Array.isArray(primary.owned) ? primary.owned : {};
    const backupOwned = backup && backup.owned && typeof backup.owned === 'object' && !Array.isArray(backup.owned) ? backup.owned : {};
    let needsRepair = !primary || primary.chosen !== chosen;
    for (const id of ids) {
      if (!primaryOwned[id]) needsRepair = true;
      if (!backup || !backupOwned[id]) needsRepair = true;
    }
    if (!backup || backup.chosen !== chosen) needsRepair = true;
    const sources = [];
    if (!primary) sources.push('primary-missing');
    if (primary && !primary.chosen) sources.push('primary-chosen-missing');
    if (!backup) sources.push('backup-missing');
    if (ids.size > Object.keys(primaryOwned).length) sources.push('ownership-recovered');
    if (primary && primary.chosen && primary.chosen !== chosen) sources.push('selection-fallback');
    return { owned, chosen, chosenAt, primary, needsRepair, sources };
  }

  function sync(walletForCheck = baseWallet) {
    const next = snapshot(walletForCheck);
    const changedOwned = Object.keys(next.owned).some((id) => !state.owned[id])
      || Object.keys(state.owned).some((id) => !next.owned[id]);
    if (changedOwned || state.chosen !== next.chosen || state.chosenAt !== next.chosenAt) {
      state = { ...state, owned: next.owned, chosen: next.chosen, chosenAt: next.chosenAt };
    }
    if (next.needsRepair) {
      const extras = next.primary ? { ...next.primary } : {};
      delete extras.owned; delete extras.chosen; delete extras.chosenAt; delete extras.v;
      const record = { ...extras, owned: state.owned, chosen: state.chosen };
      if (state.chosenAt > 0) record.chosenAt = state.chosenAt;
      const saved = slot.write(record);
      lastRecovery = { repaired: saved, pendingRepair: !saved, sources: next.sources, chosen: state.chosen };
    } else if (!lastRecovery.pendingRepair && lastRecovery.sources && lastRecovery.sources.length === 0) {
      // Nothing to repair and no previous repair report to keep.
      lastRecovery = { repaired: false, pendingRepair: false, sources: [], chosen: state.chosen };
    } else {
      // Preserve the most recent repair report until the next mutation so a
      // diagnostics call after the write does not erase what was recovered.
      lastRecovery = { ...lastRecovery, pendingRepair: false, chosen: state.chosen };
    }
  }

  let state = { owned: { [freeId]: true }, chosen: freeId, chosenAt: 0 };
  sync(baseWallet);

  function save() {
    return slot.write(state);
  }

  function changed() {
    for (const fn of listeners) {
      try {
        fn(state.chosen);
      } catch (e) { /* one broken listener must never block the shelf */ }
    }
  }

  return {
    list() {
      return catalog;
    },

    product,

    price(id) {
      const b = product(id);
      return b && !b.free ? Math.max(0, Math.round(Number(b.price) || 0)) : 0;
    },

    /** The scene hanging behind the flyer right now. */
    chosen() {
      sync(baseWallet);
      return product(state.chosen) || product(freeId) || null;
    },

    owns(id) {
      if (!product(id)) return false;
      sync(baseWallet);
      return !!state.owned[id];
    },

    /** Repair result for diagnostics and recovery tests. */
    recovery() {
      sync(baseWallet);
      return { ...lastRecovery, owned: Object.keys(state.owned).filter((id) => !!product(id)), chosen: state.chosen };
    },

    /**
     * Buy a scene. The wallet's atomic buy records the debit and the
     * `room:<id>` unlock in one save. Only after that succeeds is the shelf
     * copy written. If the shelf write fails, the wallet still holds the
     * entitlement and the next load repairs the shelf from it; a failed wallet
     * save leaves both the balance and the shelf untouched.
     */
    buy(id, walletArg = null, opts = {}) {
      const b = product(id);
      if (!b) return { ok: false, reason: 'unknown' };
      const w = walletArg || baseWallet;
      sync(w);
      if (state.owned[id]) return { ok: false, reason: 'owned', balance: walletBalance(w) };
      const price = b.free ? 0 : Math.max(0, Math.round(Number(b.price) || 0));
      if (opts && opts.expectedPrice !== undefined && Number(opts.expectedPrice) !== price) {
        return { ok: false, reason: 'price-changed', balance: walletBalance(w) };
      }
      if (b.free || price <= 0) return { ok: false, reason: 'included', balance: walletBalance(w) };
      if (!w || typeof w.buy !== 'function') return { ok: false, reason: 'no-wallet', balance: walletBalance(w) };
      // Recheck the wallet's own unlock too, in case another copy or a
      // recovered save already owns it.
      if (typeof w.owns === 'function' && w.owns(backdropWalletId(id))) {
        sync(w);
        return { ok: false, reason: 'owned', balance: walletBalance(w) };
      }
      const before = walletBalance(w);
      if (before < price) return { ok: false, reason: 'insufficient', balance: before, missing: price - before };
      const paid = w.buy({ id: backdropWalletId(id), price, meta: { chosen: true } });
      if (!paid || !paid.ok) {
        if (paid && paid.reason === 'owned') {
          sync(w);
          return { ok: false, reason: 'owned', balance: walletBalance(w) };
        }
        return {
          ok: false,
          reason: (paid && paid.reason) || 'failed',
          balance: paid && paid.balance !== undefined ? paid.balance : walletBalance(w),
        };
      }
      // Wallet commit succeeded: the player owns the room and the money moved
      // exactly once. Now write the shelf/hanging copy.
      const at = Date.now();
      state = { ...state, owned: { ...state.owned, [id]: true }, chosen: id, chosenAt: at };
      const shelfSaved = save();
      lastRecovery = shelfSaved
        ? { repaired: false, pendingRepair: false, sources: [], chosen: state.chosen }
        : { repaired: false, pendingRepair: true, sources: ['shelf-save-failed'], chosen: state.chosen };
      changed();
      return { ok: true, spent: price, balance: paid.balance, room: id, shelfSaved };
    },

    /** Hang a scene the player already owns. Never charges. */
    choose(id) {
      if (!product(id)) return { ok: false, reason: 'unknown' };
      sync(baseWallet);
      if (!state.owned[id]) return { ok: false, reason: 'locked' };
      if (state.chosen === id) return { ok: true, chosen: id };
      const before = state;
      state = { ...state, chosen: id, chosenAt: Date.now() };
      if (!save()) {
        state = before;
        return { ok: false, reason: 'unsaved' };
      }
      changed();
      return { ok: true, chosen: id };
    },

    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** The game's single shelf. */
export const backdrops = createBackdrops({ wallet: gameWallet });
