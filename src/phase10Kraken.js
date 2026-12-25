// Phase 10 — Splash World: the second splash at the Kraken slide exit.
//
// A self-contained, reversible prototype for ordinary free play in Splash World
// only (`IS_PARK && !CHALLENGE`). `main.js` never builds it for the other maps,
// Daily Launch or the Challenge Arena. It works on the landing pool that
// `kraken-main` already dumps into, and it reuses the existing water, swimming,
// hit and scoring code:
//
//   * the gentle route: the slide's final turn now runs out beside an existing
//     floating pool ring, and a short free paddle takes the swimmer to two
//     shallow exit steps in the south-east corner (the existing climb-out does
//     the rest);
//   * the higher-skill route: a bright beach ball floats between the runout and
//     a springy pool bell. A solid hit on the ball pops it along the contact
//     direction (with a lift, so it clears the water); a glancing hit only
//     deflects it sideways at a lower speed. A solid ball strike on the bell
//     gives one comic double ding, a glancing one only a little tink. The ball
//     can also knock the light breakable "SHALLOW EXIT" sign on the steps down.
//
// The module never writes Ouch or the score. A valid body hit still goes
// through `registerHit` (and its one `refundOuch`), and a ball-to-sign knock
// still goes through the existing breakable chain. All this module does is the
// springy response, the sound and the event record. It never aims the ball at
// a target: every direction comes from the real contact velocity.
//
// Pure helpers are exported so `test/phase10-kraken-exit.mjs` can check the
// rules without a renderer.

import * as THREE from 'three';

export const KRAKEN_EXIT = {
  slideId: 'kraken-main',
  poolId: 'landing',
  pool: { x0: 44, x1: 58, z0: 26, z1: 38, surface: -0.22, floor: -1.05 },
  tubeId: 'ringLandingExit',
  ballId: 'landingBellBall',
  bellId: 'poolBell-kraken',
  signId: 'poolSign-kraken',
  bellHome: { x: 50.4, y: 0.14, z: 33.6 },
  bellAnchor: { x: 50.4, y: 1.5, z: 33.6 },
  steps: { x0: 55.4, x1: 58, z0: 28, z1: 31.6, top: 0.01, low: -0.64 },
  ballMinSpeed: 1.3,        // contact speed below which the ball only bobs
  ballSolidSpeed: 2.4,      // contact speed for a solid pop
  ballSolidSide: 0.55,      // off-centre share at or below which a hit is solid
  ballMaxPop: 15.0,         // hardest pop a solid hit gives the ball (m/s)
  ballGrazeMax: 4.4,        // hardest a glancing hit gives it
  ballLift: 0.50,           // upward share of a pop, so the ball clears the pool's float drag and flies
  ballGrazeTurn: 0.9,       // rad of sideways turn per unit of off-centre share
  bellSolidNormal: 2.2,     // closing speed along the bell normal for the double ding
  bellTinkNormal: 0.5,      // any lighter contact only tinkles
  bellRingCooldown: 0.9,    // one double ding per strike, never a machine gun
  bellTinkCooldown: 0.18,
  bellSwingGain: 0.22,      // m/s of bell swing per m/s of normal contact speed
  bellSwingMax: 2.6,
  springK: 70,              // 1/s^2: spring pulling the bell back to its arm
  springC: 4.6,             // 1/s: damping on the spring
  bellMaxOffset: 0.95,      // m the bell may swing from home
  bellMaxSpeed: 4.5,
  signMinSpeed: 1.2,        // a moving ball is needed to call a sign hit
  camMinAboveSurface: 1.15, // while swimming here the camera settles this far above the water
  camFocusBias: 0.22,       // how much the look point leans toward the next option
  camFocusRange: 7.5,
  tubeRewakeSpeed: 0.6,
  eventsMax: 80,
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const r3 = (v) => +num(v).toFixed(3);
const r2 = (v) => +num(v).toFixed(2);

/**
 * One valid flyer-to-ball contact, as the springy pool target's response.
 * Direction = the real contact direction (the flyer's horizontal velocity
 * relative to the ball). A hit at or above the solid speed with a small
 * off-centre share pops the ball straight along that direction; any other
 * working hit is a graze: it goes slower and deflects to the side the contact
 * came from. Never aims at the bell or the sign.
 */
export function classifyBallPop({ speed = 0, dx = 0, dz = 0, side = 0, sideSign = 1, cfg = KRAKEN_EXIT } = {}) {
  const s = Math.max(0, num(speed));
  const share = clamp(Math.abs(num(side)), 0, 1);
  let ux = num(dx);
  let uz = num(dz);
  const l = Math.hypot(ux, uz);
  if (!(l > 1e-6)) { ux = 1; uz = 0; } else { ux /= l; uz /= l; }
  if (s < cfg.ballMinSpeed) {
    return { branch: 'parked', speed: r3(s), side: r3(share), popSpeed: 0, vx: 0, vy: 0, vz: 0 };
  }
  const solid = s >= cfg.ballSolidSpeed && share <= cfg.ballSolidSide;
  if (solid) {
    // a solid pop carries out of the water: fast enough to knock the light sign
    // down from the ball's home when the hit is really strong, a crack otherwise
    const pop = Math.min(cfg.ballMaxPop, 1.4 + s * 1.6);
    return {
      branch: 'solid', speed: r3(s), side: r3(share), popSpeed: r3(pop),
      vx: r3(ux * pop), vy: r3(pop * cfg.ballLift), vz: r3(uz * pop),
    };
  }
  const pop = Math.min(cfg.ballGrazeMax, 0.6 + s * 0.55);
  const sign = num(sideSign) < 0 ? -1 : 1;
  const turn = sign * share * cfg.ballGrazeTurn;
  const ca = Math.cos(turn);
  const sa = Math.sin(turn);
  const gx = ux * ca - uz * sa;
  const gz = ux * sa + uz * ca;
  return {
    branch: 'graze', speed: r3(s), side: r3(share), popSpeed: r3(pop),
    vx: r3(gx * pop), vy: r3(pop * cfg.ballLift * 0.85), vz: r3(gz * pop),
  };
}

/**
 * How a contact on the springy bell answers. `normal` is the closing speed
 * along the line from the thing that hit it to the bell centre; `side` is how
 * sideways the contact was. Only a solid normal impact gives the comic double
 * ding; a glancing contact swings the bell sideways and tinkles.
 */
export function classifyBellStrike({ speed = 0, normal = 0, side = 0, cfg = KRAKEN_EXIT } = {}) {
  const s = Math.max(0, num(speed));
  const n = Math.max(0, num(normal));
  const share = clamp(Math.abs(num(side)), 0, 1);
  if (s < cfg.bellTinkNormal && n < cfg.bellTinkNormal) {
    return { kind: 'none', speed: r3(s), normal: r3(n), side: r3(share), swing: 0, ring: false };
  }
  if (n >= cfg.bellSolidNormal) {
    return {
      kind: 'ring', speed: r3(s), normal: r3(n), side: r3(share), ring: true,
      swing: r3(Math.min(cfg.bellSwingMax, n * cfg.bellSwingGain)),
    };
  }
  return {
    kind: 'tink', speed: r3(s), normal: r3(n), side: r3(share), ring: false,
    swing: r3(Math.min(cfg.bellSwingMax, Math.max(0.25, n * cfg.bellSwingGain))),
  };
}

/** Spring acceleration for the hanging bell (gravity is cancelled separately). */
export function springAccel({ pos, vel, home, k = KRAKEN_EXIT.springK, c = KRAKEN_EXIT.springC } = {}) {
  return {
    x: k * (home.x - pos.x) - c * vel.x,
    y: k * (home.y - pos.y) - c * vel.y,
    z: k * (home.z - pos.z) - c * vel.z,
  };
}

/** Is the flyer swimming in the landing pool? If so, where the camera should sit. */
export function landingWater(pelvis, cfg = KRAKEN_EXIT) {
  if (!pelvis) return false;
  const p = cfg.pool;
  return pelvis.x >= p.x0 && pelvis.x <= p.x1 && pelvis.z >= p.z0 && pelvis.z <= p.z1
    && pelvis.y <= p.surface + 0.8;
}

const UP = new THREE.Vector3(0, 1, 0);

export function createKrakenExit(opts = {}) {
  const active = !!opts.active;
  const cfg = KRAKEN_EXIT;
  const inert = {
    active: false,
    onHit: () => null,
    onPropContact: () => null,
    update: () => {},
    reset: () => {},
    cameraHint: () => null,
    debug: () => ({
      active: false, events: [], pops: { solid: 0, graze: 0, parked: 0 }, rings: 0, tinks: 0,
      signKnocked: false, tubeContacts: 0, ball: null, bell: null,
    }),
  };
  if (!active) return inert;

  const props = opts.props || [];
  const byId = (id) => props.find((p) => p.id === id) || null;
  const ball = byId(cfg.ballId);
  const bell = byId(cfg.bellId);
  const sign = byId(cfg.signId);
  const tube = byId(cfg.tubeId);
  const gravity = Math.max(0, Math.abs(num(opts.gravity, 11.5)));
  const bellHome = bell && bell.home && bell.home.pos
    ? { x: bell.home.pos.x, y: bell.home.pos.y, z: bell.home.pos.z }
    : { ...cfg.bellHome };
  // the tether hangs from the post arm (bellAnchor.y, see krakenBellPost)
  const bellAnchor = { x: bellHome.x, y: cfg.bellAnchor.y, z: bellHome.z };

  const events = [];
  const counts = { pops: { solid: 0, graze: 0, parked: 0 }, rings: 0, tinks: 0, tubeContacts: 0, signHits: 0 };
  let signKnocked = false;
  let lastBellSfx = -99;
  let lastSignHit = -99;
  let lastHint = null;

  // a visible tether between the arm and the bell, so the springy response reads
  let tether = null;
  if (bell && opts.scene) {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xf7f3ea });
    tether = new THREE.Mesh(geo, mat);
    tether.name = 'kraken-bell-tether';
    tether.frustumCulled = false;
    opts.scene.add(tether);
  }

  const push = (ev) => {
    events.push(ev);
    if (events.length > cfg.eventsMax) events.shift();
  };

  const bodyOf = (prop) => (prop && prop.body ? prop.body : null);

  const kickBell = (ux, uz, swing, vy = 0) => {
    const body = bodyOf(bell);
    if (!body || !(swing > 0)) return;
    const v = body.linvel();
    body.wakeUp();
    body.setLinvel({
      x: v.x + ux * swing,
      y: clamp(v.y + vy, -1.4, 1.6),
      z: v.z + uz * swing,
    }, true);
  };

  const bellSfx = (res, by, at, simTime) => {
    const ring = res.kind === 'ring';
    const gate = ring ? cfg.bellRingCooldown : cfg.bellTinkCooldown;
    if (simTime - lastBellSfx >= gate) {
      lastBellSfx = simTime;
      if (res.kind === 'ring') counts.rings += 1; else counts.tinks += 1;
      push({
        type: ring ? 'bellRing' : 'bellTink', by, speed: res.speed, normal: res.normal,
        side: res.side, swing: res.swing, simTime: r3(simTime),
      });
      if (opts.bellSound) opts.bellSound(ring ? 1 : 0.55);
      if (ring && opts.onRing) opts.onRing(at);
    }
  };

  /** A valid body-to-prop hit, handed over by registerHit after the existing Ouch refund. */
  function onHit(prop, part, speed, simTime) {
    if (!prop || !part || prop.broken) return null;
    if (prop === ball) {
      const body = bodyOf(ball);
      if (!body) return null;
      const t = body.translation();
      const pv = prop.prev || { x: 0, y: 0, z: 0 };
      const q = part.prev || { x: 0, y: 0, z: 0 };
      let vx = num(q.x) - num(pv.x);
      let vz = num(q.z) - num(pv.z);
      const l = Math.hypot(vx, vz);
      if (!(l > 1e-6)) { vx = 1; vz = 0; } else { vx /= l; vz /= l; }
      // the part's real position decides how far off the centre line it struck
      const pt = part.body && part.body.translation ? part.body.translation() : t;
      const ox = pt.x - t.x;
      const oz = pt.z - t.z;
      const off = Math.hypot(ox, oz);
      const cross = off > 1e-6 ? vx * (oz / off) - vz * (ox / off) : 0;
      const res = classifyBallPop({
        speed, dx: vx, dz: vz, side: Math.abs(cross), sideSign: cross < 0 ? -1 : 1, cfg,
      });
      if (res.branch !== 'parked') {
        body.wakeUp();
        body.setLinvel({ x: res.vx, y: Math.max(0.4, res.vy), z: res.vz }, true);
        counts.pops[res.branch] += 1;
        push({
          type: 'ballPop', branch: res.branch, speed: res.speed, side: res.side,
          popSpeed: res.popSpeed, vx: res.vx, vy: res.vy, vz: res.vz, simTime: r3(simTime),
        });
        if (opts.onPop) opts.onPop(t.x, t.y, t.z, res);
      }
      return res;
    }
    if (prop === bell) {
      const body = bodyOf(bell);
      if (!body) return null;
      const t = body.translation();
      const q = part.prev || { x: 0, y: 0, z: 0 };
      const pv = prop.prev || { x: 0, y: 0, z: 0 };
      let vx = num(q.x) - num(pv.x);
      let vy = num(q.y) - num(pv.y);
      let vz = num(q.z) - num(pv.z);
      const speedH = Math.hypot(vx, vz);
      // the closing speed is measured along the line from the part to the bell
      const pt = part.body && part.body.translation ? part.body.translation() : t;
      let nx = t.x - pt.x;
      let ny = t.y - pt.y;
      let nz = t.z - pt.z;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const closing = Math.max(0, vx * nx + vy * ny + vz * nz);
      const side = speedH > 1e-6 ? clamp(1 - Math.abs((vx * nx + vz * nz) / speedH), 0, 1) : 0;
      const res = classifyBellStrike({ speed, normal: closing, side, cfg });
      if (res.kind === 'none') return res;
      const ul = speedH || 1;
      kickBell(vx / ul, vz / ul, res.swing, res.swing * 0.3);
      bellSfx(res, 'flyer', t, simTime);
      return res;
    }
    if (prop === tube) {
      counts.tubeContacts += 1;
      push({ type: 'tubeContact', by: 'flyer', speed: r3(speed), simTime: r3(simTime) });
      if (opts.onTube) opts.onTube(prop);
      return { branch: 'tube' };
    }
    return null;
  }

  /** A real prop-to-prop contact, handed over by drainCollisions. */
  function onPropContact(a, b, simTime) {
    if (!a || !b || a === b) return null;
    const pair = (x, y) => (a === x && b === y) || (a === y && b === x);
    if (ball && bell && pair(ball, bell)) {
      const bb = bodyOf(ball);
      const lb = bodyOf(bell);
      if (!bb || !lb) return null;
      const at = bb.translation();
      const bt = lb.translation();
      const av = ball.prev || { x: 0, y: 0, z: 0 };
      const bv = bell.prev || { x: 0, y: 0, z: 0 };
      const rvx = av.x - bv.x;
      const rvy = av.y - bv.y;
      const rvz = av.z - bv.z;
      const speed = Math.hypot(rvx, rvy, rvz);
      if (speed < cfg.bellTinkNormal) return null;
      let nx = bt.x - at.x;
      let ny = bt.y - at.y;
      let nz = bt.z - at.z;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const closing = Math.max(0, rvx * nx + rvy * ny + rvz * nz);
      const hl = Math.hypot(rvx, rvz);
      const side = hl > 1e-6 ? clamp(1 - Math.abs((rvx * nx + rvz * nz) / hl), 0, 1) : 0;
      const res = classifyBellStrike({ speed, normal: closing, side, cfg });
      if (res.kind === 'none') return res;
      const ux = hl > 1e-6 ? rvx / hl : 0;
      const uz = hl > 1e-6 ? rvz / hl : 1;
      lastBellHitSpeed = res.speed;
      kickBell(ux, uz, res.swing, 0);
      bellSfx(res, 'ball', bt, simTime);
      return res;
    }
    if (ball && sign && pair(ball, sign)) {
      const av = ball.prev || { x: 0, y: 0, z: 0 };
      const speed = Math.hypot(av.x, av.y, av.z);
      if (speed >= cfg.signMinSpeed && simTime - lastSignHit > 0.25) {
        lastSignHit = simTime;
        counts.signHits += 1;
        push({ type: 'signHit', by: 'ball', speed: r3(speed), simTime: r3(simTime) });
      }
      return { speed: r3(speed) };
    }
    return null;
  }

  let lastBellHitSpeed = 0;

  /** Called once per frame (and once per physics step in the fast-forward). */
  function update(dt, simTime) {
    if (!(dt > 0)) return;
    if (bell) {
      const body = bodyOf(bell);
      if (body && body.isDynamic && body.isDynamic()) {
        const t = body.translation();
        const v = body.linvel();
        const a = springAccel({ pos: t, vel: v, home: bellHome, k: cfg.springK, c: cfg.springC });
        const m = body.mass ? body.mass() : 1;
        // the spring plus the weight of the bell: gravity pulls it down, this cancels it
        body.applyImpulse({
          x: m * a.x * dt,
          y: m * (a.y + gravity) * dt,
          z: m * a.z * dt,
        }, true);
        const dx = t.x - bellHome.x;
        const dy = t.y - bellHome.y;
        const dz = t.z - bellHome.z;
        const off = Math.hypot(dx, dy, dz);
        if (off > cfg.bellMaxOffset) {
          const k = cfg.bellMaxOffset / off;
          body.setTranslation({ x: bellHome.x + dx * k, y: bellHome.y + dy * k, z: bellHome.z + dz * k }, true);
        }
        const lv = body.linvel();
        const sp = Math.hypot(lv.x, lv.y, lv.z);
        if (sp > cfg.bellMaxSpeed) {
          const k = cfg.bellMaxSpeed / sp;
          body.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
        }
      }
      if (tether) {
        const body2 = bodyOf(bell);
        const bt = body2.translation();
        const top = new THREE.Vector3(bt.x, bt.y + 0.3, bt.z);
        const anchor = new THREE.Vector3(bellAnchor.x, bellAnchor.y, bellAnchor.z);
        const dir = top.clone().sub(anchor);
        const len = Math.max(0.05, dir.length());
        tether.position.copy(anchor).addScaledVector(dir, 0.5);
        tether.scale.set(0.028, len, 0.028);
        tether.quaternion.setFromUnitVectors(UP, dir.normalize());
      }
    }
    if (sign && sign.broken && !signKnocked) {
      signKnocked = true;
      const at = sign.body ? sign.body.translation() : null;
      push({ type: 'signKnocked', by: 'ball', simTime: r3(simTime), x: at ? r2(at.x) : null, z: at ? r2(at.z) : null });
      if (opts.onSignKnocked) opts.onSignKnocked(at);
    }
  }

  /** Camera guidance while the flyer floats in the landing pool. */
  function cameraHint(pelvis) {
    if (!landingWater(pelvis, cfg)) { lastHint = null; return null; }
    const options = [];
    if (tube) {
      const t = tube.body.translation();
      options.push({ kind: 'tube', x: t.x, y: Math.max(cfg.pool.surface + 0.35, t.y + 0.35), z: t.z });
    }
    if (ball) {
      const t = ball.body.translation();
      options.push({ kind: 'ball', x: t.x, y: t.y + 0.45, z: t.z });
    }
    if (bell) {
      const t = bell.body.translation();
      options.push({ kind: 'bell', x: t.x, y: t.y, z: t.z });
    }
    options.push({
      kind: 'exit',
      x: (cfg.steps.x0 + cfg.steps.x1) / 2,
      y: cfg.pool.surface + 0.45,
      z: (cfg.steps.z0 + cfg.steps.z1) / 2,
    });
    let best = null;
    let bd = cfg.camFocusRange;
    for (const o of options) {
      const d = Math.hypot(o.x - pelvis.x, o.z - pelvis.z);
      if (d < bd) { bd = d; best = o; }
    }
    lastHint = {
      inPool: true,
      minY: r3(cfg.pool.surface + cfg.camMinAboveSurface),
      focus: best,
      focusDistance: best ? r2(bd) : null,
    };
    return lastHint;
  }

  function reset() {
    signKnocked = false;
    lastBellSfx = -99;
    lastSignHit = -99;
    lastBellHitSpeed = 0;
    counts.pops.solid = 0;
    counts.pops.graze = 0;
    counts.pops.parked = 0;
    counts.rings = 0;
    counts.tinks = 0;
    counts.tubeContacts = 0;
    counts.signHits = 0;
    events.length = 0;
  }

  function debug() {
    const pos = (p) => {
      if (!p || !p.body) return null;
      const t = p.body.translation();
      const v = p.body.linvel();
      return { x: r2(t.x), y: r2(t.y), z: r2(t.z), speed: r2(Math.hypot(v.x, v.y, v.z)), sleep: p.body.isSleeping ? p.body.isSleeping() : null };
    };
    return {
      active: true,
      pool: cfg.poolId,
      pops: { ...counts.pops },
      rings: counts.rings,
      tinks: counts.tinks,
      tubeContacts: counts.tubeContacts,
      signHits: counts.signHits,
      signKnocked,
      lastBellHitSpeed: r2(lastBellHitSpeed),
      ball: pos(ball),
      bell: pos(bell),
      tube: pos(tube),
      sign: sign ? { broken: !!sign.broken, x: r2(sign.home.pos.x), z: r2(sign.home.pos.z) } : null,
      has: { ball: !!ball, bell: !!bell, tube: !!tube, sign: !!sign },
      camera: lastHint,
      events: events.slice(-30),
    };
  }

  return { active: true, onHit, onPropContact, update, reset, cameraHint, debug };
}

