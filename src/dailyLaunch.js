// OUCH! DAILY LAUNCH — the daily slingshot at the prize wheel: one free shot,
// then up to two paid ones (500, then 1,000 Ouch Bucks).
//
// The wallet owns the money and the roster owns the flyer; this module owns the
// one thing that is special about the daily: the rolling 24-hour window. It keeps
// that in its own small save key for the same reason the wallet and the roster are
// split — a change to the prize table can never touch the balance, and clearing
// the wallet can never hand out a second free launch.
//
// Paying out still goes through the wallet's permanent claim ledger
// (`daily-launch:<window>`, see claimId), so a reload, a duplicated tab or a
// clock that has been wound back cannot pay the same launch twice.
//
// Nothing here knows about Three.js or Rapier: it is a save slot, a clock and the
// twelve sectors, so the menu can show the countdown and the wheel venue can show
// the same numbers without either of them owning the other.

import { createSaveSlot } from './save.js';
import { createKeyValueStore } from './platform.js';
import { DAILY_LAUNCH_PRIZES } from './economy.js';

const KEY = 'ouch.launch.v1';

/** One free shot every 24 hours, from the moment the last one was taken. */
export const COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * What the paid goes cost, in Ouch Bucks, in the order they are sold: the
 * second attempt of the day is 500, the third and last is 1,000. They are
 * bought with the money already in the wallet — no real-money payment exists
 * for this — and three attempts is the ceiling for one day.
 */
export const SECOND_SPIN_PRICE = 500;
export const THIRD_SPIN_PRICE = 1000;
export const PAID_PRICES = [SECOND_SPIN_PRICE, THIRD_SPIN_PRICE];
/** One free attempt plus two paid ones. There is no fourth attempt. */
export const MAX_ATTEMPTS = 3;
/** The paid attempts a single window can sell. */
export const MAX_PAID = PAID_PRICES.length;

/** Set once the how-to-play card has been read on this device. */
const INTRO_KEY = 'ouch.launch.intro.v1';

/** Clock jitter allowed before a launch counts as being in the future. */
const CLOCK_SLACK = 5000;

/**
 * The wheel is live from the moment it ships; the menu reads this to arm the
 * launch button. Kept here so the venue and the button can never disagree.
 */
export const VENUE_READY = true;

/**
 * What each prize is painted in. Every rung of the ladder keeps its own colour,
 * so a price on the wheel means the same colour in the menu legend, and the
 * small tiers are as bright and as appealing as the big ones - the only thing
 * that separates them is the number, and the gold on the jackpot.
 */
const PRIZE_PALETTE = [
  '#c94b32',   // brick red
  '#d88928',   // fairground ochre
  '#2f8f83',   // bottle green
  '#4f74a3',   // denim blue
  '#a34d72',   // berry
  '#6f8738',   // olive
  '#f2c43a',   // gold: the jackpot
];

/** The rungs of the ladder, cheapest first. Colours follow the rung, not the
 *  figure, so a rebalance repaints the wheel in the same order. */
const RUNGS = [...new Set(DAILY_LAUNCH_PRIZES)].sort((a, b) => a - b);
const colourFor = (value) => PRIZE_PALETTE[RUNGS.indexOf(value)] || '#94a3b8';

/** The highest prize on the wheel: the jackpot sector, and the gold one. */
export const TOP_PRIZE = DAILY_LAUNCH_PRIZES.reduce((max, v) => Math.max(max, v), 0);

/**
 * The twelve sectors, clockwise from the pointer. `color` is the sector's paint
 * on the wheel and its chip in the menu legend, so both read one table and the
 * prize the player sees painted is the prize the payout uses.
 */
export const SECTORS = DAILY_LAUNCH_PRIZES.map((value, index) => ({
  index,
  value,
  color: colourFor(value),
  jackpot: value === TOP_PRIZE,
}));

/** The one golden sector. */
export const JACKPOT_SECTOR = SECTORS.find((s) => s.jackpot) || SECTORS[0];

/** `23H 41M` above an hour, `41M 12S` below, `READY` when the window is open. */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  if (total <= 0) return 'READY';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}H ${String(m).padStart(2, '0')}M`;
  return `${m}M ${String(s).padStart(2, '0')}S`;
}

/**
 * `23:59:59`: the clock a player reads off the card, counting seconds while it
 * is on screen. Hours never roll into days - there is only ever one day to wait.
 */
export function formatClock(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** The one line the menu card and the launch screen both show. */
export function statusText(state) {
  if (!state) return 'DAILY LAUNCH AVAILABLE!';
  return state.ready ? 'DAILY LAUNCH AVAILABLE!' : `NEXT FREE LAUNCH: ${formatClock(state.remaining)}`;
}

/**
 * Another tab taking its launch fires `storage` in every other document, so the
 * countdown on screen can follow it instead of showing an available launch the
 * player can no longer take.
 */
function watchStorage(refresh, changed) {
  try {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('storage', () => {
      refresh();
      changed();
    });
  } catch (e) { /* a browser without storage events just keeps its own copy */ }
}

export function createDailyLaunch({ storage = null, now = () => Date.now(), watch = false } = {}) {
  const store = storage === null ? createKeyValueStore() : storage;
  const slot = createSaveSlot({ key: KEY, store });
  const listeners = new Set();
  let state = load();

  function load() {
    const parsed = slot.read();
    const lastAt = parsed && Number.isFinite(parsed.lastAt) ? Math.max(0, parsed.lastAt) : 0;
    const nextAt = parsed && Number.isFinite(parsed.nextAt) ? Math.max(0, parsed.nextAt) : 0;
    const window = parsed && typeof parsed.window === 'string' ? parsed.window : '';
    // The paid attempts belong to one window. `paidBought` counts the paid
    // attempts bought in it (0, 1 or 2) and `paidTaken` the ones already
    // launched, so a purchase can never be counted twice and the third attempt
    // can never be sold again.
    const clampPaid = (n) => Math.max(0, Math.min(MAX_PAID, Math.round(n)));
    let paidBought = parsed && Number.isFinite(parsed.paidBought) ? clampPaid(parsed.paidBought) : -1;
    let paidTaken = parsed && Number.isFinite(parsed.paidTaken) ? clampPaid(parsed.paidTaken) : 0;
    let paidWindow = parsed && typeof parsed.paidWindow === 'string' ? parsed.paidWindow : '';
    if (paidBought < 0) {
      // an older save kept one paid shot: `paidFor` names its window and
      // `paidUsed` says whether it was launched
      const legacyFor = parsed && typeof parsed.paidFor === 'string' ? parsed.paidFor : '';
      paidBought = legacyFor ? 1 : 0;
      paidTaken = legacyFor && parsed.paidUsed ? 1 : 0;
      paidWindow = legacyFor;
    }
    if (paidTaken > paidBought) paidTaken = paidBought;
    return { lastAt, nextAt, window, paidBought, paidTaken, paidWindow };
  }

  function save() {
    return slot.write(state);
  }

  function refresh() {
    if (!store) return;
    state = load();
  }

  function notify() {
    for (const fn of listeners) {
      try {
        fn();
      } catch (e) { /* one broken listener must never block the next launch */ }
    }
  }

  /**
   * The window as the clock sees it: ready, or how long is left.
   *
   * The device clock is the only clock this game has, and it can be moved. What
   * this can do without a server is refuse the move that helps: a window that
   * was spent at a later timestamp than "now" cannot be reopened by winding the
   * clock back, because the comparison is against the stored lastAt as well as
   * the stored nextAt. Winding it *forward* still works - that is the honest
   * limitation of a local-only clock - and it is written down in
   * DAILY-LAUNCH-LIMITS.md rather than papered over.
   */
  function stateOf(at = now()) {
    refresh();
    const t = Number.isFinite(at) ? at : now();
    const remaining = Math.max(0, state.nextAt - t);
    // a clock that has been put back behind the last launch does not unlock it
    const behind = state.lastAt > 0 && t + CLOCK_SLACK < state.lastAt;
    const ready = remaining <= 0 && !behind;
    // A paid attempt that was bought and never launched is kept until it is
    // taken, so a purchase is never refunded by the clock. Anything already
    // launched belongs to the window it was launched in, which is what stops a
    // used shot from blocking the next day's offer.
    // Once the clock opens a new day the old day's taken shots no longer count;
    // an unplayed paid shot is the one thing that carries forward.
    const freeTaken = !!state.window && !ready;
    const sameWindow = !!state.window && !ready && state.paidWindow === state.window;
    const carried = !sameWindow && state.paidBought > state.paidTaken;
    const paidBought = sameWindow ? state.paidBought : carried ? 1 : 0;
    const paidTaken = sameWindow ? state.paidTaken : 0;
    const paidReady = paidBought > paidTaken;
    const nextPrice = paidBought >= MAX_PAID ? 0 : PAID_PRICES[paidBought];
    // the next paid attempt is only on sale once the one before it is launched
    const canBuy = !ready && freeTaken && !paidReady && paidBought < MAX_PAID;
    const attemptsUsed = (freeTaken ? 1 : 0) + paidTaken;
    return {
      ready,
      behind,
      remaining,
      nextAt: state.nextAt,
      lastAt: state.lastAt,
      window: state.window,
      freeTaken,
      paidBought,
      paidTaken,
      paidReady,
      paidUsed: paidTaken > 0,
      nextPrice,
      canBuy,
      // the attempt number this offer is: 2 for the 500, 3 for the 1,000
      stage: paidBought + 2,
      attemptsUsed,
      attemptsLeft: Math.max(0, MAX_ATTEMPTS - attemptsUsed),
      allUsed: freeTaken && paidTaken >= MAX_PAID,
    };
  }

  const api = {
    state(at) {
      return stateOf(at);
    },

    canLaunch(at) {
      return stateOf(at).ready;
    },

    /**
     * Open the window: the moment of the shot starts the 24 hours. Refuses when
     * one is already running, and puts the save back if the write failed, so a
     * private-mode browser cannot burn the day without recording it.
     */
    consume(at = now()) {
      const t = Number.isFinite(at) ? at : now();
      const before = stateOf(t);
      if (!before.ready) return { ok: false, reason: 'cooling', ...before };
      const previous = state;
      const window = `${Math.round(t)}`;
      // a paid attempt that was bought and never launched survives a new day: it
      // was paid for, so it is kept until it is taken. Only one is carried, so
      // the day still caps at two paid attempts.
      const carried = state.paidBought > state.paidTaken;
      state = {
        ...state,
        lastAt: t,
        nextAt: t + COOLDOWN_MS,
        window,
        paidWindow: window,
        paidBought: carried ? 1 : 0,
        paidTaken: 0,
      };
      if (!save()) {
        state = previous;
        return { ok: false, reason: 'unsaved', ...stateOf(t) };
      }
      notify();
      // the claim id travels with the result: whoever pays the prize needs it,
      // and reading it back here keeps one source for the id
      return { ok: true, window, claimId: `daily-launch:${window}`, ...stateOf(t) };
    },

    /**
     * Give the day back: a launch that ends without a prize costs nothing, so a
     * miss hands the window back and the sling reloads. It refuses a window that
     * is not the one currently spent, so a stale tab or a second copy of the game
     * cannot refund a day that has already been used somewhere else.
     */
    refund(window = state.window) {
      refresh();
      if (!window || state.window !== window) return { ok: false, reason: 'stale', ...stateOf() };
      const previous = state;
      state = { ...state, lastAt: 0, nextAt: 0, window: '' };
      if (!save()) {
        state = previous;
        return { ok: false, reason: 'unsaved', ...stateOf() };
      }
      notify();
      return { ok: true, ...stateOf() };
    },

    /** The wallet claim for a launch: permanent, so it can only ever pay once. */
    claimId(window = state.window) {
      return window ? `daily-launch:${window}` : '';
    },

    /** The paid attempts: what is in hand, what is left to sell, and the price. */
    paid(at) {
      const st = stateOf(at);
      return {
        ready: st.paidReady,
        bought: st.paidBought,
        taken: st.paidTaken,
        used: st.paidUsed,
        allUsed: st.allUsed,
        nextPrice: st.nextPrice,
        canBuy: st.canBuy,
        stage: st.stage,
      };
    },

    /**
     * The next attempt on sale, or null when there is none: the price the popup
     * prints, the stage it is (2 or 3), and whether it is the last of the day.
     */
    offer(at) {
      const st = stateOf(at);
      if (!st.canBuy) return null;
      return {
        price: st.nextPrice,
        stage: st.stage,
        final: st.stage >= MAX_ATTEMPTS,
        attemptsLeft: st.attemptsLeft,
      };
    },

    /**
     * Sell the next paid attempt of the day: 500 first, then 1,000, and nothing
     * after that. It only exists once the free one has been taken and the paid
     * attempt before it has been launched, it is refused once the day's two are
     * sold, and nothing here touches the wallet: the menu charges for it and
     * rolls this back if that charge fails, so the entitlement can never outlive
     * a payment.
     */
    buyPaid(at = now()) {
      const t = Number.isFinite(at) ? at : now();
      const st = stateOf(t);
      if (st.ready) return { ok: false, reason: 'free-first', ...st };
      if (!st.window) return { ok: false, reason: 'no-window', ...st };
      // an unused attempt already in hand: it is launched before another is sold
      if (st.paidReady) return { ok: false, reason: 'owned', ...st };
      if (st.paidBought >= MAX_PAID) return { ok: false, reason: 'limit', ...st };
      const previous = state;
      const stage = st.paidBought + 1; // 1 = the 500 attempt, 2 = the 1,000
      state = {
        ...state,
        paidWindow: st.window,
        paidBought: stage,
        paidTaken: st.paidTaken,
      };
      if (!save()) {
        state = previous;
        return { ok: false, reason: 'unsaved', ...stateOf(t) };
      }
      notify();
      // the explicit fields come after the spread: the state's own `stage` is
      // the offer that comes next, not the one just bought
      return { ok: true, ...stateOf(t), price: PAID_PRICES[stage - 1], stage: stage + 1 };
    },

    /** Put the entitlement back when the payment for it did not go through. */
    releasePaid() {
      refresh();
      const st = stateOf();
      if (st.paidBought <= st.paidTaken) return { ok: false, ...st };
      const previous = state;
      state = {
        ...state,
        paidWindow: st.window,
        paidBought: st.paidBought - 1,
        paidTaken: st.paidTaken,
      };
      if (!save()) {
        state = previous;
        return { ok: false, reason: 'unsaved', ...stateOf() };
      }
      notify();
      return { ok: true, ...stateOf() };
    },

    /** Spend a paid attempt: the release of a paid launch calls this. */
    consumePaid(at = now()) {
      const t = Number.isFinite(at) ? at : now();
      const st = stateOf(t);
      if (!st.paidReady) return { ok: false, reason: 'unavailable', ...st };
      const previous = state;
      const taken = st.paidTaken + 1;
      state = {
        ...state,
        paidWindow: st.window,
        paidBought: st.paidBought,
        paidTaken: taken,
      };
      if (!save()) {
        state = previous;
        return { ok: false, reason: 'unsaved', ...stateOf(t) };
      }
      notify();
      return { ok: true, ...stateOf(t), window: st.window, stage: taken, claimId: api.paidClaimId(st.window, taken) };
    },

    /**
     * Give the paid shot back: hitting nothing on the wheel costs no money, and
     * it never touches the free window, so it cannot hand out a free launch.
     */
    refundPaid(stage = 0) {
      refresh();
      const st = stateOf();
      if (!st.paidTaken) return { ok: false, reason: 'stale', ...st };
      // only the attempt that was actually taken can be handed back, and only
      // once: a stale tab cannot refund an attempt it never launched
      if (stage && stage !== st.paidTaken) return { ok: false, reason: 'stale', ...st };
      const previous = state;
      state = {
        ...state,
        paidWindow: st.window,
        paidBought: st.paidBought,
        paidTaken: st.paidTaken - 1,
      };
      if (!save()) {
        state = previous;
        return { ok: false, reason: 'unsaved', ...stateOf() };
      }
      notify();
      return { ok: true, ...stateOf() };
    },

    /**
     * A reload or crash in the middle of a shot leaves the window spent (or a
     * paid attempt taken) with no result and no prize claim. Hand back exactly
     * that unresolved attempt once so a crash costs the player nothing.
     * `hasClaim(id)` reports whether the wallet already holds a claim and
     * `pendingClaim` is a stored prize still waiting to be collected.
     */
    recover({ hasClaim = () => false, pendingClaim = '' } = {}) {
      refresh();
      const st = stateOf();
      const pending = typeof pendingClaim === 'string' ? pendingClaim : '';
      const paidLeft = st.paidReady ? st.paidBought - st.paidTaken : 0;
      let changed = false;
      if (st.paidTaken > 0 && !st.ready) {
        const claim = `daily-launch-paid:${st.window}:${st.paidTaken}`;
        if (!hasClaim(claim) && claim !== pending) {
          state = { ...state, paidWindow: st.window, paidBought: st.paidBought, paidTaken: st.paidTaken - 1 };
          changed = true;
        }
      }
      if (!changed && st.freeTaken && st.window) {
        const claim = `daily-launch:${st.window}`;
        // a free shot that never reached a result opens the window again; a
        // paid attempt already in hand stays in hand
        if (!hasClaim(claim) && claim !== pending) {
          state = {
            ...state,
            lastAt: 0,
            nextAt: 0,
            window: '',
            paidWindow: '',
            paidBought: paidLeft > 0 ? 1 : 0,
            paidTaken: 0,
          };
          changed = true;
        }
      }
      if (!changed) return { ok: true, recovered: false, ...stateOf() };
      if (!save()) return { ok: false, reason: 'unsaved', ...stateOf() };
      notify();
      return { ok: true, recovered: true, ...stateOf() };
    },

    /**
     * A paid attempt pays under its own id, so it can never collide with a free
     * one, and the two paid attempts of a day can never collide with each other.
     */
    paidClaimId(window = state.window, stage = 0) {
      if (!window) return '';
      const n = stage > 0 ? stage : Math.max(1, stateOf().paidTaken);
      return `daily-launch-paid:${window}:${n}`;
    },

    /** Has this player already been shown the three-line how-to card? */
    introSeen() {
      return !!store && store.get(INTRO_KEY) === '1';
    },

    markIntroSeen() {
      if (store) store.set(INTRO_KEY, '1');
    },

    subscribe(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };

  if (watch) watchStorage(refresh, notify);
  return api;
}

/** The game's single daily-launch clock. */
export const dailyLaunch = createDailyLaunch({ watch: true });
