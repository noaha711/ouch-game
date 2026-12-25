// 11-body ragdoll. Cone-limited (per-axis angular limits) generic joints, no self collision.
import { createAirPose } from './airPose.js';

const AXIS = { LinX: 0, LinY: 1, LinZ: 2, AngX: 3, AngY: 4, AngZ: 5 };
const ZERO = { x: 0, y: 0, z: 0 };

/* Quaternion helpers for the authored launcher pose. Rotations are small and
 * local; the anchor is solved rather than approximated, so a posed body is a
 * valid ragdoll the solver can take over without snapping anything apart. */
const qAxis = (x, y, z, a) => {
  const s = Math.sin(a / 2);
  return { x: x * s, y: y * s, z: z * s, w: Math.cos(a / 2) };
};
const qMul = (a, b) => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});
const qRot = (q, v) => {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
};
const RAGDOLL_GROUP = 0x00020005; // membership: hero ragdoll, filter: world + npc ragdolls
const NPC_RAGDOLL_GROUP = 0x00040003; // membership: npc ragdoll, filter: world + hero
export { NPC_RAGDOLL_GROUP };

// Local standing pose, relative to the pelvis centre.
const PART_DEFS = [
  { name: 'pelvis', at: { x: 0, y: 0, z: 0 }, half: { x: 0.17, y: 0.12, z: 0.11 } },
  { name: 'torso', at: { x: 0, y: 0.3, z: 0 }, half: { x: 0.19, y: 0.18, z: 0.12 } },
  { name: 'head', at: { x: 0, y: 0.61, z: 0 }, half: { x: 0.115, y: 0.115, z: 0.115 } },
  { name: 'armUL', at: { x: 0.25, y: 0.28, z: 0 }, half: { x: 0.055, y: 0.15, z: 0.055 } },
  { name: 'armLL', at: { x: 0.25, y: -0.01, z: 0 }, half: { x: 0.05, y: 0.14, z: 0.05 } },
  { name: 'armUR', at: { x: -0.25, y: 0.28, z: 0 }, half: { x: 0.055, y: 0.15, z: 0.055 } },
  { name: 'armLR', at: { x: -0.25, y: -0.01, z: 0 }, half: { x: 0.05, y: 0.14, z: 0.05 } },
  { name: 'thighL', at: { x: 0.11, y: -0.29, z: 0 }, half: { x: 0.075, y: 0.19, z: 0.075 } },
  { name: 'shinL', at: { x: 0.11, y: -0.67, z: 0 }, half: { x: 0.065, y: 0.19, z: 0.065 } },
  { name: 'thighR', at: { x: -0.11, y: -0.29, z: 0 }, half: { x: 0.075, y: 0.19, z: 0.075 } },
  { name: 'shinR', at: { x: -0.11, y: -0.67, z: 0 }, half: { x: 0.065, y: 0.19, z: 0.065 } },
];

// Loose enough to fold, flop and windmill like a PAIN body, tight enough that the
// joints never twist into broken-looking poses. X/Y stay narrow on the elbows and
// knees (a hinge does not bend sideways), the bend axis keeps a wide arc.
const JOINT_DEFS = [
  { a: 'pelvis', b: 'torso', anchorA: { x: 0, y: 0.12, z: 0 }, anchorB: { x: 0, y: -0.18, z: 0 },
    limits: { AngX: [-0.55, 0.55], AngY: [-0.7, 0.7], AngZ: [-0.78, 0.78] } },
  { a: 'torso', b: 'head', anchorA: { x: 0, y: 0.18, z: 0 }, anchorB: { x: 0, y: -0.13, z: 0 },
    limits: { AngX: [-0.75, 0.75], AngY: [-1.05, 1.05], AngZ: [-1.15, 1.15] } },
  { a: 'torso', b: 'armUL', anchorA: { x: 0.19, y: 0.13, z: 0 }, anchorB: { x: -0.06, y: 0.15, z: 0 },
    limits: { AngX: [-1.15, 1.15], AngY: [-1.3, 1.3], AngZ: [-2.3, 2.3] } },
  { a: 'armUL', b: 'armLL', anchorA: { x: 0, y: -0.15, z: 0 }, anchorB: { x: 0, y: 0.14, z: 0 },
    limits: { AngX: [-0.22, 0.22], AngY: [-0.22, 0.22], AngZ: [-2.45, 2.45] } },
  { a: 'torso', b: 'armUR', anchorA: { x: -0.19, y: 0.13, z: 0 }, anchorB: { x: 0.06, y: 0.15, z: 0 },
    limits: { AngX: [-1.15, 1.15], AngY: [-1.3, 1.3], AngZ: [-2.3, 2.3] } },
  { a: 'armUR', b: 'armLR', anchorA: { x: 0, y: -0.15, z: 0 }, anchorB: { x: 0, y: 0.14, z: 0 },
    limits: { AngX: [-0.22, 0.22], AngY: [-0.22, 0.22], AngZ: [-2.45, 2.45] } },
  { a: 'pelvis', b: 'thighL', anchorA: { x: 0.11, y: -0.1, z: 0 }, anchorB: { x: 0, y: 0.19, z: 0 },
    limits: { AngX: [-0.85, 0.85], AngY: [-0.7, 0.7], AngZ: [-1.85, 1.85] } },
  { a: 'thighL', b: 'shinL', anchorA: { x: 0, y: -0.19, z: 0 }, anchorB: { x: 0, y: 0.19, z: 0 },
    limits: { AngX: [-0.16, 0.16], AngY: [-0.16, 0.16], AngZ: [-2.35, 2.35] } },
  { a: 'pelvis', b: 'thighR', anchorA: { x: -0.11, y: -0.1, z: 0 }, anchorB: { x: 0, y: 0.19, z: 0 },
    limits: { AngX: [-0.85, 0.85], AngY: [-0.7, 0.7], AngZ: [-1.85, 1.85] } },
  { a: 'thighR', b: 'shinR', anchorA: { x: 0, y: -0.19, z: 0 }, anchorB: { x: 0, y: 0.19, z: 0 },
    limits: { AngX: [-0.16, 0.16], AngY: [-0.16, 0.16], AngZ: [-2.35, 2.35] } },
];

/*
 * Segments the box bones do not cover.
 *
 * The eleven bodies stop at the wrist and the ankle, but the model does not: a
 * hand hangs 15 cm past the forearm box and a shoe reaches 15 cm in front of the
 * shin. Left alone those are the parts of the character that pass through walls,
 * crates and each other. Rather than grow the limb boxes (which would make the
 * arms and legs collide like breeze blocks) each one gets a second, slimmer
 * collider riding on the same body — no new body, no new joint, so the ragdoll
 * keeps its ten constraints and its tuned fold, flail, tumble and landing.
 *
 * Density is a fraction of the body's: a hand is roughly a third of a forearm
 * and a foot a third of a shin, and a full-weight block out there would swing
 * the limb like a hammer and change how the character flies.
 */
const SEGMENT_COLLIDERS = [
  // The arm artwork now hangs on its real shoulder and elbow anchors, so the
  // hand box sits on the palm centre (slightly outboard, not 3 cm inboard).
  // Same size, same density, same body; only its lateral fit follows the art.
  { on: 'armLL', at: { x: 0.006, y: -0.226, z: 0.016 }, half: { x: 0.054, y: 0.073, z: 0.046 }, radius: 0.030, density: 0.30 },
  { on: 'armLR', at: { x: -0.006, y: -0.226, z: 0.016 }, half: { x: 0.054, y: 0.073, z: 0.046 }, radius: 0.030, density: 0.30 },
  { on: 'shinL', at: { x: 0, y: -0.148, z: 0.136 }, half: { x: 0.072, y: 0.066, z: 0.088 }, radius: 0.034, density: 0.32 },
  { on: 'shinR', at: { x: 0, y: -0.148, z: 0.136 }, half: { x: 0.072, y: 0.066, z: 0.088 }, radius: 0.034, density: 0.32 },
];

export { PART_DEFS, JOINT_DEFS };

const JOINT_OF = new Map(JOINT_DEFS.map((j) => [j.b, j]));
// parents before children: each body is solved against the one already placed
const POSE_ORDER = ['torso', 'head', 'armUL', 'armLL', 'armUR', 'armLR', 'thighL', 'shinL', 'thighR', 'shinR'];

export function createRagdoll(RAPIER, world, CONFIG, group = RAGDOLL_GROUP, options = {}) {
  const cfg = CONFIG.ragdoll;
  // the hero carries the hand and foot colliders; the crowd does not need them
  // and 145 rigs times four would be pure broad-phase cost
  const segments = options.segments !== false;
  const bodies = new Map();
  const parts = [];
  const joints = [];

  for (const def of PART_DEFS) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(def.at.x, def.at.y, def.at.z)
        .setLinearDamping(cfg.linearDamping)
        .setAngularDamping(cfg.angularDamping)
        .setCcdEnabled(cfg.ccd !== false)
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(def.half.x, def.half.y, def.half.z)
        .setDensity(cfg.density)
        .setFriction(cfg.friction)
        // the low friction always wins, so the slide feels the same everywhere
        .setFrictionCombineRule(
          cfg.frictionCombine === 'min'
            ? RAPIER.CoefficientCombineRule.Min
            : RAPIER.CoefficientCombineRule.Average
        )
        .setRestitution(cfg.restitution)
        .setCollisionGroups(group)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      body
    );
    const part = {
      name: def.name,
      body,
      collider,
      colliders: [collider],
      home: { ...def.at },
      half: { ...def.half },
      prev: { x: 0, y: 0, z: 0 },
    };
    if (segments) {
      for (const seg of SEGMENT_COLLIDERS) {
        if (seg.on !== def.name) continue;
        const r = seg.radius || 0;
        const desc = r > 0
          ? RAPIER.ColliderDesc.roundCuboid(
            Math.max(0.005, seg.half.x - r),
            Math.max(0.005, seg.half.y - r),
            Math.max(0.005, seg.half.z - r),
            r
          )
          : RAPIER.ColliderDesc.cuboid(seg.half.x, seg.half.y, seg.half.z);
        const extra = world.createCollider(
          desc
            .setTranslation(seg.at.x, seg.at.y, seg.at.z)
            .setDensity(cfg.density * seg.density)
            .setFriction(cfg.friction)
            .setFrictionCombineRule(
              cfg.frictionCombine === 'min'
                ? RAPIER.CoefficientCombineRule.Min
                : RAPIER.CoefficientCombineRule.Average
            )
            .setRestitution(cfg.restitution)
            .setCollisionGroups(group)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          body
        );
        part.colliders.push(extra);
        part.segments = part.segments || [];
        part.segments.push({ at: { ...seg.at }, half: { ...seg.half } });
      }
    }
    bodies.set(def.name, part);
    parts.push(part);
  }

  for (const def of JOINT_DEFS) {
    const mask = RAPIER.JointAxesMask.LinX | RAPIER.JointAxesMask.LinY | RAPIER.JointAxesMask.LinZ;
    const data = RAPIER.JointData.generic(def.anchorA, def.anchorB, { x: 1, y: 0, z: 0 }, mask);
    const joint = world.createImpulseJoint(data, bodies.get(def.a).body, bodies.get(def.b).body, true);
    const scale = CONFIG.ragdoll.limitScale ?? 1;
    if (scale > 0) {
      for (const [axis, range] of Object.entries(def.limits)) {
        joint.rawSet.jointSetLimits(joint.handle, AXIS[axis], range[0] * scale, range[1] * scale);
      }
    }
    joints.push(joint);
  }

  const ROT = { x: 0, y: 0, z: 0, w: 1 };
  let lastPose = null;
  let releaseSerial = 0;
  let lastRelease = null;

  /* ---- airborne pose servo ------------------------------------------------
   * Each bone is asked to point somewhere in the world (src/airPose.js). The
   * servo below is what makes that real: it measures the angle between the bone
   * as it is and the bone as it should be, asks for the angular velocity that
   * closes that angle, and hands it to Rapier as a torque. The joint cones still
   * limit the swing, collisions still interrupt it and the pelvis keeps its own
   * tumble, because the parent's spin is fed forward into every target. */
  const airPose = createAirPose(CONFIG);
  const BONE_AXIS = {
    // a bone hangs down its own -Y; the head looks down +Z, the spine up +Y
    armUL: { x: 0, y: -1, z: 0 }, armUR: { x: 0, y: -1, z: 0 },
    armLL: { x: 0, y: -1, z: 0 }, armLR: { x: 0, y: -1, z: 0 },
    thighL: { x: 0, y: -1, z: 0 }, thighR: { x: 0, y: -1, z: 0 },
    shinL: { x: 0, y: -1, z: 0 }, shinR: { x: 0, y: -1, z: 0 },
    head: { x: 0, y: 0, z: 1 },
    torso: { x: 0, y: 1, z: 0 },
    pelvis: { x: 0, y: 1, z: 0 },
  };
  const BONE_PARENT = {
    torso: 'pelvis', head: 'torso',
    armUL: 'torso', armLL: 'armUL', armUR: 'torso', armLR: 'armUR',
    thighL: 'pelvis', shinL: 'thighL', thighR: 'pelvis', shinR: 'thighR',
  };
  let poseClock = 0;
  let poseRamp = 0;
  let poseHold = 0;
  let launchSpeed = 0;
  // the pose is rebuilt at 60 Hz and reused by the substeps in between: the
  // servo still runs every step, but the shape maths does not
  let poseAccum = 0;
  let poseBones = null;
  // Per-character motion flavour (see CHARACTER_MOVES in src/poses.js).
  let moves = null;
  function setMoves(next) { moves = next || null; }

  /** Swing one bone toward a world direction. `gain` is rad/s per radian. */
  function pointBone(name, target, gain) {
    const part = bodies.get(name);
    if (!part) return;
    const m = part.body.mass();
    if (!m) return;
    const q = part.body.rotation();
    const cur = qRot(q, BONE_AXIS[name]);
    const ax = {
      x: cur.y * target.z - cur.z * target.y,
      y: cur.z * target.x - cur.x * target.z,
      z: cur.x * target.y - cur.y * target.x,
    };
    const s = Math.hypot(ax.x, ax.y, ax.z);
    const ang = Math.atan2(s, cur.x * target.x + cur.y * target.y + cur.z * target.z);
    const parentName = BONE_PARENT[name];
    const pv = parentName ? bodies.get(parentName).body.angvel() : ZERO;
    let tx = pv.x;
    let ty = pv.y;
    let tz = pv.z;
    if (s > 1e-4 && ang > 1e-4) {
      // a bone a long way from its pose comes home fast, a bone nearly there is
      // left alone: that is what keeps the flutter smooth instead of snatching
      const want = Math.min(1, ang) * gain;
      tx += (ax.x / s) * want;
      ty += (ax.y / s) * want;
      tz += (ax.z / s) * want;
    }
    const w = part.body.angvel();
    const k = m * CONFIG.airPose.torque;
    part.body.applyTorqueImpulse(
      { x: (tx - w.x) * k, y: (ty - w.y) * k, z: (tz - w.z) * k },
      true
    );
  }

  /** Place the whole ragdoll at origin, tilted by `angle` around Z and turned by `yaw`. */
  function place(origin, angle, yaw = 0) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const qz = Math.sin(angle / 2);
    const qw = Math.cos(angle / 2);
    const qy = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    const q = {
      x: qy.w * 0 + qy.y * qz,
      y: qy.y * qw,
      z: qy.w * qz - qy.y * 0,
      w: qy.w * qw - qy.y * 0,
    };
    launchSpeed = 0;
    for (const p of parts) {
      const lx = p.home.x * c - p.home.y * s;
      const ly = p.home.x * s + p.home.y * c;
      const lz = p.home.z;
      const x = origin.x + lx * cy + lz * sy;
      const z = origin.z - lx * sy + lz * cy;
      p.body.setTranslation({ x, y: origin.y + ly, z }, false);
      p.body.setRotation(yaw ? q : { x: 0, y: 0, z: qz, w: qw }, false);
      p.body.setLinvel(ZERO, false);
      p.body.setAngvel(ZERO, false);
    }
  }

  /**
   * Place the whole body in an authored pose by forward kinematics.
   *
   * `spec.joints` gives a small rotation per joint in WORLD axes (x = a roll
   * across the body, y = a twist, z = a forward/back swing), applied on top of
   * the parent's orientation. Each child is then slid so its joint anchor sits
   * exactly on the parent's, which is what lets `launch()` take over cleanly:
   * there is no stored error for the solver to blow apart on the first step.
   */
  function pose(spec, origin, angle = 0) {
    const rot = new Map();
    const pos = new Map();
    // `frameYaw` turns the pose's own bend axes with the aiming yoke, so a
    // forward lean and knee bend stay on the rails at any yaw. Poses without it
    // keep the original world-axis behaviour exactly.
    const frameQ = spec.frameYaw ? qAxis(0, 1, 0, spec.frameYaw) : null;
    const frameInv = frameQ ? { x: -frameQ.x, y: -frameQ.y, z: -frameQ.z, w: frameQ.w } : null;
    let qTilt = qAxis(0, 0, 1, angle + (spec.tilt || 0));
    if (frameQ) qTilt = qMul(frameQ, qMul(qTilt, frameInv));
    const qRoot = qMul(qTilt, qAxis(0, 1, 0, spec.yaw || 0));
    pos.set('pelvis', { x: origin.x, y: origin.y, z: origin.z });
    rot.set('pelvis', qRoot);
    for (const name of POSE_ORDER) {
      const joint = JOINT_OF.get(name);
      const rp = rot.get(joint.a);
      const pp = pos.get(joint.a);
      const s = spec.joints ? spec.joints[name] : null;
      let q = rp;
      if (s) {
        let d = qAxis(0, 0, 1, s.z || 0);
        if (s.y) d = qMul(d, qAxis(0, 1, 0, s.y));
        if (s.x) d = qMul(d, qAxis(1, 0, 0, s.x));
        if (frameQ) d = qMul(frameQ, qMul(d, frameInv));
        q = qMul(d, rp);
      }
      const aW = qRot(rp, joint.anchorA);
      const bW = qRot(q, joint.anchorB);
      pos.set(name, { x: pp.x + aW.x - bW.x, y: pp.y + aW.y - bW.y, z: pp.z + aW.z - bW.z });
      rot.set(name, q);
    }
    for (const p of parts) {
      p.body.setTranslation(pos.get(p.name), false);
      p.body.setRotation(rot.get(p.name), false);
      p.body.setLinvel(ZERO, false);
      p.body.setAngvel(ZERO, false);
    }
    lastPose = { rot, pos };
  }

  /**
   * Where one joint anchor of the last pose ended up, in the world.
   *
   * This is for aiming only, never for physics: it is how the launcher asks
   * whether the flyer's hands and waist are actually touching its hardware.
   */
  function anchorPoint(name, end, out) {
    if (!lastPose) return out.set(0, 0, 0);
    const joint = JOINT_OF.get(name);
    const p = lastPose.pos.get(name);
    const q = lastPose.rot.get(name);
    const a = qRot(q, end === 'a' ? joint.anchorA : joint.anchorB);
    return out.set(p.x + a.x, p.y + a.y, p.z + a.z);
  }

  /** The far end of a lower arm: where that hand is. */
  function handPoint(side, out) {
    return anchorPoint(side === 0 ? 'armLL' : 'armLR', 'a', out);
  }

  /** The bottom centre of a shoe sole: the contact patch on the deck. */
  function solePoint(side, out) {
    if (!lastPose) return out.set(0, 0, 0);
    const name = side === 0 ? 'shinL' : 'shinR';
    const p = lastPose.pos.get(name);
    const q = lastPose.rot.get(name);
    // foot collider on the shin: centre (-0.148, +0.136), half height 0.066
    const r = qRot(q, { x: 0, y: -0.214, z: 0.136 });
    return out.set(p.x + r.x, p.y + r.y, p.z + r.z);
  }

  /** The top of an upper arm: that shoulder. */
  function shoulderPoint(side, out) {
    return anchorPoint(side === 0 ? 'armUL' : 'armUR', 'b', out);
  }

  /** Read the actual Rapier transforms of every body right now. */
  function samplePose() {
    const out = {};
    for (const p of parts) {
      const t = p.body.translation();
      const r = p.body.rotation();
      out[p.name] = {
        t: { x: t.x, y: t.y, z: t.z },
        r: { x: r.x, y: r.y, z: r.z, w: r.w },
      };
    }
    return out;
  }

  /** Hold an authored pose at the launcher: fixed bodies, joints quiet. */
  function holdPose(spec, origin, angle = 0) {
    for (const p of parts) p.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    pose(spec, origin, angle);
  }

  /** Hold the ragdoll still at the slingshot, keeping joints quiet. */
  function hold(origin, angle) {
    for (const p of parts) p.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    place(origin, angle);
  }

  /** Freeze the body exactly as it lies, keeping its pose: the start of a
   *  carried move (a lift, a chute) that must not snap a tumbling body upright. */
  function freeze() {
    // fixed and inert: a carried body must not shove a prop it is teleported past
    for (const p of parts) {
      p.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
      for (const c of p.colliders) c.setEnabled(false);
    }
  }

  /** Slide a frozen body so its pelvis lands on `at`, as one rigid piece. The
   *  pose is untouched, so a body carried up a shaft stays the shape it was. */
  function carryTo(at) {
    const c = pelvis ? pelvis.body.translation() : null;
    if (!c) return;
    const dx = at.x - c.x;
    const dy = at.y - c.y;
    const dz = at.z - c.z;
    for (const p of parts) {
      const t = p.body.translation();
      p.body.setTranslation({ x: t.x + dx, y: t.y + dy, z: t.z + dz }, true);
      p.body.setLinvel(ZERO, true);
      p.body.setAngvel(ZERO, true);
    }
  }

  /** Parked far out of sight until it is needed (a bystander, a rider): fixed and
   *  with its colliders off, so it costs nothing in the broad phase. */
  function park(origin, angle = 0) {
    for (const p of parts) p.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    place(origin, angle);
    for (const p of parts) for (const c of p.colliders) c.setEnabled(false);
  }

  function setDynamic() {
    for (const p of parts) {
      // Only colliders that actually have a contact pair from the fixed hold
      // are bounced out of the broad phase: that drops cached contacts which
      // would pin a sole, while untouched flight colliders keep their exact
      // baseline solver order and landing distance.
      for (const c of p.colliders) {
        let touching = false;
        try {
          if (world && typeof world.contactPairsWith === 'function') {
            world.contactPairsWith(c, () => { touching = true; });
          }
        } catch (e) { touching = false; }
        if (touching) c.setEnabled(false);
      }
      p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      p.body.wakeUp();
      for (const c of p.colliders) c.setEnabled(true);
    }
  }

  function launch(dir, speed, spin) {
    // The handoff samples the actual final held pose, not the authored spec.
    // Restore exactly that pose after switching body types so no limb jumps.
    const held = samplePose();
    for (const p of parts) {
      p.body.resetForces(true);
      p.body.resetTorques(true);
    }
    // Clear every cached hold: FK pose anchors (solePoint/handPoint), air-pose
    // ramp and the old lastPose references cannot survive into flight.
    lastPose = null;
    poseClock = 0;
    poseRamp = 0;
    poseHold = 0;
    poseAccum = 0;
    poseBones = null;
    setDynamic();
    // Switching Fixed -> Dynamic already keeps the sampled transforms bit for
    // bit. Only restore when a solver version drifts them, so the normal flight
    // stays identical to the baseline instead of paying float round-trip noise.
    for (const p of parts) {
      const s = held[p.name];
      const t = p.body.translation();
      const r = p.body.rotation();
      const drift = Math.max(
        Math.abs(t.x - s.t.x), Math.abs(t.y - s.t.y), Math.abs(t.z - s.t.z),
        Math.abs(r.x - s.r.x), Math.abs(r.y - s.r.y), Math.abs(r.z - s.r.z), Math.abs(r.w - s.r.w)
      );
      if (drift > 1e-6) {
        p.body.setTranslation(s.t, false);
        p.body.setRotation(s.r, false);
        p.body.setLinvel(ZERO, false);
        p.body.setAngvel(ZERO, false);
      }
    }
    launchSpeed = speed;
    // a fresh flight starts its pose from nothing and fades it in: the sling pose
    // is authored, so an instant servo would snatch the arms on frame one
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const dx = dir.x / len;
    const dy = dir.y / len;
    const dz = dir.z / len;
    // tumble about the horizontal axis across the flight path, so spin always reads as a flip
    const ax = -dz;
    const az = dx;
    const axisLen = Math.hypot(ax, az) || 1;
    for (const p of parts) {
      p.body.setLinvel({ x: dx * speed, y: dy * speed, z: dz * speed }, true);
      const jitter = (Math.random() - 0.5) * 2 * CONFIG.ragdoll.launchJitter;
      p.body.setAngvel(
        {
          x: (ax / axisLen) * spin + jitter * 0.6,
          y: jitter * 0.5,
          z: (az / axisLen) * spin + jitter * 0.4,
        },
        true
      );
    }
    releaseSerial += 1;
    lastRelease = { serial: releaseSerial, parts: parts.length, pose: held };
  }

  /** Ground lurch for the Ouch swipe: horizontal world direction + a small hop.
   *  `lift` adds extra upward speed for a deep pool, where the usual hop would
   *  only stir the water. `bounce` is the launch's fading hop: new upward speed
   *  on top of the usual one, cut off at `bounceCap` so it can never stack with
   *  a body that is already climbing. */
  function nudge(dx, dz, scale = 1, lift = 0, bounce = 0) {
    const cfg = CONFIG.ouch;
    const core = bodies.get('pelvis');
    const climb = core ? core.body.linvel().y : 0;
    // The bounce is new upward speed given to every part, so it is measured
    // against a ceiling that already knows how fast the body is climbing and how
    // much the lurch itself is about to add. A body thrown skyward by an
    // explosion, or a spa-jet kick out of the deep pool, therefore gets no
    // bounce on top: this can add a hop, never a second launch.
    const base = Math.max(0, cfg.swipeHop + (Number(lift) || 0));
    const cap = Number.isFinite(cfg.bounceCap) ? cfg.bounceCap : 6.5;
    const room = Math.max(0, cap - Math.max(0, Number(climb) || 0) - base * 1.1 * Math.max(0, scale));
    // the fade is its own speed, not a share of the lunge's power: the first hop
    // is the same whether the swipe itself was the strongest or the weakest
    const extra = Math.min(Math.max(0, Number(bounce) || 0), room);
    for (const p of parts) {
      const m = p.body.mass();
      if (!m) continue;
      const weight = (p.name === 'head' || p.name === 'torso' ? 1.1 : 1) * scale;
      const imp = cfg.swipeImpulse * m * weight;
      p.body.applyImpulse(
        { x: dx * imp, y: base * m * weight + extra * m, z: dz * imp },
        true
      );
      p.body.applyTorqueImpulse(
        { x: -dz * m * cfg.swipeTumble, y: 0, z: dx * m * cfg.swipeTumble },
        true
      );
    }
  }

  /**
   * A small celebration when a landing pays: the arms come up and the head
   * rocks, and nothing else is touched, so the body stays where it landed.
   */
  function cheer() {
    const c = (moves && moves.celebrate) || { kind: 'bothArms', power: 0.9 };
    const kind = c.kind || 'bothArms';
    const k = c.power ?? 0.9;
    const rnd = () => Math.random() - 0.5;
    const hit = (name, tx, ty, tz, lift = 0) => {
      const p = bodies.get(name);
      if (!p) return;
      const m = p.body.mass();
      if (!m) return;
      p.body.applyTorqueImpulse({ x: tx * k * m, y: ty * k * m, z: tz * k * m }, true);
      if (lift) p.body.applyImpulse({ x: 0, y: lift * k * m, z: 0 }, true);
    };
    const arms = (tx, ty, tz, lift, leftZ = 1, rightZ = -1) => {
      hit('armUL', tx, ty, tz * leftZ, lift);
      hit('armUR', tx, ty, tz * rightZ, lift);
      hit('armLL', tx, ty, tz * leftZ * 0.4, 0);
      hit('armLR', tx, ty, tz * rightZ * 0.4, 0);
    };
    if (kind === 'robot') {
      arms(0.15, 0, 0.55, 0.3);
      hit('head', 0, 0.25, 0.15, 0.15);
    } else if (kind === 'strut') {
      arms(0.2, 0.8, 0.55, 0.35);
      hit('torso', 0, 1.3, 0.2, 0.25);
      hit('head', 0, -0.4, 0.2, 0.1);
    } else if (kind === 'spin') {
      arms(0.4, 0, 1.0, 0.55);
      hit('torso', 0, 4.2, 0, 0.4);
      hit('pelvis', 0, 2.0, 0, 0.35);
    } else if (kind === 'flex') {
      hit('armUL', 0.2, 0, 0.8, 0.25);
      hit('armUR', 0.2, 0, -0.8, 0.25);
      hit('armLL', 1.7, 0, 0.5, 0.1);
      hit('armLR', -1.7, 0, -0.5, 0.1);
      hit('torso', -0.4, 0, 0, 0.15);
      hit('head', -0.2, 0, 0, 0.2);
    } else if (kind === 'salute' || kind === 'fistPump') {
      hit(kind === 'salute' ? 'armUR' : 'armUL', 0.4, 0.2, kind === 'salute' ? -1.15 : 1.2, 0.6);
      hit(kind === 'salute' ? 'armLR' : 'armLL', 0.7, 0, kind === 'salute' ? -0.5 : 0.5, 0.15);
      hit(kind === 'salute' ? 'armUL' : 'armUR', 0, 0, kind === 'salute' ? 0.2 : 0.25, 0.2);
      hit('head', kind === 'salute' ? 0.25 : -0.15, 0, 0, 0.15);
    } else if (kind === 'bow') {
      hit('torso', 1.8, 0, 0, 0.1);
      hit('head', 1.1, 0, 0.25, 0.1);
      arms(-0.5, 0, 0.45, 0.15);
    } else if (kind === 'clipboard') {
      hit('armUL', 0.6, 0, 1.0, 0.45);
      hit('armLL', 1.2, 0, 0.4, 0.1);
      hit('armUR', 0, 0, -0.3, 0.2);
      hit('head', 0.45, -0.25, 0, 0.1);
    } else if (kind === 'regal') {
      hit('head', -0.35, -0.25, 0, 0.3);
      arms(-0.15, 0.5, 0.4, 0.25);
      hit('torso', -0.3, 0.4, 0, 0.2);
    } else if (kind === 'briefcase') {
      hit('armUR', 0.3, 0, -0.95, 0.35);
      hit('armLR', 0, 0, -1.5, 0.15);
      hit('armUL', 0, 0, 0.25, 0.2);
      hit('torso', 0.35, -0.3, 0, 0.15);
    } else if (kind === 'rev') {
      hit('armUL', 0.45, 0, 0.85, 0.35);
      hit('armUR', 0.45, 0, -0.85, 0.35);
      hit('armLL', 1.2, 0, 0, 0.1);
      hit('armLR', 1.2, 0, 0, 0.1);
      hit('torso', 0.2, -0.6, 0, 0.3);
    } else if (kind === 'panic') {
      for (const [name, sx] of [['armUL', 1], ['armUR', -1], ['armLL', 1], ['armLR', -1],
        ['thighL', 1], ['thighR', -1], ['shinL', 1], ['shinR', -1]]) {
        hit(name, rnd() * 1.4, rnd() * 1.1, sx * (1.1 + Math.abs(rnd()) * 0.7), 0.55);
      }
      hit('head', rnd() * 0.8, rnd() * 0.8, 0.4, 0.35);
      hit('torso', rnd() * 0.5, rnd() * 1.4, 0, 0.45);
    } else if (kind === 'selfie') {
      hit('armUR', 1.25, 0, -0.55, 0.45);
      hit('armLR', 0.85, 0, -0.3, 0.1);
      hit('head', -0.15, 0.35, 0.25, 0.2);
      hit('armUL', -0.2, 0, 0.55, 0.2);
      hit('torso', 0, 0.7, 0.2, 0.25);
    } else {
      // bothArms: the classic two-fisted cheer
      arms(0.15, 0.15, 0.9, 0.7);
      hit('head', -0.25, 0, 0, 0.25);
    }
  }

  /** Mid-air steering: uniform delta-v on every part so joints stay happy. */
  function pushAir(dvx, dvy, dvz) {
    for (const p of parts) {
      const m = p.body.mass();
      if (!m) continue;
      p.body.applyImpulse({ x: dvx * m, y: dvy * m, z: dvz * m }, true);
    }
  }

  /**
   * Airborne flailing, now a pose instead of a sine wave.
   *
   * `intent` is what the player is doing with a thumb in the air:
   *   { steer: { x, y }, yaw }   x right, y down, both -1..1; null when there is
   *                              no finger down. The pose reads it as a shape:
   *                              reach across, brake wide, scissor the legs.
   * The rest is read from the body itself: how fast it is going decides how much
   * of a sprawl or a dive it flies in, and its velocity sets the axis the pose is
   * built around, so the animation survives a tumble.
   */
  function flail(dt, time, intent = null) {
    const cfg = CONFIG.airPose;
    const step = Math.max(0, Math.min(0.05, Number(dt) || 0));
    poseClock += step;
    poseRamp = Math.min(1, poseRamp + step / Math.max(0.01, cfg.servoRamp));
    if (poseHold > 0) poseHold = Math.max(0, poseHold - step);
    const core = bodies.get('pelvis');
    const v = core ? core.body.linvel() : ZERO;
    const speed = Math.hypot(v.x, v.y, v.z);
    poseAccum += step;
    if (!poseBones || poseAccum >= 1 / 60) {
      poseBones = airPose.update(poseAccum, {
        speed,
        vel: v,
        steer: intent && intent.steer ? intent.steer : null,
        yaw: intent ? intent.yaw || 0 : 0,
        flight: moves && moves.flight ? moves.flight : null,
        rise: Math.max(0, Math.min(1, v.y / 6)),
        // the body's own up axis: the pose turns with the tumble instead of
        // fighting it, so the limbs hold a shape through a spin
        up: core ? qRot(core.body.rotation(), { x: 0, y: 1, z: 0 }) : null,
      });
      poseAccum = 0;
    }
    const bones = poseBones;
    // a crumple owns the limbs for a beat after an impact: this is what lets the
    // body fold over a crate and only then reach back out into the flight
    const live = poseRamp * (poseHold > 0 ? 0.25 : 1);
    const gain = cfg.servo * live;
    if (gain <= 0) return;
    pointBone('armUL', bones.armUL, gain);
    pointBone('armUR', bones.armUR, gain);
    pointBone('armLL', bones.armLL, gain * 1.1);
    pointBone('armLR', bones.armLR, gain * 1.1);
    pointBone('thighL', bones.thighL, gain * 0.9);
    pointBone('thighR', bones.thighR, gain * 0.9);
    pointBone('shinL', bones.shinL, gain);
    pointBone('shinR', bones.shinR, gain);
    pointBone('head', bones.head, cfg.headServo * live);
    pointBone('torso', bones.spine, cfg.spineServo * live);
    // the whole body leans into the flight: weak on purpose, so the launch spin
    // still owns the tumble and the pose only tips it the way a body would fall
    if (bones.pelvis) pointBone('pelvis', bones.pelvis, cfg.pelvisServo * live);
  }

  /** The shape the limbs are being driven into: for diagnostics and tests. */
  function airPoseReadout() {
    return airPose.bones;
  }

  const CURL = { armUL: 0.8, armUR: 0.8, armLL: 1.3, armLR: 1.3, thighL: 0.9, thighR: 0.9, shinL: 1.2, shinR: 1.2, head: 0.7 };

  /** Impact crumple: on a hard hit the arms and legs curl in and the head snaps
   *  down, so the body folds over whatever it just smashed into. */
  function fold(strength = 1) {
    poseHold = Math.max(poseHold, CONFIG.airPose.crumpleHold);
    const spin = CONFIG.ragdoll.foldSpin * Math.max(0, Math.min(2.2, strength));
    for (const part of parts) {
      const k = CURL[part.name];
      if (!k) continue;
      const w = part.body.angvel();
      part.body.setAngvel(
        {
          x: w.x + spin * k * 0.35,
          y: w.y + spin * k * 0.15,
          z: w.z + spin * k,
        },
        true
      );
    }
  }

  /**
   * A collision reaction that knows which part took the hit: a shoulder whips that
   * arm hardest, a knee folds that leg, a head hit snaps the neck and rings the whole
   * body. `dir` is the world direction the body was travelling, so a heavy knock adds
   * a tumble across it instead of a random spin.
   */
  function react(partName, strength = 1, dir = null, twist = 0) {
    const cfg = CONFIG.impact;
    const s = Math.max(0, Math.min(cfg.reactMax, strength));
    if (s <= 0) return;
    poseHold = Math.max(poseHold, CONFIG.airPose.crumpleHold);
    const imp = (moves && moves.impact) || {};
    const curl = imp.curl ?? 1;
    const armK = imp.arm ?? 1;
    const legK = imp.leg ?? 1;
    const headK = imp.head ?? 1;
    const twistK = imp.twist ?? 1;
    const bias = imp.bias ?? 0;
    const spin = CONFIG.ragdoll.foldSpin * s * cfg.reactCurl;
    for (const part of parts) {
      const base = CURL[part.name];
      if (!base) continue;
      const groupK = part.name === 'head' ? headK
        : part.name.startsWith('arm') ? armK
          : part.name.startsWith('thigh') || part.name.startsWith('shin') ? legK : 1;
      const k = base * curl * groupK;
      const focus = part.name === partName ? 1.7 : 0.5;
      const w = part.body.angvel();
      part.body.setAngvel(
        {
          x: w.x + spin * k * focus * 0.35,
          y: w.y + spin * k * focus * 0.15 * twistK + twist * s * k * 0.5 + bias * s * 0.35,
          z: w.z + spin * k * focus,
        },
        true
      );
    }
    // the spine takes the knock too, so a shoulder hit twists the whole body
    const spine = bodies.get('torso');
    if (spine && spine.body.mass()) {
      const w = spine.body.angvel();
      spine.body.setAngvel({ x: w.x + spin * 0.18, y: w.y + twist * s * 0.7, z: w.z + spin * 0.12 }, true);
    }
    if (dir && s > 0.8) {
      const ax = -(dir.z || 0);
      const az = dir.x || 0;
      const len = Math.hypot(ax, az);
      if (len > 0.01) {
        const tumble = spin * cfg.reactTumble * (imp.tumble ?? 1);
        for (const part of parts) {
          const m = part.body.mass();
          if (!m) continue;
          const w = part.body.angvel();
          part.body.setAngvel(
            { x: w.x + (ax / len) * tumble, y: w.y, z: w.z + (az / len) * tumble },
            true
          );
        }
      }
    }
  }

  /**
   * A hard landing's own reaction. The character's landing flavour decides how
   * the limbs flop, kick, tuck or bounce: a skeleton rattles, a racer rolls, a
   * nurse guards her head and a punk lands like a sack of weights. The body is
   * never repositioned; only torque and a small lift are added.
   */
  function land(partName = '', strength = 0.7, surface = 'ground') {
    const l = (moves && moves.landing) || { flop: 0.5, kick: 0.5, roll: 0.1 };
    const s = Math.max(0.2, Math.min(1.5, (Number(strength) || 0.5) * 1.25));
    poseHold = Math.max(poseHold, 0.28);
    const soft = surface === 'water' ? 0.45 : 1;
    const flop = (l.flop ?? 0.5) * s * soft;
    const kick = (l.kick ?? 0.5) * s * soft;
    const roll = (l.roll ?? 0.1) * s;
    const weight = l.weight ?? 1;
    const rnd = () => Math.random() - 0.5;
    const hit = (name, tx, ty, tz, lift = 0) => {
      const p = bodies.get(name);
      if (!p) return;
      const m = p.body.mass();
      if (!m) return;
      p.body.applyTorqueImpulse({ x: tx * m, y: ty * m, z: tz * m }, true);
      if (lift) p.body.applyImpulse({ x: 0, y: lift * m, z: 0 }, true);
    };
    if (l.stiff) {
      hit('armUL', 0, 0, 0.9 * flop, 0);
      hit('armUR', 0, 0, -0.9 * flop, 0);
      hit('thighL', 0, 0, 0.3 * kick, 0);
      hit('thighR', 0, 0, -0.3 * kick, 0);
      hit('torso', 0, 0, 0, 0.15 * s);
      return;
    }
    // arms open and flop, legs kick out; heavy bodies push less and flop more
    hit('armUL', 0.4 * flop + rnd() * 0.5, 0, 2.8 * flop, 0.22 * flop);
    hit('armUR', 0.4 * flop + rnd() * 0.5, 0, -2.8 * flop, 0.22 * flop);
    hit('armLL', 0.9 * flop, 0, 0.9 * flop, 0.08 * flop);
    hit('armLR', 0.9 * flop, 0, -0.9 * flop, 0.08 * flop);
    hit('thighL', -0.3 * kick, 0, 2.1 * kick, 0.12 * kick);
    hit('thighR', -0.3 * kick, 0, -2.1 * kick, 0.12 * kick);
    hit('shinL', 0.8 * kick, 0, 0.7 * kick, 0);
    hit('shinR', 0.8 * kick, 0, -0.7 * kick, 0);
    hit('head', 0.5 * flop + rnd() * 0.3, rnd() * 0.4, roll * 2.0, 0.1 * flop);
    hit('pelvis', rnd() * 0.3, roll * 2.2, 0, 0);
    if (l.side) hit('torso', 0, roll * 3.2, 0, 0);
    if (l.spring) hit('torso', 0, rnd() * 0.3, 0, 0.32 * l.spring * s);
    if (l.weight) {
      for (const n of ['armUL', 'armUR', 'thighL', 'thighR']) hit(n, 0, 0, 0, -0.02 * weight * s);
    }
    if (l.tuck) {
      hit('thighL', 1.5 * s, 0, 0.4, 0);
      hit('thighR', 1.5 * s, 0, -0.4, 0);
      hit('shinL', -1.2 * s, 0, 0, 0);
      hit('shinR', -1.2 * s, 0, 0, 0);
      hit('torso', -0.9 * s, 0, 0, 0);
    }
    if (l.brace) {
      hit('armUL', -0.6, 0, 1.1, 0);
      hit('armUR', -0.6, 0, -1.1, 0);
      hit('torso', -0.5, 0, 0, 0.1);
    }
    if (l.protect) {
      hit('armLL', 1.5, 0, 0.6, 0);
      hit('armLR', 1.5, 0, -0.6, 0);
      hit('head', 0.9, 0, 0, 0);
    }
    if (l.chest) {
      hit('torso', -0.9, 0, 0, 0.15);
      hit('head', -0.5, 0, 0, 0.1);
    }
    if (l.graceful) {
      hit('armUL', -0.4, 0, 1.4, 0.05);
      hit('armUR', -0.2, 0, -0.8, 0.05);
      hit('thighL', -0.4, 0, 0.7, 0);
      hit('thighR', -0.4, 0, -0.2, 0);
    }
    if (l.briefcase) {
      hit('armUR', -0.5, 0, 1.5 * flop, 0.1);
      hit('armLR', 0, 0, 1.8 * flop, 0);
    }
    if (l.pose) {
      hit('armUR', 1.0, 0, 0.6, 0.1);
      hit('armLR', 0.9, 0, 0, 0);
    }
    if (l.rattle) {
      for (const n of ['armUL', 'armUR', 'armLL', 'armLR', 'thighL', 'thighR', 'shinL', 'shinR']) {
        hit(n, rnd() * 1.6 * s, rnd() * 0.8 * s, rnd() * 1.8 * s, 0);
      }
    }
  }

  /** Lying hurt on the deck: small random twitches in the limbs. */
  const writheLimbs = [
    { name: 'shinL', p: 0.0, rate: 9 }, { name: 'shinR', p: 2.4, rate: 8.2 },
    { name: 'armLL', p: 1.1, rate: 11 }, { name: 'armLR', p: 3.6, rate: 10.4 },
    { name: 'thighL', p: 0.6, rate: 7 }, { name: 'thighR', p: 3.0, rate: 7.6 },
    { name: 'head', p: 1.8, rate: 6.2 }, { name: 'torso', p: 0.3, rate: 5.4 },
  ];

  function writhe(dt, time) {
    for (const l of writheLimbs) {
      const part = bodies.get(l.name);
      if (!part) continue;
      const m = part.body.mass();
      if (!m) continue;
      const speed = l.name === 'torso' || l.name === 'head' ? 1.1 : 2.4;
      const target = {
        x: Math.sin(time * l.rate + l.p) * speed,
        y: Math.cos(time * l.rate * 0.7 + l.p) * speed * 0.3,
        z: Math.cos(time * l.rate * 0.9 + l.p * 1.3) * speed,
      };
      const w = part.body.angvel();
      const g = m * 0.02;
      part.body.applyTorqueImpulse(
        { x: (target.x - w.x) * g, y: (target.y - w.y) * g, z: (target.z - w.z) * g },
        true
      );
    }
  }

  function speeds() {
    let linear = 0;
    let angular = 0;
    for (const p of parts) {
      const v = p.body.linvel();
      linear = Math.max(linear, Math.hypot(v.x, v.y, v.z));
      const w = p.body.angvel();
      angular = Math.max(angular, Math.hypot(w.x, w.y, w.z));
    }
    return { linear, angular };
  }

  function clampSpeeds() {
    const maxL = CONFIG.ragdoll.maxLinearSpeed;
    const maxA = CONFIG.ragdoll.maxAngularSpeed;
    for (const p of parts) {
      const v = p.body.linvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (sp > maxL) {
        const k = maxL / sp;
        p.body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, false);
      }
      const w = p.body.angvel();
      const sa = Math.hypot(w.x, w.y, w.z);
      if (sa > maxA) {
        const k = maxA / sa;
        p.body.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, false);
      }
    }
  }

  function snapshot() {
    for (const p of parts) {
      const v = p.body.linvel();
      p.prev.x = v.x;
      p.prev.y = v.y;
      p.prev.z = v.z;
    }
  }

  const pelvis = bodies.get('pelvis');
  const ownColliders = new Set(parts.flatMap((p) => p.colliders.map((c) => c.handle)));
  const supportRay = { origin: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: -1, z: 0 } };

  /**
   * How far the pelvis is above whatever is holding it up. A roof, a car bonnet,
   * a crate and the pavement all answer the same way; empty air answers Infinity.
   * Own limbs are filtered out, so a dangling foot never counts as the floor.
   * This is the real "grounded" test: height above sea level is meaningless on a
   * 27 m hotel roof.
   */
  function supportGap(worldRef = world, maxDistance = 3.4) {
    const p = pelvis.body.translation();
    supportRay.origin.x = p.x;
    supportRay.origin.y = p.y - 0.02;
    supportRay.origin.z = p.z;
    const ray = new RAPIER.Ray(supportRay.origin, supportRay.dir);
    // solid: true so a pelvis already inside a collider reads as grounded instead
    // of reporting Infinity through the body it is stuck in
    const hit = worldRef.castRay(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      (collider) => !ownColliders.has(collider.handle)
    );
    return hit ? hit.timeOfImpact : Infinity;
  }

  /** True when the pelvis centre sits inside another collider: a wall, a truck
   *  bed, a roof slab. A body lying on a surface has its pelvis above it, so a
   *  small probe ball only touches when the body truly is in the geometry. Own
   *  limbs are ignored, and so is empty air. */
  const insideProbe = RAPIER.Ball ? new RAPIER.Ball(0.07) : null;
  const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
  function insideSolid(worldRef = world) {
    if (!worldRef || !worldRef.intersectionsWithShape || !insideProbe) return false;
    const p = pelvis.body.translation();
    let hit = false;
    try {
      worldRef.intersectionsWithShape(p, UPRIGHT, insideProbe, (collider) => {
        if (ownColliders.has(collider.handle)) return true;
        hit = true;
        return false;
      });
    } catch (e) { return false; }
    return hit;
  }

  return {
    parts,
    bodies,
    joints,
    place,
    pose,
    samplePose,
    releaseState: () => lastRelease,
    holdPose,
    anchorPoint,
    handPoint,
    solePoint,
    shoulderPoint,
    // the arm's bone lengths, so the launcher can solve for a hand target
    armLength: { upper: 0.3, lower: 0.28 },
    hold,
    freeze,
    carryTo,
    park,
    setDynamic,
    launch,
    launchSpeed: () => launchSpeed,
    nudge,
    pushAir,
    flail,
    airPose: airPoseReadout,
    cheer,
    setMoves,
    fold,
    react,
    land,
    writhe,
    speeds,
    clampSpeeds,
    snapshot,
    pelvisPos: () => pelvis.body.translation(),
    supportGap,
    insideSolid,
    // the torso alone: a twitching hand should not count as "still moving"
    coreSpeeds: () => {
      const v = pelvis.body.linvel();
      const w = pelvis.body.angvel();
      return { linear: Math.hypot(v.x, v.y, v.z), angular: Math.hypot(w.x, w.y, w.z) };
    },
    pelvisLinvel: () => pelvis.body.linvel(),
  };
}
