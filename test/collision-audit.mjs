// Collision and clipping audit for both levels, run against the same Rapier
// world the game builds. It reports where the body can get through the world.
//
//   1. floor      - a down-ray on a grid: is there floor under every playable spot?
//   2. boundary   - a low horizontal ray out of each edge: is the perimeter closed?
//   3. solidity   - visible boxes with no collider, and giant invisible slabs
//   4. tunnel     - a body fired at full launch speed at the thinnest colliders
//   5. ragdoll    - real launches into the big structures, with penetration depth
//
// The ragdoll has CCD switched off on purpose (see CONFIG.ragdoll.ccd), so the
// tunnel pass fires its probe with CCD off too: that is the real risk the body
// carries at 46 m/s.

import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, GROUND } from '../src/level.js';
import { createParkLevel, PARK_GROUND } from '../src/park.js';
import { createThemeParkLevel, THEME_GROUND, THEME_HUB, THEME_FENCE_R } from '../src/themepark.js';
import { createRagdoll } from '../src/ragdoll.js';

await RAPIER.init();

const HERO_GROUP = 0x00020005;
const STEP = CONFIG.physics.timestep;
const GRAVITY = CONFIG.physics.gravity;
const FAST = 46;
const PARK = 'park';
const THEME = 'theme';
const findings = [];
const note = (level, kind, text, at = '') => findings.push({ level, kind, text, at });

function makeWorld(kind) {
  const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
  world.timestep = STEP;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const events = new RAPIER.EventQueue(true);
  const level = kind === PARK
    ? createParkLevel(RAPIER, world, { crowdDensity: 1 })
    : kind === THEME
      ? createThemeParkLevel(RAPIER, world)
      : createLevel(RAPIER, world);
  if (level.reset) level.reset();
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  for (let i = 0; i < 2; i += 1) world.step(events); // warm the query pipeline
  const field = kind === PARK ? PARK_GROUND : kind === THEME ? THEME_GROUND : GROUND;
  return { world, events, level, ragdoll, field };
}

const quatOf = (s) => {
  if (s.quat) return s.quat;
  if (s.rotX) return { x: Math.sin(s.rotX / 2), y: 0, z: 0, w: Math.cos(s.rotX / 2) };
  return { x: 0, y: 0, z: 0, w: 1 };
};
const rotate = (q, v) => {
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

// -------------------------------------------------------------------- 1. floor
function groundScan(kind, field) {
  const { world } = makeWorld(kind);
  const holes = [];
  for (let x = field.xMin + 0.5; x <= field.xMax - 0.5; x += 2) {
    for (let z = field.zMin + 0.5; z <= field.zMax - 0.5; z += 2) {
      const hit = world.castRay(new RAPIER.Ray({ x, y: 80, z }, { x: 0, y: -1, z: 0 }), 200, true);
      if (!hit) { holes.push({ x, z, y: null }); continue; }
      const y = 80 - hit.timeOfImpact;
      if (y < -8) holes.push({ x, z, y: +y.toFixed(1) });
    }
  }
  if (holes.length) {
    note(kind, 'floor', `${holes.length} spot(s) have no floor within 8 m`, holes.slice(0, 6).map((h) => `(${h.x},${h.z})`).join(' '));
  }
  return holes;
}

// ----------------------------------------------------------------- 2. boundary
function boundaryGaps(kind, field) {
  const { world } = makeWorld(kind);
  const gaps = [];
  const probe = (x, z, dx, dz) => {
    const hit = world.castRay(new RAPIER.Ray({ x, y: 1.1, z }, { x: dx, y: 0, z: dz }), 4, true);
    if (!hit) gaps.push({ x: +x.toFixed(0), z: +z.toFixed(0), dir: `${dx},${dz}` });
  };
  for (let x = field.xMin + 2; x <= field.xMax - 2; x += 3) {
    probe(x, field.zMin + 2, 0, -1);
    probe(x, field.zMax - 2, 0, 1);
  }
  for (let z = field.zMin + 2; z <= field.zMax - 2; z += 3) {
    probe(field.xMin + 2, z, -1, 0);
    probe(field.xMax - 2, z, 1, 0);
  }
  if (gaps.length) {
    note(kind, 'boundary', `${gaps.length} perimeter probe(s) reach open space`, gaps.slice(0, 6).map((g) => `(${g.x},${g.z})`).join(' '));
  }
  return gaps;
}

/** The theme park is a circle, so the perimeter probes run out along radii. */
function boundaryGapsCircle(kind, hub, radius) {
  const { world } = makeWorld(kind);
  const gaps = [];
  for (let i = 0; i < 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const x = hub.x + dx * (radius - 2);
    const z = hub.z + dz * (radius - 2);
    const hit = world.castRay(new RAPIER.Ray({ x, y: 1.1, z }, { x: dx, y: 0, z: dz }), 4, true);
    if (!hit) gaps.push({ deg: +((i / 48) * 360).toFixed(0), x: +x.toFixed(0), z: +z.toFixed(0) });
  }
  if (gaps.length) {
    note(kind, 'boundary', `${gaps.length} perimeter probe(s) reach open space`, gaps.slice(0, 6).map((g) => `${g.deg}deg`).join(' '));
  }
  return gaps;
}

// ----------------------------------------------------------------- 3. solidity
function solidity(kind, level) {
  const visibleNoCollider = level.statics.filter((s) => s.decor && Math.max(s.half.x, s.half.y, s.half.z) > 0.9);
  const giant = level.statics.filter((s) => s.visual === false && s.half.x > 6 && s.half.y > 6 && s.half.z > 6);
  if (giant.length) {
    note(kind, 'solid', `${giant.length} invisible collider(s) over 12 m across`, giant.map((s) => `(${s.pos.x.toFixed(0)},${s.pos.y.toFixed(0)},${s.pos.z.toFixed(0)})`).join(' '));
  }
  return { visibleNoCollider, giant };
}

// ----------------------------------------------------------------- 4. tunnel
/** Fires a probe through the thinnest axis of a box, from 3 m outside it, with
 *  the same collision group and CCD setting as a ragdoll part. */
function probeThrough(world, s, ccd) {
  const q = quatOf(s);
  const thinnest = ['x', 'y', 'z'].reduce((a, b) => (s.half[a] <= s.half[b] ? a : b));
  if (thinnest === 'y') return false; // floors are hit from above, not swept sideways
  const local = { x: 0, y: 0, z: 0 };
  local[thinnest] = 1;
  const out = rotate(q, local);
  const back = { x: -out.x, y: -out.y, z: -out.z };
  const away = s.half[thinnest] + 3;
  const start = { x: s.pos.x + out.x * away, y: s.pos.y + out.y * away, z: s.pos.z + out.z * away };
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setLinvel(back.x * FAST, back.y * FAST, back.z * FAST)
      .setCcdEnabled(ccd)
      .setGravityScale(0)
  );
  const probe = world.createCollider(RAPIER.ColliderDesc.ball(0.18).setCollisionGroups(HERO_GROUP).setDensity(1), body);
  let touched = false;
  for (let i = 0; i < 40; i += 1) {
    world.timestep = STEP;
    world.step();
    if (!touched) world.contactPairsWith(probe, () => { touched = true; });
  }
  const end = body.translation();
  // how far past the far face it ended, along the probe line
  const rel = { x: end.x - s.pos.x, y: end.y - s.pos.y, z: end.z - s.pos.z };
  const along = rel.x * back.x + rel.y * back.y + rel.z * back.z;
  // ... and whether it stayed in front of the face, or simply skipped around the
  // edge of the box, which is a glancing miss and not a hole in a wall
  const others = ['x', 'y', 'z'].filter((a) => a !== thinnest);
  const drift = others.every((a) => Math.abs(rel[a]) < s.half[a] + 0.3);
  world.removeRigidBody(body);
  // a body that hit the barrier and rolled over the top of it was stopped and
  // turned away; only a barrier it never touched at all has been passed through
  return !touched && along > s.half[thinnest] + 0.35 && drift;
}

function tunnelScan(kind, level) {
  const { world } = makeWorld(kind);
  // Only real barriers: a box that stands at least 1.2 m up out of the deck, so a
  // body thrown at it has to be stopped and cannot simply skip over the top.
  const thin = level.statics
    .filter((s) => !s.decor && Math.min(s.half.x, s.half.y, s.half.z) < 0.2
      && Math.max(s.half.x, s.half.z) > 1.5
      && s.pos.y + s.half.y > 1.2 && s.pos.y - s.half.y < 1.9)
    .slice(0, 260);
  const broken = [];
  for (const s of thin) {
    if (probeThrough(world, s, false)) {
      const axis = ['x', 'y', 'z'].reduce((a, b) => (s.half[a] <= s.half[b] ? a : b));
      broken.push(`(${s.pos.x.toFixed(1)},${s.pos.y.toFixed(1)},${s.pos.z.toFixed(1)}) ${axis} ${(s.half[axis] * 200).toFixed(1)}cm`);
    }
  }
  if (broken.length) {
    note(kind, 'tunnel', `${broken.length}/${thin.length} thin collider(s) let a ${FAST} m/s body through`, broken.slice(0, 6).join(' | '));
  }
  return { thin: thin.length, broken: broken.length };
}

// ---------------------------------------------------------------- 5. ragdoll
function penetrate(world, p) {
  const proj = world.projectPoint(p, true);
  if (!proj || !proj.isInside) return 0;
  const s = proj.point;
  return Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z);
}

function ragdollShot(kind, label, from, dir, speed) {
  const { world, events, ragdoll, field } = makeWorld(kind);
  ragdoll.hold(from, 0);
  ragdoll.launch(dir, speed, 3);
  let worst = 0;
  let lowest = 0;
  let lowestAt = { x: from.x, z: from.z };
  let nan = false;
  for (let i = 0; i < 420; i += 1) {
    ragdoll.snapshot();
    ragdoll.clampSpeeds();
    world.step(events);
    const p = ragdoll.pelvisPos();
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) { nan = true; break; }
    if (p.y < lowest) { lowest = p.y; lowestAt = { x: p.x, z: p.z }; }
    if (p.y < -9) break;
    const depth = penetrate(world, p);
    if (depth > worst) worst = depth;
  }
  // a body that flies clean off the end of the map is allowed to fall away; only
  // a fall that happens over the playfield counts as a hole in the floor
  const insideField = lowestAt.x > field.xMin && lowestAt.x < field.xMax && lowestAt.z > field.zMin && lowestAt.z < field.zMax;
  if (worst > 0.35) note(kind, 'stuck', `${label}: pelvis ${worst.toFixed(2)} m inside solid geometry`, JSON.stringify(from));
  if (insideField && lowest < -8) note(kind, 'fall', `${label}: fell to y ${lowest.toFixed(1)}`, JSON.stringify(from));
  if (nan) note(kind, 'nan', `${label}: ragdoll went non-finite`, JSON.stringify(from));
  return { worst, lowest, nan };
}

const shots = {
  park: [
    ['apron slam', { x: -30, y: 2.2, z: 0 }, { x: 1, y: -0.35, z: 0 }],
    ['wave pool deck', { x: 150, y: 2.4, z: -10 }, { x: 0.4, y: -0.5, z: 1 }],
    ['main pool deck', { x: 10, y: 2.4, z: 12 }, { x: 0.6, y: -0.4, z: 0.4 }],
    ['slide tower', { x: 60, y: 9.0, z: -30 }, { x: 0.3, y: -0.2, z: 1 }],
    ['kiosk wall', { x: 80, y: 2.0, z: 19 }, { x: 1, y: 0, z: -0.2 }],
    ['lazy river', { x: 20, y: 2.4, z: -40 }, { x: 0.2, y: -0.6, z: 0.6 }],
    ['toilet bowl', { x: 150, y: 8.0, z: 20 }, { x: -0.6, y: -0.3, z: -0.4 }],
    ['east fence', { x: 182, y: 2.4, z: 0 }, { x: 1, y: -0.1, z: 0 }],
    ['north edge east', { x: 150, y: 2.4, z: -55 }, { x: 0, y: -0.1, z: -1 }],
    ['south edge east', { x: 150, y: 2.4, z: 55 }, { x: 0, y: -0.1, z: 1 }],
  ],
  street: [
    ['shopfront', { x: 6, y: 2.4, z: -12 }, { x: 0.2, y: -0.2, z: -1 }],
    ['hotel face', { x: 68, y: 2.6, z: -18 }, { x: 0.5, y: 0.1, z: -0.8 }],
    ['hotel roof', { x: 76, y: 32, z: -27 }, { x: 0.1, y: -0.6, z: -0.2 }],
    ['fountain', { x: 61, y: 2.4, z: 0 }, { x: 0.8, y: -0.2, z: 0 }],
    ['shop row north', { x: 30, y: 2.4, z: 10 }, { x: 0.2, y: -0.3, z: 0.8 }],
    ['plaza east', { x: 96, y: 2.4, z: -8 }, { x: 1, y: -0.2, z: 0 }],
  ],
  theme: [
    ['entrance approach', { x: -15, y: 2.4, z: 0 }, { x: 1, y: -0.1, z: 0 }],
    ['castle face', { x: 80, y: 3, z: -20 }, { x: 0, y: 0, z: 1 }],
    ['carousel', { x: 80, y: 3, z: 47 }, { x: 0, y: -0.2, z: -1 }],
    ['teacups', { x: 50, y: 3, z: 32 }, { x: 1, y: -0.2, z: 0 }],
    ['big wheel base', { x: 80, y: 3, z: 94 }, { x: 0, y: -0.1, z: -1 }],
    ['midway row', { x: 138, y: 2.4, z: 18 }, { x: 1, y: -0.2, z: 0 }],
    ['west fence', { x: -32, y: 2.4, z: 0 }, { x: -1, y: -0.1, z: 0 }],
    ['east fence', { x: 192, y: 2.4, z: 0 }, { x: 1, y: -0.1, z: 0 }],
    ['north fence', { x: 80, y: 2.4, z: -112 }, { x: 0, y: -0.1, z: -1 }],
    ['south fence', { x: 80, y: 2.4, z: 112 }, { x: 0, y: -0.1, z: 1 }],
  ],
};

const summary = {};
for (const kind of ['street', PARK, THEME]) {
  const field = kind === PARK ? PARK_GROUND : kind === THEME ? THEME_GROUND : GROUND;
  const scan = makeWorld(kind).level;
  const floorHoles = groundScan(kind, field);
  const gaps = kind === THEME
    ? boundaryGapsCircle(kind, THEME_HUB, THEME_FENCE_R)
    : kind === PARK ? boundaryGaps(kind, field) : [];
  const solid = solidity(kind, scan);
  const tunnel = tunnelScan(kind, scan);
  let worstShot = 0;
  for (const [label, from, dir] of shots[kind]) {
    const r = ragdollShot(kind, label, from, dir, FAST);
    worstShot = Math.max(worstShot, r.worst);
  }
  summary[kind] = {
    floorHoles: floorHoles.length,
    boundaryGaps: gaps.length,
    visibleNoCollider: solid.visibleNoCollider.length,
    thinColliders: tunnel.thin,
    thinBroken: tunnel.broken,
    worstPenetration: +worstShot.toFixed(2),
  };
  console.log(`${kind}: ${JSON.stringify(summary[kind])}`);
  if (solid.visibleNoCollider.length) {
    console.log(`  ${solid.visibleNoCollider.length} visible box(es) drawn with no collider, e.g.`);
    for (const s of solid.visibleNoCollider.slice(0, 6)) {
      console.log(`    (${s.pos.x.toFixed(1)}, ${s.pos.y.toFixed(1)}, ${s.pos.z.toFixed(1)}) ${(s.half.x * 2).toFixed(2)}x${(s.half.y * 2).toFixed(2)}x${(s.half.z * 2).toFixed(2)}`);
    }
  }
}

for (const f of findings) console.log(`  [${f.kind}] ${f.level}: ${f.text} ${f.at}`);
console.log(findings.length ? `AUDIT: ${findings.length} finding(s)` : 'AUDIT: clean');
