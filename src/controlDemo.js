// How to Play demonstrations, Phase 27.
//
// Each row carries one illustrated phone demo: an original fingertip and
// partial hand (rounded pad, nail, first joint, soft cast shadow), one subtle
// ring on the exact screen contact point, and a staged loop that shows
// approach, touch, hold or drag, release and result. The same SVG doubles as
// the reduced-motion still frame set: CSS pauses the loop at chosen times, so
// every pose in the reduced-motion stepper is a real frame of the same art.
//
// The OUCH meter is drawn on swim, look and lunge rows: swim and look keep all
// four charges lit, while lunge spends one on a quick swipe and lights it back
// when the lunge hits a prop.

const VIEW = '12 0 72 96';

const PHONE = `
  <rect x="23" y="2" width="50" height="72" rx="11" fill="#0b1117" stroke="#3d4d5b" stroke-width="1.5"/>
  <rect x="26.4" y="5" width="43.2" height="65.6" rx="8" fill="url(#screen__K__)"/>
  <path d="M27.4 14.2 C27.4 9 30 6.1 34.4 6.1 H41" stroke="#ffffff" stroke-width=".7" stroke-linecap="round" opacity=".16" fill="none"/>
  <rect x="43" y="6.5" width="10" height="1.7" rx=".85" fill="#40505f"/>
  <rect x="43.4" y="68.8" width="9.2" height="1.1" rx=".55" fill="#ffffff" opacity=".16"/>
`;

const DEFS = `
  <defs>
    <linearGradient id="screen__K__" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#233649"/>
      <stop offset=".55" stop-color="#162534"/>
      <stop offset="1" stop-color="#0b1620"/>
    </linearGradient>
    <linearGradient id="skin__K__" x1="0.1" y1="0.02" x2="0.94" y2="0.96">
      <stop offset="0" stop-color="#fde0c4"/>
      <stop offset=".3" stop-color="#f5c69f"/>
      <stop offset=".66" stop-color="#df9d6e"/>
      <stop offset="1" stop-color="#b77442"/>
    </linearGradient>
    <linearGradient id="skinBack__K__" x1="0.12" y1="0" x2="0.88" y2="1">
      <stop offset="0" stop-color="#d99a70"/>
      <stop offset=".55" stop-color="#bd7d52"/>
      <stop offset="1" stop-color="#8c532e"/>
    </linearGradient>
    <linearGradient id="skinEdge__K__" x1="0" y1="0" x2="1" y2="0">
      <stop offset=".16" stop-color="#6d3415" stop-opacity="0"/>
      <stop offset=".66" stop-color="#6d3415" stop-opacity=".16"/>
      <stop offset="1" stop-color="#6d3415" stop-opacity=".52"/>
    </linearGradient>
    <radialGradient id="nail__K__" cx="0.38" cy="0.26" r="0.82">
      <stop offset="0" stop-color="#fff0e6" stop-opacity=".98"/>
      <stop offset=".7" stop-color="#f9cfb4" stop-opacity=".94"/>
      <stop offset="1" stop-color="#da9b76" stop-opacity=".9"/>
    </radialGradient>
    <radialGradient id="pad__K__" cx="0.46" cy="0.35" r="0.7">
      <stop offset="0" stop-color="#fff3e5" stop-opacity=".85"/>
      <stop offset=".7" stop-color="#f9d9bf" stop-opacity=".45"/>
      <stop offset="1" stop-color="#f3c8a7" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="tipShadow__K__">
      <stop offset="0" stop-color="#000" stop-opacity=".58"/>
      <stop offset=".62" stop-color="#000" stop-opacity=".24"/>
      <stop offset="1" stop-color="#000" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft__K__" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation=".8"/>
    </filter>
    <filter id="cast__K__" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="1.5"/>
    </filter>
  </defs>`;

// The finger silhouette: rounded tip at (0 0), pad, nail, first joint crease,
// second joint, knuckle and a partial hand with a thumb and two curled fingers.
const FINGER_SHAPE = 'M 0 -0.4 C -3.1 -0.4 -4.9 1.0 -5.2 3.3 C -5.5 5.4 -5.1 7.5 -4.9 9.4 C -4.7 11.4 -5.3 13.2 -5.3 15.2 C -5.3 17.5 -5.0 19.4 -5.2 21.4 C -5.4 23.8 -5.6 26.0 -5.7 28.8 L 5.7 28.8 C 5.6 26.0 5.4 23.8 5.2 21.4 C 5.0 19.4 5.3 17.5 5.3 15.2 C 5.3 13.2 4.7 11.4 4.9 9.4 C 5.1 7.5 5.5 5.4 5.2 3.3 C 4.9 1.0 3.1 -0.4 0 -0.4 Z';

const FINGER = `
  <g class="finger">
    <defs>
      <path id="fingerShape__K__" d="${FINGER_SHAPE}"/>
      <clipPath id="fingerClip__K__"><use href="#fingerShape__K__"/></clipPath>
    </defs>
    <g class="finger-rig">
      <g transform="rotate(9)">
        <!-- partial hand: back of the hand, thumb edge and two curled fingers -->
        <g class="finger-hand" transform="translate(0 26.8)">
          <path d="M -6.2 0 C -9.8 1.4 -12.6 4.6 -13 8.8 C -13.4 13.4 -12 17.6 -11.2 23.2 L -9.4 29 L 10.6 29 L 11.8 22.4 C 12.6 17 12.8 11.8 11.6 8 C 10.4 4.2 7.6 1.4 5.4 0 Z" fill="url(#skinBack__K__)" stroke="#7f4825" stroke-width=".55" stroke-opacity=".55"/>
          <path d="M 5.4 -1.6 C 8.8 -1.8 11.4 .6 11.6 4 C 11.8 7.4 9.8 9.8 7.4 10.2 C 6.0 9.2 5.2 7.2 5.2 4.8 Z" fill="url(#skin__K__)" stroke="#8f5227" stroke-width=".5" stroke-opacity=".48"/>
          <path d="M 7.9 12.2 C 10.6 12.4 12.2 14.8 11.8 17.8 C 11.4 20.8 9.2 22.4 7.0 22.0 C 6.2 20.2 6.2 17.4 6.8 15.2 Z" fill="url(#skinBack__K__)" stroke="#7f4825" stroke-width=".5" stroke-opacity=".45"/>
          <path d="M -6.4 2.0 C -9.8 1.8 -12.8 4.2 -13.8 7.8 C -14.8 11.4 -13.8 15.2 -11.6 16.8 C -10.0 15.2 -9.6 12.4 -8.4 10.2 C -7.8 8.0 -7.2 5.0 -6.4 2.0 Z" fill="url(#skinBack__K__)" stroke="#7f4825" stroke-width=".5" stroke-opacity=".5"/>
          <path d="M -8.8 6.2 C -10.4 7.8 -11.2 10.2 -11.2 12.4" stroke="#fff3e6" stroke-width=".55" stroke-opacity=".26" fill="none" stroke-linecap="round"/>
          <path d="M -5.8 1.4 q 5.8 2.2 11.4 0" stroke="#6f3c1d" stroke-width="1.05" stroke-opacity=".3" fill="none" stroke-linecap="round"/>
          <path d="M -10.2 18.4 q 10.2 3 20.2 -.4" stroke="#6f3c1d" stroke-width=".85" stroke-opacity=".2" fill="none" stroke-linecap="round"/>
          <path d="M 7.4 6.8 q 2.2 1 1.8 3.2" stroke="#fff3e6" stroke-width=".5" stroke-opacity=".2" fill="none" stroke-linecap="round"/>
        </g>

        <!-- the digit's own soft shadow thrown across the glass -->
        <g class="finger-shadow" transform="translate(2.8 2.2)" opacity=".3">
          <use href="#fingerShape__K__" fill="#02060a" filter="url(#cast__K__)"/>
        </g>

        <g class="finger-body">
          <use href="#fingerShape__K__" fill="url(#skin__K__)" stroke="#9c5d30" stroke-width=".55" stroke-opacity=".55"/>
          <g clip-path="url(#fingerClip__K__)">
            <rect x="-5.4" y="-1" width="2.2" height="31" fill="#fff8ef" opacity=".2"/>
            <rect x="1.8" y="-1" width="4.4" height="31" fill="url(#skinEdge__K__)"/>
            <ellipse cx="-0.4" cy="21.5" rx="4.6" ry="4.4" fill="#8f4f26" opacity=".12"/>
          </g>

          <!-- rounded pad that lands on the glass -->
          <ellipse class="pad" cx="0" cy="2.4" rx="5.0" ry="3.9" fill="url(#pad__K__)"/>
          <path d="M -4.6 5.0 q 4.6 2.4 9.2 -.2" stroke="#bd7343" stroke-width=".65" stroke-opacity=".32" fill="none" stroke-linecap="round"/>

          <!-- nail at the tip, with cuticle and soft highlight -->
          <path class="nail" d="M -2.9 5.4 C -2.7 4.8 -1.4 4.4 0 4.4 C 1.4 4.4 2.7 4.8 2.9 5.4 L 3.1 9.0 C 3.2 10.0 2.4 10.7 1.2 10.8 L -1.2 10.8 C -2.4 10.7 -3.2 10.0 -3.1 9.0 Z" fill="url(#nail__K__)" stroke="#bd7850" stroke-width=".35" stroke-opacity=".72"/>
          <path d="M -2.4 5.6 q 2.4 -.75 4.8 0" stroke="#fff" stroke-width=".45" stroke-opacity=".7" fill="none" stroke-linecap="round"/>
          <path d="M -2.6 10.2 q 2.6 .75 5.2 -.05" stroke="#b56f40" stroke-width=".55" stroke-opacity=".45" fill="none" stroke-linecap="round"/>

          <!-- first joint crease -->
          <path class="joint-first" d="M -4.75 13.4 q 4.75 1.9 9.5 0" stroke="#9b5628" stroke-width=".85" stroke-opacity=".48" fill="none" stroke-linecap="round"/>
          <path d="M -4.55 14.5 q 4.55 1.7 9.1 0" stroke="#fff3e6" stroke-width=".45" stroke-opacity=".24" fill="none" stroke-linecap="round"/>
          <!-- second joint -->
          <path d="M -5.0 23.6 q 5.0 2.0 10 0" stroke="#9b5628" stroke-width=".9" stroke-opacity=".4" fill="none" stroke-linecap="round"/>
          <path d="M -4.8 24.8 q 4.8 1.8 9.6 0" stroke="#fff3e6" stroke-width=".45" stroke-opacity=".2" fill="none" stroke-linecap="round"/>
          <ellipse cx="-1.6" cy="18.6" rx="1.7" ry="4.2" fill="#fff" opacity=".08"/>
        </g>
      </g>
    </g>
  </g>`;

// The subtle ring sits under the pad, exactly at the screen's contact point,
// and moves with the finger for the whole touch, hold and drag.
const TOUCH_RING = `
  <g class="touch-marker">
    <g class="touch-scale">
      <circle cx="0" cy="0" r="10.2" fill="#ffd27a" opacity=".12"/>
      <circle class="touch-ring" cx="0" cy="0" r="7.7" fill="none" stroke="#ffe3ae" stroke-width=".95" stroke-opacity=".86"/>
      <circle class="touch-ring-inner" cx="0" cy="0" r="4.3" fill="none" stroke="#ffd27a" stroke-width=".55" stroke-opacity=".48" stroke-dasharray="2.2 2.4"/>
      <circle class="contact-point" cx="0" cy="0" r="1.35" fill="#fff4d6" opacity=".95"/>
    </g>
  </g>`;

const METER = `
  <g class="meter">
    <rect x="36.2" y="9.2" width="23.6" height="6.8" rx="3.4" fill="#071017" opacity=".74" stroke="#ffb02e38" stroke-width=".6"/>
    <circle class="pip" cx="39.9" cy="12.6" r="2.05"/>
    <circle class="pip" cx="45.3" cy="12.6" r="2.05"/>
    <circle class="pip" cx="50.7" cy="12.6" r="2.05"/>
    <circle class="pip p4" cx="56.1" cy="12.6" r="2.05"/>
  </g>`;

const LAYERS = {
  // Pull the pouch back, let go, the body flies. Closer to the bottom of the
  // screen is the contact point; the flight stays clear above the fingertip.
  fling: `
    <circle class="sling-anchor" cx="48" cy="35" r="6.4" fill="none" stroke="#ffb02e" stroke-width=".8" stroke-opacity=".42" stroke-dasharray="1.8 2"/>
    <path class="pull" d="M 48 36 L 39.4 54" stroke="#ffd27a" stroke-width="2" stroke-linecap="round" stroke-dasharray="4.4 3.4" fill="none"/>
    <g class="launch">
      <path d="M 51 30 Q 57 21 65 15" stroke="#7fe3a8" stroke-width="2.3" stroke-linecap="round" fill="none"/>
      <path d="M 65 15 l-7.4 1.6 M 65 15 l-1.7 7.4" stroke="#7fe3a8" stroke-width="2.3" stroke-linecap="round" fill="none"/>
    </g>
    <circle class="body" cx="48" cy="35" r="4.4" fill="#8fd3ff" stroke="#e6f6ff" stroke-width=".7" stroke-opacity=".8"/>
    <circle class="pouch" cx="48" cy="35" r="7.4" fill="none" stroke="#ffb02e" stroke-width="1.2" stroke-opacity=".8"/>
    ${TOUCH_RING}
    ${FINGER}`,

  // Drag sideways in the aim phase: the camera pans and the heading swings the
  // opposite way to the pull, with the body ready to fly along that heading.
  aim: `
    <g class="horizon">
      <path d="M 30 27 Q 48 21.5 66 27" stroke="#9fb2c4" stroke-width="1.8" stroke-linecap="round" fill="none"/>
      <path d="M 33 34 H 63" stroke="#6f8497" stroke-width=".8" stroke-linecap="round" opacity=".55"/>
      <path d="M 34 23 v-3.4 M 62 23 v-3.4" stroke="#7f93a4" stroke-width="1.3" stroke-linecap="round"/>
    </g>
    <g class="aim-swing">
      <path d="M 33.4 22.5 Q 27.6 27 33.4 31.5" stroke="#7fe3a8" stroke-width="1.7" stroke-linecap="round" fill="none" opacity=".9"/>
      <path d="M 62.6 22.5 Q 68.4 27 62.6 31.5" stroke="#7fe3a8" stroke-width="1.7" stroke-linecap="round" fill="none" opacity=".9"/>
    </g>
    <g class="aim-heading">
      <path d="M 48 40 V 21" stroke="#7fe3a8" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="3.2 2.6" fill="none"/>
      <path d="M 48 20.5 l-3.2 5 M 48 20.5 l3.2 5" stroke="#7fe3a8" stroke-width="1.9" stroke-linecap="round" fill="none"/>
    </g>
    <circle class="sling-anchor" cx="48" cy="40" r="6.2" fill="none" stroke="#ffb02e" stroke-width=".8" stroke-opacity=".45" stroke-dasharray="1.8 2"/>
    <circle class="body" cx="48" cy="40" r="4.4" fill="#8fd3ff" stroke="#e6f6ff" stroke-width=".7" stroke-opacity=".8"/>
    ${TOUCH_RING}
    ${FINGER}`,

  // In the air, hold and drag to lean the flight. The curved trail and the
  // flight path remain above and ahead of the fingertip.
  steer: `
    <path class="trail" d="M 30 57 Q 36 27 65.5 17" stroke="#7fe3a8" stroke-width="2" stroke-linecap="round" stroke-dasharray="4.6 4" fill="none"/>
    <path class="trail-tip" d="M 65.5 17 l-7.2 1.2 M 65.5 17 l-1.5 7.2" stroke="#7fe3a8" stroke-width="2" stroke-linecap="round" fill="none"/>
    <g class="air-guides" stroke="#8fd3ff" stroke-width="1.25" stroke-linecap="round" fill="none">
      <path d="M 34.6 49 h-3.4 M 32 49 l2 -2 M 32 49 l2 2" opacity=".55"/>
      <path d="M 44.8 37 v-3.4 M 44.8 35 l-2 2 M 44.8 35 l2 2" opacity=".7"/>
      <path d="M 52.8 33 h3.4 M 55 33 l-2 -2 M 55 33 l-2 2" opacity=".7"/>
    </g>
    <circle class="body" cx="31" cy="57" r="4.4" fill="#8fd3ff" stroke="#e6f6ff" stroke-width=".7" stroke-opacity=".8"/>
    ${TOUCH_RING}
    ${FINGER}`,

  // Water is a directional hold: the finger rests toward the lower left, the
  // arrow points where the body swims, and all four OUCH pips stay lit.
  swim: `
    <g class="waves" fill="none" stroke-linecap="round">
      <path d="M 29 24 q 4.4 -2.8 8.8 0 t 8.8 0 t 8.8 0 t 8.8 0" stroke="#4fb6e0" stroke-width="1.55" opacity=".62"/>
      <path d="M 29 62 q 4.4 -2.8 8.8 0 t 8.8 0 t 8.8 0 t 8.8 0" stroke="#4fb6e0" stroke-width="1.55" opacity=".42"/>
      <path d="M 34 67 q 4 -2.4 8 0 t 8 0 t 8 0" stroke="#4fb6e0" stroke-width="1.3" opacity=".3"/>
    </g>
    ${METER}
    <g class="swim-move">
      <circle class="body" cx="51" cy="29" r="4.3" fill="#8fd3ff" stroke="#e6f6ff" stroke-width=".7" stroke-opacity=".8"/>
      <path class="swimarrow" d="M 46 34 L 37 44" stroke="#7fe3a8" stroke-width="2.1" stroke-linecap="round" fill="none"/>
      <path class="swimarrow" d="M 37.4 43.6 l 1.2 -5.6 M 37.4 43.6 l 5.4 -2" stroke="#7fe3a8" stroke-width="2.1" stroke-linecap="round" fill="none"/>
    </g>
    ${TOUCH_RING}
    ${FINGER}`,

  // On the ground a quick swipe spends one OUCH. The spent pip dims, then the
  // lunge hits a crate and the pip lights back up: impacts hand OUCH back.
  lunge: `
    ${METER}
    <circle class="pip-glow" cx="56.1" cy="12.6" r="4.9" fill="none" stroke="#7fe3a8" stroke-width="1" opacity="0"/>
    <g class="lunge-streak" stroke="#ffd27a" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0">
      <path d="M 36 50 H 49"/>
      <path d="M 41 46.6 H 47"/>
      <path d="M 41 53.4 H 47"/>
    </g>
    <g class="crate">
      <rect x="52.4" y="22" width="14.2" height="14.2" rx="2.4" fill="#c98c4a" stroke="#8a5a28" stroke-width="1.3"/>
      <path d="M 52.4 29.1 H 66.6 M 59.5 22 V 36.2" stroke="#8a5a28" stroke-width="1.15"/>
      <path d="M 54.4 24 l 10 10" stroke="#f0c080" stroke-width=".8" opacity=".55"/>
    </g>
    <g class="stars" fill="#ffd45e">
      <path class="star s1" d="M 62.4 17.4 l 1.4 3 3 1.4 -3 1.4 -1.4 3 -1.4 -3 -3 -1.4 3 -1.4z"/>
      <path class="star s2" d="M 50.4 17.8 l 1 2.2 2.2 1 -2.2 1 -1 2.2 -1 -2.2 -2.2 -1 2.2 -1z"/>
    </g>
    <g class="lunge-path">
      <path d="M 42 46 Q 48 39 55 33" stroke="#7fe3a8" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="3.2 2.8" fill="none"/>
    </g>
    <circle class="body" cx="40" cy="43.4" r="4.3" fill="#8fd3ff" stroke="#e6f6ff" stroke-width="1.6" stroke-opacity=".78"/>
    ${TOUCH_RING}
    ${FINGER}`,

  // Press and hold still, then drag: the camera swings with no OUCH spent.
  // All four pips stay lit through the still hold and the camera drag.
  look: `
    ${METER}
    <g class="look-scene">
      <path d="M 30 26.5 Q 48 23 66 26.5" stroke="#9fb2c4" stroke-width="1.8" stroke-linecap="round" fill="none"/>
      <rect x="33.4" y="19.4" width="5.2" height="7" rx=".8" fill="#3d5266" opacity=".75"/>
      <rect x="40.2" y="16.8" width="6.4" height="9.6" rx=".8" fill="#48617a" opacity=".8"/>
      <rect x="48.8" y="18.8" width="4.8" height="7.6" rx="8" fill="#3d5266" opacity=".72"/>
      <rect x="56" y="20.4" width="6.2" height="6" rx=".8" fill="#48617a" opacity=".7"/>
      <path d="M 30 32 H 66" stroke="#6f8497" stroke-width=".8" opacity=".5" stroke-linecap="round"/>
    </g>
    <g class="orbit">
      <ellipse cx="48" cy="40.2" rx="15.2" ry="5.4" fill="none" stroke="#7fe3a8" stroke-width="1.8" stroke-dasharray="5.2 3.8" stroke-linecap="round"/>
      <path d="M 63.2 40.2 l-3.2 -4.4 M 63.2 40.2 l-5 1.4" stroke="#7fe3a8" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    </g>
    <circle class="body" cx="48" cy="40.2" r="4.2" fill="#8fd3ff" stroke="#e6f6ff" stroke-width=".7" stroke-opacity=".8"/>
    ${TOUCH_RING}
    ${FINGER}`,

  // A hard launch into a crate, stars and a combo multiplier, then a second
  // prop joins the chain. The pull and flight stay clear above the fingertip.
  score: `
    <path class="pull" d="M 48 36 L 41.4 52.4" stroke="#ffd27a" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="4.2 3.4" fill="none"/>
    <path class="chain" d="M 52.4 27 Q 44 16.6 36.6 24.4" stroke="#7fe3a8" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 2.8" fill="none"/>
    <g class="crate">
      <rect x="52.4" y="21" width="14.2" height="14.2" rx="2.4" fill="#c98c4a" stroke="#8a5a28" stroke-width="1.3"/>
      <path d="M 52.4 28.1 H 66.6 M 59.5 21 V 35.2" stroke="#8a5a28" stroke-width="1.15"/>
      <path d="M 54.4 23 l 10 10" stroke="#f0c080" stroke-width=".8" opacity=".55"/>
    </g>
    <g class="cone">
      <path d="M 36.4 38.4 l 2.7 -6.4 h 1.8 l 2.7 6.4 Z" fill="#ff8a3d" stroke="#b7561d" stroke-width=".7"/>
      <path d="M 35.2 38.4 h 9.6" stroke="#b7561d" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M 38.1 35.4 h 4.2" stroke="#ffe0b8" stroke-width="1.1"/>
    </g>
    <g class="stars" fill="#ffd45e">
      <path class="star s1" d="M 63 15.6 l 1.5 3.2 3.2 1.5 -3.2 1.5 -1.5 3.2 -1.5 -3.2 -3.2 -1.5 3.2 -1.5z"/>
      <path class="star s2" d="M 49.6 18.2 l 1.1 2.4 2.4 1.1 -2.4 1.1 -1.1 2.4 -1.1 -2.4 -2.4 -1.1 2.4 -1.1z"/>
      <path class="star s3" d="M 58.2 39.2 l 1 2.2 2.2 1 -2.2 1 -1 2.2 -1 -2.2 -2.2 -1 2.2 -1z"/>
    </g>
    <text class="combo-text" x="48" y="15.4" text-anchor="middle" font-size="4.6" font-weight="900" letter-spacing=".25" fill="#ffe14a">COMBO x1.5</text>
    <circle class="sling-anchor" cx="48" cy="36" r="6.2" fill="none" stroke="#ffb02e" stroke-width=".8" stroke-opacity=".45" stroke-dasharray="1.8 2"/>
    <circle class="body" cx="48" cy="36" r="4.3" fill="#8fd3ff" stroke="#e6f6ff" stroke-width=".7" stroke-opacity=".8"/>
    ${TOUCH_RING}
    ${FINGER}`,
};

// Still-frame offsets (seconds) for each loop: touch, action / hold or drag,
// result. They are frames of the same keyframe loop, paused by CSS.
const STILLS = {
  fling: [0.72, 1.78, 3.25],
  aim: [0.68, 1.42, 3.22],
  steer: [0.62, 1.58, 3.12],
  swim: [0.62, 1.72, 3.12],
  lunge: [0.46, 0.92, 2.6],
  look: [0.66, 2.12, 3.72],
  score: [0.56, 1.34, 2.74],
};
const STILL_DEFAULT = { fling: 2, aim: 1, steer: 2, swim: 1, lunge: 2, look: 1, score: 2 };

/** Markup for one demo, ready to drop into a control row. */
export function ctrlDemo(kind) {
  const layer = LAYERS[kind];
  if (!layer) return '';
  const stills = STILLS[kind] || [0.6, 1.5, 2.6];
  const def = STILL_DEFAULT[kind] ?? 1;
  const art = `${DEFS}${PHONE}${layer}`.split('__K__').join(kind);
  return `<div class="ctrl-demo ${kind}" data-lesson="${kind}" data-stills="${stills.join(',')}" data-still-default="${def}" aria-hidden="true"><svg class="ctrl-anim" viewBox="${VIEW}" preserveAspectRatio="xMidYMid meet">${art}</svg><span class="ctrl-demo-badge"></span></div>`;
}

export const CONTROL_DEMO_STILLS = STILLS;
export const CONTROL_DEMO_STILL_DEFAULT = STILL_DEFAULT;
