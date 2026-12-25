// Phase 6 garment checks: fabric atlas budgets, separate garment layers,
// hood/stitch/finger geometry and the shared crowd material.
import assert from 'node:assert/strict';
import {
  configureCharacterAtlas, allows4kAtlas, atlasSizeFor, characterAtlas,
  atlasStats,
} from '../src/characterShading.js';
import { buildNoah, buildFlyer } from '../src/noahModel.js';
import { dressCharacter } from '../src/costume.js';
import { flattenCharacter } from '../src/mergeCharacter.js';
import { CHARACTERS } from '../src/characterCatalog.js';
import { PART_DEFS } from '../src/ragdoll.js';
import { npcIdentity } from '../src/npcCrowd.js';
import { buildNpcCharacter } from '../src/npcCharacters.js';

// The atlas sizing policy is defined for browsers; Node caps textures at 128
// so tests stay fast, so unlock the browser branch only while reading sizes.
const nodeWindow = typeof window === 'undefined';
if (nodeWindow) globalThis.window = {};

let checks = 0;
function ok(cond, message) {
  assert.ok(cond, message);
  checks += 1;
}
function eq(a, b, message) {
  assert.equal(a, b, message);
  checks += 1;
}

const parts = () => PART_DEFS.map((p) => ({ name: p.name }));

/* ------------------------------------------------------------ atlas budgets */
configureCharacterAtlas({ mobile: false, maxTextureSize: 8192, cores: 8, memory: 8, software: false });
ok(allows4kAtlas(), 'desktop hero menu may use 4K');
eq(atlasSizeFor('hero'), 2048, 'desktop hero atlas is 2K');
eq(atlasSizeFor('crowd'), 512, 'desktop crowd atlas is 512');
eq(atlasSizeFor('menu', true), 4096, 'desktop menu preview may use 4K');

configureCharacterAtlas({ mobile: true, maxTextureSize: 4096, cores: 8, memory: 8, software: false });
ok(!allows4kAtlas(), 'phone never uses 4K');
eq(atlasSizeFor('hero'), 1024, 'phone hero atlas is 1K');
eq(atlasSizeFor('crowd'), 256, 'phone crowd atlas is 256');
eq(atlasSizeFor('menu', true), 1024, 'phone menu preview stays 1K');

configureCharacterAtlas({ mobile: false, maxTextureSize: 8192, cores: 4, memory: 4, software: false });
ok(!allows4kAtlas(), 'low-core desktop stays off 4K');
eq(atlasSizeFor('menu', true), 2048, 'low-core menu falls back to 2K');

configureCharacterAtlas({ mobile: false, maxTextureSize: 8192, cores: 16, memory: 16, software: true });
ok(!allows4kAtlas(), 'software renderer stays off 4K');

if (nodeWindow) delete globalThis.window;

configureCharacterAtlas({ mobile: false, maxTextureSize: 8192, cores: 8, memory: 8, software: false });
const a = characterAtlas({ key: 'shared-test', scope: 'crowd' });
const b = characterAtlas({ key: 'shared-test', scope: 'crowd' });
ok(a === b, 'same crowd key reuses one atlas texture');
ok(a.generateMipmaps === true, 'atlas has mipmaps');
ok(atlasStats().count >= 1, 'atlas cache reports entries');

/* ----------------------------------------------------------- Noah garments */
const noah = buildNoah(parts());
ok(noah instanceof Map && noah.size === 11, 'Noah builds eleven parts');
const noahMaterial = noah.get('torso').children[0].children[0].material;
eq(noahMaterial.userData.fabricMode, 'standard', 'Noah uses the standard material');
ok(noahMaterial.userData.fabricAtlas === true || noahMaterial.userData.fabricAtlas, 'Noah material has an atlas');

let noahTris = 0;
const noahTiles = new Set();
const torsoGeo = noah.get('torso').children[0].children[0].geometry;
for (const [, group] of noah) {
  const mesh = group.children[0].children[0];
  if (!mesh || !mesh.isMesh) continue;
  const geo = mesh.geometry;
  noahTris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  ok(!!geo.getAttribute('uv'), 'garment geometry keeps UVs');
  const surf = geo.getAttribute('aSurf');
  ok(surf && surf.itemSize === 4, 'garment geometry has vec4 surface data');
  for (let i = 0; i < surf.count; i += 1) noahTiles.add(surf.array[i * 4 + 3]);
  for (const extra of group.children[0].children) {
    if (extra.isMesh && extra !== mesh) noahTris += (extra.geometry.index ? extra.geometry.index.count : extra.geometry.attributes.position.count) / 3;
  }
}
ok(noahTris <= 250000, `Noah stays under 250k (${Math.round(noahTris)})`);
for (const tile of [-1, 0, 1, 2, 3, 4, 6]) ok(noahTiles.has(tile), `Noah uses fabric/surface tile ${tile}`);

// the hood sits behind the neck on the torso shell
const pos = torsoGeo.attributes.position;
let hoodVerts = 0;
for (let i = 0; i < pos.count; i += 1) {
  if (pos.getY(i) > 0.08 && pos.getZ(i) < -0.085) hoodVerts += 1;
}
ok(hoodVerts > 30, 'hood geometry is present behind the neck');
// both bare skin and cloth are present on the dressed torso/pelvis
const surfTorso = torsoGeo.getAttribute('aSurf');
let skinTorso = 0;
let clothTorso = 0;
for (let i = 0; i < surfTorso.count; i += 1) {
  const tile = surfTorso.array[i * 4 + 3];
  if (tile === -1) skinTorso += 1;
  if (tile >= 0) clothTorso += 1;
}
ok(skinTorso > 50 && clothTorso > 200, 'Noah has a skin body under separate garments');
const pelvisGeo = noah.get('pelvis').children[0].children[0].geometry;
const surfPelvis = pelvisGeo.getAttribute('aSurf');
let pelvisSkin = 0;
let pelvisDenim = 0;
for (let i = 0; i < surfPelvis.count; i += 1) {
  const tile = surfPelvis.array[i * 4 + 3];
  if (tile === -1) pelvisSkin += 1;
  if (tile === 2) pelvisDenim += 1;
}
ok(pelvisSkin > 30 && pelvisDenim > 100, 'pelvis skin base and denim garment are separate');

// fingers fan with visible gaps between the four finger tubes
const handGeo = noah.get('armLL').children[0].children[0].geometry;
const hp = handGeo.attributes.position;
const xs = [];
for (let i = 0; i < hp.count; i += 1) {
  const y = hp.getY(i);
  if (y < -0.247 && y > -0.253) xs.push(hp.getX(i));
}
xs.sort((p, q) => p - q);
let gaps = 0;
let prev = xs[0];
for (const x of xs.slice(1)) {
  if (x - prev > 0.006) gaps += 1;
  prev = x;
}
ok(gaps >= 3, 'four fingers are separated');

/* ------------------------------------------------------------- flyer dress */
const office = CHARACTERS.find((c) => c.id === 'nine-to-five');
const viper = CHARACTERS.find((c) => c.id === 'viper-vale');
const officeRaw = buildFlyer(parts(), office);
const officeTiles = [];
for (const [, group] of officeRaw) {
  const mesh = group.children[0].children[0];
  if (!mesh || !mesh.isMesh) continue;
  const s = mesh.geometry.getAttribute('aSurf');
  if (s) for (let i = 0; i < s.count; i += 1) officeTiles.push(s.array[i * 4 + 3]);
}
ok(officeTiles.includes(2), 'office flyer has a denim trouser garment');
const viperRaw = buildFlyer(parts(), viper);
let viperDenim = 0;
for (const [, group] of viperRaw) {
  const mesh = group.children[0].children[0];
  if (!mesh || !mesh.isMesh) continue;
  const s = mesh.geometry.getAttribute('aSurf');
  if (s) for (let i = 0; i < s.count; i += 1) if (s.array[i * 4 + 3] === 2) viperDenim += 1;
}
eq(viperDenim, 0, 'bare-legged flyer does not get hidden trousers');

const dressed = buildFlyer(parts(), office);
dressCharacter(dressed, office);
flattenCharacter(dressed);
let mergedTris = 0;
for (const [name, group] of dressed) {
  let found = 0;
  group.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.material || !mesh.material.userData || !mesh.material.userData.fabricAtlas) return;
    found += 1;
    const geo = mesh.geometry;
    mergedTris += geo.attributes.position.count / 3;
    ok(!!geo.getAttribute('aSurf'), `${name} keeps surface data after merge`);
  });
  ok(found >= 1, `${name} keeps the character atlas after merge`);
}
ok(mergedTris <= 250000, `dressed office flyer stays under 250k (${Math.round(mergedTris)})`);

/* ---------------------------------------------------------- crowd atlas */
const student = npcIdentity(8, 0);
// the painted face needs a browser canvas; body, garments and materials do not
const npcParts = () => parts().filter((p) => p.name !== 'head');
const npcA = buildNpcCharacter(npcParts(), student);
const npcB = buildNpcCharacter(npcParts(), student, { lod: 0.4 });
const npcMat = npcA.get('torso').children[0].children[0].material;
eq(npcMat.userData.fabricMode, 'lambert', 'crowd uses the cheaper Lambert material');
eq(npcMat.userData.fabricAtlas.userData.scope, 'crowd', 'crowd material samples a crowd atlas');
const npcMatB = npcB.get('torso').children[0].children[0].material;
ok(npcMat === npcMatB, 'crowd builds with the same palette share one material/atlas');
const npcTiles = new Set();
let npcHoodVerts = 0;
for (const [, group] of npcA) {
  const mesh = group.children[0].children[0];
  if (!mesh || !mesh.isMesh) continue;
  const s = mesh.geometry.getAttribute('aSurf');
  if (!s) continue;
  for (let i = 0; i < s.count; i += 1) npcTiles.add(s.array[i * 4 + 3]);
}
for (const tile of [-1, 1, 2, 4]) ok(npcTiles.has(tile), `hoodie citizen uses fabric tile ${tile}`);
const npcTorsoGeo = npcA.get('torso').children[0].children[0].geometry;
const nt = npcTorsoGeo.attributes.position;
const ntSurf = npcTorsoGeo.getAttribute('aSurf');
for (let i = 0; i < nt.count; i += 1) {
  if (ntSurf.array[i * 4 + 3] === 1 && nt.getY(i) > 0.10 && nt.getZ(i) < -0.075) npcHoodVerts += 1;
}
ok(npcHoodVerts > 10, 'hoodie citizen wears a hood behind the neck');

configureCharacterAtlas({ mobile: true, maxTextureSize: 4096, cores: 8, memory: 8, software: false });
const npcM = buildNpcCharacter(npcParts(), student);
eq(npcM.get('torso').children[0].children[0].material.userData.fabricAtlas.userData.scope, 'crowd', 'phone crowd material samples the shared crowd atlas');

console.log(`garments: ${checks} checks passed`);
