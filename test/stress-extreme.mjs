// Phase 9 — extreme stress: what both levels do under conditions no ordinary turn
// creates. Six scenarios, each a combination of systems rather than one system on
// its own, each judged on numbers (positions, velocities, counts, timing) so that
// "it ran without throwing" cannot pass as a result.
//
//   1. many simultaneous bodies   the ragdoll plus ~40 loose props thrown into one spot
//   2. repeated impacts           20 blasts into the same cluster of props
//   3. NPC swarm                  every walking NPC driven through the landing spot
//   4. geometry traversal         fired at 45 m/s at the biggest solids, and along the river
//   5. every system at once       water + current + jets + slide + an NPC in the water;
//                                 train + loose wrecking ball in the city
//   6. long soak                  a minute of shoves, then a clean reset
//
// Run with: node test/stress-extreme.mjs      (exits non-zero on any anomaly)
//
// Everything is seeded, so a failure replays exactly by running the same file.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel, GROUND } from '../src/level.js';
import { createParkLevel, PARK_GROUND, POOLS, setFxFocus } from '../src/park.js';
import { applyBlast } from '../src/blast.js';
import { createSubway, SUBWAY } from '../src/subway.js';
import { riverPath } from '../src/river.js';

await RAPIER.init();

const H = CONFIG.physics.timestep;
const G = Math.abs(CONFIG.physics.gravity);

// ---------------------------------------------------------------- the harness
let failures = 0;
let checks = 0;
const problems = [];

function ok(cond, msg) {
  checks += 1;
  if (!cond) {
    failures += 1;
    problems.push(msg);
    console.log(`  FAIL: ${msg}`);
  }
  return !!cond;
}

const n = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : String(v));

// A plain LCG: the same file always produces the same run.
let seed = 0x5eed1234;
function rnd() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
const between = (a, b) => a + rnd() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = H;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  return world;
}

function makeCity() {
  const world = makeWorld();
  const level = createLevel(RAPIER, world, { crowdDensity: 1 });
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  world.step();
  return { name: 'URBAN JUNGLE', world, level, ragdoll, ground: GROUND, t: 0 };
}

function makePark() {
  const world = makeWorld();
  const level = createParkLevel(RAPIER, world, { crowdDensity: 1, waterDetail: 0.35 });
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  world.step();
  return {
    name: 'SPLASH WORLD',
    world,
    level,
    ragdoll,
    ground: PARK_GROUND,
    t: 0,
    steer: { x: 0, z: 0 },
    npcs: null,
  };
}

/**
 * One frame of the park, in the order src/main.js runs it: step, float the loose
 * props, run the river, the player's own water pass, then any NPC rigs in water
 * (the game drives those through npcWater separately).
 */
function parkFrame(s, steer = s.steer) {
  s.world.step();
  s.t += H;
  s.level.buoyancy(H);
  s.level.current(H);
  s.level.ride(H, s.ragdoll, s.t);
  const wet = s.level.playerWater(H, s.ragdoll, s.t, steer);
  s.level.bowlRide(H, s.ragdoll, s.t);
  if (s.npcs) for (const npc of s.npcs) s.level.npcWater(H, npc.rig, npc.state);
  return wet;
}

/** One frame of the city: step, the level's own velocity snapshot, the train. */
function cityFrame(s, subway = null) {
  s.world.step();
  s.t += H;
  s.level.snapshot();
  if (subway) subway.step(H);
}

const frame = (s, subway = null) => (s.level.buoyancy ? parkFrame(s) : cityFrame(s, subway));

function dynamicParts(ragdoll) {
  const out = [];
  for (const part of ragdoll.parts) {
    const b = part.body || part;
    if (b && b.isDynamic && b.isDynamic()) out.push(b);
  }
  return out;
}

/** Put the whole body at a point with one velocity, awake. */
function hurl(ragdoll, from, vel) {
  ragdoll.hold(from, 0);
  ragdoll.setDynamic();
  for (const b of dynamicParts(ragdoll)) {
    b.setLinvel(
      {
        x: vel.x + between(-0.5, 0.5),
        y: vel.y + between(-0.5, 0.5),
        z: vel.z + between(-0.5, 0.5),
      },
      true
    );
    b.setAngvel({ x: between(-4, 4), y: between(-4, 4), z: between(-4, 4) }, true);
  }
}

const finite = (v) => !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
const len = (v) => Math.hypot(v.x, v.y, v.z);

/** Every body in the world: finite, inside the envelope, not absurdly fast. */
function worldScan(s, label, { maxSpeed = 250, margin = 8 } = {}) {
  let bad = 0;
  let fastest = 0;
  let where = null;
  const g = s.ground;
  s.world.bodies.forEach((b) => {
    const t = b.translation();
    const r = b.rotation();
    if (!finite(t) || !finite(r)) {
      bad += 1;
      if (bad <= 3) console.log(`    ${label}: non-finite transform on body ${b.handle}`);
      return;
    }
    const v = b.linvel();
    if (b.isDynamic && b.isDynamic()) {
      if (!finite(v)) bad += 1;
      const speed = len(v);
      if (speed > fastest) {
        fastest = speed;
        where = t;
      }
    }
    if (
      t.x < g.xMin - margin ||
      t.x > g.xMax + margin ||
      t.z < g.zMin - margin ||
      t.z > g.zMax + margin ||
      t.y < -25
    ) {
      if (b.isDynamic && b.isDynamic()) {
        bad += 1;
        if (bad <= 3) console.log(`    ${label}: dynamic body outside the envelope at ${n(t.x)},${n(t.y)},${n(t.z)}`);
      }
    }
  });
  ok(bad === 0, `${label}: ${bad} bodies broken, outside ${s.name}'s envelope or with a non-finite velocity`);
  ok(fastest < maxSpeed, `${label}: fastest body ${n(fastest, 1)} m/s is under the ${maxSpeed} m/s ceiling`);
  return { fastest, where };
}

function inBox(p, box, pad = 0) {
  const c = box.pos;
  const h = box.half;
  return Math.abs(p.x - c.x) < h.x + pad && Math.abs(p.y - c.y) < h.y + pad && Math.abs(p.z - c.z) < h.z + pad;
}

/**
 * Deepest penetration of a point into the level's solids (0 when clear). The
 * colliders are built with a 0.15 m minimum on x and z (level.js and park.js
 * both clamp thin panels), so the comparison uses the collider's extents, not the
 * thinner visual box, or a body resting against a glass pane would read as buried
 * inside it. Rotated boxes are skipped: their AABB would misreport.
 */
function solidPenetration(level, p) {
  let worst = 0;
  for (const box of level.statics) {
    if (box.decor || box.rotX) continue;
    const c = box.pos;
    const h = { x: Math.max(0.15, box.half.x), y: box.half.y, z: Math.max(0.15, box.half.z) };
    if (!(Math.abs(p.x - c.x) < h.x && Math.abs(p.y - c.y) < h.y && Math.abs(p.z - c.z) < h.z)) continue;
    worst = Math.max(
      worst,
      Math.min(h.x - Math.abs(p.x - c.x), h.y - Math.abs(p.y - c.y), h.z - Math.abs(p.z - c.z))
    );
  }
  return worst;
}

/** Props lost out of the world, or left hanging in mid-air with nothing under them. */
function propScan(s, label) {
  const dyn = s.level.props.filter((p) => p.body.isDynamic());
  let lost = 0;
  let midair = 0;
  let fastest = 0;
  for (const p of dyn) {
    const t = p.body.translation();
    const v = p.body.linvel();
    if (!finite(t) || !finite(v)) {
      lost += 1;
      continue;
    }
    fastest = Math.max(fastest, len(v));
    if (t.y < -6) {
      lost += 1;
      continue;
    }
    // asleep or nearly so, and nothing underneath it within 2 m of its centre
    if (len(v) < 0.3 && t.y > 0.35) {
      const ray = new RAPIER.Ray({ x: t.x, y: t.y - 0.05, z: t.z }, { x: 0, y: -1, z: 0 });
      const hit = s.world.castRay(ray, 2, true, undefined, undefined, undefined, p.body);
      if (!hit) midair += 1;
    }
  }
  return { count: dyn.length, lost, midair, fastest };
}

function timeSteps(s, frames) {
  const t0 = performance.now();
  for (let i = 0; i < frames; i += 1) s.world.step();
  return (performance.now() - t0) / frames;
}

/** From ground level, 14 m out, aimed at a target at a given speed. */
function aimAt(ground, target, speed, height = 2) {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const [dx, dz] = dirs[Math.floor(rnd() * 4)];
  const from = {
    x: clamp(target.x + dx * 14, ground.xMin + 5, ground.xMax - 5),
    y: target.y + height,
    z: clamp(target.z + dz * 14, ground.zMin + 5, ground.zMax - 5),
  };
  const d = { x: target.x - from.x, y: target.y - from.y + 1.5, z: target.z - from.z };
  const l = Math.hypot(d.x, d.y, d.z) || 1;
  return { from, vel: { x: (d.x / l) * speed, y: (d.y / l) * speed, z: (d.z / l) * speed } };
}

console.log('=== EXTREME STRESS — both levels, six combined scenarios');
console.log(
  `    ${n(H * 1000, 2)} ms physics step, ${CONFIG.physics.solverIterations} solver iterations, gravity ${G}\n`
);

// ===========================================================================
// 1. Many simultaneous bodies
// ===========================================================================
console.log('1. many simultaneous bodies');
for (const make of [makeCity, makePark]) {
  const s = make();
  const dyn = s.level.props.filter((p) => p.body.isDynamic());
  const centre = {
    x: s.ground.xMin + (s.ground.xMax - s.ground.xMin) * 0.45,
    y: 1.2,
    z: (s.ground.zMin + s.ground.zMax) * 0.25,
  };

  const restMs = timeSteps(s, 30);
  hurl(s.ragdoll, { x: centre.x - 2, y: centre.y + 9, z: centre.z }, { x: 3, y: -2, z: 0 });

  // forty loose props thrown in at the same spot from every side; any prop whose
  // teleport lands inside a wall is skipped, because that is the harness's fault
  const crowd = [];
  for (let i = 0; i < 60 && crowd.length < 40; i += 1) {
    const p = dyn[Math.floor(rnd() * dyn.length)];
    if (!p || crowd.includes(p)) continue;
    const a = rnd() * Math.PI * 2;
    const r = between(6, 9);
    const from = { x: centre.x + Math.cos(a) * r, y: centre.y + between(0.5, 4), z: centre.z + Math.sin(a) * r };
    if (solidPenetration(s.level, from) > 0) continue;
    crowd.push(p);
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    p.body.setTranslation(from, true);
    p.body.setLinvel({ x: (centre.x - from.x) * 2.2, y: between(0, 2), z: (centre.z - from.z) * 2.2 }, true);
    p.body.wakeUp();
  }

  const steps = Math.round(3 / H);
  const t0 = performance.now();
  for (let i = 0; i < steps; i += 1) frame(s);
  const busyMs = (performance.now() - t0) / steps;

  const scan = worldScan(s, `${s.name} crowd of ${crowd.length}`);
  let worstPen = 0;
  for (const b of dynamicParts(s.ragdoll)) worstPen = Math.max(worstPen, solidPenetration(s.level, b.translation()));
  const st = propScan(s, 'crowd');
  ok(crowd.length >= 30, `${s.name}: the crowd test threw ${crowd.length} props, not a handful`);
  ok(worstPen < 0.15, `${s.name}: no ragdoll part is inside a wall after the pile-up (deepest ${n(worstPen, 3)} m)`);
  ok(st.lost === 0, `${s.name}: no thrown prop left the world (${st.lost} did)`);
  ok(st.midair <= 2, `${s.name}: at most two props were left hanging in mid-air (${st.midair})`);
  ok(
    busyMs < Math.max(20, restMs * 6),
    `${s.name}: ${n(busyMs, 2)} ms per crowded step against ${n(restMs, 2)} ms at rest (budget ${n(
      Math.max(20, restMs * 6),
      1
    )} ms)`
  );
  console.log(
    `  ${s.name}: ${crowd.length} props + ragdoll, fastest ${n(scan.fastest, 1)} m/s, deepest wall ${n(
      worstPen,
      3
    )} m, ${n(busyMs, 2)} ms/step (rest ${n(restMs, 2)} ms)`
  );
}
console.log('');

// ===========================================================================
// 2. Repeated environmental impacts
// ===========================================================================
console.log('2. repeated impacts into the same cluster');
for (const make of [makeCity, makePark]) {
  const s = make();
  const dyn = s.level.props.filter((p) => p.body.isDynamic() && !p.floats);
  const centre = {
    x: s.ground.xMin + (s.ground.xMax - s.ground.xMin) * 0.3,
    y: 0.9,
    z: 0,
  };
  const handles = s.world.bodies.len();
  hurl(s.ragdoll, { x: centre.x, y: centre.y + 4, z: centre.z }, { x: 0, y: 0, z: 0 });

  // ten props laid out on a grid rather than dropped on top of each other: an
  // overlapping teleport would explode for reasons that are the harness's fault
  const cluster = [];
  for (let i = 0; i < 12 && cluster.length < 10; i += 1) {
    const p = dyn[(i * 13) % dyn.length];
    if (!p || cluster.includes(p)) continue;
    const pos = {
      x: centre.x + ((i % 4) - 1.5) * 1.5,
      y: centre.y,
      z: centre.z + (Math.floor(i / 4) - 1) * 1.5,
    };
    if (solidPenetration(s.level, pos) > 0) continue;
    cluster.push(p);
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    p.body.setTranslation(pos, true);
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  let settled = 0;
  let peak = 0;
  for (let cycle = 0; cycle < 20; cycle += 1) {
    applyBlast(s.ragdoll, s.level.props, null, centre, {
      radius: 6,
      propRadius: 7,
      ragdollPower: 21,
      propPower: 9.5,
      propMaxSpeed: 6,
      upBias: 0.62,
    });
    for (let i = 0; i < Math.round(1 / H); i += 1) frame(s);
    let fastest = 0;
    for (const p of cluster) fastest = Math.max(fastest, len(p.body.linvel()));
    peak = Math.max(peak, fastest);
    if (fastest < 9) settled += 1;
  }

  ok(cluster.length === 10, `${s.name}: ten props in the cluster (${cluster.length})`);
  ok(s.world.bodies.len() === handles, `${s.name}: 20 blasts created no bodies (${s.world.bodies.len()} vs ${handles})`);
  ok(settled >= 17, `${s.name}: the cluster came back to rest after ${settled} of 20 blasts`);
  ok(peak < 45, `${s.name}: the biggest shove stayed physical (peak ${n(peak, 1)} m/s, not an explosion)`);
  worldScan(s, `${s.name} after 20 blasts`);
  const st = propScan(s, 'post-blast');
  ok(st.lost === 0, `${s.name}: no prop left the world after 20 blasts (${st.lost} did)`);
  ok(st.midair <= 2, `${s.name}: at most two props were left in mid-air (${st.midair})`);
  console.log(`  ${s.name}: ${settled}/20 settled, peak ${n(peak, 1)} m/s, ${st.midair} mid-air props`);
}
console.log('');

// ===========================================================================
// 3. NPC swarm
// ===========================================================================
console.log('3. NPC swarm through the landing spot');
for (const make of [makeCity, makePark]) {
  const s = make();
  const walkers = s.level.props.filter((p) => p.body.isKinematic() && (p.walk || p.route || p.routeY));
  const spot = {
    x: s.ground.xMin + (s.ground.xMax - s.ground.xMin) * 0.55,
    y: 0.5,
    z: 0,
  };
  ok(walkers.length >= 8, `${s.name}: ${walkers.length} moving NPCs to swarm with`);
  hurl(s.ragdoll, { x: spot.x, y: spot.y + 0.3, z: spot.z }, { x: 0, y: 0, z: 0 });

  const walk = (targets, seconds) => {
    for (let i = 0; i < Math.round(seconds / H); i += 1) {
      for (let k = 0; k < walkers.length; k += 1) {
        const b = walkers[k].body;
        const t = b.translation();
        const goal = targets(k, i);
        const dx = goal.x - t.x;
        const dz = goal.z - t.z;
        const d = Math.hypot(dx, dz) || 1;
        const step = Math.min(d, 1.4 * H); // people walk, they do not teleport
        b.setNextKinematicTranslation({
          x: t.x + (dx / d) * step,
          y: goal.y,
          z: t.z + (dz / d) * step,
        });
      }
      frame(s);
    }
  };

  // everyone converges on the body's square metre and stands on it
  walk((k, i) => {
    const a = (k / walkers.length) * Math.PI * 2 + i * H * 0.4;
    const r = Math.max(0.25, 4 - i * H * 1.5);
    return { x: spot.x + Math.cos(a) * r, y: spot.y, z: spot.z + Math.sin(a) * r };
  }, 4);

  let nan = 0;
  let insideWall = 0;
  for (const w of walkers) {
    const t = w.body.translation();
    if (!finite(t)) nan += 1;
    if (solidPenetration(s.level, t) > 0.5) insideWall += 1;
  }
  ok(nan === 0, `${s.name}: no NPC has a broken kinematic target after the swarm (${nan} did)`);
  ok(insideWall === 0, `${s.name}: no NPC was pushed into a wall by the crowd (${insideWall} were)`);

  // and they leave, so the body has to separate from them again
  walk((k) => {
    const a = (k / walkers.length) * Math.PI * 2;
    return { x: spot.x + Math.cos(a) * 9, y: spot.y, z: spot.z + Math.sin(a) * 9 };
  }, 4);

  const pelvis = s.ragdoll.pelvisPos();
  let nearest = Infinity;
  let overlapping = 0;
  for (const w of walkers) {
    const t = w.body.translation();
    const d = Math.hypot(t.x - pelvis.x, t.z - pelvis.z);
    nearest = Math.min(nearest, d);
    if (d < 0.26 && Math.abs(t.y - pelvis.y) < 1.0) overlapping += 1;
  }
  ok(finite(pelvis), `${s.name}: the body is still finite after the swarm`);
  ok(overlapping === 0, `${s.name}: the body is not left sharing space with an NPC (${overlapping} overlapping)`);
  const scan = worldScan(s, `${s.name} NPC swarm`);
  console.log(
    `  ${s.name}: ${walkers.length} NPCs walked through, nearest after ${n(nearest, 2)} m, fastest body ${n(
      scan.fastest,
      1
    )} m/s`
  );
}
console.log('');

// ===========================================================================
// 4. Complicated geometry traversal at the highest speed
// ===========================================================================
console.log('4. fired at 45 m/s at the biggest solids, and along the river');
for (const make of [makeCity, makePark]) {
  const s = make();
  const solids = s.level.statics
    .filter((b) => !b.decor && !b.rotX)
    .sort((a, b) => b.half.x * b.half.y * b.half.z - a.half.x * a.half.y * a.half.z)
    .slice(0, 6);

  let held = 0;
  let worst = 0;
  let worstAt = null;
  for (const box of solids) {
    const { from, vel } = aimAt(s.ground, box.pos, 45, 2.5);
    hurl(s.ragdoll, from, vel);
    for (let i = 0; i < Math.round(2.2 / H); i += 1) frame(s);
    let pen = 0;
    let part = null;
    for (const b of [...dynamicParts(s.ragdoll), ...s.level.props.slice(0, 0).map((p) => p.body)]) {
      const d = solidPenetration(s.level, b.translation());
      if (d > pen) {
        pen = d;
        part = b.translation();
      }
    }
    if (pen < 0.12) held += 1;
    else {
      console.log(
        `    ${s.name}: ${n(pen, 3)} m inside the box at ${n(box.pos.x, 1)},${n(box.pos.y, 1)},${n(box.pos.z, 1)} ` +
          `(half ${n(box.half.x, 1)},${n(box.half.y, 1)},${n(box.half.z, 1)}) near ${n(part.x, 2)},${n(part.y, 2)},${n(part.z, 2)}`
      );
    }
    if (pen > worst) {
      worst = pen;
      worstAt = box.pos;
    }
  }
  ok(
    held >= solids.length - 1,
    `${s.name}: ${held} of ${solids.length} 45 m/s impacts stopped at the surface (deepest ${n(worst, 3)} m${
      worstAt ? ` near ${n(worstAt.x, 0)},${n(worstAt.y, 0)},${n(worstAt.z, 0)}` : ''
    })`
  );

  // a wedge is worse than a bounce: shove the settled body and see it come free
  const before = s.ragdoll.pelvisPos();
  for (const b of dynamicParts(s.ragdoll)) b.setLinvel({ x: 0, y: 3.5, z: 3.5 }, true);
  for (let i = 0; i < Math.round(1.2 / H); i += 1) frame(s);
  const after = s.ragdoll.pelvisPos();
  const moved = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);
  ok(moved > 0.15, `${s.name}: a body resting against the last solid comes free when shoved (${n(moved, 2)} m)`);
  const scan = worldScan(s, `${s.name} traversal`);
  console.log(
    `  ${s.name}: ${held}/${solids.length} impacts held, worst ${n(worst, 3)} m, shoved free by ${n(
      moved,
      2
    )} m, fastest ${n(scan.fastest, 1)} m/s`
  );
}

// the park's own tight space: the lazy river channel, walls a body-length apart
{
  const s = makePark();
  const route = riverPath().pts;
  const a = route[Math.floor(route.length * 0.3)];
  const b = route[Math.floor(route.length * 0.45)];
  const d = { x: b.x - a.x, z: b.z - a.z };
  const l = Math.hypot(d.x, d.z) || 1;
  hurl(s.ragdoll, { x: a.x, y: 1.4, z: a.z }, { x: (d.x / l) * 40, y: 1, z: (d.z / l) * 40 });
  for (let i = 0; i < Math.round(4 / H); i += 1) parkFrame(s);
  const pelvis = s.ragdoll.pelvisPos();
  let pen = solidPenetration(s.level, pelvis);
  for (const part of dynamicParts(s.ragdoll)) pen = Math.max(pen, solidPenetration(s.level, part.translation()));
  const inRiver = !!s.level.riverAt(pelvis.x, pelvis.z);
  const scan = worldScan(s, 'SPLASH WORLD river channel at 40 m/s');
  ok(pen < 0.15, `SPLASH WORLD: a 40 m/s run down the river channel stays out of its walls (${n(pen, 3)} m deep)`);
  ok(finite(pelvis), 'SPLASH WORLD: the channel run ends with a finite position');
  console.log(
    `  SPLASH WORLD: river channel at 40 m/s -> ${n(pelvis.x, 1)},${n(pelvis.y, 1)},${n(pelvis.z, 1)} ` +
      `(${inRiver ? 'still in the channel' : 'thrown clear'}), deepest wall ${n(pen, 3)} m, fastest ${n(
        scan.fastest,
        1
      )} m/s`
  );
}
console.log('');

// ===========================================================================
// 5. Every system at once
// ===========================================================================
console.log('5. several environmental systems at once');

// --- the park: wave pool + lazy river + jets + a slide + an NPC in the water --
{
  const s = makePark();
  s.steer = { x: 0.6, z: 0.8 };
  const basin = POOLS.find((p) => p.id === 'wave');
  const cx = (basin.x0 + basin.x1) / 2;
  const cz = (basin.z0 + basin.z1) / 2;
  setFxFocus(cx, cz);

  // a second ragdoll rides the same water as an NPC: the park pushes that one
  // through npcWater, a different code path from the player's own water pass
  const npcRig = createRagdoll(RAPIER, s.world, CONFIG);
  npcRig.hold({ x: cx - 2, y: basin.surface + 1.6, z: cz + 1 }, 0);
  npcRig.setDynamic();
  s.npcs = [{ rig: npcRig, state: { poolId: null } }];

  // the geysers: a query inside one answers, and the same jet cannot fire twice
  // inside its cooldown. Asked at now = 2 s because the per-jet timer starts at
  // zero and the first 1.1 s of a run has every jet on cooldown.
  const jet = s.level.jets[0];
  const jetHit = s.level.jetAt({ x: jet.x, y: 0.2, z: jet.z }, 2);
  const jetAgain = s.level.jetAt({ x: jet.x, y: 0.2, z: jet.z }, 2.1);
  ok(!!jetHit, 'SPLASH WORLD: a body standing in a geyser is detected by it');
  ok(!jetAgain, 'SPLASH WORLD: the same geyser does not fire twice inside its cooldown');

  hurl(s.ragdoll, { x: cx, y: basin.surface + 6, z: cz }, { x: 2, y: -6, z: 0 });
  let minY = Infinity;
  for (let i = 0; i < Math.round(7 / H); i += 1) {
    parkFrame(s);
    minY = Math.min(minY, s.ragdoll.pelvisPos().y);
  }
  const pelvis = s.ragdoll.pelvisPos();
  const npcPelvis = npcRig.pelvisPos();
  ok(
    Math.abs(pelvis.y - basin.surface) < 0.9,
    `SPLASH WORLD: the body ends the wave-pool run floating (${n(pelvis.y, 2)} m vs surface ${n(basin.surface, 2)} m)`
  );
  ok(
    Math.abs(npcPelvis.y - basin.surface) < 0.9,
    `SPLASH WORLD: an NPC rig in the same water floats too (${n(npcPelvis.y, 2)} m vs surface ${n(basin.surface, 2)} m)`
  );
  ok(
    minY > basin.floor + 0.05,
    `SPLASH WORLD: it never sank through the basin floor (lowest ${n(minY, 2)} m, floor ${n(basin.floor, 2)} m)`
  );
  ok(finite(pelvis), 'SPLASH WORLD: the floating body has a finite position after waves, jets and current');
  ok(finite(npcPelvis), 'SPLASH WORLD: the NPC in the water has a finite position');
  console.log(
    `  SPLASH WORLD: waves + jet + current, player floats at ${n(pelvis.y, 2)} m, NPC at ${n(npcPelvis.y, 2)} m, ${s.level.jets.length} jets in the park`
  );

  // the lazy river carries a swimmer along without stranding it. The player is
  // not steering: the current has to do the work, along the channel's own tangent
  s.npcs = null;
  s.steer = { x: 0, z: 0 };
  const route = riverPath().pts;
  const start = route[Math.floor(route.length * 0.7)];
  hurl(s.ragdoll, { x: start.x, y: 0.6, z: start.z }, { x: 0, y: 0, z: 0 });
  let travelled = 0;
  let last = s.ragdoll.pelvisPos();
  for (let i = 0; i < Math.round(12 / H); i += 1) {
    parkFrame(s);
    const p = s.ragdoll.pelvisPos();
    travelled += Math.hypot(p.x - last.x, p.z - last.z);
    last = p;
  }
  const carried = s.ragdoll.pelvisPos();
  const drift = { x: carried.x - start.x, z: carried.z - start.z };
  const along = (drift.x * start.t.x + drift.z * start.t.z) / (Math.hypot(drift.x, drift.z) || 1);
  ok(along > 0.5, `SPLASH WORLD: the drift runs downstream along the channel (alignment ${n(along, 2)})`);
  ok(travelled > 8, `SPLASH WORLD: the river carries a floating body along (${n(travelled, 1)} m in 12 s)`);
  ok(finite(carried), 'SPLASH WORLD: the river drift ends with a finite position');
  ok(solidPenetration(s.level, carried) < 0.2, 'SPLASH WORLD: the drift does not end inside the channel wall');

  // and the slide: drop into the top of the first chute and ride it out
  const chute = s.level.chutes && s.level.chutes[0];
  ok(!!(chute && chute.ride), 'SPLASH WORLD: the first chute has a ride track');
  if (chute && chute.ride) {
    const top = chute.ride.pts[0];
    const bottom = chute.ride.pts[chute.ride.pts.length - 1];
    hurl(s.ragdoll, { x: top.x, y: top.y + 0.5, z: top.z }, { x: 3, y: -2, z: 0 });
    let rode = 0;
    let peak = 0;
    for (let i = 0; i < Math.round(10 / H); i += 1) {
      if (parkFrame(s)) rode += 1;
      peak = Math.max(peak, len(s.ragdoll.pelvisLinvel()));
    }
    const end = s.ragdoll.pelvisPos();
    const toExit = Math.hypot(end.x - bottom.x, end.z - bottom.z);
    ok(finite(end), 'SPLASH WORLD: the slide run ends with a finite position');
    ok(peak > 4, `SPLASH WORLD: the slide accelerates the body (peak ${n(peak, 1)} m/s)`);
    ok(
      end.y < top.y - 3,
      `SPLASH WORLD: the slide takes the body to the bottom (${n(top.y - end.y, 1)} m of drop, ends at y ${n(
        end.y,
        2
      )})`
    );
    ok(solidPenetration(s.level, end) < 0.2, 'SPLASH WORLD: the slide run does not end inside the chute wall');
    console.log(
      `  SPLASH WORLD: slide peak ${n(peak, 1)} m/s, ${rode} frames on the ride, ends ${n(toExit, 1)} m from the mouth at y ${n(
        end.y,
        2
      )}`
    );
  }

  worldScan(s, 'SPLASH WORLD all systems');
  console.log(`  SPLASH WORLD: river travelled ${n(travelled, 1)} m, all systems stayed finite`);
}

// --- the city: train, loose wrecking ball -----------------------------------
{
  const s = makeCity();
  const subway = createSubway(RAPIER, s.world, new THREE.Scene(), {});
  ok(subway.cars.length === SUBWAY.cars, `URBAN JUNGLE: the train is on the tracks (${subway.cars.length} cars)`);

  const ball = s.level.props.find((p) => p.craneBall);
  ok(!!ball, 'URBAN JUNGLE: the wrecking ball exists');
  ball.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  ball.body.recomputeMassPropertiesFromColliders();

  const head = subway.cars[0].body.translation();
  const dropX = head.x + SUBWAY.speed * 1.2 + 6;
  hurl(s.ragdoll, { x: dropX, y: SUBWAY.railTop + 2.4, z: SUBWAY.z }, { x: 0, y: -1, z: 0 });
  let derailed = false;
  let peak = 0;
  let shopThrowsSkipped = 0;
  for (let i = 0; i < Math.round(8 / H); i += 1) {
    cityFrame(s, subway);
    if (subway.checkImpact(s.ragdoll)) derailed = true;
    peak = Math.max(peak, len(s.ragdoll.pelvisLinvel()));
    if (i === Math.round(4 / H)) {
      // halfway through: fire the body at a shopfront window, from a start point
      // that is verified clear (a teleport into geometry would be the harness's fault)
      const wall = s.level.shops[0].walls[0];
      const wp = wall.translation();
      const target = { x: wp.x, y: Math.max(1.5, wp.y), z: wp.z };
      const { from, vel } = aimAt(s.ground, target, 30, 1.2);
      if (solidPenetration(s.level, from) === 0) hurl(s.ragdoll, from, vel);
      else shopThrowsSkipped += 1;
    }
  }
  const pelvis = s.ragdoll.pelvisPos();
  ok(finite(pelvis), 'URBAN JUNGLE: the train-and-shopfront run leaves a finite body');
  ok(derailed || peak > 3, `URBAN JUNGLE: the train either derails or launches the body (derailed ${derailed}, peak ${n(peak, 1)} m/s)`);
  const car = subway.cars[0];
  const carBox = {
    pos: car.body.translation(),
    half: { x: SUBWAY.carLen / 2, y: SUBWAY.carH / 2 + 0.6, z: SUBWAY.carHalfW },
  };
  ok(!inBox(pelvis, carBox, 0.05), 'URBAN JUNGLE: the body is not left embedded in a train car');

  for (let i = 0; i < Math.round(6 / H); i += 1) cityFrame(s, subway);
  const ballEnd = ball.body.translation();
  ok(finite(ballEnd) && ballEnd.y > -2, `URBAN JUNGLE: the loose wrecking ball stays in the world (y ${n(ballEnd.y, 2)} m)`);
  const scan = worldScan(s, 'URBAN JUNGLE train + crane + shopfront');
  console.log(
    `  URBAN JUNGLE: train ${derailed ? 'derailed' : 'held'}, peak body ${n(peak, 1)} m/s, ball at ${n(
      ballEnd.x,
      1
    )},${n(ballEnd.y, 1)} m, fastest ${n(scan.fastest, 1)} m/s`
  );
}
console.log('');

// ===========================================================================
// 6. Long soak
// ===========================================================================
console.log('6. long soak with random shoves, then reset');
for (const [make, seconds] of [
  [makePark, 24],
  [makeCity, 25],
]) {
  const s = make();
  const dyn = s.level.props.filter((p) => p.body.isDynamic());
  const driftOf = () => {
    let d = 0;
    for (const p of s.level.props) {
      if (p.kinematic) continue;
      const t = p.body.translation();
      const h = p.home.pos;
      if (t.y < -5) continue; // stock that was knocked off the level lies where it fell
      d = Math.max(d, Math.hypot(t.x - h.x, t.y - h.y, t.z - h.z));
    }
    return d;
  };

  // what a clean reset looks like in this level, so the soak is judged against it
  if (s.level.reset) s.level.reset();
  s.t = 0;
  for (let i = 0; i < Math.round(1.5 / H); i += 1) s.world.step();
  const baselineDrift = driftOf();

  let worst = 0;
  let peak = 0;
  for (let i = 0; i < Math.round(seconds / H); i += 1) {
    frame(s);
    if (i % Math.round(1 / H) === 0) {
      // a shove, not a cannon: impulses are scaled to each body's mass, so nothing
      // is sent off at a speed the game could ever produce
      for (const b of dynamicParts(s.ragdoll)) {
        const m = b.mass() || 1;
        b.applyImpulse({ x: between(-1, 1) * m * 4, y: between(0.5, 2) * m * 3, z: between(-1, 1) * m * 4 }, true);
      }
      for (let k = 0; k < 3; k += 1) {
        const p = dyn[Math.floor(rnd() * dyn.length)];
        if (!p) continue;
        const m = p.body.mass() || 1;
        p.body.applyImpulse({ x: between(-1, 1) * m * 6, y: between(0.3, 1) * m * 6, z: between(-1, 1) * m * 6 }, true);
      }
      peak = Math.max(peak, len(s.ragdoll.pelvisLinvel()));
      worst = Math.max(worst, solidPenetration(s.level, s.ragdoll.pelvisPos()));
    }
  }

  worldScan(s, `${s.name} soak`);
  const st = propScan(s, 'soak');
  ok(peak < 120, `${s.name}: ${seconds} s of shoving never exceeded a sane speed (peak ${n(peak, 1)} m/s)`);
  ok(worst < 0.2, `${s.name}: the body was never driven deep into a wall during the soak (${n(worst, 3)} m)`);
  ok(st.lost === 0, `${s.name}: no prop left the world during the soak (${st.lost} did)`);

  // and the level can still be reset to a clean start afterwards
  if (s.level.reset) s.level.reset();
  s.t = 0;
  for (let i = 0; i < Math.round(1.5 / H); i += 1) s.world.step();
  const drift = driftOf();
  ok(
    drift < baselineDrift + 0.5,
    `${s.name}: after ${seconds} s of play a reset is as clean as a fresh one (${n(drift, 2)} m vs ${n(
      baselineDrift,
      2
    )} m baseline)`
  );
  ok(finite(s.ragdoll.pelvisPos()), `${s.name}: the body is still in the world after the soak and a reset`);
  console.log(
    `  ${s.name}: ${seconds} s soaked, peak ${n(peak, 1)} m/s, ${st.lost} props lost, reset drift ${n(
      drift,
      2
    )} m (fresh ${n(baselineDrift, 2)} m)`
  );
}
console.log('');

// ===========================================================================
console.log(`=== ${checks - failures}/${checks} checks passed`);
if (failures) {
  console.log(`FAIL — ${failures} anomal${failures === 1 ? 'y' : 'ies'}:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log('PASS — every combined scenario stayed finite, inside both envelopes, and came back to rest.');
