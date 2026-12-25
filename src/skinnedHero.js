// Phase 2 skinned hero: loads the offline-generated original GLB with
// GLTFLoader and drives its skeleton from the existing eleven Rapier bodies.
//
// The visual mesh is one continuous SkinnedMesh whose bones sit at the same
// eleven rest origins as PART_DEFS. Each physics body transform is copied into
// its bone node directly; inverse bind matrices (stored in the GLB) convert the
// bind-pose vertices into that body's space, and blended weights across
// shoulders, neck, elbows, hips and knees let the skin bend instead of snapping.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PART_DEFS } from './ragdoll.js';
import { gfxNoteDisposed } from './gfx.js';
import { GESTURE_DURATION, ramp, blinkAmount, browAmount } from './crashPresentation.js';
import { makeFlyerPreview } from './volumeTwo/flyerPreview.js';
import { isVolumeTwoFlyer, volumeTwoHeroUrl, volumeTwoPropUrl } from './volumeTwo.js';

export const HERO_FLYER_IDS = [
  'noah', 'chrome-reaper', 'dusty-drifter', 'emerald-ace', 'viper-vale', 'jungle-jinx',
  'jack-crash', 'riot-rex', 'crash-nurse', 'midnight-mercy', 'bonehead',
  'captain-catastrophe', 'nine-to-five', 'throttle', 'castaway', 'vacation-disaster',
  'marisol-vega', 'vesper-hex', 'simone-sparks',
  'zina-torque', 'ines-mare', 'ruby-encore',
];

// Reconstructed prototype heroes keep their original models as a reversible
// fallback.  Add ?hero=legacy (or ?legacy=1) to the page URL to load the
// preserved originals; no other roster character is affected.
const LEGACY_FALLBACK_IDS = new Set(['noah', 'riot-rex']);
export function legacyHeroModelsRequested() {
  if (typeof window === 'undefined' || !window.location) return false;
  const q = new URLSearchParams(window.location.search);
  const v = q.get('hero') || q.get('legacy') || '';
  return v === 'legacy' || v === '1' || v === 'true';
}
/** Bump this when any flyer artwork changes so caches and Store portraits refresh. */
export const HERO_ART_VERSION = 'phase07-volume2-2026-12';

export function heroGlbUrl(id = 'noah') {
  if (isVolumeTwoFlyer(id)) return volumeTwoHeroUrl(id, HERO_ART_VERSION);
  if (LEGACY_FALLBACK_IDS.has(id) && legacyHeroModelsRequested()) {
    return `./models/legacy/${id}-hero-legacy.glb?v=${HERO_ART_VERSION}`;
  }
  const file = id === 'noah' ? './models/noah-hero.glb' : `./models/${id}-hero.glb`;
  return `${file}?v=${HERO_ART_VERSION}`;
}
export const HERO_GLB_URL = heroGlbUrl('noah');

const BONE_NAMES = PART_DEFS.map((p) => p.name);
const BONE_REST = new Map(PART_DEFS.map((p) => [p.name, new THREE.Vector3(p.at.x, p.at.y, p.at.z)]));

/* ------------------------------------------------------------------ loading
 * Phase 8: keep startup small and predictable.
 *  - only the selected flyer is ever awaited by boot;
 *  - every request goes through one queue with two downloads at a time;
 *    priority 0 = selected, 1 = visible preview, 2 = neighbour;
 *  - the cache is bounded (LRU), and an asset is only disposed when no live
 *    flyer holds a pin on it. Instances created by buildSkinnedHero pin their
 *    asset until disposeCharacterVisual() or releaseSkinnedHero() lets go;
 *  - shared materials, skeletons and textures are only disposed with their
 *    own asset, never for an asset another cached flyer still uses.
 */
const assets = new Map();
const inflight = new Map();
const pinned = new Map();
const queue = [];
const activeEntries = new Set();
const errors = new Map();
const MAX_CONCURRENT = 2;
const MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 350;
// A stalled mobile request must not hold a download slot forever.
const LOAD_TIMEOUT_MS = 25000;
const propAssets = new Map();
const propInflight = new Map();
let seq = 0;
let clock = 0;
let activeLoads = 0;
let loadedCount = 0;
let evictedCount = 0;
let failedCount = 0;
let testLoader = null;

function defaultCacheLimit() {
  if (typeof navigator !== 'undefined') {
    if (Number.isFinite(navigator.deviceMemory) && navigator.deviceMemory <= 4) return 3;
    if (navigator.maxTouchPoints > 0) return 3;
  }
  return 4;
}
let cacheLimit = defaultCacheLimit();

function resolveId(arg) {
  if (!arg) return 'noah';
  const value = String(arg);
  if (value.includes('.glb') || value.startsWith('./') || value.startsWith('http')) return 'noah';
  return value;
}

function isUrl(arg) {
  return typeof arg === 'string' && (arg.includes('.glb') || arg.startsWith('./') || arg.startsWith('http'));
}

function touchAsset(id) {
  const asset = assets.get(id);
  if (asset) asset.lastUsed = ++clock;
}

function emptyResources() {
  return { geometries: new Set(), materials: new Set(), textures: new Set(), skeletons: new Set() };
}

function addMeshResources(mesh, geometries, materials, textures, skeletons) {
  if (!mesh || !(mesh.isMesh || mesh.geometry || mesh.material)) return;
  if (mesh.geometry) geometries.add(mesh.geometry);
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const mat of mats) {
    if (!mat) continue;
    materials.add(mat);
    for (const key of Object.keys(mat)) {
      const value = mat[key];
      if (value && value.isTexture) textures.add(value);
    }
    if (mat.uniforms && typeof mat.uniforms === 'object') {
      for (const key of Object.keys(mat.uniforms)) {
        const value = mat.uniforms[key] && mat.uniforms[key].value;
        if (value && value.isTexture) textures.add(value);
      }
    }
  }
  if (mesh.skeleton) skeletons.add(mesh.skeleton);
}

function collectRootResources(root, out) {
  if (!root || typeof root.traverse !== 'function') return;
  root.traverse((mesh) => addMeshResources(mesh, out.geometries, out.materials, out.textures, out.skeletons));
}

function collectAssetResources(asset) {
  const out = emptyResources();
  for (const mesh of asset.meshes || []) addMeshResources(mesh, out.geometries, out.materials, out.textures, out.skeletons);
  if (asset.skeleton) out.skeletons.add(asset.skeleton);
  // Catch any static meshes in a hero GLB as well as the skinned ones.
  if (asset.gltf && asset.gltf.scene) collectRootResources(asset.gltf.scene, out);
  if (asset.propGltf && asset.propGltf.scene) collectRootResources(asset.propGltf.scene, out);
  return out;
}

function collectPropResources(prop) {
  const out = emptyResources();
  if (prop && prop.propGltf && prop.propGltf.scene) collectRootResources(prop.propGltf.scene, out);
  return out;
}

function resourcesInUse(excludeAsset = null, excludeProp = null) {
  const keep = emptyResources();
  const add = (used) => { for (const key of Object.keys(keep)) for (const item of used[key]) keep[key].add(item); };
  for (const asset of assets.values()) {
    if (asset === excludeAsset) continue;
    add(collectAssetResources(asset));
  }
  for (const prop of propAssets.values()) {
    if (prop === excludeProp) continue;
    add(collectPropResources(prop));
  }
  return keep;
}

/** Close decoded ImageBitmaps that no retained texture still uses. */
function closeTextureSources(textures, keep) {
  const keptSources = new Set();
  for (const texture of keep.textures) {
    const data = texture && texture.source && texture.source.data;
    if (data && typeof data.close === 'function') keptSources.add(data);
  }
  const seen = new Set();
  let closed = 0;
  for (const texture of textures) {
    if (!texture || keep.textures.has(texture)) continue;
    const data = texture.source && texture.source.data;
    if (!data || typeof data.close !== 'function' || keptSources.has(data) || seen.has(data)) continue;
    seen.add(data);
    try { data.close(); closed += 1; } catch (e) { /* already closed */ }
  }
  return closed;
}

function disposeResourceSets({ geometries, materials, textures, skeletons }, keep) {
  let doneSkeletons = 0, doneGeometries = 0, doneMaterials = 0, doneTextures = 0;
  for (const skeleton of skeletons) {
    if (!keep.skeletons.has(skeleton) && typeof skeleton.dispose === 'function') {
      try { skeleton.dispose(); doneSkeletons += 1; } catch (e) { /* already released */ }
    }
  }
  for (const geometry of geometries) {
    if (!keep.geometries.has(geometry) && typeof geometry.dispose === 'function') {
      geometry.dispose();
      doneGeometries += 1;
    }
  }
  for (const material of materials) {
    if (!keep.materials.has(material) && typeof material.dispose === 'function') {
      material.dispose();
      doneMaterials += 1;
    }
  }
  for (const texture of textures) {
    if (!keep.textures.has(texture) && typeof texture.dispose === 'function') {
      texture.dispose();
      doneTextures += 1;
    }
  }
  closeTextureSources(textures, keep);
  if (doneSkeletons) gfxNoteDisposed('skinned-asset', 'skeleton', doneSkeletons);
  if (doneGeometries) gfxNoteDisposed('skinned-asset', 'geometry', doneGeometries);
  if (doneMaterials) gfxNoteDisposed('skinned-asset', 'material', doneMaterials);
  if (doneTextures) gfxNoteDisposed('skinned-asset', 'texture', doneTextures);
  return { doneSkeletons, doneGeometries, doneMaterials, doneTextures };
}

/** Release the buffers that belong only to one evicted asset. */
function disposeAsset(asset) {
  if (!asset) return;
  const used = collectAssetResources(asset);
  const keep = resourcesInUse(asset);
  disposeResourceSets(used, keep);
  // Drop the parsed scene graphs; the caller no longer holds this asset.
  asset.gltf = null;
  asset.propGltf = null;
}

function disposePropAsset(prop) {
  if (!prop) return;
  const used = collectPropResources(prop);
  const keep = resourcesInUse(null, prop);
  disposeResourceSets(used, keep);
  prop.propGltf = null;
}

function trimProps() {
  const limit = Math.max(3, cacheLimit + 1);
  if (propAssets.size <= limit) return;
  const oldest = [...propAssets.values()].sort((a, b) => (a.lastUsed || 0) - (b.lastUsed || 0));
  for (const prop of oldest) {
    if (propAssets.size <= limit) break;
    if (assets.has(prop.id)) continue;
    propAssets.delete(prop.id);
    disposePropAsset(prop);
  }
}

function trimCache() {
  const evicted = [];
  if (assets.size <= cacheLimit) return evicted;
  const oldest = [...assets.values()].sort((a, b) => (a.lastUsed || 0) - (b.lastUsed || 0));
  for (const asset of oldest) {
    if (assets.size <= cacheLimit) break;
    if ((pinned.get(asset.id) || 0) > 0) continue;
    assets.delete(asset.id);
    disposeAsset(asset);
    const prop = propAssets.get(asset.id);
    if (prop) {
      propAssets.delete(asset.id);
      disposePropAsset(prop);
    }
    evicted.push(asset.id);
    evictedCount += 1;
  }
  return evicted;
}

async function fetchVolumeTwoProp(id, signal) {
  const propUrl = volumeTwoPropUrl(id, HERO_ART_VERSION);
  if (!propUrl) return null;
  try {
    const res = await fetch(propUrl, { cache: 'default', signal });
    if (!res.ok) return null;
    const data = await res.arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(data, '');
    return gltf && gltf.scene ? gltf : null;
  } catch (e) {
    // The prop is an optional menu accessory; the flyer still loads without it.
    return null;
  }
}

/**
 * Load a Volume 2 flyer's menu accessory only when a preview asks for it.
 * Gameplay never needs the prop, so its download is not part of the hero load.
 * A failed prop load is not cached, so the next preview can try again.
 */
export function preloadVolumeTwoProp(arg = '') {
  const id = resolveId(arg);
  if (!isVolumeTwoFlyer(id)) return Promise.resolve(null);
  const cached = propAssets.get(id);
  if (cached) {
    cached.lastUsed = ++clock;
    return Promise.resolve(cached);
  }
  const pending = propInflight.get(id);
  if (pending) return pending;
  const promise = fetchVolumeTwoProp(id).then((propGltf) => {
    propInflight.delete(id);
    if (!propGltf) return null;
    const prop = { id, propGltf, lastUsed: ++clock };
    propAssets.set(id, prop);
    trimProps();
    return prop;
  }).catch(() => {
    propInflight.delete(id);
    return null;
  });
  propInflight.set(id, promise);
  return promise;
}

function disposeUncachedGltf(gltf) {
  if (!gltf || !gltf.scene) return;
  const used = emptyResources();
  collectRootResources(gltf.scene, used);
  disposeResourceSets(used, emptyResources());
}

async function loadFromNetwork(id, url, signal = undefined) {
  const res = await fetch(url, { cache: 'default', signal });
  if (!res.ok) throw new Error(`hero GLB (${id}): HTTP ${res.status}`);
  const data = await res.arrayBuffer();
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(data, '');
  const meshes = [];
  const bones = new Map();
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      meshes.push(o);
      for (const b of o.skeleton.bones) if (b.name) bones.set(b.name, b);
    }
  });
  if (!meshes.length || bones.size < BONE_NAMES.length) {
    disposeUncachedGltf(gltf);
    throw new Error(`hero GLB (${id}): missing skinned mesh or bones`);
  }
  let triangles = 0;
  for (const m of meshes) {
    const g = m.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
  }
  const box = new THREE.Box3().setFromObject(gltf.scene);
  return {
    id,
    gltf,
    meshes,
    bones,
    triangles: Math.round(triangles),
    bounds: { min: box.min.toArray(), max: box.max.toArray() },
    skeleton: meshes[0].skeleton,
  };
}

function clearEntryTimeout(entry) {
  if (entry && entry.timeout) {
    clearTimeout(entry.timeout);
    entry.timeout = 0;
  }
}

function scheduleRetry(entry, err) {
  entry.attempts += 1;
  if (entry.attempts < MAX_ATTEMPTS) {
    entry.timer = setTimeout(() => {
      entry.timer = 0;
      if (inflight.get(entry.id) === entry) {
        queue.push(entry);
        pumpQueue();
      }
    }, RETRY_DELAY_MS * entry.attempts);
    return;
  }
  inflight.delete(entry.id);
  errors.set(entry.id, err && err.message ? err.message : String(err));
  failedCount += 1;
  entry.reject(err);
}

/** Stop a lower-priority download when a selected or visible flyer needs the slot. */
function abortEntry(entry) {
  if (!entry || entry.aborted || !entry.controller) return false;
  entry.aborted = true;
  try {
    entry.controller.abort();
    return true;
  } catch (e) {
    entry.aborted = false;
    return false;
  }
}

function preemptLowerPriority(priority) {
  if (!(priority <= 1)) return;
  for (const entry of [...activeEntries]) {
    // Background work (neighbour warm-ups and Store portraits) always yields
    // its slot to the selected flyer or another visible preview.
    if (entry.background && entry.priority > priority && !entry.aborted) {
      abortEntry(entry);
      break;
    }
  }
}

function pumpQueue() {
  while (activeLoads < MAX_CONCURRENT && queue.length) {
    queue.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
    const entry = queue.shift();
    if (inflight.get(entry.id) !== entry || entry.cancelled) continue;
    activeLoads += 1;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    entry.controller = controller;
    entry.aborted = false;
    entry.timedOut = false;
    if (controller && typeof setTimeout === 'function') {
      entry.timeout = setTimeout(() => {
        entry.timeout = 0;
        if (inflight.get(entry.id) !== entry || entry.cancelled) return;
        entry.timedOut = true;
        try { controller.abort(); } catch (e) { /* already aborted */ }
      }, LOAD_TIMEOUT_MS);
    }
    activeEntries.add(entry);
    Promise.resolve()
      .then(() => (testLoader
        ? testLoader(entry.id, entry.url, controller ? controller.signal : undefined)
        : loadFromNetwork(entry.id, entry.url, controller ? controller.signal : undefined)))
      .then((asset) => {
        clearEntryTimeout(entry);
        activeLoads -= 1;
        activeEntries.delete(entry);
        if (entry.controller === controller) entry.controller = null;
        if (entry.cancelled) {
          if (asset) disposeAsset(asset);
          pumpQueue();
          return;
        }
        if (entry.aborted) {
          entry.aborted = false;
          if (asset) disposeAsset(asset);
          if (inflight.get(entry.id) === entry) queue.push(entry);
          pumpQueue();
          return;
        }
        if (inflight.get(entry.id) !== entry) {
          if (asset) disposeAsset(asset);
          pumpQueue();
          return;
        }
        if (!asset || !asset.meshes || !asset.meshes.length) {
          scheduleRetry(entry, new Error(`hero GLB (${entry.id}): empty asset`));
          pumpQueue();
          return;
        }
        if (!asset.id) asset.id = entry.id;
        asset.lastUsed = ++clock;
        assets.set(entry.id, asset);
        errors.delete(entry.id);
        loadedCount += 1;
        inflight.delete(entry.id);
        trimCache();
        entry.resolve(asset);
        pumpQueue();
      })
      .catch((err) => {
        clearEntryTimeout(entry);
        activeLoads -= 1;
        activeEntries.delete(entry);
        if (entry.controller === controller) entry.controller = null;
        if (entry.cancelled) {
          pumpQueue();
          return;
        }
        if (entry.aborted) {
          entry.aborted = false;
          if (inflight.get(entry.id) === entry) queue.push(entry);
          pumpQueue();
          return;
        }
        if (inflight.get(entry.id) !== entry) {
          pumpQueue();
          return;
        }
        if (entry.timedOut) {
          entry.timedOut = false;
          scheduleRetry(entry, new Error(`hero GLB (${entry.id}): timed out`));
          pumpQueue();
          return;
        }
        scheduleRetry(entry, err);
        pumpQueue();
      });
  }
}

/** Fetch and parse one flyer's GLB once. Safe to call repeatedly. */
export function preloadSkinnedHero(arg = 'noah', { priority = 1, background = false, preview = false } = {}) {
  const id = resolveId(arg);
  const wantsProp = preview && isVolumeTwoFlyer(id);
  const withProp = (promise) => (wantsProp
    ? promise.then(async (asset) => { await preloadVolumeTwoProp(id); return asset; })
    : promise);
  const cached = assets.get(id);
  if (cached) {
    touchAsset(id);
    errors.delete(id);
    return withProp(Promise.resolve(cached));
  }
  const prio = Number.isFinite(Number(priority)) ? Number(priority) : 1;
  const existing = inflight.get(id);
  if (existing) {
    if (!background) existing.background = false;
    if (prio < existing.priority) {
      existing.priority = prio;
      existing.seq = ++seq;
      preemptLowerPriority(prio);
    }
    return withProp(existing.promise);
  }
  const url = isUrl(arg) ? arg : heroGlbUrl(id);
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  const entry = {
    id, url, priority: prio, seq: ++seq, attempts: 0, timer: 0, resolve, reject, promise,
    controller: null, aborted: false, cancelled: false, background: !!background, timeout: 0, timedOut: false,
  };
  errors.delete(id);
  inflight.set(id, entry);
  queue.push(entry);
  preemptLowerPriority(prio);
  pumpQueue();
  return withProp(promise);
}

/** Warm the flyers either side of the one in view, behind the visible preview. */
function backgroundWarmupBlocked() {
  if (typeof navigator === 'undefined') return false;
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (c && c.saveData) return true;
  if (Number.isFinite(navigator.deviceMemory) && navigator.deviceMemory <= 2) return true;
  // Phones skip warming the next flyer: the visible one still loads at once,
  // but a swipe does not also decode a 2 MB model and atlas on a mobile GPU.
  if (typeof window !== 'undefined') {
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const touch = (navigator.maxTouchPoints || 0) > 0;
    const small = Math.min(window.innerWidth || 999, window.innerHeight || 999) < 620;
    const cores = navigator.hardwareConcurrency || 8;
    if (coarse || touch || small || cores <= 4) return true;
  }
  return false;
}

export function preloadAdjacentSkinnedHeroes(ids = HERO_FLYER_IDS, index = 0, { priority = 2, radius = 1, maxBackground = Infinity } = {}) {
  if (!ids || !ids.length) return [];
  // Data saver and very small devices skip background warming: the visible
  // flyer still loads on demand, but neighbours are not fetched ahead of time.
  if (backgroundWarmupBlocked()) return [];
  const started = [];
  const limit = Number.isFinite(Number(maxBackground)) ? Math.max(0, Math.floor(Number(maxBackground))) : Infinity;
  const base = ((Number(index) || 0) % ids.length + ids.length) % ids.length;
  for (let step = 1; step <= radius; step += 1) {
    for (const dir of [-1, 1]) {
      if (started.length >= limit) return started;
      const id = ids[(base + dir * step + ids.length) % ids.length];
      if (!id || started.includes(id) || assets.has(id)) continue;
      started.push(id);
      preloadSkinnedHero(id, { priority: priority + step - 1, background: true }).catch(() => {});
    }
  }
  return started;
}

/** Start a fresh attempt after a failed load. Safe to call while an attempt is queued. */
export function retrySkinnedHero(arg = 'noah', { priority = 0, background = false, preview = false } = {}) {
  return preloadSkinnedHero(arg, { priority, background, preview });
}

/**
 * Drop one queued or downloading flyer that is no longer wanted. Cached assets
 * and assets pinned by a live model are never cancelled. Returns true if work
 * was actually stopped.
 */
export function cancelSkinnedHeroLoad(arg = 'noah') {
  const key = resolveId(arg);
  if (assets.has(key) || (pinned.get(key) || 0) > 0) return false;
  const entry = inflight.get(key);
  if (!entry) return false;
  return cancelEntry(entry, `hero load cancelled: ${key}`);
}

/**
 * Cancel queued or downloading background work for flyers that have scrolled
 * out of the window. Pass the ids still worth keeping (the visible flyer and
 * its neighbours). Foreground loads and pinned assets are untouched.
 */
export function cancelBackgroundSkinnedHeroes(keepIds = []) {
  const keep = new Set((Array.isArray(keepIds) ? keepIds : []).map((id) => resolveId(id)));
  let cancelled = 0;
  for (const entry of [...inflight.values()]) {
    if (!entry || !entry.background || entry.cancelled) continue;
    if (keep.has(entry.id)) continue;
    if (assets.has(entry.id) || (pinned.get(entry.id) || 0) > 0) continue;
    if (cancelEntry(entry, `hero background load cancelled: ${entry.id}`)) cancelled += 1;
  }
  return cancelled;
}

function cancelEntry(entry, reason) {
  if (!entry || inflight.get(entry.id) !== entry) return false;
  entry.cancelled = true;
  clearEntryTimeout(entry);
  if (entry.timer) { clearTimeout(entry.timer); entry.timer = 0; }
  const at = queue.indexOf(entry);
  if (at >= 0) queue.splice(at, 1);
  if (entry.controller) {
    try { entry.controller.abort(); } catch (e) { /* already aborted */ }
  }
  inflight.delete(entry.id);
  activeEntries.delete(entry);
  try { entry.reject(new Error(reason)); } catch (e) { /* nobody is listening */ }
  return true;
}

export function skinnedHeroError(id = 'noah') {
  return errors.get(resolveId(id)) || null;
}

/** Preload a list through the same bounded queue; a failed GLB only falls back for that flyer. */
export async function preloadAllSkinnedHeroes(ids = HERO_FLYER_IDS, { priority = 2 } = {}) {
  const results = await Promise.allSettled(ids.map((id) => preloadSkinnedHero(id, { priority })));
  const failed = [];
  results.forEach((r, i) => { if (r.status === 'rejected') failed.push(ids[i]); });
  return { loaded: ids.length - failed.length, failed };
}

export function isSkinnedHeroReady(id = 'noah') {
  return assets.has(resolveId(id));
}

/** True once a Volume 2 flyer's optional menu prop is in the prop cache. */
export function isVolumeTwoPropReady(id = '') {
  return propAssets.has(resolveId(id));
}

/** Attach a loaded Volume 2 prop to a live menu preview (no-op if absent). */
export function attachVolumeTwoProp(hero) {
  if (!hero || !hero.volumeTwoPreview || hero._released) return false;
  if (hero.volumeTwoPropAttached) return true;
  const prop = propAssets.get(hero.id);
  const scene = prop && prop.propGltf && prop.propGltf.scene;
  if (!scene) return false;
  let accessory = null;
  try {
    accessory = cloneSkinned(scene);
    if (typeof hero.volumeTwoPreview.setAccessory !== 'function') {
      accessory.removeFromParent();
      return false;
    }
    hero.volumeTwoPreview.setAccessory(accessory);
    hero.volumeTwoPropAttached = true;
    return true;
  } catch (e) {
    if (accessory && accessory.parent) { try { accessory.removeFromParent(); } catch (err) { /* gone */ } }
    return false;
  }
}

export function skinnedHeroStats(id = 'noah') {
  const asset = assets.get(resolveId(id));
  if (!asset) return null;
  return {
    id: asset.id,
    triangles: asset.triangles,
    meshes: asset.meshes.length,
    bones: asset.bones.size,
    materials: asset.meshes.map((m) => (Array.isArray(m.material) ? m.material.length : 1)),
    hasNormalMap: asset.meshes.some((m) => m.material && m.material.normalMap),
    bounds: asset.bounds,
  };
}

/** Keep an asset alive while a model or gameplay hero still uses its buffers. */
export function retainSkinnedHero(id = 'noah') {
  const key = resolveId(id);
  if (!assets.has(key)) return false;
  pinned.set(key, (pinned.get(key) || 0) + 1);
  touchAsset(key);
  return true;
}

/** Release a pin from a built hero (or an id). An evicted asset is disposed only now. */
export function releaseSkinnedHero(heroOrId) {
  let key;
  if (heroOrId && typeof heroOrId === 'object') {
    if (heroOrId._released) return false;
    heroOrId._released = true;
    key = heroOrId.assetId || resolveId(heroOrId.id);
  } else {
    key = resolveId(heroOrId);
  }
  const count = pinned.get(key) || 0;
  if (count <= 0) return false;
  if (count === 1) pinned.delete(key);
  else pinned.set(key, count - 1);
  trimCache();
  return true;
}

export function skinnedHeroCacheInfo() {
  return {
    limit: cacheLimit,
    cached: [...assets.keys()],
    props: [...propAssets.keys()],
    propLoading: [...propInflight.keys()],
    pinned: Object.fromEntries(pinned),
    active: activeLoads,
    queued: queue.length,
    loading: [...inflight.keys()],
    failedIds: [...errors.keys()],
    maxConcurrent: MAX_CONCURRENT,
    loaded: loadedCount,
    evicted: evictedCount,
    failed: failedCount,
  };
}

/** Test/dev hook: change the cache bound and trim immediately. */
export function setSkinnedHeroCacheLimit(limit) {
  cacheLimit = Math.max(1, Math.min(HERO_FLYER_IDS.length, Math.round(Number(limit) || 4)));
  trimCache();
  return cacheLimit;
}

/** Test hooks: a deterministic loader and a clean cache. Never used by the game. */
export function __setSkinnedHeroLoaderForTest(loader) {
  testLoader = typeof loader === 'function' ? loader : null;
}

export function __resetSkinnedHeroCacheForTest() {
  for (const entry of inflight.values()) {
    clearTimeout(entry.timer);
    clearEntryTimeout(entry);
    entry.reject(new Error('hero cache reset'));
  }
  for (const entry of activeEntries) {
    if (entry.controller) { try { entry.controller.abort(); } catch (e) { /* gone */ } }
  }
  inflight.clear();
  queue.length = 0;
  activeEntries.clear();
  activeLoads = 0;
  for (const prop of propAssets.values()) disposePropAsset(prop);
  propAssets.clear();
  propInflight.clear();
  const cachedAssets = [...assets.values()];
  assets.clear();
  for (const asset of cachedAssets) disposeAsset(asset);
  pinned.clear();
  errors.clear();
  testLoader = null;
  cacheLimit = defaultCacheLimit();
  seq = 0;
  clock = 0;
  loadedCount = 0;
  evictedCount = 0;
  failedCount = 0;
}

/** Restore the eleven bones to the bind pose. */
export function resetSkinnedHero(hero) {
  if (!hero) return;
  for (const name of BONE_NAMES) {
    const bone = hero.bones.get(name);
    if (!bone) continue;
    const rest = BONE_REST.get(name);
    bone.position.copy(rest);
    bone.quaternion.identity();
    bone.scale.set(1, 1, 1);
  }
  hero.root.updateMatrixWorld(true);
  for (const m of hero.meshes) m.skeleton.update();
  // Phase 8 showcase-only props stay collapsed in bind/reset space.
  const crate = hero.bones && hero.bones.get('crate');
  if (crate) crate.scale.set(0.0001, 0.0001, 0.0001);
}

/** Measure a posed skinned hero in its root space for menu camera framing. */
function measureHeroStanding(hero) {
  if (!hero || !hero.root || !Array.isArray(hero.meshes) || !hero.meshes.length) return null;
  refreshSkinnedHero(hero);
  const v = new THREE.Vector3();
  const heroInv = new THREE.Matrix4();
  const mm = new THREE.Matrix4();
  let floorY = Infinity;
  let topY = -Infinity;
  let reach = 0;
  heroInv.copy(hero.root.matrixWorld).invert();
  for (const mesh of hero.meshes) {
    const pos = mesh && mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position;
    if (!pos) continue;
    mm.multiplyMatrices(heroInv, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i += 2) {
      v.fromBufferAttribute(pos, i);
      if (typeof mesh.applyBoneTransform === 'function' && mesh.skeleton) mesh.applyBoneTransform(i, v);
      v.applyMatrix4(mm);
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) continue;
      if (v.y < floorY) floorY = v.y;
      if (v.y > topY) topY = v.y;
      const r = Math.hypot(v.x, v.z);
      if (r > reach) reach = r;
    }
  }
  if (!Number.isFinite(floorY) || !Number.isFinite(topY) || topY - floorY < 0.5) return null;
  const round4 = (x) => Math.round(x * 10000) / 10000;
  return Object.freeze({
    floorY: round4(floorY),
    topY: round4(topY),
    reach: Math.max(0.2, round4(reach)),
    height: round4(topY - floorY),
  });
}

/**
 * Build the skinned hero into the same Map<partName, Group> contract the
 * shipping builder returns. The visible skinned root lives in userData.skinned;
 * the placeholder groups keep every existing loop (draw calls, damage bind,
 * disposal, studio part placement) happy without rendering a second body.
 */
export function buildSkinnedHero(parts = PART_DEFS, id = 'noah', { preview = false } = {}) {
  const asset = assets.get(resolveId(id));
  if (!asset) throw new Error(`hero GLB (${id}) is not loaded yet: await preloadSkinnedHero('${id}') first`);
  const out = new Map();
  for (const p of parts) {
    const group = new THREE.Group();
    group.name = p.name;
    group.add(new THREE.Group());
    out.set(p.name, group);
  }
  // Every instance gets its own scene graph and skeleton; geometry and
  // materials stay shared with the cached asset. Pinning keeps that asset out
  // of the LRU eviction pool until the instance is released.
  retainSkinnedHero(asset.id);
  let root;
  const meshes = [];
  const bones = new Map();
  try {
    root = cloneSkinned(asset.gltf.scene);
    root.traverse((o) => {
      if (o.isSkinnedMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        meshes.push(o);
        for (const b of o.skeleton.bones) if (b.name) bones.set(b.name, b);
      }
    });
  } catch (err) {
    releaseSkinnedHero(asset.id);
    throw err;
  }
  const hero = {
    id: asset.id,
    assetId: asset.id,
    root,
    meshes,
    bones,
    skeleton: meshes[0] ? meshes[0].skeleton : null,
    emissiveMats: [],
    _released: false,
  };
  for (const m of meshes) {
    const list = m && (Array.isArray(m.material) ? m.material : [m.material]);
    for (const mat of list || []) {
      if (mat && mat.emissiveMap && !hero.emissiveMats.includes(mat)) hero.emissiveMats.push(mat);
    }
  }
  resetSkinnedHero(hero);
  // Phase 06: save the exact local bind transform of every bone so a finished
  // performance can hand the actor back with zero joint offsets.
  hero.bindLocal = new Map();
  for (const [name, bone] of bones) {
    if (!bone) continue;
    hero.bindLocal.set(name, {
      position: bone.position.clone(),
      quaternion: bone.quaternion.clone(),
      scale: bone.scale.clone(),
    });
  }
  // Volume 2 menu preview: the supplied flyerPreview helper owns one mixer,
  // the embedded Idle/Showtime clips, Blink/BrowLift morphs and the optional
  // menu prop. Gameplay and studio clones do not request a preview, so they
  // never carry a menu mixer or a prop into Rapier flight.
  if (preview && isVolumeTwoFlyer(asset.id) && asset.gltf && Array.isArray(asset.gltf.animations)) {
    root.userData.characterId = asset.id;
    // The prop is loaded on demand by preview screens, never with gameplay.
    const prop = propAssets.get(asset.id);
    const propScene = (prop && prop.propGltf && prop.propGltf.scene)
      || (asset.propGltf && asset.propGltf.scene) || null;
    let accessory = null;
    let controller = null;
    try {
      if (propScene) accessory = cloneSkinned(propScene);
      controller = makeFlyerPreview({
        model: root,
        clips: asset.gltf.animations,
        id: asset.id,
        accessory,
      });
      controller.tick(0, {});
      hero.volumeTwoPreview = controller;
      hero.volumeTwoPropAttached = !!accessory;
    } catch (err) {
      // A rig that cannot run its preview still shows as a static skinned model.
      if (controller) { try { controller.dispose(); } catch (e) { /* already disposed */ } }
      if (accessory && accessory.parent) { try { accessory.removeFromParent(); } catch (e) { /* already detached */ } }
      hero.volumeTwoPreview = null;
      controller = null;
    }
    if (controller) {
      let standing = asset.standing || null;
      if (!standing) {
        try { standing = measureHeroStanding(hero); } catch (e) { standing = null; }
        if (standing) asset.standing = standing;
      }
      hero.standing = standing;
    }
  }
  out.userData = { skinned: hero };
  return out;
}

/** Release one cloned hero instance without touching its shared cached asset. */
export function disposeSkinnedHeroInstance(hero) {
  if (!hero || hero._disposed) return false;
  hero._disposed = true;
  if (hero.volumeTwoPreview) {
    try { hero.volumeTwoPreview.dispose(); } catch (e) { /* already disposed */ }
    hero.volumeTwoPreview = null;
  }
  // Phase 07: the crash face overlay is per-instance geometry and material
  if (hero.crashFace) {
    const f = hero.crashFace;
    try { if (f.group && f.group.parent) f.group.parent.remove(f.group); } catch (e) { /* gone */ }
    for (const m of [...(f.blink || []), ...(f.brow || [])]) {
      try {
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (m.material.map) m.material.map.dispose();
          m.material.dispose();
        }
      } catch (e) { /* already gone */ }
    }
    hero.crashFace = null;
  }
  const skeletons = new Set();
  for (const m of hero.meshes || []) {
    if (m && m.skeleton) skeletons.add(m.skeleton);
  }
  if (hero.skeleton) skeletons.add(hero.skeleton);
  let doneSkeletons = 0;
  for (const skeleton of skeletons) {
    try {
      if (skeleton && typeof skeleton.dispose === 'function') {
        skeleton.dispose();
        doneSkeletons += 1;
      }
    } catch (e) { /* already gone */ }
  }
  if (doneSkeletons) gfxNoteDisposed('skinned-instance', 'skeleton', doneSkeletons);
  releaseSkinnedHero(hero);
  return true;
}

/** Refresh every matrix and skin buffer after bones change. */
export function refreshSkinnedHero(hero) {
  if (!hero) return;
  if (hero.root) hero.root.updateMatrixWorld(true);
  for (const m of hero.meshes || []) {
    if (m && m.skeleton && typeof m.skeleton.update === 'function') m.skeleton.update();
  }
}

const _rpPos = new THREE.Vector3();
const _rpQuat = new THREE.Quaternion();
const _rpScale = new THREE.Vector3(1, 1, 1);
const _rpWorld = new THREE.Matrix4();
const _rpParentInv = new THREE.Matrix4();
const _rpLocal = new THREE.Matrix4();

/**
 * Replay: drive visible skeleton bones from recorded WORLD-space transforms.
 * The recorder stores Rapier body poses in world coordinates, so each bone
 * gets the inverse of its parent's world matrix applied first. This keeps the
 * result correct when the hero root (or any bone) is moved, rotated or scaled,
 * and also works for nested bones because parents are written first.
 *
 * `poses` is a Map or object keyed by bone name. Each entry has
 * { x, y, z, qx, qy, qz, qw }. A quaternion is normalised here but its sign
 * (including qw <= 0) is never changed: q and -q are the same rotation.
 */
export function applySkinnedHeroWorldPoses(hero, poses) {
  if (!hero || !hero.bones) return;
  const entries = poses instanceof Map ? [...poses.entries()] : Object.entries(poses || {});
  if (!entries.length) {
    refreshSkinnedHero(hero);
    return;
  }
  if (hero.root) hero.root.updateWorldMatrix(true, false);
  const rows = [];
  for (const [name, pose] of entries) {
    if (!pose) continue;
    const bone = hero.bones.get(name);
    if (!bone) continue;
    let depth = 0;
    for (let p = bone.parent; p; p = p.parent) depth += 1;
    rows.push({ bone, pose, depth });
  }
  rows.sort((a, b) => a.depth - b.depth);
  for (const { bone, pose } of rows) {
    const x = Number(pose.x);
    const y = Number(pose.y);
    const z = Number(pose.z);
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) continue;
    let qx = Number(pose.qx);
    let qy = Number(pose.qy);
    let qz = Number(pose.qz);
    let qw = Number(pose.qw);
    const len = Math.hypot(qx, qy, qz, qw);
    if (!Number.isFinite(len) || len < 1e-6) {
      qx = 0; qy = 0; qz = 0; qw = 1;
    } else {
      qx /= len; qy /= len; qz /= len; qw /= len;
    }
    _rpPos.set(x, y, z);
    _rpQuat.set(qx, qy, qz, qw);
    _rpWorld.compose(_rpPos, _rpQuat, _rpScale);
    const parent = bone.parent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      _rpParentInv.copy(parent.matrixWorld).invert();
      _rpLocal.multiplyMatrices(_rpParentInv, _rpWorld);
      _rpLocal.decompose(bone.position, bone.quaternion, bone.scale);
    } else {
      bone.position.copy(_rpPos);
      bone.quaternion.copy(_rpQuat);
      bone.scale.set(1, 1, 1);
    }
    bone.updateMatrix();
    bone.updateWorldMatrix(false, false);
  }
  refreshSkinnedHero(hero);
}

/** In-game: copy each physics body transform straight into its matching bone. */
export function syncSkinnedHero(hero, ragdoll) {
  if (!hero || !ragdoll) return;
  for (const part of ragdoll.parts) {
    const bone = hero.bones.get(part.name);
    if (!bone) continue;
    const t = part.body.translation();
    const r = part.body.rotation();
    bone.position.set(t.x, t.y, t.z);
    bone.quaternion.set(r.x, r.y, r.z, r.w);
    bone.scale.set(1, 1, 1);
  }
  refreshSkinnedHero(hero);
}

/** Phase 9: Marisol's red-carpet launch wave. Visual overlay only: her left
 *  arm lifts and waves for about 1.7 s after a real launch, then drops. The
 *  first qualifying impact cancels it in main.js before this is called. */
export function applyRedCarpetWave(hero, age = 0) {
  if (!hero || !hero.bones || !(age >= 0)) return false;
  const up = Math.min(1, age / 0.24);
  const down = age > 1.45 ? Math.min(1, (age - 1.45) / 0.3) : 0;
  const r = Math.sin(up * Math.PI / 2) * (1 - down);
  if (r <= 0.001) return false;
  const armU = hero.bones.get('armUL');
  const armL = hero.bones.get('armLL');
  if (!armU || !armL) return false;
  const wobble = Math.sin(age * 15.5) * 0.36 * r;
  _e.set(0.2 * r, 0, 2.02 * r, 'XYZ');
  _q.setFromEuler(_e);
  armU.quaternion.premultiply(_q);
  _e.set(-0.28 * r, 0, (1.28 + wobble) * r, 'XYZ');
  _q.setFromEuler(_e);
  armL.quaternion.premultiply(_q);
  refreshSkinnedHero(hero);
  return true;
}

/** Phase 05: Vesper Hex's one-per-run impact card.  Visual overlay only: on the
 *  first qualifying impact a paper card flutters from her hand down to her left
 *  boot and sticks there for the rest of the run.  Reset in main.js on retry. */
/** Phase 06: Simone Sparks' poms squeeze toward the grip while she loads the
 *  sling.  Visual overlay only: scales the two pom helpers about the pivots that
 *  sit inside her fists (pull 0 = full size, pull 1 = 70 %).  Handles, elbows
 *  and the aim view are untouched. */
export function applySimoneSlingPoms(hero, pull = 0) {
  if (!hero || !hero.bones) return;
  const p = Math.max(0, Math.min(1, Number(pull) || 0));
  const sc = 1 - 0.30 * p;
  let touched = false;
  for (const key of ['pomR', 'pomL']) {
    const bone = hero.bones.get(key);
    if (!bone) continue;
    if (Math.abs(bone.scale.x - sc) > 1e-6) { bone.scale.setScalar(sc); bone.updateMatrix(); touched = true; }
  }
  if (touched) refreshSkinnedHero(hero);
}

/** Phase 06: Simone's quiet "...eight." in the first quiet recovery after a
 *  solid hit.  One free arm lifts a bent wrist (and its pom) off the ground for
 *  about a second.  Visual overlay only: no hitbox, points or camera effect. */
export function applySimoneQuietEight(hero, age = 0, port = 'L') {
  if (!hero || !hero.bones || !(age >= 0)) return false;
  const up = Math.min(1, age / 0.20);
  const down = age > 0.78 ? Math.min(1, (age - 0.78) / 0.26) : 0;
  const r = Math.sin(up * Math.PI / 2) * (1 - down);
  if (r <= 0.001) return false;
  const isL = port !== 'R';
  const U = hero.bones.get(isL ? 'armUL' : 'armUR');
  const L = hero.bones.get(isL ? 'armLL' : 'armLR');
  if (!U || !L) return false;
  const sgn = isL ? 1 : -1;
  const wag = Math.sin(age * 17.0) * 0.22 * r;
  _e.set(0.10 * r, 0, sgn * 1.20 * r, 'XYZ');
  _q.setFromEuler(_e);
  U.quaternion.premultiply(_q);
  _e.set(-0.15 * r, 0, sgn * (0.62 + wag) * r, 'XYZ');
  _q.setFromEuler(_e);
  L.quaternion.premultiply(_q);
  refreshSkinnedHero(hero);
  return true;
}

export function applyHexCardDrop(hero, age = 0) {
  if (!hero || !hero.bones || !hero.root || !(age >= 0)) return false;
  const card = hero.bones.get('card');
  const hand = hero.bones.get('indexR') || hero.bones.get('wristR') || hero.bones.get('armLR');
  const foot = hero.bones.get('footL') || hero.bones.get('shinL');
  if (!card || !hand || !foot || !card.parent) return false;
  hero.root.updateMatrixWorld(true);
  const p0 = new THREE.Vector3().setFromMatrixPosition(hand.matrixWorld);
  const p1 = new THREE.Vector3().setFromMatrixPosition(foot.matrixWorld);
  p1.y += 0.085; p1.x += 0.025; p1.z += 0.040;
  const t = Math.min(1, age / 0.95);
  const e = t * t * (3 - 2 * t);
  const drift = 1 - e;
  const pos = p0.clone().lerp(p1, e);
  pos.x += Math.sin(age * 9.0) * 0.085 * drift;
  pos.z += Math.cos(age * 7.0) * 0.055 * drift + 0.05 * Math.sin(Math.PI * t);
  pos.y += 0.09 * Math.sin(Math.PI * t);
  _e.set(Math.sin(age * 8.5) * 0.9 * drift, Math.sin(age * 6.0) * 0.7 * drift, Math.sin(age * 10.0) * 1.1 * drift + 0.30 * e, 'XYZ');
  _q.setFromEuler(_e);
  _m.compose(pos, _q, _one);
  const parentInv = new THREE.Matrix4().copy(card.parent.matrixWorld).invert();
  const local = new THREE.Matrix4().multiplyMatrices(parentInv, _m);
  local.decompose(card.position, card.quaternion, card.scale);
  card.updateMatrix();
  refreshSkinnedHero(hero);
  return true;
}

/* ------------------------------------------------------- Phase 07: crash */
// Shared crash presentation for the seven women.  Every function here is a
// visual overlay on top of the pose Rapier already owns: it premultiplies a
// rotation on the upper/lower arm and head bones for one frame and never
// writes a position, so the body can never be pulled into a canned fall or
// stood up while a collision is active.  main.js drops the launch gesture at
// the first real hit and calls these only while the run is live.

const _cgE = new THREE.Euler();
const _cgQ = new THREE.Quaternion();

function crashRot(hero, name, rx, ry, rz) {
  const bone = hero.bones.get(name);
  if (!bone) return false;
  _cgE.set(rx, ry, rz, 'XYZ');
  _cgQ.setFromEuler(_cgE);
  bone.quaternion.premultiply(_cgQ);
  return true;
}

export function applyCrashGesture(hero, gesture, age = 0, opts = {}) {
  if (!hero || !hero.bones || !(age >= 0)) return false;
  if (gesture === 'wave') return applyRedCarpetWave(hero, age);
  const dur = GESTURE_DURATION[gesture] || 0.95;
  const r = ramp(age, dur);
  if (r <= 0.001) return false;
  const port = opts.port === 'R' ? 'R' : 'L';
  switch (gesture) {
    case 'flick': // Vesper: right hand lifts the card and flicks the wrist
      crashRot(hero, 'armUR', -0.38 * r, 0, -0.72 * r);
      crashRot(hero, 'armLR', 0.46 * r, 0, (-0.62 + Math.sin(age * 13) * 0.20) * r);
      crashRot(hero, 'head', 0.04 * r, -0.16 * r, -0.05 * r);
      break;
    case 'cheer': { // Simone: one arm pumps up, interrupted by the hit
      const sgn = port === 'L' ? 1 : -1;
      const pump = 0.82 + 0.18 * Math.sin(age * 12.5);
      crashRot(hero, port === 'L' ? 'armUL' : 'armUR', -0.22 * r, 0, sgn * 2.02 * r * pump);
      crashRot(hero, port === 'L' ? 'armLL' : 'armLR', 0.26 * r, 0, sgn * 1.10 * r);
      crashRot(hero, 'torso', 0, 0, sgn * -0.05 * r);
      break;
    }
    case 'strap': // Viper: right hand crosses up to tug the pack strap
      crashRot(hero, 'armUR', -0.92 * r, 0, -0.42 * r);
      crashRot(hero, 'armLR', 0.18 * r, 0.45 * r, -1.22 * r);
      crashRot(hero, 'torso', 0, 0, 0.06 * r);
      crashRot(hero, 'head', 0.10 * r, 0.16 * r, 0);
      break;
    case 'point': // Jinx: left arm points confidently the wrong way
      crashRot(hero, 'armUL', -1.02 * r, 0, 0.34 * r);
      crashRot(hero, 'armLL', -0.14 * r, 0, 0.24 * r);
      crashRot(hero, 'head', 0.06 * r, -0.12 * r, 0);
      break;
    case 'board': // Crash Nurse: right forearm lifts the clipboard
      crashRot(hero, 'armUR', -0.52 * r, 0, -0.30 * r);
      crashRot(hero, 'armLR', -0.72 * r, 0, -1.02 * r);
      crashRot(hero, 'head', 0.14 * r, 0, 0.04 * r);
      break;
    case 'watch': // Midnight Mercy: left wrist comes up for a watch check
      crashRot(hero, 'armUL', -0.48 * r, 0, 0.30 * r);
      crashRot(hero, 'armLL', -0.62 * r, 0, 1.12 * r);
      crashRot(hero, 'head', 0.20 * r, 0.10 * r, 0);
      break;
    case 'second-take': // Marisol: one finger pushes the crooked shades straight
      crashRot(hero, 'armUR', -0.84 * r, 0, -0.52 * r);
      crashRot(hero, 'armLR', -0.52 * r, 0, -1.32 * r);
      crashRot(hero, 'head', (-0.05 + 0.05 * Math.sin(age * 9)) * r, -0.10 * r, -0.08 * r);
      break;
    case 'glance': // Viper: deadpan side glance
      crashRot(hero, 'head', 0.05 * r, 0.72 * r, 0.16 * r);
      crashRot(hero, 'torso', 0, 0.10 * r, 0.05 * r);
      crashRot(hero, 'armUL', 0.05 * r, 0, 0.10 * r);
      break;
    case 'map': // Jinx: both hands hold the map up and peer at it
      crashRot(hero, 'armUL', -0.54 * r, 0, 0.24 * r);
      crashRot(hero, 'armLL', -0.68 * r, 0, 0.92 * r);
      crashRot(hero, 'armUR', -0.54 * r, 0, -0.24 * r);
      crashRot(hero, 'armLR', -0.68 * r, 0, -0.92 * r);
      crashRot(hero, 'head', 0.20 * r, 0.04 * r, 0.05 * r);
      break;
    case 'check': // Crash Nurse: clipboard check with two small nods
      crashRot(hero, 'armUR', -0.62 * r, 0, -0.34 * r);
      crashRot(hero, 'armLR', -0.78 * r, 0, -0.98 * r);
      crashRot(hero, 'armUL', -0.44 * r, 0, 0.26 * r);
      crashRot(hero, 'armLL', -0.52 * r, 0, 0.82 * r);
      crashRot(hero, 'head', (0.15 + 0.09 * Math.sin(age * 14)) * r, 0, 0);
      break;
    case 'dismiss': // Midnight Mercy: dismissive wrist flick
      crashRot(hero, 'armUR', -0.24 * r, 0, -0.44 * r);
      crashRot(hero, 'armLR', 0.14 * r, 0, (-0.82 + 0.24 * Math.sin(age * 16)) * r);
      crashRot(hero, 'head', 0.06 * r, -0.22 * r, -0.10 * r);
      break;
    case 'flinch': // slow contact: a small head and shoulder flinch only
      crashRot(hero, 'head', 0.18 * r, 0, 0.08 * r);
      crashRot(hero, 'armUL', 0.05 * r, 0, 0.10 * r);
      crashRot(hero, 'armUR', 0.05 * r, 0, -0.10 * r);
      break;
    default:
      return false;
  }
  refreshSkinnedHero(hero);
  return true;
}

// The rigs have no eyelid, brow or mouth bones and no morph targets: the face
// is painted into the atlas.  A subtle blink / raised-brow state is drawn with
// two tiny overlay quads parented to the head bone, placed from the head's own
// bind-pose vertices so every flyer gets them on her own eyes and brows.
function crashFaceTexture(kind) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 24;
  const g = c.getContext && c.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, 64, 24);
  g.lineCap = 'round';
  if (kind === 'blink') {
    g.strokeStyle = 'rgba(20,11,8,0.95)';
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(6, 10); g.quadraticCurveTo(32, 19, 58, 10); g.stroke();
  } else {
    g.strokeStyle = 'rgba(20,11,8,0.9)';
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(6, 15); g.quadraticCurveTo(32, 6, 58, 13); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ensureCrashFace(hero) {
  if (!hero || !hero.bones) return null;
  if (hero.crashFace) return hero.crashFace;
  const head = hero.bones.get('head');
  const mesh = (hero.meshes || []).find((m) => m && m.isSkinnedMesh && m.geometry && m.skeleton);
  if (!head || !mesh) return null;
  const geo = mesh.geometry;
  const pos = geo.attributes && geo.attributes.position;
  const si = geo.attributes && geo.attributes.skinIndex;
  const sw = geo.attributes && geo.attributes.skinWeight;
  if (!pos || !si || !sw) return null;
  const skeleton = mesh.skeleton;
  const headSlot = skeleton.bones.findIndex((b) => b && b.name === 'head');
  const inv = headSlot >= 0 && skeleton.boneInverses ? skeleton.boneInverses[headSlot] : null;
  if (!inv) return null;
  const v = new THREE.Vector3();
  const pts = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = -Infinity;
  const comp = (attr, i, k) => (attr.getComponent ? attr.getComponent(i, k) : attr.array[i * attr.itemSize + k]);
  for (let i = 0; i < pos.count; i += 1) {
    let w = 0;
    for (let k = 0; k < 4; k += 1) {
      if (comp(si, i, k) === headSlot) w += comp(sw, i, k);
    }
    if (w < 0.55) continue;
    // boneInverses maps bind-space vertices into the head bone's local frame
    v.fromBufferAttribute(pos, i).applyMatrix4(inv);
    pts.push(v.x, v.y, v.z);
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
    if (v.z > maxZ) maxZ = v.z;
  }
  if (!pts.length) return null;
  const W = maxX - minX;
  const H = maxY - minY;
  const eyeY = minY + H * 0.62;
  const eyeX = W * 0.20;
  // front-most z at eye height near the centre line (the nose bridge)
  let bandZ = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i], y = pts[i + 1], z = pts[i + 2];
    if (Math.abs(y - eyeY) < H * 0.09 && Math.abs(x) < W * 0.30 && z > bandZ) bandZ = z;
  }
  if (!Number.isFinite(bandZ)) bandZ = maxZ;
  const z = bandZ + 0.004;
  const lidW = W * 0.36;
  const lidH = H * 0.085;
  const group = new THREE.Group();
  group.name = 'crashFace';
  const mk = (kind, x, y, w, h) => {
    const tex = crashFaceTexture(kind);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    if ('toneMapped' in mat) mat.toneMapped = false;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.renderOrder = 6;
    m.visible = false;
    m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const blink = [mk('blink', -eyeX, eyeY, lidW, lidH), mk('blink', eyeX, eyeY, lidW, lidH)];
  const brow = [mk('brow', -eyeX, eyeY + H * 0.085, lidW * 1.05, lidH), mk('brow', eyeX, eyeY + H * 0.085, lidW * 1.05, lidH)];
  head.add(group);
  hero.crashFace = { group, blink, brow, head };
  return hero.crashFace;
}

/** Subtle face state: 'blink' closes the lids, 'brow' lifts both brows. */
export function applyCrashFace(hero, kind, age = 0) {
  const face = ensureCrashFace(hero);
  if (!face) return false;
  const blink = kind === 'blink' ? blinkAmount(age) : 0;
  const brow = kind === 'brow' ? browAmount(age) : 0;
  let any = false;
  for (const m of face.blink) {
    const on = blink > 0.01;
    if (m.visible !== on) m.visible = on;
    if (on) { m.material.opacity = Math.min(1, blink * 0.92); any = true; }
  }
  for (const m of face.brow) {
    const on = brow > 0.01;
    if (m.visible !== on) m.visible = on;
    if (on) { m.material.opacity = Math.min(1, brow * 0.85); any = true; }
  }
  return any;
}

/** Restore Vesper's card helper to its saved bind transform (replay seek/exit). */
export function resetCrashCard(hero) {
  const card = hero && hero.bones && hero.bones.get('card');
  if (!card) return false;
  const bind = hero.bindLocal && hero.bindLocal.get('card');
  if (!bind) return false;
  card.position.copy(bind.position);
  card.quaternion.copy(bind.quaternion);
  card.scale.copy(bind.scale);
  card.updateMatrix();
  refreshSkinnedHero(hero);
  return true;
}

/** Drop every crash overlay (replay exit, resetTurn, end of the run). */
export function resetCrashOverlays(hero) {
  if (!hero) return;
  clearCrashFace(hero);
  resetCrashCard(hero);
}

/** Hide the face overlay again (replay exit, reset, end of the face beat). */
export function clearCrashFace(hero) {
  const face = hero && hero.crashFace;
  if (!face) return;
  for (const m of [...face.blink, ...face.brow]) if (m.visible) m.visible = false;
}

/* ------------------------------------------------------------------ posing */
// Studio comparison poses use the same bind offsets and joint pivots as the
// ragdoll. A bone's final local matrix is A * T(bind); inverseBind = T(-bind),
// so the skin deforms around the joint pivot with no rigid snap.

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);

function rotAround(pivot, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4();
  _e.set(rx, ry, rz, 'XYZ');
  _q.setFromEuler(_e);
  m.compose(_p.set(...pivot), _q, _one);
  const back = new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
  return m.multiply(back);
}

function trs(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, pivot = [0, 0, 0]) {
  const r = rotAround(pivot, rx, ry, rz);
  const t = new THREE.Matrix4().makeTranslation(x, y, z);
  return t.multiply(r);
}

const POSES = {
  rest: {},

  // crouched back against the bands, arms hauled behind, knees loaded
  sling: {
    pelvis: trs(0, -0.105, -0.045, -0.10, 0.0, 0.02),
    torso: trs(0, 0, 0, -0.30, 0.05, 0.03, [0, 0.12, 0]),
    head: trs(0, 0, 0, 0.22, -0.06, -0.02, [0, 0.48, 0]),
    armUL: trs(0, 0, 0, 1.28, 0.15, 0.22, [0.19, 0.43, 0]),
    armLL: trs(0, 0, 0, -1.05, 0.0, 0.0, [0.25, 0.13, 0]),
    armUR: trs(0, 0, 0, 1.28, -0.15, -0.22, [-0.19, 0.43, 0]),
    armLR: trs(0, 0, 0, -1.05, 0.0, 0.0, [-0.25, 0.13, 0]),
    thighL: trs(0, 0, 0, -0.80, 0.0, 0.14, [0.11, -0.10, 0]),
    shinL: trs(0, 0, 0, 1.38, 0.0, 0.0, [0.11, -0.48, 0]),
    thighR: trs(0, 0, 0, -0.78, 0.0, -0.14, [-0.11, -0.10, 0]),
    shinR: trs(0, 0, 0, 1.36, 0.0, 0.0, [-0.11, -0.48, 0]),
  },

  // diving through the air: chest twisted, one leg tucked, arms forward/out
  flight: {
    pelvis: trs(0, 0.05, 0, 0.52, 0.12, 0.10),
    torso: trs(0, 0, 0, 0.20, -0.16, -0.10, [0, 0.12, 0]),
    head: trs(0, 0, 0, -0.38, 0.16, 0.08, [0, 0.48, 0]),
    armUL: trs(0, 0, 0, -1.92, 0.10, 0.52, [0.19, 0.43, 0]),
    armLL: trs(0, 0, 0, -0.42, 0.0, 0.0, [0.25, 0.13, 0]),
    armUR: trs(0, 0, 0, -1.30, -0.20, -0.75, [-0.19, 0.43, 0]),
    armLR: trs(0, 0, 0, -0.72, 0.0, 0.0, [-0.25, 0.13, 0]),
    thighL: trs(0, 0, 0, -1.10, 0.0, 0.20, [0.11, -0.10, 0]),
    shinL: trs(0, 0, 0, 1.48, 0.0, 0.0, [0.11, -0.48, 0]),
    thighR: trs(0, 0, 0, 0.28, 0.0, -0.16, [-0.11, -0.10, 0]),
    shinR: trs(0, 0, 0, 0.62, 0.0, 0.0, [-0.11, -0.48, 0]),
  },

  // raised-arm stress pose: both arms lifted out and up to check shoulder
  // coverage and blended deformation (used by the Phase 2 comparison viewer).
  raised: {
    armUL: trs(0, 0, 0, 0.0, 0.0, 2.18, [0.19, 0.43, 0]),
    armLL: trs(0, 0, 0, 0.0, 0.0, 0.18, [0.25, 0.13, 0]),
    armUR: trs(0, 0, 0, 0.0, 0.0, -2.18, [-0.19, 0.43, 0]),
    armLR: trs(0, 0, 0, 0.0, 0.0, -0.18, [-0.25, 0.13, 0]),
  },

  // deep symmetric crouch: knees loaded, hips low, arms out for balance
  crouch: {
    pelvis: trs(0, -0.22, -0.02, -0.12, 0.0, 0.0),
    torso: trs(0, 0, 0, -0.28, 0.0, 0.0, [0, 0.12, 0]),
    head: trs(0, 0, 0, 0.26, 0.0, 0.0, [0, 0.48, 0]),
    armUL: trs(0, 0, 0, -0.95, 0.0, 0.32, [0.19, 0.43, 0]),
    armLL: trs(0, 0, 0, -0.50, 0.0, 0.0, [0.25, 0.13, 0]),
    armUR: trs(0, 0, 0, -0.95, 0.0, -0.32, [-0.19, 0.43, 0]),
    armLR: trs(0, 0, 0, -0.50, 0.0, 0.0, [-0.25, 0.13, 0]),
    thighL: trs(0, 0, 0, -1.30, 0.0, 0.34, [0.11, -0.10, 0]),
    shinL: trs(0, 0, 0, 1.92, 0.0, 0.0, [0.11, -0.48, 0]),
    thighR: trs(0, 0, 0, -1.30, 0.0, -0.34, [-0.11, -0.10, 0]),
    shinR: trs(0, 0, 0, 1.92, 0.0, 0.0, [-0.11, -0.48, 0]),
  },

  // hard ragdoll impact: limbs thrown across each other, head snapped sideways
  impact: {
    pelvis: trs(0, -0.20, 0.04, -0.66, 0.22, 0.34),
    torso: trs(0, 0, 0, -0.22, 0.26, 0.16, [0, 0.12, 0]),
    head: trs(0, 0, 0, 0.44, -0.30, -0.28, [0, 0.48, 0]),
    armUL: trs(0, 0, 0, -2.18, 0.20, 0.95, [0.19, 0.43, 0]),
    armLL: trs(0, 0, 0, 0.78, 0.0, 0.0, [0.25, 0.13, 0]),
    armUR: trs(0, 0, 0, 1.45, 0.30, -1.05, [-0.19, 0.43, 0]),
    armLR: trs(0, 0, 0, -0.95, 0.0, 0.0, [-0.25, 0.13, 0]),
    thighL: trs(0, 0, 0, -1.22, 0.0, 0.34, [0.11, -0.10, 0]),
    shinL: trs(0, 0, 0, 1.05, 0.0, 0.0, [0.11, -0.48, 0]),
    thighR: trs(0, 0, 0, 0.72, 0.0, -0.42, [-0.11, -0.10, 0]),
    shinR: trs(0, 0, 0, 1.22, 0.0, 0.0, [-0.11, -0.48, 0]),
  },
};

export const SKINNED_POSES = Object.keys(POSES);

/** World-space pose matrices A for each of the eleven parts. */
export function skinnedPoseMatrices(poseName = 'rest') {
  const p = POSES[poseName] || POSES.rest;
  const A = new Map();
  const I = new THREE.Matrix4();
  const child = (name, parentName, local) => {
    const parent = parentName ? A.get(parentName) : I;
    const m = new THREE.Matrix4().multiplyMatrices(parent, local || I);
    A.set(name, m);
  };
  child('pelvis', null, p.pelvis);
  child('torso', 'pelvis', p.torso);
  child('head', 'torso', p.head);
  child('armUL', 'torso', p.armUL);
  child('armLL', 'armUL', p.armLL);
  child('armUR', 'torso', p.armUR);
  child('armLR', 'armUR', p.armLR);
  child('thighL', 'pelvis', p.thighL);
  child('shinL', 'thighL', p.shinL);
  child('thighR', 'pelvis', p.thighR);
  child('shinR', 'thighR', p.shinR);
  return A;
}

/** Same pose, rigidly, for the older primitive/prototype builds (studio only). */
export function applyRigidHeroPose(built, poseName = 'rest') {
  const A = skinnedPoseMatrices(poseName);
  for (const def of PART_DEFS) {
    const group = built && built.get(def.name);
    if (!group) continue;
    group.matrixAutoUpdate = false;
    const m = new THREE.Matrix4().makeTranslation(def.at.x, def.at.y, def.at.z);
    m.premultiply(A.get(def.name) || new THREE.Matrix4());
    group.matrix.copy(m);
    group.matrixWorldNeedsUpdate = true;
  }
}

// Phase 4: helper bones (feet, wrists, fingers, jaw, props) are flat joints
// beside the eleven driver bones in the GLB.  Preview and studio poses only
// write the drivers, so helpers must be written too or boots, hands and fingers
// stay behind at their bind position while the limbs move.  Each helper rigidly
// inherits its owner's solved matrix around its own bind origin.
const HELPER_OWNERS = {
  footL: 'shinL', footR: 'shinR', wristL: 'armLL', wristR: 'armLR',
  jaw: 'head', latch: 'head', eyeL: 'head', eyeR: 'head', centerEye: 'head',
  bowtie: 'torso', tie: 'torso', pack: 'torso', radio: 'torso', beads: 'torso',
  map: 'torso', mapFoldL: 'torso', mapFoldR: 'torso',
  shield: 'torso', sword: 'torso', coatL: 'torso', coatR: 'torso',
  pistonL: 'torso', pistonR: 'torso',
};

function helperOwner(name, has) {
  if (HELPER_OWNERS[name]) return HELPER_OWNERS[name];
  if (/^(index|middle|ring|little|thumb)[LR]$/.test(name)) {
    const s = name.slice(-1);
    return has('wrist' + s) ? 'wrist' + s : 'armL' + s;
  }
  if (name === 'watch' || name === 'mark1L' || name === 'mark2L') {
    return has('wristL') ? 'wristL' : 'armLL';
  }
  return null;
}

function helperBindPosition(hero, name) {
  for (const mesh of hero.meshes || []) {
    const skeleton = mesh && mesh.skeleton;
    if (!skeleton || !skeleton.bones) continue;
    const idx = skeleton.bones.findIndex((b) => b && b.name === name);
    if (idx < 0 || !skeleton.boneInverses || !skeleton.boneInverses[idx]) continue;
    const e = skeleton.boneInverses[idx].elements;
    return { x: -e[12], y: -e[13], z: -e[14] };
  }
  return null;
}

const _helperM = new THREE.Matrix4();
const _helperParentInv = new THREE.Matrix4();
const _helperBind = new THREE.Vector3();

function applyHelperPose(hero, A) {
  if (!hero || !hero.bones || !A) return;
  const root = hero.root;
  const has = (name) => hero.bones.has(name);
  // Poses that do not drive a wrist helper (studio actions, menu idle) keep
  // the hand rigid on the forearm.  Resolve that fallback before skipping a
  // helper, so fingers follow their wrist instead of staying at the bind pose.
  const ownerMatrix = (owner) => {
    if (!owner) return null;
    const m = A.get(owner);
    if (m) return m;
    if (owner === 'wristL' || owner === 'wristR') return A.get('armL' + owner.slice(-1)) || null;
    return null;
  };
  const helpers = [];
  for (const name of hero.bones.keys()) {
    if (BONE_NAMES.includes(name)) continue;
    const owner = helperOwner(name, has);
    if (owner && ownerMatrix(owner)) helpers.push([name, owner]);
  }
  // Wrists before fingers so a bound (nested) finger sees its updated parent.
  helpers.sort((a, b) => (a[0].startsWith('wrist') ? 0 : 1) - (b[0].startsWith('wrist') ? 0 : 1));
  if (!helpers.length) return;
  if (root) root.updateMatrixWorld(true);
  for (const [name, owner] of helpers) {
    const bone = hero.bones.get(name);
    const bind = helperBindPosition(hero, name);
    if (bind) _helperBind.set(bind.x, bind.y, bind.z);
    else _helperBind.copy(bone.position);
    _helperM.makeTranslation(_helperBind.x, _helperBind.y, _helperBind.z);
    _helperM.premultiply(ownerMatrix(owner));
    const parent = bone.parent;
    if (parent && parent !== root) {
      parent.updateWorldMatrix(true, false);
      _helperParentInv.copy(parent.matrixWorld).invert();
      if (root) _helperParentInv.multiply(root.matrixWorld);
      _helperM.premultiply(_helperParentInv);
    }
    _helperM.decompose(bone.position, bone.quaternion, bone.scale);
    bone.updateMatrix();
    bone.updateMatrixWorld(true);
  }
}

/**
 * Menu idle/gesture pose: the menu's arm, torso and head numbers are applied
 * to the skinned bones around the same shoulder, elbow, waist and neck pivots
 * the primitive menu rig uses.
 */
export function applySkinnedMenuPose(hero, pose = {}, time = 0) {
  if (!hero) return;
  const A = new Map();
  const I = new THREE.Matrix4();
  const chain = (name, parent, local) => {
    const p = parent ? A.get(parent) : I;
    A.set(name, new THREE.Matrix4().multiplyMatrices(p, local || I));
  };
  const leanX = (pose.leanX || 0) + Math.sin(time * 1.6) * 0.01;
  chain('pelvis', null, I);
  chain('torso', 'pelvis', rotAround([0, 0.12, 0], leanX, 0, pose.leanZ || 0));
  chain('head', 'torso', rotAround([0, 0.48, 0], pose.headX || 0, pose.headY || 0, pose.headZ || 0));
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    const arm = pose[side === 'L' ? 'armL' : 'armR'] || 0;
    const armX = pose[side === 'L' ? 'armLX' : 'armRX'] || 0;
    const elbow = pose[side === 'L' ? 'elbowL' : 'elbowR'] || 0;
    const upper = `armU${side}`;
    const lower = `armL${side}`;
    chain(upper, 'torso', rotAround([s * 0.25, 0.43, 0], -armX, 0, arm));
    chain(lower, upper, rotAround([s * 0.25, 0.13, 0], -elbow, 0, 0));
  }
  chain('thighL', 'pelvis', I);
  chain('shinL', 'thighL', I);
  chain('thighR', 'pelvis', I);
  chain('shinR', 'thighR', I);
  for (const name of BONE_NAMES) {
    const bone = hero.bones.get(name);
    if (!bone) continue;
    const rest = BONE_REST.get(name);
    _m.makeTranslation(rest.x, rest.y, rest.z);
    _m.premultiply(A.get(name) || I);
    _m.decompose(bone.position, bone.quaternion, bone.scale);
  }
  applyHelperPose(hero, A);
  hero.root.updateMatrixWorld(true);
  for (const m of hero.meshes) m.skeleton.update();
  // Phase 8 showcase-only props stay collapsed in bind/reset space.
  const crate = hero.bones && hero.bones.get('crate');
  if (crate) crate.scale.set(0.0001, 0.0001, 0.0001);
}

/** Apply one of the studio comparison poses (or 'rest') to a skinned hero. */
export function applySkinnedHeroPose(hero, poseName = 'rest') {
  if (!hero) return;
  const A = skinnedPoseMatrices(poseName);
  const I = new THREE.Matrix4();

  for (const name of BONE_NAMES) {
    const bone = hero.bones.get(name);
    if (!bone) continue;
    const rest = BONE_REST.get(name);
    // M_local = A * T(bind): skin matrix M_local * inverseBind applies A around
    // the joint pivots to the bind-pose vertices.
    _m.makeTranslation(rest.x, rest.y, rest.z);
    _m.premultiply(A.get(name) || I);
    _m.decompose(bone.position, bone.quaternion, bone.scale);
  }
  applyHelperPose(hero, A);
  hero.root.updateMatrixWorld(true);
  for (const m of hero.meshes) m.skeleton.update();
  // Phase 8 showcase-only props stay collapsed in bind/reset space.
  const crate = hero.bones && hero.bones.get('crate');
  if (crate) crate.scale.set(0.0001, 0.0001, 0.0001);
}
