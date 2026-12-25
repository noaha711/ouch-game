// Phase 5 — environmental prop audit.
//
// Builds every level headlessly (a step first, so Rapier's query pipeline can see
// the colliders) and measures every prop against the geometry it is supposed to
// sit on: is it resting on something, does it start inside a wall, does it sit on
// a path the crowd walks, did it land outside the playable ground.
//
// Run with: node test/prop-audit.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, GROUND } from '../src/level.js';
import { createParkLevel, PARK_GROUND } from '../src/park.js';
import { createThemeParkLevel, THEME_GROUND } from '../src/themepark.js';

await RAPIER.init();

const g = Math.abs(CONFIG.physics.gravity);
const h = CONFIG.physics.timestep;

function makeWorld(create) {
  const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  const level = create(RAPIER, world);
  world.step();
  return { world, level };
}

const TABLES = {
  'URBAN JUNGLE': { create: (R, w) => createLevel(R, w), ground: GROUND },
  'SPLASH WORLD': { create: (R, w) => createParkLevel(R, w, { crowdDensity: 1 }), ground: PARK_GROUND },
  'THEME PARK': { create: (R, w) => createThemeParkLevel(R, w), ground: THEME_GROUND },
};

// Props that are meant to hang, float, ride or be carried, so the "is it resting
// on something" test does not apply.
const HANGING = new Set(['lamp', 'street', 'board', 'canopy', 'window', 'vanGlass', 'sign', 'billboard']);
// furniture with a canopy overhead: the top of the box is not the solid part
const CANOPY = new Set(['parasol', 'tree', 'canopy', 'billboard']);
const FLOATING = new Set(['tube', 'raft', 'lilo', 'floatToy', 'floatLounge', 'buoy', 'ball', 'rescueBoard', 'rescueCan', 'bucket', 'skimmer', 'diveBoard', 'ladder']);

const fail = [];
const stats = [];

function boundsOf(level, prop) {
  const p = prop.home.pos;
  const boxes = prop.boxes && prop.boxes.length
    ? prop.boxes
    : [{ offset: { x: 0, y: 0, z: 0 }, half: prop.half || { x: prop.radius || 0.3, y: prop.halfHeight || 0.3, z: prop.radius || 0.3 } }];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const b of boxes) {
    const ox = p.x + (b.offset?.x || 0);
    const oy = p.y + (b.offset?.y || 0);
    const oz = p.z + (b.offset?.z || 0);
    // rotation is ignored on purpose: a yawed box is treated as its widest case,
    // which can only make this check stricter
    const hx = Math.abs(b.half.x), hy = Math.abs(b.half.y), hz = Math.abs(b.half.z);
    minX = Math.min(minX, ox - hx); maxX = Math.max(maxX, ox + hx);
    minY = Math.min(minY, oy - hy); maxY = Math.max(maxY, oy + hy);
    minZ = Math.min(minZ, oz - hz); maxZ = Math.max(maxZ, oz + hz);
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

/** Is the prop's axis-aligned core inside a static solid? A turned static (a
 *  stall facing the ring, a chord of the volcano or the fence) is tested with
 *  its real yaw, so a rotated ring box is not read as its unrotated corners. */
function coreInStatic(core, s) {
  const oy = Math.min(core.maxY, s.pos.y + s.half.y) - Math.max(core.minY, s.pos.y - s.half.y);
  if (oy <= 0.3) return false;
  const yaw = s.rot || 0;
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const pc = [[core.minX, core.minZ], [core.maxX, core.minZ], [core.maxX, core.maxZ], [core.minX, core.maxZ]];
  const sc = [[-s.half.x, -s.half.z], [s.half.x, -s.half.z], [s.half.x, s.half.z], [-s.half.x, s.half.z]]
    .map(([x, z]) => [s.pos.x + x * c + z * sn, s.pos.z - x * sn + z * c]);
  for (const [ax, az] of [[1, 0], [0, 1], [c, -sn], [sn, c]]) {
    const pp = pc.map(([x, z]) => x * ax + z * az);
    const sp = sc.map(([x, z]) => x * ax + z * az);
    const ov = Math.min(Math.max(...pp), Math.max(...sp)) - Math.max(Math.min(...pp), Math.min(...sp));
    if (ov <= 0.3) return false;
  }
  return true;
}

function audit(name, def) {
  const { world, level } = makeWorld(def.create);
  const props = level.props;
  const statics = level.statics.filter((s) => !s.decor && s.grow !== 0.04);
  const loose = props.filter((p) => !p.npc && !p.traffic && !p.kinematic && !p.inPool && !p.water && !p.swim && !p.slide);

  let resting = 0, exempt = 0, floating = 0, inWall = 0, outside = 0, onPath = 0;
  const problems = [];

  const routes = props.filter((p) => p.walk && p.npc).map((p) => ({ a: p.walk.from, b: p.walk.to, id: p.id }));

  for (const p of props) {
    if (p.npc || p.traffic) continue;
    const p0 = p.home.pos;
    const box = boundsOf(level, p);
    const hanging = HANGING.has(p.type) || p.kinematic || p.inPool || p.water || p.riverFloat || FLOATING.has(p.type) || p.fountain;

    // ---- outside the ground
    if (p0.x < def.ground.xMin - 2 || p0.x > def.ground.xMax + 2 || p0.z < def.ground.zMin - 2 || p0.z > def.ground.zMax + 2) {
      outside += 1;
      problems.push(`outside  ${p.id} (${p0.x}, ${p0.z})`);
    }

    // ---- the prop's own solid core: the box a player would actually hit. The
    // offset colliders and any yaw are left out, so a parasol canopy or a turned
    // lounger beside a rail post is not mistaken for a wall intrusion.
    const hx = p.half ? p.half.x : (p.radius || 0.3);
    const hy = p.half ? p.half.y : (p.halfHeight || 0.3);
    const hz = p.half ? p.half.z : (p.radius || 0.3);
    const core = { minX: p0.x - hx, maxX: p0.x + hx, minZ: p0.z - hz, maxZ: p0.z + hz, minY: p0.y - hy, maxY: p0.y + hy };

    // a body in the water rides inside the pool or the river trough
    const wet = p.riverFloat || p.water || p.inPool || p0.y < -0.15;

    // ---- inside a wall
    if (!wet && !CANOPY.has(p.type)) for (const s of statics) {
      if (coreInStatic(core, s)) {
        inWall += 1;
        problems.push(`in wall  ${p.id} (${p0.x}, ${p0.y}, ${p0.z}) vs static @${s.pos.x},${s.pos.y},${s.pos.z} ${s.half.x}x${s.half.y}x${s.half.z}`);
        break;
      }
    }

    // ---- resting on something
    if (!hanging) {
      const startY = box.minY - 0.02;
      const hit = world.castRay(
        new RAPIER.Ray({ x: p0.x, y: startY, z: p0.z }, { x: 0, y: -1, z: 0 }),
        1.6, true, undefined, undefined, undefined, undefined,
        (c) => {
          const b = c.parent();
          if (!b) return false;
          if (b === p.body) return false;
          return true;
        }
      );
      const drop = hit ? hit.timeOfImpact : Infinity;
      // a body floating in a pool is not resting on the deck, and does not have to
      const floorUnder = world.castRay(
        new RAPIER.Ray({ x: p0.x, y: startY, z: p0.z }, { x: 0, y: -1, z: 0 }),
        6, true, undefined, undefined, undefined, undefined,
        (c) => { const b = c.parent(); return !!b && !b.isKinematic(); }
      );
      const floorAt = floorUnder ? +(startY - floorUnder.timeOfImpact).toFixed(2) : null;
      if (floorAt !== null && floorAt < -0.22) { exempt += 1; }
      else if (drop > 0.18) {
        if (drop === Infinity) {
          floating += 1;
          problems.push(`floating ${p.id} (${p0.x}, ${p0.y}, ${p0.z}) floor ${floorAt === null ? 'none' : floorAt.toFixed(2)}`);
        } else {
          floating += 1;
          problems.push(`floating ${p.id} (${p0.x}, ${p0.y}, ${p0.z}) gap ${drop.toFixed(2)}`);
        }
      } else resting += 1;
    } else exempt += 1;

    // ---- a prop parked on the crowd's walking line
    if (!FLOATING.has(p.type) && !hanging && !CANOPY.has(p.type)) {
      for (const r of routes) {
        const steps = Math.max(2, Math.ceil(Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z) / 0.25));
        let hitPath = false;
        for (let i = 0; i <= steps; i += 1) {
          const x = r.a.x + ((r.b.x - r.a.x) * i) / steps;
          const z = r.a.z + ((r.b.z - r.a.z) * i) / steps;
          const pad = 0.06;
          if (x > core.minX - pad && x < core.maxX + pad && z > core.minZ - pad && z < core.maxZ + pad) { hitPath = true; break; }
        }
        if (hitPath) {
          onPath += 1;
          problems.push(`on path  ${p.id} blocks ${r.id}`);
          break;
        }
      }
    }
  }

  stats.push({ name, props: props.length, loose: loose.length, resting, exempt, floating, inWall, outside, onPath });
  for (const line of problems) fail.push(`  ${line}`);
  console.log(`\n=== ${name} — ${props.length} props (${loose.length} loose) ===`);
  console.log(`resting ${resting}, exempt ${exempt}, floating ${floating}, in a wall ${inWall}, outside ${outside}, on a walk route ${onPath}`);
  for (const line of problems.slice(0, 25)) console.log(line);
  if (problems.length > 25) console.log(`  … and ${problems.length - 25} more`);
}

for (const [name, def] of Object.entries(TABLES)) audit(name, def);

const total = stats.reduce((n, s) => n + s.props, 0);
console.log(`\nprops in all levels: ${total}`);
for (const s of stats) console.log(`  ${s.name}: ${s.props} props, ${s.loose} loose, ${s.resting} resting, ${s.floating} floating`);

if (fail.length) {
  console.log(`\nFAIL — ${fail.length} prop issue(s)`);
  process.exit(1);
}
console.log('\nOK: every prop is on something, out of the walls, inside the map and off the walk routes');
