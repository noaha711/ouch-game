// Small throwaway physics chunks: shattered glass, billboard boards, helicopter
// wreckage. Phase 17 pools meshes, materials and rigid bodies, and sleeps chunks
// that settle or fall far outside the action.
import * as THREE from 'three';

const WORLD_GROUP = 0x00010007;
const GEO = new THREE.BoxGeometry(1, 1, 1);
const PARK = { x: 0, y: -200, z: 0 };

export function createDebris(RAPIER, world, scene, { max = 140, onSpawn, onRemove } = {}) {
  const items = [];
  const meshPool = [];
  const materialPool = new Map();
  const bodyPool = new Map();
  let limit = max;

  function poolMaterial(material, key) {
    if (!key) return;
    let list = materialPool.get(key);
    if (!list) materialPool.set(key, (list = []));
    if (list.length < 48) list.push(material);
    else material.dispose?.();
  }

  function takeMaterial(baseColor) {
    const base = new THREE.Color(baseColor);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const variant = Math.floor(Math.random() * 3);
    const key = `${baseColor}:${variant}`;
    let list = materialPool.get(key);
    if (!list) materialPool.set(key, (list = []));
    const mat = list.pop();
    if (mat) return { material: mat, key };
    const light = [0.88, 0.96, 1.08][variant];
    const color = new THREE.Color().setHSL(
      hsl.h,
      Math.min(1, hsl.s * (0.9 + variant * 0.05)),
      Math.min(1, Math.max(0, hsl.l * light)),
    );
    return { material: new THREE.MeshLambertMaterial({ color }), key };
  }

  function takeMesh(material) {
    const mesh = meshPool.pop() || new THREE.Mesh(GEO, material);
    mesh.material = material;
    mesh.visible = true;
    if (!mesh.parent) scene.add(mesh);
    return mesh;
  }

  function takeBody(size, opts, pos) {
    const key = `${size[0].toFixed(3)}|${size[1].toFixed(3)}|${size[2].toFixed(3)}`;
    let pool = bodyPool.get(key);
    if (!pool) bodyPool.set(key, (pool = []));
    let entry = pool.pop();
    const density = opts.density ?? 3;
    const friction = 0.7;
    const bounce = opts.bounce ?? 0.25;
    if (!entry) {
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(pos.x, pos.y, pos.z)
          .setLinearDamping(0.15)
          .setAngularDamping(0.35)
          .setCcdEnabled(false)
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2)
          .setDensity(density)
          .setFriction(friction)
          .setRestitution(bounce)
          .setCollisionGroups(WORLD_GROUP),
        body
      );
      entry = { body, collider };
    } else {
      entry.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      entry.collider.setEnabled(true);
      entry.collider.setDensity(density);
      entry.collider.setFriction(friction);
      entry.collider.setRestitution(bounce);
      entry.body.setTranslation(pos, true);
      entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      entry.body.wakeUp();
    }
    return { ...entry, key };
  }

  function parkBody(it) {
    it.collider.setEnabled(false);
    it.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
    it.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
    it.body.setTranslation(PARK, false);
    it.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
    it.body.sleep();
    let pool = bodyPool.get(it.sizeKey);
    if (!pool) bodyPool.set(it.sizeKey, (pool = []));
    if (pool.length < Math.max(16, limit * 2)) pool.push({ body: it.body, collider: it.collider });
    else world.removeRigidBody(it.body);
  }

  function drop(it) {
    scene.remove(it.mesh);
    if (onRemove) onRemove(it);
    // a billboard's tiles carry their own cloned texture: give it back
    if (it.ownMap) {
      it.material.map?.dispose?.();
      it.material.dispose?.();
    } else {
      poolMaterial(it.material, it.matKey);
    }
    // the mesh is a box and costs nothing to keep: pooling it avoids a new
    // object (and a new GPU buffer reference) for every one of a thousand chips
    if (meshPool.length < Math.max(16, limit)) {
      it.mesh.material = null;
      meshPool.push(it.mesh);
    }
    parkBody(it);
  }

  function spawn(pos, opts = {}) {
    if (items.length >= limit) drop(items.shift());
    // quantise chunk dimensions into 5 cm steps so pooled bodies of the same
    // bucket are reused instead of a fresh collider being built per splinter
    const raw = opts.size || [0.22, 0.22, 0.22];
    const size = raw.map((v) => Math.max(0.04, Math.round(v * 20) / 20));
    // each chunk gets a tone from a small pooled palette, so a broken crate is
    // a pile of boards rather than identical cubes, without a new material
    let material = opts.material || null;
    let matKey = null;
    if (!material) {
      const picked = takeMaterial(opts.color ?? 0xb9b3a5);
      material = picked.material;
      matKey = picked.key;
    }

    const mesh = takeMesh(material);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.position.set(pos.x, pos.y, pos.z);
    // small chips read by motion, not by their shadow: keeping them out of the
    // shadow pass saves a draw call per chunk when a crate comes apart
    mesh.castShadow = false;
    mesh.receiveShadow = false;

    const { body, collider, key: sizeKey } = takeBody(size, opts, pos);
    if (typeof body.recomputeMassPropertiesFromColliders === 'function') body.recomputeMassPropertiesFromColliders();
    if (opts.vel) body.setLinvel(opts.vel, true);
    if (opts.spin) {
      body.setAngvel(
        {
          x: (Math.random() - 0.5) * opts.spin,
          y: (Math.random() - 0.5) * opts.spin,
          z: (Math.random() - 0.5) * opts.spin,
        },
        true
      );
    }

    const item = {
      mesh,
      body,
      collider,
      sizeKey,
      life: opts.life ?? 9,
      material,
      matKey,
      ownMap: Boolean(opts.material && material.map),
      sleepT: 0,
    };
    items.push(item);
    if (onSpawn) onSpawn(item);
    return mesh;
  }

  /** a burst of same-size chunks flying out from a point */
  function burst(pos, opts = {}) {
    const count = opts.count ?? 8;
    const spread = opts.spread ?? 3.2;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const up = 1.4 + Math.random() * (opts.up ?? 3);
      const out = spread * (0.45 + Math.random() * 0.8);
      spawn(
        {
          x: pos.x + Math.cos(a) * 0.25,
          y: pos.y + (Math.random() - 0.5) * 0.4,
          z: pos.z + Math.sin(a) * 0.25,
        },
        {
          ...opts,
          vel: {
            x: Math.cos(a) * out + (opts.pushX || 0),
            y: up,
            z: Math.sin(a) * out + (opts.pushZ || 0),
          },
          spin: opts.spin ?? 9,
          size: opts.size ? opts.size.map((v) => v * (0.6 + Math.random() * 0.7)) : undefined,
        }
      );
    }
  }

  function update(dt = 1 / 60, focus = null) {
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const it = items[i];
      it.life -= dt;
      let gone = it.life <= 0;
      // a settled chip costs nothing to draw again, and its life is a timer
      if (!gone && !it.body.isSleeping()) {
        const t = it.body.translation();
        const r = it.body.rotation();
        it.mesh.position.set(t.x, t.y, t.z);
        it.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        if (t.y < -12) gone = true;
        if (!gone) {
          const v = it.body.linvel();
          const sp = Math.hypot(v.x, v.y, v.z);
          const far = focus
            && ((t.x - focus.x) * (t.x - focus.x) + (t.z - focus.z) * (t.z - focus.z)) > 65 * 65;
          if (sp < 0.14) {
            it.sleepT += dt;
            if ((far && it.sleepT > 0.3) || it.sleepT > 1.4) {
              it.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
              it.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
              it.body.sleep();
            }
          } else {
            it.sleepT = 0;
          }
        }
      }
      if (gone) {
        drop(it);
        items.splice(i, 1);
      }
    }
  }

  function clear() {
    for (const it of items) drop(it);
    items.length = 0;
    for (const list of bodyPool.values()) {
      for (const entry of list) world.removeRigidBody(entry.body);
    }
    bodyPool.clear();
  }

  /** Quality setting: half the wreckage pool on the performance preset. */
  function setLimit(n) {
    limit = Math.max(0, Math.min(max, n | 0));
    while (items.length > limit) drop(items.shift());
  }

  function stats() {
    let pooledBodies = 0;
    for (const list of bodyPool.values()) pooledBodies += list.length;
    let pooledMaterials = 0;
    for (const list of materialPool.values()) pooledMaterials += list.length;
    let sleeping = 0;
    for (const it of items) if (it.body.isSleeping()) sleeping += 1;
    return { active: items.length, sleeping, meshes: meshPool.length, bodies: pooledBodies, materials: pooledMaterials };
  }

  return { spawn, burst, update, clear, setLimit, count: () => items.length, stats };
}
