// Mobile character batching.
//
// A flyer is built from many small primitives because that is easy to author,
// but drawing every button, strap and hair strand separately costs a draw call
// each. On an iPhone the roster preview runs every frame, so 60-100 draw calls
// for one character is the wrong budget.
//
// This pass bakes each body part's opaque Lambert pieces into one vertex-coloured
// geometry. The part groups still move separately for the pose and the ragdoll;
// only the draw calls inside a part collapse. Glowing pieces (MeshBasicMaterial)
// and transparent pieces (the glasses lenses) stay separate because they need a
// different pipeline.
//
// The merged buffers are unique per model, so disposeCharacterVisual() releases
// them when the roster swaps flyer or gameplay swaps hero. Shared primitive
// geometries and cached materials are never disposed: other models still use them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCharacterMaterial, writeSurface } from './characterShading.js';
import { releaseSkinnedHero } from './skinnedHero.js';
import { gfxNoteDisposed } from './gfx.js';

// Costume pieces are merged through the same physically based surface as the
// body, so a hat, a coat or a boot does not look flatter than the skin under it.
const OPAQUE = createCharacterMaterial({ atlasKey: 'fallback', scope: 'hero', standard: true });
const LAMBERT_FALLBACK = createCharacterMaterial({ atlasKey: 'fallback', scope: 'crowd', standard: false });
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });

function colorAttribute(geometry, color) {
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/** Bake the meshes in a list into one geometry in the stage's local space. */
function mergeList(stage, meshes, material, { glow = false } = {}) {
  if (meshes.length < 2) return null;
  const parts = [];
  for (const mesh of meshes) {
    mesh.updateMatrix();
    const source = mesh.geometry.clone();
    const geometry = source.index ? source.toNonIndexed() : source;
    if (source !== geometry) source.dispose();
    geometry.applyMatrix4(mesh.matrix);
    colorAttribute(geometry, mesh.material.color);
    // each costume piece names its own fabric; pieces that did not name one
    // are cotton. This keeps the merged costume on the same vertex layout as
    // the body so the fabric atlas normal map works across both.
    writeSurface(geometry, mesh.userData.fabric || 'cloth');
    parts.push(geometry);
  }
  const merged = mergeGeometries(parts, false);
  for (const geometry of parts) geometry.dispose();
  if (!merged) return null;

  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.mergedGeometry = true;
  if (glow) mesh.userData.glow = true;
  for (const old of meshes) stage.remove(old);
  stage.add(mesh);
  return mesh;
}

/**
 * Collapse each part's opaque/glow primitives. Safe to call on any character
 * build, including the shared gameplay hero; it never touches the rig itself.
 */
export function flattenCharacter(built) {
  for (const group of built.values()) {
    const stage = group.children[0];
    if (!stage) continue;

    const opaque = [];
    const glow = [];
    for (const child of [...stage.children]) {
      if (!child.isMesh || Array.isArray(child.material)) continue;
      const material = child.material;
      // Textured or custom materials must keep their own pipeline; only plain
      // coloured primitives can be baked into vertex colours.
      const plain = !material.map && !material.alphaMap && !material.emissiveMap
        && !material.transparent && (material.opacity == null || material.opacity >= 0.999);
      if (!plain) continue;
      if (material.isMeshBasicMaterial) glow.push(child);
      else if (material.isMeshLambertMaterial && !material.vertexColors) opaque.push(child);
    }

    // Costume pieces must share the body's material so they sample the same
    // per-character atlas (and the same Standard/Lambert pipeline).
    let base = null;
    for (const child of stage.children) {
      if (!child.isMesh) continue;
      if (child.material && child.material.userData && child.material.userData.fabricAtlas) { base = child.material; break; }
    }
    const material = base || (opaque.some((c) => c.material && c.material.userData && c.material.userData.fabricMode === 'lambert') ? LAMBERT_FALLBACK : OPAQUE);
    mergeList(stage, glow, GLOW, { glow: true });
    mergeList(stage, opaque, material);
  }
  return built;
}

const releasedVisuals = new WeakSet();
const releasedSkeletons = new WeakSet();

/**
 * Release only the per-model merged geometry and the instance skeleton; shared
 * caches stay alive while another model holds a reference. Safe to call twice:
 * a model's buffers and skeleton are each disposed exactly once.
 */
export function disposeCharacterVisual(root) {
  if (!root || typeof root !== 'object') return false;
  if (releasedVisuals.has(root)) return false;
  releasedVisuals.add(root);
  const skeletons = new Set();
  let geometries = 0;
  let disposedSkeletons = 0;
  // A Volume 2 menu preview owns a mixer, expression driver and optional prop.
  const skinnedOwner = root.userData && root.userData.skinned;
  if (skinnedOwner && skinnedOwner.volumeTwoPreview) {
    try { skinnedOwner.volumeTwoPreview.dispose(); } catch (e) { /* already disposed */ }
    skinnedOwner.volumeTwoPreview = null;
  }
  root.traverse((object) => {
    if (object.isMesh && (object.userData.mergedGeometry || object.userData.ownedGeometry)) {
      if (object.geometry && !object.geometry.userData?.visualDisposed) {
        if (object.geometry.userData) object.geometry.userData.visualDisposed = true;
        object.geometry.dispose();
        geometries += 1;
      }
    }
    // A cloned GLB hero owns its skeleton (and its bone texture); the shared
    // geometry, materials and textures stay with the cached asset.
    if (object.isSkinnedMesh && object.skeleton) skeletons.add(object.skeleton);
  });
  const hero = root.userData && root.userData.skinned;
  if (hero) releaseSkinnedHero(hero);
  for (const skeleton of skeletons) {
    if (!skeleton || releasedSkeletons.has(skeleton)) continue;
    releasedSkeletons.add(skeleton);
    if (typeof skeleton.dispose === 'function') {
      skeleton.dispose();
      disposedSkeletons += 1;
    }
  }
  if (geometries) gfxNoteDisposed('character-visual', 'geometry', geometries);
  if (disposedSkeletons) gfxNoteDisposed('character-visual', 'skeleton', disposedSkeletons);
  return true;
}
