// Headless acceptance test: uses the same config/ragdoll/level modules as the game.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { aimSpeed } from '../src/aim.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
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
  const owner = new Map();
  for (const p of ragdoll.parts) owner.set(p.collider.handle, { kind: 'ragdoll' });
  for (const p of level.props) for (const c of p.colliders) owner.set(c.handle, { kind: 'prop', id: p.id });
  return { world, events, level, ragdoll, owner };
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

// --- props must sit still when the level is reset -------------------------
{
  const { world, events, level, ragdoll } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  for (let i = 0; i < 4 / h; i++) world.step(events);
  let worst = 0;
  for (const p of level.props) {
    if (p.kinematic) continue; // pedestrians are held in place on purpose
    const t = p.body.translation();
    worst = Math.max(worst, Math.hypot(t.x - p.home.pos.x, t.y - p.home.pos.y, t.z - p.home.pos.z));
  }
  console.log(`props drift after 4s: ${(worst * 100).toFixed(1)} cm`);
  if (worst > 0.25) fail('props do not rest where placed');
}

// --- ten launches with power/pitch/yaw/spin spread across the control range
// powers now run past 1.0: 1.0 is the full pull, above it is the over-pull band
const shots = [
  { power: 1.0, pitch: 0.2, yaw: 0.0, spin: 0 },     // full pull, straight down the street
  { power: 0.9, pitch: 0.12, yaw: 0.35, spin: 5 },   // hard one into the near pavement
  { power: 0.3, pitch: 0.3, yaw: -0.4, spin: -6 },
  { power: 0.55, pitch: 0.15, yaw: 0.3, spin: 2 },
  { power: 1.0, pitch: 0.05, yaw: -0.3, spin: 0 },
  { power: 0.65, pitch: 0.42, yaw: 0.25, spin: 7 },
  { power: 0.25, pitch: 0.18, yaw: -0.32, spin: -3 },
  { power: 1.45, pitch: 0.7, yaw: 0.0, spin: 5 },    // strained past full: the long one
  { power: 0.45, pitch: -0.05, yaw: 0.0, spin: 0 },
  { power: 0.7, pitch: 0.33, yaw: 0.0, spin: -8 },
];

const dirOf = (pitch, yaw) => {
  const cp = Math.cos(pitch);
  return { x: cp * Math.cos(yaw), y: Math.sin(pitch), z: cp * Math.sin(yaw) };
};

let settledCount = 0;
let wetCount = 0;
let misses = 0;
for (let s = 0; s < shots.length; s += 1) {
  const shot = shots[s];
  const { world, events, level, ragdoll, owner } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();

  const speed = aimSpeed(shot.power);
  ragdoll.launch(dirOf(shot.pitch, shot.yaw), speed, shot.spin);

  let maxPairDev = 0;
  let worstJoint = -1;
  let nan = false;
  let settleStep = -1;
  let restTime = 0;
  let wet = false;
  let peak = 0;
  let reachX = -99;
  const touched = new Set();

  for (let i = 0; i < Math.round(16 / h); i += 1) {
    // in the air the limbs flail, same as the game
    if (ragdoll.pelvisPos().y > CONFIG.anim.minY && restTime < CONFIG.turn.restTime) {
      ragdoll.flail(h, i * h);
    }
    ragdoll.clampSpeeds();
    world.step(events);
    events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = owner.get(h1);
      const b = owner.get(h2);
      if (!a || !b) return;
      if (a.kind === 'prop' && b.kind === 'ragdoll') touched.add(a.id);
      else if (b.kind === 'prop' && a.kind === 'ragdoll') touched.add(b.id);
    });
    ragdoll.clampSpeeds();

    const speeds = ragdoll.speeds();
    peak = Math.max(peak, speeds.linear);
    for (const p of ragdoll.parts) {
      const t = p.body.translation();
      if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) nan = true;
    }
    ragdoll.joints.forEach((j, idx) => {
      const gap = anchorGap(j);
      if (gap > maxPairDev) { maxPairDev = gap; worstJoint = idx; }
    });

    const pelvis = ragdoll.pelvisPos();
    reachX = Math.max(reachX, pelvis.x);
    if (pelvis.y < level.water.yTop + 0.35) wet = true;

    if (!wet && speeds.linear < CONFIG.turn.restSpeed && speeds.angular < CONFIG.turn.restAngular) {
      restTime += h;
      if (restTime > CONFIG.turn.restTime && settleStep < 0) settleStep = i;
    } else {
      restTime = 0;
    }
  }

  const moved = level.props.filter((p) => {
    if (p.kinematic) return false;
    const t = p.body.translation();
    return Math.hypot(t.x - p.home.pos.x, t.y - p.home.pos.y, t.z - p.home.pos.z) > 0.25;
  }).length;

  const settled = settleStep >= 0;
  if (settled) settledCount += 1;
  if (wet) wetCount += 1;
  console.log(
    `launch ${String(s + 1).padStart(2)}: peak ${peak.toFixed(1)} m/s  reach x ${reachX.toFixed(1)}  ` +
    `settle ${settled ? (settleStep / 120).toFixed(1) + 's' : 'no'}  joint gap ${(maxPairDev * 100).toFixed(1)} cm (j${worstJoint})  ` +
    `touched ${touched.size}  props moved ${moved}${wet ? '  (splash)' : ''}`
  );

  if (nan) fail(`launch ${s + 1} produced NaN`);
  if (maxPairDev > 0.3) fail(`launch ${s + 1} stretched a joint by ${maxPairDev.toFixed(2)} m`);
  if (!settled && !wet) fail(`launch ${s + 1} never settled and never splashed`);
  if (touched.size === 0) misses += 1;
}

console.log(`\nsettled on the pier: ${settledCount}/${shots.length}, splashed: ${wetCount}/${shots.length}, clean misses: ${misses}/${shots.length}`);
// the roadway itself is deliberately clear now, so a shot down the middle can fly
// clean; what matters is that the pavement props are still reachable
if (misses > 6) fail(`only ${shots.length - misses} of ${shots.length} launches touched any prop`);
if (failures === 0) console.log('OK: ten launches, no NaN, no torn joints, props react, ragdoll settles');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
