// Rewarded advertisements, one small platform-independent surface.
//
// No ad SDK is imported here. A future native shell provides a thin bridge
// plugin (`window.Capacitor.Plugins.OuchAds` or `RewardedAds`) that exposes:
//
//   showRewarded({ placementId: string }) ->
//     Promise<{ completed: boolean, id?: string, status?: string }>
//
// `id` is a reward id supplied by the ad SDK or the server-side verification
// callback. When it is present, the same completed view can never pay twice:
// the id becomes the wallet claim id. When it is absent, each completed show
// gets a fresh claim id, so a duplicated JS callback still pays only once per
// show call. AdMob / Google Ad Manager / Unity Ads / AppLovin wiring belongs in
// that native bridge, not in this file.
//
// Web browsers have no provider and always report `unavailable`; the game never
// grants currency without a completed rewarded view. The sandbox provider is
// for development and tests only. Nothing here is wired to the game UI yet —
// the future "watch an ad for Ouch Bucks" button will call `showReward(...)`.

import { detectPlatform } from './platform.js';

const STATUS = {
  GRANTED: 'granted',
  DUPLICATE: 'duplicate',
  DISMISSED: 'dismissed',
  UNAVAILABLE: 'unavailable',
  BUSY: 'busy',
  FAILED: 'failed',
};

export { STATUS as REWARDED_AD_STATUS };

function pick(obj, keys) {
  if (!obj) return null;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
  }
  return null;
}

/** Ad plugins spell "the player earned the reward" in several ways. */
export function normalizeAdResult(raw) {
  if (raw === true) return { completed: true, id: '', status: 'rewarded', reason: '' };
  if (!raw || typeof raw !== 'object') return { completed: false, id: '', status: 'dismissed', reason: '' };
  const status = String(pick(raw, ['status', 'state']) || '').toLowerCase();
  const completed = raw.completed === true
    || raw.rewarded === true
    || raw.granted === true
    || status === 'rewarded'
    || status === 'completed'
    || status === 'granted'
    || status === 'earned';
  const id = pick(raw, ['id', 'rewardId', 'reward_id', 'transactionId', 'transaction_id']);
  const reason = pick(raw, ['reason', 'error', 'message']) || '';
  return {
    completed,
    id: id === null ? '' : String(id),
    status: completed ? 'rewarded' : (status || 'dismissed'),
    reason: String(reason),
  };
}

/** Browser: readable UI, no ad network, never a reward. */
export function createWebAdsProvider() {
  return {
    kind: 'web',
    store: 'web',
    available() {
      return false;
    },
    async showRewarded() {
      return { completed: false, status: 'unavailable', reason: 'no-ads-provider' };
    },
  };
}

/** Wrap a native bridge plugin (Capacitor shaped) as a rewarded-ads provider. */
export function createNativeAdsProvider(plugin, { store = 'unknown' } = {}) {
  return {
    kind: 'native',
    store,
    available() {
      return !!(plugin && typeof plugin.showRewarded === 'function');
    },
    async showRewarded(placementId) {
      if (!plugin || typeof plugin.showRewarded !== 'function') {
        return { completed: false, status: 'unavailable', reason: 'no-show-method' };
      }
      const raw = await plugin.showRewarded({ placementId, placement: placementId });
      return normalizeAdResult(raw);
    },
  };
}

/** Development / test simulator. Never ships in a production build. */
export function createSandboxAdsProvider({ delay = 0, outcome = 'rewarded' } = {}) {
  let counter = 0;
  return {
    kind: 'sandbox',
    store: 'sandbox',
    nextOutcome: outcome,
    available() {
      return true;
    },
    async showRewarded(placementId) {
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      const result = this.nextOutcome || 'rewarded';
      if (result === 'failed') return { completed: false, status: 'failed', reason: 'sandbox-failed' };
      if (result !== 'rewarded') return { completed: false, status: 'dismissed', reason: 'sandbox-dismissed' };
      counter += 1;
      return {
        completed: true,
        id: `sandbox-ad-${Date.now()}-${counter}`,
        status: 'rewarded',
        placementId,
      };
    },
  };
}

/** Find a native rewarded-ads bridge plugin, if the shell installed one. */
export function locateNativeAdsPlugin(env = null) {
  const g = env || (typeof globalThis !== 'undefined' ? globalThis : {});
  const cap = g && g.Capacitor;
  const plugins = cap && cap.Plugins;
  if (!plugins) return null;
  for (const name of ['OuchAds', 'RewardedAds', 'Ads']) {
    const plugin = plugins[name];
    if (plugin && typeof plugin.showRewarded === 'function') return plugin;
  }
  return null;
}

/**
 * Build the rewarded-ads layer. `provider`, `wallet`, `env` and `config` are
 * injectable so tests (and a dev sandbox) can drive the whole flow.
 *
 * showReward({ placement, amount, label, claimId }) ->
 *   { status, granted, amount, balance, claimId }
 *
 * Currency is paid only through `wallet.grant(...)`, whose claim ledger refuses
 * any repeated claim id, so a duplicate callback, a reload or a double tap
 * cannot pay twice.
 */
export function createRewardedAds({
  provider = null,
  wallet = null,
  config = {},
  env = null,
  sandbox = false,
} = {}) {
  let active = provider;
  if (!active) {
    if (sandbox) active = createSandboxAdsProvider();
    else {
      const plugin = locateNativeAdsPlugin(env);
      active = plugin
        ? createNativeAdsProvider(plugin, { store: detectPlatform(env).os })
        : createWebAdsProvider();
    }
  }

  let busy = false;
  let counter = 0;

  const api = {
    get kind() {
      return active.kind;
    },

    get store() {
      return active.store || (active.kind === 'native' ? detectPlatform(env).os : active.kind);
    },

    available() {
      try {
        return typeof active.available === 'function' ? !!active.available() : false;
      } catch (e) {
        return false;
      }
    },

    /** The wallet this layer pays into, for diagnostics. */
    wallet() {
      return wallet;
    },

    async showReward({
      placement = 'default',
      amount = 0,
      label = 'REWARDED AD',
      claimId = '',
    } = {}) {
      if (!api.available()) return { status: STATUS.UNAVAILABLE, granted: false, reason: 'no-ads-provider' };
      if (busy) return { status: STATUS.BUSY, granted: false };
      if (!wallet || typeof wallet.grant !== 'function') {
        return { status: STATUS.UNAVAILABLE, granted: false, reason: 'no-wallet' };
      }
      const reward = Math.floor(Number(amount) || 0);
      if (reward <= 0) return { status: STATUS.UNAVAILABLE, granted: false, reason: 'bad-amount' };

      busy = true;
      try {
        const raw = await active.showRewarded(placement, { amount: reward });
        const result = normalizeAdResult(raw);

        if (!result.completed) {
          const status = result.status === 'failed' ? STATUS.FAILED : (result.status === 'unavailable' ? STATUS.UNAVAILABLE : STATUS.DISMISSED);
          return { status, granted: false, reason: result.reason || result.status || status };
        }

        counter += 1;
        const base = claimId || result.id || `ad:${placement}:${Date.now()}:${counter}`;
        const id = `rewarded-ad:${base}`;
        const paid = wallet.grant(id, reward, { label, kind: 'rewarded-ad' });

        if (paid.ok) {
          return {
            status: STATUS.GRANTED,
            granted: true,
            amount: paid.paid,
            balance: paid.balance,
            claimId: id,
          };
        }
        if (paid.duplicate) {
          return { status: STATUS.DUPLICATE, granted: false, reason: 'already-claimed', claimId: id };
        }
        return {
          status: STATUS.FAILED,
          granted: false,
          reason: paid.reason || 'not-granted',
          claimId: id,
        };
      } catch (e) {
        return { status: STATUS.FAILED, granted: false, reason: 'exception', error: String((e && e.message) || e) };
      } finally {
        busy = false;
      }
    },
  };

  return api;
}
