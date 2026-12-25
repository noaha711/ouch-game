// Phase 6 — NPC gameplay reaction integration.
//
// test/npc-audit.mjs deliberately throws a body at a standing bystander and
// steps the physics world only, expecting zero displacement: that proves the
// bystander is a solid obstacle. In live gameplay the same contact goes through
// registerHit -> activateNpc, which wakes the bystander's own Ragdoll. This test
// drives a real collision event, calls the shared activateNpcRig path the game
// uses, and measures real bystander ragdoll motion, parking, scoring hook and
// reset. Contact detection alone is not accepted as proof.
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll, NPC_RAGDOLL_GROUP } from '../src/ragdoll.js';
import { createThemeParkLevel } from '../src/themepark.js';
import { activateNpcRig, resetNpcRig } from '../src/npcReaction.js';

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

const npc = level.props.find((p) => p.npc && !p.walk && p.water == null && !p.slide && !p.sit && !p.poolId && p.home);
ok(!!npc, 'a standing theme-park visitor exists');
const at = npc.home.pos;
const home = { x: at.x, y: 0.87, z: at.z }; // same standing pelvis height as initNpcRigs

// Build the entry exactly as initNpcRigs does (minus the visual meshes).
const gear = [{ visible: true }, { visible: true }];
const far = { visible: false };
const entry = {
  prop: npc,
  rig: createRagdoll(RAPIER, world, CONFIG, NPC_RAGDOLL_GROUP, { segments: false }),
  active: false,
  farShown: false,
  far,
  gear,
  home,
};
entry.rig.park(home, 0);
// lightweight stand-in for the far LOD: hidden once the real ragdoll wakes
entry.far.visible = true;
entry.farShown = true;

ok(!entry.active, 'bystander starts inactive (standing collider only)');
ok(entry.rig.parts.every((p) => p.body.isFixed()), 'bystander ragdoll starts parked');
const npcHandles = new Set(npc.colliders.map((c) => c.handle));
ok(npc.body.isKinematic(), 'standing bystander uses its kinematic contact collider');

// A real flying ragdoll is thrown into the bystander.
const flyer = createRagdoll(RAPIER, world, CONFIG);
flyer.hold({ x: at.x, y: 1.5, z: at.z + 1.6 }, 0);
flyer.setDynamic();
flyer.pushAir(0, 0, -5.5);
const flyerHandles = new Map();
for (const part of flyer.parts) for (const c of part.colliders) flyerHandles.set(c.handle, part);

const ev = new RAPIER.EventQueue(true);
let contact = false;
let impact = null;
for (let i = 0; i < 90 && !contact; i += 1) {
  world.step(ev);
  ev.drainCollisionEvents((h1, h2, started) => {
    if (!started || contact) return;
    if (!npcHandles.has(h1) && !npcHandles.has(h2)) return;
    const other = npcHandles.has(h1) ? h2 : h1;
    const part = flyerHandles.get(other);
    const v = part ? part.body.linvel() : flyer.pelvisLinvel();
    contact = true;
    impact = { x: v.x, y: v.y, z: v.z };
  });
}
ok(contact, 'the flying ragdoll produces a real gameplay collision event with the bystander');
ok(!entry.active, 'a contact event alone does not activate the ragdoll (audit behaviour preserved)');
const npcMovedByContact = Math.hypot(npc.body.translation().x - at.x, npc.body.translation().z - at.z);
ok(npcMovedByContact < 0.02, 'before the reaction path the standing collider stays fixed', `moved ${npcMovedByContact.toFixed(3)}`);

// Park the flyer away so it cannot interfere with the NPC ragdoll measurement.
flyer.hold({ x: -60, y: 100, z: -60 }, 0);
flyer.setDynamic();

let activatedCount = 0;
const activated = activateNpcRig(npc, impact || { x: 0, y: 2, z: -5 }, entry, {
  RAPIER,
  npcPoseY: () => home.y,
  onActivated: () => { activatedCount += 1; },
});
ok(activated === true, 'activateNpcRig wakes the bystander on the first hit');
ok(entry.active === true, 'bystander entry is now active');
ok(activatedCount === 1, 'activation hook fires once (mission/score hook)');
ok(entry.rig.parts.every((p) => p.body.isDynamic()), 'bystander ragdoll is switched to dynamic bodies');
ok(gear.every((g) => g.visible === false), 'carried gear is hidden while the ragdoll is live');
ok(far.visible === false && entry.farShown === false, 'far stand-in is hidden while the ragdoll is live');
const parked = npc.body.translation();
ok(npc.body.isFixed() && parked.y < -60, 'standing collider is parked below the park as fixed', `y ${parked.y.toFixed(1)}`);
const start = entry.rig.pelvisPos();
ok(Math.hypot(start.x - at.x, start.z - at.z) < 1.2, 'the ragdoll is placed at the bystander, not left at the origin', JSON.stringify(start));

// Second call must not re-place or re-push an active ragdoll.
const beforeX = { ...entry.rig.pelvisPos() };
const again = activateNpcRig(npc, { x: 0, y: 5, z: 5 }, entry, { RAPIER, npcPoseY: () => home.y, onActivated: () => { activatedCount += 1; } });
ok(again === false && activatedCount === 1, 'a second hit does not double-activate or double-score');
const afterAgain = entry.rig.pelvisPos();
ok(Math.hypot(afterAgain.x - beforeX.x, afterAgain.z - beforeX.z) < 0.2, 'second call leaves the active ragdoll in place');

// Let the real rig fall and be knocked by the pushAir impulse from the helper.
let maxMove = 0;
for (let i = 0; i < 360; i += 1) {
  world.step();
  const q = entry.rig.pelvisPos();
  maxMove = Math.max(maxMove, Math.hypot(q.x - start.x, q.y - start.y, q.z - start.z));
}
const end = entry.rig.pelvisPos();
const endMove = Math.hypot(end.x - at.x, end.z - at.z);
ok(maxMove > 0.35, 'the activated bystander ragdoll actually moves when hit', `max ${maxMove.toFixed(2)} m`);
ok(end.y > 0 && end.y < 2.5, 'the bystander ragdoll lands on the ground instead of falling out of the park', `y ${end.y.toFixed(2)}`);
ok(endMove > 0.15, 'the bystander is displaced from their standing spot', `moved ${endMove.toFixed(2)} m from home`);
report('activation', `contact ${contact}, impact z ${impact ? impact.z.toFixed(1) : 'n/a'}, ragdoll moved ${maxMove.toFixed(2)} m, landed y ${end.y.toFixed(2)}`);

// Reset: level.reset restores the prop, resetNpcRig re-parks the ragdoll.
level.reset();
const restored = npc.body.translation();
ok(npc.body.isKinematic() && Math.hypot(restored.x - at.x, restored.z - at.z) < 0.05 && restored.y > 0, 'level reset restores the standing NPC collider', JSON.stringify(restored));
resetNpcRig(entry);
ok(entry.active === false, 'resetNpcRig deactivates the bystander');
ok(gear.every((g) => g.visible === true), 'reset restores gear visibility');
ok(entry.far.visible === false && entry.farShown === false, 'reset hides the far stand-in');
ok(entry.rig.parts.every((p) => p.body.isFixed()), 'reset parks the ragdoll again');
const resetPelvis = entry.rig.pelvisPos();
ok(Math.hypot(resetPelvis.x - home.x, resetPelvis.y - home.y, resetPelvis.z - home.z) < 0.2, 'reset returns the ragdoll to its standing home', JSON.stringify(resetPelvis));
report('reset', `collider kin ${npc.body.isKinematic()}, ragdoll fixed ${entry.rig.parts.every((p) => p.body.isFixed())}, home d ${Math.hypot(resetPelvis.x - home.x, resetPelvis.z - home.z).toFixed(2)}`);

console.log('');
if (failures.length) {
  console.log(`FAILED (${failures.length}):`);
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('OK: a real collision event wakes the NPC through the shared gameplay path, the ragdoll moves, and reset restores it');
