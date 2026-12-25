// Shared platform layer for web, PWA and future native shells (Capacitor).
//
// Nothing here imports a platform SDK. The game asks this module what it is
// running on and where its keys should be stored; a future native shell plugs
// in through the small contracts below without touching game code:
//
//   * detectPlatform(env) reads the user agent and the Capacitor runtime, and
//     understands iPadOS's "desktop" user agent (Macintosh + touch points).
//   * createKeyValueStore() returns a synchronous key/value store: a native
//     bridge if one is present (`window.OuchNative.storage` with get/set/remove),
//     otherwise localStorage, otherwise an in-memory store for the session.
//     The native bridge must be synchronous; an async plugin (such as
//     Capacitor Preferences) needs a small native preload or a boot-time copy.

function pickString(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value) !== '') return String(value);
  }
  return '';
}

/** What this device and shell are. Safe to call anywhere, including Node tests. */
export function detectPlatform(env = null) {
  const g = env || (typeof globalThis !== 'undefined' ? globalThis : {});
  const nav = (g && g.navigator) || {};
  const ua = pickString(nav.userAgent);
  const navPlatform = pickString(nav.platform);
  const touchPoints = Number(nav.maxTouchPoints) || 0;

  const cap = g && g.Capacitor && typeof g.Capacitor === 'object' ? g.Capacitor : null;
  let capacitorPlatform = '';
  try {
    if (cap && typeof cap.getPlatform === 'function') capacitorPlatform = pickString(cap.getPlatform());
    else if (cap && cap.platform) capacitorPlatform = pickString(cap.platform);
  } catch (e) { capacitorPlatform = ''; }
  let native = false;
  try {
    native = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  } catch (e) { native = false; }
  if (capacitorPlatform === 'ios' || capacitorPlatform === 'android') native = true;

  // iPadOS 13+ reports a Macintosh user agent and exposes touch points instead.
  const ipadDesktopUa = /Macintosh/i.test(ua) && /Mac/i.test(navPlatform || 'MacIntel') && touchPoints > 1;
  const iosUa = /iPhone|iPad|iPod/i.test(ua) || ipadDesktopUa;
  const androidUa = /Android/i.test(ua);

  let os = 'web';
  if (capacitorPlatform === 'ios') os = 'ios';
  else if (capacitorPlatform === 'android') os = 'android';
  else if (iosUa) os = 'ios';
  else if (androidUa) os = 'android';

  let standalone = false;
  try {
    standalone = !!(g.matchMedia && g.matchMedia('(display-mode: standalone)').matches) || nav.standalone === true;
  } catch (e) { standalone = false; }

  const shell = native ? 'capacitor' : 'web';
  return {
    os,
    shell,
    isNative: native,
    isIOS: os === 'ios',
    isAndroid: os === 'android',
    isTouch: touchPoints > 0 || ('ontouchstart' in g),
    isMobile: os === 'ios' || os === 'android' || /Mobile/i.test(ua),
    isStandalone: standalone,
    capacitorPlatform,
  };
}

/** True for phones and tablets, including iPadOS in desktop-UA mode. */
export function isMobileDevice(env = null) {
  return detectPlatform(env).isMobile;
}

function wrapStore(kind, get, set, remove) {
  return {
    kind,
    get(key) {
      try {
        const value = get(key);
        return value === undefined ? null : value;
      } catch (e) {
        return null;
      }
    },
    set(key, value) {
      try {
        set(key, value);
        return true;
      } catch (e) {
        return false;
      }
    },
    remove(key) {
      try {
        if (remove) remove(key);
        return true;
      } catch (e) {
        return false;
      }
    },
  };
}

/**
 * A synchronous key/value store. Inject `native` ({ get, set, remove }) to test
 * the bridge, or `env` to test detection without a browser.
 */
export function createKeyValueStore({ native = null, env = null } = {}) {
  const g = env || (typeof globalThis !== 'undefined' ? globalThis : {});

  let bridge = native || (g && g.OuchNative && g.OuchNative.storage) || null;
  if (bridge && (typeof bridge.get !== 'function' || typeof bridge.set !== 'function')) bridge = null;
  if (bridge) {
    // An async bridge cannot back the synchronous save slots. Reject it rather
    // than silently storing promises as JSON.
    let asyncBridge = false;
    try {
      const sample = bridge.get('__ouch_store_probe__');
      asyncBridge = !!(sample && typeof sample.then === 'function');
    } catch (e) { asyncBridge = true; }
    if (!asyncBridge) {
      return wrapStore(
        'native',
        (k) => bridge.get(k),
        (k, v) => bridge.set(k, v),
        typeof bridge.remove === 'function' ? (k) => bridge.remove(k) : null,
      );
    }
  }

  try {
    const ls = g.localStorage;
    if (ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function') {
      const probe = '__ouch_store_probe__';
      ls.setItem(probe, '1');
      if (ls.getItem(probe) !== '1') throw new Error('storage probe failed');
      if (typeof ls.removeItem === 'function') ls.removeItem(probe);
      return wrapStore(
        'web',
        (k) => ls.getItem(k),
        (k, v) => ls.setItem(k, v),
        typeof ls.removeItem === 'function' ? (k) => ls.removeItem(k) : null,
      );
    }
  } catch (e) { /* private mode or blocked storage: fall through to memory */ }

  const memory = new Map();
  return wrapStore(
    'memory',
    (k) => (memory.has(k) ? memory.get(k) : null),
    (k, v) => { memory.set(k, String(v)); },
    (k) => { memory.delete(k); },
  );
}
