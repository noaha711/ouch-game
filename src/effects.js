// Phase 12 impact FX: soft shockwave rings, grit sparks and ground scuffs.
// Everything is pooled and drawn from sprite billboards, so a busy launch costs a
// handful of extra draw calls and no physics bodies. Nothing here decides gameplay:
// it is told where an impact happened and how hard, and draws it.
import * as THREE from 'three';

function glowTexture(inner, edge) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(255,255,255,${inner})`);
  grad.addColorStop(0.35, `rgba(255,255,255,${inner * 0.55})`);
  grad.addColorStop(1, `rgba(255,255,255,${edge})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** A hollow ring that reads as a shock front rather than a ball of light. */
function ringTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(0.66, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.78, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const WHITE = new THREE.Color(0xffffff);

/**
 * @param scene   the world
 * @param dust    optional dust pool, so an impact throws grit as well as light
 */
export function createEffects(scene, { dust = null } = {}) {
  const dotMap = glowTexture(0.95, 0);
  const ringMap = ringTexture();

  const rings = [];
  for (let i = 0; i < 10; i += 1) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: ringMap,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
      })
    );
    sprite.visible = false;
    sprite.frustumCulled = false;
    scene.add(sprite);
    rings.push({ sprite, life: 0, ttl: 1, grow: 2, peak: 0.5, base: 0.5 });
  }
  let nextRing = 0;

  const sparks = [];
  for (let i = 0; i < 26; i += 1) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: dotMap,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
      })
    );
    sprite.visible = false;
    sprite.frustumCulled = false;
    scene.add(sprite);
    sparks.push({ sprite, life: 0, ttl: 0.4, vel: { x: 0, y: 0, z: 0 }, size: 0.2 });
  }
  let nextSpark = 0;

  /** Expand and fade a soft ring where something hit something. */
  function shockwave(pos, { radius = 0.7, grow = 2.6, life = 0.38, color = 0xfff1d2, peak = 0.55 } = {}) {
    const r = rings[nextRing];
    nextRing = (nextRing + 1) % rings.length;
    r.sprite.position.set(pos.x, pos.y, pos.z);
    r.sprite.material.color.setHex(color);
    r.sprite.material.opacity = peak;
    r.sprite.scale.setScalar(radius);
    r.base = radius;
    r.grow = grow;
    r.peak = peak;
    r.ttl = life;
    r.life = life;
    r.sprite.visible = true;
  }

  /** A few bright grit specks thrown out of a break. Cheap and short-lived. */
  function grit(pos, { count = 6, color = 0xffd7a0, speed = 3.4, up = 2.4, size = 0.13, life = 0.42 } = {}) {
    for (let i = 0; i < count; i += 1) {
      const s = sparks[nextSpark];
      nextSpark = (nextSpark + 1) % sparks.length;
      const a = Math.random() * Math.PI * 2;
      const out = speed * (0.4 + Math.random() * 0.9);
      s.vel.x = Math.cos(a) * out;
      s.vel.z = Math.sin(a) * out;
      s.vel.y = up * (0.5 + Math.random());
      s.ttl = life * (0.7 + Math.random() * 0.6);
      s.life = s.ttl;
      s.size = size * (0.7 + Math.random() * 0.7);
      s.sprite.position.set(
        pos.x + (Math.random() - 0.5) * 0.16,
        pos.y + (Math.random() - 0.5) * 0.16,
        pos.z + (Math.random() - 0.5) * 0.16
      );
      s.sprite.material.color.setHex(color);
      s.sprite.material.opacity = 0.9;
      s.sprite.scale.setScalar(s.size);
      s.sprite.visible = true;
    }
  }

  /**
   * The one call the game makes for a collision. `rank` comes straight from the
   * impact tiers: 1 medium, 2 heavy, 3 extreme. Tint follows the object that was
   * hit, so brick dusts warm and glass dusts cool.
   */
  function impact(pos, { rank = 1, strength = 1, color = 0xc9c3b6, ground = false } = {}) {
    const at = { x: pos.x, y: pos.y + 0.05, z: pos.z };
    if (dust) {
      dust.puff(
        { x: at.x, y: at.y, z: at.z },
        {
          color,
          count: 3 + rank * 2,
          size: 0.28 + rank * 0.1,
          speed: 1.6 + rank * 0.6,
          life: 0.32 + rank * 0.08,
          up: ground ? 0.7 : 1.1,
        }
      );
      // a low ring of grit at ground level sells the weight of the hit
      if (ground || rank >= 2) {
        const n = 4 + rank;
        for (let i = 0; i < n; i += 1) {
          const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
          dust.puff(
            { x: at.x + Math.cos(a) * 0.34, y: at.y, z: at.z + Math.sin(a) * 0.34 },
            { color, count: 1, size: 0.22 + rank * 0.06, speed: 2.2 + rank * 0.5, life: 0.34, up: 0.5 }
          );
        }
      }
    }
    if (rank >= 2) {
      shockwave(at, {
        radius: 0.42 + rank * 0.22,
        grow: 1.8 + rank * 0.7,
        life: 0.3 + rank * 0.05,
        peak: 0.34 + rank * 0.07,
        color: rank >= 3 ? 0xffdca6 : 0xf2ead9,
      });
    }
    if (rank >= 3) {
      grit(at, { count: 5, color: 0xffe6bb, speed: 2.6, up: 2.2, size: 0.1, life: 0.3 });
    }
  }

  /** A destructible coming apart: bigger ring, coloured grit, and a puff of its own dust. */
  function shatter(pos, { strength = 1, color = 0xc7bda9, glass = false, count = 10 } = {}) {
    const rank = strength >= 1.5 ? 3 : 2;
    shockwave({ x: pos.x, y: pos.y + 0.15, z: pos.z }, {
      radius: 0.5 + Math.min(1.4, strength) * 0.5,
      grow: 2.2 + Math.min(1.6, strength),
      life: 0.42,
      peak: 0.4,
      color: glass ? 0xd8f2ff : 0xffe2b8,
    });
    if (dust) {
      dust.puff(
        { x: pos.x, y: pos.y + 0.25, z: pos.z },
        {
          color,
          count: 6 + Math.round(count * 0.4),
          size: 0.4 + rank * 0.08,
          speed: 2.1 + strength * 0.8,
          life: 0.5,
          up: 1.3,
        }
      );
    }
    grit(
      { x: pos.x, y: pos.y + 0.2, z: pos.z },
      {
        count: glass ? 10 : 7,
        color: glass ? 0xd6f1ff : 0xf0d7b4,
        speed: glass ? 4.2 : 3.2,
        up: glass ? 3.2 : 2.6,
        size: glass ? 0.1 : 0.12,
        life: 0.4,
      }
    );
  }

  /** A thin trail of grit behind a body skimming the road at speed. */
  function trail(pos, { color = 0x9b958a, size = 0.24 } = {}) {
    if (!dust) return;
    dust.puff(
      { x: pos.x, y: pos.y, z: pos.z },
      { color, count: 1, size, speed: 1.1, life: 0.34, up: 0.45 }
    );
  }

  function update(dt) {
    for (const r of rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.sprite.visible = false;
        r.sprite.material.opacity = 0;
        continue;
      }
      const t = 1 - r.life / r.ttl;
      r.sprite.scale.setScalar(r.base * (1 + t * r.grow));
      r.sprite.material.opacity = r.peak * (1 - t) * (1 - t);
    }

    for (const s of sparks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.sprite.visible = false;
        s.sprite.material.opacity = 0;
        continue;
      }
      const t = 1 - s.life / s.ttl;
      s.sprite.position.x += s.vel.x * dt;
      s.sprite.position.y += s.vel.y * dt;
      s.sprite.position.z += s.vel.z * dt;
      s.vel.x *= 0.9;
      s.vel.z *= 0.9;
      s.vel.y -= 9 * dt;
      s.sprite.material.opacity = 0.9 * (1 - t);
      s.sprite.scale.setScalar(s.size * (1 - t * 0.45));
    }
  }

  function clear() {
    for (const r of rings) {
      r.life = 0;
      r.sprite.visible = false;
      r.sprite.material.opacity = 0;
    }
    for (const s of sparks) {
      s.life = 0;
      s.sprite.visible = false;
      s.sprite.material.opacity = 0;
    }
  }

  return { impact, shatter, shockwave, grit, trail, update, clear };
}
