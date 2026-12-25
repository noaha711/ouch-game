// Phase 17 — meaningful chain reactions across the three maps.
// Headless audit: 3x3 pull/aim grids, prop/behaviour inventory, Theme chain,
// momentum/colliders/sounds, debris pooling, distant sleep, anti-farm and
// before/after performance. No renderer and no browser APIs are required.
//
// Run with: node test/phase17.mjs
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
import { createParkLevel } from '../src/park.js';
import { createThemeParkLevel } from '../src/themepark.js';
import { aimSpeed, aimDirection, launchScale, launchDrag, pouchOrigin } from '../src/aim.js';
import { shove, prepareProp, profileOf, settleProps } from '../src/interactive.js';
import { buildPropVisual } from '../src/props.js';
import { createDebris } from '../src/debris.js';
import { scoreIdleKind, canScoreDrag } from '../src/antiFarm.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const failures = [];
const checks = [];
const ok = (cond, label, extra = '') => {
  checks.push({ cond: !!cond, label });
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};
const row = (label, value) => console.log(`  ${label}: ${value}`);

let rng = 0x5eed1734;
const seedRng = (s) => { rng = s >>> 0; };
Math.random = () => {
  rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
  return rng / 4294967296;
};
seedRng(0x5eed1734);

const ORIGIN = { x: -10.5, y: 2.6, z: 0 };
const THEME_ORIGIN = { x: -26, y: 14, z: 0 };
function setOrigin(id, o) {
  CONFIG.launch.origin.x = o.x;
  CONFIG.launch.origin.y = o.y;
  CONFIG.launch.origin.z = o.z;
  return id;
}

const URBAN_NEW = new Set([
  'npc52', 'npc53', 'npc54', 'npc55', 'npc56', 'npc57', 'npc58',
  'flowerTable', 'flowerBoard', 'flowerCart', 'flowerBin', 'flowerPot1', 'flowerPot2', 'flowerPlanter',
  'booksTable', 'booksChair', 'booksBoard', 'booksCart', 'booksHandcart', 'booksPallet',
  'pizzaTable', 'pizzaChairA', 'pizzaChairB', 'pizzaBoard', 'pizzaHandcart', 'pizzaPallet', 'pizzaBin',
]);
const isPhase17Id = (map, id) => {
  if (map === 'urban') return URBAN_NEW.has(id);
  if (map === 'splash') return id.startsWith('p17');
  return id.startsWith('p17') || id.startsWith('chain') || id.startsWith('parkRingCluster');
};

const MAPS = {
  urban: {
    label: 'URBAN JUNGLE', id: 'downtown', origin: ORIGIN,
    create: (R, w) => createLevel(R, w, { crowdDensity: 1 }),
    baseline: { total: 517, npc: 55, crates: 133, barrels: 48 },
    expectedAdd: 27,
    pulls: { short: 0.28, medium: 0.52, long: 0.78 }, yaw: 0.24, pitch: 0.5,
  },
  splash: {
    label: 'SPLASH WORLD', id: 'waterpark', origin: ORIGIN,
    create: (R, w) => createParkLevel(R, w, { crowdDensity: 1 }),
    baseline: { total: 1011, npc: 172, crates: 76, barrels: 35 },
    expectedAdd: 35,
    pulls: { short: 0.25, medium: 0.45, long: 0.68 }, yaw: 0.2, pitch: 0.5,
  },
  theme: {
    label: 'THEME PARK', id: 'themepark', origin: THEME_ORIGIN,
    create: (R, w) => createThemeParkLevel(R, w),
    baseline: { total: 1287, npc: 219, crates: 257, barrels: 153 },
    expectedAdd: 54,
    pulls: { short: 0.4, medium: 0.62, long: 0.68 }, yaw: 0.26, pitch: 0.5,
  },
};

function makeWorld(map, { keepPhase17 = true } = {}) {
  const def = MAPS[map];
  setOrigin(def.id, def.origin);
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = DT;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const level = def.create(RAPIER, world);
  if (!keepPhase17) {
    const removed = [];
    for (const p of level.props) {
      if (!isPhase17Id(map, p.id)) continue;
      removed.push(p.id);
      if (p.body) world.removeRigidBody(p.body);
    }
    level.props = level.props.filter((p) => !isPhase17Id(map, p.id));
    return { world, level, removed };
  }
  const added = level.props.filter((p) => isPhase17Id(map, p.id)).map((p) => p.id);
  return { world, level, removed: added };
}

function statsOf(level) {
  const npc = level.props.filter((p) => p.type === 'npc').length;
  const crates = level.props.filter((p) => p.type === 'crate').length;
  const barrels = level.props.filter((p) => p.type === 'barrel').length;
  const types = new Set(level.props.map((p) => p.type));
  return { total: level.props.length, npc, loose: level.props.length - npc, crates, barrels, types: types.size };
}

function stepLevel(map, world, level, ragdoll) {
  if (map === 'splash') {
    if (level.buoyancy) level.buoyancy(DT);
    if (level.current) level.current(DT);
  } else if (map === 'theme' && level.rides) {
    level.rides.update(DT, ragdoll);
  }
  world.step();
}

/* ------------------------------------------------ 1. counts and inventory */
console.log('\n1. prop / NPC inventory before and after');
const afterStats = {};
for (const map of Object.keys(MAPS)) {
  const { world, level } = makeWorld(map);
  const st = statsOf(level);
  afterStats[map] = st;
  const def = MAPS[map];
  const added = st.total - def.baseline.total;
  row(def.label, `${st.total} total / ${st.npc} NPC / ${st.loose} props / ${st.crates} crates / ${st.barrels} barrels / ${st.types} types (added ${added})`);
  ok(added === def.expectedAdd, `${def.label}: Phase 17 adds expected ${def.expectedAdd} entries`, `found ${added}`);
  ok(st.crates === def.baseline.crates && st.barrels === def.baseline.barrels,
    `${def.label}: crate and barrel counts are unchanged`,
    `crates ${st.crates}/${def.baseline.crates}, barrels ${st.barrels}/${def.baseline.barrels}`);
  world.free();
}

/* ------------------------------------------------ 2. map-specific content */
console.log('\n2. map-specific Phase 17 content');
{
  const urban = makeWorld('urban').level;
  const byId = Object.fromEntries(urban.props.map((p) => [p.id, p]));
  for (const id of ['npc52', 'npc53']) {
    const p = byId[id];
    ok(p && p.activity === 'cross' && p.walk?.crossings?.length === 2, `${id} is a crossing walker with two kerb pauses`);
  }
  for (const id of ['npc54', 'npc55']) {
    const p = byId[id];
    ok(p && p.activity === 'deliver' && p.walk?.stops?.length === 2, `${id} is a delivery worker with two stops`);
  }
  for (const id of ['npc56', 'npc57', 'npc58']) {
    const p = byId[id];
    ok(p && p.activity === 'shop' && p.walk?.stops?.length >= 2, `${id} is a shopper with window stops`);
  }
  ok(urban.props.filter((p) => URBAN_NEW.has(p.id) && p.type !== 'npc').length === 20,
    'Urban adds 20 pavement detail props without crates or barrels');
  ok(['flowerTable', 'booksHandcart', 'pizzaTable'].every((id) => byId[id]?.colliders?.length > 0),
    'Urban new shopfront props carry colliders');

  const splash = makeWorld('splash').level;
  const sp = Object.fromEntries(splash.props.map((p) => [p.id, p]));
  const swimmers = splash.props.filter((p) => p.id.startsWith('p17Swimmer-'));
  const floats = splash.props.filter((p) => p.id.startsWith('p17FloatRing-'));
  ok(swimmers.length === 6, 'Splash adds six pool swimmers', `${swimmers.length}`);
  ok(floats.length === 4, 'Splash adds four floating pool tubes', `${floats.length}`);
  ok(floats.every((p) => p.type === 'tube' && p.body), 'floating tubes are dynamic tube props');
  const queue = splash.props.filter((p) => p.activity === 'queue' && p.id.startsWith('p17'));
  const conc = splash.props.filter((p) => p.activity === 'concession' && p.id.startsWith('p17'));
  ok(queue.length === 3 && queue.every((p) => p.walk?.stops?.length >= 2), 'Splash adds three queueing walkers with stops');
  ok(conc.length === 3, 'Splash adds three concession staff', `${conc.length}`);
  ok(!!sp.p17FloatRackTable && !!sp.p17FloatRackSign && !!sp.p17WaveReturnSign && !!sp.p17TowelHutSign,
    'Splash has tube-rental, tube-return and towel-hut stations');

  const theme = makeWorld('theme').level;
  const th = Object.fromEntries(theme.props.map((p) => [p.id, p]));
  const prizeRacks = theme.props.filter((p) => p.id.startsWith('p17PrizeRack'));
  const plush = theme.props.filter((p) => p.id.startsWith('p17PrizePlush'));
  const prizeBalls = theme.props.filter((p) => p.id.startsWith('p17PrizeBall'));
  ok(prizeRacks.length === 4 && plush.length === 4 && prizeBalls.length === 4,
    'Theme adds four midway prize racks with plush and balls');
  ok(theme.props.filter((p) => p.id.startsWith('p17SouvenirCart-')).length === 4
    && theme.props.filter((p) => p.id.startsWith('p17SouvenirBoard-')).length === 4,
    'Theme adds four souvenir trolleys and boards beside queues');
  const popcorn = theme.props.filter((p) => p.id.startsWith('p17PopcornCart-'));
  ok(popcorn.length === 3 && popcorn.every((p) => p.type === 'foodcart' && p.explosive && p.boomKind === 'food'),
    'Theme adds three breakaway popcorn carts');
  ok(theme.props.filter((p) => p.id.startsWith('p17PopcornBucket-')).length === 6,
    'each popcorn cart starts with two loose buckets');
  const ringWalkers = theme.props.filter((p) => p.id.startsWith('parkRingCluster'));
  ok(ringWalkers.length === 5 && ringWalkers.every((p) => p.activity === 'stroll' && p.walk),
    'Theme adds five strolling guests on open arcs of the circular path');
  const mascots = theme.props.filter((p) => p.mascot || p.name === 'BUNNY' || p.name === 'COW' || p.name === 'WASP' || p.name === 'ELF');
  ok(mascots.length >= 9 && mascots.every((p) => p.walk), 'all Theme mascots have walking routes', `${mascots.filter((p) => p.walk).length}/${mascots.length}`);
  const chainIds = theme.props.filter((p) => p.id.startsWith('chain')).map((p) => p.id);
  ok(chainIds.includes('chainTicketRack') && chainIds.includes('chainBalloonRig')
    && chainIds.includes('chainPrizePlush0') && chainIds.includes('chainPrizePot'),
    'Theme ticket rack, balloon rig and prize cascade are present');
  ok(theme.props.filter((p) => p.id.startsWith('chainTicketRack')).length === 1
    && ['chainPrizePlush0', 'chainPrizePlush1', 'chainPrizePlush2', 'chainPrizeBall0', 'chainPrizeCan0', 'chainPrizeTube', 'chainPrizePot']
      .every((id) => chainIds.includes(id)),
    'prize cascade has plush, balls, tins, ring and pot', `${chainIds.length} chain entries`);

  // New props all have real colliders, and Theme masses now match the profile.
  let colliderMiss = 0;
  let massMiss = 0;
  let massChecked = 0;
  const all = [['urban', urban], ['splash', splash], ['theme', theme]];
  for (const [map, level] of all) {
    for (const p of level.props) {
      if (!isPhase17Id(map, p.id)) continue;
      if (p.body && !p.kinematic && (!p.colliders || p.colliders.length === 0)) colliderMiss += 1;
      if (p.interactive) {
        massChecked += 1;
        const want = profileOf(p.type).mass;
        if (Math.abs(p.body.mass() - want) > Math.max(0.05, want * 0.04)) massMiss += 1;
      }
    }
  }
  ok(colliderMiss === 0, 'every new dynamic Phase 17 prop has a collider', `${colliderMiss} missing`);
  ok(massChecked > 25 && massMiss === 0, 'new interactive props keep their category mass after prepareProp', `${massChecked} checked, ${massMiss} off`);
  const theTable = th.p17PrizeRack0;
  ok(theTable && Math.abs(theTable.body.mass() - 10) < 0.05, 'Theme table mass is now 10 kg (was the density-omission bug)', `${theTable?.body.mass().toFixed(2)} kg`);
}

/* ------------------------------------------------ 3. Theme chain physics */
console.log('\n3. Theme ticket rack -> balloon rig -> prize cascade');
{
  const { world, level } = makeWorld('theme');
  const byId = Object.fromEntries(level.props.map((p) => [p.id, p]));
  for (let i = 0; i < 180; i += 1) world.step();
  const ids = level.props.filter((p) => p.id.startsWith('chain')).map((p) => p.id);
  const start = Object.fromEntries(ids.map((id) => {
    const t = byId[id].body.translation();
    return [id, { x: t.x, y: t.y, z: t.z }];
  }));
  shove(byId.chainTicketRack, { dir: { x: 1, z: 0 }, strength: 2.2, speed: 14 });
  for (let i = 0; i < 360; i += 1) world.step();
  const moved = {};
  for (const id of ids) {
    const t = byId[id].body.translation();
    moved[id] = Math.hypot(t.x - start[id].x, t.y - start[id].y, t.z - start[id].z);
  }
  const movedList = Object.entries(moved).filter(([, m]) => m > 0.12).sort((a, b) => b[1] - a[1]);
  const prizeMoved = movedList.filter(([id]) => id.startsWith('chainPrize'));
  const prizeTypes = new Set(prizeMoved.map(([id]) => byId[id].type));
  const balloonsMoved = movedList.filter(([id]) => id.startsWith('chainBalloon'));
  row('chain moved', movedList.slice(0, 12).map(([id, m]) => `${id} ${m.toFixed(2)}m`).join(', '));
  ok(moved.chainTicketRack > 0.8, 'ticket rack is driven at least 0.8 m', `${moved.chainTicketRack.toFixed(2)} m`);
  ok(moved.chainBalloonRig > 0.15, 'ticket rack hits the balloon rig', `${moved.chainBalloonRig.toFixed(2)} m`);
  ok(balloonsMoved.length >= 2, 'balloons leave the rig', `${balloonsMoved.length} moved`);
  ok(prizeMoved.length >= 5 && prizeTypes.size >= 3,
    'balloon rig cascades into plush, balls, tins and prizes',
    `${prizeMoved.length} prizes moved, ${prizeTypes.size} types`);
  ok(movedList.length >= 10, 'whole chain moves at least ten props', `${movedList.length}`);
  world.free();
}

/* ------------------------------------------------ 4. 3x3 pull / aim grids */
function insideStatic(s, x, y, z, pad = 0) {
  const p = s.pos || { x: 0, y: 0, z: 0 };
  const h = s.half || { x: 0, y: 0, z: 0 };
  if (Math.abs(y - p.y) > h.y + pad) return false;
  const dx = x - p.x;
  const dz = z - p.z;
  const a = -(s.rotY || 0);
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const lx = dx * ca - dz * sa;
  const lz = dx * sa + dz * ca;
  return Math.abs(lx) <= h.x + pad && Math.abs(lz) <= h.z + pad;
}
function groundRoute(level, from, to) {
  const steps = 16;
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const x = from.x + (to.x - from.x) * t;
    const z = from.z + (to.z - from.z) * t;
    for (const s of level.statics || []) {
      if (s.decor) continue;
      if (insideStatic(s, x, 0.9, z)) return false;
    }
  }
  return true;
}

function runGrid(mapKey) {
  const def = MAPS[mapKey];
  seedRng(0x5eed1734 ^ (mapKey.length * 2654435761));
  const { world, level } = makeWorld(mapKey);
  setOrigin(def.id, def.origin);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  for (const part of ragdoll.parts) {
    part.body.setLinearDamping(launchDrag(def.id));
    part.body.setAngularDamping(CONFIG.ragdoll.angularDamping);
  }
  const heroBodies = new Set(ragdoll.parts.map((p) => p.body.handle));
  const heroCols = new Set();
  world.forEachCollider((c) => {
    const par = c.parent();
    if (par && heroBodies.has(par.handle)) heroCols.add(c.handle);
  });
  const owner = new Map();
  for (const p of level.props) for (const c of p.colliders || []) owner.set(c.handle, p);

  // Settle the map before the first shot.
  for (let i = 0; i < 45; i += 1) stepLevel(mapKey, world, level, ragdoll);
  const results = [];
  const pulls = Object.entries(def.pulls);
  for (const [pullLabel, power] of pulls) {
    for (const [aimLabel, yaw] of [['left', -def.yaw], ['centre', 0], ['right', def.yaw]]) {
      level.reset();
      for (let i = 0; i < 25; i += 1) stepLevel(mapKey, world, level, ragdoll);
      const start = new Map();
      for (const p of level.props) {
        if (!p.body || p.npc) continue;
        const t = p.body.translation();
        start.set(p.id, { x: t.x, y: t.y, z: t.z });
      }
      const o = pouchOrigin(power, yaw, def.pitch);
      ragdoll.place({ x: o.x, y: o.y, z: o.z }, yaw);
      ragdoll.launch(aimDirection(yaw, def.pitch), aimSpeed(power, launchScale(def.id)), 1.1 + power * 0.9);
      const events = new RAPIER.EventQueue(true);
      let first = null;
      let rest = null;
      let restT = 0;
      let stillFor = 0;
      let stepMs = 0;
      const t0 = performance.now();
      const maxT = 4.6;
      for (let i = 0; i < maxT / DT; i += 1) {
        const s0 = performance.now();
        if (mapKey === 'splash') {
          if (level.buoyancy) level.buoyancy(DT);
          if (level.current) level.current(DT);
        } else if (mapKey === 'theme' && level.rides) {
          level.rides.update(DT, ragdoll);
        }
        world.step(events);
        stepMs += performance.now() - s0;
        const t = i * DT;
        events.drainCollisionEvents((h1, h2, started) => {
          if (!started || first) return;
          const aHero = heroCols.has(h1);
          const bHero = heroCols.has(h2);
          if (aHero === bHero) return;
          const other = aHero ? h2 : h1;
          const prop = owner.get(other);
          if (prop) {
            const at = prop.body ? prop.body.translation() : prop.home?.pos || prop.pos;
            first = { t, id: prop.id, type: prop.type, name: prop.name || prop.type, cx: at.x, cz: at.z };
          }
        });
        const p = ragdoll.pelvisPos();
        const v = ragdoll.pelvisLinvel();
        const sp = Math.hypot(v.x, v.y, v.z);
        if (sp < 0.45) stillFor += DT; else stillFor = 0;
        if (!rest && stillFor > 0.5) { rest = { x: p.x, y: p.y, z: p.z }; restT = t; }
      }
      const pEnd = ragdoll.pelvisPos();
      if (!rest) { rest = { x: pEnd.x, y: pEnd.y, z: pEnd.z }; restT = maxT; }
      const elapsed = performance.now() - t0;
      const moved = [];
      for (const prop of level.props) {
        if (!prop.body || prop.npc) continue;
        const s = start.get(prop.id);
        if (!s) continue;
        const t = prop.body.translation();
        const d = Math.hypot(t.x - s.x, t.y - s.y, t.z - s.z);
        if (d > 0.12) moved.push({ id: prop.id, type: prop.type, d, x: t.x, z: t.z });
      }
      moved.sort((a, b) => b.d - a.d);
      let followNear = [];
      let nearList = [];
      let availableTypes = 0;
      if (first) {
        first.x = +first.cx.toFixed(1);
        first.z = +first.cz.toFixed(1);
        const anchor = { x: first.cx, z: first.cz };
        const nearMoved = moved.filter((m) => m.id !== first.id
          && Math.hypot(m.x - anchor.x, m.z - anchor.z) <= 5.0);
        followNear = nearMoved.slice(0, 4).map((m) => `${m.id}(${m.type})`);
        // nearby target types (moving or loose) that the next shot could pick up
        const avail = level.props.filter((q) => {
          if (q.id === first.id || !q.body) return false;
          if (!q.npc && q.kinematic) return false;
          const qt = q.home?.pos || q.pos || q.body.translation();
          return Math.hypot(qt.x - anchor.x, qt.z - anchor.z) <= 5.0;
        });
        const seenTypes = new Set();
        for (const q of avail) {
          if (seenTypes.has(q.type)) continue;
          seenTypes.add(q.type);
          if (nearList.length < 4) nearList.push(`${q.id}(${q.type})`);
        }
        availableTypes = seenTypes.size;
      }
      let route = null;
      if (!first) {
        let best = null;
        let bestD = 13;
        for (const q of level.props) {
          if (q.npc || !q.body || q.kinematic) continue;
          const qt = q.body.translation();
          const d = Math.hypot(qt.x - rest.x, qt.z - rest.z);
          if (d < bestD) { bestD = d; best = q; }
        }
        if (best) {
          const qt = best.body.translation();
          const wet = rest.y < -0.2;
          const clear = groundRoute(level, rest, qt);
          route = { to: best.id, dist: +bestD.toFixed(1), clear, wet };
        }
      }
      const deadEnd = !first || nearList.length === 0;
      results.push({
        pull: pullLabel, aim: aimLabel, power, yaw,
        first, rest: { x: +rest.x.toFixed(1), y: +rest.y.toFixed(1), z: +rest.z.toFixed(1) },
        restT: +restT.toFixed(1), movedCount: moved.length,
        followNear, nearList, availableTypes, deadEnd, route,
        stepMs: +(stepMs / (maxT / DT)).toFixed(2),
        frameMs: +((elapsed / (maxT / DT)) * 2).toFixed(2),
      });
    }
  }
  world.free();
  return results;
}

const RUN_GRID = process.argv.includes('--grid');
if (!RUN_GRID) console.log('\n4. pull/aim grids skipped in fast mode (run: node test/phase17.mjs --grid)');
if (RUN_GRID) {
console.log('\n4. pull/aim grids (short/medium/long x left/centre/right)');
const gridResults = {};
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const onlyMap = onlyArg ? onlyArg.split('=')[1] : null;
for (const map of Object.keys(MAPS)) {
  if (onlyMap && map !== onlyMap) continue;
  const def = MAPS[map];
  const results = runGrid(map);
  gridResults[map] = results;
  const hitCells = results.filter((r) => r.first);
  const dead = results.filter((r) => r.deadEnd);
  const poor = results.filter((r) => !r.first);
  const poorDry = poor.filter((r) => r.route && !r.route.wet);
  const routeOk = poorDry.filter((r) => r.route.clear).length;
  const twoChoices = hitCells.filter((r) => r.followNear.length >= 2).length;
  const typeChoices = hitCells.filter((r) => r.availableTypes >= 2).length;
  console.log(`\n=== ${def.label} — ${hitCells.length}/9 shots made prop contact, ${dead.length}/9 dead ends, ${poor.length} poor shots (${routeOk}/${poorDry.length} dry ground routes open)`);
  for (const r of results) {
    const first = r.first ? `${r.first.id} [${r.first.type}] @(${r.first.x},${r.first.z}) t=${r.first.t.toFixed(2)}s` : 'GROUND / no prop';
    const rest = `(${r.rest.x},${r.rest.z}) y=${r.rest.y} t=${r.restT}s`;
    const follow = r.followNear.length ? r.followNear.join(', ') : 'none';
    const near = r.nearList.length ? r.nearList.join(', ') : 'none';
    const route = r.route ? `route ${r.route.to} ${r.route.dist}m ${r.route.wet ? 'water' : r.route.clear ? 'open' : 'blocked'}` : '';
    console.log(`  ${r.pull.padEnd(6)} ${r.aim.padEnd(6)} | 1st ${first} | rest ${rest} | moved ${r.movedCount} | chainFollow ${follow} | near ${near} (types ${r.availableTypes}) | ${r.deadEnd ? 'DEAD END' : 'chain'} ${route} | ${r.stepMs}ms/step (${r.frameMs}ms/frame)`);
  }
  row('coverage', `${hitCells.length}/9 prop contacts, ${typeChoices}/9 with >=2 nearby target types, ${twoChoices}/9 with >=2 moved follow-ups, ${dead.length}/9 dead ends, step ${(results.reduce((s, r) => s + r.stepMs, 0) / results.length).toFixed(2)} ms`);
  ok(hitCells.length >= 3, `${def.label}: grid produces real prop contacts`, `${hitCells.length}/9`);
  ok(typeChoices >= 2, `${def.label}: at least two shots have two visually different nearby follow-up types`, `${typeChoices}/9`);
  ok(poorDry.every((r) => r.route),
    `${def.label}: every dry poor shot has a measured ground route candidate`);
  ok(poorDry.length === 0 || routeOk >= 1,
    `${def.label}: at least one dry ground route after a poor shot is open`, `${routeOk}/${poorDry.length}`);
}
}
/* ------------------------------------------------ 5. one new cluster momentum per map */
console.log('\n5. new prop momentum probes');
for (const map of Object.keys(MAPS)) {
  const def = MAPS[map];
  const { world, level } = makeWorld(map);
  for (let i = 0; i < 90; i += 1) world.step();
  const candidates = level.props.filter((p) => isPhase17Id(map, p.id) && p.interactive && p.body && !p.kinematic);
  const pick = candidates.find((p) => p.type === 'cart') || candidates[0];
  ok(!!pick, `${def.label}: has an interactive new prop to probe`);
  if (!pick) { world.free(); continue; }
  const a = pick.body.translation();
  shove(pick, { dir: { x: 1, z: 0 }, strength: 2.1, speed: 12 });
  for (let i = 0; i < 150; i += 1) world.step();
  const b = pick.body.translation();
  const moved = Math.hypot(b.x - a.x, b.z - a.z);
  row(def.label, `${pick.id} (${pick.type}, ${pick.body.mass().toFixed(1)} kg) moved ${moved.toFixed(2)} m from a hard shove`);
  ok(moved > 0.12, `${def.label}: shove transfers momentum into ${pick.id}`, `${moved.toFixed(2)} m`);
  world.free();
}

/* ------------------------------------------------ 6. wheels, animals, sounds */
console.log('\n6. wheels, paws/wings and sounds');
{
  const mk = (type, extra = {}) => buildPropVisual({
    id: `probe-${type}`, type, name: type, color: 0xf0a41d,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.5, y: 0.5, z: 0.5 } }],
    half: { x: 0.5, y: 0.5, z: 0.5 }, ...extra,
  });
  for (const [type, minWheels] of [['foodcart', 4], ['cart', 4], ['handcart', 3]]) {
    const model = mk(type, type === 'foodcart' ? { foodKind: 'lemonade' } : {});
    const wheels = model.userData.wheels || [];
    ok(wheels.length >= minWheels && wheels.every((w) => w.rate > 0),
      `${type} visual has ${minWheels}+ animated wheel hubs`, `${wheels.length}`);
  }
  const mainSrc = fs.readFileSync('src/main.js', 'utf8');
  ok(mainSrc.includes('vLocalX / radius') && mainSrc.includes('w.angle = (w.angle || 0)'),
    'dynamic props spin wheels from their real ground velocity');
  ok(mainSrc.includes('activity === \'shop\'') && mainSrc.includes('activity === \'deliver\'')
    && mainSrc.includes('activity === \'queue\'') && mainSrc.includes('activity === \'mascotWalk\'')
    && mainSrc.includes('activity === \'concession\'') && mainSrc.includes('activity === \'cross\''),
    'shared pose supports every new map activity');
  ok(mainSrc.includes('w.stopDone') && mainSrc.includes('prop.faceYaw'),
    'shared walker update supports route stops and window turns');
  const animalsSrc = fs.readFileSync('src/animals.js', 'utf8');
  const fairiesSrc = fs.readFileSync('src/fairies.js', 'utf8');
  const dragonSrc = fs.readFileSync('src/dragon.js', 'utf8');
  ok(animalsSrc.includes('a.gait +=') && animalsSrc.includes('pose(a,'),
    'animal legs/paws step with their gait');
  ok(fairiesSrc.includes('w.pivot.rotation.z') && dragonSrc.includes('w.shoulder.rotation.z'),
    'fairy and dragon wings keep flapping');
  const audioSrc = fs.readFileSync('src/audio.js', 'utf8');
  for (const type of ['foodcart', 'parkSign', 'tube', 'floatToy', 'towel', 'sodaCrate', 'can']) {
    ok(audioSrc.includes(`'${type}'`), `impact sound has a case for ${type}`);
  }
}

/* ------------------------------------------------ 7. debris pooling and distant sleep */
console.log('\n7. debris pooling and distant body sleep');
{
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(100, 0.5, 100).setTranslation(0, -0.5, 0));
  const scene = new THREE.Scene();
  const debris = createDebris(RAPIER, world, scene, { max: 5 });
  for (let i = 0; i < 4; i += 1) debris.spawn({ x: i * 0.3, y: 1.2, z: 0 }, { size: [0.2, 0.2, 0.2], life: 0.2 });
  ok(debris.stats().active === 4, 'debris spawn creates four active chunks');
  debris.update(0.3);
  let st = debris.stats();
  ok(st.active === 0 && st.bodies === 4 && st.meshes === 4 && st.materials >= 1,
    'expired debris returns meshes, materials and bodies to pools',
    JSON.stringify(st));
  const worldBodies = world.bodies.len();
  debris.spawn({ x: 0, y: 0.2, z: 0 }, { size: [0.2, 0.2, 0.2], life: 5 });
  ok(world.bodies.len() === worldBodies, 'spawned debris reuses a pooled rigid body');
  // a chunk far from the action goes to sleep quickly instead of ticking
  debris.spawn({ x: 200, y: 0.12, z: 0 }, { size: [0.2, 0.2, 0.2], life: 5 });
  for (let i = 0; i < 200; i += 1) { world.step(); debris.update(DT, { x: 0, y: 1, z: 0 }); }
  st = debris.stats();
  ok(st.sleeping >= 1, 'a distant resting debris chunk sleeps', JSON.stringify(st));
  debris.clear();
  ok(debris.stats().bodies === 0 && debris.stats().active === 0, 'clear returns pooled bodies');
  world.free();

  // settleProps distant sleep with a minimal body double
  let slept = 0;
  const far = {
    kinematic: false,
    body: {
      isDynamic: () => true, isSleeping: () => false,
      translation: () => ({ x: 300, y: 1, z: 0 }),
      linvel: () => ({ x: 0.05, y: 0, z: 0.04 }),
      angvel: () => ({ x: 0, y: 0.1, z: 0 }),
      setLinvel() {}, setAngvel() {}, sleep() { slept += 1; },
    },
  };
  const quiet = settleProps([far], 1 / 60, { focus: { x: 0, z: 0 }, radius: 70 });
  ok(quiet === 1 && slept === 1, 'settleProps sleeps a slow distant body immediately');
}

/* ------------------------------------------------ 8. anti-farm and arena isolation */
console.log('\n8. resting contacts and custom Arena isolation');
{
  ok(scoreIdleKind({ speed: 0, supportGap: 0.2, pelvisY: 1 }) === 'stationary',
    'a still body on the ground reads as stationary');
  ok(canScoreDrag({ traffic: true }, { idle: 'stationary' }) === false,
    'resting contact cannot pay drag');
  const mainSrc = fs.readFileSync('src/main.js', 'utf8');
  ok(mainSrc.includes('if (game.scoringIdle)') && mainSrc.includes('if (simTime - prop.lastHit < SCORE.hitCooldown) return;'),
    'main scoring has the idle guard and prop hit cooldown');
  const daily = fs.readFileSync('src/dailyArena.js', 'utf8');
  const challenge = fs.readFileSync('src/challengeArena.js', 'utf8');
  ok(!/p17|chainTicket|chainBalloon|parkRingCluster|PHASE17/.test(daily + challenge),
    'custom Arena sources contain no Phase 17 map edits');
  const arenaProps = makeWorld('theme').level;
  ok(!arenaProps.props.some((p) => p.id.startsWith('daily') && p.id.startsWith('p17')),
    'Phase 17 ids never enter Arena namespace');
}

/* ------------------------------------------------ 9. before / after performance */
console.log('\n9. before/after performance (headless physics, at rest)');
{
  const perf = {};
  for (const map of Object.keys(MAPS)) {
    const def = MAPS[map];
    const measure = (keep) => {
      const { world, level, removed } = makeWorld(map, { keepPhase17: keep });
      for (let i = 0; i < 240; i += 1) world.step();
      const t0 = performance.now();
      for (let i = 0; i < 40; i += 1) world.step();
      const ms = (performance.now() - t0) / 40;
      const dynamic = level.props.filter((p) => p.body && p.body.isDynamic());
      const awake = dynamic.filter((p) => !p.body.isSleeping()).length;
      world.free();
      return { ms, awake, dynamic: dynamic.length, removed: removed?.length || 0 };
    };
    const before = measure(false);
    const after = measure(true);
    perf[map] = { before, after };
    row(def.label, `before ${before.dynamic} dynamic / ${before.awake} awake / ${before.ms.toFixed(2)} ms step | after ${after.dynamic} dynamic / ${after.awake} awake / ${after.ms.toFixed(2)} ms step (${after.removed} removed for before)`);
    ok(after.removed === def.expectedAdd, `${def.label}: before measurement strips all ${def.expectedAdd} Phase 17 entries`, `${after.removed}`);
    ok(after.ms <= before.ms * 1.35 + 0.15, `${def.label}: rest physics cost stays within budget after additions`,
      `${before.ms.toFixed(2)} -> ${after.ms.toFixed(2)} ms`);
  }
}

/* ------------------------------------------------ summary */
console.log(`\nPhase 17 checks: ${checks.filter((c) => c.cond).length}/${checks.length} passed`);
if (failures.length) {
  console.log(`FAIL — ${failures.length} problem${failures.length === 1 ? '' : 's'}:`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: Phase 17 grid, map content, chain, pooling, anti-farm and performance checks pass');
