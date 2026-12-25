// Regression guard for the main-menu first-tap issue.
//
// The old menu tap guard remembered where a press began and then threw the
// click away when the pointer had moved more than 12 px before release. A
// normal thumb roll on a big title button was enough, so the first tap on a
// main-menu button could do nothing and the button needed a second press. The
// click guard now swallows a click only when the press began on a different
// control, and the managed "click-through" window after a dialog closes is tied
// to that press instead of a fixed clock, so the next fresh tap always works.
//
// This test locks those rules in the shipped source. It also checks that the
// title buttons are real buttons wired to existing screens and that the fading
// studio card cannot sit over the title and eat the first tap. The live
// browser evidence for the same paths is in docs/stress-regression-phase19.md.
import { readFileSync } from 'node:fs';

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

const menu = read('src/menu.js');
const main = read('src/main.js');
const css = read('style.css');

/* ---------------------------------------------------------- the tap guard */

const guard = section(menu, 'let tapOrigin = null;', "const demoBtn = e.target.closest('[data-demo]');");
ok(guard.length > 0, 'menu tap guard block is present');

ok(/root\.addEventListener\('pointerdown',[\s\S]*?lastPressAt = performance\.now\(\);/.test(guard),
  'pointerdown stamps every press before the mouse-button filter');
ok(/tapOrigin = \{ x: e\.clientX, y: e\.clientY, target: e\.target, at: lastPressAt \};/.test(guard),
  'pointerdown remembers the pressed control and its time');
ok(/root\.addEventListener\('pointercancel', \(\) => \{ tapOrigin = null; \}, true\);/.test(guard),
  'a cancelled press clears the remembered press');
ok(!/root\.addEventListener\('pointerup'/.test(guard),
  'pointerup no longer clears the press before the click arrives');
ok(!/setTimeout\(\(\) => \{ tapOrigin = null; \}, 0\)/.test(menu),
  'the old next-tick clear that dropped the first tap is gone');
ok(!/Math\.hypot\(e\.clientX/.test(menu) && !/moved > 12/.test(menu),
  'the old 12 px travel limit that dropped rolled taps is gone');

ok(/if \(tapOrigin\) \{[\s\S]*?const press = tapOrigin;[\s\S]*?tapOrigin = null;/.test(guard),
  'the click guard consumes the remembered press');
ok(/const onStart = !!\(start && end && start\.nodeType === 1 && end\.nodeType === 1[\s\S]*?\(start === end \|\| start\.contains\(end\) \|\| end\.contains\(start\)\)\);/.test(guard),
  'a click counts as the same tap when it lands on the pressed control or inside/around it');
ok(/if \(!onStart\) \{[\s\S]*?e\.preventDefault\(\);[\s\S]*?e\.stopPropagation\(\);[\s\S]*?return;/.test(guard),
  'only a click that left the pressed control is swallowed');
ok(/if \(e\.detail > 0 && performance\.now\(\) - press\.at < 1500\) \{/.test(guard),
  'only a real pointer click shortly after the press is checked; keyboard activation is untouched');
ok(!/if \(moved > 12\)/.test(guard),
  'a finger that rolls inside one button is never rejected');
ok(/pointerType === 'mouse' && e\.button !== 0/.test(guard),
  'secondary mouse buttons do not start a tap record');

/* ------------------------------------- dialog close must not eat the next tap */

const modalGuard = section(menu, 'const MODAL_GUARD_SPAN = 600;', 'function recordPurchase(');
ok(modalGuard.length > 0, 'dialog click-through guard helpers are present');
ok(/if \(!modalGuardPressAt \|\| !lastPressAt \|\| lastPressAt > modalGuardPressAt\) return 0;/.test(modalGuard),
  'a fresh press after a dialog closed gets a zero guard, so it is never swallowed');
ok(!/modalGuardUntil/.test(menu),
  'the old fixed clock window that could swallow the next fresh tap is gone');
ok(/const clickThrough = e\.detail > 0 && modalGuardLeft\(\) > 0;/.test(guard),
  'the capture guard blocks only a click-through from the closing press');
ok(/if \(blockedByModal \|\| clickThrough\) \{/.test(guard),
  'clicks outside an open dialog are still blocked');

/* ----------------------------------------- main-menu buttons and screens */

const markup = section(menu, 'const MARKUP = `', 'export const LEVELS');
ok(markup.length > 0, 'menu markup is present');
const title = section(markup, '<section class="screen title"', '<!-- Choose Your Flyer');
ok(title.length > 0, 'title screen markup is present');

const titleButtons = [...title.matchAll(/<button\b([^>]*)>/g)].map((m) => m[1]);
ok(titleButtons.length >= 12, `the title screen has its main buttons (${titleButtons.length} found)`);
ok(titleButtons.every((attrs) => /\btype="button"/.test(attrs)),
  'every title button is type="button", so no tap submits or reloads the page');
const former = ['.play-card', '.mode-challenges', '.mode-quests', '.mode-launch', '.mode-gallery', '.mode-store'];
for (const cls of former) {
  const m = title.match(new RegExp(`<button[^>]*class="[^"]*${cls.replace('.', '')}[^"]*"[^>]*>`));
  ok(!!m && /data-go="[a-z-]+"/.test(m[0]),
    `the title button ${cls} is a type="button" door with data-go`);
}
const goTargets = [...title.matchAll(/data-go="([a-z-]+)"/g)].map((m) => m[1]);
ok(goTargets.length >= 8, `the title has at least eight door buttons (${goTargets.length} found)`);
for (const name of new Set(goTargets)) {
  ok(markup.includes(`data-screen="${name}"`), `title button data-go="${name}" opens a real screen`);
}
ok(/data-go="characters"[\s\S]*?class="play-card|class="play-card"[^>]*data-go="characters"/.test(title),
  'PLAY on the title opens the flyer picker');

/* -------------------------------- the first gesture reaches sound, no glass */

ok(/document\.addEventListener\('pointerdown', onUiTap, true\);/.test(main),
  'button sound listens on pointerdown in the capture phase, so the first press is heard');
ok(/window\.addEventListener\('pointerdown', onPointerDown, \{ passive: false \}\);/.test(main),
  'gameplay input listens on pointerdown');
ok(!/onUiGlass|glassPress|uiGlass/.test(main)
  && /if \(game\.state === 'menu' \|\| paused \|\| btn\.matches\('\[data-pause\]'\)\) \{\s*return audio\.ui\('tap'\);/.test(main),
  'a menu press plays the quiet click at once and the glass effect is gone');

/* --------------------------- the fading studio card cannot eat the first tap */

const bootLeaving = section(css, '#boot-splash.leaving {', '}');
ok(bootLeaving.length > 0 && /pointer-events:\s*none;/.test(bootLeaving),
  'the studio card lets taps through while it fades out');
ok(/function retireBootCard\(\) \{[\s\S]*?card\.classList\.add\('leaving'\);[\s\S]*?setTimeout\(\(\) => card\.remove\(\), 320\);/.test(menu),
  'the studio card is removed after its fade');

console.log(`\nMenu first tap: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
