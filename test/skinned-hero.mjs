// Skinned hero asset checks for the whole roster: every flyer GLB is a real
// glTF 2.0 binary with one 11-bone skin matching the Rapier part names,
// normalised skin weights, 1024 px original textures, and a gameplay-sized
// triangle count. Also checks the runtime wiring that puts them in the game.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PART_DEFS } from '../src/ragdoll.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };
const eq = (a, b, m) => { assert.equal(a, b, m); checks += 1; };
const near = (a, b, m, eps = 1e-3) => { assert.ok(Math.abs(a - b) <= eps, `${m}: ${a} vs ${b}`); checks += 1; };

const IDS = [
  'noah', 'chrome-reaper', 'dusty-drifter', 'emerald-ace', 'viper-vale', 'jungle-jinx',
  'jack-crash', 'riot-rex', 'crash-nurse', 'midnight-mercy', 'bonehead',
  'captain-catastrophe', 'nine-to-five', 'throttle', 'castaway', 'vacation-disaster',
  'marisol-vega', 'vesper-hex', 'simone-sparks',
];
const partNames = PART_DEFS.map((p) => p.name);
const summary = [];

function checkFlyer(id) {
  const fname = id === 'noah' ? 'noah-hero.glb' : `${id}-hero.glb`;
  const glbPath = path.join(ROOT, 'public', 'models', fname);
  ok(existsSync(glbPath), `${fname} exists`);
  const buf = readFileSync(glbPath);

  /* GLB container */
  eq(buf.readUInt32LE(0), 0x46546c67, `${id}: GLB magic is glTF`);
  eq(buf.readUInt32LE(4), 2, `${id}: GLB version is 2`);
  eq(buf.readUInt32LE(8), buf.length, `${id}: GLB header length matches file size`);
  const jsonLen = buf.readUInt32LE(12);
  eq(buf.readUInt32LE(16), 0x4e4f534a, `${id}: first chunk is JSON`);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const binLen = buf.readUInt32LE(20 + jsonLen);
  eq(buf.readUInt32LE(24 + jsonLen), 0x004e4942, `${id}: second chunk is BIN`);
  ok(binLen > 1_000_000, `${id}: binary payload contains geometry and textures`);

  /* skin */
  eq(gltf.skins.length, 1, `${id}: one skeleton skin`);
  const skin = gltf.skins[0];
  // Phase 3: the eleven gameplay driver bones stay first and unchanged; any
  // extra joints are named animation helpers (foot/finger/jaw, plus Phase 6
  // tie and check-box helpers) only.
  const allowedHelpers = new Set(['footL', 'footR', 'jaw', 'bowtie', 'wristL', 'wristR',
    'indexL', 'middleL', 'ringL', 'littleL', 'thumbL',
    'indexR', 'middleR', 'ringR', 'littleR', 'thumbR', 'tie', 'mark1L', 'mark2L',
    'pack', 'radio', 'map', 'mapFoldL', 'mapFoldR', 'beads',
    'shield', 'sword', 'coatL', 'coatR', 'watch', 'latch',
    'pistonL', 'pistonR', 'eyeL', 'eyeR', 'centerEye', 'crate',
    'shades', 'lock', 'wave1', 'wave2', 'card', 'drape', 'fringe', 'bob', 'pomR', 'pomL', 'pony', 'ponyTip']);
  ok(skin.joints.length >= 11, `${id}: at least the eleven driver joints`);
  const jointNames = skin.joints.map((i) => gltf.nodes[i].name);
  eq(jointNames.slice(0, 11).join(','), partNames.join(','), `${id}: first eleven joints are the PART_DEFS drivers in order`);
  for (const extra of jointNames.slice(11)) {
    ok(allowedHelpers.has(extra), `${id}: helper joint ${extra} is a named helper`);
  }
  const helperCount = jointNames.length - 11;
  for (const def of PART_DEFS) {
    const node = gltf.nodes[skin.joints[jointNames.indexOf(def.name)]];
    ok(Array.isArray(node.translation), `${id}: ${def.name} bone keeps a rest translation`);
    near(node.translation[0], def.at.x, `${id}: ${def.name} bind x`);
    near(node.translation[1], def.at.y, `${id}: ${def.name} bind y`);
    near(node.translation[2], def.at.z, `${id}: ${def.name} bind z`);
    eq((node.children || []).length, 0, `${id}: ${def.name} bone is a flat root child`);
  }
  for (const name of jointNames.slice(11)) {
    const node = gltf.nodes[skin.joints[jointNames.indexOf(name)]];
    ok(Array.isArray(node.translation), `${id}: helper ${name} keeps a rest translation`);
    eq((node.children || []).length, 0, `${id}: helper ${name} is a flat root child`);
  }
  const ibmAcc = gltf.accessors[skin.inverseBindMatrices];
  eq(ibmAcc.type, 'MAT4', `${id}: inverse bind matrices are MAT4`);
  eq(ibmAcc.count, 11 + helperCount, `${id}: one inverse bind matrix per joint`);
  const ibmView = gltf.bufferViews[ibmAcc.bufferView];
  const ibmOff = binStart + (ibmView.byteOffset || 0) + (ibmAcc.byteOffset || 0);
  for (let j = 0; j < 11; j += 1) {
    const def = PART_DEFS.find((p) => p.name === jointNames[j]);
    const base = ibmOff + j * 64;
    near(buf.readFloatLE(base + 48), -def.at.x, `${id}: ${def.name} inverse bind -x`);
    near(buf.readFloatLE(base + 52), -def.at.y, `${id}: ${def.name} inverse bind -y`);
    near(buf.readFloatLE(base + 56), -def.at.z, `${id}: ${def.name} inverse bind -z`);
  }

  /* geometry */
  function accessorArray(index) {
    const a = gltf.accessors[index];
    const v = gltf.bufferViews[a.bufferView];
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const readers = { 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] };
    const [size, fn] = readers[a.componentType];
    const stride = v.byteStride || comps * size;
    const start = binStart + (v.byteOffset || 0) + (a.byteOffset || 0);
    const out = [];
    for (let i = 0; i < a.count; i += 1) {
      for (let c = 0; c < comps; c += 1) out.push(buf[fn](start + i * stride + c * size));
    }
    return out;
  }
  const mesh = gltf.meshes[0];
  ok(mesh.primitives.length >= 1 && mesh.primitives.length <= 2, `${id}: one or two primitives`);
  let tris = 0;
  const opaque = mesh.primitives[0];
  const pos = gltf.accessors[opaque.attributes.POSITION];
  for (const prim of mesh.primitives) {
    ok(prim.attributes.JOINTS_0 !== undefined, `${id}: primitive has skin joints`);
    ok(prim.attributes.WEIGHTS_0 !== undefined, `${id}: primitive has skin weights`);
    ok(prim.attributes.NORMAL !== undefined, `${id}: primitive has vertex normals`);
    ok(prim.attributes.UV !== undefined || prim.attributes.TEXCOORD_0 !== undefined, `${id}: primitive has UVs`);
    const idx = accessorArray(prim.indices);
    tris += idx.length / 3;
    const weights = accessorArray(prim.attributes.WEIGHTS_0);
    const joints = accessorArray(prim.attributes.JOINTS_0);
    const vcount = gltf.accessors[prim.attributes.POSITION].count;
    eq(weights.length, vcount * 4, `${id}: four weights per vertex`);
    for (let i = 0; i < vcount; i += 1) {
      const w = weights.slice(i * 4, i * 4 + 4);
      const sum = w[0] + w[1] + w[2] + w[3];
      if (Math.abs(sum - 1) > 2e-3) assert.fail(`${id}: vertex ${i} weights sum ${sum}`);
      for (let k = 0; k < 4; k += 1) {
        if (w[k] > 0) {
          const j = joints[i * 4 + k];
          if (j < 0 || j >= 11 + helperCount) assert.fail(`${id}: vertex ${i} joint ${j} out of range`);
        }
      }
    }
    checks += 1;
  }
  // Phase 2 measured budgets for the four art-standard flyers; every other
  // flyer keeps the Phase 1 / Phase 3 budget unchanged.
  const PHASE2_BUDGET = { noah: 20000, 'riot-rex': 24000, 'captain-catastrophe': 28000, bonehead: 36000, 'jungle-jinx': 18000,
    'emerald-ace': 14000, 'midnight-mercy': 15000, throttle: 17000, 'chrome-reaper': 19000, 'marisol-vega': 16000, 'vesper-hex': 16000, 'simone-sparks': 16000 };
  const triBudget = PHASE2_BUDGET[id] ?? 15000;
  ok(tris >= 8000 && tris <= triBudget, `${id}: hero stays in the 8k-${triBudget / 1000}k triangle budget (${tris})`);
  ok(gltf.accessors[opaque.indices].componentType === 5123 || gltf.accessors[opaque.indices].componentType === 5125,
    `${id}: 32/16-bit indices`);

  /* bounds cover a full standing figure centred on the physics rig */
  ok(pos.min[0] > -0.5 && pos.max[0] < 0.5, `${id}: width is a plausible human span`);
  ok(pos.min[1] < -0.85 && pos.max[1] > 0.7, `${id}: feet reach the floor and hair tops the head`);
  const height = pos.max[1] - pos.min[1];
  const maxHeight = (id === 'riot-rex') ? 2.0 : 1.9; // Riot's mohawk adds height.
  ok(height > 1.6 && height < maxHeight, `${id}: height is about 1.7-${maxHeight} m (${height.toFixed(3)})`);

  /* materials and textures */
  ok(gltf.materials.length >= 1 && gltf.materials.length <= 2, `${id}: one or two materials total`);
  const opaqueMat = gltf.materials[opaque.material];
  ok(opaqueMat.pbrMetallicRoughness.baseColorTexture, `${id}: opaque material uses the base colour atlas`);
  ok(opaqueMat.normalTexture, `${id}: opaque material has a normal map`);
  eq(opaqueMat.alphaMode, undefined, `${id}: opaque material is not blended`);
  if (mesh.primitives.length === 2) {
    const glassMat = gltf.materials[mesh.primitives[1].material];
    eq(glassMat.alphaMode, 'BLEND', `${id}: lens material is alpha blended`);
    ok(glassMat.pbrMetallicRoughness.baseColorFactor[3] <= 0.15, `${id}: lenses are nearly clear`);
  }
  const expectImages = opaqueMat.emissiveTexture ? 3 : 2;
  eq(gltf.images.length, expectImages, `${id}: embedded PNG textures match the materials`);
  if (opaqueMat.emissiveTexture) {
    ok(id === 'chrome-reaper', `${id}: only the legendary machine carries an emissive glow map`);
    ok(opaqueMat.emissiveTexture.index >= 0 && opaqueMat.emissiveTexture.index < gltf.textures.length, `${id}: emissive texture binding is valid`);
    const emTex = gltf.textures[opaqueMat.emissiveTexture.index];
    ok(emTex && emTex.source === gltf.images.length - 1, `${id}: emissive texture points at the glow image`);
    ok(Array.isArray(opaqueMat.emissiveFactor) && opaqueMat.emissiveFactor.every((v) => v > 0), `${id}: emissive factor is active`);
    const metaCheck = JSON.parse(readFileSync(path.join(ROOT, 'docs', 'hero-roster', `${id}-meta.json`), 'utf8'));
    eq(metaCheck.emissive, true, `${id}: metadata records emissive support`);
  } else {
    eq(opaqueMat.emissiveTexture, undefined, `${id}: no unused emissive map`);
  }
  for (const img of gltf.images) {
    eq(img.mimeType, 'image/png', `${id}: texture is PNG`);
    const view = gltf.bufferViews[img.bufferView];
    const off = binStart + (view.byteOffset || 0);
    const png = buf.subarray(off, off + (view.byteLength || view.byteLength));
    ok(png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47, `${id}: embedded image has PNG signature`);
    eq(png.readUInt32BE(16), 1024, `${id}: texture width is 1024`);
    eq(png.readUInt32BE(20), 1024, `${id}: texture height is 1024`);
  }
  let metaPath = path.join(ROOT, 'docs', 'hero-roster', `${id}-meta.json`);
  if (id === 'noah' || id === 'riot-rex') {
    const p2 = path.join(ROOT, 'docs', 'hero-roster', `${id}-hero-meta.json`);
    if (existsSync(p2)) metaPath = p2;
  }
  ok(existsSync(metaPath), `${id}: metadata file exists`);
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  eq(meta.triangles, Math.round(tris), `${id}: metadata triangle count matches GLB`);
  eq(meta.bones, 11, `${id}: metadata driver bone count matches`);
  if (meta.totalJoints !== undefined) eq(meta.totalJoints, 11 + helperCount, `${id}: metadata joint count matches GLB helpers`);
  summary.push(`${id}:${Math.round(tris)}`);
}

for (const id of IDS) checkFlyer(id);

/* runtime wiring / fallback path */
const heroSrc = readFileSync(path.join(ROOT, 'src', 'skinnedHero.js'), 'utf8');
const mainSrc = readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8');
const menuSrc = readFileSync(path.join(ROOT, 'src', 'menu.js'), 'utf8');
const studioSrc = readFileSync(path.join(ROOT, 'src', 'studio.js'), 'utf8');
ok(/GLTFLoader/.test(heroSrc), 'runtime loads GLB with Three.js GLTFLoader');
ok(/SkeletonUtils/.test(heroSrc), 'runtime clones a fresh skeleton per flyer instance');
ok(/preloadAllSkinnedHeroes/.test(heroSrc), 'preload-all helper exported');
ok(/applySkinnedMenuPose/.test(heroSrc), 'menu pose helper exported');
ok(/syncSkinnedHero/.test(mainSrc), 'gameplay syncs the skeleton every frame');
ok(/PROTO_KIND === 'd'/.test(mainSrc), 'candidate is gated behind ?proto=d');
ok(/isSkinnedHeroReady\(/.test(mainSrc), 'gameplay falls back when a GLB is not available');
ok(/buildNoah\(ragdoll\.parts\)/.test(mainSrc), 'shipping Noah builder is still present');
ok(/preloadSkinnedHero\(bootHeroId, \{ priority: 0 \}\)/.test(mainSrc), 'gameplay awaits only the selected flyer first');
ok(!/preloadAllSkinnedHeroes\(readyHeroIds\)/.test(mainSrc), 'gameplay does not block startup on owned or full-roster flyers');
ok(/preloadAdjacentSkinnedHeroes/.test(menuSrc), 'menu warms adjacent flyers on demand');
ok(/isSkinnedHeroReady/.test(menuSrc) && /applySkinnedMenuPose/.test(menuSrc), 'menu uses skinned models with fallback');
ok(/PROTOTYPE_KINDS\.d/.test(readFileSync(path.join(ROOT, 'src', 'prototypeCharacters.js'), 'utf8')) || /d:/.test(readFileSync(path.join(ROOT, 'src', 'prototypeCharacters.js'), 'utf8')), 'prototype d is registered');
ok(/PRELOAD|preloadSkinnedHero/.test(heroSrc), 'preload helper exported');
ok(/skinnedHero/.test(studioSrc), 'studio can render the skinned flyers');

/* Phase 2 prototype reconstruction checks */
for (const id of ['noah', 'riot-rex']) {
  const legacyPath = path.join(ROOT, 'public', 'models', 'legacy', `${id}-hero-legacy.glb`);
  ok(existsSync(legacyPath), `${id}: original legacy GLB preserved as fallback`);
  ok(existsSync(path.join(ROOT, 'docs', 'hero-roster', `${id}-hero-legacy-meta.json`)), `${id}: original legacy metadata preserved`);
  ok(existsSync(path.join(ROOT, 'docs', 'hero-roster', `${id}-hero-meta.json`)), `${id}: reconstructed metadata written`);
}
ok(/LEGACY_FALLBACK_IDS/.test(heroSrc) && /hero=legacy|\?hero=legacy|'legacy'/.test(heroSrc), 'heroGlbUrl has a reversible legacy fallback');
ok(/LEGACY_FALLBACK_IDS = new Set\(\['noah', 'riot-rex'\]\)/.test(heroSrc), 'legacy fallback is limited to the two Phase 2 prototypes');
ok(/models\/legacy\/\$\{id\}-hero-legacy\.glb/.test(heroSrc), 'legacy fallback resolves to the preserved model files');

console.log(`skinned hero: ${checks} checks passed across ${IDS.length} flyers (${summary.join(' ')})`);
