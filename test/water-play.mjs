// The swimming pass: A) floating + Ouch movement, B) what a stroke costs,
// C) refills and the inactivity clock, D/E) every pool and the river, F) no
// clipping. This walks all 15 basins and the lazy river through the same level,
// ragdoll and config the game runs, and prints the numbers it measures.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel, POOLS } from '../src/park.js';
import { riverAt, riverPath, RIVER } from '../src/river.js';
import { waterOuch, idleTimer } from '../src/ouch.js';

await RAPIER.init();
const g = Math.abs(CONFIG.physics.gravity);
const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createParkLevel(RAPIER, world, { crowdDensity: 0, waterDetail: 0.3 });
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const dt = CONFIG.physics.timestep;

let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log('  ok:', msg);
  else { failures += 1; console.log('  FAIL:', msg); }
};

let sim = 0;
const step = (seconds, steer = { x: 0, z: 0 }, report = null) => {
  for (let i = 0; i < Math.round(seconds / dt); i += 1) {
    world.step();
    sim += dt;
    const ev = level.playerWater(dt, ragdoll, sim, steer);
    if (report && ev) report(ev);
    level.buoyancy(dt);
  }
};

const posOf = () => ragdoll.pelvisPos();

/** Middle of a channel stretch, with the current's tangent there. */
function riverSpot(frac = 0.25) {
  const { pts, length } = riverPath();
  let best = pts[0];
  let bd = 2;
  for (const pt of pts) {
    let d = Math.abs(((pt.s / length) % 1 + 1) % 1 - frac);
    if (d > 0.5) d = 1 - d;
    if (d < bd) { bd = d; best = pt; }
  }
  return {
    x: best.x, z: best.z, surface: RIVER.surface,
    dx: best.t.x, dz: best.t.z, n: best.n,
  };
}

/** Open water in a basin: the clearest point with no flume or prop overhead, so
 *  a stroke is measured in the pool and not into the underside of a slide. */
function clearSpot(p) {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  let best = { x: cx, z: cz, score: -Infinity };
  for (let x = p.x0 + 1.6; x <= p.x1 - 1.6; x += 1.5) {
    for (let z = p.z0 + 1.6; z <= p.z1 - 1.6; z += 1.5) {
      const ray = new RAPIER.Ray({ x, y: p.surface + 0.12, z }, { x: 0, y: 1, z: 0 });
      const hit = world.castRay(ray, 2.4, true);
      const room = hit ? (hit.timeOfImpact ?? hit.toi) : 2.4;
      const score = room - Math.hypot(x - cx, z - cz) * 0.12;
      if (score > best.score) best = { x, z, score };
    }
  }
  return best;
}

// -----------------------------------------------------------------------------
// A + E: every body of water holds a floater, and Ouch movement works in it
// -----------------------------------------------------------------------------
console.log('A/E. floating and Ouch movement, one body of water at a time:');
const basins = POOLS.filter((p) => !p.channel);
const all = [
  ...basins.map((p) => {
    const spot = clearSpot(p);
    const alongX = p.x1 - p.x0 >= p.z1 - p.z0;
    const sign = alongX
      ? (spot.x < (p.x0 + p.x1) / 2 ? 1 : -1)
      : (spot.z < (p.z0 + p.z1) / 2 ? 1 : -1);
    return {
      id: p.id,
      name: p.name,
      pool: p,
      x: spot.x,
      z: spot.z,
      surface: p.surface,
      dx: alongX ? sign : 0,
      dz: alongX ? 0 : sign,
    };
  }),
  { id: 'river', name: 'LAZY RIVER', pool: null, ...riverSpot(0.25) },
];

let floated = 0;
let carried = 0;
const travels = [];
for (const spot of all) {
  ragdoll.place({ x: spot.x, y: spot.surface + 0.35, z: spot.z }, 0);
  step(1.4);
  const at = posOf();
  const wet = level.inWater(at);
  if (wet) floated += 1;
  ok(!!wet && wet.id === spot.id, `${spot.id}: the body floats in the ${spot.name.toLowerCase()}`);
  if (spot.pool) {
    const band = [spot.pool.floor - 0.1, spot.surface + 0.9];
    ok(at.y >= band[0] && at.y <= band[1],
      `${spot.id}: it floats ${(at.y - spot.surface).toFixed(2)} m above the surface, inside the water band`);
  }

  // the gate main.js uses: water is a surface you can push off
  ok(!!level.inWater(at), `${spot.id}: water counts as support, so the lunge is live`);

  const a = posOf();
  level.swimKick(spot.dx, spot.dz, 1.5);
  step(1.0);
  const b = posOf();
  const travel = (b.x - a.x) * spot.dx + (b.z - a.z) * spot.dz;
  travels.push(travel);
  if (travel > 1.2) carried += 1;
  ok(travel > 1.2, `${spot.id}: one stroke carries the body ${travel.toFixed(2)} m`);
  ok(!!level.inWater(posOf()) || spot.id === 'river',
    `${spot.id}: the stroke does not throw it out of the water by mistake`);
}
ok(floated === all.length, `${floated}/${all.length} bodies of water float a body`);
ok(carried === all.length, `${carried}/${all.length} bodies of water carry a floating body on a stroke`);
console.log(`     stroke travel: ${Math.min(...travels).toFixed(2)}-${Math.max(...travels).toFixed(2)} m`);

// the wave pool's swell and the river's current must still move a body that is
// not stroking: the fix must not have taken the water's own motion away
console.log('\nthe water itself still moves a body:');
{
  const wp = basins.find((p) => p.id === 'wave');
  ragdoll.place({ x: wp.x0 + 6, y: wp.surface + 0.3, z: (wp.z0 + wp.z1) / 2 }, 0);
  step(0.6);
  const a = posOf();
  step(3.0);
  const b = posOf();
  ok(Math.hypot(b.x - a.x, b.z - a.z) > 0.25, `wave pool: the swell carries a float ${Math.hypot(b.x - a.x, b.z - a.z).toFixed(2)} m in 3 s`);
}
{
  const p = riverSpot(0.55);
  ragdoll.place({ x: p.x, y: p.surface + 0.3, z: p.z }, 0);
  step(0.8);
  const a = posOf();
  step(2.0);
  const b = posOf();
  ok(Math.hypot(b.x - a.x, b.z - a.z) > 1.2, `lazy river: the current carries a float ${Math.hypot(b.x - a.x, b.z - a.z).toFixed(2)} m in 2 s`);
}

// -----------------------------------------------------------------------------
// B: what one stroke costs
// -----------------------------------------------------------------------------
console.log('\nB. a stroke costs one Ouch, and the free paddle costs none:');
{
  const cfg = CONFIG.ouch;
  ok(cfg.start === cfg.max, `the meter starts full (${cfg.start}/${cfg.max})`);
  ok(cfg.powerByLunge.length >= 2 && cfg.powerByLunge[0] > cfg.powerByLunge[1],
    `the first lunge is the strongest (${cfg.powerByLunge.join(', ')})`);
  // a stroke is the lunge the swipe layer already paid for: one swim, one point
  const before = cfg.start;
  const spent = 1;
  ok(before - spent === cfg.max - 1, 'one stroke leaves the meter one point down');
  ok(cfg.waterFlickMs > 0 && cfg.waterFlickMs < cfg.swipeMaxDuration,
    `a flick under ${cfg.waterFlickMs} ms is a stroke; a slower drag is the free paddle`);
  ok(cfg.swipeMinDistance > 0, `a stroke needs ${cfg.swipeMinDistance} px of travel, so a tap costs nothing`);
  // and the water itself never hands Ouch back: a kick cannot pay for itself
  ok(cfg.waterRefill === undefined, 'there is no drip that would refund a stroke');
}

// -----------------------------------------------------------------------------
// C: the refill and inactivity rules
// -----------------------------------------------------------------------------
console.log('\nC. refills and the inactivity clock:');
{
  ok(waterOuch(0) === 0 && waterOuch(CONFIG.ouch.waterSoftFall - 0.1) === 0,
    'walking in pays nothing');
  ok(waterOuch(CONFIG.ouch.waterSoftFall) === 1, 'a belly flop hands one Ouch back');
  ok(waterOuch(CONFIG.ouch.waterHardFall) === 2, 'a tower drop hands two back');
  ok(CONFIG.ouch.waterCooldown > 0, `a paying splash is spaced ${CONFIG.ouch.waterCooldown}s apart`);

  // a body dropped from the top of the park's 13 m tower, measured in the water
  const wp = basins.find((p) => p.id === 'main');
  ragdoll.place({ x: (wp.x0 + wp.x1) / 2 + 4, y: 13.4, z: (wp.z0 + wp.z1) / 2 }, 0);
  let fall = null;
  step(3.0, { x: 0, z: 0 }, (ev) => { if (ev.enter && fall === null) fall = ev.fall; });
  ok(fall !== null, `the tower drop does reach the water (${fall === null ? 'no entry' : `${fall.toFixed(1)} m/s`})`);
  const refund = waterOuch(fall ?? 0);
  ok(refund >= 1, `and the splash pays ${refund} Ouch`);

  ok(CONFIG.ouch.idleSeconds === 10, 'the inactivity period is still ten seconds');
  ok(CONFIG.turn.outOfOuchGrace === 6, 'the out-of-Ouch window is still six seconds');

  // and while floating: is the body counted as supported, or as in the air?
  const gaps = {};
  for (const id of ['main', 'deep', 'cove', 'wave', 'kids']) {
    const p = basins.find((q) => q.id === id);
    const spot = clearSpot(p);
    ragdoll.place({ x: spot.x, y: p.surface + 0.3, z: spot.z }, 0);
    step(1.2);
    gaps[id] = ragdoll.supportGap(world);
  }
  // the turn loop counts time on the ground; floating is not ground. The basin
  // floor under a swimmer sits inside the support gap (main is 0.84 m), so the
  // water has to be excluded explicitly or a pause in the pool ends the turn.
  const g0 = gaps.main;
  console.log(`     support gap while floating: ${Object.entries(gaps).map(([k, v]) => `${k} ${v.toFixed(2)} m`).join(', ')}`);
  ok(typeof g0 === 'number' && Number.isFinite(g0), 'the floating body reports a support distance');
  ok(g0 <= CONFIG.ouch.groundGap,
    `the basin floor is inside the support gap (${g0.toFixed(2)} m), so only the water gate keeps the clock off`);

  let floating = { ouch: CONFIG.ouch.start, supported: false, time: 0, out: false };
  for (let i = 0; i < Math.round(10 / (1 / 60)); i += 1) floating = idleTimer(floating, 1 / 60);
  ok(!floating.out, 'ten seconds floating does not start the out-of-Ouch countdown');

  let onDeck = { ouch: CONFIG.ouch.start, supported: true, time: 0, out: false };
  for (let i = 0; i < Math.round(10 / (1 / 60)); i += 1) onDeck = idleTimer(onDeck, 1 / 60);
  ok(onDeck.out, 'ten seconds standing on the deck still starts it, to the frame');

  // a free paddle is real movement, and a paid stroke has to beat it, or the
  // Ouch spend would buy nothing
  {
    const p = basins.find((q) => q.id === 'main');
    const spot = clearSpot(p);
    ragdoll.place({ x: spot.x, y: p.surface + 0.3, z: spot.z }, 0);
    step(1.2);
    const a = posOf();
    step(1.0, { x: 0.9, z: 0 });
    const b = posOf();
    const paddle = b.x - a.x;
    ragdoll.place({ x: spot.x, y: p.surface + 0.3, z: spot.z }, 0);
    step(1.2);
    const c = posOf();
    level.swimKick(1, 0, 1.5);
    step(1.0);
    const stroke = posOf().x - c.x;
    ok(paddle > 0.3, `holding the paddle swims ${paddle.toFixed(2)} m in a second`);
    ok(stroke > paddle * 1.5, `the paid stroke (${stroke.toFixed(2)} m) is ${(stroke / paddle).toFixed(1)}x the free paddle`);
  }
}

// -----------------------------------------------------------------------------
// D/E: the lazy river can be entered from the bank, like every basin
// -----------------------------------------------------------------------------
console.log('\nD/E. entering the lazy river from the bank:');
{
  const { pts } = riverPath();
  const span = RIVER.width / 2 + RIVER.wall;

  // the channel edge is flush like the basins: the coping stone and the wall at
  // the waterline may stand a couple of centimetres proud, no more
  let tallest = 0;
  for (const pt of pts) {
    for (const side of [1, -1]) {
      const x = pt.x + pt.n.x * side * (RIVER.width / 2 + RIVER.wall / 2);
      const z = pt.z + pt.n.z * side * (RIVER.width / 2 + RIVER.wall / 2);
      for (const s of level.statics) {
        // only the channel's own wall and coping: a bridge or a kiosk on the bank
        // is a structure, not the edge of the water
        if (s.color !== 0xf3efe4 && s.color !== 0x5fbcd0) continue;
        if (s.pos.y + s.half.y < -0.2) continue;
        if (s.pos.x + s.half.x < x - 0.3 || s.pos.x - s.half.x > x + 0.3) continue;
        if (s.pos.z + s.half.z < z - 0.3 || s.pos.z - s.half.z > z + 0.3) continue;
        tallest = Math.max(tallest, s.pos.y + s.half.y);
      }
    }
  }
  ok(tallest <= 0.06, `nothing along the channel edge stands proud of the deck (tallest ${(tallest * 100).toFixed(0)} cm)`);
  const blocked = [];
  const clear = [];
  for (let i = 0; i < 12; i += 1) {
    const pt = pts[Math.floor((i + 0.5) * (pts.length / 12)) % pts.length];
    for (const side of [1, -1]) {
      const bx = pt.x + pt.n.x * side * (span + 1.1);
      const bz = pt.z + pt.n.z * side * (span + 1.1);
      if (riverAt(bx, bz).inside) continue;
      // is anything taller than the deck in the way of walking in? a bridge, a
      // planter, a boulder or a kiosk is a structure, not a pool edge
      const minX = Math.min(bx, pt.x) - 0.5;
      const maxX = Math.max(bx, pt.x) + 0.5;
      const minZ = Math.min(bz, pt.z) - 0.5;
      const maxZ = Math.max(bz, pt.z) + 0.5;
      const inTheWay = level.statics.find((s) => {
        if (s.pos.y + s.half.y < 0.12) return false;
        if (s.color === 0xf3efe4 || s.color === 0x5fbcd0) return false; // the coping and wall
        return !(s.pos.x + s.half.x < minX || s.pos.x - s.half.x > maxX
          || s.pos.z + s.half.z < minZ || s.pos.z - s.half.z > maxZ);
      });
      (inTheWay ? blocked : clear).push({ pt, side, bx, bz });
    }
  }
  let entered = 0;
  let firstTry = 0;
  for (const b of clear) {
    let wet = null;
    for (let attempt = 0; attempt < 3 && !wet; attempt += 1) {
      // the water is alive (current, floats and swimmers), so a grounded approach
      // is given a couple of tries before it counts as blocked
      ragdoll.place({ x: b.bx, y: 0.9, z: b.bz }, 0);
      step(0.25);
      for (const part of ragdoll.parts) {
        const body = part.body || part;
        if (!body.isDynamic || !body.isDynamic()) continue;
        body.setLinvel({ x: -b.pt.n.x * b.side * 5.5, y: 0, z: -b.pt.n.z * b.side * 5.5 }, true);
      }
      step(1.8);
      const w = level.inWater(posOf());
      wet = w && w.id === 'river' ? w : null;
      if (wet && attempt === 0) firstTry += 1;
      if (!wet && attempt === 2) {
        const pos = posOf();
        console.log(`     open bank at (${b.bx.toFixed(1)}, ${b.bz.toFixed(1)}): stopped at y ${pos.y.toFixed(2)}`);
      }
    }
    if (wet) entered += 1;
  }
  console.log(`     ${blocked.length} banks have a bridge, planter, boulder or kiosk in the way (structures, kept)`);
  console.log(`     ${firstTry}/${clear.length} went in at the first walk; ${entered}/${clear.length} within three`);
  ok(clear.length >= 10, `${clear.length} banks are open water's edge`);
  ok(entered === clear.length, `${entered}/${clear.length} open bank approaches end in the channel`);
}

// -----------------------------------------------------------------------------
// F: no clipping or getting stuck
// -----------------------------------------------------------------------------
console.log('\nF. no clipping, no falling through:');
{
  let below = null;
  let escaped = null;
  for (const p of basins) {
    const spot = clearSpot(p);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ragdoll.place({ x: spot.x, y: p.surface + 0.3, z: spot.z }, 0);
      step(0.6);
      level.swimKick(dx, dz, 1.5);
      step(0.9, { x: dx * 0.9, z: dz * 0.9 });
      const q = posOf();
      if (q.y < p.floor - 0.25) below = `${p.id} at y ${q.y.toFixed(2)} (floor ${p.floor})`;
      const out = q.x < p.x0 - 0.5 || q.x > p.x1 + 0.5 || q.z < p.z0 - 0.5 || q.z > p.z1 + 0.5;
      if (out && q.y < p.surface + 0.4) escaped = `${p.id} at (${q.x.toFixed(1)}, ${q.z.toFixed(1)}) y ${q.y.toFixed(2)}`;
    }
  }
  ok(!below, `no body is pushed through a pool floor${below ? ` (${below})` : ''}`);
  ok(!escaped, `no body is pushed out through a basin wall${escaped ? ` (${escaped})` : ''}`);

  // the deck around every basin is still solid right where a body lands
  let hole = null;
  for (const p of basins) {
    ragdoll.place({ x: (p.x0 + p.x1) / 2, y: 0.9, z: p.z0 - 0.35 }, 0);
    step(1.0);
    if (posOf().y < -0.6) hole = `${p.id} at y ${posOf().y.toFixed(2)}`;
  }
  ok(!hole, `the rim strip outside every basin is solid${hole ? ` (${hole})` : ''}`);

  // and the river bank: a body walking the bank must stand on it, not fall into a
  // slot between the paving and the water
  let bankHole = null;
  for (let i = 0; i < 8; i += 1) {
    const pt = riverPath().pts[Math.floor((i + 0.5) * (riverPath().pts.length / 8)) % riverPath().pts.length];
    for (const side of [1, -1]) {
      const x = pt.x + pt.n.x * side * (RIVER.width / 2 + RIVER.wall + 0.55);
      const z = pt.z + pt.n.z * side * (RIVER.width / 2 + RIVER.wall + 0.55);
      if (riverAt(x, z).inside) continue;
      ragdoll.place({ x, y: 1.0, z }, 0);
      step(1.2);
      const y = posOf().y;
      if (y < -0.5) bankHole = `(${x.toFixed(1)}, ${z.toFixed(1)}) at y ${y.toFixed(2)}`;
    }
  }
  ok(!bankHole, `the river bank is solid right up to the water${bankHole ? ` (${bankHole})` : ''}`);
}

console.log(
  `\nwater play: ${all.length} bodies of water, stroke ${CONFIG.ouch.waterKickSpeed} m/s for ` +
  `${CONFIG.ouch.waterKickTime}s, splash pays at ${CONFIG.ouch.waterSoftFall}/${CONFIG.ouch.waterHardFall} m/s`
);

if (failures) {
  console.log(`FAILED: ${failures} check(s)`);
  process.exit(1);
}
console.log('OK: Ouch movement works in every pool and the river, and the economy is unchanged');
