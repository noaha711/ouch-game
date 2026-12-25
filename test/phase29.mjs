// Phase 29 — Choose a Level shows the new in-engine map photos and one clean
// action per state: one name, one short hook, one access badge and one CTA.
// The photos are real 900x1200 captures of the current maps, fetched under a
// new asset version so a browser cannot keep showing the old build's posters.
import { readFileSync, existsSync } from 'node:fs';
import crypto from 'node:crypto';
import { LEVELS, levelPickerState } from '../src/menu.js';
import { LEVEL_PRODUCTS, TEST_LEVEL_ACCESS } from '../src/shop.js';

let failures = 0;
const ok = (cond, msg) => {
  if (!cond) {
    failures += 1;
    console.log('  FAIL:', msg);
  } else {
    console.log('  ok:', msg);
  }
};
const eq = (a, b, msg) => ok(a === b, `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const menu = read('src/menu.js');
const shop = read('src/shop.js');
const css = read('style.css');
const section = (src, a, b) => {
  const i = src.indexOf(a);
  if (i < 0) return '';
  const j = src.indexOf(b, i + 1);
  return src.slice(i, j < 0 ? src.length : j);
};

function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    i += 2;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const len = buf.readUInt16BE(i);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 3), width: buf.readUInt16BE(i + 5) };
    }
    i += len;
  }
  return null;
}

/* --------------------------------------------------------- the three posters */

{
  const ids = ['downtown', 'waterpark', 'themepark'];
  eq(LEVELS.map((l) => l.id).join(','), ids.join(','), 'the existing level ids and order are unchanged');
  eq(LEVEL_PRODUCTS.map((p) => p.id).join(','), ids.join(','), 'the store keeps the same three level ids');

  let lastHash = '';
  for (const id of ids) {
    const path = `public/levels/${id}.jpg`;
    ok(existsSync(new URL(`../${path}`, import.meta.url)), `${id}: the new poster exists at ${path}`);
    const buf = readFileSync(new URL(`../${path}`, import.meta.url));
    const size = jpegSize(buf);
    ok(size && size.width === 900 && size.height === 1200, `${id}: the poster is a 3:4 900x1200 JPEG (${size ? `${size.width}x${size.height}` : 'not JPEG'})`);
    ok(buf.length > 100000, `${id}: the poster has real capture detail (${buf.length} bytes)`);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    ok(hash !== lastHash, `${id}: the poster is a distinct image`);
    lastHash = hash;
  }

  const productPhoto = Object.fromEntries(LEVEL_PRODUCTS.map((p) => [p.id, p.photo]));
  const pickerPhoto = Object.fromEntries(LEVELS.map((l) => [l.id, l.photo]));
  for (const id of ids) {
    eq(productPhoto[id], `./levels/${id}.jpg?v=6`, `${id}: the store points at the new asset version`);
    eq(pickerPhoto[id], `./levels/${id}.jpg?v=6`, `${id}: the picker uses the same versioned photo as the store`);
  }
  ok(!/levels\/[a-z]+\.jpg\?v=5/.test(menu + shop), 'no asset reference still asks for the previous v=5 poster');
  ok(!/['"]\.\/levels\/(downtown|waterpark|themepark)\.jpg['"]/.test(menu + shop), 'no unversioned level poster can stay cached under an old URL');
  ok(!LEVELS.every((l) => l.id !== 'downtown') && LEVEL_PRODUCTS.every((p) => !p.free || p.id === 'downtown'), 'Urban Jungle is still the one free level and nothing else became free');
  ok(TEST_LEVEL_ACCESS.includes('waterpark') && TEST_LEVEL_ACCESS.includes('themepark'), 'developer test access is reused, not replaced');
  eq(LEVEL_PRODUCTS.filter((p) => !p.free).map((p) => p.price).join(','), '80000,80000', 'the real prices still come from the price configuration');
}

/* ----------------------------------------------------------- copy and counts */

{
  const blurbs = LEVELS.map((l) => l.blurb).join(' ');
  const pitches = LEVEL_PRODUCTS.map((p) => p.pitch).join(' ');
  ok(!/sixteen|eight slides|two coasters|three levels|nine levels/i.test(`${blurbs} ${pitches}`), 'no hook or pitch repeats an outdated attraction count');
  ok(LEVELS.every((l) => l.blurb && l.blurb.length <= 72), 'every level has one short hook that fits the card');
  ok(/elevated train/i.test(LEVELS.find((l) => l.id === 'downtown').blurb), 'Urban Jungle hook names the train');
  ok(/slide|lazy river|wave pool/i.test(LEVELS.find((l) => l.id === 'waterpark').blurb), 'Splash World hook names the water attractions');
  ok(/moonlit castle|coaster/i.test(LEVELS.find((l) => l.id === 'themepark').blurb), 'Theme Park hook names the moonlit castle and coaster');
}

/* ------------------------------------------- access state, one badge, one CTA */

{
  const level = (id) => LEVELS.find((l) => l.id === id);
  const free = { owns: (id) => id === 'downtown', testAccess: () => false, canPlay: (id) => id === 'downtown' };
  const test = { owns: (id) => id === 'downtown', testAccess: (id) => id === 'waterpark' || id === 'themepark', canPlay: () => true };
  const owned = { owns: () => true, testAccess: () => true, canPlay: () => true };
  const locked = { owns: (id) => id === 'downtown', testAccess: () => false, canPlay: (id) => id === 'downtown' };

  const f = levelPickerState(level('downtown'), free);
  eq(f.state, 'free', 'free level: access state is free');
  eq(f.badge, 'FREE · INCLUDED', 'free level: one included badge');
  eq(f.cta, 'PLAY', 'free level: the CTA is Play');

  for (const id of ['waterpark', 'themepark']) {
    const t = levelPickerState(level(id), test);
    eq(t.state, 'test', `${id}: a test entitlement is reported as test access, not owned`);
    eq(t.badge, 'TEST ACCESS · FREE TO ENTER', `${id}: the badge says test access, not a price or purchase`);
    ok(!/price|unlock|owned|bucks|80,000/i.test(`${t.badge} ${t.cta}`), `${id}: a test entitlement never looks like a purchase`);
    eq(t.cta, 'PLAY', `${id}: test access gets the Play action`);
    ok(t.canPlay && !t.locked && !t.owned, `${id}: test access can enter without becoming owned`);

    const l = levelPickerState(level(id), locked);
    eq(l.state, 'locked', `${id}: an unlocked-by-nothing save is locked`);
    eq(l.badge, 'LOCKED', `${id}: a locked card has one locked badge`);
    eq(l.cta, 'UNLOCK · 80,000', `${id}: the only price is on the single Unlock action`);
    ok(!l.canPlay && l.locked && !l.test, `${id}: a locked save cannot enter`);

    const o = levelPickerState(level(id), owned);
    eq(o.state, 'owned', `${id}: a real purchase reports owned`);
    eq(o.badge, 'OWNED', `${id}: an owned level has one owned badge, even with test access on`);
    eq(o.cta, 'PLAY', `${id}: an owned level gets the Play action`);
    ok(o.canPlay && !o.locked && !o.test, `${id}: ownership wins over test access and needs no test label`);
  }

  const soon = levelPickerState({ ...level('waterpark'), comingSoon: true }, test);
  eq(soon.badge, 'COMING SOON', 'an unbuilt level still says coming soon');
  eq(soon.cta, 'COMING SOON', 'an unbuilt level has no playable action');
  ok(!soon.canPlay && !soon.locked, 'an unbuilt level is disabled, not sold');
}

/* --------------------------------------------- picker markup, layout and image states */

{
  const levelsMarkup = section(menu, '<section class="screen levels"', '<section class="screen loading"');
  ok(levelsMarkup.length > 0, 'the levels screen markup exists');
  ok(!levelsMarkup.includes('id="level-count"'), 'the old duplicate counter is gone from the header');
  ok((levelsMarkup.match(/data-play/g) || []).length === 1, 'there is exactly one primary action button');
  ok(levelsMarkup.includes('data-level-step="-1"') && levelsMarkup.includes('data-level-step="1"'), 'both previous and next arrows are present');
  ok(levelsMarkup.includes('aria-label="Previous level"') && levelsMarkup.includes('aria-label="Next level"'), 'both arrows have clear labels');
  ok(levelsMarkup.includes('id="level-dots"') && levelsMarkup.includes('role="status"'), 'one restrained position indicator remains');
  ok(!/id="level-cta-sub">[^<]+</.test(levelsMarkup), 'the CTA no longer repeats the level name under the action');

  const cardFn = section(menu, 'function levelCard(l, i) {', 'function setLevel(i) {');
  ok(cardFn.length > 0, 'levelCard is present');
  eq((cardFn.match(/class="level-name"/g) || []).length, 1, 'each card prints one level name');
  eq((cardFn.match(/view\.badge/g) || []).length, 1, 'each card prints one access badge');
  ok(!/level-cost|level-test|level-lock|level-tag|level-soon/.test(cardFn), 'no old duplicate badge or tag markup is emitted');
  ok(cardFn.includes('style="--focus:') && cardFn.includes('--focus-wide:') && cardFn.includes('--focus-short:'), 'each card carries intentional focal points for the crop shapes');
  ok(cardFn.includes('width="900" height="1200"'), 'the photo declares its real 3:4 size');

  const setFn = section(menu, 'function setLevel(i) {', 'function paintLevels() {');
  ok(setFn.includes('play.dataset.levelId = level.id'), 'the CTA is stamped with the displayed level id');
  ok(setFn.includes("sub.textContent = ''"), 'the CTA sub-label is cleared so no name is repeated');
  ok(/locked \? `Unlock \$\{level\.name\}/.test(setFn), 'the Unlock label names the displayed level for assistive tech');
  ok(!/sub\.textContent = soon/.test(setFn), 'a test/free/owned CTA never prints a price under the action');

  const paintFn = section(menu, 'function paintLevels() {', 'function bindLevelSwipe() {');
  ok(paintFn.includes("addEventListener('load', settle") && paintFn.includes("addEventListener('error', settle"), 'slow and failed images are handled explicitly');
  ok(paintFn.includes('is-photo-ready') && paintFn.includes('is-photo-missing'), 'the card tracks ready and missing poster states');

  const beginFn = section(menu, 'function beginLoading() {', 'function finishLoading() {');
  const loadFn = section(menu, 'function paintLoading(level) {', 'function beginLoading() {');
  const clickFn = section(menu, "if (e.target.closest('[data-play]')) {", '// the example card closes on Escape');
  ok(clickFn.includes('const level = LEVELS[levelState.index] || LEVELS[0]'), 'the Play/Unlock tap resolves the level selected at tap time');
  ok(clickFn.includes('beginLoading()') && beginFn.includes('const level = LEVELS[levelState.index] || LEVELS[0]'), 'the loading card reads the same current picker index');
  ok(loadFn.includes('level.photo') && loadFn.includes('level.name'), 'the opening shot uses the displayed level photo and name');
  ok(/index === levelState\.index/.test(paintFn) || /idx === levelState\.index/.test(setFn), 'the active card follows the same picker index as the CTA');
  ok(!/currentSrc|naturalWidth/.test(clickFn), 'the CTA never guesses a level from image load state');

  const cssStage = section(css, '.level-stage {', '.level-track {');
  const cssPhoto = section(css, '.level-photo {', '.level-card.is-photo-ready .level-photo');
  const cssShade = section(css, '.level-shade {', '.level-top {');
  ok(cssStage.includes('flex: 1 1 auto'), 'the selected photo gets the flexible, largest part of the screen');
  ok(cssPhoto.includes('object-fit: cover') && cssPhoto.includes('object-position: var(--focus'), 'photos crop with object-fit and an intentional focal point, never stretch');
  ok(cssPhoto.includes('opacity: 0') && css.includes('.level-card.is-photo-ready .level-photo { opacity: 1; }'), 'a slow photo fades in over the accent backdrop');
  ok(css.includes('.level-card.is-photo-missing .level-photo { display: none; }'), 'a failed photo is hidden instead of showing a broken image');
  ok(css.includes('.level-card::before') && css.includes('radial-gradient(88% 72% at 50% 34%, var(--accent)'), 'missing or loading posters keep the level colour and layout');
  ok(cssShade.includes('linear-gradient(180deg') && cssShade.includes('#05070afb'), 'the poster keeps a deep, readable gradient behind text');
  ok(css.includes('.level-photo { object-position: var(--focus-wide') && css.includes('object-position: var(--focus-short'), 'wide and short crops use their own focal points');
  ok(css.includes('.level-cta-sub:empty { display: none; }'), 'the empty CTA sub-label takes no space');
  ok(css.includes('.level-access.is-test') && css.includes('border-style: dashed'), 'test access has its own dashed badge, separate from a purchase');
  ok(!/object-fit:\s*fill/.test(css), 'no level photo is allowed to stretch');
}

console.log('phase29: picker photos, copy, access states and layout checks complete');
if (failures) {
  console.log(`FAILED: ${failures} phase 29 check(s)`);
  process.exit(1);
}
console.log('OK: Choose a Level shows the new 900x1200 posters with one badge, one name and one state-linked action');
