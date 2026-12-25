// Phase 15: shared timing and entry rules for the two special theme-park
// launchers. Kept free of the renderer so the headless tests can prove the
// same doorway, crater, launch speed and beat the live game uses.

/** The manor's one beat, in seconds from the flyer entering the doorway. */
export const HAUNT_TIMING = Object.freeze({
  swallow: 0.45,   // the door takes the flyer: hero hidden, house creaks
  launch: 1.15,    // chimney puff, ghost laugh, launch and score together
  end: 1.65,       // the beat is over and the next visitor can arm it
});

/** The volcano keeps one eruption and the 2.5 s cooling gap it always had. */
export const ERUPTION = Object.freeze({
  cooldown: 2.5,
  bonus: 18000,    // the existing one-time eruption bonus, unchanged
  clearance: 4.0,  // metres above the rim the launch must still reach
  jitter: 0.8,     // tiny sideways scatter, never enough to miss the throat
});

/**
 * Is the pelvis inside the manor's clear doorway?
 * The zone is the real opening plus its threshold: the solid walls either side
 * are outside the z half-width, so a miss never gets swallowed. The house has a
 * yaw of its own (the porch faces the sling), so a zone with a yaw is measured
 * in the house's frame: x runs through the doorway, z across it. A zone with no
 * yaw is measured on the park axes, as it was before the house was turned.
 */
export function inHauntDoor(zone, p) {
  if (!zone || !p) return false;
  const yMax = zone.yMax ?? 4.0;
  if (!(p.y > -0.5 && p.y < yMax)) return false;
  const dx = p.x - zone.x;
  const dz = p.z - zone.z;
  const yaw = zone.yaw || 0;
  if (yaw) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return Math.abs(dx * c - dz * s) <= zone.hx && Math.abs(dx * s + dz * c) <= zone.hz;
  }
  return Math.abs(dx) <= zone.hx && Math.abs(dz) <= zone.hz;
}

/** The castle chute: the open gate takes the flyer and spits it out of the back
 *  door of the castle toward the east of the park. One quick beat, so a low
 *  shot has a fast way to the far side of the map. */
export const CASTLE_CHUTE = Object.freeze({
  speed: 30,                 // exit speed, metres per second
  dir: Object.freeze({ x: 1, y: 0.28, z: 0 }), // east and slightly up
  spin: 5,                   // a tumble on the way out
});

/** The chute's beat, in seconds from the flyer entering the open gate. */
export const CASTLE_CHUTE_TIMING = Object.freeze({
  swallow: 0.08,   // the doorway takes the flyer: hidden inside the hall
  launch: 0.34,    // the back door spits it out with force
  end: 0.8,        // the beat is over and the gate can catch another flyer
});

/**
 * Is the pelvis inside the castle's open gate? The zone is the real doorway plus
 * its threshold: the piers and the lintel are outside the z half-width and yMax,
 * so a shot that misses the opening is never swallowed.
 */
export function inCastleDoor(zone, p) {
  if (!zone || !p) return false;
  const yMax = zone.yMax ?? 6.3;
  return p.y > -0.5 && p.y < yMax
    && Math.abs(p.x - zone.x) <= zone.hx
    && Math.abs(p.z - zone.z) <= zone.hz;
}

/** Upward speed that lifts the flyer from `y` cleanly above the volcano rim. */
export function eruptionLaunchSpeed(y, top, gravity = 11.5) {
  const g = Math.max(0.1, Math.abs(Number(gravity) || 11.5));
  const start = Math.min(top - 0.5, Math.max(0, Number(y) || 0));
  const rise = Math.max(1.5, top + ERUPTION.clearance - start);
  // 13% over the vacuum figure plus a small margin leaves room for air drag
  return Math.sqrt(2 * g * rise) * 1.13 + 1.4;
}

/** The one eruption may fire again once its cooldown has fully passed. */
export function eruptionReady(last, now) {
  return now - last >= ERUPTION.cooldown;
}

/** Peak height reached by an upward launch from `y` at `vy`. */
export function eruptionApexY(y, vy, gravity = 11.5) {
  const g = Math.max(0.1, Math.abs(Number(gravity) || 11.5));
  return y + (vy * vy) / (2 * g);
}

/**
 * Align the body with the crater axis and throw it straight up the throat.
 * The x/z shift keeps the launch inside the open rim even when the trigger was
 * reached from the ground-level mouth, and the body keeps its pose and height.
 */
export function launchFromCrater(ragdoll, vent, pelvis, gravity = 11.5, rnd = Math.random) {
  const parts = (ragdoll && ragdoll.parts) || [];
  if (!parts.length || !vent) return 0;
  const dx = vent.x - pelvis.x;
  const dz = vent.z - pelvis.z;
  if (Math.abs(dx) > 1e-6 || Math.abs(dz) > 1e-6) {
    for (const part of parts) {
      const t = part.body.translation();
      part.body.setTranslation({ x: t.x + dx, y: t.y, z: t.z + dz }, true);
    }
  }
  const vy = eruptionLaunchSpeed(pelvis.y, vent.top, gravity);
  for (const part of parts) {
    part.body.setLinvel(
      {
        x: (rnd() - 0.5) * ERUPTION.jitter,
        y: vy + (rnd() - 0.5) * 1.2,
        z: (rnd() - 0.5) * ERUPTION.jitter,
      },
      true,
    );
    part.body.setAngvel(
      { x: (rnd() - 0.5) * 8, y: (rnd() - 0.5) * 8, z: (rnd() - 0.5) * 8 },
      true,
    );
  }
  return vy;
}
