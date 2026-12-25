// The shared impact log: one record of everything hit in a launch, read by the
// results card, the challenge counters and the replay. Pure, so it can be checked
// without a physics world.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createImpactLog, createLandingWatch, IMPACT_KINDS } from '../src/impactLog.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const log = createImpactLog({ minSpeed: 1.4, merge: 0.12 });

/* ------------------------------------------------------------- a fresh run */
{
  log.reset({ time: 0 });
  const s = log.summary();
  ok(s.impacts === 0 && s.destroyed === 0 && s.damage === 0, 'a fresh launch has nothing in the log');
  ok(s.bestCombo === 1 && s.bestImpact === 0, 'a fresh launch has no combo and no best hit');
  ok(s.fractures === 0 && s.bones.length === 0, 'a fresh launch has no fractures');
}

/* ------------------------------------------------------ what counts as one */
{
  log.reset({ time: 0 });
  ok(log.note({ kind: 'prop', id: 'crate1', speed: 0.6, at: { x: 1, y: 1, z: 1 } }) === null,
    'a lean against a crate is not an impact');
  ok(log.summary().impacts === 0, 'a lean is not counted');

  const hit = log.note({
    kind: 'prop', id: 'crate1', name: 'CRATE', type: 'crate', part: 'head',
    speed: 12.4, strength: 1.4, damage: 42, points: 900, multiplier: 2, combo: 3,
    at: { x: 2, y: 1, z: -3 },
  });
  ok(!!hit, 'a real hit is logged');
  ok(hit.name === 'CRATE' && hit.speed === 12.4 && hit.damage === 42, 'the entry keeps the name, the speed and the damage');
  ok(hit.points === 900 && hit.multiplier === 2 && hit.combo === 3, 'the entry keeps the points and the combo it was part of');
  ok(hit.x === 2 && hit.z === -3, 'the entry keeps where it happened');
  ok(log.summary().impacts === 1, 'one impact is one impact');
}

/* ------------------------------------------------------------- one contact */
{
  log.reset({ time: 0 });
  log.note({ kind: 'prop', id: 'barrel1', speed: 9, damage: 20, points: 100, at: { x: 0, y: 0, z: 0 } });
  log.note({ kind: 'prop', id: 'barrel1', speed: 14, damage: 55, points: 300, at: { x: 0, y: 0, z: 0 } });
  const s = log.summary();
  ok(s.impacts === 1, 'the same contact in the same instant is counted once');
  ok(log.list()[0].speed === 14 && log.list()[0].damage === 55, 'the merged entry keeps the harder number');
  log.note({ kind: 'prop', id: 'barrel1', speed: 11, damage: 30, at: { x: 0, y: 0, z: 0 }, time: 1.5 });
  ok(log.summary().impacts === 2, 'a second hit later in the run is a second impact');
}

/* ------------------------------------------------------------------ kinds */
{
  log.reset({ time: 0 });
  log.note({ kind: 'vehicle', id: 'car1', name: 'TAXI', speed: 18, damage: 60, points: 4000, multiplier: 3 });
  log.note({ kind: 'npc', id: 'npc3', name: 'BYSTANDER', speed: 6, damage: 12, points: 500, multiplier: 3.5 });
  log.note({ kind: 'landing', name: 'GROUND', part: 'head', speed: 21, damage: 70, fracture: 'skull' });
  log.note({ kind: 'landing', name: 'ROOF', part: 'shinL', speed: 9, damage: 20, fracture: 'tibiaL' });
  log.note({ kind: 'water', name: 'WATER', speed: 8, damage: 24 });
  log.note({ kind: 'chain', id: 'a|b', speed: 9, damage: 10, points: 60 });
  log.note({ kind: 'blast', id: 'boom1', speed: 24, damage: 70, points: 2500 });
  log.note({ kind: 'bogus', id: 'x', speed: 9, damage: 10 });
  const s = log.summary();
  ok(s.impacts === 8, 'every kind is an impact');
  ok(s.byKind.landing === 2 && s.landings === 2, 'landings are counted on their own');
  ok(s.vehicles === 1 && s.npcs === 1 && s.waters === 1 && s.chains === 1 && s.blasts === 1,
    'vehicles, bystanders, water, chains and blasts each have their own count');
  ok(s.byKind.bogus === undefined && s.byKind.prop === 1, 'an unknown kind falls back to a prop hit');
  ok(s.bones.length === 2 && s.fractures === 2, 'the log remembers which bones broke');
  ok(s.bestCombo === 3.5, 'the best combo is the highest multiplier in the log');
  ok(s.bestImpact === 4000, 'the best single impact is the highest paying entry');
  ok(IMPACT_KINDS.includes('landing'), 'a landing is a first-class kind');
}

/* ------------------------------------------------------------------ wrecks */
{
  log.reset({ time: 0 });
  log.note({ kind: 'prop', id: 'crate2', speed: 0, destroyed: true, strength: 1.2, damage: 36, points: 140 });
  const s = log.summary();
  ok(s.impacts === 1 && s.destroyed === 1, 'a wreck is logged and counted even at walking pace');
  ok(s.bestImpact === 140, 'a wreck pays into the best impact');
  log.note({ kind: 'prop', id: 'crate2', speed: 9, destroyed: true, points: 140, time: 2 });
  ok(log.summary().destroyed === 2, 'two wrecks are two wrecks');
}

/* ------------------------------------------------------------------ resets */
{
  log.note({ kind: 'landing', part: 'head', speed: 20, fracture: 'skull' });
  log.reset({ time: 12, at: { x: 3, y: 0, z: -4 } });
  const s = log.summary();
  ok(s.impacts === 0 && s.fractures === 0 && s.start === 12, 'a new launch clears every counter');
  ok(s.origin.x === 3 && s.origin.z === -4, 'a new launch remembers where it started');
}

/* ---------------------------------------------------------------- the list */
{
  log.reset({ time: 0 });
  log.note({ kind: 'prop', id: 'a', speed: 8, at: { x: 0, y: 0, z: 0 } });
  log.note({ kind: 'prop', id: 'b', speed: 9, at: { x: 1, y: 0, z: 0 } });
  const list = log.list();
  ok(list.length === 2 && list[0].seq === 0 && list[1].seq === 1, 'the log keeps the events in order');
  log.note({ kind: 'prop', id: 'c', speed: 10, at: { x: 2, y: 0, z: 0 } });
  ok(list.length === 2, 'a copy of the list does not change under the caller');
}

/* ------------------------------------------------------- landings, in physics */
// The landing watch reads the motion of the real bodies: a body dropped from 24 m
// has to come back as a landing, and a body sliding along the ground has not.
{
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = CONFIG.physics.timestep;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  const watch = createLandingWatch({ minSpeed: CONFIG.impact.landingSpeed, cooldown: CONFIG.impact.landingCooldown });

  ragdoll.hold({ x: 0, y: 26, z: 0 }, 0);
  ragdoll.launch({ x: 0, y: 0, z: 0 }, 0, 0);
  watch.reset();
  const found = [];
  for (let i = 0; i < 420; i += 1) {
    ragdoll.clampSpeeds();
    ragdoll.snapshot();
    level.snapshot();
    world.step(events);
    for (const hit of watch.step(ragdoll.parts, world.timestep)) found.push(hit);
  }
  const fastest = found.reduce((n, hit) => Math.max(n, hit.speed), 0);
  console.log(`dropped from 26 m: ${found.length} landing(s), hardest ${fastest.toFixed(1)} m/s`);
  ok(found.length > 0, 'a body dropped from height lands in the log');
  ok(fastest >= CONFIG.impact.landingSpeed, 'the landing speed is the speed it arrived at');

  // let the body settle, then watch it lie still: nothing new to report
  for (let i = 0; i < 600; i += 1) {
    ragdoll.clampSpeeds();
    ragdoll.snapshot();
    level.snapshot();
    world.step(events);
    watch.step(ragdoll.parts, world.timestep);
  }
  const before = found.length;
  for (let i = 0; i < 240; i += 1) {
    ragdoll.clampSpeeds();
    ragdoll.snapshot();
    level.snapshot();
    world.step(events);
    for (const hit of watch.step(ragdoll.parts, world.timestep)) found.push(hit);
  }
  ok(found.length === before, 'a body lying still does not keep landing');
}

if (failures === 0) console.log('OK: the impact log counts props, vehicles, bystanders, landings, water, chains and wrecks from one list');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
