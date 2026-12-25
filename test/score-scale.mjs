// Score overhaul guard: the numbers now have to feel cartoon-loud. A bad run
// clears five figures, a decent run sits around six, and a packed legendary
// chain reaches the million-point challenge.
import { CONFIG } from '../src/config.js';
import { createScoring } from '../src/scoring.js';

let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); };

function simulate({ hits = 0, destroys = 0, explosions = 0, distance = 85, types = 4, landings = 0 } = {}) {
  const scorer = createScoring(CONFIG);
  scorer.reset({ x: 0, y: 0, z: 0 });
  let total = 0; // every launch starts at zero
  total += scorer.trackDistance({ x: distance, z: 0 });
  for (let i = 0; i < hits; i += 1) {
    const res = scorer.impact({
      time: i * 0.12,
      id: `prop${i}`,
      type: i % types === 0 ? 'foodcart' : 'crate',
      speed: 12,
      strength: 1.2,
    });
    total += res.points;
  }
  for (let i = 0; i < destroys; i += 1) total += scorer.destroyed({ id: `wreck${i}`, strength: 1.4 }).points;
  total += explosions * CONFIG.explosion.bonus;
  // landings pay the same capped beat the game pays: a few, each smaller
  for (let i = 0; i < landings; i += 1) {
    const strength = 1.4;
    const falloff = Math.pow(CONFIG.impact.landingFalloff, i);
    const points = i < CONFIG.impact.landingPaid ? Math.round(strength * CONFIG.impact.landingScore * falloff) : 0;
    total += scorer.beat({ time: i * 0.5, points, strength }).points;
  }
  return { total, summary: scorer.summary() };
}

const bad = simulate({ hits: 2 });
const decent = simulate({ hits: 15 });
const legendary = simulate({ hits: 40, destroys: 15, explosions: 5 });
// the two runs the design is judged on: the longest possible throw with nothing
// hit, and a short throw that takes the street apart
const distanceOnly = simulate({ hits: 0, distance: 95, landings: 6 });
const chainRun = simulate({ hits: 12, destroys: 4, distance: 30, landings: 2 });

console.log(`distance-only run: ${distanceOnly.total.toLocaleString()}`);
console.log(`prop-chain run: ${chainRun.total.toLocaleString()}`);
console.log(`bad run: ${bad.total.toLocaleString()}`);
console.log(`decent run: ${decent.total.toLocaleString()}`);
console.log(`legendary run: ${legendary.total.toLocaleString()}`);

ok(chainRun.total > distanceOnly.total * 4, 'a prop-chain run is worth far more than a pure distance run');
ok(distanceOnly.total < 20000, 'distance alone cannot carry a run');
ok(bad.total > 3000, 'even a bad run earns something');
ok(decent.total >= 80000 && decent.total <= 300000, 'a decent run lands around 100,000');
ok(legendary.total >= CONFIG.score.legendaryTarget, 'a packed legendary run reaches 1,000,000');
ok(legendary.summary.bestCombo >= 15, 'the legendary run is built on a big combo');
ok(bad.summary.bestCombo < decent.summary.bestCombo, 'score growth comes from the combo');

if (failures === 0) console.log('OK: bad, decent and legendary runs land in their scoring bands');
else { console.log(`\n${failures} failure(s)`); process.exitCode = 1; }
