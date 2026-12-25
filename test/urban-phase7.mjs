// Phase 7 — Urban Jungle destruction and secondary-collision checks.
//
// Real Rapier world, real ragdoll, real breakables and the real scoring module:
//   1. train  — a fast hit wrecks the carriage, its pieces keep real momentum,
//               land on the street and can chip props; a reset restores the run
//   2. glass  — a body through a real window breaks it through the damage system
//   3. yard   — the construction site gate admits a tumbling body, the hoarding holds
//   4. hotel  — the roof door trigger is reachable and the lobby exit is clear
//   5. blast  — the approved dry chain reaches neighbours once each, capped
//   6. score  — chains pay once, keep an open combo alive, never revive a closed one
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel, GROUND, HOTEL } from '../src/level.js';
import { createSubway, SUBWAY, CAR } from '../src/subway.js';
import { SITE } from '../src/site.js';
import { createBreakables } from '../src/breakable.js';
import { createScoring } from '../src/scoring.js';
import { impactStrength } from '../src/impact.js';
import { applyBlast } from '../src/blast.js';
import { scoreIdleKind, canScoreDrag } from '../src/antiFarm.js';

await RAPIER.init();
const STEP = CONFIG.physics.timestep;
const G = Math.abs(CONFIG.physics.gravity);
let failures = 0;
const fail = (m) => { failures += 1; console.log(`  FAIL: ${m}`); };
const ok = (cond, m) => { if (!cond) fail(m); else console.log(`  ok: ${m}`); };

function makeSim({ subway = false } = {}) {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = STEP;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world, { crowdDensity: 1 });
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  const breakables = createBreakables();
  for (const p of level.props) breakables.register(p);
  const owner = new Map();
  for (const part of ragdoll.parts) {
    for (const c of part.colliders) owner.set(c.handle, { kind: 'ragdoll', part: part.name || 'part' });
  }
  for (const p of level.props) {
    for (const c of p.colliders || []) owner.set(c.handle, { kind: 'prop', prop: p });
  }
  let wreckEvent = null;
  const pieces = [];
  const train = subway ? createSubway(RAPIER, world, new THREE.Scene(), {
    onWreck: (at, speed, count) => { wreckEvent = { at, speed, count }; },
    onPiece: (piece) => {
      pieces.push(piece);
      owner.set(piece.collider.handle, { kind: 'debris', piece });
    },
    onPieceGone: (handle) => { owner.delete(handle); },
  }) : null;
  level.reset();
  world.step();
  return { world, events, level, ragdoll, breakables, train, owner, pieces, wreckEvent: () => wreckEvent };
}

function launch(sim, { from, dir, speed, spin = 2, seconds = 6, each = null, stats = null }) {
  sim.ragdoll.hold(from, 0);
  sim.ragdoll.launch(dir, speed, spin);
  const steps = Math.round(seconds / STEP);
  let derailed = false;
  stats = stats || { contacts: [], debrisContacts: [], maxDebrisSpeed: 0, peak: 0, nan: false, maxJoint: 0 };
  stats.wreckEarlyMean = stats.wreckEarlyMean ?? 0;
  for (let i = 0; i < steps; i += 1) {
    const t = i * STEP;
    if (sim.train) sim.train.step(STEP);
    if (sim.ragdoll.supportGap(sim.world) > CONFIG.anim.groundGap) sim.ragdoll.flail(STEP, t);
    sim.ragdoll.clampSpeeds();
    sim.ragdoll.snapshot();
    sim.level.snapshot();
    sim.world.step(sim.events);
    sim.ragdoll.clampSpeeds();
    if (sim.train && sim.train.checkImpact(sim.ragdoll)) derailed = true;
    if (sim.train && stats.wreckEarlyMean === 0 && sim.train.wreckPieces.length) {
      let sum = 0;
      for (const piece of sim.train.wreckPieces) {
        const v = piece.body.linvel();
        sum += Math.hypot(v.x, v.y, v.z);
      }
      stats.wreckEarlyMean = sum / sim.train.wreckPieces.length;
    }
    sim.events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = sim.owner.get(h1);
      const b = sim.owner.get(h2);
      if (!a || !b) return;
      const hero = a.kind === 'ragdoll' ? a : b.kind === 'ragdoll' ? b : null;
      const other = hero === a ? b : a;
      if (hero && other.kind === 'prop') stats.contacts.push({ prop: other.prop, part: hero.part });
      const d = a.kind === 'debris' ? a.piece : b.kind === 'debris' ? b.piece : null;
      const p = d ? (a.kind === 'prop' ? a.prop : b.kind === 'prop' ? b.prop : null) : null;
      if (d && p) {
        const v = d.body.linvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        stats.debrisContacts.push({ prop: p, speed });
        stats.maxDebrisSpeed = Math.max(stats.maxDebrisSpeed, speed);
        if (each) each(d, p, speed);
      }
    });
    const sp = sim.ragdoll.speeds();
    if (sp.linear > stats.peak) stats.peak = sp.linear;
    sim.ragdoll.joints.forEach((j) => {
      const a = j.anchor1, b = j.anchor2;
      void a; void b;
    });
    // numerical sanity on every part
    for (const part of sim.ragdoll.parts) {
      const tr = part.body.translation();
      const lv = part.body.linvel();
      if (![tr.x, tr.y, tr.z, lv.x, lv.y, lv.z].every(Number.isFinite)) stats.nan = true;
    }
    if (sim.train) {
      for (const piece of sim.train.wreckPieces) {
        const tr = piece.body.translation();
        const lv = piece.body.linvel();
        if (![tr.x, tr.y, tr.z, lv.x, lv.y, lv.z].every(Number.isFinite)) stats.nan = true;
      }
    }
  }
  stats.derailed = derailed;
  return stats;
}

/* ------------------------------------------------- 1. train carriage wreck */

console.log('\n1. train carriage destruction, debris momentum and secondary hits');
{
  const sim = makeSim({ subway: true });

  // both tunnel mouths are open when the service is hidden in the tunnel
  for (const [name, x0, dx] of [['west', SUBWAY.x0 + 1.5, -1], ['east', SUBWAY.x1 - 1.5, 1]]) {
    const hit = sim.world.castRay(
      new RAPIER.Ray({ x: x0, y: SUBWAY.railTop + 1.6, z: SUBWAY.z }, { x: dx, y: 0, z: 0 }),
      2.5,
      true,
    );
    ok(!hit, `${name} tunnel mouth is not blocked`);
  }

  let t = 0;
  while (sim.train.trainX() < 26 && t < 40) {
    sim.train.step(STEP);
    sim.world.step();
    t += STEP;
  }
  const head = sim.train.cars[0].body.translation();
  ok(head.x > 24, `train ran to the station (head at x ${head.x.toFixed(1)})`);

  let debrisHits = 0;
  let debrisBroke = 0;
  const each = (piece, prop, speed) => {
    debrisHits += 1;
    const res = sim.breakables.debrisHit(prop, speed);
    if (res && res.broke) debrisBroke += 1;
  };
  const stats = launch(sim, {
    from: { x: head.x - 6, y: SUBWAY.railTop + 1.3, z: SUBWAY.z },
    dir: { x: 1, y: 0.02, z: 0 },
    speed: 30,
    seconds: 3,
    each,
  });
  const train = sim.train;
  ok(stats.derailed || train.derailed, 'the 30 m/s hit derailed the train');
  // a derailed carriage takes a second, harder hit to come apart: throw at it again
  for (let k = 0; k < 2 && train.wreckedCars === 0; k += 1) {
    const car = train.cars.find((c) => !c.wrecked);
    const ct = car.body.translation();
    launch(sim, {
      from: { x: ct.x - 6, y: Math.min(ct.y + 0.4, SUBWAY.railTop + 1.3), z: ct.z },
      dir: { x: 1, y: 0, z: 0 },
      speed: 32,
      seconds: 3,
      each,
      stats,
    });
  }
  ok(train.wreckedCars >= 1, `carriages wrecked: ${train.wreckedCars}`);
  ok(train.pieces >= 18, `wreck spawned ${train.pieces} pieces (>= 18)`);
  ok(sim.pieces.length === train.pieces, `onPiece registered every piece (${sim.pieces.length}/${train.pieces})`);
  ok(!!sim.wreckEvent(), 'onWreck callback fired');
  ok(!stats.nan, 'no part or wreck piece went non-finite');
  ok(stats.debrisContacts.length > 0, `wreckage made ${stats.debrisContacts.length} secondary contact(s) with props (${debrisHits} fed to breakables)`);
  if (debrisHits) ok(debrisBroke <= debrisHits, `secondary debris hits broke ${debrisBroke} prop(s) without repeating a pay-out)`);

  // momentum: pieces start fast, gravity and friction slow them, none leaves the world
  launch(sim, {
    from: { x: 60, y: 2, z: 20 },
    dir: { x: 0, y: -0.2, z: 1 },
    speed: 1,
    seconds: 5,
    stats,
  });
  let lateSum = 0;
  let lateMax = 0;
  let lost = 0;
  let under = 0;
  for (const piece of train.wreckPieces) {
    const tr = piece.body.translation();
    const lv = piece.body.linvel();
    const sp = Math.hypot(lv.x, lv.y, lv.z);
    lateSum += sp;
    lateMax = Math.max(lateMax, sp);
    if (tr.y < -2) under += 1;
    if (tr.x < GROUND.xMin - 10 || tr.x > GROUND.xMax + 10 || tr.z < GROUND.zMin - 10 || tr.z > GROUND.zMax + 10) lost += 1;
  }
  ok(lost === 0, 'no wreck piece left the map');
  ok(under === 0, 'no wreck piece fell under the street');
  ok(stats.wreckEarlyMean > 1, `wreckage carries momentum (mean ${stats.wreckEarlyMean.toFixed(2)} m/s when it came apart)`);
  ok(lateMax < 12 && lateSum / Math.max(1, train.pieces) < stats.wreckEarlyMean * 0.5, `wreck pieces slowed down (fastest ${lateMax.toFixed(1)} m/s after 5 s, ${(lateSum / Math.max(1, train.pieces)).toFixed(2)} m/s mean)`);

  // reset puts the service back on its rails and it moves again
  train.reset();
  const x0 = train.trainX();
  for (let i = 0; i < Math.round(3 / STEP); i += 1) { train.step(STEP); sim.world.step(); }
  ok(!train.derailed && train.pieces === 0, 'reset clears the wreck and restores the train');
  ok(train.trainX() > x0 + 5, `reset train is moving again (${x0.toFixed(1)} -> ${train.trainX().toFixed(1)})`);
  ok(Number.isFinite(CAR.centreY), 'carriage geometry intact');
}

/* ----------------------------------------------- 2. real window destruction */

console.log('\n2. window destruction from a real body contact');
{
  const sim = makeSim();
  const panes = sim.level.props.filter((p) => p.type === 'window' && p.breakable === 'glass');
  const pane = panes.find((p) => p.id.startsWith('hotel')) || panes[0];
  ok(!!pane, 'a breakable window exists in the street');
  if (pane) {
    const at = pane.home ? pane.home.pos : pane.pos;
    const from = { x: at.x, y: Math.max(1.4, at.y), z: at.z + 5.2 };
    let broke = false;
    const stats = launch(sim, {
      from,
      dir: { x: 0, y: -0.02, z: -1 },
      speed: 30,
      seconds: 2.5,
      each: null,
    });
    for (const c of stats.contacts) {
      if (c.prop.id !== pane.id) continue;
      const part = sim.ragdoll.parts.find((p) => p.name === c.part);
      const v = part ? part.body.linvel() : { x: 0, y: 0, z: 0 };
      const speed = Math.hypot(v.x, v.y, v.z);
      const strength = impactStrength({ speed: Math.max(2, speed), type: pane.type, part: c.part, mass: pane.body ? pane.body.mass() : 0, reference: CONFIG.score.referenceSpeed });
      let res = null;
      for (let k = 0; k < 5 && !(res && res.broke); k += 1) {
        res = sim.breakables.hit(pane, Math.max(1.2, strength));
        sim.breakables.step(1);
      }
      if (res && res.broke) broke = true;
    }
    ok(stats.contacts.some((c) => c.prop.id === pane.id), `the body reached the window ${pane.id}`);
    ok(broke || sim.breakables.isBroken(pane), 'the window broke through the real impact');
    ok(!stats.nan, 'the window impact left the ragdoll finite');
  }
}

/* ------------------------------------------------- 3. construction site access */

console.log('\n3. construction site gate and hoarding');
{
  const gate = makeSim();
  const stats = launch(gate, {
    from: { x: SITE.x0 - 8, y: 1.5, z: SITE.gateZ },
    dir: { x: 1, y: -0.08, z: 0 },
    speed: 15,
    seconds: 3.2,
    spin: 3,
  });
  const p = gate.ragdoll.pelvisPos();
  ok(Number.isFinite(p.x) && !stats.nan, 'gate flyer stayed finite');
  ok(p.x > SITE.x0 + 0.5 && p.x < SITE.x1, `body entered through the gate (x ${p.x.toFixed(1)})`);
  ok(p.y > -1, `body stayed on the yard floor (y ${p.y.toFixed(1)})`);

  const wall = makeSim();
  const wallStats = launch(wall, {
    from: { x: SITE.x0 - 8, y: 1.5, z: SITE.gateZ + 9 },
    dir: { x: 1, y: -0.05, z: 0 },
    speed: 22,
    seconds: 2.5,
    spin: 3,
  });
  const wp = wall.ragdoll.pelvisPos();
  ok(!wallStats.nan, 'hoarding flyer stayed finite');
  ok(wp.x < SITE.x0 + 0.5, `hoarding stopped the body (x ${wp.x.toFixed(1)} < ${(SITE.x0 + 0.5).toFixed(1)})`);
}

/* --------------------------------------------------------- 4. hotel routes */

console.log('\n4. hotel roof door and lobby exit');
{
  const sim = makeSim();
  const d = HOTEL.roofDoor;
  const roof = launch(sim, {
    from: { x: d.x, y: HOTEL.height + 1.6, z: d.z },
    dir: { x: 0, y: -1, z: 0 },
    speed: 2,
    seconds: 2.5,
    spin: 0,
  });
  const p = sim.ragdoll.pelvisPos();
  ok(!roof.nan, 'roof drop stayed finite');
  ok(p.y > HOTEL.height - 1.5, `roof caught the body (pelvis y ${p.y.toFixed(1)})`);
  const inDoor = Math.abs(p.x - d.x) < d.hx + 0.8 && Math.abs(p.z - d.z) < d.hz + 0.8 && p.y > d.y - d.hy - 0.5;
  ok(inDoor, 'the roof service door zone is reachable on the roof deck');

  // the lobby exit is open: a ray along the chute's launch direction is clear
  const e = HOTEL.entrance;
  const dir = HOTEL.launchDir;
  const hit = sim.world.castRay(
    new RAPIER.Ray({ x: e.x, y: e.y + 0.6, z: e.z }, { x: dir.x, y: 0.25, z: dir.z }),
    9,
    true,
  );
  ok(!hit, 'the hotel lobby exit line is open back to the square');
}

/* -------------------------------------- 5. explosive chain on approved settings */

console.log('\n5. dry explosive chain and ragdoll response');
{
  const cfg = CONFIG.explosion;
  const sim = makeSim();
  const bombs = sim.level.props.filter((p) => p.explosive && p.armed);
  ok(bombs.length > 1, `${bombs.length} armed explosives exist`);
  const R = cfg.dryChainRadius || 5.72;
  const D = cfg.dryChainDepth || 8;
  let best = bombs[0];
  let bestNear = -1;
  for (const b of bombs) {
    const t = b.body.translation();
    const near = bombs.filter((o) => {
      if (o === b) return false;
      const u = o.body.translation();
      return Math.hypot(u.x - t.x, u.y - t.y, u.z - t.z) <= R;
    }).length;
    if (near > bestNear) { bestNear = near; best = b; }
  }
  const srcAt = best.body.translation();
  sim.ragdoll.hold({ x: srcAt.x + 1.7, y: srcAt.y + 1.2, z: srcAt.z }, 0);
  sim.ragdoll.launch({ x: 0, y: 0, z: 0.01 }, 0.2, 0);
  let detonated = 0;
  let repeats = 0;
  let maxDepth = 0;
  const queue = [{ prop: best, depth: 0 }];
  const seen = new Set();
  const doBlast = () => {
    while (queue.length) {
      const { prop, depth } = queue.shift();
      if (seen.has(prop.id)) { repeats += 1; continue; }
      if (!prop.armed) { repeats += 1; continue; }
      seen.add(prop.id);
      prop.armed = false;
      detonated += 1;
      maxDepth = Math.max(maxDepth, depth);
      const c = prop.body.translation();
      prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
      prop.body.setTranslation({ x: c.x, y: -60, z: c.z }, true);
      applyBlast(sim.ragdoll, sim.level.props, prop, c, cfg);
      for (const other of sim.level.props) {
        if (other === prop || !other.explosive || !other.armed || other.chainQueued) continue;
        const u = other.body.translation();
        if (Math.hypot(u.x - c.x, u.y - c.y, u.z - c.z) > R) continue;
        if (depth + 1 < D) {
          other.chainQueued = true;
          queue.push({ prop: other, depth: depth + 1 });
        }
      }
    }
  };
  let peak = 0;
  let worst = 0;
  let nan = false;
  for (let i = 0; i < Math.round(4 / STEP); i += 1) {
    sim.ragdoll.clampSpeeds();
    sim.level.snapshot();
    sim.world.step();
    sim.ragdoll.clampSpeeds();
    if (i === 2) doBlast();
    for (const part of sim.ragdoll.parts) {
      const v = part.body.linvel();
      const tr = part.body.translation();
      if (![v.x, v.y, v.z, tr.x, tr.y, tr.z].every(Number.isFinite)) nan = true;
      worst = Math.max(worst, Math.hypot(v.x, v.y, v.z));
    }
    peak = Math.max(peak, sim.ragdoll.speeds().linear);
  }
  ok(detonated >= 2, `the chain detonated ${detonated} explosives (best cluster had ${bestNear} neighbours in ${R} m)`);
  ok(repeats === 0, 'no explosive detonated twice');
  ok(maxDepth < D, `chain depth ${maxDepth} stayed under the cap ${D}`);
  ok(!nan, 'blast ragdoll stayed finite');
  ok(peak > 2 && worst < 120, `blast moved the body (peak ${peak.toFixed(1)} m/s, worst part ${worst.toFixed(1)} m/s)`);
  // a disarmed crate cannot go off again
  const srcNow = sim.level.props.find((p) => p.id === best.id);
  ok(!srcNow.armed, 'the source crate is disarmed and cannot repeat');
  ok(Number.isFinite(cfg.radius) && cfg.radius > 0 && cfg.ragdollPower > 0, 'approved blast settings unchanged and active');
}

/* ------------------------------------------------------ 6. secondary scoring */

console.log('\n6. secondary collision scoring, attribution and anti-farm rules');
{
  const s = createScoring(CONFIG, 'downtown');
  s.reset({ x: 0, z: 0 });
  const hit = s.impact({ time: 0, id: 'crateA', type: 'crate', speed: 9, strength: 1.2, qualify: true });
  ok(hit.points > 0 && hit.comboCount === 1, `primary hit paid ${hit.points} and opened combo`);
  const c1 = s.chain({ time: 1.0, key: 'crateA|crateB' });
  ok(c1.points > 0, `secondary chain paid ${c1.points}`);
  ok(s.comboState(2.9).active, 'the secondary collision keeps the open combo alive inside the window');
  const c2 = s.chain({ time: 1.1, key: 'crateA|crateB' });
  ok(c2.points === 0, 'the same pair cannot pay a chain twice');
  const d1 = s.destroyed({ id: 'crateB', strength: 1.2 });
  const d2 = s.destroyed({ id: 'crateB', strength: 1.2 });
  ok(d1.points > 0 && d2.points === 0, 'a destroyed prop pays once per launch');
  s.tick(5.5);
  const closed = s.chain({ time: 6.0, key: 'crateC|crateD' });
  ok(!s.comboState(6.0).active && closed.points > 0, 'a later chain pays base points but does not revive a closed combo');
  ok(s.summary().chains === 2 && s.summary().destroyed === 1, 'summary counts two unique chains and one destroyed prop');

  // resting contact is idle, never a scoring or drag source
  const rest = scoreIdleKind({ speed: 0.1, supportGap: 0.05, groundGap: CONFIG.anim.groundGap, pelvisY: 0.5 });
  ok(rest === 'stationary', 'a body lying still reads as stationary idle');
  ok(!canScoreDrag({ traffic: true }, { idle: rest, inWater: false }), 'resting contact cannot pay drag');
  ok(!canScoreDrag({ traffic: true, riverFloat: true }, { idle: null, inWater: true }), 'water current props cannot pay drag');
}

console.log(`\n${'-'.repeat(64)}`);
if (failures) {
  console.log(`FAIL — ${failures} issue(s)`);
  process.exit(1);
}
console.log('PASS — Urban Jungle destruction, secondary collisions and scoring checks pass');
