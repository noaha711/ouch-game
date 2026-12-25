// Phase 10: the release handoff, recoil rail state, clear-held offsets and the
// positive-strength launch floor. The camera framing and browser gesture checks
// live in the Phase 10 evidence run; this test covers the parts physics owns.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { buildLauncher, loadingPose } from '../src/launcher.js';
import { createRagdoll } from '../src/ragdoll.js';
import { aimSpeed, aimDirection, launchScale } from '../src/aim.js';
import { CHARACTER_MOVES } from '../src/poses.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

const rig = buildLauncher();
rig.setLoad(0, 0);
rig.root.updateMatrixWorld(true);
const tip = new THREE.Vector3();
const ear = new THREE.Vector3();
const earLive = new THREE.Vector3();
const outA = new THREE.Vector3();
const outB = new THREE.Vector3();

/* --------------------------------------------------- clear held offsets */
const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = CONFIG.physics.timestep;
const deckTop = rig.deckTop;
const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, deckTop - 0.6, 0));
world.createCollider(RAPIER.ColliderDesc.cuboid(6, 0.6, 6).setFriction(0.25), ground);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);

function poseAt(power = 1, yaw = 0) {
  rig.setLoad(power, yaw);
  rig.root.updateMatrixWorld(true);
  const at = rig.pouchPoint(new THREE.Vector3());
  ragdoll.holdPose(loadingPose(power, 1, null, yaw), at, 0);
  ragdoll.solePoint(0, outA);
  ragdoll.solePoint(1, outB);
  const drop = rig.deckTop - Math.min(outA.y, outB.y);
  if (Math.abs(drop) > 0.002) {
    at.y += drop;
    ragdoll.holdPose(loadingPose(power, 1, null, yaw), at, 0);
    ragdoll.solePoint(0, outA);
    ragdoll.solePoint(1, outB);
  }
  ragdoll.handPoint(0, outA);
  ragdoll.handPoint(1, outB);
  rig.setHands(outA, outB);
  rig.setFeet(outA, outB);
  rig.root.updateMatrixWorld(true);
}

poseAt(1, 0);
ok(rig.hands.every((h) => h && h.isVector3), 'aim fits both hand grips');
ok(rig.feet.every((f) => !!f.userData.sole), 'aim caches both sole offsets');
const gripBefore = rig.gripPoint(0, new THREE.Vector3()).clone();

// band ends always follow the moving pouch ear, never a cached hand fit
rig.setLoad(0, 0);
rig.root.updateMatrixWorld(true);
rig.bandEnds(0, tip, ear);
rig.pouchEar(0, earLive);
ok(tip.distanceTo(rig.tipPoint(0, new THREE.Vector3())) < 1e-6, 'band tip is the fork tip');
ok(ear.distanceTo(earLive) < 1e-6, 'band ear is the live pouch ear at rest');
const restEar = ear.clone();
rig.setLoad(1, 0);
rig.root.updateMatrixWorld(true);
rig.bandEnds(0, tip, ear);
rig.pouchEar(0, earLive);
ok(ear.distanceTo(earLive) < 1e-6, 'band ear follows the pulling pouch immediately');
ok(ear.distanceTo(restEar) > 0.7, 'band ear moves with the carriage draw');

rig.clearHeld();
ok(rig.hands.every((h) => !h), 'clearHeld drops cached hand grips');
ok(rig.feet.every((f) => !f.userData.sole), 'clearHeld drops cached sole offsets');
const gripAfter = rig.gripPoint(0, new THREE.Vector3()).clone();
ok(gripAfter.distanceTo(gripBefore) > 0.1, 'cleared grips return to the rig mounts');

/* ------------------------------------------- physics-tick handoff, once */
poseAt(0.25, 0);
rig.clearHeld();
// let the fixed body rest on the deck long enough to build cached contacts
for (let i = 0; i < 4; i += 1) world.step();
const held = ragdoll.samplePose();
const before = ragdoll.parts.map((p) => ({ ...p.body.translation() }));
const dir = aimDirection(0, CONFIG.launch.pitchBase);
const speed = aimSpeed(0.25, launchScale('downtown'));
const spin = 1.1 + 0.25 * 0.9;
ragdoll.launch(dir, speed, spin);
const state = ragdoll.releaseState();

let posErr = 0;
let rotErr = 0;
let velErr = 0;
for (const p of ragdoll.parts) {
  const s = held[p.name];
  const t = p.body.translation();
  const r = p.body.rotation();
  posErr = Math.max(posErr, Math.hypot(t.x - s.t.x, t.y - s.t.y, t.z - s.t.z));
  rotErr = Math.max(rotErr,
    Math.abs(r.x - s.r.x), Math.abs(r.y - s.r.y), Math.abs(r.z - s.r.z), Math.abs(r.w - s.r.w));
  const v = p.body.linvel();
  velErr = Math.max(velErr, Math.hypot(v.x - dir.x * speed, v.y - dir.y * speed, v.z - dir.z * speed));
}
console.log(`handoff: pose error ${posErr.toExponential(2)} m, rotation error ${rotErr.toExponential(2)}, velocity error ${velErr.toFixed(4)} m/s`);
ok(state && state.serial === 1 && state.parts === ragdoll.parts.length,
  'launch records one handoff of every ragdoll part');
ok(posErr < 1e-6, 'handoff restores the sampled actual pose with no teleport');
ok(rotErr < 1e-6, 'handoff restores the sampled actual rotation with no snap');
ok(velErr < 1e-4, 'handoff sets the flight velocity once, on every part');
ok(ragdoll.solePoint(0, outA).lengthSq() === 0 && ragdoll.handPoint(1, outB).lengthSq() === 0,
  'handoff clears cached FK sole and hand anchors');
ok(ragdoll.parts.every((p) => p.body.isDynamic() && p.body.isEnabled()),
  'every part is dynamic and enabled after handoff');
ok(ragdoll.parts.every((p) => p.colliders.every((c) => c.isEnabled())),
  'every collider is live after handoff');

// The first ticks must not leave a foot pinned to the platform contacts that
// existed during the fixed hold.
let minFootSpeed = Infinity;
let minStepMove = Infinity;
const startPelvis = { ...before[0] };
for (let i = 0; i < 6; i += 1) {
  world.step();
  for (const p of ragdoll.parts) {
    if (p.name !== 'shinL' && p.name !== 'shinR') continue;
    const v = p.body.linvel();
    minFootSpeed = Math.min(minFootSpeed, Math.hypot(v.x, v.y, v.z));
  }
  if (i === 0) {
    const t = ragdoll.bodies.get('pelvis').body.translation();
    minStepMove = Math.hypot(t.x - startPelvis.x, t.y - startPelvis.y, t.z - startPelvis.z);
  }
}
const firstStepExpected = speed * CONFIG.physics.timestep;
console.log(`release ticks: pelvis moved ${minStepMove.toFixed(4)} m on tick 1 (expected ~${firstStepExpected.toFixed(4)}), min foot speed ${minFootSpeed.toFixed(2)} m/s`);
ok(minStepMove > firstStepExpected * 0.8, 'the flyer moves on the first dynamic tick');
ok(minFootSpeed > speed * 0.75, 'platform contacts do not pin either foot after handoff');
ok(ragdoll.parts.every((p) => {
  const t = p.body.translation();
  return [t.x, t.y, t.z].every(Number.isFinite);
}), 'no part explodes after the handoff');

/* ------------------------------------------- every positive strength launches */
for (const p of [0.01, 0.05, 0.15]) {
  ok(aimSpeed(p, 1) > CONFIG.launch.minSpeed, `positive strength ${Math.round(p * 100)}% produces launch speed`);
  ok(aimSpeed(p, 1) > 0, `strength ${Math.round(p * 100)}% is not swallowed by the launch floor`);
}
ok(CONFIG.launch.minSpeed > 0, 'minimum launch speed is positive so even 1% leaves the band');

/* ------------------- the full matrix: 3 body types x 4 maps x 6 strengths */
const FLYERS = [['noah', 'noah'], ['bonehead', 'bonehead'], ['chrome-reaper', 'startup']];
const MAPS = ['downtown', 'waterpark', 'themepark', 'daily'];
const POWERS = [0.01, 0.15, 0.25, 0.50, 0.75, 1.00];
let matrix = 0;
let matrixFails = 0;
let minLaunchSpeed = Infinity;
let maxLaunchSpeed = 0;
for (const map of MAPS) {
  for (const [flyer, seqKey] of FLYERS) {
    const mw = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
    mw.timestep = CONFIG.physics.timestep;
    let seed = (map.charCodeAt(0) * 7919 + flyer.length * 131) >>> 0;
    Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const moves = CHARACTER_MOVES[seqKey] || CHARACTER_MOVES.noah;
    for (const power of POWERS) {
      const mrig = buildLauncher();
      mrig.setLoad(power, 0);
      mrig.root.updateMatrixWorld(true);
      const at = mrig.pouchPoint(new THREE.Vector3());
      const rd = createRagdoll(RAPIER, mw, CONFIG);
      rd.setMoves(moves);
      rd.holdPose(loadingPose(power, 1, moves, 0), at, 0);
      rd.solePoint(0, outA);
      rd.solePoint(1, outB);
      const drop = mrig.deckTop - Math.min(outA.y, outB.y);
      if (Math.abs(drop) > 0.002) {
        at.y += drop;
        rd.holdPose(loadingPose(power, 1, moves, 0), at, 0);
      }
      rd.handPoint(0, outA);
      rd.handPoint(1, outB);
      mrig.setHands(outA, outB);
      mrig.setFeet(outA, outB);
      mrig.clearHeld();
      const sample = rd.samplePose();
      const d = aimDirection(0, CONFIG.launch.pitchBase);
      const v = aimSpeed(power, launchScale(map));
      const s = 1.1 + power * 0.9;
      const serial = rd.releaseState() ? rd.releaseState().serial : 0;
      rd.launch(d, v, s);
      let err = 0;
      let velErr = 0;
      for (const p of rd.parts) {
        const heldPart = sample[p.name];
        const t = p.body.translation();
        const r = p.body.rotation();
        const lv = p.body.linvel();
        err = Math.max(err,
          Math.hypot(t.x - heldPart.t.x, t.y - heldPart.t.y, t.z - heldPart.t.z),
          Math.abs(r.x - heldPart.r.x), Math.abs(r.y - heldPart.r.y),
          Math.abs(r.z - heldPart.r.z), Math.abs(r.w - heldPart.r.w));
        velErr = Math.max(velErr, Math.hypot(lv.x - d.x * v, lv.y - d.y * v, lv.z - d.z * v));
      }
      minLaunchSpeed = Math.min(minLaunchSpeed, v);
      maxLaunchSpeed = Math.max(maxLaunchSpeed, v);
      const pass = v > 0 && err < 1e-6 && velErr < 1e-4 &&
        rd.releaseState().serial === serial + 1 &&
        rd.solePoint(0, outA).lengthSq() === 0 && rd.handPoint(1, outB).lengthSq() === 0 &&
        mrig.hands.every((h) => !h) && mrig.feet.every((f) => !f.userData.sole);
      matrix += 1;
      if (!pass) {
        matrixFails += 1;
        fail(`matrix ${map}/${flyer}/${Math.round(power * 100)}%: speed ${v.toFixed(2)} poseErr ${err.toExponential(1)} velErr ${velErr.toFixed(4)}`);
      }
      for (const p of rd.parts) mw.removeRigidBody(p.body);
    }
  }
}
console.log(`matrix: ${matrix} runs across 3 body types x 4 maps x 6 strengths, ${matrixFails} failures; launch speeds ${minLaunchSpeed.toFixed(2)}..${maxLaunchSpeed.toFixed(2)} m/s`);
ok(matrix === 72 && matrixFails === 0, 'every body type on every map launches cleanly at 1..100%');

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('OK: Phase 10 handoff samples the held pose once, clears holds and launches every positive pull');
