// Phase 01 — release the whole flyer.
//
// The GLBs carry eleven flat physics driver bones (PART_DEFS) plus flat helper
// bones for feet, hands, face parts and props. Only the drivers receive a
// Rapier transform, so a helper bone stayed at its bind position while its
// driver flew away: boots, fingers, jaws and carried props stretched back
// towards the sling.
//
// bindFlightDetails(actor) re-parents each helper bone to the driver it
// belongs to and writes its local offset from the inverse bind matrices:
//
//   local(follower, driver) = inverseBind(driver) * bind(follower)
//
// so the follower inherits the driver's position AND rotation with the same
// skin matrix the driver has:
//
//   followerWorld * inverseBind(follower)
//     = driverWorld * inverseBind(driver) * bind(follower) * inverseBind(follower)
//     = driverWorld * inverseBind(driver)
//
// Nothing else changes: no colliders, no impulses, no replay channels and the
// eleven drivers stay exactly where they are. The caller binds only fresh
// gameplay clones; the cached template, Gallery, Store and studio previews keep
// their flat skeleton.
import * as THREE from 'three';

// Names the helper bones in the flyer GLBs are authored with (tools/hero_phase3_rig.py).
// Values are the driver bone that owns the helper's geometry.
const FINGERS = ['index', 'middle', 'ring', 'little', 'thumb'];
const DIRECT = {
  footL: 'shinL', footR: 'shinR',
  wristL: 'armLL', wristR: 'armLR',
  jaw: 'head', latch: 'head', eyeL: 'head', eyeR: 'head', centerEye: 'head',
  bowtie: 'torso', tie: 'torso',
  pack: 'torso', radio: 'torso', beads: 'torso',
  map: 'torso', mapFoldL: 'torso', mapFoldR: 'torso',
  shield: 'torso', sword: 'torso',
  coatL: 'torso', coatR: 'torso',
  pistonL: 'torso', pistonR: 'torso',
  // Phase 9: Marisol Vega's crown sunglasses, face lock and two hair links
  shades: 'head', lock: 'head', wave1: 'torso', wave2: 'torso',
  // Phase 05: Vesper Hex's stage card (in her hand at rest), hip drape, fringe and bob ends
  card: 'armLR', drape: 'torso', fringe: 'head', bob: 'head',
  // Phase 06: Simone Sparks' poms ride her wrists/fists and her ponytail rides her head
  pomR: 'armLR', pomL: 'armLL', pony: 'head', ponyTip: 'head',
};
// The showcase crate is a floor prop driven by its own performance matrix, not
// a body part; it stays a flat root bone.
const UNBOUND = new Set(['crate']);
// Driver bones the rig always has, used only as a fallback for unknown helpers.
const DRIVER_NAMES = [
  'pelvis', 'torso', 'head', 'armUL', 'armLL', 'armUR', 'armLR',
  'thighL', 'shinL', 'thighR', 'shinR',
];

function side(name) {
  return name.endsWith('L') ? 'L' : name.endsWith('R') ? 'R' : '';
}

function driverFor(name, has) {
  if (UNBOUND.has(name)) return null;
  if (DIRECT[name]) return DIRECT[name];
  if (FINGERS.some((f) => name === f + 'L' || name === f + 'R')) {
    const s = side(name);
    return has('wrist' + s) ? 'wrist' + s : 'armL' + s;
  }
  if (name === 'watch' || name === 'mark1L' || name === 'mark2L') {
    return has('wristL') ? 'wristL' : 'armLL';
  }
  return null;
}

/** Bind map a fresh gameplay actor uses: follower bone name -> driver bone name. */
export function flightDetailParents(actor) {
  const bones = (actor && actor.bones) || new Map();
  const has = (name) => bones.has(name);
  const out = new Map();
  for (const name of bones.keys()) {
    if (DRIVER_NAMES.includes(name)) continue;
    const driver = driverFor(name, has);
    if (driver && bones.has(driver)) out.set(name, driver);
  }
  return out;
}

function inverseBindOf(skeleton, index, bones, name) {
  if (skeleton && index.has(name)) {
    const inv = skeleton.boneInverses && skeleton.boneInverses[index.get(name)];
    if (inv && inv.isMatrix4) return inv;
  }
  return null;
}

function bindWorldOf(skeleton, index, bones, name, root) {
  if (skeleton && index.has(name)) {
    const inv = skeleton.boneInverses && skeleton.boneInverses[index.get(name)];
    if (inv && inv.isMatrix4) return new THREE.Matrix4().copy(inv).invert();
  }
  const bone = bones.get(name);
  if (!bone) return null;
  if (root) root.updateMatrixWorld(true);
  else bone.updateWorldMatrix(true, true);
  return bone.matrixWorld.clone();
}

/**
 * Bind every helper bone of a fresh gameplay skinned actor to its driver.
 * Call once, after the rest pose is set and before the first physics sync,
 * injury binding or replay registration. Safe to call twice.
 */
export function bindFlightDetails(actor) {
  if (!actor || !actor.bones || actor.flightDetailsBound) return 0;
  const bones = actor.bones;
  const root = actor.root || null;
  const skeleton = actor.skeleton || (actor.meshes && actor.meshes[0] && actor.meshes[0].skeleton) || null;
  const index = new Map();
  if (skeleton && skeleton.bones) {
    skeleton.bones.forEach((b, i) => { if (b && b.name) index.set(b.name, i); });
  }
  const parentOf = flightDetailParents(actor);
  if (!parentOf.size) {
    actor.flightDetailsBound = true;
    return 0;
  }
  if (root) root.updateMatrixWorld(true);
  let bound = 0;
  // Wrists before fingers: a finger of a rig with a wrist helper hangs off the
  // wrist helper, which itself hangs off the forearm driver.
  const order = [...parentOf.keys()].sort((a, b) => {
    const aw = a.startsWith('wrist') ? 0 : 1;
    const bw = b.startsWith('wrist') ? 0 : 1;
    return aw - bw;
  });
  for (const name of order) {
    const follower = bones.get(name);
    const driverName = parentOf.get(name);
    const driver = bones.get(driverName);
    if (!follower || !driver || follower === driver) continue;
    const ibmDriver = inverseBindOf(skeleton, index, bones, driverName);
    const bindFollower = bindWorldOf(skeleton, index, bones, name, root);
    if (!ibmDriver || !bindFollower) continue;
    const local = new THREE.Matrix4().multiplyMatrices(ibmDriver, bindFollower);
    if (follower.parent) follower.parent.remove(follower);
    driver.add(follower);
    local.decompose(follower.position, follower.quaternion, follower.scale);
    follower.updateMatrix();
    follower.userData.flightDriver = driverName;
    bound += 1;
  }
  if (root) root.updateMatrixWorld(true);
  // Phase 06: the bind transforms of reparented helpers are the new local
  // offsets; refresh the handoff snapshot so clearing to bind after a
  // performance restores this exact gameplay rig.
  if (actor.bindLocal) {
    for (const [name, bone] of bones) {
      if (!bone) continue;
      actor.bindLocal.set(name, {
        position: bone.position.clone(),
        quaternion: bone.quaternion.clone(),
        scale: bone.scale.clone(),
      });
    }
  }
  for (const m of actor.meshes || []) {
    if (m && m.skeleton && typeof m.skeleton.update === 'function') m.skeleton.update();
  }
  actor.flightDetailsBound = true;
  actor.flightDetailCount = bound;
  return bound;
}
