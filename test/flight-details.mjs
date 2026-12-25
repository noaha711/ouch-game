// Phase 01 rig check: every helper bone of every flyer must follow the physics
// driver that owns it. The real GLB skeleton data (joint names, rest
// translations and inverse bind matrices) is rebuilt into a flat Three.js rig,
// bound with bindFlightDetails, then posed like a flying ragdoll.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { bindFlightDetails, flightDetailParents } from '../src/bindFlightDetails.js';
import { PART_DEFS } from '../src/ragdoll.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks += 1; };

const IDS = [
  'noah', 'chrome-reaper', 'dusty-drifter', 'emerald-ace', 'viper-vale', 'jungle-jinx',
  'jack-crash', 'riot-rex', 'crash-nurse', 'midnight-mercy', 'bonehead',
  'captain-catastrophe', 'nine-to-five', 'throttle', 'castaway', 'vacation-disaster',
  'marisol-vega', 'vesper-hex', 'simone-sparks',
  'zina-torque', 'ines-mare', 'ruby-encore',
];
const VOLUME_TWO = new Set(['zina-torque', 'ines-mare', 'ruby-encore']);
const DRIVER_NAMES = PART_DEFS.map((p) => p.name);

function readGlb(id) {
  const file = id === 'noah' ? 'noah-hero.glb' : `${id}-hero.glb`;
  const dir = VOLUME_TWO.has(id) ? path.join('public', 'models', 'v2') : path.join('public', 'models');
  const buf = readFileSync(path.join(ROOT, dir, file));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const skin = gltf.skins[0];
  const ibmAcc = gltf.accessors[skin.inverseBindMatrices];
  const ibmView = gltf.bufferViews[ibmAcc.bufferView];
  const ibmOff = binStart + (ibmView.byteOffset || 0) + (ibmAcc.byteOffset || 0);
  const boneInverses = [];
  for (let j = 0; j < ibmAcc.count; j += 1) {
    const m = new THREE.Matrix4();
    const arr = [];
    for (let k = 0; k < 16; k += 1) arr.push(buf.readFloatLE(ibmOff + j * 64 + k * 4));
    m.fromArray(arr);
    boneInverses.push(m);
  }
  const nodes = skin.joints.map((i) => gltf.nodes[i]);
  return { gltf, nodes, boneInverses };
}

function buildActor(id) {
  const { nodes, boneInverses } = readGlb(id);
  const root = new THREE.Group();
  root.name = 'root';
  const bones = new Map();
  const list = [];
  for (const node of nodes) {
    const bone = new THREE.Bone();
    bone.name = node.name;
    const t = node.translation || [0, 0, 0];
    bone.position.set(t[0], t[1], t[2]);
    if (node.scale) bone.scale.set(node.scale[0], node.scale[1], node.scale[2]);
    root.add(bone);
    bones.set(node.name, bone);
    list.push(bone);
  }
  const skeleton = new THREE.Skeleton(list, boneInverses);
  root.updateMatrixWorld(true);
  return { id, root, bones, skeleton, meshes: [] };
}

function skinMatrix(bone, skeleton, name) {
  const i = skeleton.bones.findIndex((b) => b.name === name);
  return new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[i]);
}

const maxDiff = (a, b) => {
  let d = 0;
  for (let i = 0; i < 16; i += 1) d = Math.max(d, Math.abs(a.elements[i] - b.elements[i]));
  return d;
};

for (const id of IDS) {
  const actor = buildActor(id);
  const restDriver = new Map(DRIVER_NAMES.map((n) => [n, actor.bones.get(n).position.clone()]));
  const helpers = [...actor.bones.keys()].filter((n) => !DRIVER_NAMES.includes(n));
  const parents = flightDetailParents(actor);
  const bound = bindFlightDetails(actor);
  ok(bound === parents.size, `${id}: bound ${bound} helpers, expected ${parents.size}`);
  ok(helpers.filter((n) => n !== 'crate').every((n) => parents.has(n)), `${id}: every helper except the showcase crate has a driver`);
  for (const n of DRIVER_NAMES) {
    const b = actor.bones.get(n);
    ok(b.parent === actor.root, `${id}: driver ${n} stays a root bone`);
    ok(b.position.distanceTo(restDriver.get(n)) < 1e-9, `${id}: driver ${n} keeps its rest position`);
  }
  const crate = actor.bones.get('crate');
  if (crate) ok(crate.parent === actor.root, `${id}: showcase crate stays unbound on the root`);

  // rest pose: the follower deforms exactly like its driver
  for (const [name, driver] of parents) {
    const f = actor.bones.get(name);
    ok(f.parent === actor.bones.get(driver), `${id}: ${name} hangs off ${driver}`);
    const d = maxDiff(skinMatrix(f, actor.skeleton, name), skinMatrix(actor.bones.get(driver), actor.skeleton, driver));
    ok(d < 1e-6, `${id}: rest skin matrix ${name} matches ${driver} (diff ${d})`);
  }
  // each foot sits on the shin's ankle pivot (0, -0.19, 0)
  for (const [suffix, driver] of [['L', 'shinL'], ['R', 'shinR']]) {
    const shin = actor.bones.get(driver);
    const foot = actor.bones.get('foot' + suffix);
    const ankle = new THREE.Vector3(0, -0.19, 0).applyMatrix4(shin.matrixWorld);
    const footPos = new THREE.Vector3().setFromMatrixPosition(foot.matrixWorld);
    ok(ankle.distanceTo(footPos) <= 0.01, `${id}: foot${suffix} centre sits on shin${suffix} ankle at rest (${(ankle.distanceTo(footPos) * 100).toFixed(3)} cm)`);
  }

  // flight pose: rotate and move each driver like a ragdoll in flight
  const q = new THREE.Quaternion();
  DRIVER_NAMES.forEach((n, i) => {
    const b = actor.bones.get(n);
    q.setFromEuler(new THREE.Euler(0.6 + i * 0.37, -0.4 + i * 0.21, 0.5 - i * 0.29, 'XYZ'));
    b.quaternion.copy(q);
    b.position.set(restDriver.get(n).x + Math.sin(i * 1.3) * 2.4, restDriver.get(n).y + 1.7 + Math.cos(i * 0.9) * 0.8, restDriver.get(n).z + Math.sin(i * 0.7) * 3.1);
  });
  actor.root.updateMatrixWorld(true);
  actor.skeleton.update();
  let worstSkin = 0;
  for (const [name, driver] of parents) {
    const f = actor.bones.get(name);
    const d = maxDiff(skinMatrix(f, actor.skeleton, name), skinMatrix(actor.bones.get(driver), actor.skeleton, driver));
    worstSkin = Math.max(worstSkin, d);
    ok(d < 1e-5, `${id}: in flight skin matrix ${name} matches ${driver} (diff ${d})`);
  }
  let worstFoot = 0;
  for (const [suffix, driver] of [['L', 'shinL'], ['R', 'shinR']]) {
    const shin = actor.bones.get(driver);
    const foot = actor.bones.get('foot' + suffix);
    const ankle = new THREE.Vector3(0, -0.19, 0).applyMatrix4(shin.matrixWorld);
    const footPos = new THREE.Vector3().setFromMatrixPosition(foot.matrixWorld);
    const err = ankle.distanceTo(footPos);
    worstFoot = Math.max(worstFoot, err);
    ok(err <= 0.01, `${id}: in flight foot${suffix} stays within 1 cm of the shin ankle (${(err * 100).toFixed(3)} cm)`);
  }
  // a second call must not disturb the rig
  const before = actor.bones.get('footL').matrixWorld.clone();
  ok(bindFlightDetails(actor) === 0, `${id}: binding is idempotent`);
  ok(maxDiff(before, actor.bones.get('footL').matrixWorld) < 1e-9, `${id}: second call leaves the foot matrix alone`);
  console.log(`${id}: ${bound} helpers bound, worst skin diff ${worstSkin.toExponential(2)}, worst foot error ${(worstFoot * 100).toFixed(4)} cm`);
}

/* runtime wiring: gameplay clones only */
const mainSrc = readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8');
const heroSrc = readFileSync(path.join(ROOT, 'src', 'skinnedHero.js'), 'utf8');
const menuSrc = readFileSync(path.join(ROOT, 'src', 'menu.js'), 'utf8');
const studioSrc = readFileSync(path.join(ROOT, 'src', 'studio.js'), 'utf8');
ok(/import \{ bindFlightDetails \} from '\.\/bindFlightDetails\.js'/.test(mainSrc), 'gameplay imports bindFlightDetails');
ok(/if \(heroSkinned\) bindFlightDetails\(heroSkinned\);/.test(mainSrc), 'gameplay binds every fresh skinned clone');
const start = mainSrc.indexOf('function applyHeroCharacter');
const end = mainSrc.indexOf('/* ---------------------------------------------------------------- physics */', start);
const fn = mainSrc.slice(start, end);
const bindAt = fn.indexOf('bindFlightDetails(heroSkinned)');
ok(bindAt > 0 && bindAt < fn.indexOf('bodyDamage.bind(ragMeshes)'), 'binding runs before injury binding');
ok(bindAt < fn.indexOf('if (place) syncMeshes();', bindAt), 'binding runs before the first physics sync');
ok(!/bindFlightDetails/.test(heroSrc), 'shared template builder does not bind (previews stay flat)');
ok(!/bindFlightDetails/.test(menuSrc), 'Gallery and Choose Your Flyer previews stay flat');
ok(!/bindFlightDetails/.test(studioSrc), 'studio previews stay flat');

console.log(`flight details: ${checks} checks passed across ${IDS.length} flyers`);
