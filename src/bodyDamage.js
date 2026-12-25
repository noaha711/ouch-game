// Damage you can see on the body.
//
// Every merged character part carries its own vertex-colour buffer (see
// mergeCharacter.js), so a bruise is a colour and not a decal: it cannot slide
// off a moving limb, it costs no draw call, and it survives the ragdoll folding
// the body over a crate. A hit darkens the part it landed on toward a bruise
// tone, blotchy per vertex; the whole body also picks up road grime as the
// launch goes on.
//
// Skinned heroes (the GLB flyers) use the same idea on their per-vertex colour
// attribute. Their skin weights tell us which bone owns each vertex, so a hit
// on the torso paints only the torso-weighted vertices and the bruise follows
// the body region as the skeleton moves. The cached GLB geometry and material
// are shared with the gallery and later runs, so binding clones both for the
// live gameplay instance before writing any colours.

import * as THREE from 'three';

// A bruise is dark red-purple; road grime is a warm grey. Both are mixed in the
// working colour space the vertex colours already use.
const BRUISE = new THREE.Color(0x7a2f3c);
const GRIME = new THREE.Color(0x4a443c);

const lerp = (a, b, t) => a + (b - a) * t;

/** A stable 0..1 per vertex, so the blotches stay put between hits. */
function blotch(i) {
  const s = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return s - Math.floor(s);
}

export function createBodyDamage() {
  // bone/part name -> [{ mesh, base, masks }].  On the skinned hero the same
  // entry is listed under every bone name; its masks hold the per-bone weight.
  let parts = new Map();
  let amounts = new Map();   // part name -> 0..1 how bruised that part is
  let total = 0;             // 0..1 whole-body damage, drives the grime
  let hits = 0;
  let skinnedClones = [];

  function disposeSkinnedClones() {
    for (const c of skinnedClones) {
      if (c.geo && typeof c.geo.dispose === 'function') c.geo.dispose();
      if (c.mat && typeof c.mat.dispose === 'function') c.mat.dispose();
    }
    skinnedClones = [];
  }

  /** Wire the visible skinned hero without touching the cached GLB asset. */
  function bindSkinned(hero) {
    const skeleton = hero.skeleton || (hero.meshes[0] && hero.meshes[0].skeleton);
    if (!skeleton || !skeleton.bones) return false;
    const boneIndex = new Map();
    skeleton.bones.forEach((b, i) => { if (b && b.name) boneIndex.set(b.name, i); });
    if (!boneIndex.size) return false;

    for (const mesh of hero.meshes || []) {
      if (!mesh || !mesh.isMesh || !mesh.geometry) continue;
      const sourceMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!sourceMat || sourceMat.transparent || (mesh.userData && mesh.userData.glow)) continue;

      // Clone geometry and material so the shared GLB asset stays untouched.
      const geo = mesh.geometry.clone();
      const count = geo.attributes.position ? geo.attributes.position.count : 0;
      if (!count) { geo.dispose(); continue; }
      let attr = geo.attributes.color;
      if (!attr || attr.count !== count || attr.itemSize !== 3) {
        attr = new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3);
        geo.setAttribute('color', attr);
        attr.needsUpdate = true;
      }
      const base = Float32Array.from(attr.array);
      const mat = sourceMat.clone();
      mat.vertexColors = true;
      mat.needsUpdate = true;
      const oldGeo = mesh.geometry;
      const oldMat = mesh.material;
      mesh.geometry = geo;
      mesh.material = mat;
      skinnedClones.push({ geo, mat, mesh, oldGeo, oldMat });

      // Per-bone ownership masks from the skin indices and weights.
      const skinIndex = geo.attributes.skinIndex;
      const skinWeight = geo.attributes.skinWeight;
      const masks = new Map();
      if (skinIndex && skinWeight) {
        const ia = skinIndex.array;
        const wa = skinWeight.array;
        for (const [name, boneIdx] of boneIndex) {
          const mask = new Float32Array(count);
          for (let i = 0; i < count; i += 1) {
            let m = 0;
            const o = i * 4;
            for (let k = 0; k < 4; k += 1) {
              if (ia[o + k] === boneIdx) m += wa[o + k];
            }
            mask[i] = m > 1 ? 1 : m;
          }
          masks.set(name, mask);
        }
      }

      const entry = { mesh, base, masks };
      for (const name of boneIndex.keys()) {
        if (!parts.has(name)) parts.set(name, []);
        parts.get(name).push(entry);
      }
    }
    return skinnedClones.length > 0;
  }

  /** Take a copy of every part's colours. Call after the flyer is built. */
  function bind(ragMeshes) {
    disposeSkinnedClones();
    parts = new Map();
    amounts = new Map();
    total = 0;
    hits = 0;
    if (!ragMeshes) return;
    const skinned = ragMeshes.userData && ragMeshes.userData.skinned;
    if (skinned && bindSkinned(skinned)) return;
    for (const [name, group] of ragMeshes) {
      const list = [];
      group.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        const attr = o.geometry.attributes.color;
        if (!attr) return;
        // the glasses are a glow piece, not skin: a bruise there reads as a bug
        if (o.userData.glow) return;
        list.push({ mesh: o, base: Float32Array.from(attr.array), masks: null });
      });
      if (list.length) parts.set(name, list);
    }
  }

  /** Repaint a merged (non-skinned) part from its base colours. */
  function paintMerged(name, entry) {
    const { mesh, base } = entry;
    const attr = mesh.geometry.attributes.color;
    if (!attr) return;
    const arr = attr.array;
    const amount = amounts.get(name) || 0;
    const grime = total * 0.22;
    const count = arr.length / 3;
    for (let i = 0; i < count; i += 1) {
      const n = blotch(i);
      const k = Math.min(0.5, amount * (0.22 + n * 0.75));
      const g = grime * (0.35 + n * 0.65);
      const o = i * 3;
      arr[o] = lerp(lerp(base[o], BRUISE.r, k), GRIME.r, g);
      arr[o + 1] = lerp(lerp(base[o + 1], BRUISE.g, k), GRIME.g, g);
      arr[o + 2] = lerp(lerp(base[o + 2], BRUISE.b, k), GRIME.b, g);
    }
    attr.needsUpdate = true;
  }

  /**
   * Repaint one skinned mesh. Every vertex takes the strongest damage of any
   * hit region that owns it, weighted by its skin weights, plus whole-body
   * grime. The colour lives on the vertex, so the bruise moves with the limb.
   */
  function paintSkinned(entry) {
    const { mesh, base, masks } = entry;
    const attr = mesh.geometry.attributes.color;
    if (!attr) return;
    const arr = attr.array;
    const count = attr.count;
    const grime = total * 0.22;
    const active = [];
    for (const [name, amt] of amounts) {
      const mm = masks && masks.get(name);
      if (mm && amt > 0) active.push({ mask: mm, amt });
    }
    for (let i = 0; i < count; i += 1) {
      const n = blotch(i);
      let dmg = 0;
      for (const a of active) {
        const v = a.amt * a.mask[i];
        if (v > dmg) dmg = v;
      }
      // 0.22 floor gives the whole region a base mark; blotch modulates it.
      const k = Math.min(0.55, dmg * (0.22 + n * 0.75));
      const g = grime * (0.35 + n * 0.65);
      const o = i * 3;
      arr[o] = lerp(lerp(base[o], BRUISE.r, k), GRIME.r, g);
      arr[o + 1] = lerp(lerp(base[o + 1], BRUISE.g, k), GRIME.g, g);
      arr[o + 2] = lerp(lerp(base[o + 2], BRUISE.b, k), GRIME.b, g);
    }
    attr.needsUpdate = true;
  }

  function repaint() {
    const skinnedDone = new Set();
    for (const [name, list] of parts) {
      for (const entry of list) {
        if (entry.masks) {
          if (!skinnedDone.has(entry)) { paintSkinned(entry); skinnedDone.add(entry); }
        } else {
          paintMerged(name, entry);
        }
      }
    }
  }

  /**
   * A hit landed on `partName`. `rank` is the impact rank 0..3, so a heavy one
   * marks the body more than a scrape. Returns the part's new damage, 0..1.
   */
  function hit(partName, rank = 1) {
    if (!parts.has(partName)) return 0;
    const r = Math.max(0, Math.min(3, Number(rank) || 0));
    const before = amounts.get(partName) || 0;
    const after = Math.min(1, before + 0.14 + r * 0.13);
    amounts.set(partName, after);
    total = Math.min(1, total + 0.035 + r * 0.04);
    hits += 1;
    repaint();
    return after;
  }

  /** Drop the per-instance skinned clones before their source asset is released. */
  function unbind() {
    disposeSkinnedClones();
    parts = new Map();
    amounts = new Map();
    total = 0;
    hits = 0;
  }

  /** Put the body back the way it was built. */
  function reset() {
    for (const [, list] of parts) {
      for (const { mesh, base } of list) {
        const attr = mesh.geometry.attributes.color;
        if (!attr) continue;
        attr.array.set(base);
        attr.needsUpdate = true;
      }
    }
    amounts = new Map();
    total = 0;
    hits = 0;
  }

  return {
    bind,
    unbind,
    hit,
    reset,
    level: () => total,
    state: () => ({
      total: +total.toFixed(2),
      hits,
      parts: [...amounts.entries()].map(([name, v]) => ({ name, amount: +v.toFixed(2) })),
      boundParts: parts.size,
      skinnedMeshes: skinnedClones.length,
    }),
  };
}
