// Explosive crate blast: a hard radial shove on the ragdoll, a gentle rattle on close props.
export function applyBlast(ragdoll, props, source, centre, cfg) {
  for (const part of ragdoll.parts) {
    const m = part.body.mass();
    if (!m) continue;
    const t = part.body.translation();
    const dx = t.x - centre.x;
    const dy = t.y - centre.y;
    const dz = t.z - centre.z;
    const d = Math.hypot(dx, dy, dz) || 0.001;
    if (d > cfg.radius) continue;
    const falloff = 1 - d / cfg.radius;
    const k = cfg.ragdollPower * falloff * (0.55 + 0.45 * falloff);
    part.body.applyImpulse(
      {
        x: (dx / d) * k * m,
        y: ((dy / d) * 0.5 + cfg.upBias) * k * m,
        z: (dz / d) * k * m,
      },
      true
    );
  }

  for (const other of props) {
    if (other === source || other.explosive) continue;
    const t = other.body.translation();
    const dx = t.x - centre.x;
    const dy = t.y - centre.y;
    const dz = t.z - centre.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > cfg.propRadius) continue;
    // a broad falloff, so a prop halfway out still gets meaningfully hit rather
    // than only the ones sitting against the crate
    const falloff = Math.pow(1 - d / cfg.propRadius, 0.9);
    // A parked car, or a post bolted to the pavement, is far too heavy to be
    // thrown by a crate: it shifts, rocks and sets its alarm instead, which is
    // also what keeps the street standing.
    const heavy = !!other.vehicle || other.type === 'lamp' || other.type === 'street' || other.type === 'meter';
    const k = heavy
      ? Math.min(cfg.propPower * falloff * 0.35, 1.2)
      : Math.min(cfg.propPower * falloff, cfg.propMaxSpeed);
    const m = other.body.mass();
    const nx = dx / (d || 1);
    const nz = dz / (d || 1);
    other.body.applyImpulse(
      { x: nx * k * m, y: (heavy ? 0.12 : 0.5) * k * m, z: nz * k * m },
      true
    );
    // topple it away from the blast instead of sliding it flat
    const twist = heavy ? 0.3 : 0.09;
    other.body.applyTorqueImpulse({ x: nz * k * m * twist, y: 0, z: -nx * k * m * twist }, true);
  }
}
