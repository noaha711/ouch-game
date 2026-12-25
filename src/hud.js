import { CONFIG } from './config.js';
import { decorateNotes, noteMark } from './banknotes.js';
import { formatBucks } from './economy.js';

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const easeOut = (t) => 1 - (1 - t) ** 3;
const multText = (v) => {
  const n = Math.round((Number.isFinite(v) ? v : 1) * 10) / 10;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};

/** Roll a number up to its final value; a newer roll on the same element wins. */
function countTo(el, to, { from = 0, ms = 1000, delay = 0, format = fmt } = {}) {
  if (!el) return;
  const token = {};
  el.__count = token;
  const start = performance.now() + delay;
  const step = () => {
    if (el.__count !== token) return;
    const t = Math.max(0, Math.min(1, (performance.now() - start) / ms));
    el.textContent = format(Math.round(from + (to - from) * easeOut(t)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  // land on the exact total even if the frame loop is throttled (background tab)
  setTimeout(() => {
    if (el.__count === token) el.textContent = format(to);
  }, delay + ms + 80);
}

export const FLOATER_TIMING = Object.freeze({
  floaterMs: 1250,
  flashMs: 1150,
  mergeMs: 180,
  staggerMs: 260,
  max: 26,
});

// The score, combo, damage and OUCH words are transient: they float over the
// world without a plate. Chain reactions can fire several in the same frame, so
// an identical word inside a short beat is merged into the live one, while
// distinct words take alternate offsets so they stay legible together.
const STAGGER_OFFSETS = Object.freeze([
  [0, 0], [22, -30], [-22, 30], [36, -54], [-36, 54],
]);

export function createFloaterLayer(container, options = {}) {
  const doc = options.doc || (typeof document !== 'undefined' ? document : null);
  const now = options.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const schedule = options.schedule || ((fn, ms) => setTimeout(fn, ms));
  const cancel = options.cancel || ((id) => clearTimeout(id));
  const random = options.random || Math.random;
  const max = options.max ?? FLOATER_TIMING.max;
  let active = [];

  function drop(entry) {
    if (entry.timer) {
      cancel(entry.timer);
      entry.timer = 0;
    }
    const at = active.indexOf(entry);
    if (at >= 0) active.splice(at, 1);
    if (entry.node && typeof entry.node.remove === 'function') entry.node.remove();
  }

  function prune(t) {
    for (const entry of active.slice()) {
      if (t - entry.at >= entry.ttl) drop(entry);
    }
  }

  function restart(node) {
    if (!node || !node.style) return;
    node.style.animation = 'none';
    void node.offsetWidth;
    node.style.animation = '';
  }

  function spawn({ text, x, y, kind, className, ttl, color = null, jitter = 0 }) {
    if (!container || !doc) return null;
    const t = now();
    prune(t);
    const key = `${className}:${kind}:${color || ''}:${text}`;
    const same = active.find((entry) => entry.key === key && t - entry.at <= FLOATER_TIMING.mergeMs);
    if (same) {
      same.at = t;
      cancel(same.timer);
      same.timer = schedule(() => drop(same), ttl);
      restart(same.node);
      return same.node;
    }
    const recent = active.filter((entry) => t - entry.at <= FLOATER_TIMING.staggerMs).length;
    const [dx, dy] = STAGGER_OFFSETS[recent % STAGGER_OFFSETS.length];
    const jx = jitter ? (random() - 0.5) * jitter : 0;
    const jy = jitter ? (random() - 0.5) * jitter * 0.45 : 0;
    const node = doc.createElement('div');
    node.className = className;
    node.textContent = text;
    if (color) node.style.color = color;
    node.style.left = `${Math.round(x + dx + jx)}px`;
    node.style.top = `${Math.round(y + dy + jy)}px`;
    container.appendChild(node);
    const entry = { key, node, at: t, ttl, timer: 0 };
    entry.timer = schedule(() => drop(entry), ttl);
    active.push(entry);
    while (active.length > max) drop(active[0]);
    return node;
  }

  return {
    /** Drop every word on screen at once: used when a replay seeks or closes. */
    clear() {
      for (const entry of active.slice()) drop(entry);
    },
    floater(text, x, y, kind = 'score') {
      return spawn({
        text,
        x: Number(x) || 0,
        y: Number(y) || 0,
        kind,
        className: `floater ${kind}`,
        ttl: FLOATER_TIMING.floaterMs,
        jitter: 14,
      });
    },
    flash(text, x, y, color = '#ffd166') {
      return spawn({
        text,
        x: Number(x) || 0,
        y: Number(y) || 0,
        kind: 'flash',
        className: 'floater flash',
        ttl: FLOATER_TIMING.flashMs,
        color,
      });
    },
  };
}

export function createHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    total: $('score-total'),
    launch: $('score-launch'),
    combo: $('combo-block'),
    comboMult: $('combo-mult'),
    comboCount: $('combo-count'),
    comboFill: $('combo-fill'),
    notice: $('score-notice'),
    timerBlock: $('timer-block'),
    timerLabel: $('timer-label'),
    timerValue: $('timer-value'),
    timerFill: $('timer-fill'),
    icons: $('ouch-icons'),
    ouchBlock: $('ouch-block'),
    hint: $('hint'),
    floaters: $('floaters'),
    retry: $('retry'),
    pause: $('pause'),
    end: $('end-panel'),
    results: $('results'),
    resultsKicker: $('results-kicker'),
    resultsScore: $('results-score'),
    resultsBill: $('results-bill'),
    resultsBillMath: $('results-bill-math'),
    resultsBest: $('results-best'),
    resultsFlag: $('results-flag'),
    resultsDistance: $('results-distance'),
    resultsImpacts: $('results-impacts'),
    resultsDestroyed: $('results-destroyed'),
    resultsCombo: $('results-combo'),
    resultsBucks: $('results-bucks'),
    resultsBucksMath: $('results-bucks-math'),
    resultsBestStat: $('results-best-stat'),
    resultsImpact: $('results-impact'),
    resultsFractures: $('results-fractures'),
    injuryRows: $('injury-rows'),
    injuryNone: $('injury-none'),
    endKicker: $('end-kicker'),
    endReason: $('end-reason'),
    endLaunch: $('end-launch'),
    endTotal: $('end-total'),
    again: $('again'),
    resultsRetry: $('results-retry'),
    resultsRestart: $('results-restart'),
    resultsQuit: $('results-quit'),
    resultsShare: $('results-share'),
    chal: $('chal-hud'),
    chalCup: $('chal-cup'),
    chalThrows: $('chal-throws'),
    chalName: $('chal-name'),
    chalGoal: $('chal-goal'),
    chalProgress: $('chal-progress'),
    chalExtra: $('chal-extra'),
    chalTime: $('chal-time'),
    chalFill: $('chal-fill'),
    banner: $('chal-banner'),
    cbKicker: $('cb-kicker'),
    cbGoal: $('cb-goal'),
    cbRule: $('cb-rule'),
    cbMeta: $('cb-meta'),
    chalPts: $('chal-pts'),
  };

  const floaters = createFloaterLayer(el.floaters);

  // what the X-ray is showing right now: the share card is drawn from this
  let lastResults = null;

  // Each Ouch point is a bandaid that gets torn in half when it is spent: the two
  // halves are the same drawing, clipped down the middle, so they can fly apart.
  const icons = [];
  for (let i = 0; i < CONFIG.ouch.max; i += 1) {
    const d = document.createElement('div');
    d.className = 'ouch-icon';
    d.style.setProperty('--i', String(i));
    // each half shows its own slice of the drawing at full scale, so the two
    // pieces line up as one bandaid until they are torn apart
    d.innerHTML =
      '<i class="slot"></i>' +
      '<svg class="half l" viewBox="0 0 22 20" aria-hidden="true">' +
      '<g clip-path="url(#ba-clip-l)"><use href="#ba-art" /></g></svg>' +
      '<svg class="half r" viewBox="22 0 22 20" aria-hidden="true">' +
      '<g clip-path="url(#ba-clip-r)"><use href="#ba-art" /></g></svg>';
    el.icons.appendChild(d);
    icons.push(d);
  }

  const cache = { total: null, launch: null, ouch: null, timer: null, hint: null, combo: null, speed: -1, challenge: null, scoreLabel: null };
  const fx = document.getElementById('fx-layer');
  let pulseTimer = 0;

  // The visible digits are drawn twice in SVG over the transparent score box:
  // a dark backing copy for contrast and a white copy with the rainbow outline.
  // Both must carry the same text as el.total and sit on the font's baseline.
  const scoreInks = Array.from(document.querySelectorAll('.top-left .score-outline .score-ink'));

  function placeScoreInk() {
    if (!el.total || !scoreInks.length) return;
    const cs = getComputedStyle(el.total);
    const size = parseFloat(cs.fontSize) || 40;
    const lh = parseFloat(cs.lineHeight) || size * 0.95;
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = ctx.measureText('0');
    const ascent = m.fontBoundingBoxAscent || size * 0.9;
    const descent = m.fontBoundingBoxDescent || size * 0.2;
    const baseline = (lh - (ascent + descent)) / 2 + ascent;
    for (const node of scoreInks) node.setAttribute('y', baseline.toFixed(2));
  }

  function paintScore(text) {
    if (el.total) el.total.textContent = text;
    for (const node of scoreInks) node.textContent = text;
  }

  placeScoreInk();
  window.addEventListener('resize', placeScoreInk);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeScoreInk).catch(() => {});

  const LABELS = { turn: 'TURN ENDS', ouch: 'OUT OF OUCH' };
  let label = 'turn';
  let noticeTimer = 0;
  let lastNotice = { text: '', at: -999 };

  // ---- rewards: one announcement at a time, in the order they were earned ----
  const queue = [];
  let announcing = false;

  function enqueue(item) {
    queue.push(item);
    if (queue.length > 8) queue.splice(0, queue.length - 8);
    pump();
  }

  function pump() {
    if (announcing) return;
    const next = queue.shift();
    if (!next) return;
    announcing = true;
    const finish = () => { announcing = false; pump(); };
    if (next.kind === 'award') showAward(next, finish);
    else showToast(next.text, finish);
  }

  function showToast(text, done) {
    let node = document.getElementById('share-toast');
    if (!node) {
      node = document.createElement('div');
      node.id = 'share-toast';
      node.className = 'share-toast';
      document.body.appendChild(node);
    }
    node.textContent = text;
    node.classList.remove('show');
    void node.offsetWidth;
    node.classList.add('show');
    setTimeout(() => {
      node.classList.remove('show');
      setTimeout(done, 180);
    }, 2600);
  }

  function showAward({ kicker, title, amount, tier }, done) {
    let banner = document.getElementById('award-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'award-banner';
      banner.className = 'award-banner';
      banner.setAttribute('role', 'status');
      banner.innerHTML =
        '<div class="award-kicker"></div>' +
        '<div class="award-title"></div>' +
        '<div class="award-amount"><i class="note"></i><b>+0</b><span>OUCH BUCKS</span></div>';
      document.body.appendChild(banner);
    }
    banner.dataset.tier = tier || '';
    banner.querySelector('.award-kicker').textContent = kicker;
    banner.querySelector('.award-title').textContent = title;
    banner.querySelector('.award-amount b').textContent = `+${formatBucks(amount)}`;
    // the note in the banner is worth what the award is worth
    decorateNotes(banner);
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
    setTimeout(() => {
      banner.classList.remove('show');
      setTimeout(done, 220);
    }, 2800);
  }

  return {
    /** Name the main score slot: POINTS in free play, or the game's unit in a challenge. */
    setScoreLabel(text, isPts = false) {
      const node = document.querySelector('.top-left .label');
      const label = text || 'POINTS';
      if (!node || cache.scoreLabel === label) return;
      node.textContent = label;
      node.classList.toggle('is-pts', !!isPts);
      cache.scoreLabel = label;
    },

    /** The running score, and the best score on this level under it. */
    setScore(total, best) {
      const text = total === null || total === undefined || !Number.isFinite(Number(total)) ? '—' : fmt(total);
      if (cache.total !== text) {
        paintScore(text);
        cache.total = text;
      }
      if (cache.launch !== best) {
        el.launch.textContent = `BEST ${fmt(best)}`;
        cache.launch = best;
      }
    },

    /** The running combo, with the time left on its window drawn as a thin bar. */
    setCombo(state) {
      if (!state || !state.active) {
        if (cache.combo !== null) {
          el.combo.classList.add('hidden');
          cache.combo = null;
        }
        return;
      }
      el.combo.classList.remove('hidden');
      const key = `${state.count}:${state.multiplier}`;
      if (cache.combo !== key) {
        cache.combo = key;
        el.comboMult.textContent = `x${multText(state.multiplier)}`;
        el.comboCount.textContent = state.count === 1 ? '1 HIT' : `${state.count} HITS`;
        el.combo.classList.remove('bump');
        void el.combo.offsetWidth;
        el.combo.classList.add('bump');
      }
      el.comboFill.style.width = `${Math.round(state.fraction * 100)}%`;
    },

    /** One stamped callout for a real event. A repeat of the same word within
     *  half a second is swallowed, so a long chain does not flicker. */
    notice(notice, tone = 'impact') {
      if (!notice) return;
      const text = typeof notice === 'string' ? notice : notice.text;
      const kind = typeof notice === 'string' ? tone : notice.tone || tone;
      if (!text) return;
      const now = performance.now();
      if (text === lastNotice.text && now - lastNotice.at < 450) return;
      lastNotice = { text, at: now };
      el.notice.textContent = text;
      el.notice.className = `score-notice ${kind}`;
      void el.notice.offsetWidth;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => el.notice.classList.add('hidden'), 1200);
    },

    /** A short warm flare at the screen edge for a solid hit. Strength 1-3, kept
     *  subtle: the world effect carries the weight, this only lands it. */
    pulse(rank = 1) {
      if (!fx) return;
      fx.style.setProperty('--fx-hit', String(Math.min(1, 0.3 + rank * 0.22)));
      fx.classList.remove('hit');
      void fx.offsetWidth;
      fx.classList.add('hit');
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => {
        fx.classList.remove('hit');
        fx.style.setProperty('--fx-hit', '0');
      }, 280);
    },

    /** 0-1 wind streaks at the frame edge while the body is really moving. */
    setSpeed(k) {
      if (!fx) return;
      const v = Math.max(0, Math.min(1, k));
      if (Math.abs(v - cache.speed) < 0.035) return;
      cache.speed = v;
      fx.style.setProperty('--fx-speed', v.toFixed(3));
    },

    setOuch(n) {
      const prev = cache.ouch;
      for (let i = 0; i < icons.length; i += 1) {
        icons[i].classList.toggle('spent', i >= n);
        if (prev !== null && i >= prev && i < n) {
          icons[i].classList.remove('pop');
          void icons[i].offsetWidth;
          icons[i].classList.add('pop');
        }
      }
      el.ouchBlock.classList.toggle('empty', n === 0);
      cache.ouch = n;
    },

    setTimerLabel(which) {
      if (label === which) return;
      label = which;
      el.timerLabel.textContent = LABELS[which] || LABELS.turn;
    },

    setTimer(seconds, max = CONFIG.turn.outOfOuchGrace) {
      if (seconds === null) {
        if (cache.timer !== null) {
          el.timerBlock.classList.add('hidden');
          cache.timer = null;
        }
        return;
      }
      el.timerBlock.classList.remove('hidden');
      const clamped = Math.max(0, seconds);
      const text = clamped.toFixed(1);
      if (cache.timer !== text) {
        el.timerValue.textContent = text;
        el.timerFill.style.width = `${(clamped / max) * 100}%`;
        cache.timer = text;
      }
      el.timerValue.classList.toggle('urgent', clamped <= 5);
    },

    /**
     * The challenge strip: cup, game, what to do, where the run stands and the
     * clock. `data` is null when the run is over, or when this page is not a
     * challenge at all.
     */
    setChallenge(data) {
      if (!el.chal) return;
      if (!data) {
        if (cache.challenge === null) return;
        el.chal.classList.add('hidden');
        if (el.banner) el.banner.classList.add('hidden');
        cache.challenge = null;
        return;
      }
      const time = Math.max(0, data.time || 0).toFixed(1);
      const sig = `${data.cup}|${data.name}|${data.goal}|${data.rule || ''}|${data.progress}|${data.extra || ''}|${time}|${data.throws}|${data.clockNote || ''}|${data.ptsNote || ''}|${data.fill}|${data.aiming ? 'a' : 'r'}`;
      if (cache.challenge === sig) return;
      cache.challenge = sig;
      // Before the throw the big objective banner takes the top of the screen
      // and the live strip steps aside, so the two never stack or cover the sling.
      const aiming = !!data.aiming;
      el.chal.classList.toggle('hidden', aiming);
      el.chal.classList.toggle('is-aim', aiming);
      if (el.banner) {
        el.banner.classList.toggle('hidden', !aiming);
        if (aiming) {
          if (el.cbKicker) el.cbKicker.textContent = `${data.cup} · ${data.name}`;
          if (el.cbGoal) el.cbGoal.textContent = data.goal;
          if (el.cbRule) {
            el.cbRule.textContent = data.rule || '';
            el.cbRule.classList.toggle('hidden', !data.rule);
          }
          if (el.cbMeta) {
            el.cbMeta.textContent = `${data.throws} · ${data.clockNote || 'CLOCK STARTS ON YOUR FIRST LAUNCH'}`;
          }
        }
      }
      el.chalCup.textContent = data.cup;
      el.chalThrows.textContent = data.throws;
      el.chalName.textContent = data.name;
      el.chalGoal.textContent = data.goal;
      el.chalProgress.textContent = data.progress;
      if (el.chalExtra) el.chalExtra.textContent = data.extra || '';
      if (el.chalPts) {
        el.chalPts.textContent = data.ptsNote || '';
        el.chalPts.classList.toggle('hidden', !data.ptsNote);
      }
      el.chalTime.textContent = time;
      el.chalTime.classList.toggle('urgent', data.time <= 5);
      el.chalFill.style.width = `${Math.max(0, Math.min(1, data.fill || 0)) * 100}%`;
    },

    setHint(text) {
      if (cache.hint === text) return;
      cache.hint = text;
      el.hint.textContent = text;
      el.hint.classList.toggle('hidden', !text);
    },

    /** Big stamped word for a prop worth showing off: SMASH, TIMBER, SPLOOSH. */
    flash: floaters.flash,

    floater: floaters.floater,
    clearFloaters: floaters.clear,

    /** The end-of-launch X-ray: a gold score, the bones that broke, and the bill. */
    showResults({ turn, reason, score, best = 0, isBest = false, earned = 0, injuries, stats = null }) {
      el.resultsKicker.textContent = `LAUNCH ${turn} · ${reason}`;
      el.resultsBest.textContent = `BEST ${fmt(best)}`;
      if (el.resultsBestStat) el.resultsBestStat.textContent = fmt(best);
      el.resultsFlag.classList.toggle('hidden', !isBest);
      el.results.classList.toggle('newbest', !!isBest);

      // the numbers the launch is remembered by
      const s = stats || {};
      el.resultsDistance.textContent = `${fmt(s.distance || 0)} m`;
      el.resultsImpacts.textContent = fmt(s.impacts || 0);
      el.resultsDestroyed.textContent = fmt(s.destroyed || 0);
      el.resultsCombo.textContent = `x${multText(s.bestCombo || 1)}`;
      // a combo above one is the number worth finding on the scoreboard
      el.resultsCombo.classList.toggle('hot', (s.bestCombo || 1) > 1);
      if (el.resultsBucks) el.resultsBucks.textContent = formatBucks(s.earned ?? earned);
      // Phase 4: show the Ouch Bucks math line by line, and the challenge or
      // trophy payouts beside it, so the total on the card can be checked by eye.
      if (el.resultsBucksMath) {
        el.resultsBucksMath.textContent = '';
        const money = s.runPayout;
        if (money && Array.isArray(money.lines)) {
          const addLine = (label, detail, amount, cls = '') => {
            const row = document.createElement('div');
            row.className = `bucks-line${cls ? ` ${cls}` : ''}`;
            const name = document.createElement('span');
            name.className = 'bucks-label';
            name.textContent = label;
            const math = document.createElement('span');
            math.className = 'bucks-detail';
            math.textContent = detail;
            const value = document.createElement('b');
            value.className = 'bucks-amount';
            value.textContent = `${cls === 'total' ? '' : '+'}${fmt(amount)}`;
            row.append(name, math, value);
            el.resultsBucksMath.appendChild(row);
          };
          for (const line of money.lines) addLine(line.label, line.detail, line.amount);
          const total = s.earned ?? earned;
          const paid = s.runPaid ?? money.total;
          const bonus = Math.max(0, total - paid);
          if (bonus > 0) addLine('CHALLENGES + TROPHIES', 'paid this run', bonus, 'bonus');
          addLine('BUCKS EARNED', 'run total', total, 'total');
        }
      }
      el.resultsImpact.textContent = fmt(s.bestImpact || 0);
      if (el.resultsFractures) el.resultsFractures.textContent = fmt(injuries.count());

      const rows = injuries.list();
      const subtotal = injuries.subtotal ? injuries.subtotal() : rows.reduce((sum, r) => sum + r.cost, 0);
      const ambulance = injuries.ambulance ? injuries.ambulance() : (rows.length ? 850 : 0);
      const bill = injuries.total();
      if (el.resultsBillMath) {
        el.resultsBillMath.textContent = rows.length
          ? `FRACTURES $${fmt(subtotal)} + AMBULANCE $${fmt(ambulance)} = $${fmt(bill)}`
          : '';
      }
      el.injuryRows.textContent = '';
      rows.forEach((row, i) => {
        const li = document.createElement('li');
        li.className = 'injury-row';
        li.dataset.sev = String(row.rank);
        li.style.setProperty('--d', `${0.24 + i * 0.16}s`);
        li.innerHTML = `<span class="injury-bone">${row.label}</span>` +
          `<span class="injury-sev">${row.severity}</span>` +
          `<span class="injury-cost">$${fmt(row.cost)}</span>`;
        el.injuryRows.appendChild(li);
      });
      el.injuryNone.classList.toggle('hidden', rows.length > 0);

      // light up the bones that broke, one after another, with the cracks drawn in
      for (const bone of el.results.querySelectorAll('.bone')) {
        bone.classList.remove('hurt');
        bone.removeAttribute('data-sev');
        bone.style.removeProperty('--d');
      }
      rows.forEach((row, i) => {
        const bone = el.results.querySelector(`.bone[data-bone="${row.bone}"]`);
        if (!bone) return;
        bone.classList.add('hurt');
        bone.dataset.sev = String(row.rank);
        bone.style.setProperty('--d', `${0.18 + i * 0.18}s`);
      });

      el.results.classList.remove('hidden');

      lastResults = {
        turn,
        reason,
        score,
        best,
        isBest,
        rows: rows.map((r) => ({
          bone: r.bone,
          label: r.label,
          rank: r.rank,
          severity: r.severity,
          cost: r.cost,
        })),
        stats: s,
        bill,
        subtotal,
        ambulance,
      };

      // the score rolls up first, the bill lands last
      countTo(el.resultsScore, score, { ms: 1100, delay: 100 });
      countTo(el.resultsBill, bill, {
        ms: 1100,
        delay: 0.6 * 1000 + rows.length * 140,
        format: (n) => `$${fmt(n)}`,
      });
    },

    hideResults() {
      el.results.classList.add('hidden');
    },

    resultsVisible() {
      return !el.results.classList.contains('hidden');
    },

    /** Everything the X-ray is showing, for the share card. */
    resultsData() {
      return lastResults;
    },

    /** Retry: reset the launch and score, and keep the level as it is. */
    onResultsRetry(cb) {
      el.resultsRetry.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.resultsRetry.addEventListener('click', (e) => {
        e.stopPropagation();
        el.resultsRetry.disabled = true;
        try { cb(); } finally { el.resultsRetry.disabled = false; }
      });
    },

    /** Restart: start again at launch 1 with a clean street and score. */
    onResultsRestart(cb) {
      if (!el.resultsRestart) return;
      el.resultsRestart.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.resultsRestart.addEventListener('click', (e) => {
        e.stopPropagation();
        el.resultsRestart.disabled = true;
        try { cb(); } finally { el.resultsRestart.disabled = false; }
      });
    },

    /** Quit: leave the turn and go back to the main menu. */
    onResultsQuit(cb) {
      el.resultsQuit.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.resultsQuit.addEventListener('click', (e) => {
        e.stopPropagation();
        cb();
      });
    },

    /** Share: generate the results image and hand it to the share sheet. */
    onResultsShare(cb) {
      el.resultsShare.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.resultsShare.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (el.resultsShare.disabled) return;
        el.resultsShare.disabled = true;
        try {
          await cb();
        } finally {
          el.resultsShare.disabled = false;
        }
      });
    },

    /** A short line of feedback. It queues, so a launch that finishes two
     *  challenges does not swallow one behind the other. */
    toast(text) {
      enqueue({ kind: 'toast', text });
    },

    /** The big one: a challenge reward stamped across the screen. `tier` tints
     *  it, so a legendary does not look like a difficult one. */
    award({ kicker = 'CHALLENGE COMPLETE', title = '', amount = 0, tier = '' } = {}) {
      enqueue({ kind: 'award', kicker, title, amount, tier });
    },

    showEnd({ turn, launch, total, reason }) {
      el.endKicker.textContent = `LAUNCH ${turn}`;
      el.endReason.textContent = reason;
      el.endLaunch.textContent = fmt(launch);
      el.endTotal.textContent = fmt(total);
      el.end.classList.remove('hidden');
    },

    hideEnd() {
      el.end.classList.add('hidden');
    },

    onAgain(cb) {
      el.again.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.again.addEventListener('click', (e) => {
        e.stopPropagation();
        cb();
      });
    },

    /** Top-left reset: never starts an aim pull, so it stays a plain button. */
    onPause(cb) {
      el.pause.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.pause.addEventListener('click', (e) => {
        e.stopPropagation();
        cb();
      });
    },

    onRetry(cb) {
      el.retry.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.retry.addEventListener('click', (e) => {
        e.stopPropagation();
        cb();
      });
    },

  };
}
