// The water park has to be playable, not scenery. This drives the real level
// with a real ragdoll and checks every attraction the park promises: pools that
// hold you up, the river that carries you, the wave that shoves you, fountains
// that throw you, flumes that ride you down and the bowl that spins you out.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel, CHUTES, JETS, KIOSKS, POOLS, BOWL } from '../src/park.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); else console.log('  ok:', msg); };

const g = Math.abs(CONFIG.physics.gravity);
const h = CONFIG.physics.timestep;

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const level = createParkLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, level, ragdoll };
}

/** Keep the whole park awake the way main.js does, one physics step at a time. */
function makeStepper(state) {
  const { world, level, ragdoll } = state;
  let now = 0;
  return {
    get now() { return now; },
    step(frames = 1) {
      for (let i = 0; i < frames; i += 1) {
        world.step();
        level.buoyancy(h);
        level.current(h);
        level.playerWater(h, ragdoll, now, null);
        level.ride(h, ragdoll, now);
        level.bowlRide(h, ragdoll, now);
        level.tickFx(h);
        now += h;
      }
      return now;
    },
  };
}

const drop = (ragdoll, x, y, z) => ragdoll.place({ x, y, z }, 0);
const pelvis = (ragdoll) => ragdoll.pelvisPos();

/* ------------------------------------------------------------------ pools */
// Landing in water has to hold you at the surface, not let you sink to the
// bottom: the same float the player feels after a full-power cannonball.
{
  const state = makeWorld();
  const s = makeStepper(state);
  const testPools = ['wave', 'kids', 'river'].map((id) => POOLS.find((p) => p.id === id)).filter(Boolean);
  ok(testPools.length === 3, 'the three headline pools exist');
  for (const p of testPools) {
    // the river is a ring around an island now, so aim at the water on its path
    const onPath = p.channel ? state.level.riverPath().pts[6] : null;
    const cx = onPath ? onPath.x : (p.x0 + p.x1) / 2;
    const cz = onPath ? onPath.z : (p.z0 + p.z1) / 2;
    drop(state.ragdoll, cx, p.surface + 2.2, cz);
    const splash = state.level.enterWater({ x: cx, y: p.surface - 0.2, z: cz });
    s.step(180);
    const pos = pelvis(state.ragdoll);
    const inWater = state.level.inWater(pos);
    console.log(`  ${p.id}: pelvis y ${pos.y.toFixed(2)} (surface ${p.surface.toFixed(2)})`);
    ok(!!splash && splash.id === p.id, `${p.id}: hitting the water fires the splash`);
    ok(Math.abs(pos.y - p.surface) < 1.4, `${p.id}: the water holds the body at the surface`);
    ok(inWater && inWater.id === p.id, `${p.id}: the body reads as being in the water`);
  }
}

/* -------------------------------------------------------------- the river */
// The lazy river carries what floats in it downstream: one axis, at a walk.
{
  const state = makeWorld();
  const s = makeStepper(state);
  const river = POOLS.find((p) => p.id === 'river');
  const ball = state.level.props.find((p) => p.type === 'ball' && p.body.isDynamic());
  if (!ball) fail('a beach ball exists to float the river');
  else {
    const from = state.level.riverPath().pts[4];
    ball.body.setTranslation({ x: from.x, y: river.surface + 0.2, z: from.z }, true);
    ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    s.step(480);
    const at = ball.body.translation();
    const moved = Math.hypot(at.x - from.x, at.z - from.z);
    const still = state.level.riverAt(at.x, at.z);
    console.log(`  river carried the float ${moved.toFixed(2)} m downstream, ${still.dist.toFixed(2)} m off the centreline`);
    ok(moved > 1.5, 'the river carries a float downstream');
    ok(moved < 20, 'the current is a lazy one, not a jet wash');
    ok(still.inside, 'the float is still in the channel, not washed onto the deck');
  }
}

/* ---------------------------------------------------------------- waves */
// The wave machine has to make a swell that actually shoves a body in the pool.
{
  const state = makeWorld();
  const s = makeStepper(state);
  const wave = POOLS.find((p) => p.id === 'wave');
  // let the machine get going, then float in the middle of the pool
  s.step(360);
  const seq = state.level.waveInfo().seq;
  ok(seq > 0, `the wave machine is running (${seq} swell${seq === 1 ? '' : 's'} so far)`);
  drop(state.ragdoll, (wave.x0 + wave.x1) / 2, wave.surface + 0.1, (wave.z0 + wave.z1) / 2);
  s.step(120);
  const start = pelvis(state.ragdoll);
  let moved = 0;
  for (let i = 0; i < 900; i += 1) {
    s.step(1);
    const p = pelvis(state.ragdoll);
    moved = Math.max(moved, Math.hypot(p.x - start.x, p.z - start.z));
    if (moved > 1.2) break;
  }
  console.log(`  waves pushed the body ${moved.toFixed(2)} m across the pool`);
  ok(moved > 0.6, 'a swell pushes a body across the wave pool');
  ok(state.level.waveInfo().seq > seq, 'the machine keeps making swells');
}

/* ------------------------------------------------------------- fountains */
// Standing on a splash-pad fountain throws you: the park detects the hit, main
// launches the ragdoll from it.
{
  const state = makeWorld();
  const jet = JETS[JETS.length - 1];
  const hit = state.level.jetAt({ x: jet.x, y: 0.6, z: jet.z }, 5);
  const again = state.level.jetAt({ x: jet.x, y: 0.6, z: jet.z }, 5.2);
  const miss = state.level.jetAt({ x: jet.x + 6, y: 0.6, z: jet.z }, 30);
  ok(!!hit && hit.id === jet.id, 'a fountain fires when you stand on it');
  ok(!again, 'the same fountain does not fire twice in the same instant');
  ok(!miss, 'a fountain stays quiet when you are not on it');
  const pad = JETS.filter((j) => j.x > 110);
  ok(pad.length >= 3, 'the splash pad has a row of fountains, not just one');
}

/* ----------------------------------------------------------------- rides */
// The flumes are real tracks: you enter at the top, the water carries you down
// the curve, and you come out further down than any jump would take you.
{
  let ridden = 0;
  const stuck = [];
  for (const chute of CHUTES) {
    const state = makeWorld();
    const s = makeStepper(state);
    const top = chute.ride.pts[0];
    const tan = chute.ride.tans[0];
    // arrive like a launch: in the air just past the mouth, moving down the flume
    drop(state.ragdoll, top.x + tan.x * 1.2, top.y + 1.0, top.z + tan.z * 1.2);
    for (const part of state.ragdoll.parts) part.body.setLinvel({ x: tan.x * 9, y: tan.y * 9, z: tan.z * 9 }, true);
    const entered = state.level.ride(h, state.ragdoll, s.now);
    // follow the whole ride: the pool at the foot of the flume floats the body
    // back up, so the deepest point is what reaching the bottom looks like
    // Long spiral flumes (twin-blue) need about 6.5 s to reach the pool at the
    // foot of the slide; 420 frames (3.5 s) cut them off halfway down, so allow
    // 900 frames (7.5 s) for every flume to finish its ride.
    let deepest = pelvis(state.ragdoll).y;
    for (let f = 0; f < 900; f += 1) {
      s.step(1);
      deepest = Math.min(deepest, pelvis(state.ragdoll).y);
    }
    const fell = top.y - deepest;
    const need = Math.min(4, Math.max(1.2, top.y - 0.8));
    if (entered && entered.enter && fell > need) ridden += 1;
    else stuck.push(`${chute.id} (${entered ? 'entered' : 'no entry'}, ${fell.toFixed(1)} m)`);
  }
  console.log(`  flumes: ${ridden}/${CHUTES.length} carried the body down the whole slide`);
  if (stuck.length) console.log(`    did not finish: ${stuck.join(', ')}`);
  ok(ridden === CHUTES.length, 'every flume works, not just the big one');
  ok(CHUTES.length >= 8 && CHUTES.every((c) => c.ride.pts.length > 8), 'all the flumes are real curves');
}

/* ------------------------------------------------------- the toilet bowl */
// The bowl is the signature ride: orbit the rim, tighten the spiral, get spat
// out of the throat.
{
  const state = makeWorld();
  const { world, level, ragdoll } = state;
  drop(ragdoll, BOWL.x + BOWL.rim - 1.1, BOWL.top + 0.2, BOWL.z);
  for (const part of ragdoll.parts) part.body.setLinvel({ x: 0, y: 0, z: 6 }, true);
  let laps = 0;
  let dropped = false;
  let radiusStart = 0;
  let radiusEnd = 0;
  let now = 0;
  // the same order main.js uses: steer the bowl, then step the world
  for (let i = 0; i < 4800; i += 1) {
    const out = level.bowlRide(h, ragdoll, now);
    world.step();
    level.buoyancy(h);
    level.current(h);
    level.playerWater(h, ragdoll, now, null);
    level.tickFx(h);
    now += h;
    const p = pelvis(ragdoll);
    const r = Math.hypot(p.x - BOWL.x, p.z - BOWL.z);
    if (!radiusStart && r < BOWL.rim + 1) radiusStart = r;
    radiusEnd = r;
    if (out && out.lap) laps += 1;
    if (out && out.drop) { dropped = true; break; }
  }
  const v = ragdoll.pelvisLinvel();
  console.log(`  bowl: ${laps} splash lap${laps === 1 ? '' : 's'}, radius ${radiusStart.toFixed(1)} → ${radiusEnd.toFixed(1)} m, spat out ${dropped ? 'yes' : 'no'}`);
  ok(laps > 0, 'the bowl spins the body around the rim');
  ok(radiusEnd < radiusStart + 0.05, 'the spiral tightens toward the throat');
  ok(dropped, 'the bowl spits the body out of the throat');
  ok(v.y < -1 || radiusEnd < BOWL.neck + 1, 'the throat sends it down, not gently out');
}

/* ---------------------------------------------------------- inflatables */
// Inflatables have to be real bodies you can collide with and that float.
{
  const state = makeWorld();
  const s = makeStepper(state);
  const waves = POOLS.find((p) => p.id === 'wave');
  const tubes = state.level.props.filter((p) => p.type === 'ring' || p.type === 'lilo' || p.type === 'ball');
  ok(tubes.length >= 10, `there are ${tubes.length} inflatables to bounce off`);
  const tube = tubes.find((p) => p.body.isDynamic());
  tube.body.setTranslation({ x: (waves.x0 + waves.x1) / 2, y: waves.floor + 0.1, z: 0 }, true);
  tube.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  s.step(240);
  const t = tube.body.translation();
  console.log(`  inflatable surfaced to y ${t.y.toFixed(2)} (water ${waves.surface.toFixed(2)})`);
  ok(t.y > waves.floor + 0.4, 'a sunken inflatable floats back up');
  const pushX = t.x;
  tube.body.setLinvel({ x: 6, y: 0, z: 0 }, true);
  s.step(40);
  ok(tube.body.translation().x > pushX + 0.4, 'an inflatable is shoved when something hits it');
}

/* --------------------------------------------------- the crowd you aim at */
// A launch has to have people to hit: the crowd stands in the park, not behind
// it, and each of them is a solid body at body height.
{
  const state = makeWorld();
  const origin = CONFIG.launch.origin;
  const visitors = state.level.props.filter((p) => p.npc);
  const near = visitors.filter((p) => {
    const t = p.body.translation();
    return Math.hypot(t.x - origin.x, t.z - origin.z) < 120;
  });
  console.log(`  crowd: ${visitors.length} people in the park, ${near.length} within 120 m of the sling`);
  ok(visitors.length >= 60, 'the park is populated');
  ok(near.length >= 40, 'most of the crowd is in range of a launch');
  ok(visitors.every((p) => p.body && p.action !== 'gone'), 'every visitor is a real body');
}

/* ---------------------------------------------------------- the whole set */
{
  const state = makeWorld();
  const level = state.level;
  // the stands are built into the park's own geometry, not thrown as props
  const counters = level.statics.filter((s) => KIOSKS.some((k) => Math.abs(s.pos.x - k.x) < 0.6 && Math.abs(s.pos.z - k.z) < k.d));
  console.log(`  park: ${POOLS.length} pools, ${CHUTES.length} flumes, ${JETS.length} fountains, ${level.props.length} objects`);
  ok(POOLS.length >= 15, 'fifteen pools');
  ok(CHUTES.length >= 8, 'eight flumes');
  ok(JETS.length >= 7, 'seven fountains');
  ok(level.props.length > 200, 'plenty to hit');
  ok(KIOSKS.length >= 10, 'the food court still has all ten stands');
  ok(counters.length >= KIOSKS.length, 'every stand is a solid counter you can hit');
}

if (failures) {
  console.log(`FAIL: ${failures} water park attraction check(s) failed`);
  process.exit(1);
}
console.log('OK: every water park attraction does something to the ragdoll');
