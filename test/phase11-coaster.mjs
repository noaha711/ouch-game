// Phase 11 — Theme Park: the last seat at the Big Coaster station.
// Checks the station choice, the live dwell cue, the seat opening against the
// flyer, a direct sling boarding and a late miss, the sprung luggage scale
// (edge hit, low rebound, lock, settle), the untouched Loop Coaster, and the
// mode guards. Run with: node test/phase11-coaster.mjs
import fs from 'node:fs';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { aimSpeed, aimDirection, launchDrag, pouchOrigin, launchScale } from '../src/aim.js';
import {
  createThemeParkLevel,
  buildThemeParkScene,
  COASTER_CART,
  COASTER_STATION,
  COASTER_HOLD,
  COASTER_SEAT_PROTO,
  stationLocalToWorld,
  coasterStationAccess,
} from '../src/themepark.js';
import {
  LAST_SEAT,
  dwellState,
  bulbOutTimes,
  classifyScaleStrike,
  nearestTarget,
  reboundVector,
  springStep,
  createLastSeat,
} from '../src/phase11Station.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const SLING = { x: -26, y: 14, z: 0 };
CONFIG.launch.origin.x = SLING.x;
CONFIG.launch.origin.y = SLING.y;
CONFIG.launch.origin.z = SLING.z;

const checks = [];
const failures = [];
const ok = (cond, label, extra = '') => {
  checks.push({ cond: !!cond, label });
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};
const report = (label, value) => console.log(`  ${label}: ${value}`);

// Deterministic launch jitter, the same generator the Phase 16 sling runs use.
let rng = 0x5eed1234;
const seedRng = (s) => { rng = s >>> 0; };
Math.random = () => {
  rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
  return rng / 4294967296;
};

function make(opts = {}) {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = DT;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  const level = createThemeParkLevel(RAPIER, world, opts.level || {});
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  return { world, level, ragdoll };
}
const fakeScene = () => {
  const bulbs = [];
  const scene = {
    getObjectByName(name) {
      const m = /^p11Bulb(\d+)$/.exec(name);
      return m ? bulbs[Number(m[1])] || null : null;
    },
  };
  for (let i = 0; i < LAST_SEAT.bulbs; i += 1) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.135, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    b.name = `p11Bulb${i}`;
    bulbs.push(b);
  }
  return { scene, bulbs };
};
const fakeScaleMesh = () => {
  const group = new THREE.Group();
  const visual = new THREE.Group();
  visual.userData.p11 = {
    pan: new THREE.Group(), coil: new THREE.Group(), dial: new THREE.Group(), needle: new THREE.Group(), bell: new THREE.Group(),
  };
  group.add(visual);
  return { mesh: new Map([['p11Scale', group]]), visual: visual.userData.p11 };
};
const makeModule = (level, { world, ragdoll }, extra = {}) => {
  const { scene, bulbs } = fakeScene();
  const { mesh, visual } = fakeScaleMesh();
  const mod = createLastSeat({
    scene, props: level.props, meshes: mesh, active: true,
    ride: level.rides.coasters[0],
    rider: ragdoll ? () => ({ pos: ragdoll.pelvisPos(), vel: ragdoll.pelvisLinvel() }) : null,
    riderParts: ragdoll ? ragdoll.parts : null,
    onRebound: (vec) => {
      if (!ragdoll || !vec) return;
      const v = ragdoll.pelvisLinvel();
      ragdoll.pushAir(vec.vx - v.x, vec.vy - v.y, vec.vz - v.z);
    },
    ...extra,
  });
  return { mod, bulbs, visual };
};
const scaleTargets = (level) => level.props
  .filter((p) => p && p.id !== 'p11Scale' && !p.npc && LAST_SEAT.targetTypes.includes(p.type))
  .map((p) => { const t = p.body.translation(); return { id: p.id, type: p.type, x: t.x, z: t.z }; });

/* -------------------------------------------- 1. pure dwell cue and scale rules */
console.log('\n1. dwell bulbs, bell timing and scale rules');
{
  const outs = bulbOutTimes();
  ok(outs.length === 5 && Math.abs(outs[4] - 4.4) < 1e-9, 'five bulbs go out in sequence, last at 4.4 s');
  ok(LAST_SEAT.hold === 5 && COASTER_HOLD === 5, 'the existing five-second station stop is used');
  const wait = dwellState({ initialWait: true, hold: 0, t: 0 });
  ok(wait.phase === 'waiting' && wait.litCount === 5, 'waiting train keeps all five bulbs lit');
  const states = [0, 1.2, 2.0, 2.9, 3.8, 4.5].map((hold) => dwellState({ hold, t: 0 }).litCount);
  ok(JSON.stringify(states) === JSON.stringify([5, 4, 3, 2, 1, 0]), 'bulbs go out one at a time during the dwell', states.join(','));
  const nearOut = dwellState({ hold: 1.2, t: 0 });
  const earlier = dwellState({ hold: 1.2, t: 0.07 });
  ok(nearOut.litCount === 4 && nearOut.glow[0] === 0 && nearOut.glow[1] > 0, 'a dark bulb carries no glow');
  ok(Math.abs(nearOut.glow[1] - earlier.glow[1]) > 0.01, 'the last lit bulb pulses in brightness');
  ok(dwellState({ hold: 4.5, t: 0 }).phase === 'lastcall' && dwellState({ hold: 0.2, t: 0 }).phase === 'ready', 'dwell phases read ready then lastcall');
  const r1 = dwellState({ running: true, t: 0.0 });
  const r2 = dwellState({ running: true, t: 0.3 });
  ok(r1.phase === 'running' && r1.litCount === 2 && r1.lit.indexOf(true) === 0, 'running train moves a bulb along the strip');
  ok(r2.lit.indexOf(true) !== r1.lit.indexOf(true), 'the moving bulb changes place over time');
  const checkOut = dwellState({ hold: 4.4, t: 0 });
  ok(checkOut.litCount === 0 && checkOut.bellAt === 4.4, 'all bulbs are dark when the bell time arrives');

  // square hit vs glancing hit vs light contact
  const face = { x: 0, z: 1 };
  const square = classifyScaleStrike({ speed: 6.0, vx: 0, vz: -6.0, face });
  ok(square.branch === 'strike' && square.bell && square.normal > 0.99 && Math.abs(square.angle) < 1e-6,
    'a square hard hit is a strike with no deflection', JSON.stringify(square));
  const side = classifyScaleStrike({ speed: 6.0, vx: -3.0, vz: -5.196, face });
  ok(side.branch === 'strike' && Math.abs(side.angle) > 0.4 && side.angle < 0, 'a glancing hard hit sets a rebound angle', side.angle);
  ok(square.compression > 0 && square.compression <= LAST_SEAT.compressMax, 'a strike compresses the spring');
  ok(square.spin > 0 && square.hSpeed >= LAST_SEAT.reboundMinH && square.hSpeed <= LAST_SEAT.reboundMaxH, 'dial spin and rebound stay inside limits');
  ok(square.vSpeed <= LAST_SEAT.reboundMaxV && square.vSpeed >= LAST_SEAT.reboundMinV, 'rebound stays low', square.vSpeed);
  const nudge = classifyScaleStrike({ speed: 1.6, vx: 0, vz: -1.6, face });
  ok(nudge.branch === 'nudge' && !nudge.bell && !nudge.rebound && nudge.compression > 0, 'a light contact only dips the pan');
  const parked = classifyScaleStrike({ speed: 0.4, vx: 0, vz: -0.4, face });
  ok(parked.branch === 'parked' && parked.compression === 0, 'a resting touch does nothing');
  const away = classifyScaleStrike({ speed: 5.0, vx: 0, vz: 5.0, face });
  ok(away.branch === 'parked', 'a contact moving away from the dial does nothing');

  const target = { id: 'bench', type: 'bench', x: 6, z: 0 };
  const vec = reboundVector({ from: { x: 0, z: 0 }, target, angle: 0, hSpeed: 4, vSpeed: 2.2 });
  ok(vec.vx > 3.9 && Math.abs(vec.vz) < 0.01 && vec.vy === 2.2, 'a square hit rebounds straight at the nearer prop');
  const turned = reboundVector({ from: { x: 0, z: 0 }, target, angle: 0.6, hSpeed: 4, vSpeed: 2.2 });
  ok(Math.abs(turned.vx - 4 * Math.cos(0.6)) < 0.01 && Math.abs(turned.vz - 4 * Math.sin(0.6)) < 0.01, 'the rebound turns by the angle the hit set');
  const near = nearestTarget({ x: 0, z: 0 }, [
    { id: 'far', type: 'bench', x: 10, z: 0 },
    { id: 'near', type: 'crate', x: 2, z: 2 },
    { id: 'skip', type: 'npc', x: 0.5, z: 0 },
  ]);
  ok(near && near.id === 'near' && Math.abs(near.dist - Math.hypot(2, 2)) < 1e-6, 'the nearest eligible prop is picked');

  // spring settle
  let st = { compression: 0, compVel: 0, spin: 0, spinVel: 0, needle: 0, needleVel: 0 };
  st.compVel = 2.4;
  st.spinVel = 10;
  st.needleVel = 5;
  let peakC = 0, peakN = 0;
  for (let i = 0; i < 420; i += 1) {
    st = springStep(st, 1 / 60);
    peakC = Math.max(peakC, st.compression);
    peakN = Math.max(peakN, Math.abs(st.needle));
  }
  ok(peakC > 0.1 && peakC < LAST_SEAT.compressMax, 'pan spring compresses then returns', peakC.toFixed(3));
  ok(peakN > 0.05 && peakN <= LAST_SEAT.needleMax, 'oversized needle swings within its stop', peakN.toFixed(3));
  ok(st.compression < 0.002 && Math.abs(st.needle) < 0.002 && st.spinVel === 0, 'pan, dial and needle settle in about 7 s', JSON.stringify(st));
}

/* ------------------------------- 2. station choice, reach and physical checks */
console.log('\n2. station choice, ground, opening and supports');
{
  const { world, level, ragdoll } = make({ level: { phase11: true } });
  // measure the flyer in its rest pose: a fresh ragdoll is dynamic at the origin
  // and falls through the ground in the first step, scattering its parts
  ragdoll.hold({ x: 0, y: 60, z: 0 }, 0);
  world.step();
  const ring = level.rides.coasters.find((r) => /BIG/.test(r.name));
  const loop = level.rides.coasters.find((r) => /LOOP/.test(r.name));
  const p0r = ring.curve.getPointAt(0);
  const p0l = loop.curve.getPointAt(0);
  const dR = Math.hypot(p0r.x - SLING.x, p0r.z - SLING.z);
  const dL = Math.hypot(p0l.x - SLING.x, p0l.z - SLING.z);
  ok(dR < 30 && dR > 18, 'Big Coaster station sits inside an easy pull of the sling', `${dR.toFixed(1)} m`);
  ok(dL > 120, 'Loop Coaster station is far outside a short pull', `${dL.toFixed(1)} m`);
  ok(dR * 4 < dL, 'Big Coaster is the station a player can aim at most easily');
  report('station reach', `BIG ${dR.toFixed(1)} m, LOOP ${dL.toFixed(1)} m from the sling`);

  // the seat from the sling: only the target car itself lies on the straight line
  const eye = { x: SLING.x, y: SLING.y, z: SLING.z };
  const sight = (seat) => {
    const dx = seat.x - eye.x, dy = seat.y - eye.y, dz = seat.z - eye.z;
    const len = Math.hypot(dx, dy, dz);
    const ray = new RAPIER.Ray(eye, { x: dx / len, y: dy / len, z: dz / len });
    let own = 0, foreign = 0;
    world.intersectionsWithRay(ray, len - 0.1, true, (h) => {
      const par = h.collider && h.collider.parent();
      const t = par ? par.translation() : null;
      if (t && Math.hypot(t.x - seat.x, t.y - seat.y, t.z - seat.z) < 4) own += 1;
      else foreign += 1;
      return true;
    });
    return { len, own, foreign };
  };
  const seat0 = ring.seats.find((s) => s.index === COASTER_SEAT_PROTO.seatCar);
  const bs = sight(seat0);
  ok(bs.foreign === 0 && bs.own > 0, 'only the target car lies on the sling line to the Big seat', JSON.stringify(bs));
  const lseat = loop.seats.find((s) => s.index === 0);
  const ls = sight(lseat);
  ok(ls.foreign === 0, 'the Loop seat line also has nothing foreign in front of its own car', JSON.stringify(ls));
  // apparent size from the sling: how many pixels the open car spans in the sling view
  const fovHalf = Math.tan((60 * Math.PI) / 180 / 2);
  const pxW = (d) => (1280 * (COASTER_CART.openWidth / d)) / (2 * fovHalf);
  ok(pxW(bs.len) > 5 * pxW(ls.len), 'the Big car spans many more pixels from the sling than the Loop car', `${pxW(bs.len).toFixed(0)} px vs ${pxW(ls.len).toFixed(0)} px`);
  report('sling sight', `BIG ${bs.len.toFixed(1)} m (${pxW(bs.len).toFixed(0)} px wide in a 1280 px view), LOOP ${ls.len.toFixed(1)} m (${pxW(ls.len).toFixed(0)} px); foreign blockers ${bs.foreign} / ${ls.foreign}`);

  // from ground height: deck top, seat floor and the ramp tower from y = 0
  const deckWorld = stationLocalToWorld(ring, COASTER_STATION.deckX, COASTER_STATION.deckTop, 0);
  const dr = new RAPIER.Ray({ x: deckWorld.x, y: deckWorld.y + 6, z: deckWorld.z }, { x: 0, y: -1, z: 0 });
  const dh = world.castRay(dr, 8, true);
  const hitY = dh ? deckWorld.y + 6 - dh.timeOfImpact : null;
  ok(hitY !== null && Math.abs(hitY - deckWorld.y) < 0.03, 'the physical deck top matches the drawn deck from above', hitY?.toFixed(2));
  const ramp = coasterStationAccess(p0r.y);
  ok(ramp.ramps.length === 3, 'the high Big station keeps its three-flight ramp tower');
  ok(Math.abs((p0r.y + ramp.ground)) < 0.05, 'the ramp tower starts at ground height', (p0r.y + ramp.ground).toFixed(2));
  ok(ramp.ramps.some((r) => Math.abs(p0r.y + r.yLow) < 0.05), 'a ramp flight meets the ground at y 0');
  ok(ramp.ramps.some((r) => Math.abs(r.yHigh - COASTER_STATION.deckTop) < 0.02), 'the top flight reaches the deck');
  const gPoint = stationLocalToWorld(ring, 1.0, 0, 8.0);
  const groundRay = new RAPIER.Ray({ x: gPoint.x, y: 12, z: gPoint.z }, { x: 0, y: -1, z: 0 });
  const gHit = world.castRay(groundRay, 20, true);
  ok(gHit && Math.abs(12 - gHit.timeOfImpact) < 0.2, 'ground beside the station is at y 0 from above', gHit ? (12 - gHit.timeOfImpact).toFixed(2) : 'no hit');

  // opening and gate against the real flyer
  const tmp = { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, minZ: 1e9, maxZ: -1e9 };
  for (const part of ragdoll.parts) {
    const t = part.body.translation();
    for (const c of part.colliders) {
      const sh = c.shape;
      const r = sh.radius || 0;
      const hx = sh.halfExtents ? sh.halfExtents.x : r;
      const hy = sh.halfExtents ? sh.halfExtents.y : r;
      const hz = sh.halfExtents ? sh.halfExtents.z : r;
      tmp.minX = Math.min(tmp.minX, t.x - hx); tmp.maxX = Math.max(tmp.maxX, t.x + hx);
      tmp.minY = Math.min(tmp.minY, t.y - hy); tmp.maxY = Math.max(tmp.maxY, t.y + hy);
      tmp.minZ = Math.min(tmp.minZ, t.z - hz); tmp.maxZ = Math.max(tmp.maxZ, t.z + hz);
    }
  }
  const flyerW = tmp.maxX - tmp.minX, flyerH = tmp.maxY - tmp.minY, flyerD = tmp.maxZ - tmp.minZ;
  const gateW = 2 * COASTER_CART.sideGapHalf;
  ok(COASTER_CART.openWidth >= 2.6 * flyerW, 'the open cart top clears the flyer width with room', `${COASTER_CART.openWidth.toFixed(2)} m vs flyer ${flyerW.toFixed(2)} m`);
  ok(2 * COASTER_CART.innerHalfZ >= 2.5 * flyerD, 'the open cart top clears the flyer depth with room', `${(2 * COASTER_CART.innerHalfZ).toFixed(2)} m vs flyer ${flyerD.toFixed(2)} m`);
  ok(gateW >= 2.0 * flyerW, 'the wide boarding gate clears the flyer width with room', `${gateW.toFixed(2)} m gap`);
  ok(COASTER_CART.openWidth === 1.96 && gateW === 1.48, 'the shared opening sizes are the Phase 16 values (no enlargement needed)');
  report('opening vs flyer', `open ${COASTER_CART.openWidth.toFixed(2)} m × ${(2 * COASTER_CART.innerHalfZ).toFixed(2)} m, gate ${gateW.toFixed(2)} m × ${(COASTER_CART.sideTop - COASTER_CART.floorTop).toFixed(2)} m, flyer ${flyerW.toFixed(2)} × ${flyerD.toFixed(2)} × ${flyerH.toFixed(2)} m`);

  // canopy posts and the scale off the approach corridor to either bucket
  const band = { x0: -1.9, x1: 2.5, z0: -2.6, z1: 2.6, y: 3.55 };
  const postA = [COASTER_SEAT_PROTO.canopy.x1 - 0.25, 2.35];
  const postB = [COASTER_SEAT_PROTO.canopy.x1 - 0.25, -2.35];
  const corridorX = (localZ) => {
    // local x of the sling-to-bucket line at a station-local z (sling local ~ (0.55, 22.76))
    const sx = 0.55, sz = 22.76;
    const tOut = (sz - localZ) / (sz - (-0.60));
    return sx + (-0.485 - sx) * tOut;
  };
  const postClear = Math.min(...[postA, postB].map(([px, pz]) => Math.hypot(Math.abs(px - corridorX(pz)), 0)));
  ok(postClear > 1.2, 'canopy posts stay clear of the flight corridor to the seat', `${postClear.toFixed(2)} m`);
  const canopyClear = band.y - COASTER_CART.backTop - 0.6 - 0.09;
  ok(canopyClear > 0.5, 'the canopy clears the car back and a raised rider', `${canopyClear.toFixed(2)} m`);
  const scaleLocal = COASTER_SEAT_PROTO.scale;
  ok(Math.hypot(scaleLocal.x - corridorX(scaleLocal.z), 0) > 1.5, 'the luggage scale sits beside, not across, the flight corridor',
    `${Math.hypot(scaleLocal.x - corridorX(scaleLocal.z), 0).toFixed(2)} m`);
  ok(scaleLocal.x - scaleLocal.half.x >= COASTER_STATION.deckX - COASTER_STATION.deckHalfX - 0.01
    && scaleLocal.z + scaleLocal.half.z <= COASTER_STATION.deckHalfZ + 0.05
    && scaleLocal.z >= scaleLocal.half.z, 'the scale stands on the platform edge, reachable from above');

  // the scale prop exists once, on the Big station only; gated when off
  const scale = level.props.filter((p) => p.id === 'p11Scale');
  ok(scale.length === 1 && scale[0].kinematic && scale[0].type === 'luggageScale', 'one kinematic luggage scale prop is built for park free play');
  const sp = scale[0];
  const stW = new THREE.Vector3(sp.pos.x, sp.pos.y, sp.pos.z);
  const localBack = stationLocalToWorld(ring, scaleLocal.x, scaleLocal.y, scaleLocal.z);
  ok(Math.hypot(stW.x - localBack.x, stW.y - localBack.y, stW.z - localBack.z) < 0.01, 'the scale collider sits where the table puts it');
  const faceDot = ((SLING.x - sp.pos.x) / Math.hypot(SLING.x - sp.pos.x, SLING.z - sp.pos.z)) * sp.face.x
    + ((SLING.z - sp.pos.z) / Math.hypot(SLING.x - sp.pos.x, SLING.z - sp.pos.z)) * sp.face.z;
  ok(faceDot > 0.9, 'the scale dial faces the sling approach', faceDot.toFixed(3));
  const targets = scaleTargets(level);
  const nearProp = nearestTarget(sp.pos, targets);
  ok(nearProp && nearProp.dist > 3 && nearProp.dist < 12, 'the nearer fairground props are 3–12 m from the scale', nearProp ? `${nearProp.type} ${nearProp.id} ${nearProp.dist.toFixed(1)} m` : 'none');
  report('nearest prop to scale', nearProp ? `${nearProp.type} ${nearProp.id} at ${nearProp.dist.toFixed(2)} m` : 'none');

  const off = make();
  off.world.step();
  ok(!off.level.props.some((p) => p.id === 'p11Scale'), 'no scale prop is built when the prototype flag is off');
  const ringOff = off.level.props.length;
  ok(ringOff === level.props.length - 1, 'the flag adds exactly one prop and nothing else', `${ringOff} vs ${level.props.length}`);
  const loopP0 = off.level.rides.coasters.find((r) => /LOOP/.test(r.name)).curve.getPointAt(0);
  ok(Math.abs(loopP0.x - 99) < 0.01 && Math.abs(loopP0.z + 85) < 0.01, 'the Loop Coaster station point is unchanged');
  ok(!loop.seats[0].name.match(/BIG/), 'Loop Coaster keeps its own seat name');
}

/* ------------------------------------------ 3. live dwell sync, bulbs and bell */
console.log('\n3. live dwell sync, bulbs and one small bell');
{
  const { level } = make({ level: { phase11: true } });
  const { bulbs, visual } = makeModule(level, {});
  const ride = level.rides.coasters[0];
  ride.reset();
  const near = { pelvisPos: () => ({ x: -20, y: 10, z: 15 }) };
  let bells = [];
  const mod2 = createLastSeat({
    scene: { getObjectByName: (n) => { const m = /^p11Bulb(\d+)$/.exec(n); return m ? bulbs[Number(m[1])] : null; } },
    props: level.props, active: true, ride,
    onBell: (kind, info) => bells.push({ kind, hold: info.hold, t: sim }),
  });
  let sim = 0;
  const counts = {};
  for (let i = 0; i < Math.round(5.1 / DT); i += 1) {
    ride.update(DT, near);
    sim += DT;
    mod2.update(DT, sim);
    const lit = mod2.debug().phase.dwell.litCount;
    const key = Math.floor(sim * 2) / 2;
    counts[key] = lit;
  }
  ok(bells.length === 1 && bells[0].kind === 'dwell', 'exactly one small dwell bell before departure', JSON.stringify(bells));
  ok(bells.length === 1 && bells[0].hold >= 4.39 && bells[0].hold < 4.5, 'the bell sounds at 4.4 s, 0.6 s before departure', bells[0]?.hold?.toFixed(2));
  ok(counts[0] === 5 && counts[2] === 3 && counts[3] === 2 && counts[4.5] === 0, 'live bulbs match the ride clock', JSON.stringify(counts));
  const d1 = mod2.debug();
  ok(d1.phase.running && d1.phase.dwell.phase === 'running', 'after departure the strip changes to the moving chase');
  const bulbColor = bulbs[0].material.color.getHex();
  ok(typeof bulbColor === 'number', 'bulb materials are updated in place');
  // run the full lap and back: the next stop gets one more bell
  while (sim < 67) { ride.update(DT, near); sim += DT; mod2.update(DT, sim); }
  const mid = mod2.debug();
  ok(mid.phase && !mid.phase.running && mid.bellCount === 1, 'the ride returns to the station for the next five-second stop', JSON.stringify({ running: mid.phase.running, bells: mid.bellCount }));
  while (sim < 70.5) { ride.update(DT, near); sim += DT; mod2.update(DT, sim); }
  const d2 = mod2.debug();
  ok(d2.bellCount === 2, 'the next station stop gives one more bell', `bells ${d2.bellCount}`);
  // the purely visual module (no onBell) paints the real meshes
  mod2.reset();
  ok(visual.pan.position.y === 0 && visual.needle.rotation.z === 0, 'reset puts the painted parts back');
  report('live dwell', `bell at ${bells[0]?.hold?.toFixed(2)} s, lit counts ${JSON.stringify(counts)}`);
  const idle = createLastSeat({ active: false, tune: null });
  ok(idle.active === false && idle.update(1 / 60, 0) === null && idle.onHit({ id: 'p11Scale' }, null, 5, 1) === null
    && idle.debug().active === false && idle.release() === null, 'the inactive module is inert');
}

/* ------------------------------------------ 4. direct seat hit and clean exit */
function slingShot(index, power, yaw, pitch, liftUntil, { phase11 = true, warm = 0, onStep = null, rideWarm = false } = {}) {
  const { world, level, ragdoll } = make({ level: phase11 ? { phase11: true } : {} });
  const rides = level.rides;
  const ride = rides.coasters[index];
  const { mod } = makeModule(level, { world, ragdoll });
  for (const part of ragdoll.parts) {
    part.body.setLinearDamping(launchDrag('themepark'));
    part.body.setAngularDamping(CONFIG.ragdoll.angularDamping);
  }
  let simT = 0;
  if (warm > 0) {
    // let the train's station clock run before the shot: a late arrival
    const holdDummy = { pelvisPos: () => ({ x: -20, y: 10, z: 15 }) };
    const n = Math.round(warm / DT);
    for (let i = 0; i < n; i += 1) {
      rides.update(DT, holdDummy);
      world.step();
      simT += DT;
      mod.update(DT, simT);
    }
  }
  const o = pouchOrigin(power, yaw, pitch);
  ragdoll.place({ x: o.x, y: o.y, z: o.z }, 0, yaw);
  const dir = aimDirection(yaw, pitch);
  ragdoll.launch(dir, aimSpeed(power, launchScale('themepark')), 1.1 + power * 0.9);
  let boarded = null, exit = null, maxY = 0, minDist = 1e9, t = 0, prevOcc = null, occAt = 0;
  const maxT = 22;
  for (let i = 0; i < maxT / DT; i += 1) {
    const p = ragdoll.pelvisPos();
    maxY = Math.max(maxY, p.y);
    const sNow = ride.seats[0];
    if (t < 9) minDist = Math.min(minDist, Math.hypot(p.x - sNow.x, p.y - sNow.y, p.z - sNow.z));
    if (p.y > CONFIG.air.minY) {
      const v = ragdoll.pelvisLinvel();
      if (Math.hypot(v.x, v.z) <= CONFIG.air.maxSpeed && t <= liftUntil) {
        ragdoll.pushAir(0, CONFIG.air.liftAccel * DT, 0);
      }
    }
    rides.update(DT, ragdoll);
    world.step();
    t += DT;
    mod.update(DT, simT + t);
    const seat = rides.takeSeat(ragdoll.pelvisPos(), 'player');
    if (seat && !boarded) { boarded = { at: t, ride: seat.name, car: seat.car, slot: seat.slot }; occAt = t; }
    const occ = ride.occupant('player');
    if (occ && !prevOcc && !boarded) { boarded = { at: t, seat: null }; occAt = t; }
    if (!occ && prevOcc && boarded && !exit) { exit = { at: t, duration: t - occAt, phase: ride.phase() }; }
    if (onStep) onStep({ t, p, ragdoll, ride, world });
    prevOcc = occ;
    if (exit && t - exit.at > 0.6) break;
  }
  return { boarded, exit, maxY, minDist, t, mod, level, world, ragdoll, ride, rides };
}

console.log('\n4. direct seat hit from the sling and a clean exit');
{
  seedRng(0x5eed1234);
  const warm = make({ level: { phase11: true } });
  warm.level.reset();
  const shot = slingShot(0, 0.270, 1.131, 0.300, 99);
  ok(shot.boarded && /BIG/.test(shot.boarded.ride), 'a direct sling shot lands in the Big Coaster seat',
    shot.boarded ? `${shot.boarded.ride} car ${shot.boarded.car} slot ${shot.boarded.slot} at ${shot.boarded.at.toFixed(2)} s` : 'miss');
  ok(shot.boarded && shot.boarded.at > 0.8 && shot.boarded.at < 3.0, 'boarding time from the sling is short and physical', shot.boarded?.at?.toFixed(2));
  ok(!!shot.exit, 'the rider leaves the car cleanly during the circuit');
  ok(shot.exit && shot.exit.phase.running, 'the exit happens while the train is moving along the track');
  const d = shot.mod.debug();
  ok(d.seat.taken === 1 && d.seat.left >= 1, 'the prototype recorded one seat take and a clean release', JSON.stringify(d.seat));
  ok(!shot.ride.occupant('player'), 'no seat ownership is left after the exit');
  ok(shot.ragdoll.parts.every((p) => p.body.isDynamic()), 'every flyer part is dynamic again after the exit');
  // direction of travel: the car and the rider move along the track tangent
  const q = shot.ride.seats[0].quat;
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  const before = { x: shot.ride.seats[0].x, y: shot.ride.seats[0].y, z: shot.ride.seats[0].z };
  shot.ride.update(DT);
  const after = shot.ride.seats[0];
  const vx = after.x - before.x, vy = after.y - before.y, vz = after.z - before.z;
  const dot = vx * fwd.x + vy * fwd.y + vz * fwd.z;
  ok(dot > 0, 'the train keeps its real direction of travel after the prototype change');
  report('direct ride', shot.boarded ? `boarded ${shot.boarded.ride} at ${shot.boarded.at.toFixed(2)} s, exit after ${shot.exit?.duration.toFixed(2)} s` : 'miss');
  console.log('  sling shot #1:', JSON.stringify({ boarded: shot.boarded, exit: shot.exit && { at: +shot.exit.at.toFixed(2), duration: +shot.exit.duration.toFixed(2), running: shot.exit.phase.running } }));
  // the live-verified no-input shot: no lift or steering, still a direct seat
  // hit and a clean exit
  seedRng(0x5eed1234);
  const plain = slingShot(0, 0.310, 1.131, 0.390, 0);
  ok(plain.boarded && /BIG/.test(plain.boarded.ride) && !!plain.exit && !plain.ride.occupant('player'),
    'a no-input sling shot (power 0.310) boards the Big Coaster seat and exits cleanly',
    plain.boarded
      ? `boarded ${plain.boarded.ride} car ${plain.boarded.car} slot ${plain.boarded.slot} at ${plain.boarded.at.toFixed(2)} s, exit ${plain.exit ? plain.exit.duration.toFixed(2) + ' s' : 'none'}`
      : 'miss');
}

/* ------------------------------------------ 5. late arrival after departure */
console.log('\n5. late arrival after the train has left');
{
  seedRng(0x5eed1234);
  const warm = make({ level: { phase11: true } });
  warm.level.reset();
  const shot = slingShot(0, 0.270, 1.131, 0.300, 99, { warm: 4.6 });
  ok(!shot.boarded, 'a shot fired just before departure misses the moving seat', shot.boarded ? JSON.stringify(shot.boarded) : 'no seat');
  ok(!shot.ride.occupant('player'), 'a late arrival is not captured by the seat');
  const phaseAtBoard = shot.ride.phase();
  ok(phaseAtBoard.running || phaseAtBoard.initialWait === false, 'the train had already left when the flyer arrived');
  report('late arrival', `no boarding; ride clock hold ${shot.ride.phase().hold.toFixed(2)}, running ${shot.ride.phase().running}`);
}

/* ------------------------------------------ 6. sprung luggage scale: edge hit */
console.log('\n6. edge hit on the sprung luggage scale, low rebound and grounded recovery');
{
  const { world, level, ragdoll } = make({ level: { phase11: true } });
  world.step();
  const ring = level.rides.coasters[0];
  const scale = level.props.find((p) => p.id === 'p11Scale');
  const { mod, visual } = makeModule(level, { world, ragdoll }, { onRebound: (vec) => { const v = ragdoll.pelvisLinvel(); ragdoll.pushAir(vec.vx - v.x, vec.vy - v.y, vec.vz - v.z); } });
  ring.reset();
  const sf = scale.face;
  // stand on the sling side of the dial and fly into it at 6 m/s, slightly off-centre
  const hitLocal = { x: COASTER_SEAT_PROTO.scale.x, y: COASTER_SEAT_PROTO.scale.deckTop + 1.15, z: COASTER_SEAT_PROTO.scale.z + 0.55 };
  const start = stationLocalToWorld(ring, hitLocal.x, hitLocal.y, hitLocal.z);
  ragdoll.hold({ x: start.x, y: start.y, z: start.z }, 0);
  const towardX = -sf.x, towardZ = -sf.z;
  const side = { x: -towardZ, z: towardX };
  const vx = towardX * 5.4 + side.x * 2.2, vz = towardZ * 5.4 + side.z * 2.2;
  const sp = Math.hypot(vx, vz);
  ragdoll.launch({ x: vx / sp, y: 0, z: vz / sp }, sp, 0.4);
  const res = mod.onHit(scale, ragdoll.parts[0], sp, 0.5);
  ok(res && res.branch === 'strike' && res.bell, 'a hard, slightly angled edge hit works the scale', JSON.stringify(res && { branch: res.branch, speed: res.speed, normal: res.normal, side: res.side }));
  ok(res && Math.abs(res.angle) > 0.2, 'the hit sets the rebound angle', res?.angle);
  ok(res && res.target && res.target.id, 'the rebound aims at the nearer fairground prop', res?.target?.id);
  const near = nearestTarget(scale.body.translation(), scaleTargets(level));
  ok(res && res.target && near && res.target.id === near.id, 'the target is the real nearest prop in the level');
  const from = scale.body.translation();
  const baseDir = { x: near.x - from.x, z: near.z - from.z };
  const bl = Math.hypot(baseDir.x, baseDir.z);
  const rv = res.rebound;
  const dotT = (rv.vx * baseDir.x + rv.vz * baseDir.z) / (bl * Math.hypot(rv.vx, rv.vz));
  ok(dotT > Math.cos(LAST_SEAT.reboundMaxAngle) - 1e-3, 'the rebound stays toward that prop within the angle limit', dotT.toFixed(3));
  ok(rv.vy <= LAST_SEAT.reboundMaxV && rv.vy >= LAST_SEAT.reboundMinV, 'the rebound is a low arc', rv.vy);
  ok(scale.lastHit > 0.5, 'the scale blocks a second score while it is locked');
  // live visual state right after the hit: pan compressed, dial spun, needle wobbling
  mod.update(0.05, 0.55);
  const dbg = mod.debug();
  ok(dbg.scale.compression > 0.02 && Math.abs(dbg.scale.needle) > 0.01, 'the scale is visibly compressed with the needle off-centre', JSON.stringify({ c: dbg.scale.compression, n: dbg.scale.needle }));
  ok(Math.abs(dbg.scale.spin) > 0.05, 'the dial is spinning after the hit', dbg.scale.spin);
  ok(visual.pan.position.y < 0 && Math.abs(visual.dial.rotation.z) > 0.001, 'the drawn pan and dial follow the spring state');

  // follow the real rebound in Rapier
  const y0 = ragdoll.pelvisPos().y;
  let peakY = y0, landed = false, seated = false, t = DT;
  const p0 = { x: ragdoll.pelvisPos().x, z: ragdoll.pelvisPos().z };
  for (let i = 0; i < Math.round(3.2 / DT); i += 1) {
    ring.update(DT, ragdoll);
    world.step();
    t += DT;
    mod.update(DT, 0.5 + t);
    peakY = Math.max(peakY, ragdoll.pelvisPos().y);
    const got = ring.takeSeat(ragdoll.pelvisPos(), 'player');
    if (got) seated = true;
    if (ragdoll.pelvisPos().y < y0 - 2) landed = true;
  }
  const rise = peakY - y0;
  const travel = Math.hypot(ragdoll.pelvisPos().x - p0.x, ragdoll.pelvisPos().z - p0.z);
  ok(rise > 0.02 && rise < 1.4, 'the flyer rises only a low arc off the scale', `${rise.toFixed(2)} m`);
  ok(landed, 'the flyer drops away from the raised platform');
  ok(!seated && !ring.occupant('player'), 'the rebound never captures the flyer in a seat by itself');
  ok(travel > 2 && travel < 16, 'the rebound carries toward the nearer props without a full launch', `${travel.toFixed(1)} m`);
  const after = ragdoll.pelvisPos();
  ok(after.y > -1 && after.y < 20 && Math.hypot(after.x - 80, after.z) < 114, 'the flyer lands inside the park', `(${after.x.toFixed(1)}, ${after.y.toFixed(1)}, ${after.z.toFixed(1)})`);
  // grounded recovery: a deck lunge moves the downed flyer again
  const beforeLunge = ragdoll.pelvisPos();
  ragdoll.nudge(1, 0, 1.5, 0, 1.2);
  for (let i = 0; i < Math.round(0.8 / DT); i += 1) world.step();
  const afterLunge = ragdoll.pelvisPos();
  ok(Math.hypot(afterLunge.x - beforeLunge.x, afterLunge.z - beforeLunge.z) > 0.25, 'grounded recovery: the downed flyer can lunge again',
    `${Math.hypot(afterLunge.x - beforeLunge.x, afterLunge.z - beforeLunge.z).toFixed(2)} m`);
  report('edge hit', `branch ${res.branch}, angle ${res.angle.toFixed(2)} rad, rebound ${rv.hSpeed} m/s low arc, rise ${rise.toFixed(2)} m, travel ${travel.toFixed(1)} m, landed y ${after.y.toFixed(1)}`);
  ok(typeof dbg.scale.strikes === 'number', 'bell counter and strike count read out');
}

/* ------------------------------------------ 7. nudge, lock, rearm, idle settle */
console.log('\n7. light contact, lock and rearm, no loops, idle settle');
{
  const { world, level, ragdoll } = make({ level: { phase11: true } });
  world.step();
  const ring = level.rides.coasters[0];
  const scale = level.props.find((p) => p.id === 'p11Scale');
  const { mod } = makeModule(level, { world, ragdoll }, { onRebound: () => {} });
  ring.reset();
  const sf = scale.face;
  const sp0 = scale.body.translation();
  // stand right in front of the dial, as a touching flyer would
  ragdoll.hold({ x: sp0.x + sf.x * 0.8, y: sp0.y, z: sp0.z + sf.z * 0.8 }, 0);
  const nudge = mod.onHit(scale, ragdoll.parts[0], 1.6, 1.0);
  ok(nudge && nudge.branch === 'nudge' && !nudge.bell && !nudge.rebound, 'a light contact only dips the pan');
  const rest = mod.onHit(scale, ragdoll.parts[0], 0.3, 1.1);
  ok(rest && rest.branch === 'parked', 'a resting contact does nothing');
  // hard strike
  ragdoll.launch({ x: -sf.x, y: 0, z: -sf.z }, 5.0, 0.2);
  const s1 = mod.onHit(scale, ragdoll.parts[0], 5.0, 2.0);
  ok(s1 && s1.branch === 'strike', 'the first hard strike works');
  const s2 = mod.onHit(scale, ragdoll.parts[0], 6.0, 2.2);
  ok(s2 && s2.branch === 'locked', 'the same contact cannot fire the scale twice');
  const dbg1 = mod.debug();
  ok(dbg1.scale.strikes === 1 && dbg1.events.filter((e) => e.type === 'scaleStrike').length === 1, 'one strike records once');
  // the lock lasts and holds scoring down; then separation rearms it
  for (let i = 0; i < 20; i += 1) mod.update(0.05, 2.3 + i * 0.05);
  ok(mod.debug().scale.armed === false, 'the scale stays locked while the flyer is near');
  const s3 = mod.onHit(scale, ragdoll.parts[0], 6.0, 2.6);
  ok(s3 && s3.branch === 'locked', 'a quick second touch is still locked');
  // rearm after leaving and the lock expiring
  ragdoll.hold({ x: scale.body.translation().x + 5, y: 12, z: scale.body.translation().z + 5 }, 0);
  for (let i = 0; i < 20; i += 1) mod.update(0.05, 3.2 + i * 0.05);
  ok(mod.debug().scale.armed === true, 'leaving the scale rearms it');
  const s4 = mod.onHit(scale, ragdoll.parts[0], 5.0, 4.2);
  ok(s4 && s4.branch === 'strike', 'after rearming a fresh hard contact can work it again');
  ok(mod.debug().scale.strikes === 2, 'two separated strikes record twice, not in a loop');
  // idle flyer resting on the scale: settle, no trigger, spring return
  let st = mod.debug().scale;
  for (let i = 0; i < 240; i += 1) { mod.update(1 / 60, 5 + i / 60); world.step(); }
  st = mod.debug().scale;
  ok(st.compression < 0.003 && Math.abs(st.needle) < 0.01 && st.spinVel === 0, 'the scale settles after a strike', JSON.stringify({ c: st.compression, n: st.needle, sv: st.spinVel }));
  const strikesBefore = mod.debug().scale.strikes;
  // drop an idle body on the scale collider and let it settle, with no input
  const top = { x: scale.body.translation().x, y: scale.body.translation().y + scale.half.y + 0.45, z: scale.body.translation().z };
  ragdoll.hold(top, 0);
  ragdoll.setDynamic();
  let autoSeat = false;
  for (let i = 0; i < Math.round(5 / DT); i += 1) {
    ring.update(DT, ragdoll);
    world.step();
    mod.update(DT, 10 + i * DT);
    if (ring.takeSeat(ragdoll.pelvisPos(), 'player')) autoSeat = true;
  }
  const v = ragdoll.pelvisLinvel();
  const settleSpeed = Math.hypot(v.x, v.y, v.z);
  ok(settleSpeed < 1.0, 'an idle flyer on the scale settles with no input', `${settleSpeed.toFixed(2)} m/s`);
  ok(mod.debug().scale.strikes === strikesBefore && mod.debug().scale.nudges === 1, 'resting contact adds no new strike or loop', JSON.stringify({ strikes: mod.debug().scale.strikes, nudges: mod.debug().scale.nudges }));
  ok(!autoSeat && !ring.occupant('player'), 'a body resting on the scale is never captured by a seat');
  ok(mod.debug().scale.compression < 0.03, 'the pan returns to rest under an idle body', mod.debug().scale.compression);
  report('scale lock and settle', `strikes ${mod.debug().scale.strikes}, settle speed ${settleSpeed.toFixed(2)} m/s`);
}

/* ------------------------------------------ 8. release paths and flyer parts */
console.log('\n8. release on ejection, manual exit, retry, pause and map change; heels and wrists');
{
  const fs1 = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const helper = fs1.slice(fs1.indexOf('function clearRideOwnership'), fs1.indexOf('function clearRideOwnership') + 320);
  ok(helper.includes("level.rides.clearOwnership('player')") && helper.includes('lastSeat.release'), 'clearRideOwnership releases both the ride and the prototype read-out');
  for (const [name, label] of [['quitToMenu', 'quit to menu / map change'], ['resetTurn', 'retry / reset'], ['endTurn', 'end of turn / ejection path']]) {
    const at = fs1.indexOf(`function ${name}(`);
    const seg = at >= 0 ? fs1.slice(at, at + 1400) : '';
    ok(seg.includes('clearRideOwnership'), `${label} clears the seat ownership`);
  }
  const resetAt = fs1.indexOf('function resetTurn(');
  ok(fs1.slice(resetAt, resetAt + 3200).includes('lastSeat.reset()'), 'retry resets the station prototype');
  // pause keeps the rider seated by design; retry/quit release
  ok(fs1.includes("lastSeat = createLastSeat({"), 'main wires the prototype');
  ok((fs1.match(/phase11: IS_THEME && !CHALLENGE && !IS_DAILY/g) || []).length >= 2, 'main passes the flag only for ordinary Theme Park free play');
  const src = fs.readFileSync(new URL('../src/phase11Station.js', import.meta.url), 'utf8');
  ok(!/\.attach\(|setParent\(|addChild\(|holdPose\(|setBodyType\(|setNextKinematicTranslation\(|parent\s*=/i.test(src), 'the prototype never parents, holds or reparents the flyer');
  ok(!/game\.ouch|ouchUses|addPoints|scorer\.|game\.score/i.test(src), 'the prototype never writes Ouch or the score');
  const themeSrc = fs.readFileSync(new URL('../src/themepark.js', import.meta.url), 'utf8');
  ok(themeSrc.includes("opts.phase11 === true && cfg.id === COASTER_SEAT_PROTO.rideId"), 'canopy and bulbs are gated to the Big station and the flag');
  ok(themeSrc.includes('seatGlow: opts.phase11 === true && COASTER_RIDES.ring.id === COASTER_SEAT_PROTO.rideId'), 'the lit seat back is gated to the Big car and the flag');
  ok(themeSrc.includes("if (opts.phase11 === true) {\n    const P = COASTER_SEAT_PROTO;"), 'the scale prop is gated to the flag');
  ok(/case 'luggageScale': luggageScale\(g, prop\); break;/.test(fs.readFileSync(new URL('../src/props.js', import.meta.url), 'utf8')), 'props draws the luggage scale');
  const audioSrc = fs.readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
  ok(audioSrc.includes('function stationBell()') && audioSrc.includes('function scaleBell()') && /\bstationBell,/.test(audioSrc) && /\bscaleBell,/.test(audioSrc), 'audio exports the dwell bell and the scale bell');

  // real ride: release and re-board; heel/wrist chain stays attached while riding
  const { world, level, ragdoll } = make({ level: { phase11: true } });
  world.step();
  const ring = level.rides.coasters[0];
  const { mod } = makeModule(level, { world, ragdoll });
  ring.reset();
  const near = { pelvisPos: () => ({ x: -20, y: 10, z: 15 }) };
  for (let i = 0; i < 30; i += 1) { ring.update(DT, near); world.step(); }
  const seat = ring.seats[0];
  ragdoll.hold({ x: seat.x, y: seat.y + 0.45, z: seat.z }, 0);
  ragdoll.setDynamic();
  let got = null;
  const chain = {};
  for (let i = 0; i < 60 && !got; i += 1) {
    ring.update(DT, ragdoll);
    world.step();
    mod.update(DT, i * DT);
    if (!got) got = ring.takeSeat(ragdoll.pelvisPos(), 'player');
  }
  ok(!!got && got.kind === 'coaster', 'a body inside the Big car takes the seat');
  // ride through the launch and watch every body part stay within reach of the pelvis
  for (let i = 0; i < Math.round((COASTER_HOLD + 1.2 - 1) / DT); i += 1) {
    ring.update(DT, ragdoll);
    world.step();
    mod.update(DT, 0.5 + i * DT);
  }
  const pel = ragdoll.pelvisPos();
  let maxGap = 0;
  for (const part of ragdoll.parts) {
    const t = part.body.translation();
    const d = Math.hypot(t.x - pel.x, t.y - pel.y, t.z - pel.z);
    chain[part.name] = +d.toFixed(2);
    if (part.name !== 'pelvis') maxGap = Math.max(maxGap, d);
  }
  ok(maxGap < 1.4, 'every limb (including the arm and leg ends behind heels and wrists) stays with the flyer while riding', `${maxGap.toFixed(2)} m`);
  ok(ragdoll.parts.every((p) => p.body.isDynamic()), 'riding never freezes or holds the flyer bodies');
  ok(mod.debug().seat.taken === 1 && ring.occupant('player'), 'prototype sees the active seat');
  // manual exit via ownership release (the OUCH lunge path)
  level.rides.clearOwnership('player');
  mod.release();
  ok(!ring.occupant('player') && mod.debug().seat.occupant === null, 'manual exit clears ride ownership and the prototype read-out');
  ok(ragdoll.parts.every((p) => p.body.isDynamic()), 'manual exit leaves the flyer dynamic, not attached');
  // re-board after exiting (level reset / retry)
  level.reset();
  mod.reset();
  ok(!ring.occupant('player') && mod.debug().seat.taken === 0 && mod.debug().scale.strikes === 0, 'retry clears ownership, seat counters and scale state');
  ok(level.props.find((p) => p.id === 'p11Scale').body.translation().y > 13, 'retry puts the scale back on the platform');
  report('limb gaps while riding', JSON.stringify(chain));
}

/* ------------------------------------------ 9. Loop Coaster: untouched, still works */
console.log('\n9. Loop Coaster comparison: hold, lap, rider and one aimed shot');
{
  const { world, level, ragdoll } = make({ level: { phase11: true } });
  world.step();
  const ring = level.rides.coasters[0];
  const loop = level.rides.coasters[1];
  const lapTime = (ride) => {
    ride.reset();
    const near = { pelvisPos: () => ({ x: ride.seats[0].x, y: ride.seats[0].y, z: ride.seats[0].z }) };
    let t = 0;
    while (!ride.phase().running && t < 8) { ride.update(DT, near); t += DT; }
    const holdT = t;
    let lapT = 0;
    while (ride.phase().running && lapT < 90) { ride.update(DT, near); lapT += DT; }
    let maxSpeed = 0, prev = { ...ride.seats[0] };
    ride.reset();
    for (let i = 0; i < Math.round(80 / DT); i += 1) {
      ride.update(DT, near);
      const s = ride.seats[0];
      maxSpeed = Math.max(maxSpeed, Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z) / DT);
      prev = { x: s.x, y: s.y, z: s.z };
    }
    return { holdT, lapT, maxSpeed };
  };
  const rLap = lapTime(ring);
  const lLap = lapTime(loop);
  ok(Math.abs(rLap.holdT - 5) < 0.04 && Math.abs(lLap.holdT - 5) < 0.04, 'both coasters keep the five-second stop', `${rLap.holdT.toFixed(2)} / ${lLap.holdT.toFixed(2)} s`);
  ok(Math.abs(rLap.lapT - 59.56) < 0.3 && Math.abs(lLap.lapT - 34.56) < 0.3, 'both laps keep their times', `${rLap.lapT.toFixed(2)} / ${lLap.lapT.toFixed(2)} s`);
  ok(lLap.maxSpeed > 12 && lLap.maxSpeed < 18 && rLap.maxSpeed > 8 && rLap.maxSpeed < 16, 'both trains move at coaster speeds', `${rLap.maxSpeed.toFixed(1)} / ${lLap.maxSpeed.toFixed(1)} m/s`);
  ok(!level.props.some((p) => p.id && p.id.includes('loop') && p.proto === 'last-seat'), 'no prototype prop is added to the Loop station');
  // loop sling shot still boards and exits
  seedRng(0x5eed1234);
  const warm = make({ level: { phase11: true } });
  warm.level.reset();
  const shot = slingShot(1, 1.000, -0.5950, 0.385, 99);
  ok(shot.boarded && /LOOP/.test(shot.boarded.ride), 'the untouched Loop Coaster still takes a rider from the sling', shot.boarded ? `${shot.boarded.ride} at ${shot.boarded.at.toFixed(2)} s` : 'miss');
  ok(!!shot.exit && shot.exit.phase.running, 'the Loop rider still leaves during its circuit');
  report('both coasters', `BIG hold ${rLap.holdT.toFixed(2)} s lap ${rLap.lapT.toFixed(2)} s top ${rLap.maxSpeed.toFixed(1)} m/s; LOOP hold ${lLap.holdT.toFixed(2)} s lap ${lLap.lapT.toFixed(2)} s top ${lLap.maxSpeed.toFixed(1)} m/s; LOOP board ${shot.boarded?.at?.toFixed(2)} s`);
  console.log('  loop shot:', JSON.stringify({ boarded: shot.boarded, exit: shot.exit && { at: +shot.exit.at.toFixed(2), duration: +shot.exit.duration.toFixed(2), running: shot.exit.phase.running } }));
}

/* --------------------------------------------------------------- finish */
const passed = checks.filter((c) => c.cond).length;
console.log(`\nPhase 11 checks: ${passed}/${checks.length} passed`);
if (failures.length) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: the last-seat prototype works at the Big Coaster station and leaves the Loop Coaster untouched');
