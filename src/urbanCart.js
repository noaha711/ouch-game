// Phase 09 — Urban Jungle: the runaway shopping cart.
//
// A self-contained, reversible prototype for ordinary free play on the street.
// `main.js` creates this module only for Urban Jungle free play (`IS_STREET &&
// !CHALLENGE`); the other maps, Daily Launch and the Challenge Arena never build
// it. It reuses the existing stall group (cart2, board1, news1, bin3, boom3) and
// the nearby walking figure npc4 as the stall vendor.
//
// The module never touches the Ouch meter, the activity clock or the scorer: it
// pushes a real Rapier body in the direction and speed of the contact it was
// given, and every consequence after that (board rattle, bin knock, traffic
// redirection, the red crate going off) is a real contact or the existing
// `explode()` function. The wheels are a visual only.
//
// Pure helpers are exported so `test/phase09-urban-cart.mjs` can check the
// branch rules without a renderer.

import * as THREE from 'three';

export const CART_PROTO = {
  cartId: 'cart2',
  boardId: 'board1',
  newsId: 'news1',
  binId: 'bin3',
  boomId: 'boom3',
  vendorId: 'npc4',
  kerbZ: 4.2,              // the road starts here; the kerb line the map already uses
  roadZ: 2.3,              // near traffic lane
  minRollSpeed: 1.2,       // below this a valid hit is too soft to roll the trolley
  strongSpeed: 2.8,        // at or above this contact speed the hit is a strong hit
  grazeFactor: 0.9,        // roll speed from a shallow contact
  strongFactor: 0.62,      // roll speed from a strong contact
  maxRollSpeed: 3.4,       // the trolley is never fired faster than this
  sideFactor: [0.78, 0.32], // sideways share of the contact adds up to 32% roll speed
  wheelRadius: 0.085,      // the castor wheel radius, matching props.js
  rollFriction: 0.015,     // a trolley rolls; its box collider barely drags
  rollDamping: 0.24,       // linear damping on the rolling trolley
  rollReachSeconds: 2.35,  // measured: a free roll travels about rollSpeed x this
  rollYawDamping: 3.2,
  corridor: 0.6,           // how near the roll line a prop must sit to be on its path
  cartRadius: 0.45,
  boardRadius: 0.55,
  boomRadius: 0.55,
  binRadius: 0.35,
  newsRadius: 0.34,
  boardRattleSpeed: 0.45,
  boardRattleCooldown: 0.9,
  boardTipImpulse: 1.1,
  newsScatterSpeed: 0.45,
  newsScatterCooldown: 0.7,
  boomMinSpeed: 1.2,
  paperCount: 8,
  paperLife: 3.0,
  glanceSeconds: 2.4,
  frameSeconds: 2.6,
  rollWatchSeconds: 4.5,
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const round = (v, digits = 2) => +num(v).toFixed(digits);

function yawOf(q) {
  if (!q) return 0;
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}

/**
 * Where a straight roll along `(dx, dz)` from `(x, z)` first meets a member of
 * the stall group, and whether the same line reaches the kerb. The roll is never
 * bent toward a target: the path is the contact direction, nothing else.
 */
export function rollTarget({ x = 0, z = 0, dx = 0, dz = 0, reach = 0, group = {}, cfg = CART_PROTO } = {}) {
  const len = Math.hypot(num(dx), num(dz));
  if (!(len > 1e-6) || !(reach > 0.05)) return { target: 'none', at: 0, road: false, roadAt: 0 };
  const ux = num(dx) / len;
  const uz = num(dz) / len;
  const hits = [];
  const test = (name, p, rad) => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const rx = p.x - num(x);
    const rz = p.z - num(z);
    const along = rx * ux + rz * uz;
    if (along <= 0.15) return;
    const across = Math.abs(rx * uz - rz * ux);
    const sum = rad + cfg.cartRadius;
    if (across > sum) return;
    const entry = along - Math.sqrt(Math.max(0, sum * sum - across * across));
    if (entry > reach) return;
    hits.push({ target: name, at: Math.max(0.1, entry), along, across: round(across) });
  };
  test('board', group.board, cfg.boardRadius);
  test('explosive', group.boom, cfg.boomRadius);
  test('bin', group.bin, cfg.binRadius);
  test('news', group.news, cfg.newsRadius);

  let road = false;
  let roadAt = 0;
  let xKerb = null;
  if (uz < -1e-3) {
    const tKerb = (cfg.kerbZ - num(z)) / uz;
    if (tKerb > 0.15 && tKerb <= reach) {
      road = true;
      roadAt = tKerb;
      xKerb = round(num(x) + ux * tKerb);
    }
  }
  hits.sort((a, b) => a.at - b.at);
  const first = hits[0];
  if (first) {
    return {
      target: first.target,
      at: round(first.at),
      across: first.across,
      road,
      roadAt: road ? round(roadAt) : 0,
      xKerb,
    };
  }
  if (road) return { target: 'road', at: round(roadAt), road: true, roadAt: round(roadAt), xKerb };
  return { target: 'open', at: 0, road: false, roadAt: 0, xKerb: null };
}

/**
 * Turn one valid flyer-to-trolley contact into a branch. The roll direction is
 * exactly the contact direction; speed and how sideways the contact was decide
 * whether the hit is a shallow graze or a strong hit and how fast it rolls.
 * Returns `{ branch, rollSpeed, dx, dz, reach, target, road, ... }`.
 */
export function classifyCartImpact(input = {}) {
  const cfg = input.cfg || CART_PROTO;
  const speed = Math.max(0, num(input.speed));
  let dx = num(input.dx);
  let dz = num(input.dz);
  const l = Math.hypot(dx, dz);
  if (!(l > 1e-6)) { dx = 1; dz = 0; } else { dx /= l; dz /= l; }
  if (speed < cfg.minRollSpeed) {
    return { branch: 'parked', speed: round(speed, 3), side: 0, rollSpeed: 0, dx: 0, dz: 0, reach: 0, target: 'none', at: 0, road: false, roadAt: 0 };
  }
  const yaw = num(input.yaw);
  // local +Z (the trolley's width) in world space for a yaw-only body
  const side = Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw));
  const strong = speed >= cfg.strongSpeed;
  const branch = strong ? 'strong' : 'graze';
  const [sideBase, sideGain] = cfg.sideFactor;
  const factor = strong ? cfg.strongFactor : cfg.grazeFactor;
  const rollSpeed = clamp(speed * factor * (sideBase + sideGain * side), 0.35, cfg.maxRollSpeed);
  const reach = rollSpeed * cfg.rollReachSeconds;
  const hit = rollTarget({ x: input.x, z: input.z, dx, dz, reach, group: input.group, cfg });
  return {
    branch,
    speed: round(speed, 3),
    side: round(side, 3),
    rollSpeed: round(rollSpeed, 3),
    dx: round(dx, 4),
    dz: round(dz, 4),
    reach: round(reach),
    target: hit.target,
    at: hit.at || 0,
    road: !!hit.road,
    roadAt: hit.roadAt || 0,
    xKerb: hit.xKerb ?? null,
  };
}

/**
 * One frame of castor-roll maths. `spin` is the accumulated wheel angle (rad),
 * `swivel` the direction the castor points in the trolley's own frame (or null
 * when the trolley is not moving). A wheel of radius r rolling at speed v turns
 * at v / r radians per second.
 */
export function cartWheelRoll({ vx = 0, vz = 0, yaw = 0, dt = 0, radius = CART_PROTO.wheelRadius, spin = 0 } = {}) {
  const speed = Math.hypot(num(vx), num(vz));
  const r = Math.max(0.02, num(radius, CART_PROTO.wheelRadius));
  const step = clamp(num(dt), 0, 0.06);
  const c = Math.cos(num(yaw));
  const s = Math.sin(num(yaw));
  const lx = num(vx) * c - num(vz) * s;
  const lz = num(vx) * s + num(vz) * c;
  const swivel = speed > 0.04 ? Math.atan2(lz, lx) : null;
  return { speed: round(speed, 3), spin: num(spin) - (speed / r) * step, swivel };
}

/**
 * Build the live prototype. `active` is false outside Urban Jungle free play;
 * the returned object is then an inert stub with the same methods. `explodeProp`
 * is the existing `explode()` from main.js and `hitSound` is the existing prop
 * sound; neither is ever called for a parked or vibrating cart.
 */
export function createUrbanCart({
  RAPIER = null,
  scene = null,
  props = [],
  meshes = null,
  active = false,
  explodeProp = null,
  hitSound = null,
  cfg = CART_PROTO,
} = {}) {
  const byId = new Map((props || []).map((p) => [p.id, p]));
  const cart = byId.get(cfg.cartId) || null;
  const board = byId.get(cfg.boardId) || null;
  const news = byId.get(cfg.newsId) || null;
  const bin = byId.get(cfg.binId) || null;
  const boom = byId.get(cfg.boomId) || null;

  const events = [];
  const notes = { resets: 0, handBacks: 0, sounds: 0 };
  let enabled = false;
  let wheels = [];
  let wheelRefs = [];
  let paperGeo = null;
  let paperMats = null;

  const state = {
    lastHit: null,
    roll: null,
    rattle: { until: 0, count: 0, lastAt: -99 },
    glance: { until: 0, count: 0 },
    frame: { until: 0, kind: null, at: null },
    lastScatter: -99,
    lastBinSound: -99,
    lastTraffic: -99,
    lastBoom: -99,
    wheelState: [],
    papers: [],
  };

  const api = {
    active: false,
    vendorId: cfg.vendorId,
    cfg,
    reset,
    onHit,
    onPropContact,
    update,
    frame: frameAt,
    cancelFrame,
    glancePoint,
    debug,
  };

  if (!active || !cart || !board || !cart.body || !board.body) return api;

  enabled = true;
  api.active = true;

  // The trolley is a wheeled body: yaw only, light rolling drag, and a low
  // rolling friction against the pavement. Rapier still owns every contact.
  try {
    cart.body.setEnabledRotations(false, true, false, true);
    cart.body.setLinearDamping(cfg.rollDamping);
    cart.body.setAngularDamping(cfg.rollYawDamping);
    for (const col of cart.colliders || []) {
      col.setFriction(cfg.rollFriction);
      if (RAPIER && RAPIER.CoefficientCombineRule && typeof col.setFrictionCombineRule === 'function') {
        col.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      }
    }
  } catch (err) {
    enabled = false;
    api.active = false;
    return api;
  }

  // Four castors on their own hubs, already built by props.js for a trolley.
  const group = meshes && typeof meshes.get === 'function' ? meshes.get(cfg.cartId) : null;
  const visual = group && group.children ? group.children[0] : null;
  wheels = (visual && visual.userData && visual.userData.wheels) || [];
  for (const w of wheels) {
    if (w && w.node) {
      w.node.rotation.order = 'YXZ';
      wheelRefs.push(w);
      state.wheelState.push({ spin: 0, swivel: 0 });
    }
  }

  function record(type, data = {}) {
    events.push({ type, ...data });
    if (events.length > 48) events.shift();
  }

  function sound(type, strength = 0.7) {
    if (typeof hitSound !== 'function') return;
    notes.sounds += 1;
    try { hitSound(type, strength); } catch (err) { /* sound is optional */ }
  }

  function posOf(prop) {
    if (!prop || !prop.body) return null;
    const t = prop.body.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  function groupPositions() {
    const b = posOf(board);
    const n = posOf(news);
    const g = posOf(bin);
    const e = posOf(boom);
    return {
      board: b ? { x: b.x, z: b.z } : null,
      news: n ? { x: n.x, z: n.z } : null,
      bin: g ? { x: g.x, z: g.z } : null,
      boom: e ? { x: e.x, z: e.z } : null,
    };
  }

  function relSpeed(a, b) {
    const av = (a && a.prev) || { x: 0, y: 0, z: 0 };
    const bv = (b && b.prev) || { x: 0, y: 0, z: 0 };
    return Math.hypot(num(av.x) - num(bv.x), num(av.z) - num(bv.z));
  }

  function ensurePapers() {
    if (paperGeo || !scene) return;
    paperGeo = new THREE.BoxGeometry(0.34, 0.014, 0.24);
    paperMats = [
      new THREE.MeshLambertMaterial({ color: 0xece8dc }),
      new THREE.MeshLambertMaterial({ color: 0xd9d4c4 }),
    ];
    for (let i = 0; i < cfg.paperCount; i += 1) {
      const mesh = new THREE.Mesh(paperGeo, paperMats[i % 2]);
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      scene.add(mesh);
      state.papers.push({ mesh, life: 0, vx: 0, vy: 0, vz: 0, spinX: 0, spinY: 0, spinZ: 0, rest: false });
    }
  }

  function scatterPapers(at, now, source) {
    if (!scene || now - state.lastScatter < cfg.newsScatterCooldown) return 0;
    state.lastScatter = now;
    ensurePapers();
    let count = 0;
    for (let i = 0; i < state.papers.length; i += 1) {
      const p = state.papers[i];
      if (!p.mesh || p.life > 0.15) continue;
      const a = (i / state.papers.length) * Math.PI * 2 + 0.4;
      const sp = 1.1 + ((i * 37) % 10) * 0.11;
      p.mesh.position.set(
        at.x + Math.cos(a) * 0.28,
        Math.max(0.45, at.y + 0.25 + (i % 3) * 0.06),
        at.z + Math.sin(a) * 0.28
      );
      p.mesh.rotation.set((i % 4) * 0.4, a, ((i * 3) % 5) * 0.2);
      p.vx = Math.cos(a) * sp;
      p.vz = Math.sin(a) * sp;
      p.vy = 1.6 + ((i * 5) % 7) * 0.18;
      p.spinX = 2.4 + (i % 4) * 0.8;
      p.spinY = 1.6 + (i % 3) * 0.9;
      p.spinZ = (i % 2 ? 1 : -1) * (1.8 + (i % 5) * 0.5);
      p.life = cfg.paperLife;
      p.rest = false;
      p.mesh.visible = true;
      count += 1;
    }
    if (count) {
      record('papers', { count, source, x: round(at.x), z: round(at.z) });
      sound('newsbox', 0.55);
    }
    return count;
  }

  function rattleBoard(now, by, speed) {
    if (now - state.rattle.lastAt < cfg.boardRattleCooldown) return false;
    state.rattle.lastAt = now;
    state.rattle.until = now + 1.3;
    state.rattle.count += 1;
    const bt = board.body.translation();
    const ct = cart.body.translation();
    let dx = bt.x - ct.x;
    let dz = bt.z - ct.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const m = board.body.mass() || 1;
    try {
      board.body.wakeUp();
      board.body.applyImpulse({ x: dx * m * cfg.boardTipImpulse, y: 0.3 * m, z: dz * m * cfg.boardTipImpulse }, true);
      board.body.applyTorqueImpulse({ x: dz * m * 0.42, y: 0, z: -dx * m * 0.42 }, true);
    } catch (err) { /* physics is best effort here */ }
    sound('board', 0.85);
    scatterPapers({ x: bt.x, y: bt.y, z: bt.z }, now, 'board');
    state.frame.until = Math.max(state.frame.until, now + 1.5);
    state.frame.kind = 'board';
    state.frame.at = { x: bt.x, y: bt.y, z: bt.z };
    record('boardRattle', { by, speed: round(speed), x: round(bt.x), z: round(bt.z) });
    return true;
  }

  function detonate(prop, now, by, speed) {
    if (!prop || !prop.armed) return false;
    if (now - state.lastBoom < 0.05) return false;
    state.lastBoom = now;
    const at = posOf(prop);
    record('explode', { by, id: prop.id, speed: round(speed), x: round(at.x), z: round(at.z) });
    state.frame.until = Math.max(state.frame.until, now + 1.8);
    state.frame.kind = 'boom';
    state.frame.at = at;
    if (typeof explodeProp === 'function') explodeProp(prop);
    return true;
  }

  function cartContact(other, now) {
    const t = cart.body.translation();
    const v = cart.body.linvel();
    const speed = Math.hypot(v.x, v.z);
    const closing = Math.max(speed, relSpeed(cart, other));
    if (other === board) {
      if (closing >= cfg.boardRattleSpeed) rattleBoard(now, 'cart', closing);
      return;
    }
    if (other === boom) {
      if (closing >= cfg.boomMinSpeed) detonate(boom, now, 'cart', closing);
      return;
    }
    if (other === bin) {
      if (closing >= 0.5 && now - state.lastBinSound > 0.5) {
        state.lastBinSound = now;
        sound('bin', 0.8);
        record('binContact', { speed: round(closing), x: round(t.x), z: round(t.z) });
        state.frame.until = Math.max(state.frame.until, now + 1.2);
        state.frame.kind = 'bin';
      }
      return;
    }
    if (other === news) {
      if (closing >= cfg.newsScatterSpeed) scatterPapers(posOf(news), now, 'news');
      return;
    }
    if (other && other.traffic) {
      if (now - state.lastTraffic > 0.35) {
        state.lastTraffic = now;
        const ot = other.body.translation();
        record('traffic', {
          id: other.id,
          x: round(t.x), z: round(t.z),
          carX: round(ot.x), carZ: round(ot.z),
          cartVx: round(v.x), cartVz: round(v.z),
        });
        state.frame.until = Math.max(state.frame.until, now + 1.3);
        state.frame.kind = 'traffic';
      }
    }
  }

  function onHit(prop, part, speed, now = 0) {
    if (!enabled || prop !== cart) return null;
    const pv = (part && part.prev) || { x: 0, y: 0, z: 0 };
    const cv = prop.prev || { x: 0, y: 0, z: 0 };
    let dx = num(pv.x) - num(cv.x);
    let dz = num(pv.z) - num(cv.z);
    const t = cart.body.translation();
    if (Math.hypot(dx, dz) < 0.05 && part && part.body) {
      const bp = part.body.translation();
      dx = t.x - bp.x;
      dz = t.z - bp.z;
    }
    const res = classifyCartImpact({
      speed,
      dx, dz,
      x: t.x, z: t.z,
      yaw: yawOf(cart.body.rotation()),
      group: groupPositions(),
      cfg,
    });
    state.lastHit = { ...res, at: round(now, 3) };
    record('cartHit', {
      branch: res.branch, target: res.target, speed: res.speed,
      rollSpeed: res.rollSpeed, side: res.side, road: res.road,
    });
    if (res.branch === 'parked') return res;

    // The trolley rolls off the hit instead of tumbling: the contact direction
    // and speed set the rolling speed, and Rapier takes every contact after.
    const lv = cart.body.linvel();
    cart.body.setLinvel({
      x: res.rollSpeed * res.dx,
      y: clamp(num(lv.y), 0, 0.2),
      z: res.rollSpeed * res.dz,
    }, true);
    cart.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    cart.body.wakeUp();
    state.roll = {
      branch: res.branch,
      target: res.target,
      dx: res.dx,
      dz: res.dz,
      since: now,
      until: now + cfg.rollWatchSeconds,
      startX: t.x,
      startZ: t.z,
      enteredRoad: false,
      contactSpeed: res.speed,
      rollSpeed: res.rollSpeed,
    };
    state.frame.until = Math.max(state.frame.until, now + cfg.frameSeconds);
    state.frame.kind = 'cart';
    state.frame.at = { x: t.x, y: t.y, z: t.z };
    state.glance.until = now + cfg.glanceSeconds;
    state.glance.count += 1;
    record('vendorGlance', { until: round(now + cfg.glanceSeconds) });
    return res;
  }

  function onPropContact(a, b, now = 0) {
    if (!enabled || !a || !b || a === b) return;
    if (a === cart) { cartContact(b, now); return; }
    if (b === cart) { cartContact(a, now); return; }
    // a tipped board can carry the rattle into the newspaper box or the red crate
    // (the contact itself is real; this only reads which pair touched)
    const boardOther = a === board ? b : b === board ? a : null;
    if (!boardOther || !boardOther.body) return;
    const spin = relSpeed(board, boardOther);
    if (boardOther === boom && spin >= cfg.boomMinSpeed) {
      detonate(boom, now, 'board', spin);
    } else if (boardOther === news && spin >= cfg.newsScatterSpeed) {
      scatterPapers(posOf(news), now, 'board');
    } else if (boardOther === bin && spin >= 0.5 && now - state.lastBinSound > 0.5) {
      state.lastBinSound = now;
      sound('bin', 0.6);
    }
  }

  function update(dt = 1 / 60, now = 0) {
    if (!enabled) return;
    const t = cart.body.translation();
    const r = cart.body.rotation();
    const v = cart.body.linvel();
    const yaw = yawOf(r);
    const speed = Math.hypot(v.x, v.z);
    const homeY = cart.home && cart.home.pos ? cart.home.pos.y : 0.5;
    const grounded = t.y <= homeY + 0.2;
    // wheels: every castor swivels toward the way the trolley is travelling and
    // rolls at ground speed / wheel radius. Visual only.
    for (let i = 0; i < wheels.length; i += 1) {
      const w = state.wheelState[i];
      const node = wheels[i] && wheels[i].node;
      const roll = cartWheelRoll({
        vx: grounded ? v.x : 0,
        vz: grounded ? v.z : 0,
        yaw, dt, radius: cfg.wheelRadius, spin: w.spin,
      });
      w.spin = roll.spin;
      if (roll.swivel !== null) {
        let d = roll.swivel - w.swivel;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        w.swivel += d * Math.min(1, Math.max(0, dt) * 14);
      }
      if (node) {
        node.rotation.y = w.swivel;
        node.rotation.z = w.spin;
      }
      const ref = wheelRefs[i];
      if (ref) ref.angle = w.spin;
    }
    // roll bookkeeping: road entry and when the trolley comes to rest
    const run = state.roll;
    if (run) {
      if (!run.enteredRoad && run.dz < 0 && t.z < cfg.kerbZ - 0.05) {
        run.enteredRoad = true;
        record('roadEnter', { x: round(t.x), z: round(t.z), speed: round(speed) });
      }
      if (now > run.until || (now - run.since > 0.5 && speed < 0.12)) {
        record('rollEnd', {
          x: round(t.x), z: round(t.z),
          travelled: round(Math.hypot(t.x - run.startX, t.z - run.startZ)),
          maxSpeed: run.rollSpeed, enteredRoad: run.enteredRoad,
        });
        state.roll = null;
      }
    }
    // newspapers: a light visual scatter, no bodies and no score
    for (const p of state.papers) {
      if (!p.mesh || p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.mesh.visible = false; continue; }
      if (p.rest) continue;
      p.vy -= 9.8 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.y += p.spinY * dt;
      p.mesh.rotation.z += p.spinZ * dt;
      if (p.mesh.position.y <= 0.03) {
        p.mesh.position.y = 0.03;
        if (Math.abs(p.vy) < 0.7) {
          p.rest = true;
          p.mesh.rotation.x = 0;
          p.mesh.rotation.z = 0;
        } else {
          p.vy = -p.vy * 0.22;
          p.vx *= 0.55;
          p.vz *= 0.55;
          p.spinX *= 0.4;
          p.spinY *= 0.4;
          p.spinZ *= 0.4;
        }
      }
    }
  }

  function reset() {
    notes.resets += 1;
    state.lastHit = null;
    state.roll = null;
    state.rattle = { until: 0, count: state.rattle.count, lastAt: -99 };
    state.glance = { until: 0, count: state.glance.count };
    state.frame = { until: 0, kind: null, at: null };
    state.lastScatter = -99;
    state.lastBinSound = -99;
    state.lastTraffic = -99;
    state.lastBoom = -99;
    for (const p of state.papers) {
      p.life = 0;
      p.rest = false;
      if (p.mesh) p.mesh.visible = false;
    }
    for (let i = 0; i < state.wheelState.length; i += 1) {
      state.wheelState[i].spin = 0;
      state.wheelState[i].swivel = 0;
      const node = wheels[i] && wheels[i].node;
      if (node) { node.rotation.set(0, 0, 0); }
      const ref = wheelRefs[i];
      if (ref) ref.angle = 0;
    }
    if (cart && cart.body) {
      try { cart.body.setEnabledRotations(false, true, false, true); } catch (err) { /* ignore */ }
    }
    record('reset', {});
  }

  /** Camera framing request: the player and the consequence together. */
  function frameAt(now = 0) {
    if (!enabled) return null;
    const f = state.frame;
    const remaining = f.until - now;
    if (!(remaining > 0)) return null;
    let point = null;
    if (f.kind === 'boom' && f.at) point = f.at;
    else if (state.roll) point = posOf(cart);
    else if (f.kind === 'board' && board) point = posOf(board);
    else if (f.kind === 'traffic') point = posOf(cart);
    else point = posOf(cart);
    if (!point) return null;
    const env = Math.pow(clamp(remaining / cfg.frameSeconds, 0, 1), 2);
    return { env: round(env, 3), kind: f.kind, x: round(point.x), y: round(point.y), z: round(point.z), remaining: round(remaining) };
  }

  function cancelFrame(now = 0) {
    if (!enabled) return false;
    if (!(state.frame.until > now)) return false;
    state.frame.until = 0;
    notes.handBacks += 1;
    record('manualOrbit', {});
    return true;
  }

  function glancePoint(now = 0) {
    if (!enabled || !(state.glance.until > now)) return null;
    const t = cart.body.translation();
    return { x: t.x, z: t.z, until: round(state.glance.until) };
  }

  function debug() {
    const t = cart && cart.body ? cart.body.translation() : null;
    const v = cart && cart.body ? cart.body.linvel() : null;
    const bt = board && board.body ? board.body.translation() : null;
    const bv = board && board.body ? board.body.linvel() : null;
    const papers = state.papers.filter((p) => p.life > 0 && p.mesh && p.mesh.visible).length;
    return {
      active: enabled,
      vendorId: cfg.vendorId,
      lastHit: state.lastHit,
      cart: t ? {
        x: round(t.x), y: round(t.y), z: round(t.z),
        vx: round(v.x), vz: round(v.z), speed: round(Math.hypot(v.x, v.z)),
        yaw: round(yawOf(cart.body.rotation()), 3),
      } : null,
      board: bt ? { x: round(bt.x), y: round(bt.y), z: round(bt.z), vx: round(bv.x), vz: round(bv.z) } : null,
      roll: state.roll ? {
        branch: state.roll.branch, target: state.roll.target,
        dx: state.roll.dx, dz: state.roll.dz,
        rollSpeed: state.roll.rollSpeed, enteredRoad: state.roll.enteredRoad,
      } : null,
      wheels: state.wheelState.map((w) => ({ spin: round(w.spin, 2), swivel: round(w.swivel, 2) })),
      rattle: { count: state.rattle.count, until: round(state.rattle.until) },
      glance: { count: state.glance.count, until: round(state.glance.until) },
      frame: { until: round(state.frame.until), kind: state.frame.kind },
      papers,
      notes: { ...notes },
      events: events.slice(-24),
    };
  }

  return api;
}
