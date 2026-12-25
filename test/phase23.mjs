// Phase 23 — the Stats screen becomes a compact career highlights page:
// one best launch, three map personal bests and lifetime totals. The career
// save format stays the same; only one in-memory new-record flag drives the
// single count-up.
import { readFileSync } from 'node:fs';
import { createCareer } from '../src/career.js';
import { createWallet } from '../src/wallet.js';
import { createLevelAccess } from '../src/shop.js';

let failures = 0;
const ok = (cond, msg) => {
  if (!cond) {
    failures += 1;
    console.log('  FAIL:', msg);
  } else {
    console.log('  ok:', msg);
  }
};
const eq = (a, b, msg) => ok(a === b, `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/menu.js');
const css = read('style.css');
const main = read('src/main.js');

const memory = () => {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
};

/* ------------------------------------------------------- markup and rendering */
const statsSection = (menu.match(/<section class="screen" data-screen="stats">[\s\S]*?<\/section>/) || [''])[0];
ok(statsSection.length > 0, 'the Stats screen exists');
ok(statsSection.includes('CAREER HIGHLIGHTS'), 'the heading carries the career highlights identity');
ok(statsSection.includes('id="stats-list"'), 'the Stats screen keeps #stats-list');
ok(!statsSection.includes('opt-val'), 'the old equal-weight Settings rows are gone from the markup');

const renderStart = menu.indexOf('function renderStats()');
const renderEnd = menu.indexOf('const bright = document.getElementById', renderStart);
const renderFn = renderStart >= 0 && renderEnd > renderStart ? menu.slice(renderStart, renderEnd) : '';
ok(renderFn.length > 0, 'renderStats exists');
ok(renderFn.includes('career-best') && renderFn.includes('id="career-best-score"'), 'the page has a large best-score number');
ok(renderFn.includes('>RECORDS<') && renderFn.includes('>LEVELS<') && renderFn.includes('>TOTALS<'), 'the three sections are present');
ok(!renderFn.includes('class="opt"') && !renderFn.includes('opt-val'), 'renderStats no longer emits Settings-style rows');
ok(renderFn.includes('LEVELS.map'), 'the three levels come from the level list');
ok(renderFn.includes('l.photo') && renderFn.includes('levelAccess.canPlay(l.id)'), 'level cards use the in-game photos and existing access rules');
ok(renderFn.includes('LEVEL_EMBLEM[l.emblem]') && renderFn.includes('l.accent'), 'level cards use the existing map icons and colours');
ok(renderFn.includes('readBest(l.id)'), 'per-level bests come from the shared best-score reader');
ok(renderFn.includes('Set your first score'), 'unplayed levels show the requested first-score text');
ok(renderFn.includes('HIGHEST COMBO') && renderFn.includes('BIGGEST IMPACT'), 'combo and impact follow the best score');
ok(renderFn.includes('LONGEST AIRTIME') && renderFn.includes('TOP SPEED') && renderFn.includes('BEST DISTANCE'), 'verified launch extras have labels');
ok(renderFn.includes('if (num(best.air) > 0)') && renderFn.includes('if (num(best.speed) > 0)') && renderFn.includes('if (num(best.dist) > 0)'), 'airtime, speed and distance appear only when a positive value exists');
ok(renderFn.includes('wallet.earned') && renderFn.includes('wallet.balance') && renderFn.includes('CURRENT BALANCE'), 'earned Ouch Bucks and current balance are read and labelled separately');
ok(renderFn.includes('OUCH BUCKS EARNED') && renderFn.includes("formatBucks(earned)"), 'earned currency is shown with its own label and formatter');
ok(renderFn.includes('$') && renderFn.includes('KM') && renderFn.includes('M/S') && renderFn.includes('PTS'), 'big values carry their units');
ok(renderFn.includes('cat') || renderFn.includes('CATEGORIES HIT + WRECKED'), 'categories of things hit or wrecked are shown');
ok(!renderFn.includes('%') && !/\brank\b/i.test(renderFn) && !renderFn.includes('trend'), 'there are no fabricated ranks, percentages or trends');
ok(renderFn.includes("Best launch is one launch; totals add every free-play launch"), 'best launch is explicitly kept apart from totals');
ok(renderFn.includes('takeNewRecord') && renderFn.includes('prefers-reduced-motion'), 'the count-up reads the pending new record and honours reduced motion');
ok(renderFn.includes('fresh.to === finalScore') && renderFn.includes('720'), 'the count-up only runs for a real matching new record');
const countUpLoops = (renderFn.match(/const tick = \(now\) =>/g) || []).length;
eq(countUpLoops, 1, 'one subtle count-up loop is wired');
ok(renderFn.includes("bestEl.classList.add('is-counting')"), 'the count-up runs once on the best-score number');

/* --------------------------------------------------------------- CSS layout */
const statsScreenCss = (css.match(/\.screen\[data-screen="stats"\] \{[\s\S]*?\n\}/) || [''])[0];
ok(statsScreenCss.includes('overflow: hidden'), 'the Stats screen locks scrolling to its inner page');
const statsHeadCss = (css.match(/\.screen\[data-screen="stats"\] \.screen-head \{[\s\S]*?\n\}/) || [''])[0];
ok(statsHeadCss.includes('flex: 0 0 auto'), 'the header with Back stays fixed outside the scrolling page');
const careerListCss = (css.match(/\.screen\[data-screen="stats"\] \.career-list \{[\s\S]*?\n\}/) || [''])[0];
ok(careerListCss.includes('overflow-y: auto'), 'the career page scrolls under the fixed header');
ok(css.includes('@media (max-height: 430px)') && css.includes('.screen[data-screen="stats"] .screen-head'), 'short landscape compacts the Stats header');
ok(css.includes('.career-best') && css.includes('font-variant-numeric: tabular-nums'), 'best-score digits use tabular figures');
ok(css.includes('.career-map') && css.includes('var(--map-accent'), 'map cards carry their own accent colour');
ok(css.includes('.career-best.is-counting') && css.includes('@media (prefers-reduced-motion: reduce)'), 'reduced-motion styling is present');

/* --------------------------------------------------------- career ledger logic */
const store = memory();
const career = createCareer({ storage: store });
eq(career.takeNewRecord(), null, 'a new profile has no pending count-up');
eq(career.stats().launches, 0, 'a new profile starts with no launches');
eq(career.stats().best.score, 0, 'a new profile starts with no best score');

const run1 = {
  score: 1500, distance: 120, bill: 500, propsHit: 7, npcRun: 2, animalRun: 3,
  destroyed: 2, impacts: 5, bestCombo: 2.5, bestImpact: 300, topSpeed: 18.5,
  airTime: 3.25, level: 'downtown',
};
const afterFirst = career.record(run1, { level: 'downtown' });
const firstPending = career.takeNewRecord();
ok(!!firstPending, 'the first real score is a new record');
eq(firstPending.from, 0, 'the first count-up starts at zero');
eq(firstPending.to, 1500, 'the first count-up ends at the real score');
eq(career.takeNewRecord(), null, 'reopening Stats never counts the same record twice');
eq(career.stats().launches, 1, 'one finished launch counts once');
eq(afterFirst.best.combo, 2.5, 'a half-step combo is kept accurate');
eq(afterFirst.best.impact, 300, 'best impact is kept');
eq(career.stats().distance, 120, 'distance is added to totals');
eq(career.stats().bill, 500, 'hospital bill is added to totals');
eq(career.stats().props, 7, 'props hit is added to totals');
eq(career.stats().npc, 2, 'people hit is added to totals');
eq(career.stats().animals, 3, 'animals hit is added to totals');

const raw1 = JSON.parse(store.get('ouch.career.v1'));
eq(Object.keys(raw1).sort().join(','), 'bests,levels,totals,v', 'the save format keeps only v, totals, bests and levels');
ok(!('pendingRecord' in raw1) && !('pending' in raw1) && !('newRecord' in raw1), 'the count-up flag is never written to the save');

const relaunched = createCareer({ storage: store });
eq(relaunched.stats().launches, 1, 'the completed run survives a relaunch');
eq(relaunched.stats().best.score, 1500, 'the best score survives a relaunch');
eq(relaunched.takeNewRecord(), null, 'a relaunch never replays a count-up');

/* equal or lower launches do not create a record or extra count-up */
career.record({ ...run1, distance: 80, bill: 100, propsHit: 3, impacts: 2 }, { level: 'downtown' });
eq(career.takeNewRecord(), null, 'an equal score is not a new record');
career.record({ score: 400, distance: 20, bill: 50, propsHit: 1, impacts: 1 }, { level: 'downtown' });
eq(career.takeNewRecord(), null, 'a lower score is not a new record');
eq(career.stats().launches, 3, 'two more finished launches add exactly twice');
eq(career.stats().distance, 220, 'distance sums every launch');
eq(career.stats().bill, 650, 'hospital bill sums every launch');
eq(career.stats().props, 11, 'category totals sum every launch');
eq(career.stats().impacts, 8, 'impacts sum every launch');
eq(career.stats().best.score, 1500, 'a lower score never replaces the best');
eq(career.stats().best.combo, 2.5, 'a lower launch never replaces a best');

/* a real new record counts from the previous best to the new one */
career.record({ score: 2500, distance: 400, bill: 900, propsHit: 12, impacts: 9, topSpeed: 21.25, airTime: 4.5, bestCombo: 3.5, bestImpact: 650 }, { level: 'waterpark' });
const nextPending = career.takeNewRecord();
ok(!!nextPending, 'a strictly higher score is a new record');
eq(nextPending.from, 1500, 'the next count-up starts at the previous best');
eq(nextPending.to, 2500, 'the next count-up ends at the new best');
eq(career.stats().launches, 4, 'the new-record launch still counts once');
eq(career.stats().best.score, 2500, 'the new best is stored');
eq(career.stats().best.dist, 400, 'the longest flight is kept as a best');
eq(career.stats().best.speed, 21.25, 'the top speed is kept as a best');
eq(career.stats().best.air, 4.5, 'the longest airtime is kept as a best');
eq(career.stats().launchesOn.waterpark, 1, 'the level launch count is kept');

/* two new records before opening Stats still yield one count-up, from the last best */
career.record({ score: 3000 }, { level: 'themepark' });
career.record({ score: 4200 }, { level: 'themepark' });
const latestPending = career.takeNewRecord();
eq(latestPending.from, 3000, 'the waiting count-up starts at the previous best');
eq(latestPending.to, 4200, 'the waiting count-up ends at the latest best');
eq(career.takeNewRecord(), null, 'the waiting count-up is consumed once');

/* large numbers stay exact in the ledger */
const bigStore = memory();
const big = createCareer({ storage: bigStore });
const bigRun = {
  score: 9876543210, distance: 123456789, bill: 987654321, impacts: 987654321,
  propsHit: 123456789, npcRun: 9876543, animalRun: 123456, vehRun: 234567,
  boardRun: 87654, heliRun: 98765, bestCombo: 8, bestImpact: 987654321,
  topSpeed: 123.4, airTime: 99.9, destroyed: 9876543,
};
big.record(bigRun, { level: 'downtown' });
const bigStats = big.stats();
eq(bigStats.best.score, 9876543210, 'a large best score is kept exact');
eq(bigStats.distance, 123456789, 'a large distance total is kept exact');
eq(bigStats.bill, 987654321, 'a large hospital bill is kept exact');
eq(bigStats.impacts, 987654321, 'a large impact count is kept exact');
eq(bigStats.vehicles, 234567, 'a large vehicle count is kept exact');
const bigPending = big.takeNewRecord();
eq(bigPending.to, 9876543210, 'a large new record counts up to the exact value');
eq(Object.keys(JSON.parse(bigStore.get('ouch.career.v1'))).sort().join(','), 'bests,levels,totals,v', 'large saves keep the same format');

/* reset clears any waiting count-up */
big.reset();
eq(big.takeNewRecord(), null, 'a reset clears a pending count-up');

/* ------------------------------------------------------ one credit per launch */
const endTurnAt = main.indexOf('function endTurn(reason)');
const guardAt = main.indexOf("if (game.state === 'over') return;", endTurnAt);
const recordAt = main.indexOf('career.record(launchSummary', endTurnAt);
const recordCalls = (main.match(/career\.record\(/g) || []).length;
eq(recordCalls, 1, 'main.js records a launch in exactly one place');
ok(endTurnAt >= 0 && guardAt > endTurnAt && recordAt > guardAt, 'the one record call sits after the already-over guard');
const resetAt = main.indexOf('function resetTurn(');
const resetEnd = main.indexOf('\n}', resetAt);
ok(resetAt >= 0 && !main.slice(resetAt, resetEnd).includes('career.record'), 'restarting a turn does not record a launch');
const restartAt = main.indexOf('function restartLevel()');
const restartEnd = main.indexOf('\n}', restartAt);
ok(restartAt >= 0 && !main.slice(restartAt, restartEnd).includes('career.record'), 'restarting a level does not record a launch');
const replayAt = main.indexOf('function openReplay()');
const replayEnd = main.indexOf('\n}', replayAt);
ok(replayAt >= 0 && !main.slice(replayAt, replayEnd).includes('career.record'), 'replaying a run does not record a launch');
ok(renderFn.length > 0 && !renderFn.includes('career.record'), 'opening or reopening Stats never records a launch');

/* ------------------------------------------------------------- access rules */
const emptyWallet = createWallet({ storage: memory() });
const lockedAccess = createLevelAccess({ wallet: emptyWallet, storage: memory(), tests: [] });
eq(lockedAccess.canPlay('downtown'), true, 'Urban Jungle stays free and playable');
eq(lockedAccess.canPlay('waterpark'), false, 'Splash World respects the locked access rule');
eq(lockedAccess.canPlay('themepark'), false, 'Theme Park respects the locked access rule');

if (failures === 0) {
  console.log('Phase 23 career highlights: PASS');
} else {
  console.log(`Phase 23 career highlights: ${failures} failure(s)`);
  process.exitCode = 1;
}
