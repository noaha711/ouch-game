// Phase 6 — both dragons and the fairy flock, tested in gameplay terms with a
// real Rapier ragdoll and the real theme-park colliders. Each creature is struck
// by the moving ragdoll through the real swept checkHits path; reactions, ground
// impact, scoring, audio hooks, respawn and building clearance are measured.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createScoring } from '../src/scoring.js';
import { createThemeParkLevel } from '../src/themepark.js';
import { createDragon, DRAGON, DRAGON_PATH, EMBER_PATH, DRAGON_PALETTES } from '../src/dragon.js';
import { createFairies } from '../src/fairies.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const failures = [];
const ok = (cond, label, extra = '') => {
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};
const report = (label, value) => console.log(`  ${label}: ${value}`);

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = DT;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
const level = createThemeParkLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const scorer = createScoring(CONFIG, 'themepark');
const scene = new THREE.Scene();
const p = () => ragdoll.pelvisPos();

function audioSpy() {
  const log = [];
  const audio = {
    dragonAt: (at, kind, voice) => log.push({ kind, voice }),
    dragonBed: (voice) => {
      log.push({ kind: 'bed', voice });
      return { move() { log.push({ kind: 'bedMove', voice }); }, stop() { log.push({ kind: 'bedStop', voice }); } };
    },
  };
  return { audio, log };
}

// ---------------------------------------------------------------- static clearance helper
function solidOverlap(px, py, pz, radius, filterY = 80) {
  for (const s of level.statics) {
    if (s.half.y > filterY) continue; // fence wall and ground slab
    if (s.cyl) {
      if (py + radius < s.pos.y - s.cyl.h || py - radius > s.pos.y + s.cyl.h) continue;
      if (Math.hypot(px - s.pos.x, pz - s.pos.z) < s.cyl.r + radius) return s;
      continue;
    }
    const c = Math.cos(-(s.rot || 0));
    const sn = Math.sin(-(s.rot || 0));
    const dx = px - s.pos.x;
    const dz = pz - s.pos.z;
    const lx = dx * c + dz * sn;
    const lz = -dx * sn + dz * c;
    const ex = Math.max(0, Math.abs(lx) - s.half.x);
    const ez = Math.max(0, Math.abs(lz) - s.half.z);
    const ey = Math.max(0, Math.abs(py - s.pos.y) - s.half.y);
    if (Math.hypot(ex, ey, ez) < radius) return s;
  }
  return null;
}

// ---------------------------------------------------------------- one dragon
function testDragon(variant, path) {
  const { audio, log } = audioSpy();
  const points = variant === 'ember' ? Math.round(DRAGON.points * 0.75) : DRAGON.points;
  const dragon = createDragon(scene, { variant, path, audio, points, name: `${variant}Dragon`, speed: variant === 'ember' ? 10.6 : null, startU: variant === 'ember' ? 0.58 : 0.12 });
  // let the bed start and confirm the creature is flying
  dragon.update(0.05);
  ok(dragon.state.state === 'fly', `${variant}: dragon starts in flight`);
  ok(log.some((l) => l.kind === 'bed' && l.voice === variant), `${variant}: flight bed uses its own voice`);

  // place the real ragdoll just in front of the flying dragon and throw it in
  const start = dragon.root.position.clone();
  ragdoll.hold({ x: start.x + 3.4, y: start.y, z: start.z }, 0);
  ragdoll.setDynamic();
  dragon.checkHits(ragdoll); // prime the swept-position map
  ragdoll.pushAir(-18, 0, 0);
  let hit = null;
  for (let i = 0; i < 90 && !hit; i += 1) {
    world.step();
    dragon.update(DT);
    const hits = dragon.checkHits(ragdoll);
    if (hits.length) hit = hits[0];
  }
  ok(!!hit, `${variant}: a fast ragdoll actually strikes the dragon`);
  if (!hit) return { dragon };
  ok(hit.points === points, `${variant}: hit carries the level's score value`, `${hit.points}`);
  ok(dragon.state.state === 'hit', `${variant}: dragon reacts by tumbling out of flight`);
  ok(log.some((l) => l.kind === 'hit' && l.voice === variant), `${variant}: hit audio fires in its own voice`);
  const got = scorer.beat({ time: 1, points: hit.points, strength: 1.25 });
  ok(got.points >= points, `${variant}: scoring pays the dragon beat`, `${got.points}`);
  const hitY = dragon.root.position.y;

  // watch it fall and hit the ground
  let minY = Infinity, maxY = -Infinity, wentDown = false, landedY = null;
  let stepCount = 0;
  while (dragon.state.state === 'hit' && stepCount < Math.ceil((DRAGON.downTime + 1.5) / DT)) {
    dragon.update(DT);
    const y = dragon.root.position.y;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    if (y < hitY - 3) wentDown = true;
    if (log.some((l) => l.kind === 'thud' && l.voice === variant)) landedY = y;
    stepCount += 1;
  }
  ok(wentDown, `${variant}: struck dragon falls toward the ground`);
  ok(landedY !== null, `${variant}: ground impact fires its thud audio`);
  const floor = 1.5 * (DRAGON_PALETTES[variant] || DRAGON_PALETTES.green).scale;
  ok(minY <= floor + 0.8, `${variant}: ground impact stops at the floor`, `min y ${minY.toFixed(2)} floor ${floor.toFixed(2)}`);
  ok(log.some((l) => l.kind === 'roar' && l.voice === variant), `${variant}: recovery roar plays`);

  // watch it climb back and confirm it rejoins its track
  let recovered = false;
  for (let i = 0; i < Math.ceil((DRAGON.recoverTime + 1.0) / DT); i += 1) {
    dragon.update(DT);
    if (dragon.state.state === 'fly') { recovered = true; break; }
  }
  ok(recovered, `${variant}: respawns back into flight`);
  const onTrack = dragon.curve.getPointAt(dragon.state.u);
  ok(dragon.root.position.distanceTo(onTrack) < 6, `${variant}: respawn returns to its own track`, `d ${dragon.root.position.distanceTo(onTrack).toFixed(2)}`);
  const snap = dragon.snapshot();
  ok(snap.state === 'fly' && snap.name === `${variant}Dragon`, `${variant}: snapshot reports flying again`);
  dragon.reset();
  ok(dragon.state.state === 'fly' && log.some((l) => l.kind === 'bedStop' && l.voice === variant), `${variant}: reset stops the bed and restores flight`);

  // clearance from every static building over a full lap, including the wander
  let bad = null;
  let samples = 0;
  const r = DRAGON.hitRadius * 0.58;
  dragon.reset();
  for (let i = 0; i < Math.ceil((dragon.length / dragon.state.speed + 2) / DT); i += 1) {
    dragon.update(DT);
    const q = dragon.root.position;
    samples += 1;
    const s = solidOverlap(q.x, q.y, q.z, r);
    if (s && !bad) bad = { q: { x: q.x, y: q.y, z: q.z }, solid: { x: s.pos.x, y: s.pos.y, z: s.pos.z, half: s.half } };
  }
  ok(!bad, `${variant}: a full lap clears every building and structure`, bad ? JSON.stringify(bad) : '');
  report(variant, `hit ${hit.points} pts, fell ${(hitY - minY).toFixed(1)} m, landed y ${minY.toFixed(1)}, recovered ${recovered}, clearance ${bad ? 'FAIL' : 'clear'} over ${samples} frames`);
  return { dragon, hit, minY, onTrack };
}

console.log('=== dragons');
const green = testDragon('green', DRAGON_PATH);
const ember = testDragon('ember', EMBER_PATH);
ok(!!green.hit && !!ember.hit, 'both dragons can be struck in the same park session');
ok(DRAGON_PATH.length >= 6 && EMBER_PATH.length >= 6, 'both dragon circuits keep their own paths');

// ---------------------------------------------------------------- fairy flock
console.log('\n=== fairies');
{
  const points = 1200;
  const flock = createFairies(scene, { count: 9, points, lowPower: true });
  ok(flock.fairies.length === 9, 'nine fairies are flying');
  flock.update(DT);
  const target = flock.fairies[0];
  const at = target.mesh.position.clone();
  ragdoll.hold({ x: at.x + 1.6, y: at.y, z: at.z }, 0);
  ragdoll.setDynamic();
  flock.checkHits(ragdoll); // prime
  ragdoll.pushAir(-14, 0, 0);
  let hit = null;
  for (let i = 0; i < 60 && !hit; i += 1) {
    world.step();
    flock.update(DT);
    const hits = flock.checkHits(ragdoll);
    if (hits.length) hit = hits[0];
  }
  ok(!!hit, 'a real ragdoll strike hits a fairy');
  if (hit) {
    ok(hit.points === points, 'fairy hit carries the park award value', `${hit.points}`);
    ok(hit.fairy.state === 'hit', 'fairy reacts instead of flying on');
    ok(Number.isFinite(hit.color), 'fairy hit keeps its colour for the burst');
    const got = scorer.beat({ time: 1, points: hit.points, strength: 0.95 });
    ok(got.points >= points, 'scoring pays the fairy beat', `${got.points}`);
    let minY = Infinity, sawGone = false, respawned = false;
    for (let i = 0; i < 600; i += 1) {
      flock.update(DT);
      minY = Math.min(minY, hit.fairy.mesh.position.y);
      if (hit.fairy.state === 'gone') sawGone = true;
      if (sawGone && hit.fairy.state === 'fly') { respawned = true; break; }
    }
    ok(minY <= 0.45, 'struck fairy falls to the ground', `min y ${minY.toFixed(2)}`);
    ok(sawGone, 'struck fairy poofs out after the fall');
    ok(respawned && hit.fairy.mesh.visible, 'fairy respawns on its lane');
    report('fairy', `hit ${hit.points} pts, fell to y ${minY.toFixed(2)}, respawned ${respawned}, colour #${hit.color.toString(16)}`);
  }

  // clearance of every lane through a full circuit of real updates
  flock.reset();
  let bad = null;
  const frames = Math.round(26 / (1 / 60));
  for (let i = 0; i < frames; i += 1) {
    flock.update(1 / 60);
    for (const f of flock.fairies) {
      if (f.state !== 'fly') continue;
      const q = f.mesh.position;
      const s = solidOverlap(q.x, q.y, q.z, 0.75);
      if (s && !bad) bad = { lane: f.lane.id, q: { x: q.x, y: q.y, z: q.z }, solid: { x: s.pos.x, y: s.pos.y, z: s.pos.z, half: s.half } };
    }
  }
  ok(!bad, 'every fairy lane clears every building and structure', bad ? JSON.stringify(bad) : '');
  report('fairy lanes', bad ? `FAIL ${JSON.stringify(bad)}` : `all ${new Set(flock.fairies.map((f) => f.lane.id)).size} lanes clear over ${frames} frames`);
}

console.log('');
if (failures.length) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: both dragons and the fairies are hittable with a real ragdoll, react, land, score, respawn and clear the park buildings');
