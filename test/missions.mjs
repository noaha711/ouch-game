// Daily & Legendary Challenges: definitions, deterministic rotation, progress,
// Ouch Bucks payouts, the daily sweep, persistence and the midnight reset.
import {
  DAILY_POOL,
  DAILY_DIFFICULTY,
  DIFFICULTY,
  LEVEL_NAMES,
  PARK_DAILY_POOL,
  PARK_SPECIALS,
  SPECIALS,
  THEME_DAILY_POOL,
  THEME_SPECIALS,
  createMissions,
  dailyFor,
  dayKey,
} from '../src/missions.js';
import { readFileSync } from 'node:fs';
import { DAILY_BONUS, DAILY_REWARDS, SPECIAL_REWARDS } from '../src/economy.js';
import { createWallet } from '../src/wallet.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const memory = () => {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
    dump: () => map,
  };
};

const at = (y, m, d, h = 12) => () => new Date(y, m - 1, d, h);
const sum = (events) => events.reduce((total, c) => total + (c.amount || 0), 0);
const dailyOnly = (events) => events.filter((c) => c.kind === 'DAILY' || c.kind === 'BONUS');

/** A challenge store and its wallet, sharing one clock and one wallet instance. */
function setup(clock) {
  const store = memory();
  const bank = memory();
  const wallet = createWallet({ storage: bank, now: () => clock().getTime() });
  return {
    store,
    bank,
    wallet,
    missions: createMissions({ storage: store, now: clock, wallet }),
  };
}

/** Complete a list of daily challenges, one launch each. */
function payDailies(game, defs) {
  const events = [];
  for (const def of defs) events.push(...game.missions.recordLaunch({ [def.metric]: def.goal }));
  return events;
}

/* ------------------------------------------------------------- definitions */

{
  ok(SPECIALS.length === 36, 'thirty-six street legendary challenges ship');
  ok(new Set(SPECIALS.map((c) => c.id)).size === 36, 'legendary ids are unique');
  // the second shelf: a launch measured on its own terms, not a bigger tally
  const oneShot = ['topSpeed', 'height', 'airTime', 'spins', 'wreckRun', 'mix', 'chainKinds', 'seqSky', 'vehRun', 'boardRun', 'uniqueProps'];
  const measured = new Set(SPECIALS.map((c) => c.metric));
  for (const metric of oneShot) ok(measured.has(metric), `the street shelf asks for ${metric}`);
  ok(SPECIALS.filter((c) => c.difficulty === 'legendary').length >= 6, 'the top tier has a real collection');
  const metrics = new Set();
  for (const c of SPECIALS) {
    ok(!!c.name && !!c.text, `${c.id}: has a title and an objective`);
    ok(c.goal > 0, `${c.id}: has a positive goal`);
    ok(c.mode === 'sum' || c.mode === 'max', `${c.id}: has a supported mode`);
    ok(!!DIFFICULTY[c.difficulty], `${c.id}: has a difficulty`);
    ok(!!c.label && c.label === DIFFICULTY[c.difficulty].label, `${c.id}: shows its difficulty`);
    ok(!c.text.includes('{goal}'), `${c.id}: the goal is written into the text`);
    ok(c.reward === SPECIAL_REWARDS[c.id] && c.reward > 0, `${c.id}: pays its configured reward`);
    metrics.add(c.metric);
  }
  ok(metrics.size >= 6, 'the legendary list spans several metrics');
  ok(SPECIALS[0].difficulty === 'common', 'the list starts easy');
  ok(SPECIALS[SPECIALS.length - 1].difficulty === 'legendary', 'the list ends legendary');
  ok(new Set(SPECIALS.map((c) => c.reward)).size >= 10, 'legendary rewards are not all identical');

  const band = (d) => SPECIALS.filter((c) => c.difficulty === d).map((c) => c.reward);
  const avg = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  ok(avg(band('legendary')) > avg(band('epic')), 'legendary pays more than extreme');
  ok(avg(band('epic')) > avg(band('rare')), 'extreme pays more than very hard');
  ok(avg(band('rare')) > avg(band('common')), 'very hard pays more than difficult');

  // the same bands as before the ten per cent trim: a reward must still sit
  // inside its tier once it has been scaled
  const BANDS = {
    common: [225, 450],
    rare: [565, 790],
    epic: [1015, 1350],
    legendary: [1690, 2250],
  };
  for (const c of SPECIALS) {
    const [low, high] = BANDS[c.difficulty];
    ok(c.reward >= low && c.reward <= high, `${c.id}: its reward sits inside the ${c.difficulty} band`);
  }

  ok(SPECIALS.find((c) => c.id === 'long-shot').goal === 85,
    'LONG SHOT asks for a distance a full-power launch can actually reach');
}

{
  ok(DAILY_POOL.length >= 6, 'the daily pool has room to rotate');
  const metrics = new Set(DAILY_POOL.map((c) => c.metric));
  ok(metrics.size === DAILY_POOL.length, 'every daily entry has its own metric');
  ok(new Set(DAILY_POOL.map((c) => c.id)).size === DAILY_POOL.length, 'daily ids are unique');
  for (const c of DAILY_POOL) {
    ok(c.goals.length === 3, `${c.id}: has an easy, a medium and a hard goal`);
    ok(c.goals.every((g) => g > 0), `${c.id}: goals are positive`);
    ok(c.goals[0] < c.goals[1] && c.goals[1] < c.goals[2], `${c.id}: goals climb with difficulty`);
  }
}

/* ---------------------------------------------------------------- rotation */

{
  const key = dayKey(new Date(2026, 11, 1, 9));
  ok(key === '2026-12-01', 'day keys are local calendar days');

  const a = dailyFor('2026-12-01');
  ok(a.length === 3, 'three daily challenges');
  ok(JSON.stringify(a) === JSON.stringify(dailyFor('2026-12-01')),
    'the same day always has the same set, in the same order');
  ok(new Set(a.map((c) => c.id)).size === 3, 'a day never repeats a challenge');
  ok(new Set(a.map((c) => c.metric)).size === 3, 'a day never asks for the same thing twice');
  ok(a.every((c) => c.goal > 0 && c.reward > 0), 'daily picks carry a goal and a reward');

  const tiers = a.map((c) => c.difficulty).sort();
  ok(JSON.stringify(tiers) === JSON.stringify(['easy', 'hard', 'medium']),
    'every day is one easy, one medium and one hard');
  for (const c of a) {
    ok(c.reward === DAILY_REWARDS[c.difficulty], `${c.id}: pays its difficulty's reward`);
    ok(c.label === DAILY_DIFFICULTY[c.difficulty].label, `${c.id}: shows its difficulty`);
    ok(c.goal === c.goals[['easy', 'medium', 'hard'].indexOf(c.difficulty)],
      `${c.id}: uses the goal for its difficulty`);
  }
  ok(a.reduce((total, c) => total + c.reward, 0) + DAILY_BONUS === 1350,
    'a full daily sweep is worth 1,350');

  const week = new Set();
  for (let d = 1; d <= 7; d += 1) week.add(dailyFor(`2026-12-0${d}`).map((c) => c.id).join('|'));
  ok(week.size > 1, 'the set rotates from day to day');
}

/* --------------------------------------------------------------- progress */

{
  const clock = at(2026, 12, 1);
  const game = setup(clock);
  const w = game.wallet;
  const paid = [];
  const run = (events) => { paid.push(...events); return events; };

  ok(game.missions.daily().challenges.length === 3, 'a fresh store has three daily challenges');
  ok(game.missions.daily().challenges.every((c) => !c.done && c.fraction === 0),
    'fresh dailies start empty');
  ok(game.missions.specials().done === 0, 'fresh legends start empty');
  ok(w.balance() === 0, 'a fresh player has no Ouch Bucks');

  const first = run(game.missions.recordLaunch({ destroyed: 1 }));
  const blood = first.find((c) => c.kind === 'LEGEND' && c.id === 'first-blood');
  ok(!!blood, 'breaking one prop unlocks FIRST BLOOD');
  ok(blood.amount === 225, 'and pays its 225 Ouch Bucks');
  const stored = game.missions.specials().challenges.find((c) => c.id === 'first-blood');
  ok(stored.done, 'the unlock is stored');
  ok(stored.awarded === true, 'and reads as paid');

  const again = run(game.missions.recordLaunch({ destroyed: 1 }));
  ok(!again.some((c) => c.id === 'first-blood'), 'a completed challenge cannot complete twice');
  ok(w.balance() === sum(paid), 'and cannot be farmed for a second payout');
  ok(game.missions.specials().challenges.find((c) => c.id === 'first-blood').value === 1,
    'a completed goal does not overrun');

  // max metrics keep the best launch, never the last one
  run(game.missions.recordLaunch({ bestCombo: 2 }));
  const mid = game.missions.specials().challenges.find((c) => c.id === 'combo-starter').value;
  run(game.missions.recordLaunch({ bestCombo: 1 }));
  const after = game.missions.specials().challenges.find((c) => c.id === 'combo-starter').value;
  ok(mid >= 2 && after === mid, 'personal-best metrics keep the best launch');

  // event metrics count the moment they happen
  const ads = run(game.missions.note('billboard', 10));
  const blocked = ads.find((c) => c.id === 'ad-blocked');
  ok(!!blocked, 'ten billboards unlock AD BLOCKED');
  ok(blocked.amount === 565, 'and pay 565');
  ok(w.balance() === sum(paid), 'every payout lands in the wallet, and only once');
  ok(game.missions.note('billboard', 5).length === 0, 'completed event challenges stay complete');

  // persisted: a second store and wallet on the same storage see the same things
  const reloaded = createMissions({
    storage: game.store,
    now: clock,
    wallet: createWallet({ storage: game.bank, now: () => clock().getTime() }),
  });
  ok(reloaded.specials().done === game.missions.specials().done,
    'legendary progress survives a reload');
  ok(reloaded.daily().date === game.missions.daily().date, 'the daily date survives a reload');
  ok(createWallet({ storage: game.bank }).balance() === w.balance(), 'the wallet survives a reload');
}

/* --------------------------------------- the second shelf: one launch at a time */

{
  const clock = at(2026, 12, 6);
  const game = setup(clock);
  const w = game.wallet;
  const find = (id) => game.missions.specials().challenges.find((c) => c.id === id);
  const done = (events, id) => events.some((c) => c.id === id);

  // a quiet launch completes none of the one-shot challenges
  const quiet = game.missions.recordLaunch({ destroyed: 0 });
  ok(!done(quiet, 'speed-demon') && !done(quiet, 'mix-master') && !done(quiet, 'sky-priority'),
    'a launch that did nothing completes no one-launch challenge');

  // the measured ones: one number, one launch
  const fast = game.missions.recordLaunch({ topSpeed: 31 });
  ok(done(fast, 'speed-demon'), '31 m/s in a launch unlocks SPEED DEMON');
  ok(find('speed-demon').awarded, 'and it pays once');
  ok(!done(game.missions.recordLaunch({ topSpeed: 31 }), 'speed-demon'), 'and never pays again');
  ok(find('speed-demon').value === 26, 'a completed goal reads its own goal, not the best ever');

  // a high bar stays open until it is actually reached
  ok(!done(game.missions.recordLaunch({ topSpeed: 30 }), 'terminal-velocity'),
    '30 m/s is short of 32');
  ok(done(game.missions.recordLaunch({ topSpeed: 32 }), 'terminal-velocity'),
    '32 m/s unlocks TERMINAL VELOCITY');

  // the compound ones: different kinds, and a sequence, in one launch
  ok(!done(game.missions.recordLaunch({ mix: 3 }), 'mix-master'), 'three kinds is short of four');
  ok(done(game.missions.recordLaunch({ mix: 4 }), 'mix-master'), 'four kinds in one launch unlocks MIX MASTER');
  ok(!done(game.missions.recordLaunch({ seqSky: 0 }), 'sky-priority'), 'no bystander, no sky priority');
  ok(done(game.missions.recordLaunch({ seqSky: 1 }), 'sky-priority'),
    'a bystander then the helicopter in one launch unlocks SKY PRIORITY');

  // every payout is a claim, so nothing repeats and the balance matches the tally
  const total = game.missions.specials().challenges.filter((c) => c.done).reduce((n, c) => n + c.reward, 0);
  ok(w.balance() === total, 'what the shelf says is earned is what the wallet holds');

  // the park's second shelf reads its own events
  game.missions.setLevel('waterpark');
  const parkDone = (events, id) => events.some((c) => c.id === id);
  const vents = game.missions.recordLaunch({ ventRun: 3, height: 24, spins: 13 });
  ok(parkDone(vents, 'park-updraft'), 'three vents in one launch unlocks UPDRAFT');
  ok(parkDone(vents, 'park-high-diver'), '24 m up unlocks HIGH DIVER');
  ok(parkDone(vents, 'park-flip'), '13 turns unlocks FLIP DIVER');
  ok(!parkDone(vents, 'park-demolition'), 'and nothing else came free with it');
}

/* --------------------------------------------------- daily payouts and sweep */

{
  const clock = at(2026, 12, 3);
  const game = setup(clock);
  const w = game.wallet;
  const defs = dailyFor(dayKey(clock()));

  const EXPECTED = { easy: 180, medium: 270, hard: 360 };
  for (const def of defs) {
    ok(def.reward === EXPECTED[def.difficulty],
      `a ${def.difficulty} challenge is worth ${EXPECTED[def.difficulty]}`);
  }

  const log = [];
  for (const def of defs) {
    const before = w.balance();
    const events = game.missions.recordLaunch({ [def.metric]: def.goal });
    const mine = events.find((c) => c.kind === 'DAILY' && c.id === def.id);
    ok(!!mine, `${def.id}: completing the challenge pays immediately`);
    ok(mine.amount === def.reward, `${def.id}: pays its difficulty reward`);
    ok(w.balance() - before === sum(events), `${def.id}: the balance moves by exactly what was paid`);
    log.push(...events);
  }

  const dailyEvents = log.filter((c) => c.kind === 'DAILY');
  ok(dailyEvents.length === 3, 'all three dailies paid');
  ok(sum(dailyEvents) === 810, 'the three dailies pay 810 between them');

  const bonus = log.filter((c) => c.kind === 'BONUS');
  ok(bonus.length === 1, 'the all-three sweep pays once');
  ok(bonus[0].amount === 540, 'the sweep pays 540');
  ok(sum(dailyOnly(log)) === 1350, 'a full sweep is worth 1,350 Ouch Bucks');
  ok(game.missions.daily().bonus.done, 'the sweep is marked awarded');
  ok(game.missions.daily().done === 3, 'the day reads complete');

  const before = w.balance();
  const replay = game.missions.recordLaunch({ destroyed: 50, distance: 500, score: 50000 });
  ok(dailyOnly(replay).length === 0, 'a finished day pays no daily or sweep money again');
  ok(w.balance() === before + sum(replay), 'the wallet only moves for what was actually paid');

  // opening the pages again is a read, never a payout
  const menuBefore = w.balance();
  game.missions.daily();
  game.missions.specials();
  game.missions.daily();
  ok(w.balance() === menuBefore, 'reopening the challenge pages pays nothing');

  // leaving and coming back: same saves, fresh store and wallet objects
  const restartWallet = createWallet({ storage: game.bank, now: () => clock().getTime() });
  const restarted = createMissions({ storage: game.store, now: clock, wallet: restartWallet });
  ok(restartWallet.balance() === w.balance(), 'the balance survives closing and reopening the game');
  ok(restarted.daily().bonus.done, 'the sweep still reads awarded after a restart');
  ok(restarted.daily().challenges.every((c) => c.done && c.awarded),
    'the finished day still reads complete and paid');

  const restartBefore = restartWallet.balance();
  const afterRestart = restarted.recordLaunch({ destroyed: 50, distance: 500, score: 50000 });
  ok(dailyOnly(afterRestart).length === 0, 'a restart cannot re-award the day or its sweep');
  ok(restartWallet.balance() === restartBefore + sum(afterRestart),
    'after a restart, only genuinely new rewards pay');
}

/* ------------------------------------------------------- order independence */

{
  const clock = at(2026, 12, 4);
  const game = setup(clock);
  const defs = [...dailyFor(dayKey(clock()))].reverse();

  const log = payDailies(game, defs);
  ok(log.filter((c) => c.kind === 'DAILY').length === 3, 'dailies can be completed in any order');
  const bonus = log.filter((c) => c.kind === 'BONUS');
  ok(bonus.length === 1, 'the sweep still pays once, whichever challenge lands last');
  ok(sum(dailyOnly(log)) === 1350, 'the reverse order is worth the same 1,350');

  const again = game.missions.recordLaunch({ [defs[0].metric]: defs[0].goal });
  ok(!again.some((c) => c.kind === 'BONUS'), 'the sweep does not pay a second time');
}

/* --------------------------------------------------- the sweep mid-launch */

{
  const clock = at(2026, 12, 5);
  const game = setup(clock);
  const [a, b, c] = dailyFor(dayKey(clock()));

  game.missions.recordLaunch({ [a.metric]: a.goal });
  game.missions.recordLaunch({ [b.metric]: b.goal });
  const before = game.wallet.balance();
  const last = c.mode === 'sum'
    ? game.missions.note(c.metric, c.goal)
    : game.missions.recordLaunch({ [c.metric]: c.goal });

  ok(last.some((e) => e.kind === 'BONUS'),
    'the sweep arrives the moment the third challenge is done, even mid-launch');
  ok(game.wallet.balance() - before === sum(last), 'and it is in the wallet straight away');
}

/* ------------------------------------------------------------ daily reset */

{
  let when = new Date(2026, 11, 6, 23);
  const clock = () => when;
  const game = setup(clock);
  const w = game.wallet;

  const day1 = payDailies(game, dailyFor(dayKey(clock())));
  ok(sum(dailyOnly(day1)) === 1350, 'day one is worth 1,350');
  ok(game.missions.daily().bonus.done, 'day one sweep awarded');
  const day1Total = sum(day1);

  when = new Date(2026, 11, 7, 1);
  const next = game.missions.daily();
  ok(next.date === '2026-12-07', 'the store rolls over at midnight');
  ok(next.challenges.every((c) => !c.done), 'the new day starts unfinished');
  ok(next.challenges.every((c) => c.fraction === 0), 'the new day starts at zero progress');
  ok(!next.bonus.done, 'the sweep is eligible again');

  const before = w.balance();
  const day2 = payDailies(game, next.challenges);
  ok(sum(dailyOnly(day2)) === 1350, 'the new day pays its own 1,350, including a fresh sweep');
  ok(w.balance() - before === sum(day2), 'the second day lands in the wallet');
  ok(w.balance() === day1Total + sum(day2), 'the first day is kept, the second is added');
  ok(game.missions.daily().bonus.done, 'the new sweep is awarded');
}

/* --------------------------------------------------------- no back-pay */

{
  const clock = at(2026, 12, 1);
  const store = memory();
  const bank = memory();
  const today = dayKey(clock());
  const defs = dailyFor(today);
  store.set('ouch.missions.v1', JSON.stringify({
    daily: {
      date: today,
      progress: Object.fromEntries(defs.map((d) => [d.id, d.goal])),
      done: Object.fromEntries(defs.map((d) => [d.id, true])),
    },
    legends: { progress: { 'first-blood': 1 }, done: { 'first-blood': true } },
  }));

  const w = createWallet({ storage: bank, now: () => clock().getTime() });
  const game = createMissions({ storage: store, now: clock, wallet: w });

  ok(game.specials().done === 1, 'progress saved before the wallet existed is kept');
  ok(game.specials().challenges[0].awarded === false,
    'a challenge finished before the wallet reads complete, not awarded');
  ok(game.daily().challenges.every((c) => c.awarded === false),
    'the finished day is not marked as paid either');
  ok(w.balance() === 0, 'nothing is back-paid for challenges completed before the wallet');
  ok(game.daily().done === 3, 'the finished day still reads complete');
  ok(game.daily().bonus.done, 'its sweep is marked settled rather than paid');

  game.recordLaunch({ destroyed: 1 });
  ok(w.balance() === 0, 'replaying a finished day pays nothing');
}

/* ---------------------------------------- permanent rewards, once for good */

{
  let when = new Date(2026, 11, 9, 12);
  const clock = () => when;
  const game = setup(clock);
  const paid = [];

  const first = game.missions.note('helicopter', 1);
  paid.push(...first);
  const stopper = first.find((c) => c.id === 'chopper-stopper');
  ok(!!stopper && stopper.kind === 'LEGEND', 'bringing down a helicopter completes CHOPPER STOPPER');
  ok(stopper.amount === 675, 'a very hard challenge pays its 675');
  ok(stopper.difficulty === 'rare' && stopper.label === 'VERY HARD', 'the payout carries its tier');

  const again = game.missions.note('helicopter', 1);
  paid.push(...again);
  ok(!again.some((c) => c.kind === 'LEGEND'), 'a completed permanent challenge cannot pay again');
  ok(game.wallet.balance() === sum(paid), 'the balance holds exactly what was paid');

  const reloadedWallet = createWallet({ storage: game.bank, now: () => clock().getTime() });
  const restarted = createMissions({ storage: game.store, now: clock, wallet: reloadedWallet });
  const stored = restarted.specials().challenges.find((c) => c.id === 'chopper-stopper');
  ok(stored.done, 'permanent completion survives a restart');
  ok(stored.awarded, 'and still reads as paid');
  ok(reloadedWallet.balance() === game.wallet.balance(), 'the balance survives a restart');

  const reopen = restarted.note('helicopter', 1);
  ok(!reopen.some((c) => c.kind === 'LEGEND'), 'replaying after a restart pays nothing');
  ok(reloadedWallet.balance() === game.wallet.balance(), 'and cannot move the balance');

  const doneBefore = restarted.specials().done;
  when = new Date(2026, 11, 10, 12);
  ok(restarted.daily().date === '2026-12-10', 'the day rolls over');
  ok(restarted.specials().done === doneBefore, 'the daily reset leaves permanent completion alone');
  ok(restarted.specials().challenges.find((c) => c.id === 'chopper-stopper').awarded,
    'and the permanent reward still reads paid');
}

/* ------------------------------------ two open copies cannot clobber a save */

{
  const clock = at(2026, 12, 12);
  const store = memory();
  const bank = memory();
  const walletNow = () => clock().getTime();
  const m1 = createMissions({ storage: store, now: clock, wallet: createWallet({ storage: bank, now: walletNow }) });
  const m2 = createMissions({ storage: store, now: clock, wallet: createWallet({ storage: bank, now: walletNow }) });

  m1.recordLaunch({ destroyed: 1 });
  const second = m2.recordLaunch({ destroyed: 1 });

  ok(!second.some((c) => c.id === 'first-blood'), 'a second open copy does not pay FIRST BLOOD again');
  const fresh = createMissions({ storage: store, now: clock, wallet: createWallet({ storage: bank, now: walletNow }) });
  ok(fresh.specials().challenges.find((c) => c.id === 'first-blood').done,
    'and does not wipe the completion the other copy saved');
  ok(createWallet({ storage: bank }).balance() === 225, 'the balance stays at the single payout');
}

/* --------------------------------------------------------------- display */

{
  const game = setup(at(2026, 12, 8));
  for (const c of game.missions.specials().challenges) {
    ok(c.valueText.includes('/'), `${c.id}: shows progress / goal`);
    ok(c.fraction >= 0 && c.fraction <= 1, `${c.id}: progress bar stays in range`);
    ok(c.reward > 0 && !!c.label, `${c.id}: shows a reward and a difficulty`);
  }
  for (const c of game.missions.daily().challenges) {
    ok(c.text.length > 0 && !c.text.includes('{goal}'), `${c.id}: the daily text is written out`);
    ok(c.reward > 0, `${c.id}: the daily has a reward`);
  }
  ok(game.missions.daily().bonus.amount === DAILY_BONUS, 'the daily page can show the sweep reward');
}

/* ------------------------------------------------------- the water park */

{
  ok(PARK_SPECIALS.length === 27, 'twenty-seven park legendary challenges ship');
  ok(new Set(PARK_SPECIALS.map((c) => c.id)).size === PARK_SPECIALS.length,
    'park legendary ids are unique');
  ok(new Set([...SPECIALS, ...PARK_SPECIALS].map((c) => c.id)).size === SPECIALS.length + PARK_SPECIALS.length,
    'no challenge id is shared between the two maps');

  // the same bands as before the ten per cent trim: a reward must still sit
  // inside its tier once it has been scaled
  const BANDS = {
    common: [225, 450],
    rare: [565, 790],
    epic: [1015, 1350],
    legendary: [1690, 2250],
  };
  for (const c of PARK_SPECIALS) {
    ok(!!c.name && !!c.text && !c.text.includes('{goal}'), `${c.id}: reads out its goal`);
    ok(c.goal > 0, `${c.id}: has a positive goal`);
    ok(c.mode === 'sum' || c.mode === 'max', `${c.id}: has a supported mode`);
    ok(!!DIFFICULTY[c.difficulty] && c.label === DIFFICULTY[c.difficulty].label, `${c.id}: shows its difficulty`);
    ok(c.reward === SPECIAL_REWARDS[c.id] && c.reward > 0, `${c.id}: pays its configured reward`);
    const [low, high] = BANDS[c.difficulty];
    ok(c.reward >= low && c.reward <= high, `${c.id}: its reward sits inside the ${c.difficulty} band`);
  }
  ok(PARK_SPECIALS[0].difficulty === 'common', 'the park list starts easy');
  ok(PARK_SPECIALS[PARK_SPECIALS.length - 1].difficulty === 'legendary', 'and ends legendary');
  ok(new Set(PARK_SPECIALS.map((c) => c.reward)).size === PARK_SPECIALS.length,
    'no two park legendary rewards are identical');

  const parkMetrics = new Set(PARK_SPECIALS.map((c) => c.metric));
  for (const metric of ['vent', 'river', 'slide', 'bucket', 'bowl', 'pool', 'pad']) {
    ok(parkMetrics.has(metric), `the park list asks for ${metric}`);
  }
  for (const metric of ['topSpeed', 'height', 'airTime', 'spins', 'wreckRun', 'mix', 'ventRun', 'bucketRun', 'bowlRun', 'slideRun', 'riverRun', 'poolRun']) {
    ok(parkMetrics.has(metric), `the park's second shelf asks for ${metric}`);
  }

  ok(PARK_DAILY_POOL.length >= 10, 'the park daily pool has room to rotate');
  ok(new Set(PARK_DAILY_POOL.map((c) => c.metric)).size === PARK_DAILY_POOL.length,
    'every park daily entry has its own metric');
  ok(new Set(PARK_DAILY_POOL.map((c) => c.id)).size === PARK_DAILY_POOL.length,
    'park daily ids are unique');
  for (const c of PARK_DAILY_POOL) {
    ok(c.goals.length === 3, `${c.id}: has an easy, a medium and a hard goal`);
    ok(c.goals[0] < c.goals[1] && c.goals[1] < c.goals[2], `${c.id}: goals climb with difficulty`);
  }

  const key = '2026-12-03';
  const park = dailyFor(key, 'waterpark');
  ok(park.length === 3, 'the park has three dailies');
  ok(JSON.stringify(park) === JSON.stringify(dailyFor(key, 'waterpark')),
    'the park day is the same for everyone');
  ok(park.every((c) => PARK_DAILY_POOL.some((p) => p.id === c.id)),
    'every park daily comes from the park pool');
  ok(JSON.stringify(park.map((c) => c.difficulty).sort()) === JSON.stringify(['easy', 'hard', 'medium']),
    'the park day is one easy, one medium and one hard');
  ok(JSON.stringify(park.map((c) => c.id)) !== JSON.stringify(dailyFor(key).map((c) => c.id)),
    'the park does not replay the street set');
  ok(LEVEL_NAMES.waterpark === 'SPLASH WORLD', 'the park has a name for the challenge headers');
}

/* ------------------------------------ the two maps never pay for each other */

{
  const clock = at(2026, 12, 3);
  const game = setup(clock);
  ok(game.missions.level() === 'downtown', 'the store plays the street by default');

  const onStreet = game.missions.note('vent', 1);
  ok(onStreet.length === 0, 'a vent trip means nothing to the street');

  game.missions.setLevel('waterpark');
  ok(game.missions.level() === 'waterpark', 'the store follows the player onto the park');
  ok(game.missions.daily().name === 'SPLASH WORLD', 'the daily page reads as the park');
  ok(game.missions.specials().total === PARK_SPECIALS.length, 'the legends page is the park list');

  const before = game.wallet.balance();
  const events = [];
  for (let i = 0; i < 50; i += 1) events.push(...game.missions.note('vent', 1));

  const aired = events.find((c) => c.id === 'park-airmail');
  ok(!!aired && aired.kind === 'LEGEND', 'fifty air-lift trips unlock AIR MAIL');
  ok(aired.amount === 1170, 'and pay 1,170');
  ok(!events.some((c) => c.id === 'first-blood' || c.id === 'air-superiority'),
    'park events never advance a street challenge');

  game.missions.setLevel('downtown');
  ok(game.missions.specials().done === 0, 'the street legends are still untouched');
  ok(game.missions.daily().challenges.every((c) => !c.done), 'and so are the street dailies');
  ok(game.wallet.balance() === before + sum(events), 'only the park paid for the park work');

  const street = game.missions.note('helicopter', 1);
  ok(street.some((c) => c.id === 'chopper-stopper'), 'the street still pays its own challenges');

  const restarted = createMissions({
    storage: game.store,
    now: clock,
    wallet: createWallet({ storage: game.bank, now: () => clock().getTime() }),
  });
  ok(restarted.specials('waterpark').done === 1, 'park completion survives a restart');
  ok(restarted.specials('downtown').done === 1, 'street completion survives the same restart');
  ok(restarted.daily('waterpark').name === 'SPLASH WORLD', 'the park day is still its own');
  ok(restarted.daily('downtown').date === dayKey(clock()), 'the street day is still its own');

  const parkDailyPaid = restarted.note('vent', 1, 'waterpark').length === 0;
  ok(parkDailyPaid, 'a finished park challenge cannot be farmed from the street');
}

/* ----------------------------------------------- every metric has a source */

// The challenge store can only pay for a metric the game actually reports.
// A metric read from the end-of-launch summary has its key there; every other
// metric (the mid-run events) must have a live noteMission('<metric>') hook in
// main.js, or that challenge can never be completed.
{
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = src.indexOf('const launchSummary = {');
  const end = src.indexOf('\n  };', start);
  const block = start >= 0 && end > start ? src.slice(start, end) : '';
  const inSummary = new Set([...block.matchAll(/^ {4}([A-Za-z]+)\s*[,:]/gm)].map((m) => m[1]));
  const metrics = new Set(
    [...DAILY_POOL, ...PARK_DAILY_POOL, ...THEME_DAILY_POOL, ...SPECIALS, ...PARK_SPECIALS, ...THEME_SPECIALS]
      .map((c) => c.metric)
  );
  ok(inSummary.size >= 20, 'the launch summary was found in main.js');
  for (const metric of metrics) {
    if (inSummary.has(metric)) continue;
    ok(new RegExp(`noteMission\\('${metric}'`).test(src), `${metric}: a mid-run metric has a live hook`);
  }
}

if (failures === 0) {
  console.log('missions: all checks passed');
} else {
  console.log(`missions: ${failures} failure(s)`);
  process.exitCode = 1;
}
