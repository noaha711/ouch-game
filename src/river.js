// The lazy river, as data. One long closed channel that runs the length of the
// park: up the east promenade past the family pool, west along the back of the
// food court, round the landing pool and down the main-pool terrace, then east
// again along the south lawn under the kiddie cove. It is the park's spine — the
// one feature every district sits on the bank of.
//
// Everything the rest of the game needs about the river lives here — the path,
// the nearest point on it, the direction of travel, the speed of the water and
// where the deck has to be cut — so the level, the physics and the tests all read
// the same source.

/** Channel width and depth, the current, and the waypoints of the loop. `width`
 *  is the water's width; the coping and the deck sit outside it. */
export const RIVER = {
  width: 3.4,
  surface: -0.28,
  floor: -1.45,        // deep enough that a floating body never drags on it
  coping: 0.24,
  wall: 0.32,          // the concrete lip between water and deck
  speed: 1.75,         // metres per second on a still stretch
  sample: 0.9,         // metres between path samples

  // The circuit, counter-clockwise: [x, z] control points for a centripetal
  // Catmull-Rom, so every bend is a real bend instead of a corner. The order is
  // the direction of the current — up the east side, west along the north, down
  // the west side and east along the south.
  ring: [
    [137.5, -48],
    [137.5, -26],
    [137.5, -8],
    [137.5, 8],
    [137.5, 18],
    [135.8, 25.5],   // the north-east corner, beside the play area
    [131.5, 30.6],
    [125.0, 33.0],
    [114.0, 33.4],   // the north promenade, behind the food court
    [100.0, 33.0],
    [88.0, 32.8],
    [78.0, 32.4],
    [70.0, 31.0],
    [65.0, 28.6],    // the bend round the landing pool
    [61.4, 24.6],
    [58.2, 21.2],
    [53.4, 18.9],
    [50.4, 15.5],
    [49.9, 10.0],    // the main-pool terrace, between the pool and the lagoon
    [50.3, 0.0],
    [49.8, -12.0],
    [50.2, -24.0],
    [49.9, -36.0],
    [50.5, -43.0],
    [52.5, -50.0],   // the south-west turn
    [57.0, -54.5],
    [64.0, -56.8],
    [74.0, -57.3],   // the south lawn, under the kiddie cove
    [88.0, -57.5],
    [102.0, -57.3],
    [114.0, -56.5],
    [124.0, -54.5],
    [131.0, -51.5],
  ],

  // Sections of the loop where the water runs faster: fractions of the loop,
  // how long each one is, and how much it multiplies the base speed.
  boosts: [
    { s: 0.09, len: 0.05, mul: 0.7 },
    { s: 0.40, len: 0.05, mul: 0.55 },
    { s: 0.62, len: 0.05, mul: 0.65 },
    { s: 0.86, len: 0.05, mul: 0.6 },
  ],
  // Gentle spouts along the banks: they pulse, and while they are up they push
  // the water (and whatever floats in it) along a little harder.
  spouts: [
    { s: 0.20, side: 1, mul: 1.5, period: 6.5, on: 2.4 },
    { s: 0.36, side: -1, mul: 1.35, period: 7.4, on: 2.0 },
    { s: 0.68, side: 1, mul: 1.45, period: 5.9, on: 2.2 },
    { s: 0.92, side: -1, mul: 1.4, period: 7.1, on: 2.1 },
  ],
  // Where the water is calm enough to climb out: gaps in the wall with a step.
  // `at` is the deck point on the bank the step belongs to.
  exits: [
    { at: [137.5, -20], side: 1 },
    { at: [122, 33], side: 1 },
    { at: [49.9, -28], side: 1 },
    { at: [100, -57], side: 1 },
  ],
  // Footbridges over the channel, where the park's promenades cross: each one
  // is a deck you walk over, with steps down to the banks at both ends.
  bridges: [
    { at: [137.5, 9] },     // the promenade out to the wave beach
    { at: [49.9, 13.5] },   // the main pool's sun terrace
    { at: [49.9, -18] },    // the main pool's south terrace
    { at: [70, 33] },       // the central deck to the slide yard's west end
    { at: [118, 33] },      // the play area to the slide yard's east end
  ],
};

/** A closed centripetal Catmull-Rom through the ring's control points. The
 *  centripetal parameterisation is the one that never loops back on itself, so a
 *  control point placed close to a bank tightens the bend instead of kinking it. */
function loopPoints() {
  const pts = RIVER.ring;
  const n = pts.length;
  const knot = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3, 0.5);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const t0 = 0;
    const t1 = t0 + knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    // enough samples that the resampler never sees a long chord
    const steps = Math.max(3, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.1));
    for (let j = 0; j < steps; j += 1) {
      const t = t1 + (t2 - t1) * (j / steps);
      const ax = ((t1 - t) / (t1 - t0)) * p0[0] + ((t - t0) / (t1 - t0)) * p1[0];
      const az = ((t1 - t) / (t1 - t0)) * p0[1] + ((t - t0) / (t1 - t0)) * p1[1];
      const bx = ((t2 - t) / (t2 - t1)) * p1[0] + ((t - t1) / (t2 - t1)) * p2[0];
      const bz = ((t2 - t) / (t2 - t1)) * p1[1] + ((t - t1) / (t2 - t1)) * p2[1];
      const cx = ((t3 - t) / (t3 - t2)) * p2[0] + ((t - t2) / (t3 - t2)) * p3[0];
      const cz = ((t3 - t) / (t3 - t2)) * p2[1] + ((t - t2) / (t3 - t2)) * p3[1];
      const dx = ((t2 - t) / (t2 - t0)) * ax + ((t - t0) / (t2 - t0)) * bx;
      const dz = ((t2 - t) / (t2 - t0)) * az + ((t - t0) / (t2 - t0)) * bz;
      const ex = ((t3 - t) / (t3 - t1)) * bx + ((t - t1) / (t3 - t1)) * cx;
      const ez = ((t3 - t) / (t3 - t1)) * bz + ((t - t1) / (t3 - t1)) * cz;
      out.push({
        x: ((t2 - t) / (t2 - t1)) * dx + ((t - t1) / (t2 - t1)) * ex,
        z: ((t2 - t) / (t2 - t1)) * dz + ((t - t1) / (t2 - t1)) * ez,
      });
    }
  }
  return out;
}

/**
 * Walk the channel once, in the direction of the current, and return evenly
 * spaced samples. Each carries the point, the unit tangent, and the unit normal
 * that always points to the same side of the water.
 */
export function riverPath() {
  const dense = loopPoints();
  const step = RIVER.sample;
  // resample the smoothed loop at an even spacing, in the direction of travel
  const pts = [];
  let carry = 0;
  const push = (x, z) => pts.push({ x, z, t: { x: 1, z: 0 }, n: { x: 0, z: 1 } });
  for (let i = 0; i < dense.length; i += 1) {
    const a = dense[i];
    const b = dense[(i + 1) % dense.length];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    let d = carry;
    while (d < seg) {
      const t = d / seg;
      push(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
      d += step;
    }
    carry = d - seg;
  }
  // tangents from the resampled points themselves, so they stay smooth round turns
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[(i - 1 + pts.length) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    pts[i].t = { x: dx / len, z: dz / len };
    pts[i].n = { x: -dz / len, z: dx / len };
  }
  // arc length of each sample, and the loop's total
  let total = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    a.s = total;
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return { pts, length: total, step: total / pts.length };
}

const path = () => cached;
let cached = null;
cached = riverPath();

/** The channel's footprint: the box the water and its walls live in. */
export function riverBounds(pad = 0) {
  const half = RIVER.width / 2 + RIVER.wall + pad;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const p of cached.pts) {
    x0 = Math.min(x0, p.x - half);
    x1 = Math.max(x1, p.x + half);
    z0 = Math.min(z0, p.z - half);
    z1 = Math.max(z1, p.z + half);
  }
  return { x0, x1, z0, z1 };
}

// A coarse occupancy grid over the channel. The paving, the joints, the vent
// pylons and the tests all ask "is this point on the river?" for thousands of
// points that are nowhere near it, and walking 360 samples for each of those is
// most of a level build. Any cell more than a few metres from the water answers
// instantly; only the points that matter pay for the full scan.
//
// Phase 5: each occupied cell also remembers one path sample near it, so a
// point on the river only scans the samples around that hint instead of the
// whole loop. The water pass asks this for every awake prop every frame, so the
// hint turns the hottest lookup in the park into a short local search.
const GRID_CELL = 4;
const GRID_REACH = 3;   // cells marked either side: at least 6 m of real clearance
const GRID_HINT = 24;   // samples either side of the hint: about 21 m of path
let riverGrid = null;
function buildRiverGrid() {
  riverGrid = new Map();
  for (let index = 0; index < cached.pts.length; index += 1) {
    const p = cached.pts[index];
    const cx = Math.round(p.x / GRID_CELL);
    const cz = Math.round(p.z / GRID_CELL);
    for (let i = -GRID_REACH; i <= GRID_REACH; i += 1) {
      for (let j = -GRID_REACH; j <= GRID_REACH; j += 1) {
        const key = (cx + i) * 100003 + (cz + j);
        // Keep the path sample nearest the cell centre, not the first one that
        // reaches it: near a bend or a parallel leg the first sample can be on
        // the far side of the loop, and the local scan would miss the true
        // nearest segment.
        const wx = (cx + i) * GRID_CELL;
        const wz = (cz + j) * GRID_CELL;
        const d = (p.x - wx) * (p.x - wx) + (p.z - wz) * (p.z - wz);
        const prev = riverGrid.get(key);
        if (!prev || d < prev.d) riverGrid.set(key, { index, d });
      }
    }
  }
}
buildRiverGrid();

// The answer for a point nowhere near the water. It is reused: every caller
// reads it immediately, and the fields are refreshed on each call.
const farAt = {
  i: 0, t: 0, x: 0, z: 0, dist: 99, s: 0, frac: 0,
  tx: 1, tz: 0, nx: 0, nz: 1, lateral: 0, inside: false,
};

/** Turn every coordinate-anchored bridge and exit into a fraction of the loop,
 *  so the data reads as places on the map rather than magic percentages. */
for (const e of [...RIVER.exits, ...RIVER.bridges]) {
  if (e.at) e.s = riverAt(e.at[0], e.at[1]).frac;
}

/**
 * The nearest point on the river to (x, z), projected onto the segment between
 * two samples so the answer moves smoothly instead of stepping 0.9 m at a time.
 */
export function riverAt(x, z) {
  const { pts } = cached;
  const n = pts.length;
  let from = 0;
  let to = n - 1;
  if (riverGrid) {
    const key = Math.round(x / GRID_CELL) * 100003 + Math.round(z / GRID_CELL);
    const hint = riverGrid.get(key);
    if (!hint) {
      farAt.x = x;
      farAt.z = z;
      farAt.lateral = 0;
      farAt.inside = false;
      farAt.dist = 99;
      return farAt;
    }
    from = hint.index - GRID_HINT;
    to = hint.index + GRID_HINT;
  }
  let best = null;
  for (let k = from; k <= to; k += 1) {
    const i = ((k % n) + n) % n;
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / len2));
    const px = a.x + ex * t;
    const pz = a.z + ez * t;
    const d = Math.hypot(x - px, z - pz);
    if (!best || d < best.dist) {
      best = {
        i,
        t,
        x: px,
        z: pz,
        dist: d,
        s: a.s + (b.s > a.s ? b.s - a.s : cached.length - a.s) * t,
        tx: a.t.x + (b.t.x - a.t.x) * t,
        tz: a.t.z + (b.t.z - a.t.z) * t,
        nx: a.n.x + (b.n.x - a.n.x) * t,
        nz: a.n.z + (b.n.z - a.n.z) * t,
      };
    }
  }
  const len = Math.hypot(best.tx, best.tz) || 1;
  best.tx /= len;
  best.tz /= len;
  const nl = Math.hypot(best.nx, best.nz) || 1;
  best.nx /= nl;
  best.nz /= nl;
  best.lateral = (x - best.x) * best.nx + (z - best.z) * best.nz;
  best.inside = best.dist <= RIVER.width / 2;
  best.frac = ((best.s / cached.length) % 1 + 1) % 1;
  return best;
}

/**
 * The x-intervals the channel covers inside a horizontal band [z0, z1] of the
 * park. The deck is laid around this footprint, so the ground is only cut where
 * the water really runs — never across a whole rectangle. It scans the band, so
 * a leg running along z and a turn crossing the band are both handled.
 */
export function riverSpansInBand(z0, z1, pad = 0) {
  const reach = RIVER.width / 2 + RIVER.wall + pad;
  const b = riverBounds(pad);
  const rows = [];
  const ROWS = 5;
  for (let i = 0; i < ROWS; i += 1) rows.push(z0 + ((i + 0.5) / ROWS) * (z1 - z0));
  const stepX = 0.2;
  const cols = Math.ceil((b.x1 - b.x0) / stepX) + 1;
  const covered = new Uint8Array(cols);
  for (const z of rows) {
    for (let i = 0; i < cols; i += 1) {
      if (covered[i]) continue;
      const x = b.x0 + i * stepX;
      if (riverAt(x, z).dist <= reach) covered[i] = 1;
    }
  }
  const out = [];
  let start = -1;
  for (let i = 0; i < cols; i += 1) {
    if (covered[i] && start < 0) start = i;
    if (!covered[i] && start >= 0) {
      out.push([b.x0 + start * stepX, b.x0 + (i - 1) * stepX]);
      start = -1;
    }
  }
  if (start >= 0) out.push([b.x0 + start * stepX, b.x0 + (cols - 1) * stepX]);
  return out.filter(([a, c]) => c - a > 0.1);
}

/**
 * The z-intervals the channel covers inside a vertical strip [x0, x1]: the
 * mirror of riverSpansInBand, for the paving joints that run north to south.
 */
export function riverSpansInColumn(x0, x1, pad = 0) {
  const reach = RIVER.width / 2 + RIVER.wall + pad;
  const b = riverBounds(pad);
  const cols = [];
  const COLS = 5;
  for (let i = 0; i < COLS; i += 1) cols.push(x0 + ((i + 0.5) / COLS) * (x1 - x0));
  const stepZ = 0.2;
  const rows = Math.ceil((b.z1 - b.z0) / stepZ) + 1;
  const covered = new Uint8Array(rows);
  for (const x of cols) {
    for (let i = 0; i < rows; i += 1) {
      if (covered[i]) continue;
      const z = b.z0 + i * stepZ;
      if (riverAt(x, z).dist <= reach) covered[i] = 1;
    }
  }
  const out = [];
  let start = -1;
  for (let i = 0; i < rows; i += 1) {
    if (covered[i] && start < 0) start = i;
    if (!covered[i] && start >= 0) {
      out.push([b.z0 + start * stepZ, b.z0 + (i - 1) * stepZ]);
      start = -1;
    }
  }
  if (start >= 0) out.push([b.z0 + start * stepZ, b.z0 + (rows - 1) * stepZ]);
  return out.filter(([a, c]) => c - a > 0.1);
}

/** Smooth 0..1 ramp, used so a boost or a spout fades in rather than switching. */
const smooth = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v));

/** The extra speed multiplier at this point of the loop (boosts and spouts). */
export function riverBoost(frac, clock = 0) {
  let mul = 0;
  for (const b of RIVER.boosts) {
    // distance around the loop, taking the wrap into account
    let d = frac - b.s;
    if (d < -0.5) d += 1;
    if (d > 0.5) d -= 1;
    if (d < 0 || d > b.len) continue;
    const edge = Math.min(d, b.len - d) / Math.min(b.len * 0.5, 0.03);
    mul = Math.max(mul, b.mul * smooth(edge));
  }
  for (const sp of RIVER.spouts) {
    let d = frac - sp.s;
    if (d < -0.5) d += 1;
    if (d > 0.5) d -= 1;
    if (Math.abs(d) > 0.035) continue;
    const phase = ((clock / sp.period) % 1 + 1) % 1;
    const puff = phase < sp.on / sp.period ? Math.sin((phase / (sp.on / sp.period)) * Math.PI) : 0;
    if (puff <= 0) continue;
    mul = Math.max(mul, (sp.mul - 1) * puff * (1 - Math.abs(d) / 0.035));
  }
  return mul;
}

/**
 * The water's velocity at a point: the path's direction there, at the river's
 * speed, sped up through the acceleration sections. Null when the point is not
 * in the channel, so callers can tell "no current here" from "still water".
 */
export function riverCurrent(x, z, clock = 0) {
  const at = riverAt(x, z);
  if (!at.inside) return null;
  const speed = RIVER.speed * (1 + riverBoost(at.frac, clock));
  return { x: at.tx * speed, z: at.tz * speed, speed, at };
}

/** Is this point over the channel's water? */
export function riverContains(x, z) {
  return riverAt(x, z).inside;
}

/** Where the water surface is at a point of the loop. */
export function riverSurface() {
  return RIVER.surface;
}
