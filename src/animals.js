// Street life: cats and dogs trotting a fixed loop around the block.
// The route never changes, but each animal runs it at its own pace with its own
// wander and the odd stop, so it never reads like a conveyor belt.
//
// Each one is a real little ragdoll: torso, head, four legs and a tail on joints.
// While it walks it is held up like a puppet; the moment the body slams into it
// the parts go dynamic and the animal flails, tumbles and skitters to a stop.
import * as THREE from 'three';
import { mergeStatic } from './merge.js';

const CRITTER_GROUP = 0x00040003; // membership: critter; filter: world + hero ragdoll
const UNIT = new THREE.BoxGeometry(1, 1, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const qYaw = new THREE.Quaternion();
const qTilt = new THREE.Quaternion();

// The block is longer now, so the animals patrol the whole pavement.
const LOOP = [
  { x: -12.4, z: -8.5 },
  { x: 44.4, z: -8.5 },
  { x: 44.4, z: 8.5 },
  { x: -12.4, z: 8.5 },
];

const SEGMENTS = LOOP.map((p, i) => {
  const q = LOOP[(i + 1) % LOOP.length];
  const dx = q.x - p.x;
  const dz = q.z - p.z;
  return { p, dx, dz, len: Math.hypot(dx, dz) };
});
const TOTAL = SEGMENTS.reduce((sum, s) => sum + s.len, 0);

function sample(s) {
  let d = ((s % TOTAL) + TOTAL) % TOTAL;
  for (const seg of SEGMENTS) {
    if (d <= seg.len) {
      const t = d / seg.len;
      return {
        x: seg.p.x + seg.dx * t,
        z: seg.p.z + seg.dz * t,
        tx: seg.dx / seg.len,
        tz: seg.dz / seg.len,
      };
    }
    d -= seg.len;
  }
  const seg = SEGMENTS[0];
  return { x: seg.p.x, z: seg.p.z, tx: seg.dx / seg.len, tz: seg.dz / seg.len };
}

/* ------------------------------------------------------------------ visuals */

const materials = new Map();
function mat(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
  return materials.get(color);
}

function block(g, color, size, at = [0, 0, 0]) {
  const m = new THREE.Mesh(UNIT, mat(color));
  m.scale.set(size[0], size[1], size[2]);
  m.position.set(at[0], at[1], at[2]);
  m.castShadow = true;
  g.add(m);
  return m;
}

/** The skeleton in numbers: a parts list (half extents and rest position) plus
 *  the joints that tie each part to the torso, all in metres. */
function critterShape(kind) {
  const dog = kind === 'dog';
  const s = dog ? 1 : 0.72;
  const legHalf = 0.19 * s;
  const legs = [
    { name: 'legFL', at: [0.26 * s, legHalf, 0.11 * s] },
    { name: 'legFR', at: [0.26 * s, legHalf, -0.11 * s] },
    { name: 'legBL', at: [-0.26 * s, legHalf, 0.11 * s] },
    { name: 'legBR', at: [-0.26 * s, legHalf, -0.11 * s] },
  ];
  const parts = [
    { name: 'torso', half: [0.4 * s, 0.15 * s, 0.16 * s], at: [0, 0.46 * s, 0] },
    { name: 'head', half: [0.13 * s, 0.13 * s, 0.13 * s], at: [0.5 * s, 0.6 * s, 0] },
    ...legs.map((l) => ({ ...l, half: [0.05 * s, legHalf, 0.05 * s] })),
    { name: 'tail', half: [0.16 * s, 0.035 * s, 0.035 * s], at: [-0.55 * s, 0.6 * s, 0] },
  ];
  const joints = [
    { a: 'head', b: 'torso', pa: [-0.11 * s, 0, 0], pb: [0.36 * s, 0.1 * s, 0] },
    { a: 'tail', b: 'torso', pa: [0.15 * s, 0, 0], pb: [-0.38 * s, 0.12 * s, 0] },
    ...legs.map((l) => ({
      a: l.name,
      b: 'torso',
      pa: [0, legHalf, 0],
      pb: [l.at[0], -0.08 * s, l.at[2]],
    })),
  ];
  return { s, dog, legHalf, parts, joints };
}

const vec = (a) => ({ x: a[0], y: a[1], z: a[2] });

function critterVisual(color, shape) {
  const { s, dog, legHalf } = shape;
  const dark = dog ? 0x2e2b28 : 0x4a4640;
  const cream = 0xe8eef4;
  const out = new Map();

  for (const p of shape.parts) {
    const g = new THREE.Group();
    if (p.name === 'torso') {
      block(g, color, [0.8 * s, 0.3 * s, 0.32 * s]);
      block(g, color, [0.34 * s, 0.3 * s, 0.34 * s], [0.14 * s, 0.01 * s, 0]);
      block(g, dog ? 0xc2352c : 0x2f5f8a, [0.09 * s, 0.05 * s, 0.34 * s], [0.2 * s, 0.16 * s, 0]); // collar
    } else if (p.name === 'head') {
      block(g, color, [0.24 * s, 0.24 * s, 0.24 * s]);
      block(g, dark, [0.16 * s, 0.12 * s, 0.14 * s], [0.18 * s, -0.04 * s, 0]);
      block(g, dark, [0.07 * s, 0.14 * s, 0.06 * s], [-0.02 * s, 0.18 * s, 0.09 * s]);
      block(g, dark, [0.07 * s, 0.14 * s, 0.06 * s], [-0.02 * s, 0.18 * s, -0.09 * s]);
      block(g, cream, [0.03 * s, 0.05 * s, 0.045 * s], [0.12 * s, 0.04 * s, 0.1 * s]);
      block(g, cream, [0.03 * s, 0.05 * s, 0.045 * s], [0.12 * s, 0.04 * s, -0.1 * s]);
      block(g, 0x1b1d21, [0.05 * s, 0.04 * s, 0.09 * s], [0.15 * s, -0.08 * s, 0]);
    } else if (p.name === 'tail') {
      block(g, color, [0.32 * s, 0.07 * s, 0.07 * s], [-0.05 * s, 0, 0]);
    } else {
      block(g, color, [0.09 * s, legHalf * 2, 0.09 * s]);
      block(g, dark, [0.11 * s, 0.06 * s, 0.13 * s], [0, -legHalf + 0.02 * s, 0.02 * s]);
    }
    mergeStatic(g);
    g.userData.part = p.name;
    out.set(p.name, g);
  }
  return out;
}

/* ------------------------------------------------------------------ critters */

export function createAnimals(scene, { RAPIER, world } = {}) {
  const defs = [
    { kind: 'dog', color: 0xb98a4e, s: 8, speed: 3.0, phase: 0.4, points: 320 },
    { kind: 'dog', color: 0x3f3b36, s: 52, speed: 2.6, phase: 2.1, points: 320 },
    { kind: 'dog', color: 0x8a6a4e, s: 78, speed: 3.3, phase: 4.3, points: 320 },
    { kind: 'cat', color: 0x8b8b86, s: 24, speed: 2.0, phase: 1.2, points: 420 },
    { kind: 'cat', color: 0xc47a3c, s: 63, speed: 1.8, phase: 3.4, points: 420 },
    { kind: 'cat', color: 0x3a3a3c, s: 95, speed: 2.2, phase: 5.0, points: 420 },
  ];

  const animals = defs.map((d, i) => {
    const shape = critterShape(d.kind);
    const meshes = critterVisual(d.color, shape);
    for (const m of meshes.values()) scene.add(m);

    const bodies = new Map();
    const colliders = [];
    for (const p of shape.parts) {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0, -70, 0)
          .setLinearDamping(0.22)
          .setAngularDamping(0.7)
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(p.half[0], p.half[1], p.half[2])
          .setDensity(14)
          .setFriction(0.85)
          .setRestitution(0.12)
          .setCollisionGroups(CRITTER_GROUP)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
        body
      );
      bodies.set(p.name, body);
      colliders.push({ collider, part: p.name });
    }
    // joints want live bodies when they are built: park them once the chain exists
    for (const j of shape.joints) {
      const joint = RAPIER.JointData.spherical(vec(j.pa), vec(j.pb));
      world.createImpulseJoint(joint, bodies.get(j.a), bodies.get(j.b), true);
    }
    for (const body of bodies.values()) body.setBodyType(RAPIER.RigidBodyType.Fixed, true);

    const a = {
      kind: d.kind,
      color: d.color,
      points: d.points,
      s: d.s,
      speed: d.speed,
      phase: d.phase,
      shape,
      meshes,
      bodies,
      colliders,
      hits: 0,
      lastHit: -99,
      gait: i * 1.3,
      wander: 0.3 + (i % 3) * 0.12,
      pauseIn: 3 + (i * 1.7) % 5,
      pauseLeft: 0,
      ease: 1,
      loose: false,
      px: 0,
      pz: 0,
      yaw: 0,
    };
    pose(a, 0, 0);
    sync(a);
    return a;
  });

  const colliderList = [];
  for (const a of animals) {
    for (const c of a.colliders) colliderList.push({ collider: c.collider, critter: a });
  }

  /** Set the whole held animal's transform part by part. */
  function pose(a, bob, yaw) {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    qYaw.setFromAxisAngle(Y_AXIS, yaw);
    for (const p of a.shape.parts) {
      let lx = p.at[0];
      let ly = p.at[1];
      let lz = p.at[2];
      let rz = 0;
      if (p.name.startsWith('leg')) {
        const front = p.name === 'legFL' || p.name === 'legBR';
        rz = Math.sin(a.gait + (front ? 0 : Math.PI)) * 0.72 * a.ease;
        const L = a.shape.legHalf;
        lx = p.at[0] + Math.sin(rz) * L;
        ly = p.at[1] + L - Math.cos(rz) * L;
      }
      qTilt.setFromAxisAngle(Z_AXIS, rz);
      const q = qYaw.clone().multiply(qTilt);
      const body = a.bodies.get(p.name);
      body.setTranslation({ x: a.px + lx * cos - lz * sin, y: ly + bob, z: a.pz + lx * sin + lz * cos }, true);
      body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    }
  }

  function sync(a) {
    for (const [name, body] of a.bodies) {
      const t = body.translation();
      const r = body.rotation();
      const mesh = a.meshes.get(name);
      mesh.position.set(t.x, t.y, t.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  let time = 0;

  function update(dt) {
    time += dt;
    for (const a of animals) {
      if (a.loose) {
        sync(a);
        continue;
      }
      if (a.pauseLeft > 0) {
        a.pauseLeft -= dt;
      } else {
        a.pauseIn -= dt;
        if (a.pauseIn <= 0) {
          a.pauseLeft = 0.5 + Math.random() * 1.4;
          a.pauseIn = 4 + Math.random() * 6;
        }
      }
      const moving = a.pauseLeft <= 0 ? 1 : 0;
      a.ease += (moving - a.ease) * Math.min(1, dt * 6);
      a.gait += dt * a.speed * 3.2 * (0.4 + a.ease * 0.6);
      a.s += a.speed * (0.86 + 0.18 * Math.sin(time * 0.5 + a.phase)) * a.ease * dt;

      const p = sample(a.s);
      const off = Math.sin(time * 0.6 + a.phase) * a.wander;
      a.px = p.x - p.tz * off;
      a.pz = p.z + p.tx * off;
      a.yaw = Math.atan2(-p.tz, p.tx);
      pose(a, Math.abs(Math.sin(a.gait)) * 0.035 * a.ease, a.yaw);
      sync(a);
    }
  }

  /** Knocked flying: every part goes dynamic and the whole animal flails. */
  function launch(a, v) {
    if (a.loose) return false;
    a.loose = true;
    // snap the walk cycle back to the rest pose first: the joints are built for it
    a.ease = 0;
    pose(a, 0, a.yaw);
    const jitter = () => (Math.random() - 0.5) * 1.8;
    for (const [name, body] of a.bodies) {
      body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      const k = name === 'torso' ? 1 : 0.9;
      body.setLinvel(
        { x: v.x * 0.6 * k + jitter(), y: Math.max(1.6, Math.abs(v.y) * 0.35) + 2.0 * k, z: v.z * 0.6 * k + jitter() },
        true
      );
      body.setAngvel({ x: jitter() * 5, y: jitter() * 5, z: jitter() * 5 }, true);
    }
    return true;
  }

  function reset() {
    for (const a of animals) {
      a.loose = false;
      a.hits = 0;
      a.lastHit = -99;
      a.pauseLeft = 0;
      a.pauseIn = 3;
      for (const body of a.bodies.values()) {
        body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        body.setTranslation({ x: 0, y: -70, z: 0 }, true);
      }
      const p = sample(a.s);
      a.px = p.x;
      a.pz = p.z;
      a.yaw = Math.atan2(-p.tz, p.tx);
      pose(a, 0, a.yaw);
      sync(a);
    }
  }

  reset();

  return { update, reset, launch, animals, colliders: colliderList };
}
