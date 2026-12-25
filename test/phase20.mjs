// Phase 20: title reel assets, manifest and container-aware variant selection.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { REEL_SHOTS, REEL_VARIANTS, chooseReelVariant, reelAsset } from '../src/titleReel.js';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => fs.readFileSync(root + p);

// 1. Manifest mirrors the source module and points at real files.
const manifest = JSON.parse(read('public/reel/manifest.json').toString());
assert.equal(manifest.order.length, 10, 'ten shots in the reel');
assert.deepEqual(manifest.order, REEL_SHOTS.map((s) => s.id));
assert.equal(new Set(REEL_SHOTS.map((s) => s.id)).size, 10, 'unique shot ids');
for (const id of manifest.order) {
  assert.ok(manifest.shots[id], `manifest has ${id}`);
  assert.ok(REEL_SHOTS.find((s) => s.id === id), `module has ${id}`);
}
for (const variant of ['portrait', 'square', 'wide']) {
  const expected = REEL_VARIANTS[variant];
  assert.deepEqual([expected.width, expected.height], manifest.variants[variant] ? [manifest.variants[variant].width, manifest.variants[variant].height] : [expected.width, expected.height]);
  for (const shot of REEL_SHOTS) {
    const v = shot.variants[variant];
    assert.ok(v && v.src.startsWith('/reel/'), `${shot.id} ${variant} src`);
    assert.ok(v.poster.endsWith('.jpg'), `${shot.id} ${variant} poster`);
    assert.equal(v.width, expected.width);
    assert.equal(v.height, expected.height);
    assert.ok(v.bytes > 50_000 && v.bytes < 1_300_000, `${shot.id} ${variant} bytes bounded`);
    const mp4 = read('public' + v.src);
    const jpg = read('public' + v.poster);
    assert.equal(mp4.length, v.bytes, `${shot.id} ${variant} manifest bytes match disk`);
    assert.equal(mp4.subarray(4, 8).toString(), 'ftyp', `${shot.id} ${variant} is MP4`);
    assert.equal(jpg[0], 0xff);
    assert.equal(jpg[1], 0xd8, `${shot.id} ${variant} poster is JPEG`);
    assert.ok(v.crop.includes('crop=') || v.crop.includes('scale='), 'crop recorded');
    assert.ok(v.duration >= 2 && v.duration <= 3.05, `${shot.id} ${variant} 2-3 s`);
  }
}
assert.ok(reelAsset('theme-dragon', 'wide').src.endsWith('theme-dragon-wide.mp4'));
assert.equal(reelAsset('missing', 'wide'), null);

// 2. Selection follows the real container ratio, then the pixel budget.
const pick = (w, h, dpr = 1) => chooseReelVariant({ width: w, height: h }, dpr).name;
assert.equal(pick(390, 844, 3), 'portrait');
assert.equal(pick(720, 720, 1), 'square');
assert.equal(pick(1280, 720, 1), 'wide');
assert.equal(pick(844, 390, 3), 'wide');
assert.equal(pick(390, 390, 1), 'square');
// A 4:3 window gets the lighter wide crop at 1x; with a high device-pixel
// budget the square crop covers the sharper screen better.
assert.equal(pick(1024, 768, 1), 'wide');
assert.equal(pick(1024, 768, 2), 'square');
const chosen = chooseReelVariant({ width: 1024, height: 768 }, 2);
assert.equal(chosen.name, 'square');
assert.equal(chosen.neededPixels, Math.round(1024 * 768 * 4));
assert.ok(chosen.cost > 0);

// 3. Presentation uses the new assets only.
const css = read('style.css').toString();
const menu = read('src/menu.js').toString();
assert.ok(!css.includes("url('/reel/poster.jpg')"), 'old blurry fallback removed from CSS');
assert.ok(css.includes('/reel/title-poster.jpg'), 'new fallback poster present');
assert.ok(!menu.includes('/reel/poster.jpg'), 'old poster removed from markup');
for (const name of ['urban-launch-portrait.mp4', 'splash-cannon-square.mp4', 'theme-coaster-wide.mp4']) {
  assert.ok(fs.existsSync(root + 'public/reel/' + name), `${name} exists`);
}
console.log('phase20: 10 shots x 3 variants + selector checks passed');
