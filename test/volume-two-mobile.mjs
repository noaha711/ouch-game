// Phase 5: mobile optimisation and quality control for the Volume 2 flyers.
// Plain node, no Rapier. Covers the real V2 GLB files, lazy menu props, bitmap
// release on eviction, preview clip validation and the mobile preview budget.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as THREE from 'three';
import { VOLUME_TWO_FLYERS } from '../src/volumeTwo.js';
import {
  preloadSkinnedHero,
  preloadVolumeTwoProp,
  isSkinnedHeroReady,
  setSkinnedHeroCacheLimit,
  skinnedHeroCacheInfo,
  __setSkinnedHeroLoaderForTest,
  __resetSkinnedHeroCacheForTest,
} from '../src/skinnedHero.js';
import { makeFlyerPreview } from '../src/volumeTwo/flyerPreview.js';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..');
let checks = 0;
function ok(cond, message) { assert.ok(cond, message); checks += 1; }
function eq(a, b, message) { assert.equal(a, b, message); checks += 1; }

function readGlb(path) {
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  return { buf, json: JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) };
}

/* 1. The real Volume 2 assets stay small, complete and animation-ready. */
{
  let total = 0;
  for (const flyer of VOLUME_TWO_FLYERS) {
    const heroPath = join(ROOT, 'public', 'models', 'v2', flyer.hero);
    const propPath = join(ROOT, 'public', 'models', 'v2', 'props', flyer.prop);
    const portraitPath = join(ROOT, 'public', 'models', 'v2', 'portraits', flyer.portrait);
    ok(existsSync(heroPath), `${flyer.id}: hero GLB exists`);
    ok(existsSync(propPath), `${flyer.id}: prop GLB exists`);
    ok(existsSync(portraitPath), `${flyer.id}: portrait WebP exists`);
    total += statSync(heroPath).size + statSync(propPath).size;
    const { buf, json } = readGlb(heroPath);
    ok(buf.length <= 2.4e6, `${flyer.id}: hero stays under 2.4 MB for mobile`);
    ok(statSync(propPath).size <= 120000, `${flyer.id}: prop stays small for on-demand loading`);
    ok(statSync(portraitPath).size <= 60000, `${flyer.id}: portrait fallback stays small`);
    eq(json.skins.length, 1, `${flyer.id}: one skin`);
    eq(json.skins[0].joints.length, 25, `${flyer.id}: 25 bones`);
    eq(json.meshes.length, 1, `${flyer.id}: one hero mesh`);
    const clips = (json.animations || []).map((a) => a.name);
    ok(clips.includes('Idle') && clips.includes('Showtime'), `${flyer.id}: Idle and Showtime clips present`);
    for (const anim of json.animations) {
      let max = 0;
      for (const s of anim.samplers) {
        const acc = json.accessors[s.input];
        if (acc && Number.isFinite(acc.max?.[0])) max = Math.max(max, acc.max[0]);
      }
      ok(max > 0.2, `${flyer.id}: ${anim.name} has a real duration`);
    }
    const images = json.images || [];
    ok(images.length === 1 && images[0].mimeType === 'image/jpeg', `${flyer.id}: one embedded JPEG atlas`);
    const atlas = json.bufferViews[images[0].bufferView];
    ok(atlas.byteLength < 900000, `${flyer.id}: atlas payload stays under 900 KB`);
    const mats = json.materials || [];
    if (flyer.id === 'ines-mare') {
      const glass = mats.find((m) => m.name === 'CrystalAcrylic');
      ok(glass && glass.alphaMode === 'BLEND' && glass.doubleSided === true, 'ines-mare: acrylic keeps its blend transparency');
    }
  }
  ok(total < 7e6, 'all three hero and prop files stay under 7 MB total');
}

/* 2. ImageBitmap sources are closed when their asset is evicted. */
function bitmapAsset(id, bitmap) {
  const texture = { isTexture: true, source: { data: bitmap }, disposed: 0, dispose() { this.disposed += 1; } };
  const material = { map: texture, disposed: 0, dispose() { this.disposed += 1; } };
  const geometry = { disposed: 0, dispose() { this.disposed += 1; } };
  const skeleton = { disposed: 0, dispose() { this.disposed += 1; } };
  return { id, texture, material, geometry, skeleton, meshes: [{ geometry, material, skeleton }], gltf: { scene: {} }, bones: new Map() };
}
{
  __resetSkinnedHeroCacheForTest();
  let closed = 0;
  __setSkinnedHeroLoaderForTest(async (id) => bitmapAsset(id, { close() { closed += 1; } }));
  setSkinnedHeroCacheLimit(1);
  await preloadSkinnedHero('bitmap-a');
  await preloadSkinnedHero('bitmap-b');
  eq(closed, 1, 'evicted flyer closes its decoded ImageBitmap once');
  await preloadSkinnedHero('bitmap-c');
  eq(closed, 2, 'next eviction closes the next bitmap once');
}
{
  __resetSkinnedHeroCacheForTest();
  let closed = 0;
  const sharedBitmap = { close() { closed += 1; } };
  const otherBitmap = { close() { closed += 1; } };
  __setSkinnedHeroLoaderForTest(async (id) => bitmapAsset(id, id === 'shared-c' ? otherBitmap : sharedBitmap));
  setSkinnedHeroCacheLimit(1);
  await preloadSkinnedHero('shared-a');
  await preloadSkinnedHero('shared-b');
  eq(closed, 0, 'a bitmap shared with a cached flyer is not closed early');
  await preloadSkinnedHero('shared-c');
  eq(closed, 1, 'shared bitmap closes only after its last user is evicted');
}

/* 3. Volume 2 previews request the prop on demand; gameplay hero loads do not. */
{
  __resetSkinnedHeroCacheForTest();
  __setSkinnedHeroLoaderForTest(async (id) => bitmapAsset(id, { close() {} }));
  const hero = await preloadSkinnedHero('zina-torque', { priority: 0 });
  ok(hero && hero.id === 'zina-torque', 'gameplay hero load resolves without a prop');
  eq(skinnedHeroCacheInfo().props.length, 0, 'gameplay hero load does not fetch or cache the menu prop');
  // Node has no page URL for the relative prop fetch; the helper must resolve
  // safely to null instead of rejecting the preview.
  const prop = await preloadVolumeTwoProp('zina-torque');
  ok(prop === null || prop.id === 'zina-torque', 'prop helper resolves safely when the network is unavailable');
  const previewHero = await preloadSkinnedHero('zina-torque', { priority: 0, preview: true });
  ok(isSkinnedHeroReady('zina-torque') && previewHero.id === 'zina-torque', 'preview load resolves even if the optional prop fails');
}

/* 4. flyerPreview rejects broken clips cleanly and disposes its accessory. */
{
  const model = new THREE.Group();
  const hand = new THREE.Object3D(); hand.name = 'wristR';
  const head = new THREE.Object3D(); head.name = 'head';
  model.add(hand, head);
  const accessory = new THREE.Group();
  assert.throws(() => makeFlyerPreview({ model, clips: [], id: 'zina-torque', accessory }),
    /Incompatible volume 2 preview/, 'missing Idle/Showtime clips are rejected');
  ok(!accessory.parent, 'rejected preview does not leave the prop attached');
  assert.throws(() => makeFlyerPreview({ model, clips: [], id: 'zina-torque' }), /Incompatible volume 2 preview/,
    'missing clips rejected without an accessory');
  const idle = new THREE.AnimationClip('Idle', 1.2, []);
  const show = new THREE.AnimationClip('Showtime', 0.8, []);
  const broken = new THREE.AnimationClip('Idle', 0, []);
  assert.throws(() => makeFlyerPreview({ model, clips: [broken, show], id: 'zina-torque' }), /Incompatible volume 2 preview/,
    'zero-length clips are rejected');
  const preview = makeFlyerPreview({ model, clips: [idle, show], id: 'zina-torque', accessory });
  ok(accessory.parent === model, 'preview attaches the menu prop');
  const lateProp = new THREE.Group();
  ok(preview.setAccessory(lateProp) === true && lateProp.parent === model, 'preview can attach a prop that loaded later');
  ok(!accessory.parent, 'replacing the prop detaches the earlier one');
  preview.tick(0.2, {});
  ok(preview.perform() === true, 'Showtime starts');
  ok(preview.perform() === false, 'Showtime does not restart while running');
  preview.tick(0.1, {});
  preview.tick(0.1, { paused: true });
  preview.tick(0.1, { reducedMotion: true });
  preview.reset();
  preview.dispose();
  preview.dispose();
  ok(!lateProp.parent, 'dispose detaches the prop and is safe to repeat');
  const afterDispose = new THREE.Group();
  ok(preview.setAccessory(afterDispose) === false && !afterDispose.parent, 'a disposed preview rejects a late prop');
}

/* 5. Source wiring for mobile render budgets and lifecycle guards. */
{
  const menuSrc = readFileSync(join(ROOT, 'src', 'menu.js'), 'utf8');
  const heroSrc = readFileSync(join(ROOT, 'src', 'skinnedHero.js'), 'utf8');
  const previewSrc = readFileSync(join(ROOT, 'src', 'volumeTwo', 'flyerPreview.js'), 'utf8');
  ok(/const PREVIEW_MOBILE = /.test(menuSrc), 'menu has a mobile preview class');
  ok(/antialias: !PREVIEW_MOBILE/.test(menuSrc), 'mobile preview renderers turn MSAA off');
  ok(/if \(PREVIEW_MOBILE\) renderer\.setPixelRatio\(previewPixelRatio\(\)\)/.test(menuSrc), 'mobile previews use the shared pixel budget');
  const gallerySize = menuSrc.slice(menuSrc.indexOf('function sizeGallery()'), menuSrc.indexOf('function drawGallery()'));
  ok(/if \(gallery\.w === w && gallery\.h === h\) return;/.test(gallerySize), 'gallery skips redundant buffer reallocation');
  const rosterSize = menuSrc.slice(menuSrc.indexOf('function sizeRoster()'), menuSrc.indexOf('const SLIDE'));
  ok(/if \(rosterView\.w === w && rosterView\.h === h\) return;/.test(rosterSize), 'roster skips redundant buffer reallocation');
  ok(/function handleRosterLost\(\)[\s\S]*?clearOutgoing\(\);/.test(menuSrc), 'context loss clears the outgoing slide flyer');
  ok(/load\(id, \{ priority: 0, preview: true \}\)/.test(menuSrc), 'gallery and store previews load props on demand');
  ok(/preloadSkinnedHero\(character\.id, \{ priority: 0, preview: true \}\)/.test(menuSrc), 'store flyer preview loads props on demand');
  ok(/function ensurePreviewProp\(hero\)/.test(menuSrc) && /attachVolumeTwoProp\(hero\)/.test(menuSrc), 'cached gameplay heroes get their preview prop attached on demand');
  ok(/isVolumeTwoPropReady\(c\.id\)/.test(menuSrc), 'store thumbnails wait for the V2 prop');
  ok(/cancelBackgroundSkinnedHeroes\(\[\]\);/.test(menuSrc.slice(menuSrc.indexOf('function stopShopPreviews'), menuSrc.indexOf('function requestShopArt'))), 'leaving the store cancels portrait downloads');
  ok(!/preview\s*\?\s*await/.test(heroSrc) || /LOAD_TIMEOUT_MS/.test(heroSrc), 'hero loading has a timeout guard');
  ok(/LOAD_TIMEOUT_MS/.test(heroSrc) && /timed out/.test(heroSrc), 'stalled hero downloads time out and retry');
  ok(/closeTextureSources/.test(heroSrc), 'evicted ImageBitmaps are closed');
  ok(/backgroundWarmupBlocked/.test(heroSrc) && /backgroundWarmupBlocked\(\)\) return \[\]/.test(heroSrc), 'background warming respects data saver and phones');
  ok(/findByName\(list,\s*'Idle'\)/.test(previewSrc) && /Incompatible volume 2 preview/.test(previewSrc), 'preview validates its clips before playing');
}

__resetSkinnedHeroCacheForTest();
console.log(`volume 2 mobile: ${checks} checks passed`);
