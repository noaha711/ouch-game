// Time of day, saved per-level bests, lifetime stats counters and wallet earned.
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const eq = (a, b, m) => ok(a === b, `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

const { timeForLevel, presetFor } = await import('../src/timeOfDay.js');
const { readBest, writeBest, bestKey } = await import('../src/bests.js');
const { createWallet } = await import('../src/wallet.js');
const { createCareer } = await import('../src/career.js');

// --- time of day: fixed per level ----------------------------------------------
eq(timeForLevel('downtown'), 'day', 'the street is always daytime');
eq(timeForLevel('waterpark'), 'day', 'the water park is always daytime');
eq(timeForLevel('themepark'), 'night', 'the theme park is always night');
eq(timeForLevel('unknown'), 'day', 'an unknown level falls back to day');
const mem = () => {
  const m = new Map();
  return {
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => m.set(k, v),
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
  };
};

const day = presetFor('day', { base: { bg: 1, skyTint: 0xffffff } });
eq(day.bg, 1, 'day keeps the level base exactly');
eq(day.nightSky, false, 'the night sky is off in the day');
const night = presetFor('night', { base: { bg: 1 } });
eq(night.keyColor, 0xb2c8ff, 'night uses the moon key');
eq(presetFor('night', { isTheme: true }).nightSky, true, 'the theme park keeps its own night sky at night');
eq(presetFor('day', { isTheme: true }).nightSky, false, 'the theme park day preset hides the night sky');

// --- per-level bests -----------------------------------------------------------
const bests = mem();
eq(readBest('waterpark', bests), 0, 'no best on a fresh device');
eq(writeBest('waterpark', 12345.6, bests), 12346, 'a best is saved rounded');
eq(readBest('waterpark', bests), 12346, 'the same best reads back');
eq(readBest('themepark', bests), 0, 'each level keeps its own best');
eq(bestKey('downtown'), 'ouch.best.downtown', 'the key is per level');
eq(writeBest('downtown', 0, bests), 0, 'a zero score does not set a best');
eq(readBest('downtown', bests), 0, 'and no best is stored');
eq(readBest('downtown', { getItem: () => { throw new Error('no'); } }), 0, 'blocked storage reads as zero');
// a damaged best recovers from its backup; old single-key saves still read
{
  const b = mem();
  writeBest('waterpark', 12345.6, b);
  eq(b.getItem('ouch.best.waterpark.bak'), '12346', 'a best write keeps a backup copy');
  b.setItem('ouch.best.waterpark', '{oops');
  eq(readBest('waterpark', b), 12346, 'a damaged best recovers from its backup');
  eq(b.getItem('ouch.best.waterpark'), '12346', 'and the damaged primary is repaired');
  const legacy = mem();
  legacy.setItem('ouch.best.downtown', '777');
  eq(readBest('downtown', legacy), 777, 'an old single-key best still reads');
  writeBest('downtown', 800, legacy);
  eq(legacy.getItem('ouch.best.downtown'), '800', 'the next best updates the old key');
  eq(legacy.getItem('ouch.best.downtown.bak'), '800', 'and adds its backup');
}

// --- Ouch Bucks earned lifetime -----------------------------------------------
const walletStore = mem();
const wallet = createWallet({ storage: walletStore });
eq(wallet.earned(), 0, 'nothing earned yet');
ok(wallet.grant('a', 300).ok, 'a payout lands');
ok(wallet.grant('b', 200).ok, 'a second payout lands');
eq(wallet.earned(), 500, 'earned adds every payout');
ok(wallet.grant('a', 300).duplicate, 'a repeat claim is refused');
eq(wallet.earned(), 500, 'a repeat adds nothing');
ok(wallet.spend(100, 'test').ok, 'spending works');
eq(wallet.earned(), 500, 'spending does not lower what was earned');
eq(createWallet({ storage: walletStore }).earned(), 500, 'earned survives a reload');

// --- career totals: props and animals -----------------------------------------
const careerStore = mem();
const career = createCareer({ storage: careerStore });
career.record({ distance: 120, bill: 5000, propsHit: 7, npcRun: 2, animalRun: 3, score: 900 });
const s = career.stats();
eq(s.distance, 120, 'distance adds up');
eq(s.bill, 5000, 'hospital bill adds up');
eq(s.props, 7, 'props hit adds up');
eq(s.npc, 2, 'people hit adds up');
eq(s.animals, 3, 'animals hit adds up');
eq(s.launches, 1, 'the launch is counted');

console.log(failures === 0
  ? 'OK: time of day, per-level bests and lifetime stats all check out'
  : `FAILED: ${failures} stats check(s)`);
if (failures) process.exit(1);
