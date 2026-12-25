// The non-solid furniture of an arena: gates to fly through, buoys to touch,
// pads to land on, and the painted bonus zone. None of it is a collider, so a
// marker costs one distance check a frame and nothing in the physics world.
//
// This sweep is shared by every mode: a game that wants checkpoints only has to
// list markers in its def, and the mode prices the event it produces.

/** The rule event a marker produces. */
export function markerEvent(kind) {
  if (kind === 'ring') return 'ring';
  if (kind === 'buoy') return 'checkpoint';
  return 'pad';
}

/** Is the body inside this marker, given where the pelvis is? */
export function markerHit(kind, p, m) {
  if (kind === 'ring') return Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) < (m.r || 2.8);
  if (kind === 'buoy') return Math.hypot(p.x - m.x, p.z - m.z) < (m.r || 1.7) + 0.7 && p.y < 1.8;
  return Math.hypot(p.x - m.x, p.z - m.z) < (m.r || 3.6) && p.y < (m.y || 0) + 1.6;
}

/**
 * Sweep every unhit marker against the body. `helpers` carries the floater and
 * the HUD refresh, so this stays free of the game's own globals.
 */
export function checkMarkers(c, p, rules, helpers) {
  for (const m of c.markers) {
    if (m.hit || !markerHit(m.kind, p, m)) continue;
    m.hit = true;
    const note = rules.event(markerEvent(m.kind), {
      index: m.index,
      label: m.label || 'LANDING ZONE',
    });
    if (note) helpers.floater(note.text, m.x, (m.y || 0) + 1.6, m.z);
    helpers.refresh();
  }
}

/** The painted bonus zone is a landing pad that pays once. */
export function checkZone(c, p, rules, helpers) {
  if (!c.zone || c.zoneHit) return;
  if (Math.hypot(p.x - c.zone.x, p.z - c.zone.z) >= c.zone.r) return;
  if (p.y >= (c.zone.y || 0) + 1.7) return;
  c.zoneHit = true;
  const note = rules.event('pad', { label: c.zone.label || 'BONUS ZONE' });
  if (note) helpers.floater(note.text, c.zone.x, (c.zone.y || 0) + 1.6, c.zone.z);
  helpers.refresh();
}

/** Highlight the next ring in a course: arrow, bright halo, and a short guide trail. */
export function updateRingGuides(c, t = 0) {
  const rings = c.markers
    .filter((m) => m.kind === 'ring' && m.mesh)
    .sort((a, b) => (a.index || 0) - (b.index || 0));
  if (!rings.length) return;
  const next = rings.find((m) => !m.hit) || null;
  for (const m of rings) {
    const active = m === next;
    for (const ch of m.mesh.children) {
      if (ch.name === 'next-ring-arrow' || ch.name === 'next-ring-glow') ch.visible = active;
    }
  }
  if (!next) return;
  const arrow = next.mesh.getObjectByName('next-ring-arrow');
  if (arrow) arrow.position.y = (next.r || 2.8) + 2.55 + Math.sin(t * 3.4) * 0.22;
  const glow = next.mesh.getObjectByName('next-ring-glow');
  if (glow) glow.scale.setScalar(1 + Math.sin(t * 4.2) * 0.045);
}

/** Buoys ride the swell so the lap reads as water, not paint. */
export function bobBuoys(c, t) {
  for (const m of c.markers) {
    if (m.kind !== 'buoy' || !m.mesh) continue;
    m.mesh.position.y = m.baseY + Math.sin(t * 1.6 + (m.index || 0) * 1.3) * 0.12;
  }
}
