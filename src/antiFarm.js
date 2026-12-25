// Phase 3 — shared rules for anti-farming and level bounds.
//
// Kept as pure functions so the same decision the game makes on every frame
// can also be tested against real physics without booting the renderer.

/**
 * What kind of idle the body is in, or null when it is actively playing.
 *
 * `water` is the basin under the pelvis (or null on dry land). While a body is
 * in water and not steering or spending a swim kick, the current or buoyancy
 * may keep it moving, but that movement is not the player's: it scores nothing.
 * On dry land, a held/perched body and a body lying still are both idle.
 */
export function scoreIdleKind({
  speed = 0,
  supportGap = Infinity,
  groundGap = 1.9,
  pelvisY = 0,
  water = null,
  waterActive = false,
  waterKicked = false,
  idleSpeed = 0.85,
  submergedDepth = 0.25,
} = {}) {
  const v = Number.isFinite(speed) ? Math.abs(speed) : 0;
  if (water) {
    if (!waterActive && !waterKicked) {
      const depth = water.surface != null ? water.surface - pelvisY : 0;
      return depth > submergedDepth ? 'submerged' : 'floating';
    }
    return null;
  }
  if (v < idleSpeed) {
    if (supportGap <= groundGap) return pelvisY > 2.2 ? 'perched' : 'stationary';
    return 'idle';
  }
  return null;
}

/** A prop that is carried by the water, not a vehicle the body is being dragged by. */
export function isWaterCurrentProp(prop) {
  return !!(prop && (prop.riverFloat || prop.waterCurrent || prop.waterDrift || prop.floating));
}

/**
 * Drag points need a real traffic contact by an active body on dry land.
 * Floating/submerged/stationary/perched bodies and water-current props never pay.
 */
export function canScoreDrag(prop, { idle = null, inWater = false } = {}) {
  if (!prop || !prop.traffic) return false;
  if (idle || inWater) return false;
  if (isWaterCurrentProp(prop)) return false;
  return true;
}

/**
 * True when a point is outside the playable level.
 * Rectangular fields use their rectangle; the theme park uses its circular fence.
 */
export function outsideBounds(pos, field, { circle = null, margin = 0 } = {}) {
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return true;
  if (circle) {
    return Math.hypot(pos.x - circle.x, pos.z - circle.z) > circle.radius + margin;
  }
  if (!field) return false;
  return (
    pos.x < field.xMin - margin || pos.x > field.xMax + margin ||
    pos.z < field.zMin - margin || pos.z > field.zMax + margin
  );
}
