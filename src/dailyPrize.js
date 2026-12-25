// The card that lands when the flyer stops on the daily wheel: the announcement,
// the payout counting into the wallet, and when the next free launch is due.
//
// It is plain DOM over the canvas, like the rest of the game's screens, so it
// costs nothing on the render side and reads on any phone. The money is already
// banked by the time it opens - the card is the receipt and the show, not the
// transaction, so it can be dismissed or reloaded without losing anything.
import { noteMark } from './banknotes.js';
import { formatBucks } from './economy.js';
import { SECTORS, dailyLaunch, formatClock } from './dailyLaunch.js';

const TIER_LINE = {
  small: 'A SOLID DROP',
  big: 'A BIG ONE!',
  jackpot: 'JACKPOT!!',
};

let host = null;
let ticker = 0;

function ensureHost() {
  if (host && host.parentNode) return host;
  host = document.createElement('div');
  host.id = 'daily-prize';
  host.className = 'daily-prize hidden';
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-modal', 'true');
  host.setAttribute('aria-labelledby', 'daily-prize-title');
  document.body.appendChild(host);
  return host;
}

function stopTicker() {
  if (ticker) {
    clearInterval(ticker);
    ticker = 0;
  }
}

/**
 * The next free launch, counting down while the card is open. `state()` reads the
 * stored window, so this is the same clock the menu shows, not a private timer.
 */
function startTicker(node) {
  stopTicker();
  if (!node) return;
  const paint = () => {
    const st = dailyLaunch.state();
    node.textContent = st.ready ? 'READY NOW' : formatClock(st.remaining);
  };
  paint();
  ticker = setInterval(paint, 1000);
}

/**
 * Show the prize immediately. `before` and `after` are the wallet's balance
 * before and after the payout, so the card states the result at once. When
 * `onCollect` is given, COLLECT performs the grant and runs exactly once.
 */
export function showPrizeCard({
  value,
  index = 0,
  tier = 'small',
  paid = true,
  before = 0,
  after = 0,
  offer = null,
  onClose = null,
  onCollect = null,
}) {
  const el = ensureHost();
  const sector = SECTORS[index] || SECTORS[0];
  const jackpot = paid && tier === 'jackpot';
  const offerName = offer && offer.final ? 'FINAL' : 'SECOND';
  const offerBlock = offer ? `
      <div class="daily-prize-offer" data-final="${offer.final ? '1' : '0'}">
        <p class="daily-prize-offer-kicker">OPTIONAL ${offerName} SHOT</p>
        <p class="daily-prize-offer-copy">${offer.final ? 'One final launch today' : 'One more launch today'} for ${formatBucks(offer.price)} Ouch Bucks.</p>
        <button class="daily-prize-offer-go" type="button">OPEN ${offerName} SHOT OFFER · ${formatBucks(offer.price)} OUCH BUCKS</button>
        <p class="daily-prize-offer-fine">Optional — opening costs nothing.</p>
      </div>` : '';
  el.innerHTML = `
    <div class="daily-prize-card" data-tier="${paid ? tier : 'claimed'}">
      <div class="daily-prize-rays" aria-hidden="true"></div>
      <p class="daily-prize-kicker">${paid ? 'CONGRATULATIONS!' : 'TODAY IS ALREADY CLAIMED'}</p>
      <p class="daily-prize-sub">${paid ? 'YOU LANDED ON' : 'THIS ONE PAID NOTHING'}</p>
      <h2 id="daily-prize-title" class="daily-prize-amount">
        ${noteMark(value, 'daily-prize-money')}<span class="daily-prize-value">${formatBucks(value)}</span>
      </h2>
      <p class="daily-prize-unit">OUCH BUCKS</p>
      <p class="daily-prize-line">
        <i class="daily-prize-chip" style="--s:${sector.color}" aria-hidden="true"></i>
        SECTOR ${index + 1} OF ${SECTORS.length} · ${TIER_LINE[tier] || TIER_LINE.small}
      </p>
      <div class="daily-prize-balance" ${paid ? '' : 'data-empty="1"'}>
        <span class="daily-prize-bal-label">BALANCE</span>
        <span class="daily-prize-bal-before">${formatBucks(before)}</span>
        <span class="daily-prize-bal-arrow" aria-hidden="true">&rarr;</span>
        <span class="daily-prize-bal-after">${formatBucks(paid ? after : before)}</span>
      </div>
      <p class="daily-prize-note" data-state="${paid ? 'pending' : 'claimed'}">
        ${paid ? 'TAP COLLECT TO ADD IT TO YOUR WALLET' : 'NO OUCH BUCKS WERE ADDED'}
      </p>
      <button class="daily-prize-go" type="button">COLLECT</button>
      ${offerBlock}
      <p class="daily-prize-next">NEXT FREE LAUNCH: <b class="daily-prize-next-clock">--:--:--</b></p>
    </div>
  `;
  el.classList.remove('hidden');
  document.body.classList.add('daily-prize-open');

  const balNode = el.querySelector('.daily-prize-bal-after');
  const noteNode = el.querySelector('.daily-prize-note');
  startTicker(el.querySelector('.daily-prize-next-clock'));

  const go = el.querySelector('.daily-prize-go');
  const offerGo = el.querySelector('.daily-prize-offer-go');
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    stopTicker();
    el.classList.add('hidden');
    document.body.classList.remove('daily-prize-open');
    if (typeof onClose === 'function') onClose();
  };
  let collecting = false;
  let collected = false;
  const collect = () => {
    if (!(paid && typeof onCollect === 'function')) return { ok: true, duplicate: false };
    if (collected) return { ok: true, duplicate: true };
    if (collecting) return { ok: false, reason: 'busy' };
    collecting = true;
    const res = onCollect();
    collecting = false;
    if (res && (res.ok || res.duplicate)) {
      collected = true;
      if (balNode && Number.isFinite(res.balance)) balNode.textContent = formatBucks(res.balance);
      if (noteNode) {
        noteNode.dataset.state = 'paid';
        noteNode.textContent = 'ADDED TO YOUR WALLET';
      }
      return res;
    }
    if (noteNode) {
      noteNode.dataset.state = 'error';
      noteNode.textContent = 'COULD NOT SAVE — TAP COLLECT TO TRY AGAIN';
    }
    return res || { ok: false };
  };
  if (go) go.addEventListener('click', () => {
    if (closing || collecting) return;
    if (paid && typeof onCollect === 'function') {
      const res = collect();
      if (res && (res.ok || res.duplicate)) close();
      return;
    }
    collected = true;
    close();
  });
  if (offerGo) offerGo.addEventListener('click', () => {
    if (closing || collecting) return;
    if (paid && typeof onCollect === 'function' && !collected) {
      const res = collect();
      if (!(res && (res.ok || res.duplicate))) return;
    }
    collected = true;
    close();
  });
  // the button takes focus so a keyboard or switch-control player is on it
  if (go && typeof go.focus === 'function') go.focus({ preventScroll: true });
  return { close, element: el };
}

/** Tear the card down (a new run, or leaving the venue). */
export function hidePrizeCard() {
  stopTicker();
  if (!host) return;
  host.classList.add('hidden');
  document.body.classList.remove('daily-prize-open');
}

/**
 * A miss: the shot never reached the painted face, so there is no wedge to pay
 * for and nothing is banked. The card says so plainly, and offers the sling
 * again - the day was handed back, so the next pull is free.
 */
export function showMissCard({ onRetry = null } = {}) {
  const el = ensureHost();
  el.innerHTML = `
    <div class="daily-prize-card" data-tier="miss">
      <p class="daily-prize-kicker">OUCH DAILY LAUNCH</p>
      <h2 id="daily-prize-title" class="daily-prize-amount miss">NO PRIZE</h2>
      <p class="daily-prize-unit">NOTHING WAS BANKED — NO OUCH BUCKS PAID</p>
      <p class="daily-prize-line">
        NOTHING WAS PAID — YOUR LAUNCH IS STILL YOURS
      </p>
      <p class="daily-prize-note">LINE IT UP AGAIN — PULL FURTHER BACK TO REACH THE FACE</p>
      <button class="daily-prize-go" type="button">TRY AGAIN</button>
      <p class="daily-prize-next">ONE FREE LAUNCH EVERY 24 HOURS</p>
    </div>
  `;
  el.classList.remove('hidden');
  document.body.classList.add('daily-prize-open');
  const go = el.querySelector('.daily-prize-go');
  go.focus({ preventScroll: true });
  go.addEventListener('click', () => {
    el.classList.add('hidden');
    document.body.classList.remove('daily-prize-open');
    if (typeof onRetry === 'function') onRetry();
  }, { once: true });
  return el;
}

/**
 * The venue's front door.
 *
 * It has to answer four questions before a first-timer pulls anything: what this
 * is, that today's launch is free, what the wheel pays, and what to actually do.
 * So it is a poster rather than a paragraph: the offer, the four steps, the whole
 * prize ladder with the jackpot called out, and one button. It opens on every
 * visit - a player who comes back tomorrow needs the same facts as a new one.
 */
export function showIntroCard({ onClose = null } = {}) {
  const el = ensureHost();
  // one chip per prize on the wheel, cheapest first, the jackpot last and gold
  const ladder = [...new Set(SECTORS.map((s) => s.value))]
    .sort((a, b) => a - b)
    .map((value) => {
      const sector = SECTORS.find((s) => s.value === value);
      if (sector.jackpot) {
        return `
          <span class="daily-home-prize jackpot" style="--s:${sector.color}">
            ${noteMark(value, 'daily-home-note')}
            <b>${formatBucks(value)}</b>
            <em class="daily-home-jack">JACKPOT</em>
          </span>`;
      }
      return `
        <span class="daily-home-prize" style="--s:${sector.color}">
          ${noteMark(value, 'daily-home-note')}
          <b>${formatBucks(value)}</b>
        </span>`;
    })
    .join('');

  const paintStatus = (node) => {
    const st = dailyLaunch.state();
    const ready = !!st.ready;
    if (node) {
      node.textContent = ready ? 'FREE LAUNCH TODAY' : `NEXT FREE LAUNCH ${formatClock(st.remaining)}`;
      node.dataset.ready = ready ? '1' : '0';
    }
    return ready;
  };

  el.innerHTML = `
    <div class="daily-prize-card" data-tier="intro">
      <div class="daily-prize-rays" aria-hidden="true"></div>
      <p class="daily-prize-kicker">OUCH DAILY LAUNCH</p>
      <p class="daily-home-status" data-ready="1">FREE LAUNCH TODAY</p>
      <h2 id="daily-prize-title" class="daily-intro-title">AIM. LAUNCH. STEER. WIN!</h2>
      <p class="daily-home-lead">Launch your character toward the spinning prize wheel and steer toward the reward you want. The section you land on determines your Ouch Bucks prize.</p>
      <p class="daily-home-prizes-head">EVERY PRIZE ON THE WHEEL IS <b>OUCH BUCKS</b></p>
      <div class="daily-home-prizes" aria-label="Ouch Bucks prizes on the wheel">${ladder}</div>
      <ol class="daily-intro-steps daily-home-steps">
        <li><b>1</b><span>PULL BACK TO AIM.</span></li>
        <li><b>2</b><span>RELEASE TO LAUNCH.</span></li>
        <li><b>3</b><span>STEER IN THE AIR AS YOU FALL.</span></li>
        <li><b>4</b><span>LAND ON A PRIZE SECTION TO WIN.</span></li>
      </ol>
      <button class="daily-prize-go daily-intro-go" type="button">LAUNCH NOW</button>
      <p class="daily-home-note">ONE FREE LAUNCH EVERY 24 HOURS</p>
    </div>
  `;
  el.classList.remove('hidden');
  document.body.classList.add('daily-prize-open', 'daily-intro-open');

  const statusNode = el.querySelector('.daily-home-status');
  stopTicker();
  paintStatus(statusNode);
  // a card left open across the reset moment should say so without a reload
  ticker = setInterval(() => paintStatus(statusNode), 1000);

  const close = () => {
    stopTicker();
    el.classList.add('hidden');
    document.body.classList.remove('daily-prize-open', 'daily-intro-open');
    if (typeof onClose === 'function') onClose();
  };
  const go = el.querySelector('.daily-intro-go');
  go.addEventListener('click', close, { once: true });
  // the whole card is a tap target: nobody should have to aim at a small button
  el.addEventListener('click', (e) => { if (e.target === el) close(); }, { once: true });
  go.focus({ preventScroll: true });
  return { element: el, close };
}

/**
 * The day is already spent: there is nothing to play, so the arena says so and
 * shows when it opens again rather than letting a second shot be lined up.
 */
export function showWaitingCard({ onClose = null } = {}) {
  const el = ensureHost();
  el.innerHTML = `
    <div class="daily-prize-card" data-tier="waiting">
      <p class="daily-prize-kicker">OUCH DAILY LAUNCH</p>
      <p class="daily-prize-sub">COMPLETED FOR TODAY</p>
      <h2 id="daily-prize-title" class="daily-prize-amount clock">--:--:--</h2>
      <p class="daily-prize-unit">NEXT FREE LAUNCH</p>
      <p class="daily-prize-line">
        ONE FREE LAUNCH EVERY 24 HOURS
      </p>
      <p class="daily-prize-note">COME BACK WHEN THE CLOCK RUNS OUT</p>
      <button class="daily-prize-go" type="button">BACK TO THE MENU</button>
      <p class="daily-prize-next">Your Ouch Bucks are unaffected</p>
    </div>
  `;
  el.classList.remove('hidden');
  document.body.classList.add('daily-prize-open');
  const clock = el.querySelector('.daily-prize-amount.clock');
  stopTicker();
  const paint = () => {
    const st = dailyLaunch.state();
    if (clock) clock.textContent = st.ready ? 'READY NOW' : formatClock(st.remaining);
  };
  paint();
  ticker = setInterval(paint, 1000);
  const go = el.querySelector('.daily-prize-go');
  go.focus({ preventScroll: true });
  go.addEventListener('click', () => {
    hidePrizeCard();
    if (typeof onClose === 'function') onClose();
  }, { once: true });
  return { element: el, close: hidePrizeCard };
}
