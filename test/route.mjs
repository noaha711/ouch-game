// Routing and recovery rules for map switching, Try Again and Back.
//
// Pure checks of src/route.js, plus a check that the inline pre-paint script in
// index.html carries the same keys and record shape. No browser needed.

import { readFileSync } from 'node:fs';
import {
  ROUTE_RECOVERY_KEY, ROUTE_TRANSITION_KEY, RECOVERY_TTL_MS, TRANSITION_TTL_MS,
  SAFE_MENU_SCREENS, normalizeDestination, destinationFromSearch, isResumeSearch,
  safeExtras, hasStaleRouteParams, playSearch, menuSearch, routeHref, menuBackFor,
  labelForDestination, isRecordFresh, createRecoveryRequest, createTransitionRequest,
  readRouteRecord, writeRouteRecord, removeRouteRecord, consumeRouteRecord,
  resolveBootRoute, accessDecision,
} from '../src/route.js';

let failures = 0;
let checks = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { checks += 1; if (!cond) fail(m); };
const eq = (a, b, m) => { checks += 1; if (a !== b) fail(`${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`); };

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
  };
}

/* ---------------------------------------------------------- destinations */

eq(normalizeDestination({ level: 'waterpark' }).level, 'waterpark', 'a known map is kept');
eq(normalizeDestination({ level: 'daily' }).level, 'daily', 'the daily venue is kept');
eq(normalizeDestination({ level: 'unknown' }).level, 'downtown', 'an unknown map falls back to the street');
eq(normalizeDestination({ level: 'waterpark', challenge: 'c1' }).challenge, 'c1', 'a challenge id is kept');
eq(normalizeDestination({ level: 'waterpark', challenge: '' }).challenge, null, 'an empty challenge id becomes null');
eq(normalizeDestination({ level: 'waterpark', flyer: 'riot-rex' }).flyer, 'riot-rex', 'a flyer id is kept');
eq(destinationFromSearch('?level=themepark&play=1').level, 'themepark', 'search fields are read');
eq(destinationFromSearch('?level=daily&challenge=abc').challenge, 'abc', 'challenge comes from the search');
ok(isResumeSearch('?play=1'), 'play=1 asks to enter a destination');
ok(isResumeSearch('?challenge=abc'), 'a challenge link asks to enter a destination');
ok(!isResumeSearch('?menu=levels'), 'a menu link is not a destination');
ok(!isResumeSearch('?level=waterpark'), 'a bare level link is not an auto-entry');

/* ------------------------------------------------------------- clean URLs */

eq(playSearch({ level: 'waterpark' }), 'level=waterpark&play=1', 'a map switch URL has the map and play=1');
eq(playSearch({ level: 'downtown' }), 'play=1', 'the street does not need a level parameter');
eq(playSearch({ level: 'daily' }), 'level=daily&play=1', 'the daily URL is clean');
eq(playSearch({ level: 'themepark', challenge: 'c9' }), 'level=themepark&challenge=c9&play=1', 'a challenge URL keeps its map and id');
eq(playSearch({ level: 'waterpark' }, { search: '?menu=daily-launch&offer=1&level=daily&challenge=x&play=1' }),
  'level=waterpark&play=1', 'stale menu, offer, level and challenge parameters are dropped');
eq(playSearch({ level: 'waterpark' }, { search: '?diag=1&proto=b&store=test&hero=legacy&legacy=1' }),
  'level=waterpark&play=1&proto=b&diag=1&store=test&hero=legacy&legacy=1', 'test and dev parameters survive a map switch');
eq(playSearch({ level: 'waterpark' }, { search: '?proto=zzz&store=no&diag' }), 'level=waterpark&play=1&diag=1',
  'unknown dev values are dropped and a bare diag is kept');
eq(playSearch({ level: 'waterpark' }, { play: false }), 'level=waterpark', 'a recovery URL needs no play=1');
eq(menuSearch('levels', { search: '?play=1&level=waterpark&challenge=x&menu=title' }), 'menu=levels',
  'a menu URL drops stale play, level, challenge and menu values');
eq(menuSearch('nonsense'), 'menu=title', 'an unknown menu screen falls back to the title');
eq(menuSearch('daily-launch', { offer: true }), 'menu=daily-launch&offer=1', 'the daily offer flag is kept when asked');
ok(hasStaleRouteParams('?menu=title'), 'menu is a stale route parameter on a play URL');
ok(!hasStaleRouteParams('?level=waterpark'), 'a bare map link is not stale');
eq(routeHref('/app/', 'level=daily&play=1'), '/app/?level=daily&play=1', 'route href keeps the path');
eq(routeHref('/', ''), '/', 'empty search has no question mark');
eq(safeExtras('?menu=levels&diag=1').length, 1, 'safe extras ignores menu');
for (const screen of ['title', 'levels', 'challenges', 'daily-launch']) {
  ok(SAFE_MENU_SCREENS.includes(screen), `${screen} is a safe menu screen`);
}

/* --------------------------------------------------------- Back and labels */

eq(menuBackFor({ level: 'waterpark' }), 'levels', 'Back from a map failure goes to the level picker');
eq(menuBackFor({ level: 'themepark' }), 'levels', 'Back from the theme park goes to the level picker');
eq(menuBackFor({ level: 'daily' }), 'daily-launch', 'Back from the daily goes to the daily card');
eq(menuBackFor({ level: 'waterpark', challenge: 'c1' }), 'challenges', 'Back from a challenge goes to the arena hub');
eq(labelForDestination({ level: 'waterpark' }), 'SPLASH WORLD', 'loading label names the map');
eq(labelForDestination({ level: 'daily' }), 'OUCH! DAILY LAUNCH', 'loading label names the daily');
eq(labelForDestination({ level: 'downtown', challenge: 'c1' }), 'CHALLENGE ARENA', 'loading label names the arena for a challenge');

/* ------------------------------------------------------ recovery requests */

{
  const now = 1_000_000;
  const dest = { level: 'waterpark', challenge: null, flyer: null };
  const req = createRecoveryRequest(dest, { flyer: 'noah', now, token: 't1' });
  eq(req.v, 1, 'a recovery request is version 1');
  eq(req.destination.level, 'waterpark', 'the request holds the map');
  eq(req.destination.flyer, 'noah', 'the request holds the flyer');
  eq(req.used, false, 'a new request is unused');
  eq(req.ttl, RECOVERY_TTL_MS, 'the request has a short time to live');
  ok(RECOVERY_TTL_MS <= 120000, 'the recovery window is short (two minutes at most)');

  ok(isRecordFresh(req, now + 5, RECOVERY_TTL_MS), 'a fresh request is usable');
  ok(isRecordFresh(req, now + RECOVERY_TTL_MS, RECOVERY_TTL_MS), 'a request is usable at the end of its window');
  ok(!isRecordFresh(req, now + RECOVERY_TTL_MS + 1, RECOVERY_TTL_MS), 'an expired request is not usable');
  ok(!isRecordFresh(req, now - 1, RECOVERY_TTL_MS), 'a request stamped in the future is not usable');
  ok(!isRecordFresh({ ...req, used: true }, now + 5, RECOVERY_TTL_MS), 'a used request is not usable');
  ok(!isRecordFresh({ ...req, v: 2 }, now + 5, RECOVERY_TTL_MS), 'an unknown request version is not usable');
  ok(!isRecordFresh(null, now, RECOVERY_TTL_MS), 'a missing request is not usable');
  ok(!isRecordFresh('nope', now, RECOVERY_TTL_MS), 'a malformed request is not usable');
  ok(!isRecordFresh({ ...req, ttl: 99999999 }, now + RECOVERY_TTL_MS + 1, RECOVERY_TTL_MS),
    'a request cannot extend its own window past the cap');
}

{
  const storage = memoryStorage();
  const now = 5_000_000;
  const req = createRecoveryRequest({ level: 'daily' }, { now, token: 't2' });
  writeRouteRecord(storage, ROUTE_RECOVERY_KEY, req);
  const first = consumeRouteRecord(storage, ROUTE_RECOVERY_KEY, { now: now + 10, maxTtl: RECOVERY_TTL_MS });
  ok(first && first.destination.level === 'daily', 'the first read gets the request');
  eq(first.used, false, 'the returned copy says how it was found');
  const stored = readRouteRecord(storage, ROUTE_RECOVERY_KEY);
  eq(stored.used, true, 'the stored request is marked used');
  const second = consumeRouteRecord(storage, ROUTE_RECOVERY_KEY, { now: now + 20, maxTtl: RECOVERY_TTL_MS });
  eq(second, null, 'a second read cannot use the same request');
}

{
  const storage = memoryStorage();
  const now = 7_000_000;
  writeRouteRecord(storage, ROUTE_RECOVERY_KEY, createRecoveryRequest({ level: 'themepark' }, { now }));
  const late = consumeRouteRecord(storage, ROUTE_RECOVERY_KEY, { now: now + RECOVERY_TTL_MS + 1, maxTtl: RECOVERY_TTL_MS });
  eq(late, null, 'an expired request is refused');
  eq(storage.getItem(ROUTE_RECOVERY_KEY), null, 'an expired request is cleared');
  removeRouteRecord(storage, ROUTE_RECOVERY_KEY);
}

{
  const storage = memoryStorage({ [ROUTE_RECOVERY_KEY]: '{not json' });
  eq(consumeRouteRecord(storage, ROUTE_RECOVERY_KEY, { now: 1, maxTtl: RECOVERY_TTL_MS }), null, 'corrupt storage does not throw');
  writeRouteRecord(storage, ROUTE_TRANSITION_KEY, createTransitionRequest({ kind: 'menu', menu: 'title', now: 2 }));
  ok(readRouteRecord(storage, ROUTE_TRANSITION_KEY).menu === 'title', 'a transition record can be written and read');
}

/* -------------------------------------------------------- transition record */

{
  const now = 9_000_000;
  const tr = createTransitionRequest({ kind: 'play', destination: { level: 'themepark', flyer: null }, flyer: 'noah', label: 'THEME PARK', now, token: 'm1' });
  eq(tr.kind, 'play', 'a play transition keeps its kind');
  eq(tr.destination.level, 'themepark', 'a play transition keeps its destination');
  eq(tr.destination.flyer, 'noah', 'a play transition keeps its flyer');
  eq(tr.ttl, TRANSITION_TTL_MS, 'a transition marker is short lived');
  const menu = createTransitionRequest({ kind: 'menu', menu: 'gallery', now, token: 'm2' });
  eq(menu.menu, 'gallery', 'a menu transition keeps its screen');
  eq(menu.destination, null, 'a menu transition has no destination');
  eq(createTransitionRequest({ kind: 'menu', menu: 'bogus' }).menu, 'title', 'an unknown menu transition falls back to the title');
}

/* -------------------------------------------------------- boot decisions */

{
  const now = 2_000_000;
  const fromUrl = resolveBootRoute({ search: '?level=waterpark&play=1', now });
  ok(fromUrl.resume, 'play=1 resumes straight into the map');
  eq(fromUrl.source, 'url', 'the source is the URL');
  eq(fromUrl.destination.level, 'waterpark', 'the destination comes from the URL');
  eq(fromUrl.menu, null, 'a stale menu parameter is ignored on a play URL');

  const staleMenu = resolveBootRoute({ search: '?level=daily&play=1&menu=daily-launch', now });
  eq(staleMenu.menu, null, 'even a known menu parameter is ignored when entering a map');
  ok(staleMenu.resume, 'the map still wins over the menu parameter');

  const challenge = resolveBootRoute({ search: '?level=waterpark&challenge=c1&play=1', now });
  ok(challenge.resume, 'a challenge link resumes');
  eq(challenge.destination.challenge, 'c1', 'the challenge id is kept');

  const recovery = createRecoveryRequest({ level: 'waterpark' }, { now, token: 'r1' });
  const fromRecovery = resolveBootRoute({ search: '?level=waterpark', recovery, transition: null, now: now + 100 });
  ok(fromRecovery.resume, 'a fresh recovery request resumes');
  eq(fromRecovery.source, 'recovery', 'the source is the recovery request');
  eq(fromRecovery.destination.level, 'waterpark', 'the destination comes from the request');
  ok(fromRecovery.nav, 'a recovery load is an in-app reload');

  const usedRecovery = { ...recovery, used: true };
  const used = resolveBootRoute({ search: '?level=waterpark', recovery: usedRecovery, now: now + 100 });
  ok(!used.resume, 'a used recovery request is not used again');
  eq(used.source, 'cold', 'a used request falls back to a cold start');

  const expired = resolveBootRoute({ search: '?level=waterpark', recovery, now: now + RECOVERY_TTL_MS + 1 });
  ok(!expired.resume, 'an expired recovery request is not used');
  eq(expired.source, 'cold', 'an expired request falls back to a cold start');

  const cold = resolveBootRoute({ search: '', recovery: null, transition: null, now });
  ok(!cold.resume, 'no parameters is a cold start');
  eq(cold.source, 'cold', 'a cold start is reported as cold');

  const menuNav = resolveBootRoute({
    search: '?menu=challenges',
    transition: createTransitionRequest({ kind: 'menu', menu: 'challenges', now, token: 'n1' }),
    now: now + 50,
  });
  ok(!menuNav.resume, 'a menu transition does not enter a map');
  ok(menuNav.nav, 'a menu transition is an in-app reload');
  eq(menuNav.menu, 'challenges', 'the menu screen comes from the transition');

  const playNav = resolveBootRoute({
    search: '?menu=title',
    transition: createTransitionRequest({ kind: 'play', destination: { level: 'themepark' }, now, token: 'n2' }),
    now: now + 50,
  });
  ok(playNav.resume, 'a play transition resumes into its map');
  eq(playNav.destination.level, 'themepark', 'the play transition destination wins over a stale menu');

  const oldTransition = resolveBootRoute({
    search: '?menu=title',
    transition: createTransitionRequest({ kind: 'menu', menu: 'title', now, token: 'n3' }),
    now: now + TRANSITION_TTL_MS + 1,
  });
  ok(!oldTransition.nav, 'an expired transition is ignored');
  eq(oldTransition.source, 'cold', 'an expired transition falls back to normal boot');
}

/* ------------------------------------------------------------- access gate */

{
  eq(accessDecision({ resume: true, level: 'waterpark', levelCanPlay: () => true }), null, 'a playable map is allowed');
  const lockedMap = accessDecision({ resume: true, level: 'waterpark', levelCanPlay: () => false });
  eq(lockedMap && lockedMap.screen, 'levels', 'a locked map goes to the level picker');
  eq(lockedMap && lockedMap.reason, 'level-locked', 'a locked map says why');
  eq(accessDecision({ resume: false, level: 'waterpark', levelAsked: false, levelCanPlay: () => false }), null,
    'a cold start without a map request is not gated');
  const lockedLink = accessDecision({ resume: false, level: 'waterpark', levelAsked: true, levelCanPlay: () => false });
  eq(lockedLink && lockedLink.screen, 'levels', 'a locked bare map link goes to the level picker');
  eq(accessDecision({ resume: true, level: 'daily', levelCanPlay: (id) => id === 'downtown' }), null,
    'the daily launch has no level price and is never gated');
  eq(accessDecision({ resume: true, level: 'themepark', challengeId: 'c1', challengeUnlocked: true, levelCanPlay: () => false }), null,
    'an unlocked challenge is allowed on its own rules');
  const lockedCup = accessDecision({ resume: true, level: 'themepark', challengeId: 'c1', challengeUnlocked: false });
  eq(lockedCup && lockedCup.screen, 'challenges', 'a locked cup goes to the arena hub');
  eq(lockedCup && lockedCup.reason, 'challenge-locked', 'a locked cup says why');
}

/* ------------------------------------------- the inline pre-paint script */

{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  ok(html.includes(ROUTE_RECOVERY_KEY), 'index.html carries the recovery storage key');
  ok(html.includes(ROUTE_TRANSITION_KEY), 'index.html carries the transition storage key');
  ok(html.includes('__OUCH_ROUTE__'), 'index.html publishes the resolved route before paint');
  ok(html.includes('route-resume'), 'index.html marks a continuation before paint');
  ok(html.includes('id="boot-splash"'), 'the cold-start studio card is still in the HTML');
  const headEnd = html.indexOf('</head>');
  const scriptAt = html.indexOf('__OUCH_ROUTE__');
  ok(scriptAt > 0 && scriptAt < headEnd, 'the route script runs in the head, before first paint');
  const bootAt = html.indexOf('id="boot-splash"');
  ok(scriptAt < bootAt, 'the route is resolved before the studio card is parsed');
  ok(html.includes('id="recovery-retry"') && html.includes('id="recovery-back"'),
    'the failure card offers Retry and Back');
  ok(html.includes('id="route-loading"'), 'the neutral loading view exists in the HTML');
  ok(/\.route-loading|route-loading/.test(readFileSync(new URL('../style.css', import.meta.url), 'utf8')),
    'style.css styles the neutral loading view');
}

console.log(`route checks: ${checks - failures}/${checks} passed`);
if (failures) {
  console.log(`route: ${failures} FAILURES`);
  process.exit(1);
}
