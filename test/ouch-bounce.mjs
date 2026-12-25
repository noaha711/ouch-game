// SECTION 6: every Ouch lunge lifts the body, and each lunge of the same launch
// lifts less. These checks pin the rule: the hop fades smoothly instead of
// snapping, the first one is a real hop and not a superhero jump, the fade never
// reaches zero, and a body that is already climbing is never pushed past a cap.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { bounceLift } from '../src/ouch.js';
import { createRagdoll } from '../src/ragdoll.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const cfg = CONFIG.ouch;
const g = Math.abs(CONFIG.physics.gravity);
const apex = (rise) => (rise * rise) / (2 * g);

// --- the fade is smooth, monotonic and never reaches zero ---------------------
const rise = [];
for (let n = 0; n < 20; n += 1) rise.push(bounceLift(n, cfg));

ok(rise[0] === cfg.bounceStart, `the first lunge of a launch is the full ${cfg.bounceStart} m/s`);
for (let n = 1; n < rise.length; n += 1) {
  // the fade falls until it reaches the floor, then holds that: never rising
  const falling = rise[n - 1] > cfg.bounceFloor + 1e-9;
  ok(falling ? rise[n] < rise[n - 1] : rise[n] === rise[n - 1],
    `lunge ${n + 1} is ${falling ? 'lower' : 'no higher'} than lunge ${n} (${rise[n].toFixed(2)} vs ${rise[n - 1].toFixed(2)})`);
}
ok(rise[rise.length - 1] >= cfg.bounceFloor, 'the fade stops at the floor, never at zero');
ok(rise[rise.length - 1] > 0, 'even a late lunge still answers the swipe');
ok(rise[3] < rise[0] * 0.6, `the fourth lunge is less than 60% of the first (${rise[3].toFixed(2)} of ${rise[0].toFixed(2)})`);

// the steps between lunges shrink as the fade goes on: a curve, not a cliff
const steps = rise.slice(1, 8).map((v, i) => rise[i] - v);
ok(steps.every((s, i) => i === 0 || s <= steps[i - 1] + 1e-9), 'the fade gets gentler, so it never falls off a cliff');

// --- the first hop is useful, and not a superhero jump ------------------------
{
  const total = cfg.swipeHop + rise[0];
  const height = apex(total);
  ok(height > 0.35, `the first lunge lifts the body ${height.toFixed(2)} m: enough to clear a low crate`);
  ok(height < 1.1, `...and no more than ${height.toFixed(2)} m: not a superhero jump`);
  ok(total < cfg.bounceCap, 'the first hop sits under the ceiling on purpose');
  ok(apex(cfg.swipeHop + rise[9]) < 0.05, `by the tenth lunge the hop is ${apex(cfg.swipeHop + rise[9]).toFixed(3)} m: almost negligible`);
}

// --- bad input cannot hand out a free bounce ---------------------------------
ok(bounceLift(-4, cfg) === cfg.bounceStart, 'a negative count is read as the first lunge');
ok(bounceLift(NaN, cfg) === cfg.bounceStart, 'a missing count is read as the first lunge');
ok(bounceLift(2.7, cfg) === bounceLift(2, cfg), 'a fractional count is floored, not rounded up');

// --- the real ragdoll: the bounce actually lifts, and the cap holds ----------
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
world.timestep = CONFIG.physics.timestep;
// a plain deck to hop off
const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
world.createCollider(
  RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0).setFriction(0.3),
  ground
);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const dt = CONFIG.physics.timestep;

const settle = () => {
  ragdoll.place({ x: 0, y: 1.2, z: 0 }, 0);
  ragdoll.setDynamic();
  for (let i = 0; i < Math.round(1.6 / dt); i += 1) world.step();
  return ragdoll.pelvisPos().y;
};

const hop = (bounce) => {
  const base = settle();
  ragdoll.nudge(1, 0, 1.5, 0, bounce);
  let top = base;
  for (let i = 0; i < Math.round(1.4 / dt); i += 1) {
    world.step();
    top = Math.max(top, ragdoll.pelvisPos().y);
  }
  return top - base;
};

const first = hop(bounceLift(0, cfg));
const second = hop(bounceLift(1, cfg));
const third = hop(bounceLift(2, cfg));
const none = hop(0);
console.log(`  hop heights: none ${none.toFixed(2)} m, first ${first.toFixed(2)} m, second ${second.toFixed(2)} m, third ${third.toFixed(2)} m`);
ok(first > none + 0.15, `the first bounce is a real lift over the plain hop (${(first - none).toFixed(2)} m more)`);
ok(first > second && second > third, 'each lunge of the launch hops lower than the one before');
ok(third > none, 'the third lunge still adds something over no bounce at all');
ok(first < 1.2, `the first bounce stays a hop, not a flight (${first.toFixed(2)} m)`);

// --- the ceiling: a body already climbing gets no stack ----------------------
const blast = (up, bounce) => {
  settle();
  // fire the whole body up, as a blast would, then swipe in the same frame
  for (const p of ragdoll.parts) p.body.setLinvel({ x: 0, y: up, z: 0 }, true);
  ragdoll.nudge(1, 0, 1.5, 0, bounce);
  return ragdoll.bodies.get('pelvis').body.linvel().y;
};
{
  const plain = blast(9, 0);
  const swiped = blast(9, bounceLift(0, cfg));
  ok(Math.abs(swiped - plain) < 1e-3, `the bounce adds nothing to a body already climbing (${plain.toFixed(2)} m/s either way)`);
  // a body climbing slower than the cap gets what room is left, never more
  const mild = blast(4, bounceLift(0, cfg));
  ok(mild <= cfg.bounceCap + 0.02, `a climbing body is topped up to the cap, not past it (${mild.toFixed(2)} m/s)`);
  ok(mild > blast(4, 0), 'a body still under the cap does get some of the bounce');
  let top = 0;
  for (let i = 0; i < Math.round(2.0 / dt); i += 1) {
    world.step();
    top = Math.max(top, ragdoll.pelvisPos().y);
  }
  ok(Number.isFinite(top), 'the body comes back down and the ragdoll stays whole');
}

// --- a swipe after the body has settled cannot relaunch it --------------------
{
  settle();
  ragdoll.nudge(1, 0, 1.5, 0, bounceLift(0, cfg));
  for (let i = 0; i < Math.round(3.0 / dt); i += 1) world.step();
  const up = ragdoll.pelvisLinvel().y;
  ok(Math.abs(up) < 1.0, `the body settles again after the hop (${up.toFixed(2)} m/s vertical)`);
}

console.log(`ouch bounce: ${rise.slice(0, 6).map((v) => v.toFixed(2)).join(' > ')} ... ${rise[rise.length - 1].toFixed(2)} m/s`);

if (failures) {
  console.log(`FAILED: ${failures} bounce check(s)`);
  process.exit(1);
}
console.log('OK: every lunge hops, the hop fades by lunge count, and it never stacks or sticks');
