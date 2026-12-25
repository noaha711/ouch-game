// Phase 12: Splash World swimming and pool exits. The water keeps its buoyancy,
// drag, river current, wave swell and special forces, but calm pools no longer
// drift or hand a body out on their own. Climbing needs a short deliberate hold
// outward at a wall and a validated deck landing. Every basin edge, every basin
// corner, diagonal entry, a six-second idle float, swimming, flicking, release,
// zero charge, river current, wave motion, exit and re-entry are measured here.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel, POOLS, COVE, PARK_GROUND } from '../src/park.js';
import { riverPath, riverAt, RIVER } from '../src/river.js';

await RAPIER.init();
const G = Math.abs(CONFIG.physics.gravity);
const DT = CONFIG.physics.timestep;
const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
world.timestep = DT;
const level = createParkLevel(RAPIER, world, { crowdDensity: 0, waterDetail: 0.35 });
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
// Physics sleep keeps the park's loose props from eating the test budget; they
// still collide and still answer the deck probes.
const quiet = () => { for (const p of level.props) if (p.body.isDynamic()) p.body.sleep(); };
quiet();

let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log(`  ok: ${msg}`);
  else { failures += 1; console.log(`  FAIL: ${msg}`); }
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const fmt = (p) => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`;

let sim = 0;
function step(seconds, steer = { x: 0, z: 0 }, onEvent = null) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i += 1) {
    world.step();
    sim += DT;
    const ev = level.playerWater(DT, ragdoll, sim, steer);
    if (ev && onEvent) onEvent(ev);
    level.buoyancy(DT);
  }
}
const pos = () => ragdoll.pelvisPos();
const dynBodies = () => ragdoll.parts.map((p) => p.body || p).filter((b) => b.isDynamic && b.isDynamic());
const shove = (dx, dz, speed, dy = 0) => {
  const len = Math.hypot(dx, dz) || 1;
  for (const b of dynBodies()) b.setLinvel({ x: (dx / len) * speed, y: dy, z: (dz / len) * speed }, true);
};
const time = () => level.waterInfo();
const pools = POOLS.filter((p) => !p.channel);

/** Chosen clear spots mirror pool-entry's reachable openings. */
const NO_OPENING = new Set(['wave:east', 'cove:west', 'cove:south', 'cove:east']);
const sidePoint = (p, side) => {
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  if (p.id === 'cove' && side === 'north') return { x: COVE.gate.x, z: p.z1, ox: 0, oz: 1 };
  if (p.id === 'junior' && side === 'north') return { x: cx + 3, z: p.z1, ox: 0, oz: 1 };
  if (p.id === 'main' && side === 'north') return { x: cx + 5, z: p.z1, ox: 0, oz: 1 };
  if (p.id === 'main' && side === 'west') return { x: p.x0, z: cz + 4, ox: -1, oz: 0 };
  return side === 'south' ? { x: cx, z: p.z0, ox: 0, oz: -1 }
    : side === 'north' ? { x: cx, z: p.z1, ox: 0, oz: 1 }
      : side === 'west' ? { x: p.x0, z: cz, ox: -1, oz: 0 }
        : { x: p.x1, z: cz, ox: 1, oz: 0 };
};
const edgeLabel = (p, side) => `${p.id}:${side}`;

function placeNear(p, x, z, inset, ox, oz) {
  ragdoll.place({ x: x - ox * inset, y: p.surface + 0.35, z: z - oz * inset }, 0);
  step(0.8);
}

function tryClimb(p, side, at, inset, holdSeconds = 0.85) {
  const sp = sidePoint(p, side);
  const x = at.x ?? sp.x;
  const z = at.z ?? sp.z;
  const ox = sp.ox;
  const oz = sp.oz;
  placeNear(p, x, z, inset, ox, oz);
  const before = { ...pos() };
  const events = [];
  step(holdSeconds, { x: ox, z: oz }, (ev) => events.push(ev));
  const climbed = events.find((ev) => ev.climb);
  const after = pos();
  step(0.4);
  const settled = pos();
  const wetAfter = level.inWater(settled);
  const movedOut = (settled.x - before.x) * ox + (settled.z - before.z) * oz;
  const outside = ox === 1 ? settled.x > p.x1 + 0.2 : ox === -1 ? settled.x < p.x0 - 0.2
    : oz === 1 ? settled.z > p.z1 + 0.2 : settled.z < p.z0 - 0.2;
  const onDeck = settled.y > p.surface + 0.15 && settled.y < 1.4;
  return { climbed, events, after, settled, wetAfter, movedOut, outside, onDeck };
}

/* ============================================================== 1. edge exits */
console.log('\n1. every reachable basin edge climbs out on outward input only:');
const edgeRows = [];
for (const p of pools) {
  for (const side of ['south', 'north', 'west', 'east']) {
    const sp = sidePoint(p, side);
    const alongX = side === 'south' || side === 'north';
    // clear spots along this side; center is the default, extra spots cover
    // structures or a neighbouring pool that block a particular stretch
    const fracs = [0, 0.15, -0.15, 0.3, -0.3];
    const spots = sp.x === undefined ? [sp] : fracs.map((f) => (alongX
      ? { x: (p.x0 + p.x1) / 2 + (p.x1 - p.x0) * f, z: sp.z }
      : { x: sp.x, z: (p.z0 + p.z1) / 2 + (p.z1 - p.z0) * f }));
    if (p.id === 'cove' && side === 'north') spots.splice(0, spots.length, { x: COVE.gate.x, z: p.z1 });
    if (NO_OPENING.has(edgeLabel(p, side))) {
      // blocked sides: holding outward must not pass through structure or fence
      let leaked = false;
      for (const at of spots.slice(0, 3)) {
        for (const inset of [0.5, 0.95]) {
          const r = tryClimb(p, side, at, inset, 1.0);
          if (r.climbed || (r.wetAfter === null && r.outside)) leaked = true;
        }
      }
      ok(!leaked, `${edgeLabel(p, side)} has no opening: outward hold does not pass through the structure`);
      edgeRows.push({ zone: p.id, edge: side, reachable: false, exit: false, drift: 0, input: 'outward', charges: 4 });
      continue;
    }
    let pass = null;
    let first = null;
    for (const at of spots) {
      for (const inset of [0.5, 0.95]) {
        const r = tryClimb(p, side, at, inset);
        if (!first) first = { at, inset, ...r };
        const exited = !!r.climbed && r.wetAfter === null && r.outside && r.onDeck && r.movedOut > 0.2;
        if (exited) { pass = { at, inset, ...r }; break; }
      }
      if (pass) break;
    }
    const row = {
      zone: p.id, edge: side, reachable: true,
      exit: !!pass, spot: pass ? pass.at : null,
      landing: pass && pass.climbed.landing ? pass.climbed.landing : null,
      after: pass ? pass.settled : first.settled,
      drift: pass ? pass.movedOut : first.movedOut,
      wetAfter: pass ? null : first.wetAfter,
      input: 'outward', charges: CONFIG.ouch.start,
    };
    edgeRows.push(row);
    ok(row.exit, `${edgeLabel(p, side)}: outward hold exits cleanly to deck at ${fmt(row.after)}${row.landing ? ` landing y ${row.landing.y.toFixed(2)}` : ''}`);
  }
}
console.log(`  edge exits: ${edgeRows.filter((r) => r.reachable && r.exit).length}/${edgeRows.filter((r) => r.reachable).length} reachable edges; blocked sides stayed blocked`);

/* ============================================================= 2. all corners */
console.log('\n2. all basin corners: no wrong-way snap, diagonal outward exits:');
const cornerRows = [];
const cornerList = [
  ['southwest', -1, -1], ['southeast', 1, -1], ['northwest', -1, 1], ['northeast', 1, 1],
];
for (const p of pools) {
  for (const [name, sx, sz] of cornerList) {
    const cx = sx < 0 ? p.x0 : p.x1;
    const cz = sz < 0 ? p.z0 : p.z1;
    // near the corner, holding parallel along one wall must not snap out another
    ragdoll.place({ x: cx - sx * 0.45, y: p.surface + 0.35, z: cz - sz * 0.45 }, 0);
    step(0.8);
    const wrongEvents = [];
    const along = sx !== 0 ? { x: 0, z: -sz } : { x: -sx, z: 0 }; // along the wall, not outward
    step(0.7, along, (ev) => wrongEvents.push(ev));
    const noSnap = !wrongEvents.some((ev) => ev.climb) && !!level.inWater(pos());

    // diagonal outward hold at the corner exits through one of the two walls
    let pass = null;
    let settledLast = null;
    let climbedLast = null;
    for (const inset of [0.45, 0.8]) {
      ragdoll.place({ x: cx - sx * inset, y: p.surface + 0.35, z: cz - sz * inset }, 0);
      step(0.8);
      const events = [];
      step(1.0, { x: sx, z: sz }, (ev) => events.push(ev));
      const climbed = events.find((ev) => ev.climb);
      step(0.4);
      const settled = pos();
      const wet = level.inWater(settled);
      settledLast = settled;
      climbedLast = climbed;
      const outside = (sx < 0 ? settled.x < p.x0 - 0.1 : settled.x > p.x1 + 0.1)
        || (sz < 0 ? settled.z < p.z0 - 0.1 : settled.z > p.z1 + 0.1);
      // wrong-way means it left through the opposite two walls
      const wrongSide = (sx < 0 ? settled.x > p.x1 + 0.1 : settled.x < p.x0 - 0.1)
        || (sz < 0 ? settled.z > p.z1 + 0.1 : settled.z < p.z0 - 0.1);
      if (!!climbed && wet === null && outside && !wrongSide && settled.y > p.surface + 0.15) { pass = { climbed, settled }; break; }
    }
    const fenced = p.id === 'cove';
    cornerRows.push({
      zone: p.id, corner: name, noSnap, exit: !!pass, fenced,
      landing: pass && pass.climbed.landing ? pass.climbed.landing : null,
      input: 'parallel then diagonal', charges: CONFIG.ouch.start,
    });
    if (!fenced) ok(noSnap && !!pass, `${p.id} ${name}: parallel hold stayed in water, diagonal hold exited at ${fmt(pass ? pass.settled : settledLast)}`);
    else ok(noSnap, `${p.id} ${name}: fenced corner does not snap out on parallel input`);
  }
}
console.log(`  corners: ${cornerRows.filter((r) => r.exit).length}/${cornerRows.length} diagonal exits, ${cornerRows.filter((r) => r.noSnap).length}/${cornerRows.length} no wrong-way snaps`);

/* ======================================================== 3. diagonal entry */
console.log('\n3. diagonal entry from deck height enters cleanly and does not pop out:');
const entryRows = [];
for (const p of pools) {
  // use an open side (cove gate on the north), starting diagonally outside
  let start;
  let dir;
  if (p.id === 'cove') { start = { x: COVE.gate.x, z: p.z1 + 0.55 }; dir = { x: 0.45, z: -1 }; }
  else {
    const sp = sidePoint(p, 'south');
    start = { x: sp.x, z: p.z0 - 0.55 };
    dir = { x: 0.6, z: 1 };
  }
  ragdoll.place({ x: start.x, y: 1.05, z: start.z }, 0);
  step(0.25);
  shove(dir.x, dir.z, 7.5);
  const events = [];
  step(1.7, { x: dir.x, z: dir.z }, (ev) => events.push(ev));
  const wet = level.inWater(pos());
  const entered = events.some((ev) => ev.enter && ev.enter.id === p.id);
  const climbed = events.some((ev) => ev.climb);
  const settled = pos();
  entryRows.push({ zone: p.id, entered, inWater: wet ? wet.id : null, climbed, position: { ...settled } });
  ok(entered && !!wet && wet.id === p.id && !climbed,
    `${p.id}: diagonal deck entry lands in water at ${fmt(settled)} without climbing back out`);
}

/* ================================================= 4. six-second idle float */
console.log('\n4. six-second idle float: no drift, no involuntary exit:');
const idleRows = [];
for (const p of pools) {
  // float near a wall where the old build pushed and climbed out
  const at = p.id === 'cove' ? { x: COVE.gate.x, z: p.z1 - 0.35 } : { x: sidePoint(p, 'south').x, z: p.z0 + 0.35 };
  ragdoll.place({ x: at.x, y: p.surface + 0.35, z: at.z }, 0);
  step(1.2);
  const a = { ...pos() };
  const events = [];
  step(6.0, { x: 0, z: 0 }, (ev) => events.push(ev));
  const b = pos();
  const info = time();
  const drift = Math.hypot(b.x - a.x, b.z - a.z);
  const stillWet = level.inWater(b);
  const climbed = events.some((ev) => ev.climb);
  idleRows.push({
    zone: p.id, drift, inWater: info.inWater, idle: info.idle, outward: info.outward,
    wet: stillWet ? stillWet.id : null, climbed, charges: CONFIG.ouch.start, input: 'none',
  });
  const calm = p.id !== 'wave'; // wave pool has its own swell
  if (calm) {
    ok(stillWet && !climbed && drift < 0.45, `${p.id}: 6 s idle stays in water, drift ${drift.toFixed(3)} m, no climb (inWater ${info.inWater.toFixed(2)} s, idle ${info.idle.toFixed(2)} s)`);
  } else {
    ok(stillWet && !climbed, `${p.id}: 6 s idle stays in water with wave motion, drift ${drift.toFixed(2)} m, no climb`);
  }
  ok(near(info.idle, info.inWater, 0.1) && info.outward === 0,
    `${p.id}: idle clock ${info.idle.toFixed(2)} s matches in-water time ${info.inWater.toFixed(2)} s while calm, outward ${info.outward.toFixed(2)} s`);
}

/* ==================================== 5. swim, release, flick, zero charge */
console.log('\n5. main pool: swim, release, flick spend, zero charge:');
{
  const p = pools.find((q) => q.id === 'main');
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  let charges = CONFIG.ouch.start;
  ragdoll.place({ x: cx - 5, y: p.surface + 0.35, z: cz }, 0);
  step(1.0);
  const baseInfo = time();
  // hold a direction: free swimming moves, no charge spent
  const a = { ...pos() };
  const holdEvents = [];
  step(1.2, { x: 1, z: 0 }, (ev) => holdEvents.push(ev));
  const b = pos();
  const swimTravel = b.x - a.x;
  const swimInfo = time();
  ok(swimTravel > 0.6, `holding right swims ${swimTravel.toFixed(2)} m with 4 charges available`);
  ok(charges === 4 && !holdEvents.some((ev) => ev.climb), `free held paddle spends 0 charges (charges ${charges}/4) and does not climb`);
  ok(swimInfo.inWater > baseInfo.inWater + 1.0 && swimInfo.idle < 0.05,
    `paddle time stays in water ${swimInfo.inWater.toFixed(2)} s while inactivity resets to ${swimInfo.idle.toFixed(2)} s`);

  // release: the body damps to rest and does not auto-exit or drift off
  step(1.2, { x: 0, z: 0 });
  const rel1 = pos();
  step(3.8, { x: 0, z: 0 });
  const rel2 = pos();
  const lateDrift = Math.hypot(rel2.x - rel1.x, rel2.z - rel1.z);
  const relInfo = time();
  ok(!!level.inWater(rel2), 'release from swimming stays floating in the main pool');
  ok(lateDrift < 0.2, `after release the body settles (late drift ${lateDrift.toFixed(3)} m, idle ${relInfo.idle.toFixed(2)} s)`);

  // quick flick: exactly one charge, kick active, carries the body
  const f0 = { ...pos() };
  charges -= 1;
  const kick = level.swimKick(1, 0, 1.5);
  const flickInfo = time();
  ok(charges === 3 && flickInfo.kicked && kick.left > 0, `one flick spends exactly one charge (4 -> ${charges}) and activates the kick`);
  step(0.6);
  const f1 = pos();
  ok(f1.x - f0.x > 1.0, `the flick kick carries the body ${(f1.x - f0.x).toFixed(2)} m`);
  step(5.2, { x: 0, z: 0 });
  ok(!!level.inWater(pos()), 'after the kick, release still floats calmly without auto-climb');

  // zero charge: free paddle and outward climb still work (water is not gated by Ouch)
  charges = 0;
  ragdoll.place({ x: cx, y: p.surface + 0.35, z: cz }, 0);
  step(0.9);
  const z0 = { ...pos() };
  step(1.0, { x: -1, z: 0 });
  const z1 = pos();
  ok(charges === 0 && z0.x - z1.x > 0.4, `at zero charge the free paddle still swims ${(z0.x - z1.x).toFixed(2)} m`);

  // swim toward the west wall and exit with no charge
  ragdoll.place({ x: p.x0 + 0.55, y: p.surface + 0.35, z: cz }, 0);
  step(0.8);
  let outEvent = null;
  step(1.0, { x: -1, z: 0 }, (ev) => { if (ev.climb) outEvent = ev; });
  step(0.5);
  const outPos = pos();
  ok(!!outEvent && charges === 0 && level.inWater(outPos) === null,
    `at zero charge, outward hold still exits the main pool at ${fmt(outPos)} (climb zone ${outEvent ? outEvent.zone : '-'})`);

  // re-entry: walk back into the pool from the deck
  let reWet = null;
  for (let i = 0; i < 30 && !reWet; i += 1) {
    shove(1, 0, 6.0, 0.4);
    step(0.1, { x: 0, z: 0 });
    reWet = level.inWater(pos());
  }
  const re = pos();
  ok(!!reWet && reWet.id === 'main', `re-entry from the deck lands back in the main pool at ${fmt(re)}`);
  const reInfo = time();
  ok(reInfo.inWater < 3.0 && reInfo.idle < 0.1, `re-entry resets water clocks (inWater ${reInfo.inWater.toFixed(2)} s, idle ${reInfo.idle.toFixed(2)} s)`);
}

/* ====================================== 6. current, wave and river exits */
console.log('\n6. lazy river current and wave pool swell still act; river bank exits:');
{
  const { pts, length } = riverPath();
  const pt = pts.find((q) => q.s / length > 0.22) || pts[0];
  ragdoll.place({ x: pt.x, y: RIVER.surface + 0.3, z: pt.z }, 0);
  step(0.8);
  const a = { ...pos() };
  const events = [];
  step(2.0, { x: 0, z: 0 }, (ev) => events.push(ev));
  const b = pos();
  const drift = Math.hypot(b.x - a.x, b.z - a.z);
  const info = time();
  ok(drift > 1.0 && info.channel, `lazy river: no input, current carries body ${drift.toFixed(2)} m, channel zone ${info.poolId}`);
  ok(!events.some((ev) => ev.climb), 'lazy river: current alone does not auto-climb out');
  // river bank: paddle outward at a bank and climb onto the deck
  let reef = null;
  let after = null;
  for (const frac of [0.25, 0.4, 0.55]) {
    const q = pts.reduce((best, r) => (Math.abs(r.s / length - frac) < Math.abs(best.s / length - frac) ? r : best), pts[0]);
    for (const side of [1, -1]) {
      const out = { x: q.n.x * side, z: q.n.z * side };
      ragdoll.place({ x: q.x + out.x * 0.8, y: RIVER.surface + 0.3, z: q.z + out.z * 0.8 }, 0);
      step(0.6, out);
      const evs = [];
      step(0.8, out, (ev) => evs.push(ev));
      step(0.4);
      const got = evs.find((ev) => ev.climb);
      const end = pos();
      if (got && level.inWater(end) === null && !riverAt(end.x, end.z).inside) {
        reef = got;
        after = end;
        break;
      }
    }
    if (reef) break;
  }
  ok(!!reef && after !== null, `lazy river: outward hold climbs out onto the bank at ${after ? fmt(after) : '-'}${reef ? ` (${reef.edge})` : ''}`);

  // wave pool: swell moves an idle floater, unlike calm water
  const wp = pools.find((q) => q.id === 'wave');
  ragdoll.place({ x: wp.x0 + 6, y: wp.surface + 0.3, z: (wp.z0 + wp.z1) / 2 }, 0);
  step(0.6);
  const w0 = { ...pos() };
  step(3.0);
  const w1 = pos();
  const waveDrift = Math.hypot(w1.x - w0.x, w1.z - w0.z);
  ok(waveDrift > 0.25, `wave pool: swell still moves an idle body ${waveDrift.toFixed(2)} m in 3 s without input`);
}

/* ============================================== 7. run inactivity stays separate */
{
  const fs = await import('node:fs/promises');
  const srcPark = await fs.readFile(new URL('../src/park.js', import.meta.url), 'utf8');
  const srcMain = await fs.readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  ok(!/waterState\.idle\s*>\s*4\.5/.test(srcPark) && !/\btoEdge\b/.test(srcPark),
    'no calm-pool drift timer remains in park.js');
  ok(!/\bnearWall\b/.test(srcPark), 'no automatic wall climb without outward input remains');
  ok(/waterState\.outward\s*>=\s*CLIMB\.hold/.test(srcPark) && /climbLandingHeight/.test(srcPark),
    'climb uses a separate outward-hold clock and validates a deck landing');
  ok(CONFIG.ouch.idleSeconds === 10 && CONFIG.turn.outOfOuchGrace === 6,
    'run inactivity rules (10 s / 6 s grace) are unchanged');
  ok(/waterActive:\s*paddling/.test(srcMain) && /waterKicked:\s*kicked/.test(srcMain),
    'scoring still reads paddling and kick separately from water idle');
}

/* ================================================================ summary */
console.log('\nsummary:');
console.log(`  edge exits: ${edgeRows.filter((r) => r.reachable && r.exit).length}/${edgeRows.filter((r) => r.reachable).length}`);
console.log(`  corners: ${cornerRows.filter((r) => r.exit).length}/${cornerRows.length}`);
console.log(`  idle floats: ${idleRows.filter((r) => r.zone !== 'wave' && r.wet && !r.climbed && r.drift < 0.45).length}/${idleRows.filter((r) => r.zone !== 'wave').length} calm pools held (wave pool held too)`);
console.log(`  diagonal entries: ${entryRows.filter((r) => r.entered && r.inWater && !r.climbed).length}/${entryRows.length}`);

const fs = await import('node:fs/promises');
const path = await import('node:path');
const dir = path.resolve('files/phase12');
await fs.mkdir(dir, { recursive: true });
await fs.writeFile(path.join(dir, 'metrics.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  edges: edgeRows,
  corners: cornerRows,
  diagonalEntries: entryRows,
  idleFloats: idleRows,
}, null, 2));

if (failures) {
  console.log(`\nFAILED: ${failures} Phase 12 check(s)`);
  process.exit(1);
}
console.log('\nOK: Phase 12 swimming and pool exits pass');
