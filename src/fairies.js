// The theme park's fairies.
//
// A handful of small winged creatures loop the park on fixed flight lanes: round
// the fountain, across the wheel, past the castle gate, over the teacups and the
// carousel. Each one owns a closed spline through its lane, so the paths are
// deliberate and always in the same part of the park, and each one adds its own
// wander, speed and height on top, so no two passes are the same.
//
// They are drawn, not simulated: no rigid bodies, no colliders, no gravity while
// they fly. A hit is a single swept-sphere test against the flyer's body parts,
// which is why a whole flock costs nothing until something actually connects.
//
// Every fairy is original: a gown, a head, two pairs of wings and a soft glow,
// built from primitives in one merged mesh and two pivoted wing meshes.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

/** The hub of the park, and the fence line every fairy stays inside. */
const HUB = { x: 80, z: 0 };
const FENCE_R = 114;

/** Six costumes. Each is a colour story of its own, so a fairy reads as an
 *  individual even at a glance: rose, sky, honey, lilac, mint, coral. */
const PALETTES = [
  { gown: 0xffb0e2, wing: 0xff7fd0, hair: 0x7a3f78, glow: 0xff8ad8 },
  { gown: 0xa8ecff, wing: 0x74d8ff, hair: 0x27476b, glow: 0x7fd8ff },
  { gown: 0xffe6a6, wing: 0xffcf6a, hair: 0x7a531f, glow: 0xffc94a },
  { gown: 0xd5c8ff, wing: 0xb49cff, hair: 0x4a2f7a, glow: 0xa487ff },
  { gown: 0xaef5cd, wing: 0x7ce8ad, hair: 0x1f5a44, glow: 0x5fe0a0 },
  { gown: 0xffc6b0, wing: 0xff9d7d, hair: 0x7a3324, glow: 0xff8f66 },
];

/**
 * The flight lanes. Each is a closed loop round a landmark, at a height the park
 * can be flown through: low enough to reach in a good arc, high enough to clear
 * the roofs and the visitors' heads. `sqX` squashes the loop across the park's
 * main axis for the lanes in front of a wide building.
 */
const LANES = [
  // Phase 6: every lane now circles the landmark it is named for and clears
  // every static building by at least the fairy's own body radius. The old
  // table still had the fountain lane over the castle keep, the thrill lane
  // through the volcano roof and the castle lane through a midway stall.
  { id: 'fountain', x: 30, z: -34, r: 8.5, y: 6.0, rise: 1.1, speed: 4.6 },
  { id: 'wheel', x: 80, z: 84, r: 19, y: 14, rise: 5.0, speed: 6.4 },
  { id: 'castle', x: 54, z: 0, r: 7, y: 11, rise: 1.5, speed: 5.6 },
  { id: 'teacups', x: 60, z: -32, r: 10, y: 9.0, rise: 1.8, speed: 5.0 },
  { id: 'carousel', x: 80, z: 38, r: 10, y: 12, rise: 0.8, speed: 4.8 },
  { id: 'thrill', x: 100, z: -34, r: 10, y: 12, rise: 1.8, speed: 6.2 },
  { id: 'volcano', x: 130.5, z: 67.1, r: 15, y: 13, rise: 2.5, speed: 6.6 },
  { id: 'prize', x: 134, z: 22, r: 8, y: 6.2, rise: 1.6, speed: 4.6 },
  { id: 'manor', x: 66.7, z: -77.8, r: 13.5, y: 11, rise: 2.0, speed: 5.4 },
];

/** A soft round dot for the glow and the sparkle trail. One texture, shared. */
function glowTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const GLOW = glowTexture();

/** One colour, written into a geometry's own vertex colours. */
function tint(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** A cloned primitive, placed, coloured and made merge-ready. */
function part(geometry, color, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const geo = geometry.clone();
  geo.deleteAttribute('uv');
  geo.applyMatrix4(_m.compose(_p.set(pos[0], pos[1], pos[2]), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])), _s.set(scale[0], scale[1], scale[2])));
  const out = geo.toNonIndexed();
  if (out !== geo) geo.dispose();
  return tint(out, color);
}

/** A wing: a rounded blade that spreads along +X, in the plane of its pivot. */
function wingGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.02);
  shape.bezierCurveTo(0.18, 0.2, 0.46, 0.22, 0.62, 0.06);
  shape.bezierCurveTo(0.52, -0.06, 0.26, -0.16, 0.06, -0.1);
  shape.bezierCurveTo(0.02, -0.06, 0, -0.02, 0, 0.02);
  return new THREE.ShapeGeometry(shape, 8);
}

const WING_GEO = wingGeometry();
const SKIN = 0xffe3c8;
const EYE = 0x2a1d33;

/** The body, head and lower wings of one fairy, as a single merged geometry. */
const STATIC_CACHE = new Map();
function staticGeometry(palette) {
  const key = PALETTES.indexOf(palette);
  const cached = STATIC_CACHE.get(key);
  if (cached) return cached;

  const parts = [
    // the gown: a cone with its point at the shoulders
    part(new THREE.ConeGeometry(0.15, 0.36, 10), palette.gown, { pos: [0, 0.18, 0] }),
    // a brighter hem, so the silhouette catches the light
    part(new THREE.TorusGeometry(0.142, 0.018, 4, 12), palette.wing, { pos: [0, 0.012, 0], rot: [Math.PI / 2, 0, 0] }),
    // head, hair and the two eyes: the face that makes it a character
    part(new THREE.SphereGeometry(0.095, 10, 8), SKIN, { pos: [0, 0.43, 0] }),
    // a cap, not a helmet: the face below it has to stay open to the front
    part(new THREE.SphereGeometry(0.098, 10, 8, 0, TAU, 0, Math.PI * 0.5), palette.hair, { pos: [0, 0.437, -0.004], rot: [-0.2, 0, 0] }),
    part(new THREE.SphereGeometry(0.05, 8, 6), palette.hair, { pos: [0, 0.505, -0.05] }),
    // flat dots on the face: a dark sphere sunk into the head reads as a ring
    part(new THREE.CircleGeometry(0.02, 8), EYE, { pos: [0.033, 0.427, 0.0905] }),
    part(new THREE.CircleGeometry(0.02, 8), EYE, { pos: [-0.033, 0.427, 0.0905] }),
    // two little arms, held out as if it were gliding, so the silhouette is a
    // creature and not a cone
    part(new THREE.CylinderGeometry(0.014, 0.011, 0.12, 6), SKIN, { pos: [0.125, 0.28, 0.02], rot: [0, 0, -1] }),
    part(new THREE.CylinderGeometry(0.014, 0.011, 0.12, 6), SKIN, { pos: [-0.125, 0.28, 0.02], rot: [0, 0, 1] }),
    part(new THREE.SphereGeometry(0.02, 6, 4), SKIN, { pos: [0.178, 0.305, 0.02] }),
    part(new THREE.SphereGeometry(0.02, 6, 4), SKIN, { pos: [-0.178, 0.305, 0.02] }),
  ];

  // the lower pair: smaller blades, splayed down and back under the main wings
  for (const side of [-1, 1]) {
    parts.push(part(WING_GEO, palette.wing, {
      pos: [side * 0.035, 0.27, -0.01],
      rot: [0, 0, side * -0.75],
      scale: [side * 0.55, 0.55, 1],
    }));
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  STATIC_CACHE.set(key, merged);
  return merged;
}

// Each costume carries a little light of its own. A park at dusk is dark, and a
// fairy that only reflects the lamps reads as a grey moth; a warm emissive in the
// fairy's own colour keeps it a glowing thing without adding a single light.
const BODY_MATS = new Map();
function bodyMaterial(palette) {
  const key = PALETTES.indexOf(palette);
  let mat = BODY_MATS.get(key);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      emissive: palette.glow,
      emissiveIntensity: 0.26,
      side: THREE.DoubleSide,
    });
    BODY_MATS.set(key, mat);
  }
  return mat;
}

const WING_MATS = new Map();
function wingMaterial(palette) {
  const key = PALETTES.indexOf(palette);
  let mat = WING_MATS.get(key);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({
      color: palette.wing,
      emissive: palette.glow,
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    WING_MATS.set(key, mat);
  }
  return mat;
}

const GLOW_MATS = new Map();
function glowMaterial(palette) {
  const key = PALETTES.indexOf(palette);
  let mat = GLOW_MATS.get(key);
  if (!mat) {
    mat = new THREE.SpriteMaterial({
      map: GLOW,
      color: palette.glow,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.62,
    });
    GLOW_MATS.set(key, mat);
  }
  return mat;
}

/** mulberry32: the lane's shape is fixed by its seed, not by the clock. */
function seeded(seed) {
  let a = (seed * 1831565813) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A closed loop round a lane, with a little shape of its own. */
function laneCurve(lane, seed) {
  const rnd = seeded(Math.round(seed * 1000) + 17);
  const n = 8;
  const pts = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU;
    const r = lane.r * (0.88 + rnd() * 0.2);
    pts.push(new THREE.Vector3(
      lane.x + Math.cos(a) * r * (lane.sqX ?? 1),
      Math.max(3.4, lane.y + Math.sin(a * 2 + seed) * lane.rise * (0.72 + rnd() * 0.5)),
      lane.z + Math.sin(a) * r,
    ));
  }
  return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
}

/**
 * @param scene   the world's scene
 * @param count   how many fairies: nine fills the park without crowding it
 * @param points  the score value of one hit, set by the level's award table
 * @param lowPower  a phone: shorter sparkle trail, nothing else changes
 */
export function createFairies(scene, {
  count = 9,
  points = 1200,
  hitRadius = 1.15,
  lanes = LANES,
  lowPower = false,
} = {}) {
  const fairies = [];
  const prev = new Map();

  // ---- the shared sparkle trail: one Points cloud for the whole flock
  const TRAIL = lowPower ? 6 : 10;
  const trailPos = new Float32Array(count * TRAIL * 3);
  const trailCol = new Float32Array(count * TRAIL * 3);
  for (let i = 0; i < trailPos.length; i += 3) trailPos[i + 1] = -999;
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  const trail = new THREE.Points(
    trailGeo,
    new THREE.PointsMaterial({
      size: 0.26,
      map: GLOW,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  trail.frustumCulled = false;
  trail.renderOrder = 2;
  scene.add(trail);
  let trailDirty = false;

  for (let i = 0; i < count; i += 1) {
    const lane = lanes[i % lanes.length];
    const palette = PALETTES[i % PALETTES.length];
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    group.add(new THREE.Mesh(staticGeometry(palette), bodyMaterial(palette)));

    const wings = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.05, 0.3, -0.01);
      // swept back, not straight out: from the front a butterfly seen edge-on is
      // a line, and a fairy that vanishes when it flies at you is not a target
      pivot.rotation.y = side * 0.5;
      const wing = new THREE.Mesh(WING_GEO, wingMaterial(palette));
      wing.scale.x = side;
      pivot.add(wing);
      group.add(pivot);
      wings.push({ pivot, side });
    }

    const glow = new THREE.Sprite(glowMaterial(palette));
    glow.position.set(0, 0.28, 0);
    glow.scale.setScalar(1.7);
    glow.frustumCulled = false;
    group.add(glow);

    const baseScale = lowPower ? 1.6 : 1.8;
    group.scale.setScalar(baseScale);
    scene.add(group);

    const curve = laneCurve(lane, (i + 1) * 1.37);
    const len = Math.max(10, curve.getLength());
    const f = {
      idx: i,
      lane,
      palette,
      mesh: group,
      wings,
      glow,
      curve,
      len,
      u: Math.random(),
      speed: lane.speed * (0.9 + Math.random() * 0.22),
      yaw: 0,
      pitch: 0,
      roll: 0,
      prevYaw: 0,
      flap: Math.random() * TAU,
      flapRate: 6 + Math.random() * 3,
      glide: 0,
      glideIn: 2 + Math.random() * 4,
      bob: Math.random() * TAU,
      time: Math.random() * 20,
      state: 'fly',
      stun: 0,
      gone: 0,
      pop: 0,
      vel: { x: 0, y: 0, z: 0 },
      spin: 0,
      baseScale,
      lastHit: -99,
      points,
      color: palette.glow,
      trailAt: Math.random() * 0.04,
      trailCursor: 0,
    };
    curve.getPointAt(f.u, group.position);
    const ahead = curve.getPointAt((f.u + 0.012) % 1, new THREE.Vector3());
    f.yaw = Math.atan2(ahead.x - group.position.x, ahead.z - group.position.z);
    f.prevYaw = f.yaw;
    group.rotation.set(0, f.yaw, 0);
    fairies.push(f);
  }

  /** Write one sparkle at the fairy's tail, and let the old ones fade out. */
  function pushTrail(f) {
    const base = f.idx * TRAIL;
    for (let i = 0; i < TRAIL; i += 1) {
      const k = (base + i) * 3;
      trailCol[k] *= 0.8;
      trailCol[k + 1] *= 0.8;
      trailCol[k + 2] *= 0.8;
    }
    const o = (base + (f.trailCursor % TRAIL)) * 3;
    const p = f.mesh.position;
    trailPos[o] = p.x;
    trailPos[o + 1] = p.y;
    trailPos[o + 2] = p.z;
    const c = f.palette.glow;
    trailCol[o] = ((c >> 16) & 255) / 255;
    trailCol[o + 1] = ((c >> 8) & 255) / 255;
    trailCol[o + 2] = (c & 255) / 255;
    f.trailCursor = (f.trailCursor + 1) % TRAIL;
    trailDirty = true;
  }

  /** Wing beat, with a short glide every few seconds so they do not read as toys. */
  function beat(f, dt) {
    f.glideIn -= dt;
    if (f.glide > 0) f.glide -= dt;
    else if (f.glideIn <= 0) {
      f.glide = 0.7 + Math.random() * 0.9;
      f.glideIn = 2.5 + Math.random() * 4;
    }
    f.flap += dt * f.flapRate * (f.glide > 0 ? 0.3 : 1);
    const swing = f.glide > 0 ? 0.12 + Math.sin(f.time * 2) * 0.08 : Math.sin(f.flap) * 0.62;
    for (const w of f.wings) w.pivot.rotation.z = w.side * swing;
  }

  function update(dt) {
    if (!(dt > 0)) return;
    for (const f of fairies) {
      const p = f.mesh.position;

      if (f.state === 'gone') {
        f.gone -= dt;
        if (f.gone <= 0) {
          f.state = 'fly';
          f.u = (f.u + 0.06) % 1;
          f.curve.getPointAt(f.u, p);
          f.mesh.scale.setScalar(f.baseScale * 0.3);
          f.mesh.visible = true;
          f.mesh.rotation.set(0, f.yaw, 0);
          f.pop = 0.4;
          f.vel.x = 0;
          f.vel.y = 0;
          f.vel.z = 0;
          f.spin = 0;
          f.pitch = 0;
          f.roll = 0;
        }
        continue;
      }

      if (f.state === 'hit') {
        f.stun -= dt;
        f.vel.y -= 16 * dt;
        p.x += f.vel.x * dt;
        p.y += f.vel.y * dt;
        p.z += f.vel.z * dt;
        if (p.y < 0.4) {
          p.y = 0.4;
          f.vel.y = 0;
          f.vel.x *= 0.82;
          f.vel.z *= 0.82;
        }
        f.mesh.rotation.x += f.spin * dt;
        f.mesh.rotation.z += f.spin * 0.6 * dt;
        f.flap += dt * 22;
        const flail = Math.sin(f.flap) * 0.9;
        for (const w of f.wings) w.pivot.rotation.z = w.side * flail;
        // the last half second is a poof: it shrinks away and is gone
        const k = Math.max(0, Math.min(1, f.stun / 0.55));
        f.mesh.scale.setScalar(f.baseScale * (0.3 + 0.7 * k));
        if (f.stun <= 0) {
          f.state = 'gone';
          f.gone = 2.1 + Math.random() * 1.2;
          f.mesh.visible = false;
        }
        continue;
      }

      // ---- flying the lane
      f.u = (f.u + (f.speed * dt) / f.len) % 1;
      f.time += dt;
      f.curve.getPointAt(f.u, p);
      // a slow wander on top of the spline: no two laps fly the same line
      p.x += Math.sin(f.time * 0.9 + f.bob) * 0.55;
      p.y += Math.sin(f.time * 1.6 + f.bob * 1.7) * 0.32;
      p.z += Math.cos(f.time * 0.75 + f.bob) * 0.55;

      // heading from a point just ahead, with a bank into the turn
      const ahead = f.curve.getPointAt((f.u + 0.012) % 1, _p);
      const dx = ahead.x - p.x;
      const dy = ahead.y - p.y;
      const dz = ahead.z - p.z;
      const flat = Math.hypot(dx, dz) || 0.001;
      const targetYaw = Math.atan2(dx, dz);
      let d = targetYaw - f.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      f.yaw += d * Math.min(1, dt * 5.5);
      const turn = Math.atan2(Math.sin(targetYaw - f.prevYaw), Math.cos(targetYaw - f.prevYaw)) / Math.max(dt, 1e-3);
      f.prevYaw = targetYaw;
      const targetPitch = -Math.atan2(dy, flat) * 0.8;
      f.pitch += (targetPitch - f.pitch) * Math.min(1, dt * 4);
      const targetRoll = Math.max(-0.6, Math.min(0.6, -turn * 0.16));
      f.roll += (targetRoll - f.roll) * Math.min(1, dt * 4);
      f.mesh.rotation.set(f.pitch, f.yaw, f.roll);

      beat(f, dt);
      f.glow.scale.setScalar(1.7 + Math.sin(f.time * 2.1 + f.bob) * 0.18);

      if (f.pop > 0) {
        f.pop = Math.max(0, f.pop - dt);
        const k = 1 - f.pop / 0.4;
        f.mesh.scale.setScalar(f.baseScale * (0.3 + 0.7 * k));
      } else if (f.mesh.scale.x !== f.baseScale) {
        f.mesh.scale.setScalar(f.baseScale);
      }

      // a lane is a design, not a cage: clamp the wander to the park anyway
      const ox = p.x - HUB.x;
      const oz = p.z - HUB.z;
      const out = Math.hypot(ox, oz);
      if (out > FENCE_R - 4) {
        p.x = HUB.x + (ox / out) * (FENCE_R - 4);
        p.z = HUB.z + (oz / out) * (FENCE_R - 4);
      }
      if (p.y < 3.2) p.y = 3.2;

      f.trailAt -= dt;
      if (f.trailAt <= 0) {
        f.trailAt = 1 / 26;
        pushTrail(f);
      }
    }

    if (trailDirty) {
      trailGeo.attributes.position.needsUpdate = true;
      trailGeo.attributes.color.needsUpdate = true;
      trailDirty = false;
    }
  }

  /**
   * Swept test against the flyer: each body part's move this frame is a segment,
   * so a 40 m/s launch cannot tunnel through a fairy. A teleport (the flyer
   * snapped back to the sling) is not a sweep through the sky.
   */
  function checkHits(ragdoll) {
    const hits = [];
    if (!ragdoll || !ragdoll.parts) return hits;
    for (const part of ragdoll.parts) {
      const t = part.body.translation();
      const p = prev.get(part);
      if (!p) {
        prev.set(part, { x: t.x, y: t.y, z: t.z });
        continue;
      }
      const move = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z);
      if (move > 3) {
        p.x = t.x;
        p.y = t.y;
        p.z = t.z;
        continue;
      }
      for (const f of fairies) {
        if (f.state !== 'fly') continue;
        const c = f.mesh.position;
        if (Math.abs(c.x - (t.x + p.x) * 0.5) > hitRadius + 1.4) continue;
        if (Math.abs(c.y - (t.y + p.y) * 0.5) > hitRadius + 1.4) continue;
        if (segmentDistance(p, t, c) > hitRadius) continue;
        const vx = t.x - p.x;
        const vy = t.y - p.y;
        const vz = t.z - p.z;
        f.state = 'hit';
        f.stun = 1.05 + Math.random() * 0.35;
        f.lastHit = f.time;
        f.vel.x = vx * 0.35 + (Math.random() - 0.5) * 1.6;
        f.vel.y = Math.max(1.3, Math.abs(vy) * 0.25 + 1.4);
        f.vel.z = vz * 0.35 + (Math.random() - 0.5) * 1.6;
        f.spin = (Math.random() - 0.5) * 11;
        hits.push({ fairy: f, x: c.x, y: c.y, z: c.z, vx, vy, vz, points: f.points, color: f.color });
      }
      p.x = t.x;
      p.y = t.y;
      p.z = t.z;
    }
    return hits;
  }

  /** Every fairy back on its lane, out of sight of the previous turn. */
  function reset() {
    prev.clear();
    for (let i = 0; i < trailPos.length; i += 3) {
      trailPos[i + 1] = -999;
      trailCol[i] = 0;
      trailCol[i + 1] = 0;
      trailCol[i + 2] = 0;
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.color.needsUpdate = true;
    for (const f of fairies) {
      f.state = 'fly';
      f.stun = 0;
      f.gone = 0;
      f.pop = 0;
      f.u = (f.idx / Math.max(1, fairies.length)) % 1;
      f.vel.x = 0;
      f.vel.y = 0;
      f.vel.z = 0;
      f.spin = 0;
      f.pitch = 0;
      f.roll = 0;
      f.curve.getPointAt(f.u, f.mesh.position);
      f.mesh.visible = true;
      f.mesh.scale.setScalar(f.baseScale);
      f.mesh.rotation.set(0, f.yaw, 0);
      f.trailCursor = 0;
      f.trailAt = Math.random() * 0.04;
    }
  }

  /** Where every fairy is and what it is doing, for the debug window. */
  function snapshot() {
    return fairies.map((f) => ({
      lane: f.lane.id,
      state: f.state,
      x: +f.mesh.position.x.toFixed(2),
      y: +f.mesh.position.y.toFixed(2),
      z: +f.mesh.position.z.toFixed(2),
    }));
  }

  return { fairies, update, checkHits, reset, snapshot, trail, points, hitRadius, lanes };
}

/** Distance from a point to a segment: how a fast body is swept, not sampled. */
function segmentDistance(a, b, p) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / len2)) : 0;
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  const dz = apz - abz * t;
  return Math.hypot(dx, dy, dz);
}
