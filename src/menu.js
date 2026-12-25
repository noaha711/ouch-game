// Front end: production splash, title, character select, level select,
// character gallery (spinnable 3D model), options and credits.
import * as THREE from 'three';
import { buildNoah, buildFlyer, animateFace } from './noahModel.js';
import { dressCharacter } from './costume.js';
import { disposeCharacterVisual, flattenCharacter } from './mergeCharacter.js';
import { buildSkinnedHero, isSkinnedHeroReady, applySkinnedMenuPose, preloadSkinnedHero, preloadAdjacentSkinnedHeroes, preloadVolumeTwoProp, isVolumeTwoPropReady, attachVolumeTwoProp, retrySkinnedHero, cancelSkinnedHeroLoad, cancelBackgroundSkinnedHeroes, HERO_ART_VERSION } from './skinnedHero.js';
import { isVolumeTwoFlyer, volumeTwoPortraitUrl } from './volumeTwo.js';
import {
  gfxRegisterContext, gfxRegisterScene, gfxMarkLoop, gfxListen, gfxTrace,
  gfxNoteFrame, gfxConfirmFrame, gfxRestoreContext, gfxHasRestore,
} from './gfx.js';
import { flyerSelectionFor, stampFlyerSelection } from './flyerSelection.js';
import { detectAtlasDevice, initCharacterEnvironment } from './characterShading.js';
import { isMobileDevice } from './platform.js';
import { CHARACTERS, RARITY, characterById, roster } from './roster.js';
import { missions } from './missions.js';
import { wallet } from './wallet.js';
import { formatBucks } from './economy.js';
import { career } from './career.js';
import { readBest } from './bests.js';
import { decorateNotes, noteFan, noteMark, noteSvg, noteVars, rewardNote, topNote } from './banknotes.js';
import { SEQUENCES } from './poses.js';
import { createNeonSign } from './neonSign.js';
import { bundleById, bundleTotal, storeBundles } from './store.js';
import { createProdSplash } from './prodSplash.js';
import { REEL_SHOTS, chooseReelVariant } from './titleReel.js';
import { SECOND_SPIN_PRICE, THIRD_SPIN_PRICE, SECTORS, VENUE_READY, dailyLaunch, statusText, formatClock } from './dailyLaunch.js';
import { demoFor, LEGEND_DEMO_DURATION, LEGEND_DEMO_FRAME_MS } from './legendDemos.js';
import { ctrlDemo } from './controlDemo.js';
import { TAP_CONTROL_SELECTOR } from './instantTap.js';
import { BACKDROPS, backdropById, backdrops } from './backdrops.js';
import { LEVEL_PRODUCTS, SHOP_TABS, levelAccess, levelProduct, purchaseState } from './shop.js';
import { shareGalleryShot, shareGalleryFile, fileFromCanvas, saveGalleryFile } from './share.js';
import { hasPerformance, getPerformance, createPerformanceController, performancePoseAt, idlePoseFor } from './flyerPerformance.js';
import { applyPerformancePose } from './flyerPerformanceSolver.js';

import {
  CUPS, CHALLENGES, MEDALS, MEDAL_RANK, FEATURED_BONUS, CUP_BONUS, GAME_ART, MISSIONS, ACHIEVEMENTS,
  challengesInCup, challengeById, createChallengeStore, formatValue, goalText, featuredChallenge, medalRank, rotationSlots,
} from './challenges.js';
import { launchWord } from './challengeRules.js';

// Mobile menu previews: phones and small devices get the same pixel budget
// idea as the game (no MSAA, capped drawing buffer), while desktop keeps its 2x
// previews. The character artwork is unchanged; only the buffer is smaller.
const PREVIEW_MOBILE = (() => {
  try {
    if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const touch = (navigator.maxTouchPoints || 0) > 0;
    const cores = navigator.hardwareConcurrency || 8;
    const small = Math.min(window.innerWidth || 999, window.innerHeight || 999) < 620;
    return coarse || touch || small || cores <= 4;
  } catch (e) {
    return false;
  }
})();
const PREVIEW_PIXELS = 1.45e6;
function previewPixelRatio() {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  let cap = Math.min(dpr, 2);
  if (PREVIEW_MOBILE) {
    const area = Math.max(1, (window.innerWidth || 1) * (window.innerHeight || 1));
    cap = Math.min(cap, 1.25, Math.sqrt(PREVIEW_PIXELS / area));
  }
  return Math.max(1, cap);
}

const MARKUP = `
<div id="ui" class="screens">
  <section class="screen splash" data-screen="splash">
    <div class="splash-inner">
      <div class="prod-top">ALMEIDA</div>
      <div class="prod-rule"></div>
      <div class="prod-bottom">PRODUCTIONS</div>
      <div class="prod-spark"></div>
    </div>
    <canvas class="prod-fx" aria-hidden="true"></canvas>
    <div class="splash-hint">DRAG AND FLING!</div>
  </section>

  <section class="screen title" data-screen="title">
    <div class="title-reel" aria-hidden="true">
      <video class="reel-video" muted playsinline preload="none" poster="/reel/title-poster.jpg" disablepictureinpicture disableremoteplayback tabindex="-1"></video>
      <video class="reel-video" muted playsinline preload="none" poster="/reel/title-poster.jpg" disablepictureinpicture disableremoteplayback tabindex="-1"></video>
      <div class="reel-scrim"></div>
    </div>
    <button class="wallet-chip title-wallet" id="title-wallet" type="button" data-store aria-label="Get more Ouch Bucks">
      <i class="note" aria-hidden="true"></i><b class="wallet-amount">0</b><span class="wallet-label">OUCH BUCKS</span><span class="wallet-plus" aria-hidden="true">+</span>
    </button>
    <div class="title-scrim" aria-hidden="true">
      <span class="title-lines"></span>
      <span class="title-halftone"></span>
      <span class="title-caution"></span>
    </div>
    <div class="title-wrap">
      <div class="title-hero">
        <span class="title-sticker sticker-l" aria-hidden="true">100% RAGDOLL</span>
        <span class="title-sticker sticker-r" aria-hidden="true">NO HELMETS</span>
        <h1 class="title-logo" aria-label="OUCH"><span class="n n1">O</span><span class="n n2">U</span><span class="n n3">C</span><span class="n n4">H</span></h1>
      </div>

      <nav class="title-menu">
        <button class="play-card" type="button" data-go="characters">
          <span class="play-sling" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <path d="M32 39 20.5 14M32 39l11.5-25" stroke="#a96a32" stroke-width="7" stroke-linecap="round"/>
              <path d="M32 39v21" stroke="#7a4a22" stroke-width="9" stroke-linecap="round"/>
              <path d="M20.5 14 32 28 43.5 14" stroke="#ff6a8a" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="32" cy="22.6" r="5.2" fill="#f2f6fa" stroke="#0b0e12" stroke-width="1.4"/>
              <circle cx="30.1" cy="22.1" r="0.9" fill="#0b0e12"/>
              <circle cx="33.9" cy="22.1" r="0.9" fill="#0b0e12"/>
              <path d="M27.4 28h9.2l1.5 8.1H25.9z" fill="#ffb02e" stroke="#0b0e12" stroke-width="1.2"/>
              <path d="M13 8 8 3M51 8l5-5M7 23H1.5M57 23h5.5" stroke="#0b0e12" stroke-width="2.6" stroke-linecap="round" opacity=".5"/>
            </svg>
          </span>
          <span class="play-copy">
            <span class="play-label">PLAY</span>
            <span class="play-sub">PICK YOUR FLYER · SEND IT</span>
          </span>
          <span class="play-go" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
          </span>
          <span class="play-hazard" aria-hidden="true"></span>
        </button>

        <div class="menu-group">
        <!-- Two doors, and the names say which is which. CHALLENGE ARENA is the
             mini-games and missions hub, one tap from the menu. CHALLENGES is
             the board of daily challenges and legendary tiers. -->
        <button class="mode-card mode-challenges" type="button" data-go="challenges" aria-label="Challenge Arena — mini-games and missions">
          <span class="mode-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 3.2l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.3l5.8-.8L12 3.2z"/>
            </svg>
          </span>
          <span class="mode-copy">
            <span class="mode-title">CHALLENGE ARENA</span>
            <span class="mode-sub">MINI-GAMES + MISSIONS</span>
          </span>
          <span class="mode-go" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>
          </span>
        </button>
        <button class="mode-card mode-quests" type="button" data-go="quests" aria-label="Challenges — daily and legendary">
          <span class="mode-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M7 3.6h10V9a5 5 0 0 1-10 0V3.6z"/>
              <path d="M7 5.2H3.9v1.6A3.2 3.2 0 0 0 7 10M17 5.2h3.1v1.6A3.2 3.2 0 0 1 17 10"/>
              <path d="M12 14.1v3.6M8.8 20.6h6.4M10.2 17.7h3.6"/>
            </svg>
          </span>
          <span class="mode-copy">
            <span class="mode-title">CHALLENGES</span>
            <span class="mode-sub">DAILY + LEGENDARY</span>
          </span>
          <span class="mode-go" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>
          </span>
        </button>
        </div>

        <div class="menu-group">
          <p class="menu-head" id="title-launch-head"><span>FREE SPIN</span></p>
        <button class="mode-card mode-launch" type="button" data-go="daily-launch" id="title-launch" data-ready="1"
          aria-label="Ouch Daily Launch — one free spin at the prize wheel every 24 hours">
          <span class="launch-sweep" aria-hidden="true"></span>
          <span class="mode-ico launch-wheel" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <g class="launch-wheel-spokes">
                <circle cx="12" cy="12" r="8.1" stroke="currentColor" stroke-width="1.5" />
                <path d="M12 3.9v16.2M4.7 7.9l14.6 8.2M4.7 16.1l14.6-8.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" opacity=".7" />
              </g>
              <circle cx="12" cy="12" r="2" fill="currentColor" />
              <path d="M12 .8l2.6 3.6h-5.2L12 .8z" fill="currentColor" />
            </svg>
          </span>
          <span class="launch-copy">
            <span class="launch-title" aria-label="DAILY LAUNCH">
              <span class="launch-word">DAILY</span>
              <span class="launch-lock" aria-hidden="true">
                <i class="launch-chain left"></i>
                <span class="launch-padlock">
                  <svg viewBox="0 0 52 68" fill="none" aria-hidden="true">
                    <defs>
                      <linearGradient id="ouch-shackle" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0" stop-color="#8593a0" />
                        <stop offset="0.26" stop-color="#f6fafc" />
                        <stop offset="0.5" stop-color="#c3d0da" />
                        <stop offset="0.76" stop-color="#8f9daa" />
                        <stop offset="1" stop-color="#d3dce4" />
                      </linearGradient>
                      <linearGradient id="ouch-lock-body" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stop-color="#ffe688" />
                        <stop offset="0.4" stop-color="#ffc62f" />
                        <stop offset="0.72" stop-color="#f0a208" />
                        <stop offset="1" stop-color="#c27a03" />
                      </linearGradient>
                    </defs>
                    <!-- the shackle: a big silver alloy hoop, wide enough for the chain -->
                    <path d="M13.5 33V21.5a12.5 12.5 0 0 1 25 0V33" stroke="url(#ouch-shackle)" stroke-width="8.4" stroke-linecap="round" />
                    <path d="M15.6 26.4V21.6" stroke="#5b6771" stroke-width="3.4" stroke-linecap="round" opacity=".45" />
                    <path d="M36.4 26.4V21.6" stroke="#5b6771" stroke-width="3.4" stroke-linecap="round" opacity=".45" />
                    <!-- the body: a yellow plate with a dark rim and a bright lip -->
                    <rect x="2.6" y="30.6" width="46.8" height="34.4" rx="9" fill="url(#ouch-lock-body)" />
                    <rect x="2.6" y="30.6" width="46.8" height="34.4" rx="9" stroke="#8a5a02" stroke-width="1.6" />
                    <path d="M6.6 34.8h38.8" stroke="#fff7d2" stroke-width="2" stroke-linecap="round" opacity=".7" />
                    <circle cx="26" cy="44.2" r="3.9" fill="#2a1c02" />
                    <path d="M26 45.6v6" stroke="#2a1c02" stroke-width="4.4" stroke-linecap="round" />
                    <!-- two silver collars: the hoop is bolted into the yellow plate -->
                    <rect x="10.2" y="29" width="6.8" height="5.4" rx="1.8" fill="#c3d0da" stroke="#7d8a96" stroke-width=".9" />
                    <rect x="35" y="29" width="6.8" height="5.4" rx="1.8" fill="#c3d0da" stroke="#7d8a96" stroke-width=".9" />
                  </svg>
                </span>
                <i class="launch-chain right"></i>
              </span>
              <span class="launch-word">LAUNCH</span>
            </span>
            <span class="launch-status" id="title-launch-status">READY TO SPIN</span>
          </span>
          <span class="mode-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span>
        </button>
        </div>

        <div class="menu-group">
          <p class="menu-head"><span>YOUR FLYERS</span></p>
        <button class="mode-card mode-gallery" type="button" data-go="gallery">
          <span class="mode-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" fill="currentColor"/><path d="M4.4 20.2c.5-4.1 3.6-6.4 7.6-6.4s7.1 2.3 7.6 6.4H4.4z" fill="currentColor"/></svg></span>
          <span class="mode-copy">
            <span class="mode-title">CHARACTER GALLERY</span>
            <span class="mode-sub">UNLOCK, INSPECT AND EQUIP</span>
          </span>
          <span class="mode-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span>
        </button>

        <!-- The shop: one door on the menu, three shelves behind it. -->
        <button class="mode-card mode-store" type="button" data-go="store">
          <span class="mode-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5.4 8.2h13.2l1.1 11.3H4.3L5.4 8.2z"/><path d="M8.7 8.2V6.6a3.3 3.3 0 0 1 6.6 0v1.6"/><path d="M9.4 12.4h5.2"/></svg></span>
          <span class="mode-copy">
            <span class="mode-title">OUCH STORE</span>
            <span class="mode-sub">FLYERS · ROOMS · LEVELS</span>
          </span>
          <span class="mode-go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span>
        </button>
        </div>

        <!-- OUCH Radio: one wide bar on the same column as PLAY and the modes,
             with previous and next at the ends and the centre opening a short
             playlist drop-down. Menu only: it never follows a launch. -->
        <div class="music-dock" id="music-dock">
          <div class="music-row" id="music-row" role="group" aria-label="OUCH Radio controls">
            <button class="music-skip music-skip-prev" type="button" id="music-skip-prev" aria-label="Previous song" title="Previous song">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h2.2v14H7z" fill="currentColor"/><path d="M19 5.6v12.8L9.6 12z" fill="currentColor"/></svg>
            </button>
            <!-- The deck: a small equaliser, OUCH RADIO, the song and a chevron.
                 The bars only move while a song is playing and audible. -->
            <button class="music-pill" type="button" id="music-pill" aria-expanded="false" aria-controls="music-panel" aria-label="OUCH Radio — Profiteers (Instrumental). Open playlist">
              <span class="music-jack" aria-hidden="true">
                <span class="music-jack-bars">
                  <i style="--h: .42; --d: 0"></i>
                  <i style="--h: .78; --d: 1"></i>
                  <i style="--h: 1; --d: 2"></i>
                  <i style="--h: .62; --d: 3"></i>
                  <i style="--h: .34; --d: 4"></i>
                </span>
              </span>
              <span class="music-pill-copy">
                <span class="music-pill-kicker">OUCH RADIO</span>
                <span class="music-pill-title" id="music-pill-title" title="Profiteers (Instrumental) — Lemon Knife">Profiteers (Instrumental)</span>
              </span>
              <span class="music-pill-go" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>
              </span>
            </button>
            <button class="music-skip music-skip-next" type="button" id="music-skip-next" aria-label="Next song" title="Next song">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.8 5h2.2v14h-2.2z" fill="currentColor"/><path d="M5 5.6v12.8L14.4 12z" fill="currentColor"/></svg>
            </button>
          </div>

          <div class="music-panel-backdrop hidden" id="music-panel-backdrop" aria-hidden="true"></div>
          <div class="music-panel hidden" id="music-panel" role="dialog" aria-modal="false" aria-labelledby="music-panel-title" aria-hidden="true">
            <div class="music-panel-head">
              <span class="music-panel-title" id="music-panel-title">OUCH RADIO</span>
              <button class="music-close" type="button" id="music-close" aria-label="Close playlist">
                <span>CLOSE</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </div>
            <div class="music-now">
              <span class="music-now-kicker">NOW PLAYING</span>
              <b class="music-now-title" id="music-now-title">—</b>
              <span class="music-now-artist" id="music-now-artist">—</span>
            </div>
            <div class="music-list" id="music-list" role="group" aria-label="Songs in the playlist"></div>
            <div class="music-controls">
              <button class="music-btn music-mute-btn" type="button" id="music-mute" aria-pressed="false" aria-label="Mute music">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 9.4h3.3L12 5.4v13.2L7.3 14.6H4z" fill="currentColor" stroke="none"/>
                  <path class="wave" d="M15.3 8.7a4.5 4.5 0 0 1 0 6.6M17.9 6.2a8 8 0 0 1 0 11.6"/>
                  <path class="slash" d="M15.4 9.1l5.2 5.8M20.6 9.1l-5.2 5.8"/>
                </svg>
                <span class="music-btn-label" id="music-mute-label">MUTE MUSIC</span>
              </button>
            </div>
          </div>
        </div>
        <div class="title-mini">
          <button class="tutil" type="button" data-go="hints">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.2"/><path d="M9.3 9.4a2.8 2.8 0 1 1 4.5 2.3c-.9.6-1.8 1.2-1.8 2.4"/><circle cx="12" cy="17.2" r="1.15" fill="currentColor" stroke="none"/></svg>
            <span>HOW TO PLAY</span>
          </button>
          <button class="tutil" type="button" data-go="options">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3M5.4 5.4l2.1 2.1M16.5 16.5l2.1 2.1M18.6 5.4l-2.1 2.1M7.5 16.5l-2.1 2.1"/></svg>
            <span>OPTIONS</span>
          </button>
          <button class="tutil" type="button" data-go="stats">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 19.5V11M12 19.5V5M19 19.5v-6"/></svg>
            <span>STATS</span>
          </button>
          <button class="tutil" type="button" id="credits-open" aria-haspopup="dialog" aria-controls="credits-roll">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.7l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9L12 2.7z" fill="currentColor"/></svg>
            <span>CREDITS</span>
          </button>
        </div>

      </nav>
    </div>
  </section>

  <section class="screen characters" data-screen="characters">
    <!-- One flyer at a time, big on the neon stage: the arrows walk the roster,
         a tap performs, and a horizontal drag turns the same flyer. Everything
         you can decide about the flyer lives in the sheet underneath. -->
    <div class="cs-stage" id="roster-stage">
      <canvas id="roster-canvas"></canvas>
      <div class="preview-fallback hidden" id="roster-fallback" role="status" aria-live="polite">
        <div class="preview-fallback-art"><img id="roster-fallback-img" alt="" hidden></div>
        <p class="preview-fallback-kicker">3D PREVIEW STOPPED</p>
        <p class="preview-fallback-text" id="roster-fallback-text">Your flyer choice is safe.</p>
        <button class="preview-fallback-retry" id="roster-fallback-retry" type="button">RETRY PREVIEW</button>
      </div>
      <button class="flyer-load-pill hidden" id="roster-load-pill" type="button" aria-live="polite">LOADING DETAIL…</button>
      <div class="roster-vignette" aria-hidden="true"></div>

      <button class="cs-arrow prev" type="button" data-roster="-1" aria-label="Previous flyer">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <button class="cs-arrow next" type="button" data-roster="1" aria-label="Next flyer">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>

      <button class="cs-face-front hidden" id="roster-face-front" type="button" aria-label="Face the flyer front again">FACE FRONT</button>

      <p class="cs-note hidden" id="roster-note" aria-live="polite"></p>
    </div>

      <div class="cs-topbar">
        <button class="roster-back" type="button" data-go="title" aria-label="Back to the main menu">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="cs-title">CHOOSE YOUR FLYER</span>
        <button class="wallet-chip compact" id="roster-wallet" type="button" data-store aria-label="Ouch Bucks — open the store">
          <i class="note" aria-hidden="true"></i><b class="wallet-amount">0</b><span class="wallet-label">OUCH BUCKS</span><span class="wallet-plus" aria-hidden="true">+</span>
        </button>
      </div>

    <div class="cs-sheet" id="roster-plate">
      <div class="cs-info" id="roster-info">
        <div class="cs-info-top">
          <div class="cs-rarity" id="roster-rarity"><i aria-hidden="true"></i><span>COMMON</span></div>
          <button class="cs-info-btn" id="roster-info-btn" type="button" aria-haspopup="dialog" aria-controls="roster-info-sheet">INFO</button>
        </div>
        <h2 class="cs-name" id="roster-name">NOAH</h2>
        <p class="cs-tagline" id="roster-tagline">THE ORIGINAL</p>
      </div>

      <div class="cs-rail" id="roster-rail" role="tablist" aria-label="Flyers"></div>

      <div class="cs-actions">
        <button class="cs-primary play" id="roster-buy" type="button">PLAY</button>
        <button class="performance-replay hidden" id="roster-replay" type="button">REPLAY PERFORMANCE</button>
      </div>
      <p class="cs-short hidden" id="roster-short" aria-live="polite"></p>
    </div>

    <div class="store-sheet hidden" id="roster-sheet" role="dialog" aria-modal="true" aria-labelledby="roster-sheet-title">
      <div class="sheet-card roster-sheet">
        <div class="sheet-kicker">CONFIRM PURCHASE</div>
        <div class="sheet-title" id="roster-sheet-title">PURCHASE FLYER?</div>
        <div class="roster-sheet-art" id="roster-sheet-art" aria-hidden="true"></div>
        <div class="confirm-who"><span id="roster-sheet-kind">FLYER</span><b id="roster-sheet-name">FLYER</b></div>
        <div class="confirm-price">
          <span>PRICE</span>
          <div class="sheet-amount"><i class="note" aria-hidden="true"></i><b id="roster-sheet-price">0</b><span>OUCH BUCKS</span></div>
        </div>
        <div class="confirm-balance"><span>YOUR BALANCE</span><b id="roster-sheet-balance">0</b><span>OUCH BUCKS</span></div>
        <div class="confirm-after" id="roster-sheet-after">AFTER PURCHASE: 0</div>
        <div class="sheet-actions">
          <button class="ghost" type="button" id="roster-sheet-cancel">CANCEL</button>
          <button class="cta" type="button" id="roster-sheet-confirm">CONFIRM PURCHASE</button>
        </div>
        <button class="cta roster-sheet-bucks hidden" type="button" id="roster-sheet-bucks">GET OUCH BUCKS</button>
        <p class="sheet-fine">Nothing is charged until you tap CONFIRM PURCHASE. This cannot be undone.</p>
      </div>
    </div>

    <div class="store-sheet info-sheet hidden" id="roster-info-sheet" role="dialog" aria-modal="true" aria-labelledby="roster-info-title" aria-hidden="true">
      <div class="sheet-card info-sheet-card">
        <div class="sheet-kicker">FLYER INFO</div>
        <div class="confirm-who"><span id="roster-info-rarity">COMMON</span><b id="roster-info-title">NOAH</b></div>
        <blockquote class="cs-quote" id="roster-quote">Hoodie up. Plan: none. Vibes: immaculate.</blockquote>
        <p class="cs-bio" id="roster-bio"></p>
        <div class="sheet-actions">
          <button class="cta" type="button" id="roster-info-close">CLOSE</button>
        </div>
      </div>
    </div>
  </section>

  <section class="screen levels" data-screen="levels">
    <header class="screen-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-go="characters" aria-label="Back to character select">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker">SELECT</span>
      </div>
      <h2>CHOOSE A LEVEL</h2>
    </header>

    <div class="level-stage" id="level-stage">
      <div class="level-track" id="level-track"></div>
      <button class="level-arrow prev" type="button" data-level-step="-1" aria-label="Previous level">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <button class="level-arrow next" type="button" data-level-step="1" aria-label="Next level">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>
    </div>
    <div class="level-dots" id="level-dots" role="status" aria-live="polite" aria-label="Level 1 of 3"></div>

    <footer class="screen-foot end">
      <button class="cta level-cta" type="button" data-play data-level-id="downtown">
        <span class="level-cta-main" id="level-cta-main">PLAY</span>
        <span class="level-cta-sub" id="level-cta-sub"></span>
      </button>
    </footer>
  </section>

  <section class="screen loading" data-screen="loading">
    <div class="load-shot" id="load-shot" aria-hidden="true"></div>
    <div class="load-veil" aria-hidden="true"></div>

    <header class="load-head">
      <span class="load-kicker" id="load-kicker">LEVEL 01</span>
      <h2 class="load-name" id="load-name">URBAN JUNGLE</h2>
    </header>

    <div class="load-hint">
      <span class="load-hint-tag">HINT</span>
      <p class="load-hint-txt" id="load-hint-txt">Look around before you pull back.</p>
    </div>

    <div class="load-foot">
      <span class="load-status" id="load-status">NOW LOADING</span>
      <svg class="load-bandaid" viewBox="0 0 64 64" aria-hidden="true">
        <ellipse class="bd-shadow" cx="32" cy="44" rx="19" ry="3.2" fill="#000" opacity="0.4"/>
        <g class="bd">
          <rect x="12" y="22" width="40" height="17" rx="8.5" fill="#f0c49b"/>
          <rect x="12" y="22" width="40" height="17" rx="8.5" fill="none" stroke="#d49f72" stroke-width="1.1"/>
          <rect x="25.5" y="22.6" width="13" height="15.8" fill="#fde5cd" stroke="#e7bd93" stroke-width="0.5"/>
          <g fill="#d8a87f">
            <circle cx="16.5" cy="26.5" r="1.3"/><circle cx="20.5" cy="26.5" r="1.3"/>
            <circle cx="16.5" cy="30.5" r="1.3"/><circle cx="20.5" cy="30.5" r="1.3"/>
            <circle cx="16.5" cy="34.5" r="1.3"/><circle cx="20.5" cy="34.5" r="1.3"/>
            <circle cx="43.5" cy="26.5" r="1.3"/><circle cx="47.5" cy="26.5" r="1.3"/>
            <circle cx="43.5" cy="30.5" r="1.3"/><circle cx="47.5" cy="30.5" r="1.3"/>
            <circle cx="43.5" cy="34.5" r="1.3"/><circle cx="47.5" cy="34.5" r="1.3"/>
          </g>
          <rect x="13" y="23.4" width="38" height="2.6" rx="1.3" fill="#fff" opacity="0.45"/>
        </g>
      </svg>
    </div>
  </section>

  <section class="screen quests-screen" data-screen="quests">
    <header class="screen-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-back aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker">CHALLENGES</span>
        <button class="wallet-chip compact" type="button" data-store aria-label="Get more Ouch Bucks">
          <i class="note" aria-hidden="true"></i><b class="wallet-amount">0</b><span class="wallet-label">OUCH BUCKS</span><span class="wallet-plus" aria-hidden="true">+</span>
        </button>
      </div>
      <h2>DAILY &amp; LEGENDARY CHALLENGES</h2>
      <p class="quests-sub">Only free-play launches count; Challenge Arena runs do not.</p>
    </header>

    <!-- The daily set first: it is what most players came for. -->
    <p class="quest-head quest-head-daily"><span>DAILY CHALLENGES</span><b id="daily-date">TODAY</b></p>
    <div id="daily-bonus" class="bonus-strip"></div>
    <div id="daily-list" class="mission-list"></div>

    <!-- Then the top tier and its scoreboard. -->
    <p class="quest-head quest-head-legend"><span>LEGENDARY CHALLENGES</span><em>THE HARDEST TIER</em></p>
    <div class="legend-hero" id="legend-hero">
      <div class="legend-hero-top"><span>LEGENDARY CHALLENGE PROGRESS</span><b id="legend-hero-count"></b></div>
      <div class="legend-hero-bar"><i id="legend-hero-fill"></i></div>
      <p class="legend-hero-meta"><span id="legend-hero-note">THE HARDEST TIER</span><em id="legend-hero-bucks">0 OUCH BUCKS LEFT</em></p>
    </div>
    <div id="legends-list" class="mission-list"></div>

    <!-- The medal hub keeps its way in from here: the menu has one challenges
         door now, so the mini-games, missions and trophies sit one tap inside
         the board instead of on the menu beside it. -->
    <button class="quest-hub" type="button" data-go="challenges" data-return="quests">
      <span class="quest-hub-ico" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="4.4"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><path d="M12 1.6v2.6M12 19.8v2.6M1.6 12h2.6M19.8 12h2.6"/></svg>
      </span>
      <span class="quest-hub-copy">
        <b>MEDALS, MINI-GAMES &amp; TROPHIES</b>
        <i>The full Challenge Arena</i>
      </span>
      <span class="quest-hub-go" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>
      </span>
    </button>
    <div class="screen-foot-spacer" aria-hidden="true"></div>
  </section>

  <section class="screen launch-screen" data-screen="daily-launch">
    <header class="screen-head launch-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-back aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker" id="launch-head-state">READY</span>
        <button class="wallet-chip compact" type="button" data-store aria-label="Get more Ouch Bucks">
          <i class="note" aria-hidden="true"></i><b class="wallet-amount">0</b><span class="wallet-label">OUCH BUCKS</span><span class="wallet-plus" aria-hidden="true">+</span>
        </button>
      </div>
      <h2>DAILY LAUNCH</h2>
      <p class="launch-sub">Land on the wheel to win Ouch Bucks.</p>
    </header>

    <div class="launch-hero">
      <div class="launch-wheel-big" aria-hidden="true">
        <div class="launch-wheel-face" id="launch-wheel-face"></div>
        <span class="launch-wheel-rim"></span>
        <span class="launch-wheel-hub"></span>
        <span class="launch-wheel-pointer"></span>
      </div>
      <p class="launch-status-lg" id="launch-screen-status" data-ready="1" aria-live="polite">DAILY LAUNCH AVAILABLE!</p>
    </div>

    <div class="launch-tries">
      <div class="launch-tries-head">
        <span>YOUR ATTEMPTS TODAY</span>
        <b id="launch-tries-count">0 OF 3 USED</b>
      </div>
      <div class="launch-tries-row" id="launch-tries"></div>
    </div>

    <div class="launch-how">
      <p class="launch-how-head">HOW IT WORKS</p>
      <ol class="launch-steps" aria-label="How the daily launch plays">
        <li><b>1</b><span>PULL BACK TO AIM</span></li>
        <li><b>2</b><span>RELEASE TO LAUNCH</span></li>
        <li><b>3</b><span>STEER AS YOU FALL</span></li>
        <li><b>4</b><span>LAND ON A PRIZE</span></li>
      </ol>
    </div>

    <div class="launch-foot">
      <div class="launch-actions">
        <div class="launch-flyer">FLYING AS <b id="launch-flyer">NOAH</b></div>
        <button class="launch-go" id="launch-go" type="button">LAUNCH</button>
        <p class="launch-note" id="launch-note" aria-live="polite"></p>
      </div>

      <div class="launch-extra" id="launch-extra">
        <button class="launch-extra-btn" id="launch-extra-btn" type="button" aria-describedby="launch-extra-state">
          <span class="launch-extra-badge" id="launch-extra-badge">ONE EXTRA SHOT</span>
          <span class="launch-extra-label" id="launch-extra-label">TRY ANOTHER SPIN!</span>
          <span class="launch-extra-price" id="launch-extra-price"><i class="note" aria-hidden="true"></i><b>${SECOND_SPIN_PRICE}</b><span>OUCH BUCKS</span></span>
          <span class="launch-extra-copy" id="launch-extra-copy">One more launch today for ${formatBucks(SECOND_SPIN_PRICE)} Ouch Bucks.</span>
          <span class="launch-extra-bal" id="launch-extra-bal">YOUR BALANCE: 0 OUCH BUCKS</span>
        </button>
        <p class="launch-extra-state" id="launch-extra-state" aria-live="polite">ONE MORE GO TODAY</p>
      </div>
    </div>

    <div class="store-sheet launch-sheet hidden" id="launch-sheet" role="dialog" aria-modal="true" aria-labelledby="launch-sheet-title">
      <div class="sheet-card launch-card">
        <button class="launch-close" type="button" id="launch-sheet-close" aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
        <div class="launch-card-head">
          <span class="launch-brand" aria-hidden="true">OUCH</span>
          <span class="sheet-kicker launch-kicker" id="launch-sheet-kicker">SECOND LAUNCH</span>
        </div>
        <h3 class="sheet-title launch-title" id="launch-sheet-title">WANT ANOTHER LAUNCH?</h3>
        <p class="sheet-lead launch-lead" id="launch-sheet-lead">You get one extra launch now. Your free launch keeps its own 24-hour clock.</p>
        <div class="launch-reward">
          <span class="launch-reward-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7Z"/><path d="m12 9.3.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3.9-1.8Z"/></svg>
          </span>
          <div class="launch-reward-copy">
            <span class="launch-reward-label">YOU GET</span>
            <b class="launch-reward-value" id="launch-sheet-reward">ONE EXTRA LAUNCH</b>
            <span class="launch-reward-sub" id="launch-sheet-reward-sub">Second of 3 attempts today</span>
          </div>
        </div>
        <div class="launch-deal">
          <div class="launch-price">
            <span class="launch-deal-label">PRICE</span>
            <div class="launch-price-value"><i class="note" aria-hidden="true"></i><b id="launch-sheet-price">${SECOND_SPIN_PRICE}</b></div>
            <span class="launch-deal-unit">OUCH BUCKS</span>
          </div>
          <div class="launch-wallet">
            <span class="launch-deal-label">YOU HAVE</span>
            <b class="launch-wallet-value" id="launch-sheet-balance">0</b>
            <span class="launch-deal-unit">OUCH BUCKS</span>
          </div>
        </div>
        <div class="confirm-after launch-after" id="launch-sheet-after">AFTER PURCHASE: 0</div>
        <p class="launch-sheet-short hidden" id="launch-sheet-short">NOT ENOUGH OUCH BUCKS<span id="launch-sheet-short-copy">You need ${SECOND_SPIN_PRICE} Ouch Bucks to purchase another attempt.</span></p>
        <div class="sheet-actions launch-actions">
          <button class="cta launch-confirm" type="button" id="launch-sheet-confirm">BUY SECOND LAUNCH</button>
          <button class="cta launch-store hidden" type="button" id="launch-sheet-store" data-store>GET OUCH BUCKS</button>
          <button class="ghost launch-cancel" type="button" id="launch-sheet-cancel">CANCEL</button>
        </div>
        <p class="sheet-fine launch-fine" id="launch-sheet-fine">Nothing is charged until you confirm. One extra launch, then one final one.</p>
      </div>
    </div>
    <div class="screen-foot-spacer" aria-hidden="true"></div>
  </section>

  <section class="screen gallery" data-screen="gallery">
    <div class="gallery-stage" id="gallery-stage">
      <div class="gallery-backdrop" id="gallery-backdrop" aria-hidden="true"></div>
      <div class="gallery-backdrop gallery-backdrop-preview" id="gallery-backdrop-preview" aria-hidden="true"></div>
      <div class="gallery-actor-halo" aria-hidden="true"></div>
      <div class="gallery-floor" aria-hidden="true"></div>
      <canvas id="gallery-canvas" tabindex="-1" aria-label="The selected flyer, standing in the chosen backdrop"></canvas>
      <div class="preview-fallback hidden" id="gallery-fallback" role="status" aria-live="polite">
        <div class="preview-fallback-art"><img id="gallery-fallback-img" alt="" hidden></div>
        <p class="preview-fallback-kicker">3D PREVIEW STOPPED</p>
        <p class="preview-fallback-text" id="gallery-fallback-text">Your flyer choice is safe.</p>
        <button class="preview-fallback-retry" id="gallery-fallback-retry" type="button">RETRY PREVIEW</button>
      </div>

      <div class="gallery-preview-pill hidden" id="gallery-preview-pill" role="status" aria-live="polite">
        <span class="gallery-preview-pill-copy"><em>Previewing</em> <b id="gallery-preview-name">SPLASH WORLD</b></span>
        <button class="gallery-preview-reset" id="gallery-preview-reset" type="button">Return to equipped</button>
      </div>

      <button class="performance-replay hidden" id="gallery-replay" type="button">REPLAY PERFORMANCE</button>
      <button class="gallery-face-front hidden" id="gallery-face-front" type="button" aria-label="Face the flyer front again">FACE FRONT</button>
      <button class="flyer-load-pill hidden" id="gallery-load-pill" type="button" aria-live="polite">LOADING DETAIL…</button>

      <header class="screen-head-top gallery-top" id="gallery-top">
        <button class="screen-back gallery-back-btn" type="button" data-go="title" aria-label="Back to the main menu">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker gallery-title">CHARACTER GALLERY</span>
        <button class="wallet-chip compact gallery-wallet" type="button" data-store aria-label="Ouch Bucks — open the store">
          <i class="note" aria-hidden="true"></i><b class="wallet-amount">0</b><span class="wallet-label">OUCH BUCKS</span><span class="wallet-plus" aria-hidden="true">+</span>
        </button>
        <button class="gallery-top-btn gallery-share" id="gallery-share" type="button" aria-label="Share a photo of this flyer in this backdrop">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="M8 8l4-4 4 4"/><path d="M5 13v6a1.6 1.6 0 0 0 1.6 1.6h10.8A1.6 1.6 0 0 0 19 19v-6"/></svg>
          <span>Share</span>
        </button>
        <button class="gallery-top-btn gallery-fullview-btn" id="gallery-fullview" type="button" aria-label="Full View — hide the controls and use the whole screen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg>
          <span>Full View</span>
        </button>
      </header>

      <button class="gallery-arrow prev" id="gallery-prev" type="button" aria-label="Previous flyer">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <button class="gallery-arrow next" id="gallery-next" type="button" aria-label="Next flyer">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>

      <div class="gallery-dock" id="gallery-dock">
        <div class="gallery-identity">
          <div class="gallery-name-row">
            <svg class="gallery-lock" id="gallery-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Not bought yet" role="img"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>
            <b class="gallery-name" id="gallery-name">NOAH</b>
            <span class="gallery-rarity" id="gallery-rarity">COMMON</span>
            <span class="gallery-count" id="gallery-count">1 / 22</span>
            <span class="gallery-owned" id="gallery-owned">1 OWNED</span>
            <button class="gallery-info-btn" id="gallery-info-btn" type="button" aria-expanded="false" aria-controls="gallery-info-pop">Info</button>
          </div>
          <div class="gallery-info-pop hidden" id="gallery-info-pop" role="dialog" aria-label="Flyer information">
            <button class="gallery-info-close" id="gallery-info-close" type="button" aria-label="Close flyer information">✕</button>
            <blockquote class="gallery-quote" id="gallery-quote"></blockquote>
            <p class="gallery-meta" id="gallery-meta"></p>
            <p class="gallery-desc" id="gallery-desc"></p>
          </div>
        </div>

        <div class="gallery-dock-actions">
          <button class="gallery-backdrops-btn" id="gallery-backdrops-open" type="button" aria-haspopup="dialog" aria-controls="gallery-drawer" aria-label="Choose a backdrop">
            <span class="gallery-backdrop-thumb" id="gallery-backdrop-thumb" aria-hidden="true"></span>
            <span class="gallery-backdrops-copy">
              <small>Backdrops</small>
              <b id="gallery-backdrop-name">URBAN JUNGLE</b>
            </span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>
          </button>

          <div class="buy-panel" id="gallery-panel">
            <button class="buy-btn" id="gallery-buy" type="button">PURCHASE</button>
            <div class="buy-short hidden" id="gallery-short" aria-live="polite"></div>
          </div>
        </div>
      </div>

      <aside class="gallery-drawer hidden" id="gallery-drawer" role="dialog" aria-modal="false" aria-labelledby="gallery-drawer-title" aria-hidden="true" tabindex="-1">
        <div class="gallery-drawer-head">
          <div class="gallery-drawer-heading">
            <span class="gallery-drawer-kicker">Backdrops</span>
            <h2 class="gallery-drawer-title" id="gallery-drawer-title">CHOOSE A SCENE</h2>
          </div>
          <button class="gallery-drawer-close" id="gallery-drawer-close" type="button" aria-label="Close backdrops">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
            <span>Close</span>
          </button>
        </div>
        <div class="gallery-drawer-filters" id="gallery-drawer-filters" role="group" aria-label="Filter backdrops">
          <button class="gal-filter is-on" type="button" data-gal-filter="all" aria-pressed="true">All</button>
          <button class="gal-filter" type="button" data-gal-filter="owned" aria-pressed="false">Owned</button>
          <button class="gal-filter" type="button" data-gal-filter="shop" aria-pressed="false">Shop</button>
        </div>
        <div class="gallery-scenes" id="gallery-scenes" role="list" aria-label="Backdrop cards"></div>
        <div class="gallery-drawer-foot">
          <div class="gal-scene-short hidden" id="gal-scene-short" aria-live="polite">
            <span class="gal-scene-short-copy" id="gal-scene-short-copy">Need 0 more Ouch Bucks</span>
            <button class="gal-scene-bucks" id="gal-scene-bucks" type="button">GET OUCH BUCKS</button>
          </div>
        </div>
      </aside>

      <div class="store-sheet gal-confirm hidden" id="gal-confirm" role="dialog" aria-modal="true" aria-labelledby="gal-confirm-title" aria-describedby="gal-confirm-after">
        <div class="sheet-card gal-confirm-card">
          <div class="sheet-kicker">CONFIRM PURCHASE</div>
          <div class="confirm-kind" id="gal-confirm-kind">BACKDROP</div>
          <h3 class="sheet-title" id="gal-confirm-title">BUY &amp; USE <span id="gal-confirm-name">SPLASH WORLD</span>?</h3>
          <div class="gal-confirm-preview" id="gal-confirm-preview" aria-hidden="true"></div>
          <div class="confirm-price">
            <span>PRICE</span>
            <div class="sheet-amount" id="gal-confirm-amount"><i class="note" aria-hidden="true" id="gal-confirm-bill"></i><b id="gal-confirm-price">4,200</b><span>OUCH BUCKS</span></div>
          </div>
          <div class="confirm-balance"><span>YOUR BALANCE</span><b id="gal-confirm-balance">0</b><span>OUCH BUCKS</span></div>
          <div class="confirm-after" id="gal-confirm-after">AFTER PURCHASE: 0 OUCH BUCKS</div>
          <div class="sheet-actions">
            <button class="ghost" type="button" id="gal-confirm-no">CANCEL</button>
            <button class="cta" type="button" id="gal-confirm-buy">CONFIRM &amp; USE</button>
          </div>
          <button class="cta gal-confirm-bucks hidden" type="button" id="gal-confirm-bucks">GET OUCH BUCKS</button>
          <p class="sheet-fine">Nothing is charged until you tap CONFIRM &amp; USE. Closing the drawer without applying keeps your equipped backdrop.</p>
        </div>
      </div>

      <p class="gallery-note hidden" id="gallery-note" aria-live="polite"></p>
      <div class="gallery-share-ready hidden" id="gallery-share-ready" role="group" aria-label="Photo ready to share">
        <span class="gallery-share-ready-label" id="gallery-share-ready-label" role="status" aria-live="polite">PHOTO READY</span>
        <button class="gallery-share-ready-send" id="gallery-share-send" type="button">TAP TO SHARE</button>
        <button class="gallery-share-ready-save" id="gallery-share-save" type="button">SAVE</button>
        <button class="gallery-share-ready-cancel" id="gallery-share-cancel" type="button" aria-label="Cancel sharing">CANCEL</button>
      </div>
      <div class="gallery-full-hint hidden" id="gallery-full-hint" role="status" aria-live="polite">Tap background to restore</div>
      <button class="gallery-full-restore" id="gallery-full-restore" type="button" aria-label="Restore gallery controls">RESTORE VIEW</button>
    </div>
  </section>

  <section class="screen store shop" data-screen="store" data-tab="characters">
    <header class="screen-head shop-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-shop-back aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker">SPEND</span>
        <button class="wallet-chip compact" id="shop-wallet" type="button" data-store aria-label="Get more Ouch Bucks">
          <i class="note" aria-hidden="true"></i><b class="wallet-amount">0</b><span class="wallet-label">OUCH BUCKS</span><span class="wallet-plus" aria-hidden="true">+</span>
        </button>
      </div>
      <div class="shop-sign"><h2>OUCH STORE</h2></div>
      <p class="shop-sub">Spend the Ouch Bucks you earn. Nothing is charged until you confirm.</p>
    </header>

    <div class="shop-tabs" role="tablist" aria-label="Store sections">
      <button class="shop-tab" type="button" role="tab" data-shop-tab="characters" aria-selected="true">
        <span class="shop-tab-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6" fill="currentColor"/><path d="M4.4 20.4c.5-4.2 3.7-6.5 7.6-6.5s7.1 2.3 7.6 6.5H4.4z" fill="currentColor"/></svg></span>
        <span class="shop-tab-copy"><b>CHARACTERS</b><span id="shop-count-characters">0 / 22</span></span>
      </button>
      <button class="shop-tab" type="button" role="tab" data-shop-tab="backdrops" aria-selected="false">
        <span class="shop-tab-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="2.6" y="4.6" width="18.8" height="14.8" rx="2"/><path d="M2.6 15.4l4.9-4.4 4.2 3.8 3.1-2.6 4.6 4" stroke-linecap="round"/><circle cx="8.3" cy="9" r="1.5" fill="currentColor" stroke="none"/></svg></span>
        <span class="shop-tab-copy"><b>BACKDROPS</b><span id="shop-count-backdrops">0 / 12</span></span>
      </button>
      <button class="shop-tab" type="button" role="tab" data-shop-tab="levels" aria-selected="false">
        <span class="shop-tab-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21V4"/><path d="M12 5.2h8l-2.2 3.4L20 12h-8"/><path d="M5 21V3"/></svg></span>
        <span class="shop-tab-copy"><b>LEVELS</b><span id="shop-count-levels">0 / 3</span></span>
      </button>
    </div>

    <div class="shop-body">
      <p class="shop-lede" id="shop-lede"></p>
      <div class="shop-filter" id="shop-filter" role="group" aria-label="Filter the shelf">
        <button class="shop-chip is-on" type="button" data-shop-filter="all" aria-pressed="true">ALL</button>
        <button class="shop-chip" type="button" data-shop-filter="affordable" aria-pressed="false" id="shop-filter-buy">YOU CAN BUY</button>
        <button class="shop-chip" type="button" data-shop-filter="owned" aria-pressed="false">OWNED</button>
      </div>
      <div class="shop-grid shop-characters" id="shop-grid"></div>
    </div>

    <!-- Phase 08: a flyer card opened for an audition. One live full-body
         preview, front-facing until dragged, a tap plays the act and voice,
         arrows change the flyer, and nothing here can spend or equip. -->
    <div class="store-sheet flyer-sheet hidden" id="shop-flyer" role="dialog" aria-modal="true" aria-labelledby="shop-flyer-name" aria-hidden="true">
      <div class="sheet-card shop-flyer-card" id="shop-flyer-card">
        <div class="shop-flyer-stage" id="shop-flyer-stage">
          <span class="shop-flyer-floor" aria-hidden="true"></span>
          <canvas id="shop-flyer-canvas" aria-hidden="true"></canvas>
          <img class="shop-flyer-fallback hidden" id="shop-flyer-fallback" alt="" draggable="false">
          <span class="shop-flyer-load hidden" id="shop-flyer-load" role="status">LOADING FULL PREVIEW…</span>
          <button class="shop-flyer-close" id="shop-flyer-close" type="button" aria-label="Close flyer preview"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
          <button class="shop-flyer-face hidden" id="shop-flyer-face" type="button">FACE FRONT</button>
          <button class="shop-flyer-arrow prev" id="shop-flyer-prev" type="button" aria-label="Previous flyer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
          <button class="shop-flyer-arrow next" id="shop-flyer-next" type="button" aria-label="Next flyer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
          <span class="shop-flyer-hint" id="shop-flyer-hint">DRAG TO TURN · TAP TO PLAY</span>
        </div>
        <div class="shop-flyer-body">
          <div class="shop-flyer-top">
            <span class="shop-flyer-rarity" id="shop-flyer-rarity"><i aria-hidden="true"></i><span>RARE</span></span>
            <span class="shop-flyer-count" id="shop-flyer-count">8 / 22</span>
          </div>
          <h3 class="shop-flyer-name" id="shop-flyer-name">SIMONE SPARKS</h3>
          <p class="shop-flyer-quote" id="shop-flyer-quote">“I finish every eight-count.”</p>
          <div class="shop-flyer-price-row">
            <span class="shop-price shop-flyer-price" id="shop-flyer-price"><i class="note" aria-hidden="true"></i><b>21,600</b><span>OUCH BUCKS</span></span>
            <span class="shop-flyer-state" id="shop-flyer-state">LOCKED</span>
          </div>
          <p class="shop-flyer-short hidden" id="shop-flyer-short"></p>
          <button class="shop-flyer-action" id="shop-flyer-action" type="button">UNLOCK FOR 21,600 OUCH BUCKS</button>
          <button class="shop-flyer-replay performance-replay hidden" id="shop-flyer-replay" type="button">REPLAY PERFORMANCE</button>
        </div>
      </div>
    </div>

    <div class="store-sheet hidden" id="shop-sheet" role="dialog" aria-modal="true" aria-labelledby="shop-sheet-title">
      <div class="sheet-card shop-sheet-card">
        <div class="shop-sheet-art" id="shop-sheet-art" aria-hidden="true"></div>
        <div class="sheet-kicker" id="shop-sheet-kicker">CONFIRM PURCHASE</div>
        <div class="confirm-kind" id="shop-sheet-kind">FLYER</div>
        <div class="sheet-title" id="shop-sheet-title">FLYER</div>
        <div class="shop-sheet-rarity hidden" id="shop-sheet-rarity"><i aria-hidden="true"></i><span></span></div>
        <p class="shop-sheet-desc" id="shop-sheet-desc"></p>
        <div class="confirm-price">
          <span>TOTAL COST</span>
          <div class="sheet-amount"><i class="note" aria-hidden="true"></i><b id="shop-sheet-price">0</b><span>OUCH BUCKS</span></div>
        </div>
        <div class="confirm-balance"><span>YOUR BALANCE</span><b id="shop-sheet-balance">0</b><span>OUCH BUCKS</span></div>
        <div class="confirm-after" id="shop-sheet-after">AFTER PURCHASE: 0</div>
        <p class="shop-sheet-short hidden" id="shop-sheet-short">NOT ENOUGH OUCH BUCKS</p>
        <div class="sheet-actions">
          <button class="ghost" type="button" id="shop-sheet-cancel">CANCEL</button>
          <button class="cta" type="button" id="shop-sheet-confirm">CONFIRM PURCHASE</button>
          <button class="cta hidden" type="button" id="shop-sheet-bucks" data-bucks>GET OUCH BUCKS</button>
        </div>
        <button class="cta shop-sheet-earn hidden" type="button" id="shop-sheet-earn">EARN IN CHALLENGES</button>
        <p class="sheet-fine">Nothing is charged until you tap CONFIRM PURCHASE.</p>
      </div>
    </div>

    <div class="shop-toast hidden" id="shop-toast" aria-live="polite"></div>
    <div class="screen-foot-spacer" aria-hidden="true"></div>
  </section>

  <section class="screen store bucks" data-screen="bucks">
    <header class="screen-head store-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-store-back aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker">OUCH BUCKS</span>
        <button class="wallet-chip compact" id="store-wallet" type="button" data-store aria-label="Get more Ouch Bucks">
          <i class="note" aria-hidden="true"></i><b class="wallet-amount">0</b><span class="wallet-label">OUCH BUCKS</span><span class="wallet-plus" aria-hidden="true">+</span>
        </button>
      </div>
      <div class="store-sign"><h2>GET OUCH BUCKS</h2></div>
    </header>

    <div id="store-status" class="store-status"></div>

    <div id="store-bundles" class="bundles"></div>

    <p id="store-fine" class="store-fine">Purchases are charged to your Apple Account and are final.</p>

    <footer class="screen-foot end">
      <button class="ghost store-restore" type="button" id="store-restore">RESTORE PURCHASES</button>
    </footer>

    <div class="store-sheet hidden" id="store-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet-card">
        <div class="sheet-kicker">APP STORE PURCHASE</div>
        <div class="sheet-title" id="sheet-title">A PILE</div>
        <div class="sheet-amount"><i class="note" aria-hidden="true"></i><b id="sheet-bucks">3,000</b><span>OUCH BUCKS</span></div>
        <div class="sheet-notes" id="sheet-notes" aria-hidden="true"></div>
        <div class="sheet-bonus" id="sheet-bonus"></div>
        <div class="sheet-price" id="sheet-price"></div>
        <div class="sheet-after" id="sheet-after"></div>
        <div class="sheet-actions">
          <button class="ghost" type="button" id="sheet-cancel">CANCEL</button>
          <button class="cta" type="button" id="sheet-buy">BUY</button>
        </div>
        <p class="sheet-fine">This is real money, charged by Apple to your Apple Account — not Ouch Bucks. A purchase can be restored on any device.</p>
      </div>
    </div>

    <div class="store-burst hidden" id="store-burst" aria-live="polite">
      <div class="burst-inner">
        <div class="burst-coins" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="burst-amount" id="burst-amount">+3,000</div>
        <div class="burst-label">OUCH BUCKS</div>
        <div class="burst-note">CHA-CHING!</div>
      </div>
    </div>

    <div class="store-toast hidden" id="store-toast" aria-live="polite"></div>
  </section>

  <section class="screen" data-screen="stats">
    <header class="screen-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-go="title" aria-label="Back to the main menu">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker">CAREER HIGHLIGHTS</span>
      </div>
      <h2>STATS</h2>
    </header>
    <div class="opts career-list" id="stats-list"></div>
  </section>

  <section class="screen" data-screen="options">
    <header class="screen-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-go="title" aria-label="Back to the main menu">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker">SETTINGS</span>
      </div>
      <h2>OPTIONS</h2>
    </header>
    <div class="opts">
      <label class="opt opt-slider">
        <span>BRIGHTNESS</span>
        <span class="opt-ctl">
          <input id="opt-bright" type="range" min="60" max="150" value="100" />
          <b class="opt-val" id="opt-bright-val">100%</b>
        </span>
      </label>
      <label class="opt">
        <span>GRAPHICS</span>
        <select id="opt-quality">
          <option value="higher">HIGHER — MEASURED</option>
          <option value="high">HIGH — SHADOWS</option>
          <option value="low">PERFORMANCE</option>
        </select>
      </label>
      <label class="opt opt-slider">
        <span>SOUND</span>
        <span class="opt-ctl">
          <input id="opt-sound" type="range" min="0" max="100" value="85" />
          <b class="opt-val" id="opt-sound-val">85%</b>
        </span>
      </label>
      <label class="opt opt-slider">
        <span>MUSIC</span>
        <span class="opt-ctl">
          <input id="opt-music" type="range" min="0" max="100" value="55" />
          <b class="opt-val" id="opt-music-val">55%</b>
        </span>
      </label>
      <div class="opt">
        <span>ALL SOUND</span>
        <button id="opt-mute" class="opt-mute" type="button" aria-pressed="false">ON</button>
      </div>
      <div class="opt-actions">
        <button id="opt-test" class="opt-act" type="button">TEST SOUND</button>
        <button id="opt-reset" class="opt-act ghost" type="button">RESET DEFAULTS</button>
      </div>
      <p class="opt-note" id="opt-note">Lower graphics if the game stutters. Controls live under HOW TO PLAY.</p>
    </div>
  </section>

  <section class="screen" data-screen="hints">
    <header class="screen-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-back aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker">CONTROLS</span>
      </div>
      <h2>HOW TO PLAY</h2>
    </header>
    <div class="controls">
      <div class="ctrl" data-lesson="fling">
        ${ctrlDemo("fling")}
        <div class="ctrl-body">
          <span class="ctrl-key">FLING</span>
          <p class="ctrl-txt">Drag anywhere on the screen, then let go. The further you pull, the harder the launch.</p>
          <div class="ctrl-tools" role="group" aria-label="Fling demonstration controls">
            <button class="ctrl-tool ctrl-replay" type="button" data-ctrl-replay="fling" aria-label="Replay Fling demonstration">
              <svg class="ctrl-ico ico-replay" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12a7.2 7.2 0 1 0 2.2-5.2"/><path d="M4.4 4.6v4.2h4.2"/></svg>
              <svg class="ctrl-ico ico-prev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>
              <span class="ctrl-tool-label">REPLAY</span>
            </button>
            <button class="ctrl-tool ctrl-toggle" type="button" data-ctrl-toggle="fling" aria-pressed="false" aria-label="Pause Fling demonstration">
              <svg class="ctrl-ico ico-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>
              <svg class="ctrl-ico ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
              <svg class="ctrl-ico ico-next" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>
              <span class="ctrl-tool-label">PAUSE</span>
            </button>
          </div>
        </div>
      </div>
      <div class="ctrl" data-lesson="aim">
        ${ctrlDemo("aim")}
        <div class="ctrl-body">
          <span class="ctrl-key">AIM</span>
          <p class="ctrl-txt">Pull left or right to aim: the camera swings with the sling and the body flies where you aim. Pull up or down to change the arc. While you aim, drag sideways with a second finger, or scroll the mouse wheel, to spin the body.</p>
          <div class="ctrl-tools" role="group" aria-label="Aim demonstration controls">
            <button class="ctrl-tool ctrl-replay" type="button" data-ctrl-replay="aim" aria-label="Replay Aim demonstration">
              <svg class="ctrl-ico ico-replay" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12a7.2 7.2 0 1 0 2.2-5.2"/><path d="M4.4 4.6v4.2h4.2"/></svg>
              <svg class="ctrl-ico ico-prev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>
              <span class="ctrl-tool-label">REPLAY</span>
            </button>
            <button class="ctrl-tool ctrl-toggle" type="button" data-ctrl-toggle="aim" aria-pressed="false" aria-label="Pause Aim demonstration">
              <svg class="ctrl-ico ico-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>
              <svg class="ctrl-ico ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
              <svg class="ctrl-ico ico-next" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>
              <span class="ctrl-tool-label">PAUSE</span>
            </button>
          </div>
        </div>
      </div>
      <div class="ctrl" data-lesson="steer">
        ${ctrlDemo("steer")}
        <div class="ctrl-body">
          <span class="ctrl-key">STEER</span>
          <p class="ctrl-txt">In the air, hold and drag to steer the flight: left, right, up or down. Let go to stop steering. A press held still first swings the camera instead. In Daily Launch, the on-screen stick and the arrow keys or WASD steer too.</p>
          <div class="ctrl-tools" role="group" aria-label="Steer demonstration controls">
            <button class="ctrl-tool ctrl-replay" type="button" data-ctrl-replay="steer" aria-label="Replay Steer demonstration">
              <svg class="ctrl-ico ico-replay" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12a7.2 7.2 0 1 0 2.2-5.2"/><path d="M4.4 4.6v4.2h4.2"/></svg>
              <svg class="ctrl-ico ico-prev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>
              <span class="ctrl-tool-label">REPLAY</span>
            </button>
            <button class="ctrl-tool ctrl-toggle" type="button" data-ctrl-toggle="steer" aria-pressed="false" aria-label="Pause Steer demonstration">
              <svg class="ctrl-ico ico-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>
              <svg class="ctrl-ico ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
              <svg class="ctrl-ico ico-next" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>
              <span class="ctrl-tool-label">PAUSE</span>
            </button>
          </div>
        </div>
      </div>
      <div class="ctrl" data-lesson="swim">
        ${ctrlDemo("swim")}
        <div class="ctrl-body">
          <span class="ctrl-key-row"><span class="ctrl-key">WATER MOVEMENT</span><span class="ctrl-flag">FREE HOLD · OUCH 4/4</span></span>
          <p class="ctrl-txt">Drag a little, then hold on the side of the screen you want to swim toward; let go to stop. Dragging slowly or holding is free. A quick flick spends 1 OUCH on a power stroke. Move first: a still press becomes a camera look.</p>
          <div class="ctrl-tools" role="group" aria-label="Water movement demonstration controls">
            <button class="ctrl-tool ctrl-replay" type="button" data-ctrl-replay="swim" aria-label="Replay Water movement demonstration">
              <svg class="ctrl-ico ico-replay" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12a7.2 7.2 0 1 0 2.2-5.2"/><path d="M4.4 4.6v4.2h4.2"/></svg>
              <svg class="ctrl-ico ico-prev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>
              <span class="ctrl-tool-label">REPLAY</span>
            </button>
            <button class="ctrl-tool ctrl-toggle" type="button" data-ctrl-toggle="swim" aria-pressed="false" aria-label="Pause Water movement demonstration">
              <svg class="ctrl-ico ico-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>
              <svg class="ctrl-ico ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
              <svg class="ctrl-ico ico-next" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>
              <span class="ctrl-tool-label">PAUSE</span>
            </button>
          </div>
        </div>
      </div>
      <div class="ctrl" data-lesson="lunge">
        ${ctrlDemo("lunge")}
        <div class="ctrl-body">
          <span class="ctrl-key-row"><span class="ctrl-key">OUCH ×4</span><span class="ctrl-flag">SWIPE −1 · IMPACT +OUCH</span></span>
          <p class="ctrl-txt">On solid ground, swipe anywhere to lunge. You have four OUCH charges; a lunge spends one, and the fewer charges left, the weaker the lunge. Hitting props, being hit by moving objects, hard slams into walls or the deck, and hard water landings restore OUCH. Repeated hits on the same object pay less.</p>
          <div class="ctrl-tools" role="group" aria-label="Ouch lunge demonstration controls">
            <button class="ctrl-tool ctrl-replay" type="button" data-ctrl-replay="lunge" aria-label="Replay Ouch lunge demonstration">
              <svg class="ctrl-ico ico-replay" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12a7.2 7.2 0 1 0 2.2-5.2"/><path d="M4.4 4.6v4.2h4.2"/></svg>
              <svg class="ctrl-ico ico-prev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>
              <span class="ctrl-tool-label">REPLAY</span>
            </button>
            <button class="ctrl-tool ctrl-toggle" type="button" data-ctrl-toggle="lunge" aria-pressed="false" aria-label="Pause Ouch lunge demonstration">
              <svg class="ctrl-ico ico-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>
              <svg class="ctrl-ico ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
              <svg class="ctrl-ico ico-next" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>
              <span class="ctrl-tool-label">PAUSE</span>
            </button>
          </div>
        </div>
      </div>
      <div class="ctrl" data-lesson="look">
        ${ctrlDemo("look")}
        <div class="ctrl-body">
          <span class="ctrl-key-row"><span class="ctrl-key">LOOK AROUND</span><span class="ctrl-flag">HOLD, THEN DRAG · FREE</span></span>
          <p class="ctrl-txt">Press and hold still, then drag to swing the camera. It costs no OUCH. On the ground, a quick tap or swipe is a lunge instead. With no OUCH left on the ground, drag straight away. Let go on the ground and the view stays where you left it; in the air it eases back behind the flight. The camera pulls in before a wall or a solid prop instead of clipping through it.</p>
          <div class="ctrl-tools" role="group" aria-label="Look around demonstration controls">
            <button class="ctrl-tool ctrl-replay" type="button" data-ctrl-replay="look" aria-label="Replay Look around demonstration">
              <svg class="ctrl-ico ico-replay" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12a7.2 7.2 0 1 0 2.2-5.2"/><path d="M4.4 4.6v4.2h4.2"/></svg>
              <svg class="ctrl-ico ico-prev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>
              <span class="ctrl-tool-label">REPLAY</span>
            </button>
            <button class="ctrl-tool ctrl-toggle" type="button" data-ctrl-toggle="look" aria-pressed="false" aria-label="Pause Look around demonstration">
              <svg class="ctrl-ico ico-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>
              <svg class="ctrl-ico ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
              <svg class="ctrl-ico ico-next" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>
              <span class="ctrl-tool-label">PAUSE</span>
            </button>
          </div>
        </div>
      </div>
      <div class="ctrl" data-lesson="score">
        ${ctrlDemo("score")}
        <div class="ctrl-body">
          <span class="ctrl-key">SCORE</span>
          <p class="ctrl-txt">Hit props hard. Consecutive solid hits in a short window build a combo multiplier; new objects and named chains pay bonuses, and bombs and vehicle drags add more.</p>
          <div class="ctrl-tools" role="group" aria-label="Score demonstration controls">
            <button class="ctrl-tool ctrl-replay" type="button" data-ctrl-replay="score" aria-label="Replay Score demonstration">
              <svg class="ctrl-ico ico-replay" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12a7.2 7.2 0 1 0 2.2-5.2"/><path d="M4.4 4.6v4.2h4.2"/></svg>
              <svg class="ctrl-ico ico-prev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>
              <span class="ctrl-tool-label">REPLAY</span>
            </button>
            <button class="ctrl-tool ctrl-toggle" type="button" data-ctrl-toggle="score" aria-pressed="false" aria-label="Pause Score demonstration">
              <svg class="ctrl-ico ico-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>
              <svg class="ctrl-ico ico-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>
              <svg class="ctrl-ico ico-next" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>
              <span class="ctrl-tool-label">PAUSE</span>
            </button>
          </div>
        </div>
      </div>
      <div class="ctrl-extra" aria-label="Pause, retry and replay controls">
        <span class="ctrl-key">PAUSE AND RETRY</span>
        <p class="ctrl-txt">Tap PAUSE at the top left to freeze the run. The camera stops where it is and no drag moves it. Tap RESUME to carry on. Tap RETRY at the top left or on the results card to send the flyer back to the sling. Everything you hit or broke stays where it is, and rides keep moving. RESTART LEVEL, in the pause card, rebuilds the whole level.</p>
        <span class="ctrl-key">REPLAY</span>
        <p class="ctrl-txt">Open the pause card and tap REPLAY THIS RUN, or tap WATCH REPLAY on the results card. In the replay: drag to orbit, pinch or scroll to zoom, use two fingers to pan, and tap the scene to send the camera there. On a keyboard: Space plays or pauses, Left and Right step, R restarts the clip, Escape leaves, and WASD with Q and E flies the free camera.</p>
      </div>
    </div>
    <div class="screen-foot-spacer" aria-hidden="true"></div>
  </section>

    <section class="screen challenges" data-screen="challenges">
    <header class="chal-hero">
      <div class="chal-hero-top">
        <button class="screen-back" type="button" data-back aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <div class="chal-hero-actions">
          <button class="chal-howto" type="button" data-chal-guide aria-haspopup="dialog">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.2"/><path d="M9.3 9.4a2.8 2.8 0 1 1 4.5 2.3c-.9.6-1.8 1.2-1.8 2.4"/><circle cx="12" cy="17.2" r="1.15" fill="currentColor" stroke="none"/></svg>
            <span>HOW TO PLAY</span>
          </button>
          <button class="wallet-chip compact" id="chal-wallet" type="button" data-store aria-label="Get more Ouch Bucks">
            <i class="note" aria-hidden="true"></i><b class="wallet-amount">0</b><span class="wallet-label">OUCH BUCKS</span><span class="wallet-plus" aria-hidden="true">+</span>
          </button>
        </div>
      </div>
      <div class="chal-hero-title">
        <span class="chal-hero-ouch">CHALLENGE</span>
        <span class="chal-hero-chal">ARENA</span>
      </div>
      <p class="chal-hero-sub">Complete challenges. Earn Ouch Bucks. Prove your skills!</p>
    </header>

    <nav class="chal-tabs" role="tablist" aria-label="Challenge sections">
      <button class="chal-tab is-on" type="button" role="tab" aria-selected="true" data-chal-tab="games">MINI-GAMES<b id="chal-tab-games">0/15</b></button>
      <button class="chal-tab" type="button" role="tab" aria-selected="false" data-chal-tab="missions">MISSIONS<b id="chal-tab-missions">0/18</b></button>
      <button class="chal-tab" type="button" role="tab" aria-selected="false" data-chal-tab="rotating">WEEKLY<b id="chal-tab-rotating">3</b></button>
      <button class="chal-tab" type="button" role="tab" aria-selected="false" data-chal-tab="awards">TROPHIES<b id="chal-tab-awards">0/45</b></button>
    </nav>

    <div id="chal-body" class="chal-body"></div>
    <div class="screen-foot-spacer" aria-hidden="true"></div>
  </section>

  <!-- The challenge guide: the rules of the whole system, in the order a new
       player meets them. Every number here is the number the game checks: the
       medal payouts, the cup gates and the mode scoring come from the mode
       files, not from a guess. Back returns to the hub. -->
  <section class="screen chal-guide" data-screen="challenges-guide">
    <header class="screen-head">
      <div class="screen-head-top">
        <button class="screen-back" type="button" data-back aria-label="Back to Challenge Arena">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
        </button>
        <span class="kicker">CHALLENGE ARENA</span>
      </div>
      <h2>HOW TO PLAY</h2>
      <p class="cg-intro">Fifteen mini-games in four cups. Each one is a single run on a real level, with the real sling. Pull, aim, let go, and beat the medal target before the clock or your throws run out.</p>
    </header>

    <div class="cg-body">
      <section class="cg-sec">
        <h3 class="cg-head"><span class="cg-ico cg-ico-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 4.6c0-.9 1-1.4 1.7-.9l9.1 6.7c.6.4.6 1.3 0 1.8l-9.1 6.7c-.7.5-1.7 0-1.7-.9V4.6z" fill="currentColor"/></svg></span>What a challenge is</h3>
        <p>A challenge is one try at one mini-game. You play it on a real level &mdash; the street, the water park or the theme park &mdash; with the normal sling.</p>
        <ul class="cg-list">
          <li>Drag anywhere to pull the sling. The further you pull, the harder the throw.</li>
          <li>Pull left or right as you drag to aim. In the air, drag to steer the body.</li>
          <li>Let go to launch. The clock starts on that first release, not before.</li>
        </ul>
      </section>

      <section class="cg-sec">
        <h3 class="cg-head"><span class="cg-ico cg-ico-cup" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.6h10V9a5 5 0 0 1-10 0V3.6z"/><path d="M7 5.2H3.9v1.6A3.2 3.2 0 0 0 7 10M17 5.2h3.1v1.6A3.2 3.2 0 0 1 17 10"/><path d="M12 14.1v3.6M8.8 20.6h6.4M10.2 17.7h3.6"/></svg></span>The four cups</h3>
        <p>The games are grouped in cups. A cup opens when you hold enough medals across all the games before it.</p>
        <div class="cg-cups">
          <div class="cg-cup"><b>STREET MAYHEM</b><span>Urban Jungle</span><em>OPEN NOW</em></div>
          <div class="cg-cup"><b>SPLASH MAYHEM</b><span>Splash World</span><em>3 MEDALS</em></div>
          <div class="cg-cup"><b>TOTAL MAYHEM</b><span>Both worlds</span><em>6 MEDALS</em></div>
          <div class="cg-cup"><b>PARK MAYHEM</b><span>Theme park</span><em>9 MEDALS</em></div>
        </div>
        <p>Clear every game in a cup and it pays <b>+${formatBucks(CUP_BONUS)} Ouch Bucks</b> once.</p>
        <p><b>One credit rule:</b> a challenge run counts only in the Challenge Arena. Events inside a run never add to Daily &amp; Legendary Challenges, Stats or the free-play trophies.</p>
      </section>

      <section class="cg-sec">
        <h3 class="cg-head"><span class="cg-ico cg-ico-target" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg></span>How each game scores</h3>
        <p>Every game uses one of these scoring rules. The card tells you which one you are playing.</p>
        <div class="cg-modes">
          <div class="cg-mode">
            <b>BOWLING</b><span class="cg-where">Human Bowling &middot; Carnival Bowling</span>
            <p>Your body is the ball. Three frames, two balls a frame, six throws.</p><ul><li>Strike: 10 points. Each strike in a row adds 5.</li><li>Spare: 13 points.</li><li>Open frame: the pins you knocked.</li></ul>
          </div>
          <div class="cg-mode">
            <b>TARGETS</b><span class="cg-where">Target Hunt &middot; Deck Dash</span>
            <p>Knock the panels flat. Some are easy to see, some are hidden, some are on a bystander.</p><ul><li>Plain 100, hidden 300, bonus 500, bystander 600.</li><li>The multiplier adds 0.5 every 4 hits, up to &times;3.</li></ul>
          </div>
          <div class="cg-mode">
            <b>BARRELS</b><span class="cg-where">Explosive Frenzy</span>
            <p>Set off the ring of barrels. A chain beats a single blast.</p><ul><li>Blast: 120 points, +60 for every extra link in the chain.</li><li>Every prop you wreck pays 40.</li></ul>
          </div>
          <div class="cg-mode">
            <b>BUMPERS</b><span class="cg-where">Human Pinball</span>
            <p>Bounce off the bumpers and finish on the painted bonus zone.</p><ul><li>Bumper: 250 points. Another one within 3 seconds adds 0.5 to the multiplier, up to &times;4.</li><li>Bonus zone: +800. Bounce: +250, for the first 8.</li></ul>
          </div>
          <div class="cg-mode">
            <b>BUOYS</b><span class="cg-where">Wave Rider</span>
            <p>Swim the four floating buoys in the pool.</p><ul><li>400 points a buoy, +200 more when it is the next one in the lap.</li><li>Finish the lap and the time you did not use pays 25 a second.</li></ul>
          </div>
          <div class="cg-mode">
            <b>GATES</b><span class="cg-where">Airborne Assault &middot; Ferris Launch</span>
            <p>Thread the rings in the air, then land in the zone.</p><ul><li>Rings pay 500, 800 and 1,200 in the order they are laid out.</li><li>Landing zone +800. Bounce +250, for the first 8.</li><li>Distance past 35 m pays 6 points a metre, once.</li></ul>
          </div>
          <div class="cg-mode">
            <b>BULLSEYE</b><span class="cg-where">Splash Bullseye &middot; Teacup Landing</span>
            <p>Land as close to the ring centre as you can. This one scores low, not high.</p><ul><li>Your result is the distance in metres. 6 m is bronze, 3.5 m is silver, 1.8 m is gold.</li><li>A landing on the deck or the rim does not count.</li></ul>
          </div>
          <div class="cg-mode">
            <b>CANNONBALL</b><span class="cg-where">Cannonball</span>
            <p>Hit the water hard. Only the speed at entry is judged.</p><ul><li>Bronze 8 m/s, silver 10.5 m/s, gold 13 m/s.</li><li>Fall from high and go in flat or feet first.</li></ul>
          </div>
          <div class="cg-mode">
            <b>WRECKAGE</b><span class="cg-where">Demolition Derby &middot; Park Rampage &middot; Castle Demolition</span>
            <p>One throw, one clock, one score. Everything you break pays.</p><ul><li>Props, shops, roof tiles and bystanders all count.</li><li>Pick a line before you pull: the best score comes from one long run of damage.</li></ul>
          </div>
        </div>
      </section>

      <section class="cg-sec">
        <h3 class="cg-head"><span class="cg-ico cg-ico-medal" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2.6l2.8 5.7 6.3.9-4.6 4.4 1.1 6.3L12 16.9 6.4 19.9l1.1-6.3L2.9 9.2l6.3-.9L12 2.6z" fill="currentColor"/></svg></span>Medals and scoring</h3>
        <ul class="cg-list">
          <li>Every game has three targets: <b>BRONZE</b>, <b>SILVER</b> and <b>GOLD</b>. The card shows all three.</li>
          <li>Beat a target and you hold that medal. A better run replaces your best value, and your best is kept on this device.</li>
          <li>Each game counts three medals, so the shelf holds 45.</li>
        </ul>
      </section>

      <section class="cg-sec">
        <h3 class="cg-head"><span class="cg-ico cg-ico-bucks" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2.6" y="6.4" width="18.8" height="11.2" rx="2.2"/><circle cx="12" cy="12" r="3.1"/></svg></span>Ouch Bucks</h3>
        <p>The balance at the top of this screen is yours to spend in the store. This is what pays:</p>
        <table class="cg-table">
          <tbody>
            <tr><td>Bronze medal</td><td>+${MEDALS[0].amount}</td></tr>
            <tr><td>Silver medal</td><td>+${MEDALS[1].amount}</td></tr>
            <tr><td>Gold medal</td><td>+${MEDALS[2].amount}</td></tr>
            <tr><td>Every game in a cup cleared</td><td>+${formatBucks(CUP_BONUS)}</td></tr>
            <tr><td>Today's pick, today only</td><td>+${FEATURED_BONUS}</td></tr>
            <tr><td>This week's pick</td><td>+${rotationSlots()[1].bonus}</td></tr>
            <tr><td>This month's pick</td><td>+${formatBucks(rotationSlots()[2].bonus)}</td></tr>
            <tr><td>Missions</td><td>+${Math.min(...MISSIONS.map((m) => m.reward))} to +${Math.max(...MISSIONS.map((m) => m.reward))}</td></tr>
            <tr><td>Trophies</td><td>+${Math.min(...ACHIEVEMENTS.map((a) => a.reward))} to +${formatBucks(Math.max(...ACHIEVEMENTS.map((a) => a.reward)))}</td></tr>
          </tbody>
        </table>
        <p>Every medal, mission and trophy pays once. Play the same game again and the money is already banked; only your best value can improve.</p>
      </section>

      <section class="cg-sec">
        <h3 class="cg-head"><span class="cg-ico cg-ico-time" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.2 2"/></svg></span>Time, throws and difficulty</h3>
        <ul class="cg-list">
          <li>The card shows the clock and the number of throws. The run ends when the throws are used or the clock reaches zero.</li>
          <li>The <b>EASY</b>, <b>MEDIUM</b>, <b>HARD</b> and <b>BRUTAL</b> tags in the corner of each card tell you how wide the three medal targets are. They are a guide, not a gate: every open game can be played at any time.</li>
          <li>Cups are the only things that lock, and medals are the only key.</li>
        </ul>
      </section>

      <section class="cg-sec">
        <h3 class="cg-head"><span class="cg-ico cg-ico-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 12a8.2 8.2 0 1 1-2.6-6"/><path d="M20.4 3.4v5.2h-5.2"/></svg></span>Replay and progress</h3>
        <ul class="cg-list">
          <li>You can replay any game as often as you like. It costs nothing.</li>
          <li>On the result card, <b>TRY AGAIN</b> starts the same game and <b>CHALLENGE ARENA</b> goes back to the list.</li>
          <li>Each card keeps your best value, the medals you hold and the next target.</li>
          <li>The tabs track the rest: <b>MINI-GAMES</b> for the cups, <b>MISSIONS</b> for the one-shot goals, <b>WEEKLY</b> for the three rotating picks, and <b>TROPHIES</b> for everything you have earned outside a single run.</li>
          <li>Every featured pick is drawn from a cup you have opened, so you can play it straight away. Each pick pays its bonus once per period.</li>
        </ul>
      </section>

      <section class="cg-sec cg-sec-end">
        <h3 class="cg-head"><span class="cg-ico cg-ico-cup" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></span>How to get back</h3>
        <p>The arrow at the top left returns to the main menu. From a run, open the pause card and choose <b>CHALLENGE ARENA</b> to come back here.</p>
        <button class="cg-back-bottom" type="button" data-back>BACK TO CHALLENGE ARENA</button>
      </section>
    </div>
  </section>

  <div id="chal-results" class="chal-results hidden" role="dialog" aria-modal="true" aria-labelledby="cres-title">
    <div class="chal-sheet">
      <div id="cres-cup" class="chal-kicker">STREET MAYHEM</div>
      <div id="cres-title" class="chal-title">HUMAN BOWLING</div>
      <div id="cres-medal" class="chal-medal-pill">LOSE · NO MEDAL</div>
      <div id="cres-reason" class="chal-reason">SETTLED</div>
      <div class="chal-score">
        <b id="cres-value">0</b><span id="cres-unit">PTS</span>
      </div>
      <div id="cres-goal" class="chal-goal-line">SCORE 20 PTS</div>
      <div id="cres-pts" class="chal-pts-note"></div>
      <div id="cres-pips" class="chal-pip-row"></div>
      <div id="cres-best" class="chal-best">BEST 0 PINS</div>
      <div id="cres-breakdown" class="chal-breakdown"></div>
      <div id="cres-lines" class="chal-lines"></div>
      <div id="cres-unlocks" class="chal-unlocks hidden"></div>
      <div id="cres-reward" class="chal-reward hidden"></div>
      <div class="chal-actions">
        <button id="cres-retry" class="chal-btn primary" type="button" data-chal-retry>TRY AGAIN</button>
        <button id="cres-next" class="chal-btn" type="button" data-chal-next>NEXT CHALLENGE</button>
        <button id="cres-exit" class="chal-btn" type="button" data-chal-exit>CHALLENGE ARENA</button>
      </div>
    </div>
  </div>

  <section class="screen pause" data-screen="pause" aria-labelledby="pause-title">
    <div class="pause-card" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <header class="pause-head">
        <div class="title-logo pause-logo" role="img" aria-label="OUCH"><span class="n n1">O</span><span class="n n2">U</span><span class="n n3">C</span><span class="n n4">H</span></div>
        <div class="pause-heading-group">
          <span class="pause-kicker">TAKE A BREATH</span>
          <h2 class="pause-heading" id="pause-title">PAUSED</h2>
        </div>
        <button class="mute-btn pause-mute" type="button" aria-pressed="false" aria-label="Mute all sound" title="All sound: same switch as Options">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 9.4h3.3L12 5.4v13.2L7.3 14.6H4z" fill="currentColor" stroke="none"/>
            <path class="wave" d="M15.3 8.7a4.5 4.5 0 0 1 0 6.6M17.9 6.2a8 8 0 0 1 0 11.6"/>
            <path class="slash" d="M15.4 9.1l5.2 5.8M20.6 9.1l-5.2 5.8"/>
          </svg>
          <span class="mute-state" aria-hidden="true">ON</span>
        </button>
      </header>

      <div class="pause-actions">
        <div class="pause-primary">
          <button class="tbtn pause-btn pause-btn-resume tbtn-play" type="button" data-pause="resume">
            <span class="tbtn-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 4.6c0-.9 1-1.4 1.7-.9l9.1 6.7c.6.4.6 1.3 0 1.8l-9.1 6.7c-.7.5-1.7 0-1.7-.9V4.6z" fill="currentColor"/></svg></span>
            <span class="pause-btn-copy"><span class="tbtn-label">RESUME</span><span class="pause-btn-sub">Back to the run</span></span>
            <span class="tbtn-go" aria-hidden="true">›</span>
          </button>

          <button class="tbtn pause-btn pause-btn-quit tbtn-grey" type="button" data-pause="quit" aria-label="Quit to the main menu">
            <span class="tbtn-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4.6H5.6A1.6 1.6 0 0 0 4 6.2v11.6a1.6 1.6 0 0 0 1.6 1.6H14"/><path d="M10.4 12h9.2M16 8.4l3.6 3.6-3.6 3.6"/></svg></span>
            <span class="pause-btn-copy"><span class="tbtn-label">QUIT TO MENU</span><span class="pause-btn-sub">Lose this run</span></span>
            <span class="tbtn-go" aria-hidden="true">›</span>
          </button>
        </div>

        <div class="pause-grid">
          <button class="tbtn pause-btn pause-btn-replay tbtn-pink" type="button" data-pause="replay" aria-describedby="pause-replay-reason">
            <span class="tbtn-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="2.9" y="4.6" width="18.2" height="14.8" rx="2.6"/><path d="M10.1 9.1v5.8l4.8-2.9-4.8-2.9z" fill="currentColor" stroke="none"/></svg></span>
            <span class="pause-btn-copy"><span class="tbtn-label">REPLAY THIS RUN</span><span class="pause-btn-sub" id="pause-replay-reason">LAUNCH FIRST</span></span>
            <span class="tbtn-go" aria-hidden="true">›</span>
          </button>

          <button class="tbtn pause-btn tbtn-orange" type="button" data-pause="restart" aria-label="Restart level: reset score, props, people and vehicles">
            <span class="tbtn-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 12a8.2 8.2 0 1 1-2.6-6"/><path d="M20.4 3.4v5.2h-5.2"/></svg></span>
            <span class="pause-btn-copy"><span class="tbtn-label">RESTART LEVEL</span><span class="pause-btn-sub">Reset this map</span></span>
            <span class="tbtn-go" aria-hidden="true">›</span>
          </button>

          <button class="tbtn pause-btn tbtn-teal" type="button" data-pause="hints">
            <span class="tbtn-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><g transform="rotate(-35 12 12)"><rect x="2.4" y="8.3" width="19.2" height="7.4" rx="3.7"/><rect x="9.3" y="8.3" width="5.4" height="7.4" fill="currentColor" opacity="0.22"/><circle cx="6.5" cy="11" r="0.85" fill="currentColor"/><circle cx="9" cy="11" r="0.85" fill="currentColor"/><circle cx="6.5" cy="13" r="0.85" fill="currentColor"/><circle cx="9" cy="13" r="0.85" fill="currentColor"/><circle cx="15" cy="11" r="0.85" fill="currentColor"/><circle cx="17.5" cy="11" r="0.85" fill="currentColor"/><circle cx="15" cy="13" r="0.85" fill="currentColor"/><circle cx="17.5" cy="13" r="0.85" fill="currentColor"/></g></svg></span>
            <span class="pause-btn-copy"><span class="tbtn-label">HOW TO PLAY</span><span class="pause-btn-sub">Controls</span></span>
            <span class="tbtn-go" aria-hidden="true">›</span>
          </button>

          <button class="tbtn pause-btn tbtn-blue" type="button" data-pause="challenges">
            <span class="tbtn-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.6h10V9a5 5 0 0 1-10 0V3.6z"/><path d="M7 5.2H3.9v1.6A3.2 3.2 0 0 0 7 10M17 5.2h3.1v1.6A3.2 3.2 0 0 1 17 10"/><path d="M12 14.1v3.6M8.8 20.6h6.4M10.2 17.7h3.6"/></svg></span>
            <span class="pause-btn-copy"><span class="tbtn-label">CHALLENGE ARENA</span><span class="pause-btn-sub">Open the hub</span></span>
            <span class="tbtn-go" aria-hidden="true">›</span>
          </button>
        </div>
      </div>

      <p class="pause-note" id="pause-note" aria-live="polite">RESTART RESETS THIS MAP AND YOUR SCORE</p>
    </div>

    <div class="pause-confirm hidden" id="pause-confirm" role="alertdialog" aria-modal="true" aria-labelledby="pause-confirm-title" aria-describedby="pause-confirm-text" aria-hidden="true">
      <div class="pause-confirm-card">
        <span class="pause-confirm-kicker" id="pause-confirm-kicker">END THIS RUN?</span>
        <h3 class="pause-confirm-title" id="pause-confirm-title">RESTART LEVEL?</h3>
        <p class="pause-confirm-text" id="pause-confirm-text">This ends your current run on this map and resets the score, props, people and vehicles.</p>
        <div class="pause-confirm-actions">
          <button class="pause-confirm-btn ghost" id="pause-confirm-cancel" type="button">KEEP PLAYING</button>
          <button class="pause-confirm-btn danger" id="pause-confirm-yes" type="button">RESTART LEVEL</button>
        </div>
      </div>
    </div>
  </section>

  <!-- The credit roll: a full-screen cinema card, opened from the title. The
       text starts under the fold and rides up by itself, past the top edge, for
       the whole length of the card. A tap anywhere goes back to the menu, and a
       drag moves the credits. The music plays on through it. -->
  <div class="credits-roll hidden" id="credits-roll" role="dialog" aria-modal="true" aria-label="Credits">
    <button class="credits-roll-close" type="button" id="credits-roll-close" aria-label="Close the credits">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>

    <div class="credits-roll-view" id="credits-roll-view" tabindex="0" aria-label="Credit roll">
      <div class="credits-roll-body" id="credits-roll-body">
        <h1 class="cr-title">OUCH</h1>

        <p class="credits-role">Created and Developed by</p>
        <p class="cr-name">NOAH ALMEIDA</p>

        <h2 class="cr-section">MUSIC</h2>

        <div class="cr-track">
          <p class="cr-track-title">"Profiteers (Instrumental)"</p>
          <p class="cr-track-artist">Lemon Knife</p>
          <p class="cr-track-licence">Source: Free Music Archive · CC BY 4.0</p>
        </div>
        <div class="cr-track">
          <p class="cr-track-title">"Ship of Theseus"</p>
          <p class="cr-track-artist">Lemon Knife</p>
          <p class="cr-track-licence">Source: Free Music Archive · CC BY 4.0</p>
        </div>
        <div class="cr-track">
          <p class="cr-track-title">"Punk Rock Holiday"</p>
          <p class="cr-track-artist">Mr Smith</p>
          <p class="cr-track-licence">Source: Free Music Archive · CC BY 4.0</p>
        </div>
        <div class="cr-track">
          <p class="cr-track-title">"California Sunny Commercial Punk 'Beachside Rebels'"</p>
          <p class="cr-track-artist">Vlad Annenkov</p>
          <p class="cr-track-licence">Source: Free Music Archive · CC BY 4.0</p>
        </div>
        <div class="cr-track">
          <p class="cr-track-title">"Insatiable Human (Ser Humano es Insaciable)"</p>
          <p class="cr-track-artist">David J. Barrios</p>
          <p class="cr-track-licence">Source: Free Music Archive · CC BY 4.0</p>
        </div>
        <div class="cr-track">
          <p class="cr-track-title">"Johnny Silverhand (Instrumental)"</p>
          <p class="cr-track-artist">Franzi Kruth</p>
          <p class="cr-track-licence">Source: Free Music Archive · CC BY 4.0</p>
        </div>
        <div class="cr-track">
          <p class="cr-track-title">"Elizabeth (Instrumental)"</p>
          <p class="cr-track-artist">Franzi Kruth</p>
          <p class="cr-track-licence">Source: Free Music Archive · CC BY 4.0</p>
        </div>
        <div class="cr-track">
          <p class="cr-track-title">"Two Atomic Heroes (Instrumental)"</p>
          <p class="cr-track-artist">Lemon Knife</p>
          <p class="cr-track-licence">Source: Free Music Archive · CC BY 4.0</p>
        </div>
        <div class="cr-track">
          <p class="cr-track-title">"Clowning Around"</p>
          <p class="cr-track-artist">Shane Ivers</p>
          <p class="cr-track-licence">Source: Silverman Sound (silvermansound.com) · CC BY 4.0</p>
        </div>

        <p class="cr-licence">
          All music licensed under the Creative Commons<br />
          Attribution 4.0 International License<br />
          <a class="cr-link" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">creativecommons.org/licenses/by/4.0</a>
        </p>

        <p class="cr-thanks">Thanks for playing</p>
        <p class="cr-thanks-line">Thank you for playing my game.<br />Please enjoy it sincerely,<br />Noah Almeida.</p>
      </div>
    </div>

    <button class="credits-roll-back" type="button" id="credits-roll-back">Back</button>
  </div>

  <!-- Phase 25: one calm example player for the legendary shelf. It is a
       read-only demonstration: nothing here touches scores, progress or Bucks. -->
  <div class="legend-demo-modal hidden" id="legend-demo-modal" role="dialog" aria-modal="true" aria-labelledby="legend-demo-title" aria-hidden="true">
    <div class="legend-demo-backdrop" data-demo-close></div>
    <div class="legend-demo-card" role="document">
      <button class="legend-demo-close" type="button" data-demo-close aria-label="Close example">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <span class="legend-demo-kicker" id="legend-demo-kicker">LEGENDARY EXAMPLE</span>
      <h3 class="legend-demo-title" id="legend-demo-title"></h3>
      <p class="legend-demo-objective" id="legend-demo-objective"></p>
      <div class="legend-demo-stage" id="legend-demo-stage" aria-label="Muted gameplay example"></div>
      <div class="legend-demo-progress" id="legend-demo-progress" aria-hidden="true"><i></i></div>
      <p class="legend-demo-caption" id="legend-demo-caption" aria-live="polite"></p>
      <p class="legend-demo-instruction" id="legend-demo-instruction"></p>
      <div class="legend-demo-counter" id="legend-demo-counter" hidden></div>
      <div class="legend-demo-foot">
        <span class="legend-demo-provenance" id="legend-demo-provenance"></span>
        <button class="legend-demo-replay" type="button" id="legend-demo-replay">PLAY AGAIN</button>
      </div>
    </div>
  </div>
</div>
`;

/** A standing character group built from the ragdoll's own body parts. */
let flyerModelSerial = 0;
// Volume 2 props are loaded only for menu previews. If the hero GLB was
// already cached by gameplay (no prop), fetch the prop now and attach it.
function ensurePreviewProp(hero) {
  if (!hero || !hero.volumeTwoPreview || !isVolumeTwoFlyer(hero.id)) return;
  if (attachVolumeTwoProp(hero)) return;
  preloadVolumeTwoProp(hero.id).then((prop) => {
    if (!prop || !hero.volumeTwoPreview || hero._released) return;
    attachVolumeTwoProp(hero);
  }).catch(() => {});
}
function makeModel(parts, character = null) {
  const group = new THREE.Group();
  const spec = character || {};
  const id = character ? character.id : 'noah';
  const selection = flyerSelectionFor(character || { id: 'noah', name: 'NOAH', animation: 'noah', cue: { profile: 'casual', pitch: 1 } });
  const serial = ++flyerModelSerial;
  // Every flyer has a skinned hero GLB; the old builders stay as fallback.
  if (isSkinnedHeroReady(id)) {
    let built = null;
    try {
      built = buildSkinnedHero(parts, id, { preview: isVolumeTwoFlyer(id) });
    } catch (err) {
      built = null;
    }
    if (built && built.userData && built.userData.skinned) {
      const hero = built.userData.skinned;
      ensurePreviewProp(hero);
      group.add(hero.root);
      group.position.y = 0.86;
      group.userData.frontYaw = -0.52;
      group.userData.parts = new Map();
      group.userData.skinned = hero;
      group.userData.glow = [];
      stampFlyerSelection(group, selection, { serial, modelId: hero.id, modelKind: 'skinned', skinnedId: hero.id });
      return group;
    }
  }
  const built = (!character || character.id === 'noah')
    ? buildNoah(parts, { menuPreview: true })
    : buildFlyer(parts, character, { menuPreview: true });
  if (spec.costume && character && character.id !== 'noah') dressCharacter(built, spec);
  flattenCharacter(built);
  const map = new Map();
  for (const [name, mesh] of built) {
    const part = parts.find((p) => p.name === name);
    if (!part) continue;
    mesh.position.set(part.home.x, part.home.y, part.home.z);
    mesh.userData.home = part.home;
    mesh.userData.half = part.half;
    group.add(mesh);
    map.set(name, mesh);
  }
  group.position.y = 0.86;
  // Every playable flyer now uses the anatomy-first +Z model. The roster
  // choreography keeps the same three-quarter base yaw for all of them.
  group.userData.frontYaw = -0.52;
  group.userData.parts = map;
  const glow = [];
  group.traverse((o) => { if (o.userData && o.userData.glow) glow.push(o); });
  group.userData.glow = glow;
  stampFlyerSelection(group, selection, { serial, modelId: `fallback:${id}`, modelKind: 'fallback', skinnedId: null });
  return group;
}

/**
 * The bundle illustrations: coins for the small tiers, a heap for the big one,
 * a vault for the top. Drawn in SVG so they stay crisp at any size and cost
 * nothing to load — the store ships no image files.
 */
/**
 * The levels on the picker. There is one real street in the game; the carousel
 * is built for more, so a new level is one object and a photo, no layout work.
 * `photo` is a real in-game capture of the finished level.
 */
export const LEVELS = [
  {
    id: 'downtown',
    name: 'URBAN JUNGLE',
    tag: 'STREET',
    accent: '#ffb02e',
    emblem: 'city',
    focus: '50% 50%',
    focusWide: '50% 60%',
    focusShort: '50% 48%',
    blurb: 'Crates, shopfronts and an elevated train, all in one block.',
    photo: './levels/downtown.jpg?v=6',
    hints: [
      'The pawn shop, the diner and the pizza place all have chimneys. Drop in one and it fires you into the sky.',
      'Hit the elevated train hard enough and the whole thing comes off the rails. It builds a big combo.',
      'The hotel roof has a pool up there. Go for a dip — and mind the firework floating in it.',
      'Glass pays better than wood. Aim straight through a shop window.',
      'The news chopper does not like being hit. Aim high and it comes down in pieces.',
      'Land on a dumpster lid and it flips. Free points for no effort.',
      'Chain three different things in one flight. The multiplier is where the score hides.',
      'There is a propane tank on the street. It takes the whole corner with it.',
      'Pull back further than feels safe. The sling still has more in it.',
      'Steer in the air. Drag left or right mid-flight to line up a second hit.',
      'The wrecking ball swings on its own. Time your launch so it meets you halfway.',
      'Every different thing you wreck pays more than the same thing twice.',
      'Tap while you are down to lunge. It costs one Ouch, so spend it well.',
      'Hold still in the air, then drag to look around the street.',
      'The replay studio keeps your last launch. Watch it and find the hit you missed.',
      'Daily challenges pay Ouch Bucks. Check them on the title screen first.',
      'Aim for the middle of a crowd. Bodies knock each other over.',
      'The elevated train runs on its own schedule. Wait for it, then hit the track.',
      'The construction site at the east end is the newest block. The crane is its tallest part.',
      'A flat shot keeps its speed. A high shot trades speed for height.',
      'The fountain in the plaza is a soft landing. The pavement beside it is not.',
      'Score comes from distance, impact and variety. All three at once is a big launch.',
      'Billboards are light. They come down on the first good hit.',
      'Cars count as vehicles. A car hit is worth more than a crate.',
      'The hotel roof is high. A body that lands there has a long way to fall.',
      'A small drag after the release is enough to change where you land.',
    ],
  },
  {
    id: 'waterpark',
    name: 'SPLASH WORLD',
    tag: 'WATER PARK',
    accent: '#37b6e8',
    emblem: 'water',
    focus: '50% 50%',
    focusWide: '50% 50%',
    focusShort: '50% 52%',
    blurb: 'Slide towers, a lazy river and a wave pool that never stops.',
    photo: './levels/waterpark.jpg?v=6',
    hints: [
      'The geysers on the splash pad throw you straight up. Land on one and hold on.',
      'Both towers have flumes. Drop onto a chute and you slide all the way into the pool.',
      'The giant bucket tips over every few seconds. Get under it before it does.',
      'Beach balls and pool rings float. Knock a whole rack of them into the wave pool.',
      'The lazy river carries anything in it downstream. Ride it to the far end.',
      'There are two chlorine barrels in the maintenance corner. Hit the first and it takes the second with it.',
      'The food court kiosks are a long way out. That is what the longest pull is for.',
      'Slide chutes are slick: once you are on one, you keep going.',
      'Water parks are full of witnesses. The queue at the snack shack is worth points.',
      'Aim high over the towers and come down on the far pool. It is a long way to the fence.',
      'The two air vents are joined. Drop into one and it fires you out of the other, right across the park.',
      'Speed going into an air vent becomes speed coming out. Arrive hot and you clear half the map.',
      'A full trip through the vents is worth more than any single hit. It also counts towards challenges.',
      'The lazy river is a loop. Drop in anywhere and it carries you past every slide.',
      'The river runs fastest through the tight bends. Keep to the middle of the channel and it slings you round.',
      'Slide rides score on the way in and again on the way out. The tall tower pays the most.',
      'The bowl upstairs spins you twice and then flushes. Line up the drop and enjoy the ride down.',
      'The tipping bucket fills on a timer. Stand under the lip of it, not beside it.',
      'Flume, vent and river rides all count towards the Daily & Legendary Challenges.',
      'Water slows a body down. Land on the deck if you want to keep rolling.',
      'The tall slide tower is the highest thing here. Start there for the longest ride.',
      'Beach balls are light. One good hit sends a whole rack flying.',
      'Chlorine barrels are heavy. They roll further than they look.',
      'Every slide has a run-out at the bottom. Aim past the end, not at it.',
      'The snack shack queue is the densest crowd in the park.',
      'The wave pool has a sand beach at the far end. Aim for the sand.',
      'The geysers fire on a cycle. Watch one before you jump on it.',
      'The park fence is low. A body that clears it is put back inside.',
      'Tap while you are down to lunge. It costs one Ouch, so spend it well.',
      'Every different thing you wreck pays more than the same thing twice.',
      'A flat shot keeps its speed. A high shot trades speed for height.',
      'Hold still in the air, then drag to look around the park.',
      'The replay studio keeps your last launch. Watch it and find the hit you missed.',
      'Daily challenges pay Ouch Bucks. Check them on the title screen first.',
      'Score comes from distance, impact and variety. All three at once is a big launch.',
    ],
  },
  // The third level: a full amusement park behind one gate. The castle closes
  // the boulevard, two coasters loop the rides, and the midway runs the length
  // of a park that is wider than the street and the water park together.
  {
    id: 'themepark',
    name: 'THEME PARK',
    tag: 'THEME PARK',
    accent: '#ff9f43',
    emblem: 'ride',
    focus: '68% 50%',
    focusWide: '40% 30%',
    focusShort: '40% 46%',
    blurb: 'A moonlit castle, a looping coaster and a midway full of lights.',
    // the version tag makes every player fetch the new in-game shot instead of
    // the old picture a browser may still hold under the same file name
    photo: './levels/themepark.jpg?v=6',
    // written against what the park actually has: the castle, the wheel, the
    // midway, the fountain and the rides. No stall is breakable yet and nothing
    // here turns, so no hint promises either.
    hints: [
      'The castle keep is the tallest roof in the park. Land on it and slide off the far side.',
      'The big wheel stands on four legs. Aim between them to reach the cabins.',
      'The midway stands are solid. Run along their roofs from one to the next.',
      'The fountain in the plaza has a statue plinth in the middle. It is a good landing pad.',
      'The swing tower stands clear of the tents. A long pull reaches it from the gate.',
      'The carousel is a wide drum. Its deck is easy to land on.',
      'The entrance arch is the first thing you see. Aim over it, not at it.',
      'The coaster track weaves through the whole park, looping over the lawns and out again. Follow it to every ride.',
      'The ticket booths by the gate are small. Small things still count.',
      'The fence is low. A body that clears it is put back inside.',
      'The balloon ride sits on the south side, past the carousel.',
      "The windmill's swings hang low. A flat shot reaches them.",
      'The castle gatehouse is lower than the keep. Start there and climb.',
      'The tents behind the midway are round. A body rolls off them.',
      'The park is one wide circle. Aim across it, past the fountain, for distance.',
      'Tap while you are down to lunge. It costs one Ouch, so spend it well.',
      'Every different thing you hit pays more than the same thing twice.',
      'A flat shot keeps its speed. A high shot trades speed for height.',
      'Hold still in the air, then drag to look around the park.',
      'The replay studio keeps your last launch. Watch it and find the hit you missed.',
      'Daily challenges pay Ouch Bucks. Check them on the title screen first.',
      'Score comes from distance, impact and variety. All three at once is a big launch.',
    ],
  },
];

// The store owns a level's name, tag, colour and artwork: the picker reads them
// from there, so a new photo or a renamed place is one edit, not two that can
// drift apart.
for (const level of LEVELS) {
  const product = levelProduct(level.id);
  if (!product) continue;
  level.name = product.name;
  level.tag = product.tag;
  level.accent = product.accent;
  level.photo = product.photo;
}

/**
 * What the picker says about one level: its access state, one badge and the
 * one action the CTA can take. Ownership, price and developer test access all
 * come from the store, so the picker never invents a purchase or a price.
 */
export function levelPickerState(level, access = levelAccess) {
  const product = levelProduct(level.id);
  const soon = level.comingSoon === true;
  const free = !!(product && product.free);
  const owned = !!access.owns(level.id);
  const test = !!product && !free && !owned && access.testAccess(level.id);
  const locked = !soon && !free && !!product && !access.canPlay(level.id);
  let state = free ? 'free' : 'locked';
  if (soon) state = 'soon';
  else if (owned) state = free ? 'free' : 'owned';
  else if (test) state = 'test';
  const badge = state === 'soon' ? 'COMING SOON'
    : state === 'free' ? 'FREE · INCLUDED'
      : state === 'owned' ? 'OWNED'
        : state === 'test' ? 'TEST ACCESS · FREE TO ENTER'
          : 'LOCKED';
  const price = product ? product.price : 0;
  const cta = soon ? 'COMING SOON' : locked ? `UNLOCK · ${formatBucks(price)}` : 'PLAY';
  return {
    product, soon, free, owned, test, locked, state, badge, price, cta,
    canPlay: !soon && !locked,
  };
}

// how many notes a bundle fans out, by tier: the bigger the pack, the taller
// the stack of money
const NOTES_PER_ART = { few: 2, handful: 2, pile: 3, heap: 3, vault: 3 };

export function createScreens({
  onPlay, onQuality, onBrightness, onSound, onMute, onBrandCue, getParts, onResume, onPauseReplay,
  onMusicVolume = null, onMenuMusic = null, onLiftMusic = null, music: musicApi = null,
  onRestartLevel, onQuit, pauseInfo = null, store = null, onPurchaseCue = null, onCharacterCue = null, onScreen = null,
  onPerformanceCue = null, onSignAudio = null, onTestSound = null,
  onChallenge = null, onChallengeRetry = null, onChallengeNext = null, onChallengeExit = null,
  onDailyLaunch = null, playBlocked = null,
}) {
  document.body.insertAdjacentHTML('beforeend', MARKUP);
  // The purchase sheet is a fixed overlay now that the gallery opens it too:
  // one shared dialog, outside a screen, instead of a second copy that could
  // drift from the roster's.
  // It stays inside the menu root so the delegated tap handling still reaches
  // its buttons, but outside every screen, so no scene can hide it.
  const sharedSheet = document.getElementById('roster-sheet');
  const menuRoot = document.getElementById('ui');
  if (sharedSheet && menuRoot) menuRoot.appendChild(sharedSheet);
  // The shop's confirm card is a fixed overlay as well. It sits beside the menu
  // root, not inside the scrolling store screen, so a shelf scrolled halfway
  // down can never carry its own dialog out of sight.
  const shopSheetNode = document.getElementById('shop-sheet');
  if (shopSheetNode && menuRoot) menuRoot.appendChild(shopSheetNode);
  // The shop's one-line answer is fixed to the viewport too: confirmed from the
  // bottom of a long shelf, the note has to be on screen where the player is.
  const shopToastNode = document.getElementById('shop-toast');
  if (shopToastNode && menuRoot) menuRoot.appendChild(shopToastNode);
  const root = document.getElementById('ui');
  const screens = [...root.querySelectorAll('.screen')];

  /* ---------------------------------------------- modal and purchase locks */

  let modalLock = null;
  // A press that began before a dialog closed must not click through onto the
  // screen the dialog uncovered. The guard is tied to that press, not to a
  // fixed time window: the very next fresh tap (a new pointerdown) is never
  // swallowed, so a fast second tap always works.
  let lastPressAt = 0;
  let modalGuardPressAt = 0;
  let modalGuardSetAt = 0;
  const MODAL_GUARD_SPAN = 600;
  const purchaseEvents = [];

  function modalGuardLeft() {
    if (!modalGuardPressAt || !lastPressAt || lastPressAt > modalGuardPressAt) return 0;
    return Math.max(0, Math.round(modalGuardSetAt + MODAL_GUARD_SPAN - performance.now()));
  }

  function recordPurchase(kind, id, name, spent, balance, source) {
    const event = { kind, id, name, spent, balance, source, at: Math.round(performance.now()) };
    purchaseEvents.push(event);
    if (purchaseEvents.length > 80) purchaseEvents.shift();
    if (onPurchaseCue) onPurchaseCue('unlock');
    return event;
  }

  function modalFocusable(dialog) {
    if (!dialog) return [];
    const selector = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    return [...dialog.querySelectorAll(selector)].filter((el) => {
      if (el.classList.contains('hidden') || el.closest('.hidden')) return false;
      return el.getClientRects().length > 0 || el === document.activeElement;
    });
  }

  /** A real modal: everything behind it is inert, focus is trapped and Escape cancels. */
  function openModalLock(dialog, onDismiss) {
    if (!dialog) return;
    if (modalLock && modalLock.dialog !== dialog) {
      const previous = modalLock;
      closeModalLock(previous.dialog);
      try { if (typeof previous.onDismiss === 'function') previous.onDismiss(); } catch (e) { /* already closed */ }
    }
    if (modalLock && modalLock.dialog === dialog) {
      modalLock.onDismiss = onDismiss;
      return;
    }
    const blocked = [];
    let node = dialog;
    while (node && node.parentElement) {
      const parent = node.parentElement;
      for (const sib of parent.children) {
        if (sib === node) continue;
        blocked.push({ el: sib, inert: !!sib.inert });
        try { sib.inert = true; } catch (e) { /* old browser */ }
      }
      node = parent;
    }
    modalLock = { dialog, blocked, onDismiss };
    dialog.dataset.modalOpen = '1';
  }

  function closeModalLock(dialog) {
    if (!modalLock || (dialog && modalLock.dialog !== dialog)) return false;
    const lock = modalLock;
    modalLock = null;
    for (const row of lock.blocked) {
      try { row.el.inert = row.inert; } catch (e) { /* old browser */ }
    }
    delete lock.dialog.dataset.modalOpen;
    modalGuardSetAt = performance.now();
    modalGuardPressAt = lastPressAt || modalGuardSetAt;
    return true;
  }

  document.addEventListener('keydown', (e) => {
    if (!modalLock) return;
    const dialog = modalLock.dialog;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (typeof modalLock.onDismiss === 'function') modalLock.onDismiss();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      const list = modalFocusable(dialog);
      if (!list.length) {
        try { dialog.focus({ preventScroll: true }); } catch (err) { /* no focus */ }
        return;
      }
      const at = list.indexOf(document.activeElement);
      if (e.shiftKey) list[at <= 0 ? list.length - 1 : at - 1].focus();
      else list[at < 0 || at === list.length - 1 ? 0 : at + 1].focus();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'Enter') {
      // keep keyboard activation on the focused modal button, never behind it
      if (!(e.target instanceof Element && dialog.contains(e.target))) e.stopPropagation();
    }
  }, true);
  // the wordmark hangs and can be grabbed: menu only, and it parks itself the
  // moment another screen takes over
  const neonSign = createNeonSign(root, { sound: onSignAudio });
  const reel = createTitleReel(root);
  // OUCH Radio: one wide shared bar with previous, centre and next. The centre
  // opens a short playlist drop-down (a sheet on a short or cramped screen); the
  // end controls skip once and never open the list.
  const musicDock = root.querySelector('#music-dock');
  const musicRow = root.querySelector('#music-row');
  const musicPill = root.querySelector('#music-pill');
  const musicPanel = root.querySelector('#music-panel');
  const musicBackdrop = root.querySelector('#music-panel-backdrop');
  const musicClose = root.querySelector('#music-close');
  const musicPillTitle = root.querySelector('#music-pill-title');
  const musicNowTitle = root.querySelector('#music-now-title');
  const musicNowArtist = root.querySelector('#music-now-artist');
  const musicMute = root.querySelector('#music-mute');
  const musicMuteLabel = root.querySelector('#music-mute-label');
  const musicList = root.querySelector('#music-list');
  const musicRows = [];
  const MUSIC_PANEL_HISTORY = 'ouchMusicPanel';

  let musicPaintedKey = '';
  let closeMusicPanel = () => {};
  const musicStateKey = (now) => `${now.index}|${now.muted ? 1 : 0}|${now.playing ? 1 : 0}`;

  function paintMusic() {
    if (!musicApi || typeof musicApi.now !== 'function') return;
    const now = musicApi.now();
    if (!now) return;
    musicPaintedKey = musicStateKey(now);
    if (musicPillTitle) {
      musicPillTitle.textContent = now.title;
      musicPillTitle.setAttribute('title', `${now.title} — ${now.artist}`);
    }
    if (musicNowTitle) musicNowTitle.textContent = now.title;
    if (musicNowArtist) musicNowArtist.textContent = now.artist;
    const stateWord = now.muted ? 'Muted' : (now.playing ? 'Playing' : 'Paused');
    if (musicPill) {
      // the equaliser moves only while a song is actually playing and audible
      musicPill.classList.toggle('is-playing', !!now.playing);
      musicPill.classList.toggle('is-muted', !!now.muted);
      musicPill.classList.toggle('is-paused', !now.playing);
      // the bar may truncate the title visually, but assistive tech gets it all
      const action = musicPill.classList.contains('is-open') ? 'Close playlist' : 'Open playlist';
      musicPill.setAttribute('aria-label', `OUCH Radio. ${now.title} by ${now.artist}. ${stateWord}. ${action}`);
    }
    if (musicMute) {
      musicMute.setAttribute('aria-pressed', now.muted ? 'true' : 'false');
      musicMute.setAttribute('aria-label', now.muted ? 'Unmute music' : 'Mute music');
      musicMute.classList.toggle('is-muted', !!now.muted);
    }
    if (musicMuteLabel) musicMuteLabel.textContent = now.muted ? 'UNMUTE MUSIC' : 'MUTE MUSIC';
    for (const row of musicRows) {
      const on = Number(row.dataset.track) === now.index;
      row.classList.toggle('is-on', on);
      if (on) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
    }
  }

  // A light poll is only a fallback: the audio owner notifies us at once when
  // a track ends, a skip lands or the app goes to the background.
  setInterval(() => {
    if (!musicApi || typeof musicApi.now !== 'function') return;
    const now = musicApi.now();
    if (!now || musicStateKey(now) === musicPaintedKey) return;
    paintMusic();
  }, 600);
  if (musicApi && typeof musicApi.subscribe === 'function') {
    musicApi.subscribe(paintMusic);
  }

  if (musicPill && musicPanel) {
    const panelIsOpen = () => !musicPanel.classList.contains('hidden');
    const historyHasPanel = () => !!(window.history.state && window.history.state[MUSIC_PANEL_HISTORY]);

    const placeMusicPanel = () => {
      if (!panelIsOpen() || !musicRow) return;
      // measure as a drop-down first; if it would leave the window, or the
      // window is simply short, turn it into a sheet over a dimmed backdrop
      musicPanel.classList.remove('is-sheet');
      if (musicBackdrop) musicBackdrop.classList.add('hidden');
      const vh = window.innerHeight || document.documentElement.clientHeight || 0;
      const rect = musicPanel.getBoundingClientRect();
      const sheet = vh < 620 || rect.bottom > vh - 8 || rect.top < 8;
      musicPanel.classList.toggle('is-sheet', sheet);
      musicPanel.setAttribute('aria-modal', String(sheet));
      if (musicBackdrop) musicBackdrop.classList.toggle('hidden', !sheet);
    };

    const setMusicOpen = (open, { fromHistory = false, focus = true } = {}) => {
      if (open === panelIsOpen()) {
        if (open) { paintMusic(); placeMusicPanel(); }
        return;
      }
      musicPanel.classList.toggle('hidden', !open);
      musicPanel.setAttribute('aria-hidden', open ? 'false' : 'true');
      if (musicPill) {
        musicPill.setAttribute('aria-expanded', open ? 'true' : 'false');
        musicPill.classList.toggle('is-open', open);
      }
      if (musicDock) musicDock.classList.toggle('is-open', open);
      paintMusic();
      if (open) {
        placeMusicPanel();
        if (!fromHistory && !historyHasPanel()) {
          try { window.history.pushState({ ...(window.history.state || {}), [MUSIC_PANEL_HISTORY]: true }, ''); } catch (e) { /* history unavailable */ }
        }
      } else {
        musicPanel.classList.remove('is-sheet');
        musicPanel.setAttribute('aria-modal', 'false');
        if (musicBackdrop) musicBackdrop.classList.add('hidden');
        if (!fromHistory && historyHasPanel()) {
          try { window.history.back(); } catch (e) { /* history unavailable */ }
        }
        if (focus && musicPill) {
          try { musicPill.focus({ preventScroll: true }); } catch (e) { /* focus unavailable */ }
        }
      }
    };
    closeMusicPanel = (opts = {}) => setMusicOpen(false, opts);

    musicPill.addEventListener('click', () => setMusicOpen(!panelIsOpen()));
    if (musicClose) musicClose.addEventListener('click', () => setMusicOpen(false));
    if (musicBackdrop) musicBackdrop.addEventListener('click', () => setMusicOpen(false));
    // a tap anywhere outside the radio folds the playlist away
    document.addEventListener('pointerdown', (e) => {
      if (panelIsOpen() && musicDock && !musicDock.contains(e.target)) setMusicOpen(false);
    });
    // Back closes the open playlist before it can leave the page; Escape does
    // the same for keyboard players.
    window.addEventListener('popstate', () => {
      if (state.current === 'title' && panelIsOpen() && !historyHasPanel()) {
        setMusicOpen(false, { fromHistory: true, focus: true });
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.current === 'title' && panelIsOpen()) {
        e.preventDefault();
        setMusicOpen(false);
      }
    });
    const onPanelViewport = () => { if (panelIsOpen()) placeMusicPanel(); };
    window.addEventListener('resize', onPanelViewport);
    window.addEventListener('orientationchange', onPanelViewport);
    if (window.visualViewport && window.visualViewport.addEventListener) {
      window.visualViewport.addEventListener('resize', onPanelViewport);
    }
    const titleScreen = root.querySelector('.screen[data-screen="title"]');
    if (titleScreen) titleScreen.addEventListener('scroll', onPanelViewport, { passive: true });

    // every song in the cycle gets a row: the full title wraps in the list, and
    // assistive tech gets the whole title and artist even if it ever wraps
    if (musicList && musicApi && Array.isArray(musicApi.tracks)) {
      musicApi.tracks.forEach((track, i) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'music-track';
        row.dataset.track = String(i);
        row.setAttribute('aria-label', `${track.title} by ${track.artist}`);
        const title = document.createElement('span');
        title.className = 'music-track-title';
        title.textContent = track.title;
        const by = document.createElement('span');
        by.className = 'music-track-by';
        by.textContent = track.artist;
        row.append(title, by);
        row.addEventListener('click', () => {
          if (musicApi.select) musicApi.select(i);
          paintMusic();
          // a chosen song folds the list; the bar shows it playing at once
          setMusicOpen(false);
        });
        musicList.appendChild(row);
        musicRows.push(row);
      });
    }
    // The end keys skip once and never open the list.
    const skipNext = root.querySelector('#music-skip-next');
    const skipPrev = root.querySelector('#music-skip-prev');
    const showSkip = (btn) => {
      if (!btn) return;
      btn.classList.add('is-hit');
      window.setTimeout(() => btn.classList.remove('is-hit'), 220);
    };
    if (skipNext) skipNext.addEventListener('click', () => {
      showSkip(skipNext);
      if (musicApi) musicApi.next();
      paintMusic();
    });
    if (skipPrev) skipPrev.addEventListener('click', () => {
      showSkip(skipPrev);
      if (musicApi) musicApi.prev();
      paintMusic();
    });
    if (musicMute) musicMute.addEventListener('click', () => {
      if (musicApi) musicApi.toggleMute();
      paintMusic();
    });
    paintMusic();
  }

  /* ---------------------------------------------------------- credit roll */
  // The credits button opens a roll, not a page. The text owns the scroll, so a
  // drag lands exactly where the finger goes. A press longer than a tap winds
  // it forward. Reaching the thanks stops it and offers the way back.
  const roll = root.querySelector('#credits-roll');
  const rollView = root.querySelector('#credits-roll-view');
  const rollBody = root.querySelector('#credits-roll-body');
  const rollClose = root.querySelector('#credits-roll-close');
  const rollBack = root.querySelector('#credits-roll-back');
  const rollOpenBtn = root.querySelector('#credits-open');
  const ROLL_SPEED = 68;        // pixels a second: a little quicker, still slow enough to read
  const ROLL_EXIT_MS = 240;     // the fade back to the menu
  const rollFade = !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let rollRaf = 0;
  let rollStop = 0;
  let rollLast = 0;
  let rollDone = false;
  let rollExitTimer = 0;

  /** Where the roll ends: at the last pixel of the card. The body carries more
   *  bottom padding than a screen, so at that point the whole roll has gone up
   *  past the top edge and the film has played out. */
  function rollTarget() {
    if (!rollView) return 0;
    return Math.max(0, rollView.scrollHeight - rollView.clientHeight);
  }

  /** Keep the roll inside its own card: no bounce above the first line or past the thanks. */
  function rollSet(top) {
    if (!rollView) return 0;
    const max = rollStop || rollTarget();
    const next = Math.max(0, Math.min(max, Number(top) || 0));
    rollView.scrollTop = next;
    return next;
  }

  function rollFinish() {
    if (rollDone || !roll) return;
    rollDone = true;
    if (rollView) rollSet(rollStop);
    roll.classList.add('is-done');
    cancelAnimationFrame(rollRaf);
    rollRaf = 0;
  }

  function rollTick(now) {
    rollRaf = 0;
    if (!rollView) return;
    const dt = Math.min(0.08, Math.max(0, (now - rollLast) / 1000));
    rollLast = now;
    if (!rollDone) {
      const next = rollSet(rollView.scrollTop + ROLL_SPEED * dt);
      if (next >= rollStop - 0.5) { rollFinish(); return; }
    }
    rollRaf = requestAnimationFrame(rollTick);
  }

  function rollStart() {
    if (!roll || !rollView) return;
    cancelAnimationFrame(rollRaf);
    clearTimeout(rollExitTimer);
    roll.classList.remove('hidden', 'is-done', 'is-closing');
    roll.setAttribute('aria-hidden', 'false');
    rollDone = false;
    rollView.scrollTop = 0;
    rollStop = 0;
    // one frame of layout first: the stop point depends on where the thanks lands
    rollRaf = requestAnimationFrame(() => {
      if (!rollView || roll.classList.contains('hidden')) return;
      rollStop = rollTarget();
      if (rollStop <= 0) { rollFinish(); return; }
      rollLast = performance.now();
      rollRaf = requestAnimationFrame(rollTick);
      if (rollClose) rollClose.focus({ preventScroll: true });
    });
  }

  /** Leave the roll: a short fade, then the card is gone and the menu is back. */
  function rollEnd() {
    if (!roll || roll.classList.contains('hidden') || roll.classList.contains('is-closing')) return;
    cancelAnimationFrame(rollRaf);
    rollRaf = 0;
    if (rollFade) {
      roll.classList.add('is-closing');
      clearTimeout(rollExitTimer);
      rollExitTimer = setTimeout(rollHide, ROLL_EXIT_MS);
      return;
    }
    rollHide();
  }

  function rollHide() {
    if (!roll) return;
    clearTimeout(rollExitTimer);
    roll.classList.add('hidden');
    roll.classList.remove('is-done', 'is-closing');
    roll.setAttribute('aria-hidden', 'true');
    if (rollOpenBtn && rollOpenBtn.focus) rollOpenBtn.focus({ preventScroll: true });
  }

  // A tap anywhere on the roll takes the player back to the menu. A drag is
  // still a drag — it moves the credits and does not close them — and the one
  // link in the card stays a link.
  if (rollView) {
    let tapLive = false;
    let tapScrub = false;
    let tapX = 0;
    let tapY = 0;
    let tapTop = 0;
    const resumeRoll = () => {
      if (!roll || roll.classList.contains('hidden')) return;
      if (rollDone) return;
      if (rollView.scrollTop >= rollStop - 0.5) { rollFinish(); return; }
      rollLast = performance.now();
      cancelAnimationFrame(rollRaf);
      rollRaf = requestAnimationFrame(rollTick);
    };
    rollView.addEventListener('pointerdown', (e) => {
      if (e.target.closest('a')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      tapLive = true;
      tapScrub = false;
      tapX = e.clientX;
      tapY = e.clientY;
      tapTop = rollView.scrollTop;
      // hold the roll still while the finger is down: the drag alone moves it
      cancelAnimationFrame(rollRaf);
      rollRaf = 0;
    });
    rollView.addEventListener('pointermove', (e) => {
      if (!tapLive) return;
      const dy = e.clientY - tapY;
      if (!tapScrub && Math.abs(dy) > 10) tapScrub = true;
      if (tapScrub) rollSet(tapTop - dy);
    });
    rollView.addEventListener('pointerup', () => {
      if (!tapLive) return;
      tapLive = false;
      if (!tapScrub) rollEnd();
      else resumeRoll();
    });
    rollView.addEventListener('pointercancel', () => {
      if (!tapLive) return;
      tapLive = false;
      if (tapScrub) resumeRoll();
    });
    // A native wheel or scrollbar drag must not carry the card past either end.
    rollView.addEventListener('scroll', () => {
      if (rollDone) return;
      const max = rollStop || rollTarget();
      if (rollView.scrollTop < 0) rollView.scrollTop = 0;
      else if (rollView.scrollTop > max) rollView.scrollTop = max;
    }, { passive: true });
  }

  if (rollOpenBtn) rollOpenBtn.addEventListener('click', rollStart);
  if (rollClose) rollClose.addEventListener('click', rollEnd);
  if (rollBack) rollBack.addEventListener('click', rollEnd);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && roll && !roll.classList.contains('hidden')) rollEnd();
  });
  window.addEventListener('resize', () => {
    if (!roll || roll.classList.contains('hidden') || rollDone) return;
    rollStop = rollTarget();
  });

  const state = { current: null, splashTimer: 0, spin: 0, dragging: false, lastX: 0 };
  let launchClock = 0;

  // Selection, animation and cue diagnostics shared by Gallery and Choose
  // Your Flyer. The cue callback is routed from one place so every surface
  // plays the current flyer's cue exactly once and stays quiet when muted.
  const flyerPreview = {
    serial: 0,
    cueLog: [],
    galleryLoad: { id: null, status: 'ready' },
    rosterLoad: { id: null, status: 'ready' },
  };

  function playFlyerCue(character, source = '') {
    if (!character || !onCharacterCue) return false;
    const selection = flyerSelectionFor(character);
    const entry = {
      id: character.id,
      profile: selection.cue.profile,
      pitch: selection.cue.pitch,
      source,
      at: Math.round(performance.now()),
    };
    flyerPreview.cueLog.push(entry);
    if (flyerPreview.cueLog.length > 200) flyerPreview.cueLog.shift();
    const accepted = onCharacterCue({ ...character, cue: { ...selection.cue } });
    entry.delivered = accepted !== false;
    return accepted !== false;
  }

  // Phase 3: one reusable performance controller, shared by Character Gallery
  // and Choose Your Flyer.  Sound and face markers come out here so cues never
  // double-fire: the controller itself refuses a second play() while running.
  const performanceCueLog = [];
  function routePerformanceCue(entry) {
    const row = { ...entry, at: Math.round(performance.now()) };
    performanceCueLog.push(row);
    if (performanceCueLog.length > 240) performanceCueLog.shift();
    if (onPerformanceCue && (row.type === 'sound' || row.type === 'silence')) {
      const accepted = row.type === 'silence'
        ? onPerformanceCue({ kind: '__stop__', id: row.id, source: row.source, reason: row.reason })
        : onPerformanceCue({ kind: row.kind, gain: row.gain ?? 1, id: row.id, t: row.t, source: row.source });
      row.delivered = accepted !== false;
    }
  }
  function ensurePerformance(model) {
    const hero = model && model.userData && model.userData.skinned;
    const id = hero && hero.id;
    if (!hero || !hasPerformance(id) || hero.volumeTwoPreview) return null;
    const existing = model.userData.performance;
    if (existing && existing.hero === hero && existing.id === id) return existing;
    const perf = createPerformanceController(hero, id, {
      onSound: (e) => routePerformanceCue({ type: 'sound', ...e }),
      onFaceCue: (e) => routePerformanceCue({ type: 'face', ...e }),
      onSilence: (e) => routePerformanceCue({ type: 'silence', ...e }),
    });
    perf.hero = hero;
    model.userData.performance = perf;
    return perf;
  }
  // Volume 2: the supplied flyerPreview controller plays the embedded Idle and
  // Showtime clips, drives the real Blink/BrowLift morphs and holds the menu
  // prop. It lives on the skinned hero so disposal releases its mixer and prop.
  function volumeTwoPreviewFor(model) {
    const hero = model && model.userData && model.userData.skinned;
    return hero && hero.volumeTwoPreview ? hero.volumeTwoPreview : null;
  }
  function startVolumeTwoAct(model, source = '') {
    const v2 = volumeTwoPreviewFor(model);
    if (!v2) return false;
    if (typeof source === 'string' && source.endsWith('-replay')) v2.reset();
    return v2.perform();
  }
  function performanceActing(model) {
    const perf = model && model.userData && model.userData.performance;
    return !!(perf && (perf.isPlaying() || perf.phase === 'settle'));
  }
  function paintPerformanceReplay(which, c) {
    const btn = document.getElementById(which === 'gallery' ? 'gallery-replay' : 'roster-replay');
    if (!btn) return;
    const show = !!(c && (hasPerformance(c.id) || isVolumeTwoFlyer(c.id)));
    btn.classList.toggle('hidden', !show);
    btn.disabled = !show;
    if (show) {
      btn.setAttribute('aria-label', `Replay ${c.name}'s performance`);
      btn.title = `Replay ${c.name}'s performance`;
    }
  }
  // Dev-only proof hook: hold one exact clip time on the real screen model
  // (used to capture same-angle beats from Gallery and Choose Your Flyer).
  const perfFreeze = { gallery: null, roster: null };
  function applyPerfFreeze(which) {
    const f = perfFreeze[which];
    if (!f) return false;
    const model = which === 'gallery' ? (gallery && gallery.model) : (rosterView && rosterView.model);
    const hero = model && model.userData.skinned;
    if (!hero || !hasPerformance(hero.id)) return false;
    if (f.spin !== null) {
      if (which === 'gallery') setGallerySpin(f.spin);
      else setRosterSpin(f.spin);
    }
    applyPerformancePose(hero, performancePoseAt(f.id || hero.id, f.t, { reduced: !!f.reduced }));
    return true;
  }
  function performanceSummary(model) {
    const perf = model && model.userData && model.userData.performance;
    if (!perf) return null;
    return {
      id: perf.id,
      playing: perf.isPlaying(),
      phase: perf.phase,
      stage: perf.stage,
      actingPhase: perf.actingPhase,
      time: Math.round(perf.time * 1000) / 1000,
      duration: perf.duration,
      beat: perf.beat,
      reduced: perf.reduced,
      sounds: perf.soundLog.length,
      faceCues: perf.faceLog.length,
      log: perf.log.slice(-12),
    };
  }
  // Leaving the app pauses the performance clocks and stops both preview
  // loops. Coming back restarts only the visible, healthy preview surface.
  gfxListen('menu-lifecycle', document, 'visibilitychange', () => {
    if (gallery) gallery.perfAt = 0;
    if (rosterView) rosterView.perfAt = 0;
    if (document.hidden) {
      cancelGalleryPress();
      cancelRosterPress();
      stopGalleryLoop();
      stopRosterLoop();
      // Leaving the app cancels any unconfirmed purchase and stale photo.
      if (galleryShareHold || galleryShareReady) {
        galleryNote('');
        releaseGalleryShare();
      }
      if (rosterPending) closeRosterSheet({ focus: false });
      if (pendingScene) closeSceneConfirm({ focus: false });
      if (shopUI && shopUI.pending) closeShopSheet({ focus: false });
    } else {
      if (state.current === 'gallery' && gallery && !galleryLost) startGalleryLoop();
      if (state.current === 'characters' && rosterView && !rosterLost) startRosterLoop();
    }
  });

  // the production card: brick wall, one flying ragdoll, six seconds of it
  const splash = createProdSplash({
    canvas: root.querySelector('.prod-fx'),
    onCue: (stage) => { if (onBrandCue) onBrandCue(stage); },
    onDone: () => show('title'),
  });
  let gallery = null;
  let galleryRaf = 0;
  let galleryLoopRunning = false;
  let galleryLost = false;
  let galleryUnavailable = false;
  let galleryRestorePending = false;
  let galleryFallbackAt = 0;
  let rosterLost = false;
  let rosterUnavailable = false;
  let rosterRestorePending = false;
  let rosterFallbackAt = 0;

  const saved = (() => {
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem('ouch.options') || '{}');
    } catch (e) {
      raw = null;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
    const out = { ...raw };
    // a hand-edited or old save must never leave a slider blank or a volume NaN
    const num = (v, lo, hi, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
    };
    out.brightness = num(raw.brightness, 60, 150, 100);
    out.sound = num(raw.sound, 0, 100, 85);
    out.music = num(raw.music, 0, 100, 55);
    if (!['higher', 'high', 'low'].includes(raw.quality)) delete out.quality;
    out.muted = !!raw.muted;
    out.galleryFolded = !!raw.galleryFolded;
    return out;
  })();

  function save() {
    try {
      localStorage.setItem('ouch.options', JSON.stringify(saved));
    } catch (e) { /* private mode */ }
  }

  const MUSIC_SCREENS = new Set([
    'title', 'characters', 'levels', 'gallery', 'options', 'stats', 'hints', 'credits',
    'store', 'bucks', 'quests', 'daily-launch', 'challenges', 'challenges-guide',
  ]);

  /**
   * The company card index.html paints before the bundle loads. It stays up until
   * this production splash is running, then fades out, so the first thing on
   * screen is always the logo and the handover is a dissolve, not a blink.
   */
  function retireBootCard() {
    const card = document.getElementById('boot-splash');
    if (!card) return;
    card.classList.add('leaving');
    setTimeout(() => card.remove(), 320);
  }

  function show(name) {
    const prevScreen = state.current;
    closePauseConfirm({ restoreFocus: false });
    if (name !== 'quests') {
      closeLegendDemo({ restoreFocus: false });
      stopLegendPosterWatch();
    }
    if (modalLock && typeof modalLock.onDismiss === 'function') {
      try { modalLock.onDismiss(); } catch (e) { /* dialog already gone */ }
    }
    if (rosterPending) closeRosterSheet({ focus: false });
    if (pendingScene) closeSceneConfirm({ focus: false });
    if (shopUI && shopUI.pending) closeShopSheet();
    if (name !== 'store') {
      closeShopFlyer({ focus: false });
      closeShopSheet();
      // a shop note belongs to the shop: it never floats over the next screen
      document.getElementById('shop-toast')?.classList.add('hidden');
    }
    // leaving the title puts the radio drop-down away before the next screen
    if (name !== 'title') closeMusicPanel({ focus: false });
    if (onMenuMusic) onMenuMusic(MUSIC_SCREENS.has(name));
    if (name === 'title') paintMusic();
    // the loading card has its own soundtrack: lobby muzak, for every level
    if (onLiftMusic) onLiftMusic(name === 'loading');
    state.current = name;
    // the reel is decoration: a browser that cannot start it must never cost
    // the player the menu itself
    if (reel) {
      try { reel.setActive(name === 'title'); } catch (e) { /* poster stays */ }
    }
    if (onScreen) onScreen(name);
    for (const s of screens) s.classList.toggle('active', s.dataset.screen === name);
    neonSign.setActive(name === 'title');
    document.body.classList.toggle('menu-open', !!name);
    document.body.classList.toggle('pause-open', name === 'pause');
    if (name === 'splash') {
      state.splashStart = performance.now();
      splash.play();
      retireBootCard();
    } else {
      splash.stop();
    }
    if (name === 'gallery') startGallery();
    else stopGallery();
    if (name !== 'store') stopShopPreviews();
    if (name !== 'challenges') stopChalClock();
    if (name === 'characters') startRoster({ from: prevScreen });
    else stopRoster();
    if (name === 'quests') {
      // one board, two lists: both are rebuilt together, so a reward paid in a
      // run shows the next time the board opens
      renderDaily();
      renderLegends();
      paintWallet();
    } else if (name === 'challenges') renderChallenges();
    // the launch card shows a live countdown, so it is rebuilt every time the
    // menu or its screen is opened, and the clock only runs while one is up
    if (name === 'daily-launch') {
      renderDailyLaunch();
      maybeOfferLaunch();
    }
    if (name === 'title' || name === 'daily-launch') startLaunchClock();
    else stopLaunchClock();
    if (name === 'title' || name === 'quests' || name === 'daily-launch' || name === 'store' || name === 'bucks' || name === 'challenges' || name === 'gallery' || name === 'characters') {
      // the daily launch screen shows a balance and sells a second spin, so its
      // chip has to be painted like every other one
      paintWallet();
    }
    if (name === 'title') paintTitle();
    if (name === 'pause') {
      resetPauseNote();
      paintPause();
    }
    if (name === 'stats') renderStats();
    if (name === 'bucks') openStore();
    if (name === 'store') renderShop();
    if (name === 'levels') paintLevels();
    if (name === 'hints') restartHintsDemos();
  }

  /* ---------------------------------------------------- gameplay B-roll
     The front door plays a short reel of real gameplay from all three maps:
     Urban Jungle, Splash World and the Theme Park. Two muted videos cross-fade
     into each other, so the backdrop keeps moving without ever cutting.
     Nothing here plays when the tab is hidden, when the title is not on
     screen, or when the player has asked for reduced motion. */

  function createTitleReel(host) {
    const node = host.querySelector('.title-reel');
    const vids = node ? [...node.querySelectorAll('video')] : [];
    if (!node || vids.length < 2) return { setActive() {}, getState() { return null; } };

    // The reels are recorded in three crops (720x1280, 1080x1080, 1280x720).
    // Choose from the real container ratio and device-pixel budget, never the
    // window width, and keep the matching poster on screen until playback.
    const rate = 1;
    const phoneQuery = '(max-width: 560px), (pointer: coarse), (hover: none), (max-height: 500px)';
    const fadeSeconds = window.matchMedia(phoneQuery).matches ? 0.65 : 0.9;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const conn = navigator.connection;
    const lowData = !!(conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '')));
    let reducedData = false;
    try { reducedData = window.matchMedia('(prefers-reduced-data: reduce)').matches; } catch (e) { /* unsupported */ }
    const mp4ok = !vids[0].canPlayType || !!vids[0].canPlayType('video/mp4');
    const staticOnly = lowData || reducedData || !mp4ok;

    let active = 0;
    let clip = 0;
    let wanted = false;
    let enabled = false;
    let started = false;
    let swapping = false;
    let failed = staticOnly;
    let variantName = 'portrait';
    let variantInfo = null;
    let resizeTimer = 0;
    let fadeTimer = 0;
    let retryTimer = 0;

    function measure() {
      const rect = node.getBoundingClientRect();
      return {
        width: rect.width || node.clientWidth || window.innerWidth || 1,
        height: rect.height || node.clientHeight || window.innerHeight || 1,
      };
    }

    function chooseVariant() {
      variantName = chooseReelVariant(measure(), window.devicePixelRatio || 1).name;
      variantInfo = chooseReelVariant(measure(), window.devicePixelRatio || 1);
      return variantInfo;
    }

    function applyPosters() {
      const current = REEL_SHOTS[clip % REEL_SHOTS.length];
      const fallback = current.variants[variantName] || current.variants.portrait;
      node.style.backgroundImage = `url("${fallback.poster}")`;
      vids[active].poster = (REEL_SHOTS[clip % REEL_SHOTS.length].variants[variantName] || fallback).poster;
      vids[1 - active].poster = (REEL_SHOTS[(clip + 1) % REEL_SHOTS.length].variants[variantName] || fallback).poster;
      node.dataset.variant = variantName;
      node.dataset.width = String(variantInfo?.width || 0);
      node.dataset.height = String(variantInfo?.height || 0);
      node.dataset.aspect = String(variantInfo?.ratio || 0);
      node.dataset.neededPixels = String(variantInfo?.neededPixels || 0);
    }

    function setMeta(shotId) {
      const shot = REEL_SHOTS.find((s) => s.id === shotId) || REEL_SHOTS[0];
      const asset = shot.variants[variantName] || shot.variants.portrait;
      node.dataset.shot = shot.id;
      node.dataset.asset = asset.src;
      node.dataset.posterAsset = asset.poster;
      node.dataset.bytes = String(asset.bytes);
      node.dataset.crop = asset.crop;
      node.dataset.duration = String(asset.duration);
      node.dataset.scene = shot.scene;
    }

    const source = (i) => {
      const shot = REEL_SHOTS[((i % REEL_SHOTS.length) + REEL_SHOTS.length) % REEL_SHOTS.length];
      return shot.variants[variantName] || shot.variants.portrait;
    };

    function load(video, index) {
      const asset = source(index);
      if (video.dataset.src === asset.src) return asset;
      video.dataset.src = asset.src;
      video.poster = asset.poster;
      video.preload = 'auto';
      video.src = asset.src;
      video.load();
      video.playbackRate = rate;
      return asset;
    }

    function unload(video) {
      video.pause();
      video.classList.remove('on');
      if (video.dataset.src) {
        video.removeAttribute('src');
        video.load();
        delete video.dataset.src;
      }
    }

    /** The next clip waits behind the current one, so a cross-fade never stalls. */
    function prime() {
      if (!enabled || failed) return;
      const next = vids[1 - active];
      const asset = load(next, clip + 1);
      node.dataset.nextAsset = asset.src;
      node.dataset.nextBytes = String(asset.bytes);
    }

    function fail() {
      failed = true;
      applyPosters();
      node.classList.add('reel-failed');
      setStatic(true);
      wanted = false;
      enabled = false;
      swapping = false;
      clearTimeout(fadeTimer);
      clearTimeout(retryTimer);
      for (const video of vids) video.pause();
    }

    function setStatic(state) {
      node.classList.toggle('reel-static', !!state);
    }

    function refreshVariant() {
      const previous = variantName;
      chooseVariant();
      applyPosters();
      if (variantName === previous) return;
      setMeta(REEL_SHOTS[clip % REEL_SHOTS.length].id);
      if (!enabled || !started || failed) return;
      swapping = false;
      clearTimeout(fadeTimer);
      clearTimeout(retryTimer);
      const activeVid = vids[active];
      const other = vids[1 - active];
      const wasPlaying = !activeVid.paused;
      unload(other);
      delete activeVid.dataset.src;
      load(activeVid, clip);
      const resume = () => {
        if (!enabled || failed) return;
        activeVid.play().then(() => {
          if (!enabled || failed) return;
          activeVid.classList.add('on');
          prime();
        }).catch(() => {});
      };
      if (wasPlaying) {
        if (activeVid.readyState >= 2) resume();
        else activeVid.addEventListener('canplay', resume, { once: true });
      } else {
        prime();
      }
    }

    function crossfade() {
      if (!enabled || swapping || failed) return;
      const current = vids[active];
      const next = vids[1 - active];
      const nextClip = clip + 1;
      swapping = true;
      delete node.dataset.nextAsset;
      delete node.dataset.nextBytes;
      load(next, nextClip);
      next.playbackRate = rate;
      try { next.currentTime = 0; } catch (e) { /* not seekable yet */ }
      next.play().then(() => {
        if (!enabled || failed) { swapping = false; return; }
        next.classList.add('on');
        current.classList.remove('on');
        active = 1 - active;
        clip = nextClip;
        swapping = false;
        applyPosters();
        setMeta(REEL_SHOTS[clip % REEL_SHOTS.length].id);
        // The outgoing video paints under the fade, then rests and is quietly
        // loaded with the clip after this one.
        fadeTimer = window.setTimeout(() => {
          if (vids[active] === current) return;
          if (!enabled) { current.pause(); return; }
          current.pause();
          prime();
        }, fadeSeconds * 1000 + 120);
      }).catch(() => {
        swapping = false;
        if (!enabled) return;
        clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          if (enabled && !swapping && !failed && vids[active] === current) crossfade();
        }, 1000);
      });
    }

    function begin() {
      const first = vids[0];
      active = 0;
      clip = 0;
      load(first, 0);
      setMeta(REEL_SHOTS[0].id);
      const play = () => {
        if (!enabled || failed) return;
        first.play().then(() => {
          if (!enabled || failed) { first.pause(); return; }
          first.classList.add('on');
          active = 0;
          clip = 0;
          prime();
        }).catch(() => {
          // iOS Low Power Mode may refuse the first autoplay. The poster is a
          // complete fallback, but the first touch is allowed to start it.
          first.classList.remove('on');
          const title = host.querySelector('.screen[data-screen="title"]');
          if (!title) return;
          const retry = () => {
            if (!enabled || !wanted || !first.paused || failed) return;
            first.play().then(() => {
              if (!enabled || failed) return;
              first.classList.add('on');
              active = 0;
              clip = 0;
              prime();
            }).catch(() => { /* stay on the poster */ });
          };
          title.addEventListener('pointerdown', retry, { once: true, passive: true });
        });
      };
      if (first.readyState >= 2) play();
      else first.addEventListener('canplay', play, { once: true });
    }

    function effective() {
      return wanted && !staticOnly && !failed && !calm.matches && document.visibilityState !== 'hidden';
    }

    function setActive(on) {
      wanted = !!on;
      if (staticOnly || failed) {
        chooseVariant();
        applyPosters();
        setStatic(true);
        setMeta(REEL_SHOTS[0].id);
        return;
      }
      const want = effective();
      enabled = want;
      setStatic(!want && calm.matches);
      if (!want) {
        clearTimeout(fadeTimer);
        clearTimeout(retryTimer);
        swapping = false;
        for (const video of vids) video.pause();
        if (!wanted) {
          // Leaving the title: release the preloaded clip and stop every decoder.
          const keep = vids[active];
          for (const video of vids) {
            if (video !== keep) unload(video);
          }
          delete node.dataset.nextAsset;
          delete node.dataset.nextBytes;
        }
        return;
      }
      chooseVariant();
      applyPosters();
      setStatic(false);
      if (!started) {
        started = true;
        begin();
        return;
      }
      swapping = false;
      clearTimeout(fadeTimer);
      for (const other of vids) {
        if (other !== vids[active]) { other.pause(); other.classList.remove('on'); }
      }
      const video = vids[active];
      video.classList.add('on');
      setMeta(REEL_SHOTS[clip % REEL_SHOTS.length].id);
      const asset = source(clip);
      if (video.dataset.src !== asset.src) load(video, clip);
      else video.poster = asset.poster;
      const play = () => {
        if (!enabled || failed) return;
        video.play().then(() => { if (enabled && !failed) prime(); }).catch(() => {});
      };
      if (video.readyState >= 2) play();
      else video.addEventListener('canplay', play, { once: true });
    }

    for (const video of vids) {
      video.muted = true;
      video.playsInline = true;
      video.disablePictureInPicture = true;
      // If a decoder is slow to start the next clip, the outgoing one loops
      // rather than freezing on its final frame while the fade waits.
      video.loop = true;
      video.preload = 'none';
      video.playbackRate = rate;
      video.addEventListener('error', fail);
      video.addEventListener('timeupdate', () => {
        if (!enabled || swapping || failed || video !== vids[active]) return;
        const left = video.duration - video.currentTime;
        if (Number.isFinite(left) && left <= fadeSeconds) crossfade();
      });
      video.addEventListener('ended', () => {
        if (enabled && !swapping && !failed && video === vids[active]) crossfade();
      });
    }

    chooseVariant();
    applyPosters();
    setMeta(REEL_SHOTS[0].id);
    if (staticOnly) { node.classList.add('reel-failed'); setStatic(true); }

    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        try { refreshVariant(); } catch (e) { /* keep the current crop */ }
      }, 90);
    };
    gfxListen('title-reel', window, 'resize', onResize);
    gfxListen('title-reel', window, 'orientationchange', onResize);
    if (typeof ResizeObserver === 'function') {
      try {
        const observer = new ResizeObserver(onResize);
        observer.observe(node);
      } catch (e) { /* unsupported */ }
    }
    gfxListen('title-reel', document, 'visibilitychange', () => setActive(wanted));
    const onCalm = () => setActive(wanted);
    if (calm.addEventListener) calm.addEventListener('change', onCalm);
    else if (calm.addListener) calm.addListener(onCalm);

    return {
      setActive,
      getState() {
        return {
          variant: variantName,
          chosen: variantInfo,
          active: vids[active]?.dataset.src || null,
          next: node.dataset.nextAsset || null,
          shot: node.dataset.shot || null,
          asset: node.dataset.asset || null,
          crop: node.dataset.crop || null,
          bytes: Number(node.dataset.bytes || 0),
          enabled,
          failed,
          static: node.classList.contains('reel-static') || node.classList.contains('reel-failed'),
        };
      },
    };
  }

  /* ------------------------------------------------------------- gallery */

  /** A menu preview that cannot make a context falls back to the portrait card. */
  function createPreviewRenderer(options, owner) {
    try {
      return new THREE.WebGLRenderer(options);
    } catch (err) {
      gfxTrace('preview-create-error', { owner, message: String((err && err.message) || err) });
      return null;
    }
  }

  function buildGallery() {
    const canvas = document.getElementById('gallery-canvas');
    // preserveDrawingBuffer lets the share picture copy this canvas if a second
    // GL context cannot be made on the device
    const renderer = createPreviewRenderer({ canvas, antialias: !PREVIEW_MOBILE, alpha: true, preserveDrawingBuffer: true }, 'gallery');
    if (!renderer) return null;
    initCharacterEnvironment(renderer);
    detectAtlasDevice(renderer, { mobile: isMobileDevice() });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (PREVIEW_MOBILE) renderer.setPixelRatio(previewPixelRatio());
    // Phase 4: filmic highlight roll-off so skin, metal and neon rims keep detail
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    cam.position.set(0.2, 1.04, 3.05);
    cam.lookAt(0, 0.82, 0);
    // Phase 4 portrait rig: soft sky fill, warm key from front-right, cool rim
    // from behind-left and a warm kicker from behind-right, so the flyer's
    // silhouette separates from every room backdrop.
    scene.add(new THREE.HemisphereLight(0xdfefff, 0x2a3038, 2.15));
    const key = new THREE.DirectionalLight(0xfff1dc, 3.4);
    key.position.set(2.4, 4.2, 3.6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb6ff, 3.1);
    rim.position.set(-3.4, 2.8, -2.8);
    scene.add(rim);
    const kicker = new THREE.DirectionalLight(0xffb173, 1.5);
    kicker.position.set(2.8, 2.2, -2.6);
    scene.add(kicker);
    const fill = new THREE.DirectionalLight(0xcfe2ff, 0.55);
    fill.position.set(-1.8, 1.4, 3.0);
    scene.add(fill);
    // grounding: a soft contact shadow under the boots and a warm pool of light
    // on the floor, both painted into textures so they cost nothing per frame
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({ map: softDisc('0,4,8', 0.86), transparent: true, opacity: 0.9, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    scene.add(shadow);
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 2.8),
      new THREE.MeshBasicMaterial({ map: softDisc('255,182,104', 0.5), transparent: true, opacity: 0.26, depthWrite: false })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.002;
    scene.add(pool);
    // Viewer owns the manual yaw. The flyer model is its child, so a flip or
    // pose turn can animate the child without fighting the viewing angle.
    const viewer = new THREE.Group();
    viewer.name = 'gallery-model-viewer';
    scene.add(viewer);
    const stage = document.getElementById('gallery-stage');
    const built = { renderer, scene, cam, canvas, stage, viewer, model: null, shadow, pool, perfAt: 0, w: 0, h: 0 };
    gfxRegisterScene('gallery', scene);
    gfxRegisterContext('gallery', {
      canvas,
      renderer,
      kind: 'preview',
      active: () => state.current === 'gallery' && galleryLoopRunning && !document.hidden && !galleryLost,
      route: () => `${window.location.pathname}${window.location.search}`,
      onLost: () => handleGalleryLost(),
      onRestored: () => handleGalleryRestored(),
    });
    return built;
  }

  let galleryIndex = 0;

  /*
   * The shelf's paint. Three pieces, one source:
   *   the scene   - the CSS room behind the flyer, from src/backdrops.js
   *   the chips   - one per scene, showing owned / on / price at a glance
   *   the rail    - one thumbnail per flyer, so the whole roster is one tap away
   * Everything is painted from the same records the buy button reads, so a
   * purchase can never leave the shelf disagreeing with the wallet.
   */
  // every painting is fetched once, when the gallery opens, so swiping between
  // scenes changes the room in the same frame as the tap
  const backdropFetched = new Set();
  function preloadBackdrops() {
    if (typeof Image === 'undefined') return;
    for (const b of BACKDROPS) {
      if (!b.image || backdropFetched.has(b.image)) continue;
      backdropFetched.add(b.image);
      const img = new Image();
      img.decoding = 'async';
      img.src = b.image;
    }
  }

  /* --------------------------------------------------- standing fit (Phase 01)
   * Both flyer previews frame the flyer in its own authored standing pose (the
   * idle, measured from the real skinned hero). The old fit sized the camera
   * to the widest reach of the whole signature act, so a big routine (Viper's
   * vault, Jinx's map swing) shrank her to a third of the stage while a calm
   * one (Mercy) filled it. The standing fit is constant for a flyer and a
   * layout: the camera is set once and never moves while limbs move.
   *
   *  - floorY / topY / reach come from nine beats of the flyer's own idle, in
   *    hero-root space (the sole line is about y = -0.96; the model group sits
   *    at y = 0.86). `reach` is the radial reach around the turn axis, so a
   *    full 360° drag can never clip the standing outline.
   *  - every flyer shares one camera scale: the tallest standing flyer (Riot
   *    Rex, 1.97 m) fills 82% of the usable stage height, so shorter and taller
   *    flyers keep their real height difference.
   *  - width is checked against the standing radius plus a small motion
   *    allowance for moving hands, hair and props; only a layout too narrow
   *    for that allowance pulls the camera back.
   */
  const STANDING_FALLBACK = Object.freeze({ floorY: -0.96, topY: 0.87, reach: 0.46, height: 1.83 });
  const STANDING_TALLEST = 1.97;
  const STANDING_HEIGHT_FILL = 0.82;
  const STANDING_WIDTH_FILL = 0.94;
  const STANDING_MOTION_SCALE = 1.10;
  const STANDING_MOTION_PAD = 0.04;
  const MODEL_BASE_Y = 0.86;
  const GALLERY_PILL_GAP = 8;
  const standingPoses = new Map();

  /** Measure one flyer's authored idle pose once; cached by stable id. */
  function standingPoseFor(hero) {
    const id = hero && hero.id;
    if (!id || !hasPerformance(id)) return null;
    if (standingPoses.has(id)) return standingPoses.get(id);
    if (!hero.root || !Array.isArray(hero.meshes) || !hero.meshes.length) return null;
    const v = new THREE.Vector3();
    const heroInv = new THREE.Matrix4();
    const mm = new THREE.Matrix4();
    let floorY = Infinity;
    let topY = -Infinity;
    let reach = 0;
    for (let i = 0; i < 9; i += 1) {
      applyPerformancePose(hero, idlePoseFor(id, i * 0.3));
      hero.root.updateMatrixWorld(true);
      heroInv.copy(hero.root.matrixWorld).invert();
      for (const mesh of hero.meshes) {
        const pos = mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position;
        if (!pos) continue;
        mm.multiplyMatrices(heroInv, mesh.matrixWorld);
        for (let j = 0; j < pos.count; j += 2) {
          v.fromBufferAttribute(pos, j);
          mesh.applyBoneTransform(j, v);
          v.applyMatrix4(mm);
          if (v.y < floorY) floorY = v.y;
          if (v.y > topY) topY = v.y;
          const r = Math.hypot(v.x, v.z);
          if (r > reach) reach = r;
        }
      }
    }
    if (!Number.isFinite(floorY) || !Number.isFinite(topY) || topY - floorY < 0.5) return null;
    const round4 = (x) => Math.round(x * 10000) / 10000;
    const rec = Object.freeze({
      floorY: round4(floorY),
      topY: round4(topY),
      reach: Math.max(0.2, round4(reach)),
      height: round4(topY - floorY),
    });
    standingPoses.set(id, rec);
    return rec;
  }

  /** Standing record for a preview model: measured once, cached, or a safe stand-in before its GLB loads. */
  function standingForModel(model) {
    const hero = model && model.userData ? model.userData.skinned : null;
    if (hero && hero.standing) return hero.standing;
    if (hero) {
      const measured = standingPoseFor(hero);
      if (measured) {
        // the measurement posed the rig; put the live idle frame back
        const perf = model.userData.performance;
        applyPerformancePose(hero, perf && typeof perf.idlePose === 'function' ? perf.idlePose() : idlePoseFor(hero.id, 0));
        return measured;
      }
    }
    const id = model && model.userData ? (hero ? hero.id : model.userData.flyerId) : null;
    return (id && standingPoses.get(id)) || STANDING_FALLBACK;
  }

  /**
   * One constant, cached camera fit for a flyer inside a measured screen
   * rectangle. `usable` is in canvas pixels relative to the canvas top-left
   * (the gallery canvas is already inset between its controls; the picker
   * passes rosterSafeFrame()). The key covers flyer, measured bounds, layout
   * and FOV, so the fit only changes on load, layout or flyer change.
   */
  function fitStanding(model, view, { usable, cw, ch, fov, fillH = STANDING_HEIGHT_FILL, fillW = STANDING_WIDTH_FILL }) {
    const stand = standingForModel(model);
    const id = model && model.userData ? (model.userData.flyerId || (model.userData.skinned && model.userData.skinned.id) || '') : '';
    const r1 = (x) => Math.round(x * 10) / 10;
    const key = [id, stand.floorY, stand.topY, stand.reach, r1(cw), r1(ch), r1(usable.x), r1(usable.y), r1(usable.w), r1(usable.h), fov, fillH, fillW].join('|');
    const cache = view.__standingFit || (view.__standingFit = { key: null, fit: null });
    if (cache.key === key) return cache.fit;
    const half = Math.tan((fov * Math.PI) / 360);
    const aspect = Math.max(0.1, cw / Math.max(1, ch));
    const safeHFrac = Math.max(0.2, usable.h / Math.max(1, ch));
    const safeWFrac = Math.max(0.2, usable.w / Math.max(1, cw));
    // Height: the tallest standing flyer fills `fillH` of the usable height;
    // every other flyer keeps its own authored height at the same scale.
    const distH = (STANDING_TALLEST / 2) / (fillH * safeHFrac * half);
    // Width: the standing radius plus room for moving hands, hair and props,
    // fitted as a cylinder so a 360° drag can never clip the standing outline.
    const reach = Math.max(0.2, stand.reach);
    const fitReach = Math.max(reach * STANDING_MOTION_SCALE, reach + STANDING_MOTION_PAD);
    const widthLimit = Math.max(0.1, fillW * safeWFrac) * half * aspect;
    const distW = fitReach * Math.sqrt(1 + 1 / (widthLimit * widthLimit));
    const dist = Math.max(distH, distW);
    const centerY = MODEL_BASE_Y + (stand.floorY + stand.topY) / 2;
    const dx = ((usable.x + usable.w / 2) - cw / 2) / Math.max(1, cw / 2);
    const dy = ((usable.y + usable.h / 2) - ch / 2) / Math.max(1, ch / 2);
    const fit = {
      id, stand, dist, reach: fitReach,
      lookX: -dx * dist * half * aspect,
      lookY: centerY + dy * dist * half,
      floorY: MODEL_BASE_Y + stand.floorY,
      heightFill: (stand.height || (stand.topY - stand.floorY)) / (2 * dist * half) / safeHFrac,
    };
    cache.key = key;
    cache.fit = fit;
    return fit;
  }

  /**
   * Phase 4: crop and horizon per backdrop. The painting is fitted to the
   * visible stage so its horizon line sits a short way above the actor's feet.
   * That keeps the boots on the ground in tall, narrow, landscape and Full View
   * layouts; when the side drawer is open the crop also centres on the visible
   * stage instead of hiding the scene's centre under the drawer.
   */
  function cropBackdropLayer(layer, scene, geom) {
    if (!layer || !scene) return;
    const stage = document.getElementById('gallery-stage');
    if (!stage) return;
    const sr = stage.getBoundingClientRect();
    const vw = Math.max(1, sr.width);
    const vh = Math.max(1, sr.height);
    const aspect = (scene.stage && scene.stage.aspect) || 1;
    const h = Math.max(0.08, Math.min(0.94, (scene.stage && scene.stage.horizon) || 0.64));
    const drawer = document.getElementById('gallery-drawer');
    let coverBottom = vh;
    if (!galleryFullView && galleryDrawerOpen && !isGalleryLandscape() && drawer && !drawer.classList.contains('hidden')) {
      const dr = drawer.getBoundingClientRect();
      coverBottom = Math.max(geom.top + geom.height * 0.5, Math.min(vh, dr.top - sr.top + 4));
    }
    const targetY = Math.max(vh * 0.14, Math.min(vh * 0.86, geom.footY - geom.height * 0.15));
    const visCx = parseFloat(galleryScreen()?.style.getPropertyValue('--vis-center-x')) || vw * 0.5;
    let H = Math.max(
      vw / aspect,
      targetY / h,
      (coverBottom - targetY) / (1 - h),
    );
    let W = H * aspect;
    const compW = 2 * Math.max(visCx, vw - visCx);
    if (W < compW) {
      W = compW;
      H = W / aspect;
    }
    const len = W / aspect;
    let left = visCx - W * 0.5;
    left = Math.max(Math.min(0, vw - W), Math.min(0, left));
    const top = targetY - h * len;
    layer.style.backgroundSize = `${W}px ${len}px`;
    layer.style.backgroundPosition = `${left}px ${top}px`;
    layer.dataset.horizon = String(h);
    layer.dataset.targetY = String(Math.round(targetY));
  }

  function paintBackdropCrop(footY = 0) {
    const g = gallery;
    if (!g || !g.cam) return;
    const rect = g.canvas.getBoundingClientRect();
    const stage = document.getElementById('gallery-stage');
    if (!stage) return;
    const sr = stage.getBoundingClientRect();
    if (!rect.height || !sr.width) return;
    g.cam.updateMatrixWorld(true);
    const foot = new THREE.Vector3(0, Number.isFinite(footY) ? footY : 0, 0).project(g.cam);
    const footYLocal = ((1 - foot.y) * 0.5) * rect.height;
    const geom = {
      top: rect.top - sr.top,
      height: rect.height,
      width: rect.width,
      footY: (rect.top - sr.top) + footYLocal,
    };
    cropBackdropLayer(document.getElementById('gallery-backdrop'), equippedBackdrop(), geom);
    cropBackdropLayer(document.getElementById('gallery-backdrop-preview'), previewedBackdrop(), geom);
  }

  function frameGalleryModel() {
    const g = gallery;
    const model = g && g.model;
    const cam = g && g.cam;
    if (!model || !cam) return;
    const cw = Math.max(1, g.canvas.clientWidth || 0);
    const ch = Math.max(1, g.canvas.clientHeight || 0);
    // layoutGallery() already insets the canvas between the header, the arrow
    // columns and the bottom deck, so the canvas is the usable stage (and the
    // whole screen in Full View, where the controls are hidden). The REPLAY
    // PERFORMANCE pill floats inside the bottom of the stage; when it is
    // visible, keep the standing fit above it so the boots and contact shadow
    // never sit behind the pill (a short landscape stage would hide them).
    let usableH = ch;
    const pill = document.getElementById('gallery-replay');
    if (!galleryFullView && pill && !pill.classList.contains('hidden') && pill.getBoundingClientRect) {
      const cr = g.canvas.getBoundingClientRect();
      const pr = pill.getBoundingClientRect();
      const pillTop = pr.top - cr.top;
      if (pr.height > 0 && pillTop > ch * 0.45 && pillTop < ch) {
        usableH = Math.max(ch * 0.45, pillTop - GALLERY_PILL_GAP);
      }
    }
    const fit = fitStanding(model, g, { usable: { x: 0, y: 0, w: cw, h: usableH }, cw, ch, fov: cam.fov });
    cam.aspect = Math.max(0.1, cw / ch);
    cam.position.set(fit.lookX, fit.lookY, fit.dist);
    cam.lookAt(fit.lookX, fit.lookY, 0);
    cam.updateProjectionMatrix();
    // The soft contact shadow and the warm floor pool sit on the flyer's sole
    // line, so both feet touch the floor instead of hovering above the disc.
    if (g.shadow) {
      g.shadow.position.y = fit.floorY + 0.004;
      g.shadow.scale.setScalar(Math.max(0.32, fit.stand.reach * 1.75));
    }
    if (g.pool) {
      g.pool.position.y = fit.floorY + 0.002;
      g.pool.scale.setScalar(Math.max(0.28, fit.stand.reach * 1.6));
    }
    g.fit = fit;
    paintBackdropCrop(fit.floorY);
  }

  /* ------------------------------------------------------ photo studio state */

  let galleryPreview = null;
  let galleryDrawerOpen = false;
  let galleryFilter = 'all';
  let galleryInfoOpen = false;
  let galleryFullView = false;
  let galleryFullSnapshot = null;
  let galleryFullHintTimer = 0;
  let galleryFolded = false;
  // Pending purchase is only the id whose confirmation is open. It is kept
  // separate from the previewed scene, the equipped scene, the browsed flyer
  // and the equipped flyer.
  let pendingScene = null;
  let pendingScenePrice = 0;
  let pendingSceneToken = 0;
  let sceneBusy = false;
  // The shortfall return remembers only which preview to restore; it never
  // opens a purchase sheet or charges on return.
  let galleryReturn = null;
  let galleryRequest = 0;
  let galleryLoop = 0;
  let galleryShift = 0;
  let galleryGestureAt = 0;
  let galleryGestureKind = 'noah';
  let galleryNoteTimer = 0;
  // One active stage pointer only. Rotation is fully manual: no velocity, no
  // inertia and no automatic drift. A drag less than the jitter tolerance stays
  // a press; once drag intent wins, release can never be a tap or flyer change.
  let galleryPress = null;
  const GALLERY_DRAG_PX = 10;
  const GALLERY_RAD_PER_PX = 0.012;
  const GALLERY_FACE_FRONT_EPS = 0.035;
  const GALLERY_STAGE_EXCLUDE = '#gallery-top, #gallery-share, #gallery-fullview, #gallery-dock, #gallery-info-pop, #gallery-backdrops-open, #gallery-drawer, #gallery-preview-pill, #gallery-share-ready, .gallery-arrow, #gallery-full-restore, .gallery-face-front, #gallery-replay, #gallery-load-pill, #gal-confirm, #gallery-note, #gallery-fallback, #gallery-full-hint, button, a, input, textarea, select';

  function normalizeGalleryYaw(angle) {
    const tau = Math.PI * 2;
    let a = angle % tau;
    if (a > Math.PI) a -= tau;
    if (a < -Math.PI) a += tau;
    return a;
  }

  function paintGalleryFaceFront() {
    const btn = document.getElementById('gallery-face-front');
    if (!btn) return;
    const show = state.current === 'gallery' && !!gallery && Math.abs(normalizeGalleryYaw(state.spin)) > GALLERY_FACE_FRONT_EPS;
    btn.classList.toggle('hidden', !show);
  }

  function setGallerySpin(value) {
    state.spin = value;
    if (gallery && gallery.viewer) {
      gallery.viewer.rotation.y = value;
      gallery.viewer.updateMatrixWorld(true);
    }
    paintGalleryFaceFront();
  }

  function cancelGalleryPress() {
    if (!galleryPress) return;
    const g = galleryPress;
    galleryPress = null;
    state.dragging = false;
    const el = g.captureEl || (gallery && gallery.stage);
    if (el) {
      try { el.releasePointerCapture(g.id); } catch (e) { /* capture already gone */ }
    }
    paintGalleryFaceFront();
  }

  function galleryScreen() {
    return document.querySelector('.screen.gallery');
  }

  function isGalleryLandscape() {
    try {
      return window.matchMedia('(min-aspect-ratio: 5/4)').matches;
    } catch (e) {
      return window.innerWidth >= window.innerHeight * 1.25;
    }
  }

  function equippedBackdrop() {
    return backdrops.chosen();
  }

  function previewedBackdrop() {
    return (galleryPreview && backdropById(galleryPreview)) || equippedBackdrop();
  }

  function paintFold() {}
  function setFold() {}

  function applyBackdropLayer(layer, scene) {
    if (!layer || !scene) return;
    layer.style.background = scene.css;
    layer.style.backgroundImage = scene.image ? `url("${scene.image}")` : 'none';
    layer.style.backgroundSize = 'cover';
    layer.style.backgroundRepeat = 'no-repeat';
    layer.style.backgroundPosition = `center ${scene.stage ? scene.stage.cropY : 60}%`;
    layer.dataset.scene = scene.id;
  }

  function paintGalleryBackdrop() {
    const base = equippedBackdrop();
    const preview = previewedBackdrop();
    const baseLayer = document.getElementById('gallery-backdrop');
    const previewLayer = document.getElementById('gallery-backdrop-preview');
    applyBackdropLayer(baseLayer, base);
    applyBackdropLayer(previewLayer, preview);
    if (previewLayer) previewLayer.classList.toggle('on', preview.id !== base.id);
    const screen = galleryScreen();
    if (screen) {
      screen.style.setProperty('--gal-accent', preview.accent);
      screen.style.setProperty('--gal-horizon', `${Math.round(((preview.stage && preview.stage.horizon) || 0.66) * 100)}%`);
      screen.dataset.equipped = base.id;
      screen.dataset.preview = preview.id;
    }
  }

  /**
   * The visible stage is measured, not guessed. The drawer takes its own space,
   * the dock takes its own space, and the arrows sit on the edges of what is
   * left. The canvas is inset between the two arrow columns, so a hand can
   * never end up under an arrow and the camera always centres the flyer in the
   * space the player can actually see.
   */
  function layoutGallery() {
    if (!gallery) return;
    const screen = galleryScreen();
    const stage = document.getElementById('gallery-stage');
    const topbar = document.getElementById('gallery-top');
    const dock = document.getElementById('gallery-dock');
    const drawer = document.getElementById('gallery-drawer');
    if (!screen || !stage) return;
    const sr = stage.getBoundingClientRect();
    const vw = Math.max(1, sr.width);
    const vh = Math.max(1, sr.height);
    let left = 10;
    let right = vw - 10;
    let top = 0;
    let bottom = vh - 10;
    let topRight = 0;
    const full = galleryFullView;
    if (full) {
      left = 0;
      right = vw;
      top = 0;
      bottom = vh;
    } else {
      if (topbar) {
        const tr = topbar.getBoundingClientRect();
        if (tr.height > 0) top = Math.max(0, tr.bottom - sr.top + 8);
      }
      if (galleryDrawerOpen && drawer && !drawer.classList.contains('hidden')) {
        const dr = drawer.getBoundingClientRect();
        if (isGalleryLandscape()) {
          right = Math.max(left + 180, Math.min(right, dr.left - sr.left - 10));
          topRight = Math.max(0, vw - right);
        } else {
          bottom = Math.max(top + 120, Math.min(bottom, dr.top - sr.top - 8));
        }
      } else if (dock) {
        const kr = dock.getBoundingClientRect();
        if (kr.height > 0) bottom = Math.max(top + 120, Math.min(bottom, kr.top - sr.top - 4));
      }
    }
    // While previewing with the drawer open the pill sits under the top bar;
    // start the actor's canvas below it so the head is never hidden by the pill.
    const topBase = top;
    if (!full && galleryDrawerOpen && previewedBackdrop().id !== equippedBackdrop().id) {
      top = Math.max(topBase, Math.min(bottom - 120, topBase + 54));
    }
    const visW = Math.max(160, right - left);
    const visH = Math.max(120, bottom - top);
    const gutter = full ? 0 : (visW >= 430 ? 58 : 50);
    const canvasW = Math.max(110, visW - gutter * 2);
    const canvasX = left + gutter;
    gallery.canvas.style.left = `${canvasX}px`;
    gallery.canvas.style.top = `${top}px`;
    gallery.canvas.style.width = `${canvasW}px`;
    gallery.canvas.style.height = `${visH}px`;
    gallery.frameH = visH;
    screen.style.setProperty('--cv-x', `${canvasX}px`);
    screen.style.setProperty('--cv-y', `${top}px`);
    screen.style.setProperty('--cv-w', `${canvasW}px`);
    screen.style.setProperty('--cv-h', `${visH}px`);
    screen.style.setProperty('--vis-x', `${left}px`);
    screen.style.setProperty('--vis-y', `${topBase}px`);
    screen.style.setProperty('--vis-w', `${visW}px`);
    screen.style.setProperty('--vis-h', `${visH}px`);
    screen.style.setProperty('--arrow-left', `${left}px`);
    screen.style.setProperty('--arrow-right', `${vw - right}px`);
    screen.style.setProperty('--arrow-top', `${top + visH * 0.5}px`);
    screen.style.setProperty('--vis-center-x', `${left + visW * 0.5}px`);
    screen.style.setProperty('--vis-center-y', `${top + visH * 0.5}px`);
    screen.style.setProperty('--cv-center-x', `${canvasX + canvasW * 0.5}px`);
    screen.style.setProperty('--cv-bottom', `${top + visH}px`);
    screen.style.setProperty('--cv-halo-y', `${top + visH * 0.47}px`);
    screen.style.setProperty('--gallery-top-right', `${topRight}px`);
  }

  /* ------------------------------------------------------ backdrop studio UI */

  function backdropStatus(b) {
    if (!b) return { key: 'locked', text: 'Locked' };
    if (b.id === equippedBackdrop().id) return { key: 'equipped', text: 'Equipped' };
    if (backdrops.owns(b.id)) return { key: 'owned', text: 'Owned' };
    return { key: 'locked', text: 'Locked' };
  }

  function galleryStatusMark(status) {
    if (status.key === 'equipped') {
      return '<span class="gal-status is-equipped"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>Equipped</span></span>';
    }
    if (status.key === 'owned') {
      return '<span class="gal-status is-owned"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg><span>Owned</span></span>';
    }
    return '<span class="gal-status is-locked"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><span>Locked</span></span>';
  }

  function filteredBackdrops() {
    if (galleryFilter === 'owned') return BACKDROPS.filter((b) => backdrops.owns(b.id));
    if (galleryFilter === 'shop') return BACKDROPS.filter((b) => !backdrops.owns(b.id));
    return BACKDROPS;
  }

  function galleryCardMarkup(b) {
    const status = backdropStatus(b);
    const previewing = b.id === previewedBackdrop().id;
    const price = formatBucks(b.price);
    const artLabel = status.key === 'locked'
      ? `Preview ${b.name} backdrop. Locked. ${price} Ouch Bucks.`
      : `Preview ${b.name} backdrop. ${status.text}.`;
    let action = '';
    if (status.key === 'owned') {
      action = `<button class="gal-card-action is-use" type="button" data-gal-action="use" data-scene-action="${b.id}" aria-label="Use ${b.name} backdrop">Use backdrop</button>`;
    } else if (status.key === 'locked') {
      action = `<button class="gal-card-action is-buy" type="button" data-gal-action="buy" data-scene-action="${b.id}" aria-label="Buy and use ${b.name} backdrop for ${price} Ouch Bucks"><span>Buy &amp; use</span><i aria-hidden="true">·</i><b>${price}</b></button>`;
    }
    const priceRow = status.key === 'locked'
      ? `<div class="gal-card-price">${noteMark(b.price, 'small')}<b>${price}</b><span>OUCH BUCKS</span></div>`
      : '';
    return `<article class="gal-card is-${status.key}${previewing ? ' is-preview' : ''}" data-scene="${b.id}" role="listitem">
      <button class="gal-card-art" type="button" data-gal-preview="${b.id}" aria-pressed="${previewing}" aria-label="${artLabel}">
        <img src="${b.image || ''}" alt="" loading="lazy" draggable="false">
      </button>
      <div class="gal-card-body">
        <b class="gal-card-name">${b.name}</b>
        <div class="gal-card-status">${galleryStatusMark(status)}</div>
        ${priceRow}
        ${action}
      </div>
    </article>`;
  }

  function paintGalleryFilterButtons() {
    for (const btn of root.querySelectorAll('#gallery-drawer-filters [data-gal-filter]')) {
      const on = btn.dataset.galFilter === galleryFilter;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  function paintGalleryCards({ preserveScroll = true, keepCurrentInView = false } = {}) {
    const tray = document.getElementById('gallery-scenes');
    if (!tray) return;
    const prevTop = preserveScroll ? tray.scrollTop : 0;
    const prevLeft = preserveScroll ? tray.scrollLeft : 0;
    paintGalleryFilterButtons();
    const items = filteredBackdrops();
    tray.innerHTML = items.length
      ? items.map(galleryCardMarkup).join('')
      : '<p class="gallery-empty">No backdrops in this filter yet.</p>';
    tray.scrollTop = prevTop;
    tray.scrollLeft = prevLeft;
    if (keepCurrentInView) scrollCurrentBackdropIntoView();
  }

  function refreshGalleryCardStates() {
    const tray = document.getElementById('gallery-scenes');
    if (!tray) return;
    const current = previewedBackdrop().id;
    for (const card of tray.querySelectorAll('.gal-card')) {
      const on = card.dataset.scene === current;
      card.classList.toggle('is-preview', on);
      const art = card.querySelector('[data-gal-preview]');
      if (art) art.setAttribute('aria-pressed', String(on));
    }
  }

  function scrollCurrentBackdropIntoView() {
    const tray = document.getElementById('gallery-scenes');
    const current = previewedBackdrop().id;
    if (!tray || tray.classList.contains('hidden')) return;
    const card = [...tray.querySelectorAll('.gal-card')].find((el) => el.dataset.scene === current);
    if (!card) return;
    const tr = tray.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    if (!tr.width || !tr.height) return;
    if (tray.scrollWidth > tray.clientWidth + 1 && cr.width > 0) {
      tray.scrollLeft += (cr.left + cr.width / 2) - (tr.left + tr.width / 2);
    }
    if (tray.scrollHeight > tray.clientHeight + 1 && cr.height > 0) {
      tray.scrollTop += (cr.top + cr.height / 2) - (tr.top + tr.height / 2);
    }
  }

  function paintGalleryDock() {
    const b = equippedBackdrop();
    const thumb = document.getElementById('gallery-backdrop-thumb');
    const name = document.getElementById('gallery-backdrop-name');
    const btn = document.getElementById('gallery-backdrops-open');
    if (thumb) {
      thumb.style.backgroundImage = b.image ? `url("${b.image}")` : 'none';
      thumb.style.backgroundPosition = `center ${b.stage ? b.stage.cropY : 60}%`;
      thumb.style.setProperty('--thumb-accent', b.accent);
    }
    if (name) name.textContent = b.name;
    if (btn) btn.setAttribute('aria-label', `Backdrops. Equipped: ${b.name}. Open the backdrop drawer.`);
  }

  function paintGalleryPreviewPill() {
    const pill = document.getElementById('gallery-preview-pill');
    const name = document.getElementById('gallery-preview-name');
    if (!pill) return;
    const preview = previewedBackdrop();
    const showing = preview.id !== equippedBackdrop().id && !galleryFullView;
    pill.classList.toggle('hidden', !showing);
    pill.setAttribute('aria-hidden', String(!showing));
    if (name) name.textContent = preview.name;
  }

  function paintGalleryShortfall() {
    const el = document.getElementById('gal-scene-short');
    if (!el) return;
    const b = previewedBackdrop();
    const confirmOpen = !document.getElementById('gal-confirm')?.classList.contains('hidden');
    const miss = Math.max(0, b.price - wallet.balance());
    const show = galleryDrawerOpen && !galleryFullView && !confirmOpen && !backdrops.owns(b.id) && miss > 0;
    if (!show) {
      el.classList.add('hidden');
      return;
    }
    const copy = document.getElementById('gal-scene-short-copy');
    if (copy) copy.textContent = `Need ${formatBucks(miss)} more Ouch Bucks`;
    el.classList.remove('hidden');
  }

  function setGalleryInfo(open, { focus = true } = {}) {
    galleryInfoOpen = !!open;
    const screen = galleryScreen();
    const panel = document.getElementById('gallery-info-pop');
    const btn = document.getElementById('gallery-info-btn');
    if (screen) screen.classList.toggle('info-open', galleryInfoOpen);
    if (panel) {
      panel.classList.toggle('hidden', !galleryInfoOpen);
      panel.setAttribute('aria-hidden', String(!galleryInfoOpen));
    }
    if (btn) btn.setAttribute('aria-expanded', String(galleryInfoOpen));
    if (focus) {
      if (galleryInfoOpen) document.getElementById('gallery-info-close')?.focus({ preventScroll: true });
      else document.getElementById('gallery-info-btn')?.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------- preview / drawer */

  function setGalleryPreview(id, { keepInView = false } = {}) {
    const b = backdropById(id);
    if (!b) return;
    const changed = previewedBackdrop().id !== id;
    if (changed) invalidateGalleryShare();
    galleryPreview = id;
    if (changed) {
      paintGalleryBackdrop();
      paintGalleryPreviewPill();
      paintGalleryShortfall();
      refreshGalleryCardStates();
      layoutGallery();
      frameGalleryModel();
      drawGallery();
    }
    if (keepInView) scrollCurrentBackdropIntoView();
  }

  function openGalleryDrawer() {
    if (galleryFullView || modalLock) return;
    if (galleryInfoOpen) setGalleryInfo(false, { focus: false });
    const drawer = document.getElementById('gallery-drawer');
    const screen = galleryScreen();
    if (!drawer || !screen) return;
    if (pendingScene) closeSceneConfirm({ focus: false });
    pendingScene = null;
    pendingScenePrice = 0;
    pendingSceneToken += 1;
    sceneBusy = false;
    invalidateGalleryShare();
    galleryFilter = 'all';
    galleryPreview = equippedBackdrop().id;
    galleryDrawerOpen = true;
    document.getElementById('gal-confirm')?.classList.add('hidden');
    drawer.classList.remove('hidden');
    drawer.setAttribute('aria-hidden', 'false');
    screen.classList.add('drawer-open');
    paintGalleryBackdrop();
    paintGalleryPreviewPill();
    paintGalleryCards({ preserveScroll: false });
    paintGalleryShortfall();
    layoutGallery();
    frameGalleryModel();
    drawGallery();
    scrollCurrentBackdropIntoView();
    try { drawer.focus({ preventScroll: true }); } catch (e) { drawer.focus(); }
  }

  function closeGalleryDrawer({ focus = true, skipPreviewReset = false } = {}) {
    const drawer = document.getElementById('gallery-drawer');
    const screen = galleryScreen();
    if (!galleryDrawerOpen) return;
    if (pendingScene) closeSceneConfirm({ focus: false });
    pendingScene = null;
    pendingScenePrice = 0;
    pendingSceneToken += 1;
    sceneBusy = false;
    closeModalLock(document.getElementById('gal-confirm'));
    document.getElementById('gal-confirm')?.classList.add('hidden');
    invalidateGalleryShare();
    galleryDrawerOpen = false;
    if (!skipPreviewReset) galleryPreview = equippedBackdrop().id;
    if (drawer) {
      drawer.classList.add('hidden');
      drawer.setAttribute('aria-hidden', 'true');
    }
    if (screen) screen.classList.remove('drawer-open');
    paintGalleryBackdrop();
    paintGalleryPreviewPill();
    paintGalleryShortfall();
    refreshGalleryCardStates();
    paintGalleryDock();
    layoutGallery();
    frameGalleryModel();
    drawGallery();
    if (focus) document.getElementById('gallery-backdrops-open')?.focus({ preventScroll: true });
  }

  function setGalleryFilter(filter) {
    invalidateGalleryShare();
    if (!['all', 'owned', 'shop'].includes(filter)) return;
    galleryFilter = filter;
    paintGalleryCards({ preserveScroll: false });
    paintGalleryShortfall();
    layoutGallery();
    frameGalleryModel();
    drawGallery();
    scrollCurrentBackdropIntoView();
  }

  /* ---------------------------------------------------------- scene purchase */

  function syncSceneConfirm() {
    const b = pendingScene ? backdropById(pendingScene) : null;
    const dialog = document.getElementById('gal-confirm');
    if (!b || !dialog) return;
    const balance = wallet.balance();
    const miss = Math.max(0, b.price - balance);
    const name = document.getElementById('gal-confirm-name');
    const kind = document.getElementById('gal-confirm-kind');
    const price = document.getElementById('gal-confirm-price');
    const bill = document.getElementById('gal-confirm-bill');
    const balanceEl = document.getElementById('gal-confirm-balance');
    const after = document.getElementById('gal-confirm-after');
    const confirm = document.getElementById('gal-confirm-buy');
    const bucks = document.getElementById('gal-confirm-bucks');
    const preview = document.getElementById('gal-confirm-preview');
    if (kind) kind.textContent = 'BACKDROP';
    if (name) name.textContent = b.name;
    if (price) price.textContent = formatBucks(b.price);
    if (bill) {
      const note = topNote(b.price);
      bill.setAttribute('style', noteVars(note));
      bill.innerHTML = noteSvg(note, 'chip');
    }
    if (balanceEl) balanceEl.textContent = formatBucks(balance);
    if (after) {
      after.textContent = miss > 0
        ? `Need ${formatBucks(miss)} more Ouch Bucks`
        : `Remaining balance: ${formatBucks(balance - b.price)} Ouch Bucks`;
      after.classList.toggle('short', miss > 0);
    }
    if (confirm) {
      const busy = sceneBusy;
      confirm.disabled = busy || miss > 0;
      confirm.textContent = busy ? 'CONFIRMING…' : 'CONFIRM & USE';
      confirm.dataset.scene = b.id;
      confirm.dataset.price = String(b.price);
      confirm.setAttribute('aria-label', `Confirm purchase and use ${b.name} backdrop for ${formatBucks(b.price)} Ouch Bucks`);
    }
    if (bucks) bucks.classList.toggle('hidden', miss <= 0 || sceneBusy);
    if (dialog) {
      dialog.dataset.pending = b.id;
      dialog.dataset.pendingPrice = String(pendingScenePrice || b.price);
    }
    if (preview) {
      preview.style.backgroundImage = b.image ? `url("${b.image}")` : 'none';
      preview.style.backgroundPosition = `center ${b.stage ? b.stage.cropY : 60}%`;
      preview.style.setProperty('--card-accent', b.accent);
      preview.setAttribute('role', 'img');
      preview.setAttribute('aria-label', `${b.name} backdrop artwork`);
    }
  }

  function openSceneConfirm(id) {
    const b = backdropById(id);
    const dialog = document.getElementById('gal-confirm');
    if (!b || !dialog || backdrops.owns(id)) return false;
    pendingScene = id;
    pendingScenePrice = b.price;
    pendingSceneToken += 1;
    sceneBusy = false;
    if (previewedBackdrop().id !== id) setGalleryPreview(id);
    syncSceneConfirm();
    dialog.classList.remove('hidden');
    dialog.setAttribute('aria-hidden', 'false');
    openModalLock(dialog, () => closeSceneConfirm());
    paintGalleryShortfall();
    const confirm = document.getElementById('gal-confirm-buy');
    const cancel = document.getElementById('gal-confirm-no');
    const first = confirm && !confirm.disabled ? confirm : cancel;
    if (first) {
      try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
    }
    return true;
  }

  function closeSceneConfirm({ focus = true } = {}) {
    const dialog = document.getElementById('gal-confirm');
    pendingSceneToken += 1;
    pendingScene = null;
    pendingScenePrice = 0;
    sceneBusy = false;
    closeModalLock(dialog);
    if (dialog) {
      dialog.classList.add('hidden');
      dialog.setAttribute('aria-hidden', 'true');
      delete dialog.dataset.pending;
      delete dialog.dataset.pendingPrice;
      const confirm = document.getElementById('gal-confirm-buy');
      if (confirm) {
        confirm.disabled = false;
        confirm.textContent = 'CONFIRM & USE';
      }
    }
    paintGalleryShortfall();
    if (focus && galleryDrawerOpen && state.current === 'gallery') {
      const card = document.querySelector(`#gallery-scenes [data-scene="${previewedBackdrop().id}"] [data-gal-action]`);
      if (card) try { card.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
      else document.getElementById('gallery-drawer-close')?.focus({ preventScroll: true });
    }
  }

  function buyPendingScene() {
    if (sceneBusy) return;
    const id = pendingScene;
    const dialog = document.getElementById('gal-confirm');
    const confirmBtn = document.getElementById('gal-confirm-buy');
    const token = pendingSceneToken;
    if (!id || !dialog || dialog.classList.contains('hidden') || state.current !== 'gallery' || document.hidden) {
      if (id || (dialog && !dialog.classList.contains('hidden'))) closeSceneConfirm({ focus: false });
      return;
    }
    if (!confirmBtn || confirmBtn.disabled) return;
    // Stale dialog or a changed pending id cannot charge.
    if (dialog.dataset.pending !== id || confirmBtn.dataset.scene !== id) {
      closeSceneConfirm();
      return;
    }
    // Read the catalog again at commit: id and price must still be exact.
    const b = backdropById(id);
    if (!b) {
      closeSceneConfirm();
      galleryNote('ROOM NOT FOUND');
      return;
    }
    if (backdrops.owns(id)) {
      closeSceneConfirm({ focus: false });
      galleryPreview = equippedBackdrop().id;
      refreshAfterEntitlementChange('backdrops', id, 'gallery');
      galleryNote(`${b.name} IS ALREADY YOURS`);
      return;
    }
    if (b.price !== pendingScenePrice) {
      pendingScenePrice = b.price;
      syncSceneConfirm();
      galleryNote('PRICE CHANGED — CONFIRM AGAIN');
      return;
    }
    const balance = wallet.balance();
    if (balance < b.price) {
      pendingScenePrice = b.price;
      syncSceneConfirm();
      galleryNote(`NEED ${formatBucks(b.price - balance)} MORE OUCH BUCKS — NOTHING WAS CHARGED`);
      return;
    }
    sceneBusy = true;
    syncSceneConfirm();
    let res = { ok: false, reason: 'failed' };
    try {
      // The wallet's atomic buy is the single debit+unlock transaction; the
      // shelf copy is written after it and recovered from the wallet if lost.
      res = backdrops.buy(id, wallet, { expectedPrice: b.price });
    } catch (e) {
      res = { ok: false, reason: 'failed' };
    }
    if (token !== pendingSceneToken) return;
    sceneBusy = false;
    if (res.ok) {
      closeModalLock(dialog);
      pendingScene = null;
      pendingScenePrice = 0;
      pendingSceneToken += 1;
      dialog.classList.add('hidden');
      dialog.setAttribute('aria-hidden', 'true');
      delete dialog.dataset.pending;
      galleryPreview = backdrops.chosen().id;
      closeGalleryDrawer({ focus: false, skipPreviewReset: true });
      refreshAfterEntitlementChange('backdrops', id, 'gallery');
      recordPurchase('backdrops', id, b.name, res.spent ?? b.price, res.balance ?? wallet.balance(), 'gallery');
      galleryNote(`${b.name} UNLOCKED`);
      return;
    }
    if (res.reason === 'owned') {
      closeSceneConfirm({ focus: false });
      galleryPreview = equippedBackdrop().id;
      refreshAfterEntitlementChange('backdrops', id, 'gallery');
      galleryNote(`${b.name} IS ALREADY YOURS`);
      return;
    }
    if (res.reason === 'insufficient') {
      syncSceneConfirm();
      galleryNote('NOT ENOUGH OUCH BUCKS — NOTHING WAS CHARGED');
      return;
    }
    syncSceneConfirm();
    galleryNote(
      res.reason === 'unknown' ? 'ROOM NOT FOUND'
        : res.reason === 'unsaved' ? 'COULD NOT SAVE — NOTHING WAS CHARGED'
          : res.reason === 'price-changed' ? 'PRICE CHANGED — CONFIRM AGAIN'
            : 'PURCHASE FAILED — NOTHING WAS CHARGED'
    );
  }

  function applyOwnedBackdrop(id) {
    if (modalLock) return;
    const b = backdropById(id);
    if (!b || !backdrops.owns(id)) return;
    invalidateGalleryShare();
    const res = backdrops.choose(id);
    if (!res.ok) {
      galleryNote(res.reason === 'unsaved' ? 'COULD NOT SAVE' : 'BACKDROP NOT AVAILABLE');
      return;
    }
    galleryPreview = backdrops.chosen().id;
    pendingScene = null;
    pendingScenePrice = 0;
    pendingSceneToken += 1;
    closeModalLock(document.getElementById('gal-confirm'));
    document.getElementById('gal-confirm')?.classList.add('hidden');
    closeGalleryDrawer({ focus: false, skipPreviewReset: true });
    refreshAfterEntitlementChange('backdrops', id, 'gallery');
    galleryNote(`${b.name} HUNG`);
  }

  /** A card artwork tap only previews: it never buys and never writes a save. */
  function handleGalleryScene(id) {
    if (modalLock) return;
    if (!backdropById(id)) return;
    if (galleryDrawerOpen) setGalleryPreview(id, { keepInView: true });
    else galleryPreview = equippedBackdrop().id;
  }

  function paintGalleryScene() {
    const scene = previewedBackdrop();
    paintGalleryBackdrop();
    paintGalleryDock();
    paintGalleryCards({ preserveScroll: true });
    paintGalleryShortfall();
    paintGalleryPreviewPill();
    const screen = galleryScreen();
    if (screen) screen.style.setProperty('--gal-accent', scene.accent);
    frameGalleryModel();
  }

  /** Leave for the currency packs and remember only the backdrop preview. */
  function galleryShortfallToBucks() {
    galleryReturn = { sceneId: previewedBackdrop().id, filter: galleryFilter };
    pendingScene = null;
    pendingScenePrice = 0;
    pendingSceneToken += 1;
    sceneBusy = false;
    const dialog = document.getElementById('gal-confirm');
    closeModalLock(dialog);
    if (dialog) {
      dialog.classList.add('hidden');
      dialog.setAttribute('aria-hidden', 'true');
      delete dialog.dataset.pending;
    }
    invalidateGalleryShare();
    storeReturn = 'gallery';
    show('bucks');
  }

  /** Repaint every screen that shows ownership or balance after a commit. */
  function refreshAfterEntitlementChange(kind, id, source) {
    try { paintWallet(); } catch (e) { /* screen not ready */ }
    if (state.current === 'gallery' && gallery) {
      try {
        paintGalleryBackdrop();
        paintGalleryDock();
        paintGalleryCards({ preserveScroll: true });
        paintGalleryBuy();
        paintGalleryShortfall();
        paintGalleryPreviewPill();
        frameGalleryModel();
      } catch (e) { /* gallery repaint deferred to next frame */ }
    }
    if (rosterPending) {
      try { syncRosterSheet(); } catch (e) { /* closed */ }
    }
    if (state.current === 'characters') {
      try { paintRoster({ immediate: true }); } catch (e) { /* roster repaint deferred */ }
    }
    if (state.current === 'store') {
      try { renderShop(); } catch (e) { /* shop repaint deferred */ }
      if (shopFlyerId) { try { syncShopFlyer(); } catch (e) { /* card closed */ } }
    } else {
      try { paintShopCounts(); } catch (e) { /* counts not mounted */ }
    }
    if (shopUI && shopUI.pending) {
      try { syncShopSheet(); } catch (e) { /* closed */ }
    }
    if (pendingScene) {
      try { syncSceneConfirm(); } catch (e) { /* closed */ }
    }
    if (state.current === 'levels') {
      try { paintLevels(); } catch (e) { /* levels deferred */ }
    }
    if (state.current === 'title') {
      try { paintTitle(); } catch (e) { /* title deferred */ }
    }
    if (kind === 'characters' || kind === 'backdrops' || kind === 'levels') {
      // keep the browsed gallery rail and roster visuals in step if they exist
      try { if (gallery && gallery.model) frameGalleryModel(); } catch (e) { /* no gallery */ }
    }
  }

  /* -------------------------------------------------------------- load state */

  function setGalleryLoadState(id, status) {
    flyerPreview.galleryLoad = { id: id || null, status };
    const pill = document.getElementById('gallery-load-pill');
    if (!pill) return;
    const visible = status === 'loading' || status === 'error';
    pill.classList.toggle('hidden', !visible);
    pill.classList.toggle('is-error', status === 'error');
    pill.disabled = status === 'loading';
    pill.textContent = status === 'loading' ? 'LOADING DETAIL…' : 'RETRY FULL PREVIEW';
    pill.dataset.flyer = id || '';
  }

  function requestGalleryHero(character, request, { force = false } = {}) {
    const id = character.id;
    if (isSkinnedHeroReady(id)) {
      setGalleryLoadState(id, 'ready');
      return;
    }
    setGalleryLoadState(id, 'loading');
    const load = force ? retrySkinnedHero : preloadSkinnedHero;
    load(id, { priority: 0, preview: true }).then(() => {
      if (request !== galleryRequest || state.current !== 'gallery') return;
      if (!CHARACTERS[galleryIndex] || CHARACTERS[galleryIndex].id !== character.id) return;
      if (!gallery || !gallery.model) return;
      if (gallery.model.userData.flyerId !== character.id) return;
      if (gallery.model.userData.skinned) {
        setGalleryLoadState(id, 'ready');
        return;
      }
      let next = null;
      try {
        next = makeModel(getParts(), character);
      } catch (err) {
        if (next) disposeCharacterVisual(next);
        setGalleryLoadState(id, 'error');
        return;
      }
      if (!next || !next.userData.skinned) {
        if (next) disposeCharacterVisual(next);
        setGalleryLoadState(id, 'error');
        return;
      }
      const old = gallery.model;
      // Swap only the actor: spin, camera, backdrop and any pending tap stay
      // exactly where they are while the detailed model takes over.
      next.position.copy(old.position);
      // The viewer group owns the player's drag angle; the actor itself always
      // faces forward. Drop the placeholder's residual pose turn, then let the
      // new actor take over the transform.
      old.rotation.set(0, 0, 0);
      next.rotation.copy(old.rotation);
      next.scale.copy(old.scale);
      next.userData.frontYaw = old.userData.frontYaw;
      gallery.viewer.add(next);
      gallery.viewer.remove(old);
      gallery.model = next;
      const swappedV2 = volumeTwoPreviewFor(next);
      if (swappedV2) swappedV2.perform();
      disposeCharacterVisual(old);
      setGalleryLoadState(id, 'ready');
      if (galleryLost) {
        paintPreviewFallback('gallery', character);
      } else {
        frameGalleryModel();
        drawGallery();
      }
      invalidateGalleryShare();
    }).catch(() => {
      if (request !== galleryRequest || state.current !== 'gallery') return;
      if (!CHARACTERS[galleryIndex] || CHARACTERS[galleryIndex].id !== character.id) return;
      if (gallery && gallery.model && gallery.model.userData.flyerId !== character.id) return;
      setGalleryLoadState(id, 'error');
    });
  }

  function retryGalleryHero() {
    if (state.current !== 'gallery') return;
    const character = CHARACTERS[galleryIndex];
    if (!character) return;
    if (isSkinnedHeroReady(character.id)) {
      setGalleryLoadState(character.id, 'ready');
      return;
    }
    requestGalleryHero(character, galleryRequest, { force: true });
  }

  function paintGalleryInfo(character) {
    const quote = document.getElementById('gallery-quote');
    const meta = document.getElementById('gallery-meta');
    const desc = document.getElementById('gallery-desc');
    if (quote) quote.textContent = character.quote || character.tagline || '';
    if (meta) meta.textContent = character.personality || character.tagline || '';
    if (desc) desc.textContent = character.description || '';
  }

  function showGalleryCharacter(index = galleryIndex, opts = {}) {
    if (!gallery && !galleryUnavailable) return;
    cancelGalleryPress();
    const request = ++galleryRequest;
    invalidateGalleryShare();
    if (rosterPending) closeRosterSheet({ focus: false });
    const prevId = CHARACTERS[galleryIndex] ? CHARACTERS[galleryIndex].id : null;
    galleryIndex = (index + CHARACTERS.length) % CHARACTERS.length;
    const character = CHARACTERS[galleryIndex];
    const selection = flyerSelectionFor(character);
    // A selection carries its own idle and animation key before any tap, so a
    // new flyer never inherits the previous flyer's idle.
    galleryGestureKind = selection.idleKey;
    galleryGestureAt = 0;
    if (gallery && gallery.model) {
      if (gallery.model.userData.performance) gallery.model.userData.performance.dispose();
      gallery.viewer.remove(gallery.model);
      disposeCharacterVisual(gallery.model);
      gallery.model = null;
    }
    // A quick change of flyer drops the old flyer's pending download instead
    // of letting it finish behind the new preview.
    if (prevId && prevId !== character.id && !isSkinnedHeroReady(prevId)) cancelSkinnedHeroLoad(prevId);
    if (gallery && !galleryUnavailable) {
      const model = makeModel(getParts(), character);
      model.rotation.set(0, 0, 0);
      gallery.viewer.add(model);
      gallery.model = model;
      // Every newly opened flyer faces forward; the previous angle never follows.
      setGallerySpin(0);
      gallery.perfAt = 0;
      perfFreeze.gallery = null;
      ensurePerformance(model);
      const v2Preview = volumeTwoPreviewFor(model);
      if (v2Preview) v2Preview.perform();
      paintPerformanceReplay('gallery', character);

      // On-demand preview: the selected flyer asks for its GLB at top priority,
      // even when it is locked. A late result is ignored if the player has
      // already moved to another flyer or screen.
      if (!isSkinnedHeroReady(character.id)) requestGalleryHero(character, request);
      else setGalleryLoadState(character.id, 'ready');
      const galleryIds = CHARACTERS.map((c) => c.id);
      const n = galleryIds.length;
      cancelBackgroundSkinnedHeroes(n > 1
        ? [character.id, galleryIds[(galleryIndex - 1 + n) % n], galleryIds[(galleryIndex + 1) % n]]
        : [character.id]);
      preloadAdjacentSkinnedHeroes(CHARACTERS.map((c) => c.id), galleryIndex, { priority: 2, maxBackground: 1 });

      layoutGallery();
      frameGalleryModel();
    } else {
      setGalleryLoadState(character.id, 'ready');
    }

    const name = document.getElementById('gallery-name');
    const count = document.getElementById('gallery-count');
    if (name) name.textContent = character.name;
    if (count) count.textContent = `${galleryIndex + 1} / ${CHARACTERS.length}`;
    const rarity = document.getElementById('gallery-rarity');
    if (rarity) {
      const r = RARITY[character.rarity] || RARITY.common;
      rarity.textContent = r.label;
      rarity.style.setProperty('--rarity', r.color);
    }
    paintGalleryInfo(character);
    paintGalleryBuy();
    paintGalleryPreviewPill();
    paintGalleryShortfall();
    galleryNote('');
    layoutGallery();
    if (galleryLost || galleryUnavailable) paintPreviewFallback('gallery', character);
    else drawGallery();
    if (!opts.silentCue) playFlyerCue(character, 'gallery-select');
  }

  function galleryNote(text) {
    const el = document.getElementById('gallery-note');
    if (!el) return;
    clearTimeout(galleryNoteTimer);
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
    if (text) {
      galleryNoteTimer = setTimeout(() => {
        el.textContent = '';
        el.classList.add('hidden');
      }, 2800);
    }
  }

  // The flyer's own purchase/equip button stays separate from the backdrop
  // drawer and uses the same wallet-safe flow as Choose Your Flyer.
  function paintGalleryBuy() {
    const buy = document.getElementById('gallery-buy');
    if (!buy) return;
    const panel = document.getElementById('gallery-panel');
    const shortEl = document.getElementById('gallery-short');
    const c = CHARACTERS[galleryIndex];
    buy.classList.remove('equip', 'unlock', 'equipped', 'store');
    buy.disabled = false;
    if (!c) {
      buy.textContent = '';
      buy.disabled = true;
      if (shortEl) shortEl.classList.add('hidden');
      return;
    }
    const balance = wallet.balance();
    const owned = roster.owns(c.id);
    const equipped = roster.selected().id === c.id;
    const short = !owned && balance < c.price;
    const ownedCount = document.getElementById('gallery-owned');
    if (ownedCount) ownedCount.textContent = `${CHARACTERS.filter((f) => roster.owns(f.id)).length} OWNED`;
    if (panel) {
      panel.classList.toggle('owned', owned);
      panel.classList.toggle('short', short);
    }
    document.getElementById('gallery-lock')?.classList.toggle('on', !owned);
    if (shortEl) {
      shortEl.innerHTML = short
        ? `<span class="short-miss">NEED ${formatBucks(c.price - balance)} MORE</span><span class="short-have">YOU HAVE ${formatBucks(balance)}</span>`
        : '';
      shortEl.classList.toggle('hidden', !short);
    }
    if (equipped) {
      buy.textContent = 'EQUIPPED \u2713';
      buy.disabled = true;
      buy.classList.add('equipped');
      buy.setAttribute('aria-label', `${c.name} is equipped`);
    } else if (owned) {
      buy.textContent = 'EQUIP';
      buy.classList.add('equip');
      buy.setAttribute('aria-label', `Equip ${c.name}`);
    } else if (short) {
      buy.textContent = 'GET OUCH BUCKS';
      buy.classList.add('store');
      buy.setAttribute('aria-label', `Not enough Ouch Bucks — ${formatBucks(c.price - balance)} more needed. Open the store.`);
    } else {
      buy.innerHTML = `<i class="coin" aria-hidden="true"><i class="note"></i></i><span>PURCHASE</span><i class="buy-sep" aria-hidden="true">·</i><b class="buy-amount">${formatBucks(c.price)}</b>`;
      buy.classList.add('unlock');
      buy.setAttribute('aria-label', `Purchase ${c.name} for ${formatBucks(c.price)} Ouch Bucks`);
    }
    paintGalleryShortfall();
    layoutGallery();
  }

  function handleGalleryBuy() {
    const c = CHARACTERS[galleryIndex];
    if (!c) return;
    if (roster.selected().id === c.id) return;
    if (roster.owns(c.id)) {
      roster.select(c.id);
      paintGalleryBuy();
      galleryNote(`${c.name} EQUIPPED`);
      return;
    }
    openRosterSheet(c, 'gallery');
  }

  /** Browse: one flyer either way, with a short dip so the change reads. */
  function stepGallery(delta) {
    if (!gallery && !galleryUnavailable) return;
    cancelGalleryPress();
    const stage = document.querySelector('.screen.gallery .gallery-stage');
    const next = galleryIndex + delta;
    if (!stage || galleryShift || stillMotion()) {
      clearTimeout(galleryShift);
      galleryShift = 0;
      // a quick second tap must not leave the stage hidden: the dip is cleared
      // before the next flyer is shown
      if (stage) stage.classList.remove('is-shifting');
      showGalleryCharacter(next);
      return;
    }
    stage.classList.add('is-shifting');
    galleryShift = setTimeout(() => {
      galleryShift = 0;
      showGalleryCharacter(next);
      stage.classList.remove('is-shifting');
    }, 130);
  }

  function galleryTotal(kind) {
    const seq = SEQUENCES[kind];
    return seq ? seq.reduce((sum, step) => sum + step.d, 0) : 0;
  }

  /** A tap on the flyer plays their own selection move, then hands back to idle. */
  function playGalleryGesture(source = 'gallery-tap') {
    const c = CHARACTERS[galleryIndex];
    if (!c) return false;
    if (galleryShareHold) invalidateGalleryShare();
    const model = gallery && gallery.model;
    const perf = model && ensurePerformance(model);
    if (perf) {
      // same performance as Choose Your Flyer; a second tap while it runs is ignored,
      // while the Replay button safely restarts the act from the top
      const started = source === 'gallery-replay' ? perf.replay(source) : perf.play(source);
      if (started) drawGallery();
      return started;
    }
    if (volumeTwoPreviewFor(model)) {
      const started = startVolumeTwoAct(model, source);
      if (started) {
        playFlyerCue(c, source);
        drawGallery();
      }
      return started;
    }
    const selection = flyerSelectionFor(c);
    galleryGestureKind = selection.idleKey;
    galleryGestureAt = performance.now();
    playFlyerCue(c, source);
    drawGallery();
    return true;
  }

  function sizeGallery() {
    if (!gallery) return;
    const rect = gallery.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (gallery.w === w && gallery.h === h) return;
    gallery.w = w;
    gallery.h = h;
    gallery.renderer.setSize(w, h, false);
    gallery.cam.aspect = w / h;
    gallery.cam.updateProjectionMatrix();
  }

  function drawGallery() {
    // A lost preview never draws: the cached portrait fallback covers it, and
    // the screen stays usable. The renderer is used again only after restore.
    if (!gallery || galleryLost) return;
    sizeGallery();
    const model = gallery.model;
    if (model) {
      const now = performance.now();
      const time = now / 1000;
      if (perfFreeze.gallery) {
        if (applyPerfFreeze('gallery')) {
          gallery.renderer.render(gallery.scene, gallery.cam);
          noteGalleryFrame();
          return;
        }
      }
      // A share photograph freezes the visible moment before the asynchronous
      // encode starts. While held, do not advance the pose or the spin.
      if (galleryShareHold) {
        if (gallery.viewer) gallery.viewer.rotation.y = state.spin;
        gallery.renderer.render(gallery.scene, gallery.cam);
        noteGalleryFrame();
        return;
      }
      const perf = ensurePerformance(model);
      if (perf) {
        // Phase 3 controller owns the body: full-body clip, idle, settle blend.
        // It receives the true frame delta (paused in the background) so the
        // same performance runs at the same speed on any device.
        const dt = gallery.perfAt ? Math.min(0.1, Math.max(0, (now - gallery.perfAt) / 1000)) : 0;
        gallery.perfAt = now;
        perf.update(dt, { reducedMotion: stillMotion(), paused: document.hidden });
        if (gallery.viewer) gallery.viewer.rotation.y = state.spin;
        gallery.renderer.render(gallery.scene, gallery.cam);
        noteGalleryFrame();
        return;
      }
      const v2 = volumeTwoPreviewFor(model);
      if (v2) {
        // Volume 2: the supplied flyerPreview drives Idle, Showtime, morphs and
        // the menu prop, while the viewer group keeps the player's drag angle.
        const dt = gallery.perfAt ? Math.min(0.1, Math.max(0, (now - gallery.perfAt) / 1000)) : 0;
        gallery.perfAt = now;
        v2.tick(dt, { reducedMotion: stillMotion(), paused: document.hidden });
        model.position.set(0, 0.86, 0);
        model.rotation.set(0, 0, 0);
        model.scale.set(1, 1, 1);
        if (gallery.viewer) gallery.viewer.rotation.y = state.spin;
        gallery.renderer.render(gallery.scene, gallery.cam);
        noteGalleryFrame();
        return;
      }
      // a tap plays the flyer's own move; the rest of the time they breathe
      const t = galleryGestureAt ? (now - galleryGestureAt) / 1000 : 99;
      const pose = poseFor(galleryGestureKind, t);
      const total = galleryTotal(galleryGestureKind);
      const settle = total && t < total ? Math.max(0, Math.min(1, (t - (total - 0.45)) / 0.45)) : 1;
      if (settle > 0) {
        const idle = idleMotion(time, galleryIndex * 1.7, galleryGestureKind);
        for (const key of IDLE_KEYS) pose[key] = (pose[key] || 0) + idle[key] * settle;
      }
      applyPose(model, pose, time);
      model.rotation.y = pose.turn;
      if (gallery.viewer) gallery.viewer.rotation.y = state.spin;
    }
    gallery.renderer.render(gallery.scene, gallery.cam);
    noteGalleryFrame();
  }

  function startGalleryLoop() {
    if (!gallery || state.current !== 'gallery' || galleryLost || document.hidden) {
      galleryLoopRunning = false;
      gfxMarkLoop('gallery-preview', false);
      return;
    }
    if (galleryLoopRunning) return;
    galleryLoopRunning = true;
    gfxMarkLoop('gallery-preview', () => galleryLoopRunning && state.current === 'gallery' && !document.hidden && !galleryLost);
    // a slow turn on a menu card does not need a phone's full frame rate, and the
    // gallery canvas is the largest thing this menu draws: 30 fps, and none at all
    // while the app is in the background or the context is lost
    let galLast = 0;
    const loopToken = ++galleryLoop;
    const loop = (now = 0) => {
      if (state.current !== 'gallery' || loopToken !== galleryLoop || galleryLost || document.hidden) {
        if (loopToken === galleryLoop) {
          galleryLoopRunning = false;
          gfxMarkLoop('gallery-preview', false);
        }
        return;
      }
      if (now - galLast < 30) {
        galleryRaf = requestAnimationFrame(loop);
        return;
      }
      galLast = now;
      // No auto-spin, drift or decay here: the viewer only turns while a drag
      // is active, and stops exactly where the pointer released.
      drawGallery();
      if (!galleryLoopRunning || galleryLost || state.current !== 'gallery' || document.hidden) return;
      galleryRaf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(galleryRaf);
    loop(performance.now());
  }

  function stopGalleryLoop() {
    galleryLoop += 1;
    galleryLoopRunning = false;
    cancelAnimationFrame(galleryRaf);
    gfxMarkLoop('gallery-preview', false);
  }

  function startGallery() {
    if (!gallery && !galleryUnavailable) {
      gallery = buildGallery();
      if (!gallery) {
        galleryUnavailable = true;
        galleryLost = true;
        gfxTrace('preview-unavailable', { owner: 'gallery' });
      }
    }
    cancelGalleryPress();
    preloadBackdrops();
    const screen = galleryScreen();
    const drawer = document.getElementById('gallery-drawer');
    if (galleryFullView) {
      galleryFullView = false;
    }
    galleryFolded = false;
    clearTimeout(galleryFullHintTimer);
    document.getElementById('gallery-full-hint')?.classList.add('hidden');
    const confirmDialog = document.getElementById('gal-confirm');
    closeModalLock(confirmDialog);
    if (confirmDialog) {
      confirmDialog.classList.add('hidden');
      confirmDialog.setAttribute('aria-hidden', 'true');
      delete confirmDialog.dataset.pending;
      delete confirmDialog.dataset.pendingPrice;
      const confirmBtn = document.getElementById('gal-confirm-buy');
      if (confirmBtn) { confirmBtn.disabled = false; confirmBtn.textContent = 'CONFIRM & USE'; }
    }
    document.getElementById('gallery-info-pop')?.classList.add('hidden');
    document.getElementById('gallery-note')?.classList.add('hidden');
    if (screen) {
      screen.classList.remove('is-fullview', 'drawer-open', 'info-open');
      screen.removeAttribute('inert');
    }
    galleryInfoOpen = false;
    galleryDrawerOpen = false;
    pendingScene = null;
    pendingScenePrice = 0;
    pendingSceneToken += 1;
    sceneBusy = false;
    invalidateGalleryShare();
    const button = document.getElementById('gallery-info-btn');
    if (button) button.setAttribute('aria-expanded', 'false');
    const ret = galleryReturn && backdropById(galleryReturn.sceneId) ? galleryReturn : null;
    galleryReturn = null;
    galleryFilter = ret && ['all', 'owned', 'shop'].includes(ret.filter) ? ret.filter : 'all';
    // Restore the previewed backdrop from a shortfall trip. No pending
    // purchase survives the trip and no confirmation opens automatically.
    galleryPreview = ret ? ret.sceneId : equippedBackdrop().id;
    if (drawer) {
      drawer.classList.add('hidden');
      drawer.setAttribute('aria-hidden', 'true');
    }
    // Open on the flyer the player is actually flying (unless a shortfall trip
    // is restoring the exact flyer they were looking at), so the Store, the
    // Gallery and Choose Your Flyer all agree on the selected flyer.
    if (!ret) {
      const equippedAt = CHARACTERS.findIndex((c) => c.id === roster.selected().id);
      if (equippedAt >= 0) galleryIndex = equippedAt;
    }
    paintGalleryScene();
    showGalleryCharacter(galleryIndex);
    if (ret) {
      galleryDrawerOpen = true;
      if (drawer) {
        drawer.classList.remove('hidden');
        drawer.setAttribute('aria-hidden', 'false');
      }
      if (screen) screen.classList.add('drawer-open');
      paintGalleryCards({ preserveScroll: false, keepCurrentInView: true });
      paintGalleryShortfall();
      layoutGallery();
      frameGalleryModel();
      drawGallery();
      try { drawer?.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
    }
    if (!galleryLost) {
      hidePreviewFallback('gallery');
      startGalleryLoop();
    } else {
      paintPreviewFallback('gallery', galleryPortraitCandidate());
    }
  }

  function stopGallery() {
    cancelGalleryPress();
    stopGalleryLoop();
    galleryRequest += 1;
    cancelBackgroundSkinnedHeroes([]);
    if (galleryLost) hidePreviewFallback('gallery');
    invalidateGalleryShare();
    pendingSceneToken += 1;
    pendingScene = null;
    pendingScenePrice = 0;
    sceneBusy = false;
    closeModalLock(document.getElementById('gal-confirm'));
    if (state.current !== 'bucks') galleryReturn = null;
    setGalleryLoadState(null, 'ready');
    clearTimeout(galleryFullHintTimer);
    galleryFullHintTimer = 0;
    clearTimeout(galleryShift);
    galleryShift = 0;
    galleryGestureAt = 0;
    perfFreeze.gallery = null;
    galleryDrawerOpen = false;
    galleryInfoOpen = false;
    galleryFullView = false;
    galleryFullSnapshot = null;
    const screen = galleryScreen();
    if (screen) {
      screen.classList.remove('is-fullview', 'drawer-open', 'info-open');
      screen.removeAttribute('inert');
    }
    for (const id of ['gallery-full-hint', 'gallery-preview-pill', 'gal-confirm', 'gallery-note', 'gallery-share-ready']) {
      document.getElementById(id)?.classList.add('hidden');
    }
    const stopConfirm = document.getElementById('gal-confirm');
    if (stopConfirm) {
      stopConfirm.setAttribute('aria-hidden', 'true');
      delete stopConfirm.dataset.pending;
      delete stopConfirm.dataset.pendingPrice;
    }
    document.getElementById('gallery-drawer')?.classList.add('hidden');
    document.getElementById('gallery-drawer')?.setAttribute('aria-hidden', 'true');
    ['gallery-top', 'gallery-dock', 'gallery-drawer', 'gallery-info-pop', 'gallery-preview-pill', 'gallery-note', 'gallery-face-front'].forEach((id) => {
      document.getElementById(id)?.removeAttribute('inert');
    });
    // The preview model is not needed off screen: remove it and release its
    // pin so the asset can be evicted cleanly when the cache needs room.
    if (gallery && gallery.model) {
      if (gallery.model.userData.performance) gallery.model.userData.performance.dispose();
      gallery.viewer.remove(gallery.model);
      disposeCharacterVisual(gallery.model);
      gallery.model = null;
    }
    if (gallery && gallery.viewer) gallery.viewer.rotation.y = 0;
    state.spin = 0;
    paintGalleryFaceFront();
    document.querySelector('.screen.gallery .gallery-stage')?.classList.remove('is-shifting');
  }

  /*
   * The share picture: the chosen room and the flyer, and nothing else. No
   * menu text, chips, arrows, plate or buttons. The 1080x1350 frame is frozen
   * synchronously before the backdrop image and JPEG encode run asynchronously,
   * so later pose, angle, flyer or room changes cannot leak into the export.
   */
  const GALLERY_SHOT_W = 1080;
  const GALLERY_SHOT_H = 1350;
  const backdropImageCache = new Map();

  function loadBackdropImage(src) {
    if (!src) return Promise.resolve(null);
    if (backdropImageCache.has(src)) return Promise.resolve(backdropImageCache.get(src));
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { backdropImageCache.set(src, img); resolve(img); };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  /** World-space samples of the posed flyer, including every accessory mesh. */
  function galleryActorWorldPoints(model) {
    const pts = [];
    if (!model) return pts;
    model.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    const hero = model.userData && model.userData.skinned;
    const heroMeshes = new Set();
    if (hero && hero.meshes && hero.meshes.length) {
      hero.root.updateMatrixWorld(true);
      for (const mesh of hero.meshes) {
        heroMeshes.add(mesh);
        const pos = mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position;
        if (!pos) continue;
        const step = Math.max(1, Math.floor(pos.count / 900));
        for (let i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i);
          if (mesh.applyBoneTransform) mesh.applyBoneTransform(i, v);
          v.applyMatrix4(mesh.matrixWorld);
          pts.push(v.clone());
        }
      }
    }
    // Accessories and any other attached visible mesh outside the skinned set.
    model.traverse((node) => {
      if (!node.isMesh || heroMeshes.has(node)) return;
      const pos = node.geometry && node.geometry.attributes && node.geometry.attributes.position;
      if (!pos) return;
      const step = Math.max(1, Math.floor(pos.count / 450));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i);
        v.applyMatrix4(node.matrixWorld);
        pts.push(v.clone());
      }
    });
    if (!pts.length) {
      const box = new THREE.Box3().setFromObject(model);
      if (!box.isEmpty()) {
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
          pts.push(new THREE.Vector3(x, y, z));
        }
      }
    }
    return pts;
  }

  /**
   * Keep the live camera angle and elevation, but fit the 4:5 export frame to
   * the posed flyer's actual extremities and accessories with a 7% margin.
   */
  function fittedGalleryCamera(model, liveCam, aspect) {
    const cam = liveCam.clone();
    cam.aspect = aspect;
    const fov = (cam.fov * Math.PI) / 180;
    const half = Math.tan(fov / 2);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(liveCam.quaternion).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(liveCam.quaternion).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(liveCam.quaternion).normalize();
    const pts = galleryActorWorldPoints(model);
    if (!pts.length) {
      cam.position.copy(liveCam.position);
      cam.quaternion.copy(liveCam.quaternion);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      return { cam, bounds: null, samples: 0 };
    }
    const box = new THREE.Box3().setFromPoints(pts);
    const center = box.getCenter(new THREE.Vector3());
    let maxX = 0;
    let maxY = 0;
    let depthR = 0;
    for (const p of pts) {
      const d = p.clone().sub(center);
      maxX = Math.max(maxX, Math.abs(d.dot(right)));
      maxY = Math.max(maxY, Math.abs(d.dot(up)));
      depthR = Math.max(depthR, Math.abs(d.dot(forward)));
    }
    const margin = 0.86;
    let dist = depthR + Math.max(maxY / (half * margin), maxX / (half * aspect * margin));
    const apply = () => {
      cam.position.copy(center).addScaledVector(forward, -dist);
      // Copying the quaternion preserves the exact live viewing angle and roll.
      cam.quaternion.copy(liveCam.quaternion);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
    };
    apply();
    for (let iter = 0; iter < 5; iter += 1) {
      let worst = 0;
      for (const p of pts) {
        const q = p.clone().project(cam);
        worst = Math.max(worst, Math.abs(q.x) / 0.88, Math.abs(q.y) / 0.88);
      }
      if (worst <= 1) break;
      dist *= 1 + Math.min(0.8, (worst - 1) * 1.25 + 0.02);
      apply();
    }
    let bounds = null;
    for (const p of pts) {
      const q = p.clone().project(cam);
      if (!bounds) bounds = { minX: q.x, maxX: q.x, minY: q.y, maxY: q.y };
      else {
        bounds.minX = Math.min(bounds.minX, q.x); bounds.maxX = Math.max(bounds.maxX, q.x);
        bounds.minY = Math.min(bounds.minY, q.y); bounds.maxY = Math.max(bounds.maxY, q.y);
      }
    }
    return { cam, bounds, samples: pts.length };
  }

  /** Render the pose once, synchronously, into a frozen transparent canvas. */
  function renderGalleryActorSnapshot(model, cam, w, h) {
    const r = gallery && gallery.renderer;
    if (!r || !model || !gallery) return null;
    const prev = new THREE.Vector2();
    r.getSize(prev);
    const prevRatio = r.getPixelRatio();
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');
    try {
      r.setPixelRatio(1);
      r.setSize(w, h, false);
      r.render(gallery.scene, cam);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(r.domElement, 0, 0, w, h);
      return out;
    } catch (e) {
      return null;
    } finally {
      r.setPixelRatio(prevRatio);
      r.setSize(prev.x, prev.y, false);
      if (gallery) { gallery.w = 0; gallery.h = 0; }
      try { r.render(gallery.scene, gallery.cam); } catch (e) { /* next frame repaints */ }
    }
  }

  function galleryShotSignature(model, character, scene, spinValue) {
    const spin = spinValue !== undefined ? spinValue : Math.round(state.spin * 10000) / 10000;
    const perf = performanceSummary(model);
    const perfKey = perf ? `${perf.id}:${perf.playing ? 1 : 0}:${perf.phase}:${perf.time}:${perf.beat || ''}` : 'none';
    const cam = gallery && gallery.cam;
    const camKey = cam
      ? [cam.position.x, cam.position.y, cam.position.z, cam.fov, cam.aspect].map((v) => Number(v).toFixed(3)).join(',')
      : '';
    return [
      character && character.id, model && model.uuid, model && model.userData && model.userData.serial,
      scene && scene.id, spin, perfKey, galleryGestureKind, galleryGestureAt || 0, camKey,
      galleryFullView ? 1 : 0, galleryDrawerOpen ? 1 : 0,
    ].join('|');
  }

  /**
   * Freeze everything the export needs before any await: the actor pixels,
   * chosen flyer, chosen backdrop, angle and pose metadata. Nothing below reads
   * the live gallery model or backdrop again after this returns.
   */
  function createGalleryShotSnapshot() {
    const model = gallery && gallery.model;
    const character = CHARACTERS[galleryIndex];
    const scene = previewedBackdrop();
    if (!gallery || !model || !character || !scene) return null;
    if (gallery.viewer) gallery.viewer.updateMatrixWorld(true);
    const fitted = fittedGalleryCamera(model, gallery.cam, GALLERY_SHOT_W / GALLERY_SHOT_H);
    const actorCanvas = renderGalleryActorSnapshot(model, fitted.cam, GALLERY_SHOT_W, GALLERY_SHOT_H);
    if (!actorCanvas) return null;
    const spin = Math.round(state.spin * 10000) / 10000;
    const meta = {
      characterId: character.id,
      characterName: character.name,
      backdropId: scene.id,
      backdropName: scene.name,
      spin,
      performance: performanceSummary(model),
      fullView: galleryFullView,
      bounds: fitted.bounds,
      samples: fitted.samples,
      accessories: Array.isArray(model.userData && model.userData.accessories) ? [...model.userData.accessories] : [],
      accessorySockets: model.userData && model.userData.accessorySockets ? Object.keys(model.userData.accessorySockets).length : 0,
      footY: (() => {
        try {
          const foot = new THREE.Vector3(0, 0, 0).project(fitted.cam);
          return Math.round(((1 - foot.y) * 0.5) * GALLERY_SHOT_H);
        } catch (e) { return null; }
      })(),
      at: Date.now(),
    };
    meta.key = galleryShotSignature(model, character, scene, spin);
    return { character, scene, actorCanvas, meta };
  }

  async function composeGalleryShot(snapshot) {
    const W = GALLERY_SHOT_W;
    const H = GALLERY_SHOT_H;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d');
    const scene = snapshot.scene;
    ctx.fillStyle = '#0a0712';
    ctx.fillRect(0, 0, W, H);

    // The room painting, full height (4:5 centre crop of the square artwork).
    const img = await loadBackdropImage(scene.image);
    if (img && img.width && img.height) {
      const scale = Math.max(W / img.width, H / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }

    // Frozen actor pixels: no second model, no later pose, no live actor swap.
    if (snapshot.actorCanvas) ctx.drawImage(snapshot.actorCanvas, 0, 0, W, H);

    // The stage's soft vignette only; there is no menu or overlay text.
    const vg = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.18, W / 2, H * 0.52, H * 0.82);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.46)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    return out;
  }

  let lastGalleryCapture = null;

  /** Freeze first, then compose asynchronously. Safe for direct debug calls. */
  async function captureGalleryShot() {
    const W = GALLERY_SHOT_W;
    const H = GALLERY_SHOT_H;
    const snapshot = createGalleryShotSnapshot();
    if (!snapshot) {
      const empty = document.createElement('canvas');
      empty.width = W;
      empty.height = H;
      const ctx = empty.getContext('2d');
      ctx.fillStyle = '#0a0712';
      ctx.fillRect(0, 0, W, H);
      return empty;
    }
    // Captured synchronously before the first await.
    lastGalleryCapture = { ...snapshot.meta };
    return composeGalleryShot(snapshot);
  }

  /* ---- share sheet state: freeze, prepare, explicit ready-to-share step ---- */
  let galleryShareHold = null;
  let galleryShareReady = null;
  let gallerySharePreparing = false;
  let galleryShareSharing = false;
  let galleryShareToken = 0;
  let galleryShareLast = null;
  let galleryShareCancelCount = 0;

  /** True only when this browser can really share the image file payload. */
  function nativeShareAvailable(file) {
    if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) return false;
    try {
      if (file) return !!navigator.canShare({ title: 'OUCH', text: 'OUCH', files: [file] });
      const probe = new File([new Blob(['x'], { type: 'image/jpeg' })], 'ouch-gallery.jpg', { type: 'image/jpeg' });
      return !!navigator.canShare({ title: 'OUCH', text: 'OUCH', files: [probe] });
    } catch (e) {
      return false;
    }
  }

  function hideGalleryShareBar() {
    const bar = document.getElementById('gallery-share-ready');
    if (!bar) return;
    bar.classList.add('hidden');
    bar.setAttribute('aria-hidden', 'true');
  }

  function releaseGalleryShare() {
    const hold = galleryShareHold;
    galleryShareToken += 1;
    galleryShareHold = null;
    galleryShareReady = null;
    gallerySharePreparing = false;
    galleryShareSharing = false;
    hideGalleryShareBar();
    if (hold) {
      // Resume exactly where the frozen moment stopped.
      const held = Math.max(0, performance.now() - hold.startedAt);
      if (galleryGestureAt) galleryGestureAt += held;
      if (gallery) gallery.perfAt = 0;
    }
    for (const id of ['gallery-share-send', 'gallery-share-save', 'gallery-share-cancel']) {
      const b = document.getElementById(id);
      if (b) b.disabled = false;
    }
    const btn = document.getElementById('gallery-share');
    if (btn) {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.setAttribute('aria-label', 'Share a photo of this flyer in this backdrop');
    }
  }

  /** Any visual change or cancel drops a stale photograph and resumes the stage. */
  function invalidateGalleryShare() {
    if (galleryShareHold || galleryShareReady || gallerySharePreparing || galleryShareSharing) {
      if (galleryShareHold) galleryShareCancelCount += 1;
      releaseGalleryShare();
    } else {
      galleryShareToken += 1;
      hideGalleryShareBar();
    }
  }

  function readyShareSignature() {
    const model = gallery && gallery.model;
    const character = CHARACTERS[galleryIndex];
    const scene = previewedBackdrop();
    if (!model || !character || !scene) return '';
    return galleryShotSignature(model, character, scene, Math.round(state.spin * 10000) / 10000);
  }

  function showGalleryShareBar() {
    const bar = document.getElementById('gallery-share-ready');
    if (!bar) return;
    const native = nativeShareAvailable(galleryShareReady ? galleryShareReady.file : null);
    const send = document.getElementById('gallery-share-send');
    const save = document.getElementById('gallery-share-save');
    if (send) {
      send.disabled = false;
      send.textContent = native ? 'TAP TO SHARE' : 'SAVE PHOTO';
    }
    if (save) {
      save.disabled = false;
      save.classList.toggle('hidden', !native);
    }
    const cancel = document.getElementById('gallery-share-cancel');
    if (cancel) cancel.disabled = false;
    bar.classList.remove('hidden');
    bar.setAttribute('aria-hidden', 'false');
    try { (native ? send : save || send)?.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
  }

  async function prepareGalleryShare() {
    if (gallerySharePreparing || galleryShareSharing) return false;
    const snapshot = createGalleryShotSnapshot();
    if (!snapshot) {
      galleryNote('COULD NOT SHARE THE PHOTO');
      return false;
    }
    galleryShareHold = { key: snapshot.meta.key, startedAt: performance.now() };
    lastGalleryCapture = { ...snapshot.meta };
    const token = ++galleryShareToken;
    gallerySharePreparing = true;
    const btn = document.getElementById('gallery-share');
    if (btn) {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
    }
    hideGalleryShareBar();
    galleryNote('MAKING THE PHOTO…');
    try {
      const canvas = await composeGalleryShot(snapshot);
      const file = await fileFromCanvas(canvas, snapshot.character);
      if (token !== galleryShareToken || !galleryShareHold || galleryShareHold.key !== snapshot.meta.key) return false;
      if (!file) throw new Error('no share file');
      galleryShareReady = { key: snapshot.meta.key, file, snapshot };
      gallerySharePreparing = false;
      if (btn) btn.disabled = false;
      showGalleryShareBar();
      galleryNote('PHOTO READY — CHOOSE SHARE OR SAVE');
      return true;
    } catch (e) {
      if (token === galleryShareToken) {
        releaseGalleryShare();
        galleryNote('COULD NOT SHARE THE PHOTO');
      }
      return false;
    }
  }

  /**
   * Called directly from a click/keyboard gesture in the ready bar. With native
   * sharing, navigator.share() is invoked synchronously here, before any await,
   * so iOS keeps the user gesture. Cancellation is silent.
   */
  function sendReadyGalleryShare(mode = 'share') {
    const ready = galleryShareReady;
    if (!ready || galleryShareSharing) return;
    const native = nativeShareAvailable(ready.file);
    const send = document.getElementById('gallery-share-send');
    const save = document.getElementById('gallery-share-save');
    const cancel = document.getElementById('gallery-share-cancel');
    const doingSave = mode === 'save' || !native;
    galleryShareSharing = true;
    if (send) send.disabled = true;
    if (save) save.disabled = true;
    if (cancel) cancel.disabled = true;
    let work;
    if (doingSave) {
      work = saveGalleryFile(ready.file);
    } else {
      // No await before shareGalleryFile: it calls navigator.share inside this gesture.
      work = shareGalleryFile(ready.file, { character: ready.snapshot.character, backdrop: ready.snapshot.scene });
    }
    Promise.resolve(work).then((res) => {
      const result = res || 'failed';
      galleryShareLast = {
        result, mode: doingSave ? 'save' : 'share', key: ready.key,
        characterId: ready.snapshot.meta.characterId, backdropId: ready.snapshot.meta.backdropId,
        spin: ready.snapshot.meta.spin, at: Date.now(),
      };
      if (result === 'cancelled') {
        galleryShareCancelCount += 1;
        galleryNote('');
        // Silent: no toast, no equipment, pose, preview or funds change.
      } else if (result === 'shared') galleryNote('PHOTO SHARED');
      else if (result === 'saved') galleryNote('PHOTO SAVED TO YOUR DEVICE');
      else galleryNote('COULD NOT SHARE THE PHOTO');
    }).catch(() => {
      galleryShareLast = { result: 'failed', mode: doingSave ? 'save' : 'share', key: ready.key, at: Date.now() };
      galleryNote('COULD NOT SHARE THE PHOTO');
    }).finally(() => {
      releaseGalleryShare();
    });
  }

  function shareGalleryPhoto() {
    if (state.current !== 'gallery' || modalLock || galleryFullView || galleryShareSharing || gallerySharePreparing) return;
    // Explicit ready step: clicking Share again is also a direct gesture.
    if (galleryShareReady && galleryShareHold && galleryShareReady.key === galleryShareHold.key && galleryShareReady.key === readyShareSignature()) {
      sendReadyGalleryShare('share');
      return;
    }
    if (galleryShareHold) invalidateGalleryShare();
    prepareGalleryShare();
  }

  /* ------------------------------------------------------------- full view */

  function setGalleryFullView(on, { fromHistory = false } = {}) {
    if (state.current !== 'gallery') return;
    if (on && (galleryShareHold || galleryShareReady)) invalidateGalleryShare();
    const screen = galleryScreen();
    if (!screen) return;
    if (on === galleryFullView) return;
    cancelGalleryPress();
    if (on) {
      const drawer = document.getElementById('gallery-drawer');
      const tray = document.getElementById('gallery-scenes');
      galleryFullSnapshot = {
        drawerOpen: galleryDrawerOpen,
        filter: galleryFilter,
        scrollTop: tray ? tray.scrollTop : 0,
        scrollLeft: tray ? tray.scrollLeft : 0,
        infoOpen: galleryInfoOpen,
        confirmOpen: !document.getElementById('gal-confirm')?.classList.contains('hidden'),
      };
      galleryFullView = true;
      screen.classList.add('is-fullview');
      for (const id of ['gallery-top', 'gallery-dock', 'gallery-drawer', 'gallery-info-pop', 'gallery-preview-pill', 'gallery-note', 'gallery-replay', 'gallery-face-front', 'gallery-load-pill', 'gal-confirm']) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (id === 'gal-confirm' && el.classList.contains('hidden')) continue;
        el.setAttribute('inert', '');
      }
      const hint = document.getElementById('gallery-full-hint');
      if (hint) {
        hint.classList.remove('hidden');
        clearTimeout(galleryFullHintTimer);
        galleryFullHintTimer = setTimeout(() => hint.classList.add('hidden'), 2300);
      }
      if (!fromHistory) {
        try { window.history.pushState({ ouchGalleryFullView: true }, ''); } catch (e) { /* history unavailable */ }
      }
      paintGalleryPreviewPill();
      layoutGallery();
      frameGalleryModel();
      drawGallery();
      // Focus the live scene, not the restore control: the control stays
      // visually hidden until Tab reaches it, so Full View is only the scene.
      const cvs = document.getElementById('gallery-canvas');
      if (cvs) try { cvs.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
      return;
    }
    const snap = galleryFullSnapshot;
    galleryFullSnapshot = null;
    galleryFullView = false;
    screen.classList.remove('is-fullview');
    clearTimeout(galleryFullHintTimer);
    galleryFullHintTimer = 0;
    document.getElementById('gallery-full-hint')?.classList.add('hidden');
    for (const id of ['gallery-top', 'gallery-dock', 'gallery-drawer', 'gallery-info-pop', 'gallery-preview-pill', 'gallery-note', 'gallery-replay', 'gallery-face-front', 'gallery-load-pill', 'gal-confirm']) {
      document.getElementById(id)?.removeAttribute('inert');
    }
    if (snap) {
      galleryDrawerOpen = snap.drawerOpen;
      galleryFilter = snap.filter;
      galleryInfoOpen = snap.infoOpen;
      const drawer = document.getElementById('gallery-drawer');
      if (drawer) {
        drawer.classList.toggle('hidden', !galleryDrawerOpen);
        drawer.setAttribute('aria-hidden', String(!galleryDrawerOpen));
      }
      screen.classList.toggle('drawer-open', galleryDrawerOpen);
      screen.classList.toggle('info-open', galleryInfoOpen);
      const infoPanel = document.getElementById('gallery-info-pop');
      if (infoPanel) infoPanel.classList.toggle('hidden', !galleryInfoOpen);
      const infoBtn = document.getElementById('gallery-info-btn');
      if (infoBtn) infoBtn.setAttribute('aria-expanded', String(galleryInfoOpen));
      paintGalleryFilterButtons();
      paintGalleryPreviewPill();
      paintGalleryShortfall();
      layoutGallery();
      frameGalleryModel();
      drawGallery();
      const tray = document.getElementById('gallery-scenes');
      if (tray) {
        tray.scrollTop = snap.scrollTop;
        tray.scrollLeft = snap.scrollLeft;
      }
    } else {
      layoutGallery();
      frameGalleryModel();
      drawGallery();
    }
    if (!fromHistory) {
      try {
        if (window.history.state && window.history.state.ouchGalleryFullView) window.history.back();
      } catch (e) { /* history unavailable */ }
    }
    const btn = document.getElementById('gallery-fullview');
    if (btn) try { btn.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
  }

  function exitGalleryFullView(opts = {}) {
    setGalleryFullView(false, opts);
  }

  /* --------------------------------------------------------------- gestures */

  function galleryActorNdcBounds() {
    const model = gallery && gallery.model;
    const cam = gallery && gallery.cam;
    if (!model || !cam) return null;
    if (gallery.viewer) gallery.viewer.updateMatrixWorld(true);
    model.updateMatrixWorld(true);
    cam.updateMatrixWorld(true);
    const hero = model.userData && model.userData.skinned;
    const v = new THREE.Vector3();
    let minX = 9;
    let maxX = -9;
    let minY = 9;
    let maxY = -9;
    if (hero && hero.meshes && hero.meshes.length) {
      hero.root.updateMatrixWorld(true);
      for (const mesh of hero.meshes) {
        const pos = mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position;
        if (!pos) continue;
        const step = Math.max(1, Math.floor(pos.count / 1400));
        for (let i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i);
          mesh.applyBoneTransform(i, v);
          v.applyMatrix4(mesh.matrixWorld);
          v.project(cam);
          if (v.z > 1 || v.z < -1) continue;
          if (v.x < minX) minX = v.x;
          if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y;
          if (v.y > maxY) maxY = v.y;
        }
      }
      if (minX <= maxX) return { minX, maxX, minY, maxY };
    }
    // fallback actor: project the box corners so the centre still hits
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) return null;
    model.updateMatrixWorld(true);
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          v.set(x, y, z).project(cam);
          if (v.x < minX) minX = v.x;
          if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y;
          if (v.y > maxY) maxY = v.y;
        }
      }
    }
    return { minX, maxX, minY, maxY };
  }

  function isActorPoint(clientX, clientY) {
    const canvas = gallery && gallery.canvas;
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
    const bounds = galleryActorNdcBounds();
    if (!bounds) return false;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const pad = 0.07;
    return nx >= bounds.minX - pad && nx <= bounds.maxX + pad && ny >= bounds.minY - pad && ny <= bounds.maxY + pad;
  }

  function bindGalleryInput() {
    document.addEventListener('keydown', (e) => {
      if (state.current !== 'gallery') return;
      if (galleryFullView) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setGalleryFullView(false);
        }
        return;
      }
      // a purchase sheet owns the screen while it is open: arrows must not step
      // the flyer underneath it, or CONFIRM would buy someone else
      if (rosterPending) {
        if (e.key === 'Escape') closeRosterSheet();
        return;
      }
      const confirm = document.getElementById('gal-confirm');
      const asking = !!confirm && !confirm.classList.contains('hidden');
      if (e.key === 'Escape') {
        if (asking) { e.preventDefault(); closeSceneConfirm(); return; }
        if (galleryShareHold || galleryShareReady) {
          e.preventDefault();
          galleryNote('');
          releaseGalleryShare();
          return;
        }
        if (galleryDrawerOpen) { e.preventDefault(); closeGalleryDrawer(); return; }
        if (galleryInfoOpen) { e.preventDefault(); setGalleryInfo(false); return; }
        return;
      }
      if (asking) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); stepGallery(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepGallery(-1); }
    });
    window.addEventListener('popstate', () => {
      if (state.current === 'gallery' && galleryFullView && !(window.history.state && window.history.state.ouchGalleryFullView)) {
        setGalleryFullView(false, { fromHistory: true });
      }
    });
    document.getElementById('gallery-share')?.addEventListener('click', shareGalleryPhoto);
    document.getElementById('gallery-share-send')?.addEventListener('click', () => sendReadyGalleryShare('share'));
    document.getElementById('gallery-share-save')?.addEventListener('click', () => sendReadyGalleryShare('save'));
    document.getElementById('gallery-share-cancel')?.addEventListener('click', () => {
      galleryNote('');
      releaseGalleryShare();
    });
    document.getElementById('gallery-replay')?.addEventListener('click', () => playGalleryGesture('gallery-replay'));
    document.getElementById('gallery-prev')?.addEventListener('click', () => stepGallery(-1));
    document.getElementById('gallery-next')?.addEventListener('click', () => stepGallery(1));
    document.getElementById('gallery-load-pill')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (flyerPreview.galleryLoad.status === 'error') retryGalleryHero();
    });
    document.getElementById('gallery-buy')?.addEventListener('click', handleGalleryBuy);
    document.getElementById('gallery-info-btn')?.addEventListener('click', () => setGalleryInfo(!galleryInfoOpen));
    document.getElementById('gallery-info-close')?.addEventListener('click', () => setGalleryInfo(false));
    document.getElementById('gallery-backdrops-open')?.addEventListener('click', openGalleryDrawer);
    document.getElementById('gallery-drawer-close')?.addEventListener('click', () => closeGalleryDrawer());
    document.getElementById('gallery-drawer-filters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-gal-filter]');
      if (!btn) return;
      setGalleryFilter(btn.dataset.galFilter);
    });
    const drawer = document.getElementById('gallery-drawer');
    drawer?.addEventListener('pointerdown', (e) => e.stopPropagation());
    drawer?.addEventListener('click', (e) => {
      const previewBtn = e.target.closest('[data-gal-preview]');
      if (previewBtn) {
        handleGalleryScene(previewBtn.dataset.galPreview);
        return;
      }
      const actionBtn = e.target.closest('[data-gal-action]');
      if (actionBtn) {
        const id = actionBtn.dataset.sceneAction;
        if (actionBtn.dataset.galAction === 'use') applyOwnedBackdrop(id);
        else if (actionBtn.dataset.galAction === 'buy') openSceneConfirm(id);
      }
    });
    document.getElementById('gallery-preview-reset')?.addEventListener('click', () => {
      setGalleryPreview(equippedBackdrop().id, { keepInView: true });
    });
    document.getElementById('gallery-fallback-retry')?.addEventListener('click', () => retryPreview('gallery'));
    document.getElementById('gal-confirm-buy')?.addEventListener('click', buyPendingScene);
    document.getElementById('gal-confirm-no')?.addEventListener('click', () => closeSceneConfirm());
    document.getElementById('gal-confirm-bucks')?.addEventListener('click', () => {
      if (sceneBusy) return;
      galleryShortfallToBucks();
    });
    document.getElementById('gal-scene-bucks')?.addEventListener('click', () => {
      if (sceneBusy || modalLock) return;
      galleryShortfallToBucks();
    });
    document.getElementById('gallery-fullview')?.addEventListener('click', () => setGalleryFullView(true));
    document.getElementById('gallery-full-restore')?.addEventListener('click', () => setGalleryFullView(false));
    document.getElementById('gallery-face-front')?.addEventListener('click', () => {
      if (state.current !== 'gallery' || !gallery) return;
      cancelGalleryPress();
      if (Math.abs(state.spin) < 1e-9) return;
      invalidateGalleryShare();
      setGallerySpin(0);
      drawGallery();
      try { gallery.canvas.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
    });

    // One pointer, three separate jobs: a tap on the actor performs, a
    // horizontal drag rotates the same flyer through 360 degrees with no
    // inertia, and tapping the empty background in Full View restores the
    // controls. Only the arrows and keyboard arrows change the flyer. Controls
    // inside the stage are excluded so drawer scrolling never turns a model.
    const stageEl = document.getElementById('gallery-stage');
    const canvas = document.getElementById('gallery-canvas');
    const isExcludedStageTarget = (target) => !!(
      target && typeof target.closest === 'function' && target.closest(GALLERY_STAGE_EXCLUDE)
    );

    const cancelActForMove = () => {
      const perf = gallery && gallery.model && gallery.model.userData.performance;
      if (perf && perf.isPlaying()) perf.cancel('gallery-drag');
    };

    stageEl?.addEventListener('pointerdown', (e) => {
      if (state.current !== 'gallery' || !gallery) return;
      if (galleryPress) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (isExcludedStageTarget(e.target)) return;
      galleryPress = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        intent: 'press',
        rotated: false,
        captureEl: stageEl,
      };
      state.dragging = true;
      state.lastX = e.clientX;
      try { stageEl.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
    });

    stageEl?.addEventListener('pointermove', (e) => {
      if (!galleryPress || e.pointerId !== galleryPress.id) return;
      const g = galleryPress;
      const totalX = e.clientX - g.x;
      const totalY = e.clientY - g.y;
      if (g.intent === 'press') {
        if (Math.hypot(totalX, totalY) <= GALLERY_DRAG_PX) return;
        cancelActForMove();
        if (Math.abs(totalX) >= Math.abs(totalY)) {
          g.intent = 'rotate';
          g.lastX = e.clientX;
          g.lastY = e.clientY;
          if (!g.rotated) invalidateGalleryShare();
          // Cross the jitter threshold smoothly instead of jumping the full pull.
          const over = totalX - Math.sign(totalX) * GALLERY_DRAG_PX;
          if (over) {
            setGallerySpin(state.spin + over * GALLERY_RAD_PER_PX);
            g.rotated = true;
            drawGallery();
          }
        } else {
          g.intent = 'ignore';
        }
        return;
      }
      if (g.intent !== 'rotate') return;
      const dx = e.clientX - g.lastX;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      state.lastX = e.clientX;
      if (!dx) return;
      if (!g.rotated) invalidateGalleryShare();
      setGallerySpin(state.spin + dx * GALLERY_RAD_PER_PX);
      g.rotated = true;
      drawGallery();
    });

    const endGalleryPress = (e, cancelled) => {
      if (!galleryPress || (e && e.pointerId !== galleryPress.id)) return;
      const g = galleryPress;
      galleryPress = null;
      state.dragging = false;
      if (g.captureEl) {
        try { g.captureEl.releasePointerCapture(g.id); } catch (err) { /* capture already gone */ }
      }
      if (cancelled) {
        paintGalleryFaceFront();
        return;
      }
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      const dist = Math.hypot(dx, dy);
      if (g.intent === 'rotate') {
        // Apply any last movement carried only by pointerup, then stop exactly here.
        const rem = e.clientX - g.lastX;
        if (rem) {
          if (!g.rotated) invalidateGalleryShare();
          setGallerySpin(state.spin + rem * GALLERY_RAD_PER_PX);
          g.rotated = true;
        }
        paintGalleryFaceFront();
        if (g.rotated) drawGallery();
        return;
      }
      if (g.intent === 'ignore') return;
      // A fast pointerup can arrive with no pointermove: movement past the
      // tolerance still wins as a drag, never a tap and never a flyer change.
      if (dist > GALLERY_DRAG_PX) {
        cancelActForMove();
        if (Math.abs(dx) >= Math.abs(dy)) {
          const over = dx - Math.sign(dx) * GALLERY_DRAG_PX;
          if (over) {
            invalidateGalleryShare();
            setGallerySpin(state.spin + over * GALLERY_RAD_PER_PX);
            drawGallery();
          }
        }
        return;
      }
      if (galleryFullView) {
        if (isActorPoint(e.clientX, e.clientY)) playGalleryGesture();
        else setGalleryFullView(false);
        return;
      }
      if (isActorPoint(e.clientX, e.clientY)) playGalleryGesture();
    };
    stageEl?.addEventListener('pointerup', (e) => endGalleryPress(e, false));
    stageEl?.addEventListener('pointercancel', (e) => endGalleryPress(e, true));
    stageEl?.addEventListener('lostpointercapture', (e) => {
      if (galleryPress && galleryPress.id === e.pointerId) cancelGalleryPress();
    });

    // a fold or an orientation change settles through the visual viewport, so
    // the canvas is reframed from every signal. Any active stage press ends on
    // resize, backgrounding or navigation instead of continuing in secret.
    const refitGallery = () => {
      cancelGalleryPress();
      if (state.current !== 'gallery') return;
      invalidateGalleryShare();
      layoutGallery();
      frameGalleryModel();
      drawGallery();
    };
    gfxListen('gallery-preview', window, 'resize', refitGallery);
    gfxListen('gallery-preview', window, 'orientationchange', () => {
      setTimeout(refitGallery, 60);
      setTimeout(refitGallery, 260);
    });
    if (window.visualViewport) gfxListen('gallery-preview', window.visualViewport, 'resize', refitGallery);
    gfxListen('gallery-preview', window, 'blur', () => cancelGalleryPress());
    gfxListen('gallery-preview', window, 'pagehide', () => cancelGalleryPress());
  }

  /* --------------------------------------------------------------- roster */

  let rosterView = null;
  let rosterRaf = 0;
  let rosterIndex = 0;
  let gestureAt = 0;
  let gestureKind = 'shrug';
  let rosterToast = 0;
  let rosterOpened = false;
  let previewTimer = 0;
  let previewToken = 0;
  let previewMuteUntil = 0;
  let rosterModelRequest = 0;

  /**
   * Each flyer gets its own selection flourish. They share one envelope and
   * differ in which limb moves, how far, how fast and whether the body turns:
   * a salute holds, a robot moves in steps, a skeleton shivers, a punk nods.
   */
  const GESTURES = {
    shrug: { dur: 1.3, armZ: 0.3, armX: 0.1, head: 0.08, lean: 0.05, bob: 0.03, style: 'smooth' },
    robot: { dur: 1.5, armZ: 0.26, armX: 0.4, head: 0.18, lean: 0, bob: 0.01, style: 'steps', spin: 0.5 },
    tipHat: { dur: 1.5, armZ: 0.9, armX: 0.5, head: 0.12, lean: 0.04, bob: 0.02, style: 'hold', side: 'right' },
    salute: { dur: 1.6, armZ: 0.95, armX: 0.35, head: 0.03, lean: 0.02, bob: 0.02, style: 'hold', side: 'right' },
    coil: { dur: 1.4, armZ: 0.2, armX: 0.15, head: 0.2, lean: 0.14, bob: 0.02, style: 'smooth', sway: 0.3 },
    scan: { dur: 1.5, armZ: 0.12, armX: 0.05, head: 0.5, lean: 0, bob: 0.02, style: 'smooth' },
    flex: { dur: 1.5, armZ: 0.55, armX: 0.9, head: 0.1, lean: 0.02, bob: 0.02, style: 'hold', both: true },
    headbang: { dur: 1.4, armZ: 0.2, armX: 0.2, head: 0.45, lean: 0.08, bob: 0.02, style: 'nod' },
    checkPulse: { dur: 1.5, armZ: 0.75, armX: 0.55, head: 0.2, lean: 0.03, bob: 0.02, style: 'hold', side: 'left' },
    bow: { dur: 1.5, armZ: 0.12, armX: 0.1, head: 0.3, lean: 0.34, bob: 0.01, style: 'hold' },
    rattle: { dur: 1.2, armZ: 0.28, armX: 0.3, head: 0.18, lean: 0.02, bob: 0.03, style: 'shiver' },
    sip: { dur: 1.4, armZ: 0.85, armX: 0.8, head: 0.12, lean: 0.02, bob: 0.02, style: 'hold', side: 'right' },
    rev: { dur: 1.3, armZ: 0.2, armX: 0.45, head: 0.1, lean: 0.06, bob: 0.02, style: 'shiver', side: 'right' },
    loop: { dur: 1.7, armZ: 0.45, armX: 0.2, head: 0.05, lean: 0.04, bob: 0.03, style: 'smooth', spin: Math.PI * 2 },
    wave: { dur: 1.5, armZ: 0.85, armX: 0.2, head: 0.1, lean: 0.03, bob: 0.02, style: 'smooth', wave: true, side: 'right' },
    point: { dur: 1.3, armZ: 0.2, armX: 0.95, head: 0.06, lean: 0.03, bob: 0.02, style: 'hold', side: 'left' },
  };

  // Whole-body channels (flip, roll, x, squash) turn about the hips, not the
  // feet, so a jump or a backflip can never pull a shoulder through the floor.
  const BASE_POSE = {
    armL: 0, armR: 0, armLX: 0, armRX: 0, headY: 0, headX: 0, headZ: 0,
    elbowL: 0, elbowR: 0, leanX: 0, leanZ: 0, turn: 0, y: 0, glow: 1,
    flip: 0, roll: 0, x: 0, squash: 0,
  };

  function smooth(u) {
    return u * u * (3 - 2 * u);
  }

  function poseFor(kind, t) {
    const seq = SEQUENCES[kind];
    if (!seq) {
      const g = GESTURES[kind] || GESTURES.shrug;
      const u = Math.min(1, Math.max(0, t / g.dur));
      const k = envelope(g.style, u);
      const both = g.both ? 1 : 0.5;
      return {
        ...BASE_POSE,
        armL: g.armZ * k * (g.side === 'left' || g.both ? 1 : both),
        armR: -g.armZ * k * (g.side === 'right' || g.both ? 1 : both),
        armLX: g.armX * k * (g.side === 'left' ? 1 : 0.4),
        armRX: g.armX * k * (g.side === 'right' ? 1 : 0.4),
        headY: g.head * k * (g.style === 'nod' ? Math.sin(u * Math.PI * 3) : 1),
        headX: g.style === 'nod' ? g.head * k * 0.8 : 0,
        leanX: g.lean * k,
        leanZ: g.sway ? Math.sin(u * Math.PI) * g.sway : 0,
        turn: (g.spin || 0) * u,
        y: Math.sin(u * Math.PI) * (g.bob || 0),
      };
    }
    let prev = BASE_POSE;
    let acc = 0;
    for (const step of seq) {
      if (t < acc + step.d) {
        const raw = Math.max(0, Math.min(1, (t - acc) / step.d));
        const u = step.ease === 'snap'
          ? Math.round(smooth(raw) * 4) / 4
          : step.ease === 'linear' ? raw : smooth(raw);
        const out = {};
        for (const key of Object.keys(BASE_POSE)) {
          const a = prev[key] === undefined ? BASE_POSE[key] : prev[key];
          const b = step[key] === undefined ? BASE_POSE[key] : step[key];
          out[key] = a + (b - a) * u;
        }
        return out;
      }
      acc += step.d;
      prev = step;
    }
    return { ...BASE_POSE };
  }

  // the preview rig is a flat set of parts, so arms are posed as a tiny
  // two-link chain about the shoulder: rotate the upper arm about its top,
  // hang the forearm off the elbow, then bend it. Same pose numbers, but the
  // hand stays attached and raised gestures read at their real height.
  const armShoulder = new THREE.Vector3();
  const armElbow = new THREE.Vector3();
  const armDir = new THREE.Vector3();
  const armUpperQ = new THREE.Quaternion();
  const armForeQ = new THREE.Quaternion();
  const armEuler = new THREE.Euler(0, 0, 0, 'XYZ');

  function placeArm(upper, lower, z, x, elbow) {
    if (!upper || !lower) return;
    const uh = upper.userData.half ? upper.userData.half.y : 0.15;
    const lh = lower.userData.half ? lower.userData.half.y : 0.14;
    const home = upper.userData.home;
    if (!home) return;
    armShoulder.set(home.x, home.y + uh, home.z || 0);
    armEuler.set(-x, 0, z);
    armUpperQ.setFromEuler(armEuler);
    armDir.set(0, -1, 0).applyQuaternion(armUpperQ);
    upper.position.copy(armShoulder).addScaledVector(armDir, uh);
    upper.quaternion.copy(armUpperQ);
    armElbow.copy(armShoulder).addScaledVector(armDir, uh * 2);
    armEuler.set(-elbow, 0, 0);
    armForeQ.setFromEuler(armEuler);
    armUpperQ.multiply(armForeQ);
    armDir.set(0, -1, 0).applyQuaternion(armUpperQ);
    lower.position.copy(armElbow).addScaledVector(armDir, lh);
    lower.quaternion.copy(armUpperQ);
  }

  /**
   * The rest of the time the flyer is alive: slow breathing, a little weight
   * shift, arms that never lock, and a glance around. Each flyer runs the same
   * idle at its own phase, so the roster never looks like a row of statues.
   */
  const IDLE_KEYS = ['armL', 'armR', 'armLX', 'armRX', 'elbowL', 'elbowR', 'headY', 'headX', 'headZ', 'leanX', 'leanZ', 'turn', 'y'];

  /**
   * One idle vocabulary, sixteen rhythms.
   *
   * Every flyer breathes, glances, shifts weight and fidgets — but never at the
   * same speed or with the same amount. A robot idles in small steps with almost
   * no breath; Jinx bounces; Mercy barely moves at all; Bonehead's head wanders.
   * The values multiply the shared motion, so no pose can break the rig.
   */
  const IDLE_PROFILES = {
    // Noah: relaxed shoulders, hands resting at the hoodie pocket, slow glances.
    noah: {
      base: { armL: 0.15, armR: -0.15, armLX: 0.14, armRX: 0.14, elbowL: 0.55, elbowR: 0.55, headX: 0.02 },
      rate: 0.92, breath: 1.0, sway: 0.9, head: 0.85, arm: 1.0, bob: 0.004,
    },
    // Chrome: still robot, clocked steps, stiff arms, scanning head.
    startup: {
      base: { armL: 0.1, armR: -0.1, armLX: 0.02, armRX: 0.02, elbowL: 0.08, elbowR: 0.08, headX: -0.02 },
      rate: 0.8, breath: 0.12, sway: 0.06, head: 1.0, arm: 0.12, stepped: true, scan: true, bob: 0,
    },
    // Drifter: weight on one hip, right hand on the satchel, slow lean.
    drifter: {
      base: { armL: 0.11, armR: -0.2, armLX: 0.05, armRX: 0.3, elbowL: 0.22, elbowR: 0.95, leanX: 0.07, headX: 0.04, leanZ: 0.02 },
      rate: 0.7, breath: 1.1, sway: 1.25, head: 0.65, arm: 0.45, drift: true, bob: 0.003,
    },
    // Emerald: hero stance, fists on hips, chest out, chin high.
    heroic: {
      base: { armL: 0.48, armR: -0.48, armLX: -0.14, armRX: -0.14, elbowL: 1.05, elbowR: 1.05, headX: -0.06, leanX: -0.035 },
      rate: 0.64, breath: 1.3, sway: 0.55, head: 0.5, arm: 0.35, chin: true, bob: 0.003,
    },
    // Viper: low ready crouch, twitchy scan left and right.
    viper: {
      base: { armL: 0.3, armR: -0.3, armLX: 0.35, armRX: 0.35, elbowL: 0.95, elbowR: 0.95, leanX: 0.11, headX: 0.06 },
      rate: 1.15, breath: 0.8, sway: 1.15, head: 1.35, arm: 0.55, scan: true, bob: 0.004,
    },
    // Jinx: light bouncing on the balls of her feet, loose swinging arms.
    jinx: {
      base: { armL: 0.36, armR: -0.36, armLX: 0.12, armRX: 0.12, elbowL: 0.5, elbowR: 0.5 },
      rate: 1.5, breath: 1.5, sway: 2.0, head: 1.25, arm: 1.5, bounce: true, bounceAmp: 0.018, bob: 0,
    },
    // Jack: boxer's stance, hands up at chest height, small nods.
    jack: {
      base: { armL: 0.26, armR: -0.26, armLX: 0.28, armRX: 0.28, elbowL: 0.9, elbowR: 0.9, leanX: 0.03, headX: 0.02 },
      rate: 0.85, breath: 1.2, sway: 0.75, head: 0.55, arm: 0.55, bob: 0.005,
    },
    // Riot: massive folded arms, slow head-bang nod.
    riot: {
      base: { armL: 0.4, armR: -0.4, armLX: 0.5, armRX: 0.5, elbowL: 1.55, elbowR: 1.55, headX: 0.02 },
      rate: 0.9, breath: 1.4, sway: 0.85, head: 0.8, arm: 0.3, chin: true, nod: true,
    },
    // Nurse: clipboard up in the left hand, head down reading, small steps.
    nurse: {
      base: { armL: 0.22, armR: -0.1, armLX: 0.62, armRX: 0.2, elbowL: 1.5, elbowR: 0.25, headX: 0.2, headY: 0.08 },
      rate: 1.18, breath: 0.9, sway: 0.5, head: 0.9, arm: 0.3, read: true, bob: 0.002,
    },
    // Mercy: still and regal, hands folded at the waist, almost no sway.
    mercy: {
      base: { armL: 0.1, armR: -0.1, armLX: 0.22, armRX: 0.22, elbowL: 0.95, elbowR: 0.95, headX: -0.04, leanX: -0.015 },
      rate: 0.52, breath: 0.75, sway: 0.22, head: 0.3, arm: 0.25, chin: true, bob: 0.002,
    },
    // Bonehead: rubbery wobble, arms dangling, skull lolling on the neck.
    bone: {
      base: { armL: 0.24, armR: -0.24, armLX: 0.08, armRX: 0.08, elbowL: 0.35, elbowR: 0.35 },
      rate: 1.05, breath: 0.3, sway: 1.1, head: 1.8, arm: 1.0, wobble: true, wobbleAmp: 0.065, bob: 0.003,
    },
    // Captain: hands on belt, feet planted, slow proud rock.
    captain: {
      base: { armL: 0.44, armR: -0.44, armLX: -0.06, armRX: -0.06, elbowL: 0.95, elbowR: 0.95, headX: -0.04, leanX: -0.02 },
      rate: 0.6, breath: 1.3, sway: 0.55, head: 0.6, arm: 0.25, chin: true, rock: true, bob: 0.002,
    },
    // Office: left wrist raised checking the watch, tired slump, small sighs.
    office: {
      base: { armL: 0.2, armR: -0.12, armLX: 0.55, armRX: 0.1, elbowL: 1.45, elbowR: 0.35, headX: 0.2, headY: 0.16, leanX: 0.06 },
      rate: 1.05, breath: 1.0, sway: 0.45, head: 0.9, arm: 0.25, sigh: true, bob: 0.002,
    },
    // Throttle: right hand tapping the helmet, left hand on hip, revving bounce.
    racing: {
      base: { armL: 0.3, armR: -0.42, armLX: 0.1, armRX: 0.32, elbowL: 0.65, elbowR: 1.4, headX: 0.03 },
      rate: 1.22, breath: 0.7, sway: 0.8, head: 1.05, arm: 0.35, bounce: true, bounceAmp: 0.01, bob: 0.002,
    },
    // Castaway: arms out balancing, shaky wobble, knees knocking.
    cast: {
      base: { armL: 0.55, armR: -0.55, armLX: 0.08, armRX: 0.08, elbowL: 0.25, elbowR: 0.25 },
      rate: 1.35, breath: 1.2, sway: 1.75, head: 0.9, arm: 1.1, wobble: true, wobbleAmp: 0.055, bob: 0.003,
    },
    // Vacation Disaster: arm out holding the camera, peace sign, posing turn.
    selfie: {
      base: { armL: 0.22, armR: -0.5, armLX: 0.1, armRX: 1.15, elbowL: 0.75, elbowR: 0.45, headY: 0.2, headZ: 0.06, turn: 0.12 },
      rate: 0.95, breath: 1.1, sway: 0.9, head: 0.8, arm: 0.35, pose: true, bob: 0.004,
    },
  };

  function idleMotion(time, seed, kind) {
    const p = IDLE_PROFILES[kind] || IDLE_PROFILES.noah;
    const b = p.base || {};
    // servo motion holds a position and steps to the next: a robot never eases
    const clock = p.stepped ? Math.round(time * 6) / 6 : time;
    const t = clock + seed;
    const r = p.rate;
    const breath = Math.sin(t * 1.05 * r);
    const scan = p.scan ? Math.sin(t * 0.31 * r) * 0.12 : 0;
    const wobble = p.wobble ? Math.sin(t * 1.7 * r) * (p.wobbleAmp ?? 0.03) : 0;
    const armAmp = (p.arm ?? 1) * 0.025;
    const bounce = p.bounce ? Math.abs(Math.sin(t * 1.1 * r)) : 0;
    const bounceAmp = p.bounceAmp ?? 0;
    const nod = p.nod ? Math.max(0, Math.sin(t * 0.9 * r)) * 0.08 : 0;
    const sigh = p.sigh ? Math.max(0, Math.sin(t * 0.42 * r)) * 0.035 : 0;
    return {
      armL: (b.armL ?? 0.06 + (p.stance ?? 0)) + breath * 0.012 * p.breath + bounce * (bounceAmp ? 0.28 : 0)
        + (p.bounce ? Math.sin(t * 1.1 * r) * 0.04 : 0),
      armR: (b.armR ?? -0.06 - (p.stance ?? 0)) - breath * 0.012 * p.breath - bounce * (bounceAmp ? 0.28 : 0)
        - (p.bounce ? Math.sin(t * 1.1 * r) * 0.04 : 0),
      armLX: (b.armLX ?? 0.03) + Math.sin(t * 0.63 * r) * 0.02 * p.arm,
      armRX: (b.armRX ?? 0.03) + Math.sin(t * 0.58 * r + 1.7) * 0.02 * p.arm,
      elbowL: (b.elbowL ?? 0.1) + Math.sin(t * 0.47 * r + 0.4) * 0.03 * p.arm,
      elbowR: (b.elbowR ?? 0.1) + Math.sin(t * 0.51 * r + 2.1) * 0.03 * p.arm,
      headY: (b.headY ?? 0) + ((Math.sin(t * 0.31 * r) * 0.13 + Math.sin(t * 0.13 * r) * 0.05) * p.head + scan)
        * (p.read ? 0.25 : 1) + (p.pose ? Math.sin(t * 0.6 * r) * 0.08 : 0),
      headX: (b.headX ?? 0) + Math.sin(t * 0.27 * r + 1.2) * 0.032 * p.head - (p.chin ? 0.04 : 0)
        + nod + sigh + (p.read ? Math.abs(Math.sin(t * 0.4 * r)) * 0.04 : 0),
      headZ: (b.headZ ?? 0) + Math.sin(t * 0.37 * r + 0.7) * 0.025 * p.head + wobble,
      leanX: (b.leanX ?? 0) + breath * 0.012 * p.breath - (p.chin ? 0.02 : 0) + sigh,
      leanZ: (b.leanZ ?? 0) + Math.sin(t * 0.24 * r) * 0.018 * p.sway + wobble * 0.6
        + (p.rock ? Math.sin(t * 0.5 * r) * 0.035 : 0),
      turn: (b.turn ?? 0) + Math.sin(t * 0.19 * r) * 0.07 * (p.drift ? 1.6 : 1) + (p.pose ? Math.sin(t * 0.45 * r) * 0.12 : 0),
      y: (b.y ?? 0) + Math.sin(t * 0.53 * r) * (p.bob ?? 0.004) * Math.max(0.4, p.breath)
        + bounce * bounceAmp,
    };
  }

  function applyPose(model, pose, time) {
    const hero = model.userData.skinned;
    if (hero) {
      applySkinnedMenuPose(hero, pose, time);
    } else {
      const parts = model.userData.parts;
      if (!parts) return;
      const armL = parts.get('armUL');
      const armR = parts.get('armUR');
      const armLL = parts.get('armLL');
      const armLR = parts.get('armLR');
      const torso = parts.get('torso');
      const head = parts.get('head');
      placeArm(armL, armLL, pose.armL, pose.armLX, pose.elbowL);
      placeArm(armR, armLR, pose.armR, pose.armRX, pose.elbowR);
      if (torso) {
        torso.rotation.x = pose.leanX + Math.sin(time * 1.6) * 0.01;
        torso.rotation.z = pose.leanZ;
      }
      if (head) {
        head.rotation.y = pose.headY;
        head.rotation.x = pose.headX;
        head.rotation.z = pose.headZ;
        animateFace(head, time);
      }
    }
    // A flip or a side tilt turns the body about its own origin, which is the
    // pelvis: the feet swing up and the head swings down, and the lowest point
    // of the body stays at floor level plus whatever `y` buys. No shoulder can
    // be dragged through the floor, at any angle.
    const flip = pose.flip || 0;
    const roll = pose.roll || 0;
    const squash = pose.squash || 0;
    const shrink = 1 - squash;
    model.rotation.x = flip;
    model.rotation.z = roll;
    model.rotation.y = (model.userData.frontYaw ?? -1.18) + pose.turn;
    // a landing compresses from the feet up, so the boots stay planted
    model.scale.set(1 + squash * 0.5, shrink, 1 + squash * 0.5);
    model.position.y = 0.86 * shrink + pose.y;
    model.position.x = pose.x || 0;
    model.position.z = 0;
    const glow = model.userData.glow || [];
    for (const mesh of glow) mesh.visible = pose.glow > 0.5;
  }

  function envelope(style, u) {
    if (u <= 0 || u >= 1) return 0;
    const arc = Math.sin(Math.PI * u);
    if (style === 'steps') return Math.round(arc * 2) / 2;
    if (style === 'shiver') return arc * 0.7 + Math.sin(u * Math.PI * 14) * 0.3 * (1 - u);
    if (style === 'nod') return arc * (1 + Math.sin(u * Math.PI * 5) * 0.25);
    if (style === 'hold') return Math.min(1, u / 0.18) * (u > 0.82 ? (1 - u) / 0.18 : 1);
    return arc;
  }

  

  /** A soft round blob, drawn once per colour: contact shadows and light pools. */
  const softDiscs = new Map();
  function softDisc(rgb, strength, size = 128) {
    const key = `${rgb}:${strength}`;
    if (softDiscs.has(key)) return softDiscs.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${rgb},${strength})`);
    grad.addColorStop(0.45, `rgba(${rgb},${strength * 0.55})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    softDiscs.set(key, tex);
    return tex;
  }

  function buildRosterView() {
    const canvas = document.getElementById('roster-canvas');
    const renderer = createPreviewRenderer({ canvas, antialias: !PREVIEW_MOBILE, alpha: true, powerPreference: 'low-power' }, 'picker');
    if (!renderer) return null;
    initCharacterEnvironment(renderer);
    detectAtlasDevice(renderer, { mobile: isMobileDevice() });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (PREVIEW_MOBILE) renderer.setPixelRatio(previewPixelRatio());
    // Phase 4: the same filmic roll-off and portrait rig as the gallery, so the
    // flyer looks the same in Choose Your Flyer as in the Character Gallery
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(33, 1, 0.1, 20);
    cam.position.set(0.18, 1.04, 2.98);
    cam.lookAt(0, 0.8, 0);
    // portrait lighting: warm key from the front-right, cool rim from behind to
    // pick the silhouette out of the dark city, and a warm bounce off the floor
    scene.add(new THREE.HemisphereLight(0xdcecff, 0x2a3038, 2.05));
    const key = new THREE.DirectionalLight(0xffeed2, 3.6);
    key.position.set(2.6, 4.2, 3.4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb6ff, 3.4);
    rim.position.set(-3.4, 2.6, -2.8);
    scene.add(rim);
    const kicker = new THREE.DirectionalLight(0xffb173, 1.5);
    kicker.position.set(2.8, 2.2, -2.6);
    scene.add(kicker);
    const bounce = new THREE.DirectionalLight(0xffb173, 0.9);
    bounce.position.set(-1.6, -1.4, 2.4);
    scene.add(bounce);

    // the studio floor: a warm pool of light with a soft contact shadow in it,
    // both painted into textures so they cost nothing per frame
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 3.6),
      new THREE.MeshBasicMaterial({
        map: softDisc('255,182,104', 0.55), transparent: true, opacity: 0.34, depthWrite: false,
      })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.001;
    scene.add(glow);

    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({
        map: softDisc('0,4,8', 0.72), transparent: true, opacity: 0.9, depthWrite: false,
      })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.003;
    scene.add(pool);

    // Viewer owns the manual yaw. The flyer model is its child, so a flip or
    // pose turn can animate the child without fighting the viewing angle.
    const viewer = new THREE.Group();
    viewer.name = 'roster-model-viewer';
    scene.add(viewer);
    const built = { renderer, scene, cam, canvas, viewer, model: null, last: 0, pool, glow, look: new THREE.Vector3(0, 0.8, 0), aim: null, perfAt: 0, w: 0, h: 0 };
    gfxRegisterScene('picker', scene);
    gfxRegisterContext('picker', {
      canvas,
      renderer,
      kind: 'preview',
      active: () => state.current === 'characters' && rosterLoopRunning && !document.hidden && !rosterLost,
      route: () => `${window.location.pathname}${window.location.search}`,
      onLost: () => handleRosterLost(),
      onRestored: () => handleRosterRestored(),
    });
    return built;
  }

  /* ---------------------------------------------- preview loss and fallback */

  function previewPortrait(character) {
    if (!character) return '';
    try {
      ensureShopArtVersion();
      const key = shopThumbKey(character);
      if (shopThumbs.has(key)) {
        touchShopThumb(key);
        return shopThumbs.get(key);
      }
      // The spare Store portrait rig is reused for the fallback: one real still
      // of the same flyer, drawn once and cached.
      if (isSkinnedHeroReady(character.id)) {
        const thumb = shopThumb(character) || '';
        if (thumb) return thumb;
      }
      // The supplied transparent WebP is the fallback while the GLB loads or
      // when a device cannot draw the 3D preview.
      if (isVolumeTwoFlyer(character.id)) return volumeTwoPortraitUrl(character.id, HERO_ART_VERSION);
    } catch (e) { /* a failed portrait keeps the name plate */ }
    return '';
  }

  function paintPreviewFallback(which, character) {
    const box = document.getElementById(which === 'gallery' ? 'gallery-fallback' : 'roster-fallback');
    if (!box || !character) return;
    const img = box.querySelector('img');
    const text = box.querySelector('.preview-fallback-text');
    const url = previewPortrait(character);
    const unavailable = which === 'gallery' ? galleryUnavailable : rosterUnavailable;
    const stamp = `${character.id}|${url ? 'portrait' : 'plate'}|${unavailable ? 'unavailable' : 'stopped'}`;
    if (box.dataset.stamp !== stamp) {
      box.dataset.stamp = stamp;
      const kicker = box.querySelector('.preview-fallback-kicker');
      if (kicker) kicker.textContent = unavailable ? '3D PREVIEW UNAVAILABLE' : '3D PREVIEW STOPPED';
      if (img) {
        if (url) {
          img.src = url;
          img.alt = `${character.name} portrait`;
          img.hidden = false;
        } else {
          img.hidden = true;
          img.removeAttribute('src');
          img.alt = '';
        }
      }
      if (text) {
        text.textContent = unavailable
          ? (url
            ? `${character.name}'s 3D preview is not available on this device. Your choice is safe.`
            : 'The 3D preview is not available on this device. Your choice is safe.')
          : url
            ? `${character.name}'s 3D view stopped. Your choice is safe.`
            : `The 3D view for ${character.name} stopped. Retry when the device is ready.`;
      }
    }
    box.classList.remove('hidden');
    box.dataset.flyer = character.id;
    if (which === 'gallery') galleryFallbackAt = performance.now();
    else rosterFallbackAt = performance.now();
    // A real cached portrait needs the real model: warm it quietly if needed.
    if (!url && !isSkinnedHeroReady(character.id)) {
      preloadSkinnedHero(character.id, { priority: 0, background: true, preview: true }).then(() => {
        if (which === 'gallery' && galleryLost && state.current === 'gallery'
          && CHARACTERS[galleryIndex] && CHARACTERS[galleryIndex].id === character.id) {
          box.dataset.stamp = '';
          paintPreviewFallback('gallery', character);
        } else if (which === 'roster' && rosterLost && state.current === 'characters'
          && CHARACTERS[rosterIndex] && CHARACTERS[rosterIndex].id === character.id) {
          box.dataset.stamp = '';
          paintPreviewFallback('roster', character);
        }
      }).catch(() => {});
    }
  }

  function hidePreviewFallback(which) {
    const box = document.getElementById(which === 'gallery' ? 'gallery-fallback' : 'roster-fallback');
    if (box) box.classList.add('hidden');
  }

  function galleryPortraitCandidate() {
    return CHARACTERS[galleryIndex] || null;
  }

  function rosterPortraitCandidate() {
    return CHARACTERS[rosterIndex] || null;
  }

  function handleGalleryLost() {
    cancelGalleryPress();
    galleryLost = true;
    galleryRestorePending = false;
    stopGalleryLoop();
    paintPreviewFallback('gallery', galleryPortraitCandidate());
    gfxTrace('gallery-suspended', {
      flyer: CHARACTERS[galleryIndex] ? CHARACTERS[galleryIndex].id : null,
      selection: galleryIndex,
    });
  }

  function handleGalleryRestored() {
    galleryLost = false;
    galleryRestorePending = true;
    if (state.current !== 'gallery' || !gallery) {
      galleryRestorePending = false;
      hidePreviewFallback('gallery');
      return;
    }
    try {
      frameGalleryModel();
      drawGallery();
    } catch (e) {
      galleryLost = true;
      paintPreviewFallback('gallery', galleryPortraitCandidate());
      gfxTrace('preview-restore-error', { owner: 'gallery', message: String((e && e.message) || e) });
    }
    // drawGallery confirms the frame and only then clears the fallback.
  }

  function handleRosterLost() {
    cancelRosterPress();
    rosterLost = true;
    rosterRestorePending = false;
    stopRosterLoop();
    // A slide interrupted by context loss must still release the outgoing flyer.
    clearOutgoing();
    paintPreviewFallback('roster', rosterPortraitCandidate());
    gfxTrace('picker-suspended', {
      flyer: CHARACTERS[rosterIndex] ? CHARACTERS[rosterIndex].id : null,
      selection: rosterIndex,
    });
  }

  function handleRosterRestored() {
    rosterLost = false;
    rosterRestorePending = true;
    if (state.current !== 'characters' || !rosterView) {
      rosterRestorePending = false;
      hidePreviewFallback('roster');
      return;
    }
    try {
      if (rosterView.model) {
        rosterView.last = 0;
        frameRosterModel(rosterView.model);
        drawRoster(performance.now());
      } else {
        rosterRestorePending = false;
        hidePreviewFallback('roster');
      }
    } catch (e) {
      rosterLost = true;
      paintPreviewFallback('roster', rosterPortraitCandidate());
      gfxTrace('preview-restore-error', { owner: 'picker', message: String((e && e.message) || e) });
    }
  }

  function noteGalleryFrame() {
    gfxNoteFrame('gallery');
    if (!galleryRestorePending) return;
    if (gfxConfirmFrame('gallery')) {
      galleryRestorePending = false;
      hidePreviewFallback('gallery');
      startGalleryLoop();
    }
  }

  function noteRosterFrame() {
    gfxNoteFrame('picker');
    if (!rosterRestorePending) return;
    if (gfxConfirmFrame('picker')) {
      rosterRestorePending = false;
      hidePreviewFallback('roster');
      startRosterLoop();
    }
  }

  function retryPreview(which) {
    const owner = which === 'gallery' ? 'gallery' : 'picker';
    const unavailable = which === 'gallery' ? galleryUnavailable : rosterUnavailable;
    const lost = which === 'gallery' ? galleryLost : rosterLost;
    if (unavailable) {
      // The preview renderer never opened: try creating it again on demand.
      if (which === 'gallery') {
        if (state.current !== 'gallery') return false;
        const view = buildGallery();
        if (!view) {
          galleryLost = true;
          paintPreviewFallback('gallery', galleryPortraitCandidate());
          return false;
        }
        gallery = view;
        galleryUnavailable = false;
        galleryLost = false;
        galleryRestorePending = false;
        hidePreviewFallback('gallery');
        showGalleryCharacter(galleryIndex, { silentCue: true });
        startGalleryLoop();
        return true;
      }
      if (state.current !== 'characters') return false;
      const view = buildRosterView();
      if (!view) {
        rosterLost = true;
        paintPreviewFallback('roster', rosterPortraitCandidate());
        return false;
      }
      rosterView = view;
      rosterUnavailable = false;
      rosterLost = false;
      rosterRestorePending = false;
      hidePreviewFallback('roster');
      showRosterCharacter();
      startRosterLoop();
      return true;
    }
    if (lost) {
      const asked = gfxRestoreContext(owner);
      gfxTrace('preview-retry', { owner, asked, canRestore: gfxHasRestore(owner) });
      if (!asked) {
        const box = document.getElementById(which === 'gallery' ? 'gallery-fallback' : 'roster-fallback');
        const text = box && box.querySelector('.preview-fallback-text');
        if (text) text.textContent = 'This device must restore the 3D view by itself. Your choice is safe.';
      }
      return asked;
    }
    if (which === 'gallery' && gallery && state.current === 'gallery') {
      frameGalleryModel();
      drawGallery();
      startGalleryLoop();
    } else if (which === 'roster' && rosterView && state.current === 'characters') {
      if (rosterView.model) frameRosterModel(rosterView.model);
      drawRoster(performance.now());
      startRosterLoop();
    }
    return true;
  }

  function sizeRoster() {
    if (!rosterView) return;
    const rect = rosterView.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (rosterView.w === w && rosterView.h === h) return;
    rosterView.w = w;
    rosterView.h = h;
    rosterView.renderer.setSize(w, h, false);
    rosterView.cam.aspect = w / h;
    rosterView.cam.updateProjectionMatrix();
  }

  /** How far a flyer travels during a swipe, in metres of stage. */
  const SLIDE = 1.15;

  function clearOutgoing() {
    if (!rosterView || !rosterView.outgoing) return;
    rosterView.viewer.remove(rosterView.outgoing);
    disposeCharacterVisual(rosterView.outgoing);
    rosterView.outgoing = null;
    rosterView.slide = null;
  }

  function setRosterLoadState(id, status) {
    flyerPreview.rosterLoad = { id: id || null, status };
    const pill = document.getElementById('roster-load-pill');
    if (!pill) return;
    const visible = status === 'loading' || status === 'error';
    pill.classList.toggle('hidden', !visible);
    pill.classList.toggle('is-error', status === 'error');
    pill.disabled = status === 'loading';
    pill.textContent = status === 'loading' ? 'LOADING DETAIL…' : 'RETRY FULL PREVIEW';
    pill.dataset.flyer = id || '';
  }

  function requestRosterHero(character, request, { force = false } = {}) {
    const shownId = character.id;
    if (isSkinnedHeroReady(shownId)) {
      setRosterLoadState(shownId, 'ready');
      return;
    }
    setRosterLoadState(shownId, 'loading');
    const load = force ? retrySkinnedHero : preloadSkinnedHero;
    load(shownId, { priority: 0, preview: true }).then(() => {
      if (request !== rosterModelRequest || state.current !== 'characters') return;
      if (!CHARACTERS[rosterIndex] || CHARACTERS[rosterIndex].id !== shownId) return;
      if (!rosterView || !rosterView.model) return;
      if (rosterView.model.userData.flyerId !== shownId) return;
      if (rosterView.model.userData.skinned) {
        setRosterLoadState(shownId, 'ready');
        return;
      }
      let next = null;
      try {
        next = makeModel(getParts(), character);
      } catch (err) {
        if (next) disposeCharacterVisual(next);
        setRosterLoadState(shownId, 'error');
        return;
      }
      if (!next || !next.userData.skinned) {
        if (next) disposeCharacterVisual(next);
        setRosterLoadState(shownId, 'error');
        return;
      }
      const old = rosterView.model;
      if (old.userData && old.userData.performance) old.userData.performance.dispose();
      // Preserve the position and camera; only the actor changes. The picker
      // faces forward, so a late arrival never inherits a placeholder's turn.
      next.userData.frontYaw = old.userData.frontYaw;
      next.position.copy(old.position);
      next.rotation.copy(old.rotation);
      next.scale.copy(old.scale);
      rosterView.viewer.add(next);
      rosterView.viewer.remove(old);
      rosterView.model = next;
      ensurePerformance(next);
      const swappedV2 = volumeTwoPreviewFor(next);
      if (swappedV2) swappedV2.perform();
      disposeCharacterVisual(old);
      setRosterLoadState(shownId, 'ready');
      rosterView.last = 0;
      rosterView.perfAt = 0;
      if (rosterLost) {
        paintPreviewFallback('roster', character);
      } else {
        frameRosterModel(next);
        drawRoster(performance.now());
      }
    }).catch(() => {
      if (request !== rosterModelRequest || state.current !== 'characters') return;
      if (!CHARACTERS[rosterIndex] || CHARACTERS[rosterIndex].id !== shownId) return;
      if (!rosterView || !rosterView.model || rosterView.model.userData.flyerId !== shownId) return;
      setRosterLoadState(shownId, 'error');
    });
  }

  function retryRosterHero() {
    if (state.current !== 'characters') return;
    const character = CHARACTERS[rosterIndex];
    if (!character) return;
    if (isSkinnedHeroReady(character.id)) {
      setRosterLoadState(character.id, 'ready');
      return;
    }
    requestRosterHero(character, rosterModelRequest, { force: true });
  }

  /**
   * Phase 01: both flyer previews use one shared standing fit (fitStanding):
   * the authored idle pose scaled inside the usable stage, feet on its floor
   * line. The camera is constant for a flyer and layout and is only updated on
   * flyer change, model load or layout change, never per frame while the
   * performance moves.
   */
  /**
   * Phase 08: the usable part of the stage, after the top bar and the two
   * arrow columns. The fit and the camera both use this rectangle, so boots,
   * hair and accessories stay clear of every control at any aspect ratio.
   */
  function rosterSafeFrame() {
    const canvas = rosterView && rosterView.canvas;
    if (!canvas) return null;
    const cr = canvas.getBoundingClientRect();
    const cw = Math.max(1, cr.width);
    const ch = Math.max(1, cr.height);
    const pad = 8;
    let left = pad;
    let right = pad;
    let top = pad;
    // Reserve the bottom control row under the boots: the Face Front pill and,
    // in this layout, the two arrows sit there so showing or turning can never
    // cover a sole, a prop or a long name.
    let bottom = 48;
    const topbar = document.querySelector('.screen.characters .cs-topbar');
    if (topbar) {
      const tr = topbar.getBoundingClientRect();
      if (tr.height && tr.bottom > cr.top) top = Math.max(top, tr.bottom - cr.top + 8);
    }
    const arrows = document.querySelectorAll('.screen.characters .cs-arrow');
    for (const arrow of arrows) {
      const ar = arrow.getBoundingClientRect();
      if (!ar.width || !ar.height) continue;
      // Bottom-row arrows share the reserved control strip with Face Front.
      if (ar.top - cr.top > ch * 0.55) {
        bottom = Math.max(bottom, cr.bottom - ar.top + 6);
        continue;
      }
      const mid = ar.left + ar.width / 2;
      if (mid < cr.left + cw / 2) left = Math.max(left, ar.right - cr.left + 10);
      else right = Math.max(right, cr.right - ar.left + 10);
    }
    if (left + right > cw * 0.62) {
      const k = (cw * 0.62) / (left + right);
      left *= k;
      right *= k;
    }
    if (top > ch * 0.34) top = ch * 0.34;
    const w = Math.max(64, cw - left - right);
    const h = Math.max(64, ch - top - bottom);
    return {
      cw, ch, left, right, top, bottom, w, h,
      aspect: Math.max(0.2, w / h),
      cx: left + w / 2,
      cy: top + h / 2,
    };
  }

  function frameRosterModel(model) {
    if (!rosterView || !model) return;
    sizeRoster();
    const cam = rosterView.cam;
    const safe = rosterSafeFrame() || {
      cw: Math.max(1, cam.aspect || 1) * 100, ch: 100, left: 0, right: 0, top: 0, bottom: 0,
      w: Math.max(1, cam.aspect || 1) * 100, h: 100, aspect: Math.max(0.2, cam.aspect || 1), cx: Math.max(1, cam.aspect || 1) * 50, cy: 50,
    };
    rosterView.safe = safe;
    // Frame the authored standing pose inside the measured safe rectangle
    // between the top bar, the arrow controls and the bottom row. The fit is
    // constant for a flyer and layout: the camera eases only when the flyer or
    // the layout changes, never while limbs move.
    const fit = fitStanding(model, rosterView, {
      usable: { x: safe.left, y: safe.top, w: safe.w, h: safe.h },
      cw: safe.cw, ch: safe.ch, fov: cam.fov,
    });
    rosterView.fit = fit;
    rosterView.aim = {
      pos: new THREE.Vector3(fit.lookX, fit.lookY, fit.dist),
      look: new THREE.Vector3(fit.lookX, fit.lookY, 0),
    };
    if (!rosterView.aimed) {
      // first character in a fresh view: no need to slide into place
      rosterView.aimed = true;
      cam.position.copy(rosterView.aim.pos);
      rosterView.look.copy(rosterView.aim.look);
      cam.lookAt(rosterView.look);
    }
    // Ground the soft shadow disc and the warm floor glow on the sole line.
    if (rosterView.pool) {
      rosterView.pool.position.y = fit.floorY + 0.003;
      rosterView.pool.scale.setScalar(Math.max(0.7, fit.stand.reach * 1.9));
    }
    if (rosterView.glow) {
      rosterView.glow.position.y = fit.floorY + 0.001;
      rosterView.glow.scale.setScalar(Math.max(0.85, fit.stand.reach * 2.2));
    }
  }

  let autoPerf = { id: null, at: 0 };

  function showRosterCharacter(selection = null) {
    if (!rosterView && !rosterUnavailable) {
      rosterView = buildRosterView();
      if (!rosterView) {
        rosterUnavailable = true;
        rosterLost = true;
        gfxTrace('preview-unavailable', { owner: 'picker' });
      }
    }
    const request = ++rosterModelRequest;
    const dir = rosterSlideDir;
    rosterSlideDir = 0;
    const prevId = CHARACTERS[rosterIndex] ? CHARACTERS[rosterIndex].id : null;
    clearOutgoing();
    cancelRosterPress();
    if (rosterView && rosterView.model) {
      // Leaving one flyer for the next cancels the old act, silences its cues
      // and restores its bind pose before the model slides out or is disposed.
      if (rosterView.model.userData && rosterView.model.userData.performance) {
        rosterView.model.userData.performance.dispose();
      }
      // a deliberate arrow change keeps the flyer leaving on stage for the
      // length of the slide, so the next one arrives into a live scene
      if (dir && !stillMotion() && state.current === 'characters' && !rosterLost) {
        rosterView.outgoing = rosterView.model;
        rosterView.slide = { at: performance.now(), dir };
      } else {
        rosterView.viewer.remove(rosterView.model);
        disposeCharacterVisual(rosterView.model);
      }
    }
    const character = CHARACTERS[rosterIndex];
    if (!character) return;
    // Drop the flyer the player just left if its download is still in flight.
    if (prevId && prevId !== character.id && !isSkinnedHeroReady(prevId)) cancelSkinnedHeroLoad(prevId);
    setRosterSpin(0);
    const sel = selection || flyerSelectionFor(character);
    gestureKind = sel.idleKey;
    if (rosterView && !rosterUnavailable) {
      const model = makeModel(getParts(), character);
      rosterView.viewer.add(model);
      // Phase 01: the picker opens facing the player (yaw 0) on both the
      // placeholder and the loaded GLB; only the player's drag turns the flyer.
      model.position.set(0, 0.86, 0);
      model.userData.frontYaw = 0;
      model.rotation.set(0, 0, 0);
      model.scale.set(1, 1, 1);
      rosterView.model = model;
      rosterView.perfAt = 0;
      perfFreeze.roster = null;
      ensurePerformance(model);
      const v2Preview = volumeTwoPreviewFor(model);
      if (v2Preview) v2Preview.perform();

      // On-demand preview: the selected flyer asks for its GLB at top priority,
      // even when it is locked. The request token and captured id reject a late
      // result after the player moves on or leaves the screen.
      const shownId = character.id;
      if (!isSkinnedHeroReady(shownId)) requestRosterHero(character, request);
      else setRosterLoadState(shownId, 'ready');
      const rosterIds = CHARACTERS.map((c) => c.id);
      const n = rosterIds.length;
      cancelBackgroundSkinnedHeroes(n > 1
        ? [shownId, rosterIds[(rosterIndex - 1 + n) % n], rosterIds[(rosterIndex + 1) % n]]
        : [shownId]);
      preloadAdjacentSkinnedHeroes(CHARACTERS.map((c) => c.id), rosterIndex, { priority: 2, maxBackground: 1 });

      // constant framing from the measured envelope (or the rest-pose box)
      frameRosterModel(model);
      // the incoming flyer waits off stage on the side the arrow came from
      if (rosterView.slide) model.position.x = dir * SLIDE;

      if (rosterLost) {
        rosterView.last = 0;
        paintPreviewFallback('roster', character);
        return;
      }
      drawRoster(performance.now());
      return;
    }
    if (rosterView) rosterView.last = 0;
    paintPreviewFallback('roster', character);
  }

  function drawRoster(now) {
    if (!rosterView || !rosterView.model || document.hidden || rosterLost) return;
    // The menu is a portrait scene, not gameplay: 30 fps keeps the gesture
    // readable while leaving GPU headroom on a phone.
    if (rosterView.last && now - rosterView.last < 30) return;
    rosterView.last = now;
    sizeRoster();
    const time = now / 1000;
    const model = rosterView.model;
    if (perfFreeze.roster && applyPerfFreeze('roster')) {
      // frozen proof frame: keep the camera easing, skip the controller
      const aimF = rosterView.aim;
      if (aimF) { rosterView.cam.position.copy(aimF.pos); rosterView.look.copy(aimF.look); rosterView.cam.lookAt(rosterView.look); }
      model.rotation.y = model.userData.frontYaw ?? 0;
      if (rosterView.viewer) rosterView.viewer.rotation.y = rosterSpin;
      rosterView.renderer.render(rosterView.scene, rosterView.cam);
      noteRosterFrame();
      return;
    }
    const perf = ensurePerformance(model);
    const v2 = volumeTwoPreviewFor(model);
    if (perf) {
      // Phase 3 controller: same clip as the Gallery, full-body, paused in the
      // background, reduced-motion alternative when the OS asks for it.
      const dt = rosterView.perfAt ? Math.min(0.1, Math.max(0, (now - rosterView.perfAt) / 1000)) : 0;
      rosterView.perfAt = now;
      perf.update(dt, { reducedMotion: stillMotion(), paused: document.hidden });
    } else if (v2) {
      const dt = rosterView.perfAt ? Math.min(0.1, Math.max(0, (now - rosterView.perfAt) / 1000)) : 0;
      rosterView.perfAt = now;
      v2.tick(dt, { reducedMotion: stillMotion(), paused: document.hidden });
      model.rotation.set(0, 0, 0);
      model.scale.set(1, 1, 1);
      model.position.y = 0.86;
      model.position.z = 0;
    } else {
      const t = gestureAt ? (now - gestureAt) / 1000 : 99;
      const pose = poseFor(gestureKind, t);

      // the gesture hands over to the idle in its last half second: no snap when
      // the flourish ends
      const seq = SEQUENCES[gestureKind];
      const total = seq ? seq.reduce((sum, step) => sum + step.d, 0) : 0;
      const settle = t >= total ? 1 : Math.max(0, Math.min(1, (t - (total - 0.45)) / 0.45));
      if (settle > 0) {
        const idle = idleMotion(time, rosterIndex * 1.7, gestureKind);
        for (const key of IDLE_KEYS) pose[key] = (pose[key] || 0) + idle[key] * settle;
      }
      applyPose(model, pose, time);
    }

    // Manual rotation only: no auto-spin, no inertia and no drift. The viewer
    // group carries the chosen angle; the model child keeps its own pose/turn.
    const baseYaw = model.userData.frontYaw ?? 0;
    if (perf || v2) model.rotation.y = baseYaw;
    if (rosterView.viewer) rosterView.viewer.rotation.y = rosterSpin;

    // the camera eases to whatever the current flyer needs, so an arrow change
    // never makes the view jump to a new distance
    const aim = rosterView.aim;
    if (aim) {
      const dt = Math.min(0.12, Math.max(0.016, (now - (rosterView.aimAt || now - 33)) / 1000));
      rosterView.aimAt = now;
      const k = 1 - Math.exp(-9 * dt);
      rosterView.cam.position.lerp(aim.pos, k);
      rosterView.look.lerp(aim.look, k);
      rosterView.cam.lookAt(rosterView.look);
    }
    // the deliberate arrow change slides the next flyer in and the old one out
    // the other side. The camera and the sheet never move, so nothing reloads
    const slide = rosterView.slide;
    if (slide) {
      const p = Math.min(1, Math.max(0, (now - slide.at) / 300));
      const ease = 1 - Math.pow(1 - p, 3);
      rosterView.model.position.x = slide.dir * SLIDE * (1 - ease);
      if (rosterView.outgoing) rosterView.outgoing.position.x = -slide.dir * SLIDE * ease;
      if (p >= 1) clearOutgoing();
    }
    rosterView.renderer.render(rosterView.scene, rosterView.cam);
    noteRosterFrame();
  }

  /**
   * The collection, in one strip: a segment per flyer, bright when the flyer is
   * yours, gold and tall for the one on screen, and a tap jumps straight to it.
   * Ownership and position are the same glance, instead of two.
   */
  function buildRail() {
    const rail = document.getElementById('roster-rail');
    if (!rail || rail.children.length) return;
    rail.innerHTML = CHARACTERS.map((c, i) =>
      `<button class="cs-seg" type="button" role="tab" data-at="${i}" aria-label="${c.name}"></button>`
    ).join('');
  }

  function refreshRail() {
    const rail = document.getElementById('roster-rail');
    if (!rail) return;
    const entries = roster.catalog();
    // a window of nine: enough to read the neighbourhood, wide enough to tap
    const start = Math.min(Math.max(rosterIndex - 4, 0), Math.max(0, entries.length - 9));
    [...rail.children].forEach((seg, i) => {
      const entry = entries[i];
      if (!entry) return;
      const owned = entry.ownership.owned;
      seg.classList.toggle('owned', owned);
      seg.classList.toggle('locked', !owned);
      seg.classList.toggle('active', i === rosterIndex);
      seg.setAttribute('aria-selected', i === rosterIndex ? 'true' : 'false');
      seg.setAttribute('aria-label', `${CHARACTERS[i].name} — ${owned ? 'owned' : 'locked'}`);
      // a window of nine keeps every dot a real tap target on a small phone
      seg.hidden = i < start || i > start + 8;
    });
    // how much of the roster is yours, in one number beside the strip
    const count = document.getElementById('roster-count');
    if (count) {
      const owned = entries.filter((e) => e.ownership.owned).length;
      count.innerHTML = `<b>${owned}</b> / ${entries.length} OWNED`;
    }
  }

  let rosterSlideDir = 0;
  let rosterSpin = 0;
  // One active stage pointer only. Rotation is fully manual like the Gallery:
  // no velocity, no inertia and no automatic drift. A drag less than the
  // jitter tolerance stays a press; once drag intent wins, release can never
  // be a tap or a flyer change. Only arrows and keyboard arrows browse.
  let rosterPress = null;
  const ROSTER_DRAG_PX = 10;
  const ROSTER_RAD_PER_PX = 0.012;
  const ROSTER_FACE_FRONT_EPS = 0.035;
  const ROSTER_STAGE_EXCLUDE = '.cs-arrow, .cs-topbar, #roster-load-pill, #roster-face-front, #roster-replay, .cs-sheet, #roster-sheet, #roster-info-sheet, #roster-fallback, #roster-note, button, a, input, textarea, select';
  let rosterResize = 0;
  let rosterLoop = 0;
  let rosterLoopRunning = false;

  function normalizeRosterYaw(angle) {
    const tau = Math.PI * 2;
    let a = angle % tau;
    if (a > Math.PI) a -= tau;
    if (a < -Math.PI) a += tau;
    return a;
  }

  function paintRosterFaceFront() {
    const btn = document.getElementById('roster-face-front');
    if (!btn) return;
    const show = state.current === 'characters' && !!rosterView && !!rosterView.model
      && Math.abs(normalizeRosterYaw(rosterSpin)) > ROSTER_FACE_FRONT_EPS;
    btn.classList.toggle('hidden', !show);
  }

  function setRosterSpin(value) {
    rosterSpin = value;
    if (rosterView && rosterView.viewer) {
      rosterView.viewer.rotation.y = value;
      rosterView.viewer.updateMatrixWorld(true);
    }
    paintRosterFaceFront();
  }

  function cancelRosterPress() {
    if (!rosterPress) return;
    const p = rosterPress;
    rosterPress = null;
    if (p.captureEl) {
      try { p.captureEl.releasePointerCapture(p.id); } catch (e) { /* capture already gone */ }
    }
    paintRosterFaceFront();
  }

  function stillMotion() {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function rosterCanvas() {
    return document.getElementById('roster-canvas');
  }

  function rosterStage() {
    return document.getElementById('roster-stage');
  }

  function rosterSheetEl() {
    return document.getElementById('roster-plate');
  }

  /* ------------------------------------------------- the stage and sharing */

  /* ---- the slightly damaged tube (section 4) ----------------------------- */

  let signFaultTimer = 0;

  /**
   * One small fault on the sign: a single tube loses its gas for a moment, the
   * perimeter ring stutters, or the whole board dips for a blink. Faults come a
   * few seconds apart at random, never more than one at a time, so the sign reads
   * as old and still working — not as a blinking warning light.
   */
  function signFault() {
    if (stillMotion()) return;
    const neon = document.querySelector('.characters .cs-sign .cs-neon');
    if (!neon) return;
    const tubes = [...neon.querySelectorAll('.n')];
    if (!tubes.length) return;
    const tube = tubes[Math.floor(Math.random() * tubes.length)];
    tube.classList.remove('is-fault');
    tube.classList.add('is-fault');
    window.setTimeout(() => tube.classList.remove('is-fault'), 320 + Math.random() * 240);
  }

  /** Queue the next single-tube fault, only while the picker is on show. */
  function scheduleSignFault() {
    window.clearTimeout(signFaultTimer);
    if (stillMotion()) return;
    signFaultTimer = window.setTimeout(() => {
      if (state.current !== 'characters') return;
      signFault();
      scheduleSignFault();
    }, 4200 + Math.random() * 5000);
  }

  /**
   * The stage dressing: a lit backdrop, a spotlight and a floor, drawn in CSS
   * behind the live model. It is built once and left alone, so opening the
   * picker costs nothing after the first time.
   */
  function ensureStageDressing() {
    const stage = document.getElementById('roster-stage');
    if (stage && !stage.querySelector('.cs-backdrop')) {
      const back = document.createElement('div');
      back.className = 'cs-backdrop';
      back.setAttribute('aria-hidden', 'true');
      // the front door's sign, hung behind the flyer and turned down to a glow:
      // a real board on two hangers, a perimeter tube and four coloured tubes.
      // The picker stays the brightest thing on the screen.
      const tubePath = {
        o: 'M140 62 C177 62 188 92 188 125 C188 158 177 188 140 188 C103 188 92 158 92 125 C92 92 103 62 140 62 Z',
        u: 'M236 64 L236 146 C236 174 252 188 278 188 C304 188 320 174 320 146 L320 64',
        c: 'M458 82 C442 66 420 60 398 68 C372 78 360 100 360 125 C360 150 372 172 398 182 C420 190 442 184 458 168',
        h: 'M512 64 L512 188 M584 64 L584 188 M512 125 L584 125',
      };
      const tube = (cls, d) => `<g class="n ${cls}"><path class="tube-halo" d="${d}"/><path class="tube-core" d="${d}"/></g>`;
      back.innerHTML = '<span class="cs-wall"></span>' +
        // section 28: the room is not a flat wall any more. A slow haze drifts
        // behind everything, dust turns in the light, and one wide sweep crosses
        // the wall and comes back. All of it is CSS motion, so it costs no frames.
        '<span class="cs-haze"></span>' +
        '<span class="cs-motes" aria-hidden="true"></span>' +
        '<span class="cs-sweep"></span>' +
        '<span class="cs-glow"></span>' +
        '<span class="cs-strips" aria-hidden="true"></span>' +
        '<span class="cs-sign" aria-hidden="true">' +
          '<span class="cs-hangers"><i></i><i></i></span>' +
          '<span class="cs-board"></span>' +
          '<svg class="cs-neon" viewBox="0 0 640 250" preserveAspectRatio="xMidYMid meet" focusable="false" aria-hidden="true">' +
            tube('n1', tubePath.o) + tube('n2', tubePath.u) + tube('n3', tubePath.c) + tube('n4', tubePath.h) +
          '</svg>' +
          '<span class="cs-glint"></span>' +
        '</span>' +
        '<span class="cs-spot"></span><span class="cs-floor"></span><span class="cs-ring"></span>';
      // the dust: fourteen specks, each on its own slow climb and its own lane
      const motes = back.querySelector('.cs-motes');
      for (let i = 0; i < 14; i += 1) {
        const mote = document.createElement('i');
        mote.style.cssText = `--x:${((i * 7.7 + 5) % 96).toFixed(1)}%;--d:${(13 + (i % 5) * 3.4).toFixed(1)}s;`
          + `--delay:-${(i * 1.9).toFixed(1)}s;--s:${(1.6 + (i % 3) * 0.9).toFixed(1)}px;--o:${(0.14 + (i % 4) * 0.05).toFixed(2)};`;
        motes.appendChild(mote);
      }
      stage.insertBefore(back, stage.firstChild);
    }
    const rail = document.getElementById('roster-rail');
    if (rail && !document.getElementById('roster-count')) {
      const count = document.createElement('div');
      count.className = 'cs-count';
      count.id = 'roster-count';
      count.setAttribute('aria-live', 'polite');
      rail.parentNode.insertBefore(count, rail);
    }
  }

  // The picker has no share button: a player is choosing a flyer to play as,
  // not sending a card. Sharing lives in the Character Gallery, where a photo of
  // the flyer in their room is the thing worth sending.

  /**
   * Move to a flyer. The stage, the camera and the sheet hold their position:
   * the model slides off and the next slides in, and only the name fades up, so
   * a deliberate change reads as one character replacing another, never a reload.
   */
  function swapRoster(index, dir) {
    const next = ((index % CHARACTERS.length) + CHARACTERS.length) % CHARACTERS.length;
    if (next === rosterIndex) {
      paintRoster();
      return;
    }
    rosterIndex = next;
    rosterNote('');
    rosterSlideDir = dir >= 0 ? 1 : -1;
    paintRoster({ immediate: true });
    const info = document.getElementById('roster-info');
    if (info && !stillMotion() && typeof info.animate === 'function') {
      info.animate(
        [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
        { duration: 240, easing: 'cubic-bezier(.2,.9,.3,1)' }
      );
    }
  }

  function playCurrentCue() {
    const c = CHARACTERS[rosterIndex];
    if (!c) return false;
    return playFlyerCue(c, 'roster');
  }

  /** A new selection: build its actor and set its idle key. No auto performance. */
  function playRosterPreview() {
    const c = CHARACTERS[rosterIndex];
    if (!c) return;
    const selection = flyerSelectionFor(c);
    gestureKind = selection.idleKey;
    gestureAt = performance.now();
    showRosterCharacter(selection);
    const model = rosterView && rosterView.model;
    const perf = model && ensurePerformance(model);
    if (perf) {
      // No automatic performance on arrival: the flyer rests in its own idle
      // until the player taps. The act carries its own sound markers, so the
      // legacy one-shot cue stays quiet here.
      drawRoster(performance.now());
      return;
    }
    if (performance.now() >= previewMuteUntil) playCurrentCue();
  }

  /** A tap on the current flyer replays its own performance (or legacy gesture). */
  function playRosterTap(source = 'roster-tap') {
    const c = CHARACTERS[rosterIndex];
    if (!c) return false;
    if (!rosterView || !rosterView.model) {
      playRosterPreview();
      return true;
    }
    const model = rosterView.model;
    const perf = ensurePerformance(model);
    if (perf) {
      // a second tap during the performance never stacks clips or cues;
      // the Replay button cancels the old act and safely restarts it
      const started = source === 'roster-replay' ? perf.replay(source) : perf.play(source);
      if (started) autoPerf = { id: c.id, at: performance.now() };
      rosterView.last = 0;
      drawRoster(performance.now());
      return started;
    }
    if (volumeTwoPreviewFor(model)) {
      const started = startVolumeTwoAct(model, source);
      if (started) {
        if (performance.now() >= previewMuteUntil) playCurrentCue();
        autoPerf = { id: c.id, at: performance.now() };
      }
      rosterView.last = 0;
      drawRoster(performance.now());
      return started;
    }
    const selection = flyerSelectionFor(c);
    gestureKind = selection.idleKey;
    gestureAt = performance.now();
    if (performance.now() >= previewMuteUntil) playCurrentCue();
    rosterView.last = 0;
    drawRoster(performance.now());
    return true;
  }

  /** Rapid taps collapse into one preview: no stacked models, gestures or stings. */
  function schedulePreview(delay = 70) {
    const token = ++previewToken;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      if (token !== previewToken || state.current !== 'characters') return;
      playRosterPreview();
    }, delay);
  }

  function startRoster({ from = null } = {}) {
    // A fresh Play visit opens on the equipped flyer. Returning from level
    // select keeps the flyer the player deliberately chose on this visit, and
    // returning from the currency packs restores the browsed flyer preview.
    if (from !== 'levels') {
      // Returning from the currency packs keeps the browsed flyer preview too.
      if (from !== 'bucks') {
        const at = CHARACTERS.findIndex((c) => c.id === roster.selected().id);
        if (at >= 0) rosterIndex = at;
      }
    }
    rosterOpened = true;
    autoPerf = { id: null, at: 0 };
    if (!rosterView && !rosterUnavailable) {
      rosterView = buildRosterView();
      if (!rosterView) {
        rosterUnavailable = true;
        rosterLost = true;
        gfxTrace('preview-unavailable', { owner: 'picker' });
      }
    }
    ensureStageDressing();
    buildRail();
    paintRoster({ immediate: true });
    document.querySelectorAll('.characters .cs-sign .is-fault, .characters .cs-sign .is-brownout, .characters .cs-sign.is-ring-fault')
      .forEach((el) => el.classList.remove('is-fault', 'is-brownout', 'is-ring-fault'));
    scheduleSignFault();
    if (rosterLost) {
      rosterLoopRunning = false;
      gfxMarkLoop('picker-preview', false);
      stopRosterLoop();
      paintPreviewFallback('roster', rosterPortraitCandidate());
      if ((!rosterView || !rosterView.model) && rosterPortraitCandidate()) showRosterCharacter();
    } else {
      hidePreviewFallback('roster');
      startRosterLoop();
    }
  }

  function startRosterLoop() {
    if (!rosterView || state.current !== 'characters' || rosterLost || document.hidden) {
      rosterLoopRunning = false;
      gfxMarkLoop('picker-preview', false);
      return;
    }
    if (rosterLoopRunning) return;
    rosterLoopRunning = true;
    gfxMarkLoop('picker-preview', () => rosterLoopRunning && state.current === 'characters' && !document.hidden && !rosterLost);
    const loopToken = ++rosterLoop;
    const loop = (now) => {
      if (state.current !== 'characters' || loopToken !== rosterLoop || rosterLost || document.hidden) {
        if (loopToken === rosterLoop) {
          rosterLoopRunning = false;
          gfxMarkLoop('picker-preview', false);
        }
        return;
      }
      drawRoster(now);
      if (!rosterLoopRunning || rosterLost || state.current !== 'characters' || document.hidden) return;
      rosterRaf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(rosterRaf);
    loop(performance.now());
  }

  function stopRosterLoop() {
    rosterLoop += 1;
    rosterLoopRunning = false;
    cancelAnimationFrame(rosterRaf);
    gfxMarkLoop('picker-preview', false);
  }

  function stopRoster() {
    cancelRosterPress();
    stopRosterLoop();
    cancelBackgroundSkinnedHeroes([]);
    if (rosterLost) hidePreviewFallback('roster');
    setRosterLoadState(null, 'ready');
    clearTimeout(previewTimer);
    clearTimeout(signFaultTimer);
    closeRosterInfo({ focus: false });
    previewToken += 1;
    rosterModelRequest += 1;
    clearOutgoing();
    perfFreeze.roster = null;
    // The preview model is not needed while playing: release its merged
    // buffers now, and rebuild from the shared caches when the roster reopens.
    if (rosterView && rosterView.model) {
      if (rosterView.model.userData.performance) rosterView.model.userData.performance.dispose();
      rosterView.viewer.remove(rosterView.model);
      disposeCharacterVisual(rosterView.model);
      rosterView.model = null;
      rosterView.last = 0;
      rosterView.perfAt = 0;
      autoPerf = { id: null, at: 0 };
      // the next open frames from scratch instead of gliding in from wherever
      // the camera happened to be left
      rosterView.aimed = false;
    }
    setRosterSpin(0);
  }

  function rosterNote(text) {
    const node = document.getElementById('roster-note');
    if (!node) return;
    node.textContent = text;
    node.classList.toggle('hidden', !text);
    clearTimeout(rosterToast);
    if (text) rosterToast = setTimeout(() => node.classList.add('hidden'), 2600);
  }

  /** The longest names step down a size rather than ending in an ellipsis. */
  function fitRosterName() {
    const nameEl = document.getElementById('roster-name');
    if (!nameEl) return;
    nameEl.style.fontSize = '';
    let size = parseFloat(getComputedStyle(nameEl).fontSize) || 24;
    while (nameEl.scrollWidth > nameEl.clientWidth + 1 && size > 15) {
      size -= 1;
      nameEl.style.fontSize = `${size}px`;
    }
  }

  function paintRoster(opts = {}) {
    const c = CHARACTERS[rosterIndex];
    const entry = roster.entry(c.id);
    const owned = entry.ownership.owned;
    const selected = entry.ownership.selected;
    const rarityDef = RARITY[c.rarity] || RARITY.common;
    const tint = rarityDef.color;
    const name = document.getElementById('roster-name');
    if (name) name.textContent = c.name;
    fitRosterName();
    // one short personality line on Play; the quote and the full bio live in Info
    const tagline = document.getElementById('roster-tagline');
    if (tagline) tagline.textContent = c.tagline || c.personality || '';
    const infoRarity = document.getElementById('roster-info-rarity');
    if (infoRarity) {
      infoRarity.textContent = rarityDef.label;
      infoRarity.style.color = tint;
    }
    const infoTitle = document.getElementById('roster-info-title');
    if (infoTitle) infoTitle.textContent = c.name;
    const quote = document.getElementById('roster-quote');
    if (quote) quote.textContent = c.quote || c.tagline || '';
    const bio = document.getElementById('roster-bio');
    if (bio) bio.textContent = c.description || '';
    const infoBtn = document.getElementById('roster-info-btn');
    if (infoBtn) infoBtn.setAttribute('aria-label', `Info about ${c.name}`);

    const rarity = document.getElementById('roster-rarity');
    // the room takes the colour of the flyer standing in it: the floor pool, the
    // drifting haze and the ring on the stage all shift to their tier
    const stage = document.getElementById('roster-stage');
    if (stage) stage.style.setProperty('--cs-accent', tint);
    if (rarity) {
      rarity.style.color = tint;
      const label = rarity.querySelector('span');
      if (label) label.textContent = rarityDef.label;
    }
    const sheet = rosterSheetEl();
    if (sheet) sheet.style.setProperty('--rarity', tint);

    // one primary action: Play for owned, Purchase for affordable, Get Ouch
    // Bucks for a shortfall. Price lives in the button; the shortfall is one line.
    const buy = document.getElementById('roster-buy');
    const shortEl = document.getElementById('roster-short');
    const balance = wallet.balance();
    buy.className = 'cs-primary';
    buy.disabled = false;
    if (owned) {
      buy.textContent = 'PLAY';
      buy.classList.add('play');
      buy.setAttribute('aria-label', `Play as ${c.name}`);
      if (shortEl) { shortEl.textContent = ''; shortEl.classList.add('hidden'); }
    } else if (balance >= c.price) {
      buy.textContent = `PURCHASE FOR ${formatBucks(c.price)} OUCH BUCKS`;
      buy.classList.add('unlock');
      buy.setAttribute('aria-label', `Purchase ${c.name} for ${formatBucks(c.price)} Ouch Bucks`);
      if (shortEl) { shortEl.textContent = ''; shortEl.classList.add('hidden'); }
    } else {
      buy.textContent = 'GET OUCH BUCKS';
      buy.classList.add('store');
      buy.setAttribute('aria-label', `Not enough Ouch Bucks — ${formatBucks(c.price - balance)} more needed. Open the store.`);
      if (shortEl) {
        shortEl.textContent = `Need ${formatBucks(c.price - balance)} more Ouch Bucks`;
        shortEl.classList.remove('hidden');
      }
    }

    paintWallet();
    refreshRail();
    paintPerformanceReplay('roster', c);
    if (opts.immediate) {
      clearTimeout(previewTimer);
      previewToken += 1;
      playRosterPreview();
    } else if (!opts.metaOnly) {
      schedulePreview();
    }
  }

  function stepRoster(delta, fromOffset = 0) {
    if (!CHARACTERS.length) return;
    cancelRosterPress();
    swapRoster(rosterIndex + delta, delta, fromOffset);
  }

  /* -------------------------------------------------- roster purchase flow */

  let rosterPending = null;
  let rosterPendingPrice = 0;
  let rosterBusy = false;
  let rosterSheetToken = 0;
  // which screen the open confirmation belongs to: a purchase started in the
  // gallery must not resolve against a roster the player has since opened
  let purchaseSource = 'characters';

  function rosterSheetNode() {
    return document.getElementById('roster-sheet');
  }

  function paintRosterSheetArt(c) {
    const art = document.getElementById('roster-sheet-art');
    if (!art || !c) return;
    art.dataset.kind = 'characters';
    let url = '';
    try { url = shopThumb(c); } catch (e) { url = ''; }
    if (!url && isVolumeTwoFlyer(c.id)) url = volumeTwoPortraitUrl(c.id, HERO_ART_VERSION);
    if (url) {
      art.style.background = '';
      if (!art.querySelector('img') || art.querySelector('img').dataset.flyer !== c.id) {
        art.innerHTML = `<img src="${url}" alt="${c.name}" data-flyer="${c.id}">`;
      }
      if (!isSkinnedHeroReady(c.id)) {
        preloadSkinnedHero(c.id, { priority: 0, background: true, preview: true }).then(() => {
          if (rosterPending === c.id && state.current === purchaseSource) syncRosterSheet();
        }).catch(() => {});
      }
      return;
    }
    const [sky, deep, glow] = FLYER_ROOMS[c.id] || ROOM_FALLBACK;
    art.innerHTML = '<span class="roster-sheet-art-wait">LOADING PORTRAIT</span>';
    art.style.background = `radial-gradient(70% 70% at 50% 42%, ${glow}33, transparent 72%), linear-gradient(160deg, ${sky}, ${deep})`;
    if (!isSkinnedHeroReady(c.id)) {
      preloadSkinnedHero(c.id, { priority: 0, background: true, preview: true }).then(() => {
        if (rosterPending === c.id && state.current === purchaseSource) syncRosterSheet();
      }).catch(() => {});
    }
  }

  /** Keep the open confirmation honest: artwork, type, price, balance and remaining. */
  function syncRosterSheet() {
    if (!rosterPending) return;
    const c = CHARACTERS.find((x) => x.id === rosterPending);
    if (!c) return;
    const balance = wallet.balance();
    const price = c.free ? 0 : c.price;
    const short = Math.max(0, price - balance);
    const kind = document.getElementById('roster-sheet-kind');
    const name = document.getElementById('roster-sheet-name');
    const priceEl = document.getElementById('roster-sheet-price');
    const walletEl = document.getElementById('roster-sheet-balance');
    const after = document.getElementById('roster-sheet-after');
    const confirm = document.getElementById('roster-sheet-confirm');
    if (kind) kind.textContent = 'FLYER';
    if (name) name.textContent = c.name;
    if (priceEl) priceEl.textContent = formatBucks(price);
    if (walletEl) walletEl.textContent = formatBucks(balance);
    if (after) {
      after.textContent = short > 0
        ? `Need ${formatBucks(short)} more Ouch Bucks`
        : `Remaining balance: ${formatBucks(balance - price)} Ouch Bucks`;
      after.classList.toggle('short', short > 0);
    }
    if (confirm) {
      confirm.disabled = rosterBusy || short > 0;
      confirm.textContent = rosterBusy ? 'CONFIRMING…' : 'CONFIRM PURCHASE';
      confirm.dataset.pending = c.id;
    }
    const bucks = document.getElementById('roster-sheet-bucks');
    if (bucks) bucks.classList.toggle('hidden', short <= 0 || rosterBusy);
    const sheet = rosterSheetNode();
    if (sheet) {
      sheet.dataset.pending = c.id;
      sheet.dataset.pendingPrice = String(rosterPendingPrice || price);
    }
    paintRosterSheetArt(c);
  }

  function openRosterSheet(c, source = 'characters') {
    if (rosterBusy || rosterPending || modalLock) return false;
    cancelRosterPress();
    purchaseSource = source;
    if (!c || c.price <= 0 || roster.owns(c.id)) return false;
    rosterPending = c.id;
    rosterPendingPrice = c.price;
    rosterSheetToken += 1;
    rosterBusy = false;
    const title = document.getElementById('roster-sheet-title');
    if (title) title.textContent = 'PURCHASE FLYER?';
    syncRosterSheet();
    const sheet = rosterSheetNode();
    if (sheet) {
      sheet.classList.remove('hidden');
      sheet.setAttribute('aria-hidden', 'false');
    }
    openModalLock(sheet, () => closeRosterSheet());
    const confirm = document.getElementById('roster-sheet-confirm');
    if (confirm && !confirm.disabled) {
      try { confirm.focus({ preventScroll: true }); } catch (e) { confirm.focus(); }
    } else {
      document.getElementById('roster-sheet-cancel')?.focus({ preventScroll: true });
    }
    return true;
  }

  function closeRosterSheet({ focus = true } = {}) {
    rosterSheetToken += 1;
    rosterPending = null;
    rosterPendingPrice = 0;
    rosterBusy = false;
    const sheet = rosterSheetNode();
    closeModalLock(sheet);
    if (sheet) {
      sheet.classList.add('hidden');
      sheet.setAttribute('aria-hidden', 'true');
      delete sheet.dataset.pending;
      delete sheet.dataset.pendingPrice;
    }
    const confirm = document.getElementById('roster-sheet-confirm');
    if (confirm) {
      confirm.disabled = false;
      confirm.textContent = 'CONFIRM PURCHASE';
      delete confirm.dataset.pending;
    }
    if (focus) {
      const buy = document.getElementById(purchaseSource === 'gallery' ? 'gallery-buy' : 'roster-buy');
      if (buy && state.current === purchaseSource) {
        try { buy.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
      }
    }
  }

  function confirmRosterPurchase() {
    if (rosterBusy || !rosterPending) return;
    const id = rosterPending;
    const sheet = rosterSheetNode();
    const confirm = document.getElementById('roster-sheet-confirm');
    if (!sheet || sheet.classList.contains('hidden') || state.current !== purchaseSource || document.hidden) {
      closeRosterSheet({ focus: false });
      return;
    }
    if (sheet.dataset.pending !== id || (confirm && confirm.dataset.pending !== id)) {
      closeRosterSheet({ focus: false });
      return;
    }
    // Read the catalog fresh at commit and recheck id, ownership and funds.
    const c = CHARACTERS.find((x) => x.id === id);
    if (!c) { closeRosterSheet({ focus: false }); return; }
    const say = (text) => (purchaseSource === 'gallery' ? galleryNote(text) : rosterNote(text));
    const repaint = () => {
      if (purchaseSource === 'gallery') paintGalleryBuy();
      else paintRoster({ metaOnly: true });
    };
    if (roster.owns(c.id)) {
      closeRosterSheet({ focus: false });
      refreshAfterEntitlementChange('characters', c.id, purchaseSource);
      say(`${c.name} IS ALREADY YOURS`);
      return;
    }
    if (c.price !== rosterPendingPrice) {
      rosterPendingPrice = c.price;
      syncRosterSheet();
      say('PRICE CHANGED — CONFIRM AGAIN');
      return;
    }
    const balance = wallet.balance();
    if (balance < c.price) {
      const missing = c.price - balance;
      rosterPendingPrice = c.price;
      syncRosterSheet();
      refreshAfterEntitlementChange('characters', c.id, purchaseSource);
      repaint();
      say(`NEED ${formatBucks(missing)} MORE OUCH BUCKS — NOTHING WAS CHARGED`);
      return;
    }
    rosterBusy = true;
    const token = ++rosterSheetToken;
    syncRosterSheet();
    let res = { ok: false, reason: 'failed' };
    try {
      // one atomic wallet purchase: ownership and balance save together
      res = roster.buy(c.id);
    } catch (e) {
      res = { ok: false, reason: 'failed' };
    }
    if (token !== rosterSheetToken) return;
    rosterBusy = false;
    if (res.ok) {
      const source = purchaseSource;
      if (source === 'gallery') {
        closeRosterSheet({ focus: false });
        showGalleryCharacter(galleryIndex, { silentCue: true });
        refreshAfterEntitlementChange('characters', c.id, 'gallery');
        recordPurchase('characters', c.id, c.name, res.spent ?? c.price, res.balance ?? wallet.balance(), 'gallery');
        galleryNote(`${c.name} UNLOCKED!`);
        return;
      }
      const at = CHARACTERS.findIndex((x) => x.id === c.id);
      if (at >= 0) rosterIndex = at;
      closeRosterSheet({ focus: false });
      previewMuteUntil = performance.now() + 900;
      refreshAfterEntitlementChange('characters', c.id, 'characters');
      paintRoster({ immediate: true });
      recordPurchase('characters', c.id, c.name, res.spent ?? c.price, res.balance ?? wallet.balance(), 'characters');
      rosterNote(`${c.name} UNLOCKED!`);
      return;
    }
    closeRosterSheet({ focus: false });
    refreshAfterEntitlementChange('characters', c.id, purchaseSource);
    repaint();
    say(res.reason === 'insufficient'
      ? 'NOT ENOUGH OUCH BUCKS — NOTHING WAS CHARGED'
      : res.reason === 'unsaved'
        ? 'COULD NOT SAVE — NOTHING WAS CHARGED'
        : 'PURCHASE FAILED — NOTHING WAS CHARGED');
  }

  function handleRosterBuy() {
    if (modalLock) return;
    const c = CHARACTERS[rosterIndex];
    if (!c) return;
    if (roster.owns(c.id)) {
      if (roster.selected().id !== c.id) {
        roster.select(c.id);
        paintRoster({ metaOnly: true });
      }
      show('levels');
      return;
    }
    if (wallet.balance() < c.price) {
      if (state.current !== 'bucks') storeReturn = 'characters';
      show('bucks');
      return;
    }
    openRosterSheet(c);
  }

  function rosterInfoNode() {
    return document.getElementById('roster-info-sheet');
  }

  function openRosterInfo() {
    if (rosterPending || modalLock) return false;
    cancelRosterPress();
    const sheet = rosterInfoNode();
    const c = CHARACTERS[rosterIndex];
    if (!sheet || !c) return false;
    sheet.classList.remove('hidden');
    sheet.setAttribute('aria-hidden', 'false');
    openModalLock(sheet, () => closeRosterInfo());
    document.getElementById('roster-info-close')?.focus({ preventScroll: true });
    return true;
  }

  function closeRosterInfo({ focus = true } = {}) {
    const sheet = rosterInfoNode();
    if (!sheet) return;
    closeModalLock(sheet);
    sheet.classList.add('hidden');
    sheet.setAttribute('aria-hidden', 'true');
    if (focus && state.current === 'characters') {
      document.getElementById('roster-info-btn')?.focus({ preventScroll: true });
    }
  }

  function rosterActorNdcBounds() {
    const model = rosterView && rosterView.model;
    const cam = rosterView && rosterView.cam;
    if (!model || !cam) return null;
    if (rosterView.viewer) rosterView.viewer.updateMatrixWorld(true);
    model.updateMatrixWorld(true);
    cam.updateMatrixWorld(true);
    const hero = model.userData && model.userData.skinned;
    const v = new THREE.Vector3();
    let minX = 9;
    let maxX = -9;
    let minY = 9;
    let maxY = -9;
    if (hero && hero.meshes && hero.meshes.length) {
      hero.root.updateMatrixWorld(true);
      for (const mesh of hero.meshes) {
        const pos = mesh.geometry && mesh.geometry.attributes && mesh.geometry.attributes.position;
        if (!pos) continue;
        const step = Math.max(1, Math.floor(pos.count / 1400));
        for (let i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i);
          mesh.applyBoneTransform(i, v);
          v.applyMatrix4(mesh.matrixWorld);
          v.project(cam);
          if (v.z > 1 || v.z < -1) continue;
          if (v.x < minX) minX = v.x;
          if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y;
          if (v.y > maxY) maxY = v.y;
        }
      }
      if (minX <= maxX) return { minX, maxX, minY, maxY };
    }
    // fallback actor: project the box corners so the centre still hits
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) return null;
    model.updateMatrixWorld(true);
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          v.set(x, y, z).project(cam);
          if (v.x < minX) minX = v.x;
          if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y;
          if (v.y > maxY) maxY = v.y;
        }
      }
    }
    return { minX, maxX, minY, maxY };
  }

  function isRosterActorPoint(clientX, clientY) {
    const canvas = rosterCanvas();
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
    const bounds = rosterActorNdcBounds();
    if (!bounds) return false;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const pad = 0.07;
    return nx >= bounds.minX - pad && nx <= bounds.maxX + pad && ny >= bounds.minY - pad && ny <= bounds.maxY + pad;
  }

  function bindRosterInput() {
    const screen = root.querySelector('.screen.characters');
    if (!screen) return;
    document.getElementById('roster-load-pill')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (flyerPreview.rosterLoad.status === 'error') retryRosterHero();
    });
    document.getElementById('roster-replay')?.addEventListener('click', () => playRosterTap('roster-replay'));
    document.getElementById('roster-fallback-retry')?.addEventListener('click', () => retryPreview('roster'));
    document.getElementById('roster-face-front')?.addEventListener('click', () => {
      if (state.current !== 'characters' || !rosterView) return;
      cancelRosterPress();
      if (Math.abs(rosterSpin) < 1e-9) return;
      setRosterSpin(0);
      drawRoster(performance.now());
    });

    // One pointer, three separate jobs: a tap on the visible actor performs,
    // a horizontal drag rotates the same flyer through 360 degrees with no
    // inertia, and tapping the empty background does nothing. Only the arrows,
    // keyboard arrows and the rail change the flyer. Controls inside the stage
    // are excluded so their presses never turn the model.
    const stageEl = rosterStage();
    const isExcludedStageTarget = (target) => !!(
      target && typeof target.closest === 'function' && target.closest(ROSTER_STAGE_EXCLUDE)
    );
    const cancelActForMove = () => {
      const perf = rosterView && rosterView.model && rosterView.model.userData.performance;
      if (perf && perf.isPlaying()) perf.cancel('roster-drag');
    };

    stageEl?.addEventListener('pointerdown', (e) => {
      if (state.current !== 'characters' || !rosterView) return;
      if (rosterPress) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (modalLock || rosterPending) return;
      if (isExcludedStageTarget(e.target)) return;
      rosterPress = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        intent: 'press',
        rotated: false,
        captureEl: stageEl,
      };
      try { stageEl.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
    });

    stageEl?.addEventListener('pointermove', (e) => {
      if (!rosterPress || e.pointerId !== rosterPress.id) return;
      const p = rosterPress;
      const totalX = e.clientX - p.x;
      const totalY = e.clientY - p.y;
      if (p.intent === 'press') {
        if (Math.hypot(totalX, totalY) <= ROSTER_DRAG_PX) return;
        cancelActForMove();
        if (Math.abs(totalX) >= Math.abs(totalY)) {
          p.intent = 'rotate';
          p.lastX = e.clientX;
          p.lastY = e.clientY;
          // Cross the jitter threshold smoothly instead of jumping the full pull.
          const over = totalX - Math.sign(totalX) * ROSTER_DRAG_PX;
          if (over) {
            setRosterSpin(rosterSpin + over * ROSTER_RAD_PER_PX);
            p.rotated = true;
            drawRoster(performance.now());
          }
        } else {
          p.intent = 'ignore';
        }
        return;
      }
      if (p.intent !== 'rotate') return;
      const dx = e.clientX - p.lastX;
      p.lastX = e.clientX;
      p.lastY = e.clientY;
      if (!dx) return;
      setRosterSpin(rosterSpin + dx * ROSTER_RAD_PER_PX);
      p.rotated = true;
      drawRoster(performance.now());
    });

    const endRosterPress = (e, cancelled) => {
      if (!rosterPress || (e && e.pointerId !== rosterPress.id)) return;
      const p = rosterPress;
      rosterPress = null;
      if (p.captureEl) {
        try { p.captureEl.releasePointerCapture(p.id); } catch (err) { /* capture already gone */ }
      }
      if (cancelled) {
        paintRosterFaceFront();
        return;
      }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      const dist = Math.hypot(dx, dy);
      if (p.intent === 'rotate') {
        // Apply any last movement carried only by pointerup, then stop exactly here.
        const rem = e.clientX - p.lastX;
        if (rem) {
          setRosterSpin(rosterSpin + rem * ROSTER_RAD_PER_PX);
          p.rotated = true;
        }
        paintRosterFaceFront();
        if (p.rotated) drawRoster(performance.now());
        return;
      }
      if (p.intent === 'ignore') return;
      // A fast pointerup can arrive with no pointermove: movement past the
      // tolerance still wins as a drag, never a tap and never a flyer change.
      if (dist > ROSTER_DRAG_PX) {
        cancelActForMove();
        if (Math.abs(dx) >= Math.abs(dy)) {
          const over = dx - Math.sign(dx) * ROSTER_DRAG_PX;
          if (over) {
            setRosterSpin(rosterSpin + over * ROSTER_RAD_PER_PX);
            drawRoster(performance.now());
          }
        }
        return;
      }
      if (isRosterActorPoint(e.clientX, e.clientY)) playRosterTap('roster-tap');
    };
    stageEl?.addEventListener('pointerup', (e) => endRosterPress(e, false));
    stageEl?.addEventListener('pointercancel', (e) => endRosterPress(e, true));
    stageEl?.addEventListener('lostpointercapture', (e) => {
      if (rosterPress && rosterPress.id === e.pointerId) cancelRosterPress();
    });

    // The stage is sized by the sheet under it, so a rotation — or the inner
    // display opening — has to re-frame it. Any active press ends on resize,
    // backgrounding or navigation instead of continuing in secret.
    const refitRoster = () => {
      cancelRosterPress();
      if (state.current !== 'characters' || !rosterView) return;
      clearTimeout(rosterResize);
      rosterResize = setTimeout(() => {
        if (state.current !== 'characters' || !rosterView || !rosterView.model) return;
        fitRosterName();
        // reframe only: a rotation must not rebuild the actor or restart a performance
        frameRosterModel(rosterView.model);
        rosterView.last = 0;
        drawRoster(performance.now());
      }, 200);
    };
    gfxListen('picker-preview', window, 'resize', refitRoster);
    gfxListen('picker-preview', window, 'orientationchange', () => {
      cancelRosterPress();
      setTimeout(refitRoster, 60);
      setTimeout(refitRoster, 260);
    });
    if (window.visualViewport) gfxListen('picker-preview', window.visualViewport, 'resize', refitRoster);
    gfxListen('picker-preview', window, 'blur', () => cancelRosterPress());
    gfxListen('picker-preview', window, 'pagehide', () => cancelRosterPress());

    const sheet = document.getElementById('roster-sheet');
    if (sheet) {
      // the dimmed backdrop cancels, like the App Store sheet
      sheet.addEventListener('click', (e) => { if (e.target === sheet) closeRosterSheet(); });
    }
    const infoSheet = document.getElementById('roster-info-sheet');
    if (infoSheet) {
      infoSheet.addEventListener('click', (e) => { if (e.target === infoSheet) closeRosterInfo(); });
    }
    const launchSheet = document.getElementById('launch-sheet');
    if (launchSheet) {
      // same rule for the second spin: the backdrop cancels and nothing is charged
      launchSheet.addEventListener('click', (e) => {
        if (e.target === launchSheet && Date.now() - launchSheetAt > 350) closeLaunchSheet();
      });
    }
    const rail = document.getElementById('roster-rail');
    if (rail) {
      rail.addEventListener('click', (e) => {
        const seg = e.target.closest('.cs-seg');
        if (!seg) return;
        const at = Number(seg.dataset.at);
        if (!Number.isFinite(at) || at === rosterIndex) return;
        swapRoster(at, at > rosterIndex ? 1 : -1);
      });
    }
    // leaving the app mid-confirmation must never charge on return
    gfxListen('picker-lifecycle', document, 'visibilitychange', () => {
      if (document.hidden && rosterPending) closeRosterSheet();
    });
    document.addEventListener('keydown', (e) => {
      if (state.current !== 'characters' || rosterPending || modalLock) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); stepRoster(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepRoster(-1); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (rosterPending) closeRosterSheet();
      const launchSheet = launchSheetNode();
      if (launchSheet && !launchSheet.classList.contains('hidden')) closeLaunchSheet();
    });
  }

  /* ------------------------------------------------ OUCH! DAILY LAUNCH */

  /**
   * The twelve sectors, painted once on the preview wheel. The colours come from
   * the same table the prize outcome uses.
   */
  function paintLaunchWheel() {
    const face = document.getElementById('launch-wheel-face');
    if (!face || face.dataset.painted === '1') return;
    const step = 360 / SECTORS.length;
    const stops = SECTORS.map((s, i) => `${s.color} ${(i * step).toFixed(2)}deg ${((i + 1) * step).toFixed(2)}deg`);
    face.style.background = `conic-gradient(from -90deg, ${stops.join(', ')})`;
    face.dataset.painted = '1';
  }

  /* ------------------------------------------- the second spin (paid) shop */

  let launchBusy = false;
  // the offer the open sheet was built for: the price is fixed while it is up,
  // so a state change behind it can never charge a different number
  let launchOfferNow = null;
  // when the sheet went up: a tap on the dim paper in the first moments is the
  // sheet still settling, not a player asking to cancel
  let launchSheetAt = 0;

  function launchSheetNode() {
    return document.getElementById('launch-sheet');
  }

  /** Keep the open confirmation honest: what it costs, what is left, what is short. */
  function syncLaunchSheet() {
    const offer = launchOfferNow || dailyLaunch.offer();
    const price = offer ? offer.price : SECOND_SPIN_PRICE;
    const final = !!(offer && offer.final);
    const balance = wallet.balance();
    const short = price - balance;
    const bal = document.getElementById('launch-sheet-balance');
    const after = document.getElementById('launch-sheet-after');
    const shortEl = document.getElementById('launch-sheet-short');
    const shortCopy = document.getElementById('launch-sheet-short-copy');
    const confirm = document.getElementById('launch-sheet-confirm');
    const storeBtn = document.getElementById('launch-sheet-store');
    const priceEl = document.getElementById('launch-sheet-price');
    const kicker = document.getElementById('launch-sheet-kicker');
    const title = document.getElementById('launch-sheet-title');
    const lead = document.getElementById('launch-sheet-lead');
    const fine = document.getElementById('launch-sheet-fine');
    const reward = document.getElementById('launch-sheet-reward');
    const rewardSub = document.getElementById('launch-sheet-reward-sub');
    if (priceEl) priceEl.textContent = formatBucks(price);
    if (kicker) kicker.textContent = final ? 'FINAL LAUNCH' : 'SECOND LAUNCH';
    if (title) title.textContent = final ? 'ONE MORE CHANCE!' : 'WANT ANOTHER LAUNCH?';
    if (reward) reward.textContent = final ? 'ONE FINAL LAUNCH' : 'ONE EXTRA LAUNCH';
    if (rewardSub) rewardSub.textContent = final ? 'Third and last attempt today' : 'Second of 3 attempts today';
    if (lead) {
      lead.textContent = final
        ? 'This is your last launch today. There are no more attempts after this one.'
        : 'You get one extra launch now. Your free launch keeps its own 24-hour clock.';
    }
    if (fine) {
      fine.textContent = final
        ? 'Nothing is charged until you confirm. Three attempts a day, and no fourth.'
        : 'Nothing is charged until you confirm. One extra launch, then one final one.';
    }
    if (bal) bal.textContent = formatBucks(balance);
    if (after) {
      after.textContent = short > 0
        ? `SHORT BY ${formatBucks(short)} OUCH BUCKS`
        : `AFTER PURCHASE: ${formatBucks(balance - price)} OUCH BUCKS`;
      after.classList.toggle('short', short > 0);
    }
    if (shortCopy) shortCopy.textContent = `You need ${formatBucks(Math.max(0, short))} more Ouch Bucks to purchase another attempt.`;
    if (shortEl) shortEl.classList.toggle('hidden', short <= 0);
    if (confirm) {
      confirm.classList.toggle('hidden', short > 0);
      confirm.disabled = launchBusy || short > 0;
      confirm.textContent = launchBusy ? 'PURCHASING…' : final ? 'BUY FINAL LAUNCH' : 'BUY SECOND LAUNCH';
    }
    if (storeBtn) storeBtn.classList.toggle('hidden', short <= 0);
  }

  /**
   * The confirmation is the only place that charges: opening it costs nothing,
   * CANCEL costs nothing, and the money leaves the wallet once, after the
   * entitlement to the attempt has been written.
   */
  function openLaunchSheet() {
    if (launchBusy) return false;
    const offer = dailyLaunch.offer();
    if (!offer) return false;
    launchOfferNow = offer;
    syncLaunchSheet();
    const sheet = launchSheetNode();
    if (sheet) sheet.classList.remove('hidden');
    launchSheetAt = Date.now();
    const confirm = document.getElementById('launch-sheet-confirm');
    const target = confirm && !confirm.classList.contains('hidden') ? confirm : document.getElementById('launch-sheet-store');
    if (target) {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }
    return true;
  }

  function closeLaunchSheet({ focus = true } = {}) {
    launchBusy = false;
    launchOfferNow = null;
    const sheet = launchSheetNode();
    if (sheet) sheet.classList.add('hidden');
    if (!focus || state.current !== 'daily-launch') return;
    const extraWrap = document.getElementById('launch-extra');
    const extra = document.getElementById('launch-extra-btn');
    const target = extraWrap && !extraWrap.classList.contains('hidden')
      ? extra
      : document.getElementById('launch-go');
    if (target && !target.disabled) {
      try { target.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
    }
  }

  function confirmLaunchPurchase() {
    if (launchBusy) return;
    const offer = launchOfferNow || dailyLaunch.offer();
    if (!offer) {
      closeLaunchSheet();
      renderDailyLaunch();
      return;
    }
    const price = offer.price;
    if (wallet.balance() < price) {
      // a second look at the price is cheap; charging without it is not
      syncLaunchSheet();
      return;
    }
    launchBusy = true;
    syncLaunchSheet();
    // entitlement first, money second: if the write or the charge fails, the
    // half that succeeded is put back, so nobody is charged for nothing
    const bought = dailyLaunch.buyPaid();
    if (!bought.ok) {
      closeLaunchSheet();
      renderDailyLaunch();
      return;
    }
    const charge = wallet.spend(price, offer.final ? 'third-spin' : 'second-spin');
    if (!charge.ok) {
      dailyLaunch.releasePaid();
      closeLaunchSheet();
      renderDailyLaunch();
      return;
    }
    renderDailyLaunch();
    closeLaunchSheet();
    if (onPurchaseCue) onPurchaseCue('store');
    const note = document.getElementById('launch-note');
    if (note) note.textContent = offer.final ? 'FINAL LAUNCH UNLOCKED — PLAY WHEN READY' : 'SECOND LAUNCH UNLOCKED — PLAY WHEN READY';
  }

  /**
   * Coming back from an attempt, the screen carries `?offer=1`: the next
   * attempt is offered in the popup, once, without the player having to hunt
   * for the card. The flag is cleared from the address so a reload cannot
   * reopen a popup for an attempt that is already gone.
   */
  let launchOfferShown = false;

  function maybeOfferLaunch() {
    if (launchOfferShown) return;
    let params;
    try { params = new URLSearchParams(window.location.search); } catch (e) { return; }
    if (params.get('offer') !== '1') return;
    launchOfferShown = true;
    params.delete('offer');
    const q = params.toString();
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`);
    } catch (e) { /* the flag is harmless if it stays */ }
    // Returning from a launch, the next paid shot opens once as its own offer:
    // looking and cancelling are free, and the offer card can reopen it later.
    if (state.current === 'daily-launch') openLaunchSheet();
  }

  /**
   * One place draws the daily's state: the title card's line, the screen's banner
   * and its button. Everything reads the same clock, so the menu and the screen
   * can never show different countdowns.
   */
  function renderDailyLaunch() {
    paintLaunchWheel();
    const st = dailyLaunch.state();
    const paid = dailyLaunch.paid();
    const offer = dailyLaunch.offer();
    const line = statusText(st);
    const armed = st.ready || paid.ready;
    const finalPaid = paid.bought >= 2;
    // The padlock: the free launch is spent and no bought shot is waiting in
    // hand, so the card is shut until the 24 hours are up. A shot that was paid
    // for and not yet taken keeps the card open, so no purchase is ever lost.
    const locked = !st.ready && !paid.ready;
    const launchState = st.ready ? 'ready' : paid.ready ? 'held' : paid.allUsed ? 'all-used' : 'offer';

    const card = document.getElementById('title-launch');
    if (card) {
      card.dataset.state = launchState;
      card.dataset.ready = armed ? '1' : '0';
      card.dataset.locked = locked ? '1' : '0';
      card.setAttribute('aria-disabled', locked ? 'true' : 'false');
      if (locked) {
        const next = `Next free launch in ${formatClock(st.remaining)}.`;
        card.setAttribute('aria-label', paid.allUsed
          ? `Daily Launch locked. All three attempts used today. ${next}`
          : `Daily Launch locked. Free launch used. ${next}`);
      } else if (st.ready) {
        card.setAttribute('aria-label', 'Ouch Daily Launch — one free spin at the prize wheel every 24 hours');
      } else {
        card.setAttribute('aria-label', `Daily Launch — Play ${finalPaid ? 'final' : 'second'} launch. Paid and ready.`);
      }
    }
    // FREE SPIN is only true while the free launch is waiting; after it is used
    // the card speaks for itself and the old heading would contradict it.
    const launchHead = document.getElementById('title-launch-head');
    if (launchHead) launchHead.classList.toggle('hidden', !st.ready);

    // one quiet status line, and the only countdown on the card
    const status = document.getElementById('title-launch-status');
    if (status) {
      status.textContent = st.ready
        ? 'READY TO SPIN'
        : paid.ready
          ? (finalPaid ? 'Play final launch' : 'Play second launch')
          : `NEXT FREE LAUNCH · ${formatClock(st.remaining)}`;
    }

    const head = document.getElementById('launch-head-state');
    if (head) {
      head.textContent = locked ? 'LOCKED' : st.ready ? 'READY' : finalPaid ? 'FINAL' : 'SECOND';
      head.dataset.state = locked ? 'locked' : st.ready ? 'ready' : 'held';
    }
    const banner = document.getElementById('launch-screen-status');
    if (banner) {
      banner.textContent = st.ready
        ? line
        : paid.ready
          ? `${finalPaid ? 'FINAL' : 'SECOND'} LAUNCH READY — PLAY IT NOW`
          : line;
      banner.dataset.ready = armed ? '1' : '0';
    }

    const flyer = document.getElementById('launch-flyer');
    if (flyer) flyer.textContent = roster.selected().name;

    const go = document.getElementById('launch-go');
    if (go) {
      go.disabled = !armed || !VENUE_READY;
      go.dataset.ready = armed ? '1' : '0';
      go.dataset.mode = st.ready ? 'free' : paid.ready ? 'paid' : 'locked';
      // the button is a verb, not a clock: the countdown lives on the line under
      // it, where a long time can be read without shrinking the label
      go.textContent = !armed
        ? 'LOCKED'
        : st.ready
          ? 'LAUNCH'
          : finalPaid ? 'PLAY FINAL LAUNCH' : 'PLAY SECOND LAUNCH';
    }

    // The three attempts of the day, as three tiles: what is left, what the next
    // one costs, and which one the LAUNCH button will take. This is the whole
    // answer to "how many goes do I have", so the rest of the screen can stay
    // quiet.
    const tries = document.getElementById('launch-tries');
    if (tries) {
      const count = document.getElementById('launch-tries-count');
      if (count) count.textContent = `${st.attemptsUsed} OF 3 USED`;
      const secondState = paid.taken >= 1
        ? 'used'
        : paid.ready && paid.bought <= 1
          ? 'held'
          : offer && offer.stage === 2 ? 'open' : 'locked';
      const thirdState = paid.taken >= 2
        ? 'used'
        : paid.ready && paid.bought >= 2
          ? 'held'
          : offer && offer.stage === 3 ? 'open' : 'locked';
      const word = (state) => (state === 'used' ? 'TAKEN' : state === 'held' ? 'TAKE IT' : state === 'open' ? 'OPEN' : 'LOCKED');
      const tiles = [
        { price: 'FREE', note: false, state: st.ready ? 'open' : 'used', text: st.ready ? 'READY' : 'TAKEN' },
        { price: SECOND_SPIN_PRICE, note: true, state: secondState, text: word(secondState) },
        { price: THIRD_SPIN_PRICE, note: true, state: thirdState, text: word(thirdState) },
      ];
      tries.innerHTML = tiles.map((t) => `<div class="launch-try" data-state="${t.state}"><b>${t.note ? '<i class="note" aria-hidden="true"></i>' : ''}${typeof t.price === 'number' ? formatBucks(t.price) : t.price}</b><span>${t.text}</span></div>`).join('');
      decorateNotes(tries);
    }
    const extraWrap = document.getElementById('launch-extra');
    const extra = document.getElementById('launch-extra-btn');
    const mode = st.ready ? 'locked' : paid.allUsed ? 'used' : paid.ready ? 'ready' : offer ? 'buy' : 'unavailable';
    // The offer card is only the thing on sale. A free shot, an already paid
    // shot and a spent day have no price to show.
    if (extraWrap) extraWrap.classList.toggle('hidden', mode !== 'buy');
    if (extra) {
      const final = !!(offer && offer.final);
      const price = offer ? offer.price : paid.nextPrice || SECOND_SPIN_PRICE;
      // the attempt in hand is the one after the ones already bought
      const readyStage = paid.bought + 1;
      extra.dataset.mode = mode;
      extra.disabled = mode !== 'buy';
      const label = document.getElementById('launch-extra-label');
      const priceEl = document.getElementById('launch-extra-price');
      const copy = document.getElementById('launch-extra-copy');
      const bal = document.getElementById('launch-extra-bal');
      const badge = document.getElementById('launch-extra-badge');
      const stateLine = document.getElementById('launch-extra-state');
      if (label) {
        label.textContent = mode === 'ready'
          ? readyStage >= 3 ? 'FINAL LAUNCH READY' : 'SECOND LAUNCH READY'
          : mode === 'used'
            ? 'ALL ATTEMPTS USED'
            : final
              ? 'ONE MORE CHANCE!'
              : 'TRY ANOTHER SPIN!';
      }
      if (badge) {
        badge.textContent = mode === 'used'
          ? 'BACK TOMORROW'
          : mode === 'ready'
            ? 'PAID AND WAITING'
            : final
              ? 'FINAL ATTEMPT'
              : 'ONE EXTRA SHOT';
      }
      if (priceEl) {
        priceEl.classList.toggle('hidden', mode !== 'buy');
        const num = priceEl.querySelector('b');
        if (num) num.textContent = formatBucks(price);
      }
      if (copy) {
        copy.textContent = mode === 'locked'
          ? 'Take your free launch first — the offer opens after it.'
          : mode === 'used'
            ? 'You have taken all three attempts today. Back tomorrow.'
            : mode === 'ready'
              ? 'Paid and ready. Tap LAUNCH to take it.'
              : final
                ? `Your last launch today for ${formatBucks(price)} Ouch Bucks.`
                : `One more launch today for ${formatBucks(price)} Ouch Bucks.`;
      }
      // the balance sits on the offer itself, so the price can be judged at a glance
      if (bal) bal.textContent = `YOUR BALANCE: ${formatBucks(wallet.balance())} OUCH BUCKS`;
      if (stateLine) {
        stateLine.textContent = mode === 'locked'
          ? 'USE YOUR FREE LAUNCH FIRST'
          : mode === 'buy'
            ? `${final ? 'FINAL GO' : 'ONE MORE GO'} · ${formatBucks(price)} OUCH BUCKS`
            : mode === 'ready'
              ? 'TAP LAUNCH TO TAKE IT'
              : 'BACK TOMORROW FOR ANOTHER';
      }
    }
    const note = document.getElementById('launch-note');
    if (note) {
      note.textContent = !VENUE_READY
        ? 'THE WHEEL ARRIVES WITH THE NEXT UPDATE'
        : st.ready
          ? 'ONE FREE SHOT — WHERE YOU LAND IS WHAT YOU WIN'
          : paid.ready
            ? `${finalPaid ? 'FINAL' : 'SECOND'} LAUNCH — PAID AND READY`
            : paid.allUsed
              ? 'ALL THREE ATTEMPTS USED TODAY'
              : 'ONE FREE LAUNCH EVERY 24 HOURS';
    }
  }

  /** The countdown only runs while a surface that shows it is up. */
  function startLaunchClock() {
    stopLaunchClock();
    renderDailyLaunch();
    launchClock = window.setInterval(() => {
      if (state.current === 'title' || state.current === 'daily-launch') renderDailyLaunch();
      else stopLaunchClock();
    }, 1000);
  }

  function stopLaunchClock() {
    if (launchClock) window.clearInterval(launchClock);
    launchClock = 0;
  }

  /* -------------------------------------------------------------- wiring */

  // challenges: one card per definition, rebuilt whenever the page opens so it
  // always shows the progress a just-finished launch left behind
  // the crown on a legendary card: the tier at the top of the shelf, marked
  // before the name is read
  const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 7.4l4.7 3.4L12 3.8l4.5 7 4.7-3.4-2 11.4H4.8l-2-11.4z" fill="currentColor"/></svg>';

  // On the legendary shelf the same four difficulties read as four tiers of one
  // ladder, not as four words borrowed from the daily list.
  const LEGEND_TIER = { common: 'TIER I', rare: 'TIER II', epic: 'TIER III', legendary: 'LEGEND' };

  /** One compact reward state shared by daily and legendary rows. */
  function missionReward(c) {
    const amount = formatBucks(c.reward);
    if (c.done) {
      return c.awarded
        ? `<span class="mission-reward awarded" data-state="awarded">+${amount} AWARDED</span>`
        : `<span class="mission-reward" data-state="complete">+${amount} COMPLETE</span>`;
    }
    return `<span class="mission-reward" data-state="open">${noteMark(c.reward, 'small')}+${amount}</span>`;
  }

  /** The calm poster and small play affordance on a legendary card. */
  function legendDemoButton(c, demo) {
    const frames = demo.kind === 'frames';
    return `<button class="legend-demo" type="button" data-demo="${c.id}" data-demo-kind="${demo.kind}" aria-label="${frames ? 'Play example for' : 'Show example for'} ${c.name}" aria-haspopup="dialog">
      <span class="legend-poster" data-media="${demo.kind}">
        <span class="legend-poster-wait" aria-hidden="true"></span>
        <img class="legend-poster-img" alt="" decoding="async" data-src="${demo.poster}" hidden>
      </span>
      <span class="legend-demo-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 4.7c0-.8.9-1.3 1.6-.8l9 6.4c.6.4.6 1.3 0 1.7l-9 6.4c-.7.5-1.6 0-1.6-.8V4.7z" fill="currentColor"/></svg></span>
      <span class="legend-demo-tag">${frames ? 'PLAY' : 'STILL'}</span>
    </button>`;
  }

  /**
   * One challenge card. Daily rows stay a plain list with action, target,
   * progress and one reward state. Legendary rows add the calm poster button
   * whose example is opened by the read-only demo player.
   */
  function missionCard(c, shelf = '', level = 'downtown') {
    const label = shelf === 'legend' ? (LEGEND_TIER[c.difficulty] || c.label) : c.label;
    const badge = `<i class="mission-diff" data-diff="${c.difficulty}">${label}</i>`;
    const crown = c.difficulty === 'legendary' ? `<i class="mission-rank" aria-hidden="true">${CROWN}</i>` : '';
    const pay = missionReward(c);
    const inner = `
      <div class="mission-head"><span class="mission-name">${crown}<b>${c.name}</b></span>${badge}</div>
      <p class="mission-text">${c.text}</p>
      <div class="mission-bar"><i style="width:${Math.round(c.fraction * 100)}%"></i></div>
      <div class="mission-foot"><span class="mission-progress">${c.valueText}</span>${pay}</div>`;
    if (shelf !== 'legend') {
      return `<article class="mission${c.done ? ' done' : ''} diff-${c.difficulty}" data-mission="${c.id}">${inner}</article>`;
    }
    const demo = demoFor(c.id);
    return `<article class="mission legend${c.done ? ' done' : ''} diff-${c.difficulty}" data-mission="${c.id}" data-demo-kind="${demo.kind}">
      ${legendDemoButton(c, demo)}
      <div class="mission-body">${inner}</div>
    </article>`;
  }

  /** The sweep, paid on top when all three of the day's challenges are done. */
  function renderSweep(data) {
    const box = document.getElementById('daily-bonus');
    if (!box) return;
    const { bonus } = data;
    box.className = `bonus-strip${bonus.done ? ' claimed' : ''}`;
    box.innerHTML = `
      <div class="bonus-text">
        <span class="bonus-kicker">DAILY SWEEP</span>
        <b>${bonus.label}</b>
      </div>
      <div class="bonus-side">
        <div class="bonus-pay">${noteMark(bonus.amount, 'small')}<b>+${formatBucks(bonus.amount)}</b></div>
        <div class="bonus-state">${bonus.done ? 'AWARDED' : `${data.done} / ${data.total} DONE`}</div>
      </div>`;
  }

  function renderDaily() {
    const data = missions.daily();
    const date = document.getElementById('daily-date');
    const list = document.getElementById('daily-list');
    if (date) date.textContent = data.label;
    renderSweep(data);
    if (list) list.innerHTML = data.challenges.map((c) => missionCard(c)).join('');
  }


  /*
   * Posters are lazy: the markup carries data-src and no poster is requested
   * until its card is actually intersecting the viewport. Off-screen cards keep
   * their lightweight placeholder, so a long shelf opens without fetching 83
   * images at once. Once loaded, the card stays loaded while the menu lives.
   */
  let legendPosterWatch = null;
  function stopLegendPosterWatch() {
    if (legendPosterWatch) {
      legendPosterWatch.disconnect();
      legendPosterWatch = null;
    }
  }
  function loadLegendPoster(el) {
    if (!el || el.dataset.loaded === '1') return;
    const img = el.querySelector('.legend-poster-img');
    const src = img && img.dataset.src;
    if (!src) return;
    el.dataset.loaded = '1';
    img.addEventListener('load', () => el.classList.add('is-loaded'), { once: true });
    img.addEventListener('error', () => { el.classList.add('is-missing'); img.hidden = true; }, { once: true });
    img.hidden = false;
    img.src = src;
  }
  function watchLegendPosters() {
    stopLegendPosterWatch();
    const posters = [...document.querySelectorAll('#legends-list .legend-poster')];
    if (!posters.length) return;
    if (typeof IntersectionObserver !== 'function') {
      for (const p of posters) {
        const r = p.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) loadLegendPoster(p);
      }
      return;
    }
    legendPosterWatch = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        loadLegendPoster(entry.target);
        if (legendPosterWatch) legendPosterWatch.unobserve(entry.target);
      }
    }, { root: null, rootMargin: '0px', threshold: 0.01 });
    for (const p of posters) legendPosterWatch.observe(p);
  }

  /* ------------------------------------------------- legendary examples
     One read-only player at a time. A frame sequence runs for 2.4 s and shows
     setup → contact → success. Reduced motion and reduced data show one still
     with the same instruction instead of animating. Leaving the screen or
     closing the card clears the timer and removes every source, releasing the
     media decoder. No function here calls missions or wallet. */
  let activeLegendDemo = null;
  let legendDemoReturnFocus = null;

  function legendReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function legendReducedData() {
    const conn = typeof navigator !== 'undefined' ? navigator.connection : null;
    if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return true;
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-data: reduce)').matches); } catch (e) { return false; }
  }
  function clearLegendTimer() {
    if (activeLegendDemo && activeLegendDemo.timer) {
      window.clearTimeout(activeLegendDemo.timer);
      activeLegendDemo.timer = 0;
    }
  }
  function releaseLegendMedia() {
    const stage = document.getElementById('legend-demo-stage');
    if (!stage) return;
    for (const video of stage.querySelectorAll('video')) {
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) { /* decoder already gone */ }
    }
    for (const img of stage.querySelectorAll('img')) img.removeAttribute('src');
    stage.innerHTML = '';
    delete stage.dataset.stage;
  }
  function stopLegendPlayback(reason = '') {
    clearLegendTimer();
    if (!activeLegendDemo) return;
    activeLegendDemo.playing = false;
    const video = document.querySelector('#legend-demo-stage video');
    if (video) { try { video.pause(); } catch (e) { /* no video */ } }
    if (reason === 'hidden') {
      const cap = document.getElementById('legend-demo-caption');
      if (cap) cap.textContent = 'STOPPED WHEN HIDDEN · TAP PLAY AGAIN';
      const btn = document.getElementById('legend-demo-replay');
      if (btn) { btn.hidden = false; btn.disabled = false; }
    }
  }
  function showLegendFrame(index) {
    const d = activeLegendDemo;
    if (!d || !d.frames) return;
    const i = Math.max(0, Math.min(d.frames.length - 1, index));
    d.frame = i;
    d.frames.forEach((img, n) => { img.hidden = n !== i; });
    const f = d.demo.frames[i];
    const cap = document.getElementById('legend-demo-caption');
    if (cap) cap.textContent = f.label;
    const stage = document.getElementById('legend-demo-stage');
    if (stage) stage.dataset.stage = f.stage;
    const bar = document.querySelector('#legend-demo-progress i');
    if (bar) bar.style.width = `${Math.round(((i + 1) / d.demo.frames.length) * 100)}%`;
  }
  function playLegendDemo(demo) {
    clearLegendTimer();
    releaseLegendMedia();
    const stage = document.getElementById('legend-demo-stage');
    if (!stage) return;
    const frames = demo.frames;
    const imgs = frames.map((f, i) => {
      const im = document.createElement('img');
      im.className = 'legend-demo-frame';
      im.alt = '';
      im.decoding = 'async';
      im.src = f.src;
      if (i > 0) im.hidden = true;
      stage.appendChild(im);
      return im;
    });
    activeLegendDemo = { id: demo.id, demo, mode: 'frames', playing: true, timer: 0, frame: 0, frames: imgs };
    const frameMs = Math.max(200, Math.round((demo.durationMs || LEGEND_DEMO_DURATION) / frames.length) || LEGEND_DEMO_FRAME_MS);
    const advance = () => {
      const d = activeLegendDemo;
      if (!d || !d.playing) return;
      const next = d.frame + 1;
      if (next >= frames.length) {
        d.timer = 0;
        d.playing = false;
        return;
      }
      showLegendFrame(next);
      d.timer = window.setTimeout(advance, frameMs);
    };
    showLegendFrame(0);
    const btn = document.getElementById('legend-demo-replay');
    if (btn) { btn.hidden = false; btn.disabled = false; }
    activeLegendDemo.timer = window.setTimeout(advance, frameMs);
  }
  function showLegendStill(demo, reason = '') {
    clearLegendTimer();
    releaseLegendMedia();
    const stage = document.getElementById('legend-demo-stage');
    if (!stage) return;
    const src = demo.kind === 'frames' ? demo.frames[demo.frames.length - 1].src : demo.poster;
    const img = document.createElement('img');
    img.className = 'legend-demo-frame is-still';
    img.alt = '';
    img.decoding = 'async';
    img.src = src;
    stage.appendChild(img);
    stage.dataset.stage = 'still';
    activeLegendDemo = { id: demo.id, demo, mode: 'still', playing: false, timer: 0, frame: 0, frames: [img] };
    const bar = document.querySelector('#legend-demo-progress i');
    if (bar) bar.style.width = '100%';
    const cap = document.getElementById('legend-demo-caption');
    if (cap) {
      cap.textContent = reason === 'motion'
        ? `REDUCED MOTION · STILL SHOWN · ${demo.frames.map((f) => f.label).join(' → ')}`
        : reason === 'data'
          ? `DATA SAVER · STILL SHOWN · ${demo.frames.map((f) => f.label).join(' → ')}`
          : 'STILL GUIDE · NO CAPTURED CLIP FOR THIS OBJECTIVE';
    }
    const btn = document.getElementById('legend-demo-replay');
    if (btn) btn.hidden = true;
  }
  function openLegendDemo(id, trigger = null) {
    const demo = demoFor(id);
    const modal = document.getElementById('legend-demo-modal');
    if (!demo || !modal) return false;
    if (activeLegendDemo) closeLegendDemo({ restoreFocus: false });
    legendDemoReturnFocus = trigger || (document.activeElement && document.activeElement.focus ? document.activeElement : null);
    const title = document.getElementById('legend-demo-title');
    if (title) title.textContent = demo.name;
    const kicker = document.getElementById('legend-demo-kicker');
    if (kicker) kicker.textContent = `${demo.levelName} · ${demo.kind === 'frames' ? 'CAPTURED EXAMPLE' : 'STILL GUIDE'}`;
    const objective = document.getElementById('legend-demo-objective');
    if (objective) objective.textContent = `${demo.objective} · +${formatBucks(demo.reward)} OUCH BUCKS`;
    const instruction = document.getElementById('legend-demo-instruction');
    if (instruction) instruction.textContent = demo.instruction;
    const counter = document.getElementById('legend-demo-counter');
    if (counter) {
      if (demo.accumulated) {
        counter.hidden = false;
        counter.innerHTML = `<span>ONE VALID CONTRIBUTION <b>${demo.contribution}</b></span><span>RUNNING COUNTER <b>${demo.counter}</b></span>${demo.counterNote ? `<em>${demo.counterNote}</em>` : ''}`;
      } else {
        counter.hidden = true;
        counter.innerHTML = '';
      }
    }
    const prov = document.getElementById('legend-demo-provenance');
    if (prov) {
      prov.textContent = demo.kind === 'frames'
        ? `MUTED · ${(demo.durationMs / 1000).toFixed(1)}s CAPTURED FRAMES · CURRENT BUILD`
        : 'VERIFIED CURRENT-BUILD STILL · CLIP UNAVAILABLE';
    }
    modal.classList.remove('hidden');
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    const reduced = legendReducedMotion();
    const reducedData = legendReducedData();
    if (demo.kind === 'frames' && !reduced && !reducedData) playLegendDemo(demo);
    else if (demo.kind === 'frames') showLegendStill(demo, reduced ? 'motion' : 'data');
    else showLegendStill(demo, '');
    const close = modal.querySelector('.legend-demo-close');
    if (close) { try { close.focus({ preventScroll: true }); } catch (e) { /* no focus */ } }
    return true;
  }
  function closeLegendDemo({ restoreFocus = true } = {}) {
    clearLegendTimer();
    if (activeLegendDemo) activeLegendDemo.playing = false;
    const video = document.querySelector('#legend-demo-stage video');
    if (video) { try { video.pause(); } catch (e) { /* no video */ } }
    releaseLegendMedia();
    const bar = document.querySelector('#legend-demo-progress i');
    if (bar) bar.style.width = '0%';
    for (const id of ['legend-demo-caption', 'legend-demo-instruction', 'legend-demo-provenance']) {
      const node = document.getElementById(id);
      if (node) node.textContent = '';
    }
    const counterBox = document.getElementById('legend-demo-counter');
    if (counterBox) { counterBox.hidden = true; counterBox.innerHTML = ''; }
    const modal = document.getElementById('legend-demo-modal');
    if (modal) {
      modal.classList.remove('is-open');
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }
    activeLegendDemo = null;
    const focus = legendDemoReturnFocus;
    legendDemoReturnFocus = null;
    if (restoreFocus && focus && typeof focus.focus === 'function') {
      try { focus.focus({ preventScroll: true }); } catch (e) { /* trigger gone */ }
    }
  }
  function replayLegendDemo() {
    if (!activeLegendDemo) return;
    const { demo } = activeLegendDemo;
    if (demo.kind === 'frames' && !legendReducedMotion() && !legendReducedData()) playLegendDemo(demo);
    else if (demo.kind === 'frames') showLegendStill(demo, legendReducedMotion() ? 'motion' : 'data');
    else showLegendStill(demo, '');
  }

  function renderLegends() {
    const data = missions.specials();
    const list = document.getElementById('legends-list');
    if (activeLegendDemo) closeLegendDemo({ restoreFocus: false });
    if (list) {
      list.innerHTML = data.challenges.map((c) => missionCard(c, 'legend', data.level)).join('');
      watchLegendPosters();
    }
    // the scoreboard above the list: cleared, still to earn, and the one closest
    // to falling, so the page answers "how far along am I?" without a scroll
    const heroCount = document.getElementById('legend-hero-count');
    const fill = document.getElementById('legend-hero-fill');
    const note = document.getElementById('legend-hero-note');
    const bucks = document.getElementById('legend-hero-bucks');
    const cleared = data.total > 0 && data.done === data.total;
    if (heroCount) heroCount.textContent = `${data.done} / ${data.total}`;
    if (fill) fill.style.width = `${data.total ? Math.round((data.done / data.total) * 100) : 0}%`;
    if (bucks) {
      const left = data.challenges.filter((c) => !c.done).reduce((n, c) => n + c.reward, 0);
      bucks.textContent = cleared ? 'EVERY LEGEND CLEARED' : `+${formatBucks(left)} STILL TO EARN`;
    }
    if (note) {
      const near = data.challenges
        .filter((c) => !c.done && c.fraction > 0)
        .sort((a, b) => b.fraction - a.fraction)[0];
      note.textContent = cleared
        ? 'NOTHING LEFT — THE SHELF IS YOURS'
        : near ? `CLOSEST: ${near.name} · ${near.valueText}` : 'START WITH FIRST BLOOD';
    }
  }

  /* ----------------------------------------------------------- challenges */

  // the challenge record is read-only in the menu: the run itself owns the
  // writes, and the hub just reports what the player has earned
  let challengeStore = null;
  function challengeRecord() {
    if (!challengeStore) challengeStore = createChallengeStore({ wallet: null });
    return challengeStore;
  }

  function medalPips(medal, extraClass = '') {
    const rank = MEDAL_RANK[medal] || 0;
    return MEDALS.map(
      (m) => `<i class="chal-pip ${rank >= MEDAL_RANK[m.id] ? m.id : ''} ${extraClass}"></i>`
    ).join('');
  }

  let chalTab = 'games';

  const MEDAL_LABEL = { bronze: 'BRONZE', silver: 'SILVER', gold: 'GOLD' };

  const ICONS = {
    pin: '<path d="M12 2.2c1.6 0 2.5 1.2 2.5 2.7 0 1.2-.5 1.9-1 2.6-.3.4-.4.9-.2 1.3 1.4 2.4 2.2 4.7 2.2 7.2 0 3-1.6 5.3-3.5 5.3s-3.5-2.3-3.5-5.3c0-2.5.8-4.8 2.2-7.2.2-.4.1-.9-.2-1.3-.5-.7-1-1.4-1-2.6 0-1.5.9-2.7 2.5-2.7z"/>',
    target: '<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="1.5"/>',
    boom: '<path d="M12 1.6l2.2 5 4.6-2.6-1.6 4.9 5.2 1.4-4.6 2.4 2.6 4.5-5-1.5-1.3 5.1-2.4-4.6-4.4 2.8 1.4-5-5.2-1.2 4.6-2.4-2.7-4.6 5 1.5z"/>',
    ring: '<ellipse cx="12" cy="15.4" rx="8.4" ry="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.8c1.9 0 3.4 2.6 3.4 5.8s-1.5 5-3.4 5-3.4-1.8-3.4-5 1.5-5.8 3.4-5.8z" fill="none" stroke="currentColor" stroke-width="2"/>',
    splash: '<path d="M12 2.4c3.6 4.2 5.6 7 5.6 9.6A5.6 5.6 0 0 1 12 17.6a5.6 5.6 0 0 1-5.6-5.6c0-2.6 2-5.4 5.6-9.6z"/><path d="M3 20.4c1.6-1.4 3.2-1.4 4.8 0 1.6 1.4 3.2 1.4 4.8 0 1.6-1.4 3.2-1.4 4.8 0 1.6 1.4 3.2 1.4 4.8 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    board: '<rect x="2.4" y="9" width="19.2" height="6" rx="3" transform="rotate(-18 12 12)"/><path d="M6 16.6c1.6 1.6 3.2 1.6 4.8 0" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    bumper: '<circle cx="12" cy="12" r="7.4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.6"/><path d="M12 3.2V6M12 18v2.8M3.2 12H6M18 12h2.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    wreck: '<path d="M3.6 19h16.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M15.6 2.8v6.6" stroke="currentColor" stroke-width="2"/><circle cx="8.2" cy="13.2" r="3.6"/>',
    park: '<path d="M12 21V11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4.6 10.4c0-3.4 3.3-6.2 7.4-6.2s7.4 2.8 7.4 6.2z"/>',
    medal: '<circle cx="12" cy="15" r="5.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 9.6L5.4 2.6h5.2L12 6.4l1.4-3.8h5.2L16 9.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    cup: '<path d="M7 3.4h10V9a5 5 0 0 1-10 0V3.4z"/><path d="M7 5.2H4v1.6A3.2 3.2 0 0 0 7 10M17 5.2h3v1.6A3.2 3.2 0 0 1 17 10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 14v3.4M9 20.4h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    gold: '<path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"/>',
    run: '<path d="M4 7l4 5-4 5M12 7l4 5-4 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    wave: '<path d="M2.6 8.4c1.7-2 3.5-2 5.2 0 1.7 2 3.5 2 5.2 0 1.7-2 3.5-2 5.2 0M2.6 14.6c1.7-2 3.5-2 5.2 0 1.7 2 3.5 2 5.2 0 1.7-2 3.5-2 5.2 0M2.6 20.8c1.7-2 3.5-2 5.2 0 1.7 2 3.5 2 5.2 0 1.7-2 3.5-2 5.2 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    gate: '<ellipse cx="12" cy="11.4" rx="6.4" ry="8.6" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 2.8v3.2M12 16.8v3.2M5.6 11.4h2.4M16 11.4h2.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    bolt: '<path d="M13.5 2L4 13.4h6L9 22l9.6-11.6h-6z"/>',
    heli: '<path d="M3.4 3.6h17.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 3.6v3.2" stroke="currentColor" stroke-width="2"/><path d="M7 7.4h10a3.4 3.4 0 0 1 3.4 3.4v2.4H3.6v-2.4A3.4 3.4 0 0 1 7 7.4z"/><path d="M4.4 13.2v3.4M19.6 13.2v3.4M2 19.4h6M16 19.4h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    crowd: '<circle cx="8" cy="7.6" r="3.2"/><circle cx="16.4" cy="9.2" r="2.6"/><path d="M2.4 20.2c0-3.4 2.6-5.6 5.6-5.6s5.6 2.2 5.6 5.6z"/><path d="M14 20.2c0-2.8 1.6-4.6 3.8-4.6 2 0 3.8 1.8 3.8 4.6z"/>',
    chain: '<path d="M9.4 14.6l5.2-5.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><rect x="2.2" y="9.6" width="8.4" height="4.8" rx="2.4" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="13.4" y="9.6" width="8.4" height="4.8" rx="2.4" fill="none" stroke="currentColor" stroke-width="2.2"/>',
    cash: '<rect x="2.4" y="6" width="19.2" height="12" rx="2.4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9.2v5.6M18 9.2v5.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    tent: '<path d="M12 2.6l9.4 18.8H2.6z"/><path d="M12 8.4l3.6 13h-7.2z" fill="currentColor" opacity=".35"/>',
    castle: '<path d="M4 21V8.6h3V5.4h2.6v3.2h4.8V5.4H17v3.2h3V21z"/><path d="M10.4 21v-5.2a1.6 1.6 0 0 1 3.2 0V21z" fill="currentColor" opacity=".35"/>',
  };

  /** One line of countdown for a rotation slot: "ENDS IN 6 H". */
  function endsIn(date) {
    const ms = (date instanceof Date ? date.getTime() : 0) - Date.now();
    if (!(ms > 0)) return 'ENDING';
    const h = ms / 3600000;
    if (h < 1.5) return `ENDS IN ${Math.max(1, Math.round(ms / 60000))} MIN`;
    if (h < 48) return `ENDS IN ${Math.round(h)} H`;
    return `ENDS IN ${Math.round(h / 24)} DAYS`;
  }

  function locationOf(def) {
    if (def.level === 'waterpark') return 'SPLASH WORLD';
    if (def.level === 'themepark') return 'OUCH PARK';
    return 'URBAN JUNGLE';
  }

  /** What is still on the table for one game: unearned medals plus open missions. */
  function purseOf(def, store) {
    const medal = store.medal(def.id);
    const rank = medal ? MEDAL_RANK[medal] : 0;
    let total = 0;
    for (const m of MEDALS) if (rank < MEDAL_RANK[m.id]) total += m.amount;
    for (const mission of store.missionState()) {
      if (mission.game === def.id && !mission.done) total += mission.reward;
    }
    return total;
  }

  /** Medals a cup holds, and how many of them the player has won. */
  function cupMedals(cup, store) {
    const games = challengesInCup(cup.id);
    let got = 0;
    for (const g of games) got += MEDAL_RANK[store.medal(g.id)] || 0;
    return { games, got, max: games.length * MEDALS.length };
  }

  /**
   * The next medal still on the table for one game, and how far the best run is
   * from it. `gap` is null until there is a run to measure, so a card never
   * promises a distance it cannot know.
   */
  function nextMedal(def, store) {
    const best = store.best(def.id);
    const rank = MEDAL_RANK[store.medal(def.id)] || 0;
    for (const id of ['bronze', 'silver', 'gold']) {
      if (MEDAL_RANK[id] <= rank) continue;
      const target = def.medals[id];
      const gap = best === null ? null : Math.max(0, def.lowerIsBetter ? best - target : target - best);
      return { id, target, gap };
    }
    return null;
  }

  function gamesSection(store) {
    const total = store.totalMedals();
    // the cups below already say what is open and what is still locked, so the
    // ladder that repeated them is gone: one list, one place to look
    return CUPS.map((cup) => {
      const open = store.unlocked(cup.id);
      const cleared = store.cupCleared(cup.id);
      const { games, got, max } = cupMedals(cup, store);
      const need = Math.max(0, cup.unlock - total);
      const done = games.filter((g) => store.medal(g.id)).length;
      const pct = max ? Math.round((got / max) * 100) : 0;
      return `<section class="chal-cup ${open ? '' : 'is-locked'} ${cleared ? 'is-cleared' : ''}">
        <header class="chal-cup-head">
          <div>
            <span class="chal-cup-tag">${cup.tag}</span>
            <h3>${cup.name}</h3>
          </div>
          <span class="chal-cup-meta">${done}/${games.length} GAMES · ${got}/${max} MEDALS</span>
        </header>
        <div class="chal-cup-bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
        <div class="chal-list">${games.map((g) => gameCard(g, store, open)).join('')}</div>
        ${open ? '' : `<div class="chal-lock">NEEDS ${need} MORE MEDAL${need === 1 ? '' : 'S'} · YOU HAVE ${total}</div>`}
      </section>`;
    }).join('') + '<p class="chal-note chal-note-end">CHALLENGE RUNS COUNT ONLY IN THE CHALLENGE ARENA. EVENTS IN A RUN NEVER ADD TO DAILY &amp; LEGENDARY CHALLENGES, STATS OR FREE-PLAY TROPHIES.</p>';
  }

  /**
   * One challenge: what it is, what you have to do, what it pays.
   *
   * Three lines and a badge, in that order. The flavour text, the mode name and
   * the difficulty label all used to sit here too; none of them helped a player
   * decide what to play, so the card is now the objective and the money.
   */
  function gameCard(def, store, open) {
    const art = GAME_ART[def.id] || {};
    const medal = store.medal(def.id);
    const best = store.best(def.id);
    const purse = purseOf(def, store);
    const next = nextMedal(def, store);
    const state = !open ? 'LOCKED' : medal ? MEDAL_LABEL[medal] : 'TO PLAY';
    const diff = (art.difficulty || '').toLowerCase();
    // what to do next, in the player's own numbers: the target and the gap
    const nextLine = !open
      ? 'OPEN THE CUP TO PLAY'
      : !next
        ? 'ALL MEDALS WON'
        : `NEXT ${MEDAL_LABEL[next.id]} ${formatValue(def, next.target)} ${def.unit}`
          + (next.gap === null ? '' : next.gap > 0 ? ` · ${formatValue(def, next.gap)} TO GO` : ' · READY');
    return `<button class="cg2 ${medal ? 'is-' + medal : ''} ${open ? '' : 'is-locked'}" type="button" data-chal="${def.id}" ${open ? '' : 'disabled'}>
      <span class="cg2-art" style="--from:#${art.from || 'f59e0b'};--to:#${art.to || 'b45309'}">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[art.icon] || ICONS.bolt}</svg>
        ${diff ? `<em class="cg2-diff is-${diff}">${art.difficulty}</em>` : ''}
        <em>${def.launches} ${launchWord(def.mode, def.launches > 1)} · ${def.time}s</em>
      </span>
      <span class="cg2-main">
        <span class="cg2-row">
          <b class="cg2-name">${def.name}</b>
          <span class="cg2-state">${state}</span>
        </span>
        <span class="cg2-row cg2-goal-row">
          <span class="cg2-goal">${goalText(def)}</span>
          <em class="cg2-place">${locationOf(def)}</em>
        </span>
        <span class="cg2-brief">${def.brief || ''}</span>
        ${def.unit === 'PTS' ? '<span class="cg2-pts"><b>PTS</b> = POINTS · YOUR SCORE SETS THE MEDAL</span>' : ''}
        <span class="cg2-row cg2-foot">
          <span class="chal-pips">${medalPips(medal)}</span>
          <span class="cg2-best">${best === null ? 'NO RUN YET' : `BEST ${formatValue(def, best)} ${def.unit}`}</span>
        </span>
        <span class="cg2-row cg2-foot cg2-pay">
          <span class="cg2-next">${nextLine}</span>
          <span class="cg2-reward"><i class="cg2-coin" aria-hidden="true"></i>${purse > 0 ? `+${formatBucks(purse)} BUCKS` : 'ALL PAID'}</span>
        </span>
      </span>
    </button>`;
  }

  function missionsSection(store) {
    const list = store.missionState().slice().sort((a, b) => Number(a.done) - Number(b.done));
    const done = list.filter((x) => x.done).length;
    return `<section class="chal-ladder chal-ladder-missions">
        <div class="chal-ladder-head"><span>MISSIONS</span><b>${done} / ${list.length} CLEARED</b></div>
        <p class="chal-ladder-note">One extra job inside a mini-game. Finish it in a run and it pays once.</p>
      </section>
      <div class="chal-list">${list.map((mission) => {
      const def = challengeById(mission.game) || {};
      const art = GAME_ART[mission.game] || {};
      const target = mission.mode === 'lte'
        ? `UNDER ${formatValue(def, mission.target)} ${def.unit || ''}`.trim()
        : `${formatValue(def, mission.target)} ${def.unit || ''}`.trim();
      return `<button class="cm ${mission.done ? 'is-done' : ''}" type="button" data-chal="${mission.game}" ${store.unlocked(def.cup) ? '' : 'disabled'}>
        <span class="cm-art" style="--from:#${art.from || 'f59e0b'};--to:#${art.to || 'b45309'}">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[art.icon] || ICONS.bolt}</svg>
        </span>
        <span class="cm-main">
          <span class="cg2-row">
            <b>${mission.title}</b>
            <em class="cm-pay">+${formatBucks(mission.reward)}</em>
          </span>
          <span class="cg2-row"><em class="cm-game">${def.name || 'MINI-GAME'}</em></span>
          <span class="cm-desc">${mission.brief}</span>
          <span class="cg2-row cm-foot">
            <span class="cm-target">${target}</span>
            <span class="cm-state">${mission.done ? 'DONE' : 'TO DO'}</span>
          </span>
        </span>
      </button>`;
    }).join('')}</div>
    <p class="chal-note chal-note-end">${done} OF ${list.length} MISSIONS CLEARED</p>`;
  }

  /** Days, hours and minutes to a reset, as one short line. */
  function countdownTo(date) {
    const ms = Math.max(0, (date instanceof Date ? date.getTime() : 0) - Date.now());
    if (ms <= 0) return 'RESETTING NOW';
    const d = Math.floor(ms / 86400000);
    const h = Math.floor(ms / 3600000) % 24;
    const m = Math.floor(ms / 60000) % 60;
    if (d > 0) return `${d}D ${h}H ${m}M`;
    if (h > 0) return `${h}H ${m}M`;
    return `${m}M`;
  }

  // the weekly clock only runs while its tab is up
  let chalClock = 0;
  function stopChalClock() {
    if (chalClock) window.clearInterval(chalClock);
    chalClock = 0;
  }

  function startChalClock(endsAt) {
    stopChalClock();
    const tick = () => {
      const node = document.getElementById('wr-clock');
      if (!node) return;
      node.textContent = `RESETS IN ${countdownTo(endsAt)}`;
    };
    tick();
    chalClock = window.setInterval(tick, 1000);
  }

  function rotationCard(slot, tone = 'hero', store = null) {
    const def = slot.game;
    const art = GAME_ART[def.id] || {};
    const locked = store ? !store.unlocked(def.cup) : false;
    const cupName = def.cupName || def.cup || 'CUP';
    return `<button class="cr cr-${tone}${locked ? ' is-locked' : ''}" type="button" data-chal="${def.id}" ${locked ? 'disabled aria-disabled="true"' : ''}>
      <span class="cr-head">
        <span class="cr-label">${slot.label}</span>
        <span class="cr-clock">${locked ? `LOCKED · ${cupName}` : endsIn(slot.endsAt)}</span>
      </span>
      <span class="cr-body">
        <span class="cr-art" style="--from:#${art.from || 'f59e0b'};--to:#${art.to || 'b45309'}">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[art.icon] || ICONS.bolt}</svg>
        </span>
        <span class="cr-main">
          <b>${def.name}</b>
          <em>${def.tagline}</em>
          <span class="cr-goal">${goalText(def)}</span>
          ${def.unit === 'PTS' ? '<span class="cr-pts"><b>PTS</b> = POINTS · SCORE SETS THE MEDAL</span>' : ''}
          <span class="cr-brief">${locked ? `OPEN THE ${cupName} CUP TO PLAY THIS PICK` : (def.brief || '')}</span>
        </span>
      </span>
      <span class="cr-foot">${rewardNote(slot.bonus, 'small')}<span class="cr-pay">+${formatBucks(slot.bonus)} BONUS</span><span class="cr-go">${locked ? 'LOCKED' : 'PLAY'}</span></span>
    </button>`;
  }

  /**
   * The weekly shelf: the pick that turns over every Monday is the headline,
   * with the day and month picks under it so nothing running is hidden. Every
   * bonus pays once per period through the claim ledger, which is why the card
   * can promise a reward without a claim button.
   */
  function rotatingSection(store) {
    const slots = store.rotations();
    const weekly = slots.find((s) => s.id === 'weekly') || slots[0];
    const others = slots.filter((s) => s !== weekly);
    return `<section class="wr-hero">
        <div class="wr-hero-top">
          <span>WEEKLY CHALLENGES</span>
          <b id="wr-clock">RESETS IN ${countdownTo(weekly.endsAt)}</b>
        </div>
        <h3>A NEW COLLECTION EVERY MONDAY</h3>
        <p class="wr-note">Every pick is drawn from a cup you have opened, so you can always play it. Finish the featured game to claim its bonus; each pick pays once for its period.</p>
      </section>
      <div class="chal-rot">${rotationCard(weekly, 'hero', store)}</div>
      <p class="wr-sub">ALSO RUNNING</p>
      <div class="chal-rot">${others.map((slot) => rotationCard(slot, 'small', store)).join('')}</div>`;
  }

  const AWARD_CATS = ['MINI-GAMES', 'FLIGHT', 'SCORE', 'CHAOS', 'CROWD', 'PARK'];

  /** One trophy: what it takes, what it pays and where the player stands. */
  function awardCard(award) {
    const state = award.awarded ? 'awarded' : award.met ? 'ready' : 'locked';
    const stateText = award.awarded ? 'AWARDED' : award.met ? 'READY' : 'LOCKED';
    const shown = award.inverse
      ? (award.value > 0 ? `${award.value.toFixed(2)} m · UNDER ${award.goal} m` : `UNDER ${award.goal} m`)
      : `${Math.min(award.value, award.goal)} / ${award.goal}`;
    return `<div class="ca ${award.done ? 'is-done' : ''} is-${state}">
      <span class="ca-art ${award.done ? 'is-done' : ''}">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[award.icon] || ICONS.medal}</svg>
      </span>
      <span class="ca-main">
        <span class="cg2-row"><b>${award.title}</b><em class="ca-cat">${award.cat || 'TROPHY'}</em></span>
        <span class="cm-desc">${award.brief}</span>
        <span class="ca-bar"><i style="width:${Math.round(award.progress * 100)}%"></i></span>
        <span class="cg2-row ca-foot ca-pay-row">
          ${rewardNote(award.reward, 'small')}<b class="ca-amount">+${formatBucks(award.reward)}</b><span class="ca-unit">OUCH BUCKS</span>
        </span>
        <span class="cg2-row ca-foot">
          <span class="ca-progress">${shown}</span>
          <span class="ca-state is-${state}">${stateText}</span>
        </span>
      </span>
    </div>`;
  }

  function awardsSection(store) {
    const list = store.awardState();
    const done = list.filter((a) => a.done).length;
    const paid = list.filter((a) => a.awarded).length;
    const total = list.reduce((n, a) => n + a.reward, 0);
    const earned = list.filter((a) => a.awarded).reduce((n, a) => n + a.reward, 0);
    const pct = list.length ? Math.round((done / list.length) * 100) : 0;
    // grouped by what they ask for, in the order the shelf reads best
    const cats = AWARD_CATS.filter((c) => list.some((a) => (a.cat || 'TROPHY') === c));
    const groups = cats.map((cat) => {
      // the ones already won sit at the top of each shelf, then the closest run
      const rows = list
        .filter((a) => (a.cat || 'TROPHY') === cat)
        .sort((a, b) => Number(b.awarded) - Number(a.awarded) || b.progress - a.progress);
      const got = rows.filter((a) => a.done).length;
      return `<div class="aw-group">
        <div class="aw-group-head"><span>${cat}</span><b>${got} / ${rows.length}</b></div>
        <div class="chal-list">${rows.map((a) => awardCard(a)).join('')}</div>
      </div>`;
    }).join('');
    return `<section class="aw-hero">
        <div class="aw-hero-top"><span>EVERY TROPHY PAYS OUCH BUCKS</span><b>${paid} / ${list.length}</b></div>
        <div class="aw-hero-bar"><i style="width:${pct}%"></i></div>
        <p class="aw-hero-meta"><span>${formatBucks(earned)} / ${formatBucks(total)} AWARDED</span><span>PAID ONCE, THE MOMENT YOU EARN IT</span></p>
      </section>
      ${groups}
      <p class="chal-note chal-note-end">${done} OF ${list.length} TROPHIES EARNED · ${formatBucks(earned)} OF ${formatBucks(total)} OUCH BUCKS PAID</p>`;
  }

  function renderChallenges(tab = chalTab) {
    chalTab = tab;
    const body = document.getElementById('chal-body');
    if (!body) return;
    const store = challengeRecord();
    const total = store.totalMedals();

    const set = (id, text) => {
      const node = document.getElementById(id);
      if (node) node.textContent = text;
    };
    // the medal total is not printed as a counter on this screen: the cups below
    // already say how many medals each one holds, and the trophies tab counts
    // what is earned. The number is still needed for the hero line and the title
    // card, so it is worked out here and nowhere else.
    const medalsPossible = CHALLENGES.length * MEDALS.length;
    const missionsDone = store.missionState().filter((x) => x.done).length;
    const awardsDone = store.awardState().filter((x) => x.done).length;
    // the tab counts the challenges finished, not the medals: 11 cards, 4 done
    set('chal-tab-games', `${CHALLENGES.filter((c) => store.medal(c.id)).length}/${CHALLENGES.length}`);
    set('chal-tab-missions', `${missionsDone}/${MISSIONS.length}`);
    set('chal-tab-awards', `${awardsDone}/${ACHIEVEMENTS.length}`);
    set('chal-tab-rotating', String(store.rotations().length));
    // the promise at the top of the screen, said in numbers instead of a slogan
    const heroSub = document.querySelector('.chal-hero-sub');
    if (heroSub) heroSub.textContent = `${CUPS.length} CUPS · ${CHALLENGES.length} GAMES · ${medalsPossible} MEDALS`;

    for (const btn of document.querySelectorAll('[data-chal-tab]')) {
      const on = btn.dataset.chalTab === chalTab;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    }

    const sub = document.getElementById('title-chal-sub');
    // the fallback used to read "11 mini-games, 3 cups", which the shelf outgrew:
    // a card that counts the wrong number of games is worse than no count at all
    if (sub) sub.textContent = total
      ? `${total} OF ${CHALLENGES.length * MEDALS.length} MEDALS EARNED`
      : `${CHALLENGES.length} MINI-GAMES · ${CUPS.length} CUPS`;
    const feat = document.getElementById('title-chal-feat');
    if (feat) {
      const slot = store.rotations()[0];
      feat.textContent = `TODAY · ${slot.game.name}`;
    }

    if (chalTab === 'missions') body.innerHTML = missionsSection(store);
    else if (chalTab === 'rotating') body.innerHTML = rotatingSection(store);
    else if (chalTab === 'awards') body.innerHTML = awardsSection(store);
    else body.innerHTML = gamesSection(store);

    // the weekly clock only ticks while its card is on screen
    stopChalClock();
    if (chalTab === 'rotating') {
      const slots = store.rotations();
      const weekly = slots.find((s) => s.id === 'weekly') || slots[0];
      startChalClock(weekly.endsAt);
    }
  }

  function showChallengeResult(data) {
    const card = document.getElementById('chal-results');
    if (!card || !data || !data.def) return;
    const def = data.def;
    const set = (id, text) => {
      const node = document.getElementById(id);
      if (node) node.textContent = text;
    };
    set('cres-cup', data.cup ? data.cup.name : def.cupName);
    set('cres-title', def.name);
    set('cres-value', formatValue(def, data.value));
    set('cres-unit', def.unit);
    const reasonLabels = {
      time: 'TIME UP',
      throws: 'OUT OF THROWS',
      rest: 'SETTLED',
      settled: 'SETTLED',
      done: 'RUN COMPLETE',
    };
    const outcomeReason = reasonLabels[data.reason] || 'SETTLED';
    set('cres-reason', outcomeReason);
    set('cres-pts', def.unit === 'PTS' ? 'PTS = POINTS. YOUR SCORE SETS THE MEDAL.' : '');
    // the three targets in one row: the one this run reached is lit and the ones
    // already held are marked, so the card answers "what did I get, what is next"
    const goalNode = document.getElementById('cres-goal');
    if (goalNode) {
      goalNode.innerHTML = `<span class="cres-ladder">${['bronze', 'silver', 'gold'].map((id) => {
        const on = data.medal === id;
        const held = medalRank(data.previous) >= MEDAL_RANK[id];
        return `<span class="cres-step ${on ? 'is-on' : ''} ${held ? 'is-held' : ''}">
          <i>${MEDAL_LABEL[id]}</i><b>${formatValue(def, def.medals[id])}${def.unit ? ' ' + def.unit : ''}</b></span>`;
      }).join('')}</span>`;
    }
    const nextId = ['bronze', 'silver', 'gold'].find((id) => medalRank(data.medal) < MEDAL_RANK[id]);
    const bestText = data.best === null ? 'NO RESULT YET' : `BEST ${formatValue(def, data.best)} ${def.unit}`;
    const nextText = nextId
      ? `NEXT ${MEDAL_LABEL[nextId]} ${formatValue(def, def.medals[nextId])} ${def.unit}`
      : 'ALL MEDALS WON';
    const countText = Number.isFinite(data.medalCount)
      ? ` · MEDALS ${data.medalCount}${Number.isFinite(data.allMedals) ? `/${data.allMedals}` : ''}`
      : '';
    set('cres-best', `${bestText} · ${nextText}${countText}`);
    // why the run ended where it did: the gap to the next medal, in the game's
    // own unit, and the one hint that would have closed it
    let why = '';
    if (!data.medal) {
      const bronze = def.medals.bronze;
      const v = data.value;
      if (!Number.isFinite(v)) why = `NO SCORE THIS RUN · ${goalText(def)}`;
      else if (def.lowerIsBetter) why = `${formatValue(def, v - bronze)} ${def.unit} TOO FAR · BRONZE IS ${formatValue(def, bronze)} ${def.unit}`;
      else why = `${formatValue(def, bronze - v)} ${def.unit} SHORT OF BRONZE`;
    }
    // The breakdown: the run's score, every medal target, how far the next
    // medal is, and the one tip that gets there. It is always on the card, won
    // or lost, so the score never reads as a mystery number.
    const breakdown = document.getElementById('cres-breakdown');
    if (breakdown) {
      const v = data.value;
      const finite = Number.isFinite(v);
      const unit = def.unit || '';
      const targets = ['bronze', 'silver', 'gold']
        .map((id) => `<span class="cbd-medal ${id}${medalRank(data.medal) >= MEDAL_RANK[id] ? ' is-held' : ''}"><i>${MEDAL_LABEL[id]}</i> ${formatValue(def, def.medals[id])}${unit ? ' ' + unit : ''}</span>`)
        .join('');
      const rows = [
        `<span class="cbd-row"><i>YOUR SCORE</i><b>${finite ? `${formatValue(def, v)}${unit ? ' ' + unit : ''}` : 'NO SCORE'}</b></span>`,
        `<span class="cbd-row"><i>MEDAL TARGETS</i><b class="cbd-targets">${targets}</b></span>`,
      ];
      if (nextId) {
        const target = def.medals[nextId];
        let gapText;
        if (!finite) gapText = `HIT ${formatValue(def, target)} ${unit} FOR ${MEDAL_LABEL[nextId]}`;
        else if (def.lowerIsBetter) {
          const gap = Math.max(0, v - target);
          gapText = gap <= 0 ? `${MEDAL_LABEL[nextId]} ALREADY IN THE BAG` : `${formatValue(def, gap)} ${unit} CLOSER FOR ${MEDAL_LABEL[nextId]}`;
        } else {
          const gap = Math.max(0, target - v);
          gapText = gap <= 0 ? `${MEDAL_LABEL[nextId]} ALREADY IN THE BAG` : `${formatValue(def, gap)} ${unit} MORE FOR ${MEDAL_LABEL[nextId]}`;
        }
        rows.push(`<span class="cbd-row cbd-next"><i>NEXT MEDAL</i><b>${gapText}</b></span>`);
      } else {
        rows.push('<span class="cbd-row cbd-next"><i>MEDALS</i><b>ALL THREE WON — GO FOR THE BEST SCORE</b></span>');
      }
      if (def.hint) rows.push(`<span class="cbd-tip"><i>TO IMPROVE</i>${def.hint}</span>`);
      breakdown.innerHTML = rows.join('');
    }
    const lines = document.getElementById('cres-lines');
    if (lines) {
      const list = data.lines || [];
      const extra = [];
      if (why) extra.push(`<span class="cres-why">${why}</span>`);
      lines.innerHTML = extra.join('') + list.map((line) => `<span>${line}</span>`).join('');
      lines.classList.toggle('hidden', extra.length === 0 && list.length === 0);
    }

    const pill = document.getElementById('cres-medal');
    if (pill) {
      const label = data.medal ? MEDALS.find((m) => m.id === data.medal) : null;
      pill.textContent = label
        ? `WIN · ${label.label} MEDAL${data.improved ? ' · NEW' : ''}`
        : 'LOSE · NO MEDAL';
      pill.className = `chal-medal-pill ${data.medal || 'none'} ${label ? 'win' : 'lose'}`;
      card.dataset.outcome = label ? 'win' : 'lose';
    }
    const pips = document.getElementById('cres-pips');
    if (pips) pips.innerHTML = medalPips(data.medal || data.previous);

    const reward = document.getElementById('cres-reward');
    if (reward) {
      const unlocks = data.unlocks || [];
      const total = (data.rewards || []).reduce((n, r) => n + (r.amount || 0), 0)
        + unlocks.reduce((n, u) => n + (u.amount || 0), 0);
      if (total > 0) {
        const rotationPaid = (data.rewards || []).some((r) => ['daily', 'weekly', 'monthly'].includes(r.tier));
        reward.textContent = `+${formatBucks(total)} OUCH BUCKS${rotationPaid ? ' · ROTATION BONUS' : ''}${data.cupCleared ? ' · CUP CLEARED' : ''}`;
        reward.classList.remove('hidden');
      } else if (data.cupCleared) {
        reward.textContent = 'CUP CLEARED';
        reward.classList.remove('hidden');
      } else {
        reward.textContent = '';
        reward.classList.add('hidden');
      }
    }

    const unlockBox = document.getElementById('cres-unlocks');
    if (unlockBox) {
      const list = (data.unlocks || []).filter((u) => u.kind !== 'rotation' || u.amount > 0);
      unlockBox.innerHTML = list.map((u) => `<span class="chal-unlock ${u.kind}"><i>${u.kind === 'mission' ? 'MISSION' : u.kind === 'award' ? 'TROPHY' : 'ROTATION'}</i>${u.title}${u.amount ? ` <b>+${formatBucks(u.amount)}</b>` : ''}</span>`).join('');
      unlockBox.classList.toggle('hidden', list.length === 0);
    }

    const next = document.getElementById('cres-next');
    if (next) {
      const n = data.next;
      next.dataset.chalNext = n ? n.id : '';
      next.classList.toggle('hidden', !n || !data.nextUnlocked);
      next.textContent = n ? `NEXT · ${n.name}` : 'NEXT CHALLENGE';
    }
    card.classList.remove('hidden');
    document.body.classList.add('chal-open');
  }

  function hideChallengeResult() {
    const card = document.getElementById('chal-results');
    if (card) card.classList.add('hidden');
    document.body.classList.remove('chal-open');
  }

  /**
   * PLAY says who you are flying. The gallery carries the roster count, so the
   * launch line stays short enough to read at a glance on a phone.
   */
  function paintTitle() {
    const owned = CHARACTERS.filter((c) => roster.entry(c.id).ownership.owned).length;
    const node = document.getElementById('title-equipped');
    if (node) node.textContent = `AS ${roster.selected().name}`;
    const gal = document.getElementById('title-gallery-sub');
    if (gal) gal.textContent = `${owned} OF ${CHARACTERS.length} FLYERS UNLOCKED`;
    const chal = document.getElementById('title-chal-sub');
    const medals = challengeRecord().totalMedals();
    if (chal) {
      chal.textContent = medals
        ? `${medals} OF ${CHALLENGES.length * MEDALS.length} MEDALS EARNED`
        : `${CHALLENGES.length} MINI-GAMES · ${CUPS.length} CUPS`;
    }
    const meter = document.getElementById('title-chal-meter');
    if (meter) {
      const total = CHALLENGES.length * MEDALS.length;
      meter.style.width = `${total ? Math.min(100, Math.round((medals / total) * 100)) : 0}%`;
    }
  }

  /** The balance, in every chip on screen — and the note in the chip takes the
   *  colour of the biggest bill in it, so the wallet reads like money too. */
  // The balance counts to its new value instead of jumping: a payout reads as
  // money arriving, and a purchase reads as money leaving. The last painted
  // number is the start of the next tween, so two changes in a row never snap.
  let walletShown = null;
  let walletTween = 0;
  function paintWalletAmount(v) {
    const text = formatBucks(Math.max(0, Math.round(v)));
    for (const node of document.querySelectorAll('.wallet-chip .wallet-amount')) {
      node.textContent = text;
    }
  }
  function paintWallet() {
    const balance = wallet.balance();
    const note = topNote(balance);
    const style = noteVars(note);
    const from = walletShown === null ? balance : walletShown;
    walletShown = balance;
    if (walletTween) cancelAnimationFrame(walletTween);
    walletTween = 0;
    if (from === balance || stillMotion()) {
      paintWalletAmount(balance);
    } else {
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 460);
        const eased = 1 - (1 - k) ** 3;
        paintWalletAmount(from + (balance - from) * eased);
        walletTween = k < 1 ? requestAnimationFrame(step) : 0;
      };
      walletTween = requestAnimationFrame(step);
    }
    for (const glyph of document.querySelectorAll('.wallet-chip i.note')) {
      glyph.setAttribute('style', style);
      // the bill prints the denomination the balance is worth
      if (glyph.dataset.note !== note.label) {
        glyph.innerHTML = noteSvg(note, 'chip');
        glyph.dataset.note = note.label;
      }
    }
    // the rest of the money on screen: prices, bundles, prize cards
    decorateNotes(document);
  }

  // a reward earned anywhere repaints the chips, even while a menu is open
  wallet.subscribe(() => {
    paintWallet();
    // the balance and the unlock button stay in step even mid-browse
    if (state.current === 'characters') paintRoster({ metaOnly: true });
    if (state.current === 'gallery') paintGalleryBuy();
    if (state.current === 'store') refreshShop();
    if (rosterPending) syncRosterSheet();
  });

  // a level unlocked anywhere in the app opens the picker on the next visit
  levelAccess.subscribe(() => {
    if (state.current === 'levels') paintLevels();
    if (state.current === 'store') renderShop();
  });

  /* --------------------------------------------------------------- levels */

  // the picker opens on the level the page is already playing, so PLAY does not
  // bounce you back to the street after you arrived from a shared link
  const fromUrl = new URLSearchParams(window.location.search).get('level');
  const levelState = {
    index: Math.max(0, LEVELS.findIndex((l) => l.id === fromUrl)),
  };

  /** Step the level picker one card. Driven by the arrow buttons' click (the
   *  instant-tap layer turns a clean press into that click at once), so a touch,
   *  a mouse and a keyboard all take the same one-step path. */
  function stepLevel(dir) {
    const n = LEVELS.length;
    if (n < 2 || !dir) return;
    setLevel(((levelState.index + dir) % n + n) % n);
  }

  /* -------------------------------------------------------------- loading */

  // Three seconds of "NOW LOADING" with the bandaid, then the card asks for a
  // tap and waits as long as it takes: it no longer leaves on its own. Hints
  // rotate underneath the whole time, each one up for four seconds.
  const LOAD_READY_AT = 3000;
  const LOAD_HINT_EVERY = 4000;
  let loadHintTimer = 0;
  let loadReadyTimer = 0;
  let loadReady = false;
  let loadDone = false;
  let loadHintIndex = 0;
  let loadHints = [];

  // What this session has already been told, per level, so a tip does not come
  // round again until the pool behind it is used up. Session storage, not the
  // save: a new visit starts the rotation fresh, and nothing here is progress.
  const HINT_SEEN_KEY = 'ouch.hints.seen.v1';
  const HINT_SEEN_MAX = 16;
  const FALLBACK_HINTS = [
    'Have a look around before you pull back.',
    'Pull back further than feels safe. The sling still has more in it.',
    'A flat shot keeps its speed. A high shot trades speed for height.',
    'Every different thing you wreck pays more than the same thing twice.',
    'Tap while you are down to lunge. It costs one Ouch, so spend it well.',
    'The replay studio keeps your last launch. Watch it back.',
  ];

  function readHintMemory() {
    try {
      const raw = JSON.parse(window.sessionStorage.getItem(HINT_SEEN_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch (e) {
      return {};
    }
  }

  function writeHintMemory(mem) {
    try {
      window.sessionStorage.setItem(HINT_SEEN_KEY, JSON.stringify(mem));
    } catch (e) {
      // a browser that refuses storage still gets the hints, just not the memory
    }
  }

  function rememberHint(levelId, text) {
    if (!levelId || !text) return;
    const mem = readHintMemory();
    const seen = Array.isArray(mem[levelId]) ? mem[levelId].filter((h) => h !== text) : [];
    seen.push(text);
    mem[levelId] = seen.slice(-HINT_SEEN_MAX);
    writeHintMemory(mem);
  }

  /**
   * The order a level's tips are shown in: everything this session has not seen
   * yet, shuffled, then the ones seen longest ago. A pool is used up before any
   * tip repeats, which is what stops the same three coming round every load.
   */
  function hintOrder(level) {
    const source = level.hints && level.hints.length ? level.hints : FALLBACK_HINTS;
    const pool = [];
    const known = new Set();
    for (const hint of source) {
      if (typeof hint !== 'string') continue;
      const text = hint.trim();
      if (!text || known.has(text)) continue;
      known.add(text);
      pool.push(text);
    }
    const mem = readHintMemory();
    const seen = Array.isArray(mem[level.id]) ? mem[level.id] : [];
    const fresh = pool.filter((h) => !seen.includes(h));
    const stale = seen.filter((h) => pool.includes(h)); // oldest first
    for (let i = fresh.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
    }
    return [...fresh, ...stale];
  }

  function paintLoading(level) {
    const screen = root.querySelector('[data-screen="loading"]');
    const shot = document.getElementById('load-shot');
    const name = document.getElementById('load-name');
    const kicker = document.getElementById('load-kicker');
    const status = document.getElementById('load-status');
    const txt = document.getElementById('load-hint-txt');

    if (shot) {
      shot.style.backgroundImage = level.photo ? `url("${level.photo}")` : 'none';
      const wide = window.innerWidth > window.innerHeight;
      shot.style.backgroundPosition = (wide && level.focusWide) || level.focus || '50% 50%';
      shot.dataset.photo = level.photo || '';
    }
    if (name) name.textContent = level.name;
    if (kicker) kicker.textContent = `LEVEL ${String(levelState.index + 1).padStart(2, '0')}`;

    loadHints = hintOrder(level);
    loadHintIndex = 0;

    const swapHint = () => {
      if (!txt || !loadHints.length) return;
      const text = loadHints[loadHintIndex % loadHints.length];
      loadHintIndex += 1;
      rememberHint(level.id, text);
      txt.textContent = text;
      txt.classList.remove('is-in');
      void txt.offsetWidth;
      txt.classList.add('is-in');
    };
    swapHint();

    window.clearInterval(loadHintTimer);
    loadHintTimer = window.setInterval(swapHint, LOAD_HINT_EVERY);

    // the card opens on "NOW LOADING" and only asks for the tap once the three
    // seconds are up, so a stray touch on the way in can never skip the card
    window.clearTimeout(loadReadyTimer);
    loadReady = false;
    if (screen) screen.classList.remove('ready');
    if (status) {
      status.textContent = 'NOW LOADING';
      status.classList.remove('is-tap');
    }
    loadReadyTimer = window.setTimeout(() => {
      if (state.current !== 'loading') return;
      loadReady = true;
      if (screen) screen.classList.add('ready');
      if (status) {
        status.textContent = 'TAP TO PLAY';
        status.classList.add('is-tap');
      }
    }, LOAD_READY_AT);
  }

  function beginLoading() {
    if (state.current === 'loading') return;
    const level = LEVELS[levelState.index] || LEVELS[0];
    // an unbuilt level has no loading screen to sit behind: refuse before the
    // screen changes, so the only thing a player ever sees of it is its card
    if (level.comingSoon) return;
    // a paid level that is not owned and not on test access cannot be loaded:
    // the shelf sells it
    if (!levelAccess.canPlay(level.id)) {
      openShop('levels');
      return;
    }
    // no 3D view on this device: skip the loading card and let the host show
    // its recovery explanation straight away
    if (typeof playBlocked === 'function' && playBlocked(level.id)) {
      if (onPlay) onPlay(level.id);
      return;
    }
    loadDone = false;
    loadReady = false;
    paintLoading(level);
    show('loading');
  }

  function finishLoading() {
    if (loadDone || !loadReady) return;
    loadDone = true;
    loadReady = false;
    window.clearTimeout(loadReadyTimer);
    window.clearInterval(loadHintTimer);
    show(null);
    const level = LEVELS[levelState.index] || LEVELS[0];
    onPlay(level.id);
  }

  // one emblem per kind of place, so a card is recognised before its name is read
  const LEVEL_EMBLEM = {
    city: '<path d="M3 21h18M5 21V9h5v12M14 21V5h5v16"/><path d="M7.6 12h.8M7.6 15h.8M16.6 9h.8M16.6 12h.8M16.6 15h.8"/>',
    water: '<path d="M2 13.5c1.8 0 1.8-1.8 3.6-1.8s1.8 1.8 3.6 1.8 1.8-1.8 3.6-1.8 1.8 1.8 3.6 1.8 1.8-1.8 3.6-1.8"/><path d="M2 18.5c1.8 0 1.8-1.8 3.6-1.8s1.8 1.8 3.6 1.8 1.8-1.8 3.6-1.8 1.8 1.8 3.6 1.8 1.8-1.8 3.6-1.8"/><path d="M8 9V4l5 2-5 2"/>',
    ride: '<circle cx="12" cy="8.5" r="5.5"/><path d="M12 3v11M6.5 8.5h11M8.1 4.6l7.8 7.8M15.9 4.6l-7.8 7.8"/><path d="M9 21l3-5.5 3 5.5"/>',
  };

  const LEVEL_LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

  function levelCard(l, i) {
    // one photo, one access badge, one name and one short hook. The price is
    // only printed on the single Unlock action, so a test entitlement can
    // never be read as a purchase and a locked card never shows two badges.
    const view = levelPickerState(l);
    const index = Number.isFinite(i) ? i : LEVELS.indexOf(l);
    const soon = view.soon;
    const locked = view.locked;
    return `<article class="level-card${soon ? ' is-soon' : ''}${locked ? ' is-locked' : ''} is-${view.state}" data-level="${l.id}" data-access="${view.state}" style="--accent:${l.accent || '#ffb02e'}"${soon ? ' aria-disabled="true"' : ''}>
      <img class="level-photo" src="${l.photo}" width="900" height="1200" style="--focus:${l.focus || '50% 50%'};--focus-wide:${l.focusWide || l.focus || '50% 50%'};--focus-short:${l.focusShort || l.focusWide || l.focus || '50% 50%'}" alt="${soon ? `Artwork for the coming ${l.name} level` : `View of ${l.name}`}" draggable="false" decoding="async">
      <span class="level-grade" aria-hidden="true"></span>
      <span class="level-shade" aria-hidden="true"></span>
      <div class="level-top">
        <span class="level-emblem" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${LEVEL_EMBLEM[l.emblem] || LEVEL_EMBLEM.city}</svg>
        </span>
        <span class="level-access is-${view.state}">${locked ? LEVEL_LOCK : ''}${view.badge}</span>
      </div>
      <div class="level-body">
        <span class="level-index">LEVEL ${String(index + 1).padStart(2, '0')}</span>
        <div class="level-name">${l.name}</div>
        <p class="level-blurb">${l.blurb}</p>
      </div>
      <span class="level-bar" aria-hidden="true"></span>
    </article>`;
  }

  function setLevel(i) {
    levelState.index = Math.max(0, Math.min(LEVELS.length - 1, i));
    const track = document.getElementById('level-track');
    if (track) track.style.transform = `translateX(${-levelState.index * 100}%)`;
    const dots = document.getElementById('level-dots');
    if (dots) {
      [...dots.children].forEach((d, idx) => d.classList.toggle('on', idx === levelState.index));
      dots.setAttribute('aria-label', `Level ${levelState.index + 1} of ${LEVELS.length}`);
    }
    // only the card in front is fully lit; the others wait behind it
    document.querySelectorAll('.level-card').forEach((card, idx) => {
      const on = idx === levelState.index;
      card.classList.toggle('is-active', on);
      if (on) card.setAttribute('aria-current', 'true');
      else card.removeAttribute('aria-current');
    });
    // the one action belongs to the card in front of it, and is stamped with
    // that level's id so a fast tap can never act on the card that just left
    const level = LEVELS[levelState.index] || LEVELS[0];
    const view = levelPickerState(level);
    const play = document.querySelector('[data-play]');
    if (play) {
      const soon = view.soon;
      const locked = view.locked;
      play.disabled = soon;
      play.classList.toggle('is-soon', soon);
      play.classList.toggle('is-locked', locked);
      play.classList.toggle('is-test', view.state === 'test');
      play.setAttribute('aria-disabled', soon ? 'true' : 'false');
      play.dataset.levelId = level.id;
      play.dataset.access = view.state;
      play.setAttribute('aria-label', soon
        ? `${level.name} is coming soon`
        : locked ? `Unlock ${level.name} for ${formatBucks(view.price)} Ouch Bucks`
          : view.state === 'test' ? `Play ${level.name} with test access` : `Play ${level.name}`);
      const main = document.getElementById('level-cta-main');
      if (main) main.textContent = view.cta;
      else play.textContent = view.cta;
      const sub = document.getElementById('level-cta-sub');
      if (sub) {
        sub.textContent = '';
        sub.hidden = true;
        sub.classList.toggle('is-soon', soon);
        sub.classList.toggle('is-locked', locked);
      }
    }
  }

  function paintLevels() {
    const track = document.getElementById('level-track');
    if (!track) return;
    track.innerHTML = LEVELS.map(levelCard).join('');
    const dots = document.getElementById('level-dots');
    if (dots) {
      dots.innerHTML = LEVELS.length > 1
        ? LEVELS.map((_, i) => `<i class="${i === levelState.index ? 'on' : ''}" aria-hidden="true"></i>`).join('')
        : '';
    }
    // A slow or missing poster never shows a broken image or a stretched box:
    // the card keeps its accent backdrop and text until the photo is ready.
    for (const img of track.querySelectorAll('.level-photo')) {
      const settle = () => {
        const card = img.closest('.level-card');
        if (!card) return;
        const loaded = img.complete && img.naturalWidth > 0;
        card.classList.toggle('is-photo-ready', loaded);
        card.classList.toggle('is-photo-missing', img.complete && img.naturalWidth === 0);
      };
      if (img.complete) settle();
      else {
        img.addEventListener('load', settle, { once: true });
        img.addEventListener('error', settle, { once: true });
      }
    }
    // one level means there is nothing to step through, so no arrows either
    for (const arrow of document.querySelectorAll('.level-arrow')) {
      arrow.classList.toggle('hidden', LEVELS.length < 2);
    }
    setLevel(levelState.index);
  }

  function bindLevelSwipe() {
    const stage = document.getElementById('level-stage');
    const track = document.getElementById('level-track');
    if (!stage || !track || LEVELS.length < 2) return;
    let startX = 0;
    let dx = 0;
    let dragging = false;
    let swiped = false;
    const end = () => {
      if (!dragging) return;
      dragging = false;
      track.style.transition = '';
      if (dx < -56) { swiped = true; setLevel(levelState.index + 1); }
      else if (dx > 56) { swiped = true; setLevel(levelState.index - 1); }
      else setLevel(levelState.index);
    };
    stage.addEventListener('pointerdown', (e) => {
      // a new press clears any leftover swipe flag, so a card tapped right after
      // a swipe still answers on that first tap
      swiped = false;
      // the arrows are buttons: their click steps the picker (see the delegated
      // click handler), so a press on one never starts a drag and never relies
      // on a captured pointer reaching the button.
      if (e.target.closest && e.target.closest('button')) return;
      dragging = true;
      swiped = false;
      startX = e.clientX;
      dx = 0;
      track.style.transition = 'none';
    });
    // the drag is tracked on the window, so the stage never takes the pointer
    // and every button inside it keeps its own click
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - startX;
      track.style.transform = `translateX(calc(${-levelState.index * 100}% + ${dx}px))`;
    });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    // a tap on a card picks it, so the picker works with a mouse as well as a swipe
    stage.addEventListener('click', (e) => {
      // the click that ends a swipe belongs to the swipe, not to a card
      if (swiped) { swiped = false; return; }
      const card = e.target.closest ? e.target.closest('.level-card') : null;
      if (!card) return;
      const i = LEVELS.findIndex((l) => l.id === card.dataset.level);
      if (i >= 0) setLevel(i);
    });
  }

  /* ---------------------------------------------------------------- store */

  const purchases = store ? store.purchases : null;
  const storeUI = { prices: null, bundle: null };
  let storeReturn = 'title';
  let toastTimer = 0;
  let burstTimer = 0;

  /** Apple's localised price for a bundle, or empty when there is no storefront. */
  function priceOf(bundle) {
    const product = storeUI.prices && storeUI.prices[bundle.productId];
    return product && product.priceLabel ? product.priceLabel : '';
  }

  function paintStoreStatus() {
    const node = document.getElementById('store-status');
    if (!node) return;
    const kind = purchases ? purchases.kind : 'closed';
    node.dataset.kind = kind;
    const fine = document.getElementById('store-fine');
    if (fine) fine.textContent = 'Purchases are charged to your Apple Account and are final.';
    node.classList.toggle('hidden', kind !== 'native');
    if (kind === 'native') {
      node.innerHTML = '<b>APP STORE</b><span>Prices come from the App Store. Ouch Bucks arrive once Apple confirms and the purchase is verified.</span>';
    } else {
      node.innerHTML = '';
    }
  }

  function renderBundles() {
    const box = document.getElementById('store-bundles');
    if (!box) return;
    const live = !!(purchases && purchases.available());
    const list = storeBundles();
    box.innerHTML = list.map((b) => {
      const price = priceOf(b);
      const enabled = live && !!price;
      const total = bundleTotal(b);
      return `<article class="bundle${b.featured ? ' featured' : ''}${b.id === 'ouch-vault' ? ' top' : ''}${enabled ? '' : ' offline'}" data-bundle="${b.id}">
        <div class="bundle-art">${noteFan(total, NOTES_PER_ART[b.art] || 3, 'big')}</div>
        <div class="bundle-body">
          <div class="bundle-name">${b.name}</div>
          <div class="bundle-amount"><b>${formatBucks(total)}</b><span>OUCH BUCKS</span></div>
        </div>
        <button class="bundle-buy" type="button" data-buy="${b.id}" ${enabled ? '' : 'disabled'} aria-label="${b.name}: ${formatBucks(total)} Ouch Bucks — ${enabled ? `buy for ${price}` : (live ? 'unavailable' : 'available in the iOS app only')}">
          ${enabled
            ? `<b>${price}</b><span>BUY</span>`
            : `<b class="bundle-ios">${live ? 'UNAVAILABLE' : 'iOS ONLY'}</b>`}
        </button>
      </article>`;
    }).join('');
  }

  async function openStore() {
    paintStoreStatus();
    renderBundles();
    const restore = document.getElementById('store-restore');
    if (restore) restore.classList.toggle('hidden', !(purchases && purchases.canRestore()));
    if (!purchases) return;
    const prices = await purchases.loadProducts();
    storeUI.prices = prices;
    paintStoreStatus();
    renderBundles();
  }

  function openSheet(id) {
    const b = bundleById(id);
    if (!b) return;
    if (!purchases || !purchases.available() || !priceOf(b)) {
      toast('THIS BUNDLE IS ONLY AVAILABLE IN THE iOS APP');
      return;
    }
    storeUI.bundle = b;
    document.getElementById('sheet-title').textContent = b.name;
    document.getElementById('sheet-bucks').textContent = formatBucks(bundleTotal(b));
    const bundleNotes = document.getElementById('sheet-notes');
    if (bundleNotes) bundleNotes.innerHTML = noteFan(bundleTotal(b), 4);
    document.getElementById('sheet-bonus').innerHTML = b.bonus
      ? `${formatBucks(b.base)} base + <em>${formatBucks(b.bonus)} bonus</em>`
      : 'Base amount, no bonus';
    document.getElementById('sheet-price').textContent = `TOTAL: ${priceOf(b)}`;
    const after = document.getElementById('sheet-after');
    if (after) after.textContent = `BALANCE AFTER: ${formatBucks(wallet.balance() + bundleTotal(b))}`;
    const pay = document.getElementById('sheet-buy');
    if (pay) pay.textContent = `PAY ${priceOf(b)}`;
    document.getElementById('store-sheet').classList.remove('hidden');
  }

  function closeSheet() {
    document.getElementById('store-sheet').classList.add('hidden');
    storeUI.bundle = null;
  }

  function toast(text) {
    const node = document.getElementById('store-toast');
    if (!node) return;
    node.textContent = text;
    node.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.add('hidden'), 3400);
  }

  function burst(amount) {
    const node = document.getElementById('store-burst');
    if (!node) return;
    document.getElementById('burst-amount').textContent = `+${formatBucks(amount)}`;
    node.classList.remove('hidden', 'play');
    void node.offsetWidth;
    node.classList.add('play');
    clearTimeout(burstTimer);
    burstTimer = setTimeout(() => node.classList.add('hidden'), 2700);
  }

  function purchaseResult(res) {
    switch (res.status) {
      case 'granted':
        if (onPurchaseCue) onPurchaseCue('store');
        burst(res.amount);
        break;
      case 'cancelled':
        toast('PURCHASE CANCELLED — NOTHING WAS CHARGED');
        break;
      case 'pending':
        toast('PURCHASE PENDING — YOU WILL BE CREDITED WHEN APPLE CONFIRMS IT');
        break;
      case 'duplicate':
        toast('THAT PURCHASE IS ALREADY IN YOUR BALANCE');
        break;
      case 'unverified':
        toast('COULD NOT VERIFY THAT PURCHASE — NOTHING WAS ADDED');
        break;
      case 'busy':
        toast('ONE PURCHASE AT A TIME');
        break;
      case 'unavailable':
        toast('PURCHASES ARE ONLY AVAILABLE IN THE iOS APP');
        break;
      default:
        toast('THAT PURCHASE DID NOT GO THROUGH — NOTHING WAS CHARGED');
    }
  }

  async function confirmBuy() {
    const b = storeUI.bundle;
    const btn = document.getElementById('sheet-buy');
    if (!b || !purchases || !btn) return;
    btn.disabled = true;
    btn.textContent = 'WAITING FOR APP STORE…';
    const res = await purchases.purchase(b.id);
    btn.disabled = false;
    btn.textContent = `PAY ${priceOf(b)}`;
    closeSheet();
    purchaseResult(res);
  }

  async function restorePurchases() {
    const btn = document.getElementById('store-restore');
    if (!purchases || !btn) return;
    btn.disabled = true;
    btn.textContent = 'RESTORING…';
    const res = await purchases.restore();
    btn.disabled = false;
    btn.textContent = 'RESTORE PURCHASES';
    if (res.status === 'restored') {
      if (res.granted) burst(res.amount);
      else toast(res.duplicates ? 'EVERYTHING IS ALREADY RESTORED' : 'NO PURCHASES TO RESTORE');
    } else if (res.status === 'unavailable') {
      toast('RESTORE IS ONLY AVAILABLE IN THE iOS APP');
    } else if (res.status === 'busy') {
      toast('ONE THING AT A TIME');
    } else {
      toast('COULD NOT RESTORE PURCHASES');
    }
  }

  function bindStore() {
    const sheet = document.getElementById('store-sheet');
    if (sheet) {
      // a tap on the dimmed background cancels, like any store sheet
      sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
    }
    const cancel = document.getElementById('sheet-cancel');
    if (cancel) cancel.addEventListener('click', closeSheet);
    const buy = document.getElementById('sheet-buy');
    if (buy) buy.addEventListener('click', confirmBuy);
    const restore = document.getElementById('store-restore');
    if (restore) restore.addEventListener('click', restorePurchases);
  }

  /* ---------------------------------------------------------------- the shop */

  const SHOP_LEDE = {
    characters: 'Every flyer uses the same ragdoll and the same sling. A new flyer changes who is flying, not how far they go.',
    backdrops: 'The room behind your flyer in the Character Gallery. A room you buy hangs the moment you own it.',
    levels: 'Three places to throw a body around. Urban Jungle is included with the game and is free for good.',
  };

  const shopUI = { tab: 'characters', filter: 'all', pending: null, pendingPrice: 0, token: 0, busy: false, rig: null, thumbTimer: 0, painter: null };
  const SHOP_FILTERS = ['all', 'affordable', 'owned'];
  // Small, measured portrait cache: 200x240 PNG data URLs. The entry bound keeps
  // the working set tiny; the byte bound stops a handful of large stills from
  // holding more memory than a phone should spend on menu pictures.
  const SHOP_THUMB_LIMIT_ENTRIES = 12;
  const SHOP_THUMB_LIMIT_BYTES = 1400000;
  const shopThumbs = new Map();
  let shopThumbBytes = 0;
  const shopArtWaiting = new Set();
  const shopArtFailed = new Set();
  let shopArtVersion = null;

  function touchShopThumb(key) {
    if (!shopThumbs.has(key)) return;
    const value = shopThumbs.get(key);
    shopThumbs.delete(key);
    shopThumbs.set(key, value);
  }

  function clearShopThumbs() {
    shopThumbs.clear();
    shopThumbBytes = 0;
  }

  function deleteShopThumb(key) {
    if (!shopThumbs.has(key)) return;
    shopThumbBytes -= String(shopThumbs.get(key) || '').length;
    shopThumbs.delete(key);
    if (shopThumbBytes < 0) shopThumbBytes = 0;
  }

  function setShopThumb(key, url) {
    if (!key || !url) return;
    if (shopThumbs.has(key)) deleteShopThumb(key);
    shopThumbs.set(key, url);
    shopThumbBytes += String(url).length;
    while (shopThumbs.size > SHOP_THUMB_LIMIT_ENTRIES || shopThumbBytes > SHOP_THUMB_LIMIT_BYTES) {
      const oldest = shopThumbs.keys().next().value;
      if (oldest === undefined) break;
      deleteShopThumb(oldest);
    }
  }

  function shopPortraitCacheInfo() {
    return {
      count: shopThumbs.size,
      bytes: shopThumbBytes,
      limitEntries: SHOP_THUMB_LIMIT_ENTRIES,
      limitBytes: SHOP_THUMB_LIMIT_BYTES,
    };
  }

  /** Version every Store portrait key; a new art version invalidates old images. */
  function ensureShopArtVersion() {
    if (shopArtVersion === HERO_ART_VERSION) return;
    shopArtVersion = HERO_ART_VERSION;
    clearShopThumbs();
    shopArtFailed.clear();
    shopArtWaiting.clear();
  }

  function shopThumbKey(character) {
    return `${HERO_ART_VERSION}|${character.id}`;
  }

  function stopShopPreviews() {
    clearTimeout(shopUI.thumbTimer);
    shopUI.thumbTimer = 0;
    // Leaving the shelf stops portrait downloads that are no longer visible.
    cancelBackgroundSkinnedHeroes([]);
    if (shopLive) {
      try { shopLive.disconnect(); } catch (e) { /* already gone */ }
      shopLive = null;
    }
    if (shopUI.painter) {
      try { shopUI.painter.disconnect(); } catch (e) { /* already gone */ }
      shopUI.painter = null;
    }
  }

  /** Fetch a flyer portrait's GLB only when its card is actually drawn. */
  function requestShopArt(character, { force = false } = {}) {
    ensureShopArtVersion();
    const id = character.id;
    if (!force) {
      if (shopArtWaiting.has(id) || shopArtFailed.has(id)) return;
      // A cached hero still needs its menu prop before a V2 thumbnail renders.
      if (isSkinnedHeroReady(id) && (!isVolumeTwoFlyer(id) || isVolumeTwoPropReady(id))) return;
    } else {
      shopArtFailed.delete(id);
    }
    shopArtWaiting.add(id);
    const load = force ? retrySkinnedHero : preloadSkinnedHero;
    load(id, { priority: 1, background: true, preview: true }).then(() => {
      shopArtWaiting.delete(id);
      shopArtFailed.delete(id);
      deleteShopThumb(shopThumbKey(character));
      // Replace the waiting plate with the real skinned portrait.
      if (state.current !== 'store' || shopUI.tab !== 'characters') return;
      const slot = root.querySelector(`[data-thumb="${id}"]`);
      if (!slot) return;
      slot.classList.remove('has-art');
      const old = slot.querySelector('img');
      if (old) old.remove();
      drawThumb(slot);
    }).catch(() => {
      shopArtWaiting.delete(id);
      shopArtFailed.add(id);
      if (state.current !== 'store' || shopUI.tab !== 'characters') return;
      const slot = root.querySelector(`[data-thumb="${id}"]`);
      if (slot) drawThumb(slot);
    });
  }
  let shopReturn = 'title';
  let shopShortReturn = null;
  let shopSayTimer = 0;

  const putText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  /** The four facts one shelf card needs, whichever of the three shelves it is on. */
  function shopItemRecord(kind, id) {
    if (kind === 'characters') {
      const c = characterById(id);
      if (!c) return null;
      return {
        kind, id, name: c.name, price: c.free ? 0 : c.price,
        desc: c.quote || c.tagline || '', line: c.tagline || '',
        photo: '', tag: (RARITY[c.rarity] || RARITY.common).label,
      };
    }
    if (kind === 'backdrops') {
      const b = backdropById(id);
      if (!b) return null;
      return { kind, id, name: b.name, price: b.price, desc: b.blurb || '', line: b.blurb || '', photo: b.image, tag: '' };
    }
    if (kind === 'levels') {
      const p = levelProduct(id);
      if (!p) return null;
      return { kind, id, name: p.name, price: p.free ? 0 : p.price, desc: p.pitch || '', line: p.pitch || '', photo: p.photo, tag: p.tag };
    }
    return null;
  }

  function shopOwns(kind, id) {
    if (kind === 'characters') return roster.owns(id);
    if (kind === 'backdrops') return backdrops.owns(id);
    if (kind === 'levels') return levelAccess.owns(id);
    return false;
  }

  function shopSay(text) {
    const node = document.getElementById('shop-toast');
    if (!node) return;
    node.textContent = text;
    node.classList.remove('hidden');
    clearTimeout(shopSayTimer);
    shopSayTimer = setTimeout(() => node.classList.add('hidden'), 3400);
  }

  function paintShopCounts() {
    const ownedChars = CHARACTERS.filter((c) => roster.owns(c.id)).length;
    const ownedRooms = BACKDROPS.filter((b) => backdrops.owns(b.id)).length;
    const ownedLevels = LEVEL_PRODUCTS.filter((p) => levelAccess.owns(p.id)).length;
    putText('shop-count-characters', `${ownedChars} / ${CHARACTERS.length}`);
    putText('shop-count-backdrops', `${ownedRooms} / ${BACKDROPS.length}`);
    putText('shop-count-levels', `${ownedLevels} / ${LEVEL_PRODUCTS.length}`);
  }

  /**
   * Every flyer gets a room of their own rather than one shared plate: two hand
   * set shades and the light that pools at their feet, picked against the
   * costume they wear. No hash, so no two flyers can ever land on the same room.
   */
  const FLYER_ROOMS = {
    noah: ['#1b4650', '#08171c', '#59d6ff'],
    'chrome-reaper': ['#2f4753', '#0a1218', '#a8f4ff'],
    'marisol-vega': ['#5a0f18', '#1a0407', '#ffbe5c'],
    'vesper-hex': ['#2c1a4a', '#0a0614', '#c79bff'],
    'simone-sparks': ['#0d3f4a', '#041418', '#ffb347'],
    'dusty-drifter': ['#5a3a22', '#170d08', '#ffb26b'],
    'emerald-ace': ['#14453a', '#05130f', '#5dfcb7'],
    'viper-vale': ['#33471a', '#0d1405', '#b6ff5c'],
    'jungle-jinx': ['#17401f', '#06120a', '#7bf08a'],
    'jack-crash': ['#243a5c', '#0a0f1a', '#ff6b78'],
    'riot-rex': ['#4a2411', '#160a05', '#ff8a3d'],
    'crash-nurse': ['#1c3f45', '#07161a', '#7ff2e2'],
    'midnight-mercy': ['#2c2350', '#0b0918', '#b9a3ff'],
    bonehead: ['#46402f', '#14110b', '#ffe9a8'],
    'captain-catastrophe': ['#1a3352', '#060d18', '#6bc5ff'],
    'nine-to-five': ['#33303f', '#0e0d13', '#c3b8ff'],
    throttle: ['#4d1a1f', '#150507', '#ff5d6c'],
    castaway: ['#123f4a', '#04141a', '#7fe9ff'],
    'vacation-disaster': ['#4a2038', '#150711', '#ff77c8'],
  };
  const ROOM_FALLBACK = ['#253347', '#0b1016', '#8fd3ff'];

  function characterShopCard(c) {
    const owned = roster.owns(c.id);
    const equipped = roster.selected().id === c.id;
    const rarity = RARITY[c.rarity] || RARITY.common;
    const action = owned ? (equipped ? 'EQUIPPED' : 'EQUIP') : 'BUY';
    const price = c.free ? 0 : c.price;
    const balance = wallet.balance();
    const short = owned ? 0 : Math.max(0, price - balance);
    const affordable = !owned && short === 0;
    const stateCls = owned ? 'is-owned' : affordable ? 'is-affordable' : 'is-short';
    const state = owned
      ? (equipped ? 'IN THE SLING NOW' : 'READY TO EQUIP')
      : affordable ? (price > 0 ? 'AFFORDABLE NOW' : 'FREE · INCLUDED') : `NEED ${formatBucks(short)} MORE BUCKS`;
    const at = CHARACTERS.findIndex((x) => x.id === c.id);
    const [sky, deep, glow] = FLYER_ROOMS[c.id] || ROOM_FALLBACK;
    const wash = `--card-accent:${rarity.color};--art-a:${sky};--art-b:${deep};--art-glow:${glow};--accent-veil:${glow}2e`;
    return `<article class="shop-card is-flyer ${stateCls}${equipped ? ' is-on' : ''}" data-shop-kind="characters" data-shop-id="${c.id}" data-rarity="${c.rarity}" style="${wash}">
      <div class="shop-art" data-thumb="${c.id}">
        <span class="shop-art-fill" aria-hidden="true"></span>
        <span class="art-sky" aria-hidden="true"></span>
        <span class="art-spot" aria-hidden="true"></span>
        <span class="art-rim" aria-hidden="true"></span>
        <span class="art-floor" aria-hidden="true"></span>
        <span class="shop-rarity"><i aria-hidden="true"></i>${rarity.label}</span>
        ${owned ? `<span class="shop-flag${equipped ? ' is-equip' : ''}">${equipped ? 'EQUIPPED' : 'OWNED'}</span>` : ''}
        <span class="shop-card-no" aria-hidden="true">#${String(at < 0 ? 1 : at + 1).padStart(2, '0')}</span>
      </div>
      <div class="shop-card-body">
        <h3 class="shop-card-name">${c.name}</h3>
        <p class="shop-card-line">${c.tagline || ''}</p>
        <span class="shop-state ${stateCls}">${state}</span>
        <div class="shop-card-foot">
          <span class="shop-price" data-shop-price>${owned ? 'OWNED' : `<i class="note" aria-hidden="true"></i><b>${formatBucks(price)}</b><span>OUCH BUCKS</span>`}</span>
          <button class="shop-buy" type="button" data-shop-buy${owned && equipped ? ' disabled' : ''}>${action}</button>
        </div>
      </div>
    </article>`;
  }

  function backdropShopCard(b) {
    const owned = backdrops.owns(b.id);
    const hung = backdrops.chosen().id === b.id;
    const balance = wallet.balance();
    const short = owned ? 0 : Math.max(0, b.price - balance);
    const affordable = !owned && short === 0;
    const stateCls = owned ? 'is-owned' : affordable ? 'is-affordable' : 'is-short';
    const state = owned
      ? (hung ? 'HANGING NOW' : 'READY TO HANG')
      : affordable ? (b.price > 0 ? 'AFFORDABLE NOW' : 'FREE · INCLUDED') : `NEED ${formatBucks(short)} MORE BUCKS`;
    const at = BACKDROPS.findIndex((x) => x.id === b.id);
    return `<article class="shop-card is-room ${stateCls}${hung ? ' is-on' : ''}" data-shop-kind="backdrops" data-shop-id="${b.id}" style="--card-accent:${b.accent};--accent-veil:${b.accent}2e">
      <div class="shop-art is-photo">
        <img src="${b.image}" alt="${b.name}" loading="lazy" draggable="false">
        <span class="art-veil" aria-hidden="true"></span>
        <span class="art-frame" aria-hidden="true"></span>
        ${owned ? `<span class="shop-flag${hung ? ' is-equip' : ''}">${hung ? 'HANGING' : 'OWNED'}</span>` : ''}
      </div>
      <div class="shop-card-body">
        <span class="shop-card-kicker">BACKDROP ${String(at < 0 ? 1 : at + 1).padStart(2, '0')}</span>
        <h3 class="shop-card-name">${b.name}</h3>
        <p class="shop-card-line">${b.blurb}</p>
        <span class="shop-state ${stateCls}">${state}</span>
        <div class="shop-card-foot">
          <span class="shop-price" data-shop-price>${owned ? 'OWNED' : (b.price > 0 ? `<i class="note" aria-hidden="true"></i><b>${formatBucks(b.price)}</b><span>OUCH BUCKS</span>` : '<b>FREE</b>')}</span>
          <button class="shop-buy" type="button" data-shop-buy>${owned ? (hung ? 'HANGING' : 'HANG') : 'BUY'}</button>
        </div>
      </div>
    </article>`;
  }

  function levelShopCard(p) {
    const owned = levelAccess.owns(p.id);
    const test = !owned && levelAccess.testAccess(p.id);
    const price = p.free ? 0 : p.price;
    const balance = wallet.balance();
    const short = owned || test || p.free ? 0 : Math.max(0, price - balance);
    const affordable = !owned && !test && !p.free && short === 0;
    const stateCls = p.free ? 'is-free' : test ? 'is-test' : owned ? 'is-owned' : affordable ? 'is-affordable' : 'is-short';
    const state = p.free ? 'FREE FOREVER'
      : test ? 'TEST ACCESS · PLAY NOW'
        : owned ? 'READY TO PLAY'
          : affordable ? 'AFFORDABLE NOW'
            : `NEED ${formatBucks(short)} MORE BUCKS`;
    const at = LEVELS.findIndex((l) => l.id === p.id);
    const status = p.free ? 'FREE · INCLUDED' : owned ? 'OWNED' : test ? 'TEST ACCESS' : 'LOCKED';
    return `<article class="shop-card is-place ${stateCls}" data-shop-kind="levels" data-shop-id="${p.id}" style="--card-accent:${p.accent};--accent-veil:${p.accent}2e">
      <div class="shop-art is-photo is-place">
        <img src="${p.photo}" alt="${p.name}" loading="lazy" draggable="false">
        <span class="art-veil" aria-hidden="true"></span>
        <span class="art-frame" aria-hidden="true"></span>
        <span class="shop-level-no" aria-hidden="true">${String(at < 0 ? 0 : at + 1).padStart(2, '0')}</span>
        <span class="shop-flag${p.free ? ' is-free' : owned ? '' : test ? ' is-test' : ' is-lock'}">${status}</span>
      </div>
      <div class="shop-card-body">
        <span class="shop-card-kicker">LEVEL ${String(at < 0 ? 0 : at + 1).padStart(2, '0')} · ${p.tag}</span>
        <h3 class="shop-card-name">${p.name}</h3>
        <p class="shop-card-line">${p.pitch}</p>
        <span class="shop-state ${stateCls}">${state}</span>
        <div class="shop-card-foot">
          <span class="shop-price" data-shop-price>${p.free ? '<b>FREE</b>' : owned ? '<b>OWNED</b>' : `<i class="note" aria-hidden="true"></i><b>${formatBucks(p.price)}</b><span>OUCH BUCKS</span>`}</span>
          <button class="shop-buy" type="button" data-shop-buy>${owned || test ? 'PLAY' : 'BUY'}</button>
        </div>
      </div>
    </article>`;
  }

  /**
   * One shelf at a time. The cards are drawn from the same records the wallet
   * and the two shelves already keep, so what a card says and what a purchase
   * does can never disagree.
   */
  function renderShop(tab = shopUI.tab) {
    ensureShopArtVersion();
    shopUI.tab = SHOP_TABS.includes(tab) ? tab : 'characters';
    const screen = root.querySelector('.screen.store[data-screen="store"]');
    if (screen) screen.dataset.tab = shopUI.tab;
    for (const btn of root.querySelectorAll('[data-shop-tab]')) {
      const on = btn.dataset.shopTab === shopUI.tab;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    const lede = document.getElementById('shop-lede');
    if (lede) lede.textContent = SHOP_LEDE[shopUI.tab] || '';
    const grid = document.getElementById('shop-grid');
    if (!grid) return;
    grid.className = `shop-grid shop-${shopUI.tab}`;
    const all = tab === 'characters' ? CHARACTERS : tab === 'backdrops' ? BACKDROPS : LEVEL_PRODUCTS;
    const card = tab === 'characters' ? characterShopCard : tab === 'backdrops' ? backdropShopCard : levelShopCard;
    const filter = SHOP_FILTERS.includes(shopUI.filter) ? shopUI.filter : 'all';
    const balance = wallet.balance();
    // what can be acted on now: not owned, and inside the wallet. The chip that
    // filters to it carries the number, so a full shelf still says where to start
    // a level on test access is not for sale in this build, so it never lands
    // in the "you can buy" chip
    const onTest = (it) => tab === 'levels' && levelAccess.testAccess(it.id);
    const canBuy = all.filter((it) => !shopOwns(tab, it.id) && !onTest(it) && (it.free ? 0 : it.price) <= balance);
    for (const btn of root.querySelectorAll('[data-shop-filter]')) {
      const on = btn.dataset.shopFilter === filter;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    const buyChip = document.getElementById('shop-filter-buy');
    if (buyChip) buyChip.textContent = canBuy.length ? `YOU CAN BUY ${canBuy.length}` : 'YOU CAN BUY';
    const shown = filter === 'affordable'
      ? canBuy
      : filter === 'owned'
        ? all.filter((it) => shopOwns(tab, it.id))
        : all;
    grid.innerHTML = shown.length
      ? shown.map(card).join('')
      : `<p class="shop-empty">${filter === 'affordable'
        ? 'NOTHING IN THE WALLET YET — EARN OUCH BUCKS IN A RUN'
        : filter === 'owned'
          ? 'NOTHING OWNED ON THIS SHELF YET'
          : 'THIS SHELF IS EMPTY'}</p>`;
    paintShopCounts();
    paintWallet();
    if (tab === 'characters') {
      queueThumbs();
      watchShopLive();
    }
  }

  /**
   * The money changed somewhere else (a payout, another tab): the shelf is
   * rebuilt from the same records, with the scroll kept where the player left
   * it. One set of label rules, never two that can drift apart.
   */
  function refreshShop() {
    const screen = root.querySelector('.screen.store[data-screen="store"]');
    const top = screen ? screen.scrollTop : 0;
    renderShop();
    if (screen) screen.scrollTop = top;
  }

  function openShop(tab) {
    if (tab && SHOP_TABS.includes(tab)) shopUI.tab = tab;
    show('store');
  }

  const SHOP_KIND_LABEL = { characters: 'FLYER', backdrops: 'BACKDROP', levels: 'LEVEL' };

  /** The confirm card: artwork, type, what it costs, balance and what is left. */
  function syncShopSheet() {
    const pending = shopUI.pending;
    const item = pending ? shopItemRecord(pending.kind, pending.id) : null;
    const sheet = document.getElementById('shop-sheet');
    if (!item || !sheet) return;
    const balance = wallet.balance();
    const plan = purchaseState({ price: item.price, balance });
    const artNode = document.getElementById('shop-sheet-art');
    if (item.kind === 'characters') {
      const character = characterById(item.id);
      const art = character ? shopThumb(character) : '';
      if (!art && character) requestShopArt(character);
      else if (character && !isSkinnedHeroReady(character.id)) requestShopArt(character);
      if (artNode) {
        artNode.dataset.kind = item.kind;
        artNode.innerHTML = art
          ? `<img src="${art}" alt="${character.name}" data-art-version="${HERO_ART_VERSION}" data-model-id="${character.id}"${isSkinnedHeroReady(character.id) ? '' : ' data-cached="true"'}>`
          : '<span class="shop-art-wait">LOADING PORTRAIT</span>';
      }
    } else if (artNode) {
      artNode.dataset.kind = item.kind;
      artNode.innerHTML = item.photo ? `<img src="${item.photo}" alt="" data-backdrop-id="${item.kind === 'backdrops' ? item.id : ''}">` : '';
    }
    // a flyer brings their tier into the confirmation, so the sheet says how rare
    // the thing being bought is before the player taps; a room or a level has none
    const flyer = item.kind === 'characters' ? characterById(item.id) : null;
    const tier = flyer ? (RARITY[flyer.rarity] || RARITY.common) : null;
    if (tier) sheet.dataset.rarity = flyer.rarity;
    else delete sheet.dataset.rarity;
    const tierChip = document.getElementById('shop-sheet-rarity');
    if (tierChip) {
      tierChip.classList.toggle('hidden', !tier);
      if (tier) {
        tierChip.style.setProperty('--rarity', tier.color);
        const label = tierChip.querySelector('span');
        if (label) label.textContent = tier.label;
      }
    }
    sheet.dataset.state = plan.status === 'short' ? 'short' : 'ok';
    sheet.dataset.pending = item.id;
    sheet.dataset.pendingKind = item.kind;
    sheet.dataset.pendingPrice = String(shopUI.pendingPrice || item.price);
    putText('shop-sheet-kicker', plan.status === 'short' ? 'NOT ENOUGH OUCH BUCKS' : 'CONFIRM PURCHASE');
    putText('shop-sheet-kind', SHOP_KIND_LABEL[item.kind] || 'ITEM');
    putText('shop-sheet-title', item.name);
    putText('shop-sheet-desc', item.desc);
    putText('shop-sheet-price', formatBucks(item.price));
    putText('shop-sheet-balance', formatBucks(balance));
    const after = document.getElementById('shop-sheet-after');
    if (after) {
      after.textContent = `Remaining balance: ${formatBucks(Math.max(0, balance - item.price))} Ouch Bucks`;
      // a purchase that cannot happen has no "remaining": the exact shortfall says it
      after.classList.toggle('hidden', plan.status !== 'affordable');
    }
    const short = document.getElementById('shop-sheet-short');
    if (short) {
      short.textContent = plan.status === 'short'
        ? `Need ${formatBucks(plan.missing)} more Ouch Bucks`
        : '';
      short.classList.toggle('hidden', plan.status !== 'short');
    }
    const confirm = document.getElementById('shop-sheet-confirm');
    if (confirm) {
      confirm.disabled = shopUI.busy || plan.status !== 'affordable';
      confirm.classList.toggle('hidden', plan.status !== 'affordable');
      confirm.textContent = shopUI.busy ? 'CONFIRMING…' : 'CONFIRM PURCHASE';
      confirm.dataset.pending = item.id;
      confirm.dataset.pendingPrice = String(shopUI.pendingPrice || item.price);
    }
    const bucksBtn = document.getElementById('shop-sheet-bucks');
    if (bucksBtn) bucksBtn.classList.toggle('hidden', plan.status !== 'short');
    const earnBtn = document.getElementById('shop-sheet-earn');
    if (earnBtn) earnBtn.classList.toggle('hidden', plan.status !== 'short');
    decorateNotes(sheet);
  }

  function closeShopSheet({ focus = true } = {}) {
    shopUI.token += 1;
    shopUI.pending = null;
    shopUI.pendingPrice = 0;
    shopUI.busy = false;
    const sheet = document.getElementById('shop-sheet');
    closeModalLock(sheet);
    if (sheet) {
      sheet.classList.add('hidden');
      sheet.setAttribute('aria-hidden', 'true');
      delete sheet.dataset.pending;
      delete sheet.dataset.pendingKind;
      delete sheet.dataset.pendingPrice;
    }
    const confirm = document.getElementById('shop-sheet-confirm');
    if (confirm) {
      confirm.disabled = false;
      confirm.classList.remove('hidden');
      confirm.textContent = 'CONFIRM PURCHASE';
      delete confirm.dataset.pending;
      delete confirm.dataset.pendingPrice;
    }
    document.getElementById('shop-sheet-earn')?.classList.add('hidden');
    // A confirmation opened from an auditioned flyer card always returns to
    // that same card (cancel, shortfall, earn route or a finished purchase).
    const backToCard = state.current === 'store' && shopFlyerConfirm && !!shopFlyerId;
    shopFlyerConfirm = false;
    if (backToCard) {
      resumeShopFlyerCard(focus);
      return;
    }
    if (focus && state.current === 'store') {
      try { document.querySelector('#shop-grid [data-shop-kind]')?.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
    }
  }

  /** A card was tapped: use what is owned, ask before buying what is not. */
  function openShopItem(kind, id) {
    if (shopUI.busy || modalLock || state.current !== 'store') return;
    const item = shopItemRecord(kind, id);
    if (!item) return;
    // Phase 08: a flyer card opens into its audition preview first. Equip and
    // unlock live on that card's one action; nothing opens for a charge.
    if (kind === 'characters') {
      openShopFlyer(id);
      return;
    }
    // test access plays the level without a purchase: no sheet, no charge
    if (shopOwns(kind, id) || (kind === 'levels' && levelAccess.testAccess(id))) {
      shopUse(kind, id);
      return;
    }
    shopUI.pending = { kind, id };
    shopUI.pendingPrice = item.price;
    shopUI.token += 1;
    shopUI.busy = false;
    syncShopSheet();
    const sheet = document.getElementById('shop-sheet');
    if (sheet) {
      sheet.classList.remove('hidden');
      sheet.setAttribute('aria-hidden', 'false');
    }
    openModalLock(sheet, () => closeShopSheet());
    const confirm = document.getElementById('shop-sheet-confirm');
    if (confirm && !confirm.disabled) {
      try { confirm.focus({ preventScroll: true }); } catch (e) { confirm.focus(); }
    } else {
      (document.getElementById('shop-sheet-bucks') || document.getElementById('shop-sheet-cancel'))?.focus({ preventScroll: true });
    }
  }

  /** Equip a flyer, hang a room, or go and play a level that is already owned. */
  function shopUse(kind, id) {
    const item = shopItemRecord(kind, id);
    if (!item) return;
    if (kind === 'characters') {
      const res = roster.select(id);
      shopSay(res.ok ? `${item.name} EQUIPPED` : 'THAT FLYER IS LOCKED');
      refreshAfterEntitlementChange('characters', id, 'store');
      return;
    }
    if (kind === 'backdrops') {
      const res = backdrops.choose(id);
      shopSay(res.ok ? `${item.name} HUNG IN THE GALLERY` : 'THAT ROOM IS LOCKED');
      refreshAfterEntitlementChange('backdrops', id, 'store');
      return;
    }
    const at = LEVELS.findIndex((l) => l.id === id);
    if (at >= 0) levelState.index = at;
    beginLoading();
  }

  /**
   * One tap, one charge. A busy flag and a token hold while commit runs, the
   * item ID, price, ownership and funds are rechecked fresh against the catalog
   * and wallet, and every shelf refuses an item it already owns or cannot cover.
   */
  function confirmShopPurchase() {
    const pending = shopUI.pending;
    if (!pending || shopUI.busy) return;
    const sheet = document.getElementById('shop-sheet');
    const confirm = document.getElementById('shop-sheet-confirm');
    if (!sheet || sheet.classList.contains('hidden') || state.current !== 'store' || document.hidden) {
      closeShopSheet({ focus: false });
      return;
    }
    if (sheet.dataset.pending !== pending.id || sheet.dataset.pendingKind !== pending.kind
      || (confirm && (confirm.dataset.pending !== pending.id || confirm.disabled))) {
      closeShopSheet({ focus: false });
      return;
    }
    const item = shopItemRecord(pending.kind, pending.id);
    if (!item) {
      closeShopSheet({ focus: false });
      return;
    }
    if (shopOwns(pending.kind, pending.id)) {
      closeShopSheet({ focus: false });
      refreshAfterEntitlementChange(pending.kind, pending.id, 'store');
      shopSay('YOU ALREADY OWN THAT');
      return;
    }
    if (item.price !== shopUI.pendingPrice) {
      shopUI.pendingPrice = item.price;
      syncShopSheet();
      shopSay('PRICE CHANGED — CONFIRM AGAIN');
      return;
    }
    const balance = wallet.balance();
    if (balance < item.price) {
      const missing = item.price - balance;
      // Keep the card open on the real shortfall, with both earning routes.
      shopUI.pendingPrice = item.price;
      syncShopSheet();
      refreshAfterEntitlementChange(pending.kind, pending.id, 'store');
      syncShopSheet();
      shopSay(`NEED ${formatBucks(missing)} MORE OUCH BUCKS — NOTHING WAS CHARGED`);
      return;
    }
    shopUI.busy = true;
    const token = shopUI.token;
    if (confirm) {
      confirm.disabled = true;
      confirm.textContent = 'CONFIRMING…';
    }
    const sheetRef = sheet;
    if (sheetRef) sheetRef.dataset.pendingPrice = String(item.price);
    let res = { ok: false, reason: 'failed' };
    try {
      if (pending.kind === 'characters') res = roster.buy(pending.id);
      else if (pending.kind === 'backdrops') res = backdrops.buy(pending.id, wallet, { expectedPrice: item.price });
      else res = typeof levelAccess.buy === 'function' ? levelAccess.buy(pending.id) : { ok: false, reason: 'failed' };
    } catch (e) {
      res = { ok: false, reason: 'failed' };
    }
    if (token !== shopUI.token) return;
    shopUI.busy = false;
    if (confirm) confirm.textContent = 'CONFIRM PURCHASE';
    if (res.ok) {
      closeShopSheet({ focus: false });
      refreshAfterEntitlementChange(pending.kind, pending.id, 'store');
      recordPurchase(pending.kind, pending.id, item.name, res.spent ?? item.price, res.balance ?? wallet.balance(), 'store');
      shopSay(`${item.name} UNLOCKED — ${formatBucks(res.spent ?? item.price)} OUCH BUCKS SPENT`);
      return;
    }
    if (res.reason === 'price-changed') {
      const fresh = shopItemRecord(pending.kind, pending.id);
      if (fresh) shopUI.pendingPrice = fresh.price;
      syncShopSheet();
      shopSay('PRICE CHANGED — CONFIRM AGAIN');
      return;
    }
    closeShopSheet({ focus: false });
    refreshAfterEntitlementChange(pending.kind, pending.id, 'store');
    shopSay(res.reason === 'insufficient' ? 'NOT ENOUGH OUCH BUCKS — NOTHING WAS CHARGED'
      : res.reason === 'owned' ? 'YOU ALREADY OWN THAT'
        : res.reason === 'unsaved' ? 'COULD NOT SAVE — NOTHING WAS CHARGED'
          : 'PURCHASE FAILED — NOTHING WAS CHARGED');
  }

  /* ------------------------------------------- store flyer card (Phase 08)
     Opening a flyer card is an audition. One live full-body preview at a time
     exists only while this card is open: front-facing by default, manual drag
     to turn (no inertia, no auto-spin), one deliberate tap plays the flyer's
     own act and voice, and the arrows change the flyer. The preview itself can
     never spend, equip a locked flyer or change the equipped flyer; only the
     card's one action (after the confirmation card) does that. */

  let shopFlyerId = null;
  let shopFlyerIndex = 0;
  let shopFlyerSpin = 0;
  let shopFlyerPress = null;
  let shopFlyerLoop = 0;
  let shopFlyerRaf = 0;
  let shopFlyerLoopRunning = false;
  let shopFlyerPerfAt = 0;
  let shopFlyerLost = false;
  let shopFlyerToken = 0;
  let shopFlyerConfirm = false;
  let shopFlyerRig = null;
  const SHOP_FLYER_DRAG_PX = 10;
  const SHOP_FLYER_RAD_PER_PX = 0.012;
  const SHOP_FLYER_FACE_FRONT_EPS = 0.035;
  const SHOP_FLYER_STAGE_EXCLUDE = '#shop-flyer-close, #shop-flyer-face, #shop-flyer-prev, #shop-flyer-next, #shop-flyer-replay, button, a, input, textarea, select';

  function shopFlyerViewer() {
    if (shopFlyerRig !== null) return shopFlyerRig;
    try {
      const canvas = document.getElementById('shop-flyer-canvas');
      if (!canvas) return (shopFlyerRig = false);
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: !PREVIEW_MOBILE, alpha: true });
      initCharacterEnvironment(renderer);
      detectAtlasDevice(renderer, { mobile: isMobileDevice() });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      if (PREVIEW_MOBILE) renderer.setPixelRatio(previewPixelRatio());
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      const scene = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
      scene.add(new THREE.HemisphereLight(0xdfefff, 0x2a3038, 2.15));
      const key = new THREE.DirectionalLight(0xfff1dc, 3.4);
      key.position.set(2.4, 4.2, 3.6);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0x8fb6ff, 3.1);
      rim.position.set(-3.4, 2.8, -2.8);
      scene.add(rim);
      const kicker = new THREE.DirectionalLight(0xffb173, 1.5);
      kicker.position.set(2.8, 2.2, -2.6);
      scene.add(kicker);
      const fill = new THREE.DirectionalLight(0xcfe2ff, 0.55);
      fill.position.set(-1.8, 1.4, 3.0);
      scene.add(fill);
      // The viewer group owns the manual yaw; the actor always faces forward.
      const viewer = new THREE.Group();
      viewer.name = 'shop-flyer-model-viewer';
      scene.add(viewer);
      gfxRegisterScene('store-flyer', scene);
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        shopFlyerLost = true;
        if (shopFlyerRig && shopFlyerRig !== false) shopFlyerRig.lost = true;
        stopShopFlyerLoop();
        paintShopFlyerFallback();
      }, false);
      canvas.addEventListener('webglcontextrestored', () => {
        shopFlyerLost = false;
        if (shopFlyerRig && shopFlyerRig !== false) {
          shopFlyerRig.lost = false;
          shopFlyerRig.w = 0;
          shopFlyerRig.h = 0;
        }
        paintShopFlyerLoad('');
        if (state.current === 'store' && shopFlyerId && !shopFlyerConfirm) {
          frameShopFlyerModel();
          drawShopFlyer();
          startShopFlyerLoop();
        }
      }, false);
      shopFlyerRig = { renderer, scene, cam, canvas, viewer, model: null, lost: false, w: 0, h: 0 };
    } catch (e) {
      shopFlyerRig = false;
    }
    return shopFlyerRig;
  }

  function normalizeShopFlyerYaw(angle) {
    const tau = Math.PI * 2;
    let a = angle % tau;
    if (a > Math.PI) a -= tau;
    if (a < -Math.PI) a += tau;
    return a;
  }

  function paintShopFlyerFaceFront() {
    const btn = document.getElementById('shop-flyer-face');
    if (!btn) return;
    const show = state.current === 'store' && !!shopFlyerId && !shopFlyerConfirm
      && Math.abs(normalizeShopFlyerYaw(shopFlyerSpin)) > SHOP_FLYER_FACE_FRONT_EPS;
    btn.classList.toggle('hidden', !show);
  }

  function setShopFlyerSpin(value) {
    shopFlyerSpin = value;
    const view = shopFlyerRig;
    if (view && view !== false && view.viewer) {
      view.viewer.rotation.y = value;
      view.viewer.updateMatrixWorld(true);
    }
    paintShopFlyerFaceFront();
  }

  function paintShopFlyerLoad(text) {
    const pill = document.getElementById('shop-flyer-load');
    if (!pill) return;
    pill.textContent = text || '';
    pill.classList.toggle('hidden', !text);
  }

  function paintShopFlyerFallback() {
    const img = document.getElementById('shop-flyer-fallback');
    const c = shopFlyerId ? characterById(shopFlyerId) : null;
    if (!img) return;
    let url = '';
    if (c) { try { url = shopThumb(c) || ''; } catch (e) { url = ''; } }
    if (!url && c && isVolumeTwoFlyer(c.id)) url = volumeTwoPortraitUrl(c.id, HERO_ART_VERSION);
    if (url) {
      img.src = url;
      img.alt = c.name;
      img.classList.remove('hidden');
      paintShopFlyerLoad('');
    } else {
      img.classList.add('hidden');
      paintShopFlyerLoad('PREVIEW UNAVAILABLE — REOPEN THE CARD TO RETRY');
    }
  }

  function paintShopFlyerReplay(c) {
    const btn = document.getElementById('shop-flyer-replay');
    if (!btn) return;
    const show = !!(c && (hasPerformance(c.id) || isVolumeTwoFlyer(c.id)));
    btn.classList.toggle('hidden', !show);
    btn.disabled = !show;
    if (show) {
      btn.setAttribute('aria-label', `Replay ${c.name}'s performance`);
      btn.title = `Replay ${c.name}'s performance`;
    }
  }

  function sizeShopFlyer(view) {
    const rect = view.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (view.w === w && view.h === h) return;
    view.w = w;
    view.h = h;
    view.renderer.setSize(w, h, false);
    view.cam.aspect = w / h;
    view.cam.updateProjectionMatrix();
  }

  function frameShopFlyerModel() {
    const view = shopFlyerRig;
    const model = view && view !== false ? view.model : null;
    const cam = view && view !== false ? view.cam : null;
    if (!model || !cam) return;
    const cw = Math.max(1, view.canvas.clientWidth || 0);
    const ch = Math.max(1, view.canvas.clientHeight || 0);
    if (!cw || !ch) return;
    const fit = fitStanding(model, view, { usable: { x: 0, y: 0, w: cw, h: ch }, cw, ch, fov: cam.fov });
    cam.aspect = Math.max(0.1, cw / ch);
    cam.position.set(fit.lookX, fit.lookY, fit.dist);
    cam.lookAt(fit.lookX, fit.lookY, 0);
    cam.updateProjectionMatrix();
    view.fit = fit;
  }

  function drawShopFlyer() {
    const view = shopFlyerRig;
    if (!view || view === false || !view.model || shopFlyerLost) return;
    if (state.current !== 'store' || !shopFlyerId || shopFlyerConfirm) return;
    sizeShopFlyer(view);
    if (!view.w || !view.h) return;
    const now = performance.now();
    const perf = ensurePerformance(view.model);
    const v2 = volumeTwoPreviewFor(view.model);
    if (perf) {
      const dt = shopFlyerPerfAt ? Math.min(0.1, Math.max(0, (now - shopFlyerPerfAt) / 1000)) : 0;
      shopFlyerPerfAt = now;
      perf.update(dt, { reducedMotion: stillMotion(), paused: document.hidden });
    } else if (v2) {
      const dt = shopFlyerPerfAt ? Math.min(0.1, Math.max(0, (now - shopFlyerPerfAt) / 1000)) : 0;
      shopFlyerPerfAt = now;
      v2.tick(dt, { reducedMotion: stillMotion(), paused: document.hidden });
      view.model.position.set(0, 0.86, 0);
      view.model.rotation.set(0, 0, 0);
      view.model.scale.set(1, 1, 1);
    }
    view.viewer.rotation.y = shopFlyerSpin;
    view.renderer.render(view.scene, view.cam);
    if (!view.model.userData.skinned) paintShopFlyerFallback();
    else {
      const img = document.getElementById('shop-flyer-fallback');
      if (img && !img.classList.contains('hidden')) img.classList.add('hidden');
    }
  }

  function startShopFlyerLoop() {
    const view = shopFlyerRig;
    if (!view || view === false || !view.model || state.current !== 'store' || !shopFlyerId
      || shopFlyerConfirm || shopFlyerLost || document.hidden) {
      shopFlyerLoopRunning = false;
      return;
    }
    if (shopFlyerLoopRunning) return;
    shopFlyerLoopRunning = true;
    gfxMarkLoop('store-flyer', () => shopFlyerLoopRunning && state.current === 'store' && !!shopFlyerId
      && !shopFlyerConfirm && !shopFlyerLost && !document.hidden);
    let last = 0;
    const token = ++shopFlyerLoop;
    const loop = (now = 0) => {
      if (state.current !== 'store' || token !== shopFlyerLoop || !shopFlyerId || shopFlyerConfirm
        || shopFlyerLost || document.hidden) {
        if (token === shopFlyerLoop) shopFlyerLoopRunning = false;
        return;
      }
      if (now - last < 30) {
        shopFlyerRaf = requestAnimationFrame(loop);
        return;
      }
      last = now;
      // Manual rotation only: no auto-spin, no inertia and no drift.
      drawShopFlyer();
      shopFlyerRaf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(shopFlyerRaf);
    loop(performance.now());
  }

  function stopShopFlyerLoop() {
    shopFlyerLoop += 1;
    shopFlyerLoopRunning = false;
    cancelAnimationFrame(shopFlyerRaf);
    gfxMarkLoop('store-flyer', false);
  }

  function cancelShopFlyerPress() {
    if (!shopFlyerPress) return;
    const p = shopFlyerPress;
    shopFlyerPress = null;
    if (p.captureEl) {
      try { p.captureEl.releasePointerCapture(p.id); } catch (e) { /* capture already gone */ }
    }
    paintShopFlyerFaceFront();
  }

  function syncShopFlyer() {
    const c = shopFlyerId ? characterById(shopFlyerId) : null;
    if (!c) return;
    const card = document.getElementById('shop-flyer-card');
    const sheet = document.getElementById('shop-flyer');
    const rarity = RARITY[c.rarity] || RARITY.common;
    const owned = roster.owns(c.id);
    const equipped = roster.selected().id === c.id;
    const price = c.free ? 0 : c.price;
    const balance = wallet.balance();
    const short = owned ? 0 : Math.max(0, price - balance);
    if (sheet) sheet.dataset.rarity = c.rarity;
    if (card) {
      card.dataset.rarity = c.rarity;
      card.style.setProperty('--rarity', rarity.color);
      card.style.setProperty('--card-accent', rarity.color);
    }
    const chip = document.getElementById('shop-flyer-rarity');
    if (chip) {
      chip.style.setProperty('--rarity', rarity.color);
      const label = chip.querySelector('span');
      if (label) label.textContent = rarity.label;
    }
    putText('shop-flyer-count', `${shopFlyerIndex + 1} / ${CHARACTERS.length}`);
    putText('shop-flyer-name', c.name);
    putText('shop-flyer-quote', `“${c.quote || c.tagline || ''}”`);
    const priceNode = document.getElementById('shop-flyer-price');
    if (priceNode) {
      priceNode.innerHTML = price > 0
        ? `<i class="note" aria-hidden="true"></i><b>${formatBucks(price)}</b><span>OUCH BUCKS</span>`
        : '<b>FREE</b><span>STARTER FLYER</span>';
    }
    putText('shop-flyer-state', owned ? (equipped ? 'EQUIPPED' : 'OWNED') : 'LOCKED');
    const shortEl = document.getElementById('shop-flyer-short');
    if (shortEl) {
      shortEl.textContent = short > 0
        ? `You have ${formatBucks(balance)} Ouch Bucks — need ${formatBucks(short)} more.`
        : '';
      shortEl.classList.toggle('hidden', short <= 0);
    }
    const action = document.getElementById('shop-flyer-action');
    if (action) {
      action.classList.remove('is-owned', 'is-locked', 'is-short', 'is-equipped');
      action.disabled = false;
      if (equipped) {
        action.textContent = 'EQUIPPED';
        action.disabled = true;
        action.classList.add('is-equipped');
        action.setAttribute('aria-label', `${c.name} is equipped`);
      } else if (owned) {
        action.textContent = 'EQUIP';
        action.classList.add('is-owned');
        action.setAttribute('aria-label', `Equip ${c.name}`);
      } else if (short > 0) {
        action.textContent = `NEED ${formatBucks(short)} MORE`;
        action.classList.add('is-short');
        action.setAttribute('aria-label', `Need ${formatBucks(short)} more Ouch Bucks for ${c.name}. See ways to earn.`);
      } else {
        action.textContent = `UNLOCK FOR ${formatBucks(price)} OUCH BUCKS`;
        action.classList.add('is-locked');
        action.setAttribute('aria-label', `Unlock ${c.name} for ${formatBucks(price)} Ouch Bucks`);
      }
    }
    const n = CHARACTERS.length;
    const before = CHARACTERS[(shopFlyerIndex - 1 + n) % n];
    const after = CHARACTERS[(shopFlyerIndex + 1) % n];
    document.getElementById('shop-flyer-prev')?.setAttribute('aria-label', `Previous flyer: ${before.name}`);
    document.getElementById('shop-flyer-next')?.setAttribute('aria-label', `Next flyer: ${after.name}`);
    paintShopFlyerReplay(c);
    paintShopFlyerFaceFront();
  }

  /** Swap the live actor and card details to another flyer, facing front. */
  function showShopFlyer(id) {
    const character = characterById(id);
    if (!character) return false;
    const index = CHARACTERS.findIndex((c) => c.id === id);
    shopFlyerId = id;
    shopFlyerIndex = index < 0 ? 0 : index;
    cancelShopFlyerPress();
    const request = ++shopFlyerToken;
    const view = shopFlyerViewer();
    if (view && view !== false && view.model) {
      if (view.model.userData.performance) view.model.userData.performance.dispose();
      view.viewer.remove(view.model);
      disposeCharacterVisual(view.model);
      view.model = null;
    }
    shopFlyerPerfAt = 0;
    setShopFlyerSpin(0);
    const fallback = document.getElementById('shop-flyer-fallback');
    if (fallback && isSkinnedHeroReady(character.id)) fallback.classList.add('hidden');
    paintShopFlyerLoad('');
    if (!view || view === false) {
      paintShopFlyerFallback();
      return true;
    }
    shopFlyerLost = false;
    let model = null;
    try {
      model = makeModel(getParts(), character);
    } catch (e) {
      model = null;
    }
    if (!model) {
      paintShopFlyerFallback();
      return true;
    }
    model.rotation.set(0, 0, 0);
    view.viewer.add(model);
    view.model = model;
    view.w = 0;
    view.h = 0;
    ensurePerformance(model);
    {
      const v2Preview = volumeTwoPreviewFor(model);
      if (v2Preview) v2Preview.perform();
    }
    if (!isSkinnedHeroReady(character.id)) {
      paintShopFlyerLoad('LOADING FULL PREVIEW…');
      preloadSkinnedHero(character.id, { priority: 0, preview: true }).then(() => {
        if (request !== shopFlyerToken || state.current !== 'store' || shopFlyerId !== character.id) return;
        const v = shopFlyerRig;
        if (!v || v === false || !v.model || v.model.userData.flyerId !== character.id || v.model.userData.skinned) return;
        let next = null;
        try { next = makeModel(getParts(), character); } catch (e) { next = null; }
        if (!next || !next.userData.skinned) {
          if (next) disposeCharacterVisual(next);
          paintShopFlyerLoad('');
          paintShopFlyerFallback();
          return;
        }
        const old = v.model;
        next.position.copy(old.position);
        old.rotation.set(0, 0, 0);
        next.rotation.copy(old.rotation);
        next.scale.copy(old.scale);
        next.userData.frontYaw = old.userData.frontYaw;
        v.viewer.add(next);
        v.viewer.remove(old);
        v.model = next;
        disposeCharacterVisual(old);
        ensurePerformance(next);
        {
          const swappedV2 = volumeTwoPreviewFor(next);
          if (swappedV2) swappedV2.perform();
        }
        paintShopFlyerLoad('');
        paintShopFlyerReplay(character);
        frameShopFlyerModel();
        drawShopFlyer();
      }).catch(() => {
        if (request !== shopFlyerToken || shopFlyerId !== character.id) return;
        paintShopFlyerLoad('');
        paintShopFlyerFallback();
      });
    }
    const ids = CHARACTERS.map((c) => c.id);
    const n = ids.length;
    cancelBackgroundSkinnedHeroes(n > 1 ? [character.id, ids[(shopFlyerIndex - 1 + n) % n], ids[(shopFlyerIndex + 1) % n]] : [character.id]);
    preloadAdjacentSkinnedHeroes(ids, shopFlyerIndex, { priority: 2, maxBackground: 1 });
    requestAnimationFrame(() => {
      if (state.current !== 'store' || shopFlyerId !== character.id || shopFlyerConfirm) return;
      frameShopFlyerModel();
      drawShopFlyer();
      startShopFlyerLoop();
    });
    return true;
  }

  function stepShopFlyer(delta) {
    if (state.current !== 'store' || !shopFlyerId || shopFlyerConfirm || shopUI.busy) return;
    const n = CHARACTERS.length;
    const next = CHARACTERS[((shopFlyerIndex + delta) % n + n) % n];
    if (!next || next.id === shopFlyerId) return;
    showShopFlyer(next.id);
    syncShopFlyer();
  }

  /** A deliberate tap (or REPLAY PERFORMANCE) plays the act and its voice. */
  function playShopFlyerTap(source = 'shop-tap') {
    const c = shopFlyerId ? characterById(shopFlyerId) : null;
    const view = shopFlyerRig;
    if (!c || !view || view === false || !view.model || state.current !== 'store' || shopFlyerConfirm) return false;
    const perf = ensurePerformance(view.model);
    if (perf) {
      const started = source === 'shop-flyer-replay' ? perf.replay(source) : perf.play(source);
      if (started) drawShopFlyer();
      return started;
    }
    if (volumeTwoPreviewFor(view.model)) {
      const started = startVolumeTwoAct(view.model, source);
      if (started) {
        playFlyerCue(c, source);
        drawShopFlyer();
      }
      return started;
    }
    playFlyerCue(c, source);
    return true;
  }

  function resumeShopFlyerCard(focus = true) {
    if (state.current !== 'store' || !shopFlyerId) return false;
    const sheet = document.getElementById('shop-flyer');
    const c = characterById(shopFlyerId);
    if (!sheet || !c) return false;
    shopFlyerConfirm = false;
    syncShopFlyer();
    sheet.classList.remove('hidden');
    sheet.setAttribute('aria-hidden', 'false');
    openModalLock(sheet, () => { if (shopFlyerConfirm) return; closeShopFlyer(); });
    shopFlyerPerfAt = 0;
    const view = shopFlyerRig;
    if (view && view !== false) { view.w = 0; view.h = 0; }
    requestAnimationFrame(() => {
      if (state.current !== 'store' || !shopFlyerId || shopFlyerConfirm) return;
      frameShopFlyerModel();
      drawShopFlyer();
      startShopFlyerLoop();
    });
    if (focus) {
      const action = document.getElementById('shop-flyer-action');
      const btn = action && !action.disabled ? action : document.getElementById('shop-flyer-close');
      try { btn?.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
    }
    return true;
  }

  function openShopFlyer(id, opts = {}) {
    if (state.current !== 'store' || modalLock || shopUI.busy) return false;
    const c = characterById(id);
    const sheet = document.getElementById('shop-flyer');
    if (!c || !sheet) return false;
    if (shopFlyerId) closeShopFlyer({ focus: false });
    // Show the sheet first so the live canvas has its real layout size.
    shopFlyerConfirm = false;
    sheet.classList.remove('hidden');
    sheet.setAttribute('aria-hidden', 'false');
    showShopFlyer(c.id);
    syncShopFlyer();
    openModalLock(sheet, () => { if (shopFlyerConfirm) return; closeShopFlyer(); });
    if (opts.focus !== false) {
      const action = document.getElementById('shop-flyer-action');
      const btn = action && !action.disabled ? action : document.getElementById('shop-flyer-close');
      try { btn?.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
    }
    return true;
  }

  function closeShopFlyer({ focus = true } = {}) {
    if (!shopFlyerId && !shopFlyerConfirm) return;
    const id = shopFlyerId;
    shopFlyerToken += 1;
    shopFlyerId = null;
    shopFlyerConfirm = false;
    cancelShopFlyerPress();
    stopShopFlyerLoop();
    cancelBackgroundSkinnedHeroes([]);
    const sheet = document.getElementById('shop-flyer');
    if (sheet) {
      closeModalLock(sheet);
      sheet.classList.add('hidden');
      sheet.setAttribute('aria-hidden', 'true');
    }
    const view = shopFlyerRig;
    if (view && view !== false && view.model) {
      if (view.model.userData.performance) view.model.userData.performance.dispose();
      view.viewer.remove(view.model);
      disposeCharacterVisual(view.model);
      view.model = null;
    }
    if (view && view !== false && view.viewer) view.viewer.rotation.y = 0;
    shopFlyerSpin = 0;
    paintShopFlyerFaceFront();
    paintShopFlyerLoad('');
    if (focus && state.current === 'store') {
      const card = id ? root.querySelector(`.shop-card[data-shop-id="${id}"]`) : null;
      const target = card ? (card.querySelector('.shop-buy') || card) : null;
      try { target?.focus({ preventScroll: true }); } catch (e) { /* no focus */ }
      if (shopUI.tab === 'characters') queueThumbs();
    } else if (state.current === 'store' && shopUI.tab === 'characters') {
      queueThumbs();
    }
  }

  /** The card's one action: Equip, or open the confirmation for an unlock. */
  function shopFlyerAction() {
    if (state.current !== 'store' || !shopFlyerId || shopFlyerConfirm || shopUI.busy) return;
    const c = characterById(shopFlyerId);
    if (!c) return;
    if (roster.owns(c.id)) {
      if (roster.selected().id === c.id) return;
      const res = roster.select(c.id);
      shopSay(res && res.ok ? `${c.name} EQUIPPED` : 'COULD NOT SAVE — TRY AGAIN');
      refreshAfterEntitlementChange('characters', c.id, 'store');
      syncShopFlyer();
      return;
    }
    const sheet = document.getElementById('shop-flyer');
    if (!sheet || (modalLock && modalLock.dialog !== sheet)) return;
    const item = shopItemRecord('characters', c.id);
    if (!item) return;
    shopUI.pending = { kind: 'characters', id: c.id };
    shopUI.pendingPrice = item.price;
    shopUI.token += 1;
    shopUI.busy = false;
    // Pause the live preview while the confirmation covers the card so only
    // one 3D preview ever runs, and keep the audition underneath for Return.
    shopFlyerConfirm = true;
    cancelShopFlyerPress();
    stopShopFlyerLoop();
    sheet.classList.add('hidden');
    sheet.setAttribute('aria-hidden', 'true');
    syncShopSheet();
    const confirmSheet = document.getElementById('shop-sheet');
    if (!confirmSheet) return;
    confirmSheet.classList.remove('hidden');
    confirmSheet.setAttribute('aria-hidden', 'false');
    openModalLock(confirmSheet, () => closeShopSheet());
    const short = wallet.balance() < item.price;
    const confirm = document.getElementById('shop-sheet-confirm');
    if (short) {
      (document.getElementById('shop-sheet-bucks') || document.getElementById('shop-sheet-cancel'))?.focus({ preventScroll: true });
    } else if (confirm && !confirm.disabled) {
      try { confirm.focus({ preventScroll: true }); } catch (e) { confirm.focus(); }
    } else {
      document.getElementById('shop-sheet-cancel')?.focus({ preventScroll: true });
    }
  }

  function bindShopFlyerInput() {
    const sheet = document.getElementById('shop-flyer');
    const stage = document.getElementById('shop-flyer-stage');
    if (!sheet || !stage) return;
    const isExcluded = (target) => !!(target && typeof target.closest === 'function' && target.closest(SHOP_FLYER_STAGE_EXCLUDE));
    const cancelActForMove = () => {
      const view = shopFlyerRig;
      const perf = view && view !== false && view.model && view.model.userData.performance;
      if (perf && perf.isPlaying()) perf.cancel('shop-flyer-drag');
    };
    const endPress = (e, cancelled) => {
      if (!shopFlyerPress || (e && e.pointerId !== shopFlyerPress.id)) return;
      const p = shopFlyerPress;
      shopFlyerPress = null;
      if (p.captureEl) {
        try { p.captureEl.releasePointerCapture(p.id); } catch (err) { /* capture already gone */ }
      }
      if (cancelled) { paintShopFlyerFaceFront(); return; }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      const dist = Math.hypot(dx, dy);
      if (p.intent === 'rotate') {
        const rem = e.clientX - p.lastX;
        if (rem) setShopFlyerSpin(shopFlyerSpin + rem * SHOP_FLYER_RAD_PER_PX);
        paintShopFlyerFaceFront();
        drawShopFlyer();
        return;
      }
      if (p.intent === 'ignore') return;
      // A fast pointerup with no pointermove still counts as a drag, never a tap.
      if (dist > SHOP_FLYER_DRAG_PX) {
        cancelActForMove();
        if (Math.abs(dx) >= Math.abs(dy)) {
          const over = dx - Math.sign(dx) * SHOP_FLYER_DRAG_PX;
          if (over) {
            setShopFlyerSpin(shopFlyerSpin + over * SHOP_FLYER_RAD_PER_PX);
            drawShopFlyer();
          }
        }
        return;
      }
      // A deliberate tap on the model plays her act and voice. It can never buy.
      playShopFlyerTap('shop-tap');
    };
    stage.addEventListener('pointerdown', (e) => {
      if (state.current !== 'store' || !shopFlyerId || shopFlyerConfirm) return;
      if (shopFlyerPress) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (isExcluded(e.target)) return;
      shopFlyerPress = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        lastX: e.clientX,
        intent: 'press',
        captureEl: stage,
      };
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
    });
    stage.addEventListener('pointermove', (e) => {
      if (!shopFlyerPress || e.pointerId !== shopFlyerPress.id) return;
      const p = shopFlyerPress;
      const totalX = e.clientX - p.x;
      const totalY = e.clientY - p.y;
      if (p.intent === 'press') {
        if (Math.hypot(totalX, totalY) <= SHOP_FLYER_DRAG_PX) return;
        cancelActForMove();
        if (Math.abs(totalX) >= Math.abs(totalY)) {
          p.intent = 'rotate';
          p.lastX = e.clientX;
          const over = totalX - Math.sign(totalX) * SHOP_FLYER_DRAG_PX;
          if (over) setShopFlyerSpin(shopFlyerSpin + over * SHOP_FLYER_RAD_PER_PX);
          drawShopFlyer();
        } else {
          p.intent = 'ignore';
        }
        return;
      }
      if (p.intent !== 'rotate') return;
      const dx = e.clientX - p.lastX;
      p.lastX = e.clientX;
      if (!dx) return;
      setShopFlyerSpin(shopFlyerSpin + dx * SHOP_FLYER_RAD_PER_PX);
      drawShopFlyer();
    });
    stage.addEventListener('pointerup', (e) => endPress(e, false));
    stage.addEventListener('pointercancel', (e) => endPress(e, true));
    stage.addEventListener('lostpointercapture', (e) => {
      if (shopFlyerPress && shopFlyerPress.id === e.pointerId) cancelShopFlyerPress();
    });
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet && state.current === 'store') closeShopFlyer();
    });
    // Arrow keys change the flyer only while the card is open and a confirm
    // card is not above it; Escape is handled by the modal lock.
    sheet.addEventListener('keydown', (e) => {
      if (state.current !== 'store' || !shopFlyerId || shopFlyerConfirm) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); stepShopFlyer(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stepShopFlyer(-1); }
    });
    const refit = () => {
      cancelShopFlyerPress();
      if (state.current !== 'store' || !shopFlyerId || shopFlyerConfirm) return;
      const view = shopFlyerRig;
      if (view && view !== false) { view.w = 0; view.h = 0; }
      requestAnimationFrame(() => {
        if (state.current !== 'store' || !shopFlyerId || shopFlyerConfirm) return;
        frameShopFlyerModel();
        drawShopFlyer();
      });
    };
    gfxListen('store-flyer', window, 'resize', refit);
    gfxListen('store-flyer', window, 'orientationchange', () => setTimeout(refit, 80));
    if (window.visualViewport) gfxListen('store-flyer', window.visualViewport, 'resize', refit);
    gfxListen('store-flyer', window, 'blur', () => cancelShopFlyerPress());
    gfxListen('store-flyer', window, 'pagehide', () => cancelShopFlyerPress());
    // Leaving the app cancels any unconfirmed purchase and stops the preview.
    gfxListen('store-flyer', document, 'visibilitychange', () => {
      if (document.hidden) {
        cancelShopFlyerPress();
        stopShopFlyerLoop();
        if (shopFlyerConfirm) closeShopSheet({ focus: false });
      } else if (state.current === 'store' && shopFlyerId && !shopFlyerConfirm) {
        shopFlyerPerfAt = 0;
        startShopFlyerLoop();
      }
    });
  }

  /* The store's flyer artwork: the real model, drawn once per flyer into a small
     canvas and kept as a picture. One spare renderer, nineteen stills, nothing
     downloaded and nothing spinning behind a scrolling list. */

  function shopRig() {
    if (shopUI.rig !== null) return shopUI.rig;
    try {
      const canvas = document.createElement('canvas');
      // 4:5 bust portrait, rendered sharp enough for a 2x phone card.
      canvas.width = 320;
      canvas.height = 400;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: !PREVIEW_MOBILE, alpha: true, preserveDrawingBuffer: true });
      initCharacterEnvironment(renderer);
      detectAtlasDevice(renderer, { mobile: isMobileDevice() });
      renderer.setPixelRatio(1);
      renderer.setSize(320, 400, false);
      const scene = new THREE.Scene();
      const cam = new THREE.PerspectiveCamera(30, 320 / 400, 0.1, 20);
      scene.add(new THREE.HemisphereLight(0xdfefff, 0x2a3038, 2.5));
      const key = new THREE.DirectionalLight(0xfff4e2, 2.8);
      key.position.set(2.5, 4.5, 3.4);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0x8fb6ff, 1.9);
      rim.position.set(-3.2, 2.4, -2.6);
      scene.add(rim);
      shopUI.rig = { renderer, scene, cam, canvas, lost: false, restorePending: false };
      gfxRegisterScene('store-portrait', scene);
      gfxRegisterContext('store-portrait', {
        canvas,
        renderer,
        kind: 'portrait',
        active: () => state.current === 'store' && !document.hidden && !shopUI.rig.lost,
        route: () => `${window.location.pathname}${window.location.search}`,
        onLost: () => handleShopRigLost(),
        onRestored: () => handleShopRigRestored(),
      });
    } catch (e) {
      // no second GL context on this device: the cards keep their colour plate
      shopUI.rig = false;
    }
    return shopUI.rig;
  }

  function refreshShopPortraitSlots() {
    if (state.current !== 'store' || shopUI.tab !== 'characters') return;
    for (const slot of root.querySelectorAll('[data-thumb]')) {
      if (slot.querySelector('img')) continue;
      drawThumb(slot);
    }
  }

  function handleShopRigLost() {
    if (shopUI.rig && shopUI.rig !== false) {
      shopUI.rig.lost = true;
      shopUI.rig.restorePending = false;
    }
    gfxTrace('portrait-rig-suspended', { cached: shopThumbs.size });
    // Pictures already in the cache stay on the shelf; missing ones get their
    // own Retry instead of a blank plate.
    refreshShopPortraitSlots();
  }

  function handleShopRigRestored() {
    if (shopUI.rig && shopUI.rig !== false) {
      shopUI.rig.lost = false;
      shopUI.rig.restorePending = true;
    }
    gfxTrace('portrait-rig-restored', { cached: shopThumbs.size });
    refreshShopPortraitSlots();
  }

  function shopThumb(character) {
    if (!character) return '';
    ensureShopArtVersion();
    const key = shopThumbKey(character);
    // A real rendered thumbnail stays usable while its skinned model reloads.
    if (shopThumbs.has(key)) {
      touchShopThumb(key);
      return shopThumbs.get(key);
    }
    // Only a real skinned portrait is cached. The old builder is never shown
    // as a finished Store thumbnail. A V2 flyer waits for its menu prop so the
    // cached thumbnail matches the live preview.
    if (!isSkinnedHeroReady(character.id)) return '';
    if (isVolumeTwoFlyer(character.id) && !isVolumeTwoPropReady(character.id)) return '';
    const rig = shopRig();
    if (!rig || rig.lost) return '';
    let url = '';
    let model = null;
    try {
      model = makeModel(getParts(), character);
      if (!model.userData.skinned) throw new Error('not a skinned portrait');
      // A bold three-quarter bust from the real model: the head, shoulders and
      // chest fill the card, turned a little so it reads as a portrait rather
      // than a passport photo. The same picture is used on the shelf and in
      // the confirmation card.
      model.rotation.y = 0.42;
      rig.scene.add(model);
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const centre = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(centre);
      const height = Math.max(size.y, 0.6);
      const bustH = height * 0.5;
      const bustY = centre.y + height * 0.27;
      const dist = (bustH / 0.98) / (2 * Math.tan((rig.cam.fov * Math.PI) / 360));
      rig.cam.position.set(centre.x, bustY, centre.z + dist);
      rig.cam.lookAt(centre.x, bustY, centre.z);
      rig.cam.updateProjectionMatrix();
      rig.renderer.render(rig.scene, rig.cam);
      gfxNoteFrame('store-portrait');
      if (rig.restorePending) {
        rig.restorePending = false;
        gfxConfirmFrame('store-portrait');
      }
      url = rig.canvas.toDataURL('image/png');
    } catch (e) {
      url = '';
    }
    if (model) {
      try { rig.scene.remove(model); } catch (e) { /* already detached */ }
      disposeCharacterVisual(model);
    }
    if (url) setShopThumb(key, url);
    return url;
  }

  function setShopSlotState(slot, status, character) {
    slot.classList.toggle('is-waiting', status === 'waiting');
    slot.classList.toggle('is-failed', status === 'failed');
    let wait = slot.querySelector('.shop-art-wait');
    let retry = slot.querySelector('.shop-art-retry');
    if (status === 'waiting' || status === 'failed') {
      if (!wait) {
        wait = document.createElement('span');
        wait.className = 'shop-art-wait';
        wait.setAttribute('aria-hidden', 'true');
        slot.appendChild(wait);
      }
      wait.textContent = status === 'waiting' ? 'LOADING PORTRAIT' : 'PORTRAIT UNAVAILABLE';
      if (status === 'failed') {
        if (!retry) {
          retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'shop-art-retry';
          slot.appendChild(retry);
        }
        retry.dataset.retryThumb = character.id;
        retry.textContent = 'RETRY';
        retry.setAttribute('aria-label', `Retry portrait for ${character.name}`);
      } else if (retry) {
        retry.remove();
      }
    } else {
      if (wait) wait.remove();
      if (retry) retry.remove();
    }
  }

  /**
   * The portraits arrive after the shelf has painted, and only for cards the
   * player can actually see. A card shows a quiet loading plate until its real
   * skinned portrait is ready; a failure gets a small retry button.
   */
  function drawThumb(slot) {
    if (!slot) return;
    ensureShopArtVersion();
    const c = characterById(slot.dataset.thumb);
    if (!c) return;
    const version = String(HERO_ART_VERSION);
    const existing = slot.querySelector('img');
    if (existing && existing.dataset.artVersion !== version) {
      existing.remove();
      slot.classList.remove('has-art');
    }
    const put = (url, cached) => {
      setShopSlotState(slot, 'ready', c);
      const img = slot.querySelector('img') || document.createElement('img');
      img.src = url;
      img.alt = c.name;
      img.draggable = false;
      img.dataset.artVersion = version;
      img.dataset.modelId = c.id;
      img.dataset.modelKind = 'skinned';
      if (cached) img.dataset.cached = 'true';
      else delete img.dataset.cached;
      slot.prepend(img);
      slot.classList.add('has-art');
    };
    if (!isSkinnedHeroReady(c.id)) {
      if (slot.querySelector(`img[data-art-version="${version}"]`) && slot.querySelector('img[data-art-cached]')) {
        requestShopArt(c);
        return;
      }
      const cached = shopThumb(c);
      if (cached) {
        // Show the real cached portrait straight away while the model reloads.
        put(cached, true);
        requestShopArt(c);
        return;
      }
      if (isVolumeTwoFlyer(c.id)) {
        // The supplied transparent WebP holds the card while the GLB loads.
        // It is marked as a placeholder so the real skinned portrait replaces
        // it once ready, and it never enters the skinned portrait cache.
        const fallback = slot.querySelector('img');
        if (!fallback || fallback.dataset.modelKind !== 'portrait' || fallback.dataset.artVersion !== version) {
          const img = fallback || document.createElement('img');
          img.src = volumeTwoPortraitUrl(c.id, version);
          img.alt = c.name;
          img.draggable = false;
          img.dataset.artVersion = version;
          img.dataset.modelId = c.id;
          img.dataset.modelKind = 'portrait';
          delete img.dataset.cached;
          slot.prepend(img);
          slot.classList.add('has-art');
        }
        const failed = shopArtFailed.has(c.id);
        setShopSlotState(slot, failed ? 'failed' : 'waiting', c);
        if (!failed) requestShopArt(c);
        return;
      }
      const failed = shopArtFailed.has(c.id);
      setShopSlotState(slot, failed ? 'failed' : 'waiting', c);
      if (!failed) requestShopArt(c);
      return;
    }
    if (slot.classList.contains('has-art') && slot.querySelector(`img[data-art-version="${version}"]:not([data-model-kind="portrait"])`)) return;
    const url = shopThumb(c);
    if (!url) {
      if (isVolumeTwoFlyer(c.id) && isSkinnedHeroReady(c.id) && !isVolumeTwoPropReady(c.id)) {
        setShopSlotState(slot, 'waiting', c);
        requestShopArt(c);
        return;
      }
      const unavailable = shopUI.rig === false || !!(shopUI.rig && shopUI.rig.lost);
      setShopSlotState(slot, unavailable ? 'failed' : 'waiting', c);
      return;
    }
    put(url, false);
  }

  /* a flyer only breathes while their card is on screen: the same rule the
     legend shelf uses, so a long shelf never runs a hundred animations */
  let shopLive = null;
  function watchShopLive() {
    if (shopLive) {
      try { shopLive.disconnect(); } catch (e) { /* already gone */ }
      shopLive = null;
    }
    const cards = [...root.querySelectorAll('.shop-card.is-flyer')];
    if (!cards.length) return;
    if (typeof IntersectionObserver !== 'function') {
      for (const card of cards) card.classList.add('is-live');
      return;
    }
    const screen = root.querySelector('.screen.store[data-screen="store"]');
    shopLive = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target.classList.toggle('is-live', entry.isIntersecting);
    }, { root: screen || null, rootMargin: '120px 0px', threshold: 0.1 });
    for (const card of cards) shopLive.observe(card);
  }

  function queueThumbs() {
    clearTimeout(shopUI.thumbTimer);
    if (shopUI.painter) {
      try { shopUI.painter.disconnect(); } catch (e) { /* already gone */ }
      shopUI.painter = null;
    }
    const slots = [...root.querySelectorAll('[data-thumb]')];
    if (typeof IntersectionObserver === 'function') {
      const screen = root.querySelector('.screen.store[data-screen="store"]');
      const painter = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          painter.unobserve(entry.target);
          drawThumb(entry.target);
        }
      }, { root: screen || null, rootMargin: '120px 0px' });
      for (const slot of slots) painter.observe(slot);
      shopUI.painter = painter;
      return;
    }
    // no observer on this browser: one card at a time, after the first paint
    const step = () => {
      if (state.current !== 'store' || shopUI.tab !== 'characters') return;
      const slot = slots.shift();
      if (!slot) return;
      drawThumb(slot);
      shopUI.thumbTimer = setTimeout(step, 40);
    };
    shopUI.thumbTimer = setTimeout(step, 60);
  }

  // the controls page comes back to whichever menu opened it
  let returnTo = 'title';
  // where each screen was opened from. A screen can be reached from the menu or
  // from a door inside another screen (the challenges board opens the medal hub),
  // so its back arrow goes back to the door that opened it, not always to the menu.
  const originOf = Object.create(null);
  // the pause card's one-line answer, timed back to its resting text
  let pauseNoteTimer = 0;
  let pauseConfirmAction = null;
  let pauseConfirmReturnFocus = null;

  function resetPauseNote() {
    const note = document.getElementById('pause-note');
    if (!note) return;
    if (pauseNoteTimer) {
      clearTimeout(pauseNoteTimer);
      pauseNoteTimer = 0;
    }
    note.textContent = note.dataset.rest || 'RESTART RESETS THIS MAP AND YOUR SCORE';
    note.classList.remove('is-alert');
  }

  /** Paint the one read-only example door and its reason from the live run. */
  function paintPause() {
    const replayBtn = document.querySelector('.screen[data-screen="pause"] [data-pause="replay"]');
    const reason = document.getElementById('pause-replay-reason');
    const info = typeof pauseInfo === 'function' ? pauseInfo() : null;
    const ready = info ? !!info.canReplay : true;
    if (replayBtn) {
      replayBtn.disabled = !ready;
      replayBtn.setAttribute('aria-disabled', ready ? 'false' : 'true');
      replayBtn.classList.toggle('is-unavailable', !ready);
      replayBtn.title = ready ? 'Watch this run from the start' : 'Replay unavailable until a launch is recorded';
    }
    if (reason) {
      reason.textContent = ready
        ? ((info && info.replayReady) || 'WATCH THIS RUN')
        : ((info && info.replayReason) || 'LAUNCH FIRST');
    }
  }

  function closePauseConfirm({ restoreFocus = true } = {}) {
    const overlay = document.getElementById('pause-confirm');
    if (!overlay || overlay.classList.contains('hidden')) {
      pauseConfirmAction = null;
      pauseConfirmReturnFocus = null;
      return;
    }
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
    const trigger = pauseConfirmReturnFocus;
    pauseConfirmAction = null;
    pauseConfirmReturnFocus = null;
    if (restoreFocus && trigger && typeof trigger.focus === 'function') {
      try { trigger.focus({ preventScroll: true }); } catch (e) { /* focus is optional */ }
    }
  }

  function performPauseExit(what) {
    closePauseConfirm({ restoreFocus: false });
    show(null);
    if (what === 'restart') {
      if (onRestartLevel) onRestartLevel();
    } else if (onQuit) {
      onQuit();
    }
  }

  function openPauseConfirm(what, trigger) {
    const overlay = document.getElementById('pause-confirm');
    if (!overlay) {
      performPauseExit(what);
      return;
    }
    const restart = what === 'restart';
    pauseConfirmAction = what;
    pauseConfirmReturnFocus = trigger || null;
    const kicker = document.getElementById('pause-confirm-kicker');
    const title = document.getElementById('pause-confirm-title');
    const copy = document.getElementById('pause-confirm-text');
    const yes = document.getElementById('pause-confirm-yes');
    if (kicker) kicker.textContent = 'END THIS RUN?';
    if (title) title.textContent = restart ? 'RESTART LEVEL?' : 'QUIT TO MENU?';
    if (copy) {
      copy.textContent = restart
        ? 'This ends your current run on this map and resets the score, props, people and vehicles.'
        : 'Your current run will be lost. Score and progress from this run will not be kept.';
    }
    if (yes) yes.textContent = restart ? 'RESTART LEVEL' : 'QUIT TO MENU';
    overlay.classList.remove('hidden');
    overlay.setAttribute('aria-hidden', 'false');
    const cancel = document.getElementById('pause-confirm-cancel');
    if (cancel) {
      try { cancel.focus({ preventScroll: true }); } catch (e) { /* focus is optional */ }
    }
  }

  // A drag is not a tap. If the finger landed on one control and lifted on
  // another, the browser still reports a click on their common ancestor. The
  // press is remembered (the control it started on, and when) and a click is
  // ignored only when it does not belong to that control. A tap whose finger
  // rolls a few pixels inside the same button is still a tap: the old 12 px
  // travel limit threw real taps away and made buttons need a second press.
  let tapOrigin = null;
  root.addEventListener('pointerdown', (e) => {
    lastPressAt = performance.now();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    tapOrigin = { x: e.clientX, y: e.clientY, target: e.target, at: lastPressAt };
  }, true);
  // the click follows the release, so a press is kept until its click is seen
  // (or a new press replaces it); keyboard activation never uses this record
  root.addEventListener('pointercancel', () => { tapOrigin = null; }, true);
  // Capture-phase click guard: stops clicks from reaching buttons behind an
  // open dialog, and stops the click of the press that closed a dialog from
  // clicking through onto the screen it uncovered. A fresh tap is never held.
  root.addEventListener('click', (e) => {
    const blockedByModal = modalLock && !modalLock.dialog.contains(e.target) && e.target !== modalLock.dialog;
    const clickThrough = e.detail > 0 && modalGuardLeft() > 0;
    if (blockedByModal || clickThrough) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    }
  }, true);
  root.addEventListener('click', (e) => {
    if (modalLock && !modalLock.dialog.contains(e.target) && e.target !== modalLock.dialog) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (tapOrigin) {
      const press = tapOrigin;
      tapOrigin = null;
      // swallow only a click that is not for the control the press began on
      if (e.detail > 0 && performance.now() - press.at < 1500) {
        const start = press.target;
        const end = e.target;
        const onStart = !!(start && end && start.nodeType === 1 && end.nodeType === 1
          && (start === end || start.contains(end) || end.contains(start)));
        if (!onStart) {
          // A finger roll inside one control, or a child repainted during the
          // press, still belongs to that control. The instant-tap layer already
          // matched its press to the control; never drop that click either.
          const startCtl = start && start.closest ? start.closest(TAP_CONTROL_SELECTOR) : null;
          const endCtl = end && end.closest ? end.closest(TAP_CONTROL_SELECTOR) : null;
          const sameControl = !!(startCtl && endCtl
            && (startCtl === endCtl || startCtl.contains(endCtl) || endCtl.contains(startCtl)));
          if (!sameControl && e.__ouchInstantTap !== true) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
        }
      }
    }
    const levelStep = e.target.closest('[data-level-step]');
    if (levelStep) {
      stepLevel(Number(levelStep.dataset.levelStep) || 0);
      return;
    }
    const demoBtn = e.target.closest('[data-demo]');
    if (demoBtn) {
      e.preventDefault();
      openLegendDemo(demoBtn.dataset.demo, demoBtn);
      return;
    }
    if (e.target.closest('[data-demo-close]')) {
      e.preventDefault();
      closeLegendDemo();
      return;
    }
    if (e.target.closest('#legend-demo-replay')) {
      e.preventDefault();
      replayLegendDemo();
      return;
    }
    const arrow = e.target.closest('[data-roster]');
    if (arrow) {
      stepRoster(Number(arrow.dataset.roster));
      return;
    }
    if (e.target.closest('#roster-info-btn')) {
      openRosterInfo();
      return;
    }
    if (e.target.closest('#roster-info-close')) {
      closeRosterInfo();
      return;
    }
    if (e.target.closest('#roster-buy')) {
      handleRosterBuy();
      return;
    }
    if (e.target.closest('#roster-sheet-confirm')) {
      confirmRosterPurchase();
      return;
    }
    if (e.target.closest('#roster-sheet-cancel')) {
      closeRosterSheet();
      return;
    }
    if (e.target.closest('#roster-sheet-bucks')) {
      if (rosterBusy) return;
      const source = purchaseSource;
      closeRosterSheet({ focus: false });
      storeReturn = source === 'gallery' ? 'gallery' : 'characters';
      show('bucks');
      return;
    }
    if (e.target.closest('[data-shop-back]')) {
      shopShortReturn = null;
      show(shopReturn || 'title');
      return;
    }
    if (e.target.closest('[data-store-back]')) {
      const returningItem = storeReturn === 'store' && shopShortReturn ? shopShortReturn : null;
      shopShortReturn = null;
      show(storeReturn || 'store');
      if (returningItem && state.current === 'store') {
        const storeScreen = root.querySelector('.screen.store[data-screen="store"]');
        if (storeScreen) storeScreen.scrollTop = returningItem.scrollTop || 0;
        openShopItem(returningItem.kind, returningItem.id);
      }
      return;
    }
    if (e.target.closest('[data-bucks]')) {
      if (e.target.closest('#shop-sheet-bucks') && shopUI.pending) {
        const storeScreen = root.querySelector('.screen.store[data-screen="store"]');
        shopShortReturn = { ...shopUI.pending, scrollTop: storeScreen ? storeScreen.scrollTop : 0 };
      }
      closeShopSheet();
      if (state.current !== 'bucks') storeReturn = state.current || 'title';
      show('bucks');
      return;
    }
    const retryThumb = e.target.closest('[data-retry-thumb]');
    if (retryThumb) {
      e.stopPropagation();
      const c = characterById(retryThumb.dataset.retryThumb);
      if (c) {
        shopArtFailed.delete(c.id);
        if (shopUI.rig && shopUI.rig !== false && shopUI.rig.lost) {
          // A lost offscreen rig is restored first; the slot repaints when the
          // restored event arrives. Cached portraits never needed this rig.
          const asked = gfxRestoreContext('store-portrait');
          gfxTrace('portrait-retry', { flyer: c.id, asked, canRestore: gfxHasRestore('store-portrait') });
          const slot = retryThumb.closest('[data-thumb]');
          if (slot) drawThumb(slot);
          return;
        }
        requestShopArt(c, { force: true });
        const slot = retryThumb.closest('[data-thumb]');
        if (slot) drawThumb(slot);
      }
      return;
    }
    const shopTabBtn = e.target.closest('[data-shop-tab]');
    if (shopTabBtn) {
      renderShop(shopTabBtn.dataset.shopTab);
      return;
    }
    const shopFilterBtn = e.target.closest('[data-shop-filter]');
    if (shopFilterBtn) {
      shopUI.filter = shopFilterBtn.dataset.shopFilter;
      renderShop();
      return;
    }
    const shopBuy = e.target.closest('[data-shop-buy]');
    if (shopBuy) {
      const card = shopBuy.closest('[data-shop-kind]');
      if (card) openShopItem(card.dataset.shopKind, card.dataset.shopId);
      return;
    }
    const shopCard = e.target.closest('[data-shop-kind]');
    if (shopCard) {
      openShopItem(shopCard.dataset.shopKind, shopCard.dataset.shopId);
      return;
    }
    if (e.target.closest('#shop-sheet-cancel')) {
      closeShopSheet();
      return;
    }
    if (e.target.closest('#shop-sheet-confirm')) {
      confirmShopPurchase();
      return;
    }
    if (e.target.closest('#shop-sheet-earn')) {
      if (shopUI.busy) return;
      closeShopSheet({ focus: false });
      closeShopFlyer({ focus: false });
      shopShortReturn = null;
      returnTo = 'title';
      show('quests');
      return;
    }
    if (e.target.closest('#shop-flyer-close')) {
      closeShopFlyer();
      return;
    }
    if (e.target.closest('#shop-flyer-prev')) {
      stepShopFlyer(-1);
      return;
    }
    if (e.target.closest('#shop-flyer-next')) {
      stepShopFlyer(1);
      return;
    }
    if (e.target.closest('#shop-flyer-face')) {
      setShopFlyerSpin(0);
      drawShopFlyer();
      return;
    }
    if (e.target.closest('#shop-flyer-replay')) {
      playShopFlyerTap('shop-flyer-replay');
      return;
    }
    if (e.target.closest('#shop-flyer-action')) {
      shopFlyerAction();
      return;
    }
    if (e.target.closest('[data-store]')) {
      // a balance chip with a plus means one thing: top the wallet up
      if (e.target.closest('#launch-sheet')) closeLaunchSheet();
      if (state.current !== 'bucks') storeReturn = state.current || 'title';
      show('bucks');
      return;
    }
    // the challenge hub: a card opens that game, the medal card offers the next
    const chalTabBtn = e.target.closest('[data-chal-tab]');
    if (chalTabBtn) {
      renderChallenges(chalTabBtn.dataset.chalTab);
      return;
    }
    const chal = e.target.closest('[data-chal]');
    if (chal && chal.dataset.chal) {
      hideChallengeResult();
      if (onChallenge) onChallenge(chal.dataset.chal);
      return;
    }
    if (e.target.closest('[data-chal-retry]')) {
      hideChallengeResult();
      if (onChallengeRetry) onChallengeRetry();
      return;
    }
    if (e.target.closest('[data-chal-next]')) {
      const nextId = document.getElementById('cres-next');
      const id = nextId && nextId.dataset ? nextId.dataset.chalNext : '';
      hideChallengeResult();
      if (id && onChallengeNext) onChallengeNext(id);
      return;
    }
    if (e.target.closest('[data-chal-exit]')) {
      hideChallengeResult();
      if (onChallengeExit) onChallengeExit();
      return;
    }
    const buy = e.target.closest('[data-buy]');
    if (buy) {
      openSheet(buy.dataset.buy);
      return;
    }
    if (e.target.closest('[data-chal-guide]')) {
      // the guide is a page of the hub, so its back button returns to the hub
      returnTo = 'challenges';
      originOf['challenges-guide'] = state.current;
      show('challenges-guide');
      return;
    }
    if (e.target.closest('[data-back]')) {
      show(originOf[state.current] || returnTo);
      return;
    }
    const launchGo = e.target.closest('#launch-go');
    if (launchGo) {
      const st = dailyLaunch.state();
      const armed = st.ready || st.paidReady;
      if (armed && VENUE_READY && launchGo.dataset.ready === '1' && onDailyLaunch) onDailyLaunch(st);
      return;
    }
    if (e.target.closest('#launch-extra-btn')) {
      openLaunchSheet();
      return;
    }
    if (e.target.closest('#launch-sheet-confirm')) {
      confirmLaunchPurchase();
      return;
    }
    if (e.target.closest('#launch-sheet-cancel') || e.target.closest('#launch-sheet-close')) {
      closeLaunchSheet();
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go) {
      // the daily card is shut between launches: the padlock is the reason, so
      // the door shakes instead of opening and the countdown says when it lifts
      if (go.dataset.locked === '1') {
        // the padlock is a state, not a wall: the card shakes and still opens,
        // so the countdown and the second-spin offer are one tap away
        go.classList.remove('is-shut');
        void go.offsetWidth;
        go.classList.add('is-shut');
        window.setTimeout(() => go.classList.remove('is-shut'), 460);
      }
      if (go.dataset.go === 'store') shopReturn = state.current || 'title';
      if (go.dataset.go === 'quests' || go.dataset.go === 'daily-launch' || go.dataset.go === 'hints' || go.dataset.go === 'challenges') returnTo = 'title';
      // a door inside a screen says where its back arrow goes: the medal hub is
      // opened from the challenges board, so back returns to that board
      if (go.dataset.return) returnTo = go.dataset.return;
      originOf[go.dataset.go] = state.current || 'title';
      show(go.dataset.go);
      return;
    }
    if (e.target.closest('#pause-confirm-cancel') || e.target.id === 'pause-confirm') {
      closePauseConfirm();
      return;
    }
    if (e.target.closest('#pause-confirm-yes')) {
      if (pauseConfirmAction) performPauseExit(pauseConfirmAction);
      return;
    }
    const pz = e.target.closest('[data-pause]');
    if (pz) {
      if (pz.disabled || pz.getAttribute('aria-disabled') === 'true') return;
      const what = pz.dataset.pause;
      if (what === 'hints') {
        closePauseConfirm({ restoreFocus: false });
        returnTo = 'pause';
        originOf.hints = 'pause';
        show('hints');
        return;
      }
      // challenges, from a paused run: back comes straight back to the pause card
      if (what === 'challenges') {
        closePauseConfirm({ restoreFocus: false });
        returnTo = 'pause';
        originOf.challenges = 'pause';
        show('challenges');
        return;
      }
      // the studio draws the street itself, so the card steps aside first; if
      // there is nothing recorded yet it comes straight back disabled
      if (what === 'replay') {
        closePauseConfirm({ restoreFocus: false });
        show(null);
        if (!onPauseReplay || onPauseReplay() === false) {
          show('pause');
          paintPause();
        }
        return;
      }
      if (what === 'resume') {
        closePauseConfirm({ restoreFocus: false });
        show(null);
        if (onResume) onResume();
        return;
      }
      // Restart and Quit destroy the current run: ask before either one.
      if (what === 'restart' || what === 'quit') {
        openPauseConfirm(what, pz);
        return;
      }
      show(null);
      if (onQuit) onQuit();
      return;
    }
    if (e.target.closest('[data-play]')) {
      const level = LEVELS[levelState.index] || LEVELS[0];
      // a level that has not been paid for and has no test access opens the
      // shelf that sells it, never a loading card it would have to refuse
      if (!levelAccess.canPlay(level.id)) {
        openShop('levels');
        return;
      }
      beginLoading();
    }
  });

  // the example card closes on Escape and stops playing the moment the page is hidden
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pauseConfirmAction) {
      e.preventDefault();
      closePauseConfirm();
      return;
    }
    if (e.key === 'Escape' && activeLegendDemo) {
      e.preventDefault();
      closeLegendDemo();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activeLegendDemo) stopLegendPlayback('hidden');
  });

  // the card waits for the tap it asks for: "TAP TO PLAY" is the only way out
  root.addEventListener('pointerdown', (e) => {
    if (state.current !== 'loading' || !loadReady) return;
    e.preventDefault();
    finishLoading();
  });

  // Menu doors answer the finger the moment it lands rather than when it
  // lifts: iOS paints :active late inside a scroll container, so the press is
  // tracked with a class. The CSS only reacts to that class, never on its own.
  const pressableDoor = '.play-card, .mode-card, .tutil, .wallet-chip, .buy-btn';
  let pressedDoor = null;
  const dropPress = () => {
    if (!pressedDoor) return;
    pressedDoor.classList.remove('is-pressed');
    pressedDoor = null;
  };
  root.addEventListener('pointerdown', (e) => {
    const door = e.target.closest ? e.target.closest(pressableDoor) : null;
    if (!door || door.disabled) return;
    dropPress();
    pressedDoor = door;
    door.classList.add('is-pressed');
  }, { passive: true });
  window.addEventListener('pointerup', dropPress, { passive: true });
  window.addEventListener('pointercancel', dropPress, { passive: true });
  window.addEventListener('blur', dropPress);

  let statsCountRaf = 0;

  /** The career highlights: one best launch, three map records and lifetime totals. */
  function renderStats() {
    const list = document.getElementById('stats-list');
    if (!list) return;
    if (statsCountRaf) {
      cancelAnimationFrame(statsCountRaf);
      statsCountRaf = 0;
    }
    const s = career.stats();
    const best = s.best || {};
    const fresh = typeof career.takeNewRecord === 'function' ? career.takeNewRecord() : null;
    const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
    const fmtN = (n) => Math.round(num(n)).toLocaleString('en-US');
    const sizeClass = (text) => {
      const n = String(text).length;
      return n > 13 ? ' is-xlong' : n > 9 ? ' is-long' : '';
    };
    const fmtCombo = (n) => {
      const v = num(n);
      if (v <= 0) return '';
      const text = Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
      return `x${text}`;
    };
    const fmtDist = (m) => {
      const v = num(m);
      if (v >= 1000) {
        return {
          value: (v / 1000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          unit: 'KM',
        };
      }
      return { value: fmtN(v), unit: 'M' };
    };

    const bestScore = fmtN(best.score);
    const bestCombo = fmtCombo(best.combo);
    const bestImpact = num(best.impact);
    const bestDist = fmtDist(best.dist);
    const heroNote = num(best.score) > 0
      ? 'YOUR PERSONAL BEST SCORE · ONE LAUNCH'
      : 'NO LAUNCHES RECORDED YET · YOUR FIRST SCORE LANDS HERE';

    const recordCards = [
      { key: 'combo', label: 'HIGHEST COMBO', value: bestCombo || '—', unit: '' },
      { key: 'impact', label: 'BIGGEST IMPACT', value: bestImpact > 0 ? fmtN(bestImpact) : '—', unit: bestImpact > 0 ? 'PTS' : '' },
    ];
    const extras = [];
    if (num(best.air) > 0) extras.push({ key: 'air', label: 'LONGEST AIRTIME', value: num(best.air).toFixed(1), unit: 'S' });
    if (num(best.speed) > 0) extras.push({ key: 'speed', label: 'TOP SPEED', value: num(best.speed).toFixed(1), unit: 'M/S' });
    if (num(best.dist) > 0) extras.push({ key: 'dist', label: 'BEST DISTANCE', value: bestDist.value, unit: bestDist.unit });

    const recordsHtml = `
      <section class="career-sec career-records" aria-labelledby="career-records-title">
        <div class="career-sec-head">
          <h3 id="career-records-title">RECORDS</h3>
          <span>ONE LAUNCH</span>
        </div>
        <div class="career-best-card">
          <div class="career-best-top">
            <span class="career-best-kicker">BEST LAUNCH</span>
            <span class="career-best-tag">${num(best.score) > 0 ? 'PERSONAL BEST' : 'FIRST SCORE PENDING'}</span>
          </div>
          <div class="career-best-row">
            <strong class="career-best${sizeClass(bestScore)}" id="career-best-score" aria-label="Best score ${bestScore} points">${bestScore}</strong>
            <span class="career-best-unit">PTS</span>
          </div>
          <p class="career-best-note">${heroNote}</p>
        </div>
        <div class="career-rec-grid">
          ${recordCards.map((c) => `<div class="career-rec career-rec-${c.key}">
            <span>${c.label}</span>
            <b class="${c.value === '—' ? 'is-empty' : sizeClass(c.value)}">${c.value}${c.unit ? `<i>${c.unit}</i>` : ''}</b>
          </div>`).join('')}
        </div>
        ${extras.length ? `<div class="career-extra-grid">${extras.map((c) => `<div class="career-extra career-extra-${c.key}">
          <span>${c.label}</span>
          <b class="${sizeClass(c.value)}">${c.value}<i>${c.unit}</i></b>
        </div>`).join('')}</div>` : ''}
      </section>`;

    const mapsHtml = LEVELS.map((l) => {
      const product = levelProduct(l.id);
      const locked = !!product && !product.free && !levelAccess.canPlay(l.id);
      const bestHere = readBest(l.id);
      let bestBlock = '';
      let spoken = '';
      if (locked) {
        bestBlock = `<span class="career-map-lockline"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>LOCKED</span><span class="career-map-price">${formatBucks(product.price)} OUCH BUCKS</span>`;
        spoken = `${l.name}: locked, ${formatBucks(product.price)} Ouch Bucks`;
      } else if (bestHere > 0) {
        bestBlock = `<span class="career-map-sub">PERSONAL BEST</span><span class="career-map-score${sizeClass(fmtN(bestHere))}">${fmtN(bestHere)}<i>PTS</i></span>`;
        spoken = `${l.name}: personal best ${fmtN(bestHere)} points`;
      } else {
        bestBlock = '<span class="career-map-unset">Set your first score</span>';
        spoken = `${l.name}: set your first score`;
      }
      return `<article class="career-map${locked ? ' is-locked' : ''}" data-level="${l.id}" data-locked="${locked ? '1' : '0'}" data-best="${bestHere}" style="--map-accent:${l.accent || '#ffb02e'}" aria-label="${spoken}">
        <div class="career-map-photo">
          <img src="${l.photo}" alt="${l.name} in-game photo" decoding="async" draggable="false">
          <span class="career-map-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${LEVEL_EMBLEM[l.emblem] || LEVEL_EMBLEM.city}</svg></span>
          ${locked ? '<span class="career-map-lock" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>' : ''}
        </div>
        <div class="career-map-body">
          <span class="career-map-tag">${l.tag || ''}</span>
          <h4 class="career-map-name">${l.name}</h4>
          <div class="career-map-best">${bestBlock}</div>
        </div>
      </article>`;
    }).join('');

    const levelsHtml = `
      <section class="career-sec career-levels" aria-labelledby="career-levels-title">
        <div class="career-sec-head">
          <h3 id="career-levels-title">LEVELS</h3>
          <span>PERSONAL BESTS</span>
        </div>
        <div class="career-map-grid">${mapsHtml}</div>
      </section>`;

    const distTotal = fmtDist(s.distance);
    const earned = wallet.earned ? wallet.earned() : 0;
    const balance = wallet.balance ? wallet.balance() : 0;
    const hitRows = [
      ['PROPS HIT', s.props],
      ['PROPS WRECKED', s.wrecks],
      ['PEOPLE HIT', s.npc],
      ['ANIMALS HIT', s.animals],
      ['VEHICLES HIT', s.vehicles],
      ['BILLBOARDS SMASHED', s.boards],
      ['HELICOPTERS HIT', s.heli],
    ];
    if (num(s.pools) > 0) hitRows.push(['POOL SPLASHES', s.pools]);
    if (num(s.slides) > 0) hitRows.push(['SLIDE RIDES', s.slides]);
    if (num(s.vents) > 0) hitRows.push(['VENT RIDES', s.vents]);
    if (num(s.buckets) > 0) hitRows.push(['BUCKET DUMPS', s.buckets]);
    if (num(s.bowls) > 0) hitRows.push(['BOWL RIDES', s.bowls]);
    if (num(s.rivers) > 0) hitRows.push(['LAZY RIVER RIDES', s.rivers]);
    if (num(s.pads) > 0) hitRows.push(['SPLASH PAD HITS', s.pads]);
    const earnedText = formatBucks(earned);
    const balanceText = formatBucks(balance);
    const totalsHtml = `
      <section class="career-sec career-totals" aria-labelledby="career-totals-title">
        <div class="career-sec-head">
          <h3 id="career-totals-title">TOTALS</h3>
          <span>EVERY LAUNCH</span>
        </div>
        <div class="career-total-grid">
          <div class="career-total career-total-launches">
            <span>LAUNCHES</span>
            <b class="${sizeClass(fmtN(s.launches))}">${fmtN(s.launches)}</b>
          </div>
          <div class="career-total career-total-distance">
            <span>DISTANCE FLOWN</span>
            <b class="${sizeClass(distTotal.value)}">${distTotal.value}<i>${distTotal.unit}</i></b>
          </div>
          <div class="career-total career-total-bill">
            <span>HOSPITAL BILL</span>
            <b class="${sizeClass('$' + fmtN(s.bill))}">$${fmtN(s.bill)}</b>
          </div>
          <div class="career-total career-total-impacts">
            <span>IMPACTS</span>
            <b class="${sizeClass(fmtN(s.impacts))}">${fmtN(s.impacts)}</b>
          </div>
          <div class="career-total career-total-money">
            <span>OUCH BUCKS EARNED</span>
            <b class="${sizeClass(earnedText)}">${earnedText}<i>OUCH BUCKS</i></b>
            <small>CURRENT BALANCE <strong>${balanceText}</strong></small>
          </div>
        </div>
        <div class="career-hit-block">
          <div class="career-subhead">CATEGORIES HIT + WRECKED</div>
          <div class="career-hit-grid">
            ${hitRows.map(([label, value]) => `<div class="career-hit"><span>${label}</span><b>${fmtN(value)}</b></div>`).join('')}
          </div>
        </div>
        <p class="career-note">Best launch is one launch; totals add every free-play launch. Challenge Arena runs stay in the arena. Ouch Bucks earned counts every mode and never drops when you spend; current balance is shown separately.</p>
      </section>`;

    list.innerHTML = `<div class="career-page">${recordsHtml}${levelsHtml}${totalsHtml}</div>`;
    list.scrollTop = 0;

    const bestEl = document.getElementById('career-best-score');
    if (bestEl) {
      const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const finalScore = Math.round(num(best.score));
      const canCount = !reduce && fresh && fresh.to > 0 && fresh.to === finalScore;
      if (canCount) {
        const from = Math.max(0, Math.min(Math.round(Number(fresh.from) || 0), finalScore));
        const to = finalScore;
        bestEl.textContent = fmtN(from);
        bestEl.classList.add('is-counting');
        let startedAt = 0;
        const tick = (now) => {
          if (!startedAt) startedAt = now;
          const k = Math.min(1, Math.max(0, (now - startedAt) / 720));
          const eased = 1 - Math.pow(1 - k, 3);
          bestEl.textContent = fmtN(from + (to - from) * eased);
          if (k < 1) {
            statsCountRaf = requestAnimationFrame(tick);
          } else {
            bestEl.textContent = fmtN(to);
            bestEl.classList.remove('is-counting');
            statsCountRaf = 0;
          }
        };
        statsCountRaf = requestAnimationFrame(tick);
      }
    }
  }

  const bright = document.getElementById('opt-bright');
  const quality = document.getElementById('opt-quality');
  const sound = document.getElementById('opt-sound');
  const music = document.getElementById('opt-music');
  const mute = document.getElementById('opt-mute');

  const test = document.getElementById('opt-test');
  const reset = document.getElementById('opt-reset');
  const optNote = document.getElementById('opt-note');
  const OPT_NOTE = optNote ? optNote.textContent : '';
  let optNoteTimer = 0;
  /** One line of answer on the options card itself: a toast lives in the HUD,
   *  behind this screen, so it would never be seen here. */
  function optSay(text) {
    if (!optNote) return;
    clearTimeout(optNoteTimer);
    optNote.textContent = text;
    optNote.classList.add('is-alert');
    optNoteTimer = setTimeout(() => {
      optNote.textContent = OPT_NOTE;
      optNote.classList.remove('is-alert');
    }, 2600);
  }

  // Every slider answers in a number as well as in a length: the filled part of
  // the track and the percentage beside it are drawn from the same value, so the
  // bar's colour tracks the thumb instead of sitting at a fixed half.
  function paintSlider(input, out) {
    if (!input) return;
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const v = Number(input.value);
    input.style.setProperty('--fill', `${max > min ? Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100)).toFixed(2) : 0}%`);
    if (out) out.textContent = `${Math.round(v)}%`;
  }
  const brightVal = document.getElementById('opt-bright-val');
  const soundVal = document.getElementById('opt-sound-val');
  const musicVal = document.getElementById('opt-music-val');

  // The first run follows the device: a touch screen, a small screen or four
  // cores or fewer starts in PERFORMANCE (no shadows, 1:1 pixels) so the opening
  // minutes are smooth; HIGH is one pick away in this card.
  function defaultQuality() {
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const small = Math.min(window.innerWidth || 999, window.innerHeight || 999) < 620;
    const cores = navigator.hardwareConcurrency || 8;
    return (coarse || small || cores <= 4) ? 'low' : 'high';
  }
  const startQuality = saved.quality ?? defaultQuality();
  bright.value = String(saved.brightness ?? 100);
  quality.value = startQuality;
  sound.value = String(saved.sound ?? 85);
  music.value = String(saved.music ?? 55);
  paintSlider(bright, brightVal);
  paintSlider(sound, soundVal);
  paintSlider(music, musicVal);

  if (saved.brightness) onBrightness(saved.brightness / 100);
  // Always apply the starting preset: the renderer boots on shadows until told
  // otherwise, so a defaulted PERFORMANCE must be sent through as well.
  onQuality(startQuality);
  if (saved.sound !== undefined) onSound(saved.sound / 100);
  if (onMusicVolume) onMusicVolume((saved.music ?? 55) / 100);

  // one tap mutes every bus: the world, the city and the menus
  let isMuted = !!saved.muted;
  // the speaker buttons on the title and the pause card are the same switch as
  // the one in options: one state, one save, three places to reach it
  const muteButtons = [...document.querySelectorAll('.mute-btn')];
  const paintMute = () => {
    mute.textContent = isMuted ? 'OFF' : 'ON';
    mute.setAttribute('aria-pressed', String(isMuted));
    mute.classList.toggle('is-muted', isMuted);
    for (const b of muteButtons) {
      b.setAttribute('aria-pressed', String(isMuted));
      b.setAttribute('aria-label', isMuted ? 'Unmute all sound' : 'Mute all sound');
      b.classList.toggle('is-muted', isMuted);
      const stateLabel = b.querySelector('.mute-state');
      if (stateLabel) stateLabel.textContent = isMuted ? 'OFF' : 'ON';
      b.title = isMuted ? 'All sound is off: same switch as Options' : 'All sound is on: same switch as Options';
    }
  };
  const toggleMute = () => {
    isMuted = !isMuted;
    saved.muted = isMuted;
    save();
    paintMute();
    if (onMute) onMute(isMuted);
  };
  paintMute();
  if (onMute) onMute(isMuted);
  mute.addEventListener('click', toggleMute);
  for (const b of muteButtons) b.addEventListener('click', toggleMute);

  bright.addEventListener('input', () => {
    saved.brightness = Number(bright.value);
    save();
    paintSlider(bright, brightVal);
    onBrightness(saved.brightness / 100);
  });
  quality.addEventListener('change', () => {
    saved.quality = quality.value;
    save();
    onQuality(saved.quality);
    optSay(saved.quality === 'low' ? 'PERFORMANCE MODE ON'
      : saved.quality === 'higher' ? 'HIGHER QUALITY: MEASURING' : 'SHADOWS ON');
  });
  sound.addEventListener('input', () => {
    saved.sound = Number(sound.value);
    save();
    paintSlider(sound, soundVal);
    onSound(saved.sound / 100);
    optSay(saved.sound === 0 ? 'SOUND MUTED WITH THE SLIDER' : `SOUND ${Math.round(saved.sound)}%`);
  });
  // the music has its own slider, so it can sit under the world or be off
  music.addEventListener('input', () => {
    saved.music = Number(music.value);
    save();
    paintSlider(music, musicVal);
    if (onMusicVolume) onMusicVolume(saved.music / 100);
  });

  // A test cue at the level the slider is set to: the only way to judge a volume
  // by ear, and the same switch the mute button owns.
  if (test) {
    test.addEventListener('click', () => {
      if (isMuted) {
        optSay('ALL SOUND IS OFF — TAP ON TO HEAR IT');
        return;
      }
      if (onTestSound) onTestSound();
      optSay(`TESTING AT ${Math.round(saved.sound ?? 85)}%`);
    });
  }

  // Back to the shelf's own settings: every saved option, the sliders, the world,
  // the speakers, the music mute and the gallery fold, all from one tap.
  const DEFAULT_OPTIONS = { brightness: 100, quality: defaultQuality(), sound: 85, music: 55, muted: false, galleryFolded: false };
  if (reset) {
    reset.addEventListener('click', () => {
      for (const key of Object.keys(saved)) delete saved[key];
      Object.assign(saved, DEFAULT_OPTIONS);
      bright.value = '100';
      sound.value = '85';
      music.value = '55';
      quality.value = DEFAULT_OPTIONS.quality;
      save();
      paintSlider(bright, brightVal);
      paintSlider(sound, soundVal);
      paintSlider(music, musicVal);
      onBrightness(1);
      onSound(0.85);
      if (onMusicVolume) onMusicVolume(0.55);
      onQuality(DEFAULT_OPTIONS.quality);
      if (isMuted) toggleMute();
      else {
        paintMute();
        if (onMute) onMute(false);
      }
      galleryFolded = false;
      paintFold();
      save();
      if (musicApi && musicApi.now && musicApi.now().muted && musicApi.toggleMute) {
        musicApi.toggleMute();
        paintMusic();
      }
      optSay('SETTINGS RESET');
    });
  }

  /* ------------------------------------------------- Phase 27: lesson demos
     Each demo replays and pauses on its own. With reduced motion, the loop is
     held as three still frames (touch, action, result) and the two controls
     step between them instead of playing motion. */
  const CTRL_LABELS = {
    fling: 'Fling', aim: 'Aim', steer: 'Steer', swim: 'Water movement',
    lunge: 'Ouch lunge', look: 'Look around', score: 'Score',
  };
  const ctrlRows = [...document.querySelectorAll('.screen[data-screen="hints"] .controls .ctrl')];
  const ctrlReduced = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };
  const ctrlState = new Map();

  function ctrlTimes(row) {
    const demo = row.querySelector('.ctrl-demo');
    const list = (demo?.dataset.stills || '').split(',').map((v) => Number(v)).filter((v) => Number.isFinite(v));
    return list.length ? list : [0.6, 1.5, 2.6];
  }

  function paintCtrlRow(row) {
    const demo = row.querySelector('.ctrl-demo');
    const replayBtn = row.querySelector('.ctrl-replay');
    const toggleBtn = row.querySelector('.ctrl-toggle');
    const badge = row.querySelector('.ctrl-demo-badge');
    const state = ctrlState.get(row);
    if (!demo || !replayBtn || !toggleBtn || !state) return;
    const label = CTRL_LABELS[row.dataset.lesson] || 'Lesson';
    const reduced = !!ctrlReduced.matches;
    const replayLabel = replayBtn.querySelector('.ctrl-tool-label');
    const toggleLabel = toggleBtn.querySelector('.ctrl-tool-label');
    if (reduced) {
      const times = ctrlTimes(row);
      const frame = ((state.frame % times.length) + times.length) % times.length;
      state.frame = frame;
      row.classList.remove('is-paused');
      row.classList.add('is-still');
      demo.classList.remove('is-paused');
      demo.classList.add('is-still');
      demo.style.setProperty('--still-at', `-${times[frame]}s`);
      if (badge) badge.textContent = `STILL ${frame + 1}/${times.length}`;
      if (replayLabel) replayLabel.textContent = 'PREV';
      if (toggleLabel) toggleLabel.textContent = 'NEXT';
      replayBtn.setAttribute('aria-label', `Previous still frame for ${label}`);
      toggleBtn.setAttribute('aria-label', `Next still frame for ${label}`);
      toggleBtn.setAttribute('aria-pressed', 'false');
    } else {
      row.classList.remove('is-still');
      demo.classList.remove('is-still');
      demo.style.removeProperty('--still-at');
      row.classList.toggle('is-paused', state.paused);
      demo.classList.toggle('is-paused', state.paused);
      if (badge) badge.textContent = state.paused ? 'PAUSED' : '';
      if (replayLabel) replayLabel.textContent = 'REPLAY';
      if (toggleLabel) toggleLabel.textContent = state.paused ? 'PLAY' : 'PAUSE';
      replayBtn.setAttribute('aria-label', `Replay ${label} demonstration`);
      toggleBtn.setAttribute('aria-label', `${state.paused ? 'Resume' : 'Pause'} ${label} demonstration`);
      toggleBtn.setAttribute('aria-pressed', String(state.paused));
    }
  }

  function restartCtrlRow(row) {
    const demo = row.querySelector('.ctrl-demo');
    if (!demo) return;
    demo.classList.add('is-reset');
    // read a layout property so the browser commits the reset state
    void demo.offsetWidth;
    demo.classList.remove('is-reset');
  }

  function restartHintsDemos() {
    for (const row of ctrlRows) {
      const state = ctrlState.get(row);
      if (!state) continue;
      if (!ctrlReduced.matches) state.paused = false;
      paintCtrlRow(row);
      restartCtrlRow(row);
    }
  }

  for (const row of ctrlRows) {
    const demo = row.querySelector('.ctrl-demo');
    if (!demo) continue;
    ctrlState.set(row, {
      paused: false,
      frame: Number(demo.dataset.stillDefault) || 1,
    });
    paintCtrlRow(row);
  }

  const ctrlHost = document.querySelector('.screen[data-screen="hints"] .controls');
  if (ctrlHost) {
    ctrlHost.addEventListener('click', (e) => {
      const row = e.target.closest('.ctrl');
      const state = row && ctrlState.get(row);
      if (!state) return;
      const replayBtn = e.target.closest('.ctrl-replay');
      const toggleBtn = e.target.closest('.ctrl-toggle');
      if (replayBtn) {
        if (ctrlReduced.matches) {
          const times = ctrlTimes(row);
          state.frame = (state.frame - 1 + times.length) % times.length;
          paintCtrlRow(row);
          restartCtrlRow(row);
        } else {
          state.paused = false;
          paintCtrlRow(row);
          restartCtrlRow(row);
        }
      } else if (toggleBtn) {
        if (ctrlReduced.matches) {
          const times = ctrlTimes(row);
          state.frame = (state.frame + 1) % times.length;
          paintCtrlRow(row);
          restartCtrlRow(row);
        } else {
          state.paused = !state.paused;
          paintCtrlRow(row);
        }
      }
    });
  }

  const onCtrlMotionChange = () => {
    for (const row of ctrlRows) {
      const state = ctrlState.get(row);
      if (!state) continue;
      state.paused = false;
      paintCtrlRow(row);
      restartCtrlRow(row);
    }
  };
  if (ctrlReduced.addEventListener) ctrlReduced.addEventListener('change', onCtrlMotionChange);
  else if (ctrlReduced.addListener) ctrlReduced.addListener(onCtrlMotionChange);

  bindGalleryInput();
  bindStore();
  bindShopFlyerInput();
  bindLevelSwipe();
  bindRosterInput();

  return {
    show,
    /** dev-only: the screen that is active now, for the route readout */
    current: () => state.current,
    /** dev-only: lazy poster and read-only example player state for Phase 25 checks. */
    legendDemoDebug() {
      const posters = [...document.querySelectorAll('#legends-list .legend-poster')];
      const loaded = posters.filter((p) => { const img = p.querySelector('.legend-poster-img'); return !!(img && img.getAttribute('src')); });
      const modal = document.getElementById('legend-demo-modal');
      const stage = document.getElementById('legend-demo-stage');
      const media = stage ? [...stage.querySelectorAll('img')].map((im) => im.getAttribute('src') || '') : [];
      return {
        modalOpen: !!(modal && !modal.classList.contains('hidden') && modal.classList.contains('is-open')),
        active: activeLegendDemo ? {
          id: activeLegendDemo.id,
          mode: activeLegendDemo.mode,
          playing: activeLegendDemo.playing,
          frame: activeLegendDemo.frame,
          timer: !!activeLegendDemo.timer,
        } : null,
        posterTotal: posters.length,
        posterLoaded: loaded.length,
        posterLoadedIds: loaded.map((p) => p.closest('[data-mission]')?.dataset.mission || null),
        stageMedia: media,
        caption: document.getElementById('legend-demo-caption')?.textContent || '',
        counter: document.getElementById('legend-demo-counter')?.textContent || '',
        provenance: document.getElementById('legend-demo-provenance')?.textContent || '',
        reducedMotion: legendReducedMotion(),
        reducedData: legendReducedData(),
      };
    },
    /** dev-only: preview loss fallbacks, selection and the measured portrait cache. */
    previewDebug() {
      const gb = document.getElementById('gallery-fallback');
      const rb = document.getElementById('roster-fallback');
      const gImg = gb && gb.querySelector('img');
      const rImg = rb && rb.querySelector('img');
      return {
        gallery: {
          built: !!gallery,
          lost: galleryLost,
          restorePending: galleryRestorePending,
          loopRunning: galleryLoopRunning,
          fallbackVisible: !!(gb && !gb.classList.contains('hidden')),
          fallbackFlyer: gb ? gb.dataset.flyer || null : null,
          fallbackPortrait: !!(gImg && !gImg.hidden && gImg.src),
          index: galleryIndex,
          flyerId: CHARACTERS[galleryIndex] ? CHARACTERS[galleryIndex].id : null,
        },
        roster: {
          built: !!rosterView,
          lost: rosterLost,
          restorePending: rosterRestorePending,
          loopRunning: rosterLoopRunning,
          fallbackVisible: !!(rb && !rb.classList.contains('hidden')),
          fallbackFlyer: rb ? rb.dataset.flyer || null : null,
          fallbackPortrait: !!(rImg && !rImg.hidden && rImg.src),
          index: rosterIndex,
          flyerId: CHARACTERS[rosterIndex] ? CHARACTERS[rosterIndex].id : null,
        },
        portraitCache: shopPortraitCacheInfo(),
        shopRig: shopUI.rig && shopUI.rig !== false
          ? { built: true, lost: !!shopUI.rig.lost, restorePending: !!shopUI.rig.restorePending }
          : { built: shopUI.rig === false ? 'failed' : false, lost: false, restorePending: false },
      };
    },
    /** dev-only: the gallery photograph, as a data URL, for the share tests */
    galleryShot: () => captureGalleryShot().then((c) => c.toDataURL('image/jpeg', 0.92)),
    /** dev-only: Store flyer card audition proof (model, state, action, spin). */
    shopFlyerDebug() {
      const roundOrNull = (n) => (Number.isFinite(n) ? Math.round(n * 100000) / 100000 : null);
      const view = shopFlyerRig && shopFlyerRig !== false ? shopFlyerRig : null;
      const sheet = document.getElementById('shop-flyer');
      const c = shopFlyerId ? characterById(shopFlyerId) : null;
      const action = document.getElementById('shop-flyer-action');
      const perf = view && view.model && view.model.userData.performance;
      return {
        open: !!shopFlyerId && !!sheet && !sheet.classList.contains('hidden'),
        id: shopFlyerId,
        index: shopFlyerIndex,
        count: CHARACTERS.length,
        armed: shopFlyerConfirm,
        spin: roundOrNull(shopFlyerSpin),
        spinDeg: roundOrNull(shopFlyerSpin * 180 / Math.PI),
        faceFrontVisible: !document.getElementById('shop-flyer-face')?.classList.contains('hidden'),
        modelId: view && view.model ? view.model.userData.flyerId || view.model.userData.modelId || null : null,
        skinnedId: view && view.model && view.model.userData.skinned ? view.model.userData.skinned.id : null,
        volumeTwoPreview: !!(view && view.model && view.model.userData.skinned && view.model.userData.skinned.volumeTwoPreview),
        propAttached: !!(view && view.model && view.model.userData.skinned && view.model.userData.skinned.volumeTwoPropAttached),
        viewerParented: !!(view && view.viewer && view.model && view.model.parent === view.viewer),
        loopRunning: shopFlyerLoopRunning,
        viewerYaw: view && view.viewer ? view.viewer.rotation.y : null,
        modelYaw: view && view.model ? view.model.rotation.y : null,
        performance: perf ? {
          id: perf.id,
          playing: perf.isPlaying(),
          phase: perf.phase,
          reduced: perf.reduced,
          sounds: perf.soundLog.length,
        } : null,
        state: c ? (roster.owns(c.id) ? (roster.selected().id === c.id ? 'equipped' : 'owned') : 'locked') : null,
        owned: c ? roster.owns(c.id) : null,
        equipped: c ? roster.selected().id === c.id : null,
        price: c ? (c.free ? 0 : c.price) : null,
        rarity: c ? c.rarity : null,
        balance: wallet.balance(),
        short: c && !roster.owns(c.id) ? Math.max(0, (c.free ? 0 : c.price) - wallet.balance()) : 0,
        actionLabel: action ? action.textContent : null,
        actionDisabled: action ? action.disabled : null,
        sheetHidden: !sheet || sheet.classList.contains('hidden'),
        confirmOpen: !!document.getElementById('shop-sheet') && !document.getElementById('shop-sheet').classList.contains('hidden'),
        otherLoops: { gallery: galleryLoopRunning, roster: rosterLoopRunning },
      };
    },
    /** dev-only: Character Gallery gesture and viewer-parent proof. */
    galleryGestureDebug() {
      const btn = document.getElementById('gallery-face-front');
      const g = gallery;
      return {
        current: state.current,
        flyerId: CHARACTERS[galleryIndex] ? CHARACTERS[galleryIndex].id : null,
        spin: g ? Math.round(state.spin * 100000) / 100000 : null,
        spinDeg: g ? Math.round((state.spin * 180 / Math.PI) * 100) / 100 : null,
        dragging: state.dragging,
        intent: galleryPress ? galleryPress.intent : null,
        pointerId: galleryPress ? galleryPress.id : null,
        viewerParented: !!(g && g.viewer && g.model && g.model.parent === g.viewer),
        viewerYaw: g && g.viewer ? g.viewer.rotation.y : null,
        modelYaw: g && g.model ? g.model.rotation.y : null,
        modelFlipX: g && g.model ? g.model.rotation.x : null,
        faceFrontVisible: !!btn && !btn.classList.contains('hidden'),
      };
    },
    /** dev-only: is the frozen share file ready for the exact current moment? */
    galleryShotReady: () => !!(galleryShareReady && galleryShareHold
      && galleryShareReady.key === galleryShareHold.key && galleryShareReady.key === readyShareSignature()),
    galleryShotMeta: () => (lastGalleryCapture ? { ...lastGalleryCapture } : null),
    /** dev-only: share freeze/prepare/ready/cancel state for tests. */
    galleryShareDebug() {
      const bar = document.getElementById('gallery-share-ready');
      const sig = readyShareSignature();
      return {
        preparing: gallerySharePreparing,
        holding: !!galleryShareHold,
        ready: !!galleryShareReady,
        sharing: galleryShareSharing,
        holdKey: galleryShareHold ? galleryShareHold.key : null,
        readyKey: galleryShareReady ? galleryShareReady.key : null,
        signature: sig,
        matches: !!(galleryShareReady && galleryShareHold && galleryShareReady.key === galleryShareHold.key && galleryShareReady.key === sig),
        barVisible: !!bar && !bar.classList.contains('hidden'),
        shareDisabled: !!document.getElementById('gallery-share')?.disabled,
        cancelCount: galleryShareCancelCount,
        last: galleryShareLast ? { ...galleryShareLast } : null,
        capture: lastGalleryCapture ? { ...lastGalleryCapture } : null,
        holdSpin: gallery ? state.spin : null,
        holdPerfAt: gallery ? gallery.perfAt : null,
        nativeShare: nativeShareAvailable(galleryShareReady ? galleryShareReady.file : null),
        note: document.getElementById('gallery-note')?.textContent || '',
      };
    },
    /** dev-only: atomic wallet, catalog ownership, recovery and pending state. */
    commerceDebug() {
      let walletOwned = {};
      let recovery = null;
      let backdropOwned = [];
      try { walletOwned = wallet.owned() || {}; } catch (e) { walletOwned = {}; }
      try { recovery = backdrops.recovery(); } catch (e) { recovery = null; }
      try { backdropOwned = BACKDROPS.filter((b) => backdrops.owns(b.id)).map((b) => b.id); } catch (e) { backdropOwned = []; }
      const confirm = document.getElementById('gal-confirm');
      const rosterSheet = document.getElementById('roster-sheet');
      const shopSheet = document.getElementById('shop-sheet');
      const shareBar = document.getElementById('gallery-share-ready');
      return {
        current: state.current,
        wallet: {
          balance: wallet.balance(),
          owned: Object.keys(walletOwned || {}),
          unlocks: walletOwned,
        },
        backdrops: {
          chosen: backdrops.chosen().id,
          owned: backdropOwned,
          prices: BACKDROPS.map((b) => ({ id: b.id, name: b.name, price: backdrops.price(b.id), owns: backdrops.owns(b.id) })),
          recovery,
        },
        levels: LEVELS.map((l) => ({ id: l.id, name: l.name, testAccess: levelAccess.testAccess(l.id), owns: shopOwns('levels', l.id) })),
        roster: {
          equipped: roster.selected().id,
          owned: CHARACTERS.filter((c) => roster.owns(c.id)).map((c) => c.id),
          browsed: CHARACTERS[rosterIndex] ? CHARACTERS[rosterIndex].id : null,
        },
        gallery: {
          index: galleryIndex,
          browsedFlyer: CHARACTERS[galleryIndex] ? CHARACTERS[galleryIndex].id : null,
          equippedFlyer: roster.selected().id,
          previewBackdrop: previewedBackdrop().id,
          equippedBackdrop: backdrops.chosen().id,
          pendingScene,
          pendingScenePrice,
          sceneBusy,
          galleryReturn: galleryReturn ? { ...galleryReturn } : null,
          pendingFlyer: rosterPending,
          pendingFlyerPrice: rosterPendingPrice,
          pendingFlyerSource: purchaseSource,
          fullView: galleryFullView,
          shortfallCopy: (document.getElementById('gal-scene-short-copy')?.textContent || '').trim(),
          share: {
            holding: !!galleryShareHold,
            ready: !!galleryShareReady,
            preparing: gallerySharePreparing,
            sharing: galleryShareSharing,
            barVisible: !!shareBar && !shareBar.classList.contains('hidden'),
            last: galleryShareLast ? { ...galleryShareLast } : null,
            capture: lastGalleryCapture ? { ...lastGalleryCapture } : null,
            cancelCount: galleryShareCancelCount,
          },
        },
        modals: {
          open: !!modalLock,
          dialogId: modalLock && modalLock.dialog ? modalLock.dialog.id : null,
          guardMs: modalGuardLeft(),
          activeId: document.activeElement && document.activeElement.id ? document.activeElement.id : null,
          confirm: {
            open: !!confirm && !confirm.classList.contains('hidden'),
            kind: document.getElementById('gal-confirm-kind')?.textContent || '',
            name: document.getElementById('gal-confirm-name')?.textContent || '',
            price: document.getElementById('gal-confirm-price')?.textContent || '',
            balance: document.getElementById('gal-confirm-balance')?.textContent || '',
            after: document.getElementById('gal-confirm-after')?.textContent || '',
            preview: document.getElementById('gal-confirm-preview')?.innerHTML || '',
            previewBg: document.getElementById('gal-confirm-preview')?.style.backgroundImage || '',
            previewLabel: document.getElementById('gal-confirm-preview')?.getAttribute('aria-label') || '',
            dataset: confirm ? { ...confirm.dataset } : {},
            buyDisabled: !!document.getElementById('gal-confirm-buy')?.disabled,
            bucksHidden: !!document.getElementById('gal-confirm-bucks')?.classList.contains('hidden'),
          },
          roster: {
            open: !!rosterSheet && !rosterSheet.classList.contains('hidden'),
            kind: document.getElementById('roster-sheet-kind')?.textContent || '',
            name: document.getElementById('roster-sheet-name')?.textContent || '',
            price: document.getElementById('roster-sheet-price')?.textContent || '',
            balance: document.getElementById('roster-sheet-balance')?.textContent || '',
            after: document.getElementById('roster-sheet-after')?.textContent || '',
            art: (() => {
              const art = document.getElementById('roster-sheet-art');
              const img = art && art.querySelector('img');
              return img ? { hasImg: true, flyer: img.dataset.flyer || '', naturalWidth: img.naturalWidth, srcPrefix: (img.getAttribute('src') || '').slice(0, 26) } : { hasImg: false, text: (art && art.textContent || '').trim() };
            })(),
            dataset: rosterSheet ? { ...rosterSheet.dataset } : {},
            confirmDisabled: !!document.getElementById('roster-sheet-confirm')?.disabled,
            bucksHidden: !!document.getElementById('roster-sheet-bucks')?.classList.contains('hidden'),
          },
          shop: {
            open: !!shopSheet && !shopSheet.classList.contains('hidden'),
            kind: document.getElementById('shop-sheet-kind')?.textContent || '',
            name: document.getElementById('shop-sheet-title')?.textContent || '',
            price: document.getElementById('shop-sheet-price')?.textContent || '',
            balance: document.getElementById('shop-sheet-balance')?.textContent || '',
            after: document.getElementById('shop-sheet-after')?.textContent || '',
            short: document.getElementById('shop-sheet-short')?.textContent || '',
            art: (() => {
              const art = document.getElementById('shop-sheet-art');
              const img = art && art.querySelector('img');
              return img ? { hasImg: true, alt: img.alt || '', html: img.outerHTML.slice(0, 140) } : { hasImg: false, text: (art && art.textContent || '').trim() };
            })(),
            dataset: shopSheet ? { ...shopSheet.dataset } : {},
            confirmDisabled: !!document.getElementById('shop-sheet-confirm')?.disabled,
            confirmHidden: !!document.getElementById('shop-sheet-confirm')?.classList.contains('hidden'),
            bucksHidden: !!document.getElementById('shop-sheet-bucks')?.classList.contains('hidden'),
            pending: shopUI && shopUI.pending ? { ...shopUI.pending } : null,
            pendingPrice: shopUI ? shopUI.pendingPrice : 0,
          },
        },
        purchaseEvents: purchaseEvents.slice(),
      };
    },
    /** dev-only: resolved preview selection, loaded model ids, idle keys and cues. */
    /** dev-only: hold one exact performance frame on a real screen for proof captures */
    performanceFreeze(opts = {}) {
      const which = opts.which === 'roster' || opts.which === 'characters' ? 'roster' : 'gallery';
      if (which === 'gallery' && (galleryShareHold || galleryShareReady)) invalidateGalleryShare();
      if (opts.clear) {
        perfFreeze[which] = null;
        const m = which === 'gallery' ? (gallery && gallery.model) : (rosterView && rosterView.model);
        if (m && m.userData.performance) { m.userData.performance.dispose(); m.userData.performance = null; ensurePerformance(m); }
        if (which === 'gallery') drawGallery(); else drawRoster(performance.now());
        return true;
      }
      perfFreeze[which] = {
        id: opts.id || null,
        t: Math.max(0, Number(opts.t) || 0),
        spin: Number.isFinite(Number(opts.spin)) && opts.spin !== undefined && opts.spin !== null ? Number(opts.spin) : null,
        reduced: !!opts.reduced,
      };
      const model = which === 'gallery' ? (gallery && gallery.model) : (rosterView && rosterView.model);
      if (model && model.userData.performance) model.userData.performance.dispose();
      if (which === 'gallery') drawGallery(); else drawRoster(performance.now());
      return true;
    },
    /**
     * dev-only Phase 9 fit scan: pose the live Gallery/Play skinned hero through
     * its whole routine at `hz` without drawing, and project every 4th vertex at
     * four yaws so the bounds cover the full slow spin.  Returns NDC extremes so
     * the caller can intersect them with the real free viewport after controls.
     */
    performanceScan(which = 'gallery', { hz = 30, stride = 4, yaws = [0, 0.7854, 1.5708, 2.3562] } = {}) {
      const view = which === 'roster' || which === 'characters' ? rosterView : gallery;
      const model = view && view.model;
      const hero = model && model.userData.skinned;
      const cam = view && view.cam;
      if (!hero || !cam || !hasPerformance(hero.id)) return null;
      const def = getPerformance(hero.id);
      const baseRot = model.rotation.y;
      const frames = Math.max(2, Math.ceil(def.duration * hz) + 1);
      const step = Math.max(1, Math.floor(stride));
      const v = new THREE.Vector3();
      let worst = { minX: 9, maxX: -9, minY: 9, maxY: -9, behind: 0, t: 0, yaw: 0 };
      const samples = [];
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      for (let fi = 0; fi < frames; fi++) {
        const t = Math.min(def.duration, fi / hz);
        applyPerformancePose(hero, performancePoseAt(hero.id, t));
        for (const yaw of yaws) {
          model.rotation.y = yaw;
          model.updateMatrixWorld(true);
          let minX = 9, maxX = -9, minY = 9, maxY = -9, behind = 0, n = 0;
          for (const mesh of hero.meshes) {
            const pos = mesh.geometry.attributes.position;
            for (let i = 0; i < pos.count; i += step) {
              v.fromBufferAttribute(pos, i);
              mesh.applyBoneTransform(i, v);
              v.applyMatrix4(mesh.matrixWorld);
              v.project(cam);
              if (v.z > 1 || v.z < -1) behind += 1;
              if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
              if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
              n += 1;
            }
          }
          samples.push({ t, yaw, minX, maxX, minY, maxY, behind, n });
          if (minX < worst.minX) { worst.minX = minX; worst.t = t; worst.yaw = yaw; }
          if (maxX > worst.maxX) worst.maxX = maxX;
          if (minY < worst.minY) worst.minY = minY;
          if (maxY > worst.maxY) worst.maxY = maxY;
        }
      }
      model.rotation.y = baseRot;
      applyPerformancePose(hero, performancePoseAt(hero.id, Math.max(0, def.duration)));
      model.updateMatrixWorld(true);
      const round = (x) => Math.round(x * 1000) / 1000;
      return {
        id: hero.id, hz, frames, yaws: yaws.length, duration: def.duration,
        minX: round(worst.minX), maxX: round(worst.maxX), minY: round(worst.minY), maxY: round(worst.maxY),
        marginX: round(1 - Math.max(Math.abs(worst.minX), Math.abs(worst.maxX))),
        marginY: round(1 - Math.max(Math.abs(worst.minY), Math.abs(worst.maxY))),
        behind: samples.reduce((a, s) => a + s.behind, 0),
        worstT: round(worst.t), worstYaw: round(worst.yaw), aspect: round(cam.aspect),
        n: samples.reduce((a, s) => a + s.n, 0), samples,
      };
    },
    /**
     * dev-only: measure the live hero's real animated reach in its own bind
     * space (radial reach around the turn axis plus vertical bounds) across
     * the whole routine and its idle. Used to fill PLAY_FLYER_REACH.
     */
    performanceReach(which = 'roster', { hz = 30, stride = 4, idleSamples = 16 } = {}) {
      const view = which === 'roster' || which === 'characters' ? rosterView : gallery;
      const model = view && view.model;
      const hero = model && model.userData.skinned;
      if (!hero || !hasPerformance(hero.id)) return null;
      const def = getPerformance(hero.id);
      const baseRot = model.rotation.y;
      const baseViewer = view.viewer ? view.viewer.rotation.y : null;
      const basePos = model.position.clone();
      if (view.viewer) view.viewer.rotation.y = 0;
      model.rotation.y = 0;
      const step = Math.max(1, Math.floor(stride));
      const v = new THREE.Vector3();
      let rMax = 0, yMin = 9, yMax = -9, xMin = 9, xMax = -9, zMin = 9, zMax = -9, n = 0;
      const measure = () => {
        model.updateMatrixWorld(true);
        hero.root.updateMatrixWorld(true);
        for (const mesh of hero.meshes) {
          const pos = mesh.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += step) {
            v.fromBufferAttribute(pos, i);
            mesh.applyBoneTransform(i, v);
            v.applyMatrix4(mesh.matrixWorld);
            const x = v.x - basePos.x;
            const y = v.y - basePos.y;
            const z = v.z - basePos.z;
            const r = Math.hypot(x, z);
            if (r > rMax) rMax = r;
            if (y < yMin) yMin = y;
            if (y > yMax) yMax = y;
            if (x < xMin) xMin = x;
            if (x > xMax) xMax = x;
            if (z < zMin) zMin = z;
            if (z > zMax) zMax = z;
            n += 1;
          }
        }
      };
      const frames = Math.max(2, Math.ceil(def.duration * hz) + 1);
      for (let fi = 0; fi < frames; fi++) {
        applyPerformancePose(hero, performancePoseAt(hero.id, Math.min(def.duration, fi / hz)));
        measure();
      }
      for (let ii = 0; ii < Math.max(1, idleSamples); ii++) {
        applyPerformancePose(hero, idlePoseFor(hero.id, (ii / Math.max(1, idleSamples)) * 2));
        measure();
      }
      if (view.viewer) view.viewer.rotation.y = baseViewer;
      model.rotation.y = baseRot;
      applyPerformancePose(hero, performancePoseAt(hero.id, Math.max(0, def.duration)));
      model.updateMatrixWorld(true);
      const round = (x) => Math.round(x * 1000) / 1000;
      return { id: hero.id, r: round(rMax), yMin: round(yMin), yMax: round(yMax), xMin: round(xMin), xMax: round(xMax), zMin: round(zMin), zMax: round(zMax), n };
    },
    /** dev-only: project the skinned hero into the live screen camera (NDC fit proof) */
    performanceFrameFit(which = 'gallery') {
      const view = which === 'roster' || which === 'characters' ? rosterView : gallery;
      const model = view && view.model;
      const hero = model && model.userData.skinned;
      const cam = view && view.cam;
      if (!hero || !cam) return null;
      cam.updateMatrixWorld(true);
      hero.root.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      let minX = 9, maxX = -9, minY = 9, maxY = -9, behind = 0, n = 0;
      for (const mesh of hero.meshes) {
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i += 2) {
          v.fromBufferAttribute(pos, i);
          mesh.applyBoneTransform(i, v);
          v.applyMatrix4(mesh.matrixWorld);
          v.project(cam);
          if (v.z > 1 || v.z < -1) behind += 1;
          if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
          n += 1;
        }
      }
      const round = (x) => Math.round(x * 1000) / 1000;
      return {
        which: view === rosterView ? 'roster' : 'gallery', n,
        minX: round(minX), maxX: round(maxX), minY: round(minY), maxY: round(maxY), behind,
        marginX: round(1 - Math.max(Math.abs(minX), Math.abs(maxX))),
        marginY: round(1 - Math.max(Math.abs(minY), Math.abs(maxY))),
        aspect: round(cam.aspect),
        camPos: [round(cam.position.x), round(cam.position.y), round(cam.position.z)],
        fov: cam.fov, rotY: round(model.rotation.y), heroScale: [round(hero.root.scale.x), round(hero.root.scale.y), round(hero.root.scale.z)],
      };
    },
    /** dev-only: jump a screen to one flyer (no layout change, no gameplay effect) */
    selectFlyer(id, which = 'gallery') {
      const at = CHARACTERS.findIndex((c) => c.id === id);
      if (at < 0) return false;
      if (which === 'gallery') {
        if (state.current !== 'gallery') return false;
        showGalleryCharacter(at, { silentCue: true });
        return true;
      }
      if (state.current !== 'characters') return false;
      rosterIndex = at;
      rosterSlideDir = 0;
      paintRoster({ immediate: true });
      return true;
    },
    flyerPreviewDebug() {
      const g = gallery && gallery.model;
      const r = rosterView && rosterView.model;
      return {
        current: state.current,
        equippedId: roster.selected().id,
        gallery: {
          index: galleryIndex,
          flyerId: CHARACTERS[galleryIndex] ? CHARACTERS[galleryIndex].id : null,
          modelId: g ? g.userData.modelId || null : null,
          modelKind: g ? g.userData.modelKind || null : null,
          skinnedId: g && g.userData.skinned ? g.userData.skinned.id : null,
          animationKey: g ? g.userData.animationKey || null : null,
          idleKey: g ? g.userData.idleKey || null : null,
          gestureKind: galleryGestureKind,
          gestureActive: !!galleryGestureAt,
          gestureAge: galleryGestureAt ? Math.round(performance.now() - galleryGestureAt) : null,
          spin: state.spin,
          modelSerial: g ? g.userData.serial || null : null,
          accessories: g ? g.userData.accessories || [] : [],
          accessorySockets: g ? g.userData.accessorySockets || {} : {},
          load: { ...flyerPreview.galleryLoad },
          backdrop: previewedBackdrop().id,
          equippedBackdrop: backdrops.chosen().id,
          previewing: previewedBackdrop().id !== backdrops.chosen().id,
          loopCount: galleryLoop,
          performance: performanceSummary(g),
          volumeTwoPreview: !!(g && g.userData.skinned && g.userData.skinned.volumeTwoPreview),
          propAttached: !!(g && g.userData.skinned && g.userData.skinned.volumeTwoPropAttached),
        },
        roster: {
          index: rosterIndex,
          flyerId: CHARACTERS[rosterIndex] ? CHARACTERS[rosterIndex].id : null,
          modelId: r ? r.userData.modelId || null : null,
          modelKind: r ? r.userData.modelKind || null : null,
          skinnedId: r && r.userData.skinned ? r.userData.skinned.id : null,
          animationKey: r ? r.userData.animationKey || null : null,
          idleKey: r ? r.userData.idleKey || null : null,
          gestureKind,
          gestureActive: !!gestureAt,
          gestureAge: gestureAt ? Math.round(performance.now() - gestureAt) : null,
          modelSerial: r ? r.userData.serial || null : null,
          accessories: r ? r.userData.accessories || [] : [],
          accessorySockets: r ? r.userData.accessorySockets || {} : {},
          load: { ...flyerPreview.rosterLoad },
          loopCount: rosterLoop,
          spin: Math.round(rosterSpin * 10000) / 10000,
          performance: performanceSummary(r),
          volumeTwoPreview: !!(r && r.userData.skinned && r.userData.skinned.volumeTwoPreview),
          propAttached: !!(r && r.userData.skinned && r.userData.skinned.volumeTwoPropAttached),
        },
        autoPerf: { ...autoPerf },
        performanceCues: performanceCueLog.slice(-60),
        cues: flyerPreview.cueLog.slice(-60),
      };
    },
    /** dev-only: Choose Your Flyer gesture and viewer-parent proof. */
    rosterGestureDebug() {
      const btn = document.getElementById('roster-face-front');
      const v = rosterView;
      return {
        current: state.current,
        flyerId: CHARACTERS[rosterIndex] ? CHARACTERS[rosterIndex].id : null,
        spin: v ? Math.round(rosterSpin * 100000) / 100000 : null,
        spinDeg: v ? Math.round((rosterSpin * 180 / Math.PI) * 100) / 100 : null,
        dragging: !!rosterPress,
        intent: rosterPress ? rosterPress.intent : null,
        pointerId: rosterPress ? rosterPress.id : null,
        viewerParented: !!(v && v.viewer && v.model && v.model.parent === v.viewer),
        viewerYaw: v && v.viewer ? Math.round(v.viewer.rotation.y * 100000) / 100000 : null,
        modelYaw: v && v.model ? Math.round(v.model.rotation.y * 100000) / 100000 : null,
        faceFrontVisible: !!btn && !btn.classList.contains('hidden'),
      };
    },
    /** dev-only: Choose Your Flyer geometry, copy and model fit proof. */
    rosterLayoutDebug() {
      const rect = (sel) => {
        const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, right: Math.round(r.right * 10) / 10 };
      };
      const el = (id) => document.getElementById(id);
      const canvas = rect('#roster-canvas');
      const sheet = rect('#roster-plate');
      const buy = el('roster-buy');
      const shortEl = el('roster-short');
      const infoSheet = el('roster-info-sheet');
      const model = rosterView && rosterView.model;
      const hero = model && model.userData.skinned;
      let projected = null;
      const cam = rosterView && rosterView.cam;
      if (hero && cam && canvas) {
        try {
          cam.updateMatrixWorld(true);
          hero.root.updateMatrixWorld(true);
          const v = new THREE.Vector3();
          let minX = 9, maxX = -9, minY = 9, maxY = -9, n = 0;
          for (const mesh of hero.meshes) {
            const pos = mesh.geometry.attributes.position;
            for (let i = 0; i < pos.count; i += 4) {
              v.fromBufferAttribute(pos, i);
              mesh.applyBoneTransform(i, v);
              v.applyMatrix4(mesh.matrixWorld);
              v.project(cam);
              if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
              if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
              n += 1;
            }
          }
          projected = {
            n,
            left: Math.round((canvas.x + ((minX + 1) / 2) * canvas.w) * 10) / 10,
            right: Math.round((canvas.x + ((maxX + 1) / 2) * canvas.w) * 10) / 10,
            top: Math.round((canvas.y + ((1 - maxY) / 2) * canvas.h) * 10) / 10,
            bottom: Math.round((canvas.y + ((1 - minY) / 2) * canvas.h) * 10) / 10,
            ndc: { minX: Math.round(minX * 1000) / 1000, maxX: Math.round(maxX * 1000) / 1000, minY: Math.round(minY * 1000) / 1000, maxY: Math.round(maxY * 1000) / 1000 },
          };
        } catch (e) { projected = null; }
      }
      const cs = document.querySelector('.screen.characters');
      const replay = el('roster-replay');
      return {
        current: state.current,
        viewport: { w: window.innerWidth, h: window.innerHeight },
        rects: {
          screen: rect(cs), stage: rect('#roster-stage'), canvas,
          sheet, topbar: rect('.screen.characters .cs-topbar'),
          prev: rect('.screen.characters .cs-arrow.prev'), next: rect('.screen.characters .cs-arrow.next'),
          info: rect('#roster-info'), rarity: rect('#roster-rarity'), name: rect('#roster-name'),
          tagline: rect('#roster-tagline'), infoBtn: rect('#roster-info-btn'),
          rail: rect('#roster-rail'), count: rect('#roster-count'), buy: rect(buy), replay: rect(replay),
          short: shortEl && !shortEl.classList.contains('hidden') ? rect(shortEl) : null,
          sign: rect('.characters .cs-sign'), neon: rect('.characters .cs-neon'),
          faceFront: el('roster-face-front') && !el('roster-face-front').classList.contains('hidden') ? rect(el('roster-face-front')) : null,
          infoSheet: infoSheet && !infoSheet.classList.contains('hidden') ? rect(infoSheet) : null,
        },
        shares: {
          stageOfHeight: canvas && window.innerHeight ? Math.round((canvas.h / window.innerHeight) * 1000) / 1000 : null,
          sheetOfHeight: sheet && window.innerHeight ? Math.round((sheet.h / window.innerHeight) * 1000) / 1000 : null,
        },
        safe: rosterView && rosterView.safe ? { ...rosterView.safe } : null,
        fit: rosterView && rosterView.fit ? rosterView.fit : null,
        projected,
        copy: {
          rarity: el('roster-rarity')?.textContent.trim() || '',
          name: el('roster-name')?.textContent.trim() || '',
          tagline: el('roster-tagline')?.textContent.trim() || '',
          buy: buy ? buy.textContent.trim() : '',
          short: shortEl && !shortEl.classList.contains('hidden') ? shortEl.textContent.trim() : '',
          quote: el('roster-quote')?.textContent.trim() || '',
          bio: el('roster-bio')?.textContent.trim() || '',
        },
        classes: {
          buy: buy ? buy.className : '',
          replay: replay ? replay.className : '',
          infoSheetHidden: !!infoSheet && infoSheet.classList.contains('hidden'),
          modal: modalLock && modalLock.dialog ? modalLock.dialog.id : null,
        },
        ownership: {
          flyer: CHARACTERS[rosterIndex] ? CHARACTERS[rosterIndex].id : null,
          equipped: roster.selected().id,
          owns: CHARACTERS[rosterIndex] ? roster.owns(CHARACTERS[rosterIndex].id) : false,
          selected: CHARACTERS[rosterIndex] ? roster.selected().id === CHARACTERS[rosterIndex].id : false,
          balance: wallet.balance(),
        },
        rotation: Math.round(rosterSpin * 10000) / 10000,
        modelYaw: model ? Math.round(model.rotation.y * 1000) / 1000 : null,
        viewerYaw: rosterView && rosterView.viewer ? Math.round(rosterView.viewer.rotation.y * 1000) / 1000 : null,
        viewerParented: !!(rosterView && rosterView.viewer && model && model.parent === rosterView.viewer),
        autoPerf: { ...autoPerf },
        sign: {
          tubes: [...document.querySelectorAll('.characters .cs-neon .n')].map((n) => ({
            cls: n.getAttribute('class'), paths: n.querySelectorAll('path').length, fault: n.classList.contains('is-fault'),
          })),
          brownout: !!document.querySelector('.characters .cs-neon.is-brownout'),
          ringFault: !!document.querySelector('.characters .cs-sign.is-ring-fault'),
        },
        reducedMotion: stillMotion(),
      };
    },
    /** dev-only: photo-studio layout, preview, drawer and full-view state. */
    galleryStudioDebug() {
      const screen = galleryScreen();
      const rect = (id) => {
        const el = document.getElementById(id);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
      };
      const tray = document.getElementById('gallery-scenes');
      const confirm = document.getElementById('gal-confirm');
      const shortEl = document.getElementById('gal-scene-short');
      const arrowNext = document.getElementById('gallery-next');
      const arrowPrev = document.getElementById('gallery-prev');
      const hitAt = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit ? (hit.id || (typeof hit.className === 'string' ? hit.className : hit.tagName) || hit.tagName) : null;
      };
      return {
        current: state.current,
        previewId: previewedBackdrop().id,
        equippedId: backdrops.chosen().id,
        previewing: previewedBackdrop().id !== backdrops.chosen().id,
        drawerOpen: galleryDrawerOpen,
        filter: galleryFilter,
        infoOpen: galleryInfoOpen,
        fullView: galleryFullView,
        confirmOpen: !!confirm && !confirm.classList.contains('hidden'),
        pendingScene,
        shortfall: shortEl && !shortEl.classList.contains('hidden') ? shortEl.textContent.trim() : '',
        cards: tray ? [...tray.querySelectorAll('.gal-card')].map((c) => ({ id: c.dataset.scene, cls: c.className, status: c.querySelector('.gal-status')?.textContent.trim(), action: c.querySelector('.gal-card-action')?.textContent.trim() || '' })) : [],
        scroll: tray ? { top: Math.round(tray.scrollTop), left: Math.round(tray.scrollLeft), sw: tray.scrollWidth, sh: tray.scrollHeight, cw: tray.clientWidth, ch: tray.clientHeight } : null,
        rects: {
          stage: rect('gallery-stage'), canvas: rect('gallery-canvas'), dock: rect('gallery-dock'), drawer: rect('gallery-drawer'),
          top: rect('gallery-top'), prev: rect('gallery-prev'), next: rect('gallery-next'), confirm: rect('gal-confirm'),
          info: rect('gallery-info-pop'), previewPill: rect('gallery-preview-pill'),
        },
        hits: { prev: hitAt(arrowPrev), next: hitAt(arrowNext) },
        vars: screen ? {
          arrowLeft: screen.style.getPropertyValue('--arrow-left'), arrowRight: screen.style.getPropertyValue('--arrow-right'),
          arrowTop: screen.style.getPropertyValue('--arrow-top'), topRight: screen.style.getPropertyValue('--gallery-top-right'),
          cvX: screen.style.getPropertyValue('--cv-x'), cvY: screen.style.getPropertyValue('--cv-y'),
          cvW: screen.style.getPropertyValue('--cv-w'), cvH: screen.style.getPropertyValue('--cv-h'),
        } : null,
        classes: screen ? screen.className : '',
        backdropScene: document.getElementById('gallery-backdrop')?.dataset.scene || null,
        previewScene: document.getElementById('gallery-backdrop-preview')?.dataset.scene || null,
        previewLayerOn: !!document.getElementById('gallery-backdrop-preview')?.classList.contains('on'),
        crop: { base: document.getElementById('gallery-backdrop')?.dataset.targetY || null, preview: document.getElementById('gallery-backdrop-preview')?.dataset.targetY || null },
        fit: gallery && gallery.fit ? gallery.fit : null,
        wallet: wallet.balance(),
      };
    },
    /** dev-only: object identity of the current preview actors. */
    flyerModelIdentity() {
      const g = gallery && gallery.model;
      const r = rosterView && rosterView.model;
      return {
        gallery: g ? { uuid: g.uuid, serial: g.userData.serial, kind: g.userData.modelKind } : null,
        roster: r ? { uuid: r.uuid, serial: r.userData.serial, kind: r.userData.modelKind } : null,
      };
    },
    /** the medal card at the end of a challenge */
    showChallengeResult(data) {
      showChallengeResult(data);
    },
    hideChallengeResult,
    /**
     * One line of answer on the pause card itself — a toast belongs to the HUD,
     * which is behind this card, so a message sent there would be invisible.
     */
    pauseNotice(text) {
      const note = document.getElementById('pause-note');
      if (!note) return;
      if (pauseNoteTimer) clearTimeout(pauseNoteTimer);
      if (!note.dataset.rest) note.dataset.rest = note.textContent;
      note.textContent = text;
      note.classList.add('is-alert');
      pauseNoteTimer = setTimeout(() => {
        note.textContent = note.dataset.rest || '';
        note.classList.remove('is-alert');
        pauseNoteTimer = 0;
      }, 3800);
    },

    showPause() {
      show('pause');
    },
    start({ skipSplash = false } = {}) {
      // a level switch reloads the page and already knows where it is going: no
      // studio card, no title screen, just the sling the player asked for
      if (skipSplash) {
        retireBootCard();
        show(null);
        return;
      }
      show('splash');
    },
    /** the roster renders a live 3D model, so nothing is pre-baked */
    fillPortrait() {},
    tick() {
      // the production card runs its own clock and calls back when it is done
    },
  };
}
