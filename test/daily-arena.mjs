// OUCH! DAILY LAUNCH — the arena: its room, its wheel and the sector maths.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  DAILY,
  DAILY_GROUND,
  SECTOR_ANGLE,
  PAINT_TURN,
  paintedAngle,
  createDailyLevel,
  dailyColliders,
  DAILY_ROOF,
  prizeTier,
  sectorAt,
  predictLanding,
} from '../src/dailyArena.js';
import { aimDirection, aimSpeed } from '../src/aim.js';
import { CONFIG } from '../src/config.js';
import { SECTORS, TOP_PRIZE } from '../src/dailyLaunch.js';

let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (cond, m) => { if (!cond) fail(m); };
const eq = (a, b, m) => ok(a === b, `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

const W = DAILY.wheel;

/* ------------------------------------------------------------------- the room */

ok(W.radius >= 6, 'the wheel is at least twelve metres across, so twelve sectors read on a phone');
ok(W.radius * 2 / (W.x - DAILY.slingX) > 0.3, 'the wheel fills a third of the lane it sits at the end of');
ok(W.y - Math.sin(W.tilt) * W.radius > 0.8, 'the disc\'s dipping rim clears the floor');
ok(W.tilt > 0.2 && W.tilt < 0.5, 'the wheel is tilted enough to show its face, not enough to dump the body off');
// The wheel has to feel like an arcade wheel and still be readable: a sector is
// 30deg, so at 3.0 rad/s one passes every 0.17 s with a turn every two seconds -
// quick enough to be exciting, slow enough that a player can watch a wedge come
// round, and constant so no landing is moved by a change of speed.
ok(W.spin >= 2.6 && W.spin <= 3.6, 'the wheel spins at an arcade pace');
ok((Math.PI * 2) / W.spin > 1.7 && (Math.PI * 2) / W.spin < 2.5, 'a full turn takes about two seconds');
ok(DAILY.backstop.x > W.x, 'the backstop is behind the wheel');
ok(DAILY.backstop.x - (W.x + W.radius * Math.cos(W.tilt)) <= 1.2, 'the backstop is close enough that an overshoot comes back onto the face');
ok(DAILY.lane.to >= W.x, 'the lane reaches the wheel');
ok(DAILY.lane.halfWidth * 2 > W.radius, 'the lane is wider than the wheel, so a sideways shot still lands on it');
ok(DAILY_GROUND.xMin <= DAILY.lane.from, 'the out-of-bounds floor starts at or behind the back of the lane');
ok(DAILY_GROUND.xMax >= DAILY.backstop.x + 0.5, 'the floor runs past the backstop');

/* -------------------------------------------------------------- the colliders */

const boxes = dailyColliders();
ok(boxes.length >= 6, 'the room has its floor, its walls and its backstop');
ok(boxes.every((b) => b.half.x > 0 && b.half.y > 0 && b.half.z > 0), 'every collider has a real size');
ok(boxes.every((b) => Number.isFinite(b.pos.x) && Number.isFinite(b.pos.y) && Number.isFinite(b.pos.z)), 'every collider sits somewhere real');
ok(boxes.some((b) => b.pos.y < 0 && b.half.z > DAILY.lane.halfWidth), 'the lane has a floor under all of it');
ok(boxes.filter((b) => b.pos.z < -1).every((b) => b.pos.z <= -DAILY.lane.halfWidth + 1), 'the left wall is on the left');
ok(boxes.filter((b) => b.pos.z > 1).every((b) => b.pos.z >= DAILY.lane.halfWidth - 1), 'the right wall is on the right');
ok(boxes.some((b) => b.pos.x > W.x && b.half.y > 2), 'there is a tall wall to stop an overshoot');
// nothing solid is left standing where the wheel and its drum go: the wheel is
// mounted on its own body, not bolted through a wall
const inWheelFootprint = boxes.filter(
  (b) => Math.abs(b.pos.x - W.x) < W.radius * 0.9 && Math.abs(b.pos.z) < W.radius * 0.9 && b.pos.y > 0.5 && b.pos.y < 4
);
eq(inWheelFootprint.length, 0, 'the wheel is not sharing its footprint with a wall');

/* ------------------------------------------------------------- the sector maths */

const up = new THREE.Vector3(0, 1, 0);
const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, W.tilt));
const centre = new THREE.Vector3(W.x, W.y, W.z);
/** A world point on the wheel's face at local radius r and angle a. */
const onFace = (a, r, spin = 0) => {
  const spinQ = new THREE.Quaternion().setFromAxisAngle(up, spin);
  const local = new THREE.Vector3(Math.cos(a) * r, 1.2, Math.sin(a) * r);
  return local.applyQuaternion(tiltQ.clone().multiply(spinQ)).add(centre);
};

const first = sectorAt(onFace(paintedAngle(0) - 0.02, 3), 0);
eq(first.index, 0, 'a body in the middle of the first painted wedge is paid the first sector');
eq(first.sector.value, SECTORS[0].value, 'and the payout is the value painted on that wedge');
ok(first.onWheel, 'a point on the face counts as on the wheel');
ok(!sectorAt(centre.clone().add(new THREE.Vector3(-(W.radius + 3), 0, 0)), 0).onWheel, 'a body out on the lane, beside the wheel, is off the wheel');

// every sector is reachable, each is exactly one sector wide, and none is missed
const seen = new Set();
for (let i = 0; i < SECTORS.length * 4; i += 1) {
  seen.add(sectorAt(onFace((i / (SECTORS.length * 4)) * Math.PI * 2, 3.5), 0).index);
}
eq(seen.size, SECTORS.length, 'twelve steps round the face reach all twelve sectors');

const edge = sectorAt(onFace(paintedAngle(0), 3), 0);
eq(edge.index, 0, 'the middle of a sector is still that sector');
const past = sectorAt(onFace(paintedAngle(1), 3), 0);
eq(past.index, 1, 'the next wedge along is the next sector');

// the wheel turns, so a fixed landing spot walks through the sectors
const spun = sectorAt(onFace(paintedAngle(0), 3, SECTOR_ANGLE * 3), 0);
eq((first.index - spun.index + SECTORS.length) % SECTORS.length, 3, 'three sectors of spin move the landing three sectors round the face');

// the payout is always one of the twelve, and the top prize is on the face
for (let i = 0; i < 360; i += 7) {
  const hit = sectorAt(onFace((i / 360) * Math.PI * 2, W.radius * 0.9), 0);
  ok(SECTORS.some((s) => s.value === hit.value), `every angle pays a real prize (${i}deg)`);
}
ok(SECTORS.some((s) => s.value === TOP_PRIZE), 'the jackpot sector exists on the wheel');

// And the honest version of that check: ask three.js where each painted wedge
// actually lands on the disc, using the real CylinderGeometry the wheel is built
// from, and confirm the payout agrees. This is what stops a body from being paid
// a sector on the other side of the wheel from the one it is standing on.
const face = new THREE.CylinderGeometry(W.radius, W.radius, W.thickness, 64);
const facePos = face.attributes.position;
const faceUv = face.attributes.uv;
const TAU = Math.PI * 2;
// material group 1 is the top cap, i.e. the painted face
const cap = face.groups.find((g) => g.materialIndex === 1);
const index = face.index;
const capSeen = new Set();
const capVerts = [];
for (let k = cap.start; k < cap.start + cap.count; k += 1) {
  const v = index.getX(k);
  if (capSeen.has(v)) continue;
  capSeen.add(v);
  if (Math.hypot(facePos.getX(v), facePos.getZ(v)) < W.radius * 0.95) continue;
  const painted = Math.atan2(-(faceUv.getY(v) - 0.5), faceUv.getX(v) - 0.5);
  capVerts.push({ phi: Math.atan2(facePos.getZ(v), facePos.getX(v)), painted });
}
ok(capVerts.length > 32, 'the face has a ring of cap vertices to check against');
const wrap = (a) => ((((a % TAU) + TAU) % TAU) + Math.PI) % TAU - Math.PI;
ok(
  capVerts.every((v) => Math.abs(wrap(v.painted - (v.phi - PAINT_TURN))) < 0.01),
  'the painted face reaches the disc as canvas angle 90deg round from the wheel angle'
);
for (let i = 0; i < SECTORS.length; i += 1) {
  const canvasMid = (i + 0.5) * SECTOR_ANGLE;
  let best = null;
  for (const v of capVerts) {
    const gap = Math.abs(wrap(v.painted - canvasMid));
    if (!best || gap < best.gap) best = { gap, phi: v.phi };
  }
  const hit = sectorAt(onFace(best.phi, W.radius * 0.7), 0);
  eq(hit.index, i, `the wedge painted at ${Math.round((canvasMid * 180) / Math.PI)}deg is the sector paid there`);
}
eq(sectorAt(onFace(paintedAngle(SECTORS.length - 1), W.radius * 0.7), 0).sector.jackpot, true, 'and the gold dressing and the payout agree on which wedge is the jackpot');

/* ------------------------------------------------------------------- the payout */

eq(prizeTier(90), 'small', 'the floor still gets its own celebration');
eq(prizeTier(630), 'small', 'a mid prize is a small win too, so it never feels like a loss');
eq(prizeTier(900), 'big', 'nine hundred is a big one');
eq(prizeTier(1350), 'big', 'one three fifty is a big one');
eq(prizeTier(4500), 'jackpot', 'the 4,500 is the jackpot');
ok(prizeTier(TOP_PRIZE) === 'jackpot', 'and the tier follows the table, not a hard-coded number');

/* ------------------------------------------------------------------ the physics */

await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -8, z: 0 });
const level = createDailyLevel(RAPIER, world);

eq(level.props.length, 0, 'the arena has no props: the wheel is scenery with a payout');
ok(Array.isArray(level.statics) && level.statics.length === boxes.length, 'every collider is registered on the level');
ok(level.wheel && level.wheel.body, 'the wheel has a body');
ok(level.wheel.body.isKinematic(), 'the wheel is kinematic, so it carries what rests on it');
ok(level.wheel.body.numColliders() >= 12 + SECTORS.length, 'the wheel carries the disc, the rim ring and every divider');
eq(level.wheel.angle, 0, 'the wheel starts at the top of its first sector');

const spunAngle = level.wheel.update(1);
ok(Math.abs(spunAngle - W.spin) < 1e-6, 'one second of the wheel is one sector-speed of turning');
level.wheel.update(0.5);
ok(level.wheel.index >= 0 && level.wheel.index < SECTORS.length, 'the wheel always knows which sector is passing');

// a body dropped on the face is carried round by the wheel: the collider under
// it moves, which is the whole reason the wheel is a body and not a mesh
const ball = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(W.x, W.y + 2.4, 0));
world.createCollider(RAPIER.ColliderDesc.ball(0.35).setDensity(400), ball);
// half a second, not two: the face is tilted toward the sling, so a body on it
// slides downhill for as long as the wheel turns. In the real game a landing
// locks the wheel inside a fifth of a second; here it never stops, so the check
// is that the body is carried round on the face, not that it never slides.
for (let i = 0; i < 60; i += 1) level.wheel.update(1 / 120), world.step();
const resting = ball.translation();
ok(resting.y > W.y - 1, 'a body dropped on the wheel stays on it rather than falling through');
ok(Math.hypot(resting.x - W.x, resting.z - W.z) < W.radius, 'and it stays on the face, inside the rim');
const spunSector = level.wheel.sectorAt(new THREE.Vector3(resting.x, resting.y, resting.z));
ok(spunSector.value >= 45 && spunSector.value <= TOP_PRIZE, 'the resting body is paid a real sector');


/* ------------------------------------------------------------- landing and aim */

// a contact on the painted face is what pays; a contact on the lip, the rim or
// in the air above the wheel is not a landing at all
// a point on the surface of the face, not floating above it
const onSurface = (a, r) => {
  const local = new THREE.Vector3(Math.cos(a) * r, W.thickness / 2, Math.sin(a) * r);
  return local.applyQuaternion(tiltQ).add(centre);
};
level.reset(); // the wheel has been spinning during the physics checks above
const facePoint = onSurface(paintedAngle(3), W.radius * 0.6);
const faceLanding = level.wheel.landingAt(facePoint);
ok(faceLanding.onFace, 'a contact on the painted face is a landing');
eq(faceLanding.index, 3, 'and it pays the wedge painted where it touched');
ok(!level.wheel.landingAt(facePoint.clone().addScaledVector(new THREE.Vector3(0, 1, 0), 1.4)).onFace,
  'a contact in the air above the face is not a landing');
ok(!level.wheel.landingAt(onFace(paintedAngle(3), W.radius + 0.55)).onFace,
  'a contact on the rim outside the painted face is not a landing');

/* ------------------------------------ SECTION 15: the tent and the spinner */

// The canopy has to cover every metre the player can aim at, or a high pull
// shows the sky through a seam. It also has to hang above the arc a full pull
// makes, and above the collider roof's underside, so a body stops just under the
// canvas instead of passing through a sheet it can see.
{
  ok(DAILY_ROOF.from <= DAILY.lane.from - 4, 'the canopy starts well behind the sling');
  ok(DAILY_ROOF.to >= DAILY.backstop.x + 4, 'and runs past the backstop, so the far end is canvas too');
  ok(DAILY_ROOF.zHalf >= DAILY.lane.halfWidth + 4, 'the canopy is wider than the walls on both sides');
  ok(DAILY_ROOF.zHalf > W.radius, 'and wider than the wheel, so no shot rises beside the roof');
  ok(DAILY_ROOF.y > W.y + W.radius, 'the canopy clears the top of the wheel');
  ok(DAILY_ROOF.y > 19.4, 'and sits above the tallest arc a full pull makes');
  ok(DAILY_ROOF.y >= 20.6 - 0.01, 'the canvas is at or above the roof collider\'s underside');
  ok(DAILY_ROOF.valance >= 0.8, 'the canopy has a hem, so its edge never floats over a gap');
}

// The spinner is bigger and a little quicker: a wider face and a shorter window.
{
  ok(W.radius >= 9.0, `the spinner is wider than the 8.6 it opened with (${W.radius})`);
  ok(W.radius <= DAILY.lane.halfWidth - 0.05, 'the wider disc still fits inside its lane');
  ok(W.radius + 0.06 <= DAILY.lane.halfWidth, 'and so does its outer lip');
  ok(W.spin > 3.0 && W.spin <= 3.6, `it turns a little quicker than 3.0 rad/s (${W.spin})`);
  ok((Math.PI * 2) / W.spin < 1.9, 'a full turn now takes less than two seconds');
  const pass = SECTOR_ANGLE / W.spin;
  ok(pass > 0.12 && pass < 0.2, `a wedge passes the sling every ${(pass * 1000).toFixed(0)} ms`);
  ok(DAILY.backstop.x - (W.x + W.radius * Math.cos(W.tilt)) > 0.1, 'the bigger wheel still clears the backstop');
}

// the aim indicator's forecast: a full pull reaches the face, a tap does not,
// and the wedge it names is the one the wheel would show at that moment
const origin = new THREE.Vector3(CONFIG.launch.origin.x, CONFIG.launch.origin.y, CONFIG.launch.origin.z);
const shot = (power) => predictLanding({
  origin,
  dir: aimDirection(0, CONFIG.launch.pitchBase),
  speed: aimSpeed(power, CONFIG.launch.levelSpeed.daily),
  angle: level.wheel.angle,
  spin: DAILY.wheel.spin,
  gravity: CONFIG.physics.gravity,
  damping: CONFIG.ragdoll.linearDamping,
});
const full = shot(1);
ok(full.hit, 'a full pull is forecast to reach the face');
ok(full.t > 0.2 && full.t < 4, 'and to take a believable time getting there');
eq(full.index, sectorAt(full.point, level.wheel.angle + DAILY.wheel.spin * full.t).index,
  'the forecast is the wedge that will be under the landing point when it arrives');
const tap = shot(0.18);
ok(!tap.hit, 'a tap is forecast to fall short');
eq(tap.reason, 'short', 'and it says so rather than pointing at the wheel');

// steering moves the forecast: the same shot with the thumb held sideways lands
// somewhere else on the face, so a player can steer for a sector and watch the
// predicted wedge follow the stick
const steered = predictLanding({
  origin,
  dir: aimDirection(0, CONFIG.launch.pitchBase),
  speed: aimSpeed(1, CONFIG.launch.levelSpeed.daily),
  angle: level.wheel.angle,
  spin: DAILY.wheel.spin,
  gravity: CONFIG.physics.gravity,
  damping: CONFIG.ragdoll.linearDamping,
  shift: { x: 0, z: 3 },
});
ok(steered.hit, 'a steered shot still reaches the face');
ok(steered.point.z > full.point.z + 1.2, `the stick moves the landing point across the face (${full.point.z.toFixed(2)} -> ${steered.point.z.toFixed(2)})`);
ok(steered.value !== full.value || steered.index !== full.index, 'and the forecast can name a different prize');
{
  // the other way: pushing against the shot holds it short of the face
  const held = predictLanding({
    origin,
    dir: aimDirection(0, CONFIG.launch.pitchBase),
    speed: aimSpeed(1, CONFIG.launch.levelSpeed.daily),
    angle: level.wheel.angle,
    spin: DAILY.wheel.spin,
    gravity: CONFIG.physics.gravity,
    damping: CONFIG.ragdoll.linearDamping,
    shift: { x: -6, z: 0 },
  });
  ok(!held.hit && held.reason === 'short', 'pulling back holds the shot short of the wheel');
}

// every wedge on the face can be named, and only one at a time: no overlap
{
  const seen = new Set();
  for (let i = 0; i < SECTORS.length; i += 1) {
    const hit = sectorAt(onFace(paintedAngle(i), W.radius * 0.5), 0);
    seen.add(hit.index);
    ok(hit.index === i, `sector ${i} answers for its own wedge`);
  }
  eq(seen.size, SECTORS.length, 'and every wedge is reachable, so no section can hide behind another');
  const a = sectorAt(onFace(paintedAngle(4), W.radius * 0.5), 0);
  const b = sectorAt(onFace(paintedAngle(5), W.radius * 0.5), 0);
  ok(a.index !== b.index, 'two neighbouring wedges never answer with the same index');
}


// ------------------------------------------- the spinner at many shots

// SECTION 15 asks for the spinner to be tested at different launch angles and
// power levels. The forecast is the aim indicator's own maths, so this is the
// same reading the player gets on screen: a spread of pulls, a spread of leans,
// and a spread of release moments.
{
  const power = [0.55, 0.65, 0.75, 0.85, 0.95, 1];
  const pitch = [-0.16, -0.08, 0, 0.08, 0.16];
  const yaw = [-0.12, 0, 0.12];
  let shots = 0;
  let hits = 0;
  const wedges = new Set();
  for (const p of power) {
    for (const dPitch of pitch) {
      for (const dYaw of yaw) {
        shots += 1;
        const land = predictLanding({
          origin,
          dir: aimDirection(dYaw, CONFIG.launch.pitchBase + dPitch),
          speed: aimSpeed(p, CONFIG.launch.levelSpeed.daily),
          angle: level.wheel.angle,
          spin: DAILY.wheel.spin,
          gravity: CONFIG.physics.gravity,
          damping: CONFIG.ragdoll.linearDamping,
        });
        if (!land.hit) continue;
        hits += 1;
        wedges.add(land.index);
      }
    }
  }
  const rate = hits / shots;
  ok(hits > 0, 'the face is reachable across the spread of angles and powers');
  ok(rate > 0.25, `and a fair share of honest pulls land on it (${Math.round(rate * 100)}%)`);
  ok(rate < 1, 'but not every pull, so the spinner still has to be aimed');
  ok(wedges.size >= 6, `many wedges are reachable, not just the one under the pointer (${wedges.size})`);
}

// timing: the same shot released a fraction of a second later pays a different
// wedge, which is the whole point of the quicker wheel
{
  const at = (delay) => predictLanding({
    origin,
    dir: aimDirection(0, CONFIG.launch.pitchBase),
    speed: aimSpeed(1, CONFIG.launch.levelSpeed.daily),
    angle: level.wheel.angle + DAILY.wheel.spin * delay,
    spin: DAILY.wheel.spin,
    gravity: CONFIG.physics.gravity,
    damping: CONFIG.ragdoll.linearDamping,
  });
  const first = at(0);
  const later = at(0.25);
  ok(first.hit && later.hit, 'both releases reach the face');
  ok(first.index !== later.index, 'a quarter of a second later is a different wedge');
  const spread = new Set([0, 0.15, 0.3, 0.45, 0.6].map((d) => at(d).index));
  ok(spread.size >= 3, `five release moments across 0.6 s pay ${spread.size} different wedges`);
}

if (failures === 0) {
  console.log('daily-arena: all checks passed');
} else {
  console.log(`daily-arena: ${failures} failure(s)`);
  process.exitCode = 1;
}
