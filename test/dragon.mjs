// Section 19 — the theme park's green dragon.
//
// Headless. The dragon is drawn, not simulated, so this checks the numbers the
// player ends up watching: the track is closed and inside the fence, the flight
// never jumps, the wings beat, the fire starts and stops, a hit knocks it out of
// the sky and it climbs back, and nothing in it is a physics body.
//
// Run with: node test/dragon.mjs   (exits non-zero on a failure)
import * as THREE from 'three';
import { createDragon, DRAGON, DRAGON_PATH } from '../src/dragon.js';

let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.log('  FAIL:', msg);
};
const ok = (cond, msg) => {
  if (cond) console.log('  ok:', msg);
  else fail(msg);
};

const HUB = { x: 80, z: 0 };
const FENCE = 114;
const DT = 1 / 60;

const scene = new THREE.Scene();
const calls = [];
const audio = {
  dragonAt: (at, kind) => calls.push(kind),
  dragonBed: () => ({ move() {}, stop() {} }),
};
const dragon = createDragon(scene, { audio, points: 6000 });
const root = dragon.root;

// 1. The track: closed, inside the fence, high enough to clear the rides
// --------------------------------------------------------------------
console.log('\n=== the track');
let inside = true;
let low = Infinity;
let high = -Infinity;
for (const p of DRAGON_PATH) {
  const r = Math.hypot(p.x - HUB.x, p.z - HUB.z);
  if (r > FENCE - 6) inside = false;
  low = Math.min(low, p.y);
  high = Math.max(high, p.y);
}
console.log(`  ${DRAGON_PATH.length} waypoints, ${dragon.length.toFixed(0)} m round, heights ${low} to ${high} m`);
ok(inside, 'every waypoint is inside the fence');
ok(low >= 26, 'the track clears the rides at its lowest point');
ok(high <= 50, 'and stays under the sky at its highest');
ok(dragon.length > 500, 'one lap is a real flight round the whole park');

// 2. Flying: no jumps, no sinking, no leaving the park
// --------------------------------------------------------------------
console.log('\n=== the flight');
let maxStep = 0;
let maxStepAt = -1;
let minY = Infinity;
let maxY = -Infinity;
let maxOut = 0;
let finite = true;
let prev = root.position.clone();
for (let i = 0; i < 60 * 60; i += 1) {
  dragon.update(DT);
  const p = root.position;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) finite = false;
  const step = p.distanceTo(prev);
  if (step > maxStep) {
    maxStep = step;
    maxStepAt = i;
  }
  minY = Math.min(minY, p.y);
  maxY = Math.max(maxY, p.y);
  maxOut = Math.max(maxOut, Math.hypot(p.x - HUB.x, p.z - HUB.z));
  prev.copy(p);
}
if (maxStep > 1.2) console.log(`  largest step at frame ${maxStepAt}: ${maxStep.toFixed(2)} m`);
console.log(`  one minute: step ${maxStep.toFixed(2)} m, height ${minY.toFixed(1)} to ${maxY.toFixed(1)} m, ${maxOut.toFixed(0)} m from the hub`);
ok(finite, 'the flight never produces a bad number');
ok(maxStep < 1.2, 'it never teleports: the largest frame step is under 1.2 m');
ok(minY > 20 && maxY < 55, 'it stays at a believable height');
ok(maxOut < FENCE + 8, 'it stays over the park');

// 3. The body moves: wings beat, tail sways, the head leads
// --------------------------------------------------------------------
console.log('\n=== the animation');
let wingMin = Infinity;
let wingMax = -Infinity;
let tailMin = Infinity;
let tailMax = -Infinity;
for (let i = 0; i < 60 * 6; i += 1) {
  dragon.update(DT);
  const w = dragon.wings[0].shoulder.rotation.z;
  wingMin = Math.min(wingMin, w);
  wingMax = Math.max(wingMax, w);
  const t = dragon.tail[7].rotation.y;
  tailMin = Math.min(tailMin, t);
  tailMax = Math.max(tailMax, t);
}
console.log(`  wing ${wingMin.toFixed(2)} to ${wingMax.toFixed(2)} rad, tail ${tailMin.toFixed(2)} to ${tailMax.toFixed(2)}`);
ok(wingMax - wingMin > 0.5, 'the wings beat through a full stroke');
ok(tailMax - tailMin > 0.02, 'the tail sways as it flies');

// 4. Fire: it starts on its own clock, burns, and stops
// --------------------------------------------------------------------
console.log('\n=== the fire');
let waited = 0;
while (dragon.state.breath <= 0 && waited < 25) {
  dragon.update(DT);
  waited += DT;
}
console.log(`  first breath after ${waited.toFixed(1)} s`);
ok(waited < 25, 'the dragon breathes fire on its own');
ok(dragon.flame.visible, 'the flame is drawn while it breathes');
ok(dragon.fireLight.visible && dragon.fireLight.intensity > 0, 'the flame lights the air around it');
// half a second of breathing, so the cone has filled out
for (let i = 0; i < 30; i += 1) dragon.update(DT);
const flamePos = dragon.flame.geometry.getAttribute('position');
let live = 0;
let far = 0;
for (let i = 0; i < flamePos.count; i += 1) {
  if (flamePos.getY(i) < -900) continue;
  live += 1;
  far = Math.max(far, Math.hypot(flamePos.getX(i) - root.position.x, flamePos.getZ(i) - root.position.z));
}
console.log(`  ${live} flame particles, reaching ${far.toFixed(1)} m from the body`);
ok(live > 10, 'the breath throws a real cone of particles');
ok(far > 2, 'the flame reaches out in front of the mouth');
for (let i = 0; i < 60 * 3; i += 1) dragon.update(DT);
ok(dragon.state.breath <= 0, 'the breath ends');
ok(!dragon.fireLight.visible || dragon.fireLight.intensity === 0, 'the light goes out with the flame');
ok(calls.includes('fire'), 'the breath has its own sound');

// 5. A hit: out of the sky, then back on the track
// --------------------------------------------------------------------
console.log('\n=== the hit');
const before = root.position.y;
ok(dragon.hit(12, 2, 0), 'a hit is accepted while it is flying');
ok(dragon.state.state === 'hit', 'the flight is interrupted');
ok(calls.includes('hit'), 'the hit has its own sound');
for (let i = 0; i < 60; i += 1) dragon.update(DT);
console.log(`  after one second: ${root.position.y.toFixed(1)} m (was ${before.toFixed(1)})`);
ok(root.position.y < before, 'it falls toward the ground');
let lowest = Infinity;
let recovered = false;
let recoverStep = 0;
let last = root.position.clone();
for (let i = 0; i < 60 * 12; i += 1) {
  dragon.update(DT);
  lowest = Math.min(lowest, root.position.y);
  if (dragon.state.state === 'recover') {
    recoverStep = Math.max(recoverStep, root.position.distanceTo(last));
  }
  last.copy(root.position);
  if (dragon.state.state === 'fly' && i > 60 * 4) {
    recovered = true;
    break;
  }
}
console.log(`  lowest point ${lowest.toFixed(1)} m, then back to ${root.position.y.toFixed(1)} m`);
ok(lowest < 8, 'it reaches the ground');
ok(recovered, 'it climbs back to its track on its own');
ok(root.position.y > 20, 'and it is flying again, not stuck on the lawn');
ok(recoverStep < 2.5, 'the climb back is a flight, not a teleport');
ok(!dragon.state.state.includes('stuck'), 'it is never left stuck');

// 6. Reset puts it back on the track, and nothing here is physics
// --------------------------------------------------------------------
console.log('\n=== the reset and the world');
dragon.hit(20, 0, 0);
for (let i = 0; i < 30; i += 1) dragon.update(DT);
dragon.reset();
ok(dragon.state.state === 'fly', 'a reset puts it straight back in flight');
ok(root.position.y > 20, 'and back at altitude');
let bodies = 0;
root.traverse((o) => {
  if (o.rigidBody || o.body || o.collider) bodies += 1;
});
ok(bodies === 0, 'the dragon carries no body and no collider');
ok(scene.children.includes(root), 'it is in the scene');
ok(dragon.flame.parent === scene && dragon.fireLight.parent === scene, 'the flame and its light are in the scene too');

if (failures) {
  console.log(`\nFAIL — ${failures} problem${failures === 1 ? '' : 's'}`);
  process.exit(1);
}
console.log('\nPASS — the dragon flies the park, breathes fire, and comes back from a hit.');
