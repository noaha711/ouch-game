// The Riptide: two water-coaster stations, wired together by one flume that
// crosses the park.
//
// Step (or tumble) into either mouth and the air system sucks the body in,
// carries it the length of the map inside a sealed duct and fires it out of the
// far vent with an upward, outward impulse. The travel is real movement: the
// body is held in the duct and released with a velocity, so the visible entry,
// the ride and the launch are all the same ragdoll that landed in the mouth.

const norm = (x, z) => {
  const l = Math.hypot(x, z) || 1;
  return { x: x / l, z: z / l };
};

/** The numbers the mechanic is built on, all in one place so it can be tuned. */
export const VENT_CONFIG = {
  shaft: 2.35, // half-width of the square stack: the duct passes inside it
  wall: 0.34,
  top: 11.0, // height of the stack's shoulder, where the duct leaves
  duct: 15.4, // height of the long run over the park
  tube: 1.55, // radius of the duct
  speed: 26, // m/s through the duct
  suckRange: 4.8, // how far in front of a mouth the suction reaches
  suckLat: 2.35, // and how wide it is across the mouth
  suckTime: 0.8,
  mouthY: 2.2,
  mouthW: 3.5,
  mouthH: 3.7,
  // The launch out of the far station. The numbers are set so each exit carries
  // a body about 27 m through the air and drops it in water: the west one into
  // the twin slides' pool, the east one into the lazy river. Every vent turns
  // its own launch (see `launch.yaw`), so the two ends of the ride go somewhere
  // different and the player picks one by picking which station to walk into.
  exit: { out: 11.0, up: 10.6, spin: 6.5 },
  push: 0.2, // seconds of barrel out of the mouth before the body is free to fly
  cooldown: 1.8,
};

export const VENTS = [
  {
    id: 'west',
    name: 'RIPTIDE WEST',
    sign: 'THE / RIPTIDE',
    warn: 'STEP IN — HOLD ON',
    x: -16,
    z: 40,
    dir: norm(0.92, -0.4),
    // turned 20 degrees off the mouth, which clears the twin slides' tower and
    // drops the body in their pool. A slightly higher launch than the default
    // keeps the arc clear of the tower deck and lands it in the water even
    // when the ragdoll tumbles end over end.
    launch: { yaw: 20, up: 11.6 },
    land: 'TWIN POOL',
    tint: 0x2fb8c9,
  },
  {
    id: 'east',
    name: 'RIPTIDE EAST',
    sign: 'THE / RIPTIDE',
    warn: 'STEP IN — BIG SPLASH',
    x: 127,
    z: 45,
    dir: norm(-0.93, -0.37),
    // straight down the mouth, which arcs over the deck and into the river
    launch: { yaw: 0 },
    land: 'LAZY RIVER',
    tint: 0xff7a55,
  },
];

export function ventById(id) {
  return VENTS.find((v) => v.id === id) || null;
}

/** The other end of the system, of course. */
export function ventOther(id) {
  const v = VENTS.find((o) => o.id !== id);
  return v ? v.id : null;
}

/**
 * Where a body is fired, and how hard. The mouth aims a launch; the vent's own
 * `launch.yaw` turns it (degrees, clockwise seen from above) at a feature it was
 * laid out for, and `out`/`up` come from the shared exit config so the two ends
 * stay in step and the whole thing can still be tuned in one place.
 */
export function ventLaunch(id) {
  const v = ventById(id);
  if (!v) return null;
  const m = ventMouth(id);
  const yaw = ((v.launch && v.launch.yaw) || 0) * (Math.PI / 180);
  const a = Math.atan2(m.dirX, m.dirZ) + yaw;
  const e = VENT_CONFIG.exit;
  return {
    x: m.x,
    y: m.y,
    z: m.z,
    dirX: Math.sin(a),
    dirZ: Math.cos(a),
    out: (v.launch && v.launch.out) || e.out,
    up: (v.launch && v.launch.up) || e.up,
    spin: (v.launch && v.launch.spin) || e.spin,
    yawDeg: ((v.launch && v.launch.yaw) || 0),
    land: v.land || null,
  };
}

/** Where the mouth is in the world, and which way it looks. */
export function ventMouth(id) {
  const v = ventById(id);
  if (!v) return null;
  const front = VENT_CONFIG.shaft + VENT_CONFIG.wall;
  return {
    x: v.x + v.dir.x * front,
    y: VENT_CONFIG.mouthY,
    z: v.z + v.dir.z * front,
    dirX: v.dir.x,
    dirZ: v.dir.z,
  };
}

// --------------------------------------------------------------- the duct
const lerp = (a, b, t) => a + (b - a) * t;
const cr = (p0, p1, p2, p3, t) => {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    z: 0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  };
};

/** The control points the duct is bent through: out of one stack, across the
 *  sky over the park, down into the other. */
function controlPoints() {
  const C = VENT_CONFIG;
  const a = ventMouth('west');
  const b = ventMouth('east');
  const A = ventById('west');
  const B = ventById('east');
  const u = norm(b.x - a.x, b.z - a.z);
  const out = (v, d) => ({ x: v.x + v.dir.x * d, z: v.z + v.dir.z * d });
  const axis = (v) => out(v, -(C.shaft + C.wall));
  const ax = axis(A);
  const bx = axis(B);
  const pts = [];
  // in at the west mouth, up the back of the stack
  pts.push({ x: a.x - a.dirX * 0.25, y: C.mouthY, z: a.z - a.dirZ * 0.25 });
  pts.push({ x: a.x - a.dirX * 1.5, y: C.mouthY + 0.35, z: a.z - a.dirZ * 1.5 });
  pts.push({ x: lerp(a.x - a.dirX * 1.5, ax.x, 0.55), y: 4.6, z: lerp(a.z - a.dirZ * 1.5, ax.z, 0.55) });
  pts.push({ x: ax.x, y: 7.6, z: ax.z });
  pts.push({ x: ax.x, y: C.top, z: ax.z });
  // out over the park
  pts.push({ x: ax.x + u.x * 4.5, y: C.duct - 1.2, z: ax.z + u.z * 4.5 });
  const runStart = { x: ax.x + u.x * 11, z: ax.z + u.z * 11 };
  const runEnd = { x: bx.x - u.x * 11, z: bx.z - u.z * 11 };
  pts.push({ x: runStart.x, y: C.duct, z: runStart.z });
  const RUNS = 5;
  for (let i = 1; i < RUNS; i += 1) {
    const t = i / RUNS;
    pts.push({ x: lerp(runStart.x, runEnd.x, t), y: C.duct, z: lerp(runStart.z, runEnd.z, t) });
  }
  pts.push({ x: runEnd.x, y: C.duct, z: runEnd.z });
  // and down into the east stack
  pts.push({ x: bx.x - u.x * 4.5, y: C.duct - 1.2, z: bx.z - u.z * 4.5 });
  pts.push({ x: bx.x, y: C.top, z: bx.z });
  pts.push({ x: bx.x, y: C.top - 2.0, z: bx.z });
  // down the inside of the stack and straight out through the mouth: the duct
  // must not double back behind the opening, or the body is carried into the
  // back wall instead of out of the barrel
  pts.push({ x: bx.x, y: 4.6, z: bx.z });
  pts.push({ x: b.x - b.dirX * 2.3, y: C.mouthY + 0.9, z: b.z - b.dirZ * 2.3 });
  pts.push({ x: b.x - b.dirX * 0.9, y: C.mouthY + 0.15, z: b.z - b.dirZ * 0.9 });
  pts.push({ x: b.x + b.dirX * 0.5, y: C.mouthY, z: b.z + b.dirZ * 0.5 });
  return pts;
}

let cachedPath = null;

/** The duct centreline, sampled evenly, with tangents and running length. */
export function ventPath() {
  if (cachedPath) return cachedPath;
  const ctrl = controlPoints();
  const ring = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]];
  const STEP = 0.45;
  const pts = [];
  for (let i = 1; i < ring.length - 2; i += 1) {
    const p0 = ring[i - 1];
    const p1 = ring[i];
    const p2 = ring[i + 1];
    const p3 = ring[i + 2];
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
    const n = Math.max(2, Math.ceil(len / STEP));
    for (let j = 0; j < n; j += 1) pts.push(cr(p0, p1, p2, p3, j / n));
  }
  pts.push(ctrl[ctrl.length - 1]);
  const s = [0];
  for (let i = 1; i < pts.length; i += 1) {
    s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
  }
  const tans = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / l, y: dy / l, z: dz / l };
  });
  cachedPath = { pts, tans, s, length: s[s.length - 1] };
  return cachedPath;
}

/** A point on the duct, with its tangent, from a distance along it. */
export function ventSample(distance) {
  const path = ventPath();
  const d = Math.max(0, Math.min(path.length, distance));
  let lo = 0;
  let hi = path.s.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (path.s[mid] <= d) lo = mid;
    else hi = mid;
  }
  const span = path.s[hi] - path.s[lo] || 1;
  const t = (d - path.s[lo]) / span;
  const p = path.pts[lo];
  const q = path.pts[hi];
  const tp = path.tans[lo];
  const tq = path.tans[hi];
  return {
    x: lerp(p.x, q.x, t),
    y: lerp(p.y, q.y, t),
    z: lerp(p.z, q.z, t),
    tx: lerp(tp.x, tq.x, t),
    ty: lerp(tp.y, tq.y, t),
    tz: lerp(tp.z, tq.z, t),
    i: lo,
  };
}

// ------------------------------------------------------------------- riding
/**
 * The vent ride. One call a frame while the body is live; it returns the moment
 * the body is taken and the moment it is fired out, so the game can make a
 * noise and shake the camera about it.
 */
export function createVentRide() {
  const state = {
    phase: 'idle', // idle -> suck -> tunnel -> push -> idle
    from: null,
    to: null,
    s: 0,
    t: 0,
    cool: 0,
    trip: 0,
    peak: 0,
    entry: 0, // how hard the body came in, 0..1: a fast entry is thrown further
    launch: null, // the aimed exit line, from ventLaunch()
    dir: 1, // +1 if this trip runs from the first vent to the second, -1 back
  };
  let fromVel = [];
  let offsets = [];

  const dynamicBodies = (ragdoll) => {
    const list = ragdoll.bodies instanceof Map ? [...ragdoll.bodies.values()] : ragdoll.parts || [];
    return list
      .map((part) => part.body || part)
      .filter((b) => b && b.isDynamic && b.isDynamic());
  };

  function reset() {
    state.phase = 'idle';
    state.from = null;
    state.to = null;
    state.s = 0;
    state.t = 0;
    state.trip = 0;
    state.peak = 0;
    state.entry = 0;
    state.launch = null;
    state.cool = 0;
    state.dir = 1;
    offsets = [];
    fromVel = [];
  }

  function grab(id, bodies, now, vin) {
    const m = ventMouth(id);
    const path = ventPath();
    const head = path.pts[0];
    const tail = path.pts[path.pts.length - 1];
    // the duct is one tube sampled one way, so a trip from the far station runs
    // it backwards instead of being dropped at the other end and carried back
    state.dir = Math.hypot(head.x - m.x, head.z - m.z) <= Math.hypot(tail.x - m.x, tail.z - m.z) ? 1 : -1;
    state.phase = 'suck';
    state.from = id;
    state.to = ventOther(id);
    state.s = state.dir > 0 ? 0 : path.length;
    state.t = 0;
    state.trip = 0;
    state.peak = 0;
    // momentum in is kept in spirit: how hard the body arrived decides how hard
    // it is fired out of the far end, so a body hurled in at 20 m/s beats one
    // that crawled in
    state.entry = vin ? Math.max(0, Math.min(1, Math.hypot(vin.x, vin.y, vin.z) / 22)) : 0;
    // each limb starts from wherever it is, and is clamped to the duct's bore
    const start = ventSample(state.s);
    const R = VENT_CONFIG.tube * 0.62;
    offsets = bodies.map((b) => {
      const t = b.translation();
      const dx = t.x - start.x;
      const dy = t.y - start.y;
      const dz = t.z - start.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      const k = Math.min(1, R / l);
      return { x: dx * k, y: dy * k, z: dz * k };
    });
    return { enter: { id, to: state.to, at: { x: m.x, y: m.y, z: m.z }, dirX: m.dirX, dirZ: m.dirZ, name: ventById(id).name }, time: now };
  }

  function ride(dt, ragdoll, now) {
    if (!ragdoll || !ragdoll.pelvisPos) return null;
    const C = VENT_CONFIG;
    const bodies = dynamicBodies(ragdoll);
    if (!bodies.length) return null;
    const p = ragdoll.pelvisPos();

    if (state.phase === 'idle') {
      if (now < state.cool) return null;
      for (const v of VENTS) {
        const m = ventMouth(v.id);
        const dx = p.x - m.x;
        const dz = p.z - m.z;
        const along = dx * m.dirX + dz * m.dirZ; // out in front of the mouth
        if (along < -0.2 || along > C.suckRange) continue;
        const lat = Math.hypot(dx - m.dirX * along, dz - m.dirZ * along);
        if (lat > C.suckLat) continue;
        const dy = p.y - m.y;
        if (dy < -2.0 || dy > 2.4) continue;
        const v0 = ragdoll.pelvisLinvel ? ragdoll.pelvisLinvel() : null;
        return grab(v.id, bodies, now, v0);
      }
      return null;
    }

    if (state.phase === 'suck') {
      state.t += dt;
      state.trip += dt;
      const m = ventMouth(state.from);
      const k = 1 - Math.exp(-dt * 14);
      // the air drags everything through the mouth plane and into the stack
      const tx = m.x - m.dirX * 1.6;
      const tz = m.z - m.dirZ * 1.6;
      const ty = m.y;
      for (const b of bodies) {
        const t = b.translation();
        const v = b.linvel();
        b.setLinvel(
          {
            x: v.x + ((tx - t.x) * 9 - v.x) * k,
            y: v.y + ((ty - t.y) * 9 - v.y) * k,
            z: v.z + ((tz - t.z) * 9 - v.z) * k,
          },
          true,
        );
        const av = b.angvel();
        b.setAngvel({ x: av.x * 0.9, y: av.y + 2.5 * dt, z: av.z * 0.9 }, true);
      }
      const started = Math.hypot(p.x - tx, p.z - tz) < 1.1 && Math.abs(p.y - ty) < 1.6;
      if (started || state.t >= C.suckTime) {
        state.phase = 'tunnel';
        state.s = state.dir > 0 ? 0 : ventPath().length;
        state.t = 0;
        return { ride: { from: state.from, to: state.to } };
      }
      return null;
    }

    if (state.phase === 'push') {
      state.t += dt;
      const L = state.launch;
      const k = Math.min(1, state.t / C.push);
      const ease = k * k * (3 - 2 * k);
      // The mouth is a barrel, not a teleport: every limb keeps the momentum the
      // duct gave it and is eased onto the station's launch line, so the body
      // comes out of the rock already turning into its arc.
      const px = -L.dirZ;
      const pz = L.dirX;
      for (let i = 0; i < bodies.length; i += 1) {
        const b = bodies[i];
        const v = fromVel[i] || { x: 0, y: 0, z: 0 };
        const spread = (i % 3) - 1;
        const lift = (i % 4) * 0.28;
        b.setLinvel(
          {
            x: v.x + (L.dirX * L.out + px * spread * 0.6 - v.x) * ease,
            y: v.y + (L.up + lift - v.y) * ease,
            z: v.z + (L.dirZ * L.out + pz * spread * 0.6 - v.z) * ease,
          },
          true,
        );
        b.setAngvel({ x: 1.1, y: 1.5, z: 0.7 }, true);
      }
      if (state.t < C.push) return null;

      // free flight, along the line the station was aimed down
      const outSpeed = L.out * (1 + 0.25 * state.entry);
      const upSpeed = L.up * (1 + 0.15 * state.entry);
      for (let i = 0; i < bodies.length; i += 1) {
        const b = bodies[i];
        const spread = (i % 3) - 1;
        const lift = (i % 4) * 0.35;
        b.setLinvel(
          {
            x: L.dirX * outSpeed + px * spread * 0.9 + (Math.random() - 0.5) * 0.5,
            y: upSpeed + lift + (Math.random() - 0.5) * 0.4,
            z: L.dirZ * outSpeed + pz * spread * 0.9 + (Math.random() - 0.5) * 0.5,
          },
          true,
        );
        b.setAngvel(
          { x: (Math.random() - 0.5) * L.spin, y: (Math.random() - 0.5) * L.spin, z: (Math.random() - 0.5) * L.spin },
          true,
        );
      }
      const from = state.from;
      const to = state.to;
      const at = { x: L.x, y: L.y, z: L.z };
      const travelled = state.trip;
      const peak = state.peak;
      state.phase = 'idle';
      state.cool = now + C.cooldown;
      state.from = null;
      state.to = null;
      state.s = 0;
      state.t = 0;
      state.launch = null;
      offsets = [];
      fromVel = [];
      return {
        launch: {
          from,
          to,
          at,
          dirX: L.dirX,
          dirZ: L.dirZ,
          yawDeg: L.yawDeg,
          land: L.land,
          speed: peak,
          time: travelled,
          name: ventById(to).name,
        },
      };
    }

    // in the duct: the body is carried along the centreline, tumbling. The last
    // stretch is a brake: the barrel slows everything before it turns the body
    // down into the mouth, which is what lets the exit hand over smoothly at a
    // speed the launch can actually carry on from.
    const remaining = state.dir > 0 ? ventPath().length - state.s : state.s;
    const brake = Math.min(1, Math.max(0, remaining - 3) / 26);
    const speed = C.speed * (1 + 0.22 * state.entry) * (0.15 + 0.85 * brake);
    state.s += speed * dt * state.dir;
    state.trip += dt;
    state.peak = Math.max(state.peak, speed);
    const smp = ventSample(state.s);
    // a little tumble so the limbs are not rigid on the way through
    const spin = now * 3.1;
    for (let i = 0; i < bodies.length; i += 1) {
      const b = bodies[i];
      const off = offsets[i] || { x: 0, y: 0, z: 0 };
      const ca = Math.cos(spin + i);
      const sa = Math.sin(spin + i);
      const ox = off.x * ca - off.y * sa;
      const oy = off.x * sa + off.y * ca;
      const t = b.translation();
      const tx = smp.x + ox * 0.8;
      const ty = smp.y + oy * 0.8;
      const tz = smp.z + off.z * 0.8;
      b.setLinvel(
        {
          x: smp.tx * speed * state.dir + (tx - t.x) * 16,
          y: smp.ty * speed * state.dir + (ty - t.y) * 16,
          z: smp.tz * speed * state.dir + (tz - t.z) * 16,
        },
        true,
      );
      b.setAngvel({ x: 1.6, y: 2.4, z: 0.9 }, true);
    }

    if (state.dir > 0 ? state.s < ventPath().length - 0.6 : state.s > 0.6) return null;

    // out of the far mouth: keep what the duct gave the body, then turn it onto
    // the station's launch line over the next fifth of a second
    state.phase = 'push';
    state.t = 0;
    state.launch = ventLaunch(state.to);
    fromVel = bodies.map((b) => {
      const v = b.linvel();
      return { x: v.x, y: v.y, z: v.z };
    });
    return null;
  }

  return {
    ride,
    reset,
    state: () => ({
      phase: state.phase,
      from: state.from,
      to: state.to,
      s: state.s,
      length: ventPath().length,
      speed: VENT_CONFIG.speed,
      cool: state.cool,
      dir: state.dir,
    }),
  };
}

/** Where the duct runs over the park: used to place its supports. */
export function ventSupportSpots() {
  const path = ventPath();
  const spots = [];
  const every = 15;
  for (let d = every; d < path.length - every; d += every) {
    const p = ventSample(d);
    if (p.y < VENT_CONFIG.top + 1.5) continue;
    spots.push({ x: p.x, z: p.z, y: p.y });
  }
  return spots;
}
