// Section 18 — the theme park's moon and out-of-bounds landscape.
//
// Headless. The far land is pure maths plus meshes, so this checks the numbers
// the player ends up looking at: where the moon stands, how high the range
// rises under it, that every drop of water runs downhill and stays under its own
// bank, and that the whole far country is scenery with no physics in it.
//
// Run with: node test/distant-land.mjs   (exits non-zero on a failure)
import * as THREE from 'three';
import { createDistantLand, distantLand, MOON } from '../src/distantLand.js';

let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.log('  FAIL:', msg);
};
const ok = (cond, msg) => {
  if (cond) console.log('  ok:', msg);
  else fail(msg);
};
const DEG = 180 / Math.PI;
const HUB = { x: 80, z: 0 };
const FENCE = 114;

const { landHeight, ridgeAt, water } = distantLand;

// 1. The moon: low enough to see from the sling, and inside its view
// --------------------------------------------------------------------
const dir = distantLand.moonDir.clone().normalize();
const elev = Math.asin(dir.y) * DEG;
const bearing = Math.atan2(dir.z, dir.x) * DEG;
console.log(`\n=== the moon`);
console.log(`  elevation ${elev.toFixed(1)} deg, bearing ${bearing.toFixed(1)} deg (0 = east)`);
ok(elev > 9 && elev < 20, `the moon stands low: ${elev.toFixed(1)} deg above the horizon`);
ok(Math.abs(bearing) < 35, 'the moon is inside the view from the sling, down the main street');
ok(Math.abs(bearing - MOON.deg) < 0.001 && Math.abs(elev - MOON.elev) < 0.001, 'the moon is where the table says it is');

// 2. The range keeps a pass for the moon
// --------------------------------------------------------------------
let worst = 0;
let worstAt = 0;
for (let r = 260; r <= 440; r += 5) {
  for (let d = -6; d <= 6; d += 3) {
    const a = (MOON.deg + d) / DEG;
    const h = ridgeAt(HUB.x + Math.cos(a) * r, HUB.z + Math.sin(a) * r);
    const angle = Math.atan2(Math.max(0, h), r) * DEG;
    if (angle > worst) {
      worst = angle;
      worstAt = r;
    }
  }
}
console.log(`  highest ridge on the moon's line ${worst.toFixed(1)} deg (at ${worstAt} m)`);
const moonArc = Math.atan2(MOON.radius, MOON.dist) * DEG;
ok(worst < elev - moonArc, `the whole disc clears the ridge (${worst.toFixed(1)} + ${moonArc.toFixed(1)} < ${elev.toFixed(1)})`);

// 3. The land: level at the fence, high in the range, and never a wall
// --------------------------------------------------------------------
const at = (r, deg) => {
  const a = deg / DEG;
  return landHeight(HUB.x + Math.cos(a) * r, HUB.z + Math.sin(a) * r);
};
let inner = -1e9;
let innerLow = 1e9;
for (let r = 0; r <= 137; r += 7) {
  for (let d = 0; d < 360; d += 15) {
    const h = at(r, d);
    inner = Math.max(inner, h);
    innerLow = Math.min(innerLow, h);
  }
}
console.log(`\n=== the land`);
console.log(`  inside the fence: ${innerLow.toFixed(2)} to ${inner.toFixed(2)} m`);
ok(inner < 0.001 && innerLow > -0.12, 'the land is level and below the park floor to the field edge');

let peak = -1e9;
let peakAt = 0;
for (let d = 0; d < 360; d += 2) {
  for (let r = 270; r <= 440; r += 5) {
    const h = at(r, d);
    if (h > peak) {
      peak = h;
      peakAt = r;
    }
  }
}
console.log(`  highest peak ${peak.toFixed(1)} m at ${peakAt} m from the hub`);
ok(peak > 55, 'the range stands well above the hills');

const ring = (r) => {
  let sum = 0;
  let n = 0;
  for (let d = 0; d < 360; d += 5) {
    sum += landHeight(HUB.x + Math.cos(d / DEG) * r, HUB.z + Math.sin(d / DEG) * r);
    n += 1;
  }
  return sum / n;
};
console.log(`  mean height: ${ring(170).toFixed(1)} m at 170, ${ring(250).toFixed(1)} at 250, ${ring(330).toFixed(1)} at 330`);
ok(ring(250) > ring(170) && ring(330) > ring(250), 'the ground rises with distance instead of being a bowl');

// the land never stands in the park, and never shows an edge inside the fog
let outsideField = true;
for (let d = 0; d < 360; d += 3) {
  for (let r = 139; r <= 452; r += 11) {
    const h = at(r, d);
    if (!Number.isFinite(h) || h < -3) outsideField = false;
  }
}
ok(outsideField, 'the far land is finite and never drops into a hole');

// 4. The water: every sample outside the fence, under its bank, and downhill
// --------------------------------------------------------------------
const { courses, lakes } = water();
console.log(`\n=== the water`);
for (const c of courses) {
  const pts = c.pts;
  let downhill = true;
  let underBank = true;
  let outside = true;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const r = Math.hypot(p.x - HUB.x, p.z - HUB.z);
    if (r < FENCE + 10) outside = false;
    if (p.water > p.ground - 0.05) underBank = false;
    if (i > 0 && p.water > pts[i - 1].water + 1e-9) downhill = false;
  }
  const drop = pts[0].water - pts[pts.length - 1].water;
  console.log(
    `  ${c.id.padEnd(7)} ${pts.length} samples, source ${pts[0].water.toFixed(1)} m, ` +
      `mouth ${pts[pts.length - 1].water.toFixed(1)} m, falls ${drop.toFixed(1)} m`,
  );
  ok(outside, `${c.id}: the whole course is outside the fence`);
  ok(downhill, `${c.id}: the water never runs uphill`);
  ok(underBank, `${c.id}: the water is under its own bank at every sample`);
  ok(drop > 1.5, `${c.id}: the water really falls on its way down (${drop.toFixed(1)} m)`);
  ok(pts[0].r > pts[pts.length - 1].r, `${c.id}: it runs from the range toward the park`);
}

const pass = courses.find((c) => c.id === 'pass');
const passBearing = pass.pts[pass.pts.length - 1].deg;
ok(Math.abs(((passBearing - MOON.deg + 540) % 360) - 180) < 25, 'the pass river runs down the valley under the moon');
ok(lakes.length === 1, 'the pass river ends in one lake');
if (lakes.length) {
  const l = lakes[0];
  const r = Math.hypot(l.x - HUB.x, l.z - HUB.z);
  console.log(`  lake at ${r.toFixed(0)} m, ${(l.water).toFixed(1)} m deep in the hills`);
  ok(r > FENCE + 20, 'the lake is outside the fence');
  ok(Math.abs(l.water - pass.pts[pass.pts.length - 1].water) < 0.2, 'the lake sits at the mouth of the river');
  // the shore is carved below the water, so a lake cannot float on a hillside
  const shore = landHeight(l.x + l.r * 0.6, l.z);
  ok(shore < l.water, 'the lake bed is cut below its own surface');
}

// 5. Scenery only: no physics, one mesh per layer, a phone budget
// --------------------------------------------------------------------
const scene = new THREE.Scene();
const group = distantLand.build(scene, { mobile: true });
let meshes = 0;
let tris = 0;
let bad = 0;
group.traverse((o) => {
  if (o.isMesh) {
    meshes += 1;
    const g = o.geometry;
    const count = g.index ? g.index.count : g.getAttribute('position').count;
    tris += count / 3;
    if (o.geometry && o.geometry.attributes && o.geometry.attributes.position.count === 0) bad += 1;
  }
  if (o.rigidBody || o.body || o.collider) bad += 1;
});
console.log(`\n=== the build (phone profile)`);
console.log(`  ${meshes} meshes, ${Math.round(tris)} triangles, ${group.children.length} top-level pieces`);
ok(bad === 0, 'nothing in the far land carries a body or a collider');
ok(meshes <= 8, 'the whole far country is a handful of draw calls');
ok(tris < 12000, `the phone profile stays under 12k triangles (${Math.round(tris)})`);
const names = group.children.map((c) => c.name);
ok(names.includes('distant-land'), 'the land is one mesh');
ok(names.includes('distant-water'), 'the water is one mesh');
ok(names.includes('distant-mist') && names.includes('distant-haze'), 'the haze and the ground mist are there too');

if (failures) {
  console.log(`\nFAIL — ${failures} problem${failures === 1 ? '' : 's'}`);
  process.exit(1);
}
console.log('\nPASS — the moon is low, the range keeps its pass, and the water runs downhill.');
