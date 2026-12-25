// Phase 02: graphics inventory and WebGL context guard.
//
// Every renderer in the game registers here with an owner:
//   game             the gameplay #scene renderer (also draws Replay)
//   gallery          Character Gallery preview (#gallery-canvas)
//   picker           Choose Your Flyer preview (#roster-canvas)
//   store-portrait   the offscreen Store portrait rig
//
// The registry records buffer size, active state, loss and restoration, plus
// render loops, scene-owned resources, video decoders and lifecycle listeners.
// It also keeps the loss handlers in one place: preventDefault, mark the
// surface lost, and let its owner decide whether any warning is needed.
//
// Nothing here writes to the console unless debug is on (development build or
// ?diag=1). The ring buffer is small and always bounded so a long session
// cannot grow it.

const MAX_EVENTS = 200;
const MAX_LISTENERS = 400;

const debugOverride = { value: null };

function envDev() {
  try {
    return !!(import.meta && import.meta.env && import.meta.env.DEV);
  } catch (e) {
    return false;
  }
}

function diagParam() {
  try {
    return typeof location !== 'undefined' && new URLSearchParams(location.search).has('diag');
  } catch (e) {
    return false;
  }
}

/** Logs and detailed snapshots are for development and ?diag=1 only. */
export function gfxDebugEnabled() {
  if (debugOverride.value !== null) return debugOverride.value;
  return envDev() || diagParam();
}

/** Test hook: force debug on/off (null restores the normal rule). */
export function __setGfxDebugForTest(value) {
  debugOverride.value = value === null || value === undefined ? null : !!value;
}

function nowMs() {
  try {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  } catch (e) {
    return Date.now();
  }
}

const events = [];

/** Record one graphics event. The debug log is the only console output. */
export function gfxTrace(type, data = {}) {
  const row = { at: Math.round(nowMs()), type, ...data };
  events.push(row);
  if (events.length > MAX_EVENTS) events.shift();
  if (gfxDebugEnabled() && typeof console !== 'undefined' && typeof console.debug === 'function') {
    try { console.debug('[OUCH gfx]', type, data); } catch (e) { /* logging must never break a frame */ }
  }
  return row;
}

export function gfxEvents(limit = 60) {
  const n = Math.max(1, Math.min(MAX_EVENTS, Number(limit) || 60));
  return events.slice(-n);
}

/* ------------------------------------------------------------- listeners */

const listeners = [];
const contextCleanups = new Map();

function describeTarget(target) {
  if (!target) return 'none';
  try {
    if (typeof window !== 'undefined' && target === window) return 'window';
    if (typeof document !== 'undefined' && target === document) return 'document';
    if (target.id) return `#${target.id}`;
    if (target.tagName) return String(target.tagName).toLowerCase();
    if (target === globalThis) return 'global';
  } catch (e) { /* cosmetic */ }
  return 'target';
}

/**
 * Add a lifecycle listener and keep it in the inventory. Returns a remover.
 * Used for context, visibility, resize and video lifecycle listeners.
 */
export function gfxListen(owner, target, type, fn, options = undefined) {
  if (!target || typeof target.addEventListener !== 'function' || typeof fn !== 'function') return () => {};
  target.addEventListener(type, fn, options);
  const rec = {
    owner: owner || 'unknown',
    type,
    target: describeTarget(target),
    active: true,
    at: Math.round(nowMs()),
  };
  listeners.push(rec);
  if (listeners.length > MAX_LISTENERS) {
    const dead = listeners.findIndex((row) => !row.active);
    if (dead >= 0) listeners.splice(dead, 1);
    else listeners.shift();
  }
  gfxTrace('listener-add', { owner: rec.owner, type: rec.type, target: rec.target });
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    rec.active = false;
    try { target.removeEventListener(type, fn, options); } catch (e) { /* already gone */ }
    gfxTrace('listener-remove', { owner: rec.owner, type: rec.type, target: rec.target });
  };
}

/* --------------------------------------------------------------- contexts */

const contexts = new Map();

function canvasInfo(canvas) {
  if (!canvas) return null;
  const cw = typeof canvas.clientWidth === 'number' ? canvas.clientWidth : null;
  const ch = typeof canvas.clientHeight === 'number' ? canvas.clientHeight : null;
  const width = Number(canvas.width) || 0;
  const height = Number(canvas.height) || 0;
  return {
    width,
    height,
    cssWidth: cw,
    cssHeight: ch,
    pixelRatio: cw && width ? Math.round((width / Math.max(1, cw)) * 1000) / 1000 : null,
  };
}

function contextExtension(rec) {
  if (!rec) return null;
  try {
    const gl = rec.renderer && typeof rec.renderer.getContext === 'function' ? rec.renderer.getContext() : null;
    if (!gl || typeof gl.getExtension !== 'function') return null;
    return gl.getExtension('WEBGL_lose_context');
  } catch (e) {
    return null;
  }
}

/**
 * Register a WebGL surface. The guard calls preventDefault on loss, records the
 * loss/restoration, and forwards to the owner's handlers. The owner must call
 * gfxConfirmFrame() after it has drawn a valid frame; confirmFrame clears the
 * restore-pending flag only when a frame was actually drawn.
 */
export function gfxRegisterContext(owner, {
  canvas = null,
  renderer = null,
  kind = 'game',
  active = () => true,
  route = () => '',
  onLost = null,
  onRestored = null,
} = {}) {
  if (!owner || !canvas || typeof canvas.addEventListener !== 'function') return null;
  const previous = contexts.get(owner);
  if (previous) {
    if (previous.canvas === canvas && previous.renderer === renderer) return previous;
    if (typeof previous.cleanup === 'function') previous.cleanup();
  }
  const rec = {
    owner,
    kind,
    canvas,
    renderer,
    active: typeof active === 'function' ? active : () => !!active,
    route: typeof route === 'function' ? route : () => String(route || ''),
    lost: false,
    lostCount: 0,
    restoredCount: 0,
    restorePending: false,
    lastLoss: null,
    lastRestore: null,
    lostAt: 0,
    restoredAt: 0,
    validFrameAt: 0,
    validFrames: 0,
    frames: 0,
    pendingForce: false,
    pendingRestoreForce: false,
  };

  const lostListener = (event) => {
    // The browser can restore a context we asked to keep. preventDefault is the
    // standard way to opt in to automatic restoration.
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    rec.lost = true;
    rec.lostCount += 1;
    rec.lostAt = nowMs();
    rec.restorePending = false;
    rec.lastLoss = rec.pendingForce ? 'forced' : 'spontaneous';
    rec.pendingForce = false;
    gfxTrace('context-lost', {
      owner,
      kind,
      cause: rec.lastLoss,
      buffer: canvasInfo(canvas),
      route: rec.route(),
    });
    if (typeof onLost === 'function') {
      try { onLost(event, rec); } catch (err) {
        gfxTrace('handler-error', { owner, where: 'onLost', message: String((err && err.message) || err) });
      }
    }
  };

  const restoredListener = (event) => {
    rec.lost = false;
    rec.restoredCount += 1;
    rec.restoredAt = nowMs();
    rec.restorePending = true;
    rec.lastRestore = rec.pendingRestoreForce ? 'forced' : 'automatic';
    rec.pendingRestoreForce = false;
    gfxTrace('context-restored', {
      owner,
      kind,
      cause: rec.lastRestore,
      buffer: canvasInfo(canvas),
      route: rec.route(),
    });
    if (typeof onRestored === 'function') {
      try { onRestored(event, rec); } catch (err) {
        gfxTrace('handler-error', { owner, where: 'onRestored', message: String((err && err.message) || err) });
      }
    }
  };

  canvas.addEventListener('webglcontextlost', lostListener, false);
  canvas.addEventListener('webglcontextrestored', restoredListener, false);
  const track = (type, fn, role) => {
    const row = {
      owner,
      type,
      target: describeTarget(canvas),
      active: true,
      role,
      at: Math.round(nowMs()),
    };
    listeners.push(row);
    return () => { row.active = false; };
  };
  const markLost = track('webglcontextlost', lostListener, `${owner}:loss`);
  const markRestored = track('webglcontextrestored', restoredListener, `${owner}:restore`);

  rec.cleanup = () => {
    try { canvas.removeEventListener('webglcontextlost', lostListener, false); } catch (e) { /* gone */ }
    try { canvas.removeEventListener('webglcontextrestored', restoredListener, false); } catch (e) { /* gone */ }
    markLost();
    markRestored();
  };
  contexts.set(owner, rec);
  contextCleanups.set(owner, rec.cleanup);
  gfxTrace('context-register', {
    owner,
    kind,
    buffer: canvasInfo(canvas),
    route: rec.route(),
    scope: typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '',
  });
  return rec;
}

export function gfxContext(owner) {
  return contexts.get(owner) || null;
}

export function gfxContextLost(owner) {
  const rec = contexts.get(owner);
  return !!(rec && rec.lost);
}

/** True when the device exposes the standard loss/restore test extension. */
export function gfxCanForceLoss(owner) {
  const rec = contexts.get(owner);
  const ext = contextExtension(rec);
  return !!(ext && typeof ext.loseContext === 'function');
}

export function gfxHasRestore(owner) {
  const rec = contexts.get(owner);
  const ext = contextExtension(rec);
  return !!(ext && typeof ext.restoreContext === 'function');
}

/** Test/debug only: ask the device to drop one surface's context. */
export function gfxLoseContext(owner) {
  const rec = contexts.get(owner);
  if (!rec) return false;
  const ext = contextExtension(rec);
  if (!ext || typeof ext.loseContext !== 'function') return false;
  rec.pendingForce = true;
  gfxTrace('force-loss', { owner, kind: rec.kind, buffer: canvasInfo(rec.canvas), route: rec.route() });
  try {
    ext.loseContext();
    return true;
  } catch (e) {
    rec.pendingForce = false;
    return false;
  }
}

/** Ask the device to restore a lost surface. Works after a forced or real loss. */
export function gfxRestoreContext(owner) {
  const rec = contexts.get(owner);
  if (!rec) return false;
  const ext = contextExtension(rec);
  if (!ext || typeof ext.restoreContext !== 'function') return false;
  rec.pendingRestoreForce = true;
  gfxTrace('force-restore', { owner, kind: rec.kind });
  try {
    ext.restoreContext();
    return true;
  } catch (e) {
    rec.pendingRestoreForce = false;
    return false;
  }
}

/** Count a rendered frame. Cheap; used for the debug inventory. */
export function gfxNoteFrame(owner) {
  const rec = contexts.get(owner);
  if (rec) rec.frames += 1;
}

/**
 * Mark the first valid frame after a restore. A surface clears its warning only
 * after this returns true: a restored event alone is not proof of a picture.
 */
export function gfxConfirmFrame(owner) {
  const rec = contexts.get(owner);
  if (!rec || rec.lost) return false;
  rec.restorePending = false;
  rec.validFrames += 1;
  rec.validFrameAt = nowMs();
  gfxTrace('valid-frame', { owner, kind: rec.kind, buffer: canvasInfo(rec.canvas), route: rec.route() });
  return true;
}

/* ------------------------------------------------------------------ loops */

const loops = new Map();

/**
 * Register or update an animation loop owner. `active` can be a function, so a
 * frame-gated loop reports its real state without touching it every frame.
 */
export function gfxMarkLoop(owner, active, meta = {}) {
  if (!owner) return null;
  const prev = loops.get(owner);
  const rec = prev || { owner, startedAt: Math.round(nowMs()), meta: {} };
  rec.active = typeof active === 'function' ? active : () => !!active;
  rec.meta = { ...(prev ? prev.meta : {}), ...meta };
  rec.changedAt = Math.round(nowMs());
  loops.set(owner, rec);
  gfxTrace('loop', { owner, active: !!rec.active() });
  return rec;
}

/* --------------------------------------------------------- scenes/resources */

const scenes = new Map();
const renderTargets = new Map();
const disposed = { geometry: 0, material: 0, texture: 0, skeleton: 0, mesh: 0, renderTarget: 0 };

export function gfxRegisterScene(owner, root) {
  if (!owner || !root) return;
  scenes.set(owner, root);
  gfxTrace('scene-register', { owner });
}

export function gfxUnregisterScene(owner) {
  if (scenes.delete(owner)) gfxTrace('scene-release', { owner });
}

/** Note a shared render target (for example the character environment). */
export function gfxNoteRenderTarget(owner, target, label = '') {
  if (!owner || !target) return;
  renderTargets.set(`${owner}:${label || (target.uuid || 'target')}`, { owner, target, label });
  gfxTrace('render-target', { owner, label: label || (target.uuid || '') });
}

export function gfxReleaseRenderTarget(owner, target, label = '') {
  const key = `${owner}:${label || (target && (target.uuid || 'target'))}`;
  if (renderTargets.delete(key)) {
    disposed.renderTarget += 1;
    gfxTrace('render-target-release', { owner, label: label || '' });
  }
}

/** Count explicit GPU resource releases. Called once per resource by owners. */
export function gfxNoteDisposed(owner, kind, count = 1) {
  if (!kind) return;
  disposed[kind] = (disposed[kind] || 0) + Math.max(0, Number(count) || 0);
}

function visitMaterial(mat, materials, textures) {
  if (!mat || materials.has(mat)) return;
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

function collectSceneStats(root) {
  let objects = 0;
  let meshes = 0;
  let skinnedMeshes = 0;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const skeletons = new Set();
  const targets = new Set();
  if (root && typeof root.traverse === 'function') {
    root.traverse((o) => {
      if (!o) return;
      objects += 1;
      if (o.isMesh) {
        meshes += 1;
        if (o.isSkinnedMesh) skinnedMeshes += 1;
        if (o.geometry) geometries.add(o.geometry);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mat of mats) visitMaterial(mat, materials, textures);
        if (o.skeleton) skeletons.add(o.skeleton);
      } else if (o.isSprite) {
        visitMaterial(o.material, materials, textures);
      } else if (o.isRenderTarget) {
        targets.add(o);
      }
    });
  }
  return {
    objects,
    meshes,
    skinnedMeshes,
    geometries: geometries.size,
    materials: materials.size,
    textures: textures.size,
    skeletons: skeletons.size,
    renderTargets: targets.size,
  };
}

function videoInventory() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return [];
  return [...document.querySelectorAll('video')].map((video, index) => ({
    owner: 'title-reel',
    index,
    src: (() => {
      const raw = video.currentSrc || (typeof video.getAttribute === 'function' ? video.getAttribute('src') : '') || '';
      return String(raw).split('/').pop();
    })(),
    paused: !!video.paused,
    ended: !!video.ended,
    readyState: Number(video.readyState) || 0,
    active: !video.paused && !video.ended,
  }));
}

/* ---------------------------------------------------------------- snapshot */

function loopActive(rec) {
  try {
    return !!(typeof rec.active === 'function' ? rec.active() : rec.active);
  } catch (e) {
    return false;
  }
}

/** Full debug inventory. Only the diagnostics window calls this. */
export function gfxSnapshot() {
  const contextList = [...contexts.values()].map((rec) => {
    let glLost = null;
    let info = null;
    try {
      const gl = rec.renderer && typeof rec.renderer.getContext === 'function' ? rec.renderer.getContext() : null;
      if (gl && typeof gl.isContextLost === 'function') glLost = !!gl.isContextLost();
    } catch (e) { glLost = null; }
    try {
      if (rec.renderer && rec.renderer.info) {
        const infoRef = rec.renderer.info;
        info = {
          geometries: infoRef.memory ? infoRef.memory.geometries : null,
          textures: infoRef.memory ? infoRef.memory.textures : null,
          programs: infoRef.programs ? infoRef.programs.length : null,
          renderCalls: infoRef.render ? infoRef.render.calls : null,
        };
      }
    } catch (e) { info = null; }
    return {
      owner: rec.owner,
      kind: rec.kind,
      route: rec.route(),
      active: !!rec.active(),
      buffer: canvasInfo(rec.canvas),
      lost: rec.lost,
      glLost,
      lostCount: rec.lostCount,
      restoredCount: rec.restoredCount,
      restorePending: rec.restorePending,
      lastLoss: rec.lastLoss,
      lastRestore: rec.lastRestore,
      lostAt: rec.lostAt ? Math.round(rec.lostAt) : 0,
      restoredAt: rec.restoredAt ? Math.round(rec.restoredAt) : 0,
      validFrameAt: rec.validFrameAt ? Math.round(rec.validFrameAt) : 0,
      validFrames: rec.validFrames,
      frames: rec.frames,
      rendererInfo: info,
    };
  });

  const loopList = [...loops.values()].map((rec) => ({
    owner: rec.owner,
    active: loopActive(rec),
    ...rec.meta,
  }));

  const sceneStats = {};
  for (const [owner, root] of scenes.entries()) {
    try { sceneStats[owner] = collectSceneStats(root); } catch (e) { sceneStats[owner] = { error: String((e && e.message) || e) }; }
  }

  const activeListeners = listeners.filter((row) => row.active);
  const listenerOwners = {};
  for (const row of activeListeners) listenerOwners[row.owner] = (listenerOwners[row.owner] || 0) + 1;

  return {
    debug: gfxDebugEnabled(),
    at: Date.now(),
    page: typeof location !== 'undefined' ? `${location.pathname}${location.search}` : '',
    contexts: contextList,
    loops: loopList,
    listeners: {
      total: listeners.length,
      active: activeListeners.length,
      byOwner: listenerOwners,
      entries: activeListeners.slice(-40),
    },
    scenes: sceneStats,
    videos: videoInventory(),
    renderTargets: [...renderTargets.values()].map((row) => ({
      owner: row.owner,
      label: row.label,
      width: row.target && row.target.width ? row.target.width : null,
      height: row.target && row.target.height ? row.target.height : null,
    })),
    disposed: { ...disposed },
    events: events.slice(-40),
  };
}

/** Test hook: clear every registry entry and detach the listeners we added. */
export function __resetGfxForTest() {
  for (const cleanup of contextCleanups.values()) {
    try { cleanup(); } catch (e) { /* gone */ }
  }
  contexts.clear();
  contextCleanups.clear();
  loops.clear();
  scenes.clear();
  renderTargets.clear();
  listeners.length = 0;
  events.length = 0;
  for (const key of Object.keys(disposed)) disposed[key] = 0;
}
