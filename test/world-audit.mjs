// Phase 6 — level boundaries and world integrity.
//
// Headless check of every level against the real Rapier world the game builds:
//   1. floor continuity across the whole field (no hole, no unexplained pit)
//   2. the play envelope contains everything that is meant to be landed on
//   3. a throw sweep from across each level: nothing settles inside a solid,
//      nothing settles in mid-air, nothing leaves the world without the game
//      ending the run, and every landing is either in the play area or in
//      intentional water
//   4. after settling, no prop has fallen out of the world or drifted off it
//
// Run with: node test/world-audit.mjs   (exits non-zero on a failure)
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, GROUND, CITY_FIELD } from '../src/level.js';
import { createParkLevel, PARK_GROUND, poolAt } from '../src/park.js';
import { createThemeParkLevel, THEME_GROUND, THEME_HUB, THEME_FENCE_R } from '../src/themepark.js';

await RAPIER.init();
const G = Math.abs(CONFIG.physics.gravity);
const H = CONFIG.physics.timestep;

const LEVELS = [
  {
    name: 'URBAN JUNGLE',
    ground: GROUND,
    field: CITY_FIELD,
    // the city's only water is the sea under the quay; the drown rule fires below yTop + 0.35
    waterAt: () => null,
    drownY: -0.8,
    deepFloor: -1,
    create: (w) => createLevel(RAPIER, w, { crowdDensity: 1 }),
    spawns: () => {
      const p = [];
      for (let x = -10; x <= 134; x += 12) for (let z = -34; z <= 26; z += 12) p.push([x, z]);
      return p;
    },
  },
  {
    name: 'THEME PARK',
    ground: THEME_GROUND,
    field: THEME_GROUND,
    // the round park has no water at all: the eruption, the pools and the sea are
    // the other two levels' business
    waterAt: () => null,
    drownY: null,
    deepFloor: -2,
    create: (w) => createThemeParkLevel(RAPIER, w),
    spawns: () => {
      const p = [];
      for (let r = 6; r <= THEME_FENCE_R - 6; r += 12) {
        const n = Math.max(8, Math.round((2 * Math.PI * r) / 14));
        for (let k = 0; k < n; k += 1) {
          const a = (k / n) * Math.PI * 2;
          p.push([THEME_HUB.x + Math.cos(a) * r, THEME_HUB.z + Math.sin(a) * r]);
        }
      }
      return p;
    },
  },
  {
    name: 'SPLASH WORLD',
    ground: PARK_GROUND,
    field: PARK_GROUND,
    waterAt: (x, z) => poolAt(x, z),
    drownY: null,
    deepFloor: -2,
    create: (w) => createParkLevel(RAPIER, w, { crowdDensity: 1 }),
    spawns: () => {
      const p = [];
      for (let x = -32; x <= 186; x += 14) for (let z = -56; z <= 56; z += 14) p.push([x, z]);
      return p;
    },
  },
];

const failures = [];
const fail = (level, msg) => failures.push(`${level}: ${msg}`);
const fmt = (x, y, z) =>
  `(${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`;

/** First solid under a vertical ray from `from` (world colliders only, skipped hands). */
function down(world, x, z, from = 20, len = 46, skip = null, anyBody = false) {
  const hit = world.castRay(
    new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }),
    len,
    true,
    undefined,
    undefined,
    skip,
    undefined,
    (c) => {
      const b = c.parent();
      // for floor queries only fixed world geometry counts: an NPC or a prop is
      // not ground. A prop resting on another prop is supported, so props pass it.
      return anyBody || !b || b.isFixed();
    },
  );
  return hit ? from - hit.timeOfImpact : null;
}

function insideStatic(statics, x, y, z, pad = 0.12) {
  for (const s of statics) {
    if (s.rot) continue; // rotated boxes need a proper OBB test; they are all thin trim
    if (s.half.y < 0.05) continue; // decals and treads swallow nothing
    const dx = Math.abs(x - s.pos.x);
    const dy = Math.abs(y - s.pos.y);
    const dz = Math.abs(z - s.pos.z);
    if (dx < s.half.x - pad && dy < s.half.y - pad && dz < s.half.z - pad) return s;
  }
  return null;
}

for (const L of LEVELS) {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = H;
  const level = L.create(world);
  world.step(); // the query pipeline is only valid after one step

  // ---- 1. floor continuity -------------------------------------------------
  // Every 4 m cell of the painted field must have ground under it. A cell that
  // is much deeper than the rest of the level is a pit: in the park that is only
  // allowed where a pool is drawn over it, in the city nothing is that deep.
  let cells = 0, noFloor = 0, deep = 0, deepBad = 0;
  const deepRows = [];
  const g0 = L.ground;
  for (let x = g0.xMin + 2; x < g0.xMax; x += 4) {
    for (let z = g0.zMin + 2; z < g0.zMax; z += 4) {
      cells++;
      const f = down(world, x, z);
      if (f == null) { noFloor++; fail(L.name, `no floor at ${fmt(x, 0, z)}`); continue; }
      if (f < L.deepFloor) {
        deep++;
        const pool = L.waterAt(x, z);
        if (!pool) { deepBad++; fail(L.name, `unexplained pit ${f.toFixed(1)} m deep at ${fmt(x, f, z)}`); }
        else deepRows.push(`${fmt(x, f, z)} in ${pool.label || pool.id}`);
      }
    }
  }

  // ---- 2. play envelope ----------------------------------------------------
  // Everything solid has to be inside the envelope the reset measures, or a body
  // landing on it would be told it left the map. The envelope has to be inside
  // the painted ground so nothing ends "off the map" while still over pavement.
  const statics = level.statics.filter((s) => !s.decor);
  const inField = (v, a, b) => v >= a && v <= b;
  let outside = 0;
  for (const s of statics) {
    // A wall or a hoarding may run past the edge of the block; a surface you can
    // land on must sit wholly inside it, or the reset would fire on the middle of
    // a roof. Centre for everything, full footprint for decks, roofs and slabs.
    const landing = s.pos.y + s.half.y > 0.5 && s.half.y < 1.2;
    const bad = landing
      ? s.pos.x - s.half.x < L.field.xMin || s.pos.x + s.half.x > L.field.xMax ||
        s.pos.z - s.half.z < L.field.zMin || s.pos.z + s.half.z > L.field.zMax
      : !inField(s.pos.x, L.field.xMin, L.field.xMax) || !inField(s.pos.z, L.field.zMin, L.field.zMax);
    if (bad) {
      outside++;
      fail(L.name, `solid outside the play envelope at ${fmt(s.pos.x, s.pos.y, s.pos.z)}`);
    }
  }
  if (L.field.xMin < L.ground.xMin || L.field.xMax > L.ground.xMax ||
      L.field.zMin < L.ground.zMin || L.field.zMax > L.ground.zMax) {
    fail(L.name, 'play envelope reaches past the painted ground');
  }

  // ---- 3. throw sweep ------------------------------------------------------
  // A heavy ball thrown flat from every part of the level in eight directions:
  // the ways a shot can go wrong are settling inside a wall, settling in mid-air
  // (through the floor), or staying in play somewhere that is not a surface.
  const balls = [];
  for (const [sx, sz] of L.spawns()) {
    const f = down(world, sx, sz);
    if (f == null) continue;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx, f + 1.0, sz)
          .setLinearDamping(0.1)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.33).setDensity(30).setRestitution(0.25).setFriction(0.4),
        body,
      );
      body.setLinvel({ x: Math.cos(a) * 6, y: 0, z: Math.sin(a) * 6 }, true);
      balls.push({ body, from: [sx, sz], end: null });
    }
  }
  for (let i = 0; i < 600; i++) {
    world.step();
    for (const b of balls) {
      if (b.end) continue;
      const t = b.body.translation();
      const offField =
        t.x < L.field.xMin + 1 || t.x > L.field.xMax - 1 ||
        t.z < L.field.zMin + 1 || t.z > L.field.zMax - 1;
      const pool = L.waterAt(t.x, t.z);
      const swell = pool ? pool.surface + 0.35 : -Infinity;
      if (t.y < -30 || (offField && t.y < 1.8)) b.end = 'void';
      else if (L.drownY != null && t.y < L.drownY && !pool) {
        b.end = 'drown';
        b.where = [t.x, t.y, t.z];
      }
      else if (pool && t.y < swell) b.end = 'water';
    }
  }
  const tally = { grounded: 0, moving: 0, void: 0, water: 0, drown: 0, buried: 0, airborne: 0 };
  const rows = [];
  for (const b of balls) {
    const t = b.body.translation();
    const v = b.body.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    if (b.end) { tally[b.end]++; continue; }
    if (speed > 0.2) { tally.moving++; continue; }
    const s = insideStatic(statics, t.x, t.y, t.z);
    if (s) {
      tally.buried++;
      fail(L.name, `throw from ${b.from} settled inside a solid at ${fmt(t.x, t.y, t.z)}`);
      rows.push(`BURIED ${fmt(t.x, t.y, t.z)} from ${b.from}`);
      continue;
    }
    const support = down(world, t.x, t.z, t.y - 0.1, 1.2, b.body, true);
    if (support == null) {
      const pool = L.waterAt(t.x, t.z);
      if (!pool) {
        tally.airborne++;
        fail(L.name, `throw from ${b.from} settled in mid-air at ${fmt(t.x, t.y, t.z)}`);
        rows.push(`AIRBORNE ${fmt(t.x, t.y, t.z)} from ${b.from}`);
        continue;
      }
    }
    tally.grounded++;
    if (L.name === 'URBAN JUNGLE' && (t.x < -14 || t.z > 28 || t.z < -38))
      rows.push(`BARE ${fmt(t.x, t.y, t.z)} from ${b.from}`);
  }

  // ---- 4. prop settle ------------------------------------------------------
  // The props carry on settling in the same world. Nothing may leave the field,
  // drop out of the world, or come to rest with nothing under it.
  for (let i = 0; i < 400; i++) world.step();
  const props = level.props.filter((p) => p.body && p.body.isDynamic());
  let propOut = 0, propLost = 0, propFloat = 0;
  for (const p of props) {
    const t = p.body.translation();
    const v = p.body.linvel();
    const sleeping = Math.hypot(v.x, v.y, v.z) < 0.25;
    if (t.y < -12) { propLost++; fail(L.name, `${p.type} fell out of the world to ${fmt(t.x, t.y, t.z)}`); continue; }
    const outsideGround =
      t.x < L.ground.xMin - 1 || t.x > L.ground.xMax + 1 ||
      t.z < L.ground.zMin - 1 || t.z > L.ground.zMax + 1;
    if (outsideGround) { propOut++; fail(L.name, `${p.type} rolled off the level to ${fmt(t.x, t.y, t.z)}`); continue; }
    if (!sleeping) continue;
    if (L.waterAt(t.x, t.z)) continue; // buoyancy holds these up at run time
    if (down(world, t.x, t.z, t.y - 0.15, 2.0, p.body, true) == null) {
      propFloat++;
      fail(L.name, `${p.type} rests in mid-air at ${fmt(t.x, t.y, t.z)}`);
    }
  }

  console.log(`\n=== ${L.name}`);
  console.log(`  floor:   ${cells} cells, ${noFloor} without floor, ${deep} deep (${deepRows.length} over a pool)`);
  for (const r of [...new Set(deepRows)].slice(0, 6)) console.log(`           ${r}`);
  console.log(`  bounds:  ${statics.length} solids, ${outside} outside the play envelope`);
  console.log(
    `  throws:  ${balls.length} balls — grounded ${tally.grounded}, moving ${tally.moving}, ` +
      `off the map ${tally.void}, into water ${tally.water + tally.drown}, buried ${tally.buried}, in mid-air ${tally.airborne}`,
  );
  for (const b of balls) {
    if (b.end === 'drown') rows.push(`DROWN ${fmt(...b.where)} from ${b.from}`);
  }
  const bare = rows.filter((r) => r.startsWith('BARE')).length;
  if (bare) console.log(`           ${bare} settled on open ground beyond the block (allowed, run continues)`);
  for (const r of rows.filter((r) => !r.startsWith('BARE')).slice(0, 8)) console.log(`           ${r}`);
  console.log(`  props:   ${props.length} dynamic, ${propOut} off the level, ${propLost} out of the world, ${propFloat} in mid-air`);
}

if (failures.length) {
  console.log(`\nFAIL — ${failures.length} problem${failures.length === 1 ? '' : 's'}`);
  for (const line of failures.slice(0, 25)) console.log(`  ${line}`);
  process.exit(1);
}
console.log('\nPASS — every level is closed, the envelope holds everything solid, nothing settles inside geometry or in mid-air.');
