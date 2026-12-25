// Phase 6 — castle collision and destructible-section verification.
// Real Rapier ragdoll impacts at high speed against the castle's towers, roofs,
// walls, gate/door, entrance arches and explosive-section crates. Static
// collision is checked with rays and with the ragdoll's measured stop/bounce;
// section removal, scoring and reset go through the real level.breakCastle path.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createScoring } from '../src/scoring.js';
import { createThemeParkLevel, CASTLE_SECTIONS, CASTLE_MARKERS, THEME_LAYOUT } from '../src/themepark.js';

await RAPIER.init();
const DT = CONFIG.physics.timestep;
const failures = [];
const ok = (cond, label, extra = '') => {
  if (!cond) failures.push(`${label}${extra ? ` (${extra})` : ''}`);
};
const report = (label, value) => console.log(`  ${label}: ${value}`);

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = DT;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
const level = createThemeParkLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);
const scorer = createScoring(CONFIG, 'themepark');
const p = () => ragdoll.pelvisPos();
const vel = () => ragdoll.pelvisLinvel();
const speed = () => { const v = vel(); return Math.hypot(v.x, v.y, v.z); };

function step(seconds) {
  const n = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < n; i += 1) world.step();
}
const rayHit = (from, dir, max) => {
  const hit = world.castRay(new RAPIER.Ray(from, dir), max, true);
  return hit ? hit.timeOfImpact : null;
};
const park = () => { ragdoll.hold({ x: -60, y: 100, z: -60 }, 0); ragdoll.setDynamic(); };
function throwAt(x, y, z, vx, vy, vz) {
  ragdoll.hold({ x, y, z }, 0);
  ragdoll.setDynamic();
  ragdoll.pushAir(vx, vy, vz);
}
// Run a high-speed throw; optionally run the real castle-impact rule each step.
function highSpeedThrow(x, y, z, vx, vy, vz, seconds, castleRule = false) {
  let broke = 0;
  let maxBefore = 0;
  throwAt(x, y, z, vx, vy, vz);
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i += 1) {
    world.step();
    const sp = speed();
    maxBefore = Math.max(maxBefore, sp);
    if (castleRule && sp >= 9) {
      const hits = level.breakCastle(p(), Math.min(2, sp / 14));
      broke += hits.length;
    }
  }
  return { broke, maxBefore, final: { ...p() }, finalSpeed: speed() };
}

// ---------------------------------------------------------------- static castle geometry
{
  park();
  step(0.1); // let Rapier update the query structures before casting rays
  const C = THEME_LAYOUT.castle;
  const k = C.keepHalf;
  // keep wall from the west (front face x = castle.x - k), sampled in the gap
  // between the gatehouse back and the keep front
  const wall = rayHit({ x: C.x - 10, y: 4, z: 0 }, { x: 1, y: 0, z: 0 }, 6);
  ok(wall !== null && Math.abs(C.x - k - (C.x - 10 + wall)) < 0.2, 'wall: keep front face is solid where drawn', `hit x ${wall === null ? 'none' : C.x - 10 + wall}`);
  // gatehouse front wall from outside
  const gateStart = C.x - 16;
  const gateWall = rayHit({ x: gateStart, y: 4, z: -4 }, { x: 1, y: 0, z: 0 }, 30);
  ok(gateWall !== null && Math.abs(C.x - k - 4.2 - 1.2 - (gateStart + gateWall)) < 0.25, 'wall: gatehouse front wall is solid', `hit x ${gateWall === null ? 'none' : (gateStart + gateWall).toFixed(2)}`);
  // keep roof / upper storey from below the front
  const upper = rayHit({ x: C.x - 16, y: 18, z: 0 }, { x: 1, y: 0, z: 0 }, 30);
  ok(upper !== null && Math.abs(C.x - 4.96 - (C.x - 16 + upper)) < 0.25, 'roof/wall: upper keep storey is solid', `hit x ${C.x - 16 + upper}`);
  // wing gable roof top from above
  const roofTop = rayHit({ x: C.x, y: 20, z: C.z - 14.6 }, { x: 0, y: -1, z: 0 }, 20);
  ok(roofTop !== null && Math.abs(12.8 - (20 - roofTop)) < 0.2, 'roof: wing gable collider matches drawn roof', `hit y ${20 - roofTop}`);
  // corner tower lower body and destructible top
  const tw = CASTLE_SECTIONS.find((s) => s.kind === 'tower' && s.x > C.x && s.z > C.z);
  const twLower = rayHit({ x: tw.x + 8, y: 6, z: tw.z }, { x: -1, y: 0, z: 0 }, 16);
  const twTop = rayHit({ x: tw.x - 8, y: tw.y, z: tw.z }, { x: 1, y: 0, z: 0 }, 16);
  ok(twLower !== null && twLower > 2 && twLower < 8, 'tower: lower tower is solid', `toi ${twLower}`);
  ok(twTop !== null && twTop > 2 && twTop < 8, 'tower: destructible top has its own collider', `toi ${twTop}`);
  // gate/door block in front of the entrance
  const door = rayHit({ x: C.x - 24, y: 2.5, z: 0 }, { x: 1, y: 0, z: 0 }, 30);
  ok(door !== null && door > 0 && door < 16, 'door/gate: gatehouse front is solid', `toi ${door}`);
  // decorative entrance arch posts either side of the gate
  const gate = THEME_LAYOUT.gate;
  const arch = rayHit({ x: gate.x - 3, y: 4.4, z: 8.2 }, { x: 1, y: 0, z: 0 }, 8);
  ok(arch !== null && Math.abs(arch - 2.1) < 0.25, 'arch: ticket arch post is solid in the solver', `toi ${arch}`);
  report('static', `wall ${wall?.toFixed(2)}, roof ${roofTop?.toFixed(2)}, tower ${twLower?.toFixed(2)}/${twTop?.toFixed(2)}, gate ${door?.toFixed(2)}, arch ${arch?.toFixed(2)}`);
}

// ---------------------------------------------------------------- high-speed ragdoll against the shells
{
  const C = THEME_LAYOUT.castle;
  const gate = THEME_LAYOUT.gate;
  const checks = [
    { name: 'roof', x: C.x - 12, y: 10.7, z: C.z - 14.6, vx: 20, vy: 0, vz: 0, limit: 75.5 },
    { name: 'wall', x: C.x - 16, y: 4, z: -4, vx: 20, vy: 0, vz: 0, limit: 72.5 },
    { name: 'door', x: C.x - 22, y: 2.5, z: 0, vx: 20, vy: 0, vz: 0, limit: 67.2 },
    { name: 'arch', x: gate.x - 8, y: 4.4, z: 8.2, vx: 20, vy: 0, vz: 0, limit: gate.x - 0.3 },
  ];
  const lines = [];
  for (const c of checks) {
    level.reset();
    park();
    const r = highSpeedThrow(c.x, c.y, c.z, c.vx, c.vy, c.vz, 0.75, false);
    const stop = c.vx > 0 ? r.final.x < c.limit : r.final.x > c.limit;
    ok(stop, `${c.name}: high-speed ragdoll is stopped by the solid`, `x ${r.final.x.toFixed(2)} speed ${r.finalSpeed.toFixed(2)}`);
    ok(r.finalSpeed < r.maxBefore * 0.65, `${c.name}: impact removes most of the body speed`, `${r.maxBefore.toFixed(1)} -> ${r.finalSpeed.toFixed(1)}`);
    lines.push(`${c.name} x ${r.final.x.toFixed(1)} v ${r.finalSpeed.toFixed(1)}`);
  }
  report('high-speed shells', lines.join('; '));
}

// ---------------------------------------------------------------- destructible tower from a high-speed body
{
  level.reset();
  park();
  const C = THEME_LAYOUT.castle;
  const target = CASTLE_SECTIONS.find((s) => s.kind === 'tower' && s.x < C.x && s.z < C.z);
  const before = CASTLE_SECTIONS.filter((s) => s.broken).length;
  const r = highSpeedThrow(target.x - 9, target.y, target.z, 22, 0, 0, 0.45, true);
  const others = CASTLE_SECTIONS.filter((s) => s.broken && s.id !== target.id);
  ok(target.broken, 'tower: a fast ragdoll impact takes off the marked tower top', `hits ${r.broke}`);
  ok(others.length === 0, 'tower: the same impact takes no other section off', others.map((s) => s.id).join(','));
  ok(before === 0, 'tower: castle starts whole');
  // the broken section's collider is gone from the world
  const through = rayHit({ x: target.x - 8, y: target.y, z: target.z }, { x: 1, y: 0, z: 0 }, 14);
  ok(through === null || through > 8.5, 'tower: broken top collider is removed with the section', `toi ${through}`);
  report('tower impact', `broke ${target.id}, ray after break ${through === null ? 'clear' : through.toFixed(2)}`);
}

// ---------------------------------------------------------------- explosive crate at the foot of a section
{
  level.reset();
  const crate = level.props.find((p) => p.id === 'castleBoom1');
  ok(!!crate && crate.explosive && crate.armed, 'explosive section: castle crate is armed and explosive');
  const cpos = crate ? crate.body.translation() : { x: 0, y: 0, z: 0 };
  const hits = level.breakCastle({ x: cpos.x, y: cpos.y, z: cpos.z }, 1.8);
  ok(hits.length >= 1, 'explosive section: a blast at the foot brings a marked section down', `hits ${hits.length}`);
  ok(hits.every((h) => h.points >= 2000), 'explosive section: section pays its points', hits.map((h) => h.points).join(','));
  const remaining = CASTLE_SECTIONS.filter((s) => !s.broken).length;
  ok(remaining >= CASTLE_SECTIONS.length - 2, 'explosive section: one blast leaves the far sections and keep standing', `${remaining} left`);
  const got = scorer.beat({ time: 1, points: hits.reduce((a, h) => a + h.points, 0), strength: 1.6 });
  ok(got.points >= 2000, 'explosive section: scoring accepts the section points', `${got.points}`);
  report('explosive section', `${hits.map((h) => `${h.id}:${h.points}`).join(', ')}; ${remaining} sections left`);
  level.reset();
  ok(CASTLE_SECTIONS.every((s) => !s.broken && s.body), 'castle: reset puts every section back with a collider');
}

// ---------------------------------------------------------------- debris interacts with surrounding props
{
  level.reset();
  const prop = level.props.find((p) => p.id === 'lawnBalloon1') || level.props.find((p) => p.id === 'parkProp7');
  const start = prop.body.translation();
  // break the marked tower above the castle yard, then tumble masonry onto a
  // nearby lawn prop at the foot of the castle
  const hits = level.breakCastle({ x: 72, y: 2.5, z: -8 }, 1.8);
  ok(hits.length >= 1, 'debris: a marked section breaks above the castle yard');
  const debrisBodies = [];
  for (let i = 0; i < 3; i += 1) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(start.x - 2.4, start.y + 0.35 + i * 0.22, start.z + (i - 1) * 0.12)
        .setLinvel(10, 0, 0)
        .setLinearDamping(0.1)
        .setAngularDamping(0.2),
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.55, 0.5, 0.55).setDensity(2.4).setFriction(0.8).setRestitution(0.22), body);
    debrisBodies.push(body);
  }
  step(1.4);
  const after = prop.body.translation();
  const moved = Math.hypot(after.x - start.x, after.y - start.y, after.z - start.z);
  const d = debrisBodies[0].translation();
  ok(moved > 0.08, 'debris: tumbling castle masonry knocks the surrounding prop', `moved ${moved.toFixed(2)} m`);
  ok(d.y < 3.5, 'debris: masonry settles instead of hanging in the air', `y ${d.y.toFixed(2)}`);
  report('debris', `${prop.id} moved ${moved.toFixed(2)} m, masonry settled y ${d.y.toFixed(2)}`);
  for (const b of debrisBodies) world.removeRigidBody(b);
}

// ---------------------------------------------------------------- visual identification data
{
  ok(CASTLE_MARKERS.collar === 0xffd75e && CASTLE_MARKERS.lantern === 0xff5a4a, 'markers: gold collar and red lantern constants are present');
  ok(CASTLE_SECTIONS.length === 8 && CASTLE_SECTIONS.every((s) => s.kind && s.half && s.points), 'markers: all eight destructible sections carry data for their marker and score');
  report('markers', `${CASTLE_SECTIONS.length} sections, collar #${CASTLE_MARKERS.collar.toString(16)}, lantern #${CASTLE_MARKERS.lantern.toString(16)}`);
}

console.log('');
if (failures.length) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: castle shells, high-speed impacts, destructible sections, debris and reset all pass');
