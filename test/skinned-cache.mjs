// Phase 8: bounded character loading.
// Checks the real queue/cache in src/skinnedHero.js with a deterministic fake
// loader (no network, no browser). Covers concurrency, priority, dedupe,
// adjacent preload, LRU bounds, pinning, shared-texture safety, retry and
// fallback failure.
import assert from 'node:assert/strict';
import {
  preloadSkinnedHero,
  preloadAllSkinnedHeroes,
  preloadAdjacentSkinnedHeroes,
  isSkinnedHeroReady,
  retainSkinnedHero,
  releaseSkinnedHero,
  setSkinnedHeroCacheLimit,
  skinnedHeroCacheInfo,
  __setSkinnedHeroLoaderForTest,
  __resetSkinnedHeroCacheForTest,
} from '../src/skinnedHero.js';

let checks = 0;
function ok(cond, message) { assert.ok(cond, message); checks += 1; }
function eq(a, b, message) { assert.equal(a, b, message); checks += 1; }

function makeAsset(id, events = [], sharedTexture = null) {
  const texture = sharedTexture || { isTexture: true, disposed: 0, dispose() { this.disposed += 1; events.push(`texture:${id}`); } };
  const material = { map: texture, disposed: 0, dispose() { this.disposed += 1; events.push(`material:${id}`); } };
  const geometry = { disposed: 0, dispose() { this.disposed += 1; events.push(`geometry:${id}`); } };
  const skeleton = { disposed: 0, dispose() { this.disposed += 1; events.push(`skeleton:${id}`); } };
  return {
    id,
    texture,
    material,
    geometry,
    skeleton,
    meshes: [{ geometry, material, skeleton }],
    gltf: { scene: {} },
    bones: new Map(),
  };
}

function deferredLoader() {
  const pending = new Map();
  let networkActive = 0;
  let maxNetwork = 0;
  const started = [];
  const loader = (id) => {
    started.push(id);
    networkActive += 1;
    maxNetwork = Math.max(maxNetwork, networkActive);
    return new Promise((resolve) => {
      pending.set(id, () => {
        networkActive -= 1;
        resolve(makeAsset(id));
      });
    });
  };
  return {
    loader,
    started,
    pending,
    get active() { return networkActive; },
    get maxActive() { return maxNetwork; },
    finish(id) {
      const fn = pending.get(id);
      assert.ok(fn, `no pending load for ${id}`);
      pending.delete(id);
      fn();
    },
  };
}

/* 1. selected flyer has priority, two downloads at a time, duplicates dedupe. */
{
  __resetSkinnedHeroCacheForTest();
  setSkinnedHeroCacheLimit(5);
  const d = deferredLoader();
  __setSkinnedHeroLoaderForTest(d.loader);
  const ids = ['noah', 'chrome-reaper', 'dusty-drifter', 'emerald-ace', 'viper-vale'];
  const selected = preloadSkinnedHero(ids[0], { priority: 2 });
  const second = preloadSkinnedHero(ids[1], { priority: 2 });
  const urgent = preloadSkinnedHero(ids[2], { priority: 0 });
  const visible = preloadSkinnedHero(ids[3], { priority: 1 });
  const neighbour = preloadSkinnedHero(ids[4], { priority: 2 });
  const duplicate = preloadSkinnedHero(ids[2], { priority: 2 });
  await Promise.resolve();
  eq(d.active, 2, 'two downloads start at once');
  eq(d.active, 2, 'no third download starts while two are in flight');
  eq(d.maxActive, 2, 'concurrency stays at the limit');
  eq(d.started.length, 2, 'queued requests have not started yet');
  ok(duplicate === urgent, 'repeated request for the same flyer shares one promise');
  ok([...d.pending.keys()].join() === `${ids[0]},${ids[1]}`, 'initial pair started');

  // Free one slot, then the next: the higher priorities go first.
  d.finish(ids[0]);
  await selected;
  await Promise.resolve();
  eq(d.active, 2, 'a queued download starts when a slot frees');
  eq(d.started[2], ids[2], 'selected (priority 0) jumps the queue');
  d.finish(ids[1]);
  await second;
  await Promise.resolve();
  eq(d.started[3], ids[3], 'visible preview (priority 1) goes before neighbours');
  d.finish(ids[2]);
  await urgent;
  await Promise.resolve();
  eq(d.started[4], ids[4], 'neighbour loads last');
  d.finish(ids[3]);
  d.finish(ids[4]);
  await Promise.all([visible, neighbour, duplicate]);
  eq(d.maxActive, 2, 'max concurrent downloads is 2');
  eq(d.started.length, 5, 'duplicate request did not fetch twice');
  ok(isSkinnedHeroReady(ids[0]) && isSkinnedHeroReady(ids[4]), 'all requests cached');
  eq(skinnedHeroCacheInfo().active, 0, 'queue is idle after all finish');

  const before = d.started.length;
  const cached = await preloadSkinnedHero(ids[0]);
  eq(cached.id, ids[0], 'cached flyer resolves from memory');
  eq(d.started.length, before, 'cache hit does not fetch again');
}

/* 2. LRU never evicts a pinned asset and disposes exactly once when released. */
{
  __resetSkinnedHeroCacheForTest();
  const events = [];
  __setSkinnedHeroLoaderForTest(async (id) => makeAsset(id, events));
  setSkinnedHeroCacheLimit(2);
  const a = await preloadSkinnedHero('a');
  const b = await preloadSkinnedHero('b');
  ok(retainSkinnedHero('a'), 'pin an asset in use');
  const c = await preloadSkinnedHero('c');
  eq(skinnedHeroCacheInfo().cached.join(), 'a,c', 'pinned oldest asset stays, unpinned LRU is evicted');
  eq(b.geometry.disposed, 1, 'evicted geometry disposed once');
  eq(b.material.disposed, 1, 'evicted material disposed once');
  eq(b.texture.disposed, 1, 'evicted texture disposed once');
  eq(b.skeleton.disposed, 1, 'evicted skeleton disposed once');
  eq(a.geometry.disposed, 0, 'pinned geometry stays alive');

  const d = await preloadSkinnedHero('d');
  eq(skinnedHeroCacheInfo().cached.join(), 'a,d', 'pinned asset survives another insertion');
  eq(c.geometry.disposed, 1, 'unpinned second asset disposed');
  eq(a.geometry.disposed, 0, 'pinned asset still alive');

  ok(releaseSkinnedHero('a'), 'release the pin');
  eq(a.geometry.disposed, 0, 'released asset stays cached while under the limit');
  const e = await preloadSkinnedHero('e');
  eq(skinnedHeroCacheInfo().cached.join(), 'd,e', 'released oldest asset is evicted on next load');
  eq(a.geometry.disposed, 1, 'released asset disposed once');
  eq(a.material.disposed, 1, 'released material disposed once');
  eq(a.texture.disposed, 1, 'released texture disposed once');
  eq(a.skeleton.disposed, 1, 'released skeleton disposed once');
  await Promise.resolve();
  ok(e && d, 'new assets remain cached');
}

/* 3. Shared texture and material are preserved while another cached asset uses them. */
{
  __resetSkinnedHeroCacheForTest();
  const sharedTexture = { isTexture: true, disposed: 0, dispose() { this.disposed += 1; } };
  let sharedMaterial = null;
  __setSkinnedHeroLoaderForTest(async (id) => {
    const shared = id === 'first' || id === 'second';
    const asset = makeAsset(id, [], shared ? sharedTexture : null);
    if (id === 'first') sharedMaterial = asset.material;
    if (id === 'second') asset.material = asset.meshes[0].material = sharedMaterial;
    return asset;
  });
  setSkinnedHeroCacheLimit(1);
  const first = await preloadSkinnedHero('first');
  const second = await preloadSkinnedHero('second');
  ok(first && second, 'two assets loaded with shared resources');
  eq(skinnedHeroCacheInfo().cached.join(), 'second', 'first asset evicted');
  eq(sharedTexture.disposed, 0, 'texture still used by cached second asset is not disposed');
  eq(sharedMaterial.disposed, 0, 'shared material still referenced by cached asset is kept');
  const third = await preloadSkinnedHero('third');
  ok(third, 'third asset loaded');
  eq(sharedTexture.disposed, 1, 'shared texture disposed only after its last user is evicted');
  eq(sharedMaterial.disposed, 1, 'shared material disposed only after its last user is evicted');
}

/* 4. Adjacent preload selects only the immediate neighbours. */
{
  __resetSkinnedHeroCacheForTest();
  const started = [];
  __setSkinnedHeroLoaderForTest(async (id) => { started.push(id); return makeAsset(id); });
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const warm = preloadAdjacentSkinnedHeroes(ids, 2, { priority: 2 });
  await new Promise((r) => setTimeout(r, 10));
  eq(warm.join(), 'b,d', 'adjacent helper returns the two neighbours');
  eq(started.join(), 'b,d', 'only neighbours were requested');
  ok(!isSkinnedHeroReady('a') && !isSkinnedHeroReady('e'), 'distant flyers were not fetched');
}

/* 5. Retry once, then fall back cleanly; permanent failure rejects. */
{
  __resetSkinnedHeroCacheForTest();
  let attempts = 0;
  __setSkinnedHeroLoaderForTest(async (id) => {
    if (id === 'flaky') {
      attempts += 1;
      if (attempts === 1) throw new Error('temporary network error');
      return makeAsset(id);
    }
    throw new Error('missing file');
  });
  const flaky = await preloadSkinnedHero('flaky', { priority: 1 });
  eq(flaky.id, 'flaky', 'transient failure retries and succeeds');
  eq(attempts, 2, 'one retry attempted');
  ok(isSkinnedHeroReady('flaky'), 'retried asset is cached');
  await assert.rejects(preloadSkinnedHero('broken', { priority: 1 }), /missing file/);
  ok(!isSkinnedHeroReady('broken'), 'permanent failure leaves fallback available');
  eq(skinnedHeroCacheInfo().failed, 1, 'failed load counted once');
}

/* 6. preloadAllSkinnedHeroes uses the same bounded queue and reports failures. */
{
  __resetSkinnedHeroCacheForTest();
  const d = deferredLoader();
  const original = d.loader;
  __setSkinnedHeroLoaderForTest((id) => {
    if (id === 'bad') return Promise.reject(new Error('bad asset'));
    return original(id);
  });
  setSkinnedHeroCacheLimit(4);
  const all = preloadAllSkinnedHeroes(['a', 'bad', 'b', 'c'], { priority: 2 });
  let done = null;
  all.then((res) => { done = res; });
  // Finish whichever downloads are pending until the failed flyer has used its
  // one retry and the batch has settled.
  for (let i = 0; i < 60 && !done; i += 1) {
    await new Promise((r) => setTimeout(r, 18));
    for (const id of [...d.pending.keys()]) d.finish(id);
  }
  ok(d.maxActive <= 2, 'batch helper also caps active downloads at 2');
  ok(d.maxActive >= 1, 'batch helper actually downloaded assets');
  await new Promise((r) => setTimeout(r, 5));
  const result = done || await all;
  eq(result.loaded, 3, 'three good assets loaded in the batch');
  eq(result.failed.join(), 'bad', 'failed flyer reported for fallback');
}

/* 7. UI wiring: stale preview results are guarded by token + id + screen. */
{
  const { readFileSync } = await import('node:fs');
  const menuSrc = readFileSync(new URL('../src/menu.js', import.meta.url), 'utf8');
  ok(/request !== galleryRequest \|\| state\.current !== 'gallery'/.test(menuSrc), 'gallery ignores late results for an old selection');
  ok(/request !== rosterModelRequest \|\| state\.current !== 'characters'/.test(menuSrc), 'roster ignores late results for an old selection');
  ok(/CHARACTERS\[rosterIndex\]\.id !== shownId/.test(menuSrc), 'roster checks the selected flyer id again');
  ok(/CHARACTERS\[galleryIndex\]\.id !== character\.id/.test(menuSrc), 'gallery checks the selected flyer id again');
  ok(/preloadAdjacentSkinnedHeroes\(CHARACTERS\.map/.test(menuSrc), 'roster and gallery warm adjacent flyers');
  ok(/requestShopArt\(character\)/.test(menuSrc), 'store portraits load on demand');
  ok(/disposeCharacterVisual\(gallery\.model\)/.test(menuSrc), 'gallery releases its preview model on close');
}

__resetSkinnedHeroCacheForTest();
console.log(`skinned cache: ${checks} checks passed`);
