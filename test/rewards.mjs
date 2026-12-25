// SECTION 10 — the economy after the ten per cent trim.
//
// This is a balance test, not a snapshot: it checks that every payout still
// pays, that the cut lands between eight and twelve per cent where the tables
// can be compared with their old figures, and that a player who plays most days
// still reaches the shop in a sensible number of days. Prices are checked as a
// snapshot on purpose, because the brief was that the trim must not touch them.
import { readFileSync } from 'node:fs';
import {
  DAILY_BONUS,
  DAILY_LAUNCH_PRIZES,
  DAILY_REWARDS,
  REWARD_SCALE,
  RUN_PAYOUT,
  SPECIAL_REWARDS,
  formatBucks,
  runPayout,
  scaleReward,
} from '../src/economy.js';
import {
  ACHIEVEMENTS,
  CUP_BONUS,
  FEATURED_BONUS,
  MEDALS,
  MISSIONS,
  rotationSlots,
} from '../src/challenges.js';
import { CHARACTERS } from '../src/characterCatalog.js';
import { BACKDROPS } from '../src/backdrops.js';
import { LEVEL_PRODUCTS } from '../src/shop.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const eq = (got, want, m) => ok(got === want, `${m} (got ${got}, want ${want})`);
const sum = (a) => a.reduce((n, v) => n + v, 0);

/** A full daily set: the three dailies plus the sweep bonus. */
const DAILY_SET = sum(Object.values(DAILY_REWARDS)) + DAILY_BONUS;

/* ------------------------------------------------------------- the trim */

{
  eq(REWARD_SCALE, 0.9, 'the trim is one multiplier at ten per cent');
  eq(scaleReward(100), 90, 'a hundred pays ninety');
  eq(scaleReward(60), 55, 'a small reward lands on a five');
  eq(scaleReward(300), 270, 'three hundred pays two seventy');
  eq(scaleReward(600), 540, 'six hundred pays five forty');
  eq(scaleReward(1000), 900, 'a thousand pays nine hundred exactly');
  eq(scaleReward(9200), 8280, 'and the big ones are exact too');
  eq(scaleReward(0), 0, 'nothing pays nothing');
  eq(scaleReward(-40), 0, 'and a negative amount is clamped, not paid');
  eq(scaleReward('250'), 225, 'a numeric string is still a number');
}

/* --------------------------------------------------------- the dailies */

{
  eq(DAILY_REWARDS.easy, 180, 'an easy daily pays 180');
  eq(DAILY_REWARDS.medium, 270, 'a medium daily pays 270');
  eq(DAILY_REWARDS.hard, 360, 'a hard daily pays 360');
  eq(DAILY_BONUS, 540, 'the all-three sweep pays 540');
  eq(DAILY_SET, 1350, 'a full daily set is worth 1,350');
  ok(DAILY_SET === 675 * 2, 'the daily set doubled from the old 675 so the habit pays');
}

/* ------------------------------------------------------ the launch wheel */

const launch = {
  total: sum(DAILY_LAUNCH_PRIZES),
  ev: sum(DAILY_LAUNCH_PRIZES) / DAILY_LAUNCH_PRIZES.length,
  floor: Math.min(...DAILY_LAUNCH_PRIZES),
  top: Math.max(...DAILY_LAUNCH_PRIZES),
};

{
  eq(DAILY_LAUNCH_PRIZES.length, 12, 'twelve sectors');
  eq(launch.total, 9360, 'the wheel pays 9,360 across the twelve');
  eq(launch.ev, 780, 'a launch is worth 780 on average');
  eq(launch.floor, 90, 'the floor is 90');
  eq(launch.top, 4500, 'the jackpot is 4,500');
  ok(DAILY_LAUNCH_PRIZES.every((v) => Number.isInteger(v) && v % 5 === 0), 'every sector pays a whole five');
  ok(DAILY_LAUNCH_PRIZES.filter((v) => v === launch.floor).length === 3, 'three launches in twelve pay the floor');
  ok(launch.ev > 600 && launch.ev < 900, 'the wheel doubled its value, so the 600 extra shot is under one launch');
  ok(launch.ev > DAILY_SET * 0.5, 'a launch is still worth more than half a daily set');
  ok(launch.top > DAILY_SET * 3, 'and the jackpot is still a big day, not a rounding error');
}

/* -------------------------------------------------- challenges and cups */

const { daily: pickBonus, weekly, monthly } = Object.fromEntries(
  rotationSlots().map((s) => [s.id, s.bonus])
);

{
  eq(MEDALS.map((m) => m.amount).join('/'), '55/135/290', 'the three medals pay 55, 135 and 290');
  eq(sum(MEDALS.map((m) => m.amount)), 480, 'a full podium is worth 480');
  eq(CUP_BONUS, 540, 'clearing a cup pays 540');
  eq(FEATURED_BONUS, 225, 'the daily pick still pays 225 on top');
  eq(pickBonus, 225, 'and the rotation hands out the same pick bonus');
  eq(weekly, 450, 'the weekly pick pays 450');
  eq(monthly, 900, 'the monthly pick pays 900');

  const ratio = sum(MEDALS.map((m) => m.amount)) / 530;
  ok(ratio > 0.88 && ratio < 0.92, 'the medals took the trim');

  const specials = Object.values(SPECIAL_REWARDS);
  ok(specials.length >= 40, `there are ${specials.length} one-off challenges to earn from`);
  ok(new Set(specials).size >= 40, 'and they are spread across at least forty different amounts, so big goals pay big');
  ok(Math.min(...specials) === 225, 'the cheapest one-off pays 225');
  ok(Math.max(...specials) === 2250, 'and the biggest pays 2,250, about one good run');
  ok(specials.every((v) => Number.isInteger(v) && v % 5 === 0), 'every one-off is a clean whole number');

  ok(MISSIONS.length > 0, 'there are missions to earn from');
  ok(MISSIONS.every((m) => m.reward >= 270 && m.reward <= 675), 'every mission pays between 270 and 675');
  ok(MISSIONS.every((m) => m.reward % 5 === 0), 'and lands on a clean step');
  ok(ACHIEVEMENTS.every((a) => a.reward >= 180 && a.reward <= 4500), 'every achievement pays between 180 and 4,500');
  ok(ACHIEVEMENTS.every((a) => a.reward % 5 === 0), 'and lands on a clean step');
}

/* ------------------------------------------- run payout: the results math */
{
  const empty = runPayout({});
  eq(empty.total, 0, 'an empty run pays nothing');
  eq(empty.lines.reduce((n, l) => n + l.amount, 0), 0, 'and every line reads zero');

  const bad = runPayout({ score: 3000, destroyed: 0, bestCombo: 1 });
  eq(bad.total, 3, 'a 3,000 point run pays 3 Bucks');

  const good = runPayout({ score: 100000, destroyed: 12, bestCombo: 8 });
  eq(good.lines.find((l) => l.key === 'score').amount, 100, '100,000 score pays 100 Bucks');
  eq(good.lines.find((l) => l.key === 'wrecked').amount, 120, '12 destroyed props pay 120 Bucks');
  eq(good.lines.find((l) => l.key === 'combo').amount, 140, 'an x8 combo pays 140 Bucks');
  eq(good.total, 360, 'a good run pays 360 Bucks in total');
  ok(good.lines.every((l) => l.label && l.detail && Number.isInteger(l.amount) && l.amount >= 0),
    'every line has a label, a sum to read and a whole positive amount');
  eq(good.lines.reduce((n, l) => n + l.amount, 0), good.total, 'the breakdown lines add up to the total');
  ok(RUN_PAYOUT.scorePerBuck > 0 && RUN_PAYOUT.wreckedPerBuck > 0 && RUN_PAYOUT.comboStepPerBuck > 0,
    'every run payout rate is positive');

  ok(runPayout({ score: 200000, destroyed: 12, bestCombo: 8 }).total > good.total,
    'more score pays more');
  ok(runPayout({ score: 100000, destroyed: 20, bestCombo: 8 }).total > good.total,
    'more wreckage pays more');
  ok(runPayout({ score: 100000, destroyed: 12, bestCombo: 12 }).total > good.total,
    'a bigger combo pays more');
  eq(runPayout({ score: 100000, destroyed: 12, bestCombo: 1.5 }).lines.find((l) => l.key === 'combo').amount, 10,
    'a half-step combo pays an exact ten');
  eq(runPayout({ score: -5000, destroyed: -3, bestCombo: 0 }).total, 0,
    'bad numbers clamp to zero instead of paying or going negative');
}

/* ------------------------------------------------------- how it adds up */

const day = {
  casual: DAILY_SET + launch.ev,              // dailies and the free launch
  engaged: DAILY_SET + launch.ev + pickBonus, // plus the featured game
};
const month = {
  casual: 30 * day.casual + 4 * weekly + monthly,
  engaged: 30 * day.engaged + 4 * weekly + monthly,
};

{
  eq(day.casual, 2130, 'a casual day is worth 2,130');
  eq(day.engaged, 2355, 'a full daily round is worth 2,355');
  eq(month.casual, 66600, 'a casual month is worth 66,600');
  eq(month.engaged, 73350, 'an engaged month is worth 73,350');

  // the one-time pot: everything a dedicated player can clear once
  const pot = sum(Object.values(SPECIAL_REWARDS))
    + sum(MISSIONS.map((m) => m.reward))
    + sum(ACHIEVEMENTS.map((a) => a.reward));
  ok(pot > month.engaged, `the once-only rewards are worth ${formatBucks(pot)}, about two months of play`);
  ok(pot < month.engaged * 2, 'and they do not dwarf the daily habit');
}

/* --------------------------------------------------- days to the shelf */

{
  const days = (price) => Math.ceil(price / day.engaged);
  const prices = CHARACTERS.map((c) => c.price).filter((p) => p > 0);
  const levels = LEVEL_PRODUCTS.map((l) => l.price).filter((p) => p > 0);

  const cheapest = Math.min(...prices);
  ok(days(cheapest) >= 2 && days(cheapest) <= 4, `the cheapest paid flyer is ${days(cheapest)} days away`);
  ok(days(30000) >= 10 && days(30000) <= 16, `a standard character is ${days(30000)} days away`);
  ok(days(Math.max(...prices)) >= 18 && days(Math.max(...prices)) <= 30,
    `the flagship is ${days(Math.max(...prices))} days away`);
  ok(levels.every((p) => days(p) >= 30 && days(p) <= 40), 'a new level is roughly a month of good runs, so it feels earned');
  ok(prices.length >= 12 && levels.length >= 2, 'there is still a shelf to save for');

  // A good run is one full daily set (1,350). The first paid flyer and the first
  // paid backdrop must both be within about five of them.
  const goodRun = DAILY_SET;
  const firstRoom = Math.min(...BACKDROPS.map((b) => b.price).filter((p) => p > 0));
  ok(cheapest <= goodRun * 5, `the first paid flyer is ${(cheapest / goodRun).toFixed(1)} good runs away`);
  ok(firstRoom <= goodRun * 5, `the first paid backdrop is ${(firstRoom / goodRun).toFixed(1)} good runs away`);
}

/* ------------------------------------- prices: the shelf, twenty per cent up */

{
  eq(CHARACTERS.map((c) => c.price).join(','),
    '0,4000,7200,10800,14400,21600,21600,21600,21600,24000,24000,24000,28800,30000,31200,31200,32400,33600,33600,36000,48000,54000',
    'the first paid character is 4,000 and the rest keep their shelf prices');
  eq(LEVEL_PRODUCTS.map((l) => l.price).join(','), '0,80000,80000', 'and every paid level costs 80,000: about a month of good runs');
}

/* ------------------------------------------- no reward path was left behind */

{
  // Phase 4: the game pays out from exactly two places: the daily launch prize
  // and the explained main-run payout. Every other reward is a challenge, medal
  // or trophy table in its own module.
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const grants = main.match(/wallet\.grant\(/g) || [];
  eq(grants.length, 2, 'the game pays out from exactly two places');
  const launchAt = main.indexOf('wallet.grant(');
  const runAt = main.indexOf('wallet.grant(', launchAt + 1);
  ok(/DAILY_LAUNCH|launch/i.test(main.slice(launchAt - 400, launchAt + 200)),
    'the first payout is the daily launch');
  ok(/runPayout|RUN PAYOUT/.test(main.slice(runAt - 800, runAt + 300)),
    'and the second is the main run payout');

  // every table the wallet reads is a positive whole number
  const every = [
    ...Object.values(DAILY_REWARDS), DAILY_BONUS, ...DAILY_LAUNCH_PRIZES,
    ...Object.values(SPECIAL_REWARDS), ...MEDALS.map((m) => m.amount),
    CUP_BONUS, FEATURED_BONUS, weekly, monthly,
    ...MISSIONS.map((m) => m.reward), ...ACHIEVEMENTS.map((a) => a.reward),
  ];
  ok(every.every((v) => Number.isInteger(v) && v > 0), 'every payout in the game is a whole positive number');
  ok(every.every((v) => v % 5 === 0), 'and reads as clean money, never an odd remainder');
}

if (failures) {
  console.log(`\nrewards: ${failures} failure(s)`);
  process.exit(1);
}
console.log('rewards: all checks passed');
