// Phase 08 — Choose Your Flyer recomposed around the model, plain node.
//
// Locks the source wiring for the portrait stage, side-panel layouts, physical
// neon sign, single primary action, Info bio, and Gallery-style manual rotation.
import { readFileSync } from 'node:fs';

const menuSrc = readFileSync(new URL('../src/menu.js', import.meta.url), 'utf8');
const cssSrc = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const checks = [];
let failed = 0;
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  if (!ok) failed += 1;
  console.log(`${ok ? '  ok' : 'FAIL'}: ${name}${detail ? ` (${detail})` : ''}`);
}

const rosterStart = menuSrc.indexOf('/* --------------------------------------------------------------- roster */');
const gestureStart = menuSrc.indexOf('function bindRosterInput()', rosterStart);
const gestureEnd = menuSrc.indexOf('/* ------------------------------------------------ OUCH! DAILY LAUNCH */', gestureStart);
const gestureSrc = gestureStart > 0 ? menuSrc.slice(gestureStart, gestureEnd) : '';
const stageSrc = gestureSrc.slice(gestureSrc.indexOf('One pointer, three separate jobs'), gestureSrc.indexOf("const sheet = document.getElementById('roster-sheet')"));
const build = menuSrc.slice(menuSrc.indexOf('function buildRosterView()'), menuSrc.indexOf('/* ---------------------------------------------- preview loss and fallback */'));
const show = menuSrc.slice(menuSrc.indexOf('function showRosterCharacter'), menuSrc.indexOf('function drawRoster'));
const upgrade = menuSrc.slice(menuSrc.indexOf('function requestRosterHero'), menuSrc.indexOf('function retryRosterHero'));
const stop = menuSrc.slice(menuSrc.indexOf('function stopRoster()'), menuSrc.indexOf('function rosterNote'));
const draw = menuSrc.slice(menuSrc.indexOf('function drawRoster(now)'), menuSrc.indexOf('function buildRail'));

check('portrait grid gives the stage ~2/3 and a compact bottom sheet', /grid-template-rows:\s*minmax\(0, 1fr\) auto/.test(cssSrc)
  && /min-height:\s*clamp\(200px, 33dvh, 320px\)/.test(cssSrc));
check('short landscape and near-square have side-panel layouts', /@media \(min-aspect-ratio: 1\.2\/1\)[\s\S]*?"stage plate"/.test(cssSrc)
  && /@media \(min-aspect-ratio: 1\/1\) and \(max-aspect-ratio: 1\.2\/1\) and \(min-height: 561px\)[\s\S]*?"stage plate"/.test(cssSrc)
  && /@media \(max-height: 560px\) and \(min-aspect-ratio: 1\/1\)[\s\S]*?"stage plate"/.test(cssSrc));
const safeSrc = menuSrc.slice(menuSrc.indexOf('function rosterSafeFrame'), menuSrc.indexOf('function frameRosterModel'));
check('safe frame reserves topbar, bottom control row and Face Front room', /function rosterSafeFrame\(\)/.test(menuSrc)
  && /\.cs-topbar/.test(safeSrc)
  && /\.cs-arrow/.test(safeSrc)
  && /let bottom = 48;/.test(safeSrc)
  && /ar\.top - cr\.top > ch \* 0\.55/.test(safeSrc)
  && /cr\.bottom - ar\.top \+ 6/.test(safeSrc));
check('arrows and Face Front share the reserved bottom row', /\.screen\.characters \.cs-arrow \{[\s\S]*?top: auto;[\s\S]*?bottom: calc\(10px \+ env\(safe-area-inset-bottom, 0px\)\);/.test(cssSrc)
  && /\.screen\.characters \.cs-face-front \{[\s\S]*?bottom: calc\(10px \+ env\(safe-area-inset-bottom, 0px\)\);/.test(cssSrc));
const frameSrc = menuSrc.slice(menuSrc.indexOf('function frameRosterModel'), menuSrc.indexOf('let autoPerf'));
const fitSrc = menuSrc.slice(menuSrc.indexOf('const STANDING_FALLBACK'), menuSrc.indexOf('function paintBackdropCrop'));
check('camera fit frames the authored standing pose inside the usable rectangle', /fitStanding\(model, rosterView, \{/.test(frameSrc)
  && /usable: \{ x: safe\.left, y: safe\.top, w: safe\.w, h: safe\.h \}/.test(frameSrc)
  && /cw: safe\.cw, ch: safe\.ch, fov: cam\.fov/.test(frameSrc)
  && /rosterView\.aim = \{/.test(frameSrc)
  && /rosterView\.pool\.position\.y = fit\.floorY \+ 0\.003/.test(frameSrc)
  && /rosterView\.glow\.position\.y = fit\.floorY \+ 0\.001/.test(frameSrc));
check('standing fit shares one height scale and allows motion room', /STANDING_TALLEST = 1\.97/.test(fitSrc)
  && /STANDING_HEIGHT_FILL = 0\.82/.test(fitSrc)
  && /STANDING_WIDTH_FILL = 0\.94/.test(fitSrc)
  && /applyPerformancePose\(hero, idlePoseFor\(id, i \* 0\.3\)\)/.test(fitSrc)
  && /standingPoses\.set\(id, rec\)/.test(fitSrc)
  && /__standingFit/.test(fitSrc)
  && /Math\.sqrt\(1 \+ 1 \/ \(widthLimit \* widthLimit\)\)/.test(fitSrc));
const reachSrc = readFileSync(new URL('../src/playFlyerReach.js', import.meta.url), 'utf8');
const catalogIds = [...readFileSync(new URL('../src/characterCatalog.js', import.meta.url), 'utf8').matchAll(/id:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]);
check('all 22 flyers keep measured full-act reach bounds', catalogIds.length === 22 && catalogIds.every((id) => new RegExp(`(?:'${id}'|${id}):\\s*\\{\\s*r:\\s*[0-9.]+,\\s*yMin:\\s*-?[0-9.]+,\\s*yMax:\\s*-?[0-9.]+\\s*\\}`).test(reachSrc)));

check('play viewer owns manual yaw on a separate model parent', /const viewer = new THREE\.Group\(\)/.test(build)
  && /scene\.add\(viewer\)/.test(build)
  && /rosterView\.viewer\.add\(model\)/.test(show)
  && /rosterView\.viewer\.add\(next\)/.test(upgrade)
  && /rosterView\.viewer\.remove\(rosterView\.model\)/.test(stop)
  && /rosterView\.viewer\.rotation\.y = rosterSpin/.test(draw)
  && !/rosterView\.scene\.(add|remove)\(/.test(menuSrc));
check('play has no spin velocity, inertia or automatic drift', !/rosterSpinVel/.test(menuSrc)
  && !/rosterRotating/.test(menuSrc)
  && !/spin\s*\*=\s*0\.86/.test(menuSrc)
  && /Manual rotation only: no auto-spin, no inertia and no drift/.test(draw));
const tol = menuSrc.match(/const ROSTER_DRAG_PX = (\d+(?:\.\d+)?);/);
check('play drag tolerance is 8-12 CSS px with fixed radians per px', !!tol && Number(tol[1]) >= 8 && Number(tol[1]) <= 12
  && /const ROSTER_RAD_PER_PX = 0\.012;/.test(menuSrc));
check('play stage handler uses one active pointer and listens for clear events', /stageEl\?\.addEventListener\('pointerdown'/.test(gestureSrc)
  && /if \(rosterPress\) return;/.test(gestureSrc)
  && /e\.pointerId !== rosterPress\.id/.test(gestureSrc)
  && /stageEl\?\.addEventListener\('pointermove'/.test(gestureSrc)
  && /stageEl\?\.addEventListener\('pointerup'/.test(gestureSrc)
  && /stageEl\?\.addEventListener\('pointercancel'/.test(gestureSrc)
  && /stageEl\?\.addEventListener\('lostpointercapture'/.test(gestureSrc));
check('drag intent wins past tolerance and never navigates or taps on release', /p\.intent = 'rotate'/.test(stageSrc)
  && /p\.intent = 'ignore'/.test(stageSrc)
  && /if \(p\.intent === 'rotate'\)/.test(stageSrc)
  && /if \(p\.intent === 'ignore'\) return;/.test(stageSrc)
  && /dist > ROSTER_DRAG_PX/.test(stageSrc)
  && !/stepRoster|swapRoster/.test(stageSrc));
check('play stage excludes controls, arrows and overlays', (() => {
  const sel = menuSrc.match(/const ROSTER_STAGE_EXCLUDE = '([^']+)'/);
  if (!sel) return false;
  const s = sel[1];
  return ['.cs-arrow', '.cs-topbar', '#roster-load-pill', '#roster-face-front', '#roster-replay',
    '.cs-sheet', '#roster-sheet', '#roster-info-sheet', '#roster-fallback', '#roster-note', 'button'].every((part) => s.includes(part))
    && /isExcludedStageTarget\(e\.target\)/.test(gestureSrc);
})());
check('play pointer clears on cancel, lost capture, resize, backgrounding and navigation', (() => {
  const vis = menuSrc.slice(menuSrc.indexOf("gfxListen('menu-lifecycle', document, 'visibilitychange'"), menuSrc.indexOf('// the production card'));
  const refit = gestureSrc.slice(gestureSrc.indexOf('const refitRoster = () =>'), gestureSrc.indexOf("gfxListen('picker-preview', window, 'resize'"));
  return /cancelRosterPress\(\);/.test(vis)
    && /cancelRosterPress\(\);/.test(refit)
    && /cancelRosterPress\(\);/.test(stop)
    && /cancelRosterPress\(\);/.test(show)
    && /cancelRosterPress\(\);/.test(menuSrc.slice(menuSrc.indexOf('function handleRosterLost'), menuSrc.indexOf('function handleRosterRestored')))
    && /gfxListen\('picker-preview', window, 'blur', \(\) => cancelRosterPress\(\)\)/.test(gestureSrc)
    && /gfxListen\('picker-preview', window, 'pagehide', \(\) => cancelRosterPress\(\)\)/.test(gestureSrc)
    && /lostpointercapture[\s\S]*?cancelRosterPress\(\)/.test(gestureSrc);
})());
check('only deliberate navigation steps the Play roster', /function stepRoster\(delta/.test(menuSrc)
  && /cancelRosterPress\(\);/.test(menuSrc.slice(menuSrc.indexOf('function stepRoster'), menuSrc.indexOf('/* -------------------------------------------------- roster purchase flow')))
  && /const callLines = menuSrc\.split\('\\n'\)[\s\S]*?stepRoster\(/.test(menuSrc.slice(menuSrc.indexOf('function bindRosterInput'), menuSrc.indexOf('/* ------------------------------------------------ OUCH! DAILY LAUNCH'))) === false
  && /ArrowRight[\s\S]{0,80}stepRoster\(1\)/.test(menuSrc)
  && /\[data-roster\][\s\S]{0,80}stepRoster\(Number/.test(menuSrc));
check('tap performs; Replay Performance stays compact and wired', /isRosterActorPoint\(e\.clientX, e\.clientY\)\) playRosterTap\('roster-tap'\)/.test(gestureSrc)
  && /roster-replay'\)\?\.addEventListener\('click', \(\) => playRosterTap\('roster-replay'\)\)/.test(menuSrc)
  && /\.screen\.characters \.cs-actions \.performance-replay \{[\s\S]*?min-height: 32px;/.test(cssSrc));
check('Face Front control exists, resets viewer to front and hides on new flyer', /id="roster-face-front"/.test(menuSrc)
  && /function paintRosterFaceFront\(\)[\s\S]*?normalizeRosterYaw\(rosterSpin\)[\s\S]*?classList\.toggle\('hidden'/.test(menuSrc)
  && /roster-face-front'\)\?\.addEventListener\('click'[\s\S]*?setRosterSpin\(0\)/.test(menuSrc)
  && /setRosterSpin\(0\);/.test(show)
  && /\.screen\.characters \.cs-face-front\.hidden \{ display: none !important; \}/.test(cssSrc));
check('drag rotates through a full turn in either direction without clamping', /setRosterSpin\(rosterSpin \+ over \* ROSTER_RAD_PER_PX\)/.test(gestureSrc)
  && /setRosterSpin\(rosterSpin \+ dx \* ROSTER_RAD_PER_PX\)/.test(gestureSrc)
  && /setRosterSpin\(rosterSpin \+ rem \* ROSTER_RAD_PER_PX\)/.test(gestureSrc)
  && !/Math\.(min|max)\(\s*rosterSpin/.test(gestureSrc));

check('single primary action handles owned, affordable and shortfall states', /if \(owned\) \{\s*buy\.textContent = 'PLAY'/.test(menuSrc)
  && /buy\.textContent = `PURCHASE FOR \$\{formatBucks\(c\.price\)\} OUCH BUCKS`/.test(menuSrc)
  && /buy\.textContent = 'GET OUCH BUCKS'/.test(menuSrc)
  && /Need \$\{formatBucks\(c\.price - balance\)\} more Ouch Bucks/.test(menuSrc)
  && /id="roster-sheet"/.test(menuSrc)
  && !/id="roster-share"|cs-share[^a-z-]/.test(menuSrc.slice(menuSrc.indexOf('data-screen="characters"'), menuSrc.indexOf('data-screen="levels"'))));
check('Play shows badge, name, tagline and keeps full bio in Info', /id="roster-rarity"/.test(menuSrc)
  && /id="roster-name"/.test(menuSrc)
  && /id="roster-tagline"/.test(menuSrc)
  && /id="roster-bio"/.test(menuSrc)
  && /c\.tagline \|\| c\.personality/.test(menuSrc)
  && /bio\.textContent = c\.description/.test(menuSrc));
check('large physical OUCH sign uses shaped tubes, mounts, board and soft colour', /tubePath = \{/.test(menuSrc)
  && /tube\('n1', tubePath\.o\)/.test(menuSrc)
  && /cs-hangers"><i><\/i><i><\/i>/.test(menuSrc)
  && /\.screen\.characters \.cs-board \{[\s\S]*?radial-gradient/.test(cssSrc)
  && /\.screen\.characters \.cs-neon \.n \.tube-halo \{[\s\S]*?stroke-width: 15/.test(cssSrc));
check('one tube dims irregularly without full-screen flashing; reduced motion is steady', /function signFault\(\)[\s\S]*?if \(stillMotion\(\)\) return;[\s\S]*?querySelectorAll\('\.n'\)/.test(menuSrc)
  && /@keyframes csTubeFault[\s\S]*?opacity: 0\.24[\s\S]*?opacity: 0\.16/.test(cssSrc)
  && /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.screen\.characters \.cs-neon \.n\.is-fault \{ animation: none !important; opacity: 0\.96 !important; \}/.test(cssSrc)
  && /\.screen\.characters \.cs-neon,[\s\S]*?animation: none !important;/.test(cssSrc));

console.log(`\nChoose Your Flyer recomposition: ${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
