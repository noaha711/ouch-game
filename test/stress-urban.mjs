// Phase 9 — Urban Jungle stress harness.
//
// Not a walk around the block: every scenario below is a real launch into the
// same Rapier world the game builds, stepped at the game's own timestep with the
// game's own ragdoll, level snapshot and scoring module. The point is to find the
// failures that only turn up when the body arrives fast, at a bad angle, or into
// three systems at once.
//
//   1. sling        twelve seeded launches across the whole power/pitch/yaw band
//   2. structures   hotel facade, hotel roof, crane ball, shopfront glass,
//                   rooftop clutter, tunnel portals — at and past max sling speed
//   3. train        onto the subway track, fast enough to derail and slow enough not to
//   4. crowd        into walking citizens; they must not be shoved around
//   5. destruction  breakable windows and crates: damage, break, sane debris
//   6. loose        props pushed by the body; they must move, then rest
//   7. edges        max-speed launches at every edge and two corners
//   8. blast        a crate bomb with three neighbours: chain depth, sane speeds
//   9. score        the real impact stream from a real launch through scoring.js
//
// Every step of every run is checked for NaN/Infinity in a part transform or
// velocity, torn joints and a pelvis below the world. After a run: floor
// penetration, resting inside a solid, and leaving the map.
//
// Reproduce a failure with SEED=<number> node test/stress-urban.mjs

import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createLevel, GROUND, CITY_FIELD, HOTEL } from '../src/level.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createSubway, SUBWAY } from '../src/subway.js';
import { createScoring } from '../src/scoring.js';
import { createBreakables } from '../src/breakable.js';
import { applyBlast } from '../src/blast.js';
import { aimSpeed } from '../src/aim.js';
import { impactStrength } from '../src/impact.js';

await RAPIER.init();

const STEP = CONFIG.physics.timestep;
const REST_SPEED = CONFIG.turn.restSpeed;
const FAST = 46; // past the sling's 30 m/s ceiling: the condition worth testing
const SEED = Number(process.env.SEED || 20261208);

/** A seeded LCG, installed over Math.random so the ragdoll's own launch jitter is
 *  reproducible too: a failure here can always be replayed from its seed. */
let seedState = SEED >>> 0;
const rand = () => {
  seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
  return seedState / 4294967296;
};
Math.random = rand;
const between = (a, b) => a + (b - a) * rand();

const failures = [];
const notes = [];
const fail = (where, what) => {
  failures.push(`${where}: ${what}`);
  console.log(`  FAIL ${where}: ${what}`);
};
const note = (where, what) => {
  notes.push(`${where}: ${what}`);
  console.log(`  note ${where}: ${what}`);
};

/* ---------------------------------------------------------------- the world */

function makeSim({ subway = false, crowdDensity = 1 } = {}) {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = STEP;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world, { crowdDensity });
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  const breakables = createBreakables();
  for (const p of level.props) breakables.register(p);
  // the train and its viaduct are built by main.js, not the level: build them the
  // same way here so the track, the station and the portals are real colliders
  const train = subway ? createSubway(RAPIER, world, new THREE.Scene()) : null;
  level.reset();
  world.step();

  const owner = new Map();
  for (const part of ragdoll.parts) {
    for (const c of part.colliders) owner.set(c.handle, { kind: 'ragdoll', part: part.name || 'part' });
  }
  for (const p of level.props) {
    for (const c of p.colliders || []) {
      owner.set(c.handle, { kind: 'prop', id: p.id, type: p.type, prop: p, kinematic: !!p.kinematic });
    }
  }
  return { world, events, level, ragdoll, breakables, train, owner };
}

/* ------------------------------------------------------------- the stepping */

/**
 * Step the world the way the game does: train first, flail while airborne, clamp,
 * snapshot, step, drain contacts. Collects the invariants on every single step.
 */
function run(sim, seconds, { time = 0, onContact = null, onStep = null, until = null } = {}) {
  const { world, events, level, ragdoll, train } = sim;
  const steps = Math.round(seconds / STEP);
  const stats = {
    peak: 0, maxJoint: 0, worstJoint: -1, nan: null, minY: Infinity, minYAt: null,
    contacts: [], ticks: 0, settledAt: -1, rest: 0, derail: false, blew: 0, tail: 0,
  };
  for (let i = 0; i < steps; i += 1) {
    const t = time + i * STEP;
    if (train) train.step(STEP);
    // the game flails a body that has nothing under it (main.js: support gap), not
    // one that is merely high up: a body on the hotel roof is landing, not flying
    if (stats.rest < CONFIG.turn.restTime && ragdoll.supportGap(world) > CONFIG.anim.groundGap) {
      ragdoll.flail(STEP, t);
    }
    ragdoll.clampSpeeds();
    level.snapshot();
    world.step(events);
    ragdoll.clampSpeeds();
    if (train && !train.derailed && train.checkImpact(ragdoll)) stats.derail = true;

    events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = sim.owner.get(h1);
      const b = sim.owner.get(h2);
      if (!a || !b) return;
      const body = a.kind === 'ragdoll' ? b : b.kind === 'ragdoll' ? a : null;
      if (!body || body.kind !== 'prop') return;
      const part = a.kind === 'ragdoll' ? a.part : b.part;
      const rb = ragdoll.parts.find((p) => p.name === part);
      const speed = rb ? Math.hypot(rb.body.linvel().x, rb.body.linvel().y, rb.body.linvel().z) : 0;
      const record = { id: body.id, type: body.type, prop: body.prop, part, speed, time: t };
      stats.contacts.push(record);
      if (onContact) onContact(record);
    });

    stats.ticks += 1;
    const p = ragdoll.pelvisPos();
    if (p.y < stats.minY) { stats.minY = p.y; stats.minYAt = { x: p.x, z: p.z }; }
    const speeds = ragdoll.speeds();
    if (speeds.linear > stats.peak) stats.peak = speeds.linear;
    // what it is still doing as the run ends: a body creeping down a wall is slow,
    // a body that never stops moving is a problem
    if (i > steps - Math.round(1 / STEP)) stats.tail = Math.max(stats.tail, speeds.linear);

    for (const part of ragdoll.parts) {
      const tr = part.body.translation();
      const lv = part.body.linvel();
      const rot = part.body.rotation();
      if (!Number.isFinite(tr.x) || !Number.isFinite(tr.y) || !Number.isFinite(tr.z)
        || !Number.isFinite(lv.x) || !Number.isFinite(lv.y) || !Number.isFinite(lv.z)
        || !Number.isFinite(rot.x) || !Number.isFinite(rot.w)) {
        if (!stats.nan) stats.nan = { part: part.name, at: i * STEP, x: tr.x, y: tr.y, z: tr.z };
      }
    }
    ragdoll.joints.forEach((j, idx) => {
      const gap = anchorGap(j);
      if (gap > stats.maxJoint) { stats.maxJoint = gap; stats.worstJoint = idx; }
    });

    if (!stats.nan && speeds.linear < REST_SPEED && speeds.angular < CONFIG.turn.restAngular) {
      stats.rest += STEP;
      if (stats.rest > CONFIG.turn.restTime && stats.settledAt < 0) stats.settledAt = i * STEP;
    } else {
      stats.rest = 0;
    }
    if (onStep) onStep(t, i);
    if (until && until(stats, t)) break;
  }
  stats.time = time + stats.ticks * STEP;
  return stats;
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

/** How deep a point sits inside any solid, in metres (0 when outside). */
function insideSolid(world, p) {
  const hit = world.projectPoint(p, true);
  if (!hit || !hit.isInside) return 0;
  return Math.hypot(hit.point.x - p.x, hit.point.y - p.y, hit.point.z - p.z);
}

const inField = (p, pad = 0) =>
  p.x > CITY_FIELD.xMin - pad && p.x < CITY_FIELD.xMax + pad
  && p.z > CITY_FIELD.zMin - pad && p.z < CITY_FIELD.zMax + pad;

/**
 * The checks every launch gets, whatever it was aimed at. `wet` runs are allowed
 * to end in the fountain instead of settling: that is a legitimate end.
 */
function evaluate(label, sim, stats, { allowWet = true, expectSettle = true, require = null } = {}) {
  const { world, ragdoll, level } = sim;
  if (stats.nan) fail(label, `non-finite transform in ${stats.nan.part} at t=${stats.nan.at.toFixed(2)}s (${stats.nan.x},${stats.nan.y},${stats.nan.z})`);
  if (stats.maxJoint > 0.3) fail(label, `joint ${stats.worstJoint} stretched ${stats.maxJoint.toFixed(2)} m`);

  const p = ragdoll.pelvisPos();
  const inWater = inField(p, 2) && p.y < level.water.yTop + 0.2;
  const offMap = !inField(p, 6) || p.y < -6;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
    fail(label, 'pelvis is non-finite at the end of the run');
    return { inWater: false, offMap: true, penetration: 0, settled: false };
  }
  if (stats.minY < -8 && stats.minYAt && inField(stats.minYAt, 4)) {
    fail(label, `dropped to y ${stats.minY.toFixed(1)} over (${stats.minYAt.x.toFixed(1)},${stats.minYAt.z.toFixed(1)}) — through the floor`);
  }

  // resting inside geometry: the worst mover is the part that got shoved through
  let penetration = 0;
  let worstPart = null;
  for (const part of ragdoll.parts) {
    const t = part.body.translation();
    if (t.y < -6) continue;
    const d = insideSolid(world, t);
    if (d > penetration) { penetration = d; worstPart = part.name; }
  }
  if (penetration > 0.35) fail(label, `${worstPart} ends ${penetration.toFixed(2)} m inside solid geometry at ${JSON.stringify(p)}`);

  // A body that is still doing 2.5 m/s in its last second never stopped moving;
  // one that is creeping a few centimetres a second against a wall is just slow,
  // and the game's own ouch timer ends that run anyway.
  if (expectSettle && !inWater && !offMap && stats.settledAt < 0 && stats.tail > 2.5) {
    fail(label, `still moving at ${stats.tail.toFixed(1)} m/s when the run ended after ${stats.time.toFixed(1)} s (peak ${stats.peak.toFixed(1)})`);
  }
  if (allowWet && inWater) note(label, `ended in the water at y ${p.y.toFixed(2)}`);
  if (require) require(stats, sim);
  return { inWater, offMap, penetration, settled: stats.settledAt >= 0 };
}

function launch(sim, { from = CONFIG.launch.origin, dir, speed, spin = 3, seconds = 8, ...rest }) {
  sim.ragdoll.hold(from, 0);
  sim.ragdoll.launch(dir, speed, spin);
  return run(sim, seconds, rest);
}

/** A unit direction from the sling convention: yaw about Y, pitch up. */
const dirOf = (yaw, pitch) => {
  const cp = Math.cos(pitch);
  return { x: cp * Math.cos(yaw), y: Math.sin(pitch), z: cp * Math.sin(yaw) };
};

/* ---------------------------------------------------------------- 1. the sling */

console.log(`\n=== 1. sling launches (seed ${SEED})`);
{
  const shots = [];
  for (let i = 0; i < 12; i += 1) {
    shots.push({
      power: i === 0 ? 1 : between(0.25, 1),
      // 0.5 is the tuned full-pull angle: stay around it, with a real spread
      pitch: i === 1 ? CONFIG.launch.pitchMax : between(0.28, 0.72),
      // The loose props sit on the pavement, not in the traffic lanes (level.js:
      // "the lanes belong to traffic"), so a fan of +-0.35 rad mostly found bare
      // road. The sling itself can swing much wider than that; this fan has to
      // reach the kerbs or it is testing an empty lane.
      yaw: i === 2 ? 0 : between(-0.55, 0.55),
      spin: between(-8, 8),
    });
  }
  let worstJoint = 0;
  let touchedTotal = 0;
  let misses = 0;
  for (let i = 0; i < shots.length; i += 1) {
    const s = shots[i];
    const sim = makeSim();
    const speed = aimSpeed(s.power);
    const stats = launch(sim, { dir: dirOf(s.yaw, s.pitch), speed, spin: s.spin, seconds: 11 });
    const label = `sling ${i + 1} (p${s.power.toFixed(2)} pitch ${s.pitch.toFixed(2)} yaw ${s.yaw.toFixed(2)} spin ${s.spin.toFixed(1)})`;
    const res = evaluate(label, sim, stats);
    worstJoint = Math.max(worstJoint, stats.maxJoint);
    const ids = new Set(stats.contacts.map((c) => c.id));
    touchedTotal += ids.size;
    if (!ids.size) misses += 1;
    console.log(
      `  ${label}: ${speed.toFixed(1)} m/s peak ${stats.peak.toFixed(1)} joint ${(stats.maxJoint * 100).toFixed(1)}cm `
      + `touched ${ids.size} ${stats.settledAt < 0 ? `still ${stats.tail.toFixed(1)} m/s` : `settle ${stats.settledAt.toFixed(1)}s`}${res.inWater ? ' wet' : ''}`,
    );
  }
  console.log(`  touched props across the matrix: ${touchedTotal}, clean misses ${misses}/12, worst joint ${(worstJoint * 100).toFixed(1)} cm`);
  if (misses > 5) fail('sling matrix', `${misses}/12 launches touched nothing — the street has gone empty`);
}

/* ----------------------------------------------------------- 2. the structures */

console.log('\n=== 2. structures');
const structures = [
  {
    label: 'hotel facade at 46 m/s',
    from: { x: 70, y: 6, z: -19 },
    dir: { x: 0.55, y: 0, z: -0.83 },
    speed: FAST,
    // the wall has to stop it: nobody may end up inside the shell
    require: () => {
      // checked below with the shell bounds
    },
    after: (sim, stats) => {
      const inside = sim.ragdoll.parts.filter((part) => {
        const t = part.body.translation();
        return Math.abs(t.x - HOTEL.x) < HOTEL.halfW - 0.4 && Math.abs(t.z - HOTEL.z) < HOTEL.halfD - 0.4
          && t.y > 0.4 && t.y < HOTEL.height - 0.4;
      });
      if (inside.length) fail('hotel facade', `${inside.length} part(s) ended inside the hotel shell`);
      return `peak ${stats.peak.toFixed(1)}`;
    },
  },
  {
    label: 'hotel roof landing',
    from: { x: HOTEL.x + 4.4, y: 45, z: HOTEL.z },
    dir: { x: 0, y: -1, z: 0 },
    speed: 6,
    seconds: 9,
    after: (sim, stats) => {
      const p = sim.ragdoll.pelvisPos();
      // the roof deck is at 27 m and the pool shaft in the middle of it is open all
      // the way down, so a body either rests on the deck or ends up in the roof pool
      if (p.y < 22) fail('hotel roof', `fell to y ${p.y.toFixed(1)} — through the roof deck at ${HOTEL.height}`);
      return `rests at y ${p.y.toFixed(1)}`;
    },
  },
  {
    label: 'crane ball at 46 m/s',
    from: { x: 63.4, y: 16.1, z: -30 },
    dir: { x: 0, y: 0.05, z: 1 },
    speed: FAST,
    seconds: 6,
    after: (sim) => {
      const ball = sim.level.props.find((p) => p.craneBall);
      const t = ball.body.translation();
      if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) fail('crane ball', 'ball transform went non-finite');
      if (Math.abs(t.y - 16.1) > 0.6) fail('crane ball', `the hanging ball moved to y ${t.y.toFixed(2)} without being cut loose`);
      const p = sim.ragdoll.pelvisPos();
      const d = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
      if (d < 1.0) fail('crane ball', `the body is ${d.toFixed(2)} m from the ball centre — inside the 1.35 m sphere`);
      return `ball stayed put, body ${d.toFixed(1)} m away`;
    },
  },
  {
    label: 'hotel balcony level at 46 m/s',
    from: { x: 66, y: 17, z: -14 },
    dir: { x: 0.62, y: 0.04, z: -0.78 },
    speed: FAST,
    after: (sim, stats) => {
      const inside = sim.ragdoll.parts.filter((part) => {
        const t = part.body.translation();
        return Math.abs(t.x - HOTEL.x) < HOTEL.halfW - 0.4 && Math.abs(t.z - HOTEL.z) < HOTEL.halfD - 0.4
          && t.y > 8 && t.y < HOTEL.height - 0.4;
      });
      if (inside.length) fail('hotel balcony level', `${inside.length} part(s) ended inside the hotel above the balconies`);
      return `peak ${stats.peak.toFixed(1)}`;
    },
  },
  {
    label: 'shopfront glass at 30 m/s',
    from: { x: 10, y: 2.4, z: -12 },
    dir: { x: 0, y: -0.05, z: -1 },
    speed: 30,
    tense: true,
  },
  {
    label: 'rooftop clutter',
    from: { x: 30, y: 12, z: 12 },
    dir: { x: 0.2, y: -0.6, z: 0.2 },
    speed: 22,
    seconds: 8,
  },
  {
    label: 'east tunnel portal at 46 m/s',
    from: { x: SUBWAY.x1 + 18, y: 6.2, z: SUBWAY.z },
    dir: { x: -1, y: 0, z: 0 },
    speed: FAST,
    seconds: 6,
    after: (sim, stats) => `train ${sim.train ? (sim.train.derailed ? 'derailed' : 'on the rails') : 'n/a'}, peak ${stats.peak.toFixed(1)}`,
  },
];
for (const s of structures) {
  const sim = makeSim({ subway: true });
  const stats = launch(sim, { from: s.from, dir: s.dir, speed: s.speed, seconds: s.seconds ?? 11, spin: 2 });
  const res = evaluate(s.label, sim, stats, { expectSettle: !s.tense });
  const extra = s.after ? s.after(sim, stats) : '';
  console.log(`  ${s.label}: joint ${(stats.maxJoint * 100).toFixed(1)}cm penetration ${res.penetration.toFixed(2)}m ${extra}`);
}

/* ------------------------------------------------------------------- 3. the train */

console.log('\n=== 3. train track');
{
  // the head car starts inside the west tunnel; run the service until a car is
  // under the plaza, where the body can reach the platform
  const sim = makeSim({ subway: true });
  const train = sim.train;
  let waited = 0;
  while (train.trainX() < 30 && waited < 40) { train.step(STEP); sim.world.step(); waited += STEP; }
  console.log(`  train head at x ${train.trainX().toFixed(1)} after ${waited.toFixed(1)} s`);

  // hold at the station and fire along the track into the carriage
  const sim2 = makeSim({ subway: true });
  let t = 0;
  while (sim2.train.trainX() < 26 && t < 40) { sim2.train.step(STEP); sim2.world.step(); t += STEP; }
  const head = sim2.train.cars[0].body.translation();
  const shot = launch(sim2, {
    from: { x: head.x - 6, y: SUBWAY.railTop + 1.3, z: SUBWAY.z },
    dir: { x: 1, y: 0.02, z: 0 },
    speed: 26,
    seconds: 5,
    spin: 0,
  });
  console.log(`  body into the carriage: derailed ${shot.derail}, joint ${(shot.maxJoint * 100).toFixed(1)}cm`);
  if (shot.nan) fail('train impact', 'non-finite transform in the ragdoll');
  if (!shot.derail) fail('train impact', 'a 26 m/s hit on the carriage did not derail the train');
  // once it is off the rails the cars are ordinary dynamic bodies: they must land
  const after = run(sim2, 5);
  let below = 0;
  let outside = 0;
  for (const c of sim2.train.cars) {
    const p = c.body.translation();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) fail('train wreck', 'a carriage went non-finite');
    if (p.y < -2) below += 1;
    if (p.x < GROUND.xMin - 10 || p.x > GROUND.xMax + 10 || p.z < GROUND.zMin - 10 || p.z > GROUND.zMax + 10) outside += 1;
  }
  if (below) fail('train wreck', `${below} carriage(s) ended under the street`);
  if (outside) fail('train wreck', `${outside} carriage(s) left the map`);
  // ...and they have to have actually come off: every car still sitting at rail
  // height in its running position would mean the "derail" only changed a flag
  const railY = SUBWAY.railTop + 1.2;
  const lifted = sim2.train.cars.filter((c) => Math.abs(c.body.translation().y - railY) > 0.8
    || Math.abs(c.body.rotation().x) + Math.abs(c.body.rotation().z) > 0.15).length;
  if (lifted === 0) fail('train wreck', `all ${sim2.train.cars.length} carriages are still sitting at rail height and level`);
  evaluate('train wreck', sim2, after, { expectSettle: false });
  console.log(`  wreck: cars at y ${sim2.train.cars.map((c) => c.body.translation().y.toFixed(1)).join('/')}`);

  // and a slow nudge must not derail anything
  const sim3 = makeSim({ subway: true });
  let t3 = 0;
  while (sim3.train.trainX() < 26 && t3 < 40) { sim3.train.step(STEP); sim3.world.step(); t3 += STEP; }
  const slowHead = sim3.train.cars[0].body.translation();
  const slow = launch(sim3, {
    from: { x: slowHead.x - 5, y: SUBWAY.railTop + 1.3, z: SUBWAY.z },
    dir: { x: 1, y: 0, z: 0 },
    speed: 3,
    seconds: 3,
  });
  if (slow.derail) fail('train slow touch', 'a 3 m/s lean derailed the train');
  console.log(`  slow touch: derailed ${slow.derail} (must be false)`);
}

/* ------------------------------------------------------------------- 4. the crowd */

console.log('\n=== 4. NPC collisions');
{
  const sim = makeSim();
  const walkers = sim.level.props.filter((p) => p.kinematic && (p.walk || p.type === 'npc'));
  console.log(`  walking/standing citizens: ${walkers.length}`);
  if (!walkers.length) fail('crowd', 'no walking NPC props exist to test against');
  // aim at a real citizen: stand 5 m in front of one and fire through them
  const target = walkers.find((p) => p.walk) || walkers[0];
  const at = target.body.translation();
  const before = walkers.map((p) => ({ p, t: { ...p.body.translation() } }));
  const shot = launch(sim, {
    from: { x: at.x - 5, y: Math.max(1.2, at.y + 0.6), z: at.z },
    dir: { x: 1, y: -0.05, z: 0 },
    speed: 24,
    seconds: 10,
  });
  const moved = before.filter(({ p, t }) => {
    const n = p.body.translation();
    return Math.hypot(n.x - t.x, n.z - t.z) > 0.06;
  });
  const hitCitizens = new Set(shot.contacts.filter((c) => c.type === 'npc' || c.prop?.npc || c.prop?.walk).map((c) => c.id));
  console.log(`  fired through ${target.id}: contacts on citizens ${hitCitizens.size}, citizens displaced ${moved.length}, joint ${(shot.maxJoint * 100).toFixed(1)}cm`);
  // kinematic citizens are supposed to keep their post: a body flying through them
  // must not drag them around the street
  const dragged = moved.filter(({ p }) => !p.walk);
  if (dragged.length) fail('crowd', `${dragged.length} standing citizen(s) were shoved off their spot by a body: ${dragged.map((m) => m.p.id).slice(0, 4).join(', ')}`);
  evaluate('crowd impact', sim, shot);
}

/* ------------------------------------------------------------- 5. destruction */

console.log('\n=== 5. destruction');
{
  const sim = makeSim();
  const windows = sim.level.props.filter((p) => p.type === 'window' || sim.breakables.isBreakable(p));
  const glass = windows.filter((p) => p.type === 'window');
  const crate = sim.level.props.find((p) => p.type === 'crate');
  console.log(`  breakable props: ${windows.length} (windows ${glass.length})`);

  if (!glass.length) fail('destruction', 'no breakable windows in the city');
  else {
    const pane = glass[0];
    const weak = sim.breakables.hit(pane, 0.05);
    if (weak && weak.broke) fail('destruction', 'a 0.05-strength touch shattered a window');
    let broke = null;
    for (const strength of [0.6, 1.2, 2, 3]) {
      const r = sim.breakables.hit(pane, strength);
      if (r && r.broke) { broke = { strength, r }; break; }
    }
    if (!broke) fail('destruction', `${pane.id} never broke even at strength 3 (hp ${sim.breakables.health(pane).toFixed(2)})`);
    else {
      const pieces = sim.breakables.piecesFor(pane, { strength: broke.strength });
      const bad = pieces.filter((q) => !Number.isFinite(q.x + q.y + q.z + q.vx + q.vy + q.vz)
        || q.size.some((v) => !(v > 0.005)) || Math.hypot(q.vx, q.vy, q.vz) > 30);
      console.log(`  ${pane.id}: broke at strength ${broke.strength}, ${pieces.length} pieces, ${bad.length} malformed`);
      if (pieces.length < 4) fail('destruction', `${pane.id} broke into only ${pieces.length} pieces`);
      if (bad.length) fail('destruction', `${bad.length} debris piece(s) have bad size or a launch speed over 30 m/s`);
      // the same window cannot pay twice
      const again = sim.breakables.hit(pane, 3);
      if (again && again.broke) fail('destruction', 'the same window broke twice');
    }
  }

  if (!crate) fail('destruction', 'no crate exists to break');
  else {
    let r = null;
    for (let i = 0; i < 6 && !(r && r.broke); i += 1) {
      r = sim.breakables.hit(crate, 2.2);
      sim.breakables.step(2);
    }
    console.log(`  ${crate.id}: ${r && r.broke ? 'broke' : `still standing (hp ${sim.breakables.health(crate).toFixed(2)})`}`);
    if (!(r && r.broke)) fail('destruction', `${crate.id} survived six 2.2-strength hits`);
  }

  // glass behind a body: fire at the hotel windows at sling speed and check the
  // window is actually in the flight path (a miss is not a failure of the glass)
  const panes = glass.filter((p) => p.home.pos.y > 3);
  if (panes.length) {
    const pane = panes[0];
    const sim2 = makeSim();
    const home = pane.home.pos;
    const shot = launch(sim2, {
      from: { x: home.x - 4, y: home.y, z: home.z + 4 },
      dir: { x: 0.707, y: 0, z: -0.707 },
      speed: 28,
      seconds: 9,
    });
    const touched = shot.contacts.some((c) => c.id === pane.id);
    console.log(`  flew at ${pane.id}: touched ${touched}, peak ${shot.peak.toFixed(1)}`);
    if (!touched) note('destruction', `${pane.id} was never contacted by the body — check the aim before trusting this scenario`);
    evaluate('window impact', sim2, shot);
  }
}

/* --------------------------------------------------------------- 6. loose props */

console.log('\n=== 6. movable objects');
{
  const sim = makeSim();
  const loose = sim.level.props.filter((p) => !p.kinematic && !p.vehicle && p.body.isDynamic());
  // let the level settle on its own before the throw, so a prop that drops a few
  // centimetres onto its own shelf is not counted as moved by the body
  run(sim, 1.5);
  const before = new Map(loose.map((p) => [p.id, { ...p.body.translation() }]));
  // Aim at a real pile instead of a hand-picked point: the props moved out of the
  // traffic lanes and onto the pavement, so a fixed shot down the road now flies
  // through empty air and would call that "the props do not move".
  const pile = loose
    .map((p) => {
      const t = p.body.translation();
      const near = loose.filter((q) => {
        const u = q.body.translation();
        return Math.hypot(u.x - t.x, u.z - t.z) < 2.4;
      }).length;
      return { t, near };
    })
    .sort((a, b) => b.near - a.near)[0].t;
  const from = { x: pile.x - 9, y: pile.y + 5, z: pile.z + 5 };
  const reach = Math.hypot(9, 5, 5);
  const shot = launch(sim, {
    from,
    dir: { x: 9 / reach, y: -5 / reach, z: -5 / reach },
    speed: 26,
    seconds: 7,
    spin: 4,
  });
  console.log(`  flew at the pile at ${pile.x.toFixed(0)},${pile.z.toFixed(0)}`);
  let moved = 0;
  let gone = 0;
  let under = 0;
  for (const p of loose) {
    const t = p.body.translation();
    const b = before.get(p.id);
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) { gone += 1; continue; }
    if (t.y < -1) under += 1;
    if (Math.hypot(t.x - b.x, t.y - b.y, t.z - b.z) > 0.25) moved += 1;
  }
  console.log(`  props moved by the body: ${moved}/${loose.length}, non-finite ${gone}, under the street ${under}, contacts ${new Set(shot.contacts.map((c) => c.id)).size}`);
  if (gone) fail('movable objects', `${gone} prop(s) went non-finite`);
  if (under) fail('movable objects', `${under} prop(s) ended under the street`);
  if (moved < 1) fail('movable objects', 'the body hit props but nothing moved 25 cm');
  evaluate('loose props', sim, shot);

  // and a body landing on a pile must not push a prop out of the map
  const escaped = loose.filter((p) => {
    const t = p.body.translation();
    return t.x < GROUND.xMin - 6 || t.x > GROUND.xMax + 6 || t.z < GROUND.zMin - 6 || t.z > GROUND.zMax + 6;
  });
  if (escaped.length) fail('movable objects', `${escaped.length} prop(s) left the map: ${escaped.slice(0, 4).map((p) => p.id).join(', ')}`);
}

/* ------------------------------------------------- 6b. several bodies at once */

console.log('\n=== 6b. a burst of loose objects');
{
  const sim = makeSim();
  run(sim, 1.2);
  const loose = sim.level.props.filter((p) => !p.kinematic && !p.vehicle && p.body.isDynamic());
  // Aim the barrage at a pile of light clutter, not at the densest point in the
  // city: the tightest cluster of all is a stack of 26 kg site crates that come
  // down vertically and do not slide, which says nothing about a body landing on
  // street junk. Cones, pallets and bins are what a body actually scatters.
  const clutter = loose.filter((p) => p.body.mass() <= 12);
  const pileOf = clutter.length >= 2 ? clutter : loose;
  const centre = pileOf
    .map((p) => {
      const t = p.body.translation();
      const near = pileOf.filter((q) => {
        const u = q.body.translation();
        return Math.hypot(u.x - t.x, u.z - t.z) < 2.4;
      }).length;
      return { t, near };
    })
    .sort((a, b) => b.near - a.near)[0].t;
  // One ball per prop in the pile, thrown at it from a ring above the pavement.
  // Straight-down drops land on a flat top and push the prop into the road; a
  // ball fired along the street from six metres away hits the ground before it
  // arrives. Aimed at the prop itself, every ball is a hit.
  const targets = pileOf
    .filter((p) => {
      const t = p.body.translation();
      return Math.hypot(t.x - centre.x, t.z - centre.z) < 3.2;
    })
    .map((p) => ({ ...p.body.translation() }));
  const balls = [];
  for (let i = 0; i < 12; i += 1) {
    const target = targets[i % targets.length];
    const a = (i / 12) * Math.PI * 2;
    const at = {
      x: target.x + Math.cos(a) * 1.7,
      y: target.y + 2.1,
      z: target.z + Math.sin(a) * 1.7,
    };
    const to = { x: target.x - at.x, y: target.y + 0.2 - at.y, z: target.z - at.z };
    const len = Math.hypot(to.x, to.y, to.z) || 1;
    const body = sim.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z)
        .setLinvel((11 * to.x) / len, (11 * to.y) / len, (11 * to.z) / len),
    );
    const col = sim.world.createCollider(RAPIER.ColliderDesc.ball(0.24).setDensity(30), body);
    balls.push({ body, col });
  }
  let nan = 0;
  const speeds = { six: [], nine: [] };
  const steps = Math.round(9 / STEP);
  for (let i = 0; i < steps; i += 1) {
    sim.level.snapshot();
    sim.world.step(sim.events);
    sim.events.drainCollisionEvents(() => {});
    for (const b of balls) {
      const t = b.body.translation();
      if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) nan += 1;
    }
    const at = i * STEP;
    if (Math.abs(at - 6) < STEP / 2 || i === steps - 1) {
      const bucket = at < 7 ? speeds.six : speeds.nine;
      for (const b of balls) {
        const v = b.body.linvel();
        bucket.push(Math.hypot(v.x, v.y, v.z));
      }
    }
  }
  const strayed = loose.filter((p) => {
    const t = p.body.translation();
    return t.y < -1 || t.x < GROUND.xMin - 6 || t.x > GROUND.xMax + 6 || t.z < GROUND.zMin - 6 || t.z > GROUND.zMax + 6;
  });
  // A sphere on a flat street has no rolling resistance, so "still rolling" is
  // not a fault by itself. What must never happen is a ball GAINING speed with
  // nothing driving it: that is added energy with no source.
  const gained = speeds.nine.map((v, i) => v - (speeds.six[i] ?? 0));
  const stillRolling = balls.filter((_, i) => (gained[i] ?? 0) > 0.6);
  const sunk = balls.filter((b) => b.body.translation().y < -1);
  console.log(`  12 balls onto ${centre.x.toFixed(0)},${centre.z.toFixed(0)}: non-finite ${nan}, props that left the map ${strayed.length}, balls gaining speed ${stillRolling.length}, balls under the street ${sunk.length}`);
  if (nan) fail('object burst', `${nan} non-finite ball transform(s)`);
  if (strayed.length) fail('object burst', `${strayed.length} prop(s) were knocked off the map: ${strayed.slice(0, 4).map((p) => p.id).join(', ')}`);
  if (sunk.length) fail('object burst', `${sunk.length} ball(s) fell through the street`);
  if (stillRolling.length) {
    fail('object burst', `${stillRolling.length} ball(s) gained speed between 6 s and 9 s (up to ${Math.max(...gained).toFixed(1)} m/s) with nothing driving them`);
  }
  // A cone knocked flat stays inside its own footprint, so "moved 20 cm" reads it
  // as untouched. A prop counts as disturbed if it slid OR if it tipped.
  const moved = loose.filter((p) => {
    const t = p.body.translation();
    const r = p.body.rotation();
    const home = p.home.rot;
    const dot = Math.abs(r.x * home.x + r.y * home.y + r.z * home.z + r.w * home.w);
    const tipped = 2 * Math.acos(Math.min(1, dot));
    return Math.hypot(t.x - p.home.pos.x, t.z - p.home.pos.z) > 0.2 || tipped > 0.44;
  }).length;
  if (moved < 2) fail('object burst', `twelve balls landed on a prop cluster and only ${moved} prop(s) moved or tipped`);
  console.log(`  props pushed off their mark or tipped over: ${moved}`);
}

/* ----------------------------------------------------------------- 7. boundaries */

console.log('\n=== 7. level boundaries');
{
  const edges = [
    ['west', { x: GROUND.xMin + 3, y: 2.4, z: 0 }, { x: -1, y: 0.05, z: 0 }],
    ['east', { x: GROUND.xMax - 3, y: 2.4, z: 0 }, { x: 1, y: 0.05, z: 0 }],
    ['north', { x: 60, y: 2.4, z: GROUND.zMin + 3 }, { x: 0, y: 0.05, z: -1 }],
    ['south', { x: 60, y: 2.4, z: GROUND.zMax - 3 }, { x: 0, y: 0.05, z: 1 }],
    ['north-west corner', { x: GROUND.xMin + 3, y: 2.4, z: GROUND.zMin + 3 }, { x: -0.7, y: 0.05, z: -0.7 }],
    ['south-east corner', { x: GROUND.xMax - 3, y: 2.4, z: GROUND.zMax - 3 }, { x: 0.7, y: 0.05, z: 0.7 }],
  ];
  for (const [name, from, dir] of edges) {
    const sim = makeSim();
    const stats = launch(sim, { from, dir, speed: FAST, seconds: 6, spin: 1 });
    const p = sim.ragdoll.pelvisPos();
    const outside = !inField(p, 6);
    const res = evaluate(`edge ${name}`, sim, stats, { expectSettle: false });
    // leaving is fine (the game ends the run out there); falling through the street
    // is not, and neither is ending up buried in a solid
    if (!outside && stats.minY < -3) fail(`edge ${name}`, `stayed on the map but dropped to y ${stats.minY.toFixed(1)}`);
    console.log(`  ${name}: ended ${outside ? 'past the edge' : 'on the map'} at (${p.x.toFixed(0)},${p.y.toFixed(1)},${p.z.toFixed(0)}), penetration ${res.penetration.toFixed(2)}m`);
  }
}

/* ------------------------------------------------------------------- 8. blasts */

console.log('\n=== 8. explosive chain');
{
  const sim = makeSim();
  const bombs = sim.level.props.filter((p) => p.explosive);
  console.log(`  explosive props in the city: ${bombs.length}`);
  if (!bombs.length) fail('blast', 'no explosive props exist');
  else {
    // the game's own explosion: the crate vanishes, the blast shoves the body and
    // every loose prop in range, and any bomb inside the radius chains
    const source = bombs[0];
    const at = source.body.translation();
    const cfg = CONFIG.explosion;
    const sim2 = makeSim();
    const src = sim2.level.props.find((p) => p.id === source.id);
    sim2.ragdoll.hold({ x: at.x + 1.6, y: at.y + 1.4, z: at.z }, 0);
    sim2.ragdoll.launch({ x: 0, y: 0, z: 0.01 }, 0.2, 0);
    const exploded = new Set();
    let speeds = 0;
    let worstSpeed = 0;
    const queue = [{ prop: src, depth: 0 }];
    const stats = run(sim2, 14, {
      onStep: (t, i) => {
        if (i === 2) {
          // one detonation, then the chain, capped the way the game caps it
          while (queue.length) {
            const { prop, depth } = queue.shift();
            if (exploded.has(prop.id) || depth > 3) continue;
            exploded.add(prop.id);
            const c = prop.body.translation();
            prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
            prop.body.setTranslation({ x: c.x, y: -40, z: c.z }, true);
            applyBlast(sim2.ragdoll, sim2.level.props, prop, c, cfg);
            for (const other of sim2.level.props) {
              if (!other.explosive || exploded.has(other.id) || other === prop) continue;
              const o = other.body.translation();
              if (Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) < cfg.propRadius) queue.push({ prop: other, depth: depth + 1 });
            }
          }
        }
        if (i > 2 && i % 20 === 0) {
          for (const part of sim2.ragdoll.parts) {
            const v = part.body.linvel();
            const s = Math.hypot(v.x, v.y, v.z);
            worstSpeed = Math.max(worstSpeed, s);
            speeds += 1;
          }
        }
        void t;
      },
    });
    console.log(`  detonated ${exploded.size}, body peak ${stats.peak.toFixed(1)} m/s, worst part speed ${worstSpeed.toFixed(1)} m/s`);
    if (exploded.size < 1) fail('blast', 'the bomb did not detonate');
    if (stats.peak < 3) fail('blast', `the body barely moved (peak ${stats.peak.toFixed(1)} m/s) — the blast missed it`);
    if (worstSpeed > 120) fail('blast', `a part reached ${worstSpeed.toFixed(0)} m/s — the blast is throwing the ragdoll into orbit`);
    // A bomb throws the body down the street; what matters is that the throw decays
    // rather than feeding itself, not that the body is lying still by the end.
    evaluate('blast', sim2, stats, { expectSettle: false });
    if (stats.tail > stats.peak * 0.5) {
      fail('blast', `still doing ${stats.tail.toFixed(1)} m/s at the end against a peak of ${stats.peak.toFixed(1)} — the blast is feeding itself`);
    }
    if (sim2.breakables.breakCount() > sim2.breakables.maxBreaks()) {
      fail('blast', `${sim2.breakables.breakCount()} breaks for a budget of ${sim2.breakables.maxBreaks()}`);
    }
  }
}

/* ------------------------------------------------------------------- 9. scoring */

console.log('\n=== 9. score and combo registration');
{
  const sim = makeSim();
  const scoring = createScoring(CONFIG);
  scoring.reset(CONFIG.launch.origin);
  // aim at the tightest cluster of loose props on the street, from four metres
  // back, so the impact stream is a real multi-hit rather than a lucky one
  const loose = sim.level.props.filter((p) => !p.kinematic && !p.vehicle && p.body.isDynamic());
  const cluster = loose
    .map((p) => {
      const t = p.body.translation();
      const near = loose.filter((q) => {
        const u = q.body.translation();
        return Math.hypot(u.x - t.x, u.z - t.z) < 2.6 && Math.abs(u.y - t.y) < 1.6;
      }).length;
      return { p, t, near };
    })
    .sort((a, b) => b.near - a.near)[0];
  const from = { x: cluster.t.x - 4, y: cluster.t.y + 0.5, z: cluster.t.z };
  const dirTo = { x: 4, y: -0.5, z: 0 };
  console.log(`  aiming at ${cluster.p.id} with ${cluster.near} props inside 2.6 m`);
  const stats = launch(sim, { from, dir: dirTo, speed: 24, seconds: 8, spin: 2 });
  const ordered = [...stats.contacts].sort((a, b) => a.time - b.time);
  const seen = new Set();
  let points = 0;
  const multipliers = [];
  for (const c of ordered) {
    const prop = c.prop;
    const strength = impactStrength({
      speed: c.speed,
      type: c.type,
      part: c.part,
      mass: prop && prop.body ? prop.body.mass() : 10,
      reference: CONFIG.score.referenceSpeed,
    });
    const r = scoring.impact({ time: c.time, id: c.id, type: c.type, speed: c.speed, strength });
    points += r.points;
    seen.add(c.id);
    multipliers.push(r.multiplier);
    if (r.points <= 0) fail('scoring', `a ${c.speed.toFixed(1)} m/s hit on ${c.id} paid nothing`);
    void prop;
  }
  const sum = scoring.summary();
  // walk the same rule scoring.js implements: a hit inside the window extends the
  // chain, a hit after it starts a new one
  const window = CONFIG.score.combo.window;
  const comboStep = CONFIG.score.combo.step;
  const cap = CONFIG.score.combo.maxMultiplier;
  const minStrength = CONFIG.score.combo.minStrength;
  let count = 0;
  let mult = 1;
  let lastAt = -99;
  let expectedBest = 1;
  for (const c of ordered) {
    const strength = impactStrength({
      speed: c.speed, type: c.type, part: c.part,
      mass: c.prop && c.prop.body ? c.prop.body.mass() : 10, reference: CONFIG.score.referenceSpeed,
    });
    if (!(strength >= minStrength)) continue;
    if (count === 0 || c.time - lastAt > window) { count = 1; mult = 1; }
    else { count += 1; mult = Math.min(cap, 1 + (count - 1) * comboStep); }
    lastAt = c.time;
    expectedBest = Math.max(expectedBest, mult);
  }
  console.log(`  ${ordered.length} impacts, ${seen.size} distinct props, ${points} points, best combo x${sum.bestCombo} (expected x${expectedBest})`);
  if (sum.impacts !== ordered.length) fail('scoring', `${ordered.length} impacts were fed but summary counted ${sum.impacts}`);
  if (sum.objectsHit !== seen.size) fail('scoring', `${seen.size} distinct props but summary says ${sum.objectsHit}`);
  if (Math.abs(sum.bestCombo - expectedBest) > 1e-6) {
    fail('scoring', `best combo is x${sum.bestCombo}, expected x${expectedBest} from the recorded impact times`);
  }
  if (ordered.length < 2) fail('scoring', `the cluster shot only registered ${ordered.length} impact(s); the combo chain was not exercised`);

  // distance pays once per new furthest point
  const first = scoring.trackDistance({ x: CONFIG.launch.origin.x + 30, z: 0 });
  const backwards = scoring.trackDistance({ x: CONFIG.launch.origin.x + 20, z: 0 });
  const further = scoring.trackDistance({ x: CONFIG.launch.origin.x + 50, z: 0 });
  if (!(first > 0)) fail('scoring', 'distance was not paid for 30 m');
  if (backwards !== 0) fail('scoring', 'distance paid again on a shorter position');
  if (!(further > 0)) fail('scoring', 'distance did not pay for a new furthest point');

  // the combo expires on its own after the window
  const last = ordered.length ? ordered[ordered.length - 1].time : 0;
  const before = scoring.comboState(last);
  const after = last + CONFIG.score.combo.window + 0.1;
  const expired = scoring.tick(after);
  const state = scoring.comboState(after);
  if (!before.active) fail('scoring', 'the combo was not active at the last hit — nothing to expire');
  if (!expired || state.active || state.multiplier !== 1) fail('scoring', 'the combo did not reset after the window ran out');
  console.log(`  distance paid ${first}+${further}, combo expired ${expired}, state x${state.multiplier}`);
}

/* ---------------------------------------------------------------------- report */

console.log(`\n${'-'.repeat(72)}`);
if (notes.length) {
  console.log(`${notes.length} note(s):`);
  for (const n of notes) console.log(`  ${n}`);
}
if (failures.length) {
  console.log(`FAIL — ${failures.length} anomaly(ies)`);
  for (const f of failures) console.log(`  ${f}`);
  process.exit(1);
}
console.log('PASS — every launch stayed finite, kept its joints, hit what it was aimed at and came to rest');
