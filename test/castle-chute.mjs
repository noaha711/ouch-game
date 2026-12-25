// The castle chute: the open gate in the front of the theme park castle, the
// lit hall through the keep, and the back door that spits the flyer out toward
// the east of the park. Runs the shared rules, the real theme park colliders
// and the Rapier ragdoll the game uses, so a low sling shot and a ground-level
// roll-in both reach the trigger, the walls beside the gate stay solid, and the
// exit launch carries the flyer well out behind the castle.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createThemeParkLevel, THEME_LAYOUT, THEME_SLING, CASTLE_LANDING } from '../src/themepark.js';
import { aimSpeed, aimDirection, launchScale } from '../src/aim.js';
import {
  CASTLE_CHUTE, CASTLE_CHUTE_TIMING, inCastleDoor,
} from '../src/parkSpecial.js';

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
const p = () => ragdoll.pelvisPos();
const C = level.castleChute;
const H = THEME_LAYOUT.castleChute;
const YARD = level.yard;
const yard = level.props.filter((q) => q.id && q.id.startsWith('castleYard'));

function reset(x, y, z, vx = 0, vy = 0, vz = 0) {
  ragdoll.hold({ x, y, z }, 0);
  ragdoll.setDynamic();
  if (vx || vy || vz) ragdoll.pushAir(vx, vy, vz);
}

/** Steps the world and records the path: highest x, first hit of the gate zone. */
function run(x, y, z, vx, vy, vz, seconds) {
  reset(x, y, z, vx, vy, vz);
  let hit = null;
  let maxX = -Infinity;
  let minX = Infinity;
  let maxY = -Infinity;
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) {
    world.step();
    const q = p();
    maxX = Math.max(maxX, q.x);
    minX = Math.min(minX, q.x);
    maxY = Math.max(maxY, q.y);
    if (!hit && inCastleDoor(C.zone, q)) {
      hit = { x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2), t: +(i * DT).toFixed(2) };
    }
  }
  const e = p();
  return {
    hit, maxX, minX, maxY,
    end: { x: +e.x.toFixed(2), y: +e.y.toFixed(2), z: +e.z.toFixed(2) },
  };
}

// ---------------------------------------------------------------- static rules
{
  ok(CASTLE_CHUTE_TIMING.swallow < CASTLE_CHUTE_TIMING.launch &&
    CASTLE_CHUTE_TIMING.launch < CASTLE_CHUTE_TIMING.end,
    'chute: swallow, launch and end are in order');
  ok(CASTLE_CHUTE_TIMING.end - CASTLE_CHUTE_TIMING.swallow < 1.2,
    'chute: the beat is quick, a fast way across the park', JSON.stringify(CASTLE_CHUTE_TIMING));
  ok(CASTLE_CHUTE.dir.x > 0.6 && CASTLE_CHUTE.dir.y > 0 && CASTLE_CHUTE.dir.y < 1,
    'chute: the back door throws the flyer east and slightly up', JSON.stringify(CASTLE_CHUTE.dir));
  ok(CASTLE_CHUTE.speed >= 20, 'chute: the back door throws with force', `speed ${CASTLE_CHUTE.speed}`);

  ok(C.hall.frontX < C.hall.backX, 'hall: the passage runs from the front gate to the back door');
  ok(C.hall.archR < C.hall.halfW, 'hall: the arched doorway fits inside the corridor width',
    `archR ${C.hall.archR} halfW ${C.hall.halfW}`);
  ok(C.hall.ceilY > 4.5, 'hall: the corridor is tall enough to fly through', `ceilY ${C.hall.ceilY}`);

  const z = C.zone;
  ok(Math.abs(z.x - (C.hall.frontX + 1.15)) < 1e-6, 'zone: trigger sits just inside the open gate', `x ${z.x}`);
  ok(Math.abs((z.hz * 2) - (C.hall.archR * 2)) < 0.2, 'zone: trigger width matches the arched doorway',
    `hz ${z.hz} archR ${C.hall.archR}`);
  ok(z.yMax <= C.hall.ceilY, 'zone: trigger top stays under the lintel', `yMax ${z.yMax} ceil ${C.hall.ceilY}`);
  ok(C.inDoor({ x: z.x, y: 1.5, z: z.z }), 'zone: trigger covers the middle of the doorway');
  ok(C.inDoor({ x: z.x, y: 1.5, z: z.z + C.hall.archR - 0.15 }), 'zone: trigger reaches near the jamb');
  ok(!C.inDoor({ x: z.x, y: 1.5, z: z.z + C.hall.archR + 0.15 }), 'zone: trigger stays off the pier beside the door');
  ok(!C.inDoor({ x: z.x, y: C.hall.ceilY + 0.05, z: z.z }), 'zone: trigger does not fire above the lintel');
  ok(!C.inDoor({ x: z.x, y: -1.0, z: z.z }), 'zone: trigger does not fire below the ground');
  ok(C.inDoor({ x: C.hall.frontX + 0.02, y: 2.0, z: z.z }), 'zone: trigger covers the gate threshold');

  ok(C.exit.x > C.hall.backX + 0.5 && C.exit.x < C.hall.backX + 3.5,
    'exit: the back door spits the flyer out just behind the keep', JSON.stringify(C.exit));
  ok(C.exit.y > C.hall.floorY && C.exit.y < C.hall.ceilY, 'exit: exit is at flyer height, inside the arch');
  ok(H && H.zone.x === z.x && H.exit.x === C.exit.x && H.hall.backX === C.hall.backX,
    'layout: the shared layout carries the same chute as the built level');

  const base = CONFIG.score.castleChute;
  ok(typeof base === 'number' && base > 0, 'score: the chute pays points in the base table', `castleChute ${base}`);
  ok(CONFIG.score.haunt === 5000, 'score: the haunted manor score is unchanged', `haunt ${CONFIG.score.haunt}`);

  const LY = THEME_LAYOUT.castleLanding;
  ok(LY && YARD && YARD.count === LY.count && YARD.count === yard.length && yard.length >= 30,
    'yard: the landing yard is declared, built and counted the same everywhere',
    `layout ${LY && LY.count} level ${YARD && YARD.count} props ${yard.length}`);
  ok(CASTLE_LANDING === LY || (CASTLE_LANDING.xMin === LY.xMin && CASTLE_LANDING.xMax === LY.xMax &&
    CASTLE_LANDING.halfW === LY.halfW && CASTLE_LANDING.z === LY.z),
    'yard: the shared landing box is the one the level uses');
  ok(YARD.xMin > C.exit.x + 2 && YARD.xMax > YARD.xMin + 10 && YARD.halfW >= 2.5,
    'yard: the landing yard starts behind the back door and runs east down the park', JSON.stringify(YARD));
  ok(YARD.inYard({ x: YARD.xMin + 0.1, y: 1, z: YARD.z }) &&
    !YARD.inYard({ x: YARD.xMin - 0.1, y: 1, z: YARD.z }) &&
    !YARD.inYard({ x: YARD.xMin + 1, y: 1, z: YARD.z + YARD.halfW + 0.1 }),
    'yard: the landing box covers the yard and nothing outside it');
}

// ---------------------------------------------------------------- the catapult yard
{
  ok(yard.every((q) => q.home && YARD.inYard(q.home.pos)),
    'yard: every target stands inside the landing box behind the keep',
    yard.filter((q) => !(q.home && YARD.inYard(q.home.pos))).map((q) => q.id).join());
  ok(yard.every((q) => q.home.pos.x > C.exit.x + 1.5),
    'yard: no target sits in the back doorway or in front of the keep');
  const kinds = new Set(yard.map((q) => q.type));
  for (const kind of ['floatToy', 'can', 'pot', 'crate', 'ball', 'boom']) {
    ok(kinds.has(kind), `yard: the landing area holds ${kind} targets`);
  }
  ok(yard.every((q) => Number.isFinite(q.bonus) && q.bonus >= 500),
    'yard: every target pays a prize bonus of at least 500');
  ok(yard.every((q) => !q.explosive || (q.type === 'boom' && q.armed === true)),
    'yard: only the firework crate is explosive, and it is armed');
  ok(yard.some((q) => q.explosive && q.armed && q.boomKind === 'fireworks' && q.bonus >= 3000),
    'yard: the finale is a live firework crate worth a big bonus');
  ok(yard.filter((q) => q.type === 'floatToy').length >= 8 &&
    yard.filter((q) => q.type === 'can').length >= 8 &&
    yard.filter((q) => q.type === 'crate').length >= 6,
    'yard: the yard is packed with plush toys, tins and crates, not just one of each');

  const { combosFor } = await import('../src/combos.js');
  const cascade = combosFor('themepark').find((c) => c.id === 'castlecascade');
  ok(cascade && cascade.name === 'CASTLE CASCADE' && cascade.bonus >= 5000 &&
    cascade.types.includes('crate') && cascade.types.includes('floatToy') && cascade.types.includes('can'),
    'yard: the park has a named combo for a single launch through the yard', JSON.stringify(cascade));
  for (const type of cascade ? cascade.types : []) {
    ok(kinds.has(type), `yard: the landing area supplies every kind ${cascade.name} asks for`);
  }
  report('catapult yard', `${yard.length} targets, kinds ${[...kinds].join(', ')}`);
}

// ---------------------------------------------------------------- the open gate
{
  const a = run(64.0, 2.4, 0, 8, 0, 0, 0.9);
  ok(a.hit !== null, 'gate: a body moving into the middle of the arch is inside the trigger', JSON.stringify(a.hit));
  ok(a.maxX > 69.5, 'gate: the doorway is physically open through the gatehouse, not a painted dark box',
    `maxX ${a.maxX.toFixed(2)}`);
  report('gate doorway', `hit ${JSON.stringify(a.hit)}, maxX ${a.maxX.toFixed(2)}`);

  const b = run(65.0, 3.0, 4.0, 12, 0, 0, 0.6);
  ok(b.hit === null && b.maxX < 66.7, 'gate: the pier beside the door is solid',
    `maxX ${b.maxX.toFixed(2)} hit ${JSON.stringify(b.hit)}`);

  const c = run(70.0, 2.6, 5.0, 10, 0, 0, 0.6);
  ok(c.hit === null && c.maxX < 72.0, 'keep: the wall beside the hall is solid',
    `maxX ${c.maxX.toFixed(2)} hit ${JSON.stringify(c.hit)}`);

  const d = run(65.0, 7.4, 0, 8, 0, 0, 0.5);
  ok(d.hit === null && d.maxX < 66.7, 'gate: the lintel above the arch is solid and never triggers',
    `maxX ${d.maxX.toFixed(2)} hit ${JSON.stringify(d.hit)}`);
  report('side walls', `pier maxX ${b.maxX.toFixed(2)}, keep side maxX ${c.maxX.toFixed(2)}, above lintel maxX ${d.maxX.toFixed(2)}`);
}

// ---------------------------------------------------------------- the hall through
{
  const a = run(70.0, 2.4, 0, 16, 0.4, 0, 2.2);
  ok(a.maxX > 88, 'hall: the passage runs all the way through the keep to the back face',
    `maxX ${a.maxX.toFixed(2)} end ${JSON.stringify(a.end)}`);
  const b = run(64.0, 2.4, 0, 14, 0.5, 0, 1.4);
  ok(b.hit !== null && b.maxX > 72, 'hall: a flyer entering from the front reaches the keep inside the passage',
    `maxX ${b.maxX.toFixed(2)} hit ${JSON.stringify(b.hit)}`);
  report('hall through', `front-to-keep maxX ${b.maxX.toFixed(2)}, full run maxX ${a.maxX.toFixed(2)}`);
}

// ---------------------------------------------------------------- low-level entry routes
{
  // a real theme-park sling shot at 75% power, flat-ish, drops into the open gate
  reset(THEME_SLING.x, THEME_SLING.y, THEME_SLING.z);
  ragdoll.launch(aimDirection(0, 0.2), aimSpeed(0.75, launchScale('themepark')), 2);
  let slingHit = null;
  for (let i = 0; i < Math.round(6 / DT); i += 1) {
    world.step();
    const q = p();
    if (inCastleDoor(C.zone, q)) {
      slingHit = { x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2), t: +(i * DT).toFixed(2) };
      break;
    }
    if (q.y < 0.15) break;
  }
  ok(slingHit !== null, 'low level: a 75% sling shot aimed straight at the castle enters the open gate',
    JSON.stringify(slingHit));
  ok(slingHit && slingHit.y < C.hall.ceilY - 0.5, 'low level: that shot enters low, under the arch',
    JSON.stringify(slingHit));

  // a low ground-level roll-in up the ramp in front of the gate
  const ground = run(56.0, 2.2, 0, 10, 0.5, 0, 2.0);
  ok(ground.hit !== null, 'low level: a low fast body on the ground rolls up the ramp and into the open gate',
    JSON.stringify(ground.hit));

  const close = run(60.0, 2.2, 0, 8, 0.5, 0, 2.0);
  ok(close.hit !== null, 'low level: a body already at the foot of the steps enters the gate',
    JSON.stringify(close.hit));
  report('low level entries', `sling ${JSON.stringify(slingHit)}, ramp ${JSON.stringify(ground.hit)}, steps ${JSON.stringify(close.hit)}`);
}

// ---------------------------------------------------------------- smooth ramps, no stairs
{
  // the whole front ramp is one smooth slope: a body rolls up at the side lanes
  // as well as the middle and arrives on the landing, with no stair edge to stop it
  const sideA = run(55.5, 1.15, 3.0, 11, 0.2, 0, 2.2);
  const sideB = run(55.5, 1.15, -5.0, 11, 0.2, 0, 2.2);
  ok(sideA.end.x > 65.5 && sideA.end.y > 0.9,
    'front ramp: the side lane climbs smoothly to the landing at the gate', JSON.stringify(sideA.end));
  ok(sideB.end.x > 65.5 && sideB.end.y > 0.9,
    'front ramp: the far side lane climbs smoothly to the landing too', JSON.stringify(sideB.end));
  ok(Math.abs(sideA.end.y - sideB.end.y) < 0.25,
    'front ramp: the ramp is one even surface across its width',
    `${sideA.end.y} vs ${sideB.end.y}`);
  report('front ramp', `z 3 -> ${JSON.stringify(sideA.end)}, z -5 -> ${JSON.stringify(sideB.end)}`);

  // the back door has its own smooth ramp: a body rolls up it into the keep
  const backA = run(96.5, 1.15, 0, -12, 0.2, 0, 2.6);
  const backB = run(96.5, 1.15, 2.5, -12, 0.2, 0, 2.6);
  ok(backA.minX < 88.5 && backA.end.y > 0.9,
    'back ramp: a body rolls up the ramp and reaches the back door', JSON.stringify(backA.end));
  ok(backB.minX < 88.5 && backB.end.y > 0.9,
    'back ramp: the ramp works off centre too', JSON.stringify(backB.end));
  const outside = run(96.5, 1.15, 4.6, -12, 0.2, 0, 2.6);
  ok(outside.minX > 88.2 && outside.end.y < 0.6,
    'back ramp: outside its edge the body meets the keep wall on the ground', JSON.stringify(outside.end));
  report('back ramp', `centre -> ${JSON.stringify(backA.end)}, z 2.5 -> ${JSON.stringify(backB.end)}, z 4.6 -> ${JSON.stringify(outside.end)}`);
}

// ---------------------------------------------------------------- the back-door launch
{
  reset(C.exit.x, C.exit.y, C.exit.z, 0, 0, 0);
  ragdoll.hold({ x: C.exit.x, y: C.exit.y, z: C.exit.z }, 0);
  ragdoll.launch(CASTLE_CHUTE.dir, CASTLE_CHUTE.speed, CASTLE_CHUTE.spin);
  const before = yard.map((q) => ({ ...q.home.pos }));
  let maxY = -Infinity;
  let xAtOne = -Infinity;
  let maxX = -Infinity;
  const steps = Math.round(3.0 / DT);
  for (let i = 0; i < steps; i += 1) {
    world.step();
    const q = p();
    maxY = Math.max(maxY, q.y);
    maxX = Math.max(maxX, q.x);
    if (i * DT <= 1.0) xAtOne = q.x;
  }
  const e = p();
  ok(e.x > 125, 'launch: the back door throws the flyer far to the east of the castle', `end ${JSON.stringify(e)}`);
  ok(e.x < 190, 'launch: the throw lands inside the park', `end x ${e.x.toFixed(1)}`);
  ok(xAtOne > 100, 'launch: the flyer clears the back of the castle in the first second', `x at 1 s ${xAtOne.toFixed(1)}`);
  ok(maxY > 3.0 && maxY < 10, 'launch: the throw is a real arc, not a flat slide', `maxY ${maxY.toFixed(2)}`);
  ok(e.y < 3.0, 'launch: the flyer comes down to the far ground', `end y ${e.y.toFixed(2)}`);

  // the launch alone must plough through the catapult yard: many targets move,
  // and they cover several kinds so the chain and the named combo can build
  const moved = yard.filter((q, i) => {
    const t = q.body.translation();
    return Math.hypot(t.x - before[i].x, t.y - before[i].y, t.z - before[i].z) > 0.25;
  });
  const movedKinds = new Set(moved.map((q) => q.type));
  ok(maxX > YARD.xMin + 1, 'yard launch: the back-door throw carries the flyer into the landing yard',
    `maxX ${maxX.toFixed(1)}`);
  ok(moved.length >= 10, 'yard launch: one throw scatters a crowd of targets in the landing yard',
    `moved ${moved.length} of ${yard.length}`);
  ok(['floatToy', 'crate', 'can'].filter((k) => movedKinds.has(k)).length >= 2,
    'yard launch: the throw moves targets of more than one combo kind', [...movedKinds].join());
  report('back-door launch', `maxY ${maxY.toFixed(2)}, x at 1 s ${xAtOne.toFixed(1)}, end ${JSON.stringify(e)}, yard targets moved ${moved.length}/${yard.length} (${[...movedKinds].join(', ')})`);
}

if (failures.length) {
  console.error(`\nFAIL: ${failures.length} castle chute check(s) failed`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('\nOK: castle chute entry, open doorway, hall, low-level routes and back-door launch passed');
