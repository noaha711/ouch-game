// The Ouch lunge has to work in water. Floating used to cut the body loose from
// the ground, so the swipe was read as flight steering and the mechanic went
// dead the moment you got wet. These checks pin both halves of the fix: water
// counts as something to push off, and a kick actually carries a swimmer.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel } from '../src/park.js';

await RAPIER.init();
const g = Math.abs(CONFIG.physics.gravity);
const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createParkLevel(RAPIER, world, { crowdDensity: 1, waterDetail: 1 });
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const dt = CONFIG.physics.timestep;

let failures = 0;
const ok = (cond, msg) => {
  if (cond) console.log('  ok:', msg);
  else { failures += 1; console.log('  FAIL:', msg); }
};

let sim = 0;
const paddle = { x: 0, z: 0 };
const step = (seconds, steer = paddle) => {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i += 1) {
    world.step();
    sim += dt;
    level.playerWater(dt, ragdoll, sim, steer);
    level.tickFx(dt);
  }
};

const pool = (id) => level.pools.find((p) => p.id === id);
const posOf = () => ragdoll.pelvisPos();
const settle = (spot) => {
  ragdoll.place({ x: spot.x, y: spot.surface + 0.35, z: spot.z }, 0);
  step(1.4);
  return posOf();
};

const inside = (id) => {
  const p = pool(id);
  return { x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2, surface: p.surface };
};

// a spot in the lazy river: the channel is a loop, so find the deck-free middle
function riverSpot() {
  for (let x = 70; x <= 120; x += 3) {
    for (let z = -60; z <= -44; z += 3) {
      const at = level.riverAt(x, z);
      if (at && at.inside) return { x, z, surface: level.inWater({ x, y: -0.3, z })?.surface ?? -0.3 };
    }
  }
  return null;
}

const spots = [
  ['wave pool', { ...inside('wave'), channel: false }],
  ['main pool', { ...inside('main'), channel: false }],
  ['lazy river', { ...(riverSpot() || {}), channel: true }],
].filter(([, s]) => !!s && s.surface !== undefined);

ok(spots.length === 3, `found water to test in: ${spots.map(([n]) => n).join(', ')}`);

for (const [name, spot] of spots) {
  const p0 = settle(spot);
  const wet = level.inWater(p0);
  ok(!!wet, `${name}: the body is floating (pool ${wet ? wet.id : 'none'})`);
  // the new gate: water is the surface, so a lunge is allowed here whatever the
  // distance to the pool floor happens to be
  ok(!!level.inWater(posOf()), `${name}: water counts as support for a lunge`);

  // a kick carries the swimmer
  const a = posOf();
  level.swimKick(1, 0, 1.5);
  step(1.0);
  const b = posOf();
  const travel = b.x - a.x;
  ok(travel > 1.5, `${name}: one kick carries the body ${travel.toFixed(2)} m`);
  ok(Math.abs(b.z - a.z) < 1.2, `${name}: it goes where the kick points (${Math.abs(b.z - a.z).toFixed(2)} m sideways)`);

  // a body that only floats mostly stays put (the river carries you, so there the
  // current is the point and a kick has to beat it, not replace it)
  const c = settle(spot);
  step(1.0);
  const d = posOf();
  const drift = Math.hypot(d.x - c.x, d.z - c.z);
  if (spot.channel) {
    ok(drift > 0.3, `${name}: the current carries a floating body (${drift.toFixed(2)} m)`);
  } else {
    ok(drift < 0.6, `${name}: floating without a kick drifts only ${drift.toFixed(2)} m`);
  }
}

// the free paddle stroke still works and costs nothing: it is a drag, not a flick
{
  // measured in still water: in the wave pool the machine's own swell is pushing
  // at the body, and whether the stroke nets ground that second depends on what
  // phase the swell is in, which is not what this check is about
  const still = spots.find(([name]) => name === 'main pool') || spots[0];
  const p0 = settle(still[1]);
  step(1.0, { x: 0.8, z: 0 });
  const p1 = posOf();
  const travel = p1.x - p0.x;
  ok(travel > 0.25, `the free paddle still swims the body forward (${travel.toFixed(2)} m)`);
}

// a kick is a burst, not a new engine: once it is spent the water takes over
{
  const p0 = settle(spots[0][1]);
  level.swimKick(1, 0, 1.5);
  step(CONFIG.ouch.waterKickTime + 0.1);
  const mid = posOf();
  step(1.2);
  const end = posOf();
  const coasted = Math.hypot(end.x - mid.x, end.z - mid.z);
  ok(coasted < 1.2, `after the stroke the body settles (${coasted.toFixed(2)} m of coast)`);
}

if (failures) {
  console.log(`FAILED: ${failures} check(s)`);
  process.exit(1);
}
console.log('the water lunge works');
