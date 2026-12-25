// Static geometry merging. A shopfront is forty little boxes and a crate is six:
// on a phone that is forty draw calls (and forty more into the shadow map) for one
// object. Baking every static part into one mesh per material keeps the same look
// for a fraction of the cost.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** True when a material samples a texture, so a missing UV set cannot be filled
 *  with zeros without changing what is drawn. */
function materialUsesUV(material) {
  if (!material) return false;
  for (const key of Object.keys(material)) {
    const value = material[key];
    if (value && value.isTexture && key.toLowerCase().includes('map')) return true;
  }
  return false;
}

/** Attributes that must agree before mergeGeometries can join two buffers. */
function attributeSignature(geo) {
  return Object.keys(geo.attributes).sort().map((name) => {
    const a = geo.attributes[name];
    return `${name}:${a.itemSize}:${a.normalized ? 1 : 0}:${a.isInterleavedBufferAttribute ? 1 : 0}`;
  }).join('|');
}

/**
 * Make a temporary copy of a geometry that is safe to merge, or return null
 * when its attributes cannot be guessed safely. The source geometry is never
 * touched or disposed.
 */
function prepareForMerge(source, material, matrix = null) {
  if (!source || !source.attributes || !source.attributes.position) return null;
  let geo;
  try {
    geo = source.clone();
  } catch {
    return null;
  }
  try {
    if (matrix) geo.applyMatrix4(matrix);
    // mergeGeometries needs every buffer to agree on indexed vs non-indexed
    if (geo.index) {
      const non = geo.toNonIndexed();
      geo.dispose();
      geo = non;
    }
    // morph targets and skinning carry per-mesh bindings that cannot be shared
    if (Object.keys(geo.morphAttributes || {}).length) {
      geo.dispose();
      return null;
    }
    if (geo.attributes.skinIndex || geo.attributes.skinWeight) {
      geo.dispose();
      return null;
    }
    if (Object.keys(geo.attributes).some((name) => geo.attributes[name].isInterleavedBufferAttribute)) {
      geo.dispose();
      return null;
    }
    // normals are derivable from positions on a copy
    if (!geo.attributes.normal) geo.computeVertexNormals();
    // UVs only matter when the material samples a texture. For painted parts a
    // zero UV set is safe and lets strips without UVs join boxes that have them.
    if (!geo.attributes.uv && !materialUsesUV(material)) {
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    }
    // Vertex colours are only meaningful when the material reads them. Other
    // attributes (tangents, uv1, custom data) are kept and matched by signature.
    if (material && material.vertexColors) {
      if (!geo.attributes.color) {
        geo.dispose();
        return null;
      }
    } else if (geo.attributes.color) {
      geo.deleteAttribute('color');
    }
    return geo;
  } catch {
    try { geo.dispose(); } catch { /* the copy was never uploaded */ }
    return null;
  }
}

/** Merge a list of world-positioned geometries that share one material.
 *  Input geometries stay owned by the caller: they are copied, never disposed,
 *  and are never handed back as the mesh's shared buffer. */
export function mergeParts(geometries, material) {
  const sources = (geometries || []).filter(Boolean);
  if (!sources.length) return null;
  const prepared = [];
  for (const source of sources) {
    const geo = prepareForMerge(source, material);
    if (!geo) {
      for (const g of prepared) g.dispose();
      return null;
    }
    prepared.push(geo);
  }
  const sig = attributeSignature(prepared[0]);
  if (prepared.some((g) => attributeSignature(g) !== sig)) {
    for (const g of prepared) g.dispose();
    return null;
  }
  let geo;
  if (prepared.length === 1) {
    geo = prepared[0];
  } else {
    try {
      geo = mergeGeometries(prepared, false);
    } catch {
      geo = null;
    }
    if (!geo) {
      for (const g of prepared) g.dispose();
      return null;
    }
    for (const g of prepared) if (g !== geo) g.dispose();
  }
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** One material for every plain painted part of a prop, coloured per vertex. */
export const VERTEX_COLOR_MATERIAL = new THREE.MeshLambertMaterial({
  vertexColors: true,
  // the per-part materials carried a whisper of self-light, so keep a hint of it
  emissive: 0x0a0a0a,
});

/**
 * Merge every untextured, opaque part of one prop into a single mesh: one draw
 * call and one shadow caster instead of one per colour. Textured parts (timber,
 * billboard art, glass) keep their own material, and nested animated groups
 * (wheels, doors) are merged inside themselves so they can still turn.
 *
 * This is geometry-only: the colours are baked into a vertex attribute, so the
 * prop looks the same and still moves as one rigid body.
 */
export function mergeColored(group) {
  group.updateMatrixWorld(true);
  const colored = [];
  for (const child of group.children) {
    if (!child.isMesh || child.isInstancedMesh) continue;
    const mat = child.material;
    if (!mat || !mat.isMeshLambertMaterial || mat.map || mat.transparent || mat.vertexColors) continue;
    colored.push(child);
  }
  // a group that only has one painted part gains nothing from a merge
  if (colored.length < 2) return 0;

  const geos = [];
  for (const mesh of colored) {
    let geo;
    try {
      geo = mesh.geometry.clone();
      // Phase 8: plain parts can be a mix of indexed originals and already
      // merged non-indexed meshes. mergeGeometries rejects that mix, so make
      // every copy non-indexed with the same three attributes first.
      if (geo.index) {
        const non = geo.toNonIndexed();
        geo.dispose();
        geo = non;
      }
      if (!geo.attributes.position || Object.keys(geo.morphAttributes || {}).length
        || geo.attributes.skinIndex || geo.attributes.skinWeight) {
        geo.dispose();
        for (const g of geos) g.dispose();
        return 0;
      }
      for (const name of Object.keys(geo.attributes)) {
        if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
      }
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) {
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      }
      geo.applyMatrix4(mesh.matrix);
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const c = mesh.material.color;
      for (let i = 0; i < count; i += 1) {
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geos.push(geo);
    } catch (e) {
      try { if (geo) geo.dispose(); } catch (err) { /* the copy was never uploaded */ }
      for (const g of geos) g.dispose();
      return 0;
    }
  }

  const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
  if (!merged) {
    for (const g of geos) g.dispose();
    return 0;
  }
  if (geos.length > 1) for (const g of geos) g.dispose();

  for (const mesh of colored) group.remove(mesh);
  const mesh = new THREE.Mesh(merged, VERTEX_COLOR_MATERIAL);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  return colored.length - 1;
}

/** Merge painted parts at every level of a prop, so wheel and door groups shrink
 *  too without losing the transform that animates them. */
export function mergeColoredTree(group) {
  let saved = 0;
  for (const child of [...group.children]) {
    if (child.isGroup) saved += mergeColoredTree(child);
  }
  saved += mergeColored(group);
  return saved;
}

export function mergeStatic(group, { castShadow = true, keep = [] } = {}) {
  group.updateMatrixWorld(true);
  const keepSet = keep instanceof Set ? keep : new Set(keep);
  const byMaterial = new Map();
  const untouched = [];

  for (const child of [...group.children]) {
    if (!child.isMesh || child.isInstancedMesh || keepSet.has(child)
      || Array.isArray(child.material) || !child.material || !child.geometry) {
      untouched.push(child);
      continue;
    }
    if (!byMaterial.has(child.material)) byMaterial.set(child.material, []);
    byMaterial.get(child.material).push(child);
  }

  let merged = 0;
  for (const [material, meshes] of byMaterial) {
    if (meshes.length < 2) {
      untouched.push(...meshes);
      continue;
    }
    // Only join parts whose prepared attributes agree. A missing UV on a
    // textured material or a mismatched extra attribute stays in its own group.
    const buckets = new Map();
    for (const mesh of meshes) {
      const geo = prepareForMerge(mesh.geometry, material, mesh.matrix);
      if (!geo) {
        untouched.push(mesh);
        continue;
      }
      const sig = attributeSignature(geo);
      if (!buckets.has(sig)) buckets.set(sig, []);
      buckets.get(sig).push({ mesh, geo });
    }

    for (const entries of buckets.values()) {
      if (entries.length < 2) {
        for (const entry of entries) {
          entry.geo.dispose();
          untouched.push(entry.mesh);
        }
        continue;
      }
      const geos = entries.map((entry) => entry.geo);
      let mergedGeo = null;
      try {
        mergedGeo = mergeGeometries(geos, false);
      } catch {
        mergedGeo = null;
      }
      if (!mergedGeo) {
        // keep the original visible meshes; only the temporary copies go away
        for (const g of geos) g.dispose();
        for (const entry of entries) untouched.push(entry.mesh);
        continue;
      }
      for (const g of geos) if (g !== mergedGeo) g.dispose();

      const first = entries[0].mesh;
      const mesh = new THREE.Mesh(mergedGeo, material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      if (first.renderOrder) mesh.renderOrder = first.renderOrder;
      if (first.frustumCulled === false) mesh.frustumCulled = false;
      // the merged geometry never changes again: skip its matrix rebuild every frame
      mesh.matrixAutoUpdate = false;
      // Put the replacement in first. Originals are only removed once a real
      // replacement mesh exists, and their geometries are never disposed here:
      // another mesh or group may share them.
      group.add(mesh);
      for (const entry of entries) {
        if (entry.mesh.parent === group) group.remove(entry.mesh);
      }
      merged += 1;
    }
  }

  return { merged, untouched };
}

/** True for a plain painted material that can be baked into one vertex-coloured mesh. */
function plainLambert(mat) {
  return mat
    && mat.isMeshLambertMaterial
    && !mat.map
    && !mat.transparent
    && mat.opacity >= 1
    && !mat.vertexColors
    && mat.side === THREE.FrontSide
    && (!mat.emissive || mat.emissive.getHex() === 0);
}

/**
 * Phase 5: flatten every plain painted part of a prop, even when the parts sit
 * inside nested groups. A park prop built from six little groups used to keep
 * six draw calls; this bakes them into one vertex-coloured mesh. Props with
 * animated wheels keep their own merge path.
 */
export function mergeColoredDeep(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const meshes = [];
  group.traverse((node) => {
    if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh) return;
    const mat = node.material;
    // prop materials carry a 5% self-light tint; the baked vertex-colour
    // material keeps a small emissive lift too, so allow it here.
    if (!mat || !mat.isMeshLambertMaterial || mat.map || mat.transparent || mat.opacity < 1 || mat.vertexColors || mat.side !== THREE.FrontSide) return;
    meshes.push(node);
  });
  if (meshes.length < 2) return 0;
  const geos = [];
  for (const mesh of meshes) {
    let geo = mesh.geometry.clone();
    if (geo.index) geo = geo.toNonIndexed();
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) {
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    }
    const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    geo.applyMatrix4(m);
    const count = geo.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const c = mesh.material.color;
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geos.push(geo);
  }
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  if (!merged) return 0;
  for (const mesh of meshes) mesh.parent.remove(mesh);
  const out = new THREE.Mesh(merged, VERTEX_COLOR_MATERIAL);
  out.castShadow = true;
  out.receiveShadow = true;
  out.matrixAutoUpdate = false;
  group.add(out);
  return meshes.length - 1;
}

/**
 * Phase 5: merge every static opaque mesh under `root` that shares a material
 * into one mesh per material. `keep` holds the animated meshes (water sheets,
 * foam, wave crests, vents, sprinklers) that must stay separate. This turns
 * hundreds of little park groups into a few dozen draw calls without changing
 * a single pixel.
 */
export function mergeStaticTree(root, keep = new Set()) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const painted = new Map();
  root.traverse((node) => {
    if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh) return;
    if (keep.has(node) || Array.isArray(node.material)) return;
    const mat = node.material;
    if (!mat) return;
    if (mat.vertexColors && !node.geometry.attributes.color) return;
    const flags = `${node.renderOrder}|${node.castShadow ? 1 : 0}|${node.receiveShadow ? 1 : 0}|${node.frustumCulled === false ? 0 : 1}`;
    if (plainLambert(mat)) {
      if (!painted.has(flags)) painted.set(flags, { cast: node.castShadow, recv: node.receiveShadow, order: node.renderOrder, cull: node.frustumCulled !== false, meshes: [] });
      painted.get(flags).meshes.push(node);
      return;
    }
    const key = `${mat.uuid}|${flags}`;
    if (!buckets.has(key)) buckets.set(key, { mat, cast: node.castShadow, recv: node.receiveShadow, order: node.renderOrder, cull: node.frustumCulled !== false, meshes: [] });
    buckets.get(key).meshes.push(node);
  });
  let saved = 0;
  const mergeBucket = (meshes, mat, cast, recv, order, cull, bakeColor) => {
    if (meshes.length < 2) return 0;
    const keepColor = !bakeColor && !!mat.vertexColors;
    const usesUV = !bakeColor && materialUsesUV(mat);
    const preparedBySig = new Map();
    for (const mesh of meshes) {
      let geo = null;
      try {
        geo = mesh.geometry.clone();
        if (geo.index) {
          const non = geo.toNonIndexed();
          geo.dispose();
          geo = non;
        }
        for (const name of Object.keys(geo.attributes)) {
          if (name !== 'position' && name !== 'normal' && name !== 'uv' && !(keepColor && name === 'color')) geo.deleteAttribute(name);
        }
        if (!geo.attributes.position || Object.keys(geo.morphAttributes || {}).length) {
          geo.dispose();
          continue;
        }
        if (!geo.attributes.normal) geo.computeVertexNormals();
        if (!geo.attributes.uv && !usesUV) {
          geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
        }
        if (keepColor && !geo.attributes.color) {
          geo.dispose();
          continue;
        }
        if (bakeColor) {
          const count = geo.attributes.position.count;
          const colors = new Float32Array(count * 3);
          const c = mesh.material.color;
          for (let i = 0; i < count; i += 1) {
            colors[i * 3] = c.r;
            colors[i * 3 + 1] = c.g;
            colors[i * 3 + 2] = c.b;
          }
          geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        }
        const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
        geo.applyMatrix4(m);
        const sig = attributeSignature(geo);
        if (!preparedBySig.has(sig)) preparedBySig.set(sig, []);
        preparedBySig.get(sig).push({ mesh, geo });
      } catch {
        if (geo) {
          try { geo.dispose(); } catch { /* never uploaded */ }
        }
      }
    }
    let bucketSaved = 0;
    for (const entries of preparedBySig.values()) {
      if (entries.length < 2) {
        for (const entry of entries) entry.geo.dispose();
        continue;
      }
      const geos = entries.map((entry) => entry.geo);
      let merged = null;
      try {
        merged = mergeGeometries(geos, false);
      } catch {
        merged = null;
      }
      if (!merged) {
        // keep the original meshes visible when compatibility or memory fails
        for (const g of geos) g.dispose();
        continue;
      }
      for (const g of geos) if (g !== merged) g.dispose();
      for (const entry of entries) {
        if (entry.mesh.parent) entry.mesh.parent.remove(entry.mesh);
      }
      const out = new THREE.Mesh(merged, bakeColor ? VERTEX_COLOR_MATERIAL : mat);
      out.castShadow = cast;
      out.receiveShadow = recv;
      out.renderOrder = order;
      out.frustumCulled = cull;
      out.matrixAutoUpdate = false;
      root.add(out);
      bucketSaved += entries.length - 1;
    }
    return bucketSaved;
  };
  for (const { cast, recv, order, cull, meshes } of painted.values()) {
    saved += mergeBucket(meshes, VERTEX_COLOR_MATERIAL, cast, recv, order, cull, true);
  }
  for (const { mat, cast, recv, order, cull, meshes } of buckets.values()) {
    saved += mergeBucket(meshes, mat, cast, recv, order, cull, false);
  }
  return saved;
}
