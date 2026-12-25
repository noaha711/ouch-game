// Slingshot aiming maths, kept out of the renderer so the shot can be tested on
// its own: drag in, power + yaw + pitch out, or a predicted flight path.
import { CONFIG } from './config.js';

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

/**
 * One axis of the pull, as -1..1. The dead band is what makes a straight shot
 * easy to hold on a phone: a thumb that wanders a few pixels sideways still
 * fires down the middle, and past the band the deflection ramps from zero.
 */
export function pullAxis(unit, dead = 0) {
  const a = Math.abs(clamp(unit, -1, 1));
  const d = clamp(dead, 0, 0.9);
  if (a <= d) return 0;
  return Math.sign(unit) * ((a - d) / (1 - d));
}

/**
 * Turn a thumb drag (screen pixels, back-down positive) into a shot.
 * The finger is the pouch, so the body flies opposite the drag: pull down and
 * left to fire up and right. Length of the drag is power, its direction is aim.
 */
export function aimFromDrag(dx, dy, reach, overrides = null) {
  const cfg = overrides ? { ...CONFIG.launch, ...overrides } : CONFIG.launch;
  const len = Math.hypot(dx, dy);
  // 1.0 is the 100% mark; pulling further still pays up to the over-pull ceiling
  const raw = clamp(len / Math.max(1, reach), 0, cfg.overReach);
  const power = cfg.powerEase === 1 ? raw : Math.pow(raw, cfg.powerEase);
  if (len < 1e-3) return { power, yaw: 0, pitch: cfg.pitchBase, len, aimed: false };

  const ux = dx / len;
  const uy = dy / len;
  const yaw = -pullAxis(ux, cfg.yawDeadzone) * cfg.yawRange;
  const pitch = clamp(
    cfg.pitchBase + pullAxis(uy, cfg.pitchDeadzone) * cfg.pitchSpread,
    cfg.pitchMin,
    cfg.pitchMax
  );
  return { power, yaw, pitch, len, aimed: true };
}

/**
 * The sling's strength on a level: 1 downtown, more where the map is longer.
 * A level with no entry keeps the street's tuned throw.
 */
export function launchScale(levelId) {
  const table = CONFIG.launch.levelSpeed || {};
  return table[levelId] || 1;
}

/** Air drag for a level's flyer. A longer map can ask for a lighter arc; any
 *  level with no entry keeps the street's tuned ragdoll damping. */
export function launchDrag(levelId) {
  const table = CONFIG.launch.levelAirDrag || {};
  const k = table[levelId];
  return typeof k === 'number' ? k : CONFIG.ragdoll.linearDamping;
}

/**
 * Release speed for a given power. The pull spends speed along a power curve, so
 * the whole drag is useful: 10% is a hop that lands in front of the sling, 50% is
 * about halfway down the map and 100% is the far end of it. A straight line put
 * 10% of the drag at a third of the top speed, which reads as a full shot.
 *
 * `scale` is the level's band strength: the water park's sling throws harder
 * because it has a whole park to cross. It scales the top of the band, never the
 * bottom, so the same light pull is the same short hop on every map.
 */
export function aimSpeed(power, scale = 1) {
  const cfg = CONFIG.launch;
  const p = clamp(power, 0, cfg.overReach);
  const curve = cfg.curve ?? 0.8;
  const top = cfg.maxSpeed * scale;
  if (p <= 1) {
    return cfg.minSpeed + (top - cfg.minSpeed) * Math.pow(p, curve);
  }
  const over = clamp((p - 1) / Math.max(1e-6, cfg.overReach - 1), 0, 1);
  const ceiling = (cfg.overSpeed ?? cfg.maxSpeed) * scale;
  return top + (ceiling - top) * Math.pow(over, 0.8);
}

export function aimDirection(yaw, pitch) {
  const cp = Math.cos(pitch);
  return { x: cp * Math.cos(yaw), y: Math.sin(pitch), z: cp * Math.sin(yaw) };
}

/** Where the loaded pouch sits: it swings back with the pull and rises with the aim. */
export function pouchOrigin(power, yaw, pitch) {
  const cfg = CONFIG.launch;
  const o = cfg.origin;
  const pull = power * cfg.pouchPull;
  const lean = pitch - cfg.pitchBase;
  return {
    x: o.x - Math.cos(yaw) * pull,
    y: o.y + lean * 1.5,
    z: o.z - Math.sin(yaw) * pull,
  };
}

/**
 * The flight path the body will take, following the same gravity and linear
 * damping the physics step uses, sampled until it reaches deck height.
 */
export function flightPath(origin, power, yaw, pitch, scale = 1) {
  const g = CONFIG.physics.gravity;
  const speedTable = CONFIG.launch.levelSpeed || {};
  const levelId = Object.keys(speedTable).find((id) => speedTable[id] === scale);
  const k = levelId ? launchDrag(levelId) : CONFIG.ragdoll.linearDamping;
  const speed = aimSpeed(power, scale);
  const dir = aimDirection(yaw, pitch);
  const vx = dir.x * speed;
  const vy = dir.y * speed;
  const vz = dir.z * speed;
  const damped = k > 1e-4;
  const term = damped ? g / k : 0;

  const at = (t) => {
    if (!damped) return { x: origin.x + vx * t, y: origin.y + vy * t + 0.5 * g * t * t, z: origin.z + vz * t };
    const drift = (1 - Math.exp(-k * t)) / k;
    return {
      x: origin.x + vx * drift,
      y: origin.y + term * t + (vy - term) * drift,
      z: origin.z + vz * drift,
    };
  };

  const step = 1 / 120;
  const floor = CONFIG.launch.arcGroundY;
  const maxT = CONFIG.launch.arcMaxTime;
  let t = 0;
  let y = origin.y;
  while (t < maxT) {
    const next = Math.min(t + step, maxT);
    const ny = at(next).y;
    if (ny <= floor) {
      const span = y - ny;
      t += (next - t) * (span > 1e-6 ? clamp((y - floor) / span, 0, 1) : 1);
      break;
    }
    t = next;
    y = ny;
  }
  const end = at(t);
  return { t, x: end.x, z: end.z, at };
}
