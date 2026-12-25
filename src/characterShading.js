// Shared surface shading and fabric atlases for every character and citizen.
//
// Every flyer and the whole crowd come from the anatomical builders, and each
// ragdoll body is merged into a small number of geometries. This module gives
// those bodies real garment surfaces without adding draw calls:
//
//   * a per-vertex surface record (`aSurf`: roughness, detail, metalness, fabric)
//   * one procedural fabric atlas per character palette (up to 2K; the hero menu
//     may request 4K only on a capable, non-mobile, hardware-rendered device)
//   * eight fabric tiles in the atlas: cotton, fleece, denim, leather, rib knit,
//     nylon, rubber and stretch lycra. Each tile carries a tileable normal map
//     with folds, twill, grain or knit ribs, plus a detail mask in alpha.
//   * shared atlases for the crowd, keyed by the quantised outfit palette, so a
//     145-strong park shares a small set of textures instead of one per person.
//
// The atlas is generated at runtime (no image downloads), uses mipmaps and the
// card's capped anisotropy, and scales down by device: 2K hero desktop, 1K hero
// phone, 512 crowd desktop, 256 crowd phone. The 4K menu upgrade is gated on a
// hardware renderer, a desktop profile, at least 8 cores and 8 GB memory.
import * as THREE from 'three';
import { gfxNoteRenderTarget } from './gfx.js';
import { textureAnisotropy } from './textures.js';

/* Roughness / micro-detail / metalness, in the order the attribute stores them.
 * Fabric is the atlas tile index (0..7), or -1 for surfaces that do not take a
 * cloth normal map (skin, hair, eyes, polished metal). */
export const SURFACES = {
  skin: { rough: 0.90, detail: 0.20, metal: 0.0, fabric: -1 },
  lip: { rough: 0.46, detail: 0.12, metal: 0.0, fabric: -1 },
  nail: { rough: 0.34, detail: 0.08, metal: 0.0, fabric: -1 },
  hair: { rough: 0.92, detail: 0.62, metal: 0.0, fabric: -1 },
  cloth: { rough: 0.95, detail: 0.9, metal: 0.0, fabric: 0 },
  cotton: { rough: 0.93, detail: 0.85, metal: 0.0, fabric: 0 },
  fleece: { rough: 0.97, detail: 1.0, metal: 0.0, fabric: 1 },
  denim: { rough: 0.90, detail: 1.0, metal: 0.0, fabric: 2 },
  leather: { rough: 0.56, detail: 0.62, metal: 0.0, fabric: 3 },
  rib: { rough: 0.96, detail: 0.95, metal: 0.0, fabric: 4 },
  nylon: { rough: 0.72, detail: 0.62, metal: 0.0, fabric: 5 },
  rubber: { rough: 0.74, detail: 0.42, metal: 0.0, fabric: 6 },
  sole: { rough: 0.82, detail: 0.5, metal: 0.0, fabric: 6 },
  lycra: { rough: 0.70, detail: 0.55, metal: 0.0, fabric: 7 },
  metal: { rough: 0.30, detail: 0.12, metal: 0.92, fabric: -1 },
  glass: { rough: 0.08, detail: 0.0, metal: 0.0, fabric: -1 },
  bone: { rough: 0.56, detail: 0.26, metal: 0.0, fabric: -1 },
  eyeWhite: { rough: 0.34, detail: 0.0, metal: 0.0, fabric: -1 },
  iris: { rough: 0.38, detail: 0.0, metal: 0.0, fabric: -1 },
  pupil: { rough: 0.26, detail: 0.0, metal: 0.0, fabric: -1 },
};

export const FABRIC = {
  cotton: 0, fleece: 1, denim: 2, leather: 3,
  rib: 4, nylon: 5, rubber: 6, lycra: 7,
};

/**
 * PS2-style output stage: the PS2 framebuffer was 16-bit colour (RGB555), and
 * games hid the banding with a 4x4 ordered dither pattern. Quantising to 5 bits
 * per channel with a Bayer threshold gives flat painted surfaces that same
 * slightly grainy, stepped shading instead of modern smooth 24-bit gradients.
 * Shared by the body material and the painted face material so both match.
 */
export const PS2_OUTPUT_FUNCS = `
float ps2B2(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
float ps2B4(vec2 a) { return ps2B2(a * 0.5) * 0.25 + ps2B2(a); }`;
export const PS2_OUTPUT_GLSL = `
{
  float ps2T = ps2B4(gl_FragCoord.xy);
  gl_FragColor.rgb = floor(clamp(gl_FragColor.rgb, 0.0, 1.0) * 31.0 + ps2T) / 31.0;
}`;

/** Attach the PS2 output pass to a textured face material. */
export function applyPs2Output(material, cacheKey = 'ps2-face') {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PS2_OUTPUT_FUNCS}`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${PS2_OUTPUT_GLSL}`);
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

export function surfaceOf(name) {
  return SURFACES[name] || SURFACES.cloth;
}

/** The four floats the attribute holds for a named surface. */
export function surfaceTuple(name) {
  const s = surfaceOf(name);
  return [s.rough, s.detail, s.metal, s.fabric];
}

/* ------------------------------------------------------------- atlas budget */

const ATLAS_DEFAULT = {
  mobile: false,
  maxTextureSize: 4096,
  cores: 8,
  memory: 8,
  software: false,
  configured: false,
};

let DEVICE = { ...ATLAS_DEFAULT };

/** Tell the atlas generator what this device can carry. Called once at boot. */
export function configureCharacterAtlas(opts = {}) {
  DEVICE = {
    mobile: !!opts.mobile,
    maxTextureSize: Math.max(256, opts.maxTextureSize || (opts.mobile ? 4096 : 8192)),
    cores: opts.cores || 8,
    memory: opts.memory || 8,
    software: !!opts.software,
    configured: true,
  };
  return { ...DEVICE };
}

export function atlasDevice() {
  return { ...DEVICE };
}

/** Read the device limits from a live renderer and apply them to the atlas. */
export function detectAtlasDevice(renderer, { mobile = false } = {}) {
  let software = false;
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    software = /swiftshader|llvmpipe|software|basic render/i.test(String(name || ''));
  } catch (err) { /* context probe is best effort */ }
  return configureCharacterAtlas({
    mobile,
    maxTextureSize: renderer.capabilities.maxTextureSize,
    cores: (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4,
    memory: (typeof navigator !== 'undefined' && navigator.deviceMemory) || 4,
    software,
  });
}

/** 4K is offered only to the hero menu, and only when the device can afford it. */
export function allows4kAtlas() {
  return !DEVICE.mobile && !DEVICE.software && DEVICE.cores >= 8 && DEVICE.memory >= 8
    && DEVICE.maxTextureSize >= 4096;
}

/**
 * Resolution for one atlas. `scope` is:
 *   crowd   shared by the NPC crowd (512 desktop, 256 phone)
 *   hero    playable hero in gameplay (up to 2K desktop, 1K phone)
 *   roster  roster preview (2K desktop, 1K phone)
 *   menu    hero menu/preview; 4K only when allows4kAtlas()
 */
export function atlasSizeFor(scope = 'hero', menuPreview = false) {
  let size;
  if (scope === 'crowd') size = DEVICE.mobile ? 256 : 512;
  else if (scope === 'menu' && menuPreview && allows4kAtlas()) size = 4096;
  else if (scope === 'hero' || scope === 'roster' || scope === 'menu') size = DEVICE.mobile ? 1024 : 2048;
  else size = DEVICE.mobile ? 512 : 1024;
  size = Math.min(size, DEVICE.maxTextureSize);
  // Node tests do not render pixels; a small atlas keeps them fast.
  if (typeof window === 'undefined') size = Math.min(size, 128);
  return Math.max(128, 2 ** Math.round(Math.log2(size)));
}

/* --------------------------------------------------------- fabric atlas gen */

const TAU = Math.PI * 2;

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

// A periodic value-noise sample: tileable on the unit square.
function pnoise(u, v, fx, fy, seed) {
  const x = u * fx;
  const y = v * fy;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const r = (a, b) => {
    const s = Math.sin((a % fx) * 127.1 + (b % fy) * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const a = r(xi, yi);
  const b = r(xi + 1, yi);
  const c = r(xi, yi + 1);
  const d = r(xi + 1, yi + 1);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

/**
 * Height field for one fabric tile. Every term is periodic on the unit square,
 * so the Sobel normal wraps cleanly inside its atlas cell.
 */
function fabricHeight(tile, u, v, seed) {
  const p = seed * TAU;
  if (tile === 0) {
    // cotton jersey: soft drape folds, gentle slub, a hint of plain weave
    const weave = Math.sin(TAU * (u * 7 + v * 7)) * 0.07 + Math.sin(TAU * (u * 7 - v * 7)) * 0.05;
    const slub = (pnoise(u, v, 4, 4, seed) - 0.5) * 0.24;
    const folds = Math.sin(TAU * (v * 2 + 0.10) + Math.sin(TAU * u + p) * 0.85) * 0.34
      + Math.sin(TAU * (v * 3 - u) + p * 0.7) * 0.14;
    return weave + slub + folds;
  }
  if (tile === 1) {
    // sweatshirt fleece: brushed loops and heavy soft folds
    const loops = (pnoise(u, v, 8, 8, seed + 1.7) - 0.5) * 0.32;
    const grain = Math.sin(TAU * (u * 6 + v * 6)) * 0.04;
    const folds = Math.sin(TAU * (v * 2 + u * 0.25) + Math.sin(TAU * u * 2 + p) * 0.9) * 0.42
      + Math.pow(Math.abs(Math.sin(TAU * (u + v * 0.5) + p)), 2.2) * 0.15;
    return loops + grain + folds;
  }
  if (tile === 2) {
    // denim: soft diagonal twill, slub and crease lines where the yarn dips
    const twill = Math.sin(TAU * (u * 9 + v * 4.5)) * 0.15 + Math.sin(TAU * (u * 9 - v * 4.5)) * 0.04;
    const slub = (pnoise(u, v, 5, 5, seed + 3.1) - 0.5) * 0.28;
    const crease = Math.pow(Math.abs(Math.sin(TAU * (v * 2.0 + u * 0.12) + p)), 4) * 0.22;
    const fold = Math.sin(TAU * (v * 2 + 0.2) + Math.sin(TAU * u + p) * 0.6) * 0.24;
    return twill + slub + crease + fold;
  }
  if (tile === 3) {
    // leather: pebbled grain over long creases from wear
    const cellA = Math.sin(TAU * u * 9 + Math.sin(TAU * v * 8 + p) * 1.4);
    const cellB = Math.sin(TAU * v * 11 + Math.sin(TAU * u * 7 + p * 0.6) * 1.2);
    const grain = (cellA * cellB) * 0.16 + (pnoise(u, v, 7, 7, seed + 2.3) - 0.5) * 0.30;
    const crease = Math.pow(Math.abs(Math.sin(TAU * (v * 2 + u * 0.35) + p)), 3) * 0.30;
    return grain + crease;
  }
  if (tile === 4) {
    // rib knit: soft vertical ribs with a slight knit loop along each column
    const ribs = Math.cos(TAU * u * 11 + Math.sin(TAU * v * 2 + p) * 0.18) * 0.42;
    const loop = Math.sin(TAU * v * 12) * 0.05;
    const fold = Math.sin(TAU * (v * 2 + 0.1) + p) * 0.10;
    return ribs + loop + fold;
  }
  if (tile === 5) {
    // technical nylon: ripstop grid and crisp shell creases
    const gu = Math.abs(Math.sin(TAU * u * 6));
    const gv = Math.abs(Math.sin(TAU * v * 6));
    const grid = (Math.pow(gu, 8) + Math.pow(gv, 8)) * 0.16;
    const fold = Math.sin(TAU * (u + v * 2) + p) * 0.22
      + Math.pow(Math.abs(Math.sin(TAU * (v * 2 - u) + p * 0.4)), 3) * 0.26;
    const grain = (pnoise(u, v, 9, 9, seed + 4.9) - 0.5) * 0.10;
    return grid + fold + grain;
  }
  if (tile === 6) {
    // rubber / sole: pebble and moulded grooves
    const pebble = Math.sin(TAU * u * 10 + Math.cos(TAU * v * 9) * 1.6) * 0.20
      + Math.sin(TAU * v * 12 + Math.cos(TAU * u * 10) * 1.4) * 0.15;
    const groove = Math.pow(Math.abs(Math.sin(TAU * v * 3)), 8) * 0.30;
    return pebble + groove;
  }
  // lycra / performance stretch: fine horizontal knit and tension folds
  const knit = Math.sin(TAU * v * 13) * 0.14 + Math.sin(TAU * u * 8) * 0.04;
  const tension = Math.sin(TAU * (v * 2 + u * 0.4) + p) * 0.30
    + Math.pow(Math.abs(Math.sin(TAU * (u + v) + p)), 3) * 0.14;
  return knit + tension;
}

function buildAtlasData(size, seed) {
  const tileSize = size / 4;
  const data = new Uint8Array(size * size * 4);
  const heights = new Float32Array(tileSize * tileSize);
  const strength = tileSize > 512 ? 1.75 : 2.35;
  for (let tile = 0; tile < 8; tile += 1) {
    const tx = tile % 4;
    const ty = Math.floor(tile / 4);
    for (let py = 0; py < tileSize; py += 1) {
      const v = (py + 0.5) / tileSize;
      for (let px = 0; px < tileSize; px += 1) {
        const u = (px + 0.5) / tileSize;
        heights[py * tileSize + px] = fabricHeight(tile, u, v, seed + tile * 0.37);
      }
    }
    const h = (x, y) => heights[((y + tileSize) % tileSize) * tileSize + ((x + tileSize) % tileSize)];
    for (let py = 0; py < tileSize; py += 1) {
      const ay = ty * tileSize + py;
      for (let px = 0; px < tileSize; px += 1) {
        const dx = (h(px + 1, py) - h(px - 1, py)) * strength;
        const dy = (h(px, py + 1) - h(px, py - 1)) * strength;
        const len = Math.hypot(dx, dy, 1) || 1;
        const nx = -dx / len;
        const ny = -dy / len;
        const nz = 1 / len;
        const detail = Math.min(1, Math.max(0, 0.5 + heights[py * tileSize + px] * 0.42));
        const i = (ay * size + tx * tileSize + px) * 4;
        data[i] = Math.round((nx * 0.5 + 0.5) * 255);
        data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        data[i + 3] = Math.round(detail * 255);
      }
    }
  }
  return data;
}

function fabricDetail(tile, u, v, seed) {
  const p = seed * TAU;
  const mixv = (a, b, t) => a + (b - a) * t;
  if (tile === 0) {
    // cotton jersey: fine knit ribs, slub yarn and soft shadow in the creases
    const rib = Math.sin(TAU * u * 42 + Math.sin(v * TAU * 5 + p) * 0.9) * 0.5 + 0.5;
    const slub = pnoise(u, v, 18, 26, seed + 1.3);
    const fold = Math.sin(TAU * (v * 4 - u * 0.6) + p) * 0.5 + 0.5;
    const d = 0.30 + rib * 0.10 + slub * 0.34 + fold * 0.26;
    return [d * 0.98, d, d * 0.95];
  }
  if (tile === 1) {
    // brushed fleece: mottled nap with darker fibre clumps
    const n1 = pnoise(u, v, 18, 18, seed + 2.1);
    const n2 = pnoise(u, v, 34, 34, seed + 4.7);
    const n3 = pnoise(u, v, 6, 8, seed + 0.9);
    const d = 0.20 + n1 * 0.32 + n2 * 0.20 + n3 * 0.26;
    return [d, d * 0.98, d * 0.95];
  }
  if (tile === 2) {
    // denim: strong diagonal twill, slub yarn and pale wear on the ridges
    const twill = Math.sin(TAU * (u * 26 + v * 13)) * 0.5 + 0.5;
    const cross = Math.sin(TAU * (u * 26 - v * 13) + 1.1) * 0.5 + 0.5;
    const slub = pnoise(u, v, 14, 22, seed + 3.3);
    const wear = pnoise(u, v, 5, 6, seed + 5.1);
    const d = 0.26 + twill * 0.20 + cross * 0.08 + slub * 0.26 + wear * 0.20;
    // denim weft reads slightly warm, warp slightly cool
    return [d * mixv(1.04, 0.92, wear), d * 0.98, d * mixv(0.92, 1.08, wear)];
  }
  if (tile === 3) {
    // leather: pebbled cells, pores and long creases with worn highlights
    const cellA = Math.sin(TAU * u * 15 + Math.sin(TAU * v * 13 + p) * 1.5);
    const cellB = Math.sin(TAU * v * 17 + Math.sin(TAU * u * 12 + p * 0.6) * 1.3);
    const grain = (cellA * cellB) * 0.5 + 0.5;
    const pore = pnoise(u, v, 30, 30, seed + 6.2);
    const crease = Math.pow(Math.abs(Math.sin(TAU * (v * 3 + u * 0.6) + p)), 6);
    const d = 0.26 + grain * 0.28 + pore * 0.22 + (1 - crease) * 0.22;
    return [d * 1.03, d * 0.97, d * 0.90];
  }
  if (tile === 4) {
    // rib knit: crisp vertical wales with a soft valley shadow
    const ribs = Math.cos(TAU * u * 20) * 0.5 + 0.5;
    const loop = Math.sin(TAU * v * 26 + Math.cos(TAU * u * 20) * 0.4) * 0.5 + 0.5;
    const d = 0.18 + Math.pow(ribs, 1.6) * 0.50 + loop * 0.16 + pnoise(u, v, 12, 12, seed + 7.7) * 0.16;
    return [d, d * 0.98, d * 0.94];
  }
  if (tile === 5) {
    // technical nylon: ripstop grid lines, sheen bands and sharp creases
    const gu = Math.pow(Math.abs(Math.sin(TAU * u * 8)), 12);
    const gv = Math.pow(Math.abs(Math.sin(TAU * v * 8)), 12);
    const grid = Math.max(gu, gv);
    const sheen = Math.sin(TAU * (u + v * 2) + p) * 0.5 + 0.5;
    const crease = Math.pow(Math.abs(Math.sin(TAU * (v * 3 - u) + p * 0.4)), 5);
    const d = 0.34 + grid * 0.28 + sheen * 0.24 + (1 - crease) * 0.14;
    return [d * 0.96, d * 0.99, d * 1.04];
  }
  if (tile === 6) {
    // rubber and sole: fine pebbles with moulded grooves
    const pebble = Math.sin(TAU * u * 20 + Math.cos(TAU * v * 18) * 1.5) * Math.sin(TAU * v * 24 + Math.cos(TAU * u * 20) * 1.2);
    const groove = Math.pow(Math.abs(Math.sin(TAU * v * 5)), 10);
    const d = 0.30 + (pebble * 0.5 + 0.5) * 0.32 + (1 - groove) * 0.24 + pnoise(u, v, 26, 26, seed + 8.1) * 0.14;
    return [d, d, d];
  }
  // performance stretch lycra: fine horizontal knit and smooth tension folds
  const knit = Math.sin(TAU * v * 46 + Math.sin(u * TAU * 6 + p) * 0.5) * 0.5 + 0.5;
  const tension = Math.sin(TAU * (v * 4 + u * 0.9) + p) * 0.5 + 0.5;
  const grain = pnoise(u, v, 20, 20, seed + 9.3);
  const d = 0.32 + knit * 0.14 + tension * 0.28 + grain * 0.26;
  return [d * 0.97, d * 0.99, d * 1.0];
}

function buildDetailData(size, seed) {
  const tileSize = size / 4;
  const data = new Uint8Array(size * size * 4);
  for (let tile = 0; tile < 8; tile += 1) {
    const tx = tile % 4;
    const ty = Math.floor(tile / 4);
    for (let py = 0; py < tileSize; py += 1) {
      const v = (py + 0.5) / tileSize;
      for (let px = 0; px < tileSize; px += 1) {
        const u = (px + 0.5) / tileSize;
        const rgb = fabricDetail(tile, u, v, seed);
        const i = ((ty * tileSize + py) * size + tx * tileSize + px) * 4;
        data[i] = Math.round(Math.min(1, Math.max(0, rgb[0])) * 255);
        data[i + 1] = Math.round(Math.min(1, Math.max(0, rgb[1])) * 255);
        data[i + 2] = Math.round(Math.min(1, Math.max(0, rgb[2])) * 255);
        data[i + 3] = 255;
      }
    }
  }
  return data;
}

let DETAIL_ATLAS = null;
/** One shared fabric albedo/detail atlas: weave, twill, grain, pores, ribs. */
export function detailAtlas() {
  if (DETAIL_ATLAS) return DETAIL_ATLAS;
  const size = typeof window === 'undefined' ? 128 : 1024;
  const texture = new THREE.DataTexture(buildDetailData(size, 2.17), size, size, THREE.RGBAFormat);
  texture.name = `fabric-detail:${size}`;
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.max(1, Math.min(8, textureAnisotropy()));
  texture.needsUpdate = true;
  DETAIL_ATLAS = texture;
  return texture;
}

const ATLAS_CACHE = new Map();
const ATLAS_LIMIT = 16;
const ATLAS_4K_LIMIT = 1;

/**
 * The fabric atlas for one character palette. `key` is a stable signature of
 * the palette and fabric choices; NPCs with the same outfit share one entry.
 * The routing seed still varies the fold direction per key, so two characters
 * do not wear the exact same creases.
 */
export function characterAtlas(opts = {}) {
  const scope = opts.scope || 'hero';
  const menuPreview = !!opts.menuPreview;
  const size = opts.size || atlasSizeFor(scope, menuPreview);
  const key = String(opts.key || 'default');
  const cacheKey = `${scope}|${key}|${size}`;
  const hit = ATLAS_CACHE.get(cacheKey);
  if (hit) {
    ATLAS_CACHE.delete(cacheKey);
    ATLAS_CACHE.set(cacheKey, hit);
    return hit;
  }
  const seed = hashString(key);
  const data = buildAtlasData(size, seed);
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.name = `fabric-atlas:${key}:${size}`;
  // normal map data: linear, no colour conversion
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.max(1, Math.min(8, textureAnisotropy()));
  texture.userData = {
    fabricAtlas: true,
    size,
    tileSize: size / 4,
    tiles: 8,
    scope,
    key,
  };
  texture.needsUpdate = true;
  ATLAS_CACHE.set(cacheKey, texture);
  const limit = size >= 4096 ? ATLAS_4K_LIMIT : ATLAS_LIMIT;
  while (ATLAS_CACHE.size > limit) {
    const oldest = ATLAS_CACHE.keys().next().value;
    if (oldest === cacheKey) break;
    const gone = ATLAS_CACHE.get(oldest);
    ATLAS_CACHE.delete(oldest);
    if (gone && gone.dispose) gone.dispose();
  }
  return texture;
}

/** Diagnostics for the studio / tests. */
export function atlasStats() {
  const entries = [];
  for (const [key, tex] of ATLAS_CACHE) entries.push({ key, size: tex.image.width, mipmaps: tex.generateMipmaps });
  return { device: { ...DEVICE }, count: ATLAS_CACHE.size, entries };
}

/* ---------------------------------------------------------------- material */

const detailTexture = null; // kept for API compatibility: the atlas replaced it
export function characterDetailTexture() {
  return characterAtlas({ key: 'detail', scope: 'crowd' });
}

const materials = new Set();
const materialCache = new Map();
let envTexture = null;
const rimColor = { value: new THREE.Color(0x9dc2e6) };

const FABRIC_GLSL = `
uniform sampler2D uFabricAtlas;
uniform sampler2D uDetailAtlas;
varying vec4 vSurf;
varying vec2 vGarmentUv;
vec2 ouchFabricUv() {
  vec2 local = fract(vGarmentUv * 1.15);
  local = clamp(local, 0.004, 0.996);
  vec2 cell = vec2(mod(vSurf.w, 4.0), floor(vSurf.w / 4.0));
  return (cell + local) * 0.25;
}
vec4 ouchFabric() {
  if (vSurf.w < 0.0) return vec4(0.5, 0.5, 1.0, 0.5);
  return texture2D(uFabricAtlas, ouchFabricUv());
}
vec4 ouchDetail() {
  if (vSurf.w < 0.0) return vec4(0.5, 0.5, 0.5, 1.0);
  return texture2D(uDetailAtlas, ouchFabricUv());
}`;

/**
 * The character material. `vertexColors` carries the painted palette and the
 * `aSurf` attribute carries roughness, detail, metalness and which fabric tile
 * the atlas should sample. Standard is used for heroes and previews (specular
 * response separates leather, nylon and rubber from matte cloth); Lambert is
 * used for the crowd, where the same normal map still rides along cheaper.
 */
export function createCharacterMaterial(opts = {}) {
  const scope = opts.scope || (opts.atlasKey ? 'hero' : 'hero');
  const atlas = opts.atlas || characterAtlas({
    key: opts.atlasKey || 'default',
    scope,
    menuPreview: !!opts.menuPreview,
  });
  const standard = opts.standard !== false;
  const mode = standard ? 'standard' : 'lambert';
  const cacheKey = `${mode}|${atlas.uuid}|${opts.vertexColors === false ? 'flat' : 'vc'}`;
  if (materialCache.has(cacheKey)) return materialCache.get(cacheKey);

  const mat = standard
    ? new THREE.MeshStandardMaterial({
      vertexColors: opts.vertexColors !== false,
      dithering: true,
      roughness: 0.85,
      metalness: 0.0,
      envMap: envTexture,
      envMapIntensity: opts.envMapIntensity ?? 0.14,
    })
    : new THREE.MeshLambertMaterial({
      vertexColors: opts.vertexColors !== false,
      dithering: true,
    });
  mat.userData.fabricAtlas = atlas;
  mat.userData.fabricMode = mode;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFabricAtlas = { value: atlas };
    shader.uniforms.uDetailAtlas = { value: detailAtlas() };
    shader.uniforms.uRimColor = rimColor;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aSurf;
varying vec4 vSurf;
varying vec2 vGarmentUv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vSurf = aSurf;
vGarmentUv = uv;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
${FABRIC_GLSL}
${PS2_OUTPUT_FUNCS}
uniform vec3 uRimColor;`)
      // the fabric atlas brightens and darkens the weave in the base colour
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec4 ouchFab = ouchFabric();
  if (vSurf.w >= 0.0) {
    // woven / grained albedo pattern plus the normal map's crease mask
    vec3 ouchThread = ouchDetail().rgb;
    diffuseColor.rgb *= (0.84 + ouchThread * 0.32) * mix(0.90, 1.08, ouchFab.a);
  } else {
    // skin, hair and other non-fabric surfaces get a faint organic mottle
    float ouchMott = sin(vGarmentUv.x * 53.0 + vGarmentUv.y * 37.0)
      * sin(vGarmentUv.x * 21.0 - vGarmentUv.y * 67.0);
          diffuseColor.rgb *= 1.0 + ouchMott * 0.030 * clamp(vSurf.y * 1.6, 0.0, 1.0);
    if (vSurf.y > 0.5) {
      // hair: broad painted locks rather than fine modern strands, so the
      // shading reads as hand-painted PS2 hair instead of corduroy noise
      float ouchWobble = sin(vGarmentUv.y * 9.0 + vGarmentUv.x * 5.0) * 0.8;
      float ouchStrand = sin(vGarmentUv.x * 110.0 + ouchWobble) * 0.5 + 0.5;
      float ouchFine = sin(vGarmentUv.x * 260.0 + vGarmentUv.y * 5.0 + ouchWobble * 0.6) * 0.5 + 0.5;
      float ouchHair = mix(ouchStrand, ouchFine, 0.30);
      diffuseColor.rgb *= mix(0.95, 1.04, ouchHair);
    }
  }
}`)
      // folds and weave in the normal, with a proper derivative tangent frame
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  if (vSurf.w >= 0.0) {
    vec4 ouchFab = ouchFabric();
    vec3 fn = normalize(ouchFab.xyz * 2.0 - 1.0);
    vec2 ouchUv = vGarmentUv * 1.15;
    vec3 N = normalize(normal);
    vec3 dpdx = dFdx(vViewPosition);
    vec3 dpdy = dFdy(vViewPosition);
    vec2 duvdx = dFdx(ouchUv);
    vec2 duvdy = dFdy(ouchUv);
    // cotangent frame from screen-space derivatives (no per-vertex tangents)
    vec3 dp2perp = cross(dpdy, N);
    vec3 dp1perp = cross(N, dpdx);
    vec3 T = dp2perp * duvdx.x + dp1perp * duvdy.x;
    vec3 B = dp2perp * duvdx.y + dp1perp * duvdy.y;
    float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
    vec3 ouchN = normalize((T * fn.x + B * fn.y) * invmax + N * fn.z);
    if (dot(T, T) + dot(B, B) > 1e-12) {
      normal = normalize(mix(N, ouchN, clamp(vSurf.y, 0.0, 1.0) * 0.85));
    }
  }
}`);

    if (standard) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(vSurf.x, 0.62, 1.0);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = clamp(vSurf.z, 0.0, 1.0);`);
    }

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 ouchV = normalize(vViewPosition);
  float fres = pow(1.0 - clamp(dot(normalize(normal), ouchV), 0.0, 1.0), 3.0);
  float sheen = clamp(1.0 - vSurf.x, 0.0, 1.0) * 0.16;
  reflectedLight.indirectDiffuse += uRimColor * (fres * (0.035 + sheen * 0.35) + 0.002);
}`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${PS2_OUTPUT_GLSL}`);
  };
  mat.customProgramCacheKey = () => `ouch-character-fabric-${mode}-2-ps2`;

  materials.add(mat);
  materialCache.set(cacheKey, mat);
  return mat;
}

/** Convenience: a hero/flyer material bound to this character's atlas key. */
export function characterMaterialFor(key, opts = {}) {
  return createCharacterMaterial({
    atlasKey: key,
    scope: opts.scope || 'hero',
    menuPreview: !!opts.menuPreview,
    standard: opts.standard !== false,
  });
}

/** A shared crowd material for the quantised NPC outfit atlas. */
export function crowdMaterialFor(key, opts = {}) {
  return createCharacterMaterial({
    atlasKey: key,
    scope: 'crowd',
    menuPreview: false,
    standard: false,
    ...opts,
  });
}

/** Write the surface attribute for a whole geometry from one surface name. */
export function writeSurface(geometry, name, fabricOverride = undefined) {
  const [rough, detail, metal, fabric] = surfaceTuple(name);
  const tile = fabricOverride === undefined ? fabric : fabricOverride;
  const count = geometry.attributes.position.count;
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    data[i * 4] = rough;
    data[i * 4 + 1] = detail;
    data[i * 4 + 2] = metal;
    data[i * 4 + 3] = tile;
  }
  geometry.setAttribute('aSurf', new THREE.BufferAttribute(data, 4));
}

/**
 * Bake the sky the characters reflect. A gradient dome, a warm sun and one cool
 * bounce card: enough for skin to catch a highlight and leather to read as
 * leather. One PMREM, generated once, shared by every character material.
 */
export function initCharacterEnvironment(renderer) {
  if (envTexture || !renderer) return envTexture;
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(30, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(0x7ea9cf) },
        horizon: { value: new THREE.Color(0xd9dfe1) },
        ground: { value: new THREE.Color(0x3c403a) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP;
uniform vec3 top; uniform vec3 horizon; uniform vec3 ground;
void main() {
  float h = normalize(vP).y;
  vec3 c = h > 0.0 ? mix(horizon, top, pow(h, 0.55)) : mix(horizon, ground, pow(-h, 0.45));
  gl_FragColor = vec4(c, 1.0);
}`,
    })
  );
  scene.add(sky);

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(1.8, 18, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
  );
  sun.position.set(-9, 11, 11);
  scene.add(sun);

  const bounce = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 9),
    new THREE.MeshBasicMaterial({ color: 0x77848c, side: THREE.DoubleSide })
  );
  bounce.position.set(10, 1.5, -10);
  bounce.lookAt(0, 0, 0);
  scene.add(bounce);

  let pmrem = null;
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromScene(scene, 0.03, 0.1, 80);
    envTexture = target.texture;
    gfxNoteRenderTarget('character-environment', target, 'sky');
    for (const mat of materials) {
      if (!mat.isMeshStandardMaterial) continue;
      mat.envMap = envTexture;
      mat.needsUpdate = true;
    }
  } catch (err) {
    // a context that cannot build the PMREM (or a headless test) keeps the
    // materials unlit-environment rather than crashing the whole game
    envTexture = null;
  } finally {
    if (pmrem) pmrem.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
    sun.geometry.dispose();
    sun.material.dispose();
    bounce.geometry.dispose();
    bounce.material.dispose();
  }

  return envTexture;
}

export function characterEnvironment() {
  return envTexture;
}
