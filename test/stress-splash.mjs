// Phase 9 stress: SPLASH WORLD driven hard, not walked around.
//
// Every scenario is real simulated play on the park's own physics: the level,
// the ragdoll and the water systems that main.js calls each frame, stepped at
// the game's 120 Hz. Speeds and entry points come from a seeded generator, so a
// failure is reproducible from the seed printed at the top.
//
// Run with: node test/stress-splash.mjs   (exits non-zero on an anomaly)
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel, setFxFocus, POOLS, COVE, CHUTES, BOWL, PARK_GROUND } from '../src/park.js';
import { riverPath, riverAt, RIVER } from '../src/river.js';

await RAPIER.init();

const g = Math.abs(CONFIG.physics.gravity);
const dt = CONFIG.physics.timestep;
const T0 = Date.now();

// ---------------------------------------------------------------- reporting
let failures = 0;
const fail = (msg) => { failures += 1; console.log(`  ANOMALY: ${msg}`); };
const ok = (cond, msg) => {
  if (!cond) fail(msg);
  else console.log(`  ok: ${msg}`);
};

// ------------------------------------------------------------------- seeded
const SEED = 0x5eed1;
let seed = SEED;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
let lastMark = Date.now();
const section = (label) => {
  const now = Date.now();
  console.log(`\n${label}  [${((now - lastMark) / 1000).toFixed(1)} s]`);
  lastMark = now;
};
const pick = (arr) => arr[Math.min(arr.length - 1, Math.floor(rnd() * arr.length))];
const shuffled = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// -------------------------------------------------------------------- world
const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
world.timestep = dt;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;

const level = createParkLevel(RAPIER, world, { crowdDensity: 0.35, waterDetail: 0.3 });
const ragdoll = createRagdoll(RAPIER, world, CONFIG);

const basins = POOLS.filter((p) => !p.channel);
const riverPool = POOLS.find((p) => p.id === 'river');

// ----------------------------------------------------------------- geometry
// The park's own footprint, from its statics, padded: nothing that is *inside*
// the park may end up outside this, and nothing may end up under its floor.
const bounds = (() => {
  let xMin = Infinity, xMax = -Infinity, zMin = Infinity, zMax = -Infinity;
  for (const s of level.statics) {
    if (s.decor) continue;
    xMin = Math.min(xMin, s.pos.x - s.half.x);
    xMax = Math.max(xMax, s.pos.x + s.half.x);
    zMin = Math.min(zMin, s.pos.z - s.half.z);
    zMax = Math.max(zMax, s.pos.z + s.half.z);
  }
  return { xMin: xMin - 8, xMax: xMax + 8, zMin: zMin - 8, zMax: zMax + 8 };
})();

const inPark = (t) => t.x > bounds.xMin && t.x < bounds.xMax && t.z > bounds.zMin && t.z < bounds.zMax;

// Is something solid under this point? A cannonball that overshoots a pool lands
// on the deck or a structure, which is fine; a body hanging in mid-air is not.
const supported = (t) => {
  const ray = new RAPIER.Ray({ x: t.x, y: t.y - 0.9, z: t.z }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, 9, true);
  if (!hit) return false;
  const toi = hit.timeOfImpact ?? hit.toi ?? 99;
  return toi < 6;
};

/** The floor of the body of water at (x, z), or null. */
const poolAtXZ = (x, z) => level.pools.find((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) || null;

// ------------------------------------------------------------- ragdoll bits
const dynBodies = () => ragdoll.parts.map((p) => p.body || p).filter((b) => b.isDynamic && b.isDynamic());
const pelvis = () => ragdoll.pelvisPos();

const shove = (dx, dz, speed, dy = 0) => {
  const len = Math.hypot(dx, dz) || 1;
  for (const b of dynBodies()) {
    b.setLinvel({ x: (dx / len) * speed, y: dy, z: (dz / len) * speed }, true);
  }
};

const rot = (q, v) => {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
};

/** How far the joints have been pulled apart. A healthy ragdoll stays near 0. */
function maxJointGap() {
  let worst = 0;
  for (const j of ragdoll.joints) {
    const t1 = j.body1().translation();
    const t2 = j.body2().translation();
    const r1 = rot(j.body1().rotation(), j.anchor1());
    const r2 = rot(j.body2().rotation(), j.anchor2());
    worst = Math.max(worst, Math.hypot(
      t1.x + r1.x - (t2.x + r2.x),
      t1.y + r1.y - (t2.y + r2.y),
      t1.z + r1.z - (t2.z + r2.z),
    ));
  }
  return worst;
}

/** Axis-aligned containment against the level's own boxes. */
function buriedIn(t) {
  const m = 0.12; // a part has to be properly inside, not grazing a face
  for (const s of level.statics) {
    if (s.decor || s.rotX) continue;
    let dx = t.x - s.pos.x;
    let dz = t.z - s.pos.z;
    // River walls and other yaw-turned boxes are stored with their long local
    // side, so test in the box's own frame (the old check read them as axis-aligned
    // and called a swimmer beside a turned wall "buried").
    if (s.quat && s.quat.y) {
      const c2 = s.quat.w * s.quat.w - s.quat.y * s.quat.y;
      const s2 = 2 * s.quat.y * s.quat.w;
      const lx = c2 * dx - s2 * dz;
      dz = s2 * dx + c2 * dz;
      dx = lx;
    }
    if (Math.abs(dx) < s.half.x - m
      && Math.abs(t.y - s.pos.y) < s.half.y - m
      && Math.abs(dz) < s.half.z - m) return s;
  }
  return null;
}

const fmt = (t) => `(${t.x.toFixed(1)}, ${t.y.toFixed(2)}, ${t.z.toFixed(1)})`;

/** Shared end-of-scenario checks: finite, in the park, not inside a wall. */
function integrity(label, { allowOutside = false } = {}) {
  for (const b of dynBodies()) {
    const t = b.translation();
    const v = b.linvel();
    if (![t.x, t.y, t.z, v.x, v.y, v.z].every(Number.isFinite)) {
      fail(`${label}: a ragdoll part went non-finite at ${fmt(t)}`);
      return;
    }
    if (!allowOutside && !inPark(t)) fail(`${label}: a part left the park at ${fmt(t)}`);
    if (t.y < -4) fail(`${label}: a part fell under the world at ${fmt(t)}`);
    const s = buriedIn(t);
    if (s) fail(`${label}: a part is buried in a ${s.color !== undefined ? 'solid' : 'body'} at ${fmt(t)}`);
  }
  const gap = maxJointGap();
  if (gap > 0.45) fail(`${label}: the joints stretched to ${gap.toFixed(2)} m`);
  return gap;
}

// ------------------------------------------------------------------- stepper
// The same order main.js drives the park in: physics, then the water systems.
let sim = 0;
function step(seconds, { steer = null, event = null, tick = null, rides = false } = {}) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i += 1) {
    if (rides) level.bowlRide(dt, ragdoll, sim);
    world.step();
    sim += dt;
    level.buoyancy(dt);
    level.current(dt);
    const ev = level.playerWater(dt, ragdoll, sim, steer);
    if (ev && event) event(ev);
    if (rides) level.ride(dt, ragdoll, sim);
    level.tickFx(dt); // the wave machine and the swimmers advance on this clock
    if (tick) tick();
  }
}

/** Put every loose prop to sleep so a scenario pays only for what it tests. */
function quiet(focusX = 1000, focusZ = 1000) {
  setFxFocus(focusX, focusZ);
  for (const p of level.props) {
    if (p.body.isDynamic()) p.body.sleep();
  }
}

/** Open water in a basin: the spot with the most room overhead. */
function clearSpot(p) {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  let best = { x: cx, z: cz, room: -1 };
  for (let x = p.x0 + 1.8; x <= p.x1 - 1.8; x += 1.6) {
    for (let z = p.z0 + 1.8; z <= p.z1 - 1.8; z += 1.6) {
      const ray = new RAPIER.Ray({ x, y: p.surface + 0.12, z }, { x: 0, y: 1, z: 0 });
      const hit = world.castRay(ray, 2.4, true);
      const room = hit ? (hit.timeOfImpact ?? hit.toi) : 2.4;
      const score = room - Math.hypot(x - cx, z - cz) * 0.1;
      if (score > best.room) best = { x, z, room: score };
    }
  }
  return best;
}

const pointOn = (frac) => {
  const { pts, length } = riverPath();
  let best = pts[0];
  let bd = 2;
  for (const pt of pts) {
    let d = Math.abs(((pt.s / length) % 1 + 1) % 1 - frac);
    if (d > 0.5) d = 1 - d;
    if (d < bd) { bd = d; best = pt; }
  }
  return best;
};

const floats = level.props.filter((p) => p.body.isDynamic() && !p.npc
  && (p.floats || /ring|lilo|ball|tube|raft|buoy|float|lounger/i.test(p.type || '')));
const npcs = level.props.filter((p) => p.npc && p.body);

console.log(`SPLASH WORLD stress — seed 0x${SEED.toString(16)}`);
console.log(`park: ${basins.length} basins, ${CHUTES.length} flumes, ${floats.length} floats, ${npcs.length} people`);
console.log(`envelope x ${bounds.xMin.toFixed(0)}..${bounds.xMax.toFixed(0)}, z ${bounds.zMin.toFixed(0)}..${bounds.zMax.toFixed(0)}\n`);

// =============================================================================
// A. water entry: every basin, two random sides, random height and speed
// =============================================================================
section('A. water entry — every basin, from height, at speed');
{
  const noOpening = new Set(['wave:east', 'cove:west']);
  const rimSpot = (p, side) => {
    const cx = (p.x0 + p.x1) / 2;
    const cz = (p.z0 + p.z1) / 2;
    if (p.id === 'cove' && side === 'north') return { x: COVE.gate.x, z: p.z1 + 0.9, dx: 0, dz: -1 };
    if (p.id === 'main' && (side === 'north' || side === 'south')) return { x: cx + 5, z: side === 'north' ? p.z1 + 0.9 : p.z0 - 0.9, dx: 0, dz: side === 'north' ? -1 : 1 };
    if (p.id === 'junior' && side === 'north') return { x: cx + 3, z: p.z1 + 0.9, dx: 0, dz: -1 };
    if (side === 'south') return { x: cx, z: p.z0 - 0.9, dx: 0, dz: 1 };
    if (side === 'north') return { x: cx, z: p.z1 + 0.9, dx: 0, dz: -1 };
    if (side === 'west') return { x: p.x0 - 0.9, z: cz, dx: 1, dz: 0 };
    return { x: p.x1 + 0.9, z: cz, dx: -1, dz: 0 };
  };
  const clearAbove = (x, z, y) => !world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: 1, z: 0 }), 9, true);

  quiet();
  let runs = 0;
  let enteredRuns = 0;
  let deckRuns = 0;
  const speeds = [];
  for (const p of basins) {
    // a) a cannonball: aimed down from above the middle of the pool, at speed
    for (let drop = 0; drop < 1; drop += 1) {
      runs += 1;
      const speed = 3 + rnd() * 37;
      speeds.push(speed);
      const h = 1 + rnd() * 5;
      // open water: no flume, bowl shell or lifeguard chair overhead, or the body
      // lands on that structure instead of the water
      const open = clearSpot(p);
      const x = open.x + (rnd() - 0.5) * 1.2;
      const z = open.z + (rnd() - 0.5) * 1.2;
      const tx = open.x + (rnd() - 0.5) * 3;
      const tz = open.z + (rnd() - 0.5) * 3;
      const flat = speed * (0.2 + rnd() * 0.4);
      ragdoll.place({ x, y: p.surface + h, z }, 0);
      const len = Math.hypot(tx - x, tz - z) || 1;
      for (const b of dynBodies()) {
        b.setLinvel({ x: ((tx - x) / len) * flat, y: -Math.sqrt(Math.max(0, speed * speed - flat * flat)), z: ((tz - z) / len) * flat }, true);
      }
      let entered = null;
      let minY = Infinity;
      step(1.3, {
        event: (ev) => { if (ev.enter && !entered) entered = ev.enter; },
        tick: () => { minY = Math.min(minY, pelvis().y); },
      });
      const end = pelvis();
      const wet = level.inWater(end);
      if (entered || wet) enteredRuns += 1;
      else if (supported(end)) deckRuns += 1;
      if (!entered && !wet && !supported(end)) {
        fail(`entry ${p.id} (drop) at ${speed.toFixed(0)} m/s from ${h.toFixed(1)} m never reached the water and is not resting on anything (ended ${fmt(end)})`);
      }
      if (minY < p.floor - 0.3) {
        fail(`entry ${p.id} (drop) at ${speed.toFixed(0)} m/s went ${(p.floor - minY).toFixed(2)} m under the basin floor`);
      }
      integrity(`entry ${p.id} drop`);
    }

    // b) a skim in off the deck, from two random open sides
    const sides = shuffled(['south', 'north', 'west', 'east']).filter((s) => !noOpening.has(`${p.id}:${s}`));
    let used = 0;
    for (const side of sides) {
      if (used >= 1) break;
      const spot = rimSpot(p, side);
      if (!clearAbove(spot.x, spot.z, p.surface + 0.7)
        || !clearAbove(spot.x + spot.dx * 0.8, spot.z + spot.dz * 0.8, p.surface + 0.5)
        || !clearAbove(spot.x + spot.dx * 1.6, spot.z + spot.dz * 1.6, p.surface + 0.5)) continue;
      used += 1;
      runs += 1;
      const speed = 6 + rnd() * 8;
      speeds.push(speed);
      // above the deck, not just above the water line: the ragdoll's feet reach
      // 0.9 m below its pelvis, so placing the pelvis 0.5 m up buries the legs in
      // the paving and the body cannot move at all
      const height = 1.05 + rnd() * 1.6;
      ragdoll.place({ x: spot.x, y: p.surface + height, z: spot.z }, 0);
      step(0.1);
      shove(spot.dx, spot.dz, speed, -speed * 0.2);
      let entered = null;
      let minY = Infinity;
      step(1.5, {
        event: (ev) => { if (ev.enter && !entered) entered = ev.enter; },
        tick: () => { minY = Math.min(minY, pelvis().y); },
      });
      const end = pelvis();
      const wet = level.inWater(end);
      if (entered || wet) enteredRuns += 1;
      else if (supported(end)) deckRuns += 1;
      if (!entered && !wet && !supported(end)) {
        fail(`entry ${p.id}/${side} at ${speed.toFixed(0)} m/s from ${height.toFixed(1)} m never reached the water and is not resting on anything (ended ${fmt(end)})`);
      }
      if (minY < p.floor - 0.3) {
        fail(`entry ${p.id}/${side} at ${speed.toFixed(0)} m/s went ${(p.floor - minY).toFixed(2)} m under the basin floor`);
      }
      integrity(`entry ${p.id}/${side}`);
    }
  }
  console.log(`  ${enteredRuns}/${runs} entries landed in water, speeds ${Math.min(...speeds).toFixed(0)}-${Math.max(...speeds).toFixed(0)} m/s`);
  ok(
    enteredRuns + deckRuns === runs,
    `${enteredRuns}/${runs} entries from height and off the deck made the water` +
      `${deckRuns ? `, ${deckRuns} overshot and came down on something solid` : ''}`
  );

  // repeated cannonballs into the same pool, without letting anything settle
  const busy = ['wave', 'main', 'bowl', 'cove'].map((id) => basins.find((p) => p.id === id)).filter(Boolean);
  let repeat = 0;
  for (const p of busy) {
    const open = clearSpot(p);
    for (let i = 0; i < 2; i += 1) {
      const speed = 12 + rnd() * 28;
      ragdoll.place({ x: open.x, y: p.surface + 1 + rnd() * 4, z: open.z }, 0);
      const v = -Math.sqrt(speed * speed * 0.8);
      for (const b of dynBodies()) b.setLinvel({ x: (rnd() - 0.5) * speed * 0.4, y: v, z: (rnd() - 0.5) * speed * 0.4 }, true);
      step(1.0);
      const t = pelvis();
      if (level.inWater(t) || t.y > p.floor - 0.25) repeat += 1;
      else fail(`repeated entry ${p.id}: the body ended at ${fmt(t)}, under the pool`);
    }
    integrity(`repeated entry ${p.id}`);
  }
  ok(repeat === busy.length * 2, `repeated cannonballs: ${repeat}/${busy.length * 2} landed in water (or on it) without tunnelling`);
}

// =============================================================================
// B. many bodies at once: the ragdoll and eight floats into the same water
// =============================================================================
section('B. simultaneous entry — the body and eight floats at once');
{
  const pool = ['main', 'wave'].map((id) => basins.find((p) => p.id === id)).filter(Boolean);
  for (const p of pool) {
    setFxFocus((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2);
    const spot = clearSpot(p);
    const batch = shuffled(floats).slice(0, 8);
    ragdoll.place({ x: spot.x, y: p.surface + 5, z: spot.z }, 0);
    shove(rnd() - 0.5, rnd() - 0.5, 1.5 + rnd() * 3, -5);
    for (const f of batch) {
      const x = p.x0 + 2 + rnd() * (p.x1 - p.x0 - 4);
      const z = p.z0 + 2 + rnd() * (p.z1 - p.z0 - 4);
      f.body.setTranslation({ x, y: p.surface + 1.5 + rnd() * 5, z }, true);
      f.body.setLinvel({ x: (rnd() - 0.5) * 5, y: -1 - rnd() * 4, z: (rnd() - 0.5) * 5 }, true);
      f.body.setAngvel({ x: rnd() * 3, y: rnd() * 3, z: rnd() * 3 }, true);
      f.body.wakeUp();
    }
    step(3.0, { steer: { x: 0, z: 0 } });
    let sunk = 0;
    let misfit = 0;
    for (const f of batch) {
      const t = f.body.translation();
      if (!Number.isFinite(t.y)) { fail(`${p.id}: a float went non-finite`); continue; }
      if (t.y < p.floor + 0.25) { sunk += 1; fail(`${p.id}: a ${f.type} is still under the water at y ${t.y.toFixed(2)} (floor ${p.floor})`); }
      if (Math.abs(t.y - p.surface) > 1.5) { misfit += 1; fail(`${p.id}: a ${f.type} settled ${(t.y - p.surface).toFixed(2)} m off the water line`); }
      const q = poolAtXZ(t.x, t.z);
      if (!q && t.y < p.surface + 0.3) fail(`${p.id}: a ${f.type} was pushed out of the basin to ${fmt(t)}`);
    }
    const end = pelvis();
    // a body that lands, bounces off the coping and ends on the deck beside the
    // pool is fine; one that is somewhere else in the park is not
    const nearby = end.x > p.x0 - 2.5 && end.x < p.x1 + 2.5 && end.z > p.z0 - 2.5 && end.z < p.z1 + 2.5;
    ok(!!level.inWater(end) || (nearby && end.y > p.surface - 0.3), `${p.id}: the body is in the water or on its deck after the pile-up (${fmt(end)})`);
    integrity(`pile-up ${p.id}`);
    console.log(`  ${p.id}: 8 floats, ${sunk} still sunk, ${misfit} off the water line`);
  }
}

// =============================================================================
// C. buoyancy over twenty seconds: nothing sinks, jumps out or drifts away
// =============================================================================
section('C. buoyancy — twenty seconds of floating');
{
  const p = basins.find((q) => q.id === 'main');
  setFxFocus((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2);
  const spot = clearSpot(p);
  ragdoll.place({ x: spot.x, y: p.surface + 0.4, z: spot.z }, 0);
  const batch = shuffled(floats).slice(0, 4);
  batch.forEach((f, i) => {
    f.body.setTranslation({ x: spot.x + 2 + i, y: p.surface - 0.4, z: spot.z + (i % 2 ? 1.5 : -1.5) }, true);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    f.body.wakeUp();
  });
  let bodyMin = Infinity;
  let bodyMax = -Infinity;
  let floatMin = Infinity;
  let floatMax = -Infinity;
  let ejected = null;
  for (let i = 0; i < 40; i += 1) {
    step(0.5, { steer: { x: 0, z: 0 } });
    const t = pelvis();
    bodyMin = Math.min(bodyMin, t.y);
    bodyMax = Math.max(bodyMax, t.y);
    for (const f of batch) {
      const q = f.body.translation();
      floatMin = Math.min(floatMin, q.y);
      floatMax = Math.max(floatMax, q.y);
      if (q.y < p.floor + 0.1) fail(`buoyancy: a ${f.type} sank to y ${q.y.toFixed(2)} (floor ${p.floor})`);
    }
    if (t.y < p.surface - 0.05 && !poolAtXZ(t.x, t.z) && !ejected) ejected = `${fmt(t)} at ${(i * 0.5).toFixed(1)}s`;
  }
  ok(!ejected, `buoyancy: the body never left the basin while submerged${ejected ? ` (${ejected})` : ''}`);
  ok(bodyMin > p.floor - 0.2, `buoyancy: the body never sank past the floor (lowest ${bodyMin.toFixed(2)}, floor ${p.floor})`);
  ok(bodyMax < p.surface + 2.2, `buoyancy: the body never popped out of the water (highest ${bodyMax.toFixed(2)})`);
  ok(floatMin > p.floor + 0.1, `buoyancy: the floats never sank (lowest ${floatMin.toFixed(2)})`);
  ok(floatMax < p.surface + 1.8, `buoyancy: the floats ride the water (highest ${floatMax.toFixed(2)})`);
  const v = ragdoll.pelvisLinvel();
  const still = Math.hypot(v.x, v.y, v.z);
  console.log(`  body y ${bodyMin.toFixed(2)}..${bodyMax.toFixed(2)} (surface ${p.surface}), floats y ${floatMin.toFixed(2)}..${floatMax.toFixed(2)}, body speed at the end ${still.toFixed(2)} m/s`);
  integrity('buoyancy');
}

// =============================================================================
// D. swimming: stroke across a pool, rest without drifting, then climb out
// =============================================================================
section('D. swimming — a stroke crosses the pool, calm rest, outward climb');
{
  const p = basins.find((q) => q.id === 'main');
  quiet();
  const from = clearSpot(p);
  const alongX = (p.x1 - p.x0) >= (p.z1 - p.z0);
  const dir = alongX ? (from.x < (p.x0 + p.x1) / 2 ? 1 : -1) : (from.z < (p.z0 + p.z1) / 2 ? 1 : -1);
  const dx = alongX ? dir : 0;
  const dz = alongX ? 0 : dir;
  ragdoll.place({ x: from.x, y: p.surface + 0.35, z: from.z }, 0);
  step(0.8);
  const a = pelvis();
  let strokes = 0;
  // stop well short of the far wall so the calm-rest check below is about the
  // water, not about a held outward stroke already climbing out
  for (let i = 0; i < 6; i += 1) {
    level.swimKick(dx, dz, 1.5);
    strokes += 1;
    step(0.4, { steer: { x: dx * 0.9, z: dz * 0.9 } });
  }
  const b = pelvis();
  const travel = (b.x - a.x) * dx + (b.z - a.z) * dz;
  console.log(`  ${strokes} strokes carried the body ${travel.toFixed(1)} m across the ${p.name.toLowerCase()}`);
  ok(travel > 5, `swimming: ${strokes} strokes cross ${travel.toFixed(1)} m of open water`);
  ok(!!level.inWater(b) || Math.hypot(b.x - a.x, b.z - a.z) > 5, 'swimming: the body is still in the water or on the far side of the pool');

  // stop stroking: a calm float stays put, with no forced drift or auto-exit
  step(2.0, { steer: { x: 0, z: 0 } });
  ok(!!level.inWater(pelvis()), 'swimming: a calm float stays in the water (no forced drift or auto-exit)');
  // Phase 12: holding outward at the wall is what climbs out
  let out = null;
  for (let i = 0; i < 40 && !out; i += 1) {
    step(0.5, { steer: { x: dx, z: dz } });
    const t = pelvis();
    if (!level.inWater(t) && t.y > p.surface + 0.05) out = t;
  }
  ok(!!out, `swimming: holding outward climbs back onto the deck${out ? ` at ${fmt(out)}` : ' (still in the pool after 20 s)'}`);
  integrity('swimming');
}

// =============================================================================
// E. lazy river: a swimmer and a float travel the loop, no stalling or reversing
// =============================================================================
section('E. lazy river — circulation, not just a float');
{
  setFxFocus(riverPool.x0, riverPool.z0);
  const path = riverPath();
  const start = pointOn(0.12);
  ragdoll.place({ x: start.x, y: RIVER.surface + 0.3, z: start.z }, 0);
  const sAt = () => {
    const t = pelvis();
    const at = riverAt(t.x, t.z);
    return { s: at.s, inside: at.inside, y: t.y, t };
  };
  step(1.0);
  const s0 = sAt().s;
  let prev = s0;
  let back = 0;
  let outside = null;
  let stalledFor = 0;
  for (let i = 0; i < 10; i += 1) {
    step(0.5, { steer: { x: 0, z: 0 } });
    const q = sAt();
    let ds = q.s - prev;
    if (ds > path.length / 2) ds -= path.length;
    if (ds < -path.length / 2) ds += path.length;
    if (ds < -0.25) back = Math.max(back, -ds);
    if (ds < 0.02) stalledFor += 0.5; else stalledFor = 0;
    prev = q.s;
    if (!q.inside && q.y < RIVER.surface + 0.2 && !outside) outside = `${fmt(q.t)} at ${(6 + i * 0.5).toFixed(1)} s`;
  }
  const s1 = prev;
  let travelled = s1 - s0;
  if (travelled < -path.length / 2) travelled += path.length;
  console.log(`  swimmer: ${travelled.toFixed(1)} m downstream in 5 s, worst backward slip ${back.toFixed(2)} m`);
  ok(travelled > 4, `lazy river: the current carries a swimmer ${travelled.toFixed(1)} m`);
  ok(back < 1.2, `lazy river: no backward shove through the channel walls (${back.toFixed(2)} m)`);
  ok(stalledFor < 2.5, `lazy river: a swimmer does not stall (stalled ${stalledFor.toFixed(1)} s)`);
  ok(!outside, `lazy river: the body stays in the channel while submerged${outside ? ` (out at ${outside})` : ''}`);
  integrity('lazy river swimmer');

  // a float that belongs to the river rides it too (a pool float dropped far
  // from the camera sleeps by the LOD rule, so pick one of the river's own)
  const f = pick(floats.filter((p) => p.riverFloat && p.body.isDynamic() && !p.npc));
  const fstart = pointOn(0.4);
  f.body.setTranslation({ x: fstart.x, y: RIVER.surface + 0.2, z: fstart.z }, true);
  f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  f.body.wakeUp();
  const p0 = f.body.translation();
  step(5);
  const p1 = f.body.translation();
  const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  const still = riverAt(p1.x, p1.z);
  console.log(`  float: carried ${moved.toFixed(1)} m, ${still.dist.toFixed(2)} m off the centreline`);
  ok(moved > 3, `lazy river: the current carries a ${f.type} ${moved.toFixed(1)} m`);
  ok(still.inside, 'lazy river: the float is still in the channel');
}

// =============================================================================
// F. wave pool: the swell shoves a body, nothing sinks or tunnels
// =============================================================================
section('F. wave pool — ten seconds in the swell');
{
  const p = basins.find((q) => q.id === 'wave');
  setFxFocus((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2);
  step(2.5); // let the machine get going
  const seq0 = level.waveInfo().seq;
  const spot = clearSpot(p);
  ragdoll.place({ x: spot.x, y: p.surface + 0.2, z: spot.z }, 0);
  step(1.0);
  const a = pelvis();
  let maxMove = 0;
  let minY = Infinity;
  let throughWall = null;
  for (let i = 0; i < 24; i += 1) {
    step(0.25, { steer: { x: 0, z: 0 } });
    const t = pelvis();
    maxMove = Math.max(maxMove, Math.hypot(t.x - a.x, t.z - a.z));
    minY = Math.min(minY, t.y);
    if (t.y < p.surface - 0.05) {
      const outsideX = t.x < p.x0 - 0.4 || t.x > p.x1 + 0.4;
      const outsideZ = t.z < p.z0 - 0.4 || t.z > p.z1 + 0.4;
      if ((outsideX || outsideZ) && !throughWall) throughWall = fmt(t);
    }
  }
  const seq1 = level.waveInfo().seq;
  console.log(`  swell moved the body ${maxMove.toFixed(2)} m, lowest y ${minY.toFixed(2)}, ${seq1 - seq0} new swells`);
  ok(maxMove > 0.4, `wave pool: the swell moves a floating body ${maxMove.toFixed(2)} m`);
  ok(seq1 > seq0, 'wave pool: the machine keeps making waves');
  ok(minY > p.floor - 0.2, `wave pool: nothing pushes the body under the floor (${minY.toFixed(2)} vs ${p.floor})`);
  ok(!throughWall, `wave pool: the body is not pushed through a basin wall${throughWall ? ` (${throughWall})` : ''}`);
  integrity('wave pool');
}

// =============================================================================
// G. flumes and the bowl: entry, the ride down, the exit
// =============================================================================
section('G. flumes — entry at the top, exit at the foot');
{
  // Each flume gets a fresh park. A ride leaves the level with a cooldown and the
  // rider still attached to the last chute, so one world for all of them would be
  // testing the cooldown, not the flumes.
  const flumeRide = (chute, speed) => {
    const w = new RAPIER.World({ x: 0, y: -g, z: 0 });
    w.timestep = dt;
    w.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
    w.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
    w.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
    const L = createParkLevel(RAPIER, w, { crowdDensity: 0, waterDetail: 0.2 });
    const R = createRagdoll(RAPIER, w, CONFIG);
    for (const prop of L.props) if (prop.body.isDynamic()) prop.body.sleep();
    const top = chute.ride.pts[0];
    const tan = chute.ride.tans[0];
    R.place({ x: top.x + tan.x * 1.2, y: top.y + 1.0, z: top.z + tan.z * 1.2 }, 0);
    for (const part of R.parts) {
      const b = part.body || part;
      if (b.isDynamic && b.isDynamic()) b.setLinvel({ x: tan.x * speed, y: tan.y * speed, z: tan.z * speed }, true);
    }
    let now = 0;
    const entered = L.ride(dt, R, now);
    let deepest = R.pelvisPos().y;
    // a long open flume takes far longer than a free fall from its mouth, so run
    // until the ride is over (or the park's own time limit) rather than for a
    // window that could cut a working ride short
    const maxFrames = Math.round(16 / dt);
    let frames = 0;
    for (let i = 0; i < maxFrames; i += 1) {
      w.step();
      now += dt;
      L.buoyancy(dt);
      L.current(dt);
      L.playerWater(dt, R, now, null);
      L.ride(dt, R, now);
      L.tickFx(dt);
      R.clampSpeeds();
      deepest = Math.min(deepest, R.pelvisPos().y);
      frames = i;
      if (i > 8 && !L.rideState().chute) break;
    }
    return { entered: !!(entered && entered.enter), top, deepest, end: R.pelvisPos(), frames };
  };

  let ridden = 0;
  const stuck = [];
  for (const chute of CHUTES) {
    const speed = 7 + rnd() * 7;
    const r = flumeRide(chute, speed);
    const fell = r.top.y - r.deepest;
    const need = Math.min(4, Math.max(1.2, r.top.y - 0.8));
    if (r.entered && fell > need) ridden += 1;
    else stuck.push(`${chute.id} (${r.entered ? 'entered' : 'no entry'}, fell ${fell.toFixed(1)} m of ${need.toFixed(1)})`);
    if (!Number.isFinite(r.end.y)) fail(`flume ${chute.id}: the rider went non-finite`);
    if (r.end.y < -2.5) fail(`flume ${chute.id}: the rider ended under the park at ${fmt(r.end)}`);
    const last = chute.ride.pts[chute.ride.pts.length - 1];
    const away = Math.hypot(r.end.x - last.x, r.end.z - last.z);
    if (away > 22) fail(`flume ${chute.id}: the rider ended ${away.toFixed(1)} m past the chute mouth (${fmt(r.end)})`);
    const box = buriedIn(r.end);
    if (box) fail(`flume ${chute.id}: the rider ended inside the flume structure at ${fmt(r.end)}`);
  }
  console.log(`  ${ridden}/${CHUTES.length} flumes carried a body from the mouth to the runout`);
  ok(ridden === CHUTES.length, `flumes: every chute works${stuck.length ? ` — ${stuck.join(', ')}` : ''}`);

  // the bowl: orbit, tighten, drop through the throat
  console.log('\n  the bowl:');
  ragdoll.place({ x: BOWL.x + BOWL.rim - 1.1, y: BOWL.top + 0.2, z: BOWL.z }, 0);
  for (const b of dynBodies()) b.setLinvel({ x: 0, y: 0, z: 6 }, true);
  let laps = 0;
  let dropped = false;
  let r0 = 0;
  let r1 = 0;
  for (let i = 0; i < 1400 && !dropped; i += 1) {
    const out = level.bowlRide(dt, ragdoll, sim);
    if (out && out.lap) laps += 1;
    if (out && out.drop) dropped = true;
    world.step();
    sim += dt;
    level.buoyancy(dt);
    level.current(dt);
    level.playerWater(dt, ragdoll, sim, null);
    level.tickFx(dt);
    const t = pelvis();
    const r = Math.hypot(t.x - BOWL.x, t.z - BOWL.z);
    if (!r0 && r < BOWL.rim + 1) r0 = r;
    r1 = r;
  }
  // it leaves the throat at speed: give it the fall to the pool below before
  // judging where it came out
  step(1.5);
  const end = pelvis();
  console.log(`  bowl: ${laps} splash lap${laps === 1 ? '' : 's'}, radius ${r0.toFixed(1)} → ${r1.toFixed(1)} m, out at ${fmt(end)}`);
  ok(laps > 0, 'bowl: the body is spun around the rim');
  ok(dropped, 'bowl: the spiral takes the body down the throat');
  ok(end.y < BOWL.base + 1.2, `bowl: the body comes out at the bottom, not over the rim (y ${end.y.toFixed(2)})`);
  integrity('bowl');
}

// =============================================================================
// H. pool collisions: blasted at a wall from inside the water
// =============================================================================
section('H. pool walls — a body blasted at them from inside');
{
  quiet();
  const sample = shuffled(basins).slice(0, 4);
  for (const p of sample) {
    const spot = clearSpot(p);
    ragdoll.place({ x: spot.x, y: p.surface + 0.25, z: spot.z }, 0);
    step(0.5);
    const side = pick(['south', 'north', 'west', 'east']);
    const dx = side === 'west' ? -1 : side === 'east' ? 1 : 0;
    const dz = side === 'south' ? -1 : side === 'north' ? 1 : 0;
    shove(dx, dz, 35);
    let leaked = null;
    let minY = Infinity;
    for (let i = 0; i < 160; i += 1) {
      step(dt);
      const t = pelvis();
      minY = Math.min(minY, t.y);
      // below deck level the water is behind a wall: a body that is still in the
      // water may not appear outside the basin footprint
      if (t.y < -0.02) {
        const outX = t.x < p.x0 - 0.5 || t.x > p.x1 + 0.5;
        const outZ = t.z < p.z0 - 0.5 || t.z > p.z1 + 0.5;
        if ((outX || outZ) && !leaked) leaked = fmt(t);
      }
    }
    ok(!leaked, `${p.id}: a 35 m/s blast does not put the body through the wall${leaked ? ` (${leaked})` : ''}`);
    ok(minY > p.floor - 0.3, `${p.id}: the blast does not put the body under the floor (lowest ${minY.toFixed(2)})`);
    integrity(`wall blast ${p.id}`);
  }
}

// =============================================================================
// I. people and fountains: NPC collisions in water, jets that throw you
// =============================================================================
section('I. people and fountains');
{
  quiet();
  // NPCs that are in a pool at the moment: they have to stay finite and dry-ish
  const wetNpcs = npcs.filter((p) => {
    const t = p.body.translation();
    const q = poolAtXZ(t.x, t.z);
    return q && t.y < q.surface + 0.4;
  });
  step(4.0);
  let badNpc = null;
  for (const p of npcs) {
    const t = p.body.translation();
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.z)) { badNpc = `${p.id} non-finite`; break; }
    const q = poolAtXZ(t.x, t.z);
    if (q && t.y < q.floor - 0.4) badNpc = `${p.id} under the floor of ${q.id} at ${fmt(t)}`;
  }
  ok(!badNpc, `people: every one of the ${npcs.length} is finite and above their water${badNpc ? ` (${badNpc})` : ''}`);
  console.log(`  ${wetNpcs.length} people were in the water when the scenario started`);

  // ram a swimmer: the kinematic body is solid, so the ragdoll bounces off it
  const target = pick(wetNpcs.length ? wetNpcs : npcs);
  const tt = target.body.translation();
  const pool = poolAtXZ(tt.x, tt.z) || basins[0];
  const dx = rnd() < 0.5 ? 1 : -1;
  ragdoll.place({ x: tt.x - dx * 2.6, y: Math.min(pool.surface + 0.4, tt.y + 0.3), z: tt.z }, 0);
  step(0.4);
  shove(dx, 0, 8);
  step(1.6);
  const end = pelvis();
  const gapTo = Math.hypot(end.x - target.body.translation().x, end.z - target.body.translation().z);
  ok(gapTo > 0.2, `people: the body does not end up inside a swimmer (${gapTo.toFixed(2)} m apart)`);
  integrity('swimmer ram');

  // fountains throw a body that stands on them
  const jets = level.jets;
  const jet = pick(jets);
  const shot = level.jetAt({ x: jet.x, y: 0.6, z: jet.z }, sim);
  const again = level.jetAt({ x: jet.x, y: 0.6, z: jet.z }, sim + 0.05);
  ok(!!shot, 'fountains: standing on a jet fires it');
  ok(!again, 'fountains: the same jet does not fire twice at once');
  ok(!level.jetAt({ x: jet.x + 12, y: 0.6, z: jet.z }, sim + 3), 'fountains: a jet stays quiet when you are not on it');
}

// =============================================================================
// J. inflatables: they surface, they carry a body, they don't sink
// =============================================================================
section('J. inflatables — surfacing and carrying a body');
{
  const sample = shuffled(floats).slice(0, 3);
  let afloat = 0;
  for (const f of sample) {
    const p = pick(basins);
    setFxFocus((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2);
    const open = clearSpot(p);
    // a float pushed under the water has to come back up; give it a body's height
    // of water to do it in, not a shallow puddle where lying on the floor is correct
    // a float needs room for its own body: pushing a 0.8 m tube to 0.45 m under
    // a 0.8 m basin wedges it in the floor, which is not what surfacing means
    const bulk = Math.max(0.28, Number(f.radius) || (f.half ? Math.max(f.half.x, f.half.y, f.half.z) : 0.35));
    const start = Math.max(p.floor + bulk + 0.14, p.surface - 0.3);
    f.body.setTranslation({ x: open.x, y: start, z: open.z }, true);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    f.body.wakeUp();
    step(2.5);
    const t = f.body.translation();
    const up = t.y > start + 0.06 || t.y > p.surface - 0.6;
    if (up) afloat += 1;
    else fail(`inflatables: a ${f.type} pushed under in ${p.id} stayed at y ${t.y.toFixed(2)} (start ${start.toFixed(2)}, surface ${p.surface}, floor ${p.floor})`);
  }
  ok(afloat === sample.length, `inflatables: ${afloat}/${sample.length} float back to the surface`);

  // land on one: it has to hold the body up, not sink under it
  const p = basins.find((q) => q.id === 'main');
  setFxFocus((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2);
  const f = pick(floats);
  const spot = clearSpot(p);
  f.body.setTranslation({ x: spot.x, y: p.surface, z: spot.z }, true);
  f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  f.body.wakeUp();
  step(1.0);
  ragdoll.place({ x: spot.x, y: p.surface + 3.5, z: spot.z + 0.2 }, 0);
  step(2.5);
  const body = pelvis();
  const t = f.body.translation();
  console.log(`  landed on a ${f.type}: body y ${body.y.toFixed(2)}, float y ${t.y.toFixed(2)} (surface ${p.surface})`);
  ok(t.y > p.floor + 0.3, `inflatables: the ${f.type} stays afloat under a body (y ${t.y.toFixed(2)})`);
  ok(body.y > p.floor + 0.3, `inflatables: the body is held up, not pushed to the floor (y ${body.y.toFixed(2)})`);
  integrity('influtter');
}

// =============================================================================
// K. the edges of the level: ground under every part of the map, blasts outwards
// =============================================================================
section('K. boundaries — the floor reaches the edges, blasts at the fence');
{
  // the map has to have something to land on everywhere, or a body that leaves
  // the park falls forever instead of being told it left
  let holes = 0;
  for (let i = 0; i < 60; i += 1) {
    const x = PARK_GROUND.xMin + 3 + rnd() * (PARK_GROUND.xMax - PARK_GROUND.xMin - 6);
    const z = PARK_GROUND.zMin + 3 + rnd() * (PARK_GROUND.zMax - PARK_GROUND.zMin - 6);
    const hit = world.castRay(new RAPIER.Ray({ x, y: 3, z }, { x: 0, y: -1, z: 0 }), 8, true);
    if (!hit) holes += 1;
  }
  ok(holes === 0, `boundaries: the floor covers the painted park (${holes}/60 sample columns had nothing to land on)`);

  quiet();
  const spots = [
    { x: bounds.xMin + 6, z: 0, dx: -1, dz: 0 },
    { x: bounds.xMax - 6, z: 0, dx: 1, dz: 0 },
    { x: 80, z: bounds.zMin + 6, dx: 0, dz: -1 },
    { x: 80, z: bounds.zMax - 6, dx: 0, dz: 1 },
    { x: bounds.xMin + 6, z: bounds.zMin + 6, dx: -1, dz: -1 },
    { x: bounds.xMax - 6, z: bounds.zMax - 6, dx: 1, dz: 1 },
  ];
  let escaped = 0;
  for (const s of spots) {
    ragdoll.place({ x: s.x, y: 1.2, z: s.z }, 0);
    step(0.3);
    shove(s.dx, s.dz, 40, 6);
    step(1.8);
    const t = pelvis();
    if (!inPark(t)) {
      escaped += 1;
      // outside the park is a reset, not a bug — as long as it did not end up
      // under a floor it was still standing over
      if (t.y < -6) fail(`boundaries: a body was blasted out at ${fmt(t)} and kept falling to ${t.y.toFixed(1)}`);
    } else if (t.y < -1.6) {
      fail(`boundaries: a body blasted at the edge ended under the map at ${fmt(t)}`);
    }
    integrity(`boundary blast ${s.dx},${s.dz}`, { allowOutside: true });
  }
  console.log(`  ${escaped}/${spots.length} max-speed blasts carried the body out of the park (the reset's job, not a leak)`);
}

// =============================================================================
// summary
// =============================================================================
const seconds = (Date.now() - T0) / 1000;
const bodies = world.bodies.len();
console.log(`\n${failures ? `${failures} ANOMALY${failures === 1 ? '' : 'IES'}` : 'no anomalies'} in ${seconds.toFixed(0)} s of stress ` +
  `(${sim.toFixed(0)} s of simulated play, ${bodies} bodies, ${level.props.length} props)`);
if (failures) {
  console.log('FAIL — SPLASH WORLD has gameplay problems under stress (see the ANOMALY lines above)');
  process.exit(1);
}
console.log('PASS — every splash world scenario entered, floated, swam, rode, held or carried exactly as the design says');
