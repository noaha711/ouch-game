import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from './config.js';
import { detectPlatform } from './platform.js';
import { scoreProfile } from './scoreProfiles.js';
import { createRagdoll, NPC_RAGDOLL_GROUP } from './ragdoll.js';
import { activateNpcRig } from './npcReaction.js';
import { createLevel, BOUNDS, GROUND, CITY_FIELD, SHOPS, CROSSING, CHIMNEYS, COURT, HOTEL, FOUNTAIN } from './level.js';
import { buildCity, inStreetWater, enterStreetWater } from './city.js';
import { buildConstructionSite } from './site.js';
import { createParkLevel, buildParkScene, setFxFocus, PARK_GROUND, PARK_RIDE_SOUNDS, poolAt as parkPoolAt } from './park.js';
import { createThemeParkLevel, buildThemeParkScene, THEME_GROUND, THEME_HUB, THEME_FENCE_R, THEME_RIDE_SOUNDS, THEME_COASTER_STATIONS, mixRideHeard, COASTER_LUNGE_LIFT } from './themepark.js';
import { createDailyLevel, buildDailyScene, createConfetti, DAILY_GROUND, DAILY, prizeTier, predictLanding } from './dailyArena.js';
import { showPrizeCard, showMissCard, showWaitingCard, hidePrizeCard } from './dailyPrize.js';
import { mergeStaticTree } from './merge.js';
import { HAUNT_TIMING, ERUPTION, CASTLE_CHUTE, CASTLE_CHUTE_TIMING, inHauntDoor, inCastleDoor, eruptionReady, launchFromCrater } from './parkSpecial.js';

/* Which world this page is playing. "downtown" is the street; "waterpark" is
   level two. The picker reloads the page with ?level= rather than tearing down a
   live physics world, so each level starts from a clean build. */
const PARAMS = new URLSearchParams(window.location.search);
/* Route resolution for this load. The inline script in index.html has already
   decided whether this is a cold start, a direct play link or an in-app
   continuation, and hid the studio card for continuations before first paint.
   RESUME means the player asked to enter a destination (a map, the Daily Launch
   or a challenge). */
const BOOT_ROUTE = (typeof window !== 'undefined' && window.__OUCH_ROUTE__) || resolveBootRoute({
  search: window.location.search,
  recovery: readRouteRecord(typeof sessionStorage !== 'undefined' ? sessionStorage : null, ROUTE_RECOVERY_KEY),
  transition: readRouteRecord(typeof sessionStorage !== 'undefined' ? sessionStorage : null, ROUTE_TRANSITION_KEY),
});
const RESUME = !!BOOT_ROUTE.resume;
const ROUTE_SOURCE = BOOT_ROUTE.source || (RESUME ? 'url' : 'cold');
const ROUTE_NAV = !!BOOT_ROUTE.nav;
const DEST_REQUEST = RESUME
  ? normalizeDestination(BOOT_ROUTE.destination || destinationFromSearch(window.location.search))
  : destinationFromSearch(window.location.search);
/* CHALLENGE ARENA is entered by URL, like a level: ?challenge=<id> builds the
   challenge's level, puts its props in the street and plays it. The hub in the
   menu is what writes this link, so a challenge is a page the game can always
   return to, retried with a refresh and shared like any other run. */
const CHALLENGE = challengeById(DEST_REQUEST.challenge);
const LEVEL_ID = CHALLENGE ? CHALLENGE.level : DEST_REQUEST.level;
/* A recovery request carries the flyer that was flying: put it back before the
   level builds its hero if a save lost the selection. */
if (RESUME && DEST_REQUEST.flyer && roster.owns(DEST_REQUEST.flyer) && roster.selected().id !== DEST_REQUEST.flyer) {
  roster.select(DEST_REQUEST.flyer);
}
const IS_PARK = LEVEL_ID === 'waterpark';
/* Level three, the theme park: its own ground, its own fence, its own sounds. */
const IS_THEME = LEVEL_ID === 'themepark';
/* OUCH! DAILY LAUNCH is its own venue: one room, one sling, one prize wheel.
   It is never the street with a wheel in it, so "street only" systems below read
   IS_STREET rather than !IS_PARK. */
const IS_DAILY = LEVEL_ID === 'daily';
const IS_STREET = !IS_PARK && !IS_DAILY && !IS_THEME;
/* Phase F: the scoring sheet this page plays on. The daily launch has no level
   sheet of its own and falls back to the street's numbers. */
const SCORE = scoreProfile(LEVEL_ID);
const LEVEL_BEAT_KINDS = new Set(['slide', 'water', 'pad', 'bucket', 'vent', 'bowl', 'volcano']);
/*
 * Phase 18: the opening instructions have one owner (src/intro.js). It resolves
 * the mode from these facts: Daily Launch keeps its own spinner instructions,
 * a standard map gets the generic line only when that map is actually playable,
 * and a challenge gets its selected game's objective even on a standard map.
 */
/*
 * A paid level is not playable from a link either. A page asked for by
 * `?level=` that this save has not bought goes to the picker, where the store is
 * one tap away. A challenge keeps its own link and its own rules, and the daily
 * launch has no price at all, so neither is sent back here.
 */
const ASKED_LEVEL = levelProduct(LEVEL_ID);
const LEVEL_PLAYABLE = (id) => {
  const product = levelProduct(id);
  if (!product || product.free) return true;
  return levelAccess.canPlay(id);
};
const CHALLENGE_UNLOCKED = CHALLENGE ? createChallengeStore().unlocked(CHALLENGE.cup) : true;
/* Access is checked separately from routing: a destination this save cannot
   enter goes to the screen that sells or explains it, never into a reload loop. */
const ACCESS_BLOCK = accessDecision({
  resume: RESUME,
  level: LEVEL_ID,
  challengeId: CHALLENGE ? CHALLENGE.id : null,
  challengeUnlocked: CHALLENGE_UNLOCKED,
  levelAsked: PARAMS.has('level') || RESUME,
  levelCanPlay: LEVEL_PLAYABLE,
});
/* True only when the selected map or challenge can really be entered. */
const OPENING_PLAYABLE = !ACCESS_BLOCK && LEVEL_PLAYABLE(LEVEL_ID) && (!CHALLENGE || CHALLENGE_UNLOCKED);
/* How hard this level's sling throws: 1 downtown, more in the park, which is a
   whole park long rather than one block (see CONFIG.launch.levelSpeed). */
const LAUNCH_SCALE = launchScale(LEVEL_ID);
/* Where the sling stands. On the street and in the water park it is at the edge
   of the map, which is where the shot starts. The theme park launches from its
   entry court, inside the main gate: the castle is the first landmark past the
   pad, and the main street, the fountain and every land lie ahead of the shot. */
/* A level may stand its sling anywhere on its map, at any height: the theme park
   puts it on a launch tower above the gate, so the whole park is in view. */
const LEVEL_SLING = (CONFIG.launch.levelSling && CONFIG.launch.levelSling[LEVEL_ID]) || null;
const STREET_PAD_Y = CONFIG.launch.origin.y;
const SLING_X = LEVEL_SLING ? LEVEL_SLING.x : CONFIG.launch.origin.x;
const SLING_Y = LEVEL_SLING ? LEVEL_SLING.y : CONFIG.launch.origin.y;
/* How far the whole sling rig stands above the ground: 0 on the street, 14 m on
   the theme park's tower. The rig, its deck and every pose ride on this. */
const SLING_LIFT = SLING_Y - STREET_PAD_Y;
if (SLING_X !== CONFIG.launch.origin.x) CONFIG.launch.origin.x = SLING_X;
if (SLING_Y !== CONFIG.launch.origin.y) CONFIG.launch.origin.y = SLING_Y;
/* A level that needs a wider lens and a higher camera says so in config. */
if (CONFIG.camera.level && CONFIG.camera.level[LEVEL_ID]) Object.assign(CONFIG.camera, CONFIG.camera.level[LEVEL_ID]);
/* A map switch reloads this page (see startPlaying). A continuation goes
   straight to the sling and never replays the studio card or a menu. play=1
   stays in the address until the first playable frame, and a recovery request
   can restore the destination after the address has been cleaned. */
const AUTO_START = RESUME || PARAMS.get('play') === '1' || !!CHALLENGE;
/* A menu screen to open on boot: a hub returns here after a run. A stale or
   unknown menu parameter never opens a blank screen, and a continuation never
   opens a menu over the level it asked for. */
const RAW_OPEN = CHALLENGE || AUTO_START
  ? null
  : (BOOT_ROUTE.menu || PARAMS.get('menu'));
const OPEN_SCREEN = RAW_OPEN
  ? (SAFE_MENU_SCREENS.includes(RAW_OPEN) ? RAW_OPEN : 'title')
  : null;
const PROTO_KIND = PROTOTYPE_KINDS[new URLSearchParams(window.location.search).get('proto')]
  ? new URLSearchParams(window.location.search).get('proto')
  : null;
/** The named recipes this level pays for, in the order they are checked. */
const COMBOS = combosFor(LEVEL_ID);
/** The playable ground for this level: the street block, the park's fence or the arena. */
const FIELD = IS_PARK
  ? PARK_GROUND
  : IS_DAILY
    ? DAILY_GROUND
    : IS_THEME
      ? THEME_GROUND
      : CITY_FIELD;
import { createAnimals } from './animals.js';
import { createBirds } from './birds.js';
import { createFairies } from './fairies.js';
import { createDragon, EMBER_PATH } from './dragon.js';
import { createAudio, surfaceOf } from './audio.js';
import { createScreens, LEVELS } from './menu.js';
import {
  gfxRegisterContext, gfxRegisterScene, gfxMarkLoop, gfxTrace, gfxNoteFrame,
  gfxConfirmFrame, gfxSnapshot, gfxEvents, gfxLoseContext, gfxRestoreContext, gfxCanForceLoss,
} from './gfx.js';
import { createBoostGovernor, BOOST_STEP, BOOST_LIMITS } from './qualityGovernor.js';
import { ambienceFor } from './level-ambience.js';
import { idleTimer, waterOuch, manifoldImpactSpeed, worldSlamRefund, bounceLift, bounceLiftPreserved } from './ouch.js';
import { scoreIdleKind, canScoreDrag, outsideBounds } from './antiFarm.js';
import { combosFor } from './combos.js';
import { createDebris } from './debris.js';
import { createBreakables } from './breakable.js';
import { createVehicles } from './vehicles.js';
import { HYDRANT, hydrantSprayDir, applyHydrantBurst } from './hydrant.js';
import { createDust } from './dust.js';
import { createEffects } from './effects.js';
import { createInjuries } from './injuries.js';
import { impactStrength, impactTier, tierRank } from './impact.js';
import { createFloorLife } from './floorLife.js';
import { createUrbanCart } from './urbanCart.js';
import { createKrakenExit } from './phase10Kraken.js';
import { createLastSeat } from './phase11Station.js';
import { createBodyDamage } from './bodyDamage.js';
import { shove as shoveProp, settleProps, resetSettle } from './interactive.js';
import { createHeli } from './heli.js';
import { billboardTexture } from './props.js';
import { drawResultsCard, prepareResultsCard, shareResults } from './share.js';
import {
  makeGroundTexture, makeWoodTexture, makeLauncherSign, buildStreetRoad,
  setTextureTier, setTextureAnisotropy,
} from './textures.js';
import { buildLauncher, loadingPose, LAUNCHER, RIG_SCALE } from './launcher.js';
import { createHud } from './hud.js';
import { applyBlast } from './blast.js';
import { createSubway } from './subway.js';
import { buildNoah, buildFlyer, animateFace } from './noahModel.js';
/* Phase 3 prototype switch: ?proto=a|b|c renders one of the candidate character
   pipelines on the real rig instead of the shipping hero. It changes only the
   visual bodies, never the ragdoll, so the flight, physics and pose behaviour
   being compared are identical for all three. */
import { buildPrototypeCharacter, PROTOTYPE_KINDS, setCrowdFaceSize } from './prototypeCharacters.js';
import { preloadSkinnedHero, releaseSkinnedHero, disposeSkinnedHeroInstance, buildSkinnedHero, syncSkinnedHero, isSkinnedHeroReady, applySkinnedHeroWorldPoses, refreshSkinnedHero, skinnedHeroCacheInfo, applyRedCarpetWave, applyHexCardDrop, applySimoneSlingPoms, applySimoneQuietEight, applyCrashGesture, applyCrashFace, clearCrashFace, resetCrashOverlays } from './skinnedHero.js';
import { isCrashWoman, createCrashState, noteCrashHit, endCrashAntic, cancelComeback, comebackDue, fireComeback, fireRestComeback, replayCrashOverlay, gestureDuration } from './crashPresentation.js';
import { clearPerformancePose } from './flyerPerformanceSolver.js';
import { bindFlightDetails } from './bindFlightDetails.js';
import {
  ROUTE_RECOVERY_KEY, ROUTE_TRANSITION_KEY, SAFE_MENU_SCREENS,
  normalizeDestination, destinationFromSearch, playSearch, menuSearch, routeHref,
  menuBackFor, labelForDestination, accessDecision, resolveBootRoute,
  readRouteRecord, writeRouteRecord, removeRouteRecord,
  createRecoveryRequest, createTransitionRequest,
} from './route.js';
import { CHARACTERS } from './characterCatalog.js';
import { initCharacterEnvironment, detectAtlasDevice } from './characterShading.js';
import { dressCharacter } from './costume.js';
import { disposeCharacterVisual, flattenCharacter } from './mergeCharacter.js';
import { roster } from './roster.js';
import { CHARACTER_MOVES } from './poses.js';
import { buildPropVisual } from './props.js';
import { npcIdentity, buildNpcVisual } from './npcCrowd.js';
import { buildNpcFar } from './npcLod.js';
import { createHints } from './hints.js';
import { createLevelIntro } from './intro.js';
import { timeForLevel, applyTimeOfDay } from './timeOfDay.js';
import { readBest, writeBest } from './bests.js';
import { installInstantTap } from './instantTap.js';
import { aimFromDrag, aimSpeed as speedForPower, aimDirection as directionFor, flightPath, launchScale, launchDrag } from './aim.js';
import { createScoring, multiplierText } from './scoring.js';
import { createImpactLog, createLandingWatch } from './impactLog.js';
import { missions } from './missions.js';
import {
  CUPS, MEDALS, CHALLENGES, FEATURED_BONUS, challengeById, nextChallenge, createChallengeStore,
  countKnocked, knockedOut, formatValue, metricText, goalText, featuredChallenge, dayStamp,
  SCENERY_MODES,
} from './challenges.js';
import { spawnChallengeArena, challengeClearZone, clearChallengeArea } from './challengeArena.js';
import { career } from './career.js';
import { createRun, launchWord } from './challengeRules.js';
import { checkMarkers, checkZone, bobBuoys, updateRingGuides } from './modes/markers.js';
import { wallet } from './wallet.js';
import { levelAccess, levelProduct } from './shop.js';
import { dailyLaunch } from './dailyLaunch.js';
import { stickVector, stickRadius, steerDir, assistDelta, createAirStick } from './airControl.js';
import { createReplayRecorder, createReplayStudio, replayVoiceAllowed } from './replay.js';
import { formatBucks, runPayout } from './economy.js';
import { createLedger } from './ledger.js';
import { createPurchases } from './purchases.js';

const hud = createHud();
const hints = createHints();
// Opening instructions live for one play session, not one device: a fresh Play
// selection gets a fresh session id, while a retry, resume, replay or restored
// graphics view keeps the same id and never repeats the card (SECTION 14/18).
let introStore = null;
try { introStore = window.sessionStorage; } catch (e) { /* private mode: shows once per page load */ }
const levelIntro = createLevelIntro({ onSound: () => audio.introSting(), storage: introStore });
const injuries = createInjuries();
const audio = createAudio();
// purchases: every App Store transaction is recorded before it pays out. The
// dev simulator is opt-in, query-string only, and never present in a build.
const ledger = createLedger({ wallet });
const storeSandbox = !!(import.meta.env && import.meta.env.DEV)
  && new URLSearchParams(window.location.search).get('store') === 'test';
const purchases = createPurchases({
  ledger,
  sandbox: storeSandbox,
  config: {
    verifyUrl: (window.__OUCH_IAP && window.__OUCH_IAP.verifyUrl) || '',
    trustOnDevice: !!(window.__OUCH_IAP && window.__OUCH_IAP.trustOnDevice),
  },
});
const app = { playing: false };
let screens = null;
const DAILY_PRIZE_KEY = 'ouch.launch.prize.v1';
// A result card that was closed before COLLECT still pays once on the next load.
const leftoverDailyPrize = readDailyPending();
if (leftoverDailyPrize) collectDailyPrize(leftoverDailyPrize);
// A reload or crash during a shot leaves that attempt with no result: give the
// free window or the paid shot back so it is never lost.
try {
  dailyLaunch.recover({
    hasClaim: (id) => wallet.hasClaim(id),
    pendingClaim: leftoverDailyPrize && leftoverDailyPrize.claim ? leftoverDailyPrize.claim : '',
  });
} catch (e) { /* recovery must never stop the game booting */ }
/* The run in progress when this page is a challenge, or null for free play. */
let challenge = null;
let paused = false;
let pausedFrom = 'aim';
const canvas = document.getElementById('scene');

/* ------------------------------------------------------------ route state */

const sessionStore = (() => {
  try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch (e) { return null; }
})();
let routeNavigating = false;
let routeBlocked = false;
let routePending = false;
let routeDone = false;
const routeTrace = {
  source: ROUTE_SOURCE,
  requested: { ...DEST_REQUEST, ...(CHALLENGE ? { level: CHALLENGE.level, challenge: CHALLENGE.id } : {}) },
  firstPlayableFrame: 0,
  entered: false,
  navigations: [],
};

function currentDestination() {
  return normalizeDestination({
    level: LEVEL_ID,
    challenge: CHALLENGE ? CHALLENGE.id : null,
    flyer: roster && roster.selected ? roster.selected().id : null,
  });
}

function setRouteOverlay(visible, label = '') {
  const name = document.getElementById('route-loading-name');
  if (visible) {
    if (name && label) name.textContent = label;
    document.documentElement.classList.add('route-resume');
  } else {
    document.documentElement.classList.remove('route-resume');
  }
}

function clearStoredRoute() {
  removeRouteRecord(sessionStore, ROUTE_RECOVERY_KEY);
  removeRouteRecord(sessionStore, ROUTE_TRANSITION_KEY);
}

/** After arrival: clean the address, drop play=1 and any stale menu parameters. */
function markRouteClean(includePlay = false) {
  const search = playSearch(currentDestination(), { search: window.location.search, play: includePlay });
  const href = routeHref(window.location.pathname, search);
  const now = `${window.location.pathname}${window.location.search}`;
  if (href === now) return;
  try { window.history.replaceState(null, '', href); } catch (e) { /* the address is cosmetic */ }
}

/**
 * The destination is on screen (first playable frame, or a menu screen):
 * clear the single-use requests, remove the neutral loading view, clean play=1
 * from the address and record the moment for the route readout.
 */
function completeRouteEntry(kind = 'play') {
  if (routeDone) return false;
  routeDone = true;
  routePending = false;
  clearStoredRoute();
  if (kind === 'menu') {
    try {
      const url = new URL(window.location.href);
      let touched = false;
      for (const key of ['play', 'level', 'challenge']) {
        if (url.searchParams.has(key)) { url.searchParams.delete(key); touched = true; }
      }
      if (touched) window.history.replaceState(null, '', url.toString());
    } catch (e) { /* the address is cosmetic */ }
  } else {
    markRouteClean(false);
  }
  routeTrace.firstPlayableFrame = performance.now();
  routeTrace.entered = true;
  // the cold-start card must not reappear when the route class is removed
  document.getElementById('boot-splash')?.remove();
  setRouteOverlay(false);
  // start a held opening only now that the loading view has stepped aside
  if (kind === 'play') levelIntro.reveal();
  return true;
}

/** Reload into another place through a neutral loading view and a clean URL. */
function startRouteNavigation(url, { kind = 'play', destination = null, menu = null, label = '' } = {}) {
  if (routeNavigating) return false;
  routeNavigating = true;
  const dest = destination ? normalizeDestination({ ...destination, flyer: roster.selected().id }) : null;
  writeRouteRecord(sessionStore, ROUTE_TRANSITION_KEY, createTransitionRequest({
    kind, destination: dest, menu, label, flyer: roster.selected().id,
  }));
  removeRouteRecord(sessionStore, ROUTE_RECOVERY_KEY);
  setRouteOverlay(true, label || 'LOADING');
  const target = new URL(url, window.location.href);
  routeTrace.navigations.push({ at: Math.round(performance.now()), kind, to: `${target.pathname}${target.search}` });
  window.location.href = target.toString();
  return true;
}

function navigateToPlay(destination, label = '') {
  const dest = normalizeDestination({ ...destination, flyer: roster.selected().id });
  const search = playSearch(dest, { search: window.location.search, play: true });
  return startRouteNavigation(routeHref(window.location.pathname, search), {
    kind: 'play', destination: dest, label: label || labelForDestination(dest),
  });
}

function navigateToMenu(menu, { offer = false } = {}) {
  const screen = SAFE_MENU_SCREENS.includes(menu) ? menu : 'title';
  const search = menuSearch(screen, { search: window.location.search, offer });
  return startRouteNavigation(routeHref(window.location.pathname, search), {
    kind: 'menu', menu: screen, label: 'LOADING',
  });
}

const size = { w: window.innerWidth, h: window.innerHeight };
// the density the drawing buffer currently has, so a change can be told from
// a listener reporting the same frame again
let appliedRatio = 1;

// replay studio: the recorder watches every launch, the studio replays the last
// finished one, and `lastClip` is what the results screen offers back
let replayRecorder = null;
let replayStudio = null;
// true while the studio was opened from the pause card rather than the results
// card: coming back means the pause card, not the street
let replayFromPause = false;
let lastClip = null;
let lastReplaySim = 0;
// every launch is recorded whether or not anyone asks for it, and the last few
// are kept so the summary can offer this run and the one before it. The library
// is bounded by count and by bytes: a long run cannot crowd out the heap.
const REPLAY_RUNS = 3;

/* What recording actually costs, so it can be quoted rather than guessed. */
const replayCost = { samples: 0, totalMs: 0, maxMs: 0, lastMs: 0 };
function noteReplayCost(ms) {
  replayCost.samples += 1;
  replayCost.lastMs = ms;
  replayCost.totalMs += ms;
  if (ms > replayCost.maxMs) replayCost.maxMs = ms;
}
const REPLAY_LIBRARY_BYTES = 8 * 1024 * 1024;
const replayRuns = [];
// why the summary has no replay to offer, when it has none: a run that could
// not be recorded says so rather than handing the player a broken button
let replayFailReason = null;
const colliderOwner = new Map();
// debris bodies, so a chunk flying out of a smashed crate can hit what is next to it
const debrisBodies = new Map();
const breakers = createBreakables({ referenceSpeed: SCORE.referenceSpeed });
const vehicles = createVehicles();
const scorer = createScoring(CONFIG, LEVEL_ID);
// Every impact of a launch, written once: the results card, the challenge
// counters, the score and the replay recorder all read this one list, so they
// cannot tell different stories about the same run.
const impactLog = createImpactLog({
  minSpeed: CONFIG.impact.log?.minSpeed ?? 1.4,
  merge: CONFIG.impact.log?.merge ?? 0.12,
});
const landings = createLandingWatch({
  minSpeed: CONFIG.impact.landingSpeed,
  cooldown: CONFIG.impact.landingCooldown,
});
const vehicleDents = new Map(); // prop.id -> cosmetic dent meshes, cleared on restart
const hydrantSprays = []; // active hydrant water fans, pure visuals + impulse already applied
const npcRigs = []; // one real ragdoll per bystander, parked until they get hit
const bikeRigs = []; // one real ragdoll per cyclist, parked until they come off
// A recent bang is shared by the whole crowd: people near it flinch, walkers run.
const crowdAlarm = { x: 0, z: 0, radius: 0, until: 0 };
// A softer, shorter-lived "look over there" event: crashes, impacts and broken
// props give the crowd something to stare at even when nobody needs to flee.
const crowdFocus = { x: 0, y: 1, z: 0, radius: 0, until: 0, serial: 0, kind: 'crash' };
let basketball = null;
// The skyline crane and the one very heavy thing hanging from it.
let birds = null;
let fairies = null;
let dragon = null;
let emberDragon = null;
const camDir = new THREE.Vector3();
let wreckingCrane = null;
let fountain = null;        // the plaza fountain's live centrepiece
let fountainBlown = false;  // the eruption pays out once per launch
let wreckingBallProp = null;
let wreckingRumbleAt = -99;
// The court is a small piece of theatre: one possession at a time, with a
// carrier, a receiver, a defender and a visible result after every shot.
const courtPlay = {
  init: false, phase: 'dribble', t: 0, cycle: 0, carrier: 0, receiver: 1, defender: 2,
  shooter: 1, retriever: 2, made: true, cheerUntil: 0,
  players: [],
  passFrom: new THREE.Vector3(), passTo: new THREE.Vector3(),
  ballFrom: new THREE.Vector3(), ballSpot: new THREE.Vector3(), shotTarget: new THREE.Vector3(),
};
const propMeshes = new Map();
const ragMeshes = new Map();
/* Phase 2 candidate: continuous skinned hero driven by the same eleven bodies. */
let heroSkinned = null;
let heroVisualId = null;
let heroVisualKind = null;
let heroActorSerial = 0;
let heroUpgradeToken = 0;
let shopGroups = new Map();
let animals = null;
let signals = null;
let chimneys = []; // the brick stacks on the shop roofs
// the junction's light cycle, in seconds of simulated time
const LIGHT_STATE = { ew: 'green', ns: 'red' };
const scratch = new THREE.Vector3();
const dummy = new THREE.Object3D();
const UP = new THREE.Vector3(0, 1, 0);
const bandDir = new THREE.Vector3();

let renderer;
let contextLost = false;
// Phase 17: when the device cannot open any WebGL view, the menus still boot
// without the 3D scene and gameplay asks for the branded recovery card.
let graphicsUnavailable = false;
let graphicsStartupError = null;
let scene;
let camera;
let world;
let events;
let level;
let ragdoll;
// life in a body that is down, and the damage the launch leaves on it
let floorLife = null;
// Phase 09: the runaway shopping cart prototype, built only for Urban Jungle free play
let urbanCart = null;
// Phase 10: the Kraken slide exit prototype, built only in ordinary Splash World
let krakenExit = null;
let lastSeat = null;
let bodyDamage = null;
let boxGeo;
let barrelGeo;
let bands = [];
let bandMat = null;
let launcherKick = 0;
let launchHold = 0;   // the beat where the camera stays on the rig as he is shot out
// the equipped flyer's voice, kept here so the release can scream without
// resolving the roster mid-launch
let heroCue = { profile: 'casual', pitch: 1 };
let heroCueId = 'noah';
// Phase 07: the seven women's recovery lines, launch gestures and delayed
// reactions now live in the shared crash-presentation table.  The male cast
// keeps its existing behaviour and has no entry there.
let aimChevrons;
let aimDots;
let aimRing;
const chevA = new THREE.Vector3();
const chevB = new THREE.Vector3();
const chevDir = new THREE.Vector3();
const chevToCam = new THREE.Vector3();
const chevX = new THREE.Vector3();
const chevY = new THREE.Vector3();
const chevZ = new THREE.Vector3();
const chevScale = new THREE.Vector3();
// scratch for the ladder walk: no per-frame allocation in the hot path
const chevPts = new Float32Array(CONFIG.launch.chevrons * 3);
const chevTan = new Float32Array(CONFIG.launch.chevrons * 3);
const chevSize = new Float32Array(CONFIG.launch.chevrons);
const dotPts = new Float32Array(CONFIG.launch.dots * 3);
const dotSize = new Float32Array(CONFIG.launch.dots);
let aimMarker;
let splashRing;
let splashTime = 0;
let underwaterTint = null;
let underwaterOn = 0;
let splashSize = 1;              // a pool splash is wide, a fountain splash is huge
let lastPoolSplash = -99;
let lastHotelChute = -99;
// The hotel express: the lobby doors take a body in and the vent above the
// parapet throws it back into the square. The ride is a short authored move and
// the way out is a normal ragdoll launch, so every frame after it is pure
// physics. No Ouch is spent or returned here.
const hotelExpress = { phase: 'idle', t: 0, cool: 0, from: null, puffed: false, open: 0 };
let hotelDoorLeaves = null;
// The volcano can only throw the body once every few seconds, so a body that
// lands back in the chamber is not fired again on the same frame.
let lastEruption = -99;
// Phase 15: a short authored camera assist keeps the flyer and the landmark
// framed during the two special launches. It changes only the lens, never the
// flyer's path.
const specialCam = { kind: null, until: 0, x: 0, z: 0, top: 0, dirX: 0, dirZ: 0 };
// Glass taken out during the current throw: every further pane pays more, so a
// flight that goes through a whole front is worth chasing.
let glassThisLaunch = 0;
// Trees taken down during the current throw: every further tree pays more, so a
// run through the park's wood turns into a chain of its own.
let treesThisLaunch = 0;
let simTime = 0;
let shake = 0;
let baseFov = CONFIG.camera.fovPortrait;
let fovTarget = CONFIG.camera.fovPortrait;  // where a fold wants the lens: baseFov eases here
let fovKick = 0;                 // 1 just after release, decaying to 0
let launchBlend = 0;             // seconds of fast camera catch-up after release
let launcherLoad = 0;            // 0 at rest, 1 at a full pull: drives the whole rig
let slingPull = 0;               // normalised pull shared by pose, bands, camera and creak
let launcherVel = 0;             // the rig's spring velocity: the snap lives here
let loadIn = 1;                  // 0..1: the flyer stepping back onto the deck
// seconds the elastic and the slingshot itself stay on screen after the
// release: the rig has done its job the moment the flyer is away
const SLING_OUT = 0.32;
let slingOut = 0;
let slingAway = false;           // true from the release until the next turn
let pendingRelease = null;       // valid gesture waiting for the next physics tick
let releaseSerial = 0;           // launcher fired count for diagnostics
let lastReleaseInfo = null;      // sampled handoff record for diagnostics
let trajDebug = null;            // dev-only trajectory overlay (?traj=1)
let lastCreak = 0;               // throttles the stretch squeak
let lastComboTone = 1;           // the last combo step that got its chime
let nextObjectAudio = 0;         // throttles the rolling / landing prop scan
let lastOffMap = -99;            // last time a body was put back inside the level
let nextBodyAudio = 0;          // throttles the body roll / skid scan
let hitStop = 0;                     // frozen physics after the first hard contact
let settleAccum = 0;                 // time since the props were last swept for sleep
let lastFreeze = -99;            // throttles the extreme-hit freeze
let lastReact = -99;             // throttles the ragdoll's collision reactions
let lastPunch = -99;             // throttles the camera shove
let punchTime = 0;               // camera shove, decaying
let punchAmp = 0;
const punchDir = { x: 0, z: 0 };
const blasts = [];
const chainTimers = new Set();
// Queued chain bangs, keyed by prop, so a pause can freeze the fuse and a
// resume can light it again with the time that was left.
const chainPending = new Map();
let blastGeo;
let ringGeo;
let launcher = null;
let city = null;
let subway = null;
let debris = null;
let dust = null;
let effects = null;

let keyLight = null;
let hemi = null;                // the hemisphere fill light
let rim = null;                 // the cool rim fill light
let heli = null;                // the first chopper; the theme park flies two
const helis = [];               // every chopper on this level
/* the theme park's night fill: a small warm lamp that rides with the flyer */
let heroLamp = null;
// the level's fixed time of day: street and water park are day, theme park is night
let timeOfDay = timeForLevel(LEVEL_ID);
let envBase = null;
const sunDir = new THREE.Vector3(28, 44, 20).normalize();
const shadowFocus = new THREE.Vector3(42, 0, 0);
let lastTrail = -9;
let lastNpcTime = 0;
let lastBikeTime = 0;
const tipVec = new THREE.Vector3();
const bandA = new THREE.Vector3();
const bandB = new THREE.Vector3();
const bandFace = new THREE.Vector3();
const stepDir = new THREE.Vector3();
let lastFrame = 0;
let accumulator = 0;
/* Phase 8: development-only dead-stop tracker; null in production builds. */
let stopCoverage = null;
let stopRecorded = false;
/* OUCH! DAILY LAUNCH: the arena's painted half, the confetti cannon and the one
   run the player gets per day. */
let dailyVisuals = null;
/** The theme park's painted half: castle, wheel, midway, fence. */
let themeRoot = null;
let confetti = null;
let dailyRun = null;
/** The last forecast the daily's aim indicator drew, for the debug window. */
let dailyPrediction = null;
let dailyHintAt = 0;
let wheelSector = -1;
// steering the flyer: one thumb at a time, plus the arrow keys for a keyboard
const airSteer = { id: null, x0: 0, y0: 0, x: 0, y: 0, keys: new Set() };
const AIR_KEYS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};
let airStick = null;
let airHintShown = false;
let shadowClock = 0;            // the shadow map runs at 30 Hz, not every frame
let lastWaveSeq = -1;           // the last wave the wave pool has thrown
let renderDirty = true;         // menus and pause draw only when asked
let forceSync = true;           // a reset re-syncs every prop once
let movers = null;              // kinematic props, gathered once per turn
let heliBlastTimer = 0;         // the second crash blast, cancelled on reset
const blastLights = [];
let nextBlastLight = 0;

const game = {
  state: 'boot',
  turn: 1,
  scoreTotal: 0,
  scoreLaunch: 0,
  ouch: CONFIG.ouch.start,
  // how many lunges this launch has taken. The bounce reads this, not the
  // meter, so Ouch handed back by a bump or a slam never restores the hop.
  ouchUses: 0,
  lastWaterOuch: -99,             // the last splash that handed Ouch back
  countdown: null,
  grace: null,
  idleTime: 0,                    // seconds stood on the ground with Ouch in hand, no lunge
  idleOut: false,                 // the inactivity clock has handed over to the countdown
  scoringIdle: null,              // Phase 3: stationary/perched/floating/submerged idle kind
  stillAnchor: null,              // Phase 4: where the body last counted as moving
  stillFor: 0,                    // Phase 4: seconds spent shaking in one spot
  restTimer: 0,
  // Phase 06: Simone's in-run count-in and its first quiet recovery
  simoneCount: null,
  crashCue: null,                 // Phase 07: launch gesture, pending comeback, delayed reaction
  chainTypes: new Set(),
  combosDone: new Set(),
  lastChainHit: -99,
  launchStart: 0,
  scoreTier: 0,
  hitIds: new Set(),
  vehicleIds: new Set(),
  // the launch's own telemetry, for the legendary tier: how high it went, how
  // fast, how long it stayed up, how much it turned, and what it hit in what order
  flight: { yMax: 0, vMax: 0, air: 0, turns: 0, last: 0 },
  notes: {},
  seq: [],
  shotPower: 0,
  pendingEnd: 0,
  endReason: null,
  impactDone: false,
  // per-run bank state, cleared at every new launch
  runBanked: false,
  runEarnedBase: 0,
  settleTimer: 0,
  // a vehicle that keeps shoving the body pays a growing bonus while it lasts
  dragId: null,
  dragCount: 0,
  dragNext: 0,
  dragUntil: 0,
};

// phase 11: how every prop was standing at release, and the scan clocks
const toppleBase = new Map();
let nextToppleScan = 0;
let nextNearMiss = 0;

const aim = {
  id: null, startX: 0, startY: 0, x: 0, y: 0, moved: 0,
  power: 0, yaw: 0, pitch: defaultPitch(),
};
const steer = { id: null, x0: 0, y0: 0, x: 0, y: 0, yaw: 0 };
const orbit = { id: null, x: 0, y: 0, yaw: 0, pitch: 0 };
let spinId = null;
let spinStartX = 0;
let poseAngle = 0;
let spinValue = 0;
let swipe = null;
// a press that has not moved yet: if it stays put it turns into a camera look
let lookHold = null;

const cam = {
  yaw: 0,
  pos: new THREE.Vector3(),
  look: new THREE.Vector3(),
};
const camWant = new THREE.Vector3();

// sound before anything else: if the browser lets a page play without a
// gesture (a returning visitor, an installed app) the music is already running
// behind the intro; if not, the very first thing the player does starts it
installAudioUnlock();

/* An access gate is an explicit trip to the screen that sells or explains the
   destination. It clears any recovery request and uses a single-use menu
   transition, so the page it lands on never loops and never flashes the studio
   card on the way. */
if (ACCESS_BLOCK) {
  routeBlocked = true;
  removeRouteRecord(sessionStore, ROUTE_RECOVERY_KEY);
  const screen = SAFE_MENU_SCREENS.includes(ACCESS_BLOCK.screen) ? ACCESS_BLOCK.screen : 'levels';
  writeRouteRecord(sessionStore, ROUTE_TRANSITION_KEY, createTransitionRequest({ kind: 'menu', menu: screen, label: 'LOADING' }));
  setRouteOverlay(true, 'LOADING');
  const search = menuSearch(screen, { search: window.location.search });
  window.location.replace(routeHref(window.location.pathname, search));
}

/* Recovery card state: Retry repeats the requested destination through a fresh
   single-use request, and Back cancels it for the screen that explains the
   destination. Both buttons lock at once, so a double tap cannot reload twice. */
let recoveryContext = null;
let recoveryBusy = false;
let recoveryReason = null;
let lastRecovery = null;
let lastStartupError = null;
let contextRestorePending = false;

if (!routeBlocked) boot().catch((err) => {
  // Phase 4: a failed start shows the branded recovery card instead of the
  // gameplay HUD over a black canvas. The body keeps `booting`, so the HUD,
  // floaters and effects stay hidden until initialization succeeds.
  const card = document.getElementById('boot-splash');
  if (card) card.remove();
  document.getElementById('boot')?.classList.add('hidden');
  // A startup exception is separate from a lost graphics context: the card
  // says the game could not start, and the diagnostics keep the two reasons
  // apart. A lost context is handled by the context guard in initThree.
  lastStartupError = {
    message: err && err.message ? err.message : String(err || ''),
    at: Date.now(),
    contextLost: !!contextLost,
    hasRenderer: !!renderer,
  };
  gfxTrace('startup-exception', lastStartupError);
  const copy = startupRecoveryCopy(lastStartupError.message);
  // The normal diagnostics window is installed only after a successful boot.
  // A debug-only readout still lets a test tell a startup exception apart from
  // a lost graphics context on this failed page.
  if (import.meta.env.DEV || PARAMS.has('diag')) {
    window.__ouchBootFailure = () => ({
      startupError: lastStartupError ? { ...lastStartupError } : null,
      recovery: {
        visible: !!(document.getElementById('recovery') && !document.getElementById('recovery').classList.contains('hidden')),
        reason: recoveryReason,
        context: recoveryContext,
      },
      contextLost: !!contextLost,
      gfx: gfxSnapshot(),
    });
  }
  showRecovery({
    ...copy,
    destination: AUTO_START ? currentDestination() : null,
    menu: OPEN_SCREEN || null,
    reason: 'startup-exception',
  });
  console.error(err);
});

/** True when a startup error is a WebGL context or renderer failure. */
function isWebGLFailure(err) {
  const msg = err && err.message ? err.message : String(err || '');
  return /webgl|creating webgl|graphics context/i.test(msg);
}

/** One copy of the startup failure card, shared by every startup path. */
function startupRecoveryCopy(rawMessage) {
  const raw = rawMessage || 'Error creating WebGL context.';
  const webgl = isWebGLFailure(raw);
  return {
    kicker: '3D VIEW UNAVAILABLE',
    title: 'COULD NOT START THE GAME',
    text: webgl
      ? 'This browser or device could not open the 3D graphics view (WebGL). Turn on hardware acceleration or use a newer browser, close other tabs and apps, then tap TRY AGAIN.'
      : 'Your browser or device could not open the 3D graphics view. Close other tabs or apps, then tap TRY AGAIN.',
    detail: webgl ? `${raw} WebGL may be turned off or unsupported on this device.` : raw,
  };
}

/**
 * A cheap throwaway probe so a device without WebGL 2 can still reach the menus.
 * Three r169 only creates WebGL 2 renderers, so a WebGL 1-only device would pass
 * an old WebGL 1 probe and then crash in the renderer. Ask for WebGL 2 only.
 */
function hasWebGLSupport() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    const lose = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_lose_context') : null;
    if (lose && typeof lose.loseContext === 'function') lose.loseContext();
    return true;
  } catch (err) {
    return false;
  }
}

/** The 3D view cannot open on this device: explain why, with Retry and Back. */
function showGraphicsUnavailable({ destination = null, menu = null } = {}) {
  const raw = graphicsStartupError && graphicsStartupError.message
    ? graphicsStartupError.message
    : 'Error creating WebGL context.';
  if (!lastStartupError) {
    lastStartupError = {
      message: raw,
      at: Date.now(),
      contextLost: !!contextLost,
      hasRenderer: !!renderer,
    };
    gfxTrace('startup-exception', lastStartupError);
  }
  showRecovery({
    ...startupRecoveryCopy(raw),
    destination,
    menu: menu && SAFE_MENU_SCREENS.includes(menu) ? menu : null,
    reason: 'startup-exception',
  });
}

function setRecoveryBusy(busy) {
  recoveryBusy = !!busy;
  for (const id of ['recovery-retry', 'recovery-back']) {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = recoveryBusy;
  }
}

/** Show the OUCH recovery card. Used for a failed start and for a lost WebGL context. */
function showRecovery({ kicker = '3D VIEW UNAVAILABLE', title = 'COULD NOT START THE GAME', text = '', detail = '', destination = null, menu = null, reason = 'startup-exception' } = {}) {
  const box = document.getElementById('recovery');
  if (!box) return;
  const k = document.getElementById('recovery-kicker');
  const t = document.getElementById('recovery-title');
  const p = document.getElementById('recovery-text');
  const d = document.getElementById('recovery-detail');
  if (k) k.textContent = kicker;
  if (t) t.textContent = title;
  if (p) p.textContent = text;
  if (d) d.textContent = detail;
  recoveryReason = reason;
  recoveryContext = {
    destination: destination ? normalizeDestination(destination) : null,
    menu: menu && SAFE_MENU_SCREENS.includes(menu) ? menu : null,
  };
  lastRecovery = {
    reason,
    at: Date.now(),
    destination: recoveryContext.destination ? { ...recoveryContext.destination } : null,
    menu: recoveryContext.menu,
  };
  gfxTrace('recovery-show', lastRecovery);
  setRecoveryBusy(false);
  box.classList.remove('hidden');
  document.body.classList.add('recovery-open');
  const retry = document.getElementById('recovery-retry');
  if (retry && !retry.dataset.bound) {
    retry.dataset.bound = '1';
    retry.addEventListener('click', retryFromRecovery);
  }
  const back = document.getElementById('recovery-back');
  if (back && !back.dataset.bound) {
    back.dataset.bound = '1';
    back.addEventListener('click', backFromRecovery);
  }
  if (retry) retry.focus({ preventScroll: true });
}

function retryFromRecovery() {
  if (recoveryBusy) return;
  setRecoveryBusy(true);
  const ctx = recoveryContext || {};
  const dest = ctx.destination;
  gfxTrace('recovery-retry', { reason: recoveryReason, destination: dest ? { ...dest } : null });
  removeRouteRecord(sessionStore, ROUTE_TRANSITION_KEY);
  const here = `${window.location.pathname}${window.location.search}`;
  if (!dest) {
    // a menu load has no map to restore: reload the menu through a neutral
    // loading view so the studio card never replays; a bare cold failure just
    // reloads the same page once
    const screen = ctx.menu && SAFE_MENU_SCREENS.includes(ctx.menu) ? ctx.menu : null;
    if (!screen) {
      routeTrace.navigations.push({ at: Math.round(performance.now()), kind: 'retry', to: 'reload' });
      window.location.reload();
      return;
    }
    const search = menuSearch(screen, { search: window.location.search });
    writeRouteRecord(sessionStore, ROUTE_TRANSITION_KEY, createTransitionRequest({ kind: 'menu', menu: screen, label: 'LOADING' }));
    setRouteOverlay(true, 'LOADING');
    const menuHref = routeHref(window.location.pathname, search);
    routeTrace.navigations.push({ at: Math.round(performance.now()), kind: 'retry', to: `?${search}` });
    if (menuHref === here) window.location.reload();
    else window.location.href = menuHref;
    return;
  }
  routeTrace.navigations.push({ at: Math.round(performance.now()), kind: 'retry', to: labelForDestination(dest) });
  const request = createRecoveryRequest(dest, { flyer: roster.selected().id });
  writeRouteRecord(sessionStore, ROUTE_RECOVERY_KEY, request);
  setRouteOverlay(true, labelForDestination(dest));
  const href = routeHref(window.location.pathname, playSearch(dest, { search: window.location.search, play: false }));
  if (href === here) window.location.reload();
  else window.location.href = href;
}

function backFromRecovery() {
  if (recoveryBusy) return;
  setRecoveryBusy(true);
  const ctx = recoveryContext || {};
  gfxTrace('recovery-back', { reason: recoveryReason, destination: ctx.destination ? { ...ctx.destination } : null });
  // Back is an explicit cancel: the recovery request is cleared before the menu
  // opens, and the menu opens through a single-use transition with no flash.
  clearStoredRoute();
  const screen = ctx.destination
    ? menuBackFor(ctx.destination)
    : (ctx.menu && SAFE_MENU_SCREENS.includes(ctx.menu) ? ctx.menu : 'title');
  const search = menuSearch(screen, { search: window.location.search });
  writeRouteRecord(sessionStore, ROUTE_TRANSITION_KEY, createTransitionRequest({ kind: 'menu', menu: screen, label: 'LOADING' }));
  setRouteOverlay(true, 'LOADING');
  routeTrace.navigations.push({ at: Math.round(performance.now()), kind: 'back', to: `?${search}` });
  window.location.href = routeHref(window.location.pathname, search);
}

function hideRecovery() {
  const box = document.getElementById('recovery');
  if (box && !box.classList.contains('hidden')) {
    gfxTrace('recovery-hide', { reason: recoveryReason });
  }
  box?.classList.add('hidden');
  document.body.classList.remove('recovery-open');
  recoveryReason = null;
  setRecoveryBusy(false);
}

/** Gameplay cannot be seen while its context is lost: offer restore or a retry. */
function showGameplayRecovery() {
  if (recoveryReason === 'context-loss' && recoveryContext && recoveryContext.destination) return;
  showRecovery({
    kicker: 'GRAPHICS INTERRUPTED',
    title: 'THE 3D VIEW STOPPED',
    text: 'The device paused the 3D graphics view. It will come back by itself when the device is ready, or tap TRY AGAIN to reload this destination.',
    detail: '',
    destination: currentDestination(),
    menu: null,
    reason: 'context-loss',
  });
}

async function boot() {
  // challenges, rewards and the daily rotation belong to the level on screen
  missions.setLevel(LEVEL_ID);
  if (!hasWebGLSupport()) {
    graphicsUnavailable = true;
    graphicsStartupError = new Error('Error creating WebGL context.');
    lastStartupError = {
      message: graphicsStartupError.message,
      at: Date.now(),
      contextLost: !!contextLost,
      hasRenderer: false,
    };
    gfxTrace('startup-exception', lastStartupError);
    gfxTrace('graphics-unavailable', { reason: 'webgl-unavailable' });
  }
  if (!graphicsUnavailable) {
    if (PROTO_KIND === 'd') {
      // Candidate hero only: if the asset cannot load, the shipping Noah is used.
      try { await preloadSkinnedHero(); } catch (err) { console.warn('skinned hero unavailable, using shipping hero', err); }
    }
    // Phase 8: only the flyer this run will use is awaited. Owned and other
    // roster flyers load on demand from the roster, gallery and visible store
    // cards, through the bounded queue in skinnedHero.js. A slow or failed GLB
    // falls back to that flyer's old builder after a short wait and never blocks
    // the game; the selected flyer keeps priority if it arrives later.
    if (PROTO_KIND !== 'd') {
      const bootHeroId = roster.selected().id;
      const heroLoad = preloadSkinnedHero(bootHeroId, { priority: 0 }).then(() => true).catch((err) => {
        console.warn('skinned hero unavailable, using shipping builder', err);
        return false;
      });
      let timer = 0;
      const timed = await Promise.race([
        heroLoad,
        new Promise((resolve) => { timer = window.setTimeout(() => resolve('timeout'), 5000); }),
      ]);
      if (timer) window.clearTimeout(timer);
      if (timed === 'timeout') {
        console.warn('skinned hero still loading, using the shipping fallback until it arrives');
        // If the menu is bypassed (?play=1), upgrade the waiting flyer in place
        // once the GLB arrives, but only while the rig is still at rest.
        heroLoad.then((ok) => {
          if (!ok || !ragdoll || heroSkinned) return;
          if (roster.selected().id !== bootHeroId) return;
          if (game.state === 'aim' || game.state === 'loading') applyHeroCharacter(false);
        });
      }
    }
    await RAPIER.init();
    try {
      initThree();
    } catch (err) {
      // A missing WebGL context is not fatal to the menus: boot a menu-only
      // shell and let Play or Resume explain that the 3D view is unavailable.
      if (renderer || !isWebGLFailure(err)) throw err;
      graphicsUnavailable = true;
      graphicsStartupError = err;
      lastStartupError = {
        message: err && err.message ? err.message : String(err || ''),
        at: Date.now(),
        contextLost: !!contextLost,
        hasRenderer: false,
      };
      gfxTrace('startup-exception', lastStartupError);
      gfxTrace('graphics-unavailable', { reason: 'renderer-create-failed' });
      console.warn('WebGL unavailable, opening menus without the 3D view', err);
    }
  }
  if (!graphicsUnavailable) {
    initPhysics();
    initInput();
  }
  // RETRY sends only the flyer back to the sling: everything hit, broken,
  // moved or knocked over stays as it is, and every ride keeps running from
  // where it was. Only RESTART LEVEL (pause card) or RESTART (results card)
  // rebuilds the map. The challenge's own NEXT THROW keeps the wreckage too:
  // that is one run with several throws.
  hud.onAgain(() => retryTurn(false));
  hud.onResultsRetry(() => retryTurn(false));
  hud.onResultsRestart(() => restartLevel());
  hud.onResultsQuit(() => {
    hud.hideResults();
    quitToMenu();
  });
  hud.onResultsShare(async () => {
    const res = await shareResults(hud.resultsData());
    if (res === 'saved') hud.toast('IMAGE SAVED — SHARE IT FROM PHOTOS');
    else if (res === 'failed') hud.toast('COULD NOT MAKE THE IMAGE');
  });
  hud.onRetry(() => {
    // in a challenge, retry means the whole run: the clock, the throws and the
    // arena all start again, so the medal is earned by the same game every time
    if (challenge) {
      restartChallenge();
      return;
    }
    const wasOver = game.state === 'over';
    retryTurn(!wasOver);
  });
  hud.onPause(openPause);
  if (!graphicsUnavailable) resetTurn(true);

  screens = createScreens({
    getParts: () => (ragdoll ? ragdoll.parts : []),
    onPlay: startPlaying,
    playBlocked: () => graphicsUnavailable,
    onQuality: applyQuality,
    onBrightness: (v) => { canvas.style.filter = `brightness(${v})`; },
    onSound: (v) => audio.setVolume(v),
    onMute: (m) => audio.setMuted(m),
    onBrandCue: (stage) => audio.brandCue(stage),
    // the hanging wordmark's own sounds: a hum while handled, a thump on a tap,
    // crackle when shaken — all on the existing UI bus, mute and volume
    onSignAudio: (kind, value) => audio.neon(kind, value),
    onMusicVolume: (v) => audio.setMusicVolume(v),
    // the playlist is the game's background music: it starts on the first menu
    // and keeps playing into a level, the results and back out again. No screen
    // ever stops it, so a song is never cut in the middle of a launch.
    onMenuMusic: (on) => {
      if (!on) return;
      // A menu opened over a live run (HINTS from the pause screen) must not
      // bring the menu song back: the run owns the sound until the player
      // leaves it, and a song that came back here would follow them into play.
      if (app.playing) return;
      audio.startMusic();
    },
    // the player card on the title screen
    music: {
      now: () => audio.music.now(),
      next: () => audio.music.next(),
      prev: () => audio.music.prev(),
      select: (i) => audio.music.select(i),
      toggleMute: () => audio.music.toggleMute(),
      subscribe: (fn) => audio.music.subscribe(fn),
      tracks: audio.music.tracks,
    },
    // the loading card is the first second of a level: the menu song goes as
    // soon as the card opens, and the lobby muzak takes the room
    onLiftMusic: (on) => {
      if (on) {
        audio.stopMenuMusic(0.4);
        audio.startLiftMusic();
      } else {
        audio.stopLiftMusic();
      }
    },
    onResume: () => resumeGame(),
    onPauseReplay: () => openPauseReplay(),
    onRestartLevel: () => restartLevel(),
    onQuit: () => quitToMenu(),
    pauseInfo: () => pauseInfo(),
    // OUCH! DAILY LAUNCH: the free shot at the prize wheel. Walking into the
    // venue is free and the window is spent by fire(), at the release: consuming
    // it here would make the arena's own "is the day spent?" check read yes on
    // arrival, so the sling stayed stowed and the card said COMPLETED FOR TODAY
    // before the player had ever pulled back.
    onDailyLaunch: () => {
      // a clean venue URL: no stale menu parameter, and the flyer is kept
      navigateToPlay({ level: 'daily', challenge: null });
    },
    onChallenge: (id) => launchChallenge(id),
    onChallengeRetry: () => restartChallenge(),
    onChallengeNext: (id) => launchChallenge(id),
    onChallengeExit: () => quitToChallengeHub(),
    store: { purchases, ledger },
    onScreen: (name) => {
      // in a menu the street is still there, just behind the music
      audio.setMenuMode(!!name);
      audio.menu(name);
    },
    onPurchaseCue: (kind = 'store') => (kind === 'unlock' ? audio.unlock() : audio.purchase()),
    // the options card's TEST SOUND: the menu's own confirmation cue, on the
    // sound bus and at the volume the slider is set to, so it is the real mix
    onTestSound: () => audio.ui('start'),
    onCharacterCue: (c) => {
      if (audio.state().muted) return false;
      return audio.characterCue(c.cue.profile, c.cue.pitch) !== false;
    },
    // Phase 3/06 performance markers: one cue per fire, never while muted;
    // the cancel/switch silence message stops every scheduled performance voice
    onPerformanceCue: (c) => {
      if (c.kind === '__stop__') {
        audio.stopPerformanceCue();
        return true;
      }
      if (audio.state().muted) return false;
      return audio.performanceCue(c.kind, c.gain) !== false;
    },
  });
  screens.fillPortrait();
  game.state = 'menu';
  // the studio card index.html painted has handed over to the splash or, when a
  // level switch reloaded us, straight to the sling
  document.body.classList.remove('booting');
  document.getElementById('boot').classList.add('hidden');
  // the script watchdog can stop now; a late boot also dismisses its card
  if (typeof window.__ouchBootReady === 'function') window.__ouchBootReady();
  if (graphicsUnavailable) {
    if (AUTO_START) {
      // the 3D destination cannot start: show the recovery card over the
      // matching menu page so Back lands on a working, non-3D screen
      const dest = currentDestination();
      screens.start({ skipSplash: true });
      screens.show(menuBackFor(dest));
      setRouteOverlay(false);
      showGraphicsUnavailable({ destination: dest, menu: OPEN_SCREEN || null });
    } else {
      screens.start({ skipSplash: !!OPEN_SCREEN });
      if (OPEN_SCREEN) screens.show(OPEN_SCREEN);
      if (ROUTE_NAV) completeRouteEntry('menu');
    }
  } else {
    // arriving on the hub from a finished run skips the studio card entirely
    screens.start({ skipSplash: AUTO_START || !!OPEN_SCREEN });
    // the hub reopens on the page it left from, with its medals up to date
    if (OPEN_SCREEN) screens.show(OPEN_SCREEN);
    if (AUTO_START) {
      // play=1 stays in the address until the first playable frame: a reload
      // before that keeps its destination. completeRouteEntry cleans it.
      routePending = true;
      startPlaying();
    } else if (ROUTE_NAV) {
      // a menu continuation has arrived: drop the neutral loading view
      completeRouteEntry('menu');
    }
  }
  if (import.meta.env.DEV || new URLSearchParams(window.location.search).has('diag')) {
    try { installDiagnostics(); } catch (err) {
      if (!graphicsUnavailable) throw err;
      console.warn('[ouch] diagnostics unavailable without the 3D view', err);
    }
  }
  // Phase 8: the dead-stop tracker is loaded in development only. It has no
  // effect on saves, wallet, missions or physics and is absent from release.
  if (import.meta.env.DEV && !graphicsUnavailable) {
    import('./dev/stopCoverage.js').then(({ createStopCoverage }) => {
      stopCoverage = createStopCoverage();
      if (window.__ouch) {
        window.__ouch.stops = (opts) => stopCoverage.report(opts);
        window.__ouch.resetStops = (levelId = null) => stopCoverage.reset(levelId);
        window.__ouch.nearestThing = (x, y, z) => stopCoverage.nearest(LEVEL_ID, level, x, y, z);
        window.__ouch.recordStop = (x, y = 1, z = 0, kind = 'stationary') => {
          const near = stopCoverage.nearest(LEVEL_ID, level, x, y, z);
          return stopCoverage.record({
            level: LEVEL_ID, x, y, z, kind,
            nearestDistance: near.distance === null ? Infinity : near.distance,
            nearestType: near.type, nearestId: near.id,
          });
        };
      }
    }).catch((err) => console.warn('[ouch] stop coverage unavailable', err));
  }
  if (!graphicsUnavailable) {
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }
}

/** Development-only counters for the performance pass: draw calls, bodies,
 *  colliders, scene objects and texture memory. Stripped from production builds. */
function installDiagnostics() {
  window.__ouch = {
    renderer, scene, camera, world, level, city,     ragdoll, game, debris, dust, effects, audio, injuries, missions, wallet, hud,
    // dev-only: which platform and shell the shared platform layer detected
    platform: () => detectPlatform(),
    // dev-only: hydrant spray test hooks for the phase 14 route evidence
    hydrantSprays: () => hydrantSprays,
    // dev-only: apply moving-traffic damage by hand so the dents and cracked
    // glass can be checked without waiting for a lucky throw
    trafficHit: (id = 'drive1', rank = 2) => {
      const p = level.props.find((q) => q.id === id);
      if (!p) return null;
      trafficDamage(p, { prev: { x: 1, y: 0, z: 0.2 } }, rank, 9);
      return { stage: p.trafficDamage || 0, cracked: !!p.glassCracked, meshes: (vehicleDents.get(id) || []).length };
    },
    hydrantSpray: (id = 'hydrant1', dir = null) => {
      const p = level.props.find((q) => q.id === id);
      if (!p) return null;
      const d = dir || hydrantSprayDir(p.body.translation(), level.props, { x: 1, z: 0 });
      const hit = triggerHydrant(p, { prev: { x: d.x, y: 0, z: d.z } }, 1, 8);
      return { dir: hit && hit.dir, targets: hit ? hit.targets.map((t) => ({ id: t.prop.id, dist: +t.dist.toFixed(2) })) : [] };
    },
    // dev-only: bounded character-loading cache and queue counters
    skinnedCache: () => skinnedHeroCacheInfo(),
    // dev-only: graphics inventory (contexts, loops, resources, listeners,
    // videos, loss and restoration) and context helpers for the test build
    gfx: () => gfxSnapshot(),
    gfxEvents: (limit = 60) => gfxEvents(limit),
    gfxLose: (owner) => gfxLoseContext(owner),
    gfxRestore: (owner) => gfxRestoreContext(owner),
    gfxCanForceLoss: (owner) => gfxCanForceLoss(owner),
    graphics: () => ({
      available: !graphicsUnavailable,
      error: graphicsStartupError ? (graphicsStartupError.message || String(graphicsStartupError)) : null,
    }),
    // dev-only: recovery reason (startup exception vs lost context) and state
    recovery: () => ({
      visible: !!(document.getElementById('recovery') && !document.getElementById('recovery').classList.contains('hidden')),
      reason: recoveryReason,
      context: recoveryContext ? {
        destination: recoveryContext.destination ? { ...recoveryContext.destination } : null,
        menu: recoveryContext.menu,
      } : null,
      last: lastRecovery ? { ...lastRecovery } : null,
      startupError: lastStartupError ? { ...lastStartupError } : null,
      contextLost: !!contextLost,
      restorePending: !!contextRestorePending,
    }),
    previews: () => (screens && typeof screens.previewDebug === 'function' ? screens.previewDebug() : null),
    portraitCache: () => (screens && typeof screens.previewDebug === 'function' ? screens.previewDebug().portraitCache : null),
    // dev-only: the live gameplay actor, so reuse can be proven by identity
    // dev-only: Phase 07 crash-presentation track (anticipation, pending comeback, reaction)
    crashCue: () => (game.crashCue ? JSON.parse(JSON.stringify(game.crashCue)) : null),
    crashReplay: () => {
      if (!replayStudio || !replayStudio.active) return null;
      const dbg = replayStudio.debug ? replayStudio.debug() : null;
      return replayCrashOverlay(lastReplayClip ? lastReplayClip.events : [], dbg ? dbg.t : 0, heroCueId);
    },
    heroActor: () => ({
      id: heroVisualId,
      kind: heroVisualKind,
      skinnedId: heroSkinned ? heroSkinned.id : null,
      uuid: heroSkinned && heroSkinned.root ? heroSkinned.root.uuid : null,
      serial: heroActorSerial,
    }),
    // dev-only: the daily arena's live dressing, so a check can drive the crowd
    dailyVisuals: () => dailyVisuals,
    // dev-only: the breakable registry, so a sign audit can ask what is registered
    breakers,
    // dev-only: the metro, so its wreck can be driven by hand in a test
    subway,
    // dev-only: the airborne pose the limbs are being driven into right now
    airPose: () => (ragdoll.airPose ? ragdoll.airPose() : null),
    // dev-only: the life in a body that is down, and the marks the run left on it
    floorLife: () => (floorLife ? floorLife.state() : null),
    // dev-only: the Phase 09 runaway trolley prototype, inert outside Urban Jungle
    urbanCart: () => (urbanCart ? urbanCart.debug() : null),
    // dev-only: the Phase 10 Kraken exit prototype, inert outside ordinary Splash World
    krakenExit: () => (krakenExit ? krakenExit.debug() : null),
    // dev-only: the Phase 11 last-seat prototype, inert outside ordinary Theme Park
    lastSeat: () => (lastSeat ? lastSeat.debug() : null),
    // the same readout for the bystanders and the animals that are down
    crowdFloor: () => [...crowdFloor.entries()].map(([key, life]) => ({
      what: key.prop ? (key.prop.type || 'npc') : `critter:${key.kind}`,
      state: life.state(),
    })),
    knockNpc: (i = 0) => {
      const rig = npcRigs[i];
      if (!rig) return null;
      activateNpc(rig.prop, { x: 1.6, y: 2.6, z: 0 });
      return { at: rig.rig.pelvisPos(), active: rig.active };
    },
    bodyDamage: () => (bodyDamage ? bodyDamage.state() : null),
    painLevel: () => painLevel(),
    // dev-only: put a mark on a part by hand, so the bruise can be looked at
    // without threading a real throw through a prop
    markBody: (part, rank = 2) => (bodyDamage ? bodyDamage.hit(part, rank) : 0),
    // dev-only: make the body on the floor roll now, so the turn can be watched
    // without waiting out the gap
    rollBody: () => (floorLife ? floorLife.roll() : false),
    purchases, ledger, npcRigs, bikeRigs, courtPlay, crowdFocus, crowdAlarm, HOTEL, birds, fairies, animals,
    // dev-only: the shared impact log, so the results numbers can be read back
    impactLog,
    impacts: () => impactLog.summary(),
    // dev-only: the menu screens, so a layout sweep can open any of them by name
    screens,
    // dev-only: fire the fairy hit path by hand, so the score and the sound can be
    // checked without threading a real throw through one
    fairyHit: (hit) => hitFairy(hit),
    // dev-only: the gallery share photograph, as a data URL
    galleryShot: () => screens.galleryShot(),
    galleryShotReady: () => screens.galleryShotReady(),
    // dev-only: the challenge run, its metric and a way to close it out
    challenge: () => challenge,
    challengeValue: () => (challenge ? challengeValue() : null),
    // dev-only: where the sling stands on this level
    slingX: () => CONFIG.launch.origin.x,
    slingRig: () => {
      if (!launcher) return null;
      const tip = launcher.tipPoint(0, new THREE.Vector3());
      const ear = launcher.pouchEar(0, new THREE.Vector3());
      const grip = launcher.gripPoint(0, new THREE.Vector3());
      const handDist = launcher.grips[0].parent ? grip.distanceTo(handA) : null;
      return {
        rootX: launcher.root.position.x,
        rootWorldX: launcher.root.getWorldPosition(new THREE.Vector3()).x,
        pouchX: pouchOrigin(new THREE.Vector3()).x,
        scale: RIG_SCALE,
        load: launcher.load,
        pull: clamp(launcherLoad, 0, 1),
        carriageX: launcher.sled.position.x,
        carriageZ: launcher.sled.position.z,
        carriageWorld: launcher.sled.getWorldPosition(new THREE.Vector3()).toArray(),
        yokeYaw: launcher.yoke.rotation.y,
        deckTop: launcher.deckTop,
        drawWorld: launcher.draw,
        travel: LAUNCHER.travel,
        strapWidth: launcher.strap.width,
        strapThickness: launcher.strap.thick,
        bandCount: bands.filter((b) => b.visible).length,
        height: launcher.height,
        width: launcher.width,
        tip: tip.toArray(),
        pouchEar: ear.toArray(),
        bandLength: tip.distanceTo(ear),
        bandsAtPouch: ear.toArray(),
        handsCleared: launcher.hands.every((h) => !h),
        feetCleared: launcher.feet.every((f) => !f.userData.sole),
        gripHandError: handDist,
        footA: footA.toArray(),
        footB: footB.toArray(),
        leftYaw: aim.yaw,
      };
    },
    // dev-only: pose the sling at an exact pull and aim for the 9-view sweep
    slingPose: (power = 0, yaw = 0, pitch = CONFIG.launch.pitchBase) => {
      aim.power = clamp(power, 0, CONFIG.launch.overReach);
      aim.yaw = yaw;
      aim.pitch = pitch;
      aim.id = null;
      launcherLoad = aim.power;
      launcherVel = 0;
      loadIn = 1;
      slingPull = clamp(aim.power, 0, 1);
      cam.yaw = CONFIG.camera.aimYawBias + yaw * CONFIG.camera.yawFollowAim;
      updateAimVisuals(0);
      return { power: aim.power, yaw: aim.yaw, pitch: aim.pitch };
    },
    // dev-only: fire a real sling shot at an exact power and aim, so the normal
    // sling route can be checked without synthesising pointer drags
    slingFire: (power = 1, yaw = 0, pitch = defaultPitch()) => {
      aim.power = clamp(power, 0, CONFIG.launch.overReach);
      aim.yaw = yaw;
      aim.pitch = pitch;
      aim.id = null;
      aim.moved = 999;
      launcherLoad = aim.power;
      launcherVel = 0;
      loadIn = 1;
      slingPull = clamp(aim.power, 0, 1);
      cam.yaw = CONFIG.camera.aimYawBias + yaw * CONFIG.camera.yawFollowAim;
      updateAimVisuals(0);
      const ok = fire();
      return { ok, pending: !!pendingRelease, power: aim.power, yaw: aim.yaw, pitch: aim.pitch };
    },
    // dev-only: restart the turn in place (same as the retry control)
    restart: () => {
      resetTurn(false);
      return game.state;
    },
    // dev-only: live Phase 15 event state and the flyer's place in the frame
    phase15: () => {
      const p = ragdoll.pelvisPos();
      const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
      return {
        state: game.state,
        sim: +simTime.toFixed(2),
        scoreLaunch: game.scoreLaunch,
        scoreTotal: game.scoreTotal,
        hauntT: +haunt.t.toFixed(3),
        hauntArmed: haunt.armed,
        castleT: +castleChute.t.toFixed(3),
        castleArmed: castleChute.armed,
        castleGateGlow: !!scene.getObjectByName('castle-gate-glow'),
        castleBackGlow: !!scene.getObjectByName('castle-back-glow'),
        hauntPuffs: hauntPuffs.length,
        heroVisible: heroSkinned && heroSkinned.root ? heroSkinned.root.visible !== false : (!ragMeshes.size || [...ragMeshes.values()].every((m) => m.visible)),
        lastEruption: +lastEruption.toFixed(2),
        assist: specialCam.kind && specialCam.until > simTime ? specialCam.kind : null,
        flyer: { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) },
        flyerNdc: { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) },
        flyerOnScreen: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1 && v.z > -1,
        trailCount: scene.getObjectByName('volcano') ? scene.getObjectByName('volcano').children.filter((c) => c.name === 'volcano-lava-trail').length : 0,
        doorGlow: !!scene.getObjectByName('manor-door-glow'),
        silhouette: !!scene.getObjectByName('manor-silhouette'),
      };
    },
    // dev-only: the park express, its keg and the escape
    trainState: () => (level.train ? {
      seated: level.train.seated(ragdoll.pelvisPos()),
      keg: level.train.kegAt(),
      seats: level.train.seats.map((s) => ({ x: +s.x.toFixed(1), z: +s.z.toFixed(1) })),
    } : null),
    trainEscape: () => (level.train ? trainEscape(ragdoll.pelvisPos()) : null),
    // dev-only: the dragon's flight, fire and recovery, for the debug window
    dragonState: () => (dragon ? dragon.snapshot() : null),
    dragon: () => dragon,
    emberState: () => (emberDragon ? emberDragon.snapshot() : null),
    ember: () => emberDragon,
    // dev-only: the news chopper, or null on a level that has none
    heliState: () => (heli ? { mode: heli.mode(), ...heli.position() } : null),
    heli: () => heli,
    /* every chopper on the level, so the debug window can check both */
    helisState: () => helis.map((h) => ({ mode: h.mode(), ...h.position() })),
    // dev-only: the firework show and its live state
    fireworkShow: () => startFireworkShow(level.props.find((p) => p.showRack)),
    fireworkState: () => ({
      active: FIREWORK.active,
      time: +FIREWORK.time.toFixed(2),
      sparks: FIREWORK.sparks.length,
      shells: FIREWORK.shells.length,
    }),
    finishChallenge: (reason = 'diag') => finishChallenge(reason),
    // dev-only: end the turn on demand, to inspect the results screen without
    // waiting out a launch
    endRun: (reason = 'ouch') => endTurn(reason),
    // dev-only: the level's fixed time of day and its live palette
    time: () => timeOfDay,
    // dev-only: start a run on this level without walking the menus, so input
    // can be exercised straight from a fresh page
    start: () => startPlaying(),
    // dev-only: the route resolved for this load, the active screen and the
    // first playable frame, for the level-switch and recovery checks
    route: () => ({
      source: ROUTE_SOURCE,
      requested: { ...routeTrace.requested },
      destination: currentDestination(),
      mode: CHALLENGE ? 'challenge' : IS_DAILY ? 'daily' : 'free',
      activeScreen: screens && screens.current ? screens.current() : null,
      gameState: game.state,
      playing: app.playing,
      entered: routeDone,
      overlay: document.documentElement.classList.contains('route-resume'),
      firstPlayableFrame: routeTrace.firstPlayableFrame,
      recovery: readRouteRecord(sessionStore, ROUTE_RECOVERY_KEY),
      transition: readRouteRecord(sessionStore, ROUTE_TRANSITION_KEY),
      navigations: routeTrace.navigations.slice(-12),
      flyer: roster.selected().id,
      contextLost: !!contextLost,
    }),
    // dev-only: the level card, so its wording and its three seconds can be
    // checked from a test without hunting for the node
    intro: () => ({
      ...levelIntro.info(),
      show: (opts = 'diag') => levelIntro.show(typeof opts === 'string' ? { levelId: opts } : opts),
      reveal: () => levelIntro.reveal(),
      beginFreshSession: (dest = {}) => levelIntro.beginFreshSession(dest),
      hide: () => levelIntro.hide(),
    }),
    // dev-only: the sling's live pull, so a touch gesture can be read back
    aim: () => ({ id: aim.id, power: aim.power, yaw: aim.yaw, pitch: aim.pitch, moved: aim.moved }),
    // dev-only: the physics-tick handoff, recoil and camera framing readouts
    releaseState: () => ({
      pending: pendingRelease ? { power: pendingRelease.power, speed: pendingRelease.speed, spin: pendingRelease.spin } : null,
      serial: releaseSerial,
      last: lastReleaseInfo,
      ragdoll: ragdoll && ragdoll.releaseState()
        ? { serial: ragdoll.releaseState().serial, parts: ragdoll.releaseState().parts, heldPelvis: ragdoll.releaseState().pose?.pelvis || null }
        : null,
      state: game.state,
      turn: game.turn,
      dailyShot: IS_DAILY && dailyRun ? !!dailyRun.shot : null,
      challengeThrows: challenge ? challenge.throwNo : null,
    }),
    cameraFrame: () => cameraFrameInfo(),
    aimLine: () => aimLineProbe(),
    cancelAim: () => { cancelAimPull({ snap: true }); return true; },
    pause: () => { openPause(); return paused; },
    resume: () => { resumeGame(); return !paused; },
    pauseReplay: () => openPauseReplay(),
    // leg/hand follow repair survives launch: followers still ride their drivers
    detailBindings: () => {
      if (!heroSkinned) return null;
      const b = heroSkinned.bones;
      return [['footL', 'shinL'], ['footR', 'shinR'], ['wristL', 'armLL'], ['wristR', 'armLR']].map(([follower, driver]) => ({
        follower,
        driver,
        present: !!(b.get(follower) && b.get(driver)),
        parent: b.get(follower) && b.get(follower).parent ? b.get(follower).parent.name : null,
        follows: !!(b.get(follower) && b.get(driver) && b.get(follower).parent === b.get(driver)),
      }));
    },
    aimPreview: () => ({
      dragging: aim.id !== null,
      dotsVisible: !!(aimDots && aimDots.visible),
      chevronsVisible: !!(aimChevrons && aimChevrons.visible),
      ringVisible: !!(aimRing && aimRing.visible),
      markerVisible: !!(aimMarker && aimMarker.visible),
    }),
    scoringState: () => ({
      idle: game.scoringIdle,
      score: game.scoreLaunch,
      combo: scorer.comboState(simTime),
    }),
    // dev-only: the replay studio, its last clip, and the handles a test needs
    replay: () => ({
      hasClip: !!lastClip,
      capture: !!(replayStudio && replayStudio.captureSupported),
      ...(replayStudio ? replayStudio.debug() : {}),
    }),
    openReplay: () => openReplay(),
    replayLibrary: () => replayRuns.map((c) => ({
        turn: c.meta.turn,
        frames: c.frames,
        live: c.live,
        events: c.events.length,
        dropped: c.dropped,
        bytes: c.bytes,
        score: c.scoreTotal,
        duration: +c.duration.toFixed(2),
        launch: c.meta.launch,
      })),
      replayEvents: (limit = 60) => (lastClip ? lastClip.events.slice(0, limit) : []),
    replaySeek: (t) => replayStudio && replayStudio.seek(t),
    // dev-only: the live recorder, so the sample rate can be checked against the
    // simulated clock instead of against the frame rate
    replayRec: () => (replayRecorder ? { ...replayRecorder.stats(), sim: +simTime.toFixed(2) } : null),
    // dev-only: the pose of the last recorded sample, to compare against playback
    replayLastPose: () => (replayRecorder ? replayRecorder.lastPose() : null),
    // dev-only: first recorded frames, including the held frame at t=0
    replayFrames: (n = 10) => {
      const clip = replayRecorder && replayRecorder.clip;
      if (!clip) return null;
      const data = clip.focus && clip.focus.data;
      const times = [];
      const focus = [];
      for (let i = 0; i < Math.min(n, clip.frames); i += 1) {
        times.push(+(clip.times[i] || 0).toFixed(3));
        if (data) focus.push([+data[i * 7].toFixed(4), +data[i * 7 + 1].toFixed(4), +data[i * 7 + 2].toFixed(4)]);
      }
      const launchEv = clip.events.find((e) => e.type === 'launch');
      return { frames: clip.frames, duration: +(clip.times[clip.frames - 1] || 0).toFixed(3), times, focus, launchT: launchEv ? +launchEv.t.toFixed(3) : null };
    },
    // dev-only: what recording costs per sample and what the library is holding,
    // so the performance claims in the docs can be re-measured
    replayPerf: () => {
      let bytes = 0;
      for (const run of replayRuns) bytes += run.bytes || 0;
      return {
        samples: replayCost.samples,
        avgMs: replayCost.samples ? +(replayCost.totalMs / replayCost.samples).toFixed(3) : 0,
        maxMs: +replayCost.maxMs.toFixed(2),
        lastMs: +replayCost.lastMs.toFixed(3),
        runs: replayRuns.length,
        runLimit: REPLAY_RUNS,
        bytes,
        byteLimit: REPLAY_LIBRARY_BYTES,
        fps: +app.fps || null,
      };
    },
    // dev-only: what the pointer layer is holding, so a gesture can be read
    probe: () => ({
      playing: app.playing,
      paused,
      state: game.state,
      ouch: game.ouch,
      ouchUses: game.ouchUses,
      swipe: swipe ? { id: swipe.id, water: swipe.water === true } : null,
      steer: steer.id,
      orbit: orbit.id,
      lookHold: !!lookHold,
      nudge: canNudge(),
      orbitOk: canOrbit(),
      wet: !!inWaterBody(),
    }),
    audioState: () => ({
      playlist: audio.music.now(),
      menu: audio.musicState(),
      mix: audio.debug().state,
    }),
    pauseState: () => ({
      paused,
      pausedFrom,
      state: game.state,
      sim: +simTime.toFixed(3),
      scoreTotal: game.scoreTotal,
      scoreLaunch: game.scoreLaunch,
      ouch: game.ouch,
      ouchUses: game.ouchUses,
      countdown: game.countdown,
      grace: game.grace,
      idleTime: game.idleTime,
      camera: {
        pos: camera ? camera.position.toArray() : null,
        look: cam.look.toArray(),
        yaw: cam.yaw,
      },
      input: {
        aim: aim.id,
        steer: steer.id,
        orbit: orbit.id,
        swipe: swipe ? swipe.id : null,
        lookHold: !!lookHold,
        spin: spinId,
        airSteer: airSteer.id,
        airKeys: airSteer.keys.size,
      },
      chainPending: chainPending.size,
      chainTimers: chainTimers.size,
      ...pauseInfo(),
    }),
    // dev-only: set off one armed explosive so a real chain can be paused
    detonate: (which = 0) => {
      const armed = level.props.filter((p) => p.explosive && p.armed);
      const prop = armed[Math.max(0, Math.min(armed.length - 1, which))];
      if (!prop) return null;
      explode(prop);
      return { id: prop.id, chainPending: chainPending.size, chainTimers: chainTimers.size };
    },
    // dev-only: step the turn loop by hand. The inactivity window is ten seconds
    // of real play, which is a long wait on a slow renderer; this runs the same
    // code the frame loop runs, so a countdown can be watched frame by frame.
    tickTurn: (frames = 1, h = 1 / 60) => {
      for (let i = 0; i < frames; i += 1) updateTurn(h);
      return { state: game.state, ouch: game.ouch, idleTime: game.idleTime, idleOut: game.idleOut, grace: game.grace };
    },
    // dev-only: advance the live blast flash, used when capture steps physics by hand
    updateBlasts: (dt = 1 / 60) => { updateBlasts(dt); return blasts.length; },
    // dev-only: fast-forward the same physics tick the frame loop runs (release,
    // manor trigger, eruption, turn logic and the live camera) without drawing
    // every substep. Used by the Phase 15 browser route evidence on a slow GPU.
    stepSim: (seconds = 0.1, opts = {}) => {
      const h = CONFIG.physics.timestep;
      // the live frame loop switches the world to a finer step during a fast
      // flight; reset it so the fast-forward ticks advance by exactly h
      if (world.timestep !== h) world.timestep = h;
      const n = Math.max(1, Math.round(seconds / h));
      let stopped = 'time';
      for (let i = 0; i < n; i += 1) {
        if (hitStop > 0) hitStop = Math.max(0, hitStop - h);
        executePendingRelease();
        if (opts.steer && game.state === 'live') {
          const p = ragdoll.pelvisPos();
          if (p.y > CONFIG.air.minY) {
            const yaw = opts.steer.yaw ?? cam.yaw;
            const fw = opts.steer.forward ?? 1;
            ragdoll.pushAir(
              Math.cos(yaw) * CONFIG.air.steerAccel * fw * h,
              CONFIG.air.liftAccel * (opts.steer.up ?? 0) * h,
              Math.sin(yaw) * CONFIG.air.steerAccel * fw * h,
            );
          }
        }
        if (opts.push && game.state === 'live') {
          ragdoll.pushAir(opts.push.x * h, opts.push.y * h, opts.push.z * h);
        }
        ragdoll.clampSpeeds();
        ragdoll.snapshot();
        level.snapshot();
        updateWalkers(h);
        if (level.rides) level.rides.update(h, ragdoll);
        checkHaunt();
        updateHaunt(h);
        checkCastleChute();
        updateCastleChute(h);
        world.step(events);
        drainCollisions();
        if (trajDebug && game.state === 'live') trajDebug.sample(ragdoll.pelvisPos());
        ragdoll.clampSpeeds();
        simTime += h;
        if (replayRecorder && replayRecorder.clip) replayRecorder.sample(h, simTime);
        updateTurn(h);
        updateCamera(h);
        const q = ragdoll.pelvisPos();
        if (opts.until === 'hauntEnter' && level.haunt && inHauntDoor(level.haunt.zone, q)) { stopped = 'hauntEnter'; break; }
        if (opts.until === 'castleEnter' && level.castleChute && inCastleDoor(level.castleChute.zone, q)) { stopped = 'castleEnter'; break; }
        if (opts.until === 'castleBeat' && game.scoreLaunch > (opts.score ?? 0)) { stopped = 'castleBeat'; break; }
        if (opts.until === 'hauntBeat' && game.scoreLaunch > (opts.score ?? 0)) { stopped = 'hauntBeat'; break; }
        if (opts.until === 'eruption' && lastEruption > (opts.before ?? -99)) { stopped = 'eruption'; break; }
        if (opts.until === 'volcanoTrigger' && level.volcanoAt && level.volcanoAt(q)) { stopped = 'volcanoTrigger'; break; }
        if (game.state === 'over' || game.state === 'aim') { stopped = game.state; if (i > 2) break; }
      }
      syncMeshes();
      if (urbanCart) urbanCart.update(1 / 60, simTime);
      if (krakenExit) krakenExit.update(1 / 60, simTime);
      camera.updateMatrixWorld(true);
      if (opts.render !== false) renderer.render(scene, camera);
      return { stopped, state: game.state, sim: +simTime.toFixed(2), score: game.scoreLaunch };
    },
    async showShareCard() {
      const canvas = await drawResultsCard(hud.resultsData());
      canvas.style.cssText = 'position:fixed;left:50%;top:0;transform:translateX(-50%);height:100vh;width:auto;z-index:99;background:#06080a';
      document.body.appendChild(canvas);
      return { width: canvas.width, height: canvas.height };
    },
    snapshot() {
      let meshes = 0;
      let instanced = 0;
      let sprites = 0;
      let objects = 0;
      let visibleMeshes = 0;
      let visiblePointLights = 0;
      let transparentMeshes = 0;
      let doubleSidedTransparent = 0;
      const textures = new Set();
      let texels = 0;
      scene.traverse((o) => {
        objects += 1;
        if (o.isInstancedMesh) instanced += 1;
        else if (o.isMesh) meshes += 1;
        else if (o.isSprite) sprites += 1;
        if ((o.isMesh || o.isSprite) && o.visible) visibleMeshes += 1;
        if (o.isPointLight && o.visible) visiblePointLights += 1;
        const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        let transparent = false;
        for (const mat of mats) {
          for (const key of ['map', 'emissiveMap', 'alphaMap']) {
            const t = mat[key];
            if (t && !textures.has(t)) {
              textures.add(t);
              texels += (t.image?.width || 0) * (t.image?.height || 0);
            }
          }
          if (mat.transparent) {
            transparent = true;
            if (mat.side === THREE.DoubleSide) doubleSidedTransparent += 1;
          }
        }
        if (transparent) transparentMeshes += 1;
      });
      let sleeping = 0;
      for (const p of level.props) if (p.body.isSleeping()) sleeping += 1;
      const info = renderer.info;
      return {
        state: game.state,
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textureCount: info.memory.textures,
        sceneTextures: textures.size,
        textureMB: Math.round((texels * 4) / 1048576),
        programs: info.programs ? info.programs.length : 0,
        objects,
        meshes,
        instanced,
        sprites,
        visibleMeshes,
        props: level.props.length,
        sleepingProps: sleeping,
        bodies: world.bodies.len(),
        colliders: world.colliders.len(),
        visiblePointLights,
        transparentMeshes,
        doubleSidedTransparent,
        debris: debris ? debris.count() : 0,
        heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
        perf: PERF.level,
        quality: qualityTier,
        frameMs: +(PERF.median * 1000).toFixed(1),
      };
    },
    // dev-only: the governor, so a frame budget can be measured, not guessed
    perf: () => ({
      level: PERF.level,
      frameMs: +(PERF.median * 1000).toFixed(1),
      frameP95Ms: +(PERF.slow * 1000).toFixed(1),
      drops: PERF.drops,
      mobile: MOBILE_DEVICE,
      quality: qualityTier,
      higher: qualityHigher,
      pixelRatio: +appliedRatio.toFixed(3),
      buffer: renderer ? [renderer.domElement.width, renderer.domElement.height] : null,
      css: [size.w, size.h],
      boost: BOOST.info(),
      thresholds: {
        dropMs: 24,
        raiseMs: 15.5,
        boostStep: BOOST_STEP,
        pixelFactor: +((1 + BOOST_STEP) ** 2).toFixed(2),
        ...BOOST_LIMITS,
      },
      ...perfKnobs(),
    }),
    setPerf: (n, force = true) => setPerfLevel(n, force),
  };
  // dev-only trajectory overlay: off unless the page asks for ?traj=1 in a dev
  // or diagnostic session, so normal play never loads or draws it
  if (PARAMS.has('traj') && (import.meta.env.DEV || PARAMS.has('diag'))) {
    import('./trajDebug.js').then(({ createTrajectoryDebug }) => {
      trajDebug = createTrajectoryDebug({ scene, levelId: LEVEL_ID });
      trajDebug.show();
      window.__ouch.traj = {
        show: () => trajDebug.show(),
        hide: () => trajDebug.hide(),
        toggle: () => trajDebug.toggle(),
        plot: (o) => trajDebug.plot(o),
        grid: (o) => trajDebug.grid(o),
        clearTrails: () => trajDebug.clearTrails(),
        count: () => trajDebug.count(),
        visible: () => trajDebug.visible(),
      };
    }).catch((err) => console.warn('[ouch] trajectory overlay unavailable', err));
  }
}

/** "PLAY" on the level select: actually hand control to the slingshot. */
function startPlaying(levelId) {
  if (graphicsUnavailable) {
    const dest = normalizeDestination({
      level: levelId || LEVEL_ID,
      challenge: CHALLENGE ? CHALLENGE.id : null,
    });
    showGraphicsUnavailable({ destination: dest, menu: OPEN_SCREEN || null });
    return;
  }
  if (levelId && levelId !== LEVEL_ID) {
    // another world: a fresh play session for the selected map, a clean route
    // URL and a neutral loading view, never a studio flash on the way in
    if (levelAccess.canPlay(levelId)) levelIntro.beginFreshSession({ level: levelId, challenge: null });
    navigateToPlay({ level: levelId, challenge: null });
    return;
  }
  // The menu that asked for Play is usable, but the gameplay view is not:
  // ask for a restore or a controlled retry instead of starting a hidden run.
  if (contextLost) {
    showGameplayRecovery();
    return;
  }
  // No menu preview, reel or shop may keep drawing behind a live gameplay view.
  // The normal shelf path closes the loading card first; this also covers a
  // same-level start from any other screen and the diagnostic start hook.
  if (screens && typeof screens.show === 'function' && typeof screens.current === 'function' && screens.current()) {
    screens.show(null);
  }
  // the menu song ends with the menu. The level has its own bed and its own
  // music, and two songs at once is the one thing a run must never sound like.
  audio.stopMenuMusic(0.5);
  applyHeroCharacter(false);
  app.playing = true;
  // The level's own music starts with the run, never on the menu.
  startLevelMusic();
  paused = false;
  document.body.classList.remove('menu-open');
  game.scoreTotal = 0;
  resetTurn(true);
  applyFixedTime();
  // A same-level Play selection is a fresh session. A boot or a route reload
  // (retry, restart, resume, recovery) carries the session it already had, so
  // the card is shown once and cannot repeat.
  if (levelId) {
    levelIntro.beginFreshSession({ level: LEVEL_ID, challenge: CHALLENGE ? CHALLENGE.id : null });
  }
  // One owner shows the right opening for the resolved mode. If the neutral
  // loading view is still up, the card is held until completeRouteEntry()
  // reveals the playable frame, so a fast load can never hide its three seconds.
  levelIntro.show({
    daily: IS_DAILY,
    playable: OPENING_PLAYABLE,
    levelId: LEVEL_ID,
    challenge: CHALLENGE,
    defer: (routePending && !routeDone) || document.documentElement.classList.contains('route-resume'),
  });
  // a same-level start from a menu link leaves no stale menu parameter behind;
  // a reloaded route keeps play=1 until the first playable frame cleans it
  if (!routePending && window.location.search) markRouteClean(false);
}

/* ------------------------------------------------------------------ pause */

/** Drop every live gesture and timer without touching the paused run. */
function dropLiveInputForPause() {
  // A pull in progress returns to rest, a queued release is dropped and no
  // turn or Daily window is spent.
  cancelAimPull({ snap: true });
  cancelLookHold();
  aim.id = null;
  spinId = null;
  spinStartX = 0;
  poseAngle = 0;
  spinValue = 0;
  steer.id = null;
  steer.x = steer.x0;
  steer.y = steer.y0;
  orbit.id = null;
  airSteer.id = null;
  airSteer.x = airSteer.x0;
  airSteer.y = airSteer.y0;
  airSteer.keys.clear();
  if (airStick) airStick.hide();
  swipe = null;
}

/** What the pause card needs to know about the frozen run. Read-only. */
function pauseInfo() {
  const clip = replayRecorder && typeof replayRecorder.current === 'function'
    ? replayRecorder.current()
    : null;
  const challengeLive = !!(challenge && (challenge.started || challenge.throwNo > 0 || challenge.score > 0 || challenge.done));
  const hasRun = !!(
    pausedFrom === 'live' || pausedFrom === 'over'
    || game.state === 'live' || game.state === 'over'
    || game.scoreTotal > 0 || game.scoreLaunch > 0 || game.ouchUses > 0
    || challengeLive
    || (IS_DAILY && dailyRun && dailyRun.shot)
  );
  return {
    canReplay: !!clip,
    hasRun,
    replayReady: 'WATCH THIS RUN',
    replayReason: 'LAUNCH FIRST',
  };
}

function openPause() {
  if (!app.playing || paused) return;
  // Keep ride ownership and every seated passenger intact: pausing is not a
  // quit, so a rider resumes in the same seat without a second boarding award.
  dropLiveInputForPause();
  paused = true;
  pausedFrom = game.state;
  game.state = 'paused';
  audio.stopFlight();
  freezeBlastChains();
  screens.showPause();
  renderDirty = true;
}

function resumeGame() {
  if (contextLost) {
    // Keep the pause card behind the recovery card so a restore returns to a
    // still-paused run with its state intact, not a hidden paused game.
    if (screens && typeof screens.showPause === 'function') screens.showPause();
    showGameplayRecovery();
    return;
  }
  paused = false;
  game.state = pausedFrom;
  resumeBlastChains();
  renderDirty = true;
  renderer.shadowMap.needsUpdate = true;
  document.body.classList.remove('menu-open');
}

function restartLevel() {
  if (CHALLENGE) {
    restartChallenge();
    return;
  }
  paused = false;
  game.scoreTotal = 0;
  game.scoreLaunch = 0;
  game.turn = 0;
  hud.hideResults();
  document.body.classList.remove('menu-open');
  // soft=false puts every prop, NPC and vehicle back where it started
  resetTurn(true, false, false);
}

function quitToMenu() {
  levelIntro.hide();
  clearRideOwnership();
  clearBlastChains();
  // Daily and challenge runs are separate pages: go to a clean main-menu URL so
  // the arena or challenge cannot reload behind the title. The button says
  // QUIT TO MENU (and MAIN MENU on results), so every route lands on the title.
  pendingRelease = null;
  if (CHALLENGE || IS_DAILY) {
    navigateToMenu('title');
    return;
  }
  paused = false;
  app.playing = false;
  audio.stopFlight();
  // The run is over, so its music and its voices stop with it. The bed stays
  // under the menu at the low menu level, like the street.
  audio.stopParkMusic();
  audio.stopDailyMusic();
  audio.cancelSpeech();
  audio.stopPerformanceCue();
  game.state = 'menu';
  swipe = null;
  aim.id = null;
  aim.power = 0;
  aim.moved = 0;
  steer.id = null;
  orbit.id = null;
  renderDirty = true;
  document.body.classList.add('menu-open');
  screens.show('title');
}

/** graphics preset from the options screen */
/**
 * How many device pixels to draw. Two limits, whichever bites first.
 *
 * Density: a phone needs its own pixels; an iPad or a desktop window is already
 * large, and pushing 1.75x there costs a third of the frame budget for detail
 * nobody sees at arm's length.
 *
 * A pixel budget, on phones only: shading cost grows with the area of the frame
 * while the detail it buys shrinks. The inner display is 820 x 880 CSS, and at
 * 1.75x that is 2.2 megapixels — more than a 1080p desktop — lit by a phone GPU
 * that is also stepping Rapier and drawing a shadow map. Capping the total keeps
 * the cost of a frame flat as the screen grows: the same picture at a third fewer
 * pixels, and less heat and battery spent on them. The outer display (375 x 812)
 * is under the budget already, so it keeps its full 1.75x sharpness.
 */
const MOBILE_PIXELS = 1.05e6;        // a small phone: 375 x 812 at 1.75x
const MOBILE_INNER_PIXELS = 1.45e6;  // an unfolded 820 x 880, or a tablet

function pixelRatioCap() {
  const dpr = window.devicePixelRatio || 1;
  const cssArea = Math.max(1, window.innerWidth * window.innerHeight);
  let cap = Math.min(dpr, cssArea > 900000 ? 1.5 : 1.75);
  // Identified by touch, not by the primary pointer: a foldable or a tablet with
  // a mouse or trackpad attached stops matching (pointer: coarse), and the
  // budget would quietly disappear on the screens that need it most. A desktop
  // window with no touch keeps the old rule untouched.
  const phoneClass = (navigator.maxTouchPoints || 0) > 0 && cssArea <= 1.6e6;
  if (phoneClass) {
    const budget = cssArea > 560000 ? MOBILE_INNER_PIXELS : MOBILE_PIXELS;
    cap = Math.min(cap, Math.sqrt(budget / cssArea));
  }
  return Math.max(1, cap);
}

/**
 * The one place the drawing buffer is given its shape. Everything that changes
 * how many pixels a frame fills — boot, a fold, a graphics preset, a density
 * change — comes through here, so the buffer WebGL clears and the box the camera
 * projects into can never disagree.
 */
function applyPixelRatio(ratio) {
  appliedRatio = ratio;
  renderer.setPixelRatio(ratio);
  renderer.setSize(size.w, size.h, false);
}

/**
 * What this device is asked to carry. A phone still gets the whole park, the
 * full sling and the same physics; it just brings a smaller crowd and a coarser
 * water sheet, which are the two things that scale with the screen rather than
 * with what the player is looking at.
 */
function deviceProfile() {
  const p = CONFIG.performance;
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth || 999, window.innerHeight || 999) < 620;
  const cores = navigator.hardwareConcurrency || 8;
  const mobile = coarse || small || cores <= 4;
  return mobile
    ? { crowdDensity: p.crowdDensityLow, waterDetail: p.waterDetailLow, mobile: true }
    : { crowdDensity: p.crowdDensity, waterDetail: p.waterDetail, mobile: false };
}

/* ------------------------------------------------------- adaptive quality */

// The device class, decided once at boot, so the frame loop never asks again.
let MOBILE_DEVICE = false;

/**
 * The performance governor.
 *
 * A phone cannot be judged from a desktop, and a level that holds 60 fps on a
 * laptop can drop to 25 on an older iPhone. So the game watches its own frame
 * time and steps down through three levels when it cannot hold the frame, then
 * back up when it can. Every setting it turns is one the game already had: the
 * pixel budget, the shadow map, the debris cap, the NPC culling distances and
 * the distance at which pools still ripple. Nothing is rebuilt and no art is
 * changed; the level stops paying for pixels and shadows it cannot show.
 */
const PERF = { level: 0, samples: [], cooldown: 0, enabled: true, median: 0, slow: 0, drops: 0 };

const PERF_KNOBS = [
  { ratio: 1, shadows: true, map: 0, debris: 140, npcFar: 34, npcCull: 110, npcShadow: 55, waterCull: 130 },
  { ratio: 0.85, shadows: true, map: 1024, debris: 90, npcFar: 26, npcCull: 95, npcShadow: 30, waterCull: 100 },
  { ratio: 0.7, shadows: false, map: 512, debris: 56, npcFar: 20, npcCull: 80, npcShadow: 0, waterCull: 70 },
];

/** Whether the player has shadows on. PERFORMANCE keeps the governor from
 *  climbing back to a shadowed, high-density picture behind their back. */
let qualityHigh = true;
/** Whether the player picked the measured HIGHER preset (HIGH plus a trial). */
let qualityHigher = false;
/** The saved/current option value: 'higher', 'high' or 'low'. */
let qualityTier = 'high';
/** The measured +10% linear resolution trial for HIGHER. */
const BOOST = createBoostGovernor();

function memoryMB() {
  try {
    return typeof performance !== 'undefined' && performance.memory
      ? performance.memory.usedJSHeapSize / 1048576
      : null;
  } catch (e) {
    return null;
  }
}

function perfKnobs() {
  const k = PERF_KNOBS[PERF.level];
  // Level 0 is the device's own profile, so a phone climbing back up keeps its
  // thinner debris budget, shorter shadow range and nearer far-LOD line.
  if (MOBILE_DEVICE && PERF.level === 0) {
    return {
      ...k,
      shadows: qualityHigh && k.shadows,
      debris: 72,
      npcFar: CONFIG.performance.npcFarLow,
      npcShadow: 20,
      waterCull: 95,
    };
  }
  return { ...k, shadows: qualityHigh && k.shadows };
}

/** The drawing-buffer ratio this preset and governor state call for. One
 *  formula for boot, a preset change, a governor step and a resize, so a fold
 *  or a rotation never undoes PERFORMANCE or the governor's own step. */
function plannedPixelRatio() {
  const cap = pixelRatioCap();
  const mobile = deviceProfile().mobile;
  // PERFORMANCE caps the buffer at 1: the governor may lower it further when
  // frames are slow, but it never raises it over the player's choice.
  const base = qualityHigh ? (mobile ? Math.min(1.25, cap) : cap) : 1;
  const stepped = Math.max(0.75, Math.min(base, base * perfKnobs().ratio));
  // HIGHER's trial is a +10% linear step, only while the main governor is at
  // level 0 and only when it stays inside the existing pixel cap/budget. On a
  // phone that is 1.25 -> 1.375 (about 21% more pixels at the same CSS box);
  // desktop HIGH is already at the cap, so the trial has no room to exceed it.
  if (!qualityHigher || PERF.level > 0 || !BOOST.active) return stepped;
  return Math.max(0.75, Math.min(cap, base * BOOST.ratio));
}

/** Move the governor to a level and put every knob where that level wants it. */
function setPerfLevel(n, force = false) {
  const level = Math.max(0, Math.min(PERF_KNOBS.length - 1, n | 0));
  if (level === PERF.level && !force) return PERF.level;
  // A slower governor level owns the picture now: switch the trial off before
  // the new ratio is planned. A genuine level change is not a blocked failure.
  if (level > 0 && BOOST.active) BOOST.revert('governor-level', { block: false });
  PERF.level = level;
  const k = perfKnobs();
  if (renderer) {
    applyPixelRatio(plannedPixelRatio());
    const wantShadows = qualityHigh && k.shadows;
    if (renderer.shadowMap.enabled !== wantShadows) {
      renderer.shadowMap.enabled = wantShadows;
      scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    }
    if (wantShadows && keyLight) {
      const mapSize = k.map || (MOBILE_DEVICE ? CONFIG.lighting.shadowMapLow : CONFIG.lighting.shadowMap);
      if (keyLight.shadow.mapSize.x !== mapSize) {
        keyLight.shadow.mapSize.set(mapSize, mapSize);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
      }
    }
    renderer.shadowMap.needsUpdate = true;
    renderDirty = true;
  }
  if (debris) debris.setLimit(k.debris);
  CONFIG.performance.npcFar = k.npcFar;
  CONFIG.performance.npcCull = k.npcCull;
  CONFIG.performance.npcShadow = k.npcShadow;
  CONFIG.performance.waterCull = k.waterCull;
  CONFIG.performance.propCull = deviceProfile().mobile ? CONFIG.performance.propCullLow : CONFIG.performance.propCull;
  return PERF.level;
}

/**
 * Sample the frame time and decide. The median over fifty frames is used, not
 * the mean, so one loading hitch or one garbage collection cannot drop the
 * quality for the rest of the run. A drop needs a slow second; a rise needs a
 * fast one, and after a drop the governor waits twice as long before it climbs
 * again, so the picture cannot flicker between two levels.
 */
function adaptQuality(dt) {
  if (!PERF.enabled || !renderer || !(dt > 0) || dt > 0.5) return;
  if (game.state === 'menu' || game.state === 'aim') {
    PERF.samples.length = 0;
    return;
  }
  PERF.samples.push(dt);
  if (PERF.samples.length < 50) return;
  const sorted = PERF.samples.slice().sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1];
  // The slowest 5% is the other half of the frame-time target: a smooth median
  // with a long stutter tail is not headroom for extra pixels.
  const slow = sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.95))];
  PERF.median = median;
  PERF.slow = slow;
  PERF.samples.length = 0;
  // HIGHER's separate raise/lower thresholds, sustained headroom and cooldown.
  const verdict = BOOST.observe({
    medianMs: median * 1000,
    slowMs: slow * 1000,
    level: PERF.level,
    heapMB: memoryMB(),
    canRaise: PERF.cooldown <= 0,
  });
  if (verdict === 'trial' || verdict.startsWith('revert:')) {
    applyPixelRatio(plannedPixelRatio());
    renderDirty = true;
    gfxTrace('quality-boost', { verdict, ...BOOST.info() });
  }
  if (PERF.cooldown > 0) {
    PERF.cooldown -= 1;
    return;
  }
  if (median > 0.024 && PERF.level < PERF_KNOBS.length - 1) {
    setPerfLevel(PERF.level + 1);
    PERF.drops += 1;
    PERF.cooldown = 2 + PERF.drops;
  } else if (median < 0.0155 && PERF.level > 0 && PERF.drops < 3) {
    setPerfLevel(PERF.level - 1);
    PERF.cooldown = 6;
  }
}

/** Take back a live HIGHER trial (context loss, or a forced reset). */
function revertQualityBoost(reason) {
  if (!BOOST.active) return false;
  const changed = BOOST.revert(reason, { block: true });
  if (renderer) applyPixelRatio(plannedPixelRatio());
  PERF.samples.length = 0;
  renderDirty = true;
  gfxTrace('quality-boost-reverted', { reason, tier: qualityTier, ratio: appliedRatio });
  return changed;
}

function applyQuality(q) {
  if (!renderer) return;
  const high = q !== 'low';
  const higher = q === 'higher';
  qualityHigh = high;
  qualityHigher = higher;
  qualityTier = higher ? 'higher' : high ? 'high' : 'low';
  // a preset change is a fresh start for the governor and the trial, so it
  // measures the new picture rather than stepping from the old one's state
  PERF.level = 0;
  PERF.samples.length = 0;
  PERF.drops = 0;
  PERF.cooldown = 0;
  BOOST.reset();
  const mobile = deviceProfile().mobile;
  renderer.shadowMap.enabled = high;
  // HIGH on a phone draws at 1.25x instead of 1.5x: eight tenths of the pixels,
  // and 1.25x on a high-density display still reads as sharp at arm's length.
  // Never past what the budget allows: plannedPixelRatio() caps the buffer at
  // the phone's pixel budget and keeps PERFORMANCE at 1:1.
  applyPixelRatio(plannedPixelRatio());
  // crisp shadows everywhere: PCF Soft is a second full-size blur of the same
  // map, and at gameplay distance the hard edge is hard to tell apart
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.needsUpdate = true;
  renderDirty = true;
  // a phone carries fewer loose pieces, and PERFORMANCE even fewer
  if (debris) debris.setLimit(mobile ? (high ? 72 : 56) : (high ? 140 : 80));
  // the shadow map is the one setting that buys the most depth per pixel: keep it
  // at 2048 on high, and drop it to 1024 with the pixel ratio on low
  // a phone swaps the crowd to its baked stand-in sooner: at that distance the
  // difference is invisible and the draw calls are what the GPU is short of
  CONFIG.performance.npcFar = mobile ? CONFIG.performance.npcFarLow : CONFIG.performance.npcFar;
  // and its far crowd stops casting much sooner: a shadow at that distance is
  // one pixel wide on a phone, and it is a whole extra draw per NPC
  CONFIG.performance.npcShadow = mobile ? (high ? 20 : 12) : 55;
  // only the pools the player is near keep rippling
  CONFIG.performance.waterCull = mobile ? 95 : 130;
  // small prop visuals are not drawn past this distance; their bodies stay live
  CONFIG.performance.propCull = mobile ? CONFIG.performance.propCullLow : CONFIG.performance.propCull;
  // and its painted faces are 128 px: the screen is a third the size
  setCrowdFaceSize(mobile ? 128 : 0);
  if (keyLight) {
    // a phone does not need a 2048 shadow map over the same footprint: at 390 px
    // wide the 1024 map is already finer than the screen can show
    const mapSize = high ? (mobile ? CONFIG.lighting.shadowMapLow : CONFIG.lighting.shadowMap) : CONFIG.lighting.shadowMapLow;
    if (keyLight.shadow.mapSize.x !== mapSize) {
      keyLight.shadow.mapSize.set(mapSize, mapSize);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
    }
  }
  scene.traverse((o) => {
    if (o.material) o.material.needsUpdate = true;
  });
}

/* ---------------------------------------------------------------- three.js */

function initThree() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    // at 1.5x on a phone the edges are already clean; MSAA there is a whole
    // extra resolve per frame for something nobody can see at arm's length
    antialias: !deviceProfile().mobile,
    powerPreference: 'high-performance',
  });
  // Phase 02: WebGL context loss and restoration go through the graphics
  // guard. The browser is asked to keep the context alive (preventDefault).
  // A lost gameplay view on screen gets the recovery card; a menu that covers
  // #scene (the flyer picker, Gallery, Store) is NOT covered by that card,
  // because it does not need the gameplay context. The frame loop pauses while
  // the context is gone, and the recovery card clears only after a valid frame
  // has been drawn again.
  gfxRegisterScene('game-scene', scene);
  gfxRegisterContext('game', {
    canvas,
    renderer,
    kind: 'game',
    active: () => !contextLost && app.playing && !paused && game.state !== 'menu'
      && !(screens && typeof screens.current === 'function' && screens.current()),
    route: () => `${window.location.pathname}${window.location.search}`,
    onLost: () => {
      contextLost = true;
      contextRestorePending = false;
      // A lost context is the strongest evidence the picture was too much:
      // take back the optional resolution increase and block it this session.
      revertQualityBoost('context-loss');
      const screen = screens && typeof screens.current === 'function' ? screens.current() : null;
      // When any menu covers the gameplay canvas, its own screen stays usable.
      // Play or Resume asks for the recovery card if the context is still lost.
      if (!app.playing || paused || screen) {
        gfxTrace('game-loss-covered-by-menu', { screen, playing: !!app.playing, paused: !!paused });
        return;
      }
      showGameplayRecovery();
    },
    onRestored: () => {
      contextLost = false;
      contextRestorePending = true;
      if (renderer) {
        renderer.shadowMap.needsUpdate = true;
      }
      renderDirty = true;
      // hideRecovery waits for confirmSceneFrame() after the next valid draw.
    },
  });
  gfxMarkLoop('gameplay-frame', () => !contextLost);
  // the box can move while the bundle and Rapier are loading: the buffer is
  // sized from the frame that exists when the canvas does, not from the one
  // that existed when the module was parsed
  size.w = window.innerWidth || size.w;
  size.h = window.innerHeight || size.h;
  applyPixelRatio(pixelRatioCap());
  // filmic highlight roll-off: character skin and metal now catch specular
  // light, and without it every highlight clipped to flat white
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // The two texture settings that depend on the hardware, set once, before a
  // single tile is drawn: the card's own anisotropic limit, and the budget this
  // device's canvas sources are cut to. A phone draws every tile at 40% of its
  // source size; a desktop draws the source. Levels are built after this call,
  // so every texture already sees the right number.
  MOBILE_DEVICE = deviceProfile().mobile;
  setTextureAnisotropy(renderer.capabilities.getMaxAnisotropy());
  setTextureTier(MOBILE_DEVICE ? 'low' : 'high');
  // the key light never moves, so the map is refreshed on a 30 Hz clock below
  // instead of being redrawn for a frame that is about to be replaced
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  // the sky the characters reflect: built once from the game renderer, which
  // outlives every menu preview canvas
  initCharacterEnvironment(renderer);
  detectAtlasDevice(renderer, { mobile: deviceProfile().mobile });

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x11151a);

  camera = new THREE.PerspectiveCamera(60, size.w / size.h, 0.3, 640);

  // the block is long now: the far skyline fades into the haze instead of being cut off
  const LIGHT = CONFIG.lighting;
  scene.fog = new THREE.Fog(LIGHT.fogColor, LIGHT.fogNear, LIGHT.fogFar);
  hemi = new THREE.HemisphereLight(LIGHT.hemiSky, LIGHT.hemiGround, LIGHT.hemiIntensity);
  scene.add(hemi);

  // one warm key from the same direction as the sun in the sky, with its shadow
  // camera following the action down the street instead of covering only the sling
  keyLight = new THREE.DirectionalLight(LIGHT.keyColor, LIGHT.keyIntensity);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(LIGHT.shadowMap, LIGHT.shadowMap);
  // one frustum for the whole block: at 2048 over this footprint that is still a
  // finer texel than the old 1024 over the launch area, and the far pavements get
  // the same shadows as the sling instead of going flat where the box used to end
  keyLight.shadow.camera.left = -40;
  keyLight.shadow.camera.right = 40;
  keyLight.shadow.camera.top = 62;
  keyLight.shadow.camera.bottom = -62;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 200;
  keyLight.shadow.bias = LIGHT.shadowBias;
  keyLight.shadow.normalBias = LIGHT.shadowNormalBias;
  keyLight.shadow.camera.updateProjectionMatrix();
  scene.add(keyLight);
  scene.add(keyLight.target);
  placeKeyLight();

  // a cool fill from the other side, so the shaded faces still have form
  rim = new THREE.DirectionalLight(LIGHT.rimColor, LIGHT.rimIntensity);
  rim.position.set(LIGHT.rimPos.x, LIGHT.rimPos.y, LIGHT.rimPos.z);
  scene.add(rim);

  // ---- the theme park is a night park: the key light becomes the moon, the sky
  // light turns deep blue, and the fog is night haze. Every other level keeps the
  // day it was built for (see buildNightSky and buildParkLights in themepark.js).
  if (IS_THEME) {
    hemi.color.setHex(0x33487f);
    hemi.groundColor.setHex(0x101422);
    hemi.intensity = 1.15;
    keyLight.color.setHex(0xb2c8ff);
    keyLight.intensity = 2.0;
    rim.color.setHex(0x5468a8);
    rim.intensity = 0.5;
    // one warm lamp on the flyer: in a dark park the body has to stay readable
    heroLamp = new THREE.PointLight(0xffdcae, 26, 16, 2);
    heroLamp.position.set(shadowFocus.x, 4, shadowFocus.z);
    scene.add(heroLamp);
  }
  // every level keeps a lamp on the flyer for dusk and night (see applyTime)
  if (!heroLamp) {
    heroLamp = new THREE.PointLight(0xffdcae, 0, 16, 2);
    heroLamp.position.set(shadowFocus.x, 4, shadowFocus.z);
    heroLamp.visible = false;
    scene.add(heroLamp);
  }

  boxGeo = new THREE.BoxGeometry(1, 1, 1);
  barrelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.9, 14);
  blastGeo = new THREE.SphereGeometry(1, 12, 10);
  ringGeo = new THREE.RingGeometry(0.5, 0.64, 26);

  // two pooled blast lights instead of a new light per explosion: changing the
  // number of lights recompiles every material, which is a visible hitch on a phone
  for (let i = 0; i < 2; i += 1) {
    const light = new THREE.PointLight(0xffa53a, 0, 26, 2);
    light.visible = false;
    scene.add(light);
    blastLights.push(light);
  }

  // Phase 9: one flat elastic strap per side, from each fork anchor plate to
  // the pouch ear. Cross-section is real metres (7.5 cm wide, 2 cm thick), so it
  // reads as a strap under tension instead of a bundle of heavy pipes.
  bandMat = new THREE.MeshLambertMaterial({ color: 0xc9853c, transparent: true });
  bands = [];
  for (let i = 0; i < 2; i += 1) {
    const geo = new THREE.BoxGeometry(LAUNCHER.strap.width, 1, LAUNCHER.strap.thick);
    const mesh = new THREE.Mesh(geo, bandMat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    bands.push(mesh);
  }

  // The aim ladder: chevrons marching along the predicted arc, each one turned
  // to face the camera and pointing the way the body will travel, and a ring
  // where it comes down. One draw call each.
  aimChevrons = new THREE.InstancedMesh(
    chevronGeometry(),
    new THREE.MeshBasicMaterial({
      color: 0x9dff44, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
    }),
    CONFIG.launch.chevrons
  );
  aimChevrons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  aimChevrons.frustumCulled = false;
  aimChevrons.renderOrder = 3;
  aimChevrons.visible = false;
  scene.add(aimChevrons);

  aimRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.5, 0.048, 6, 28),
    new THREE.MeshBasicMaterial({
      color: 0x9dff44, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
    })
  );
  aimRing.renderOrder = 3;
  aimRing.visible = false;
  scene.add(aimRing);

  // Phase 3: round dots along the predicted arc. The chevrons stay as subtle
  // direction ticks behind them; the dots are the primary trajectory preview.
  aimDots = new THREE.InstancedMesh(
    new THREE.SphereGeometry(CONFIG.launch.dotSize, 8, 6),
    new THREE.MeshBasicMaterial({
      color: 0xc6ff3c, transparent: true, opacity: 0.95, depthWrite: false,
    }),
    CONFIG.launch.dots
  );
  aimDots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  aimDots.frustumCulled = false;
  aimDots.renderOrder = 4;
  aimDots.visible = false;
  scene.add(aimDots);

  // ring on the deck where the body would come down
  const markerMat = new THREE.MeshBasicMaterial({
    color: 0x9dff44, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
  });
  aimMarker = new THREE.Group();
  const markerRing = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.6, 36), markerMat);
  markerRing.rotation.x = -Math.PI / 2;
  markerRing.renderOrder = 3;
  const markerDot = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), markerMat);
  markerDot.rotation.x = -Math.PI / 2;
  markerDot.position.y = 0.002;
  markerDot.renderOrder = 3;
  aimMarker.add(markerRing, markerDot);
  aimMarker.visible = false;
  scene.add(aimMarker);


  splashRing = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 24),
    new THREE.MeshBasicMaterial({ color: 0xe8f1f8, transparent: true, opacity: 0, side: THREE.DoubleSide })
  );
  splashRing.rotation.x = -Math.PI / 2;
  splashRing.visible = false;
  scene.add(splashRing);

  // a blue wash over the screen while the body is under the water
  if (IS_PARK) {
    underwaterTint = document.createElement('div');
    underwaterTint.className = 'underwater';
    document.body.appendChild(underwaterTint);
  }

  updateProjection(true);
  // Every way a foldable can change the frame: a rotation, the inner display
  // opening or closing (which does not always fire orientationchange), Safari's
  // toolbars settling the visual viewport a beat later, and a Split View divider
  // moving the document box without a window resize. All of them funnel through
  // one scheduler, so a burst of them still costs a single rebuild.
  window.addEventListener('resize', requestViewportUpdate);
  window.addEventListener('orientationchange', requestViewportUpdate);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', requestViewportUpdate);
  }
  if (window.ResizeObserver) {
    new ResizeObserver(requestViewportUpdate).observe(document.documentElement);
  }
  // and the one change none of those fire for: a density that moves under a
  // frame that stays the same size
  seenDpr = window.devicePixelRatio || 1;
  dprCheckAt = performance.now();
}

/** Aim the key light from the same direction as the painted sun in the sky. */
function placeKeyLight() {
  if (!keyLight) return;
  keyLight.target.position.copy(shadowFocus);
  keyLight.target.updateMatrixWorld();
  keyLight.position.copy(shadowFocus).addScaledVector(sunDir, 95);
}

const materials = new Map();
function material(color) {
  if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
  return materials.get(color);
}

function addBox(parent, position, half, color, rotX = 0) {
  const mesh = new THREE.Mesh(boxGeo, material(color));
  mesh.position.set(position.x, position.y, position.z);
  mesh.scale.set(half.x * 2, half.y * 2, half.z * 2);
  mesh.rotation.x = rotX;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Lay a flat elastic strap between two world points. Local x is width, y length,
 *  z thickness; its flat face is turned toward `faceDir` (the aiming axis), so
 *  from behind the sling the strap reads as a wide flat band. */
const bandWidth = new THREE.Vector3();
const bandThick = new THREE.Vector3();
const bandBasis = new THREE.Matrix4();
function placeBand(mesh, from, to, faceDir = null) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  bandDir.set(dx / len, dy / len, dz / len);
  if (faceDir) {
    bandFace.copy(faceDir);
    bandFace.addScaledVector(bandDir, -bandFace.dot(bandDir));
  } else {
    bandFace.set(0, 1, 0).addScaledVector(bandDir, -bandDir.y);
  }
  if (bandFace.lengthSq() < 1e-5) bandFace.set(0, 0, 1).addScaledVector(bandDir, -bandDir.z);
  if (bandFace.lengthSq() < 1e-5) bandFace.set(1, 0, 0).addScaledVector(bandDir, -bandDir.x);
  bandFace.normalize();
  bandWidth.crossVectors(bandDir, bandFace).normalize();
  bandThick.crossVectors(bandWidth, bandDir).normalize();
  bandBasis.makeBasis(bandWidth, bandDir, bandThick);
  mesh.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  mesh.quaternion.setFromRotationMatrix(bandBasis);
  mesh.scale.set(1, len, 1);
}

function buildScene() {
  // Plain static boxes are never moved after build. Bake them into painted
  // meshes on every level, not only the water park, so a level's walls and
  // floors cost a handful of draws instead of one per box.
  const staticsGroup = new THREE.Group();
  for (const s of level.statics) {
    if (s.visual === false) continue;
    addBox(staticsGroup, s.pos, s.half, s.color, s.rotX || 0);
  }
  mergeStaticTree(staticsGroup);
  scene.add(staticsGroup);

  if (IS_PARK) {
    // decks, pools, slides, kiosks: the park draws itself
    buildParkScene(scene, { ...deviceProfile(), krakenExit: IS_PARK && !CHALLENGE && !IS_DAILY });
  } else if (IS_THEME) {
    // the castle, the wheel and the midway: level three draws itself too
    themeRoot = buildThemeParkScene(scene, { ...deviceProfile(), phase11: IS_THEME && !CHALLENGE && !IS_DAILY });
  } else if (IS_DAILY) {
    // the wheel, its plinth, the lit lane: one group, drawn from the same table
    // the colliders came out of
    dailyVisuals = buildDailyScene(scene, level);
  } else {
    // street surface: road, pavements and grass, drawn once into a canvas texture
    const groundW = GROUND.xMax - GROUND.xMin;
    const groundD = GROUND.zMax - GROUND.zMin;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(groundW, groundD, 1, 1),
      new THREE.MeshLambertMaterial({ map: makeGroundTexture(GROUND) })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((GROUND.xMin + GROUND.xMax) / 2, 0.005, (GROUND.zMin + GROUND.zMax) / 2);
    ground.receiveShadow = true;
    scene.add(ground);
    // the road on top of the painted plane: a tiled asphalt surface with the
    // markings as geometry, so the street is sharp under the player's feet
    scene.add(buildStreetRoad(GROUND));
  }

  buildSlingRig();
  animals = IS_STREET ? createAnimals(scene, { RAPIER, world }) : null;
  birds = IS_DAILY ? null : createBirds(scene, { count: 9, points: SCORE.awards.bird });
  // the theme park's own sky: small fairies on fixed lanes, drawn not simulated
  {
    const profile = IS_THEME ? deviceProfile() : null;
    fairies = profile
      ? createFairies(scene, { count: profile.mobile ? 6 : 9, points: SCORE.awards.fairy, lowPower: profile.mobile })
      : null;
  }
  // the park's dragons: the green one laps the fence, high and slow. The ember
  // one is a second creature on its own inner circuit, lower, smaller and the
  // other way round, so the two cross now and then instead of flying together.
  dragon = IS_THEME
    ? createDragon(scene, {
      audio,
      points: SCORE.awards.dragon,
      mobile: deviceProfile().mobile,
      variant: 'green',
      name: 'dragon-green',
      voice: 'green',
      startU: 0.12,
    })
    : null;
  emberDragon = IS_THEME
    ? createDragon(scene, {
      audio,
      points: Math.round(SCORE.awards.dragon * 0.75),
      mobile: deviceProfile().mobile,
      variant: 'ember',
      name: 'dragon-ember',
      voice: 'ember',
      path: EMBER_PATH,
      speed: 10.6,
      startU: 0.58,
    })
    : null;
  if (animals) for (const c of animals.colliders) colliderOwner.set(c.collider.handle, { kind: 'critter', critter: c.critter });
  // every skyline block is solid, so the flyer bounces off walls instead of through them
  const cityBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (const b of city.blocks) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(b.half.x, b.half.y, b.half.z)
        .setTranslation(b.pos.x, b.pos.y, b.pos.z)
        .setFriction(0.9)
        .setRestitution(0.05)
        .setCollisionGroups(0x00010007),
      cityBody
    );
  }
  // everything else on the street that is visibly solid: roof plant and railings,
  // fire escape decks, lamp posts and lanterns, traffic signals, both cranes.
  // Same fixed body, same layer as the buildings, so a body cannot pass through
  // anything the player can see.
  for (const s of city.solids || []) {
    // nothing solid is thinner than a fast body's step: a lamp post drawn 18 cm
    // wide was skipped at 46 m/s
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(Math.max(0.15, s.half.x), Math.max(0.15, s.half.y), Math.max(0.15, s.half.z))
        .setTranslation(s.pos.x, s.pos.y, s.pos.z)
        .setFriction(0.9)
        .setRestitution(0.05)
        .setCollisionGroups(0x00010007),
      cityBody
    );
  }

  // the chimney stacks are solid, with an open mouth a body can fall through.
  // The park has none: its vertical lift is the geysers on the splash pad.
  chimneys = IS_STREET ? CHIMNEYS.map((c) => ({ ...c, colliders: c.colliders.map((b) => ({ ...b })) })) : [];
  for (const c of chimneys) {
    c.used = false;
    c.hits = 0;
    c.colliderRefs = c.colliders.map((b) =>
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz)
          .setTranslation(b.x, b.y, b.z)
          .setFriction(0.9)
          .setRestitution(0.04)
          .setCollisionGroups(0x00010007),
        cityBody
      )
    );
  }

  for (const prop of level.props) {
    const group = new THREE.Group();
    group.userData.propId = prop.id;
    // bystanders are drawn by their own ragdoll model, not as a prop, and a tree
    // that is already drawn in the park's instanced wood adds no second copy
    if (!prop.npc && !prop.hidden) group.add(buildPropVisual(prop));
    scene.add(group);
    propMeshes.set(prop.id, group);
  }

  applyHeroCharacter(false);
}

/** Per-character launch/flight/impact/landing/celebration flavour. */
function heroMoves() {
  const character = roster.selected();
  return (character && CHARACTER_MOVES[character.animation]) || CHARACTER_MOVES.noah;
}

/**
 * Build the flyer's meshes for the character currently equipped. The ragdoll
 * itself is never touched: only the visual groups hanging off its parts swap,
 * so every character flies, weighs and breaks exactly the same.
 */
/**
 * A Play run can start before the equipped flyer's GLB finishes. Keep the
 * fallback visible meanwhile, and swap in the real skinned actor as soon as
 * that download lands, provided the same flyer is still equipped and visible.
 */
function scheduleHeroUpgrade(id) {
  if (!id || PROTO_KIND || isSkinnedHeroReady(id)) return;
  const token = ++heroUpgradeToken;
  preloadSkinnedHero(id, { priority: 0 }).then(() => {
    if (token !== heroUpgradeToken) return;
    if (roster.selected().id !== id) return;
    if (heroVisualId !== id || heroVisualKind !== 'fallback' || heroSkinned) return;
    if (!isSkinnedHeroReady(id)) return;
    applyHeroCharacter(true);
  }).catch((err) => {
    if (token === heroUpgradeToken) console.warn('skinned hero unavailable, using shipping builder', err);
  });
}

function applyHeroCharacter(place = true, { force = false } = {}) {
  const character = roster.selected();
  if (ragdoll && ragdoll.setMoves) ragdoll.setMoves(CHARACTER_MOVES[character.animation] || CHARACTER_MOVES.noah);
  // the flyer's voice carries their gender too: the recorded screams are split
  // into a male and a female pool, and this is what picks the right one
  heroCueId = character.id;
  if (character.cue) heroCue = { ...character.cue, gender: character.style?.gender || 'male' };
  // Replaying or starting another run with the same equipped flyer keeps the
  // live actor: no rebuild, no second set of bones, no extra GLB pin.
  if (!force && !PROTO_KIND && heroVisualId === character.id) {
    if (heroSkinned && heroSkinned.id === character.id) {
      if (place) syncMeshes();
      return heroSkinned;
    }
    if (!heroSkinned && heroVisualKind === 'fallback' && !isSkinnedHeroReady(character.id)) {
      if (place) syncMeshes();
      scheduleHeroUpgrade(character.id);
      return null;
    }
    // Otherwise the GLB has just arrived: fall through and replace the
    // fallback actor in place, keeping the same ragdoll and live run.
  }
  if (heroSkinned) {
    scene.remove(heroSkinned.root);
    // The damage system clones the hero's geometry and material; drop those
    // clones before releasing the pinned GLB asset for possible eviction.
    if (bodyDamage && typeof bodyDamage.unbind === 'function') bodyDamage.unbind();
    disposeSkinnedHeroInstance(heroSkinned);
    heroSkinned = null;
  }
  for (const mesh of ragMeshes.values()) {
    scene.remove(mesh);
    disposeCharacterVisual(mesh);
  }
  ragMeshes.clear();
  // Phase 2 test path: only Noah uses the anatomy-first mesh. The rest of the
  // roster and all NPC/bike rigs remain on the shared primitive build.
  let built;
  if (PROTO_KIND === 'd' && isSkinnedHeroReady('noah')) {
    built = buildSkinnedHero(ragdoll.parts, 'noah');
    heroSkinned = built.userData.skinned;
    scene.add(heroSkinned.root);
  } else if (PROTO_KIND && PROTO_KIND !== 'd') {
    built = buildPrototypeCharacter(ragdoll.parts, PROTO_KIND);
  } else if (isSkinnedHeroReady(character.id)) {
    built = buildSkinnedHero(ragdoll.parts, character.id);
    heroSkinned = built.userData.skinned;
    scene.add(heroSkinned.root);
  } else {
    built = character.id === 'noah'
      ? buildNoah(ragdoll.parts)
      : buildFlyer(ragdoll.parts, character);
    if (character.id !== 'noah') dressCharacter(built, character);
    flattenCharacter(built);
  }
  // Phase 01: bind the helper bones (feet, hands, face parts, props) of this
  // fresh gameplay clone to their driver bones. The rest pose is already set
  // by buildSkinnedHero and nothing has touched physics, injuries or replay
  // yet. Gallery, Store and studio previews keep their flat skeletons.
  if (heroSkinned) bindFlightDetails(heroSkinned);
  // Phase 06 handoff: a fresh gameplay actor starts from exact bind transforms,
  // with no leftover performance joint offsets or prop scale changes.
  if (heroSkinned) clearPerformancePose(heroSkinned);
  for (const [name, mesh] of built) {
    scene.add(mesh);
    ragMeshes.set(name, mesh);
  }
  // a fresh body starts unmarked: the bruise colours are copied from this build
  // Keep the visible skinned hero reachable from the rag map so the damage
  // system can bind its per-bone masks on a per-instance geometry copy.
  if (built.userData && built.userData.skinned) ragMeshes.userData = { skinned: built.userData.skinned };
  else if (ragMeshes.userData) delete ragMeshes.userData.skinned;
  if (bodyDamage) bodyDamage.bind(ragMeshes);
  heroVisualId = character.id;
  heroVisualKind = built.userData && built.userData.skinned ? 'skinned' : 'fallback';
  heroActorSerial += 1;
  if (heroVisualKind === 'fallback' && !isSkinnedHeroReady(character.id)) scheduleHeroUpgrade(character.id);
  if (place) syncMeshes();
}

/* ---------------------------------------------------------------- physics */

function initPhysics() {
  world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
  world.timestep = CONFIG.physics.timestep;
  world.integrationParameters.numSolverIterations = CONFIG.physics.solverIterations;
  world.integrationParameters.contactNaturalFrequency = CONFIG.physics.contactNaturalFrequency;
  world.integrationParameters.normalizedMaxCorrectiveVelocity = CONFIG.physics.maxCorrectiveVelocity;
  events = new RAPIER.EventQueue(true);

  // The city comes first: the rooftop crane decides where the wrecking ball
  // hangs, and the ball is created with the level.
  if (!IS_STREET) {
    // The park and the fairground own everything inside their fences. The
    // street's skyline, signals and fountain stay empty, so every street system
    // below simply idles.
    city = { blocks: [], shopGroups: new Map(), lights: [], wreckingCrane: null, fountain: null, glass: [] };
  } else {
    city = buildCity(scene, SHOPS);
    // the yard at the east end of the street: the newest sector of the block
    buildConstructionSite(scene);
  }
  shopGroups = city.shopGroups;
  // only the street builds traffic lights. Every other level carries an empty
  // array here, so the phase call below needs a real signal system or nothing:
  // an array has no setPhase, and the throw would kill the physics step it runs in.
  signals = city.lights && typeof city.lights.setPhase === 'function' ? city.lights : null;
  level = IS_PARK
    ? createParkLevel(RAPIER, world, { ...deviceProfile(), krakenExit: IS_PARK && !CHALLENGE && !IS_DAILY })
    : IS_DAILY
      ? createDailyLevel(RAPIER, world)
      : IS_THEME
        ? createThemeParkLevel(RAPIER, world, { ...deviceProfile(), phase11: IS_THEME && !CHALLENGE && !IS_DAILY })
        : createLevel(RAPIER, world, { wreckingBall: city.wreckingCrane, glass: city.glass });
  // Urban Jungle's own water: the hotel's roof pool and the plaza fountain. The
  // level object comes from level.js, which only knows the sea slab under the
  // block; the two basins a launch can actually reach are attached here so the
  // shared water code (wet flag, swim support, splash) has something to ask.
  if (IS_STREET) {
    level.inWater = (p) => inStreetWater(p);
    level.enterWater = (p) => enterStreetWater(p);
  }
  wreckingCrane = city.wreckingCrane;
  fountain = city.fountain || null;
  wreckingBallProp = level.props.find((p) => p.craneBall) || null;
  ragdoll = createRagdoll(RAPIER, world, CONFIG);
  // a level with a longer throw may fly with less air drag; the aim preview
  // reads the same number (see aim.js flightPath)
  const airDrag = launchDrag(LEVEL_ID);
  if (airDrag !== CONFIG.ragdoll.linearDamping) {
    for (const p of ragdoll.parts) p.body.setLinearDamping(airDrag);
  }
  floorLife = createFloorLife(CONFIG);
  bodyDamage = createBodyDamage();
  // the rest-breath caches two parts: a fresh rig must not point at old ones
  heroLife.torso = null;
  heroLife.head = null;
  subway = IS_STREET ? createSubway(RAPIER, world, scene, {
    onDerail: (at, speed) => {
      if (debris) {
        debris.burst(at, { count: 16, size: [0.34, 0.22, 0.3], color: 0x9aa0a8, spread: 8, up: 7, life: 9, density: 1.4 });
        debris.burst(at, { count: 10, size: [0.5, 0.3, 0.42], color: 0x2f3439, spread: 6, up: 5.5, life: 11, density: 0.8 });
      }
      if (dust) {
        dust.puff({ x: at.x, y: at.y, z: at.z }, { color: 0xa79b86, count: 16, size: 0.9, speed: 5, life: 1, up: 2.4 });
      }
      shake = Math.max(shake, 0.9 + Math.min(0.6, speed / 40));
      audio.hit('vehicle');
      const screen = toScreen(at.x, at.y + 1.2, at.z);
      hud.floater('DERAILED!', screen.x, screen.y, 'combo');
    },
    // a piece of the wreck is a body the chain system knows: it chips any prop
    // it lands on, so the train's debris keeps the street falling over
    onPiece: (piece) => debrisBodies.set(piece.collider.handle, piece),
    onPieceGone: (handle) => debrisBodies.delete(handle),
    // a hard hit sheds the loose parts of a carriage: doors, the roof pod
    onShed: (at, speed) => {
      if (debris) {
        debris.burst(at, { count: 9, size: [0.3, 0.24, 0.26], color: 0xb9b2a0, spread: 5.5, up: 4.5, life: 9, density: 1.2 });
      }
      shake = Math.max(shake, 0.6);
      audio.breakSound('metal', 1.1);
    },
    // and a much harder one takes the carriage apart into its own pieces
    onWreck: (at, speed, pieces) => {
      if (debris) {
        debris.burst(at, { count: 18, size: [0.4, 0.26, 0.34], color: 0x9aa0a8, spread: 9, up: 8, life: 10, density: 1.4 });
      }
      if (dust) {
        dust.puff({ x: at.x, y: at.y, z: at.z }, { color: 0xa79b86, count: 22, size: 1.1, speed: 6, life: 1.2, up: 3 });
      }
      shake = Math.max(shake, 1.3);
      audio.breakSound('metal', 1.8);
      const screen = toScreen(at.x, at.y + 1.2, at.z);
      hud.floater(`TRAIN WRECKED! ${pieces} PIECES`, screen.x, screen.y, 'combo');
    },
  }) : null;

  // every collider on a part is that part: a hand or a foot hit is attributed
  // to the arm or leg it belongs to, so the reaction and the callout still read
  for (const part of ragdoll.parts) {
    for (const collider of part.colliders) colliderOwner.set(collider.handle, { kind: 'ragdoll', part });
  }
  for (const prop of level.props) {
    for (const collider of prop.colliders) colliderOwner.set(collider.handle, { kind: 'prop', prop });
  }

  buildScene();
  if (IS_STREET) {
    // the two door leaves the express slides apart, found once after the city
    hotelDoorLeaves = ['hotelDoorL', 'hotelDoorR']
      .map((name) => scene.getObjectByName(name))
      .filter(Boolean);
  }
  if (IS_DAILY) initDaily();
  initNpcRigs();
  if (IS_STREET) initBasketball();
  initBikeRigs();
  for (const prop of level.props) breakers.register(prop);
  for (const prop of level.props) vehicles.register(prop);
  debris = createDebris(RAPIER, world, scene, {
    onSpawn: (item) => debrisBodies.set(item.collider.handle, item),
    onRemove: (item) => debrisBodies.delete(item.collider.handle),
  });
  dust = createDust(scene);
  effects = createEffects(scene, { dust });
  // Phase 09: one reversible prototype for ordinary free play on the street.
  // Daily Launch, Challenge Arena and the other maps never build it.
  urbanCart = createUrbanCart({
    RAPIER,
    scene,
    props: level.props,
    meshes: propMeshes,
    active: IS_STREET && !CHALLENGE,
    explodeProp: (prop) => explode(prop),
    hitSound: (type, strength) => audio.hit(type, { strength }),
  });
  // Phase 10: one reversible play improvement at the Kraken slide exit in
  // ordinary Splash World free play. Daily Launch, the Challenge Arena and the
  // other maps never build it. The module never writes Ouch or the score: valid
  // hits still go through registerHit and its one refundOuch, and the ball's
  // knock-down of the sign still goes through the existing breakable chain.
  krakenExit = createKrakenExit({
    scene,
    props: level.props,
    active: IS_PARK && !CHALLENGE && !IS_DAILY,
    gravity: CONFIG.physics.gravity,
    bellSound: (kind) => audio.poolBell(kind),
    onRing: (at) => {
      if (!at) return;
      const screen = toScreen(at.x, at.y + 0.8, at.z);
      hud.floater('DING DING!', screen.x, screen.y, 'combo');
    },
    onPop: (x, y, z, res) => {
      audio.splash(res.branch === 'solid' ? 0.4 : 0.25);
      if (effects) {
        effects.grit({ x, y: y + 0.05, z }, {
          count: res.branch === 'solid' ? 6 : 3, color: 0xe8f8ff, speed: 2.0, up: 2.2, size: 0.08, life: 0.4,
        });
      }
    },
    onSignKnocked: (at) => {
      hud.notice({ text: 'SHALLOW EXIT SIGN DOWN!', tone: 'combo' });
      if (!at) return;
      const screen = toScreen(at.x, at.y + 0.7, at.z);
      hud.floater('SIGN KNOCKED!', screen.x, screen.y, 'combo');
    },
  });
  // Phase 11: one prototype stunt beside the Big Coaster station in ordinary
  // Theme Park free play. Daily Launch, the Challenge Arena and the other maps
  // never build it. It never writes Ouch or the score: the scale's push is a
  // real impulse on the flyer and the seat is the existing coaster seat.
  lastSeat = createLastSeat({
    scene,
    props: level.props,
    meshes: propMeshes,
    active: IS_THEME && !CHALLENGE && !IS_DAILY,
    ride: level.rides && level.rides.coasters
      ? level.rides.coasters.find((r) => /BIG/.test(r.name)) || level.rides.coasters[0]
      : null,
    rider: () => ({ pos: ragdoll.pelvisPos(), vel: ragdoll.pelvisLinvel() }),
    riderParts: ragdoll.parts,
    onBell: (kind) => {
      if (kind === 'scale') audio.scaleBell();
      else audio.stationBell();
    },
    onSeat: (seat) => {
      const p = ragdoll.pelvisPos();
      const screen = toScreen(p.x, p.y + 1.3, p.z);
      hud.floater(`${seat.ride} SEAT!`, screen.x, screen.y - 28, 'combo');
    },
    onRebound: (vec, at) => {
      if (!ragdoll || !vec) return;
      // Phase 12: a missed ride that became a second launch gets its own
      // stable marker; the replay picker uses it for the short best view.
      recordEvent('rebound', {
        id: 'miss-rebound',
        hSpeed: vec.hSpeed,
        vSpeed: vec.vSpeed,
        angle: vec.angle,
        target: vec.target ? vec.target.id : null,
        x: at ? +at.x.toFixed(2) : undefined,
        y: at ? +at.y.toFixed(2) : undefined,
        z: at ? +at.z.toFixed(2) : undefined,
      });
      const v = ragdoll.pelvisLinvel();
      // replace the velocity with the low arc the scale set: real pushAir on
      // every part, never a held pose and never an attachment
      ragdoll.pushAir(vec.vx - v.x, vec.vy - v.y, vec.vz - v.z);
    },
    onScaleHit: (res, at) => {
      if (!at) return;
      const screen = toScreen(at.x, at.y + 1.0, at.z);
      hud.floater('LUGGAGE SCALE!', screen.x, screen.y, 'combo');
      if (effects) {
        effects.impact({ x: at.x, y: at.y + 0.3, z: at.z }, { rank: 1, strength: 0.6, color: 0xffd75e });
      }
    },
  });
  // the news choppers: one over the street, two high over the theme park as
  // aerial targets. Waterworld and the daily have none: nothing circles those
  // levels, so there is no model, no flight path and no collider.
  helis.length = 0;
  if (IS_THEME) {
    helis.push(
      // the low chopper: a tight beat over the castle and the ring road
      createHeli(RAPIER, world, scene, {
        centre: { x: THEME_HUB.x, z: THEME_HUB.z }, radius: 42, height: 47, speed: 0.2, phase: 0.4,
      }),
      // the high chopper: a wider, slower lap over the whole park, the other way
      // round, well above the drop tower (37 m) and the wheel
      createHeli(RAPIER, world, scene, {
        centre: { x: THEME_HUB.x - 18, z: THEME_HUB.z + 8 },
        radius: 34, height: 62, speed: 0.15, phase: 3.6, dir: -1,
      }),
    );
  } else if (IS_STREET) {
    // high enough to clear the station canopy and the two tunnel sheds that now
    // stand over the line (their ridges reach 11.4 m), still over the street
    helis.push(createHeli(RAPIER, world, scene, {
      centre: { x: 5, z: 0 }, radius: 10, height: 13.4, speed: 0.24,
    }));
  }
  heli = helis[0] || null;
  for (const h of helis) colliderOwner.set(h.collider.handle, { kind: 'heli', heli: h });

  // the challenge furniture goes in last: the level is built, every collider is
  // routed and the props join the same bookkeeping as the city's own
  initChallenge();
  applyFixedTime();
}

/* ---------------------------------------------------------------- input */

function initInput() {
  // One tap = one action: a clean press on any control fires its click at
  // release, on every platform, and the browser's duplicate click is dropped.
  installInstantTap();
  // The opening card never takes a touch or a key: it is pointer-transparent,
  // so a pull started while it is up aims and launches normally.
  window.addEventListener('keydown', onAirKeyDown);
  window.addEventListener('keyup', onAirKeyUp);
  window.addEventListener('blur', () => { airSteer.keys.clear(); dropInputForFold(); });
  window.addEventListener('pointerdown', onPointerDown, { passive: false });
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  window.addEventListener('wheel', onWheel, { passive: false });
  // every gesture that never got its release (a call, a swipe away, a tab
  // switch) is dropped: aim, steer, camera drag and swipe all let go
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { airSteer.keys.clear(); dropInputForFold(); }
  });
  // a right-click on the play field is a sling gesture attempt, never a menu
  window.addEventListener('contextmenu', (e) => {
    if (e.target && e.target.tagName === 'CANVAS') e.preventDefault();
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  // every button in the game gives a small click. Capture phase, so a button
  // that stops propagation still answers.
  document.addEventListener('pointerdown', onUiTap, true);
  initReplay();
}

/** UI feedback for menus, HUD buttons and cards. */
function onUiTap(e) {
  const btn = e.target && e.target.closest ? e.target.closest('button') : null;
  if (!btn || btn.disabled) return;
  // Menu and pause-screen buttons give the quiet click. Gameplay buttons keep it
  // too, because a player presses those in the middle of a shot.
  if (game.state === 'menu' || paused || btn.matches('[data-pause]')) {
    return audio.ui('tap');
  }
  if (btn.id === 'opt-mute') return audio.ui('select');
  if (btn.matches('[data-back], .ghost, [data-go="title"]')) return audio.ui('back');
  if (btn.matches('.cta, .primary, [data-play], #again,   #results-retry, #results-replay')) {
    return audio.ui('start');
  }
  if (btn.matches('[data-pause], #pause')) return audio.ui('pause');
  return audio.ui('tap');
}

/** The bed under everything, chosen by the level's own entry in
 *  src/level-ambience.js: a street for downtown, pools and a crowd for the water
 *  park, and a bespoke spec for anything added after them. A level with no entry
 *  gets no bed rather than inheriting the wrong one. */
/** Start (or restart) the music that belongs to the current playable level. */
function startLevelMusic() {
  if (IS_DAILY) {
    audio.startDailyMusic();
    return;
  }
  const bed = ambienceFor(LEVEL_ID);
  if (bed && bed.kind === 'park') audio.startParkMusic();
}

function startAmbience() {
  // A page that opens on the sling (?play=1, a challenge link) has no menu to
  // play music for: the menu song is stopped here, because the first gesture is
  // the only chance the browser gives to make any sound at all. A menu page
  // starts it, since that is the song the player is meant to hear.
  if (IS_DAILY) {
    // the daily has its own carnival track: the menu playlist never follows
    // the player into the booth, whether the page opened from the menu or a link
    audio.stopMenuMusic(0.3);
    audio.startDailyMusic();
  } else if (AUTO_START) audio.stopMenuMusic(0.3);
  else audio.startMusic();
  const bed = ambienceFor(LEVEL_ID);
  if (!bed) {
    console.warn(`[ouch] no ambience for level "${LEVEL_ID}" - add one in src/level-ambience.js`);
    return;
  }
  if (bed.kind === 'street') audio.startAmbient();
  else if (bed.kind === 'park') {
    audio.startParkAmbience();
    // A page that opens on the menu keeps only the bed: the park band is the
    // level's own music and must not play over the menu playlist. It starts
    // when the run does (startLevelMusic).
    if (AUTO_START) audio.startParkMusic();
  } else audio.startCustomAmbience(bed);
  // the place introduces itself before the player does anything. The fairground
  // has no arrival call of its own: its bed and the wheel are the introduction.
  // Only the two hand-written beds get a flourish; a custom bed must not borrow
  // the street arrival (nor pull the Urban sound pack onto another level).
  if (!IS_DAILY) {
    if (bed.kind === 'park') audio.arrive('park');
    else if (bed.kind === 'street') audio.arrive('street');
  }
}

/**
 * Sound from the moment the app opens, as far as the browser allows it.
 *
 * Browsers keep Web Audio silent until the page has been interacted with, so
 * nothing can be heard before the first gesture — but there is no reason to
 * wait for one particular kind of gesture. A touch, a click, a key press or a
 * wheel scroll all count, and the first one to arrive starts the music and the
 * world sound together. On a returning visit or an installed app the graph is
 * allowed to run straight away, which is why this is done before the first
 * frame rather than at the first tap.
 */
function installAudioUnlock() {
  audio.prime();
  if (audio.running()) {
    startAmbience();
    return;
  }

  const gestures = ['pointerdown', 'pointerup', 'mousedown', 'touchstart', 'touchend', 'click', 'keydown', 'wheel'];
  let armed = true;

  // audible at last: stop listening and settle the bed under the game
  function disarm() {
    if (!armed) return;
    armed = false;
    for (const type of gestures) window.removeEventListener(type, unlock, true);
    window.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', unlock);
    window.removeEventListener('pageshow', unlock);
    startAmbience();
  }

  function unlock() {
    audio.resume();
    if (audio.running()) disarm();
  }

  /** A backgrounded tab or a phone call suspends the graph. Coming back is not
   *  a gesture, but it is the right moment to ask for it to run again. */
  function onVisible() {
    if (!document.hidden) unlock();
  }

  // capture phase, so a control that swallows the event cannot hide the first
  // gesture from the sound
  for (const type of gestures) {
    window.addEventListener(type, unlock, { capture: true, passive: true });
  }
  window.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', unlock);
  window.addEventListener('pageshow', unlock);

  // the browser can release the graph a moment after the handler returns, so
  // the unlock is also taken from the context itself
  audio.onRunning(disarm);
}

function onPointerDown(e) {
  // the replay studio has the frame: its own stage reads the drags
  if (replayStudio && replayStudio.active) return;
  // only the left mouse button (or a touch/pen) plays: a right-button press
  // must never pull the sling, steer or orbit
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  // audio was unlocked by the very first gesture of any kind, before this ran
  if (!app.playing) return;
  // a tap on the HUD is a button press, never the start of a pull
  if (e.target && e.target.closest && e.target.closest('button')) return;

  if (game.state === 'aim') {
    e.preventDefault();
    // A valid release is queued for the next physics tick: ignore a new touch
    // until that tick has turned the flyer over.
    if (pendingRelease) return;
    // PAIN style: the whole screen is the sling. Any pull aims it, and the camera
    // rides behind the sling, panning with every degree of that aim.
    if (aim.id === null) {
      aim.id = e.pointerId;
      aim.pointerId = e.pointerId;
      aim.startX = aim.x = e.clientX;
      aim.startY = aim.y = e.clientY;
      aim.moved = 0;
      aim.power = 0;
      audio.pullStart();
    } else if (spinId === null) {
      spinId = e.pointerId;
      spinStartX = e.clientX;
    }
    return;
  }

  if (game.state !== 'live') return;
  e.preventDefault();

  // the daily's shot is in the air: a thumb anywhere on the screen steers it
  if (IS_DAILY && dailyRun && dailyRun.shot && !dailyRun.locked) {
    if (airSteer.id === null) {
      airSteer.id = e.pointerId;
      airSteer.x0 = airSteer.x = e.clientX;
      airSteer.y0 = airSteer.y = e.clientY;
    }
    return;
  }

  const wet = inWaterBody();
  const deck = !wet && ragdoll.supportGap(world) <= CONFIG.ouch.groundGap;
  // Out of Ouch on the deck there is no lunge left to confuse the drag with:
  // the camera answers at once, and the free look stays wherever it is left.
  if (deck && canOrbit()) {
    orbit.id = e.pointerId;
    orbit.x = e.clientX;
    orbit.y = e.clientY;
    return;
  }
  if (wet) {
    // a drag in the water is a free paddle stroke, and a flick inside the same
    // drag is the Ouch lunge: both start here, and the release decides which
    if (steer.id === null) {
      steer.id = e.pointerId;
      steer.x0 = steer.x = e.clientX;
      steer.y0 = steer.y = e.clientY;
      steer.yaw = cam.yaw;
    }
    if (canNudge() && (!swipe || swipe.id === e.pointerId)) {
      swipe = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), water: true, deck: false };
    }
    armLookHold(e.pointerId, e.clientX, e.clientY, false);
    return;
  }
  if (canNudge() && (!swipe || swipe.id === e.pointerId)) {
    swipe = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), deck };
  } else if (steer.id === null) {
    steer.id = e.pointerId;
    steer.x0 = steer.x = e.clientX;
    steer.y0 = steer.y = e.clientY;
    steer.yaw = cam.yaw;
  }
  // A press held for a beat is always a camera look, whether or not Ouch is
  // left. On the deck the finger may already be moving: the hold still wins,
  // so a hold-drag can never turn into a lunge. In the water and in the air a
  // moving finger is steering or paddling, so only a still press becomes a look.
  armLookHold(e.pointerId, e.clientX, e.clientY, deck);
}

function onPointerMove(e) {
  if (replayStudio && replayStudio.active) return;
  if (e.pointerId === aim.id) {
    e.preventDefault();
    aim.x = e.clientX;
    aim.y = e.clientY;
    aim.moved = Math.max(aim.moved, Math.hypot(aim.x - aim.startX, aim.y - aim.startY));
    updateAim();
    return;
  }
  if (e.pointerId === spinId) {
    e.preventDefault();
    const dx = e.clientX - spinStartX;
    poseAngle = clamp(dx / 170, -1, 1) * CONFIG.launch.poseSpinMax;
    spinValue = poseAngle * CONFIG.launch.spinRatePerRad;
    return;
  }
  if (e.pointerId === airSteer.id) {
    e.preventDefault();
    airSteer.x = e.clientX;
    airSteer.y = e.clientY;
    return;
  }
  // an armed press that has started to travel is a swipe after all, unless it
  // is on the deck: there the hold timer still turns it into a camera look
  if (lookHold && e.pointerId === lookHold.id) {
    lookHold.x = e.clientX;
    lookHold.y = e.clientY;
    if (!lookHold.deck && Math.hypot(e.clientX - lookHold.x0, e.clientY - lookHold.y0) > CONFIG.camera.lookSlopPx) {
      cancelLookHold();
    }
  }
  if (e.pointerId === steer.id) {
    e.preventDefault();
    steer.x = e.clientX;
    steer.y = e.clientY;
    return;
  }
  if (e.pointerId === orbit.id) {
    e.preventDefault();
    orbit.yaw -= (e.clientX - orbit.x) * 0.008;
    orbit.pitch = clamp(orbit.pitch - (e.clientY - orbit.y) * 0.005, -0.55, 0.85);
    orbit.x = e.clientX;
    orbit.y = e.clientY;
    return;
  }
}

function onPointerUp(e) {
  if (replayStudio && replayStudio.active) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (lookHold && e.pointerId === lookHold.id) cancelLookHold();
  if (e.pointerId === airSteer.id) {
    airSteer.id = null;
    if (airStick) airStick.hide();
  }
  // a camera drag never lunges: once the hold timer has made it a look, the
  // release only puts the camera back under the chase
  if (e.pointerId === orbit.id) {
    orbit.id = null;
    return;
  }
  // a swipe is read before the paddle lets go, because in the water the same
  // finger is both: the drag paddles, and a flick out of it is the lunge
  if (swipe && e.pointerId === swipe.id) releaseSwipe(e);
  if (e.pointerId === aim.id) {
    // The shot is decided by the gesture, never by how much power it made: a
    // short pull is a short shot. Comparing power against a pixel threshold
    // swallowed every release under 15-19%, which is the bug this replaces.
    // Any actual travel is positive strength, so 1% and 15% both launch.
    // Only a press that never moved is a zero-distance tap, and a tap resets
    // the sling without spending a turn.
    // the release point is part of the gesture too: a fast flick can land its
    // last movement on pointerup with no move event after it
    const gestureId = aim.id;
    aim.x = e.clientX;
    aim.y = e.clientY;
    aim.moved = Math.max(aim.moved, Math.hypot(aim.x - aim.startX, aim.y - aim.startY));
    if (aim.moved > 0) updateAim();
    aim.id = null;
    const moved = Math.max(aim.moved, Math.hypot(aim.x - aim.startX, aim.y - aim.startY));
    if (moved > 0 && aim.power > 0) {
      aim.pointerId = gestureId;
      fire();
    } else {
      cancelAimPull({ snap: true });
    }
    return;
  }
  if (e.pointerId === spinId) {
    spinId = null;
    return;
  }
  if (e.pointerId === steer.id) {
    steer.id = null;
    return;
  }
}

/**
 * Read a swipe that has just been let go. On the deck it is the lunge; in the
 * water the same finger is already paddling, so only a flick out of the drag
 * spends an Ouch and the rest of a slow stroke stays the free paddle.
 * Returns true when it actually fired.
 */
function releaseSwipe(e) {
  let dx = e.clientX - swipe.x0;
  let dy = e.clientY - swipe.y0;
  let distance = Math.hypot(dx, dy);
  const elapsed = performance.now() - swipe.t0;
  const water = swipe.water === true;
  swipe = null;
  if (elapsed > CONFIG.ouch.swipeMaxDuration) return false;
  if (water && elapsed > CONFIG.ouch.waterFlickMs) return false;
  // A quick tap on the deck is a forward lunge. In the water a tap costs
  // nothing: the free paddle needs travel, and a flick is the paid kick.
  if (distance < CONFIG.ouch.swipeMinDistance) {
    if (water) return false;
    dx = 0;
    dy = -1;
    distance = 1;
  }
  if (game.state !== 'live' || game.ouch <= 0) return false;

  const fx = Math.cos(cam.yaw);
  const fz = Math.sin(cam.yaw);
  const nx = dx / distance;
  const ny = dy / distance;
  const wx = -fz * nx + fx * -ny;
  const wz = fx * nx + fz * -ny;

  // index 0 = the first lunge of this turn, which is the strongest
  const used = Math.min(CONFIG.ouch.max - game.ouch, CONFIG.ouch.powerByLunge.length - 1);
  const lungePower = CONFIG.ouch.powerByLunge[used];
  const pp = ragdoll.pelvisPos();
  const wet = inWaterBody();
  // Riding the park express. A swipe is aimed at the powder keg on the middle
  // car: the bang throws the flyer out, and it pays. Without it a rider would be
  // stuck in a walled carriage for ever.
  const inTrain = !!(IS_THEME && level && level.train && level.train.seated(pp));
  // The deep pool needs more than a pavement hop: a lunge down there kicks
  // like a spa jet, so a swimmer can always get back over the coping.
  const poolLift = !wet && !inTrain && inHotelPool(pp) && pp.y < HOTEL.pool.surface - 0.35 ? 8.5 : 0;
  // A deliberate lunge out of a coaster car clears the open-top walls; the
  // ride assist is switched off by the lunge itself, so the body is free.
  const rideLift = !wet && level.rides && level.rides.seatedOnCoaster && level.rides.seatedOnCoaster(pp) ? COASTER_LUNGE_LIFT : 0;
  // Phase 11: only ordinary free-play ground lunges get the clearer first hop.
  // Water power strokes, rides/ejectors, Daily Launch and Arena keep the old
  // fade, so their balance and special exits do not change.
  const standardHop = !CHALLENGE && !IS_DAILY && !wet && !inTrain && !poolLift && !rideLift;
  // The hop fades on the launch's own successful-use count, not on the meter:
  // Ouch handed back by a car or a wall buys another lunge, but that lunge hops
  // like the next one in the sequence, never the first again.
  const bounce = standardHop
    ? bounceLift(game.ouchUses, CONFIG.ouch)
    : bounceLiftPreserved(game.ouchUses, CONFIG.ouch);
  game.ouchUses += 1;

  game.ouch -= 1;
  hud.setOuch(game.ouch);
  // a lunge is the mechanic being used: the inactivity clock starts over, and a
  // countdown it had already started is dropped so normal play carries on
  noteActivity();
  hud.floater('-1 OUCH', e.clientX, e.clientY, 'spend');
  // Phase 12: a compact, stable marker for every deliberate Ouch spend, so the
  // best-moment picker can pair it with the fresh impact that followed.
  recordEvent('spend', {
    id: 'ouch-spend',
    use: game.ouchUses,
    kind: inTrain ? 'train' : wet ? 'stroke' : 'lunge',
    x: +pp.x.toFixed(2),
    y: +pp.y.toFixed(2),
    z: +pp.z.toFixed(2),
  });
  if (inTrain) {
    trainEscape(pp);
    audio.lunge();
    game.restTimer = 0;
    return true;
  }
  if (wet) {
    // in water the body is already being held by the water loop, which damps a
    // deck lunge away in a couple of frames. The kick asks the water to carry a
    // stroke for a moment and gives the same shove now, so the lunge reads as
    // swimming rather than as a wobble.
    ragdoll.nudge(wx, wz, lungePower * CONFIG.ouch.waterKickImpact, 0, bounce * CONFIG.ouch.waterBounce);
    level.swimKick(wx, wz, lungePower);
    splash(pp, wet.surface, 'POWER STROKE!');
  } else {
    ragdoll.nudge(wx, wz, lungePower, poolLift + rideLift, bounce);
    if (poolLift) splash(pp, HOTEL.pool.surface, 'POOL LUNGE!');
  }
  audio.lunge();
  game.restTimer = 0;
  return true;
}

function onPointerCancel(e) {
  if (replayStudio && replayStudio.active) return;
  // only the pointer that owns the pull (or the queued release) cancels it:
  // another finger lifting must never drop an already decided shot
  if (e.pointerId === aim.id || (pendingRelease && pendingRelease.pointerId === e.pointerId)) cancelAimPull({ snap: true });
  if (e.pointerId === spinId) spinId = null;
  if (e.pointerId === steer.id) steer.id = null;
  if (e.pointerId === airSteer.id) {
    airSteer.id = null;
    if (airStick) airStick.hide();
  }
  if (e.pointerId === orbit.id) orbit.id = null;
  if (lookHold && e.pointerId === lookHold.id) cancelLookHold();
  if (swipe && e.pointerId === swipe.id) swipe = null;
}

/* --------------------------------------------------------------- looking */

/**
 * A press that stays put becomes a look. The finger is down and still for a
 * beat, so the same touch stops being a lunge and starts orbiting the camera:
 * the player can study the street without spending the Ouch they are saving.
 * Any travel past the slop first cancels this and the drag stays a swipe.
 */
function armLookHold(pointerId, x, y, deck = false) {
  cancelLookHold();
  const hold = { id: pointerId, x, y, x0: x, y0: y, deck, timer: 0 };
  hold.timer = setTimeout(() => {
    if (!lookHold || lookHold.id !== pointerId) return;
    const at = lookHold;
    lookHold = null;
    // the hold wins: drop any lunge or paddle this finger had started
    if (swipe && swipe.id === pointerId) swipe = null;
    if (steer.id === pointerId) steer.id = null;
    if (orbit.id === null) {
      orbit.yaw = cam.yaw;
      orbit.pitch = 0;
    }
    orbit.id = pointerId;
    orbit.x = at.x;
    orbit.y = at.y;
  }, CONFIG.camera.lookHoldMs);
  lookHold = hold;
}

function cancelLookHold() {
  if (!lookHold) return;
  clearTimeout(lookHold.timer);
  lookHold = null;
}

/**
 * Let go of every gesture the new frame has invalidated, without touching the
 * run. Only the input is cleared: the turn, the body, the ragdoll and the clock
 * are all left exactly where they were.
 */
function dropInputForFold() {
  cancelAimPull();
  cancelLookHold();
  spinId = null;
  steer.id = null;
  orbit.id = null;
  airSteer.id = null;
  if (airStick) airStick.hide();
  swipe = null;
}

/** Drop a pull the player never released. No turn, Ouch or Daily window is spent. */
function cancelAimPull({ snap = true } = {}) {
  cancelLookHold();
  const wasAiming = game.state === 'aim';
  if (!wasAiming && aim.id === null && !pendingRelease) return;
  pendingRelease = null;
  aim.id = null;
  aim.moved = 0;
  aim.power = 0;
  aim.yaw = 0;
  aim.pitch = defaultPitch();
  if (wasAiming) {
    audio.pullEnd(false);
    hideAimVisuals();
  }
  // Snap the held rig and pose back to the rest stance. The flyer stays in the
  // fixed hold; no launch, Daily spend or challenge throw has happened.
  if (snap && wasAiming && launcher && ragdoll) {
    launcherKick = 0;
    launcherLoad = 0;
    launcherVel = 0;
    slingPull = 0;
    loadIn = 1;
    launcher.clearHeld();
    launcher.setLoad(0, 0);
    launcher.root.updateMatrixWorld(true);
    ragdoll.holdPose(loadingPose(0, 0, heroMoves()), pouchOrigin(), 0);
    cam.yaw = CONFIG.camera.aimYawBias + aim.yaw * CONFIG.camera.yawFollowAim;
  }
}

function onWheel(e) {
  if (game.state !== 'aim') return;
  e.preventDefault();
  poseAngle = clamp(poseAngle - e.deltaY * 0.002, -CONFIG.launch.poseSpinMax, CONFIG.launch.poseSpinMax);
  spinValue = poseAngle * CONFIG.launch.spinRatePerRad;
}

/* ---------------------------------------------------------------- aim */

function updateAim() {
  const shot = aimFromDrag(aim.x - aim.startX, aim.y - aim.startY, dragReach(), pinTuning());
  // pull length is power, pull direction is the shot, so the two never fight
  aim.power = shot.power;
  if (shot.aimed) {
    // a bowling lane points at its pin deck: a straight pull follows the lane
    // even when the sling and the rack are not on the same z line
    aim.yaw = shot.yaw + laneYaw();
    aim.pitch = shot.pitch;
  }

}

/** How long a full-power pull is on this screen: a comfortable thumb travel on a phone. */
function dragReach() {
  return clamp(
    Math.min(size.w, size.h) * CONFIG.launch.dragFraction,
    CONFIG.launch.dragMinPx,
    CONFIG.launch.dragMaxPx
  );
}

function aimSpeed() {
  return speedForPower(aim.power, shotScale());
}

function aimDirection() {
  return directionFor(aim.yaw, aim.pitch);
}

/** Build the launcher once. From here it animates itself from one number. */
/**
 * A single aim chevron: a flat V lying in its own XY plane with the apex at +Y,
 * so an instance only has to be turned to point along the arc.
 */
function chevronGeometry() {
  const halfT = 0.042;
  const apex = [0, 0.26];
  const ends = [[-0.36, -0.22], [0.36, -0.22]];
  const pos = [];
  for (const [ex, ey] of ends) {
    const dx = ex - apex[0];
    const dy = ey - apex[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * halfT;
    const ny = (dx / len) * halfT;
    const a0 = [apex[0] + nx, apex[1] + ny];
    const b0 = [ex + nx, ey + ny];
    const b1 = [ex - nx, ey - ny];
    const a1 = [apex[0] - nx, apex[1] - ny];
    pos.push(a0[0], a0[1], 0, b0[0], b0[1], 0, b1[0], b1[1], 0);
    pos.push(a0[0], a0[1], 0, b1[0], b1[1], 0, a1[0], a1[1], 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return geo;
}

function buildSlingRig() {
  launcher = buildLauncher({ wood: makeWoodTexture(), sign: makeLauncherSign() });
  // the rig's own root sits a little ahead of the launch point it serves. The rig
  // keeps its own matrix, so the move has to be baked into it here.
  launcher.root.position.x = SLING_X + 0.4;
  // a raised sling takes its whole rig up with it: the deck, the plank, the arms
  // and the harness bar all stand on the level's own launch tower
  launcher.root.position.y = SLING_LIFT;
  launcher.deckTop += SLING_LIFT;
  launcher.root.updateMatrix();
  launcher.root.updateMatrixWorld(true);
  scene.add(launcher.root);
  launcher.setLoad(0);
}

const harnessBarA = new THREE.Vector3();
const harnessBarB = new THREE.Vector3();
const handA = new THREE.Vector3();
const handB = new THREE.Vector3();
const footA = new THREE.Vector3();
const footB = new THREE.Vector3();
// the origin of the last loaded pose: the arc leaves from where he really is
const aimAt = new THREE.Vector3(CONFIG.launch.origin.x, CONFIG.launch.origin.y, CONFIG.launch.origin.z);

/**
 * Where the loaded flyer's hips are: the launcher's own waist bar, plus the
 * anatomy of a body braced against it. Nothing here is a hand-tuned screen
 * offset — if the deck slides, the bar swings or the pull changes, he goes with
 * the rig instead of floating in front of it.
 */
function pouchOrigin(out = aimAt) {
  // The carriage owns the launch point: the yoke can turn or the carriage can
  // slide, and the flyer is placed from the same world point every time.
  return launcher.pouchPoint(out);
}

/** Free 360 camera once the Ouch points are gone and the body is down. */
function canOrbit() {
  if (game.state !== 'live' || game.ouch > 0 || game.pendingEnd > 0) return false;
  return ragdoll.supportGap(world) <= CONFIG.ouch.groundGap;
}

/** A first-play tip: shown once, then never again. Tips never burn behind the
 *  menu — only the launch you are actually playing counts. */
function tip(id, text) {
  if (!app.playing) return '';
  return hints.offer(id, text);
}

/** On the deck — standing, sliding, or being towed along by a car — a swipe lunges.
 *  Only an airborne body uses the same drag to steer the flight. */
/** The pool the body is floating in, or null. Water is a surface you can push
 *  off, so a swimmer counts as supported for the lunge without being on a deck. */
function inWaterBody() {
  // every level that has water answers here: the park's pools, and the street's
  // roof pool and fountain (attached where the street level is built)
  if (!level || !level.inWater) return null;
  return level.inWater(ragdoll.pelvisPos());
}

/** Urban Jungle has no buoyancy pass of its own — the park owns that — so the
 *  two basins the body can reach are held here. While the pelvis is under the
 *  surface it gets a lift about equal to its own weight and a little drag, so a
 *  body that goes in bobs at the top instead of lying on the tiled floor, and a
 *  stroke can take it over the coping. */
function holdStreetWater(step) {
  const w = inWaterBody();
  if (!w || !ragdoll) return;
  const p = ragdoll.pelvisPos();
  if (p.y >= w.surface - 0.04) return;
  // every part carries its own weight, not just the pelvis: a lift on the pelvis
  // alone is a tenth of the body's weight and the ragdoll simply hangs off it
  const depth = Math.min(1, (w.surface - p.y) / 0.7);
  const lift = 9.81 * depth * step * 1.06;
  const drag = 1 - Math.min(0.45, 2.6 * step);
  for (const part of ragdoll.parts) {
    const body = part.body;
    if (!body || !body.mass) continue;
    const mass = body.mass();
    // a limb still above the surface does not float: only what is under water
    // is pushed, so the body rolls and settles like a body in a pool
    const at = body.translation();
    if (at.y > w.surface + 0.05) continue;
    body.applyImpulse({ x: 0, y: mass * lift, z: 0 }, true);
    const v = body.linvel();
    body.setLinvel({ x: v.x * drag, y: v.y * drag, z: v.z * drag }, true);
  }
}

/**
 * Where the thumb is held, as a swim stroke.
 *
 * A drag used to be the only way to paddle: the hand had to keep travelling for
 * the body to keep moving, so a held thumb went still and a swimmer had to keep
 * sawing at the screen to cross a pool. The water reads the screen as a compass
 * now — the middle is no stroke, the edges are full power, and the direction is
 * measured from the centre so a finger can simply rest where it points. The
 * floating body keeps the stroke up every frame the finger is down; lifting it
 * clears steer.id, which is what stops the body.
 */
function swimHeading() {
  if (steer.id === null) return null;
  const halfW = Math.max(1, window.innerWidth) * 0.5;
  const halfH = Math.max(1, window.innerHeight) * 0.5;
  const dx = (steer.x - halfW) / halfW;
  const dy = (steer.y - halfH) / halfH;
  const mag = Math.hypot(dx, dy);
  // a thumb parked near the middle of the screen is somebody taking a breath
  if (mag < CONFIG.swim.deadZone) return null;
  const k = Math.min(1, (mag - CONFIG.swim.deadZone) / CONFIG.swim.fullAt);
  return { nx: (dx / mag) * k, ny: (dy / mag) * k };
}

function canNudge() {
  if (game.state !== 'live' || game.ouch <= 0 || game.pendingEnd > 0) return false;
  if (ragdoll.supportGap(world) <= CONFIG.ouch.groundGap) return true;
  // the bug this solves: floating cut supportGap loose from the ground, so the
  // swipe was read as flight steering and Ouch movement switched off in water
  return !!inWaterBody();
}

/* ------------------------------------------------------ CHALLENGE ARENA */

/* ------------------------------------------------------- OUCH! DAILY LAUNCH */

/** A won launch waiting for COLLECT, kept across a reload so it is never lost. */
function readDailyPending() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const p = JSON.parse(localStorage.getItem(DAILY_PRIZE_KEY) || 'null');
    if (!p || typeof p.claim !== 'string' || !p.claim || !(Number(p.value) > 0)) return null;
    return {
      claim: p.claim,
      value: Math.round(Number(p.value)),
      index: Number.isFinite(Number(p.index)) ? Math.max(0, Math.round(Number(p.index))) : 0,
      tier: typeof p.tier === 'string' ? p.tier : 'small',
    };
  } catch (e) {
    return null;
  }
}

function writeDailyPending(pending) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(DAILY_PRIZE_KEY, JSON.stringify(pending));
  } catch (e) { /* the in-memory card still pays */ }
}

function clearDailyPending() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(DAILY_PRIZE_KEY);
  } catch (e) { /* nothing else to clear */ }
}

/**
 * COLLECT, and the one place a daily launch pays. The wallet claim makes a
 * double tap, a second tab or a reload pay the same result exactly once.
 */
function collectDailyPrize(pending) {
  if (!pending || !pending.claim || !(pending.value > 0)) {
    return { ok: false, reason: 'invalid', balance: wallet.balance() };
  }
  const receipt = wallet.grant(pending.claim, pending.value, { kind: 'daily-launch', sector: pending.index });
  if (receipt.ok || receipt.duplicate) {
    clearDailyPending();
    return {
      ok: receipt.ok === true,
      duplicate: receipt.duplicate === true,
      paid: receipt.paid || 0,
      balance: wallet.balance(),
    };
  }
  return { ok: false, paid: 0, balance: wallet.balance(), reason: receipt.reason || 'failed' };
}

/**
 * The daily is one shot at a prize wheel, so it keeps the sling, the ragdoll,
 * the collisions, the camera and the HUD, and owns only what is new: a wheel
 * that turns, the moment the body comes to rest, and the payout.
 */
function initDaily() {
  confetti = createConfetti(scene);
  airStick = createAirStick({ label: 'STEER' });
  // `paid` is the second go of the day, bought with Ouch Bucks: same sling, same
  // wheel, its own claim id, and the free window is left exactly as it was
  dailyRun = { shot: false, flight: 0, rest: 0, done: false, window: '', claim: '', stage: 0, paid: false, steer: { x: 0, z: 0 } };
  dailyRun.paid = !!dailyLaunch.paid().ready;
  wheelSector = -1;
  // The day is spent by the shot, not by walking into the venue: a player who
  // lines a pull up and backs out has not used their launch. Entry only reads the
  // window (resetRun stows the sling when it is gone) and fire() spends it.
  dailyRun.window = '';
  document.body.classList.add('daily-venue');
  // a contact with any part of the wheel has to be recognisable in the collision
  // drain, or a landing could only be guessed at from where the body ended up
  for (const handle of level.wheel.colliders || []) colliderOwner.set(handle, { kind: 'wheel' });
  // the wheel is the one thing in the world that moves on its own; put its paint
  // on its colliders before the first frame is drawn
  level.wheel.update(0);
  if (dailyVisuals) dailyVisuals.sync(0);
  // a small read-only window for the daily's own tuning and tests
  window.__daily = {
    get run() { return dailyRun ? { ...dailyRun } : null; },
    get state() { return game.state; },
    get angle() { return level && level.wheel ? level.wheel.angle : -1; },
    get pelvis() { return ragdoll.pelvisPos(); },
    get locked() { return dailyRun ? dailyRun.locked || null : null; },
    get prediction() { return dailyPrediction || null; },
    get available() { return dailyLaunch.state().ready; },
    get paid() { return dailyLaunch.paid(); },
    get steering() {
      const st = dailySteerAxes();
      const v = ragdoll.pelvisLinvel();
      return { x: Number(st.x.toFixed(3)), y: Number(st.y.toFixed(3)), lateral: Number(Math.hypot(v.x, v.z).toFixed(2)), airborne: canAirSteer() };
    },
    get wheelSpinning() { return !!(level && level.wheel && level.wheel.spinning); },
    get budget() { return dailyRun && dailyRun.steer ? { ...dailyRun.steer } : null; },
    get window() { return dailyLaunch.state().window || ''; },
    // cosmetic only: light or clear a wedge, for looking at the dressing
    setWedge(i, tier = 'small') { if (dailyVisuals && dailyVisuals.highlight) dailyVisuals.highlight(i, tier); },
    clearWedge() { if (dailyVisuals && dailyVisuals.clearHighlight) dailyVisuals.clearHighlight(); },
    get highlight() { return dailyVisuals && dailyVisuals.highlightState ? dailyVisuals.highlightState() : null; },
  };
}

/** The per-frame half of the wheel: paint, bulbs, confetti and the tick. */
function updateDailyFrame(dt) {
  if (!dailyRun) return;
  // the daily's own indicator runs in every state, so the wedge under the
  // pointer keeps being forecast while the body is in the air, not just on the
  // sling: that is what lets a player steer toward a sector and watch it come
  updateDailyAimHint();
  if (level && level.wheel) {
    const idx = level.wheel.index;
    if (idx !== wheelSector) {
      wheelSector = idx;
      // one dry tick per sector the rim passes: the wheel reads as turning even
      // while the camera is on the flyer
      if (game.state === 'aim' || game.state === 'live' || game.state === 'over') audio.wheelTick(1);
    }
  }
  if (dailyVisuals) dailyVisuals.sync(simTime);
  if (confetti) confetti.update(dt);
}

/**
 * The daily's whole rule book. No Ouch meter, no score clock, no chain: one
 * release, then the body is watched until it stops, and wherever it stopped is
 * the sector that pays.
 */
/**
 * The stick, from whichever hand is on the screen: a thumb on a touchscreen
 * anywhere in the venue, or the arrow keys on a keyboard. Both are the same
 * -1..1 vector, so the physics never knows which one it got.
 */
function dailySteerAxes() {
  if (airSteer.keys.size) {
    let x = 0;
    let y = 0;
    for (const code of airSteer.keys) {
      const v = AIR_KEYS[code];
      if (v) {
        x += v[0];
        y += v[1];
      }
    }
    const len = Math.hypot(x, y) || 1;
    return { x: x / len, y: y / len };
  }
  if (airSteer.id !== null) {
    const cfg = CONFIG.launch.airControl;
    return stickVector(airSteer.x - airSteer.x0, airSteer.y - airSteer.y0, airStickRadius(), cfg.deadzone);
  }
  return { x: 0, y: 0 };
}

/**
 * Full deflection, in CSS pixels, on the frame that is up now: the same share of
 * a phone's short edge, clamped to what a thumb can actually reach on a tablet
 * or the inner display. The ring under the thumb is drawn from this number.
 */
function airStickRadius() {
  return stickRadius(Math.min(size.w, size.h), CONFIG.launch.airControl.radius);
}

/** Is the flyer in the air and still steerable? One place decides. */
function canAirSteer() {
  return !!(IS_DAILY && dailyRun && dailyRun.shot && !dailyRun.locked && !dailyRun.done && game.state === 'live');
}

/**
 * One step of airborne steering. The push is spread over every part of the body
 * by the ragdoll, so the joints keep working and the flyer keeps tumbling: all
 * this decides is the small lean the thumb asks for, and never past its cap.
 */
function updateDailyAirControl(h) {
  if (!canAirSteer()) {
    if (airStick) airStick.hide();
    return;
  }
  const cfg = CONFIG.launch.airControl;
  const st = dailySteerAxes();
  if (airStick) {
    const r = airStickRadius();
    // the ring appears under the thumb the moment it lands, before it is pushed:
    // the control has to be visible to be discovered, and a thumb that has not
    // moved yet is a stick at rest, not an absent one
    if (airSteer.id !== null) airStick.show(airSteer.x0, airSteer.y0, st.x, st.y, r);
    else if (airSteer.keys.size) airStick.show(window.innerWidth / 2, window.innerHeight * 0.78, st.x, st.y, r);
    else airStick.hide();
  }
  if (Math.hypot(st.x, st.y) <= 0.01) return;
  const dir = steerDir(st.x, st.y, dailyRun.steerYaw != null ? dailyRun.steerYaw : cam.yaw);
  const strength = Math.min(1, Math.hypot(st.x, st.y));
  // The budget, not the body: `steer` is everything the thumb has already added
  // since the release, so "how much more can I lean?" is asked of the thumb's own
  // record instead of the shot's speed. That is what makes the control full -
  // with the old rule a launched body was already past the cap, so pushing
  // forward did nothing and pushing back could not slow it down. Now the same
  // budget can be spent down the lane, across it, or against the shot to hold it
  // short, and the ragdoll underneath is untouched: gravity, momentum, tumble and
  // every collision still belong to the physics.
  const budget = dailyRun.steer || (dailyRun.steer = { x: 0, z: 0 });
  const d = assistDelta(budget, dir.x, dir.z, h, cfg.accel, cfg.maxShift, strength);
  if (d.x || d.z) {
    budget.x += d.x;
    budget.z += d.z;
    // horizontal only: the thumb moves the landing around the face of the wheel,
    // the fall itself still belongs to gravity
    ragdoll.pushAir(d.x, 0, d.z);
  }
}

/**
 * What the player's thumb is asking the air animation for, or null when there is
 * no finger down. In the daily run this is the same stick that steers the shot;
 * everywhere else a drag in the air only poses the body, because the flight of
 * the shot still belongs to the sling.
 */
function airIntent() {
  if (IS_DAILY && dailyRun && dailyRun.shot && !dailyRun.locked) {
    const st = dailySteerAxes();
    return { steer: Math.hypot(st.x, st.y) > 0.01 ? st : null, yaw: cam.yaw };
  }
  if (steer.id !== null) {
    const cfg = CONFIG.launch.airControl;
    const r = stickRadius(Math.min(window.innerWidth, window.innerHeight), cfg.radius);
    const v = stickVector(steer.x - steer.x0, steer.y - steer.y0, r, cfg.deadzone);
    if (v.x || v.y) return { steer: v, yaw: cam.yaw };
  }
  return { steer: null, yaw: cam.yaw };
}

/** Arrow keys and WASD are the keyboard's thumb on the same stick. */
function onAirKeyDown(e) {
  if (!AIR_KEYS[e.code] || !canAirSteer()) return;
  if (e.repeat) return;
  airSteer.keys.add(e.code);
  e.preventDefault();
}

function onAirKeyUp(e) {
  if (!airSteer.keys.has(e.code)) return;
  airSteer.keys.delete(e.code);
  if (!airSteer.keys.size && airStick && airSteer.id === null) airStick.hide();
}

function updateDaily(h) {
  if (!dailyRun || dailyRun.done || game.state !== 'live') return;
  updateDailyAirControl(h);
  dailyRun.flight += h;
  const p = ragdoll.pelvisPos();

  // Settling is measured by how far the body actually travels, not by its
  // velocity: a body lying on a turning wheel has the wheel's speed under it for
  // as long as it stays there, so a speed test would never fire. Sample where it
  // is twice a second and call it landed when it stays put.
  if (!dailyRun.mark) dailyRun.mark = { x: p.x, y: p.y, z: p.z, t: dailyRun.flight };
  if (dailyRun.flight - dailyRun.mark.t >= 0.5) {
    const moved = Math.hypot(p.x - dailyRun.mark.x, p.y - dailyRun.mark.y, p.z - dailyRun.mark.z);
    if (dailyRun.flight > 0.8 && moved < 0.95) dailyRun.rest += 0.5;
    else dailyRun.rest = 0;
    dailyRun.mark = { x: p.x, y: p.y, z: p.z, t: dailyRun.flight };
  }

  const lost = p.y < -4 || p.x < DAILY_GROUND.xMin - 2 || p.x > DAILY_GROUND.xMax + 2;
  if (lost || dailyRun.rest >= 1 || dailyRun.flight > 8) {
    game.state = 'over';
    finishDaily();
  }
}

/** The payoff: read the sector under the body, bank it, celebrate it, show it. */
/**
 * The wheel answered: the first contact between the flyer and the painted face
 * is the launch's result, and it is locked there. Everything after it - a
 * bounce, a slide along the face, a second landing on a better wedge - is show,
 * not score.
 */
function dailyContact(h1, h2) {
  if (!dailyRun || dailyRun.done || dailyRun.locked) return;
  if (!level || !level.wheel) return;
  const a = colliderOwner.get(h1);
  const b = colliderOwner.get(h2);
  if (!(a && a.kind === 'wheel') && !(b && b.kind === 'wheel')) return;
  const point = wheelContactPoint(h1, h2);
  if (!point) return;
  // The contact is the trigger; the sector is where the body came down. A limb
  // brushing the face two metres from the torso should not read as a landing on
  // whatever wedge the hand happened to reach, so the pelvis decides whenever it
  // is over the face, and the contact point only answers for a shot that lands
  // with the body still off the wheel.
  const pelvis = ragdoll.pelvisPos();
  const torso = level.wheel.landingAt(new THREE.Vector3(pelvis.x, pelvis.y, pelvis.z));
  const landing = torso.onFace ? torso : level.wheel.landingAt(point);
  // the lip, the rim and the dividers can catch a shot: only the painted face pays
  if (!landing.onFace) return;
  dailyRun.locked = {
    index: landing.index,
    value: landing.value,
    at: dailyRun.flight,
    x: point.x,
    y: point.y,
    z: point.z,
  };
  // a landing is a hit: the wheel takes the impact, the camera and the sound do too
  shake = Math.max(shake, 0.3);
  audio.wheelTick(1.8);
  renderDirty = true;
  // the launch is over the instant it is locked: no more steering, the wheel runs
  // down so the paying wedge can be read, and the body gets one small cheer
  airSteer.id = null;
  airSteer.keys.clear();
  if (airStick) airStick.hide();
  if (level.wheel.stopSpin) level.wheel.stopSpin();
  if (ragdoll.cheer) ragdoll.cheer();
  if (dailyVisuals && dailyVisuals.react) dailyVisuals.react('hit');
}

/** The world-space point of the first contact between two colliders, if any. */
function wheelContactPoint(h1, h2) {
  const c1 = world.getCollider(h1);
  const c2 = world.getCollider(h2);
  if (!c1 || !c2) return null;
  let point = null;
  world.contactPair(c1, c2, (manifold) => {
    if (point || manifold.numContacts() === 0) return;
    const c = manifold.solverContactPoint(0);
    if (c) point = new THREE.Vector3(c.x, c.y, c.z);
  });
  return point;
}

function finishDaily() {
  if (!dailyRun || dailyRun.done) return;
  dailyRun.done = true;
  if (dailyVisuals) dailyVisuals.hideAim();
  // no face contact, no prize: a shot that never reached the wheel cannot pay,
  // and the day is handed back rather than burned
  if (!dailyRun.locked) {
    finishDailyMiss();
    return;
  }
  const hit = dailyRun.locked;
  const tier = prizeTier(hit.value);
  const window = dailyRun.window || dailyLaunch.state().window;
  // the claim was minted when the shot was released, so the free shot and each
  // paid one carry their own id and can never pay twice
  const claim = dailyRun.claim
    || (dailyRun.paid
      ? dailyLaunch.paidClaimId(window) || (window ? `daily-launch-paid:${window}` : '')
      : dailyLaunch.claimId() || (window ? `daily-launch:${window}` : ''));
  // The wallet claim makes the payout exactly once; the card shows the result
  // immediately and COLLECT performs the grant.
  const alreadyClaimed = !claim || wallet.hasClaim(claim);
  const pending = { claim, value: hit.value, index: hit.index, tier };
  if (!alreadyClaimed) writeDailyPending(pending);
  const banked = !alreadyClaimed;
  game.scoreLaunch = hit.value;
  game.scoreTotal += hit.value;

  audio.prize(banked ? tier : 'small');
  const jackpot = banked && tier === 'jackpot';
  const payoutNote = jackpot
    ? `JACKPOT! ${formatBucks(hit.value)} BUCKS!`
    : banked
      ? `${formatBucks(hit.value)} BUCKS!`
      : 'ALREADY CLAIMED TODAY';
  hud.notice({
    text: payoutNote,
    tone: banked ? 'massive' : 'impact',
  });
  hud.pulse(jackpot ? 4 : 2);
  shake = Math.max(shake, jackpot ? 1.5 : tier === 'big' ? 0.7 : 0.5);
  // the gold sector itself answers: its halo flares, its light blooms and the
  // stands jump and wave for the win
  if (dailyVisuals && dailyVisuals.celebrate) dailyVisuals.celebrate(tier);
  if (confetti) {
    const at = { x: DAILY.wheel.x, y: DAILY.wheel.y + 1.1, z: 0 };
    confetti.burst(at, jackpot ? 1.9 : tier === 'big' ? 1.2 : 0.9);
    if (jackpot) {
      // three waves, so the jackpot is a longer moment than a normal win
      setTimeout(() => { if (confetti) confetti.burst(at, 1.6); }, 380);
      setTimeout(() => { if (confetti) confetti.burst(at, 1.4); }, 760);
    }
  }
  renderDirty = true;
  // the result is immediate, with the wedge that paid kept lit behind it
  if (dailyVisuals && dailyVisuals.highlight) dailyVisuals.highlight(hit.index, tier);
  const before = wallet.balance();
  const nextOffer = dailyLaunch.offer();
  const card = {
    value: hit.value,
    index: hit.index,
    tier,
    paid: banked,
    offer: nextOffer ? { price: nextOffer.price, final: nextOffer.final } : null,
    before,
    after: before + hit.value,
    onCollect: banked && claim ? () => {
      const receipt = collectDailyPrize(pending);
      if (receipt.ok || receipt.duplicate) {
        try { audio.cash('flip', { gain: 0.16, jitter: 0.09 }); } catch (e) { /* silent */ }
      }
      return receipt;
    } : null,
    onClose: leaveDaily,
  };
  showPrizeCard(card);
}

/**
 * Nothing landed on the face. No currency is granted, the window is refunded so
 * the miss costs nothing, and the player is offered the sling again rather than
 * a receipt for a shot that did not happen.
 */
function finishDailyMiss() {
  // a miss on the paid shot hands the shot back, and never the free window: the
  // free launch has already been taken today
  if (dailyRun.paid) dailyLaunch.refundPaid(dailyRun.stage || 0);
  else if (dailyRun.window) dailyLaunch.refund(dailyRun.window);
  dailyRun.window = '';
  dailyRun.claim = '';
  hud.notice({ text: 'MISSED THE WHEEL', tone: 'impact' });
  hud.pulse(1);
  shake = Math.max(shake, 0.4);
  if (dailyVisuals && dailyVisuals.react) dailyVisuals.react('miss');
  renderDirty = true;
  setTimeout(() => showMissCard({ onRetry: retryDaily }), 900);
}

/** Back to the menu: the daily is spent, and the menu is where it is waited for. */
function leaveDaily() {
  levelIntro.hide();
  if (dailyVisuals && dailyVisuals.clearHighlight) dailyVisuals.clearHighlight();
  hidePrizeCard();
  // back to the launch screen, where the next attempt is offered
  navigateToMenu('daily-launch', { offer: !!dailyLaunch.offer() });
}

/** Reload the arena for another pull. The day was refunded, so this is free. */
function retryDaily() {
  navigateToPlay({ level: 'daily', challenge: null });
}

/**
 * A challenge is one of the real levels with a job to do. Its props go in once
 * the world is built, and the run is a thin layer over the existing turn: the
 * same sling, the same ragdoll, the same collisions and scoring, with a clock,
 * a target and a medal at the end instead of the free-play summary.
 */
function initChallenge() {
  if (!CHALLENGE) return;
  // a direct link to a challenge inside a locked cup is sent back to the hub
  const gateStore = createChallengeStore();
  if (!gateStore.unlocked(CHALLENGE.cup)) {
    const back = new URL(window.location.href);
    back.search = '';
    back.searchParams.set('menu', 'challenges');
    window.location.replace(back.toString());
    return;
  }
  const arena = spawnChallengeArena({
    RAPIER,
    world,
    level,
    scene,
    propMeshes,
    def: CHALLENGE,
    register: (handle, prop) => colliderOwner.set(handle, { kind: 'prop', prop }),
  });
  for (const prop of arena.props) {
    breakers.register(prop);
    vehicles.register(prop);
  }
  closeLevelForChallenge();
  challenge = {
    def: CHALLENGE,
    cup: CUPS.find((c) => c.id === CHALLENGE.cup) || CUPS[0],
    store: createChallengeStore(),
    props: arena.props,
    ring: arena.ring,
    ringMesh: arena.ringMesh,
    // the rule book for this game: score, frames, multipliers, checkpoints
    rules: createRun(CHALLENGE),
    markers: arena.markers || [],
    zone: arena.zone || null,
    zoneHit: false,
    pinsDown: 0,
    lastBounce: -9,
    time: CHALLENGE.time,
    max: CHALLENGE.time,
    started: false,
    done: false,
    launchesLeft: CHALLENGE.launches,
    throwNo: 0,
    bumps: 0,
    splash: 0,
    ringDist: null,
    score: 0,
    result: null,
  };
  hud.setScoreLabel(CHALLENGE.unit === 'PTS' ? 'POINTS' : CHALLENGE.unit, CHALLENGE.unit === 'PTS');
  updateRingGuides(challenge, simTime);
  syncChallengeHud();
}

/**
 * A challenge is an event, and the level is closed for it: the traffic is parked
 * under the map with its colliders off, on every level, not only the street.
 * Otherwise a passing van bowls half the pins, sets off the barrels and takes
 * the medal out of the player's hands. Bystanders stay: they are part of the
 * mess, not the referee. Nothing here runs in normal play.
 */
function closeLevelForChallenge() {
  for (const prop of level.props) {
    if (!prop.traffic || prop.challenge) continue;
    prop.closedForChallenge = true;
    // the route keeps driving the body, so the colliders go and the mesh is
    // scaled away: a reset that turns every prop back on cannot undo a zero
    for (const collider of prop.colliders) collider.setEnabled(false);
    const mesh = propMeshes.get(prop.id);
    if (mesh) {
      mesh.visible = false;
      mesh.scale.setScalar(0.0001);
    }
  }
  // the arena is its own patch of ground: the level's loose furniture inside it
  // is taken away as well, so the lane, the panels and the pins are not read
  // through a bench or a planter. The floor and the big set pieces are not props
  // at all, so the fountain, the rides and the castle stay exactly as they are.
  // The zone itself lives in challengeArena.js so the headless spawn clears the
  // same colliders (bowling pins used to start inside the roadworks barrier).
  const zone = challengeClearZone(CHALLENGE, level.props);
  if (!zone) return;
  clearChallengeArea(level, CHALLENGE);
  for (const prop of level.props) {
    if (!prop.arenaCleared || prop.challenge) continue;
    const mesh = propMeshes.get(prop.id);
    if (mesh) {
      mesh.visible = false;
      mesh.scale.setScalar(0.0001);
    }
  }
  const clears = zone.clears;
  const kept = new Set();
  for (const mesh of propMeshes.values()) mesh.traverse((o) => kept.add(o));
  // the flyer is not scenery: a skinned hero mesh sits at the origin with a
  // small bounding sphere, so the lane sweep below would hide the whole body
  if (heroSkinned && heroSkinned.root) heroSkinned.root.traverse((o) => kept.add(o));
  for (const mesh of ragMeshes.values()) if (mesh) mesh.traverse((o) => kept.add(o));
  scene.traverse((o) => {
    if (o.userData && o.userData.challengeKeep) o.traverse((d) => kept.add(d));
  });
  const p = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh || kept.has(o) || !o.geometry) return;
    o.geometry.computeBoundingSphere();
    const radius = o.geometry.boundingSphere ? o.geometry.boundingSphere.radius : 99;
    if (radius > 6) return; // the ground, the buildings, the big set pieces
    o.getWorldPosition(p);
    if (p.y < -0.4 || p.y > 5.5) return; // anything above the eyeline is not in the way
    if (!clears(p.x, p.y, p.z)) return;
    o.visible = false;
  });
}

/** Put every prop mesh back on show, except the ones the challenge parked away. */
function restorePropVisibility() {
  const hidden = new Set();
  for (const prop of level.props) {
    if (prop.closedForChallenge || prop.arenaCleared) hidden.add(prop.id);
  }
  for (const [id, mesh] of propMeshes) {
    if (!hidden.has(id)) mesh.visible = true;
  }
}

/** What this run is worth right now, in the challenge's own unit. */
function challengeValue() {
  const c = challenge;
  if (!c) return 0;
  // the six mini-games keep their own score in the rule book
  if (c.rules && c.def.mode) return c.rules.value();
  switch (c.def.kind) {
    case 'knock':
      return countKnocked(c.props);
    case 'bump':
      return c.bumps;
    case 'score':
      return c.score + game.scoreLaunch;
    case 'splash':
      return c.splash;
    case 'ring':
      return c.ringDist;
    default:
      return 0;
  }
}

/** The one throw label the banner, live card and notices all share. */
function challengeThrowText(def, taken = 1) {
  const total = Math.max(1, def.launches || 1);
  const one = launchWord(def.mode, false);
  if (total <= 1) return `ONE ${one}`;
  const n = Math.max(1, Math.min(total, Math.round(taken) || 1));
  return `${one} ${n} OF ${total}`;
}

/** Put the challenge value in the main score slot and refresh the card in one go. */
function syncChallengeHud() {
  const c = challenge;
  if (!c || c.done) return;
  const raw = challengeValue();
  const value = raw === null || raw === undefined ? null : Number(raw) || 0;
  const best = c.store && typeof c.store.best === 'function' ? c.store.best(c.def.id) : null;
  hud.setScore(value, Math.max(value === null ? 0 : value, Number(best) || 0));
  hud.setChallenge(challengeHudData());
}

/**
 * What a mode's world hooks are allowed to touch. Keeping this in one object is
 * what lets a mode live in its own file: it gets the run, the HUD and a couple
 * of readers, and nothing else from the game.
 */
function challengeHelpers() {
  return {
    countKnocked: () => countKnocked(challenge.props),
    knockedOut,
    resetPins: resetChallengePins,
    floater(text, x, y, z, tone = 'combo') {
      const screen = toScreen(x, y, z);
      hud.floater(text, screen.x, screen.y, tone);
    },
    refresh() {
      syncChallengeHud();
    },
    pelvis: () => ragdoll.pelvisPos(),
    launchOrigin: () => CONFIG.launch.origin,
  };
}

/** The challenge strip: what to do, how far along, and how long is left. */
function challengeHudData() {
  const c = challenge;
  if (!c) return null;
  const def = c.def;

  const aiming = game.state !== 'live';
  const throwText = challengeThrowText(def, aiming ? c.throwNo + 1 : Math.max(1, c.throwNo));
  const clockNote = c.started ? 'CLOCK RUNS IN FLIGHT' : 'CLOCK STARTS ON YOUR FIRST LAUNCH';
  const ptsNote = def.unit === 'PTS' ? 'PTS = POINTS · MEDALS BY SCORE' : '';
  if (c.rules && def.mode) {
    return {
      cup: c.cup.name,
      name: def.name,
      goal: goalText(def),
      rule: def.brief || '',
      progress: c.rules.progress(),
      extra: c.rules.extra(),
      time: c.time,
      max: c.max,
      throws: throwText,
      clockNote,
      ptsNote,
      fill: c.rules.fill(),
      aiming,
    };
  }

  const value = challengeValue();
  const goal = def.medals.bronze;
  let progress = '';
  let fill = 0;
  if (def.kind === 'ring') {
    progress = value === null ? 'NO SPLASH YET' : `${formatValue(def, value)} M FROM THE RING`;
    fill = value === null ? 0 : Math.max(0, Math.min(1, 1 - value / (goal * 2)));
  } else if (def.kind === 'splash') {
    progress = `${formatValue(def, value)} M/S`;
    fill = Math.max(0, Math.min(1, value / goal));
  } else {
    progress = `${formatValue(def, value)} / ${goal} ${def.unit}`;
    fill = Math.max(0, Math.min(1, (Number(value) || 0) / goal));
  }
  return {
    cup: c.cup.name,
    name: def.name,
    goal: goalText(def),
    progress,
    extra: '',
    time: c.time,
    max: c.max,
    throws: throwText,
    clockNote,
    ptsNote,
    rule: def.brief || '',
    fill,
    aiming,
  };
}

/** Going into the water is what the splash and ring challenges measure. */
function challengeWaterEntry(at, fall) {
  const c = challenge;
  if (!c || c.done) return;
  // a hard entry is a bounce for any mode that calls one
  const splashHook = c.rules && c.rules.world && c.rules.world.waterEntry;
  if (splashHook) splashHook({ c, def: c.def, rules: c.rules, helpers: challengeHelpers(), at, fall });
  if (c.def.kind === 'splash') c.splash = Math.max(c.splash, Math.abs(fall || 0));
  if (c.def.kind === 'ring' && c.ring) {
    const d = Math.hypot(at.x - c.ring.x, at.z - c.ring.z);
    const first = c.ringDist === null;
    c.ringDist = first ? d : Math.min(c.ringDist, d);
    if (c.ringMesh && first) c.ringMesh.visible = true;
    const screen = toScreen(at.x, at.y + 0.9, at.z);
    hud.floater(`SPLASH · ${d.toFixed(1)} M FROM RING`, screen.x, screen.y, 'combo');
  }
  syncChallengeHud();
}

/** A bumper contact, counted once per bumper per half second. */
function challengeBump(prop) {
  const c = challenge;
  if (!c || c.done) return;

  const bumpHook = c.rules && c.rules.world && c.rules.world.bump;
  if (bumpHook) {
    bumpHook({ c, def: c.def, rules: c.rules, helpers: challengeHelpers(), prop, t: simTime });
    return;
  }

  if (c.def.kind !== 'bump') return;
  if (!prop || prop.challengeTag !== 'bumper') return;
  if (simTime - (prop.lastBump || -99) < 0.4) return;
  prop.lastBump = simTime;
  c.bumps += 1;
  const at = prop.body.translation();
  const screen = toScreen(at.x, at.y + 1.3, at.z);
  hud.floater(`BUMP ${c.bumps}!`, screen.x, screen.y, 'combo');
  syncChallengeHud();
}

/** Something went off: a detonation is worth more at the head of a chain. */
function challengeExploded(chain = 1, at = null) {
  const c = challenge;
  if (!c || c.done || !c.rules) return;
  const note = c.rules.event('detonate', { chain });
  if (note) {
    const where = at || ragdoll.pelvisPos();
    const screen = toScreen(where.x, where.y + 1.6, where.z);
    hud.floater(note.text, screen.x, screen.y, 'combo');
    // a real chain gets the big stamp as well as the floater, so the climb is felt
    if (chain >= 2) hud.flash(`CHAIN ×${chain}!`, screen.x, Math.max(80, screen.y - 54), '#ffb02e');
  }
  syncChallengeHud();
}

/** Scenery came apart. The arena's own props are the objective, not wreckage. */
function challengeDestroyed(prop) {
  const c = challenge;
  if (!c || c.done || !c.rules) return;
  if (!prop || c.props.includes(prop)) return;
  // only the wrecking games pay for scenery: a lane or a hunt is judged on its
  // own props, so a bench that breaks on the way past must not buy a medal
  if (!SCENERY_MODES.has(c.def.mode)) return;
  // a prop a blast already counted is not counted again when it breaks
  if (prop.blastScored) return;
  c.rules.event('destroy');
}

/** A bystander took the hit in a hunt: worth the most of any target. */
function challengeNpcHit() {
  const c = challenge;
  if (!c || c.done || !c.rules) return;
  const hook = c.rules.world && c.rules.world.npc;
  if (!hook) return;
  hook({ c, def: c.def, rules: c.rules, helpers: challengeHelpers() });
}

/** A heavy landing or a big rebound: the stunt run pays per bounce. */
function challengeBounce(closing = 0) {
  const c = challenge;
  if (!c || c.done || !c.rules) return;
  const hook = c.rules.world && c.rules.world.bounce;
  if (hook) {
    hook({ c, def: c.def, rules: c.rules, helpers: challengeHelpers(), closing, t: simTime });
    return;
  }
  // a mode that wants bounces declares the hook; the old bump/score games keep
  // their own heavy-landing rule and a mode without one never pays for a landing
  if (c.def.mode) return;
  if (closing < 6) return;
  if (simTime - c.lastBounce < 0.45) return;
  c.lastBounce = simTime;
  const note = c.rules.event('bounce');
  if (!note) return;
  const at = ragdoll.pelvisPos();
  const screen = toScreen(at.x, at.y + 1.2, at.z);
  hud.floater(note.text, screen.x, screen.y, 'combo');
  syncChallengeHud();
}

/** Pins go back to their spots at the start of each bowling frame. */
function resetChallengePins() {
  const c = challenge;
  if (!c) return;
  for (const prop of c.props) {
    if (prop.challengeTag !== 'pin') continue;
    prop.body.setTranslation(prop.home.pos, true);
    prop.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    prop.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    prop.pinCredited = false;
  }
  c.pinsDown = 0;
}

/**
 * Per-frame work for a rule-driven run: count the pins still up, score panels as
 * they go over, and check the gates, buoys and pads the body passes through.
 */
function updateChallengeProps() {
  const c = challenge;
  if (!c || c.done || !c.rules) return;
  const p = ragdoll.pelvisPos();
  const helpers = challengeHelpers();

  // the mode owns anything it has to look at every frame: pins standing, panels
  // going over, the distance flown
  if (c.rules.world && c.rules.world.frame) {
    c.rules.world.frame({ c, def: c.def, rules: c.rules, helpers, p, t: simTime });
  }

  // and the arena owns the markers any mode can use
  checkMarkers(c, p, c.rules, helpers);
  checkZone(c, p, c.rules, helpers);
  bobBuoys(c, simTime);
  updateRingGuides(c, simTime);
}

/** The throw is over: either back to the sling, or the clock has run out. */
function endChallengeLaunch(reason) {
  const c = challenge;
  if (!c || c.done) return;
  // one last sweep before the throw is closed: a panel that topples as the body
  // settles, or a buoy the body drifts into, is part of the throw it happened in
  updateChallengeProps();
  game.state = 'over';
  audio.stopFlight();
  game.scoreTotal += game.scoreLaunch;
  c.score += game.scoreLaunch;
  game.scoreLaunch = 0;
  hud.setTimer(null);

  // a ring painted on dry land (the teacup) is scored where the body stops,
  // since there is no water entry to measure it by
  if (c.def.kind === 'ring' && c.ring && c.def.layout && c.def.layout.cup) {
    const p = ragdoll.pelvisPos();
    const d = Math.hypot(p.x - c.ring.x, p.z - c.ring.z);
    const first = c.ringDist === null;
    c.ringDist = first ? d : Math.min(c.ringDist, d);
    if (c.ringMesh && first) c.ringMesh.visible = true;
    const screen = toScreen(p.x, p.y + 1.1, p.z);
    hud.floater(`LANDED · ${d.toFixed(1)} M FROM RING`, screen.x, screen.y, 'combo');
    syncChallengeHud();
  }

  let end = null;
  if (c.rules) {
    const world = c.rules.world;
    // only a mode that racks pins asks for them, so the sweep is not run for
    // the games that do not care
    const pinsNow = world && world.countsPins ? countKnocked(c.props) : 0;
    end = c.rules.throwEnd({
      pins: Math.max(0, pinsNow - c.pinsDown),
      remaining: Math.max(0, 10 - pinsNow),
      timeLeft: c.time,
    });
    c.launchesLeft = Math.max(0, c.launchesLeft - 1);
    if (world && world.afterThrow) {
      world.afterThrow({ c, def: c.def, rules: c.rules, helpers: challengeHelpers(), end, pins: pinsNow });
    }
    if (end.text) hud.notice({ text: end.text, tone: 'combo' });
  } else {
    c.launchesLeft = Math.max(0, c.launchesLeft - 1);
  }

  syncChallengeHud();

  if ((end && end.runOver) || c.time <= 0 || c.launchesLeft <= 0) {
    const why = c.time <= 0 ? 'time' : c.launchesLeft <= 0 ? 'throws' : 'settled';
    finishChallenge(why);
    return;
  }
  // straight back to the sling with the wreckage where it fell: the challenge
  // is judged on what is broken at the end, not on a tidy street
  hud.notice({ text: `NEXT ${challengeThrowText(c.def, c.throwNo + 1)}`, tone: 'combo' });
  resetTurn(false, false, true);
}

/** Record the run, pay what it earned, and put the medal card on screen. */
function finishChallenge(reason) {
  const c = challenge;
  if (!c || c.done) return;
  c.done = true;
  game.state = 'over';
  hud.setTimer(null);
  hud.setHint('');
  hud.setChallenge(null);
  const value = challengeValue();
  // the store pays the medal ladder, missions, rotation slots and achievements
  const res = c.store.run(c.def, value);
  c.result = { ...res, value, reason };
  if (res.medal) audio.unlock();
  else audio.results('lose');
  if (res.rewards.length) audio.reward('bucks');
  const next = nextChallenge(c.def);
  screens.showChallengeResult({
    def: c.def,
    cup: c.cup,
    value,
    reason,
    best: res.best,
    medal: res.medal,
    previous: res.previous,
    improved: res.improved,
    bestImproved: res.bestImproved,
    rewards: res.rewards,
    unlocks: res.unlocks || [],
    lines: c.rules ? c.rules.lines() : [],
    cupCleared: res.cupCleared,
    next,
    nextUnlocked: next ? c.store.unlocked(next.cup) : false,
    medalCount: c.store.totalMedals(),
    totalMedals: c.store.totalMedals(),
    allMedals: CHALLENGES.length * MEDALS.length,
  });
  renderDirty = true;
}

/** Leave the challenge and go back to its hub, not to the title screen. */
function quitToChallengeHub() {
  if (!CHALLENGE) return;
  levelIntro.hide();
  paused = false;
  app.playing = false;
  audio.stopFlight();
  game.state = 'menu';
  navigateToMenu('challenges');
}

/** Open a challenge from the hub: it is a page, like a level is. */
function launchChallenge(id) {
  const def = challengeById(id);
  if (!def) return;
  // a locked cup cannot be entered, even through an old link or a missed tap
  if (!createChallengeStore().unlocked(def.cup)) return;
  // picking a game from the hub is a fresh play session, even on the same map
  levelIntro.beginFreshSession({ level: def.level, challenge: def.id });
  navigateToPlay({ level: def.level, challenge: def.id });
}

/** The retry button restarts the whole run, not just the last throw. */
function restartChallenge() {
  navigateToPlay(currentDestination());
}

/* ---------------------------------------------------------------- turn flow */

/**
 * RETRY: the flyer goes back to the sling and the level keeps everything else.
 * Broken props stay broken, moved props stay where they lie, people stay on the
 * deck and rides (coasters, train, wheel, teacups) keep running from their own
 * clock. A half-finished replay clip is dropped. Only RESTART LEVEL calls
 * resetTurn with soft=false and puts the whole map back.
 */
function retryTurn(keepTurn = false) {
  if (replayRecorder) replayRecorder.abort();
  resetTurn(false, keepTurn, true);
}

function resetTurn(first, keepTurn = false, soft = false) {
  game.launchWaveAt = null;
  game.cardDropAt = null;
  game.simoneCount = null;
  game.crashCue = null;
  if (heroSkinned) resetCrashOverlays(heroSkinned);
  clearRideOwnership();
  // A restart cancels any pending handoff and drops every held offset from the
  // previous turn before the rest pose is placed on the reset carriage.
  pendingRelease = null;
  // Phase 8: a restart from mid-flight aborts the unfinished recording. Without
  // this the old clip kept sampling and held its subject buffers until the next
  // launch, up to 45 s later.
  if (!soft && replayRecorder) replayRecorder.abort();
  lastReplaySim = simTime;
  // a retry during the manor's dark beat must not leave the flyer hidden or
  // launch them out of the chimney on the next frame
  cancelHaunt();
  cancelCastleChute();
  lastEruption = -99;
  specialCam.kind = null;
  specialCam.until = 0;
  // the rig is at rest and the flyer is still standing in front of the harness
  loadIn = 0;
  launcherLoad = 0;
  launcherVel = 0;
  launcherKick = 0;
  launchHold = 0;
  slingOut = 0;
  slingAway = false;
  slingPull = 0;
  aim.power = 0;
  aim.yaw = 0;
  aim.pitch = defaultPitch();
  aim.id = null;
  aim.moved = 0;
  if (launcher) {
    launcher.clearHeld();
    launcher.setLoad(0, 0);
    launcher.root.updateMatrixWorld(true);
  }
  ragdoll.holdPose(loadingPose(0, 0, heroMoves()), launcher ? pouchOrigin() : CONFIG.launch.origin, 0);
  // soft = keep the wreckage: only the flyer comes back to the slingshot
  if (!soft && subway) subway.reset();
  if (!soft) {
    crowdAlarm.until = 0;
    crowdAlarm.radius = 0;
    crowdFocus.until = 0;
    crowdFocus.radius = 0;
    level.reset();
    if (urbanCart) urbanCart.reset();
    if (krakenExit) krakenExit.reset();
    if (lastSeat) lastSeat.reset();
    // the fountain is rebuilt too: the centrepiece stands again and the pool is full
    if (fountain) {
      fountain.top.visible = true;
      if (fountain.water && fountain.water.material) fountain.water.material.opacity = 0.86;
    }
    fountainBlown = false;
    resetWorldExtras();
    resetNpcRigs();
    resetBikeRigs();
    if (animals) animals.reset();
    if (birds) birds.reset();
    if (fairies) fairies.reset();
    if (dragon) dragon.reset();
    if (emberDragon) emberDragon.reset();
    for (const prop of level.props) prop.bedUsed = false;
    for (const c of chimneys) {
      c.used = false;
      if (c.colliderRefs) for (const col of c.colliderRefs) col.setEnabled(true);
    }
  }

  // a daily whose window is gone has nothing to aim at: the sling stays stowed
  // and the card shows when the next free launch is due
  const dailyState = IS_DAILY ? dailyLaunch.state() : null;
  // a paid second go opens the lane even though the free window is spent
  const dailyClosed = IS_DAILY && !(dailyState.ready || dailyState.paidReady);
  game.state = dailyClosed ? 'over' : 'aim';
  if (dailyClosed) {
    setTimeout(() => showWaitingCard({ onClose: leaveDaily }), 500);
  } else if (IS_DAILY) {
    // The lane opens straight into the aim: the daily card on the menu screen
    // carries the four steps, so gameplay stays on the sling and the wheel.
  }
  // the flyer is in the pouch: the rig takes the weight and the latch catches
  if (!dailyClosed) audio.slingLoad();
  game.ouch = CONFIG.ouch.max;
  // a new launch starts the bounce all over again: first lunge strongest
  game.ouchUses = 0;
  game.lastWaterOuch = -99;
  game.countdown = null;
  game.grace = null;
  game.idleTime = 0;
  game.idleOut = false;
  game.restTimer = 0;
  // every throw starts clean: retry, restart level and launch again all reset
  // the score, so a previous launch can never carry points into this one
  game.scoreLaunch = 0;
  game.scoreTotal = 0;
  game.scoreTier = 0;
  game.pendingEnd = 0;
  game.endReason = null;
  game.impactDone = false;
  game.launchStart = simTime;
  game.runBanked = false;
  game.settleTimer = 0;
  game.runEarnedBase = wallet.earned();
  game.hitIds.clear();
  game.vehicleIds.clear();
  game.flight = { yMax: 0, vMax: 0, air: 0, turns: 0, last: simTime };
  game.notes = {};
  game.seq = [];
  game.shotPower = 0;
  audio.stopFlight();
  audio.setSlideWater(false);
  audio.setUnderwater(false);
  if (underwaterTint) {
    underwaterOn = 0;
    underwaterTint.style.opacity = '0';
  }
  lastComboTone = 1;
  forceSync = true;
  renderer.shadowMap.needsUpdate = true;
  movers = null;
  clearBlasts();
  if (heliBlastTimer) window.clearTimeout(heliBlastTimer);
  heliBlastTimer = 0;
  hitStop = 0;
  punchTime = 0;
  fovKick = 0;
  launchBlend = 0;
  game.chainTypes.clear();
  game.combosDone.clear();
  game.lastChainHit = -99;
  game.landingPaid = 0;
  game.exitLineSpoken = false;
  game.dragId = null;
  game.dragCount = 0;
  lastPoolSplash = -99;
  lastHotelChute = -99;
  hotelExpress.phase = 'idle';
  hotelExpress.t = 0;
  hotelExpress.cool = 0;
  hotelExpress.puffed = false;
  clearBlastChains();
  for (const p of level.props) p.chainQueued = false;

  poseAngle = 0;
  spinValue = 0;
  game.scoringIdle = null;
  game.stillAnchor = null;
  game.stillFor = 0;
  cancelLookHold();
  orbit.id = null;
  orbit.yaw = 0;
  orbit.pitch = 0;
  aim.power = 0;
  aim.yaw = 0;
  aim.pitch = defaultPitch();
  aim.id = null;
  spinId = null;
  swipe = null;
  steer.id = null;
  airSteer.id = null;
  airSteer.x = airSteer.x0;
  airSteer.y = airSteer.y0;
  airSteer.keys.clear();
  if (airStick) airStick.hide();

  if (!soft) restorePropVisibility();
  for (const mesh of ragMeshes.values()) mesh.visible = true;
  if (heroSkinned && heroSkinned.root) heroSkinned.root.visible = true;

  game.turn = first ? 1 : keepTurn ? game.turn : game.turn + 1;

  cam.yaw = 0;
  snapCamera();
  camera.fov = baseFov;
  camera.updateProjectionMatrix();

  hud.hideEnd();
  hud.hideResults();
  injuries.reset();
  if (bodyDamage) bodyDamage.reset();
  if (floorLife) floorLife.reset();
  breakers.resetBudget();
  glassThisLaunch = 0;
  treesThisLaunch = 0;
  resetSettle(level.props);
  // every retry wakes the parked fleet: a car that went to sleep before the
  // reset (or after a soft retry) must still be dynamic and hittable next launch
  vehicles.wakeAll();
  hud.setScore(game.scoreTotal, Math.max(levelBest, game.scoreTotal));
  hud.setCombo(null);
  scorer.reset(CONFIG.launch.origin);
  impactLog.reset({ time: simTime, at: CONFIG.launch.origin });
  captureToppleBaseline();
  hud.setOuch(game.ouch);
  hud.setTimerLabel('turn');
  hud.setTimer(null);
  hud.setHint(tip('fling', aimHint()));
  hideAimVisuals();
}

/* ------------------------------------------------------------ replay studio */

/* Phase 12: is the line from `from` to `to` clear of walls, supports and props?
 * The replay uses it to try a readable three-quarter view and to fall back to
 * the captured view when every angle is blocked. Measured world state only. */
const replayRay = new THREE.Raycaster();
const replayRayFrom = new THREE.Vector3();
const replayRayDir = new THREE.Vector3();
const replayFlyerRoots = new Set();

function replayShown(obj) {
  for (let o = obj; o; o = o.parent) if (o.visible === false) return false;
  return true;
}

function replayIsFlyer(obj) {
  for (let o = obj; o; o = o.parent) if (replayFlyerRoots.has(o)) return true;
  return false;
}

function replayViewClear(from, to) {
  if (!scene || !from || !to) return true;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 0.3)) return true;
  replayFlyerRoots.clear();
  if (ragMeshes) for (const m of ragMeshes.values()) if (m) replayFlyerRoots.add(m);
  if (heroSkinned && heroSkinned.root) replayFlyerRoots.add(heroSkinned.root);
  replayRayFrom.set(from.x, from.y, from.z);
  replayRayDir.set(dx / len, dy / len, dz / len);
  replayRay.set(replayRayFrom, replayRayDir);
  replayRay.near = 0.05;
  replayRay.far = len - 0.4;
  let hits = [];
  try { hits = replayRay.intersectObjects(scene.children, true); } catch (e) { return true; }
  for (const hit of hits) {
    const o = hit && hit.object;
    if (!o || !replayShown(o)) continue;
    if (replayIsFlyer(o)) continue;
    return false;
  }
  return true;
}

function initReplay() {
  replayRecorder = createReplayRecorder();
  replayStudio = createReplayStudio({
    camera,
    canvas,
    limits: { runs: REPLAY_RUNS, bytes: REPLAY_LIBRARY_BYTES },
    // what the player taps in the replay: the camera goes there, the run does not
    onPick: (nx, ny) => pickReplayPoint(nx, ny),
    onSeek: () => applyReplaySeek(),
    viewClear: (from, to) => replayViewClear(from, to),
    onExit: () => {
      // the results card is still where it was; the chase camera eases back to
      // its own framing on the next frame, so nothing snaps
      renderDirty = true;
      // Phase 07: replay overlays are visual only; drop them with the studio
      if (heroSkinned) resetCrashOverlays(heroSkinned);
      // a replay opened from the pause card hands the still-paused run back to
      // the card it came from, with the game exactly where it was left
      if (replayFromPause) {
        replayFromPause = false;
        if (screens) screens.showPause();
      }
    },
  });
  gfxMarkLoop('replay-studio', () => !!(replayStudio && replayStudio.active), { canvas: 'scene' });
  document.getElementById('results-replay')?.addEventListener('click', () => openReplay());

  // The run's visuals are recorded by wrapping the two modules that draw them:
  // the same call with the same arguments is what a replay plays back, so a
  // replayed impact is the impact that happened rather than a new one invented
  // from physics that is no longer running.
  wrapForReplay(hud, 'floater', 'floater', (text, x, y, kind) => ({
    text: String(text).slice(0, 64),
    x: +(x / Math.max(1, window.innerWidth)).toFixed(4),
    y: +(y / Math.max(1, window.innerHeight)).toFixed(4),
    kind: kind || 'score',
  }));
  wrapForReplay(hud, 'notice', 'notice', (notice, tone) => {
    const text = typeof notice === 'string' ? notice : notice && notice.text;
    if (!text) return null;
    const kind = typeof notice === 'string' ? tone : notice.tone;
    return { text: String(text).slice(0, 64), tone: kind || 'impact' };
  });
  if (effects) {
    wrapForReplay(effects, 'impact', 'fx', (p, opts = {}) => ({
      fn: 'impact',
      x: p.x,
      y: p.y,
      z: p.z,
      rank: opts.rank,
      strength: opts.strength,
      color: opts.color,
      ground: !!opts.ground,
    }));
    wrapForReplay(effects, 'shatter', 'fx', (p, opts = {}) => ({
      fn: 'shatter',
      x: p.x,
      y: p.y,
      z: p.z,
      strength: opts.strength,
      color: opts.color,
      glass: !!opts.glass,
      count: opts.count,
    }));
  }
}

const replayPick = new THREE.Raycaster();
const replayPickAt = new THREE.Vector2();

/** What the finger landed on, for the replay's tap-to-move. Null is the sky. */
function pickReplayPoint(nx, ny) {
  if (!scene || !camera) return null;
  replayPickAt.set(nx * 2 - 1, -(ny * 2 - 1));
  replayPick.setFromCamera(replayPickAt, camera);
  replayPick.far = 260;
  const hits = replayPick.intersectObjects(scene.children, true);
  for (const hit of hits) {
    if (!hit.object.visible) continue;
    return {
      x: hit.point.x,
      y: Math.max(0.35, hit.point.y),
      z: hit.point.z,
    };
  }
  return null;
}

/** Record a discrete happen. Silent unless a launch is being captured. */
function recordEvent(type, data) {
  if (!replayRecorder || !replayRecorder.clip) return;
  replayRecorder.event(type, data || {});
}

/** The damage a hit did, on the short 1-99 scale the floaters show. */
function impactDamage(strength) {
  return Math.max(1, Math.min(99, Math.round((Number(strength) || 0) * 30)));
}

/**
 * Write one impact into the shared log, and hand the same event to the replay
 * recorder. Everything that counts or shows an impact goes through here: the
 * results card, the challenge counters and Replay Studio read the same entries,
 * so a run cannot look like wreckage in one place and a clean sheet in another.
 */
function noteImpact(ev) {
  const event = impactLog.note({ time: simTime, ...ev });
  if (!event) return null;
  recordEvent('hit', {
    kind: event.kind,
    type: event.type || event.surface || event.kind,
    speed: event.speed,
    dmg: event.damage,
    points: event.points,
    x: +event.x.toFixed(2),
    y: +event.y.toFixed(2),
    z: +event.z.toFixed(2),
  });
  return event;
}

/**
 * The body meeting the ground, a roof or a wall. Every hard landing is an impact
 * of its own: it hurts the part that landed, it can break a bone, it shows a
 * damage number, and the results card counts it. Throttled per part, so a body
 * sliding down the road does not log the same scrape sixty times a second.
 */
function noteLanding(part, closing, surface = 'ground') {
  if (game.state !== 'live' || !part) return null;
  if (!(closing >= CONFIG.impact.landingSpeed)) return null;
  if (simTime - (part.lastLanding ?? -99) < CONFIG.impact.landingCooldown) return null;
  const strength = impactStrength({
    speed: closing,
    part: part.name,
    reference: CONFIG.impact.referenceSpeed,
  });
  const tier = impactTier(strength);
  const rank = tierRank(tier);
  if (rank <= 0) return null;
  part.lastLanding = simTime;

  const at = part.body.translation();
  // damage and a fracture scaled by the speed and by the part that landed
  const bone = injuries.hit(part.name, tier);
  if (bodyDamage) bodyDamage.hit(part.name, rank);
  if (ragdoll.land) ragdoll.land(part.name, strength, surface);
  // A landing keeps a combo alive and extends it, so the results card's BEST
  // COMBO counts every impact and not only the ones that hit a prop. Its points
  // are capped: only the first few landings of a run pay, and each one after
  // that pays a share of the one before, so a body bouncing on the same deck
  // cannot be milked for score.
  const paidSoFar = game.landingPaid || 0;
  const cap = SCORE.landingPaid ?? CONFIG.impact.landingPaid ?? 3;
  const falloff = Math.pow(SCORE.landingFalloff ?? CONFIG.impact.landingFalloff ?? 0.45, paidSoFar);
  const landingPoints = paidSoFar < cap
    ? Math.round(strength * (SCORE.landingScore ?? CONFIG.impact.landingScore ?? 120) * falloff)
    : 0;
  if (landingPoints > 0) game.landingPaid = paidSoFar + 1;
  const combo = scorer.beat({ time: simTime, points: landingPoints, strength });
  if (combo.points > 0) addPoints(combo.points);
  const event = noteImpact({
    kind: 'landing',
    name: surface === 'water' ? 'WATER' : surface === 'roof' ? 'ROOF' : 'GROUND',
    surface,
    part: part.name,
    speed: closing,
    strength,
    tier,
    rank,
    damage: impactDamage(strength),
    fracture: bone,
    points: combo.points,
    multiplier: combo.multiplier,
    combo: combo.comboCount,
    at,
  });
  if (!event) return null;

  audio.thump(rank, part.name, surface === 'water' ? 'water' : 'road');
  // Phase 07: the material hit sound above always lands first.  The shared
  // crash presentation then decides: a slow contact (rank 1) gets only a small
  // flinch; a hard non-water hit schedules one voiced/visual comeback in a
  // quiet gap 0.30-0.70 s later; water cancels a pending one.  One voiced gag
  // per run, mute keeps the visual reaction, and the chosen variant and time
  // are recorded for replay.
  if (game.crashCue) {
    const crash = noteCrashHit(game.crashCue, {
      at: simTime,
      rank,
      surface: surface === 'water' ? 'water' : surface === 'roof' ? 'roof' : 'ground',
      roll: Math.random,
    });
    if (crash && crash.flinch && game.crashCue.flinchAt === simTime) recordEvent('crashFlinch', { at: +simTime.toFixed(2) });
  }
  if (bone) audio.crack(rank);
  const screen = toScreen(at.x, at.y + 0.5, at.z);
  hud.floater(`-${event.damage}`, screen.x, screen.y - 18, 'dmg');
  if (bone) hud.floater('BONE CRACK', screen.x, screen.y - 44, 'combo');
  if (rank >= 2) hud.pulse(rank);
  if (rank >= 2 && dust) {
    dust.puff(
      { x: at.x, y: at.y, z: at.z },
      { color: 0x8f8a80, count: CONFIG.impact.dust[rank], size: 0.5 + rank * 0.12, speed: 2.2, life: 0.5 }
    );
  }
  noticeCrowd(at.x, at.z, 'crash', 10 + rank * 3, 2.2, at.y + 0.4);
  return event;
}

/**
 * Landings, measured from the flight itself: a part that was dropping fast and
 * has suddenly stopped dropping has met the ground, a roof or a wall. A body
 * sliding along the road never re-triggers this, because a slide does not fall.
 * The replay reads the same motion, so the studio and the results card agree on
 * what a hard landing is.
 */
function noteLandings(dt) {
  if (game.state !== 'live') return;
  for (const hit of landings.step(ragdoll.parts, dt)) {
    // the prop it hit already logged that impact: one contact, one entry
    if (simTime - (hit.part.lastImpact ?? -99) < 0.12) continue;
    noteLanding(hit.part, hit.speed, 'ground');
  }
}

/** Every part starts its flight with no landing history behind it. */
function resetLandingTrack() {
  landings.reset();
  for (const part of ragdoll.parts) part.lastLanding = -99;
}

/** Wrap a drawing call so that everything it is asked to draw is also recorded. */
function wrapForReplay(target, name, type, pack) {
  if (!target || typeof target[name] !== 'function') return;
  const original = target[name].bind(target);
  target[name] = (...args) => {
    if (replayRecorder && replayRecorder.clip) {
      try {
        const data = pack(...args);
        if (data) replayRecorder.event(type, data);
      } catch (e) {
        /* a recording must never break the run it is recording */
      }
    }
    return original(...args);
  };
}

/**
 * Start watching the run at the release, not at the reset: the thing worth
 * replaying is the launch, and a player who lines one up for a minute should
 * not spend a minute of the clip on it.
 *
 * Only bodies are watched. A prop that never moves never allocates a frame, so
 * the memory a clip costs follows the mayhem it actually contains.
 */
function beginReplayRecording(launch = null) {
  if (!replayRecorder) return;
  replayRecorder.begin({ level: LEVEL_ID, turn: game.turn, launch });
  // the run's scalar channels: the score it has reached, the combo it is holding
  // and the flyer's velocity, all sampled with the transforms
  replayRecorder.probe(() => {
    const combo = scorer.comboState(simTime);
    const v = ragdoll.pelvisLinvel ? ragdoll.pelvisLinvel() : { x: 0, y: 0, z: 0 };
    return {
      score: game.scoreLaunch,
      mult: combo ? combo.multiplier : 0,
      vx: v.x || 0,
      vy: v.y || 0,
      vz: v.z || 0,
    };
  });
  lastReplaySim = simTime;
  replayRiding = null;
  // how it was thrown: the one input the run had, kept with the clip
  if (launch) replayRecorder.event('launch', launch);
  // The visible skinned hero is driven by its skeleton bones, while the legacy
  // models hang their visuals off ragMeshes. Record the same Rapier bodies in
  // both cases, but write replay poses onto whichever target is actually seen.
  const hero = heroSkinned && heroSkinned.bones && heroSkinned.bones.size ? heroSkinned : null;
  const skinnedPending = new Map();
  const skinnedHooks = hero ? {
    applyFor: (name) => (target, pose) => {
      skinnedPending.set(name, {
        x: pose.px, y: pose.py, z: pose.pz,
        qx: pose.qx, qy: pose.qy, qz: pose.qz, qw: pose.qw,
      });
    },
    finish: () => {
      applySkinnedHeroWorldPoses(hero, skinnedPending);
      skinnedPending.clear();
    },
    restore: () => {
      skinnedPending.clear();
      refreshSkinnedHero(hero);
    },
    getVisible: () => hero.root.visible !== false,
    setVisible: (v) => { hero.root.visible = !!v; },
  } : null;
  for (const part of ragdoll.parts) {
    const bone = hero ? hero.bones.get(part.name) : null;
    const mesh = bone || ragMeshes.get(part.name);
    if (!mesh) continue;
    const opts = bone ? {
      apply: skinnedHooks.applyFor(part.name),
      finish: skinnedHooks.finish,
      restore: skinnedHooks.restore,
      getVisible: skinnedHooks.getVisible,
      setVisible: skinnedHooks.setVisible,
    } : {};
    const subject = replayRecorder.watch('part', mesh, () => ({
      t: part.body.translation(),
      r: part.body.rotation(),
    }), opts);
    if (part.name === 'pelvis') replayRecorder.setFocus(subject);
  }
  for (const prop of level.props) {
    const group = propMeshes.get(prop.id);
    if (!group) continue;
    // scenery cannot move, and a hundred static boxes would eat the watch list
    let fixed = false;
    try {
      fixed = prop.body.isFixed();
    } catch (e) {
      fixed = false;
    }
    if (fixed) continue;
    replayRecorder.watch('prop', group, () => ({
      t: prop.body.translation(),
      r: prop.body.rotation(),
    }));
  }
  for (const rig of npcRigs) rig.replayWatched = false;
  for (const rig of bikeRigs) rig.replayWatched = false;
  watchNewRigs();
}

/** Bystanders and cyclists only become interesting when they come apart, and
 *  that happens mid-run: they join the recording the frame they go live. */
function watchNewRigs() {
  if (!replayRecorder || !replayRecorder.clip) return;
  for (const entry of npcRigs) {
    if (!entry.active || entry.replayWatched) continue;
    entry.replayWatched = true;
    for (const [name, mesh] of entry.meshes) {
      const part = entry.map ? entry.map.get(name) : null;
      if (!part || !part.body) continue;
      replayRecorder.watch('npc', mesh, () => ({ t: part.body.translation(), r: part.body.rotation() }));
    }
  }
  for (const entry of bikeRigs) {
    if (!entry.active || entry.replayWatched) continue;
    entry.replayWatched = true;
    const parts = entry.rig && entry.rig.parts ? entry.rig.parts : [];
    for (const part of parts) {
      const mesh = entry.meshes ? entry.meshes.get(part.name) : null;
      if (!mesh) continue;
      replayRecorder.watch('bike', mesh, () => ({ t: part.body.translation(), r: part.body.rotation() }));
    }
  }
}

/** The results screen offers the launch it is describing, and nothing else. */
function refreshReplayButton() {
  const btn = document.getElementById('results-replay');
  const meta = document.getElementById('results-replay-meta');
  const note = document.getElementById('results-replay-note');
  if (!btn) return;
  const ok = !!lastClip;
  btn.hidden = !ok;
  if (meta) {
    meta.textContent = ok
      ? `LAUNCH ${lastClip.meta.turn || game.turn} · ${lastClip.duration.toFixed(1)}S · ${lastClip.live} BODIES · ${lastClip.events.length} EVENTS`
      : '';
  }
  if (note) {
    note.hidden = ok;
    note.textContent = ok
      ? ''
      : replayFailReason === 'empty'
        ? 'NO REPLAY — NOTHING MOVED THIS LAUNCH'
        : 'REPLAY UNAVAILABLE — THIS RUN COULD NOT BE RECORDED';
  }
}

/**
 * REPLAY, from the pause card: the run in progress, watched without touching it.
 *
 * The recorder is still filling the clip this run belongs to, so the studio is
 * handed a cut of it that ends at the last sample instead of the finished clip
 * the results card gets. The sim is paused and the studio owns the frame, so no
 * body moves that physics did not move, and on the way out every borrowed mesh
 * goes back to the pose it was found in: RESUME carries on the same launch.
 */
function openPauseReplay() {
  if (!replayStudio || !replayRecorder) return false;
  const clip = replayRecorder.current();
  if (!clip) {
    // said on the pause card, which is the screen the player is looking at
    if (screens) screens.pauseNotice('NO REPLAY YET — LAUNCH SOMETHING FIRST');
    return false;
  }
  replayFromPause = true;
  replayStudio.open(clip, {
    label: `THIS RUN · ${clip.duration.toFixed(1)}S`,
    runs: replayRuns,
    runIndex: -1,
    onEvent: applyReplayEvent,
    onApply: applyReplayOverlay,
  });
  return true;
}

function openReplay() {
  if (!replayStudio || !lastClip) return;
  // a replay is a record of a finished run, and of the run the summary on
  // screen is describing: nothing else can be opened from here by accident
  if (game.state !== 'over') return;
  if (!hud.resultsVisible()) return;
  audio.ui('tap');
  replayStudio.open(lastClip, {
    turn: lastClip.meta.turn,
    label: `LAUNCH ${lastClip.meta.turn || 1} · ${lastClip.duration.toFixed(1)}S · ${lastClip.events.length} EVENTS`,
    runs: replayRuns,
    runIndex: Math.max(0, replayRuns.indexOf(lastClip)),
    onEvent: applyReplayEvent,
    onApply: applyReplayOverlay,
  });
}

/**
 * Phase 07: rebuild the crash presentation at the replay playhead from the
 * recorded clip events only.  Visual only — no audio, score, currency or
 * simulation is triggered, so a seek to any time shows the same gesture, face
 * and accessory pose that played there, with no duplicate voice or payout.
 */
// Phase 12: a recorded gag line is voiced once at normal replay speed, never on
// a seek or a scrub, and never on top of a line still speaking.
let replayVoiceAt = -Infinity;
let replayVoiceKey = '';

function cancelReplayVoice() {
  if (!audio) return;
  try { if (audio.cancelSpeech) audio.cancelSpeech(); } catch (e) { /* no voice */ }
  try { if (audio.stopPerformanceCue) audio.stopPerformanceCue(); } catch (e) { /* no voice */ }
}

function replayVoice(ev, info = {}) {
  const key = ev && ev.key;
  if (!key || !audio || typeof audio.performanceCue !== 'function') return false;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const gapMs = now - replayVoiceAt;
  if (!replayVoiceAllowed({ speed: info.speed == null ? 1 : info.speed, gapMs, scrubbing: info.scrubbing === true })) return false;
  replayVoiceAt = now;
  replayVoiceKey = key;
  cancelReplayVoice();
  audio.performanceCue(key, 1);
  return true;
}

/** Scrub, step, restart or close from the studio: stop any voice at once. */
function applyReplaySeek() {
  cancelReplayVoice();
  if (hud && hud.clearFloaters) hud.clearFloaters();
}

let lastReplayClip = null;
function applyReplayOverlay(t, clip) {
  if (!replayStudio || !replayStudio.active) return;
  lastReplayClip = clip || null;
  const hero = heroSkinned;
  if (!hero) return;
  const events = clip && clip.events ? clip.events : [];
  const ov = replayCrashOverlay(events, typeof t === 'number' ? t : 0, heroCueId);
  clearCrashFace(hero);
  resetCrashOverlays(hero);
  if (!ov) return;
  if (ov.gesture === 'wave') applyRedCarpetWave(hero, ov.age);
  else if (ov.gesture === 'poms') applySimoneQuietEight(hero, ov.age, ov.port || 'L');
  else if (ov.gesture === 'card-drop') applyHexCardDrop(hero, ov.age);
  else if (ov.gesture) applyCrashGesture(hero, ov.gesture, ov.age, { port: ov.port || 'L' });
  // accessory state: the card stays at her boot from its recorded drop onward
  if (ov.cardAge != null) applyHexCardDrop(hero, ov.cardAge);
  if (ov.face) applyCrashFace(hero, ov.face, ov.faceAge);
}

/**
 * Put one recorded happening back on screen. Everything here is a visual or a
 * label: no score is awarded, no body is moved and no physics runs, because the
 * run already happened and this is its recording.
 */
function applyReplayEvent(ev, info = {}) {
  if (!ev || !ev.type) return;
  if (ev.type === 'reset') {
    cancelReplayVoice();
    if (hud && hud.clearFloaters) hud.clearFloaters();
    if (effects) effects.clear();
    clearBlasts();
    // Phase 07: replay overlays reset with the visuals; never audio or score
    if (heroSkinned) resetCrashOverlays(heroSkinned);
    return;
  }
  if (ev.type === 'crashReaction') {
    // the gesture and face come from the time-based overlay; only the recorded
    // voice line is played here, at normal speed and without overlap
    replayVoice(ev, info);
    return;
  }
  if (ev.type === 'floater') {
    hud.floater(ev.text, (ev.x || 0) * window.innerWidth, (ev.y || 0) * window.innerHeight, ev.kind || 'score');
    return;
  }
  if (ev.type === 'notice') {
    hud.notice({ text: ev.text, tone: ev.tone || 'impact' });
    return;
  }
  if (ev.type === 'fx') {
    if (!effects || typeof effects[ev.fn] !== 'function') return;
    const opts = {};
    for (const key of ['rank', 'strength', 'color', 'ground', 'glass', 'count', 'size']) {
      if (ev[key] !== undefined) opts[key] = ev[key];
    }
    effects[ev.fn]({ x: ev.x || 0, y: ev.y || 0, z: ev.z || 0 }, opts);
    return;
  }
  if (ev.type === 'blast') {
    const palette = {};
    if (ev.fire != null) palette.fire = ev.fire;
    if (ev.core != null) palette.core = ev.core;
    if (ev.ring != null) palette.ring = ev.ring;
    spawnBlast({ x: ev.x || 0, y: ev.y || 0, z: ev.z || 0 }, ev.scale || 1, palette);
    return;
  }
  if (ev.type === 'splash') {
    if (effects) {
      effects.grit({ x: ev.x || 0, y: ev.y || 0, z: ev.z || 0 }, {
        count: Math.round(6 + (ev.size || 1) * 9),
        color: 0xe8f8ff,
        speed: 2.0 + (ev.size || 1) * 1.5,
        up: 2.4 + (ev.size || 1) * 2.0,
        size: 0.09 + (ev.size || 1) * 0.05,
        life: 0.52,
      });
    }
    // the recorded floater event already puts the splash word on screen; do
    // not add a second copy here
  }
}

/** Queue a valid positive-strength release for the next physics tick. */
function fire() {
  // the how-to card is in front of the lane: a drag under it must not launch
  if (document.body.classList.contains('daily-intro-open')) return false;
  if (game.state !== 'aim' || paused || !app.playing || pendingRelease) return false;
  // Zero-distance taps and cancelled gestures never launch. Every real positive
  // travel with positive power, including 1%, queues a shot.
  if (!(aim.moved > 0) || !(aim.power > 0)) return false;
  const dir = aimDirection();
  pendingRelease = {
    power: aim.power,
    yaw: aim.yaw,
    pitch: aim.pitch,
    aimX: aim.pitch - defaultPitch(),
    moved: aim.moved,
    speed: aimSpeed(),
    pointerId: aim.pointerId ?? null,
    spin: spinValue + 1.1 + aim.power * 0.9,
    dir: dir ? { x: dir.x || 0, y: dir.y || 0, z: dir.z || 0 } : { x: 1, y: 0, z: 0 },
  };
  aim.id = null;
  if (trajDebug) trajDebug.startShot(aim.power, aim.yaw, aim.pitch);
  return true;
}

/** Physics-tick handoff: sample the final held pose and launch once. */
function executePendingRelease() {
  if (!pendingRelease) return false;
  const rel = pendingRelease;
  pendingRelease = null;
  if (game.state !== 'aim' || paused || !app.playing || !ragdoll || !launcher) return false;

  // Freeze the last held pose at the exact strength and aim of the shot, then
  // read the real body transforms. No authored recreation: this is the pose
  // the player just saw.
  aim.power = rel.power;
  aim.yaw = rel.yaw;
  aim.pitch = rel.pitch;
  launcherLoad = Math.max(0, rel.power);
  launcherVel = 0;
  loadIn = 1;
  updateAimVisuals(0);
  const heldPose = ragdoll.samplePose();
  const speed = rel.speed;
  const dir = rel.dir;
  const spin = rel.spin;

  // what the sling was at, for the legendary tier's high-risk challenges
  game.shotPower = aim.power;
  audio.pullEnd(true);
  // the release is what spends the day: the 24 hours start at the shot, so
  // lining one up and walking away cannot cost a player their launch
  if (IS_DAILY && dailyRun && !dailyRun.shot) {
    if (dailyRun.paid) {
      // the bought shot spends itself, never the free window behind it
      const spent = dailyLaunch.consumePaid();
      if (spent.ok) {
        dailyRun.window = spent.window;
        dailyRun.claim = spent.claimId;
        dailyRun.stage = spent.stage;
      }
    } else {
      const spent = dailyLaunch.consume();
      if (spent.ok) {
        dailyRun.window = spent.window;
        dailyRun.claim = spent.claimId;
      }
    }
  }

  // Hand the elastic endpoints and every held grip/foot offset back to the rig
  // before the flyer turns dynamic. The bands keep tracking the moving pouch.
  launcher.clearHeld();

  // Record the actual last held frame at t=0, then the first 300 ms of flight
  // follow from the normal 20 Hz samples after the world steps.
  beginReplayRecording({
    power: +aim.power.toFixed(3),
    speed: +speed.toFixed(2),
    spin: +spin.toFixed(2),
    dir: dir ? [+dir.x.toFixed(3), +dir.y.toFixed(3), +dir.z.toFixed(3)] : null,
    hero: heroCue ? heroCue.profile : null,
    level: LEVEL_ID,
  });
  if (replayRecorder && replayRecorder.clip) replayRecorder.sample(1 / 20, simTime);

  // Turn the entire flyer over to the existing dynamic ragdoll exactly once.
  ragdoll.launch(dir, speed, spin);
  releaseSerial += 1;
  const sampled = ragdoll.releaseState();
  lastReleaseInfo = {
    serial: releaseSerial,
    tick: simTime,
    power: rel.power,
    speed,
    spin,
    dir: { ...dir },
    ragdollSerial: sampled ? sampled.serial : null,
    handoffError: poseHandoffError(heldPose),
    handsCleared: launcher.hands.every((h) => !h),
    feetCleared: launcher.feet.every((f) => !f.userData.sole),
    bands: 'pouch',
  };

  resetLandingTrack();
  // grit blown off the deck by the release, so the impulse has a physical tell
  if (effects) {
    for (let i = 0; i < 5; i += 1) {
      effects.trail(
        { x: aimAt.x + 0.4 + Math.random() * 0.7, y: CONFIG.launch.origin.y - 0.9, z: (Math.random() - 0.5) * 1.4 },
        { color: 0xa79b86, size: 0.2 + Math.random() * 0.14 }
      );
    }
  }
  // the launch clock starts at the release, not when the body stops rolling
  game.launchStart = simTime;
  // Phase 9: Marisol's momentary red-carpet wave, interrupted by the first qualifying impact
  game.launchWaveAt = heroCueId === 'marisol-vega' ? simTime : null;
  game.cardDropAt = null;
  // Phase 06: Simone starts her count on release; a solid hit interrupts it, an
  // immediate hit turns it into a short exertion sound, and the first quiet
  // recovery finishes "...eight."  Port, pitch and fake-pitch vary per run.
  game.simoneCount = null;
  if (heroCueId === 'simone-sparks') {
    game.simoneCount = {
      startAt: simTime, eightAt: null, done: false, interrupted: false,
      port: Math.random() < 0.5 ? 'L' : 'R',
      pitch: 0.92 + Math.random() * 0.14,
    };
    audio.performanceCue('count-five-six-seven', 0.95);
  }
  // Phase 07: fresh shared crash-presentation track for the seven women.  The
  // launch anticipation starts at release and blends out on the first hit.
  game.crashCue = isCrashWoman(heroCueId) ? createCrashState(heroCueId, simTime) : null;
  if (game.crashCue) {
    recordEvent('crashAntic', {
      gesture: game.crashCue.anticGesture,
      at: +simTime.toFixed(2),
      duration: +game.crashCue.anticDuration.toFixed(2),
      ...(heroCueId === 'simone-sparks' && game.simoneCount ? { port: game.simoneCount.port } : {}),
    });
  }
  audio.launch(aim.power);
  // the flyer's own voice, the moment the bands let go
  audio.characterScream(heroCue.profile, heroCue.pitch, heroCue.gender);
  // every launch starts with the parked fleet awake, whatever retry came before
  vehicles.wakeAll();
  game.state = 'live';
  // a brand new launch, so the bounce starts again at its strongest
  game.ouchUses = 0;
  if (IS_DAILY && dailyVisuals) {
    dailyVisuals.hideAim();
    if (dailyVisuals.react) dailyVisuals.react('launch');
  }
  // the release should read as a hit of acceleration: a short fov punch and a camera that catches up
  fovKick = 1;
  slingOut = SLING_OUT;
  slingAway = true;
  // Recoil is visual only: an impulse along the carriage rails into the damped
  // return spring. No gameplay body receives a second impulse.
  launcherKick = 0;
  launcherVel = -(0.35 + rel.power * 0.45);
  launchHold = 0.17;
  shake = Math.max(shake, 0.22 + aim.power * 0.4);
  audio.launcherClank(aim.power);
  launchBlend = CONFIG.camera.launchLerpTime;
  game.impactDone = false;
  game.restTimer = 0;
  game.settleTimer = 0;
  game.runBanked = false;
  game.countdown = null;
  if (IS_DAILY && dailyRun) {
    dailyRun.flight = 0;
    dailyRun.rest = 0;
    dailyRun.shot = true;
    // a fresh launch starts with the whole steering budget unspent
    dailyRun.steer = { x: 0, z: 0 };
    // The thumb is steered in the frame the shot was taken in, not in whatever
    // frame the chase camera has swung round to by the time it is touched: the
    // camera rolls and yaws after the release, and a stick that followed it
    // would flip "forward" into "back" halfway through the flight.
    dailyRun.steerYaw = cam.yaw;
  }
  // the challenge clock starts with the first release, not with the page
  if (challenge && !challenge.done) {
    if (!challenge.started) {
      challenge.started = true;
      hud.notice({ text: challenge.def.name, tone: 'combo' });
    }
    // every release counts once, so the card and banner always say the same throw
    challenge.throwNo += 1;
    syncChallengeHud();
  }
  hud.setTimer(null);
  hud.setHint('');
  hideAimVisuals();
  // The score starts at zero: every point has to be earned by the throw.
  hud.notice({ text: 'SEND IT!', tone: 'combo' });
  return true;
}

/** Largest translation difference between the sampled held pose and the
 *  post-handoff ragdoll pose. The handoff must not teleport any body. */
function poseHandoffError(held) {
  if (!held || !ragdoll) return 0;
  let worst = 0;
  for (const p of ragdoll.parts) {
    const s = held[p.name];
    if (!s) continue;
    const t = p.body.translation();
    worst = Math.max(worst, Math.hypot(t.x - s.t.x, t.y - s.t.y, t.z - s.t.z));
  }
  return worst;
}

/** Say what just paid out. Daily challenges get a short toast; a legendary or the
 *  all-three sweep gets the full banner. The HUD shows them one at a time, so a
 *  launch that finishes several still says each one. */
/** The trophy record, opened the first time a launch needs it. */
let challengeLedger = null;
function trophyLedger() {
  if (!challengeLedger) challengeLedger = createChallengeStore();
  return challengeLedger;
}

function announceMissions(completed) {
  if (!completed || !completed.length) return;
  for (const c of completed) {
    if (!(c.amount > 0)) continue;
    audio.challenge(c.kind === 'BONUS' ? 'sweep' : 'done');
    // and the pay itself, counted out under the horn
    audio.reward(c.kind === 'BONUS' ? 'cash' : 'bucks');
    if (c.kind === 'BONUS') {
      hud.award({ kicker: 'ALL 3 CHALLENGES COMPLETED', title: 'DAILY CHALLENGES COMPLETE', amount: c.amount });
    } else if (c.kind === 'LEGEND') {
      hud.award({
        kicker: `${c.label || 'SPECIAL'} CHALLENGE COMPLETE`,
        title: c.name,
        amount: c.amount,
        tier: c.difficulty,
      });
    } else {
      hud.toast(`CHALLENGE COMPLETE · ${c.name} · +${formatBucks(c.amount)} OUCH BUCKS`);
    }
  }
}

/** A challenge event that happens mid-launch, outside the end-of-launch summary. */
function noteMission(metric, amount = 1) {
  // the legendary tier reads a single launch, so the event is counted and put in
  // order here as well as being handed to the store
  game.notes[metric] = (game.notes[metric] || 0) + amount;
  game.seq.push(metric);
  // ONE CREDIT RULE: a challenge run counts only in the Challenge Arena. Events
  // inside it never advance Daily & Legendary Challenges, career Stats or free-play
  // trophies; those read free-play launches only (endTurn below).
  if (challenge) return;
  announceMissions(missions.note(metric, amount));
}

/**
 * Sample the flight for the legendary tier. One position, one velocity and one
 * angular speed a frame, everything accumulated in place: no allocation, and it
 * runs only while a launch is live.
 */
function trackFlight(p) {
  const f = game.flight;
  if (!f) return;
  const h = Math.max(0, Math.min(0.1, simTime - f.last));
  f.last = simTime;
  const v = ragdoll.pelvisLinvel();
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed > f.vMax) f.vMax = speed;
  if (p.y > f.yMax) f.yMax = p.y;
  if (p.y > 1.4) f.air += h;
  // every radian the torso turns, whichever way it turns: a flip, a spin or a roll
  const w = ragdoll.coreSpeeds().angular;
  if (Number.isFinite(w)) f.turns += (w * h) / (Math.PI * 2);
}

/** How many different kinds of thing this launch touched. */
function launchKinds() {
  let n = 0;
  if (game.vehicleIds.size > 0) n += 1;
  if (game.hitIds.size > 0) n += 1;
  for (const m of ['billboard', 'npc', 'helicopter', 'pool', 'slide', 'vent', 'bucket', 'bowl', 'river', 'pad']) {
    if ((game.notes[m] || 0) > 0) n += 1;
  }
  return n;
}

/** How many times the kind of thing being hit changed in one launch. */
function launchSwitches() {
  const seq = game.seq;
  let n = 0;
  for (let i = 1; i < seq.length; i += 1) if (seq[i] !== seq[i - 1]) n += 1;
  return n;
}

/** A bystander knocked down, then the helicopter brought down, in one launch. */
function skySequence() {
  const seq = game.seq;
  const first = seq.indexOf('npc');
  return first >= 0 && seq.lastIndexOf('helicopter') > first;
}

/** Any lunge, hit or score is activity: cancel the countdown and restart the
 *  ten-second inactivity clock. Looking around never calls this. */
function noteActivity() {
  if (game.state !== 'live') return;
  game.idleTime = 0;
  game.idleOut = false;
  game.grace = null;
  game.settleTimer = 0;
}

/** The reason line shared by both end cards. */
function endReasonLabel(reason) {
  return reason === 'time' ? 'TIME UP'
    : reason === 'drown' ? 'SPLASH'
    : reason === 'ouch' ? 'OUT OF OUCH'
    : reason === 'void' ? 'OFF THE MAP'
    : reason === 'settled' ? 'SETTLED'
    : 'NOTHING LEFT TO HIT';
}

function endTurn(reason) {
  if (game.state === 'over') return;
  clearRideOwnership();
  // a challenge throw goes back to the sling, or finishes the run
  if (challenge && !challenge.done) {
    endChallengeLaunch(reason);
    return;
  }
  game.state = 'over';
  game.scoringIdle = null;
  game.dragId = null;
  game.dragCount = 0;
  // Phase 07: a transition makes any pending comeback stale at once
  if (game.crashCue) {
    endCrashAntic(game.crashCue);
    cancelComeback(game.crashCue, 'transition', simTime);
    game.crashCue.reactionAt = null;
    game.crashCue.flinchAt = null;
    game.crashCue.faceAt = null;
  }
  audio.stopFlight();
  // Bank the launch score exactly once. runBanked is cleared for the next run.
  const launchScore = Math.round(game.scoreLaunch || 0);
  if (!game.runBanked) {
    game.runBanked = true;
    game.scoreTotal = launchScore;
  } else if (!game.scoreTotal) {
    game.scoreTotal = launchScore;
  }
  const score = game.scoreTotal;
  game.countdown = null;
  game.grace = null;
  hud.setTimer(null);
  hud.setScore(score, Math.max(levelBest, score));
  hud.setHint('');

  // Challenges, trophies, the career record and the results card all read the
  // same end-of-launch numbers: the points come from the scoring module, and
  // every count of what was hit comes from the impact log, so the four can never
  // disagree about the launch the player just watched.
  const scored = scorer.finish();
  const logged = impactLog.summary();
  const propsHit = Math.max(scored.objectsHit, logged.objects);
  const stats = {
    ...scored,
    impacts: logged.impacts,
    objectsHit: propsHit,
    destroyed: logged.destroyed,
    bestCombo: Math.max(scored.bestCombo, logged.bestCombo),
    bestImpact: Math.max(scored.bestImpact, logged.bestImpact),
    fractures: logged.fractures,
    propsHit,
    damage: logged.damage,
    landings: logged.landings,
  };
  const launchSummary = {
    score,
    distance: stats.distance,
    destroyed: stats.destroyed,
    impacts: stats.impacts,
    propsHit: stats.objectsHit,
    fractures: stats.fractures,
    bestCombo: stats.bestCombo,
    bestImpact: stats.bestImpact,
    vehicles: Math.max(game.vehicleIds.size, logged.vehicles),
    nearMisses: stats.nearMisses,
    bill: injuries.total(),
    // the legendary tier: one launch measured on its own terms
    topSpeed: game.flight.vMax,
    height: game.flight.yMax,
    airTime: game.flight.air,
    spins: game.flight.turns,
    uniqueProps: game.hitIds.size,
    wreckRun: stats.destroyed,
    heliRun: game.notes.helicopter || 0,
    npcRun: Math.max(game.notes.npc || 0, logged.npcs),
    animalRun: game.notes.animal || 0,
    vehRun: Math.max(game.vehicleIds.size, logged.vehicles),
    boardRun: game.notes.billboard || 0,
    poolRun: game.notes.pool || 0,
    slideRun: game.notes.slide || 0,
    ventRun: game.notes.vent || 0,
    bucketRun: game.notes.bucket || 0,
    bowlRun: game.notes.bowl || 0,
    riverRun: game.notes.river || 0,
    padRun: game.notes.pad || 0,
    mix: launchKinds(),
    chainKinds: launchSwitches(),
    seqSky: skySequence() ? 1 : 0,
    power: Math.round((game.shotPower || 0) * 100),
  };
  // Daily, Legendary, Trophies and the career record all use this same run data.
  // Their claim ledger pays each reward once; score itself is never money.
  announceMissions(missions.recordLaunch(launchSummary));
  // the trophy shelf reads a lifetime record, so this launch adds to it before
  // any trophy it completed is settled and paid
  career.record(launchSummary, { level: LEVEL_ID });
  // three cards at most, then one card for the rest: a big first launch can
  // finish half a shelf, and nobody wants to sit through fourteen popups
  const won = trophyLedger().settleAwards().filter((t) => t.amount > 0);
  for (const t of won.slice(0, 3)) {
    hud.award({ kicker: 'TROPHY EARNED', title: t.title, amount: t.amount, tier: 'gold' });
  }
  if (won.length > 3) {
    const rest = won.slice(3);
    hud.award({
      kicker: `${rest.length} MORE TROPHIES`,
      title: 'TROPHY SHELF UPDATED',
      amount: rest.reduce((n, t) => n + t.amount, 0),
      tier: 'gold',
    });
  }
  // Phase 4: the run's own Ouch Bucks, worked out from the same end-of-launch
  // numbers on the results card. The wallet claim keeps a run from ever paying
  // twice; challenges and trophies above stay separate payouts.
  const payout = runPayout({
    score,
    destroyed: stats.destroyed,
    bestCombo: stats.bestCombo,
    level: LEVEL_ID,
  });
  const extras = Math.max(0, wallet.earned() - game.runEarnedBase);
  let runPaid = 0;
  if (payout.total > 0) {
    const claim = `run:${LEVEL_ID}:${game.turn}:${Date.now()}:${Math.round(score)}`;
    const receipt = wallet.grant(claim, payout.total, { kind: 'run', label: 'RUN PAYOUT' });
    runPaid = receipt.paid || 0;
  }
  // Everything this run paid, including mid-run challenge payouts. This is
  // lifetime earnings, not the wallet balance, so spending never lowers it.
  stats.runPayout = payout;
  stats.runPaid = runPaid;
  stats.earnedExtras = extras;
  stats.earned = Math.max(0, wallet.earned() - game.runEarnedBase);

  hud.showEnd({
    turn: game.turn,
    launch: score,
    total: score,
    reason: endReasonLabel(reason),
  });

  // every launch ends on the summary: score, distance, impacts, wreckage, the
  // best combo and the hardest single impact. One tap anywhere puts it away.
  const previousBest = levelBest;
  // a best only climbs: an empty run never overwrites a saved record
  const isBest = score > previousBest && score > 0;
  if (isBest) levelBest = writeBest(LEVEL_ID, score);
  const best = Math.max(previousBest, levelBest, score);
  // the sting under the summary: a record gets the good one, a wasted launch
  // (no wreckage to speak of) gets the shrug
  audio.results(stats.destroyed > 0 || isBest ? 'win' : 'lose');
  hud.showResults({
    turn: game.turn,
    reason: endReasonLabel(reason),
    score,
    best,
    isBest,
    earned: stats.earned,
    injuries,
    stats,
  });
  // draw the share image now, while the X-ray is on screen, so the SHARE tap
  // can open the share sheet straight away
  prepareResultsCard(hud.resultsData());
  // the launch is over: close the clip, keep it with the last few, and offer it
  // back on the summary. The stats are read before finish() because they are
  // what tells a run that recorded nothing from one that recorded nothing worth
  // watching, and the summary says which.
  const recorded = replayRecorder ? replayRecorder.stats() : null;
  lastClip = replayRecorder ? replayRecorder.finish() : null;
  replayFailReason = lastClip
    ? null
    : recorded && recorded.frames >= 3 && recorded.live === 0
      ? 'empty'
      : 'failed';
  if (lastClip) keepReplayRun(lastClip);
  refreshReplayButton();
}

/**
 * Keep the newest clip and let the oldest go. Two ceilings, because either can
 * be the one that matters: a handful of long runs is as much as the heap wants,
 * and three small ones are still worth keeping when there is room.
 */
function keepReplayRun(clip) {
  replayRuns.unshift(clip);
  let total = 0;
  for (const run of replayRuns) total += run.bytes || 0;
  while (replayRuns.length > REPLAY_RUNS || (total > REPLAY_LIBRARY_BYTES && replayRuns.length > 1)) {
    const gone = replayRuns.pop();
    total -= gone.bytes || 0;
  }
}

/** How much the launch has hurt the flyer, 0..1. The broken bones and the marks
 *  on the body are two views of the same thing, so the louder one wins. */
function painLevel() {
  const bones = injuries.count();
  const bill = injuries.total();
  const hurt = Math.min(1, bones / 5) * 0.6 + Math.min(1, bill / 26000) * 0.4;
  const marked = bodyDamage ? bodyDamage.level() : 0;
  return Math.max(hurt, marked * 0.6);
}

/** Where the body sits across the screen, for the pan of its own voice. */
function bodyPan(p) {
  const m = camera.matrixWorld.elements;
  const dx = p.x - camera.position.x;
  const dz = p.z - camera.position.z;
  return clamp((dx * m[0] + dz * m[2]) / 14, -0.75, 0.75);
}

/** The nearest wreck the body can see, or the camera when there is none. A body
 *  on the ground turns its head toward the damage it caused. */
function nearestWreck() {
  if (!level || !ragdoll) return camera.position;
  const p = ragdoll.pelvisPos();
  let best = null;
  let bestD = 18 * 18;
  for (const prop of level.props) {
    if (!prop.broken && !prop.felled && !prop.wrecked) continue;
    const t = prop.body.translation();
    const d = (t.x - p.x) * (t.x - p.x) + (t.z - p.z) * (t.z - p.z);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best || camera.position;
}

function updateTurn(h) {
  if (IS_DAILY) {
    updateDaily(h);
    return;
  }
  if (challenge && !challenge.done) {
    // the clock runs only while the body is in flight: the first release starts
    // it, and the aim before each later throw is thinking time, not a race
    if (challenge.started && game.state === 'live') {
      challenge.time = Math.max(0, challenge.time - h);
      if (challenge.time <= 0) {
        finishChallenge('time');
        return;
      }
    }
    if (game.state === 'live') updateChallengeProps();
    else updateRingGuides(challenge, simTime);
    syncChallengeHud();
  }
  if (game.state === 'live') {
    if (steer.id !== null) applyAirControl(h);

    const speed = ragdoll.coreSpeeds();
    if (speed.linear < CONFIG.turn.restSpeed && speed.angular < CONFIG.turn.restAngular) {
      game.restTimer += h;
    } else {
      game.restTimer = 0;
    }
    // Phase 07: the shared comeback waits for a quiet gap 0.30-0.70 s after a
    // qualifying hit.  It is dropped if water, a transition, a new launch or
    // another major hit makes it stale (those are handled at the source); here
    // water and the quiet-gap check run every live frame.
    if (game.crashCue) {
      const cc = game.crashCue;
      if (cc.pending) {
        if (inWaterBody()) {
          cancelComeback(cc, 'water', simTime);
        } else {
          const quiet = simTime - cc.lastHitAt >= 0.16 && hitStop <= 0;
          const due = comebackDue(cc, simTime, {
            live: game.state === 'live' && game.pendingEnd <= 0,
            water: false,
            quiet,
            hitStop: hitStop > 0,
          });
          if (due) {
            const muted = !!(audio.state && audio.state().muted);
            const fired = fireComeback(cc, simTime, { muted });
            if (fired) {
              // one voice at a time: clear any leftover speech, then the line
              if (fired.voice) {
                if (audio.cancelSpeech) audio.cancelSpeech();
                audio.performanceCue(fired.voice, 1);
              }
              recordEvent('crashReaction', {
                gesture: fired.gesture, variant: fired.variant, key: fired.key, gap: +fired.gap.toFixed(3),
                at: +fired.at.toFixed(2), duration: +fired.duration.toFixed(2), face: fired.face,
              });
            }
          }
        }
      }
    }
    // Phase 06: after a solid hit interrupted Simone's count, she quietly
    // finishes "...eight." once the body has been still for a beat.  Phase 07
    // records that same finish as her shared crash reaction.
    if (heroCueId === 'simone-sparks' && game.simoneCount && game.simoneCount.interrupted && !game.simoneCount.done
        && game.simoneCount.eightAt == null && game.impactDone && game.restTimer > 0.45) {
      game.simoneCount.eightAt = simTime;
      game.simoneCount.done = true;
      const muted = !!(audio.state && audio.state().muted);
      audio.performanceCue('quiet-eight', 0.95);
      if (game.crashCue) {
        const fired = fireRestComeback(game.crashCue, simTime, { muted, port: game.simoneCount.port });
        if (fired) {
          recordEvent('crashReaction', {
            gesture: fired.gesture, variant: fired.variant, key: fired.key,
            at: +fired.at.toFixed(2), duration: +fired.duration.toFixed(2), face: fired.face, port: fired.port,
          });
        }
      }
    }
    // A challenge throw is spent once the body has stopped: the player is
    // waiting to be loaded again, not for the free-play clock to run down. The
    // four-second floor gives the first bounce and any chain its moment.
    if (challenge && challenge.started && game.restTimer > 1.2 && simTime - game.launchStart > 4) {
      endChallengeLaunch('rest');
      return;
    }

    // The inactivity clock: ten seconds without a lunge, hit or score is a
    // player who has stopped playing. With Ouch in hand only time on the ground
    // counts; with no Ouch left the clock runs wherever the body is. After ten
    // seconds the six-second countdown below runs, then the results open.
    // Floating with Ouch in hand is not idling: the water holds the body up, it
    // is the park's play space rather than a surface to stand on.
    const support = ragdoll.supportGap(world);
    // Phase 3: a body at rest/perched, or floating/submerged without a paddle
    // or a kick, is idle. Idle frames pay no distance, drag, topple or near-miss
    // points; the current in the lazy river counts as floating idle.
    {
      const water = inWaterBody();
      const at = ragdoll.pelvisPos();
      const info = water && IS_PARK && typeof level.waterInfo === 'function' ? level.waterInfo() : null;
      const paddling = !!water && steer.id !== null && !!swimHeading();
      const kicked = !!(info && info.kicked);
      const kind = scoreIdleKind({
        speed: speed.linear,
        supportGap: support,
        groundGap: CONFIG.anim.groundGap,
        pelvisY: at.y,
        water: water ? { surface: water.surface } : null,
        waterActive: paddling,
        waterKicked: kicked,
        idleSpeed: SCORE.antiFarm?.idleSpeed ?? 0.85,
        submergedDepth: SCORE.antiFarm?.submergedDepth ?? 0.25,
      });
      // Phase 4: a body wedged in the scenery can shake in place with a speed
      // spike while going nowhere. After a second in the same small patch it
      // reads as stationary, so the trap cannot keep a combo alive or pay hits.
      const a = game.stillAnchor;
      if (!a || Math.hypot(at.x - a.x, at.y - a.y, at.z - a.z) > 0.75) {
        game.stillAnchor = { x: at.x, y: at.y, z: at.z };
        game.stillFor = 0;
      } else {
        game.stillFor += h;
      }
      const stuckInPlace = !water && !kind && game.stillFor >= 1.2;
      game.scoringIdle = kind || (stuckInPlace ? (at.y > 2.2 ? 'perched' : 'stationary') : null);
      // Development only: log a dead stop once per rest when the player has
      // stopped somewhere with nothing meaningful within reach.
      if (stopCoverage) {
        const idleKind = game.scoringIdle;
        if ((idleKind === 'stationary' || idleKind === 'perched') && game.state === 'live') {
          if (!stopRecorded) {
            stopRecorded = true;
            const near = stopCoverage.nearest(LEVEL_ID, level, at.x, at.y, at.z);
            stopCoverage.record({
              level: LEVEL_ID, x: at.x, y: at.y, z: at.z, kind: idleKind,
              nearestDistance: near.distance === null ? Infinity : near.distance,
              nearestType: near.type, nearestId: near.id,
            });
          }
        } else {
          stopRecorded = false;
        }
      }
    }
    const idle = idleTimer(
      {
        ouch: game.ouch,
        supported: support <= CONFIG.ouch.groundGap && !inWaterBody(),
        time: game.idleTime,
        out: game.idleOut,
      },
      h
    );
    game.idleTime = idle.time;
    game.idleOut = idle.out;

    // After ten seconds of inactivity the six-second countdown runs, then the
    // results open. Any lunge, hit or score clears it and restarts the clock
    // (see noteActivity), so a body that is hit during the countdown goes back
    // to normal play. Looking around never touches this clock.
    if (game.idleOut) {
      if (game.grace === null) game.grace = CONFIG.turn.outOfOuchGrace;
      game.grace = Math.max(0, game.grace - h);
      if (game.grace <= 0) {
        endTurn('ouch');
        return;
      }
    } else {
      game.grace = null;
    }

    // Flail only when there is genuinely no support under the pelvis. A hotel
    // roof, a shop roof, a car roof and the pavement all count as the deck, so a
    // landed body settles into its ouch pose instead of windmilling forever. The
    // pose follows the thumb: the daily's steer stick, or a finger held anywhere
    // on the screen while the body is in the air.
    if (support > CONFIG.anim.groundGap) ragdoll.flail(h, simTime, airIntent());

    // Out of Ouch and back on any surface: the body writhes where it landed.
    if (game.ouch <= 0 && support <= CONFIG.anim.groundGap) ragdoll.writhe(h, simTime);

    // A body that is down is still a body. It twitches, tries to push itself up,
    // gives up, turns its head to the wreckage and complains. Every beat is an
    // impulse on the live ragdoll, so the pose and the joints stay Rapier's.
    if (floorLife) {
      const events = floorLife.update(h, {
        ragdoll,
        time: simTime,
        onGround: support <= CONFIG.ouch.groundGap,
        pain: painLevel(),
        lookAt: nearestWreck,
      });
      if (events.length) {
        const pan = bodyPan(ragdoll.pelvisPos());
        for (const e of events) {
          // every one of these sits under the impact sounds: the body on the
          // ground is a person in the scene, not a collision
          if (e.type === 'groan') audio.ache(e.level, { pan });
          else if (e.type === 'push') audio.strain(e.level, { pan });
          else if (e.type === 'collapse') audio.whimper(e.level, { pan });
          else if (e.type === 'roll') audio.scrape(e.level, { pan });
        }
      }
    }

    const p = ragdoll.pelvisPos();
    // phase 11: pay for ground covered, expire the combo, and watch for topples
    // and close passes while the body is still live
    const distancePoints = scorer.trackDistance(p, !game.scoringIdle);
    if (distancePoints > 0) addPoints(distancePoints);
    scorer.tick(simTime);
    trackFlight(p);
    updateTopples(simTime);
    updateNearMisses(simTime, p);
    if (IS_PARK) {
      // the pools are the point of the level: going in is a splash, not a
      // drowning, and the geysers throw you back out. The harder the drop, the
      // bigger the ring and the louder the bang.
      const pool = level.enterWater(p);
      if (pool) {
        const vy = ragdoll.pelvisLinvel ? ragdoll.pelvisLinvel().y : 0;
        splash(p, pool.surface, pool.label, 1.1 + Math.min(1.8, Math.abs(vy) / 6));
      }
      const jet = level.jetAt(p, simTime);
      if (jet) fireJet(jet, p);
    } else if (IS_THEME && level.volcanoAt) {
      // the volcano: the chamber inside it throws the body out of the crater
      const vent = level.volcanoAt(p);
      if (vent) volcanoEruption(vent, p);
    } else if (IS_STREET && level.enterWater) {
      // Urban Jungle: the hotel's roof pool and the plaza fountain are the water
      // a body can reach. Going in is a splash and a wet landing, never the end
      // of a run — the sea under the block is a backdrop, because the ground
      // slab keeps every body at street level.
      const pool = level.enterWater(p);
      if (pool) {
        const vy = ragdoll.pelvisLinvel ? ragdoll.pelvisLinvel().y : 0;
        splash(p, pool.surface, pool.label, 0.8 + Math.min(1.5, Math.abs(vy) / 8));
        game.restTimer = 0;
      }
    } else if (level.water && p.y < level.water.yTop + 0.35) {
      // only a level with water can drown the body: the theme park builds its
      // level with water: null, and reading it here stopped the frame loop
      splash(p);
      clearRideOwnership();
      game.state = 'ending';
      game.pendingEnd = 0.9;
      game.endReason = 'drown';
      return;
    }
    // ---- stuck in the scenery ------------------------------------------
    // A body can wedge itself where no physics callback will free it: inside a
    // fountain wall, between two roof slabs, under a truck bed. Two seconds of
    // not moving, with the pelvis inside a solid or hanging with nothing under
    // it, is the signal. The body is lifted out, or put back on the deck if it
    // lands in the same trap again.
    updateStuck(h, p, support);
    // Every level now ends in its own invisible wall, tall enough that no arc can
    // clear it. A body that still gets out, through a hole in the scenery or a
    // gap between two colliders, is put back on the deck: it never lies in the
    // hills or the void waiting for the clock.
    // the theme park is a circle, not a box: its edge is a radius round the hub.
    // Phase 3: the play area ends at the real level edge, not a walkable strip
    // inside it. A body that gets past the boundary is returned to the sling.
    const outside = IS_THEME
      ? outsideBounds(p, FIELD, {
          circle: { x: THEME_HUB.x, z: THEME_HUB.z, radius: THEME_FENCE_R },
          margin: 3,
        })
      : outsideBounds(p, FIELD);
    if (outside) {
      lastOffMap = simTime;
      resetOffMap();
      return;
    }
    // A body that falls out of the world ends the run with the OFF MAP card.
    if (p.y < -8) {
      clearRideOwnership();
      game.state = 'ending';
      game.pendingEnd = 0.25;
      game.endReason = 'void';
    }
  } else if (game.state === 'ending') {
    game.pendingEnd -= h;
    if (game.pendingEnd <= 0) endTurn(game.endReason || 'drown');
  }
}

/**
 * A body that left the map is put back on the deck, still flying, so the run
 * carries on instead of ending in the hills. The pose is kept: every part moves
 * by the same step, and the body arrives with no velocity and falls from there.
 */
/** How long an embedded or unsupported body has been still, in seconds. */
let stuckFor = 0;
let stuckPops = 0;
let stuckClearAt = 0;

/** A body that cannot move and is not resting on anything is held by geometry.
 *  Two seconds of that and it is popped out: lifted clear of the trap and
 *  nudged toward the sling; stuck again within four seconds goes to the deck. */
function updateStuck(h, p, support) {
  if (!ragdoll) return;
  const v = ragdoll.pelvisLinvel();
  const speed = Math.hypot(v.x, v.y, v.z);
  const embedded = ragdoll.insideSolid ? ragdoll.insideSolid() : false;
  const held = speed < 0.45 && (embedded || support > 0.65);
  stuckFor = held ? stuckFor + h : 0;
  if (simTime > stuckClearAt) stuckPops = 0;
  if (stuckFor < 2) return;
  stuckFor = 0;
  stuckClearAt = simTime + 4;
  stuckPops += 1;
  if (stuckPops > 1) { resetOffMap('UNSTUCK · BACK ON THE MAP'); return; }
  popFree(p);
}

/** Lift the body straight up out of the geometry and push it toward the sling
 *  side, so it lands on open ground instead of the same trap. */
function popFree(p) {
  const at = SLING_LIFT > 0
    ? { x: SLING_X, z: CONFIG.launch.origin.z }
    : { x: CONFIG.launch.origin.x, z: CONFIG.launch.origin.z };
  const dx = at.x - p.x;
  const dz = at.z - p.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = dx / len;
  const nz = dz / len;
  for (const part of ragdoll.parts) {
    const t = part.body.translation();
    part.body.setTranslation({ x: t.x + nx * 0.5, y: t.y + 1.6, z: t.z + nz * 0.5 }, true);
    part.body.setLinvel({ x: nx * 2.2, y: 2.4, z: nz * 2.2 }, true);
    part.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  hud.flash('POPPED FREE', window.innerWidth * 0.5, window.innerHeight * 0.36, '#ffd166');
}

function resetOffMap(label) {
  if (!ragdoll) return;
  const at = SLING_LIFT > 0
    ? { x: SLING_X, y: CONFIG.launch.origin.y + SLING_LIFT + 2.5, z: CONFIG.launch.origin.z }
    : { x: CONFIG.launch.origin.x, y: CONFIG.launch.origin.y + 2.5, z: CONFIG.launch.origin.z };
  const pel = ragdoll.pelvisPos();
  const dx = at.x - pel.x;
  const dy = at.y - pel.y;
  const dz = at.z - pel.z;
  for (const part of ragdoll.parts) {
    const t = part.body.translation();
    part.body.setTranslation({ x: t.x + dx, y: t.y + dy, z: t.z + dz }, true);
    part.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    part.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  game.landingPaid = game.landingPaid || 0;
  hud.flash(label || 'BACK ON THE MAP', window.innerWidth * 0.5, window.innerHeight * 0.36, '#ffd166');
}

/** Mid-air lean: the finger's drag pushes the whole body sideways / up. */
function applyAirControl(h) {
  const p = ragdoll.pelvisPos();
  if (p.y < CONFIG.air.minY) return;

  const nx = clamp((steer.x - steer.x0) / CONFIG.air.fullDeflectPx, -1, 1);
  const ny = clamp((steer.y - steer.y0) / CONFIG.air.fullDeflectPx, -1, 1);
  if (Math.abs(nx) < 0.05 && Math.abs(ny) < 0.05) return;

  const v = ragdoll.pelvisLinvel();
  if (Math.hypot(v.x, v.z) > CONFIG.air.maxSpeed) return;

  const fx = Math.cos(steer.yaw);
  const fz = Math.sin(steer.yaw);
  const dvx = (-fz * nx * CONFIG.air.steerAccel) * h;
  const dvz = (fx * nx * CONFIG.air.steerAccel) * h;
  const dvy = (-ny * CONFIG.air.liftAccel) * h;

  ragdoll.pushAir(dvx, dvy, dvz);
}

/* ---------------------------------------------------------------- scoring */

/** The character connected with the hanging ball: cut the cable and let 5.5 tonnes
 *  of steel join the physics simulation. A tiny share of the hit velocity sends
 *  it drifting before gravity takes over. */
function releaseWreckingBall(prop, part) {
  if (!prop || prop.detached) return;
  prop.detached = true;
  prop.kinematic = false;
  prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  prop.body.recomputeMassPropertiesFromColliders();
  const v = part && part.body ? part.body.linvel() : { x: 0, y: 0, z: 0 };
  prop.body.setLinvel({ x: v.x * 0.035, y: Math.min(0, v.y * 0.03), z: v.z * 0.035 }, true);
  prop.body.setAngvel(
    { x: (Math.random() - 0.5) * 0.5, y: (Math.random() - 0.5) * 0.4, z: (Math.random() - 0.5) * 0.5 },
    true
  );
  if (wreckingCrane) wreckingCrane.cable.visible = false;
  prop.lastRumble = -99;

  const at = prop.body.translation();
  const screen = toScreen(at.x, at.y + 1.1, at.z);
  hud.notice({ text: 'WRECKING BALL DROPPED!', tone: 'massive' });
  hud.floater('CABLE CUT!', screen.x, screen.y, 'combo');
  hud.floater('HERE COMES THE STEEL', screen.x, screen.y - 34, 'mult');
  hud.pulse(3);
  shake = Math.max(shake, 0.7);
  audio.hit('wreckingBall', { strength: 2.6 });
  audio.milestone();
  scareCrowd(at.x, at.z, 26, 6.5);
  noticeCrowd(at.x, at.z, 'crash', 26, 3.6, at.y + 1);
}

/** A rolling ball should sound and look heavy even when it is just crossing the
 *  road, not only on the frame the cable snaps. */
function updateWreckingBall() {
  const prop = wreckingBallProp;
  if (!prop || !prop.detached || prop.body.isSleeping()) return;
  const v = prop.body.linvel();
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed < 4.5 || simTime - wreckingRumbleAt < 0.24) return;
  wreckingRumbleAt = simTime;
  prop.lastRumble = simTime;
  const at = prop.body.translation();
  if (dust) {
    dust.puff(
      { x: at.x + (Math.random() - 0.5) * 1.1, y: Math.max(0.15, at.y - 0.82), z: at.z + (Math.random() - 0.5) * 1.1 },
      { color: 0x9d968b, count: 2, size: 0.55, speed: 1.1, life: 0.55 }
    );
  }
  shake = Math.max(shake, Math.min(0.34, speed * 0.024));
  audio.hit('wreckingBall', { strength: Math.min(2.2, 0.7 + speed * 0.09) });
}

/** The ball reached a bystander first: they get a real ragdoll ride. */
function wreckingBallHitsNpc(ball, npc) {
  if (!ball || !npc || !ball.detached || npc.npcDown) return;
  npc.npcDown = true;
  const v = ball.body.linvel();
  const at = npc.body.translation();
  activateNpc(npc, v);
  addPoints(SCORE.npcBonus);
  const screen = toScreen(at.x, at.y + 1.1, at.z);
  hud.floater(`BOWLED OVER +${SCORE.npcBonus}`, screen.x, screen.y - 40, 'combo');
  scareCrowd(at.x, at.z, 18, 4);
}

function drainCollisions() {
  events.drainCollisionEvents((h1, h2, started) => {
    if (!started || game.state !== 'live') return;
    const a = colliderOwner.get(h1);
    const b = colliderOwner.get(h2);
    // any solid surface counts for the impact beat, scored or not (deck, body, traffic)
    const heroPart = a && a.kind === 'ragdoll' ? a.part : b && b.kind === 'ragdoll' ? b.part : null;
    // the daily's prize is decided here, on the first contact with the face
    if (heroPart && IS_DAILY) dailyContact(h1, h2);
    if (heroPart) {
      const heroOwner = a && a.kind === 'ragdoll' ? a : b;
      const otherOwner = heroOwner === a ? b : a;
      const other = a && a.kind === 'prop' ? a.prop : b && b.kind === 'prop' ? b.prop : null;
      noteHardContact(heroPart, other);
      if (challenge && other) challengeBump(other);
      // anything that is not a prop keeps its own sound below; the road, a wall
      // or the city itself answers with its own weight here, every landing
      if (!other && (!otherOwner || !['ragdoll', 'npcBody', 'critter', 'heli'].includes(otherOwner.kind))) {
        noteBodySound(heroPart);
      }
      // a bystander's own body landing on us hurts just as much as a prop
      const npcRig = a && a.kind === 'npcBody' ? a.npcRig : b && b.kind === 'npcBody' ? b.npcRig : null;
      if (npcRig) {
        bumpFromNpc(npcRig);
        if (challenge && challenge.rules && !npcRig.huntScored) {
          npcRig.huntScored = true;
          challengeNpcHit();
        }
      }
      // dogs and cats are ragdolls too: they get punted, not walked through
      const critter = a && a.kind === 'critter' ? a.critter : b && b.kind === 'critter' ? b.critter : null;
      if (critter) hitCritter(critter, heroPart);
      // the scenery: a wall, a kiosk counter, a tower leg, the deck itself. It
      // cannot move, so the only thing that can pay out is how hard we hit it.
      if (!other && !npcRig && !critter) {
        const otherHandle = heroOwner === a ? h2 : h1;
        const heroHandle = heroOwner === a ? h1 : h2;
        if (!debrisBodies.has(otherHandle)) {
          const closing = worldImpactSpeed(heroHandle, otherHandle, heroPart.prev);
          if (challenge) challengeBounce(closing);
          // the deck, a wall or the city itself: a hard landing is an impact of
          // its own, with its own damage and its own chance of a fracture
          noteLanding(heroPart, closing, 'ground');
          bumpFromWorld(heroPart, closing);
        }
      }
    }
    if (!a || !b) return;
    if (a.kind === 'heli' || b.kind === 'heli') {
      // which chopper was hit: the theme park flies two, and the payout and the
      // crash belong to the one the flyer touched
      const owner = a.kind === 'heli' ? a : b;
      const hitPart = a.kind === 'ragdoll' ? a.part : b.kind === 'ragdoll' ? b.part : null;
      if (hitPart) hitHeli(owner.heli, hitPart);
      return;
    }
    let part = null;
    let prop = null;
    if (a.kind === 'ragdoll' && b.kind === 'prop') {
      part = a.part;
      prop = b.prop;
    } else if (b.kind === 'ragdoll' && a.kind === 'prop') {
      part = b.part;
      prop = a.prop;
    }
    // a prop flung by another prop can break it: this is where chain reactions start
    if (a.kind === 'prop' && b.kind === 'prop') {
      chainDamage(a.prop, b.prop);
      if (urbanCart) urbanCart.onPropContact(a.prop, b.prop, simTime);
      if (krakenExit) krakenExit.onPropContact(a.prop, b.prop, simTime);
      const ball = a.prop.craneBall ? a.prop : b.prop.craneBall ? b.prop : null;
      const other = ball === a.prop ? b.prop : a.prop;
      if (ball && other.npc) wreckingBallHitsNpc(ball, other);
    }
    const da = debrisBodies.get(h1);
    const db = debrisBodies.get(h2);
    if (da && b.kind === 'prop') debrisStrike(da, b.prop);
    if (db && a.kind === 'prop') debrisStrike(db, a.prop);
    if (!part || !prop) return;
    // a trampoline hands a landing back to the air: the kick is worked out
    // here, from the speed the limb came down at, so the bounce is the same
    // wherever on the mat the flyer arrives and whichever limb touches first
    if (prop.bounce && part.prev.y < -2.5 && simTime - (prop.lastBounce ?? -9) > 0.15) {
      prop.lastBounce = simTime;
      const fall = -part.prev.y;
      let cur = part.body.linvel().y;
      for (const pp of ragdoll.parts) {
        const vy = pp.body.linvel().y;
        if (vy < cur) cur = vy;
      }
      const want = Math.min(17, fall * 0.74 + 2.2);
      if (want > cur) ragdoll.pushAir(0, want - cur, 0);
    }
    registerHit(prop, part);
  });
}

/** Freeze the world for a beat, but never twice in a row from the same slide. */
function freezeBeat(strength = 1) {
  if (simTime - lastFreeze < CONFIG.impact.freezeCooldown) return;
  lastFreeze = simTime;
  hitStop = CONFIG.impact.freeze * clamp(strength, 0.5, 1.4);
}

/** Shove the camera away from a hit, throttled so a slide along a wall does not
 *  machine-gun the view. */
function pushCamera(x, z, speed, scale = 1) {
  if (simTime - lastPunch < CONFIG.impact.punchCooldown) return;
  lastPunch = simTime;
  const dx = camera.position.x - x;
  const dz = camera.position.z - z;
  const len = Math.hypot(dx, dz) || 1;
  punchDir.x = dx / len;
  punchDir.z = dz / len;
  punchAmp = CONFIG.impact.punch * scale * clamp(speed / CONFIG.impact.punchSpeed, 0.4, 1.25);
  punchTime = CONFIG.impact.punchTime;
}

/** Best total score on this level, for the HUD line and the gold "high score"
 *  flag. Each level keeps its own record: a score made in the street says
 *  nothing about what the park can be scored. */
/** The level's record, kept live so the HUD line and the summary read the same
 *  number, and a run that beats it shows its own new best as it climbs. Every
 *  screen reads and writes it through the same per-level store (src/bests.js). */
let levelBest = readBest(LEVEL_ID);

/** A body part hitting the road, a wall or the city: quiet, throttled by the
 *  audio mix, but present for every landing and tumble instead of only the first. */
function noteBodySound(part) {
  if (game.state !== 'live') return;
  const speed = Math.hypot(part.prev.x, part.prev.y, part.prev.z);
  if (speed < CONFIG.impact.reactMinSpeed) return;
  const strength = impactStrength({
    speed,
    part: part.name,
    reference: CONFIG.impact.referenceSpeed,
  });
  audio.thump(tierRank(impactTier(strength)), part.name, 'road');
}

/** The first real whack of a launch freezes the world for a beat and shoves the
 *  camera away from the hit, so the contact reads before the body carries on. */
function noteHardContact(part, other) {
  if (game.impactDone || game.state !== 'live') return;
  const ox = other ? other.prev.x : 0;
  const oy = other ? other.prev.y : 0;
  const oz = other ? other.prev.z : 0;
  const speed = Math.hypot(part.prev.x - ox, part.prev.y - oy, part.prev.z - oz);
  if (speed < CONFIG.impact.speed) return;
  game.impactDone = true;
  game.launchWaveAt = null;
  const hitStrength = impactStrength({ speed, type: other ? other.type : null, part: part.name, mass: other && other.body ? other.body.mass() : 0, reference: CONFIG.impact.referenceSpeed });
  const hitRank = tierRank(impactTier(hitStrength));
  // Phase 07: any real hit ends the launch anticipation immediately; a slow
  // prop bump only flinches, a hard one schedules the one comeback.
  if (game.crashCue) {
    const crash = noteCrashHit(game.crashCue, { at: simTime, rank: hitRank, surface: 'prop', roll: Math.random });
    if (crash && crash.flinch && game.crashCue.flinchAt === simTime) recordEvent('crashFlinch', { at: +simTime.toFixed(2) });
  }
  // Phase 05: Vesper's one card trick per run: the paper card flutters down to her boot
  if (heroCueId === 'vesper-hex' && game.cardDropAt == null) {
    game.cardDropAt = simTime;
    audio.performanceCue('card-flutter', 0.7);
    if (game.crashCue) game.crashCue.faceAt = simTime;
    recordEvent('crashReaction', { gesture: 'card-drop', variant: null, gap: 0, at: +simTime.toFixed(2), duration: 0.95, face: 'blink' });
  }
  // Phase 06: Simone's count.  An immediate impact (inside 0.55 s) cancels the
  // count and plays a short exertion sound instead; any later solid hit
  // interrupts the count and leaves the quiet "...eight." for the first recovery.
  if (heroCueId === 'simone-sparks' && game.simoneCount && !game.simoneCount.done && !game.simoneCount.interrupted) {
    if (simTime - game.simoneCount.startAt < 0.55) {
      game.simoneCount.done = true;
      game.simoneCount.eightAt = null;
      if (audio.cancelSpeech) audio.cancelSpeech();
      audio.performanceCue('simone-exert', 0.9);
    } else {
      game.simoneCount.interrupted = true;
      if (audio.cancelSpeech) audio.cancelSpeech();
    }
  }
  // the first whack of a launch marks the body too, even when it is the deck
  if (bodyDamage) bodyDamage.hit(part.name, 1);
  freezeBeat(speed / CONFIG.impact.punchSpeed);

  const at = part.body.translation();
  noticeCrowd(at.x, at.z, 'crash', 17, 2.8, at.y + 0.4);
  // the body crumples around whatever it hit, and the part that hit takes the worst
  ragdoll.react(
    part.name,
    hitStrength,
    { x: part.prev.x - ox, z: part.prev.z - oz },
    (Math.random() - 0.5) * 0.5
  );
  if (!other) {
    // hitting the deck itself kicks up road grit; prop hits dust from their own side
    dust.puff({ x: at.x, y: at.y, z: at.z }, { color: 0x8f8a80, count: 5, size: 0.5, speed: 2, life: 0.45 });
    if (effects) effects.impact({ x: at.x, y: at.y, z: at.z }, { rank: 1, strength: 1, ground: true, color: 0x8f8a80 });
    pushCamera(at.x, at.z, speed, 0.8);
  }
}

/** A low hit on a hydrant opens its side cap: the jet fans toward the nearest
 *  signpost and shoves loose things in front of it (sign, chair, bin, boxes).
 *  This is what turns a low hit into a second, reachable impact further along. */
function triggerHydrant(prop, part, rank = 1, speed = 8) {
  const at = prop.body.translation();
  if (simTime < (prop.hydrantReadyAt || 0)) return null;
  prop.hydrantReadyAt = simTime + HYDRANT.cooldown;
  const { dir, targets } = applyHydrantBurst(at, level.props, { x: part.prev.x, z: part.prev.z }, rank, speed);
  spawnHydrantSpray(at, dir);
  audio.splash(0.5);
  if (effects) effects.impact({ x: at.x, y: at.y + 0.35, z: at.z }, { rank: 1, strength: 0.8, color: 0xbfe6ff });
  return { dir, targets };
}

/** Water droplets from a fresh hydrant cap, kept as plain meshes. */
function spawnHydrantSpray(origin, dir) {
  const geo = new THREE.SphereGeometry(0.085, 6, 4);
  const mat = new THREE.MeshBasicMaterial({ color: 0xd6f0ff, transparent: true, opacity: 0.88 });
  const drops = [];
  for (let i = 0; i < HYDRANT.droplets; i += 1) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    drops.push({ mesh, phase: i / HYDRANT.droplets, jitter: ((i * 37) % 11) / 11, cyc: 0.72 + (((i * 13) % 7) / 7) * 0.45 });
  }
  hydrantSprays.push({ origin: { x: origin.x, y: origin.y, z: origin.z }, dir: { x: dir.x, z: dir.z }, born: simTime, drops, geo, mat });
}

function updateHydrantSprays(dt) {
  for (let i = hydrantSprays.length - 1; i >= 0; i -= 1) {
    const s = hydrantSprays[i];
    const age = simTime - s.born;
    if (age > HYDRANT.sprayTime) {
      for (const d of s.drops) scene.remove(d.mesh);
      s.geo.dispose();
      s.mat.dispose();
      hydrantSprays.splice(i, 1);
      continue;
    }
    const fade = Math.min(1, (HYDRANT.sprayTime - age) / 0.45);
    const ox = s.origin.x + s.dir.x * 0.28;
    const oz = s.origin.z + s.dir.z * 0.28;
    const oy = Math.max(0.32, s.origin.y - 0.02);
    for (const d of s.drops) {
      const u = ((age * 1.35 + d.phase) % 1);
      const v = 4.2 * d.cyc;
      const side = (d.jitter - 0.5) * 0.5 * u;
      const px = ox + s.dir.x * v * u - s.dir.z * side;
      const py = Math.max(0.04, oy + (1.55 + d.jitter * 0.5) * u - 4.6 * u * u);
      const pz = oz + s.dir.z * v * u + s.dir.x * side;
      d.mesh.position.set(px, py, pz);
      const sc = (0.65 + d.jitter * 0.7) * (1.15 - u * 0.5);
      d.mesh.scale.setScalar(sc * fade);
      d.mesh.visible = u < 0.78;
    }
  }
}

/** Everything a solid prop hit does beyond scoring: weight in the ear, dust, the
 *  body's reaction, a shove on the prop, and a camera kick for the big ones. */
function reactToImpact(part, prop, speed) {
  const strength = impactStrength({
    speed,
    type: prop.type,
    part: part.name,
    mass: prop.body ? prop.body.mass() : 0,
    reference: CONFIG.impact.referenceSpeed,
  });
  const tier = impactTier(strength);
  const rank = tierRank(tier);
  audio.thump(rank, part.name, surfaceOf(prop.type));
  const bone = injuries.hit(part.name, tier);
  if (bone) audio.crack(rank);
  // the hit leaves a mark on the part it landed on, so the body carries the run
  if (bodyDamage) bodyDamage.hit(part.name, rank);
  if (rank === 0) return { tier, strength, rank, bone };

  const at = prop.body.translation();
  noticeCrowd(at.x, at.z, 'crash', 14, 2.4, at.y + 0.4);
  dust.puff(
    { x: at.x, y: at.y + 0.15, z: at.z },
    {
      color: prop.color ?? 0xc9c3b6,
      count: CONFIG.impact.dust[rank],
      size: 0.4 + rank * 0.12,
      speed: 1.7 + rank * 0.7,
      life: 0.42 + rank * 0.1,
    }
  );
  // a soft shock ring and a few grit specks land the hit; only the heavy ones kick
  // the screen edge, so ordinary scrapes stay quiet
  if (effects) effects.impact({ x: at.x, y: at.y + 0.1, z: at.z }, { rank, strength, color: prop.color });
  if (rank >= 2) hud.pulse(rank);

  // the body reacts to being stopped: it folds, twists and, when it is heavy,
  // tumbles across the direction it was travelling. Only while it is genuinely
  // moving, and only once per beat: otherwise a body lying in a pile of props
  // keeps kicking itself awake instead of coming to rest.
  const bodySpeed = Math.hypot(part.prev.x, part.prev.y, part.prev.z);
  if (bodySpeed >= CONFIG.impact.reactMinSpeed && simTime - lastReact >= CONFIG.impact.reactCooldown) {
    lastReact = simTime;
    ragdoll.react(part.name, Math.min(strength, CONFIG.impact.reactMax), { x: part.prev.x, z: part.prev.z }, (Math.random() - 0.5) * 0.45);
  }

  // and the prop is pushed the way the body was going, never by a huge amount.
  // Objects in the interactive selection take the hit through their category: a
  // cone flies, a skip ignores it, and the same object can be hit again and again.
  // a low hit on a hydrant starts the spray route; traffic that gets hit takes
  // dents and cracked glass without leaving its lane
  if (prop.type === 'hydrant' && rank >= 1) triggerHydrant(prop, part, rank, speed);
  if (prop.traffic && prop.type === 'car') trafficDamage(prop, part, rank, speed);

  const contact = part.body.translation();
  if (prop.interactive) {
    shoveProp(prop, { dir: { x: part.prev.x, z: part.prev.z }, point: contact, strength: rank, speed });
  } else if (prop.vehicle) {
    vehicleResponse(prop, part, strength, speed);
  } else {
    const m = prop.body.mass();
    if (!prop.kinematic && m && m <= CONFIG.impact.shoveMaxMass) {
      const v = prop.body.linvel();
      if (Math.hypot(v.x, v.y, v.z) < CONFIG.impact.shoveMaxSpeed) {
        const pv = part.prev;
        const sp = Math.hypot(pv.x, pv.z) || 1;
        const k = CONFIG.impact.shove * rank * m * Math.min(strength, 2);
        prop.body.applyImpulse({ x: (pv.x / sp) * k, y: 0, z: (pv.z / sp) * k }, true);
      }
    }
  }

  if (rank >= 2) {
    const p = part.body.translation();
    pushCamera(p.x, p.z, speed, rank === 3 ? 1.2 : 0.8);
    if (rank === 3) freezeBeat(1.3);
  }
  return { tier, strength, rank, bone };
}

/* ---------------------------------------------------------------- vehicles */

const DENT_MAT = new THREE.MeshLambertMaterial({ color: 0x5c6167 });
const SCUFF_MAT = new THREE.MeshLambertMaterial({ color: 0x2c3035 });
const DENT_GEO = new THREE.BoxGeometry(1, 1, 1);
const vehicleTilt = new THREE.Quaternion();
const vehicleEuler = new THREE.Euler();

function vehicleVisual(prop) {
  const group = propMeshes.get(prop.id);
  return group ? group.children[0] : null;
}

/** A body slammed a parked car: the car shifts and rocks, the alarm goes off, and
 *  dents and doors tell the story of how many hits it has taken. */
function vehicleResponse(prop, part, strength, speed) {
  const res = vehicles.respond(prop, {
    strength,
    speed,
    dirX: part.prev.x,
    dirZ: part.prev.z,
  });
  if (!res) return;
  audio.vehicleHit(strength);

  const at = prop.body.translation();
  const screen = toScreen(at.x, at.y + 0.9, at.z);

  if (res.dented) {
    const count = Math.max(1, res.stage - res.before);
    for (let i = 0; i < count; i += 1) {
      addVehicleDent(prop, part.prev.x, part.prev.z, res.stage === 3);
    }
  }
  if (res.opened) popVehicleDoors(prop, part.prev.x, part.prev.z, false);
  if (res.wrecked) {
    popVehicleDoors(prop, part.prev.x, part.prev.z, true);
    dust.puff(
      { x: at.x, y: at.y + 0.5, z: at.z },
      { color: 0x3b3f45, count: 8, size: 0.7, speed: 2.6, life: 0.8 }
    );
    if (effects) effects.impact({ x: at.x, y: at.y + 0.4, z: at.z }, { rank: 3, strength: 1.8, color: 0x3b3f45 });
    hud.pulse(2);
    shake = Math.max(shake, 0.3);
  }
  if (res.alarm) {
    audio.alarm();
    hud.flash('WEE-WOO!', screen.x, screen.y - 92, '#ff8a5c');
    shake = Math.max(shake, 0.14);
  }
}

/** One dent or scuff on the side the hit came from. */
function addVehicleDent(prop, dirX, dirZ, heavy) {
  const visual = vehicleVisual(prop);
  const body = prop.boxes && prop.boxes[0];
  if (!visual || !body) return;

  const bx = body.offset ? body.offset.x : 0;
  const by = body.offset ? body.offset.y : 0;
  const bz = body.offset ? body.offset.z : 0;
  const hx = body.half.x;
  const hy = body.half.y;
  const hz = body.half.z;
  const side = Math.abs(dirZ) >= Math.abs(dirX) ? Math.sign(dirZ) || 1 : 0;
  const front = side === 0 ? Math.sign(dirX) || 1 : 0;

  const mesh = new THREE.Mesh(DENT_GEO, heavy ? SCUFF_MAT : DENT_MAT);
  const wide = 0.5 + Math.random() * 0.35;
  const tall = 0.2 + Math.random() * 0.12;
  if (side) {
    mesh.scale.set(wide, tall, 0.05);
    mesh.position.set(
      bx + (Math.random() - 0.5) * hx * 0.9,
      by + (Math.random() - 0.3) * hy * 0.5,
      bz + side * (hz + 0.015)
    );
  } else {
    mesh.scale.set(0.05, tall, wide);
    mesh.position.set(
      bx + front * (hx + 0.015),
      by + (Math.random() - 0.2) * hy * 0.5,
      bz + (Math.random() - 0.5) * hz * 0.9
    );
  }
  mesh.rotation.z = (Math.random() - 0.5) * 0.25;
  mesh.userData.kind = 'dent';
  visual.add(mesh);
  const list = vehicleDents.get(prop.id);
  if (list) list.push(mesh);
  else vehicleDents.set(prop.id, [mesh]);
}

/** Moving traffic damage: up to three dents plus one star-cracked window.
 *  It stays cosmetic so the kinematic car keeps its lane and speed. */
function trafficDamage(prop, part, rank, speed) {
  const stage = Math.min(3, (prop.trafficDamage || 0) + (rank >= 2 ? 2 : 1));
  if (stage <= (prop.trafficDamage || 0)) return;
  prop.trafficDamage = stage;
  const list = vehicleDents.get(prop.id) || [];
  const dents = list.filter((mesh) => mesh.userData.kind === 'dent').length;
  if (dents < 3) addVehicleDent(prop, part.prev.x, part.prev.z, rank >= 2 || stage >= 3);
  if (stage >= 2 && !prop.glassCracked) {
    prop.glassCracked = true;
    addTrafficGlassCrack(prop, part.prev.x, part.prev.z);
  }
}

function addTrafficGlassCrack(prop, dirX, dirZ) {
  const visual = vehicleVisual(prop);
  const cab = (prop.boxes && (prop.boxes[1] || prop.boxes[0]));
  if (!visual || !cab) return;
  const cx = cab.offset ? cab.offset.x : 0;
  const cy = cab.offset ? cab.offset.y : 0;
  const cz = cab.offset ? cab.offset.z : 0;
  const chx = cab.half.x;
  const chy = cab.half.y;
  const chz = cab.half.z;
  const side = Math.abs(dirZ) >= Math.abs(dirX) ? (Math.sign(dirZ) || 1) : 0;
  const front = side === 0 ? (Math.sign(dirX) || 1) : 0;
  const mat = new THREE.MeshBasicMaterial({ color: 0xe8f3fb, transparent: true, opacity: 0.6 });
  const group = new THREE.Group();
  group.userData.kind = 'glass';
  for (let i = 0; i < 7; i += 1) {
    const strip = new THREE.Mesh(DENT_GEO, mat);
    const len = 0.12 + (i % 3) * 0.07;
    if (side) {
      strip.scale.set(0.022, 0.022 * (0.9 + (i % 2) * 0.6), len);
      strip.position.set(cx + ((i % 3) - 1) * 0.22, cy + chy * 0.25 + (i % 2 ? 0.07 : -0.04), cz + side * (chz + 0.05));
      strip.rotation.x = (i - 3) * 0.55;
    } else {
      strip.scale.set(len, 0.022 * (0.9 + (i % 2) * 0.6), 0.022);
      strip.position.set(cx + front * (chx + 0.05), cy + chy * 0.25 + (i % 2 ? 0.07 : -0.04), cz + ((i % 3) - 1) * 0.22);
      strip.rotation.z = (i - 3) * 0.55;
    }
    group.add(strip);
  }
  visual.add(group);
  const list = vehicleDents.get(prop.id);
  if (list) list.push(group);
  else vehicleDents.set(prop.id, [group]);
}

function popVehicleDoors(prop, dirX, dirZ, all) {
  const visual = vehicleVisual(prop);
  const doors = visual && visual.userData.doors;
  if (!doors || !doors.length) return;
  const side = Math.abs(dirZ) >= Math.abs(dirX) ? Math.sign(dirZ) || 1 : 0;
  for (const door of doors) {
    if (!all && side && door.side !== side) continue;
    door.target = 0.55 + Math.random() * 0.2;
  }
}

/** Spring each door toward its target, with enough bounce to read as bent metal. */
function updateVehicleVisuals(dt) {
  if (!(dt > 0)) return;
  for (const prop of level.props) {
    if (!prop.vehicle) continue;
    const group = propMeshes.get(prop.id);
    const visual = group ? group.children[0] : null;
    if (!group || !visual) continue;

    // the suspension lean, applied after the body's own rotation so the car rocks
    // around its wheels instead of being forced through the road
    const meta = prop.vehicle;
    if (Math.abs(meta.leanX) > 0.0005 || Math.abs(meta.leanZ) > 0.0005) {
      vehicleTilt.setFromEuler(vehicleEuler.set(meta.leanX, 0, meta.leanZ));
      group.quaternion.multiply(vehicleTilt);
      const body = prop.boxes[0];
      const hx = body ? body.half.x : 1;
      const hz = body ? body.half.z : 1;
      group.position.y += hx * Math.abs(Math.sin(meta.leanZ)) + hz * Math.abs(Math.sin(meta.leanX));
    }

    const doors = visual.userData.doors;
    if (!doors) continue;
    for (const door of doors) {
      const acc = (door.target - door.angle) * 55 - door.vel * 10;
      door.vel += acc * dt;
      door.angle = Math.max(0, Math.min(1.15, door.angle + door.vel * dt));
      door.node.rotation.y = door.side * door.angle;
    }
  }
}

/** A level restart: all dents gone, every door shut, every car clean. */
function resetVehicleVisuals() {
  for (const prop of level.props) {
    if (!prop.vehicle && !(prop.traffic && prop.type === 'car')) continue;
    prop.trafficDamage = 0;
    prop.glassCracked = false;
    const visual = vehicleVisual(prop);
    if (!visual) continue;
    const dents = vehicleDents.get(prop.id);
    if (dents) for (const mesh of dents) visual.remove(mesh);
    for (const door of visual.userData.doors || []) {
      door.angle = 0;
      door.vel = 0;
      door.target = 0;
      door.node.rotation.y = 0;
    }
  }
  vehicleDents.clear();
  for (const s of hydrantSprays) {
    for (const d of s.drops) scene.remove(d.mesh);
    s.geo.dispose();
    s.mat.dispose();
  }
  hydrantSprays.length = 0;
  vehicles.restore();
}

/* ------------------------------------------------------- phase 11 scoring */

/** Add points to the launch and keep the HUD in step. The only door score comes in. */
function addPoints(points) {
  const value = Math.round(points);
  if (!(value > 0)) return;
  // scoring is activity: cancel any countdown and restart the ten-second clock
  noteActivity();
  game.scoreLaunch += value;
  const shown = game.scoreTotal + game.scoreLaunch;
  hud.setScore(shown, Math.max(levelBest, shown));
  // a challenge shows its own PTS/objective value in the main score slot
  if (challenge && !challenge.done) syncChallengeHud();
  // every thousand points earns a small chime, however the points arrived
  if (Math.floor(game.scoreLaunch / 1000) > Math.floor((game.scoreLaunch - value) / 1000)) {
    audio.milestone();
  }
  // Loud score tiers: six figures, a quarter million, half a million and the
  // rare seven-figure legendary run. Each one announces itself once per launch.
  const tiers = SCORE.tiers || [];
  while (game.scoreTier < tiers.length && game.scoreLaunch >= tiers[game.scoreTier].at) {
    const tier = tiers[game.scoreTier];
    game.scoreTier += 1;
    hud.notice({ text: tier.label, tone: 'massive' });
    hud.pulse(3);
    audio.milestone();
  }
}

/** The y of a body's own up axis: 1 upright, 0 on its side, -1 upside down. */
function uprightOf(q) {
  return 1 - 2 * (q.x * q.x + q.z * q.z);
}

/** Remember how every prop was standing when the sling let go, so a topple is
 *  measured from the pose it actually started in. */
function captureToppleBaseline() {
  toppleBase.clear();
  nextToppleScan = 0;
  nextNearMiss = 0;
  for (const prop of level.props) {
    if (!prop.interactive || prop.kinematic || prop.broken) continue;
    toppleBase.set(prop.id, uprightOf(prop.body.rotation()));
  }
}

/** An object leaving the world: paid once per prop, whichever system broke it. */
function creditDestroy(prop, strength = 1, at = null) {
  if (!prop) return;
  const got = scorer.destroyed({ id: prop.id, strength });
  if (!(got.points > 0)) return;
  addPoints(got.points);
  const p = at || prop.body.translation();
  // a wreck is an event in the same log as the hit that caused it, so the
  // results card's DESTROYED and the challenge counters cannot miss it
  noteImpact({
    kind: 'prop',
    id: prop.id,
    name: prop.name || prop.type || 'PROP',
    type: prop.type,
    speed: Math.max(CONFIG.impact.log?.minSpeed ?? 1.4, strength * 9),
    strength,
    damage: impactDamage(strength),
    points: got.points,
    destroyed: true,
    at: p,
  });
  recordEvent('destroy', { type: prop.type || 'prop', x: p.x, y: p.y, z: p.z, points: got.points });
  const screen = toScreen(p.x, p.y + 0.7, p.z);
  hud.floater(`DESTROYED +${got.points}`, screen.x, screen.y - 22, 'combo');
  hud.notice(got.notice);
}

/** A window coming down. The throw is paid more for every further pane it takes
 *  out, so a launch that goes through a shopfront and out the back of the block
 *  is worth far more than one lucky window. */
function creditGlassBreak(prop, at, shards = 0) {
  glassThisLaunch += 1;
  const gp = at || prop.body.translation();
  recordEvent('glass', { x: gp.x, y: gp.y, z: gp.z, n: glassThisLaunch, shards });
  const table = SCORE.awards.glassCascade || [];
  const bonus = table[Math.min(glassThisLaunch, table.length - 1)] || 0;
  if (bonus > 0) {
    addPoints(bonus);
    const p = at || prop.body.translation();
    const screen = toScreen(p.x, p.y + 1.1, p.z);
    hud.floater(`GLASS CASCADE x${glassThisLaunch}  +${bonus}`, screen.x, screen.y, 'combo');
    hud.notice({ text: glassThisLaunch >= 4 ? 'GLASS EVERYWHERE' : 'GLASS CASCADE', tone: 'destroy' });
  }
  if (glassThisLaunch >= 3) {
    hud.pulse(2);
    audio.milestone();
  }
  if (shards >= 30) shake = Math.max(shake, 0.22);
}

/**
 * A tree giving way. The trunk comes apart into logs, the limbs fly out and the
 * crown breaks up into clumps of leaf, so a body that runs through the wood
 * leaves a heap behind it. The destroy award is multiplied by the open combo,
 * and every further tree in the same throw adds a bigger timber bonus.
 */
function fellTree(prop, impact) {
  if (prop.felled) return;
  prop.felled = true;
  prop.broken = true;
  const at = prop.body.translation();
  const rot = prop.body.rotation();
  const spin = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
  const base = new THREE.Vector3(at.x, at.y, at.z);
  const strength = Math.max(0.6, Number(impact && impact.strength) || 1);

  prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  prop.body.setTranslation({ x: at.x, y: -80, z: at.z }, true);
  const mesh = propMeshes.get(prop.id);
  if (mesh) mesh.visible = false;
  // a park tree also leaves the instanced wood it was drawn in
  if (prop.hideVisual) prop.hideVisual();
  creditDestroy(prop, strength, { x: at.x, y: at.y + 2.2, z: at.z });

  const place = (local) => local.applyQuaternion(spin).add(base);
  const bark = 0x6b4b33;
  const push = Math.min(2.6, 0.7 + strength);

  // the trunk: four logs where one trunk stood
  for (let i = 0; i < 4; i += 1) {
    const w = 0.46 - i * 0.05;
    const p = place(new THREE.Vector3((Math.random() - 0.5) * 0.16, 0.4 + i * 0.72, (Math.random() - 0.5) * 0.16));
    debris.spawn(
      { x: p.x, y: p.y, z: p.z },
      {
        size: [w, 0.7, w],
        color: bark,
        density: 2.4,
        life: 11,
        bounce: 0.16,
        spin: 6,
        vel: {
          x: (Math.random() - 0.5) * push * 1.4,
          y: 1.1 + Math.random() * 1.4,
          z: (Math.random() - 0.5) * push * 1.4,
        },
      }
    );
  }
  // two limbs thrown out sideways
  for (const side of [-1, 1]) {
    const p = place(new THREE.Vector3(side * 0.42, 2.2, 0.08));
    debris.spawn(
      { x: p.x, y: p.y, z: p.z },
      {
        size: [1.0, 0.16, 0.16],
        color: bark,
        density: 2,
        life: 9,
        bounce: 0.2,
        spin: 9,
        vel: { x: side * push * 1.9, y: 2.3, z: (Math.random() - 0.5) * push },
      }
    );
  }
  // the crown, in clumps light enough to tumble
  const leafTones = [prop.color || 0x4f7a3d, 0x5f8c47, 0x3f7a37, 0x6f9c52];
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
    const r = 0.45 + Math.random() * 1.15;
    const p = place(new THREE.Vector3(Math.cos(a) * r, 2.5 + Math.random() * 2.4, Math.sin(a) * r));
    const s = 0.65 + Math.random() * 0.5;
    debris.spawn(
      { x: p.x, y: p.y, z: p.z },
      {
        size: [s, s * 0.8, s],
        color: leafTones[i % leafTones.length],
        density: 0.6,
        life: 7,
        bounce: 0.3,
        spin: 4,
        vel: {
          x: Math.cos(a) * push * (0.9 + Math.random() * 0.7),
          y: 1.2 + Math.random() * 2.2,
          z: Math.sin(a) * push * (0.9 + Math.random() * 0.7),
        },
      }
    );
  }

  dust.puff({ x: at.x, y: at.y + 0.5, z: at.z }, { color: 0x9c8d72, count: 8, size: 0.7, speed: 2.8, life: 0.7 });
  if (effects) effects.shatter({ x: at.x, y: at.y + 2.4, z: at.z }, { strength: 1.1, color: 0x6fa155, count: 12 });
  shake = Math.max(shake, 0.16);
  audio.breakSound('wood', 1.2 + Math.min(0.8, strength * 0.25));

  treesThisLaunch += 1;
  const table = SCORE.awards.timberCascade || [];
  const bonus = table[Math.min(treesThisLaunch, table.length - 1)] || 0;
  if (bonus > 0) {
    addPoints(bonus);
    const screen = toScreen(at.x, at.y + 2.6, at.z);
    hud.floater(`TIMBER x${treesThisLaunch}  +${bonus}`, screen.x, screen.y - 40, 'combo');
    hud.notice({ text: treesThisLaunch >= 3 ? 'LUMBERJACK' : 'TIMBER', tone: 'destroy' });
  }
  if (treesThisLaunch >= 2) {
    hud.pulse(2);
    audio.milestone();
  }
}

/** Prop into prop (or debris into prop): one chain reaction per pair per launch. */
function creditChain(key, at) {
  const got = scorer.chain({ time: simTime, key });
  if (!(got.points > 0)) return;
  addPoints(got.points);
  noteImpact({
    kind: 'chain',
    id: key,
    name: 'CHAIN REACTION',
    speed: CONFIG.impact.referenceSpeed,
    strength: 1,
    damage: 10,
    points: got.points,
    at,
  });
  recordEvent('chain', { x: at.x, y: at.y, z: at.z, points: got.points });
  const screen = toScreen(at.x, at.y + 0.8, at.z);
  hud.floater(`CHAIN +${got.points}`, screen.x, screen.y - 30, 'combo');
  hud.notice(got.notice);
}

/** Anything tipped well past its feet pays once. Scanned cheaply, a few times a
 *  second, because a prop can go over long after the hit that started it. */
function updateTopples(now) {
  if (now < nextToppleScan) return;
  nextToppleScan = now + 0.12;
  if (game.scoringIdle) return;
  for (const prop of level.props) {
    if (!prop.interactive || prop.kinematic) continue;
    if (prop.broken || prop.wrecked || prop.felled) continue;
    // once it is asleep it can no longer be on its way over
    if (prop.body.isSleeping()) continue;
    const base = toppleBase.get(prop.id);
    if (base === undefined) continue;
    if (base - uprightOf(prop.body.rotation()) < 0.45) continue;
    const got = scorer.toppled({ id: prop.id });
    if (!(got.points > 0)) continue;
    addPoints(got.points);
    audio.topple(prop.type);
    const at = prop.body.translation();
    const screen = toScreen(at.x, at.y + 0.8, at.z);
    hud.floater(`TOPPLED +${got.points}`, screen.x, screen.y - 26, 'combo');
  }
}

/** A fast close pass that never connects: skill, not damage. Once per prop. */
function updateNearMisses(now, p) {
  if (now < nextNearMiss) return;
  if (game.scoringIdle) return;
  const cfg = SCORE.nearMiss;
  nextNearMiss = now + cfg.interval;
  const v = ragdoll.pelvisLinvel();
  if (Math.hypot(v.x, v.y, v.z) < cfg.minSpeed) return;
  const r2 = cfg.radius * cfg.radius;
  for (const prop of level.props) {
    if (!prop.body || prop.broken || prop.kinematic || prop.npc) continue;
    if (now - (prop.lastHit ?? -99) < cfg.grace) continue;
    // the per-step snapshot already has the position: no need to ask Rapier for
    // every prop, twenty times a second, for a bonus that is nearly always a miss
    const t = prop.snap;
    if (!t) continue;
    if (Math.abs(t.y - p.y) > cfg.rise) continue;
    const dx = t.x - p.x;
    const dz = t.z - p.z;
    if (dx * dx + dz * dz > r2) continue;
    const got = scorer.nearMiss({ id: prop.id });
    if (!(got.points > 0)) continue;
    addPoints(got.points);
    const screen = toScreen(t.x, t.y + 0.8, t.z);
    hud.floater(`NEAR MISS +${got.points}`, screen.x, screen.y - 20, 'mult');
  }
}

/** The level's named combos: two or three kinds touched inside the combo window
 *  pay a flat bonus once per launch. Prop hits and the level's own moves (water,
 *  flumes, vents, the bowl) feed the same set, so a recipe can mix them. */
function checkNamedCombos(screen) {
  for (const combo of COMBOS) {
    if (game.combosDone.has(combo.id)) continue;
    if (!combo.types.every((type) => game.chainTypes.has(type))) continue;
    game.combosDone.add(combo.id);
    addPoints(combo.bonus);
    hud.floater(`${combo.name}  +${combo.bonus}`, screen.x, screen.y - 78, 'combo');
  }
}

/**
 * A scored manoeuvre that is not a prop collision: going into water, riding a
 * flume, an air lift firing, the bowl flushing. It counts as a beat in the combo
 * (so it keeps the chain alive and is multiplied by it), and it feeds the named
 * recipes just like a hit does.
 */
function scoreBeat(kind, points, opts = {}) {
  if (game.state !== 'live' || !(points > 0)) return null;
  // Phase F: the park's own moves (water, flumes, vents, bowl, volcano) read
  // the level's beat scale, so a long wet ride cannot out-earn a street chain.
  const tuned = LEVEL_BEAT_KINDS.has(kind) ? Math.round(points * (SCORE.beatScale ?? 1)) : points;
  if (!(tuned > 0)) return null;
  if (simTime - game.lastChainHit > SCORE.combo.window) {
    game.chainTypes.clear();
    game.combosDone.clear();
  }
  game.lastChainHit = simTime;
  game.chainTypes.add(kind);

  const got = scorer.beat({ time: simTime, points: tuned, strength: opts.strength ?? 0.7 });
  addPoints(got.points);
  const at = opts.at || ragdoll.pelvisPos();
  recordEvent('beat', { kind, points: got.points, mult: got.multiplier, x: at.x, y: at.y, z: at.z });
  const screen = toScreen(at.x, (at.y || 0) + 0.6, at.z);
  hud.floater(`+${got.points}`, screen.x, screen.y, 'score');
  if (got.multiplier > 1) {
    hud.floater(`x${multiplierText(got.multiplier)}`, screen.x + 40, screen.y - 20, 'mult');
  }
  if (got.comboActive && got.multiplier > lastComboTone) {
    lastComboTone = got.multiplier;
    audio.combo(got.multiplier);
  }
  if (got.milestone > 0) {
    hud.floater(`COMBO MILESTONE +${got.milestone}`, screen.x, screen.y - 72, 'combo');
    hud.pulse(2);
    audio.milestone();
  }
  checkNamedCombos(screen);
  return got;
}

function registerHit(prop, part) {
  if (simTime - prop.lastHit < SCORE.hitCooldown) return;
  // Phase 4: no idle contact scores — not a river drift, a pool bob, a body
  // perched on a roof and not a body wedged still in the scenery. An armed
  // barrel still goes off when a dry body leans on it.
  if (game.scoringIdle) {
    const dry = game.scoringIdle !== 'floating' && game.scoringIdle !== 'submerged';
    prop.lastHit = simTime;
    if (dry && prop.explosive && prop.armed) explode(prop);
    return;
  }
  // The hanging ball is released by the first real touch, then lives entirely
  // under the normal Rapier mass, gravity, friction and collision rules.
  if (prop.craneBall && !prop.detached) releaseWreckingBall(prop, part);
  // the challenge tracker reads these id sets at the end of the launch
  if (prop.id) {
    // a new prop starts a new beat in the launch's sequence, which is what the
    // chain challenges count: prop, then car, then prop again is two switches
    if (!game.hitIds.has(prop.id)) {
      game.seq.push(prop.vehicle || prop.type === 'car' ? 'vehicle' : 'prop');
    }
    game.hitIds.add(prop.id);
    if (prop.vehicle || prop.type === 'car') game.vehicleIds.add(prop.id);
  }

  const speed = Math.hypot(
    part.prev.x - prop.prev.x,
    part.prev.y - prop.prev.y,
    part.prev.z - prop.prev.z
  );
  // a bomb goes off on any contact, even a slow lean
  const isBomb = prop.explosive && prop.armed;
  if (speed < SCORE.minImpactSpeed && !isBomb) {
    // too gentle to score, but anything driving, rolling or just standing in the
    // way still counts as being hit: it hands Ouch back
    bumpFrom(prop, speed);
    return;
  }
  prop.lastHit = simTime;
  // the firework rack behind the castle: a real hit puts on the show
  if (prop.showRack) startFireworkShow(prop);
  // the impact itself is written to the shared log below, once the score it
  // earned and the bone it broke are known: one entry for the card, the
  // challenges and the replay alike

  // the named type recipes (BIN JUICE and friends) still track what this launch
  // has touched; the multiplier itself now comes from the timed combo below
  if (simTime - game.lastChainHit > SCORE.combo.window) {
    game.chainTypes.clear();
    game.combosDone.clear();
  }
  game.lastChainHit = simTime;
  game.chainTypes.add(prop.type);

  const strength = impactStrength({
    speed,
    type: prop.type,
    part: part.name,
    mass: prop.body ? prop.body.mass() : 0,
    reference: CONFIG.impact.referenceSpeed,
  });
  const scored = scorer.impact({
    time: simTime,
    id: prop.id,
    type: prop.type,
    speed,
    strength,
    isVehicle: !!prop.vehicle,
    // every prop in the park keeps the combo alive, however light it is
    qualify: true,
  });
  const position = prop.body.translation();
  const screen = toScreen(position.x, position.y + 0.65, position.z);
  // a prop's own named bonus rides on top of the category score, and every prop
  // pays at least the floor, so no object in any level is worth nothing
  const propBonus = prop.npc ? 0 : Math.round(Math.max(prop.bonus || 0, SCORE.minPropBonus) * (SCORE.propBonusScale ?? 1));
  const gained = scored.points + (prop.npc ? SCORE.npcBonus : 0) + propBonus;
  addPoints(gained);
  noteActivity(); // a hit cancels the countdown and restarts the ten-second clock

  // the body answers the hit now, so the bone the part that landed took can go
  // in the same log entry as the speed that broke it
  const impact = reactToImpact(part, prop, speed);
  part.lastImpact = simTime;
  const logged = noteImpact({
    kind: prop.vehicle ? 'vehicle' : prop.npc ? 'npc' : 'prop',
    id: prop.id,
    name: prop.name || prop.type || 'PROP',
    type: prop.type,
    part: part.name,
    speed,
    strength: impact.strength,
    tier: impact.tier,
    rank: impact.rank,
    damage: impactDamage(impact.strength),
    fracture: impact.bone,
    points: gained,
    multiplier: scored.multiplier,
    combo: scored.comboCount,
    at: position,
  });

  hud.notice(scored.notice);
  if (scored.comboActive && scored.multiplier > lastComboTone) {
    lastComboTone = scored.multiplier;
    audio.combo(scored.multiplier);
  }
  if (scored.milestone > 0) {
    hud.floater(`COMBO MILESTONE +${scored.milestone}`, screen.x, screen.y - 72, 'combo');
    hud.pulse(2);
    audio.milestone();
  }
  // a parked car sounds its own heavy body hit and alarm in vehicleResponse;
  // everything else keeps the per-type hit sound, weighted by the impact
  if (!prop.vehicle) audio.hit(prop.type, { strength: impact.strength });
  if (!prop.breakable) {
    const vel = part.body.linvel();
    const res = breakers.hit(prop, impact.strength);
    if (res) applyBreak({ ...res, dirX: vel.x, dirZ: vel.z });
  }
  flashWord(prop, speed, screen);
  hud.floater(`+${gained}`, screen.x, screen.y, 'score');
  // the damage the hit did, on the object it landed on
  if (logged) hud.floater(`-${logged.damage}`, screen.x - 16, screen.y + 22, 'dmg');
  if (scored.multiplier > 1) {
    hud.floater(`x${multiplierText(scored.multiplier)}`, screen.x + 40, screen.y - 20, 'mult');
  }

  if (propBonus) {
    hud.floater(`${prop.name} +${propBonus}`, screen.x, screen.y - 34, 'combo');
  }

  // anything that is still touching us after this pays a drag bonus
  noteDrag(prop);

  // a cyclist comes off the bike and the bike comes apart
  if (prop.type === 'bike' && !prop.wrecked) knockBiker(prop, part, screen);

  // knocking a bystander off their feet pays and hands them a real ragdoll body
  if (prop.npc) {
    hud.floater(`BYSTANDER +${SCORE.npcBonus}`, screen.x, screen.y - 34, 'combo');
    activateNpc(prop, part.body.linvel());
  }

  // a tree takes a real hit (the gentle ones never score) and comes apart: logs,
  // limbs and leaf, and every tree in the same throw pays a bigger timber bonus
  if (prop.type === 'tree' && !prop.felled) {
    fellTree(prop, impact);
  }

  // glass has a durability too now: a gentle brush cracks it, a real hit takes it
  // out. Billboard boards are not part of the breakable system and still go whole.
  if (prop.breakable && !prop.broken) {
    if (breakers.isBreakable(prop)) {
      // a registered breakable (crate, barrier, window, sign) goes through the
      // damage system, so a weak knock only cracks it and the break spawns its
      // own debris once
      const res = breakers.hit(prop, impact.strength);
      if (res) {
        const v = part.body.linvel();
        applyBreak({ ...res, dirX: v.x, dirZ: v.z });
      }
    } else {
      breakProp(prop, impact.strength);
    }
  }

  refundOuch(prop, screen.x, screen.y - 42);
  // Phase 09: a valid hit on the stall trolley sets it rolling along the
  // contact direction; the Ouch refund above is the existing one, once.
  if (urbanCart) urbanCart.onHit(prop, part, speed, simTime);
  // Phase 10: the springy pool target answers a real hit on the ball or the bell
  if (krakenExit) krakenExit.onHit(prop, part, speed, simTime);
  // Phase 11: the sprung luggage scale answers one real hit on the Big
  // Coaster platform edge; it locks itself until the flyer has left.
  if (lastSeat) lastSeat.onHit(prop, part, speed, simTime);

  if (prop.explosive && prop.armed) {
    explode(prop);
  }

  checkNamedCombos(screen);
}

/** A stamped word on the props worth showing off: SPLOOSH off a hydrant, TIMBER
 *  off a tree, CRUNCH off a car. One per prop every few seconds, so a long slide
 *  through a pile does not turn the screen into wallpaper. */
function flashWord(prop, speed, screen) {
  const word = CONFIG.flash.words[prop.type];
  if (!word || speed < CONFIG.flash.minSpeed) return;
  if (simTime - (prop.lastFlash || -99) < CONFIG.flash.cooldown) return;
  prop.lastFlash = simTime;
  hud.flash(word[0], screen.x, screen.y - 58, word[1]);
}

/** Hand Ouch back for something that just hit us. The meter refills at any time,
 *  not only on a scored launch: a car, a cyclist, a strolling pedestrian or a
 *  barrel rolling into the body all count. Each object only pays out a few times,
 *  so lying under a passing car is a rescue, not a farm. */
function refundOuch(prop, x, y) {
  const refund = CONFIG.ouch.refundTable[Math.min(prop.hits, CONFIG.ouch.refundTable.length - 1)];
  prop.hits += 1;
  if (refund <= 0 || game.ouch >= CONFIG.ouch.max) return 0;
  const before = game.ouch;
  game.ouch = Math.min(CONFIG.ouch.max, game.ouch + refund);
  hud.setOuch(game.ouch);
  hud.floater(`+${game.ouch - before} OUCH`, x, y, 'refund');
  noteActivity();
  return game.ouch - before;
}

/** Something drove, walked or rolled into us. It hurts, it cancels the out-of-Ouch
 *  countdown, and it tops the meter back up. */
/**
 * Water in the park hands Ouch back the way a passing car does downtown: a hard
 * landing hurts, a gentle one does not, and a cooldown stops a body bobbing in
 * the shallows from farming the meter. There is no drip on a timer: a body that
 * floats does not get its Ouch handed back, it has to hit the water hard.
 */
function refundWaterOuch(fall, at) {
  if (game.state !== 'live' || game.ouch >= CONFIG.ouch.max) return 0;
  if (simTime - game.lastWaterOuch < CONFIG.ouch.waterCooldown) return 0;
  const amount = waterOuch(fall);
  if (!amount) return 0;
  game.lastWaterOuch = simTime;
  const before = game.ouch;
  game.ouch = Math.min(CONFIG.ouch.max, game.ouch + amount);
  hud.setOuch(game.ouch);
  const got = game.ouch - before;
  if (got > 0) {
    const screen = toScreen(at.x, at.y + 0.6, at.z);
    hud.floater(`+${got} OUCH`, screen.x, screen.y - 46, 'refund');
    noteActivity();
  }
  return got;
}

function bumpFrom(prop, speed = 0) {
  if (game.state !== 'live') return;
  const v = prop.prev || { x: 0, y: 0, z: 0 };
  const moving =
    prop.traffic || prop.walk || prop.route || prop.npc
    || Math.hypot(v.x, v.y, v.z) > CONFIG.ouch.bumpMinSpeed;
  // a body thrown into a bench, a sunbed or a bolted-down sign still hit
  // something, even though the thing itself never moved
  if (!moving && speed < CONFIG.ouch.bumpMinSpeed) return;
  if (simTime - prop.lastBump < CONFIG.ouch.bumpCooldown) return;
  prop.lastBump = simTime;
  noteDrag(prop);

  const t = prop.body.translation();
  if (prop.traffic || prop.vehicle) noticeCrowd(t.x, t.z, 'crash', 16, 2.5, t.y + 0.5);
  const screen = toScreen(t.x, t.y + 0.7, t.z);
  const got = refundOuch(prop, screen.x, screen.y - 42);
  noteActivity();
  shake = Math.max(shake, 0.22);
  // The sound is feedback, not a reward: a full Ouch meter must not turn a real
  // contact into a silent one. The prop's own bump cooldown still protects the
  // mix from a body resting against it.
  audio.hit(prop.traffic || prop.type === 'npc' ? 'vehicle' : prop.type, {
    strength: 0.55 + Math.min(1.65, speed / 7),
  });
}

/**
 * How hard a contact with the level really was: the part's speed along the
 * contact normal, in m/s. The normal points into the surface, so a slam reads
 * as a real closing speed while a body rolling over the deck, resting against a
 * wall or a limb swinging past the floor reads as zero. The manifold for the
 * pair only exists on the step the contact started, so nothing is invented
 * when it has already gone.
 */
function worldImpactSpeed(heroHandle, otherHandle, v) {
  if (!v) return 0;
  const heroCol = world.getCollider(heroHandle);
  const otherCol = world.getCollider(otherHandle);
  if (!heroCol || !otherCol) return 0;
  let closing = 0;
  world.contactPair(heroCol, otherCol, (manifold, flipped) => {
    if (manifold.numContacts() === 0) return;
    closing = Math.max(closing, manifoldImpactSpeed(v, manifold.normal(), flipped));
  });
  return closing;
}

/**
 * The map itself answers: thrown into a wall, a kiosk, a tower leg or the deck,
 * the body gets Ouch back. Only a genuine slam along the contact normal pays
 * (see worldImpactSpeed), and only once per cooldown, so a body lying on or
 * rolling across the scenery cannot refill the meter.
 */
let worldBumpAt = -99;
function bumpFromWorld(part, closing = 0) {
  if (game.state !== 'live' || !part) return 0;
  const refund = worldSlamRefund({ closing, now: simTime, lastAt: worldBumpAt });
  if (!refund) return 0;
  worldBumpAt = simTime;
  // a real slam is activity even when the meter is already full
  noteActivity();
  if (game.ouch >= CONFIG.ouch.max) return 0;
  const before = game.ouch;
  game.ouch = Math.min(CONFIG.ouch.max, game.ouch + refund);
  hud.setOuch(game.ouch);
  const at = part.body.translation();
  const screen = toScreen(at.x, at.y + 0.35, at.z);
  hud.floater(`+${game.ouch - before} OUCH`, screen.x, screen.y - 42, 'refund');
  noteActivity();
  shake = Math.max(shake, 0.18);
  return game.ouch - before;
}

/** A knocked-over bystander landing on the body: same deal. */
function bumpFromNpc(npc) {
  if (game.state !== 'live') return;
  if (simTime - npc.lastBump < CONFIG.ouch.bumpCooldown) return;
  npc.lastBump = simTime;
  const p = npc.rig.pelvisPos();
  const screen = toScreen(p.x, p.y + 0.6, p.z);
  const got = refundOuch(npc, screen.x, screen.y - 42);
  noteActivity();
  shake = Math.max(shake, 0.25);
  // A bystander landing on the body is a collision whether or not the meter has
  // room to pay for it, so the yelp and the meaty thud always play.
  audio.hit('npc', { gender: npc.identity?.style?.gender });
}

/* ---------------------------------------------------------------- critters */

/** The body just slammed a dog or a cat: punt the little ragdoll and pay for it. */
function hitCritter(critter, part) {
  if (simTime - critter.lastHit < 0.4) return;
  critter.lastHit = simTime;
  noteActivity();
  game.lastChainHit = simTime;
  const v = part.body.linvel();

  if (critter.loose) {
    // already flailing: a nudge, but no second payout for the same animal
    critter.bodies.get('torso').applyImpulse({ x: v.x * 0.5, y: 1.4, z: v.z * 0.5 }, true);
    return;
  }

  const t = part.body.translation();
  noticeCrowd(t.x, t.z, 'crash', 12, 2.2, t.y + 0.3);
  const name = critter.kind === 'dog' ? 'DOG' : 'CAT';
  // notes.animal feeds animalRun; the mission store reads the same event so
  // the animal challenges advance too (the theme park's only animals are birds)
  noteMission('animal');
  addPoints(critter.points);
  const screen = toScreen(t.x, t.y + 0.5, t.z);
  hud.floater(`${name}! +${critter.points}`, screen.x, screen.y, 'combo');
  audio.hit('npc');
  shake = Math.max(shake, 0.16);
  animals.launch(critter, v);
  refundOuch(critter, screen.x, screen.y - 34);
}

/* ------------------------------------------------------------------ birds */

/** A launch went through a bird: feathers, a squawk and a clean skill payout. */
function hitBird(hit) {
  if (simTime - hit.bird.lastHit < 0.5) return;
  hit.bird.lastHit = simTime;
  const points = hit.bird.points;
  // a bird is an animal for the critter challenges and for animalRun
  noteMission('animal');
  addPoints(points);
  const screen = toScreen(hit.x, hit.y + 0.3, hit.z);
  hud.floater(`BIRD! +${points}`, screen.x, screen.y, 'combo');
  hud.pulse(2);
  audio.hit('npc');
  shake = Math.max(shake, 0.12);
  game.lastChainHit = simTime;
  if (debris) {
    // a puff of feathers, not a chunk of the street
    debris.burst(
      { x: hit.x, y: hit.y, z: hit.z },
      { count: 16, size: [0.16, 0.05, 0.16], color: 0xe8edf1, spread: 5.5, up: 4.5, life: 2.4, density: 0.22, bounce: 0.08 }
    );
  }
  if (dust) {
    dust.puff(
      { x: hit.x, y: hit.y, z: hit.z },
      { color: 0xf2f6f9, count: 8, size: 0.45, speed: 3.2, life: 0.7, up: 1.6 }
    );
  }
}

/* ---------------------------------------------------------------- fairies */

/**
 * The flyer clipped a fairy. It counts as a scored beat, so it keeps the combo
 * alive and is multiplied by it, and it feeds the park's named recipes like any
 * other move. The fairy tumbles, bursts in its own colour and comes back on its
 * lane a moment later, so the same target is there for the next throw.
 */
function hitFairy(hit) {
  const at = { x: hit.x, y: hit.y, z: hit.z };
  noteActivity();
  const got = scoreBeat('fairy', hit.points, { at, strength: 0.95 });
  const screen = toScreen(at.x, at.y + 0.4, at.z);
  hud.floater('FAIRY!', screen.x, screen.y - 24, 'combo');
  if (got) hud.notice('FAIRY DUST!');
  audio.fairy();
  shake = Math.max(shake, 0.12);
  // a small magical burst in the fairy's own colour: sparks, a ring, a puff
  if (effects) {
    effects.grit(at, { count: 14, color: hit.color, speed: 3.6, up: 2.8, size: 0.15, life: 0.6 });
    effects.shockwave(at, { radius: 0.45, grow: 1.7, life: 0.34, peak: 0.5, color: hit.color });
  }
  if (dust) {
    dust.puff(at, { color: hit.color, count: 6, size: 0.34, speed: 2.3, life: 0.55, up: 1.4 });
  }
  recordEvent('fairy', { x: at.x, y: at.y, z: at.z, lane: hit.fairy.lane.id });
}

/* ---------------------------------------------------------------- dragon */

/**
 * The flyer hit the dragon. It is the biggest target in the park and the hardest
 * to reach, so it pays the most, keeps the combo alive and feeds the named
 * recipes like any other beat. The dragon tumbles out of the sky on its own and
 * climbs back to its track, so nothing here has to put it back.
 */
function hitDragon(hit) {
  const at = { x: hit.x, y: hit.y, z: hit.z };
  const ember = !!(hit.dragon && hit.dragon.variant === 'ember');
  const voice = ember ? 'ember' : 'green';
  noteActivity();
  const got = scoreBeat('dragon', hit.points, { at, strength: 1.25 });
  const screen = toScreen(at.x, at.y + 1.2, at.z);
  hud.floater(ember ? 'EMBER DRAGON!' : 'DRAGON!', screen.x, screen.y - 24, 'combo');
  if (got) hud.notice(ember ? 'EMBER DRAGON DOWN!' : 'DRAGON DOWN!');
  audio.dragonAt(at, 'hit', voice);
  shake = Math.max(shake, 0.55);
  if (effects) {
    effects.grit(at, { count: 22, color: 0xffb347, speed: 6, up: 4, size: 0.22, life: 0.8 });
    effects.shockwave(at, { radius: 1.2, grow: 3.2, life: 0.5, peak: 0.7, color: 0xffc46a });
  }
  if (dust) {
    dust.puff(at, { color: 0xffd9a0, count: 10, size: 0.6, speed: 3.4, life: 0.8, up: 2.2 });
  }
  recordEvent('dragon', { x: at.x, y: at.y, z: at.z });
}

/* ---------------------------------------------------------------- chimneys */

/** Drop into a chimney mouth and the backdraft fires the body into the sky. */
/** A splash-pad geyser: the park's answer to the street chimneys. */
function fireJet(jet, p) {
  splash({ x: jet.x, z: jet.z }, level.water.yTop, 'GEYSER!', 1.6);
  shake = Math.max(shake, 0.4);
  audio.splash(1.3);
  for (const part of ragdoll.parts) {
    const v = part.body.linvel();
    part.body.setLinvel(
      {
        x: v.x * 0.3 + (Math.random() - 0.5) * 1.6,
        y: jet.power * (0.94 + Math.random() * 0.12),
        z: v.z * 0.3 + (Math.random() - 0.5) * 1.6,
      },
      true,
    );
    part.body.setAngvel(
      { x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6 },
      true,
    );
  }
  noteActivity();
  addPoints(1500);
  const screen = toScreen(jet.x, 1.6, jet.z);
  hud.floater('GEYSER!  +1,500', screen.x, screen.y, 'combo');
}

/**
 * The volcano's chamber. The mountain goes off under the body: fire and rock
 * out of the mouth, a second blast out of the crater, and every part of the
 * body thrown straight up through the hole in the roof.
 */
function volcanoEruption(v, p) {
  if (!eruptionReady(lastEruption, simTime)) return null;
  lastEruption = simTime;
  const centre = { x: v.x, y: v.y, z: v.z };
  spawnBlast(centre, 2.4, { fire: 0xff5a12, core: 0xfff3c4, ring: 0xff8a2a });
  spawnBlast({ x: v.x, y: v.top - 1.6, z: v.z }, 2.1, { fire: 0xff6a1a, core: 0xffe9a8, ring: 0xffb85c });
  if (debris) {
    debris.burst(centre, { count: 18, size: [0.42, 0.3, 0.38], color: 0x4a3a3c, spread: 7, up: 9, life: 9, density: 2.2 });
  }
  if (effects) effects.shatter(centre, { strength: 2.4, color: 0xff8a2a, count: 22 });
  shake = Math.max(shake, 1.2);
  hitStop = CONFIG.impact.freeze;
  audio.boom(1.9);
  hud.pulse(3);

  // out through the crater: recentre on the throat axis and give every part the
  // same upward launch, sized so the body clears the open rim even from ground
  const vy = launchFromCrater(ragdoll, v, p, Math.abs(CONFIG.physics.gravity));
  noteActivity();
  game.impactDone = false;

  // frame the eruption from the side the camera is already on, wide enough to
  // hold the lava crater and the rising flyer in one shot
  let dx = cam.pos.x - v.x;
  let dz = cam.pos.z - v.z;
  let dl = Math.hypot(dx, dz);
  if (dl < 0.01) {
    dx = -Math.cos(cam.yaw);
    dz = -Math.sin(cam.yaw);
    dl = 1;
  }
  specialCam.kind = 'volcano';
  specialCam.until = simTime + 2.0;
  specialCam.x = v.x;
  specialCam.z = v.z;
  specialCam.top = v.top;
  specialCam.dirX = dx / dl;
  specialCam.dirZ = dz / dl;
  // cut straight to the wide side view that holds the crater and the flyer
  {
    const q = ragdoll.pelvisPos();
    const midY = (q.y + v.top - 2) * 0.5;
    cam.pos.set(v.x + specialCam.dirX * 23, Math.max(v.top + 4, midY + 5), v.z + specialCam.dirZ * 23);
    cam.look.set((q.x + v.x) * 0.5, midY, (q.z + v.z) * 0.5);
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);
    camera.updateMatrixWorld(true);
  }

  // the crates at the mouth go off with it
  chainNearbyExplosives(null, centre, 0, 16);

  scoreBeat('volcano', ERUPTION.bonus, { at: { x: v.x, y: v.top, z: v.z }, strength: 1.8 });
  const screen = toScreen(v.x, v.top, v.z);
  hud.floater(`VOLCANO ERUPTION!  +${ERUPTION.bonus.toLocaleString('en-US')}`, screen.x, screen.y, 'combo');
  hud.notice({ text: 'ERUPTION!', tone: 'massive' });
  return vy > 0;
}

function updateChimneys() {
  if (IS_PARK || game.state !== 'live' || !chimneys.length) return;
  const p = ragdoll.pelvisPos();
  for (const c of chimneys) {
    if (c.used) continue;
    if (Math.abs(p.x - c.x) > CONFIG.chimney.reach) continue;
    if (Math.abs(p.z - c.z) > CONFIG.chimney.reach) continue;
    if (p.y < c.top - CONFIG.chimney.depth || p.y > c.top + 0.5) continue;
    fireChimney(c, p);
    return;
  }
}

function fireChimney(c, p) {
  c.used = true;

  spawnBlast({ x: c.x, y: c.top, z: c.z }, 1.7);
  shake = CONFIG.explosion.shake * 1.35;
  hitStop = CONFIG.impact.freeze;
  audio.boom(1.5);

  // brick and soot out of the mouth
  debris.burst({ x: c.x, y: c.top, z: c.z }, { count: 12, size: [0.24, 0.13, 0.16], color: 0x8a4a38, spread: 4.6, up: 6, life: 7, density: 2.1 });
  debris.burst({ x: c.x, y: c.top, z: c.z }, { count: 8, size: [0.2, 0.2, 0.2], color: 0x23201d, spread: 3.2, up: 4, life: 6, density: 0.7 });

  // and the body straight up
  const up = CONFIG.chimney.blast * (0.92 + Math.random() * 0.18);
  for (const part of ragdoll.parts) {
    const v = part.body.linvel();
    part.body.setLinvel(
      {
        x: v.x * 0.25 + (Math.random() - 0.5) * CONFIG.chimney.side,
        y: up,
        z: v.z * 0.25 + (Math.random() - 0.5) * CONFIG.chimney.side,
      },
      true
    );
    part.body.setAngvel(
      { x: (Math.random() - 0.5) * 7, y: (Math.random() - 0.5) * 7, z: (Math.random() - 0.5) * 7 },
      true
    );
  }

  addPoints(SCORE.chimneyBlast);
  noteActivity();
  const screen = toScreen(c.x, c.top + 1.2, c.z);
  hud.floater(`CHIMNEY BLAST!  +${SCORE.chimneyBlast}`, screen.x, screen.y, 'combo');
  refundOuch(c, screen.x, screen.y - 42);
}

/* --------------------------------------------------------------- hotel roof */

/** Is this point inside the deep pool opening? */
function inHotelPool(p) {
  const pool = HOTEL.pool;
  return (
    p.x > pool.x - pool.halfW && p.x < pool.x + pool.halfW &&
    p.z > pool.z - pool.halfD && p.z < pool.z + pool.halfD &&
    p.y > pool.bottom - 0.6 && p.y < pool.surface + 0.9
  );
}

/** The hotel roof is a real place in the level: the pool catches a landing with
 *  a splash, and the service door drops the body into the lobby chute. */
function updateHotel(dt) {
  if (!IS_STREET) return;
  // A ride caught by the end of a run still has to put the body back into the
  // world, or the flyer would be left inside the building for good.
  if (game.state !== 'live') {
    if (hotelExpress.phase !== 'idle') ejectHotelExpress();
    return;
  }
  const p = ragdoll.pelvisPos();
  updateHotelExpress(dt, p);
  const pool = HOTEL.pool;
  const inPool = inHotelPool(p);
  if (inPool && p.y < pool.surface + 0.25 && simTime - lastPoolSplash > 0.8) {
    const v = ragdoll.pelvisLinvel();
    if (v.y < -0.7 || p.y < pool.surface + 0.2) {
      lastPoolSplash = simTime;
      splash(p, pool.surface, 'POOL!');
      dust.puff(
        { x: p.x, y: pool.surface + 0.05, z: p.z },
        { color: 0xcceff7, count: 11, size: 0.42, speed: 2.4, life: 0.6 }
      );
      if (effects) effects.impact({ x: p.x, y: pool.surface, z: p.z }, { rank: 1, strength: 1, color: 0x9edbea });
    }
  }

  const d = HOTEL.roofDoor;
  const atDoor =
    Math.abs(p.x - d.x) < d.hx && Math.abs(p.z - d.z) < d.hz &&
    p.y > d.y - d.hy && p.y < d.y + d.hy;
  if (atDoor && simTime - lastHotelChute > 1.2) {
    lastHotelChute = simTime;
    const entrance = HOTEL.entrance;
    // a puff of lobby air at the roof door, then the body reappears in the
    // entrance and is fired out under the canopy into the square
    dust.puff(
      { x: d.x, y: d.y - 0.55, z: d.z },
      { color: 0xd6e4e8, count: 9, size: 0.34, speed: 1.9, life: 0.45 }
    );
    ragdoll.hold(entrance, 0);
    ragdoll.launch({ x: 0, y: 0.42, z: 1 }, 16, 8);
    // the chute drops the body onto the express trigger: a short cooldown keeps
    // a lucky first bounce from sending it straight back up
    hotelExpress.cool = simTime + 0.8;
    game.state = 'live';
    game.impactDone = false;
    game.restTimer = 0;
    noteActivity();
    launchBlend = CONFIG.camera.launchLerpTime;
    fovKick = 1;
    shake = Math.max(shake, 0.32);
    snapCamera();
    audio.whoosh();
    dust.puff(
      { x: entrance.x, y: 0.5, z: entrance.z + 0.35 },
      { color: 0xd8cbb5, count: 13, size: 0.52, speed: 3.2, life: 0.65 }
    );
    if (effects) effects.impact({ x: entrance.x, y: 1.0, z: entrance.z }, { rank: 2, strength: 1.4, color: 0xe0c47d });
    const screen = toScreen(entrance.x, 1.8, entrance.z);
    hud.floater('ROOF CHUTE!', screen.x, screen.y, 'combo');
  }
}

/**
 * The lobby entrance: a body that rolls onto the carpet is checked in, carried
 * back into the dark lobby and fired out of the vent above the parapet.
 *
 * `in` draws it onto the threshold, `sink` slides it back through the open doors
 * and out of sight, and `wind` is the half second the vent charges. The hold is
 * the only part that writes a transform; the launch that ends it hands every
 * part back to the solver at once.
 */
function updateHotelExpress(dt, p) {
  const hx = hotelExpress;
  const D = HOTEL.lobbyDoor;
  if (!hotelDoorLeaves) {
    hotelDoorLeaves = ['hotelDoorL', 'hotelDoorR']
      .map((name) => scene.getObjectByName(name))
      .filter(Boolean);
  }
  // The doors open for a body that walks onto the carpet and stay open for the
  // whole ride, so the entrance says what it does before it does it.
  const near = Math.abs(p.x - D.x) < 3.6 && Math.abs(p.z - D.z) < 4.4 && p.y < 3.4;
  const wantOpen = hx.phase !== 'idle' || near ? 1 : 0;
  hx.open += (wantOpen - hx.open) * Math.min(1, dt * 6);
  for (const leaf of hotelDoorLeaves) {
    // the leaf knows how far it has to slide: the door was widened, and the ride
    // must open it all the way without a second number to keep in step
    const slide = leaf.userData.slide || 0.98;
    leaf.position.x = leaf.userData.homeX + leaf.userData.side * slide * hx.open;
  }

  if (hx.phase === 'idle') {
    if (simTime < hx.cool || dt <= 0) return;
    const v = ragdoll.pelvisLinvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    // A body that rolls onto the carpet goes in, even at a fair clip; one that
    // is crossing the square on a launch does not, so a fast flight can never be
    // caught on its way past the hotel (the roof chute leaves at 16 m/s).
    const onCarpet =
      Math.abs(p.x - D.x) < D.hx && Math.abs(p.z - D.z) < D.hz &&
      p.y > -0.6 && p.y < D.y + D.hy && speed < 9;
    if (!onCarpet) return;
    hx.phase = 'in';
    hx.t = 0;
    hx.puffed = false;
    hx.from = { x: p.x, y: Math.max(0.35, p.y), z: p.z };
    // frozen as it lies: a body that rolls in on its back is carried in on its
    // back, not stood up in one frame
    ragdoll.freeze();
    audio.whoosh();
    dust.puff(
      { x: D.x, y: 0.4, z: D.z + 1.0 },
      { color: 0xd8cbb5, count: 10, size: 0.45, speed: 2.4, life: 0.55 }
    );
    const screen = toScreen(D.x, 2.2, D.z + 1.2);
    hud.floater('CHECK IN!', screen.x, screen.y, 'combo');
    return;
  }

  hx.t += dt;
  // the ride owns the body, so the rest clock must not end the run under it
  game.restTimer = 0;
  if (hx.phase === 'in') {
    const k = Math.min(1, hx.t / 0.34);
    const e = k * k * (3 - 2 * k);
    ragdoll.carryTo({
      x: hx.from.x + (D.x - hx.from.x) * e,
      y: hx.from.y + (1.05 - hx.from.y) * e,
      z: hx.from.z + (D.z + 0.45 - hx.from.z) * e,
    });
    if (k >= 1) {
      hx.phase = 'sink';
      hx.t = 0;
    }
    return;
  }
  if (hx.phase === 'sink') {
    // back through the open doors and into the dark lobby: the tower hides the
    // body from here on, so nothing is drawn through a wall
    const k = Math.min(1, hx.t / 0.46);
    ragdoll.carryTo({ x: D.x, y: 1.05, z: D.z + 0.45 - 2.4 * k });
    if (k >= 1) {
      hx.phase = 'wind';
      hx.t = 0;
      audio.launcherClank(0.55);
      shake = Math.max(shake, 0.14);
    }
    return;
  }
  // wind: the vent charges while the body is out of sight. All that shows is the
  // rumble and a puff at the mouth, then the launch.
  if (!hx.puffed) {
    hx.puffed = true;
    const V = HOTEL.roofVent;
    dust.puff(
      { x: V.x, y: V.y, z: V.z + 0.2 },
      { color: 0xd6e4e8, count: 12, size: 0.4, speed: 3.2, life: 0.5 }
    );
    shake = Math.max(shake, 0.1);
  }
  if (hx.t >= 0.5) ejectHotelExpress();
}

/** The vent lets go: the body is placed outside the mouth and thrown at the
 *  square, clear of the facade, with the camera snapped to follow it. */
function ejectHotelExpress() {
  const hx = hotelExpress;
  const V = HOTEL.roofVent;
  // the frozen body is carried to the mouth in the pose it arrived in, then the
  // launch hands every part back to the solver with the same push
  ragdoll.carryTo({ x: V.x, y: V.y, z: V.z });
  ragdoll.launch(HOTEL.launchDir, HOTEL.launchSpeed, 9);
  game.impactDone = false;
  game.restTimer = 0;
  noteActivity();
  launchBlend = CONFIG.camera.launchLerpTime;
  fovKick = 1;
  shake = Math.max(shake, 0.46);
  snapCamera();
  audio.launch(0.85);
  audio.whoosh();
  dust.puff(
    { x: V.x, y: V.y, z: V.z + 0.2 },
    { color: 0xd8cbb5, count: 18, size: 0.55, speed: 4.4, life: 0.7 }
  );
  dust.puff(
    { x: V.x, y: V.y + 0.7, z: V.z + 1.3 },
    { color: 0xe8f1f4, count: 10, size: 0.4, speed: 2.6, life: 0.5 }
  );
  if (effects) effects.impact({ x: V.x, y: V.y, z: V.z }, { rank: 3, strength: 1.8, color: 0xe0c47d });
  const screen = toScreen(V.x, V.y + 1, V.z + 1);
  hud.floater('ROOFTOP EXPRESS!', screen.x, screen.y, 'combo');
  hx.phase = 'idle';
  hx.t = 0;
  hx.cool = simTime + 3;
  hx.puffed = false;
}

/* -------------------------------------------------------------------- drag */

/** A vehicle that stays on the body — shovelling it down the road, dragging it on
 *  the bonnet — keeps paying while the contact lasts. */
function noteDrag(prop) {
  if (game.state !== 'live') return;
  // Phase 3: only a real traffic contact by an active, dry body pays drag
  // points. Water current and river floats never can, even if a prop is tagged.
  if (!canScoreDrag(prop, { idle: game.scoringIdle, inWater: !!inWaterBody() })) return;
  if (game.dragId !== prop.id) {
    game.dragId = prop.id;
    game.dragCount = 0;
    game.dragNext = simTime + 0.6;
  }
  game.dragUntil = simTime + 0.5;
}

function updateDrag() {
  if (!game.dragId) return;
  // no points after the run has ended, nor in any idle or water state
  if (game.state !== 'live' || game.scoringIdle || inWaterBody()) {
    game.dragId = null;
    game.dragCount = 0;
    return;
  }
  if (simTime > game.dragUntil) {
    game.dragId = null;
    game.dragCount = 0;
    return;
  }
  if (simTime < game.dragNext) return;
  game.dragNext = simTime + SCORE.dragStep;
  game.dragCount += 1;
  const points = SCORE.dragPoints * game.dragCount;
  addPoints(points);
  noteActivity();
  const p = ragdoll.pelvisPos();
  const screen = toScreen(p.x, p.y + 0.6, p.z);
  hud.floater(`DRAGGED x${game.dragCount} +${points}`, screen.x, screen.y - 60, 'combo');
}

// Phase 12: which coaster (if any) is carrying the flyer right now, for the
// recorded ride-board and ride-exit markers.
let replayRiding = null;

/** Release any coaster seat ownership without changing the ride clock. */
function clearRideOwnership() {
  if (level && level.rides && level.rides.clearOwnership) level.rides.clearOwnership('player');
  if (lastSeat) lastSeat.release('player');
  replayRiding = null;
}

/** A landing in a ride: a teacup at the fair pays once, then spins harder. */
function checkRideSeats() {
  if (game.state !== 'live' || !level.rides || !level.rides.takeSeat) return;
  const p = ragdoll.pelvisPos();
  // Phase 12: record the moving coaster car taking and letting go of the
  // flyer, with stable ids and timestamps, so the replay can show that exit.
  let ridingNow = null;
  if (level.rides.coasters) {
    for (const c of level.rides.coasters) {
      const o = c.occupant ? c.occupant('player') : null;
      if (o) {
        ridingNow = { ride: o.ride || c.name || 'COASTER', car: o.car, seat: o.seat };
        break;
      }
    }
  }
  if (replayRiding && !ridingNow) {
    recordEvent('seat', {
      id: 'ride-exit',
      ride: replayRiding.ride,
      kind: 'coaster',
      car: replayRiding.car,
      seat: replayRiding.seat,
      x: +p.x.toFixed(2),
      y: +p.y.toFixed(2),
      z: +p.z.toFixed(2),
    });
    replayRiding = null;
  } else if (ridingNow && (!replayRiding || replayRiding.ride !== ridingNow.ride || replayRiding.car !== ridingNow.car)) {
    replayRiding = ridingNow;
    recordEvent('seat', {
      id: 'ride-board',
      ride: ridingNow.ride,
      kind: 'coaster',
      car: ridingNow.car,
      seat: ridingNow.seat,
      x: +p.x.toFixed(2),
      y: +p.y.toFixed(2),
      z: +p.z.toFixed(2),
    });
  }
  const seat = level.rides.takeSeat(p, 'player');
  if (!seat) return;
  const gondola = seat.kind === 'ferris';
  const train = seat.kind === 'train';
  const coaster = seat.kind === 'coaster';
  const points = coaster ? SCORE.coaster
    : gondola ? SCORE.ferris : train ? SCORE.train : SCORE.teacup;
  const got = scorer.beat({ time: simTime, points, strength: 1.2 });
  addPoints(got.points);
  level.rides.hit(seat);
  const screen = toScreen(seat.x, seat.y + 1.8, seat.z);
  const label = coaster ? (seat.name || 'COASTER')
    : gondola ? 'GONDOLA' : train ? 'PARK EXPRESS' : 'TEACUP';
  hud.floater(`${label}! +${got.points}`, screen.x, screen.y, 'combo');
  // a rider on the train needs to know the way out before the line carries them off
  if (train) hud.notice({ text: 'OUCH THE KEG TO BAIL OUT', tone: 'combo' });
  audio.hit('break');
}

/** The way off the park express: the keg goes up and the rider leaves by air. */
function trainEscape(p) {
  const at = level.train.blow() || { x: p.x, y: p.y + 1, z: p.z };
  spawnBlast(at, 1.2, { fire: 0xffb03a, core: 0xfff0c0, ring: 0xffd07a, light: 0xffc070 });
  // up and out of the open carriage, so the flight starts above the roof line
  ragdoll.nudge(0, 0, 5.5, 12.5);
  const got = scorer.beat({ time: simTime, points: SCORE.trainEscape, strength: 1.3 });
  addPoints(got.points);
  const screen = toScreen(at.x, at.y + 1.4, at.z);
  hud.floater(`TRAIN ESCAPE! +${got.points}`, screen.x, screen.y, 'combo');
  hud.notice({ text: 'TRAIN ESCAPE!', tone: 'combo' });
  shake = Math.max(shake, 0.6);
  audio.hit('break');
}

/** The open bed of a pickup is a bonus seat: land in one and it pays. */
function checkTruckBeds() {
  if (game.state !== 'live') return;
  const p = ragdoll.pelvisPos();
  for (const prop of level.props) {
    const bed = prop.bed;
    if (!bed || prop.bedUsed) continue;
    const t = prop.body.translation();
    const yaw = yawOf(prop.body.rotation());
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const dx = p.x - t.x;
    const dz = p.z - t.z;
    const lx = dx * cos + dz * sin;
    const lz = -dx * sin + dz * cos;
    const ly = p.y - t.y;
    if (lx < bed.x0 || lx > bed.x1) continue;
    if (Math.abs(lz) > bed.z) continue;
    if (ly < bed.y0 || ly > bed.y1) continue;
    prop.bedUsed = true;
    addPoints(SCORE.truckBed);
    const screen = toScreen(t.x, t.y + 1.6, t.z);
    hud.floater(`TRUCK BED! +${SCORE.truckBed}`, screen.x, screen.y, 'combo');
    audio.hit('vehicle');
  }
}

/* ---------------------------------------------------------------- cyclists */

/** One parked ragdoll per cyclist, hidden until they get knocked off. */
function initBikeRigs() {
  for (const prop of level.props) {
    if (prop.type !== 'bike') continue;
    const rig = createRagdoll(RAPIER, world, CONFIG, NPC_RAGDOLL_GROUP, { segments: false });
    const identity = npcIdentity(100 + bikeRigs.length);
    const meshes = buildNpcVisual(rig.parts, identity);
    for (const mesh of meshes.values()) {
      scene.add(mesh);
      mesh.visible = true;
    }
    rig.park({ x: 0, y: -70, z: 0 }, 0);
    bikeRigs.push({ prop, rig, meshes, identity, active: false });
  }
}

/** A hit lands on a cyclist: the rider is thrown off as a real ragdoll and the
 *  bike sheds itself in pieces. */
function knockBiker(prop, part, screen) {
  const entry = bikeRigs.find((b) => b.prop === prop);
  if (!entry || entry.active) return;
  entry.active = true;
  prop.wrecked = true;
  noteMission('rider');

  const t = prop.body.translation();
  recordEvent('biker', { x: t.x, y: t.y, z: t.z });
  creditDestroy(prop, 1, { x: t.x, y: t.y + 1.1, z: t.z });
  const yaw = yawOf(prop.body.rotation());
  const v = part.body.linvel();
  entry.rig.place({ x: t.x, y: 0.9, z: t.z }, 0, yaw);
  entry.rig.setDynamic();
  entry.rig.pushAir(v.x * 0.55 + 1.0, 2.6 + Math.min(2.2, Math.abs(v.y) * 0.25), v.z * 0.55);
  for (const mesh of entry.meshes.values()) mesh.visible = true;

  // the frame first, then the wheels
  debris.burst({ x: t.x, y: t.y, z: t.z }, { count: 9, size: [0.36, 0.07, 0.07], color: prop.color, spread: 5.4, life: 7, density: 2.4 });
  debris.burst({ x: t.x, y: t.y, z: t.z }, { count: 4, size: [0.3, 0.3, 0.06], color: 0x1b1d21, spread: 3.4, life: 7, density: 1.8 });

  const mesh = propMeshes.get(prop.id);
  if (mesh) mesh.visible = false;
  prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  prop.body.setTranslation({ x: t.x, y: -70, z: t.z }, true);

  addPoints(SCORE.bikerBonus);
  hud.floater(`BIKER OFF! +${SCORE.bikerBonus}`, screen.x, screen.y - 34, 'combo');
}

function resetBikeRigs() {
  for (const entry of bikeRigs) {
    entry.active = false;
    entry.prop.wrecked = false;
    entry.rig.park({ x: 0, y: -70, z: 0 }, 0);
    // the anatomical rider is part of the bike now, not just its crash dummy
    for (const mesh of entry.meshes.values()) mesh.visible = true;
  }
}

/* ---------------------------------------------------------------- bystanders */

// pelvis height that puts the standing ragdoll's shoes on the ground
const NPC_STAND_Y = 0.87;
const NPC_SIT_Y = 0.63;

/**
 * Where a browser's pose is built from. Most of them are on the deck, at a fixed
 * height; a swimmer is built from their water line, a rider from the flume they
 * are on, and a slide guard from the perch they stand on.
 */
function npcPoseY(prop) {
  if (!prop) return NPC_STAND_Y;
  if (prop.water != null) return npcPelvisY(prop);
  if (prop.slide) return prop.body.translation().y + 0.06;
  if (prop.poseY != null) return prop.poseY;
  return npcPelvisY(prop);
}

/**
 * How high a browser's pelvis sits. On the deck that is a fixed height; in the
 * water it comes from the water line, so a swimmer sits in the pool at chest
 * depth instead of standing on an invisible floor under it.
 */
const npcPelvisY = (prop) => {
  if (prop && prop.water != null) {
    if (prop.riverFloat) return prop.water - 0.1;    // lying back on the surface
    if (prop.lap) return prop.water - 0.14;          // body flat along the surface
    return prop.water - 0.5;                         // treading at chest depth
  }
  return prop && prop.sit ? NPC_SIT_Y : NPC_STAND_Y;
};

/** A recent bang is shared by the whole crowd. */
function scareCrowd(x, z, radius = 14, duration = 6) {
  crowdAlarm.x = x;
  crowdAlarm.z = z;
  crowdAlarm.radius = radius;
  crowdAlarm.until = Math.max(crowdAlarm.until, simTime + duration);
  noticeCrowd(x, z, 'danger', radius, duration + 1.2);
}

/** Draw nearby eyes to a specific point without making everyone flee. */
function noticeCrowd(x, z, kind = 'crash', radius = 16, duration = 2.6, y = 1) {
  crowdFocus.x = x;
  crowdFocus.y = y;
  crowdFocus.z = z;
  crowdFocus.kind = kind;
  crowdFocus.radius = Math.max(crowdFocus.radius, radius);
  crowdFocus.until = Math.max(crowdFocus.until, simTime + duration);
  crowdFocus.serial += 1;
}

/**
 * The park's costume characters. The suit and the big head hang on the same
 * ragdoll the visitor beside them uses, so a hit throws the whole costume and the
 * crowd, the scoring and the reset all keep working untouched.
 */
function dressMascot(meshes, kind) {
  const head = meshes.get('head');
  const pelvis = meshes.get('pelvis');
  const stage = pelvis && pelvis.children[0];
  if (!head) return;
  // a mascot suit carries some of its own light: at night a plain Lambert suit
  // reads as a brown box, and the whole point of a mascot is that it is bright
  const paint = (c) => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.3 });
  const SUITS = {
    bunny: { fur: 0xf7f2ea, trim: 0xffb0c7, belly: 0xfffaf4 },
    cow: { fur: 0xf2efe6, trim: 0x24242a, belly: 0xffd9c4 },
    wasp: { fur: 0xffcb2e, trim: 0x26262c, belly: 0xffe28a },
    elf: { fur: 0x3fa05a, trim: 0xd42b3b, belly: 0x8fe0a0 },
  };
  const suit = SUITS[kind] || SUITS.bunny;
  const fur = paint(suit.fur);
  const trim = paint(suit.trim);
  const dark = paint(0x14161a);
  const white = paint(0xf8f8f8);
  const gold = paint(0xffd75e);

  // ---- the padded body: wide, round and taller than the person inside it ----
  if (stage) {
    // the chest stays narrow so the padded arms hang clear of it, and the round
    // shoulder pads above it carry the width: a suit, not a crate
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.6, 0.48), fur);
    torso.position.set(0, 0.12, 0);
    stage.add(torso);
    // round shoulders and a round belly, so the suit is a soft shape, not a box
    for (const sx of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), fur);
      shoulder.position.set(sx * 0.27, 0.34, 0);
      stage.add(shoulder);
    }
    const gut = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), paint(suit.belly));
    gut.position.set(0, -0.02, 0.17);
    gut.scale.set(1.05, 1, 0.45);
    stage.add(gut);
    // a fluffy collar where the head meets the suit
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.1, 8, 18), fur);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0.46, 0);
    stage.add(collar);
    if (kind === 'wasp') {
      // black bands round the suit, so it is a wasp and not a bee
      for (const y of [0.32, 0, -0.3]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.5), trim);
        band.position.set(0, y, 0);
        stage.add(band);
      }
      // two soft wings standing out of the back
      for (const sx of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 9), paint(suit.belly));
        wing.position.set(sx * 0.3, 0.44, -0.34);
        wing.scale.set(1, 0.5, 0.42);
        wing.rotation.set(0.3, sx * 0.55, sx * 0.45);
        stage.add(wing);
      }
    }
    if (kind === 'bunny') {
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.16, 9, 7), white);
      tail.position.set(0, -0.22, -0.34);
      stage.add(tail);
    }
    if (kind === 'elf') {
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.51), trim);
      belt.position.set(0, -0.2, 0);
      stage.add(belt);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.13, 0.04), gold);
      buckle.position.set(0, -0.2, 0.26);
      stage.add(buckle);
    }
    if (kind === 'cow') {
      // a patch of hide on the chest, and a bell on its strap
      const patch = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.06), trim);
      patch.position.set(0.12, 0.24, 0.25);
      stage.add(patch);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), gold);
      bell.position.set(0, 0.42, 0.23);
      stage.add(bell);
    }
  }

  // ---- thick costume limbs: sleeves, gloves and boots over the thin body ----
  // the person inside wears the suit too: every limb takes the suit's colour, so
  // no bare hands or tights show through a costume, and the arms read as sleeves
  // with big white gloves on the ends
  const recolour = (name, mat) => {
    const part = meshes.get(name);
    if (part) part.traverse((o) => { if (o.isMesh) o.material = mat; });
  };
  for (const [upper, lower, thigh, shinName] of [
    ['armUL', 'armLL', 'thighL', 'shinL'],
    ['armUR', 'armLR', 'thighR', 'shinR'],
  ]) {
    recolour(thigh, fur);
    recolour(shinName, fur);
    recolour(upper, fur);
    recolour(lower, fur);
    // stubby, padded legs: the limb grows sideways, so the costume reads as a toy
    for (const name of [thigh, shinName]) {
      const part = meshes.get(name);
      if (part) part.scale.set(1.5, 1, 1.5);
    }
    const arm = meshes.get(upper);
    if (arm) {
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.32, 10), fur);
      sleeve.position.set(0, -0.14, 0);
      arm.add(sleeve);
    }
    const hand = meshes.get(lower);
    if (hand) {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), white);
      glove.position.set(0, -0.26, 0);
      hand.add(glove);
    }
    const leg = meshes.get(shinName);
    if (leg) {
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.17, 0.36), trim);
      boot.position.set(0, -0.22, 0.05);
      leg.add(boot);
    }
  }

  // ---- the big head: nearly as wide as the shoulders ----
  const face = new THREE.Group();
  face.position.set(0, 0.3, 0);
  head.add(face);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 16), fur);
  face.add(ball);
  // the costume neck, so the head is never a ball stuck on a box
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.5, 12), fur);
  neck.position.set(0, -0.42, 0);
  face.add(neck);
  // huge eyes with a glint, sitting proud of the ball
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), white);
    eye.position.set(sx * 0.17, 0.12, 0.38);
    face.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), dark);
    pupil.position.set(sx * 0.19, 0.12, 0.465);
    face.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.019, 6, 5), white);
    glint.position.set(sx * 0.21, 0.155, 0.5);
    face.add(glint);
    // a heavy brow, the cartoon's whole expression lives here
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.038, 0.05), dark);
    brow.position.set(sx * 0.17, 0.26, 0.385);
    brow.rotation.z = sx * -0.18;
    face.add(brow);
  }
  // a wide grin, so the face does not read as blank from a distance
  const grin = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 8, 20, Math.PI), dark);
  grin.position.set(0, -0.13, 0.4);
  grin.rotation.set(0.18, 0, Math.PI);
  face.add(grin);

  if (kind === 'bunny') {
    // two long ears, pink inside, and a pair of buck teeth
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.5, 4, 9), fur);
      ear.position.set(sx * 0.19, 0.52, -0.02);
      ear.rotation.set(-0.12, 0, sx * 0.17);
      face.add(ear);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.42, 0.03), paint(suit.trim));
      inner.position.set(sx * 0.2, 0.52, 0.06);
      inner.rotation.set(-0.12, 0, sx * 0.17);
      face.add(inner);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.075, 9, 7), paint(suit.trim));
    nose.position.set(0, -0.05, 0.45);
    face.add(nose);
    for (const sx of [-1, 1]) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.03), white);
      tooth.position.set(sx * 0.037, -0.2, 0.43);
      face.add(tooth);
    }
  } else if (kind === 'cow') {
    // a wide pale muzzle, two horns and two flat ears
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.3, 0.26), paint(0xffd9c4));
    muzzle.position.set(0, -0.15, 0.36);
    face.add(muzzle);
    for (const sx of [-1, 1]) {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.035, 7, 6), dark);
      nostril.position.set(sx * 0.12, -0.12, 0.5);
      face.add(nostril);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 8), white);
      horn.position.set(sx * 0.31, 0.4, 0.03);
      horn.rotation.z = sx * -0.5;
      face.add(horn);
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.15), fur);
      ear.position.set(sx * 0.46, 0.14, 0.0);
      ear.rotation.z = sx * 0.25;
      face.add(ear);
    }
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), trim);
    spot.position.set(-0.2, 0.2, 0.33);
    spot.scale.set(1, 1, 0.35);
    face.add(spot);
  } else if (kind === 'wasp') {
    // two huge eyes, two antennae, and a stinger under the chin
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), dark);
      eye.position.set(sx * 0.19, 0.1, 0.34);
      face.add(eye);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), white);
      shine.position.set(sx * 0.23, 0.18, 0.44);
      face.add(shine);
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 6), trim);
      stalk.position.set(sx * 0.15, 0.5, 0.12);
      stalk.rotation.set(-0.4, 0, sx * 0.45);
      face.add(stalk);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), trim);
      tip.position.set(sx * 0.28, 0.63, 0.18);
      face.add(tip);
    }
    const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 7), trim);
    stinger.position.set(0, -0.4, 0.12);
    face.add(stinger);
  } else if (kind === 'elf') {
    // a tall floppy hat with a bell, pointy ears and a white beard
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.09, 16), paint(0xf4f1ea));
    brim.position.set(0, 0.44, 0);
    face.add(brim);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.33, 0.74, 12), paint(suit.trim));
    hat.position.set(0, 0.82, -0.02);
    hat.rotation.z = 0.16;
    face.add(hat);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.09, 9, 7), white);
    pom.position.set(-0.18, 1.19, -0.02);
    face.add(pom);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 7), paint(0xe8b98f));
      ear.position.set(sx * 0.42, 0.04, 0.0);
      ear.rotation.z = sx * -1.15;
      face.add(ear);
    }
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.52, 9), white);
    beard.position.set(0, -0.4, 0.22);
    beard.rotation.x = Math.PI - 0.12;
    face.add(beard);
  }
}

/** Attach the small, non-physical props that make an activity readable. */
function addCitizenGear(meshes, gear) {
  const added = [];
  if (!gear) return added;
  const root = meshes.get('pelvis');
  const stage = root && root.children[0];
  if (!stage) return;
  if (gear === 'skate') {
    const deckMat = new THREE.MeshLambertMaterial({ color: 0x8a4f2a });
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x1b1d20 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.045, 0.72), deckMat);
    deck.position.set(0, -0.86, 0);
    stage.add(deck);
    added.push(deck);
    for (const z of [-0.24, 0.24]) {
      for (const x of [-0.085, 0.085]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 8), wheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, -0.9, z);
        stage.add(wheel);
        added.push(wheel);
      }
    }
  } else if (gear === 'dog') {
    const fur = new THREE.MeshLambertMaterial({ color: 0x8a5a2b });
    const dark = new THREE.MeshLambertMaterial({ color: 0x2a2019 });
    const dog = new THREE.Group();
    dog.position.set(0, -0.8, 0.58);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.48), fur);
    body.position.y = 0.15;
    dog.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.2), fur);
    head.position.set(0, 0.26, 0.27);
    dog.add(head);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.13), dark);
    muzzle.position.set(0, 0.22, 0.41);
    dog.add(muzzle);
    for (const x of [-0.08, 0.08]) {
      for (const z of [-0.15, 0.15]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.055), dark);
        leg.position.set(x, 0.015, z);
        dog.add(leg);
      }
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.19), fur);
    tail.position.set(0, 0.28, -0.28);
    tail.rotation.x = -0.5;
    dog.add(tail);
    stage.add(dog);
    added.push(dog);
    const leash = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5), dark);
    leash.position.set(0.02, -0.54, 0.34);
    leash.rotation.x = -0.95;
    stage.add(leash);
    added.push(leash);
  }
  return added;
}

/** The ball that makes the court read as a game instead of a pose. */
function initBasketball() {
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.MeshLambertMaterial({ color: 0xc46a2d })
  );
  ball.name = 'courtBasketball';
  ball.position.set(COURT.x, 1.0, COURT.z);
  ball.castShadow = true;
  scene.add(ball);
  basketball = ball;
}

const COURT_DURATION = { dribble: 1.8, pass: 0.7, shoot: 1.25, result: 1.3, retrieve: 2.5 };
const COURT_SPOT = {
  wing: { x: 81.9, z: -12.4 },
  top: { x: 84.7, z: -10.0 },
  lane: { x: 84.1, z: -13.6 },
  shoot: { x: 86.4, z: -11.6 },
  rebound: { x: 85.2, z: -12.9 },
};

function courtHand(prop, out) {
  const at = prop.body.translation();
  const yaw = prop.turnYaw ?? yawOf(prop.body.rotation());
  const side = Math.cos(yaw) * 0.18;
  const forward = 0.32;
  out.set(
    at.x + Math.sin(yaw) * forward + side,
    1.1 + (prop.jump || 0),
    at.z + Math.cos(yaw) * forward - side * 0.6
  );
  return out;
}

function initCourtPlay() {
  const players = level.props.filter((p) => p.court).sort((a, b) => a.courtSlot - b.courtSlot);
  if (players.length < 3) return false;
  courtPlay.players = players;
  courtPlay.phase = 'dribble';
  courtPlay.t = 0;
  courtPlay.cycle = 0;
  courtPlay.carrier = 0;
  courtPlay.receiver = 1;
  courtPlay.defender = 2;
  courtPlay.shooter = 1;
  courtPlay.retriever = 2;
  courtPlay.made = true;
  courtPlay.cheerUntil = 0;
  courtPlay.down = false;
  for (const p of players) {
    p.courtAction = 'ready';
    p.jump = 0;
    p.moveSpeed = 0;
    p.turnYaw = null;
  }
  courtPlay.init = true;
  return true;
}

function nearestCourtPlayer(x, z, skip = -1) {
  let best = 0;
  let bestDist = Infinity;
  courtPlay.players.forEach((p, i) => {
    if (i === skip) return;
    const t = p.body.translation();
    const d = Math.hypot(t.x - x, t.z - z);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  return best;
}

function moveCourtPlayer(prop, target, h, action, faceX, faceZ) {
  const at = prop.body.translation();
  const dx = target.x - at.x;
  const dz = target.z - at.z;
  const dist = Math.hypot(dx, dz);
  const desired = Math.min(1.15, dist * 4.5);
  const current = prop.moveSpeed || 0;
  const accel = 5.5;
  prop.moveSpeed = current < desired
    ? Math.min(desired, current + accel * h)
    : Math.max(desired, current - accel * h);
  if (dist < 0.015) prop.moveSpeed = 0;
  const step = Math.min(dist, prop.moveSpeed * h);
  const x = dist > 0.001 ? at.x + (dx / dist) * step : at.x;
  const z = dist > 0.001 ? at.z + (dz / dist) * step : at.z;
  prop.body.setNextKinematicTranslation({ x, y: 1 + (prop.jump || 0), z });
  const targetYaw = Math.atan2(faceX - x, faceZ - z);
  const currentYaw = prop.turnYaw ?? yawOf(prop.body.rotation());
  const yaw = dampAngle(currentYaw, targetYaw, h, 4.5);
  prop.turnYaw = yaw;
  prop.body.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  prop.courtAction = action;
}

/** One possession at a time: dribble, pass, drive, shoot, react, retrieve. */
function updateCourt(h) {
  if (!IS_STREET) return;
  if (!courtPlay.init && !initCourtPlay()) return;
  const players = courtPlay.players;
  if (players.length < 3) return;
  // A flattened player ends the possession. A struck bystander's prop body is
  // parked under the map and made Fixed, so the play would otherwise carry on
  // with ghost players and drag the ball underground. The play waits for the
  // reset, when all three players stand on the court again.
  if (players.some((p) => !p.body.isKinematic())) {
    courtPlay.down = true;
    return;
  }
  courtPlay.down = false;
  const alarmOn = simTime < crowdAlarm.until;
  let alarmThreat = 0;
  if (alarmOn) {
    for (const p of players) {
      const t = p.body.translation();
      const d = Math.hypot(t.x - crowdAlarm.x, t.z - crowdAlarm.z);
      alarmThreat = Math.max(alarmThreat, clamp(1 - d / Math.max(1, crowdAlarm.radius), 0, 1));
    }
  }
  if (alarmThreat > 0.1) {
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      const t = p.body.translation();
      p.panic = alarmThreat;
      p.jump = 0;
      p.moveSpeed = 0;
      const yaw = Math.atan2(crowdAlarm.x - t.x, crowdAlarm.z - t.z);
      p.turnYaw = yaw;
      p.body.setNextKinematicTranslation({ x: t.x, y: 1, z: t.z });
      p.body.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
      p.courtAction = 'cower';
    }
    return;
  }

  for (const p of players) p.jump = 0;
  courtPlay.t += h;
  const phase = courtPlay.phase;
  const carrier = courtPlay.carrier;
  const receiver = courtPlay.receiver;
  const defender = courtPlay.defender;
  const targets = [COURT_SPOT.wing, COURT_SPOT.wing, COURT_SPOT.wing];
  const actions = ['ready', 'ready', 'ready'];
  let faceX = COURT.hoopX;
  let faceZ = COURT.hoopZ;

  if (phase === 'dribble') {
    targets[carrier] = COURT_SPOT.wing;
    targets[receiver] = COURT_SPOT.top;
    targets[defender] = COURT_SPOT.lane;
    actions[carrier] = 'dribble';
    actions[receiver] = 'cut';
    actions[defender] = 'defend';
    if (courtPlay.t >= COURT_DURATION.dribble) {
      courtPlay.phase = 'pass';
      courtPlay.t = 0;
      courtHand(players[carrier], courtPlay.passFrom);
      courtHand(players[receiver], courtPlay.passTo);
    }
  } else if (phase === 'pass') {
    targets[carrier] = COURT_SPOT.wing;
    targets[receiver] = COURT_SPOT.top;
    targets[defender] = COURT_SPOT.lane;
    actions[carrier] = 'pass';
    actions[receiver] = 'ready';
    actions[defender] = 'defend';
    faceX = players[receiver].body.translation().x;
    faceZ = players[receiver].body.translation().z;
    if (courtPlay.t >= COURT_DURATION.pass) {
      courtPlay.phase = 'shoot';
      courtPlay.t = 0;
      courtPlay.shooter = receiver;
      courtPlay.carrier = receiver;
      courtPlay.made = courtPlay.cycle % 3 !== 1;
      courtHand(players[receiver], courtPlay.ballFrom);
    }
  } else if (phase === 'shoot') {
    const shooter = courtPlay.shooter;
    targets[shooter] = COURT_SPOT.shoot;
    targets[(shooter + 1) % 3] = COURT_SPOT.rebound;
    targets[(shooter + 2) % 3] = COURT_SPOT.top;
    actions[shooter] = courtPlay.t < 0.42 ? 'dribble' : 'shoot';
    actions[(shooter + 1) % 3] = 'rebound';
    actions[(shooter + 2) % 3] = 'defend';
    players[shooter].jump = courtPlay.t > 0.48
      ? Math.sin(clamp((courtPlay.t - 0.48) / 0.62, 0, 1) * Math.PI) * 0.24
      : 0;
    if (courtPlay.t >= COURT_DURATION.shoot) {
      courtPlay.phase = 'result';
      courtPlay.t = 0;
      courtPlay.ballSpot.set(
        COURT.hoopX - (courtPlay.made ? 1.2 : 1.7),
        courtPlay.made ? 0.32 : 0.18,
        COURT.hoopZ + (courtPlay.made ? 0.4 : 0.8)
      );
      courtPlay.retriever = nearestCourtPlayer(courtPlay.ballSpot.x, courtPlay.ballSpot.z, shooter);
      if (courtPlay.made) courtPlay.cheerUntil = simTime + 2.4;
    }
  } else if (phase === 'result') {
    const shooter = courtPlay.shooter;
    targets[shooter] = COURT_SPOT.shoot;
    targets[courtPlay.retriever] = COURT_SPOT.rebound;
    const other = 3 - shooter - courtPlay.retriever;
    targets[other] = COURT_SPOT.top;
    actions[shooter] = courtPlay.made ? 'celebrate' : 'dejected';
    actions[courtPlay.retriever] = 'retrieve';
    actions[other] = 'react';
    players[shooter].jump = courtPlay.made
      ? Math.abs(Math.sin(courtPlay.t * 9)) * 0.12
      : 0;
    if (courtPlay.t >= COURT_DURATION.result) {
      courtPlay.phase = 'retrieve';
      courtPlay.t = 0;
    }
  } else if (phase === 'retrieve') {
    const retriever = courtPlay.retriever;
    targets[retriever] = { x: courtPlay.ballSpot.x, z: courtPlay.ballSpot.z };
    targets[(retriever + 1) % 3] = COURT_SPOT.top;
    targets[(retriever + 2) % 3] = COURT_SPOT.lane;
    actions[retriever] = 'retrieve';
    actions[(retriever + 1) % 3] = 'ready';
    actions[(retriever + 2) % 3] = 'ready';
    faceX = courtPlay.ballSpot.x;
    faceZ = courtPlay.ballSpot.z;
    if (courtPlay.t >= COURT_DURATION.retrieve) {
      courtPlay.cycle += 1;
      courtPlay.carrier = retriever;
      courtPlay.receiver = (retriever + 1) % 3;
      courtPlay.defender = (retriever + 2) % 3;
      courtPlay.phase = 'dribble';
      courtPlay.t = 0;
      for (const p of players) p.jump = 0;
    }
  }

  for (let i = 0; i < players.length; i += 1) {
    moveCourtPlayer(players[i], targets[i], h, actions[i], faceX, faceZ);
  }
}

function syncBasketball(time) {
  if (!basketball || !courtPlay.init || courtPlay.players.length < 3) return;
  if (courtPlay.down) {
    // the play is over: the ball drops to the floor where it was and stays there
    basketball.position.y = Math.max(0.22, basketball.position.y - 0.06);
    basketball.rotation.x += 0.11;
    basketball.rotation.z += 0.07;
    return;
  }
  const phase = courtPlay.phase;
  const carrier = courtPlay.players[courtPlay.carrier];
  const shooter = courtPlay.players[courtPlay.shooter];
  if (phase === 'dribble') {
    courtHand(carrier, basketball.position);
    basketball.position.y = 0.22 + Math.abs(Math.sin(time * 7.2)) * 0.72;
  } else if (phase === 'pass') {
    const u = clamp(courtPlay.t / COURT_DURATION.pass, 0, 1);
    basketball.position.lerpVectors(courtPlay.passFrom, courtPlay.passTo, u);
    basketball.position.y += Math.sin(u * Math.PI) * 0.5;
  } else if (phase === 'shoot') {
    if (courtPlay.t < 0.45) {
      courtHand(shooter, basketball.position);
      basketball.position.y = 0.25 + Math.abs(Math.sin(time * 7.2)) * 0.65;
    } else {
      const u = clamp((courtPlay.t - 0.45) / 0.8, 0, 1);
      courtPlay.shotTarget.set(COURT.hoopX - 0.34, 2.48, COURT.hoopZ);
      basketball.position.lerpVectors(courtPlay.ballFrom, courtPlay.shotTarget, u);
      basketball.position.y += Math.sin(u * Math.PI) * 1.1;
    }
  } else if (phase === 'result') {
    if (courtPlay.made) {
      basketball.position.set(COURT.hoopX - 0.34, Math.max(0.32, 2.48 - courtPlay.t * 1.8), COURT.hoopZ);
    } else {
      basketball.position.copy(courtPlay.ballSpot);
      basketball.position.y += Math.max(0, Math.sin(courtPlay.t * 9)) * 0.28;
    }
  } else {
    const retriever = courtPlay.players[courtPlay.retriever];
    const at = retriever.body.translation();
    if (Math.hypot(at.x - courtPlay.ballSpot.x, at.z - courtPlay.ballSpot.z) < 0.62) {
      courtHand(retriever, basketball.position);
    } else {
      basketball.position.copy(courtPlay.ballSpot);
    }
  }
  basketball.rotation.x += 0.11;
  basketball.rotation.z += 0.07;
}

/**
 * Each bystander is a single ragdoll from the start: it stands there in the same
 * body it will be thrown around in, so a hit only changes the pose, never the person.
 */
function initNpcRigs() {
  for (const prop of level.props) {
    if (!prop.npc) continue;
    const rig = createRagdoll(RAPIER, world, CONFIG, NPC_RAGDOLL_GROUP, { segments: false });
    const identity = npcIdentity(npcRigs.length, 0, prop.look);
    const anim = { ...identity.anim, idle: prop.animIdle || identity.anim.idle };
    const meshes = buildNpcVisual(rig.parts, identity);
    for (const mesh of meshes.values()) scene.add(mesh);
    // a costume character wears the same ragdoll, with a big head on top of it
    if (prop.mascot) dressMascot(meshes, prop.mascot);
    // the cheap stand-in shown past perf.npcFar is built the first time that
    // visitor is far away, not at boot: waiting for the whole crowd to bake was
    // what held Theme Park on the loading card for half a minute
    const gear = addCitizenGear(meshes, prop.gear);
    const home = { x: prop.home.pos.x, y: npcPoseY(prop), z: prop.home.pos.z };
    // standing bystanders are real obstacles on the pavement through their
    // kinematic prop collider. Park the ragdoll with its colliders OFF so the
    // eleven sleeping limbs cost nothing until a hit wakes the body.
    rig.park(home, 0);
    const map = new Map(rig.parts.map((p) => [p.name, p]));
    if (prop.court && prop.court.a0 == null) prop.court.a0 = prop.court.angle;
    const entry = {
      prop, rig, meshes, gear, far: null, farShown: false, active: false, home, map,
      // a mascot never swaps to the plain stand-in: the costume is the point of it
      mascot: prop.mascot || null,
      phase: Math.random() * 6.28, seed: Math.random() * 6.28,
      identity, anim, activity: prop.activity || anim.idle, react: null,
      walkBlend: 0, running: false, hits: 0, lastBump: -99,
    };
    // a bystander's own body counts as something that can hit us once it is flying
    for (const part of rig.parts) colliderOwner.set(part.collider.handle, { kind: 'npcBody', npcRig: entry });
    npcRigs.push(entry);
  }
}

function yawOf(q) {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}

/** Swap a standing/walking bystander for their ragdoll the moment they are hit. */
function activateNpc(prop, impact) {
  const rig = npcRigs.find((r) => r.prop === prop);
  const t = prop.body.translation();
  recordEvent('npc', { x: t.x, y: t.y, z: t.z, kind: prop.type || 'npc' });
  // shared with test/npc-reaction.mjs, so the live path and the test cannot drift
  activateNpcRig(prop, impact, rig, {
    RAPIER,
    npcPoseY,
    onActivated: () => noteMission('npc'),
  });
}

/**
 * An explosion throws the crowd too: anyone close is woken into their ragdoll and
 * knocked outward, so a pool bomb clears the deck around it.
 */
function blastNpcs(at, power, radius) {
  for (const rig of npcRigs) {
    if (!rig.prop.body) continue;
    const t = rig.prop.body.translation();
    const dx = t.x - at.x;
    const dz = t.z - at.z;
    const d = Math.hypot(dx, dz);
    if (d > radius) continue;
    const k = 1 - d / Math.max(0.5, radius);
    const nx = d > 0.1 ? dx / d : 0;
    const nz = d > 0.1 ? dz / d : 0;
    const up = 1.6 + k * 3.4;
    if (!rig.active) activateNpc(rig.prop, { x: nx * power * k, y: up, z: nz * power * k });
    else rig.rig.pushAir(nx * power * k * 0.6, up * 0.45, nz * power * k * 0.6);
  }
}

function resetNpcRigs() {
  courtPlay.init = false;
  courtPlay.players = [];
  courtPlay.t = 0;
  courtPlay.cheerUntil = 0;
  courtPlay.down = false;
  for (const prop of level.props) {
    prop.npcDown = false;
    // latches from the last run must not carry over: a kerb stop or shop pause
    // already used in the old run would be skipped in the new one
    if (prop.walk) {
      prop.walk.pause = 0;
      prop.walk.crossDone = null;
      prop.walk.stopDone = null;
    }
    prop.startle = 0;
    prop.faceYaw = null;
    prop.atStop = false;
    prop.wasPanic = false;
    prop.fleeFor = 0;
    prop.fleeDir = 0;
    if (!prop.court) continue;
    prop.courtAction = 'ready';
    prop.jump = 0;
    prop.moveSpeed = 0;
    prop.turnYaw = null;
  }
  for (const rig of npcRigs) {
    rig.active = false;
    rig.water = { poolId: null };
    rig.hits = 0;
    rig.lastBump = -99;
    rig.react = null;
    rig.prop.panic = 0;
    rig.prop.moveSpeed = 0;
    rig.prop.turnYaw = null;
    rig.prop.observeUntil = 0;
    rig.prop.seenFocus = 0;
    rig.walkBlend = 0;
    for (const object of rig.gear) object.visible = true;
    if (rig.far) rig.far.visible = false;
    rig.farShown = false;
    if (rig.prop.court) rig.prop.court.angle = rig.prop.court.a0 ?? rig.prop.court.angle;
    rig.rig.park(rig.home, 0);
  }
  crowdFloorClear();
}

/* ---------------------------------------------- hurt people and hurt animals */

/*
 * A bystander who has been knocked over is a person on the deck, so it gets the
 * same floor behaviour the player's own body gets: twitches, a push up on one
 * arm, a collapse, a roll onto the side, and a groan. A knocked-over cat or dog
 * gets it too, on its own four legs.
 *
 * Each body owns one instance, so a street full of victims never moves on one
 * beat, and only bodies near the camera run at all: past the range line they
 * simply lie where they landed. Nothing here is a written transform — every
 * beat is an impulse on the live ragdoll, so the joints, the colliders and the
 * sleep state stay Rapier's.
 */
const crowdFloor = new Map();
const CROWD_FLOOR_MAX = 10; // bodies that may be living at the same time

/** The names the floor behaviour asks for, and what a critter calls them. */
const CRITTER_PARTS = {
  pelvis: 'torso',
  torso: 'torso',
  head: 'head',
  armUL: 'legFL',
  armLL: 'legBL',
  armUR: 'legFR',
  armLR: 'legBR',
  thighL: 'legBL',
  shinL: 'legBL',
  thighR: 'legBR',
  shinR: 'legBR',
};

/**
 * An animal is a torso, a head, four legs and a tail on joints, not an eleven
 * part human. This wrapper hands the shared floor behaviour the names it asks
 * for and points them at the animal's real bodies, so an animal kicks a front
 * leg as an arm and rolls about its own spine like a person does.
 */
function critterPainRig(a) {
  if (a.painRig) return a.painRig;
  const bodies = new Map();
  const parts = [];
  const seen = new Set();
  for (const [name, real] of Object.entries(CRITTER_PARTS)) {
    const body = a.bodies.get(real);
    if (!body) continue;
    const part = { body };
    bodies.set(name, part);
    if (!seen.has(real)) {
      seen.add(real);
      parts.push(part);
    }
  }
  // the tail is never asked for by name, but it has to ride along in a roll
  const tail = a.bodies.get('tail');
  if (tail) parts.push({ body: tail });
  const trunk = a.bodies.get('torso');
  a.painRig = {
    parts,
    bodies,
    coreSpeeds: () => {
      const v = trunk.linvel();
      const w = trunk.angvel();
      return { linear: Math.hypot(v.x, v.y, v.z), angular: Math.hypot(w.x, w.y, w.z) };
    },
    pelvisPos: () => trunk.translation(),
  };
  return a.painRig;
}

/** The player's body is what a downed bystander watches: it is who did this. */
const watchPlayer = () => ragdoll.pelvisPos();

/** One frame of floor life on a body that was knocked over. */
function crowdFloorStep(key, body, at, dt, pain) {
  let life = crowdFloor.get(key);
  if (!life) {
    if (crowdFloor.size >= CROWD_FLOOR_MAX) return;
    life = createFloorLife(CONFIG);
    crowdFloor.set(key, life);
  }
  const events = life.update(dt, {
    ragdoll: body,
    time: simTime,
    onGround: true,
    pain,
    lookAt: watchPlayer,
  });
  if (events.length) crowdFloorVoice(events, at);
}

/** The body was picked up, thrown out of the water or reset: its clock starts over. */
function crowdFloorEnd(key) {
  const life = crowdFloor.get(key);
  if (!life) return;
  life.reset();
  crowdFloor.delete(key);
}

function crowdFloorClear() {
  for (const life of crowdFloor.values()) life.reset();
  crowdFloor.clear();
}

/**
 * The voice of a hurt bystander: the same words the player's body uses, softer
 * with distance and panned to where the body lies, so a groan from across the
 * street reads as that body and not as the one at your feet.
 */
function crowdFloorVoice(events, at) {
  const pan = bodyPan(at);
  const range = CONFIG.floorLife.crowd.range;
  const d = Math.hypot(at.x - camera.position.x, at.z - camera.position.z);
  const near = clamp(1 - d / range, 0, 1);
  for (const e of events) {
    const level = e.level * near;
    // a body at the far edge of the range is barely heard, and never a whisper
    if (level < 0.12) continue;
    if (e.type === 'groan') audio.ache(level, { pan });
    else if (e.type === 'push') audio.strain(level, { pan });
    else if (e.type === 'collapse') audio.whimper(level, { pan });
    else if (e.type === 'roll') audio.scrape(level, { pan });
  }
}

/** A knocked-down citizen: is it on the deck, and how much does it hurt? */
function flopBystander(rig, dt, camDist) {
  const c = CONFIG.floorLife.crowd;
  const where = rig.rig.pelvisPos();
  const floating = !!(rig.water && rig.water.poolId);
  const down = !floating && camDist <= c.range && where.y <= c.downY;
  if (!down) {
    crowdFloorEnd(rig);
    return;
  }
  const pain = Math.min(c.painMax, c.painBase + (rig.hits || 0) * c.painPerHit);
  crowdFloorStep(rig, rig.rig, where, dt, pain);
}

/** debris and the helicopter get cleared whenever the level itself restarts */
function resetWorldExtras() {
  clearBlasts();
  if (heliBlastTimer) window.clearTimeout(heliBlastTimer);
  heliBlastTimer = 0;
  if (debris) debris.clear();
  if (dust) dust.clear();
  if (effects) effects.clear();
  for (const h of helis) h.reset();
  // whatever was smashed comes back with the level, crane cable included
  restorePropVisibility();
  for (const group of shopGroups.values()) group.visible = true;
  if (wreckingCrane) wreckingCrane.cable.visible = true;
  if (wreckingBallProp) wreckingBallProp.lastRumble = -99;
  wreckingRumbleAt = -99;
  breakers.restore();
  resetVehicleVisuals();
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const npcQ = new THREE.Quaternion();
const npcQx = new THREE.Quaternion();

/** Place a rig part in the citizen model's +Z-forward frame. */
function npcSet(part, lx, ly, lz, yaw, angle, origin) {
  if (!part) return;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  part.body.setTranslation(
    { x: origin.x + lx * cy + lz * sy, y: origin.y + ly, z: origin.z - lx * sy + lz * cy },
    false
  );
  npcQ.setFromAxisAngle(Y_AXIS, yaw);
  npcQx.setFromAxisAngle(X_AXIS, angle);
  npcQ.multiply(npcQx);
  part.body.setRotation({ x: npcQ.x, y: npcQ.y, z: npcQ.z, w: npcQ.w }, false);
}

const GAITS = {
  stroll: { stride: 0.44, arm: 0.55, cadence: 5.4, bob: 0.022, lean: 0.05, knee: 0.42 },
  brisk: { stride: 0.62, arm: 0.72, cadence: 7.7, bob: 0.030, lean: 0.1, knee: 0.58 },
  jog: { stride: 0.78, arm: 0.9, cadence: 8.4, bob: 0.045, lean: 0.17, knee: 0.95 },
  shuffle: { stride: 0.3, arm: 0.32, cadence: 6.2, bob: 0.013, lean: 0.02, knee: 0.3 },
};

/**
 * Pose a held citizen. The rig faces its own +Z, so forward/back motion is an
 * X rotation. That keeps knees, elbows and shoes hinging in the direction the
 * body is walking instead of swinging sideways like a shop sign.
 */
/**
 * Anyone in the water is posed for it, and the whole body is built around one
 * pitch: an upright tread, a body tipped flat into a stroke, or a floater
 * lying back. Every limb hangs off that pitch, so the hips go with the torso
 * instead of leaving the swimmer standing on end in the deep end.
 */
function poseWaterNpc(rig, origin, yaw, time) {
  const m = rig.map;
  const prop = rig.prop || {};
  const t = time + rig.seed * 1.7;
  const lap = prop.swim === true && !!prop.lap;
  const river = prop.riverFloat === true && prop.swim !== true;
  // pitch: 0 stands up, positive tips the body face-down toward its heading
  const pitch = river
    ? -0.5 + Math.sin(t * 0.6) * 0.035
    : lap ? 1.12 + Math.sin(t * 1.3) * 0.06
      : 0.1 + Math.sin(t * 0.85) * 0.04;
  const bob = Math.sin(t * (river ? 0.8 : 1.5)) * (river ? 0.03 : 0.025);
  const breathe = Math.sin(t * 1.2) * 0.008;
  const hipX = Math.sin(t * 0.7) * 0.012;
  const torsoY = bob + 0.3 * Math.cos(pitch);
  const torsoZ = 0.3 * Math.sin(pitch);
  const headY = torsoY + 0.31 * Math.cos(pitch) + breathe;
  const headZ = torsoZ + 0.31 * Math.sin(pitch);
  // a swimmer lifts their face out of the water; a floater lets the head fall back
  const headPitch = lap ? -0.5 : river ? 0.34 : 0.06;
  const headYaw = lap ? Math.sin(t * 2.3) * 0.45 : Math.sin(t * 0.45) * 0.35;

  npcSet(m.get('pelvis'), hipX, bob, 0, yaw, pitch * 0.85, origin);
  npcSet(m.get('torso'), hipX, torsoY, torsoZ, yaw, pitch, origin);
  npcSet(m.get('head'), hipX, headY, headZ, yaw + headYaw, pitch + headPitch, origin);

  // arms: sculling in front when treading, alternating pulls for a stroke, and
  // slow paddles at the sides when just lying on the water
  const shoulderY = torsoY + 0.13 * Math.cos(pitch);
  const shoulderZ = torsoZ + 0.13 * Math.sin(pitch);
  let armA;
  let armB;
  let bendA;
  let bendB;
  if (lap) {
    armA = pitch - 1.57 + Math.sin(t * 2.4) * 1.05;
    armB = pitch - 1.57 + Math.sin(t * 2.4 + Math.PI) * 1.05;
    bendA = 0.5 + Math.cos(t * 2.4) * 0.35;
    bendB = 0.5 - Math.cos(t * 2.4) * 0.35;
  } else if (river) {
    armA = pitch - 0.95 + Math.sin(t * 0.9) * 0.2;
    armB = pitch - 0.95 + Math.sin(t * 0.9 + 2.1) * 0.2;
    bendA = 0.45;
    bendB = 0.52;
  } else {
    armA = pitch - 1.05 + Math.sin(t * 1.6) * 0.32;
    armB = pitch - 1.05 + Math.sin(t * 1.6 + Math.PI) * 0.32;
    bendA = 0.9 + Math.sin(t * 1.6) * 0.18;
    bendB = 0.9 - Math.sin(t * 1.6) * 0.18;
  }
  for (const s of [1, -1]) {
    const angle = s > 0 ? armA : armB;
    const bend = s > 0 ? bendA : bendB;
    const ux = hipX + s * 0.19;
    const upper = {
      x: ux + s * 0.05,
      y: shoulderY - 0.15 * Math.cos(angle),
      z: shoulderZ - 0.15 * Math.sin(angle),
    };
    const elbow = {
      x: upper.x,
      y: upper.y - 0.15 * Math.cos(angle),
      z: upper.z - 0.15 * Math.sin(angle),
    };
    const lower = {
      x: elbow.x,
      y: elbow.y - 0.14 * Math.cos(angle - bend),
      z: elbow.z - 0.14 * Math.sin(angle - bend),
    };
    npcSet(m.get(s > 0 ? 'armUL' : 'armUR'), upper.x, upper.y, upper.z, yaw, angle, origin);
    npcSet(m.get(s > 0 ? 'armLL' : 'armLR'), lower.x, lower.y, lower.z, yaw, angle - bend, origin);
  }

  // legs: an eggbeater tread under the body, a flutter kick trailing a stroke,
  // or a lazy paddle behind a floater
  const kick = t * (lap ? 3.6 : river ? 1.1 : 2.3);
  const legBase = lap ? pitch + 0.04 : river ? 0.8 : pitch + 0.42;
  const legSwing = lap ? 0.17 : river ? 0.11 : 0.2;
  const kneeBase = lap ? 0.3 : river ? 0.32 : 1.15;
  const legA = legBase + Math.sin(kick) * legSwing;
  const legB = legBase + Math.sin(kick + Math.PI) * legSwing;
  const kneeA = kneeBase + Math.max(0, Math.sin(kick)) * 0.28;
  const kneeB = kneeBase + Math.max(0, Math.sin(kick + Math.PI)) * 0.28;
  const hipY = bob - 0.1 * Math.cos(pitch);
  const hipZ = -0.1 * Math.sin(pitch);
  for (const s of [1, -1]) {
    const thighAngle = s > 0 ? legA : legB;
    const kneeAngle = s > 0 ? kneeA : kneeB;
    const hip = { x: hipX + s * 0.11, y: hipY, z: hipZ };
    const thigh = {
      x: hip.x,
      y: hip.y - 0.19 * Math.cos(thighAngle),
      z: hip.z - 0.19 * Math.sin(thighAngle),
    };
    const knee = {
      x: thigh.x,
      y: thigh.y - 0.19 * Math.cos(thighAngle),
      z: thigh.z - 0.19 * Math.sin(thighAngle),
    };
    const shin = {
      x: knee.x,
      y: knee.y - 0.19 * Math.cos(thighAngle + kneeAngle),
      z: knee.z - 0.19 * Math.sin(thighAngle + kneeAngle),
    };
    npcSet(m.get(s > 0 ? 'thighL' : 'thighR'), thigh.x, thigh.y, thigh.z, yaw, thighAngle, origin);
    npcSet(m.get(s > 0 ? 'shinL' : 'shinR'), shin.x, shin.y, shin.z, yaw, thighAngle + kneeAngle, origin);
  }
}

/**
 * A rider lying back on the flume: arms up over the head holding on, feet
 * leading, the whole body tipped to the pitch of the run underneath them.
 */
function poseSlideNpc(rig, origin, yaw, time) {
  const m = rig.map;
  const prop = rig.prop || {};
  const t = time + rig.seed * 1.3;
  const pitch = (prop.slideTilt || 0) + Math.sin(t * 2.1) * 0.05;
  const rock = Math.sin(t * 2.6) * 0.12;
  const bob = Math.sin(t * 3.4) * 0.012;
  const torsoY = bob + 0.3 * Math.cos(pitch);
  const torsoZ = 0.3 * Math.sin(pitch);
  const headY = torsoY + 0.31 * Math.cos(pitch);
  const headZ = torsoZ + 0.31 * Math.sin(pitch);
  npcSet(m.get('pelvis'), 0, bob, 0, yaw, pitch, origin);
  npcSet(m.get('torso'), 0, torsoY, torsoZ, yaw, pitch, origin);
  npcSet(m.get('head'), 0, headY, headZ, yaw, pitch + 0.3, origin);

  // arms overhead, gripping the sides of the trough
  const shoulderY = torsoY + 0.13 * Math.cos(pitch);
  const shoulderZ = torsoZ + 0.13 * Math.sin(pitch);
  const armAngle = pitch + 2.15 + rock * 0.4;
  for (const s of [1, -1]) {
    const ux = s * 0.19;
    const upper = {
      x: ux,
      y: shoulderY - 0.15 * Math.cos(armAngle),
      z: shoulderZ - 0.15 * Math.sin(armAngle),
    };
    const elbow = {
      x: ux,
      y: upper.y - 0.15 * Math.cos(armAngle),
      z: upper.z - 0.15 * Math.sin(armAngle),
    };
    const lower = {
      x: ux,
      y: elbow.y - 0.14 * Math.cos(armAngle - 0.55),
      z: elbow.z - 0.14 * Math.sin(armAngle - 0.55),
    };
    npcSet(m.get(s > 0 ? 'armUL' : 'armUR'), upper.x, upper.y, upper.z, yaw, armAngle, origin);
    npcSet(m.get(s > 0 ? 'armLL' : 'armLR'), lower.x, lower.y, lower.z, yaw, armAngle - 0.55, origin);
  }

  // legs out in front, down the slide, kicking a little with the ride
  const legAngle = pitch + 0.28 + Math.sin(t * 3.2) * 0.12;
  const kneeAngle = 0.3 + Math.max(0, Math.sin(t * 3.2)) * 0.2;
  const hipY = bob - 0.1 * Math.cos(pitch);
  const hipZ = -0.1 * Math.sin(pitch);
  for (const s of [1, -1]) {
    const a = legAngle + (s > 0 ? 0 : 0.14);
    const kneeA = kneeAngle + (s > 0 ? 0 : 0.12);
    const hip = { x: s * 0.11, y: hipY, z: hipZ };
    const thigh = {
      x: hip.x,
      y: hip.y - 0.19 * Math.cos(a),
      z: hip.z - 0.19 * Math.sin(a),
    };
    const knee = {
      x: thigh.x,
      y: thigh.y - 0.19 * Math.cos(a),
      z: thigh.z - 0.19 * Math.sin(a),
    };
    const shin = {
      x: knee.x,
      y: knee.y - 0.19 * Math.cos(a + kneeA),
      z: knee.z - 0.19 * Math.sin(a + kneeA),
    };
    npcSet(m.get(s > 0 ? 'thighL' : 'thighR'), thigh.x, thigh.y, thigh.z, yaw, a, origin);
    npcSet(m.get(s > 0 ? 'shinL' : 'shinR'), shin.x, shin.y, shin.z, yaw, a + kneeA, origin);
  }
}

function poseNpc(rig, origin, yaw, time, walk) {
  if (rig.prop && rig.prop.slide) {
    poseSlideNpc(rig, origin, yaw, time);
    return;
  }
  if (rig.prop && (rig.prop.swim || rig.prop.riverFloat)) {
    poseWaterNpc(rig, origin, yaw, time);
    return;
  }
  const m = rig.map;
  const anim = rig.anim || {};
  const activity = rig.activity || '';
  const courtAction = rig.courtAction || 'dribble';
  const sitting = !!rig.prop?.sit;
  const react = rig.react || { cower: 0, look: 0, alert: 0 };
  const cower = Math.max(0, Math.min(1, react.cower || 0));
  const gait = activity === 'jog'
    ? GAITS.jog
    : activity === 'queue' ? GAITS.shuffle
      : rig.running ? GAITS.brisk : (GAITS[anim.gait] || GAITS.stroll);
  const idleStyle = anim.idle || 'look';
  const idle = 1 - walk;
  // Each citizen runs the idle on their own clock and their own amount. Without
  // this, a pavement of people breathes in unison and reads as one machine.
  const pv = rig.persona || (rig.persona = personaFor(rig.seed, idleStyle));
  const it = time * pv.rate;
  const ph = rig.phase;
  const legPhase = Math.sin(ph);
  const hipX = sitting ? 0 : Math.sin(it * 0.55 + rig.seed) * 0.012 * pv.sway * idle;
  const bob = sitting
    ? Math.sin(it * 1.2 + rig.seed) * 0.004
    : walk ? gait.bob * Math.abs(Math.sin(ph)) : Math.sin(it * 1.6 + rig.seed) * 0.007 * pv.breath;
  const breathe = Math.sin(it * 1.35 + rig.seed) * 0.012 * pv.breath * idle;
  let torsoLean = sitting ? 0.04 : walk * gait.lean
    + (idleStyle === 'phone' ? 0.07 : idleStyle === 'chat' ? 0.035 : 0.02) * idle
    + Math.sin(it * 0.45 + rig.seed) * 0.006 * idle + pv.chin;
  torsoLean += cower * 0.22;
  const torsoX = hipX * 0.35;
  const torsoY = bob + 0.3 * Math.cos(torsoLean);
  const torsoZ = 0.3 * Math.sin(torsoLean);
  let headPitch = idleStyle === 'phone' ? 0.13 : Math.sin(it * 0.8 + rig.seed) * 0.025 * pv.glance * idle + pv.chin;
  // a waiting citizen keeps glancing up the street, not just drifting
  let headYaw = Math.sin(it * 0.5 + rig.seed * 1.7) * 0.5 * pv.glance * idle
    + (idleStyle === 'wait' ? Math.sin(it * 0.23 + rig.seed) * 0.22 * idle : 0);
  if (react.alert > 0.02) {
    headYaw = Math.max(-1, Math.min(1, react.look || 0)) * 0.8 * react.alert;
    headPitch += 0.02 * react.alert;
  }
  headPitch += cower * 0.06;
  const headY = torsoY + 0.31 * Math.cos(torsoLean) + breathe;
  const headZ = torsoZ + 0.31 * Math.sin(torsoLean);

  npcSet(m.get('pelvis'), hipX, bob, 0, yaw, 0, origin);
  npcSet(m.get('torso'), torsoX, torsoY, torsoZ, yaw, torsoLean, origin);
  npcSet(m.get('head'), torsoX, headY, headZ, yaw + headYaw, torsoLean + headPitch, origin);

  const shoulderY = torsoY + 0.13 * Math.cos(torsoLean);
  const shoulderZ = torsoZ + 0.13 * Math.sin(torsoLean);
  const armSwing = gait.arm * walk;
  let armL = -legPhase * armSwing;
  let armR = legPhase * armSwing;
  let bendL = 0.16 + walk * 0.38;
  let bendR = 0.16 + walk * 0.38;
  if (sitting) {
    armL = -0.34;
    armR = -0.28;
    bendL = 0.92;
    bendR = 0.86;
  } else if (activity === 'basketball') {
    if (courtAction === 'pass') {
      armL = -1.12;
      armR = -1.12;
      bendL = 0.28;
      bendR = 0.28;
    } else if (courtAction === 'shoot') {
      armL = -2.1;
      armR = -2.1;
      bendL = 0.32;
      bendR = 0.32;
    } else if (courtAction === 'celebrate') {
      armL = -2.45 + Math.sin(time * 7 + rig.seed) * 0.12;
      armR = -2.45 + Math.sin(time * 7 + rig.seed + 1.7) * 0.12;
      bendL = 0.3;
      bendR = 0.3;
    } else if (courtAction === 'dejected') {
      armL = -2.2;
      armR = -2.2;
      bendL = 1.45;
      bendR = 1.45;
      torsoLean += 0.08;
    } else if (courtAction === 'rebound') {
      armL = -1.75;
      armR = -1.75;
      bendL = 0.42;
      bendR = 0.42;
      torsoLean += 0.08;
    } else if (courtAction === 'defend' || courtAction === 'ready') {
      const sway = Math.sin(time * 2.2 + rig.seed) * 0.08;
      armL = -0.68 + sway;
      armR = -0.68 - sway;
      bendL = 0.55;
      bendR = 0.55;
      torsoLean += 0.1;
    } else if (courtAction === 'retrieve' || courtAction === 'cut') {
      armL = -0.5 + Math.sin(time * 5 + rig.seed) * 0.18;
      armR = -0.5 - Math.sin(time * 5 + rig.seed) * 0.18;
      bendL = 0.7;
      bendR = 0.7;
    } else {
      const beat = Math.sin(time * 6 + rig.seed);
      armR = -0.2 - Math.max(0, beat) * 0.2;
      armL = -0.42 + Math.max(0, -beat) * 0.12;
      bendL = 0.8;
      bendR = 0.9;
      torsoLean += 0.06;
    }
  } else if (activity === 'spectate' && courtPlay.cheerUntil > simTime) {
    armL = -2.1 + Math.sin(time * 8 + rig.seed) * 0.28;
    armR = -2.1 + Math.sin(time * 8 + rig.seed + 2.4) * 0.28;
    bendL = 0.45;
    bendR = 0.45;
  } else if (activity === 'skate') {
    armL = 0.2 + Math.sin(time * 2.2 + rig.seed) * 0.12;
    armR = -0.22 + Math.sin(time * 2.2 + rig.seed + 2.1) * 0.12;
    bendL = 0.24;
    bendR = 0.28;
  } else if (activity === 'dogwalk') {
    armR = -0.32;
    bendR = 0.3;
    armL = 0.02 + Math.sin(time * 0.9 + rig.seed) * 0.025;
    bendL = 0.18;
  } else if (activity === 'jog') {
    // joggers keep the elbows tight and pump the arms higher than walkers
    bendL = 1.08;
    bendR = 1.08;
  } else if (activity === 'deliver') {
    // both arms cradle a parcel in front of the chest, with a walking bounce
    const carry = Math.sin(time * 5 + rig.seed) * 0.04 * walk;
    armL = -0.86 + carry;
    armR = -0.86 - carry;
    bendL = 1.22;
    bendR = 1.22;
    torsoLean += 0.035;
  } else if (activity === 'concession') {
    // one hand works the counter, the other waves a customer over
    const call = Math.sin(time * 3.1 + rig.seed);
    armR = -1.35 + call * 0.3;
    bendR = 0.62 + call * 0.14;
    armL = -0.18 + Math.sin(time * 4.2 + rig.seed) * 0.08;
    bendL = 0.92;
    headYaw += Math.sin(time * 1.3 + rig.seed) * 0.32 * walk;
  } else if (activity === 'mascotWalk') {
    // a costume character keeps one big glove up as it walks its route
    const wave = Math.sin(time * 3.8 + rig.seed);
    armR = -1.7 + wave * 0.36;
    bendR = 0.5 + wave * 0.18;
    armL = -legPhase * armSwing;
    bendL = 0.16 + walk * 0.38;
    torsoLean += Math.sin(time * 3.8 + rig.seed) * 0.025 * walk;
  } else if (activity === 'stroll') {
    headYaw += Math.sin(time * 0.7 + rig.seed) * 0.34 * walk;
    armL *= 0.85;
    armR *= 0.85;
  } else if (idle > 0.5) {
    const f = pv.fidget;
    if (activity === 'shop') {
      // a shopper studies the window: one hand reaches toward the display
      const reach = Math.sin(it * 1.2 + rig.seed) * 0.08;
      armR = -1.06 + reach;
      bendR = 0.48;
      armL = -0.26 + Math.sin(it * 0.9 + rig.seed) * 0.05;
      bendL = 0.62;
      headPitch += 0.04;
      headYaw = Math.sin(it * 0.8 + rig.seed) * 0.36;
    } else if (activity === 'cross') {
      // waiting at the kerb, the head sweeps the road both ways
      headYaw = Math.sin(time * 1.9 + rig.seed) * 0.8;
      armL = 0.04 + Math.sin(it * 0.9 + rig.seed) * 0.025;
      armR = -0.04;
      bendL = 0.16;
      bendR = 0.18;
    } else if (activity === 'queue') {
      // the queue shuffle: weight from foot to foot, hands low in front
      armL = -0.24 + Math.sin(it * 1.15 + rig.seed) * 0.16;
      armR = -0.1 - Math.sin(it * 1.15 + rig.seed) * 0.16;
      bendL = 0.78;
      bendR = 0.72;
      torsoLean += Math.sin(it * 0.9 + rig.seed) * 0.025;
      headPitch += 0.08;
    } else if (idleStyle === 'phone') {
      armR = -0.78;
      bendR = 2.2 + Math.sin(it * 2.6 + rig.seed) * 0.06;
      armL = 0.02 + Math.sin(it * 0.9 + rig.seed) * 0.025;
      bendL = 0.18;
    } else if (idleStyle === 'chat') {
      armL = -0.16 + Math.sin(it * 2.1 + rig.seed) * 0.2 * f;
      armR = -0.12 + Math.sin(it * 2.1 + rig.seed + 1.9) * 0.18 * f;
      bendL = 0.72 + Math.sin(it * 1.7 + rig.seed) * 0.12;
      bendR = 0.64 + Math.sin(it * 1.9 + rig.seed + 1.1) * 0.12;
    } else if (idleStyle === 'busy') {
      // a clipboard held up in one hand, the other hand working
      armR = -0.62 + Math.sin(it * 1.4 + rig.seed) * 0.03;
      bendR = 1.95;
      armL = -0.1 + Math.sin(it * 2.6 + rig.seed) * 0.14 * f;
      bendL = 0.95 + Math.sin(it * 2.3 + rig.seed + 1.4) * 0.14;
    } else if (idleStyle === 'cool') {
      // shoulders loose, elbows out, hands that never quite settle
      armL = 0.22 + Math.sin(it * 0.7 + rig.seed) * 0.03;
      armR = -0.24 + Math.sin(it * 0.75 + rig.seed + 1.2) * 0.03;
      bendL = 0.42;
      bendR = 0.38;
    } else if (idleStyle === 'sulk') {
      armL = 0.05 + Math.sin(it * 0.6 + rig.seed) * 0.02;
      armR = -0.05 + Math.sin(it * 0.62 + rig.seed + 1.1) * 0.02;
      bendL = 0.1;
      bendR = 0.1;
    } else {
      // look and wait: hands at the sides, a slow weight shift, one idle fidget
      armL = 0.03 + pv.stance + Math.sin(it * 1.1 + rig.seed) * 0.03 * f;
      armR = -0.03 - pv.stance + Math.sin(it * 1.1 + rig.seed + 1.3) * 0.03 * f;
      bendL = 0.14 + Math.sin(it * 0.9 + rig.seed + 0.5) * 0.05 * f;
      bendR = 0.14 + Math.sin(it * 0.95 + rig.seed + 1.9) * 0.05 * f;
    }
  }
  // A passer-by throws a hand up at a body flying over, and a few of the crowd
  // cheer a crash worth watching. Both are seeded and rare, so the street never
  // claps as one and nobody repeats the same wave every few seconds.
  const greetAge = simTime - (rig.greetAt || -99);
  const cheerAge = simTime - (rig.cheerAt || -99);
  if (idle > 0.4 && cower < 0.15 && !sitting) {
    if (greetAge >= 0 && greetAge < 1.7) {
      const wave = Math.sin(greetAge * 8.4 + rig.seed * 2);
      armL = -2.3 + wave * 0.14;
      bendL = 0.5 + wave * 0.24;
      headYaw += 0.12;
    }
    if (cheerAge >= 0 && cheerAge < 2.0) {
      const pump = Math.sin(cheerAge * 9.6 + rig.seed);
      armL = -2.2 + pump * 0.1;
      armR = -2.2 - pump * 0.1;
      bendL = 0.35;
      bendR = 0.35;
      headYaw += pump * 0.12;
    }
  }
  if (cower > 0.02) {
    armL = armL * (1 - cower) - 2.35 * cower;
    armR = armR * (1 - cower) - 2.35 * cower;
    bendL = bendL * (1 - cower) + 1.42 * cower;
    bendR = bendR * (1 - cower) + 1.42 * cower;
  }
  // activity branches can add a head turn or a lean after the first pass
  npcSet(m.get('head'), torsoX, headY, headZ, yaw + headYaw, torsoLean + headPitch, origin);

  for (const s of [1, -1]) {
    const angle = torsoLean + (s > 0 ? armL : armR);
    const bend = s > 0 ? bendL : bendR;
    const sx = torsoX + s * 0.19;
    const upper = {
      x: sx + s * 0.06,
      y: shoulderY - 0.15 * Math.cos(angle),
      z: shoulderZ - 0.15 * Math.sin(angle),
    };
    const elbow = {
      x: upper.x,
      y: upper.y - 0.15 * Math.cos(angle),
      z: upper.z - 0.15 * Math.sin(angle),
    };
    const lower = {
      x: elbow.x,
      y: elbow.y - 0.14 * Math.cos(angle - bend),
      z: elbow.z - 0.14 * Math.sin(angle - bend),
    };
    npcSet(m.get(s > 0 ? 'armUL' : 'armUR'), upper.x, upper.y, upper.z, yaw, angle, origin);
    npcSet(m.get(s > 0 ? 'armLL' : 'armLR'), lower.x, lower.y, lower.z, yaw, angle - bend, origin);
  }

  let thighA = legPhase * gait.stride * walk;
  let thighB = -legPhase * gait.stride * walk;
  let kneeA = walk * (0.06 + gait.knee * Math.max(0, Math.sin(ph + 0.25)));
  let kneeB = walk * (0.06 + gait.knee * Math.max(0, -Math.sin(ph + 0.25)));
  if (sitting) {
    thighA = -1.33;
    thighB = -1.33;
    kneeA = 1.28;
    kneeB = 1.28;
  } else if (activity === 'basketball') {
    const courtMoving = (rig.prop.moveSpeed || 0) > 0.12
      && courtAction !== 'shoot' && courtAction !== 'celebrate';
    if (courtMoving) {
      const stride = Math.min(0.52, gait.stride + 0.16) * Math.max(0.5, walk);
      thighA = legPhase * stride;
      thighB = -legPhase * stride;
      kneeA = 0.16 + Math.max(0, Math.sin(ph + 0.25)) * 0.32;
      kneeB = 0.16 + Math.max(0, -Math.sin(ph + 0.25)) * 0.32;
    } else if (courtAction === 'shoot' || courtAction === 'celebrate') {
      thighA = 0.04;
      thighB = 0.04;
      kneeA = 0.16;
      kneeB = 0.16;
    } else if (courtAction === 'defend' || courtAction === 'ready') {
      thighA = -0.18;
      thighB = -0.18;
      kneeA = 0.4;
      kneeB = 0.4;
    } else if (courtAction === 'retrieve' || courtAction === 'cut') {
      thighA = 0.36 + Math.sin(time * 7 + rig.seed) * 0.24;
      thighB = -0.36 + Math.sin(time * 7 + rig.seed) * 0.24;
      kneeA = 0.48;
      kneeB = 0.48;
    } else {
      thighA = -0.12 + Math.sin(time * 3.2 + rig.seed) * 0.18;
      thighB = -0.12 + Math.sin(time * 3.2 + rig.seed + 1.7) * 0.18;
      kneeA = 0.32;
      kneeB = 0.32;
    }
  } else if (activity === 'skate') {
    thighA = 0.08 + Math.sin(time * 1.8 + rig.seed) * 0.05;
    thighB = 0.08 + Math.sin(time * 1.8 + rig.seed + 1.5) * 0.05;
    kneeA = 0.28;
    kneeB = 0.28;
  } else if (activity === 'queue' && idle > 0.5) {
    // slow queue shuffle: one small step at a time, feet still on the deck
    const shift = Math.sin(time * 1.4 + rig.seed);
    thighA = 0.05 + shift * 0.07;
    thighB = 0.05 - shift * 0.07;
    kneeA = 0.16 + Math.max(0, shift) * 0.12;
    kneeB = 0.16 + Math.max(0, -shift) * 0.12;
  }
  if (cower > 0.02) {
    kneeA += cower * 0.3;
    kneeB += cower * 0.3;
  }
  for (const s of [1, -1]) {
    const thighAngle = s > 0 ? thighA : thighB;
    const kneeAngle = s > 0 ? kneeA : kneeB;
    const hip = { x: hipX + s * 0.11, y: bob - 0.1, z: 0 };
    const thigh = {
      x: hip.x,
      y: hip.y - 0.19 * Math.cos(thighAngle),
      z: hip.z - 0.19 * Math.sin(thighAngle),
    };
    const knee = {
      x: thigh.x,
      y: thigh.y - 0.19 * Math.cos(thighAngle),
      z: thigh.z - 0.19 * Math.sin(thighAngle),
    };
    const shin = {
      x: knee.x,
      y: knee.y - 0.19 * Math.cos(thighAngle + kneeAngle),
      z: knee.z - 0.19 * Math.sin(thighAngle + kneeAngle),
    };
    npcSet(m.get(s > 0 ? 'thighL' : 'thighR'), thigh.x, thigh.y, thigh.z, yaw, thighAngle, origin);
    npcSet(m.get(s > 0 ? 'shinL' : 'shinR'), shin.x, shin.y, shin.z, yaw, thighAngle + kneeAngle, origin);
  }
}

function syncRigMeshes(rig, meshes) {
  for (const part of rig.parts) {
    const mesh = meshes.get(part.name);
    if (!mesh) continue;
    const t = part.body.translation();
    const r = part.body.rotation();
    mesh.position.set(t.x, t.y, t.z);
    mesh.quaternion.set(r.x, r.y, r.z, r.w);
  }
}

/** Draw or hide a whole visitor, and switch their shadow off when they are far.
 *  A hidden visitor is still a solid obstacle: only the drawing and the posing
 *  stop, never the collider. */
function setNpcDrawn(rig, on, shadow) {
  // the live rig is never drawn while the baked stand-in is: they would stack
  const show = on && !rig.farShown;
  if (rig.drawn !== show) {
    rig.drawn = show;
    for (const mesh of rig.meshes.values()) mesh.visible = show;
    if (!rig.active) for (const gear of rig.gear) gear.visible = show;
  }
  if (rig.shadowDrawn !== shadow) {
    rig.shadowDrawn = shadow;
    for (const mesh of rig.meshes.values()) mesh.castShadow = shadow;
  }
}

/** How many far stand-ins may be baked in one frame, so a crowd coming into
 *  view is filled in over a few frames instead of one long stall. */
let farBuildLeft = 0;

/** Bake and attach this visitor's far stand-in, if there is budget this frame. */
function ensureNpcFar(rig) {
  if (rig.far) return true;
  if (farBuildLeft <= 0) return false;
  farBuildLeft -= 1;
  rig.far = buildNpcFar(rig.identity);
  scene.add(rig.far);
  return true;
}

/** Show or hide the baked far stand-in for a visitor, and park it on their feet. */
function setNpcFar(rig, on, shadow, at) {
  const far = rig.far;
  if (!far) { rig.farShown = false; return; }
  if (far.visible !== on) far.visible = on;
  rig.farShown = on;
  if (!on) return;
  far.position.set(at.x, npcPoseY(rig.prop), at.z);
  far.rotation.y = yawOf(rig.prop.body.rotation());
  for (const child of far.children) child.castShadow = shadow;
}

/** A stable 0..1 value for one citizen and one purpose: no closure per frame. */
function seededRoll(seed, n) {
  const h = Math.sin(seed * 7.13 + n * 3.71) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Idle personality for one citizen: rhythm and posture, from their stable seed.
 *
 * `rate` scales every idle clock, so nobody breathes on another's beat; the rest
 * scale how much of each motion is shown. A sulking teen barely moves, a courier
 * waiting for a lift fidgets, a cool kid stands with the elbows out.
 */
function personaFor(seed, style) {
  const table = {
    look: { rate: 1.0, breath: 1.0, sway: 1.0, glance: 1.0, fidget: 1.0, chin: 0 },
    wait: { rate: 1.18, breath: 1.1, sway: 1.4, glance: 1.25, fidget: 1.6, chin: 0 },
    phone: { rate: 0.85, breath: 0.9, sway: 0.65, glance: 0.55, fidget: 0.8, chin: 0.03 },
    chat: { rate: 1.28, breath: 1.2, sway: 1.1, glance: 1.3, fidget: 1.8, chin: 0 },
    cool: { rate: 0.58, breath: 0.8, sway: 0.45, glance: 0.45, fidget: 0.4, stance: 0.05, chin: -0.035 },
    busy: { rate: 1.4, breath: 1.2, sway: 0.8, glance: 1.45, fidget: 1.5, chin: 0.02 },
    sulk: { rate: 0.62, breath: 1.05, sway: 0.85, glance: 0.6, fidget: 0.6, chin: 0.075 },
  };
  const b = table[style] || table.look;
  // a hash of the seed, so the same citizen keeps the same manner for the run
  const j = (n) => {
    const h = Math.sin((seed + n * 1.37) * 12.9898) * 43758.5453;
    return 0.78 + (h - Math.floor(h)) * 0.44;
  };
  return {
    rate: b.rate * j(1),
    breath: b.breath * j(2),
    sway: b.sway * j(3),
    glance: b.glance * j(4),
    fidget: b.fidget * j(5),
    stance: b.stance ?? 0.02,
    chin: b.chin ?? 0,
  };
}

function syncNpcRigs(time) {
  const dt = Math.min(0.06, Math.max(0, time - lastNpcTime));
  lastNpcTime = time;
  const hero = ragdoll.pelvisPos();
  const heroSpeed = ragdoll.speeds().linear;
  const alarmOn = simTime < crowdAlarm.until;
  // who is worth paying for this frame: the crowd near the camera, at full rate
  // up close, every other frame in the middle distance, and not at all past the
  // cull line. Their bodies never move on their own, so nothing drifts while off.
  const perf = CONFIG.performance;
  const camX = camera.position.x;
  const camZ = camera.position.z;
  const parity = Math.floor(simTime * 24) & 1;
  farBuildLeft = 2;
  for (const rig of npcRigs) {
    const here = rig.prop.body.translation();
    const camDist = Math.hypot(here.x - camX, here.z - camZ);
    if (!rig.active && camDist > perf.npcCull) {
      setNpcDrawn(rig, false, false);
      setNpcFar(rig, false, false);
      continue;
    }
    // Past the far line a standing visitor is one baked pose instead of twelve
    // live bodies: same silhouette at that distance, a tenth of the cost. The
    // moment they are hit they snap back to the real rig, so nothing a player
    // can interact with is ever the cheap version.
    const farZone = !rig.active && !rig.mascot && camDist > perf.npcFar && ensureNpcFar(rig);
    setNpcFar(rig, farZone, farZone && camDist <= perf.npcShadow, here);
    setNpcDrawn(rig, !farZone, camDist <= perf.npcShadow);
    // Far visitors show a baked silhouette; skip all pose maths for the hidden
    // near rig until they come back inside the near range or get hit.
    if (!rig.active && farZone) continue;
    if (!rig.active && camDist > perf.npcHalf && parity !== (rig.seed > 3.14 ? 1 : 0)) continue;
    if (!rig.active) {
      // still standing (or strolling): pose the held ragdoll on its collider
      const t = here;
      const dx = hero.x - t.x;
      const dz = hero.z - t.z;
      const heroDist = Math.hypot(dx, dz);
      const alarmDist = Math.hypot(t.x - crowdAlarm.x, t.z - crowdAlarm.z);
      const alarmThreat = alarmOn ? Math.max(0, 1 - alarmDist / Math.max(1, crowdAlarm.radius)) : 0;
      const focusOn = simTime < crowdFocus.until;
      const focusDist = Math.hypot(t.x - crowdFocus.x, t.z - crowdFocus.z);
      const focusThreat = focusOn ? Math.max(0, 1 - focusDist / Math.max(1, crowdFocus.radius)) : 0;
      const flyThreat = heroSpeed > 3.5 ? Math.max(0, 1 - heroDist / 11) : 0;
      // a wave at a body going over, and a cheer for a crash worth watching:
      // seeded, so it is always the same few people, never the whole street
      if (flyThreat > 0.55 && seededRoll(rig.seed, 1) < 0.3 && simTime - (rig.greetAt || -99) > 8) {
        rig.greetAt = simTime;
      }
      if (focusThreat > 0.45 && seededRoll(rig.seed, 2) < 0.24 && simTime - (rig.cheerAt || -99) > 10) {
        rig.cheerAt = simTime;
      }
      const spectator = rig.activity === 'spectate';
      let targetX = hero.x;
      let targetZ = hero.z;
      let alert = flyThreat;
      let cower = Math.max(alarmThreat * 0.92, flyThreat * 0.58);
      // the crash gets their eyes first; a real bang still wins and makes them duck
      if (focusThreat > 0.04 && alarmThreat <= 0.08) {
        targetX = crowdFocus.x;
        targetZ = crowdFocus.z;
        alert = Math.max(alert, 0.38 + focusThreat * 0.45);
        cower = Math.max(cower, focusThreat * 0.14);
      }
      if (alarmThreat > 0.08) {
        targetX = crowdAlarm.x;
        targetZ = crowdAlarm.z;
        alert = Math.max(alert, alarmThreat);
      }
      // fans on the sideline keep one eye on the flyer, even between bangs
      if (spectator && focusThreat <= 0.04 && alarmThreat <= 0.08 && heroDist < 20) {
        targetX = hero.x;
        targetZ = hero.z;
        alert = Math.max(alert, 0.36);
      }
      // Phase 09: the stall vendor turns to watch the runaway trolley roll by.
      const cartGlance = urbanCart && urbanCart.vendorId === rig.prop.id ? urbanCart.glancePoint(simTime) : null;
      if (cartGlance) {
        targetX = cartGlance.x;
        targetZ = cartGlance.z;
        alert = Math.max(alert, 0.55);
      }
      const targetYaw = Math.atan2(targetX - t.x, targetZ - t.z);
      let look = targetYaw - yawOf(rig.prop.body.rotation());
      look = Math.atan2(Math.sin(look), Math.cos(look));
      rig.react = {
        cower,
        // even a fleeing walker can throw a glance back over their shoulder
        look,
        alert,
      };
      rig.running = rig.prop.panic > 0.1;
      rig.courtAction = rig.prop.courtAction || '';
      // a walker stopped at a corner (or frozen by a flying body) should stand
      // and breathe, not keep marching on the spot; a scared walker runs
      const route = rig.prop.walk;
      const moving = (!!route || !!rig.prop.court) && (rig.prop.moveSpeed || 0) > 0.02;
      const naturalSpeed = route ? routeWorldSpeed(rig.prop) : 0.7;
      const walkTarget = moving
        ? clamp((rig.prop.moveSpeed || 0) / Math.max(0.18, naturalSpeed * 0.7), 0, 1)
        : 0;
      rig.walkBlend += (walkTarget - rig.walkBlend) * Math.min(1, dt * 9);
      const gaitKey = rig.activity === 'jog'
        ? 'jog'
        : rig.running ? 'brisk' : ((rig.anim && rig.anim.gait) || 'stroll');
      const gait = GAITS[gaitKey] || GAITS.stroll;
      // one phase cycle covers two steps; tie it to distance so the feet keep
      // up with the ground instead of skating underneath a fixed-speed body
      const stepLength = Math.max(0.18, 0.76 * Math.abs(Math.sin(gait.stride)));
      if (moving) {
        rig.phase += (Math.PI * (rig.prop.moveSpeed || 0) * dt) / stepLength;
      } else if (!rig.prop.sit) {
        const neutral = Math.round(rig.phase / Math.PI) * Math.PI;
        rig.phase += (neutral - rig.phase) * Math.min(1, dt * 7);
      }
      if (rig.phase > 628) rig.phase -= 628;
      poseNpc(rig, { x: t.x, y: npcPoseY(rig.prop) + (rig.prop.jump || 0), z: t.z }, yawOf(rig.prop.body.rotation()), time, rig.walkBlend);
    } else {
      rig.rig.clampSpeeds();
      // a thrown visitor who lands in a pool floats instead of lying on the tiles
      if (level.npcWater) {
        if (!rig.water) rig.water = { poolId: null };
        const wet = level.npcWater(dt, rig.rig, rig.water);
        if (wet && wet.enter) {
          const at = rig.rig.pelvisPos();
          splash({ x: at.x, z: at.z }, wet.enter.surface + 0.05, 'OOPS!', 0.9);
          audio.splash(0.8);
        }
      }
      flopBystander(rig, dt, camDist);
    }
    syncRigMeshes(rig.rig, rig.meshes);
  }
  syncBasketball(time);
}

/** A seated rider built from the same anatomy, riding until the bike is hit. */
function poseBikeRider(entry, bikePos, time) {
  const yaw = yawOf(entry.prop.body.rotation());
  const modelYaw = yaw + Math.PI / 2;
  const origin = {
    x: bikePos.x - Math.cos(yaw) * 0.3,
    y: bikePos.y + 0.2,
    z: bikePos.z - Math.sin(yaw) * 0.3,
  };
  const m = entry.rig.parts.reduce((map, part) => map.set(part.name, part), new Map());
  const lean = 0.3 + Math.sin(time * 1.2 + entry.prop.id.length) * 0.012;
  const torsoY = 0.3 * Math.cos(lean);
  const torsoZ = 0.3 * Math.sin(lean);
  npcSet(m.get('pelvis'), 0, 0, 0, modelYaw, 0, origin);
  npcSet(m.get('torso'), 0, torsoY, torsoZ, modelYaw, lean, origin);
  npcSet(m.get('head'), 0, torsoY + 0.31 * Math.cos(lean), torsoZ + 0.31 * Math.sin(lean),
    modelYaw + Math.sin(time * 0.5) * 0.12, lean - 0.08, origin);
  const shoulderY = torsoY + 0.13 * Math.cos(lean);
  const shoulderZ = torsoZ + 0.13 * Math.sin(lean);
  for (const s of [1, -1]) {
    const angle = lean - 0.92;
    const bend = 0.38;
    const upper = {
      x: s * 0.25,
      y: shoulderY - 0.15 * Math.cos(angle),
      z: shoulderZ - 0.15 * Math.sin(angle),
    };
    const elbow = {
      x: upper.x,
      y: upper.y - 0.15 * Math.cos(angle),
      z: upper.z - 0.15 * Math.sin(angle),
    };
    const lower = {
      x: elbow.x,
      y: elbow.y - 0.14 * Math.cos(angle - bend),
      z: elbow.z - 0.14 * Math.sin(angle - bend),
    };
    npcSet(m.get(s > 0 ? 'armUL' : 'armUR'), upper.x, upper.y, upper.z, modelYaw, angle, origin);
    npcSet(m.get(s > 0 ? 'armLL' : 'armLR'), lower.x, lower.y, lower.z, modelYaw, angle - bend, origin);
  }
  for (const s of [1, -1]) {
    const thighAngle = -1.05;
    const kneeAngle = 1.22;
    const hip = { x: s * 0.11, y: -0.1, z: 0 };
    const thigh = {
      x: hip.x,
      y: hip.y - 0.19 * Math.cos(thighAngle),
      z: hip.z - 0.19 * Math.sin(thighAngle),
    };
    const knee = {
      x: thigh.x,
      y: thigh.y - 0.19 * Math.cos(thighAngle),
      z: thigh.z - 0.19 * Math.sin(thighAngle),
    };
    const shin = {
      x: knee.x,
      y: knee.y - 0.19 * Math.cos(thighAngle + kneeAngle),
      z: knee.z - 0.19 * Math.sin(thighAngle + kneeAngle),
    };
    npcSet(m.get(s > 0 ? 'thighL' : 'thighR'), thigh.x, thigh.y, thigh.z, modelYaw, thighAngle, origin);
    npcSet(m.get(s > 0 ? 'shinL' : 'shinR'), shin.x, shin.y, shin.z, modelYaw, thighAngle + kneeAngle, origin);
  }
}

function syncBikeRigs(time) {
  const dt = Math.min(0.06, Math.max(0, time - lastBikeTime));
  lastBikeTime = time;
  for (const entry of bikeRigs) {
    if (!entry.active) {
      const t = entry.prop.body.translation();
      poseBikeRider(entry, t, time);
    } else {
      entry.rig.clampSpeeds();
      // a rider thrown off the bike is a body on the road like any other
      const p = entry.rig.pelvisPos();
      const camDist = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
      flopBystander(entry, dt, camDist);
    }
    syncRigMeshes(entry.rig, entry.meshes);
  }
}

/* ---------------------------------------------------------------- explosions */

function explode(prop, chainDepth = 0) {
  if (!prop.armed) return;
  prop.armed = false;
  prop.chainQueued = false;
  dropBlastChain(prop);
  const at = prop.body.translation();
  const centre = { x: at.x, y: at.y, z: at.z };
  if (challenge) challengeExploded(chainDepth + 1, centre);
  // in the water park the water is whichever pool the bomb is floating in, so a
  // depth charge throws that pool and not the hotel's
  const parkPool = IS_PARK ? parkPoolAt(centre.x, centre.z) : null;
  const inPool = prop.inPool === true || !!parkPool;
  const inFountain = prop.fountain === true;
  const wet = inPool || inFountain;
  const food = prop.foodKind ? CONFIG.explosion.food?.[prop.foodKind] : null;
  // both bodies of water erupt the same way, just at different sizes
  const water = inFountain ? FOUNTAIN : parkPool || HOTEL.pool;

  // the crate itself is gone: park it under the world until the next reset
  prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  prop.body.setTranslation({ x: centre.x, y: -60, z: centre.z }, true);
  const mesh = propMeshes.get(prop.id);
  if (mesh) mesh.visible = false;

  const palette = food
    || (inFountain ? CONFIG.explosion.fountainWater : null)
    || (inPool ? {
      fire: 0x5fd8ff, core: 0xffffff, ring: 0xc9f7ff, light: 0x9de8ff,
      label: 'POOL ERUPTION!', bits: [0x6fd6ee, 0xe8fbff, 0x3fa8c8],
    } : null);
  const ringY = wet ? water.surface + 0.04 : undefined;
  spawnBlast(centre, inFountain ? 1.8 : inPool ? 1.7 : food ? 1.45 : 1.3, palette ? { ...palette, ringY } : undefined);
  blastNpcs(centre, wet ? 3.6 : 3.0, wet ? 10 : 8);

  if (effects) {
    effects.shatter(
      { x: centre.x, y: centre.y + 0.4, z: centre.z },
      { strength: inFountain ? 4.6 : inPool ? 3.4 : 2.6, color: palette ? palette.bits[0] : 0x6f6252, count: inFountain ? 46 : inPool ? 30 : 20 }
    );
  }
  if (!wet && !food) {
    debris.burst(centre, {
      count: 18, size: [0.46, 0.24, 0.38], color: 0x8a5a33, spread: 9, up: 9.5, life: 7, density: 1.6, bounce: 0.3,
    });
    debris.burst(centre, {
      count: 8, size: [0.3, 0.2, 0.28], color: 0x30322f, spread: 6.5, up: 7, life: 6, density: 1.2, bounce: 0.2,
    });
  }
  dust.puff(
    { x: centre.x, y: centre.y + 0.4, z: centre.z },
    { color: wet ? 0xdff6ff : 0x6a6154, count: inFountain ? 34 : 18, size: inFountain ? 1.5 : 1.05, speed: inFountain ? 6.4 : 4.5, life: 1.15, up: inFountain ? 4.2 : 2.6 }
  );
  hud.pulse(3);
  shake = CONFIG.explosion.shake * (inFountain ? 2.4 : inPool ? 1.5 : 1);
  fovKick = Math.max(fovKick, inFountain ? 1.15 : inPool ? 0.85 : 0.6);
  audio.boom(inFountain ? 2 : inPool ? 1.5 : 1.1);
  scareCrowd(centre.x, centre.z, inFountain ? 44 : inPool ? 28 : 20, inFountain ? 12 : 7);
  // Every bang pays, including the chained ones: one pool bomb or one cart can
  // turn into a proper score avalanche.
  // the fountain pays its jackpot once: chained crates in the same pool still
  // pay the ordinary crate bonus, so the number stays readable
  const jackpot = inFountain && !fountainBlown ? (SCORE.fountainBonus ?? CONFIG.explosion.fountainBonus) : 0;
  if (jackpot) fountainBlown = true;
  const award = jackpot || SCORE.explosionBonus || CONFIG.explosion.bonus;
  addPoints(award);
  // a bang is an impact of its own: it counts in the log, the results card and
  // the replay exactly as a prop hit does
  noteImpact({
    kind: 'blast',
    id: prop.id,
    name: prop.name || (inFountain ? 'FOUNTAIN' : 'EXPLOSION'),
    type: prop.type,
    speed: 20 + chainDepth * 4,
    strength: inFountain ? 2.4 : 1.8,
    damage: inFountain ? 99 : 70,
    points: award,
    at: centre,
  });
  {
    const screen = toScreen(centre.x, centre.y + 1.1, centre.z);
    const text = jackpot ? `FOUNTAIN ERUPTION!  +${award}` : `BOOM!  +${award}`;
    hud.floater(text, screen.x, screen.y - 10, 'combo');
  }

  if (wet) {
    // A bomb under the water throws a real column into the air: a broad foam
    // splash on the surface, a second blue flash and a fistful of water chunks.
    splash({ x: centre.x, z: centre.z }, water.surface, palette.label, inFountain ? 3.4 : 1);
    spawnBlast(
      { x: centre.x, y: water.surface, z: centre.z },
      inFountain ? 1.6 : 1.35,
      { fire: 0x7fe8ff, core: 0xffffff, ring: 0xbff4ff, light: 0xc9f7ff, ringY: water.surface + 0.04 }
    );
    dust.puff(
      { x: centre.x, y: water.surface + 0.08, z: centre.z },
      { color: 0xc8f4ff, count: inFountain ? 60 : 38, size: 0.72, speed: 7.2, life: 0.95, up: inFountain ? 15 : 8 }
    );
    for (const color of palette.bits) {
      debris.burst(
        { x: centre.x, y: water.surface + 0.2, z: centre.z },
        { count: inFountain ? 26 : 14, size: [0.3, 0.2, 0.3], color, spread: inFountain ? 11 : 6.4, up: inFountain ? 17 : 10, life: 2.6, density: 0.5, bounce: 0.35 }
      );
    }
    if (inFountain) fountainEruption(centre);
  } else if (food) {
    // Different carts throw different food: salsa, gelato, lemonade. Same bang,
    // but the colour of the mess tells you which cart just went up.
    for (const color of food.bits) {
      debris.burst(
        { x: centre.x, y: centre.y + 0.45, z: centre.z },
        { count: 9, size: [0.24, 0.16, 0.24], color, spread: 6.5, up: 7.5, life: 4.2, density: 0.55, bounce: 0.3 }
      );
    }
    dust.puff(
      { x: centre.x, y: centre.y + 0.5, z: centre.z },
      { color: food.bits[0], count: 18, size: 0.5, speed: 4.2, life: 0.7, up: 3.4 }
    );
    const screen = toScreen(centre.x, centre.y + 1.1, centre.z);
    hud.floater(food.label, screen.x, screen.y, 'combo');
  }

  const cfg = inFountain
    ? { ...CONFIG.explosion, ...CONFIG.explosion.fountain }
    : inPool
      ? { ...CONFIG.explosion, ...CONFIG.explosion.pool }
      : CONFIG.explosion;
  // A park depth charge launches you clear of the water without posting you into
  // orbit: half the fountain pool's punch is still a very silly arc.
  if (parkPool) cfg.ragdollPower *= 0.5;
  // an underwater bang throws you clear of the water: the pool lets go of the
  // body for a beat so the impulse is a launch, not a drag
  if (IS_PARK && parkPool) level.blastKick(simTime);
  applyBlast(ragdoll, level.props, prop, centre, cfg);
  // close enough to the fireball and something in the body gives way
  {
    const body = ragdoll.pelvisPos();
    const near = Math.hypot(body.x - centre.x, body.y - centre.y, body.z - centre.z);
    if (near < cfg.radius) {
      injuries.hit('torso', 'heavy');
      const parts = ['head', 'thighL', 'armUL', 'armUR', 'thighR'];
      const worst = parts[Math.floor(Math.random() * parts.length)];
      injuries.hit(worst, 'extreme');
      if (bodyDamage) {
        bodyDamage.hit('torso', 2);
        bodyDamage.hit(worst, 3);
      }
    }
  }
  breachShops(centre);

  // The pool bombs and the food carts set each other off. A queue keeps the
  // bang readable (one cart, then its neighbours a beat later) instead of all
  // three landing on the same frame.
  // scenery inside the blast counts as wrecked, once, so the challenge run can
  // tell a barrel going off in an empty street from one that takes the corner
  if (challenge && challenge.rules) {
    for (const other of level.props) {
      if (other === prop || other.explosive || other.challenge || other.blastScored) continue;
      const t = other.body.translation();
      if (Math.hypot(t.x - centre.x, t.y - centre.y, t.z - centre.z) > (CONFIG.explosion.propRadius || 6.6)) continue;
      other.blastScored = true;
      challenge.rules.event('destroy');
    }
  }

  if (wet || food) {
    if (chainDepth < 3) chainNearbyExplosives(prop, centre, chainDepth);
  } else if (chainDepth < (CONFIG.explosion.dryChainDepth || 8)) {
    // on dry land a barrel still sets off its neighbours, just tighter
    chainNearbyExplosives(prop, centre, chainDepth, CONFIG.explosion.dryChainRadius || 5.72);
  }
}

/** The plaza fountain letting go: the centrepiece blows apart, water goes
 *  everywhere at once and the pool is left as a steaming wreck. */
function fountainEruption(centre) {
  if (fountain) {
    fountain.top.visible = false;
    if (fountain.water && fountain.water.material) fountain.water.material.opacity = 0.35;
  }
  // the bowls come down as stone, thrown wide over the paving
  debris.burst(
    { x: FOUNTAIN.x, y: 1.7, z: FOUNTAIN.z },
    { count: 28, size: [0.72, 0.5, 0.62], color: 0xb6b0a2, spread: 13, up: 16, life: 8, density: 1.8, bounce: 0.28 }
  );
  debris.burst(
    { x: FOUNTAIN.x, y: 3.2, z: FOUNTAIN.z },
    { count: 16, size: [0.5, 0.34, 0.45], color: 0x8b857a, spread: 11, up: 14, life: 7, density: 1.4, bounce: 0.25 }
  );
  // water everywhere: columns thrown out in a ring right across the plaza
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 + 0.35;
    const r = 2.6 + (i % 4) * 1.9;
    const x = FOUNTAIN.x + Math.cos(a) * r;
    const z = FOUNTAIN.z + Math.sin(a) * r;
    dust.puff(
      { x, y: FOUNTAIN.surface + 0.3, z },
      { color: 0xd8f6ff, count: 16, size: 0.9, speed: 5.8, life: 1.4, up: 10 }
    );
    debris.burst(
      { x, y: FOUNTAIN.surface + 0.5, z },
      {
        count: 10, size: [0.26, 0.18, 0.26], color: i % 2 ? 0xc9f2ff : 0x5fc4e6,
        spread: 8, up: 12 + (i % 5), life: 3.4, density: 0.45, bounce: 0.3,
      }
    );
  }
  hud.notice({ text: 'FOUNTAIN ERUPTION!', tone: 'massive' });
  audio.splash(1.4);
}

/** Queue every armed explosive close to a blast, once each. */
function chainNearbyExplosives(source, centre, chainDepth, radiusOverride = 0) {
  const radius = radiusOverride || CONFIG.explosion.chainRadius || 0;
  if (!(radius > 0)) return;
  for (const other of level.props) {
    if (other === source || !other.explosive || !other.armed || other.chainQueued) continue;
    const t = other.body.translation();
    if (Math.hypot(t.x - centre.x, t.y - centre.y, t.z - centre.z) > radius) continue;
    other.chainQueued = true;
    const entry = {
      other,
      chainDepth,
      remaining: (CONFIG.explosion.chainDelay || 0.09) * 1000,
      started: 0,
      timer: null,
    };
    chainPending.set(other, entry);
    armBlastChain(entry);
  }
}

/** Start (or restart) the fuse for one queued chain bang. */
function armBlastChain(entry) {
  entry.started = performance.now();
  const timer = window.setTimeout(() => {
    entry.timer = null;
    chainTimers.delete(timer);
    if (chainPending.get(entry.other) !== entry) return;
    chainPending.delete(entry.other);
    entry.other.chainQueued = false;
    if (!app.playing) return;
    if (paused || (game.state !== 'live' && game.state !== 'ending')) return;
    if (entry.other.armed) explode(entry.other, entry.chainDepth + 1);
  }, Math.max(0, entry.remaining));
  entry.timer = timer;
  chainTimers.add(timer);
}

/** Pausing freezes every fuse; the queue stays queued and resumes later. */
function freezeBlastChains() {
  const now = performance.now();
  for (const entry of chainPending.values()) {
    if (entry.timer === null) continue;
    window.clearTimeout(entry.timer);
    chainTimers.delete(entry.timer);
    entry.timer = null;
    entry.remaining = Math.max(0, entry.remaining - (now - entry.started));
  }
}

/** Resume the fuses that the pause froze, using the time they had left. */
function resumeBlastChains() {
  if (!app.playing || paused || game.state === 'paused') return;
  for (const entry of chainPending.values()) {
    if (entry.timer === null) armBlastChain(entry);
  }
}

/** Cancel and forget one queued explosive without touching the others. */
function dropBlastChain(prop) {
  prop.chainQueued = false;
  const entry = chainPending.get(prop);
  if (!entry) return;
  if (entry.timer !== null) {
    window.clearTimeout(entry.timer);
    chainTimers.delete(entry.timer);
    entry.timer = null;
  }
  chainPending.delete(prop);
}

/** A reset cancels every queued chain so a new turn never inherits an old bang. */
function clearBlastChains() {
  for (const timer of chainTimers) window.clearTimeout(timer);
  chainTimers.clear();
  for (const entry of chainPending.values()) {
    if (entry.timer !== null) window.clearTimeout(entry.timer);
    entry.timer = null;
    if (entry.other) entry.other.chainQueued = false;
  }
  chainPending.clear();
}

/** Only a blast opens a shop: the shell comes apart, the glass goes, and the
 *  inside is suddenly somewhere you can be thrown into. */
function breachShops(centre) {
  for (const shop of level.shops) {
    if (shop.broken) continue;
    const d = Math.hypot(shop.def.x - centre.x, shop.def.z - centre.z);
    if (d > CONFIG.explosion.shopRadius) continue;
    shop.broken = true;
    for (const wall of shop.walls) wall.setEnabled(false);
    // a chimney on a shop that has just been blown apart goes with it
    const chim = chimneys.find((c) => c.shop === shop.id);
    if (chim) {
      chim.used = true;
      if (chim.colliderRefs) for (const col of chim.colliderRefs) col.setEnabled(false);
    }
    const group = shopGroups.get(shop.id);
    if (group) group.visible = false;
    const win = level.props.find((p) => p.id === shop.def.windowId);
    if (win && !win.broken) breakProp(win);

    for (let i = 0; i < 3; i += 1) {
      debris.burst(
        {
          x: shop.def.x + (Math.random() - 0.5) * 4.4,
          y: 0.9 + Math.random() * 2.1,
          z: shop.def.z + (Math.random() - 0.5) * 2.2,
        },
        {
          count: 14,
          size: [0.46, 0.22, 0.3],
          color: i % 2 ? 0x9d8a76 : 0x8a7a68,
          spread: 6,
          up: 5,
          life: 9,
          density: 1.9,
        }
      );
    }
    addPoints(SCORE.shopBonus);
    const screen = toScreen(shop.def.x, 2.4, shop.def.z);
    hud.floater(`SHOP WRECKED +${SCORE.shopBonus}`, screen.x, screen.y, 'combo');
    audio.hit('sign');
  }
}

/** A tree, a window or a billboard giving way: the prop leaves the world and
 *  whatever it was made of flies around as debris. */
function breakProp(prop, strength = 1) {
  prop.broken = true;
  if (challenge) challengeDestroyed(prop);
  if (prop.type === 'billboard') noteMission('billboard');
  const at = prop.body.translation();
  const rot = prop.body.rotation();
  scareCrowd(at.x, at.z, 10 + 3 * strength, 5);
  prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  prop.body.setTranslation({ x: at.x, y: -80, z: at.z }, true);
  const mesh = propMeshes.get(prop.id);
  if (mesh) mesh.visible = false;
  creditDestroy(prop, strength, at);

  // The damage the player caused is noticed by the character: a wreck this close
  // makes a body on the ground flinch and complain about it.
  if (floorLife && ragdoll) {
    const body = ragdoll.pelvisPos();
    const near = Math.hypot(body.x - at.x, body.z - at.z) <= CONFIG.floorLife.startleRadius;
    if (near && floorLife.startle(at, simTime, ragdoll)) {
      audio.ache(Math.max(0.35, painLevel()), { pan: bodyPan(body), delay: 0.12 });
    }
  }

  const spin = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
  const base = new THREE.Vector3(at.x, at.y, at.z);
  const panel = new THREE.Vector3(0, 2.75, 0).applyQuaternion(spin).add(base);

  if (prop.breakable === 'glass') {
    // The whole sheet goes: shards tiled across the pane, thrown out from it and
    // carried off the wall, so a big window reads as a lot more damage than a
    // small one.
    const pieces = breakers.piecesFor(prop, { strength });
    const local = new THREE.Vector3();
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(spin);
    const outward = 1.5 * Math.min(2.2, Math.max(0.6, strength));
    for (const piece of pieces) {
      local.set(piece.x, piece.y, piece.z).applyQuaternion(spin);
      debris.spawn(
        { x: base.x + local.x, y: base.y + local.y, z: base.z + local.z },
        {
          size: piece.size,
          color: piece.color,
          density: piece.density,
          life: piece.life,
          bounce: 0.32,
          spin: piece.spin,
          vel: {
            x: piece.vx + normal.x * outward,
            y: piece.vy + 0.5,
            z: piece.vz + normal.z * outward,
          },
        }
      );
    }
    if (!pieces.length) {
      debris.burst({ x: base.x, y: base.y, z: base.z }, {
        count: 18,
        size: [0.36, 0.34, 0.05],
        color: 0xc9edf8,
        spread: 4.4,
        up: 3.2,
        life: 8,
        density: 1.8,
        bounce: 0.35,
      });
    }
    // the frame stays hanging for a beat before the last bits drop
    if (effects) {
      effects.shatter({ x: base.x, y: base.y + 0.4, z: base.z }, {
        strength: 1.2 + Math.min(1, pieces.length / 40),
        glass: true,
        color: 0xd6effb,
        count: Math.min(40, Math.max(12, pieces.length)),
      });
    }
    hud.pulse(2);
    audio.breakSound('glass', 1.4);
    creditGlassBreak(prop, base, pieces.length);
    return;
  }

  // billboard: tear the ad into six boards, each carrying its own piece of the picture
  const tex = billboardTexture(prop.ad || 0);
  for (let ty = 0; ty < 2; ty += 1) {
    for (let tx = 0; tx < 3; tx += 1) {
      const tile = tex.clone();
      tile.needsUpdate = true;
      tile.repeat.set(1 / 3, 1 / 2);
      tile.offset.set(tx / 3, ty / 2);
      const local = new THREE.Vector3((tx - 1) * 1.52, 2.28 + ty * 0.98, 0);
      local.applyQuaternion(spin).add(base);
      debris.spawn(
        { x: local.x, y: local.y, z: local.z },
        {
          size: [1.48, 0.95, 0.11],
          material: new THREE.MeshLambertMaterial({ map: tile, side: THREE.DoubleSide }),
          vel: {
            x: (tx - 1) * 2.4 + (Math.random() - 0.5),
            y: 2.6 + ty * 1.6,
            z: (Math.random() - 0.5) * 1.6,
          },
          spin: 5,
          life: 13,
          density: 2.2,
        }
      );
    }
  }
  if (effects) effects.shatter({ x: panel.x, y: panel.y, z: panel.z }, { strength: 1.6, color: 0x8f8578, count: 14 });
  hud.pulse(2);
  audio.breakSound('panel', 1.2);
}

/* ------------------------------------------------------ breakable objects */

/** Land damage on a breakable prop. Weak knocks bounce off here, so a nudge never
 *  destroys anything; enough damage (or one huge hit) takes the object apart. */
function applyBreak(res) {
  if (!res || res.damage <= 0) return false;
  const at = res.prop.body.translation();
  if (!res.broke) {
    // cracked but still standing: a puff of splinters and dust as a warning
    dust.puff({ x: at.x, y: at.y + 0.4, z: at.z }, { color: 0xb9a488, count: 3, size: 0.32, speed: 1.3, life: 0.4 });
    return false;
  }
  breakIntoDebris(res.prop, res.kind, { strength: res.strength, dirX: res.dirX, dirZ: res.dirZ });
  return true;
}

/** Retire the prop and hand its pieces to the debris pool, thrown along the hit. */
function breakIntoDebris(prop, kind, { strength = 1, dirX = 0, dirZ = 0 } = {}) {
  const at = prop.body.translation();
  const rot = prop.body.rotation();
  const quat = new THREE.Quaternion(rot.x, rot.y, rot.z, rot.w);
  scareCrowd(at.x, at.z, 12 + 3 * strength, 5);

  prop.broken = true;
  prop.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  prop.body.setTranslation({ x: at.x, y: -80, z: at.z }, true);
  const mesh = propMeshes.get(prop.id);
  if (mesh) mesh.visible = false;
  // scenery drawn by the level itself (the park's balloon bunches and bulb
  // strings) hides through its own handle, the way a felled tree does
  if (typeof prop.hideVisual === 'function') prop.hideVisual();
  creditDestroy(prop, strength, at);

  const dir = new THREE.Vector2(dirX, dirZ);
  if (dir.lengthSq() < 0.01) dir.set(0, 1);
  dir.normalize();

  const pieces = breakers.piecesFor(prop, {
    strength,
    // a sign keeps its painted colour in the shards, so the wreck still reads as a sign
    color: kind === 'panel' ? prop.color : kind === 'sign' ? (prop.signBg ?? prop.color ?? null) : null,
  });
  const local = new THREE.Vector3();
  const carry = Math.min(2.2, Math.max(0.4, strength)) * 1.5;
  for (const piece of pieces) {
    local.set(piece.x, piece.y, piece.z).applyQuaternion(quat);
    debris.spawn(
      { x: at.x + local.x, y: at.y + local.y, z: at.z + local.z },
      {
        size: piece.size,
        color: piece.color,
        density: piece.density,
        life: piece.life,
        bounce: 0.15,
        spin: piece.spin,
        vel: {
          x: piece.vx + dir.x * piece.push * carry,
          y: piece.vy,
          z: piece.vz + dir.y * piece.push * carry,
        },
      }
    );
  }

  dust.puff({ x: at.x, y: at.y + 0.3, z: at.z }, { color: 0xc7bda9, count: 6, size: 0.55, speed: 2.4, life: 0.6 });
  if (effects) {
    effects.shatter({ x: at.x, y: at.y + 0.2, z: at.z }, {
      strength: Math.max(0.8, strength),
      color: kind === 'glass' ? 0xd9eefb : 0xc7bda9,
      glass: kind === 'glass',
      count: pieces.length,
    });
  }
  hud.pulse(2);
  shake = Math.max(shake, 0.18);
  audio.breakSound(kind, strength);
  if (kind === 'glass') creditGlassBreak(prop, at, pieces.length);
}

/** Prop into prop. A crate that lands on another crate can break it: this is the
 *  chain reaction, and the reason the impact speed matters more than the push. */
function chainDamage(a, b) {
  const res = breakers.chain(a, b);
  if (!res.length) return;
  const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
  creditChain(key, a.body.translation());
  for (const r of res) applyBreak(r);
}

/** A flung chunk of debris hitting a prop chips it, but only if it is moving. */
function debrisStrike(item, prop) {
  if (!prop || prop.broken) return;
  const v = item.body.linvel();
  const speed = Math.hypot(v.x, v.y, v.z);
  const res = breakers.debrisHit(prop, speed);
  if (!res) return;
  if (res.damage > 0) creditChain(`debris|${prop.id}`, prop.body.translation());
  applyBreak({ ...res, dirX: v.x, dirZ: v.z });
}

/** The flyer clipped a helicopter: pay out, then bring that one down. */
function hitHeli(rig, part) {
  const h = rig || heli;
  if (!h || !h.hit()) return;
  noteMission('helicopter');
  noteActivity();
  addPoints(SCORE.heliBonus);
  const p = h.position();
  const screen = toScreen(p.x, p.y, p.z);
  hud.floater(`HELICOPTER +${SCORE.heliBonus}`, screen.x, screen.y, 'combo');
  hud.floater('IT IS GOING DOWN!', screen.x, screen.y - 34, 'mult');
  audio.hit('vehicle');
  audio.whoosh();
}

/** Where the helicopter lands: a much bigger blast than a crate. */
function heliExplode(p) {
  const centre = { x: p.x, y: Math.max(0.9, p.y), z: p.z };
  scareCrowd(centre.x, centre.z, 24, 7);
  spawnBlast(centre, 2.1);
  spawnBlast({ x: centre.x + 1.9, y: centre.y + 0.5, z: centre.z - 1.4 }, 1.5);
  spawnBlast({ x: centre.x - 1.6, y: centre.y + 0.2, z: centre.z + 1.3 }, 1.2);
  if (effects) effects.shatter(centre, { strength: 3, color: 0x4a4640, count: 24 });
  hud.pulse(3);
  shake = CONFIG.explosion.shake * 2.1;
  audio.boom(1.8);
  // a second, smaller blast a beat later so it reads as a real crash site
  heliBlastTimer = window.setTimeout(() => {
    heliBlastTimer = 0;
    if (paused || !app.playing) return;
    if (game.state !== 'live' && game.state !== 'ending') return;
    spawnBlast({ x: centre.x + 1.1, y: centre.y + 0.6, z: centre.z + 0.9 }, 1.6);
    audio.boom(0.9);
  }, 210);
  debris.burst(centre, {
    count: 26,
    size: [0.62, 0.34, 0.46],
    color: 0x2b3037,
    spread: 9,
    up: 9,
    life: 12,
    density: 3,
  });
  debris.burst(centre, {
    count: 16,
    size: [0.42, 0.22, 0.32],
    color: 0xb5472f,
    spread: 7.5,
    up: 8,
    life: 10,
    density: 2,
  });
  // smoke and dust rolling off the wreck
  debris.burst(centre, {
    count: 12,
    size: [1.1, 0.8, 1.0],
    color: 0x3b3f45,
    spread: 4.5,
    up: 4.5,
    life: 13,
    density: 0.6,
  });
  // the same +10% as every other blast: reach only, power untouched
  applyBlast(ragdoll, level.props, null, centre, {
    radius: 11.55,     // was 10.5
    ragdollPower: 22,
    propRadius: 12.65, // was 11.5
    propPower: 15,
    propMaxSpeed: 9,
    upBias: 0.7,
  });
}

/* ------------------------------------------------------------ haunted manor */

/** Live state of the manor: the beat the flyer is inside, and whether the door
 *  is waiting for another visitor. */
const haunt = { t: -1, armed: true, ambT: 0 };
/** The castle chute: the open gate takes the flyer and the back door throws it
 *  out toward the east of the park. One quick beat. */
const castleChute = { t: -1, armed: true, active: false };
const hauntPuffs = [];
const hauntGeo = new THREE.SphereGeometry(1, 10, 8);

function hauntPuff(x, y, z, size, color) {
  if (hauntPuffs.length > 10) return;
  const mesh = new THREE.Mesh(
    hauntGeo,
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  mesh.position.set(x, y, z);
  mesh.scale.setScalar(0.22 * size);
  scene.add(mesh);
  hauntPuffs.push({ mesh, age: 0, life: 1.2, size });
}

function updateHauntPuffs(dt) {
  for (let i = hauntPuffs.length - 1; i >= 0; i -= 1) {
    const p = hauntPuffs[i];
    p.age += dt;
    const t = p.age / p.life;
    p.mesh.scale.setScalar((0.3 + t * 2.3) * p.size);
    p.mesh.material.opacity = 0.8 * (1 - t);
    p.mesh.position.y += dt * 0.9;
    if (t >= 1) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      hauntPuffs.splice(i, 1);
    }
  }
}

function setHeroVisible(on) {
  for (const mesh of ragMeshes.values()) mesh.visible = on;
  if (heroSkinned && heroSkinned.root) heroSkinned.root.visible = on;
}

/** Let the manor go of the flyer when a turn resets, mid-beat or not. */
function cancelHaunt() {
  haunt.t = -1;
  haunt.armed = true;
  haunt.ambT = 0;
  for (const p of hauntPuffs) {
    scene.remove(p.mesh);
    p.mesh.material.dispose();
  }
  hauntPuffs.length = 0;
  setHeroVisible(true);
}

/** The manor, when a body gets too close: the door takes it and the chimney
 *  throws it back out. Neither the pull nor the throw is a silent teleport. */
function startHaunt() {
  const h = level.haunt;
  const d = h.door;
  haunt.t = 0;
  // the door's creak is at full strength on entry; the ambient creak below
  // builds up gradually as the flyer walks or lunges closer to the porch
  audio.hauntCreak(0, 0.85);
  for (let i = 0; i < 3; i += 1) {
    // the puffs sit in the doorway, which faces whichever way the house is turned
    const sw = (Math.random() - 0.5) * 1.8;
    hauntPuff(d.x + h.axis.x * 0.5 + h.side.x * sw, 1.0 + i * 0.55, d.z + h.axis.z * 0.5 + h.side.z * sw, 0.8, 0xffc06a);
  }
  hud.pulse(2);
}

function checkHaunt() {
  if (game.state !== 'live' || !level.haunt || haunt.t >= 0) return;
  const p = ragdoll.pelvisPos();
  const inside = inHauntDoor(level.haunt.zone, p);
  if (!inside) {
    haunt.armed = true;
    return;
  }
  if (!haunt.armed) return;
  haunt.armed = false;
  startHaunt();
}

function updateHaunt(dt) {
  updateHauntPuffs(dt);
  // the house creaks and sighs at anyone standing near it, panned by side
  if (level.haunt && game.state === 'live') {
    haunt.ambT -= dt;
    if (haunt.ambT <= 0) {
      const p = ragdoll.pelvisPos();
      const dx = p.x - level.haunt.door.x;
      const dz = p.z - level.haunt.door.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 26) {
        // the creak starts quiet and far away, gets higher and louder and
        // comes more often the closer the flyer gets to the door
        const prox = Math.max(0, Math.min(1, 1 - dist / 26));
        haunt.ambT = 4.1 - prox * 2.1 + Math.random() * (0.9 - prox * 0.5);
        const pan = Math.max(-0.8, Math.min(0.8, dx / 26));
        if (Math.random() < 0.75) audio.hauntCreak(pan, 0.18 + prox * prox * 0.82);
        else audio.hauntGhost(pan);
      }
    }
  }
  if (haunt.t < 0) return;

  const before = haunt.t;
  haunt.t += dt;
  const h = level.haunt;
  const d = h.door;
  const ex = h.exit;
  // the hall is a place in the house's own frame: the house is turned to face
  // the sling, so the hall, the doorway puffs and the chimney throw all turn with it
  const hall = h.hall;
  const T = HAUNT_TIMING;

  if (before < T.swallow && haunt.t >= T.swallow) {
    // the clear doorway takes the flyer: the dark of the hall covers the meshes
    setHeroVisible(false);
    ragdoll.place({ x: hall.x, y: hall.y, z: hall.z }, 0);
    audio.hauntDoor(0.1);
    for (let i = 0; i < 3; i += 1) {
      const sw = (Math.random() - 0.5) * 1.6;
      hauntPuff(d.x + h.axis.x * 0.5 + h.side.x * sw, 1.0 + i * 0.55, d.z + h.axis.z * 0.5 + h.side.z * sw, 0.75, 0xffb85c);
    }
  }
  if (haunt.t >= T.swallow && haunt.t < T.launch) {
    // held in the doorway hall: out of sight but still in the world
    ragdoll.place({ x: hall.x, y: hall.y, z: hall.z }, 0);
  }
  if (before < T.launch && haunt.t >= T.launch) {
    // one beat: ghost laugh, chimney puff, launch and the single score event
    ragdoll.place({ x: ex.x, y: ex.y, z: ex.z }, 0);
    setHeroVisible(true);
    ragdoll.launch(h.throwDir, 18, 9);
    audio.launch(1);
    audio.hauntGhost(0.35);
    audio.hauntLaugh(0.35);
    for (let i = 0; i < 6; i += 1) {
      hauntPuff(ex.x, ex.y + 0.5 + i * 0.35, ex.z + (Math.random() - 0.5) * 2.2, 1.2, 0xffd5a0);
    }
    const got = scorer.beat({ time: simTime, points: SCORE.haunt, strength: 1.4 });
    addPoints(got.points);
    const screen = toScreen(ex.x, ex.y + 1.8, ex.z);
    hud.floater(`BOO! +${got.points}`, screen.x, screen.y, 'combo');
    hud.pulse(3);
    specialCam.kind = 'haunt';
    specialCam.until = simTime + 2.2;
    // snap the chase round to the chimney side immediately, so the flyer is
    // already centred on the first frame of the launch instead of lagging off top
    const lyaw = Math.atan2(h.throwDir.z, h.throwDir.x);
    cam.yaw = lyaw;
    cam.pos.set(ex.x - Math.cos(lyaw) * 11, ex.y + 2.6, ex.z - Math.sin(lyaw) * 11);
    cam.look.set(ex.x + Math.cos(lyaw) * 2.5, ex.y + 0.5, ex.z + Math.sin(lyaw) * 2.5);
  }
  if (haunt.t > T.end) haunt.t = -1;
}

/* --------------------------------------------------------------- castle chute */

/** Let the castle chute go of the flyer when a turn resets, mid-beat or not. */
function cancelCastleChute() {
  castleChute.t = -1;
  castleChute.armed = true;
  if (castleChute.active) {
    castleChute.active = false;
    setHeroVisible(true);
  }
}

/** The open gate takes the flyer: yellow lantern dust, a door creak and a pulse. */
function startCastleChute() {
  const c = level.castleChute;
  castleChute.t = 0;
  castleChute.active = true;
  audio.hauntCreak(0, 0.55);
  for (let i = 0; i < 3; i += 1) {
    hauntPuff(c.door.x - 0.2, 1.5 + i * 0.8, c.door.z + (Math.random() - 0.5) * 2.0, 0.8, 0xffd75e);
  }
  hud.pulse(2);
}

function checkCastleChute() {
  if (game.state !== 'live' || !level.castleChute || castleChute.t >= 0) return;
  const p = ragdoll.pelvisPos();
  const inside = inCastleDoor(level.castleChute.zone, p);
  if (!inside) {
    castleChute.armed = true;
    return;
  }
  if (!castleChute.armed) return;
  castleChute.armed = false;
  startCastleChute();
}

/** The gate takes the flyer, the hall hides it for a beat, and the back door
 *  spits it out toward the east of the park with force. */
function updateCastleChute(dt) {
  if (castleChute.t < 0) return;
  const before = castleChute.t;
  castleChute.t += dt;
  const c = level.castleChute;
  const T = CASTLE_CHUTE_TIMING;
  const hold = { x: c.hall.frontX + 1.6, y: c.hall.floorY + 1.1, z: c.door.z };

  if (before < T.swallow && castleChute.t >= T.swallow) {
    // the doorway takes the flyer: hidden inside the hall while the back door
    // gets ready to throw it out
    setHeroVisible(false);
    ragdoll.place(hold, 0);
    audio.hauntDoor(0.1);
    for (let i = 0; i < 3; i += 1) {
      hauntPuff(c.door.x - 0.3, 1.4 + i * 0.7, c.door.z + (Math.random() - 0.5) * 1.8, 0.75, 0xffe28a);
    }
  }
  if (castleChute.t >= T.swallow && castleChute.t < T.launch) {
    ragdoll.place(hold, 0);
  }
  if (before < T.launch && castleChute.t >= T.launch) {
    const ex = c.exit;
    ragdoll.place({ x: ex.x, y: ex.y, z: ex.z }, 0);
    setHeroVisible(true);
    ragdoll.launch(CASTLE_CHUTE.dir, CASTLE_CHUTE.speed, CASTLE_CHUTE.spin);
    audio.launch(1);
    for (let i = 0; i < 6; i += 1) {
      hauntPuff(ex.x - 0.5, ex.y + 0.2 + i * 0.45, ex.z + (Math.random() - 0.5) * 2.4, 1.1, 0xffe9a0);
    }
    const got = scorer.beat({ time: simTime, points: SCORE.castleChute, strength: 1.4 });
    addPoints(got.points);
    const screen = toScreen(ex.x, ex.y + 1.8, ex.z);
    hud.floater(`CASTLE CATAPULT! +${got.points}`, screen.x, screen.y, 'combo');
    hud.pulse(3);
    specialCam.kind = 'castle';
    specialCam.until = simTime + 1.8;
    // snap the chase camera behind the back door, looking east with the flyer
    cam.yaw = 0;
    cam.pos.set(ex.x - 11, ex.y + 2.6, ex.z);
    cam.look.set(ex.x + 2.5, ex.y + 0.5, ex.z);
  }
  if (castleChute.t > T.end) {
    castleChute.t = -1;
    castleChute.active = false;
  }
}

/** A fast body hitting the castle takes off the section it reaches, even when no
 *  crate went up: the impact itself is the hit. */
function checkCastleHits() {
  if (game.state !== 'live' || !level) return;
  const v = ragdoll.pelvisLinvel();
  const speed = Math.hypot(v.x, v.y, v.z);
  if (speed < 9) return;
  const p = ragdoll.pelvisPos();
  const push = Math.min(2, speed / 14);
  if (level.breakCastle) breakCastleAt(p, push);
  if (level.breakGames) breakGamesAt(p, push);
  if (level.boomTrucks) boomTrucksAt(p, push);
}

/** An explosion within reach of a food truck sets that truck off. The truck's own
 *  blast is one step down the chain, so a row of trucks can go up one after the
 *  other but never in a loop. */
function boomTrucksAt(p, scale) {
  if (!level || !level.boomTrucks) return;
  const hits = level.boomTrucks(p, scale);
  for (const hit of hits) {
    spawnBlast({ x: hit.x, y: hit.y, z: hit.z }, 1.5, { fire: 0xff7a1e, core: 0xfff2c8, ring: 0xffb85c });
    debris.burst(
      { x: hit.x, y: hit.y, z: hit.z },
      { count: 22, size: [0.5, 0.3, 0.4], color: 0xd8d2c4, spread: 7.5, up: 7.5, life: 8, density: 1.8, bounce: 0.25 },
    );
    debris.burst(
      { x: hit.x, y: hit.y + 0.6, z: hit.z },
      { count: 12, size: [0.24, 0.2, 0.24], color: hit.sign === 'TACOS' ? 0xe0b04a : 0xe0457e, spread: 5.5, up: 6, life: 6, density: 0.8 },
    );
    const got = scorer.beat({ time: simTime, points: hit.points, strength: 1.8 });
    addPoints(got.points);
    const screen = toScreen(hit.x, hit.y + 2.4, hit.z);
    hud.floater(`${hit.sign} TRUCK UP! +${got.points}`, screen.x, screen.y, 'combo');
    hud.pulse(3);
    audio.boom(1.4);
  }
}

/** A body or a blast reaching a midway booth knocks its target set down. */
function breakGamesAt(p, scale) {
  if (!level || !level.breakGames) return;
  const hits = level.breakGames(p, scale);
  for (const hit of hits) {
    const balloon = hit.kind === 'balloon';
    debris.burst(
      { x: hit.x, y: hit.y, z: hit.z },
      {
        count: 14,
        size: balloon ? [0.16, 0.16, 0.05] : [0.14, 0.2, 0.14],
        color: balloon ? 0xe0457e : 0xe9eef4,
        spread: 4.6,
        up: 4.2,
        life: 5,
        density: 0.9,
        bounce: 0.35,
      },
    );
    const got = scorer.beat({ time: simTime, points: hit.points, strength: 1.0 });
    addPoints(got.points);
    const screen = toScreen(hit.x, hit.y + 1.4, hit.z);
    hud.floater(`${hit.label}! +${got.points}`, screen.x, screen.y, 'combo');
    hud.pulse(2);
    if (balloon) audio.breakSound('glass', 0.9);
    else audio.hit('break');
  }
}

/** Every ride that can be heard: where it stands, how far its sound carries, and
 *  which voice it uses. Each world brings its own table — the slides of Splash
 *  World, the wheel and the coasters of the theme park — because the two parks
 *  are laid out on different ground. The street has no rides, so its list is
 *  empty and the mixer stays silent there. */
const RIDE_SPOTS = IS_THEME ? THEME_RIDE_SOUNDS : IS_PARK ? PARK_RIDE_SOUNDS : [];
const RIDE_STATIONS = IS_THEME ? THEME_COASTER_STATIONS : [];
let rideAudioT = 0;

/** How many rides are heard at once. Three is a park; ten is a wash, and a
 *  phone speaker cannot hold ten anyway. Everything else is left to the bed. */
const RIDE_VOICES = 3;
const _rideRight = new THREE.Vector3();
const _rideSpots = [];
const _heard = [];

/** Every ride that can be heard right now: the fixed ones the level lists, the
 *  coasters' stations, and the two big trains — which are heard where they are,
 *  not where their track stands, so a lap passes you and fades away. */
function rideSpotsNow() {
  _rideSpots.length = 0;
  for (const spot of RIDE_SPOTS) _rideSpots.push(spot);
  for (const spot of RIDE_STATIONS) _rideSpots.push(spot);
  const coasters = level && level.rides && level.rides.coasters;
  if (coasters) {
    for (const ride of coasters) {
      const seat = ride.seats && ride.seats[0];
      if (!seat) continue;
      _rideSpots.push({ kind: 'coaster', x: seat.x, z: seat.z, radius: 36, id: ride.name, moving: true });
    }
  }
  return _rideSpots;
}

/**
 * The park's rides, mixed rather than announced. Each ride inside its radius is
 * heard at once, quieter and duller with distance, panned to the side of the
 * screen it stands on, and the three nearest win the rest of the mix. The old
 * version played one ride at a time and every ride at the same loudness.
 */
function updateRideAudio(dt) {
  if (game.state !== 'live' || !audio.rideAt) return;
  rideAudioT -= dt;
  if (rideAudioT > 0) return;
  rideAudioT = 0.32;
  const p = ragdoll.pelvisPos();
  // left and right come from the camera, not from the world: a ride on the left
  // of the screen is on the left of the ear
  _rideRight.setFromMatrixColumn(camera.matrixWorld, 0);
  _rideRight.y = 0;
  if (_rideRight.lengthSq() < 1e-6) _rideRight.set(1, 0, 0);
  _rideRight.normalize();

  const heard = mixRideHeard(rideSpotsNow(), p.x, p.z, _rideRight, RIDE_VOICES);
  for (const h of heard) {
    audio.rideAt(h.ride.kind, h.pan, h.level, {
      id: h.id,
      cutoff: h.cutoff,
      rate: (Math.random() - 0.5) * 0.08,
    });
  }
}

/** A blast near a marked castle section takes that section off the castle. The
 *  keep, the gate and every other section stay up. */
function breakCastleAt(p, scale) {
  if (!level || !level.breakCastle) return;
  const hits = level.breakCastle(p, scale);
  let sections = 0;
  for (const hit of hits) {
    debris.burst(
      { x: hit.x, y: hit.y, z: hit.z },
      {
        count: 18,
        size: [0.55, 0.5, 0.55],
        color: hit.color,
        spread: 6,
        up: 5,
        life: 7,
        density: 2.4,
        bounce: 0.22,
      },
    );
    // through the scorer, so a run of these builds the combo and pays the
    // multiplier: a castle falling in pieces is a chain, not four separate taps
    const got = scorer.beat({ time: simTime, points: hit.points, strength: 1.6 });
    addPoints(got.points);
    const screen = toScreen(hit.x, hit.y, hit.z);
    hud.floater(`${hit.label} DOWN +${got.points}`, screen.x, screen.y, 'combo');
    hud.pulse(2);
    sections += 1;
  }
  // one crash for the whole break, not one per section: a four-piece collapse
  // used to fire the same sample four times in one frame and be cut to one
  if (sections > 0) audio.stoneBreak(Math.min(1, (sections - 1) * 0.34));
}

let blastNest = 0;

/* ------------------------------------------------------------- fireworks */
// The rack behind the castle starts a thirty second show. A shell climbs from
// the rack as a gold spark, bursts into a sphere, a ring, a willow or a crackle
// of white, and each burst throws a flash and a light. Every spark in the sky is
// one point in one shared cloud, so the whole show costs a single extra draw.

const FIREWORK = {
  active: false,
  time: 0,
  duration: 30,
  nextShell: 0,
  sparks: [],
  shells: [],
  flashes: [],
  lights: [],
  nextLight: 0,
  grand: false,
  max: 2600,
  mesh: null,
  dummy: null,
  tint: null,
  origin: { x: 0, y: 1.2, z: 0 },
};

// deep, saturated shells: a pale tone reads as grey against a bright sky. The
// list is long on purpose: two shells rarely share a colour, so the sky is a new
// picture every few seconds.
const FW_COLOURS = [
  [1.0, 0.66, 0.04], // gold
  [0.98, 0.08, 0.1], // crimson
  [0.1, 0.32, 1.0], // royal blue
  [0.08, 0.94, 0.3], // emerald
  [1.0, 0.08, 0.66], // hot pink
  [0.06, 0.9, 1.0], // cyan
  [0.78, 0.12, 1.0], // violet
  [1.0, 0.95, 0.78], // warm white
  [1.0, 0.42, 0.04], // orange
  [0.55, 1.0, 0.1], // lime
  [0.2, 0.5, 1.0], // sky
  [1.0, 0.3, 0.55], // coral
];
const FW_KINDS = ['peony', 'peony', 'double', 'ring', 'willow', 'crackle', 'chrysanthemum', 'palm'];
const fwRand = (a, b) => a + Math.random() * (b - a);
const fwPick = (list) => list[Math.floor(Math.random() * list.length)];
// scratch objects for the streak maths: one allocation for the whole show
const FW_UP = new THREE.Vector3(0, 0, 1);
const FW_DIR = new THREE.Vector3();
const FW_LINK = new THREE.Quaternion();

/**
 * The sparks are one instanced mesh of small solid stars, plus three pooled
 * lights. Solid colour, not additive: a firework seen in daylight has to hold
 * its hue against a bright sky, and an additive point just goes white.
 */
function ensureFireworkKit() {
  if (FIREWORK.mesh) return;
  const geo = new THREE.OctahedronGeometry(0.62, 0);
  // not tone mapped: the filmic curve is what turns a red shell pink
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), FIREWORK.max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  FIREWORK.tint = new THREE.Color();
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FIREWORK.max * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  FIREWORK.mesh = mesh;
  FIREWORK.dummy = new THREE.Object3D();
  for (let i = 0; i < 3; i += 1) {
    const light = new THREE.PointLight(0xffffff, 0, 140, 2);
    light.visible = false;
    scene.add(light);
    FIREWORK.lights.push({ light, age: 9 });
  }
}

function fwSpark(x, y, z, vx, vy, vz, c, ttl, grav = 5.2, drag = 1.15, thick = 1) {
  if (FIREWORK.sparks.length >= FIREWORK.max) return;
  FIREWORK.sparks.push({
    x, y, z, vx, vy, vz,
    r: c[0], g: c[1], b: c[2],
    ttl, life: ttl, grav, drag, thick,
    twinkle: Math.random() * 6.28,
  });
}

function fwFlash(x, y, z, c, size) {
  const mesh = new THREE.Mesh(blastGeo, new THREE.MeshBasicMaterial({
    color: new THREE.Color(c[0], c[1], c[2]),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    toneMapped: false,
  }));
  mesh.position.set(x, y, z);
  mesh.scale.setScalar(1.8 * size);
  scene.add(mesh);
  FIREWORK.flashes.push({ mesh, age: 0, life: 0.5, size });
  const slot = FIREWORK.lights[FIREWORK.nextLight % FIREWORK.lights.length];
  FIREWORK.nextLight += 1;
  slot.light.position.set(x, y, z);
  slot.light.color.setRGB(c[0], c[1], c[2]);
  slot.light.intensity = 460 * size;
  slot.light.visible = true;
  slot.age = 0;
}

/** One shell off the rack: up and out over the park, then it bursts. */
function fwLaunchShell() {
  const o = FIREWORK.origin;
  const sx = o.x + fwRand(-1.6, 1.6);
  const sz = o.z + fwRand(-1.6, 1.6);
  const ang = fwRand(-Math.PI, Math.PI);
  const reach = fwRand(6, 30);
  const colour = fwPick(FW_COLOURS);
  let alt = fwPick(FW_COLOURS);
  if (alt === colour) alt = [1, 0.96, 0.86];
  FIREWORK.shells.push({
    sx, sz, x: sx, y: 1.2, z: sz,
    tx: o.x + Math.cos(ang) * reach,
    tz: o.z + Math.sin(ang) * reach,
    ty: fwRand(40, 66),
    t: 0,
    rise: fwRand(1.0, 1.5),
    colour,
    // the second colour of a two-tone shell: white, gold or a different hue
    alt: Math.random() < 0.35 ? [1, 0.97, 0.9] : alt,
    kind: fwPick(FW_KINDS),
    size: fwRand(0.9, 1.6),
  });
  audio.fireworkLaunch(fwRand(-0.5, 0.5));
}

/** The burst: a shell's worth of sparks, a flash, a light and its own sound. */
function fwBurst(shell) {
  const { colour: c, kind, size, alt } = shell;
  const palm = kind === 'palm';
  const willow = kind === 'willow';
  const count = Math.round((willow ? 130 : palm ? 90 : kind === 'double' ? 210 : 175) * size);
  const speed = (willow ? 8.6 : palm ? 9.2 : kind === 'ring' ? 11.5 : kind === 'double' ? 15.5 : 14.5) * size;
  const tilt = fwRand(-0.9, 0.9);
  const roll = fwRand(-Math.PI, Math.PI);
  for (let i = 0; i < count; i += 1) {
    let dx;
    let dy;
    let dz;
    if (kind === 'ring') {
      const a = (i / count) * Math.PI * 2;
      const px = Math.cos(a);
      const py = Math.sin(a) * Math.sin(tilt);
      const pz = Math.sin(a) * Math.cos(tilt);
      dx = px * Math.cos(roll) - pz * Math.sin(roll);
      dz = px * Math.sin(roll) + pz * Math.cos(roll);
      dy = py;
    } else {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.max(0, 1 - u * u));
      dx = rr * Math.cos(th);
      dy = u;
      dz = rr * Math.sin(th);
    }
    // the second colour: half the sparks of a double shell, a third of the rest
    const second = kind === 'double' ? i % 2 === 1 : i % 3 === 0;
    const col = kind === 'crackle' ? [1, 0.97, 0.9] : second ? alt : c;
    // a double shell is two bursts in one: a tight core inside a wide sphere
    const core = kind === 'double' ? (i % 2 ? 0.55 : 1) : 1;
    const sp = speed * core * (0.72 + Math.random() * 0.5);
    const ttl = willow ? fwRand(2.8, 4.0) : palm ? fwRand(2.2, 3.0) : kind === 'crackle' ? fwRand(1.2, 1.9) : fwRand(1.5, 2.3);
    fwSpark(
      shell.x, shell.y, shell.z,
      dx * sp, dy * sp, dz * sp,
      col, ttl,
      willow ? 4.0 : palm ? 4.6 : 5.4,
      willow ? 0.9 : 1.15,
      palm ? 1.7 : kind === 'crackle' ? 0.8 : 1.1,
    );
  }
  fwFlash(shell.x, shell.y, shell.z, c, size);
  audio.fireworkBurst(size, kind);
  shake = Math.max(shake, 0.06 * size + (kind === 'double' ? 0.05 : 0));
}

/** A real hit on the rack: thirty seconds of shells, colour and sound. */
function startFireworkShow(prop) {
  // one show at a time: a body resting on the rack used to restart the show and
  // pay the 12,000 again, three times a second
  if (FIREWORK.active) return;
  ensureFireworkKit();
  const at = prop && prop.body ? prop.body.translation() : { x: 0, y: 1, z: 0 };
  FIREWORK.origin = { x: at.x, y: 1.2, z: at.z };
  FIREWORK.active = true;
  FIREWORK.time = 0;
  FIREWORK.nextShell = 0;
  FIREWORK.grand = false;
  FIREWORK.mesh.visible = true;
  const screen = toScreen(at.x, at.y + 2.4, at.z);
  hud.notice({ text: 'FIREWORK SHOW!', tone: 'combo' });
  hud.floater('FIREWORK SHOW!  30s', screen.x, screen.y - 14, 'combo');
  hud.pulse(2);
  shake = Math.max(shake, 0.3);
  addPoints(12000);
  // the opening: three shells away together
  for (let i = 0; i < 3; i += 1) fwLaunchShell();
}

/** Keep the night lamp on the flyer, a little above and in front of it. */
function updateHeroLamp() {
  if (!heroLamp || !ragdoll || !ragdoll.pelvisPos) return;
  const p = ragdoll.pelvisPos();
  // behind and above on the camera side, so the face that is seen is the lit one
  heroLamp.position.set(p.x - 1.5, p.y + 2.6, p.z + 0.9);
}

/**
 * Keep the level on its fixed time of day. Street and water park stay exactly
 * as daylight built them; the theme park keeps its own night sky and lamps.
 */
function applyFixedTime() {
  timeOfDay = timeForLevel(LEVEL_ID);
  if (!scene || !keyLight || IS_DAILY) return;
  if (!envBase) {
    envBase = {
      bg: scene.background && scene.background.getHex ? scene.background.getHex() : 0x11151a,
      fogColor: scene.fog ? scene.fog.color.getHex() : 0xd3e5f1,
      fogNear: scene.fog ? scene.fog.near : 105,
      fogFar: scene.fog ? scene.fog.far : 520,
      hemiSky: hemi.color.getHex(),
      hemiGround: hemi.groundColor.getHex(),
      hemiIntensity: hemi.intensity,
      keyColor: keyLight.color.getHex(),
      keyIntensity: keyLight.intensity,
      rimColor: rim.color.getHex(),
      rimIntensity: rim.intensity,
      skyTint: 0xffffff,
      lamp: 0,
    };
  }
  applyTimeOfDay({
    scene, heli: hemi, keyLight, rim, heroLamp, isTheme: IS_THEME, base: envBase,
  }, timeOfDay);
}

function updateFireworks(dt) {
  if (!FIREWORK.active) return;
  FIREWORK.time += dt;
  // Shells leave the rack all through the show. The last eight seconds come in
  // salvos of two or three, so the sky fills instead of taking one at a time.
  const finale = FIREWORK.time > FIREWORK.duration - 8;
  if (FIREWORK.time < FIREWORK.duration - 0.15 && FIREWORK.time >= FIREWORK.nextShell) {
    if (finale) {
      const salvo = Math.random() < 0.6 ? 3 : 2;
      for (let i = 0; i < salvo; i += 1) fwLaunchShell();
      FIREWORK.nextShell = FIREWORK.time + fwRand(0.5, 0.8);
    } else {
      fwLaunchShell();
      FIREWORK.nextShell = FIREWORK.time + fwRand(0.48, 0.82);
    }
  }
  // the very end: six shells away at once under a long rumble
  if (!FIREWORK.grand && FIREWORK.time > FIREWORK.duration - 1.6) {
    FIREWORK.grand = true;
    for (let i = 0; i < 6; i += 1) fwLaunchShell();
    audio.fireworkFinale(2.6);
    shake = Math.max(shake, 0.45);
    hud.notice({ text: 'FINALE!', tone: 'combo' });
  }

  // the shells climb, trailing gold, then burst at the top of their arc
  for (let i = FIREWORK.shells.length - 1; i >= 0; i -= 1) {
    const s = FIREWORK.shells[i];
    s.t += dt;
    const u = Math.min(1, s.t / s.rise);
    const e = 1 - (1 - u) * (1 - u);
    s.x = s.sx + (s.tx - s.sx) * u;
    s.z = s.sz + (s.tz - s.sz) * u;
    s.y = 1.2 + (s.ty - 1.2) * e;
    fwSpark(s.x, s.y, s.z, fwRand(-0.5, 0.5), fwRand(-1, 0.4), fwRand(-0.5, 0.5), [1, 0.72, 0.3], fwRand(0.18, 0.34), 3, 2);
    if (u >= 1) {
      fwBurst(s);
      FIREWORK.shells.splice(i, 1);
    }
  }

  // the sparks: drag, gravity, a flicker and a fade
  for (let i = FIREWORK.sparks.length - 1; i >= 0; i -= 1) {
    const s = FIREWORK.sparks[i];
    s.life -= dt;
    if (s.life <= 0) {
      FIREWORK.sparks.splice(i, 1);
      continue;
    }
    const damp = Math.max(0, 1 - s.drag * dt);
    s.vx *= damp;
    s.vz *= damp;
    s.vy = s.vy * damp - s.grav * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
  }

  // One instanced streak per spark. Each one lies along its own velocity and
  // stretches with it, so a fresh shell is a spray of burning trails and not a
  // cloud of dots. Its colour cools to ember red as it dies.
  const mesh = FIREWORK.mesh;
  const dummy = FIREWORK.dummy;
  const tint = FIREWORK.tint;
  let n = 0;
  for (const s of FIREWORK.sparks) {
    if (n >= FIREWORK.max) break;
    const k = s.life / s.ttl;
    const tw = 0.8 + 0.2 * Math.sin(s.life * 26 + s.twinkle);
    const sp = Math.hypot(s.vx, s.vy, s.vz);
    if (sp > 0.001) FW_DIR.set(s.vx, s.vy, s.vz).divideScalar(sp);
    else FW_DIR.set(0, 1, 0);
    FW_LINK.setFromUnitVectors(FW_UP, FW_DIR);
    dummy.position.set(s.x, s.y, s.z);
    dummy.quaternion.copy(FW_LINK);
    const w = (0.5 + k * 0.6) * tw * s.thick;
    dummy.scale.set(w, w, w + Math.min(3.4, sp * 0.24) * s.thick);
    dummy.updateMatrix();
    mesh.setMatrixAt(n, dummy.matrix);
    // the spark keeps its own hue and only loses brightness, with a slight warm
    // turn at the end: mixing it toward red turned every pink shell salmon
    const dim = 0.34 + 0.66 * Math.pow(k, 0.8);
    tint.setRGB(s.r * dim, s.g * dim * (0.86 + 0.14 * k), s.b * dim * (0.76 + 0.24 * k));
    mesh.setColorAt(n, tint);
    n += 1;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  // each burst's flash and light, gone in half a second
  for (let i = FIREWORK.flashes.length - 1; i >= 0; i -= 1) {
    const f = FIREWORK.flashes[i];
    f.age += dt;
    const t = Math.min(1, f.age / f.life);
    f.mesh.scale.setScalar((1.8 + t * 5.2) * f.size);
    f.mesh.material.opacity = 0.7 * (1 - t) * (1 - t);
    if (t >= 1) {
      scene.remove(f.mesh);
      f.mesh.material.dispose();
      FIREWORK.flashes.splice(i, 1);
    }
  }
  for (const slot of FIREWORK.lights) {
    if (!slot.light.visible) continue;
    slot.age += dt;
    const k = Math.max(0, 1 - slot.age / 0.62);
    slot.light.intensity = 460 * k * k;
    if (k <= 0) {
      slot.light.visible = false;
      slot.light.intensity = 0;
    }
  }

  // after the thirty seconds it ends on the last spark, not mid-burst
  if (FIREWORK.time > FIREWORK.duration && FIREWORK.shells.length === 0 && FIREWORK.sparks.length === 0) {
    stopFireworkShow();
  }
}

/** Every spark, flash and light goes away at once: a reset must leave nothing. */
function stopFireworkShow() {
  FIREWORK.active = false;
  FIREWORK.time = 0;
  FIREWORK.nextShell = 0;
  FIREWORK.grand = false;
  FIREWORK.shells.length = 0;
  FIREWORK.sparks.length = 0;
  for (const f of FIREWORK.flashes) {
    scene.remove(f.mesh);
    f.mesh.material.dispose();
  }
  FIREWORK.flashes.length = 0;
  for (const slot of FIREWORK.lights) {
    slot.light.visible = false;
    slot.light.intensity = 0;
  }
  if (FIREWORK.mesh) {
    FIREWORK.mesh.visible = false;
    FIREWORK.mesh.count = 0;
  }
}

function spawnBlast(p, scale = 1, palette = {}) {
  // an explosion is the loudest thing a run does: the replay has to make it again
  recordEvent('blast', {
    x: p.x,
    y: p.y,
    z: p.z,
    scale,
    fire: palette.fire ?? null,
    core: palette.core ?? null,
    ring: palette.ring ?? null,
  });
  const fireColor = palette.fire ?? 0xff8a1e;
  const coreColor = palette.core ?? 0xffe6a8;
  const ringColor = palette.ring ?? 0xffc06a;
  const fire = new THREE.Mesh(
    blastGeo,
    new THREE.MeshBasicMaterial({ color: fireColor, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  fire.position.set(p.x, p.y + 0.15 * scale, p.z);
  scene.add(fire);

  const core = new THREE.Mesh(
    blastGeo,
    new THREE.MeshBasicMaterial({ color: coreColor, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  core.position.copy(fire.position);
  scene.add(core);

  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.position.set(p.x, palette.ringY ?? 0.07, p.z);
  ring.rotation.x = -Math.PI / 2;
  scene.add(ring);

  const light = blastLights[nextBlastLight];
  nextBlastLight = (nextBlastLight + 1) % blastLights.length;
  light.position.set(p.x, p.y + 0.8, p.z);
  light.color.setHex(palette.light ?? 0xffb066);
  light.intensity = 210;
  light.visible = true;

  blasts.push({ fire, core, ring, light, age: 0, scale });

  // the castle only loses the section the blast actually reaches, a blast near a
  // game knocks that booth's targets down, and a blast near a truck sets it off
  if (game.state === 'live' && blastNest < 3) {
    blastNest += 1;
    breakCastleAt(p, scale);
    breakGamesAt(p, scale);
    boomTrucksAt(p, scale);
    blastNest -= 1;
  }
}

function updateBlasts(dt) {
  for (let i = blasts.length - 1; i >= 0; i -= 1) {
    const b = blasts[i];
    b.age += dt;
    const t = Math.min(1, b.age / CONFIG.explosion.flashLife);
    b.fire.scale.setScalar((0.85 + t * 3.9) * b.scale);
    b.fire.material.opacity = 0.95 * (1 - t);
    b.core.scale.setScalar((0.55 + t * 2.2) * b.scale);
    b.core.material.opacity = Math.max(0, 1 - t * 1.3);
    b.ring.scale.setScalar((0.6 + Math.sqrt(t) * 12) * b.scale);
    b.ring.material.opacity = 0.85 * (1 - t);
    b.light.intensity = 210 * b.scale * (1 - t) * (1 - t);
    if (t >= 1) {
      scene.remove(b.fire);
      scene.remove(b.core);
      scene.remove(b.ring);
      b.fire.material.dispose();
      b.core.material.dispose();
      b.ring.material.dispose();
      // the pooled light stays put at zero: a stable light count means stable shaders
      b.light.intensity = 0;
      b.light.visible = false;
      blasts.splice(i, 1);
    }
  }
}

/** Any explosion still in the air goes away with the turn that caused it. */
function clearBlasts() {
  for (const b of blasts) {
    scene.remove(b.fire);
    scene.remove(b.core);
    scene.remove(b.ring);
    b.fire.material.dispose();
    b.core.material.dispose();
    b.ring.material.dispose();
    b.light.intensity = 0;
    b.light.visible = false;
  }
  blasts.length = 0;
  // a new launch starts with an empty sky
  stopFireworkShow();
}

/* ---------------------------------------------------------------- loop */

/**
 * Life in a body that has come to rest.
 *
 * A settled ragdoll is still a person: it breathes and turns its head now and
 * then. Both are tiny impulses, never a written transform, so Rapier still owns
 * every part and the joints keep their limits. It only runs after the body has
 * been still for over a second, so it can never fight a flight or a tumble.
 */
const heroLife = { still: 0, breath: 0, headAt: 0, torso: null, head: null };
function heroRestLife(dt) {
  if (game.state !== 'live' || hitStop > 0) {
    heroLife.still = 0;
    heroLife.breath = 0;
    return;
  }
  const speed = ragdoll.speeds();
  // one twitching hand should not keep the whole body from breathing
  const still = speed.linear < 0.35 && speed.angular < 2.2;
  heroLife.still = still ? heroLife.still + dt : 0;
  if (heroLife.still < 1.2) {
    heroLife.breath = 0;
    return;
  }
  // looked up once: the rig never changes its parts, and this runs per frame
  if (!heroLife.torso) {
    heroLife.torso = ragdoll.parts.find((part) => part.name === 'torso') || null;
    heroLife.head = ragdoll.parts.find((part) => part.name === 'head') || null;
  }
  const torso = heroLife.torso;
  const head = heroLife.head;
  if (!torso || !head) return;
  const m = torso.body.mass() || 1;
  // A slow breath, fed in as torque: the chest rises a few degrees, holds, and
  // falls again. Never a written rotation — the spine joint and the ground still
  // decide where the body actually goes.
  heroLife.breath += dt;
  const period = 4.4;
  const u = (heroLife.breath % period) / period;
  const rise = u < 0.45 ? Math.sin((u / 0.45) * Math.PI) : 0;
  if (rise > 0.02) {
    torso.body.applyTorqueImpulse({ x: m * 0.075 * rise * dt, y: 0, z: 0 }, true);
    head.body.applyTorqueImpulse({ x: -m * 0.012 * rise * dt, y: 0, z: 0 }, true);
  }
  // and a slow look to one side now and then, so the head is never frozen
  if (simTime >= heroLife.headAt) {
    heroLife.headAt = simTime + 4.5 + Math.random() * 3.5;
    head.body.applyTorqueImpulse({ x: 0, y: (Math.random() - 0.5) * 0.08, z: 0 }, true);
  }
}

/** A rendered frame is confirmed here; a restored context clears its card only now. */
function confirmSceneFrame() {
  if (!renderer || contextLost) return false;
  gfxNoteFrame('game');
  if (contextRestorePending && gfxConfirmFrame('game')) {
    contextRestorePending = false;
    hideRecovery();
    const screen = screens && typeof screens.current === 'function' ? screens.current() : null;
    gfxTrace('game-restored', { screen, playing: !!app.playing, state: game.state });
  }
  return true;
}

function frame(now) {
  requestAnimationFrame(frame);
  // while the WebGL context is lost the recovery card is up: keep the loop
  // alive so the restore event can resume it, but do not draw or step
  if (contextLost) {
    lastFrame = now;
    return;
  }
  // the raw gap is kept because a replay is timed by the run's own clock: the
  // clamp below protects the physics, but a slow device would otherwise play a
  // clip back in slow motion
  const raw = Math.max(0, (now - lastFrame) / 1000);
  const dt = Math.min(0.05, raw);
  lastFrame = now;
  // a screen that changed density under an unchanged box, caught here because
  // nothing else in the browser reports it
  checkPixelRatio(now);
  // The replay studio owns the frame while it is open: the world is not stepped,
  // the meshes are written from the recording, and the camera is the player's.
  // Nothing about the run can change here, which is the point of a replay.
  if (replayStudio && replayStudio.active) {
    replayStudio.update(Math.min(0.5, raw));
    // The world is frozen, but the run's effects are not: the impacts, glass,
    // blasts and splashes it recorded are pure visuals on their own clocks, so
    // they play out here while no body is being stepped.
    if (dust) dust.update(dt);
    if (effects) effects.update(dt);
    updateHydrantSprays(dt);
    if (confetti) confetti.update(dt);
    updateBlasts(dt);
    updateSplash(dt);
    renderer.render(scene, camera);
    renderDirty = false;
    confirmSceneFrame();
    return;
  }
  if (screens) screens.tick(dt);
  if (ragMeshes.size) animateFace(ragMeshes.get('head'), now / 1000);

  // A paused game is frozen, and the menu is a DOM screen over a still frame:
  // neither needs a draw a frame. Skipping them is most of the heat saved on a phone.
  if (paused || game.state === 'menu') {
    if (renderDirty) {
      renderer.render(scene, camera);
      renderDirty = false;
      confirmSceneFrame();
    }
    return;
  }

  // the theme park's rides turn on their own clock: cosmetic only, so they run
  // once a frame and never inside the physics step
  if (themeRoot && themeRoot.userData.update) themeRoot.userData.update(dt, simTime);

  // a hit freezes the world for a beat: no stepping, no clock, just the contact
  if (hitStop > 0) hitStop = Math.max(0, hitStop - dt);
  let steps = 0;
  if (hitStop > 0) {
    accumulator = 0;
  } else {
    accumulator += dt;
    // A fast flight runs at a finer step: at 43 m/s the normal one would move the
    // body further per step than a wall is thick, and it could skip straight through.
    const fastStep = game.state === 'live' && ragdoll.speeds().linear > CONFIG.launch.fastStepSpeed;
    // A phone steps the solver at 90 Hz with three substeps, not 120 with four.
    // A slow frame used to ask for four full steps and then throw the leftover
    // time away: the body moved slower than the clock while the CPU paid for
    // every substep. Fewer, coarser steps keep real time at a third less work.
    const base = MOBILE_DEVICE ? 1 / 90 : CONFIG.physics.timestep;
    const step = base * (fastStep ? CONFIG.launch.fastStepScale : 1);
    const maxSteps = (MOBILE_DEVICE ? 3 : CONFIG.physics.maxSubSteps) * (fastStep ? 2 : 1);
    if (world.timestep !== step) world.timestep = step;
    while (accumulator >= step && steps < maxSteps) {
      // A valid release is handed off at the top of the physics tick, before the
      // snapshot/world step sees the flyer. It runs exactly once.
      executePendingRelease();
      ragdoll.clampSpeeds();
      ragdoll.snapshot();
      level.snapshot();
      updateSignals(simTime);
      updateWalkers(step);
      if (subway) subway.step(step);
      // the wheel turns inside the step, so the solver hands its motion to the
      // body resting on it instead of seeing a body that teleported
      if (IS_DAILY && level.wheel) level.wheel.update(step);
      // the fair's moving rides: same reason, they turn inside the step
      if (level.rides) level.rides.update(step, ragdoll);
      // the manor runs on the simulation clock too: a door that opens only on
      // some frames would miss a fast body that walks through the zone
      checkHaunt();
      updateHaunt(step);
      checkCastleChute();
      updateCastleChute(step);
      world.step(events);
      // phase 6: anything that has stopped moving is put to sleep, so piles settle.
      // The calm timers count real time, so this only has to look 30 times a second:
      // at 120 Hz the sweep was most of the per-step cost in the prop-heavy park.
      settleAccum += step;
      if (settleAccum >= CONFIG.performance.settleEvery) {
        settleProps(level.props, settleAccum, { focus: camera.position, radius: 70 });
        settleAccum = 0;
      }
      // phase 7: the break clock, so chain damage can cool down per object
      breakers.step(step);
      // phase 8: heavy cars rock on their suspension and settle back level
      vehicles.step(step);
      drainCollisions();
      if (trajDebug && game.state === 'live') trajDebug.sample(ragdoll.pelvisPos());
      // the parts are moving this step: a hard downward stop is a landing
      noteLandings(step);
      if (subway) subway.checkImpact(ragdoll);
      ragdoll.clampSpeeds();
      simTime += step;
      accumulator -= step;
      steps += 1;
      updateTurn(step);
      // the freeze starts on the frame of the hit, not after a few more substeps
      if (hitStop > 0) {
        accumulator = 0;
        break;
      }
    }
    if (steps === maxSteps) accumulator = 0;
  }
  heroRestLife(dt);

  if (replayRecorder && replayRecorder.clip) {
    // Sampled against the physics clock, not the render clock: when a slow frame
    // makes the loop drop accumulator, the world still only advances by what it
    // simulated, and a replay has to run at the pace the run actually did.
    const dSim = simTime - lastReplaySim;
    lastReplaySim = simTime;
    watchNewRigs();
    // the sample is stamped with the moment it belongs to, not the frame it was
    // taken on, so a slow frame cannot stretch or squash the run
    const sampleAt = performance.now();
    replayRecorder.sample(dSim, simTime);
    noteReplayCost(performance.now() - sampleAt);
  }

  // The aim pose writes straight into the ragdoll bodies, so it has to run
  // before the meshes are copied out of them, or the flyer trails the harness
  // by a frame for the whole drag.
  updateAimVisuals(dt);
  syncMeshes(dt);
  if (urbanCart) urbanCart.update(dt, simTime);
  if (krakenExit) krakenExit.update(dt, simTime);
  if (lastSeat) lastSeat.update(dt, simTime);
  updateFlightAudio();
  updateObjectAudio(simTime);
  updateBodyMotionAudio(simTime);
  updateRideAudio(dt);
  if (IS_DAILY) updateDailyFrame(dt);
  updateVehicleVisuals(dt);
  if (IS_STREET && game.state === 'live') holdStreetWater(dt);
  updateDrag();
  checkTruckBeds();
  checkRideSeats();
  checkCastleHits();
  updateChimneys();
  updateHotel(dt);
  updateCamera(dt);
  updateBlasts(dt);
  updateFireworks(dt);
  updateHeroLamp();
  updateSplash(dt);
  if (IS_PARK) {
    // sink under the surface and the world goes blue
    updateUnderwater();
    // floats bob back up and the lazy river carries everything downstream
    level.buoyancy(dt);
    level.current(dt);
    // where we are looking from: the far pools can rest at their last shape
    setFxFocus(camera.position.x, camera.position.z);
    // the water running down the flumes
    level.tickFx(dt);
    // the wave machine's swells get a crash of water each time one is born
    const surf = level.waveInfo();
    if (surf.seq !== lastWaveSeq) {
      lastWaveSeq = surf.seq;
      audio.waveBirth(surf.big);
      if (surf.big) hud.notice({ text: 'BIG ONE!', tone: 'massive' });
    }
    // riding a slide: the flume itself carries the body, so this only steers
    if (game.state === 'live') {
      const slide = level.ride(dt, ragdoll, simTime);
      if (slide && slide.enter) {
        audio.splash(0.55);
        audio.setSlideWater(true);
        audio.fountain(1.2);
        scoreBeat('slide', slide.enter.kind === 'drop' ? 250 : 150);
        noteMission('slide');
      } else if (slide && slide.exit) {
        audio.whoosh();
        // the bottom of the chute counts too: a ride is two beats, in and out
        if (slide.exit.launch) scoreBeat('slide', 400);
      }
      // the rushing water follows the chute itself, so it cannot get stuck on
      const rs = level.rideState ? level.rideState() : null;
      audio.setSlideWater(!!(rs && rs.chute));
      // in the water: buoyancy, drag, a paddle stroke and a way out. A finger
      // down on the water is a direction, not a sling: hold the left of the
      // screen and the body swims left, hold the top and it swims away, and it
      // keeps stroking for as long as the finger stays down. On dry land the
      // same drag is still the relative deflect the flight uses.
      const floating = !!inWaterBody();
      const swim = floating ? swimHeading() : null;
      const nx = floating ? (swim ? swim.nx : 0) : clamp((steer.x - steer.x0) / CONFIG.air.fullDeflectPx, -1, 1);
      const ny = floating ? (swim ? swim.ny : 0) : clamp((steer.y - steer.y0) / CONFIG.air.fullDeflectPx, -1, 1);
      const e = camera.matrixWorld.elements;
      const fl = Math.hypot(e[8], e[10]) || 1;
      const fwdX = -e[8] / fl;
      const fwdZ = -e[10] / fl;
      const wet = level.playerWater(dt, ragdoll, simTime, {
        x: fwdX * -ny - fwdZ * nx,
        z: fwdZ * -ny + fwdX * nx,
      });
      if (wet) {
        const at = ragdoll.pelvisPos();
        if (wet.enter) {
          // going in is a combo beat: the harder the drop, the bigger the splash
          scoreBeat('water', Math.round(120 + Math.min(280, wet.fall * 16)), { at, strength: 0.8 });
          // going into the water hard is a landing too: same log, same damage
          noteImpact({
            kind: 'water',
            name: 'WATER',
            surface: 'water',
            speed: wet.fall,
            strength: 0.8,
            damage: impactDamage(0.8),
            at,
          });
          noteMission('pool');
          if (challenge) challengeWaterEntry(at, wet.fall);
          // and it hurts enough to hand Ouch back, the park's only way back up
          refundWaterOuch(wet.fall, at);
          // the lazy river is its own water: a ride counts as a river ride
          if (wet.enter.id === 'river') noteMission('river');
        } else if (wet.climb) {
          // a body bobbing in the pool is not a play: it keeps the sound and the
          // splash, and pays nothing, so floating still cannot farm the score
          audio.splash(0.45);
        } else if (wet.bump) {
          splash(at, at.y + 0.1, 'OOF!', 0.85);
          audio.splash(0.5);
        }
      }

      // the children's pad: cannons, sprinklers, the bucket and the arch
      const play = level.playGear(dt, ragdoll);
      if (play) {
        const at = { x: play.at.x, z: play.at.z, y: 0.15 };
        if (play.kind === 'cannon') {
          splash(at, 0.2, 'CANNONBALLED!', 1.3);
          audio.splash(1.0);
          scoreBeat('pad', play.points);
          noteMission('pad');
        } else if (play.kind === 'bucket') {
          splash(at, 0.2, 'BUCKET DUMP!', 1.9);
          audio.splash(1.5);
          shake = Math.max(shake, 0.35);
          scoreBeat('bucket', play.points, { strength: 0.9 });
          noteMission('bucket');
        } else if (play.kind === 'sprinkler') {
          audio.splash(0.3);
          audio.fountain(0.9);
        } else if (play.kind === 'arch') {
          audio.splash(0.32);
          audio.fountain(1.3);
        }
      }

      // the riptide: one mouth takes you in, the far one fires you out
      const vent = level.ventRide(dt, ragdoll, simTime);
      if (vent) {
        if (vent.enter) {
          audio.ventEnter();
          hud.notice({ text: 'RIPTIDE!', tone: 'combo' });
          scoreBeat('vent', 150);
        } else if (vent.launch) {
          const at = ragdoll.pelvisPos();
          audio.ventExit();
          audio.launch(1.15);
          audio.fountain(1.4);
          shake = Math.max(shake, 0.5);
          splash({ x: at.x, y: at.y - 1.2, z: at.z }, at.y - 1.2, 'SPLASHDOWN!', 1.9);
          scoreBeat('vent', 500, { at, strength: 0.9 });
          // a whole trip through the duct, counted where it ends
          noteMission('vent');
        }
      }

      // the toilet bowl: circles, tightens, then gets flushed
      const bowl = level.bowlRide(dt, ragdoll, simTime);
      if (bowl) {
        const at = ragdoll.pelvisPos();
        if (bowl.enter) {
          splash(at, at.y - 0.3, 'THE BOWL!', 1.5);
          audio.whoosh();
          scoreBeat('bowl', 300, { at });
        } else if (bowl.drop) {
          splash(at, at.y - 0.3, 'FLUSHED!', 1.8);
          audio.whoosh();
          scoreBeat('bowl', 600, { at, strength: 0.9 });
          noteMission('bowl');
        } else if (bowl.lap) {
          audio.splash(0.45);
        }
      }
    }
  }
  updateWreckingBall();
  updateHud();
  updateMotionFx(dt);

  if (debris) debris.update(dt, camera.position);
  if (dust) dust.update(dt);
  if (effects) effects.update(dt);
  updateHydrantSprays(dt);
  if (animals) {
    animals.update(dt);
    // An animal that has been hit is a small body on the road too: it kicks,
    // tries to get its front feet under it and gives up, like the people do.
    const c = CONFIG.floorLife.crowd;
    for (const a of animals.animals) {
      if (!a.loose) {
        crowdFloorEnd(a);
        continue;
      }
      const trunk = a.bodies.get('torso');
      const t = trunk.translation();
      const far = Math.hypot(t.x - camera.position.x, t.z - camera.position.z) > c.range;
      if (far || t.y > c.downY) {
        crowdFloorEnd(a);
        continue;
      }
      const pain = Math.min(c.painMax, c.critterPain + a.hits * c.critterHit);
      crowdFloorStep(a, critterPainRig(a), t, dt, pain);
    }
  }
  if (birds) {
    birds.update(dt);
    // anything the flock can be hit with, it can be hit by: the moving flyer
    if (game.state === 'live') {
      for (const hit of birds.checkHits(ragdoll)) hitBird(hit);
    }
  }
  if (fairies) {
    fairies.update(dt);
    if (game.state === 'live') {
      for (const hit of fairies.checkHits(ragdoll)) hitFairy(hit);
    }
  }
  if (dragon) {
    // the ears follow the camera, so a dragon can be heard coming round the
    // wheel and going away behind the castle
    camera.getWorldDirection(camDir);
    audio.setListener(camera.position, camDir);
    dragon.update(dt);
    if (game.state === 'live') {
      for (const hit of dragon.checkHits(ragdoll)) hitDragon(hit);
    }
  }
  if (emberDragon) {
    // the second creature flies its own circuit: same update, own track, own
    // voice, own knock-down and climb back
    emberDragon.update(dt);
    if (game.state === 'live') {
      for (const hit of emberDragon.checkHits(ragdoll)) hitDragon(hit);
    }
  }
  for (const h of helis) {
    const crash = h.update(dt);
    if (crash && crash.impact) heliExplode(crash.impact);
  }

  // Shadows follow the action, but 30 updates a second is indistinguishable in
  // motion and halves the shadow pass on a 60 fps phone.
  shadowClock += dt;
  if (shadowClock >= 1 / 30) {
    // the shadow box follows the flyer. It used to sit over the street's launch
    // area for every level, so the far pools and the castle cast nothing.
    if (ragdoll && ragdoll.pelvisPos) {
      const p = ragdoll.pelvisPos();
      if (Math.abs(p.x - shadowFocus.x) > 2 || Math.abs(p.z - shadowFocus.z) > 2) {
        shadowFocus.set(p.x, 0, p.z);
        placeKeyLight();
      }
    }
    renderer.shadowMap.needsUpdate = true;
    shadowClock = 0;
  }
  // the governor reads the frame that just happened: no measurement on the
  // menu, where the frame means nothing, and none on a tab that was asleep
  adaptQuality(dt);
  renderer.render(scene, camera);
  renderDirty = false;
  confirmSceneFrame();
  // First playable frame of a reloaded destination: only now are the scene,
  // camera and input ready, so only now does the neutral view step aside and
  // play=1 leave the address.
  if (routePending && !routeDone && app.playing && !contextLost
    && game.state !== 'menu' && game.state !== 'boot' && game.state !== 'paused') {
    completeRouteEntry('play');
  }
}

/** Pedestrians stroll their stretch of the pavement; traffic and cyclists run
 *  their route down the block and loop back to the start at the far end. */
/** Red, amber, green: one shared cycle the cars and the lamps both follow. */
function updateSignals(t) {
  const { green: g, amber: a } = CROSSING;
  const cycle = 2 * (g + a);
  const k = t % cycle;
  let ew = 'green';
  let ns = 'red';
  if (k < g) { ew = 'green'; ns = 'red'; }
  else if (k < g + a) { ew = 'amber'; ns = 'red'; }
  else if (k < 2 * g + a) { ew = 'red'; ns = 'green'; }
  else { ew = 'red'; ns = 'amber'; }
  if (ew === LIGHT_STATE.ew && ns === LIGHT_STATE.ns) return;
  LIGHT_STATE.ew = ew;
  LIGHT_STATE.ns = ns;
  if (signals && typeof signals.setPhase === 'function') signals.setPhase(LIGHT_STATE);
}

/** Where this car has to wait for its light, in world units along its route. */
function stopLineFor(prop) {
  const r = prop.route;
  if (prop.axis === 'z') return r.from.z < r.to.z ? CROSSING.northStop : CROSSING.southStop;
  return r.to.x > r.from.x ? CROSSING.eastStop : CROSSING.westStop;
}

/** Pedestrians stroll their stretch of the pavement; traffic and cyclists run
 *  their route down the block and loop back to the start at the far end. */
// Route speeds were authored as a fraction of a beat; convert them to believable
// metres per second. Long stretches should not make everyone sprint.
function routeWorldSpeed(prop) {
  const raw = prop.walk?.speed || 0.16;
  const activityScale = prop.activity === 'jog' ? 1.55 : prop.activity === 'skate' ? 1.3 : 1;
  return raw * 5.0 * activityScale;
}

function updateWalkers(h) {
  // gather the moving traffic once per turn instead of testing every prop, on
  // every physics substep
  if (!movers) movers = level.props.filter((p) => p.body.isKinematic());
  const pv = ragdoll.pelvisPos();
  const alarmOn = simTime < crowdAlarm.until;
  const focusOn = simTime < crowdFocus.until;
  updateCourt(h);
  for (const prop of movers) {
    // a citizen who has been knocked down is parked at y -70 and made Fixed until
    // the reset: no route, no kinematic target, no work
    if (!prop.body.isKinematic()) continue;

    // how frightened this person is: a bang nearby is scarier than the player
    // merely standing there, so the alarm radius drives the panic value
    const at = prop.body.translation();
    const flatHero = Math.hypot(pv.x - at.x, pv.z - at.z);
    const flatAlarm = alarmOn ? Math.hypot(at.x - crowdAlarm.x, at.z - crowdAlarm.z) : Infinity;
    prop.panic = alarmOn ? clamp(1 - flatAlarm / Math.max(1, crowdAlarm.radius), 0, 1) : 0;
    const scared = flatHero < 2.1 && pv.y < 2.6;

    if (prop.court) continue;

    const w = prop.walk;
    if (w) {
      // not everyone is a looky-loo: a curious subset notices the bang and
      // pauses to watch it before carrying on
      if (focusOn && prop.seenFocus !== crowdFocus.serial) {
        const flatFocus = Math.hypot(at.x - crowdFocus.x, at.z - crowdFocus.z);
        const last = prop.id.charCodeAt(prop.id.length - 1) || 0;
        if (last % 3 !== 0 && flatFocus < crowdFocus.radius) {
          prop.observeUntil = Math.max(prop.observeUntil || 0, simTime + 0.75 + (last % 4) * 0.16);
        }
        prop.seenFocus = crowdFocus.serial;
      }
      const observing = !prop.panic && simTime < (prop.observeUntil || 0);
      // a passer-by does not walk through the body: they stop dead, then scurry on
      prop.startle = clamp((prop.startle || 0) + (scared ? h * 5 : -h * 0.7), 0, 1);
      if (w.pause > 0) w.pause = Math.max(0, w.pause - h);
      const panic = prop.panic > 0.1;
      // a frightened walker ignores the kerb pauses and runs; when the alarm is
      // over the crossing stops are armed again from the current direction
      if (panic && !prop.wasPanic) { w.crossDone = null; w.stopDone = null; prop.faceYaw = null; }
      prop.wasPanic = panic;
      // turn around and take the route away from the bang
      if (panic) {
        const alongX = Math.abs(w.to.x - w.from.x) >= Math.abs(w.to.z - w.from.z);
        const danger = alongX ? crowdAlarm.x : crowdAlarm.z;
        const current = alongX ? at.x : at.z;
        const from = alongX ? w.from.x : w.from.z;
        const to = alongX ? w.to.x : w.to.z;
        const towardTo = to > from ? 1 : -1;
        // latch the choice once per alarm: a bang inside someone's beat would
        // otherwise flip them back and forth across the crater for the whole siren
        if (prop.fleeFor !== crowdAlarm.until) {
          prop.fleeFor = crowdAlarm.until;
          prop.fleeDir = danger > current ? -towardTo : towardTo;
        }
        w.dir = prop.fleeDir || towardTo;
        w.pause = 0;
      }
      const pausing = !panic && (observing || prop.startle > 0.45 || (w.pause || 0) > 0);
      prop.atStop = !panic && (w.pause || 0) > 0 && !observing && prop.startle <= 0.45;
      if (!pausing) prop.faceYaw = null;
      const routeLength = Math.max(0.001, Math.hypot(w.to.x - w.from.x, w.to.z - w.from.z));
      const remaining = w.dir > 0 ? (1 - w.t) * routeLength : w.t * routeLength;
      // slow down before the end of the beat; never arrive at full speed
      const stopCap = Math.sqrt(Math.max(0, 2 * 2.6 * remaining));
      const desired = pausing ? 0 : Math.min(routeWorldSpeed(prop) * (panic ? 2.1 : 1), stopCap);
      const currentSpeed = prop.moveSpeed || 0;
      const accel = panic ? 5.2 : pausing ? 6 : 3.2;
      prop.moveSpeed = currentSpeed < desired
        ? Math.min(desired, currentSpeed + accel * h)
        : Math.max(desired, currentSpeed - accel * h);
      if (prop.moveSpeed < 0.001) prop.moveSpeed = 0;

      // advance by metres, not by a fraction of the route: a short beat and a
      // long beat then use the same natural walking speed
      if (prop.moveSpeed > 0) {
        let nextT = w.t + (prop.moveSpeed * h / routeLength) * w.dir;
        // Phase 14: crossers stop at each kerb for a few seconds before they
        // step into the road. Each stop is latched per direction so they do not
        // get stuck, and the latch clears when they turn at either end.
        let stopped = false;
        if (!panic && w.crossings && w.crossings.length) {
          if (!w.crossDone) w.crossDone = {};
          for (let ci = 0; ci < w.crossings.length; ci += 1) {
            const c = w.crossings[ci];
            const key = (w.dir > 0 ? 'f' : 'b') + ci;
            if (w.crossDone[key]) continue;
            const reach = w.dir > 0 ? (w.t < c.t && nextT >= c.t) : (w.t > c.t && nextT <= c.t);
            if (!reach) continue;
            nextT = c.t;
            w.crossDone[key] = true;
            w.pause = Math.max(w.pause || 0, c.wait || 1.8);
            prop.moveSpeed = 0;
            prop.faceYaw = null;
            stopped = true;
            break;
          }
        }
        // Phase 17: activity stops — a shopper turns to the window, a courier
        // sets the parcel down, a mascot or stroller pauses at a beat. Each is
        // latched per direction and clears when the route turns at either end.
        if (!stopped && !panic && w.stops && w.stops.length) {
          if (!w.stopDone) w.stopDone = {};
          for (let ci = 0; ci < w.stops.length; ci += 1) {
            const c = w.stops[ci];
            const key = (w.dir > 0 ? 'f' : 'b') + ci;
            if (w.stopDone[key]) continue;
            const reach = w.dir > 0 ? (w.t < c.t && nextT >= c.t) : (w.t > c.t && nextT <= c.t);
            if (!reach) continue;
            nextT = c.t;
            w.stopDone[key] = true;
            w.pause = Math.max(w.pause || 0, c.wait || 1.4);
            prop.moveSpeed = 0;
            prop.faceYaw = c.face != null ? c.face
              : prop.activity === 'shop' ? (w.to.z >= 0 ? 0 : Math.PI) : null;
            break;
          }
        }
        w.t = nextT;
        if (w.t >= 1) {
          w.t = 1;
          w.dir = -1;
          w.pause = 0.55 + (prop.id.length % 5) * 0.12;
          w.crossDone = null;
          w.stopDone = null;
          prop.faceYaw = null;
          prop.moveSpeed = 0;
        } else if (w.t <= 0) {
          w.t = 0;
          w.dir = 1;
          w.pause = 0.55 + (prop.id.length % 5) * 0.12;
          w.crossDone = null;
          w.stopDone = null;
          prop.faceYaw = null;
          prop.moveSpeed = 0;
        }
      }
      const x = w.from.x + (w.to.x - w.from.x) * w.t;
      const z = w.from.z + (w.to.z - w.from.z) * w.t;
      prop.body.setNextKinematicTranslation({ x, y: w.from.y, z });
      // face the direction of travel, or turn toward the window at a shop stop
      const routeYaw = Math.atan2((w.to.x - w.from.x) * w.dir, (w.to.z - w.from.z) * w.dir);
      const targetYaw = prop.faceYaw != null && (w.pause || 0) > 0 ? prop.faceYaw : routeYaw;
      const currentYaw = prop.turnYaw ?? yawOf(prop.body.rotation());
      const yaw = dampAngle(currentYaw, targetYaw, h, panic ? 7 : 5);
      prop.turnYaw = yaw;
      prop.body.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
      continue;
    }

    const r = prop.route;
    if (!r) continue;
    let next = r.t + (h * r.speed) / r.length;
    if (prop.lights && LIGHT_STATE[prop.lights] !== 'green') {
      // hold at the line: a car sitting in the middle of the junction looks broken
      const line = stopLineFor(prop);
      const from = r.from[prop.axis];
      const span = r.to[prop.axis] - from || 1;
      const tStop = (line - from) / span;
      // <= and >= so a car already parked on the line stays there instead of
      // creeping through on the very next frame
      if (span > 0 ? r.t <= tStop && next > tStop : r.t >= tStop && next < tStop) next = tStop;
    }
    r.t = next;
    if (r.t >= 1) r.t -= 1;
    const x = r.from.x + (r.to.x - r.from.x) * r.t;
    const z = r.from.z + (r.to.z - r.from.z) * r.t;
    prop.body.setNextKinematicTranslation({ x, y: r.from.y, z });
    const yaw = Math.atan2(r.to.z - r.from.z, r.to.x - r.from.x);
    prop.body.setNextKinematicRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  }
}

// Large park furniture stays visible at any distance; small loose props are
// hidden past the render cull so a phone does not pay a draw call for a chair
// 90 m away. Their physics bodies keep simulating either way.
const PROP_LOD_KEEP = new Set([
  'lifeguardTower', 'cabana', 'tree', 'billboard', 'canopy', 'volleyNet', 'fence',
  'vehicle', 'car', 'truck', 'bus', 'foodcart', 'wreckingBall', 'boom', 'pipes',
  'mixer', 'dumpster', 'parkSign', 'zoneSign',
]);

function syncMeshes(dt = 1 / 60) {
  const crowdTime = performance.now() / 1000;
  syncNpcRigs(crowdTime);
  syncBikeRigs(crowdTime);
  if (heroSkinned) {
    // continuous skinned body: each bone takes its Rapier body's world transform
    syncSkinnedHero(heroSkinned, ragdoll);
    if (game.launchWaveAt != null) {
      const waveAge = simTime - game.launchWaveAt;
      if (game.state === 'live' && waveAge >= 0 && waveAge < 2.0) applyRedCarpetWave(heroSkinned, waveAge);
      else game.launchWaveAt = null;
    }
    if (game.cardDropAt != null) {
      const dropAge = simTime - game.cardDropAt;
      if (game.state === 'live' && dropAge >= 0) applyHexCardDrop(heroSkinned, dropAge);
      else if (game.state !== 'live') game.cardDropAt = null;
    }
    // Phase 06: Simone's quiet "...eight." arm lift after the first quiet recovery
    if (game.simoneCount && game.simoneCount.eightAt != null) {
      const eightAge = simTime - game.simoneCount.eightAt;
      if (game.state === 'live' && eightAge >= 0 && eightAge < 1.05) applySimoneQuietEight(heroSkinned, eightAge, game.simoneCount.port);
      else if (game.state !== 'live' || eightAge >= 1.05) game.simoneCount.eightAt = null;
    }
    // Phase 06: her poms squeeze toward the grip while she loads the sling
    if (heroSkinned.id === 'simone-sparks') {
      applySimoneSlingPoms(heroSkinned, game.state === 'aim' ? Math.max(0, Math.min(1, aim.power || 0)) : 0);
    }
    // Phase 07: shared crash presentation overlays for the seven women.  These
    // premultiply arm/head rotations on top of the Rapier-owned pose and are
    // dropped the moment the run leaves live.  Marisol's wave, Vesper's card
    // drop and Simone's quiet-eight lift are drawn by the existing blocks above.
    if (game.crashCue) {
      const cc = game.crashCue;
      if (game.state === 'live') {
        if (cc.anticAt != null) {
          const a = simTime - cc.anticAt;
          if (a >= 0 && a < cc.anticDuration) {
            if (cc.anticGesture !== 'wave') {
              applyCrashGesture(heroSkinned, cc.anticGesture, a, { port: game.simoneCount ? game.simoneCount.port : 'L' });
            }
          } else if (a >= cc.anticDuration) cc.anticAt = null;
        }
        if (cc.reactionAt != null) {
          const a = simTime - cc.reactionAt;
          const g = cc.reactionGesture;
          if (a >= 0 && a < cc.reactionDuration) {
            if (g !== 'poms' && g !== 'card-drop') {
              applyCrashGesture(heroSkinned, g, a, { port: game.simoneCount ? game.simoneCount.port : 'L' });
            }
          } else if (a >= cc.reactionDuration) cc.reactionAt = null;
        }
        if (cc.flinchAt != null) {
          const a = simTime - cc.flinchAt;
          const fd = gestureDuration('flinch');
          if (a >= 0 && a < fd) applyCrashGesture(heroSkinned, 'flinch', a);
          else if (a >= fd) cc.flinchAt = null;
        }
        if (cc.faceAt != null) {
          const a = simTime - cc.faceAt;
          if (a >= 0 && a < 0.6) applyCrashFace(heroSkinned, cc.faceKind, a);
          else { clearCrashFace(heroSkinned); cc.faceAt = null; }
        }
      } else {
        cc.anticAt = null;
        cc.reactionAt = null;
        cc.flinchAt = null;
        cc.faceAt = null;
        clearCrashFace(heroSkinned);
      }
    }
  } else {
    for (const part of ragdoll.parts) {
      const mesh = ragMeshes.get(part.name);
      const t = part.body.translation();
      const r = part.body.rotation();
      mesh.position.set(t.x, t.y, t.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
      // cartoon squash and stretch: fast-swinging limbs thin out and get longer
      if (mesh.userData.stretch) {
        const w = part.body.angvel();
        const s = 1 + Math.min(0.26, Math.hypot(w.x, w.y, w.z) * 0.018);
        const thin = 1 / Math.sqrt(s);
        mesh.scale.set(thin, s, thin);
      }
    }
  }
  const camX = camera.position.x;
  const camY = camera.position.y;
  const camZ = camera.position.z;
  const propCull = CONFIG.performance.propCull || 0;
  const propCull2 = propCull * propCull;
  for (const prop of level.props) {
    const group = propMeshes.get(prop.id);
    if (!group) continue;
    const sleeping = prop.body.isSleeping();
    let tx;
    let ty;
    let tz;
    if (!forceSync && sleeping) {
      // a settled prop has not moved: its mesh already shows the right pose
      tx = group.position.x;
      ty = group.position.y;
      tz = group.position.z;
    } else {
      const t = prop.body.translation();
      const r = prop.body.rotation();
      tx = t.x; ty = t.y; tz = t.z;
      group.position.set(tx, ty, tz);
      group.quaternion.set(r.x, r.y, r.z, r.w);
      // the wheels of anything driving turn with the road
      const visual = group.children[0];
      const wheels = visual && visual.userData.wheels;
      if (wheels) {
        const routeSpin = prop.route ? prop.route.speed : null;
        const v = routeSpin == null ? prop.body.linvel() : null;
        const q = routeSpin == null ? prop.body.rotation() : null;
        const yaw = q ? Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)) : 0;
        const vLocalX = v ? v.x * Math.cos(yaw) - v.z * Math.sin(yaw) : 0;
        const dy = Math.min(0.06, Math.max(0, dt));
        for (const w of wheels) {
          const radius = Math.max(0.06, w.rate || w.radius || 0.34);
          if (routeSpin != null) {
            // traffic and route props roll at their authored road speed
            w.angle = -simTime * (routeSpin / radius);
          } else {
            // a free body rolls at its real ground speed along its own heading
            w.angle = (w.angle || 0) - (vLocalX / radius) * dy;
          }
          w.node.rotation.z = w.angle;
        }
      }
    }
    if (propCull > 0 && !PROP_LOD_KEEP.has(prop.type)) {
      const dx = tx - camX;
      const dy = ty - camY;
      const dz = tz - camZ;
      const visible = dx * dx + dy * dy + dz * dz <= propCull2;
      if (group.visible !== visible) group.visible = visible;
    } else if (!group.visible) {
      group.visible = true;
    }
  }
  forceSync = false;
}

function updateAimVisuals(dt = 0) {
  // The rig is a spring. It follows the pull while the player drags, and when the
  // bands let go it snaps forward past its stop, clanks, and settles back. One
  // number, `launcherLoad`, moves every part of it: deck, plank, arms, beacon.
  const aiming = game.state === 'aim';
  const target = aiming ? aim.power : 0;
  if (aiming) {
    loadIn = Math.min(1, loadIn + dt / 0.5);
    if (aim.power > 0.02) loadIn = 1;
  }
  // Recoil is the same carriage spring along its rails: the release sets a
  // small forward velocity and the non-aiming spring returns it with a short,
  // damped overshoot. No extra body impulse is applied anywhere.
  launcherKick = 0;
  const stiff = aiming ? 240 : 430;
  const damp = aiming ? 27 : 22;
  // Sub-step the rig spring so a slow phone frame can never overshoot the pull
  // past its stops: the carriage, flyer and camera all read this one value.
  const springSteps = Math.min(12, Math.max(1, Math.ceil(dt * 90)));
  const springH = dt / springSteps;
  for (let s = 0; s < springSteps; s += 1) {
    launcherVel += (target - launcherLoad) * stiff * springH;
    launcherVel -= launcherVel * damp * springH;
    launcherLoad += launcherVel * springH;
  }
  if (Math.abs(target - launcherLoad) < 0.001 && Math.abs(launcherVel) < 0.01) {
    launcherLoad = target;
    launcherVel = 0;
  }
  // One normalised pull drives everything below: carriage travel, flyer pose,
  // hand grips, band stretch, creak and camera response all read this value.
  const pull = clamp(launcherLoad, 0, 1);
  slingPull = pull;
  if (launcher) launcher.setLoad(launcherLoad, aim.yaw);

  // The flyer is on the same carriage: pulling drags him back against the pad,
  // and a new turn starts with him stepping onto the pad from the front lip.
  if (aiming) {
    audio.setPull(pull);
    const e = loadIn * loadIn * (3 - 2 * loadIn);
    const at = pouchOrigin();
    // the first beat of a turn: he steps off the pad's front lip and settles
    // back into the pouch, so he is never dropped into it out of nowhere
    launcher.faceNormal(stepDir);
    at.x += stepDir.x * (1 - e) * 0.34;
    at.z += stepDir.z * (1 - e) * 0.34;
    at.y += Math.sin(Math.PI * e) * 0.04;
    ragdoll.holdPose(loadingPose(pull, e, heroMoves(), aim.yaw), at, poseAngle);
    // The crouch changes the length of his legs, so a fixed hip height would
    // leave him floating. Measure the bottom of both shoe soles and drop the
    // whole body onto the carriage pad, then pose once more: exact, because a
    // vertical shift moves every part of a posed ragdoll together.
    ragdoll.solePoint(0, footA);
    ragdoll.solePoint(1, footB);
    const drop = launcher.deckTop - Math.min(footA.y, footB.y);
    if (Math.abs(drop) > 0.002) {
      at.y += drop;
      ragdoll.holdPose(loadingPose(pull, e, heroMoves(), aim.yaw), at, poseAngle);
      ragdoll.solePoint(0, footA);
      ragdoll.solePoint(1, footB);
    }
    // his hands close on the grips and the toe/heel stops hug his shoe soles
    ragdoll.handPoint(0, handA);
    ragdoll.handPoint(1, handB);
    launcher.setHands(handA, handB);
    launcher.setFeet(footA, footB);
  }

  // the snap is the last thing the slingshot has to say: once the elastic has
  // let go and the camera has swung in behind him, the whole rig leaves the
  // scene with the cords, and only comes back when the next turn puts him on
  // the deck again. `slingOut` matches the camera's launch blend, so the rig is
  // already behind the lens when it goes.
  if (slingOut > 0) slingOut = Math.max(0, slingOut - dt);
  // hidden from the moment he is away until the next turn puts him back on the
  // deck, whatever the run is doing in between (flight, landing, pause, results)
  const shown = !!launcher && (!slingAway || aiming || slingOut > 0);
  if (launcher && launcher.root.visible !== shown) launcher.root.visible = shown;
  for (const mesh of bands) mesh.visible = shown;
  const dragging = aiming && aim.id !== null;
  aimChevrons.visible = dragging;
  aimDots.visible = dragging;
  aimRing.visible = dragging;
  aimMarker.visible = dragging;
  if (!shown) return;

  // the straps haze out as they let go; their stretch is the real distance from
  // each fork anchor plate to the pouch ear, not an animation
  if (bandMat) bandMat.opacity = aiming ? 1 : clamp(slingOut / SLING_OUT, 0, 1) * 0.9;
  launcher.faceNormal(bandFace);
  for (let i = 0; i < bands.length; i += 1) {
    // Elastic endpoints: fixed fork tip and the moving pouch ear, never a
    // cached hand grip. Both update immediately as the carriage recoils.
    launcher.bandEnds(i, bandA, bandB);
    placeBand(bands[i], bandA, bandB, bandFace);
  }
  if (!dragging) return;

  // The ladder runs the whole arc, right down to where he lands, so the shot is
  // readable end to end. Chevrons are dropped by distance along the arc, not by
  // time: evenly spaced in the air is what makes it read as a ladder.
  const path = aimPath();
  const flight = Math.max(0.1, path.t);
  const maxN = CONFIG.launch.chevrons;
  const start = path[0];
  let px = start.x;
  let py = start.y;
  let pz = start.z;
  // start the ladder a little downrange: the first chevron used to sit right
  // under the camera, filling a third of the screen before anything else read
  let acc = CONFIG.launch.chevronStart;
  let n = 0;
  const sample = 0.04;

  // Phase 3: dots along the whole predicted arc, evenly spaced by arc length.
  // The spacing adapts so a tiny hop still shows a few dots while a full park
  // shot spreads its dots all the way to the landing marker.
  let arcLen = 0;
  let lx = start.x;
  let ly = start.y;
  let lz = start.z;
  for (let tt = sample; tt <= flight + 1e-6; tt += sample) {
    const p = path[Math.min(flight, tt)];
    arcLen += Math.hypot(p.x - lx, p.y - ly, p.z - lz);
    lx = p.x;
    ly = p.y;
    lz = p.z;
  }
  const maxDots = CONFIG.launch.dots;
  const dotSpacing = Math.max(CONFIG.launch.dotGap, arcLen / Math.max(1, maxDots - 1));
  let dotN = 0;
  let dotWalk = 0;
  let nextDot = CONFIG.launch.dotStart;
  lx = start.x;
  ly = start.y;
  lz = start.z;
  for (let tt = sample; tt <= flight + 1e-6 && dotN < maxDots; tt += sample) {
    const p = path[Math.min(flight, tt)];
    dotWalk += Math.hypot(p.x - lx, p.y - ly, p.z - lz);
    lx = p.x;
    ly = p.y;
    lz = p.z;
    if (dotWalk >= nextDot) {
      const f = Math.min(1, tt / flight);
      dotPts[dotN * 3] = p.x;
      dotPts[dotN * 3 + 1] = p.y;
      dotPts[dotN * 3 + 2] = p.z;
      dotSize[dotN] = 0.82 + 0.35 * f;
      dotN += 1;
      nextDot = dotWalk + dotSpacing;
    }
  }
  for (let i = 0; i < maxDots; i += 1) {
    if (i >= dotN) {
      dummy.matrix.makeScale(0.0001, 0.0001, 0.0001);
      dummy.matrix.setPosition(0, -80, 0);
    } else {
      chevA.set(dotPts[i * 3], dotPts[i * 3 + 1], dotPts[i * 3 + 2]);
      const camDist = camera.position.distanceTo(chevA);
      const near = THREE.MathUtils.clamp(camDist / CONFIG.launch.dotNearCam, 0.4, 1);
      const size = dotSize[i] * near * (0.9 + aim.power * 0.3);
      dummy.matrix.makeScale(size, size, size);
      dummy.matrix.setPosition(chevA);
    }
    aimDots.setMatrixAt(i, dummy.matrix);
  }
  aimDots.instanceMatrix.needsUpdate = true;
  aimDots.material.opacity = 0.72 + aim.power * 0.24;

  for (let tt = sample; tt <= flight + 1e-6 && n < maxN; tt += sample) {
    const p = path[Math.min(flight, tt)];
    const dx = p.x - px;
    const dy = p.y - py;
    const dz = p.z - pz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    acc += d;
    const f = Math.min(1, tt / flight);
    if (acc >= CONFIG.launch.chevronGap + (CONFIG.launch.chevronGapFar - CONFIG.launch.chevronGap) * f) {
      chevPts[n * 3] = p.x;
      chevPts[n * 3 + 1] = p.y;
      chevPts[n * 3 + 2] = p.z;
      chevTan[n * 3] = d > 1e-6 ? dx / d : 0;
      chevTan[n * 3 + 1] = d > 1e-6 ? dy / d : 1;
      chevTan[n * 3 + 2] = d > 1e-6 ? dz / d : 0;
      chevSize[n] = 0.72 + 0.46 * f;
      n += 1;
      acc = 0;
    }
    px = p.x;
    py = p.y;
    pz = p.z;
  }
  for (let i = 0; i < maxN; i += 1) {
    if (i >= n) {
      dummy.matrix.makeScale(0.0001, 0.0001, 0.0001);
      dummy.matrix.setPosition(0, -80, 0);
    } else {
      chevA.set(chevPts[i * 3], chevPts[i * 3 + 1], chevPts[i * 3 + 2]);
      chevDir.set(chevTan[i * 3], chevTan[i * 3 + 1], chevTan[i * 3 + 2]);
      // billboard: face the camera, but point the apex along the arc
      chevToCam.subVectors(camera.position, chevA);
      if (chevToCam.lengthSq() < 1e-6) chevToCam.set(0, 0, 1);
      chevToCam.normalize();
      chevY.copy(chevDir).addScaledVector(chevToCam, -chevDir.dot(chevToCam));
      if (chevY.lengthSq() < 0.04) chevY.set(0, 1, 0).addScaledVector(chevToCam, -chevToCam.y);
      chevY.normalize();
      chevX.crossVectors(chevY, chevToCam).normalize();
      // a chevron near the lens covers half the view: shrink with proximity
      // instead of perspective, so the ladder fades into a trail downrange
      const camDist = camera.position.distanceTo(chevA);
      const near = THREE.MathUtils.clamp(camDist / CONFIG.launch.chevronNearCam, 0.5, 1);
      const size = chevSize[i] * near;
      dummy.matrix.makeBasis(chevX, chevY, chevToCam);
      dummy.matrix.scale(chevScale.set(size, size, size));
      dummy.matrix.setPosition(chevA);
    }
    aimChevrons.setMatrixAt(i, dummy.matrix);
  }
  aimChevrons.instanceMatrix.needsUpdate = true;
  aimChevrons.material.opacity = 0.32 + aim.power * 0.22;

  // the reticle floats where the arc ends, and the flat marker sits on the patch
  // of ground he will actually hit
  const beat = Math.sin(performance.now() * (0.006 + aim.power * 0.012)) * (0.05 + aim.power * 0.05);
  const land = path[flight];
  aimRing.position.set(land.x, land.y + 0.4, land.z);
  aimRing.lookAt(camera.position);
  aimRing.scale.setScalar(0.9 + aim.power * 0.4 + beat);
  aimRing.material.opacity = 0.6 + aim.power * 0.3;
  aimMarker.position.set(path.x, 0.04, path.z);
  aimMarker.scale.setScalar(0.92 + aim.power * 0.42 + beat);
}

/**
 * The forecast the daily shows while the sling is loaded. It is drawn from the
 * same ballistics the body is fired on, with the wheel carried forward over the
 * flight time, so power, direction and the wheel's rotation all move it. It is
 * a forecast rather than a promise: the ragdoll still tumbles, bounces and
 * settles on its own, and the payout is whatever the first contact lands on.
 */
function updateDailyAimHint() {
  if (!IS_DAILY || !dailyVisuals || !level || !level.wheel) return;
  if (!dailyRun || dailyRun.done || dailyRun.locked) {
    dailyVisuals.hideAim();
    dailyPrediction = null;
    return;
  }
  const now = performance.now();
  if (now - dailyHintAt < 33) return;
  dailyHintAt = now;
  if (game.state === 'aim') {
    dailyPrediction = predictLanding({
      origin: aimAt,
      dir: directionFor(aim.yaw, aim.pitch),
      speed: speedForPower(aim.power, LAUNCH_SCALE),
      angle: level.wheel.angle,
      spin: DAILY.wheel.spin,
      gravity: CONFIG.physics.gravity,
      damping: CONFIG.ragdoll.linearDamping,
    });
  } else if (game.state === 'live' && dailyRun.shot) {
    // in the air the forecast is the body's own flight: where this tumble lands
    // if the thumb lets go now. Pushing the stick moves the wedge with it, which
    // is what makes steering for the jackpot something a player can watch happen
    // instead of guessing at.
    const p = ragdoll.pelvisPos();
    const v = ragdoll.pelvisLinvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    if (!(speed > 0.4)) return;
    dailyPrediction = predictLanding({
      origin: new THREE.Vector3(p.x, p.y, p.z),
      dir: { x: v.x / speed, y: v.y / speed, z: v.z / speed },
      speed,
      angle: level.wheel.angle,
      spin: DAILY.wheel.spin,
      gravity: CONFIG.physics.gravity,
      damping: CONFIG.ragdoll.linearDamping,
    });
  } else {
    return;
  }
  dailyVisuals.showAim(dailyPrediction);
}

/** The flight path the body will take, so the trail and the landing ring match the physics. */
function aimPath() {
  return flightPath(aimAt, aim.power, aim.yaw, aim.pitch, shotScale());
}

function hideAimVisuals() {
  for (const mesh of bands) mesh.visible = false;
  aimChevrons.visible = false;
  aimDots.visible = false;
  aimRing.visible = false;
  aimMarker.visible = false;
}

/* ---------------------------------------------------------------- camera */

function flightYaw() {
  const v = ragdoll.pelvisLinvel();
  const sp = Math.hypot(v.x, v.z);
  return sp > 2.2 ? Math.atan2(v.z, v.x) : cam.yaw;
}

/* ------------------------------------------------------------------ aim camera
 * Frame the complete launcher from behind the flyer using the rig's real world
 * bounds every frame. The old fixed origin/distance pair put the launcher in a
 * different place on every map (and sometimes buried it low off-screen); solving
 * from the actual Box3 keeps the whole machine at 26-36% of usable height, low
 * in frame, with the avenue/lane/castle clearly ahead.
 */
const rigFrameBox = new THREE.Box3();
const rigFrameCenter = new THREE.Vector3();
const rigFrameSize = new THREE.Vector3();
const rigFrameProbe = new THREE.PerspectiveCamera();
const rigFrameCorner = new THREE.Vector3();
const rigFramePos = new THREE.Vector3();
const rigFrameLook = new THREE.Vector3();
const rigFrameMeasure = { fraction: 0, center: 0, top: 0, bottom: 0, left: 0, right: 0 };

function launcherRigBounds() {
  if (!launcher || !launcher.root) return null;
  launcher.root.updateMatrixWorld(true);
  rigFrameBox.setFromObject(launcher.root);
  if (rigFrameBox.isEmpty()) return null;
  return rigFrameBox;
}

function measureRigProjection(box, camPos, lookPos, fov, aspect) {
  const m = rigFrameMeasure;
  rigFrameProbe.fov = fov;
  rigFrameProbe.aspect = aspect;
  rigFrameProbe.near = 0.1;
  rigFrameProbe.far = 400;
  rigFrameProbe.position.copy(camPos);
  rigFrameProbe.up.set(0, 1, 0);
  rigFrameProbe.lookAt(lookPos);
  rigFrameProbe.updateProjectionMatrix();
  rigFrameProbe.updateMatrixWorld(true);
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < 8; i += 1) {
    rigFrameCorner.set(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z
    );
    rigFrameCorner.project(rigFrameProbe);
    if (rigFrameCorner.x < minX) minX = rigFrameCorner.x;
    if (rigFrameCorner.x > maxX) maxX = rigFrameCorner.x;
    if (rigFrameCorner.y < minY) minY = rigFrameCorner.y;
    if (rigFrameCorner.y > maxY) maxY = rigFrameCorner.y;
  }
  m.fraction = (maxY - minY) / 2;       // share of viewport height (NDC is -1..1)
  m.center = (maxY + minY) / 2;
  m.top = (1 - maxY) / 2;               // screen fraction from top
  m.bottom = (1 - minY) / 2;
  m.left = (minX + 1) / 2;
  m.right = (maxX + 1) / 2;
  return m;
}

function solveAimFraming({ yaw, side, charge, aimX = 0, narrow = 0, fov = 55, aspect = 0.462 }) {
  const box = launcherRigBounds();
  if (!box || !(aspect > 0)) return null;
  box.getCenter(rigFrameCenter);
  box.getSize(rigFrameSize);
  // Keep each level's authored camera character by taking its elevation from
  // the same aimDistance/aimHeight pair, measured from the real rig centre.
  const originY = CONFIG.launch.origin.y;
  const cfgDist = IS_DAILY ? 6.2 + narrow * 1.7 : CONFIG.camera.aimDistance;
  const cfgHeight = IS_DAILY ? 3.2 + narrow * 0.55 : CONFIG.camera.aimHeight;
  const tanE = Math.max(0.08, (originY + cfgHeight - rigFrameCenter.y) / Math.max(1, cfgDist));
  const lookAhead = CONFIG.camera.aimLookAhead * (1 - 0.16 * clamp(charge, 0, 1));
  // Rest sits at 32% of usable height; a full pull drifts to 28%, both inside
  // the 26-36% target and low in frame (centre around -0.46 NDC).
  const targetFrac = 0.32 - 0.04 * clamp(charge, 0, 1);
  const targetCenter = -0.46;
  const fx = Math.cos(yaw);
  const fz = Math.sin(yaw);
  const put = (dist, lookY) => {
    rigFramePos.set(
      rigFrameCenter.x - fx * dist - fz * side,
      Math.max(CONFIG.camera.minHeight, rigFrameCenter.y + tanE * dist),
      rigFrameCenter.z - fz * dist + fx * side
    );
    rigFrameLook.set(rigFrameCenter.x + fx * lookAhead, lookY, rigFrameCenter.z + fz * lookAhead);
    return measureRigProjection(box, rigFramePos, rigFrameLook, fov, aspect);
  };
  const solveLook = (dist) => {
    let lo = rigFrameCenter.y - 9;
    let hi = rigFrameCenter.y + 9;
    for (let j = 0; j < 22; j += 1) {
      const mid = (lo + hi) * 0.5;
      const mm = put(dist, mid);
      if (mm.center < targetCenter) hi = mid;
      else lo = mid;
    }
    return (lo + hi) * 0.5;
  };
  let D = Math.max(3, cfgDist);
  let lookY = originY - 0.05 - CONFIG.camera.aimLookDrop;
  for (let it = 0; it < 9; it += 1) {
    lookY = solveLook(D);
    const mm = put(D, lookY);
    if (Math.abs(mm.fraction - targetFrac) < 0.001) break;
    D = Math.max(2.5, Math.min(24, D * (mm.fraction / targetFrac)));
  }
  lookY = solveLook(D);
  const finalLookY = lookY + aimX * CONFIG.camera.pitchAim * 0.6;
  const pos = new THREE.Vector3(
    rigFrameCenter.x - fx * D - fz * side,
    Math.max(CONFIG.camera.minHeight, rigFrameCenter.y + tanE * D),
    rigFrameCenter.z - fz * D + fx * side
  );
  const look = new THREE.Vector3(rigFrameCenter.x + fx * lookAhead, finalLookY, rigFrameCenter.z + fz * lookAhead);
  const finalM = measureRigProjection(box, pos, look, fov, aspect);
  return { pos, look, distance: D, height: tanE * D, fraction: finalM.fraction, center: finalM.center };
}

/** Dev/evidence view of the live camera against the real launcher bounds. */
function cameraFrameInfo() {
  const box = launcherRigBounds();
  if (!box) return null;
  camera.updateMatrixWorld(true);
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < 8; i += 1) {
    rigFrameCorner.set(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z
    );
    rigFrameCorner.project(camera);
    if (rigFrameCorner.x < minX) minX = rigFrameCorner.x;
    if (rigFrameCorner.x > maxX) maxX = rigFrameCorner.x;
    if (rigFrameCorner.y < minY) minY = rigFrameCorner.y;
    if (rigFrameCorner.y > maxY) maxY = rigFrameCorner.y;
  }
  const top = (1 - maxY) / 2;
  const bottom = (1 - minY) / 2;
  return {
    fraction: (maxY - minY) / 2,
    usableFraction: bottom - top,
    center: (maxY + minY) / 2,
    top,
    bottom,
    left: (minX + 1) / 2,
    right: (maxX + 1) / 2,
    fov: camera.fov,
    aspect: camera.aspect,
    width: size.w,
    height: size.h,
    rigMin: box.min.toArray(),
    rigMax: box.max.toArray(),
    camera: camera.position.toArray(),
    look: cam.look.toArray(),
  };
}

function aimLineProbe() {
  if (!launcher || !camera) return null;
  const pouch = launcher.pouchPoint(new THREE.Vector3());
  const dir = aimDirection();
  const target = pouch.clone().addScaledVector(dir, 18);
  const from = camera.position.clone();
  const to = target.clone().sub(from);
  const len = to.length() || 1;
  const ray = new THREE.Raycaster(from, to.clone().multiplyScalar(1 / len), 0.05, len - 0.05);
  const hits = ray.intersectObject(launcher.root, true).filter((h) => h.object.visible);
  const ndc = target.clone().project(camera);
  return {
    clear: hits.length === 0,
    hits: hits.length,
    first: hits[0] ? hits[0].object.name || hits[0].object.type : null,
    targetNdc: [+ndc.x.toFixed(3), +ndc.y.toFixed(3), +ndc.z.toFixed(3)],
    targetOnScreen: Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1 && ndc.z < 1,
  };
}

/* ------------------------------------------------------------ camera clip */

// Phase 09: the chase and manual orbit camera never sits behind a wall. One
// ray goes from the flyer's chest to the wanted lens; the first solid between
// them (a building, the ground, a vehicle, a crate) pulls the lens in front of
// it with a small margin. The flyer's own limbs are skipped so the body never
// counts as an obstacle. Special framings call their own shots and opt out.
const camClipOrigin = new THREE.Vector3();
const camClipDir = new THREE.Vector3();
const camClipOwn = new Set();

function clipCamera(anchor, want, out) {
  out.copy(want);
  if (!world || !ragdoll || !ragdoll.parts) return out;
  const dx = want.x - anchor.x;
  const dy = want.y - anchor.y;
  const dz = want.z - anchor.z;
  const len = Math.hypot(dx, dy, dz);
  if (!(len > 0.6)) return out;
  camClipOrigin.set(anchor.x, anchor.y, anchor.z);
  camClipDir.set(dx / len, dy / len, dz / len);
  camClipOwn.clear();
  for (const part of ragdoll.parts) {
    const body = part && part.body;
    if (body) camClipOwn.add(body.handle);
  }
  let hit = null;
  try {
    hit = world.castRay(
      new RAPIER.Ray(camClipOrigin, camClipDir),
      len,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      (collider) => {
        if (!collider || collider.isSensor()) return false;
        const parent = collider.parent ? collider.parent() : null;
        return !parent || !camClipOwn.has(parent.handle);
      }
    );
  } catch (e) { return out; }
  if (!hit) return out;
  let keep = hit.timeOfImpact - CONFIG.camera.collisionMargin;
  if (keep < CONFIG.camera.collisionNear) {
    keep = Math.max(0.04, Math.min(CONFIG.camera.collisionNear, hit.timeOfImpact * 0.6));
  }
  const f = Math.min(1, keep / len);
  out.set(anchor.x + dx * f, anchor.y + dy * f, anchor.z + dz * f);
  return out;
}

function updateCamera(dt) {
  const aiming = game.state === 'aim';
  // For a tenth of a second after the release the camera stays on the machine:
  // he leaves the frame before the camera turns to follow, which is what makes
  // the shot read as fast instead of the camera simply tracking him.
  if (launchHold > 0) launchHold = Math.max(0, launchHold - dt);
  const framing = aiming || launchHold > 0;
  // holding to look orbits even with Ouch in hand, which is the whole point of it
  const orbiting = canOrbit() || orbit.id !== null;
  // a fast flight opens the chase camera up so the body never leaves the frame
  const airSpeed = framing ? 0 : ragdoll.speeds().linear;
  // inside the air duct there is nowhere to open up to: the camera has to stay
  // in the bore, close behind the body, or it ends up outside the pipe
  const ventPhase = IS_PARK && level && level.ventState ? level.ventState().phase : 'idle';
  const inDuct = !framing && ventPhase === 'tunnel';
  const fast = inDuct ? 0 : clamp(airSpeed / CONFIG.camera.fastSpeed, 0, 2);
  // PAIN style: the camera rides behind the sling and pans with it. Aim left and the
  // whole view swings left, aim right and it follows, so the shot always reads as
  // "straight ahead" from where the player is standing.
  const aimX = aim.pitch - defaultPitch();
  // the daily is one straight lane at one wheel, so its aim view looks down the
  // lane instead of over the shoulder: the prize is the subject here, not the rig
  const aimBias = IS_DAILY ? 0.2 : CONFIG.camera.aimYawBias;
  const aimStep = IS_DAILY ? 2.5 : CONFIG.camera.aimSide;
  // Once the Ouch meter is empty the camera is the player's. Hold the heading
  // it already has until the player drags, instead of snapping back to zero.
  if (!framing && orbit.id === null && canOrbit()) orbit.yaw = cam.yaw;
  const targetYaw = framing
    ? aimBias + aim.yaw * CONFIG.camera.yawFollowAim
    : orbiting
      ? orbit.yaw
      : flightYaw();
  if (launchBlend > 0) launchBlend = Math.max(0, launchBlend - dt);
  // right after release the camera snaps hardest, then eases into the normal chase:
  // a smooth hand-off from the aiming view to the follow camera, never a cut
  const blendF = CONFIG.camera.launchLerpTime > 0 ? clamp(launchBlend / CONFIG.camera.launchLerpTime, 0, 1) : 0;
  const catchRate = CONFIG.camera.launchCatchup * blendF * blendF;
  const followRate =
    (launchBlend > 0 ? CONFIG.camera.launchLerp + catchRate : CONFIG.camera.followLerp) +
    CONFIG.camera.fastLerp * fast;
  cam.yaw = dampAngle(cam.yaw, targetYaw, dt, framing ? 5 : orbiting ? 9 : followRate);

  const fx = Math.cos(cam.yaw);
  const fz = Math.sin(cam.yaw);
  const p = framing ? CONFIG.launch.origin : ragdoll.pelvisPos();
  const pinLane = pinLaneAt();
  // A narrow screen would crop a machine this wide, so the aim view keeps its
  // distance; only the chase camera leans in on a phone.
  const narrow = clamp((1.25 - size.w / size.h) / 0.75, 0, 1);
  const zoom = framing ? 1 : 1 - 0.2 * narrow;
  // a stopped body pulls the camera back for the aftermath
  const stillness = framing ? 0 : clamp(1 - airSpeed / 2.5, 0, 1);
  // the aim camera drifts back as the sling loads, so the pull reads on screen
  const charge = framing ? clamp(slingPull, 0, 1) : 0;
  // a tall phone crops a wheel this wide, so the daily's aim lens pulls back with
  // the aspect ratio and the whole face stays in frame
  const baseDist = framing
    ? (IS_DAILY ? 6.2 + narrow * 1.7 : CONFIG.camera.aimDistance) + charge * CONFIG.camera.aimPullBack * 0.3
    : CONFIG.camera.chaseDistance;
  const baseHeight = framing
    ? (IS_DAILY ? 3.2 + narrow * 0.55 : CONFIG.camera.aimHeight)
    : CONFIG.camera.chaseHeight;
  // after a daily landing the camera leans in on the body: the wheel's face is
  // the subject now, and the quiet rest distance holds a portrait of the result
  const focusWant = IS_DAILY && !framing && game.state === 'over' ? 0.78 : 1;
  cam.focus = cam.focus === undefined ? 1 : cam.focus + (focusWant - cam.focus) * Math.min(1, dt * 2.4);
  // on the way to the wheel the shot is watched a little wider than the street
  // chase: the flyer and the prize it is aiming at have to share the frame, or
  // steering is a guess
  const dailyWide = IS_DAILY && !framing ? 1.22 : 1;
  const dist = inDuct
    ? 3.3
    : (baseDist + (CONFIG.camera.restDistance - baseDist) * stillness + CONFIG.camera.fastDist * fast) * zoom * cam.focus * dailyWide;
  const height = inDuct
    ? 0.1
    : (baseHeight + (CONFIG.camera.restHeight - baseHeight) * stillness + CONFIG.camera.fastHeight * fast) * zoom * cam.focus;
  // aiming high lifts the camera with the sling; aiming low drops it to street level
  const lift = orbiting ? orbit.pitch * 3.4 : framing ? aimX * CONFIG.camera.pitchLift : 0;

  // during aim the camera also steps sideways off the axis: looking straight up
  // the machine buries the flyer behind the plank, and 3/4 shows the structure
  const side = framing ? aimStep : 0;
  // Solve framing from the actual rig bounds instead of a fixed origin point.
  const framingSolve = framing
    ? solveAimFraming({
        yaw: cam.yaw,
        side: aimStep,
        charge,
        aimX,
        narrow,
        fov: camera.fov || baseFov,
        aspect: size.h > 0 ? size.w / size.h : camera.aspect,
      })
    : null;
  // Phase 15: a short camera assist for the two special theme-park launches.
  // The manor keeps a tighter chase on the flyer while the chimney throws it;
  // the volcano holds a wide side view that contains both the crater and the
  // rising flyer. It moves only the camera, never the flyer.
  const assist = specialCam.until > simTime ? specialCam : null;
  // Phase 09: frame the flyer and the runaway trolley's consequence together,
  // easing out. A manual orbit drag cancels it and takes the camera straight
  // back under the player's control.
  if (urbanCart && !framing && !assist && game.state === 'live' && orbit.id !== null) {
    urbanCart.cancelFrame(simTime);
  }
  const cartAssist = urbanCart && !framing && !assist && game.state === 'live'
    ? urbanCart.frame(simTime)
    : null;
  // Phase 10: while the flyer floats in the Kraken landing pool the camera
  // settles above the water with the head and the next option (ring, ball,
  // bell or the shallow steps) in view. A manual orbit still controls the look.
  const poolHint = krakenExit && !framing && !assist && game.state === 'live'
    ? krakenExit.cameraHint(p)
    : null;
  let assistLook = null;
  if (framingSolve) {
    camWant.copy(framingSolve.pos);
  } else {
    camWant.set(
      p.x - fx * dist - fz * side,
      Math.max(CONFIG.camera.minHeight, p.y + height + lift),
      p.z - fz * dist + fx * side
    );
  }
  if (assist && !framing && game.state === 'live') {
    if (assist.kind === 'volcano') {
      const midX = (p.x + assist.x) * 0.5;
      const midZ = (p.z + assist.z) * 0.5;
      const midY = (p.y + assist.top - 2) * 0.5;
      camWant.set(
        assist.x + assist.dirX * 23,
        Math.max(assist.top + 4, midY + 5),
        assist.z + assist.dirZ * 23
      );
      assistLook = { x: midX, y: midY, z: midZ };
    } else {
      const d = Math.min(dist, 14);
      const h = Math.min(height, 4.8);
      camWant.set(
        p.x - fx * d - fz * side,
        Math.max(CONFIG.camera.minHeight, p.y + h),
        p.z - fz * d + fx * side
      );
      assistLook = { x: p.x + fx * 3.5, y: p.y + 0.5, z: p.z + fz * 3.5 };
    }
  }
  if (cartAssist && cartAssist.env > 0) {
    // pull back just enough to hold the flyer and the trolley (or the thing it
    // just set off) in one frame, then let the ease-out hand the shot back
    const e = cartAssist.env;
    const span = Math.hypot(cartAssist.x - p.x, cartAssist.z - p.z);
    const midX = (p.x + cartAssist.x) * 0.5;
    const midZ = (p.z + cartAssist.z) * 0.5;
    const fitDist = clamp(dist * 0.75 + span * 0.85 + 2.0, dist, 17);
    const fitHeight = clamp(height * 0.8 + span * 0.4 + 0.8, height, 8.5);
    const wantX = midX - fx * fitDist - fz * side;
    const wantY = Math.max(CONFIG.camera.minHeight, Math.max(p.y, cartAssist.y) + fitHeight + lift);
    const wantZ = midZ - fz * fitDist + fx * side;
    camWant.x += (wantX - camWant.x) * e;
    camWant.y += (wantY - camWant.y) * e;
    camWant.z += (wantZ - camWant.z) * e;
  }
  if (poolHint) {
    // keep the lens over the water of the landing pool: no palms or deck
    // clutter to look through, and high enough to see over the flume's last
    // sweep whenever it hangs between the camera and the swimmer. From here
    // the head and the next option (ring, ball, bell or steps) share the frame.
    camWant.x = clamp(camWant.x, 48.0, 56.4);
    camWant.z = clamp(camWant.z, 27.5, 36.5);
    const underFlume = camWant.x > 51.6 && camWant.z > 30.0 && camWant.z < 35.2;
    const rise = underFlume ? 5.0 : 2.9;
    const camFloor = Math.max(poolHint.minY + rise, p.y + rise);
    if (camWant.y < camFloor) camWant.y = camFloor;
  }
  const assistRate = (assist ? (assist.kind === 'volcano' ? 6.5 : 10) : 0) + (cartAssist ? cartAssist.env * 2.2 : 0) + (poolHint ? 1.2 : 0);
  const k = 1 - Math.exp(
    -(inDuct
      ? 16
      : (framing ? CONFIG.camera.snapLerp : launchBlend > 0 ? CONFIG.camera.launchLerp + catchRate : 3.2) +
        CONFIG.camera.fastLerp * fast + assistRate) *
      dt
  );
  cam.pos.lerp(camWant, k);
  camera.position.copy(cam.pos);

  if (shake > 0) {
    shake = Math.max(0, shake - dt * 2.4);
    const amp = shake * 0.32;
    camera.position.x += (Math.random() - 0.5) * amp;
    camera.position.y += (Math.random() - 0.5) * amp;
    camera.position.z += (Math.random() - 0.5) * amp;
  }

  // the impact shove: a quick knock away from the hit that settles in a beat
  if (punchTime > 0) {
    punchTime = Math.max(0, punchTime - dt);
    const f = punchTime / CONFIG.impact.punchTime;
    const amp = punchAmp * f * f;
    camera.position.x += punchDir.x * amp;
    camera.position.z += punchDir.z * amp;
    camera.position.y -= amp * 0.3;
  }

  const ahead = inDuct
    ? 13
    : (framing ? CONFIG.camera.aimLookAhead * (1 - 0.16 * charge) : CONFIG.camera.chaseLookAhead) +
      CONFIG.camera.fastAhead * fast;
  const look = new THREE.Vector3(
    framingSolve ? framingSolve.look.x : p.x + fx * ahead,
    framingSolve
      ? framingSolve.look.y
      : p.y +
        (framing
          ? -0.05 - CONFIG.camera.aimLookDrop + aimX * CONFIG.camera.pitchAim
          : 0.35 + 0.25 * stillness),
    framingSolve ? framingSolve.look.z : p.z + fz * ahead
  );
  if (assistLook) {
    look.set(assistLook.x, assistLook.y, assistLook.z);
  }
  if (cartAssist && cartAssist.env > 0) {
    const e = cartAssist.env;
    const midX = (p.x + cartAssist.x) * 0.5;
    const midZ = (p.z + cartAssist.z) * 0.5;
    const midY = Math.max(0.85, (p.y + cartAssist.y) * 0.5 + 0.35);
    look.set(
      look.x + (midX - look.x) * e,
      look.y + (midY - look.y) * e,
      look.z + (midZ - look.z) * e
    );
  }
  if (poolHint && poolHint.focus) {
    // lean the look point toward the nearest next option, so the head and that
    // option share the frame while the swimmer is in the landing pool
    const b = 0.22;
    const f = poolHint.focus;
    look.x += (f.x - look.x) * b;
    look.y += (f.y - look.y) * b;
    look.z += (f.z - look.z) * b;
  }
  cam.look.lerp(
    look,
    1 - Math.exp(-((framing ? CONFIG.camera.snapLerp : 4.5 + catchRate) + CONFIG.camera.fastLerp * fast + (assist ? 8 : 0) + (cartAssist ? cartAssist.env * 3 : 0) + (poolHint ? 1.6 : 0)) * dt)
  );
  // a hoop course is the target from the first frame: aim the lens at the next
  // ring, so the numbered gates are on screen before the throw, not overhead
  const airRing = nextAirRing();
  if (airRing && framing) {
    cam.look.lerp(
      look.set(airRing.mesh.position.x, airRing.mesh.position.y, airRing.mesh.position.z),
      1 - Math.exp(-7 * dt)
    );
  }
  // Bowling challenge: the camera sits behind the sling and looks down the
  // lane, both before the throw and while the body rolls, so the sling, the
  // lane, the human pins and their markers share one frame the whole time.
  if (pinLane) {
    // The lane is a corridor from the sling to the rack. The camera sits behind
    // it on the lane's own line, close enough to read the body and the pins;
    // during flight it travels down the lane behind the body, so the rack stays
    // ahead in frame and grows until the impact fills the view.
    const o = CONFIG.launch.origin;
    const ddx = pinLane.x - o.x;
    const ddz = pinLane.z - o.z;
    const laneLen = Math.hypot(ddx, ddz) || 1;
    const ux = ddx / laneLen;
    const uz = ddz / laneLen;
    const rx = -uz;
    const rz = ux;
    if (framing) {
      const back = 9.6 + narrow * 2.2 + charge * 1.1;
      const up = 3.3 + narrow * 1.3;
      const side = 1.5 + narrow * 0.45;
      cam.pos.lerp(
        camWant.set(o.x - ux * back + rx * side, o.y + up, o.z - uz * back + rz * side),
        1 - Math.exp(-6 * dt)
      );
      cam.look.lerp(
        look.set(o.x + ux * laneLen * 0.7, 1.45, o.z + uz * laneLen * 0.7),
        1 - Math.exp(-7 * dt)
      );
    } else {
      // the follow camera hangs back far enough that a portrait phone still
      // holds the whole rack, and looks between the body and the pins
      const back = 9.0 + narrow * 4.5;
      const up = 3.2 + narrow * 1.4;
      const side = 1.4 + narrow * 0.5;
      cam.pos.lerp(
        camWant.set(p.x - ux * back + rx * side, Math.max(2.8, p.y + up), p.z - uz * back + rz * side),
        1 - Math.exp(-4.5 * dt)
      );
      cam.look.lerp(
        look.set(p.x * 0.35 + pinLane.x * 0.65, 1.35, p.z * 0.35 + pinLane.z * 0.65),
        1 - Math.exp(-5.5 * dt)
      );
    }
    camera.position.copy(cam.pos);
  }
  // Phase 09: no camera clipping through buildings, terrain or solid props.
  // Aim, launch hold, the vent duct, the theme-park assists, the trolley
  // frame, the Kraken pool and the bowling lane are designed shots and keep
  // their exact framing; everything else is pulled in front of the first solid.
  if (!framing && !inDuct && !assist && !cartAssist && !poolHint && !pinLane) {
    camClipOrigin.set(p.x, p.y + 0.75, p.z);
    clipCamera(camClipOrigin, camera.position, camera.position);
    cam.pos.copy(camera.position);
  }
  camera.lookAt(cam.look);

  // a fold eases the lens in: the aspect has already snapped, so this only
  // changes how much of the street the new frame holds, and it settles in a
  // quarter of a second instead of cutting
  if (Math.abs(baseFov - fovTarget) > 0.02) {
    baseFov += (fovTarget - baseFov) * (1 - Math.exp(-dt * 9));
    if (Math.abs(baseFov - fovTarget) < 0.02) baseFov = fovTarget;
  }

  // release punch, plus a gentle widening with speed: the edge of the frame
  // breathes instead of the whole view distorting
  if (fovKick > 0) fovKick = Math.max(0, fovKick - dt / CONFIG.camera.launchKickTime);
  let fovWant = baseFov + CONFIG.camera.launchKickFov * fovKick * fovKick + CONFIG.camera.fastFov * fast;
  // the lane camera holds the lane in a slightly tighter lens than the park,
  // but stays wide enough on a portrait phone to show the sling and the pins
  if (pinLane) fovWant = Math.min(fovWant, 60);
  if (Math.abs(camera.fov - fovWant) > 0.02) {
    camera.fov = fovWant;
    camera.updateProjectionMatrix();
  }

}

/** Motion feedback for the fast bits: grit trails off the road under a slide, and
 *  faint wind streaks sit at the edge of the frame at speed. Both scale with the
 *  body's real velocity, so the quiet moments stay quiet. */
function updateMotionFx(dt) {
  const live = game.state === 'live' && !paused;
  const v = live ? ragdoll.pelvisLinvel() : { x: 0, y: 0, z: 0 };
  const speed = Math.hypot(v.x, v.y, v.z);
  const fast = clamp(
    (speed - CONFIG.fx.streakSpeed) / (CONFIG.fx.streakFull - CONFIG.fx.streakSpeed),
    0,
    1
  );
  hud.setSpeed(fast);
  if (!live || !effects || speed < CONFIG.fx.trailSpeed) return;
  const p = ragdoll.pelvisPos();
  if (p.y > CONFIG.fx.trailHeight || p.y < -0.5) return;
  if (simTime - lastTrail < CONFIG.fx.trailInterval) return;
  lastTrail = simTime;
  const onRoad = Math.abs(p.z) < 4.3;
  effects.trail(
    { x: p.x - v.x * 0.02, y: Math.max(0.07, p.y - 0.55), z: p.z - v.z * 0.02 },
    { color: onRoad ? 0x9b978d : 0xa9a294, size: 0.18 + Math.min(0.26, speed * 0.008) }
  );
}

/** The next unhit hoop in a flight course, else null. */
function nextAirRing() {
  if (!challenge || !challenge.def || challenge.def.mode !== 'air') return null;
  return (challenge.markers || []).find((m) => m.kind === 'ring' && !m.hit) || null;
}

/** The lane centre when a bowling challenge is running, else null. */
function pinLaneAt() {
  const def = (challenge && challenge.def) || CHALLENGE;
  return def && def.mode === 'pin'
    && def.layout && def.layout.type === 'pins' ? def.layout.at : null;
}

/** The bowling aim/fight tuning, or null outside a bowling challenge. */
function pinTuning() {
  return pinLaneAt() ? CONFIG.launch.pinAim : null;
}

/** The pitch the sling rests at: flat for a bowling lane, the street arc elsewhere. */
function defaultPitch() {
  const tuning = pinTuning();
  return tuning ? tuning.pitchBase : CONFIG.launch.pitchBase;
}

/** How much shorter a bowling throw is than the level's free-play band. */
function pinSpeedFactor() {
  const tuning = pinTuning();
  if (!tuning) return 1;
  const table = tuning.speedFactor || {};
  return table[LEVEL_ID] ?? table.default ?? 1;
}

/** The sling strength for the current shot (the lane has its own band). */
function shotScale() {
  return LAUNCH_SCALE * pinSpeedFactor();
}

/** The world heading from the sling to the pin deck; 0 outside bowling. */
function laneYaw() {
  const lane = pinLaneAt();
  if (!lane) return 0;
  const o = CONFIG.launch.origin;
  return Math.atan2(lane.z - o.z, lane.x - o.x);
}

function snapCamera() {
  const o = CONFIG.launch.origin;
  const lane = pinLaneAt();
  if (lane) {
    const narrow = clamp((1.25 - size.w / size.h) / 0.75, 0, 1);
    const ddx = lane.x - o.x;
    const ddz = lane.z - o.z;
    const laneLen = Math.hypot(ddx, ddz) || 1;
    const ux = ddx / laneLen;
    const uz = ddz / laneLen;
    const rx = -uz;
    const rz = ux;
    const back = 9.6 + narrow * 2.2;
    const up = 3.3 + narrow * 1.3;
    const side = 1.5 + narrow * 0.45;
    camera.position.set(o.x - ux * back + rx * side, o.y + up, o.z - uz * back + rz * side);
    cam.pos.copy(camera.position);
    cam.look.set(o.x + ux * laneLen * 0.7, 1.45, o.z + uz * laneLen * 0.7);
    camera.lookAt(cam.look);
    return;
  }
  const airRing = nextAirRing();
  if (airRing) {
    cam.look.set(airRing.mesh.position.x, airRing.mesh.position.y, airRing.mesh.position.z);
    camera.lookAt(cam.look);
    return;
  }
  const zoom = 1;
  const aimBias = IS_DAILY ? 0.2 : CONFIG.camera.aimYawBias;
  const aimStep = IS_DAILY ? 2.5 : CONFIG.camera.aimSide;
  cam.yaw = aimBias + aim.yaw * CONFIG.camera.yawFollowAim;
  const narrow = clamp((1.25 - size.w / size.h) / 0.75, 0, 1);
  const solved = size.h > 0
    ? solveAimFraming({
        yaw: cam.yaw,
        side: aimStep,
        charge: clamp(slingPull, 0, 1),
        aimX: aim.pitch - defaultPitch(),
        narrow,
        fov: baseFov || camera.fov,
        aspect: size.w / size.h,
      })
    : null;
  if (solved) {
    camera.position.copy(solved.pos);
    cam.pos.copy(camera.position);
    cam.look.copy(solved.look);
    camera.lookAt(cam.look);
    return;
  }
  const fx = Math.cos(cam.yaw);
  const fz = Math.sin(cam.yaw);
  const dist = CONFIG.camera.aimDistance * zoom;
  const height = CONFIG.camera.aimHeight * zoom;
  const side = CONFIG.camera.aimSide;
  camera.position.set(o.x - fx * dist - fz * side, o.y + height, o.z - fz * dist + fx * side);
  cam.pos.copy(camera.position);
  // fallback when the rig bounds are unavailable: the same look point the
  // aiming camera uses at rest, so the first frame and aim frame stay continuous
  cam.look.set(
    o.x + fx * CONFIG.camera.aimLookAhead,
    o.y - 0.05 - CONFIG.camera.aimLookDrop,
    o.z + fz * CONFIG.camera.aimLookAhead
  );
  camera.lookAt(cam.look);
}

function dampAngle(current, target, dt, rate) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-rate * dt));
}

/* ---------------------------------------------------------------- splash + hud */

function updateSplash(dt) {
  if (splashTime <= 0) return;
  splashTime -= dt;
  const t = 1 - Math.max(0, splashTime) / 0.9;
  splashRing.scale.setScalar(splashSize * (1 + t * 7));
  splashRing.material.opacity = Math.max(0, 0.9 * (1 - t));
  if (splashTime <= 0) splashRing.visible = false;
}

function splash(p, surface = level.water ? level.water.yTop : 0, label = 'SPLASH!', size = 1) {
  recordEvent('splash', { x: p.x, y: surface, z: p.z, label, size });
  audio.splash(1);
  splashRing.position.set(p.x, surface + 0.04, p.z);
  // the water itself thrown up: droplets that arc out and fall back
  if (effects) {
    effects.grit(splashRing.position, {
      count: Math.round(6 + size * 9),
      color: 0xe8f8ff,
      speed: 2.0 + size * 1.5,
      up: 2.4 + size * 2.0,
      size: 0.09 + size * 0.05,
      life: 0.52,
    });
  }
  splashSize = size;
  splashRing.scale.setScalar(size);
  splashRing.material.opacity = 0.9;
  splashRing.visible = true;
  splashTime = 0.9;
  const screen = toScreen(splashRing.position.x, surface + 0.6, splashRing.position.z);
  hud.floater(label, screen.x, screen.y, 'combo');
}

/** How far under a pool's surface the body is right now, as a 0..1 wash. */
function updateUnderwater() {
  if (!underwaterTint || !level || !ragdoll) return;
  let depth = 0;
  if (game.state === 'live' || game.state === 'ending') {
    const p = ragdoll.pelvisPos();
    const pool = parkPoolAt(p.x, p.z);
    if (pool && p.y < pool.surface - 0.12) depth = Math.min(1, (pool.surface - p.y) / 0.9);
  }
  const target = depth > 0 ? 0.32 + depth * 0.5 : 0;
  if (Math.abs(target - underwaterOn) < 0.01) return;
  underwaterOn = target;
  underwaterTint.style.opacity = target.toFixed(2);
  audio.setUnderwater(target > 0.2);
}

/** Wind during a fast flight, driven by how quickly the body is moving. */
function updateFlightAudio() {
  if (game.state !== 'live') {
    audio.setFlight(0);
    return;
  }
  const speed = ragdoll.coreSpeeds().linear;
  const k = clamp((speed - 6) / (CONFIG.launch.fastStepSpeed || 30), 0, 1);
  const p = ragdoll.pelvisPos();
  // The bed follows the body across the screen rather than the camera: it is the
  // body that is moving, so the wind sits where the body is.
  const m = camera.matrixWorld.elements;
  const dx = p.x - camera.position.x;
  const dz = p.z - camera.position.z;
  const pan = clamp((dx * m[0] + dz * m[2]) / 14, -0.75, 0.75);
  audio.setFlight(k * (p.y > 1.2 ? 1 : 0.6), pan);
}

/** The body's own motion on the ground: a tumble rolls, a flat slide skids. The
 *  collision events only see individual knocks, so the continuous state is read
 *  here instead of waiting for a sound that never comes. */
function updateBodyMotionAudio(now) {
  if (game.state !== 'live' || !ragdoll) return;
  if (now < nextBodyAudio) return;
  nextBodyAudio = now + 0.12;
  const p = ragdoll.pelvisPos();
  if (p.y > 2.4) return;
  const speeds = ragdoll.coreSpeeds();
  if (speeds.linear < 4.5) return;
  if (speeds.angular > 3.2) audio.bodyRoll(speeds.linear);
  else if (speeds.linear > 7) audio.bodySlide(speeds.linear);
}

/** A cheap scan for the two prop sounds the collision events cannot see: a crate
 *  dropped from a height landing, and a barrel or bin rolling down the road. */
function updateObjectAudio(now) {
  if (!level || !app.playing) return;
  if (game.state !== 'live' && game.state !== 'ending') return;
  if (now < nextObjectAudio) return;
  nextObjectAudio = now + 0.18;
  for (const prop of level.props) {
    if (!prop.body || prop.kinematic || prop.broken || prop.felled || prop.wrecked || prop.npc) continue;
    if (prop.body.isSleeping()) {
      prop.prevVy = 0;
      continue;
    }
    const t = prop.body.translation();
    const v = prop.body.linvel();
    // it was falling hard last scan and has just been caught by the road
    const prevVy = prop.prevVy;
    prop.prevVy = v.y;
    if (prevVy !== undefined && prevVy < -2.2 && v.y > -0.8 && t.y < 3.4) {
      if (now - (prop.lastLandSound || -99) > 0.55) {
        prop.lastLandSound = now;
        audio.drop(prop.type, 0.5 + Math.min(1.2, Math.abs(prevVy) / 8));
      }
    }
    const speed = Math.hypot(v.x, v.z);
    if (speed > 1.4 && t.y < 1.6 && (prop.type === 'barrel' || prop.type === 'bin' || prop.type === 'bike')) {
      if (now - (prop.lastRollSound || -99) > 0.55) {
        prop.lastRollSound = now;
        audio.roll(prop.type);
      }
    }
  }
}

function updateHud() {
  // the combo stays visible for as long as its window is open
  hud.setCombo(game.state === 'live' || game.state === 'ending' ? scorer.comboState(simTime) : null);
  if (game.grace !== null) {
    hud.setTimerLabel(game.ouch > 0 ? 'turn' : 'ouch');
    hud.setTimer(game.grace, CONFIG.turn.outOfOuchGrace);
  } else {
    hud.setTimer(null);
  }

  if (game.state === 'aim') {
    const pct = Math.round(aim.power * 100);
    const band = pct < 30 ? 'SHORT' : pct < 65 ? 'MEDIUM' : pct <= 100 ? 'LONG' : 'MAX';
    hud.setHint(aim.id !== null ? `PULL — ${pct}% · ${band}` : tip('fling', aimHint()));
    return;
  }
  if (game.state === 'live') {
    const airborne = ragdoll.supportGap(world) > CONFIG.anim.groundGap;
    if (orbit.id !== null) {
      hud.setHint('LOOKING — DRAG TO SWING THE VIEW');
    } else if (airborne) {
      hud.setHint(tip('steer', 'DRAG TO STEER'));
    } else if (canNudge()) {
      // any swipe, started anywhere on the screen, spends an Ouch point
      // the same press does both jobs: a swipe lunges, a still press looks around
      // on a roof the lunge prompt stays put every time the body has come to rest:
      // the roof is a second floor, and the way off it is a swipe, not a fall
      const onRoof = ragdoll.pelvisPos().y > 3.5 && ragdoll.supportGap(world) <= CONFIG.ouch.groundGap;
      hud.setHint(onRoof ? 'ON THE ROOF — SWIPE TO LUNGE' : tip('lunge', 'SWIPE TO LUNGE · HOLD TO LOOK'));
    } else {
      hud.setHint('');
    }
    return;
  }
  hud.setHint('');
}

function toScreen(x, y, z) {
  scratch.set(x, y, z).project(camera);
  return {
    x: (scratch.x * 0.5 + 0.5) * size.w,
    y: (-scratch.y * 0.5 + 0.5) * size.h,
  };
}

/* ---------------------------------------------------------------- housekeeping */

/**
 * Fit the lens to the frame that is on screen now. The aspect is snapped: the
 * drawing buffer is already the new shape, so projecting it through the old one
 * would squash the picture for a beat. The field of view is different — it only
 * decides how much of the street the new frame holds, so the frame loop eases it
 * and an unfolding phone reads as the camera settling rather than as a cut.
 * `immediate` (boot, and anything that is not a live run) skips the ease.
 */
function updateProjection(immediate = false) {
  camera.aspect = size.w / size.h;
  const t = clamp((camera.aspect - 0.55) / (1.5 - 0.55), 0, 1);
  fovTarget = CONFIG.camera.fovPortrait + (CONFIG.camera.fovLandscape - CONFIG.camera.fovPortrait) * t;
  if (immediate || !lensCanEase()) baseFov = fovTarget;
  camera.fov = baseFov + CONFIG.camera.launchKickFov * fovKick * fovKick;
  camera.updateProjectionMatrix();
}

/** Only a run on screen eases its lens: a menu or the pause card takes the new
 *  framing at once, because nothing is moving behind them to settle. */
function lensCanEase() {
  return !paused && (game.state === 'live' || game.state === 'aim');
}

const VIEWPORT_SETTLE_MS = 140;  // how long a fold may keep reporting its box
const VIEWPORT_MIN_GAP_MS = 70;  // shortest gap between two drawing-buffer rebuilds
let viewportFrame = 0;
let viewportSettle = 0;
let viewportAppliedAt = 0;

/**
 * A fold, a rotation or a Split View drag arrives as a burst of viewport
 * changes, and the box is not final until the animation stops. Rebuilding the
 * drawing buffer for every step would hitch the run dozens of times while the
 * phone is opening, so the newest box is applied at most once every
 * VIEWPORT_MIN_GAP_MS, and once more when the burst goes quiet — which is also
 * the path that runs when the tab is not painting and rAF never fires.
 */
function requestViewportUpdate() {
  if (!viewportFrame) viewportFrame = requestAnimationFrame(onViewportFrame);
  clearTimeout(viewportSettle);
  viewportSettle = setTimeout(() => {
    viewportSettle = 0;
    applyViewport();
  }, VIEWPORT_SETTLE_MS);
}

function onViewportFrame() {
  viewportFrame = 0;
  // mid-animation: let the settle timer take the final box instead of
  // reallocating the buffer again this frame
  if (performance.now() - viewportAppliedAt < VIEWPORT_MIN_GAP_MS) return;
  applyViewport();
}

function applyViewport() {
  viewportAppliedAt = performance.now();
  onResize();
}

/**
 * A fold, a window dragged onto a panel of another density, or Safari settling
 * its toolbars can change devicePixelRatio without changing the page's box, and
 * no event announces it. Two reads a second is enough to catch it and cheap
 * enough to be free: when the number moves, the frame is rebuilt once at the
 * density the screen actually has. No more pixels than that, and no fewer.
 */
let seenDpr = 1;
let dprCheckAt = 0;

function checkPixelRatio(now) {
  if (now - dprCheckAt < 500) return;
  dprCheckAt = now;
  const dpr = window.devicePixelRatio || 1;
  if (dpr === seenDpr) return;
  seenDpr = dpr;
  requestViewportUpdate();
}

/**
 * The one place the frame is actually rebuilt. Nothing here touches the run:
 * no new turn, no re-seat of the body, no reset of the physics, so opening or
 * closing the device never interrupts a flight, a slide or a nudge.
 */
function onResize() {
  // a fold caught mid-animation can report a zero box for a frame
  if (!window.innerWidth || !window.innerHeight) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  // the same ratio the preset and governor ask for, so a rotation or a fold
  // never raises PERFORMANCE back over 1:1 or undoes a governor step
  const ratio = plannedPixelRatio();
  // Several listeners can report the same frame, and a density change moves
  // neither number: neither may cost a rebuild twice, but either may cost one.
  const boxChanged = w !== size.w || h !== size.h;
  if (!boxChanged && ratio === appliedRatio) return;
  size.w = w;
  size.h = h;
  // A finger that was pulling, steering or orbiting was measured against the
  // old frame: those coordinates now point somewhere else, and a release across
  // a fold must not fire a shot the player never aimed. The gesture is dropped
  // and the player simply pulls again; the run itself carries on untouched.
  // Only the box moves a touch coordinate, so only the box drops a gesture.
  if (boxChanged) dropInputForFold();
  applyPixelRatio(ratio);
  updateProjection();
  renderer.shadowMap.needsUpdate = true;
  renderDirty = true;
}

function aimHint() {
  return 'PULL BACK ANYWHERE — RELEASE TO FLING';
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}
