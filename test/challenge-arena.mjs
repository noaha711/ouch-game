// The challenge furniture in a real world: the pins stand up on their own, the
// targets and barrels do not fall over while nobody is looking, the bumpers are
// solid and the props land where the level can see them.
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';
import { createParkLevel } from '../src/park.js';
import { createThemeParkLevel } from '../src/themepark.js';
import {
  CHALLENGES, challengeById, arenaSpecs, countKnocked, knockedOut,
} from '../src/challenges.js';
import { spawnChallengeArena } from '../src/challengeArena.js';

await RAPIER.init();
const g = Math.abs(CONFIG.physics.gravity);

let pass = 0;
let fail = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (e) {
    fail += 1;
    console.error(`FAIL ${name}: ${e.message}`);
  }
}

function world() {
  const w = new RAPIER.World({ x: 0, y: -g, z: 0 });
  w.timestep = CONFIG.physics.timestep;
  return w;
}

const streetWorld = world();
const street = createLevel(RAPIER, streetWorld, {});
const parkWorld = world();
const park = createParkLevel(RAPIER, parkWorld, { crowdDensity: 0.4, waterDetail: 0.3 });
const themeWorld = world();
const theme = createThemeParkLevel(RAPIER, themeWorld);

const HANDLES = new Map();
function spawn(def, level, w) {
  return spawnChallengeArena({
    RAPIER,
    world: w,
    level,
    def,
    visuals: false,
    register: (handle, prop) => HANDLES.set(handle, prop),
  });
}

function step(w, seconds) {
  const n = Math.round(seconds / w.timestep);
  for (let i = 0; i < n; i += 1) w.step();
}

/**
 * One challenge alone in its own copy of its level, the way the game actually
 * runs it. The shared worlds below spawn every challenge at once for the
 * structural checks; several arenas share the same patch of street (bowling
 * pins and the Explosive Frenzy core barrel both sit at x 30, z 0), so they
 * may not share one physics world while stepping.
 */
function isolatedArena(def) {
  const w = world();
  let level;
  if (def.level === 'downtown') level = createLevel(RAPIER, w, {});
  else if (def.level === 'waterpark') level = createParkLevel(RAPIER, w, { crowdDensity: 0.4, waterDetail: 0.3 });
  else level = createThemeParkLevel(RAPIER, w);
  return { world: w, level, arena: spawn(def, level, w) };
}

const bowlSolo = isolatedArena(challengeById('human-bowling'));

/* ------------------------------------------------------------ each layout */

// each challenge is built into the level it actually plays on
const LEVEL_OF = { downtown: [street, streetWorld], waterpark: [park, parkWorld], themepark: [theme, themeWorld] };
const levelFor = (def) => LEVEL_OF[def.level][0];
const worldFor = (def) => LEVEL_OF[def.level][1];

const arenas = new Map();
for (const def of CHALLENGES) {
  arenas.set(def.id, spawn(def, levelFor(def), worldFor(def)));
}

check('every arena is built into the level it plays on', () => {
  for (const def of CHALLENGES) {
    const arena = arenas.get(def.id);
    const level = levelFor(def);
    assert.equal(arena.props.length, arenaSpecs(def).length, `${def.id} props`);
    for (const p of arena.props) {
      assert.ok(level.props.includes(p), `${def.id} prop is in the level`);
      assert.ok(p.body && p.colliders.length >= 1, `${def.id} prop has a body`);
      for (const c of p.colliders) assert.ok(HANDLES.get(c.handle) === p, `${def.id} collider is registered`);
    }
    if (def.kind === 'ring') {
      assert.ok(arena.ring, `${def.id} has a ring`);
      assert.equal(arena.ringMesh, null, 'no mesh without a scene');
    }
  }
});

check('props sleep upright, not knocked over', () => {
  for (const def of CHALLENGES) {
    if (arenaSpecs(def).length === 0) continue;
    const solo = def.id === 'human-bowling' ? bowlSolo : isolatedArena(def);
    step(solo.world, 2.5);
    assert.equal(countKnocked(solo.arena.props), 0, `${def.id} should stand quietly`);
  }
});

function assertPinsUpright(pins, t) {
  assert.equal(countKnocked(pins), 0, `pins should stand at ${t}s`);
  for (const p of pins) {
    const r = p.body.rotation();
    const tr = p.body.translation();
    const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
    assert.ok(upY > 0.99, `${p.id} is upright at ${t}s (up ${upY.toFixed(3)})`);
    assert.ok(Math.abs(tr.y - p.home.pos.y) < 0.05, `${p.id} has not sunk at ${t}s (y ${tr.y.toFixed(2)})`);
    assert.ok(Math.abs(tr.x - p.home.pos.x) < 0.08 && Math.abs(tr.z - p.home.pos.z) < 0.08,
      `${p.id} has not wandered at ${t}s (${tr.x.toFixed(2)}, ${tr.z.toFixed(2)})`);
  }
}

check('human bowling pins stand still at 2.5, 5 and 10 seconds', () => {
  const pins = bowlSolo.arena.props;
  assert.equal(pins.length, 10, 'ten pins in the rack');
  let at = 2.5; // the previous check already stepped the solo arena 2.5 s
  for (const t of [2.5, 5, 10]) {
    step(bowlSolo.world, t - at);
    at = t;
    assertPinsUpright(pins, t);
  }
});

check('every prop is standing on solid ground, not inside it', () => {
  for (const def of CHALLENGES) {
    for (const p of arenas.get(def.id).props) {
      const t = p.body.translation();
      assert.ok(t.y > p.home.pos.y - 0.3, `${def.id} ${p.id} has not sunk (y ${t.y.toFixed(2)})`);
    }
  }
});

check('a pin knocked by a body counts, and only once', () => {
  const pins = arenas.get('human-bowling').props;
  const pin = pins[4];
  assert.equal(knockedOut(pin), false);
  const at = pin.body.translation();
  pin.body.applyImpulseAtPoint({ x: 55, y: 3, z: 4 }, { x: at.x, y: at.y + 0.6, z: at.z }, true);
  step(streetWorld, 2);
  assert.equal(knockedOut(pin), true, 'the pin went down');
  const knocked = countKnocked(pins);
  assert.ok(knocked >= 1 && knocked <= pins.length, `knocked ${knocked}`);
  assert.equal(countKnocked(pins.filter((p) => p !== pin && !knockedOut(p))), 0);
});

check('a barrel only counts when it goes off', () => {
  const barrels = arenas.get('explosive-frenzy').props;
  assert.equal(barrels.every((b) => b.armed === true), true);
  assert.equal(countKnocked(barrels), 0);
  barrels[0].armed = false;
  barrels[1].armed = false;
  assert.equal(countKnocked(barrels), 2);
});

check('bumpers are solid furniture that a body bounces off', () => {
  const bumper = arenas.get('human-pinball').props[0];
  assert.equal(bumper.stationary, true);
  assert.equal(bumper.body.isFixed(), true);
  // drop a ragdoll-sized ball on it and watch it come back up
  const ball = streetWorld.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(66 - 4, 6, -5));
  streetWorld.createCollider(RAPIER.ColliderDesc.ball(0.35).setDensity(120).setRestitution(0.9), ball);
  const b = arenas.get('human-pinball').props[0];
  const t = b.body.translation();
  ball.setTranslation({ x: t.x, y: t.y + 3.4, z: t.z }, true);
  let highest = 0;
  for (let i = 0; i < 90; i += 1) {
    streetWorld.step();
    highest = Math.max(highest, ball.translation().y);
  }
  assert.ok(highest > 4.2, `the ball bounced (peak ${highest.toFixed(2)})`);
  assert.ok(ball.translation().x > 0, 'the ball is still in the world');
});

check('the ring sits in the main pool where the challenge says', () => {
  const arena = arenas.get('splash-bullseye');
  assert.equal(arena.ring.x, 30);
  assert.equal(arena.ring.z, -2);
  assert.ok(arena.ring.radius >= 2);
  // the park's main pool is 16..44 by -14..10, so the hoop is over water
  assert.ok(arena.ring.x > 16 && arena.ring.x < 44);
  assert.ok(arena.ring.z > -14 && arena.ring.z < 10);
});

check('the level reset puts challenge props back', () => {
  const pins = arenas.get('human-bowling').props;
  const pin = pins[6];
  pin.body.setTranslation({ x: 80, y: 1, z: 20 }, true);
  step(streetWorld, 0.2);
  assert.equal(knockedOut(pin), true);
  if (typeof street.reset === 'function') {
    street.reset();
    step(streetWorld, 0.4);
    assert.equal(knockedOut(pin), false, 'the pin is back on its spot');
  }
});

check('after a challenge restart the pins start upright and stay up for 10 s', () => {
  const pins = bowlSolo.arena.props;
  // knock one over on purpose, so the restart has something to put back
  pins[3].body.setTranslation({ x: 34, y: 1.2, z: 2 }, true);
  step(bowlSolo.world, 0.2);
  assert.equal(knockedOut(pins[3]), true, 'the pin went over before the restart');
  if (typeof bowlSolo.level.reset === 'function') {
    bowlSolo.level.reset();
    let at = 0;
    for (const t of [2.5, 5, 10]) {
      step(bowlSolo.world, t - at);
      at = t;
      assertPinsUpright(pins, t);
    }
  } else {
    assert.fail('the street level has no reset');
  }
});

check('nothing spawns inside the sling', () => {
  for (const def of CHALLENGES) {
    for (const s of arenaSpecs(def)) {
      const d = Math.hypot(s.pos.x - CONFIG.launch.origin.x, s.pos.z - CONFIG.launch.origin.z);
      assert.ok(d > 20, `${def.id} ${s.id} is downrange (${d.toFixed(1)} m)`);
    }
  }
});

console.log(`\nchallenge-arena: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
