// Hydrant burst helper: pure functions so the headless tests can check the
// low hit → hydrant spray → reachable sign route without a renderer.
//
// A hard, low impact on a hydrant opens its side cap. The water jets across the
// pavement toward the nearest signpost (or the direction the hit came from if
// there is no sign nearby) and shoves everything loose in that fan.

export const HYDRANT = {
  range: 3.6,
  coneDot: 0.3,
  sprayTime: 2.4,
  cooldown: 0.8,
  droplets: 28,
};

/** Unit horizontal direction from a point toward the nearest sign-like prop. */
export function hydrantSprayDir(origin, props, fallback = { x: 1, z: 0 }) {
  let best = null;
  let bestDist = Infinity;
  for (const p of props) {
    if (!p || p.type === 'hydrant' || p.npc || p.traffic || p.kinematic) continue;
    if (!['street', 'sign', 'board', 'newsbox', 'banner'].includes(p.type)) continue;
    const t = p.body.translation();
    const dx = t.x - origin.x;
    const dz = t.z - origin.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.25 || d > HYDRANT.range + 0.8) continue;
    if (d < bestDist) { bestDist = d; best = { x: dx / d, z: dz / d }; }
  }
  if (best) return best;
  const len = Math.hypot(fallback.x || 0, fallback.z || 0);
  return len > 0.001 ? { x: fallback.x / len, z: fallback.z / len } : { x: 1, z: 0 };
}

/** Loose props inside the hydrant's fan, nearest first, with falloff weights. */
export function hydrantTargets(origin, props, dir) {
  const len = Math.hypot(dir.x, dir.z) || 1;
  const nx = dir.x / len;
  const nz = dir.z / len;
  const out = [];
  for (const p of props) {
    if (!p || p.type === 'hydrant' || p.npc || p.traffic || p.kinematic) continue;
    if (p.walk || p.route || p.craneBall) continue;
    if (!p.boxes && !p.radius) continue;
    const t = p.body.translation();
    if (t.y > 3.4) continue;
    const dx = t.x - origin.x;
    const dz = t.z - origin.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.2 || d > HYDRANT.range) continue;
    const ux = dx / d;
    const uz = dz / d;
    const dot = ux * nx + uz * nz;
    if (dot < HYDRANT.coneDot) continue;
    out.push({ prop: p, dist: d, dx: ux, dz: uz, dot, falloff: 1 - (d / HYDRANT.range) * 0.65 });
  }
  out.sort((a, b) => a.dist - b.dist);
  return out;
}

/** Impulse size for one target: enough to topple a sign or skitter a chair. */
export function hydrantImpulse(target, rank = 1, speed = 8) {
  let mass = 1;
  try { mass = target.prop.body.mass() || 1; } catch { mass = 1; }
  const floor = target.prop.type === 'street' || target.prop.type === 'sign' ? 1.9 : 0.9;
  const push = Math.min(8.5, Math.max(floor, mass * 2.2));
  return push * target.falloff * (0.9 + Math.min(2, rank) * 0.35 + Math.min(0.5, speed * 0.02));
}

/** Apply the whole burst: choose the fan toward the nearest sign (or the hit
 *  direction), then push and tip every loose target in it. Returns the fan and
 *  targets so the browser can draw the water and tests can check the chain. */
export function applyHydrantBurst(origin, props, fallbackDir, rank = 1, speed = 8) {
  const dir = hydrantSprayDir(origin, props, fallbackDir);
  const targets = hydrantTargets(origin, props, dir);
  for (const t of targets) {
    const m = t.prop.body.mass() || 1;
    const k = hydrantImpulse(t, rank, speed);
    const p = t.prop.body.translation();
    t.prop.body.applyImpulseAtPoint(
      { x: t.dx * k, y: 0.16 * k, z: t.dz * k },
      { x: p.x, y: p.y + Math.min(1.0, 0.45 + 0.22 * m), z: p.z },
      true
    );
  }
  return { dir, targets };
}
