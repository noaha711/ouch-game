// Mobile batching checks: a flyer's dense primitive build collapses to a
// handful of draw calls per preview, special materials survive, and the
// per-model buffers are released when a model is replaced.
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/characterCatalog.js';
import { buildNoah, buildFlyer } from '../src/noahModel.js';
import { dressCharacter } from '../src/costume.js';
import { disposeCharacterVisual, flattenCharacter } from '../src/mergeCharacter.js';

let checks = 0;
function ok(cond, message) {
  assert.ok(cond, message);
  checks += 1;
}
function eq(a, b, message) {
  assert.equal(a, b, message);
  checks += 1;
}

const PART_NAMES = [
  'pelvis', 'torso', 'head', 'armUL', 'armLL', 'armUR', 'armLR',
  'thighL', 'shinL', 'thighR', 'shinR',
];
const parts = PART_NAMES.map((name) => ({ name }));

for (const character of CHARACTERS) {
  const built = character.id === 'noah' ? buildNoah(parts) : buildFlyer(parts, character);
  dressCharacter(built, character);
  let raw = 0;
  for (const group of built.values()) group.traverse((o) => { if (o.isMesh) raw += 1; });

  flattenCharacter(built);
  let batch = 0;
  let merged = 0;
  let triangles = 0;
  const geometries = new Set();
  for (const [name, group] of built) {
    const stage = group.children[0];
    let count = 0;
    stage.traverse((o) => {
      if (!o.isMesh) return;
      count += 1;
      batch += 1;
      if (o.geometry.attributes.position) triangles += o.geometry.attributes.position.count / 3;
      if (o.userData.mergedGeometry || o.material.vertexColors) {
        ok(!geometries.has(o.geometry), `${character.id}: ${name} has its own batch geometry`);
        geometries.add(o.geometry);
        merged += 1;
        ok(o.material.vertexColors, `${character.id}: ${name} merged mesh uses vertex colours`);
        ok(o.geometry.attributes.color, `${character.id}: ${name} merged mesh carries colours`);
        ok(o.geometry.attributes.position, `${character.id}: ${name} merged mesh has positions`);
      }
    });
    ok(count >= 1, `${character.id}: ${name} still has visible geometry`);
    ok(count <= 4, `${character.id}: ${name} stays at four draw calls or fewer`);
  }
  ok(raw >= 8, `${character.id}: the authored build is still detailed`);
  ok(batch <= 32, `${character.id}: ${batch} draw calls fits the mobile preview budget`);
  ok(triangles <= 250000, `${character.id}: ${Math.round(triangles)} triangles stays under 250k`);
  ok(merged >= 9, `${character.id}: most parts were batched`);
  ok(batch <= raw, `${character.id}: batching does not add draw calls`);
}

/* Glow and transparent lenses keep their own pipeline. */
{
  const chrome = CHARACTERS.find((c) => c.id === 'chrome-reaper');
  const robot = buildFlyer(parts, chrome);
  dressCharacter(robot, chrome);
  flattenCharacter(robot);
  let glow = 0;
  for (const group of robot.values()) group.traverse((o) => { if (o.isMesh && o.userData.glow) glow += 1; });
  ok(glow >= 1, 'the reaper keeps a separate glowing mesh');

  const noah = CHARACTERS[0];
  const glasses = buildNoah(parts);
  dressCharacter(glasses, noah);
  flattenCharacter(glasses);
  let transparent = 0;
  for (const group of glasses.values()) group.traverse((o) => { if (o.isMesh && o.material.transparent) transparent += 1; });
  ok(transparent >= 1, 'transparent lenses are not flattened into opaque geometry');
}

/* Replacing a model releases only its own merged buffers. */
{
  const noah = CHARACTERS[0];
  const built = buildNoah(parts);
  dressCharacter(built, noah);
  flattenCharacter(built);
  const merged = [];
  let shared = null;
  for (const group of built.values()) {
    group.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.mergedGeometry || o.material.vertexColors) merged.push(o);
      else if (o.material.transparent) shared = o;
    });
  }
  let released = 0;
  for (const mesh of merged) mesh.geometry.addEventListener('dispose', () => { released += 1; });
  let sharedReleased = 0;
  if (shared) shared.geometry.addEventListener('dispose', () => { sharedReleased += 1; });
  const first = [...built.values()][0];
  disposeCharacterVisual(first);
  eq(released, 1, 'disposing one body part releases its merged buffer');
  if (shared) eq(sharedReleased, 0, 'shared primitive geometry is not disposed');
  ok(merged[0].geometry.attributes.position, 'the merged geometry was a real buffer');

  for (const group of built.values()) if (group !== first) disposeCharacterVisual(group);
  eq(released, merged.length, 'every part batch releases exactly once');
  ok(merged.length >= 9, 'every part had a batch to release');
}

console.log(`merge: ${checks} checks passed`);
