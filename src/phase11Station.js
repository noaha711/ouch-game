// Phase 11 — Theme Park: the last seat at the Big Coaster station.
//
// A self-contained, reversible prototype for ordinary Theme Park free play
// (`IS_THEME && !CHALLENGE && !IS_DAILY`). `main.js` never builds it for the
// other maps, Daily Launch or the Challenge Arena. It works beside the station
// the slingshot can reach most easily: the BIG COASTER station is about 22.8 m
// from the sling; the LOOP COASTER station is about 151 m away.
//
// What it does:
//   * Five bulbs on the station canopy follow the live coaster clock: lit while
//     the train waits, going out one by one during the five-second dwell, with
//     one small bell a beat before departure. While the train is away the bulbs
//     chase along the strip so timing reads as motion as well as light.
//   * The sprung carnival luggage scale at the platform edge reacts to a real
//     hit: it compresses, its dial spins, an oversized needle wobbles, its bell
//     rings once, and the flyer leaves on a low rebound toward the nearer
//     fairground props at an angle set by the hit. A resting flyer settles and
//     nothing repeats until the flyer has left and come back.
//
// The module never writes Ouch or the score. A seat landing still goes through
// `checkRideSeats` and the existing coaster award; a scale hit still goes
// through `registerHit`, and this module only adds the springy answer and the
// sound. It holds no attachment: the seat is the existing open car cavity and
// the existing velocity assist, so ejection, manual exit, retry and map change
// simply clear the same ownership as before.
//
// Pure helpers are exported so `test/phase11-coaster.mjs` can check every rule
// without a renderer.

import * as THREE from 'three';

export const LAST_SEAT = Object.freeze({
  rideId: 'ring',
  rideName: 'BIG COASTER',
  hold: 5,                    // the existing station stop, in seconds
  bulbs: 5,
  bulbOutAt: [1.0, 1.85, 2.70, 3.55, 4.40], // dwell seconds when bulbs 0..4 go out
  bellAt: 4.40,               // one small bell, 0.6 s before departure
  bulbLitColor: 0xfff3c4,
  bulbOutColor: 0x352917,
  bulbRunColor: 0xffd75e,
  scaleId: 'p11Scale',
  scaleMinSpeed: 2.4,         // closing speed (m/s) for a sufficient strike
  scaleMinNormalShare: 0.35,  // share of the contact facing the scale face
  scaleNudgeSpeed: 1.1,       // lighter contact only dips the pan (no bell/rebound)
  compressPerSpeed: 0.055,    // pan travel (m) per m/s of normal closing speed
  compressMax: 0.42,
  compressNudge: 0.045,
  compressGain: 7.5,          // m/s of pan speed per metre of requested travel
  springK: 52,                // 1/s^2: spring pulling the pan home
  springC: 7.8,               // 1/s: damping on the pan
  spinPerSpeed: 1.5,          // rad/s of dial spin per m/s of contact
  spinMax: 18,
  spinDecay: 1.9,             // 1/s: dial spin dies away
  needleK: 90,                // 1/s^2: needle wobble returns to zero
  needleC: 7.0,               // 1/s: damping on the needle
  needleMax: 1.35,            // rad the oversized needle may swing
  scaleLock: 1.5,             // s after a strike before the scale can answer again
  rearmDist: 1.4,             // m the rider must leave the scale before rearm
  reboundBase: 3.4,           // m/s horizontal toward the nearer props
  reboundPerSpeed: 0.34,
  reboundMinH: 3.0,
  reboundMaxH: 6.6,
  reboundMinV: 1.8,           // m/s upward: a low arc, not a second launch
  reboundMaxV: 3.1,
  reboundMaxAngle: (55 * Math.PI) / 180, // max deflection set by the hit
  targetTypes: ['bench', 'chair', 'table', 'ball', 'barrel', 'crate', 'parkSign', 'planter', 'bin', 'foodcart'],
  eventsMax: 80,
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const r3 = (v) => +num(v).toFixed(3);
const r4 = (v) => +num(v).toFixed(4);

/** Dwell seconds when each bulb goes out, scaled if the hold is ever changed. */
export function bulbOutTimes(cfg = LAST_SEAT, holdSec = cfg.hold) {
  const k = cfg.hold > 0 ? num(holdSec, cfg.hold) / cfg.hold : 1;
  return cfg.bulbOutAt.map((t) => t * k);
}

/**
 * The five canopy bulbs at one instant of the live ride phase.
 *   waiting  — nobody has arrived yet: all five steady and dim
 *   ready    — dwell just started: all five bright
 *   countdown— bulbs go out left to right, one every 0.85 s; the last lit bulb
 *              pulses in size and brightness so the count reads without colour
 *   lastcall — all five dark, one small bell is due
 *   running  — the train is away: one bright bulb moves along the strip with a
 *              half-lit one behind it
 */
export function dwellState({ hold = 0, running = false, initialWait = false, t = 0, holdSec = LAST_SEAT.hold, cfg = LAST_SEAT } = {}) {
  const n = cfg.bulbs;
  const lit = new Array(n).fill(false);
  const glow = new Array(n).fill(0);
  const time = num(t, 0);
  let name = 'waiting';
  if (running) {
    name = 'running';
    const step = Math.floor(time * 7) % n;
    for (let i = 0; i < n; i += 1) {
      const d = (i - step + n) % n;
      if (d === 0) { lit[i] = true; glow[i] = 1; }
      else if (d === 1) { lit[i] = true; glow[i] = 0.35; }
    }
  } else if (initialWait) {
    name = 'waiting';
    for (let i = 0; i < n; i += 1) { lit[i] = true; glow[i] = 0.7; }
  } else {
    const k = cfg.hold > 0 ? num(holdSec, cfg.hold) / cfg.hold : 1;
    const h = clamp(num(hold), 0, cfg.hold * k);
    const out = bulbOutTimes(cfg, holdSec);
    for (let i = 0; i < n; i += 1) {
      const tOut = out[Math.min(i, out.length - 1)];
      lit[i] = h < tOut;
      if (!lit[i]) { glow[i] = 0; continue; }
      // the bulb about to go out pulses, and only that one
      const lastLit = out.findIndex((x) => h < x) === i;
      glow[i] = lastLit ? 0.66 + 0.34 * Math.sin(time * 11) : 1;
    }
    const bellAt = cfg.bellAt * k;
    if (h >= bellAt) name = 'lastcall';
    else if (h < out[0]) name = 'ready';
    else name = 'countdown';
  }
  const litCount = lit.reduce((a, b) => a + (b ? 1 : 0), 0);
  return {
    phase: name,
    lit,
    glow,
    litCount,
    bellAt: num(cfg.bellAt) * (cfg.hold > 0 ? num(holdSec, cfg.hold) / cfg.hold : 1),
  };
}

/**
 * One real contact on the luggage scale. `speed` is the closing speed (m/s) and
 * `vx, vz` the horizontal direction the thing was moving when it hit. `face` is
 * the horizontal normal of the scale dial (it faces the sling approach).
 *
 * A square, hard contact is a strike: full compression, dial spin, bell and a
 * rebound. A light or glancing contact is only a nudge: the pan dips and the
 * needle moves, but nothing rings, nothing rebounds and nothing scores.
 */
export function classifyScaleStrike({ speed = 0, vx = 0, vz = 0, face = { x: 0, z: 1 }, cfg = LAST_SEAT } = {}) {
  const s = Math.max(0, num(speed));
  const fl = Math.hypot(num(face.x), num(face.z));
  const fx = fl > 1e-6 ? num(face.x) / fl : 0;
  const fz = fl > 1e-6 ? num(face.z) / fl : 1;
  let ux = num(vx);
  let uz = num(vz);
  const vl = Math.hypot(ux, uz);
  if (vl > 1e-6) { ux /= vl; uz /= vl; } else { ux = -fx; uz = -fz; }
  const normalShare = clamp(-(ux * fx + uz * fz), -1, 1); // 1 = head on into the face
  const side = clamp(ux * fz - uz * fx, -1, 1);
  const base = { speed: r3(s), normal: r3(Math.max(0, normalShare)), side: r3(side) };
  if (s < cfg.scaleNudgeSpeed || normalShare < 0.05) {
    return { ...base, branch: 'parked', compression: 0, spin: 0, bell: false, angle: 0, hSpeed: 0, vSpeed: 0, rebound: false };
  }
  if (s < cfg.scaleMinSpeed || normalShare < cfg.scaleMinNormalShare) {
    return { ...base, branch: 'nudge', compression: r3(cfg.compressNudge), spin: 0, bell: false, angle: 0, hSpeed: 0, vSpeed: 0, rebound: false };
  }
  const normalSpeed = s * Math.max(0, normalShare);
  const compression = clamp(cfg.compressPerSpeed * normalSpeed, 0.12, cfg.compressMax);
  const spin = clamp(cfg.spinPerSpeed * s, 2.0, cfg.spinMax);
  const hSpeed = clamp(cfg.reboundBase + s * cfg.reboundPerSpeed, cfg.reboundMinH, cfg.reboundMaxH);
  const vSpeed = clamp(cfg.reboundMinV + normalSpeed * 0.14, cfg.reboundMinV, cfg.reboundMaxV);
  const angle = clamp(side, -1, 1) * cfg.reboundMaxAngle;
  return {
    ...base,
    branch: 'strike',
    normalSpeed: r3(normalSpeed),
    compression: r3(compression),
    spin: r3(spin),
    bell: true,
    angle: r3(angle),
    hSpeed: r3(hSpeed),
    vSpeed: r3(vSpeed),
    rebound: true,
  };
}

/** The nearest loose fairground prop to a point, from the real prop list. */
export function nearestTarget(from, targets, cfg = LAST_SEAT) {
  if (!Array.isArray(targets) || !from) return null;
  let best = null;
  for (const t of targets) {
    if (!t) continue;
    const tx = num(t.x, NaN);
    const tz = num(t.z, NaN);
    if (!Number.isFinite(tx) || !Number.isFinite(tz)) continue;
    if (t.type && cfg.targetTypes && !cfg.targetTypes.includes(t.type)) continue;
    const dx = tx - num(from.x);
    const dz = tz - num(from.z);
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) continue;
    if (!best || dist < best.dist) {
      best = { id: t.id || null, type: t.type || null, x: tx, z: tz, dx, dz, dist, ux: dx / dist, uz: dz / dist };
    }
  }
  return best;
}

/** A low rebound from the scale toward the nearer props, turned by `angle`. */
export function reboundVector({ from = { x: 0, z: 0 }, target = null, angle = 0, hSpeed = LAST_SEAT.reboundBase, vSpeed = LAST_SEAT.reboundMinV } = {}) {
  let ux = 1;
  let uz = 0;
  if (target) {
    const dx = num(target.x) - num(from.x);
    const dz = num(target.z) - num(from.z);
    const l = Math.hypot(dx, dz);
    if (l > 1e-6) { ux = dx / l; uz = dz / l; }
  }
  const a = num(angle);
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const rx = ux * ca - uz * sa;
  const rz = ux * sa + uz * ca;
  return {
    vx: r3(rx * hSpeed),
    vy: r3(vSpeed),
    vz: r3(rz * hSpeed),
    ux: r3(rx),
    uz: r3(rz),
    hSpeed: r3(hSpeed),
    vSpeed: r3(vSpeed),
    angle: r3(a),
    target: target ? { id: target.id || null, type: target.type || null, x: r3(target.x), z: r3(target.z) } : null,
  };
}

const EMPTY_SPRING = Object.freeze({ compression: 0, compVel: 0, spin: 0, spinVel: 0, needle: 0, needleVel: 0 });

/** One damped step of the pan spring, the dial spin and the needle wobble. */
export function springStep(state, dt, cfg = LAST_SEAT) {
  const step = clamp(num(dt), 0, 0.05);
  if (!(step > 0)) return state || { ...EMPTY_SPRING };
  const st = state || EMPTY_SPRING;
  let c = Math.max(0, num(st.compression));
  let cv = num(st.compVel);
  let spin = num(st.spin);
  let spinVel = num(st.spinVel);
  let needle = num(st.needle);
  let needleVel = num(st.needleVel);
  const ca = -cfg.springK * c - cfg.springC * cv;
  cv += ca * step;
  c += cv * step;
  if (c < 0) { c = 0; cv = cv < 0 ? 0 : cv; }
  if (c > cfg.compressMax) { c = cfg.compressMax; cv = Math.min(0, cv); }
  // dial spin: free rotation that slows down
  spinVel *= Math.exp(-cfg.spinDecay * step);
  spin += spinVel * step;
  if (Math.abs(spinVel) < 0.01) spinVel = 0;
  const na = -cfg.needleK * needle - cfg.needleC * needleVel;
  needleVel += na * step;
  needle += needleVel * step;
  if (needle > cfg.needleMax) { needle = cfg.needleMax; needleVel = Math.min(0, needleVel); }
  if (needle < -cfg.needleMax) { needle = -cfg.needleMax; needleVel = Math.max(0, needleVel); }
  if (Math.abs(needle) < 0.0008 && Math.abs(needleVel) < 0.002) { needle = 0; needleVel = 0; }
  if (c < 0.0008 && Math.abs(cv) < 0.004) { c = 0; cv = 0; }
  return {
    compression: r4(c),
    compVel: r4(cv),
    spin: r4(spin),
    spinVel: r4(spinVel),
    needle: r4(needle),
    needleVel: r4(needleVel),
  };
}

/**
 * The live runtime. Inert outside ordinary Theme Park free play.
 */
export function createLastSeat(opts = {}) {
  const cfg = { ...LAST_SEAT, ...(opts.cfg || {}) };
  const active = opts.active === true;
  const ride = opts.ride || null;
  const scene = opts.scene || null;
  const props = Array.isArray(opts.props) ? opts.props : [];
  const meshes = opts.meshes && typeof opts.meshes.get === 'function' ? opts.meshes : null;
  const events = [];
  const bulbs = [];
  let parts = null;
  let basePanY = 0;
  let baseNeedle = 0;
  let baseBell = 0;
  let scaleProp = null;
  let tmpColor = null;

  const state = {
    phase: null,
    prevHold: 0,
    bellCount: 0,
    bellAt: -99,
    scale: { ...EMPTY_SPRING },
    strikes: 0,
    nudges: 0,
    armed: true,
    lockUntil: -99,
    lastStrike: null,
    lastRebound: null,
    occupant: null,
    seatTaken: 0,
    seatLeft: 0,
    lastSeat: null,
  };

  if (active) {
    if (scene && typeof scene.getObjectByName === 'function') {
      for (let i = 0; i < cfg.bulbs; i += 1) bulbs.push(scene.getObjectByName(`p11Bulb${i}`) || null);
    }
    scaleProp = props.find((p) => p && p.id === cfg.scaleId) || null;
    if (scaleProp && !scaleProp.prev) scaleProp.prev = { x: 0, y: 0, z: 0 };
    const mesh = meshes ? meshes.get(cfg.scaleId) : null;
    const visual = mesh && mesh.children && mesh.children.length ? mesh.children[0] : mesh;
    parts = (visual && visual.userData && visual.userData.p11) || null;
    if (parts) {
      if (parts.pan) basePanY = parts.pan.position.y;
      if (parts.needle) baseNeedle = parts.needle.rotation.z;
      if (parts.bell) baseBell = parts.bell.rotation.z;
    }
  }

  function pushEvent(ev) {
    events.push(ev);
    if (events.length > cfg.eventsMax) events.splice(0, events.length - cfg.eventsMax);
  }

  function riderState() {
    if (typeof opts.rider === 'function') {
      const r = opts.rider();
      if (r && r.pos) return r;
    }
    return null;
  }

  function collectTargets() {
    if (typeof opts.targets === 'function') return opts.targets() || [];
    const list = [];
    for (const p of props) {
      if (!p || p.id === cfg.scaleId || p.npc) continue;
      if (!cfg.targetTypes.includes(p.type)) continue;
      if (p.body && typeof p.body.translation === 'function') {
        const t = p.body.translation();
        list.push({ id: p.id, type: p.type, x: t.x, z: t.z });
      } else if (p.pos) {
        list.push({ id: p.id, type: p.type, x: p.pos.x, z: p.pos.z });
      }
    }
    return list;
  }

  function paintBulbs(dwell, time) {
    if (!bulbs.length) return;
    if (!tmpColor) tmpColor = new THREE.Color();
    for (let i = 0; i < bulbs.length; i += 1) {
      const b = bulbs[i];
      if (!b) continue;
      const lit = !!dwell.lit[i];
      const glow = clamp(num(dwell.glow[i]), 0, 1);
      if (b.material && b.material.color) {
        if (lit) {
          tmpColor.setHex(dwell.phase === 'running' ? cfg.bulbRunColor : cfg.bulbLitColor);
          tmpColor.multiplyScalar(0.28 + 0.72 * glow);
          b.material.color.copy(tmpColor);
        } else {
          b.material.color.setHex(cfg.bulbOutColor);
        }
      }
      // size carries the same signal as brightness, so timing reads without colour
      const s = lit ? 0.72 + 0.32 * glow : 0.58;
      b.scale.setScalar(s);
    }
  }

  function applyScaleVisuals() {
    if (!parts) return;
    const s = state.scale;
    if (parts.pan) parts.pan.position.y = basePanY - s.compression;
    if (parts.coil) parts.coil.scale.y = Math.max(0.2, 1 - s.compression / 0.62);
    if (parts.needle) parts.needle.rotation.z = baseNeedle + s.needle;
    if (parts.dial) parts.dial.rotation.z = s.spin;
    if (parts.bell) parts.bell.rotation.z = baseBell + clamp(s.needle, -1, 1) * 0.45;
  }

  function debugScale() {
    const s = state.scale;
    return {
      armed: state.armed,
      compression: r3(s.compression),
      compVel: r3(s.compVel),
      spin: r3(s.spin),
      spinVel: r3(s.spinVel),
      needle: r3(s.needle),
      needleVel: r3(s.needleVel),
      strikes: state.strikes,
      nudges: state.nudges,
    };
  }

  /** Follow the live ride clock, the scale spring and the seat state. */
  function update(dt, simTime = 0) {
    if (!active) return null;
    const step = clamp(num(dt), 0, 0.05);
    if (ride && typeof ride.phase === 'function') {
      const ph = ride.phase();
      const hold = ph.running ? 0 : Math.max(0, num(ph.hold));
      const dwell = dwellState({ hold, running: !!ph.running, initialWait: !!ph.initialWait, t: simTime, cfg });
      paintBulbs(dwell, simTime);
      if (!ph.running && !ph.initialWait && state.prevHold < dwell.bellAt && hold >= dwell.bellAt) {
        state.bellCount += 1;
        state.bellAt = simTime;
        pushEvent({ type: 'dwellBell', simTime: r3(simTime), hold: r3(hold) });
        if (typeof opts.onBell === 'function') opts.onBell('dwell', { hold, phase: ph });
      }
      state.prevHold = hold;
      state.phase = {
        running: !!ph.running,
        hold: r3(hold),
        t: r4(num(ph.t)),
        initialWait: !!ph.initialWait,
        dwell: {
          phase: dwell.phase,
          lit: dwell.lit.slice(),
          glow: dwell.glow.map((g) => r3(g)),
          litCount: dwell.litCount,
          bellAt: r3(dwell.bellAt),
        },
      };
    }
    state.scale = springStep(state.scale, step, cfg);
    applyScaleVisuals();

    if (ride && typeof ride.occupant === 'function') {
      const occ = ride.occupant('player');
      if (occ && !state.occupant) {
        state.occupant = { ride: occ.ride, car: occ.car, seat: occ.seat };
        state.seatTaken += 1;
        state.lastSeat = { ...state.occupant, at: r3(simTime) };
        pushEvent({ type: 'seatTaken', ...state.lastSeat });
        if (typeof opts.onSeat === 'function') opts.onSeat(state.lastSeat);
      } else if (!occ && state.occupant) {
        const was = state.occupant;
        state.occupant = null;
        state.seatLeft += 1;
        pushEvent({ type: 'seatLeft', ride: was.ride, car: was.car, seat: was.seat, simTime: r3(simTime) });
      }
    }

    // rearm only after the rider has really left the scale
    if (scaleProp && !state.armed) {
      const r = riderState();
      const p = scaleProp.body && typeof scaleProp.body.translation === 'function' ? scaleProp.body.translation() : null;
      if (r && p) {
        const d = Math.hypot(r.pos.x - p.x, r.pos.y - p.y, r.pos.z - p.z);
        if (d > cfg.rearmDist) state.armed = true;
      }
    }
    return state.phase;
  }

  /**
   * A real hit reported by `registerHit`. Only the rider's own parts can work
   * the scale. The rebound is delivered through `opts.onRebound`, so this
   * module never moves the flyer on its own.
   */
  function onHit(prop, part, speed = 0, simTime = 0) {
    if (!active || !prop || prop.id !== cfg.scaleId) return null;
    const riderParts = opts.riderParts;
    if (Array.isArray(riderParts) && part && !riderParts.includes(part)) return null;
    if (!state.armed) return { branch: 'locked' };
    if (simTime < state.lockUntil) return { branch: 'locked' };
    const s = Math.max(0, num(speed));
    if (s < cfg.scaleNudgeSpeed) return { branch: 'parked', speed: r3(s) };
    const r = riderState();
    const v = r && r.vel ? r.vel : (part && part.prev ? part.prev : { x: 0, y: 0, z: 0 });
    const face = prop.face || { x: 0, z: 1 };
    const res = classifyScaleStrike({ speed: s, vx: num(v.x), vz: num(v.z), face, cfg });
    if (res.branch === 'parked') return res;
    const at = prop.body && typeof prop.body.translation === 'function'
      ? prop.body.translation()
      : { x: r && r.pos ? r.pos.x : 0, y: 0, z: r && r.pos ? r.pos.z : 0 };
    if (res.branch === 'nudge') {
      state.scale = { ...state.scale, compVel: num(state.scale.compVel) + res.compression * cfg.compressGain };
      state.nudges += 1;
      pushEvent({ type: 'scaleNudge', speed: res.speed, normal: res.normal, side: res.side, simTime: r3(simTime) });
      return res;
    }
    // strike: compress, spin, ring, lock and rebound
    const sign = res.side >= 0 ? 1 : -1;
    state.scale = {
      ...state.scale,
      compVel: num(state.scale.compVel) + res.compression * cfg.compressGain,
      spinVel: num(state.scale.spinVel) + sign * res.spin,
      needleVel: num(state.scale.needleVel) + sign * res.spin * 0.55,
    };
    const target = nearestTarget(at, collectTargets(), cfg);
    const vec = reboundVector({
      from: at,
      target,
      angle: res.angle,
      hSpeed: res.hSpeed,
      vSpeed: res.vSpeed,
    });
    state.strikes += 1;
    state.armed = false;
    state.lockUntil = simTime + cfg.scaleLock;
    // hold the normal scoring cooldown down until the scale is rearmed
    prop.lastHit = simTime + cfg.scaleLock;
    state.lastStrike = {
      ...res,
      at: { x: r3(at.x), y: r3(at.y), z: r3(at.z) },
      target: target ? { id: target.id, type: target.type, x: r3(target.x), z: r3(target.z), dist: r3(target.dist) } : null,
      simTime: r3(simTime),
    };
    state.lastRebound = vec;
    pushEvent({
      type: 'scaleStrike', speed: res.speed, normal: res.normal, side: res.side,
      compression: res.compression, angle: res.angle, hSpeed: res.hSpeed, vSpeed: res.vSpeed,
      target: target ? target.id : null, simTime: r3(simTime),
    });
    if (typeof opts.onBell === 'function') opts.onBell('scale', res);
    if (typeof opts.onScaleHit === 'function') opts.onScaleHit(res, at);
    if (typeof opts.onRebound === 'function') opts.onRebound(vec, at, res);
    return { ...res, target: state.lastStrike.target, rebound: vec };
  }

  /** Clear the prototype's local state (called on retry/reset). */
  function reset() {
    if (!active) return;
    state.scale = { ...EMPTY_SPRING };
    state.prevHold = 0;
    state.bellCount = 0;
    state.bellAt = -99;
    state.strikes = 0;
    state.nudges = 0;
    state.armed = true;
    state.lockUntil = -99;
    state.lastStrike = null;
    state.lastRebound = null;
    state.occupant = null;
    state.seatTaken = 0;
    state.seatLeft = 0;
    state.lastSeat = null;
    events.length = 0;
    applyScaleVisuals();
    paintBulbs(dwellState({ initialWait: true, t: 0, cfg }), 0);
  }

  /** Drop the read-out of a seat; the ride itself owns no attachment to drop. */
  function release() {
    if (!active) return null;
    const was = state.occupant;
    if (was) {
      state.occupant = null;
      state.seatLeft += 1;
      pushEvent({ type: 'seatReleased', ride: was.ride, car: was.car, seat: was.seat });
    }
    return was;
  }

  function debug() {
    if (!active) return { active: false };
    return {
      active: true,
      ride: ride ? ride.name : null,
      phase: state.phase,
      bellCount: state.bellCount,
      scale: { ...debugScale(), propId: cfg.scaleId, hasVisual: !!parts, hasBulbs: bulbs.filter(Boolean).length },
      seat: { occupant: state.occupant, taken: state.seatTaken, left: state.seatLeft, last: state.lastSeat },
      lastStrike: state.lastStrike,
      lastRebound: state.lastRebound,
      events: events.slice(-20),
    };
  }

  return { active, update, onHit, reset, release, debug, cfg };
}
