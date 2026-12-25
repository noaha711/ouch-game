// The game's art is drawn with Canvas2D at runtime. This shim gives Node just
// enough of a DOM for those painters to run unchanged, backed by Skia
// (@napi-rs/canvas), so the same code that paints in the browser can bake PNGs
// here. Nothing in src/ is modified — the shim is installed before importing it.
import { createCanvas } from '@napi-rs/canvas';

class FakeElement {
  constructor(tag) {
    if (tag !== 'canvas') throw new Error(`dom-shim: only <canvas> is supported, got <${tag}>`);
    return createCanvas(300, 150);
  }
}

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    createElement: (tag) => new FakeElement(tag),
    body: { appendChild() {}, removeChild() {} },
    documentElement: { style: {} },
  };
}

// three.js asks for these when it prepares textures in a browser.
if (typeof globalThis.window === 'undefined') {
  globalThis.window = globalThis;
}
if (typeof globalThis.HTMLCanvasElement === 'undefined') {
  globalThis.HTMLCanvasElement = class HTMLCanvasElement {};
}
if (typeof globalThis.ImageData === 'undefined') {
  globalThis.ImageData = class ImageData {};
}

export const shimLoaded = true;
