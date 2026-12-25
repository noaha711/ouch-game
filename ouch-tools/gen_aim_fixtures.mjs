// Generates the parity fixtures for the Godot port from the *running* web game's
// own aiming maths. The Godot test suite compares against these numbers, so a
// drift in the port shows up as a failing check instead of a feel difference.
//
// Read-only: this imports src/aim.js, it never writes to the original project.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aimFromDrag, aimSpeed, aimDirection, flightPath, pullAxis } from '../src/aim.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDirs = [
  path.join(here, 'parity'),
  path.join(here, '..', 'ouch-godot', 'tests', 'fixtures'),
];
for (const dir of outDirs) fs.mkdirSync(dir, { recursive: true });

const drags = [
  [0, 0], [10, 0], [40, 0], [-40, 0], [0, 40], [0, -40],
  [30, 30], [-30, 30], [30, -30], [-30, -30],
  [110, 110], [-110, 110], [110, -110], [-110, -110],
  [200, 0], [0, 200], [141.4, 141.4], [-141.4, -141.4],
  [5, 100], [-5, 100], [100, 5], [100, -5],
];
const reaches = [110, 128, 200];

const cases = [];
for (const reach of reaches) {
  for (const [dx, dy] of drags) {
    const aim = aimFromDrag(dx, dy, reach);
    const speed = aimSpeed(aim.power);
    const dir = aimDirection(aim.yaw, aim.pitch);
    cases.push({
      reach,
      dx,
      dy,
      power: aim.power,
      yaw: aim.yaw,
      pitch: aim.pitch,
      speed,
      dir: [dir.x, dir.y, dir.z],
      aimed: aim.aimed,
    });
  }
}

// A couple of arc samples so the damped flight prediction is checked too.
const arcs = [];
for (const [power, yaw, pitch] of [[0.4, 0, 0.5], [1, 0, 0.5], [1, 0.4, 0.2], [0.75, -0.3, 0.8]]) {
  const path = flightPath({ x: -10.5, y: 2.6, z: 0 }, power, yaw, pitch);
  arcs.push({ power, yaw, pitch, t: path.t, x: path.x, z: path.z });
}

// Dead-band behaviour at the edges, as explicit single-value checks.
const axis = [];
for (const [unit, dead] of [[0, 0.15], [0.1, 0.15], [0.15, 0.15], [0.5, 0.15], [-0.5, 0.15], [1, 0.15], [-1, 0.12]]) {
  axis.push({ unit, dead, value: pullAxis(unit, dead) });
}

const payload = { generated: new Date().toISOString(), cases, arcs, axis };
for (const dir of outDirs) {
  fs.writeFileSync(path.join(dir, 'aim.json'), JSON.stringify(payload, null, 2));
}
console.log(`wrote ${cases.length} aim cases, ${arcs.length} arcs, ${axis.length} axis checks`);
