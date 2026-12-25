// Phase 21: platform-independent rewarded ads layer.
import assert from 'node:assert/strict';
import { createWallet } from '../src/wallet.js';
import {
  REWARDED_AD_STATUS,
  normalizeAdResult,
  createWebAdsProvider,
  createNativeAdsProvider,
  createSandboxAdsProvider,
  locateNativeAdsPlugin,
  createRewardedAds,
} from '../src/ads.js';

const memory = () => {
  const map = new Map();
  return { get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, v) };
};

const walletWith = (start = 0) => createWallet({ storage: memory(), start });

/* ------------------------------------------------------------ result spellings */
{
  assert.deepEqual(normalizeAdResult(true), { completed: true, id: '', status: 'rewarded', reason: '' });
  assert.equal(normalizeAdResult({ rewarded: true, transactionId: 'r-1' }).completed, true);
  assert.equal(normalizeAdResult({ rewarded: true, transactionId: 'r-1' }).id, 'r-1');
  assert.equal(normalizeAdResult({ status: 'earned', rewardId: 'r-2' }).completed, true);
  assert.equal(normalizeAdResult({ rewardId: 'r-2', status: 'earned' }).id, 'r-2');
  assert.equal(normalizeAdResult({ completed: false, status: 'dismissed' }).completed, false);
  assert.equal(normalizeAdResult(null).completed, false);
  assert.equal(normalizeAdResult('nope').completed, false);
}

/* --------------------------------------------------------------------- web */
{
  const wallet = walletWith();
  const ads = createRewardedAds({ wallet, env: { navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' } } });
  assert.equal(ads.kind, 'web');
  assert.equal(ads.available(), false);
  const res = await ads.showReward({ placement: 'bucks', amount: 250 });
  assert.equal(res.status, REWARDED_AD_STATUS.UNAVAILABLE);
  assert.equal(res.granted, false);
  assert.equal(wallet.balance(), 0, 'a browser never pays for an ad');

  const web = createWebAdsProvider();
  assert.equal(web.available(), false);
  assert.equal((await web.showRewarded('x')).status, 'unavailable');
}

/* ----------------------------------------------------------------- sandbox */
{
  const wallet = walletWith(100);
  const ads = createRewardedAds({ wallet, sandbox: true });
  assert.equal(ads.kind, 'sandbox');
  assert.equal(ads.available(), true);
  const res = await ads.showReward({ placement: 'bucks', amount: 250, label: 'TEST AD' });
  assert.equal(res.status, 'granted');
  assert.equal(res.granted, true);
  assert.equal(res.amount, 250);
  assert.equal(res.balance, 350);
  assert.equal(wallet.balance(), 350);
  assert.ok(res.claimId.startsWith('rewarded-ad:sandbox-ad-'), 'sandbox reward carries a claim id');
  assert.equal(wallet.hasClaim(res.claimId), true);

  // Fractional amounts are floored; a second completed view earns again.
  const second = await ads.showReward({ placement: 'bucks', amount: 99.9 });
  assert.equal(second.granted, true);
  assert.equal(second.amount, 99);
  assert.equal(wallet.balance(), 449);

  const sandbox = createSandboxAdsProvider();
  sandbox.nextOutcome = 'dismissed';
  assert.equal((await sandbox.showRewarded('p')).status, 'dismissed');
  sandbox.nextOutcome = 'failed';
  assert.equal((await sandbox.showRewarded('p')).status, 'failed');
  sandbox.nextOutcome = 'rewarded';
  assert.equal((await sandbox.showRewarded('p')).completed, true);
}

/* ------------------------------------------- exactly once by reward id */
{
  const wallet = walletWith();
  let shows = 0;
  const fixedIdProvider = {
    kind: 'native',
    store: 'ios',
    available: () => true,
    async showRewarded() {
      shows += 1;
      return { completed: true, id: 'server-reward-77' };
    },
  };
  const ads = createRewardedAds({ wallet, provider: fixedIdProvider });
  const first = await ads.showReward({ placement: 'bucks', amount: 500 });
  assert.equal(first.status, 'granted');
  assert.equal(first.claimId, 'rewarded-ad:server-reward-77');
  assert.equal(wallet.balance(), 500);

  // The same reward id arriving again must never pay twice.
  const again = await ads.showReward({ placement: 'bucks', amount: 500 });
  assert.equal(again.status, 'duplicate');
  assert.equal(again.granted, false);
  assert.equal(wallet.balance(), 500, 'a duplicate reward id does not add currency');
  assert.equal(shows, 2, 'the provider was asked each time; the wallet refused the repeat');
}

/* --------------------------------------------------------- busy and failures */
{
  const wallet = walletWith();
  let release;
  let calls = 0;
  const slow = {
    kind: 'native',
    store: 'android',
    available: () => true,
    showRewarded: async () => {
      calls += 1;
      await new Promise((resolve) => { release = resolve; });
      return { completed: true, id: `slow-${calls}` };
    },
  };
  const ads = createRewardedAds({ wallet, provider: slow });
  const first = ads.showReward({ amount: 50 });
  const during = await ads.showReward({ amount: 50 });
  assert.equal(during.status, 'busy');
  assert.equal(during.granted, false);
  assert.equal(calls, 1, 'a second show is refused while one is open');
  release();
  const done = await first;
  assert.equal(done.status, 'granted');
  assert.equal(wallet.balance(), 50);
}

{
  const wallet = walletWith(10);
  const outcomes = [
    [{ completed: false, status: 'dismissed' }, 'dismissed', 'dismissed'],
    [{ completed: false, status: 'failed', reason: 'no-fill' }, 'failed', 'no-fill'],
    [{ completed: false, status: 'unavailable', reason: 'offline' }, 'unavailable', 'offline'],
  ];
  for (const [raw, status, reason] of outcomes) {
    const ads = createRewardedAds({ wallet, provider: { kind: 'native', store: 'android', available: () => true, showRewarded: async () => raw } });
    const res = await ads.showReward({ amount: 100 });
    assert.equal(res.status, status);
    assert.equal(res.granted, false);
    assert.equal(res.reason, reason);
  }

  const throwing = createRewardedAds({
    wallet,
    provider: { kind: 'native', available: () => true, showRewarded: async () => { throw new Error('SDK missing'); } },
  });
  const failed = await throwing.showReward({ amount: 100 });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.reason, 'exception');
  assert.ok(failed.error.includes('SDK missing'));
  assert.equal(wallet.balance(), 10, 'errors never pay');

  // After an exception the lock is released.
  const afterThrow = createRewardedAds({
    wallet,
    provider: { kind: 'native', available: () => true, showRewarded: async () => ({ completed: true, id: 'after-1' }) },
  });
  assert.equal((await afterThrow.showReward({ amount: 20 })).status, 'granted');
  assert.equal(wallet.balance(), 30);

  // Bad inputs never reach the provider.
  let asked = 0;
  const counting = createRewardedAds({
    wallet,
    provider: { kind: 'native', available: () => true, showRewarded: async () => { asked += 1; return { completed: true, id: 'x' }; } },
  });
  assert.equal((await counting.showReward({ amount: 0 })).reason, 'bad-amount');
  assert.equal((await counting.showReward({ amount: -50 })).reason, 'bad-amount');
  assert.equal((await counting.showReward({ amount: 'abc' })).reason, 'bad-amount');
  assert.equal(asked, 0, 'invalid rewards never open an ad');

  const noWallet = createRewardedAds({ sandbox: true });
  const res = await noWallet.showReward({ amount: 10 });
  assert.equal(res.status, 'unavailable');
  assert.equal(res.reason, 'no-wallet');

  const notAvailable = createRewardedAds({
    wallet,
    provider: { kind: 'native', available: () => false, showRewarded: async () => ({ completed: true }) },
  });
  assert.equal((await notAvailable.showReward({ amount: 10 })).status, 'unavailable');
  assert.equal(wallet.balance(), 30, 'unavailable providers never pay');
}

/* ---------------------------------------------------- native bridge lookup */
{
  const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
  const plugin = {
    async showRewarded(options) {
      return { rewarded: true, rewardId: 'admob-1', placementId: options.placementId };
    },
  };
  const env = {
    navigator: { userAgent: ANDROID_UA, platform: 'Linux armv8l', maxTouchPoints: 5 },
    Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, Plugins: { OuchAds: plugin } },
  };
  assert.equal(locateNativeAdsPlugin(env), plugin, 'the native ads bridge is found');
  assert.equal(locateNativeAdsPlugin({ Capacitor: { Plugins: { Ads: { showRewarded: 1 } } } }), null, 'a plugin without showRewarded is ignored');

  const wallet = walletWith();
  const ads = createRewardedAds({ wallet, env });
  assert.equal(ads.kind, 'native');
  assert.equal(ads.store, 'android');
  assert.equal(ads.available(), true);
  assert.equal(ads.wallet(), wallet);
  const res = await ads.showReward({ placement: 'bucks-double', amount: 300 });
  assert.equal(res.status, 'granted');
  assert.equal(res.balance, 300);
  assert.equal(res.claimId, 'rewarded-ad:admob-1');

  // Injection of a pre-built provider.
  const injected = createNativeAdsProvider(plugin, { store: 'ios' });
  assert.equal(injected.store, 'ios');
  assert.equal(injected.available(), true);
  const custom = createRewardedAds({ wallet, provider: injected });
  assert.equal(custom.store, 'ios');
  const second = await custom.showReward({ placement: 'bucks-double', amount: 300 });
  assert.equal(second.status, 'duplicate', 'the same native reward id cannot pay twice across instances');
  assert.equal(wallet.balance(), 300);
}

console.log('ads: all checks passed');
