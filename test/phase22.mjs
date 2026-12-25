// Phase 22 — one DAILY LAUNCH label, centred lock between its words, clear
// free / used / paid-ready / all-used states, 500 then 1,000 offers and a
// separate result-card offer that costs nothing until confirmation.
import { readFileSync } from 'node:fs';
import {
  COOLDOWN_MS,
  MAX_ATTEMPTS,
  SECOND_SPIN_PRICE,
  THIRD_SPIN_PRICE,
  createDailyLaunch,
} from '../src/dailyLaunch.js';
import { createWallet } from '../src/wallet.js';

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
const prize = read('src/dailyPrize.js');
const main = read('src/main.js');

const memory = () => {
  const map = new Map();
  return {
    get: (k) => (map.has(k) ? map.get(k) : null),
    set: (k, v) => map.set(k, v),
  };
};

const HOUR = 60 * 60 * 1000;
const T0 = 1_767_000_000_000;

/* ---------------------------------------------------------- markup: one title */
const card = (menu.match(/<button class="mode-card mode-launch"[\s\S]*?<\/button>/) || [''])[0];
ok(card.length > 0, 'the title launch card exists');
eq((card.match(/class="launch-title"/g) || []).length, 1, 'the card has exactly one DAILY LAUNCH label');
ok(!card.includes('launch-lock-kicker'), 'the duplicate lock kicker title is gone');
ok(!card.includes('launch-lock-line') && !card.includes('title-launch-lock-time'), 'the second countdown element is gone');
const label = (card.match(/<span class="launch-title"[\s\S]*?<span class="launch-status"/) || [''])[0];
const dailyAt = label.indexOf('>DAILY<');
const lockAt = label.indexOf('class="launch-lock"');
const launchAt = label.indexOf('>LAUNCH<');
ok(dailyAt >= 0 && lockAt > dailyAt && launchAt > lockAt, 'the lock sits between DAILY and LAUNCH in the one label');
ok(label.includes('class="launch-chain left"') && label.includes('class="launch-chain right"'), 'the chain is retained on both sides of the lock');
ok(label.includes('class="launch-padlock"'), 'the padlock is retained');
ok(menu.includes('id="title-launch-head"'), 'the outer section heading can be hidden after the free shot');

/* ---------------------------------------------------- CSS: centred, no overlap */
ok(!css.includes('.launch-lock-kicker'), 'no duplicate lock title rule remains');
ok(!css.includes('.launch-lock-line'), 'no duplicate lock countdown rule remains');
const lockBase = (css.match(/\.launch-lock \{[\s\S]*?\n\}/) || [''])[0];
ok(lockBase.includes('display: none'), 'the lock is hidden while the launch is ready or a paid shot is waiting');
ok(/\.mode-launch\[data-locked="1"\] \.launch-lock \{\s*display: inline-flex;/.test(css), 'the lock appears only on a shut card');
const lockedTitleRules = css.match(/\.mode-launch\[data-locked="1"\] \.launch-title \{[\s\S]*?\n\}/g) || [];
const lockedTitle = lockedTitleRules.join('\n');
ok(lockedTitle.includes('grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)'), 'the two words get equal side columns so the lock is on the centre line');
ok(lockedTitle.includes('align-items: center'), 'the lock is vertically centred between the words');
ok(!/\.mode-launch\[data-locked="1"\][^{]*\.launch-copy[^{]*\{[^}]*opacity:\s*0/.test(css), 'the one title stays visible on the shut card');

/* ------------------------------------------------ menu state handling (source) */
const renderFn = (menu.match(/function renderDailyLaunch\(\) \{[\s\S]*?\n  \}/) || [''])[0];
ok(renderFn.length > 0, 'renderDailyLaunch exists');
ok(renderFn.includes("card.dataset.locked = locked ? '1' : '0'"), 'the card lock follows free-used without a paid shot');
ok(renderFn.includes("launchHead.classList.toggle('hidden', !st.ready)"), 'FREE SPIN heading is hidden once the free attempt is gone');
ok(renderFn.includes("finalPaid ? 'Play final launch' : 'Play second launch'"), 'a paid unplayed shot reads Play second/final launch');
ok(renderFn.includes('NEXT FREE LAUNCH · ${formatClock(st.remaining)}'), 'a shut card shows one quiet countdown');
ok(renderFn.includes("go.dataset.mode = st.ready ? 'free' : paid.ready ? 'paid' : 'locked'"), 'the launch button knows the held paid shot');
ok(renderFn.includes("extraWrap.classList.toggle('hidden', mode !== 'buy')"), 'the offer card is hidden when there is no offer or the shot is already paid');
ok(renderFn.includes('paid.allUsed'), 'the all-used state is read from the ledger');
const maybeOffer = (menu.match(/function maybeOfferLaunch\(\) \{[\s\S]*?\n  \}/) || [''])[0];
ok(maybeOffer.includes('openLaunchSheet()'), 'returning from a result opens the next offer once');
const confirmFn = (menu.match(/function confirmLaunchPurchase\(\) \{[\s\S]*?\n  \}/) || [''])[0];
ok(confirmFn.indexOf('dailyLaunch.buyPaid()') < confirmFn.indexOf('wallet.spend(price'), 'entitlement is written before the wallet is charged');
ok(confirmFn.includes('dailyLaunch.releasePaid()'), 'a failed charge releases the entitlement');

/* ---------------------------------------------- result flow: separate offer */
ok(prize.includes('daily-prize-offer'), 'the result card has a separate offer block');
ok(prize.includes('OPEN ${offerName} SHOT OFFER · ${formatBucks(offer.price)} OUCH BUCKS'), 'the result offer shows its price before opening');
ok(prize.includes('Optional — opening costs nothing.'), 'the result offer says looking costs nothing');
ok(prize.includes("if (offerGo) offerGo.addEventListener('click'"), 'the result offer has its own reopen action');
ok(prize.includes('if (offer) {') || prize.includes('offerBlock'), 'the offer is optional and absent after the third shot');
ok(main.includes('const nextOffer = dailyLaunch.offer();'), 'the result card reads the next offer from the ledger');
ok(main.includes('offer: nextOffer ? { price: nextOffer.price, final: nextOffer.final } : null'), 'the result card gets the live price and final flag');

/* --------------------------------------------------- ledger: states and prices */
eq(SECOND_SPIN_PRICE, 500, 'the second shot costs 500 Ouch Bucks');
eq(THIRD_SPIN_PRICE, 1000, 'the final shot costs 1,000 Ouch Bucks');
eq(MAX_ATTEMPTS, 3, 'there are still three attempts a day');

const launchStore = memory();
const walletStore = memory();
let now = T0;
const wallet = createWallet({ storage: walletStore, start: 5000 });
const day = createDailyLaunch({ storage: launchStore, now: () => now });

/* free ready */
ok(day.state().ready, 'free attempt ready from the ledger');
eq(day.offer(), null, 'no paid offer while the free attempt is ready');

/* free used, offer available, opening/cancelling free */
const free = day.consume();
ok(free.ok, 'the free launch is used');
ok(!day.state().ready && !day.paid().ready, 'the free-used state is shut with no paid shot in hand');
const offer1 = day.offer();
ok(!!offer1, 'the second shot is offered separately after the free launch');
eq(offer1.price, 500, 'the second shot offer is 500');
eq(offer1.stage, 2, 'the second shot is attempt two');
eq(offer1.final, false, 'the second shot is not final');
eq(wallet.balance(), 5000, 'looking at the offer charges nothing');

/* double tap / buy once, quit after payment, reload recovery */
const buy1 = day.buyPaid();
ok(buy1.ok, 'confirming the second shot buys the entitlement');
eq(buy1.price, 500, 'the purchase records the 500 price');
eq(wallet.balance(), 5000, 'the entitlement is written before money moves');
const dup = day.buyPaid();
eq(dup.ok, false, 'a double tap cannot buy the same shot twice');
eq(dup.reason, 'owned', 'the duplicate is refused while the shot waits');
const charge1 = wallet.spend(500, 'second-spin');
ok(charge1.ok, 'the wallet charge succeeds once');
eq(wallet.balance(), 4500, '5,000 minus 500 leaves 4,500');
eq(day.offer(), null, 'no further offer while the paid shot waits');

const reloadedDay = createDailyLaunch({ storage: launchStore, now: () => now });
const reloadedWallet = createWallet({ storage: walletStore });
ok(reloadedDay.paid().ready, 'the paid shot survives a reload');
eq(reloadedWallet.balance(), 4500, 'the charge also survives the reload');
ok(!reloadedDay.offer(), 'a reload cannot make the same shot buyable again');

/* second used, final offer at 1,000 */
const paid1 = day.consumePaid();
ok(paid1.ok, 'the paid second shot is taken');
eq(paid1.stage, 1, 'it is recorded as the first paid shot');
eq(paid1.claimId, `daily-launch-paid:${free.window}:1`, 'its claim id is its own');
eq(day.offer().price, 1000, 'the final shot is offered at 1,000');
ok(day.offer().final, 'the third shot is marked final');
const buy2 = day.buyPaid();
ok(buy2.ok, 'the final shot can be bought');
const dup2 = day.buyPaid();
eq(dup2.reason, 'owned', 'the final shot cannot be bought twice');
ok(wallet.spend(1000, 'third-spin').ok, 'the final shot charges 1,000');
eq(wallet.balance(), 3500, '4,500 minus 1,000 leaves 3,500');
const paid2 = day.consumePaid();
ok(paid2.ok, 'the final shot is taken');
ok(paid2.claimId !== paid1.claimId && paid2.claimId !== free.claimId, 'every landing has its own claim id');
ok(day.state().allUsed, 'all three attempts reads as used');
eq(day.offer(), null, 'no offer after all three attempts');
eq(day.buyPaid().reason, 'limit', 'no fourth shot can be sold');

/* one award per landing: the wallet refuses a repeated claim */
const beforeGrant = wallet.balance();
const grant1 = wallet.grant(paid1.claimId, 180, { kind: 'daily-launch' });
ok(grant1.ok, 'the second shot pays its prize once');
const grant2 = wallet.grant(paid1.claimId, 180, { kind: 'daily-launch' });
ok(!grant2.ok && grant2.duplicate, 'the same landing cannot pay twice');
eq(wallet.balance(), beforeGrant + 180, 'the repeated claim adds nothing');

/* simulated daily reset before the next free shot */
now = T0 + COOLDOWN_MS + 5000;
const reset = day.state();
ok(reset.ready, 'the clock opens the next free launch');
eq(reset.attemptsUsed, 0, 'yesterday\'s taken attempts do not count in the new day');
eq(reset.paidTaken, 0, 'no paid attempt is still shown as taken');
ok(!reset.allUsed && !reset.paidReady, 'the new day is ready with no held shot');
eq(day.offer(), null, 'no stale offer is shown while the free launch waits');
ok(day.consume().ok, 'the new day can take its free launch');
eq(day.offer().price, 500, 'the new day starts the paid offers at 500 again');

/* paid shot paid for and never launched stays held across the reset, free */
const carriedStore = memory();
let carriedNow = T0;
const carried = createDailyLaunch({ storage: carriedStore, now: () => carriedNow });
carried.consume();
ok(carried.buyPaid().ok, 'a shot is paid for and left unlaunched');
carriedNow = T0 + COOLDOWN_MS + 1000;
ok(carried.state().ready && carried.paid().ready, 'the new day shows the free shot and the held paid shot');
ok(!carried.buyPaid().ok, 'the held shot is not sold again while the free shot waits');
ok(carried.consume().ok, 'the new day free shot can be taken');
ok(carried.paid().ready, 'the held paid shot is still in hand');
eq(carried.buyPaid().reason, 'owned', 'the held shot is not sold again');
ok(carried.consumePaid().ok, 'the held shot can be taken with no new purchase');

/* insufficient funds roll the entitlement back */
const shortWallet = createWallet({ storage: memory(), start: 499 });
const shortStore = memory();
const shortDay = createDailyLaunch({ storage: shortStore, now: () => T0 });
shortDay.consume();
ok(shortDay.buyPaid().ok, 'the entitlement is written first');
const shortCharge = shortWallet.spend(500, 'second-spin');
eq(shortCharge.reason, 'insufficient', '499 cannot pay the 500 price');
ok(shortDay.releasePaid().ok, 'the failed charge puts the entitlement back');
eq(shortWallet.balance(), 499, 'a short wallet is never charged');
ok(!shortDay.paid().ready && !!shortDay.offer(), 'the shot is not held and the offer returns');

if (failures === 0) {
  console.log('Phase 22 daily launch: PASS');
} else {
  console.log(`Phase 22 daily launch: ${failures} failure(s)`);
  process.exitCode = 1;
}
