// Ragdoll acceptance test: the rig has to survive (and look alive at) low, medium and
// high launch speeds, fold on impacts, bounce off the deck and never come apart,
// sink through the road or blow up numerically.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { aimSpeed } from '../src/aim.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;

// The rig's flail and launch jitter are seeded: two runs of this file have to
// report the same thing, or a failure here tells you nothing about the game.
// Reproduce a failure with SEED=<number> node test/ragdoll.mjs
let seedState = Number(process.env.SEED || 20261211) >>> 0;
Math.random = () => {
  seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
  return seedState / 4294967296;
};
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, events, level, ragdoll };
}

function rot(q, v) {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

function anchorGap(j) {
  const t1 = j.body1().translation();
  const t2 = j.body2().translation();
  const r1 = rot(j.body1().rotation(), j.anchor1());
  const r2 = rot(j.body2().rotation(), j.anchor2());
  return Math.hypot(t1.x + r1.x - (t2.x + r2.x), t1.y + r1.y - (t2.y + r2.y), t1.z + r1.z - (t2.z + r2.z));
}

/** Angle between two world rotations, in radians. */
function turn(a, b) {
  const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return 2 * Math.acos(Math.min(1, dot));
}

const dir = (pitch, yaw) => {
  const cp = Math.cos(pitch);
  return { x: cp * Math.cos(yaw), y: Math.sin(pitch), z: cp * Math.sin(yaw) };
};

/** Fly one shot and report what the body did. */
function fly(speed, pitch, yaw, seconds = 10) {
  const { world, events, level, ragdoll } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  ragdoll.launch(dir(pitch, yaw), speed, 0);

  const pelvis = ragdoll.bodies.get('pelvis');
  const torso = ragdoll.bodies.get('torso');
  const startRot = pelvis.body.rotation();
  let worstGap = 0;
  let nan = false;
  let minY = Infinity;
  let landed = false;
  let impact = 0;          // downward speed of the pelvis when it met the deck
  let bounceLeft = 0;      // the short window after the hit where a rise counts
  let roseAfterLanding = false;
  let tumble = 0;
  let limbSwing = 0;
  let settled = -1;
  let restTime = 0;
  let wet = false;

  for (let i = 0; i < Math.round(seconds / h); i += 1) {
    if (ragdoll.pelvisPos().y > CONFIG.anim.minY && restTime < CONFIG.turn.restTime) {
      ragdoll.flail(h, i * h);
    }
    ragdoll.clampSpeeds();
    world.step(events);
    ragdoll.clampSpeeds();

    const p = ragdoll.pelvisPos();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) nan = true;
    for (const j of ragdoll.joints) worstGap = Math.max(worstGap, anchorGap(j));
    tumble = Math.max(tumble, turn(startRot, pelvis.body.rotation()));

    // how far a limb has swung away from the torso: flailing limbs move a lot
    limbSwing = Math.max(limbSwing, turn(ragdoll.bodies.get('armLL').body.rotation(), torso.body.rotation()));

    // A landing is the body arriving at street height on the way DOWN. The old
    // test counted the low start position as a landing, so the launch's own
    // upward speed was read as a bounce and the result depended on where the arc
    // happened to end.
    const vy = pelvis.body.linvel().y;
    if (!landed && p.y < 1.0 && vy < -1.5) {
      landed = true;
      impact = -vy;
      bounceLeft = 0.6;
    }
    if (landed) {
      minY = Math.min(minY, p.y);
      // any part of the body coming back up inside the window counts as a bounce
      if (bounceLeft > 0) {
        bounceLeft -= h;
        for (const part of ragdoll.parts) {
          if (part.body.linvel().y > 0.5) roseAfterLanding = true;
        }
      }
    }
    if (p.y < level.water.yTop + 0.35) wet = true;

    const sp = ragdoll.speeds();
    if (!wet && sp.linear < CONFIG.turn.restSpeed && sp.angular < CONFIG.turn.restAngular) {
      restTime += h;
      if (restTime > CONFIG.turn.restTime && settled < 0) settled = i;
    } else {
      restTime = 0;
    }
  }

  return { worstGap, nan, minY, landed, impact, roseAfterLanding, tumble, limbSwing, settled, wet };
}

// --- the same shots the sling can actually produce -------------------------------
const cases = [
  { name: 'low   ', speed: aimSpeed(0.18), pitch: 0.45, yaw: 0 },
  { name: 'medium', speed: aimSpeed(0.55), pitch: 0.45, yaw: 0 },
  { name: 'high  ', speed: aimSpeed(1), pitch: 0.45, yaw: 0 },
  { name: 'high side', speed: aimSpeed(1), pitch: 0.35, yaw: 0.5 },
];

console.log('launch       gap    minY   tumble  limb swing  bounce   hit  settled');
for (const c of cases) {
  const r = fly(c.speed, c.pitch, c.yaw);
  console.log(
    `${c.name} ${c.speed.toFixed(1).padStart(4)} m/s  ${(r.worstGap * 100).toFixed(1).padStart(4)} cm  ` +
    `${r.wet ? 'water' : r.minY.toFixed(2).padStart(5)}  ${r.tumble.toFixed(2).padStart(5)} rad  ` +
    `${r.limbSwing.toFixed(2).padStart(6)} rad  ${String(r.roseAfterLanding).padStart(6)}  ` +
    `${String(Math.round(r.impact)).padStart(3)} m/s  ` +
    `${r.settled < 0 ? (r.wet ? 'water' : 'no') : (r.settled / 120).toFixed(1) + 's'}`
  );
  if (r.nan) fail(`${c.name}: physics produced NaN`);
  if (r.worstGap > 0.3) fail(`${c.name}: a joint stretched ${(r.worstGap * 100).toFixed(0)} cm — limbs are coming apart`);
  if (!r.wet && r.minY < -0.02) fail(`${c.name}: the body sank through the deck (pelvis at y ${r.minY.toFixed(2)})`);
  if (!r.wet && r.settled < 0) fail(`${c.name}: the ragdoll never settled`);
  if (r.tumble < 0.9) fail(`${c.name}: the body barely rotated (${r.tumble.toFixed(2)} rad)`);
  if (r.limbSwing < 0.25) fail(`${c.name}: limbs are not moving against the torso (${r.limbSwing.toFixed(2)} rad)`);
  // a hard, downward landing has to answer back: the deck must push the body up
  // again. A glancing skid that never presses down hard is not a bounce test.
  if (c.speed > 25 && !r.wet && r.impact > 6 && !r.roseAfterLanding) fail(`${c.name}: no bounce off the deck at all (hit at ${r.impact.toFixed(1)} m/s)`);
}

// --- collision: fold on impact ---------------------------------------------------
{
  const { world, events, level, ragdoll } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  ragdoll.launch(dir(0.05, 0), aimSpeed(1), 0);
  for (let i = 0; i < Math.round(0.6 / h); i += 1) {
    ragdoll.clampSpeeds();
    world.step(events);
    ragdoll.clampSpeeds();
  }
  const before = ['armLL', 'shinL', 'head'].map((n) => {
    const w = ragdoll.bodies.get(n).body.angvel();
    return Math.hypot(w.x, w.y, w.z);
  });
  ragdoll.fold(1.6);
  const after = ['armLL', 'shinL', 'head'].map((n) => {
    const w = ragdoll.bodies.get(n).body.angvel();
    return Math.hypot(w.x, w.y, w.z);
  });
  const gain = Math.min(...after.map((v, i) => v - before[i]));
  console.log(`impact fold: limbs gain ${gain.toFixed(2)} rad/s of curl`);
  if (gain < 0.8) fail('an impact does not fold the limbs');

  // and the fold must not throw the joints apart
  let gap = 0;
  for (let i = 0; i < Math.round(2 / h); i += 1) {
    ragdoll.clampSpeeds();
    world.step(events);
    for (const j of ragdoll.joints) gap = Math.max(gap, anchorGap(j));
  }
  console.log(`after the fold: worst joint gap ${(gap * 100).toFixed(1)} cm`);
  if (gap > 0.3) fail('folding a body on impact tears its joints');
}

// --- reset: the rig goes back to the sling clean and still ------------------------
{
  const { world, events, level, ragdoll } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  ragdoll.launch(dir(0.4, 0), aimSpeed(1), 4);
  for (let i = 0; i < Math.round(2 / h); i += 1) {
    ragdoll.clampSpeeds();
    world.step(events);
  }
  ragdoll.hold(CONFIG.launch.origin, 0);
  for (const p of ragdoll.parts) p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  for (let i = 0; i < Math.round(0.5 / h); i += 1) world.step(events);
  const p = ragdoll.pelvisPos();
  const drift = Math.hypot(p.x - CONFIG.launch.origin.x, p.y - CONFIG.launch.origin.y, p.z - CONFIG.launch.origin.z);
  const sp = ragdoll.speeds();
  console.log(`reset: body back at the sling, ${(drift * 100).toFixed(1)} cm off, moving ${sp.linear.toFixed(2)} m/s`);
  if (drift > 0.05) fail('a reset does not put the body back on the sling');
  if (sp.linear > 0.05) fail('the body is still moving after a reset');
}

if (failures === 0) console.log('OK: ragdoll holds together, tumbles, flails, folds, bounces and resets');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
