// Bake the web game's three.js model builders into glTF (.glb) for Godot.
//
// The original has no model files: the characters, NPCs and props are assembled
// from primitives by src/character.js, src/noahModel.js, src/npcCrowd.js and
// src/props.js. Those builders are the real models, so they are run here and the
// result exported as glTF — Godot then imports genuine meshes with the authored
// proportions and colours, not hand-placed boxes.
//
// Read-only with respect to the game: writes only into ouch-godot/models/.
import './dom-shim.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const modelsDir = path.join(here, '..', 'ouch-godot', 'models');
const charDir = path.join(modelsDir, 'characters');
const propDir = path.join(modelsDir, 'props');
fs.mkdirSync(charDir, { recursive: true });
fs.mkdirSync(propDir, { recursive: true });

const { buildCharacter } = await import('../src/character.js');
const npcModule = await import('../src/npcCrowd.js');
const propsModule = await import('../src/props.js');

// The ragdoll's 11 bodies. The builders only emit what physics actually has.
const PART_NAMES = [
  'pelvis', 'torso', 'head',
  'armUL', 'armLL', 'armUR', 'armLR',
  'thighL', 'shinL', 'thighR', 'shinR',
];
const PARTS = PART_NAMES.map((name) => ({ name }));

const exporter = new GLTFExporter();

async function exportMap(map, file, label) {
  const scene = new THREE.Scene();
  scene.name = label;
  let meshes = 0;
  let triangles = 0;
  for (const [name, group] of map) {
    group.name = name;
    group.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      meshes += 1;
      const index = o.geometry?.index;
      const pos = o.geometry?.attributes?.position;
      triangles += index ? index.count / 3 : (pos ? pos.count / 3 : 0);
    });
    scene.add(group);
  }
  const buffer = await exporter.parseAsync(scene, { binary: true, onlyVisible: false });
  fs.writeFileSync(file, Buffer.from(buffer));
  const size = fs.statSync(file).size;
  console.log(`  ok    ${label.padEnd(22)} ${String(meshes).padStart(3)} meshes  ${String(Math.round(triangles)).padStart(5)} tris  ${(size / 1024).toFixed(0)} KB`);
  return { label, file, meshes, triangles, bytes: size };
}

const manifest = [];
const fail = (label, err) => console.log(`  FAIL  ${label.padEnd(22)} ${err.message}`);

// --- the player's flyer, built exactly as the web game builds it --------------
try {
  const character = { id: 'flyer', palette: {}, style: {} };
  const map = buildCharacter(PARTS, null, character.style || {});
  manifest.push(await exportMap(map, path.join(charDir, 'player-flyer.glb'), 'player-flyer'));
} catch (err) {
  fail('player-flyer', err);
}

// --- Noah, the game's own hero model -----------------------------------------
try {
  const { buildNoah } = await import('../src/noahModel.js');
  const map = buildNoah(PARTS, {});
  manifest.push(await exportMap(map, path.join(charDir, 'player-noah.glb'), 'player-noah'));
} catch (err) {
  fail('player-noah', err);
}

// --- NPC crowd variants ------------------------------------------------------
try {
  if (typeof npcModule.buildNpcVisual !== 'function') throw new Error('buildNpcVisual not exported');
  for (const i of [0, 1, 2]) {
    const identity = npcModule.npcIdentity(i, 0, null);
    const map = npcModule.buildNpcVisual(PARTS, identity);
    manifest.push(await exportMap(map, path.join(charDir, `npc-${i}.glb`), `npc-${i}`));
  }
} catch (err) {
  fail('npc', err);
}

// --- street props ------------------------------------------------------------
try {
  if (typeof propsModule.buildPropVisual !== 'function') throw new Error('buildPropVisual not exported');
  for (const type of ['crate', 'barrel', 'cone', 'bench']) {
    const map = propsModule.buildPropVisual({ type, id: type });
    if (!map) throw new Error('no visual returned');
    const entries = map instanceof Map ? map : new Map(Object.entries(map));
    manifest.push(await exportMap(entries, path.join(propDir, `${type}.glb`), `prop-${type}`));
  }
} catch (err) {
  fail('props', err);
}

fs.writeFileSync(path.join(modelsDir, 'manifest.json'), JSON.stringify({ baked: new Date().toISOString(), models: manifest }, null, 2));
console.log(`\nbaked ${manifest.length} models into ouch-godot/models/`);
