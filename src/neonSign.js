// The OUCH sign is a hanging object now.
//
// The wordmark itself is untouched: same markup, same tubes, same board. What
// this adds is the rig behind it — two cables to the wall, a spring that lets the
// board swing, a drag that grabs it, a throw that keeps its momentum, and a tube
// temperature that climbs from a nudge to a full-blown shaking fit and settles
// back to the exact colours it shipped with.
//
// Menu only: it is attached while the title screen is up, and stops dead (and
// resets the board) the moment the player leaves the menu.

const REST_TILT = -2; // degrees: the sign's own tilt, unchanged from the art
// Travel is measured from the real layout in measure(), not capped at a fixed
// number of pixels: on a phone the board is almost as wide as the screen, so a
// short fixed limit made every diagonal pull feel like a sideways nudge. These
// are only the outer guards, for a screen with room to spare.
const MAX_UP = 260;
const MAX_DOWN = 220;
// how much of the board must stay on screen when it is dragged to the side, and
// the widest a sideways pull may ever get (a share of the board's own width)
const KEEP_ON_SCREEN = 0.3;
const MAX_X_RATIO = 1.1;
// the lean, yaw and pitch a hard pull can reach, and the hard stop behind them
const LEAN_SOFT = 30;
const LEAN_HARD = 48;
const YAW_SOFT = 26;
const YAW_HARD = 40;
const PITCH_SOFT = 20;
const PITCH_HARD = 30;
// how much the strings bow while the board is pulled away from home
const BOW_MAX = 16;
// The easter egg: a genuinely violent shake has to be *held* before the sign
// gives up its one secret. A couple of seconds of full heat is a real effort on a
// phone, so it stays a discovery rather than a thing that happens every time.
const FURY_NEED = 2.6; // seconds of near-maximum shaking
const RAINBOW_TIME = 1.8; // and how long the flash lasts

// The four tube colours exactly as the stylesheet paints them, and where each one
// goes when the sign is being shaken hard: brighter glass, a white-hot rim.
const BASE = [
  ['#ff4d8d', '#a1003a', '#ffe1ec'],
  ['#24e7ff', '#007d95', '#e0fbff'],
  ['#c6ff3d', '#527a00', '#f4ffd6'],
  ['#ff8a2b', '#8f3b00', '#ffe3c6'],
];
// Overdriven, not washed out: the glass gets brighter but keeps its gas colour,
// and only the halo goes white.
const HOT = [
  ['#ff6ba6', '#c40046', '#fff0f5'],
  ['#5ceeff', '#00a8c6', '#eefeff'],
  ['#d6ff72', '#7cc000', '#f7ffe8'],
  ['#ffa85c', '#c34e00', '#fff3e6'],
];

// The eight gases the sign can be driven through when it is really being shaken.
// Each carries its tube, the shadow it throws and its white-hot core, so a colour
// swap keeps the neon construction instead of just tinting the type.
const NEON = [
  ['#2f6bff', '#0a2a8a', '#dbe6ff'], // electric blue
  ['#ff2d95', '#8a003f', '#ffdcea'], // hot pink
  ['#a13cff', '#43137a', '#efdcff'], // purple
  ['#39ff5c', '#0d7a24', '#ddffe4'], // neon green
  ['#ff2a2a', '#8a0000', '#ffdede'], // bright red
  ['#ff7a1a', '#8a3a00', '#ffe6d1'], // orange
  ['#2ef2ff', '#00707d', '#dbfdff'], // cyan
  ['#ffe83d', '#8a7400', '#fff8cf'], // yellow
];

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

function parseHex(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mixRgb = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
/** Push a colour away from grey: mixing two opposite gases in RGB goes muddy, a
 *  neon tube never does. */
const vivid = (c, amount) => {
  const l = (Math.max(c[0], c[1], c[2]) + Math.min(c[0], c[1], c[2])) / 2;
  return [
    clamp(l + (c[0] - l) * (1 + amount), 0, 255),
    clamp(l + (c[1] - l) * (1 + amount), 0, 255),
    clamp(l + (c[2] - l) * (1 + amount), 0, 255),
  ];
};
const css = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
/** The one place a hue is needed: the spectrum flash. h in degrees, s and l 0..1. */
function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
const toRgb = (set) => set.map((entry) => entry.map(parseHex));
const BASE_RGB = toRgb(BASE);
const HOT_RGB = toRgb(HOT);
const NEON_RGB = toRgb(NEON);

export function createNeonSign(root, opts = {}) {
  const screen = root.querySelector('.screen[data-screen="title"]');
  const hero = screen && screen.querySelector('.title-hero');
  const plate = hero && hero.querySelector('.title-logo');
  if (!plate) return { setActive() {} };
  // the menu hands over its audio as one function, so the sign never has to know
  // how the game's sound is wired (or whether it is switched off)
  const sound = typeof opts.sound === 'function' ? opts.sound : null;

  const letters = [...plate.querySelectorAll('.n')];
  // ---- the smash easter egg: how long a violent shake must be held before the
  // board gives way, and how long the park takes to hang a fresh one
  const SMASH_NEED = 2.3;
  const REBUILD_MS = 5000;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- the rig: two cables to the wall, and the light the tubes throw
  // A cable is drawn as a path, not as a straight bar. A bar can only be a
  // straight line, which is why the old rig looked unfinished: it hung from a
  // point in mid-air and snapped to the board on every swing. These paths run
  // from the top edge of the display down to the board's own top corners, so the
  // sign reads as hung from the phone, and they can bow under a throw.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const rig = document.createElementNS(SVG_NS, 'svg');
  rig.setAttribute('class', 'sign-rig');
  rig.setAttribute('aria-hidden', 'true');
  rig.setAttribute('preserveAspectRatio', 'none');
  const defs = document.createElementNS(SVG_NS, 'defs');
  // The two strings are neon now: each one runs through several gases from the
  // wall down to the board, so the pair reads as coloured light, not as steel
  // cable. One gradient per string, and they do not use the same gases, so the
  // sign really is hung from two different lit tubes.
  const CABLE_NEON = [
    ['#ff4d8d', '#a13cff', '#24e7ff', '#c6ff3d'],
    ['#ff8a2b', '#ffe83d', '#39ff5c', '#24e7ff'],
  ];
  const CABLE_AT = [0, 0.34, 0.68, 1];
  const CABLE_RGB = CABLE_NEON.map((row) => row.map(parseHex));
  // the stops keep their places and change colour: that is what makes the glow
  // run down the string, instead of the whole line switching at once
  const cableStops = [];
  const cableGradients = CABLE_NEON.map((colors, i) => {
    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', `signCableNeon${i + 1}`);
    // user space, not the path's own box: a hanging string is a near-vertical
    // line, and a box with no width gives a broken gradient. The run is measured
    // each frame instead, from the top of the display down to the board's corner.
    grad.setAttribute('gradientUnits', 'userSpaceOnUse');
    grad.setAttribute('x1', '0');
    grad.setAttribute('y1', '0');
    grad.setAttribute('x2', '0');
    grad.setAttribute('y2', '80');
    const stops = CABLE_AT.map((offset, k) => {
      const stop = document.createElementNS(SVG_NS, 'stop');
      stop.setAttribute('offset', String(offset));
      stop.setAttribute('stop-color', colors[k]);
      grad.appendChild(stop);
      return stop;
    });
    cableStops.push(stops);
    defs.appendChild(grad);
    return grad;
  });

  /** One colour from a string's own gases: a real value, wrapped, so the light
   *  can slide off the end and come back round without a cut. */
  function cableWheel(pal, u) {
    const n = pal.length;
    const p = ((u % n) + n) % n;
    const i0 = Math.floor(p);
    return mixRgb(pal[i0], pal[(i0 + 1) % n], p - i0);
  }

  /** Put the gases back exactly as the art shipped them. */
  function resetCables() {
    cableStops.forEach((stops, i) => {
      stops.forEach((stop, k) => stop.setAttribute('stop-color', CABLE_NEON[i][k] || CABLE_NEON[i][0]));
    });
  }

  /** The light travelling along both strings. One runs down and one runs up, so
   *  the pair reads as gas moving in two tubes, not as one switched lamp. */
  let flow = 0; // seconds of travel
  function paintCables() {
    for (let i = 0; i < CABLE_RGB.length; i += 1) {
      const pal = CABLE_RGB[i];
      const dir = i === 0 ? 1 : -1;
      const stops = cableStops[i];
      for (let k = 0; k < stops.length; k += 1) {
        const u = (k / (stops.length - 1)) * 1.5 + flow * 0.8 * dir;
        stops[k].setAttribute('stop-color', css(cableWheel(pal, u)));
      }
    }
  }
  rig.appendChild(defs);
  hero.appendChild(rig);
  // the wall plate each cable is bolted to, at the very top of the screen
  const mounts = [0, 1].map(() => {
    const el = document.createElementNS(SVG_NS, 'rect');
    el.setAttribute('class', 'sign-mount');
    el.setAttribute('width', '7');
    el.setAttribute('height', '5');
    el.setAttribute('rx', '1.4');
    rig.appendChild(el);
    return el;
  });
  const cables = [0, 1].map((_, i) => {
    const el = document.createElementNS(SVG_NS, 'path');
    el.setAttribute('class', i === 0 ? 'sign-cable cable-a' : 'sign-cable cable-b');
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', `url(#${cableGradients[i].id})`);
    rig.appendChild(el);
    return el;
  });
  // a bright strand down the middle of each cable: two pixels of flat grey read
  // as a drawn line, one lit strand over the steel reads as wire
  const cableLights = [0, 1].map(() => {
    const el = document.createElementNS(SVG_NS, 'path');
    el.setAttribute('class', 'sign-cable-light');
    el.setAttribute('fill', 'none');
    rig.appendChild(el);
    return el;
  });
  const glow = document.createElement('span');
  glow.className = 'sign-glow';
  glow.setAttribute('aria-hidden', 'true');
  hero.insertBefore(glow, plate);
  plate.classList.add('sign-live');

  // A finger is not a mouse: the board gets a grab margin so it is easy to catch
  // on a phone, but the margin is measured against the card below so it can never
  // swallow a tap meant for PLAY.
  const zone = document.createElement('span');
  zone.className = 'sign-zone';
  zone.setAttribute('aria-hidden', 'true');
  hero.appendChild(zone);

  // ---- state
  let active = false;
  let raf = 0;
  let last = 0;
  let px = 0;
  let py = 0;
  let ang = REST_TILT;
  let vx = 0;
  let vy = 0;
  let va = 0;
  // the two depth axes: a hanging board twists (yaw) and tips (pitch) as it is
  // pulled around, which is what stops it reading as a tilted sticker
  let yaw = 0;
  let vYaw = 0;
  let pitch = 0;
  let vPitch = 0;
  let release = 0; // 1 right after letting go: damping drops so it overshoots
  let idleFor = 0; // seconds since the hand left: a hard deadline for going home
  let fury = 0; // seconds of genuinely violent shaking, the easter egg's charge
  let smash = 0; // seconds of a harder shake still: the meter that breaks the board
  let broken = false; // the board is off its cables, waiting to be replaced
  let rebuildTimer = 0;
  let rainbow = 0; // seconds left of the spectrum flash
  let rainbowFired = false; // latched, so one fit only ever gives one flash
  let heat = 0;
  let cycle = 0; // where the colour wheel has been driven to
  let clock = 0;
  let held = false;
  let pointerId = null;
  let grabTargetX = 0;
  let grabTargetY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let pointerSpeed = 0; // px/s, smoothed: this is the shake meter
  let moved = 0;
  let downAt = 0;
  let maxX = 60;
  // vertical travel is measured, not guessed: a short landscape screen has less
  // room between the board and the PLAY card, so the board is allowed less down
  let maxUp = MAX_UP;
  let maxDown = MAX_DOWN;
  let busyTimer = 0;
  let rest = { cx: 0, cy: 0, w: 0, h: 0 };
  let wallet = null;
  let heroLeft = 0;
  let heroTop = 0;
  let grabDX = 0; // where inside the board the hand landed, in hero coordinates
  let grabDY = 0;
  // the top of the display in hero coordinates: negative when the hero sits
  // below it, which is exactly where the cables have to start
  let ceilingY = 0;

  function measure() {
    const prev = plate.style.transform;
    plate.style.transform = 'rotate(0deg)';
    const hr = hero.getBoundingClientRect();
    const pr = plate.getBoundingClientRect();
    plate.style.transform = prev;
    heroLeft = hr.left;
    heroTop = hr.top;
    // the rig is measured in hero pixels, and reaches up out of its own box to
    // the top of the display, so one drawing space covers cable and board
    const rw = Math.max(1, Math.round(hr.width));
    const rh = Math.max(1, Math.round(hr.height));
    const sr = screen ? screen.getBoundingClientRect() : null;
    ceilingY = sr ? Math.round(sr.top - hr.top) : 0;
    rig.setAttribute('viewBox', `0 ${ceilingY} ${rw} ${Math.max(1, rh - ceilingY)}`);
    rig.style.left = '0px';
    rig.style.width = `${rw}px`;
    rig.style.top = `${ceilingY}px`;
    rig.style.height = `${Math.max(1, rh - ceilingY)}px`;
    rest = {
      cx: pr.left - hr.left + pr.width / 2,
      cy: pr.top - hr.top + pr.height / 2,
      w: pr.width,
      h: pr.height,
    };
    // the Ouch Bucks chip is a fixed obstacle in the top-right corner: its box is
    // kept in hero coordinates so the loose board can be held clear of it
    const walletEl = screen && screen.querySelector('.title-wallet');
    const wr = walletEl ? walletEl.getBoundingClientRect() : null;
    wallet = wr && wr.width > 0 && wr.height > 0
      ? {
        left: wr.left - hr.left,
        right: wr.right - hr.left,
        top: wr.top - hr.top,
        bottom: wr.bottom - hr.top,
      }
      : null;
    // Sideways travel comes from the room either side of the board. It used to be
    // a third of the board's width, which on a near-full-width sign is barely more
    // than the gap to the screen edge; now it is the gap the board really has,
    // less a strip of board that has to stay in view, so it can be pulled until
    // most of the wordmark leaves the frame.
    const halfW = pr.width / 2;
    const keep = Math.max(70, pr.width * KEEP_ON_SCREEN);
    const screenW = sr ? sr.width : window.innerWidth;
    const roomLeft = pr.left - (sr ? sr.left : 0) + halfW - keep;
    const roomRight = screenW - (pr.right - (sr ? sr.left : 0)) + halfW - keep;
    maxX = clamp(Math.min(roomLeft, roomRight), 30, Math.max(60, pr.width * MAX_X_RATIO));
    const next = hero.nextElementSibling;
    const gap = next ? next.getBoundingClientRect().top - pr.bottom : 26;
    // A south pull may dip a little past the menu's top edge: the menu steps back
    // while the sign is in hand, and the board springs home on release.
    maxDown = clamp(gap + pr.height * 0.35, 8, MAX_DOWN);
    // and it can be lifted until its top reaches the top of the screen, where the
    // cables are bolted: that is the end of its rope, not a number in the code
    maxUp = clamp(pr.top - (sr ? sr.top : 0) - 12, 8, MAX_UP);
    const padX = clamp(pr.width * 0.05, 6, 16);
    const padY = clamp(gap / 3, 4, 14);
    zone.style.left = `${rest.cx - pr.width / 2 - padX}px`;
    zone.style.top = `${rest.cy - pr.height / 2 - padY}px`;
    zone.style.width = `${pr.width + padX * 2}px`;
    zone.style.height = `${pr.height + padY * 2}px`;
    const gw = pr.width * 0.98;
    const gh = pr.height * 0.92;
    glow.style.width = `${gw}px`;
    glow.style.height = `${gh}px`;
    glow.style.left = `${rest.cx - gw / 2}px`;
    glow.style.top = `${rest.cy - gh / 2}px`;
  }

  /**
   * One point on the colour wheel, blended so a step is never a cut: the wheel is
   * eight gases and everything between them is a mix of two neighbours.
   */
  function sampleNeon(pos) {
    const n = NEON_RGB.length;
    const p = ((pos % n) + n) % n;
    const i0 = Math.floor(p);
    const i1 = (i0 + 1) % n;
    const f = p - i0;
    const a = NEON_RGB[i0];
    const b = NEON_RGB[i1];
    return [mixRgb(a[0], b[0], f), mixRgb(a[1], b[1], f), mixRgb(a[2], b[2], f)];
  }

  /**
   * The whole colour response, in one place. Three ramps over the same heat:
   * a gentle brightening for a tap, the eight-gas wheel once the sign starts being
   * shaken, and white-hot cores when it is really going. Because the wheel only
   * moves while there is energy, the colours can never drift on their own.
   */
  function paintHeat() {
    // a tap only breathes: brightness pulses, the gases stay put
    const lift = smooth(0.03, 0.32, heat) * 0.6 * (1 + 0.22 * Math.sin(clock * 3.1));
    const ride = smooth(0.42, 0.86, heat); // a real shake: the colours start to travel
    const white = smooth(0.86, 1, heat); // a fit: the cores blow out
    const frame = sampleNeon(cycle);
    // the spectrum flash: faded in and out in RGB, so it arrives and leaves
    // without a cut, and only ever at the end of a long, violent shake
    const elapsed = RAINBOW_TIME - rainbow;
    const spectrum = rainbow > 0 ? smooth(0, 0.15, elapsed) * smooth(0, 0.35, rainbow) : 0;
    const spin = elapsed * 520;

    letters.forEach((el, i) => {
      const base = BASE_RGB[i] || BASE_RGB[0];
      const hot = HOT_RGB[i] || HOT_RGB[0];
      // each letter sits a quarter turn apart, so a hard shake is multicoloured
      const pal = sampleNeon(cycle + i * 0.35);
      let tube = vivid(mixRgb(mixRgb(base[0], hot[0], lift), pal[0], ride), ride * 0.4);
      let deep = vivid(mixRgb(mixRgb(base[1], hot[1], lift), pal[1], ride), ride * 0.4);
      let core = vivid(mixRgb(mixRgb(base[2], hot[2], lift), pal[2], ride), ride * 0.3);
      if (spectrum > 0) {
        // each letter sits a quarter of the wheel from its neighbour: the word
        // becomes the whole spectrum at once, and keeps turning while it does
        const hue = (spin + i * 78) % 360;
        tube = mixRgb(tube, hslToRgb(hue, 1, 0.62), spectrum);
        deep = mixRgb(deep, hslToRgb(hue, 1, 0.28), spectrum);
        core = mixRgb(core, hslToRgb(hue, 1, 0.9), spectrum);
      }
      el.style.setProperty('--c', css(mixRgb(tube, [255, 255, 255], white * 0.14)));
      el.style.setProperty('--c2', css(deep));
      el.style.setProperty('--tint', css(mixRgb(core, [255, 255, 255], white * 0.28)));
    });

    // the two strings burn a little brighter while the sign is being shaken: the
    // measure goes to the rig, and the stylesheet reads it in the glow
    rig.style.setProperty('--cg', heat.toFixed(3));
    // the frame tube takes the same colour, and the light behind the board too
    const frameCol = mixRgb(BASE_RGB[0][0], frame[0], ride);
    const hotCol = mixRgb([255, 154, 94], frame[0], Math.max(ride, lift * 0.5));
    if (spectrum > 0) {
      plate.style.setProperty('--tube', css(mixRgb(frameCol, hslToRgb(spin % 360, 1, 0.6), spectrum)));
      glow.style.setProperty('--hot', css(mixRgb(hotCol, hslToRgb((spin + 40) % 360, 1, 0.62), spectrum)));
    } else if (heat < 0.02) {
      plate.style.removeProperty('--tube');
      glow.style.setProperty('--hot', css(hotCol));
    } else {
      plate.style.setProperty('--tube', css(frameCol));
      glow.style.setProperty('--hot', css(hotCol));
    }
    glow.style.opacity = String(clamp(heat * 1.2, 0, 1));
    glow.style.transform =
      `translate3d(${(-px * 0.16).toFixed(2)}px, ${(-py * 0.12).toFixed(2)}px, 0) ` +
      `scale(${(1 + 0.3 * heat + spectrum * 0.25).toFixed(3)})`;
    plate.classList.toggle('sign-hot', heat > 0.4);
    plate.classList.toggle('sign-mad', heat > 0.75);
    plate.classList.toggle('sign-rainbow', spectrum > 0.02);
  }

  function spark(count) {
    for (let i = 0; i < count; i += 1) {
      const s = document.createElement('i');
      s.className = 'sign-spark';
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
      const d = 26 + Math.random() * 56;
      s.style.left = `${50 + (Math.random() - 0.5) * 44}%`;
      s.style.top = `${18 + Math.random() * 64}%`;
      s.style.setProperty('--sx', `${Math.cos(a) * d}px`);
      s.style.setProperty('--sy', `${Math.sin(a) * d + 36}px`);
      s.style.animationDelay = `${Math.random() * 0.06}s`;
      plate.appendChild(s);
      setTimeout(() => s.remove(), 640);
    }
  }

  function drawCables() {
    const rad = (ang * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    // a twisted or tipped board brings its top corners in, so the cables shorten
    const yawK = Math.cos((yaw * Math.PI) / 180);
    const pitchK = Math.cos((pitch * Math.PI) / 180);
    const bob = -(Math.cos((REST_TILT * Math.PI) / 180) - cos) * 42;
    // Tension, read as a bow. A still sign hangs on a straight cable; a thrown
    // one bows it the other way and it snaps straight again as the swing dies.
    // The bow is capped hard, so a wild throw can never turn it into a hammock.
    // a pulled throw bows the cable away from the wall, and the further it is
    // dragged the more the string takes the strain
    const pull =
      Math.abs(vx) + Math.abs(va) * 6 + Math.abs(yaw) * 0.8 +
      Math.abs(py) * 0.16 + Math.abs(px) * 0.12;
    const bow = clamp(Math.min(pull, 90) * 0.2, 0, BOW_MAX);
    const side = Math.abs(vx) < 1 ? 0 : -Math.sign(vx);
    for (let i = 0; i < 2; i += 1) {
      const dir = i === 0 ? -1 : 1;
      // the mount sits on the top edge of the display, above the board's own
      // resting corner, so the cable is near-vertical at rest
      const anchorX = rest.cx + dir * rest.w * 0.3;
      const lx = dir * rest.w * 0.3 * yawK;
      const ly = -rest.h * 0.5 * pitchK;
      const ex = rest.cx + px + lx * cos - ly * sin;
      const ey = rest.cy + py + bob + lx * sin + ly * cos;
      const dx = ex - anchorX;
      const dy = ey - ceilingY;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const qx = anchorX + dx * 0.5 + nx * bow * side;
      const qy = ceilingY + dy * 0.5 + ny * bow * side;
      const d =
        `M ${anchorX.toFixed(1)} ${ceilingY.toFixed(1)} ` +
        `Q ${qx.toFixed(1)} ${qy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      cables[i].setAttribute('d', d);
      cableLights[i].setAttribute('d', d);
      // the gas runs the length of the string as it hangs right now
      const grad = cableGradients[i];
      if (grad) {
        grad.setAttribute('y1', ceilingY.toFixed(1));
        grad.setAttribute('y2', ey.toFixed(1));
      }
      const mount = mounts[i];
      mount.setAttribute('x', (anchorX - 3.5).toFixed(1));
      mount.setAttribute('y', ceilingY.toFixed(1));
    }
  }

  function render() {
    // the last few degrees of motion are the shake itself: at full heat the board
    // rattles past the hand instead of sitting politely under it
    const rattle = heat * heat;
    const sway = Math.sin(clock * 10.5);
    const shiver = Math.sin(clock * 23.7 + 1.7);
    const shakeX = rattle * (sway * 24 + shiver * 11);
    const shakeY = rattle * Math.sin(clock * 17.3 + 0.4) * 4;
    const shakeA = rattle * (Math.sin(clock * 12.8 + 0.9) * 9 + Math.sin(clock * 29.5) * 4);
    // a hanging board rises at the ends of its swing: the arc is small, but the
    // eye reads it as weight on a cable rather than a slide. Measured from the
    // sign's own rest angle, so parked really is back at 0,0.
    const bob = -(Math.cos((REST_TILT * Math.PI) / 180) - Math.cos((ang * Math.PI) / 180)) * 42;
    plate.style.transform =
      `translate3d(${(px + shakeX).toFixed(2)}px, ${(py + shakeY + bob).toFixed(2)}px, 0) ` +
      `rotateZ(${(ang + shakeA).toFixed(3)}deg) rotateY(${yaw.toFixed(2)}deg) rotateX(${pitch.toFixed(2)}deg)`;
    drawCables();
    paintHeat();
  }

  /**
   * Keep the swinging, lifted or rattling board out of the wallet chip. The
   * board is treated as its rotated bounding box plus the room its rattle needs;
   * when that box meets the chip, the smaller push sends it back out.
   */
  function keepOffWallet() {
    if (!wallet) return;
    const rattle = heat * heat;
    const rad = ((Math.abs(ang) + rattle * 13) * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const hx = (rest.w / 2) * c + (rest.h / 2) * s;
    const hy = (rest.w / 2) * s + (rest.h / 2) * c;
    const tilt = (ang * Math.PI) / 180;
    const bob = -(Math.cos((REST_TILT * Math.PI) / 180) - Math.cos(tilt)) * 42;
    const cx = rest.cx + px;
    const cy = rest.cy + py + bob;
    const left = cx - hx;
    const right = cx + hx;
    const top = cy - hy;
    const bottom = cy + hy;
    const padX = 10 + rattle * 42;
    const padY = 8 + rattle * 6;
    const wl = wallet.left - padX;
    const wr = wallet.right + padX;
    const wt = wallet.top - padY;
    const wb = wallet.bottom + padY;
    if (right <= wl || left >= wr || bottom <= wt || top >= wb) return;
    const pushLeft = right - wl;
    const pushRight = wr - left;
    const pushUp = bottom - wt;
    const pushDown = wb - top;
    const least = Math.min(pushLeft, pushRight, pushUp, pushDown);
    if (least === pushLeft) {
      px -= pushLeft;
      if (vx > 0) vx *= -0.25;
    } else if (least === pushRight) {
      px += pushRight;
      if (vx < 0) vx *= -0.25;
    } else if (least === pushUp) {
      py -= pushUp;
      if (vy > 0) vy *= -0.25;
    } else {
      py += pushDown;
      if (vy < 0) vy *= -0.25;
    }
  }

  function energy() {
    return (
      Math.abs(vx) + Math.abs(vy) + Math.abs(va) * 3 + Math.abs(px) + Math.abs(py) +
      Math.abs(yaw) * 0.4 + Math.abs(pitch) * 0.4 + Math.abs(vYaw) * 0.2 + Math.abs(vPitch) * 0.2 +
      heat * 40 + rainbow * 60
    );
  }

  /** One fixed tick of the rig. Time-based, so it behaves the same at any frame rate. */
  function sim(h) {
    // the shake meter: a fast finger heats the glass, a still one lets it cool
    pointerSpeed *= Math.exp(-h * 6);
    if (held) {
      heat += clamp((Math.abs(pointerSpeed) - 220) / 1500, 0, 1) * h * 2.4;
      heat = Math.max(0, heat - h * 0.05);
      // just holding it is enough for the tubes to breathe a little
      heat = Math.max(heat, 0.15);
    } else {
      heat = Math.max(0, heat - h * (0.55 + heat * 0.5));
    }
    heat = clamp(heat, 0, 1);
    // the colour wheel only turns while the sign has energy to spend: a slow
    // nudge walks it round, a hard shake sends it spinning
    if (heat > 0.4) cycle += h * (heat - 0.4) * 4.4;

    // ---- the easter egg: charge only while the shake is genuinely violent, and
    // decay the moment it eases, so a wobble never adds up to a flash
    if (held && heat > 0.9) fury += h * (heat > 0.97 ? 1.3 : 0.85);
    else fury = Math.max(0, fury - h * (rainbow > 0 ? 0.2 : 1.1));
    // the smash has its own meter, charged only at the very top of the shake and
    // lost the moment the hand slows: a mild wobble can never add up to a break
    if (held && !broken && heat > 0.93) smash += h * (heat > 0.985 ? 1.15 : 0.6);
    else smash = Math.max(0, smash - h * 1.7);
    if (!broken && smash >= SMASH_NEED) {
      smash = 0;
      breakApart();
      return;
    }
    if (rainbow > 0) rainbow = Math.max(0, rainbow - h);
    if (!rainbowFired && fury >= FURY_NEED) {
      rainbowFired = true;
      rainbow = RAINBOW_TIME;
      fury = 0;
      heat = 1;
      spark(7);
      if (sound) sound('rainbow');
    }
    // rearmed only once the sign has calmed right down again
    if (heat < 0.3 && rainbow <= 0) rainbowFired = false;

    if (held) {
      // the board lags behind the finger: that lag is the weight of the thing
      let wantX = clamp(grabTargetX, -maxX, maxX);
      let wantY = clamp(grabTargetY, -maxUp, maxDown);
      // Past the limit the travel gives a little more, like a cable under load:
      // it never snaps, and it is still the spring that holds the board.
      if (Math.abs(grabTargetX) > maxX) {
        wantX = Math.sign(grabTargetX) * maxX + (grabTargetX - Math.sign(grabTargetX) * maxX) * 0.4;
      }
      // the lift gives back a little less: the top of the board must stay clear
      // of the screen edge the cables are bolted to
      if (grabTargetY < -maxUp) wantY = -maxUp + (grabTargetY + maxUp) * 0.22;
      if (grabTargetY > maxDown) wantY = maxDown + (grabTargetY - maxDown) * 0.34;
      // a long travel is heavier: the board trails the finger a little more, so
      // the cables read as carrying it instead of the cursor dragging a picture
      vx += (wantX - px) * 150 * h;
      vy += (wantY - py) * 150 * h;
      vx -= vx * 7.6 * h;
      vy -= vy * 7.6 * h;
      // a pulled sign leans; a shaken one adds a faster wobble on top of the lean
      let wantAng = REST_TILT + clamp(px * 0.22, -LEAN_SOFT, LEAN_SOFT) + clamp(pointerSpeed * 0.012, -10, 10);
      if (heat > 0.06) {
        // the sign stops being held and starts being shaken: a wide swing that
        // grows with the heat, plus the fast shiver of a bad contact on top of it
        wantX += Math.sin(clock * 15.5) * maxX * 0.62 * heat;
        wantAng += Math.sin(clock * 30) * 17 * heat + Math.sin(clock * 47.7 + 1.1) * 7 * heat;
        wantY += Math.sin(clock * 38) * 4.5 * heat;
      }
      va += (wantAng - ang) * 130 * h;
      va -= va * 9 * h;
      // the depth axes follow the hand too: pull it sideways and the board turns
      // its face away, lift it and the top tips back toward the wall
      const wantYaw = clamp(-px * 0.075 - pointerSpeed * 0.003, -YAW_SOFT, YAW_SOFT);
      const wantPitch = clamp(-py * 0.16 - vy * 0.006, -PITCH_SOFT, PITCH_SOFT);
      vYaw += (wantYaw - yaw) * 95 * h;
      vYaw -= vYaw * 7.5 * h;
      vPitch += (wantPitch - pitch) * 95 * h;
      vPitch -= vPitch * 7.5 * h;
    } else {
      // a hanging board: gravity pulls it back to its rest tilt, the cables damp it
      // released with momentum the damping eases off for a beat, so it swings
      // past its rest angle and comes back — the overshoot a real sign has
      release = Math.max(0, release - h * 1.5);
      const damp = 1 - 0.45 * release;
      // heavy enough that it is home in about a second and a half, light enough
      // that the first swing still passes its rest angle and returns
      // softer than a short-travel sign was: a long pull now swings back past
      // home once before it dies, which is what a hanging board does
      va += (REST_TILT - ang) * 28 * h;
      va -= va * 3.5 * damp * h;
      vx += -px * 30 * h;
      vx -= vx * 4.6 * damp * h;
      vy += -py * 26 * h;
      vy -= vy * 5.0 * damp * h;
      vYaw += -yaw * 38 * h;
      vYaw -= vYaw * 4.4 * damp * h;
      vPitch += -pitch * 34 * h;
      vPitch -= vPitch * 4.6 * damp * h;
      // it keeps ringing for a moment after the hand leaves: the momentum of a
      // proper shaking fit, dying away over a second or two
      if (heat > 0.12) {
        va += Math.sin(clock * 19) * heat * 300 * h;
        vx += Math.sin(clock * 26 + 0.7) * heat * 560 * h;
      }
    }

    px += vx * h;
    py += vy * h;
    ang += va * h;
    yaw += vYaw * h;
    pitch += vPitch * h;

    // hard stops, so a wild throw can never leave the frame or flip the board
    if (px > maxX * 1.3) { px = maxX * 1.3; vx *= -0.34; }
    if (px < -maxX * 1.3) { px = -maxX * 1.3; vx *= -0.34; }
    if (py < -maxUp - 8) { py = -maxUp - 8; vy *= -0.3; }
    if (py > maxDown + 8) { py = maxDown + 8; vy *= -0.3; }
    if (ang < -LEAN_HARD || ang > LEAN_HARD) {
      ang = clamp(ang, -LEAN_HARD, LEAN_HARD);
      va *= -0.32;
    }
    if (yaw < -YAW_HARD || yaw > YAW_HARD) {
      yaw = clamp(yaw, -YAW_HARD, YAW_HARD);
      vYaw *= -0.3;
    }
    if (pitch < -PITCH_HARD || pitch > PITCH_HARD) {
      pitch = clamp(pitch, -PITCH_HARD, PITCH_HARD);
      vPitch *= -0.3;
    }
    keepOffWallet();
  }

  function frame(now) {
    raf = 0;
    if (!active) return;
    const dt = clamp((now - (last || now)) / 1000, 0, 0.12);
    last = now;
    // the wobble runs on the wall clock, so a janky frame never slows the rattle
    clock = now / 1000;
    // a fixed internal step: a 30 fps phone and a 120 fps one get the same sign,
    // and a long frame can never make the spring explode
    const step = 1 / 120;
    let left = dt;
    while (left > 1e-4) {
      const h = Math.min(step, left);
      sim(h);
      left -= h;
    }
    if (held && heat > 0.55 && Math.random() < dt * heat * 10) {
      spark(1);
      if (sound) sound('crackle', heat);
    }
    if (sound && held) sound('heat', heat);
    render();

    // nothing may leave the sign parked away from home: even a sick spring, a
    // dropped finger or a backgrounded tab gets walked back and parked
    if (!held) {
      idleFor += dt;
      // A bigger swing takes longer to die. It is parked when it has genuinely
      // stopped, and the deadline is the guarantee that a lost frame or a
      // backgrounded tab can never leave it parked away from home.
      if (energy() < 1.2 || idleFor > 3.4) {
        park();
        return;
      }
    } else {
      idleFor = 0;
    }
    raf = requestAnimationFrame(frame);
  }

  /** Bring the board home, exactly as the art drew it, and stop the loop. */
  function park() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (sound) sound('release');
    px = 0;
    py = 0;
    ang = REST_TILT;
    vx = 0;
    vy = 0;
    va = 0;
    yaw = 0;
    pitch = 0;
    vYaw = 0;
    vPitch = 0;
    release = 0;
    idleFor = 0;
    heat = 0;
    cycle = 0;
    fury = 0;
    rainbow = 0;
    rainbowFired = false;
    render();
  }

  function wake() {
    if (!raf && active && !reduced) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  }

  // ---- the travelling light on the two strings -------------------------------
  // Its own small loop, because the sign is usually parked: the rig sleeps, the
  // strings keep glowing. It paints at about 30 fps, which is all a slow drift
  // of colour needs, and it stops the moment the title screen goes away. Reduced
  // motion gets the shipped colours, still and lit.
  let shineRaf = 0;
  let shineAt = 0;
  let paintAt = 0;

  function shineFrame(now) {
    shineRaf = 0;
    if (!active || reduced) return;
    const dt = clamp((now - (shineAt || now)) / 1000, 0, 0.12);
    shineAt = now;
    flow += dt;
    if (now - paintAt >= 32) {
      paintAt = now;
      paintCables();
    }
    shineRaf = requestAnimationFrame(shineFrame);
  }

  function shineOn() {
    if (reduced || shineRaf || !active) return;
    shineAt = 0;
    paintAt = 0;
    shineRaf = requestAnimationFrame(shineFrame);
  }

  function shineOff() {
    if (shineRaf) cancelAnimationFrame(shineRaf);
    shineRaf = 0;
    shineAt = 0;
    paintAt = 0;
    flow = 0;
    resetCables();
  }

  // ---- gestures -------------------------------------------------------------

  /** The menu steps back while the sign is in hand, then comes straight back. */
  function busy(on) {
    if (!screen) return;
    clearTimeout(busyTimer);
    if (on) {
      screen.classList.add('sign-busy');
      busyTimer = 0;
    } else {
      busyTimer = setTimeout(() => screen.classList.remove('sign-busy'), 240);
    }
  }

  /**
   * The board comes off the wall. Every letter leaves on its own arc, a spray of
   * tube glass goes with them, and the cables go slack. Five seconds later a
   * fresh board drops onto the same hooks and swings itself still.
   */
  function breakApart() {
    if (broken) return;
    broken = true;
    held = false;
    pointerId = null;
    zone.classList.remove('sign-grab');
    zone.style.display = 'none';
    if (screen) screen.classList.remove('sign-busy');
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (sound) sound('smash');
    plate.classList.remove('sign-hot', 'sign-mad', 'sign-rainbow', 'sign-grab');
    letters.forEach((el, i) => {
      const dir = i % 2 ? 1 : -1;
      el.style.setProperty('--dx', `${(dir * (16 + Math.random() * 30)).toFixed(1)}px`);
      el.style.setProperty('--dy', `${(58 + Math.random() * 50).toFixed(1)}px`);
      el.style.setProperty('--rot', `${Math.round(dir * (26 + Math.random() * 46))}deg`);
      el.style.animationDelay = `${i * 16}ms`;
    });
    for (let i = 0; i < 9; i += 1) {
      const shard = document.createElement('span');
      shard.className = 'sign-shard';
      shard.style.left = `${(18 + Math.random() * 64).toFixed(1)}%`;
      shard.style.top = `${(18 + Math.random() * 64).toFixed(1)}%`;
      shard.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 130)}px`);
      shard.style.setProperty('--dy', `${Math.round(40 + Math.random() * 70)}px`);
      shard.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 260)}deg`);
      shard.style.animationDelay = `${Math.round(i * 24)}ms`;
      plate.appendChild(shard);
    }
    // the heat meters are dumped first: with the tubes dark there is nothing left
    // to glow, and paintHeat cannot put the rainbow back on a broken board
    heat = 0;
    cycle = 0;
    rainbow = 0;
    rainbowFired = false;
    fury = 0;
    plate.classList.add('sign-breaking');
    glow.style.opacity = '0';
    cables.forEach((c) => c.setAttribute('d', ''));
    cableLights.forEach((c) => c.setAttribute('d', ''));
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(rebuild, REBUILD_MS);
    paintHeat();
  }

  /** Hang a brand new board: it falls onto the hooks and swings itself still. */
  function rebuild() {
    rebuildTimer = 0;
    plate.querySelectorAll('.sign-shard').forEach((el) => el.remove());
    letters.forEach((el) => {
      el.style.removeProperty('--dx');
      el.style.removeProperty('--dy');
      el.style.removeProperty('--rot');
      el.style.animationDelay = '';
    });
    plate.classList.remove('sign-breaking', 'sign-hot', 'sign-mad', 'sign-rainbow');
    plate.classList.add('sign-rebuilt');
    setTimeout(() => plate.classList.remove('sign-rebuilt'), 640);
    // the new board is set down a little high and a little off square, so the
    // spring rig in this file is what brings it to rest: it reads as hung, not popped
    px = 0;
    py = -Math.max(12, maxUp * 0.55);
    ang = REST_TILT + 3.5;
    vx = 0;
    vy = 0;
    va = 0;
    yaw = 0;
    vYaw = 0;
    pitch = 0;
    vPitch = 0;
    release = 0;
    idleFor = 0;
    heat = 0;
    cycle = 0;
    smash = 0;
    fury = 0;
    rainbow = 0;
    rainbowFired = false;
    broken = false;
    measure();
    render();
    if (sound) sound('rebuild');
    if (active) {
      zone.style.display = 'block';
      wake();
    }
  }

  function down(e) {
    if (broken) return;
    if (!active || (e.pointerType === 'mouse' && e.button > 0)) return;
    held = true;
    busy(true);
    pointerId = e.pointerId;
    moved = 0;
    downAt = performance.now();
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    pointerSpeed = 0;
    // where inside the board the hand landed: the board's own centre stays under
    // the finger for the whole drag, so grabbing the edge does not snap it
    grabDX = e.clientX - heroLeft - (rest.cx + px);
    grabDY = e.clientY - heroTop - (rest.cy + py);
    grabTargetX = px;
    grabTargetY = py;
    zone.classList.add('sign-grab');
    try { zone.setPointerCapture(e.pointerId); } catch (err) { /* older Safari */ }
    heat = Math.min(1, heat + 0.04);
    if (sound) sound('grab');
    wake();
    e.preventDefault();
  }

  function move(e) {
    if (!held || e.pointerId !== pointerId) return;
    const now = performance.now();
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    const dtm = Math.max(8, now - (move.at || now));
    move.at = now;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    // absolute, not accumulated: a dropped or coalesced event can never make the
    // board drift away from the finger
    grabTargetX = e.clientX - heroLeft - rest.cx - grabDX;
    grabTargetY = e.clientY - heroTop - rest.cy - grabDY;
    const hit = Math.abs(dx / dtm) * 1000;
    pointerSpeed = pointerSpeed * 0.5 + hit * 0.5;
    // a single fast flick is enough to heat the tubes: no waiting for an average
    heat = Math.max(heat, clamp((hit - 420) / 2600, 0, 1) * 0.85);
    if (heat > 0.6 && Math.random() < 0.32) spark(1);
    moved += Math.abs(dx) + Math.abs(dy);
    wake();
    e.preventDefault();
  }

  function up(e) {
    if (!held || (e && e.pointerId !== undefined && e.pointerId !== pointerId)) return;
    held = false;
    pointerId = null;
    move.at = 0;
    // letting go is its own event: from here the board is on its own momentum
    release = 1;
    zone.classList.remove('sign-grab');
    busy(false);
    const quick = performance.now() - downAt < 380;
    if (quick && moved < 12) {
      // a tap: a short kick, a catch of the light, no drama
      va += (Math.random() < 0.5 ? -1 : 1) * 62 + clamp(px, -maxX, maxX) * 0.26;
      vx += (Math.random() - 0.5) * 150;
      vy -= 58;
      heat = Math.min(1, heat + 0.45);
      spark(3);
      if (sound) sound('tap');
    } else {
      // a throw: the board keeps the speed the hand had, and rings afterwards
      vx += clamp(pointerSpeed * 0.32, -520, 520);
      va += clamp(pointerSpeed * 0.1, -150, 150);
      vy += clamp(-Math.abs(pointerSpeed) * 0.012, -30, 0);
      heat = Math.min(1, heat + Math.min(0.3, Math.abs(pointerSpeed) / 2600));
      if (sound) sound('throw', pointerSpeed);
    }
    // the flash lands on the same frame as the finger, never a beat later
    paintHeat();
    if (reduced) {
      setTimeout(() => { if (!held) { heat = 0; paintHeat(); } }, 420);
      return;
    }
    wake();
  }

  function cancel() {
    if (!held) return;
    held = false;
    pointerId = null;
    zone.classList.remove('sign-grab');
    busy(false);
    if (sound) sound('release');
    wake();
  }

  zone.addEventListener('pointerdown', down, { passive: false });
  zone.addEventListener('pointermove', move, { passive: false });
  zone.addEventListener('pointerup', up);
  zone.addEventListener('pointercancel', cancel);
  zone.addEventListener('lostpointercapture', cancel);
  zone.addEventListener('dragstart', (e) => e.preventDefault());
  zone.addEventListener('contextmenu', (e) => e.preventDefault());
  // a finger that never sends its pointerup (a system edge gesture, an incoming
  // call, a backgrounded tab) must not leave the board hanging off its home
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });

  const onResize = () => {
    if (!active) return;
    measure();
    render();
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  // a late webfont changes the plate's size: re-measure so the cables stay true
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (active) { measure(); render(); }
    }).catch(() => { /* older browsers */ });
  }

  return {
    setActive(on) {
      if (on === active) return;
      active = !!on;
      if (active) {
        measure();
        zone.style.display = 'block';
        resetCables();
        shineOn();
        px = 0;
        py = 0;
        ang = REST_TILT;
        vx = 0;
        vy = 0;
        va = 0;
        yaw = 0;
        vYaw = 0;
        pitch = 0;
        vPitch = 0;
        release = 0;
        heat = 0;
        cycle = 0;
        fury = 0;
        rainbow = 0;
        rainbowFired = false;
        paintHeat();
        render();
        wake();
      } else {
        held = false;
        pointerId = null;
        shineOff();
        clearTimeout(busyTimer);
        if (screen) screen.classList.remove('sign-busy');
        if (sound) sound('release');
        zone.classList.remove('sign-grab');
        zone.style.display = 'none';
        // leaving the menu mid-easter-egg must not leave a pile of glass behind:
        // the board is whole again before it can be shown next time
        clearTimeout(rebuildTimer);
        rebuildTimer = 0;
        plate.querySelectorAll('.sign-shard').forEach((el) => el.remove());
        plate.classList.remove('sign-breaking', 'sign-rebuilt');
        broken = false;
        smash = 0;
        plate.classList.remove('sign-grab', 'sign-hot', 'sign-mad', 'sign-rainbow');
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        plate.style.transform = '';
        plate.style.removeProperty('--tube');
        glow.style.opacity = '0';
        glow.style.transform = '';
        cables.forEach((c) => c.setAttribute('d', ''));
        cableLights.forEach((c) => c.setAttribute('d', ''));
        heat = 0;
        cycle = 0;
        fury = 0;
        rainbow = 0;
        rainbowFired = false;
        letters.forEach((el) => {
          el.style.removeProperty('--c');
          el.style.removeProperty('--c2');
          el.style.removeProperty('--tint');
        });
      }
    },
  };
}
