// Shared helpers for the Phase 9 release check. Plain Node, read-only.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

export function glbPath(id) {
  return path.join(ROOT, 'public', 'models', id === 'noah' ? 'noah-hero.glb' : `${id}-hero.glb`);
}

export function readGlb(id) {
  const file = glbPath(id);
  if (!existsSync(file)) return null;
  const buf = readFileSync(file);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const binLen = buf.readUInt32LE(20 + jsonLen);
  return { buf, gltf, bin: buf.subarray(binStart, binStart + binLen), bytes: buf.length };
}

function readAccessorFloats(glb, index, components) {
  const { gltf, bin } = glb;
  const acc = gltf.accessors[index];
  const bv = gltf.bufferViews[acc.bufferView];
  const comps = components || { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const elemBytes = acc.componentType === 5126 ? 4 : acc.componentType === 5123 ? 2 : 1;
  const stride = bv.byteStride || comps * elemBytes;
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Float64Array(acc.count * comps);
  const dv = new DataView(bin.buffer, bin.byteOffset + base);
  for (let i = 0; i < acc.count; i += 1) {
    for (let c = 0; c < comps; c += 1) {
      const off = i * stride + c * elemBytes;
      let v;
      if (acc.componentType === 5126) v = dv.getFloat32(off, true);
      else if (acc.componentType === 5123) v = dv.getUint16(off, true) / (acc.normalized ? 65535 : 1);
      else v = dv.getUint8(off) / (acc.normalized ? 255 : 1);
      out[i * comps + c] = v;
    }
  }
  return { values: out, count: acc.count, comps };
}

/** Inspect the actual GLB: skins, weights, textures, triangles, emissive binding. */
export function inspectGlb(id) {
  const glb = readGlb(id);
  if (!glb) return { id, exists: false };
  const { gltf, bytes } = glb;
  const skin = gltf.skins && gltf.skins[0];
  const jointNames = skin ? skin.joints.map((j) => gltf.nodes[j].name) : [];
  let triangles = 0;
  let maxWeightErr = 0;
  let badWeightVerts = 0;
  let weightedVerts = 0;
  let primitives = 0;
  const boneVertexCounts = {};
  for (const mesh of gltf.meshes || []) {
    for (const prim of mesh.primitives || []) {
      primitives += 1;
      const idx = gltf.accessors[prim.indices];
      triangles += idx ? idx.count / 3 : 0;
      const wAcc = prim.attributes && prim.attributes.WEIGHTS_0;
      const jAcc = prim.attributes && prim.attributes.JOINTS_0;
      if (wAcc === undefined) continue;
      const w = readAccessorFloats(glb, wAcc, 4);
      const j = jAcc !== undefined ? readAccessorFloats(glb, jAcc, 4) : null;
      for (let i = 0; i < w.count; i += 1) {
        let sum = 0;
        for (let c = 0; c < 4; c += 1) sum += w.values[i * 4 + c];
        const err = Math.abs(sum - 1);
        if (err > maxWeightErr) maxWeightErr = err;
        if (err > 1e-3) badWeightVerts += 1;
        weightedVerts += 1;
        if (j) {
          // Count the dominant bone for the rib/torso evidence.
          let best = 0;
          let bestW = -1;
          for (let c = 0; c < 4; c += 1) {
            const wv = w.values[i * 4 + c];
            if (wv > bestW) { bestW = wv; best = j.values[i * 4 + c]; }
          }
          const name = jointNames[best] || `joint${best}`;
          boneVertexCounts[name] = (boneVertexCounts[name] || 0) + 1;
        }
      }
    }
  }
  const textures = (gltf.textures || []).map((t, i) => {
    const img = gltf.images && gltf.images[t.source];
    return { index: i, source: t.source, name: img ? img.name || img.mimeType : null, bytes: null };
  });
  const materials = (gltf.materials || []).map((m) => ({
    name: m.name,
    emissiveTexture: m.emissiveTexture ? m.emissiveTexture.index : null,
    emissiveFactor: m.emissiveFactor || null,
    baseColorTexture: m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture
      ? m.pbrMetallicRoughness.baseColorTexture.index : null,
  }));
  return {
    id, exists: true, bytes, triangles, primitives, jointNames,
    helperBones: jointNames.slice(11),
    textures, materials,
    weightedVerts, maxWeightErr, badWeightVerts,
    boneVertexCounts,
    hasEmissive: materials.some((m) => m.emissiveTexture !== null),
  };
}
