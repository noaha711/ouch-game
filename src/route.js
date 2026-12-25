// Level routing and recovery for OUCH.
//
// Changing maps reloads the document, because each map builds its own Rapier
// world. A reload must not lose where the player was going, and it must not
// replay the studio card or a menu between maps. This module holds the pure
// rules for that:
//
//   - a destination is a map, the Daily Launch or a challenge (plus the flyer)
//   - clean play and menu addresses, with no stale menu or challenge parameters
//   - a short-lived, single-use recovery request, kept in session storage
//   - a short-lived, single-use transition marker for in-app reloads
//   - an access check that is separate from routing and never loops
//
// index.html carries the same key names and record shape in a tiny inline
// script, so the destination is known before the first paint. Keep them in
// step: test/route.mjs checks the page script against this module.

export const ROUTE_RECOVERY_KEY = 'ouch.route.recovery.v1';
export const ROUTE_TRANSITION_KEY = 'ouch.route.transition.v1';
export const RECOVERY_TTL_MS = 60000;
export const TRANSITION_TTL_MS = 15000;

export const PLAY_LEVELS = ['downtown', 'waterpark', 'themepark', 'daily'];

export const LEVEL_LABELS = {
  downtown: 'URBAN JUNGLE',
  waterpark: 'SPLASH WORLD',
  themepark: 'THEME PARK',
  daily: 'OUCH! DAILY LAUNCH',
};

// Menu screens that may be opened from the address. An unknown value falls
// back to the title instead of opening a blank screen.
export const SAFE_MENU_SCREENS = [
  'title', 'characters', 'levels', 'gallery', 'options', 'stats', 'hints',
  'credits', 'store', 'bucks', 'quests', 'daily-launch', 'challenges',
  'challenges-guide',
];

const EXTRA_KEYS = ['proto', 'diag', 'store', 'hero', 'legacy'];

function makeToken(now = Date.now()) {
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** A destination is always a known map and an optional challenge id and flyer. */
export function normalizeDestination(input) {
  const src = input && typeof input === 'object' ? input : {};
  const rawLevel = typeof src.level === 'string' ? src.level : '';
  const level = PLAY_LEVELS.includes(rawLevel) ? rawLevel : 'downtown';
  const rawChallenge = src.challenge;
  const challenge = typeof rawChallenge === 'string' && rawChallenge ? rawChallenge : null;
  const rawFlyer = src.flyer;
  const flyer = typeof rawFlyer === 'string' && rawFlyer ? rawFlyer : null;
  return { level, challenge, flyer };
}

/** Read the destination fields from a search string. */
export function destinationFromSearch(search) {
  let params;
  try {
    params = new URLSearchParams(search || '');
  } catch (e) {
    params = new URLSearchParams('');
  }
  return normalizeDestination({
    level: params.get('level') || '',
    challenge: params.get('challenge') || '',
    flyer: null,
  });
}

/** True when the address asks to enter a destination rather than open a menu. */
export function isResumeSearch(search) {
  try {
    const params = new URLSearchParams(search || '');
    return params.get('play') === '1' || !!params.get('challenge');
  } catch (e) {
    return false;
  }
}

/**
 * Non-route parameters that belong to test and development tools. They survive
 * a map switch, so a test build stays a test build and test access is unchanged.
 */
export function safeExtras(search) {
  const out = [];
  let params;
  try {
    params = new URLSearchParams(search || '');
  } catch (e) {
    return out;
  }
  const proto = params.get('proto');
  if (proto && ['a', 'b', 'c', 'd'].includes(proto)) out.push(['proto', proto]);
  if (params.has('diag')) out.push(['diag', params.get('diag') || '1']);
  if (params.get('store') === 'test') out.push(['store', 'test']);
  const hero = params.get('hero');
  if (hero) out.push(['hero', hero]);
  const legacy = params.get('legacy');
  if (legacy) out.push(['legacy', legacy]);
  return out;
}

/** Has the address any stale route/menu parameter that a clean URL would drop? */
export function hasStaleRouteParams(search) {
  let params;
  try {
    params = new URLSearchParams(search || '');
  } catch (e) {
    return false;
  }
  for (const key of ['menu', 'offer', 'play', 'challenge']) {
    if (params.has(key)) return true;
  }
  return false;
}

/** The clean address for entering a destination, with no stale menu parameters. */
export function playSearch(destination, { search = '', play = true } = {}) {
  const dest = normalizeDestination(destination);
  const params = new URLSearchParams();
  if (dest.challenge) {
    params.set('level', dest.level);
    params.set('challenge', dest.challenge);
  } else if (dest.level !== 'downtown') {
    params.set('level', dest.level);
  }
  if (play) params.set('play', '1');
  for (const [key, value] of safeExtras(search)) {
    if (!params.has(key)) params.set(key, value);
  }
  return params.toString();
}

/** The clean address for opening a menu screen. */
export function menuSearch(menu, { search = '', offer = false } = {}) {
  const screen = SAFE_MENU_SCREENS.includes(menu) ? menu : 'title';
  const params = new URLSearchParams();
  params.set('menu', screen);
  if (offer) params.set('offer', '1');
  for (const [key, value] of safeExtras(search)) {
    if (!params.has(key)) params.set(key, value);
  }
  return params.toString();
}

export function routeHref(pathname, search) {
  const base = pathname || '/';
  return `${base}${search ? `?${search}` : ''}`;
}

/** Where Back goes when a destination cannot be entered. */
export function menuBackFor(destination) {
  const dest = normalizeDestination(destination);
  if (dest.challenge) return 'challenges';
  if (dest.level === 'daily') return 'daily-launch';
  return 'levels';
}

/** The short name on the neutral loading view. */
export function labelForDestination(destination) {
  const dest = normalizeDestination(destination);
  if (dest.challenge) return 'CHALLENGE ARENA';
  return LEVEL_LABELS[dest.level] || 'LOADING';
}

/** True when a record is a version 1 request that is still fresh and unused. */
export function isRecordFresh(record, now = Date.now(), maxTtl = RECOVERY_TTL_MS) {
  if (!record || typeof record !== 'object') return false;
  if (record.v !== 1 || record.used === true) return false;
  if (typeof record.at !== 'number' || !Number.isFinite(record.at)) return false;
  const age = now - record.at;
  if (age < 0) return false;
  const ttl = Math.max(0, Math.min(Number(record.ttl) || maxTtl, maxTtl));
  return age <= ttl;
}

function withFlyer(destination, flyer) {
  const dest = normalizeDestination(destination);
  if (!flyer) return dest;
  return normalizeDestination({ level: dest.level, challenge: dest.challenge, flyer });
}

/** A short-lived, single-use request to enter one destination. */
export function createRecoveryRequest(destination, {
  flyer = null, now = Date.now(), token = makeToken(now), ttl = RECOVERY_TTL_MS,
} = {}) {
  return {
    v: 1,
    token,
    at: now,
    ttl,
    used: false,
    destination: withFlyer(destination, flyer),
  };
}

/** A short-lived, single-use marker for an in-app reload. */
export function createTransitionRequest({
  kind = 'menu', destination = null, menu = null, label = '', flyer = null,
  now = Date.now(), token = makeToken(now), ttl = TRANSITION_TTL_MS,
} = {}) {
  const safeMenu = menu && SAFE_MENU_SCREENS.includes(menu) ? menu : (kind === 'menu' ? 'title' : null);
  return {
    v: 1,
    token,
    at: now,
    ttl,
    used: false,
    kind: kind === 'play' ? 'play' : 'menu',
    destination: destination ? withFlyer(destination, flyer) : null,
    menu: safeMenu,
    label: typeof label === 'string' ? label : '',
  };
}

export function readRouteRecord(storage, key) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch (e) {
    return null;
  }
}

export function writeRouteRecord(storage, key, record) {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(record));
    return true;
  } catch (e) {
    return false;
  }
}

export function removeRouteRecord(storage, key) {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Use a request once. A fresh record is marked used and returned; an expired,
 * already used or malformed record is dropped and null is returned.
 */
export function consumeRouteRecord(storage, key, { now = Date.now(), maxTtl = RECOVERY_TTL_MS } = {}) {
  const record = readRouteRecord(storage, key);
  if (!record) return null;
  if (!isRecordFresh(record, now, maxTtl)) {
    removeRouteRecord(storage, key);
    return null;
  }
  writeRouteRecord(storage, key, { ...record, used: true, usedAt: now });
  return record;
}

/**
 * Decide what this page load is going to do. Pure, so every branch can be
 * checked without a browser.
 *
 * Returns { resume, source, destination, menu, nav }:
 *   resume      enter destination straight away (no studio card, no menu)
 *   source      'url' | 'recovery' | 'transition' | 'cold'
 *   destination requested destination (normalized)
 *   menu        menu screen to open, or null
 *   nav         the reload came from inside the app
 */
export function resolveBootRoute({ search = '', recovery = null, transition = null, now = Date.now() } = {}) {
  if (isResumeSearch(search)) {
    return {
      resume: true,
      source: 'url',
      destination: destinationFromSearch(search),
      menu: null,
      nav: false,
    };
  }
  if (recovery && isRecordFresh(recovery, now, RECOVERY_TTL_MS) && recovery.destination) {
    return {
      resume: true,
      source: 'recovery',
      destination: normalizeDestination(recovery.destination),
      menu: null,
      nav: true,
    };
  }
  if (transition && isRecordFresh(transition, now, TRANSITION_TTL_MS)) {
    if (transition.kind === 'play' && transition.destination) {
      return {
        resume: true,
        source: 'transition',
        destination: normalizeDestination(transition.destination),
        menu: null,
        nav: true,
      };
    }
    if (transition.kind === 'menu') {
      return {
        resume: false,
        source: 'transition',
        destination: destinationFromSearch(search),
        menu: SAFE_MENU_SCREENS.includes(transition.menu) ? transition.menu : 'title',
        nav: true,
      };
    }
  }
  return {
    resume: false,
    source: 'cold',
    destination: destinationFromSearch(search),
    menu: null,
    nav: false,
  };
}

/**
 * Access gate, kept separate from routing. Returns null when the destination
 * can be entered, or the menu screen that sells or explains it. A locked
 * destination never reloads into itself, so this cannot loop.
 */
export function accessDecision({
  resume = false,
  level = 'downtown',
  challengeId = null,
  challengeUnlocked = true,
  levelAsked = false,
  levelCanPlay = () => true,
} = {}) {
  if (challengeId) {
    return challengeUnlocked ? null : { screen: 'challenges', reason: 'challenge-locked' };
  }
  if (!resume && !levelAsked) return null;
  // the Daily Launch is a venue, not a priced level: it is never gated here
  if (level === 'daily') return null;
  return levelCanPlay(level) ? null : { screen: 'levels', reason: 'level-locked' };
}
