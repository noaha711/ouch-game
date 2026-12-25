// Phase 8 — performance: what the physics world costs at rest, and what the
// sleep rules buy. Headless (no renderer), so the numbers are CPU only.
//
// Run with: node test/perf-audit.mjs   (exits non-zero when a budget is missed)
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, GROUND } from '../src/level.js';
import { createParkLevel, PARK_GROUND, setFxFocus } from '../src/park.js';
import { createThemeParkLevel } from '../src/themepark.js';

await RAPIER.init();
const DT = 1 / 60;
const LAUNCH = CONFIG.launch.origin; // the camera sits just behind the sling

const failures = [];
const fail = (m) => failures.push(m);

function build(create) {
  const world = new RAPIER.World({ x: 0, y: -Math.abs(CONFIG.physics.gravity), z: 0 });
  world.timestep = CONFIG.physics.timestep;
  const level = create(world);
  world.step();
  return { world, level };
}

/** What the game does each frame: step, then float the water props. */
function settle({ world, level }, frames) {
  for (let i = 0; i < frames; i += 1) {
    world.step();
    if (level.buoyancy) level.buoyancy(DT);
    if (level.current) level.current(DT);
  }
}

function timeSteps(world, n = 30) {
  const t = performance.now();
  for (let i = 0; i < n; i += 1) world.step();
  return (performance.now() - t) / n;
}

function audit(name, built, budget) {
  const { world, level } = built;
  const props = level.props.filter((p) => p.body && p.body.isDynamic());
  const awake = () => props.filter((p) => !p.body.isSleeping());

  setFxFocus(LAUNCH.x, LAUNCH.z);
  settle(built, 900); // fifteen seconds of play at rest
  const awakeRest = awake().length;
  const stepRest = timeSteps(world);

  // everything moving at once: the worst case a blast or a long topple creates
  for (const p of props) p.body.wakeUp();
  const stepAll = timeSteps(world, 20);
  // and the floor: the same world with nothing loose in it at all
  for (const p of props) p.body.sleep();
  const stepAsleep = timeSteps(world, 20);
  settle(built, 60);

  const floats = props.filter((p) => p.floats).length;
  console.log(`\n=== ${name}`);
  console.log(`  bodies ${world.bodies.len()}, colliders ${world.colliders.len()}, dynamic props ${props.length}`);
  console.log(`  awake at rest: ${awakeRest} (${floats} of them are floats in water)`);
  console.log(
    `  one physics step: ${stepAsleep.toFixed(2)} ms with everything asleep, ${stepRest.toFixed(2)} ms at rest, ` +
      `${stepAll.toFixed(2)} ms with every prop awake`,
  );

  if (awakeRest > budget.awake) {
    fail(`${name}: ${awakeRest} props are still awake at rest (budget ${budget.awake})`);
  }
  // the loose props at rest may cost something, but not the world's whole budget:
  // if they do, the sleep rules have stopped working
  if (stepRest > stepAsleep * budget.mult) {
    fail(
      `${name}: the at-rest step (${stepRest.toFixed(2)} ms) is ${(stepRest / stepAsleep).toFixed(1)}x the ` +
        `all-asleep step (${stepAsleep.toFixed(2)} ms), over the ${budget.mult}x budget — the sleep rules are not doing their job`,
    );
  }
  return { awakeRest, stepRest, stepAll, stepAsleep, floats, props: props.length, bodies: world.bodies.len() };
}

const park = audit(
  'SPLASH WORLD',
  (() => {
    const world = new RAPIER.World({ x: 0, y: -Math.abs(CONFIG.physics.gravity), z: 0 });
    world.timestep = CONFIG.physics.timestep;
    const level = createParkLevel(RAPIER, world, { crowdDensity: 1 });
    world.step();
    return { world, level };
  })(),
  { awake: 55, mult: 2.5 },
);

const city = audit(
  'URBAN JUNGLE',
  (() => {
    const world = new RAPIER.World({ x: 0, y: -Math.abs(CONFIG.physics.gravity), z: 0 });
    world.timestep = CONFIG.physics.timestep;
    const level = createLevel(RAPIER, world, { crowdDensity: 1 });
    world.step();
    return { world, level };
  })(),
  { awake: 20, mult: 2.5 },
);

// The third level: a round park whose rides never sleep, so the budget allows a
// few more bodies awake at rest than the other two.
const theme = audit(
  'THEME PARK',
  (() => {
    const world = new RAPIER.World({ x: 0, y: -Math.abs(CONFIG.physics.gravity), z: 0 });
    world.timestep = CONFIG.physics.timestep;
    const level = createThemeParkLevel(RAPIER, world);
    world.step();
    return { world, level };
  })(),
  { awake: 40, mult: 3 },
);

// A/B the float LOD in the same measurement: a radius past the end of the map is
// the behaviour before it existed (every float bobs), so the two runs differ only
// in that one rule.
function parkAt(focusX, radius) {
  const world = new RAPIER.World({ x: 0, y: -Math.abs(CONFIG.physics.gravity), z: 0 });
  world.timestep = CONFIG.physics.timestep;
  const level = createParkLevel(RAPIER, world, { crowdDensity: 1 });
  world.step();
  const prev = CONFIG.performance.floatSleep;
  CONFIG.performance.floatSleep = radius;
  setFxFocus(focusX, 0);
  settle({ world, level }, 900);
  const awake = level.props.filter((p) => p.body && p.body.isDynamic() && !p.body.isSleeping()).length;
  const step = timeSteps(world);
  CONFIG.performance.floatSleep = prev;
  return { awake, step };
}

const noLod = parkAt(LAUNCH.x, 1e9);
const withLod = parkAt(LAUNCH.x, CONFIG.performance.floatSleep);
console.log(`\nfloat LOD at the sling: ${noLod.awake} awake / ${noLod.step.toFixed(2)} ms per step without it, ` +
  `${withLod.awake} awake / ${withLod.step.toFixed(2)} ms with it`);
if (withLod.awake >= noLod.awake) fail('float LOD: no props were put to sleep that would otherwise be bobbing');
if (withLod.awake > 55) fail(`float LOD: ${withLod.awake} props still awake at rest`);

// The same, with the camera at the far end: the set of near floats moves with it,
// so the count has to stay in the same ballpark rather than fall to zero.
const farLod = parkAt(170, CONFIG.performance.floatSleep);
console.log(`float LOD at the wave pool: ${farLod.awake} awake / ${farLod.step.toFixed(2)} ms per step`);
if (farLod.awake > 75) fail(`float LOD: ${farLod.awake} props awake with the focus at the far end`);

console.log('\nsummary');
for (const [label, r] of [['park', park], ['city', city], ['theme', theme]]) {
  console.log(
    `  ${label}: ${r.props} dynamic props, ${r.awakeRest} awake at rest, step ` +
      `${r.stepAsleep.toFixed(2)} asleep / ${r.stepRest.toFixed(2)} rest / ${r.stepAll.toFixed(2)} all awake ms`,
  );
}

if (failures.length) {
  console.log(`\nFAIL — ${failures.length} problem${failures.length === 1 ? '' : 's'}`);
  for (const f of failures) console.log(`  ${f}`);
  process.exit(1);
}
console.log('\nOK: the props settle, the water props sleep where they are not watched, and a resting world is cheaper than a busy one');
