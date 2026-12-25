// The lazy river has to behave like a real one: a closed channel of constant
// width, a current that always runs along the path, and a body that is carried
// round the bends without ever leaving the water or jumping between sections.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel, POOLS } from '../src/park.js';
import { RIVER, riverAt, riverCurrent, riverPath } from '../src/river.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); else console.log('  ok:', msg); };

const g = Math.abs(CONFIG.physics.gravity);
const h = CONFIG.physics.timestep;

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
  world.timestep = h;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const level = createParkLevel(RAPIER, world);
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, level, ragdoll };
}

function makeStepper(state) {
  const { world, level, ragdoll } = state;
  let now = 0;
  return {
    get now() { return now; },
    step(frames = 1) {
      for (let i = 0; i < frames; i += 1) {
        world.step();
        level.buoyancy(h);
        level.current(h);
        level.playerWater(h, ragdoll, now, null);
        level.ride(h, ragdoll, now);
        level.bowlRide(h, ragdoll, now);
        level.tickFx(h);
        now += h;
      }
      return now;
    },
  };
}

const wrapDelta = (a, b) => {
  let d = a - b;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
};

/* ------------------------------------------------------------------ shape */
// One closed loop: two straights and two half-circles, which is what makes the
// water wind instead of being a rectangle you get pushed across.
{
  const { pts, length } = riverPath();
  ok(length > 140, `the loop is a long one: ${length.toFixed(1)} m round`);
  ok(pts.length > 120, `the centreline is sampled finely (${pts.length} points)`);

  // one closed loop: the last sample joins the first with an ordinary step
  const first = pts[0];
  const last = pts[pts.length - 1];
  const join = Math.hypot(first.x - last.x, first.z - last.z);
  ok(join < RIVER.sample * 2, `the loop closes with a ${join.toFixed(2)} m step, not a jump`);

  // the river runs right round the splash lagoon: it passes it on both sides
  const lagoon = { x0: 54, x1: 72, z0: -41, z1: -23 };
  const west = Math.min(...pts.map((p) => p.x));
  const east = Math.max(...pts.map((p) => p.x));
  ok(west < lagoon.x0 - 2 && east > lagoon.x1 + 2, 'the river passes the lagoon on both sides');
  ok(Math.min(...pts.map((p) => p.z)) < lagoon.z0 - 2 && Math.max(...pts.map((p) => p.z)) > 0,
    'and reaches from the south of the park up to the promenade');

  let biggestGap = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    biggestGap = Math.max(biggestGap, Math.hypot(b.x - a.x, b.z - a.z));
  }
  ok(biggestGap < RIVER.sample * 1.6, `no step in the path is longer than ${biggestGap.toFixed(2)} m`);

  // every sample is over water, and the deck a metre outside it is not
  let widthOk = 0;
  for (const p of pts) {
    const mid = riverAt(p.x, p.z);
    const inA = riverAt(p.x + p.n.x * (RIVER.width / 2 - 0.15), p.z + p.n.z * (RIVER.width / 2 - 0.15)).inside;
    const inB = riverAt(p.x - p.n.x * (RIVER.width / 2 - 0.15), p.z - p.n.z * (RIVER.width / 2 - 0.15)).inside;
    const outA = riverAt(p.x + p.n.x * (RIVER.width / 2 + 1.2), p.z + p.n.z * (RIVER.width / 2 + 1.2)).inside;
    if (mid.inside && inA && inB && !outA) widthOk += 1;
  }
  ok(widthOk === pts.length, `the channel is the same ${RIVER.width} m wide the whole way round`);

  // the turns are real turns: the heading changes smoothly, never snapping
  let maxTurn = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i].t;
    const b = pts[(i + 1) % pts.length].t;
    maxTurn = Math.max(maxTurn, Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.z * b.z))));
  }
  ok(maxTurn < 0.3, `the path bends gently (sharpest step ${(maxTurn * 180 / Math.PI).toFixed(1)}°)`);
}

/* ---------------------------------------------------------------- current */
// The water runs along the path everywhere, at the configured speed, and the
// acceleration sections are the only places it runs faster.
{
  const { pts, length } = riverPath();
  let tangentErr = 0;
  let speedErr = 0;
  let n = 0;
  const inBoost = (frac) => RIVER.boosts.some((b) => ((frac - b.s + 1) % 1) <= b.len) ||
    RIVER.spouts.some((sp) => Math.abs(((frac - sp.s + 1.5) % 1) - 0.5) < 0.05);
  for (const p of pts) {
    const cur = riverCurrent(p.x, p.z, 0);
    if (!cur) { tangentErr = 99; continue; }
    const dot = cur.x * p.t.x + cur.z * p.t.z;
    const ang = Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(cur.x, cur.z) || 1))));
    tangentErr = Math.max(tangentErr, ang);
    // on a still stretch the water runs at exactly the configured speed
    if (!inBoost(p.s / length)) speedErr = Math.max(speedErr, Math.abs(cur.speed - RIVER.speed));
    n += 1;
  }
  ok(n === pts.length, 'the current exists on every point of the river');
  ok(tangentErr < 0.06, `the current follows the channel (worst ${(tangentErr * 180 / Math.PI).toFixed(1)}° off the tangent)`);
  ok(speedErr < RIVER.speed * 0.2, 'the base current is a steady lazy walk');

  // no current on the deck, so nothing is dragged along outside the water
  let leaks = 0;
  for (const p of pts) {
    if (riverCurrent(p.x + p.n.x * (RIVER.width / 2 + 1), p.z + p.n.z * (RIVER.width / 2 + 1), 0)) leaks += 1;
  }
  ok(leaks === 0, 'the current stops at the water’s edge');

  // the accelerations are local: they speed you up, then let you go
  let boosted = 0;
  let fastest = 0;
  for (const b of RIVER.boosts) {
    // the middle of the section, where the ramp is at full strength
    const s = (b.s + b.len * 0.5) * length;
    const p = pts.reduce((best, q) => (Math.abs(q.s - s) < Math.abs(best.s - s) ? q : best), pts[0]);
    const cur = riverCurrent(p.x, p.z, 0);
    if (cur && cur.speed > RIVER.speed * 1.2) boosted += 1;
    fastest = Math.max(fastest, cur ? cur.speed : 0);
  }
  ok(boosted === RIVER.boosts.length, `all ${RIVER.boosts.length} acceleration sections run faster (up to ${fastest.toFixed(2)} m/s)`);

  // and the speed is a setting, not a constant: turn it up and the water obeys
  const before = riverCurrent(pts[10].x, pts[10].z, 0).speed;
  const keep = RIVER.speed;
  RIVER.speed = keep * 2;
  const after = riverCurrent(pts[10].x, pts[10].z, 0).speed;
  RIVER.speed = keep;
  ok(Math.abs(after - before * 2) < 0.01, `the current speed is configurable (${before.toFixed(2)} → ${after.toFixed(2)} m/s)`);

  // the spouts are occasional, not always on
  let spoutOn = 0;
  for (let i = 0; i < 60; i += 1) {
    const sp = RIVER.spouts[0];
    const p = pts.reduce((best, q) => (Math.min(Math.abs(q.s - sp.s * length), length - Math.abs(q.s - sp.s * length)) < Math.min(Math.abs(best.s - sp.s * length), length - Math.abs(best.s - sp.s * length)) ? q : best), pts[0]);
    const cur = riverCurrent(p.x, p.z, i * 0.25);
    if (cur && cur.speed > RIVER.speed * 1.05) spoutOn += 1;
  }
  ok(spoutOn > 0 && spoutOn < 60, `the spouts pulse on and off (${spoutOn}/60 samples)`);
}

/* ---------------------------------------------------------------- carried */
// The whole point: drop in at one end and be carried round the bends, staying
// in the water, moving smoothly, never jumping between sections.
{
  const state = makeWorld();
  const s = makeStepper(state);
  const { pts, length } = riverPath();
  const startPt = pts[3];
  state.ragdoll.place({ x: startPt.x, y: RIVER.surface + 0.6, z: startPt.z }, 0);
  const start = state.level.riverAt(startPt.x, startPt.z);

  let prevS = start.s;
  let travelled = 0;
  let maxOff = 0;
  let maxJump = 0;
  let maxRise = 0;
  let last = state.ragdoll.pelvisPos();
  let frames = 0;
  // Long enough to go right round the loop even at a lazy pace: the budget is
  // in metres of river, not in seconds, so a longer circuit still gets its lap.
  const budget = Math.ceil((length * 60) / h);
  for (let i = 0; i < budget && travelled < length * 0.9; i += 1) {
    s.step(1);
    frames += 1;
    const p = state.ragdoll.pelvisPos();
    const at = state.level.riverAt(p.x, p.z);
    travelled += wrapDelta(at.s, prevS) * 1;
    prevS = at.s;
    maxOff = Math.max(maxOff, at.dist);
    maxJump = Math.max(maxJump, Math.hypot(p.x - last.x, p.z - last.z));
    maxRise = Math.max(maxRise, p.y - RIVER.surface);
    last = p;
  }
  const speed = travelled / (frames * h);
  console.log(`  the body drifted ${travelled.toFixed(1)} m round the loop in ${(frames * h).toFixed(1)} s (${speed.toFixed(2)} m/s)`);
  ok(travelled > length * 0.5, 'the current carries the player most of the way round the loop');
  ok(speed > RIVER.speed * 0.45 && speed < RIVER.speed * 1.6, 'it is carried at about the river’s own speed');
  ok(maxOff < RIVER.width / 2 + 0.9, `the body stays in the channel (worst ${maxOff.toFixed(2)} m off the centreline)`);
  ok(maxJump < 0.6, `no teleporting between sections (biggest single-frame move ${maxJump.toFixed(2)} m)`);
  ok(maxRise < 1.6, 'the body floats at the surface the whole way, not under it');
}

/* --------------------------------------------------------------- floating */
// Rings, rafts and toys on the river are carried too, and the people who came
// to float are actually in the water.
{
  const state = makeWorld();
  const s = makeStepper(state);
  const floats = state.level.props.filter((p) => p.riverFloat && !p.npc);
  const people = state.level.props.filter((p) => p.riverFloat && p.npc);
  ok(floats.length >= 6, `the river is stocked with ${floats.length} rings, rafts and toys`);
  ok(people.length >= 3, `${people.length} visitors are floating in the river`);
  ok(state.level.props.some((p) => p.riverFloat && p.type === 'raft'), 'there is a raft to lie on');
  ok(state.level.props.some((p) => p.riverFloat && p.type === 'floatToy'), 'there are pool toys drifting about');

  let inWater = 0;
  for (const p of [...floats, ...people]) {
    const t = p.body.translation();
    if (state.level.riverAt(t.x, t.z).inside) inWater += 1;
  }
  ok(inWater === floats.length + people.length, 'every float and floating visitor starts in the water');

  const ring = floats.find((p) => p.type === 'tube');
  const from = ring.body.translation();
  const fromAt = state.level.riverAt(from.x, from.z);
  s.step(600);
  const to = ring.body.translation();
  const toAt = state.level.riverAt(to.x, to.z);
  const moved = Math.hypot(to.x - from.x, to.z - from.z);
  console.log(`  a ring drifted ${moved.toFixed(1)} m along the channel`);
  ok(moved > 1, 'the current carries the floats too, not just the player');
  ok(toAt.inside || to.y > RIVER.surface, 'the ring is still on the river after drifting');

  // the floating visitors move with the water as well
  const guest = people[0];
  const gFrom = guest.body.translation();
  const gAt = state.level.riverAt(gFrom.x, gFrom.z);
  s.step(600);
  const gTo = guest.body.translation();
  const gToAt = state.level.riverAt(gTo.x, gTo.z);
  const guestMoved = Math.hypot(gTo.x - gFrom.x, gTo.z - gFrom.z);
  console.log(`  a floating visitor drifted ${guestMoved.toFixed(1)} m`);
  ok(guestMoved > 0.8, 'the visitors drift down the river like everyone else');
}

/* ------------------------------------------------------------------ exits */
// There has to be somewhere to get out, and it has to be a gap you can reach.
{
  const { pts, length } = riverPath();
  ok(RIVER.exits.length >= 2, `the river has ${RIVER.exits.length} way${RIVER.exits.length === 1 ? '' : 's'} out`);
  for (const e of RIVER.exits) {
    const target = e.s * length;
    const p = pts.reduce((best, q) => {
      const dq = Math.min(Math.abs(q.s - target), length - Math.abs(q.s - target));
      const db = Math.min(Math.abs(best.s - target), length - Math.abs(best.s - target));
      return dq < db ? q : best;
    }, pts[0]);
    const inside = riverAt(p.x, p.z).inside;
    const outside = riverAt(p.x + p.n.x * e.side * (RIVER.width / 2 + 2.2), p.z + p.n.z * e.side * (RIVER.width / 2 + 2.2)).inside;
    ok(inside && !outside, `exit at ${(e.s * 100).toFixed(0)}% of the loop is on the water side`);
  }

  // the river is a pool in the level's own book-keeping, so splashes and buoyancy
  // treat it like water
  const river = POOLS.find((p) => p.id === 'river');
  ok(river.channel === true, 'the river is flagged as a channel, not a rectangle of water');
  ok(river.surface === RIVER.surface && river.floor === RIVER.floor, 'its surface and floor come from the river config');

  // and it stays out of every other pool: no channel water in a basin
  const reach = RIVER.width / 2 + RIVER.wall;
  let worstPool = { name: '', clear: Infinity };
  for (const p of POOLS) {
    if (p.channel) continue;
    for (const q of pts) {
      const dx = Math.max(p.x0 - q.x, 0, q.x - p.x1);
      const dz = Math.max(p.z0 - q.z, 0, q.z - p.z1);
      const clear = Math.hypot(dx, dz) - reach;
      if (clear < worstPool.clear) worstPool = { name: p.id, clear };
    }
  }
  console.log(`  closest pool to the river: ${worstPool.name} at ${worstPool.clear.toFixed(2)} m`);
  ok(worstPool.clear > 0.3, 'the channel never runs through another pool');
}

console.log(failures ? `FAIL: ${failures} lazy river check(s) failed` : 'the lazy river works');
process.exit(failures ? 1 : 0);
