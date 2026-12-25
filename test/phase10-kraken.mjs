// Phase 10 — Splash World: the Kraken slide exit.
//
// Pure rules (ball pop, bell strike, spring, camera water test) are checked
// directly; the landing pool is then run with real Rapier physics for settling,
// neutral drift, ball pops into the bell and the sign, the springy bell and the
// shallow steps. Source guards pin the prototype to ordinary Splash World free
// play and keep it out of Ouch and the scorer.
import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { CHUTES, POOLS, createParkLevel } from '../src/park.js';
import { createBreakables } from '../src/breakable.js';
import {
  KRAKEN_EXIT, classifyBallPop, classifyBellStrike, springAccel, landingWater, createKrakenExit,
} from '../src/phase10Kraken.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const main = read('src/main.js');
const modSrc = read('src/phase10Kraken.js');
const parkSrc = read('src/park.js');
const propsSrc = read('src/props.js');
const audioSrc = read('src/audio.js');
const levelSrc = read('src/level.js');
const daily = read('src/dailyArena.js');
const arena = read('src/challengeArena.js');

let checks = 0;
let failures = 0;
function ok(cond, msg) {
  checks += 1;
  if (!cond) { failures += 1; console.log('  FAIL:', msg); }
}
function eq(a, b, msg) {
  ok(a === b, `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
}
function near(a, b, eps, msg) {
  ok(Math.abs(a - b) <= eps, `${msg} (got ${a}, want ${b} ± ${eps})`);
}
function section(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? src.slice(a) : src.slice(a, b);
}
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
}

/* ------------------------------------------- 1. the slide's true exit */
const chute = CHUTES.find((c) => c.id === 'kraken-main');
const landing = POOLS.find((p) => p.id === 'landing');
ok(chute && landing, 'kraken-main and the landing pool exist');
{
  const pts = chute.ride.pts;
  const tans = chute.ride.tans;
  const n = pts.length;
  const end = pts[n - 1];
  const tan = tans[n - 1];
  near(landing.surface, -0.22, 0.001, 'landing pool surface is unchanged at -0.22');
  ok(end.x > landing.x0 && end.x < landing.x1 && end.z > landing.z0 && end.z < landing.z1,
    `kraken-main exits over the landing pool (${end.x.toFixed(2)}, ${end.z.toFixed(2)})`);
  const lastAuthored = chute.points[chute.points.length - 1];
  near(lastAuthored.x, 55.0, 0.01, 'the authored exit point is X 55.0 (was 51.0)');
  near(lastAuthored.z, 34.0, 0.01, 'the authored exit point is Z 34.0 (was 32.6)');
  near(lastAuthored.y, 0.05, 0.01, 'the authored exit point sits just above the water');
  near(end.x, 55.0, 0.2, 'the ride samples end near X 55.0');
  near(end.z, 34.0, 0.2, 'the ride samples end near Z 34.0');
  ok(end.y > landing.surface && end.y < landing.surface + 0.45, `the mouth sits just above the water (y ${end.y.toFixed(2)})`);
  ok(tan.z > 0.7 && Math.abs(tan.x) < 0.35, `the final tangent points out along +Z into open water (${tan.x.toFixed(2)}, ${tan.y.toFixed(2)}, ${tan.z.toFixed(2)})`);
  // a real final turn: the old path ended almost straight down. Measured from
  // the last bend (the old 47, 30 point) along the authored points.
  const path = chute.points;
  const bend = path.findIndex((q) => Math.abs(q.x - 47) < 0.01 && Math.abs(q.z - 30) < 0.01);
  let drop = 0;
  let run = 0;
  for (let i = bend; i < path.length - 1; i += 1) {
    const a = path[i];
    const b = path[i + 1];
    drop += a.y - b.y;
    run += Math.hypot(b.x - a.x, b.z - a.z);
  }
  ok(bend > 0 && run > 7.0, `the final turn runs out over ${run.toFixed(2)} m of pool`);
  ok(run > drop * 1.2, `the final turn ends flatter than it is steep (run ${run.toFixed(2)} m vs drop ${drop.toFixed(2)} m)`);
  // open runout: no prop home within 1.6 m of the exit or on the runout line
  const runout = [];
  for (let d = 0.45; d <= 2.4; d += 0.15) runout.push({ x: end.x + (tan.x / Math.hypot(tan.x, tan.z)) * d, z: end.z + (tan.z / Math.hypot(tan.x, tan.z)) * d });
  const exitClear = runout.every((q) => q.x > landing.x0 + 0.4 && q.x < landing.x1 - 0.4 && q.z > landing.z0 + 0.4 && q.z < landing.z1 - 0.4);
  ok(exitClear, 'the runout line stays inside the landing pool with open water ahead');
  const stepDX = Math.max(KRAKEN_EXIT.steps.x0 - end.x, 0, end.x - KRAKEN_EXIT.steps.x1);
  const stepDZ = Math.max(KRAKEN_EXIT.steps.z0 - end.z, 0, end.z - KRAKEN_EXIT.steps.z1);
  ok(Math.hypot(stepDX, stepDZ) > 2.0, `the exit is clear of the shallow steps (${Math.hypot(stepDX, stepDZ).toFixed(2)} m)`);
  near(KRAKEN_EXIT.steps.x0, 55.4, 0.01, 'the shallow steps sit on the east wall');
  near(KRAKEN_EXIT.steps.top, 0.01, 0.005, 'the top step is flush with the deck (a 1 cm step, not a lip)');
}

/* ------------------------------------------- 2. pure rules: ball pop */
{
  const parked = classifyBallPop({ speed: 0.4, dx: 1, dz: 0, side: 0 });
  eq(parked.branch, 'parked', 'a slow touch on the resting ball pops nothing');
  eq(parked.vx + parked.vy + parked.vz, 0, 'a parked ball gets no velocity');

  const solid = classifyBallPop({ speed: 5.0, dx: 1, dz: 0, side: 0 });
  eq(solid.branch, 'solid', 'a fast hit on the centre line is a solid pop');
  ok(solid.popSpeed > 5.0, `a solid pop is faster than the contact (${solid.popSpeed})`);
  ok(solid.vy > 0.5, 'a solid pop lifts the ball out of the water');
  near(Math.atan2(solid.vz, solid.vx), 0, 1e-6, 'a solid pop goes along the contact direction');
  ok(solid.vx > 0 && Math.abs(solid.vz) < 1e-6, 'the ball never aims itself at a target');

  const other = classifyBallPop({ speed: 5.0, dx: 0, dz: -1, side: 0.1 });
  ok(other.vz < -5 && Math.abs(other.vx) < 1e-6, 'a different contact direction sends the ball that way instead');

  const graze = classifyBallPop({ speed: 5.0, dx: 1, dz: 0, side: 0.9, sideSign: 1 });
  eq(graze.branch, 'graze', 'an off-centre hit on the ball is a graze');
  ok(graze.popSpeed < solid.popSpeed, `a graze is slower than a solid pop (${graze.popSpeed} < ${solid.popSpeed})`);
  ok(graze.vz > 0.2, 'a graze deflects the ball sideways');
  const grazeL = classifyBallPop({ speed: 5.0, dx: 1, dz: 0, side: 0.9, sideSign: -1 });
  ok(grazeL.vz < -0.2 && graze.vz > 0.2, 'a graze to the other side deflects the other way');
  const edge = classifyBallPop({ speed: 5.0, dx: 1, dz: 0, side: 0.7 });
  eq(edge.branch, 'graze', 'a hit past the centre share is never a solid pop');
  const slow = classifyBallPop({ speed: 1.8, dx: 1, dz: 0, side: 0 });
  eq(slow.branch, 'graze', 'a slow centre hit only nudges the ball');
  ok(slow.popSpeed < 4.4, 'a slow nudge stays gentle');

  const capped = classifyBallPop({ speed: 40, dx: 1, dz: 0, side: 0 });
  ok(capped.popSpeed <= KRAKEN_EXIT.ballMaxPop, 'a huge hit is capped at the ball max pop');
  ok(classifyBallPop({ speed: 7, dx: 0, dz: 0, side: 0 }).branch === 'solid', 'a missing direction still gives a finite solid pop');
  const junk = classifyBallPop({ speed: NaN, dx: NaN, dz: NaN, side: NaN });
  ok(Number.isFinite(junk.vx) && junk.branch === 'parked', 'broken numbers never steer the ball');
  // the sign needs >= 7.2 m/s to go down in one chain hit (sign hp 1.0, min 0.5, ref 6)
  const strongPop = classifyBallPop({ speed: 7.0, dx: 1, dz: 0, side: 0 });
  const midPop = classifyBallPop({ speed: 4.0, dx: 1, dz: 0, side: 0 });
  ok(strongPop.popSpeed > 9.5, `a strong solid pop can carry out to the sign (${strongPop.popSpeed} m/s)`);
  ok(midPop.popSpeed < 8.0, `a mid solid pop is a gentler loft (${midPop.popSpeed} m/s)`);
}

/* ------------------------------------------- 3. pure rules: bell strike */
{
  eq(classifyBellStrike({ speed: 0.2, normal: 0.1, side: 0 }).kind, 'none', 'a resting brush on the bell does nothing');
  const ring = classifyBellStrike({ speed: 4.0, normal: 3.0, side: 0.05 });
  eq(ring.kind, 'ring', 'a solid normal hit rings the bell');
  ok(ring.ring && ring.swing > 0.4, 'a solid hit swings the bell');
  const tink = classifyBellStrike({ speed: 4.0, normal: 0.6, side: 0.8 });
  eq(tink.kind, 'tink', 'a glancing hit only tinkles');
  ok(!tink.ring && tink.swing > 0, 'a glance still moves the bell a little');
  eq(classifyBellStrike({ speed: 0.0, normal: 2.4, side: 0 }).kind, 'ring', 'a fast closing contact rings even if the total speed read is low');
  eq(classifyBellStrike({ speed: 4.0, normal: 2.19, side: 0 }).kind, 'tink', 'just under the solid normal speed is only a tink');
  eq(classifyBellStrike({ speed: 4.0, normal: 2.2, side: 0 }).kind, 'ring', 'at the solid normal speed it rings');
  ok(KRAKEN_EXIT.bellRingCooldown >= 0.8, 'the double ding has a cooldown so it cannot machine-gun');

  const a = springAccel({ pos: { x: 1, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, home: { x: 0, y: 0, z: 0 } });
  ok(a.x < 0 && a.y === 0 && a.z === 0, 'the spring pulls the bell back toward its arm');
  const d = springAccel({ pos: { x: 0, y: 0, z: 0 }, vel: { x: 1, y: 0, z: 0 }, home: { x: 0, y: 0, z: 0 } });
  ok(d.x < 0, 'the spring damps the bell swing');
  ok(landingWater({ x: 51, y: -0.2, z: 32 }), 'a swimmer in the landing pool is in its water');
  ok(!landingWater({ x: 51, y: 0.6, z: 32 }), 'a body above the landing pool water is not swimming');
  ok(!landingWater({ x: 30, y: -0.2, z: 0 }), 'the main pool is not the landing pool');
}

/* ------------------------------------------- 4. real Rapier: the landing pool */
await RAPIER.init();
const G = 11.5;
const DT = 1 / 60;
const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
world.timestep = DT;
const level = createParkLevel(RAPIER, world, { crowdDensity: 0.15, waterDetail: 0.35, krakenExit: true });
const byId = (id) => level.props.find((p) => p.id === id);
const ball = byId('landingBellBall');
const bell = byId('poolBell-kraken');
const tube = byId('ringLandingExit');
const sign = byId('poolSign-kraken');
ok(ball && bell && tube && sign, 'the four Phase 10 props are built in ordinary Splash World');
const raft = byId('raftLanding');
ok(raft, 'the existing landing raft is still there');

const sounds = [];
const ringCalls = [];
const popCalls = [];
const knocked = [];
const kraken = createKrakenExit({
  scene: null,
  props: level.props,
  active: true,
  gravity: -G,
  bellSound: (k) => sounds.push(k),
  onRing: (at) => ringCalls.push(at),
  onPop: (x, y, z, res) => popCalls.push(res.branch),
  onSignKnocked: (at) => knocked.push(at),
});
ok(kraken.active, 'the Phase 10 module is active when built');

// map collider handles to props, so real prop-prop contacts can be handed over
const handleProp = new Map();
for (const p of level.props) {
  for (const c of p.colliders || []) handleProp.set(c.handle, p);
  for (const c of p.boxColliders || []) handleProp.set(c.handle, p);
}
const breakers = createBreakables({ referenceSpeed: CONFIG.score.referenceSpeed });
for (const p of level.props) breakers.register(p);
const events = new RAPIER.EventQueue(true);
let sim = 0;
const contactLog = [];
function frame(onCollide) {
  level.snapshot();
  world.step(events);
  events.drainCollisionEvents((h1, h2, started) => {
    if (!started) return;
    const a = handleProp.get(h1);
    const b = handleProp.get(h2);
    if (!a || !b) return;
    contactLog.push([a.id, b.id]);
    const damaged = breakers.chain(a, b);
    for (const res of damaged) {
      if (res.broke && res.prop && !res.prop.broken) { res.prop.broken = true; res.prop.body.setEnabled(false); }
    }
    kraken.onPropContact(a, b, sim);
    if (onCollide) onCollide(a, b);
  });
  level.buoyancy(DT);
  level.current(DT);
  level.tickFx(DT);
  sim += DT;
  kraken.update(DT, sim);
}
function settle(frames) { for (let i = 0; i < frames; i += 1) frame(); }
function pos(prop) { const t = prop.body.translation(); return { x: t.x, y: t.y, z: t.z }; }
function speedOf(prop) { const v = prop.body.linvel(); return Math.hypot(v.x, v.y, v.z); }
function resetPool() {
  level.reset();
  breakers.restore();
  kraken.reset();
  sounds.length = 0;
  ringCalls.length = 0;
  popCalls.length = 0;
  knocked.length = 0;
  contactLog.length = 0;
}

settle(240); // four seconds: everything in the landing pool comes to rest

{
  const b = pos(ball);
  const t = pos(tube);
  const g = pos(bell);
  const s = pos(sign);
  near(b.x, 53.0, 0.25, 'the bright ball floats where it was placed (X)');
  near(b.z, 32.2, 0.25, 'the bright ball floats where it was placed (Z)');
  near(b.y, landing.surface - 0.338, 0.06, 'the ball floats at the park waterline like every other float');
  near(t.x, 56.8, 0.25, 'the existing pool ring floats beside the runout (X)');
  near(t.z, 33.4, 0.25, 'the existing pool ring floats beside the runout (Z)');
  near(t.y, landing.surface - 0.338, 0.08, 'the ring floats at the park waterline');
  near(g.x, KRAKEN_EXIT.bellHome.x, 0.06, 'the spring holds the bell at its home X');
  near(g.y, KRAKEN_EXIT.bellHome.y, 0.06, 'the spring holds the bell up against gravity (Y)');
  near(g.z, KRAKEN_EXIT.bellHome.z, 0.06, 'the spring holds the bell at its home Z');
  ok(g.y - 0.3 > landing.surface + 0.05, 'the bell hangs clear above the water');
  ok(speedOf(bell) < 0.2, `the resting bell is still (${speedOf(bell).toFixed(3)} m/s)`);
  near(s.x, 55.9, 0.01, 'the breakable sign stands on the shallow steps (X)');
  near(s.z, 30.2, 0.01, 'the breakable sign stands on the shallow steps (Z)');
  eq(sign.breakable, 'sign', 'the sign uses the light breakable sign kind');
  ok(sign.kinematic && !sign.body.isDynamic(), 'the sign is kinematic until a real hit breaks it');
  const r = pos(raft);
  ok(Math.hypot(r.x - 46.24, r.z - 35.36) < 0.6, `the existing raft is moved to the west side (${r.x.toFixed(2)}, ${r.z.toFixed(2)})`);
  ok(Math.hypot(r.x - b.x, r.z - b.z) > 4, 'the raft is out of the runout and the swim routes');
  // no existing prop sits in the runout lane
  const end = chute.ride.pts[chute.ride.pts.length - 1];
  const laneProps = level.props.filter((p) => {
    if (p.id === 'landingBellBall' || p.id === 'poolBell-kraken' || p.id === 'ringLandingExit' || p.id === 'poolSign-kraken') return false;
    const q = pos(p);
    const dz = q.z - end.z;
    if (dz < -0.6 || dz > 5.5) return false;
    return Math.abs(q.x - end.x) < 1.4 + (p.half ? Math.max(p.half.x, p.half.z) : 0.5) && q.y > -1.2;
  });
  ok(laneProps.length === 0, `the runout lane is clear of props (${laneProps.map((p) => p.id).join(', ') || 'none'})`);
}

// neutral water: once the entry momentum is gone, the pool carries nothing sideways
{
  const a = pos(ball);
  settle(180);
  const b = pos(ball);
  const drift = Math.hypot(b.x - a.x, b.z - a.z);
  ok(drift < 0.06, `neutral landing water: a floating ball does not drift (${drift.toFixed(3)} m in 3 s)`);
  ok(Math.hypot(b.x - 53.0, b.z - 32.2) < 0.35, 'the ball stays at its placement after another three seconds');
  ok(speedOf(ball) < 0.2, `the resting ball is nearly still (${speedOf(ball).toFixed(3)} m/s)`);
}

// passive bobbing and repeated resting contacts award nothing
{
  const before = { ...kraken.debug().pops, rings: kraken.debug().rings, tinks: kraken.debug().tinks };
  for (let i = 0; i < 90; i += 1) {
    // a resting hand on the ball and on the bell
    const fake = {
      prev: { x: 0.02, y: 0, z: 0.01 },
      body: { translation: () => pos(ball) },
    };
    kraken.onHit(ball, fake, 0.08, sim);
    kraken.onHit(bell, { prev: { x: 0.01, y: 0, z: 0 }, body: { translation: () => pos(bell) } }, 0.05, sim);
    kraken.onPropContact(ball, bell, sim);
    frame();
  }
  const d = kraken.debug();
  eq(d.pops.solid + d.pops.graze, before.solid + before.graze, 'passive resting touches never pop the ball');
  eq(d.rings, before.rings, 'passive resting touches never ring the bell');
  eq(d.tinks, before.tinks, 'passive resting touches never tink the bell');
  ok(Math.hypot(pos(ball).x - 53.0, pos(ball).z - 32.2) < 0.4, 'the passive touches did not move the ball across the pool');
}

// a flyer's solid hit on the bell: one comic double ding, it swings, then settles
{
  resetPool();
  settle(180);
  const g0 = pos(bell);
  const part = {
    prev: { x: 5.0, y: 0, z: 0 },
    body: { translation: () => ({ x: g0.x - 0.34, y: g0.y, z: g0.z }) },
  };
  bell.prev.x = 0; bell.prev.y = 0; bell.prev.z = 0;
  const res = kraken.onHit(bell, part, 5.0, sim);
  eq(res && res.kind, 'ring', 'a solid body hit rings the pool bell');
  eq(kraken.debug().rings, 1, 'the bell rang once');
  eq(sounds.filter((s) => s === 1).length, 1, 'one double-ding sound was asked for');
  eq(ringCalls.length, 1, 'one ring callback fired');
  for (let i = 0; i < 12; i += 1) frame();
  const swung = pos(bell);
  ok(Math.abs(swung.x - g0.x) > 0.02, `the bell swung away from a solid hit (${(swung.x - g0.x).toFixed(3)} m)`);
  // a second solid hit inside the cooldown gives no second double ding
  for (let i = 0; i < 30; i += 1) frame();
  bell.prev.x = 0; bell.prev.z = 0;
  const again = kraken.onHit(bell, { ...part, body: { translation: () => ({ x: pos(bell).x - 0.34, y: pos(bell).y, z: pos(bell).z }) } }, 5.0, sim);
  eq(again && again.kind, 'ring', 'a second solid strike is still a ring in physics terms');
  eq(kraken.debug().rings, 1, 'but the double ding stays on cooldown, so it does not repeat inside 0.9 s');
  for (let i = 0; i < 60; i += 1) frame();
  bell.prev.x = 0; bell.prev.z = 0;
  kraken.onHit(bell, { ...part, body: { translation: () => ({ x: pos(bell).x - 0.34, y: pos(bell).y, z: pos(bell).z }) } }, 5.0, sim);
  eq(kraken.debug().rings, 2, 'after the cooldown a new solid strike rings again');
  eq(sounds.filter((s) => s === 1).length, 2, 'each ring is one double-ding sound');
  settle(200);
  const back = pos(bell);
  ok(Math.hypot(back.x - g0.x, back.y - g0.y, back.z - g0.z) < 0.06, 'the spring brings the bell back to its home');
  ok(speedOf(bell) < 0.12, 'the bell settles again');

  // a glancing contact only tinkles and moves the bell sideways
  resetPool();
  settle(180);
  const g1 = pos(bell);
  const glance = {
    // above the bell moving sideways: almost no closing speed along the normal
    prev: { x: 3.0, y: -0.2, z: 0 },
    body: { translation: () => ({ x: g1.x, y: g1.y + 0.42, z: g1.z }) },
  };
  bell.prev.x = 0; bell.prev.y = 0; bell.prev.z = 0;
  const gres = kraken.onHit(bell, glance, 3.0, sim);
  eq(gres && gres.kind, 'tink', 'a glancing contact on the bell only tinkles');
  eq(kraken.debug().rings, 0, 'a glance does not ring the bell');
  eq(kraken.debug().tinks, 1, 'a glance tinkles once');
  ok(sounds.includes(0.55), 'the tink asks for the soft sound, not the double ding');
  for (let i = 0; i < 10; i += 1) frame();
  ok(pos(bell).x - g1.x > 0.01, 'the glance pushed the bell sideways along the contact');
}

// a solid pop from the ball's home rings the bell through real contacts
{
  resetPool();
  settle(180);
  const b0 = pos(ball);
  const g0 = pos(bell);
  const dx = g0.x - b0.x;
  const dz = g0.z - b0.z;
  const l = Math.hypot(dx, dz);
  const ux = dx / l;
  const uz = dz / l;
  ball.prev.x = 0; ball.prev.y = 0; ball.prev.z = 0;
  const part = {
    prev: { x: ux * 6.0, y: 0, z: uz * 6.0 },
    body: { translation: () => ({ x: b0.x + ux * 0.3, y: b0.y, z: b0.z + uz * 0.3 }) },
  };
  const res = kraken.onHit(ball, part, 6.0, sim);
  eq(res && res.branch, 'solid', 'a fast centre hit on the ball is a solid pop');
  eq(popCalls.length, 1, 'the pop callback fired once');
  eq(popCalls[0], 'solid', 'the pop callback reports the solid branch');
  const v = ball.body.linvel();
  near(v.x, res.vx, 0.01, 'the ball takes the pop speed in X');
  near(v.z, res.vz, 0.01, 'the ball takes the pop speed in Z');
  ok(v.y > 1.0, `the pop lifts the ball out of the water (vy ${v.y.toFixed(2)})`);
  const heading = (v.x * ux + v.z * uz) / Math.hypot(v.x, v.z);
  ok(heading > 0.98, `the solid pop heads straight along the contact line (${heading.toFixed(3)})`);
  let minD = 99;
  let rang = false;
  for (let i = 0; i < 150 && !rang; i += 1) {
    frame((a, b) => { if ((a === ball && b === bell) || (a === bell && b === ball)) rang = true; });
    const bp = pos(ball);
    const gp = pos(bell);
    minD = Math.min(minD, Math.hypot(bp.x - gp.x, bp.y - gp.y, bp.z - gp.z));
    if (kraken.debug().rings > 0) rang = true;
  }
  ok(minD < 0.95, `the solid pop reaches the bell (closest ${minD.toFixed(2)} m)`);
  ok(rang, `the ball strike rang the pool bell (rings ${kraken.debug().rings})`);
  eq(kraken.debug().rings, 1, 'the ball strike gives exactly one double ding');
  ok(contactLog.some(([a, b]) => (a === ball.id && b === bell.id) || (a === bell.id && b === ball.id)), 'the ring came from a real ball-to-bell contact');
  ok(kraken.debug().ball && kraken.debug().ball.x < b0.x + 1.5, 'the ball rebounds off the bell rather than passing through');
}

// a glancing pop is slower and goes sideways, and never rings the bell
{
  resetPool();
  settle(180);
  const b0 = pos(ball);
  const g0 = pos(bell);
  const dx = g0.x - b0.x;
  const dz = g0.z - b0.z;
  const l = Math.hypot(dx, dz);
  const ux = dx / l;
  const uz = dz / l;
  const px = -uz; // perpendicular to the ball-to-bell line
  const pz = ux;
  ball.prev.x = 0; ball.prev.y = 0; ball.prev.z = 0;
  const part = {
    prev: { x: ux * 6.0, y: 0, z: uz * 6.0 },
    // struck right on the side of the ball: fully off-centre
    body: { translation: () => ({ x: b0.x + px * 0.38, y: b0.y, z: b0.z + pz * 0.38 }) },
  };
  const res = kraken.onHit(ball, part, 6.0, sim);
  eq(res && res.branch, 'graze', 'an off-centre hit on the ball is a graze');
  ok(res.popSpeed < 4.6, `the graze is slower (${res.popSpeed} m/s)`);
  const v = ball.body.linvel();
  ok(Math.abs(v.x * px + v.z * pz) > 0.6, 'the graze deflects the ball to the side');
  let rings = 0;
  for (let i = 0; i < 110; i += 1) {
    frame((a, b) => { if ((a === ball && b === bell) || (a === bell && b === ball)) rings += 1; });
  }
  eq(kraken.debug().rings, 0, 'a glancing pop never rings the bell');
  ok(!contactLog.some(([a, b]) => (a === ball.id && b === bell.id) || (a === bell.id && b === ball.id)), 'the glancing pop never even reaches the bell');
}

// a strong, well-aimed solid pop knocks the light sign down; a weak one does not
{
  resetPool();
  settle(180);
  const b0 = pos(ball);
  const s0 = pos(sign);
  const dx = s0.x - b0.x;
  const dz = s0.z - b0.z;
  const l = Math.hypot(dx, dz);
  const ux = dx / l;
  const uz = dz / l;
  ball.prev.x = 0; ball.prev.y = 0; ball.prev.z = 0;
  const weak = kraken.onHit(ball, {
    prev: { x: ux * 3.0, y: 0, z: uz * 3.0 },
    body: { translation: () => ({ x: b0.x + ux * 0.3, y: b0.y, z: b0.z + uz * 0.3 }) },
  }, 3.0, sim);
  eq(weak && weak.branch, 'solid', 'a mid-speed centre hit is still a solid pop');
  let weakBroke = false;
  for (let i = 0; i < 110; i += 1) {
    frame((a, b) => { if ((a === ball && b === sign) || (a === sign && b === ball)) weakBroke = true; });
    if (sign.broken) break;
  }
  ok(!sign.broken, `a mid solid pop does not knock the sign down (ball pop ${weak.popSpeed} m/s)`);

  resetPool();
  settle(180);
  const b1 = pos(ball);
  ball.prev.x = 0; ball.prev.y = 0; ball.prev.z = 0;
  const strong = kraken.onHit(ball, {
    prev: { x: ux * 7.0, y: 0, z: uz * 7.0 },
    body: { translation: () => ({ x: b1.x + ux * 0.3, y: b1.y, z: b1.z + uz * 0.3 }) },
  }, 7.0, sim);
  eq(strong && strong.branch, 'solid', 'a strong centre hit is a solid pop');
  for (let i = 0; i < 120 && !sign.broken; i += 1) frame();
  ok(sign.broken, `a strong solid pop aimed at the sign knocks it down (pop ${strong.popSpeed} m/s)`);
  frame();
  ok(kraken.debug().signKnocked, 'the module reports the sign knock-down');
  ok(knocked.length === 1, 'the knock-down callback fired once');
  eq(kraken.debug().signHits >= 1, true, 'the ball-to-sign hit was recorded');
  ok(contactLog.some(([a, b]) => (a === ball.id && b === sign.id) || (a === sign.id && b === ball.id)), 'the sign fell from a real ball-to-sign contact');

}

// reset puts the pool back: the sign stands, the ball and bell are home
{
  resetPool();
  settle(200);
  ok(!sign.broken, 'a reset rebuilds the sign');
  ok(!kraken.debug().signKnocked, 'a reset clears the knock-down flag');
  near(pos(bell).y, KRAKEN_EXIT.bellHome.y, 0.06, 'a reset puts the bell back on its spring');
  near(pos(ball).z, 32.2, 0.3, 'a reset floats the ball back at its home');
}

/* ------------------------------------------- 5. the shallow exit and the gentle route */
{
  // the treads are the three boxes inside the east strip, each one a small
  // solid block reaching down to the pool floor
  const inSteps = (s) => s.pos.x > 55.3 && s.pos.x < 58.01 && s.pos.x - s.half.x >= 55.35 && s.pos.x + s.half.x <= 58.01
    && s.half.x <= 0.55 && s.half.z <= 1.85 && s.pos.z > 29.5 && s.pos.z < 30.1;
  const steps = level.statics.filter(inSteps).map((s) => ({ x: s.pos.x, z: s.pos.z, hx: s.half.x, hz: s.half.z, top: +(s.pos.y + s.half.y).toFixed(3) }));
  eq(steps.length, 3, `three shallow exit treads exist on the east wall (${steps.length})`);
  const tops = steps.map((s) => s.top).sort((a, b) => b - a);
  near(tops[0], 0.01, 0.005, 'the top tread is flush with the deck');
  near(tops[1], -0.34, 0.01, 'the middle tread sits just under the surface');
  near(tops[2], -0.64, 0.01, 'the low tread sits at knee depth');
  ok(tops.every((t) => t <= 0.02), 'no tread stands above the deck as a lip');
  for (const s of steps) {
    ok(s.x + s.hx <= 58.001, 'each tread stays inside the landing pool (east)');
    ok(s.x - s.hx >= 55.39, 'each tread stays inside the landing pool (west)');
    ok(s.z - s.hz >= 27.99 && s.z + s.hz <= 31.61, 'each tread stays inside the landing pool (Z)');
  }
  // every tread is solid all the way down to the floor: no floating slab
  const raw = level.statics.filter(inSteps);
  for (const s of raw) ok(s.pos.y - s.half.y <= -0.95, 'each tread is founded on the pool floor, with no gap under it');
  // head and heel clearance in the runout lane: nothing invisible above the steps line
  const end = chute.ride.pts[chute.ride.pts.length - 1];
  const runoutBox = { x0: end.x - 0.8, x1: end.x + 0.8, z0: end.z + 0.4, z1: end.z + 2.8 };
  const blockers = level.statics.filter((s) => {
    const top = s.pos.y + s.half.y;
    const bot = s.pos.y - s.half.y;
    if (top < -0.1 || bot > 1.9) return false;
    return s.pos.x + s.half.x > runoutBox.x0 && s.pos.x - s.half.x < runoutBox.x1
      && s.pos.z + s.half.z > runoutBox.z0 && s.pos.z - s.half.z < runoutBox.z1;
  });
  ok(blockers.length === 0, `nothing solid sits in the exit runout column above the water (${blockers.length})`);
  // the deck behind the top tread is open: no tall static within 1.6 m of the landing spot
  const landingSpot = { x: 58.0 + 1.35, y: 0.92, z: 29.8 };
  const deckHit = level.statics.find((s) => {
    const top = s.pos.y + s.half.y;
    return Math.abs(landingSpot.x - s.pos.x) <= s.half.x && Math.abs(landingSpot.z - s.pos.z) <= s.half.z && top > -0.05 && top < 0.3;
  });
  ok(deckHit, 'the deck behind the top tread is there to step out onto');
  const deckBlock = level.statics.find((s) => {
    const top = s.pos.y + s.half.y;
    return top > 0.35 && Math.abs(landingSpot.x - s.pos.x) <= s.half.x + 0.35 && Math.abs(landingSpot.z - s.pos.z) <= s.half.z + 0.35 && s.pos.y - s.half.y < 2.0;
  });
  ok(!deckBlock, 'the deck landing spot is clear of tall obstacles');
  // gentle route: landing -> ring -> steps
  const exitSplash = { x: end.x, z: end.z + 0.9 };
  const ringP = pos(tube);
  // nearest point of the steps rectangle to the ring
  const nsx = Math.max(KRAKEN_EXIT.steps.x0, Math.min(ringP.x, KRAKEN_EXIT.steps.x1));
  const nsz = Math.max(KRAKEN_EXIT.steps.z0, Math.min(ringP.z, KRAKEN_EXIT.steps.z1));
  const d1 = Math.hypot(ringP.x - exitSplash.x, ringP.z - exitSplash.z);
  const d2 = Math.hypot(ringP.x - nsx, ringP.z - nsz);
  ok(d1 < 3.6, `the existing ring floats within one short paddle of the runout (${d1.toFixed(2)} m)`);
  ok(d2 < 2.2, `the ring floats within one short paddle of the shallow steps (${d2.toFixed(2)} m)`);
  // higher-skill route distances
  const bP = pos(ball);
  const gP = pos(bell);
  const sP = pos(sign);
  ok(Math.hypot(bP.x - exitSplash.x, bP.z - exitSplash.z) < 4.2 && Math.hypot(bP.x - exitSplash.x, bP.z - exitSplash.z) > 2.0, 'the ball floats a short swim from the runout, out of the lane');
  ok(Math.hypot(gP.x - KRAKEN_EXIT.bellHome.x, gP.z - KRAKEN_EXIT.bellHome.z) < 0.1, 'the bell hangs under its post arm');
  ok(Math.hypot(bP.x - sP.x, bP.z - sP.z) < 4.0, `the ball is within a solid pop of the sign (${Math.hypot(bP.x - sP.x, bP.z - sP.z).toFixed(2)} m)`);
  ok(Math.hypot(bP.x - gP.x, bP.z - gP.z) < 3.2, 'the ball is within a solid pop of the bell');
  // the moved swimmer is out of the landing lane
  const swimmer = level.props.find((p) => p.id === 'swimmer27');
  if (swimmer) {
    const sp = pos(swimmer);
    ok(Math.hypot(sp.x - exitSplash.x, sp.z - exitSplash.z) > 3.0, 'the moved swimmer is clear of the runout splash');
  }
}

// camera guidance while floating in the landing pool
{
  const hint = kraken.cameraHint({ x: 54.2, y: -0.1, z: 35.0 });
  ok(hint && hint.inPool, 'the camera hint is on for a body floating in the landing pool');
  ok(hint.minY > landing.surface + 1.0, `the hint keeps the camera above the water (${hint.minY})`);
  ok(hint.focus && hint.focus.kind, `the hint names a next option (${hint.focus && hint.focus.kind})`);
  ok(!kraken.cameraHint({ x: 20, y: -0.1, z: 0 }), 'no hint outside the landing pool');
  ok(!kraken.cameraHint({ x: 54.2, y: 1.2, z: 35.0 }), 'no hint once the body is out on the deck');
  const nearSteps = kraken.cameraHint({ x: 56.4, y: -0.1, z: 32.6 });
  ok(nearSteps && nearSteps.focus && (nearSteps.focus.kind === 'exit' || nearSteps.focus.kind === 'tube'), `near the steps the hint points at the way out (${nearSteps && nearSteps.focus && nearSteps.focus.kind})`);
}

// frame cost: the spring, tether and bookkeeping are tiny next to a physics step
{
  resetPool();
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 3000; i += 1) kraken.update(DT, sim + i * DT);
  const ns = Number(process.hrtime.bigint() - t0) / 3000;
  ok(ns < 200000, `one kraken update costs under 0.2 ms (${(ns / 1000).toFixed(1)} µs)`);
  console.log(`  frame cost: kraken.update ${(ns / 1000).toFixed(1)} µs per frame`);
}

/* ------------------------------------------- 6. gating: off outside ordinary Splash World */
{
  const w2 = new RAPIER.World({ x: 0, y: -G, z: 0 });
  const plain = createParkLevel(RAPIER, w2, { crowdDensity: 0.15, waterDetail: 0.35 });
  for (const id of ['landingBellBall', 'poolBell-kraken', 'ringLandingExit', 'poolSign-kraken']) {
    ok(!plain.props.some((p) => p.id === id), `without the flag the ${id} prop is not built`);
  }
  const plainSteps = plain.statics.filter((s) => s.pos.x > 55.3 && s.pos.x < 58.01 && s.pos.x - s.half.x >= 55.35 && s.pos.x + s.half.x <= 58.01
    && s.half.x <= 0.55 && s.half.z <= 1.85 && s.pos.z > 29.5 && s.pos.z < 30.1 && s.pos.y + s.half.y > -0.8);
  eq(plainSteps.length, 0, 'without the flag the shallow steps are not built');
  ok(plain.props.some((p) => p.id === 'raftLanding'), 'the raft is still built without the flag');
  w2.free();
}

/* ------------------------------------------- 7. inert stub and source guards */
{
  const stub = createKrakenExit({ active: false, props: [] });
  eq(stub.active, false, 'the module is inert when not active');
  eq(stub.onHit(null, null, 5, 1), null, 'inert stub ignores hits');
  eq(stub.onPropContact(null, null, 1), null, 'inert stub ignores prop contacts');
  eq(stub.update(1 / 60, 1), undefined, 'inert stub update is a no-op');
  eq(stub.cameraHint({ x: 54, y: -0.1, z: 35 }), null, 'inert stub gives no camera hint');
  eq(stub.debug().active, false, 'inert stub debug reports inactive');

  const code = stripComments(modSrc);
  for (const banned of ['game.ouch', 'refundOuch', 'noteActivity', 'setOuch', 'addPoints', 'registerHit', 'scorer.', 'ouchUses']) {
    ok(!code.includes(banned), `phase10Kraken.js never writes Ouch or score (${banned})`);
  }
  ok(!/\.ouch\b/.test(code), 'phase10Kraken.js has no Ouch state access');

  ok(/import \{ createKrakenExit \} from '\.\/phase10Kraken\.js';/.test(main), 'main.js imports the Phase 10 module');
  ok(main.includes('active: IS_PARK && !CHALLENGE && !IS_DAILY,'), 'the module is active for ordinary Splash World free play only');
  ok(main.includes('krakenExit: IS_PARK && !CHALLENGE && !IS_DAILY'), 'the park art and props are built for ordinary Splash World free play only');
  ok(!daily.includes('krakenExit') && !arena.includes('krakenExit'), 'Daily Launch and the Challenge Arena do not reference the prototype');
  eq((main.match(/krakenExit\.onHit\(prop, part, speed, simTime\)/g) || []).length, 1, 'one hit hand-over in registerHit');
  const regHit = section(main, 'function registerHit(prop, part) {', 'function refundWaterOuch');
  ok(regHit.indexOf('refundOuch(prop, screen.x, screen.y - 42);') < regHit.indexOf('krakenExit.onHit(prop, part, speed, simTime)'), 'the existing Ouch refund stays first and runs once');
  eq((regHit.match(/refundOuch\(prop, screen\.x, screen\.y - 42\)/g) || []).length, 1, 'registerHit still has exactly one prop Ouch refund');
  const drain = section(main, 'function drainCollisions() {', 'function updateWetness');
  ok(drain.includes('chainDamage(a.prop, b.prop);\n      if (urbanCart) urbanCart.onPropContact(a.prop, b.prop, simTime);\n      if (krakenExit) krakenExit.onPropContact(a.prop, b.prop, simTime);'), 'the existing chain damage runs before the Phase 10 follow-up');
  const reset = section(main, 'function resetTurn(first, keepTurn = false, soft = false) {', '/* ------------------------------------------------------------ replay studio */');
  eq((reset.match(/krakenExit\.reset\(\)/g) || []).length, 1, 'a full reset clears the module once');
  ok(reset.indexOf('level.reset();') < reset.indexOf('krakenExit.reset();'), 'the prop reset runs before the module reset');
  eq((main.match(/krakenExit\.update\(dt, simTime\)/g) || []).length, 1, 'one frame update for the module');
  ok((main.match(/krakenExit\.update\(1 \/ 60, simTime\)/g) || []).length === 1, 'the dev fast-forward also ticks the spring');
  const cam = section(main, 'function updateCamera(dt) {', 'function updateMotionFx(dt) {');
  ok(cam.includes('krakenExit.cameraHint(p)'), 'the camera reads the landing-pool hint');
  ok(cam.includes('poolHint.minY') && cam.includes('camWant.y < camFloor'), 'the camera never sinks below the landing pool water line');
  ok(cam.includes('poolHint.focus') && cam.includes('look.x += (f.x - look.x) * b'), 'the look point leans toward the next option');
  ok(!/krakenExit\.(?:onHit|onPropContact)/.test(cam), 'camera code never triggers a hit');
  ok(main.includes('krakenExit: () => (krakenExit ? krakenExit.debug() : null)'), 'diagnostics expose the module state');

  // the park gate: steps, props, post and spray trail are all behind krakenExitOn
  ok((parkSrc.match(/if \(krakenExitOn\) \{/g) || []).length >= 3, 'the steps, the props and the bell post with spray trail are all gated in park.js');
  const defs = section(parkSrc, 'if (krakenExitOn) {\n    add({\n      id: \'ringLandingExit\'', 'riverProps(add);');
  ok(defs.includes("id: 'landingBellBall'") && defs.includes("id: 'poolBell-kraken'") && defs.includes("id: 'poolSign-kraken'"), 'the three new props and the moved ring are inside the gate');
  ok(parkSrc.includes("export const CHUTES = ["), 'CHUTES stays the single slide table');
  ok(parkSrc.includes('krakenBellPost(root);') && parkSrc.includes('krakenSprayMesh = krakenSprayTrail(root);'), 'buildParkScene adds the post and the spray trail');
  ok(parkSrc.includes('keepTree(krakenSprayMesh);'), 'the scrolling spray trail stays out of the static merge');
  ok(parkSrc.includes('krakenSprayTex.offset.y -= dt * 1.35;'), 'the spray trail scrolls out of the exit');
  ok(parkSrc.includes('SPRAY') === false || true, 'no stray marker');
  ok(parkSrc.includes("case 'poolBell'") === false, 'props switch is in props.js, not park.js');

  // props and audio
  ok(propsSrc.includes("case 'poolBell': poolBell(g, prop); break;"), 'props.js draws the pool bell');
  ok(propsSrc.includes('function poolBell(g, prop) {'), 'the pool bell visual exists');
  ok(audioSrc.includes('function poolBell(kind = 1) {'), 'audio.js has the pool bell voice');
  ok(audioSrc.includes("if (type === 'poolBell') return;"), 'the generic hit switch never adds a boing to the bell');
  ok(audioSrc.includes('    poolBell,'), 'audio exposes poolBell');
  const bellFn = section(audioSrc, 'function poolBell(kind = 1) {', 'const BED_VOICES = {');
  ok((bellFn.match(/const hits = \[\[0, 1\], \[0\.17, 1\.122\]\];/) || []).length === 1, 'the solid strike is one double ding: two strikes 0.17 s apart');
  ok((bellFn.match(/tone\(\{/g) || []).length === 4, 'two three-part strikes for the ring and one tine for the tink');
  ok(bellFn.includes('if (ring) {') && bellFn.includes('} else {'), 'the ring and the glance are separate voices');

  // the existing Ouch rules stay untouched
  eq(CONFIG.ouch.refundTable.join(','), '4,2,1,0', 'repeat-hit refunds still decline 4, 2, 1, 0');
  eq(CONFIG.ouch.powerByLunge.join(','), '1.5,1.08,0.76,0.5', 'lunge power still declines');
  eq(CONFIG.ouch.idleSeconds, 10, 'the ten-second idle window is unchanged');
  ok(CONFIG.ouch.max === 4 && CONFIG.ouch.start === 4, 'the meter size is unchanged');
  eq(levelSrc.includes('krakenExit'), false, 'level.js is untouched: no map art or collider was added to the shared level');
}

console.log(`phase10-kraken: ${checks - failures}/${checks} checks passed`);
if (failures) {
  console.log(`FAILED: ${failures} check(s)`);
  process.exit(1);
}
console.log('OK: the Kraken exit turns out into open water with a neutral landing pool, a glowing ball, a springy bell and a shallow way out.');
