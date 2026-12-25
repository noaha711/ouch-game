// Phase 6 — Splash World geometry merge repairs, palette safety and lazy-river entry.
//
// 1. mergeStatic joins two UV-less strips with ten UV boxes (the exact river
//    coping + bridge rail group), keeping every triangle and every original alive.
// 2. Incompatible buffers, textured UV-less meshes and shared geometries are
//    never merged destructively or disposed.
// 3. mergeParts never hands back or disposes the caller's buffers.
// 4. paletteIndex wraps negative coordinates into a non-empty palette.
// 5. A body on the river bank can still slide over the flush edge into the water.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeStatic, mergeParts, mergeStaticTree } from '../src/merge.js';
import { paletteIndex } from '../src/city.js';
import { CONFIG } from '../src/config.js';
import { createRagdoll } from '../src/ragdoll.js';
import { createParkLevel } from '../src/park.js';
import { RIVER } from '../src/river.js';

let checks = 0;
let failures = 0;
const ok = (cond, msg, extra = '') => {
  checks += 1;
  if (!cond) { failures += 1; console.log(`  FAIL: ${msg}${extra ? ` (${extra})` : ''}`); }
  else console.log(`  ok: ${msg}${extra ? ` (${extra})` : ''}`);
};

function stripGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, 1, 0, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 0, 1, 1,
  ], 3));
  g.setIndex([0, 1, 2, 3, 4, 5]);
  g.computeVertexNormals();
  return g;
}

console.log('1. river deck style merge: two UV-less strips + ten UV boxes');
{
  const material = new THREE.MeshLambertMaterial({ color: 0xf7f3ea });
  const group = new THREE.Group();
  const originals = [];
  for (let i = 0; i < 2; i += 1) {
    const m = new THREE.Mesh(stripGeometry(), material);
    m.position.set(0, i, 0);
    group.add(m);
    originals.push(m);
  }
  for (let i = 0; i < 10; i += 1) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    m.position.set(i, 0, 0);
    group.add(m);
    originals.push(m);
  }
  let disposed = 0;
  for (const m of originals) m.geometry.addEventListener('dispose', () => { disposed += 1; });
  const res = mergeStatic(group);
  ok(res.merged === 1, 'one replacement mesh was created', `merged ${res.merged}`);
  ok(group.children.length === 1, 'the twelve originals were replaced by one mesh');
  const out = group.children[0];
  const tris = out.geometry.attributes.position.count / 3;
  ok(tris === 124, 'all 124 triangles survive (2 strips x 2 + 10 boxes x 12)', `${tris}`);
  ok(!!out.geometry.attributes.uv, 'the replacement carries a UV attribute');
  ok(originals.every((m) => m.parent === null), 'originals were removed from the group');
  ok(disposed === 0, 'original geometry buffers were not disposed');
}

console.log('\n2. incompatible geometry and failure safety');
{
  // Extra attribute mismatch: neither mesh may be removed or disposed.
  const material = new THREE.MeshLambertMaterial({ color: 0x888888 });
  const group = new THREE.Group();
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  b.geometry.setAttribute('extra', new THREE.BufferAttribute(new Float32Array(b.geometry.attributes.position.count), 1));
  group.add(a, b);
  let disposed = 0;
  a.geometry.addEventListener('dispose', () => { disposed += 1; });
  const res = mergeStatic(group);
  ok(res.merged === 0 && group.children.length === 2, 'mismatched extra attributes leave both meshes visible');
  ok(res.untouched.length === 2, 'both mismatched meshes are reported untouched');
  ok(disposed === 0, 'mismatched originals are not disposed');

  // A textured material with a missing UV set must not get guessed UVs.
  const textureMat = new THREE.MeshLambertMaterial({ map: new THREE.Texture() });
  const texGroup = new THREE.Group();
  const strip = new THREE.Mesh(stripGeometry(), textureMat);
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), textureMat);
  texGroup.add(strip, box);
  const texRes = mergeStatic(texGroup);
  ok(texRes.merged === 0 && texGroup.children.length === 2, 'textured UV-less strip is kept apart from the box');
  ok(!strip.geometry.attributes.uv, 'the original strip was not mutated with zero UVs');

  // Two identical UV-boxes alongside the textured strip still merge safely.
  const texGroup2 = new THREE.Group();
  const tStrip = new THREE.Mesh(stripGeometry(), textureMat);
  const tBox1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), textureMat);
  const tBox2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), textureMat);
  texGroup2.add(tStrip, tBox1, tBox2);
  const texRes2 = mergeStatic(texGroup2);
  ok(texRes2.merged === 1 && texGroup2.children.length === 2, 'compatible textured boxes merge while the strip stays');

  // Missing positions: preparation fails, originals stay.
  const badGroup = new THREE.Group();
  const good1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  const bad = new THREE.Mesh(new THREE.BufferGeometry(), material);
  const good2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  badGroup.add(good1, bad, good2);
  const badRes = mergeStatic(badGroup);
  ok(badRes.merged === 1, 'only the two valid boxes merge around an empty geometry');
  ok(bad.parent === badGroup, 'the invalid original stays in the group');
  ok(badRes.untouched.includes(bad), 'the invalid original is untouched');

  // Shared geometry: removing the meshes must not dispose the shared buffer.
  const shared = new THREE.BoxGeometry(1, 1, 1);
  const sharedGroup = new THREE.Group();
  sharedGroup.add(new THREE.Mesh(shared, material), new THREE.Mesh(shared, material));
  let sharedDisposed = 0;
  shared.addEventListener('dispose', () => { sharedDisposed += 1; });
  const sharedRes = mergeStatic(sharedGroup);
  ok(sharedRes.merged === 1 && sharedGroup.children.length === 1, 'shared geometry meshes merge');
  ok(sharedDisposed === 0, 'the shared source geometry is not disposed');
  ok(shared.attributes.position.count > 0, 'the shared source geometry is still intact');

  // mergeParts copies inputs and never disposes them.
  const src = new THREE.BoxGeometry(1, 1, 1);
  let srcDisposed = 0;
  src.addEventListener('dispose', () => { srcDisposed += 1; });
  const part = mergeParts([src], material);
  ok(!!part && part.geometry !== src, 'mergeParts gives the mesh its own geometry');
  part.geometry.dispose();
  ok(srcDisposed === 0 && src.attributes.position.count > 0, 'disposing the merged mesh leaves the input alive');
  const mixed = mergeParts([new THREE.BoxGeometry(1, 1, 1), stripGeometry()], material);
  ok(!!mixed, 'mergeParts normalises indexed and non-indexed painted parts');
  mixed.geometry.dispose();

  // mergeStaticTree keeps textured UV-less originals and merges compatible ones.
  const root = new THREE.Group();
  const e = new THREE.Mesh(stripGeometry(), textureMat);
  const f1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), textureMat);
  const f2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), textureMat);
  root.add(e, f1, f2);
  const treeSaved = mergeStaticTree(root);
  ok(treeSaved === 1 && root.children.length === 2, 'mergeStaticTree merges the compatible pair and keeps the strip');
  ok(e.parent === root && !e.geometry.attributes.uv, 'mergeStaticTree leaves the UV-less textured strip unchanged');
}

console.log('\n3. palette index wraps negative coordinates');
{
  const palettes = [5, 6, 1];
  for (const n of palettes) {
    let allValid = true;
    for (let i = -40; i <= 40; i += 1) {
      const k = paletteIndex(i, n);
      if (!(k >= 0 && k < n && Number.isInteger(k)) || k !== ((i % n) + n) % n) allValid = false;
    }
    ok(allValid, `paletteIndex(${n}): every index -40..40 stays inside the palette and matches positive modulo`);
  }
  ok(paletteIndex(-8, 5) === 2, 'clothesline at x = -8 starts at palette slot 2');
  ok(paletteIndex(7.5 | 0, 5) === (((7 % 5) + 5) % 5), 'positive coordinate uses the same rule');
  ok(paletteIndex(-3, 0) === 0, 'an empty palette safely yields 0');
}

console.log('\n4. lazy river bank entry through the merged edge');
{
  await RAPIER.init();
  const g = Math.abs(CONFIG.physics.gravity);
  const world = new RAPIER.World({ x: 0, y: -g, z: 0 });
  world.timestep = CONFIG.physics.timestep;
  const level = createParkLevel(RAPIER, world, { crowdDensity: 0, waterDetail: 0.3 });
  const ragdoll = createRagdoll(RAPIER, world, CONFIG);
  const { pts, length } = level.riverPath();
  const frac = 0.125;
  let spot = pts[0];
  let best = 2;
  for (const p of pts) {
    let d = Math.abs(((p.s / length) % 1 + 1) % 1 - frac);
    if (d > 0.5) d = 1 - d;
    if (d < best) { best = d; spot = p; }
  }
  const side = 1;
  const off = RIVER.width / 2 + RIVER.wall + 1.0;
  const from = { x: spot.x + spot.n.x * side * off, y: 0.95, z: spot.z + spot.n.z * side * off };
  const dir = { x: -spot.n.x * side, y: 0, z: -spot.n.z * side };
  ragdoll.hold(from, 0);
  ragdoll.launch(dir, 5.0, 1);
  let sim = 0;
  for (let i = 0; i < Math.round(2.2 / CONFIG.physics.timestep); i += 1) {
    world.step();
    sim += CONFIG.physics.timestep;
    level.playerWater(CONFIG.physics.timestep, ragdoll, sim, { x: 0, z: 0 });
  }
  const p = ragdoll.pelvisPos();
  const where = level.riverAt(p.x, p.z);
  ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), 'bank entry left the body finite');
  ok(where.inside, 'pelvis reached the river channel past the flush edge', `dist ${where.dist.toFixed(2)} half ${(RIVER.width / 2).toFixed(2)}`);
  ok(p.y < RIVER.surface + 0.9 && p.y > RIVER.floor - 0.2, 'body is in the water at river level, not held on a barrier', `pelvis y ${p.y.toFixed(2)}`);
}

console.log(`\n${'-'.repeat(64)}`);
if (failures) {
  console.log(`FAIL — ${failures} of ${checks} Phase 6 environment checks failed`);
  process.exit(1);
}
console.log(`OK: ${checks} Phase 6 environment checks pass`);
