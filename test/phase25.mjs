// Phase 25 — Challenge teaching: one-line copy, compact daily reward states,
// a current-build example for every legendary objective, lazy posters and a
// single read-only example player, plus mission state and daily changeover.
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  SPECIALS,
  PARK_SPECIALS,
  THEME_SPECIALS,
  LEVEL_NAMES,
  createMissions,
  dailyFor,
  dayKey,
} from '../src/missions.js';
import { DAILY_BONUS } from '../src/economy.js';
import { createWallet } from '../src/wallet.js';
import {
  LEGEND_DEMOS,
  allLegendDemos,
  demoFor,
  demosForLevel,
  LEGEND_DEMO_DURATION,
} from '../src/legendDemos.js';

let failures = 0;
let checks = 0;
const ok = (cond, msg) => {
  checks += 1;
  if (!cond) {
    failures += 1;
    console.log('  FAIL:', msg);
  } else {
    console.log('  ok:', msg);
  }
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/menu.js');
const css = read('style.css');
const demosSrc = read('src/legendDemos.js');
const section = (src, start, end) => {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? src.slice(a) : src.slice(a, b);
};
const publicFile = (src) => new URL(`../public${src}`, import.meta.url);

/* --------------------------------------------------------- copy and structure */
{
  const quests = section(menu, '<section class="screen quests-screen"', '<section class="screen launch-screen"');
  const subs = quests.match(/<p class="quests-sub">[\s\S]*?<\/p>/g) || [];
  ok(subs.length === 1, 'the quests screen has one explanatory line, not repeated paragraphs');
  ok(subs[0] && /free-play launches count/i.test(subs[0]) && /Challenge Arena runs do not/i.test(subs[0]),
    'the one line states which runs count');
  ok(!quests.includes('mission-note'), 'the repeated mission-note paragraph is removed');
  ok(!/Free-play launches only/.test(quests), 'old repeated free-play paragraph is gone');
  ok(quests.includes('<b id="legend-hero-count"></b>'), 'legendary progress count starts empty in the template and comes from data');
  ok(!quests.includes('0 / 36'), 'the old hard-coded 36 count is gone from the template');
  ok(quests.includes('id="daily-bonus"') && quests.includes('id="daily-list"'), 'daily bonus and daily list remain');
  ok(quests.includes('id="legends-list"'), 'legendary list remains');
  ok(quests.includes('data-go="challenges" data-return="quests"'), 'Challenge Arena stays a separate destination from the board');

  const card = section(menu, 'function missionReward(c)', 'function renderSweep(data)');
  ok(card.includes('data-state="awarded"') && card.includes('data-state="complete"') && card.includes('data-state="open"'),
    'one compact reward state covers awarded, complete and open');
  ok(card.includes('mission-progress') && card.includes('mission-text') && card.includes('mission-bar'),
    'each row keeps action/target text, progress bar and progress text');
  ok(card.includes('missionReward(c)') && card.includes('const pay = missionReward(c)'),
    'daily and legendary rows share the same reward renderer');
  ok(card.includes('mission-card') === false && card.includes('data-mission="${c.id}"'),
    'challenge cards keep their stable mission ids');
  ok(menu.includes('data.source-visit') === false && /renderLegends\(\)[\s\S]*?missions\.specials\(\)/.test(menu),
    'the legendary list is derived from the live missions data');
  ok(/const data = missions\.specials\(\);/.test(section(menu, 'function renderLegends()', '/* ----------------------------------------------------------- challenges */')),
    'renderLegends reads the live legendary data');
  ok(card.includes('const demo = demoFor(c.id)') && card.includes('legendDemoButton(c, demo)'),
    'every legendary card asks the data-backed demo catalogue for its example');

  const sweep = section(menu, 'function renderSweep(data)', 'function renderDaily()');
  ok(sweep.includes('bonus.label') && sweep.includes('formatBucks(bonus.amount)') && sweep.includes('AWARDED'),
    'the daily completion bonus stays clear and pays its amount');
  ok(menu.includes('data.challenges.map((c) => missionCard(c, \'legend\', data.level))'),
    'the legendary shelf renders one card per actual objective from data');
  ok(menu.includes('heroCount.textContent = `${data.done} / ${data.total}`'),
    'the legendary progress count is written from the live data');
}

/* ------------------------------------------------- legendary demo coverage */
{
  const levels = [
    ['downtown', SPECIALS],
    ['waterpark', PARK_SPECIALS],
    ['themepark', THEME_SPECIALS],
  ];
  const total = SPECIALS.length + PARK_SPECIALS.length + THEME_SPECIALS.length;
  const all = allLegendDemos();
  ok(total === 83, `all three shelves hold 83 actual legendary objectives (${total})`);
  ok(all.length === total, `the demo catalogue has one record per actual objective (${all.length}/${total})`);
  ok(new Set(all.map((d) => d.id)).size === total, 'every demo id is unique');
  ok(Object.keys(LEGEND_DEMOS).length === total, 'the keyed demo catalogue covers every objective');

  for (const [level, defs] of levels) {
    const demos = demosForLevel(level);
    ok(demos.length === defs.length, `${level}: demo count matches live definitions (${demos.length}/${defs.length})`);
    ok(demos.every((d, i) => d.id === defs[i].id), `${level}: demo order matches the live shelf order`);
    ok(demos.every((d) => d.level === level && d.levelName === LEVEL_NAMES[level]), `${level}: demos carry the live level name`);
    for (const d of demos) {
      const def = defs.find((x) => x.id === d.id);
      ok(!!def, `${d.id}: exists in live definitions`);
      ok(d.objective === def.text && d.reward === def.reward && d.goal === def.goal && d.metric === def.metric,
        `${d.id}: objective, reward, goal and metric match the live definition`);
      ok(!!d.instruction && d.instruction.length > 12, `${d.id}: has a short instruction`);
      ok(d.verified === true, `${d.id}: media is verified current-build`);
      ok(!!d.poster && existsSync(publicFile(d.poster)) && statSync(publicFile(d.poster)).size > 1000,
        `${d.id}: poster exists (${d.poster})`);
      ok(Array.isArray(d.frames) && d.frames.length >= 1, `${d.id}: has at least one example frame`);
      for (const f of d.frames) {
        ok(existsSync(publicFile(f.src)) && statSync(publicFile(f.src)).size > 1000, `${d.id}: frame exists (${f.src})`);
        ok(typeof f.label === 'string' && f.label.length > 4, `${d.id}: frame has a readable label`);
      }
    }
  }

  const frames = all.filter((d) => d.kind === 'frames');
  const stills = all.filter((d) => d.kind === 'still');
  ok(frames.length === 3, `three live examples use captured frame sequences (${frames.length})`);
  ok(stills.length === total - 3, `the remaining ${total - 3} objectives use verified stills with instructions (${stills.length})`);
  ok(frames.every((d) => d.frames.length === 3 && d.frames.map((f) => f.stage).join(',') === 'setup,contact,success'),
    'each captured example is a setup → contact → success sequence');
  ok(frames.every((d) => d.durationMs >= 2000 && d.durationMs <= 3000 && d.durationMs === LEGEND_DEMO_DURATION),
    'each captured sequence lasts two to three seconds');
  ok(frames.every((d) => d.proof && d.proof.impactLogDestroyed === 1 || d.proof.launchSummaryDistance === 41),
    'captured examples carry proof of the matching scoring event');
  const frameIds = frames.map((d) => d.id).sort().join(',');
  ok(frameIds === 'first-blood,frequent-flyer,street-sweeper', `the three captured examples are from the live street shelf (${frameIds})`);
  ok(frames.every((d) => SPECIALS.some((s) => s.id === d.id)), 'every captured example is selected from the live list');
  ok(frames.some((d) => !d.accumulated) && frames.some((d) => d.accumulated),
    'the three examples include a single action and an accumulated goal');
  ok(demoFor('first-blood').accumulated === false && demoFor('first-blood').proof.missionAfter.done === true,
    'FIRST BLOOD is the single-action example and its recorded event completes it');
  ok(demoFor('street-sweeper').accumulated === true && demoFor('street-sweeper').counter === '1 / 100'
    && /\+1 prop/.test(demoFor('street-sweeper').contribution),
    'STREET SWEEPER shows one prop contribution and the running 1 / 100 counter');
  ok(demoFor('frequent-flyer').accumulated === true && demoFor('frequent-flyer').counter === '41 / 1,000 m'
    && /\+\d+ m/.test(demoFor('frequent-flyer').contribution),
    'FREQUENT FLYER shows one launch contribution and the running 41 / 1,000 m counter');
  ok(stills.every((d) => d.media === 'verified-still' && d.poster.startsWith('/reel/')),
    'every still fallback is a verified current-build reel still');
  ok(stills.every((d) => d.instruction.includes(d.levelName)), 'every still instruction names its park or street');
  const cumulative = all.filter((d) => d.mode === 'sum' && d.goal > 1);
  ok(cumulative.every((d) => d.accumulated && d.contribution && d.counter && d.counterNote),
    `every cumulative goal shows a contribution and running counter (${cumulative.length})`);
  ok(all.filter((d) => d.mode === 'max' || d.goal === 1).every((d) => d.accumulated === false),
    'single-launch and one-off goals are not presented as cumulative');
  const demoCode = demosSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok(!/createMissions|recordLaunch|wallet\.|\.grant\(|\.note\(/.test(demoCode), 'the demo data module imports no mission or wallet mutation');
}

/* ------------------------------------------------- player source contracts */
{
  const player = section(menu, 'let legendPosterWatch = null;', 'function renderLegends()');
  ok(player.length > 1000, 'the legendary example player exists');
  const playerCode = player.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok(!/missions\.|wallet\.|recordLaunch|\.grant\(|\.note\(/.test(playerCode),
    'the example player never calls missions or wallet: it cannot submit scores, progress or currency');
  ok(player.includes('IntersectionObserver') && player.includes('rootMargin: \'0px\''),
    'posters are loaded only when their card intersects the viewport');
  ok(player.includes('data-src') || menu.includes('data-src="${demo.poster}"'),
    'poster markup carries data-src instead of an eager src');
  ok(menu.includes('legend-poster-img" alt="" decoding="async" data-src="${demo.poster}" hidden'),
    'legendary poster images start hidden with no src until visible');
  ok(player.includes('if (activeLegendDemo) closeLegendDemo({ restoreFocus: false })'),
    'opening another example closes the previous one: one active clip only');
  ok(player.includes('prefers-reduced-motion: reduce') && player.includes('saveData') && player.includes('effectiveType'),
    'the player respects reduced motion and reduced data');
  ok(player.includes('REDUCED MOTION · STILL SHOWN') && player.includes('DATA SAVER · STILL SHOWN'),
    'reduced motion and data saver show a still with the same instruction');
  ok(player.includes('clearTimeout') && player.includes('removeAttribute(\'src\')') && player.includes('stage.innerHTML = \'\''),
    'leaving clears the timer and releases the image/video decoder source');
  ok(player.includes('video.pause()') && player.includes('video.load()'),
    'any active video is paused and released on cleanup');
  ok(menu.includes("document.addEventListener('visibilitychange'") && menu.includes("stopLegendPlayback('hidden')"),
    'playback stops when the page becomes hidden');
  ok(/if \(name !== 'quests'\) \{\s*closeLegendDemo\(\{ restoreFocus: false \}\);/.test(menu),
    'leaving the quests screen closes and releases the example player');
  ok(menu.includes('legend-demo-modal') && menu.includes('aria-modal="true"') && menu.includes('id="legend-demo-replay"'),
    'the single modal player has dialog semantics and a replay control');
  ok(css.includes('.legend-demo-modal {\n  pointer-events: auto;'), 'the example modal receives taps');
  ok(css.includes('PHASE 25 · CHALLENGE DEMOS'), 'the Phase 25 style block is present');
  ok(/@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.legend-demo/.test(css),
    'the legend cards suppress motion when reduced motion is requested');
  ok(!menu.includes('watchLegendStages') && !menu.includes('legendStage('),
    'the old looping stage watcher is no longer run by the menu');
}

/* ------------------------------------------------- challenge state coverage */
const memory = () => {
  const map = new Map();
  return { get: (k) => (map.has(k) ? map.get(k) : null), set: (k, v) => map.set(k, v), dump: () => map };
};
const at = (y, m, d, h = 12) => () => new Date(y, m - 1, d, h);
function setup(clock) {
  const store = memory();
  const bank = memory();
  const wallet = createWallet({ storage: bank, now: () => clock().getTime() });
  return { store, bank, wallet, missions: createMissions({ storage: store, now: clock, wallet }) };
}

{
  // Unstarted
  let when = new Date(2026, 11, 21, 12);
  const clock = () => when;
  const game = setup(clock);
  const freshDaily = game.missions.daily();
  const freshLegends = game.missions.specials();
  ok(freshDaily.challenges.length === 3, 'unstarted: exactly three daily objectives');
  ok(freshDaily.challenges.every((c) => c.value === 0 && c.fraction === 0 && !c.done && !c.awarded),
    'unstarted: every daily is open at zero progress');
  ok(freshDaily.challenges.every((c) => c.reward > 0 && c.valueText && c.text), 'unstarted: every row has target, progress and reward amount');
  ok(!freshDaily.bonus.done && freshDaily.bonus.amount === DAILY_BONUS, 'unstarted: the completion bonus is open and clear');
  ok(freshLegends.challenges.length === 36 && freshLegends.done === 0,
    'unstarted: the legendary shelf is the live 36-objective list, all open');
  ok(freshLegends.challenges.every((c) => !c.done && !c.awarded), 'unstarted: no legendary reward is marked awarded');

  // Partial + earned + completed in one real launch summary.
  const events = game.missions.recordLaunch({ destroyed: 1, distance: 41, impacts: 14, bill: 64130 });
  const after = game.missions.specials();
  const fire = after.challenges.find((c) => c.id === 'first-blood');
  const sweep = after.challenges.find((c) => c.id === 'street-sweeper');
  const fly = after.challenges.find((c) => c.id === 'frequent-flyer');
  ok(fire.done && fire.awarded && fire.value === 1 && fire.valueText === '1 / 1',
    'earned: FIRST BLOOD is complete and awarded from the recorded launch');
  ok(sweep.value === 1 && sweep.valueText === '1 / 100' && !sweep.done && sweep.fraction > 0 && sweep.fraction < 1,
    'partial: STREET SWEEPER reads 1 / 100 with a partial bar and stays open');
  ok(fly.value === 41 && fly.valueText === '41 m / 1,000 m' && !fly.done,
    'partial: FREQUENT FLYER reads 41 m / 1,000 m and stays open');
  ok(game.wallet.hasClaim('legend:first-blood'), 'earned: FIRST BLOOD paid through the existing claim ledger');
  ok(!game.wallet.hasClaim('legend:street-sweeper') && !game.wallet.hasClaim('legend:frequent-flyer'),
    'partial: no reward is paid before the goal is reached');
  ok(events.some((c) => c.id === 'first-blood' && c.amount === fire.reward), 'earned: the completion event carries the exact reward');

  // Completed cumulative legendary.
  const streetDone = game.missions.recordLaunch({ destroyed: 99 });
  const sweepDone = game.missions.specials().challenges.find((c) => c.id === 'street-sweeper');
  ok(sweepDone.done && sweepDone.awarded && sweepDone.value === 100 && sweepDone.valueText === '100 / 100',
    'completed: STREET SWEEPER completes at 100 / 100 and awards');
  ok(game.wallet.hasClaim('legend:street-sweeper'), 'completed: cumulative legendary pays once through the claim ledger');
  ok(streetDone.some((c) => c.id === 'street-sweeper'), 'completed: completion event is reported once');
  const again = game.missions.recordLaunch({ destroyed: 99 });
  ok(!again.some((c) => c.id === 'street-sweeper') && game.missions.specials().challenges.find((c) => c.id === 'street-sweeper').value === 100,
    'completed: replaying cannot advance or pay again');
  const flyDone = game.missions.recordLaunch({ distance: 1000 });
  ok(flyDone.some((c) => c.id === 'frequent-flyer'), 'completed: FREQUENT FLYER completes when its counter reaches 1,000 m');

  // Daily changeover on a fresh store.
  const d1 = dailyFor(dayKey(clock()), 'downtown');
  const day1Ids = d1.map((c) => c.id);
  for (const def of d1) {
    if (def.mode === 'sum') game.missions.note(def.metric, def.goal);
    else game.missions.recordLaunch({ [def.metric]: def.goal });
  }
  const finishDay = game.missions.daily();
  ok(finishDay.done === 3 && finishDay.challenges.every((c) => c.done && c.awarded && game.wallet.hasClaim(`daily:${finishDay.date}:${c.id}`)),
    'daily complete: all three daily objectives complete and award');
  ok(finishDay.bonus.done, 'daily complete: the all-three completion bonus is awarded');
  ok(game.wallet.hasClaim(`daily-bonus:${finishDay.date}`), 'daily complete: sweep bonus uses its once-per-day claim id');
  const bankBefore = game.wallet.balance();
  const legendBefore = game.missions.specials();
  const progressBefore = JSON.stringify(legendBefore.challenges.map((c) => [c.id, c.value, c.done]));
  const oldDailyIds = dailyFor('2026-12-21', 'downtown').map((c) => c.id).join(',');

  when = new Date(2026, 11, 22, 1);
  const nextDay = game.missions.daily();
  ok(nextDay.date === '2026-12-22' && dayKey(clock()) === '2026-12-22', 'changeover: the daily date rolls to the next local day');
  ok(nextDay.challenges.length === 3 && nextDay.challenges.every((c) => !c.done && c.value === 0 && c.fraction === 0),
    'changeover: the new day starts with three open daily objectives');
  ok(!nextDay.bonus.done && nextDay.done === 0, 'changeover: the completion bonus resets for the new day');
  ok(game.missions.specials().level === legendBefore.level
    && game.missions.specials().total === legendBefore.total
    && JSON.stringify(game.missions.specials().challenges.map((c) => [c.id, c.value, c.done])) === progressBefore,
    'changeover: legendary ids, progress and goals are preserved across midnight');
  ok(game.wallet.balance() === bankBefore, 'changeover: the player balance is preserved');
  ok([...game.bank.dump().values()].map(String).join(' ').includes('2026-12-21'), 'changeover: the previous day\'s rewards remain in the claim ledger');
  ok([...game.bank.dump().values()].some((v) => String(v).includes(oldDailyIds.split(',')[0])),
    'changeover: the previous day\'s daily claim ids are retained');
  ok(dailyFor(dayKey(clock()), 'downtown').map((c) => c.id).join(',') === dailyFor('2026-12-22', 'downtown').map((c) => c.id).join(','),
    'changeover: the new day uses the deterministic live rotation');
  ok(nextDay.challenges.every((c) => c.reward > 0 && c.valueText), 'changeover: new rows still show target, progress and reward amount');
}

console.log(`\nPhase 25: ${checks - failures}/${checks} checks passed`);
if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
