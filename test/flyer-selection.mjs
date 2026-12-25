// Phase 1 preview selection — plain node, no browser.
//
// Checks the shared selection record and the source wiring that makes every
// preview surface set model, idle, animation key, accessories and cue together.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHARACTERS } from '../src/characterCatalog.js';
import { SEQUENCES } from '../src/poses.js';
import { flyerSelectionFor, stampFlyerSelection } from '../src/flyerSelection.js';
import { HERO_ART_VERSION, heroGlbUrl } from '../src/skinnedHero.js';

const checks = [];
let failed = 0;
function check(name, ok, detail = '') {
  checks.push({ name, ok });
  if (!ok) failed += 1;
  console.log(`${ok ? '  ok' : 'FAIL'}: ${name}${detail ? ` (${detail})` : ''}`);
}

const looks = CHARACTERS.map((c) => ({ character: c, selection: flyerSelectionFor(c) }));
check('all twenty-two flyers resolve a complete selection', looks.length === 22 && looks.every(({ character, selection }) => {
  return selection.id === character.id
    && selection.modelId === character.id
    && selection.animationKey === character.animation
    && selection.idleKey === character.animation
    && SEQUENCES[selection.idleKey]
    && selection.cue.profile === character.cue.profile
    && selection.cue.pitch === character.cue.pitch
    && selection.accessories.length === (character.costume || []).length;
}));
check('every catalog animation key has a sequence', looks.every(({ selection }) => Boolean(SEQUENCES[selection.animationKey])));
check('selection records do not share mutable accessory lists', looks.every(({ selection }, i) => {
  if (!selection.accessories.length) return true;
  const other = looks[(i + 1) % looks.length].selection;
  return selection.accessories !== other.accessories;
}));
const sample = looks.find(({ character }) => character.id === 'captain-catastrophe');
sample.selection.accessories.push('mutated');
check('selection copies the catalog list', !sample.character.costume.includes('mutated') && !flyerSelectionFor(sample.character).accessories.includes('mutated'));
const stamped = stampFlyerSelection({}, flyerSelectionFor(sample.character));
check('stamp sets model id, idle, animation, cue and accessory sockets together', stamped.userData.modelId === 'captain-catastrophe'
  && stamped.userData.idleKey === 'captain'
  && stamped.userData.animationKey === 'captain'
  && stamped.userData.cue.profile === 'pirate'
  && Object.keys(stamped.userData.accessorySockets).length === sample.character.costume.length);

const menuSrc = readFileSync(new URL('../src/menu.js', import.meta.url), 'utf8');
const mainSrc = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const audioSrc = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
const heroSrc = readFileSync(new URL('../src/skinnedHero.js', import.meta.url), 'utf8');

check('gallery selection sets the flyer idle key before tapping', /showGalleryCharacter[\s\S]*?galleryGestureKind = selection\.idleKey/.test(menuSrc));
check('gallery tap plays the shared performance and routes the legacy cue for other flyers', /function playGalleryGesture\(source = 'gallery-tap'\)[\s\S]*?perf\.play\(source\)[\s\S]*?playFlyerCue\(c, source\)/.test(menuSrc));
check('roster selection uses the resolved idle key', /function playRosterPreview\(\)[\s\S]*?gestureKind = selection\.idleKey[\s\S]*?showRosterCharacter\(selection\)/.test(menuSrc));
check('roster tap replays the performance or legacy gesture without rebuilding the actor', /function playRosterTap\(source = 'roster-tap'\)[\s\S]*?perf\.play\(source\)[\s\S]*?gestureKind = selection\.idleKey[\s\S]*?gestureAt = performance\.now\(\)[\s\S]*?drawRoster/.test(menuSrc)
  && !/function playRosterTap\([\s\S]*?showRosterCharacter\(/.test(menuSrc.slice(menuSrc.indexOf('function playRosterTap'), menuSrc.indexOf('function schedulePreview'))));
check('fresh Play visits sync to the equipped flyer unless returning from levels', /if \(from !== 'levels'\)/.test(menuSrc) && /roster\.selected\(\)\.id/.test(menuSrc));
const galleryUpgrade = menuSrc.slice(menuSrc.indexOf('function requestGalleryHero'), menuSrc.indexOf('function retryGalleryHero'));
check('gallery upgrade swaps only the actor and preserves transform, spin and gesture', /next\.position\.copy\(old\.position\)[\s\S]*?next\.rotation\.copy\(old\.rotation\)[\s\S]*?next\.scale\.copy\(old\.scale\)[\s\S]*?gallery\.model = next[\s\S]*?disposeCharacterVisual\(old\)/.test(galleryUpgrade)
  && !/galleryGestureAt = 0/.test(galleryUpgrade));
check('roster upgrade swaps only the actor and preserves the pose', /function requestRosterHero[\s\S]*?next\.position\.copy\(old\.position\)[\s\S]*?next\.rotation\.copy\(old\.rotation\)[\s\S]*?rosterView\.model = next[\s\S]*?disposeCharacterVisual\(old\)/.test(menuSrc));
check('selected previews request top priority and limit background loads', /requestGalleryHero[\s\S]*?priority: 0/.test(menuSrc) && /requestRosterHero[\s\S]*?priority: 0/.test(menuSrc)
  && /preloadAdjacentSkinnedHeroes\(CHARACTERS\.map[\s\S]{0,160}maxBackground: 1/.test(menuSrc));
const shopThumbSrc = menuSrc.slice(menuSrc.indexOf('function shopThumb(character)'), menuSrc.indexOf('function setShopSlotState'));
check('store thumbnails use only skinned portraits and versioned cache keys', /!isSkinnedHeroReady\(character\.id\)/.test(shopThumbSrc)
  && /!model\.userData\.skinned/.test(shopThumbSrc)
  && /shopThumbKey\(character\)[\s\S]*?HERO_ART_VERSION/.test(menuSrc)
  && /ensureShopArtVersion/.test(menuSrc)
  && /img\.dataset\.artVersion = version/.test(menuSrc));
check('preview loops have generation guards', /loopToken = \+\+galleryLoop/.test(menuSrc) && /loopToken = \+\+rosterLoop/.test(menuSrc));
check('gameplay hero reuses the same actor when the equipped flyer has not changed', /heroVisualId === character\.id/.test(mainSrc)
  && /heroSkinned\.id === character\.id/.test(mainSrc)
  && /disposeSkinnedHeroInstance\(heroSkinned\)/.test(mainSrc));
check('gameplay requests a selected GLB for a fallback and swaps it in when the same flyer is still current', /function scheduleHeroUpgrade\(id\)[\s\S]*?preloadSkinnedHero\(id, \{ priority: 0 \}\)[\s\S]*?roster\.selected\(\)\.id !== id[\s\S]*?heroVisualId !== id \|\| heroVisualKind !== 'fallback'[\s\S]*?applyHeroCharacter\(true\)/.test(mainSrc)
  && /if \(!heroSkinned && heroVisualKind === 'fallback' && !isSkinnedHeroReady\(character\.id\)\) \{[^}]*scheduleHeroUpgrade\(character\.id\)/.test(mainSrc));
check('Store portrait loads are background work so a selected preview can pre-empt them', /load\(id, \{ priority: 1, background: true, preview: true \}\)/.test(menuSrc));
check('hero asset URLs carry the art version', heroGlbUrl('noah').includes(`v=${HERO_ART_VERSION}`) && heroGlbUrl('captain-catastrophe').includes(`v=${HERO_ART_VERSION}`));
check('background preloads can be pre-empted and disposed safely', /entry\.background && entry\.priority > priority/.test(heroSrc)
  && /export function disposeSkinnedHeroInstance/.test(heroSrc)
  && /retrySkinnedHero/.test(heroSrc));
check('character cue respects mute and reports delivery', /function characterCue[\s\S]*?if \(!ctx \|\| muted\) return false/.test(audioSrc)
  && /onCharacterCue: \(c\) => \{[\s\S]*?if \(audio\.state\(\)\.muted\) return false/.test(mainSrc));

console.log(`\nFlyer selection: ${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
