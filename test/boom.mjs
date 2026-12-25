// Headless check: how far an explosive crate throws the ragdoll, and how little it disturbs the field.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { applyBlast } from '../src/blast.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };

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

// Stand the body next to each explosive crate on the deck, blow it up, and watch.
const cases = [
  { id: 'boom1', at: { x: -2.4, y: 1.0, z: -5.6 } },
  { id: 'boom2', at: { x: 7.6, y: 1.0, z: 4.2 } },
  { id: 'boom4', at: { x: 11.3, y: 1.0, z: 5.8 } },
];

for (const c of cases) {
  const { world, events, level, ragdoll } = makeWorld();
  const bomb = level.props.find((p) => p.id === c.id);
  ragdoll.place(c.at, 0);
  ragdoll.setDynamic();
  level.reset();

  // let it drop onto the deck first
  for (let i = 0; i < 1 / h; i++) world.step(events);

  const start = ragdoll.pelvisPos();
  const startCopy = { x: start.x, y: start.y, z: start.z };
  const centre = bomb.body.translation();
  const centreCopy = { x: centre.x, y: centre.y, z: centre.z };

  applyBlast(ragdoll, level.props, bomb, centreCopy, CONFIG.explosion);
  bomb.armed = false;

  // The ragdoll now slides after a blast, so it can knock into props far from the
  // crate. Track every prop the body actually touches: the blast-locality check
  // below is about the shockwave, not about the body coasting into the scenery.
  const ragColliders = new Set(ragdoll.parts.map((p) => p.collider.handle));
  const propColliders = new Map();
  for (const p of level.props) for (const c of p.colliders) propColliders.set(c.handle, p);
  const touchedByBody = new Set();
  // props that bumped each other: a prop thrown by the blast can roll into a
  // second prop and nudge it. That is a real chain, not the shockwave, so it
  // must not count as a crate reaching outside its blast radius.
  const propBumps = new Map();
  const bump = (a, b) => {
    if (!propBumps.has(a)) propBumps.set(a, new Set());
    propBumps.get(a).add(b);
  };

  let peak = 0;
  for (let i = 0; i < 3 / h; i++) {
    ragdoll.clampSpeeds();
    world.step(events);
    events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      if (ragColliders.has(h1) && propColliders.has(h2)) touchedByBody.add(propColliders.get(h2));
      else if (ragColliders.has(h2) && propColliders.has(h1)) touchedByBody.add(propColliders.get(h1));
      const pa = propColliders.get(h1), pb = propColliders.get(h2);
      if (pa && pb && pa !== pb) { bump(pa, pb); bump(pb, pa); }
    });
    ragdoll.clampSpeeds();
    const v = ragdoll.pelvisLinvel();
    peak = Math.max(peak, Math.hypot(v.x, v.y, v.z));
  }

  const end = ragdoll.pelvisPos();
  const thrown = Math.hypot(end.x - startCopy.x, end.y - startCopy.y, end.z - startCopy.z);

  // how far each prop near the blast ends up from where it started
  let worstNear = 0;
  let worstId = '';
  let nearMoved = 0;
  let farMoved = 0;
  // props pushed by another prop that the blast itself moved
  const movedByBlast = new Set();
  for (const p of level.props) {
    if (p === bomb) continue;
    const t = p.body.translation();
    const moved = Math.hypot(t.x - p.home.pos.x, t.y - p.home.pos.y, t.z - p.home.pos.z);
    const d = Math.hypot(p.home.pos.x - centreCopy.x, p.home.pos.y - centreCopy.y, p.home.pos.z - centreCopy.z);
    if (d <= CONFIG.explosion.propRadius && moved > 0.15) movedByBlast.add(p);
  }
  const nudgedByProp = new Set();
  const queue = [...movedByBlast];
  while (queue.length) {
    const p = queue.pop();
    for (const q of propBumps.get(p) || []) {
      if (q === bomb || movedByBlast.has(q) || nudgedByProp.has(q)) continue;
      nudgedByProp.add(q);
      queue.push(q);
    }
  }
  for (const p of level.props) {
    const t = p.body.translation();
    const moved = Math.hypot(t.x - p.home.pos.x, t.y - p.home.pos.y, t.z - p.home.pos.z);
    const d = Math.hypot(p.home.pos.x - centreCopy.x, p.home.pos.y - centreCopy.y, p.home.pos.z - centreCopy.z);
    if (p === bomb) continue;
    if (d <= CONFIG.explosion.propRadius) {
      if (moved > 0.15) nearMoved += 1;
      if (moved > worstNear) {
        worstNear = moved;
        worstId = p.id;
      }
    }
    if (d > CONFIG.explosion.propRadius + 0.6 && moved > 0.4 && !touchedByBody.has(p) && !nudgedByProp.has(p)) farMoved += 1;
  }

  console.log(
    `blast @ ${c.id}: thrown ${thrown.toFixed(1)} m  peak ${peak.toFixed(1)} m/s  ` +
    `nearest prop moved ${(worstNear * 100).toFixed(0)} cm (${worstId || 'none'})  ` +
    `props shoved ${nearMoved}  distant props disturbed ${farMoved}` +
    (nudgedByProp.size ? `  (${nudgedByProp.size} more nudged by a thrown prop)` : '')
  );

  if (thrown < 3) fail(`${c.id} barely moved the body (${thrown.toFixed(1)} m)`);
  if (worstNear < 0.5) fail(`${c.id} did not throw the props beside it (${worstNear.toFixed(2)} m)`);
  if (worstNear > 9) fail(`${c.id} launched a nearby prop off the pier (${worstId} ${worstNear.toFixed(2)} m)`);
  if (farMoved > 0) fail(`${c.id} disturbed ${farMoved} prop(s) outside the blast`);
}

// --- the road-end caches: a way home for a body dragged the whole way down ------
{
  const { world, events, level, ragdoll } = makeWorld();
  // boom10 and boom11 are the two spare charges that moved into the west end's
  // kit; the six below are the caches that wait past the traffic loops.
  const ids = ['boom12', 'boom13', 'boom14', 'boom15', 'boom16', 'boom17'];
  const caches = ids.map((id) => level.props.find((p) => p.id === id)).filter(Boolean);
  console.log(`road-end caches: ${caches.length} crates`);
  if (caches.length !== ids.length) fail(`only ${caches.length} of ${ids.length} road-end crates exist`);

  // each one waits past the point where a traffic route loops, never in its path
  for (const p of caches) {
    const t = p.body.translation();
    if (!(Math.abs(t.x) > 34.2 || Math.abs(t.z) > 46.2)) {
      fail(`${p.id} still sits inside a traffic route at x${t.x.toFixed(1)} z${t.z.toFixed(1)}`);
    }
    if (!p.armed) fail(`${p.id} is not armed`);
  }

  // a blast out there must throw the body back toward the block
  const east = caches.find((p) => p.id === 'boom12');
  const centre = east.body.translation();
  ragdoll.place({ x: centre.x - 1.4, y: 0.9, z: centre.z }, 0);
  ragdoll.setDynamic();
  const start = ragdoll.pelvisPos();
  applyBlast(ragdoll, level.props, east, { x: centre.x, y: centre.y, z: centre.z }, CONFIG.explosion);
  for (let i = 0; i < 2 / h; i++) {
    ragdoll.clampSpeeds();
    world.step(events);
  }
  const end = ragdoll.pelvisPos();
  const dx = end.x - start.x;
  console.log(`blast at the east end: body thrown ${dx.toFixed(1)} m along the street`);
  if (dx > -3) fail(`the east cache does not throw the body back toward the block (${dx.toFixed(1)} m)`);
}

if (failures === 0) console.log('OK: blasts throw the body far and leave the field standing');
else { console.log(`${failures} failure(s)`); process.exitCode = 1; }
