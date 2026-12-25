// Breakable objects: durability, impact thresholds, debris and chain reactions.
// Runs the real street props in the real physics world; only meshes and particles
// are left out, since a headless test cannot see them.

import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createLevel } from '../src/level.js';
import {
  createBreakables,
  kindOf,
  damageFrom,
  pieceSpec,
  profileOf,
} from '../src/breakable.js';

const h = 1 / 60;
const failures = [];
const log = (msg) => console.log(msg);
const ok = (cond, msg) => {
  if (cond) log(`  ok  ${msg}`);
  else failures.push(msg);
};
const fail = (msg) => failures.push(msg);

await RAPIER.init();

function makeWorld() {
  const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = CONFIG.physics.timestep;
  const events = new RAPIER.EventQueue(true);
  const level = createLevel(RAPIER, world);
  const breakers = createBreakables();
  for (const prop of level.props) breakers.register(prop);
  const props = level.props;
  return { world, events, level, breakers, props };
}

const strengthOf = (speed) => speed / CONFIG.score.referenceSpeed;

/* ------------------------------------------------------------- thresholds */

ok(kindOf('crate') === 'wood', 'crates are wooden breakables');
ok(kindOf('barrier') === 'panel', 'road barriers are panel breakables');
ok(kindOf('bench') === null, 'benches are not breakable yet');
ok(kindOf('parkSign') === 'sign', 'park signs are sign breakables');
ok(kindOf('zoneSign') === 'sign', 'the wide zone signs are sign breakables too');
ok(damageFrom('sign', profileOf('sign').minStrength - 0.1) === 0, 'a lean against a sign does nothing');

const wood = profileOf('wood');
ok(
  damageFrom('wood', wood.minStrength - 0.1) === 0,
  'a hit under the threshold does no damage at all'
);
ok(damageFrom('wood', wood.minStrength + 0.5) > 0.4, 'a solid hit does real damage');

/* ------------------------------------------------------ damage, not contact */

{
  const { breakers, props } = makeWorld();
  const crate = props.find((p) => p.type === 'crate');
  const weak = breakers.hit(crate, strengthOf(3.4));
  ok(weak && weak.damage === 0 && !weak.broke, 'a 3.4 m/s knock leaves a crate intact');
  ok(breakers.health(crate) === 1, 'and its durability is untouched');

  const first = breakers.hit(crate, strengthOf(6.6));
  ok(first && first.damage > 0 && !first.broke, `a 6.6 m/s hit cracks it (hp ${(first.hp / wood.hp).toFixed(2)})`);

  let broke = false;
  let hits = 0;
  while (!broke && hits < 8) {
    const r = breakers.hit(crate, strengthOf(6.6));
    hits += 1;
    broke = !!r && r.broke;
  }
  ok(broke && hits >= 2, `it takes several solid hits to break (${hits + 1} in total)`);

  const other = props.find((p) => p.type === 'crate' && p !== crate);
  const huge = breakers.hit(other, strengthOf(15));
  ok(huge && huge.broke, 'one full-power hit takes a fresh crate apart');
}

/* ------------------------------------------------------------- debris shape */

{
  const pieces = pieceSpec('wood', { strength: 1.6, seed: 3 });
  ok(pieces.length === profileOf('wood').pieces, `a wooden crate becomes ${pieces.length} pieces`);
  ok(pieces.every((p) => p.size.every((v) => v > 0)), 'every piece is a real box');
  const flying = pieces.filter((p) => Math.hypot(p.vx, p.vz) > 0.4).length;
  ok(flying >= pieces.length - 1, `the pieces are thrown outward (${flying}/${pieces.length})`);
  ok(pieces.every((p) => p.life > 0), 'and every piece has a cleanup timer');

  const panel = pieceSpec('panel', { strength: 1.4, seed: 9 });
  ok(panel.length === profileOf('panel').pieces, `a barrier breaks into ${panel.length} boards`);
  ok(
    panel.some((p) => p.size[0] > 0.8) && panel.length < pieces.length,
    'the barrier loses big boards, not splinters'
  );

  // a sign: painted board shards, two post lengths and the cap rail
  const sign = pieceSpec('sign', { strength: 1.5, seed: 5, color: 0x37b6e8, span: 6.4 });
  ok(sign.length === profileOf('sign').pieces, `a zone sign breaks into ${sign.length} pieces`);
  ok(sign.filter((p) => p.color === 0x37b6e8).length >= 4, 'the board shards keep the sign paint');
  ok(sign.filter((p) => p.size[1] > 0.8).length === 2, 'the two posts come away as lengths');
  ok(sign.every((p) => p.density > 0 && p.life > 0), 'every piece has mass and a cleanup timer');
  const wide = pieceSpec('sign', { strength: 1.5, seed: 5, span: 6.4 });
  const narrow = pieceSpec('sign', { strength: 1.5, seed: 5, span: 2.0 });
  ok(
    Math.max(...wide.map((p) => p.size[0])) > Math.max(...narrow.map((p) => p.size[0])),
    'a wide board makes wider shards than a small one'
  );
}

/* ------------------------------------------------------- a sign breaks once */

{
  const { breakers } = makeWorld();
  const sign = { id: 'zoneSign-test', type: 'zoneSign', half: { x: 3.2, y: 1.95, z: 0.12 }, signBg: 0x37b6e8 };
  ok(breakers.register(sign) === 'sign', 'a zone sign registers as a breakable');
  const first = breakers.hit(sign, strengthOf(9));
  ok(first && first.broke, 'one solid hit takes the sign apart');
  ok(breakers.hit(sign, strengthOf(9)) === null, 'and a second hit makes no second break');
  ok(breakers.isBroken(sign), 'the sign is marked broken, so the game spawns its debris once');
  ok(breakers.piecesFor({ ...sign, id: 'zoneSign-test2' }, { strength: 1.5 }).length === 0, 'an unregistered sign has no debris either');
}

/* --------------------------------------------------------------- shattered glass */

{
  const { props, breakers } = makeWorld();
  const panes = props.filter((p) => p.type === 'window');
  ok(panes.length >= 11, `the street is glazed, shops and hotel (${panes.length} panes)`);
  const shopWin = panes.find((p) => p.id === 'window1');
  const hotel = panes.find((p) => p.id === 'hotelBand1');
  ok(!!shopWin && breakers.isBreakable(shopWin), 'a shopfront is breakable glass');
  ok(!!hotel && breakers.isBreakable(hotel), 'the hotel windows are breakable glass too');
  ok(kindOf('window') === 'glass', 'every window is on the glass profile');

  const small = breakers.piecesFor(shopWin, { strength: 1.4 });
  const big = breakers.piecesFor(hotel, { strength: 1.4 });
  ok(small.length >= 16, `a shop window shatters into ${small.length} shards`);
  ok(big.length > small.length, `the wider hotel window makes more of them (${big.length})`);
  ok(big.length <= profileOf('glass').pieces, 'and stays inside the debris budget');
  const widest = Math.max(...big.map((p) => p.size[0]));
  ok(widest < 0.85, `every shard is small (widest ${widest.toFixed(2)} m)`);
  const xs = big.map((p) => p.x);
  ok(Math.max(...xs) - Math.min(...xs) > 4, 'the shards start spread across the whole pane');
  ok(new Set(big.map((p) => p.color)).size > 1, 'and the pile is not one flat colour');
  ok(big.every((p) => Math.hypot(p.vx, p.vz) > 0.2), 'every shard is thrown out of the frame');

  const cascade = CONFIG.score.awards.glassCascade;
  ok(Array.isArray(cascade) && cascade.length > 3, 'a glass cascade has its own payout table');
  ok(cascade[cascade.length - 1] > cascade[2], 'and pays more the more panes a throw takes out');
}

/* -------------------------------------------------------------- the budget */

{
  const { breakers, props } = makeWorld();
  const crates = props.filter((p) => p.type === 'crate');
  let broken = 0;
  for (const c of crates) if (breakers.hit(c, strengthOf(16)).broke) broken += 1;
  ok(
    broken === CONFIG.breakable.maxBreaksPerLaunch,
    `only ${broken} objects break, the per-launch budget stops the rest`
  );
  ok(
    crates.filter((c) => !c.broken && breakers.health(c) < 0.01).length > 0,
    'the ones left over are visibly cracked instead'
  );

  breakers.resetBudget();
  const spare = crates.find((c) => !breakers.isBroken(c));
  ok(
    spare && breakers.hit(spare, strengthOf(16)).broke,
    'a fresh throw finishes off a crate the last one ran out of budget for'
  );

  breakers.restore();
  ok(breakers.health(crates[0]) === 1 && !breakers.isBroken(crates[0]), 'a level restart puts them all back');
}

/* ------------------------------------------------------- chain reactions */

{
  const { world, events, level, breakers, props } = makeWorld();
  // drop onto the top crate of a stack, so nothing is in the way
  const crates = props.filter((p) => p.type === 'crate').sort((a, b) => b.home.pos.y - a.home.pos.y);
  const target = crates[0];
  const crate = crates.find((p) => p !== target && !p.wedged) ?? crates[1];
  level.reset();
  for (let i = 0; i < 40; i += 1) world.step(events);

  // a crate dropped onto another from height: that is a chain reaction, not a body hit
  const above = target.home.pos;
  crate.body.setTranslation({ x: above.x, y: above.y + 2.2, z: above.z }, true);
  crate.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
  crate.body.setLinvel({ x: 0, y: -5, z: 0 }, true);
  crate.prev.x = 0;
  crate.prev.y = 0;
  crate.prev.z = 0;
  target.prev.x = 0;
  target.prev.y = 0;
  target.prev.z = 0;

  let chained = 0;
  let sawImpact = 0;
  for (let i = 0; i < 3 / h; i += 1) {
    // the game samples velocities before the step, so prev is the speed it arrives at
    const v = crate.body.linvel();
    crate.prev.x = v.x;
    crate.prev.y = v.y;
    crate.prev.z = v.z;
    target.prev.x = 0;
    target.prev.y = 0;
    target.prev.z = 0;
    world.step(events);
    breakers.step(h);
    events.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      if ((h1 === crate.colliders[0].handle && h2 === target.colliders[0].handle) ||
          (h2 === crate.colliders[0].handle && h1 === target.colliders[0].handle)) {
        sawImpact += 1;
      }
    });
    for (const res of breakers.chain(crate, target)) {
      if (res.damage > 0) chained += 1;
    }
  }
  ok(sawImpact > 0, 'the falling crate really lands on the other crate');
  ok(chained > 0, `the landed-on crate takes chain damage (${chained} chip${chained === 1 ? '' : 's'})`);
  ok(breakers.health(target) < 1, `and loses durability (${(breakers.health(target) * 100).toFixed(0)}% left)`);

  // resting against each other must never damage anything
  const before = breakers.health(target);
  for (let i = 0; i < 60; i += 1) {
    crate.prev.x = 0;
    target.prev.x = 0;
    for (const res of breakers.chain(crate, target)) if (res.damage > 0) fail('a resting pile damaged itself');
  }
  ok(before === breakers.health(target), 'props resting on each other stay untouched');
}

/* --------------------------------------------------------- debris chipping */

{
  const { breakers, props } = makeWorld();
  const crate = props.find((p) => p.type === 'crate');
  ok(breakers.debrisHit(crate, 2) === null, 'a chunk rolling at 2 m/s does nothing');
  const fast = breakers.debrisHit(crate, 9);
  ok(fast && fast.damage > 0, 'a chunk flying at 9 m/s chips it');
  ok(breakers.debrisHit(crate, 9) === null, 'but not twice in the same instant (cooldown)');
}

if (failures.length) {
  for (const f of failures) console.log(`  FAIL: ${f}`);
  console.log(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log('OK: breakables take real impact damage, break into debris, chain and stop');