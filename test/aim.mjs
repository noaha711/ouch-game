// Acceptance test for the launch mechanic: the aim maths on its own, then real
// launches across power levels and angles in the same physics world the game uses.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { aimFromDrag, aimSpeed, aimDirection, flightPath, pouchOrigin, pullAxis } from '../src/aim.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
const L = CONFIG.launch;
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------------------------------------------------------------- aim maths
const reach = 180; // a mid-range phone's full-pull travel
{
  // power grows with the pull and tops out at the cap
  let prev = -1;
  let monotone = true;
  for (let len = 0; len <= reach * 1.4; len += 6) {
    const shot = aimFromDrag(0, len, reach);
    if (shot.power < prev - 1e-9) monotone = false;
    prev = shot.power;
  }
  if (!monotone) fail('power is not monotonic in the pull length');
  if (aimFromDrag(0, reach, reach).power !== 1) fail('a full-length pull is not full power');
  if (aimFromDrag(0, reach * 3, reach).power !== 1) fail('power is not capped at the maximum');
  if (aimSpeed(L.overReach) > L.maxSpeed + 1e-9) fail('the hardest shot exceeds the authored speed');
  if (aimFromDrag(0, 0, reach).power !== 0) fail('no pull is not zero power');
  console.log(`power: tap ${aimFromDrag(0, 6, reach).power.toFixed(2)}  half ${aimFromDrag(0, reach / 2, reach).power.toFixed(2)}  full ${aimFromDrag(0, reach, reach).power.toFixed(2)}  over-pull ${aimFromDrag(0, reach * 2, reach).power.toFixed(2)}`);

  // the release speed sits inside the balanced band and follows power
  let lastSpeed = -1;
  for (let p = 0; p <= 1.0001; p += 0.05) {
    const s = aimSpeed(p);
    if (s < L.minSpeed - 1e-9 || s > L.maxSpeed + 1e-9) fail(`speed ${s.toFixed(2)} escapes the min..max band`);
    if (s < lastSpeed - 1e-9) fail('release speed does not grow with power');
    lastSpeed = s;
  }

  // the low end of the pull: every release that moved the finger is a shot now
  // (Part 15), so the weakest one is a 1% pull. It has to be a hop the player can
  // use for something close, not a throw: a straight line from minSpeed to
  // maxSpeed made it a ten-metre lob, which is what made a light drag feel broken.
  const firesAt = 0.05;
  const hopFrom = pouchOrigin(firesAt, 0, L.pitchBase);
  const hopPath = flightPath(hopFrom, firesAt, 0, L.pitchBase);
  const hopSpeed = aimSpeed(firesAt);
  const hopRange = Math.hypot(hopPath.x - hopFrom.x, hopPath.z - hopFrom.z);
  let hopRise = 0;
  for (let i = 0; i <= 20; i += 1) hopRise = Math.max(hopRise, hopPath.at((hopPath.t * i) / 20).y - hopFrom.y);
  console.log(`light pull (${(firesAt * 100).toFixed(0)}% of the drag): ` +
    `${hopSpeed.toFixed(1)} m/s, rises ${hopRise.toFixed(1)} m, lands ${hopRange.toFixed(1)} m out`);
  if (!(hopSpeed < 7.5)) fail(`the light pull still throws at ${hopSpeed.toFixed(1)} m/s, too hard to be a hop`);
  if (!(hopRange > 1.5 && hopRange < 8)) fail(`the light pull lands ${hopRange.toFixed(1)} m out, not a short hop`);
  // Part 15 made every pull a shot, so 5% is now a real light shot and not the
  // weakest one: it hops a third of a metre and lands a couple of metres out
  if (!(hopRise > 0.25)) fail(`the light pull only rises ${hopRise.toFixed(2)} m, it does not leave the pouch`);
  if (!(hopPath.t > 0.3)) fail('the light pull has no air under it at all');
  // the easing must not touch the tuned end: full power is still exactly maxSpeed
  if (!near(aimSpeed(1), L.maxSpeed, 1e-9)) fail('full power no longer releases at maxSpeed');
  // and the whole curve stays monotonic and finite, tap to over-pull
  let lastEased = -1;
  for (let p = 0; p <= 1.0001; p += 0.01) {
    const s = aimSpeed(p);
    if (!Number.isFinite(s)) fail(`release speed is not a number at power ${p.toFixed(2)}`);
    if (!(s >= lastEased - 1e-9)) fail(`release speed dips at power ${p.toFixed(2)}`);
    lastEased = s;
  }

  // pull left fires right, pull right fires left, and it is symmetric
  const left = aimFromDrag(-90, 60, reach);
  const right = aimFromDrag(90, 60, reach);
  if (!(left.yaw > 0 && right.yaw < 0)) fail('the shot does not mirror the pull direction');
  if (!near(left.yaw, -right.yaw, 1e-9)) fail('the aim is not symmetric left to right');
  if (!near(left.pitch, right.pitch, 1e-9)) fail('a side pull changes the vertical angle');
  if (Math.abs(left.yaw) > L.yawRange + 1e-9) fail('yaw can exceed the authored range');

  // the dead band: a thumb wobble keeps the shot straight, a real side pull turns it
  const straight = aimFromDrag(-14, 96, reach);
  if (straight.yaw !== 0) fail(`a 15% sideways drift still turns the shot (${straight.yaw.toFixed(3)} rad)`);
  if (aimFromDrag(0, 96, reach).yaw !== 0) fail('a straight pull is not straight');
  const turned = aimFromDrag(-70, 70, reach);
  if (!(Math.abs(turned.yaw) > straight.yaw + 0.1)) fail('the dead band swallows a deliberate side pull');
  console.log(`yaw: straight ${straight.yaw.toFixed(3)}  wobble ${straight.yaw.toFixed(3)}  real pull ${turned.yaw.toFixed(3)} rad`);

  // vertical: down = up, up = down, clamped at both ends
  const down = aimFromDrag(0, 120, reach);
  const up = aimFromDrag(0, -120, reach);
  if (!(down.pitch > L.pitchBase && up.pitch < L.pitchBase)) fail('pull down does not aim up');
  if (down.pitch > L.pitchMax + 1e-9 || up.pitch < L.pitchMin - 1e-9) fail('pitch escapes its clamp');
  if (!near(aimFromDrag(0, 120, reach).pitch, down.pitch, 1e-9)) fail('pitch is not repeatable');
  if (pullAxis(1, 0.15) !== 1) fail('the dead band changes the full-pull extreme');
  console.log(`pitch: high ${down.pitch.toFixed(2)}  base ${L.pitchBase.toFixed(2)}  low ${up.pitch.toFixed(2)} (clamp ${L.pitchMin}..${L.pitchMax})`);

  // a plain full pull, at the angle a level pull gives, should carry deep into the
  // block without launching clean over it
  const natural = flightPath(pouchOrigin(1, 0, L.pitchBase), 1, 0, L.pitchBase);
  console.log(`plain full pull: lands x ${natural.x.toFixed(1)} m (the shops run to x 90, the far buildings start at x 94)`);
  if (!(natural.x > 58 && natural.x < 82)) {
    fail(`a plain full pull lands at x ${natural.x.toFixed(1)}, outside the tuned band`);
  }

  // the predicted path starts at the pouch and finishes on the deck
  const p0 = pouchOrigin(1, 0.3, 0.4);
  const path = flightPath(p0, 1, 0.3, 0.4);
  if (!(path.t > 0.2 && path.t <= L.arcMaxTime)) fail('the predicted flight time is nonsense');
  if (path.at(path.t).y > L.arcGroundY + 0.4) fail('the predicted path never reaches the deck');
  if (!near(path.at(0).x, p0.x, 1e-6)) fail('the predicted path does not start in the pouch');
  console.log(`arc: lands ${(path.x - p0.x).toFixed(1)} m downrange after ${path.t.toFixed(2)}s`);
}

// ------------------------------------------------------------ real launches
function makeWorld({ props = true } = {}) {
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

/** Fly one shot and report what the body actually did. `props: false` clears
 *  the loose street furniture first, so a shot is judged on the launcher alone
 *  and not on whether it happened to clip a crate on the way down. */
function fly(power, pitch, yaw, { props = true } = {}) {
  const { world, events, level, ragdoll } = makeWorld({ props });
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  if (!props) {
    for (const prop of level.props) world.removeRigidBody(prop.body);
    level.props.length = 0;
  }
  const speed = aimSpeed(power);
  ragdoll.launch(aimDirection(yaw, pitch), speed, 0);
  const start = ragdoll.pelvisPos();
  const v0 = ragdoll.pelvisLinvel();
  let peak = start.y;
  let landX = start.x;
  let landZ = start.z;
  let landed = false;
  for (let i = 0; i < Math.round(8 / h); i += 1) {
    ragdoll.flail(h, i * h);
    ragdoll.clampSpeeds();
    world.step(events);
    ragdoll.clampSpeeds();
    const p = ragdoll.pelvisPos();
    peak = Math.max(peak, p.y);
    if (!landed && p.y < L.arcGroundY) {
      landed = true;
      landX = p.x;
      landZ = p.z;
    }
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) fail(`power ${power} pitch ${pitch} produced NaN`);
  }
  return {
    speed,
    launchSpeed: Math.hypot(v0.x, v0.y, v0.z),
    peak,
    range: Math.hypot(landX - start.x, landZ - start.z),
  };
}

const rows = [];
const cases = [];
for (const power of [0.2, 0.35, 0.65, 1.0]) {
  for (const pitch of [-0.2, 0.3, 0.7]) cases.push({ power, pitch, yaw: 0 });
}
// the pull a player actually makes by dragging straight down: steep, and the one
// a light drag gives at the bottom of the range
cases.push({ power: 0.2, pitch: 1.0, yaw: 0 });
for (const yaw of [-0.6, 0.6]) cases.push({ power: 0.85, pitch: 0.35, yaw });
// the steepest shot the pull can reach: maximum height, least range
cases.push({ power: 1.0, pitch: L.pitchMax, yaw: 0 });
for (const c of cases) {
  const r = fly(c.power, c.pitch, c.yaw);
  rows.push({ ...c, ...r });
  if (!near(r.launchSpeed, r.speed, 0.6)) {
    fail(`release speed ${r.launchSpeed.toFixed(1)} does not match aim speed ${r.speed.toFixed(1)}`);
  }
  if (r.range < 1.5) fail(`power ${c.power} pitch ${c.pitch} yaw ${c.yaw} barely moves (${r.range.toFixed(1)} m)`);
}

for (const r of rows) {
  console.log(
    `power ${r.power.toFixed(2)} pitch ${r.pitch.toFixed(2)} yaw ${r.yaw.toFixed(2)}: ` +
    `${r.speed.toFixed(1)} m/s  peak ${r.peak.toFixed(1)} m  range ${r.range.toFixed(1)} m`
  );
}

const pick = (power, pitch, yaw = 0) => rows.find((r) => r.power === power && r.pitch === pitch && r.yaw === yaw);
// more power always goes further, at every angle. This is measured on an empty
// street: on the real one a low shot can hit a crate and bounce, so a weaker
// shot that clips the crate can roll further than a stronger one that lands
// short of it. The launch itself has to stay monotonic.
for (const pitch of [-0.2, 0.3, 0.7]) {
  const powers = [0.35, 0.65, 1.0];
  const clean = powers.map((power) => fly(power, pitch, 0, { props: false }));
  console.log(`clean power ${pitch}: ${clean.map((r, i) => `${powers[i]}:${r.range.toFixed(1)}`).join(' < ')} m`);
  if (!(clean[0].range < clean[1].range && clean[1].range < clean[2].range)) {
    fail(`range does not grow with power at pitch ${pitch} (${clean.map((r) => r.range.toFixed(1)).join(', ')})`);
  }
}

// the tuned envelope: a full pull carries deep into the block but no aim can throw
// the body past the edge of the map at x 103
const wall = 103 + 10.5; // ground edge, measured from the sling
let best = 0;
let worst = 0;
for (let pitch = -0.3; pitch <= 1.0001; pitch += 0.05) {
  for (let yaw = -L.yawRange; yaw <= L.yawRange + 1e-6; yaw += L.yawRange / 4) {
    const p0 = pouchOrigin(1, yaw, pitch);
    const path = flightPath(p0, 1, yaw, pitch);
    best = Math.max(best, path.x);
    worst = Math.max(worst, Math.hypot(path.x - p0.x, path.z - p0.z));
  }
}
console.log(`\nhardest full pull: ${worst.toFixed(1)} m downrange, lands at x ${best.toFixed(1)} (edge ${wall.toFixed(0)})`);
if (worst > wall - 1) fail(`a full pull can fly ${worst.toFixed(1)} m, past the edge of the map at ${wall.toFixed(0)}`);
if (best < 65) fail(`the hardest full pull only reaches x ${best.toFixed(1)}, too weak for the length of the block`);
if (best > 90) fail(`the hardest full pull reaches x ${best.toFixed(1)}, still too powerful`);
const full = pick(1.0, 0.7);
if (full.range < 70) fail(`a full pull only reaches ${full.range.toFixed(1)} m, too weak for the length of the block`);
// the angle range is real: flat, lofted and high shots all behave differently
const flat = pick(1.0, -0.2);
const mid = pick(1.0, 0.3);
const loft = pick(1.0, 0.7);
if (!(loft.peak > mid.peak && mid.peak > flat.peak)) fail('a higher aim does not go higher');
if (!(mid.range > flat.range)) fail('aiming up does not go further than aiming down');
const steep = rows.find((r) => r.pitch === L.pitchMax && r.power === 1);
if (!(steep.peak > loft.peak)) fail('the steepest aim is not the highest shot');
if (!(steep.range < loft.range)) fail('the steepest aim should trade range for height');
// the light pull, flown for real: it leaves the sling, arcs and lands like any
// other shot, just close by
const light = pick(0.2, 1.0);
if (!light) fail('the light pull case is missing');
else {
  if (!(light.peak > 2.6 + 0.5)) fail(`a light pull only rises to ${light.peak.toFixed(1)} m, it never leaves the pouch`);
  if (!(light.range > 2 && light.range < 12)) fail(`a light pull lands ${light.range.toFixed(1)} m out, outside the hop band`);
  if (!near(light.launchSpeed, light.speed, 0.6)) fail('a light pull does not release at its aim speed');
}
// sideways shots actually travel sideways
const leftShot = rows.find((r) => r.yaw === -0.6);
const rightShot = rows.find((r) => r.yaw === 0.6);
if (!(leftShot && rightShot)) fail('side shots missing');
else if (!(Math.abs(leftShot.range - rightShot.range) < 2.5)) fail('left and right shots are not comparable');
console.log(`angles: flat peak ${flat.peak.toFixed(1)} / range ${flat.range.toFixed(1)}  ` +
  `lofted peak ${loft.peak.toFixed(1)} / range ${loft.range.toFixed(1)}  ` +
  `steepest peak ${steep.peak.toFixed(1)} / range ${steep.range.toFixed(1)}  ` +
  `side shots ${leftShot.range.toFixed(1)} vs ${rightShot.range.toFixed(1)} m`);

if (failures === 0) console.log('OK: aim, power, angle and release all behave across the range');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
