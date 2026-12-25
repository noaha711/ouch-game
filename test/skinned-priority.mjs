// Phase 1 loading priority — plain node, no browser.
//
// The selected flyer's GLB pre-empts a slow background neighbour, duplicate
// requests share one download, background warming can be capped, and a failed
// load can be retried manually after the automatic retry gives up.
import assert from 'node:assert/strict';
import {
  preloadSkinnedHero,
  retrySkinnedHero,
  preloadAdjacentSkinnedHeroes,
  isSkinnedHeroReady,
  skinnedHeroError,
  skinnedHeroCacheInfo,
  setSkinnedHeroCacheLimit,
  __setSkinnedHeroLoaderForTest,
  __resetSkinnedHeroCacheForTest,
} from '../src/skinnedHero.js';

let checks = 0;
function ok(cond, message) { assert.ok(cond, message); checks += 1; }
function eq(a, b, message) { assert.equal(a, b, message); checks += 1; }
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function makeAsset(id) {
  const dead = { disposed: 0, dispose() { this.disposed += 1; } };
  return {
    id,
    texture: dead,
    material: { map: dead, dispose() {} },
    geometry: { dispose() {} },
    skeleton: { dispose() {} },
    meshes: [{ geometry: { dispose() {} }, material: { dispose() {} }, skeleton: null }],
    gltf: { scene: {} },
    bones: new Map(),
  };
}

/* 1. A slow background neighbour is aborted and requeued when the selected flyer asks. */
{
  __resetSkinnedHeroCacheForTest();
  setSkinnedHeroCacheLimit(4);
  const started = [];
  const aborted = [];
  const pending = new Map();
  __setSkinnedHeroLoaderForTest((id, _url, signal) => new Promise((resolve, reject) => {
    started.push(id);
    const entry = {
      resolve: () => resolve(makeAsset(id)),
      reject: (err) => reject(err),
    };
    pending.set(id, entry);
    if (signal) {
      signal.addEventListener('abort', () => {
        aborted.push(id);
        pending.delete(id);
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    }
  }));
  const bg = preloadSkinnedHero('slow-bg', { priority: 2, background: true });
  await tick(10);
  ok(started.includes('slow-bg'), 'background load starts first');
  const selected = preloadSkinnedHero('selected', { priority: 0 });
  await tick(10);
  ok(aborted.includes('slow-bg'), 'selected flyer aborts the active background download');
  ok(started.includes('selected'), 'selected flyer starts immediately in the freed slot');
  pending.get('selected').resolve();
  await selected;
  ok(isSkinnedHeroReady('selected'), 'selected flyer is cached');
  await tick(10);
  ok(started.filter((id) => id === 'slow-bg').length === 2, 'aborted background load is requeued once');
  pending.get('slow-bg').resolve();
  await bg;
  ok(isSkinnedHeroReady('slow-bg'), 'requeued background load finishes after the selected flyer');
  eq(skinnedHeroCacheInfo().maxConcurrent, 2, 'concurrency limit stays at two');
}

/* 1b. A selected flyer pre-empts a lower-priority foreground Store portrait too. */
{
  __resetSkinnedHeroCacheForTest();
  setSkinnedHeroCacheLimit(4);
  const started = [];
  const aborted = [];
  const pending = new Map();
  __setSkinnedHeroLoaderForTest((id, _url, signal) => new Promise((resolve, reject) => {
    started.push(id);
    pending.set(id, { resolve: () => resolve(makeAsset(id)) });
    if (signal) signal.addEventListener('abort', () => {
      aborted.push(id);
      pending.delete(id);
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
    });
  }));
  const shop = preloadSkinnedHero('shop-card', { priority: 1, background: true });
  await tick(10);
  ok(started.includes('shop-card'), 'a Store portrait load starts first');
  const selected = preloadSkinnedHero('selected-2', { priority: 0 });
  await tick(10);
  ok(aborted.includes('shop-card'), 'the selected flyer aborts the Store portrait load');
  ok(started.includes('selected-2'), 'the selected flyer starts immediately');
  pending.get('selected-2').resolve();
  await selected;
  ok(isSkinnedHeroReady('selected-2'), 'selected flyer is cached');
  await tick(10);
  ok(started.filter((id) => id === 'shop-card').length === 2, 'the Store portrait is requeued after the selected flyer');
  pending.get('shop-card').resolve();
  await shop;
  ok(isSkinnedHeroReady('shop-card'), 'the Store portrait still finishes');
}

/* 2. The same selected request is deduplicated even when asked again urgently. */
{
  __resetSkinnedHeroCacheForTest();
  setSkinnedHeroCacheLimit(4);
  let calls = 0;
  let release;
  __setSkinnedHeroLoaderForTest((id) => {
    calls += 1;
    return new Promise((resolve) => { release = () => resolve(makeAsset(id)); });
  });
  const first = preloadSkinnedHero('dup', { priority: 2, background: true });
  const second = preloadSkinnedHero('dup', { priority: 0 });
  await tick(5);
  eq(calls, 1, 'duplicate flyer request performs one download');
  ok(first === second, 'duplicate request shares the same promise');
  release();
  await second;
  ok(isSkinnedHeroReady('dup'), 'shared request resolves into the cache');
}

/* 3. Adjacent warming can be capped without changing the default helper. */
{
  __resetSkinnedHeroCacheForTest();
  setSkinnedHeroCacheLimit(4);
  const started = [];
  __setSkinnedHeroLoaderForTest(async (id) => { started.push(id); return makeAsset(id); });
  const warm = preloadAdjacentSkinnedHeroes(['a', 'b', 'c', 'd', 'e'], 2, { priority: 2, maxBackground: 1 });
  await tick(10);
  eq(warm.length, 1, 'maxBackground caps the warm-up list at one');
  eq(started.length, 1, 'only one background download starts');
}

/* 4. After automatic retries fail, a manual retry starts fresh and succeeds. */
{
  __resetSkinnedHeroCacheForTest();
  setSkinnedHeroCacheLimit(4);
  let failBroken = true;
  let attempts = 0;
  __setSkinnedHeroLoaderForTest(async (id) => {
    attempts += 1;
    if (id === 'broken' && failBroken) throw new Error('network down');
    return makeAsset(id);
  });
  await assert.rejects(preloadSkinnedHero('broken', { priority: 0 }), /network down/);
  eq(attempts, 2, 'automatic retry makes two attempts');
  ok(!isSkinnedHeroReady('broken'), 'failed flyer stays on fallback');
  ok(/network down/.test(skinnedHeroError('broken') || ''), 'failure reason is kept for the UI');
  failBroken = false;
  let retryBg = null;
  __setSkinnedHeroLoaderForTest(async (id, _url, signal) => { retryBg = signal || null; return makeAsset(id); });
  const retried = await retrySkinnedHero('broken', { priority: 0, background: true });
  eq(retried.id, 'broken', 'manual retry downloads the flyer again');
  ok(isSkinnedHeroReady('broken'), 'manual retry installs the asset');
  eq(skinnedHeroError('broken'), null, 'successful retry clears the failure');
}

__resetSkinnedHeroCacheForTest();
console.log(`\nSkinned priority: ${checks} checks passed`);
