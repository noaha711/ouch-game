// How hard did the body hit that? One number, from the closing speed, what it hit
// and which body part did the hitting, then binned into four tiers. Kept pure so the
// tiers can be checked without a physics world.
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Hard metal and brick hit back harder than cardboard and cloth.
const HARDNESS = {
  car: 1.25,
  vehicle: 1.25,
  dumpster: 1.2,
  wreckingBall: 1.3,
  hydrant: 1.2,
  lamp: 1.15,
  window: 1.15,
  billboard: 1.15,
  mailbox: 1.1,
  tree: 1.1,
  planter: 1,
  barrier: 1,
  bench: 0.95,
  bin: 0.95,
  barrel: 0.9,
  boom: 0.9,
  crate: 0.85,
  bike: 0.7,
  chair: 0.6,
  cone: 0.5,
  canopy: 0.4,
  parasol: 0.4,
  npc: 0.2,
};

// The head is the star of a wreck: it reads much harder than an elbow.
const PART_WEIGHT = {
  head: 1.3,
  torso: 1,
  pelvis: 0.95,
  armUL: 0.8,
  armUR: 0.8,
  armLL: 0.7,
  armLR: 0.7,
  thighL: 0.85,
  thighR: 0.85,
  shinL: 0.75,
  shinR: 0.75,
};

const TIERS = ['light', 'medium', 'heavy', 'extreme'];
const RANK = { light: 0, medium: 1, heavy: 2, extreme: 3 };

export function hardness(type) {
  return HARDNESS[type] ?? 1;
}

export function partWeight(name) {
  return PART_WEIGHT[name] ?? 1;
}

export function tierRank(tier) {
  return RANK[tier] ?? 0;
}

export function tiers() {
  return TIERS.slice();
}

/** Closing speed between two moving things, from their last-step velocities. */
export function closingSpeed(a, b) {
  const ax = a && Number.isFinite(a.x) ? a.x : 0;
  const ay = a && Number.isFinite(a.y) ? a.y : 0;
  const az = a && Number.isFinite(a.z) ? a.z : 0;
  const bx = b && Number.isFinite(b.x) ? b.x : 0;
  const by = b && Number.isFinite(b.y) ? b.y : 0;
  const bz = b && Number.isFinite(b.z) ? b.z : 0;
  return Math.hypot(ax - bx, ay - by, az - bz);
}

/**
 * Impact strength: 1.0 is a solid hit at the reference speed on an average prop with
 * the torso. A light prop gives way instead of stopping you, so it tops out lower.
 */
export function impactStrength({ speed = 0, type = null, part = 'torso', mass = 0, reference = 9 } = {}) {
  if (!Number.isFinite(speed) || speed <= 0) return 0;
  const massFactor = mass > 0 ? clamp(Math.sqrt(mass / 8), 0.75, 1.3) : 1;
  const raw = (speed / reference) * hardness(type) * partWeight(part) * massFactor;
  return clamp(raw, 0, 2.4);
}

export function impactTier(strength) {
  if (!Number.isFinite(strength)) return 'light';
  if (strength >= 1.75) return 'extreme';
  if (strength >= 1.1) return 'heavy';
  if (strength >= 0.55) return 'medium';
  return 'light';
}
