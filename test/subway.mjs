// Part 17 — the train, the line and the two tunnels.
//
// Headless check of the real subway: the line's layout, the car body against
// its collider, the way the service runs the block, the fade in and out of the
// bores, the platform clearance, the anti-trap push-out and the derail.
//
// Run with: node test/subway.mjs   (exits non-zero on a failure)
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createSubway, SUBWAY, CAR } from '../src/subway.js';

await RAPIER.init();
const H = 1 / 120;
const G = 8;

const failures = [];
const fail = (msg) => failures.push(msg);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const fmt = (v) => v.toFixed(2);

function newWorld() {
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.timestep = H;
  return world;
}

// ---- 1. layout ------------------------------------------------------------
{
  const run = SUBWAY.x1 - SUBWAY.x0;
  if (run < 85) fail(`the line only runs ${fmt(run)} m from tunnel to tunnel`);
  if (SUBWAY.bore < 6) fail(`the tunnel bore is only ${SUBWAY.bore} m deep`);
  if (SUBWAY.fade > SUBWAY.bore - 1) fail('a carriage is not hidden before the back of the bore');
  // the arch has to clear the car at its shoulder, not just on the centre line
  const shoulder = SUBWAY.springY + Math.sqrt(SUBWAY.mouthHalf ** 2 - CAR.halfW ** 2);
  if (shoulder < CAR.roof + 0.08) fail(`the arch is only ${fmt(shoulder)} m over the car shoulder (roof ${fmt(CAR.roof)})`);
  if (SUBWAY.mouthHalf < CAR.halfW + 0.6) fail('the tunnel mouth is too narrow for the car');
  const consist = SUBWAY.cars * SUBWAY.carLen + (SUBWAY.cars - 1) * SUBWAY.carGap;
  if (consist > run) fail('the consist is longer than the line');
}

// ---- 2. build -------------------------------------------------------------
const world = newWorld();
const scene = new THREE.Scene();
const subway = createSubway(RAPIER, world, scene, { onDerail: () => {} });
world.step();

if (subway.cars.length !== SUBWAY.cars) fail('the consist does not have the authored number of cars');

// the deck is a fixed body the body can land on, under the whole line
{
  let deck = 0;
  world.forEachCollider((c) => {
    const b = c.parent();
    if (!b || !b.isFixed()) return;
    const t = b.translation();
    if (near(t.y, SUBWAY.deckY + 0.21, 0.01)) deck += 1;
  });
  if (!deck) fail('the viaduct has no deck collider');
}

// ---- 3. the visible car matches its collider ------------------------------
for (const [i, car] of subway.cars.entries()) {
  const keep = car.visual.position.clone();
  car.visual.position.set(0, 0, SUBWAY.z);
  const b = new THREE.Box3().setFromObject(car.visual);
  car.visual.position.copy(keep);
  const hy = CAR.height / 2;
  const top = CAR.centreY + hy;
  const bottom = CAR.centreY - hy;
  if (!near(b.max.y, top, 0.08)) fail(`car ${i}: body top ${fmt(b.max.y)} is not the collider top ${fmt(top)}`);
  if (!near(bottom, CAR.bottom, 0.001)) fail(`car ${i}: collider floor is ${fmt(bottom)}, shell starts at ${fmt(CAR.bottom)}`);
  if (!near(b.max.z - b.min.z, CAR.halfW * 2, 0.12)) {
    fail(`car ${i}: body is ${fmt(b.max.z - b.min.z)} m wide, collider is ${fmt(CAR.halfW * 2)}`);
  }
  const len = b.max.x - b.min.x;
  if (len < CAR.len - 0.1) fail(`car ${i}: body is shorter than its class ${fmt(len)}`);
  if (Math.abs(b.min.y - SUBWAY.railTop) > 0.08) {
    // the wheels sit on the rail: nothing of the car hangs below it
    fail(`car ${i}: lowest part is at ${fmt(b.min.y)}, rail top is ${fmt(SUBWAY.railTop)}`);
  }
}

// ---- 4. a carriage never appears outside a tunnel mouth -------------------
// and never pops: its opacity may only rise while its nose is inside the west
// bore, and only fall once the whole car is inside the east one.
{
  const seen = new Map();
  let visibleMid = 0;
  let hiddenAll = 0;
  let maxSeen = -Infinity;
  let minSeen = Infinity;
  let lastX = new Map();
  let jump = 0;
  let colliderOff = 0;
  let colliderOn = 0;

  for (let i = 0; i < 5200; i += 1) {
    subway.step(H);
    world.step();
    let anyVisible = false;
    for (const [k, car] of subway.cars.entries()) {
      const x = car.visual.position.x;
      const front = x + CAR.halfLen;
      const rear = x - CAR.halfLen;
      const op = car.opacity;
      if (op > 0.5) {
        anyVisible = true;
        maxSeen = Math.max(maxSeen, x);
        minSeen = Math.min(minSeen, x);
        if (x > SUBWAY.x0 - CAR.halfLen && x < SUBWAY.x1 + CAR.halfLen) visibleMid += 1;
        if (!car.col.isEnabled()) colliderOff += 1;
        const prev = lastX.get(k);
        if (prev != null && Math.abs(x - prev) > 0.35) jump = Math.max(jump, Math.abs(x - prev));
        lastX.set(k, x);
      } else {
        lastX.delete(k);
        if (car.col.isEnabled()) colliderOn += 1;
      }
      const was = seen.get(k) || 0;
      if (op > 0.02 && was <= 0.02) {
        // the first moment this car is visible: it must be at the west mouth
        if (front > SUBWAY.x0 + 0.001) fail(`car ${k} popped into view at x ${fmt(x)}`);
        if (front < SUBWAY.x0 - SUBWAY.fade - 0.6) fail(`car ${k} appeared ${fmt(SUBWAY.x0 - front)} m inside the bore`);
      }
      seen.set(k, op);
    }
    if (!anyVisible) hiddenAll += 1;
    if (i === 900) {
      // mid-run the service has to be out on the viaduct
      if (!subway.cars.some((c) => c.opacity > 0.9)) fail('the service is not running on the viaduct');
    }
  }
  if (!visibleMid) fail('the service never ran past the station');
  if (!hiddenAll) fail('the service never left the line into the tunnels');
  if (colliderOff) fail(`${colliderOff} substeps had a visible car with no collider`);
  if (colliderOn) fail(`${colliderOn} substeps had an invisible car with a collider`);
  if (jump > 0.35) fail(`a visible car jumped ${fmt(jump)} m in one step`);
  if (maxSeen > SUBWAY.x1 + SUBWAY.fade + CAR.halfLen) fail(`a visible car reached ${fmt(maxSeen)}, deep past the east mouth`);
  if (minSeen < SUBWAY.x0 - SUBWAY.fade - CAR.halfLen) fail(`a visible car reached ${fmt(minSeen)}, deep past the west mouth`);
}

// ---- 5. the train and its bodies move as one -----------------------------
{
  let worst = 0;
  for (let i = 0; i < 240; i += 1) {
    subway.step(H);
    world.step();
    for (const car of subway.cars) {
      const t = car.body.translation();
      worst = Math.max(worst, Math.abs(t.x - car.visual.position.x), Math.abs(t.z - SUBWAY.z));
    }
  }
  if (worst > 0.02) fail(`the collision body trails the visible car by ${fmt(worst)} m`);
}

// ---- 6. platform clearance ----------------------------------------------
{
  const pz = SUBWAY.z + SUBWAY.street * (CAR.halfW + SUBWAY.platformW / 2 + 0.06);
  const edge = pz + SUBWAY.street * (SUBWAY.platformW / 2);
  const carEdge = SUBWAY.z - CAR.halfW;
  if (carEdge <= edge) fail('the car body overhangs the platform');
}

// ---- 7. a limb inside a car is pushed out, never trapped -----------------
{
  const w2 = newWorld();
  const s2 = createSubway(RAPIER, w2, new THREE.Scene(), {});
  // put the service in the street, then put a heavy ball inside the middle car
  const car = s2.cars[1];
  car.setOpacity(1);
  car.opacity = 1;
  car.x = 40;
  car.visual.position.set(40, 0, SUBWAY.z);
  car.body.setTranslation({ x: 40, y: CAR.centreY, z: SUBWAY.z }, true);
  const body = w2.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(40, CAR.centreY, SUBWAY.z + 0.6)
  );
  w2.createCollider(RAPIER.ColliderDesc.ball(0.3).setDensity(20), body);
  const fake = { parts: [{ body }] };
  s2.checkImpact(fake);
  const p = body.translation();
  if (Math.abs(p.z - SUBWAY.z) < CAR.halfW + 0.2) {
    fail(`a body left inside the car at z ${fmt(p.z)} (car half width ${CAR.halfW})`);
  }
}

// ---- 8. a body on the rails is shoved, not passed through ----------------
{
  const w4 = newWorld();
  const s4 = createSubway(RAPIER, w4, new THREE.Scene(), {});
  const car = s4.cars[0];
  car.setOpacity(1);
  car.opacity = 1;
  car.x = 30;
  car.visual.position.set(30, 0, SUBWAY.z);
  car.body.setTranslation({ x: 30, y: CAR.centreY, z: SUBWAY.z }, true);
  car.col.setEnabled(true);
  // a heavy ball sitting on the rails just ahead of the leading car
  const ball = w4.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(44, CAR.bottom + 1.2, SUBWAY.z)
  );
  w4.createCollider(RAPIER.ColliderDesc.ball(0.33).setDensity(40), ball);
  // held at body height, the way a flier arriving at the side of the train is
  ball.setGravityScale(0, true);
  const x0b = ball.translation().x;
  // drive the car into it for a second of real steps
  for (let i = 0; i < 120; i += 1) {
    car.x += SUBWAY.speed * H;
    car.visual.position.x = car.x;
    car.body.setNextKinematicTranslation({ x: car.x, y: CAR.centreY, z: SUBWAY.z });
    w4.step();
  }
  const p = ball.translation();
  const moved = Math.abs(p.x - x0b);
  if (moved < 1.0) fail(`the body in the train's path barely moved (${fmt(moved)} m)`);
  if (Math.abs(p.x - car.x) < CAR.halfLen && Math.abs(p.z - SUBWAY.z) < CAR.halfW - 0.1) {
    fail('the body ended up inside the moving car');
  }
}

// ---- 9. derail ----------------------------------------------------------
{
  const w3 = newWorld();
  const s3 = createSubway(RAPIER, w3, new THREE.Scene(), {});
  const car = s3.cars[1];
  car.setOpacity(1);
  car.opacity = 1;
  car.x = 30;
  car.visual.position.set(30, 0, SUBWAY.z);
  car.body.setTranslation({ x: 30, y: CAR.centreY, z: SUBWAY.z }, true);
  const body = w3.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(30.5, CAR.centreY, SUBWAY.z + 2.0)
  );
  w3.createCollider(RAPIER.ColliderDesc.ball(0.3), body);
  body.setLinvel({ x: 18, y: 0, z: -14 }, true);
  const hit = s3.checkImpact({ parts: [{ body }] });
  if (!hit || !s3.derailed) fail('a hard hit did not take the train off the rails');
  // a hit this hard also takes the struck carriage apart: its body is parked
  // out of the world and its pieces become the physics. Every carriage still
  // on the rails has to be a live body.
  if (!s3.cars.some((c) => c.wrecked)) fail('a 22 m/s hit did not break the struck carriage apart');
  if (!s3.pieces) fail('the struck carriage left no pieces');
  if (!s3.cars.filter((c) => !c.wrecked).every((c) => c.body.isDynamic())) {
    fail('the derailed cars are not dynamic');
  }
  // and a reset puts the service back in one piece
  s3.reset();
  if (s3.derailed) fail('reset left the train derailed');
  if (!s3.cars.every((c) => c.body.isKinematic())) fail('reset did not put the cars back on the rails');
}

// ---- report -------------------------------------------------------------
if (failures.length) {
  console.log(`\nFAIL — ${failures.length} problem${failures.length === 1 ? '' : 's'}`);
  for (const f of failures.slice(0, 20)) console.log(`  ${f}`);
  process.exit(1);
}
console.log(`train: ${SUBWAY.cars} cars, ${fmt(SUBWAY.cars * CAR.len + (SUBWAY.cars - 1) * SUBWAY.carGap)} m consist`);
console.log(`line:  ${fmt(SUBWAY.x1 - SUBWAY.x0)} m between tunnel mouths, ${SUBWAY.bore} m bore each end`);
console.log('PASS — one believable service, two tunnels, colliders in step with the visible cars.');
