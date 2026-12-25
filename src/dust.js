// Impact dust: a handful of soft billboard puffs, no physics bodies, pooled so a
// busy turn never allocates. Cheap enough to fire on every solid hit.
import * as THREE from 'three';

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const WHITE = new THREE.Color(0xffffff);

// dust always reads light, whatever colour the prop is: a grey crate and a red car
// both throw pale grit, not paint
export function createDust(scene, { max = 48, tint = 0.42, peak = 0.72 } = {}) {
  const map = softDot();
  const pool = [];
  for (let i = 0; i < max; i += 1) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 })
    );
    sprite.visible = false;
    sprite.frustumCulled = false;
    scene.add(sprite);
    pool.push({ sprite, life: 0, ttl: 1, vel: { x: 0, y: 0, z: 0 }, size0: 0.4, grow: 1 });
  }
  let next = 0;

  /**
   * Fire a puff: `count` soft blobs drifting out from a point. Colours come from the
   * prop so a brick wall and a crate dust differently.
   */
  function puff(pos, { color = 0xc9c3b6, count = 5, size = 0.5, speed = 2.4, life = 0.5, up = 1.1 } = {}) {
    for (let i = 0; i < count; i += 1) {
      const p = pool[next];
      next = (next + 1) % pool.length;
      const a = Math.random() * Math.PI * 2;
      const out = speed * (0.4 + Math.random() * 0.8);
      p.vel.x = Math.cos(a) * out;
      p.vel.y = up * (0.5 + Math.random());
      p.vel.z = Math.sin(a) * out;
      p.ttl = life * (0.75 + Math.random() * 0.5);
      p.life = p.ttl;
      p.size0 = size * (0.6 + Math.random() * 0.7);
      p.grow = 1.6 + Math.random() * 0.9;
      p.sprite.position.set(
        pos.x + Math.cos(a) * 0.12,
        pos.y + (Math.random() - 0.5) * 0.2,
        pos.z + Math.sin(a) * 0.12
      );
      p.sprite.material.color.setHex(color).lerp(WHITE, tint * (0.82 + Math.random() * 0.32));
      // a little rotation stops a burst reading as four identical puffs
      p.sprite.material.rotation = Math.random() * Math.PI * 2;
      p.sprite.material.opacity = peak * (0.82 + Math.random() * 0.22);
      p.sprite.scale.setScalar(p.size0);
      p.sprite.visible = true;
    }
  }

  function update(dt) {
    for (const p of pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        p.sprite.material.opacity = 0;
        continue;
      }
      const t = 1 - p.life / p.ttl;
      p.sprite.position.x += p.vel.x * dt;
      p.sprite.position.y += p.vel.y * dt;
      p.sprite.position.z += p.vel.z * dt;
      p.vel.x *= 0.92;
      p.vel.z *= 0.92;
      p.vel.y = p.vel.y * 0.94 - 0.5 * dt;
      p.sprite.scale.setScalar(p.size0 * (1 + t * p.grow));
      p.sprite.material.opacity = peak * (1 - t) * (1 - t);
    }
  }

  function clear() {
    for (const p of pool) {
      p.life = 0;
      p.sprite.visible = false;
      p.sprite.material.opacity = 0;
    }
  }

  return { puff, update, clear };
}
