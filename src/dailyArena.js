// OUCH! DAILY LAUNCH — the fairground arena.
//
// One room, one sling, one wheel. The flyer comes off the same launcher the
// street uses and lands on a huge spinning prize wheel; the sector under them is
// what the daily pays. Everything here is built the way the rest of the game is
// built: plain Rapier bodies and Lambert/basic meshes, no textures beyond the
// few canvases painted at boot, and a triangle count small enough for a phone.
//
// The wheel is the only moving part of the world. It is a kinematic body, so the
// solver carries whatever is resting on it around with the rotation - the body
// is not scripted, it is genuinely on a turning floor - and the visual group is
// driven from the same quaternion the colliders use, so what you see is exactly
// what the physics has.
//
// Layout, in world metres (the sling is at x = -10.1, throwing down +X):
//
//      x -10                                     x 28.5              x 37.6
//   sling |================= launch lane =================| [ THE WHEEL ] | backstop
//
// The room is one long hall: about 56 m of lane, a 20 m wheel, and a full pull
// that takes over two seconds to cross it. It was twenty metres between the
// sling and the wheel, which was over almost before it was read; the extra
// length is the feature, not padding.
//
import * as THREE from 'three';
import { SECTORS, TOP_PRIZE } from './dailyLaunch.js';
import { formatBucks } from './economy.js';

/** The floor the arena stands on, for the out-of-bounds test in main.js. */
export const DAILY_GROUND = { xMin: -20, xMax: 44, zMin: -16, zMax: 16 };

/** Where everything goes. One table, so the physics and the paint cannot drift. */
export const DAILY = {
  // the sling is the street's launcher, untouched: only the view changes
  slingX: -10.1,
  // the wheel: a wide disc tilted a little toward the player. Tilted, because a
  // flat wheel read from the sling is a line, and a vertical one would drop the
  // flyer off it; at this angle the whole face is visible and the body stays on.
  // `spin` is radians a second. 3.5 turns the face round in 1.8 s: the pace of an
  // arcade wheel, and a step up from the 3.0 this room opened with, because a
  // full pull crossed a wheel that was too easy to read. A sector is 30deg, so
  // one passes the sling every 0.15 s - the player has to time the release, not
  // just aim it. The rate is constant, so no landing is ever moved by a speed
  // change; the only speed change is the short rundown after a lock.
  // radius 10.1 (a 20 m wheel, up from 18.6): a bigger face means the payouts
  // printed on it are bigger too, and "2,500" fits its wedge instead of running
  // under the gold rim. The wheel sits slightly nearer the sling so it keeps
  // clear of the backstop, and the lane and backstop went out with it.
  wheel: { x: 27.8, y: 4.3, z: 0, radius: 10.1, thickness: 0.55, tilt: 0.3, spin: 3.5 },
  // the lane: floored and walled, so a shot always ends up back on the wheel
  lane: { halfWidth: 10.2, from: -18.9, to: 37.2 },
  backstop: { x: 37.6, height: 10.2, halfWidth: 11.0 },
  wallHeight: 3.6,
};

/**
 * The painted canopy (SECTION 15). It has to cover the whole playable room, so a
 * high aim can never see out of the tent, and it has to sit above the arc a full
 * pull makes, so it never touches a shot on its way to the wheel. The collider
 * roof above it is the thing a body actually hits.
 */
export const DAILY_ROOF = {
  // just above the invisible roof's underside (20.6): a body stops 15 cm under
  // the canvas instead of passing through a sheet it can see
  y: 20.75,
  from: DAILY.lane.from - 10,
  to: DAILY.lane.to + 8,
  zHalf: DAILY.lane.halfWidth + 5,
  // the canvas hangs a little at the edges, so the roof reads as a tent and not
  // as a sheet floating over the walls
  valance: 1.8,
};

/** One sector's share of the circle. */
const TAU = Math.PI * 2;

export const SECTOR_ANGLE = (Math.PI * 2) / SECTORS.length;

const WHEEL = DAILY.wheel;
const TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, WHEEL.tilt));
const WHEEL_CENTRE = new THREE.Vector3(WHEEL.x, WHEEL.y, WHEEL.z);
/** The normal of the painted face, i.e. the wheel's own up, tilted toward the sling. */
const FACE_NORMAL = new THREE.Vector3(0, 1, 0).applyQuaternion(TILT);

/* ------------------------------------------------------------------ colliders */

/**
 * The fixed surfaces of the room, as half-extent boxes. `buildDailyScene` paints
 * from this same list (plus the floor plane and the plinth), so a wall you can
 * see is always a wall you can hit.
 */
export function dailyColliders() {
  const out = [];
  const L = DAILY.lane;
  const H = DAILY.wallHeight;
  const add = (x, y, z, hx, hy, hz, color) => out.push({ pos: { x, y, z }, half: { x: hx, y: hy, z: hz }, color });
  // a surface that stops the body but is never painted: the out-of-bounds cage
  const hide = (x, y, z, hx, hy, hz) => out.push({ pos: { x, y, z }, half: { x: hx, y: hy, z: hz }, color: 0x2b3543, hide: true });
  const laneHalf = (L.to - L.from) / 2;
  const laneMid = (L.to + L.from) / 2;

  // the lane floor: one slab, thick enough that a fast body cannot tunnel it
  add(laneMid, -0.5, 0, laneHalf + 2.4, 0.5, L.halfWidth + 3.4, 0x2a323d);
  // the side walls, high enough that a hard shot cannot leave the room sideways
  add(laneMid, H / 2, -L.halfWidth, laneHalf, H / 2, 0.4, 0x2b3543);
  add(laneMid, H / 2, L.halfWidth, laneHalf, H / 2, 0.4, 0x2b3543);
  // the backstop behind the wheel: an overshoot comes back onto the face
  const B = DAILY.backstop;
  add(B.x, B.height / 2, 0, 0.5, B.height / 2, B.halfWidth, 0x2b3543);
  // side walls at the wheel end are taller, so a bounce off the backstop stays in
  add(B.x - 2.4, 3.4, -B.halfWidth, 2.6, 3.4, 0.5, 0x2b3543);
  add(B.x - 2.4, 3.4, B.halfWidth, 2.6, 3.4, 0.5, 0x2b3543);
  // a roof over the wheel end: a ricochet goes up, not out of the world. High
  // enough to clear the banner that hangs above the wheel. It is invisible:
  // the old painted slab read as a balcony hanging over the spinner.
  hide(B.x - 3.2, 11.2, 0, 5.6, 0.5, B.halfWidth + 0.6);
  // the drum the wheel is mounted on is a collider of its own (a cylinder, added
  // in createDailyLevel): a tilted disc over a narrow post leaves a gap under
  // its rim that a body can wedge itself into
  // No wall behind the sling: the aim camera sits 8.6 m back and 3/4 off the
  // axis, so anything tall there fills the lens. The sling only ever throws
  // downrange, and the lane's floor runs past it either way.

  // -------------------------------------------------------------------------
  // The out-of-bounds cage. Nothing here is ever drawn, so the room still looks
  // open; it just cannot be left. Three rules shaped it:
  //   * one continuous surface per side, so a fast body cannot slip through a
  //     seam at a corner or between the low wall and its extension;
  //   * far enough away from the lane and the wheel that a normal shot, a bounce
  //     or a tumble never touches it, so steering is unchanged;
  //   * soft, not a trampoline: the same friction and low restitution as the
  //     visible walls, so a rare contact slides instead of firing the body back.
  // The roof has to clear the tallest arc a full pull makes. The sling is pulled
  // down the screen, so a full pull is a lob at ~57 degrees: with the longer band
  // this room uses, that arc peaks near 19 m, so the roof sits above it. A low
  // roof would stop the lob dead and the wheel would be unreachable at full pull.
  const TOP = 20.6;            // the roof: above any arc a full pull can make
  const SIDE = L.halfWidth;    // exactly on the visible wall line, no dead strip
  // the side walls, raised from the painted 2.9 m up to the roof: a ricochet or
  // a wild steer cannot sail over the low wall into the space behind it
  hide(laneMid, (H + TOP) / 2, -SIDE, laneHalf + 0.05, (TOP - H) / 2, 0.42);
  hide(laneMid, (H + TOP) / 2, SIDE, laneHalf + 0.05, (TOP - H) / 2, 0.42);
  // the roof over the whole room
  hide(laneMid, TOP + 0.4, 0, laneHalf + 1.2, 0.4, SIDE + 0.5);
  // behind the sling: the one side with no visible wall. It sits behind the aim
  // lens, so it is never seen, and the sling throws only downrange anyway
  hide(L.from - 0.9, TOP / 2, 0, 0.5, TOP / 2, SIDE + 0.5);
  // and the far end above the backstop, so a lob cannot clear it
  hide(B.x, (B.height + TOP) / 2, 0, 0.5, (TOP - B.height) / 2, B.halfWidth + 0.6);
  // the backstop's own sides, carried to the roof as well
  hide(B.x - 2.4, (7.4 + TOP) / 2, -B.halfWidth, 2.6, (TOP - 7.4) / 2, 0.5);
  hide(B.x - 2.4, (7.4 + TOP) / 2, B.halfWidth, 2.6, (TOP - 7.4) / 2, 0.5);

  return out;
}

/* ------------------------------------------------------------- money helpers */

/** 'small' | 'big' | 'jackpot': which celebration a payout earns. */
export function prizeTier(value) {
  // the top of the table is the jackpot, whatever the table says it is, so a
  // future rebalance cannot leave the fanfare attached to the wrong sector
  if (value >= TOP_PRIZE) return 'jackpot';
  // the big tiers are the top three rungs under the jackpot, read off the table
  const rungs = [...new Set(SECTORS.map((s) => s.value))].sort((a, b) => a - b);
  if (value >= rungs[Math.max(0, rungs.length - 3)]) return 'big';
  return 'small';
}

/**
 * The sector a point is over, measured in the wheel's own frame so the answer
 * matches the wedges painted on the face as it turns. Returns the index, its
 * entry in SECTORS, the angle, and whether the point was actually on the face.
 */
const FACE_AXIS = new THREE.Vector3(0, 0, 1);

/** A flat pie slice in the wheel's own plane, spanning `span` from angle 0. */
function sectorFanGeometry(radius, span, segments = 10) {
  const positions = [];
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * span;
    const a1 = ((i + 1) / segments) * span;
    positions.push(0, 0, 0);
    positions.push(Math.cos(a0) * radius, 0, Math.sin(a0) * radius);
    positions.push(Math.cos(a1) * radius, 0, Math.sin(a1) * radius);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

/**
 * Where a painted angle lands on the disc.
 *
 * The face is one canvas on a cylinder's top cap. three.js starts that cap at the
 * +Z axis with the texture's u running round the other way, so canvas angle 0 is
 * found at 3D angle -90deg and canvas angle a at a - 90deg. Everything that has
 * to agree with the paint -
 * the sector a body is paid for, the gold dressing on the jackpot - goes through
 * this one mapping, so they cannot drift apart from each other.
 */
export const PAINT_TURN = Math.PI / 2;

/** The 3D angle at the centre of painted sector `index`. */
export const paintedAngle = (index) => PAINT_TURN + (index + 0.5) * SECTOR_ANGLE;

export function sectorAt(point, spin = 0) {
  const local = point.clone().sub(WHEEL_CENTRE).applyQuaternion(TILT.clone().invert());
  // the wheel spins about its own normal, so undo that too
  const c = Math.cos(-spin);
  const s = Math.sin(-spin);
  const x = local.x * c + local.z * s;
  const z = -local.x * s + local.z * c;
  const angle = Math.atan2(z, x);
  // measured through the paint's own mapping, so the sector paid for is the
  // sector the player watched the body come down on
  const painted = ((angle - PAINT_TURN) % TAU + TAU) % TAU;
  const turns = (painted / SECTOR_ANGLE) % SECTORS.length;
  const index = Math.floor(turns) % SECTORS.length;
  const radius = Math.hypot(x, z);
  return {
    index,
    sector: SECTORS[index],
    value: SECTORS[index].value,
    angle,
    radius,
    height: local.y,
    onWheel: radius <= WHEEL.radius + 0.4,
  };
}

/**
 * Where a shot will come down on the face, and which wedge will be under it when
 * it does.
 *
 * This is the aiming indicator's maths: the same ballistics the sling fires the
 * body on (speed, damping, gravity), flown until it crosses the face plane, with
 * the wheel's own rotation carried over the flight time. It is a forecast, not a
 * guarantee - the ragdoll still tumbles and settles on its own - which is what
 * keeps the wheel a game of aim and timing rather than a lookup table.
 */
export function predictLanding({ origin, dir, speed, angle = 0, spin = 0, gravity = -9.8, damping = 0.1, shift = null }) {
  const n = FACE_NORMAL;
  const fx = WHEEL_CENTRE.x + n.x * (WHEEL.thickness / 2);
  const fy = WHEEL_CENTRE.y + n.y * (WHEEL.thickness / 2);
  const fz = WHEEL_CENTRE.z + n.z * (WHEEL.thickness / 2);
  // the thumb's own lean is part of the flight, so the forecast has to carry it:
  // the wedge under the pointer moves as the stick is pushed, which is what makes
  // steering toward a sector a thing a player can see and do
  const vx = dir.x * speed + (Number(shift?.x) || 0);
  const vy = dir.y * speed;
  const vz = dir.z * speed + (Number(shift?.z) || 0);
  const k = Math.max(0, damping);
  const term = k > 1e-4 ? gravity / k : 0;
  const at = (t) => {
    if (k <= 1e-4) {
      return [origin.x + vx * t, origin.y + vy * t + 0.5 * gravity * t * t, origin.z + vz * t];
    }
    const drift = (1 - Math.exp(-k * t)) / k;
    return [origin.x + vx * drift, origin.y + term * t + (vy - term) * drift, origin.z + vz * drift];
  };
  const sideAt = (p) => (p[0] - fx) * n.x + (p[1] - fy) * n.y + (p[2] - fz) * n.z;

  const step = 1 / 90;
  const maxT = 6;
  let prev = at(0);
  let prevSide = sideAt(prev);
  let tPrev = 0;
  for (let i = 1; i * step <= maxT; i += 1) {
    const t = i * step;
    const cur = at(t);
    const side = sideAt(cur);
    if ((prevSide < 0) !== (side < 0)) {
      // the crossing, interpolated between the two samples
      const f = prevSide === side ? 0 : -prevSide / (side - prevSide);
      const point = new THREE.Vector3(
        prev[0] + (cur[0] - prev[0]) * f,
        prev[1] + (cur[1] - prev[1]) * f,
        prev[2] + (cur[2] - prev[2]) * f
      );
      const local = point.clone().sub(WHEEL_CENTRE).applyQuaternion(TILT.clone().invert());
      const radius = Math.hypot(local.x, local.z);
      if (radius > WHEEL.radius - 0.1) {
        // the arc crossed the face's plane but not the face: under the wheel it
        // fell short, over it the shot sailed past
        return { hit: false, reason: point.y < WHEEL.y ? 'short' : 'long', t: t - step + f * step };
      }
      const tHit = t - step + f * step;
      const landing = sectorAt(point, angle + spin * tHit);
      return {
        hit: true,
        t: tHit,
        point,
        index: landing.index,
        value: landing.value,
        radius,
      };
    }
    // below the wheel and past it: this shot is short, and no amount of waiting
    // will put it on the face
    if (cur[1] < WHEEL.y - WHEEL.radius - 0.5) return { hit: false, reason: 'short', t };
    prev = cur;
    prevSide = side;
    tPrev = t;
  }
  return { hit: false, reason: 'long', t: tPrev };
}

/* ---------------------------------------------------------------- the paints */

const cache = new Map();
function canvasTexture(key, size, draw) {
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

/**
 * The wheel face: twelve bright wedges, a neon dividing line each, the payout
 * written large on every one. A single canvas on the cylinder's top cap, so the
 * whole wheel face is one draw call no matter how much is printed on it.
 */
function paintWheelFace(size = 1024) {
  return canvasTexture('daily-wheel-face', size, (ctx, S) => {
    const cx = S / 2;
    const cy = S / 2;
    const R = S * 0.5;
    ctx.clearRect(0, 0, S, S);

    for (let i = 0; i < SECTORS.length; i += 1) {
      const s = SECTORS[i];
      const a0 = i * SECTOR_ANGLE;
      const a1 = a0 + SECTOR_ANGLE;
      // the wedge
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, a0, a1);
      ctx.closePath();
      const paint = vivid(s.color);
      const g = ctx.createRadialGradient(cx, cy, R * 0.12, cx, cy, R);
      if (s.jackpot) {
        // the jackpot is lit from the hub out: a hot cream core, gold through the
        // body of the wedge, a deep bronze edge, so it reads as metal, not paint
        g.addColorStop(0, '#f0b322');
        g.addColorStop(0.34, '#f3ab12');
        g.addColorStop(0.74, '#c47a06');
        g.addColorStop(1, '#653502');
      } else {
        g.addColorStop(0, paint);
        g.addColorStop(0.6, paint);
        g.addColorStop(1, shade(paint, -0.26));
      }
      ctx.fillStyle = g;
      ctx.fill();

      // the jackpot's cut facets: four soft rays from the hub, so the gold looks
      // struck rather than flat
      if (s.jackpot) {
        ctx.save();
        ctx.clip();
        for (let f = 0; f < 3; f += 1) {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, R, a0 + f * SECTOR_ANGLE * 0.33, a0 + f * SECTOR_ANGLE * 0.33 + SECTOR_ANGLE * 0.16);
          ctx.closePath();
          ctx.fillStyle = f % 2 ? 'rgba(255, 255, 255, 0.16)' : 'rgba(140, 84, 6, 0.14)';
          ctx.fill();
        }
        ctx.restore();
      }

      // the separator, painted: a bright rule with a dark core so it reads at
      // any distance, matching the raised divider standing on top of it
      ctx.save();
      ctx.strokeStyle = s.jackpot ? 'rgba(90, 52, 0, 0.85)' : 'rgba(6, 10, 16, 0.75)';
      ctx.lineWidth = S * 0.012;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
      ctx.stroke();
      ctx.strokeStyle = s.jackpot ? 'rgba(255, 246, 214, 0.9)' : 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = S * 0.0035;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
      ctx.stroke();
      ctx.restore();

      // the payout, set radially: a prize wheel prints its numbers outward
      const mid = (a0 + a1) / 2;
      const rt = R * 0.5;
      ctx.save();
      ctx.translate(cx + Math.cos(mid) * rt, cy + Math.sin(mid) * rt);
      ctx.rotate(mid);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = formatBucks(s.value);
      // The number runs outward along its wedge, so its length has to fit the
      // band between the coin at the hub and the rim. A fixed size did not: the
      // jackpot's "2,500" lost its last digits under the gold rim and read as
      // "2,5". Measure the label and shrink it until the whole figure fits,
      // with the sector's own width as the cap on its height.
      const room = R * 0.5;
      let font = Math.round(S * 0.128);
      ctx.font = `900 ${font}px system-ui, sans-serif`;
      const need = ctx.measureText(label).width;
      if (need > room) font = Math.max(8, Math.floor(font * (room / need)));
      const chord = 2 * rt * Math.sin(SECTOR_ANGLE / 2) * 1.15;
      if (font > chord) font = Math.max(8, Math.floor(chord));
      ctx.font = `900 ${font}px system-ui, sans-serif`;
      // a dark halo keeps white text legible on yellow as well as on blue
      ctx.lineWidth = S * 0.018;
      ctx.strokeStyle = 'rgba(4, 8, 12, 0.78)';
      ctx.lineJoin = 'round';
      if (s.jackpot) {
        // gold wants dark ink, not white: the payout reads as stamped into metal
        ctx.strokeStyle = 'rgba(255, 248, 220, 0.9)';
        ctx.strokeText(label, 0, 0);
        ctx.fillStyle = '#2a1700';
        ctx.fillText(label, 0, 0);
        // and the word above it, so nobody mistakes the top prize for a colour
        ctx.font = `900 ${Math.round(S * 0.036)}px system-ui, sans-serif`;
        ctx.fillStyle = 'rgba(42, 23, 0, 0.86)';
        ctx.fillText('JACKPOT', 0, -S * 0.1);
        // four-point stars down the wedge
        for (let k = 0; k < 4; k += 1) {
          const sr = S * 0.014;
          ctx.save();
          ctx.translate(-S * 0.1 + k * S * 0.066, S * 0.058);
          ctx.beginPath();
          for (let p = 0; p < 8; p += 1) {
            const rad = p % 2 ? sr * 0.34 : sr;
            const ang = (p / 8) * Math.PI * 2;
            ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          }
          ctx.closePath();
          ctx.fillStyle = 'rgba(255, 250, 226, 0.92)';
          ctx.fill();
          ctx.restore();
        }
      } else {
        ctx.strokeText(label, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, 0, 0);
      }

      // a small coin under each number, so the payout reads as money
      ctx.beginPath();
      ctx.arc(0, S * 0.1, S * 0.024, 0, Math.PI * 2);
      ctx.globalAlpha = s.jackpot ? 0.55 : 1;
      ctx.fillStyle = 'rgba(255, 240, 190, 0.92)';
      ctx.fill();
      ctx.lineWidth = S * 0.006;
      ctx.strokeStyle = 'rgba(90, 60, 6, 0.7)';
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // the jackpot's outer band: a stripe of polished gold along the rim of the
    // wedge, the one thing every other sector does not have
    const jack = SECTORS.findIndex((sec) => sec.jackpot);
    if (jack >= 0) {
      const ja0 = jack * SECTOR_ANGLE;
      const ja1 = ja0 + SECTOR_ANGLE;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.985, ja0 + 0.012, ja1 - 0.012);
      ctx.arc(cx, cy, R * 0.87, ja1 - 0.012, ja0 + 0.012, true);
      ctx.closePath();
      const band = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      band.addColorStop(0, '#ffe9a8');
      band.addColorStop(0.5, '#ffc42e');
      band.addColorStop(1, '#b8720a');
      ctx.fillStyle = band;
      ctx.fill();
      ctx.lineWidth = S * 0.004;
      ctx.strokeStyle = 'rgba(70, 38, 0, 0.8)';
      ctx.stroke();
    }

    // the hub plate: covers the converging point of the wedge lines
    const hub = ctx.createRadialGradient(cx, cy * 0.94, R * 0.02, cx, cy, R * 0.2);
    hub.addColorStop(0, '#fff6d6');
    hub.addColorStop(0.62, '#ffd166');
    hub.addColorStop(1, '#8a5a08');
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.19, 0, Math.PI * 2);
    ctx.fillStyle = hub;
    ctx.fill();
    ctx.lineWidth = S * 0.01;
    ctx.strokeStyle = '#0a0f16';
    ctx.stroke();

    // an outer rim rule, inside the painted edge
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.975, 0, Math.PI * 2);
    ctx.lineWidth = S * 0.018;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.stroke();
  });
}

/**
 * The paint on the wheel is drawn through the renderer's ACES tone map, which
 * pulls the life out of pale colours. Deepening each sector to a fully
 * saturated mid tone means the wheel on screen comes back as the colour that was
 * picked, not a pastel of it.
 */
/**
 * The soft round glow that hangs over the jackpot. White, so the sprite's own
 * colour tints it, and cached like every other painted surface here.
 */
function haloTexture() {
  return canvasTexture('daily-halo-glow', 128, (ctx, S) => {
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    g.addColorStop(0.35, 'rgba(255, 220, 140, 0.55)');
    g.addColorStop(0.7, 'rgba(255, 180, 60, 0.16)');
    g.addColorStop(1, 'rgba(255, 160, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  });
}

function vivid(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let sat = 0;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  const sat2 = Math.min(1, sat * 0.35 + 0.72);
  const light = Math.min(0.56, Math.max(0.42, l * 0.86));
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = light < 0.5 ? light * (1 + sat2) : light + sat2 - light * sat2;
  const p = 2 * light - q;
  const to = (v) => Math.round(v * 255);
  return `rgb(${to(hue2rgb(p, q, h + 1 / 3))}, ${to(hue2rgb(p, q, h))}, ${to(hue2rgb(p, q, h - 1 / 3))})`;
}

/** Lighten (t > 0) or darken (t < 0) a #rrggbb string. */
function shade(hex, t) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const f = (v) => Math.max(0, Math.min(255, Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t)));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

/** A painted floor: dark apron, a lane to aim down, a ring under the wheel. */
function paintFloor() {
  return canvasTexture('daily-floor', 1024, (ctx, S) => {
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#28303a');
    g.addColorStop(0.52, '#1e252d');
    g.addColorStop(1, '#151b22');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // a soft pool of light under the wheel
    const glow = ctx.createRadialGradient(S * 0.72, S * 0.5, S * 0.02, S * 0.72, S * 0.5, S * 0.4);
    glow.addColorStop(0, 'rgba(255, 77, 141, 0.30)');
    glow.addColorStop(0.55, 'rgba(255, 77, 141, 0.09)');
    glow.addColorStop(1, 'rgba(255, 77, 141, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, S, S);
    // the lane: two neon rules running at the wheel
    ctx.strokeStyle = 'rgba(125, 240, 198, 0.5)';
    ctx.lineWidth = S * 0.006;
    for (const y of [S * 0.32, S * 0.68]) {
      ctx.beginPath();
      ctx.moveTo(S * 0.04, y);
      ctx.lineTo(S * 0.62, y);
      ctx.stroke();
    }
    // hazard hatches at the sling end
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.22)';
    ctx.lineWidth = S * 0.012;
    for (let i = 0; i < 10; i += 1) {
      const x = S * 0.03 + i * S * 0.028;
      ctx.beginPath();
      ctx.moveTo(x, S * 0.28);
      ctx.lineTo(x + S * 0.03, S * 0.36);
      ctx.stroke();
    }
    // a centre runway of chevrons, pointing at the wheel: the lane the shot flies
    ctx.fillStyle = 'rgba(125, 240, 198, 0.16)';
    for (let i = 0; i < 7; i += 1) {
      const x = S * (0.14 + i * 0.075);
      ctx.beginPath();
      ctx.moveTo(x, S * 0.44);
      ctx.lineTo(x + S * 0.045, S * 0.5);
      ctx.lineTo(x, S * 0.56);
      ctx.lineTo(x + S * 0.018, S * 0.56);
      ctx.lineTo(x + S * 0.063, S * 0.5);
      ctx.lineTo(x + S * 0.018, S * 0.44);
      ctx.closePath();
      ctx.fill();
    }
    // faint tile grid, so the floor has a scale the eye can read while flying
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 2;
    for (let i = 1; i < 12; i += 1) {
      const p = (i / 12) * S;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, S);
      ctx.moveTo(0, p);
      ctx.lineTo(S, p);
      ctx.stroke();
    }
  });
}

/** The backstop banner: the game's name, in the game's lettering. */
function paintBanner() {
  return canvasTexture('daily-banner', 1024, (ctx, S) => {
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#2a1440');
    g.addColorStop(0.5, '#160c22');
    g.addColorStop(1, '#0a0710');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#ff4d8d';
    ctx.lineWidth = S * 0.012;
    ctx.strokeRect(S * 0.02, S * 0.02, S * 0.96, S * 0.96);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(S * 0.16)}px system-ui, sans-serif`;
    ctx.lineWidth = S * 0.02;
    ctx.strokeStyle = 'rgba(4, 8, 12, 0.9)';
    ctx.strokeText('OUCH', S / 2, S * 0.34);
    const letters = ['#ff4d8d', '#ffd166', '#7df0c6'];
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = letters[i % letters.length];
      ctx.fillText('OUCH'[i], S * (0.24 + i * 0.235) - S * 0.12, S * 0.34);
    }
    ctx.font = `900 ${Math.round(S * 0.115)}px system-ui, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('DAILY LAUNCH', S / 2, S * 0.6);
    ctx.font = `800 ${Math.round(S * 0.058)}px system-ui, sans-serif`;
    ctx.fillStyle = '#7df0c6';
    ctx.fillText('ONE FREE SHOT · EVERY 24 HOURS', S / 2, S * 0.78);
  });
}

/* ------------------------------------------------------- the tent's own paint */

/**
 * The canvas wall: deep purple with candy stripes, a cream band at the waist and
 * a warm seam line, so the low walls of the room read as the inside of a big top
 * rather than the sides of a box. Tiled five times down each wall.
 */
function paintWallPanel() {
  return canvasTexture('daily-wall-panel', 512, (ctx, S) => {
    const base = ctx.createLinearGradient(0, 0, 0, S);
    base.addColorStop(0, '#241634');
    base.addColorStop(0.55, '#1b1129');
    base.addColorStop(1, '#120c1c');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    // the stripes: wide panels, one cream to three dark, like tent canvas
    const stripe = S / 8;
    for (let i = 0; i < 8; i += 1) {
      if (i % 4 !== 1) continue;
      ctx.fillStyle = 'rgba(255, 214, 235, 0.1)';
      ctx.fillRect(i * stripe, 0, stripe, S);
      ctx.fillStyle = 'rgba(255, 77, 141, 0.16)';
      ctx.fillRect(i * stripe + stripe * 0.72, 0, stripe * 0.14, S);
    }
    // the seam line at every panel edge
    ctx.strokeStyle = 'rgba(255, 77, 141, 0.22)';
    ctx.lineWidth = S * 0.006;
    for (let i = 0; i <= 8; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * stripe, 0);
      ctx.lineTo(i * stripe, S);
      ctx.stroke();
    }
    // a cream band along the waist, with a dark rule each side of it
    ctx.fillStyle = 'rgba(255, 240, 220, 0.16)';
    ctx.fillRect(0, S * 0.58, S, S * 0.07);
    ctx.fillStyle = 'rgba(10, 6, 16, 0.5)';
    ctx.fillRect(0, S * 0.56, S, S * 0.02);
    ctx.fillRect(0, S * 0.65, S, S * 0.018);
    // a soft top shadow, so the canvas curves away under the canopy
    const top = ctx.createLinearGradient(0, 0, 0, S * 0.45);
    top.addColorStop(0, 'rgba(4, 2, 8, 0.85)');
    top.addColorStop(1, 'rgba(4, 2, 8, 0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, S, S * 0.45);
  });
}

/** The canopy of the tent: alternating deep purples with a lit seam. */
function paintCanopy() {
  return canvasTexture('daily-canopy', 256, (ctx, S) => {
    ctx.fillStyle = '#1a1028';
    ctx.fillRect(0, 0, S, S);
    const stripe = S / 8;
    for (let i = 0; i < 8; i += 1) {
      ctx.fillStyle = i % 2 ? '#221534' : '#170e24';
      ctx.fillRect(i * stripe, 0, stripe, S);
      ctx.fillStyle = 'rgba(255, 77, 141, 0.14)';
      ctx.fillRect(i * stripe, 0, S * 0.004, S);
    }
    const lit = ctx.createLinearGradient(0, 0, 0, S);
    lit.addColorStop(0, 'rgba(255, 209, 102, 0.1)');
    lit.addColorStop(0.5, 'rgba(120, 80, 200, 0.05)');
    lit.addColorStop(1, 'rgba(6, 3, 12, 0.6)');
    ctx.fillStyle = lit;
    ctx.fillRect(0, 0, S, S);
  });
}

/**
 * A wall poster for one of the three boards: each one advertises an Ouch Bucks
 * prize with the game's own note artwork drawn into the canvas, so even the
 * scenery says what the wheel is paying in.
 */
function paintPoster(variant = 0) {
  return canvasTexture(`daily-poster-${variant}`, 512, (ctx, S) => {
    const W = S;
    const H = S * 0.66;
    ctx.clearRect(0, 0, S, S);
    const board = ctx.createLinearGradient(0, 0, W, H);
    board.addColorStop(0, '#2b1030');
    board.addColorStop(0.5, '#160a1e');
    board.addColorStop(1, '#2b1030');
    ctx.fillStyle = board;
    ctx.fillRect(0, S * 0.17, W, H);
    ctx.strokeStyle = '#ff4d8d';
    ctx.lineWidth = S * 0.012;
    ctx.strokeRect(S * 0.02, S * 0.19, W * 0.96, H * 0.92);

    const titles = ['DAILY JACKPOT', 'WIN OUCH BUCKS', 'AIM FOR GOLD'];
    // the wall ads quote the wheel itself, so a rebalance repaints the figures
    const rungs = [...new Set(SECTORS.map((s) => s.value))].sort((a, b) => a - b);
    const fmt = (n) => n.toLocaleString('en-US');
    const values = [fmt(TOP_PRIZE), fmt(rungs[rungs.length - 2]), fmt(rungs[rungs.length - 3])];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd166';
    ctx.font = `900 ${Math.round(S * 0.06)}px system-ui, sans-serif`;
    ctx.fillText(titles[variant % titles.length], W / 2, S * 0.27);

    // the wad of bills: a green note with its pale window and rubber band
    const nw = W * 0.26;
    const nh = nw * 0.62;
    const nx = W / 2 - nw / 2;
    const ny = S * 0.36;
    for (let i = 2; i >= 0; i -= 1) {
      ctx.fillStyle = i === 0 ? '#3fae4a' : i === 1 ? '#2f8f3c' : '#227030';
      ctx.fillRect(nx + i * S * 0.012, ny + i * S * 0.012, nw, nh);
      ctx.strokeStyle = '#0a260f';
      ctx.lineWidth = S * 0.004;
      ctx.strokeRect(nx + i * S * 0.012, ny + i * S * 0.012, nw, nh);
    }
    ctx.fillStyle = '#d9f7b0';
    ctx.beginPath();
    ctx.ellipse(nx + nw * 0.3, ny + nh * 0.5, nw * 0.09, nh * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7d3f1c';
    ctx.fillRect(nx + nw * 0.7, ny - S * 0.008, S * 0.016, nh + S * 0.016);

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(S * 0.075)}px system-ui, sans-serif`;
    ctx.fillText(values[variant % values.length], W / 2, S * 0.63);
    ctx.fillStyle = '#8df0b8';
    ctx.font = `900 ${Math.round(S * 0.032)}px system-ui, sans-serif`;
    ctx.fillText('OUCH BUCKS', W / 2, S * 0.71);
  });
}

/* ------------------------------------------------------------------ the world */

/**
 * The physics half of the arena. Returns the same shape main.js expects of a
 * level (statics, props, shops, water, reset, snapshot) plus the wheel, which is
 * the piece the daily run reads to decide what was won.
 */
export function createDailyLevel(RAPIER, world) {
  const statics = dailyColliders().map((s) => ({ ...s, visual: false }));
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (const s of statics) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(s.half.x, s.half.y, s.half.z)
        .setTranslation(s.pos.x, s.pos.y, s.pos.z)
        .setFriction(0.82)
        .setRestitution(0.1)
        .setCollisionGroups(0x00010007),
      fixed
    );
  }

  // the wheel: kinematic, so the solver hands its motion to whatever rests on it
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(WHEEL.x, WHEEL.y, WHEEL.z)
  );
  const spinQuat = new THREE.Quaternion();
  const pose = new THREE.Quaternion();
  let angle = 0;
  // A locked landing stops the wheel, and it stops it hard: a fifth of a second
  // of run-down means the face the player hit is still the face under them, and
  // the winning wedge is lit where the body came down rather than a sector later.
  const SPIN_DOWN = 0.22;
  let spinStop = 0;
  let spinScale = 1;

  const poseAt = (a) => {
    spinQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
    return pose.copy(TILT).multiply(spinQuat);
  };
  body.setRotation(poseAt(0), true);

  // every collider that is part of the wheel, so a landing can be recognised
  // from a contact event rather than guessed at from the body's position
  const wheelColliders = [];

  // the disc itself
  wheelColliders.push(world.createCollider(
    RAPIER.ColliderDesc.cylinder(WHEEL.thickness / 2, WHEEL.radius)
      .setFriction(0.55)
      .setRestitution(0.05)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
    body
  ).handle);

  // twelve raised separators, so a body lands in a wedge and is carried round
  const inner = 0.62;
  const len = WHEEL.radius - inner + 0.05;
  for (let i = 0; i < SECTORS.length; i += 1) {
    const a = i * SECTOR_ANGLE;
    const rot = { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
    wheelColliders.push(world.createCollider(
      RAPIER.ColliderDesc.cuboid(len / 2, 0.13, 0.035)
        .setTranslation(Math.cos(a) * (inner + len / 2), WHEEL.thickness / 2 + 0.1, Math.sin(a) * (inner + len / 2))
        .setRotation(rot)
        .setFriction(0.5)
        .setRestitution(0.08)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      body
    ).handle);
  }
  // and a low outer lip, so a body that reaches the edge is nudged back in
  const segments = 18;
  const segLen = (Math.PI * 2 * WHEEL.radius) / segments / 2;
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * Math.PI * 2;
    const rot = { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
    wheelColliders.push(world.createCollider(
      RAPIER.ColliderDesc.cuboid(segLen * 1.02, 0.19, 0.1)
        .setTranslation(Math.cos(a) * (WHEEL.radius + 0.06), WHEEL.thickness / 2 + 0.16, Math.sin(a) * (WHEEL.radius + 0.06))
        .setRotation(rot)
        .setFriction(0.4)
        .setRestitution(0.08),
      body
    ).handle);
  }

  // the drum the wheel is mounted on: as wide as the disc, low enough that the
  // disc's dipping rim clears it, so the wheel is a table rather than a plate on
  // a stick
  // the drum follows the disc, but never through the side walls
  const drumRadius = Math.min(WHEEL.radius + 0.16, DAILY.lane.halfWidth - 0.06);
  const drumHalf = 0.6;
  world.createCollider(
    RAPIER.ColliderDesc.cylinder(drumHalf, drumRadius)
      .setTranslation(WHEEL.x, drumHalf, 0)
      .setFriction(0.85)
      .setRestitution(0.05)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
    world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
  );

  const wheel = {
    body,
    centre: WHEEL_CENTRE.clone(),
    radius: WHEEL.radius,
    /** the colliders that count as the wheel: face, dividers and outer lip */
    colliders: wheelColliders,
    /**
     * What a contact point on the wheel is worth. Only the painted face counts:
     * the lip, the rim and the drum are the parts that catch a shot, not the
     * parts that pay, so a body that clips the edge is not paid the wedge it
     * merely brushed past.
     */
    landingAt(point) {
      const hit = sectorAt(point, angle);
      const faceY = WHEEL.thickness / 2;
      // a body resting on the face holds its pelvis most of a metre above the
      // paint, and it can come down anywhere inside the painted edge: both are
      // part of the face, so both count as a landing on it
      const onFace = Math.abs(hit.height - faceY) <= 0.75 && hit.radius <= WHEEL.radius - 0.05;
      return { ...hit, onFace };
    },
    /** spins forever, at a speed a phone can read the numbers at */
    get angle() {
      return angle;
    },
    /** which painted sector is passing the pointer side right now */
    get index() {
      return Math.floor(angle / SECTOR_ANGLE) % SECTORS.length;
    },
    update(dt) {
      // once a landing is locked the wheel runs down instead of stopping dead:
      // the sector that paid has to be readable the moment it is highlighted
      if (spinStop > 0) {
        spinStop = Math.max(0, spinStop - dt);
        spinScale = spinStop / SPIN_DOWN;
      }
      angle = (angle + WHEEL.spin * spinScale * dt) % (Math.PI * 2);
      body.setNextKinematicRotation(poseAt(angle));
      return angle;
    },

    /**
     * Freeze the wheel the instant a landing is registered. The sector is read
     * from the contact itself, so the face must stop on the wedge that was hit:
     * a run-down would keep the paint moving under the body after the result was
     * decided, and the number under the flyer would no longer be the prize. The
     * win highlight keeps the paying wedge readable while the card counts.
     */
    stopSpin() {
      spinStop = 0;
      spinScale = 0;
    },

    get spinning() {
      return spinScale > 0.001;
    },
    /** the sector under a world point, in the wheel's turning frame */
    sectorAt(point) {
      return sectorAt(point, angle);
    },
    /** the sector a world point would be over at the top of the wheel */
    tilt: WHEEL.tilt,
  };

  return {
    statics,
    props: [],
    shops: [],
    water: { yTop: -60, pos: { x: 0, y: -70, z: 0 }, half: { x: 1, y: 1, z: 1 } },
    bounds: { xMin: DAILY_GROUND.xMin, xMax: DAILY_GROUND.xMax, zHalf: DAILY_GROUND.zMax },
    wheel,
    reset() {
      // nothing in the arena can be broken, so a reset only rewinds the wheel
      // and sets it turning again, in case the last run froze it on a landing
      angle = 0;
      spinStop = 0;
      spinScale = 1;
      body.setRotation(poseAt(0), true);
    },
    snapshot() {
      return { props: [] };
    },
  };
}

/* ------------------------------------------------------------------- visuals */

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
const neon = (color) => new THREE.MeshBasicMaterial({ color });

/**
 * The painted half. Everything with a collider is drawn from the same table the
 * solver used; the wheel is drawn from the same quaternion the body carries. One
 * group, added to the scene once, with the wheel group kept live on `level.wheel`.
 */
export function buildDailyScene(scene, level) {
  const root = new THREE.Group();
  root.name = 'daily-arena';
  // the venue is its own room: a deep purple night, and a fog band short enough
  // to give the far wall depth without washing out the wheel
  scene.background = new THREE.Color(0x0a0712);
  scene.fog = new THREE.Fog(0x0d0918, 55, 150);

  /* the floor */
  const floorX = DAILY_GROUND.xMax - DAILY_GROUND.xMin;
  const floorZ = DAILY_GROUND.zMax - DAILY_GROUND.zMin;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(floorX, floorZ, 1, 1),
    new THREE.MeshLambertMaterial({ map: paintFloor() })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((DAILY_GROUND.xMin + DAILY_GROUND.xMax) / 2, 0.01, 0);
  floor.receiveShadow = true;
  root.add(floor);

  /* the walls, drawn exactly where the colliders are */
  const wallCap = neon(0x2f8f74);
  const wallCapPink = neon(0xff4d8d);
  for (const s of dailyColliders()) {
    if (s.hide) continue; // the out-of-bounds cage is felt, never seen
    if (s.pos.y + s.half.y < 0.1) continue; // the floor slab is the painted floor
    const box = new THREE.Mesh(new THREE.BoxGeometry(s.half.x * 2, s.half.y * 2, s.half.z * 2), lambert(s.color || 0x2b3543));
    box.position.set(s.pos.x, s.pos.y, s.pos.z);
    box.castShadow = true;
    box.receiveShadow = true;
    root.add(box);
    // a neon rule along the top edge of anything tall, so the room reads at a glance
    if (s.half.y > 0.9) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(s.half.x * 2 + 0.04, 0.1, s.half.z * 2 + 0.04), s.pos.x > 2 ? wallCapPink : wallCap);
      cap.position.set(s.pos.x, s.pos.y + s.half.y, s.pos.z);
      root.add(cap);
    }
  }

  /* the drum the wheel is mounted on, with a lit collar round its top */
  const drumR = WHEEL.radius + 0.16;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(drumR, drumR * 1.04, 1.2, 44), lambert(0x333d4c));
  drum.position.set(WHEEL.x, 0.6, 0);
  drum.castShadow = true;
  drum.receiveShadow = true;
  root.add(drum);
  // panel lines, so a drum this wide reads as built, not as a solid slab
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.06, 0.1), lambert(0x28313d));
    rib.position.set(WHEEL.x + Math.cos(a) * (drumR - 0.05), 0.62, Math.sin(a) * (drumR - 0.05));
    rib.rotation.y = -a;
    root.add(rib);
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(drumR - 0.02, 0.09, 6, 44), neon(0xff4d8d));
  collar.rotation.x = Math.PI / 2;
  collar.position.set(WHEEL.x, 1.18, 0);
  root.add(collar);
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(drumR * 1.08, drumR * 1.12, 0.22, 44), lambert(0x3c4756));
  skirt.position.set(WHEEL.x, 0.11, 0);
  skirt.receiveShadow = true;
  root.add(skirt);

  /* the banner on the backstop: above the top of the wheel, so the name of the
     attraction is never hidden behind the thing it advertises */
  const bannerY = 11.05;
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 1.52), new THREE.MeshBasicMaterial({ map: paintBanner(), transparent: false }));
  // clear of the frame, so the two never fight for the same plane
  banner.position.set(DAILY.backstop.x - 0.74, bannerY, 0);
  banner.rotation.y = -Math.PI / 2;
  root.add(banner);
  const bannerFrame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.9, 12.9), lambert(0x120a20));
  bannerFrame.position.set(DAILY.backstop.x - 0.6, bannerY, 0);
  root.add(bannerFrame);

  /* ------------------------------------------------ the carnival dressing */
  /*
   * The room is a big top seen from the inside: striped canvas walls, a sloping
   * canopy, a crowd on the tiers above the low walls, bunting and bulbs strung
   * across the lane, and painted posters between the lamps. Every piece is a
   * lamp-lit mesh or a shared instanced mesh - no new textures per frame, no
   * lights that cost a shadow map - so the venue looks built and still runs on
   * a phone. Nothing here has a collider, so none of it can change a shot.
   */
  const lane = DAILY.lane;
  const laneLen = lane.to - lane.from;
  const laneMid = (lane.to + lane.from) / 2;

  // the canvas walls: two painted planes on the inside faces of the low walls
  const wallTex = paintWallPanel();
  wallTex.wrapS = THREE.RepeatWrapping;
  wallTex.repeat.set(5, 1);
  const wallMat = new THREE.MeshLambertMaterial({
    map: wallTex,
    emissive: 0x1a1024,
    emissiveIntensity: 0.55,
  });
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(laneLen - 0.4, DAILY.wallHeight - 0.16), wallMat);
    panel.position.set(laneMid, (DAILY.wallHeight - 0.16) / 2 + 0.08, side * (lane.halfWidth - 0.21));
    panel.rotation.y = side > 0 ? Math.PI : 0;
    panel.receiveShadow = true;
    root.add(panel);
    // a cream wainscot along the foot, so the wall has a base and not a seam
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(laneLen, 0.5, 0.06), lambert(0x2b2038));
    skirt.position.set(laneMid, 0.25, side * (lane.halfWidth - 0.19));
    root.add(skirt);
  }

  // posters: three a side, advertising the prizes in the game's own artwork
  const posterTex = [paintPoster(0), paintPoster(1), paintPoster(2)];
  // the first three fifths of the lane: the wall beside the wheel is left plain
  // so nothing is painted behind the thing the shot is aimed at
  const posterAt = [0.12, 0.34, 0.56].map((t) => lane.from + laneLen * t);
  for (const side of [-1, 1]) {
    posterAt.forEach((x, i) => {
      const poster = new THREE.Mesh(
        new THREE.PlaneGeometry(2.9, 1.9),
        new THREE.MeshBasicMaterial({ map: posterTex[i] })
      );
      poster.position.set(x, 1.62, side * (lane.halfWidth - 0.24));
      poster.rotation.y = side > 0 ? Math.PI : 0;
      root.add(poster);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(3.12, 2.1, 0.05), lambert(0x120a1c));
      frame.position.set(x, 1.62, side * (lane.halfWidth - 0.2));
      root.add(frame);
      // a bulb over each poster, so the wall is lit where the eye lands
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), neon(0xffe6b8));
      lamp.position.set(x, 2.78, side * (lane.halfWidth - 0.24));
      root.add(lamp);
    });
  }

  // the tiers above the walls: a dark stand, a raised back step and a crowd
  // that never leaves. The step is real geometry under the back row, so no fan
  // floats above the stand.
  const standFrom = lane.from + 1.2;
  const standTo = lane.to - 1.2;
  const standLen = standTo - standFrom;
  const standX = (standFrom + standTo) / 2;
  const standRows = 2;
  const standTop = DAILY.wallHeight + 0.62 + 0.75;
  const stepH = 0.58;
  for (const side of [-1, 1]) {
    const tier = new THREE.Mesh(
      new THREE.BoxGeometry(standLen, 1.5, 2.1),
      lambert(0x241a33)
    );
    tier.position.set(standX, DAILY.wallHeight + 0.62, side * (lane.halfWidth + 1.35));
    tier.receiveShadow = true;
    root.add(tier);
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(standLen, stepH, 0.62),
      lambert(0x2d2140)
    );
    step.position.set(standX, standTop + stepH / 2, side * (lane.halfWidth + 1.34));
    step.receiveShadow = true;
    root.add(step);
    // a rail along the front of the stand, catching the pink wash
    const rail = new THREE.Mesh(new THREE.BoxGeometry(standLen, 0.07, 0.07), neon(side > 0 ? 0xff4d8d : 0x24e7ff));
    rail.position.set(standX, DAILY.wallHeight + 1.4, side * (lane.halfWidth + 0.32));
    root.add(rail);
  }

  // the crowd: bodies, heads and waving arms, one instanced mesh each. Every
  // fan is stored once in `crowd` and posed in poseCrowd(), so the whole stand
  // moves from a single loop with no per-fan objects.
  const CROWD_PER_ROW = 56;
  const crowdTotal = CROWD_PER_ROW * standRows * 2;
  const bodyMesh = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.15, 0.3, 3, 6),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    crowdTotal
  );
  const headMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.135, 8, 6),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    crowdTotal
  );
  const armGeo = new THREE.BoxGeometry(0.075, 0.3, 0.075);
  armGeo.translate(0, -0.15, 0);
  const armMesh = new THREE.InstancedMesh(
    armGeo,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    crowdTotal * 2
  );
  for (const mesh of [bodyMesh, headMesh, armMesh]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
  }
  const crowdColours = [0xff4d8d, 0x24e7ff, 0x7df0c6, 0xffd166, 0xc084fc, 0xff8a5c, 0x9fb0c2];
  const skinColours = [0xf1c9a5, 0xe0ac82, 0xc68863, 0x8d5a3c, 0xf5d6b8, 0x6b4226];
  const crowdDummy = new THREE.Object3D();
  const crowd = [];
  let ci = 0;
  for (const side of [-1, 1]) {
    for (let row = 0; row < standRows; row += 1) {
      for (let i = 0; i < CROWD_PER_ROW; i += 1) {
        const t = (i + 0.5) / CROWD_PER_ROW;
        const x = standFrom + 1.1 + t * (standLen - 2.2) + (row ? 0.28 : 0);
        const z = side * (lane.halfWidth + 0.72 + row * 0.62);
        const scaleY = 0.92 + ((i * 7) % 5) * 0.03;
        const floorY = standTop + (row ? stepH : 0);
        const baseY = floorY + 0.3 * scaleY;
        const colour = new THREE.Color(crowdColours[(i + row * 3 + (side > 0 ? 2 : 0)) % crowdColours.length]);
        const skin = new THREE.Color(skinColours[(i * 3 + row + (side > 0 ? 2 : 0)) % skinColours.length]);
        crowd.push({
          x, z, baseY, side, row, scaleY,
          phase: i * 1.37 + row * 2.1 + (side > 0 ? 0.9 : 0),
          speed: 1.35 + ((i * 13) % 7) * 0.11,
          wave: i % 4 === 0 ? 1 : i % 3 === 0 ? 0.55 : 0.25,
        });
        bodyMesh.setColorAt(ci, colour);
        headMesh.setColorAt(ci, skin);
        armMesh.setColorAt(ci * 2, colour);
        armMesh.setColorAt(ci * 2 + 1, colour);
        ci += 1;
      }
    }
  }
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
  if (armMesh.instanceColor) armMesh.instanceColor.needsUpdate = true;

  function poseCrowd(time, cheer, ripple) {
    for (let i = 0; i < crowd.length; i += 1) {
      const f = crowd[i];
      const t = time * f.speed + f.phase;
      const idleBob = 0.035 * Math.sin(t * 1.7) + 0.015 * Math.sin(t * 2.9 + 1.3);
      const rippleWave = ripple * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 9 - f.x * 0.5)));
      const hop = Math.abs(Math.sin(time * (4.2 + cheer * 2.6) + f.phase));
      const jump = (0.04 + cheer * 0.55 + rippleWave * 0.28) * hop * (0.55 + f.wave * 0.45);
      const y = f.baseY + idleBob + jump;
      const sway = (0.05 + cheer * 0.12) * Math.sin(time * (1.6 + cheer * 1.8) + f.phase * 1.4);
      const lean = (0.03 + cheer * 0.08) * Math.sin(time * 2.1 + f.phase);
      crowdDummy.position.set(f.x, y, f.z);
      crowdDummy.rotation.set(lean, f.side > 0 ? Math.PI : 0, sway);
      crowdDummy.scale.set(1, f.scaleY, 1);
      crowdDummy.updateMatrix();
      bodyMesh.setMatrixAt(i, crowdDummy.matrix);
      crowdDummy.position.set(f.x, y + 0.45 * f.scaleY, f.z);
      crowdDummy.rotation.set(lean * 0.6, f.side > 0 ? Math.PI : 0, sway * 0.7);
      crowdDummy.scale.set(1, 1, 1);
      crowdDummy.updateMatrix();
      headMesh.setMatrixAt(i, crowdDummy.matrix);
      const raise = Math.min(2.75,
        0.22 + 0.12 * Math.sin(t * 1.9)
        + f.wave * (0.25 + 0.3 * Math.sin(time * 2.6 + f.phase * 1.7))
        + cheer * (1.9 + 0.3 * Math.sin(time * 7.5 + f.phase))
        + rippleWave * 1.1);
      const swing = (0.12 + cheer * 0.35 + rippleWave * 0.2) * Math.sin(time * (5.5 + cheer * 2.5) + f.phase * 1.3);
      const shoulderY = y + 0.16 * f.scaleY;
      crowdDummy.position.set(f.x - 0.17, shoulderY, f.z);
      crowdDummy.rotation.set(0, 0, -raise + swing);
      crowdDummy.scale.set(1, 1, 1);
      crowdDummy.updateMatrix();
      armMesh.setMatrixAt(i * 2, crowdDummy.matrix);
      crowdDummy.position.set(f.x + 0.17, shoulderY, f.z);
      crowdDummy.rotation.set(0, 0, raise + swing);
      crowdDummy.updateMatrix();
      armMesh.setMatrixAt(i * 2 + 1, crowdDummy.matrix);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    armMesh.instanceMatrix.needsUpdate = true;
  }
  poseCrowd(0, 0, 0);
  root.add(bodyMesh, headMesh, armMesh);

  // the canopy: two striped wings meeting at a ridge, the inside of the tent
  const canopyTex = paintCanopy();
  canopyTex.wrapS = THREE.RepeatWrapping;
  canopyTex.repeat.set(7, 1);
  // the dark canvas overhead: one unlit sheet, high above every arc, with the
  // lamp shades hanging under it. Flat, so it never fills the view with a slab.
  const canopyMat = new THREE.MeshBasicMaterial({ map: canopyTex, side: THREE.DoubleSide });
  // the roof covers the whole room and then some: from ten metres behind the
  // sling to eight past the backstop, five metres wider than the walls on each
  // side. Nothing the player can aim at is under an open seam (SECTION 15).
  const roofY = DAILY_ROOF.y;
  const roofLen = DAILY_ROOF.to - DAILY_ROOF.from;
  const roofWide = DAILY_ROOF.zHalf * 2;
  const roofMid = (DAILY_ROOF.to + DAILY_ROOF.from) / 2;
  canopyTex.repeat.set(Math.max(7, Math.round(roofLen / 8)), 1);
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(roofLen, 0.1, roofWide), canopyMat);
  ceiling.position.set(roofMid, roofY, 0);
  ceiling.name = 'daily-canopy';
  root.add(ceiling);
  // the valance: the canvas hangs at the four edges, so the roof meets the air
  // with a soft hem instead of a hard floating line, and the seam over the walls
  // is never in view
  {
    const hem = new THREE.BoxGeometry(roofLen, DAILY_ROOF.valance, 0.12);
    const hemSide = new THREE.BoxGeometry(0.12, DAILY_ROOF.valance, roofWide);
    const hemY = roofY - DAILY_ROOF.valance / 2;
    for (const z of [-DAILY_ROOF.zHalf, DAILY_ROOF.zHalf]) {
      const strip = new THREE.Mesh(hem, canopyMat);
      strip.position.set(roofMid, hemY, z);
      root.add(strip);
    }
    for (const x of [DAILY_ROOF.from, DAILY_ROOF.to]) {
      const strip = new THREE.Mesh(hemSide, canopyMat);
      strip.position.set(x, hemY, 0);
      root.add(strip);
    }
  }
  // three shallow shades over the lane, so the top of the frame has light and
  // not a void. They stop short of the wheel, where the banner hangs.
  for (const lx of [lane.from + 4, lane.from + laneLen * 0.32, lane.from + laneLen * 0.66]) {
    const shade = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.5, 18, 1, true), lambert(0x2a1f38));
    shade.position.set(lx, roofY - 0.55, 0);
    root.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), neon(0xfff0c8));
    bulb.position.set(lx, roofY - 0.82, 0);
    root.add(bulb);
  }

  // bunting and bulbs, slung wall to wall: three strings of flags and four of light
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.16, 0, 0,
    0.16, 0, 0,
    0, -0.42, 0,
  ], 3));
  flagGeo.computeVertexNormals();
  const STRINGS = 3;
  const FLAGS = 16;
  const flags = new THREE.InstancedMesh(
    flagGeo,
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff }),
    STRINGS * FLAGS
  );
  const buntAt = [0.16, 0.38, 0.6].map((t) => lane.from + laneLen * t);
  const flagColours = [0xff4d8d, 0xffd166, 0x7df0c6, 0x24e7ff, 0xc084fc];
  const wireMat = new THREE.LineBasicMaterial({ color: 0x5a4570, transparent: true, opacity: 0.85 });
  let fi = 0;
  for (let s = 0; s < STRINGS; s += 1) {
    const x = buntAt[s];
    const topY = DAILY.wallHeight + 2.05;
    const sag = 1.05;
    const rope = [];
    for (let i = 0; i <= FLAGS; i += 1) {
      const t = i / FLAGS;
      rope.push(new THREE.Vector3(x, topY - sag * (1 - Math.pow(2 * t - 1, 2)), -lane.halfWidth + t * lane.halfWidth * 2));
    }
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rope), wireMat));
    for (let i = 0; i < FLAGS; i += 1) {
      const t = (i + 0.5) / FLAGS;
      const z = -lane.halfWidth + t * lane.halfWidth * 2;
      const y = topY - sag * (1 - Math.pow(2 * t - 1, 2));
      crowdDummy.position.set(x, y, z);
      // the flag hangs in the plane of its rope, so a player looking down the
      // lane sees a flag and not the edge of one
      crowdDummy.rotation.set(0, Math.PI / 2, 0);
      crowdDummy.scale.set(1, 1, 1);
      crowdDummy.updateMatrix();
      flags.setMatrixAt(fi, crowdDummy.matrix);
      flags.setColorAt(fi, new THREE.Color(flagColours[(i + s) % flagColours.length]));
      fi += 1;
    }
  }
  flags.instanceMatrix.needsUpdate = true;
  if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
  root.add(flags);

  // the bulbs: warm points hanging from the same sag, the main line of light
  const BULB_STRINGS = 4;
  const BULBS = 14;
  const stringBulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.062, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xffe3ae }),
    BULB_STRINGS * BULBS
  );
  const bulbAt = [0.1, 0.27, 0.44, 0.61].map((t) => lane.from + laneLen * t);
  let bi = 0;
  for (let s = 0; s < BULB_STRINGS; s += 1) {
    const x = bulbAt[s];
    const topY = DAILY.wallHeight + 2.75;
    const sag = 1.15;
    const cable = [];
    for (let i = 0; i <= BULBS; i += 1) {
      const t = i / BULBS;
      cable.push(new THREE.Vector3(x, topY - sag * (1 - Math.pow(2 * t - 1, 2)), -lane.halfWidth + t * lane.halfWidth * 2));
    }
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cable), wireMat));
    for (let i = 0; i < BULBS; i += 1) {
      const t = (i + 0.5) / BULBS;
      const z = -lane.halfWidth + t * lane.halfWidth * 2;
      const y = topY - sag * (1 - Math.pow(2 * t - 1, 2));
      crowdDummy.position.set(x, y, z);
      crowdDummy.scale.setScalar(1);
      crowdDummy.updateMatrix();
      stringBulbs.setMatrixAt(bi, crowdDummy.matrix);
      bi += 1;
    }
  }
  stringBulbs.instanceMatrix.needsUpdate = true;
  root.add(stringBulbs);

  /* ---------------------------------------------------------------- the wheel */
  const wheelRoot = new THREE.Group();
  wheelRoot.position.set(WHEEL.x, WHEEL.y, WHEEL.z);
  root.add(wheelRoot);

  // the face: one cylinder, three materials — painted top, steel rim, dark back
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(WHEEL.radius, WHEEL.radius, WHEEL.thickness, 64),
    [
      lambert(0x3c4756),
      new THREE.MeshBasicMaterial({ map: paintWheelFace() }),
      lambert(0x161b23),
    ]
  );
  disc.castShadow = true;
  disc.receiveShadow = true;
  wheelRoot.add(disc);

  // the raised separators, standing on the painted rules
  const sepPool = [];
  const sepMat = lambert(0xf5f8fb);
  const sepGlow = neon(0xff4d8d);
  for (let i = 0; i < SECTORS.length; i += 1) {
    const a = i * SECTOR_ANGLE;
    const from = 0.62;
    const to = WHEEL.radius - 0.02;
    const len = to - from;
    const sep = new THREE.Mesh(new THREE.BoxGeometry(len, 0.26, 0.07), sepMat);
    sep.position.set(Math.cos(a) * (from + len / 2), WHEEL.thickness / 2 + 0.13, Math.sin(a) * (from + len / 2));
    sep.rotation.y = -a;
    sep.castShadow = true;
    wheelRoot.add(sep);
    sepPool.push(sep);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.075), sepGlow);
    strip.position.set(sep.position.x, sep.position.y + 0.14, sep.position.z);
    strip.rotation.y = -a;
    wheelRoot.add(strip);
  }

  // the outer ring: a neon torus and a ring of bulbs on it
  const ring = new THREE.Mesh(new THREE.TorusGeometry(WHEEL.radius + 0.06, 0.12, 8, 56), neon(0xff4d8d));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = WHEEL.thickness / 2 + 0.18;
  wheelRoot.add(ring);

  const bulbCount = 28;
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.1, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xfff2c4 }),
    bulbCount
  );
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < bulbCount; i += 1) {
    const a = (i / bulbCount) * Math.PI * 2;
    m4.makeTranslation(Math.cos(a) * (WHEEL.radius + 0.06), WHEEL.thickness / 2 + 0.18, Math.sin(a) * (WHEEL.radius + 0.06));
    bulbs.setMatrixAt(i, m4);
  }
  bulbs.instanceMatrix.needsUpdate = true;
  wheelRoot.add(bulbs);
  // the one material the rim lights breathe through
  const bulbsMat = bulbs.material;

  /* the jackpot: gold everywhere the other sectors have colour. A lit halo over
     the wedge, a drift of sparks rising off it and a run of gold bulbs along its
     arc, all parented to the wheel so the dressing is welded to the sector it
     advertises and turns with it. */
  const jackpotIndex = Math.max(0, SECTORS.findIndex((s) => s.jackpot));
  const jackpotMid = paintedAngle(jackpotIndex);
  const jackpotGroup = new THREE.Group();
  // The gold hoop stands near the rim, not over the middle of its wedge: the
  // payout is printed at half the radius now, and a hoop at 0.6 covered the
  // last digits of the jackpot.
  jackpotGroup.position.set(
    Math.cos(jackpotMid) * WHEEL.radius * 0.9,
    WHEEL.thickness / 2 + 0.03,
    Math.sin(jackpotMid) * WHEEL.radius * 0.9
  );
  wheelRoot.add(jackpotGroup);

  // a hoop standing over the wedge: it faces the sling, so the gold is marked
  // from the aim angle, not just from above
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.085, 8, 30), neon(0xffd24a));
  haloRing.position.y = 1.18;
  jackpotGroup.add(haloRing);

  // and a soft gold glow inside it, a sprite so it turns to face the camera
  const haloGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTexture(),
      color: 0xffd479,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  haloGlow.scale.set(2.7, 2.7, 1);
  haloGlow.position.y = 1.5;
  jackpotGroup.add(haloGlow);

  // a soft gold light that turns with the sector: the only lamp on the wheel
  const jackpotLight = new THREE.PointLight(0xffb52e, 3.2, 4.2, 2);
  jackpotLight.position.y = 1.1;
  jackpotGroup.add(jackpotLight);

  // sparks: sixteen little shards, looping up off the gold
  const SPARKS = 16;
  const sparkMesh = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(0.085, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff3c9 }),
    SPARKS
  );
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkMesh.frustumCulled = false;
  jackpotGroup.add(sparkMesh);
  const sparkPhase = [];
  for (let i = 0; i < SPARKS; i += 1) sparkPhase.push(Math.random());

  // gold bulbs over the jackpot's share of the rim
  const GOLD_BULBS = 12;
  const goldBulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.115, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8 }),
    GOLD_BULBS
  );
  const goldM = new THREE.Matrix4();
  const jackpotHalf = SECTOR_ANGLE / 2;
  for (let i = 0; i < GOLD_BULBS; i += 1) {
    const t = GOLD_BULBS === 1 ? 0.5 : i / (GOLD_BULBS - 1);
    const a = jackpotMid - jackpotHalf * 0.92 + t * jackpotHalf * 1.84;
    goldM.makeTranslation(
      Math.cos(a) * (WHEEL.radius + 0.06),
      WHEEL.thickness / 2 + 0.18,
      Math.sin(a) * (WHEEL.radius + 0.06)
    );
    goldBulbs.setMatrixAt(i, goldM);
  }
  goldBulbs.instanceMatrix.needsUpdate = true;
  wheelRoot.add(goldBulbs);

  /* the aiming indicator: a wash over the wedge a release would pay, and a ring
     where the body would come down. Both are driven by predictLanding, so what
     the player is shown is the same maths the shot is fired on. */
  const aimWash = new THREE.Mesh(
    sectorFanGeometry(WHEEL.radius * 0.94, SECTOR_ANGLE),
    new THREE.MeshBasicMaterial({
      color: 0xfff0b8,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  aimWash.position.y = WHEEL.thickness / 2 + 0.035;
  aimWash.visible = false;
  wheelRoot.add(aimWash);

  // a bright arc along the rim of the same wedge, so the forecast reads at a
  // glance even where the paint underneath is already bright
  const aimArc = new THREE.Mesh(
    sectorFanGeometry(WHEEL.radius * 1.0, SECTOR_ANGLE, 12),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  aimArc.geometry = (() => {
    const geo = sectorFanGeometry(WHEEL.radius * 1.0, SECTOR_ANGLE, 12);
    // keep only the outer band
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 1e-4) continue;
      const k = (WHEEL.radius * 0.93) / r;
      pos.setX(i, x * k);
      pos.setZ(i, z * k);
    }
    return geo;
  })();
  aimArc.position.y = WHEEL.thickness / 2 + 0.05;
  aimArc.visible = false;
  wheelRoot.add(aimArc);

  const aimRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.075, 8, 32), neon(0xffffff));
  aimRing.visible = false;
  root.add(aimRing);
  // the winning wedge keeps a light on it after the fact: the same fan, held and
  // pulsing, so the player can see exactly which slice their body paid for
  let winGlow = false;
  let winGold = false;

  // the hub and the axle: the axle runs right through the plinth, so the wheel
  // is visibly mounted on something, not floating
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 24), lambert(0xffd166, { emissive: 0x5a3a00, emissiveIntensity: 0.5 }));
  hub.position.y = WHEEL.thickness / 2 + 0.14;
  wheelRoot.add(hub);
  const hubCap = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.42, 20), lambert(0xfff0c4, { emissive: 0x6a4a00 }));
  hubCap.position.y = WHEEL.thickness / 2 + 0.56;
  wheelRoot.add(hubCap);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, WHEEL.y + 0.6, 14), lambert(0xb9c1c8));
  axle.position.set(WHEEL.x, (WHEEL.y + 0.6) / 2, WHEEL.z);
  root.add(axle); // world space: it does not turn with the wheel

  /* the lights: a soft room fill, then two coloured washes and one warm spot.
     No shadow maps on any of them - the arena reads on emissive edges and paint,
     which is what keeps it cheap on a phone. */
  // the fill: a low warm wash, so the canvas and the crowd are not black shapes
  root.add(new THREE.AmbientLight(0xffd9b0, 0.55));
  // two warm lights over the lane, where the flight is watched. They are
  // invisible fills: the old floating shade and bulb meshes hung in mid-air
  // in front of the banner, so the light stays and the loose geometry goes.
  for (const lx of [lane.from + laneLen * 0.32, lane.from + laneLen * 0.66]) {
    const lamp = new THREE.PointLight(0xffd9a0, 30, 36, 2);
    lamp.position.set(lx, 7.4, 0);
    root.add(lamp);
  }
  const magenta = new THREE.PointLight(0xff4d8d, 26, 26, 2);
  magenta.position.set(WHEEL.x - 3.4, 5.6, -4.2);
  root.add(magenta);
  const cyan = new THREE.PointLight(0x24e7ff, 20, 24, 2);
  cyan.position.set(WHEEL.x - 3.6, 4.2, 4.6);
  root.add(cyan);
  const spot = new THREE.SpotLight(0xfff2d8, 40, 26, 0.72, 0.55, 1.6);
  spot.position.set(WHEEL.x - 1.2, 10.4, 0);
  spot.target.position.set(WHEEL.x, 2.2, 0);
  root.add(spot);
  root.add(spot.target);

  scene.add(root);

  // set by celebrate(): a timestamp in the sync clock, not a wall clock, so the
  // flare is drawn on the same frame the card comes up
  let jackpotFlare = 0;
  let lastSyncTime = -1;
  let crowdCheerStart = 0;
  let crowdCheerUntil = 0;
  let crowdCheerPower = 0;
  let crowdRippleStart = 0;
  let crowdRippleUntil = 0;
  let crowdRipplePower = 0;
  let crowdCheerNow = 0;
  let crowdRippleNow = 0;

  const sparkDummy = new THREE.Object3D();
  const sparkPos = new THREE.Vector3();
  const sparkEuler = new THREE.Euler();

  const live = {
    root,
    wheelRoot,
    bulbs,
    bulbsMat: bulbs.material,
    ring,
    strips: sepGlow,
    /**
     * Paint the forecast: the wedge a release would pay, and a ring where the
     * body would first touch the face. Nothing to show for a shot that would
     * fall short, because there is nothing on the wheel to point at.
     */
    showAim(pred) {
      if (!pred || !pred.hit) {
        aimWash.visible = false;
        aimArc.visible = false;
        aimRing.visible = false;
        return;
      }
      aimWash.visible = true;
      aimArc.visible = true;
      // the wash is a fan drawn from angle 0, and painted wedge i starts
      // PAINT_TURN + i sectors round the disc
      aimWash.rotation.y = -(pred.index * SECTOR_ANGLE + PAINT_TURN);
      aimArc.rotation.y = aimWash.rotation.y;
      aimRing.visible = true;
      aimRing.position.copy(pred.point);
      aimRing.quaternion.setFromUnitVectors(FACE_AXIS, FACE_NORMAL);
      aimRing.scale.setScalar(1);
    },

    hideAim() {
      if (winGlow) return; // a lit win stays lit until it is cleared
      aimWash.visible = false;
      aimArc.visible = false;
      aimRing.visible = false;
    },

    /**
     * Light the wedge that paid. Held (not a blink) so the moment the card is
     * read, the wheel still shows where the body came down; gold on the jackpot.
     */
    highlight(index, tier = 'small') {
      if (!Number.isFinite(index) || index < 0) return this.clearHighlight();
      winGlow = true;
      winGold = tier === 'jackpot';
      aimWash.visible = true;
      aimArc.visible = true;
      aimRing.visible = false;
      aimWash.rotation.y = -(index * SECTOR_ANGLE + PAINT_TURN);
      aimArc.rotation.y = aimWash.rotation.y;
      aimWash.material.color.setHex(winGold ? 0xffc94d : 0xfff8dc);
      aimArc.material.color.setHex(winGold ? 0xffe08a : 0xffffff);
      aimWash.material.opacity = winGold ? 0.72 : 0.56;
      aimArc.material.opacity = winGold ? 1 : 0.92;
    },

    clearHighlight() {
      winGlow = false;
      winGold = false;
      aimWash.visible = false;
      aimArc.visible = false;
    },

    /** what the lit wedge is doing, for tests and for tuning the dressing */
    highlightState() {
      return {
        lit: winGlow,
        gold: winGold,
        wash: aimWash.visible,
        arc: aimArc.visible,
        washOpacity: Number(aimWash.material.opacity.toFixed(3)),
        arcOpacity: Number(aimArc.material.opacity.toFixed(3)),
        angle: Number(aimWash.rotation.y.toFixed(4)),
      };
    },

    /** light the jackpot up and send the stands into a cheer */
    celebrate(tier) {
      const now = Math.max(0, lastSyncTime);
      const dur = tier === 'jackpot' ? 2.4 : tier === 'big' ? 1.8 : 1.2;
      crowdCheerStart = now;
      crowdCheerUntil = now + dur;
      crowdCheerPower = tier === 'jackpot' ? 1 : tier === 'big' ? 0.75 : 0.5;
      if (tier === 'jackpot') jackpotFlare = now + 1.6;
    },

    /** a quick ripple through the stands: launch, wheel hit or a miss */
    react(kind = 'hit') {
      const now = Math.max(0, lastSyncTime);
      const dur = kind === 'hit' ? 1.0 : kind === 'launch' ? 0.8 : 0.6;
      crowdRippleStart = now;
      crowdRippleUntil = now + dur;
      crowdRipplePower = kind === 'hit' ? 0.85 : kind === 'launch' ? 0.55 : 0.2;
    },

    /** what the stands are doing, for tests and for tuning the dressing */
    crowdState() {
      return {
        count: crowd.length,
        arms: crowd.length * 2,
        cheer: Number(crowdCheerNow.toFixed(3)),
        ripple: Number(crowdRippleNow.toFixed(3)),
      };
    },

    /** keep the painted wheel on the body's pose, and breathe the bulbs */
    sync(time) {
      lastSyncTime = time;
      const cheerSince = time - crowdCheerStart;
      const cheerLeft = crowdCheerUntil - time;
      crowdCheerNow = (cheerSince >= 0 && cheerLeft > 0)
        ? crowdCheerPower * Math.min(1, cheerSince / 0.12) * Math.min(1, cheerLeft / 0.5)
        : 0;
      const rippleSince = time - crowdRippleStart;
      const rippleLeft = crowdRippleUntil - time;
      crowdRippleNow = (rippleSince >= 0 && rippleLeft > 0)
        ? crowdRipplePower * Math.min(1, rippleSince / 0.1) * Math.min(1, rippleLeft / 0.35)
        : 0;
      poseCrowd(time, crowdCheerNow, crowdRippleNow);
      // the jackpot's halo breathes and its sparks climb: the sector is alive
      // even when the wheel is between turns
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.6);
      // and it flares when the gold is what got landed on
      const flare = time < jackpotFlare ? Math.max(0, 1 - (jackpotFlare - time) / 1.6) : 0;
      haloRing.scale.setScalar(0.97 + pulse * 0.06 + flare * 0.22);
      haloGlow.material.opacity = Math.min(0.9, 0.18 + pulse * 0.08 + flare * 0.55);
      haloGlow.scale.setScalar(2.7 * (1 + pulse * 0.05 + flare * 0.4)).z = 1;
      jackpotLight.intensity = 2.6 + pulse * 1.8 + flare * 9;
      sparkDummy.quaternion.setFromEuler(sparkEuler.set(time * 1.7, time * 0.9, 0));
      for (let i = 0; i < sparkPhase.length; i += 1) {
        const t = (time * 0.55 + sparkPhase[i]) % 1;
        const spread = (i / sparkPhase.length) * Math.PI * 2;
        const r = 0.34 + (i % 4) * 0.3;
        sparkPos.set(Math.cos(spread) * r, 0.12 + t * 1.9, Math.sin(spread) * r);
        const pop = 0.35 + Math.sin(t * Math.PI) * 1.05;
        sparkDummy.scale.setScalar(pop * (0.75 + (i % 3) * 0.2));
        sparkDummy.position.copy(sparkPos);
        sparkDummy.updateMatrix();
        sparkMesh.setMatrixAt(i, sparkDummy.matrix);
      }
      sparkMesh.instanceMatrix.needsUpdate = true;
      if (!level || !level.wheel) return;
      const a = level.wheel.angle;
      wheelRoot.quaternion.setFromEuler(new THREE.Euler(0, 0, WHEEL.tilt));
      const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
      wheelRoot.quaternion.multiply(spin);
      // a slow chase of light around the rim, so the wheel is alive even stopped
      const lit = 0.5 + 0.5 * Math.sin(time * 3.2);
      bulbsMat.color.setRGB(1, 0.9 + lit * 0.09, 0.68 + lit * 0.3);
      if (winGlow) {
        // a slow swell rather than the aim's quick beat: this is the settle, not
        // a live forecast
        const swell = 0.5 + 0.5 * Math.sin(time * 3.1);
        aimWash.material.opacity = (winGold ? 0.64 : 0.48) + 0.18 * swell;
        aimArc.material.opacity = (winGold ? 0.86 : 0.8) + 0.14 * swell;
      } else if (aimWash.visible) {
        const beat = Math.sin(time * 6.5);
        aimWash.material.opacity = 0.3 + 0.12 * beat;
        aimArc.material.opacity = 0.5 + 0.3 * beat;
        aimRing.scale.setScalar(1 + 0.1 * beat);
      }
    },
  };
  return live;
}

/* --------------------------------------------------------------- celebration */

/**
 * A confetti cannon for the prize: one instanced mesh of little cards, thrown
 * once, drawn in a single call. No particles system, no per-chip objects.
 */
export function createConfetti(scene, { count = 96 } = {}) {
  const geo = new THREE.PlaneGeometry(0.17, 0.11);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const palette = [0xff4d8d, 0xffd166, 0x7df0c6, 0x24e7ff, 0xa3e635, 0xc084fc, 0xffffff];
  const chips = [];
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < count; i += 1) {
    mesh.setColorAt(i, new THREE.Color(palette[i % palette.length]));
    chips.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), spin: 0, rot: 0, life: 0 });
    mesh.setMatrixAt(i, zero);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.visible = false;
  scene.add(mesh);

  let live = 0;
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3(1, 1, 1);
  // this function's own scratch matrix: the one in buildDailyScene is local to
  // that function, and reaching for it here threw on every frame of the burst
  const m4 = new THREE.Matrix4();

  return {
    /** Throw a burst of confetti from a point. */
    burst(at, strength = 1) {
      live = 1;
      mesh.visible = true;
      for (let i = 0; i < chips.length; i += 1) {
        const c = chips[i];
        const a = Math.random() * Math.PI * 2;
        const up = 4.2 + Math.random() * 4.4 * strength;
        const out = 1.6 + Math.random() * 4.6 * strength;
        c.pos.set(at.x + Math.cos(a) * 0.5, at.y + 0.4, at.z + Math.sin(a) * 0.5);
        c.vel.set(Math.cos(a) * out - 1.2, up, Math.sin(a) * out);
        c.spin = 5 + Math.random() * 12;
        c.rot = Math.random() * Math.PI;
        c.life = 2.4 + Math.random() * 1.6;
      }
    },
    update(dt) {
      if (!live) return;
      let alive = 0;
      for (let i = 0; i < chips.length; i += 1) {
        const c = chips[i];
        if (c.life <= 0) {
          mesh.setMatrixAt(i, zero);
          continue;
        }
        alive += 1;
        c.life -= dt;
        c.vel.y -= 11 * dt;
        c.vel.multiplyScalar(1 - 1.6 * dt);
        c.pos.addScaledVector(c.vel, dt);
        c.rot += c.spin * dt;
        if (c.pos.y < 0.06) {
          c.pos.y = 0.06;
          c.vel.set(c.vel.x * 0.3, 0, c.vel.z * 0.3);
          c.spin *= 0.5;
        }
        euler.set(c.rot * 0.7, c.rot, c.rot * 0.4);
        q.setFromEuler(euler);
        m4.compose(c.pos, q, scale);
        mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (!alive) {
        live = 0;
        mesh.visible = false;
      }
    },
  };
}
