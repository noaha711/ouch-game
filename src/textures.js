// Procedural street ground: asphalt road, concrete pavements, grass verges.
// Drawn once into a canvas texture so there are no image assets to load.
import * as THREE from 'three';

const ROAD = { half: 4.3 };
// A proper city pavement: wide enough for lamp posts, tree pits, bikes and shopfronts.
const WALK = { inner: 4.3, outer: 12.4 };
// The cross street at the far end of the block, and its far kerb.
const CROSS = { x0: 50, x1: 58 };

function rnd(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/* ------------------------------------------------------------ texture budget */
/*
 * One budget for the whole page. Every tile is drawn from a canvas, so a source
 * is authored at full size and then cut to the size this device can carry:
 *
 *   high  1.0   a desktop: the full source, up to 2048
 *   mid   0.65  a tablet, or a laptop whose profile says so
 *   low   0.4   a phone: one third of the pixels of the desktop tile
 *
 * Nothing forces 4K: a 4096 tile is four times the memory of 2048 for a surface
 * that is seen from 40 m up, and the mip chain hides the difference long before
 * that. The size is rounded to a power of two so the mip chain stays clean, and
 * capped by the GPU's own limit.
 */
let TIER = 1;
let MAX_ANISO = 8;
const drawnCanvases = new Map();
const normalMaps = new Map();

export function setTextureTier(tier) {
  TIER = tier === 'low' ? 0.4 : tier === 'mid' ? 0.65 : 1;
}

export function textureTier() {
  return TIER >= 1 ? 'high' : TIER >= 0.6 ? 'mid' : 'low';
}

/** The card's own anisotropic limit, so a weak GPU is never asked for 16. */
export function setTextureAnisotropy(max) {
  MAX_ANISO = Math.max(1, Math.min(16, Math.round(max || 8)));
}

export function textureAnisotropy() {
  return MAX_ANISO;
}

/** The size a source of `size` pixels is drawn at on this device. */
export function tierSize(size) {
  const scaled = Math.max(64, size * TIER);
  const pow = 2 ** Math.round(Math.log2(scaled));
  return Math.min(2048, Math.max(64, pow));
}

/** A texture given its final settings: mipmaps, filtering, anisotropy, colour
 *  space and wrap. Every tile in the game goes through here. */
export function finishTexture(tex, { srgb = true, wrap = true } = {}) {
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if ('colorSpace' in tex) tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = MAX_ANISO;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * A tangent-space normal map derived from the brightness of a finished tile: a
 * Sobel edge over the luminance, at half the source size. It is generated, not
 * loaded, so it is original art by construction and costs one canvas per tile.
 * Bricks, paving, planks and aggregate all gain a lit edge from it under the
 * level's key light, with no change to the material class.
 */
export function reliefFrom(canvas, key, strength = 2.4) {
  if (!canvas || !canvas.width || typeof document === 'undefined') return null;
  const cacheKey = `${key}|${canvas.width}|${strength}`;
  const hit = normalMaps.get(cacheKey);
  if (hit) return hit;
  const S = Math.min(512, Math.max(96, Math.round(canvas.width / 2)));
  const src = document.createElement('canvas');
  src.width = S;
  src.height = S;
  const sg = src.getContext('2d');
  sg.drawImage(canvas, 0, 0, S, S);
  const data = sg.getImageData(0, 0, S, S).data;
  const out = document.createElement('canvas');
  out.width = S;
  out.height = S;
  const og = out.getContext('2d');
  const img = og.createImageData(S, S);
  const lum = (x, y) => {
    const i = ((((y % S) + S) % S) * S + (((x % S) + S) % S)) * 4;
    return (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255;
  };
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const dx = (lum(x + 1, y) - lum(x - 1, y)) * strength;
      const dy = (lum(x, y + 1) - lum(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const len = Math.hypot(nx, ny, 1) || 1;
      const i = (y * S + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  og.putImageData(img, 0, 0);
  const tex = finishTexture(new THREE.CanvasTexture(out), { srgb: false });
  normalMaps.set(cacheKey, tex);
  return tex;
}

/** Put the derived relief on the texture itself, so a material site only has to
 *  read `map.userData.normal` to gain it. */
function withRelief(tex, canvas, key, strength = 2.4) {
  const n = reliefFrom(canvas, key, strength);
  if (n) tex.userData.normal = n;
  return tex;
}

/** Draw a tile once per key and tier: the same colour asked for twice on one
 *  page paints one canvas, not two. */
function drawnCanvas(key, w, h, draw) {
  const fullKey = `${key}|${w}x${h}`;
  const hit = drawnCanvases.get(fullKey);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  drawnCanvases.set(fullKey, c);
  return c;
}

export function makeGroundTexture({ xMin = -13, xMax = 22, zMin = -11, zMax = 11 } = {}) {
  // ~18 px per metre over the whole block, capped at 2048 so a phone does not
  // pay ~20 MB of RGBA for road markings it only ever sees from 8 m up
  const W = Math.min(2048, Math.round((xMax - xMin) * 18));
  const H = Math.round((W * (zMax - zMin)) / (xMax - xMin));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const r = rnd(7);

  const px = (wx) => ((wx - xMin) / (xMax - xMin)) * W;
  const py = (wz) => ((wz - zMin) / (zMax - zMin)) * H;
  const sx = W / (xMax - xMin);
  const sy = H / (zMax - zMin);
  const band = (z0, z1) => [py(z0), (z1 - z0) * sy];

  // --- grass base
  g.fillStyle = '#4d6a3c';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 26000; i += 1) {
    const x = r() * W;
    const y = r() * H;
    const t = r();
    g.fillStyle = t > 0.55 ? `rgba(96,128,72,${0.25 + r() * 0.35})` : `rgba(52,74,42,${0.25 + r() * 0.35})`;
    g.fillRect(x, y, 1 + r() * 2, 1 + r() * 2);
  }
  for (let i = 0; i < 1800; i += 1) {
    const x = r() * W;
    const y = r() * H;
    g.strokeStyle = `rgba(126,158,96,${0.2 + r() * 0.3})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 4, y - 2 - r() * 3);
    g.stroke();
  }

  // --- broad tonal patches across the verge, so the grass is not one flat green
  for (let i = 0; i < 30; i += 1) {
    const x = r() * W;
    const y = r() * H;
    const rad = (4 + r() * 16) * sx;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    const pale = r() > 0.5;
    grad.addColorStop(0, pale ? 'rgba(128,156,96,0.18)' : 'rgba(52,74,42,0.2)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // worn dirt where feet cut the corners
  for (let i = 0; i < 14; i += 1) {
    const x = r() * W;
    const y = r() * H;
    g.fillStyle = `rgba(104,92,66,${0.1 + r() * 0.12})`;
    g.beginPath();
    g.ellipse(x, y, (0.6 + r() * 2.2) * sx, (0.4 + r() * 1.2) * sy, r() * 3, 0, Math.PI * 2);
    g.fill();
  }

  // --- pavements
  for (const [z0, z1] of [[-WALK.outer, -WALK.inner], [WALK.inner, WALK.outer]]) {
    const [top, hh] = band(z0, z1);
    g.fillStyle = '#8f949b';
    g.fillRect(0, top, W, hh);
    // each 2 m slab gets its own tone, so the paving reads as laid stone
    let slab = 0;
    for (let wx = xMin; wx < xMax; wx += 2, slab += 1) {
      const t = ((slab * 37) % 11) / 11;
      g.fillStyle = t > 0.5 ? `rgba(255,255,255,${0.02 + t * 0.045})` : `rgba(32,36,42,${0.02 + t * 0.06})`;
      g.fillRect(px(wx), top, 2 * sx, hh);
    }
    for (let i = 0; i < 9000; i += 1) {
      const x = r() * W;
      const y = top + r() * hh;
      g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.08})` : `rgba(30,34,40,${r() * 0.12})`;
      g.fillRect(x, y, 2, 2);
    }
    // hairline cracks crossing a few slabs, and a repaired strip at one end
    g.strokeStyle = 'rgba(44,48,54,0.4)';
    g.lineWidth = 1.4;
    for (let i = 0; i < 12; i += 1) {
      let x = r() * W;
      let y = top + r() * hh;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k += 1) {
        x += (r() - 0.5) * 26;
        y += (r() - 0.5) * 22;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    if (z0 > 0) {
      const rx = px(xMin + (xMax - xMin) * 0.62);
      g.fillStyle = 'rgba(118,124,132,0.55)';
      g.fillRect(rx, top + 4, 5.2 * sx, hh * 0.44);
      g.fillStyle = 'rgba(38,42,48,0.3)';
      g.fillRect(rx, top + 4 + hh * 0.44 - 2, 5.2 * sx, 2);
    }
    // weeds and moss in the joints
    for (let i = 0; i < 26; i += 1) {
      const x = px(xMin + Math.round(r() * (xMax - xMin) * 2) / 2);
      const y = top + (r() > 0.5 ? 2 : hh - 2) + (r() - 0.5) * 4;
      g.fillStyle = `rgba(92,118,66,${0.3 + r() * 0.35})`;
      g.fillRect(x, y, 1 + r() * 3, 1 + r() * 2);
    }
    // slab joints
    g.strokeStyle = 'rgba(48,52,58,0.55)';
    g.lineWidth = 2;
    for (let wx = xMin; wx <= xMax; wx += 2) {
      g.beginPath();
      g.moveTo(px(wx), top);
      g.lineTo(px(wx), top + hh);
      g.stroke();
    }
    g.strokeStyle = 'rgba(240,242,245,0.25)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, top + 2);
    g.lineTo(W, top + 2);
    g.stroke();
  }

  // --- asphalt
  {
    const [top, hh] = band(-ROAD.half, ROAD.half);
    g.fillStyle = '#3d4249';
    g.fillRect(0, top, W, hh);
    for (let i = 0; i < 24000; i += 1) {
      const x = r() * W;
      const y = top + r() * hh;
      const t = r();
      g.fillStyle = t > 0.6 ? `rgba(120,128,138,${r() * 0.2})` : `rgba(18,20,24,${r() * 0.25})`;
      g.fillRect(x, y, 1 + r() * 3, 1 + r() * 3);
    }
    // repair patches and stains
    for (let i = 0; i < 22; i += 1) {
      const x = r() * W;
      const y = top + r() * hh;
      g.fillStyle = `rgba(24,26,31,${0.1 + r() * 0.18})`;
      g.beginPath();
      g.ellipse(x, y, 20 + r() * 90, 12 + r() * 40, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // grit and cracks
    g.strokeStyle = 'rgba(20,22,26,0.5)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 40; i += 1) {
      let x = r() * W;
      let y = top + r() * hh;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 5; k += 1) {
        x += (r() - 0.5) * 30;
        y += (r() - 0.5) * 14;
        g.lineTo(x, y);
      }
      g.stroke();
    }

    // resurfacing: a darker trench with a tarred seam, and a couple of square patches
    const seamY = top + hh * 0.62;
    g.fillStyle = 'rgba(30,33,38,0.45)';
    g.fillRect(0, seamY, W, 0.34 * sy);
    g.strokeStyle = 'rgba(14,16,19,0.75)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, seamY);
    g.lineTo(W, seamY);
    g.stroke();
    for (let i = 0; i < 4; i += 1) {
      const bx = r() * W;
      const by = top + (0.12 + r() * 0.7) * hh;
      const bw = (1.2 + r() * 2.6) * sx;
      const bh = (0.6 + r() * 1.4) * sy;
      g.fillStyle = `rgba(${52 + r() * 16},${56 + r() * 16},${62 + r() * 14},0.55)`;
      g.fillRect(bx, by, bw, bh);
      g.strokeStyle = 'rgba(16,18,21,0.5)';
      g.lineWidth = 1.5;
      g.strokeRect(bx, by, bw, bh);
    }

    // tar snakes: long wandering repairs that follow the road, not random scratches
    g.strokeStyle = 'rgba(22,24,28,0.55)';
    g.lineWidth = 2.4;
    for (let i = 0; i < 7; i += 1) {
      let x = r() * W;
      let y = top + r() * hh;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 14; k += 1) {
        x += (0.9 + r() * 1.8) * sx;
        y += (r() - 0.5) * 0.22 * sy;
        g.lineTo(x, y);
      }
      g.stroke();
    }

    // potholes: a dark core with a ragged grit rim
    for (let i = 0; i < 5; i += 1) {
      const x = r() * W;
      const y = top + (0.15 + r() * 0.7) * hh;
      const rad = (0.18 + r() * 0.34) * sx;
      g.fillStyle = 'rgba(12,14,17,0.8)';
      g.beginPath();
      g.ellipse(x, y, rad, rad * 0.62, r() * 3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(122,128,136,0.28)';
      g.beginPath();
      g.ellipse(x - rad * 0.2, y - rad * 0.3, rad * 1.25, rad * 0.8, r() * 3, 0, Math.PI * 2);
      g.fill();
    }

    // oil drips down the middle of each lane
    for (let i = 0; i < 26; i += 1) {
      const x = r() * W;
      const y = top + hh * (0.18 + r() * 0.64);
      g.fillStyle = `rgba(10,12,15,${0.08 + r() * 0.14})`;
      g.beginPath();
      g.ellipse(x, y, (0.1 + r() * 0.34) * sx, (0.08 + r() * 0.22) * sy, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }

  // --- road markings
  const paint = (z, width, color, dash) => {
    const y = py(z) - (width * sy) / 2;
    g.fillStyle = color;
    if (!dash) {
      g.fillRect(0, y, W, width * sy);
      return;
    }
    const on = 2.2 * sx;
    const off = 2.2 * sx;
    for (let x = 0; x < W; x += on + off) g.fillRect(x, y, on, width * sy);
  };
  paint(0, 0.16, '#e3cf7c', true);
  paint(-3.95, 0.12, '#e8ecef', false);
  paint(3.95, 0.12, '#e8ecef', false);

  // worn look over the paint
  for (let i = 0; i < 2600; i += 1) {
    const x = r() * W;
    const y = py(-4.3) + r() * (8.6 * sy);
    g.fillStyle = `rgba(61,66,73,${r() * 0.5})`;
    g.fillRect(x, y, 1 + r() * 4, 1 + r() * 2);
  }

  // --- the cross street: asphalt laid over the pavement, with its own centre line
  {
    const left = px(CROSS.x0);
    const w = (CROSS.x1 - CROSS.x0) * sx;
    g.fillStyle = '#3d4249';
    g.fillRect(left, 0, w, H);
    for (let i = 0; i < 9000; i += 1) {
      const x = left + r() * w;
      const y = r() * H;
      const t = r();
      g.fillStyle = t > 0.6 ? `rgba(120,128,138,${r() * 0.2})` : `rgba(18,20,24,${r() * 0.25})`;
      g.fillRect(x, y, 1 + r() * 3, 1 + r() * 3);
    }
    // worn yellow centre line
    g.fillStyle = '#e3cf7c';
    for (let y = 0; y < H; y += 4.4 * sy) g.fillRect(left + w / 2 - 1.5, y, 3, 2.2 * sy);
    // kerbs down both sides of the junction
    g.fillStyle = '#b6bbc2';
    g.fillRect(left - 3, 0, 3, H);
    g.fillRect(left + w, 0, 3, H);
  }

  // --- zebra crossings: one at the shops, one before the junction
  const zebra = (startX) => {
    const [top, hh] = band(-ROAD.half, ROAD.half);
    g.fillStyle = 'rgba(238,241,244,0.88)';
    const barW = 0.55 * sx;
    const gap = 0.7 * sx;
    const x0 = px(startX);
    for (let i = 0; i < 5; i += 1) {
      g.fillRect(x0 + i * (barW + gap), top + 4, barW, hh - 8);
    }
  };
  zebra(11.4);
  zebra(46.2);

  // --- tyre polish down each lane, so the road reads as used
  for (const z of [-2.3, 2.3]) {
    for (const off of [-0.42, 0.42]) {
      const y = py(z + off) - 0.16 * sy;
      const grad = g.createLinearGradient(0, y - 7, 0, y + 7);
      grad.addColorStop(0, 'rgba(22,24,28,0)');
      grad.addColorStop(0.5, 'rgba(22,24,28,0.3)');
      grad.addColorStop(1, 'rgba(22,24,28,0)');
      g.fillStyle = grad;
      g.fillRect(0, y - 7, W, 14);
    }
  }

  // --- gutters: the strip of road that never gets swept
  for (const z of [-ROAD.half + 0.22, ROAD.half - 0.22]) {
    g.fillStyle = 'rgba(18,20,24,0.3)';
    g.fillRect(0, py(z) - 0.22 * sy, W, 0.44 * sy);
  }

  // --- stop lines, arrows and give-way bars at the junction
  const bar = (wx, z0, z1, w = 0.42) => {
    g.fillStyle = 'rgba(234,238,241,0.9)';
    g.fillRect(px(wx), py(Math.min(z0, z1)), w * sx, Math.abs(z1 - z0) * sy);
  };
  bar(47.2, 0.35, 4.15);
  bar(60.6, -4.15, -0.35);
  bar(50.3, -7.2, -7.2 + 0.42, 3.6); // cross traffic, laid across the side street
  bar(53.9, 7.2 - 0.42, 7.2, 3.6);

  const arrow = (wx, wz, dir) => {
    const x = px(wx);
    const y = py(wz);
    g.fillStyle = 'rgba(234,238,241,0.85)';
    g.fillRect(x - 0.15 * sx, y - 0.14 * sy, 2.2 * sx * dir, 0.28 * sy);
    g.beginPath();
    const tipX = x + 2.6 * sx * dir;
    const baseX = x + 2.1 * sx * dir;
    g.moveTo(tipX, y);
    g.lineTo(baseX, y - 0.62 * sy);
    g.lineTo(baseX, y + 0.62 * sy);
    g.closePath();
    g.fill();
  };
  arrow(43.6, 2.3, 1);
  arrow(64.2, -2.3, -1);

  // --- tactile paving where the zebras meet the pavement
  const tactile = (startX) => {
    const left = px(startX) - 0.55 * sx;
    const wide = 4.3 * sx;
    for (const z of [WALK.inner + 0.62, -WALK.inner - 0.62]) {
      const y = py(z);
      g.fillStyle = 'rgba(186,160,78,0.85)';
      g.fillRect(left, y - 0.62 * sy, wide, 1.24 * sy);
      g.fillStyle = 'rgba(255,241,192,0.5)';
      for (let i = 0; i < 26; i += 1) {
        for (let j = 0; j < 5; j += 1) {
          g.beginPath();
          g.arc(left + (i + 0.5) * (wide / 26), y - 0.42 * sy + j * 0.21 * sy, 1.7, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  };
  tactile(11.4);
  tactile(46.2);

  // --- the bus stop, painted on the kerb outside the shelter
  {
    g.strokeStyle = 'rgba(226,196,90,0.8)';
    g.lineWidth = 3;
    g.strokeRect(px(19.2), py(3.6), 6.4 * sx, 0.8 * sy);
    g.fillStyle = 'rgba(238,240,244,0.72)';
    g.font = 'bold ' + Math.round(0.85 * sy) + 'px system-ui, Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('BUS', px(22.4), py(7.4));
  }

  // --- manholes and drains
  for (const [mx, mz] of [[1.4, 1.6], [9.2, -2.1]]) {
    g.fillStyle = '#2c3037';
    g.beginPath();
    g.ellipse(px(mx), py(mz), 0.42 * sx, 0.42 * sy, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(130,138,148,0.5)';
    g.lineWidth = 2;
    g.stroke();
  }
  for (const z of [-ROAD.half + 0.25, ROAD.half - 0.25]) {
    for (const wx of [-6, 4, 14, 20]) {
      g.fillStyle = '#24272d';
      g.fillRect(px(wx), py(z) - 3, 0.9 * sx, 6);
    }
  }

  // --- kerbs: a pale stone line with a shadowed lip, chips, moss and the odd gap
  for (const z of [-ROAD.half, ROAD.half]) {
    g.fillStyle = '#c3c8ce';
    g.fillRect(0, py(z) - 3.2, W, 6.4);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(0, py(z) - 3.2, W, 1.4);
    g.fillStyle = 'rgba(28,30,34,0.35)';
    g.fillRect(0, py(z) + 2.8, W, 2.2);
    for (let wx = xMin; wx < xMax; wx += 2.4) {
      g.fillStyle = 'rgba(96,102,110,0.35)';
      g.fillRect(px(wx), py(z) - 3.2, 1.2, 6.4);
    }
    for (let i = 0; i < 40; i += 1) {
      const x = r() * W;
      g.fillStyle = `rgba(40,44,50,${0.15 + r() * 0.3})`;
      g.fillRect(x, py(z) - 3.2 + r() * 5, 1 + r() * 4, 1 + r() * 2);
    }
    for (let i = 0; i < 22; i += 1) {
      const x = r() * W;
      g.fillStyle = `rgba(92,116,66,${0.22 + r() * 0.3})`;
      g.fillRect(x, py(z) + 2.4 + r() * 2, 2 + r() * 4, 1.4);
    }
  }

  // --- puddles, litter and fallen leaves
  for (let i = 0; i < 9; i += 1) {
    const x = px(xMin + r() * (xMax - xMin));
    const y = py(-3.8 + r() * 7.6);
    g.fillStyle = `rgba(88,104,118,${0.16 + r() * 0.14})`;
    g.beginPath();
    g.ellipse(x, y, (0.7 + r() * 1.6) * sx, (0.35 + r() * 0.6) * sy, r(), 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 900; i += 1) {
    const side = r() > 0.5 ? 1 : -1;
    const x = px(xMin + r() * (xMax - xMin));
    const y = py(side * (WALK.inner + 0.2 + r() * 7.6));
    const t = r();
    g.fillStyle =
      t > 0.66
        ? 'rgba(196,158,74,0.55)'
        : t > 0.33
          ? 'rgba(120,92,48,0.55)'
          : 'rgba(232,232,226,0.5)';
    g.fillRect(x, y, 1 + r() * 3, 1 + r() * 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------------------------------------------------- the road surface */
//
// The street plane is one canvas over 200 m, so the road inside it works out at
// about ten pixels to the metre: fine from the sling, soft under your feet. The
// road is therefore drawn as its own surface instead: a small seamless asphalt
// tile repeated along the street, which keeps the grain crisp at any distance
// for about a megabyte, and the markings as flat geometry on top, which have no
// texture to blur at all. The layout is the one the canvas already painted:
// same lanes, same dashes, same zebras, same stop bars.

const ROAD_TILE = 3; // metres of asphalt per repeat of the tile

/** A seamless tile of asphalt: aggregate, patches, hairline cracks, a tar seam. */
const asphaltCanvases = new Map();

export function makeAsphaltTexture(size = 1024) {
  const cached = asphaltCanvases.get(size);
  if (cached) return withRelief(finishTexture(new THREE.CanvasTexture(cached)), cached, 'asphalt', 3.4);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const r = rnd(31);

  g.fillStyle = '#454a52';
  g.fillRect(0, 0, size, size);

  // a dot near an edge is drawn again on the far side, so the tile has no seam
  const dot = (x, y, w, h, style) => {
    g.fillStyle = style;
    for (const ox of [0, x < w ? size : 0, x > size - w ? -size : 0]) {
      for (const oy of [0, y < h ? size : 0, y > size - h ? -size : 0]) {
        if (ox === 0 && oy === 0) g.fillRect(x, y, w, h);
        else if (ox !== 0 || oy !== 0) g.fillRect(x + ox, y + oy, w, h);
      }
    }
  };

  // aggregate: thousands of tiny stones, light and dark, the thing that reads as
  // asphalt when the camera is a metre off the ground
  const stones = Math.round(26000 * (size / 512) ** 2);
  for (let i = 0; i < stones; i += 1) {
    const x = r() * size;
    const y = r() * size;
    const t = r();
    const w = 1 + r() * 2;
    dot(x, y, w, w, t > 0.62
      ? `rgba(132,140,150,${0.03 + r() * 0.07})`
      : `rgba(22,24,28,${0.03 + r() * 0.09})`);
  }

  // broad tonal patches, so the surface is not one flat grey
  for (let i = 0; i < 26; i += 1) {
    const x = r() * size;
    const y = r() * size;
    const rad = 30 + r() * 130;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, r() > 0.5 ? 'rgba(122,130,140,0.10)' : 'rgba(20,22,26,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // hairline cracks, drawn three times across so they run off one edge and back
  // in at the other
  g.strokeStyle = 'rgba(18,20,24,0.42)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 10; i += 1) {
    const x0 = r() * size;
    const y0 = r() * size;
    const pts = [[x0, y0]];
    let x = x0;
    let y = y0;
    for (let k = 0; k < 7; k += 1) {
      x += (r() - 0.5) * 46;
      y += (r() - 0.5) * 46;
      pts.push([x, y]);
    }
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        g.beginPath();
        pts.forEach(([px, py], idx) => (idx ? g.lineTo(px + ox, py + oy) : g.moveTo(px + ox, py + oy)));
        g.stroke();
      }
    }
  }

  // a tarred seam, the repair every street has
  g.strokeStyle = 'rgba(14,16,19,0.55)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, size * 0.34);
  for (let x = 0; x <= size; x += 16) g.lineTo(x, size * 0.34 + Math.sin(x * 0.05) * 3);
  g.stroke();

  asphaltCanvases.set(size, c);
  return withRelief(finishTexture(new THREE.CanvasTexture(c)), c, 'asphalt', 3.4);
}

/** Flat quads and triangles, merged into one geometry per paint colour. */
function paintGeometry(quads, tris) {
  const pos = [];
  for (const [x0, z0, x1, z1, y] of quads) {
    // wound so the face looks up: (x0,z0) (x1,z1) (x1,z0), then (x0,z0) (x0,z1) (x1,z1)
    pos.push(x0, y, z0, x1, y, z1, x1, y, z0, x0, y, z0, x0, y, z1, x1, y, z1);
  }
  for (const [a, b, c, y] of tris) {
    pos.push(a[0], y, a[1], b[0], y, b[1], c[0], y, c[1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * The street's road surface: two asphalt strips and the paint on top of them.
 * Everything here is the layout the ground canvas already draws, at the same
 * coordinates, so the level is unchanged: only the surface is sharper.
 */
export function buildStreetRoad({ xMin = -64, xMax = 136 } = {}) {
  const group = new THREE.Group();
  group.name = 'road-surface';
  const Y_ROAD = 0.02;
  const Y_PAINT = 0.032;
  const half = ROAD.half;

  const asphaltStrip = (w, l, x, z, rotY = 0) => {
    const tex = makeAsphaltTexture();
    tex.repeat.set(w / ROAD_TILE, l / ROAD_TILE);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, l),
      new THREE.MeshLambertMaterial({
        map: tex,
        normalMap: tex.userData.normal || null,
        normalScale: new THREE.Vector2(1, 1),
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(x, Y_ROAD, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // the main street, and the cross street split either side of it so the two
  // surfaces never sit on top of each other at the junction
  const len = xMax - xMin;
  asphaltStrip(len, half * 2, (xMin + xMax) / 2, 0);
  const crossW = CROSS.x1 - CROSS.x0;
  const crossX = (CROSS.x0 + CROSS.x1) / 2;
  const north = 54 - half;
  const south = 54 - half;
  asphaltStrip(crossW, north, crossX, -(half + north / 2));
  asphaltStrip(crossW, south, crossX, half + south / 2);

  const white = [];
  const yellow = [];
  const dark = [];
  const whiteTris = [];

  // centre line: 2.2 m of paint, 2.2 m of gap, the whole way down
  for (let x = xMin; x < xMax; x += 4.4) {
    yellow.push([x, -0.08, Math.min(x + 2.2, xMax), 0.08, Y_PAINT]);
  }
  // lane edges
  white.push([xMin, -4.01, xMax, -3.89, Y_PAINT]);
  white.push([xMin, 3.89, xMax, 4.01, Y_PAINT]);

  // zebra crossings, five bars each, at the shops and before the junction
  for (const startX of [11.4, 46.2]) {
    for (let i = 0; i < 5; i += 1) {
      const x0 = startX + i * 1.25;
      white.push([x0, -4.2, x0 + 0.55, 4.2, Y_PAINT]);
    }
  }

  // stop bars at the junction, and the cross traffic's own bars
  white.push([47.2, 0.35, 47.62, 4.15, Y_PAINT]);
  white.push([60.6, -4.15, 61.02, -0.35, Y_PAINT]);
  white.push([50.3, -7.2, 53.9, -6.78, Y_PAINT]);
  white.push([53.9, 6.78, 57.5, 7.2, Y_PAINT]);

  // lane arrows: a shaft and a head, one each way
  const arrow = (wx, wz, dir) => {
    white.push([wx, wz - 0.14, wx + 2.1 * dir, wz + 0.14, Y_PAINT]);
    whiteTris.push([
      [wx + 2.1 * dir, wz - 0.62],
      [wx + 2.1 * dir, wz + 0.62],
      [wx + 2.6 * dir, wz],
      Y_PAINT,
    ]);
  };
  arrow(43.6, 2.3, 1);
  arrow(64.2, -2.3, -1);

  // the cross street's centre line, dashes running the other way
  for (let z = -54; z < 54; z += 4.4) {
    if (Math.abs(z) < half + 0.4) continue;
    yellow.push([crossX - 0.08, z, crossX + 0.08, Math.min(z + 2.2, 54), Y_PAINT]);
  }

  // gutters: the strip of road that never gets swept
  dark.push([xMin, -half + 0.02, xMax, -half + 0.46, Y_PAINT]);
  dark.push([xMin, half - 0.46, xMax, half - 0.02, Y_PAINT]);
  // drains along both kerbs
  for (const z of [-half + 0.25, half - 0.25]) {
    for (const wx of [-6, 4, 14, 20]) dark.push([wx, z - 0.06, wx + 0.9, z + 0.06, Y_PAINT + 0.001]);
  }

  const paint = (geo, color, opacity = 1) => {
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity >= 1,
      })
    );
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  paint(paintGeometry(white, whiteTris), 0xe8ecef);
  paint(paintGeometry(yellow, []), 0xe3cf7c);
  paint(paintGeometry(dark, []), 0x14161a, 0.34);

  // the kerb, as a crisp edge between the asphalt and the pavement
  const kerb = [
    [xMin, half, xMax, half + 0.31, Y_PAINT],
    [xMin, -half - 0.31, xMax, -half, Y_PAINT],
  ];
  paint(paintGeometry(kerb, []), 0xc3c8ce);

  // the bus stop's painted box on the kerb, kept where the canvas had it
  const bus = [];
  const bx0 = 19.2;
  const bx1 = 25.6;
  const bz0 = 3.6;
  const bz1 = half - 0.02;
  bus.push([bx0, bz0, bx1, bz0 + 0.08, Y_PAINT]);
  bus.push([bx0, bz1 - 0.08, bx1, bz1, Y_PAINT]);
  bus.push([bx0, bz0, bx0 + 0.08, bz1, Y_PAINT]);
  bus.push([bx1 - 0.08, bz0, bx1, bz1, Y_PAINT]);
  paint(paintGeometry(bus, []), 0xe2c45a);

  // two manhole covers, round and dark, the way the canvas drew them
  const cover = new THREE.MeshLambertMaterial({ color: 0x2c3037 });
  for (const [mx, mz] of [[1.4, 1.6], [9.2, -2.1]]) {
    const lid = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), cover);
    lid.rotation.x = -Math.PI / 2;
    lid.position.set(mx, Y_PAINT + 0.002, mz);
    group.add(lid);
  }

  return group;
}

/** Two insurance ads, for the irony of a billboard being demolished. */
export function makeBillboardTexture(variant = 0) {
  const W = 640;
  const H = 280;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  const ads = [
    { bg: ['#0e3b4a', '#14607a'], accent: '#ffd34e', title: ['MEGA LIFE', 'INSURANCE'], sub: 'WE COVER ABSOLUTELY ANYTHING.', line: '1-800-OUCH-NOW', face: '#ffffff' },
    { bg: ['#5a1620', '#8f2632'], accent: '#ffffff', title: ['SHIELD', 'ASSURANCE'], sub: 'YOU FALL, WE PAY. SIMPLE.', line: 'SHIELD.CO/OUCH', face: '#ffe9a8' },
  ];
  const ad = ads[variant % ads.length];

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, ad.bg[0]);
  grad.addColorStop(1, ad.bg[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // sunburst rays behind the headline
  g.save();
  g.translate(W * 0.22, H * 0.5);
  g.globalAlpha = 0.12;
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 12; i += 1) {
    g.rotate(Math.PI / 6);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W, -26);
    g.lineTo(W, 26);
    g.closePath();
    g.fill();
  }
  g.restore();

  // shield badge
  g.save();
  g.translate(W - 92, H / 2);
  g.fillStyle = ad.accent;
  g.beginPath();
  g.moveTo(0, -86);
  g.lineTo(62, -58);
  g.lineTo(62, 16);
  g.quadraticCurveTo(62, 66, 0, 88);
  g.quadraticCurveTo(-62, 66, -62, 16);
  g.lineTo(-62, -58);
  g.closePath();
  g.fill();
  g.fillStyle = ad.bg[1];
  g.font = 'bold 58px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('✓', 0, -4);
  g.restore();

  g.fillStyle = ad.face;
  g.font = '900 62px system-ui, "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(ad.title[0], 34, 118);
  g.fillStyle = ad.accent;
  g.fillText(ad.title[1], 34, 178);

  g.fillStyle = 'rgba(255,255,255,0.86)';
  g.font = '700 20px system-ui, sans-serif';
  g.fillText(ad.sub, 36, 216);

  g.fillStyle = ad.accent;
  g.font = '800 22px system-ui, sans-serif';
  g.fillText(ad.line, 36, 252);

  const t = new THREE.CanvasTexture(c);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Warm timber with grain, used by the slingshot fork. */
export function makeWoodTexture() {
  const S = tierSize(1024);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#7a4a28';
  g.fillRect(0, 0, S, S);

  const r = rnd(7);
  // long grain
  for (let i = 0; i < 90; i += 1) {
    const x = r() * S;
    const w = 0.6 + r() * 2.4;
    const shade = 0.62 + r() * 0.5;
    g.strokeStyle = `rgba(${Math.round(58 * shade)},${Math.round(32 * shade)},${Math.round(16 * shade)},${0.25 + r() * 0.4})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y <= S; y += 16) {
      g.lineTo(x + Math.sin((y + i * 9) / 38) * 3.2, y);
    }
    g.stroke();
  }
  // knots
  for (let k = 0; k < 3; k += 1) {
    const cx = r() * S;
    const cy = r() * S;
    for (let i = 5; i > 0; i -= 1) {
      g.strokeStyle = `rgba(40,22,10,${0.16 * i})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(cx, cy, i * 4.5, i * 2.6, 0.4, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1.6, 1.6);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The launcher's painted board: weathered red steel with OUCH stencilled on it. */
export function makeLauncherSign() {
  const W = 512;
  const H = 288;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const r = rnd(31);
  g.fillStyle = '#8e2d22';
  g.fillRect(0, 0, W, H);

  // rust blooms, so the board is not a flat rectangle of paint
  for (let i = 0; i < 90; i += 1) {
    const x = r() * W;
    const y = r() * H;
    const rad = 4 + r() * 26;
    g.fillStyle = `rgba(${90 + r() * 60 | 0},${40 + r() * 30 | 0},${22 + r() * 16 | 0},${0.05 + r() * 0.14})`;
    g.beginPath();
    g.ellipse(x, y, rad, rad * (0.5 + r() * 0.7), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // chipped paint along the edges
  for (let i = 0; i < 40; i += 1) {
    const edge = i % 2 === 0;
    const x = edge ? r() * W : r() < 0.5 ? r() * 20 : W - r() * 20;
    const y = edge ? (r() < 0.5 ? r() * 18 : H - r() * 18) : r() * H;
    g.fillStyle = 'rgba(58,52,46,0.5)';
    g.beginPath();
    g.ellipse(x, y, 3 + r() * 12, 2 + r() * 8, r() * 3, 0, Math.PI * 2);
    g.fill();
  }

  g.strokeStyle = '#2b2521';
  g.lineWidth = 16;
  g.strokeRect(8, 8, W - 16, H - 16);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f1e5cd';
  g.font = '900 150px "Arial Black", Impact, Arial, sans-serif';
  g.fillText('OUCH', W / 2, H * 0.43);
  g.font = '700 38px "Arial Narrow", Arial, sans-serif';
  g.fillText('LAUNCH RIG  ·  12 TONNE', W / 2, H * 0.76);

  // paint wear over the letters, like the board has been out in the weather
  for (let i = 0; i < 26; i += 1) {
    g.fillStyle = `rgba(142,45,34,${0.15 + r() * 0.35})`;
    const x = r() * W;
    const y = H * 0.3 + r() * H * 0.4;
    g.fillRect(x, y, 2 + r() * 30, 1 + r() * 4);
  }

  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Rough sawn timber: crates, pallets and site hoarding. */
export function makeCrateTexture() {
  const S = tierSize(512);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const r = rnd(19);
  g.fillStyle = '#9a6b3f';
  g.fillRect(0, 0, S, S);
  const boards = 5;
  const bh = S / boards;
  for (let i = 0; i < boards; i += 1) {
    const shade = 0.86 + r() * 0.24;
    g.fillStyle = `rgb(${Math.round(150 * shade)},${Math.round(104 * shade)},${Math.round(60 * shade)})`;
    g.fillRect(0, i * bh + 1, S, bh - 2);
    for (let k = 0; k < 9; k += 1) {
      g.strokeStyle = `rgba(92,58,30,${0.07 + r() * 0.13})`;
      g.lineWidth = 1;
      g.beginPath();
      const y = i * bh + 3 + r() * (bh - 6);
      g.moveTo(0, y);
      for (let x = 0; x <= S; x += 16) g.lineTo(x, y + Math.sin((x + k * 7) / 24) * 1.5);
      g.stroke();
    }
    g.fillStyle = 'rgba(52,40,28,0.75)';
    g.fillRect(6, i * bh + bh / 2 - 1, 3, 3);
    g.fillRect(S - 9, i * bh + bh / 2 - 1, 3, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * The face of an explosive crate: timber boards, steel-edged corners and one
 * big red diamond with a bomb on it. Every crate in the city wears the same
 * face, because the point is that a player learns it once and spots it forever.
 */
export function makeExplosiveCrateTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const r = rnd(41);
  // boards
  g.fillStyle = '#8d5f36';
  g.fillRect(0, 0, S, S);
  const boards = 4;
  const bh = S / boards;
  for (let i = 0; i < boards; i += 1) {
    const k = 0.86 + r() * 0.22;
    g.fillStyle = `rgb(${Math.round(150 * k)},${Math.round(99 * k)},${Math.round(56 * k)})`;
    g.fillRect(0, i * bh + 1, S, bh - 2);
    for (let n = 0; n < 4; n += 1) {
      g.strokeStyle = `rgba(84,50,24,${0.1 + r() * 0.12})`;
      g.lineWidth = 1;
      const y = i * bh + 3 + r() * (bh - 6);
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= S; x += 16) g.lineTo(x, y + Math.sin((x + n * 9) / 20) * 1.4);
      g.stroke();
    }
  }
  // hazard banding along the top and bottom, the shape everyone reads as "careful"
  for (const y0 of [0, S - 15]) {
    g.fillStyle = '#f2c12e';
    g.fillRect(0, y0, S, 15);
    g.fillStyle = '#24262a';
    for (let x = -16; x < S + 16; x += 16) {
      g.beginPath();
      g.moveTo(x, y0 + 15);
      g.lineTo(x + 8, y0);
      g.lineTo(x + 16, y0);
      g.lineTo(x + 8, y0 + 15);
      g.closePath();
      g.fill();
    }
  }
  // steel corner straps
  g.fillStyle = 'rgba(58,61,66,0.92)';
  g.fillRect(0, 15, 5, S - 30);
  g.fillRect(S - 5, 15, 5, S - 30);
  // the diamond, dead centre: red, black outline, white bomb
  g.save();
  g.translate(S / 2, S / 2);
  g.rotate(Math.PI / 4);
  const d = S * 0.5;
  g.fillStyle = '#2a2c30';
  g.fillRect(-d / 2 - 3, -d / 2 - 3, d + 6, d + 6);
  g.fillStyle = '#d33a20';
  g.fillRect(-d / 2, -d / 2, d, d);
  g.restore();
  g.fillStyle = '#fdf6ec';
  g.beginPath();
  g.arc(S / 2 - 1, S / 2 + 4, S * 0.115, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#fdf6ec';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(S / 2 + 5, S / 2 - 9);
  g.quadraticCurveTo(S / 2 + 14, S / 2 - 20, S / 2 + 8, S / 2 - 26);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A propane bottle: cream enamel, a red collar band, stencilled both sides and a
 * hazard diamond low down where the eye catches it. Wraps a 16-sided cylinder.
 */
export function makePropaneTexture() {
  const W = 256;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#f0ebdd';
  g.fillRect(0, 0, W, H);
  // a soft vertical shade so the bottle is not a flat tube
  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, 'rgba(120,110,92,0.18)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  grad.addColorStop(1, 'rgba(120,110,92,0.18)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // the red collar band, twice round so it reads from either side
  g.fillStyle = '#c93a22';
  g.fillRect(0, H * 0.3, W, H * 0.15);
  g.fillStyle = '#fbf7ef';
  g.font = 'bold 17px Arial, Helvetica, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // stamped right round the collar, so a whole word always faces the camera and
  // the seam at u=0 never splits one
  for (let i = 0; i < 8; i += 1) {
    const x = W * (i / 8);
    // and its wrapped copies, so the word at the u=0 seam is not cut in half
    g.fillText('PROPANE', x - W, H * 0.378);
    g.fillText('PROPANE', x, H * 0.378);
    g.fillText('PROPANE', x + W, H * 0.378);
  }
  // hazard diamond
  g.save();
  g.translate(W * 0.5, H * 0.7);
  g.rotate(Math.PI / 4);
  const d = 52;
  g.fillStyle = '#2a2c30';
  g.fillRect(-d / 2 - 3, -d / 2 - 3, d + 6, d + 6);
  g.fillStyle = '#f2c12e';
  g.fillRect(-d / 2, -d / 2, d, d);
  g.restore();
  g.fillStyle = '#2a2c30';
  g.beginPath();
  g.moveTo(W * 0.5, H * 0.7 - 16);
  g.lineTo(W * 0.5 + 13, H * 0.7 + 12);
  g.lineTo(W * 0.5 - 13, H * 0.7 + 12);
  g.closePath();
  g.fill();
  // dirt at the foot
  g.fillStyle = 'rgba(70,64,54,0.55)';
  g.fillRect(0, H * 0.94, W, H * 0.06);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Paving slabs for the plaza and the construction site. */
export function makePavingTexture(base = '#a9a49a', joint = 'rgba(60,58,54,0.45)') {
  const S = tierSize(1024);
  const canvas = drawnCanvas(`paving|${base}|${joint}`, S, S, (g, W) => {
    const k = W / 256;
    const r = rnd(53);
    g.fillStyle = base;
    g.fillRect(0, 0, W, W);
    // every slab gets its own tone, so sixteen squares are sixteen stones and
    // not one colour with a grid drawn on it
    const slabs = 4;
    for (let sy2 = 0; sy2 < slabs; sy2 += 1) {
      for (let sx2 = 0; sx2 < slabs; sx2 += 1) {
        const shade = 0.93 + r() * 0.14;
        g.fillStyle = `rgba(${shade > 1 ? '255,255,255' : '12,12,14'},${Math.abs(shade - 1) * 1.6})`;
        g.fillRect((sx2 * W) / slabs, (sy2 * W) / slabs, W / slabs, W / slabs);
      }
    }
    // the grain of the concrete: fine light and dark speckle, scaled with the
    // tile so the surface is the same at every resolution
    const speckles = Math.round(5200 * k * k);
    for (let i = 0; i < speckles; i += 1) {
      const x = r() * W;
      const y = r() * W;
      g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.09})` : `rgba(30,30,32,${r() * 0.11})`;
      const size = Math.max(1, k * 1.4);
      g.fillRect(x, y, size, size);
    }
    // a few stains and darker patches, which is what a real deck carries
    for (let i = 0; i < 26; i += 1) {
      const x = r() * W;
      const y = r() * W;
      const rad = (6 + r() * 26) * k;
      const grad = g.createRadialGradient(x, y, 0, x, y, rad);
      grad.addColorStop(0, r() > 0.5 ? 'rgba(60,58,50,0.1)' : 'rgba(255,255,245,0.07)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // joints last, so they cut through every slab tone
    g.strokeStyle = joint;
    g.lineWidth = Math.max(1.5, 2 * k);
    for (let i = 0; i <= slabs; i += 1) {
      g.beginPath();
      g.moveTo((i * W) / slabs, 0);
      g.lineTo((i * W) / slabs, W);
      g.stroke();
      g.beginPath();
      g.moveTo(0, (i * W) / slabs);
      g.lineTo(W, (i * W) / slabs);
      g.stroke();
    }
    // and a lit lip along every joint: a paving slab is not a flat square
    g.strokeStyle = 'rgba(255,255,250,0.09)';
    g.lineWidth = Math.max(1, k);
    for (let i = 1; i < slabs; i += 1) {
      g.beginPath();
      g.moveTo((i * W) / slabs + 2 * k, 0);
      g.lineTo((i * W) / slabs + 2 * k, W);
      g.stroke();
    }
  });
  const t = finishTexture(new THREE.CanvasTexture(canvas));
  return withRelief(t, canvas, `paving|${base}|${joint}`, 3.1);
}

/** Plain brick wall, used for the shop shells. */
export function makeBrickTexture(base = [150, 88, 66], mortar = '#8b8078') {
  const S = tierSize(1024);
  const key = `brick|${base.join(',')}|${mortar}`;
  const canvas = drawnCanvas(key, S, S, (g, W) => {
    g.fillStyle = mortar;
    g.fillRect(0, 0, W, W);
    const r = rnd(31);
    const rows = 8;
    const bh = W / rows;
    const bw = W / 4;
    const inset = Math.max(1.5, W / 256);
    for (let y = 0; y < rows; y += 1) {
      const off = y % 2 ? bw / 2 : 0;
      for (let x = -bw; x < W + bw; x += bw) {
        const s = 0.82 + r() * 0.34;
        const bx = x + off + inset;
        const by = y * bh + inset;
        const bWidth = bw - inset * 2;
        const bHeight = bh - inset * 2;
        g.fillStyle = `rgb(${Math.round(base[0] * s)},${Math.round(base[1] * s)},${Math.round(base[2] * s)})`;
        g.fillRect(bx, by, bWidth, bHeight);
        // each brick carries a little grain and a worn top edge, which is what
        // makes a wall read as brick and not as a printed pattern
        const grains = Math.round(26 * (W / 128));
        for (let i = 0; i < grains; i += 1) {
          const gx = bx + r() * bWidth;
          const gy = by + r() * bHeight;
          g.fillStyle = r() > 0.5 ? `rgba(255,240,225,${0.05 + r() * 0.07})` : `rgba(40,20,14,${0.05 + r() * 0.09})`;
          g.fillRect(gx, gy, Math.max(1, W / 512), Math.max(1, W / 512));
        }
        g.fillStyle = 'rgba(255,240,225,0.1)';
        g.fillRect(bx, by, bWidth, Math.max(1, bHeight * 0.08));
      }
    }
  });
  const t = finishTexture(new THREE.CanvasTexture(canvas));
  return withRelief(t, canvas, key, 3.6);
}

/** A whole shop window as one picture: dark interior, goods, glassy glare. */
export function makeWindowTexture() {
  const W = 512;
  const H = 288;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const r = rnd(77);
  // interior
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#3d4a55');
  bg.addColorStop(0.62, '#2c353d');
  bg.addColorStop(1, '#1f262c');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // back wall panels
  g.fillStyle = '#46525d';
  g.fillRect(20, 40, W - 40, 26);
  // shelves with goods
  const rows = [
    { y: 78, h: 10 },
    { y: 148, h: 10 },
    { y: 218, h: 10 },
  ];
  const goods = ['#c4553f', '#d8b04a', '#6fa8c4', '#e8dcc4', '#8fae6d', '#b0714f', '#9a6bb0'];
  for (const row of rows) {
    g.fillStyle = '#5b6672';
    g.fillRect(24, row.y, W - 48, row.h);
    for (let x = 34; x < W - 60; x += 42) {
      const gw = 22 + r() * 16;
      const gh = 26 + r() * 26;
      g.fillStyle = goods[Math.floor(r() * goods.length)];
      g.fillRect(x, row.y - gh, gw, gh);
      g.fillStyle = 'rgba(255,255,255,0.16)';
      g.fillRect(x, row.y - gh, gw, 5);
    }
  }
  // floor glow
  const fl = g.createLinearGradient(0, H - 60, 0, H);
  fl.addColorStop(0, 'rgba(255,214,150,0)');
  fl.addColorStop(1, 'rgba(255,214,150,0.28)');
  g.fillStyle = fl;
  g.fillRect(0, H - 60, W, 60);
  // OPEN sign hanging in the corner
  g.fillStyle = '#f2d24b';
  g.fillRect(30, 22, 74, 26);
  g.fillStyle = '#2a2620';
  g.font = 'bold 19px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('OPEN', 67, 36);
  // glassy glare, two diagonals
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const [x0, wd] of [[70, 46], [150, 18]]) {
    const gr = g.createLinearGradient(x0, 0, x0 + wd * 2.4, H);
    gr.addColorStop(0, 'rgba(220,240,255,0)');
    gr.addColorStop(0.5, 'rgba(214,238,252,0.34)');
    gr.addColorStop(1, 'rgba(220,240,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x0, 0);
    g.lineTo(x0 + wd, 0);
    g.lineTo(x0 + wd * 2.4, H);
    g.lineTo(x0 + wd * 1.4, H);
    g.closePath();
    g.fill();
  }
  g.restore();
  // top reflection band
  const rf = g.createLinearGradient(0, 0, 0, 60);
  rf.addColorStop(0, 'rgba(226,244,255,0.3)');
  rf.addColorStop(1, 'rgba(226,244,255,0)');
  g.fillStyle = rf;
  g.fillRect(0, 0, W, 60);
  // dusty edge
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 6;
  g.strokeRect(3, 3, W - 6, H - 6);
  const t = new THREE.CanvasTexture(c);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}


/**
 * Beach sand for the water park's deck: warm tan, soft dune mottling, wind
 * ripples and grain. The park is a beach resort, so the ground under it is
 * sand, not a tiled plaza.
 */
// The park asks for the same sand several times (one per walkway), so the drawn
// canvas is kept per colour: the pixels are painted once and each call still gets
// its own texture, which is what lets every walkway set its own repeat.
const sandCanvases = new Map();

export function makeSandTexture(base = '#d2b078') {
  const S = tierSize(1024);
  const cacheKey = `${base}|${S}`;
  const cached = sandCanvases.get(cacheKey);
  if (cached) return withRelief(finishTexture(new THREE.CanvasTexture(cached)), cached, `sand|${base}`, 2.1);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const r = rnd(97);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);

  // soft mottling: sun-bleached patches and damper, cooler hollows. Each blob is
  // drawn nine times so the tile still reads as one continuous beach. The tones
  // span from bleached cream to a deep honey, so the floor never reads as one
  // flat yellow sheet under the park's bright sky light.
  const tones = ['#e8d2a2', '#c19a5e', '#dcc08a', '#ab854e', '#f0e0b8'];
  for (let i = 0; i < 90; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const rad = 18 + r() * 84;
    const tone = tones[Math.floor(r() * tones.length)];
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        grad.addColorStop(0, tone);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.16 + r() * 0.22;
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.globalAlpha = 1;

  // wind ripples: short, broken scallops with a lit crest and a shaded trough.
  // Long continuous bands read as corduroy once the tile repeats, so each ripple
  // is its own short curve, drawn nine times so the tile stays seamless.
  for (let i = 0; i < 46; i += 1) {
    const cx = r() * S;
    const cy = r() * S;
    const len = 70 + r() * 190;
    const ang = (r() - 0.5) * 0.5;
    const amp = 1.6 + r() * 2.4;
    const freq = 1 + r() * 2;
    for (const [color, offset, width] of [['rgba(150,116,66,0.16)', 0, 3.2], ['rgba(255,244,214,0.18)', 2.6, 2]]) {
      g.strokeStyle = color;
      g.lineWidth = width;
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          g.beginPath();
          for (let t = 0; t <= len; t += 4) {
            const wob = Math.sin((t / len) * Math.PI * freq) * amp;
            const x = cx + ox + Math.cos(ang) * t - Math.sin(ang) * wob;
            const y = cy + oy + Math.sin(ang) * t + Math.cos(ang) * wob + offset;
            if (t === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
          }
          g.stroke();
        }
      }
    }
  }

  // fine grain: the thing that reads as sand and not as paper. A dot near an
  // edge is drawn again on the far side so the tile stays seamless.
  for (let i = 0; i < 26000; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const light = r() > 0.48;
    g.fillStyle = light
      ? `rgba(255,250,232,${0.05 + r() * 0.13})`
      : `rgba(148,116,72,${0.05 + r() * 0.13})`;
    const sz = 1 + (r() > 0.85 ? 1 : 0);
    g.fillRect(x, y, sz, sz);
    if (x < sz) g.fillRect(x + S, y, sz, sz);
    else if (x > S - sz) g.fillRect(x - S, y, sz, sz);
    if (y < sz) g.fillRect(x, y + S, sz, sz);
    else if (y > S - sz) g.fillRect(x, y - S, sz, sz);
  }
  // coarser grains and tiny pebbles, so the surface is not an even noise field
  for (let i = 0; i < 1600; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const t = r();
    const w = 1.6 + r() * 1.8;
    g.fillStyle = t > 0.72
      ? `rgba(255,252,240,${0.16 + r() * 0.2})`
      : t > 0.36
        ? `rgba(174,138,90,${0.12 + r() * 0.16})`
        : `rgba(116,88,54,${0.08 + r() * 0.12})`;
    g.beginPath();
    g.ellipse(x, y, w, w * (0.7 + r() * 0.5), r() * 3, 0, Math.PI * 2);
    g.fill();
  }

  // a scatter of shell grit, so the sand is not a uniform noise field
  for (let i = 0; i < 34; i += 1) {
    g.fillStyle = `rgba(255,252,244,${0.28 + r() * 0.3})`;
    g.beginPath();
    g.ellipse(r() * S, r() * S, 1.6 + r() * 2.4, 1 + r() * 1.6, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }

  // scuffed patches: a foot or a towel dragged across the sand
  for (let i = 0; i < 8; i += 1) {
    g.save();
    g.translate(r() * S, r() * S);
    g.rotate((r() - 0.5) * 0.5);
    const len = 40 + r() * 110;
    const wid = 6 + r() * 12;
    const grad = g.createLinearGradient(0, -wid, 0, wid);
    grad.addColorStop(0, 'rgba(255,250,235,0)');
    grad.addColorStop(0.5, `rgba(255,250,235,${0.1 + r() * 0.1})`);
    grad.addColorStop(1, 'rgba(255,250,235,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(0, 0, len / 2, wid, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  sandCanvases.set(cacheKey, c);
  return withRelief(finishTexture(new THREE.CanvasTexture(c)), c, `sand|${base}`, 2.1);
}

/**
 * Broad, soft clouds of tone with no hard edge, on transparent black. Laid over
 * the field at a much larger scale than the grass tile, it is what stops the
 * grass repeating as a checkerboard when the field is seen from the air.
 */
export function makeMottleTexture(size = 512) {
  const S = size;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const r = rnd(977);
  // darker hollows first, then lighter crests: the field reads as ground that
  // rises and falls, not as a printed sheet
  for (let i = 0; i < 90; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const rad = (40 + r() * 150) * (S / 512);
    const dark = r() > 0.42;
    const tone = dark ? '30,58,22' : '152,188,112';
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        grad.addColorStop(0, `rgba(${tone},${0.07 + r() * 0.07})`);
        grad.addColorStop(0.55, `rgba(${tone},0.04)`);
        grad.addColorStop(1, `rgba(${tone},0)`);
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Cut lawn: two greens mottled together with a fine blade speckle, so the field
 *  beyond the park fence is not one flat sheet of green under the sun. */
export function makeGrassTexture(base = '#79b356', size = 1024) {
  const S = tierSize(size);
  // one tile is drawn at one size and reused at every distance: the mip chain
  // does the fading, so a desktop can carry a large source tile and a phone a
  // small one from exactly the same code
  const k = S / 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const r = rnd(211);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);

  // mown bands first, so the field has a scale to it from the air instead of
  // reading as one flat green. Four bands a tile, drawn edge to edge.
  for (let i = 0; i < 4; i += 1) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(24,66,26,0.028)';
    g.fillRect(0, (i * S) / 4, S, S / 4);
  }

  // sun and wear: soft patches drifting between a yellower and a deeper green,
  // drawn nine times so the tile stays continuous across its own edge. They have
  // to be broad and strong: the field is seen from 40 m up, where a metre is a
  // couple of pixels.
  const tones = ['#8cc463', '#6aa54a', '#83bd5c', '#5f9a43', '#93c96a', '#7bb357'];
  for (let i = 0; i < 110; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const rad = (26 + r() * 120) * k;
    const tone = tones[Math.floor(r() * tones.length)];
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        grad.addColorStop(0, tone);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.16 + r() * 0.22;
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.globalAlpha = 1;

  // dry ground and sun-bleached patches: two or three browns so the field is not
  // one hue from the deck to the horizon
  const earth = ['#a99059', '#8f7a48', '#b9a471'];
  for (let i = 0; i < 46; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const rad = (10 + r() * 46) * k;
    const tone = earth[Math.floor(r() * earth.length)];
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        grad.addColorStop(0, tone);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.05 + r() * 0.09;
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.globalAlpha = 1;

  // clumps: a few longer blades gathered together, which is what grass looks like
  // once the camera is close to the hedge
  const clumps = Math.round(420 * k * k);
  for (let i = 0; i < clumps; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const tall = (2 + r() * 5) * k;
    const blades = 3 + Math.floor(r() * 4);
    g.strokeStyle = r() > 0.5 ? `rgba(120,180,84,${0.18 + r() * 0.2})` : `rgba(58,104,42,${0.14 + r() * 0.18})`;
    g.lineWidth = Math.max(1, k * 0.8);
    g.beginPath();
    for (let b = 0; b < blades; b += 1) {
      const bx = x + (r() - 0.5) * 3 * k;
      const lean = (r() - 0.5) * 2 * k;
      g.moveTo(bx, y);
      g.lineTo(bx + lean, y - tall * (0.6 + r() * 0.5));
    }
    g.stroke();
  }

  // blades: a pixel or two at the small tile, more at the large one. Without
  // them the lawn reads as vinyl once the camera is past the hedge.
  const blades = Math.round(6000 * k * k * 0.55);
  for (let i = 0; i < blades; i += 1) {
    const x = r() * S;
    const y = r() * S;
    g.fillStyle = r() > 0.5 ? `rgba(140,196,99,${0.1 + r() * 0.18})` : `rgba(74,120,52,${0.08 + r() * 0.16})`;
    g.fillRect(x, y, Math.max(1, k * 0.9), (1 + (r() > 0.8 ? 1 : 0)) * Math.max(1, k * 0.9));
  }

  // small stones and bare flecks, so the tile never repeats as a pattern
  const flecks = Math.round(260 * k * k * 0.5);
  for (let i = 0; i < flecks; i += 1) {
    g.fillStyle = r() > 0.4 ? 'rgba(196,186,160,0.22)' : 'rgba(52,44,30,0.16)';
    g.fillRect(r() * S, r() * S, Math.max(1, k * 1.4), Math.max(1, k * 1.1));
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * The theme park's lawn, drawn close up: blades, clumps, bare patches and a few
 * wildflower flecks, on a 512 tile that covers four and a half metres. The park
 * is walked and flown over at night, so this one is deeper and quieter than the
 * far field's grass, and it tiles without a seam.
 */
export function makeLawnTexture() {
  const S = tierSize(1024);
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const r = rnd(911);
  g.fillStyle = '#3a6130';
  g.fillRect(0, 0, S, S);

  // mown bands: eight to a tile, so the grass has a direction from the air
  for (let i = 0; i < 8; i += 1) {
    g.fillStyle = i % 2 ? 'rgba(214,255,196,0.05)' : 'rgba(12,44,18,0.06)';
    g.fillRect(0, (i * S) / 8, S, S / 8);
  }

  // wear and shade: soft patches in five greens, wrapped nine times
  const tones = ['#4b7c3b', '#2f5128', '#568745', '#356030', '#63954b'];
  for (let i = 0; i < 64; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const rad = 26 + r() * 96;
    const tone = tones[Math.floor(r() * tones.length)];
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        grad.addColorStop(0, tone);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = 0.16 + r() * 0.2;
        g.fillStyle = grad;
        g.beginPath();
        g.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.globalAlpha = 1;

  // the blades: short curved strokes in five greens, so the tile is grass and
  // not a painted flat, and a lighter few catch the moon
  const blades = ['#4f8a3f', '#3f7233', '#5d9a48', '#2d5626', '#6aa653'];
  for (let i = 0; i < 5200; i += 1) {
    const x = r() * S;
    const y = r() * S;
    const len = 4 + r() * 9;
    const lean = (r() - 0.5) * 6;
    g.strokeStyle = blades[Math.floor(r() * blades.length)];
    g.globalAlpha = 0.3 + r() * 0.45;
    g.lineWidth = r() > 0.82 ? 2 : 1;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + lean * 0.4, y - len * 0.62, x + lean, y - len);
    g.stroke();
  }
  g.globalAlpha = 1;

  // a few clover and daisy flecks: enough colour that the lawn is alive when the
  // player runs over it, small enough not to read as litter
  const specks = ['rgba(246,250,214,0.55)', 'rgba(255,214,130,0.45)', 'rgba(244,196,228,0.4)', 'rgba(214,228,255,0.35)'];
  for (let i = 0; i < 300; i += 1) {
    const x = r() * S;
    const y = r() * S;
    g.fillStyle = specks[Math.floor(r() * specks.length)];
    g.beginPath();
    g.arc(x, y, 0.7 + r() * 0.9, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
