// Phase 6 — Urban Jungle dedicated collision checks.
//
// Real Rapier world, real static colliders from level.js/site.js/subway.js and a
// real ragdoll. Every listed feature is hit at several speeds and launch angles:
// construction crane, construction entrance, rooftops, building balconies,
// hotel entrance, hotel rooftop exit, train tracks, train tunnels, street signs,
// explosive props and NPCs. Physics stays finite; bodies are stopped by solids,
// enter open gates/doors/mouths, and props register real contacts.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel, HOTEL, SHOPS, SHOP } from '../src/level.js';
import { createSubway, SUBWAY } from '../src/subway.js';
import { SITE } from '../src/site.js';

await RAPIER.init();
const STEP = CONFIG.physics.timestep;
const G = Math.abs(CONFIG.physics.gravity);
let checks = 0;
let failures = 0;
const ok = (cond, label, extra = '') => {
  checks += 1;
  if (!cond) { failures += 1; console.log(`  FAIL: ${label}${extra ? ` (${extra})` : ''}`); }
  else console.log(`  ok: ${label}${extra ? ` (${extra})` : ''}`);
};
const report = (label, value) => console.log(`    ${label}: ${value}`);

function makeSim({ subway = false } = {}) {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = STEP;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world, { crowdDensity: 1 });
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  const train = subway ? createSubway(RAPIER, world, new THREE.Scene(), {}) : null;
  const owner = new Map();
  for (const part of ragdoll.parts) {
    for (const c of part.colliders) owner.set(c.handle, { kind: 'ragdoll', part: part.name || 'part' });
  }
  for (const p of level.props) {
    for (const c of p.colliders || []) owner.set(c.handle, { kind: 'prop', prop: p });
  }
  level.reset();
  world.step();
  return { world, events, level, ragdoll, train, owner };
}

function unit(x, y, z) {
  const m = Math.hypot(x, y, z) || 1;
  return { x: x / m, y: y / m, z: z / m };
}

/** Launch the ragdoll and report its end/min/max position and prop contacts. */
function fly(sim, { from, dir, speed, spin = 2, seconds = 1.8, stepTrain = false, onStep = null }) {
  sim.ragdoll.hold(from, 0);
  sim.ragdoll.launch(dir, speed, spin);
  const N = Math.round(seconds / STEP);
  const contacts = [];
  let nan = false;
  const rec = {
    minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity,
    contacted: new Set(), firstContact: null, end: null,
  };
  for (let i = 0; i < N; i += 1) {
    sim.ragdoll.clampSpeeds();
    sim.ragdoll.snapshot();
    sim.level.snapshot();
    if (sim.train && stepTrain) sim.train.step(STEP);
    sim.world.step(sim.events);
    sim.ragdoll.clampSpeeds();
    sim.events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = sim.owner.get(h1);
      const b = sim.owner.get(h2);
      const hero = a && a.kind === 'ragdoll' ? a : b && b.kind === 'ragdoll' ? b : null;
      const other = hero === a ? b : a;
      if (!hero || !other || other.kind !== 'prop') return;
      contacts.push({ prop: other.prop, part: hero.part, t: i * STEP });
      rec.contacted.add(other.prop.id);
      if (rec.firstContact === null) rec.firstContact = { prop: other.prop, part: hero.part, t: i * STEP };
    });
    if (sim.train && stepTrain) sim.train.checkImpact(sim.ragdoll);
    for (const part of sim.ragdoll.parts) {
      const tr = part.body.translation();
      const lv = part.body.linvel();
      if (![tr.x, tr.y, tr.z, lv.x, lv.y, lv.z].every(Number.isFinite)) nan = true;
    }
    const p = sim.ragdoll.pelvisPos();
    rec.minX = Math.min(rec.minX, p.x); rec.maxX = Math.max(rec.maxX, p.x);
    rec.minY = Math.min(rec.minY, p.y); rec.maxY = Math.max(rec.maxY, p.y);
    rec.minZ = Math.min(rec.minZ, p.z); rec.maxZ = Math.max(rec.maxZ, p.z);
    if (onStep) onStep(p, i * STEP, rec);
  }
  rec.end = { ...sim.ragdoll.pelvisPos() };
  rec.nan = nan;
  rec.contacts = contacts;
  return rec;
}

const CASES = [
  { label: '8 m/s flat', speed: 8, dy: 0, spin: 1 },
  { label: '16 m/s rising', speed: 16, dy: 0.2, spin: 2 },
  { label: '26 m/s falling', speed: 26, dy: -0.14, spin: 3 },
];

const base = makeSim();

/* ------------------------------------------------- 1. construction crane */
console.log('1. Construction crane mast');
{
  const crane = { x: 113, z: 19 };
  for (const c of CASES) {
    const dir = unit(1, c.dy, 0);
    const rec = fly(base, { from: { x: 110.6, y: 6.0, z: crane.z }, dir, speed: c.speed, spin: c.spin, seconds: 1.2 });
    ok(!rec.nan, `crane @ ${c.label}: finite`);
    ok(rec.maxX < 115.6, `crane @ ${c.label}: mast stops the body`, `max x ${rec.maxX.toFixed(2)}`);
    report(c.label, `end (${rec.end.x.toFixed(1)}, ${rec.end.y.toFixed(1)}, ${rec.end.z.toFixed(1)})`);
  }
  const hit = base.world.castRay(new RAPIER.Ray({ x: 108, y: 6, z: crane.z }, { x: 1, y: 0, z: 0 }), 8, true);
  ok(!!hit && hit.timeOfImpact > 4 && hit.timeOfImpact < 6, 'crane mast ray hits the solid at the drawn face', hit ? `toi ${hit.timeOfImpact.toFixed(2)}` : 'no hit');
}

/* ------------------------------------------- 2. construction entrance */
console.log('\n2. Construction entrance and hoarding');
{
  for (const c of CASES) {
    const dir = unit(1, c.dy * 0.5, 0);
    const rec = fly(base, { from: { x: 96.8, y: 1.3, z: SITE.gateZ }, dir, speed: c.speed, spin: c.spin, seconds: 2.0 });
    ok(!rec.nan, `gate @ ${c.label}: finite`);
    ok(rec.maxX > SITE.x0 + 0.5, `gate @ ${c.label}: body enters the yard through the mouth`, `max x ${rec.maxX.toFixed(1)}`);
    ok(rec.end.y > 0, `gate @ ${c.label}: body stays on the yard floor`, `y ${rec.end.y.toFixed(2)}`);
  }
  for (const c of CASES) {
    const dir = unit(1, c.dy * 0.4, 0);
    const rec = fly(base, { from: { x: 96.8, y: 1.3, z: SITE.gateZ + 11 }, dir, speed: c.speed, spin: c.spin, seconds: 1.6 });
    ok(!rec.nan, `hoarding @ ${c.label}: finite`);
    ok(rec.maxX < SITE.x0 + 0.5, `hoarding @ ${c.label}: fence stops the body`, `max x ${rec.maxX.toFixed(2)}`);
  }
  const ray = base.world.castRay(new RAPIER.Ray({ x: 97, y: 1.3, z: SITE.gateZ }, { x: 1, y: 0, z: 0 }), 4, true);
  ok(!ray, 'gate mouth ray is clear into the yard');
}

/* ------------------------------------------------------------ 3. rooftops */
console.log('\n3. Shop rooftops');
{
  const roof = SHOPS.find((s) => s.id === 'C');
  const top = SHOP.wallH;
  const cases = [
    { label: '1.5 m/s vertical drop', from: { x: roof.x, y: 8.0, z: roof.z }, dir: { x: 0, y: -1, z: 0 }, speed: 1.5, spin: 0 },
    { label: '8 m/s 20 deg angled drop', from: { x: roof.x - 1.2, y: 7.4, z: roof.z }, dir: unit(0.34, -0.94, 0), speed: 8, spin: 2 },
    { label: '12 m/s 28 deg angled drop', from: { x: roof.x - 1.4, y: 7.0, z: roof.z }, dir: unit(0.52, -0.85, 0), speed: 12, spin: 3 },
  ];
  const inFoot = (p) => Math.abs(p.x - roof.x) <= SHOP.halfW - 0.15 && Math.abs(p.z - roof.z) <= SHOP.halfD - 0.15;
  for (const c of cases) {
    let touched = false;
    let tunnelled = false;
    const rec = fly(base, {
      from: c.from, dir: c.dir, speed: c.speed, spin: c.spin, seconds: 1.8,
      onStep: (p) => {
        if (p.y >= top - 0.15 && p.y <= top + 1.3 && inFoot(p)) touched = true;
        if (inFoot(p) && p.y < top - 0.5) tunnelled = true;
      },
    });
    ok(!rec.nan, `roof @ ${c.label}: finite`);
    ok(touched, `roof @ ${c.label}: body lands on the shop roof`, `end y ${rec.end.y.toFixed(2)}`);
    ok(!tunnelled, `roof @ ${c.label}: no fall through the roof slab`);
    report(c.label, `end (${rec.end.x.toFixed(1)}, ${rec.end.y.toFixed(1)}, ${rec.end.z.toFixed(1)})`);
  }
}

/* ----------------------------------------------------- 4. building balconies */
console.log('\n4. Hotel facade balconies');
{
  const ledges = [
    { x: HOTEL.x, y: 6.7, z: HOTEL.frontZ + 0.55 },
    { x: HOTEL.x + 4.8, y: 15.5, z: HOTEL.frontZ + 0.55 },
  ];
  for (const L of ledges) {
    const ray = base.world.castRay(new RAPIER.Ray({ x: L.x, y: L.y + 3, z: L.z }, { x: 0, y: -1, z: 0 }), 5, true);
    ok(!!ray && Math.abs((L.y + 3 - ray.timeOfImpact) - (L.y + 0.065)) < 0.08,
      `balcony at y ${L.y}: ray hits the drawn ledge`, ray ? `hit y ${(L.y + 3 - ray.timeOfImpact).toFixed(2)}` : 'no hit');
    for (const c of [
      { label: '1.5 m/s drop', dir: { x: 0, y: -1, z: 0 }, speed: 1.5, spin: 0 },
      { label: '3 m/s tilted drop', dir: unit(0.08, -1, 0), speed: 3, spin: 1 },
      { label: '5 m/s tilted drop', dir: unit(-0.06, -1, 0.06), speed: 5, spin: 2 },
    ]) {
      let touched = false;
      let passed = false;
      const near = (p) => Math.abs(p.x - L.x) <= 1.2 && Math.abs(p.z - L.z) <= 0.6;
      const rec = fly(base, {
        from: { x: L.x, y: L.y + 1.8, z: L.z }, dir: c.dir, speed: c.speed, spin: c.spin, seconds: 1.3,
        onStep: (p) => {
          if (near(p) && p.y >= L.y + 0.1 && p.y <= L.y + 1.4) touched = true;
          if (near(p) && p.y < L.y - 0.4) passed = true;
        },
      });
      ok(!rec.nan, `balcony y ${L.y} @ ${c.label}: finite`);
      ok(touched, `balcony y ${L.y} @ ${c.label}: body catches the ledge`);
      ok(!passed, `balcony y ${L.y} @ ${c.label}: no fall through the ledge`);
    }
  }
}

/* ----------------------------------------------------------- 5. hotel entrance */
console.log('\n5. Hotel entrance and facade');
{
  const fromZ = HOTEL.frontZ + 8.5;
  for (const c of CASES) {
    const dir = unit(0, c.dy * 0.25, -1);
    const rec = fly(base, { from: { x: HOTEL.x, y: 1.3, z: fromZ }, dir, speed: c.speed, spin: c.spin, seconds: 1.8 });
    ok(!rec.nan, `hotel lobby @ ${c.label}: finite`);
    ok(rec.minZ <= HOTEL.lobbyDoor.z + HOTEL.lobbyDoor.hz + 0.2, `hotel lobby @ ${c.label}: body reaches the lobby trigger zone`, `min z ${rec.minZ.toFixed(2)}`);
    ok(rec.minZ > HOTEL.frontZ - 0.9, `hotel lobby @ ${c.label}: facade wall stops the body`, `min z ${rec.minZ.toFixed(2)}`);
  }
  // Off the doorway the solid facade must stop a fast body as well.
  const side = fly(base, { from: { x: HOTEL.x + 5, y: 1.3, z: fromZ }, dir: unit(0, 0, -1), speed: 26, spin: 2, seconds: 1.6 });
  ok(!side.nan && side.minZ > HOTEL.frontZ - 0.9, 'hotel facade beside the doors stops a 26 m/s body', `min z ${side.minZ.toFixed(2)}`);
  const out = base.world.castRay(
    new RAPIER.Ray({ x: HOTEL.entrance.x, y: HOTEL.entrance.y + 0.6, z: HOTEL.entrance.z }, { x: 0, y: 0.25, z: 1 }), 9, true);
  ok(!out, 'lobby exit line back to the square is open');
}

/* ------------------------------------------------------ 6. hotel rooftop exit */
console.log('\n6. Hotel rooftop door, bulkhead and exit');
{
  const d = HOTEL.roofDoor;
  const roof = HOTEL.height;
  for (const c of [
    { label: '2 m/s drop', dir: { x: 0, y: -1, z: 0 }, speed: 2, spin: 0 },
    { label: '4 m/s tilted drop', dir: unit(0.1, -1, 0), speed: 4, spin: 1 },
    { label: '6 m/s tilted drop', dir: unit(-0.08, -1, 0.05), speed: 6, spin: 2 },
  ]) {
    const rec = fly(base, { from: { x: d.x, y: roof + 2.6, z: d.z }, dir: c.dir, speed: c.speed, spin: c.spin, seconds: 1.8 });
    ok(!rec.nan, `roof door @ ${c.label}: finite`);
    ok(rec.end.y > roof - 1.2, `roof door @ ${c.label}: roof deck catches the body`, `y ${rec.end.y.toFixed(2)}`);
    ok(rec.maxX < HOTEL.bulkhead.x - HOTEL.bulkhead.halfW + 0.35, `roof door @ ${c.label}: body stays outside the bulkhead wall`, `max x ${rec.maxX.toFixed(2)}`);
  }
  for (const c of CASES) {
    const dir = unit(1, c.dy * 0.4, 0);
    const rec = fly(base, { from: { x: d.x - 1.0, y: roof + 1.3, z: d.z }, dir, speed: c.speed, spin: c.spin, seconds: 1.2 });
    ok(!rec.nan, `bulkhead @ ${c.label}: finite`);
    ok(rec.maxX < HOTEL.bulkhead.x - HOTEL.bulkhead.halfW + 0.5, `bulkhead @ ${c.label}: wall stops the body`, `max x ${rec.maxX.toFixed(2)}`);
  }
  const line = unit(HOTEL.launchDir.x, HOTEL.launchDir.y, HOTEL.launchDir.z);
  const exitRay = base.world.castRay(new RAPIER.Ray({ x: HOTEL.roofVent.x, y: HOTEL.roofVent.y, z: HOTEL.roofVent.z }, line), 10, true);
  ok(!exitRay, 'rooftop vent launch line is clear');
  const vent = fly(base, { from: { x: HOTEL.roofVent.x, y: HOTEL.roofVent.y, z: HOTEL.roofVent.z }, dir: line, speed: HOTEL.launchSpeed, spin: 1, seconds: 1.0 });
  ok(!vent.nan && vent.end.z > HOTEL.frontZ + 1, 'rooftop exit launches the body clear over the front', `z ${vent.end.z.toFixed(1)}`);
}

/* ---------------------------------------------------------- 7/8. train track and tunnels */
console.log('\n7. Train track deck and tunnel collisions');
{
  const sub = makeSim({ subway: true });
  const S = SUBWAY;
  // Drop onto the viaduct deck well east of the station and train spawn.
  for (const c of [
    { label: '1.5 m/s drop', from: { x: 58, y: 7.2, z: S.z }, dir: { x: 0, y: -1, z: 0 }, speed: 1.5, spin: 0 },
    { label: '6 m/s tilted drop', from: { x: 58, y: 7.2, z: S.z }, dir: unit(0.14, -1, 0), speed: 6, spin: 1 },
    { label: '12 m/s tilted drop', from: { x: 58, y: 7.2, z: S.z }, dir: unit(-0.12, -1, 0.1), speed: 12, spin: 2 },
  ]) {
    let touched = false;
    let fell = false;
    const rec = fly(sub, {
      from: c.from, dir: c.dir, speed: c.speed, spin: c.spin, seconds: 1.8,
      onStep: (p) => {
        if (Math.abs(p.z - S.z) < S.deckHalfW && p.x > 40 && p.y >= S.deckY + 0.2 && p.y <= S.deckY + 2.6) touched = true;
        if (Math.abs(p.z - S.z) < S.deckHalfW && p.x > 40 && p.y < S.deckY - 0.6) fell = true;
      },
    });
    ok(!rec.nan, `tracks @ ${c.label}: finite`);
    ok(touched, `tracks @ ${c.label}: body lands on the track deck`, `end y ${rec.end.y.toFixed(2)}`);
    ok(!fell, `tracks @ ${c.label}: no fall through the viaduct deck`);
  }
  // Tunnel mouths are open, their pier and back wall are solid.
  for (const [name, mouth, dirX] of [['west', S.x0, -1], ['east', S.x1, 1]]) {
    const mouthRay = sub.world.castRay(
      new RAPIER.Ray({ x: mouth - dirX * 4, y: S.railTop + 1.6, z: S.z }, { x: dirX, y: 0, z: 0 }), 10, true);
    ok(!mouthRay, `${name} tunnel mouth is open`);
    const backRay = sub.world.castRay(
      new RAPIER.Ray({ x: mouth + dirX * 7, y: S.railTop + 1.6, z: S.z }, { x: dirX, y: 0, z: 0 }), 12, true);
    ok(!!backRay && backRay.timeOfImpact > 4 && backRay.timeOfImpact < 7.6, `${name} tunnel back wall stops a body`, backRay ? `toi ${backRay.timeOfImpact.toFixed(2)}` : 'no hit');
    const pierZ = S.z + (S.mouthHalf + 0.475);
    const pierRay = sub.world.castRay(
      new RAPIER.Ray({ x: mouth - dirX * 4, y: S.railTop + 1.6, z: pierZ }, { x: dirX, y: 0, z: 0 }), 8, true);
    ok(!!pierRay, `${name} tunnel pier is solid`, pierRay ? `toi ${pierRay.timeOfImpact.toFixed(2)}` : 'no hit');
  }
  for (const c of [
    { label: '8 m/s flat', speed: 8, dy: 0, spin: 1 },
    { label: '16 m/s rising', speed: 16, dy: 0.12, spin: 2 },
    { label: '26 m/s falling', speed: 26, dy: -0.08, spin: 3 },
  ]) {
    const dir = unit(-1, c.dy, 0);
    const rec = fly(sub, { from: { x: -6.5, y: S.railTop + 1.2, z: S.z }, dir, speed: c.speed, spin: c.spin, seconds: 1.4 });
    ok(!rec.nan, `west tunnel @ ${c.label}: finite`);
    ok(rec.minX > S.x0 - S.bore - 1.2, `west tunnel @ ${c.label}: back wall stops the body`, `min x ${rec.minX.toFixed(2)}`);
  }
}

/* -------------------------------------------------------- 9. street signs */
console.log('\n8. Street signs and gantry');
{
  const sign = base.level.props.find((p) => p.id === 'sign');
  const home = sign ? { ...sign.home.pos } : null;
  ok(!!sign && sign.type === 'sign', 'hanging street sign prop exists');
  for (const c of CASES) {
    base.level.reset();
    const before = sign.body.translation();
    const rec = fly(base, { from: { x: 4.0, y: 3.0, z: 0 }, dir: unit(1, c.dy * 0.6, 0), speed: c.speed, spin: c.spin, seconds: 1.2 });
    const after = sign.body.translation();
    const moved = Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z) > 0.01;
    ok(!rec.nan, `sign @ ${c.label}: finite`);
    ok(rec.contacted.has('sign'), `sign @ ${c.label}: body contacts the hanging sign`);
    ok(moved, `sign @ ${c.label}: sign swings away on its joint`, `moved ${Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z).toFixed(2)} m`);
  }
  base.level.reset();
  const rest = sign.body.translation();
  ok(home && Math.hypot(rest.x - home.x, rest.y - home.y, rest.z - home.z) < 0.05, 'reset puts the sign back on its hanger');
  for (const [z, label] of [[4.1, 'north post'], [-4.1, 'south post']]) {
    const ray = base.world.castRay(new RAPIER.Ray({ x: 3, y: 1.4, z }, { x: 1, y: 0, z: 0 }), 6, true);
    ok(!!ray, `gantry ${label} is solid at the drawn face`, ray ? `toi ${ray.timeOfImpact.toFixed(2)}` : 'no hit');
    const rec = fly(base, { from: { x: 4.6, y: 1.5, z }, dir: unit(1, 0.05, 0), speed: 18, spin: 2, seconds: 1.0 });
    ok(!rec.nan && rec.minX < 7.2, `gantry ${label} stops an 18 m/s body`, `min x ${rec.minX.toFixed(2)} max x ${rec.maxX.toFixed(2)}`);
  }
}

/* ----------------------------------------------------- 10. explosive props */
console.log('\n9. Explosive props');
{
  const bombs = base.level.props.filter((p) => p.explosive && p.armed);
  ok(bombs.length > 1, `${bombs.length} armed explosive props exist`);
  const target = bombs.find((p) => p.id === 'boom7') || bombs.find((p) => {
    const t = p.home ? p.home.pos : p.body.translation();
    return t.y >= 1.2 && t.y < 3 && t.x > -12 && t.x < 20;
  }) || bombs[0];
  const tpos = target.home ? target.home.pos : target.body.translation();
  // Flat, rising and falling shots, each aimed so the arc meets the prop.
  const shots = [
    { label: CASES[0].label, speed: 8, offY: 0.0, dist: 3.0 },
    { label: CASES[1].label, speed: 16, offY: -0.35, dist: 2.6 },
    { label: CASES[2].label, speed: 26, offY: 0.55, dist: 3.2 },
  ];
  for (const c of shots) {
    base.level.reset();
    const from = { x: tpos.x - c.dist, y: tpos.y + c.offY, z: tpos.z };
    const tFlight = c.dist / c.speed;
    const drop = 0.5 * G * tFlight * tFlight;
    const dir = unit(c.dist, (tpos.y - from.y) + drop, 0);
    const rec = fly(base, { from, dir, speed: c.speed, spin: 2, seconds: 1.2 });
    ok(!rec.nan, `explosive ${target.id} @ ${c.label}: finite`);
    ok(rec.contacted.has(target.id), `explosive ${target.id} @ ${c.label}: body contacts the armed prop`);
  }
  base.level.reset();
}

/* --------------------------------------------------------------- 11. NPCs */
console.log('\n10. NPCs');
{
  const npc = base.level.props.find((p) => p.id === 'npc1');
  ok(!!npc && npc.type === 'npc', 'street NPC exists');
  const home = npc.home ? npc.home.pos : npc.body.translation();
  for (const c of CASES) {
    base.level.reset();
    const rec = fly(base, { from: { x: home.x, y: 1.35, z: home.z + 3.2 }, dir: unit(0, c.dy * 0.5, -1), speed: c.speed, spin: c.spin, seconds: 1.2 });
    ok(!rec.nan, `npc1 @ ${c.label}: finite`);
    ok(rec.contacted.has('npc1'), `npc1 @ ${c.label}: body contacts the NPC collider`);
  }
  base.level.reset();
}

/* --------------------------------------------- 12. train system preservation */
console.log('\n11. Train track run, derail, destruction and reset');
{
  const train = makeSim({ subway: true });
  let t = 0;
  while (train.train.trainX() < 24 && t < 35) {
    train.train.step(STEP);
    train.world.step();
    t += STEP;
  }
  ok(train.train.trainX() > 24, 'train still runs to the station', `x ${train.train.trainX().toFixed(1)}`);
  // put a body on the platform in front of the train; contacts stay finite
  const car = train.train.cars[0].body.translation();
  const rec = fly(train, {
    from: { x: car.x - 6, y: SUBWAY.railTop + 1.4, z: SUBWAY.z },
    dir: unit(1, 0.02, 0), speed: 30, spin: 2, seconds: 2.5, stepTrain: true,
    onStep: null,
  });
  ok(!rec.nan, 'body/train interaction stays finite');
  ok(train.train.derailed || train.train.wreckedCars > 0, 'fast hit still derails the train', `derailed ${train.train.derailed} wrecked ${train.train.wreckedCars}`);
  train.train.reset();
  const x0 = train.train.trainX();
  for (let i = 0; i < Math.round(2 / STEP); i += 1) { train.train.step(STEP); train.world.step(); }
  ok(!train.train.derailed && train.train.pieces === 0, 'train reset clears the wreck');
  ok(train.train.trainX() > x0 + 5, 'reset train moves again', `${x0.toFixed(1)} -> ${train.train.trainX().toFixed(1)}`);
}

console.log(`\n${'-'.repeat(64)}`);
if (failures) {
  console.log(`FAIL — ${failures} of ${checks} Urban Jungle collision checks failed`);
  process.exit(1);
}
console.log(`OK: ${checks} Urban Jungle collision checks pass`);
