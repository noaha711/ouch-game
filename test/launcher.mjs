// Phase 9: the launcher is a human-scale slingshot. The carriage slides the
// whole visible draw on straight rails, the yoke turns with aim without leaving
// the rails, the straps are flat and sized in metres, and the flyer is posed
// from the same normalised pull with soles planted on the carriage.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { buildLauncher, LAUNCHER, loadingPose, RIG_SCALE } from '../src/launcher.js';
import { createRagdoll } from '../src/ragdoll.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ------------------------------------------------------------------- the rig */

const rig = buildLauncher();
let meshes = 0;
rig.root.traverse((o) => { if (o.isMesh) meshes += 1; });
console.log(`launcher: ${meshes} meshes after merge, ${rig.height.toFixed(2)} m tall, ${rig.draw.toFixed(2)} m draw`);
ok(meshes > 8 && meshes < 60, 'the rig merges down to a phone-sized draw list');
ok(RIG_SCALE === 1, 'the frame is authored at the flyer\'s own world scale');
ok(rig.height > 3.0 && rig.height < 3.6, 'the full-size rig has human-scale height');
ok(rig.draw >= 1.0 && rig.draw <= 1.2, 'visible full draw is about 1.0-1.2 m');
ok(rig.strap.width >= 0.06 && rig.strap.width <= 0.09, 'flat elastic is 6-9 cm wide');
ok(rig.strap.thick >= 0.015 && rig.strap.thick <= 0.025, 'flat elastic is 1.5-2.5 cm thick');
ok(rig.wheels.length === 4, 'the carriage runs on four wheels');
ok(rig.grips.length === 2 && rig.feet.length === 2, 'two grips and two foot supports are fitted');

const out = { a: new THREE.Vector3(), b: new THREE.Vector3() };
const bandLength = () => {
  const a = rig.tipPoint(0, out.a);
  const b = rig.pouchEar(0, out.b);
  return a.distanceTo(b);
};

// rest: carriage centred on the rails, elastic at rest length
rig.setLoad(0);
ok(near(rig.sled.position.x, 0, 1e-6), 'the carriage sits at its rest stop when unloaded');
ok(near(rig.sled.position.z, 0, 1e-9), 'the carriage is centred on the rails');
const restLen = bandLength();

// full pull: carriage runs back the whole visible draw, elastic stretches
rig.setLoad(1);
ok(near(rig.sled.position.x, -LAUNCHER.travel, 1e-6), 'a full pull runs the carriage back the whole way');
ok(near(-rig.sled.position.x, rig.draw, 1e-6), 'the carriage travels the full visible draw');
const tautLen = bandLength();
console.log(`elastic: ${restLen.toFixed(2)} m at rest, ${tautLen.toFixed(2)} m at full pull`);
ok(tautLen > restLen * 1.5, 'the flat elastic stretches clearly when the carriage runs back');

// aim: the yoke turns, the carriage stays dead centre on its straight rails
for (const yaw of [-0.8, 0.8]) {
  rig.setLoad(1, yaw);
  ok(near(rig.yoke.rotation.y, -yaw, 1e-6), 'aim turns the yoke around the launch point');
  ok(near(rig.sled.position.z, 0, 1e-9), 'the carriage stays centred on the rails at full yaw');
  const ear = rig.pouchEar(0, new THREE.Vector3());
  const tip = rig.tipPoint(0, new THREE.Vector3());
  ok(near(tip.distanceTo(ear), tautLen, 1e-4), 'the band keeps its stretched length at full yaw');
}
rig.setLoad(-0.2);
ok(rig.sled.position.x > 0.1, 'on release the carriage snaps forward past rest into its front stop');
rig.setLoad(0);

/* ------------------------------------------------------------ the flyer's half */

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = CONFIG.physics.timestep;
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const at = (n) => ragdoll.bodies.get(n).body.translation();
const handA = new THREE.Vector3();
const handB = new THREE.Vector3();
const soleA = new THREE.Vector3();
const soleB = new THREE.Vector3();

function poseAt(load, yaw = 0, entry = 1) {
  rig.setLoad(load, yaw);
  const pos = rig.pouchPoint(new THREE.Vector3());
  ragdoll.holdPose(loadingPose(load, entry, null, yaw), pos, 0);
  ragdoll.solePoint(0, soleA);
  ragdoll.solePoint(1, soleB);
  const drop = rig.deckTop - Math.min(soleA.y, soleB.y);
  if (Math.abs(drop) > 1e-4) {
    pos.y += drop;
    ragdoll.holdPose(loadingPose(load, entry, null, yaw), pos, 0);
    ragdoll.solePoint(0, soleA);
    ragdoll.solePoint(1, soleB);
  }
  ragdoll.handPoint(0, handA);
  ragdoll.handPoint(1, handB);
  rig.setHands(handA, handB);
  rig.setFeet(soleA, soleB);
  rig.root.updateMatrixWorld(true);
  return {
    pelvis: { ...at('pelvis') },
    head: { ...at('head') },
    handA: handA.clone(),
    handB: handB.clone(),
    soleA: soleA.clone(),
    soleB: soleB.clone(),
    gripErr: [
      rig.gripPoint(0, new THREE.Vector3()).distanceTo(handA),
      rig.gripPoint(1, new THREE.Vector3()).distanceTo(handB),
    ],
  };
}

const rest = poseAt(0);
const low = poseAt(0.15);
const mid = poseAt(0.5);
const full = poseAt(1);

console.log(`soles rest ${rest.soleA.y.toFixed(3)}/${rest.soleB.y.toFixed(3)}, deck ${rig.deckTop.toFixed(3)}`);
ok(near(rest.soleA.y, rig.deckTop, 0.005) && near(rest.soleB.y, rig.deckTop, 0.005),
  'both actual shoe soles are planted on the carriage at rest');
ok(near(low.soleA.y, rig.deckTop, 0.005) && near(low.soleB.y, rig.deckTop, 0.005),
  'both soles stay planted at low power');
ok(near(full.soleA.y, rig.deckTop, 0.005) && near(full.soleB.y, rig.deckTop, 0.005),
  'both soles stay planted at full draw');
ok(near(rest.soleA.y, rest.soleB.y, 0.002) && near(full.soleA.y, full.soleB.y, 0.002),
  'the shoe soles sit flat, not on one toe');

// a full pull carries him back with the carriage, not just the rig
const carry = Math.hypot(full.pelvis.x - rest.pelvis.x, full.pelvis.z - rest.pelvis.z);
console.log(`carriage carry: ${carry.toFixed(2)} m, pelvis rest y ${rest.pelvis.y.toFixed(2)}, low ${low.pelvis.y.toFixed(2)}, full ${full.pelvis.y.toFixed(2)}`);
ok(near(carry, LAUNCHER.travel, 0.05), 'a full pull carries the whole flyer back with the carriage');
ok(Math.hypot(full.handA.x - rest.handA.x, full.handA.z - rest.handA.z) > 0.9,
  'the pull drags his hands with the carriage');

// compression at low power: hips sink lower than the taller mid/full stance
ok(low.pelvis.y < mid.pelvis.y - 0.02 && low.pelvis.y < full.pelvis.y - 0.015,
  'low power compresses him into a lower, bent-knee stance');
ok(low.head.y < mid.head.y, 'the compressed low-power pose reads lower');

// full draw strain: torso leans back while low power coils forward
ok((full.head.x - full.pelvis.x) < (low.head.x - low.pelvis.x) - 0.06,
  'full draw leans the upper body back into the pad');
ok(low.head.x - low.pelvis.x > 0, 'low power coils the chest forward over the knees');

// hands fit the grips; supports fit the soles
ok(full.gripErr[0] < 0.01 && full.gripErr[1] < 0.01,
  'both hand grips are fitted to the flyer\'s hands at full draw');
ok(low.gripErr[0] < 0.01 && low.gripErr[1] < 0.01,
  'both hand grips stay fitted at low power');
ok(Math.abs(full.handA.z - full.handB.z) > 1.0, 'his hands are spread on the carriage grips');
ok(full.handA.y < full.head.y && full.handA.y > rig.deckTop + 0.2,
  'his hands are up on the grips, below his head');
poseAt(1);
const footAt = (i) => rig.feet[i].getWorldPosition(new THREE.Vector3());
ok(footAt(0).distanceTo(new THREE.Vector3(full.soleA.x, rig.deckTop, full.soleA.z)) < 0.05
  && footAt(1).distanceTo(new THREE.Vector3(full.soleB.x, rig.deckTop, full.soleB.z)) < 0.05,
  'the toe/heel supports are fitted under his actual soles');

// aim left and right: fallback to a yawed pose proves the carriage stays centred
for (const yaw of [-0.8, 0.8]) {
  const y = poseAt(1, yaw);
  const fx = Math.cos(yaw);
  const fz = Math.sin(yaw);
  ok(near(rig.sled.position.z, 0, 1e-9), `carriage stays centred on the rails at yaw ${yaw}`);
  ok(near(y.soleA.y, rig.deckTop, 0.006) && near(y.soleB.y, rig.deckTop, 0.006),
    `soles stay planted at yaw ${yaw}`);
  ok(y.gripErr[0] < 0.01 && y.gripErr[1] < 0.01,
    `grips stay fitted at yaw ${yaw}`);
  const fullLean = (y.head.x - y.pelvis.x) * fx + (y.head.z - y.pelvis.z) * fz;
  ok(fullLean < 0, `the full-draw lean follows the rails at yaw ${yaw}`);
  // face normal of the straps agrees with the aim direction
  const n = rig.faceNormal(new THREE.Vector3());
  ok(near(n.x, fx, 1e-5) && near(n.z, fz, 1e-5), `the flat strap faces down the aim line at yaw ${yaw}`);
}
rig.setLoad(0, 0);

// a pose is only useful if the solver can take it over: launch it and make sure
// nothing explodes, and that the body actually leaves the rig.
poseAt(1, 0);
const beforeLaunch = ragdoll.parts.map((p) => ({ ...p.body.translation() }));
const dir = { x: 0.86, y: 0.45, z: 0.1 };
const dl = Math.hypot(dir.x, dir.y, dir.z);
const speed = 24;
ragdoll.launch(dir, speed, 0);
let moved = 0;
let velErr = 0;
ragdoll.parts.forEach((p, i) => {
  const v = p.body.linvel();
  velErr = Math.max(velErr, Math.hypot(v.x - (dir.x / dl) * speed, v.y - (dir.y / dl) * speed, v.z - (dir.z / dl) * speed));
  const t = p.body.translation();
  moved = Math.max(moved, Math.hypot(t.x - beforeLaunch[i].x, t.y - beforeLaunch[i].y, t.z - beforeLaunch[i].z));
});
console.log(`release: every body within ${velErr.toFixed(3)} m/s of the shot, positions shifted ${moved.toFixed(4)} m`);
ok(velErr < 0.02, 'every body leaves with the calculated launch velocity');
ok(moved < 1e-4, 'the release does not teleport the body');
let minY = Infinity;
let maxSpeed = 0;
let nan = false;
for (let i = 0; i < 240; i += 1) {
  world.step();
  for (const p of ragdoll.parts) {
    const t = p.body.translation();
    const v = p.body.linvel();
    if (![t.x, t.y, t.z].every(Number.isFinite)) nan = true;
    minY = Math.min(minY, t.y);
    maxSpeed = Math.max(maxSpeed, Math.hypot(v.x, v.y, v.z));
  }
}
console.log(`released from the carriage: max speed ${maxSpeed.toFixed(1)} m/s, lowest body ${minY.toFixed(2)} m`);
ok(!nan, 'the release never produces a broken body');
ok(maxSpeed < 60, 'the release does not fling a limb at an impossible speed');
ok(maxSpeed > 10, 'the release actually throws the body');
ok(at('pelvis').x > CONFIG.launch.origin.x + 8, 'the body leaves the launcher down the street');

if (failures === 0) console.log('OK: the full-size slingshot loads, stretches, releases and holds a valid pose');
else { console.log(`\n${failures} failure(s)`); process.exitCode = 1; }
