// Launch checks for the water park: the sling needs room around it, a clear
// first stretch of air, enough range to make a flight of it, and plenty of
// things to hit on the way out.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createParkLevel, POOLS, PARK_GROUND } from '../src/park.js';
import { aimSpeed, aimDirection, pouchOrigin, launchScale, flightPath } from '../src/aim.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.log('  FAIL:', msg);
};

const g = Math.abs(CONFIG.physics.gravity);
const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createParkLevel(RAPIER, world);
const origin = CONFIG.launch.origin;
const cfg = CONFIG.launch;
// the park's sling is given a stronger band than the street's
const SCALE = launchScale('waterpark');
if (!(SCALE > 1)) fail(`the water park is not given a stronger sling (scale ${SCALE})`);

// ---------------------------------------------------------------- helpers
/** Free distance from the launcher to a static box, in the deck plane. */
function gapToBox(x, z, s) {
  const dx = Math.max(0, Math.abs(x - s.pos.x) - s.half.x);
  const dz = Math.max(0, Math.abs(z - s.pos.z) - s.half.z);
  return Math.hypot(dx, dz);
}
/** Caught by a solid box at a point, with a little body radius. */
function hitsStatic(p, radius = 0.5) {
  for (const s of level.statics) {
    if (s.decor) continue;
    if (s.pos.y + s.half.y < 0.35) continue;
    if (Math.abs(p.x - s.pos.x) < s.half.x + radius
      && Math.abs(p.z - s.pos.z) < s.half.z + radius
      && Math.abs(p.y - s.pos.y) < s.half.y + radius) return s;
  }
  return null;
}
/** The arc a launch actually follows: speed, aim, and gravity. */
function arc(power, yaw, pitch, steps = 240) {
  const start = pouchOrigin(power, yaw, pitch);
  const dir = aimDirection(yaw, pitch);
  const v = aimSpeed(power, SCALE);
  const pts = [];
  let x = start.x;
  let y = start.y;
  let z = start.z;
  let vy = dir.y * v;
  const vx = dir.x * v;
  const vz = dir.z * v;
  const h = 0.02;
  for (let i = 0; i < steps; i += 1) {
    pts.push({ x, y, z, t: i * h });
    x += vx * h;
    z += vz * h;
    y += vy * h;
    vy -= g * h;
    // stop when it comes back down to the deck
    if (y <= 0.88 && vy < 0) break;
  }
  return pts;
}

// --- 1. room to stand and swing ----------------------------------------------
const CLEAR = 7;
let nearest = null;
for (const s of level.statics) {
  if (s.decor) continue;
  if (s.pos.y + s.half.y < 0.35) continue;
  const d = gapToBox(origin.x, origin.z, s);
  if (!nearest || d < nearest.d) nearest = { d, s };
}
if (nearest && nearest.d < CLEAR) {
  fail(`a static sits ${nearest.d.toFixed(1)} m from the launcher (need ${CLEAR} m): box at ${nearest.s.pos.x}, ${nearest.s.pos.z}`);
}
let nearestProp = null;
for (const p of level.props) {
  const d = Math.hypot(p.home.pos.x - origin.x, p.home.pos.z - origin.z);
  if (!nearestProp || d < nearestProp.d) nearestProp = { d, id: p.id };
}
if (nearestProp && nearestProp.d < 5) {
  fail(`prop ${nearestProp.id} starts ${nearestProp.d.toFixed(1)} m from the launcher`);
}
console.log(`launcher clearance: nearest static ${nearest ? nearest.d.toFixed(1) : '-'} m, nearest prop ${nearestProp ? nearestProp.d.toFixed(1) : '-'} m`);

// --- 2. nothing in the first stretch of air ----------------------------------
const yaws = [-cfg.yawRange, -cfg.yawRange / 2, 0, cfg.yawRange / 2, cfg.yawRange];
const pitches = [cfg.pitchBase - cfg.pitchSpread, cfg.pitchBase, cfg.pitchBase + cfg.pitchSpread * 0.6];
let blocked = 0;
for (const power of [0.55, 0.8, 1]) {
  for (const yaw of yaws) {
    for (const pitch of pitches) {
      const pts = arc(power, yaw, pitch);
      for (const p of pts) {
        if (p.t > 0.6) break;             // the first ~10 m of flight
        const hit = hitsStatic(p);
        if (hit) {
          blocked += 1;
          fail(`a ${power > 0.9 ? 'full' : 'medium'} launch at yaw ${yaw.toFixed(2)} hits a static ${hit.pos.x}, ${hit.pos.z} after ${p.t.toFixed(2)} s`);
          break;
        }
      }
    }
  }
}
console.log(`clear launch corridors: ${45 - blocked}/45 aim combinations`);

// --- 3. range: a full launch has to cross the park ---------------------------
const maxReach = (() => {
  let best = 0;
  for (let yaw = -cfg.yawRange; yaw <= cfg.yawRange; yaw += 0.05) {
    for (let pitch = cfg.pitchMin; pitch <= cfg.pitchMax; pitch += 0.02) {
      const pts = arc(1, yaw, pitch);
      const last = pts[pts.length - 1];
      const d = Math.hypot(last.x - origin.x, last.z - origin.z);
      best = Math.max(best, d);
    }
  }
  return best;
})();
const eastFence = PARK_GROUND.xMax - origin.x;
console.log(`full-pull reach: ${maxReach.toFixed(1)} m (park runs ${eastFence.toFixed(0)} m east of the sling)`);
if (maxReach < 145) fail(`a full pull only reaches ${maxReach.toFixed(1)} m, too short to cross the park`);
if (maxReach > eastFence - 5) fail(`a full pull reaches ${maxReach.toFixed(1)} m, past the east fence at ${eastFence.toFixed(0)} m`);

// the arc the game actually draws and flies: same damping as the physics, and
// it has to fit inside the ladder's time budget or the trail is cut short
const drawn = flightPath(pouchOrigin(1, 0, cfg.pitchBase), 1, 0, cfg.pitchBase, SCALE);
const drawnRange = Math.hypot(drawn.x - origin.x, drawn.z - origin.z);
console.log(`drawn full pull (damped, level aim): ${drawnRange.toFixed(1)} m in ${drawn.t.toFixed(2)} s`);
if (drawnRange < 100) fail(`the drawn full pull only carries ${drawnRange.toFixed(1)} m`);
if (drawn.t > cfg.arcMaxTime) fail(`the drawn arc needs ${drawn.t.toFixed(2)} s, past arcMaxTime ${cfg.arcMaxTime}`);
const lofted = flightPath(pouchOrigin(1, 0, cfg.pitchMax), 1, 0, cfg.pitchMax, SCALE);
if (lofted.t > cfg.arcMaxTime) fail(`a steep park shot needs ${lofted.t.toFixed(2)} s, past arcMaxTime ${cfg.arcMaxTime}`);

// --- 4. how many attractions sit in the aim envelope -------------------------
const reached = [];
for (const p of POOLS) {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  const dx = cx - origin.x;
  const dz = cz - origin.z;
  const dist = Math.hypot(dx, dz);
  const yaw = Math.atan2(dz, dx);
  if (Math.abs(yaw) <= cfg.yawRange && dist <= maxReach * 0.98) reached.push({ id: p.id, dist });
}
console.log(`pools a full pull can aim at: ${reached.length} (${reached.map((r) => r.id).join(', ')})`);
if (reached.length < 6) fail(`only ${reached.length} pools are inside the aim envelope`);

// --- 5. something to hit on the way out --------------------------------------
let midProps = 0;
for (const p of level.props) {
  const dx = p.home.pos.x - origin.x;
  const dz = p.home.pos.z - origin.z;
  const dist = Math.hypot(dx, dz);
  const yaw = Math.atan2(dz, dx);
  if (dist > 8 && dist < 55 && Math.abs(yaw) < cfg.yawRange && !p.npc) midProps += 1;
}
console.log(`loose props in the first 55 m of the aim cone: ${midProps}`);
if (midProps < 25) fail(`only ${midProps} props to collide with downrange`);

// --- 6. the park is big enough for the throw ---------------------------------
const spanX = PARK_GROUND.xMax - PARK_GROUND.xMin;
const spanZ = PARK_GROUND.zMax - PARK_GROUND.zMin;
console.log(`park: ${spanX} m x ${spanZ} m`);
if (spanX < 120 || spanZ < 90) fail(`the park is only ${spanX} x ${spanZ} m`);
if (maxReach < spanX * 0.62) fail('a full pull covers less than 62% of the park');

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('OK: room to swing, clear air, real range and plenty to hit');
