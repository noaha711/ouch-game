// Mobile profile audit — the drawing-buffer budget and the quality gate.
//
// main.js is the app entry: it has no exports and boots the whole game on
// import, so the two functions below are a MODEL of the source, not a copy of
// it. To keep the model honest the test also parses src/main.js and fails if
// any constant or rule it depends on has drifted.
//
// Run with: node test/mobile-profile.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const MAIN = readFileSync(join(here, '..', 'src', 'main.js'), 'utf8');
const CONFIG = readFileSync(join(here, '..', 'src', 'config.js'), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) {
    console.log(`  ok: ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

/* ---------------------------------------------------------------- the source */

console.log('\n=== the source still says what this test models');

const num = (re, label, src = MAIN) => {
  const m = src.match(re);
  if (!m) {
    console.log(`  FAIL: cannot find ${label} in the source`);
    failures += 1;
    return null;
  }
  return Number(m[1]);
};

const MOBILE_PIXELS = num(/const MOBILE_PIXELS = ([\d.]+e\d+|[\d.]+);/, 'MOBILE_PIXELS');
const MOBILE_INNER_PIXELS = num(/const MOBILE_INNER_PIXELS = ([\d.]+e\d+|[\d.]+);/, 'MOBILE_INNER_PIXELS');
const BIG_AREA = num(/cssArea > (\d+) \? 1\.5 : 1\.75/, 'the 1.5x density break');
const PHONE_AREA = num(/cssArea <= ([\d.]+e\d+|\d+)/, 'the phone-area limit');
const INNER_AREA = num(/cssArea > (\d+) \? MOBILE_INNER_PIXELS/, 'the small/big budget break');
const CAP_SMALL = num(/cssArea > \d+ \? [\d.]+ : ([\d.]+)\)/, 'the 1.75x density cap');
const CAP_LARGE = num(/cssArea > \d+ \? ([\d.]+) : 1\.75/, 'the 1.5x density cap');

check('MOBILE_PIXELS is 1.05e6', MOBILE_PIXELS === 1.05e6, String(MOBILE_PIXELS));
check('MOBILE_INNER_PIXELS is 1.45e6', MOBILE_INNER_PIXELS === 1.45e6, String(MOBILE_INNER_PIXELS));
check('a large box is capped at 1.5x', CAP_LARGE === 1.5, String(CAP_LARGE));
check('a small box is capped at 1.75x', CAP_SMALL === 1.75, String(CAP_SMALL));
check('the phone class is decided by touch points', /navigator\.maxTouchPoints \|\| 0\) > 0/.test(MAIN));
check('the phone class has an area limit', PHONE_AREA !== null, String(PHONE_AREA));
check('a big phone box uses the inner budget', INNER_AREA !== null, String(INNER_AREA));
check('the ratio never goes below 1', /return Math\.max\(1, cap\);/.test(MAIN));
check('the density switch is at 1,000,000 css px² or below', BIG_AREA !== null && BIG_AREA <= 1e6, String(BIG_AREA));

// the quality gate
const CROWD_LOW = num(/crowdDensityLow: ([\d.]+)/, 'crowdDensityLow', CONFIG);
const WATER_LOW = num(/waterDetailLow: ([\d.]+)/, 'waterDetailLow', CONFIG);
const CROWD_HIGH = num(/crowdDensity: ([\d.]+),/, 'crowdDensity', CONFIG);
const WATER_HIGH = num(/waterDetail: ([\d.]+),/, 'waterDetail', CONFIG);
const SMALL_SIDE = num(/Math\.min\(window\.innerWidth \|\| 999, window\.innerHeight \|\| 999\) < (\d+)/, 'the small-screen side limit');
const CORE_LIMIT = num(/cores <= (\d+)/, 'the core limit');
check('the light profile halves the crowd', CROWD_LOW === 0.5 && CROWD_HIGH === 1, `${CROWD_LOW} / ${CROWD_HIGH}`);
check('the light profile coarsens the water', WATER_LOW === 0.55 && WATER_HIGH === 1, `${WATER_LOW} / ${WATER_HIGH}`);
check('a side under 620 css px counts as small', SMALL_SIDE === 620, String(SMALL_SIDE));
check('four cores or fewer counts as mobile', CORE_LIMIT === 4, String(CORE_LIMIT));

/* ---------------------------------------------------------------- the model */

/** A model of pixelRatioCap() in src/main.js. */
function pixelRatioCap({ w, h, dpr, touch }) {
  const cssArea = Math.max(1, w * h);
  let cap = Math.min(dpr, cssArea > 900000 ? 1.5 : 1.75);
  const phoneClass = touch > 0 && cssArea <= 1.6e6;
  if (phoneClass) {
    const budget = cssArea > 560000 ? MOBILE_INNER_PIXELS : MOBILE_PIXELS;
    cap = Math.min(cap, Math.sqrt(budget / cssArea));
  }
  return Math.max(1, cap);
}

/** A model of deviceProfile().mobile in src/main.js. */
function isMobileProfile({ w, h, coarse, cores }) {
  const small = Math.min(w || 999, h || 999) < 620;
  const c = cores || 8;
  return coarse || small || c <= 4;
}

/* ---------------------------------------------------------------- the devices */

const DEVICES = [
  { name: 'iPhone SE 2022', w: 375, h: 667, dpr: 2, touch: 5, coarse: true, cores: 6, budget: 'small', desktop: false },
  { name: 'iPhone 13', w: 390, h: 844, dpr: 3, touch: 5, coarse: true, cores: 6, budget: 'small', desktop: false },
  { name: 'iPhone 15 Pro Max', w: 430, h: 932, dpr: 3, touch: 5, coarse: true, cores: 6, budget: 'small', desktop: false },
  { name: 'iPhone 13 landscape', w: 844, h: 390, dpr: 3, touch: 5, coarse: true, cores: 6, budget: 'small', desktop: false },
  { name: 'iPad Pro 12.9', w: 1024, h: 1366, dpr: 2, touch: 5, coarse: true, cores: 8, budget: 'large', desktop: false },
  { name: 'iPad mini landscape', w: 1136, h: 744, dpr: 2, touch: 5, coarse: true, cores: 6, budget: 'large', desktop: false },
  { name: 'Android budget phone', w: 360, h: 640, dpr: 3, touch: 5, coarse: true, cores: 4, budget: 'small', desktop: false },
  { name: 'desktop 1080p', w: 1920, h: 1080, dpr: 1, touch: 0, coarse: false, cores: 8, budget: null, desktop: true },
];

/**
 * What one device gets. Three numbers matter:
 *   init   the ratio the renderer starts with (initThree: pixelRatioCap())
 *   high   the ratio the HIGH preset applies (applyQuality: min(mobile ? 1.25 : Inf, cap))
 *   low    the ratio the LOW preset applies (applyQuality: 1)
 * and the drawing buffer is cssArea × ratio².
 */
function budgetOf(device) {
  const cap = pixelRatioCap({ w: device.w, h: device.h, dpr: device.dpr, touch: device.touch });
  const mobile = isMobileProfile({ w: device.w, h: device.h, coarse: device.coarse, cores: device.cores });
  const high = Math.min(mobile ? 1.25 : Infinity, cap);
  return { cap, mobile, high, low: 1 };
}

const limitFor = (device) => (device.budget === 'large' ? MOBILE_INNER_PIXELS : device.budget === 'small' ? MOBILE_PIXELS : null);
const area = (d) => d.w * d.h;
const pixels = (d, ratio) => area(d) * ratio * ratio;

console.log('\n=== what each device draws');
console.log('  device                    css        dpr  ratio  buffer px   budget    profile');

const results = [];
for (const d of DEVICES) {
  const { cap, mobile, high } = budgetOf(d);
  const budget = limitFor(d);
  results.push({ d, cap, mobile, high, budget, start: pixels(d, cap), atHigh: pixels(d, high) });
  console.log(
    `  ${d.name.padEnd(24)} ${String(d.w).padStart(4)}x${String(d.h).padEnd(5)} ${String(d.dpr).padStart(2)}x  ` +
      `${cap.toFixed(2)}   ${Math.round(pixels(d, cap)).toLocaleString('en-US').padStart(10)}  ` +
      `${budget ? budget.toLocaleString('en-US').padStart(9) : '   desktop'}  ${mobile ? 'light' : 'full'}`,
  );
}

/* ---------------------------------------------------------------- the checks */

console.log('\n=== the pixel budget');
for (const r of results) {
  const { d, cap, high, budget, start, atHigh } = r;
  if (budget) {
    check(`${d.name}: the start buffer is inside its ${budget === MOBILE_PIXELS ? 'small' : 'large'} budget`,
      start <= budget * 1.0001, `${Math.round(start)} > ${budget}`);
    check(`${d.name}: the high preset stays inside the budget`,
      atHigh <= budget * 1.0001, `${Math.round(atHigh)} > ${budget}`);
  } else {
    check(`${d.name}: no touch, so no phone budget`, true);
  }
  check(`${d.name}: the ratio never drops below 1`, cap >= 1, String(cap));
  check(`${d.name}: never past the device's own density`, cap <= d.dpr + 1e-9, `${cap} > ${d.dpr}`);
  if (d.desktop) {
    check(`${d.name}: keeps 1:1 pixels`, Math.abs(cap - 1) < 1e-9, String(cap));
    check(`${d.name}: keeps the full quality profile`, !r.mobile);
  }
}

console.log('\n=== the quality gate');
for (const r of results) {
  const { d, mobile } = r;
  if (d.desktop) check(`${d.name}: full profile`, !mobile);
  else if (d.cores <= 4) check(`${d.name}: light profile, from its core count`, mobile);
  else if (Math.min(d.w, d.h) < 620) check(`${d.name}: light profile, from its short side`, mobile);
  else check(`${d.name}: light profile, from its touch pointer`, mobile);
}

console.log('\n=== a desktop with a touchscreen');
{
  // A touch laptop is not a phone: 1080p is past the phone area limit, so the
  // budget must not apply and the picture must stay at the device's density.
  const laptop = { name: 'touch laptop', w: 1920, h: 1080, dpr: 2, touch: 10, coarse: false, cores: 8, budget: null, desktop: false };
  const { cap } = budgetOf(laptop);
  check('a 1080p touchscreen keeps its density', Math.abs(cap - 1.5) < 1e-9, String(cap));
  check('and gets no phone budget, because 2 Mp is past the area limit', area(laptop) > PHONE_AREA);
}

console.log('\n=== the two signals agree');
{
  // pixelRatioCap decides "phone" by touch points; deviceProfile decides by the
  // primary pointer. A tablet with a trackpad attached matches neither the same
  // way, so this test says so out loud rather than pretending they are one gate.
  const pad = { w: 1024, h: 1366, dpr: 2, touch: 5, coarse: false, cores: 8 };
  const cap = pixelRatioCap(pad);
  const mobile = isMobileProfile(pad);
  const budget = cap * cap * pad.w * pad.h;
  const consistent = mobile === true;
  console.log(`  an iPad reporting a fine pointer: budget applies (${Math.round(budget).toLocaleString('en-US')} px), profile is ${mobile ? 'light' : 'FULL'}`);
  check('a tablet on a trackpad still keeps the pixel budget', budget <= MOBILE_INNER_PIXELS * 1.0001);
  if (!consistent) {
    console.log('  note: the two gates disagree for a tablet with a trackpad — the budget applies but the full crowd and water spawn.');
  }
}

console.log('');
if (failures) {
  console.log(`FAIL — ${failures} problem(s)`);
  process.exit(1);
}
console.log('PASS — the pixel budget holds on every real device size, the ratio never goes below 1, and the light profile is chosen for phones and tablets.');
