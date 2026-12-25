// Phase 09 — Urban Jungle: the runaway shopping cart prototype.
//
// Pure rules (branch by contact direction and speed, castor roll maths) are
// checked directly, the roll is measured against real Rapier physics, and the
// wiring in main.js is pinned so the prototype stays Urban-Jungle-free-play only
// and never touches Ouch or the scorer.
import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { CART_PROTO, rollTarget, classifyCartImpact, cartWheelRoll, createUrbanCart } from '../src/urbanCart.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const main = read('src/main.js');
const cartSrc = read('src/urbanCart.js');
const level = read('src/level.js');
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

/* ------------------------------------------- 1. the current stall group */
const posOfDef = (id) => {
  const m = level.match(new RegExp(`id: '${id}'[^\\n]*?pos: \\{ x: (-?[\\d.]+), y: (-?[\\d.]+), z: (-?[\\d.]+)`));
  return m ? { x: +m[1], y: +m[2], z: +m[3] } : null;
};
const at = {
  cart2: posOfDef('cart2'),
  board1: posOfDef('board1'),
  news1: posOfDef('news1'),
  bin3: posOfDef('bin3'),
  boom3: posOfDef('boom3'),
  npc4: posOfDef('npc4'),
};
{
  for (const [id, p] of Object.entries(at)) ok(p, `${id}: found in level.js`);
  near(at.cart2.x, 15.45, 0.01, 'cart2 is the saved preview trolley at X 15.45');
  near(at.cart2.z, 8.55, 0.01, 'cart2 is at Z 8.55');
  near(at.board1.x, 12.1, 0.01, 'board1 is the sandwich board at X 12.1');
  near(at.board1.z, 5.5, 0.01, 'board1 is at Z 5.5');
  near(at.news1.x, 15.2, 0.01, 'news1 is the news box at X 15.2');
  near(at.news1.z, 5.6, 0.01, 'news1 is at Z 5.6');
  near(at.bin3.x, 18.4, 0.01, 'bin3 is the garbage can at X 18.4');
  near(at.bin3.z, 5.0, 0.01, 'bin3 is at Z 5.0');
  near(at.boom3.x, 15.0, 0.01, 'boom3 is the red explosive crate at X 15.0');
  near(at.boom3.z, 4.85, 0.01, 'boom3 is at Z 4.85');
  ok(/id: 'boom3'[^\n]*explosive: true/.test(level), 'boom3 is still an armed explosive crate');
  near(at.npc4.x, 18.1, 0.01, 'npc4 is the walking vendor figure beside the stall');
  ok(/id: 'npc4'[\s\S]{0,320}?walk: \{ from: \{ x: 18\.1/.test(level), 'npc4 still walks the stall pavement');
  ok(/id: 'canopy2'[^\n]*name: 'CAFE AWNING', pos: \{ x: 24\.35/.test(level), 'canopy2 has moved to the cafe awning (24.35, -7.1)');
  // the group is reachable from one ground swipe: measured first lunge is ~5.0 m
  const d = (p) => Math.hypot(p.x - at.cart2.x, p.z - at.cart2.z);
  ok(d(at.board1) < 5, `board1 sits within one first ground swipe of cart2 (${d(at.board1).toFixed(2)} m)`);
  ok(d(at.news1) < 3.1, `news1 sits within one lunge of cart2 (${d(at.news1).toFixed(2)} m)`);
  ok(d(at.boom3) < 4, `boom3 sits within one lunge of cart2 (${d(at.boom3).toFixed(2)} m)`);
  ok(d(at.bin3) < 5, `bin3 sits within one first ground swipe of cart2 (${d(at.bin3).toFixed(2)} m)`);
}

/* ------------------------------------------- 2. branch depends on direction + speed */
const group = { board: at.board1, news: at.news1, bin: at.bin3, boom: at.boom3 };
const toBoard = { dx: at.board1.x - at.cart2.x, dz: at.board1.z - at.cart2.z };
const toBin = { dx: at.bin3.x - at.cart2.x, dz: at.bin3.z - at.cart2.z };
{
  eq(CART_PROTO.cartId, 'cart2', 'prototype reuses cart2');
  eq(CART_PROTO.boardId, 'board1', 'prototype reuses board1');
  eq(CART_PROTO.newsId, 'news1', 'prototype reuses news1');
  eq(CART_PROTO.binId, 'bin3', 'prototype reuses bin3');
  eq(CART_PROTO.boomId, 'boom3', 'prototype reuses boom3');
  eq(CART_PROTO.vendorId, 'npc4', 'prototype uses the nearby stall figure as vendor');

  const parked = classifyCartImpact({ speed: 0.4, dx: 1, dz: 0, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  eq(parked.branch, 'parked', 'a slow touch is parked: no roll and no branch');
  eq(parked.rollSpeed, 0, 'parked contact sets no roll speed');
  eq(parked.target, 'none', 'parked contact has no target');

  const graze = classifyCartImpact({ speed: 2.0, ...toBoard, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  eq(graze.branch, 'graze', 'a shallow 2.0 m/s hit is a graze');
  eq(graze.target, 'board', 'a shallow hit aimed at the sign predicts the board');
  eq(graze.road, false, 'the shallow graze runs out before the road');
  ok(graze.reach >= graze.at && graze.at > 3, `the graze reaches the board (${graze.reach} m of reach, board at ${graze.at} m)`);
  near(graze.dx, toBoard.dx / Math.hypot(toBoard.dx, toBoard.dz), 0.001, 'the roll direction is the contact direction, not steered');
  near(graze.dz, toBoard.dz / Math.hypot(toBoard.dx, toBoard.dz), 0.001, 'the roll direction keeps the contact heading');

  const hardBoard = classifyCartImpact({ speed: 4.5, ...toBoard, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  eq(hardBoard.branch, 'strong', 'a 4.5 m/s hit is a strong hit');
  eq(hardBoard.target, 'board', 'the strong hit still starts at the sign');
  eq(hardBoard.road, true, 'the strong hit carries on to the kerb after the sign');
  ok(hardBoard.rollSpeed > graze.rollSpeed, 'the strong hit rolls faster than the graze');

  // a stronger angle toward the open kerb goes into the road
  const roadHit = classifyCartImpact({ speed: 4.5, dx: -0.42, dz: -0.91, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  eq(roadHit.branch, 'strong', 'the strong road angle is a strong hit');
  eq(roadHit.target, 'road', 'the open angle predicts the road directly');
  eq(roadHit.road, true, 'the open strong angle reaches the kerb');
  ok(roadHit.xKerb > 12 && roadHit.xKerb < 15, `the open angle enters the road at X ${roadHit.xKerb}`);

  // the same road angle as a graze does not reach the road
  const roadGraze = classifyCartImpact({ speed: 2.0, dx: -0.42, dz: -0.91, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  eq(roadGraze.branch, 'graze', 'the 2.0 m/s road angle is a graze');
  eq(roadGraze.road, false, 'the road graze stops short of the kerb');

  // direction toward the bin and toward the explosive are real predictions
  const toBoom = { dx: at.boom3.x - at.cart2.x, dz: at.boom3.z - at.cart2.z };
  const boomHit = classifyCartImpact({ speed: 4.4, ...toBoom, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  ok(boomHit.target === 'news' || boomHit.target === 'explosive', `the straight-south hit passes the news box / red crate first (${boomHit.target})`);
  eq(boomHit.road, true, 'the straight-south strong hit carries on into the road');
  const binHit = classifyCartImpact({ speed: 4.6, ...toBin, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  eq(binHit.branch, 'strong', 'a fast hit toward the bin is strong');
  ok(binHit.target === 'bin' || binHit.target === 'road', `a fast hit toward the bin heads for the bin or the road (${binHit.target})`);

  // nothing is magnetic: the same speed in a different direction rolls elsewhere
  const east = classifyCartImpact({ speed: 4.5, dx: 1, dz: 0, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  const west = classifyCartImpact({ speed: 4.5, dx: -1, dz: 0, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  ok(east.dx !== west.dx, 'opposite contacts roll opposite ways');
  eq(east.dz, 0, 'an eastward hit does not bend south toward the road');
  eq(west.dz, 0, 'a westward hit does not bend toward the kerb');

  // sideways contacts roll faster than end-on contacts at the same speed
  const sideHit = classifyCartImpact({ speed: 2.0, dx: Math.sin(0.5), dz: Math.cos(0.5), x: at.cart2.x, z: at.cart2.z, yaw: 0.5 });
  const endHit = classifyCartImpact({ speed: 2.0, dx: Math.cos(0.5), dz: -Math.sin(0.5), x: at.cart2.x, z: at.cart2.z, yaw: 0.5 });
  near(sideHit.side, 1, 0.001, 'a contact on the trolley side reads sideways');
  near(endHit.side, 0, 0.001, 'a contact on the trolley end reads end-on');
  ok(sideHit.rollSpeed > endHit.rollSpeed, 'a sideways contact rolls the trolley faster than an end-on hit');

  // broken numbers never throw or steer
  const junk = classifyCartImpact({ speed: NaN, dx: NaN, dz: NaN, x: NaN, z: NaN, yaw: NaN });
  ok(Number.isFinite(junk.rollSpeed), 'missing numbers produce a finite result');
  ok(Boolean(rollTarget()), 'an empty target query is safe');
  ok(Boolean(rollTarget({ dx: 1, dz: 0, reach: 5, group })), 'an open roll returns a target record');
  ok(!rollTarget({ dx: 1, dz: 0, reach: 5, group }).road, 'an eastward roll never reports the road');
}

/* ------------------------------------------- 3. wheel roll maths */
{
  const still = cartWheelRoll({ vx: 0, vz: 0, yaw: 0.5, dt: 1 / 60, spin: 2 });
  near(still.spin, 2, 1e-9, 'a parked trolley does not spin its wheels');
  eq(still.swivel, null, 'a parked trolley keeps its castor heading');
  const fwd = cartWheelRoll({ vx: Math.cos(0.5), vz: -Math.sin(0.5), yaw: 0.5, dt: 1 / 60, spin: 0 });
  near(fwd.swivel, 0, 1e-9, 'rolling along the trolley length points the castors forward');
  near(fwd.spin, -(1 / CART_PROTO.wheelRadius) / 60, 0.05, 'wheel spin is speed / radius per second');
  const back = cartWheelRoll({ vx: -Math.cos(0.5), vz: Math.sin(0.5), yaw: 0.5, dt: 1 / 60 });
  near(Math.abs(back.swivel), Math.PI, 1e-6, 'rolling backwards flips the castors');
  const side = cartWheelRoll({ vx: Math.sin(0.5), vz: Math.cos(0.5), yaw: 0.5, dt: 1 / 60 });
  near(Math.abs(side.swivel), Math.PI / 2, 1e-6, 'a sideways slide swings the castors across');
  const faster = cartWheelRoll({ vx: 3, vz: 0, yaw: 0, dt: 1 / 60 });
  const slower = cartWheelRoll({ vx: 1, vz: 0, yaw: 0, dt: 1 / 60 });
  ok(Math.abs(faster.spin) > Math.abs(slower.spin), 'a faster roll turns the wheels faster');
  ok(Math.abs(cartWheelRoll({ vx: 2, vz: 0, yaw: 0, dt: 0.05 }).spin) > Math.abs(cartWheelRoll({ vx: 2, vz: 0, yaw: 0, dt: 0.01 }).spin), 'a longer step turns the wheels further');
}

/* ------------------------------------------- 4. real Rapier roll, measured */
await RAPIER.init();
{
  const build = (damping, friction) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 120;
    const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(RAPIER.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(at.cart2.x, 0.5, at.cart2.z)
        .setLinearDamping(damping).setAngularDamping(CART_PROTO.rollYawDamping).setCcdEnabled(true)
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.45, 0.5, 0.34).setDensity(20).setFriction(friction).setRestitution(0.05), body
    );
    col.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    body.setEnabledRotations(false, true, false, true);
    return { world, body };
  };
  const rollWith = (res) => {
    const { world, body } = build(CART_PROTO.rollDamping, CART_PROTO.rollFriction);
    body.setLinvel({ x: res.rollSpeed * res.dx, y: 0, z: res.rollSpeed * res.dz }, true);
    for (let i = 0; i < Math.round(CART_PROTO.rollWatchSeconds * 120); i += 1) world.step();
    const t = body.translation();
    const out = { x: t.x, z: t.z, dist: Math.hypot(t.x - at.cart2.x, t.z - at.cart2.z), y: t.y };
    world.free();
    return out;
  };
  const graze = classifyCartImpact({ speed: 2.0, ...toBoard, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  const grazeEnd = rollWith(graze);
  ok(grazeEnd.dist >= 3.6, `a 2.0 m/s graze rolls far enough to reach the board (${grazeEnd.dist.toFixed(2)} m)`);
  ok(grazeEnd.dist >= graze.at, 'the measured graze roll covers the predicted contact distance');
  ok(grazeEnd.dist < 6, `the graze does not run away across the block (${grazeEnd.dist.toFixed(2)} m)`);
  ok(Math.abs(grazeEnd.y - 0.5) < 0.05, 'the trolley stays on its wheels (yaw-only body stays upright)');

  const strong = classifyCartImpact({ speed: 4.5, dx: -0.42, dz: -0.91, x: at.cart2.x, z: at.cart2.z, yaw: 0.5, group });
  const strongEnd = rollWith(strong);
  ok(strongEnd.z < CART_PROTO.kerbZ, `the strong open-angle hit rolls onto the road (z ${strongEnd.z.toFixed(2)} < kerb ${CART_PROTO.kerbZ})`);
  ok(strongEnd.dist > grazeEnd.dist, 'the strong hit travels further than the graze');

  // a wider corridor of props on the path: the red crate sits visible and optional
  ok(at.boom3.x !== at.board1.x && at.boom3.z !== at.bin3.z, 'the red crate is a separate object on the pavement, not on the board line');
}

/* ------------------------------------------- 5. inert stub outside Urban Jungle free play */
{
  const stub = createUrbanCart({ active: false, props: [], RAPIER: null });
  eq(stub.active, false, 'the prototype is inert when not active');
  eq(stub.onHit(null, null, 5, 1), null, 'inert stub ignores hits');
  eq(stub.update(1 / 60, 1), undefined, 'inert stub update is a no-op');
  eq(stub.frame(1), null, 'inert stub requests no camera framing');
  eq(stub.glancePoint(1), null, 'inert stub has no vendor glance');
  eq(stub.cancelFrame(1), false, 'inert stub cannot cancel a frame');
  ok(stub.debug().active === false, 'inert stub reports active false');
}

/* ------------------------------------------- 6. source wiring and guards */
{
  const code = stripComments(cartSrc);
  for (const banned of ['game.ouch', 'refundOuch', 'noteActivity', 'setOuch', 'addPoints', 'registerHit', 'scorer.']) {
    ok(!code.includes(banned), `urbanCart.js never writes Ouch or score (${banned})`);
  }
  ok(!/\.ouch\b/.test(code), 'urbanCart.js has no Ouch state access');

  ok(/import \{ createUrbanCart \} from '\.\/urbanCart\.js';/.test(main), 'main.js imports the prototype module');
  ok(/active: IS_STREET && !CHALLENGE,/.test(main), 'the prototype is built for Urban Jungle free play only (not Daily, not Challenge Arena)');
  ok(!/active: IS_STREET && !CHALLENGE[\s\S]{0,80}IS_DAILY/.test(main), 'the gate does not depend on a Daily flag trick');
  ok(!daily.includes('urbanCart') && !arena.includes('urbanCart'), 'Daily Launch and Challenge Arena do not reference the prototype');

  const regHit = section(main, 'function registerHit(prop, part) {', 'function flashWord(prop, speed, screen)');
  eq((regHit.match(/urbanCart\.onHit\(/g) || []).length, 1, 'registerHit hands the trolley one hit per valid event');
  ok(regHit.indexOf('urbanCart.onHit(') > regHit.indexOf('prop.lastHit = simTime;'), 'the trollery branch runs only after the hit is accepted and cooled down');
  ok(regHit.indexOf('urbanCart.onHit(') > regHit.indexOf('refundOuch(prop'), 'the existing Ouch refund stays the only Ouch payment');

  const drain = section(main, 'function drainCollisions() {', '/** Freeze the world for a beat');
  eq((drain.match(/urbanCart\.onPropContact\(/g) || []).length, 1, 'prop contacts are handed over once in drainCollisions');
  ok(drain.includes('chainDamage(a.prop, b.prop);\n      if (urbanCart) urbanCart.onPropContact(a.prop, b.prop, simTime);'), 'the existing chain damage runs before the prototype follow-up');

  const reset = section(main, 'function resetTurn(first, keepTurn = false, soft = false) {', '/* ------------------------------------------------------------ replay studio */');
  eq((reset.match(/urbanCart\.reset\(\)/g) || []).length, 1, 'a full reset clears the prototype once');
  ok(reset.indexOf('level.reset();') < reset.indexOf('urbanCart.reset();'), 'the prop reset runs before the prototype reset');

  ok((main.match(/urbanCart\.update\(dt, simTime\)/g) || []).length === 1, 'one frame update for the prototype');
  ok((main.match(/urbanCart\.update\(1 \/ 60, simTime\)/g) || []).length === 1, 'the dev stepSim fast-forward also ticks the wheels');
  ok(main.indexOf('syncMeshes(dt);\n  if (urbanCart) urbanCart.update(dt, simTime);') > 0, 'the prototype updates after the meshes are synced');

  const cam = section(main, 'function updateCamera(dt) {', 'function updateMotionFx(dt) {');
  ok(cam.includes('urbanCart.frame(simTime)'), 'the camera reads the prototype framing request');
  ok(cam.includes('urbanCart.cancelFrame(simTime)'), 'a manual orbit drag cancels the framing assist');
  ok(cam.indexOf("orbit.id !== null") < cam.indexOf('urbanCart.cancelFrame(simTime)'), 'manual orbit is the cancel condition');
  ok(cam.includes('cartAssist.env'), 'the framing assist is driven by the ease-out envelope');
  ok(!/urbanCart\.(?:onHit|glancePoint)/.test(cam), 'camera code never triggers a hit or glance');

  const npcBlock = section(main, 'const cartGlance = urbanCart && urbanCart.vendorId === rig.prop.id', 'const targetYaw = Math.atan2(targetX - t.x, targetZ - t.z);');
  ok(npcBlock.includes('urbanCart.glancePoint(simTime)'), 'the stall figure takes the vendor glance');
  ok(npcBlock.includes('alert = Math.max(alert, 0.55);'), 'the vendor glance is a look, not a flee');
  ok(npcBlock.includes('targetX = cartGlance.x;') && npcBlock.includes('targetZ = cartGlance.z;'), 'the vendor glance targets the trolley position');
  ok(main.includes('urbanCart: () => (urbanCart ? urbanCart.debug() : null)'), 'diagnostics expose the prototype state');
  // the existing Ouch rules stay untouched
  eq(CONFIG.ouch.refundTable.join(','), '4,2,1,0', 'repeat-hit refunds still decline 4, 2, 1, 0');
  eq(CONFIG.ouch.powerByLunge.join(','), '1.5,1.08,0.76,0.5', 'lunge power still declines');
  eq(CONFIG.ouch.idleSeconds, 10, 'the ten-second idle window is unchanged');
  ok(CONFIG.ouch.bumpCooldown > 0 && CONFIG.ouch.bumpMinSpeed > 0, 'the existing moving-prop bump gate is unchanged');
  ok(CONFIG.ouch.max === 4 && CONFIG.ouch.start === 4, 'the meter size is unchanged');
  eq(level.includes('urbanCart'), false, 'level.js is untouched: no map art or collider was added');
}

console.log(`phase09-urban-cart: ${checks - failures}/${checks} checks passed`);
if (failures) {
  console.log(`FAILED: ${failures} check(s)`);
  process.exit(1);
}
console.log('OK: the runaway trolley branches on contact direction and speed, rolls on Rapier, and stays out of Ouch.');
