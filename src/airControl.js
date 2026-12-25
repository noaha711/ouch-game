// Steering a flyer in the air.
//
// The rule the whole thing has to obey: this is a nudge on a ragdoll, not a
// flight stick. So the maths is deliberately narrow - a deadzone so a resting
// thumb does nothing, a hard cap on the speed the push alone can build, and no
// braking of any kind. The sling decides where the shot goes; the thumb only
// argues with it, and the ragdoll keeps tumbling, spinning and bouncing all the
// way in because the push is spread evenly over every body.
//
// Pure functions, so the behaviour can be pinned in a node test without a
// browser, a physics world or a device.

/**
 * How far the thumb has to travel for a full stick, in CSS pixels.
 *
 * The rule is a share of the screen's short edge, which is right on a phone:
 * the same thumb, the same feel, whatever the device. Past a point that stops
 * being true — on a 7.6" inner display 15% is 123 px, more than a thumb can
 * reach without lifting its heel, so a player could never ask for a full lean.
 * The radius is therefore clamped to a hand's range, and the ring drawn under
 * the thumb is sized from the same number: the picture always shows the truth.
 */
export const STICK_MIN_RADIUS = 48;
export const STICK_MAX_RADIUS = 84;

export function stickRadius(shortEdge, fraction) {
  return Math.max(STICK_MIN_RADIUS, Math.min(STICK_MAX_RADIUS, shortEdge * fraction));
}

/** Screen offset from where the thumb landed, as a -1..1 stick, deadzone and all. */
export function stickVector(dx, dy, radiusPx, deadzone = 0.14) {
  const r = Math.max(1, radiusPx);
  let x = (Number(dx) || 0) / r;
  let y = (Number(dy) || 0) / r;
  const len = Math.hypot(x, y);
  if (len > 1) {
    // a thumb dragged past the ring still only means "this way, fully"
    x /= len;
    y /= len;
  }
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return { x: 0, y: 0 };
  // rescale past the deadzone so the first deliberate millimetre already steers
  const k = (mag - deadzone) / (1 - deadzone) / mag;
  return { x: x * k, y: y * k };
}

/** Where the camera is looking, as ground axes: screen-right and screen-forward. */
export function worldAxes(yaw) {
  const fx = Math.cos(yaw);
  const fz = Math.sin(yaw);
  return { right: { x: -fz, z: fx }, forward: { x: fx, z: fz } };
}

/**
 * A stick position as a world direction on the ground plane. Pushing up means
 * "away from me", which is toward the prize; pushing right means the right of
 * the screen, whatever way the camera happens to be facing.
 */
export function steerDir(x, y, yaw) {
  const { right, forward } = worldAxes(yaw);
  // screen up is negative dy, and forward is away from the camera
  let dx = right.x * x + forward.x * -y;
  let dz = right.z * x + forward.z * -y;
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return { x: 0, z: 0 };
  return { x: dx / len, z: dz / len };
}

/**
 * The delta-v one step of steering is allowed to add.
 *
 * `velocity` here is the thumb's own record of what it has already added, not
 * the body's - so the stick is a velocity offset the player is steering: it
 * chases the direction being pushed at `accel`, and its length can never pass
 * `maxSpeed`. That one rule gives all four directions full authority (forward
 * extends the shot, back holds it short, sideways crosses the lane) without ever
 * letting the thumb out-run the sling or shove the ragdoll around weightlessly.
 *
 * Reversing has to be paid for, too: pushing back first spends the existing
 * lean cancelling it, then builds the other way, so the body slows and turns
 * instead of snapping between directions.
 *
 * `strength` is how far the stick is pushed: a half stick asks for half the
 * offset at half the rate, so a small correction stays small.
 */
export function assistDelta(velocity, dirX, dirZ, dt, accel, maxSpeed, strength = 1) {
  const step = Math.max(0, Math.min(0.1, Number(dt) || 0));
  const lean = Math.max(0, Math.min(1, Number(strength) || 0));
  if (lean <= 0) return { x: 0, z: 0 };
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-6) return { x: 0, z: 0 };
  const ux = dirX / len;
  const uz = dirZ / len;
  const budgetX = Number(velocity?.x) || 0;
  const budgetZ = Number(velocity?.z) || 0;
  // where the stick would like the offset to be, and how far that is from here
  const cap = maxSpeed * lean;
  const gapX = ux * cap - budgetX;
  const gapZ = uz * cap - budgetZ;
  const gap = Math.hypot(gapX, gapZ);
  if (gap < 1e-6) return { x: 0, z: 0 };
  const k = Math.min(accel * lean * step, gap);
  if (k <= 0) return { x: 0, z: 0 };
  return { x: (gapX / gap) * k, z: (gapZ / gap) * k };
}

/**
 * The thumb stick itself: a ring that appears under the thumb and a knob that
 * follows it. It is a readout, not a hit target - the whole screen is the input,
 * so nothing here needs to be aimed at.
 */
export function createAirStick({ label = 'STEER' } = {}) {
  if (typeof document === 'undefined') return null;
  const el = document.createElement('div');
  el.className = 'air-stick hidden';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <div class="air-stick-ring"></div>
    <div class="air-stick-cross" aria-hidden="true"></div>
    <div class="air-stick-knob"></div>
    <span class="air-stick-label">${label}</span>
  `;
  document.body.appendChild(el);
  const knob = el.querySelector('.air-stick-knob');
  let shown = false;
  let lastKnob = '';
  let lastRadius = 0;

  /** The ring is the stick's real radius, at whatever size the frame has now. */
  function sizeTo(radius) {
    const r = Math.max(24, Math.round(radius));
    if (r === lastRadius) return;
    lastRadius = r;
    el.style.width = `${r * 2}px`;
    el.style.height = `${r * 2}px`;
    el.style.margin = `${-r}px 0 0 ${-r}px`;
  }

  return {
    /** centred on the thumb, or on the bottom of the screen for a keyboard */
    show(x, y, vx = 0, vy = 0, radius = 66) {
      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(y)}px`;
      sizeTo(radius);
      const k = `${vx.toFixed(2)}:${vy.toFixed(2)}@${lastRadius}`;
      if (k !== lastKnob) {
        lastKnob = k;
        // full deflection parks the knob's edge against the ring, so the knob
        // and the input agree on what "all the way" looks like
        const travel = Math.max(12, lastRadius - 26);
        knob.style.transform = `translate(-50%, -50%) translate(${Math.round(vx * travel)}px, ${Math.round(vy * travel)}px)`;
      }
      if (!shown) {
        shown = true;
        el.classList.remove('hidden');
      }
    },
    hide() {
      if (!shown) return;
      shown = false;
      el.classList.add('hidden');
    },
  };
}
