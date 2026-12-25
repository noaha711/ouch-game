// Impact system: strength from closing speed / prop / body part, four tiers, and a
// reaction that never tears the ragdoll apart however many hits land in a row.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { closingSpeed, impactStrength, impactTier, tierRank, hardness, partWeight, tiers } from '../src/impact.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

/* ------------------------------------------------------------------ maths */

ok(Math.abs(closingSpeed({ x: 3, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }) - 2) < 1e-6, 'closing speed is relative');
ok(closingSpeed(null, null) === 0, 'missing motion means no speed, not a crash');

const ref = CONFIG.impact.referenceSpeed;
const at = (speed, opts = {}) => impactStrength({ speed, reference: ref, ...opts });

ok(at(2) < at(6) && at(6) < at(12) && at(12) < at(24), 'strength rises with closing speed');
ok(at(10, { type: 'car' }) > at(10, { type: 'crate' }) && at(10, { type: 'crate' }) > at(10, { type: 'cone' }), 'hard props hit harder than soft ones');
ok(at(10, { part: 'head' }) > at(10, { part: 'torso' }) && at(10, { part: 'torso' }) > at(10, { part: 'shinL' }), 'the head reads harder than the torso, the torso harder than a shin');
ok(at(10, { mass: 400 }) > at(10, { mass: 1 }), 'a heavy prop stops you harder than a light one');
ok(at(1000) <= 2.4, 'strength is capped so nothing can escalate forever');
ok(at(-5) === 0 && at(NaN) === 0 && at(0) === 0, 'nonsense speeds give no impact');
ok(hardness('unknown-thing') === 1, 'unknown props sit in the middle');
ok(partWeight('nope') === 1, 'unknown body parts sit in the middle');

const t = (speed, opts) => impactTier(at(speed, opts));
ok(t(2) === 'light', 'a slow bump is light');
ok(t(6) === 'medium', 'a walking-pace whack is medium');
ok(t(12) === 'heavy', 'a fast hit is heavy');
ok(t(24, { type: 'car' }) === 'extreme', 'a full-power hit on a car is extreme');
ok(tiers().join() === 'light,medium,heavy,extreme', 'the four tiers are named as designed');
ok(tierRank('extreme') === 3 && tierRank('light') === 0 && tierRank('bogus') === 0, 'ranks are stable');

// a whole launch at full power into the street: what does the first contact read as?
const fullSpeed = 30;
console.log(`tiers: ${tiers().join(' → ')} (full-power hit into a crate reads "${t(fullSpeed, { type: 'crate' }) }", into a car "${t(fullSpeed, { type: 'car' })}")`);

/* ------------------------------------------------- reaction stability */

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

{
  const { world, events, level, ragdoll } = makeWorld();
  ragdoll.hold(CONFIG.launch.origin, 0);
  level.reset();
  ragdoll.launch({ x: 1, y: 0.2, z: 0 }, 24, 0);
  let gap = 0;
  let maxSpeed = 0;
  let nan = false;

  // twenty hits in a row, the way a slide through a prop pile arrives
  for (let i = 0; i < 20; i += 1) {
    const name = ['head', 'torso', 'armLL', 'shinR', 'pelvis'][i % 5];
    ragdoll.react(name, 1.5 + (i % 3) * 0.4, { x: 1, z: 0.3 }, (i % 2 ? 1 : -1) * 0.4);
    for (let s = 0; s < 12; s += 1) {
      ragdoll.clampSpeeds();
      world.step(events);
      ragdoll.clampSpeeds();
    }
    for (const j of ragdoll.joints) gap = Math.max(gap, anchorGap(j));
    const sp = ragdoll.speeds();
    maxSpeed = Math.max(maxSpeed, sp.linear, sp.angular);
    const p = ragdoll.pelvisPos();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) nan = true;
  }

  console.log(`twenty stacked hits: worst joint gap ${(gap * 100).toFixed(1)} cm, fastest thing ${maxSpeed.toFixed(1)}`);
  ok(!nan, 'stacked reactions produced NaN');
  ok(gap < 0.3, 'stacked reactions tore the ragdoll apart');
  ok(maxSpeed <= CONFIG.ragdoll.maxLinearSpeed + 0.5, 'stacked reactions exceeded the speed cap');
}

/* ---------------------------------------------------- which props move */

{
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = h;
  const level = createLevel(RAPIER, world);
  const car = level.props.find((p) => p.type === 'car');
  const crate = level.props.find((p) => p.type === 'crate');
  const crateMass = crate ? crate.body.mass() : 0;
  const looseMasses = level.props.filter((p) => !p.kinematic).map((p) => p.body.mass());
  const heaviestLoose = looseMasses.length ? Math.max(...looseMasses) : 0;
  console.log(
    `prop masses: crate ${crateMass.toFixed(1)} kg, heaviest loose prop ${heaviestLoose.toFixed(0)} kg, ` +
    `traffic kinematic: ${!!(car && car.kinematic)} (a body shoves up to ${CONFIG.impact.shoveMaxMass} kg)`
  );
  ok(!!(car && car.kinematic), 'traffic is kinematic, so a body can never shove a car');
  ok(crateMass > 0 && crateMass < CONFIG.impact.shoveMaxMass, 'a crate should be light enough to shove along the hit');
  ok(heaviestLoose > CONFIG.impact.shoveMaxMass, 'the heaviest loose prop is too heavy to shove');
  ok(CONFIG.impact.shove * 3 < 1.5, 'even an extreme shove adds under 1.5 m/s: a nudge, not a second collision');
  ok(CONFIG.impact.dust.length === 4 && CONFIG.impact.dust[0] === 0, 'a light hit makes no dust at all');
  ok(CONFIG.impact.reactMinSpeed > 0, 'a nearly-still body is not kicked again');
  ok(CONFIG.impact.reactCooldown > 0, 'reactions are throttled so a pile cannot keep kicking the body');
}

if (failures === 0) console.log('OK: impacts scale with speed, prop and body part, and reactions stay stable under stacked hits');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
