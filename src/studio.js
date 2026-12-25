// Character studio: one flyer, one camera, no game.
//
// A character overhaul needs a place to look at a character properly — the
// roster preview is a small canvas behind menu UI and gameplay only ever shows
// the hero at ten metres. This page renders the real buildFlyer() anatomy with
// the real lighting and surface, at a size where a face is actually a face.
//
//   /studio.html?char=noah&view=face
//   /studio.html?char=viper-vale&view=body&turn=0.6
//
// It only reads existing modules, so what it shows is exactly what the game
// draws. Nothing here ships in the game bundle.
import * as THREE from 'three';
import { buildFlyer, buildNoah, animateFace } from './noahModel.js';
import { dressCharacter } from './costume.js';
import { flattenCharacter } from './mergeCharacter.js';
import { initCharacterEnvironment, detectAtlasDevice } from './characterShading.js';
import { isMobileDevice } from './platform.js';
import { PART_DEFS } from './ragdoll.js';
import { CHARACTERS } from './characterCatalog.js';
import { buildPrototypeCharacter, PROTOTYPE_KINDS } from './prototypeCharacters.js';
import { preloadSkinnedHero, buildSkinnedHero, applySkinnedHeroPose, applyRigidHeroPose, skinnedHeroStats, isSkinnedHeroReady } from './skinnedHero.js';
import { createPerformanceController, performancePoseAt, hasPerformance, idlePoseFor, getPerformance } from './flyerPerformance.js';
import { applyPerformancePose } from './flyerPerformanceSolver.js';
import { npcIdentity, buildNpcVisual } from './npcCrowd.js';

const params = new URLSearchParams(location.search);
const charId = params.get('char') || 'noah';
const view = params.get('view') || 'body';
const proto = params.get('proto');
const pose = params.get('pose') || 'rest';
const npcIndex = params.get('npc');
if (proto === 'd') await preloadSkinnedHero('noah');
else if (!proto && npcIndex === null) {
  try { await preloadSkinnedHero(charId); } catch (err) { console.warn('skinned hero unavailable', err); }
}
const angle = params.get('angle') || 'front';
const turn = Number(params.get('turn') || { front: 0, three: 0.62, side: Math.PI / 2, back: Math.PI }[angle] || 0);

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const bgHex = params.get('bg');
scene.background = new THREE.Color(bgHex ? `#${String(bgHex).replace(/^#/, '')}` : 0x20252b);
initCharacterEnvironment(renderer);
detectAtlasDevice(renderer, { mobile: isMobileDevice() });

const camera = new THREE.PerspectiveCamera(view === 'face' ? 26 : 34, 1, 0.02, 30);

// the same three lights the game uses, so the surface reads the same way
scene.add(new THREE.HemisphereLight(0xdfefff, 0x2a3038, 2.1));
const key = new THREE.DirectionalLight(0xffeed2, 3.2);
key.position.set(2.6, 4.2, 3.4);
scene.add(key);
const rim = new THREE.DirectionalLight(0x8fb6ff, 2.4);
rim.position.set(-3.2, 2.4, -2.6);
scene.add(rim);
const fill = new THREE.DirectionalLight(0xbfd4e6, 0.9);
fill.position.set(-2.2, 1.2, 2.8);
scene.add(fill);

// a floor, so the character is standing in something rather than floating
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(12, 12),
  new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.95, metalness: 0 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.95;
scene.add(floor);

const character = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
const parts = PART_DEFS.map((p) => ({ name: p.name }));
let built;
const menuPreview = params.get('menu') === '1' || view === 'body';
if (npcIndex !== null) {
  built = buildNpcVisual(parts, npcIdentity(Number(npcIndex), 0, params.get('wardrobe')));
} else if (proto === 'd') {
  built = buildSkinnedHero(parts, 'noah');
} else if (proto) {
  built = buildPrototypeCharacter(parts, proto, { scope: 'hero', menuPreview });
} else if (isSkinnedHeroReady(charId)) {
  built = buildSkinnedHero(parts, charId);
} else if (charId === 'noah') {
  built = buildNoah(parts, { menuPreview });
  flattenCharacter(built);
} else {
  built = buildFlyer(parts, character, { menuPreview });
  dressCharacter(built, character);
  flattenCharacter(built);
}

const root = new THREE.Group();
root.rotation.y = turn;
scene.add(root);
const heroSkinned = built.userData && built.userData.skinned ? built.userData.skinned : null;
if (heroSkinned) {
  root.add(heroSkinned.root);
  applySkinnedHeroPose(heroSkinned, pose);
} else {
  for (const def of PART_DEFS) {
    const group = built.get(def.name);
    if (!group) continue;
    group.position.set(def.at.x, def.at.y, def.at.z);
    root.add(group);
  }
  // Action shots use one shared set of poses for every candidate so the five
  // models are compared in the same slingshot, flight and impact silhouettes.
  if (pose !== 'rest') applyRigidHeroPose(built, pose);
}
if (pose !== 'rest') floor.visible = false;

// Phase 3 performance viewer: `perf=<id>&pt=<seconds>` poses one exact moment;
// without `pt` the controller plays the clip live.  `view=grip|jaw` zooms in.
const perfId = params.get('perf') || null;
const perfT = params.get('pt');
const perfReduced = params.get('reduced') === '1';
let perfController = null;
if (heroSkinned && perfId && hasPerformance(perfId)) {
  if (perfT !== null && perfT !== '') {
    applyPerformancePose(heroSkinned, performancePoseAt(perfId, Number(perfT), { reduced: perfReduced }));
  } else {
    perfController = createPerformanceController(heroSkinned, perfId, { reducedMotion: perfReduced });
    perfController.play(params.get('source') || 'studio');
  }
}

const head = built.get('head');
const headY = PART_DEFS.find((p) => p.name === 'head').at.y;
if (heroSkinned && (view === 'grip' || view === 'jaw')) {
  heroSkinned.root.updateMatrixWorld(true);
  const focus = new THREE.Vector3();
  const bone = heroSkinned.bones.get(view === 'grip' ? 'wristR' : 'jaw');
  if (bone) bone.getWorldPosition(focus); else focus.set(0, 0.6, 0.1);
  if (view === 'grip') focus.add(new THREE.Vector3(0, -0.08, 0).applyQuaternion(root.quaternion));
  else focus.add(new THREE.Vector3(0, 0.02, 0).applyQuaternion(root.quaternion));
  const dist = Number(params.get('dist') || (view === 'grip' ? 0.95 : 0.8));
  const off = new THREE.Vector3(Math.sin(turn), 0.12, Math.cos(turn)).multiplyScalar(dist);
  camera.position.copy(focus).add(off);
  camera.lookAt(focus);
} else if (view === 'face') {
  camera.position.set(0, headY + 0.012, 0.78);
  camera.lookAt(0, headY, 0);
} else if (view === 'waist') {
  // upper-body framing: hair crown down to the hips, for front/side/three-quarter checks
  camera.position.set(0, 0.30, 1.65);
  camera.lookAt(0, 0.28, 0);
} else if (pose !== 'rest') {
  // wide enough for fully extended flight and impact limbs
  camera.position.set(0, 0.0, 3.95);
  camera.lookAt(0, -0.06, 0);
} else {
  // full body with headroom for the taller skinned candidate and all five builds
  const bodyDist = Number(params.get('dist') || 3.45);
  camera.position.set(0, 0.04, bodyDist);
  camera.lookAt(0, Number(params.get('look') || -0.05), 0);
}
camera.updateProjectionMatrix();

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const label = npcIndex !== null
  ? `CITIZEN ${npcIndex}`
  : proto === 'd' ? `PROTOTYPE D · ${(PROTOTYPE_KINDS.d || {}).name || 'Skinned hero'}`
  : proto ? `PROTOTYPE ${proto.toUpperCase()} · ${(PROTOTYPE_KINDS[proto] || {}).name || proto}` : character.name;
document.getElementById('tag').textContent = `${label} · ${view} · ${angle}${pose !== 'rest' ? ` · ${pose}` : ''}${perfId ? ` · ${perfId} @ ${perfT ?? 'live'}` : ''}`;

const still = params.get('still') === '1' && !perfController;
let lastFrame = performance.now();
function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!still) animateFace(head, now / 1000);
  if (perfController) perfController.update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

// handy for screenshots and debugging from the console
window.__studio = {
  renderer, scene, camera, root, built, head, character,
  heroSkinned, stats: heroSkinned ? skinnedHeroStats(charId) : null,
  setPose: (p) => applySkinnedHeroPose(heroSkinned, p),
  perfController,
  setPerformanceTime: (id, t, { reduced = false } = {}) => {
    if (perfController) { perfController.cancel('studio'); perfController = null; }
    applyPerformancePose(heroSkinned, performancePoseAt(id, Number(t), { reduced }));
    renderer.render(scene, camera);
  },
  // Measure the animated envelope in hero-root space across a whole clip
  // (+ the flyer's idle): used once at build time to fill performanceEnvelopes.js.
  measurePerformance: (id, { reduced = false, step = 1 / 30, includeIdle = true } = {}) => {
    const hero = heroSkinned;
    if (!hero) return null;
    const def = getPerformance(id);
    if (!def) return null;
    const v = new THREE.Vector3();
    const heroInv = new THREE.Matrix4();
    const mm = new THREE.Matrix4();
    const box = { xMin: 1e9, xMax: -1e9, yMin: 1e9, yMax: -1e9, zMin: 1e9, zMax: -1e9 };
    const perFrame = [];
    const measure = (label, t) => {
      hero.root.updateMatrixWorld(true);
      heroInv.copy(hero.root.matrixWorld).invert();
      const b = { xMin: 1e9, xMax: -1e9, yMin: 1e9, yMax: -1e9, zMin: 1e9, zMax: -1e9 };
      for (const mesh of hero.meshes) {
        mm.multiplyMatrices(heroInv, mesh.matrixWorld);
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i += 2) {
          v.fromBufferAttribute(pos, i);
          mesh.applyBoneTransform(i, v);
          v.applyMatrix4(mm);
          if (v.x < b.xMin) b.xMin = v.x; if (v.x > b.xMax) b.xMax = v.x;
          if (v.y < b.yMin) b.yMin = v.y; if (v.y > b.yMax) b.yMax = v.y;
          if (v.z < b.zMin) b.zMin = v.z; if (v.z > b.zMax) b.zMax = v.z;
        }
      }
      perFrame.push({ t: label, ...b });
      for (const k of Object.keys(box)) {
        if (k.endsWith('Min')) box[k] = Math.min(box[k], b[k]);
        else box[k] = Math.max(box[k], b[k]);
      }
    };
    const dur = reduced ? def.reduced.duration : def.duration;
    const scale = dur / def.duration;
    for (let t = 0; t <= def.duration + 1e-6; t += step) {
      const tt = Math.min(t, def.duration);
      applyPerformancePose(hero, performancePoseAt(id, tt, { reduced }));
      measure(Number((tt * scale).toFixed(4)), tt * scale);
    }
    if (includeIdle) {
      for (let t = 0; t <= 2.4; t += 0.3) {
        applyPerformancePose(hero, idlePoseFor(id, t, false));
        measure('idle', t);
      }
    }
    for (const k of Object.keys(box)) box[k] = Math.round(box[k] * 10000) / 10000;
    return { id, reduced, duration: dur, frames: perFrame.length, box, perFrame };
  },
};
