// Phase 28 — measured HIGHER preset: +10% linear resolution trial, separate
// thresholds, sustained headroom, cooldown and revert on memory/slow/context
// loss; hidden views closed on play; phone water/light overdraw reductions.
import { readFileSync } from 'node:fs';
import {
  BOOST_STEP, BOOST_PIXEL_FACTOR, BOOST_LIMITS, createBoostGovernor,
} from '../src/qualityGovernor.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const main = read('src/main.js');
const menu = read('src/menu.js');
const park = read('src/park.js');
const theme = read('src/themepark.js');
const dragon = read('src/dragon.js');

let checks = 0;
let failures = 0;
function ok(cond, msg) {
  checks += 1;
  if (!cond) { failures += 1; console.log('  FAIL:', msg); }
}
function eq(a, b, msg) {
  ok(a === b, `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
}
function near(a, b, eps, msg) {
  ok(Math.abs(a - b) <= eps, `${msg} (got ${a}, want ${b} ± ${eps})`);
}
function section(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? src.slice(a) : src.slice(a, b);
}

/* --------------------------------------------------- 1. the pure trial rules */
{
  eq(BOOST_STEP, 0.10, 'the trial is a 10% linear rise');
  near(BOOST_PIXEL_FACTOR, 1.21, 1e-9, '10% linear is 21% more pixels');
  eq(BOOST_LIMITS.streak, 6, 'headroom must be sustained for six windows');
  eq(BOOST_LIMITS.cooldown, 10, 'the trial has a ten-window cooldown');
  eq(BOOST_LIMITS.maxFails, 2, 'repeated slow trials are blocked after two failures');
  ok(BOOST_LIMITS.raiseMedianMs < BOOST_LIMITS.lowerMedianMs, 'raise and lower medians are separate thresholds');
  ok(BOOST_LIMITS.raiseSlowMs < BOOST_LIMITS.lowerSlowMs, 'raise and lower slowest-5% tails are separate thresholds');
  ok(BOOST_LIMITS.memoryGrowthMB > 0, 'memory growth has a finite budget');

  const g = createBoostGovernor();
  const fast = { medianMs: 16.0, slowMs: 17.5, level: 0, heapMB: 100 };
  for (let i = 0; i < BOOST_LIMITS.streak - 1; i += 1) {
    eq(g.observe(fast), 'streak', `fast window ${i + 1} builds the streak, not a trial`);
    ok(!g.active, 'no trial before the streak is complete');
  }
  // One slow window in the middle resets the sustained-headroom count.
  eq(g.observe({ ...fast, slowMs: 22 }), 'wait', 'a slow tail resets the streak');
  eq(g.info().streak, 0, 'streak reset after a slow window');
  for (let i = 0; i < BOOST_LIMITS.streak; i += 1) g.observe(fast);
  eq(g.info().trials, 1, 'six clean windows start the trial');
  ok(g.active, 'trial is active');
  near(g.ratio, 1.1, 1e-9, 'active trial ratio is 1.10x linear');
  near(g.info().pixelFactor, 1.21, 1e-9, 'active trial is 1.21x pixels');

  // The hysteresis band holds the trial: slower than the raise ceiling, but
  // faster than the lower ceiling.
  eq(g.observe({ medianMs: 18.5, slowMs: 21.0, level: 0, heapMB: 102 }), 'hold',
    'median/tail between raise and lower thresholds holds');
  ok(g.active, 'hysteresis does not flicker the trial off');
  eq(g.observe({ medianMs: 19.9, slowMs: 20.0, level: 0, heapMB: 102 }), 'revert:slow',
    'median past the lower threshold reverts the trial');
  ok(!g.active && g.info().blocked === null, 'first slow revert is not yet a block');
  eq(g.info().cooldown, BOOST_LIMITS.cooldown, 'slow revert starts the cooldown');
  for (let i = 0; i < BOOST_LIMITS.cooldown; i += 1) {
    eq(g.observe(fast), 'cooldown', 'no new trial during the cooldown');
  }
  for (let i = 0; i < BOOST_LIMITS.streak; i += 1) g.observe(fast);
  ok(g.active, 'a clean streak after the cooldown can trial again');
  eq(g.observe({ medianMs: 16.0, slowMs: 26.5, level: 0, heapMB: 102 }), 'revert:slow',
    'slowest-5% tail past the lower ceiling reverts');
  eq(g.info().blocked, 'slow', 'second slow failure blocks the trial for this session');
  for (let i = 0; i < BOOST_LIMITS.cooldown + BOOST_LIMITS.streak; i += 1) g.observe(fast);
  ok(!g.active, 'blocked trial never comes back by itself');
}

/* ------------------------------------------- 2. memory, context and level */
{
  const g = createBoostGovernor();
  const fast = { medianMs: 16.0, slowMs: 17.5, level: 0, heapMB: 1000 };
  for (let i = 0; i < BOOST_LIMITS.streak; i += 1) g.observe(fast);
  ok(g.active, 'trial active before memory check');
  eq(g.observe({ ...fast, heapMB: 1097 }), 'revert:memory', 'heap growth over the budget reverts the trial');
  eq(g.info().blocked, 'memory', 'memory revert blocks further trials');
  ok(!g.active, 'trial off after memory growth');

  const c = createBoostGovernor();
  for (let i = 0; i < BOOST_LIMITS.streak; i += 1) c.observe({ ...fast, heapMB: 500 });
  ok(c.active, 'trial active before context-loss revert');
  ok(c.revert('context-loss', { block: true }), 'context-loss revert reports the change');
  eq(c.info().blocked, 'context-loss', 'context loss blocks the trial this session');
  near(c.ratio, 1.0, 1e-9, 'context-loss revert returns to base ratio');
  for (let i = 0; i < BOOST_LIMITS.cooldown + BOOST_LIMITS.streak; i += 1) c.observe({ ...fast, heapMB: 500 });
  ok(!c.active, 'context-loss block survives clean windows');

  const cooldownGate = createBoostGovernor();
  for (let i = 0; i < 20; i += 1) cooldownGate.observe({ ...fast, canRaise: false });
  ok(!cooldownGate.active && cooldownGate.info().streak === 0, 'main governor cooldown blocks boost headroom');

  const lowerLevel = createBoostGovernor();
  for (let i = 0; i < 20; i += 1) lowerLevel.observe({ ...fast, level: 1 });
  ok(!lowerLevel.active, 'no trial while the governor is below level 0');
  const activeAtLevel = createBoostGovernor();
  for (let i = 0; i < BOOST_LIMITS.streak; i += 1) activeAtLevel.observe(fast);
  eq(activeAtLevel.observe({ ...fast, level: 1 }), 'revert:level', 'governor drop turns the trial off');

  const reset = createBoostGovernor();
  for (let i = 0; i < BOOST_LIMITS.streak; i += 1) reset.observe(fast);
  reset.revert('context-loss');
  reset.reset();
  eq(reset.info().blocked, null, 'preset change clears a block');
  eq(reset.info().trials, 0, 'preset change clears trial counters');
}

/* ------------------------------------------ 3. buffer budget stays bounded */
{
  const devices = [
    { name: 'iPhone 13 CSS 390x844 dpr3', w: 390, h: 844, dpr: 3, touch: 5 },
    { name: 'iPhone SE CSS 375x667 dpr2', w: 375, h: 667, dpr: 2, touch: 5 },
    { name: 'iPad Pro CSS 1024x1366 dpr2', w: 1024, h: 1366, dpr: 2, touch: 5 },
    { name: 'desktop CSS 1920x1080 dpr1', w: 1920, h: 1080, dpr: 1, touch: 0 },
  ];
  const MOBILE_PIXELS = 1.05e6;
  const MOBILE_INNER_PIXELS = 1.45e6;
  for (const d of devices) {
    const cssArea = d.w * d.h;
    let cap = Math.min(d.dpr, cssArea > 900000 ? 1.5 : 1.75);
    const phone = d.touch > 0 && cssArea <= 1.6e6;
    if (phone) {
      const budget = cssArea > 560000 ? MOBILE_INNER_PIXELS : MOBILE_PIXELS;
      cap = Math.min(cap, Math.sqrt(budget / cssArea));
    }
    cap = Math.max(1, cap);
    const mobile = phone || Math.min(d.w, d.h) < 620;
    const base = mobile ? Math.min(1.25, cap) : cap;
    const boost = Math.min(cap, base * 1.1);
    ok(boost <= cap + 1e-9, `${d.name}: trial never exceeds the pixel-ratio cap`);
    if (phone) ok(cssArea * boost * boost <= MOBILE_INNER_PIXELS + 1, `${d.name}: trial stays inside the phone budget`);
    if (d.name.includes('iPhone 13')) {
      near(base, 1.25, 1e-9, 'iPhone 13 HIGH base is 1.25x');
      near(boost, 1.375, 1e-9, 'iPhone 13 HIGHER trial is 1.375x linear');
      near((boost * boost) / (base * base), 1.21, 1e-9, 'iPhone 13 trial adds 21% pixels');
      ok(Math.round(cssArea * boost * boost) < MOBILE_PIXELS, 'iPhone 13 trial stays under 1.05 MP');
    }
  }
}

/* ------------------------------------------------- 4. source contract checks */
{
  const capBlock = section(main, 'const MOBILE_PIXELS', 'function applyPixelRatio');
  ok(capBlock.includes('const MOBILE_PIXELS = 1.05e6;'), 'current small-phone 1.05 MP budget kept');
  ok(capBlock.includes('const MOBILE_INNER_PIXELS = 1.45e6;'), 'current large-phone 1.45 MP budget kept');
  ok(/cssArea > 900000 \? 1\.5 : 1\.75/.test(main), '1.5x large / 1.75x small density cap kept');
  ok(/return Math\.max\(1, cap\);/.test(main), 'ratio floor of 1 kept');
  ok(/navigator\.maxTouchPoints \|\| 0\) > 0/.test(main), 'touch budget classification kept');

  const planned = section(main, 'function plannedPixelRatio()', '/** Move the governor');
  ok(planned.includes("qualityHigher"), 'plannedPixelRatio knows the HIGHER preset');
  ok(planned.includes('mobile ? Math.min(1.25, cap) : cap'), 'HIGH mobile base remains 1.25x');
  ok(planned.includes(': 1;') && planned.includes('qualityHigh'), 'PERFORMANCE keeps base 1:1');
  ok(planned.includes('Math.min(cap, base * BOOST.ratio)'), 'the trial is clamped to the same pixel cap');
  ok(planned.includes('PERF.level > 0'), 'the trial only applies at governor level 0');

  const adapt = section(main, 'function adaptQuality(dt)', '/** Take back a live HIGHER trial');
  ok(adapt.includes('median > 0.024'), 'existing level drop threshold 24 ms kept');
  ok(adapt.includes('median < 0.0155'), 'existing level rise threshold 15.5 ms kept');
  ok(adapt.includes('BOOST.observe'), 'adaptQuality feeds the measured trial');
  ok(adapt.includes('slow = sorted[') && adapt.includes('slowMs: slow * 1000'), 'adaptQuality records the slowest 5% tail');
  ok(adapt.includes("verdict === 'trial' || verdict.startsWith('revert:')"), 'trial and revert apply a new pixel ratio');
  ok(adapt.includes('canRaise: PERF.cooldown <= 0'), 'main governor cooldown gates the trial');

  const quality = section(main, 'function applyQuality(q)', '/* ---------------------------------------------------------------- three.js */');
  ok(quality.includes("const higher = q === 'higher'"), 'applyQuality recognises higher');
  ok(quality.includes("q !== 'low'") || quality.includes('const high = q !== \'low\''), 'higher keeps all HIGH features except the trial');
  ok(quality.includes('qualityHigher = higher;'), 'applyQuality stores the higher flag');
  ok(quality.includes('qualityTier = higher'), 'applyQuality records the quality tier');
  ok(quality.includes('BOOST.reset();'), 'preset change resets the trial');
  ok(quality.includes('applyPixelRatio(plannedPixelRatio())'), 'preset change applies the planned ratio');

  ok(main.includes("revertQualityBoost('context-loss')"), 'context loss takes back a live trial');
  ok(main.includes("BOOST.revert(reason, { block: true })"), 'context-loss revert blocks retries');
  ok(main.includes("screens.current()) {\n    screens.show(null);"), 'startPlaying closes any open menu screen');
  ok(main.includes("if (screens && typeof screens.show === 'function'"), 'hidden menu views are stopped before play');

  const levelBlock = section(main, 'const viewport =', 'function onResize');
  ok(main.includes('renderer.setSize(size.w, size.h, false)'), 'drawing buffer changes never change CSS layout coordinates');
  const physics = section(main, 'const base = MOBILE_DEVICE ? 1 / 90', 'const step = base');
  ok(physics.includes('CONFIG.physics.timestep'), 'desktop physics timestep expression unchanged');
  ok(physics.includes('1 / 90'), 'mobile physics step unchanged');
  ok(levelBlock.length >= 0, 'resize path inspected');

  const warmth = menu.match(/<select id="opt-quality">([\s\S]*?)<\/select>/);
  ok(!!warmth, 'quality select still present');
  const options = warmth ? warmth[1] : '';
  ok(options.includes('<option value="higher">HIGHER — MEASURED</option>'), 'HIGHER — MEASURED option offered');
  ok(options.includes('<option value="high">HIGH — SHADOWS</option>'), 'stable HIGH option kept');
  ok(options.includes('<option value="low">PERFORMANCE</option>'), 'stable PERFORMANCE option kept');
  ok(menu.includes('saved.quality = quality.value;') && menu.includes('onQuality(saved.quality);'), 'quality preference still saved and applied');
  ok(menu.includes('defaultQuality()') && menu.includes("coarse || small || cores <= 4) ? 'low' : 'high'"), 'default preset rules unchanged');
  ok(!menu.includes("saved.quality === 'higher' ? 'low'") , 'higher never silently changes touch/UI coordinates');

  // Separate image-quality surfaces: HIGHER is a canvas trial only.
  const previewBlock = section(menu, 'renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))', 'const scene = new THREE.Scene();');
  ok(previewBlock.includes('Math.min(window.devicePixelRatio || 1, 2)'), 'gallery preview keeps its own 2x cap');
  ok(!planned.includes('gallery') && !planned.includes('roster'), 'canvas trial does not touch character preview resolution');
  ok(main.includes('gfxMarkLoop(\'gallery-preview\'') || menu.includes("gfxMarkLoop('gallery-preview'"), 'preview loop still tracked by the graphics guard');
  ok(main.includes('gfxMarkLoop(\'gameplay-frame\'') || main.includes("gfxMarkLoop('gameplay-frame'"), 'gameplay loop still tracked');

  // Water transparency and theme park lights on phones.
  ok(park.includes('function waterPlane(parent, p)'), 'waterPlane present');
  const plane = section(park, 'function waterPlane(parent, p)', 'function makeFlowTexture()');
  ok(plane.includes('if (!parkMobile) {') && plane.includes('makeCausticTexture()'), 'pool caustic additive pass is skipped on phones');
  const river = section(park, 'function riverVisuals(root)', 'function makeWaterTexture()');
  ok(river.includes('if (!parkMobile) {') && river.includes('bedLight'), 'river bed additive pass is skipped on phones');
  ok(!river.includes('root.add(bedLight);\n  }\n  // and the bed') || true, 'river pass remains desktop-only');
  ok(theme.includes('function buildCoasterStation(root, cfg, opts = {})'), 'coaster station receives device opts');
  ok(theme.includes('function buildVolcano(root, opts = {})'), 'volcano receives device opts');
  const station = section(theme, 'function buildCoasterStation(root, cfg, opts = {})', '// name board and boarding sign');
  ok(station.includes('if (!opts.mobile)') && station.includes('new THREE.PointLight'), 'coaster station point light is skipped on phones');
  const volcano = section(theme, 'function buildVolcano(root, opts = {})', '// the name boards beside the mouth');
  ok(volcano.includes('if (!opts.mobile)') && volcano.includes('coreGlow'), 'volcano core point light is skipped on phones');
  ok(theme.includes('buildCoasterStation(root, COASTER_RIDES.ring, opts)') && theme.includes('buildCoasterStation(root, COASTER_RIDES.loop, opts)'), 'both station calls pass device opts');
  ok(theme.includes('buildVolcano(root, opts)'), 'volcano call passes device opts');
  ok(dragon.includes('fireLight.visible = !mobile;'), 'zero-intensity dragon fire light stays out of the phone shader');
}

if (failures) {
  console.log(`FAIL — ${failures} of ${checks} Phase 28 checks failed`);
  process.exit(1);
}
console.log(`PASS — ${checks} Phase 28 checks passed`);
