// Phase 4 — NPC audit. Every bystander, swimmer, guard and slider in both levels
// is measured against the real geometry: what they stand on, what they start
// inside, how close they are to each other and where the map has nobody at all.
//
// The ground under an NPC comes from a physics ray in the level's own world, and
// the settle pass steps that world for a second so a body parked inside a chair
// shows up as the chair sliding out from under them. Nothing here draws anything.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';
import { createParkLevel, PARK_GROUND } from '../src/park.js';
import { createThemeParkLevel, THEME_GROUND } from '../src/themepark.js';
import { createRagdoll } from '../src/ragdoll.js';
import { npcIdentity } from '../src/npcCrowd.js';
import { buildNpcFar } from '../src/npcLod.js';

await RAPIER.init();
const g = Math.abs(CONFIG.physics.gravity);
const h = CONFIG.physics.timestep;

function makeWorld(create, opts) {
  const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const level = create(RAPIER, world, opts);
  // the query pipeline only sees colliders after one step
  world.step();
  return { world, level };
}

const CITY_CREATE = (R, w) => createLevel(R, w);
const PARK_CREATE = (R, w) => createParkLevel(R, w, { crowdDensity: 1 });
const THEME_CREATE = (R, w) => createThemeParkLevel(R, w);
const levels = [
  { name: 'URBAN JUNGLE', create: CITY_CREATE, ...makeWorld(CITY_CREATE), ground: { xMin: -64, xMax: 136, zMin: -54, zMax: 54 } },
  { name: 'SPLASH WORLD', create: PARK_CREATE, ...makeWorld(PARK_CREATE), ground: PARK_GROUND },
  { name: 'THEME PARK', create: THEME_CREATE, ...makeWorld(THEME_CREATE), ground: THEME_GROUND },
];

/* ------------------------------------------------------------------ helpers */

function quatOf(s) {
  if (s.quat) return s.quat;
  if (s.rotX) return { x: Math.sin(s.rotX / 2), y: 0, z: 0, w: Math.cos(s.rotX / 2) };
  return { x: 0, y: 0, z: 0, w: 1 };
}

function toLocal(s, px, py, pz) {
  const q = quatOf(s);
  const dx = px - s.pos.x;
  const dy = py - s.pos.y;
  const dz = pz - s.pos.z;
  const ix = q.w * dx + q.y * dz - q.z * dy;
  const iy = q.w * dy + q.z * dx - q.x * dz;
  const iz = q.w * dz + q.x * dy - q.y * dx;
  const iw = -q.x * dx - q.y * dy - q.z * dz;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

function insideBox(s, p, pad = 0) {
  const l = toLocal(s, p.x, p.y, p.z);
  return Math.abs(l.x) < s.half.x + pad && Math.abs(l.y) < s.half.y + pad && Math.abs(l.z) < s.half.z + pad;
}

const solidsOf = (level) => (level.statics || []).filter((s) => !s.decor);
// flume segments are the trough the rider is riding in, not scenery they clip
const isChute = (s) => s.grow === 0.04;
const atOf = (p) => p.home?.pos || p.pos;
const box0 = (p) => (p.boxes && p.boxes[0]) || { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } };

function boxBottom(p) {
  const b = box0(p);
  return atOf(p).y + (b.offset?.y || 0) - b.half.y;
}

/** The distance from an NPC's feet down to the floor, measured under the feet
 *  only so a parasol over their head cannot be mistaken for the ground. */
function groundGap(world, p) {
  const at = atOf(p);
  const feet = boxBottom(p);
  const ray = new RAPIER.Ray({ x: at.x, y: feet + 0.1, z: at.z }, { x: 0, y: -1, z: 0 });
  const hit = world.castRay(ray, 30, true, undefined, undefined, undefined, p.body, (c) => {
    const parent = c.parent();
    return !parent || parent.handle !== p.body.handle;
  });
  if (!hit) return { gap: null };
  return { gap: hit.timeOfImpact - 0.1 };
}

function report(entry) {
  const { name, world, level, ground } = entry;
  const npcs = level.props.filter((p) => p.npc);
  const solids = solidsOf(level);
  const others = level.props.filter((p) => !p.npc);
  const out = { name, count: npcs.length, floating: [], sunk: [], clipped: [], crowd: [], routeHits: [], dupes: [], drift: [] };

  const ids = new Map();
  for (const p of npcs) ids.set(p.id, (ids.get(p.id) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.dupes.push({ id, n });

  for (const p of npcs) {
    if (p.water == null && p.slide == null) {
      const { gap } = groundGap(world, p);
      if (gap == null) out.floating.push({ id: p.id, gap: null, at: [atOf(p).x, atOf(p).y, atOf(p).z] });
      else if (p.sit) { /* a sitter is carried by their seat; only the seat matters */ }
      else if (gap > 0.35) out.floating.push({ id: p.id, gap: +gap.toFixed(2), at: [atOf(p).x, atOf(p).z] });
      else if (gap < -0.12) out.sunk.push({ id: p.id, gap: +gap.toFixed(2), at: [atOf(p).x, atOf(p).z] });
    }
    const at = atOf(p);
    for (const s of solids) {
      if (!isChute(s) && insideBox(s, at, -0.02)) {
        out.clipped.push({ id: p.id, in: s.tag || s.id || `box@${s.pos.x.toFixed(1)},${s.pos.y.toFixed(1)},${s.pos.z.toFixed(1)}` });
        break;
      }
    }
    for (const other of others) {
      if (!other.boxes || other.traffic) continue;
      const o = atOf(other);
      const seated2 = other.type === 'bench' || other.type === 'lounger' || other.type === 'chair' || other.type === 'table';
      if (p.sit && (seated2 || other.type === 'towel')) continue;
      for (const b of other.boxes) {
        const c = { x: o.x + (b.offset?.x || 0), y: o.y + (b.offset?.y || 0), z: o.z + (b.offset?.z || 0) };
        const pb = box0(p);
        if (Math.abs(at.x - c.x) > b.half.x + pb.half.x) continue;
        if (Math.abs(at.z - c.z) > b.half.z + pb.half.z) continue;
        const lowA = at.y + (pb.offset?.y || 0) - pb.half.y;
        const highA = at.y + (pb.offset?.y || 0) + pb.half.y;
        if (highA > c.y - b.half.y + 0.05 && lowA < c.y + b.half.y - 0.05) {
          out.clipped.push({ id: p.id, in: other.id, pen: +(Math.min(highA, c.y + b.half.y) - Math.max(lowA, c.y - b.half.y)).toFixed(2) });
          break;
        }
      }
    }
  }

  for (let i = 0; i < npcs.length; i += 1) {
    for (let j = i + 1; j < npcs.length; j += 1) {
      const a = atOf(npcs[i]);
      const b = atOf(npcs[j]);
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < 0.55) out.crowd.push({ a: npcs[i].id, b: npcs[j].id, d: +d.toFixed(2) });
    }
  }

  for (const p of npcs) {
    if (!p.walk) continue;
    const { from, to } = p.walk;
    const steps = Math.max(2, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.3));
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const at = { x: from.x + (to.x - from.x) * t, y: from.y, z: from.z + (to.z - from.z) * t };
      const ahead = world.castRay(new RAPIER.Ray({ x: at.x, y: at.y, z: at.z }, { x: 0, y: -1, z: 0 }), 4, true, undefined, undefined, undefined, p.body, (c) => {
        const parent = c.parent();
        return !parent || !parent.isKinematic();
      });
      const floor = ahead ? at.y - ahead.timeOfImpact : null;
      if (floor != null && at.y - floor > 1.0) {
        out.routeHits.push({ id: p.id, at: [+at.x.toFixed(1), +at.z.toFixed(1)], in: `open air ${(at.y - floor).toFixed(1)}m above the floor` });
        break;
      }
      const harsh = solids.find((so) => !isChute(so) && insideBox(so, at, 0.25));
      if (harsh) {
        out.routeHits.push({ id: p.id, at: [+at.x.toFixed(1), +at.z.toFixed(1)], in: harsh.tag || `box@${harsh.pos.x.toFixed(1)},${harsh.pos.y.toFixed(1)},${harsh.pos.z.toFixed(1)}` });
        break;
      }
      const loose = others.find((o) => o.boxes && !o.traffic && o.boxes.some((b) => {
        const oo = atOf(o);
        return insideBox({ pos: { x: oo.x + (b.offset?.x || 0), y: oo.y + (b.offset?.y || 0), z: oo.z + (b.offset?.z || 0) }, half: b.half }, at, 0.05);
      }));
      if (loose) {
        out.routeHits.push({ id: p.id, at: [+at.x.toFixed(1), +at.z.toFixed(1)], in: loose.id });
        break;
      }
    }
  }

  // coverage on a 12 m grid across the whole playable ground
  const step = 12;
  const cellsX = Math.ceil((ground.xMax - ground.xMin) / step);
  const cellsZ = Math.ceil((ground.zMax - ground.zMin) / step);
  const counts = Array.from({ length: cellsZ }, () => Array.from({ length: cellsX }, () => 0));
  for (const p of npcs) {
    const at = atOf(p);
    const cx = Math.min(cellsX - 1, Math.max(0, Math.floor((at.x - ground.xMin) / step)));
    const cz = Math.min(cellsZ - 1, Math.max(0, Math.floor((at.z - ground.zMin) / step)));
    counts[cz][cx] += 1;
  }
  out.grid = { cellsX, cellsZ, counts, filled: counts.flat().filter((n) => n > 0).length };
  return out;
}

/** Loose props pushed by the cast: the same level is built again with every NPC
 *  collider switched off and stepped for the same second, so a float settling in
 *  a pool on its own is not blamed on the nearest swimmer. */
function settle(entry) {
  const snap = (level) => {
    const m = new Map();
    for (const p of level.props) {
      if (!p.body || p.kinematic) continue;
      const t = p.body.translation();
      m.set(p.id, { x: t.x, y: t.y, z: t.z });
    }
    return m;
  };
  const movedIn = (level, before) => {
    const m = new Map();
    for (const p of level.props) {
      const b = before.get(p.id);
      if (!b) continue;
      const t = p.body.translation();
      const d = Math.hypot(t.x - b.x, t.y - b.y, t.z - b.z);
      if (d > 0.15) m.set(p.id, +d.toFixed(2));
    }
    return m;
  };
  const stepFor = (world) => {
    const events = new RAPIER.EventQueue(true);
    for (let i = 0; i < Math.round(1 / h); i += 1) world.step(events);
  };

  const before = snap(entry.level);
  stepFor(entry.world);
  const withNpc = movedIn(entry.level, before);

  const twinWorld = new RAPIER.World({ x: 0, y: -g, z: 0 });
  twinWorld.timestep = h;
  twinWorld.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const twin = entry.create(RAPIER, twinWorld);
  for (const p of twin.props) if (p.npc) for (const c of p.colliders) c.setEnabled(false);
  const twinBefore = snap(twin);
  stepFor(twinWorld);
  const alone = movedIn(twin, twinBefore);

  const caused = [];
  for (const [id, d] of withNpc) {
    const own = alone.get(id) || 0;
    if (d - own > 0.25) caused.push({ id, d, own });
  }
  return caused;
}

/** Deck squares with nobody in them: the map's lifeless stretches. */
function lifeless(entry) {
  const { world, level, ground, name } = entry;
  const npcs = level.props.filter((p) => p.npc);
  const step = 12;
  // the band the player actually walks: the street, or the fenced park itself
  const band = name === 'URBAN JUNGLE'
    ? { xMin: ground.xMin, xMax: ground.xMax, zMin: -22, zMax: 22 }
    : { xMin: -16, xMax: 186, zMin: -58, zMax: 58 };
  const out = [];
  for (let x = band.xMin + step / 2; x < band.xMax; x += step) {
    for (let z = band.zMin + step / 2; z < band.zMax; z += step) {
      const near = npcs.find((p) => Math.abs(p.home.pos.x - x) < step / 2 && Math.abs(p.home.pos.z - z) < step / 2);
      if (near) continue;
      const hit = world.castRay(new RAPIER.Ray({ x, y: 1.2, z }, { x: 0, y: -1, z: 0 }), 6, true, undefined, undefined, undefined, undefined, (c) => {
        const parent = c.parent();
        return !parent || !parent.isKinematic();
      });
      const floor = hit ? 1.2 - hit.timeOfImpact : null;
      if (floor == null || floor < -0.25 || floor > 0.6) continue;
      out.push([Math.round(x), Math.round(z)]);
    }
  }
  return out;
}

/* -------------------------------------------------------------------- report */

let failures = 0;
const reports = levels.map(report);
for (const entry of levels) {
  const r = reports.find((x) => x.name === entry.name);
  console.log(`\n=== ${r.name} — ${r.count} NPCs ===`);
  if (r.dupes.length) { console.log(`  DUPLICATE IDS: ${r.dupes.map((d) => `${d.id} x${d.n}`).join(', ')}`); failures += 1; }
  console.log(`floating: ${r.floating.length}, sunk: ${r.sunk.length}, clipped: ${r.clipped.length}, overlapping people: ${r.crowd.length}, blocked routes: ${r.routeHits.length}`);
  for (const f of r.floating) console.log(`  FLOAT ${f.id} gap=${f.gap} at ${f.at?.join(',')}`);
  for (const f of r.sunk) console.log(`  SUNK ${f.id} gap=${f.gap} at ${f.at?.join(',')}`);
  for (const f of r.clipped) console.log(`  CLIP ${f.id} in ${f.in}${f.pen ? ` pen=${f.pen}` : ''}`);
  for (const f of r.crowd) console.log(`  CROWD ${f.a} / ${f.b} ${f.d} m`);
  for (const f of r.routeHits) console.log(`  ROUTE ${f.id} blocked at ${f.at} by ${f.in}`);
  console.log(`coverage: ${r.grid.filled}/${r.grid.cellsX * r.grid.cellsZ} 12m cells hold someone`);
  for (let cz = r.grid.cellsZ - 1; cz >= 0; cz -= 1) {
    console.log(r.grid.counts[cz].map((n) => (n === 0 ? ' .' : String(Math.min(9, n)).padStart(2))).join(''));
  }
  const moved = settle(entry);
  console.log(`props shoved by an NPC: ${moved.length}${moved.length ? ' — ' + moved.slice(0, 10).map((m) => `${m.id} ${m.d}m (settles ${m.own}m alone)`).join(', ') : ''}`);
  const empty = lifeless(entry);
  console.log(`empty deck squares: ${empty.length}${empty.length ? ' — ' + empty.map((e) => `(${e[0]},${e[1]})`).join(' ') : ''}`);
  if (moved.length) failures += 1;
  if (r.floating.length || r.sunk.length || r.clipped.length || r.crowd.length || r.routeHits.length || r.dupes.length) failures += 1;
}

/* ------------------------------------------------- physical contact + likeness */

/** A body thrown at a bystander has to actually meet them, and the bystander must
 *  not move: a standing NPC is a solid person, not scenery you pass through. */
function contactCheck(entry) {
  const { world, level, name } = entry;
  const npc = level.props.find((p) => p.npc && !p.walk && p.water == null && !p.slide && !p.sit && !p.poolId);
  const at = npc.home.pos;
  const rag = createRagdoll(RAPIER, world, CONFIG);
  rag.hold({ x: at.x, y: 1.5, z: at.z + 1.6 }, 0);
  rag.setDynamic();
  rag.pushAir(0, 0, -5.5);
  const handles = new Set(npc.colliders.map((c) => c.handle));
  const before = npc.body.translation();
  let contacts = 0;
  const ev = new RAPIER.EventQueue(true);
  for (let i = 0; i < 90; i += 1) {
    world.step(ev);
    ev.drainCollisionEvents((h1, h2, started) => {
      if (started && (handles.has(h1) || handles.has(h2))) contacts += 1;
    });
  }
  const after = npc.body.translation();
  const moved = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z);
  console.log(`${name}: body thrown at ${npc.id} — ${contacts} contact(s), bystander moved ${moved.toFixed(2)} m`);
  if (!contacts) failures += 1;
  if (moved > 0.02) failures += 1;
  return contacts > 0;
}

/** Every wardrobe must bake a far stand-in, or a distant visitor is invisible. */
function lodCheck() {
  // the far bake paints a face onto a canvas, so this one only runs in a browser
  if (typeof document === 'undefined') {
    console.log('far stand-ins: not built headlessly (the face bake needs a canvas)');
    return;
  }
  const looks = [null, 'parkSwim', 'parkSwimF', 'parkKid', 'parkLifeguard', 'basketballHome', 'office'];
  let empty = 0;
  for (let i = 0; i < looks.length; i += 1) {
    const far = buildNpcFar(npcIdentity(i, 0, looks[i]));
    if (!far.children.length) { empty += 1; console.log(`  LOD EMPTY for ${looks[i] || 'default'} #${i}`); }
  }
  console.log(`far stand-ins: ${looks.length - empty}/${looks.length} wardrobes baked a pose`);
  if (empty) failures += 1;
}

/** The phone's share of the crowd still has to look like a park. */
function crowdShare() {
  for (const share of [1, 0.5, 0.35]) {
    const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
    world.timestep = h;
    const level = createParkLevel(RAPIER, world, { crowdDensity: share });
    const npcs = level.props.filter((p) => p.npc);
    console.log(`park crowd at ${Math.round(share * 100)}%: ${npcs.length} NPCs`);
    if (npcs.length < 60) failures += 1;
  }
}

contactCheck(levels[0]);
contactCheck(levels[1]);
lodCheck();
crowdShare();

if (failures === 0) console.log('\nOK: the cast stands on something, starts clear and has an open route');
else { console.log(`\n${failures} level check(s) need work`); process.exitCode = 1; }
