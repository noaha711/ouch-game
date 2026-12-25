// Phase 02: graphics inventory, context guard and stale-load cancellation.
// Runs in Node with small fakes: no browser, no Three.js renderer.
import assert from 'node:assert/strict';
import {
  gfxRegisterContext, gfxContext, gfxContextLost, gfxCanForceLoss, gfxHasRestore,
  gfxLoseContext, gfxRestoreContext, gfxConfirmFrame, gfxNoteFrame, gfxMarkLoop,
  gfxRegisterScene, gfxNoteRenderTarget, gfxNoteDisposed, gfxListen, gfxTrace,
  gfxSnapshot, gfxEvents, gfxDebugEnabled, __setGfxDebugForTest, __resetGfxForTest,
} from '../src/gfx.js';
import {
  preloadSkinnedHero, cancelSkinnedHeroLoad, cancelBackgroundSkinnedHeroes,
  skinnedHeroCacheInfo, __setSkinnedHeroLoaderForTest, __resetSkinnedHeroCacheForTest,
} from '../src/skinnedHero.js';

let checks = 0;
function ok(cond, message) { assert.ok(cond, message); checks += 1; }
function eq(a, b, message) { assert.equal(a, b, message); checks += 1; }

function fakeCanvas(width = 390, height = 844, cssW = 390, cssH = 844) {
  const listeners = new Map();
  return {
    width, height, clientWidth: cssW, clientHeight: cssH, id: 'fake-canvas',
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    emit(type, event = {}) {
      for (const fn of [...(listeners.get(type) || [])]) fn(event);
    },
    count(type) { return (listeners.get(type) || new Set()).size; },
  };
}

function fakeContext(canvas, { withExtension = true } = {}) {
  const state = { isLost: false, ext: null };
  const gl = {
    isContextLost: () => state.isLost,
    getExtension: (name) => {
      if (name !== 'WEBGL_lose_context' || !withExtension) return null;
      if (!state.ext) {
        state.ext = {
          loseContext() {
            state.isLost = true;
            canvas.emit('webglcontextlost', { preventDefault() { state.prevented = true; } });
          },
          restoreContext() {
            state.isLost = false;
            canvas.emit('webglcontextrestored', {});
          },
        };
      }
      return state.ext;
    },
  };
  return { gl, state };
}

/* 1. Registration, buffer size and forced loss/restore through one guard. */
{
  __resetGfxForTest();
  __setGfxDebugForTest(false);
  const canvas = fakeCanvas(780, 1688, 390, 844);
  const { gl, state } = fakeContext(canvas);
  const renderer = { getContext: () => gl, info: { memory: { geometries: 3, textures: 2 }, programs: [], render: { calls: 0 } } };
  const calls = { lost: 0, restored: 0 };
  let active = true;
  gfxRegisterContext('picker', {
    canvas,
    renderer,
    kind: 'preview',
    active: () => active,
    route: () => '/?menu=characters&diag=1',
    onLost: () => { calls.lost += 1; },
    onRestored: () => { calls.restored += 1; },
  });
  ok(gfxContext('picker'), 'context is registered');
  ok(gfxCanForceLoss('picker') && gfxHasRestore('picker'), 'extension is available on the fake');
  let snap = gfxSnapshot();
  let row = snap.contexts.find((c) => c.owner === 'picker');
  eq(row.kind, 'preview', 'kind is logged');
  eq(row.route, '/?menu=characters&diag=1', 'route is logged');
  eq(row.active, true, 'active state is logged');
  eq(row.buffer.width, 780, 'buffer width is logged');
  eq(row.buffer.height, 1688, 'buffer height is logged');
  eq(row.buffer.pixelRatio, 2, 'buffer ratio is logged');
  eq(row.buffer.cssWidth, 390, 'css width is logged');
  eq(row.lost, false, 'starts healthy');

  ok(gfxLoseContext('picker'), 'forced loss asks the device');
  eq(calls.lost, 1, 'owner loss handler ran once');
  eq(state.prevented, true, 'loss calls preventDefault');
  eq(gfxContextLost('picker'), true, 'context is marked lost');
  ok(!gfxConfirmFrame('picker'), 'a frame cannot be confirmed while lost');
  snap = gfxSnapshot();
  row = snap.contexts.find((c) => c.owner === 'picker');
  eq(row.lost, true, 'snapshot reports lost');
  eq(row.lostCount, 1, 'loss counted');
  eq(row.lastLoss, 'forced', 'forced loss is labelled separately from spontaneous');
  eq(row.glLost, true, 'GL reports lost');
  eq(row.restorePending, false, 'no restore pending before restore');

  active = false;
  ok(gfxRestoreContext('picker'), 'restore is requested');
  eq(calls.restored, 1, 'owner restore handler ran once');
  eq(gfxContextLost('picker'), false, 'context healthy again');
  snap = gfxSnapshot();
  row = snap.contexts.find((c) => c.owner === 'picker');
  eq(row.restoredCount, 1, 'restore counted');
  eq(row.lastRestore, 'forced', 'forced restore labelled');
  eq(row.restorePending, true, 'warning must wait for a valid frame');
  eq(row.active, false, 'inactive state is reported');
  gfxNoteFrame('picker');
  ok(gfxConfirmFrame('picker'), 'a frame is confirmed after restore');
  snap = gfxSnapshot();
  row = snap.contexts.find((c) => c.owner === 'picker');
  eq(row.restorePending, false, 'valid frame clears restore pending');
  eq(row.validFrames, 1, 'valid frame counted');
  ok(row.validFrameAt > 0, 'valid frame time recorded');
  ok(eventsHave('context-lost', 'picker') && eventsHave('context-restored', 'picker') && eventsHave('valid-frame', 'picker'),
    'loss, restore and valid frame are all in the debug event log');
  eq(canvas.count('webglcontextlost'), 1, 'one loss listener stays attached');
  eq(canvas.count('webglcontextrestored'), 1, 'one restore listener stays attached');
}

/* 2. Without the extension the guard still tracks a browser loss. */
{
  __resetGfxForTest();
  const canvas = fakeCanvas();
  const { gl } = fakeContext(canvas, { withExtension: false });
  gfxRegisterContext('gallery', { canvas, renderer: { getContext: () => gl }, kind: 'preview' });
  ok(!gfxCanForceLoss('gallery') && !gfxHasRestore('gallery'), 'no extension is reported honestly');
  canvas.emit('webglcontextlost', { preventDefault() {} });
  let row = gfxSnapshot().contexts.find((c) => c.owner === 'gallery');
  eq(row.lost, true, 'browser loss is recorded');
  eq(row.lastLoss, 'spontaneous', 'browser loss is labelled spontaneous');
  canvas.emit('webglcontextrestored', {});
  row = gfxSnapshot().contexts.find((c) => c.owner === 'gallery');
  eq(row.lastRestore, 'automatic', 'browser restore is labelled automatic');
  ok(gfxConfirmFrame('gallery'), 'a valid frame clears pending');
}

/* 3. Loop, listener, scene resource and render target inventory. */
{
  __resetGfxForTest();
  let running = true;
  gfxMarkLoop('gallery-preview', () => running);
  let changed = 0;
  const target = {
    addEventListener(type, fn) { this.fn = fn; this.type = type; },
    removeEventListener() { this.fn = null; },
    id: 'gallery-canvas',
  };
  const off = gfxListen('gallery', target, 'resize', () => { changed += 0; });
  eq(gfxListen('gallery', null, 'resize', () => {})(), undefined, 'a missing target is ignored');
  gfxRegisterScene('picker', {
    traverse(fn) {
      const tex = { isTexture: true };
      const mat = { map: tex };
      const skel = {};
      const geo = {};
      fn({ isMesh: true, geometry: geo, material: mat, skeleton: skel });
      fn({ isMesh: true, geometry: geo, material: mat, skeleton: skel });
      fn({ isSkinnedMesh: true, isMesh: true, geometry: geo, material: mat, skeleton: skel });
    },
  });
  const rt = { uuid: 'sky', width: 256, height: 128 };
  gfxNoteRenderTarget('character-environment', rt, 'sky');
  gfxNoteDisposed('character-visual', 'geometry', 2);
  let snap = gfxSnapshot();
  eq(snap.loops.find((l) => l.owner === 'gallery-preview').active, true, 'active loop reported');
  running = false;
  eq(gfxSnapshot().loops.find((l) => l.owner === 'gallery-preview').active, false, 'loop state is live');
  const ls = [...snap.listeners.entries].filter((row) => row.owner === 'gallery' && row.type === 'resize');
  eq(ls.length, 1, 'lifecycle listener is in the inventory');
  eq(ls[0].target, '#gallery-canvas', 'listener target is readable');
  off();
  eq(gfxSnapshot().listeners.entries.filter((row) => row.owner === 'gallery' && row.type === 'resize').length, 0,
    'removed listener leaves the active inventory');
  const scene = snap.scenes.picker;
  eq(scene.meshes, 3, 'meshes counted');
  eq(scene.skinnedMeshes, 1, 'skinned meshes counted');
  eq(scene.geometries, 1, 'shared geometry counted once');
  eq(scene.materials, 1, 'shared material counted once');
  eq(scene.textures, 1, 'shared texture counted once');
  eq(scene.skeletons, 1, 'shared skeleton counted once');
  eq(snap.renderTargets.length, 1, 'render target inventoried');
  eq(snap.renderTargets[0].width, 256, 'render target width recorded');
  ok(snap.disposed.geometry >= 2, 'explicit disposal is counted');
  ok(Array.isArray(snap.videos), 'video inventory is present');
}

/* 4. Logging is debug-only. */
{
  __resetGfxForTest();
  const original = console.debug;
  let logged = 0;
  console.debug = () => { logged += 1; };
  try {
    __setGfxDebugForTest(false);
    gfxTrace('hidden-event', { a: 1 });
    eq(logged, 0, 'no debug output when debug is off');
    __setGfxDebugForTest(true);
    ok(gfxDebugEnabled(), 'debug flag turns logging on');
    gfxTrace('visible-event', { a: 2 });
    ok(logged >= 1, 'debug output when debug is on');
    ok(gfxEvents(10).some((row) => row.type === 'visible-event'), 'event ring keeps entries');
  } finally {
    console.debug = original;
    __setGfxDebugForTest(null);
  }
  __resetGfxForTest();
}

/* 5. Stale flyer loads are cancelled, no prefetch of the flyer just left. */
{
  __resetSkinnedHeroCacheForTest();
  const pending = new Map();
  let active = 0;
  const loader = (id, url, signal) => new Promise((resolve, reject) => {
    active += 1;
    if (signal) signal.addEventListener('abort', () => {
      active -= 1;
      reject(new Error('aborted'));
    }, { once: true });
    pending.set(id, () => { active -= 1; resolve(makeAsset(id)); });
  });
  __setSkinnedHeroLoaderForTest(loader);
  const foreground = preloadSkinnedHero('noah', { priority: 0 });
  const background = preloadSkinnedHero('chrome-reaper', { priority: 2, background: true });
  const queued = preloadSkinnedHero('dusty-drifter', { priority: 2, background: true });
  foreground.catch(() => {});
  background.catch(() => {});
  queued.catch(() => {});
  await Promise.resolve();
  await Promise.resolve();
  eq(active, 2, 'two downloads fill the slots while the third waits');
  eq(skinnedHeroCacheInfo().queued, 1, 'the third flyer is queued');
  eq(cancelBackgroundSkinnedHeroes(['noah', 'chrome-reaper']), 1, 'the queued background flyer is cancelled');
  await Promise.resolve();
  eq(skinnedHeroCacheInfo().queued, 0, 'cancelled flyer leaves the queue');
  eq(pending.has('dusty-drifter'), false, 'cancelled flyer never starts downloading');
  eq(cancelBackgroundSkinnedHeroes([]), 1, 'the active background flyer is cancelled too');
  ok(cancelSkinnedHeroLoad('noah'), 'the foreground flyer just left is cancelled');
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  eq(active, 0, 'cancelled downloads free their slots');
  const keep = preloadSkinnedHero('noah', { priority: 0 });
  await Promise.resolve();
  eq(active, 1, 'a fresh load starts after cancellation');
  pending.get('noah')();
  const asset = await keep;
  ok(asset && asset.id === 'noah', 'fresh load still resolves');
  eq(cancelSkinnedHeroLoad('noah'), false, 'a cached flyer is never cancelled');
  __resetSkinnedHeroCacheForTest();
  __setSkinnedHeroLoaderForTest(null);
}

function makeAsset(id) {
  return {
    id,
    meshes: [{ geometry: { dispose() {} }, material: { dispose() {} }, skeleton: null }],
    skeleton: null,
    gltf: { scene: {} },
    bones: new Map(),
  };
}

function eventsHave(type, owner) {
  return gfxEvents(200).some((row) => row.type === type && row.owner === owner);
}

console.log(`gfx: ${checks} checks passed`);
