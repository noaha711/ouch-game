// Each level's sling is tuned to the length of its own map. This checks the four
// of them against the ground each one plays on: a plain full pull has to land
// inside the fence and past the last ride, the arc has to be tall enough to be a
// throw and short enough to be readable, and a wild angled pull must still be
// able to leave the map so the edge of the world is reachable.
import { CONFIG } from '../src/config.js';
import { flightPath, launchScale, aimSpeed } from '../src/aim.js';
import { CITY_FIELD } from '../src/level.js';
import { PARK_GROUND } from '../src/park.js';
import { THEME_HUB } from '../src/themepark.js';
import { DAILY_GROUND } from '../src/dailyArena.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const L = CONFIG.launch;

/** Where the sling stands on a level: the street's own origin unless the level
 *  carries its machine somewhere else. A level may also stand it up high, on a
 *  tower, which adds to the throw. */
const slingAt = (id) => (L.levelSling && L.levelSling[id]) || L.origin;
const slingX = (id) => slingAt(id).x;
const slingY = (id) => slingAt(id).y;

/** The arc a full pull draws, sampled, with its apex. */
function fullPull(id, yaw = 0, pitch = L.pitchBase) {
  const x = slingX(id);
  const origin = { x, y: slingY(id), z: L.origin.z };
  const path = flightPath(origin, 1, yaw, pitch, launchScale(id));
  let apex = origin.y;
  const steps = 60;
  for (let i = 0; i <= steps; i += 1) apex = Math.max(apex, path.at((path.t * i) / steps).y);
  return {
    reach: Math.hypot(path.x - origin.x, path.z - origin.z),
    x: path.x,
    z: path.z,
    apex,
    time: path.t,
  };
}

// The edge each level ends at, measured from that level's own sling. The theme
// park is round, so its edge is the fence radius round the hub, and the OOB line
// sits three metres outside it.
const EDGE = {
  downtown: CITY_FIELD.xMax - slingX('downtown'),
  waterpark: PARK_GROUND.xMax - slingX('waterpark'),
  themepark: THEME_HUB.x + 117 - slingX('themepark'),
  daily: DAILY_GROUND.xMax - slingX('daily'),
};
// What a full pull has to reach on each map: past the last ride, not the fence.
const NEED = { downtown: 60, waterpark: 145, themepark: 85, daily: 16 };
// The height of the invisible wall on each level's edge. A shot that peaks above
// it can leave the map, so the wall has to stand taller than any arc.
const WALL = { downtown: 200, waterpark: 200, themepark: 200, daily: 200 };
// How far a 10% pull may land: a hop in front of the sling, on that map.
const HOP_MAX = { downtown: 12, waterpark: 18, themepark: 20, daily: 10 };

console.log('level       sling   scale   v100   v010   reach   hop   half   apex   edge   arc');
for (const id of ['downtown', 'waterpark', 'themepark', 'daily']) {
  const scale = launchScale(id);
  const shot = fullPull(id);
  const edge = EDGE[id];
  const origin = { x: slingX(id), y: slingY(id), z: L.origin.z };
  const reachAt = (p) => {
    const path = flightPath(origin, p, 0, L.pitchBase, scale);
    return Math.hypot(path.x - origin.x, path.z - origin.z);
  };
  const hop = reachAt(0.1);
  const half = reachAt(0.5);
  console.log(
    `${id.padEnd(10)} ${String(slingX(id)).padStart(6)} ${scale.toFixed(2).padStart(6)}` +
    ` ${aimSpeed(1, scale).toFixed(1).padStart(6)} ${aimSpeed(0.1, scale).toFixed(1).padStart(6)}` +
    ` ${shot.reach.toFixed(0).padStart(6)} ${hop.toFixed(0).padStart(6)} ${half.toFixed(0).padStart(6)}` +
    ` ${shot.apex.toFixed(0).padStart(6)} ${edge.toFixed(0).padStart(6)} ${shot.time.toFixed(1).padStart(5)}`
  );
  // the bottom of the pull is a hop that lands just in front of the sling. The
  // theme park's sling stands 14 m up a tower, so its hop rolls a little further.
  const hopMax = HOP_MAX[id];
  if (!(hop >= 3 && hop <= hopMax)) fail(`${id}: a 10% pull lands ${hop.toFixed(1)} m out, so the bottom of the drag is not a short hop`);
  // the middle of the pull is roughly the middle of the map
  const share = half / shot.reach;
  if (!(share >= 0.28 && share <= 0.72)) fail(`${id}: a 50% pull reaches ${(share * 100).toFixed(0)}% of the full range`);
  // and no pull clears the level's own wall, not even one aimed straight up
  const steep = fullPull(id, 0, L.pitchMax);
  if (steep.apex > WALL[id]) fail(`${id}: a steep pull peaks at ${steep.apex.toFixed(0)} m, above the ${WALL[id]} m wall`);
  if (shot.apex > WALL[id]) fail(`${id}: a full pull peaks at ${shot.apex.toFixed(0)} m, above the ${WALL[id]} m wall`);
  // it must land inside the level, with a few metres of grass to spare
  if (shot.reach > edge - 3) fail(`${id}: a full pull lands ${shot.reach.toFixed(0)} m out, past the edge at ${edge.toFixed(0)} m`);
  // and it must be worth pulling: past the last ride, not the first one
  if (shot.reach < NEED[id]) fail(`${id}: a full pull only reaches ${shot.reach.toFixed(0)} m, short of the ${NEED[id]} m this map needs`);
  // the arc has to be a throw, not a skim, and it has to fit the aim ladder's clock.
  // Its height is read from the sling, so a sling on a tower does not count its
  // own deck as part of the arc.
  const rise = shot.apex - slingY(id);
  if (shot.time > L.arcMaxTime) fail(`${id}: the full arc needs ${shot.time.toFixed(1)} s, past arcMaxTime ${L.arcMaxTime}`);
  if (rise < 3) fail(`${id}: the full arc only rises ${rise.toFixed(0)} m above the sling`);
  if (rise > 45) fail(`${id}: the full arc rises ${rise.toFixed(0)} m above the sling, too high to read on a phone`);
}

// a half pull has to be a real, shorter shot on every map, not the same throw
for (const id of ['downtown', 'waterpark', 'themepark', 'daily']) {
  const origin = { x: slingX(id), y: slingY(id), z: L.origin.z };
  const half = flightPath(origin, 0.5, 0, L.pitchBase, launchScale(id));
  const reach = Math.hypot(half.x - origin.x, half.z - origin.z);
  const full = fullPull(id).reach;
  if (!(reach < full - 8)) fail(`${id}: a half pull reaches ${reach.toFixed(0)} m against ${full.toFixed(0)} m at full`);
}

// A hard sideways pull has to land inside the fence as well: the wall is there to
// keep the run on the map, not to be a target to clear. The park is a circle, so
// the edge is measured from the hub, not from the sling's own lane.
{
  const side = fullPull('themepark', L.yawRange);
  const sideR = Math.hypot(side.x - THEME_HUB.x, side.z - THEME_HUB.z);
  if (!(sideR < 114)) {
    fail(`at full yaw a theme park pull lands ${sideR.toFixed(0)} m from the hub, outside the fence at 114 m`);
  }
  const straight = fullPull('themepark');
  if (!(straight.x < THEME_HUB.x + 114)) {
    fail(`a straight theme park pull lands at x ${straight.x.toFixed(0)}, outside the fence at x ${THEME_HUB.x + 114}`);
  }
  console.log(`theme park: straight full pull lands at x ${straight.x.toFixed(0)} (fence x ${THEME_HUB.x + 114}), hard yaw lands ${sideR.toFixed(0)} m from the hub (fence 114)`);
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('OK: every level throws the right distance and height for its own map');
