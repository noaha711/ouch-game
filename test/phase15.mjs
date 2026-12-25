// Phase 15 — the haunted manor and the volcano as obvious, honest launchers.
// Runs the same shared rules, theme level colliders and Rapier ragdoll the game
// uses, and checks both entry routes for each landmark (normal sling and
// ground-level recovery), plus centre / near edge / miss / side approach.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createThemeParkLevel, THEME_LAYOUT } from '../src/themepark.js';
import { aimSpeed, aimDirection, aimFromDrag, launchScale } from '../src/aim.js';
import {
  HAUNT_TIMING, ERUPTION, inHauntDoor, eruptionReady,
  eruptionLaunchSpeed, eruptionApexY, launchFromCrater,
} from '../src/parkSpecial.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const failures = [];
const ok = (cond, label, extra = '') => {
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};
const report = (label, value) => console.log(`  ${label}: ${value}`);

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = DT;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
const level = createThemeParkLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const p = () => ragdoll.pelvisPos();
const L = THEME_LAYOUT;
const M = L.manor;
const V = L.volcano;
const dtStep = () => world.step();
// the house is turned to face the sling: in its own frame local x runs through
// the doorway and local z across it. Every doorway probe below is placed that way.
const mc = Math.cos(M.yaw);
const ms = Math.sin(M.yaw);
const atManor = (lx, lz) => M.point(lx, lz);
const inManor = (q) => ({ x: (q.x - M.x) * mc - (q.z - M.z) * ms, z: (q.x - M.x) * ms + (q.z - M.z) * mc });

function reset(x, y, z, vx = 0, vy = 0, vz = 0) {
  ragdoll.hold({ x, y, z }, 0);
  ragdoll.setDynamic();
  if (vx || vy || vz) ragdoll.pushAir(vx, vy, vz);
}

// ---------------------------------------------------------------- static rules
{
  ok(HAUNT_TIMING.swallow < HAUNT_TIMING.launch && HAUNT_TIMING.launch < HAUNT_TIMING.end,
    'manor: swallow, launch and end are in order');
  ok(Math.abs(HAUNT_TIMING.launch - HAUNT_TIMING.swallow) > 0.2 &&
    Math.abs(HAUNT_TIMING.end - HAUNT_TIMING.launch) > 0.2,
    'manor: each part of the beat has room to read', JSON.stringify(HAUNT_TIMING));

  const open = M.opening;
  const z = level.haunt.zone;
  const zc = inManor({ x: z.x, z: z.z });
  // the porch looks back down the line to the sling, and the door sits inside
  // the sling's own side-to-side aim range so a player can actually point at it
  const doorAt = level.haunt.door;
  const toDoor = { x: doorAt.x - L.sling.x, z: doorAt.z - L.sling.z };
  const doorYaw = Math.atan2(toDoor.z, toDoor.x);
  const out = { x: -level.haunt.axis.x, z: -level.haunt.axis.z };
  const backToSling = { x: L.sling.x - doorAt.x, z: L.sling.z - doorAt.z };
  const toSling = Math.hypot(backToSling.x, backToSling.z);
  ok(Math.abs(doorYaw) <= CONFIG.launch.yawRange,
    'manor: the front door sits inside the sling\'s side-to-side aim range', `yaw ${doorYaw.toFixed(3)} rad of ${CONFIG.launch.yawRange}`);
  ok((out.x * backToSling.x + out.z * backToSling.z) / toSling > 0.999,
    'manor: the porch faces straight back down the launch line', `facing dot ${((out.x * backToSling.x + out.z * backToSling.z) / toSling).toFixed(4)}`);
  ok(Math.abs(zc.z) < 0.05, 'manor: the doorway trigger is centred on the house axis', `local z ${zc.z.toFixed(3)}`);
  ok(Math.abs(z.yaw - M.yaw) < 1e-9, 'manor: the doorway trigger turns with the house it belongs to');
  ok(Math.abs((z.hz * 2) - (open.halfW * 2)) <= 0.3, 'manor: trigger width follows the doorway', `zone hz ${z.hz}, doorway ${open.halfW * 2}`);
  ok(z.yMax <= open.threshold + open.height + 1e-6,
    'manor: trigger top does not reach above the clear opening', `yMax ${z.yMax} vs ${open.threshold + open.height}`);
  ok(inHauntDoor(z, { x: z.x, y: 1.5, z: z.z }), 'manor: trigger covers the middle of the doorway');
  ok(inHauntDoor(z, { ...atManor(zc.x, zc.z + open.halfW - 0.15), y: 1.5 }), 'manor: trigger reaches near the jamb');
  ok(!inHauntDoor(z, { ...atManor(zc.x, zc.z + open.halfW + 0.15), y: 1.5 }), 'manor: trigger does not extend into the wall beside the door');
  ok(!inHauntDoor(z, { ...atManor(zc.x, zc.z), y: open.threshold + open.height + 0.05 }), 'manor: trigger does not fire above the lintel');
  ok(!inHauntDoor(z, { ...atManor(zc.x, zc.z), y: -1.0 }), 'manor: trigger does not fire below the ground');
  ok(Math.abs(level.haunt.exit.x - M.chimney.x) < 1e-6 &&
    Math.abs(level.haunt.exit.z - M.chimney.z) < 1e-6 &&
    Math.abs(level.haunt.exit.y - (M.chimney.top + 0.55)) < 1e-6,
    'manor: exit is at the top of the one tall chimney', JSON.stringify(level.haunt.exit));

  ok(V.openR >= 3, 'volcano: crater opening is wide enough to fall through', `openR ${V.openR}`);
  ok(V.trigger >= V.openR && V.trigger <= V.openR + 0.4,
    'volcano: trigger column matches the crater opening', `trigger ${V.trigger} openR ${V.openR}`);
  ok(V.triggerTop >= V.height - 0.5 && V.triggerTop <= V.height,
    'volcano: trigger starts at the visible open rim, not deep inside', `triggerTop ${V.triggerTop} rim ${V.height}`);
  ok(level.volcanoAt({ x: V.x, y: V.triggerTop - 0.01, z: V.z }) !== null,
    'volcano: trigger covers the open crater just under the rim');
  ok(level.volcanoAt({ x: V.x, y: V.triggerTop + 0.01, z: V.z }) === null,
    'volcano: trigger does not fire above the rim');
  ok(level.volcanoAt({ x: V.x + V.trigger - 0.05, y: 4, z: V.z }) !== null &&
    level.volcanoAt({ x: V.x + V.trigger + 0.05, y: 4, z: V.z }) === null,
    'volcano: trigger ends at its column radius');
  ok(Object.keys(level).filter((k) => /volcano/i.test(k) && typeof level[k] === 'function').length === 1,
    'volcano: there is one scoring trigger function, volcanoAt');

  ok(ERUPTION.cooldown === 2.5, 'volcano: existing 2.5 s cooldown is unchanged');
  ok(ERUPTION.bonus === 18000, 'volcano: existing 18,000 bonus is unchanged');
  ok(!eruptionReady(10, 10) && !eruptionReady(10, 12.49) && eruptionReady(10, 12.5),
    'volcano: cooldown blocks early repeats and allows one at 2.5 s');
  for (const y of [1.0, 8.5]) {
    const vy = eruptionLaunchSpeed(y, V.height, Math.abs(CONFIG.physics.gravity));
    const apex = eruptionApexY(y, vy, Math.abs(CONFIG.physics.gravity));
    ok(apex > V.height + ERUPTION.clearance, `volcano: launch from y ${y} clears the rim by the clearance`, `apex ${apex.toFixed(1)}`);
  }
}

// ---------------------------------------------------------------- manor: physical tests
{
  // 1. normal sling: a real phone drag, read by the game's own aimFromDrag and
  // flown with the real physics. The door stands at its own yaw from the sling,
  // so the drag below is the drag a player makes to fire down that line: no
  // cheated direction, and the straight pull is the doorway's own line.
  const door = level.haunt.door;
  const shotYaw = Math.atan2(door.z - L.sling.z, door.x - L.sling.x);
  const reach = Math.max(CONFIG.launch.dragMinPx, Math.min(CONFIG.launch.dragMaxPx, 390 * CONFIG.launch.dragFraction));
  // the sideways share of the pull that gives that yaw: the yaw dead band plus
  // the ramp out of it, exactly as aimFromDrag reads it
  const sinA = CONFIG.launch.yawDeadzone + (1 - CONFIG.launch.yawDeadzone) * (Math.abs(shotYaw) / CONFIG.launch.yawRange);
  const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
  const dragX = -Math.sign(shotYaw) * sinA;
  const dragY = cosA;
  let slingShot = null;
  for (let power = 0.87; power <= 0.95 && !slingShot; power += 0.004) {
    const drag = aimFromDrag(dragX * power * reach, dragY * power * reach, reach);
    reset(L.sling.x, L.sling.y, L.sling.z);
    ragdoll.launch(aimDirection(drag.yaw, drag.pitch), aimSpeed(drag.power, launchScale('themepark')), 2);
    for (let i = 0; i < Math.round(6.5 / DT); i += 1) {
      dtStep();
      const q = p();
      if (level.haunt.inDoor(q)) {
        slingShot = { power: +drag.power.toFixed(3), yaw: +drag.yaw.toFixed(3), pitch: +drag.pitch.toFixed(3), x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2), t: +(i * DT).toFixed(2) };
        break;
      }
    }
  }
  ok(!!slingShot, 'manor sling: a straight player pull flies the sling through the front door', JSON.stringify(slingShot));
  if (slingShot) {
    const lq = inManor({ x: slingShot.x, z: slingShot.z });
    ok(slingShot.y < M.opening.threshold + M.opening.height, 'manor sling: entry is below the lintel', `y ${slingShot.y}`);
    ok(Math.abs(lq.z) <= level.haunt.zone.hz, 'manor sling: entry is between the jambs', `local z ${lq.z.toFixed(2)}`);
    ok(lq.x <= M.frontX + 1.0, 'manor sling: entry is at the doorway, not behind the house', `local x ${lq.x.toFixed(2)}`);
  }

  // 2. ground-level recovery: a body on the walk pushes into the doorway
  const from = atManor(M.frontX - 4.9, 0);
  reset(from.x, 1.2, from.z);
  let groundHit = null;
  for (let i = 0; i < Math.round(1.6 / DT); i += 1) {
    // a steady nudge up the walk and over the steps, like a body scrambling
    // to its feet and going in: about 18 m/s of speed a second
    ragdoll.pushAir(level.haunt.axis.x * 0.15, 0, level.haunt.axis.z * 0.15);
    dtStep();
    const q = p();
    if (!groundHit && level.haunt.inDoor(q)) {
      groundHit = { x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2), t: +(i * DT).toFixed(2) };
      break;
    }
  }
  ok(!!groundHit, 'manor ground: flyer on the walk enters the same doorway trigger', JSON.stringify(groundHit));

  // 3. side walls still block, and a miss beside the door never triggers
  const sideFrom = atManor(M.frontX - 3, M.opening.halfW + 1.45);
  reset(sideFrom.x, 1.4, sideFrom.z);
  ragdoll.pushAir(level.haunt.axis.x * 14, 0, level.haunt.axis.z * 14);
  let sideTrigger = false;
  for (let i = 0; i < Math.round(0.7 / DT); i += 1) {
    dtStep();
    if (level.haunt.inDoor(p())) sideTrigger = true;
  }
  const sideL = inManor(p());
  ok(sideL.x < M.frontX, 'manor miss: wall beside the doorway blocks the body', `local x ${sideL.x.toFixed(2)}`);
  ok(!sideTrigger, 'manor miss: wall beside the doorway does not fire the trigger');

  // 4. the chimney launch throws the body clear of the house
  reset(level.haunt.exit.x, level.haunt.exit.y, level.haunt.exit.z);
  ragdoll.launch(level.haunt.throwDir, 18, 9);
  let apex = -99;
  let move = 0;
  for (let i = 0; i < Math.round(2.2 / DT); i += 1) {
    dtStep();
    const q = p();
    apex = Math.max(apex, q.y);
    move = Math.max(move, Math.hypot(q.x - level.haunt.exit.x, q.z - level.haunt.exit.z));
  }
  ok(apex >= level.haunt.exit.y - 0.2, 'manor launch: flyer is thrown above the chimney top', `apex ${apex.toFixed(2)}`);
  ok(move > 3, 'manor launch: flyer leaves the roof, not held in place', `moved ${move.toFixed(2)} m`);

  // 5. repeat: the same doorway can be entered again after leaving
  const away = atManor(M.frontX - 6, 0);
  reset(away.x, 1.2, away.z);
  dtStep();
  const leftDoor = !level.haunt.inDoor(p());
  reset(level.haunt.zone.x, 1.5, level.haunt.zone.z);
  const again = level.haunt.inDoor(p());
  ok(leftDoor && again, 'manor repeat: leaving re-arms the doorway and it fires again');
  report('manor', `sling hit ${JSON.stringify(slingShot)}, ground hit ${JSON.stringify(groundHit)}, side blocked local x ${sideL.x.toFixed(2)}, exit apex ${apex.toFixed(1)}`);
}

// ---------------------------------------------------------------- volcano: physical tests
{
  const mouth = { x: Math.cos(V.mouthDeg * Math.PI / 180), z: Math.sin(V.mouthDeg * Math.PI / 180) };
  const dropUntil = (promise, seconds, each) => {
    let hit = null;
    for (let i = 0; i < Math.round(seconds / DT); i += 1) {
      if (each) each(i * DT);
      dtStep();
      const q = p();
      if (!hit && level.volcanoAt(q)) {
        hit = { x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2), t: +(i * DT).toFixed(2), r: +Math.hypot(q.x - V.x, q.z - V.z).toFixed(2) };
        break;
      }
    }
    return hit;
  };

  // 1. centre drop through the open rim
  reset(V.x, 15, V.z);
  const centre = dropUntil(true, 2.0);
  ok(!!centre && centre.r <= V.trigger && centre.y <= V.triggerTop,
    'volcano centre: a drop through the middle of the open rim triggers', JSON.stringify(centre));

  // 2. near edge: just inside the physical hole (still centre of the body inside)
  reset(V.x + V.openR - 0.75, 15, V.z);
  const near = dropUntil(true, 2.0);
  ok(!!near && near.r <= V.trigger && near.r < V.openR,
    'volcano near edge: a drop near the inner edge of the hole still triggers', JSON.stringify(near));

  // 3. miss: dropping onto the rim lands on rock and never triggers
  reset(V.x + V.openR + 1.3, 30, V.z);
  const missHit = dropUntil(true, 2.8);
  const missEnd = p();
  ok(!missHit, 'volcano miss: a drop onto the rim does not trigger');
  ok(missEnd.y > 24.5 && Math.hypot(missEnd.x - V.x, missEnd.z - V.z) > V.openR,
    'volcano miss: body rests on the rim, supported by real rock', `y ${missEnd.y.toFixed(2)} r ${Math.hypot(missEnd.x - V.x, missEnd.z - V.z).toFixed(2)}`);

  // 3b. a flyer crossing over the open crater under the rim is inside the hole:
  // the trigger fires there, aligned with the visible opening, not deep inside
  reset(V.x + 0.3, 30, V.z - 0.2);
  let rimHit = null;
  for (let i = 0; i < Math.round(1.0 / DT); i += 1) {
    dtStep();
    const q = p();
    if (level.volcanoAt(q)) {
      rimHit = { y: +q.y.toFixed(2), t: +(i * DT).toFixed(2), r: +Math.hypot(q.x - V.x, q.z - V.z).toFixed(2) };
      break;
    }
  }
  ok(!!rimHit && rimHit.y > V.height - 1.5 && rimHit.r < V.trigger,
    'volcano rim: entering the open rim triggers at the opening, not at the roof', JSON.stringify(rimHit));

  // 4. side approach from the ground: through the mouth to the crater column
  reset(V.x + mouth.x * 8.0, 1.2, V.z + mouth.z * 8.0);
  const sideHit = dropUntil(true, 2.2, () => ragdoll.pushAir(-mouth.x * 5, 0, -mouth.z * 5));
  ok(!!sideHit && sideHit.r <= V.trigger && sideHit.y < 3,
    'volcano side: a ground-level approach through the plaza mouth triggers the same crater column', JSON.stringify(sideHit));

  // 5. beside the mouth: outside the wall, pushing in never triggers
  const sideAng = V.mouthDeg * Math.PI / 180 + 0.65;
  const sx = Math.cos(sideAng);
  const sz = Math.sin(sideAng);
  reset(V.x + sx * 11.2, 1.2, V.z + sz * 11.2);
  const wrongSide = dropUntil(true, 2.0, () => ragdoll.pushAir(-sx * 6, 0, -sz * 6));
  const wrongP = p();
  ok(!wrongSide, 'volcano side miss: pushing at the rock beside the mouth does not trigger');
  ok(Math.hypot(wrongP.x - V.x, wrongP.z - V.z) > 8.5,
    'volcano side miss: the outer rock wall stops the body outside', `r ${Math.hypot(wrongP.x - V.x, wrongP.z - V.z).toFixed(2)}`);

  // 6. normal sling with the game's own air steering: full-power shot to the
  // crater, holding forward and a quarter stick up as the player would
  const yaw = Math.atan2(V.z - 0, V.x + 26);
  reset(-26, 14, 0);
  ragdoll.launch(aimDirection(yaw, 0.70), aimSpeed(1, launchScale('themepark')), 2);
  let slingHit = null;
  for (let i = 0; i < Math.round(9 / DT); i += 1) {
    if (p().y > CONFIG.air.minY) {
      ragdoll.pushAir(
        Math.cos(yaw) * CONFIG.air.steerAccel * DT,
        CONFIG.air.liftAccel * 0.25 * DT,
        Math.sin(yaw) * CONFIG.air.steerAccel * DT,
      );
    }
    dtStep();
    const q = p();
    if (!slingHit && level.volcanoAt(q)) {
      slingHit = { x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2), t: +(i * DT).toFixed(2), r: +Math.hypot(q.x - V.x, q.z - V.z).toFixed(2) };
      break;
    }
  }
  ok(!!slingHit && slingHit.r <= V.trigger && slingHit.y <= V.triggerTop,
    'volcano sling: a normal full-power sling shot with forward/up steering drops into the crater', JSON.stringify(slingHit));

  // 7. launch: both a crater drop and a ground-level entry clear the rim
  const launchFrom = (x, y, z) => {
    reset(x, y, z);
    const vent = level.volcanoAt(p());
    if (!vent) return null;
    const before = p();
    const vy = launchFromCrater(ragdoll, vent, before, Math.abs(CONFIG.physics.gravity));
    let maxY = -99;
    let drift = 0;
    for (let i = 0; i < Math.round(2.4 / DT); i += 1) {
      dtStep();
      const q = p();
      maxY = Math.max(maxY, q.y);
      drift = Math.max(drift, Math.hypot(q.x - V.x, q.z - V.z));
    }
    return { vy, maxY, drift };
  };
  const fromDrop = launchFrom(V.x + 0.5, 8.5, V.z - 0.4);
  const fromGround = launchFrom(V.x + 3.1, 1.1, V.z);
  ok(!!fromDrop && fromDrop.maxY > V.height + ERUPTION.clearance - 0.5,
    'volcano launch: the crater drop rises cleanly above the rim', JSON.stringify(fromDrop && { maxY: +fromDrop.maxY.toFixed(1), vy: +fromDrop.vy.toFixed(1) }));
  ok(!!fromDrop && fromDrop.drift < 2.5,
    'volcano launch: the body stays on the crater axis', `drift ${fromDrop && fromDrop.drift.toFixed(2)}`);
  ok(!!fromGround && fromGround.maxY > V.height + ERUPTION.clearance - 0.5,
    'volcano launch: a ground-level entry also clears the rim', JSON.stringify(fromGround && { maxY: +fromGround.maxY.toFixed(1), vy: +fromGround.vy.toFixed(1) }));

  // 8. repeat: the single trigger still fires on another centre drop
  reset(V.x, 15, V.z);
  const repeat = dropUntil(true, 2.0);
  ok(!!repeat, 'volcano repeat: the same crater trigger works again on a later drop');

  report('volcano', `centre ${JSON.stringify(centre)}, near ${JSON.stringify(near)}, miss y ${missEnd.y.toFixed(1)}, side ${JSON.stringify(sideHit)}, sling ${JSON.stringify(slingHit)}`);
}

console.log('');
if (failures.length) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: Phase 15 manor and volcano entry, trigger, route, miss and launch checks passed');
