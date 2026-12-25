// Phase 21: shared platform layer, storage adapter and cross-platform source guards.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { detectPlatform, isMobileDevice, createKeyValueStore } from '../src/platform.js';

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const IPAD_DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const WINDOWS_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/* ----------------------------------------------------------- platform detection */
{
  const iphone = detectPlatform({ navigator: { userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5 } });
  assert.equal(iphone.os, 'ios');
  assert.equal(iphone.isMobile, true);
  assert.equal(iphone.isNative, false);
  assert.equal(iphone.shell, 'web');

  // iPadOS 13+ sends a Macintosh user agent and exposes touch points instead.
  const ipad = detectPlatform({ navigator: { userAgent: IPAD_DESKTOP_UA, platform: 'MacIntel', maxTouchPoints: 5 } });
  assert.equal(ipad.os, 'ios', 'iPadOS desktop UA is detected as iOS');
  assert.equal(ipad.isMobile, true, 'iPadOS counts as mobile for atlas sizing');

  const mac = detectPlatform({ navigator: { userAgent: MAC_UA, platform: 'MacIntel', maxTouchPoints: 0 } });
  assert.equal(mac.os, 'web');
  assert.equal(mac.isMobile, false);

  const android = detectPlatform({ navigator: { userAgent: ANDROID_UA, platform: 'Linux armv8l', maxTouchPoints: 10 } });
  assert.equal(android.os, 'android');
  assert.equal(android.isMobile, true);

  const windows = detectPlatform({ navigator: { userAgent: WINDOWS_UA, platform: 'Win32', maxTouchPoints: 0 } });
  assert.equal(windows.os, 'web');
  assert.equal(windows.isMobile, false);

  assert.equal(isMobileDevice({ navigator: { userAgent: IPAD_DESKTOP_UA, platform: 'MacIntel', maxTouchPoints: 5 } }), true);
  assert.equal(isMobileDevice({ navigator: { userAgent: WINDOWS_UA, platform: 'Win32', maxTouchPoints: 0 } }), false);

  // Empty and missing environments never throw.
  assert.equal(detectPlatform({}).os, 'web');
  assert.equal(detectPlatform(null).os, 'web');
}

/* --------------------------------------------------------- native shell detection */
{
  const capAndroid = detectPlatform({
    navigator: { userAgent: ANDROID_UA, platform: 'Linux armv8l', maxTouchPoints: 5 },
    Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
  });
  assert.equal(capAndroid.os, 'android');
  assert.equal(capAndroid.shell, 'capacitor');
  assert.equal(capAndroid.isNative, true);

  const capIos = detectPlatform({
    navigator: { userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5 },
    Capacitor: { getPlatform: () => 'ios', isNativePlatform: () => true },
  });
  assert.equal(capIos.os, 'ios');
  assert.equal(capIos.shell, 'capacitor');
  assert.equal(capIos.isNative, true);

  // A Capacitor web build reports platform 'web' and is not native.
  const capWeb = detectPlatform({
    navigator: { userAgent: WINDOWS_UA, platform: 'Win32' },
    Capacitor: { getPlatform: () => 'web', isNativePlatform: () => false },
  });
  assert.equal(capWeb.shell, 'web');
  assert.equal(capWeb.isNative, false);
}

/* ------------------------------------------------------------- storage adapter */
{
  const map = new Map();
  const fakeLocal = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  const web = createKeyValueStore({ env: { localStorage: fakeLocal } });
  assert.equal(web.kind, 'web');
  assert.equal(web.get('missing'), null);
  assert.equal(web.set('ouch.test', '1'), true);
  assert.equal(web.get('ouch.test'), '1');
  assert.equal(web.remove('ouch.test'), true);
  assert.equal(web.get('ouch.test'), null);
  assert.ok(![...map.keys()].some((k) => k === '__ouch_store_probe__'), 'probe key is cleaned up');

  // Private mode / blocked storage: falls back to a session memory store.
  const blocked = createKeyValueStore({
    env: {
      localStorage: {
        getItem: () => null,
        setItem: () => { throw new Error('QuotaExceededError'); },
        removeItem: () => { throw new Error('blocked'); },
      },
    },
  });
  assert.equal(blocked.kind, 'memory');
  assert.equal(blocked.set('ouch.wallet.v1', '{"balance":10}'), true);
  assert.equal(blocked.get('ouch.wallet.v1'), '{"balance":10}');
  assert.equal(blocked.remove('ouch.wallet.v1'), true);
  assert.equal(blocked.get('ouch.wallet.v1'), null);

  // Native sync bridge takes priority over localStorage.
  const nativeMap = new Map([['ouch.saved', 'native-value']]);
  const nativeBridge = {
    get: (k) => (nativeMap.has(k) ? nativeMap.get(k) : null),
    set: (k, v) => nativeMap.set(k, String(v)),
    remove: (k) => nativeMap.delete(k),
  };
  const native = createKeyValueStore({ native: nativeBridge, env: { localStorage: fakeLocal } });
  assert.equal(native.kind, 'native');
  assert.equal(native.get('ouch.saved'), 'native-value');
  native.set('ouch.saved', 'updated');
  assert.equal(nativeMap.get('ouch.saved'), 'updated');
  assert.equal(native.remove('ouch.saved'), true);
  assert.equal(nativeMap.has('ouch.saved'), false);

  // An async bridge is rejected: save slots are synchronous.
  const asyncBridge = {
    get: async () => null,
    set: async () => {},
  };
  const fallback = createKeyValueStore({ native: asyncBridge, env: {} });
  assert.equal(fallback.kind, 'memory');

  // An invalid bridge is ignored.
  const invalid = createKeyValueStore({ native: { get: () => null }, env: {} });
  assert.equal(invalid.kind, 'memory');
}

/* ------------------------------------------------------------- source contracts */
{
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const probe = main.match(/function hasWebGLSupport\(\) \{[\s\S]*?\n\}/);
  assert.ok(probe, 'hasWebGLSupport exists');
  assert.ok(probe[0].includes("getContext('webgl2')"), 'the probe asks for WebGL 2');
  assert.ok(!/getContext\('webgl'\)/.test(probe[0]), 'the probe has no WebGL 1 fallback');
  assert.ok(!probe[0].includes('experimental-webgl'), 'the probe has no experimental WebGL fallback');
  assert.ok(!main.includes('path.at('), 'the aim arc does not use Array.prototype.at (iOS < 15.4)');

  const srcDir = new URL('../src/', import.meta.url);
  const offenders = readdirSync(srcDir)
    .filter((name) => name.endsWith('.js'))
    .filter((name) => readFileSync(new URL(name, srcDir), 'utf8').includes('.at('));
  assert.deepEqual(offenders, [], 'no source file uses Array.prototype.at or TypedArray.at');

  const menu = readFileSync(new URL('../src/menu.js', import.meta.url), 'utf8');
  const studio = readFileSync(new URL('../src/studio.js', import.meta.url), 'utf8');
  assert.ok(!menu.includes('/Android|iPhone|iPad|Mobile/i'), 'menu atlas sizing uses the shared mobile check');
  assert.ok(!studio.includes('/Android|iPhone|iPad|Mobile/i'), 'studio atlas sizing uses the shared mobile check');
  assert.ok(menu.includes('isMobileDevice()') && studio.includes('isMobileDevice()'), 'both call isMobileDevice');
  assert.ok(menu.includes("from './platform.js'") && studio.includes("from './platform.js'"), 'both import the platform layer');

  const savings = ['wallet', 'roster', 'shop', 'missions', 'backdrops', 'career', 'dailyLaunch', 'challenges', 'ledger'];
  for (const name of savings) {
    const source = readFileSync(new URL(`../src/${name}.js`, import.meta.url), 'utf8');
    assert.ok(source.includes("from './platform.js'"), `${name} uses the shared platform layer`);
    assert.ok(source.includes('createKeyValueStore()'), `${name} creates its store through the adapter`);
    assert.ok(!source.includes('function safeStorage()') && !source.includes('function defaultStorage()'),
      `${name} no longer keeps a private storage probe`);
  }

  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(index.includes('viewport-fit=cover'), 'the viewport meta opts into safe-area insets');
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('-webkit-text-size-adjust: 100%') && css.includes('text-size-adjust: 100%'), 'text auto-inflation is disabled for both engines');
  assert.ok(css.includes('env(safe-area-inset-top'), 'safe-area insets are used');
  assert.ok(css.includes('100dvh') && !/(^|[^d])100vh\b/.test(css), 'viewport heights use dvh, not 100vh');
}

console.log('platform: all checks passed');
