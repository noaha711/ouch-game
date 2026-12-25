// Airborne pose: where the arms, legs and head should point while the body is in
// the air, and how the player's thumb bends that pose.
//
// The ragdoll is real physics, so this does not teleport anything: it answers
// "which way should this bone point right now?" and ragdoll.js servos each limb
// toward that answer with a torque. The joints still limit the swing, collisions
// still interrupt it and gravity still owns the flight.
//
// The pose has three jobs:
//   1. read the flight. A slow lob is a loose sprawl, a 30 m/s shot is a dive:
//      arms swept back along the body, legs together behind.
//   2. read the thumb. Push left and the leading arm reaches across, the other
//      arm flies out as a counterweight and the legs scissor. Push up and both
//      arms go overhead, reaching. Push down and the arms open wide as a brake.
//   3. never look frozen. A small, fast flutter rides on every bone, scaled by
//      speed and damped when the player is deliberately posing, so a body in
//      still air still trembles like it is being dragged through it.

import { worldAxes } from './airControl.js';

const UP = { x: 0, y: 1, z: 0 };
const limbAxis = { x: 0, y: -1, z: 0 }; // a bone points down its own -Y

const len = (v) => Math.hypot(v.x, v.y, v.z) || 1;
/** Rodrigues: rotate `v` about a unit `axis` by `a` radians. */
const rotateAbout = (v, axis, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = cross(axis, v);
  const d = dot(axis, v) * (1 - c);
  return {
    x: v.x * c + k.x * s + axis.x * d,
    y: v.y * c + k.y * s + axis.y * d,
    z: v.z * c + k.z * s + axis.z * d,
  };
};
const unit = (v) => {
  const l = len(v);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const mix = (a, b, t) => a + (b - a) * t;
const add = (...vs) => vs.reduce((a, v) => ({ x: a.x + v.x, y: a.y + v.y, z: a.z + v.z }), { x: 0, y: 0, z: 0 });
const scale = (v, k) => ({ x: v.x * k, y: v.y * k, z: v.z * k });
/** Exponential approach, frame-rate independent. */
const approach = (now, want, dt, tau) => now + (want - now) * (1 - Math.exp(-dt / Math.max(0.0001, tau)));
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1)));
  return t * t * (3 - 2 * t);
};

export function createAirPose(CONFIG) {
  const cfg = CONFIG.airPose;
  let t = 0;
  // smoothed pose drivers: the thumb and the flight style both ease in
  let sx = 0;
  let sy = 0;
  let dive = 0;
  let tuck = 0;
  let engage = 0; // 0 = free windmill, 1 = the thumb is holding a shape
  const out = {
    armUL: { x: 0, y: -1, z: 0 },
    armUR: { x: 0, y: -1, z: 0 },
    armLL: { x: 0, y: -1, z: 0 },
    armLR: { x: 0, y: -1, z: 0 },
    thighL: { x: 0, y: -1, z: 0 },
    thighR: { x: 0, y: -1, z: 0 },
    shinL: { x: 0, y: -1, z: 0 },
    shinR: { x: 0, y: -1, z: 0 },
    head: { x: 0, y: 0, z: 1 },
    spine: { x: 0, y: 1, z: 0 },
    // readouts, for the diagnostics panel and the tests
    steer: { x: 0, y: 0 },
    style: 'spread',
  };

  /**
   * One step. `ctx` is what the frame knows:
   *   dt      seconds since the last call
   *   speed   length of the body's velocity, m/s
   *   vel     the body's velocity, world
   *   steer   { x, y } screen stick, x right, y down, both -1..1, or null
   *   yaw     camera yaw, so screen-right is the player's right
   */
  function update(dt, ctx) {
    const step = Math.max(0, Math.min(0.05, Number(dt) || 0));
    t += step;
    const speed = Math.max(0, Number(ctx.speed) || 0);

    // --- what the thumb is asking for -------------------------------------
    const stx = ctx.steer ? Math.max(-1, Math.min(1, ctx.steer.x || 0)) : 0;
    const sty = ctx.steer ? Math.max(-1, Math.min(1, ctx.steer.y || 0)) : 0;
    const mag = Math.min(1, Math.hypot(stx, sty));
    sx = approach(sx, stx, step, cfg.steerEase);
    sy = approach(sy, sty, step, cfg.steerEase);
    engage = approach(engage, smoothstep(0, 0.55, mag), step, cfg.steerEase);

    // --- how the flight itself should look ---------------------------------
    dive = approach(dive, smoothstep(cfg.diveFrom, cfg.diveTo, speed), step, cfg.styleEase);
    // tuck: slow and stalling rides knees-up, a fast shot stays long. A body
    // still climbing on a weak shot tucks a little early, like a real one.
    const wantTuck = Math.max(
      1 - smoothstep(cfg.tuckFrom, cfg.tuckTo, speed),
      0.4 * Math.max(0, Math.min(1, ctx.rise || 0)) * (1 - dive)
    );
    tuck = approach(tuck, wantTuck, step, cfg.styleEase);

    // --- the frame the pose is built in ------------------------------------
    const vel = ctx.vel || { x: 0, y: 0, z: 0 };
    const axis = worldAxes(ctx.yaw || 0);
    const screenRight = { x: axis.right.x, y: 0, z: axis.right.z };
    const screenUp = { x: 0, y: 1, z: 0 };
    // the body's own "up" against the airflow, so the pose holds while it spins
    const flow = speed > cfg.flowSpeed ? unit(vel) : { x: 0, y: 0, z: 1 };
    let bodyUp = add(screenUp, scale(flow, -dot(screenUp, flow)));
    bodyUp = len(bodyUp) < 0.2 ? screenRight : unit(bodyUp);
    const worldUp = bodyUp;
    // The pose rides partly on the body's own up axis, so a tumbling flyer holds
    // its shape instead of straining every joint against the world.
    if (ctx.up) {
      const riding = unit(add(scale(bodyUp, 1 - cfg.rideWithBody), scale(ctx.up, cfg.rideWithBody)));
      if (len(riding) > 0.3) bodyUp = riding;
    }
    const bodySide = unit(cross(flow, bodyUp));
    // the hinge every elbow and knee bends around: across the body, level with it
    const hinge = bodySide;

    // --- the arms ----------------------------------------------------------
    // Per-character flight flavour from CHARACTER_MOVES.flight.
    const f = ctx.flight || {};
    const fRate = f.spin ?? 1;
    const fFlutter = f.flutter ?? 1;
    const armSwing = f.armSwing ?? 0;
    const legKick = f.legKick ?? 0;
    // base: a loose sprawl that leans into a swept-back dive as speed climbs
    const lift = mix(0.62, 0.06, dive) - sy * 0.95 + tuck * 0.25 + (f.lift ?? 0);
    const outW = (mix(1.0, 0.42, dive) + Math.max(0, sy) * 0.4 - Math.max(0, -sy) * 0.35 + Math.abs(sx) * 0.2)
      * (f.spread ?? 1);
    const back = mix(-0.12, -1.0, dive) - Math.max(0, sy) * 0.45 + (f.sweep ?? 0);

    for (const side of [0, 1]) {
      const sideSign = side === 0 ? 1 : -1;
      const asym = side === 0 ? (f.asymL ?? 0) : (f.asymR ?? 0);
      // A turn is a bank: the arm on the side being pushed drops and sweeps
      // across, the far arm lifts and opens out as the counterweight. Two arms
      // moving opposite ways is what reads as a turn instead of a wave.
      const drag = sx * sideSign;
      const swing = Math.sin(t * cfg.flutterRate * 0.9 * fRate + side * 2.4 + 0.5) * armSwing;
      const arm = unit(add(
        scale(bodyUp, lift - drag * 0.6 + asym + swing),
        scale(bodySide, sideSign * outW + drag * 0.15 + asym * 0.5),
        scale(flow, back - drag * 0.2 - Math.abs(asym) * 0.25)
      ));
      const flutter = cfg.armFlutter * (0.35 + speed / cfg.flutterSpeed) * (1 - engage * 0.8) * fFlutter;
      const wob = Math.sin(t * cfg.flutterRate * fRate + side * 2.1) * flutter;
      const armFinal = unit(add(arm, scale(cross(arm, bodyUp), wob)));
      out[side === 0 ? 'armUL' : 'armUR'] = armFinal;

      // The elbow is a hinge: the forearm is the arm's own direction turned about
      // the lateral axis, so the bend is always a bend and never a broken pose.
      const bend = mix(mix(0.6, 0.28, dive), 1.35, tuck) + engage * 0.3 + (f.elbowBend ?? 0);
      const wobE = Math.sin(t * cfg.flutterRate * fRate * 1.23 + side * 1.4) * flutter * 0.7;
      const elbowDir = rotateAbout(armFinal, hinge, bend + wobE);
      out[side === 0 ? 'armLL' : 'armLR'] = unit(elbowDir);
    }

    // --- the legs ----------------------------------------------------------
    // a long, slightly open trail; knees come up when the body is slow or braking
    const kick = Math.max(0, sy) * 0.55 + tuck * 0.9;
    const legLift = mix(-0.55, -0.12, dive) + kick + Math.abs(sx) * 0.15 + (f.legLift ?? 0);
    const legSpread = (mix(0.42, 0.16, dive) - kick * 0.15) * (f.legSpread ?? 1);
    for (const side of [0, 1]) {
      const sideSign = side === 0 ? 1 : -1;
      // the legs scissor against the thumb so the whole body reads as one move
      const scissor = sx * sideSign * 0.8;
      const kickWave = Math.sin(t * cfg.flutterRate * 0.8 * fRate + side * 2.8 + 1.1) * legKick;
      const leg = unit(add(
        scale(flow, -1 + tuck * 0.75),
        scale(bodyUp, legLift + scissor * 0.35 + kickWave),
        scale(bodySide, sideSign * legSpread),
        scale(screenRight, scissor * 0.5)
      ));
      const flutter = cfg.legFlutter * (0.3 + speed / cfg.flutterSpeed) * (1 - engage * 0.75) * fFlutter;
      const wob = Math.sin(t * cfg.flutterRate * fRate * 0.87 + side * 3.0) * flutter;
      const legFinal = unit(add(leg, scale(cross(leg, bodyUp), wob)));
      out[side === 0 ? 'thighL' : 'thighR'] = legFinal;

      // the knee is the same hinge in the other direction: the heel comes back
      const kneeBend = mix(mix(0.45, 0.2, dive), 1.3, tuck) + Math.max(0, sy) * 0.45 + (f.knee ?? 0)
        + Math.sin(t * cfg.flutterRate * fRate * 1.11 + side * 0.9 + 0.4) * (f.legKick ?? 0) * 0.35;
      const wobS = Math.sin(t * cfg.flutterRate * fRate * 1.11 + side * 0.9) * flutter * 0.8;
      const shinDir = rotateAbout(legFinal, hinge, -(kneeBend + wobS));
      out[side === 0 ? 'shinL' : 'shinR'] = unit(shinDir);
    }

    // --- head and spine ----------------------------------------------------
    // the head looks down the flight path and leans into the drag
    out.head = unit(add(
      scale(flow, mix(0.55, 0.85, dive)),
      scale(bodyUp, mix(0.45, -0.25, dive) + (f.headUp ?? 0)),
      scale(screenRight, sx * 0.5),
      scale(bodyUp, -sy * 0.25)
    ));
    // The spine banks with the thumb, which is what sells the turn, and pitches
    // into the flight as it speeds up: a body at 28 m/s lies along its own path
    // instead of sailing upright. That single lean is what makes a dive a dive.
    out.spine = unit(add(
      scale(bodyUp, 1 - dive * 0.78),
      scale(flow, dive * 0.95 + sy * 0.15),
      scale(screenRight, sx * 0.35)
    ));

    // The pelvis leans the whole body into the flight. The torso joint can only
    // bend 30-45 degrees, so a dive that lives only in the spine reads as an
    // upright body with a hollow back; the hip has to go first, like a real one.
    out.pelvis = dive > 0.02
      ? unit(add(scale(worldUp, 1 - dive * 0.8), scale(flow, dive * 0.9)))
      : null;

    out.steer.x = sx;
    out.steer.y = sy;
    out.style = dive > 0.55 ? 'dive' : tuck > 0.5 ? 'tuck' : 'spread';
    return out;
  }

  /** Which way this bone points right now, in the bone's own frame. */
  out.limbAxis = limbAxis;
  return { update, bones: out };
}

export { limbAxis };
