// Phase 2 proof: fly the REAL Rapier ragdoll once and record the world poses
// at street impact, so studio renders show the actual 11-body impact fold.
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../src/config.js';
import { createRagdoll, PART_DEFS } from '../src/ragdoll.js';
import { createLevel } from '../src/level.js';

await RAPIER.init();
const h = CONFIG.physics.timestep;
let seedState = 20261219 >>> 0;
Math.random = () => {
  seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
  return seedState / 4294967296;
};

const world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
world.timestep = h;
world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
const events = new RAPIER.EventQueue(true);
const level = createLevel(RAPIER, world);
const ragdoll = createRagdoll(RAPIER, world, CONFIG);

const pitch = 0.42, yaw = 0, speed = 25;
const cp = Math.cos(pitch);
const dir = { x: cp * Math.cos(yaw), y: Math.sin(pitch), z: cp * Math.sin(yaw) };
ragdoll.hold(CONFIG.launch.origin, 0);
level.reset();
ragdoll.launch(dir, speed, 0);

const pelvis = ragdoll.bodies.get('pelvis');
let landed = false, impact = 0, t = 0, captureAt = 0, after = 0;
const steps = Math.round(9 / h);
for (let i = 0; i < steps; i += 1) {
  if (ragdoll.pelvisPos().y > CONFIG.anim.minY) ragdoll.flail(h, i * h);
  ragdoll.clampSpeeds();
  world.step(events);
  ragdoll.clampSpeeds();
  t = (i + 1) * h;
  const p = ragdoll.pelvisPos();
  const vy = pelvis.body.linvel().y;
  if (!landed && p.y < 1.0 && vy < -1.5) {
    landed = true;
    impact = -vy;
    // 0.10 s after the first ground contact: limbs are folding, body still moving
    captureAt = t + 0.10;
  }
  if (landed && captureAt > 0 && t >= captureAt) {
    after = t - (captureAt - 0.10);
    break;
  }
}

const poses = {};
let worstGap = 0, minY = Infinity, maxY = -Infinity;
for (const def of PART_DEFS) {
  const body = ragdoll.bodies.get(def.name).body;
  const p = body.translation();
  const q = body.rotation();
  poses[def.name] = { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
  minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
}
for (const j of ragdoll.joints) {
  const rot = (q, v) => {
    const ix = q.w * v.x + q.y * v.z - q.z * v.y;
    const iy = q.w * v.y + q.z * v.x - q.x * v.z;
    const iz = q.w * v.z + q.x * v.y - q.y * v.x;
    const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
    return { x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x };
  };
  const a = j.body1().translation(), b = j.body2().translation();
  const ra = rot(j.body1().rotation(), j.anchor1()), rb = rot(j.body2().rotation(), j.anchor2());
  worstGap = Math.max(worstGap, Math.hypot(a.x + ra.x - (b.x + rb.x), a.y + ra.y - (b.y + rb.y), a.z + ra.z - (b.z + rb.z)));
}
const pelvisPose = poses.pelvis;
const out = {
  generatedBy: 'tools/ragdoll_capture.mjs',
  shot: { pitch, yaw, speed, launch: CONFIG.launch.origin },
  capturedAtSeconds: Number(t.toFixed(3)),
  secondsAfterFirstContact: Number(after.toFixed(3)),
  firstContactPelvisDownSpeed: Number(impact.toFixed(2)),
  worstJointAnchorGapMeters: Number(worstGap.toFixed(5)),
  pelvisY: Number(pelvisPose.y.toFixed(3)),
  poses,
};
fs.mkdirSync('tmp/phase2', { recursive: true });
fs.writeFileSync('tmp/phase2/ragdoll-impact.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify({ t: out.capturedAtSeconds, after: out.secondsAfterFirstContact, impact: out.firstContactPelvisDownSpeed, gap: out.worstJointAnchorGapMeters, pelvisY: out.pelvisY, minY: Number(minY.toFixed(3)), maxY: Number(maxY.toFixed(3)) }));
