// Phase 11 — score and combos. Pure checks, no physics world: distance, every
// scoring category, the timed combo, the callouts each real event earns, and the
// promise that a one-off bonus can never be paid twice.
import { CONFIG } from '../src/config.js';
import { createScoring, multiplierText } from '../src/scoring.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const cfg = CONFIG.score;
const win = cfg.combo.window;

/* ------------------------------------------------------------ fresh launch */

{
  const s = createScoring(CONFIG);
  s.reset({ x: 0, y: 2, z: 0 });
  const sum = s.summary();
  ok(sum.impacts === 0 && sum.distance === 0 && sum.destroyed === 0, 'a fresh launch has no stats');
  ok(sum.bestCombo === 1 && sum.bestImpact === 0, 'a fresh launch has no combo or best impact');
  ok(s.comboState(0).active === false, 'no combo is running before the first hit');
}

/* -------------------------------------------------------------- water beats */
// Going into water or down a flume is scored by the game itself, not by a prop
// collision, so it is fed in as a beat: it has to extend the combo, be
// multiplied by it, and keep paying once the chain is long.
{
  const s = createScoring(CONFIG);
  s.reset({ x: 0, y: 2, z: 0 });
  const first = s.beat({ time: 0, points: 200 });
  ok(first.qualifying === true, 'a splash starts a combo');
  ok(first.comboCount === 1 && first.multiplier === 1, 'the first beat pays face value');
  ok(first.points === 200, 'a 200 point splash pays 200 the first time');

  const second = s.beat({ time: 0.4, points: 200 });
  ok(second.comboCount === 2 && second.multiplier === 1.5, 'the next beat inside the window adds half a multiplier');
  ok(second.points === 300, 'the splash is multiplied like a hit');
  ok(second.notice !== null, 'a live combo earns its callout');

  const third = s.beat({ time: 0.8, points: 100 });
  ok(third.multiplier === 2 && third.points === 200, 'the multiplier keeps climbing');
  ok(s.comboState(0.9).count === 3, 'the HUD sees the beats in the combo');

  // a beat after the window starts a fresh combo instead of extending the old one
  const later = s.beat({ time: 0.8 + win + 0.1, points: 200 });
  ok(later.comboCount === 1 && later.multiplier === 1, 'a splash after the window starts again');

  // a beat is never paid twice for the same thing: the caller decides when to fire
  const weak = s.beat({ time: 0.8 + win + 0.2, points: 0 });
  ok(weak.points === 0, 'an empty beat pays nothing');
}

/* ---------------------------------------------------------------- distance */

{
  const s = createScoring(CONFIG);
  s.reset({ x: 0, y: 0, z: 0 });
  ok(s.trackDistance({ x: 5, z: 0 }) === 0, 'the free distance zone pays nothing');
  const first = s.trackDistance({ x: 18, z: 0 });
  ok(first === Math.round((18 - cfg.awards.distanceFree) * cfg.awards.distancePerMetre),
    'distance past the free zone pays per metre');
  ok(s.trackDistance({ x: 18, z: 0 }) === 0, 'standing still pays nothing more');
  const further = s.trackDistance({ x: 20, z: 0 });
  ok(further === Math.round((20 - 18) * cfg.awards.distancePerMetre), 'only new ground pays');
  const sum = s.summary();
  ok(sum.distance === 20 && sum.distancePoints === first + further, 'the summary remembers the furthest point');
}

/* ------------------------------------------------- impacts and first-touch */

{
  const s = createScoring(CONFIG);
  s.reset({ x: 0, z: 0 });
  const a = s.impact({ time: 0, id: 'crate1', type: 'crate', speed: 6, strength: 0.6 });
  ok(a.points === cfg.basePoints + cfg.awards.tier.medium + cfg.awards.newObject + cfg.awards.newType,
    'a first medium hit pays base + tier + new object + new type');
  ok(a.multiplier === 1 && a.comboCount === 1, 'the first qualifying hit starts the combo at x1');
  ok(a.newObject && a.newType, 'the hit knows it was the first touch of that object and type');

  const b = s.impact({ time: 1, id: 'crate1', type: 'crate', speed: 11, strength: 1.2 });
  ok(b.multiplier === 1.5 && b.comboCount === 2, 'a second hit inside the window raises the multiplier');
  ok(!b.newObject && !b.newType, 'the same object and type do not pay a one-off bonus twice');
  ok(b.points === Math.round((b.base) * 1.5), 'the combo multiplies the impact points');

  const sum = s.summary();
  ok(sum.impacts === 2 && sum.objectsHit === 1 && sum.uniqueTypes === 1,
    'two hits on one crate are two impacts, one object and one type');
}

/* ------------------------------------------------------------ combo timing */

{
  const s = createScoring(CONFIG);
  s.reset();
  s.impact({ time: 0, id: 'a', type: 'bin', speed: 8, strength: 1.2 });
  s.impact({ time: 0.5, id: 'b', type: 'bin', speed: 8, strength: 1.2 });
  s.impact({ time: 1.0, id: 'c', type: 'bin', speed: 8, strength: 1.2 });
  const c = s.comboState(1.0);
  ok(c.active && c.count === 3 && near(c.multiplier, 2), 'three quick hits build a x2 combo');
  ok(s.summary().bestCombo === 2, 'the highest combo is remembered');
  ok(s.comboState(1.0).fraction > 0.99, 'a fresh hit leaves a full window');
  ok(s.tick(1.0 + win + 0.2) === true, 'the combo ends once the window runs out');
  ok(s.comboState(1.0 + win + 0.2).active === false, 'an expired combo is not shown');
  ok(s.summary().bestCombo === 2, 'ending a combo does not erase the highest one');
  s.impact({ time: 4.2, id: 'd', type: 'bin', speed: 8, strength: 1.2 });
  ok(s.comboState(4.2).count === 1 && s.comboState(4.2).multiplier === 1,
    'a hit after the window starts a brand new combo');
}

/* ---------------------------------------------------------- light touches */

{
  const s = createScoring(CONFIG);
  s.reset();
  const light = s.impact({ time: 0, id: 'cone1', type: 'cone', speed: 4, strength: 0.2 });
  ok(light.comboActive === false && s.comboState(0).active === false, 'a light lean never starts a combo');
  const real = s.impact({ time: 0.4, id: 'crate1', type: 'crate', speed: 9, strength: 1.2 });
  ok(real.comboCount === 1, 'the first real hit starts at one');
}

/* ---------------------------------------------------------------- the cap */

{
  const s = createScoring(CONFIG);
  s.reset();
  // enough hits to reach the cap at the configured step, then several more
  const capHits = Math.ceil((cfg.combo.maxMultiplier - 1) / cfg.combo.step) + 1;
  for (let i = 0; i < capHits + 8; i += 1) {
    s.impact({ time: i * 0.1, id: `p${i}`, type: 'crate', speed: 10, strength: 1.2 });
  }
  const at = (capHits + 7) * 0.1;
  ok(s.comboState(at).multiplier === cfg.combo.maxMultiplier, 'the combo stops at the configured cap');
  ok(multiplierText(2) === '2' && multiplierText(2.5) === '2.5', 'multipliers read cleanly on the HUD');
}

/* --------------------------------------------------- destruction, topples */

{
  const s = createScoring(CONFIG);
  s.reset();
  const big = s.destroyed({ id: 'crate9', strength: 2.0 });
  ok(big.points > 0, 'destroying an object pays');
  ok(big.notice.text === 'WRECKING BALL', 'an extreme destruction earns WRECKING BALL');
  ok(s.destroyed({ id: 'crate9', strength: 2.0 }).points === 0, 'the same object cannot be destroyed twice for points');
  const small = s.destroyed({ id: 'window1', strength: 0.4 });
  ok(small.notice.text === 'SMASH', 'an ordinary break earns SMASH');

  const t1 = s.toppled({ id: 'bin1' });
  const t2 = s.toppled({ id: 'bin1' });
  ok(t1.points > 0 && t2.points === 0, 'a topple pays once per prop');
  const sum = s.summary();
  ok(sum.destroyed === 2 && sum.knockedOver === 1, 'the summary counts distinct wrecks and topples');
}

/* ---------------------------------------------------------------- chains */

{
  const s = createScoring(CONFIG);
  s.reset();
  const a = s.chain({ time: 1, key: 'a|b' });
  const b = s.chain({ time: 1.1, key: 'a|b' });
  ok(a.points > 0 && a.notice.text === 'CHAIN REACTION', 'a chain reaction pays and calls itself out');
  ok(b.points === 0, 'the same pair cannot chain twice');
  ok(s.summary().chains === 1, 'one chain pair is counted once');
}

/* ------------------------------------------------------------ near misses */

{
  const s = createScoring(CONFIG);
  s.reset();
  ok(s.nearMiss({ id: 'lamp1' }).points === cfg.awards.nearMiss, 'a near miss pays');
  ok(s.nearMiss({ id: 'lamp1' }).points === 0, 'the same prop cannot be a near miss twice');
  ok(s.summary().nearMisses === 1, 'near misses are counted once');
}

/* -------------------------------------------------------------- vehicles */

{
  const s = createScoring(CONFIG);
  s.reset();
  const a = s.impact({ time: 0, id: 'car1', type: 'car', speed: 9, strength: 1.9, isVehicle: true });
  ok(a.points > 0, 'hitting a vehicle pays');
  ok(a.notice.text === 'WRECKING BALL', 'a heavy vehicle hit earns WRECKING BALL');
  const b = s.impact({ time: 0.4, id: 'car1', type: 'car', speed: 9, strength: 1.9, isVehicle: true });
  const sameCarDelay = cfg.awards.vehicleCooldown;
  const c = s.impact({ time: sameCarDelay + 0.1, id: 'car1', type: 'car', speed: 9, strength: 1.9, isVehicle: true });
  ok(b.points < a.points, 'the vehicle bonus is on a cooldown, so a scrape cannot farm it');
  ok(c.multiplier > b.multiplier, 'the later collision is part of a bigger combo');
  ok(s.summary().vehicleCollisions === 3, 'every real vehicle collision is counted');
}

/* -------------------------------------------------------- callout mapping */

{
  const s = createScoring(CONFIG);
  s.reset();
  const extreme = s.impact({ time: 0, id: 'dumpster', type: 'dumpster', speed: 18, strength: 1.9 });
  ok(extreme.notice.text === 'MASSIVE COLLISION', 'an extreme hit earns MASSIVE COLLISION');
  const heavy = s.impact({ time: 0.4, id: 'bench1', type: 'bench', speed: 12, strength: 1.2 });
  ok(heavy.notice.text === 'BIG IMPACT', 'a heavy hit earns BIG IMPACT');
  const combo = s.impact({ time: 0.8, id: 'cone2', type: 'cone', speed: 9, strength: 0.8 });
  ok(combo.notice && combo.notice.text === `COMBO x${multiplierText(combo.multiplier)}`,
    'a medium hit inside a combo earns the combo callout');
  ok(combo.notice.tone === 'combo', 'the combo callout has its own tone');
}

/* --------------------------------------------------- best impact and reset */

{
  const s = createScoring(CONFIG);
  s.reset();
  s.impact({ time: 0, id: 'a', type: 'crate', speed: 6, strength: 0.6 });
  s.impact({ time: 1, id: 'b', type: 'crate', speed: 18, strength: 1.9 });
  const sum = s.summary();
  ok(sum.bestImpact > 0, 'the best single impact is remembered');
  ok(sum.impacts === 2, 'the summary counts impacts');
  s.reset({ x: 2, y: 0, z: 3 });
  const fresh = s.summary();
  ok(fresh.impacts === 0 && fresh.bestImpact === 0 && fresh.distance === 0,
    'a new launch clears every counter');
  ok(s.comboState(0).active === false, 'a new launch starts with no combo');
}

if (failures === 0) {
  console.log('OK: distance, every scoring category, the timed combo, callouts and one-off dedupe');
} else {
  console.log(`${failures} failure(s)`);
  process.exitCode = 1;
}
