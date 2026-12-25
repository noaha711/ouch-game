// Ouch is the meter every lunge spends, so something has to hand it back. On the
// street that job is traffic: a car, a cyclist or a rolling barrel that runs into
// the body hands a point or two over. The water park has no traffic, so there the
// water does it - a belly flop from the top of a tower hurts just as much as a
// wing mirror, and it should count the same way.
import { CONFIG } from './config.js';

/**
 * How much Ouch a splash hands back, from the speed the body entered the water
 * at (metres per second, downward). Slipping in off the edge costs nothing; the
 * harder the drop, the more it hurts.
 */
export function waterOuch(fall, cfg = CONFIG.ouch) {
  const speed = Number(fall) || 0;
  if (speed >= (cfg.waterHardFall ?? 11)) return 2;
  if (speed >= (cfg.waterSoftFall ?? 5)) return 1;
  return 0;
}

/**
 * The inactivity clock. Ten seconds without a lunge, hit or score means the
 * player has stopped playing, so the six-second countdown takes over and then
 * the results screen opens. With Ouch in hand only time on the ground counts:
 * a long flight is the mechanic working, not idling. With no Ouch left the
 * clock runs wherever the body is, because the empty meter no longer ends the
 * run by itself.
 *
 * Pure, and it only reports the clock: the grace timer in the turn loop stays the
 * one and only countdown in the game, so there is nothing to get out of step.
 * Returns `{ time, out }`; `out` latches until the caller records activity to
 * reset it, so the countdown can never restart itself.
 */
export function idleTimer(state = {}, h = 0, cfg = CONFIG.ouch) {
  const ouch = Number(state.ouch) || 0;
  const time = Math.max(0, Number(state.time) || 0);
  const out = !!state.out;
  const step = Number(h) > 0 ? Number(h) : 0;
  if (step === 0) return { ...state, time, out };
  if (ouch > 0 && !state.supported) return { ...state, time, out };
  const next = time + step;
  const limit = cfg.idleSeconds ?? 10;
  // a hair of slack so ten seconds of 60 Hz frames is ten seconds, not ten and a
  // frame: summing 1/60 six hundred times lands a rounding error short of 10
  return { ...state, time: Math.min(next, limit), out: out || next >= limit - 1e-6 };
}

/**
 * The little hop a lunge gives, in m/s of new upward speed.
 *
 * `use` is how many successful lunges this launch has already taken: the first
 * one of a launch is the strongest and every one after it is weaker, so the help
 * fades as the meter does. The fade is geometric and has a floor, which means it
 * is always falling but never reaches zero. That is on purpose for a long refund
 * run: a late swipe that still has a charge answers, it just barely stirs the
 * dust. With no charge left no lunge happens at all, so the extra impulse is 0.
 *
 * Pure, so the feel is pinned by a node test and the numbers live in CONFIG.
 */
export function bounceLift(use, cfg = CONFIG.ouch) {
  const start = Math.max(0, Number(cfg.bounceStart) || 0);
  const floor = Math.max(0, Math.min(start, Number(cfg.bounceFloor) || 0));
  const raw = Number(cfg.bounceFalloff);
  const falloff = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.74;
  const n = Math.max(0, Math.floor(Number(use) || 0));
  const lift = start * Math.pow(falloff, n);
  if (!Number.isFinite(lift)) return floor;
  return Math.max(floor, lift);
}

/**
 * The prior hop sequence for modes outside ordinary free play: water power
 * strokes, vehicles/coasters and special ejectors, Daily Launch and Arena.
 * It reads the same use count so a protected mode keeps its old fade.
 */
export function bounceLiftPreserved(use, cfg = CONFIG.ouch) {
  return bounceLift(use, {
    ...cfg,
    bounceStart: cfg.bounceLegacyStart ?? 2.6,
    bounceFalloff: cfg.bounceLegacyFalloff ?? 0.75,
  });
}

/**
 * How fast something is being driven INTO a surface, in m/s: the part's velocity
 * along the contact normal, which points into the surface. Motion across the
 * surface reads as zero, so sliding along a wall, rolling over the deck or a
 * limb swinging past the floor is not an impact and must not pay.
 */
export function impactSpeedAlong(v, normal) {
  if (!v || !normal) return 0;
  const vx = Number(v.x) || 0;
  const vy = Number(v.y) || 0;
  const vz = Number(v.z) || 0;
  const nx = Number(normal.x) || 0;
  const ny = Number(normal.y) || 0;
  const nz = Number(normal.z) || 0;
  const into = vx * nx + vy * ny + vz * nz;
  return Number.isFinite(into) && into > 0 ? into : 0;
}

/**
 * The same measurement for a Rapier manifold. Its normal runs from the second
 * collider of the pair into the first, and `flipped` says the pair was stored in
 * the reverse of the order it was asked for, so the sign is normalised here
 * instead of at every call site: the answer is always how fast the part is
 * driven into the surface, never out of it.
 */
export function manifoldImpactSpeed(v, normal, flipped = false) {
  if (!normal) return 0;
  if (!flipped) return impactSpeedAlong(v, normal);
  return impactSpeedAlong(v, { x: -normal.x, y: -normal.y, z: -normal.z });
}

/**
 * Ouch handed back for slamming into the level itself: a wall, a kiosk counter,
 * a tower leg or the deck. `closing` is the impact speed along the contact normal
 * (see impactSpeedAlong) and `lastAt` the time of the previous payout, so only a
 * real slam counts and only once per cooldown. A body resting on, rolling over or
 * sliding along the scenery is not an impact and pays nothing, however long it
 * spends there.
 */
export function worldSlamRefund({ closing, now, lastAt, cfg = CONFIG.ouch } = {}) {
  const speed = Number(closing) || 0;
  if (speed < (cfg.worldMinSpeed ?? 2.6)) return 0;
  const since = Number.isFinite(lastAt) ? lastAt : -99;
  if (!Number.isFinite(now) || now - since < (cfg.worldCooldown ?? 1.6)) return 0;
  const refund = Math.round(Number(cfg.worldRefund) || 0);
  return refund > 0 ? refund : 0;
}
