// Character/ragdoll compatibility: every flyer must be the same 11-body
// ragdoll underneath, with cosmetics that are pure visuals.
//
// These checks are the contract the roster has to keep:
//   - the same eleven part groups the physics creates, no more, no fewer
//   - cosmetics attach inside those part groups and add no bodies/colliders
//   - no character data can carry its own physics values
//   - switching character never rewrites the ragdoll or its configuration
//   - the skeleton and the slim frames still use the shared rig
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CHARACTERS } from '../src/roster.js';
import { stageOf } from '../src/character.js';
import { buildNoah, buildFlyer } from '../src/noahModel.js';
import { COSTUME_PIECES, dressCharacter } from '../src/costume.js';
import { flattenCharacter, disposeCharacterVisual } from '../src/mergeCharacter.js';
import {
  createCharacterMaterial, characterMaterialFor, atlasSizeFor, configureCharacterAtlas, atlasStats,
} from '../src/characterShading.js';

let checks = 0;
function ok(cond, message) {
  assert.ok(cond, message);
  checks += 1;
}
function eq(a, b, message) {
  assert.equal(a, b, message);
  checks += 1;
}

/* The exact body list from ragdoll.js PART_DEFS. */
const PART_NAMES = [
  'pelvis', 'torso', 'head',
  'armUL', 'armLL', 'armUR', 'armLR',
  'thighL', 'shinL', 'thighR', 'shinR',
];
const parts = PART_NAMES.map((name) => ({ name }));

function build(character) {
  const out = character.id === 'noah' ? buildNoah(parts) : buildFlyer(parts, character);
  dressCharacter(out, character);
  // the same batching pass the game runs before the model is drawn: costume
  // pieces fold into the shared character material, so this checks the final
  // runtime materials rather than the intermediate authoring ones
  flattenCharacter(out);
  return out;
}

/* ------------------------------------------------ every flyer, same rig */

for (const c of CHARACTERS) {
  const out = build(c);
  eq(out.size, PART_NAMES.length, `${c.id}: maps every physics part`);
  for (const name of PART_NAMES) ok(out.has(name), `${c.id}: keeps the "${name}" part`);

  // The character contract after the PS2 shading pass: the body and its
  // garments share one cached MeshStandardMaterial bound to one fabric atlas.
  // MeshBasicMaterial is allowed only for glow/transparent pieces, and a lone
  // unmerged costume piece may still be Lambert until it is batched.
  const bodyMaterial = out.userData && out.userData.material;
  if (c.id !== 'bonehead') {
    ok(bodyMaterial && bodyMaterial.isMeshStandardMaterial,
      `${c.id}: body uses the shared standard character material`);
    ok(bodyMaterial && bodyMaterial.userData && bodyMaterial.userData.fabricAtlas,
      `${c.id}: body material carries the fabric atlas`);
    eq(bodyMaterial && bodyMaterial.userData && bodyMaterial.userData.fabricMode, 'standard',
      `${c.id}: body material is on the hero standard pipeline`);
    ok(out.userData && out.userData.atlas === (bodyMaterial && bodyMaterial.userData.fabricAtlas),
      `${c.id}: body and costume share one atlas`);
  }
  let meshes = 0;
  for (const [name, group] of out) {
    ok(group.isGroup, `${c.id}: ${name} is a visual group`);
    eq(group.children.length, 1, `${c.id}: ${name} has one stage and no loose visuals`);
    const stage = group.children[0];
    ok(stage.isGroup, `${c.id}: ${name} stage is a group`);
    eq(stageOf(out, name), stage, `${c.id}: ${name} stage is where cosmetics attach`);
    group.traverse((o) => {
      ok(o.isMesh || o.isGroup, `${c.id}: ${name} contains only meshes/groups`);
      ok(!o.isRigidBody && !o.body && !o.collider, `${c.id}: ${name} has no physics object`);
      if (o.isMesh) {
        meshes += 1;
        ok(o.geometry, `${c.id}: ${name} mesh has geometry`);
        ok(o.material, `${c.id}: ${name} mesh has material`);
        const m = o.material;
        if (!m.transparent) ok(o.castShadow && o.receiveShadow, `${c.id}: ${name} mesh is lit normally`);
        ok(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshBasicMaterial,
          `${c.id}: ${name} uses a shared character pipeline`);
        if (m.isMeshStandardMaterial) {
          const shared = m.userData && m.userData.fabricAtlas && m.userData.fabricMode === 'standard';
          const face = !!m.map && !!m.userData && m.userData.ps2Face === true;
          ok(shared || face, `${c.id}: ${name} standard material is the shared fabric or the painted face`);
          if (shared) {
            if (c.id !== 'bonehead') eq(m, bodyMaterial, `${c.id}: ${name} shares the one body material`);
            ok(m.dithering === true && m.vertexColors === true, `${c.id}: ${name} keeps the dithered vertex-colour pipeline`);
            ok(typeof m.customProgramCacheKey === 'function'
              && m.customProgramCacheKey() === 'ouch-character-fabric-standard-2-ps2',
            `${c.id}: ${name} shares one compiled PS2 shader program`);
            ok(typeof m.onBeforeCompile === 'function', `${c.id}: ${name} carries the shared fabric/PS2 shader hooks`);
            ok(m.roughness >= 0.62 && m.envMapIntensity <= 0.2, `${c.id}: ${name} stays matte, not glossy`);
          }
        } else if (m.isMeshLambertMaterial) {
          ok(!m.map && !m.alphaMap, `${c.id}: ${name} unbatched costume piece stays a plain colour`);
        }
      }
    });
  }
  // The anatomy-first builds batch most of the body; the heaviest skeleton
  // plus costume stays under 120 draw meshes before merging.
  ok(meshes >= 9 && meshes <= 120, `${c.id}: ${meshes} meshes stays inside the mobile budget`);
  ok(meshes <= 120, `${c.id}: costume does not explode the draw count`);
}

/* The skeleton is the one that could tempt a second rig. It must not have one. */
const bonehead = CHARACTERS.find((c) => c.id === 'bonehead');
const skeleton = build(bonehead);
eq(skeleton.size, PART_NAMES.length, 'the skeleton uses the same eleven body parts');
eq([...skeleton.keys()].sort().join(','), [...PART_NAMES].sort().join(','),
  'the skeleton has no extra or missing bones');
ok(bonehead.costume.includes('boneAccessory'), 'the skeleton keeps its cosmetic accessory');
ok(bonehead.style.hair === 'bald', 'the skeleton does not grow hair over the skull');

/* Body shaping is a visual scale on each stage, not a different body. */
// The curvy silhouette gives the pelvis 1.21 (hip 1.2084) on purpose, so the
// readable-shape bound is 1.25 rather than exactly 1.2.
for (const c of CHARACTERS.filter((x) => x.style && x.style.gender && x.style.gender !== 'none')) {
  const shaped = build(c);
  for (const name of PART_NAMES) {
    const stage = stageOf(shaped, name);
    if (name === 'head') continue;
    ok(stage.scale.x > 0.7 && stage.scale.x <= 1.25, `${c.id}: ${name} stays a readable width (${stage.scale.x.toFixed(2)})`);
    ok(stage.scale.z > 0.7 && stage.scale.z <= 1.25, `${c.id}: ${name} stays a readable depth (${stage.scale.z.toFixed(2)})`);
  }
}

/* ------------------------------------------------ no per-character physics */

const ALLOWED = new Set([
  'id', 'name', 'tagline', 'rarity', 'price', 'free', 'personality', 'description',
  'palette', 'style', 'costume', 'animation', 'cue',
]);
for (const c of CHARACTERS) {
  for (const key of Object.keys(c)) {
    ok(ALLOWED.has(key), `${c.id}: "${key}" is cosmetic data, not a gameplay field`);
    ok(!/mass|physics|speed|force|collider|impulse|friction|restitution|joint|radius|weight/i.test(key),
      `${c.id}: "${key}" cannot tune the ragdoll`);
  }
  for (const piece of c.costume) ok(COSTUME_PIECES.has(piece), `${c.id}: "${piece}" is a known cosmetic`);
}

/* Cosmetics live in one module that talks only to Three.js. */
const cosmeticSource = readFileSync(new URL('../src/costume.js', import.meta.url), 'utf8');
const bodySource = readFileSync(new URL('../src/character.js', import.meta.url), 'utf8');
for (const [label, source] of [['costume.js', cosmeticSource], ['character.js', bodySource]]) {
  ok(!/\bRAPIER\b/.test(source), `${label} never imports the physics engine`);
  ok(!/createRigidBody|createCollider|world\.|applyImpulse|setLinvel|setAngvel/.test(source),
    `${label} never creates or moves a physics body`);
}

/* The one place characters are applied must only swap visuals. */
const mainSource = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const start = mainSource.indexOf('function applyHeroCharacter');
const end = mainSource.indexOf('/* ---------------------------------------------------------------- physics */', start);
const applySource = mainSource.slice(start, end);
ok(start > 0 && end > start, 'applyHeroCharacter can be audited');
ok(!/createRigidBody|createCollider|\.collider|\.body\b|CONFIG\.ragdoll|setLinvel|applyImpulse/.test(applySource),
  'switching characters never touches bodies, colliders, joints or tuning');
ok(/ragdoll\.parts/.test(applySource), 'the hero visual is still built onto the shared ragdoll parts');

/* ------------------------------------ shared materials, textures, budget */

// Rebuilding the same character must reuse the cached material and atlas.
const noahDef = CHARACTERS.find((c) => c.id === 'noah');
const noahA = build(noahDef);
const noahB = build(noahDef);
eq(noahA.userData.material, noahB.userData.material, 'rebuilding Noah reuses the cached shared material');
eq(noahA.userData.atlas, noahB.userData.atlas, 'rebuilding Noah reuses the cached fabric atlas');
eq(characterMaterialFor('noah'), noahA.userData.material, 'characterMaterialFor returns the cached material');

// The crowd keeps its cheaper Lambert pipeline, separate from the hero.
const crowdMat = createCharacterMaterial({ atlasKey: 'compat-crowd', scope: 'crowd', standard: false });
eq(crowdMat.isMeshLambertMaterial, true, 'the crowd keeps the cheaper Lambert pipeline');
ok(crowdMat !== noahA.userData.material, 'crowd and hero do not share one material');
ok(crowdMat.customProgramCacheKey() === 'ouch-character-fabric-lambert-2-ps2', 'the crowd shares its own single shader program');

// All hero fabrics compile as one program (constant cache key) and reuse the
// small capped atlas cache instead of one texture per body part.
const programKeys = new Set();
const atlases = new Set();
for (const c of CHARACTERS) {
  const out = build(c);
  const mat = out.userData && out.userData.material;
  if (mat && mat.userData && mat.userData.fabricAtlas) {
    programKeys.add(mat.customProgramCacheKey());
    atlases.add(mat.userData.fabricAtlas);
    eq(mat.userData.fabricAtlas.isDataTexture, true, `${c.id}: atlas is a generated data texture`);
    eq(mat.userData.fabricAtlas.userData.fabricAtlas, true, `${c.id}: atlas is the shared fabric texture`);
  }
}
eq(programKeys.size, 1, 'every hero fabric material shares one compiled shader program');
ok(atlases.size <= CHARACTERS.length, 'several characters can share an atlas');
const stats = atlasStats();
ok(stats.count > 0 && stats.count <= 16, `the atlas cache stays capped (${stats.count} of 16)`);

// Mobile atlas budget: the phone profile caps textures by scope.
const prevWindow = globalThis.window;
globalThis.window = {};
try {
  configureCharacterAtlas({ mobile: true, maxTextureSize: 4096, cores: 4, memory: 4 });
  ok(atlasSizeFor('hero', false) <= 1024, 'phone hero atlas is capped at 1K');
  ok(atlasSizeFor('roster', false) <= 1024, 'phone roster atlas is capped at 1K');
  ok(atlasSizeFor('menu', true) <= 1024, 'phone menu atlas never uses 4K');
  ok(atlasSizeFor('crowd', false) <= 256, 'phone crowd atlas is capped at 256');
  configureCharacterAtlas({ mobile: false, maxTextureSize: 8192, cores: 8, memory: 8 });
  eq(atlasSizeFor('hero', false), 2048, 'desktop hero atlas is 2K');
  eq(atlasSizeFor('crowd', false), 512, 'desktop crowd atlas is 512');
} finally {
  configureCharacterAtlas({ mobile: false, maxTextureSize: 8192, cores: 8, memory: 8 });
  if (prevWindow === undefined) delete globalThis.window;
  else globalThis.window = prevWindow;
}

// Disposal must free the per-model merged geometry only: the shared material
// and fabric atlas stay alive for the next character that asks for them.
{
  const victim = build(noahDef);
  const sharedMat = victim.userData.material;
  // the game hands disposeCharacterVisual the model root, not the part map
  const root = new THREE.Group();
  for (const group of victim.values()) root.add(group);
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    geometries.add(o.geometry);
    materials.add(o.material);
    if (o.material.userData && o.material.userData.fabricAtlas) textures.add(o.material.userData.fabricAtlas);
    if (o.material.map) textures.add(o.material.map);
  });
  let disposedGeo = 0;
  let disposedMat = 0;
  let disposedTex = 0;
  for (const g of geometries) g.addEventListener('dispose', () => { disposedGeo += 1; });
  for (const m of materials) m.addEventListener('dispose', () => { disposedMat += 1; });
  for (const t of textures) t.addEventListener('dispose', () => { disposedTex += 1; });
  disposeCharacterVisual(root);
  ok(disposedGeo > 0, 'disposing a character frees its per-model merged geometry');
  eq(disposedMat, 0, 'disposing a character never frees the shared material');
  eq(disposedTex, 0, 'disposing a character never frees the shared fabric atlas');
  eq(characterMaterialFor('noah'), sharedMat, 'the shared material is still cached after disposal');
}

console.log(`compat: ${checks} checks passed`);
