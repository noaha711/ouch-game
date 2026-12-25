// Life in a body that is down.
//
// PAIN never freezes a body. Once the character is on the ground it stays a live
// ragdoll: it twitches, tries to push itself up on one arm, gives up, and
// complains. This module is that layer. It writes no transform and plays no
// animation — every beat is an impulse or a torque on the existing ragdoll
// bodies, so Rapier still owns the pose, the joints keep their limits and the
// body stays collidable.
//
// It only runs when the body is genuinely down and slow, so it can never fight a
// flight, a lunge or a tumble. `pain` is 0..1 and comes from the injuries the
// launch has already caused: a body with three broken bones twitches harder,
// tries to get up more and groans more than one that has just landed.
//
// The module returns events instead of playing sound itself, so the caller owns
// the mix: { type: 'groan' | 'collapse' | 'spasm', level }.

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Limbs a body clutches when it hurts. The head and the spine are in the list
// because a person in pain moves them too: a head lolls, a chest hitches.
const TWITCH = ['armLL', 'armLR', 'shinL', 'shinR', 'thighL', 'thighR', 'head', 'torso'];
// The whole body jerks on every third twitch, so a spasm is not only a limb.
const JOLT = ['pelvis', 'torso', 'head'];

/** Rotate a vector by a quaternion, the same way the ragdoll does. */
function qRot(q, v) {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + (q.y * tz - q.z * ty),
    y: v.y + q.w * ty + (q.z * tx - q.x * tz),
    z: v.z + q.w * tz + (q.x * ty - q.y * tx),
  };
}

export function createFloorLife(CONFIG) {
  const cfg = CONFIG.floorLife;
  let still = 0;
  let settle = 0;
  let nextSpasm = 0;
  let nextPush = 0;
  let nextLook = 0;
  let nextGroan = 0;
  let nextWake = 0;
  let lastStartle = -99;
  let push = null;        // { phase, t, arm, level } while a get-up attempt runs
  let roll = null;        // { t, dir, axis, nudged } while the body turns over
  let nextRoll = 0;
  let lookTarget = null;  // where the head is being turned, in the world
  let rig = null;         // the ragdoll from the last frame, for a forced roll
  let twitches = 0;
  let groans = 0;
  let pushes = 0;
  let rolls = 0;
  let looks = 0;

  function reset() {
    still = 0;
    settle = 0;
    nextSpasm = 0;
    nextPush = 0;
    nextLook = 0;
    nextGroan = 0;
    nextWake = 0;
    lastStartle = -99;
    push = null;
    roll = null;
    nextRoll = 0;
    lookTarget = null;
    twitches = 0;
    groans = 0;
    pushes = 0;
    rolls = 0;
    looks = 0;
  }

  /** A gap that shortens as the body hurts more: calm bodies twitch rarely. */
  function gap(range, pain) {
    const [lo, hi] = range;
    return rnd(lo, hi) * (1 - pain * 0.55);
  }

  /** A velocity servo on one body: it asks for a speed, not a shove. */
  function servoY(part, targetVy, gain, dt) {
    if (!part) return;
    const m = part.body.mass();
    if (!m) return;
    const v = part.body.linvel();
    part.body.applyImpulse({ x: 0, y: m * (targetVy - v.y) * gain * dt, z: 0 }, true);
  }

  /** An angular servo about the body's own X: a pitch, not a spin. */
  function servoPitch(part, targetWx, gain, dt) {
    if (!part) return;
    const m = part.body.mass();
    if (!m) return;
    const w = part.body.angvel();
    part.body.applyTorqueImpulse({ x: m * (targetWx - w.x) * gain * dt, y: 0, z: 0 }, true);
  }

  /** One sharp twitch in one limb. The joint limits still decide where it goes. */
  function spasm(ragdoll, pain) {
    const name = pick(TWITCH);
    const part = ragdoll.bodies.get(name);
    if (!part) return;
    const m = part.body.mass();
    if (!m) return;
    const k = cfg.spasmTorque * m * (0.5 + pain * 1.5);
    part.body.applyTorqueImpulse(
      { x: rnd(-k, k), y: rnd(-k, k) * 0.35, z: rnd(-k, k) },
      true
    );
    // a twitch that only spins a limb reads as a glitch; a little lift on the
    // same part reads as a flinch
    part.body.applyImpulse({ x: 0, y: m * cfg.spasmLift * (0.4 + pain), z: 0 }, true);
    twitches += 1;
    // every third twitch takes the whole body with it, so the body on the road
    // is never only a leg moving
    if (twitches % 3 === 0) {
      const side = Math.random() < 0.5 ? -1 : 1;
      for (const joltName of JOLT) {
        const jolt = ragdoll.bodies.get(joltName);
        if (!jolt) continue;
        const jm = jolt.body.mass();
        if (!jm) continue;
        jolt.body.applyImpulse(
          { x: side * jm * cfg.spasmJolt * 0.5, y: jm * cfg.spasmJolt, z: 0 },
          true
        );
        jolt.body.applyTorqueImpulse({ x: 0, y: 0, z: -side * jm * cfg.spasmTorque }, true);
      }
    }
  }

  /**
   * A real attempt to get up on one arm.
   *
   * Four beats, and the body never actually stands: the hand plants under the
   * chest, the chest and head come up, it holds there shaking, then the arm
   * gives way and the body goes back down. The pelvis stays on the floor the
   * whole time, which is what makes it read as a hurt person and not a recovery.
   */
  function startPush(ragdoll, pain) {
    push = { phase: 'plant', t: 0, arm: Math.random() < 0.5 ? 'L' : 'R', level: pain };
    pushes += 1;
  }

  function stepPush(ragdoll, dt) {
    if (!push) return null;
    push.t += dt;
    const torso = ragdoll.bodies.get('torso');
    const head = ragdoll.bodies.get('head');
    const upper = ragdoll.bodies.get(`armU${push.arm}`);
    const lower = ragdoll.bodies.get(`armL${push.arm}`);
    const g = cfg.pushGain;

    if (push.phase === 'plant') {
      // the hand comes under the chest and takes the weight
      servoY(lower, -cfg.pushPress, g, dt);
      servoPitch(upper, -cfg.pushPitch * 0.6, g, dt);
      if (push.t >= cfg.pushPlant) {
        push.phase = 'lift';
        push.t = 0;
      }
    } else if (push.phase === 'lift') {
      // the chest and head come up, the planted hand presses down
      servoY(torso, cfg.pushRise, g, dt);
      servoY(head, cfg.pushRise * 0.8, g, dt);
      servoY(lower, -cfg.pushPress, g, dt);
      servoPitch(torso, -cfg.pushPitch, g, dt);
      if (push.t >= cfg.pushLiftTime) {
        push.phase = 'hold';
        push.t = 0;
      }
    } else if (push.phase === 'hold') {
      // up on one arm, shaking, and looking around
      servoY(torso, cfg.pushRise * 0.3, g, dt);
      servoPitch(torso, -cfg.pushPitch * 0.35, g, dt);
      // the tremor: a small random torque, so the arm is not a statue
      if (torso && torso.body.mass()) {
        const m = torso.body.mass();
        torso.body.applyTorqueImpulse({ x: rnd(-m, m) * 0.02, y: 0, z: rnd(-m, m) * 0.02 }, true);
      }
      if (push.t >= cfg.pushHoldTime) {
        push.phase = 'drop';
        push.t = 0;
      }
    } else {
      // the arm gives way and the body goes back down
      servoY(torso, -cfg.pushRise * 0.5, g, dt);
      servoY(head, -cfg.pushRise * 0.4, g, dt);
      servoPitch(upper, cfg.pushPitch * 0.8, g, dt);
      if (push.t >= cfg.pushDropTime) {
        const level = push.level;
        push = null;
        return { type: 'collapse', level };
      }
    }
    return null;
  }

  /**
   * A roll onto the side.
   *
   * The body turns about its own long axis — the line from the pelvis to the
   * head — so it tips from its back onto a shoulder and stays there. A small
   * sideways push goes with it, so the body also shifts a little instead of
   * spinning on one spot. The axis is read from the body as it lies, so the roll
   * works whichever way the launch left it.
   */
  function startRoll(ragdoll, pain = 0.5) {
    const pelvis = ragdoll.bodies.get('pelvis');
    const head = ragdoll.bodies.get('head');
    if (!pelvis || !head) return;
    const a = pelvis.body.translation();
    const b = head.body.translation();
    let ax = b.x - a.x;
    let ay = b.y - a.y;
    let az = b.z - a.z;
    const len = Math.hypot(ax, ay, az);
    if (len < 0.05) return;
    ax /= len;
    ay /= len;
    az /= len;
    roll = { t: 0, dir: Math.random() < 0.5 ? -1 : 1, axis: { x: ax, y: ay, z: az }, nudged: false, level: pain };
    rolls += 1;
  }

  function stepRoll(ragdoll, dt) {
    if (!roll) return null;
    roll.t += dt;
    const { axis, dir } = roll;
    const target = cfg.rollSpeed * dir;
    // every part turns together: a torque on the trunk alone is fought by the
    // limbs lying on the road, and the body only rocks instead of rolling
    for (const part of ragdoll.parts) {
      const m = part.body.mass();
      if (!m) continue;
      const w = part.body.angvel();
      const along = w.x * axis.x + w.y * axis.y + w.z * axis.z;
      const k = m * (target - along) * cfg.rollGain * dt;
      part.body.applyTorqueImpulse({ x: axis.x * k, y: axis.y * k, z: axis.z * k }, true);
    }
    // one lift and one sideways push at the start: a body on the road has to
    // come off the surface for a beat before it can turn over, and the push
    // moves it off the spot it was lying on
    if (!roll.nudged) {
      roll.nudged = true;
      const side = { x: -axis.z * dir, y: 0, z: axis.x * dir };
      for (const name of ['pelvis', 'torso']) {
        const part = ragdoll.bodies.get(name);
        if (!part) continue;
        const m = part.body.mass();
        if (!m) continue;
        part.body.applyImpulse(
          {
            x: side.x * m * cfg.rollPush,
            y: m * cfg.rollLift,
            z: side.z * m * cfg.rollPush,
          },
          true
        );
      }
    }
    if (roll.t >= cfg.rollTurn) {
      const level = roll.level;
      roll = null;
      return { type: 'roll', level };
    }
    return null;
  }

  /**
   * Turn the head toward something, every frame, until it is looking at it.
   *
   * A single shove would snap the head and leave it there; a servo turns it at a
   * speed and stops when the head is on target, so the body reads as watching
   * the wreckage instead of twitching at it.
   */
  function trackHead(ragdoll, at) {
    const head = ragdoll.bodies.get('head');
    if (!head || !at) return false;
    const m = head.body.mass();
    if (!m) return false;
    const t = head.body.translation();
    const dx = at.x - t.x;
    const dz = at.z - t.z;
    if (Math.hypot(dx, dz) < 0.45) return false;
    const want = Math.atan2(dx, dz);
    const fwd = qRot(head.body.rotation(), { x: 0, y: 0, z: 1 });
    const have = Math.atan2(fwd.x, fwd.z);
    let err = want - have;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    const w = head.body.angvel();
    const target = clamp(err, -1.4, 1.4) * cfg.lookServo;
    head.body.applyTorqueImpulse(
      { x: 0, y: (target - w.y * cfg.lookDamp) * m * cfg.lookTorque, z: 0 },
      true
    );
    looks += 1;
    return true;
  }

  /**
   * One frame of a body on the ground.
   *
   * ctx: { ragdoll, time, onGround, pain, lookAt }
   *   lookAt is a function, called only when a new target is due, so the caller
   *   can scan the level for a wreck without paying for it every frame.
   */
  function update(dt, ctx) {
    const events = [];
    const { ragdoll, time, onGround, pain, lookAt } = ctx;
    if (!ragdoll || !onGround) {
      still = 0;
      settle = 0;
      push = null;
      lookTarget = null;
      return events;
    }
    // How long the body has been left alone. Only a real shove resets this — a
    // car, a lunge, a fall — because the body's own twitches must not keep the
    // clock at zero, or the body would never get as far as trying to get up.
    // The pelvis is the test, not the fastest limb: a turning head is not a shove.
    rig = ragdoll;
    const speed = ragdoll.coreSpeeds ? ragdoll.coreSpeeds() : ragdoll.speeds();
    const shoved = speed.linear > cfg.aloneSpeed || speed.angular > cfg.aloneSpin;
    still = shoved ? 0 : still + dt;
    if (still < cfg.settleTime) {
      settle = 0;
      push = null;
      lookTarget = null;
      return events;
    }
    settle = Math.min(1, settle + dt / 0.6);
    const p = clamp(Number(pain) || 0, 0, 1);

    // A body on the deck is still a body: Rapier puts a still island to sleep,
    // and a sleeping body stops reacting to the world. Waking it keeps it live
    // and collidable, which is the whole point of a PAIN body at rest.
    if (time >= nextWake) {
      nextWake = time + cfg.wakeGap;
      for (const part of ragdoll.parts) {
        if (part.body.isSleeping && part.body.isSleeping()) part.body.wakeUp();
      }
    }

    // twitches
    if (time >= nextSpasm) {
      spasm(ragdoll, p);
      nextSpasm = time + gap(p > 0.5 ? cfg.spasmGapHurt : cfg.spasmGap, p);
      events.push({ type: 'spasm', level: p });
    }

    // A get-up attempt, then the collapse. The body tries whenever it has been
    // left alone for a moment, Ouch in hand or not: it never actually stands, so
    // the attempt cannot take the turn away from the player. That is what makes
    // a body you walk away from look alive instead of switched off.
    if (push) {
      const done = stepPush(ragdoll, dt);
      if (done) {
        nextPush = time + gap(cfg.pushGap, p);
        events.push(done);
      }
    } else if (p > cfg.pushPain && still >= cfg.pushStill && time >= nextPush) {
      startPush(ragdoll, p);
      if (push) events.push({ type: 'push', level: p });
    }

    // A roll onto the side now and then, so a body left alone changes position
    // instead of lying in one spot. It never starts while a get-up attempt is
    // running: one thing at a time reads as a person, two at once as a glitch.
    if (nextRoll === 0) nextRoll = time + rnd(cfg.rollGap[0] * 0.45, cfg.rollGap[1] * 0.45);
    if (roll) {
      const done = stepRoll(ragdoll, dt);
      if (done) {
        nextRoll = time + gap(cfg.rollGap, p);
        events.push(done);
      }
    } else if (!push && still >= cfg.pushStill && time >= nextRoll) {
      startRoll(ragdoll, p);
    }

    // the head follows the nearest wreck, or the camera when there is none. The
    // target is re-picked now and then; the turning happens every frame.
    if (time >= nextLook || !lookTarget) {
      nextLook = time + gap(cfg.lookGap, p);
      const at = typeof lookAt === 'function' ? lookAt() : lookAt;
      if (at) lookTarget = { x: at.x, y: at.y, z: at.z };
    }
    if (lookTarget) trackHead(ragdoll, lookTarget);

    // a groan, on its own clock, so the voice never becomes a metronome
    if (p > cfg.groanPain && time >= nextGroan) {
      nextGroan = time + gap(p > 0.5 ? cfg.groanGapHurt : cfg.groanGap, p);
      groans += 1;
      events.push({ type: 'groan', level: p });
    }

    return events;
  }

  /**
   * Something broke close by. A body on the ground flinches at it, turns its
   * head to it and complains: the damage the player caused across the map is
   * noticed by the character, not only by the score. Returns true when the
   * flinch actually happened.
   */
  function startle(at, time, ragdoll) {
    if (!at) return false;
    if (time - lastStartle < cfg.startleGap) return false;
    lastStartle = time;
    // the new wreck is what the body looks at now
    lookTarget = { x: at.x, y: at.y, z: at.z };
    nextLook = time + gap(cfg.lookGap, 0.5);
    if (!ragdoll) return true;
    // a flinch is the head snapping away and the arms pulling in, not a shove:
    // the body is on the floor, and it stays there
    for (const name of ['head', 'armUL', 'armUR', 'armLL', 'armLR']) {
      const part = ragdoll.bodies.get(name);
      if (!part) continue;
      const m = part.body.mass();
      if (!m) continue;
      const k = cfg.spasmTorque * m * 1.6;
      part.body.applyTorqueImpulse({ x: rnd(-k, k), y: rnd(-k, k) * 0.5, z: rnd(-k, k) }, true);
    }
    return true;
  }

  /** Start a roll now. Used by the dev readout, and by the tests. */
  function forceRoll() {
    if (!rig || roll) return false;
    startRoll(rig);
    return !!roll;
  }

  return {
    update,
    startle,
    reset,
    roll: forceRoll,
    state: () => ({
      still: +still.toFixed(2),
      settle: +settle.toFixed(2),
      pushing: !!push,
      phase: push ? push.phase : null,
      arm: push ? push.arm : null,
      rolling: !!roll,
      looking: !!lookTarget,
      twitches,
      groans,
      pushes,
      rolls,
      looks,
    }),
  };
}
