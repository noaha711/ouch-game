// Interactive objects: light, medium and heavy street props that behave like the
// thing they are. Mass, grip, bounce, damping and how much of a hit each one takes
// all come from its category, so a cone skitters and a skip shrugs the same hit off.
//
// The system is opt-in per prop type (CONFIG.interactive.selection) so a handful of
// objects can be tested before the whole street is switched over. Everything here is
// plain data plus a few body calls, so the categories can be checked without WebGL.

import { CONFIG } from './config.js';

const cfg = () => CONFIG.interactive;

// Which category a prop type belongs to. Unknown types sit in the middle.
const CATEGORY = {
  cone: 'light',
  chair: 'light',
  table: 'light',
  pallet: 'light',
  parasol: 'light',
  mailbox: 'light',
  newsbox: 'light',
  meter: 'light',
  cart: 'light',
  foodcart: 'medium',
  trash: 'light',
  board: 'light',
  crate: 'medium',
  barrel: 'medium',
  bench: 'medium',
  barrier: 'medium',
  boom: 'medium',
  sign: 'medium',
  fence: 'medium',
  pipes: 'medium',
  dumpster: 'heavy',
  planter: 'heavy',
  canopy: 'heavy',
  lamp: 'heavy',
  hydrant: 'heavy',
  mixer: 'heavy',
  cooler: 'medium',
  buoy: 'light',
  // the park's pool-deck kit
  noodle: 'light',
  kickboard: 'light',
  rescueCan: 'light',
  rescueBoard: 'light',
  sodaCrate: 'light',
  skimmer: 'light',
  bucket: 'light',
  ladder: 'medium',
  parkSign: 'medium',
  diveBoard: 'heavy',
  towel: 'light',
  volley: 'light',
};

const FALLBACK_MASS = { light: 8, medium: 30, heavy: 100 };

export function categoryOf(type) {
  return CATEGORY[type] || 'medium';
}

export function massOf(type) {
  // park props with a hand-picked weight: a cooler is a loaded box, a buoy is
  // mostly air
  const own = {
    cooler: 14, buoy: 5,
    noodle: 2, kickboard: 3, rescueCan: 6, rescueBoard: 9,
    sodaCrate: 7, skimmer: 7, bucket: 3, ladder: 24, parkSign: 20, diveBoard: 70,
    towel: 1.2, volley: 0.28,
  };
  if (Number.isFinite(own[type])) return own[type];
  const table = cfg().mass || {};
  if (Number.isFinite(table[type])) return table[type];
  return FALLBACK_MASS[categoryOf(type)] ?? 30;
}

export function isSelected(type) {
  return (cfg().selection || []).includes(type);
}

/** Everything the physics needs to know about one prop: mass, grip, bounce, roll. */
// A few props keep their own bounce: foam has to spring back, and a springboard
// that lands dead is not a springboard. Everything else takes its category's.
const OWN_RESTITUTION = {
  noodle: 0.55, kickboard: 0.5, bucket: 0.45, rescueCan: 0.42, rescueBoard: 0.35, diveBoard: 0.42,
  towel: 0.02, volley: 0.72,
};

export function profileOf(type) {
  const category = categoryOf(type);
  const base = cfg().categories[category] || cfg().categories.medium;
  const rolls = (cfg().rolls || []).includes(type);
  return {
    type,
    category,
    mass: massOf(type),
    rolls,
    maxPush: 2.4,
    topple: 0.9,
    maxSpin: 8,
    ...base,
    restitution: Number.isFinite(OWN_RESTITUTION[type]) ? OWN_RESTITUTION[type] : base.restitution,
    friction: rolls ? cfg().rollFriction ?? base.friction : base.friction,
    angularDamping: rolls ? cfg().rollDamping ?? base.angularDamping : base.angularDamping,
  };
}

/**
 * Give one prop its category physics: real mass, its own grip and bounce, damping,
 * and a note of what it is so hits and settling can treat it correctly.
 * Props outside the selection are left exactly as they were.
 */
export function prepareProp(prop, baseDensity = 1) {
  if (!prop || !prop.body || prop.kinematic) return null;
  if (prop.interactive) return prop.interactive;
  if (!isSelected(prop.type)) return null;

  const profile = profileOf(prop.type);
  const body = prop.body;
  const have = typeof body.mass === 'function' ? body.mass() : 0;
  if (!(have > 1e-4)) return null;

  // one scale factor on the authored density lands the whole body on its target mass
  const scale = profile.mass / have;
  for (const collider of prop.colliders || []) {
    if (typeof collider.setDensity === 'function') {
      collider.setDensity(Math.max(0.001, baseDensity * scale));
    }
    if (typeof collider.setFriction === 'function') collider.setFriction(profile.friction);
    if (typeof collider.setRestitution === 'function') collider.setRestitution(profile.restitution);
  }
  if (typeof body.setLinearDamping === 'function') body.setLinearDamping(profile.linearDamping);
  if (typeof body.setAngularDamping === 'function') body.setAngularDamping(profile.angularDamping);
  // Rapier only rebuilds mass properties from the colliders on request
  if (typeof body.recomputeMassPropertiesFromColliders === 'function') {
    body.recomputeMassPropertiesFromColliders();
  }

  prop.interactive = { ...profile, mass: body.mass(), hits: 0 };
  return prop.interactive;
}

/**
 * Push a prop the way something travelling in `dir` would. Light props take nearly
 * the whole hit, heavy props take a fifth of it, and pushing at a point above the
 * centre of mass tips the object instead of only sliding it.
 * Returns the impulse applied (0 for props the system does not own).
 */
export function shove(prop, { dir = { x: 0, z: 1 }, point = null, strength = 1, speed = 0 } = {}) {
  if (!prop || !prop.body || prop.kinematic) return 0;
  const meta = prop.interactive;
  if (!meta) return 0;

  const body = prop.body;
  const mass = typeof body.mass === 'function' ? body.mass() : 0;
  if (!(mass > 1e-4)) return 0;

  const dx = Number.isFinite(dir.x) ? dir.x : 0;
  const dz = Number.isFinite(dir.z) ? dir.z : 1;
  const len = Math.hypot(dx, dz);
  const nx = len > 1e-5 ? dx / len : 0;
  const nz = len > 1e-5 ? dz / len : 1;

  const power = Math.min(2.2, Math.max(0, Number.isFinite(strength) ? strength : 0));
  const pace = speed > 0 ? Math.min(1.4, 0.6 + speed / 14) : 1;
  // The category decides how much speed the hit actually adds (a cone leaves at a
  // few metres a second, a skip gains centimetres a second), then the impulse is
  // that delta-v times the object's own mass.
  let dv = meta.pushSpeed * (0.45 + 0.55 * Math.min(1, power / 2)) * pace;
  if (dv > meta.maxPush) dv = meta.maxPush;
  const k = dv * mass;
  if (!(k > 0)) return 0;

  // a little lift so a hit on the lower half still feels like a hit, not a slide
  const impulse = { x: nx * k, y: k * 0.06, z: nz * k };
  if (point && typeof body.applyImpulseAtPoint === 'function') {
    body.applyImpulseAtPoint(impulse, point, true);
  } else if (typeof body.applyImpulse === 'function') {
    body.applyImpulse(impulse, true);
  } else {
    return 0;
  }

  // hard hits tip things over: a torque about the axis square to the push, sized by
  // the prop's own mass and how top-heavy its category is. Heavy props barely lean.
  if (power >= 1 && typeof body.applyTorqueImpulse === 'function') {
    const tq = mass * meta.topple * cfg().toppleKick * power * pace;
    body.applyTorqueImpulse({ x: nz * tq, y: 0, z: -nx * tq }, true);
    const w = body.angvel();
    const spin = Math.hypot(w.x, w.y, w.z);
    if (spin > meta.maxSpin) {
      body.setAngvel({ x: (w.x * meta.maxSpin) / spin, y: (w.y * meta.maxSpin) / spin, z: (w.z * meta.maxSpin) / spin }, true);
    }
  }

  meta.hits += 1;
  return k;
}

// per-prop calm timer: how long it has been moving too slowly to matter
const calm = new WeakMap();

/**
 * The anti-jitter pass. A prop that has been creeping below its category's speed
 * threshold for long enough is stopped dead and put to sleep, so a pile of crates
 * goes quiet instead of humming against the pavement forever. Any real movement
 * (a hit, a slide, a fall) resets the timer and wakes it up again.
 */
const DEFAULT_SETTLE = { sleepSpeed: 0.08, sleepSpin: 0.25, settleTime: 0.6, rolls: false };

export function settleProp(prop, dt) {
  if (!prop || !prop.body || prop.kinematic || !(dt > 0)) return false;
  if (typeof prop.body.isDynamic === 'function' && !prop.body.isDynamic()) return false;
  // something bobbing in water is owned by the water pass: buoyancy decides
  // when a far float sleeps, so this pass must not wake it again
  if (prop.floats) return false;
  const body = prop.body;
  if (typeof body.isSleeping === 'function' && body.isSleeping()) return false;
  // Phase 5: decorative loose props (loungers, parasols, food, boom gates) are
  // not in the interactive selection, but they still settle with the same
  // calm timer instead of humming against the deck forever.
  const meta = prop.interactive || DEFAULT_SETTLE;
  const v = body.linvel();
  const w = body.angvel();
  const lin = Math.hypot(v.x, v.y, v.z);
  const ang = Math.hypot(w.x, w.y, w.z);

  let state = calm.get(prop);
  if (!state) {
    state = { t: 0 };
    calm.set(prop, state);
  }

  // a rolling barrel on flat ground would turn forever: brake it once it is slow
  if (meta.rolls && lin < (cfg().rollStop ?? 0.7)) {
    body.setLinvel({ x: v.x * 0.97, y: v.y, z: v.z * 0.97 }, false);
    body.setAngvel({ x: w.x * 0.97, y: w.y * 0.97, z: w.z * 0.97 }, false);
  }
  // decorative props outside the interactive selection (parasols, loungers,
  // boom gates) can wobble on their contacts for a long time: bleed that off
  // so they reach the calm threshold and sleep instead of humming all day
  if (!prop.interactive && lin < 0.5 && ang < 3.5) {
    body.setLinvel({ x: v.x * 0.9, y: v.y * 0.9, z: v.z * 0.9 }, false);
    body.setAngvel({ x: w.x * 0.88, y: w.y * 0.88, z: w.z * 0.88 }, false);
  }

  if (lin > meta.sleepSpeed || ang > meta.sleepSpin) {
    state.t = 0;
    return false;
  }

  state.t += dt;
  if (state.t < meta.settleTime) return false;

  body.setLinvel({ x: 0, y: 0, z: 0 }, false);
  body.setAngvel({ x: 0, y: 0, z: 0 }, false);
  if (typeof body.sleep === 'function') body.sleep();
  state.t = 0;
  return true;
}

/** One pass over every loose prop; cheap enough to run alongside the physics step. */
export function settleProps(props, dt, { focus = null, radius = 0 } = {}) {
  if (!props || !(dt > 0)) return 0;
  let quiet = 0;
  const far2 = radius > 0 ? radius * radius : 0;
  for (const prop of props) {
    if (!prop || prop.kinematic) continue;
    // Phase 17: a distant body that has already slowed to a crawl is put to
    // sleep at once instead of ticking through its full calm timer. A contact
    // wakes it again, so a chain that reaches it behaves normally.
    if (focus && far2 > 0 && prop.body && !prop.floats && !prop.court
      && typeof prop.body.isDynamic === 'function' && prop.body.isDynamic()
      && !(typeof prop.body.isSleeping === 'function' && prop.body.isSleeping())) {
      const t = prop.body.translation();
      const dx = t.x - focus.x;
      const dz = t.z - focus.z;
      if (dx * dx + dz * dz > far2) {
        const v = prop.body.linvel();
        const w = prop.body.angvel();
        if (Math.hypot(v.x, v.y, v.z) < 0.22 && Math.hypot(w.x, w.y, w.z) < 0.9) {
          prop.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
          prop.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
          if (typeof prop.body.sleep === 'function') prop.body.sleep();
          quiet += 1;
          continue;
        }
      }
    }
    if (settleProp(prop, dt)) quiet += 1;
  }
  return quiet;
}

/** Wipe the calm timers (a new launch, or a test that reuses the same props). */
export function resetSettle(props) {
  if (!props) return;
  for (const prop of props) calm.delete(prop);
}
