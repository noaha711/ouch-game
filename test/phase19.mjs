// Phase 19: gameplay text floats over the world without a plate.
//
// The checks cover the CSS contract for transient HUD text, the live combo
// meter's multiplier and progress bar, the floater merge/stagger layer, and the
// score/combo log snapshot saved before the visual change.

import { readFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import { createScoring } from '../src/scoring.js';
import { createImpactLog } from '../src/impactLog.js';
import { createFloaterLayer, FLOATER_TIMING } from '../src/hud.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

/* ------------------------------------------------------------ fake floater DOM */

function fakeDom() {
  const children = [];
  const container = {
    children,
    appendChild(node) { children.push(node); return node; },
  };
  const doc = {
    createElement() {
      return {
        className: '',
        textContent: '',
        style: { animation: '', left: '', top: '', color: '' },
        offsetWidth: 0,
        remove() {
          const at = children.indexOf(this);
          if (at >= 0) children.splice(at, 1);
        },
      };
    },
  };
  return { container, doc };
}

function fakeClock() {
  let t = 0;
  let nextId = 0;
  const timers = new Map();
  return {
    now: () => t,
    schedule(fn, ms) {
      nextId += 1;
      timers.set(nextId, { fn, due: t + ms });
      return nextId;
    },
    cancel(id) { timers.delete(id); },
    advance(ms) {
      t += ms;
      const due = [...timers.entries()].filter(([, x]) => x.due <= t).sort((a, b) => a[1].due - b[1].due);
      for (const [id, timer] of due) {
        if (!timers.has(id)) continue;
        timers.delete(id);
        timer.fn();
      }
    },
    pending: () => timers.size,
  };
}

function layerFor(options = {}) {
  const dom = fakeDom();
  const clock = fakeClock();
  const layer = createFloaterLayer(dom.container, {
    doc: dom.doc,
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    random: () => 0.5,
    ...options,
  });
  return { ...dom, clock, layer };
}

/* -------------------------------------------------------------- merge / timing */

{
  const { container, clock, layer } = layerFor();
  const first = layer.floater('+120', 100, 200, 'score');
  clock.advance(120);
  const again = layer.floater('+120', 400, 500, 'score');
  ok(again === first, 'an identical score hit inside the merge window reuses the live floater');
  ok(container.children.length === 1, 'merged identical hits leave one message on screen');
  ok(first.style.left === '100px' && first.style.top === '200px', 'a merged hit keeps the live position');
  clock.advance(1180);
  ok(container.children.length === 1, 'the merge extends the live message past its original expiry');
  clock.advance(80);
  ok(container.children.length === 0, 'the merged message still fades on its own timer');

  const a = layer.floater('+120', 100, 200, 'score');
  clock.advance(FLOATER_TIMING.mergeMs + 20);
  const b = layer.floater('+120', 100, 200, 'score');
  ok(a !== b && container.children.length === 2, 'the same number after the merge window is a new hit');
  clock.advance(FLOATER_TIMING.floaterMs);
  ok(container.children.length === 0, 'every floater expires after its own visible time');
  ok(clock.pending() === 0, 'floater timers clean themselves up');
}

/* ----------------------------------------------------------- stagger / distinct */

{
  const { container, clock, layer } = layerFor();
  const a = layer.floater('BONE CRACK', 100, 200, 'combo');
  const b = layer.floater('SPLASH', 100, 200, 'combo');
  const c = layer.floater('BIG HIT', 100, 200, 'combo');
  ok(container.children.length === 3, 'distinct messages in one burst each get their own text');
  ok(a.style.left === '100px' && a.style.top === '200px', 'the first distinct message sits on the hit');
  ok(b.style.left !== a.style.left && b.style.top !== a.style.top, 'the second distinct message is staggered');
  ok(c.style.left !== b.style.left && c.style.top !== b.style.top, 'the third distinct message takes another lane');
  ok([a, b, c].map((n) => Math.abs(parseInt(n.style.top, 10) - 200)).every((d) => d <= 54),
    'stagger offsets stay small enough to keep the target and character visible');
  ok([a, b, c].map((n) => Math.abs(parseInt(n.style.left, 10) - 100)).every((d) => d <= 40),
    'horizontal stagger stays narrow enough to keep the aim area clear');
  ok(a.textContent === 'BONE CRACK' && b.textContent === 'SPLASH' && c.textContent === 'BIG HIT',
    'staggering keeps the actual hit wording');

  const sameWordOtherKind = layer.floater('SPLASH', 100, 200, 'score');
  ok(sameWordOtherKind !== b && container.children.length === 4, 'the same word in a different event kind stays separate');
  clock.advance(FLOATER_TIMING.floaterMs + 10);
  ok(container.children.length === 0, 'the burst clears completely');
}

/* ------------------------------------------------------------- stamped words */

{
  const { container, clock, layer } = layerFor();
  const first = layer.flash('CHAIN ×2!', 200, 120, '#ffb02e');
  ok(first.className === 'floater flash', 'a stamped chain word uses the flash floater class');
  ok(first.style.color === '#ffb02e', 'a stamped word keeps its own event colour');
  clock.advance(100);
  const again = layer.flash('CHAIN ×2!', 200, 120, '#ffb02e');
  ok(again === first && container.children.length === 1, 'identical chain stamps in a short beat merge');
  const next = layer.flash('CHAIN ×3!', 200, 120, '#ffb02e');
  ok(next !== first && container.children.length === 2, 'a bigger chain stamp is staggered as a distinct message');
  clock.advance(FLOATER_TIMING.flashMs + 10);
  ok(container.children.length === 0, 'a stamped word expires after its own visible time');
}

/* --------------------------------------------------------------------- cap */

{
  const { container, layer } = layerFor();
  for (let i = 0; i < 32; i += 1) layer.floater(`+${100 + i}`, 100, 200, 'score');
  ok(container.children.length === FLOATER_TIMING.max, 'the floater layer keeps its 26-node cap');
  ok(container.children[0].textContent === '+106', 'the oldest messages are dropped first at the cap');
  ok(createFloaterLayer(null).floater('+1', 0, 0) === null, 'a missing container is safe');
}

/* ------------------------------------------------------ CSS: transient HUD text */

const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [];
{
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(clean))) {
    rules.push({ selector: m[1].trim().replace(/\s+/g, ' '), body: m[2].trim() });
  }
}
const target = /\.(floater|score-notice|combo-mult|combo-count)\b/;
const transient = rules.filter((r) => target.test(r.selector));
ok(transient.length >= 8, `the transient HUD rules are present (${transient.length})`);

for (const rule of transient) {
  const label = rule.selector;
  const b = rule.body;
  ok(!/padding-box|border-box/.test(b), `${label}: no dark padding-box or rainbow border-box`);
  ok(!/background-image|background-clip|-webkit-text-fill-color|text-fill-color/.test(b),
    `${label}: no gradient/background-clip text layer`);
  for (const m of b.matchAll(/(?:^|;)\s*background\s*:\s*([^;]+)/g)) {
    ok(/^none$/.test(m[1].trim()), `${label}: background is none (${m[1].trim()})`);
  }
  for (const m of b.matchAll(/(?:^|;)\s*border\s*:\s*([^;]+)/g)) {
    ok(/^(0|none)$/.test(m[1].trim()), `${label}: no enclosing border (${m[1].trim()})`);
  }
  for (const m of b.matchAll(/(?:^|;)\s*border-radius\s*:\s*([^;]+)/g)) {
    ok(/^0$/.test(m[1].trim()), `${label}: no pill radius (${m[1].trim()})`);
  }
  for (const m of b.matchAll(/(?:^|;)\s*padding\s*:\s*([^;]+)/g)) {
    ok(/^0$/.test(m[1].trim()), `${label}: no extra box padding (${m[1].trim()})`);
  }
  for (const m of b.matchAll(/(?:^|;)\s*box-shadow\s*:\s*([^;]+)/g)) {
    ok(/^none$/.test(m[1].trim()), `${label}: no box shadow (${m[1].trim()})`);
  }
  ok(!/currentColor/.test(b), `${label}: no coloured glow or outline`);
}

const ruleFor = (selector) => rules.filter((r) => r.selector.split(',').map((s) => s.trim()).includes(selector)).pop();
const baseFloater = ruleFor('.floater');
ok(baseFloater && /font-weight:\s*900/.test(baseFloater.body), 'gameplay floaters use bold letters');
ok(baseFloater && /font-style:\s*italic/.test(baseFloater.body), 'gameplay floaters use slightly angled letters');
ok(baseFloater && /text-shadow:[^;]*#000/.test(baseFloater.body) && !/currentColor/.test(baseFloater.body),
  'gameplay floaters use a small neutral text shadow');
ok(/#floaters\s*\{[^}]*pointer-events:\s*none/.test(clean), 'the floater layer never catches taps or blocks the aim line');

const noticeBase = ruleFor('.score-notice');
ok(noticeBase && /font-style:\s*italic/.test(noticeBase.body) && /font-weight:\s*900/.test(noticeBase.body),
  'score notices keep bold angled glyphs');
ok(noticeBase && /text-shadow:[^;]*#000/.test(noticeBase.body) && !/currentColor/.test(noticeBase.body),
  'score notices use a neutral shadow instead of a coloured glow');

const lateScore = rules.filter((r) => r.selector === '.score').pop();
ok(lateScore && !/padding-box|border-box|linear-gradient/.test(lateScore.body), 'the persistent score slot has no dark rainbow plate');
ok(ruleFor('.floater.dmg').body.includes('#ff8f7a'), 'damage numbers keep their colour on the glyphs');
ok(ruleFor('.floater.mult').body.includes('#9be7ff'), 'multiplier numbers keep their colour on the glyphs');
ok(ruleFor('.floater.refund').body.includes('var(--amber)'), 'OUCH refunds keep their amber colour');
ok(ruleFor('.floater.spend').body.includes('#ffd9a1'), 'OUCH costs keep their warm colour');
ok(ruleFor('.floater.combo').body.includes('#7df0c6'), 'combo floaters keep their mint colour');
ok(ruleFor('.score-notice.combo').body.includes('#9be7ff'), 'score notice tones keep their palette');

const comboMultRules = rules.filter((r) => r.selector.split(',').map((s) => s.trim()).includes('.combo-mult'));
ok(comboMultRules.some((r) => r.body.includes('#7df0c6')), 'the live multiplier keeps its readable mint colour');
ok(comboMultRules.some((r) => /font-style:\s*italic/.test(r.body)), 'the live multiplier is bold and angled');
const comboCount = ruleFor('.combo-count');
ok(comboCount && /color:/.test(comboCount.body), 'the live hit count keeps its own readable colour');
ok(rules.some((r) => r.selector === '.combo-bar' && /height:\s*5px/.test(r.body)), 'the combo timer bar keeps its real height');
ok(rules.some((r) => r.selector === '.combo-bar' && /background:/.test(r.body)), 'the combo timer bar keeps a visible track');
ok(rules.some((r) => r.selector === '.combo-bar i' && /linear-gradient/.test(r.body)), 'the combo timer bar keeps a visible fill');
ok(rules.some((r) => r.selector === '.bar' && /height:/.test(r.body)), 'the turn timer bar stays intact');
const hudSrc = readFileSync(new URL('../src/hud.js', import.meta.url), 'utf8');
ok(hudSrc.includes('el.comboFill.style.width ='), 'the combo bar is driven by the real combo window');
ok(hudSrc.includes('el.timerFill.style.width ='), 'the turn timer bar is driven by the real clock');
ok(hudSrc.includes('createFloaterLayer(el.floaters)'), 'the HUD uses the merge/stagger floater layer');

// Store, menu and button borders are out of scope and stay as they were.
ok(rules.some((r) => r.selector === '.retry' && /padding-box/.test(r.body) && /border-box/.test(r.body)),
  'button borders keep their rainbow edge');
ok(css.includes('#shop-sheet[data-rarity="common"] #shop-sheet-confirm'), 'store confirmation borders stay intact');
ok(rules.some((r) => r.selector.includes('#launch-sheet .launch-kicker') && /border-box/.test(r.body)),
  'menu launch sheet borders stay intact');

/* ------------------------------------------- score and combo log: before / after */

const before = JSON.parse(readFileSync(new URL('../files/phase19/score-log-before.json', import.meta.url), 'utf8'));
const s = createScoring(CONFIG);
s.reset({ x: 0, y: 2, z: 0 });
const log = createImpactLog({ minSpeed: 1.4, merge: 0.12 });
log.reset({ time: 0, at: { x: 0, y: 2, z: 0 } });
const stepsOut = [];
let total = 0;
const steps = [
  ['impact', { time: 0.2, id: 'a', type: 'crate', speed: 8, strength: 0.7 }],
  ['impact', { time: 0.5, id: 'b', type: 'crate', speed: 10, strength: 1.2 }],
  ['impact', { time: 0.8, id: 'c', type: 'bin', speed: 9, strength: 0.9 }],
  ['chain', { time: 1.0, key: 'a|b' }],
  ['impact', { time: 1.1, id: 'car', type: 'car', speed: 12, strength: 1.9, isVehicle: true }],
  ['beat', { time: 1.3, points: 200, strength: 0.7 }],
  ['impact', { time: 1.4, id: 'd', type: 'cone', speed: 7, strength: 0.6 }],
];
for (const [kind, ev] of steps) {
  const r = kind === 'impact' ? s.impact(ev) : kind === 'chain' ? s.chain(ev) : s.beat(ev);
  total += r.points;
  log.note({
    time: ev.time,
    kind: kind === 'chain' ? 'chain' : kind === 'beat' ? 'water' : 'prop',
    id: ev.id || ev.key || null,
    name: ev.type || kind,
    speed: ev.speed || 8,
    strength: ev.strength || 1,
    points: r.points,
    multiplier: r.multiplier || s.comboState(ev.time).multiplier || 1,
    combo: r.comboCount || s.comboState(ev.time).count || 0,
    at: { x: 0, y: 0, z: 0 },
  });
  stepsOut.push({
    step: kind,
    time: ev.time,
    points: r.points,
    total,
    multiplier: r.multiplier,
    comboCount: r.comboCount,
    notice: r.notice,
  });
}
const cs = s.comboState(1.4);
const after = {
  steps: stepsOut,
  combo: { active: cs.active, count: cs.count, multiplier: cs.multiplier, fraction: Math.round(cs.fraction * 1000) / 1000 },
  summary: log.summary(),
};
ok(JSON.stringify(after) === JSON.stringify(before),
  'the score and combo log are byte-for-byte identical to the pre-change snapshot');
ok(after.summary.points === 21758 && after.summary.bestCombo === 3.5 && after.combo.multiplier === 3.5,
  'the spot totals stay at 21,758 points and x3.5 combo');

if (failures === 0) console.log('OK: Phase 19 floaters float without plates, merge and stagger cleanly, and the score log is unchanged');
else {
  console.log(`FAILED: ${failures} Phase 19 check(s)`);
  process.exitCode = 1;
}
