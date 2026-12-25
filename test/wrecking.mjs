// The rooftop crane's ball has to be more than scenery: heavy enough to call a
// wrecking ball, kinematic while it hangs, then a real rolling body when cut.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';

await RAPIER.init();
let failures = 0;
const fail = (msg) => { failures += 1; console.log('  FAIL:', msg); };
const ok = (cond, msg) => { if (!cond) fail(msg); };

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createLevel(RAPIER, world);

const ball = level.props.find((p) => p.craneBall);
ok(ball, 'the level has a crane ball');
if (ball) {
  const home = ball.home.pos;
  ok(ball.shape === 'ball' && ball.radius === 1.35, 'the ball is a 1.35 m sphere');
  ok(ball.body.bodyType() === RAPIER.RigidBodyType.KinematicPositionBased, 'it hangs kinematic on the crane');
  const mass = ball.body.mass();
  console.log(`wrecking ball mass: ${Math.round(mass).toLocaleString()} kg`);
  ok(mass > 6000 && mass < 9000, 'the ball weighs 6-9 tonnes, not a toy');

  // cut it loose and give it a nudge: gravity plus a real sphere collider must
  // drop it, roll it along the street and keep the same mass.
  ball.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  ball.body.recomputeMassPropertiesFromColliders();
  ball.body.setTranslation({ x: home.x, y: 6.0, z: home.z }, true);
  ball.body.setLinvel({ x: 6, y: 0, z: 0 }, true);
  ok(Math.abs(ball.body.mass() - mass) < 1, 'mass survives the switch to dynamic');
  for (let i = 0; i < 180; i += 1) world.step();

  const end = ball.body.translation();
  console.log(`dropped and rolled to x ${end.x.toFixed(2)}, y ${end.y.toFixed(2)}`);
  ok(end.y < 3, 'gravity brings the ball down to street level');
  ok(end.x > home.x + 1.5, 'the ball rolls forward instead of sticking');

  level.reset();
  const reset = ball.body.translation();
  ok(ball.kinematic && !ball.detached, 'a new turn re-hangs the ball');
  ok(Math.abs(reset.x - home.x) < 0.01 && Math.abs(reset.y - home.y) < 0.01, 'the ball returns to the crane hook');
}

if (failures === 0) console.log('OK: the wrecking ball hangs, drops, rolls and resets with real mass');
else { console.log(`\n${failures} failure(s)`); process.exitCode = 1; }
