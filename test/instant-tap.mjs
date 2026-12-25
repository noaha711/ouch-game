// Regression guard for the single-tap button fix.
//
// Every control must answer the FIRST tap or click, on iOS, Android and
// desktop. src/instantTap.js turns a clean press-and-release on a control into
// its click at once and swallows the browser's duplicate click for that same
// press. The menu tap guard must never drop that click (or a click whose
// pressed child was repainted). The level arrows must use that one click path
// instead of answering only a raw pointerdown.
import { readFileSync, existsSync } from 'node:fs';

let checks = 0;
let failures = 0;
const ok = (cond, msg) => {
  checks += 1;
  if (cond) console.log(`  ok: ${msg}`);
  else {
    failures += 1;
    console.log(`  FAIL: ${msg}`);
  }
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const section = (src, start, end) => {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? src.slice(a) : src.slice(a, b);
};

ok(existsSync(new URL('../src/instantTap.js', import.meta.url)), 'the instant tap layer exists');
const tap = read('src/instantTap.js');
const main = read('src/main.js');
const menu = read('src/menu.js');
const css = read('style.css');

/* ------------------------------------------------------------ installation */

ok(/import \{ installInstantTap \} from '\.\/instantTap\.js';/.test(main), 'main.js imports the instant tap layer');
const initInput = section(main, 'function initInput() {', '/** UI feedback for menus, HUD buttons and cards. */');
ok(/installInstantTap\(\);/.test(initInput), 'input setup installs the instant tap layer');
ok(/document\.addEventListener\('pointerdown', onDown, true\)/.test(tap), 'presses are recorded from the capture phase');
ok(/window\.addEventListener\('pointerup', onUp\)/.test(tap), 'releases are read after inner pointerup handlers');
ok(/document\.addEventListener\('click', onClickCapture, true\)/.test(tap), 'the duplicate browser click is caught before app guards');
ok(/document\.addEventListener\('touchstart', \(\) => \{\}, \{ passive: true \}\)/.test(tap), 'a passive touchstart enables :active feedback on iOS');
ok(/installInstantTap\(\)[\s\S]*?if \(typeof document === 'undefined' \|\| typeof window === 'undefined' \|\| installed\) return false;/.test(tap), 'the layer installs once per document');

/* ----------------------------------------------------- tap versus gesture */

ok(/travel > TAP_SLOP/.test(tap), 'a finger that travels past the slop is a drag, not a tap');
ok(/upControl && upControl !== control/.test(tap), 'a drag that ends on another control never activates the first');
ok(/press\.multi/.test(tap), 'multi-touch gestures never activate a control');
ok(/e\.pointerType === 'mouse' && e\.button !== 0/.test(tap), 'secondary mouse buttons never activate a control');
ok(/control\.disabled/.test(tap) && /aria-disabled/.test(tap) && /\[inert\]/.test(tap), 'disabled, aria-disabled and inert controls stay inactive');
ok(/TAP_EDGE_PAD/.test(tap), 'a release just outside a slightly shrunk control still counts');
ok(/rect\.left - TAP_EDGE_PAD/.test(tap), 'the pressed control must still sit under the release point');

/* --------------------------------------------------- one tap is one action */

ok(/pendingNative\.push\(\{ control, until: now \+ TAP_CLICK_WINDOW_MS \}\)/.test(tap), 'the browser click for an answered press is queued for removal');
ok(/if \(dispatching\) return;/.test(tap), 'the layer never swallows its own dispatched click');
ok(/if \(!\(e\.detail > 0\)\) return;/.test(tap), 'keyboard and script clicks (detail 0) are left alone');
ok(/pendingNative\.shift\(\);[\s\S]*?e\.preventDefault\(\);[\s\S]*?e\.stopPropagation\(\);[\s\S]*?stopImmediatePropagation/.test(tap), 'the duplicate browser click is swallowed before any app handler');
ok(/detail: 1/.test(tap), 'the dispatched click is a real-detail click like a pointer click');
ok(/'__ouchInstantTap'/.test(tap), 'the dispatched click carries the instant-tap marker');
ok(/new Ctor\('click'/.test(tap) && /PointerEvent/.test(tap), 'the click keeps the pointer type and coordinates');
ok(!/isTrusted/.test(tap), 'the layer never checks or fakes isTrusted');

/* ------------------------------------------------------- control coverage */

const controls = ['button', '[role="button"]', '[data-go]', '[data-play]', '[data-pause]', '[data-back]', '[data-store]', '[data-bucks]', '[data-buy]', '[data-chal]', '[data-chal-tab]', '[data-shop-kind]', '[data-shop-tab]', '[data-shop-filter]', '[data-shop-buy]', '[data-roster]', '[data-demo]', '[data-rp]', '[data-level-step]', '[data-gal-filter]', '[data-gal-preview]', '[data-gal-action]', '#store-sheet', '#shop-sheet', '#shop-flyer', '#roster-sheet', '#roster-info-sheet', '#launch-sheet', '#daily-prize'];
for (const sel of controls) ok(tap.includes(sel), `controls include ${sel}`);

/* --------------------------------------------------------- menu tap guard */

const guard = section(menu, 'let tapOrigin = null;', "const demoBtn = e.target.closest('[data-demo]');");
ok(/import \{ TAP_CONTROL_SELECTOR \} from '\.\/instantTap\.js';/.test(menu), 'the menu guard shares the control list');
ok(/const sameControl = !!\(startCtl && endCtl/.test(guard), 'a press and click inside one control count as the same tap');
ok(/if \(!sameControl && e\.__ouchInstantTap !== true\) \{/.test(guard), 'the guard never drops the instant-tap click');
ok(/if \(!sameControl && e\.__ouchInstantTap !== true\) \{[\s\S]*?e\.preventDefault\(\);[\s\S]*?e\.stopPropagation\(\);[\s\S]*?return;/.test(guard), 'a drag between two controls is still swallowed');
ok(/const onStart = !!\(start && end && start\.nodeType === 1 && end\.nodeType === 1/.test(guard), 'the node-level same-tap check is kept');

/* ---------------------------------------------------------- level arrows */

const swipe = section(menu, 'function bindLevelSwipe() {', '/* ---------------------------------------------------------------- store */');
ok(!/\[data-level-step\]/.test(swipe.split("stage.addEventListener('click'")[0]), 'level arrows no longer answer only a raw pointerdown');
ok(/if \(e\.target\.closest && e\.target\.closest\('button'\)\) return;/.test(swipe), 'a press on an arrow never starts a swipe drag');
const delegated = section(menu, "root.addEventListener('click', (e) => {", '// the example card closes on Escape');
ok(/const levelStep = e\.target\.closest\('\[data-level-step\]'\);/.test(delegated), 'level arrows are handled on click');
ok(/stepLevel\(Number\(levelStep\.dataset\.levelStep\) \|\| 0\);/.test(delegated), 'an arrow steps the picker once');
ok(/function stepLevel\(dir\) \{/.test(menu), 'the picker step is one shared function');
ok(!/const step = \(dir\) =>/.test(swipe), 'the old pointerdown-only arrow step is gone');

/* --------------------------------------------------------- CSS touch rules */

const tapCss = css.slice(css.indexOf('instant tap feedback'));
ok(tapCss.includes('touch-action: manipulation;'), 'controls drop the double-tap zoom wait');
ok(/button,\s*\[role="button"\],\s*a\[href\],/.test(tapCss), 'buttons and links get the touch rule');
ok(tapCss.includes('.shop-card,') && tapCss.includes('#daily-prize') && tapCss.includes('[data-rp],'), 'non-button controls and sheet backdrops get it too');
ok(/\.rp-sheet,\s*\.rp-xsheet \{\s*cursor: pointer;/.test(tapCss), 'non-button backdrops read as clickable on iOS');

console.log(`\nInstant tap: ${checks - failures}/${checks} checks passed`);
if (failures) {
  console.log(`FAILED: ${failures} instant tap check(s)`);
  process.exit(1);
}
