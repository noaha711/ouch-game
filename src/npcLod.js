// Far-citizen LOD.
//
// A citizen is eleven ragdoll bodies, so a near one costs one draw call per
// body (eleven) plus the painted head: twelve draws. That is the price of a
// character that can be knocked apart, and up close it buys the whole game.
// At thirty metres none of it is legible: the limbs are a few pixels wide and
// the walk cycle is invisible.
//
// Past that line a citizen is swapped for a single baked pose: every body part
// merged into one buffer for the clothes and skin, plus the painted head. Two
// draw calls instead of twelve, a third of the triangles, and no pose maths at
// all. The baked geometry is cached by identity signature, so the thirty people
// wearing the same outfit on the same street share one buffer.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PART_DEFS } from './ragdoll.js';
import { buildNpcCharacter } from './npcCharacters.js';

const GEOMETRY = new Map();

/** A stable key for "the same person" at a distance. Two visitors whose
 *  colours fall in the same coarse band and who share an outfit and build read
 *  as the same figure from across a park, so they share one buffer instead of
 *  baking a copy for every exact skin and hair tone in the crowd. */
function coarseColour(hex) {
  const n = (Number(hex) || 0) >>> 0;
  const step = (v) => Math.round((v / 255) * 2);
  return `${step((n >> 16) & 255)}${step((n >> 8) & 255)}${step(n & 255)}`;
}

export function identitySignature(identity) {
  const p = identity.palette || {};
  const s = identity.style || {};
  return [
    (identity.costume || []).join('+') || identity.look || 'citizen',
    coarseColour(p.skin), coarseColour(p.hoodie), coarseColour(p.jeans),
    s.gender || '', s.build || '',
  ].join('|');
}

function bake() {
  const parts = PART_DEFS.map((p) => ({ name: p.name }));
  return parts;
}

/**
 * Merge a citizen into two geometries: the body (one vertex-coloured mesh) and
 * the painted head. Both are in character space, standing at the origin facing
 * +z, so the caller only has to set position and yaw.
 */
function bakeGeometry(identity) {
  // a distant head is ten pixels: half the rings buy nothing a player can see
  const groups = buildNpcCharacter(bake(), identity, { lod: 0.24, headLod: 8, far: true });
  const body = [];
  const head = [];
  let bodyMaterial = null;
  let headMaterial = null;
  for (const def of PART_DEFS) {
    const group = groups.get(def.name);
    if (!group) continue;
    group.position.set(def.at.x, def.at.y, def.at.z);
    group.updateMatrixWorld(true);
    group.traverse((node) => {
      if (!node.isMesh) return;
      const geo = node.geometry.clone();
      geo.applyMatrix4(node.matrixWorld);
      if (node.material && node.material.map) {
        head.push(geo);
        headMaterial = node.material;
      } else {
        body.push(geo);
        bodyMaterial = node.material;
      }
    });
  }
  // Just merge, without the vertex weld: mergeVertices walked every loose
  // vertex of every visitor at load and was the single slowest thing in the
  // level build. A far stand-in is a handful of shared buffers now, so the
  // extra vertices cost little and the load time saved is worth far more.
  const merge = (list) => (list.length ? mergeGeometries(list, false) : null);
  const bodyGeo = merge(body);
  const headGeo = merge(head);
  for (const geo of [...body, ...head]) geo.dispose();
  // the per-part meshes were only a scaffold for the merge
  for (const [, group] of groups) {
    group.traverse((node) => {
      if (node.isMesh) node.geometry.dispose();
    });
  }
  // a floor for the cache: the park is one level, so nothing is ever evicted in
  // practice, but a level with more outfits than this would otherwise grow
  // without bound. Oldest first.
  if (GEOMETRY.size > 96) {
    const oldest = GEOMETRY.keys().next().value;
    const gone = GEOMETRY.get(oldest);
    if (gone) {
      if (gone.bodyGeo) gone.bodyGeo.dispose();
      if (gone.headGeo) gone.headGeo.dispose();
    }
    GEOMETRY.delete(oldest);
  }
  return { bodyGeo, headGeo, bodyMaterial, headMaterial };
}

/**
 * A far rendering of this identity: a Group with one body mesh and one head mesh.
 * Geometry and material are shared between citizens with the same signature.
 */
export function buildNpcFar(identity) {
  const key = identitySignature(identity);
  let entry = GEOMETRY.get(key);
  if (!entry) {
    entry = bakeGeometry(identity);
    GEOMETRY.set(key, entry);
  }
  const group = new THREE.Group();
  // A far stand-in casts no shadow: at 26 m its shadow is a few pixels on a
  // phone, and every caster is another draw in the shadow pass. The near rig,
  // which the player can actually walk up to, still casts.
  if (entry.bodyGeo && entry.bodyMaterial) {
    const mesh = new THREE.Mesh(entry.bodyGeo, entry.bodyMaterial);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (entry.headGeo && entry.headMaterial) {
    const mesh = new THREE.Mesh(entry.headGeo, entry.headMaterial);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.visible = false;
  group.userData.npcFar = true;
  return group;
}

/** How many distinct far buffers exist (dev diagnostics). */
export function npcFarCount() {
  return GEOMETRY.size;
}
