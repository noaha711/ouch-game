// Phase 07 — Character Gallery gesture handling, plain node, no browser.
//
// The live gesture behaviour is also checked in the browser; these checks lock
// the source wiring: fully manual rotation, one active pointer, explicit
// exclusions, a separate viewer parent for yaw, and Face Front reset.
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

const loopStart = menuSrc.indexOf('const loop = (now = 0) => {');
const loopEnd = menuSrc.indexOf('function stopGalleryLoop', loopStart);
const loopSrc = menuSrc.slice(loopStart, loopEnd);
check('gallery preview loop has no automatic spin or velocity drift', loopStart > 0
  && !/state\.spin/.test(loopSrc)
  && !/spinVel/.test(loopSrc)
  && /No auto-spin, drift or decay here/.test(loopSrc));
check('no spin velocity state remains in the Gallery', !/spinVel/.test(menuSrc));
const tol = menuSrc.match(/const GALLERY_DRAG_PX = (\d+(?:\.\d+)?);/);
check('drag jitter tolerance is 8-12 CSS px', !!tol && Number(tol[1]) >= 8 && Number(tol[1]) <= 12, tol ? `${tol[1]}px` : 'missing');
check('rotation uses a fixed radians-per-pixel factor, not elapsed time', /const GALLERY_RAD_PER_PX = 0\.012;/.test(menuSrc)
  && !/spin\s*\+=\s*[^\n]*(performance\.now|Date\.now)/.test(menuSrc));

const gestureStart = menuSrc.indexOf('One pointer, three separate jobs');
const gestureEnd = menuSrc.indexOf('/* --------------------------------------------------------------- roster */', gestureStart);
const gestureSrc = gestureStart >= 0 ? menuSrc.slice(gestureStart, gestureEnd) : '';
check('gallery stage gesture block exists', !!gestureSrc && gestureStart < gestureEnd);
check('only arrows and keyboard arrows call stepGallery', (() => {
  const callLines = menuSrc.split('\n').filter((line) => /stepGallery\(/.test(line) && !/function stepGallery\(/.test(line));
  return callLines.length === 4
    && callLines.every((line) => /gallery-(prev|next)|Arrow(?:Right|Left)/.test(line))
    && !/stepGallery\(/.test(gestureSrc);
})());
check('stage handler uses one active pointer and ignores other ids', /stageEl\?\.addEventListener\('pointerdown'/.test(gestureSrc)
  && /if \(galleryPress\) return;/.test(gestureSrc)
  && /e\.pointerId !== galleryPress\.id/.test(gestureSrc)
  && /stageEl\?\.addEventListener\('pointermove'/.test(gestureSrc)
  && /stageEl\?\.addEventListener\('pointerup'/.test(gestureSrc)
  && /stageEl\?\.addEventListener\('pointercancel'/.test(gestureSrc)
  && /stageEl\?\.addEventListener\('lostpointercapture'/.test(gestureSrc));
check('drag intent wins past tolerance and blocks both tap and flyer change', /GALLERY_DRAG_PX/.test(gestureSrc)
  && /g\.intent = 'rotate'/.test(gestureSrc)
  && /g\.intent = 'ignore'/.test(gestureSrc)
  && /if \(g\.intent === 'rotate'\)/.test(gestureSrc)
  && /if \(g\.intent === 'ignore'\) return;/.test(gestureSrc)
  && /dist > GALLERY_DRAG_PX/.test(gestureSrc)
  && !/stepGallery/.test(gestureSrc));
check('rotation stops where released and has no inertia/coast update', /Apply any last movement carried only by pointerup, then stop exactly here/.test(gestureSrc)
  && /endGalleryPress\(e, true\)/.test(gestureSrc)
  && !/spinVel|\*=\s*0\.9|velocity|inertia/i.test(gestureSrc.replace(/\/\/[^\n]*/g, '')));
check('stage excludes info, arrows, drawer, Share, Full View, Restore and other controls', (() => {
  const sel = menuSrc.match(/const GALLERY_STAGE_EXCLUDE = '([^']+)'/);
  if (!sel) return false;
  const s = sel[1];
  return ['#gallery-top', '#gallery-share', '#gallery-fullview', '#gallery-dock', '#gallery-info-pop',
    '#gallery-drawer', '.gallery-arrow', '#gallery-full-restore', '#gallery-share-ready',
    '.gallery-face-front', 'button'].every((part) => s.includes(part))
    && /isExcludedStageTarget\(e\.target\)/.test(gestureSrc);
})());
check('pointer clears on cancel, lost capture, resize, backgrounding and navigation', (() => {
  const vis = menuSrc.slice(menuSrc.indexOf("gfxListen('menu-lifecycle', document, 'visibilitychange'"), menuSrc.indexOf('// the production card'));
  const refit = gestureSrc.slice(gestureSrc.indexOf('const refitGallery = () =>'), gestureSrc.indexOf("gfxListen('gallery-preview', window, 'resize'"));
  const stop = menuSrc.slice(menuSrc.indexOf('function stopGallery()'), menuSrc.indexOf('The share picture'));
  const show = menuSrc.slice(menuSrc.indexOf('function showGalleryCharacter'), menuSrc.indexOf('function galleryNote'));
  return /cancelGalleryPress\(\);/.test(vis)
    && /cancelGalleryPress\(\);/.test(refit)
    && /cancelGalleryPress\(\);/.test(stop)
    && /cancelGalleryPress\(\);/.test(show)
    && /gfxListen\('gallery-preview', window, 'blur', \(\) => cancelGalleryPress\(\)\)/.test(gestureSrc)
    && /gfxListen\('gallery-preview', window, 'pagehide', \(\) => cancelGalleryPress\(\)\)/.test(gestureSrc)
    && /lostpointercapture[\s\S]*?cancelGalleryPress\(\)/.test(gestureSrc);
})());

const build = menuSrc.slice(menuSrc.indexOf('function buildGallery()'), menuSrc.indexOf('let galleryIndex = 0;'));
const show = menuSrc.slice(menuSrc.indexOf('function showGalleryCharacter'), menuSrc.indexOf('function galleryNote'));
const upgrade = menuSrc.slice(menuSrc.indexOf('function requestGalleryHero'), menuSrc.indexOf('function retryGalleryHero'));
const stop = menuSrc.slice(menuSrc.indexOf('function stopGallery()'), menuSrc.indexOf('The share picture'));
const draw = menuSrc.slice(menuSrc.indexOf('function drawGallery()'), menuSrc.indexOf('function startGalleryLoop'));
check('separate model parent owns viewer rotation', /const viewer = new THREE\.Group\(\)/.test(build)
  && /scene\.add\(viewer\)/.test(build)
  && /gallery\.viewer\.add\(model\)/.test(show)
  && /gallery\.viewer\.add\(next\)/.test(upgrade)
  && /gallery\.viewer\.remove\(gallery\.model\)/.test(stop)
  && /gallery\.viewer\.rotation\.y = state\.spin/.test(draw)
  && !/model\.rotation\.y = state\.spin/.test(draw));
check('new flyer opens facing forward and hides Face Front', /model\.rotation\.set\(0, 0, 0\)/.test(show)
  && /setGallerySpin\(0\)/.test(show)
  && /function setGallerySpin\(value\)[\s\S]*?viewer\.rotation\.y = value[\s\S]*?paintGalleryFaceFront\(\)/.test(menuSrc));
check('drag rotates through full turn in either direction without clamping', /setGallerySpin\(state\.spin \+ over \* GALLERY_RAD_PER_PX\)/.test(gestureSrc)
  && /setGallerySpin\(state\.spin \+ dx \* GALLERY_RAD_PER_PX\)/.test(gestureSrc)
  && /setGallerySpin\(state\.spin \+ rem \* GALLERY_RAD_PER_PX\)/.test(gestureSrc)
  && !/Math\.(min|max)\(\s*state\.spin/.test(gestureSrc));
check('tap performs; Replay Performance stays wired', /isActorPoint\(e\.clientX, e\.clientY\)\) playGalleryGesture\(\)/.test(gestureSrc)
  && /gallery-replay'\)\?\.addEventListener\('click', \(\) => playGalleryGesture\('gallery-replay'\)\)/.test(menuSrc)
  && !/playGalleryGesture\([^)]*\)[\s\S]{0,80}stepGallery/.test(gestureSrc));
check('Face Front control exists, resets viewer to front and invalidates stale share', /id="gallery-face-front"/.test(menuSrc)
  && /function paintGalleryFaceFront\(\)[\s\S]*?normalizeGalleryYaw\(state\.spin\)[\s\S]*?classList\.toggle\('hidden'/.test(menuSrc)
  && /gallery-face-front'\)\?\.addEventListener\('click'[\s\S]*?invalidateGalleryShare\(\)[\s\S]*?setGallerySpin\(0\)/.test(menuSrc)
  && /\.screen\.gallery \.gallery-face-front\.hidden \{ display: none !important; \}/.test(cssSrc)
  && /\.screen\.gallery\.is-fullview \.gallery-face-front/.test(cssSrc));
check('share snapshot keeps previewed backdrop and chosen viewer angle', /function createGalleryShotSnapshot\(\)[\s\S]*?const scene = previewedBackdrop\(\);[\s\S]*?gallery\.viewer\.updateMatrixWorld\(true\);[\s\S]*?const spin = Math\.round\(state\.spin \* 10000\) \/ 10000;/.test(menuSrc)
  && /function renderGalleryActorSnapshot[\s\S]*?r\.render\(gallery\.scene, cam\)/.test(menuSrc)
  && /spin,\n\s+performance/.test(menuSrc));
check('rotating or Face Front drops a stale ready share', /if \(!g\.rotated\) invalidateGalleryShare\(\);/.test(gestureSrc)
  && /gallery-face-front'\)\?\.addEventListener\('click'[\s\S]*?invalidateGalleryShare\(\)/.test(menuSrc));
check('full view and stop remove the Face Front control from inert state', /gallery-face-front/.test(menuSrc.slice(menuSrc.indexOf('function setGalleryFullView'), menuSrc.indexOf('function exitGalleryFullView')))
  && /gallery-face-front/.test(stop));

console.log(`\nGallery manual gestures: ${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
