// The airborne steering maths: the stick, the axes, and the push it is allowed.
//
// These are the promises the feature makes to the player, pinned in numbers:
// a resting thumb does nothing, a full stick is a direction and not a speed,
// the push is the same at 60 fps as at 30 fps, and it can never brake or
// reverse the shot. The physical feel is checked in the browser; this is the
// contract underneath it.
import { stickVector, worldAxes, steerDir, assistDelta } from '../src/airControl.js';

let fails = 0;
function ok(cond, label) {
  if (!cond) {
    fails += 1;
    console.log(`  FAIL: ${label}`);
  }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
function eq(a, b, label) {
  ok(near(a, b, 1e-6), `${label} (got ${a}, want ${b})`);
}

/* ------------------------------------------------------------------ the stick */

const R = 100;

{
  const v = stickVector(0, 0, R, 0.14);
  ok(v.x === 0 && v.y === 0, 'a still thumb is no command');
}
{
  // inside the deadzone, in any direction
  for (const [dx, dy] of [[8, 0], [0, -9], [6, 6], [-10, 4]]) {
    const v = stickVector(dx, dy, R, 0.14);
    ok(v.x === 0 && v.y === 0, `a wobble of ${dx},${dy} is no command`);
  }
}
{
  const v = stickVector(60, 0, R, 0.14);
  ok(v.x > 0.4 && v.x <= 1, 'a deliberate push steers immediately');
  eq(v.y, 0, 'and only along the axis it was pushed');
}
{
  // past the ring is still just "this way, fully": length 1, direction kept
  const v = stickVector(400, 300, R, 0.14);
  eq(Math.hypot(v.x, v.y), 1, 'a drag past the ring clamps to a full stick');
  ok(v.x > 0 && v.y > 0, 'and keeps its direction');
}
{
  const a = stickVector(70, 0, R, 0.14);
  const b = stickVector(35, 0, R, 0.14);
  ok(a.x > b.x, 'further from the centre steers harder');
}
{
  // the radius scales with the screen: the same thumb travel on a small phone
  const phone = stickVector(45, 0, 60, 0.14);
  const tablet = stickVector(45, 0, 120, 0.14);
  ok(phone.x > tablet.x, 'a short screen reaches full stick sooner');
}
{
  const v = stickVector(NaN, undefined, 0, 0.14);
  ok(Number.isFinite(v.x) && Number.isFinite(v.y) && v.x === 0, 'garbage input is not a command');
}

/* ------------------------------------------------------------------- the axes */

{
  const { right, forward } = worldAxes(0);
  eq(forward.x, 1, 'at yaw 0 the camera looks along +x');
  eq(forward.z, 0, 'and has no z');
  eq(right.x, 0, 'right of that is +z');
  eq(right.z, 1, 'right of that is +z');
}
{
  const { right, forward } = worldAxes(Math.PI / 2);
  eq(forward.z, 1, 'turned a quarter, forward is +z');
  eq(right.x, -1, 'and right is -x');
}

/* --------------------------------------------------------------- the direction */

{
  const d = steerDir(1, 0, 0);
  ok(near(d.x, 0) && near(d.z, 1), 'stick right goes to the right of the screen');
}
{
  const d = steerDir(0, -1, 0);
  ok(near(d.x, 1) && near(d.z, 0), 'stick up goes away from the camera, at the prize');
}
{
  const d = steerDir(0, 1, 0);
  ok(near(d.x, -1), 'stick down goes back toward the player');
}
{
  const d = steerDir(0.7, -0.7, 0);
  eq(Math.hypot(d.x, d.z), 1, 'a diagonal is still a single direction');
  ok(d.x > 0 && d.z > 0, 'and points up and to the right');
}
{
  const d = steerDir(0, 0, 0);
  ok(d.x === 0 && d.z === 0, 'no stick, no direction');
}
{
  // turn the camera and the same thumb still means the same thing on screen
  const turned = steerDir(0, -1, Math.PI / 2);
  ok(near(turned.z, 1), 'with the camera turned, up follows the camera');
}

/* ------------------------------------------------------------------ the push */

const ACC = 2.4;
const MAX = 1.25;
const STEP = 1 / 60;

{
  // the same push whatever the frame rate: 2 frames of 1/30 == 4 frames of 1/60
  const slow = assistDelta({ x: 0, z: 0 }, 1, 0, 1 / 30, ACC, MAX);
  const fast = assistDelta({ x: 0, z: 0 }, 1, 0, STEP, ACC, MAX);
  ok(near(fast.x * 2, slow.x, 1e-9), 'the push is frame-rate independent');
}
{
  const d = assistDelta({ x: 0, z: 0 }, 0, 0, STEP, ACC, MAX);
  ok(d.x === 0 && d.z === 0, 'no direction, no push');
}
{
  // from a standstill the body accelerates, and only up to the cap
  let v = { x: 0, z: 0 };
  let steps = 0;
  while (steps < 600) {
    const d = assistDelta(v, 1, 0, STEP, ACC, MAX);
    v = { x: v.x + d.x, z: v.z + d.z };
    steps += 1;
  }
  ok(v.x <= MAX + 1e-9, `steering never pushes past the cap (got ${v.x})`);
  ok(near(v.x, MAX, 0.02), `and does reach it with the stick held (got ${v.x})`);
  ok(steps > 20, 'it takes a moment to lean, not one frame');
}
{
  // already at the cap in that direction: nothing more to give
  const d = assistDelta({ x: MAX, z: 0 }, 1, 0, STEP, ACC, MAX);
  ok(d.x === 0 && d.z === 0, 'at the cap the push stops');
}
{
  // a record already past the cap is pulled back toward it, never pushed further:
  // the offset the thumb owns can never outgrow its budget
  const d = assistDelta({ x: 20, z: 0 }, 1, 0, STEP, ACC, MAX);
  ok(d.x < 0, 'an over-large lean is eased back toward the cap');
  ok(20 + d.x >= MAX - 1e-9, 'and never past it');
}
{
  // the shot is travelling the other way: the push adds, it never cancels
  const d = assistDelta({ x: -6, z: 0 }, 1, 0, STEP, ACC, MAX);
  ok(d.x > 0, 'pushing against the motion still only adds');
  ok(near(d.x, ACC * STEP, 1e-9), 'and adds the normal amount');
}
{
  // whatever the thumb has already spent, one step never leaves it with more
  // offset than the cap, and never grows it further out than it already was
  const dirs = [[1, 0], [0, 1], [-1, 0], [0.6, -0.8]];
  const spent = [-20, -3, 0, 1.2, 1.3, 12, 25];
  let bad = 0;
  for (const [dx, dz] of dirs) {
    for (const s of spent) {
      for (const t of [1 / 120, 1 / 60, 1 / 30, 0.5]) {
        const v = { x: dx * s, z: dz * s };
        const d = assistDelta(v, dx, dz, t, ACC, MAX);
        const next = Math.hypot(v.x + d.x, v.z + d.z);
        if (next > Math.max(Math.hypot(v.x, v.z), MAX) + 1e-9) bad += 1;
      }
    }
  }
  ok(bad === 0, 'one step never spends past the budget, at any speed or step');
}
{
  const d0 = assistDelta({ x: 0, z: 0 }, 1, 0, STEP, ACC, MAX, 0);
  ok(d0.x === 0, 'a stick at rest adds nothing even with a direction');
  const d = assistDelta({ x: 0, z: 0 }, 1, 0, 0, ACC, MAX);
  ok(d.x === 0, 'a zero step does nothing');
  const big = assistDelta({ x: 0, z: 0 }, 1, 0, 5, ACC, MAX);
  ok(big.x <= MAX, 'a paused tab cannot deliver a huge jump when it resumes');
}

/* --------------------------------------------- what three seconds of it is worth */

{
  // the whole flight, stick held flat out: how far does the thumb actually move
  // the landing? This is the "enough to aim, not enough to guarantee" number.
  let v = { x: 0, z: 0 };
  let travel = 0;
  for (let i = 0; i < 180; i += 1) {
    const d = assistDelta(v, 1, 0, STEP, ACC, MAX);
    v = { x: v.x + d.x, z: v.z + d.z };
    travel += v.x * STEP;
  }
  ok(travel > 1.5 && travel < 4.5, `three seconds of full stick shifts a couple of metres (got ${travel.toFixed(2)})`);
}
{
  // and half a stick for the same time is a smaller correction, not the same one
  let v = { x: 0, z: 0 };
  let travel = 0;
  for (let i = 0; i < 180; i += 1) {
    const d = assistDelta(v, 1, 0, STEP, ACC, MAX, 0.5);
    v = { x: v.x + d.x, z: v.z + d.z };
    travel += v.x * STEP;
  }
  ok(travel > 0.5 && travel < 2.2, `half a stick is a small correction (got ${travel.toFixed(2)})`);
  ok(near(v.x, MAX * 0.5, 0.02), `and tops out at half the lean (got ${v.x.toFixed(2)})`);
}
{
  // a tiny stick is a tiny correction, however long it is held
  let v = { x: 0, z: 0 };
  let travel = 0;
  for (let i = 0; i < 180; i += 1) {
    const d = assistDelta(v, 1, 0, STEP, ACC, MAX, 0.2);
    v = { x: v.x + d.x, z: v.z + d.z };
    travel += v.x * STEP;
  }
  ok(travel < 0.85, `a small adjustment stays small (got ${travel.toFixed(2)})`);
}

/* ------------------------------------------------- the budget the thumb spends */
//
// The venue feeds assistDelta the record of what the thumb has already added,
// not the body's own velocity. That single change is what turns a nudge into full
// control: the same budget can be spent down the lane, across it, or against the
// shot to hold it short, and the sling's momentum is never overwritten.
const SHIFT = 12;
const LEAN = 24;

function fly({ dirX, dirZ, launch = 0, frames = 90, strength = 1 }) {
  const budget = { x: 0, z: 0 };
  let vel = { x: launch, z: 0 };
  let peak = 0;
  for (let i = 0; i < frames; i += 1) {
    const d = assistDelta(budget, dirX, dirZ, STEP, LEAN, SHIFT, strength);
    budget.x += d.x;
    budget.z += d.z;
    vel = { x: vel.x + d.x, z: vel.z + d.z };
    peak = Math.max(peak, Math.hypot(budget.x, budget.z));
  }
  return { vel, budget, peak };
}
{
  const fwd = fly({ dirX: 1, dirZ: 0, launch: 15 });
  ok(fwd.vel.x > 15 + 4, `pushing with the shot reaches further (got ${fwd.vel.x.toFixed(1)} m/s)`);
}
{
  const back = fly({ dirX: -1, dirZ: 0, launch: 15 });
  ok(back.vel.x < 15 - 4, `pushing against it holds the shot short (got ${back.vel.x.toFixed(1)} m/s)`);
  ok(back.vel.x > 0, 'and never reverses it');
}
{
  const side = fly({ dirX: 0, dirZ: 1, launch: 15 });
  ok(near(side.budget.z, SHIFT, 0.05), `a held stick spends the whole sideways budget (got ${side.budget.z.toFixed(2)})`);
  ok(near(side.vel.x, 15, 1e-9), 'and leaves the launch speed alone');
}
{
  // whatever the stick does, the budget can never grow past its cap
  let worst = 0;
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, -1], [0.7, 0.7]]) {
    const r = fly({ dirX: dx, dirZ: dz, launch: 18, frames: 240 });
    worst = Math.max(worst, r.peak);
  }
  ok(worst <= SHIFT + 1e-6, `the thumb can never add more than its budget (got ${worst.toFixed(2)})`);
}
{
  const half = fly({ dirX: 1, dirZ: 0, launch: 12, strength: 0.5 });
  ok(near(half.budget.x, SHIFT * 0.5, 0.05), `half a stick spends half the budget (got ${half.budget.x.toFixed(2)})`);
}

console.log(fails === 0 ? 'daily-air: all checks passed' : `daily-air: ${fails} failure(s)`);
if (fails) process.exit(1);
