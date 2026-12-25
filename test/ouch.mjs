// Ouch is the meter every lunge spends. On the street traffic hands it back; in
// the water park the water has to. This pins the rule: a gentle slip in costs
// nothing, a real belly flop pays.

import { CONFIG } from '../src/config.js';
import { waterOuch } from '../src/ouch.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const soft = CONFIG.ouch.waterSoftFall;
const hard = CONFIG.ouch.waterHardFall;

// --- a gentle entry is free --------------------------------------------------------
ok(waterOuch(0) === 0, 'stepping into the shallows does not hurt');
ok(waterOuch(soft - 0.1) === 0, 'a soft entry just under the line pays nothing');
ok(waterOuch(-3) === 0, 'upward or sideways motion is not a splash');
ok(waterOuch(NaN) === 0, 'a missing speed cannot pay');

// --- a real drop hurts -------------------------------------------------------------
ok(waterOuch(soft) === 1, 'a belly flop at the soft line hands one Ouch back');
ok(waterOuch((soft + hard) / 2) === 1, 'a mid-height drop is worth one');
ok(waterOuch(hard) === 2, 'a drop off the top of a tower is worth two');
ok(waterOuch(40) === 2, 'there is a ceiling on how much water can pay');

// --- and it is a real, reachable drop ----------------------------------------------
// the park's towers are 12-14 m: at the game's gravity that is well past the line
{
  const g = Math.abs(CONFIG.physics.gravity || CONFIG.world?.gravity || 8);
  const dropToHard = (hard * hard) / (2 * g);
  const dropToSoft = (soft * soft) / (2 * g);
  ok(dropToSoft < 3, `a ${dropToSoft.toFixed(1)} m drop is enough for one Ouch`);
  ok(dropToHard < 12, `a ${dropToHard.toFixed(1)} m drop is enough for two`);
}

// --- the cooldown exists, so bobbing in the pool cannot farm the meter -------------
ok(CONFIG.ouch.waterCooldown > 0, 'splashes that pay are spaced out');
ok(CONFIG.ouch.max >= 2, 'two Ouch from one big splash still fits in the meter');

console.log(`ouch: soft ${soft} m/s, hard ${hard} m/s, cooldown ${CONFIG.ouch.waterCooldown}s`);

if (failures) {
  console.log(`FAILED: ${failures} ouch check(s)`);
  process.exit(1);
}
console.log('OK: park water hands Ouch back for a real belly flop, and not for a paddle');
