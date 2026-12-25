// Phase 8 development-only dead-stop tracker.
//
// A player can come to rest in a place with no meaningful target within reach:
// no movable prop, explosive, breakable, bystander or vehicle. This module
// records those stops by 2.5 m cell and reports the cells where the same dead
// stop happened more than once. It is plain data with no DOM, save or wallet
// access, so it can be driven by the diagnostics panel or by a unit test.
import { kindOf } from '../breakable.js';

/** A prop worth stopping for: something the player can hit, move or break. */
export function isMeaningfulProp(prop) {
  if (!prop || !prop.home || !prop.home.pos) return false;
  if (prop.npc || prop.traffic) return true;
  if (prop.interactive || prop.explosive) return true;
  if (kindOf(prop.type) || prop.breakable) return true;
  if (prop.bonus && !prop.kinematic) return true;
  return false;
}

/** Distance from a point to a prop's approximate AABB. */
export function propDistance(prop, x, y, z) {
  const h = prop.home && prop.home.pos ? prop.home.pos : prop.pos;
  if (!h) return Infinity;
  const half = prop.half || {};
  const dx = Math.max(0, Math.abs(x - h.x) - (Math.abs(half.x) || 0.3));
  const dy = Math.max(0, Math.abs(y - h.y) - (Math.abs(half.y) || 0.3));
  const dz = Math.max(0, Math.abs(z - h.z) - (Math.abs(half.z) || 0.3));
  return Math.hypot(dx, dy, dz);
}

/** Nearest meaningful thing around a point, or { distance: Infinity }. */
export function nearestMeaningful(level, x, y, z) {
  let best = { id: null, type: null, distance: Infinity };
  const props = level && Array.isArray(level.props) ? level.props : [];
  for (const prop of props) {
    if (!isMeaningfulProp(prop)) continue;
    const distance = propDistance(prop, x, y, z);
    if (distance < best.distance) {
      best = { id: prop.id || null, type: prop.type || null, distance };
    }
  }
  return best;
}

/**
 * Record dead-stop cells for the current session.
 * `reach` is the distance (metres) below which a stop is considered covered.
 * `minCount` is how many repeated stops make a cell worth reporting.
 */
export function createStopCoverage({ cellSize = 2.5, reach = 8, minCount = 2 } = {}) {
  const bins = new Map();

  function record({ level = 'unknown', x = 0, y = 0, z = 0, kind = 'stationary', nearestDistance = Infinity, nearestType = null, nearestId = null, at = Date.now() } = {}) {
    if (![x, y, z].every(Number.isFinite)) return null;
    const cx = Math.round(x / cellSize);
    const cz = Math.round(z / cellSize);
    const key = `${level}|${cx}|${cz}`;
    let bin = bins.get(key);
    if (!bin) {
      bin = { key, level, cx, cz, count: 0, x: 0, y: 0, z: 0, kind, nearestDistance: Infinity, nearestType: null, nearestId: null, firstAt: at, lastAt: at };
      bins.set(key, bin);
    }
    bin.count += 1;
    bin.x += x;
    bin.y += y;
    bin.z += z;
    bin.kind = kind;
    bin.lastAt = at;
    if (Number.isFinite(nearestDistance) && nearestDistance < bin.nearestDistance) {
      bin.nearestDistance = nearestDistance;
      bin.nearestType = nearestType;
      bin.nearestId = nearestId;
    }
    return { key, level, x: +(bin.x / bin.count).toFixed(2), y: +(bin.y / bin.count).toFixed(2), z: +(bin.z / bin.count).toFixed(2), count: bin.count, nearestDistance: Number.isFinite(bin.nearestDistance) ? +bin.nearestDistance.toFixed(2) : null };
  }

  function list({ level = null, minCount: mc = minCount, minDistance: md = reach } = {}) {
    const rows = [];
    for (const bin of bins.values()) {
      if (level && bin.level !== level) continue;
      rows.push({
        key: bin.key,
        level: bin.level,
        x: +(bin.x / bin.count).toFixed(2),
        y: +(bin.y / bin.count).toFixed(2),
        z: +(bin.z / bin.count).toFixed(2),
        count: bin.count,
        kind: bin.kind,
        nearestDistance: Number.isFinite(bin.nearestDistance) ? +bin.nearestDistance.toFixed(2) : null,
        nearestType: bin.nearestType,
        nearestId: bin.nearestId,
        dead: bin.count >= mc && (!Number.isFinite(bin.nearestDistance) || bin.nearestDistance > md),
      });
    }
    rows.sort((a, b) => b.count - a.count || (b.nearestDistance || 0) - (a.nearestDistance || 0));
    return rows;
  }

  function report(opts = {}) {
    const rows = list(opts);
    const dead = rows.filter((row) => row.dead);
    return {
      totalStops: bins.size,
      deadCount: dead.length,
      dead,
      cells: rows,
      thresholds: { cellSize, reach: opts.minDistance ?? reach, minCount: opts.minCount ?? minCount },
    };
  }

  function reset(level = null) {
    if (!level) {
      bins.clear();
      return;
    }
    for (const [key, bin] of [...bins]) if (bin.level === level) bins.delete(key);
  }

  const nearest = (levelId, level, x, y, z) => {
    const found = nearestMeaningful(level, x, y, z);
    return { ...found, distance: Number.isFinite(found.distance) ? +found.distance.toFixed(2) : null };
  };

  return { record, list, report, reset, nearest };
}
