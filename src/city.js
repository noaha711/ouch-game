// City backdrop: sky dome, brick blocks with real windows, fire escapes, shops.
// Everything here is scenery except the shop shells, which carry colliders built
// from SHOPS in level.js and can be blown open by an explosion.
import * as THREE from 'three';
import { makeBrickTexture, makePavingTexture } from './textures.js';
import { SHOP, SET_PIECES, CROSS, PLAZA, CHIMNEYS, COURT, HOTEL, FOUNTAIN } from './level.js';
import { mergeStatic, mergeStaticTree, mergeParts } from './merge.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Materials shared across every shop, so the merger can collapse their parts.
const SHOP_MATS = new Map();
function lam(color) {
  if (!SHOP_MATS.has(color)) SHOP_MATS.set(color, new THREE.MeshLambertMaterial({ color }));
  return SHOP_MATS.get(color);
}
const STRIP_MAT = new THREE.MeshBasicMaterial({ color: 0xfff2cd });
const SOOT_MAT = new THREE.MeshLambertMaterial({ color: 0x191614 });
const SHADE_MAT = new THREE.MeshLambertMaterial({ color: 0x2f3a33, side: THREE.DoubleSide });

function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(c, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let cloudCanvasCache = null;
function cloudTexture() {
  // one canvas for every cloud sprite in the level: the sky and the street were
  // each painting their own identical 512x256 map, for no difference on screen
  if (cloudCanvasCache) return cloudCanvasCache;
  cloudCanvasCache = buildCloudTexture();
  return cloudCanvasCache;
}
function buildCloudTexture() {
  // drawn at 2x the sprite's design size: the clouds are layered over the far
  // skyline at 40-90 m, where a 256 px edge frays into a smear
  const c = canvas(512, 256);
  const g = c.getContext('2d');
  g.scale(2, 2);
  // a row of smaller overlapping puffs rather than five big ellipses: the
  // cauliflower edge is what makes a flat sprite read as a cloud instead of a
  // smeared lamp glare, and it costs the same one texture
  const blobs = [
    [46, 92, 26, 15],
    [66, 82, 30, 19],
    [86, 70, 30, 22],
    [106, 62, 32, 26],
    [128, 60, 34, 27],
    [150, 66, 31, 24],
    [170, 76, 28, 20],
    [188, 86, 24, 15],
    [206, 94, 20, 11],
    [74, 96, 30, 15],
    [98, 96, 30, 14],
    [122, 98, 30, 13],
    [146, 96, 27, 12],
    [168, 98, 23, 10],
    [58, 74, 22, 14],
    [140, 50, 22, 16],
  ];
  for (const [x, y, rx, ry] of blobs) {
    // the gradient lives in canvas space, so the blob is drawn as an ellipse
    // rather than a scaled arc: scaling the context would move the gradient too
    const grad = g.createRadialGradient(x, y, 0, x, y, rx);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.92)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }
  // a slightly shaded underside, so the clouds are not flat white cut-outs
  g.globalCompositeOperation = 'source-atop';
  const shade = g.createLinearGradient(0, 40, 0, 128);
  shade.addColorStop(0, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(196,214,228,0.34)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 256, 128);
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function skyTexture() {
  const c = canvas(4, 256);
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3f8fd0');
  grad.addColorStop(0.45, '#7fbde8');
  grad.addColorStop(0.78, '#c8e3f3');
  grad.addColorStop(1, '#e8f2f6');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  return tex(c);
}

function brickFill(g, size, base, mortar, seed) {
  g.fillStyle = mortar;
  g.fillRect(0, 0, size, size);
  const rows = 18;
  const bw = size / 4;
  const bh = size / rows;
  const r = rng(seed);
  for (let y = 0; y < rows; y += 1) {
    const offset = y % 2 ? bw / 2 : 0;
    for (let x = -bw; x < size + bw; x += bw) {
      const shade = 0.82 + r() * 0.32;
      g.fillStyle = base(shade);
      g.fillRect(x + offset + 2, y * bh + 2, bw - 4, bh - 4);
    }
  }
}

/** Stone courses: bigger blocks than brick, with a lit top edge on each one. */
function ashlarFill(g, size, base, mortar, seed) {
  g.fillStyle = mortar;
  g.fillRect(0, 0, size, size);
  const rows = 12;
  const bw = size / 3;
  const bh = size / rows;
  const r = rng(seed);
  for (let y = 0; y < rows; y += 1) {
    const offset = y % 2 ? bw / 2 : 0;
    for (let x = -bw; x < size + bw; x += bw) {
      const shade = 0.9 + r() * 0.2;
      g.fillStyle = base(shade);
      g.fillRect(x + offset + 2, y * bh + 2, bw - 4, bh - 4);
      g.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.04})`;
      g.fillRect(x + offset + 3, y * bh + 3, bw - 6, 2);
    }
  }
}

/** Rendered concrete panels: flat, fine-grained, with deep vertical joints. */
function panelFill(g, size, base, mortar, seed) {
  g.fillStyle = base(1);
  g.fillRect(0, 0, size, size);
  const r = rng(seed);
  for (let i = 0; i < 7000; i += 1) {
    const x = r() * size;
    const y = r() * size;
    g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.06})` : `rgba(30,32,34,${r() * 0.08})`;
    g.fillRect(x, y, 1 + r() * 2, 1 + r() * 2);
  }
  // panel joints and their shadowed edge
  g.fillStyle = mortar;
  for (let i = 0; i < 3; i += 1) g.fillRect(i * (size / 3), 0, 3, size);
  for (let i = 0; i < 3; i += 1) g.fillRect(0, i * (size / 3), size, 3);
  g.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 3; i += 1) g.fillRect(i * (size / 3) + 3, 0, 2, size);
}

/** A facade wall punched through with three floors of proper windows. The style
 *  swaps the wall material (brick, stone, concrete) but keeps the same window grid,
 *  so the block stays one family while the street stops looking like one building. */
function facadeTexture(base, mortar, seed, style = 'brick') {
  const S = 384;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  if (style === 'stone') ashlarFill(g, S, base, mortar, seed);
  else if (style === 'panel') panelFill(g, S, base, mortar, seed);
  else brickFill(g, S, base, mortar, seed);
  const r = rng(seed + 7);

  // grime settling on the parapet and around the sills
  g.fillStyle = 'rgba(28,26,24,0.16)';
  g.fillRect(0, 0, S, 10);

  // a shallow floor band: reads as a slab edge between storeys
  for (let row = 1; row < 3; row += 1) {
    const y = 12 + row * 122;
    g.fillStyle = 'rgba(255,255,255,0.07)';
    g.fillRect(0, y - 10, S, 3);
    g.fillStyle = 'rgba(24,24,24,0.14)';
    g.fillRect(0, y - 7, S, 2);
  }

  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const ww = 76;
      const wh = 88;
      const x0 = 24 + col * 116;
      const y0 = 20 + row * 122;
      const lit = r() > 0.8;

      // stone lintel above, sill below, with a shadow line under the sill
      g.fillStyle = '#cfc7b6';
      g.fillRect(x0 - 10, y0 - 14, ww + 20, 9);
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fillRect(x0 - 10, y0 - 14, ww + 20, 2);
      g.fillStyle = '#b8b1a1';
      g.fillRect(x0 - 7, y0 + wh + 3, ww + 14, 8);
      g.fillStyle = 'rgba(40,38,36,0.22)';
      g.fillRect(x0 - 7, y0 + wh + 11, ww + 14, 3);

      // frame
      g.fillStyle = '#2b3036';
      g.fillRect(x0 - 4, y0 - 4, ww + 8, wh + 8);

      // glass: sky reflection, or warm light inside
      const glass = g.createLinearGradient(x0, y0, x0 + ww, y0 + wh);
      if (lit) {
        glass.addColorStop(0, '#f8dda4');
        glass.addColorStop(0.5, '#e9b969');
        glass.addColorStop(1, '#c58a41');
      } else {
        glass.addColorStop(0, '#6a8a9f');
        glass.addColorStop(0.42, '#3f586b');
        glass.addColorStop(1, '#232f39');
      }
      g.fillStyle = glass;
      g.fillRect(x0, y0, ww, wh);

      // sky reflection streak and the darker room behind it
      g.fillStyle = 'rgba(255,255,255,0.14)';
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + 34, y0);
      g.lineTo(x0, y0 + 52);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(12,18,24,0.18)';
      g.fillRect(x0, y0 + wh * 0.58, ww, wh * 0.42);

      // mullions and a transom bar
      g.fillStyle = '#22272c';
      g.fillRect(x0 + ww / 2 - 2, y0, 4, wh);
      g.fillRect(x0, y0 + wh / 2 - 2, ww, 4);
      g.fillRect(x0, y0 + wh * 0.24, ww, 2);

      // a third of the windows have something living behind them
      const roll = r();
      if (roll > 0.74) {
        g.fillStyle = 'rgba(236,230,212,0.5)';
        g.fillRect(x0 + 4, y0 + 4, ww / 2 - 8, wh - 8);
      } else if (roll > 0.6) {
        // half-drawn blind, with its folds
        g.fillStyle = 'rgba(226,220,204,0.45)';
        g.fillRect(x0 + 3, y0 + 3, ww - 6, wh * (0.2 + r() * 0.2));
        g.fillStyle = 'rgba(150,146,136,0.3)';
        for (let k = 1; k < 4; k += 1) g.fillRect(x0 + 3, y0 + 3 + (k * wh) / 12, ww - 6, 1);
      } else if (roll > 0.5) {
        // an open sash: one pane swung in, showing the dark room
        g.fillStyle = 'rgba(20,26,32,0.55)';
        g.fillRect(x0 + 4, y0 + 4, ww / 2 - 8, wh - 8);
        g.fillStyle = 'rgba(210,218,224,0.16)';
        g.fillRect(x0 + 6, y0 + 6, 6, wh - 12);
      }

      // a grime streak running down under the sill
      g.fillStyle = 'rgba(44,42,38,0.1)';
      g.fillRect(x0 + 6 + r() * 40, y0 + wh + 12, 10 + r() * 22, 28 + r() * 40);

      // the odd window air-conditioner, propped on the sill
      if (r() > 0.84) {
        const ax = x0 + 6 + r() * 38;
        g.fillStyle = '#8b9198';
        g.fillRect(ax, y0 + wh - 14, 30, 22);
        g.fillStyle = '#5f666d';
        g.fillRect(ax + 3, y0 + wh - 10, 24, 3);
        g.fillRect(ax + 3, y0 + wh - 4, 24, 3);
        g.fillStyle = 'rgba(20,22,24,0.3)';
        g.fillRect(ax - 2, y0 + wh + 8, 34, 4);
      }

      // a plant pot on the sill
      if (r() > 0.72) {
        g.fillStyle = '#7a4a32';
        g.fillRect(x0 + 14 + r() * 30, y0 + wh - 4, 12, 8);
        g.fillStyle = '#4d7a3f';
        g.beginPath();
        g.arc(x0 + 20 + r() * 30, y0 + wh - 6, 7, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  return tex(c);
}

/** Shops are small single-storey shells, so they get a carved-stone front. */
function shopWallTexture(base, mortar) {
  const S = 256;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  brickFill(g, S, base, mortar, 41);
  return tex(c);
}

/**
 * The shared dusk sky: dome, sun and the flat clouds. Both levels call this so
 * the water park is the same world and the same time of day as the street.
 */
export function buildSky(scene, opts = {}) {
  // sky dome. It sits well past the fog range, so fog must not touch it: a
  // fogged dome is a flat grey shell around the whole block, and the painted
  // blue gradient never shows (the park's night sky already opts out the same way).
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(560, 28, 18),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, depthWrite: false, fog: false })
  );
  sky.name = 'day-sky';
  scene.add(sky);

  // the sun itself, sitting where the key light points from
  const dir = new THREE.Vector3(28, 44, 20).normalize();
  const glowCanvas = canvas(128, 128);
  const gg = glowCanvas.getContext('2d');
  const rad = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
  rad.addColorStop(0, 'rgba(255,252,235,1)');
  rad.addColorStop(0.22, 'rgba(255,246,205,0.95)');
  rad.addColorStop(0.55, 'rgba(255,238,180,0.28)');
  rad.addColorStop(1, 'rgba(255,238,180,0)');
  gg.fillStyle = rad;
  gg.fillRect(0, 0, 128, 128);
  const sun = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex(glowCanvas), transparent: true, depthWrite: false, fog: false })
  );
  sun.scale.setScalar(46);
  sun.position.copy(dir.multiplyScalar(210));
  scene.add(sun);

  // a handful of flat stylised clouds, far enough out to sit behind the skyline.
  // Sprites cost almost nothing and give the sky some depth above the blocks.
  // The street's skyline now reaches a 356 m ring, so the city asks for the
  // far ring: the clouds float past the last tower instead of cutting across
  // the windows on the way to it.
  const farClouds = opts.cloudsFar === true;
  const cloudTex = cloudTexture();
  const cr = rng(77);
  for (let i = 0; i < 11; i += 1) {
    // the same random stream on both paths, so the sky keeps its own pattern
    const a = cr() * Math.PI * 2;
    const radRoll = cr();
    const yRoll = cr();
    const tone = cr();
    const wRoll = cr();
    const shapeRoll = cr();
    const cloud = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: cloudTex,
        transparent: true,
        depthWrite: false,
        fog: false,
        opacity: 0.5 + tone * 0.32,
        color: tone > 0.5 ? 0xffffff : 0xeaf2fa,
      })
    );
    if (farClouds) {
      const rad = 390 + radRoll * 70;
      cloud.position.set(Math.cos(a) * rad, 52 + yRoll * 62, Math.sin(a) * rad);
      const w = 100 + wRoll * 110;
      cloud.scale.set(w, w * (0.34 + shapeRoll * 0.14), 1);
    } else {
      const rad = 195 + radRoll * 65;
      cloud.position.set(Math.cos(a) * rad, 30 + yRoll * 42, Math.sin(a) * rad);
      const w = 58 + wRoll * 74;
      cloud.scale.set(w, w * (0.34 + shapeRoll * 0.14), 1);
    }
    scene.add(cloud);
  }
}

/**
 * One window tile: a pier, a window, a mullion and a floor line. The distant
 * towers are never seen close, so a texture carries the whole facade and each
 * tower stays a couple of boxes.
 */
/**
 * One facade tile: two window bays across and two storeys down (6 m by 6.4 m
 * when the UVs are squared to the tower). Two families so the skyline is not
 * one repeated wall: punched windows in masonry, and a ribbon-glass curtain
 * wall. The glass is a cool sky reflection and a few windows are lit warm, like
 * the near blocks, so the far city reads as inhabited at dusk.
 */
function distantFacade(base, win, sill, variant = 'punched', seed = 1) {
  const S = 128;
  const BAY = 64;
  const FLOOR = 64;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  const q = rng(seed * 733 + 29);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);

  // soft tone patches on the wall, so a big tower face is not one flat colour
  for (let i = 0; i < 30; i += 1) {
    g.fillStyle = q() > 0.5
      ? `rgba(255,255,255,${0.03 + q() * 0.05})`
      : `rgba(0,0,0,${0.03 + q() * 0.06})`;
    g.fillRect(q() * S, q() * S, 6 + q() * 34, 2 + q() * 12);
  }

  // glass: a cool reflection from the top left down to a dark room, or a warm
  // lit room for the windows with the lights on
  const pane = (x, y, w, h, lit) => {
    const grd = g.createLinearGradient(x, y, x + w, y + h);
    if (lit) {
      grd.addColorStop(0, '#ffe3a6');
      grd.addColorStop(0.5, '#eeb964');
      grd.addColorStop(1, '#c1863c');
    } else {
      grd.addColorStop(0, '#9dbfd6');
      grd.addColorStop(0.42, win);
      grd.addColorStop(1, '#22323f');
    }
    g.fillStyle = grd;
    g.fillRect(x, y, w, h);
    // reflection wedge across the top corner
    g.fillStyle = lit ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.16)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w * 0.52, y);
    g.lineTo(x, y + h * 0.58);
    g.closePath();
    g.fill();
  };

  if (variant === 'glass') {
    // curtain wall: a glazed band over a stone spandrel, with mullions
    for (let fy = 0; fy < 2; fy += 1) {
      const y = fy * FLOOR;
      // spandrel band between the glazed storeys
      g.fillStyle = sill;
      g.fillRect(0, y + 48, S, 13);
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fillRect(0, y + 48, S, 2);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(0, y + 61, S, 3);
      for (let bx = 0; bx < 2; bx += 1) {
        const x = bx * BAY;
        // the mullion stands on the bay seam, so the tile wraps without a gap
        g.fillStyle = base;
        g.fillRect(x, y + 3, 3, 45);
        g.fillStyle = 'rgba(0,0,0,0.24)';
        g.fillRect(x + 3, y + 3, 2, 45);
        pane(x + 5, y + 3, BAY - 5, 45, q() < 0.13);
        // transom bar across the glass
        g.fillStyle = base;
        g.fillRect(x + 5, y + 25, BAY - 5, 2);
      }
    }
  } else {
    // punched windows in masonry: a recess, a frame, mullions and a stone sill
    for (let fy = 0; fy < 2; fy += 1) {
      const y = fy * FLOOR;
      // the floor band at the foot of each storey
      g.fillStyle = sill;
      g.fillRect(0, y + 52, S, 12);
      g.fillStyle = 'rgba(255,255,255,0.20)';
      g.fillRect(0, y + 52, S, 2);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(0, y + 62, S, 2);
      for (let bx = 0; bx < 2; bx += 1) {
        const x = bx * BAY;
        // pier shading down the bay seam
        g.fillStyle = 'rgba(0,0,0,0.12)';
        g.fillRect(x, y, 3, 52);
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(x + 3, y, 2, 52);
        // a wall patch round the window gives the masonry some grain
        g.fillStyle = q() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
        g.fillRect(x + 8, y + 4, 48, 48);
        // the recess shadow, then the frame
        g.fillStyle = 'rgba(0,0,0,0.26)';
        g.fillRect(x + 10, y + 6, 44, 44);
        g.fillStyle = '#2b3239';
        g.fillRect(x + 12, y + 8, 40, 40);
        pane(x + 14, y + 10, 36, 36, q() < 0.16);
        // mullion, transom and a blind on some windows
        g.fillStyle = '#242b32';
        g.fillRect(x + 31, y + 10, 2, 36);
        g.fillRect(x + 14, y + 27, 36, 2);
        if (q() < 0.3) {
          g.fillStyle = 'rgba(232,224,206,0.42)';
          g.fillRect(x + 14, y + 10, 36, 5 + q() * 14);
        }
        // the stone sill: a pale ledge that catches the light
        g.fillStyle = sill;
        g.fillRect(x + 8, y + 48, 48, 4);
        g.fillStyle = 'rgba(255,255,255,0.28)';
        g.fillRect(x + 8, y + 48, 48, 1);
      }
    }
  }
  return tex(c);
}
/**
 * The floor of the far city: one city block with a road down each side. The
 * tile is seamless across the road centre, so the whole plain can be one plane
 * with a road grid on it instead of a bare slab of slate — from the street the
 * gaps between the distant towers read as streets running away from you.
 *
 * One tile is GRID_TILE metres, which puts a junction about every block.
 */
const GRID_TILE = 74;
function makeCityGridTexture() {
  const S = 512;
  const c = canvas(S, S);
  const g = c.getContext('2d');
  // block ground: dark, slightly warm pavement with grit in it
  g.fillStyle = '#575e66';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i += 1) {
    const l = 0.9 + Math.random() * 0.2;
    g.fillStyle = `rgba(${Math.round(72 * l)},${Math.round(78 * l)},${Math.round(84 * l)},0.5)`;
    g.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 9, 2 + Math.random() * 6);
  }
  // road: half a carriageway on each edge, so the seam is the centre line
  const W = 30;           // half a road, about 11 m across the full width
  g.fillStyle = '#1e2227';
  g.fillRect(0, 0, W, S);
  g.fillRect(S - W, 0, W, S);
  g.fillRect(0, 0, S, W);
  g.fillRect(0, S - W, S, W);
  // wear on the asphalt so a long road is not a flat stripe
  for (let i = 0; i < 900; i += 1) {
    const l = 0.85 + Math.random() * 0.3;
    g.fillStyle = `rgba(${Math.round(40 * l)},${Math.round(44 * l)},${Math.round(50 * l)},0.45)`;
    const x = Math.random() * S;
    const y = Math.random() * S;
    const near = Math.min(x, y, S - x, S - y) < W + 4;
    if (near) g.fillRect(x, y, 3 + Math.random() * 7, 3 + Math.random() * 7);
  }
  // kerb and a pale sidewalk strip on each side of the road
  g.fillStyle = '#9aa1a9';
  g.fillRect(W, 0, 3, S);
  g.fillRect(S - W - 3, 0, 3, S);
  g.fillRect(0, W, S, 3);
  g.fillRect(0, S - W - 3, S, 3);
  g.fillStyle = '#666d75';
  g.fillRect(W + 3, 0, 7, S);
  g.fillRect(S - W - 10, 0, 7, S);
  g.fillRect(0, W + 3, S, 7);
  g.fillRect(0, S - W - 10, S, 7);
  // centre line, dashed down both roads, split across the seam
  g.fillStyle = 'rgba(226,226,206,0.3)';
  for (let y = 6; y < S; y += 34) {
    g.fillRect(0, y, 3, 15);
    g.fillRect(S - 3, y, 3, 15);
    g.fillRect(y, 0, 15, 3);
    g.fillRect(y, S - 3, 15, 3);
  }
  return tex(c);
}

/** A tower colour, taken down a step: crowns, parapets and plant read darker
 *  than the wall under them, which is what gives a distant block its shape. */
function shadeHex(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * k);
  const g = Math.round(((n >> 8) & 255) * k);
  const b = Math.round((n & 255) * k);
  return (r << 16) | (g << 8) | b;
}


/**
 * East transition quarter. The opening view used to run from the plaza and the
 * yard straight into a flat grey ring of distant towers: the horizon read as a
 * painted wall. This is three staggered rows of nearer, warmer buildings
 * between the playable block and the blue distance — low corners behind the
 * yard, taller mid-rise with setbacks, then a far row and one landmark tower
 * closing the avenue. They step up in height and fade in saturation so the
 * skyline reads as distance. Scenery only: beyond the yard, no colliders.
 */
function buildEastTransition(scene) {
  const r = rng(8147);
  const palettes = [
    [(s) => `rgb(${Math.round(146 * s)},${Math.round(84 * s)},${Math.round(66 * s)})`, '#6b4a42', 'brick'],
    [(s) => `rgb(${Math.round(186 * s)},${Math.round(160 * s)},${Math.round(130 * s)})`, '#8b8177', 'stone'],
    [(s) => `rgb(${Math.round(132 * s)},${Math.round(126 * s)},${Math.round(120 * s)})`, '#68625c', 'panel'],
    [(s) => `rgb(${Math.round(116 * s)},${Math.round(84 * s)},${Math.round(62 * s)})`, '#58483d', 'brick'],
    [(s) => `rgb(${Math.round(198 * s)},${Math.round(178 * s)},${Math.round(150 * s)})`, '#968b7b', 'stone'],
  ];
  const mats = palettes.map((p, i) => new THREE.MeshLambertMaterial({
    map: facadeTexture(p[0], p[1], 310 + i * 17, p[2]),
    name: 'east-transition-facade',
  }));
  const trimMat = new THREE.MeshLambertMaterial({ color: 0xa99b83, name: 'east-transition-trim' });
  const capMat = new THREE.MeshLambertMaterial({ color: 0x686663, name: 'east-transition-cap' });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x766e63, name: 'east-transition-roof' });
  const tankMat = new THREE.MeshLambertMaterial({ color: 0x6f5a45, name: 'east-transition-tank' });
  const ironMat = new THREE.MeshLambertMaterial({ color: 0x3b4147, name: 'east-transition-iron' });
  const groups = palettes.map(() => []);
  const trims = [];
  const caps = [];
  const roofs = [];
  const tanks = [];
  const irons = [];

  // one window bay roughly every four metres and one storey every 3.4 m,
  // matching the playable blocks so the transition joins them instead of
  // switching to a different scale
  const litBox = (w, h, d, x, z, baseY = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv;
    const rx = Math.max(1, Math.round(w / 4));
    const ry = Math.max(1, Math.round(h / 3.4));
    const rz = Math.max(1, Math.round(d / 4));
    for (let i = 0; i < uv.count; i += 1) {
      const face = Math.floor(i / 4);
      const su = face < 2 ? rz : rx;
      const sv = face < 2 ? ry : face < 4 ? rz : ry;
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
    geo.translate(x, baseY + h / 2, z);
    return geo;
  };
  const slab = (w, h, d, x, y, z) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(x, y, z);
    return geo;
  };

  const add = ({ xFront, z, len, depth, h, pal, row, balcony = false }) => {
    const xc = xFront + depth / 2;
    // main shaft
    groups[pal].push(litBox(depth, h, len, xc, z, 0));
    // stepped upper storeys on taller blocks, set back from the west face
    let topH = h;
    if (h > 20 && row > 0) {
      const stepH = h * (0.18 + r() * 0.12);
      const stepD = depth * (0.58 + r() * 0.14);
      const stepL = len * (0.62 + r() * 0.14);
      groups[pal].push(litBox(stepD, stepH, stepL, xc + (depth - stepD) * 0.22, z, h));
      topH = h + stepH;
      caps.push(slab(stepD + 0.5, 0.8, stepL + 0.5, xc + (depth - stepD) * 0.22, h + stepH - 0.4, z));
      if (h > 38) {
        const crownH = 2.4 + r() * 3.0;
        groups[pal].push(litBox(stepD * 0.58, crownH, stepL * 0.58, xc + (depth - stepD) * 0.22, z, topH));
        topH += crownH;
      }
    }
    // cornice band, parapet and roof slab: every block gets a real top edge
    trims.push(slab(depth + 0.7, 0.55, len + 0.7, xc, topH - 0.27, z));
    caps.push(slab(depth - 0.6, 0.5, len - 0.6, xc, topH + 0.2, z));
    roofs.push(slab(depth - 0.9, 0.12, len - 0.9, xc, topH + 0.5, z));
    // pale corner piers and a centre pier on the west face break the wall into bays
    const faceX = xFront - 0.14;
    for (const dz of [-len / 2 + 0.3, 0, len / 2 - 0.3]) {
      trims.push(slab(0.42, h - 0.8, dz === 0 ? 0.55 : 0.8, faceX, (h - 0.8) / 2, z + dz));
    }
    // floor string courses catch light and give the facade shadow lines
    const bands = Math.max(2, Math.floor(h / 7));
    for (let i = 1; i < bands; i += 1) {
      trims.push(slab(0.34, 0.24, len - 0.3, faceX, (h * i) / bands, z));
    }
    // shopfront awning band at street level on the nearest row
    if (row === 0) {
      irons.push(slab(1.1, 0.26, len - 1.4, xFront - 0.55, 3.55, z));
      caps.push(slab(0.5, 3.2, len - 1.8, xFront - 0.06, 1.6, z));
    }
    // balconies on the low corners make the near row feel inhabited
    if (balcony) {
      for (let i = 1; i <= 3; i += 1) {
        const by = 2.7 + i * 3.1;
        if (by > h - 1.4) break;
        trims.push(slab(0.85, 0.14, len * 0.5, xFront - 0.42, by, z));
        irons.push(slab(0.06, 0.72, len * 0.5, xFront - 0.82, by + 0.4, z));
      }
    }
    // roof plant: a lift bulkhead, plus a timber water tank on some
    const plantW = 2.4 + r() * 2.2;
    const plantD = 2.2 + r() * 2.4;
    const plantH = 1.6 + r() * 1.8;
    const px = xc + (r() - 0.5) * (depth - plantW - 2);
    const pz = z + (r() - 0.5) * Math.max(0.5, len - plantD - 2);
    roofs.push(slab(plantW, plantH, plantD, px, topH + 0.5 + plantH / 2, pz));
    caps.push(slab(plantW + 0.35, 0.2, plantD + 0.35, px, topH + 0.5 + plantH + 0.08, pz));
    if (r() > 0.38) {
      const tx = xc + (r() - 0.5) * Math.max(0.5, depth - 4);
      const tz = z + (r() - 0.5) * Math.max(0.5, len - 4);
      const tr = 1.15 + r() * 0.55;
      const tank = new THREE.CylinderGeometry(tr, tr * 1.05, 3.2 + r() * 1.2, 12);
      tank.translate(tx, topH + 0.5 + 2.0 + tr, tz);
      tanks.push(tank);
      const cone = new THREE.ConeGeometry(tr * 1.12, 1.1, 12);
      cone.translate(tx, topH + 0.5 + 3.1 + tr * 1.6, tz);
      tanks.push(cone);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        irons.push(slab(0.16, 2.2, 0.16, tx + sx * tr * 0.72, topH + 1.6, tz + sz * tr * 0.72));
      }
    }
    // a rooftop mast on the tall end towers
    if (topH > 48) {
      const mh = 5 + r() * 6;
      irons.push(slab(0.22, mh, 0.22, xc, topH + 0.5 + mh / 2, z));
      irons.push(slab(0.1, 0.1, 1.9, xc, topH + 0.5 + mh - 1.2, z));
    }
    return topH;
  };

  // ── row A: low corners either side of the yard mouth, x fronts 143–150
  for (const s of [-1, 1]) {
    add({ xFront: 143 + r() * 2, z: s * 18.6, len: 11.2, depth: 13 + r() * 2, h: 12.5 + r() * 2.2, pal: s > 0 ? 0 : 1, row: 0, balcony: true });
    add({ xFront: 146 + r() * 2, z: s * 31.4, len: 11.8, depth: 14 + r() * 3, h: 16.5 + r() * 3, pal: s > 0 ? 1 : 3, row: 0, balcony: true });
    add({ xFront: 145 + r() * 3, z: s * 45.0, len: 12.2, depth: 12 + r() * 4, h: 13.5 + r() * 2.5, pal: s > 0 ? 3 : 4, row: 0 });
  }

  // ── row B: mid-rise, taller and deeper, x fronts 164–184
  const mids = [
    [-50, 14.5, 20, 25, 2], [-34, 14.0, 21, 34, 0], [-17.5, 14.6, 19, 23, 4],
    [17.5, 14.6, 20, 27, 1], [33.5, 14.2, 19, 24, 3], [49, 15.0, 22, 35, 2],
  ];
  for (const [z, len, depth, h, pal] of mids) {
    add({ xFront: 164 + r() * 7, z, len, depth, h, pal, row: 1, balcony: h < 28 });
  }

  // ── row C: far row closing the vista, x fronts 204–234
  const fars = [
    [-53, 18, 23, 43, 1], [-34, 17, 25, 53, 4], [-15.5, 16, 23, 39, 2],
    [15.5, 17, 25, 46, 0], [33.5, 18, 23, 58, 1], [52, 17, 25, 41, 3],
  ];
  for (const [z, len, depth, h, pal] of fars) {
    add({ xFront: 204 + r() * 9, z, len, depth, h, pal, row: 2 });
  }
  // the landmark on the avenue axis: stepped and spired, pale enough to sink
  // into the haze behind it
  const lx = 214;
  const lz = 0.5;
  const lh = 62;
  const lPal = 4;
  groups[lPal].push(litBox(22, lh, 16, lx + 11, lz, 0));
  groups[lPal].push(litBox(16, 12, 12, lx + 12, lz, lh));
  groups[lPal].push(litBox(10, 9, 8, lx + 13, lz, lh + 12));
  {
    trims.push(slab(23, 0.7, 17, lx + 11, lh - 0.35, lz));
    trims.push(slab(17, 0.6, 13, lx + 12, lh + 11.7, lz));
    trims.push(slab(11, 0.5, 9, lx + 13, lh + 20.7, lz));
    const spire = new THREE.ConeGeometry(1.1, 9, 6);
    spire.translate(lx + 13, lh + 20 + 4.5, lz);
    caps.push(spire);
    caps.push(slab(16.6, 0.6, 12.6, lx + 12, lh + 12.3, lz));
  }
  // narrow shadow slot windows up the landmark's west face
  for (let i = 0; i < 10; i += 1) {
    irons.push(slab(0.16, 3.2, 0.7, lx - 0.12, 6 + i * 5.6, lz + ((i % 2) - 0.5) * 3.8));
  }

  for (let i = 0; i < groups.length; i += 1) {
    if (!groups[i].length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(groups[i], false), mats[i]);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const addMerged = (geos, mat, shadows = false) => {
    if (!geos.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  addMerged(trims, trimMat);
  addMerged(caps, capMat);
  addMerged(roofs, roofMat);
  addMerged(tanks, tankMat);
  addMerged(irons, ironMat);
}

/**
 * The city past the block. The play area had a near row and a second row and
 * then it stopped: beyond them the skyline dropped straight into bare sky, so
 * the neighbourhood read as a film set with nothing behind it. This is the rest
 * of the city — rings of towers stepping out to the horizon, with low roofs and
 * pocket parks filling the ground between them. The nearest ring is warm brick
 * and stone like the street; the rings behind it turn to glass and pale steel
 * as the haze takes them.
 *
 * Scenery only: no colliders, no shadow casters, every piece merged into a
 * handful of meshes per material, so a phone pays a few draw calls for the
 * whole horizon.
 */
function buildDistantSkyline(scene) {
  const r = rng(6412);

  // the detailed street plane ends at the block edge; this gives everything
  // past it a floor instead of a hole of sky under the towers, and puts the
  // far city's road grid on that floor
  const grid = makeCityGridTexture();
  const span = 1700;
  grid.repeat.set(span / GRID_TILE, span / GRID_TILE);
  const plain = new THREE.Mesh(
    new THREE.PlaneGeometry(span, span, 1, 1),
    new THREE.MeshLambertMaterial({ map: grid })
  );
  plain.rotation.x = -Math.PI / 2;
  plain.position.y = -0.08;
  plain.receiveShadow = false;
  scene.add(plain);

  // facade palettes: warm masonry near the block, cool glass and stone further
  // out. Every tower picks one, so no two neighbours share a wall colour.
  const PAL = {
    brick: { base: '#a05a43', win: '#4e6e87', sill: '#cbb99a', seed: 11 },
    terra: { base: '#ba7b5c', win: '#4c6d86', sill: '#ddc8a6', seed: 23 },
    sand:  { base: '#c8b593', win: '#4d6e87', sill: '#e8d9bb', seed: 37 },
    stone: { base: '#ada391', win: '#486780', sill: '#dad1bd', seed: 41 },
    cream: { base: '#d3cab4', win: '#4e6e87', sill: '#eee7d4', seed: 53 },
    steel: { base: '#7f909f', win: '#3d5f7b', sill: '#becbd6', seed: 67 },
    slate: { base: '#677a8d', win: '#35536c', sill: '#9cafc0', seed: 71 },
    teal:  { base: '#6e9298', win: '#315e6e', sill: '#b6d2d6', seed: 83 },
  };

  const facadeCache = new Map();
  const facadeFor = (name, variant) => {
    const key = `${name}:${variant}`;
    if (!facadeCache.has(key)) {
      const p = PAL[name];
      facadeCache.set(key, new THREE.MeshLambertMaterial({
        map: distantFacade(p.base, p.win, p.sill, variant, p.seed + (variant === 'glass' ? 5 : 0)),
      }));
    }
    return facadeCache.get(key);
  };

  // geometry buckets: facades keyed by material, trims keyed by palette,
  // shared pale copings, tanks, masts, roof beacons, sign boards and parks
  const wallGeos = new Map();
  const trimGeos = new Map();
  const signGeos = new Map();
  const copingGeos = [];
  const tankGeos = [];
  const mastGeos = [];
  const beaconGeos = [];
  const parkGeos = [];
  const leafGeos = [];
  const push = (map, key, geo) => {
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(geo);
  };

  // a wall block with its window grid squared to the tower: 3 m bays, 3.2 m
  // storeys, matching the playable blocks so the far city joins them cleanly
  const litBox = (w, d, h, base, x, z) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv;
    const rx = Math.max(1, Math.round(w / 6));
    const ry = Math.max(1, Math.round(h / 6.4));
    const rz = Math.max(1, Math.round(d / 6));
    for (let i = 0; i < uv.count; i += 1) {
      const face = Math.floor(i / 4); // +x -x +y -y +z -z
      const su = face < 2 ? rz : rx;
      const sv = face < 2 ? ry : face < 4 ? rz : ry;
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
    geo.translate(x, base + h / 2, z);
    return geo;
  };
  // a plain stone block for crowns, cornices, parapets and plinths
  const block = (w, d, h, x, baseY, z, ry = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (ry) geo.rotateY(ry);
    geo.translate(x, baseY + h / 2, z);
    return geo;
  };
  // a four-sided pyramid cap, turned on its diagonal so it reads as a roof
  const pyramid = (w, d, h, x, baseY, z) => {
    const spanMin = Math.min(w, d);
    const geo = new THREE.ConeGeometry(spanMin * 0.62, h, 4);
    geo.rotateY(Math.PI / 4);
    geo.scale(w / spanMin, 1, d / spanMin);
    geo.translate(x, baseY + h / 2, z);
    return geo;
  };

  // keep the far scenery off the playable block and off the eastern rows that
  // already fill the view behind the yard
  const clearOfBlock = (x, z) =>
    !((Math.abs(x) < 162 && Math.abs(z) < 68) || (x > 130 && x < 248 && Math.abs(z) < 94));

  const SIGN_COLOURS = [0x9c4638, 0x2c6f8c, 0x2f7a58];

  // ---- the towers: four rings, each further and taller than the last ------
  // [count, radius range, height range, footprint range, palettes]
  const tiers = [
    { n: 48, rad: [104, 156], h: [15, 46], w: [11, 24], pals: ['brick', 'terra', 'sand', 'stone', 'steel'] },
    { n: 30, rad: [152, 196], h: [58, 118], w: [16, 32], pals: ['stone', 'cream', 'steel', 'teal', 'brick', 'sand'] },
    { n: 32, rad: [224, 288], h: [92, 162], w: [24, 46], pals: ['steel', 'slate', 'teal', 'cream', 'sand'] },
    { n: 30, rad: [300, 356], h: [126, 208], w: [32, 60], pals: ['steel', 'slate', 'teal', 'cream'] },
  ];

  for (const t of tiers) {
    for (let i = 0; i < t.n; i += 1) {
      const a = ((i + r() * 0.72) / t.n) * Math.PI * 2;
      const rad = t.rad[0] + r() * (t.rad[1] - t.rad[0]);
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      if (!clearOfBlock(x, z)) continue;
      const w = t.w[0] + r() * (t.w[1] - t.w[0]);
      const d = t.w[0] + r() * (t.w[1] - t.w[0]);
      // the tallest cluster sits down the street the player actually looks
      const lift = 1 + 0.3 * Math.max(0, Math.cos(a));
      const h = (t.h[0] + r() * (t.h[1] - t.h[0])) * lift;
      const palName = t.pals[Math.floor(r() * t.pals.length)];
      const variant = r() < 0.42 ? 'glass' : 'punched';
      const mat = facadeFor(palName, variant);

      // the body: a wide podium block with a set-back shaft above it
      const lowerH = h * (0.56 + r() * 0.2);
      const midW = w * (0.5 + r() * 0.26);
      const midD = d * (0.5 + r() * 0.26);
      push(wallGeos, mat, litBox(w, d, lowerH, 0, x, z));
      push(wallGeos, mat, litBox(midW, midD, h - lowerH, lowerH, x, z));
      // a stone plinth grounds the tower on the pavement
      push(trimGeos, palName, block(w + 1.4, d + 1.4, 2.4, x, 0, z));
      // cornice bands at the podium and the shaft, so each step has an edge
      push(trimGeos, palName, block(w + 0.7, d + 0.7, 0.9, x, lowerH - 0.9, z));
      push(trimGeos, palName, block(midW + 0.7, midD + 0.7, 1.0, x, h - 1.0, z));

      // the crown: some towers step up again, some get a pyramid, some a flat cap
      let topH = h;
      const capRoll = r();
      const pyramidCap = capRoll >= 0.46 && capRoll < 0.7;
      if (h > 104 && capRoll < 0.46) {
        const stepW = midW * (0.56 + r() * 0.16);
        const stepD = midD * (0.56 + r() * 0.16);
        const stepH = h * (0.1 + r() * 0.09);
        push(wallGeos, mat, litBox(stepW, stepD, stepH, h, x, z));
        push(trimGeos, palName, block(stepW + 0.6, stepD + 0.6, 0.8, x, h + stepH - 0.8, z));
        copingGeos.push(block(stepW + 0.9, stepD + 0.9, 0.3, x, h + stepH, z));
        topH = h + stepH;
      } else if (pyramidCap) {
        // a pale stone pyramid: a real roof instead of a cut-off slab
        const capH = Math.max(5, Math.min(midW, midD) * (0.36 + r() * 0.18));
        copingGeos.push(pyramid(midW * 1.06, midD * 1.06, capH, x, h, z));
        topH = h + capH;
      } else {
        copingGeos.push(block(midW + 0.9, midD + 0.9, 0.35, x, h, z));
      }

      // rooftops need plant: a lift bulkhead on most, a timber water tank on
      // some, an antenna mast and a red beacon on the tallest
      if (!pyramidCap && r() > 0.35) {
        const pw = midW * (0.26 + r() * 0.2);
        const pd = midD * (0.26 + r() * 0.2);
        push(trimGeos, palName, block(pw, pd, 2.2 + r() * 3.4, x + (r() - 0.5) * midW * 0.3, topH, z + (r() - 0.5) * midD * 0.3));
      }
      if (r() < 0.3) {
        // a water tank on four legs, perched on the podium roof
        const tx = x + (r() - 0.5) * Math.max(1, w - midW - 3);
        const tz = z + (r() - 0.5) * Math.max(1, d - midD - 3);
        const tr = 1.2 + r() * 0.8;
        const th = 3.2 + r() * 1.0;
        const barrel = new THREE.CylinderGeometry(tr, tr * 1.04, th, 12);
        barrel.translate(tx, lowerH + 1.3 + th / 2, tz);
        tankGeos.push(barrel);
        const lid = new THREE.ConeGeometry(tr * 1.12, 1.1, 12);
        lid.translate(tx, lowerH + 1.3 + th + 0.55, tz);
        tankGeos.push(lid);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            mastGeos.push(block(0.22, 0.22, 1.3, tx + sx * tr * 0.66, lowerH, tz + sz * tr * 0.66));
          }
        }
      }
      // corner pilasters: a pale edge that catches the sun down the facade
      if (r() > 0.5) {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            push(trimGeos, palName, block(1.0, 1.0, lowerH, x + sx * (w / 2 - 0.25), 0, z + sz * (d / 2 - 0.25)));
          }
        }
      }
      // a roof sign on the shorter towers, facing away down its own street
      if (!pyramidCap && h < 96 && r() < 0.3) {
        const sw = midW * (0.56 + r() * 0.14);
        const sh = 2.4 + r() * 1.8;
        const colour = SIGN_COLOURS[Math.floor(r() * SIGN_COLOURS.length)];
        const ox = Math.cos(a);
        const oz = Math.sin(a);
        const signX = x + ox * (midW * 0.5 + 0.6);
        const signZ = z + oz * (midD * 0.5 + 0.6);
        const ry = Math.PI / 2 - a;
        push(signGeos, colour, block(sw, 0.35, sh, signX, topH + 1.6, signZ, ry));
        copingGeos.push(block(sw * 0.92, 0.42, 0.3, signX, topH + 1.6 + sh - 0.1, signZ, ry));
        for (const s of [-1, 1]) {
          mastGeos.push(block(0.18, 0.18, 1.8, signX - oz * s * sw * 0.36 + ox * -0.15, topH - 0.1, signZ + ox * s * sw * 0.36, ry));
        }
      }
      // red aircraft beacons on the tall roofs, unlit so they still read in haze
      if (topH > 96 && r() < 0.8) beaconGeos.push(block(1.6, 1.6, 1.6, x, topH + 0.5, z));
      if (h > 118 && r() < 0.55) {
        const mh = 10 + r() * 18;
        mastGeos.push(block(0.55, 0.55, mh, x, topH, z));
        beaconGeos.push(block(1.3, 1.3, 1.3, x, topH + mh, z));
      }
    }
  }

  // ---- the low roofs: short blocks carry the street grid out under the tall
  // rings, so the far city has no bare ground between towers from the air ----
  const lowPals = ['brick', 'terra', 'sand', 'stone', 'cream', 'steel'];
  const lowSets = [
    { n: 54, rad: [112, 190], h: [7, 19], w: [9, 18] },
    { n: 46, rad: [196, 306], h: [10, 26], w: [12, 26] },
    { n: 30, rad: [310, 390], h: [14, 34], w: [16, 32] },
  ];
  for (const t of lowSets) {
    for (let i = 0; i < t.n; i += 1) {
      const a = ((i + r() * 0.8) / t.n) * Math.PI * 2;
      const rad = t.rad[0] + r() * (t.rad[1] - t.rad[0]);
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      if (!clearOfBlock(x, z)) continue;
      const palName = lowPals[Math.floor(r() * lowPals.length)];
      const variant = r() < 0.35 ? 'glass' : 'punched';
      const w = t.w[0] + r() * (t.w[1] - t.w[0]);
      const d = t.w[0] + r() * (t.w[1] - t.w[0]);
      const h = t.h[0] + r() * (t.h[1] - t.h[0]);
      push(wallGeos, facadeFor(palName, variant), litBox(w, d, h, 0, x, z));
      // cornice, pale coping and a little roof plant on every low block
      push(trimGeos, palName, block(w + 0.5, d + 0.5, 0.7, x, h - 0.7, z));
      copingGeos.push(block(w + 0.8, d + 0.8, 0.3, x, h, z));
      if (r() < 0.32) {
        push(trimGeos, palName, block(
          w * (0.26 + r() * 0.12),
          d * (0.26 + r() * 0.12),
          1.4 + r() * 1.6,
          x + (r() - 0.5) * w * 0.3,
          h + 0.2,
          z + (r() - 0.5) * d * 0.3,
        ));
      }
    }
  }

  // ---- pocket parks: green squares with a stand of trees on the plain, so
  // the ground between the towers is not all asphalt from the air ------------
  const parkRng = rng(9182);
  for (let i = 0; i < 13; i += 1) {
    const a = ((i + parkRng() * 0.7) / 13) * Math.PI * 2;
    const rad = 150 + parkRng() * 200;
    const x = Math.cos(a) * rad;
    const z = Math.sin(a) * rad;
    const pw = 28 + parkRng() * 40;
    const pd = 28 + parkRng() * 40;
    if (!clearOfBlock(x, z)) continue;
    // the lawn: a thin green square just above the city plain
    const lawn = new THREE.PlaneGeometry(pw, pd);
    lawn.rotateX(-Math.PI / 2);
    lawn.translate(x, 0.02, z);
    parkGeos.push(lawn);
    // trees: low round canopies scattered over the lawn
    const count = 10 + Math.floor(parkRng() * 12);
    for (let k = 0; k < count; k += 1) {
      const tx = x + (parkRng() - 0.5) * (pw - 8);
      const tz = z + (parkRng() - 0.5) * (pd - 8);
      const tr = 2.4 + parkRng() * 1.8;
      const crown = new THREE.SphereGeometry(tr, 6, 4);
      crown.translate(tx, tr * 0.82, tz);
      leafGeos.push(crown);
    }
  }

  // ---- merge and add: one mesh per material, no shadows, scenery only ------
  for (const [mat, geos] of wallGeos) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    scene.add(mesh);
    for (const g of geos) g.dispose();
  }
  for (const [name, geos] of trimGeos) {
    const mat = new THREE.MeshLambertMaterial({ color: shadeHex(PAL[name].base, 0.8) });
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    scene.add(mesh);
    for (const g of geos) g.dispose();
  }
  const addMerged = (geos, mat) => {
    if (!geos.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    scene.add(mesh);
    for (const g of geos) g.dispose();
  };
  addMerged(copingGeos, new THREE.MeshLambertMaterial({ color: 0xcdc9bc }));
  addMerged(tankGeos, new THREE.MeshLambertMaterial({ color: 0x6f5a48 }));
  addMerged(mastGeos, new THREE.MeshLambertMaterial({ color: 0x4d5560 }));
  addMerged(beaconGeos, new THREE.MeshBasicMaterial({ color: 0xff6a52, fog: true }));
  addMerged(parkGeos, new THREE.MeshLambertMaterial({ color: 0x5e8f52 }));
  addMerged(leafGeos, new THREE.MeshLambertMaterial({ color: 0x4b8745 }));
  for (const [colour, geos] of signGeos) {
    addMerged(geos, new THREE.MeshLambertMaterial({ color: colour }));
  }
}

export function buildCity(scene, shops = []) {
  const r = rng(2026);
  const blocks = [];
  const shopGroups = new Map();
  let wreckingCrane = null;

  buildSky(scene, { cloudsFar: true });

  // [wall colour, mortar/joint colour, wall style]. Three families, one window grid:
  // the street reads as a neighbourhood rather than one repeated building.
  const palettes = [
    [(s) => `rgb(${Math.round(132 * s)},${Math.round(72 * s)},${Math.round(58 * s)})`, '#6b4a42', 'brick'],
    [(s) => `rgb(${Math.round(178 * s)},${Math.round(152 * s)},${Math.round(124 * s)})`, '#8b8177', 'stone'],
    [(s) => `rgb(${Math.round(120 * s)},${Math.round(124 * s)},${Math.round(130 * s)})`, '#5d6167', 'panel'],
    [(s) => `rgb(${Math.round(96 * s)},${Math.round(74 * s)},${Math.round(58 * s)})`, '#4f463f', 'brick'],
    [(s) => `rgb(${Math.round(188 * s)},${Math.round(180 * s)},${Math.round(166 * s)})`, '#8f8a80', 'stone'],
    [(s) => `rgb(${Math.round(166 * s)},${Math.round(120 * s)},${Math.round(96 * s)})`, '#7d6255', 'brick'],
    [(s) => `rgb(${Math.round(142 * s)},${Math.round(140 * s)},${Math.round(132 * s)})`, '#6f6d66', 'panel'],
  ];
  const facadeMats = palettes.map(
    (p, i) => new THREE.MeshLambertMaterial({ map: facadeTexture(p[0], p[1], 100 + i * 13, p[2]) })
  );

  // Warm brick leads, stone and concrete are the accents: the same handful of
  // tones as before, weighted so the block still reads as a brick city.
  const pickPalette = () => {
    const v = r();
    if (v < 0.24) return 0;
    if (v < 0.46) return 1;
    if (v < 0.6) return 2;
    if (v < 0.76) return 3;
    if (v < 0.88) return 4;
    if (v < 0.95) return 5;
    return 6;
  };

  const escapes = [];
  const streetBlocks = [];
  // every solid the street draws that needs its own collider: roof plant, fire
  // escape decks, lamp posts, crane steel. main.js turns this list into bodies.
  const solids = [];

  // The whole skyline is baked into one mesh per facade palette: a few draw calls
  // instead of a few hundred, which is what a phone actually notices.
  const buildingGeos = new Map();
  const capMat = new THREE.MeshLambertMaterial({ color: 0x6a6f76 });
  const copingMat = new THREE.MeshLambertMaterial({ color: 0xa8a396 });
  const clutterMat = new THREE.MeshLambertMaterial({ color: 0x7c828a });
  const tankMat = new THREE.MeshLambertMaterial({ color: 0x6b5a4a });
  const ironMat = new THREE.MeshLambertMaterial({ color: 0x424951 });
  const roofSignMats = [0x2f5d4c, 0x7a3a32, 0x2f6f9e].map(
    (c) => new THREE.MeshLambertMaterial({ color: c })
  );

  const frontGeos = [];

  // merged per material *and* per 50 m stretch, so the far skyline can still be
  // frustum-culled instead of being drawn from one end of the map to the other
  const BAND = 50;
  const collect = (material, geo, x, y, z) => {
    geo.translate(x, y, z);
    let bands = buildingGeos.get(material);
    if (!bands) {
      bands = new Map();
      buildingGeos.set(material, bands);
    }
    const band = Math.floor(x / BAND);
    if (!bands.has(band)) bands.set(band, []);
    bands.get(band).push(geo);
  };

  const addBuilding = (x, z, w, d, h, pick, streetFace = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    // bake the window tiling into the UVs so one shared material serves every block,
    // per face, so a deep side wall does not stretch the windows out of shape
    const uv = geo.attributes.uv;
    const rx = Math.max(1, Math.round(w / 9));
    const ry = Math.max(1, Math.round(h / 9));
    const rz = Math.max(1, Math.round(d / 9));
    for (let i = 0; i < uv.count; i += 1) {
      const face = Math.floor(i / 4); // +x -x +y -y +z -z
      const su = face < 2 ? rz : rx;
      const sv = face < 2 ? ry : face < 4 ? rz : ry;
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
    collect(facadeMats[pick], geo, x, h / 2 - 0.4, z);
    // The drawn roof is not the top of the wall: the parapet cap runs from
    // h − 0.45 to h + 0.05 and is the surface a body actually lands on. The
    // collider used to stop at the wall (h − 0.4), which is why fliers sank
    // knee-deep into every roof. Keep the bottom at the street and end on the cap.
    blocks.push({ pos: { x, y: h / 2 - 0.175, z }, half: { x: w / 2, y: h / 2 + 0.225, z: d / 2 } });

    // parapet cap, then a pale stone coping on top of it: the roofline gets a
    // bright edge against the sky instead of ending in a flat grey slab
    collect(capMat, new THREE.BoxGeometry(w * 1.04, 0.5, d * 1.04), x, h - 0.2, z);
    collect(copingMat, new THREE.BoxGeometry(w * 1.1, 0.16, d * 1.1), x, h + 0.06, z);

    // rooftop plant: the skyline reads as working buildings, not blank boxes
    if (r() > 0.32) {
      // stair hut (a little doorway and its own flat roof)
      const hw = w * 0.26;
      const hd = d * 0.26;
      const hx = x + (r() - 0.5) * (w - hw) * 0.7;
      const hz = z + (r() - 0.5) * (d - hd) * 0.7;
      collect(clutterMat, new THREE.BoxGeometry(hw, 2.3, hd), hx, h + 1.15, hz);
      collect(ironMat, new THREE.BoxGeometry(hw * 1.1, 0.16, hd * 1.1), hx, h + 2.35, hz);
      solids.push({ pos: { x: hx, y: h + 1.215, z: hz }, half: { x: hw / 2, y: 1.215, z: hd / 2 } });
    }
    if (r() > 0.42) {
      // an air-conditioning condenser with its fan grill
      const ax = x + (r() - 0.5) * w * 0.6;
      const az = z + (r() - 0.5) * d * 0.6;
      collect(clutterMat, new THREE.BoxGeometry(1.5, 0.85, 1.1), ax, h + 0.6, az);
      collect(ironMat, new THREE.CylinderGeometry(0.42, 0.42, 0.08, 10), ax, h + 1.05, az);
      solids.push({ pos: { x: ax, y: h + 0.63, z: az }, half: { x: 0.75, y: 0.43, z: 0.55 } });
    }
    if (r() > 0.5) {
      // vent stacks and a chimney pot
      for (let k = 0; k < 2; k += 1) {
        collect(
          ironMat,
          new THREE.CylinderGeometry(0.15, 0.15, 1.1 + r() * 0.7, 6),
          x + (r() - 0.5) * w * 0.7,
          h + 0.75,
          z + (r() - 0.5) * d * 0.7
        );
      }
    }
    if (r() > 0.68) {
      // water tank on a proper timber frame, with a conical lid
      const tx = x + (r() - 0.5) * w * 0.5;
      const tz = z + (r() - 0.5) * d * 0.5;
      const rad = Math.max(0.9, w * 0.1);
      collect(tankMat, new THREE.CylinderGeometry(rad, rad, 2.4, 10), tx, h + 1.9, tz);
      collect(ironMat, new THREE.ConeGeometry(rad * 1.12, 0.8, 10), tx, h + 3.5, tz);
      // the tank is a solid drum: a box round the barrel is close enough and cheap
      solids.push({ pos: { x: tx, y: h + 1.9, z: tz }, half: { x: rad, y: 1.2, z: rad } });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          collect(
            ironMat,
            new THREE.BoxGeometry(0.12, 1.4, 0.12),
            tx + sx * rad * 0.62,
            h + 0.7,
            tz + sz * rad * 0.62
          );
        }
      }
      collect(ironMat, new THREE.BoxGeometry(rad * 1.7, 0.1, 0.1), tx, h + 1.2, tz);
    }
    // a low iron railing along the street edge of some roofs
    if (streetFace && r() > 0.55) {
      const rz = z + streetFace * (d / 2 - 0.2);
      collect(ironMat, new THREE.BoxGeometry(w * 0.9, 0.06, 0.06), x, h + 0.85, rz);
      // the railing is a guard rail: solid enough to stop a body tumbling off,
      // not a thin line the flier slides through
      solids.push({ pos: { x, y: h + 0.5, z: rz }, half: { x: w * 0.45, y: 0.5, z: 0.1 } });
      for (let k = 0; k < 7; k += 1) {
        collect(
          ironMat,
          new THREE.BoxGeometry(0.05, 0.8, 0.05),
          x - w * 0.45 + (k * w * 0.9) / 6,
          h + 0.46,
          rz
        );
      }
    }
    // a painted roof sign on a few of the street-facing blocks
    if (streetFace && r() > 0.74) {
      const mat = roofSignMats[Math.floor(r() * roofSignMats.length)];
      const board = new THREE.BoxGeometry(w * 0.56, 1.5, 0.16);
      collect(mat, board, x, h + 2.6, z + streetFace * (d / 2 + 0.18));
      collect(copingMat, new THREE.BoxGeometry(w * 0.42, 0.16, 0.19), x, h + 2.9, z + streetFace * (d / 2 + 0.19));
      solids.push({ pos: { x, y: h + 2.65, z: z + streetFace * (d / 2 + 0.18) }, half: { x: w * 0.28, y: 0.9, z: 0.12 } });
      for (const sx of [-1, 1]) {
        collect(
          ironMat,
          new THREE.BoxGeometry(0.09, 1.9, 0.09),
          x + sx * w * 0.2,
          h + 1.2,
          z + streetFace * (d / 2 + 0.18)
        );
      }
    }

    // the street face is glazed at ground level: shops under flats, not a wall
    // of windows that runs straight into the pavement
    if (streetFace) {
      const strip = new THREE.BoxGeometry(w, 3.6, 0.3);
      const suv = strip.attributes.uv;
      const tile = Math.max(1, Math.round(w / 8));
      for (let k = 0; k < suv.count; k += 1) suv.setXY(k, suv.getX(k) * tile, suv.getY(k));
      strip.translate(x, 1.4, z + streetFace * (d / 2 + 0.16));
      frontGeos.push(strip);
      for (const ax of [-w * 0.24, w * 0.24]) {
        const aw = new THREE.BoxGeometry(w * 0.4, 0.14, 1.0);
        aw.translate(x + ax, 3.2, z + streetFace * (d / 2 + 0.66));
        frontGeos.push(aw);
      }
    }

    if (streetFace) streetBlocks.push({ x, z, w, d, h, dir: streetFace });

    // the front row gets an iron fire escape with ladders down to the street
    if (streetFace && r() > 0.35) {
      escapes.push({ x, z, w, d, h, dir: streetFace });
    }
  };

  // a wall of blocks right behind the shops: the street reads as one solid block
  for (let i = 0; i < 13; i += 1) {
    const x = -56 + i * 12.5 + r() * 4;
    const pick = pickPalette;
    const dm = 10 + r() * 8;
    const dp = 10 + r() * 8;
    addBuilding(x, -(19.8 + dm / 2 + r() * 3), 9 + r() * 5, dm, 7 + r() * 13, pick(), 1);
    addBuilding(x + 5, 19.8 + dp / 2 + r() * 3, 9 + r() * 6, dp, 7 + r() * 14, pick(), -1);
  }

  // a taller second row further out: the city carries on past the street
  for (let i = 0; i < 12; i += 1) {
    const x = -58 + i * 14 + r() * 5;
    addBuilding(x, -(45 + r() * 7), 12 + r() * 8, 12 + r() * 8, 16 + r() * 24, pickPalette());
    addBuilding(x + 6, 45 + r() * 7, 12 + r() * 8, 12 + r() * 8, 14 + r() * 26, pickPalette());
  }

  // the far end of the street, behind the plaza, flanking the yard gate: the lane
  // itself stays open so the construction site is a continuation of the street
  for (let i = 0; i < 8; i += 1) {
    const fz = -48 + i * 13;
    if (Math.abs(fz) < 20) continue;
    addBuilding(94 + r() * 5, fz, 11 + r() * 9, 11 + r() * 9, 12 + r() * 24, pickPalette());
  }
  // the yard's neighbours: the block carries on either side of the hoarding, so
  // the construction sector reads as a plot inside the city, not the edge of it
  for (let i = 0; i < 4; i += 1) {
    const x = 106 + i * 11 + r() * 3;
    addBuilding(x, -(37 + r() * 5), 10 + r() * 6, 9 + r() * 5, 12 + r() * 18, pickPalette());
    addBuilding(x + 4, 37 + r() * 5, 10 + r() * 6, 9 + r() * 5, 12 + r() * 20, pickPalette());
  }

  // behind the slingshot, so the camera is enclosed too
  for (let i = 0; i < 7; i += 1) {
    addBuilding(-58 - r() * 4, -46 + i * 14, 10 + r() * 7, 10 + r() * 7, 9 + r() * 16, pickPalette());
  }

  // the east horizon steps up through three nearer, detailed rows before the
  // pale distant rings take over
  buildEastTransition(scene);
  // and the city that carries on past all of it, out to the horizon
  buildDistantSkyline(scene);

  // Breakable glass on the blocks that back the street: one big pane on the face
  // of a handful of them, high enough to fly into over the shop roofs. level.js
  // turns each of these into a real window prop (same glass as a shopfront), so
  // the pane is the thing that breaks, not the building.
  const glassPanels = [];
  for (const b of streetBlocks) {
    if (glassPanels.length >= 5) break;
    if (b.x < -22 || b.x > 38) continue;
    if (b.h < 7.5) continue;
    if (glassPanels.some((g) => g.dir === b.dir && Math.abs(g.x - b.x) < 9)) continue;
    glassPanels.push({
      x: b.x,
      y: 5.6,
      z: b.z + b.dir * (b.d / 2 + 0.34),
      dir: b.dir,
      w: Math.min(4.4, b.w * 0.82),
      h: 2.6,
    });
  }

  for (const [material, bands] of buildingGeos) {
    for (const [band, geos] of bands) {
      const mesh = mergeParts(geos, material);
      if (!mesh) continue;
      // only the blocks around the play area need to cast a shadow
      mesh.castShadow = band >= -1 && band <= 1;
      scene.add(mesh);
    }
  }
  const fronts = mergeParts(frontGeos, shopfrontMaterial());
  if (fronts) scene.add(fronts);

  buildFireEscapes(scene, escapes, r, solids);
  buildFrontDetails(scene, streetBlocks, r);
  buildLamps(scene, solids);
  const plazaBlocks = buildPlazaBlocks(scene, r);
  blocks.push(...plazaBlocks.parts);
  wreckingCrane = plazaBlocks.crane;
  buildHotel(scene);
  buildCrane(scene, solids);
  buildRoofPlant(scene, solids);
  buildRooftopLife(scene);
  if (wreckingCrane && wreckingCrane.solids) solids.push(...wreckingCrane.solids);

  // the fixed street dressing is merged too: plaza, shelter and site
  const dressing = new THREE.Group();
  const fountain = buildPlaza(dressing, scene);
  buildSetPieces(dressing);
  buildConstructionDressing(dressing);
  buildAlleyDressing(dressing);
  buildYardDressing(dressing);
  mergeStaticTree(dressing);
  scene.add(dressing);

  // the signals keep their lenses, so main.js can run the light cycle
  const lights = buildTrafficLights(scene, solids);

  // the shops along the street, each one blown out of the same recipe
  // a few clouds placed deliberately over the street the camera looks down, so
  // the sky is not empty in the one direction the player actually flies. They
  // float behind the far skyline ring (356 m), so the towers stand in front of
  // them and no cloud band cuts across the windows on a tall phone screen
  const streetClouds = cloudTexture();
  for (const [cx, cy, cz, scale] of [[410, 118, 36, 200], [446, 98, -58, 230], [398, 140, -6, 170], [426, 92, 86, 186]]) {
    const cloud = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: streetClouds, transparent: true, depthWrite: false, fog: false, opacity: 0.74 })
    );
    cloud.position.set(cx, cy, cz);
    cloud.scale.set(scale, scale * 0.4, 1);
    scene.add(cloud);
  }

  for (const s of shops) {
    shopGroups.set(s.id, buildShop(scene, s));
  }

  return { blocks, shopGroups, lights, wreckingCrane, fountain, glass: glassPanels, solids };
}

/** One instanced iron fire escape per building: platforms, railings, ladders. */
function buildFireEscapes(scene, list, r, solids = []) {
  const parts = [];
  const add = (x, y, z, sx, sy, sz) => parts.push({ x, y, z, sx, sy, sz });

  for (const b of list) {
    const dir = b.dir;
    const faceZ = b.z + dir * (b.d / 2 + 0.1);
    const pz = faceZ + dir * 0.42;
    const width = Math.min(3.0, b.w * 0.45);
    const cx = b.x + (r() - 0.5) * (b.w - width) * 0.5;
    const floors = Math.max(2, Math.min(4, Math.floor((b.h - 1.2) / 3)));
    let topY = 0;

    for (let f = 1; f <= floors; f += 1) {
      const y = 1.4 + f * 2.9;
      if (y > b.h - 1.2) break;
      topY = y;
      add(cx, y, pz, width, 0.1, 0.9); // platform deck
      // the platform is a real landing spot: a body that reaches a fire escape
      // stands on the deck instead of dropping through the steel
      solids.push({ pos: { x: cx, y, z: pz }, half: { x: width / 2, y: 0.05, z: 0.45 } });
      solids.push({ pos: { x: cx, y: y + 0.3, z: pz + dir * 0.44 }, half: { x: width / 2, y: 0.3, z: 0.05 } });
      solids.push({ pos: { x: cx - width / 2, y: y + 0.3, z: pz }, half: { x: 0.05, y: 0.3, z: 0.45 } });
      solids.push({ pos: { x: cx + width / 2, y: y + 0.3, z: pz }, half: { x: 0.05, y: 0.3, z: 0.45 } });
      // railings along the street edge
      add(cx, y + 0.5, pz + dir * 0.44, width, 0.07, 0.07);
      add(cx, y + 0.26, pz + dir * 0.44, width, 0.05, 0.05);
      for (let i = 0; i <= 7; i += 1) {
        add(cx - width / 2 + (i * width) / 7, y + 0.25, pz + dir * 0.44, 0.05, 0.5, 0.05);
      }
      // side rails so it wraps the platform
      add(cx - width / 2, y + 0.26, pz, 0.06, 0.5, 0.9);
      add(cx + width / 2, y + 0.26, pz, 0.06, 0.5, 0.9);
      // brackets back to the wall
      add(cx - width * 0.34, y - 0.34, pz - dir * 0.2, 0.07, 0.6, 0.07);
      add(cx + width * 0.34, y - 0.34, pz - dir * 0.2, 0.07, 0.6, 0.07);

      if (f < floors) {
        const lx = cx + width * 0.27;
        add(lx - 0.2, y + 1.45, pz, 0.06, 2.9, 0.06);
        add(lx + 0.2, y + 1.45, pz, 0.06, 2.9, 0.06);
        for (let k = 0; k < 8; k += 1) add(lx, y + 0.3 + k * 0.36, pz, 0.44, 0.05, 0.05);
      }
    }

    if (topY) {
      // the drop ladder, hanging down to the pavement
      const lx = cx - width * 0.27;
      add(lx - 0.18, topY / 2, pz, 0.06, topY, 0.06);
      add(lx + 0.18, topY / 2, pz, 0.06, topY, 0.06);
      const rungs = Math.floor((topY - 0.4) / 0.36);
      for (let k = 0; k < rungs; k += 1) add(lx, 0.3 + k * 0.36, pz, 0.4, 0.05, 0.05);
    }
  }

  if (!parts.length) return;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0x3b4148 });
  const mesh = new THREE.InstancedMesh(geo, mat, parts.length);
  const dummy = new THREE.Object3D();
  parts.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  scene.add(mesh);
}

/** One instanced mesh of unit boxes: the cheapest way to put a lot of ironwork
 *  into the scene without a draw call per post. */
function instanced(scene, parts, color) {
  if (!parts.length) return null;
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color }),
    parts.length
  );
  const dummy = new THREE.Object3D();
  parts.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.set(p.sx, p.sy, p.sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  scene.add(mesh);
  return mesh;
}

/** Eye-level detail on the buildings that face the street: a stone plinth, cast-iron
downpipes, wall air-conditioners and a few projecting shop signs. All of it is
merged into three meshes, so the whole street gains a metre of depth for nothing. */
function buildFrontDetails(scene, list, r) {
  if (!list.length) return;
  const stone = [];
  const iron = [];
  const plant = [];
  const signGeos = [[], [], []];

  const at = (arr, geo, x, y, z) => {
    geo.translate(x, y, z);
    arr.push(geo);
  };

  for (const b of list) {
    const pz = b.z + b.dir * (b.d / 2 + 0.07);

    // a stone plinth courses round the base, so the wall meets the pavement
    at(stone, new THREE.BoxGeometry(b.w * 0.99, 0.62, 0.24), b.x, 0.31, pz);
    at(stone, new THREE.BoxGeometry(b.w * 0.99, 0.1, 0.3), b.x, 0.62, pz);

    // downpipes, with a shoe at the bottom and a hopper at the top
    const pipes = r() > 0.5 ? 2 : 1;
    for (let i = 0; i < pipes; i += 1) {
      const px = b.x + (i === 0 ? -1 : 1) * b.w * (0.3 + r() * 0.14);
      const top = Math.min(b.h - 0.6, 5.4 + r() * 1.6);
      at(iron, new THREE.CylinderGeometry(0.075, 0.075, top, 6), px, top / 2, pz);
      at(iron, new THREE.CylinderGeometry(0.11, 0.13, 0.26, 6), px, top - 0.14, pz);
      at(iron, new THREE.BoxGeometry(0.16, 0.12, 0.34), px, 0.1, pz);
      for (let k = 1; k <= 2; k += 1) {
        at(iron, new THREE.BoxGeometry(0.18, 0.06, 0.06), px, (top * k) / 3, pz - b.dir * 0.06);
      }
    }

    // wall-mounted condensers and a vent above the shopfront
    if (r() > 0.35) {
      const ax = b.x + (r() - 0.5) * b.w * 0.6;
      const ay = 4.5 + r() * Math.max(0.2, Math.min(5, b.h - 6));
      at(plant, new THREE.BoxGeometry(0.92, 0.62, 0.5), ax, ay, pz + b.dir * 0.22);
      at(iron, new THREE.BoxGeometry(0.8, 0.06, 0.06), ax, ay, pz + b.dir * 0.48);
      at(iron, new THREE.BoxGeometry(0.06, 0.5, 0.06), ax - 0.4, ay - 0.42, pz + b.dir * 0.4);
      at(iron, new THREE.BoxGeometry(0.06, 0.5, 0.06), ax + 0.4, ay - 0.42, pz + b.dir * 0.4);
    }

    // every other block gets a sign projecting over the pavement
    if (r() > 0.5) {
      const sx = b.x + (r() - 0.5) * b.w * 0.5;
      const sy = 3.15;
      const arr = signGeos[Math.floor(r() * signGeos.length)];
      at(iron, new THREE.BoxGeometry(0.08, 0.08, 1.1), sx, sy + 0.5, pz + b.dir * 0.55);
      at(iron, new THREE.BoxGeometry(0.06, 0.62, 0.06), sx, sy + 0.2, pz + b.dir * 1.02);
      at(arr, new THREE.BoxGeometry(0.12, 0.78, 1.0), sx, sy - 0.2, pz + b.dir * 0.62);
      at(stone, new THREE.BoxGeometry(0.14, 0.14, 0.86), sx, sy + 0.2, pz + b.dir * 0.62);
    }
  }

  const stoneMat = new THREE.MeshLambertMaterial({ color: 0xb5af9f });
  const ironMat = new THREE.MeshLambertMaterial({ color: 0x3f464d });
  const plantMat = new THREE.MeshLambertMaterial({ color: 0x9aa2aa });
  const signMats = [0x2f5d4c, 0x7a3a32, 0x2f6f9e].map((c) => new THREE.MeshLambertMaterial({ color: c }));

  for (const [geos, mat] of [[stone, stoneMat], [iron, ironMat], [plant, plantMat]]) {
    const mesh = mergeParts(geos, mat);
    if (mesh) scene.add(mesh);
  }
  signGeos.forEach((geos, i) => {
    const mesh = mergeParts(geos, signMats[i]);
    if (mesh) scene.add(mesh);
  });
}

/** Street lamps down both pavements, arms reaching over the road. */
function buildLamps(scene, solids = []) {
  const parts = [];
  const heads = [];
  for (let i = 0; i < 7; i += 1) {
    const base = -8 + i * 9.4;
    for (const side of [-1, 1]) {
      const lx = base + (side > 0 ? 0 : 4.7);
      if (lx > 54) continue;
      const z = side * 5.2;
      parts.push({ x: lx, y: 2.35, z, sx: 0.13, sy: 4.7, sz: 0.13 });
      // every lamp post is solid, so the street stops having ghost furniture
      solids.push({ pos: { x: lx, y: 2.35, z }, half: { x: 0.11, y: 2.35, z: 0.11 } });
      parts.push({ x: lx, y: 0.14, z, sx: 0.46, sy: 0.28, sz: 0.46 });
      parts.push({ x: lx, y: 4.6, z: z - side * 0.7, sx: 0.14, sy: 0.14, sz: 1.4 });
      parts.push({ x: lx, y: 4.66, z: z - side * 1.34, sx: 0.52, sy: 0.12, sz: 0.34 });
      heads.push({ x: lx, y: 4.59, z: z - side * 1.34 });
    }
  }
  instanced(scene, parts, 0x3c4249);

  const glow = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xfff0c2 }),
    heads.length
  );
  const dummy = new THREE.Object3D();
  heads.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.set(0.4, 0.06, 0.24);
    dummy.updateMatrix();
    glow.setMatrixAt(i, dummy.matrix);
  });
  glow.instanceMatrix.needsUpdate = true;
  scene.add(glow);
}

/** Signals at the junction: mast arms over the street, and two for the side road.
 *  The lenses are real objects rather than baked geometry, so main.js can run the
 *  red/amber/green cycle and the traffic actually has to stop. */
function buildTrafficLights(scene, solids = []) {
  const steel = lam(0x3f464d);
  const housing = lam(0x24292f);
  const COLORS = [0xd2362c, 0xe0a52f, 0x3f9a52];
  const dark = COLORS.map((c) => new THREE.MeshLambertMaterial({ color: c }));
  const bright = COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
  const heads = [];

  // lenses on both faces of the head, so the signal reads from either direction
  const lensSet = (x, y, z, alongX) => {
    const lenses = [];
    for (let i = 0; i < COLORS.length; i += 1) {
      const dot = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? 0.36 : 0.17, 0.16, alongX ? 0.17 : 0.36),
        dark[i]
      );
      dot.position.set(x, y - i * 0.28, z);
      scene.add(dot);
      lenses.push(dot);
    }
    return lenses;
  };

  const addLight = (x, z, dir) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.4, 10), steel);
    pole.position.set(x, 2.7, z);
    solids.push({ pos: { x, y: 2.7, z }, half: { x: 0.14, y: 2.7, z: 0.14 } });
    pole.castShadow = true;
    scene.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.1), steel);
    arm.position.set(x, 5.2, z - dir * 1.55);
    scene.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.94, 0.3), housing);
    head.position.set(x, 4.82, z - dir * 2.9);
    scene.add(head);
    heads.push({ road: 'ew', lenses: lensSet(x, 5.1, z - dir * 2.9, true) });
  };

  // signals for the side street, on a short post facing the traffic down it
  const addSideLight = (x, z, dir) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 4.1, 10), steel);
    pole.position.set(x, 2.05, z);
    solids.push({ pos: { x, y: 2.05, z }, half: { x: 0.13, y: 2.05, z: 0.13 } });
    pole.castShadow = true;
    scene.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.32), housing);
    head.position.set(x, 3.9, z - dir * 0.22);
    scene.add(head);
    heads.push({ road: 'ns', lenses: lensSet(x, 4.16, z - dir * 0.4, false) });
  };

  addLight(CROSS.x0 - 1.6, 5.0, 1);
  addLight(CROSS.x0 - 1.6, -5.0, -1);
  addLight(CROSS.x1 + 1.6, 5.0, 1);
  addLight(CROSS.x1 + 1.6, -5.0, -1);
  addSideLight(CROSS.x0 + 1.4, -6.9, 1);
  addSideLight(CROSS.x1 - 1.4, 6.9, -1);

  let lastKey = '';
  const setPhase = (state) => {
    const key = `${state.ew}/${state.ns}`;
    if (key === lastKey) return;
    lastKey = key;
    for (const head of heads) {
      const phase = head.road === 'ew' ? state.ew : state.ns;
      const on = phase === 'red' ? 0 : phase === 'amber' ? 1 : 2;
      head.lenses.forEach((lens, i) => {
        lens.material = i === on ? bright[i] : dark[i];
      });
    }
  };
  setPhase({ ew: 'green', ns: 'red' });
  return { setPhase };
}

/** Ground-floor shopfronts for the blocks around the plaza: big windows, doors,
 *  awnings and a stone base, so the buildings finally stand on something. */
function shopfrontTexture() {
  const W = 512;
  const H = 128;
  const c = canvas(W, H);
  const g = c.getContext('2d');
  const r = rng(88);

  g.fillStyle = '#8d8880';
  g.fillRect(0, 0, W, H);

  // two shop units per tile
  for (let unit = 0; unit < 2; unit += 1) {
    const x0 = unit * 256;
    // pilasters
    g.fillStyle = '#b3ada2';
    g.fillRect(x0, 0, 18, H);
    g.fillRect(x0 + 238, 0, 18, H);
    // sign board
    g.fillStyle = unit ? '#2f5d4c' : '#7a3a32';
    g.fillRect(x0 + 18, 8, 220, 26);
    g.fillStyle = 'rgba(246,241,228,0.85)';
    for (let i = 0; i < 4; i += 1) g.fillRect(x0 + 34 + i * 46, 16, 30 + r() * 12, 9);

    // the display window, warm inside
    const wx = x0 + 24;
    const wy = 42;
    const ww = 148;
    const wh = 74;
    g.fillStyle = '#2b3036';
    g.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
    const glass = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
    glass.addColorStop(0, '#f2d9a4');
    glass.addColorStop(0.55, '#d9ac68');
    glass.addColorStop(1, '#8d6a3e');
    g.fillStyle = glass;
    g.fillRect(wx, wy, ww, wh);
    // goods on display
    for (let i = 0; i < 7; i += 1) {
      g.fillStyle = `rgba(${60 + r() * 120},${50 + r() * 90},${40 + r() * 80},0.75)`;
      g.fillRect(wx + 6 + i * 20, wy + 40 + r() * 20, 12, 16 + r() * 14);
    }
    // reflection streak
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath();
    g.moveTo(wx, wy);
    g.lineTo(wx + 56, wy);
    g.lineTo(wx, wy + 62);
    g.closePath();
    g.fill();

    // the door, with a fanlight and a step
    g.fillStyle = '#2b3036';
    g.fillRect(x0 + 186, 44, 44, 84);
    g.fillStyle = '#4a5560';
    g.fillRect(x0 + 190, 48, 36, 76);
    g.fillStyle = 'rgba(214,226,236,0.5)';
    g.fillRect(x0 + 194, 52, 28, 30);
    g.fillStyle = '#c9cdd4';
    g.fillRect(x0 + 182, 124, 52, 4);
  }

  // a grubby plinth along the bottom of every unit
  g.fillStyle = 'rgba(38,36,34,0.35)';
  g.fillRect(0, H - 12, W, 12);
  return tex(c);
}

/** The Grand Hotel: a tall stone landmark on the south edge of the plaza, with
 *  a roof pool, a roof-access bulkhead and a hotel entrance opening onto the
 *  square. It deliberately uses the same windows, stone bands and awnings as the
 *  surrounding plaza blocks instead of arriving as a separate tourist attraction. */
function buildHotel(scene) {
  const H = HOTEL;
  const roof = H.height;
  const front = H.frontZ;
  const group = new THREE.Group();
  group.name = 'grandHotel';
  scene.add(group);

  const add = (w, h, d, x, y, z, mat, name = '') => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (name) mesh.name = name;
    group.add(mesh);
    return mesh;
  };

  const stone = new THREE.MeshLambertMaterial({
    map: facadeTexture(
      (s) => `rgb(${Math.round(176 * s)},${Math.round(158 * s)},${Math.round(132 * s)})`,
      '#82776b',
      407,
      'stone'
    ),
  });
  const trim = lam(0xcfc5b4);
  const darkTrim = lam(0x5d554a);
  const brass = lam(0xa9844e);
  const lobbyGlass = new THREE.MeshLambertMaterial({ color: 0x21343d });
  const warm = new THREE.MeshBasicMaterial({ color: 0xffd79a });
  const poolGlow = new THREE.MeshBasicMaterial({ color: 0x9ef4ff });
  const waterMat = new THREE.MeshLambertMaterial({
    color: 0x4ab2cf,
    transparent: true,
    // clear enough to see the tiled floor and the three bombs three metres down
    opacity: 0.58,
    side: THREE.DoubleSide,
  });
  const paving = makePavingTexture('#b6ad9f');
  paving.repeat.set(4, 2);
  const deckMat = new THREE.MeshLambertMaterial({ map: paving, normalMap: paving.userData.normal || null, normalScale: new THREE.Vector2(0.8, 0.8) });

  // main tower, with the window texture tiled per face like the surrounding blocks
  const bodyGeo = new THREE.BoxGeometry(H.halfW * 2, H.height, H.halfD * 2);
  const uv = bodyGeo.attributes.uv;
  const rx = Math.max(1, Math.round((H.halfW * 2) / 7));
  const ry = Math.max(1, Math.round(H.height / 9));
  const rz = Math.max(1, Math.round((H.halfD * 2) / 7));
  for (let i = 0; i < uv.count; i += 1) {
    const face = Math.floor(i / 4);
    const su = face < 2 ? rz : rx;
    const sv = face < 2 ? ry : face < 4 ? rz : ry;
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  bodyGeo.translate(H.x, H.height / 2, H.z);
  const body = new THREE.Mesh(bodyGeo, stone);
  body.name = 'grandHotel';
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // pale corner piers and horizontal stone bands tie it to the plaza row
  for (const sx of [-1, 1]) {
    add(0.7, H.height, 0.45, H.x + sx * (H.halfW - 0.35), H.height / 2, front + 0.12, trim);
    add(0.42, H.height, 0.42, H.x + sx * (H.halfW - 0.2), H.height / 2, H.z + 0.02, trim);
  }
  for (const y of [4.0, 8.4, 12.8, 17.2, 21.6, 25.7]) {
    add(H.halfW * 2 + 0.5, 0.22, 0.35, H.x, y, front + 0.18, trim);
    add(0.35, 0.22, H.halfD * 2 + 0.4, H.x - H.halfW - 0.1, y, H.z, trim);
    add(0.35, 0.22, H.halfD * 2 + 0.4, H.x + H.halfW + 0.1, y, H.z, trim);
  }
  add(H.halfW * 2 + 0.5, 0.42, H.halfD * 2 + 0.5, H.x, roof - 0.22, H.z, darkTrim);
  add(H.halfW * 2 + 0.7, 0.16, H.halfD * 2 + 0.7, H.x, roof + 0.01, H.z, trim);

  // a gentle rhythm of little balconies above the entrance
  for (const y of [6.7, 11.1, 15.5, 19.9]) {
    for (const bx of [-4.8, 0, 4.8]) {
      add(2.2, 0.13, 0.9, H.x + bx, y, front + 0.55, trim);
      add(2.2, 0.06, 0.06, H.x + bx, y + 0.43, front + 0.98, brass);
      for (const sx of [-1, 0, 1]) add(0.05, 0.46, 0.05, H.x + bx + sx * 0.92, y + 0.24, front + 0.98, brass);
    }
  }

  // ---- the lobby front: a hotel entrance, not a shop door ------------------
  // The ground floor is the one thing a player has to find from the street, so
  // it is built as a front of its own: stone piers, a wide lit lobby behind
  // glass doors, a marquee over them and a carpet that runs out into the square.
  // The old front was 8.4 m of dark glass with a 2.25 m door in it, which read
  // as another shopfront between the shops.
  const lobbyW = 11.2;
  const lobbyH = 5.2;
  const doorW = 4.2;
  const doorH = 3.4;
  const canopyY = 5.35;
  add(lobbyW, lobbyH, 0.13, H.x, lobbyH / 2, front + 0.16, lobbyGlass, 'hotelLobby');
  // the lobby itself: a warm room seen through the doors, so the opening glows
  // from across the square instead of reading as a dark hole in the wall
  const lobbyLight = new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.42 });
  // the room behind the doors is drawn, not a flat sheet of light: a desk, two
  // columns and a chandelier give the opening depth from across the square
  const lobbyRoom = new THREE.Mesh(
    new THREE.PlaneGeometry(doorW - 0.12, doorH - 0.12),
    new THREE.MeshBasicMaterial({ map: hotelLobbyTexture(), toneMapped: false })
  );
  lobbyRoom.position.set(H.x, doorH / 2, front + 0.24);
  group.add(lobbyRoom);
  // lit windows either side of the doors, at the height of a lobby, not a shop
  for (const sx of [-1, 1]) {
    add(2.5, 3.2, 0.1, H.x + sx * 4.2, 1.75, front + 0.19, lobbyGlass);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.9), lobbyLight);
    glow.position.set(H.x + sx * 4.2, 1.75, front + 0.26);
    group.add(glow);
  }
  // stone piers and a lintel frame the front, so it is architecture and not a
  // hole: the eye reads a doorway because something is built around it
  for (const sx of [-1, 1]) {
    add(1.0, lobbyH + 0.5, 0.55, H.x + sx * (lobbyW / 2 + 0.3), (lobbyH + 0.5) / 2, front + 0.3, trim);
  }
  add(lobbyW + 1.7, 0.7, 0.6, H.x, lobbyH + 0.35, front + 0.3, trim);
  // brass frame around the opening, so the doors sit in a doorway
  add(doorW + 0.5, 0.28, 0.3, H.x, doorH + 0.14, front + 0.34, brass);
  for (const sx of [-1, 1]) add(0.28, doorH + 0.2, 0.3, H.x + sx * (doorW / 2 + 0.14), doorH / 2, front + 0.34, brass);

  // the marquee: a deep canopy with the hotel's name on its front edge, warm
  // lamps under it and two brass posts. This is the sign a player sees first.
  add(12.2, 0.26, 3.9, H.x, canopyY, front + 1.95, darkTrim);
  add(12.4, 0.1, 0.2, H.x, canopyY - 0.18, front + 3.9, brass);
  const marquee = new THREE.Mesh(
    new THREE.PlaneGeometry(11.6, 1.15),
    new THREE.MeshBasicMaterial({ map: hotelMarqueeTexture(), toneMapped: false })
  );
  marquee.position.set(H.x, canopyY + 0.05, front + 3.93);
  group.add(marquee);
  add(11.9, 0.1, 0.16, H.x, canopyY + 0.68, front + 3.9, brass);
  add(11.9, 0.1, 0.16, H.x, canopyY - 0.58, front + 3.9, brass);
  for (const bx of [-4.4, -2.2, 0, 2.2, 4.4]) {
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), warm);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(H.x + bx, canopyY - 0.15, front + 2.2);
    group.add(lamp);
  }
  for (const sx of [-1, 1]) {
    add(0.16, canopyY, 0.16, H.x + sx * 5.6, canopyY / 2, front + 3.6, brass);
    add(0.22, 0.22, 0.22, H.x + sx * 5.6, canopyY - 0.1, front + 3.6, brass);
  }

  // the tall GRAND HOTEL board higher up is the landmark; the marquee is the
  // sign at eye level, where a player looking for the door actually looks

  // forecourt paving and a shallow entrance step, so the hotel sits on the square
  const forecourt = new THREE.Mesh(new THREE.PlaneGeometry(H.halfW * 2, 4.4), deckMat);
  forecourt.rotation.x = -Math.PI / 2;
  forecourt.position.set(H.x, 0.026, -19.4);
  forecourt.receiveShadow = true;
  group.add(forecourt);
  add(5.2, 0.08, 0.55, H.x, 0.04, front + 0.2, trim);
  add(6.0, 0.06, 0.5, H.x, 0.02, front + 0.75, trim);
  for (const sx of [-1, 1]) {
    add(0.8, 0.7, 1.6, H.x + sx * 6.2, 0.35, front + 1.5, darkTrim);
    add(0.6, 0.8, 1.36, H.x + sx * 6.2, 1.1, front + 1.5, lam(0x4c7a4d));
  }

  // a low stone parapet around the roof, matching the invisible landing wall
  add(H.halfW * 2, 0.58, 0.18, H.x, roof + 0.29, H.z - H.halfD + 0.09, trim);
  add(H.halfW * 2, 0.58, 0.18, H.x, roof + 0.29, H.z + H.halfD - 0.09, trim);
  add(0.18, 0.58, H.halfD * 2, H.x - H.halfW + 0.09, roof + 0.29, H.z, trim);
  add(0.18, 0.58, H.halfD * 2, H.x + H.halfW - 0.09, roof + 0.29, H.z, trim);

  // roof deck strips around the pool opening
  const p0 = H.pool.x - H.pool.halfW;
  const p1 = H.pool.x + H.pool.halfW;
  const q0 = H.pool.z - H.pool.halfD;
  const q1 = H.pool.z + H.pool.halfD;
  const deck = (w, d, x, z) => add(w, 0.18, d, x, roof + 0.03, z, deckMat);
  deck(p0 - (H.x - H.halfW), H.halfD * 2, (H.x - H.halfW + p0) / 2, H.z);
  deck(H.x + H.halfW - p1, H.halfD * 2, (p1 + H.x + H.halfW) / 2, H.z);
  deck(p1 - p0, q0 - (H.z - H.halfD), H.pool.x, (H.z - H.halfD + q0) / 2);
  deck(p1 - p0, H.z + H.halfD - q1, H.pool.x, (q1 + H.z + H.halfD) / 2);

  // Pool basin, coping and water. The shaft goes three metres down, with tiled
  // side walls and a floor bright enough to read through the water. There is
  // deliberately no lid over the opening.
  const poolDepth = H.pool.surface - H.pool.bottom;
  const poolMid = (H.pool.surface + H.pool.bottom) / 2;
  add(H.pool.halfW * 2, 0.04, H.pool.halfD * 2, H.pool.x, H.pool.bottom + 0.02, H.pool.z, lam(0xbfe9ef));
  add(H.pool.halfW * 1.5, 0.02, 0.08, H.pool.x, H.pool.bottom + 0.05, H.pool.z, lam(0x2f8fa8));
  add(0.08, poolDepth, H.pool.halfD * 2, p0 + 0.04, poolMid, H.pool.z, lam(0x7fc6d4));
  add(0.08, poolDepth, H.pool.halfD * 2, p1 - 0.04, poolMid, H.pool.z, lam(0x7fc6d4));
  add(H.pool.halfW * 2, poolDepth, 0.08, H.pool.x, poolMid, q0 + 0.04, lam(0x8fd4df));
  add(H.pool.halfW * 2, poolDepth, 0.08, H.pool.x, poolMid, q1 - 0.04, lam(0x8fd4df));
  // depth bands, so the dive reads even from the sling
  for (const y of [1.0, 2.1]) {
    add(H.pool.halfW * 2 - 0.2, 0.06, 0.05, H.pool.x, H.pool.bottom + y, q0 + 0.09, poolGlow);
    add(H.pool.halfW * 2 - 0.2, 0.06, 0.05, H.pool.x, H.pool.bottom + y, q1 - 0.09, poolGlow);
    add(0.05, 0.06, H.pool.halfD * 2 - 0.2, p0 + 0.09, H.pool.bottom + y, H.pool.z, poolGlow);
    add(0.05, 0.06, H.pool.halfD * 2 - 0.2, p1 - 0.09, H.pool.bottom + y, H.pool.z, poolGlow);
  }
  for (const sz of [-1, 1]) {
    add(H.pool.halfW * 2 + 0.5, 0.2, 0.22, H.pool.x, roof + 0.28, H.pool.z + sz * (H.pool.halfD + 0.1), trim);
  }
  for (const sx of [-1, 1]) {
    add(0.22, 0.2, H.pool.halfD * 2 + 0.5, H.pool.x + sx * (H.pool.halfW + 0.1), roof + 0.28, H.pool.z, trim);
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(H.pool.halfW * 2 - 0.1, H.pool.halfD * 2 - 0.1), waterMat);
  water.name = 'hotelPool';
  water.rotation.x = -Math.PI / 2;
  water.position.set(H.pool.x, H.pool.surface, H.pool.z);
  group.add(water);
  // a couple of soft highlight strips make the water read from a distance
  for (const sz of [-0.7, 0.6]) {
    const glint = new THREE.Mesh(
      new THREE.PlaneGeometry(H.pool.halfW * 1.1, 0.07),
      new THREE.MeshBasicMaterial({ color: 0xc9f2f8, transparent: true, opacity: 0.5 })
    );
    glint.rotation.x = -Math.PI / 2;
    glint.position.set(H.pool.x + 0.45, H.pool.surface + 0.006, H.pool.z + sz);
    group.add(glint);
  }
  // pool ladder on the east coping
  for (const sz of [-0.34, 0.34]) {
    add(0.06, 1.1, 0.06, p1 + 0.12, roof + 0.55, H.pool.z + sz, brass);
    add(0.5, 0.05, 0.05, p1 - 0.02, roof + 0.35, H.pool.z + sz, brass);
  }

  // rooftop loungers and a parasol, kept clear of the pool and door path
  for (const [lx, lz] of [[71.8, -31.0], [71.8, -32.5]]) {
    add(1.5, 0.12, 0.6, lx, roof + 0.28, lz, brass);
    add(0.3, 0.25, 0.6, lx - 0.65, roof + 0.4, lz, lam(0xc45a44));
  }
  add(0.06, 2.1, 0.06, 72.2, roof + 1.1, -33.6, brass);
  const parasol = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.32, 12), lam(0xe2d8bd));
  parasol.position.set(72.2, roof + 2.15, -33.6);
  parasol.castShadow = true;
  group.add(parasol);

  // Stair bulkhead and its rooftop doorway. The door is in the WEST face,
  // looking square back at the sling and the chase camera, with a lit awning so
  // a player crossing the roof can see where the chute is from the moment they
  // arrive. The old blank south face read as scenery.
  const b = H.bulkhead;
  add(b.halfW * 2, b.height, b.halfD * 2, b.x, roof + b.height / 2, b.z, stone, 'hotelRoofBulkhead');
  add(b.halfW * 2 + 0.3, 0.16, b.halfD * 2 + 0.3, b.x, roof + b.height + 0.08, b.z, trim);
  const doorX = b.x - b.halfW - 0.02;
  add(0.1, 2.25, 1.86, doorX, roof + 1.12, b.z, darkTrim, 'hotelRoofDoor');
  add(0.06, 2.06, 1.58, doorX - 0.055, roof + 1.08, b.z, lobbyGlass);
  add(0.13, 2.38, 0.12, doorX - 0.02, roof + 1.16, b.z - 0.92, trim);
  add(0.13, 2.38, 0.12, doorX - 0.02, roof + 1.16, b.z + 0.92, trim);
  add(0.14, 0.12, 2.0, doorX - 0.02, roof + 2.34, b.z, trim);
  add(0.03, 1.18, 1.1, doorX - 0.095, roof + 1.42, b.z, warm);
  // an actual illuminated threshold: a small lamp and a lip above the opening
  add(0.68, 0.1, 2.28, doorX - 0.28, roof + 2.47, b.z, trim);
  add(0.18, 0.12, 0.18, doorX - 0.31, roof + 2.4, b.z, warm);
  const roofSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.46),
    new THREE.MeshLambertMaterial({ map: shopSign('ROOF EXIT', '#2f5d4c'), side: THREE.DoubleSide })
  );
  roofSign.rotation.y = -Math.PI / 2;
  roofSign.position.set(doorX - 0.12, roof + 2.68, b.z);
  group.add(roofSign);
  // a warm strip on the door edge catches the light from the sling
  add(0.04, 1.9, 0.08, doorX - 0.14, roof + 1.1, b.z - 0.8, warm);

  // The hotel's own sign: a big lit board high on the facade, where it reads from
  // the sling and from across the plaza, above the balcony line and below the
  // roofline so the pool deck stays clear for landing.
  const logoW = 9.4;
  const logoH = 4.7;
  const logoY = 23.6;
  const logo = new THREE.Mesh(
    new THREE.PlaneGeometry(logoW, logoH),
    new THREE.MeshBasicMaterial({ map: hotelLogoTexture(), toneMapped: false })
  );
  logo.position.set(H.x, logoY, front + 0.3);
  group.add(logo);
  add(logoW + 0.4, 0.16, 0.28, H.x, logoY + logoH / 2 + 0.12, front + 0.26, brass);
  add(logoW + 0.4, 0.16, 0.28, H.x, logoY - logoH / 2 - 0.12, front + 0.26, brass);
  for (const sx of [-1, 1]) {
    add(0.16, logoH + 0.36, 0.28, H.x + sx * (logoW / 2 + 0.12), logoY, front + 0.26, brass);
  }

  // the little pool sign is intentionally lower than the upper sign
  const poolSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 0.5),
    new THREE.MeshLambertMaterial({ map: shopSign('ROOF POOL', '#2f6f9e') })
  );
  poolSign.position.set(71.4, roof + 1.3, -34.0);
  group.add(poolSign);
  add(0.08, 1.2, 0.08, 71.4, roof + 0.65, -34.0, darkTrim);

  // ---- the rooftop express --------------------------------------------------
  // The lobby doors are the way in and this vent is the way out: a steel mouth
  // over the parapet, aimed across the square. It is the highest thing on the
  // front of the hotel, so it reads as the exit from the sling and from the
  // plaza, and the flight it starts leaves the facade behind at once.
  const V = HOTEL.roofVent;
  add(3.2, 2.5, 1.3, V.x, V.y, front + 0.45, darkTrim, 'hotelVentHousing');
  add(2.7, 2.05, 0.22, V.x, V.y, front + 1.06, lobbyGlass, 'hotelVentMouth');
  add(3.4, 0.22, 1.7, V.x, V.y + 1.32, front + 0.72, trim);
  // hazard teeth under the mouth, so the opening reads as a machine
  for (let i = 0; i < 5; i += 1) {
    add(0.44, 0.2, 0.16, V.x - 1.16 + i * 0.58, V.y - 1.18, front + 1.16, i % 2 ? warm : darkTrim);
  }
  for (const sx of [-1, 1]) add(0.16, 0.16, 0.16, V.x + sx * 1.44, V.y + 0.95, front + 1.16, warm);
  const ventSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.9, 0.5),
    new THREE.MeshLambertMaterial({ map: shopSign('ROOFTOP EXPRESS', '#8d2b22'), side: THREE.DoubleSide })
  );
  ventSign.position.set(V.x, V.y + 1.64, front + 1.02);
  group.add(ventSign);
  for (const sx of [-1, 1]) add(0.07, 1.0, 0.07, V.x + sx * 1.3, V.y + 1.5, front + 1.02, darkTrim);

  // ---- the doors: two brass-framed leaves that slide apart -----------------
  // Kept out of the merge, because the entrance animation moves them.
  const doors = [];
  const doorGlass = new THREE.MeshBasicMaterial({ color: 0xffd9a4, transparent: true, opacity: 0.45 });
  for (const sx of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.name = sx < 0 ? 'hotelDoorL' : 'hotelDoorR';
    leaf.position.set(H.x + sx * (doorW / 4 + 0.02), doorH / 2 + 0.02, front + 0.5);
    leaf.userData.homeX = leaf.position.x;
    leaf.userData.side = sx;
    // how far this leaf slides to open: the ride reads it, so a wider door opens
    // wider without a second number to keep in step
    leaf.userData.slide = doorW / 2 + 0.12;
    const pane = new THREE.Mesh(new THREE.BoxGeometry(doorW / 2 - 0.08, doorH - 0.12, 0.07), doorGlass);
    pane.castShadow = true;
    pane.receiveShadow = true;
    leaf.add(pane);
    const stile = new THREE.Mesh(new THREE.BoxGeometry(0.1, doorH - 0.02, 0.12), brass);
    stile.position.set(sx * (doorW / 4 - 0.05), 0, 0);
    stile.castShadow = true;
    leaf.add(stile);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(doorW / 2 - 0.08, 0.09, 0.12), brass);
    rail.position.set(0, -doorH / 2 + 0.95, 0);
    leaf.add(rail);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), brass);
    handle.position.set(-sx * (doorW / 4 - 0.35), 0.05, 0.1);
    leaf.add(handle);
    group.add(leaf);
    doors.push(leaf);
  }
  // the meeting stile: a dark line where the two leaves close, so the doorway
  // reads as a pair of doors and not one wide panel
  add(0.1, doorH - 0.06, 0.14, H.x, doorH / 2 + 0.02, front + 0.5, darkTrim);

  // ---- the entrance reads as an entrance from the square -------------------
  // a carpet that runs out into the square, brass edges, two lit bollards and a
  // lit ENTRANCE plate over the doors. The trigger area is the carpet, so the
  // place to walk to is the place that is drawn.
  add(4.6, 0.02, 6.0, H.x, 0.045, front + 3.0, lam(0x8d2230), 'hotelCarpet');
  add(5.0, 0.04, 0.3, H.x, 0.06, front + 0.4, brass);
  for (const sx of [-1, 1]) add(0.16, 0.06, 6.0, H.x + sx * 2.38, 0.06, front + 3.0, brass);
  for (const sx of [-1, 1]) {
    add(0.16, 1.0, 0.16, H.x + sx * 2.9, 0.5, front + 5.7, brass);
    add(0.24, 0.18, 0.24, H.x + sx * 2.9, 1.05, front + 5.7, warm);
  }
  // the ENTRANCE plate hangs from the canopy's front edge, below the marquee,
  // where it is seen from the square instead of hidden behind the canopy
  const doorSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 0.56),
    new THREE.MeshBasicMaterial({ map: shopSign('ENTRANCE', '#2f5d4c'), toneMapped: false, side: THREE.DoubleSide })
  );
  doorSign.position.set(H.x, 4.45, front + 3.86);
  group.add(doorSign);
  for (const sx of [-1, 1]) add(0.04, 0.42, 0.04, H.x + sx * 1.3, 4.94, front + 3.86, brass);

  // the hotel is scenery: merge its plain parts so the new landmark does not add
  // a hundred tiny draw calls to every frame. The doors stay loose so they move.
  mergeStatic(group, { keep: [water, ...doors] });
}

/** Buildings framing the plaza, each with a shopfront at street level. */
function buildPlazaBlocks(scene, r) {
  const frontMat = shopfrontMaterial();
  const parts = [];
  let craneRoof = null;
  const capMat = lam(0x6a6f76);
  const facade = new THREE.MeshLambertMaterial({ map: facadeTexture((s) => `rgb(${Math.round(170 * s)},${Math.round(150 * s)},${Math.round(126 * s)})`, '#8b8177', 311) });

  const wallGeos = [];
  const frontGeos = [];
  const capGeos = [];

  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const w = 9 + r() * 3;
      const h = 11 + r() * 9;
      const x = 63 + i * 9.4;
      if (x + w / 2 > 94) continue;
      const z = side * (24 + r() * 3);
      const depth = 10 + r() * 4;

      // the hotel takes two of these lots on the south edge; leave those out so
      // its tall stone front can sit flush with the rest of the row
      const hx0 = HOTEL.x - HOTEL.halfW - 0.4;
      const hx1 = HOTEL.x + HOTEL.halfW + 0.4;
      const hz0 = HOTEL.z - HOTEL.halfD - 0.4;
      const hz1 = HOTEL.z + HOTEL.halfD + 0.4;
      if (x + w / 2 > hx0 && x - w / 2 < hx1 && z + depth / 2 > hz0 && z - depth / 2 < hz1) continue;

      const geo = new THREE.BoxGeometry(w, h, depth);
      const uv = geo.attributes.uv;
      const rx = Math.max(1, Math.round(w / 9));
      const ry = Math.max(1, Math.round(h / 9));
      for (let k = 0; k < uv.count; k += 1) uv.setXY(k, uv.getX(k) * rx, uv.getY(k) * ry);
      geo.translate(x, h / 2 - 0.4, z);
      wallGeos.push(geo);
      const part = {
        // end on the parapet cap (h + 0.05), the surface the body lands on, not
        // on the top of the wall behind it
        pos: { x, y: h / 2 - 0.175, z },
        half: { x: w / 2, y: h / 2 + 0.225, z: depth / 2 },
        side,
        width: w,
        depth,
      };
      parts.push(part);
      // The first south block is the one clear rooftop in the sling's line of
      // sight: put the wrecking crane up there where everybody can aim at it.
      if (side === -1 && i === 0) craneRoof = part;

      // shopfront strip along the plaza face
      const stripGeo = new THREE.BoxGeometry(w, 3.6, 0.3);
      const suv = stripGeo.attributes.uv;
      for (let k = 0; k < suv.count; k += 1) suv.setXY(k, suv.getX(k) * Math.max(1, Math.round(w / 8)), suv.getY(k));
      stripGeo.translate(x, 1.8, z - side * (depth / 2 + 0.15));
      frontGeos.push(stripGeo);

      // awnings over the two units
      for (const ax of [-w * 0.24, w * 0.24]) {
        const aw = new THREE.BoxGeometry(w * 0.42, 0.14, 1.1);
        aw.translate(x + ax, 3.5, z - side * (depth / 2 + 0.7));
        frontGeos.push(aw);
      }

      const cap = new THREE.BoxGeometry(w * 1.04, 0.5, depth * 1.04);
      cap.translate(x, h - 0.2, z);
      capGeos.push(cap);
    }
  }

  const wall = mergeParts(wallGeos, facade);
  if (wall) scene.add(wall);
  const fronts = mergeParts(frontGeos, frontMat);
  if (fronts) scene.add(fronts);
  const caps = mergeParts(capGeos, capMat);
  if (caps) scene.add(caps);
  const crane = craneRoof ? buildWreckingCrane(scene, craneRoof) : null;
  return { parts, crane };
}

/**
 * A proper skyline wrecker: lattice tower, long jib, counterweight and one steel
 * ball hanging into the plaza. The ball itself is a Rapier prop (see level.js);
 * this builds the rooftop hardware and returns the exact ball anchor plus the
 * cable mesh, so dropping the ball can visibly cut the cable.
 */
function buildWreckingCrane(scene, roof) {
  const yellow = lam(0xe3a52b);
  const deep = lam(0xb97c15);
  const steel = lam(0x77828d);
  const concrete = lam(0x9b978c);
  const dark = lam(0x2f363e);
  const glass = new THREE.MeshLambertMaterial({ color: 0x6fa8bd, emissive: 0x14303a });
  const beacon = new THREE.MeshBasicMaterial({ color: 0xff3a2f });

  const x = roof.pos.x;
  // the collider now ends on the parapet cap, so that is exactly where the
  // crane's feet sit — the same height the crane has always been built at
  const roofY = roof.pos.y + roof.half.y;
  const frontZ = roof.pos.z + roof.half.z;
  const mastZ = frontZ - 1.8;
  const mastH = 9.8;
  const jibY = roofY + mastH;
  // the jib reaches out over the plaza and the street, so the ball hangs where a
  // launch can actually see it rather than behind the block it is bolted to
  const tipZ = frontZ + 18;
  const ballY = Math.min(roofY + 3.4, 16.2);
  // the steel ball itself is a prop (level.js); its radius lives here too so the
  // cable stops exactly on its crown
  const BALL_R = 1.35;

  const group = new THREE.Group();
  // the steel that has to stop a flying ragdoll: one box per member that reads as
  // solid from the sling. Collected here, turned into bodies in main.js.
  const solids = [];
  const solid = (sx, sy, sz, px, py, pz) =>
    solids.push({ pos: { x: px, y: py, z: pz }, half: { x: sx / 2, y: sy / 2, z: sz / 2 } });
  const add = (sx, sy, sz, px, py, pz, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(px, py, pz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  // roof pad and the four-post lattice tower
  add(3.1, 0.3, 3.1, x, roofY + 0.15, mastZ, concrete);
  solid(3.1, 0.3, 3.1, x, roofY + 0.15, mastZ);
  // the lattice reads as a column: one box round the four legs stops the body
  solid(1.8, mastH, 1.8, x, roofY + mastH / 2, mastZ);
  for (const sx of [-0.72, 0.72]) {
    for (const sz of [-0.72, 0.72]) {
      add(0.18, mastH, 0.18, x + sx, roofY + mastH / 2, mastZ + sz, yellow);
    }
  }
  for (let y = 0.8; y < mastH; y += 1.25) {
    add(1.62, 0.11, 0.11, x, roofY + y, mastZ - 0.72, deep);
    add(1.62, 0.11, 0.11, x, roofY + y, mastZ + 0.72, deep);
    add(0.11, 0.11, 1.62, x - 0.72, roofY + y, mastZ, deep);
    add(0.11, 0.11, 1.62, x + 0.72, roofY + y, mastZ, deep);
  }
  add(1.8, 0.24, 1.8, x, roofY + mastH + 0.05, mastZ, deep);

  // operator cab with a glazed front
  add(1.85, 1.85, 1.7, x, roofY + 7.9, mastZ + 1.45, yellow);
  solid(1.85, 1.85, 1.7, x, roofY + 7.9, mastZ + 1.45);
  add(1.35, 0.78, 0.07, x, roofY + 8.15, mastZ + 2.32, glass);
  add(0.46, 0.14, 0.22, x, roofY + 8.95, mastZ - 0.15, dark);
  add(0.18, 0.26, 0.18, x, roofY + mastH + 0.3, mastZ, beacon);

  // the long working jib: two top rails, a bottom chord and regular web bars
  const len = tipZ - mastZ;
  const midZ = (tipZ + mastZ) / 2;
  add(0.8, 0.2, len, x, jibY, midZ, yellow);
  // the whole jib truss, top rails to bottom chord, as one solid beam
  solid(0.86, 1.1, len, x, jibY - 0.42, midZ);
  add(0.12, 0.92, 0.12, x - 0.38, jibY - 0.5, midZ, yellow);
  add(0.12, 0.92, 0.12, x + 0.38, jibY - 0.5, midZ, yellow);
  add(0.86, 0.13, len, x, jibY - 0.95, midZ, deep);
  for (let z = mastZ + 0.5; z < tipZ; z += 0.95) {
    add(0.8, 0.09, 0.09, x, jibY - 0.9, z, deep);
    add(0.09, 0.86, 0.09, x - 0.37, jibY - 0.46, z, deep);
    add(0.09, 0.86, 0.09, x + 0.37, jibY - 0.46, z, deep);
  }

  // counter-jib and the concrete block that keeps this thing upright
  add(0.8, 0.18, 4.2, x, jibY, mastZ - 2.0, yellow);
  solid(0.8, 0.18, 4.2, x, jibY, mastZ - 2.0);
  add(2.1, 1.7, 1.35, x, jibY - 0.9, mastZ - 3.8, concrete);
  solid(2.1, 1.7, 1.35, x, jibY - 0.9, mastZ - 3.8);
  add(0.45, 1.15, 0.45, x, jibY - 0.62, mastZ - 1.3, steel);

  // head pulley and hook block at the business end of the jib
  add(0.66, 0.62, 0.4, x, jibY - 0.98, tipZ, steel);
  solid(0.66, 0.62, 0.4, x, jibY - 0.98, tipZ);
  add(0.2, 0.68, 0.2, x, jibY - 1.42, tipZ, dark);

  // the cable is kept out of the static merge so cutting it is a one-line change
  const cableTop = jibY - 1.7;
  const cableBottom = ballY + BALL_R + 0.32;
  const cable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, Math.max(0.4, cableTop - cableBottom), 6),
    new THREE.MeshBasicMaterial({ color: 0x252b31 })
  );
  cable.position.set(x, (cableTop + cableBottom) / 2, tipZ);
  cable.castShadow = true;
  group.add(cable);

  mergeStatic(group, { keep: [cable] });
  scene.add(group);

  return {
    x,
    y: ballY,
    z: tipZ,
    cable,
    radius: BALL_R,
    jibY,
    roofY,
    solids,
  };
}

/** A tower crane over the building site: the skyline needs one. */
function buildCrane(scene, solids = []) {
  const yellow = lam(0xe0a52f);
  const steel = lam(0x8b949d);
  const solid = (sx, sy, sz, px, py, pz) =>
    solids.push({ pos: { x: px, y: py, z: pz }, half: { x: sx / 2, y: sy / 2, z: sz / 2 } });
  const mast = new THREE.Mesh(new THREE.BoxGeometry(1.1, 21, 1.1), yellow);
  mast.position.set(31.5, 10.5, 26.5);
  mast.castShadow = true;
  scene.add(mast);
  solid(1.1, 21, 1.1, 31.5, 10.5, 26.5);
  const jib = new THREE.Mesh(new THREE.BoxGeometry(19, 0.7, 0.7), yellow);
  jib.position.set(31.5 + 8.2, 21, 26.5);
  jib.castShadow = true;
  scene.add(jib);
  solid(19, 0.7, 0.7, 31.5 + 8.2, 21, 26.5);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.7, 0.7), yellow);
  counter.position.set(31.5 - 3.4, 21, 26.5);
  scene.add(counter);
  solid(5.4, 0.7, 0.7, 31.5 - 3.4, 21, 26.5);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.5), lam(0x30363d));
  cab.position.set(31.5 + 0.4, 20.2, 26.5);
  scene.add(cab);
  solid(1.8, 1.4, 1.5, 31.5 + 0.4, 20.2, 26.5);
  const weight = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.2), steel);
  weight.position.set(31.5 - 5.2, 20.1, 26.5);
  scene.add(weight);
  solid(1.6, 1.4, 1.2, 31.5 - 5.2, 20.1, 26.5);
  const cable = new THREE.Mesh(new THREE.BoxGeometry(0.06, 11, 0.06), lam(0x2b3036));
  cable.position.set(31.5 + 13.4, 15.5, 26.5);
  scene.add(cable);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), steel);
  hook.position.set(31.5 + 13.4, 10, 26.5);
  scene.add(hook);
  solid(0.5, 0.5, 0.5, 31.5 + 13.4, 10, 26.5);
}

/** Rooftop plant on the shops: fans, vents and a couple of ladder stubs. */
function buildRoofPlant(scene, solids = []) {
  const steel = lam(0x9aa2aa);
  const dark = lam(0x3b4148);
  const rust = lam(0x8d6a49);
  const add = (x, y, z) => {
    // the plant units sit on the shop roofs: solid, so a body lands on them
    solids.push({ pos: { x, y: y + 0.45, z }, half: { x: 0.65, y: 0.25, z: 0.45 } });
    const unit = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.9), dark);
    unit.position.set(x, y + 0.44, z);
    scene.add(unit);
    const grille = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 12), steel);
    grille.position.set(x, y + 0.53, z);
    scene.add(grille);
    // the pair of brackets bolted into the roof, so it is not a box on a lid
    for (const sx of [-0.5, 0.5]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.94), steel);
      foot.position.set(x + sx, y + 0.36, z);
      scene.add(foot);
    }
  };

  // the three units that were here first, on the shop roofs a flight reaches
  add(6.0, 4.0, 15.2);
  add(18.4, 4.0, -15.4);
  add(46.2, 4.0, 15.0);

  // Phase 5: the rest of the roofline. Every shop roof now carries what the
  // building would actually keep up there — a second condenser beside a chimney,
  // a sat dish, a vent stack, a water tank — so a launch over the block reads as
  // a lived-in city instead of seven flat grey lids. The tank and the vent are
  // solid (their colliders live in SET_PIECES); the dishes are dressing.
  add(-1.2, 4.0, -15.4);
  add(-9.8, 4.0, 14.9);
  add(28.8, 4.0, 13.9);
  add(43.6, 4.0, 16.2);

  // satellite dishes: a mast, a shallow cone and the cable running down to the
  // roof plate
  for (const [x, z, yaw] of [[10.1, 16.2, 0.5], [3.8, -13.0, -2.1]]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), steel);
    mast.position.set(x, 4.55, z);
    scene.add(mast);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.1, 0.16, 14), lam(0xd9d4c8));
    dish.position.set(x, 5.05, z);
    dish.rotation.set(Math.PI / 2.4, 0, yaw);
    scene.add(dish);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), dark);
    plate.position.set(x, 4.03, z);
    scene.add(plate);
  }

  // the vent stack on the hardware roof (solid: see SET_PIECES)
  {
    const x = 15.6;
    const z = -15.2;
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.0, 10), steel);
    stack.position.set(x, 4.5, z);
    scene.add(stack);
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.18, 10), dark);
    cowl.position.set(x, 5.02, z);
    scene.add(cowl);
    for (const a of [0.4, 2.5, 4.6]) {
      const stay = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.7), steel);
      stay.position.set(x + Math.cos(a) * 0.3, 4.9, z + Math.sin(a) * 0.3);
      stay.rotation.y = -a;
      scene.add(stay);
    }
  }

  // the water tank on the pizza roof: four legs, a drum with two hoops, a lid and
  // a ladder up the side. The drum is the solid part.
  {
    const x = 31.8;
    const z = -15.0;
    const leg = 0.9;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, leg, 0.1), dark);
      l.position.set(x + sx * 0.6, 4.0 + leg / 2, z + sz * 0.6);
      scene.add(l);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.5), dark);
    deck.position.set(x, 4.0 + leg, z);
    scene.add(deck);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.3, 16), rust);
    drum.position.set(x, 4.0 + leg + 0.65, z);
    scene.add(drum);
    for (const hy of [0.85, 1.45]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.04, 6, 20), dark);
      hoop.position.set(x, 4.0 + leg + hy, z);
      hoop.rotation.x = Math.PI / 2;
      scene.add(hoop);
    }
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 16), dark);
    lid.position.set(x, 4.0 + leg + 1.36, z);
    scene.add(lid);
    for (let i = 0; i < 4; i += 1) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.04), steel);
      rung.position.set(x + 0.95, 4.0 + 0.5 + i * 0.34, z);
      scene.add(rung);
    }
  }

  // a low parapet round each shop roof: the edge the roof plant sits inside, and
  // the line that reads as a roof from the air
  const walls = [];
  const H = 0.42;
  const y0 = 4.0 + H / 2;
  for (const s of ROOF_EDGES) {
    walls.push(new THREE.BoxGeometry(SHOP.halfW * 2, H, 0.12).translate(s.x, y0, s.front));
    walls.push(new THREE.BoxGeometry(0.12, H, SHOP.halfD * 2).translate(s.x - SHOP.halfW, y0, s.z));
    walls.push(new THREE.BoxGeometry(0.12, H, SHOP.halfD * 2).translate(s.x + SHOP.halfW, y0, s.z));
    // a coping course over the top of it
    walls.push(new THREE.BoxGeometry(SHOP.halfW * 2 + 0.1, 0.06, 0.2).translate(s.x, 4.0 + H + 0.03, s.front));
  }
  const parapet = mergeParts(walls, lam(0x8b8b84));
  if (parapet) scene.add(parapet);
}

/**
 * Phase 5 rooftop life: clotheslines across the shop roofs, scaffold hoardings
 * above three of them, a window-washer's gondola on the hotel front and pigeon
 * flocks on the roofs and plaza. All scenery, merged by colour, so the extra
 * detail costs a handful of draw calls instead of dozens of meshes.
 */
function buildRooftopLife(scene) {
  const buckets = new Map();
  const push = (color, geo) => {
    if (!buckets.has(color)) buckets.set(color, []);
    buckets.get(color).push(geo);
  };
  const boxAt = (color, w, h, d, x, y, z, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    push(color, g);
  };
  const sphereAt = (color, rx, ry, rz, x, y, z) => {
    const g = new THREE.SphereGeometry(1, 6, 4);
    g.scale(rx, ry, rz);
    g.translate(x, y, z);
    push(color, g);
  };

  /* ---- clotheslines on four roofs ---- */
  const CLOTHES = [0xf2ead8, 0x6fa7c9, 0xd97961, 0xe7c45b, 0x8fb887];
  for (const x of [7.5, -8.0, 27.0, 45.5]) {
    const z = 15.35;
    const y = 4.0;
    // two poles and the line between them
    for (const sx of [-2.8, 2.8]) boxAt(0x4a423a, 0.08, 2.25, 0.08, x + sx, y + 1.13, z);
    boxAt(0x5c554c, 5.6, 0.035, 0.035, x, y + 2.2, z);
    // pegged washing: small thin sheets that catch the sun
    for (let i = 0; i < 5; i += 1) {
      if (i === 2) continue; // a gap in the line reads as clothes already taken in
      const w = 0.58 + (i % 2) * 0.12;
      const h = 0.72 + (i % 3) * 0.14;
      boxAt(CLOTHES[paletteIndex(i + Math.round(x), CLOTHES.length)], w, h, 0.025, x - 1.85 + i * 0.92, y + 2.2 - h / 2 - 0.03, z);
    }
  }

  /* ---- hoardings on scaffold frames over three roofs ---- */
  const BOARDS = [
    [17.0, -15.7, 0x2f7f9a, 0xf2e6cc],
    [-8.0, 15.7, 0xd46a3c, 0xf2e6cc],
    [33.5, -15.7, 0x3f8a5a, 0xf2e6cc],
  ];
  for (const [x, z, bg, trim] of BOARDS) {
    // four legs, two cross braces and a deck edge
    for (const sx of [-1.7, 1.7]) {
      for (const sz of [-0.32, 0.32]) boxAt(0x6b727a, 0.07, 3.7, 0.07, x + sx, 4.0 + 1.85, z + sz);
      boxAt(0x6b727a, 0.05, 0.05, 0.64, x + sx, 4.6, z);
      boxAt(0x6b727a, 0.05, 0.05, 0.64, x + sx, 6.8, z);
    }
    for (const sz of [-0.32, 0.32]) {
      boxAt(0x6b727a, 3.5, 0.07, 0.07, x, 4.0 + 3.65, z + sz);
      boxAt(0x6b727a, 3.5, 0.06, 0.06, x, 4.0 + 1.0, z + sz);
    }
    // the painted board, its cream border and a simple sunburst so it reads
    // as a finished poster and not a grey box
    boxAt(trim, 4.1, 2.3, 0.1, x, 4.0 + 2.65, z);
    boxAt(bg, 3.7, 1.9, 0.12, x, 4.0 + 2.65, z);
    boxAt(trim, 2.4, 0.22, 0.14, x, 4.0 + 3.1, z);
    boxAt(trim, 1.5, 0.22, 0.14, x, 4.0 + 2.35, z);
    boxAt(0xe7c45b, 0.55, 0.55, 0.14, x + 1.05, 4.0 + 3.15, z);
  }

  /* ---- the window washer's gondola on the hotel front ---- */
  {
    const H = HOTEL;
    const gx = H.x - 5.7;
    const gz = H.frontZ + 0.72;
    const gy = 18.8;
    // the cradle, its safety rail and the two ropes up over the parapet
    boxAt(0x9b8a6a, 2.2, 0.12, 1.0, gx, gy, gz);
    boxAt(0x6b727a, 2.2, 0.05, 0.05, gx, gy + 0.95, gz - 0.48);
    for (const sx of [-1.06, 1.06]) {
      boxAt(0x6b727a, 0.05, 0.95, 0.05, gx + sx, gy + 0.48, gz - 0.48);
      boxAt(0x6b727a, 0.05, 0.95, 0.05, gx + sx, gy + 0.48, gz - 0.1);
      boxAt(0x3b4148, 0.035, 9.0, 0.035, gx + sx * 0.98, gy + 5.0, H.frontZ + 0.2);
    }
    // squeegee handle and a strip of drying foam on the glass behind it
    boxAt(0x3b4148, 0.06, 1.25, 0.06, gx + 0.75, gy + 0.7, gz - 0.25, 0.35);
    boxAt(0xd8e8ee, 0.9, 0.06, 0.03, gx + 0.95, gy + 1.28, gz - 0.25, 0.35);
    boxAt(0x8fd8e8, 2.5, 0.5, 0.03, gx - 0.1, gy - 1.1, H.frontZ + 0.34);
  }

  /* ---- pigeon flocks on the roofs, the plaza and the pavement ---- */
  const FLOCKS = [
    { x: 25.2, y: 4.0, z: 15.0, n: 6, spread: 1.6 },
    { x: 63.4, y: 0.02, z: -3.0, n: 8, spread: 1.9 },
    { x: 10.2, y: 0.02, z: 7.0, n: 5, spread: 1.4 },
    { x: 105.5, y: 0.02, z: 4.5, n: 6, spread: 1.6 },
    { x: 76.0, y: 27.0, z: -23.0, n: 4, spread: 1.0 },
  ];
  const r = rng(913);
  for (const f of FLOCKS) {
    for (let i = 0; i < f.n; i += 1) {
      const shade = i % 4 === 0 ? 0xd9dde1 : i % 3 === 0 ? 0x4c535c : 0x7c858f;
      const px = f.x + (r() - 0.5) * f.spread * 2;
      const pz = f.z + (r() - 0.5) * f.spread * 2;
      const py = f.y + 0.13;
      const yaw = r() * 6.283;
      const s = 0.9 + r() * 0.35;
      // body, head, tail and a peek of beak
      const body = new THREE.SphereGeometry(1, 6, 4);
      body.scale(0.16 * s, 0.1 * s, 0.1 * s);
      body.rotateY(yaw);
      body.translate(px, py, pz);
      push(shade, body);
      const head = new THREE.SphereGeometry(0.07 * s, 5, 4);
      head.translate(px + Math.cos(yaw) * 0.15 * s, py + 0.09 * s, pz - Math.sin(yaw) * 0.15 * s);
      push(shade, head);
      const tail = new THREE.BoxGeometry(0.14 * s, 0.03 * s, 0.06 * s);
      tail.rotateY(yaw);
      tail.translate(px - Math.cos(yaw) * 0.22 * s, py + 0.02 * s, pz + Math.sin(yaw) * 0.22 * s);
      push(shade, tail);
    }
  }
  // one small flock in the air over the plaza, wings out, so the birds read
  // from the sling as well as from the street
  for (let i = 0; i < 4; i += 1) {
    const px = 62.5 + i * 1.1;
    const py = 8.5 + (i % 2) * 0.7;
    const pz = -0.4 + i * 0.5;
    const shade = i % 2 ? 0x9aa3ad : 0x646d77;
    sphereAt(shade, 0.15, 0.08, 0.1, px, py, pz);
    boxAt(shade, 0.06, 0.015, 0.32, px, py + 0.03, pz, 0.5);
    boxAt(shade, 0.06, 0.015, 0.32, px, py + 0.03, pz, -0.5);
  }

  for (const [color, geos] of buckets) {
    const mesh = mergeParts(geos, lam(color));
    if (mesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      scene.add(mesh);
    }
  }
}

// Every shop roof, in the order the shop row runs. Kept next to the roof kit so
// the parapet, the plant and the colliders in SET_PIECES all agree.
const ROOF_EDGES = [
  { x: 7.5, z: 14.6, front: 12.4 },
  { x: 1.0, z: -14.6, front: -12.4 },
  { x: 17.0, z: -14.6, front: -12.4 },
  { x: -8.0, z: 14.6, front: 12.4 },
  { x: 27.0, z: 14.6, front: 12.4 },
  { x: 33.5, z: -14.6, front: -12.4 },
  { x: 45.5, z: 14.6, front: 12.4 },
];

/** The plaza across the junction: paving, a stage and the big fountain. The
 *  fountain's centrepiece is returned live (not merged) so the game can blow it
 *  apart when the crates in the water go up. */
function buildPlaza(scene, live) {
  const paving = makePavingTexture('#a8a194');
  paving.repeat.set((PLAZA.x1 - PLAZA.x0) / 4.5, (PLAZA.zMax - PLAZA.zMin) / 4.5);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(PLAZA.x1 - PLAZA.x0, PLAZA.zMax - PLAZA.zMin),
    new THREE.MeshLambertMaterial({ map: paving, normalMap: paving.userData.normal || null, normalScale: new THREE.Vector2(0.7, 0.7) })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((PLAZA.x0 + PLAZA.x1) / 2, 0.02, 0);
  floor.receiveShadow = true;
  scene.add(floor);

  /* ----------------------------------------------------------- the fountain */
  const F = FOUNTAIN;
  const stone = lam(0xb6b0a2);
  const coping = lam(0xcbc5b6);
  const wetStone = lam(0x8b857a);
  const waterMat = new THREE.MeshBasicMaterial({ color: 0x4fb3d9, transparent: true, opacity: 0.86 });

  // a square stone surround: four copings, wide enough to land on
  for (const s of [-1, 1]) {
    const ns = new THREE.Mesh(new THREE.BoxGeometry(F.rim * 2, F.rimTop, 0.9), coping);
    ns.position.set(F.x, F.rimTop / 2, F.z + s * (F.rim - 0.45));
    ns.castShadow = true;
    ns.receiveShadow = true;
    scene.add(ns);
    const ew = new THREE.Mesh(new THREE.BoxGeometry(0.9, F.rimTop, (F.rim - 0.9) * 2), coping);
    ew.position.set(F.x + s * (F.rim - 0.45), F.rimTop / 2, F.z);
    ew.castShadow = true;
    ew.receiveShadow = true;
    scene.add(ew);
  }
  // the basin floor, sunk so the water reads as deep
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(F.poolR, F.poolR, 0.2, 30), wetStone);
  basin.position.set(F.x, F.floorTop - 0.1, F.z);
  basin.receiveShadow = true;
  scene.add(basin);

  // the live part: two tiers of bowls, a finial and a curtain of water
  const top = new THREE.Group();
  const addTop = (geo, mat, y) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(F.x, y, F.z);
    m.castShadow = true;
    top.add(m);
    return m;
  };
  addTop(new THREE.CylinderGeometry(1.15, 1.35, 1.6, 20), stone, 1.14);      // plinth
  addTop(new THREE.CylinderGeometry(2.0, 1.45, 0.34, 26), coping, 1.95);     // wide bowl
  addTop(new THREE.CylinderGeometry(0.34, 0.46, 1.15, 14), stone, 2.68);      // stem
  addTop(new THREE.CylinderGeometry(1.05, 0.62, 0.28, 20), coping, 3.35);     // upper bowl
  addTop(new THREE.CylinderGeometry(0.07, 0.16, 0.85, 10), stone, 3.9);       // finial

  const lowerPool = new THREE.Mesh(new THREE.CircleGeometry(1.86, 26), waterMat);
  lowerPool.rotation.x = -Math.PI / 2;
  lowerPool.position.set(F.x, 2.09, F.z);
  top.add(lowerPool);
  const upperPool = new THREE.Mesh(new THREE.CircleGeometry(0.95, 20), waterMat);
  upperPool.rotation.x = -Math.PI / 2;
  upperPool.position.set(F.x, 3.46, F.z);
  top.add(upperPool);

  // water spilling off the wide bowl into the pool below
  const curtain = new THREE.Mesh(
    new THREE.CylinderGeometry(2.0, 2.55, 1.35, 26, 1, true),
    new THREE.MeshLambertMaterial({ color: 0xbfe9f7, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
  );
  curtain.position.set(F.x, 1.4, F.z);
  top.add(curtain);
  live.add(top);

  const water = new THREE.Mesh(new THREE.CircleGeometry(F.poolR, 34), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(F.x, F.surface, F.z);
  live.add(water);

  // the stage backdrop stands on two posts, not on thin air
  for (const sx of [-4.1, 4.1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.4, 0.18), lam(0x6a5a48));
    post.position.set(78 + sx, 1.7, -5.05);
    post.castShadow = true;
    scene.add(post);
  }

  // flags on the stage corners
  for (const sx of [-4.2, 4.2]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 8), new THREE.MeshLambertMaterial({ color: 0xd8d3c6 }));
    pole.position.set(78 + sx, 2.7, -2.6);
    scene.add(pole);
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.7),
      new THREE.MeshLambertMaterial({ color: 0x2f6f9e, side: THREE.DoubleSide })
    );
    flag.position.set(78 + sx + 0.55, 4.2, -2.6);
    scene.add(flag);
  }

  buildCourt(scene);
  return { top, water };
}

/** A pocket half-court: painted slab, key, free-throw ring, backboard, rim and net. */
function buildCourt(scene) {
  const paint = new THREE.MeshBasicMaterial({ color: 0xe8e0cb });
  const asphalt = new THREE.MeshLambertMaterial({ color: 0x566266 });
  const steel = lam(0x3c444c);
  const board = new THREE.MeshLambertMaterial({ color: 0xd9d5c8 });

  const slab = new THREE.Mesh(new THREE.PlaneGeometry(COURT.halfW * 2, COURT.halfD * 2), asphalt);
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(COURT.x, 0.035, COURT.z);
  slab.receiveShadow = true;
  scene.add(slab);

  const line = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), paint);
    m.rotation.x = -Math.PI / 2;
    m.position.set(COURT.x + x, 0.047, COURT.z + z);
    scene.add(m);
  };
  // sideline, baseline, key and free-throw line
  line(COURT.halfW * 2, 0.06, 0, -COURT.halfD);
  line(COURT.halfW * 2, 0.06, 0, COURT.halfD);
  line(0.06, COURT.halfD * 2, -COURT.halfW, 0);
  line(0.06, COURT.halfD * 2, COURT.halfW, 0);
  line(2.7, 0.06, COURT.halfW - 1.35, -1.55);
  line(2.7, 0.06, COURT.halfW - 1.35, 1.55);
  line(0.06, 3.1, COURT.halfW - 2.7, 0);
  line(3.1, 0.06, COURT.halfW - 1.55, 0);
  // free-throw circle
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.22, 1.28, 28), paint);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(COURT.x + COURT.halfW - 3.1, 0.047, COURT.z);
  scene.add(ring);

  // hoop: pole, arm, board, rim and a short net
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 10), steel);
  pole.position.set(COURT.hoopX + 0.12, 1.7, COURT.hoopZ);
  pole.castShadow = true;
  scene.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.07, 0.07), steel);
  arm.position.set(COURT.hoopX - 0.08, 3.12, COURT.hoopZ);
  scene.add(arm);
  const backboard = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.92, 1.55), board);
  backboard.position.set(COURT.hoopX - 0.02, 2.95, COURT.hoopZ);
  backboard.castShadow = true;
  scene.add(backboard);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 8, 20), lam(0xd96a2a));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(COURT.hoopX - 0.34, 2.48, COURT.hoopZ);
  rim.castShadow = true;
  scene.add(rim);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const net = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5), paint);
    net.position.set(COURT.hoopX - 0.34 + Math.cos(a) * 0.23, 2.25, COURT.hoopZ + Math.sin(a) * 0.23);
    net.rotation.z = Math.cos(a) * 0.2;
    net.rotation.x = Math.sin(a) * 0.2;
    scene.add(net);
  }
}

/** The fixed set pieces from level.js, drawn with a material per tag. */
function buildSetPieces(scene) {
  const paving = makePavingTexture('#b3ada1');
  paving.repeat.set(2, 2);
  const mats = {
    stone: new THREE.MeshLambertMaterial({ map: paving, normalMap: paving.userData.normal || null, normalScale: new THREE.Vector2(0.9, 0.9) }),
    brick: new THREE.MeshLambertMaterial({ map: makeBrickTexture([150, 88, 66], '#8b8078') }),
    steel: new THREE.MeshLambertMaterial({ color: 0x8b949d }),
    wood: new THREE.MeshLambertMaterial({ color: 0x9a713f }),
  };
  for (const p of SET_PIECES) {
    // the fountain builds its own coping, basin and tiers; its colliders are
    // only there to be hit
    if (p.noDraw) continue;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(p.half.x * 2, p.half.y * 2, p.half.z * 2),
      mats[p.tag] || mats.stone
    );
    mesh.position.set(p.pos.x, p.pos.y, p.pos.z);
    if (p.rotX) mesh.rotation.x = p.rotX;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // glass panels under the bus shelter roof
  const glass = new THREE.MeshLambertMaterial({
    color: 0xcfe6f2,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(4.1, 2.0, 0.06), glass);
  panel.position.set(22.5, 1.25, 6.86);
  scene.add(panel);
}

/** The service alley: a paved passage, loading door, pipes, vents and string lights. */
function buildAlleyDressing(group) {
  const paving = makePavingTexture('#6d6860');
  paving.repeat.set(1.2, 2.2);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 6.0),
    new THREE.MeshLambertMaterial({ map: paving, normalMap: paving.userData.normal || null, normalScale: new THREE.Vector2(0.7, 0.7) })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(9.1, 0.015, -15.8);
  floor.receiveShadow = true;
  group.add(floor);

  const put = (w, h, d, x, y, z, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const door = lam(0x737a80);
  const steel = lam(0x6d737b);
  const dark = lam(0x343a40);

  // roller loading door set into the left annex wall
  put(0.05, 2.3, 1.9, 7.22, 1.15, -15.4, door);
  for (let i = 0; i < 9; i += 1) put(0.04, 0.05, 1.84, 7.25, 0.22 + i * 0.25, -15.4, dark);
  put(0.1, 0.16, 2.1, 7.3, 2.42, -15.4, dark);
  put(0.6, 0.06, 1.4, 7.45, 2.56, -15.4, steel);
  // a small loading lamp and a number plate
  put(0.16, 0.1, 0.28, 7.3, 2.25, -16.3, STRIP_MAT);
  put(0.03, 0.22, 0.34, 7.25, 1.9, -14.5, lam(0xe8e2d4));

  // downpipes and a vent on the right wall
  put(0.11, 3.3, 0.11, 10.94, 1.65, -17.2, steel);
  put(0.11, 3.3, 0.11, 10.94, 1.65, -14.4, steel);
  put(0.3, 0.5, 0.24, 10.95, 2.35, -16.0, dark);
  for (let i = 0; i < 5; i += 1) put(0.03, 0.03, 0.2, 11.12, 2.12 + i * 0.1, -16.0, steel);

  // a cable and bulbs strung under the catwalk
  put(3.7, 0.025, 0.025, 9.1, 2.92, -13.7, dark);
  for (let i = 0; i < 5; i += 1) {
    put(0.09, 0.12, 0.09, 7.6 + i * 0.78, 2.83, -13.7, STRIP_MAT);
  }
}

/** The service yard: gravel, marked parking bays and the bookshop's loading dock. */
function buildYardDressing(group) {
  const gravel = makePavingTexture('#89806f', 'rgba(48,44,38,0.42)');
  gravel.repeat.set(4.4, 2.6);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(17.0, 7.2),
    new THREE.MeshLambertMaterial({ map: gravel, normalMap: gravel.userData.normal || null, normalScale: new THREE.Vector2(1, 1) })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(39.1, 0.012, 16.1);
  floor.receiveShadow = true;
  group.add(floor);

  const put = (w, h, d, x, y, z, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const paint = lam(0xe6e1d3);
  const steel = lam(0x7c838a);
  const dark = lam(0x343a40);

  // one marked loading bay against the bookshop's back wall
  for (const z of [17.95, 19.65]) put(3.7, 0.012, 0.06, 45.6, 0.035, z, paint);
  for (const x of [43.75, 47.45]) put(0.06, 0.012, 1.7, x, 0.035, 18.8, paint);

  // a roller loading door, canopy and dock bumpers on the bookshop
  put(2.2, 2.6, 0.05, 46.6, 1.3, 17.02, lam(0x6f767c));
  for (let i = 0; i < 10; i += 1) put(2.12, 0.06, 0.04, 46.6, 0.2 + i * 0.25, 17.06, dark);
  put(0.1, 2.7, 0.12, 45.44, 1.35, 17.08, steel);
  put(0.1, 2.7, 0.12, 47.76, 1.35, 17.08, steel);
  put(3.0, 0.14, 0.95, 46.6, 2.78, 17.35, steel);
  for (const x of [45.85, 47.35]) put(0.24, 0.28, 0.18, x, 0.36, 17.12, dark);
  put(0.22, 0.1, 0.26, 46.6, 2.6, 17.18, STRIP_MAT);
}

/** Scaffolding poles and hoarding around the construction site. */
function buildConstructionDressing(scene) {
  const parts = [];
  for (const [x, z] of [[32.6, 13.6], [37.4, 13.6], [32.6, 16.8], [37.4, 16.8]]) {
    parts.push({ x, y: 2.7, z, sx: 0.1, sy: 5.4, sz: 0.1 });
  }
  for (const y of [0.95, 2.6, 4.1, 5.3]) {
    parts.push({ x: 35, y, z: 13.6, sx: 4.9, sy: 0.08, sz: 0.08 });
    parts.push({ x: 35, y, z: 16.8, sx: 4.9, sy: 0.08, sz: 0.08 });
    parts.push({ x: 32.6, y, z: 15.2, sx: 0.08, sy: 0.08, sz: 2.9 });
    parts.push({ x: 37.4, y, z: 15.2, sx: 0.08, sy: 0.08, sz: 2.9 });
  }
  // a low hoarding along the back of the site, leaving the loading bay open
  for (let i = 0; i < 6; i += 1) {
    parts.push({ x: 30.4 + i * 2.0, y: 1.05, z: 17.7, sx: 1.9, sy: 2.1, sz: 0.09 });
  }
  instanced(scene, parts, 0x8b949d);
}

/** The hotel's front board: a lit wordmark, sized to be read from the sling. */
/** The lobby seen through the doors: a warm room with a desk and a chandelier. */
function hotelLobbyTexture() {
  const c = canvas(512, 410);
  const g = c.getContext('2d');
  const wall = g.createLinearGradient(0, 0, 0, 410);
  wall.addColorStop(0, '#f9ddaa');
  wall.addColorStop(0.55, '#e9bf80');
  wall.addColorStop(1, '#b98a52');
  g.fillStyle = wall;
  g.fillRect(0, 0, 512, 410);
  // panelled back wall either side of the desk
  g.fillStyle = 'rgba(120,80,40,0.22)';
  g.fillRect(34, 58, 156, 252);
  g.fillRect(322, 58, 156, 252);
  // marble floor
  g.fillStyle = '#6d4a2c';
  g.fillRect(0, 330, 512, 80);
  g.fillStyle = '#8a5f38';
  for (let i = 0; i < 6; i += 1) g.fillRect(0, 332 + i * 14, 512, 3);
  // reception desk
  g.fillStyle = '#4a2f1a';
  g.fillRect(150, 248, 212, 92);
  g.fillStyle = '#c9a25a';
  g.fillRect(150, 248, 212, 8);
  // chandelier
  g.fillStyle = 'rgba(255,240,200,0.32)';
  g.beginPath(); g.arc(256, 74, 62, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff3cf';
  g.beginPath(); g.arc(256, 74, 26, 0, Math.PI * 2); g.fill();
  // two columns
  g.fillStyle = 'rgba(90,60,30,0.3)';
  g.fillRect(96, 40, 26, 292);
  g.fillRect(390, 40, 26, 292);
  const t = new THREE.CanvasTexture(c);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The marquee board over the lobby doors: the hotel's name at eye level. */
function hotelMarqueeTexture() {
  const c = canvas(1024, 128);
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, '#123027');
  bg.addColorStop(1, '#0b1f1a');
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 128);
  g.strokeStyle = '#c9a25a';
  g.lineWidth = 6;
  g.strokeRect(6, 6, 1012, 116);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f3d79a';
  g.font = '900 72px system-ui, "Helvetica Neue", Arial, sans-serif';
  g.fillText('G R A N D   H O T E L', 512, 66);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function hotelLogoTexture() {
  const c = canvas(1024, 512);
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#1b2a35');
  sky.addColorStop(1, '#0f1a22');
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 512);
  // double gold frame
  g.strokeStyle = '#c9a25a';
  g.lineWidth = 14;
  g.strokeRect(18, 18, 988, 476);
  g.strokeStyle = '#8d6d33';
  g.lineWidth = 4;
  g.strokeRect(40, 40, 944, 432);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // GRAND, spaced out above the wordmark
  g.fillStyle = '#e3c07a';
  g.font = '700 84px system-ui, "Helvetica Neue", Arial, sans-serif';
  g.fillText('G R A N D', 512, 140);
  // the wordmark itself
  g.fillStyle = '#fdf3dc';
  g.font = '900 236px system-ui, "Helvetica Neue", Arial, sans-serif';
  g.fillText('HOTEL', 512, 300);
  // a rule and the rooftop pool line, so the landmark advertises the dive
  g.fillStyle = '#c9a25a';
  g.fillRect(332, 402, 360, 6);
  g.fillStyle = '#7fd6e8';
  g.font = '800 54px system-ui, "Helvetica Neue", Arial, sans-serif';
  g.fillText('ROOFTOP POOL', 512, 452);

  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shopSign(text, bg) {
  const c = canvas(512, 128);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 112);
  g.fillStyle = '#f6f1e4';
  g.font = 'bold 56px system-ui, "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(c);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const GOODS = [0xd9534f, 0xe3b23c, 0x4f8f6a, 0x3f6e9e, 0xd8d2c4, 0x8a5aa8];

/** Safe non-negative palette index, including for coordinates below zero. */
export function paletteIndex(index, length) {
  if (!(length > 0)) return 0;
  return ((index % length) + length) % length;
}

let FRONT_MAT = null;
function shopfrontMaterial() {
  if (!FRONT_MAT) FRONT_MAT = new THREE.MeshLambertMaterial({ map: shopfrontTexture() });
  return FRONT_MAT;
}

/** A shop shell: brick piers, a big clear glass front (the window prop), a sign,
 *  an awning and a stocked interior, all in one group so an explosion can take
 *  the whole shop apart in one go. The glass sits in a real opening, so once it
 *  is broken there is nothing between the street and the shop floor. */
function buildShop(scene, s) {
  const { x, z, face, wall, trim, sign, signBg } = s;
  const group = new THREE.Group();
  scene.add(group);

  const col = new THREE.Color(wall);
  const brick = shopWallTexture(
    (sh) => `rgb(${Math.round(col.r * 255 * sh)},${Math.round(col.g * 255 * sh)},${Math.round(col.b * 255 * sh)})`,
    '#6f665f'
  );
  brick.repeat.set(2.6, 2.2);
  const wallMat = new THREE.MeshLambertMaterial({ map: brick });
  const trimMat = lam(trim);
  const floorMat = lam(0x4a4038);
  const shelfMat = lam(0x7d6a52);
  const put = (w, h, d, px, py, pz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(px, py, pz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  const front = z + face * SHOP.halfD; // the glass line, toward the street
  const back = z - face * SHOP.halfD;  // the solid wall, away from the street
  const px = SHOP.halfW - SHOP.post / 2;

  // ---- shell: back wall, sides, roof cap, brick piers and header
  put(SHOP.halfW * 2, SHOP.wallH, 0.24, x, SHOP.wallH / 2, back, wallMat);
  put(0.24, SHOP.wallH, SHOP.halfD * 2, x - SHOP.halfW + 0.12, SHOP.wallH / 2, z, wallMat);
  put(0.24, SHOP.wallH, SHOP.halfD * 2, x + SHOP.halfW - 0.12, SHOP.wallH / 2, z, wallMat);
  // a tar-and-gravel roof with a light cornice, not a cream lid seen from above
  put(SHOP.halfW * 2, 0.26, SHOP.halfD * 2, x, SHOP.wallH - 0.13, z, lam(0x4c4f55));
  for (const sz of [-1, 1]) {
    put(SHOP.halfW * 2 + 0.24, 0.2, 0.14, x, SHOP.wallH - 0.1, z + sz * SHOP.halfD, trimMat);
    put(0.14, 0.2, SHOP.halfD * 2, x - sz * SHOP.halfW, SHOP.wallH - 0.1, z, trimMat);
  }
  put(SHOP.post, SHOP.openTop, 0.3, x - px, SHOP.openTop / 2, front, wallMat);
  put(SHOP.post, SHOP.openTop, 0.3, x + px, SHOP.openTop / 2, front, wallMat);
  put(SHOP.halfW * 2, SHOP.wallH - SHOP.openTop, 0.32, x, (SHOP.openTop + SHOP.wallH) / 2, front, wallMat);
  // stone band under the header and a low threshold outside the glass
  put(SHOP.halfW * 2 - 0.2, 0.16, 0.36, x, SHOP.openTop - 0.08, front, trimMat);
  put(SHOP.halfW * 2 - 0.2, 0.08, 0.42, x, 0.04, front, trimMat);

  // ---- the inside: floor, panelling, shelves, counter, light
  put(SHOP.halfW * 2 - 0.4, 0.06, SHOP.halfD * 2 - 0.24, x, 0.04, z, floorMat);
  put(SHOP.halfW * 2 - 0.5, 2.0, 0.1, x, 1.4, back + face * 0.14, lam(0x6a5a48));
  put(SHOP.halfW * 2 - 0.5, 0.26, 0.14, x, 0.13, back + face * 0.2, trimMat);

  // ceiling strips, so the room reads through the glass from the street
  for (const lx of [-1.5, 1.3]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 0.14), STRIP_MAT);
    strip.position.set(x + lx, SHOP.wallH - 0.24, z + face * 0.05);
    group.add(strip);
  }

  // a hanging shop lamp
  const wire = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 0.03), lam(0x22262a));
  wire.position.set(x - 1.9, SHOP.wallH - 0.55, z + face * 0.5);
  group.add(wire);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.26, 10, 1, true), SHADE_MAT);
  shade.position.set(x - 1.9, SHOP.wallH - 0.95, z + face * 0.5);
  group.add(shade);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe9b0 })
  );
  bulb.position.set(x - 1.9, SHOP.wallH - 1.05, z + face * 0.5);
  group.add(bulb);

  // ---- the shop floor: every store gets the layout you would expect inside it
  const shelfZ = back + face * 0.72;
  const counterZ = z + face * 0.35;

  const shelving = (zPos, from, to, rows = 3) => {
    for (const sy of [0.62, 1.2, 1.78].slice(0, rows)) {
      put(to - from, 0.09, 0.64, (from + to) / 2, sy, zPos, shelfMat);
    }
    put(0.09, 2.1, 0.64, from, 1.1, zPos, shelfMat);
    put(0.09, 2.1, 0.64, to, 1.1, zPos, shelfMat);
  };

  const register = (cx) => {
    put(0.42, 0.3, 0.32, cx + 0.5, 1.23, counterZ, lam(0x2f3439));
    put(0.28, 0.22, 0.26, cx - 0.5, 1.19, counterZ, lam(GOODS[1]));
  };

  switch (s.kind) {
    case 'pawn': {
      // glass cases, a wall of guitars and a safe in the corner
      for (const [cx, cz] of [[x - 1.5, z + face * 1.3], [x + 1.5, z + face * 1.3]]) {
        put(2.2, 0.85, 0.7, cx, 0.43, cz, lam(0x3b2f26));
        put(2.2, 0.12, 0.7, cx, 0.92, cz, lam(0xcfe0e6));
      }
      for (let i = 0; i < 5; i += 1) {
        const gx = x - 2.4 + i * 1.05;
        put(0.16, 1.05, 0.5, gx, 1.85, back + face * 0.28, lam([0x8a4a22, 0x3a2c22, 0xb04a3a, 0x2f4a6a, 0xd9b25e][i]));
        put(0.1, 0.55, 0.1, gx, 2.5, back + face * 0.28, lam(0x2b2b2b));
      }
      put(0.9, 1.1, 0.8, x - 2.4, 0.55, back + face * 0.9, lam(0x4a5057));
      put(1.8, 0.95, 0.66, x + 1.4, 0.47, counterZ, lam(0x4b3a2a));
      put(1.9, 0.08, 0.76, x + 1.4, 0.98, counterZ, lam(0x9a8a6a));
      register(x + 1.4);
      break;
    }
    case 'hardware': {
      // pegboard wall, timber rack, buckets and a step ladder
      put(4.6, 1.7, 0.08, x - 0.4, 1.6, back + face * 0.16, lam(0xa08a6a));
      for (let i = 0; i < 14; i += 1) {
        const hx = x - 2.4 + (i % 7) * 0.66;
        const hy = 1.1 + Math.floor(i / 7) * 0.7;
        put(0.18, 0.34, 0.1, hx, hy, back + face * 0.24, lam(i % 3 ? 0x8a9099 : 0xc25a2a));
      }
      for (let i = 0; i < 3; i += 1) {
        put(3.4, 0.14, 0.34, x + 0.4, 0.35 + i * 0.2, z + face * 1.5, lam(0xa9784a));
      }
      for (const [bx, bz] of [[x - 2.6, z + face * 1.2], [x - 2.1, z + face * 1.5]]) {
        put(0.44, 0.42, 0.44, bx, 0.21, bz, lam(0x4a7fa8));
      }
      put(0.5, 2.1, 0.1, x + 2.6, 1.05, z + face * 1.6, lam(0xb0b6bd));
      put(1.7, 1.0, 0.62, x + 1.55, 0.5, counterZ, lam(0x5b4632));
      put(1.8, 0.08, 0.72, x + 1.55, 1.04, counterZ, trimMat);
      register(x + 1.55);
      break;
    }
    case 'diner': {
      // counter with stools, booths down one side, a coffee machine
      put(3.6, 1.02, 0.7, x - 0.6, 0.51, counterZ + face * 1.1, lam(0x6a3f36));
      put(3.7, 0.1, 0.8, x - 0.6, 1.07, counterZ + face * 1.1, lam(0xd9d2c2));
      for (let i = 0; i < 4; i += 1) {
        put(0.34, 0.1, 0.34, x - 2.0 + i * 0.95, 0.66, counterZ + face * 1.65, lam(0xb0342c));
        put(0.1, 0.62, 0.1, x - 2.0 + i * 0.95, 0.33, counterZ + face * 1.65, lam(0x9aa0a8));
      }
      for (const bx of [-2.4, 0.6]) {
        put(1.3, 0.1, 0.7, x + bx, 0.52, z + face * 2.0, lam(0x8a3a32));
        put(1.3, 0.6, 0.1, x + bx, 0.82, z + face * 2.25, lam(0x8a3a32));
      }
      put(0.6, 1.0, 0.5, x + 2.2, 1.6, back + face * 0.45, lam(0x9aa2aa));
      put(0.24, 0.1, 0.24, x + 2.2, 1.44, back + face * 0.72, lam(0x2b3036));
      put(0.9, 0.5, 0.06, x + 2.2, 2.7, back + face * 0.2, new THREE.MeshBasicMaterial({ color: 0xff7f8f }));
      break;
    }
    case 'flowers': {
      // tiered stands of buckets, blooms everywhere
      for (const [bx, by] of [[x - 2.4, 0.34], [x - 0.4, 0.62], [x + 1.6, 0.34]]) {
        put(1.5, by * 2, 0.6, bx, by, z + face * 1.5, lam(0x6a5a48));
        for (let i = 0; i < 4; i += 1) {
          const fx = bx - 0.55 + i * 0.36;
          put(0.18, 0.24, 0.18, fx, by * 2 + 0.16, z + face * 1.5, lam(0x9aa0a8));
          put(0.24, 0.34, 0.24, fx, by * 2 + 0.44, z + face * 1.5, lam(GOODS[paletteIndex(i + Math.round(bx), GOODS.length)]));
        }
      }
      shelving(shelfZ, x - 2.6, x + 0.4);
      for (let i = 0; i < 8; i += 1) {
        put(0.22, 0.3, 0.22, x - 2.4 + (i % 4) * 0.66, 0.85 + Math.floor(i / 4) * 0.58, shelfZ, lam(0x4f8f6a));
      }
      put(1.7, 1.0, 0.62, x + 1.55, 0.5, counterZ, lam(0x5b4632));
      put(0.5, 0.4, 0.4, x + 1.9, 1.2, counterZ, lam(0xd9534f));
      break;
    }
    case 'pizza': {
      // brick oven with a fire in the mouth, a marble counter and stools
      put(2.3, 2.1, 0.9, x - 1.9, 1.05, back + face * 0.75, lam(0x8a4a34));
      put(1.0, 0.6, 0.14, x - 1.9, 0.85, back + face * 1.2, new THREE.MeshBasicMaterial({ color: 0xff9b3d }));
      put(2.5, 0.16, 1.0, x - 1.9, 2.2, back + face * 0.75, lam(0x6a5a48));
      put(2.6, 1.02, 0.72, x + 0.6, 0.51, counterZ + face * 0.9, lam(0x7a6a58));
      put(2.7, 0.1, 0.82, x + 0.6, 1.07, counterZ + face * 0.9, lam(0xe8e4da));
      put(0.7, 0.5, 0.6, x + 1.6, 1.3, counterZ + face * 0.9, lam(0x9aa0a8));
      for (let i = 0; i < 3; i += 1) {
        put(0.32, 0.08, 0.32, x - 0.4 + i * 0.9, 0.64, counterZ + face * 1.5, lam(0x2f3439));
        put(0.07, 0.6, 0.07, x - 0.4 + i * 0.9, 0.32, counterZ + face * 1.5, lam(0x9aa0a8));
      }
      const menu = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.8), lam(0x1f2a24));
      menu.position.set(x + 0.6, 2.5, back + face * 0.2);
      menu.rotation.y = face > 0 ? 0 : Math.PI;
      group.add(menu);
      break;
    }
    case 'books': {
      // floor-to-ceiling shelves, a table of stacks and a reading chair
      for (const sz of [shelfZ, z + face * 0.9]) {
        for (const sy of [0.4, 0.95, 1.5, 2.05]) {
          put(4.6, 0.08, 0.9, x - 0.4, sy, sz, lam(0x5a4632));
        }
        put(0.1, 2.3, 0.9, x - 2.7, 1.15, sz, lam(0x5a4632));
        put(0.1, 2.3, 0.9, x + 1.9, 1.15, sz, lam(0x5a4632));
        for (let i = 0; i < 26; i += 1) {
          put(0.1, 0.34, 0.26, x - 2.55 + (i % 13) * 0.34, 0.6 + Math.floor(i / 13) * 0.55, sz, lam(GOODS[paletteIndex(i, GOODS.length)]));
        }
      }
      put(1.1, 0.1, 0.7, x - 1.2, 0.72, z + face * 2.0, lam(0x6a4a32));
      for (let i = 0; i < 3; i += 1) {
        put(0.5, 0.08, 0.34, x - 1.2, 0.8 + i * 0.09, z + face * 2.0, lam(GOODS[paletteIndex(i + 2, GOODS.length)]));
      }
      put(0.8, 0.9, 0.8, x + 1.9, 0.45, z + face * 2.1, lam(0x8a3a32));
      put(0.8, 0.7, 0.14, x + 1.9, 0.9, z + face * 2.4, lam(0x8a3a32));
      break;
    }
    default: {
      // corner store: shelving along the back, a counter to one side
      shelving(shelfZ, x - 2.6, x + 1.4);
      for (let i = 0; i < 12; i += 1) {
        const gx = x - 2.4 + (i % 6) * 0.62;
        const gy = [0.8, 1.38, 1.96][Math.floor(i / 6)];
        put(0.24 + (i % 3) * 0.08, 0.26, 0.22, gx, gy, shelfZ, lam(GOODS[paletteIndex(i, GOODS.length)]));
      }
      put(1.7, 1.0, 0.62, x + 1.55, 0.5, counterZ, lam(0x5b4632));
      put(1.8, 0.08, 0.72, x + 1.55, 1.04, counterZ, trimMat);
      register(x + 1.55);
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(0.7, 0.95),
        lam(GOODS[paletteIndex(s.id.charCodeAt(0) + 2, GOODS.length)])
      );
      poster.position.set(x + 2.2, 2.2, back + face * 0.2);
      poster.rotation.y = face > 0 ? 0 : Math.PI;
      group.add(poster);
      break;
    }
  }

  // ---- the sign: one board across the header
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 0.7),
    new THREE.MeshLambertMaterial({ map: shopSign(sign, signBg) })
  );
  board.position.set(x, (SHOP.openTop + SHOP.wallH) / 2, front + face * 0.18);
  board.rotation.y = face > 0 ? 0 : Math.PI;
  group.add(board);

  // ---- striped awning over the pavement
  const stripes = [0xd9534f, 0xf4f1e8];
  for (let i = 0; i < 11; i += 1) {
    const aw = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 1.35), lam(stripes[i % 2]));
    aw.position.set(x - 2.7 + i * 0.54, 3.02, front + face * 0.62);
    aw.rotation.x = face * -0.28;
    aw.castShadow = true;
    group.add(aw);
  }
  put(SHOP.halfW * 2 - 0.5, 0.2, 0.06, x, 2.76, front + face * 1.24, lam(0xd9534f));

  // ---- a brick chimney: four walls, an open mouth and a sooty flue below it
  const stack = CHIMNEYS.find((c) => c.shop === s.id);
  if (stack) {
    const cx = stack.x;
    const cz = stack.z;
    const half = stack.half;
    const t = stack.wall;
    const base = stack.base;
    const hgt = stack.top - stack.base;
    const wallY = base + hgt / 2;
    const top = stack.top;

    // a stone plinth where the stack leaves the roof
    put(half * 2 + 0.26, 0.24, half * 2 + 0.26, cx, base + 0.12, cz, trimMat);
    // the four walls of the stack, nothing across the top
    put(half * 2, hgt, t, cx, wallY, cz - half + t / 2, wallMat);
    put(half * 2, hgt, t, cx, wallY, cz + half - t / 2, wallMat);
    put(t, hgt, half * 2 - t * 2, cx - half + t / 2, wallY, cz, wallMat);
    put(t, hgt, half * 2 - t * 2, cx + half - t / 2, wallY, cz, wallMat);
    // soot on the inside faces so the mouth reads as a hole, not a lid
    for (const sz of [-1, 1]) {
      put(half * 2 - t * 2, hgt - 0.08, 0.03, cx, wallY, cz + sz * (half - t - 0.015), SOOT_MAT);
      put(0.03, hgt - 0.08, half * 2 - t * 2, cx + sz * (half - t - 0.015), wallY, cz, SOOT_MAT);
    }
    // a stone band and an overhanging rim course that still leaves the mouth clear
    put(half * 2 + 0.12, 0.1, half * 2 + 0.12, cx, base + 0.75, cz, trimMat);
    for (const sz of [-1, 1]) {
      put(half * 2 + 0.16, 0.15, t + 0.14, cx, top + 0.06, cz + sz * (half + 0.05), trimMat);
      put(t + 0.14, 0.15, half * 2 - 0.1, cx + sz * (half + 0.05), top + 0.06, cz, trimMat);
    }
  }

  // bake every plain painted part into one vertex-coloured mesh: a shopfront
  // drops from a dozen-plus material draws to a handful of textured parts
  mergeStaticTree(group);
  return group;
}

/* ------------------------------------------------------------------ water */

/**
 * Urban Jungle's reachable water.
 *
 * The sea under the block is a backdrop, not a basin: one invisible ground slab
 * (level.js, STATIC_BOXES) holds every body at street level, so the old `drown`
 * branch in main.js can never fire down there. Two pools are real, and they are
 * the water a launch can actually get into:
 *
 *   - the hotel's 3 m dive basin on the roof (`HOTEL.pool`)
 *   - the plaza fountain's bowl (`FOUNTAIN`)
 *
 * `inStreetWater` is the query main.js uses for the wet flag and the swim
 * support; `enterStreetWater` fires once, on the way in, for the splash. Both
 * are pure geometry: no state is kept except the last entry, so a menu screen
 * can call them as often as it likes.
 */
export const STREET_WATER = {
  pool: {
    id: 'pool',
    x: HOTEL.pool.x,
    z: HOTEL.pool.z,
    halfW: HOTEL.pool.halfW - 0.08,
    halfD: HOTEL.pool.halfD - 0.08,
    surface: HOTEL.pool.surface,
    floor: HOTEL.pool.bottom,
    radius: 0,
    label: 'CANNONBALL!',
  },
  fountain: {
    id: 'fountain',
    x: FOUNTAIN.x,
    z: FOUNTAIN.z,
    halfW: 0,
    halfD: 0,
    surface: FOUNTAIN.surface,
    floor: FOUNTAIN.floorTop,
    radius: FOUNTAIN.poolR,
    label: 'SPLASH!',
  },
};

/** Is this point inside one of the two basins, between its floor and a little
 *  above the surface? The 1 m pad above the surface is deliberate: a body
 *  floating at the top has its pelvis out of the water, and it must still read
 *  as wet, or the swim and lunge checks would switch off between bobs. */
export function inStreetWater(p) {
  if (!p) return null;
  for (const w of [STREET_WATER.pool, STREET_WATER.fountain]) {
    if (p.y > w.surface + 1.0 || p.y < w.floor - 0.5) continue;
    if (w.radius) {
      const dx = p.x - w.x;
      const dz = p.z - w.z;
      if (dx * dx + dz * dz <= (w.radius + 0.12) * (w.radius + 0.12)) return w;
      continue;
    }
    if (Math.abs(p.x - w.x) <= w.halfW + 0.12 && Math.abs(p.z - w.z) <= w.halfD + 0.12) return w;
  }
  return null;
}

// the basin the body went into last, so the splash plays on the way in and not
// on every frame it floats
let waterInside = null;
let waterSplashAt = 0;

/** The basin entered on this call, or null. One splash per entry: the splash
 *  only starts once the pelvis is at the waterline, and it cannot start again
 *  until the body has been fully out of the basin (the 1 m wet band above the
 *  surface has to be cleared first). That is what stops a body bobbing at the
 *  top from splashing every second. */
export function enterStreetWater(p, now = Date.now()) {
  const w = inStreetWater(p);
  if (!w) {
    waterInside = null;
    return null;
  }
  if (p.y > w.surface + 0.12) return null;
  if (waterInside === w.id) return null;
  if (now - waterSplashAt < 900) return null;
  waterInside = w.id;
  waterSplashAt = now;
  return w;
}
