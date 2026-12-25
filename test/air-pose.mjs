// The airborne pose: what the limbs are asked to do in the air.
//
// The physical follow-through is checked in the browser and in test/ragdoll.mjs.
// This pins the shape itself, because it is the part that decides whether the
// animation reads: a slow shot sprawls, a fast one dives, and the thumb bends
// the pose in the direction it is pushed, with both arms answering.
import { createAirPose } from '../src/airPose.js';
import { CONFIG } from '../src/config.js';

let fails = 0;
const ok = (cond, label) => {
  if (!cond) {
    fails += 1;
    console.log(`  FAIL: ${label}`);
  }
};
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z))) * 57.3;
const finite = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

/** Run the sampler for `sec` seconds at 120 Hz and return the settled bones. */
function settle(steer, speed, sec = 1.4) {
  const pose = createAirPose(CONFIG);
  let bones = null;
  for (let i = 0; i < Math.round(sec * 120); i += 1) {
    bones = pose.update(1 / 120, { speed, vel: { x: speed, y: -1, z: 0 }, steer, yaw: 0 });
  }
  return bones;
}

const BONES = ['armUL', 'armUR', 'armLL', 'armLR', 'thighL', 'thighR', 'shinL', 'shinR', 'head', 'spine'];

/* ---- every bone is a unit direction, and never NaN ------------------------- */
{
  const b = settle(null, 18);
  for (const name of BONES) {
    ok(!!b[name] && finite(b[name]), `${name} is a real direction`);
    ok(Math.abs(Math.hypot(b[name].x, b[name].y, b[name].z) - 1) < 1e-6, `${name} is a unit vector`);
  }
  ok(Number.isFinite(b.steer.x) && b.steer.x === 0 && b.steer.y === 0, 'no thumb means no steer');
}

/* ---- the flight decides the style ----------------------------------------- */
{
  const slow = settle(null, 4);
  const mid = settle(null, 18);
  const fast = settle(null, 30);
  ok(slow.style === 'tuck', `a slow lob tucks (${slow.style})`);
  ok(mid.style === 'spread', `a mid shot sprawls (${mid.style})`);
  ok(fast.style === 'dive', `a fast shot dives (${fast.style})`);
  ok(angle(slow.armUL, fast.armUL) > 40, `the arms change ${angle(slow.armUL, fast.armUL).toFixed(0)} deg from a lob to a dive`);
  ok(angle(slow.thighL, fast.thighL) > 30, `the legs change ${angle(slow.thighL, fast.thighL).toFixed(0)} deg from a lob to a dive`);
  // a dive lies the body along its own path instead of sailing upright
  ok(fast.spine.x > 0.5, `a dive pitches the spine into the flight (x ${fast.spine.x.toFixed(2)})`);
  ok(fast.pelvis && fast.pelvis.x > 0.4, 'a dive leans the hips into the flight too');
  ok(!mid.pelvis || mid.pelvis.x < fast.pelvis.x * 0.7, 'a mid shot leans the hips less than a dive');
}

/* ---- the thumb bends the pose, and both arms answer ----------------------- */
{
  const base = settle(null, 18);
  for (const [name, steer] of [['right', { x: 1, y: 0 }], ['left', { x: -1, y: 0 }]]) {
    const b = settle(steer, 18);
    ok(angle(base.armUL, b.armUL) > 15, `${name}: the near arm answers (${angle(base.armUL, b.armUL).toFixed(0)} deg)`);
    ok(angle(base.armUR, b.armUR) > 15, `${name}: the far arm answers (${angle(base.armUR, b.armUR).toFixed(0)} deg)`);
    ok(angle(base.thighL, b.thighL) > 10, `${name}: the legs scissor (${angle(base.thighL, b.thighL).toFixed(0)} deg)`);
  }
  // the two arms move opposite ways: that is a bank, not a wave
  const right = settle({ x: 1, y: 0 }, 18);
  ok(right.armUL.y < base.armUL.y && right.armUR.y > base.armUR.y, 'a right push drops one arm and lifts the other');
  // up reaches overhead, down opens the arms as a brake
  const up = settle({ x: 0, y: -1 }, 18);
  const down = settle({ x: 0, y: 1 }, 18);
  ok(up.armUL.y > base.armUL.y + 0.15, 'pushing up lifts the arms overhead');
  ok(angle(base.armUL, down.armUL) > 20, `pushing down opens the arms (${angle(base.armUL, down.armUL).toFixed(0)} deg)`);
  ok(angle(base.head, up.head) > 8, 'the head follows the thumb');
}

/* ---- the thumb eases in, it does not snap --------------------------------- */
{
  const pose = createAirPose(CONFIG);
  const first = pose.update(1 / 120, { speed: 18, vel: { x: 18, y: 0, z: 0 }, steer: { x: 1, y: 0 }, yaw: 0 });
  ok(first.steer.x > 0 && first.steer.x < 0.5, `the first frame is a lean, not a jump (${first.steer.x.toFixed(2)})`);
  let last = first;
  for (let i = 0; i < 120; i += 1) last = pose.update(1 / 120, { speed: 18, vel: { x: 18, y: 0, z: 0 }, steer: { x: 1, y: 0 }, yaw: 0 });
  ok(last.steer.x > 0.95, `a held thumb arrives (${last.steer.x.toFixed(2)})`);
  // and it lets go again
  for (let i = 0; i < 120; i += 1) last = pose.update(1 / 120, { speed: 18, vel: { x: 18, y: 0, z: 0 }, steer: null, yaw: 0 });
  ok(Math.abs(last.steer.x) < 0.05, `a lifted thumb releases (${last.steer.x.toFixed(2)})`);
}

/* ---- the pose turns with the body, so a tumble does not fight it ---------- */
{
  const pose = createAirPose(CONFIG);
  let upright = null;
  let rolled = null;
  for (let i = 0; i < 120; i += 1) {
    upright = pose.update(1 / 120, { speed: 20, vel: { x: 20, y: 0, z: 0 }, steer: null, yaw: 0, up: { x: 0, y: 1, z: 0 } });
  }
  const pose2 = createAirPose(CONFIG);
  for (let i = 0; i < 120; i += 1) {
    rolled = pose2.update(1 / 120, { speed: 20, vel: { x: 20, y: 0, z: 0 }, steer: null, yaw: 0, up: { x: 0, y: 0, z: 1 } });
  }
  ok(angle(upright.armUL, rolled.armUL) > 10, `a rolled body carries the pose with it (${angle(upright.armUL, rolled.armUL).toFixed(0)} deg)`);
}

if (fails) {
  console.log(`FAILED: ${fails} air pose check(s)`);
  process.exit(1);
}
console.log('OK: the airborne pose sprawls, dives, and answers the thumb');
