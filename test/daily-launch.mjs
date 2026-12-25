// OUCH! DAILY LAUNCH: the 24-hour window, its save slot and the prize table.
import {
  COOLDOWN_MS,
  MAX_ATTEMPTS,
  SECOND_SPIN_PRICE,
  THIRD_SPIN_PRICE,
  SECTORS,
  TOP_PRIZE,
  createDailyLaunch,
  formatCountdown,
  formatClock,
  statusText,
} from '../src/dailyLaunch.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const eq = (a, b, m) => ok(a === b, `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

const memory = () => {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
    dump: () => map,
  };
};

const HOUR = 60 * 60 * 1000;
const T0 = 1_767_000_000_000; // a fixed clock: nothing here depends on today

/* ----------------------------------------------------------------- the clock */

eq(COOLDOWN_MS, 86_400_000, 'the cooldown is 24 hours');
eq(formatCountdown(COOLDOWN_MS), '24H 00M', 'a full window reads as 24H 00M');
eq(formatCountdown(23 * HOUR + 41 * 60_000), '23H 41M', 'hours and minutes');
eq(formatCountdown(41 * 60_000 + 12_000), '41M 12S', 'minutes and seconds under an hour');
eq(formatCountdown(0), 'READY', 'a spent clock is ready');
eq(formatCountdown(-5000), 'READY', 'a clock behind zero is ready, never negative');
eq(formatCountdown(NaN), 'READY', 'garbage reads as ready rather than crashing');
eq(formatCountdown(59_001), '1M 00S', 'a rounding second never shows 60S');

/* ---------------------------------------------------------------- the wheel */

eq(SECTORS.length, 12, 'twelve sectors, one per prize');
eq(TOP_PRIZE, 4500, 'the top prize is the 4,500 jackpot');
ok(SECTORS.every((s) => Number.isInteger(s.value) && s.value > 0), 'every sector pays a whole positive amount');
ok(SECTORS.every((s) => s.value % 5 === 0), 'every prize is a round five so the payouts read cleanly');
ok(SECTORS.every((s) => /^#[0-9a-f]{6}$/i.test(s.color)), 'every sector has a painted colour');
ok(new Set(SECTORS.map((s) => s.color)).size === new Set(SECTORS.map((s) => s.value)).size, 'every rung of the ladder has its own colour');
ok(SECTORS.filter((s) => s.jackpot).length === 1, 'exactly one jackpot sector');
ok(SECTORS.filter((s) => s.jackpot)[0].value === TOP_PRIZE, 'and the jackpot is the top of the ladder');
ok(SECTORS.every((s) => s.jackpot === (s.value === TOP_PRIZE)), 'nothing but the top prize is dressed in gold');
ok(SECTORS.every((s, i) => s.value !== SECTORS[(i + 1) % SECTORS.length].value), 'no two neighbouring sectors pay the same');
// the distribution the brief settled on, counted off the table itself
const counts = {};
for (const s of SECTORS) counts[s.value] = (counts[s.value] || 0) + 1;
eq(counts[90], 3, 'three 90s');
eq(counts[180], 2, 'two 180s');
eq(counts[360], 2, 'two 360s');
eq(counts[630], 2, 'two 630s');
eq(counts[900], 1, 'one 900');
eq(counts[1350], 1, 'one 1,350');
eq(counts[4500], 1, 'one 4,500 jackpot');
eq(Object.keys(counts).length, 7, 'and no other rung hiding in the table');

/* ------------------------------------------------------------- the 24h gate */

const store = memory();
let now = T0;
const clock = createDailyLaunch({ storage: store, now: () => now });

ok(clock.state().ready, 'a fresh save has a launch waiting');
eq(clock.state().remaining, 0, 'a fresh save has nothing left to wait for');
eq(statusText(clock.state()), 'DAILY LAUNCH AVAILABLE!', 'the available line is exact');

const first = clock.consume();
ok(first.ok, 'the first launch is taken');
eq(first.window, `${T0}`, 'the window is stamped at the shot');
eq(clock.claimId(), `daily-launch:${T0}`, 'the wallet claim names the window');
ok(!clock.state().ready, 'the window is closed straight after the shot');
eq(clock.state().remaining, COOLDOWN_MS, 'a full day is now owed');
eq(statusText(clock.state()), 'NEXT FREE LAUNCH: 24:00:00', 'the cooling line is exact');

ok(!clock.consume().ok, 'a second launch in the same window is refused');
eq(clock.state().remaining, COOLDOWN_MS, 'the refused attempt did not restart the clock');

now = T0 + 23 * HOUR;
ok(!clock.canLaunch(), '23 hours later it is still cooling');
eq(statusText(clock.state()), 'NEXT FREE LAUNCH: 01:00:00', 'the countdown ticks down');

now = T0 + COOLDOWN_MS - 1000;
ok(!clock.canLaunch(), 'a second before the day is up it is still cooling');
eq(formatCountdown(clock.state().remaining), '0M 01S', 'the last second reads as a second');

now = T0 + COOLDOWN_MS;
ok(clock.canLaunch(), 'exactly 24 hours later the launch is back');
eq(statusText(clock.state()), 'DAILY LAUNCH AVAILABLE!', 'the card flips back to available');

const second = clock.consume();
ok(second.ok, 'the next daily can be taken');
eq(second.window, `${T0 + COOLDOWN_MS}`, 'the second window is stamped at its own moment');
ok(second.claimId !== first.claimId && second.window !== first.window, 'each launch gets its own claim');
ok(second.claimId !== '' && first.claimId !== '', 'claims are never empty');

/* ------------------------------------------------------- the clock on the card */

eq(formatClock(23 * HOUR + 59 * 60_000 + 59_000), '23:59:59', 'the card clock reads 23:59:59');
eq(formatClock(COOLDOWN_MS), '24:00:00', 'a full window is a day on the clock');
eq(formatClock(0), '00:00:00', 'a spent clock is nothing left');
eq(formatClock(-9000), '00:00:00', 'and never goes negative');
ok(/^\d{2}:\d{2}:\d{2}$/.test(formatClock(1)), 'every readout is the same width, so it does not jitter');

/* ---------------------------------------- nothing reopening a spent window */

const guardStore = memory();
let guardNow = T0;
const guarded = createDailyLaunch({ storage: guardStore, now: () => guardNow });
const spent = guarded.consume();
ok(spent.ok, 'a window is spent');
guardNow = T0 + COOLDOWN_MS + 1000;
ok(guarded.canLaunch(), 'the next day opens it');
// wind the clock back behind the launch that was already taken
guardNow = T0 - HOUR;
const behind = guarded.state();
ok(!behind.ready, 'winding the clock back does not reopen the window');
ok(behind.behind, 'and the state says the clock is behind the save');
// and once it catches up to the moment it was spent, waiting still applies
guardNow = T0 + 1000;
ok(!guarded.canLaunch(), 'catching up to the old time does not unlock it either');

/* ------------------------------------------------- reload keeps the window */

now = T0 + COOLDOWN_MS + HOUR;
const reopened = createDailyLaunch({ storage: store, now: () => now });
ok(!reopened.canLaunch(), 'a reload inside the window keeps the launch spent');
eq(reopened.claimId(), `daily-launch:${T0 + COOLDOWN_MS}`, 'the reopened save keeps the same claim id');

/* ------------------------------------------------ a miss hands the day back */

const missStore = memory();
let missNow = T0;
const missy = createDailyLaunch({ storage: missStore, now: () => missNow });
const shot = missy.consume();
ok(shot.ok && !missy.canLaunch(), 'a launch spends the day as soon as the sling is drawn');
const givenBack = missy.refund(shot.window);
ok(givenBack.ok, 'a shot that landed nowhere hands the window back');
ok(missy.canLaunch(), 'so the same day can be pulled again');
eq(missy.claimId(), '', 'and the refunded window has no claim attached to it');
missNow = T0 + 1000;
const again = missy.consume();
ok(again.ok && again.window !== shot.window, 'the retry is a new window, not the refunded one');
ok(!missy.refund(shot.window).ok, 'the old window cannot be refunded after a newer one is spent');
ok(!missy.canLaunch(), 'so the retry stands as the day actually used');

// a refund of something that was never spent is refused rather than inventing a shot
const fresh = createDailyLaunch({ storage: memory(), now: () => T0 });
ok(!fresh.refund('nonsense').ok, 'a stale refund is refused');

/* ------------------------------------------- a save that cannot be written */

const broken = {
  get: () => null,
  set: () => { throw new Error('quota'); },
};
let brokenNow = T0;
const unwritable = createDailyLaunch({ storage: broken, now: () => brokenNow });
const refused = unwritable.consume();
ok(!refused.ok, 'a launch that cannot be recorded is refused outright');
eq(refused.reason, 'unsaved', 'and says why');
ok(unwritable.canLaunch(), 'the launch is still waiting, not silently burnt');

/* ------------------------------------------------------ listeners and reuse */

const watchStore = memory();
let watchNow = T0;
const watched = createDailyLaunch({ storage: watchStore, now: () => watchNow });
let fired = 0;
const off = watched.subscribe(() => { fired += 1; });
watched.consume();
eq(fired, 1, 'taking a launch notifies the listener once');
off();
watchNow = T0 + COOLDOWN_MS;
watched.consume();
eq(fired, 1, 'an unsubscribed listener is not called again');
ok(watched.consume().reason === 'cooling', 'and the next attempt is refused as cooling');

/* a save written by a future version, or a hand-edited one, must not crash */
const junk = memory();
junk.set('ouch.launch.v1', '{"v":1,"lastAt":"soon","nextAt":null,"window":7}');
const fromJunk = createDailyLaunch({ storage: junk, now: () => T0 });
ok(fromJunk.canLaunch(), 'a corrupt save reads as a fresh, available launch');
ok(typeof fromJunk.claimId() === 'string', 'and still answers with a string claim id');

/* every countdown the menu can draw stays one line and fits the card */
for (let h = 0; h <= 24; h += 1) {
  const line = `NEXT LAUNCH IN: ${formatCountdown(h * HOUR)}`;
  ok(!line.includes('NaN') && line.length <= 26, `the countdown line stays short at ${h}h (${line})`);
}

/* ------------------------------------ the paid attempts: 500, then 1,000 */

eq(SECOND_SPIN_PRICE, 500, 'the second attempt costs 500 Ouch Bucks');
eq(THIRD_SPIN_PRICE, 1000, 'the third attempt costs 1,000 Ouch Bucks');
eq(MAX_ATTEMPTS, 3, 'a day holds three attempts, and no fourth');

const paidStore = memory();
let paidNow = T0;
const day = createDailyLaunch({ storage: paidStore, now: () => paidNow });
eq(day.paid().ready, false, 'nothing is for sale before the free shot is taken');
eq(day.offer(), null, 'and no offer is made yet');
eq(day.buyPaid().reason, 'free-first', 'the free launch goes first');

const freeShot = day.consume();
ok(freeShot.ok, 'the free shot opens the window');
const offer1 = day.offer();
ok(!!offer1, 'the second attempt is offered once the free one is taken');
eq(offer1.price, 500, 'at 500 Ouch Bucks');
eq(offer1.stage, 2, 'and it is attempt two');
eq(offer1.final, false, 'not the last of the day');
eq(day.state().attemptsUsed, 1, 'one attempt is used');

const buy1 = day.buyPaid();
ok(buy1.ok, 'the second attempt can be bought');
eq(buy1.price, 500, 'for exactly 500');
eq(buy1.stage, 2, 'as attempt two');
ok(day.paid().ready, 'and is ready to take');
eq(day.paid().used, false, 'and is not taken yet');
eq(day.buyPaid().reason, 'owned', 'the same day cannot be charged twice for it');
eq(day.offer(), null, 'and no second offer is made while it waits');
eq(day.consume().reason, 'cooling', 'none of it reopens the free launch');

const paidTake = day.consumePaid();
ok(paidTake.ok, 'the bought attempt can be spent');
eq(paidTake.claimId, `daily-launch-paid:${freeShot.window}:1`, 'and pays under its own claim id');
eq(paidTake.claimId === day.claimId(), false, 'which is not the free claim');
eq(day.consumePaid().reason, 'unavailable', 'a taken attempt cannot be spent twice');
ok(!day.canLaunch(), 'the paid attempt never hands out a free launch');
eq(day.state().attemptsUsed, 2, 'two attempts are used');

const offer2 = day.offer();
ok(!!offer2, 'the third attempt is offered after the second is taken');
eq(offer2.price, 1000, 'at 1,000 Ouch Bucks');
eq(offer2.stage, 3, 'as attempt three');
eq(offer2.final, true, 'and it is the last of the day');

const buy2 = day.buyPaid();
ok(buy2.ok, 'the third attempt can be bought');
eq(buy2.price, 1000, 'for exactly 1,000');
eq(buy2.stage, 3, 'as attempt three');
eq(day.buyPaid().reason, 'owned', 'and only once');
const paidTake2 = day.consumePaid();
ok(paidTake2.ok, 'the third attempt can be spent');
eq(paidTake2.claimId, `daily-launch-paid:${freeShot.window}:2`, 'under a claim of its own');
ok(paidTake2.claimId !== paidTake.claimId, 'which is not the second attempt claim');
eq(day.state().attemptsUsed, 3, 'three attempts are used');
ok(day.state().allUsed, 'and the day reports all three used');
eq(day.offer(), null, 'nothing more is offered');
eq(day.buyPaid().reason, 'limit', 'no fourth attempt can be bought');
eq(day.consumePaid().reason, 'unavailable', 'and none can be taken');
eq(day.state().nextPrice, 0, 'there is no price for a fourth attempt');

// a miss on a paid attempt hands that attempt back, never the free window
ok(day.refundPaid(2).ok, 'a paid attempt that was taken can be handed back');
ok(day.paid().ready, 'a miss on it leaves it ready again');
eq(day.state().attemptsUsed, 2, 'and the day is back to two used');
ok(!day.canLaunch(), 'and still does not give away the free launch');
ok(!day.refundPaid(2).ok, 'a second refund of the same attempt is refused');

// the purchase survives a reload: the money bought an entitlement, not a page state
const reloaded = createDailyLaunch({ storage: paidStore, now: () => paidNow });
ok(reloaded.paid().ready, 'the bought attempt is still there after a reload');
eq(reloaded.state().paidBought, 2, 'and the day remembers both purchases');
eq(reloaded.state().paidTaken, 1, 'and the one that was taken');

// a failed charge rolls the entitlement back, so nothing is held without payment
const rollback = createDailyLaunch({ storage: memory(), now: () => paidNow });
rollback.consume();
ok(rollback.buyPaid().ok, 'an attempt is bought');
ok(rollback.releasePaid().ok, 'and released when the charge did not go through');
ok(!rollback.paid().ready, 'leaving nothing to launch');
eq(rollback.state().paidBought, 0, 'and nothing bought');
ok(rollback.buyPaid().ok, 'and it can be bought again cleanly');

// a new day starts clean: yesterday's taken attempts never block today's offer
const cleanStore = memory();
let cleanNow = T0;
const clean = createDailyLaunch({ storage: cleanStore, now: () => cleanNow });
clean.consume();
clean.buyPaid();
clean.consumePaid();
clean.buyPaid();
clean.consumePaid();
ok(clean.state().allUsed, 'a day can be played to its three attempts');
cleanNow = T0 + COOLDOWN_MS + 1000;
ok(clean.canLaunch(), '24 hours later the free launch is back');
eq(clean.buyPaid().reason, 'free-first', 'the new day still starts at the free launch');
const nextFree = clean.consume();
ok(nextFree.ok, 'which can be taken');
eq(clean.state().paidTaken, 0, 'the new window starts with no paid attempt taken');
eq(clean.state().paidBought, 0, 'and none bought');
const freshOffer = clean.offer();
ok(!!freshOffer, 'so the 500 offer is made again');
eq(freshOffer.price, 500, 'at 500, not the final price');
eq(freshOffer.final, false, 'and it is not the last of the new day');

// an attempt that was paid for and never taken is kept into the next day
const carriedStore = memory();
let carriedNow = T0;
const carried = createDailyLaunch({ storage: carriedStore, now: () => carriedNow });
carried.consume();
ok(carried.buyPaid().ok, 'an attempt is bought and left waiting');
carriedNow = T0 + COOLDOWN_MS + 1000;
ok(carried.canLaunch(), 'the next day opens the free launch');
carried.consume();
ok(carried.paid().ready, 'the waiting attempt is still in hand');
eq(carried.buyPaid().reason, 'owned', 'so it is taken before another is sold');
ok(carried.consumePaid().ok, 'it can be taken');
eq(carried.state().paidTaken, 1, 'as the day\'s first paid attempt');
ok(carried.buyPaid().ok, 'and one more can then be bought');
eq(carried.state().paidBought, 2, 'which is the day\'s second paid attempt');

// an older save with one paid shot is read, not thrown away
const legacyStore = memory();
legacyStore.set('ouch.launch.v1', JSON.stringify({ v: 1, lastAt: T0, nextAt: T0 + COOLDOWN_MS, window: `${T0}`, paidFor: `${T0}`, paidUsed: true }));
const legacy = createDailyLaunch({ storage: legacyStore, now: () => T0 + 1000 });
eq(legacy.state().paidTaken, 1, 'a used paid shot from an old save counts as taken');
eq(legacy.state().paidBought, 1, 'and as bought');
eq(legacy.offer().price, 1000, 'so the next offer is the final one');

/* a save that cannot record a purchase is refused, never half-written */
const paidOk = memory();
const flakyStore = {
  get: (k) => paidOk.get(k),
  set: (k, v) => {
    if (typeof v === 'string' && /"paidBought":[12]/.test(v)) throw new Error('quota');
    paidOk.set(k, v);
  },
};
const brokenPaid = createDailyLaunch({ storage: flakyStore, now: () => T0 });
ok(brokenPaid.consume().ok, 'the free shot is recorded on this store');
eq(brokenPaid.buyPaid().reason, 'unsaved', 'a purchase that cannot be written is refused');
ok(!brokenPaid.paid().ready, 'and no attempt is handed out');

if (failures === 0) {
  console.log('daily-launch: all checks passed');
} else {
  console.log(`daily-launch: ${failures} failure(s)`);
  process.exitCode = 1;
}
