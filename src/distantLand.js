// The country past the park fence: rolling hills, a mountain range, the rivers
// that run down out of it, and the haze that closes over all of it.
//
// Three rules hold this together.
//
//   It is scenery, so it is never simulated. Everything here is a mesh: no
//   collider, no rigid body, nothing for the solver or the reset rule to find.
//
//   It is scenery, so it must not compete with the park. The far land is dark,
//   low in contrast and lit only by the moon, so the bright things in the
//   frame stay the park's own lights and the flyer.
//
//   It has to be cheap on a phone. There is no texture anywhere in this file:
//   the land is vertex-coloured, the water is vertex-coloured and the haze is a
//   shader gradient. The land is one mesh in rings whose spacing grows with
//   distance (about 4 m at the fence, 20 m at the rim), so the detail sits where
//   the eye is and the far ground costs almost nothing. A phone gets fewer
//   segments, fewer rings and fewer trees.
//
// The rivers are cut into that same height field, so a channel can never float
// off a hillside or run uphill. Every drop of water is at or below its own bank
// and at or below the sample above it, which is what makes water read as water.
//
// The moon is part of the same table: the range keeps a pass on the moon's
// bearing, so the moon rises out of the notch instead of behind a peak.

import * as THREE from 'three';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

/** Where the moon stands, in degrees round the park hub (0 = east) and degrees
 *  above the horizon. Low, so it is above the hills and inside the sling's view
 *  instead of over the player's head. */
export const MOON = { deg: 5, elev: 10.5, dist: 300, radius: 26 };

/** The land's table. Distances are metres from the hub; heights are metres. */
const LAND = {
  inner: 126,          // the first ring, under the park's own grass
  flat: 139,           // dead level out to here, so the field disc can overlap it
  outer: 452,          // the last ring: the haze has closed over the land by now
  segs: { desktop: 132, mobile: 92 },
  rings: { desktop: 34, mobile: 26 },
  trees: { desktop: 240, mobile: 150 },
  beltIn: 268,         // the range fades up from here...
  beltFull: 322,
  beltOut: 400,        // ...and away again here
  beltGone: 448,
  snow: 54,            // rock starts holding snow at this height
  treeLine: 30,        // and no tree stands above this one
  seed: 41,
};

/** The rivers, as courses out of the range. `from` is the source radius, `to`
 *  the mouth; the bearing wanders between the two so a course snakes between
 *  the hills instead of running straight down a radius. */
const RIVERS = [
  { id: 'pass', deg: 9, from: 356, to: 198, wander: 6, waves: 2.2, phase: 0.6, width: 9, lake: true },
  { id: 'south', deg: 47, from: 372, to: 172, wander: 9, waves: 2.8, phase: 2.2, width: 6 },
  { id: 'north', deg: -27, from: 362, to: 180, wander: 7.5, waves: 2.4, phase: 4.1, width: 5 },
  // the water trails: short, narrow and steep, falling off the high slopes
  { id: 'fall-a', deg: -18, from: 382, to: 322, wander: 3.2, waves: 1.3, phase: 1.1, width: 3.4, trail: true },
  { id: 'fall-b', deg: 122, from: 392, to: 316, wander: 4, waves: 1.6, phase: 3.6, width: 3, trail: true },
];

const smoothstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The signed angle between two bearings, wrapped to ±180. */
const angDelta = (a, b) => ((a - b + 540) % 360) - 180;

/** A seeded hash of the integer lattice, 0..1. */
function landHash(ix, iz) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + 1442695041;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Value noise: smooth, seeded, and cheap enough to sample a grid of thousands. */
function landNoise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = landHash(xi, zi);
  const b = landHash(xi + 1, zi);
  const c = landHash(xi, zi + 1);
  const d = landHash(xi + 1, zi + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** Fractal noise, 0..1. The base of every rolling field below. */
function landFbm(x, z, oct = 3) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < oct; i += 1) {
    sum += landNoise(x * f, z * f) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}

/** Ridged noise, 0..1: the crests are sharp and the valleys are broad, which is
 *  what makes a mountain look like a mountain and not like a dune. */
function landRidge(x, z, oct = 4) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < oct; i += 1) {
    const n = 1 - Math.abs(landNoise(x * f, z * f) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.52;
    f *= 2.07;
  }
  return sum / norm;
}

/**
 * The land as it would be with no water in it.
 *
 * From the fence outward: a dead-level band, then rolling ground, then the
 * foothills lifting into a range that stands right round the park. Two places
 * are held open on purpose: the gate's approach, so the way in is open country,
 * and the moon's pass, so the range dips where the moon stands and the river
 * that drains the pass runs down the same valley.
 */
export function createDistantLand({ hub = { x: 80, z: 0 }, fenceR = 114 } = {}) {
  function ridgeAt(x, z) {
    const dx = x - hub.x;
    const dz = z - hub.z;
    const r = Math.hypot(dx, dz);
    if (r <= LAND.flat) return -0.09;
    const deg = Math.atan2(dz, dx) / RAD;
    const start = smoothstep(LAND.flat, LAND.flat + 34, r);

    // rolling ground: two octaves of broad, soft hills
    let h = (landFbm(x * 0.0072, z * 0.0072, 4) - 0.5) * 20;
    h += (landFbm(x * 0.026 + 7.1, z * 0.026 - 3.7, 2) - 0.5) * 4.4;
    // the valley floor lifts into the foothills
    h += smoothstep(148, 252, r) * 12 + smoothstep(232, 322, r) * 14;

    // the way in stays open
    h *= 1 - 0.8 * Math.exp(-((angDelta(deg, 180) / 24) ** 2)) * (1 - smoothstep(236, 330, r));

    // the pass: a broad valley under the moon, and a deep notch in the range,
    // so the moon stands over open sky instead of behind a peak
    const pass = Math.exp(-((angDelta(deg, MOON.deg) / 18) ** 2));
    h *= 1 - 0.68 * pass * smoothstep(150, 250, r);

    const belt =
      smoothstep(LAND.beltIn, LAND.beltFull, r) * (1 - smoothstep(LAND.beltOut, LAND.beltGone, r));
    if (belt > 0) {
      const crest = landRidge(x * 0.0062 + 4.3, z * 0.0062 - 1.7, 4);
      const mass = 0.34 + 0.66 * crest;
      // a finer ridge on the flanks: the difference between a peak and a dune
      const crag = landRidge(x * 0.019 - 2.1, z * 0.019 + 5.4, 3);
      h += belt * ((24 + mass * 78) * (1 - 0.95 * pass) + crag * 7);
    }
    return -0.09 + start * h;
  }

  /** One course: its samples, the ground under each, and the water level at
   *  each. The water is forced downhill once, here, and every other part of the
   *  system reads these same numbers. */
  function buildCourse(def) {
    const pts = [];
    const steps = Math.max(8, Math.round((def.from - def.to) / 3));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const r = def.from + (def.to - def.from) * t;
      const wob =
        def.wander * Math.sin(t * TAU * def.waves + def.phase) +
        def.wander * 0.3 * Math.sin(t * TAU * def.waves * 2.3 + def.phase * 1.9);
      const deg = def.deg + wob;
      const a = deg * RAD;
      const x = hub.x + Math.cos(a) * r;
      const z = hub.z + Math.sin(a) * r;
      pts.push({ x, z, r, deg, t, ground: ridgeAt(x, z) });
    }

    // the water starts just under the source ground and may only ever fall
    const water = pts.map((p) => p.ground - 0.7);
    for (let i = 1; i < water.length; i += 1) water[i] = Math.min(water[i], water[i - 1] - 0.02);
    // smooth the staircase out over a few samples, then clamp it back down:
    // under its own bank, and under the sample above it
    for (let pass = 0; pass < 3; pass += 1) {
      for (let i = 1; i < water.length - 1; i += 1) {
        water[i] = (water[i - 1] + water[i] * 2 + water[i + 1]) / 4;
      }
    }
    for (let i = 0; i < water.length; i += 1) {
      water[i] = Math.min(water[i], pts[i].ground - 0.3);
      if (i > 0) water[i] = Math.min(water[i], water[i - 1] - 0.004);
      pts[i].water = water[i];
      pts[i].half = (def.width / 2) * (def.trail ? 1 : 0.82 + 0.18 * Math.sin(i * 0.9));
    }
    return { ...def, pts, half: def.width / 2 };
  }

  let built = null;
  /** Every course and lake, built once, shared by the height field, the water
   *  mesh, the trees and the tests. */
  function water() {
    if (built) return built;
    const courses = RIVERS.map(buildCourse);
    const lakes = [];
    for (const c of courses) {
      if (!c.lake) continue;
      const mouth = c.pts[c.pts.length - 1];
      lakes.push({ x: mouth.x, z: mouth.z, r: 26, water: mouth.water - 0.05, deg: mouth.deg, id: c.id });
    }
    built = { courses, lakes };
    return built;
  }

  /** The nearest water to a point: its distance, its half width and its level.
   *  A lake reports the distance to its shore, so one test covers both. */
  function nearestWater(x, z) {
    const { courses, lakes } = water();
    let best = { d: Infinity, half: 0, water: 0, course: null, lake: null };
    for (const c of courses) {
      for (const p of c.pts) {
        const dx = x - p.x;
        const dz = z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < best.d) best = { d, half: p.half, water: p.water, course: c, lake: null };
      }
    }
    for (const l of lakes) {
      const d = Math.max(0, Math.hypot(x - l.x, z - l.z) - l.r);
      if (d < best.d) best = { d, half: 0, water: l.water, course: null, lake: l };
    }
    return best;
  }

  /** The land the player sees: the ridges above, cut down where the water runs.
   *  A cut never lifts the ground, so a channel can only ever be a channel. */
  function landHeight(x, z) {
    const r = Math.hypot(x - hub.x, z - hub.z);
    if (r <= LAND.flat) return -0.09;
    let h = ridgeAt(x, z);
    const w = nearestWater(x, z);
    if (w.d < w.half + 6) {
      const bed = w.water - 0.55;
      const t = 1 - smoothstep(w.half * 0.9, w.half + 6, w.d);
      h += (Math.min(h, bed) - h) * t;
    }
    if (w.lake) {
      const l = w.lake;
      const d = Math.hypot(x - l.x, z - l.z) / l.r;
      if (d < 1.7) {
        const bed = l.water - 1.6;
        const t = 1 - smoothstep(0.8, 1.7, d);
        h += (Math.min(h, bed) - h) * t;
      }
    }
    return h;
  }

  /* ------------------------------------------------------------------ drawing */

  /** The land: one mesh, one material, no texture. Rings are spaced by a power
   *  curve, so the ground is fine at the fence and coarse at the rim, and the
   *  vertices are jittered so the rings never read as spokes. */
  function buildTerrain(group, mobile) {
    const segs = mobile ? LAND.segs.mobile : LAND.segs.desktop;
    const rings = mobile ? LAND.rings.mobile : LAND.rings.desktop;
    const radii = [];
    for (let i = 0; i <= rings; i += 1) {
      radii.push(LAND.inner + (LAND.outer - LAND.inner) * Math.pow(i / rings, 1.7));
    }

    const count = (rings + 1) * segs;
    const pos = new Float32Array(count * 3);
    let v = 0;
    for (let i = 0; i <= rings; i += 1) {
      const band = i === 0 ? 0 : radii[i] - radii[i - 1];
      for (let j = 0; j < segs; j += 1) {
        const a = (j / segs) * TAU;
        const jr = i === 0 ? 0 : (landHash(i * 131 + j * 17, 7) - 0.5) * band * 0.5;
        const ja = i === 0 ? 0 : (landHash(i * 977 + j * 31, 3) - 0.5) * (TAU / segs) * 0.55;
        const r = radii[i] + jr;
        const x = hub.x + Math.cos(a + ja) * r;
        const z = hub.z + Math.sin(a + ja) * r;
        pos[v * 3] = x;
        pos[v * 3 + 1] = i === 0 ? -0.09 : landHeight(x, z);
        pos[v * 3 + 2] = z;
        v += 1;
      }
    }

    const idx = [];
    for (let i = 0; i < rings; i += 1) {
      for (let j = 0; j < segs; j += 1) {
        const a = i * segs + j;
        const b = i * segs + ((j + 1) % segs);
        const c = (i + 1) * segs + j;
        const d = (i + 1) * segs + ((j + 1) % segs);
        idx.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    // the paint: grass low down, forest above it, bare rock on the steep faces,
    // snow on the tops, and the night air eating the colour with distance
    const nrm = geo.getAttribute('normal');
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    const grass = new THREE.Color(0x63834e);
    const forest = new THREE.Color(0x4a6a3c);
    const rock = new THREE.Color(0x6d7480);
    const snow = new THREE.Color(0xdae7f8);
    const haze = new THREE.Color(0x0b1226);
    for (let i = 0; i < count; i += 1) {
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      const z = pos[i * 3 + 2];
      const steep = 1 - Math.max(0, nrm.getY(i));
      c.copy(grass).lerp(forest, smoothstep(3, 30, y));
      c.lerp(rock, smoothstep(0.22, 0.58, steep));
      const cap = smoothstep(LAND.snow, LAND.snow + 30, y) * (1 - smoothstep(0.6, 0.88, steep));
      c.lerp(snow, cap);
      // a little grain, so a hillside is ground and not a painted dome
      const grain = 1 + (landNoise(x * 0.055 + 3, z * 0.055 - 6) - 0.5) * 0.16;
      c.multiplyScalar(grain);
      const far = smoothstep(190, LAND.outer, Math.hypot(x - hub.x, z - hub.z)) * 0.26;
      c.lerp(haze, far);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.name = 'distant-land';
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    group.add(mesh);
    return mesh;
  }

  /** The water: every river, every waterfall and the lake as one mesh, so the
   *  whole far country's water is a single draw call. The colour runs dark at
   *  the banks, pale down the middle, and white where the water drops. */
  function buildWaterMesh(group) {
    const { courses, lakes } = water();
    const pos = [];
    const col = [];
    const idx = [];
    const push = (x, y, z, r, g, b) => {
      pos.push(x, y, z);
      col.push(r, g, b);
      return pos.length / 3 - 1;
    };

    for (const course of courses) {
      const pts = course.pts;
      const rows = [];
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(pts.length - 1, i + 1)];
        let tx = b.x - a.x;
        let tz = b.z - a.z;
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;
        const nx = -tz;
        const nz = tx;
        const y = p.water + 0.06;
        const drop = i > 0 ? Math.max(0, pts[i - 1].water - p.water) : 0;
        const foam = Math.min(1, Math.max(0, (drop - 0.22) / 0.5));
        const edge = [0.06, 0.12, 0.17];
        const mid = [0.15 + foam * 0.45, 0.26 + foam * 0.42, 0.34 + foam * 0.38];
        rows.push([
          push(p.x + nx * p.half, y, p.z + nz * p.half, edge[0], edge[1], edge[2]),
          push(p.x, y, p.z, mid[0], mid[1], mid[2]),
          push(p.x - nx * p.half, y, p.z - nz * p.half, edge[0], edge[1], edge[2]),
        ]);
      }
      for (let i = 0; i < rows.length - 1; i += 1) {
        for (let k = 0; k < 2; k += 1) {
          const a = rows[i][k];
          const b = rows[i][k + 1];
          const c = rows[i + 1][k];
          const d = rows[i + 1][k + 1];
          idx.push(a, c, b, b, c, d);
        }
      }
    }

    // the lake: a disc with a ragged shore, deep and dark in the middle, with
    // the moon's path lying across it
    for (const l of lakes) {
      const RIM = 44;
      const y = l.water + 0.04;
      const ring = (frac, base) => {
        const ids = [];
        for (let i = 0; i < RIM; i += 1) {
          const a = (i / RIM) * TAU;
          const wob = 1 + (landNoise(Math.cos(a) * 2.2 + l.x, Math.sin(a) * 2.2 + l.z) - 0.5) * 0.24;
          const rr = l.r * frac * wob;
          const x = l.x + Math.cos(a) * rr;
          const z = l.z + Math.sin(a) * rr;
          const glint = Math.exp(-(((z - l.z) / (l.r * 0.3)) ** 2)) * 0.13;
          ids.push(push(x, y, z, base[0] + glint, base[1] + glint, base[2] + glint));
        }
        return ids;
      };
      const centre = push(l.x, y, l.z, 0.09, 0.16, 0.23);
      const inner = ring(0.55, [0.13, 0.22, 0.3]);
      const rim = ring(1, [0.07, 0.13, 0.19]);
      for (let i = 0; i < RIM; i += 1) {
        const j = (i + 1) % RIM;
        idx.push(centre, inner[j], inner[i]);
        idx.push(inner[i], inner[j], rim[i], inner[j], rim[j], rim[i]);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    );
    mesh.name = 'distant-water';
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    group.add(mesh);
    return mesh;
  }

  /** The wood: two instanced meshes for the whole far country, sitting on the
   *  land's own heights and kept off the water, the rock and the way in. */
  function buildWood(group, mobile) {
    const total = mobile ? LAND.trees.mobile : LAND.trees.desktop;
    const rnd = mulberry(LAND.seed);
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.3, 0.42, 2.6, 5),
      new THREE.MeshLambertMaterial({ color: 0x6b4a2f }),
      total,
    );
    const leaves = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.5, 7.4, 6),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      total,
    );
    const dummy = new THREE.Object3D();
    const greens = [0x3f6f38, 0x4b7f40, 0x355f30, 0x578a47];
    const tint = new THREE.Color();
    let n = 0;
    let tries = 0;
    while (n < total && tries < total * 40) {
      tries += 1;
      const a = rnd() * TAU;
      const dist = 130 + Math.pow(rnd(), 0.72) * 250;
      const x = hub.x + Math.cos(a) * dist;
      const z = hub.z + Math.sin(a) * dist;
      const deg = Math.atan2(z - hub.z, x - hub.x) / RAD;
      // the approach road stays clear: it is the park's front door
      if (Math.abs(angDelta(deg, 180)) < 26 && dist < 300) continue;
      const y = landHeight(x, z);
      if (y > LAND.treeLine) continue;
      if (nearestWater(x, z).d < 5) continue;
      // groves, not a uniform scatter: the open ground stays open
      if (landNoise(x * 0.014 + 3, z * 0.014 - 2) < 0.44) continue;
      const s = 0.7 + rnd() * 1.1;
      tint.setHex(greens[Math.floor(rnd() * greens.length)]);
      leaves.setColorAt(n, tint);
      dummy.position.set(x, y + 1.3 * s, z);
      dummy.scale.set(s, s, s);
      dummy.rotation.y = rnd() * Math.PI;
      dummy.updateMatrix();
      trunks.setMatrixAt(n, dummy.matrix);
      dummy.position.y = y + 4.6 * s;
      dummy.updateMatrix();
      leaves.setMatrixAt(n, dummy.matrix);
      n += 1;
    }
    trunks.count = n;
    leaves.count = n;
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    trunks.receiveShadow = false;
    leaves.receiveShadow = false;
    group.add(trunks, leaves);
  }

  /** The air. Two bands of haze standing on the plain, the dense one at the foot
   *  of the range, so the land, the water and the sky meet in mist and never in
   *  a hard line. A shader gradient, so there is no texture to load. */
  function buildHaze(group) {
    const band = (radius, height, base, opacity) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, height, 56, 1, true),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.BackSide,
          fog: false,
          uniforms: {
            uColor: { value: new THREE.Color(0x1e3055) },
            uOpacity: { value: opacity },
          },
          vertexShader: [
            'varying vec2 vUv;',
            'void main() {',
            '  vUv = uv;',
            '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
            '}',
          ].join('\n'),
          fragmentShader: [
            'varying vec2 vUv;',
            'uniform vec3 uColor;',
            'uniform float uOpacity;',
            'void main() {',
            '  float a = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.7) * uOpacity;',
            '  gl_FragColor = vec4(uColor, a);',
            '}',
          ].join('\n'),
        }),
      );
      mesh.position.set(hub.x, base + height / 2, hub.z);
      mesh.renderOrder = 2;
      mesh.name = 'distant-haze';
      group.add(mesh);
    };
    band(352, 120, -6, 0.62);
    band(196, 36, -2, 0.26);

    // a sheet of ground mist over the land outside the fence: the park floor
    // stays clear and the far grass goes pale. The hills stand up through it.
    const mist = new THREE.Mesh(
      new THREE.RingGeometry(fenceR + 6, 372, 96, 8),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: { uColor: { value: new THREE.Color(0x8ea3c2) } },
        vertexShader: [
          'varying vec2 vPos;',
          'void main() {',
          '  vPos = position.xy;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}',
        ].join('\n'),
        fragmentShader: [
          'varying vec2 vPos;',
          'uniform vec3 uColor;',
          'void main() {',
          '  float r = length(vPos);',
          '  float a = smoothstep(126.0, 215.0, r) * 0.22 + smoothstep(210.0, 360.0, r) * 0.16;',
          '  gl_FragColor = vec4(uColor, min(a, 0.4));',
          '}',
        ].join('\n'),
      }),
    );
    mist.rotation.x = -Math.PI / 2;
    mist.position.set(hub.x, 2.2, hub.z);
    mist.renderOrder = 1;
    mist.name = 'distant-mist';
    group.add(mist);
  }

  /** Build the whole far country into `scene`. Returns its group; nothing in it
   *  is ever added to the physics world. */
  function build(scene, opts = {}) {
    const group = new THREE.Group();
    group.name = 'distant-land-root';
    scene.add(group);
    const mobile = !!opts.mobile;
    buildTerrain(group, mobile);
    buildWaterMesh(group);
    buildWood(group, mobile);
    buildHaze(group);
    return group;
  }

  return {
    MOON,
    LAND,
    RIVERS,
    hub,
    fenceR,
    ridgeAt,
    landHeight,
    water,
    nearestWater,
    build,
    moonDir: new THREE.Vector3(
      Math.cos(MOON.elev * RAD) * Math.cos(MOON.deg * RAD),
      Math.sin(MOON.elev * RAD),
      Math.cos(MOON.elev * RAD) * Math.sin(MOON.deg * RAD),
    ).normalize(),
  };
}

/** A small seeded random, for the wood. */
function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The theme park's own far country: hub, fence and all. */
export const distantLand = createDistantLand({ hub: { x: 80, z: 0 }, fenceR: 114 });
