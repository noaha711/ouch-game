// Shared NPC reaction path.
//
// The Theme Park audit test throws a body at a standing bystander and checks
// only the physics contact: a standing NPC is a solid obstacle, so that test
// deliberately expects the NPC not to move. During live gameplay the same
// contact goes through registerHit -> activateNpc, which swaps the invisible
// standing collider for the bystander's own Rapier ragdoll and parks the prop.
// Keeping that swap here lets the integration test exercise the exact code the
// game runs, without needing the renderer or the HUD.

/** World yaw from a Rapier quaternion, used to face the ragdoll at the hit. */
export function yawOfQuat(q) {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}

/**
 * Wake a bystander into their ragdoll. Returns true only on the first hit.
 * `rig` is the entry from main.js npcRigs: { active, far, farShown, gear, rig, home }.
 */
export function activateNpcRig(prop, impact, rig, { RAPIER, npcPoseY, onActivated } = {}) {
  const t = prop.body.translation();
  const rot = prop.body.rotation();
  let activated = false;
  if (rig && !rig.active) {
    rig.active = true;
    rig.farShown = false;
    if (rig.far) rig.far.visible = false;
    if (rig.gear) for (const object of rig.gear) object.visible = false;
    const poseY = npcPoseY ? npcPoseY(prop) : t.y;
    rig.rig.place({ x: t.x, y: poseY, z: t.z }, 0, yawOfQuat(rot));
    rig.rig.setDynamic();
    rig.rig.pushAir(impact.x * 0.5 + 0.8, Math.max(1.6, impact.y * 0.35 + 1.2), impact.z * 0.5);
    activated = true;
    if (onActivated) onActivated(rig, prop, t);
  }
  // the invisible standing collider parks itself until the next reset
  prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  prop.body.setTranslation({ x: t.x, y: -70, z: t.z }, true);
  return activated;
}

/** Put a bystander back on their feet after a retry, matching resetNpcRigs. */
export function resetNpcRig(rig) {
  if (!rig) return;
  rig.active = false;
  rig.farShown = false;
  if (rig.far) rig.far.visible = false;
  if (rig.gear) for (const object of rig.gear) object.visible = true;
  rig.rig.park(rig.home, 0);
}
