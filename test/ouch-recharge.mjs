// Ouch is spent on lunges and only ever handed back by a real impact. This pins
// the rule that was broken: a body that has hit nothing gets nothing, however
// long the clock runs or however fast its limbs swing while it lies there.
//
// Part one checks the rules directly; part two drives real Rapier contacts and
// measures them exactly the way main.js does, so the gate is proved against
// physics rather than against its own arithmetic.

import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { waterOuch, impactSpeedAlong, manifoldImpactSpeed, worldSlamRefund } from '../src/ouch.js';

await RAPIER.init();

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const cfg = CONFIG.ouch;

// ---- the impact component, not the raw speed --------------------------------------
// the normal points into the surface, so a fall is projected onto it
ok(near(impactSpeedAlong({ x: 0, y: -9, z: 0 }, { x: 0, y: -1, z: 0 }), 9), 'falling into the deck closes at the fall speed');
ok(impactSpeedAlong({ x: 9, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }) === 0, 'moving across a surface is not an impact');
ok(impactSpeedAlong({ x: 4, y: 0.3, z: 0 }, { x: 0, y: -1, z: 0 }) === 0, 'drifting away from a surface is not an impact');
// a Rapier manifold normal runs out of the surface when the pair is flipped
ok(near(manifoldImpactSpeed({ x: 0, y: -9, z: 0 }, { x: 0, y: 1, z: 0 }, true), 9), 'a flipped manifold is measured into the surface');
ok(near(manifoldImpactSpeed({ x: 0, y: -9, z: 0 }, { x: 0, y: -1, z: 0 }, false), 9), 'an unflipped manifold is measured into the surface');
ok(impactSpeedAlong(null, null) === 0, 'no contact data means no impact, not a crash');
ok(impactSpeedAlong({ x: NaN, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }) === 0, 'a broken velocity cannot pay');
ok(impactSpeedAlong({ x: 0, y: -9, z: 0 }, null) === 0, 'no normal means no impact');

// ---- only a genuine slam clears the gate ------------------------------------------
const slam = { closing: cfg.worldMinSpeed + 0.5, now: 20, lastAt: -99 };
ok(worldSlamRefund(slam) === cfg.worldRefund, 'a real slam into the scenery hands one Ouch back');
ok(worldSlamRefund({ ...slam, closing: 0 }) === 0, 'resting on the deck hands nothing back');
ok(worldSlamRefund({ ...slam, closing: cfg.worldMinSpeed - 0.01 }) === 0, 'a lean pays nothing');
ok(worldSlamRefund({ ...slam, closing: NaN }) === 0, 'a mangled measurement cannot pay');
ok(worldSlamRefund({ ...slam, now: NaN }) === 0, 'a missing clock cannot pay');
ok(worldSlamRefund() === 0, 'an empty contact pays nothing');

// ---- time alone never pays --------------------------------------------------------
ok(worldSlamRefund({ ...slam, closing: 0, now: 1e6, lastAt: 0 }) === 0,
  'waiting beside a wall for an age still pays nothing');
ok(CONFIG.ouch.waterRefill === undefined,
  'there is no timed drip in the water left to farm');

// the repeated-callback rule: one slam, one payment, then a cooldown
ok(worldSlamRefund({ ...slam, lastAt: 20, now: 20 + cfg.worldCooldown / 2 }) === 0,
  'a repeated callback inside the cooldown pays nothing');
ok(worldSlamRefund({ ...slam, now: 20 + cfg.worldCooldown }) === cfg.worldRefund,
  'a genuinely fresh slam after the cooldown pays again');

// ---- real physics: a body that merely moves along the deck does not pay ----------
const gravity = CONFIG.physics.gravity ?? -9.81;
const step = 1 / 120;

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: gravity, z: 0 });
  world.timestep = step;
  const events = new RAPIER.EventQueue(true);
  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const groundCol = world.createCollider(
    RAPIER.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.5, 0).setFriction(0.85),
    ground
  );
  return { world, events, groundCol };
}

function dropBox(world, { x, y, z, vx = 0, vy = 0 }) {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinvel(vx, vy, 0)
      .setLinearDamping(0)
  );
  const col = world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5)
      .setFriction(0.7)
      .setRestitution(0)
      .setDensity(1)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
    body
  );
  return { body, col };
}

/** The exact measurement main.js makes on the step a contact starts. */
function measuredClosing(world, self, other, v) {
  let closing = 0;
  world.contactPair(self, other, (manifold, flipped) => {
    if (manifold.numContacts() === 0) return;
    closing = Math.max(closing, manifoldImpactSpeed(v, manifold.normal(), flipped));
  });
  return closing;
}

/** Runs until this collider first touches the ground, then reports the impact. */
function firstContact(world, events, col, groundCol, steps = 900) {
  for (let i = 0; i < steps; i += 1) {
    world.step(events);
    let started = false;
    events.drainCollisionEvents((h1, h2, isStart) => {
      if (!isStart) return;
      if (h1 === col.handle && h2 === groundCol.handle) started = true;
      if (h2 === col.handle && h1 === groundCol.handle) started = true;
    });
    if (!started) continue;
    const v = col.parent().linvel();
    return { closing: measuredClosing(world, col, groundCol, v), step: i };
  }
  return null;
}

// a body skimming the deck: fast across it, barely moving into it
{
  const { world, events, groundCol } = makeWorld();
  const { body, col } = dropBox(world, { x: -20, y: 0.62, z: 0, vx: 9 });
  const hit = firstContact(world, events, col, groundCol);
  ok(!!hit, 'the skimming body does reach the deck');
  if (hit) {
    ok(hit.closing < cfg.worldMinSpeed,
      `skimming at ${Math.hypot(body.linvel().x, body.linvel().y, body.linvel().z).toFixed(1)} m/s reads as ${hit.closing.toFixed(2)} m/s into the deck`);
    ok(worldSlamRefund({ closing: hit.closing, now: 30, lastAt: -99 }) === 0,
      'a body sliding onto the deck is not paid Ouch');
  }
}

// a body thrown into the deck: fast into it, and that is a real slam
{
  const { world, events, groundCol } = makeWorld();
  const { col } = dropBox(world, { x: 20, y: 7, z: 0 });
  const hit = firstContact(world, events, col, groundCol);
  ok(!!hit, 'the dropped body reaches the deck');
  if (hit) {
    ok(hit.closing >= cfg.worldMinSpeed,
      `a drop from 7 m closes at ${hit.closing.toFixed(2)} m/s, past the ${cfg.worldMinSpeed} m/s line`);
    ok(worldSlamRefund({ closing: hit.closing, now: 40, lastAt: -99 }) === cfg.worldRefund,
      'a body thrown into the deck is paid Ouch');
  }
}

// a body resting on the deck for two seconds: the clock runs, the meter does not
{
  const { world, events, groundCol } = makeWorld();
  const { body, col } = dropBox(world, { x: 0, y: 0.55, z: 0 });
  firstContact(world, events, col, groundCol);
  let paid = 0;
  let lastAt = -99;
  let now = 0;
  for (let i = 0; i < 240; i += 1) {
    world.step(events);
    now += step;
    const v = body.linvel();
    if (Math.hypot(v.x, v.y, v.z) < 0.05) {
      // settled: any contact here is resting contact, and must not measure as an impact
      const closing = measuredClosing(world, col, groundCol, v);
      paid += worldSlamRefund({ closing, now, lastAt });
      if (paid) lastAt = now;
    }
  }
  ok(paid === 0, 'a body resting on the deck for two seconds is paid nothing');
}

// ---- water is still the park's impact, not a drip -------------------------------
ok(waterOuch(0) === 0, 'walking into the shallows pays nothing');
ok(waterOuch(cfg.waterSoftFall - 0.1) === 0, 'a soft slip into a pool pays nothing');
ok(waterOuch(cfg.waterSoftFall) === 1, 'a belly flop pays one');
ok(waterOuch(cfg.waterHardFall) === 2, 'a drop off a tower pays two');
ok(cfg.waterCooldown > 0, 'splashes that pay are spaced out');
ok(cfg.waterRefill === undefined, 'floating is not a recharge');
ok((cfg.waterRefill ?? 0) === 0, 'no water timer can hand Ouch back');

console.log(
  `ouch recharge: scenery slam at ${cfg.worldMinSpeed} m/s, one point per ${cfg.worldCooldown}s, ` +
  `water pays ${cfg.waterSoftFall}+ m/s on entry and nothing on a float`
);

if (failures) {
  console.log(`FAILED: ${failures} ouch recharge check(s)`);
  process.exit(1);
}
console.log('OK: Ouch only comes back from a real impact - never from time, floating or sliding');
