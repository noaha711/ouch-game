// Phase 9: measure Marisol Vega's animated envelope (and play reach) offline.
// Mirrors studio.measurePerformance: skinned vertices in hero-root bind space
// for the whole clip (30 Hz) plus the flyer's own idle, using the same solver.
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { performancePoseAt, idlePoseFor, getPerformance } from '../src/flyerPerformance.js';
import { solvePose, DRIVER_BONES, PIVOT, HELPER_REST } from '../src/flyerPerformanceSolver.js';

const id = process.argv[2] || 'marisol-vega';
const glbPath = `public/models/${id}-hero.glb`;
const buf = readFileSync(glbPath);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen + 8;
const bin = buf.subarray(binStart);

const BIND = {
  pelvis: new THREE.Vector3(0, 0, 0), torso: new THREE.Vector3(0, 0.3, 0), head: new THREE.Vector3(0, 0.61, 0),
  armUL: new THREE.Vector3(0.25, 0.28, 0), armLL: new THREE.Vector3(0.25, -0.01, 0), armUR: new THREE.Vector3(-0.25, 0.28, 0), armLR: new THREE.Vector3(-0.25, -0.01, 0),
  thighL: new THREE.Vector3(0.11, -0.29, 0), shinL: new THREE.Vector3(0.11, -0.67, 0), thighR: new THREE.Vector3(-0.11, -0.29, 0), shinR: new THREE.Vector3(-0.11, -0.67, 0),
};
const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function accessor(i) {
  const a = gltf.accessors[i];
  const bv = gltf.bufferViews[a.bufferView];
  const n = comps[a.type];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || 0;
  const out = new Float64Array(a.count * n);
  const size = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
  for (let c = 0; c < a.count; c += 1) {
    for (let k = 0; k < n; k += 1) {
      const at = stride ? off + c * stride + k * size : off + (c * n + k) * size;
      let val = 0;
      if (a.componentType === 5126) val = bin.readFloatLE(at);
      else if (a.componentType === 5123) val = bin.readUInt16LE(at);
      else if (a.componentType === 5125) val = bin.readUInt32LE(at);
      else if (a.componentType === 5121) val = bin.readUInt8(at);
      else if (a.componentType === 5122) val = bin.readInt16LE(at);
      else val = bin.readInt8(at);
      out[c * n + k] = a.normalized && a.componentType !== 5126 ? val / ({ 5121: 255, 5123: 65535, 5120: 127, 5122: 32767 }[a.componentType]) : val;
    }
  }
  return { arr: out, n, count: a.count };
}
const skin = gltf.skins[0];
const jointNames = skin.joints.map((j) => gltf.nodes[j].name);
const ibm = accessor(skin.inverseBindMatrices);
const ibms = jointNames.map((_, j) => new THREE.Matrix4().fromArray(Array.from(ibm.arr.subarray(j * 16, j * 16 + 16))));
const meshPrims = [];
for (const node of gltf.nodes) {
  if (node.mesh === undefined) continue;
  for (const prim of gltf.meshes[node.mesh].primitives) {
    meshPrims.push({
      pos: accessor(prim.attributes.POSITION),
      joints: accessor(prim.attributes.JOINTS_0),
      weights: accessor(prim.attributes.WEIGHTS_0),
    });
  }
}
console.log(id, 'joints', jointNames.length, 'prims', meshPrims.length, 'verts', meshPrims.reduce((n, p) => n + p.pos.count, 0));

const def = getPerformance(id);
const T = new THREE.Matrix4();
const S = jointNames.map((n) => new THREE.Matrix4());
const v = new THREE.Vector3();
const box = { xMin: 1e9, xMax: -1e9, yMin: 1e9, yMax: -1e9, zMin: 1e9, zMax: -1e9, r: 0 };
let samples = 0;
function measure(pose) {
  const A = solvePose(pose);
  jointNames.forEach((name, j) => {
    const bind = HELPER_REST[name] || BIND[name] || new THREE.Vector3(0, 0, 0);
    const M = A.get(name).clone().multiply(T.makeTranslation(bind.x, bind.y, bind.z));
    S[j].multiplyMatrices(M, ibms[j]);
  });
  for (const prim of meshPrims) {
    for (let i = 0; i < prim.pos.count; i += 2) {
      v.set(prim.pos.arr[i * 3], prim.pos.arr[i * 3 + 1], prim.pos.arr[i * 3 + 2]);
      const sx = 0, sy = 0, sz = 0;
      let x = 0, y = 0, z = 0;
      for (let k = 0; k < 4; k += 1) {
        const w = prim.weights.arr[i * 4 + k];
        if (!w) continue;
        const j = prim.joints.arr[i * 4 + k];
        const e = S[j].elements;
        x += w * (e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12]);
        y += w * (e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13]);
        z += w * (e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14]);
      }
      if (x < box.xMin) box.xMin = x; if (x > box.xMax) box.xMax = x;
      if (y < box.yMin) box.yMin = y; if (y > box.yMax) box.yMax = y;
      if (z < box.zMin) box.zMin = z; if (z > box.zMax) box.zMax = z;
      const r = Math.hypot(x, z);
      if (r > box.r) box.r = r;
    }
  }
  samples += 1;
}
const step = 1 / 30;
for (let t = 0; t <= def.duration + 1e-6; t += step) measure(performancePoseAt(id, Math.min(t, def.duration)));
for (let t = 0; t <= 2.4; t += 0.3) measure(idlePoseFor(id, t, false));
const round4 = (x) => Math.round(x * 10000) / 10000;
const out = {
  xMin: round4(box.xMin), xMax: round4(box.xMax), yMin: round4(box.yMin), yMax: round4(box.yMax),
  zMin: round4(box.zMin), zMax: round4(box.zMax), floorY: -0.96, samples, stepHz: 30, measured: '2026-12-22',
};
console.log(JSON.stringify(out));
console.log('reach', JSON.stringify({ r: Math.round(box.r * 1000) / 1000, yMin: round4(box.yMin), yMax: round4(box.yMax) }));
writeFileSync(`files/phase04/${id}-envelope.json`, JSON.stringify({ envelope: out, reach: { r: Math.round(box.r * 1000) / 1000, yMin: round4(box.yMin), yMax: round4(box.yMax) } }, null, 2));
