import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';
await RAPIER.init();
const h = CONFIG.physics.timestep;
const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = h;
world.integrationParameters.numSolverIterations = 12;
const events = new RAPIER.EventQueue(true);
const level = createLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
ragdoll.hold(CONFIG.launch.origin, 0);
level.reset();
for (let i = 0; i < 4 / h; i++) world.step(events);
for (const p of level.props) {
  if (p.kinematic) continue; // pedestrians stay where the reset puts them
  const t = p.body.translation();
  const d = Math.hypot(t.x - p.home.pos.x, t.y - p.home.pos.y, t.z - p.home.pos.z);
  if (d > 0.02) console.log(p.id.padEnd(10), (d * 100).toFixed(1), 'cm  y', t.y.toFixed(2), 'from', p.home.pos.y.toFixed(2));
}
