// The production card, five seconds of it: a brick wall filling the screen, a
// flyer whistling in from the left, and the whole wall letting go at once so
// the studio mark is left standing in the rubble. Played like a cartoon: comic
// hit words, a springy bounce, dizzy stars, plasters and a big bandage. Canvas
// over the logo so the wall really is in front of it. The card always runs its
// full five seconds and cannot be skipped.
//
// Once the flyer hits the wall it becomes a loose ragdoll: the player can grab
// it with a finger or the mouse, pull it around and fling it. There is no game
// to it; it is just for fun while the logo plays.
//
// The body is one of the sixteen playable flyers, picked fresh for each card:
// every roster character gets its own palette, hair, face and signature
// costume drawn on the same jointed skeleton the ragdoll uses. So the figure
// that flies in, the figure that hits the wall and the figure that lands are
// one model, and any flyer can be the one thrown at the studio mark.

import { pickSplashFlyer, splashLookFor } from './splashFlyer.js';

const TIMES = {
  launch: 0.42,   // the body leaves the edge of the frame
  impact: 1.50,   // it gets there
  settle: 2.40,   // the last of the bricks come down
  reveal: 3.05,   // the mark gets its own light
  fadeAt: 4.72,   // short fade out so the card ends on the full five seconds
  total: 5.0,     // the card is never skippable
};

const MAX_PIECES = 330;
const COMIC_FONT = '"Arial Black", Impact, "DejaVu Sans", sans-serif';

/** The stage floor, as a share of the frame height. The body settles on it. */
const GROUND = 0.885;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

/** Wall palette: London stock brick with the odd grey one for age. */
const BRICKS = [
  [168, 84, 60], [150, 71, 54], [186, 101, 76], [132, 62, 49],
  [158, 90, 66], [121, 58, 46], [176, 92, 68], [141, 133, 120],
];

function hash(a, b) {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function roundRect(c, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

/** A jagged starburst for comic hit words and the dizzy stars round the head. */
function starPath(c, x, y, spikes, outer, inner, rot = 0) {
  c.beginPath();
  for (let i = 0; i < spikes * 2; i += 1) {
    const radius = i % 2 ? inner : outer;
    const a = rot + (i / (spikes * 2)) * Math.PI * 2;
    const px = x + Math.cos(a) * radius;
    const py = y + Math.sin(a) * radius;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
}

function dustSprite() {
  const size = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(226,214,196,0.85)');
  g.addColorStop(0.45, 'rgba(196,181,160,0.42)');
  g.addColorStop(1, 'rgba(170,156,138,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  return cv;
}

export function createProdSplash({ canvas, onCue, onDone, flyer = null }) {
  const ctx = canvas.getContext('2d');
  const wall = document.createElement('canvas');
  const wctx = wall.getContext('2d');
  const puff = dustSprite();

  let W = 0;
  let H = 0;
  let dpr = 1;
  let bricks = [];
  let pieces = [];
  let dust = [];
  let grit = [];
  let crumbs = [];
  let shards = [];
  let motes = [];
  let cracks = [];
  let comic = [];

  let clock = 0;
  let raf = 0;
  let prevNow = 0;
  let playing = false;
  let finished = false;
  let burst = false;
  let hintShown = false;
  let shake = 0;
  let flash = 0;
  let zoom = 1;
  let body = null;
  const cues = new Set();

  /** One cue per stage, so a replayed card never stacks sounds. */
  function cue(stage) {
    if (cues.has(stage)) return;
    cues.add(stage);
    if (onCue) onCue(stage);
  }

  /* ------------------------------------------------------------- the wall */

  function fit() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(240, Math.round(rect.width || window.innerWidth));
    H = Math.max(320, Math.round(rect.height || window.innerHeight));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    buildWall();
    layout();
  }

  function brickSize() {
    let scale = 1;
    for (let i = 0; i < 10; i += 1) {
      const bh = (H / 30) * scale;
      const bw = bh / 0.42;
      const cols = Math.ceil(W / (bw * 1.13)) + 2;
      const rows = Math.ceil(H / (bh * 1.13)) + 2;
      if (cols * rows <= MAX_PIECES) return { bw, bh, gap: bh * 0.13 };
      scale *= 1.16;
    }
    const bh = (H / 30) * 2.6;
    return { bw: bh / 0.42, bh, gap: bh * 0.13 };
  }

  function buildWall() {
    wall.width = Math.max(1, Math.round(W * dpr));
    wall.height = Math.max(1, Math.round(H * dpr));
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // mortar bed, with the grain in it
    wctx.fillStyle = '#4b443c';
    wctx.fillRect(0, 0, W, H);
    for (let i = 0; i < W * H * 0.0016; i += 1) {
      wctx.fillStyle = `rgba(${180 + Math.random() * 40 | 0},${170 + Math.random() * 40 | 0},${155 + Math.random() * 40 | 0},${rand(0.03, 0.12).toFixed(2)})`;
      wctx.fillRect(rand(0, W), rand(0, H), rand(1, 2.4), rand(1, 2.4));
    }

    const { bw, bh, gap } = brickSize();
    bricks = [];
    const stepX = bw + gap;
    const stepY = bh + gap;
    const cols = Math.ceil(W / stepX) + 2;
    const rows = Math.ceil(H / stepY) + 2;

    for (let r = -1; r <= rows; r += 1) {
      const offset = (Math.abs(r) % 2) * (-stepX / 2);
      for (let c = -1; c <= cols; c += 1) {
        const x = c * stepX + offset;
        const y = r * stepY;
        const h = hash(c + 0.5, r + 0.5);
        paintBrick(x, y, bw, bh, h);
        bricks.push({ x, y, w: bw, h: bh, sx: x * dpr, sy: y * dpr, sw: bw * dpr, sh: bh * dpr });
      }
    }

    // damp streaks and a little soot, so it is not a flat grid
    for (let i = 0; i < 7; i += 1) {
      const gx = rand(-0.1, 1) * W;
      const gw = rand(0.03, 0.12) * W;
      const g = wctx.createLinearGradient(gx, 0, gx + gw, H * rand(0.4, 1));
      g.addColorStop(0, 'rgba(20,16,12,0)');
      g.addColorStop(0.5, 'rgba(20,16,12,0.14)');
      g.addColorStop(1, 'rgba(20,16,12,0)');
      wctx.fillStyle = g;
      wctx.fillRect(gx, 0, gw, H);
    }
  }

  function paintBrick(x, y, w, h, seed) {
    const base = BRICKS[Math.floor(seed * BRICKS.length) % BRICKS.length];
    const shift = (seed * 37) % 18 - 9;
    const col = `rgb(${Math.max(0, base[0] + shift) | 0},${Math.max(0, base[1] + shift * 0.7) | 0},${Math.max(0, base[2] + shift * 0.5) | 0})`;
    wctx.fillStyle = col;
    roundRect(wctx, x, y, w, h, Math.min(3, h * 0.16));
    wctx.fill();

    // chipped top edge catching the light, shadowed bottom edge
    wctx.fillStyle = 'rgba(255,238,216,0.12)';
    wctx.fillRect(x + 1.4, y + 1, w - 2.8, Math.max(1, h * 0.1));
    wctx.fillStyle = 'rgba(0,0,0,0.26)';
    wctx.fillRect(x + 1.4, y + h - Math.max(1.6, h * 0.16), w - 2.8, Math.max(1.6, h * 0.16));

    // face grain: speckle, pits and the odd hairline
    const specks = Math.round(w * h * 0.006);
    for (let i = 0; i < specks; i += 1) {
      wctx.fillStyle = Math.random() < 0.5
        ? `rgba(0,0,0,${rand(0.05, 0.16).toFixed(2)})`
        : `rgba(255,232,196,${rand(0.04, 0.11).toFixed(2)})`;
      wctx.fillRect(x + rand(1.5, w - 2), y + rand(1.5, h - 2), rand(0.8, 2.6), rand(0.7, 1.8));
    }
    for (let i = 0; i < 3; i += 1) {
      wctx.fillStyle = `rgba(0,0,0,${rand(0.1, 0.22).toFixed(2)})`;
      wctx.beginPath();
      wctx.arc(x + rand(3, w - 3), y + rand(2, h - 2), rand(0.5, 1.4), 0, Math.PI * 2);
      wctx.fill();
    }
    if (seed > 0.72) {
      wctx.strokeStyle = 'rgba(0,0,0,0.16)';
      wctx.lineWidth = 1;
      wctx.beginPath();
      wctx.moveTo(x + rand(2, w * 0.4), y + rand(0, h));
      wctx.lineTo(x + rand(w * 0.6, w - 2), y + rand(0, h));
      wctx.stroke();
    }
  }

  /* ------------------------------------------------------ the flying flyer */

  /**
   * The body, in metres, head to heel: two bones per limb and a joint at every
   * knee and elbow. The same joints are drawn before the hit and simulated
   * after it, so the figure never swaps shape at the moment of contact.
   *
   * Proportions follow the in-game flyer: 1.65 m tall, a head of 0.23 m (about
   * seven heads), shoulders 0.37 m across and a hip width of 0.22 m.
   */
  const BODY = {
    chestY: 0.33,
    neckY: 0.5,
    headLift: 0.172,
    headR: 0.148,
    shoulderW: 0.185,
    hipW: 0.11,
    thigh: 0.45,
    shin: 0.43,
    upperArm: 0.29,
    foreArm: 0.27,
  };

  // Per-card flyer look. Mutated in place when a new card starts so every
  // drawing helper below reads the same palette and costume notes.
  let look = null;
  let lastFlyerId = null;
  let SKIN = '#c98a63';
  let SKIN_HI = '#e8b48a';
  let SKIN_DARK = '#a86742';
  let HAIR = '#241d1b';
  let BEARD = '#352a25';
  let LENS = '#bcd6e8';
  let FRAME = '#d9dee4';
  let irisColor = '#1b1410';
  // [shadow, base, light]
  let HOODIE = ['#0b0d10', '#1b1c20', '#31353d'];
  let TANK = ['#bcbcb6', '#f0efeb', '#ffffff'];
  let JEANS = ['#1a202b', '#2f3746', '#4c5c74'];
  let SHOE = ['#8f979f', '#d8dee5', '#ffffff'];
  let SOLE = '#7f878f';

  function hexToRgb(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mixHex(a, b, t) {
    const ca = hexToRgb(a);
    const cb = hexToRgb(b);
    const out = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
    return `#${out.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
  }

  function rampOf(hex) {
    return [mixHex(hex, '#07090c', 0.45), hex, mixHex(hex, '#fff7ea', 0.22)];
  }

  function skinRamp() {
    return [SKIN_DARK, SKIN, SKIN_HI];
  }

  function applyLook(l) {
    look = l;
    if (l.id === 'noah') {
      SKIN = '#c98a63';
      SKIN_HI = '#e8b48a';
      SKIN_DARK = '#a86742';
      HAIR = '#241d1b';
      BEARD = '#352a25';
      HOODIE = ['#0b0d10', '#1b1c20', '#31353d'];
      TANK = ['#bcbcb6', '#f0efeb', '#ffffff'];
      JEANS = ['#1a202b', '#2f3746', '#4c5c74'];
      SHOE = ['#8f979f', '#d8dee5', '#ffffff'];
      SOLE = '#7f878f';
      irisColor = '#1b1410';
      return;
    }
    SKIN = l.skin;
    SKIN_HI = mixHex(l.skin, '#fff1dc', 0.3);
    SKIN_DARK = mixHex(l.skin, '#3a1a10', 0.36);
    HAIR = l.hair;
    BEARD = l.beard;
    HOODIE = l.outfit === 'suit' ? rampOf('#2b3446') : rampOf(l.top);
    TANK = rampOf(l.shirt);
    JEANS = rampOf(l.pants);
    SHOE = rampOf(l.shoe);
    SOLE = mixHex(l.shoe, '#14181c', 0.35);
    irisColor = l.iris;
    LENS = '#bcd6e8';
    FRAME = '#d9dee4';
  }

  function rollLook(flyerId = null) {
    const l = typeof flyerId === 'string' && flyerId
      ? splashLookFor(flyerId)
      : pickSplashFlyer(Math.random, lastFlyerId);
    lastFlyerId = l.id;
    applyLook(l);
  }

  /** Pixels per metre: the figure keeps the same share of the frame. */
  function metre() {
    return Math.min(W, H) * 0.26;
  }

  function place(p, origin, rot, scale) {
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    return {
      x: origin.x + (p[0] * c + p[1] * sn) * scale,
      y: origin.y + (p[0] * sn - p[1] * c) * scale,
    };
  }

  /** The flung pose: back arched, arms thrown over the head, legs flailing. */
  function flightPose(t) {
    const ph = (body ? body.phase : 0) + t * 17;
    const w = Math.sin(ph);
    const w2 = Math.cos(ph * 0.8 + 1.1);
    return {
      arm: [
        [-2.5 + w * 0.28, 0.6 + w2 * 0.44],
        [-2.18 - w * 0.26, 0.4 - w2 * 0.38],
      ],
      leg: [
        [-0.34 + w2 * 0.34, -1.3 - w * 0.46],
        [0.3 + w * 0.36, -1.08 + w2 * 0.42],
      ],
    };
  }

  /** The pose it folds into as it hits: arms and legs thrown wide. */
  function impactPose() {
    return {
      arm: [[-2.35, 0.55], [2.25, 0.5]],
      leg: [[-0.72, 0.22], [0.78, 0.28]],
    };
  }

  function localBody(pose) {
    const B = BODY;
    const sh = B.neckY - 0.04;
    const out = {
      pelvis: [0, 0],
      chest: [0, B.chestY],
      neck: [0, B.neckY],
      head: [0, B.neckY + B.headLift],
      shoulderL: [-B.shoulderW, sh],
      shoulderR: [B.shoulderW, sh],
      hipL: [-B.hipW, 0],
      hipR: [B.hipW, 0],
    };
    const arm = (side, a1, a2) => {
      const root = [side * B.shoulderW, sh];
      const e = [root[0] + Math.sin(a1) * B.upperArm, root[1] - Math.cos(a1) * B.upperArm];
      const h = [e[0] + Math.sin(a1 + a2) * B.foreArm, e[1] - Math.cos(a1 + a2) * B.foreArm];
      return { e, h };
    };
    const leg = (side, a1, a2) => {
      const root = [side * B.hipW, 0];
      const k = [root[0] + Math.sin(a1) * B.thigh, root[1] - Math.cos(a1) * B.thigh];
      const f = [k[0] + Math.sin(a1 + a2) * B.shin, k[1] - Math.cos(a1 + a2) * B.shin];
      return { k, f };
    };
    const al = arm(-1, pose.arm[0][0], pose.arm[0][1]);
    const ar = arm(1, pose.arm[1][0], pose.arm[1][1]);
    const ll = leg(-1, pose.leg[0][0], pose.leg[0][1]);
    const lr = leg(1, pose.leg[1][0], pose.leg[1][1]);
    out.elbowL = al.e;
    out.handL = al.h;
    out.elbowR = ar.e;
    out.handR = ar.h;
    out.kneeL = ll.k;
    out.footL = ll.f;
    out.kneeR = lr.k;
    out.footR = lr.f;
    return out;
  }

  function jointsFor(pose, origin, rot, scale) {
    const local = localBody(pose);
    const j = {};
    for (const k of Object.keys(local)) j[k] = place(local[k], origin, rot, scale);
    return j;
  }

  /* ---------------------------------------------------------- comic effects */

  /** Chunky outlined comic lettering, optionally on a jagged starburst. */
  function drawComicText(c, text, x, y, size, rot, alpha, fill = '#ffe14a', burst = false, accent = '#ff7a2f') {
    if (alpha <= 0) return;
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.globalAlpha = alpha;
    c.font = `900 ${Math.max(10, size)}px ${COMIC_FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    if (burst) {
      starPath(c, 0, 0, 12, size * 2.15, size * 1.38, -Math.PI / 2 + 0.15);
      c.fillStyle = accent;
      c.fill();
      c.strokeStyle = '#1a1110';
      c.lineWidth = Math.max(3, size * 0.12);
      c.stroke();
      starPath(c, 0, 0, 12, size * 1.78, size * 1.12, -Math.PI / 2);
      c.fillStyle = 'rgba(255,248,196,0.88)';
      c.fill();
    }
    c.strokeStyle = '#1a1110';
    c.lineWidth = Math.max(3.5, size * 0.17);
    c.strokeText(text, 0, 0);
    c.fillStyle = fill;
    c.fillText(text, 0, 0);
    c.restore();
  }

  /** Queue a cartoon hit word, kept inside the frame so it never clips. */
  function comicBurst(text, x, y, opts = {}) {
    const size = (opts.size || 0.085) * Math.min(W, H);
    const padX = size * 1.35;
    comic.push({
      text,
      x: Math.max(padX, Math.min(W - padX, x)),
      y: Math.max(size * 1.35, Math.min(H * 0.88 - size, y)),
      size,
      age: 0,
      life: opts.life || 1.05,
      rot: opts.rot === undefined ? rand(-0.14, 0.14) : opts.rot,
      fill: opts.fill || '#ffe14a',
      accent: opts.accent || '#ff7a2f',
    });
  }

  function drawComic(dt) {
    for (let i = comic.length - 1; i >= 0; i -= 1) {
      const k = comic[i];
      k.age += dt;
      if (k.age >= k.life) {
        comic.splice(i, 1);
        continue;
      }
      const pop = k.age < 0.12
        ? 0.5 + (k.age / 0.12) * 0.72
        : k.age < 0.28
          ? 1.22 - ((k.age - 0.12) / 0.16) * 0.24
          : 0.98 + Math.min(1, (k.age - 0.28) / 0.18) * 0.02;
      const alpha = Math.min(1, k.age / 0.05) * Math.min(1, (k.life - k.age) / 0.28);
      const wob = Math.sin(k.age * 24) * 0.035 * Math.max(0, 1 - k.age / 0.5);
      drawComicText(ctx, k.text, k.x, k.y - k.age * 22, k.size * pop, k.rot + wob, alpha, k.fill, true, k.accent);
    }
  }

  /* ------------------------------------------------------------ the drawing */

  function capsule(c, a, b, ra, rb) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    c.beginPath();
    c.arc(a.x, a.y, ra, ang + Math.PI / 2, ang - Math.PI / 2, false);
    c.arc(b.x, b.y, rb, ang - Math.PI / 2, ang + Math.PI / 2, false);
    c.closePath();
  }

  /** A limb with a lit side and a shadow side, so it reads as round. */
  function limb(c, a, b, ra, rb, colors) {
    capsule(c, a, b, ra, rb);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const R = Math.max(ra, rb) * 1.4;
    const g = c.createLinearGradient(mx - R * 0.8, my - R, mx + R * 0.8, my + R);
    g.addColorStop(0, colors[2]);
    g.addColorStop(0.42, colors[1]);
    g.addColorStop(1, colors[0]);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = Math.max(0.8, R * 0.14);
    c.strokeStyle = 'rgba(8,12,18,0.42)';
    c.stroke();

    // a thin lit edge on the light-facing side, so the limb stays readable
    const dl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let nx = -(b.y - a.y) / dl;
    let ny = (b.x - a.x) / dl;
    if (nx * -0.7 + ny * -0.7 < 0) { nx = -nx; ny = -ny; }
    c.beginPath();
    c.moveTo(a.x + nx * ra * 0.52, a.y + ny * ra * 0.52);
    c.lineTo(b.x + nx * rb * 0.52, b.y + ny * rb * 0.52);
    c.strokeStyle = 'rgba(255,240,214,0.22)';
    c.lineWidth = Math.max(0.8, R * 0.11);
    c.stroke();
  }

  /** The hood, bunched behind the shoulders. Drawn under the torso. */
  function drawHood(c, j, s) {
    const cx = (j.neck.x + j.chest.x) / 2;
    const cy = (j.neck.y + j.chest.y) / 2;
    const ang = Math.atan2(j.neck.y - j.chest.y, j.neck.x - j.chest.x);
    c.save();
    c.translate(cx, cy);
    c.rotate(ang);
    c.beginPath();
    c.ellipse(-0.055 * s, 0, 0.135 * s, 0.115 * s, 0, 0, Math.PI * 2);
    const g = c.createRadialGradient(-0.06 * s, -0.03 * s, 0.01 * s, 0, 0, 0.16 * s);
    g.addColorStop(0, '#3a3f48');
    g.addColorStop(0.65, HOODIE[1]);
    g.addColorStop(1, HOODIE[0]);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = Math.max(1, 0.012 * s);
    c.strokeStyle = 'rgba(6,9,13,0.65)';
    c.stroke();
    // the fold across the top of the hood
    c.beginPath();
    c.ellipse(-0.07 * s, -0.035 * s, 0.088 * s, 0.05 * s, -0.35, 0, Math.PI * 2);
    c.fillStyle = 'rgba(74,82,94,0.5)';
    c.fill();
    c.restore();
  }

  /** Gear worn behind the torso: packs, the hero's sword and coat tails. */
  function drawBackItems(c, j, s) {
    const hasBack = look.back === 'backpack' || look.back === 'sword'
      || look.outfit === 'pirate' || look.outfit === 'goth';
    if (!hasBack) return;
    const cx = (j.neck.x + j.chest.x) / 2;
    const cy = (j.neck.y + j.chest.y) / 2;
    const ang = Math.atan2(j.neck.y - j.chest.y, j.neck.x - j.chest.x);
    c.save();
    c.translate(cx, cy);
    c.rotate(ang);
    if (look.back === 'backpack') {
      const pack = look.outfit === 'courier' ? '#1d5b5c' : '#6b4a2c';
      roundRect(c, -0.24 * s, 0.08 * s, 0.34 * s, 0.21 * s, 0.055 * s);
      c.fillStyle = pack;
      c.fill();
      c.strokeStyle = 'rgba(8,10,12,0.65)';
      c.lineWidth = Math.max(1, 0.012 * s);
      c.stroke();
      roundRect(c, -0.14 * s, 0.11 * s, 0.15 * s, 0.12 * s, 0.03 * s);
      c.fillStyle = mixHex(pack, '#fff2dc', 0.2);
      c.fill();
      c.strokeStyle = 'rgba(8,10,12,0.45)';
      c.lineWidth = Math.max(0.8, 0.008 * s);
      c.stroke();
      c.beginPath();
      c.moveTo(-0.12 * s, 0.1 * s);
      c.lineTo(-0.12 * s, -0.04 * s);
      c.moveTo(0.0, 0.1 * s);
      c.lineTo(0.0, -0.04 * s);
      c.strokeStyle = '#3a2a1c';
      c.lineWidth = Math.max(1.2, 0.02 * s);
      c.stroke();
    } else if (look.back === 'sword') {
      // shield behind, blade slung up over the shoulder
      c.beginPath();
      c.ellipse(-0.04 * s, 0.15 * s, 0.17 * s, 0.11 * s, -0.3, 0, Math.PI * 2);
      c.fillStyle = '#41506a';
      c.fill();
      c.strokeStyle = '#d8c27a';
      c.lineWidth = Math.max(1, 0.017 * s);
      c.stroke();
      c.strokeStyle = '#2a2f3a';
      c.lineWidth = Math.max(2, 0.045 * s);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-0.16 * s, -0.02 * s);
      c.lineTo(0.3 * s, 0.18 * s);
      c.stroke();
      c.strokeStyle = '#dfe7ef';
      c.lineWidth = Math.max(1, 0.026 * s);
      c.beginPath();
      c.moveTo(-0.16 * s, -0.02 * s);
      c.lineTo(0.3 * s, 0.18 * s);
      c.stroke();
      c.strokeStyle = '#8f6a36';
      c.lineWidth = Math.max(1.4, 0.03 * s);
      c.beginPath();
      c.moveTo(-0.27 * s, -0.07 * s);
      c.lineTo(-0.15 * s, -0.025 * s);
      c.stroke();
    } else {
      const coat = HOODIE[0];
      c.fillStyle = coat;
      c.beginPath();
      c.moveTo(-0.08 * s, -0.12 * s);
      c.quadraticCurveTo(-0.52 * s, -0.2 * s, -0.64 * s, -0.04 * s);
      c.lineTo(-0.55 * s, 0.04 * s);
      c.quadraticCurveTo(-0.34 * s, 0.08 * s, -0.06 * s, 0.12 * s);
      c.closePath();
      c.fill();
      c.fillStyle = mixHex(coat, '#ffffff', 0.08);
      c.beginPath();
      c.moveTo(-0.08 * s, 0.04 * s);
      c.quadraticCurveTo(-0.48 * s, 0.12 * s, -0.66 * s, 0.1 * s);
      c.lineTo(-0.52 * s, 0.2 * s);
      c.quadraticCurveTo(-0.28 * s, 0.22 * s, -0.05 * s, 0.16 * s);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  /** Bilinear point on the torso, so costume panels follow the ragdoll's pose. */
  function quadPoint(j, u, v) {
    const tx = lerp(j.shoulderL.x, j.shoulderR.x, u);
    const ty = lerp(j.shoulderL.y, j.shoulderR.y, u);
    const bx = lerp(j.hipL.x, j.hipR.x, u);
    const by = lerp(j.hipL.y, j.hipR.y, u);
    return { x: lerp(tx, bx, v), y: lerp(ty, by, v) };
  }

  function panelPath(c, j, u0, v0, u1, v1) {
    const a = quadPoint(j, u0, v0);
    const b = quadPoint(j, u1, v0);
    const d = quadPoint(j, u1, v1);
    const e = quadPoint(j, u0, v1);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.lineTo(d.x, d.y);
    c.lineTo(e.x, e.y);
    c.closePath();
  }

  function lineQuad(c, j, u0, v0, u1, v1) {
    const a = quadPoint(j, u0, v0);
    const b = quadPoint(j, u1, v1);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }

  function downVector(j) {
    const dx = j.pelvis.x - j.chest.x;
    const dy = j.pelvis.y - j.chest.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  function drawFlower(c, p, r, petal, center = '#ffd166') {
    c.fillStyle = petal;
    for (let k = 0; k < 5; k += 1) {
      const a = (k / 5) * Math.PI * 2;
      c.beginPath();
      c.arc(p.x + Math.cos(a) * r * 0.62, p.y + Math.sin(a) * r * 0.62, r * 0.48, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath();
    c.arc(p.x, p.y, r * 0.32, 0, Math.PI * 2);
    c.fillStyle = center;
    c.fill();
  }

  /** Costume front details, drawn over the fitted torso while it follows the pose. */
  function drawOutfitFront(c, j, s) {
    const top = HOODIE[1];
    const dk = HOODIE[0];
    const lt = HOODIE[2];
    const shirt = TANK[1];
    const down = downVector(j);
    const line = (color, w = 0.018) => {
      c.strokeStyle = color;
      c.lineWidth = Math.max(0.8, w * s);
      c.lineCap = 'round';
      c.lineJoin = 'round';
    };
    const fillPanel = (u0, v0, u1, v1, color) => {
      panelPath(c, j, u0, v0, u1, v1);
      c.fillStyle = color;
      c.fill();
    };
    const dot = (u, v, r, color) => {
      const p = quadPoint(j, u, v);
      c.beginPath();
      c.arc(p.x, p.y, r * s, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
    };
    const band = (v0, v1, color) => fillPanel(0, v0, 1, v1, color);
    const skirt = (color, len, hem) => {
      const a = j.hipL;
      const b = j.hipR;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const ax = a.x + down.x * len * s + (a.x - mx) * 0.35;
      const ay = a.y + down.y * len * s + (a.y - my) * 0.35;
      const bx = b.x + down.x * len * s + (b.x - mx) * 0.35;
      const by = b.y + down.y * len * s + (b.y - my) * 0.35;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.lineTo(bx, by);
      c.lineTo(ax, ay);
      c.closePath();
      c.fillStyle = color;
      c.fill();
      if (hem) {
        line(hem, 0.022);
        c.beginPath();
        c.moveTo(ax, ay);
        c.lineTo(bx, by);
        c.stroke();
      }
    };
    switch (look.outfit) {
      case 'suit': {
        fillPanel(0.31, 0.03, 0.69, 0.86, '#f4f0e6');
        for (const sx of [-1, 1]) {
          const a = quadPoint(j, 0.5 + sx * 0.21, 0.03);
          const b = quadPoint(j, 0.5 + sx * 0.08, 0.08);
          const d = quadPoint(j, 0.5 + sx * 0.035, 0.58);
          const e = quadPoint(j, 0.5 + sx * 0.26, 0.42);
          c.beginPath();
          c.moveTo(a.x, a.y);
          c.lineTo(b.x, b.y);
          c.lineTo(d.x, d.y);
          c.lineTo(e.x, e.y);
          c.closePath();
          c.fillStyle = dk;
          c.fill();
          line(lt, 0.012);
          c.stroke();
        }
        const tie = [quadPoint(j, 0.5, 0.09), quadPoint(j, 0.565, 0.14), quadPoint(j, 0.535, 0.6), quadPoint(j, 0.5, 0.66), quadPoint(j, 0.465, 0.6), quadPoint(j, 0.435, 0.14)];
        c.beginPath();
        c.moveTo(tie[0].x, tie[0].y);
        for (let i = 1; i < tie.length; i += 1) c.lineTo(tie[i].x, tie[i].y);
        c.closePath();
        c.fillStyle = '#a52c33';
        c.fill();
        line('#6e1c22', 0.01);
        c.stroke();
        for (const v of [0.32, 0.56, 0.78]) dot(0.5, v, 0.016, '#1a1f26');
        break;
      }
      case 'hawaiian': {
        fillPanel(0.47, 0.04, 0.53, 0.9, '#1f6b68');
        for (const [u, v, r, petal] of [[0.34, 0.22, 0.045, '#ff5fa2'], [0.7, 0.34, 0.05, '#fff0c8'], [0.4, 0.56, 0.042, '#ff8c42'], [0.72, 0.67, 0.045, '#ff5fa2'], [0.3, 0.8, 0.04, '#fff0c8'], [0.62, 0.15, 0.035, '#ff8c42']]) {
          drawFlower(c, quadPoint(j, u, v), r * s, petal);
        }
        for (const v of [0.2, 0.44, 0.68]) dot(0.5, v, 0.014, '#143f3d');
        break;
      }
      case 'nurse': {
        skirt('#eef1f4', 0.22, '#c8d0d8');
        fillPanel(0.42, 0.04, 0.58, 0.78, '#e2e8ec');
        const cross = quadPoint(j, 0.5, 0.25);
        c.fillStyle = '#d9343e';
        c.fillRect(cross.x - 0.032 * s, cross.y - 0.085 * s, 0.064 * s, 0.17 * s);
        c.fillRect(cross.x - 0.085 * s, cross.y - 0.032 * s, 0.17 * s, 0.064 * s);
        for (const v of [0.46, 0.58, 0.7]) dot(0.5, v, 0.014, '#8f9aa5');
        line('#39434d', 0.022);
        const a = quadPoint(j, 0.2, 0.03);
        const b = quadPoint(j, 0.3, 0.28);
        const m = quadPoint(j, 0.5, 0.36);
        const d = quadPoint(j, 0.7, 0.28);
        const e = quadPoint(j, 0.8, 0.03);
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.quadraticCurveTo(b.x, b.y, m.x, m.y);
        c.quadraticCurveTo(d.x, d.y, e.x, e.y);
        c.stroke();
        dot(0.3, 0.33, 0.036, '#c8d2dc');
        dot(0.3, 0.33, 0.018, '#7f8b96');
        break;
      }
      case 'drifter': {
        line('rgba(34,46,28,0.55)', 0.012);
        for (const u of [0.2, 0.44, 0.68, 0.88]) lineQuad(c, j, u, 0.04, u, 0.82);
        for (const v of [0.16, 0.36, 0.56, 0.74]) lineQuad(c, j, 0.05, v, 0.95, v);
        line('#3a2a1c', 0.045);
        lineQuad(c, j, 0.22, 0.02, 0.2, 0.8);
        lineQuad(c, j, 0.78, 0.02, 0.8, 0.8);
        band(0.82, 0.96, '#3a2a1c');
        fillPanel(0.43, 0.82, 0.57, 0.96, '#c9a34a');
        line('#6b4a2c', 0.014);
        panelPath(c, j, 0.43, 0.82, 0.57, 0.96);
        c.stroke();
        dot(0.5, 0.89, 0.025, '#5a3a22');
        break;
      }
      case 'biker': {
        fillPanel(0.34, 0.04, 0.66, 0.86, TANK[1]);
        for (const sx of [-1, 1]) {
          const a = quadPoint(j, 0.5 + sx * 0.18, 0.02);
          const b = quadPoint(j, 0.5 + sx * 0.06, 0.12);
          const d = quadPoint(j, 0.5 + sx * 0.03, 0.46);
          const e = quadPoint(j, 0.5 + sx * 0.24, 0.3);
          c.beginPath();
          c.moveTo(a.x, a.y);
          c.lineTo(b.x, b.y);
          c.lineTo(d.x, d.y);
          c.lineTo(e.x, e.y);
          c.closePath();
          c.fillStyle = dk;
          c.fill();
          line(lt, 0.012);
          c.stroke();
        }
        line('#aeb8c2', 0.016);
        lineQuad(c, j, 0.5, 0.14, 0.5, 0.88);
        for (const v of [0.3, 0.52, 0.74]) dot(0.5, v, 0.02, '#dfe6ec');
        break;
      }
      case 'pirate': {
        fillPanel(0.3, 0.02, 0.7, 0.78, TANK[1]);
        line('#d8b45a', 0.024);
        lineQuad(c, j, 0.3, 0.03, 0.35, 0.76);
        lineQuad(c, j, 0.7, 0.03, 0.65, 0.76);
        for (const v of [0.22, 0.42, 0.62]) {
          dot(0.4, v, 0.024, '#d8b45a');
          dot(0.6, v, 0.024, '#d8b45a');
        }
        band(0.78, 0.95, '#2a1c12');
        fillPanel(0.43, 0.78, 0.57, 0.95, '#d8b45a');
        dot(0.5, 0.865, 0.026, '#6b4a2c');
        break;
      }
      case 'courier': {
        fillPanel(0.26, 0.52, 0.74, 1, SKIN);
        fillPanel(0.26, 0.46, 0.74, 0.56, top);
        fillPanel(0.26, 0.94, 0.74, 1, look.shortsColor);
        band(0.0, 0.07, look.shortsColor);
        line('#17262a', 0.05);
        lineQuad(c, j, 0.24, 0.06, 0.74, 0.56);
        line('#aeb8c2', 0.014);
        lineQuad(c, j, 0.3, 0.2, 0.36, 0.16);
        dot(0.5, 0.68, 0.016, '#1a1512');
        break;
      }
      case 'jungle': {
        for (const [u, v, r, col] of [[0.33, 0.16, 0.1, '#4a8a3a'], [0.55, 0.18, 0.115, '#6a9a4a'], [0.74, 0.14, 0.09, '#4a8a3a']]) {
          const p = quadPoint(j, u, v);
          c.beginPath();
          c.moveTo(p.x - 0.055 * s, p.y - 0.07 * s);
          c.lineTo(p.x + 0.055 * s, p.y - 0.05 * s);
          c.lineTo(p.x, p.y + r * s);
          c.closePath();
          c.fillStyle = col;
          c.fill();
          line('rgba(10,24,12,0.55)', 0.012);
          c.stroke();
        }
        band(0.86, 0.98, '#d6a13a');
        dot(0.5, 0.92, 0.03, '#8f5f24');
        const leafCols = ['#2f6e38', '#4a8a3a', '#6a9a4a'];
        for (let k = 0; k < 7; k += 1) {
          const t0 = k / 7;
          const t1 = (k + 1) / 7;
          const p0 = quadPoint(j, t0, 0.97);
          const p1 = quadPoint(j, t1, 0.97);
          const len = (k % 2 ? 0.12 : 0.17) * s;
          const tx = (p0.x + p1.x) / 2 + down.x * len;
          const ty = (p0.y + p1.y) / 2 + down.y * len;
          c.beginPath();
          c.moveTo(p0.x, p0.y);
          c.lineTo(p1.x, p1.y);
          c.lineTo(tx, ty);
          c.closePath();
          c.fillStyle = leafCols[k % 3];
          c.fill();
          line('rgba(8,20,10,0.5)', 0.012);
          c.stroke();
        }
        break;
      }
      case 'hero': {
        skirt(mixHex(top, '#0b2412', 0.28), 0.17, '#e8c95c');
        fillPanel(0.38, 0.03, 0.62, 0.26, TANK[1]);
        line('#d8cfa8', 0.02);
        lineQuad(c, j, 0.38, 0.04, 0.5, 0.34);
        lineQuad(c, j, 0.62, 0.04, 0.5, 0.34);
        band(0.82, 0.95, '#e8c95c');
        fillPanel(0.43, 0.82, 0.57, 0.95, '#8f6a2a');
        dot(0.5, 0.885, 0.026, '#f4e3a1');
        for (const du of [-0.065, 0.065]) {
          const p = quadPoint(j, 0.5 + du, 0.4);
          c.beginPath();
          c.moveTo(p.x, p.y - 0.04 * s);
          c.lineTo(p.x + 0.06 * s, p.y + 0.04 * s);
          c.lineTo(p.x - 0.06 * s, p.y + 0.04 * s);
          c.closePath();
          c.fillStyle = '#e8c95c';
          c.fill();
        }
        break;
      }
      case 'goth': {
        skirt(dk, 0.25, '#3a3540');
        line('#4a4552', 0.02);
        lineQuad(c, j, 0.32, 0.04, 0.44, 0.52);
        lineQuad(c, j, 0.68, 0.04, 0.56, 0.52);
        lineQuad(c, j, 0.5, 0.12, 0.5, 0.86);
        band(0.8, 0.94, '#0a0910');
        fillPanel(0.43, 0.8, 0.57, 0.94, '#b8c2cc');
        dot(0.5, 0.87, 0.024, '#22202a');
        for (const v of [0.3, 0.56]) {
          dot(0.4, v, 0.018, '#b8c2cc');
          dot(0.6, v, 0.018, '#b8c2cc');
        }
        const ch = quadPoint(j, 0.5, 0.02);
        roundRect(c, ch.x - 0.07 * s, ch.y - 0.018 * s, 0.14 * s, 0.036 * s, 0.015 * s);
        c.fillStyle = '#b92a3a';
        c.fill();
        break;
      }
      case 'punk': {
        fillPanel(0.33, 0.06, 0.67, 0.88, TANK[1]);
        line('#c4ced8', 0.012);
        for (const u of [0.25, 0.75]) {
          for (const v of [0.14, 0.28, 0.42, 0.56, 0.7, 0.84]) dot(u, v, 0.018, '#c4ced8');
        }
        c.beginPath();
        const a = quadPoint(j, 0.25, 0.12);
        const b = quadPoint(j, 0.5, 0.38);
        const d = quadPoint(j, 0.75, 0.16);
        c.moveTo(a.x, a.y);
        c.quadraticCurveTo(b.x, b.y + 0.05 * s, d.x, d.y);
        c.stroke();
        for (const sx of [-1, 1]) {
          const p = quadPoint(j, 0.5 + sx * 0.28, 0.02);
          c.beginPath();
          c.moveTo(p.x - 0.035 * s, p.y);
          c.lineTo(p.x, p.y - 0.075 * s);
          c.lineTo(p.x + 0.035 * s, p.y);
          c.closePath();
          c.fillStyle = '#d0d7de';
          c.fill();
        }
        break;
      }
      case 'glamour': {
        // cherry halter crop top, bare midriff, high-rise racing shorts, gold zip
        fillPanel(0.28, 0.12, 0.72, 0.46, '#c21a26');
        fillPanel(0.28, 0.62, 0.72, 1, '#a8121a');
        band(0.60, 0.645, '#f2e6cc');
        line('#ffc24a', 0.016);
        lineQuad(c, j, 0.5, 0.14, 0.5, 0.44);
        line('#f2e6cc', 0.012);
        lineQuad(c, j, 0.33, 0.14, 0.37, 0.44);
        lineQuad(c, j, 0.67, 0.14, 0.63, 0.44);
        line('#1a1010', 0.012);
        lineQuad(c, j, 0.5, 0.06, 0.34, 0.14);
        lineQuad(c, j, 0.5, 0.06, 0.66, 0.14);
        dot(0.5, 0.06, 0.018, '#ffc24a');
        for (let cy = 0; cy < 3; cy += 1) {
          for (let cx = 0; cx < 2; cx += 1) {
            fillPanel(0.62 + cx * 0.075, 0.66 + cy * 0.06, 0.695 + cx * 0.075, 0.72 + cy * 0.06, (cx + cy) % 2 ? '#f4efe6' : '#14100f');
          }
        }
        break;
      }
      case 'hexed': {
        // satin violet sweetheart corset crop top with silver piping, bare midriff,
        // black high-waisted shorts, purple hip drape, dark tights, silver choker
        fillPanel(0.30, 0.12, 0.70, 0.42, '#70349e');
        line('#d6d8e4', 0.012);
        lineQuad(c, j, 0.30, 0.12, 0.70, 0.12);
        lineQuad(c, j, 0.30, 0.12, 0.34, 0.30);
        lineQuad(c, j, 0.70, 0.12, 0.66, 0.30);
        lineQuad(c, j, 0.42, 0.12, 0.42, 0.40);
        lineQuad(c, j, 0.58, 0.12, 0.58, 0.40);
        lineQuad(c, j, 0.34, 0.30, 0.42, 0.40);
        lineQuad(c, j, 0.66, 0.30, 0.58, 0.40);
        fillPanel(0.30, 0.62, 0.70, 0.86, '#1a161e');
        band(0.60, 0.625, '#d6d8e4');
        fillPanel(0.66, 0.64, 0.86, 0.94, '#5c288e');
        line('#d6d8e4', 0.010);
        lineQuad(c, j, 0.66, 0.94, 0.86, 0.94);
        fillPanel(0.30, 0.86, 0.70, 1.0, '#322a3a');
        band(0.84, 0.87, '#16121a');
        band(0.04, 0.075, '#18121e');
        dot(0.5, 0.075, 0.022, '#d6d8e4');
        fillPanel(0.74, 0.34, 0.84, 0.46, '#4a1c7c');
        line('#d6d8e4', 0.008);
        lineQuad(c, j, 0.74, 0.34, 0.84, 0.46);
        lineQuad(c, j, 0.84, 0.34, 0.74, 0.46);
        break;
      }
      case 'sparks': {
        // turquoise cropped performance shell with an ivory V edged in tangerine,
        // bare midriff, pleated turquoise skort over shorts, colour-block cuffs,
        // white high-top court sneakers, orange right pom and teal left pom,
        // high ponytail with an orange metallic cuff
        fillPanel(0.32, 0.10, 0.68, 0.40, '#12b5b0');
        line('#f6eed8', 0.015);
        lineQuad(c, j, 0.33, 0.12, 0.50, 0.40);
        lineQuad(c, j, 0.67, 0.12, 0.50, 0.40);
        line('#fa7a26', 0.008);
        lineQuad(c, j, 0.30, 0.12, 0.50, 0.43);
        lineQuad(c, j, 0.70, 0.12, 0.50, 0.43);
        fillPanel(0.34, 0.40, 0.66, 0.52, '#603c2a');
        fillPanel(0.30, 0.52, 0.70, 0.72, '#0f9fa2');
        band(0.50, 0.53, '#f6eed8');
        band(0.695, 0.72, '#f6eed8');
        line('#0a7e82', 0.011);
        lineQuad(c, j, 0.37, 0.53, 0.35, 0.70);
        lineQuad(c, j, 0.50, 0.53, 0.50, 0.70);
        lineQuad(c, j, 0.63, 0.53, 0.65, 0.70);
        fillPanel(0.36, 0.72, 0.64, 0.88, '#0e6b70');
        fillPanel(0.34, 0.88, 0.47, 0.94, '#603c2a');
        fillPanel(0.53, 0.88, 0.66, 0.94, '#603c2a');
        fillPanel(0.33, 0.94, 0.47, 1.0, '#f2f0e8');
        fillPanel(0.53, 0.94, 0.67, 1.0, '#f2f0e8');
        line('#12b5b0', 0.014);
        lineQuad(c, j, 0.33, 0.955, 0.47, 0.955);
        lineQuad(c, j, 0.53, 0.955, 0.67, 0.955);
        line('#fa7a26', 0.010);
        lineQuad(c, j, 0.34, 0.985, 0.46, 0.985);
        lineQuad(c, j, 0.54, 0.985, 0.66, 0.985);
        dot(0.20, 0.58, 0.055, '#fa7a26');
        dot(0.80, 0.58, 0.055, '#12b5b0');
        dot(0.20, 0.58, 0.022, '#ffc27a');
        dot(0.80, 0.58, 0.022, '#8ff0e8');
        dot(0.50, 0.10, 0.070, '#1c1210');
        fillPanel(0.47, 0.045, 0.53, 0.065, '#ea741e');
        break;
      }
      case 'mechanic': {
        // Zina: red racing crop top with white stripes, black cut-offs, bare
        // legs, red high-tops, gloves and headphones round her neck.
        fillPanel(0.32, 0.08, 0.68, 0.40, '#c9202e');
        line('#f4efe6', 0.018);
        lineQuad(c, j, 0.34, 0.12, 0.60, 0.38);
        lineQuad(c, j, 0.46, 0.12, 0.66, 0.30);
        band(0.39, 0.44, '#1a1010');
        fillPanel(0.34, 0.44, 0.66, 0.52, '#b87346');
        fillPanel(0.30, 0.52, 0.70, 0.74, '#22252c');
        band(0.70, 0.755, '#14100f');
        dot(0.5, 0.72, 0.022, '#e8e2d2');
        fillPanel(0.35, 0.76, 0.48, 0.94, '#b87346');
        fillPanel(0.52, 0.76, 0.65, 0.94, '#b87346');
        fillPanel(0.34, 0.94, 0.48, 1.0, '#d92f3a');
        fillPanel(0.52, 0.94, 0.66, 1.0, '#d92f3a');
        line('#f4efe6', 0.014);
        lineQuad(c, j, 0.35, 0.965, 0.47, 0.965);
        lineQuad(c, j, 0.53, 0.965, 0.65, 0.965);
        dot(0.33, 0.27, 0.05, '#c9202e');
        dot(0.67, 0.27, 0.05, '#c9202e');
        dot(0.33, 0.27, 0.022, '#1a1010');
        dot(0.67, 0.27, 0.022, '#1a1010');
        break;
      }
      case 'diver': {
        // Inês: blue patterned bikini with gold rings, bare midriff and legs,
        // and clear heeled sandals.
        fillPanel(0.34, 0.10, 0.44, 0.24, '#3d7fc4');
        fillPanel(0.56, 0.10, 0.66, 0.24, '#3d7fc4');
        line('#e8f1fb', 0.012);
        lineQuad(c, j, 0.35, 0.12, 0.43, 0.12);
        lineQuad(c, j, 0.57, 0.12, 0.65, 0.12);
        lineQuad(c, j, 0.34, 0.12, 0.43, 0.24);
        lineQuad(c, j, 0.66, 0.12, 0.57, 0.24);
        dot(0.5, 0.11, 0.018, '#e8c95c');
        fillPanel(0.36, 0.54, 0.64, 0.68, '#3d7fc4');
        line('#e8f1fb', 0.010);
        lineQuad(c, j, 0.38, 0.56, 0.5, 0.66);
        lineQuad(c, j, 0.62, 0.56, 0.5, 0.66);
        dot(0.35, 0.55, 0.018, '#e8c95c');
        dot(0.65, 0.55, 0.018, '#e8c95c');
        fillPanel(0.35, 0.68, 0.48, 0.94, '#b86f44');
        fillPanel(0.52, 0.68, 0.65, 0.94, '#b86f44');
        fillPanel(0.34, 0.94, 0.48, 1.0, '#dce8ee');
        fillPanel(0.52, 0.94, 0.66, 1.0, '#dce8ee');
        line('#b9cbd6', 0.014);
        lineQuad(c, j, 0.34, 0.95, 0.48, 0.99);
        lineQuad(c, j, 0.52, 0.95, 0.66, 0.99);
        break;
      }
      case 'singer': {
        // Ruby: purple sequin stage dress with star accents, one white wrist
        // cuff, bare legs and shimmering pink heels.
        fillPanel(0.32, 0.10, 0.68, 0.36, '#6e3aa8');
        fillPanel(0.24, 0.36, 0.76, 0.62, '#5a2a8a');
        fillPanel(0.28, 0.62, 0.72, 0.74, '#5a2a8a');
        band(0.34, 0.39, '#e8dff4');
        for (const [u, v] of [[0.38, 0.2], [0.62, 0.3], [0.46, 0.5], [0.68, 0.52], [0.36, 0.66], [0.58, 0.68]]) {
          dot(u, v, 0.018, '#e8dff4');
        }
        dot(0.5, 0.28, 0.055, '#f4f0ff');
        dot(0.5, 0.28, 0.024, '#e8c95c');
        fillPanel(0.35, 0.74, 0.48, 0.94, '#d99070');
        fillPanel(0.52, 0.74, 0.65, 0.94, '#d99070');
        fillPanel(0.34, 0.94, 0.48, 1.0, '#f0b8c4');
        fillPanel(0.52, 0.94, 0.66, 1.0, '#f0b8c4');
        fillPanel(0.20, 0.42, 0.29, 0.50, '#f4f0ff');
        break;
      }
      case 'racer': {
        fillPanel(0.42, 0, 0.58, 1, '#f4f6f8');
        line('#1a1f24', 0.014);
        lineQuad(c, j, 0.5, 0.06, 0.5, 0.94);
        band(0, 0.08, '#f4f6f8');
        band(0.8, 0.92, '#1a1f24');
        dot(0.5, 0.86, 0.03, '#e8eef2');
        dot(0.32, 0.26, 0.032, '#f4f6f8');
        break;
      }
      case 'skeleton': {
        line('#3a2e22', 0.032);
        for (const v of [0.24, 0.38, 0.52, 0.66]) lineQuad(c, j, 0.22, v, 0.78, v);
        line('#f6efd9', 0.012);
        for (const v of [0.22, 0.36, 0.5, 0.64]) lineQuad(c, j, 0.24, v, 0.76, v);
        line('#3a2e22', 0.024);
        lineQuad(c, j, 0.5, 0.12, 0.5, 0.92);
        dot(0.5, 0.86, 0.05, '#3a2e22');
        break;
      }
      case 'robot': {
        fillPanel(0.18, 0.12, 0.82, 0.52, '#3a4148');
        line('#1a1f24', 0.014);
        panelPath(c, j, 0.18, 0.12, 0.82, 0.52);
        c.stroke();
        dot(0.5, 0.34, 0.08, '#2c3238');
        dot(0.5, 0.34, 0.056, look.eye || '#9df6ff');
        dot(0.5, 0.34, 0.022, '#e8fbff');
        line('#2c3238', 0.022);
        for (const v of [0.62, 0.74, 0.86]) lineQuad(c, j, 0.24, v, 0.76, v);
        for (const u of [0.24, 0.76]) {
          for (const v of [0.16, 0.48]) dot(u, v, 0.018, '#8c97a3');
        }
        break;
      }
      case 'castaway': {
        line('#d9d2c3', 0.085);
        lineQuad(c, j, 0.15, 0.28, 0.85, 0.56);
        lineQuad(c, j, 0.85, 0.32, 0.15, 0.62);
        line('#f6f2e8', 0.058);
        lineQuad(c, j, 0.15, 0.28, 0.85, 0.56);
        lineQuad(c, j, 0.85, 0.32, 0.15, 0.62);
        line('rgba(70,80,86,0.45)', 0.01);
        for (const v of [0.3, 0.42, 0.54]) lineQuad(c, j, 0.25, v, 0.78, v);
        for (let k = 0; k < 5; k += 1) {
          const t = (k + 0.5) / 5;
          const p = quadPoint(j, t, 0.96);
          c.beginPath();
          c.moveTo(p.x - 0.035 * s, p.y);
          c.lineTo(p.x + down.x * 0.07 * s, p.y + down.y * 0.07 * s);
          c.lineTo(p.x + 0.035 * s, p.y);
          c.closePath();
          c.fillStyle = SKIN_DARK;
          c.fill();
        }
        break;
      }
      default:
        break;
    }
  }

  function drawTorso(c, j, s) {
    const pad = 0.052 * s;
    c.beginPath();
    c.moveTo(j.shoulderL.x, j.shoulderL.y);
    c.quadraticCurveTo(j.neck.x, j.neck.y - pad * 1.5, j.shoulderR.x, j.shoulderR.y);
    c.quadraticCurveTo(j.hipR.x + pad * 1.15, (j.shoulderR.y + j.hipR.y) / 2, j.hipR.x, j.hipR.y + pad);
    c.quadraticCurveTo((j.hipL.x + j.hipR.x) / 2, j.hipR.y + pad * 2.3, j.hipL.x, j.hipL.y + pad);
    c.quadraticCurveTo(j.hipL.x - pad * 1.15, (j.shoulderL.y + j.hipL.y) / 2, j.shoulderL.x, j.shoulderL.y);
    c.closePath();
    const g = c.createLinearGradient(j.shoulderL.x - pad, j.shoulderL.y, j.hipR.x + pad, j.hipR.y);
    g.addColorStop(0, HOODIE[2]);
    g.addColorStop(0.42, HOODIE[1]);
    g.addColorStop(1, HOODIE[0]);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = Math.max(1, 0.012 * s);
    c.strokeStyle = 'rgba(8,12,18,0.6)';
    c.stroke();

    // shoulder line catching the light, so the chest has a shape
    c.beginPath();
    c.moveTo(j.shoulderL.x + pad * 0.15, j.shoulderL.y + pad * 0.1);
    c.quadraticCurveTo(j.neck.x, j.neck.y - pad * 0.9, j.shoulderR.x - pad * 0.15, j.shoulderR.y + pad * 0.1);
    c.strokeStyle = 'rgba(178,190,206,0.34)';
    c.lineWidth = Math.max(1, 0.014 * s);
    c.stroke();

    if (look.outfit === 'hoodie') {
    // white tank down the open front, with its own soft shade
    const ax = lerp(j.shoulderL.x, j.shoulderR.x, 0.31);
    const bx = lerp(j.shoulderL.x, j.shoulderR.x, 0.69);
    const ty = lerp(j.neck.y, j.pelvis.y, 0.16);
    const by = lerp(j.neck.y, j.pelvis.y, 0.93);
    const collarW = 0.042 * s;
    // a tank top, not a bib: a narrow V at the collar that widens to the waist
    c.beginPath();
    c.moveTo(ax + collarW, ty);
    c.quadraticCurveTo((ax + bx) / 2, ty + 0.055 * s, bx - collarW, ty);
    c.lineTo(bx, ty + 0.15 * s);
    c.lineTo(bx + 0.004 * s, by);
    c.quadraticCurveTo((ax + bx) / 2, by + 0.035 * s, ax - 0.004 * s, by);
    c.lineTo(ax, ty + 0.15 * s);
    c.closePath();
    const tg = c.createLinearGradient(ax, ty, bx, by);
    tg.addColorStop(0, TANK[0]);
    tg.addColorStop(0.45, TANK[1]);
    tg.addColorStop(1, TANK[0]);
    c.fillStyle = tg;
    c.fill();

    // jeans waistband, so the tank stops where the trousers start
    capsule(c, j.hipL, j.hipR, 0.056 * s, 0.056 * s);
    c.fillStyle = JEANS[0];
    c.fill();
    c.strokeStyle = 'rgba(6,9,13,0.5)';
    c.lineWidth = Math.max(1, 0.008 * s);
    c.stroke();

    // the hood's collar ring, bunched round the neck
    c.beginPath();
    c.ellipse(j.neck.x, j.neck.y + 0.006 * s, 0.098 * s, 0.05 * s, 0, 0, Math.PI * 2);
    c.fillStyle = '#2b3037';
    c.fill();
    c.strokeStyle = 'rgba(8,12,18,0.55)';
    c.lineWidth = Math.max(1, 0.008 * s);
    c.stroke();

    // collar, and the two hoodie panels either side of the tank
    c.strokeStyle = 'rgba(10,14,20,0.5)';
    c.lineWidth = Math.max(1, 0.009 * s);
    c.beginPath();
    c.moveTo(ax, ty + 0.14 * s);
    c.lineTo(ax - 0.01 * s, by);
    c.moveTo(bx, ty + 0.14 * s);
    c.lineTo(bx + 0.01 * s, by);
    c.stroke();

    // drawstring, hanging from the collar and swinging with the body
    const swing = Math.sin((body ? body.phase : 0) + clock * 6) * 0.012 * s;
    c.strokeStyle = '#c9ced6';
    c.lineWidth = Math.max(1, 0.008 * s);
    c.lineCap = 'round';
    for (const side of [-1, 1]) {
      const sx = (ax + bx) / 2 + side * 0.028 * s;
      c.beginPath();
      c.moveTo(sx, ty + 0.01 * s);
      c.quadraticCurveTo(sx + swing, ty + 0.06 * s, sx + swing * 1.6, ty + 0.1 * s);
      c.stroke();
      c.fillStyle = '#9aa3ad';
      c.beginPath();
      c.arc(sx + swing * 1.6, ty + 0.104 * s, 0.008 * s, 0, Math.PI * 2);
      c.fill();
    }

    // kangaroo pocket: two angled openings and a curved pouch seam
    c.strokeStyle = 'rgba(8,12,17,0.62)';
    c.lineWidth = Math.max(1, 0.011 * s);
    c.beginPath();
    c.moveTo(j.pelvis.x - 0.115 * s, j.pelvis.y - 0.005 * s);
    c.quadraticCurveTo(j.pelvis.x, j.pelvis.y + 0.065 * s, j.pelvis.x + 0.115 * s, j.pelvis.y - 0.005 * s);
    c.moveTo(j.pelvis.x - 0.12 * s, j.pelvis.y - 0.07 * s);
    c.lineTo(j.pelvis.x - 0.085 * s, j.pelvis.y + 0.008 * s);
    c.moveTo(j.pelvis.x + 0.12 * s, j.pelvis.y - 0.07 * s);
    c.lineTo(j.pelvis.x + 0.085 * s, j.pelvis.y + 0.008 * s);
    c.stroke();
    c.strokeStyle = 'rgba(150,164,184,0.22)';
    c.lineWidth = Math.max(0.8, 0.007 * s);
    c.beginPath();
    c.moveTo(j.pelvis.x - 0.105 * s, j.pelvis.y - 0.03 * s);
    c.quadraticCurveTo(j.pelvis.x, j.pelvis.y + 0.04 * s, j.pelvis.x + 0.105 * s, j.pelvis.y - 0.03 * s);
    c.stroke();

    // ribbed hoodie hem sitting over the waistband
    drawCuff(c, j.hipL, j.hipR, 0.5, 0.036 * s, 0.058 * s, HOODIE, true);
    } else {
      drawOutfitFront(c, j, s);
    }
  }

  /** Long, tied and curly hair that sits behind the skull. */
  function drawBackHair(c, r) {
    const st = look.hairStyle;
    if (st === 'long') {
      c.fillStyle = HAIR;
      c.beginPath();
      c.ellipse(0, r * 0.22, r * 1.06, r * 1.25, 0, 0, Math.PI * 2);
      c.fill();
    } else if (st === 'ponytail') {
      c.fillStyle = HAIR;
      c.beginPath();
      c.moveTo(-r * 0.86, -r * 0.18);
      c.quadraticCurveTo(-r * 1.5, r * 0.25, -r * 1.12, r * 1.18);
      c.quadraticCurveTo(-r * 0.88, r * 0.62, -r * 0.7, r * 0.12);
      c.closePath();
      c.fill();
      c.beginPath();
      c.ellipse(-r * 0.88, -r * 0.06, r * 0.3, r * 0.19, -0.4, 0, Math.PI * 2);
      c.fill();
    } else if (st === 'curly') {
      c.fillStyle = HAIR;
      for (const [cx, cy, rr] of [[-0.95, -0.2, 0.4], [0.95, -0.2, 0.4], [-0.86, 0.3, 0.34], [0.86, 0.3, 0.34], [0, -0.72, 0.46]]) {
        c.beginPath();
        c.arc(r * cx, r * cy, r * rr, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  /** Hair on top of the skull: Noah's sweep plus every roster style. */
  function drawFrontHair(c, r) {
    const st = look.hairStyle;
    const sweep = () => {
      c.fillStyle = HAIR;
      c.beginPath();
      c.moveTo(-r * 0.9, -r * 0.04);
      c.quadraticCurveTo(-r * 0.94, -r * 1.04, 0, -r * 1.02);
      c.quadraticCurveTo(r * 0.9, -r * 1, r * 0.86, -r * 0.3);
      c.quadraticCurveTo(r * 0.56, -r * 0.56, r * 0.12, -r * 0.46);
      c.quadraticCurveTo(-r * 0.36, -r * 0.42, -r * 0.9, -r * 0.04);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(-r * 0.62, -r * 0.78);
      c.quadraticCurveTo(-r * 0.1, -r * 1.02, r * 0.52, -r * 0.72);
      c.strokeStyle = mixHex(HAIR, '#fff5e8', 0.34);
      c.lineWidth = Math.max(0.8, r * 0.1);
      c.stroke();
    };
    if (st === 'bald') {
      c.beginPath();
      c.ellipse(-r * 0.24, -r * 0.56, r * 0.2, r * 0.08, -0.5, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255,240,220,0.18)';
      c.fill();
    } else if (st === 'buzz') {
      c.fillStyle = HAIR;
      c.beginPath();
      c.ellipse(0, -r * 0.14, r * 0.88, r * 0.94, 0, Math.PI * 1.03, Math.PI * 1.97);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,245,230,0.13)';
      c.lineWidth = Math.max(0.6, r * 0.04);
      for (let i = -2; i <= 2; i += 1) {
        c.beginPath();
        c.arc(r * 0.22 * i, -r * 0.6, r * 0.5, -1.3, -0.7);
        c.stroke();
      }
    } else if (st === 'spikes') {
      c.fillStyle = HAIR;
      for (let i = -3; i <= 3; i += 1) {
        const bx = r * 0.25 * i;
        const h = r * (0.55 + (i % 2 ? 0.34 : 0.18));
        c.beginPath();
        c.moveTo(bx - r * 0.22, -r * 0.62);
        c.lineTo(bx + r * 0.06, -r * 0.72 - h);
        c.lineTo(bx + r * 0.26, -r * 0.58);
        c.closePath();
        c.fill();
      }
    } else if (st === 'curly') {
      c.fillStyle = HAIR;
      for (const [cx, cy, rr] of [[-0.72, -0.72, 0.38], [-0.28, -0.96, 0.4], [0.24, -0.98, 0.38], [0.72, -0.72, 0.38], [-0.42, -0.52, 0.3], [0.05, -0.56, 0.32]]) {
        c.beginPath();
        c.arc(r * cx, r * cy, r * rr, 0, Math.PI * 2);
        c.fill();
      }
    } else if (st === 'quiff') {
      c.fillStyle = HAIR;
      c.beginPath();
      c.moveTo(-r * 0.9, -r * 0.12);
      c.quadraticCurveTo(-r * 1.05, -r * 1.18, r * 0.12, -r * 1.25);
      c.quadraticCurveTo(r * 0.95, -r * 1.02, r * 0.86, -r * 0.28);
      c.quadraticCurveTo(r * 0.42, -r * 0.62, -r * 0.16, -r * 0.48);
      c.quadraticCurveTo(-r * 0.56, -r * 0.4, -r * 0.9, -r * 0.12);
      c.closePath();
      c.fill();
      c.strokeStyle = mixHex(HAIR, '#fff5e8', 0.32);
      c.lineWidth = Math.max(0.8, r * 0.1);
      c.beginPath();
      c.moveTo(-r * 0.5, -r * 0.84);
      c.quadraticCurveTo(r * 0.05, -r * 1.14, r * 0.58, -r * 0.76);
      c.stroke();
    } else {
      sweep();
      if (st === 'bun') {
        c.fillStyle = HAIR;
        c.beginPath();
        c.arc(-r * 0.16, -r * 1.08, r * 0.33, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = mixHex(HAIR, '#fff5e8', 0.26);
        c.lineWidth = Math.max(0.7, r * 0.06);
        c.beginPath();
        c.arc(-r * 0.24, -r * 1.16, r * 0.18, -2.4, -1.2);
        c.stroke();
      } else if (st === 'long') {
        c.fillStyle = HAIR;
        c.beginPath();
        c.ellipse(-r * 0.82, r * 0.28, r * 0.22, r * 0.72, 0.12, 0, Math.PI * 2);
        c.ellipse(r * 0.82, r * 0.28, r * 0.22, r * 0.72, -0.12, 0, Math.PI * 2);
        c.fill();
      } else if (st === 'sidepart' || st === 'combed') {
        c.strokeStyle = mixHex(HAIR, '#140d0a', 0.45);
        c.lineWidth = Math.max(0.8, r * 0.055);
        c.beginPath();
        c.moveTo(r * 0.28, -r * 0.97);
        c.quadraticCurveTo(r * 0.02, -r * 0.7, -r * 0.22, -r * 0.46);
        c.stroke();
      } else if (st === 'hero') {
        c.strokeStyle = mixHex(HAIR, '#fff5e8', 0.35);
        c.lineWidth = Math.max(0.8, r * 0.09);
        c.beginPath();
        c.moveTo(-r * 0.5, -r * 0.8);
        c.quadraticCurveTo(r * 0.08, -r * 1.02, r * 0.5, -r * 0.74);
        c.stroke();
      }
    }
  }

  function drawFullBeard(c, r) {
    c.fillStyle = BEARD;
    c.beginPath();
    c.moveTo(-r * 0.8, r * 0.32);
    c.quadraticCurveTo(-r * 0.9, r * 1.06, 0, r * 1.2);
    c.quadraticCurveTo(r * 0.9, r * 1.06, r * 0.8, r * 0.32);
    c.quadraticCurveTo(r * 0.46, r * 0.56, 0, r * 0.5);
    c.quadraticCurveTo(-r * 0.46, r * 0.56, -r * 0.8, r * 0.32);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(10,8,7,0.5)';
    c.lineWidth = Math.max(0.8, r * 0.055);
    c.stroke();
    c.strokeStyle = mixHex(BEARD, '#fff1df', 0.3);
    c.lineWidth = Math.max(0.7, r * 0.05);
    for (const [x0, x1] of [[-0.42, -0.26], [0.02, 0.12], [0.34, 0.5]]) {
      c.beginPath();
      c.moveTo(r * x0, r * 0.72);
      c.quadraticCurveTo(r * (x0 + x1) / 2, r * 0.95, r * x1, r * 1.02);
      c.stroke();
    }
  }

  function drawShades(c, r) {
    c.fillStyle = '#121417';
    roundRect(c, -r * 0.66, -r * 0.02, r * 1.32, r * 0.3, r * 0.11);
    c.fill();
    c.strokeStyle = 'rgba(240,246,252,0.5)';
    c.lineWidth = Math.max(0.7, r * 0.05);
    c.beginPath();
    c.moveTo(-r * 0.48, r * 0.05);
    c.lineTo(-r * 0.26, r * 0.05);
    c.moveTo(r * 0.2, r * 0.05);
    c.lineTo(r * 0.42, r * 0.05);
    c.stroke();
  }

  function drawHeadgear(c, r) {
    if (look.eyepatch) {
      c.strokeStyle = '#171412';
      c.lineWidth = Math.max(1, r * 0.09);
      c.beginPath();
      c.moveTo(-r * 0.86, -r * 0.34);
      c.lineTo(r * 0.7, r * 0.24);
      c.stroke();
      c.fillStyle = '#141210';
      c.beginPath();
      c.ellipse(-r * 0.31, r * 0.07, r * 0.24, r * 0.2, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(214,172,82,0.65)';
      c.lineWidth = Math.max(0.7, r * 0.04);
      c.stroke();
    }
    if (look.piercings) {
      c.strokeStyle = '#d9e2ea';
      c.lineWidth = Math.max(0.8, r * 0.05);
      c.beginPath();
      c.arc(-r * 0.94, r * 0.12, r * 0.13, -1.1, 1.3);
      c.stroke();
      c.beginPath();
      c.arc(r * 0.34, -r * 0.29, r * 0.065, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.arc(-r * 0.46, r * 0.4, r * 0.05, 0, Math.PI * 2);
      c.stroke();
    }
    if (look.pointedEars) {
      c.fillStyle = SKIN;
      for (const sx of [-1, 1]) {
        c.beginPath();
        c.moveTo(sx * r * 0.78, -r * 0.08);
        c.lineTo(sx * r * 1.18, -r * 0.5);
        c.lineTo(sx * r * 0.9, r * 0.2);
        c.closePath();
        c.fill();
      }
    }
    if (look.hat === 'nurse') {
      c.fillStyle = '#f7f9fb';
      c.beginPath();
      c.ellipse(0, -r * 0.82, r * 0.56, r * 0.34, 0, Math.PI, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(30,38,46,0.65)';
      c.lineWidth = Math.max(0.8, r * 0.055);
      c.stroke();
      c.fillStyle = '#d9343e';
      c.fillRect(-r * 0.06, -r * 1.1, r * 0.12, r * 0.28);
      c.fillRect(-r * 0.14, -r * 1.02, r * 0.28, r * 0.12);
    } else if (look.hat === 'pirate') {
      c.fillStyle = '#161a20';
      c.beginPath();
      c.moveTo(-r * 1.15, -r * 0.42);
      c.quadraticCurveTo(-r * 0.6, -r * 0.7, -r * 0.18, -r * 1.24);
      c.lineTo(r * 0.18, -r * 1.24);
      c.quadraticCurveTo(r * 0.6, -r * 0.7, r * 1.15, -r * 0.42);
      c.quadraticCurveTo(0, -r * 0.18, -r * 1.15, -r * 0.42);
      c.closePath();
      c.fill();
      c.strokeStyle = '#d8b45a';
      c.lineWidth = Math.max(0.9, r * 0.06);
      c.stroke();
      c.fillStyle = '#f1ead6';
      c.beginPath();
      c.arc(0, -r * 0.7, r * 0.13, 0, Math.PI * 2);
      c.fill();
    } else if (look.hat === 'hero') {
      c.fillStyle = HOODIE[1];
      c.beginPath();
      c.moveTo(-r * 0.72, -r * 0.82);
      c.quadraticCurveTo(-r * 1.9, -r * 1.34, -r * 2.15, -r * 0.58);
      c.quadraticCurveTo(-r * 1.3, -r * 0.86, -r * 0.58, -r * 0.5);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(8,20,12,0.6)';
      c.lineWidth = Math.max(0.8, r * 0.06);
      c.stroke();
      c.fillStyle = '#e8c95c';
      roundRect(c, -r * 0.7, -r * 0.86, r * 1.4, r * 0.16, r * 0.05);
      c.fill();
    }
  }

  function drawHelmetHead(c, r, expr) {
    c.fillStyle = SKIN_DARK;
    c.beginPath();
    c.rect(-r * 0.28, r * 0.75, r * 0.56, r * 0.5);
    c.fill();
    const shell = c.createLinearGradient(-r, -r, r, r);
    shell.addColorStop(0, HOODIE[2]);
    shell.addColorStop(0.45, HOODIE[1]);
    shell.addColorStop(1, HOODIE[0]);
    c.beginPath();
    c.ellipse(0, -r * 0.04, r * 1.02, r * 1.1, 0, 0, Math.PI * 2);
    c.fillStyle = shell;
    c.fill();
    c.strokeStyle = 'rgba(10,14,18,0.72)';
    c.lineWidth = Math.max(1, r * 0.07);
    c.stroke();
    c.strokeStyle = '#f4f6f8';
    c.lineWidth = Math.max(1.4, r * 0.17);
    c.beginPath();
    c.arc(0, -r * 0.04, r * 0.9, -2.25, -1.35);
    c.stroke();
    roundRect(c, -r * 0.66, r * 0.0, r * 1.32, r * 0.38, r * 0.16);
    c.fillStyle = '#1b222b';
    c.fill();
    c.strokeStyle = 'rgba(220,232,242,0.45)';
    c.lineWidth = Math.max(0.8, r * 0.05);
    c.stroke();
    if (expr === 'impact') {
      c.strokeStyle = '#fff6e8';
      c.lineWidth = Math.max(1.2, r * 0.09);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-r * 0.4, r * 0.1);
      c.lineTo(-r * 0.2, r * 0.2);
      c.lineTo(-r * 0.4, r * 0.28);
      c.moveTo(r * 0.4, r * 0.1);
      c.lineTo(r * 0.2, r * 0.2);
      c.lineTo(r * 0.4, r * 0.28);
      c.stroke();
    } else {
      for (const sx of [-0.3, 0.3]) {
        c.beginPath();
        c.ellipse(r * sx, r * 0.19, r * 0.14, r * 0.11, 0, 0, Math.PI * 2);
        c.fillStyle = '#fff8ee';
        c.fill();
        c.beginPath();
        c.arc(r * (sx + 0.025), r * 0.2, r * 0.06, 0, Math.PI * 2);
        c.fillStyle = '#1b1410';
        c.fill();
      }
    }
    c.strokeStyle = 'rgba(10,14,18,0.6)';
    c.lineWidth = Math.max(0.9, r * 0.06);
    c.beginPath();
    c.moveTo(-r * 0.2, r * 0.6);
    c.lineTo(r * 0.2, r * 0.6);
    c.stroke();
  }

  function drawRobotHead(c, r, expr) {
    c.fillStyle = '#3a4148';
    c.fillRect(-r * 0.26, r * 0.72, r * 0.52, r * 0.52);
    const shell = c.createLinearGradient(-r, -r, r, r);
    shell.addColorStop(0, '#8c97a3');
    shell.addColorStop(0.45, '#6a727b');
    shell.addColorStop(1, '#3a4148');
    c.beginPath();
    c.ellipse(0, -r * 0.04, r * 0.98, r * 1.05, 0, 0, Math.PI * 2);
    c.fillStyle = shell;
    c.fill();
    c.strokeStyle = '#1a1f24';
    c.lineWidth = Math.max(1.1, r * 0.08);
    c.stroke();
    // antenna and red warning lamp
    c.strokeStyle = '#8c97a3';
    c.lineWidth = Math.max(1, r * 0.06);
    c.beginPath();
    c.moveTo(r * 0.1, -r * 0.98);
    c.lineTo(r * 0.18, -r * 1.42);
    c.stroke();
    c.beginPath();
    c.arc(r * 0.18, -r * 1.5, r * 0.12, 0, Math.PI * 2);
    c.fillStyle = '#ff4d4d';
    c.fill();
    // dark face plate
    roundRect(c, -r * 0.74, -r * 0.2, r * 1.48, r * 0.6, r * 0.14);
    c.fillStyle = '#222830';
    c.fill();
    c.strokeStyle = '#8c97a3';
    c.lineWidth = Math.max(0.8, r * 0.05);
    c.stroke();
    const glow = look.eye || '#9df6ff';
    c.fillStyle = glow;
    c.strokeStyle = glow;
    if (expr === 'impact') {
      c.lineWidth = Math.max(1.3, r * 0.09);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-r * 0.46, -r * 0.04);
      c.lineTo(-r * 0.16, r * 0.08);
      c.moveTo(r * 0.46, -r * 0.04);
      c.lineTo(r * 0.16, r * 0.08);
      c.stroke();
    } else if (expr === 'dazed') {
      for (const sx of [-0.32, 0.32]) {
        c.beginPath();
        c.arc(r * sx, r * 0.04, r * 0.15, 0, Math.PI * 2);
        c.lineWidth = Math.max(1.2, r * 0.07);
        c.stroke();
        c.beginPath();
        c.arc(r * (sx + 0.04), r * 0.09, r * 0.045, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      for (const sx of [-0.32, 0.32]) {
        roundRect(c, r * (sx - 0.17), -r * 0.04, r * 0.34, r * 0.16, r * 0.07);
        c.fill();
      }
    }
    // cheek vents and jaw grille
    c.strokeStyle = 'rgba(140,151,163,0.55)';
    c.lineWidth = Math.max(0.7, r * 0.045);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 2; i += 1) {
        c.beginPath();
        c.moveTo(r * sx * 0.62, r * (0.28 + i * 0.1));
        c.lineTo(r * sx * 0.84, r * (0.28 + i * 0.1));
        c.stroke();
      }
    }
    c.beginPath();
    c.arc(0, r * 0.72, r * 0.5, 0.15, Math.PI - 0.15);
    c.strokeStyle = '#3a4148';
    c.lineWidth = Math.max(1, r * 0.09);
    c.stroke();
  }

  function drawSkullHead(c, r, expr) {
    c.fillStyle = '#d8cbaa';
    c.fillRect(-r * 0.22, r * 0.75, r * 0.44, r * 0.52);
    const bone = c.createRadialGradient(-r * 0.38, -r * 0.45, r * 0.1, 0, 0, r * 1.2);
    bone.addColorStop(0, mixHex(SKIN, '#ffffff', 0.45));
    bone.addColorStop(0.6, SKIN);
    bone.addColorStop(1, mixHex(SKIN, '#2a2018', 0.38));
    c.beginPath();
    c.ellipse(0, 0, r * 0.86, r, 0, 0, Math.PI * 2);
    c.fillStyle = bone;
    c.fill();
    c.strokeStyle = 'rgba(42,32,22,0.6)';
    c.lineWidth = Math.max(0.9, r * 0.08);
    c.stroke();
    c.fillStyle = '#1b1712';
    for (const sx of [-0.32, 0.32]) {
      c.beginPath();
      c.ellipse(r * sx, r * 0.05, r * 0.22, r * 0.24, sx * 0.12, 0, Math.PI * 2);
      c.fill();
    }
    if (expr !== 'impact') {
      for (const sx of [-0.32, 0.32]) {
        c.beginPath();
        c.arc(r * (sx + 0.03), r * 0.07, r * 0.075, 0, Math.PI * 2);
        c.fillStyle = '#f6efd9';
        c.fill();
        c.beginPath();
        c.arc(r * (sx + 0.03), r * 0.07, r * 0.035, 0, Math.PI * 2);
        c.fillStyle = '#17130f';
        c.fill();
      }
    }
    c.beginPath();
    c.moveTo(0, r * 0.26);
    c.lineTo(r * 0.12, r * 0.45);
    c.lineTo(-r * 0.1, r * 0.45);
    c.closePath();
    c.fillStyle = '#231b15';
    c.fill();
    // cheek lines and skull cracks
    c.strokeStyle = 'rgba(52,40,28,0.55)';
    c.lineWidth = Math.max(0.7, r * 0.05);
    c.beginPath();
    c.moveTo(-r * 0.54, r * 0.42);
    c.quadraticCurveTo(-r * 0.38, r * 0.56, -r * 0.2, r * 0.5);
    c.moveTo(r * 0.54, r * 0.42);
    c.quadraticCurveTo(r * 0.38, r * 0.56, r * 0.2, r * 0.5);
    c.moveTo(-r * 0.1, -r * 0.86);
    c.lineTo(r * 0.06, -r * 0.64);
    c.lineTo(-r * 0.04, -r * 0.48);
    c.stroke();
    if (expr === 'dazed') {
      roundRect(c, -r * 0.32, r * 0.58, r * 0.64, r * 0.3, r * 0.1);
      c.fillStyle = '#241b15';
      c.fill();
      c.beginPath();
      c.ellipse(r * 0.14, r * 0.82, r * 0.13, r * 0.18, -0.3, 0, Math.PI * 2);
      c.fillStyle = '#e36f6f';
      c.fill();
    } else {
      roundRect(c, -r * 0.34, r * 0.58, r * 0.68, r * 0.26, r * 0.08);
      c.fillStyle = '#fff8ee';
      c.fill();
      c.strokeStyle = 'rgba(30,22,16,0.8)';
      c.lineWidth = Math.max(0.8, r * 0.055);
      c.stroke();
      c.beginPath();
      c.moveTo(-r * 0.34, r * 0.71);
      c.lineTo(r * 0.34, r * 0.71);
      c.stroke();
      for (let i = -1; i <= 1; i += 1) {
        c.beginPath();
        c.moveTo(r * i * 0.17, r * 0.58);
        c.lineTo(r * i * 0.17, r * 0.84);
        c.stroke();
      }
    }
  }

  function drawHead(c, j, s, expr = 'impact') {
    const r = BODY.headR * s;
    const brow = look.hairStyle === 'bald' ? '#3a2a1e' : HAIR;
    const ang = Math.atan2(j.head.y - j.neck.y, j.head.x - j.neck.x) + Math.PI / 2;
    c.save();
    c.translate(j.head.x, j.head.y);
    c.rotate(ang - Math.PI / 2);

    if (look.hat === 'helmet') { drawHelmetHead(c, r, expr); c.restore(); return; }
    if (look.outfit === 'robot') { drawRobotHead(c, r, expr); c.restore(); return; }
    if (look.outfit === 'skeleton') { drawSkullHead(c, r, expr); c.restore(); return; }
    drawBackHair(c, r);

    // neck, in shadow under the jaw
    c.beginPath();
    c.moveTo(-r * 0.36, r * 0.5);
    c.lineTo(r * 0.36, r * 0.5);
    c.lineTo(r * 0.32, r * 1.25);
    c.lineTo(-r * 0.34, r * 1.25);
    c.closePath();
    c.fillStyle = SKIN_DARK;
    c.fill();

    // skull, shaded from the light side
    const g = c.createRadialGradient(-r * 0.42, -r * 0.5, r * 0.12, 0, 0, r * 1.25);
    g.addColorStop(0, SKIN_HI);
    g.addColorStop(0.58, SKIN);
    g.addColorStop(1, SKIN_DARK);
    c.beginPath();
    c.ellipse(0, 0, r * 0.86, r, 0, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = Math.max(0.8, r * 0.085);
    c.strokeStyle = 'rgba(20,14,10,0.45)';
    c.stroke();

    // jaw and chin, so the head is a head and not a ball
    c.beginPath();
    c.ellipse(0, r * 0.5, r * 0.62, r * 0.5, 0, 0, Math.PI);
    c.fillStyle = SKIN;
    c.fill();

    // beard: full and sculpted, a rough stubble shadow, or clean-shaven
    if (look.beardStyle === 'full') {
      drawFullBeard(c, r);
    } else if (look.beardStyle !== 'none') {
      c.save();
      c.beginPath();
      c.ellipse(0, r * 0.46, r * 0.62, r * 0.52, 0, 0, Math.PI);
      c.clip();
      c.fillStyle = BEARD;
      c.globalAlpha = 0.3;
      c.fillRect(-r, 0, r * 2, r);
      c.restore();
    }

    // ear on the near side
    c.beginPath();
    c.ellipse(r * 0.8, r * 0.04, r * 0.16, r * 0.22, 0, 0, Math.PI * 2);
    c.fillStyle = SKIN_DARK;
    c.fill();

    drawFrontHair(c, r);

    // round glasses: two lenses, rims, bridge and temple arm
    if (look.glasses && !look.shades) {
    for (const sx of [-0.34, 0.34]) {
      c.beginPath();
      c.arc(r * sx, r * 0.08, r * 0.31, 0, Math.PI * 2);
      // rgba fill, not globalAlpha: the flight afterimages must stay faint
      c.fillStyle = expr === 'impact' ? 'rgba(188,214,232,0.26)' : 'rgba(188,214,232,0.42)';
      c.fill();
      c.strokeStyle = FRAME;
      c.lineWidth = Math.max(0.9, r * 0.08);
      c.stroke();
      // glint across the lens
      c.strokeStyle = 'rgba(255,255,255,0.6)';
      c.lineWidth = Math.max(0.6, r * 0.05);
      c.beginPath();
      c.arc(r * sx, r * 0.08, r * 0.22, -2.35, -1.55);
      c.stroke();
    }
    c.strokeStyle = FRAME;
    c.lineWidth = Math.max(0.7, r * 0.06);
    c.beginPath();
    c.moveTo(-r * 0.05, r * 0.08);
    c.lineTo(r * 0.05, r * 0.08);
    c.moveTo(r * 0.65, r * 0.06);
    c.lineTo(r * 0.84, r * 0.02);
    c.stroke();
    }

    // expression: wide-eyed in flight, clenched on impact, dazed in the rubble
    if (expr === 'flight') {
      for (const sx of [-0.31, 0.31]) {
        c.beginPath();
        c.ellipse(r * sx, r * 0.07, r * 0.16, r * 0.135, 0, 0, Math.PI * 2);
        c.fillStyle = '#fff8ee';
        c.fill();
        c.beginPath();
        c.arc(r * (sx + 0.035), r * 0.085, r * 0.075, 0, Math.PI * 2);
        c.fillStyle = irisColor;
        c.fill();
        c.beginPath();
        c.arc(r * (sx + 0.012), r * 0.055, r * 0.025, 0, Math.PI * 2);
        c.fillStyle = '#ffffff';
        c.fill();
      }
      // brows shot up
      c.strokeStyle = brow;
      c.lineWidth = Math.max(1, r * 0.12);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-r * 0.58, -r * 0.28);
      c.quadraticCurveTo(-r * 0.4, -r * 0.42, -r * 0.14, -r * 0.36);
      c.moveTo(r * 0.14, -r * 0.36);
      c.quadraticCurveTo(r * 0.4, -r * 0.42, r * 0.58, -r * 0.28);
      c.stroke();
      // open "whoa" mouth with a strip of teeth
      c.beginPath();
      c.ellipse(0, r * 0.63, r * 0.22, r * 0.25, 0, 0, Math.PI * 2);
      c.fillStyle = '#2a1512';
      c.fill();
      c.beginPath();
      c.ellipse(0, r * 0.5, r * 0.15, r * 0.06, 0, 0, Math.PI * 2);
      c.fillStyle = '#fff8ee';
      c.fill();
      c.beginPath();
      c.ellipse(0, r * 0.73, r * 0.1, r * 0.09, 0, 0, Math.PI * 2);
      c.fillStyle = '#b6544d';
      c.fill();
      // sweat beads flying off
      for (const [dx, dy, rr] of [[0.92, -0.68, 0.1], [1.12, -0.34, 0.075]]) {
        c.beginPath();
        c.moveTo(r * dx, r * (dy - rr * 1.5));
        c.quadraticCurveTo(r * (dx + rr), r * dy, r * dx, r * (dy + rr * 0.4));
        c.quadraticCurveTo(r * (dx - rr), r * dy, r * dx, r * (dy - rr * 1.5));
        c.fillStyle = 'rgba(196,232,255,0.9)';
        c.fill();
      }
    } else if (expr === 'dazed') {
      // normal wide eyes behind the glasses: the dazed joke comes from the
      // lopsided brows and tongue, not from X eyes
      for (const sx of [-0.31, 0.31]) {
        c.beginPath();
        c.ellipse(r * sx, r * 0.07, r * 0.16, r * 0.135, 0, 0, Math.PI * 2);
        c.fillStyle = '#fff8ee';
        c.fill();
        c.beginPath();
        c.arc(r * (sx + 0.035), r * 0.085, r * 0.075, 0, Math.PI * 2);
        c.fillStyle = irisColor;
        c.fill();
        c.beginPath();
        c.arc(r * (sx + 0.012), r * 0.055, r * 0.025, 0, Math.PI * 2);
        c.fillStyle = '#ffffff';
        c.fill();
      }
      // one brow up, one down
      c.strokeStyle = brow;
      c.lineWidth = Math.max(1, r * 0.11);
      c.beginPath();
      c.moveTo(-r * 0.56, -r * 0.22);
      c.lineTo(-r * 0.16, -r * 0.34);
      c.moveTo(r * 0.16, -r * 0.38);
      c.lineTo(r * 0.56, -r * 0.34);
      c.stroke();
      // lopsided open mouth and a tongue hanging out
      c.beginPath();
      c.ellipse(-r * 0.02, r * 0.62, r * 0.24, r * 0.19, 0.1, 0, Math.PI * 2);
      c.fillStyle = '#2a1512';
      c.fill();
      c.beginPath();
      c.ellipse(r * 0.1, r * 0.76, r * 0.12, r * 0.17, -0.3, 0, Math.PI * 2);
      c.fillStyle = '#e36f6f';
      c.fill();
      c.strokeStyle = '#a34141';
      c.lineWidth = Math.max(0.6, r * 0.04);
      c.stroke();
    } else {
      // impact: eyes screwed shut, brows down, teeth clenched
      c.strokeStyle = '#1b1410';
      c.lineWidth = Math.max(1.2, r * 0.115);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(-r * 0.44, r * 0.01);
      c.lineTo(-r * 0.22, r * 0.09);
      c.lineTo(-r * 0.44, r * 0.17);
      c.moveTo(r * 0.44, r * 0.01);
      c.lineTo(r * 0.22, r * 0.09);
      c.lineTo(r * 0.44, r * 0.17);
      c.stroke();
      // angry brows
      c.strokeStyle = brow;
      c.lineWidth = Math.max(1.2, r * 0.13);
      c.beginPath();
      c.moveTo(-r * 0.6, -r * 0.34);
      c.lineTo(-r * 0.12, -r * 0.18);
      c.moveTo(r * 0.6, -r * 0.34);
      c.lineTo(r * 0.12, -r * 0.18);
      c.stroke();
      // gritted teeth
      c.save();
      roundRect(c, -r * 0.36, r * 0.46, r * 0.72, r * 0.32, r * 0.09);
      c.fillStyle = '#2a1512';
      c.fill();
      c.clip();
      c.fillStyle = '#fff8ee';
      c.fillRect(-r * 0.36, r * 0.46, r * 0.72, r * 0.15);
      c.fillRect(-r * 0.36, r * 0.63, r * 0.72, r * 0.15);
      c.strokeStyle = 'rgba(42,21,18,0.75)';
      c.lineWidth = Math.max(0.7, r * 0.045);
      for (let i = -1; i <= 1; i += 1) {
        c.beginPath();
        c.moveTo((i * r * 0.2), r * 0.46);
        c.lineTo((i * r * 0.2), r * 0.78);
        c.stroke();
      }
      c.restore();
      roundRect(c, -r * 0.36, r * 0.46, r * 0.72, r * 0.32, r * 0.09);
      c.strokeStyle = 'rgba(30,16,13,0.8)';
      c.lineWidth = Math.max(0.9, r * 0.06);
      c.stroke();
    }

    // nose
    c.beginPath();
    c.moveTo(-r * 0.04, r * 0.18);
    c.lineTo(r * 0.1, r * 0.42);
    c.lineTo(-r * 0.06, r * 0.4);
    c.closePath();
    c.fillStyle = SKIN_DARK;
    c.fill();
    if (look.shades) drawShades(c, r);
    drawHeadgear(c, r);
    c.restore();
  }

  function drawHand(c, elbow, hand, s, glove = null) {
    const ang = Math.atan2(hand.y - elbow.y, hand.x - elbow.x);
    c.save();
    c.translate(hand.x, hand.y);
    c.rotate(ang);
    c.beginPath();
    c.ellipse(0.016 * s, 0, 0.056 * s, 0.046 * s, 0, 0, Math.PI * 2);
    const g = c.createLinearGradient(-0.03 * s, -0.04 * s, 0.05 * s, 0.04 * s);
    if (glove) {
      g.addColorStop(0, mixHex(glove, '#ffffff', 0.28));
      g.addColorStop(0.6, glove);
      g.addColorStop(1, mixHex(glove, '#000000', 0.35));
    } else {
      g.addColorStop(0, SKIN_HI);
      g.addColorStop(0.6, SKIN);
      g.addColorStop(1, SKIN_DARK);
    }
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = 'rgba(8,12,18,0.45)';
    c.lineWidth = Math.max(0.7, 0.007 * s);
    c.stroke();
    // thumb
    c.beginPath();
    c.ellipse(-0.004 * s, -0.036 * s, 0.024 * s, 0.015 * s, -0.5, 0, Math.PI * 2);
    c.fillStyle = glove ? mixHex(glove, '#000000', 0.25) : SKIN_DARK;
    c.fill();
    // finger divisions, so a hand reads as a hand
    c.strokeStyle = glove ? 'rgba(15,20,26,0.5)' : 'rgba(110,62,38,0.65)';
    c.lineWidth = Math.max(0.7, 0.006 * s);
    for (const oy of [-0.018, 0.004, 0.024]) {
      c.beginPath();
      c.moveTo(0.03 * s, oy * s);
      c.lineTo(0.062 * s, oy * 1.15 * s);
      c.stroke();
    }
    c.restore();
  }

  /** A trainer, built along the line of the shin and finished with a sole. */
  function drawShoe(c, knee, foot, s) {
    const dx = foot.x - knee.x;
    const dy = foot.y - knee.y;
    const ang = Math.atan2(dy, dx);
    c.save();
    c.translate(foot.x, foot.y);
    c.rotate(ang);

    const heel = -0.05 * s;
    const toe = 0.16 * s;
    const half = 0.058 * s;

    c.beginPath();
    c.moveTo(heel, -half * 0.72);
    c.quadraticCurveTo(heel - 0.01 * s, 0, heel, half * 0.8);
    c.quadraticCurveTo(heel + 0.045 * s, half, heel + 0.09 * s, half);
    c.lineTo(toe - 0.02 * s, half * 0.92);
    c.quadraticCurveTo(toe, half * 0.7, toe, 0);
    c.quadraticCurveTo(toe, -half * 0.75, toe - 0.03 * s, -half * 0.82);
    c.quadraticCurveTo(heel + 0.04 * s, -half, heel, -half * 0.72);
    c.closePath();
    const g = c.createLinearGradient(heel, -half, toe, half);
    g.addColorStop(0, SHOE[2]);
    g.addColorStop(0.55, SHOE[1]);
    g.addColorStop(1, SHOE[0]);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = Math.max(0.8, 0.008 * s);
    c.strokeStyle = 'rgba(8,12,18,0.45)';
    c.stroke();

    // sole and toe cap
    c.beginPath();
    c.moveTo(heel + 0.004 * s, half * 0.35);
    c.lineTo(toe - 0.012 * s, half * 0.36);
    c.quadraticCurveTo(toe + 0.004 * s, half * 0.68, toe - 0.02 * s, half * 0.74);
    c.lineTo(heel + 0.01 * s, half * 0.78);
    c.closePath();
    c.fillStyle = SOLE;
    c.fill();
    c.strokeStyle = 'rgba(240,244,248,0.5)';
    c.lineWidth = Math.max(0.6, 0.005 * s);
    c.beginPath();
    c.moveTo(heel + 0.02 * s, -half * 0.34);
    c.lineTo(toe - 0.05 * s, -half * 0.4);
    c.stroke();

    // warm side stripe and three laces
    c.strokeStyle = '#e78a35';
    c.lineWidth = Math.max(1, 0.012 * s);
    c.beginPath();
    c.moveTo(heel + 0.035 * s, half * 0.08);
    c.quadraticCurveTo(heel + 0.075 * s, half * 0.02, heel + 0.09 * s, -half * 0.3);
    c.stroke();
    c.strokeStyle = 'rgba(24,30,38,0.7)';
    c.lineWidth = Math.max(0.8, 0.007 * s);
    for (let i = 0; i < 3; i += 1) {
      const lx = heel + (0.055 + i * 0.026) * s;
      c.beginPath();
      c.moveTo(lx, -half * 0.82);
      c.lineTo(lx + 0.02 * s, -half * 0.36);
      c.stroke();
    }
    c.restore();
  }

  /** A ribbed band across a limb: sleeve cuffs, ankle cuffs and the hoodie hem. */
  function drawCuff(c, a, b, tPos, r, thick, colors, across = false) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const cx = lerp(a.x, b.x, tPos);
    const cy = lerp(a.y, b.y, tPos);
    c.save();
    c.translate(cx, cy);
    c.rotate(across ? ang : ang);
    roundRect(c, -thick / 2, -r, thick, r * 2, thick * 0.42);
    const g = c.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, colors[2]);
    g.addColorStop(0.5, colors[1]);
    g.addColorStop(1, colors[0]);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = Math.max(0.8, thick * 0.16);
    c.strokeStyle = 'rgba(6,9,13,0.72)';
    c.stroke();
    c.strokeStyle = 'rgba(255,248,232,0.16)';
    c.lineWidth = Math.max(0.7, thick * 0.1);
    for (let i = -2; i <= 2; i += 1) {
      c.beginPath();
      c.moveTo(-thick * 0.26, (i / 3) * r * 0.9);
      c.lineTo(thick * 0.26, (i / 3) * r * 0.9);
      c.stroke();
    }
    c.restore();
  }

  /** A worn crease across the knee of the jeans. */
  function drawKnee(c, knee, foot, s) {
    const ang = Math.atan2(foot.y - knee.y, foot.x - knee.x);
    c.save();
    c.translate(knee.x, knee.y);
    c.rotate(ang - Math.PI / 2);
    c.strokeStyle = 'rgba(154,178,212,0.42)';
    c.lineWidth = Math.max(0.9, 0.01 * s);
    c.beginPath();
    c.arc(-0.008 * s, 0.01 * s, 0.054 * s, 0.12 * Math.PI, 0.88 * Math.PI);
    c.stroke();
    c.strokeStyle = 'rgba(8,11,17,0.5)';
    c.lineWidth = Math.max(0.9, 0.011 * s);
    c.beginPath();
    c.arc(0.012 * s, 0.022 * s, 0.05 * s, 0.2 * Math.PI, 0.8 * Math.PI);
    c.stroke();
    c.restore();
  }

  /** A tan sticking plaster with a padded middle and a few tiny dots. */
  function drawPlaster(c, x, y, w, h, angle) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    roundRect(c, -w / 2, -h / 2, w, h, h * 0.32);
    c.fillStyle = '#f0c796';
    c.fill();
    c.strokeStyle = 'rgba(70,40,22,0.85)';
    c.lineWidth = Math.max(1.4, h * 0.1);
    c.stroke();
    roundRect(c, -w * 0.16, -h * 0.32, w * 0.32, h * 0.64, h * 0.18);
    c.fillStyle = '#fff0dd';
    c.fill();
    c.fillStyle = '#d8a06d';
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        c.beginPath();
        c.arc(i * w * 0.075, j * h * 0.17, Math.max(0.8, h * 0.045), 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }

  /** White gauze wrapped round a limb, with ribbed seams like the hoodie cuffs. */
  function drawBandageWrap(c, a, b, t, radius, thick) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const x = lerp(a.x, b.x, t);
    const y = lerp(a.y, b.y, t);
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    roundRect(c, -thick / 2, -radius, thick, radius * 2, thick * 0.36);
    c.fillStyle = '#f8f1e3';
    c.fill();
    c.strokeStyle = 'rgba(28,22,18,0.8)';
    c.lineWidth = Math.max(1.4, radius * 0.14);
    c.stroke();
    c.strokeStyle = 'rgba(170,155,132,0.65)';
    c.lineWidth = Math.max(0.8, radius * 0.07);
    for (let i = -1; i <= 1; i += 1) {
      c.beginPath();
      c.moveTo(i * thick * 0.22, -radius * 0.78);
      c.lineTo(i * thick * 0.22, radius * 0.78);
      c.stroke();
    }
    c.restore();
  }

  function plasterOnLimb(c, a, b, t, w, h, angleAdd = 0) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    drawPlaster(c, lerp(a.x, b.x, t), lerp(a.y, b.y, t), w, h, ang + angleAdd);
  }

  /** Cartoon first aid: head wrap, crossed plasters, a lump and wrapped limbs. */
  function drawInjuries(c, j, s, k) {
    if (k <= 0) return;
    const r = BODY.headR * s;
    const ang = Math.atan2(j.head.y - j.neck.y, j.head.x - j.neck.x) + Math.PI / 2;
    c.save();
    c.globalAlpha *= k;

    c.save();
    c.translate(j.head.x, j.head.y);
    c.rotate(ang - Math.PI / 2);

    // gauze bandage round the crown, clipped to the skull
    c.save();
    c.beginPath();
    c.ellipse(0, 0, r * 0.95, r * 1.06, 0, 0, Math.PI * 2);
    c.clip();
    c.rotate(-0.25);
    roundRect(c, -r * 1.25, -r * 1.02, r * 2.5, r * 0.5, r * 0.2);
    c.fillStyle = '#f8f1e3';
    c.fill();
    c.strokeStyle = 'rgba(28,20,16,0.8)';
    c.lineWidth = Math.max(1.2, r * 0.075);
    c.stroke();
    c.strokeStyle = 'rgba(170,155,132,0.7)';
    c.lineWidth = Math.max(0.8, r * 0.035);
    for (let i = -2; i <= 2; i += 1) {
      c.beginPath();
      c.moveTo(i * r * 0.42, -r * 0.98);
      c.lineTo(i * r * 0.42, -r * 0.56);
      c.stroke();
    }
    // absorbent pad on the side of the bandage
    roundRect(c, -r * 0.24, -r * 1.0, r * 0.48, r * 0.44, r * 0.12);
    c.fillStyle = '#fff0dd';
    c.fill();
    c.strokeStyle = 'rgba(70,40,22,0.6)';
    c.lineWidth = Math.max(1, r * 0.045);
    c.stroke();
    c.restore();

    // two plasters crossed on the cheek
    drawPlaster(c, r * 0.36, r * 0.34, r * 0.62, r * 0.22, 0.55);
    drawPlaster(c, r * 0.36, r * 0.34, r * 0.62, r * 0.22, -0.55);

    // egg-sized lump with a tiny plaster on top
    c.beginPath();
    c.arc(-r * 0.5, -r * 1.12, r * 0.26, 0, Math.PI * 2);
    c.fillStyle = '#e86c6c';
    c.fill();
    c.strokeStyle = 'rgba(60,20,16,0.85)';
    c.lineWidth = Math.max(1.4, r * 0.07);
    c.stroke();
    c.beginPath();
    c.arc(-r * 0.57, -r * 1.2, r * 0.08, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,226,210,0.8)';
    c.fill();
    drawPlaster(c, -r * 0.5, -r * 1.12, r * 0.34, r * 0.13, 0.5);
    c.restore();

    // wrapped forearm and shin, plus plasters on a thigh and the hand side
    drawBandageWrap(c, j.elbowR, j.handR, 0.46, 0.058 * s, 0.055 * s);
    plasterOnLimb(c, j.elbowR, j.handR, 0.76, 0.13 * s, 0.05 * s, -0.25);
    drawBandageWrap(c, j.kneeR, j.footR, 0.32, 0.068 * s, 0.068 * s);
    drawBandageWrap(c, j.kneeR, j.footR, 0.47, 0.068 * s, 0.068 * s);
    plasterOnLimb(c, j.hipL, j.kneeL, 0.55, 0.15 * s, 0.058 * s, 0.35);
    c.restore();
  }

  /** Dizzy stars circling the head while the ragdoll sees little birds. */
  function drawDizzyStars(head, r, age, k) {
    if (k <= 0) return;
    const cx = head.x;
    const cy = head.y - r * 1.45;
    const rx = r * 1.95;
    const ry = r * 0.58;
    ctx.save();
    ctx.globalAlpha = k * 0.95;
    ctx.lineJoin = 'round';
    for (let i = 0; i < 4; i += 1) {
      const a = age * 3.4 + i * (Math.PI / 2);
      const depth = 0.72 + 0.28 * Math.sin(a);
      const x = cx + Math.cos(a) * rx;
      const y = cy + Math.sin(a) * ry;
      const sr = Math.max(4, r * 0.48 * depth);
      starPath(ctx, x, y, 5, sr, sr * 0.48, a * 0.7 + i);
      ctx.fillStyle = i % 2 ? '#ffe14a' : '#ffd23e';
      ctx.fill();
      ctx.strokeStyle = '#1a1110';
      ctx.lineWidth = Math.max(1.2, Math.min(W, H) * 0.0026);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x - sr * 0.25, y - sr * 0.28, sr * 0.13, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
    }
    ctx.restore();
  }

  /** A warm rim of light behind the whole figure, so it pops off brick and debris. */
  function drawRim(j, s, alpha) {
    const c = ctx;
    const lr = (m) => m * s;
    const pad = lr(0.014);
    const off = lr(0.012);
    c.save();
    c.globalAlpha = alpha * 0.38;
    c.fillStyle = '#ffe8c6';
    c.translate(-off, -off);
    const cap = (a, b, ra, rb) => { capsule(c, a, b, ra + pad, rb + pad); c.fill(); };
    cap(j.shoulderL, j.elbowL, lr(0.062), lr(0.05));
    cap(j.elbowL, j.handL, lr(0.04), lr(0.033));
    cap(j.hipL, j.kneeL, lr(0.086), lr(0.064));
    cap(j.kneeL, j.footL, lr(0.06), lr(0.044));
    cap(j.hipR, j.kneeR, lr(0.094), lr(0.07));
    cap(j.kneeR, j.footR, lr(0.066), lr(0.048));
    cap(j.shoulderR, j.elbowR, lr(0.064), lr(0.052));
    cap(j.elbowR, j.handR, lr(0.042), lr(0.034));
    const tx = (j.shoulderL.x + j.shoulderR.x + j.hipL.x + j.hipR.x) / 4;
    const ty = (j.chest.y + j.pelvis.y) / 2;
    const ta = Math.atan2(j.neck.y - j.pelvis.y, j.neck.x - j.pelvis.x) - Math.PI / 2;
    c.beginPath();
    c.ellipse(tx, ty, lr(0.158) + pad, lr(0.27) + pad, ta, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(j.head.x, j.head.y, lr(BODY.headR) + pad, lr(BODY.headR) + pad, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  /** Draw only a section of a bone, e.g. shorts or a rolled bandage. */
  function limbPart(c, a, b, t0, t1, r0, r1, colors) {
    const p0 = { x: lerp(a.x, b.x, t0), y: lerp(a.y, b.y, t0) };
    const p1 = { x: lerp(a.x, b.x, t1), y: lerp(a.y, b.y, t1) };
    limb(c, p0, p1, lerp(r0, r1, t0), lerp(r0, r1, t1), colors);
  }

  function drawFigure(j, s, opts = {}) {
    const c = ctx;
    const a = opts.alpha === undefined ? 1 : opts.alpha;
    const lr = (m) => m * s;
    const expr = opts.expr || 'impact';
    const upperArm = look.sleeves === 'none' ? skinRamp() : HOODIE;
    const lowerArm = look.sleeves === 'long' ? HOODIE : skinRamp();
    const hasSleeve = look.sleeves !== 'none';
    const legColors = look.bareLegs ? skinRamp() : JEANS;
    const glove = look.gloves ? look.gloveColor : null;
    const shortsColors = look.shorts ? rampOf(look.shortsColor) : null;

    if (opts.shadow) {
      const floor = H * GROUND;
      const gap = clamp01((floor - j.pelvis.y) / (H * 0.55));
      c.save();
      c.globalAlpha = a * (0.34 - gap * 0.16);
      const sg = c.createRadialGradient(j.pelvis.x, floor, 0, j.pelvis.x, floor, lr(0.62));
      sg.addColorStop(0, 'rgba(4,6,9,0.9)');
      sg.addColorStop(0.55, 'rgba(4,6,9,0.45)');
      sg.addColorStop(1, 'rgba(4,6,9,0)');
      c.fillStyle = sg;
      c.beginPath();
      c.ellipse(j.pelvis.x, floor, lr(0.62) * (1 - gap * 0.35), lr(0.15) * (1 - gap * 0.3), 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    c.save();
    c.globalAlpha = a;
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // a big rubbery squash on the frame of contact, so the hit has weight
    if (opts.squash) {
      const q = opts.squash;
      c.translate(j.pelvis.x, j.pelvis.y);
      c.scale(1 + q * 0.26, 1 - q * 0.24);
      c.translate(-j.pelvis.x, -j.pelvis.y);
    }

    if (a > 0.5) drawRim(j, s, a);
    drawBackItems(c, j, s);

    // far side first, both bones of it, so the near side reads in front
    limb(c, j.shoulderL, j.elbowL, lr(0.062), lr(0.05), upperArm);
    if (hasSleeve) drawCuff(c, j.shoulderL, j.elbowL, 0.87, lr(0.056), lr(0.026), upperArm);
    limb(c, j.elbowL, j.handL, lr(0.04), lr(0.033), lowerArm);
    drawHand(c, j.elbowL, j.handL, s, glove);

    // legs, the far one a little slimmer than the near one
    limb(c, j.hipL, j.kneeL, lr(0.086), lr(0.064), legColors);
    if (shortsColors) limbPart(c, j.hipL, j.kneeL, 0, 0.58, lr(0.09), lr(0.066), shortsColors);
    limb(c, j.kneeL, j.footL, lr(0.06), lr(0.044), legColors);
    drawKnee(c, j.kneeL, j.footL, s);
    drawCuff(c, j.kneeL, j.footL, 0.84, lr(0.05), lr(0.022), legColors);
    drawShoe(c, j.kneeL, j.footL, s);

    limb(c, j.hipR, j.kneeR, lr(0.094), lr(0.07), legColors);
    if (shortsColors) limbPart(c, j.hipR, j.kneeR, 0, 0.6, lr(0.098), lr(0.072), shortsColors);
    limb(c, j.kneeR, j.footR, lr(0.066), lr(0.048), legColors);
    drawKnee(c, j.kneeR, j.footR, s);
    drawCuff(c, j.kneeR, j.footR, 0.84, lr(0.054), lr(0.024), legColors);
    drawShoe(c, j.kneeR, j.footR, s);

    // side seam down the near thigh, on full-length trousers only
    if (!look.bareLegs && !look.shorts && look.outfit !== 'robot' && look.outfit !== 'skeleton') {
      c.strokeStyle = 'rgba(170,192,224,0.32)';
      c.lineWidth = Math.max(0.8, lr(0.007));
      c.beginPath();
      c.moveTo(lerp(j.hipR.x, j.kneeR.x, 0.18) + lr(0.07), lerp(j.hipR.y, j.kneeR.y, 0.18));
      c.quadraticCurveTo(lerp(j.hipR.x, j.kneeR.x, 0.54) + lr(0.075), lerp(j.hipR.y, j.kneeR.y, 0.54),
        lerp(j.hipR.x, j.kneeR.x, 0.9) + lr(0.055), lerp(j.hipR.y, j.kneeR.y, 0.9));
      c.stroke();
    }

    if (look.outfit === 'hoodie') drawHood(c, j, s);
    drawTorso(c, j, s);
    drawHead(c, j, s, expr);

    // the near arm last, over the chest
    limb(c, j.shoulderR, j.elbowR, lr(0.064), lr(0.052), upperArm);
    if (hasSleeve) drawCuff(c, j.shoulderR, j.elbowR, 0.87, lr(0.058), lr(0.027), upperArm);
    limb(c, j.elbowR, j.handR, lr(0.042), lr(0.034), lowerArm);
    drawHand(c, j.elbowR, j.handR, s, glove);

    if (look.outfit === 'jungle') {
      for (const [pa, pb] of [[j.shoulderL, j.elbowL], [j.shoulderR, j.elbowR]]) {
        limbPart(c, pa, pb, 0.58, 0.68, lr(0.072), lr(0.062), rampOf('#d6a13a'));
      }
    } else if (look.outfit === 'courier') {
      limbPart(c, j.hipR, j.kneeR, 0.42, 0.5, lr(0.102), lr(0.084), rampOf('#182428'));
    } else if (look.outfit === 'castaway') {
      limbPart(c, j.elbowL, j.handL, 0.06, 0.56, lr(0.048), lr(0.044), rampOf('#f1ede2'));
    }

    // a darker crease at every joint, so the limbs read as jointed
    c.fillStyle = 'rgba(10,14,20,0.22)';
    for (const k of ['elbowL', 'elbowR', 'kneeL', 'kneeR']) {
      c.beginPath();
      c.arc(j[k].x, j[k].y, lr(0.03), 0, Math.PI * 2);
      c.fill();
    }
    drawInjuries(c, j, s, opts.injury || 0);
    c.restore();
  }

  /* ------------------------------------------------------- the flying path */

  /** Hairline fractures that spread over the wall just before it lets go,
   *  then flash as bright impact cracks while the bricks fly. */
  function buildCracks() {
    cracks = [];
    const cx = 0.5 * W;
    const cy = 0.45 * H;
    const R = Math.min(W, H);
    for (let i = 0; i < 16; i += 1) {
      const ang = (i / 16) * Math.PI * 2 + (hash(i, 3) - 0.5) * 0.4;
      const len = R * (0.15 + hash(i, 7) * 0.34);
      const pts = [[cx, cy]];
      let x = cx;
      let y = cy;
      const seg = 5;
      for (let k = 1; k <= seg; k += 1) {
        const a2 = ang + (hash(i * 9 + k, 5) - 0.5) * 0.6;
        const step = len / seg;
        x += Math.cos(a2) * step;
        y += Math.sin(a2) * step;
        pts.push([x, y]);
        if (k === 2 || k === 3) {
          const side = hash(i, k + 30) > 0.5 ? 1 : -1;
          const ba = a2 + side * (0.45 + hash(i, k) * 0.5);
          const bl = len * (0.22 + hash(k, i) * 0.2);
          cracks.push({
            pts: [[x, y], [x + Math.cos(ba) * bl, y + Math.sin(ba) * bl]],
            main: false,
            order: i,
          });
        }
      }
      cracks.push({ pts, main: true, order: i });
    }
  }

  function crackPath(b, prog) {
    const pts = b.pts;
    let total = 0;
    for (let i = 1; i < pts.length; i += 1) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    }
    let left = total * prog;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length && left > 0; i += 1) {
      const dx = pts[i][0] - pts[i - 1][0];
      const dy = pts[i][1] - pts[i - 1][1];
      const d = Math.hypot(dx, dy) || 1;
      if (d <= left) {
        ctx.lineTo(pts[i][0], pts[i][1]);
        left -= d;
      } else {
        ctx.lineTo(pts[i - 1][0] + (dx * left) / d, pts[i - 1][1] + (dy * left) / d);
        left = 0;
      }
    }
  }

  function drawCracks(prog, alpha, glow) {
    if (alpha <= 0) return;
    const R = Math.min(W, H);
    const lw = Math.max(0.8, R * 0.006);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pas of [0, 1]) {
      ctx.globalAlpha = alpha;
      for (const b of cracks) {
        const p = b.main ? prog : clamp01((prog - 0.4) / 0.6);
        if (p <= 0) continue;
        crackPath(b, p);
        if (pas === 0) {
          ctx.strokeStyle = glow ? 'rgba(255,228,186,0.8)' : 'rgba(22,14,10,0.92)';
          ctx.lineWidth = (b.main ? lw * 2.1 : lw * 1.2) * (glow ? 1.05 : 1);
        } else {
          ctx.strokeStyle = glow ? 'rgba(255,255,244,0.85)' : 'rgba(255,236,205,0.62)';
          ctx.lineWidth = b.main ? lw * (glow ? 0.65 : 0.85) : lw * (glow ? 0.4 : 0.5);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function layout() {
    body = {
      x: -0.2 * W,
      y: 0.9 * H,
      s: 0.7,
      rot: 0,
      phase: rand(0, 6),
    };
    zoom = 1;
    shake = 0;
    flash = 0;
    dust = [];
    grit = [];
    crumbs = [];
    shards = [];
    motes = [];
    comic = [];
    buildCracks();
    for (let i = 0; i < 26; i += 1) {
      motes.push({ x: rand(0, W), y: rand(0, H), r: rand(0.6, 2.4), a: rand(0.05, 0.22), vy: rand(-6, -1.6), ph: rand(0, 6.28) });
    }
    pieces = [];
    burst = false;
    rag = null;
  }

  function pathAt(t) {
    const u = clamp01((t - TIMES.launch) / (TIMES.impact - TIMES.launch));
    const e = u * u * (3 - 2 * u);
    const startX = -0.2 * W;
    const startY = 0.9 * H;
    const hitX = 0.5 * W;
    const hitY = 0.45 * H;
    const cx = 0.16 * W;
    const cy = -0.1 * H;
    const x = (1 - e) ** 2 * startX + 2 * (1 - e) * e * cx + e * e * hitX;
    const y = (1 - e) ** 2 * startY + 2 * (1 - e) * e * cy + e * e * hitY;
    return { x, y, u, e };
  }

  function shatter() {
    burst = true;
    cue('impact');
    if (canvas.parentElement) canvas.parentElement.classList.add('revealed');
    const hitX = 0.5 * W;
    const hitY = 0.45 * H;
    pieces = bricks.map((b) => {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const dx = cx - hitX;
      const dy = cy - hitY;
      const d = Math.hypot(dx, dy) + 1;
      const power = 980 / (d + W * 0.2);
      const ang = Math.atan2(dy, dx);
      return {
        ...b,
        x: cx,
        y: cy,
        vx: Math.cos(ang) * power * rand(0.5, 1.1) + rand(-50, 50),
        vy: Math.sin(ang) * power * rand(0.45, 1) - rand(90, 360),
        rot: rand(0, 6.28),
        vr: rand(-11, 11) * (1 + 200 / d),
        sc: rand(0.86, 1.12),
      };
    });
    // brick dust, thrown from the middle outwards
    for (let i = 0; i < 92; i += 1) {
      const a = rand(0, 6.28);
      const sp = rand(40, 620);
      dust.push({
        x: hitX + Math.cos(a) * rand(0, W * 0.12),
        y: hitY + Math.sin(a) * rand(0, H * 0.1),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.8 - rand(20, 170),
        r: rand(0.1, 0.42) * Math.min(W, H),
        grow: rand(0.6, 2.4),
        life: rand(0.9, 2.4),
        age: 0,
        a: rand(0.14, 0.34),
      });
    }
    // mortar crumbs that skitter and fall
    for (let i = 0; i < 74; i += 1) {
      const a = rand(-Math.PI, Math.PI);
      const sp = rand(90, 780);
      crumbs.push({
        x: hitX + rand(-W * 0.1, W * 0.1),
        y: hitY + rand(-H * 0.08, H * 0.08),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rand(80, 340),
        r: rand(1.2, 3.6),
        rot: rand(0, 6.28),
        vr: rand(-9, 9),
        life: rand(1.2, 2.8),
        age: 0,
        col: Math.random() < 0.4 ? '#b3a692' : '#6d5a4c',
      });
    }
    // heavy grit that stains the framing
    for (let i = 0; i < 46; i += 1) {
      const a = rand(-Math.PI, Math.PI);
      const sp = rand(240, 1300);
      grit.push({
        x: hitX, y: hitY,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rand(60, 420),
        len: rand(6, 22),
        life: rand(0.3, 0.75),
        age: 0,
      });
    }
    // jagged brick shards, chunkier than the grit and catching the light
    const R = Math.min(W, H);
    for (let i = 0; i < 38; i += 1) {
      const a = rand(-Math.PI, Math.PI);
      const sp = rand(220, 1150);
      const size = rand(0.016, 0.04) * R;
      const base = BRICKS[Math.floor(rand(0, BRICKS.length))];
      const verts = [];
      const nv = 5;
      for (let k = 0; k < nv; k += 1) {
        const va = (k / nv) * Math.PI * 2 + rand(-0.24, 0.24);
        const vr = size * rand(0.55, 1.1);
        verts.push([Math.cos(va) * vr, Math.sin(va) * vr]);
      }
      shards.push({
        x: hitX + rand(-W * 0.12, W * 0.12),
        y: hitY + rand(-H * 0.08, H * 0.08),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rand(120, 420),
        rot: rand(0, 6.28),
        vr: rand(-12, 12),
        verts,
        col: `rgb(${base[0]},${base[1]},${base[2]})`,
        life: rand(1.5, 2.9),
        age: 0,
      });
    }
    comicBurst('BONK!', 0.63 * W, 0.28 * H, {
      size: 0.105,
      rot: 0.14,
      fill: '#ffe14a',
      accent: '#ff7a2f',
      life: 1.05,
    });
    shake = 22 * Math.min(1, W / 420);
    flash = 1;
    spawnRagdoll();
  }

  function drawWall(t) {
    const fadeIn = clamp01(t / 0.32);
    ctx.globalAlpha = fadeIn;
    ctx.drawImage(wall, 0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  /* ------------------------------------------------------------ the physics */

  let rag = null;
  let drag = null;

  const RIG = [
    ['pelvis', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['chest', 'head'],
    ['chest', 'shoulderL'], ['chest', 'shoulderR'], ['shoulderL', 'shoulderR'],
    ['pelvis', 'hipL'], ['pelvis', 'hipR'], ['hipL', 'hipR'],
    ['chest', 'hipL'], ['chest', 'hipR'],
    ['pelvis', 'shoulderL'], ['pelvis', 'shoulderR'],
    ['shoulderL', 'elbowL'], ['elbowL', 'handL'],
    ['shoulderR', 'elbowR'], ['elbowR', 'handR'],
    ['hipL', 'kneeL'], ['kneeL', 'footL'],
    ['hipR', 'kneeR'], ['kneeR', 'footR'],
  ];

  // a knee folds one way only, and an arm cannot reach through the chest or
  // through the head, so the body never folds into a shape a body cannot make
  const LIMITS = [
    ['shoulderL', 'handL'], ['shoulderR', 'handR'],
    ['hipL', 'footL'], ['hipR', 'footR'],
    ['head', 'shoulderL'], ['head', 'shoulderR'], ['head', 'pelvis'],
    ['head', 'handL'], ['head', 'handR'],
    ['chest', 'footL'], ['chest', 'footR'],
    ['pelvis', 'kneeL'], ['pelvis', 'kneeR'],
  ];

  const RADIUS = {
    pelvis: 0.1, chest: 0.12, neck: 0.05, head: BODY.headR * 0.9,
    shoulderL: 0.06, shoulderR: 0.06, hipL: 0.07, hipR: 0.07,
    elbowL: 0.05, elbowR: 0.05, handL: 0.05, handR: 0.05,
    kneeL: 0.06, kneeR: 0.06, footL: 0.07, footR: 0.07,
  };

  function spawnRagdoll() {
    const scale = metre() * 1.22;
    const j = jointsFor(impactPose(), { x: 0.5 * W, y: 0.44 * H }, 0.16, scale);
    const pts = {};
    for (const k of Object.keys(j)) {
      pts[k] = {
        x: j[k].x, y: j[k].y, px: j[k].x, py: j[k].y,
        r: (RADIUS[k] || 0.05) * scale,
      };
    }
    // the wall throws the body back and starts it turning: the chest takes the
    // push, the head and feet lag behind it, so the body whips rather than slides
    const spin = rand(-2.9, 2.9);
    const cx = 0.5 * W;
    const cy = 0.38 * H;
    for (const k of Object.keys(pts)) {
      const p = pts[k];
      const dx = p.x - cx;
      const dy = p.y - cy;
      const lag = k === 'chest' || k === 'pelvis' ? 1 : k === 'head' ? 0.72 : 0.88;
      p.px = p.x - (rand(190, 330) + dy * spin) * lag / 120;
      p.py = p.y - (rand(-560, -360) - dx * spin * 0.8) * lag / 120;
    }
    const cons = [];
    for (const pair of RIG) {
      const a = pts[pair[0]];
      const b = pts[pair[1]];
      cons.push({ a: pair[0], b: pair[1], len: Math.hypot(b.x - a.x, b.y - a.y) });
    }
    for (const pair of LIMITS) {
      const a = pts[pair[0]];
      const b = pts[pair[1]];
      cons.push({ a: pair[0], b: pair[1], len: Math.hypot(b.x - a.x, b.y - a.y) * 1.04, max: true });
    }
    rag = { pts, cons, scale, still: 0, asleep: false, dusted: 0, sounded: 0, boings: 0, boingCool: 0, ouched: false };
  }

  function ragJoints() {
    const j = {};
    for (const k of Object.keys(rag.pts)) {
      const p = rag.pts[k];
      j[k] = { x: p.x, y: p.y };
    }
    return j;
  }

  function puffAt(x, y, n, force = 1) {
    for (let i = 0; i < n; i += 1) {
      const a = rand(-Math.PI, 0);
      const sp = rand(30, 220) * force;
      dust.push({
        x: x + rand(-10, 10),
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rand(10, 90),
        r: rand(0.02, 0.09) * Math.min(W, H),
        grow: rand(0.8, 2),
        life: rand(0.6, 1.4),
        age: 0,
        a: rand(0.08, 0.2),
      });
    }
  }

  /* ---------------------------------------------------------- grabbing it */

  /** Where a pointer is on the card, in the same space the ragdoll lives in. */
  function cardPoint(e) {
    const rect = canvas.getBoundingClientRect();
    const rw = rect.width || W;
    const rh = rect.height || H;
    let x = (e.clientX - rect.left) * (W / rw);
    let y = (e.clientY - rect.top) * (H / rh);
    // the whole card is drawn through a small zoom around the middle
    const z = zoom || 1;
    x = W / 2 + (x - W / 2) / z;
    y = H / 2 + (y - H / 2) / z;
    return { x, y };
  }

  /** The nearest joint under the finger, or null when the press missed it. */
  function jointUnder(x, y) {
    if (!rag) return null;
    const reach = Math.max(48, Math.min(W, H) * 0.12);
    let best = null;
    let bestD = reach;
    for (const k of Object.keys(rag.pts)) {
      const p = rag.pts[k];
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    return best;
  }

  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    if (e) e.preventDefault();
    const held = drag;
    drag = null;
    if (canvas.parentElement) canvas.parentElement.classList.remove('dragging');
    try {
      if (canvas.hasPointerCapture && canvas.hasPointerCapture(held.id)) canvas.releasePointerCapture(held.id);
    } catch (err) { /* capture is optional */ }
    if (!rag) return;
    const p = rag.pts[held.key];
    if (!p) return;
    // a quick flick carries on after the finger lifts, so the body can be
    // thrown across the card instead of only dropped where it was left
    const now = performance.now();
    const last = held.hist[held.hist.length - 1];
    let vx = 0;
    let vy = 0;
    if (last && now - last.t < 130) {
      let first = last;
      for (let i = held.hist.length - 1; i >= 0; i -= 1) {
        if (last.t - held.hist[i].t > 90) break;
        first = held.hist[i];
      }
      const span = (last.t - first.t) / 1000;
      if (span > 0.008) {
        vx = (last.x - first.x) / span;
        vy = (last.y - first.y) / span;
      }
    }
    const speed = Math.hypot(vx, vy);
    const cap = 2400;
    if (speed > cap) {
      vx = (vx / speed) * cap;
      vy = (vy / speed) * cap;
    }
    const h = 1 / 120;
    p.px = p.x - vx * h;
    p.py = p.y - vy * h;
    rag.asleep = false;
    rag.still = 0;
  }

  function onPointerDown(e) {
    if (!playing || !burst || !rag || drag) return;
    if (clock < TIMES.impact + 0.05) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const at = cardPoint(e);
    const key = jointUnder(at.x, at.y);
    if (!key) return;
    e.preventDefault();
    drag = {
      id: e.pointerId,
      key,
      x: at.x,
      y: at.y,
      hist: [{ x: at.x, y: at.y, t: performance.now() }],
    };
    rag.asleep = false;
    rag.still = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* optional */ }
    if (canvas.parentElement) canvas.parentElement.classList.add('dragging');
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    const at = cardPoint(e);
    drag.x = at.x;
    drag.y = at.y;
    const now = performance.now();
    drag.hist.push({ x: at.x, y: at.y, t: now });
    while (drag.hist.length > 2 && now - drag.hist[0].t > 90) drag.hist.shift();
    if (drag.hist.length > 12) drag.hist.shift();
    rag.asleep = false;
    rag.still = 0;
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', endDrag, { passive: false });
  window.addEventListener('pointercancel', endDrag, { passive: false });

  function simStep(dt) {
    if (!rag) return;
    if (rag.asleep && !drag) return;
    rag.boingCool = Math.max(0, rag.boingCool - dt);
    const g = 9.5 * rag.scale;
    const floor = H * GROUND;
    const ceiling = H * 0.05;
    const steps = dt > 1 / 70 ? 2 : 1;
    const h = dt / steps;
    let moved = 0;
    for (let step = 0; step < steps; step += 1) {
      for (const k of Object.keys(rag.pts)) {
        const p = rag.pts[k];
        const vx = (p.x - p.px) * 0.997;
        const vy = (p.y - p.py) * 0.997;
        p.px = p.x;
        p.py = p.y;
        p.x += vx;
        p.y += vy + g * h * h;
      }
      for (let it = 0; it < 10; it += 1) {
        for (const c of rag.cons) {
          const a = rag.pts[c.a];
          const b = rag.pts[c.b];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 1;
          const diff = (d - c.len) / d;
          if (c.max && diff <= 0) continue;
          const ax = dx * diff * 0.5;
          const ay = dy * diff * 0.5;
          a.x += ax;
          a.y += ay;
          b.x -= ax;
          b.y -= ay;
        }
        for (const k of Object.keys(rag.pts)) {
          const p = rag.pts[k];
          // the top of the card is a soft ceiling, so a hard throw upward
          // bounces back into view instead of flying off the screen
          if (p.y - p.r < ceiling) {
            const v = p.y - p.py;
            p.y = ceiling + p.r;
            p.py = p.y + v * 0.38;
            p.px = p.x - (p.x - p.px) * 0.86;
          }
          if (p.y + p.r > floor) {
            const v = p.y - p.py;
            p.y = floor - p.r;
            // a rubbery cartoon bounce, then friction along the floor, so the
            // body flops a short way on the rubble instead of skating
            p.py = p.y + v * 0.38;
            p.px = p.x - (p.x - p.px) * 0.7;
            if (v > 2.2 && rag.dusted < 7) {
              rag.dusted += 1;
              puffAt(p.x, floor, 18, Math.min(1.9, v / 3.4));
            }
            if (v > 2.4 && rag.boings < 1 && rag.boingCool <= 0) {
              rag.boings += 1;
              rag.boingCool = 0.22;
              comicBurst('BOING!', p.x + rand(-20, 20), floor - H * 0.16, {
                size: 0.075,
                fill: '#fff2a8',
                accent: '#ff9a3c',
                life: 0.8,
                rot: rand(-0.16, 0.16),
              });
            }
          }
        }
      }
      // keep the whole body inside the frame, not just its pelvis: a ragdoll
      // that settles against the right edge loses a leg off the picture
      let lo = Infinity;
      let hi = -Infinity;
      for (const k of Object.keys(rag.pts)) {
        const p = rag.pts[k];
        if (p.x - p.r < lo) lo = p.x - p.r;
        if (p.x + p.r > hi) hi = p.x + p.r;
      }
      const minX = W * 0.05;
      const maxX = W * 0.95;
      const shift = hi - lo > maxX - minX ? 0 : lo < minX ? minX - lo : hi > maxX ? maxX - hi : 0;
      if (shift) {
        for (const k of Object.keys(rag.pts)) {
          rag.pts[k].x += shift;
          rag.pts[k].px += shift;
        }
      }
      if (drag) {
        const p = rag.pts[drag.key];
        if (p) {
          // the held joint follows the finger. Zeroing its own velocity each
          // step stops it fighting the hand, while the rig limits drag the
          // rest of the body along after it
          const edge = p.r + 2;
          const tx = Math.max(minX + edge, Math.min(maxX - edge, drag.x));
          const ty = Math.max(ceiling + p.r, Math.min(floor - p.r, drag.y));
          p.x += (tx - p.x) * 0.55;
          p.y += (ty - p.y) * 0.55;
          p.px = p.x;
          p.py = p.y;
        }
      }
      const pelvis = rag.pts.pelvis;
      moved = Math.max(moved, Math.abs(pelvis.x - pelvis.px) + Math.abs(pelvis.y - pelvis.py));
    }
    if (!drag && moved < 0.22) {
      rag.still += dt;
      if (rag.still > 0.5) rag.asleep = true;
    } else {
      rag.still = 0;
    }
  }

  /* ------------------------------------------------------------- the flight */

  /** Wind streaks and a dust wake behind the flyer, so the flight reads in a blink. */
  function drawSpeedLines(t, p) {
    if (t < TIMES.launch + 0.06) return;
    const R = Math.min(W, H);
    const live = clamp01((t - TIMES.launch) / 0.2);
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i <= 4; i += 1) {
      const q = pathAt(t - i * 0.062);
      if (q.u < 0.04) continue;
      const r = R * (0.04 + i * 0.013);
      ctx.globalAlpha = live * 0.13 * (1 - i / 5.4);
      ctx.drawImage(puff, q.x - r, q.y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 8; i += 1) {
      const back = 0.035 + i * 0.022;
      const q = pathAt(t - back);
      const q2 = pathAt(t - back - 0.055);
      if (q.u < 0.04 || q2.u < 0.01) continue;
      const dx = q.x - q2.x;
      const dy = q.y - q2.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = -dy / d;
      const ny = dx / d;
      const off = (i - 3.5) * R * 0.026;
      const len = R * (0.07 + (i % 3) * 0.028) * clamp01(q.u * 2.4);
      ctx.globalAlpha = live * (0.12 + 0.16 * (1 - i / 9));
      ctx.strokeStyle = i % 2 ? '#ffe6c2' : '#dfeeff';
      ctx.lineWidth = Math.max(1.2, R * 0.0052 * (1 - i / 11));
      ctx.beginPath();
      ctx.moveTo(q.x + nx * off, q.y + ny * off);
      ctx.lineTo(q.x + nx * off - (dx / d) * len, q.y + ny * off - (dy / d) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFlight(t) {
    const p = pathAt(t);
    const s = metre() * lerp(0.74, 1.09, p.e);
    const rot = p.e * Math.PI * 4.6;
    drawSpeedLines(t, p);
    if (p.e > 0.45) {
      for (let i = 3; i >= 1; i -= 1) {
        const q = pathAt(Math.max(TIMES.launch, t - i * 0.028));
        const qs = metre() * lerp(0.74, 1.09, q.e);
        drawFigure(jointsFor(flightPose(t - i * 0.028), { x: q.x, y: q.y }, q.e * Math.PI * 4.6, qs), qs, {
          alpha: 0.16 * (1 - i / 4),
          expr: 'flight',
        });
      }
    }
    drawFigure(jointsFor(flightPose(t), { x: p.x, y: p.y }, rot, s), s, { expr: 'flight' });
    const wt = (t - (TIMES.launch + 0.18)) / 0.62;
    if (wt > 0 && wt < 1 && !burst) {
      const a = Math.pow(Math.sin(clamp01(wt) * Math.PI), 0.7);
      const x = Math.max(W * 0.15, Math.min(W * 0.85, p.x + metre() * 0.35));
      const y = Math.max(H * 0.09, Math.min(H * 0.8, p.y - metre() * 1.05));
      drawComicText(ctx, 'WHEEE!', x, y, Math.min(W, H) * 0.058, -0.2 + Math.sin(t * 13) * 0.08, a * 0.95, '#fff4b0');
    }
  }

  /** Short trailing strokes off the fast-moving limbs right after the hit. */
  function drawRagdollLines() {
    if (!rag) return;
    const R = Math.min(W, H);
    ctx.save();
    ctx.lineCap = 'round';
    for (const k of ['head', 'handL', 'handR', 'footL', 'footR']) {
      const p = rag.pts[k];
      const vx = p.x - p.px;
      const vy = p.y - p.py;
      const sp = Math.hypot(vx, vy);
      if (sp < 0.85) continue;
      const len = Math.min(R * 0.085, sp * 5.4);
      const r = p.r || 2;
      ctx.strokeStyle = k === 'head' ? 'rgba(255,236,210,0.42)' : 'rgba(220,236,255,0.32)';
      ctx.lineWidth = Math.max(1.1, R * 0.0055);
      ctx.beginPath();
      ctx.moveTo(p.x - (vx / sp) * (r + len * 0.3), p.y - (vy / sp) * (r + len * 0.3));
      ctx.lineTo(p.x - (vx / sp) * (r + len), p.y - (vy / sp) * (r + len));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawDebris(dt) {
    const R = Math.min(W, H);
    // bricks: spinning slabs, each still wearing its own slice of the wall
    for (let i = pieces.length - 1; i >= 0; i -= 1) {
      const p = pieces[i];
      if (!p.rest) {
        p.vy += 1500 * dt;
        // air drag, so the far bricks hang in the air instead of shooting off
        p.vx *= Math.pow(0.965, dt * 60);
        p.vy *= Math.pow(0.99, dt * 60);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        const floor = H + p.h * 0.58;
        if (p.y > floor) {
          p.y = floor;
          if (Math.abs(p.vy) > 130) {
            p.vy *= -0.3;
            p.vx *= 0.55;
            p.vr *= 0.45;
          } else {
            p.rest = true;
            p.vx = 0;
            p.vr = 0;
          }
        }
      }
      if (p.x < -W * 0.8 || p.x > W * 1.8) {
        pieces.splice(i, 1);
        continue;
      }
      const dw = p.w * p.sc;
      const dh = p.h * p.sc;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      // the cut edge, so a brick reads as a lump and not a flat tile
      const th = Math.max(2, dh * 0.16);
      ctx.fillStyle = 'rgba(48,38,32,0.95)';
      ctx.fillRect(-dw / 2 + th * 0.5, -dh / 2 + th, dw, dh);
      ctx.fillStyle = 'rgba(96,72,58,0.95)';
      ctx.fillRect(-dw / 2 + th * 0.22, -dh / 2 + th * 0.55, dw, dh);
      ctx.drawImage(wall, p.sx, p.sy, p.sw, p.sh, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }

    // dust
    for (let i = dust.length - 1; i >= 0; i -= 1) {
      const d = dust[i];
      d.age += dt;
      if (d.age > d.life) { dust.splice(i, 1); continue; }
      const k = d.age / d.life;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= 0.94;
      d.vy = d.vy * 0.95 - 26 * dt;
      const r = d.r * (1 + k * d.grow);
      ctx.globalAlpha = d.a * (1 - k) ** 1.4;
      ctx.drawImage(puff, d.x - r, d.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;

    // crumbs and grit
    for (let i = crumbs.length - 1; i >= 0; i -= 1) {
      const c = crumbs[i];
      c.age += dt;
      if (c.age > c.life) { crumbs.splice(i, 1); continue; }
      c.vy += 1400 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = Math.min(1, (1 - c.age / c.life) * 2.2);
      ctx.fillStyle = c.col;
      ctx.fillRect(-c.r, -c.r * 0.7, c.r * 2, c.r * 1.4);
      ctx.restore();
    }
    for (let i = grit.length - 1; i >= 0; i -= 1) {
      const g = grit[i];
      g.age += dt;
      if (g.age > g.life) { grit.splice(i, 1); continue; }
      g.vy += 900 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      const k = 1 - g.age / g.life;
      ctx.strokeStyle = `rgba(255,226,186,${(0.5 * k).toFixed(3)})`;
      ctx.lineWidth = 2 * k + 0.4;
      ctx.beginPath();
      ctx.moveTo(g.x, g.y);
      ctx.lineTo(g.x - g.vx * 0.012, g.y - g.vy * 0.012);
      ctx.stroke();
    }

    // chunky brick shards
    for (let i = shards.length - 1; i >= 0; i -= 1) {
      const sh = shards[i];
      sh.age += dt;
      if (sh.age > sh.life || sh.y > H * 1.2 || sh.x < -W * 0.4 || sh.x > W * 1.4) {
        shards.splice(i, 1);
        continue;
      }
      sh.vy += 1480 * dt;
      sh.vx *= Math.pow(0.985, dt * 60);
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.vr * dt;
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.globalAlpha = Math.min(1, (1 - sh.age / sh.life) * 3);
      ctx.beginPath();
      ctx.moveTo(sh.verts[0][0], sh.verts[0][1]);
      for (let k = 1; k < sh.verts.length; k += 1) ctx.lineTo(sh.verts[k][0], sh.verts[k][1]);
      ctx.closePath();
      ctx.fillStyle = sh.col;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,224,190,0.45)';
      ctx.lineWidth = Math.max(0.8, R * 0.0035);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30,20,15,0.6)';
      ctx.beginPath();
      ctx.moveTo(sh.verts[0][0], sh.verts[0][1]);
      ctx.lineTo(sh.verts[1][0], sh.verts[1][1]);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** Bright impact rays and the widening crack flash at the point of contact. */
  function drawImpactBurst(t) {
    const age = t - TIMES.impact;
    if (age < 0 || age > 0.5) return;
    const R = Math.min(W, H);
    const cx = 0.5 * W;
    const cy = 0.45 * H;
    const k = 1 - age / 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineCap = 'round';
    for (let i = 0; i < 20; i += 1) {
      const a = (i / 20) * Math.PI * 2 + hash(i, 9) * 0.32;
      const r0 = R * (0.10 + age * 0.5);
      const r1 = r0 + R * (0.09 + hash(i, 4) * 0.15) * (0.6 + k * 0.7);
      ctx.strokeStyle = i % 3 === 0
        ? `rgba(255,238,210,${(0.68 * k).toFixed(3)})`
        : `rgba(226,240,255,${(0.46 * k).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, R * 0.009 * k + 0.5);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();
    drawCracks(1, Math.pow(k, 1.4), true);
  }

  function drawAtmosphere(t) {
    // motes drifting in front of the wall, for a lit-room feeling
    for (const m of motes) {
      m.y += m.vy * 0.016;
      if (m.y < -4) m.y = H + 4;
      const tw = 0.6 + Math.sin(t * 2 + m.ph) * 0.4;
      ctx.globalAlpha = m.a * tw * 0.7;
      ctx.fillStyle = '#e6f0ff';
      ctx.beginPath();
      ctx.arc(m.x + Math.sin(t * 0.6 + m.ph) * 6, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** A pool of light on the stage floor, so the fallen body is never a smear
   *  of black on black. It is the floor the body actually lands on. */
  function drawFloorLight() {
    const y = H * GROUND;
    const cx = rag ? rag.pts.pelvis.x : W * 0.5;
    const r = Math.max(W, H) * 0.62;
    const g = ctx.createRadialGradient(cx, y, 0, cx, y, r);
    g.addColorStop(0, 'rgba(246,232,210,0.34)');
    g.addColorStop(0.42, 'rgba(216,208,198,0.14)');
    g.addColorStop(1, 'rgba(190,196,210,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawStageLight() {
    if (!rag) return;
    const p = rag.pts.pelvis;
    const r = Math.max(W, H) * 0.42;
    const g = ctx.createRadialGradient(p.x, p.y + r * 0.18, r * 0.05, p.x, p.y + r * 0.18, r);
    g.addColorStop(0, 'rgba(255,231,198,0.24)');
    g.addColorStop(0.45, 'rgba(216,208,198,0.1)');
    g.addColorStop(1, 'rgba(190,200,220,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawGlow(t) {
    if (t < TIMES.impact) return;
    const k = clamp01((t - TIMES.impact) / 0.9);
    // Clean white light on the mark, never a coloured wash: a wide, very low
    // alpha white that falls to nothing well inside the frame, so the black
    // background stays black and no warm rectangle can appear around the logo.
    const r = Math.max(W, H) * 0.66;
    const g = ctx.createRadialGradient(W / 2, H * 0.46, 0, W / 2, H * 0.46, r);
    g.addColorStop(0, `rgba(255,255,255,${(0.13 * k).toFixed(3)})`);
    g.addColorStop(0.42, `rgba(226,240,255,${(0.045 * k).toFixed(3)})`);
    g.addColorStop(0.78, `rgba(206,228,255,${(0.012 * k).toFixed(3)})`);
    g.addColorStop(1, 'rgba(200,224,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawFlash(t) {
    if (flash <= 0) return;
    // white core at the moment of contact, then a cool ring running out
    ctx.fillStyle = `rgba(255,255,255,${(flash * 0.9).toFixed(3)})`;
    ctx.fillRect(-40, -40, W + 80, H + 80);
    const age = t - TIMES.impact;
    if (age >= 0 && age < 0.55) {
      const k = age / 0.55;
      const r = Math.max(W, H) * (0.06 + k * 0.7);
      ctx.strokeStyle = `rgba(226,240,255,${(0.55 * (1 - k)).toFixed(3)})`;
      ctx.lineWidth = 26 * (1 - k) + 2;
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.45, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /* ---------------------------------------------------------------- frames */

  function step(t, dt) {
    if (!burst && t >= TIMES.impact) {
      body.x = 0.5 * W;
      body.y = 0.45 * H;
      shatter();
    }
    if (!burst) {
      const p = pathAt(t);
      body.x = p.x;
      body.y = p.y;
      body.rot = p.e * Math.PI * 4.6;
      zoom = lerp(1, 1.055, clamp01((t - TIMES.launch) / (TIMES.impact - TIMES.launch)));
    } else {
      // the body is a ragdoll from the moment it hits: every joint moves on
      // its own, so it tumbles off the wall, lands and settles
      simStep(dt);
      const k = clamp01((t - TIMES.impact) / 0.7);
      zoom = lerp(1.055, 1, k) - 0.02 * Math.sin(clamp01((t - TIMES.impact) / 0.4) * Math.PI);
    }

    flash = Math.max(0, flash - dt * 5.2);
    shake *= Math.pow(0.0016, dt);
    if (shake < 0.15) shake = 0;

    if (burst && rag && !rag.ouched && t > TIMES.impact + 1.75) {
      rag.ouched = true;
      const side = rag.pts.pelvis.x > W * 0.5 ? -1 : 1;
      comicBurst('OUCH!', rag.pts.pelvis.x + side * W * 0.36, Math.min(H * 0.74, rag.pts.pelvis.y - H * 0.07), {
        size: 0.085,
        rot: -0.12,
        fill: '#ff7b7b',
        accent: '#ffd44a',
        life: 1.5,
      });
    }
    if (t > TIMES.impact + 0.42) cue('settle');
    if (t > TIMES.reveal) cue('reveal');
    if (t > TIMES.launch + 0.08) cue('whoosh');
    if (!hintShown && burst && rag && t >= TIMES.impact + 0.35) {
      hintShown = true;
      if (canvas.parentElement) canvas.parentElement.classList.add('grabbable');
    }
  }

  function draw(t, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const sx = shake ? rand(-shake, shake) : 0;
    const sy = shake ? rand(-shake, shake) : 0;
    ctx.save();
    ctx.translate(W / 2 + sx, H / 2 + sy);
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -H / 2);

    drawGlow(t);
    if (burst) drawStageLight();
    if (burst) drawFloorLight();
    if (!burst) {
      drawWall(t);
      // hairline cracks race out across the brick in the last quarter second
      const pre = TIMES.impact - 0.26;
      if (t > pre) {
        const pr = clamp01((t - pre) / (TIMES.impact - pre));
        drawCracks(pr, 0.5 + pr * 0.5, false);
      }
    }
    drawAtmosphere(t);
    if (burst) drawDebris(dt);
    if (burst) drawImpactBurst(t);
    if (burst && rag) {
      const age = t - TIMES.impact;
      const squash = age < 0.11 ? 1 - age / 0.11 : 0;
      const expr = age < 0.36 ? 'impact' : 'dazed';
      const injury = clamp01((age - 0.45) / 0.28);
      drawRagdollLines();
      drawFigure(ragJoints(), rag.scale, { shadow: true, squash, expr, injury });
      if (age > 0.62) drawDizzyStars(rag.pts.head, BODY.headR * rag.scale, age, clamp01((age - 0.62) / 0.22));
    } else drawFlight(t);
    drawFlash(t);

    // frame edges darken, so the brick fills the eye and the corner falls away
    const vg = ctx.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.24, W / 2, H * 0.48, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(6,8,10,0)');
    vg.addColorStop(1, 'rgba(6,8,10,0.82)');
    ctx.fillStyle = vg;
    ctx.fillRect(-60, -60, W + 120, H + 120);

    ctx.restore();
    drawComic(dt);

    if (t > TIMES.fadeAt) {
      const k = clamp01((t - TIMES.fadeAt) / (TIMES.total - TIMES.fadeAt));
      ctx.fillStyle = `rgba(4,6,8,${k.toFixed(3)})`;
      ctx.fillRect(-40, -40, W + 80, H + 80);
    }
  }

  /* ------------------------------------------------------------- the clock */

  function frame(now) {
    if (!playing) return;
    // the clock is summed from frame deltas, not read off the wall: boot can
    // stall the first frame for seconds, and a cutscene that jumps three
    // seconds ahead is worse than one that runs slightly long
    const dt = prevNow ? Math.min(0.1, Math.max(0.001, (now - prevNow) / 1000)) : 0;
    prevNow = now;
    clock = Math.min(TIMES.total, clock + dt);
    step(clock, dt || 0.02);
    draw(clock, dt || 0.02);
    if (clock >= TIMES.total) {
      finish();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (finished) return;
    finished = true;
    playing = false;
    cancelAnimationFrame(raf);
    if (drag) endDrag();
    drag = null;
    if (onDone) onDone();
  }

  function onResize() {
    if (!playing) return;
    // a phone hiding its URL bar fires resize without changing the card: skip it,
    // so the wall and the burst figure are not rebuilt mid-fall for nothing
    const rect = canvas.getBoundingClientRect();
    const nw = Math.max(240, Math.round(rect.width || window.innerWidth));
    const nh = Math.max(320, Math.round(rect.height || window.innerHeight));
    if (nw === W && nh === H) return;
    // fit() clears the burst figure (it was built for the old size), so the
    // figure has to be rebuilt here: restoring the flag alone left the next
    // draw reading a body that no longer existed and stopped the card for good
    const wasBurst = burst;
    fit();
    if (wasBurst) {
      burst = true;
      spawnRagdoll();
    }
  }

  return {
    times: TIMES,
    play(flyerId = null) {
      rollLook(typeof flyerId === 'string' ? flyerId : flyer);
      fit();
      cues.clear();
      clock = 0;
      finished = false;
      burst = false;
      hintShown = false;
      pieces = [];
      rag = null;
      drag = null;
      zoom = 1;
      flash = 0;
      shake = 0;
      prevNow = 0;
      playing = true;
      if (canvas.parentElement) canvas.parentElement.classList.remove('grabbable', 'dragging', 'revealed');
      window.addEventListener('resize', onResize);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    },
    /** The card always runs its full five seconds; nothing can cut it short. */
    skip() {
      return false;
    },
    skipReady() {
      return false;
    },
    stop() {
      playing = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      if (drag) endDrag();
      drag = null;
      if (canvas.parentElement) canvas.parentElement.classList.remove('dragging');
    },
    elapsed() {
      return clock;
    },
    flyer() {
      return look ? { id: look.id, name: look.name } : null;
    },
  };
}
