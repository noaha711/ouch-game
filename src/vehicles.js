// Parked vehicles: heavy dynamic props that rock on their suspension instead of
// flying like crates. A hit shifts them a hand's width, rocks them a few degrees
// and eventually leaves dents and a popped door; it never turns them into a
// lightweight box. Everything here is plain body calls and data, so the behaviour
// can be checked without WebGL.

import { CONFIG } from './config.js';

const cfg = () => CONFIG.vehicles;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Which parked-vehicle profile a prop uses, or null if it is not one of ours. */
export function kindOf(prop) {
  if (!prop || prop.type !== 'vehicle') return null;
  const kinds = cfg().kinds || {};
  if (prop.kind && kinds[prop.kind]) return prop.kind;
  const fallback = cfg().defaultKind;
  return kinds[fallback] ? fallback : null;
}

export function profileOf(prop) {
  const kind = kindOf(prop);
  if (!kind) return null;
  return { kind, ...cfg().kinds[kind] };
}

export function isVehicle(prop) {
  return kindOf(prop) !== null;
}

/** Damage stage for a running damage total: 0 clean, 1 dented, 2 door open, 3 wreck. */
export function damageStage(damage) {
  const d = cfg().damage;
  if (damage >= d.wreck) return 3;
  if (damage >= d.panel) return 2;
  if (damage >= d.dent) return 1;
  return 0;
}

/**
 * Give a parked car its real mass, grip and damping. Like the interactive props,
 * Rapier only rebuilds mass properties when asked, so the density scale has to be
 * followed by a recompute.
 */
export function prepareVehicle(prop, baseDensity = 1) {
  if (!prop || !prop.body || prop.kinematic) return null;
  if (prop.vehicle) return prop.vehicle;
  const profile = profileOf(prop);
  if (!profile) return null;

  const body = prop.body;
  const have = typeof body.mass === 'function' ? body.mass() : 0;
  if (!(have > 1e-4)) return null;

  const scale = profile.mass / have;
  for (const collider of prop.colliders || []) {
    if (typeof collider.setDensity === 'function') {
      collider.setDensity(Math.max(0.001, baseDensity * scale));
    }
    if (typeof collider.setFriction === 'function') collider.setFriction(cfg().grip);
    if (typeof collider.setRestitution === 'function') collider.setRestitution(cfg().restitution);
  }
  if (typeof body.setLinearDamping === 'function') body.setLinearDamping(cfg().linearDamping);
  if (typeof body.setAngularDamping === 'function') body.setAngularDamping(cfg().angularDamping);
  if (typeof body.recomputeMassPropertiesFromColliders === 'function') {
    body.recomputeMassPropertiesFromColliders();
  }

  prop.vehicle = {
    kind: profile.kind,
    mass: body.mass(),
    damage: 0,
    stage: 0,
    lastAlarm: -99,
    // the visible body lean: a car rocks on its suspension without the flat collider
    // being torn off the road by the contact solver
    leanX: 0,
    leanZ: 0,
    rockVelX: 0,
    rockVelZ: 0,
    wakeUntil: 0,
  };
  return prop.vehicle;
}

/**
 * The parked-vehicle system. It owns the damage state and the suspension pass; the
 * caller owns meshes, audio and particles.
 */
export function createVehicles() {
  const list = [];
  let clock = 0;

  function register(prop) {
    if (!prop || !prop.vehicle || !isVehicle(prop)) return null;
    if (!list.includes(prop)) list.push(prop);
    return prop.vehicle.kind;
  }

  /**
   * A body hit a parked car. Returns the physical response to apply (limited slide
   * and a rocking impulse), the damage stage and whether the alarm should sound.
   * Weak leaning does nothing at all.
   */
  function respond(prop, { strength = 0, speed = 0, dirX = 0, dirZ = 0 } = {}) {
    const meta = prop && prop.vehicle;
    if (!meta || prop.kinematic || !prop.body) return null;
    const s = Number.isFinite(strength) ? Math.max(0, strength) : 0;
    if (s < cfg().minStrength) return null;

    const body = prop.body;
    if (typeof body.wakeUp === 'function') body.wakeUp();

    const dx = Number.isFinite(dirX) ? dirX : 0;
    const dz = Number.isFinite(dirZ) ? dirZ : 1;
    const len = Math.hypot(dx, dz);
    const nx = len > 1e-5 ? dx / len : 0;
    const nz = len > 1e-5 ? dz / len : 1;

    const pace = 0.6 + Math.min(1, Math.max(0, speed) / 18);
    const mass = typeof body.mass === 'function' ? body.mass() : 0;
    const shift = Math.min(cfg().maxShiftSpeed, cfg().shiftGain * s * pace);
    body.applyImpulse({ x: nx * shift * mass, y: 0, z: nz * shift * mass }, true);

    // Rock backwards from the hit: the top leans away from whatever hit it. The
    // physical body stays a stable heavy box on the road; the lean is the car's
    // suspension travel, settled by the spring in step().
    const rock = Math.min(cfg().rockMax, cfg().rockGain * s * pace);
    meta.rockVelX -= nz * rock;
    meta.rockVelZ += nx * rock;

    const gain = s * cfg().damage.gain * (0.5 + Math.min(1, Math.max(0, speed) / cfg().damage.speedBonus));
    const before = meta.stage;
    meta.damage = Math.min(cfg().damage.max, meta.damage + gain);
    meta.stage = damageStage(meta.damage);

    let alarm = false;
    if (s >= cfg().alarm.minStrength && clock - meta.lastAlarm >= cfg().alarm.cooldown) {
      meta.lastAlarm = clock;
      alarm = true;
    }

    return {
      strength: s,
      shift,
      rock,
      damage: gain,
      total: meta.damage,
      stage: meta.stage,
      before,
      dented: meta.stage > before,
      opened: meta.stage >= 2 && before < 2,
      wrecked: meta.stage >= 3 && before < 3,
      alarm,
    };
  }

  /**
   * One suspension pass per physics step: a spring pulls the car back level, the
   * dampers stop it oscillating forever, and the speed ceiling means even a blast
   * cannot turn a parked car into a projectile.
   */
  function step(dt) {
    if (!(dt > 0)) return;
    clock += dt;
    const maxSpeed = cfg().maxSpeed;
    const maxLean = cfg().maxLean;

    for (const prop of list) {
      const body = prop && prop.body;
      const meta = prop.vehicle;
      if (!body || !meta) continue;

      // the visible suspension: a lightly damped spring back to level, per axis
      meta.rockVelX += (-meta.leanX * cfg().spring - meta.rockVelX * cfg().damping) * dt;
      meta.rockVelZ += (-meta.leanZ * cfg().spring - meta.rockVelZ * cfg().damping) * dt;
      meta.leanX = clamp(meta.leanX + meta.rockVelX * dt, -maxLean, maxLean);
      meta.leanZ = clamp(meta.leanZ + meta.rockVelZ * dt, -maxLean, maxLean);

      // a retry wakes the fleet for a couple of seconds: do not let the idle rule
      // park it straight back asleep before the next launch starts
      const keptAwake = clock < (meta.wakeUntil || 0);
      if (typeof body.isSleeping === 'function' && body.isSleeping()) {
        if (keptAwake && typeof body.wakeUp === 'function') body.wakeUp();
        else continue;
      }

      // speed ceiling: a blast or a pile-up cannot turn a parked car into a bullet
      const v = body.linvel();
      const flat = Math.hypot(v.x, v.z);
      if (flat > maxSpeed) {
        const k = maxSpeed / flat;
        body.setLinvel({ x: v.x * k, y: v.y, z: v.z * k }, true);
      }

      // once it is upright and genuinely still, park it, so a street of cars does
      // not keep the solver awake all game
      const q = body.rotation();
      const uy = 1 - 2 * (q.x * q.x + q.z * q.z);
      const slowW = body.angvel();
      if (
        !keptAwake &&
        Math.hypot(v.x, v.y, v.z) < 0.015 &&
        Math.hypot(slowW.x, slowW.y, slowW.z) < 0.035 &&
        uy > 0.9995
      ) {
        body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        body.setAngvel({ x: 0, y: 0, z: 0 }, false);
        if (typeof body.sleep === 'function') body.sleep();
      }
    }
  }

  /** Wake every parked car without touching its damage: used by every retry so a
   *  sleeping car is never left inert across launches. */
  function wakeAll() {
    for (const prop of list) {
      const body = prop && prop.body;
      const meta = prop && prop.vehicle;
      if (!body) continue;
      if (meta) meta.wakeUntil = clock + 2.0;
      if (typeof body.wakeUp === 'function') body.wakeUp();
    }
  }

  /** A level restart puts every car back to clean. */
  function restore() {
    clock = 0;
    for (const prop of list) {
      const meta = prop.vehicle;
      if (!meta) continue;
      meta.damage = 0;
      meta.stage = 0;
      meta.lastAlarm = -99;
      meta.leanX = 0;
      meta.leanZ = 0;
      meta.rockVelX = 0;
      meta.rockVelZ = 0;
      meta.wakeUntil = clock + 2.0;
      if (prop.body && typeof prop.body.wakeUp === 'function') prop.body.wakeUp();
    }
  }

  return {
    register,
    respond,
    step,
    restore,
    wakeAll,
    kindOf,
    profileOf,
    damageStage,
    isVehicle,
    count: () => list.length,
    list: () => list.slice(),
  };
}
