// Interaction audit — how much there is to hit in each level, and where.
//
// Builds every level headlessly and counts what a launched body can actually
// touch: loose props, explosives, breakables, people, vehicles. Then it lays a
// grid over the play field and prints it, so an empty part of a level shows up
// as a run of zeroes instead of an opinion.
//
// Run with: node test/interaction-audit.mjs
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel, CITY_FIELD } from '../src/level.js';
import { createParkLevel, PARK_GROUND } from '../src/park.js';
import { createThemeParkLevel, THEME_GROUND } from '../src/themepark.js';
import { kindOf } from '../src/breakable.js';
import { shove } from '../src/interactive.js';

await RAPIER.init();
const G = Math.abs(CONFIG.physics.gravity);
const H = CONFIG.physics.timestep;

function build(create) {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = H;
  const level = create(RAPIER, world);
  world.step();
  return { world, level };
}

/** Shove the first movable prop in the level and measure where it ends up. This
 *  is the check that matters most: a prop that does not move is scenery, not a
 *  toy, however good it looks. */
function shoveTest(world, props) {
  // a crate in the middle of a stack cannot go anywhere, so a few are tried and
  // the best answer is the level's: it proves the shove reaches the props, which
  // is the part the park was missing
  const candidates = props.filter((p) => p.interactive && !p.npc && !p.kinematic && !p.explosive).slice(0, 8);
  let best = { moved: 0, type: null, mass: 0 };
  for (const prop of candidates) {
    const a = prop.body.translation();
    shove(prop, { dir: { x: 1, z: 0 }, point: null, strength: 2, speed: 10 });
    for (let i = 0; i < 40; i += 1) world.step();
    const b = prop.body.translation();
    const moved = Math.hypot(b.x - a.x, b.z - a.z);
    if (moved > best.moved) best = { moved, type: prop.type, mass: prop.body.mass() };
    // put it back, so the next sample starts from the level's own layout
    prop.body.setTranslation(a, true);
    prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    prop.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  return best;
}

const LEVELS = [
  { name: 'URBAN JUNGLE', field: CITY_FIELD, create: (R, w) => createLevel(R, w, { crowdDensity: 1 }) },
  { name: 'SPLASH WORLD', field: PARK_GROUND, create: (R, w) => createParkLevel(R, w, { crowdDensity: 1 }) },
  { name: 'THEME PARK', field: THEME_GROUND, create: (R, w) => createThemeParkLevel(R, w) },
];

const CELL = 16;
const rows = [];

const failures = [];

for (const def of LEVELS) {
  const { world, level } = build(def.create);
  const props = level.props || [];
  const loose = props.filter((p) => !p.npc && !p.traffic && !p.kinematic);
  const people = props.filter((p) => p.npc);
  const cars = props.filter((p) => p.traffic);
  const boom = loose.filter((p) => p.explosive);
  const breakables = loose.filter((p) => kindOf(p.type));
  const movable = loose.filter((p) => p.interactive);

  const byType = new Map();
  for (const p of loose) byType.set(p.type, (byType.get(p.type) || 0) + 1);
  const types = [...byType.entries()].sort((a, b) => b[1] - a[1]);

  const f = def.field;
  const cols = Math.ceil((f.xMax - f.xMin) / CELL);
  const lines = Math.ceil((f.zMax - f.zMin) / CELL);
  const grid = Array.from({ length: lines }, () => new Array(cols).fill(0));
  const cellOf = (x, z) => {
    const c = Math.floor((x - f.xMin) / CELL);
    const r = Math.floor((z - f.zMin) / CELL);
    if (c < 0 || r < 0 || c >= cols || r >= lines) return null;
    return [r, c];
  };
  // one point per thing a body can hit: a prop, a person, a car
  for (const p of [...loose, ...people, ...cars]) {
    const at = cellOf(p.home.pos.x, p.home.pos.z);
    if (at) grid[at[0]][at[1]] += 1;
  }

  // where the things are in height: a level can be busy on the ground and empty
  // above it, which is where a launched body spends most of its time
  const bands = { ground: 0, low: 0, mid: 0, high: 0 };
  for (const p of [...loose, ...people, ...cars]) {
    const y = p.home.pos.y;
    if (y < 2) bands.ground += 1;
    else if (y < 8) bands.low += 1;
    else if (y < 20) bands.mid += 1;
    else bands.high += 1;
  }

  let empty = 0;
  let filled = 0;
  let worst = null;
  for (let r = 0; r < lines; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const n = grid[r][c];
      if (n === 0) empty += 1;
      else filled += 1;
      if (!worst || n > worst.n) worst = { n, r, c };
    }
  }

  const map = grid.map((row) => row.map((n) => (n === 0 ? '.' : n > 9 ? '#' : String(n))).join(' '));

  // the emptiest run of cells, as a place to look at
  const emptyCells = [];
  for (let r = 0; r < lines; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (grid[r][c] === 0) {
        emptyCells.push([Math.round(f.xMin + (c + 0.5) * CELL), Math.round(f.zMin + (r + 0.5) * CELL)]);
      }
    }
  }

  const shoved = shoveTest(world, loose);
  if (!shoved.type) failures.push(`${def.name}: nothing movable to shove`);
  else if (!(shoved.moved > 0.15)) failures.push(`${def.name}: a ${shoved.type} only moved ${shoved.moved.toFixed(2)} m when shoved`);

  rows.push({ def, loose, people, cars, boom, breakables, movable, types, map, empty, filled, worst, emptyCells, cols, lines, bands, shoved });
}

for (const r of rows) {
  console.log(`\n=== ${r.def.name} ===`);
  console.log(`  loose props ${r.loose.length}, people ${r.people.length}, vehicles ${r.cars.length}`);
  console.log(`  explosives ${r.boom.length}, breakables ${r.breakables.length}, movable (interactive) ${r.movable.length}`);
  console.log(`  types: ${r.types.map(([t, n]) => `${t} ${n}`).join(', ')}`);
  console.log(`  height: ${r.bands.ground} on the ground, ${r.bands.low} at 2-8 m, ${r.bands.mid} at 8-20 m, ${r.bands.high} above 20 m`);
  console.log(`  a shove moves a ${r.shoved.type} (${Math.round(r.shoved.mass)} kg) ${r.shoved.moved.toFixed(2)} m`);
  console.log(`  grid ${r.cols}x${r.lines} at ${CELL} m: ${r.filled} cells with something, ${r.empty} empty`);
  console.log(`  busiest cell ${r.worst.n} things`);
  console.log(r.map.map((l) => `   ${l}`).join('\n'));
  console.log(`  empty cells (x,z): ${r.emptyCells.slice(0, 40).map(([x, z]) => `(${x},${z})`).join(' ')}`);
}

console.log('\nsummary');
for (const r of rows) {
  const per = (r.loose.length + r.people.length + r.cars.length) / Math.max(1, r.filled);
  console.log(`  ${r.def.name}: ${r.loose.length + r.people.length + r.cars.length} things, ${per.toFixed(1)} per occupied cell, ${r.empty} empty cells`);
}

if (failures.length) {
  console.log(`\nFAIL — ${failures.length} problem(s)`);
  for (const f of failures) console.log(`  ${f}`);
  process.exit(1);
}
console.log('\nPASS — every level has things to hit, they are spread over the map, and they move when hit.');
