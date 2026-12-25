// Bake the web game's procedural textures into PNG files for the Godot project.
//
// Every texture in OUCH! is painted at runtime by a function in src/textures.js
// (and a couple in src/props.js). They are not image files, so nothing can be
// "copied" — but they can be *run*, and the result written out. That preserves
// the real artwork rather than replacing it with something new.
//
// Read-only with respect to the game: it imports the painters and writes only into
// ouch-godot/textures/procedural/.
import './dom-shim.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'ouch-godot', 'textures', 'procedural');
fs.mkdirSync(outDir, { recursive: true });

const textures = await import('../src/textures.js');
let props = {};
try {
  props = await import('../src/props.js');
} catch (err) {
  console.warn('props.js textures unavailable:', err.message);
}

const jobs = [
  { name: 'wood', fn: textures.makeWoodTexture, source: 'src/textures.js makeWoodTexture' },
  { name: 'crate', fn: textures.makeCrateTexture, source: 'src/textures.js makeCrateTexture' },
  { name: 'explosive-crate', fn: textures.makeExplosiveCrateTexture, source: 'src/textures.js makeExplosiveCrateTexture' },
  { name: 'propane', fn: textures.makePropaneTexture, source: 'src/textures.js makePropaneTexture' },
  { name: 'paving', fn: textures.makePavingTexture, source: 'src/textures.js makePavingTexture' },
  { name: 'brick', fn: textures.makeBrickTexture, source: 'src/textures.js makeBrickTexture' },
  { name: 'window', fn: textures.makeWindowTexture, source: 'src/textures.js makeWindowTexture' },
  { name: 'launcher-sign', fn: textures.makeLauncherSign, source: 'src/textures.js makeLauncherSign' },
  { name: 'ground-street', fn: () => textures.makeGroundTexture(), source: 'src/textures.js makeGroundTexture' },
  { name: 'billboard-0', fn: () => textures.makeBillboardTexture(0), source: 'src/textures.js makeBillboardTexture(0)' },
  { name: 'billboard-1', fn: () => textures.makeBillboardTexture(1), source: 'src/textures.js makeBillboardTexture(1)' },
  { name: 'billboard-2', fn: () => textures.makeBillboardTexture(2), source: 'src/textures.js makeBillboardTexture(2)' },
];

if (typeof props.billboardTexture === 'function') {
  jobs.push({ name: 'prop-billboard-0', fn: () => props.billboardTexture(0), source: 'src/props.js billboardTexture(0)' });
}

const manifest = [];
for (const job of jobs) {
  try {
    const tex = job.fn();
    const canvas = tex?.image ?? tex;
    if (!canvas || typeof canvas.toBuffer !== 'function') {
      throw new Error('painter did not return a canvas-backed texture');
    }
    const png = await canvas.toBuffer('image/png');
    const file = path.join(outDir, `${job.name}.png`);
    fs.writeFileSync(file, png);
    manifest.push({
      file: `res://textures/procedural/${job.name}.png`,
      name: job.name,
      source: job.source,
      width: canvas.width,
      height: canvas.height,
      bytes: png.length,
    });
    console.log(`  ok    ${job.name.padEnd(18)} ${canvas.width}x${canvas.height}  ${(png.length / 1024).toFixed(0)} KB`);
  } catch (err) {
    console.log(`  FAIL  ${job.name.padEnd(18)} ${err.message}`);
  }
}

fs.writeFileSync(
  path.join(outDir, 'manifest.json'),
  JSON.stringify({ baked: new Date().toISOString(), textures: manifest }, null, 2)
);
console.log(`\nbaked ${manifest.length} of ${jobs.length} textures into ouch-godot/textures/procedural/`);
