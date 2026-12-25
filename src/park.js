// LEVEL 2 — SUNNYVALE SPLASHWORLD. A water park built beside the same sling.
//
// The level uses the same shape as level.js (`statics`, `props`, `water`,
// `bounds`, `reset`, `snapshot`) so main.js can hand physics over to it without
// knowing anything about slides. Everything specific to the park — pools, the
// jets, the slides, the decor — is exported alongside for the scene builder.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { prepareProp } from './interactive.js';
import { prepareVehicle } from './vehicles.js';
import { makePavingTexture, makeSandTexture, makeGrassTexture, makeMottleTexture, reliefFrom } from './textures.js';
import { buildSky } from './city.js';
import { mergeColoredTree, mergeStatic, mergeStaticTree } from './merge.js';
import { CONFIG } from './config.js';
import { RIVER, riverAt, riverCurrent, riverPath, riverBoost, riverBounds, riverSpansInBand, riverSpansInColumn } from './river.js';
import { VENTS, VENT_CONFIG, ventPath, ventSample, ventMouth, ventById, createVentRide, ventSupportSpots } from './vents.js';

// The sling is the same one the street level uses: one origin, one aim envelope.
const CONFIG_LAUNCH_ORIGIN = CONFIG.launch.origin;
const CONFIG_LAUNCH_YAW = CONFIG.launch.yawRange;

const WORLD_GROUP = 0x00010007;
// No solid wall is thinner than the distance the body covers in one physics step,
// or a fast throw can step straight over it. 46 m/s at the fast 1/240 step is 19 cm.
const MIN_WALL_HALF = 0.15;
// How far above a pool's surface a body still counts as being in the water. One
// number for the buoyancy and for the controls, so the sling cannot decide you
// are dry while the water still has hold of you.
const WATER_BAND = 1.4;

// The single scrolling texture that makes water run down every flume.
let flowTexture = null;
let flumeMat = null;
let flumeFoamMat = null;
let flumeFoamTex = null;
let flowTime = null;
// and the rotating water inside the toilet bowl
let swirlTexture = null;
const swirlSheets = [];
// every water surface in the park, so it can ripple and scroll
const waterSurfaces = [];
// the drift of the second ripple layer on every water material
const waterDrifts = [];
// Phase 13 water polish: one merged outlet-foam mesh, one instanced blob-shadow
// mesh and one instanced contact-ripple mesh. All three are cheap single draws.
let outletFoamTex = null;
// Phase 10: the Kraken exit spray trail (a scrolling ribbon on the last turn of
// the flume that carries on across the landing pool from the true exit).
let krakenSprayMesh = null;
let krakenSprayTex = null;
// Phase 10: true only for ordinary Splash World free play. It adds the Kraken
// landing-pool exit steps, the ring and the pool bell post, and the exit spray
// trail. The other maps, Daily Launch and the Challenge Arena keep the park as
// it was (their callers never pass this).
let krakenExitOn = false;
let floatShadowMesh = null;
let contactRippleMesh = null;
const floatShadowSlots = [];
const contactRippleSlots = [];

// a kinematic body's next heading, for the things that turn while they float
const kinYawQuat = new THREE.Quaternion();
const kinYawAxis = new THREE.Vector3(0, 1, 0);
function setKinematicYaw(body, yaw) {
  kinYawQuat.setFromAxisAngle(kinYawAxis, yaw);
  body.setNextKinematicRotation({ x: kinYawQuat.x, y: kinYawQuat.y, z: kinYawQuat.z, w: kinYawQuat.w });
}

/** Cumulative arc lengths along a flume, so a rider can be placed by distance. */
function slideIndex(st) {
  const pts = st.chute.ride.pts;
  st.segs = [];
  let acc = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    st.segs.push({ a, b, a0: acc, len: len || 0.001 });
    acc += len;
  }
  st.total = acc || 1;
}

/** Position and downhill tangent `s` metres along the chute. */
function slideSample(st, s) {
  let seg = st.segs[st.segs.length - 1];
  for (const g of st.segs) {
    if (s <= g.a0 + g.len) {
      seg = g;
      break;
    }
  }
  const k = Math.max(0, Math.min(1, (s - seg.a0) / seg.len));
  const dx = seg.b.x - seg.a.x;
  const dy = seg.b.y - seg.a.y;
  const dz = seg.b.z - seg.a.z;
  return {
    x: seg.a.x + dx * k,
    y: seg.a.y + dy * k,
    z: seg.a.z + dz * k,
    tx: dx / seg.len,
    ty: dy / seg.len,
    tz: dz / seg.len,
  };
}
// Where the player is looking from, so pools behind them can rest instead of
// rebuilding every vertex each frame. main.js pushes this in each frame.
let fxFocus = null;
/** Tell the park where the camera is. Pools beyond performance.waterCull keep
 *  whatever shape they last had: from there it is one flat blue sheet. */
export function setFxFocus(x, z) {
  if (!fxFocus) fxFocus = { x, z };
  else { fxFocus.x = x; fxFocus.z = z; }
}
// How finely the water sheets are cut. A phone needs fewer vertices, not fewer pools.
let waterDetail = 1;
// Share of the background crowd this device spawns (see createParkLevel).
let crowdDensity = 1;
// phones get the same park with lighter dressing: fewer duct ribs, one air ring
let parkMobile = false;

/**
 * Does background person `n` spawn at this crowd share? The pick is a hash, so a
 * phone drops the same visitors on every visit instead of shuffling the park,
 * and `keep` marks the ones the place would look wrong without (queues, guards).
 */
function crowdOpen(n, share, keep = false) {
  if (keep || share >= 1) return true;
  return ((Math.imul(n, 2654435761) >>> 0) % 1000) < share * 1000;
}
// and the white water riding the crest of each wave-pool swell
const waveCrests = [];
// the wave plant's status lamps, lit and strobed from tickFx
const waveLights = [];
// the animated bits of the children's splash pad
const sprinklerArms = [];
const cannonBarrels = [];
let bucketRig = null;
let archSpray = null;
// Phase 5: a pooled, single-draw-call wake ribbon behind a swimmer.
const wakeSlots = [];
let wakeMesh = null;
let wakeGeo = null;
let wakeTex = null;
let wakeCooldown = 0;
let wakeDirty = false;

/** Where a sprinkler's arm is pointing: shared by the spray and the shove, so
 *  the water that hits you is the water you can see. */
function sprinklerArmAngle(s, clock) {
  return clock * s.spin;
}
let waterClock = 0;

// The park runs east from the entrance: the arrival plaza, the central pool
// terraces, the slide yard and the splash pad, then the wave pool's own beach at
// the far end. The ground was extended east so the wave pool could become a
// destination rather than the first thing in the opening shot.
export const PARK_GROUND = { xMin: -40, xMax: 190, zMin: -62, zMax: 62 };
export const PARK_BOUNDS = { xMin: -14, xMax: 26, zHalf: 12 };

// ---------------------------------------------------------------- the pools
// Water sits a step below the deck: the body drops in, wades, and climbs out
// over the coping. Floors are shallow enough to keep the ragdoll visible and
// deep enough that a bad landing is a proper belly flop.
// the box the channel and its walls live in: the level, the water lookup and the
// ground all need it, and it follows the route
const RIVER_BOX = riverBounds(0.2);

export const POOLS = [
  // the destination at the far end of the park: its own beach terrace, its own
  // machine, and out of sight from the sling until you walk the promenade east
  {
    id: 'wave', name: 'WAVE POOL', label: 'CANNONBALL!',
    x0: 144, x1: 180, z0: -17, z1: 17,
    surface: -0.08, floor: -1.15, coping: 0.34,
  },
  // the central pool on the old wave-pool footprint, ringed by the sun terrace:
  // this is the water the entrance looks over, with the slides behind it
  {
    id: 'main', name: 'MAIN POOL', label: 'CANNONBALL!',
    x0: 16, x1: 44, z0: -14, z1: 10,
    surface: -0.1, floor: -1.25, coping: 0.32, tint: 0x37b6e8, wave: 0.03,
  },
  {
    id: 'kids', name: 'SPLASH LAGOON', label: 'SPLASH!',
    x0: 54, x1: 72, z0: -41, z1: -23,
    surface: -0.34, floor: -0.72, coping: 0.26,
  },
  {
    id: 'landing', name: 'KRAKEN LANDING', label: 'SLIDE DUNK!',
    x0: 44, x1: 58, z0: 26, z1: 38,
    surface: -0.22, floor: -1.05, coping: 0.3,
  },
  // the lazy river is a channel, not a basin: its own path, walls and island
  {
    id: 'river', name: 'LAZY RIVER', label: 'TUBE RIDE!',
    x0: RIVER_BOX.x0, x1: RIVER_BOX.x1, z0: RIVER_BOX.z0, z1: RIVER_BOX.z1,
    surface: RIVER.surface, floor: RIVER.floor, coping: RIVER.coping,
    channel: true,
  },
  {
    id: 'bowl', name: 'THE BOWL', label: 'BOWL DUNK!',
    x0: -33, x1: -19, z0: -23, z1: -9,
    surface: -0.12, floor: -1.25, coping: 0.32,
  },
  {
    id: 'cove', name: 'KIDDIE COVE', label: 'PADDLE!',
    x0: 92, x1: 112, z0: -50, z1: -38,
    surface: -0.14, floor: -0.55, coping: 0.22,
  },
  {
    id: 'junior', name: 'PADDLE POND', label: 'PADDLE!',
    x0: 99, x1: 109, z0: -11, z1: -3,
    surface: -0.14, floor: -0.7, coping: 0.24, tint: 0x7df0c6, wave: 0.03,
  },
  // the slide yard along the north edge: one splash pool per attraction
  {
    id: 'north', name: 'VIPER BAY', label: 'SLIDE SPLASH!',
    x0: 44, x1: 58, z0: 40, z1: 50,
    surface: -0.2, floor: -1.0, coping: 0.3,
  },
  {
    id: 'race', name: 'RACER RUNOUT', label: 'PHOTO FINISH!',
    x0: 76, x1: 88, z0: 40, z1: 46,
    surface: -0.16, floor: -0.85, coping: 0.26,
  },
  {
    id: 'twist', name: 'TWISTER POOL', label: 'SPIN DRY!',
    x0: 90, x1: 100, z0: 42, z1: 50,
    surface: -0.18, floor: -0.95, coping: 0.28,
  },
  {
    id: 'plunge', name: 'PLUMMET POOL', label: 'PLUNGE!',
    x0: 104, x1: 116, z0: 42, z1: 50,
    surface: -0.2, floor: -1.1, coping: 0.3,
  },
  // the twin slide sits inside the sling's arc: this is the one you can hit
  // straight off the launcher, so it is the park's first ride
  {
    id: 'twin', name: 'TWIN SLIDES', label: 'TWIN SPLASH!',
    x0: -6, x1: 8, z0: 14, z1: 22,
    surface: -0.18, floor: -0.95, coping: 0.28,
  },
  // ---- the three that are not a slide runout: deep, family and float ----
  {
    id: 'deep', name: 'THE DEEP END', label: 'DEEP DUNK!',
    x0: 10, x1: 28, z0: -44, z1: -28,
    surface: -0.2, floor: -4.6, coping: 0.34, tint: 0x1f7fa8, wave: 0.05,
  },
  {
    id: 'family', name: 'FAMILY POOL', label: 'FAMILY SPLASH!',
    x0: 108, x1: 132, z0: -34, z1: -16,
    surface: -0.12, floor: -1.0, coping: 0.32, tint: 0x64d6ea, wave: 0.04,
  },
  {
    id: 'float', name: 'FLOAT ZONE', label: 'TUBE TANGLE!',
    x0: 78, x1: 96, z0: -36, z1: -24,
    surface: -0.24, floor: -1.35, coping: 0.3, tint: 0x46c9d8, wave: 0.06,
  },
];

/** The wave pool's machine, in one place: how often it fires, how hard, and
 *  which way the swell runs. Tune it here (or from `level.waveCfg` at runtime)
 *  and both the water you can see and the water you can feel change with it. */
export const WAVE_POOL = {
  id: 'wave',
  originX: 179,     // the machine's mouths, at the east end
  endX: 145,        // the beach at the west end
  period: 6.2,      // seconds between swells
  speed: 3.4,       // how fast a crest crosses the pool, m/s
  amp: 0.44,        // crest height of an ordinary wave
  push: 2.1,        // how fast the water carries a body at the crest, m/s
  bigEvery: 3,      // every third swell is the big one
  bigAmp: 0.95,
  bigPush: 5.2,
  width: 3.4,       // how wide the crest band is, in metres
};

// the swells currently rolling across the wave pool
const waves = [];
let waveTimer = 0;
let waveSeq = 0;

/** Height of the wave pool's surface above its mean level at x. */
function waveHeightAt(x) {
  let h = 0;
  for (const w of waves) {
    const d = (x - w.x) / WAVE_POOL.width;
    if (d > -3 && d < 3) h += w.amp * Math.exp(-d * d);
  }
  return h;
}

/** How hard the water is carrying you along at x: 0 between crests, and toward
 *  the beach under one. */
function wavePushAt(x) {
  let p = 0;
  if (waves.length === 0) {
    // Before the first tickFx (or in a harness that steps the water without
    // ticking the wave machine) the pool still has one swell rolling near the
    // beach, so a body dropped in the wave pool is not in dead water.
    const d = (x - (WAVE_POOL.endX + 5)) / (WAVE_POOL.width * 0.8);
    if (d > -3 && d < 3) p -= WAVE_POOL.push * Math.exp(-d * d);
    return p;
  }
  for (const w of waves) {
    const d = (x - w.x) / (WAVE_POOL.width * 0.8);
    if (d > -3 && d < 3) p -= w.push * Math.exp(-d * d);
  }
  return p;
}

/** The toilet-bowl slide: a wide rim that funnels into a neck over the catch
 *  pool. `rim` is the top radius, `neck` the throat, `top` the rim height. */
export const BOWL = {
  x: -26, z: -16,
  rim: 5.4, neck: 1.8, top: 7.4, base: 1.2,
};

/** Kiddie Cove: the fenced play pool for the small ones. */
export const COVE = {
  x0: 91, x1: 113, z0: -51, z1: -37,
  wall: 0.9,
  gate: { x: 99.5, half: 1.6 },
};

/** Raised lifeguard chairs. `face` is the direction the guard looks. */
export const LIFEGUARDS = [
  // the wave beach's guards, and the central pool's: both ends of the walk
  { id: 'lg-wave-w', x: 147.0, z: 19.6, face: 0.1 },
  { id: 'lg-wave-e', x: 177.0, z: 19.6, face: -0.1 },
  { id: 'lg-wave-n', x: 162.0, z: -20.4, face: Math.PI },
  { id: 'lg-main-w', x: 13.0, z: 12.6, face: 0.1 },
  { id: 'lg-main-e', x: 47.0, z: 12.6, face: -0.1 },
  { id: 'lg-bowl', x: -18.0, z: -22.5, face: 2.2 },
  { id: 'lg-cove', x: 90.0, z: -45.0, face: -0.2 },
  // the river's own guards: one on the main-pool bend, one on the south lawn.
  // The second sat at (96, -52.4), which is where the kiddie cove's flume mouth
  // is: its parasol cut through the chute and its rider started inside the
  // chair. It now watches the cove from the deck east of the runout.
  { id: 'lg-river', x: 46.3, z: 21.0, face: Math.PI * 0.5 },
  { id: 'lg-river2', x: 102.0, z: -53.0, face: 2.4 },
  { id: 'lg-deep', x: 29.6, z: -25.6, face: Math.PI * 0.75 },
  { id: 'lg-family', x: 106.2, z: -14.4, face: -Math.PI * 0.5 },
  { id: 'lg-float', x: 76.4, z: -21.8, face: Math.PI * 0.6 },
];

export function poolAt(x, z) {
  for (const p of POOLS) {
    if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
    // the lazy river is a ring: the planted island in the middle is dry land
    if (p.channel && !riverAt(x, z).inside) continue;
    return p;
  }
  return null;
}

/** The two towers: a tall one over the landing pool and a short one by the wave
 *  pool. `y` is the top platform; the chutes are generated from the paths. */
export const TOWERS = [
  { id: 'kraken', x: 32, z: 32, halfW: 4.4, halfD: 4.4, deck: 13.4, roof: 17.2, accent: 0xff6b4a },
  { id: 'minnow', x: 6, z: -30, halfW: 3.2, halfD: 3.2, deck: 7.6, roof: 10.6, accent: 0x37b6e8 },
  { id: 'cyclone', x: -36, z: -24, halfW: 3.2, halfD: 3.2, deck: 13.0, roof: 16.4, accent: 0xc9a4ff },
  // roof 7.8: a 1.7 m body needs headroom over the 4.6 m deck, or the roof slab
  // pushes its head and torso into the beam
  { id: 'cove', x: 96.0, z: -54.0, halfW: 2.2, halfD: 2.2, deck: 4.6, roof: 7.8, accent: 0xffd75e },
  // ---- the slide yard: five attractions, five colours, five heights ----
  { id: 'viper', x: 41, z: 56, halfW: 2.8, halfD: 2.6, deck: 14.0, roof: 17.0, accent: 0x2fbf63 },
  { id: 'vertigo', x: 63, z: 56, halfW: 3.2, halfD: 3.0, deck: 17.0, roof: 20.2, accent: 0x37b6e8 },
  { id: 'racer', x: 82, z: 57, halfW: 4.6, halfD: 2.6, deck: 12.0, roof: 14.4, accent: 0xff9a3c },
  { id: 'twist', x: 95, z: 57, halfW: 2.8, halfD: 2.8, deck: 13.0, roof: 15.8, accent: 0xffd75e },
  { id: 'plummet', x: 110, z: 57, halfW: 2.6, halfD: 2.6, deck: 19.0, roof: 21.6, accent: 0xa77bff },
  // the reachable pair, right where a launch from the sling comes down
  { id: 'twin', x: 2, z: 26, halfW: 2.8, halfD: 2.4, deck: 11.0, roof: 13.6, accent: 0x37b6e8 },
  // the little play tower in the kids' area: knee-high slides for small people
  { id: 'junior', x: 112, z: -8, halfW: 2.3, halfD: 2.3, deck: 5.0, roof: 7.8, accent: 0xff9ac4 },
];

/** Every ride here that makes a noise, with the radius its sound carries: a
 *  chute for each slide tower, and the wave machine at the pool it fills. Built
 *  from the tables above, so the mixer follows the rides. */
export const PARK_RIDE_SOUNDS = [
  ...TOWERS.filter((t) => t.id !== 'junior').map((t) => ({
    kind: 'slide', x: t.x, z: t.z, radius: 14 + t.deck * 1.3,
  })),
  { kind: 'wave', x: (WAVE_POOL.originX + WAVE_POOL.endX) / 2, z: 0, radius: 52 },
];

/** Jet fountains: stand on one and it throws you into the sky. `power` is the
 *  upward speed, matching the chimney backdraft the street already uses. */
export const JETS = [
  // the splash pad, now part of the children's zone east of the food court
  { id: 'jet-a', x: 119.0, z: 8.0, power: 13.5, radius: 1.15 },
  { id: 'jet-b', x: 124.5, z: 12.5, power: 12.5, radius: 1.15 },
  { id: 'jet-c', x: 129.5, z: 16.5, power: 14.5, radius: 1.15 },
  { id: 'jet-d', x: 128.5, z: 6.1, power: 12, radius: 1.05 },
  // the splash pad's fountains: stand on one and it throws you straight up
  { id: 'jet-e', x: 117.0, z: 0.4, power: 12.5, radius: 1.1 },
  { id: 'jet-f', x: 121.6, z: -1.6, power: 13.5, radius: 1.1 },
  { id: 'jet-g', x: 126.4, z: 0.6, power: 12, radius: 1.1 },
];

/** The children's play area: a fenced pad of pipes, fountains, cannons and
 *  buckets east of the food court. Everything here is wired to the physics —
 *  the sprinklers sweep you, the cannons blow you backwards, the bucket drops
 *  its load on your head. */
export const PLAY = {
  x0: 98, x1: 132, z0: -15, z1: 3,
  sprinklers: [
    { x: 118.6, z: -6.8, r: 5.0, spin: 2.2, push: 3.8, color: 0xff6b4a, height: 1.9 },
    { x: 127.6, z: -9.4, r: 4.4, spin: -1.7, push: 3.2, color: 0x37b6e8, height: 1.7 },
  ],
  cannons: [
    { x: 113.4, z: 2.6, yaw: -0.72, power: 8.6, range: 6.5, color: 0xffd75e },
    { x: 130.6, z: -12.2, yaw: 2.36, power: 8.0, range: 6.5, color: 0x7df0c6 },
  ],
  bucket: { x: 123.4, z: -11.4, radius: 2.8, top: 5.2, cycle: 8.4, tip: 1.0 },
  arch: { x: 121.0, z: 2.4, w: 5.0, h: 3.2 },
};

/** Kiosks around the food court. Glass front faces the deck (-z). */
export const KIOSKS = [
  // the north row, serving the promenade on the way in
  {
    id: 'hotdogs', x: 84.2, z: 8.5, w: 4.3, d: 3.0, sign: 'HOT DOGS', kind: 'hotdogs',
    wall: 0xff8a4a, trim: 0xe8573f,
    menu: [['CLASSIC DOG', '6'], ['CHILI DOG', '8'], ['CORN DOG', '5']],
  },
  {
    id: 'burgers', x: 88.9, z: 8.5, w: 4.3, d: 3.0, sign: 'BURGERS', kind: 'burgers',
    wall: 0xf2b544, trim: 0xb4462a,
    menu: [['CHEESE BURGER', '9'], ['DOUBLE STACK', '12'], ['VEGGIE', '8']],
  },
  {
    id: 'fries', x: 93.5, z: 8.5, w: 4.3, d: 3.0, sign: 'FRIES', kind: 'fries',
    wall: 0xffd75e, trim: 0xe8a33f,
    menu: [['REGULAR', '4'], ['LARGE', '6'], ['LOADED', '8']],
  },
  {
    id: 'pizza', x: 98.2, z: 8.5, w: 4.3, d: 3.0, sign: 'PIZZA', kind: 'pizza',
    wall: 0xe8573f, trim: 0xffd75e,
    menu: [['SLICE', '5'], ['WHOLE PIE', '24'], ['GARLIC KNOTS', '6']],
  },
  {
    id: 'ice', x: 102.8, z: 8.5, w: 4.3, d: 3.0, sign: 'ICE CREAM', kind: 'icecream',
    wall: 0x6fd6c4, trim: 0x2f8f8a,
    menu: [['CONE', '4'], ['SHAKE', '6'], ['SUNDAE', '7']],
  },
  {
    id: 'slush', x: 107.4, z: 8.5, w: 4.3, d: 3.0, sign: 'SLUSHIES', kind: 'slushie',
    wall: 0x37b6e8, trim: 0x2f4f72,
    menu: [['BLUE RASPBERRY', '4'], ['CHERRY', '4'], ['MIXED', '5']],
  },
  {
    id: 'soda', x: 112.0, z: 8.5, w: 4.3, d: 3.0, sign: 'SOFT DRINKS', kind: 'soda',
    wall: 0x8fb6ff, trim: 0x2f4f72,
    menu: [['SODA', '3'], ['LEMONADE', '4'], ['BOTTLED WATER', '2']],
  },
  // the south row, facing back across the tables
  {
    id: 'popcorn', x: 86.4, z: 22.6, w: 4.3, d: 3.0, sign: 'POPCORN', kind: 'popcorn',
    wall: 0xff9ac4, trim: 0xe8573f,
    menu: [['SMALL BUCKET', '4'], ['LARGE BUCKET', '7'], ['SALTED NUTS', '5']],
  },
  {
    id: 'candy', x: 91.2, z: 22.6, w: 4.3, d: 3.0, sign: 'CANDY', kind: 'candy',
    wall: 0x9b7ad8, trim: 0xffd75e,
    menu: [['PICK N MIX', '3'], ['COTTON CANDY', '5'], ['LOLLIPOPS', '2']],
  },
  {
    id: 'nachos', x: 96.0, z: 22.6, w: 4.3, d: 3.0, sign: 'NACHOS', kind: 'nachos',
    wall: 0xffa53c, trim: 0x8a4a1f,
    menu: [['LOADED NACHOS', '9'], ['CHEESE DIP', '3'], ['PRETZEL', '5']],
  },
];

// the seating plan: four tables across, two rows deep, under the parasols
export const COURT_SEATS = [
  [86.0, 13.6], [92.6, 13.6], [99.2, 13.6], [105.8, 13.6],
  [86.0, 18.8], [92.6, 18.8], [99.2, 18.8], [105.8, 18.8],
];

export const DECK_COLORS = {
  paving: 0xe6cfa4,
  pavingWarm: 0xefdcb4,
  poolTile: 0x74c9dd,
  coping: 0xf7f3ea,
  rail: 0xf7f3ea,
  shade: 0x36a9c9,
  grass: 0x6fbf5a,
  // the wave beach's stand: warm stone rows, a paler nosing and a low wall
  terrace: 0xf0e2c6,
  wall: 0xd8c8a8,
};

// ------------------------------------------------------------------- statics
// Boxes are shared with the collider builder, exactly like level.js: a `visual`
// box is drawn and solid, `decor` is drawn only, `visual: false` is solid only.
/** Split spans around a gap: used to leave a doorway in a tower's balustrade
 *  where a flume leaves the deck. */
function cutSpan(spans, centre, halfWidth) {
  const out = [];
  for (const [a, b] of spans) {
    const lo = Math.max(a, centre - halfWidth);
    const hi = Math.min(b, centre + halfWidth);
    if (hi <= lo) { out.push([a, b]); continue; }
    if (lo - a > 0.3) out.push([a, lo]);
    if (b - hi > 0.3) out.push([hi, b]);
  }
  return out;
}

// ------------------------------------------------------------- the lazy river
/** Walk the path in segments: where a piece of the channel sits, which way it
 *  runs, and where its banks are. */
function riverSegments(stepSamples = 2) {
  const { pts } = riverPath();
  const out = [];
  for (let i = 0; i < pts.length; i += stepSamples) {
    const a = pts[i];
    const b = pts[(i + stepSamples) % pts.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 0.1;
    out.push({
      x: (a.x + b.x) / 2,
      z: (a.z + b.z) / 2,
      nx: (a.n.x + b.n.x) / 2,
      nz: (a.n.z + b.n.z) / 2,
      len,
      yaw: Math.atan2(-dz, dx),
      frac: (a.s + len * 0.5) / riverPath().length,
    });
  }
  return out;
}

const yawQuat = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

/** Is the wall open here? The route out of the water, at the exits. */
function riverExitOpen(frac, side) {
  const { length } = riverPath();
  return RIVER.exits.some((e) => {
    if (e.side !== side) return false;
    let d = Math.abs(frac - e.s);
    if (d > 0.5) d = 1 - d;
    return d * length < 3.2;
  });
}

/** The path point nearest a fraction of the loop, for placing things on it. */
function riverPointAt(frac) {
  const { pts, length } = riverPath();
  let best = pts[0];
  let bd = 2;
  for (const pt of pts) {
    let d = Math.abs(((pt.s / length) % 1 + 1) % 1 - frac);
    if (d > 0.5) d = 1 - d;
    if (d < bd) { bd = d; best = pt; }
  }
  return best;
}

/** Boulders along the banks: [fraction of the loop, side, radius, height]. */
const RIVER_ROCKS = [
  [0.02, 1, 0.85, 0.7], [0.09, -1, 0.7, 0.6], [0.17, 1, 0.95, 0.8],
  [0.23, -1, 0.65, 0.55], [0.31, 1, 0.8, 0.65], [0.39, -1, 0.9, 0.75],
  [0.48, 1, 0.7, 0.6], [0.55, -1, 0.85, 0.7], [0.61, 1, 0.95, 0.8],
  [0.69, -1, 0.7, 0.55], [0.76, 1, 0.8, 0.65], [0.83, -1, 0.9, 0.75],
  [0.9, 1, 0.5, 0.55], [0.96, -1, 0.85, 0.7],
];

/** Where a bridge over the loop sits, and how it is turned. */
function riverBridgeAt(frac) {
  const p = riverPointAt(frac);
  const yaw = Math.atan2(-p.n.z, p.n.x);
  const span = (RIVER.width / 2 + RIVER.wall) * 2 + 1.0;
  return { p, yaw, span };
}

/** The river's body: the channel floor, the walls that follow it, steps at the
 *  exits, footbridges over the water and the boulders on the banks. */
function riverStatics(box) {
  const halfW = RIVER.width / 2;
  // the channel meets the deck flush, like every basin: the coping that stood
  // 24 cm proud here is the same knee-high kerb that stopped a body walking into
  // a pool, only curved, and it stopped two of the river's open banks on test
  const rim = 0.02;
  const wallH = rim - RIVER.floor;
  const wallY = (rim + RIVER.floor) / 2;

  // the floor of the channel, laid segment by segment under the water. The pieces
  // overlap generously: on a bend two boxes meeting at an angle otherwise leave a
  // wedge of open air between them for a body in the water to slip through.
  // The deck is rasterised around the channel at half-metre steps, so its edge
  // steps in and out of the water line. The bed therefore runs well past the
  // coping on both sides: a bed cut to the channel width left a few half-metre
  // slivers along the banks with nothing under them, right where a body in the
  // current drifts. Scenery is unaffected — the bed is below the deck.
  for (const seg of riverSegments(2)) {
    box(seg.x, RIVER.floor - 0.1, seg.z, seg.len / 2 + 1.6, 0.1, halfW + RIVER.wall + 1.2,
      0x2f8fa8, { quat: yawQuat(seg.yaw), visual: false });
  }

  // the mouths of the channel: the first and last segment boxes meet the deck at
  // an angle and left a sliver of open air at each end, so each mouth gets a cap
  {
    const path = riverPath().pts;
    for (const end of [path[0], path[path.length - 1]]) {
      box(end.x, RIVER.floor - 0.1, end.z, halfW + RIVER.wall + 1.5, 0.1, halfW + RIVER.wall + 1.5,
        0x2f8fa8, { visual: false });
    }
  }

  // the walls: a piece on each side of every segment, with a gap at the exits
  for (const seg of riverSegments(2)) {
    for (const side of [1, -1]) {
      if (riverExitOpen(seg.frac, side)) continue;
      const off = halfW + RIVER.wall / 2;
      box(seg.x + seg.nx * side * off, wallY, seg.z + seg.nz * side * off,
        seg.len / 2 + 0.1, wallH / 2, RIVER.wall / 2, DECK_COLORS.coping,
        { quat: yawQuat(seg.yaw), friction: 0.55, visual: false });
      // a coping lip that overhangs the water by a hand's width, flush with the
      // paving so it reads as an edge without being something to climb
      box(seg.x + seg.nx * side * off, rim - 0.02, seg.z + seg.nz * side * off,
        seg.len / 2 + 0.1, 0.02, RIVER.wall / 2 + 0.22, DECK_COLORS.coping,
        { quat: yawQuat(seg.yaw), visual: false });
    }
  }

  // steps into the water at each exit, so leaving is a climb and not a wall.
  // The coping stone on the bank is flush with the paving now: a kerb there on
  // top of a flattened edge would put the obstruction straight back.
  for (const e of RIVER.exits) {
    const p = riverPointAt(e.s);
    const yaw = Math.atan2(-p.t.z, p.t.x);
    box(p.x, RIVER.floor + 0.42, p.z, 1.1, 0.16, halfW * 0.85, DECK_COLORS.poolTile, { quat: yawQuat(yaw) });
    box(p.x + p.n.x * e.side * (halfW + RIVER.wall), rim - 0.08, p.z + p.n.z * e.side * (halfW + RIVER.wall),
      1.1, 0.1, 0.7, DECK_COLORS.coping, { quat: yawQuat(yaw) });
  }

  // the footbridges, and the step down to the deck at each end of them
  for (const b of RIVER.bridges) {
    const { p, yaw, span } = riverBridgeAt(b.s);
    box(p.x, RIVER.coping + 0.62, p.z, span / 2, 0.05, 0.78, 0xd8c6a2, { quat: yawQuat(yaw), visual: false });
    for (const s of [-1, 1]) {
      box(p.x + p.t.x * s * 0.72, RIVER.coping + 0.94, p.z + p.t.z * s * 0.72,
        span / 2, 0.21, 0.04, DECK_COLORS.rail, { quat: yawQuat(yaw), visual: false });
      // steps onto the bank at each end of the bridge
      box(p.x + p.n.x * s * (span / 2 + 0.55), RIVER.coping + 0.3, p.z + p.n.z * s * (span / 2 + 0.55),
        0.55, 0.045, 0.72, 0xd8c6a2, { quat: yawQuat(yaw), visual: false });
    }
  }

  // the boulders along the banks are solid too
  for (const [frac, side, r, h] of RIVER_ROCKS) {
    const p = riverPointAt(frac);
    const off = halfW + RIVER.wall + 0.85;
    box(p.x + p.n.x * side * off, h / 2, p.z + p.n.z * side * off, r, h / 2, r * 0.85, 0x9aa3a8,
      { quat: yawQuat(-p.t.z * 3), visual: false });
  }
}

/** Rings, rafts, toys and a few visitors who came for the current. */
function riverProps(add) {
  const spot = (frac, lat) => {
    const pt = riverPointAt(frac);
    return { x: pt.x + pt.n.x * lat, z: pt.z + pt.n.z * lat, y: RIVER.surface + 0.06 };
  };
  for (const [id, frac, lat, color] of [
    ['riverRingA', 0.03, 0.6, 0xff6b4a], ['riverRingB', 0.12, -0.7, 0xffd75e],
    ['riverRingC', 0.21, 0.5, 0x7df0c6], ['riverRingD', 0.33, -0.6, 0x37b6e8],
    ['riverRingE', 0.45, 0.7, 0xff9ac4], ['riverRingF', 0.56, -0.55, 0x8fb6ff],
    ['riverRingG', 0.68, 0.6, 0xffd75e], ['riverRingH', 0.81, -0.65, 0xff6b4a],
    ['riverRingI', 0.92, 0.55, 0x7df0c6],
    ['riverRingJ', 0.09, -0.5, 0x8fb6ff], ['riverRingK', 0.38, 0.45, 0xff6b4a],
    ['riverRingL', 0.62, -0.6, 0x7df0c6], ['riverRingM', 0.76, 0.5, 0x37b6e8],
  ]) {
    add({
      id, type: 'tube', name: 'POOL RING', pos: spot(frac, lat),
      half: { x: 0.62, y: 0.22, z: 0.62 }, radius: 0.62, halfHeight: 0.22,
      density: 6, color, restitution: 0.55, friction: 0.3, bonus: 450, riverFloat: true,
    });
  }
  for (const [id, frac, lat, color] of [
    ['riverRaftA', 0.18, 0.15, 0xff6b4a], ['riverRaftB', 0.5, -0.15, 0x37b6e8],
    ['riverRaftC', 0.86, 0.1, 0xffd75e],
  ]) {
    add({
      id, type: 'raft', name: 'INFLATABLE RAFT', pos: spot(frac, lat),
      half: { x: 0.95, y: 0.16, z: 0.7 }, density: 7, color,
      restitution: 0.5, friction: 0.35, bonus: 520, riverFloat: true,
    });
  }
  for (const [id, frac, lat, color] of [
    ['riverToy1', 0.27, 0.45, 0xffd75e], ['riverToy2', 0.63, 0.35, 0x7df0c6],
    ['riverToy3', 0.75, -0.4, 0xff9ac4],
  ]) {
    add({
      id, type: 'floatToy', name: 'POOL TOY', pos: spot(frac, lat),
      half: { x: 0.55, y: 0.24, z: 0.34 }, density: 6, color,
      restitution: 0.5, friction: 0.4, bonus: 400, riverFloat: true,
    });
  }
  // people who are here to drift, not to swim
  for (const [id, frac, lat, coat, look] of [
    ['riverGuestA', 0.07, 0.45, 0xff9ac4, 'parkSwimF'],
    ['riverGuestB', 0.29, -0.45, 0x37b6e8, 'parkAdult'],
    ['riverGuestC', 0.41, 0.35, 0x7df0c6, 'parkTourist'],
    ['riverGuestD', 0.53, -0.4, 0xffd75e, 'parkSun'],
    ['riverGuestE', 0.71, 0.4, 0x8fb6ff, 'parkAdult'],
    ['riverGuestF', 0.88, -0.45, 0xff6b4a, 'parkSwimF'],
    ['riverGuestG', 0.16, -0.35, 0xffd75e, 'parkSun'],
    ['riverGuestH', 0.49, 0.4, 0xff9ac4, 'parkSwimF'],
    ['riverGuestI', 0.83, 0.35, 0x7df0c6, 'parkAdult'],
  ]) {
    add({
      id, type: 'npc', name: 'VISITOR', pos: spot(frac, lat), density: 16,
      kinematic: true, coat, pants: 0x2f4f72, look, sit: true, riverFloat: true,
      // they lie at the surface, not on an invisible seat above it
      water: RIVER.surface,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.3, y: 0.34, z: 0.3 } }],
    });
  }
}

/** The river's looks: the water ribbon, its tiled walls and coping, the bridges,
 *  the signs, the planting and the spouts. */
let riverTex = null;
let riverNrm = null;
// the foam that rides the river's banks, and the light web on its bed
let riverFoamTex = null;
let riverCausticTex = null;
const riverSpoutMeshes = [];
// the rings a body leaves when it breaks the surface: a small pool of meshes,
// reused, so a busy pool never allocates during a launch
const splashFoam = [];

function riverVisuals(root) {
  const halfW = RIVER.width / 2;
  const { pts } = riverPath();
  const deckGroup = new THREE.Group();

  // ---- the water: a ribbon that follows the path ----
  const ribbon = (from, to, y) => {
    const pos = [];
    const uv = [];
    const idx = [];
    let run = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      pos.push(a.x + a.n.x * from, y, a.z + a.n.z * from);
      pos.push(a.x + a.n.x * to, y, a.z + a.n.z * to);
      uv.push(run / 7, 0, run / 7, 1);
      run += Math.hypot(b.x - a.x, b.z - a.z);
      const n = (i + 1) % pts.length;
      idx.push(i * 2, n * 2, i * 2 + 1, i * 2 + 1, n * 2, n * 2 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    // flat up-facing normals, so every patch of the river catches the light the
    // same way no matter which way its triangles happen to be wound
    const flat = new Float32Array(pos.length);
    for (let i = 1; i < flat.length; i += 3) flat[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(flat, 3));
    return geo;
  };

  // the tiled bottom, then the water over it
  const bed = new THREE.Mesh(ribbon(-halfW - RIVER.wall, halfW + RIVER.wall, RIVER.floor), mat(0x5fc3dc));
  bed.receiveShadow = true;
  root.add(bed);

  riverTex = makeWaterTexture();
  riverNrm = makeWaterNormalTexture();
  riverNrm.repeat.set(60, 3);
  const water = new THREE.Mesh(ribbon(-halfW, halfW, RIVER.surface), shadeWater(new THREE.MeshPhongMaterial({
    color: 0x2fafd0, map: riverTex, normalMap: riverNrm, normalScale: new THREE.Vector2(0.5, 0.5),
    transparent: true, opacity: 0.48,
    emissive: 0x0d4a5c, specular: 0xbdeeff, shininess: 90, side: THREE.DoubleSide,
  }), { fresnel: 0.44, sky: [0.54, 0.78, 1.0], ripple: 0.5 }));
  water.receiveShadow = false;
  root.add(water);

  // foam along both banks: the current piles white water against the walls, so
  // the channel reads as flowing even where the surface is in shadow
  riverFoamTex = makeFoamTexture();
  riverFoamTex.repeat.set(46, 1);
  const bankFoamMat = new THREE.MeshBasicMaterial({
    map: riverFoamTex, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
  });
  const bankA = new THREE.Mesh(ribbon(-halfW + 0.02, -halfW + 0.62, RIVER.surface + 0.025), bankFoamMat);
  const bankB = new THREE.Mesh(ribbon(halfW - 0.62, halfW - 0.02, RIVER.surface + 0.025), bankFoamMat);
  bankA.renderOrder = 2;
  bankB.renderOrder = 2;
  root.add(bankA, bankB);

  // and the light web on the tiled bed, so the channel has depth under the water.
  // Phase 28: on a phone this is a second full-width transparent additive pass
  // under the already-transparent water, so the phone keeps the depth gradient,
  // the water sheet and the bank foam and skips the caustic pass.
  if (!parkMobile) {
    riverCausticTex = makeCausticTexture();
    riverCausticTex.repeat.set(1, 1);
    const bedLight = new THREE.Mesh(
      ribbon(-halfW + 0.1, halfW - 0.1, RIVER.floor + 0.05),
      new THREE.MeshBasicMaterial({
        map: riverCausticTex, transparent: true, opacity: 0.42,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    root.add(bedLight);
  }

  // ---- walls and coping, built as ribbons along the same path ----
  const wallRibbon = (offset, y0, y1, color) => {
    const pos = [];
    const idx = [];
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      pos.push(a.x + a.n.x * offset, y0, a.z + a.n.z * offset);
      pos.push(a.x + a.n.x * offset, y1, a.z + a.n.z * offset);
      const n = (i + 1) % pts.length;
      idx.push(i * 2, n * 2, i * 2 + 1, i * 2 + 1, n * 2, n * 2 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide }));
    m.receiveShadow = true;
    deckGroup.add(m);
  };
  // the channel edge is flush with the deck, exactly like the basins: the white
  // band is a change of paving, not a kerb to climb over
  const rim = 0.02;
  const copingTop = (side) => {
    const pos = [];
    const idx = [];
    const inner = halfW - 0.05;
    const outer = halfW + RIVER.wall + 0.2;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      pos.push(a.x + a.n.x * side * inner, rim, a.z + a.n.z * side * inner);
      pos.push(a.x + a.n.x * side * outer, rim, a.z + a.n.z * side * outer);
      const n = (i + 1) % pts.length;
      idx.push(i * 2, n * 2, i * 2 + 1, i * 2 + 1, n * 2, n * 2 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const flat = new Float32Array(pos.length);
    for (let i = 1; i < flat.length; i += 3) flat[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(flat, 3));
    const m = new THREE.Mesh(geo, mat(DECK_COLORS.coping, { side: THREE.DoubleSide }));
    m.receiveShadow = true;
    deckGroup.add(m);
  };
  for (const side of [1, -1]) {
    wallRibbon(side * halfW, RIVER.floor, rim, 0x7cd0e2);   // the tiled wall face
    copingTop(side);                                                // the ledge you sit on
  }
  // the deck laps up to the coping: the paving is cut square, the channel is not
  const collar = (side) => {
    const pos = [];
    const idx = [];
    const inner = halfW + RIVER.wall + 0.02;
    const outer = halfW + RIVER.wall + 1.1;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      pos.push(a.x + a.n.x * side * inner, 0.02, a.z + a.n.z * side * inner);
      pos.push(a.x + a.n.x * side * outer, 0.02, a.z + a.n.z * side * outer);
      const n = (i + 1) % pts.length;
      idx.push(i * 2, n * 2, i * 2 + 1, i * 2 + 1, n * 2, n * 2 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const flat = new Float32Array(pos.length);
    for (let i = 1; i < flat.length; i += 3) flat[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(flat, 3));
    const m = new THREE.Mesh(geo, mat(DECK_COLORS.paving, { side: THREE.DoubleSide }));
    m.receiveShadow = true;
    deckGroup.add(m);
  };
  collar(1);
  collar(-1);

  // ---- the banks: boulders and planters, so it reads as landscaped ----
  for (const [frac, side, r, h] of RIVER_ROCKS) {
    const p = riverPointAt(frac);
    const off = halfW + RIVER.wall + 0.85;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat(0x9aa3a8));
    rock.position.set(p.x + p.n.x * side * off, h * 0.45, p.z + p.n.z * side * off);
    rock.rotation.set(frac * 9, frac * 21, frac * 4);
    rock.castShadow = true;
    deckGroup.add(rock);
  }
  for (const frac of [0.15, 0.37, 0.52, 0.66, 0.84, 0.97]) {
    const p = riverPointAt(frac);
    const side = frac > 0.5 ? -1 : 1;
    const off = halfW + RIVER.wall + 1.5;
    boxMesh(deckGroup, p.x + p.n.x * side * off, 0.3, p.z + p.n.z * side * off, 1.6, 0.5, 1.1, 0xcbb492, { shadow: false });
    boxMesh(deckGroup, p.x + p.n.x * side * off, 0.58, p.z + p.n.z * side * off, 1.3, 0.16, 0.85, 0x4f9e3a, { shadow: false });
  }

  // ---- the footbridges ----
  for (const b of RIVER.bridges) {
    const { p, yaw, span } = riverBridgeAt(b.s);
    const deck = boxMesh(deckGroup, p.x, RIVER.coping + 0.62, p.z, span, 0.09, 1.56, 0xd8c6a2);
    deck.rotation.y = yaw;
    for (const s of [-1, 1]) {
      const rail = boxMesh(deckGroup, p.x + p.t.x * s * 0.72, RIVER.coping + 0.94, p.z + p.t.z * s * 0.72, span, 0.42, 0.08, DECK_COLORS.rail);
      rail.rotation.y = yaw;
      const cap = boxMesh(deckGroup, p.x + p.t.x * s * 0.72, RIVER.coping + 1.2, p.z + p.t.z * s * 0.72, span, 0.06, 0.11, 0x2c4d5a);
      cap.rotation.y = yaw;
      const step = boxMesh(deckGroup, p.x + p.n.x * s * (span / 2 + 0.55), RIVER.coping + 0.3, p.z + p.n.z * s * (span / 2 + 0.55), 1.1, 0.09, 1.44, 0xd8c6a2);
      step.rotation.y = yaw;
    }
  }

  // ---- the spouts: gentle jets that pulse along the water's edge ----
  riverSpoutMeshes.length = 0;
  for (const sp of RIVER.spouts) {
    const p = riverPointAt(sp.s);
    const x = p.x + p.n.x * sp.side * (halfW - 0.35);
    const z = p.z + p.n.z * sp.side * (halfW - 0.35);
    const jet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.22, 1.5, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xdaf7ff, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    );
    jet.position.set(x, RIVER.surface + 0.6, z);
    root.add(jet);
    riverSpoutMeshes.push({ mesh: jet, sp });
  }
  mergeStatic(deckGroup);
  root.add(deckGroup);

  // the river's own signs are props now (see createParkLevel), set on the bank
  // facing the water so they read from the channel
}

// ------------------------------------------------------------ the water ride
// The two machines that carry a body across the park are water coaster stations
// now, not industrial vents. Each is a rock grotto with a wave curling over the
// mouth, a turning whirlpool where the jets pull you in, a queue and a painted
// arrow; between them the same tube crosses the park, only it reads as a flume
// with water racing through it. The mechanic is untouched: step into either
// mouth, get taken, ride the bore, get fired out of the other one.
const ventFans = [];
const ventPuffs = [];
const ventBursts = [];
const ventFx = { active: false, burst: 0, burstAt: null, clock: 0 };
let ventTubeTex = null;

function ventFrame(v) {
  const perp = { x: -v.dir.z, z: v.dir.x };
  const at = (lx, lz) => ({
    x: v.x + perp.x * lx + v.dir.x * lz,
    z: v.z + perp.z * lx + v.dir.z * lz,
  });
  return { yaw: Math.atan2(v.dir.x, v.dir.z), perp, at };
}

/** The stations are solid: jamb, header, sides, back, all with a hole in the
 *  middle you can be sucked through. What they look like is ventVisuals' job. */
function ventStatics(box) {
  const C = VENT_CONFIG;
  const half = C.shaft;
  const outer = half + C.wall;
  const base = 0.36;
  const top = C.top;
  const mouthTop = base + C.mouthH;
  const yMid = (base + top) / 2;
  const hy = (top - base) / 2;
  const frontZ = outer - C.wall / 2;
  const jambX = (C.mouthW / 2 + outer) / 2;
  const jambW = (outer - C.mouthW / 2) / 2;
  for (const v of VENTS) {
    const { yaw, at } = ventFrame(v);
    const q = yawQuat(yaw);
    // the stone apron
    box(v.x, base / 2, v.z, 4.8, base / 2, 4.8, 0xcfc3ab, { friction: 0.95, visual: false });
    // back and sides of the grotto
    const back = at(0, -(half + C.wall / 2));
    box(back.x, yMid, back.z, outer, hy, C.wall / 2, 0xb2a58c, { quat: q, friction: 0.6, visual: false });
    for (const side of [-1, 1]) {
      const w = at(side * (half + C.wall / 2), 0);
      box(w.x, yMid, w.z, C.wall / 2, hy, outer, 0xb2a58c, { quat: q, friction: 0.6, visual: false });
    }
    // the front: a jamb either side of the mouth and a header over it
    for (const side of [-1, 1]) {
      const j = at(side * jambX, frontZ);
      box(j.x, yMid, j.z, jambW, hy, C.wall / 2, 0xb2a58c, { quat: q, friction: 0.6, visual: false });
    }
    const head = at(0, frontZ);
    box(head.x, (mouthTop + top) / 2, head.z, C.mouthW / 2, (top - mouthTop) / 2, C.wall / 2, 0xb2a58c,
      { quat: q, friction: 0.6, visual: false });
  }
}

/** Water racing through the flume: one tile, slid along the tube as it is ridden. */
function tubeWaterTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#4cbcd4';
  c.fillRect(0, 0, 256, 128);
  // deeper patches of water, so the bore is not one flat colour
  for (let i = 0; i < 16; i += 1) {
    c.fillStyle = `rgba(20,110,136,${0.18 + Math.random() * 0.3})`;
    c.beginPath();
    c.ellipse(Math.random() * 256, Math.random() * 128, 12 + Math.random() * 40, 8 + Math.random() * 26, Math.random() * 3, 0, Math.PI * 2);
    c.fill();
  }
  // white water racing along the tube
  for (let i = 0; i < 40; i += 1) {
    const x = Math.random() * 256;
    const w = 2 + Math.random() * 9;
    const y = Math.random() * 128;
    const h = 16 + Math.random() * 74;
    c.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.55})`;
    c.fillRect(x, y, w, h);
    if (y + h > 128) c.fillRect(x, 0, w, y + h - 128);
  }
  // long streaks down the bore, which read as water running along the tube
  for (let i = 0; i < 7; i += 1) {
    c.fillStyle = `rgba(255,255,255,${0.12 + Math.random() * 0.24})`;
    c.fillRect(0, Math.random() * 128, 256, 1.5 + Math.random() * 4);
  }
  // one bright band, which maps to a ring racing past the rider
  c.fillStyle = 'rgba(255,255,255,0.5)';
  c.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** The whirlpool turning in the mouth: what pulls a body in. */
let whirlCache = null;
function whirlTexture() {
  // every vent asked for its own copy of the same 256 px spiral: one canvas
  // serves them all, and the texture memory and paint time go away with it
  if (whirlCache) return whirlCache;
  whirlCache = buildWhirlTexture();
  return whirlCache;
}
function buildWhirlTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  c.translate(128, 128);
  c.fillStyle = '#167f9c';
  c.beginPath();
  c.arc(0, 0, 127, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'rgba(238,252,255,0.9)';
  c.lineCap = 'round';
  for (let arm = 0; arm < 5; arm += 1) {
    c.beginPath();
    for (let t = 0; t <= 1.0001; t += 0.02) {
      const a = arm * ((Math.PI * 2) / 5) + t * 3.3;
      const r = 10 + t * 112;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (t === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.lineWidth = 11;
    c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.92)';
  c.beginPath();
  c.arc(0, 0, 13, 0, Math.PI * 2);
  c.fill();
  // a dark rim, so the swirl reads as a hole with water turning in it rather
  // than a sticker on the rock
  c.strokeStyle = '#134a5c';
  c.lineWidth = 9;
  c.beginPath();
  c.arc(0, 0, 119, 0, Math.PI * 2);
  c.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Painted chevrons on the apron, pointing at the mouth. */
function arrowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, 128, 128);
  c.fillStyle = 'rgba(255,255,255,0.88)';
  for (let i = 0; i < 3; i += 1) {
    const y = 30 + i * 32;
    c.beginPath();
    c.moveTo(20, y + 20);
    c.lineTo(64, y - 8);
    c.lineTo(108, y + 20);
    c.lineTo(108, y + 32);
    c.lineTo(64, y + 4);
    c.lineTo(20, y + 32);
    c.closePath();
    c.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A little painted plate: the signs on the stations. */
function ventPlate(parent, x, y, z, w, h, text, bg, fg, yaw = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const c = canvas.getContext('2d');
  c.fillStyle = bg;
  c.fillRect(0, 0, 512, 192);
  c.fillStyle = fg;
  c.fillRect(12, 12, 488, 168);
  c.fillStyle = bg;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const words = text.split(' / ');
  c.font = `900 ${words.length > 1 ? 52 : 64}px sans-serif`;
  words.forEach((line, i) => {
    c.fillText(line, 256, words.length > 1 ? 66 + i * 62 : 100);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  plate.position.set(x, y, z);
  plate.rotation.y = yaw;
  parent.add(plate);
  return plate;
}

function ventVisuals(root) {
  const C = VENT_CONFIG;
  const path = ventPath();
  ventFans.length = 0;
  ventPuffs.length = 0;
  ventBursts.length = 0;
  ventTubeTex = null;
  // Everything the ride draws lives under one group, so a phone can carry a
  // lighter version of the same station: the flume is 175 m of tube and the
  // joints are the draw calls that add up.
  const ventRoot = new THREE.Group();
  ventRoot.name = 'riptide';
  ventRoot.userData.airLiftRoot = true;
  root.add(ventRoot);
  const mobile = parkMobile;

  // ---- the flume over the park: a glassy tube with water running in it
  const curve = new THREE.CatmullRomCurve3(path.pts.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
  const segs = Math.max(80, Math.round(path.length / (mobile ? 2.2 : 1.1)));
  const skin = new THREE.Mesh(
    new THREE.TubeGeometry(curve, segs, C.tube, mobile ? 10 : 14, false),
    new THREE.MeshLambertMaterial({
      color: 0xc8e6ef,
      side: THREE.DoubleSide,
      emissive: 0x0a2630,
    }),
  );
  skin.material.map = null; // set below, once the water texture exists
  skin.castShadow = !mobile;
  skin.receiveShadow = true;
  ventRoot.add(skin);

  // the water itself, an opaque bore inside the shell so the ride reads as a ride
  ventTubeTex = tubeWaterTexture();
  ventTubeTex.repeat.set(Math.max(2, Math.round(path.length / 10)), 1);
  const bore = new THREE.Mesh(
    new THREE.TubeGeometry(curve, segs, C.tube - 0.16, mobile ? 10 : 14, false),
    new THREE.MeshBasicMaterial({ map: ventTubeTex, side: THREE.BackSide }),
  );
  bore.receiveShadow = true;
  ventRoot.add(bore);
  skin.material.map = ventTubeTex;
  skin.material.needsUpdate = true;

  // joints and coloured bands along it, so the speed reads from inside the tube
  const axisZ = new THREE.Vector3(0, 0, 1);
  const ribGeo = new THREE.TorusGeometry(C.tube + 0.05, 0.075, 6, 18);
  const bandGeo = new THREE.TorusGeometry(C.tube + 0.09, 0.12, 6, 18);
  const ribStep = mobile ? 7.5 : 3.4;
  const bands = [0xff7a55, 0xffd75e, 0xf4fbff, 0x2fb8c9];
  let bandAt = 0;
  for (let d = 2; d < path.length - 1; d += ribStep) {
    const p = ventSample(d);
    const rib = new THREE.Mesh(ribGeo, mat(0xeaf6fa));
    rib.position.set(p.x, p.y, p.z);
    rib.quaternion.setFromUnitVectors(axisZ, new THREE.Vector3(p.tx, p.ty, p.tz).normalize());
    ventRoot.add(rib);
    if (Math.round(d / ribStep) % (mobile ? 8 : 5) === 0) {
      const band = new THREE.Mesh(bandGeo, mat(bands[bandAt % bands.length]));
      bandAt += 1;
      band.position.set(p.x, p.y, p.z);
      band.quaternion.copy(rib.quaternion);
      ventRoot.add(band);
    }
  }

  // timber trestles down to the deck, wherever one can stand on dry land and
  // not in the middle of a station
  for (const spot of ventSupportSpots()) {
    if (poolAt(spot.x, spot.z)) continue;
    if (VENTS.some((v) => Math.hypot(spot.x - v.x, spot.z - v.z) < 9.5)) continue;
    const foot = 0.42;
    cylMesh(ventRoot, spot.x, foot / 2, spot.z, 0.62, 0.8, foot, 0xcdbf9f, 8);
    cylMesh(ventRoot, spot.x, (spot.y - C.tube) / 2, spot.z, 0.22, 0.3, spot.y - C.tube, 0x9c7048, 8);
    if (mobile) continue;
    cylMesh(ventRoot, spot.x, (spot.y - C.tube) * 0.4, spot.z, 0.34, 0.34, 0.2, 0xe8dcc0, 8);
    cylMesh(ventRoot, spot.x, (spot.y - C.tube) * 0.16, spot.z, 0.33, 0.33, 0.16, 0xe8dcc0, 8);
    // a diagonal brace, because a 15 m trestle needs one
    const brace = boxMesh(ventRoot, spot.x + 1.4, (spot.y - C.tube) * 0.55, spot.z, 3.0, 0.14, 0.14, 0x9c7048, { shadow: false });
    brace.rotation.z = 0.55;
  }

  // ---- the two stations: rock grottoes with a wave breaking over the mouth
  const AQUA = 0x2591a6;
  const FOAM = 0xf4fbff;
  const CORAL = 0xff7a55;
  const STONE = [0xa79c8a, 0x8b8377, 0xc2b7a1, 0x6f6a62, 0x808a76, 0x9b8f7d];
  const banner = arrowTexture();
  for (const v of VENTS) {
    const { yaw } = ventFrame(v);
    const g = new THREE.Group();
    g.position.set(v.x, 0, v.z);
    g.rotation.y = yaw;
    ventRoot.add(g);

    const half = C.shaft;
    const outer = half + C.wall;
    const base = 0.36;
    const mouthTop = base + C.mouthH;
    const frontZ = outer - C.wall / 2;

    // wet deck apron, painted rather than taped off
    const pad = boxMesh(g, 0, base / 2, 0, 9.6, base, 9.6, 0xcfc3ab);
    pad.castShadow = true;
    for (const side of [-1, 1]) {
      boxMesh(g, 0, base + 0.006, side * 4.25, 9.6, 0.014, 0.6, 0x3fb4c8, { shadow: false });
      boxMesh(g, side * 4.25, base + 0.006, 0, 0.6, 0.014, 9.6, 0x3fb4c8, { shadow: false });
    }

    // rockwork: a grotto of boulders heaped round the mouth. The colliders are
    // invisible, so this is the only thing standing there: a cave with a ride
    // in it, not a shed with a door in it.
    const rockLump = (x, y, z, sx, sy, sz, tone, spin = 0) => {
      const rock = new THREE.Mesh(new THREE.SphereGeometry(1, 7, 5), mat(STONE[tone]));
      rock.position.set(x, y, z);
      rock.scale.set(sx, sy, sz);
      rock.rotation.set(spin * 0.35, spin, spin * 0.3);
      rock.castShadow = !mobile;
      rock.receiveShadow = true;
      g.add(rock);
    };
    // the mass: the cliff over the mouth, a buttress either side, rock behind
    rockLump(0, 7.7, -0.5, 3.0, 3.5, 1.6, 0, 0.1);
    rockLump(-3.3, 2.6, 0.1, 1.5, 3.8, 1.8, 1, -0.2);
    rockLump(3.3, 2.6, 0.1, 1.5, 3.8, 1.8, 2, 0.2);
    rockLump(-2.9, 8.0, -0.4, 1.6, 2.6, 1.5, 1, 0.3);
    rockLump(2.9, 8.0, -0.4, 1.6, 2.6, 1.5, 3, -0.3);
    rockLump(0, 4.5, -2.0, 3.2, 4.5, 1.7, 3, -0.1);
    rockLump(0, 4.55, 1.45, 2.15, 0.8, 1.15, 2, 0.05); // the lip over the mouth
    // boulders breaking up the face
    //            x     y     z    sx    sy    sz  tone  spin
    const lumps = [
      [0, 5.7, 1.45, 1.6, 0.85, 0.8, 2, 0.2],
      [-1.55, 6.4, 1.3, 1.2, 0.8, 0.75, 0, -0.3],
      [1.6, 6.9, 1.3, 1.15, 0.75, 0.7, 1, 0.35],
      [0.2, 7.8, 1.2, 1.5, 0.8, 0.75, 3, -0.15],
      [-1.2, 9.0, 1.0, 1.2, 0.7, 0.7, 0, 0.25],
      [1.3, 9.3, 0.9, 1.1, 0.7, 0.65, 2, -0.25],
      [0, 10.3, 0.8, 1.5, 0.7, 0.75, 1, 0.1],
      [-3.15, 1.2, 1.35, 1.3, 1.15, 1.2, 1, -0.25],
      [3.15, 1.2, 1.35, 1.3, 1.15, 1.2, 2, 0.25],
      [-3.35, 3.1, 1.1, 1.15, 1.05, 1.05, 3, 0.4],
      [3.35, 3.1, 1.1, 1.15, 1.05, 1.05, 1, -0.4],
      [-3.0, 4.7, 1.15, 1.15, 1.0, 1.0, 2, 0.3],
      [3.0, 4.9, 1.15, 1.15, 1.0, 1.0, 0, -0.3],
      [-3.5, 1.7, -1.1, 1.35, 1.35, 1.55, 2, 0.2],
      [3.5, 1.7, -1.1, 1.35, 1.35, 1.55, 3, -0.2],
      [-2.2, 9.7, -0.6, 1.3, 0.8, 1.1, 0, -0.2],
      [2.3, 9.6, -0.6, 1.25, 0.8, 1.1, 2, 0.2],
      [-3.95, 0.5, 2.55, 0.8, 0.5, 0.72, 0, 0.6],
      [3.9, 0.55, 2.35, 0.82, 0.55, 0.75, 2, -0.5],
      [-4.35, 0.42, 0.35, 0.62, 0.45, 0.9, 3, 0.3],
      [4.35, 0.46, 0.15, 0.66, 0.5, 0.9, 1, -0.3],
      // the skirt: rock spreading out low and wide, so it is a hill with a cave
      // in it rather than a stack of stones
      [-5.2, 0.95, 0.2, 2.2, 1.2, 2.0, 4, 0.2],
      [5.2, 0.95, 0.2, 2.2, 1.2, 2.0, 3, -0.2],
      [-5.0, 1.05, -2.2, 2.0, 1.3, 1.8, 3, 0.3],
      [5.0, 1.05, -2.2, 2.0, 1.3, 1.8, 5, -0.3],
      [-4.55, 0.9, 2.0, 1.6, 1.0, 1.5, 1, -0.4],
      [4.55, 0.9, 2.0, 1.6, 1.0, 1.5, 2, 0.4],
      [-3.9, 1.9, -3.4, 1.8, 1.5, 1.6, 0, 0.2],
      [3.9, 1.9, -3.4, 1.8, 1.5, 1.6, 4, -0.2],
      [-2.4, 3.0, -3.2, 1.9, 1.7, 1.6, 5, 0.35],
      [2.4, 3.0, -3.2, 1.9, 1.7, 1.6, 0, -0.35],
      [0, 2.6, -3.6, 2.8, 1.9, 1.6, 4, 0.1],
      [-4.9, 2.7, -1.2, 1.6, 1.5, 1.7, 3, -0.25],
      [4.9, 2.7, -1.2, 1.6, 1.5, 1.7, 1, 0.25],
    ];
    for (const b of lumps) rockLump(b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7]);
    // foam breaking over the top of the grotto
    for (let i = 0; i < 3; i += 1) {
      const foam = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mat(FOAM));
      foam.position.set(-0.85 + i * 0.9, 11.15, 0.45 - i * 0.15);
      foam.scale.set(0.95, 0.42, 0.8);
      g.add(foam);
    }

    // the wave curling over the mouth: the ride's face, from either end of the park
    const archR = 2.4;
    const archZ = frontZ + 0.85;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.46, 8, mobile ? 16 : 24, Math.PI), mat(AQUA));
    arch.position.set(0, C.mouthY + 0.1, archZ);
    arch.rotation.z = -0.05;
    arch.scale.y = 1.05;
    arch.castShadow = !mobile;
    g.add(arch);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.2, 6, mobile ? 14 : 22, Math.PI), mat(FOAM));
    lip.position.set(0, C.mouthY + 0.26, archZ + 0.26);
    lip.rotation.z = -0.05;
    lip.scale.y = 1.05;
    g.add(lip);
    for (let i = -1; i <= 1; i += 1) {
      const curl = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mat(FOAM));
      curl.position.set(i * 0.95, C.mouthY + archR + 0.16, archZ + 0.12);
      curl.scale.set(0.7, 0.34, 0.5);
      g.add(curl);
    }
    for (const side of [-1, 1]) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.18, 7, 5), mat(FOAM));
      drop.position.set(side * 2.3, C.mouthY + 0.25, archZ + 0.16);
      g.add(drop);
      // the pillars the wave breaks on, and the plates at eye height
      cylMesh(g, side * archR, 1.15, archZ, 0.42, 0.5, 2.3, 0xb2a58c, 8);
      ventPlate(g, side * archR, 1.58, archZ + 0.44, 1.15, 0.86, side < 0 ? 'STEP / IN' : 'HOLD / ON',
        side < 0 ? '#0d3540' : '#7a2f1c', side < 0 ? '#f4fbff' : '#ffd9cc');
    }

    // the whirlpool in the mouth, turning all day and faster while it has a body
    const throat = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.14, 6, 22), mat(0x14596b));
    throat.position.set(0, C.mouthY, frontZ - 0.22);
    g.add(throat);
    const fan = new THREE.Group();
    fan.position.set(0, C.mouthY, frontZ - 0.9);
    const swirl = new THREE.Mesh(
      new THREE.CircleGeometry(1.32, mobile ? 16 : 26),
      new THREE.MeshBasicMaterial({ map: whirlTexture(), transparent: true }),
    );
    fan.add(swirl);
    g.add(fan);
    ventFans.push({ mesh: fan, vent: v.id, dir: 1 });

    // water haze spilling out of the mouth, and rings riding it
    for (let i = 0; i < (mobile ? 1 : 3); i += 1) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.045, 5, 18),
        new THREE.MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.22, depthWrite: false }),
      );
      ring.position.set(0, C.mouthY, frontZ + 1.2);
      g.add(ring);
      ventPuffs.push({ mesh: ring, vent: v.id, base: frontZ + 1.2, offset: i / 3 });
    }

    // the burst ring, fired when a body is thrown out of here
    const burst = new THREE.Mesh(
      new THREE.TorusGeometry(1.2, 0.12, 6, 22),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
    );
    burst.position.set(0, C.mouthY, frontZ + 0.5);
    g.add(burst);
    ventBursts.push({ mesh: burst, vent: v.id });

    // painted chevrons on the apron, pointing in to the mouth
    const arrow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.6),
      new THREE.MeshBasicMaterial({ map: banner, transparent: true, depthWrite: false }),
    );
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.set(0, base + 0.016, frontZ + 2.15);
    g.add(arrow);

    // queue rails funnelling to the gate, planters and palms either side
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i += 1) {
        cylMesh(g, side * 3.25, base + 0.55, frontZ + 0.2 + i * 1.0, 0.07, 0.07, 1.1, AQUA, 6);
        cylMesh(g, side * 3.25, base + 1.14, frontZ + 0.2 + i * 1.0, 0.12, 0.12, 0.1, FOAM, 6);
      }
      boxMesh(g, side * 3.25, base + 0.95, frontZ + 1.2, 0.06, 0.06, 2.1, 0xdfe9ee, { shadow: false });
      boxMesh(g, side * 4.35, base + 0.3, frontZ + 0.85, 1.15, 0.6, 1.15, 0xa8997d);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mat(0x4f9e54));
      bush.position.set(side * 4.35, base + 0.95, frontZ + 0.85);
      bush.scale.set(0.6, 0.5, 0.6);
      g.add(bush);
      palm(g, side * 4.4, frontZ - 1.4, 4.4 + (side > 0 ? 0.6 : 0), side * 0.1);
    }

    // the name over the wave, mounted proud of the rock on two short arms
    for (const side of [-1, 1]) {
      boxMesh(g, side * 1.5, 6.35, frontZ + 0.72, 0.14, 0.14, 0.62, 0x6b5a45, { shadow: false });
    }
    ventPlate(g, 0, 6.35, frontZ + 1.03, 3.9, 1.05, v.sign, '#0d3540', '#ffd75e');
  }
}

function parkStatics() {
  const out = [];
  const box = (x, y, z, hx, hy, hz, color, extra = {}) =>
    out.push({ pos: { x, y, z }, half: { x: hx, y: hy, z: hz }, color, ...extra });

  // ---- the paving: slabs laid between the pools, not across them ----
  // The deck is solid everywhere there is deck, and the basins are real holes in
  // it, so a body in the deep end is genuinely four metres down.
  // A half-metre band follows the channel closely enough that the deck edge lands
  // on the channel wall; a 4 m band cut a diagonal slice several metres wide and
  // left a strip of missing floor down both banks of the river.
  const GROUND_STEP = 0.5;
  // The channel footprint, rasterised once at the paving's own resolution.
  // riverSpansInBand walks the whole path on every call, which is far too slow to
  // ask for two hundred half-metre bands.
  const CELL = GROUND_STEP;
  const gx = Math.round((PARK_GROUND.xMax - PARK_GROUND.xMin) / CELL);
  const gz = Math.round((PARK_GROUND.zMax - PARK_GROUND.zMin) / CELL);
  const wet = new Uint8Array(gx * gz);
  const wetR = RIVER.width / 2 + RIVER.wall + 0.05;
  const markWet = (wx, wz) => {
    const c0 = Math.max(0, Math.floor((wx - wetR - PARK_GROUND.xMin) / CELL));
    const c1 = Math.min(gx - 1, Math.ceil((wx + wetR - PARK_GROUND.xMin) / CELL));
    const r0 = Math.max(0, Math.floor((wz - wetR - PARK_GROUND.zMin) / CELL));
    const r1 = Math.min(gz - 1, Math.ceil((wz + wetR - PARK_GROUND.zMin) / CELL));
    for (let c = c0; c <= c1; c += 1) {
      const dx = PARK_GROUND.xMin + (c + 0.5) * CELL - wx;
      for (let r = r0; r <= r1; r += 1) {
        const dz = PARK_GROUND.zMin + (r + 0.5) * CELL - wz;
        if (dx * dx + dz * dz <= wetR * wetR) wet[r * gx + c] = 1;
      }
    }
  };
  const channel = riverPath().pts;
  for (let i = 0; i < channel.length; i += 1) markWet(channel[i].x, channel[i].z);
  for (let i = 1; i < channel.length; i += 1) {
    const a = channel[i - 1];
    const b = channel[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL * 0.5)));
    for (let k = 1; k < steps; k += 1) markWet(a.x + ((b.x - a.x) * k) / steps, a.z + ((b.z - a.z) * k) / steps);
  }
  // Paving that runs on unchanged from one band to the next is welded into a
  // single slab, so the fine bands only cost extra colliders along the pool and
  // channel edges where the cut actually changes.
  let open = null;
  const flush = () => {
    if (open) {
      for (const s of open) {
        box((s.a + s.b) / 2, -0.6, (s.z0 + s.z1) / 2, (s.b - s.a) / 2, 0.6, (s.z1 - s.z0) / 2, DECK_COLORS.paving, { visual: false });
      }
    }
    open = null;
  };
  for (let z = PARK_GROUND.zMin; z < PARK_GROUND.zMax; z += GROUND_STEP) {
    const z1 = Math.min(z + GROUND_STEP, PARK_GROUND.zMax);
    // A basin only removes the paving it actually covers. Splitting the band at
    // every basin edge keeps the strip of deck between a pool and the band edge
    // instead of cutting a whole 4 m slot around it (which left holes you could
    // drop through all the way around the pools).
    const edges = [z, z1];
    for (const p of POOLS) {
      if (p.channel) continue;
      // the paving runs right up to the water's edge: cutting the hole wider
      // than the basin left a ring of deck with nothing under it, right where a
      // body lands when it rolls over the coping
      for (const e of [p.z0, p.z1]) if (e > z + 0.001 && e < z1 - 0.001) edges.push(e);
    }
    edges.sort((a, b) => a - b);
    for (let i = 0; i < edges.length - 1; i += 1) {
      const a0 = edges[i];
      const a1 = edges[i + 1];
      if (a1 - a0 < 0.05) continue;
      const hits = POOLS.filter((p) => !p.channel && p.z1 > a0 && p.z0 < a1).sort((a, b) => a.x0 - b.x0);
      let spans = [];
      let x = PARK_GROUND.xMin;
      for (const p of hits) {
        const x0 = Math.max(PARK_GROUND.xMin, p.x0);
        const x1 = Math.min(PARK_GROUND.xMax, p.x1);
        if (x1 <= x) continue;
        if (x0 > x) spans.push([x, x0]);
        x = Math.max(x, x1);
      }
      if (x < PARK_GROUND.xMax) spans.push([x, PARK_GROUND.xMax]);
      // and the channel cuts its own curved footprint out of the deck, cell by
      // cell, so the paving stops at the channel wall instead of at a diagonal
      // chord several metres wide
      const row0 = Math.min(gz - 1, Math.max(0, Math.floor((a0 - PARK_GROUND.zMin) / CELL)));
      const row1 = Math.min(gz - 1, Math.max(0, Math.floor((a1 - 1e-6 - PARK_GROUND.zMin) / CELL)));
      const kept = [];
      for (const [a, b] of spans) {
        const c0 = Math.max(0, Math.floor((a - PARK_GROUND.xMin) / CELL));
        const c1 = Math.min(gx, Math.ceil((b - PARK_GROUND.xMin) / CELL));
        let start = null;
        for (let c = c0; c < c1; c += 1) {
          let soaked = false;
          for (let r = row0; r <= row1 && !soaked; r += 1) if (wet[r * gx + c]) soaked = true;
          if (!soaked && start === null) start = c;
          if ((soaked || c === c1 - 1) && start !== null) {
            const endC = soaked ? c : c1;
            kept.push([PARK_GROUND.xMin + start * CELL, PARK_GROUND.xMin + endC * CELL]);
            start = null;
          }
        }
      }
      spans = kept.filter(([a, b]) => b - a > 0.05);
      const same = open && open.length === spans.length
        && spans.every(([a, b], k) => Math.abs(open[k].a - a) < 1e-6 && Math.abs(open[k].b - b) < 1e-6);
      if (same) {
        for (const s of open) s.z1 = a1;
      } else {
        flush();
        open = spans.map(([a, b]) => ({ a, b, z0: a0, z1: a1 }));
      }
    }
  }
  flush();

  // ---- pool basins: floor slabs, side walls and the coping ring ----
  for (const p of POOLS) {
    if (p.channel) continue; // the river builds its own walls from its path
    const cx = (p.x0 + p.x1) / 2;
    const cz = (p.z0 + p.z1) / 2;
    const hx = (p.x1 - p.x0) / 2;
    const hz = (p.z1 - p.z0) / 2;
    // The basin wall stops at the deck, not knee height above it. A raised rim
    // of any real height is a ledge: the ragdoll slides to the edge, drapes over
    // the lip and stops there instead of falling in, which reads as the pool
    // being fenced off. The rim is kept as a 2 cm coping stone, so the edge still
    // reads and the wall below the water is unchanged.
    const rim = 0.02;
    const depth = rim - p.floor;

    // basin floor, tiled and visible under the water
    box(cx, p.floor - 0.1, cz, hx, 0.1, hz, DECK_COLORS.poolTile);
    // four side walls, from the floor up to the deck
    box(cx, p.floor + depth / 2, p.z0 - 0.12, hx + 0.12, depth / 2, 0.12, 0x5fbcd0);
    box(cx, p.floor + depth / 2, p.z1 + 0.12, hx + 0.12, depth / 2, 0.12, 0x5fbcd0);
    box(p.x0 - 0.12, p.floor + depth / 2, cz, 0.12, depth / 2, hz, 0x5fbcd0);
    box(p.x1 + 0.12, p.floor + depth / 2, cz, 0.12, depth / 2, hz, 0x5fbcd0);

    // the coping: a flush white band at the water's edge, so the deck and the
    // pool meet at one level and a body can slide straight over into the water
    box(cx, rim - 0.06, p.z0 - 0.45, hx + 0.45, 0.06, 0.45, DECK_COLORS.coping);
    box(cx, rim - 0.06, p.z1 + 0.45, hx + 0.45, 0.06, 0.45, DECK_COLORS.coping);
    box(p.x0 - 0.45, rim - 0.06, cz, 0.45, 0.06, hz, DECK_COLORS.coping);
    box(p.x1 + 0.45, rim - 0.06, cz, 0.45, 0.06, hz, DECK_COLORS.coping);
  }

  // Phase 10: the Kraken landing pool's shallow exit steps on the east wall.
  // Three wide tiled treads rise from the pool floor to the deck: the top one
  // sits flush with the coping (a 1 cm step, not a lip), the middle one is just
  // under the surface, the low one is at knee depth. They are ordinary statics
  // with their own visuals, so nothing invisible catches the head or the heels
  // and the existing walk / climb-out code does the work. Only in ordinary
  // Splash World free play.
  if (krakenExitOn) {
    // z 28.0..31.6, x 55.4..58.0 in the landing pool (x 44..58, z 26..38)
    box(57.5, -0.505, 29.8, 0.50, 0.515, 1.80, DECK_COLORS.poolTile);
    box(56.6, -0.67, 29.8, 0.40, 0.33, 1.80, 0x7fd2e6);
    box(55.8, -0.82, 29.8, 0.40, 0.18, 1.80, 0x4fa7bd);
  }

  // ---- the lazy river: channel walls, the island, bridges and exits ----
  riverStatics(box);
  ventStatics(box);

  // ---- the wave pool's beach: a shallow shelf at the west end, so a big swell
  // has somewhere to wash you up where you can stand ----
  {
    const wp = POOLS.find((p) => p.id === WAVE_POOL.id);
    if (wp) {
      box(wp.x0 + 5.5, -0.72, (wp.z0 + wp.z1) / 2, 5.5, 0.36, (wp.z1 - wp.z0) / 2, DECK_COLORS.poolTile);
    }
  }

  // ---- the wave beach's grandstand, bar and pump yard ----
  waveBeachStatics(box);

  // ---- the deep pool's diving platform: a 5 m board and a springboard ----
  {
    const px = 21;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) box(px + sx * 1.9, 2.5, -45.8 + sz * 0.9, 0.16, 2.5, 0.16, 0xdfe6ea, {});
    }
    box(px, 5.0, -45.8, 2.2, 0.18, 1.1, 0xf7f3ea, {});
    box(px, 5.55, -46.8, 2.2, 0.55, 0.1, 0x37b6e8, {});
    for (const sx of [-1, 1]) box(px + sx * 2.15, 5.55, -45.8, 0.1, 0.55, 1.1, 0x37b6e8, {});
    // the board itself, jutting out over the deep end
    box(px, 5.12, -44.2, 0.6, 0.1, 1.6, 0x3fc4e0, {});
    // stairs up the back of the tower
    for (let i = 0; i < 8; i += 1) box(px + 2.5, 0.3 + i * 0.6, -46.9 - i * 0.5, 0.55, 0.08, 0.26, 0xdfe6ea, {});
    // a friendlier springboard on its own little tower
    box(16.4, 3.05, -45.2, 1.5, 0.16, 0.95, 0xf7f3ea, {});
    box(16.4, 3.12, -43.5, 0.55, 0.08, 1.65, 0xffd75e, {});
    for (const sx of [-1, 1]) box(16.4 + sx * 1.3, 1.55, -45.2, 0.14, 1.55, 0.14, 0xdfe6ea, {});
  }

  // ---- the family pool's beach entry: three shallow steps down into it ----
  for (let i = 0; i < 3; i += 1) {
    box(110 + i * 2.2, -0.2 - i * 0.3, -25, 1.1, 0.16, 8.4, 0x9fe0ea, {});
  }

  // ---- towers ----
  for (const t of TOWERS) {
    // four legs, a deck slab and a roof
    const legOff = t.halfW - 0.4;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(t.x + sx * legOff, t.deck / 2, t.z + sz * legOff, 0.34, t.deck / 2, 0.34, 0xdfe6ea, { visual: false });
      }
    }
    box(t.x, t.deck - 0.2, t.z, t.halfW, 0.2, t.halfD, 0xe9e2d2, { visual: false });
    // A low balustrade so the platform reads as a platform — with a gap where a
    // flume leaves the deck. Without the gap the rail walls the slide off at the
    // top and a rider never gets past the first metre.
    const exits = CHUTES.filter((c) => c.from.id === t.id).map((c) => {
      const p0 = c.ride.pts[0];
      return { dx: p0.x - t.x, dz: p0.z - t.z, w: (c.width || 2.4) * 0.5 + 0.55 };
    });
    const railSpans = (along, axis) => {
      let spans = [[-along, along]];
      for (const e of exits) {
        // a rail running along X sits on a +/-Z side, so it needs a gap when the
        // flume leaves over Z (and the other way round) — and the gap goes where
        // the flume's mouth is along the rail, not across it
        const across = axis === 'x' ? e.dz : e.dx;
        const alongDir = axis === 'x' ? e.dx : e.dz;
        if (Math.abs(across) <= Math.abs(alongDir) * 0.6) continue;
        spans = cutSpan(spans, Math.max(-along, Math.min(along, alongDir)), e.w);
      }
      return spans;
    };
    for (const sz of [-1, 1]) {
      for (const [a, b] of railSpans(t.halfW, 'x')) {
        box(t.x + (a + b) / 2, t.deck + 0.55, t.z + sz * (t.halfD - 0.12), (b - a) / 2, 0.55, 0.12, t.accent, { visual: false });
      }
    }
    for (const sx of [-1, 1]) {
      for (const [a, b] of railSpans(t.halfD, 'z')) {
        box(t.x + sx * (t.halfW - 0.12), t.deck + 0.55, t.z + (a + b) / 2, 0.12, 0.55, (b - a) / 2, t.accent, { visual: false });
      }
    }
    // roof canopy posts + canopy slab
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(t.x + sx * (t.halfW - 0.5), (t.deck + t.roof) / 2, t.z + sz * (t.halfD - 0.5), 0.14, (t.roof - t.deck) / 2, 0.14, 0xf7f3ea, { visual: false });
      }
    }
    box(t.x, t.roof, t.z, t.halfW + 0.5, 0.18, t.halfD + 0.5, t.accent, { visual: false });
  }

  // ---- kiosks: a counter with an open front, a solid back and a roof ----
  for (const k of KIOSKS) {
    const front = k.z - k.d / 2;
    // back wall and two side walls
    box(k.x, 1.55, k.z + k.d / 2 - 0.12, k.w / 2, 1.55, 0.12, k.wall);
    box(k.x - k.w / 2 + 0.12, 1.55, k.z, 0.12, 1.55, k.d / 2, k.wall);
    box(k.x + k.w / 2 - 0.12, 1.55, k.z + 0.2, 0.12, 1.55, k.d / 2 - 0.2, k.wall);
    // counter, at hip height, with a little overhang
    box(k.x, 1.05, front + 0.22, k.w / 2, 0.09, 0.34, k.trim);
    // roof
    box(k.x, 3.2, k.z, k.w / 2 + 0.3, 0.16, k.d / 2 + 0.4, k.trim);
    // menu board posts
    box(k.x - k.w / 2 + 0.4, 2.4, front - 0.05, 0.07, 0.7, 0.07, 0x7a7468, { visual: false });
    box(k.x + k.w / 2 - 0.4, 2.4, front - 0.05, 0.07, 0.7, 0.07, 0x7a7468, { visual: false });
  }

  // ---- changing huts + lockers by the entrance ----
  for (let i = 0; i < 4; i += 1) {
    const x = -26 + i * 3.2;
    box(x, 1.3, -18, 1.3, 1.3, 1.5, i % 2 ? 0xe8573f : 0x37b6e8, { visual: false });
    box(x, 2.7, -18, 1.45, 0.12, 1.65, 0xf7f3ea, { decor: true });
  }

  // (The old tipping-bucket base that used to sit at (64, 30) was left behind
  // inside the lazy-river channel after the bucket moved to (123.4, -11.4). It
  // was an invisible solid block that snagged slow floaters on the bend, so it
  // is gone: the live bucket has its own base at PLAY.bucket.)

  // ---- palm planters and park benches are props; fences keep the boundaries -
  // invisible walls stop the body sailing out over the fence into the void
  // Tall, not knee high: the drawn hedge is 1.5 m, but a hard shot clears that
  // and lands on the backdrop grass outside the park. The full pull on this map
  // leaves the sling at 64 m/s and peaks over 30 m, so this wall is 200 m tall:
  // above every arc the level can throw, even a pull aimed straight up.
  const fenceY = 200;
  // the north and south runs have to cover the whole park, not just the part
  // that happens to sit either side of x = 0
  const fenceCx = (PARK_GROUND.xMin + PARK_GROUND.xMax) / 2;
  const fenceCz = (PARK_GROUND.zMin + PARK_GROUND.zMax) / 2;
  const fenceHx = (PARK_GROUND.xMax - PARK_GROUND.xMin) / 2;
  const fenceHz = (PARK_GROUND.zMax - PARK_GROUND.zMin) / 2;
  box(fenceCx, fenceY, PARK_GROUND.zMin + 0.6, fenceHx, fenceY, 0.3, 0x8fbf6a, { visual: false });
  box(fenceCx, fenceY, PARK_GROUND.zMax - 0.6, fenceHx, fenceY, 0.3, 0x8fbf6a, { visual: false });
  box(PARK_GROUND.xMax - 0.6, fenceY, fenceCz, 0.3, fenceY, fenceHz, 0x8fbf6a, { visual: false });
  box(PARK_GROUND.xMin + 0.6, fenceY, fenceCz, 0.3, fenceY, fenceHz, 0x8fbf6a, { visual: false });

  // ---- the toilet bowl: a real funnel floor, ringed in tilted slabs around an
  // open throat, so a body circles on geometry. bowlRide underneath is only the
  // water: it keeps the current moving and lets the slope do the rest ----
  // The funnel itself has no colliders: a ring of slabs would ridge and catch a
  // body mid-orbit. bowlRide holds every limb on the surface by velocity, which
  // is smoother than any approximation of the curve, and the throat stays open.
  const bowlSlope = Math.atan2(BOWL.top - BOWL.base, BOWL.rim - BOWL.neck);
  void bowlSlope;
  // the rim: a low rail around the mouth of the bowl
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * Math.PI * 2;
    out.push({
      pos: { x: BOWL.x + Math.cos(a) * BOWL.rim, y: BOWL.top + 0.45, z: BOWL.z + Math.sin(a) * BOWL.rim },
      half: { x: 0.12, y: 0.5, z: (Math.PI * BOWL.rim) / 20 + 0.05 },
      quat: { x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) },
      friction: 0.2,
      color: 0xf7f3ea,
      visual: false,
    });
  }

  // ---- kiddie cove: a low fence with a gate, three mini slides and the
  // mushroom fountain ----
  const fence = (x0, x1, z0, z1) => out.push({
    pos: { x: (x0 + x1) / 2, y: COVE.wall / 2, z: (z0 + z1) / 2 },
    half: { x: Math.max(0.15, (x1 - x0) / 2), y: COVE.wall / 2, z: Math.max(0.15, (z1 - z0) / 2) },
    color: 0x37b6e8,
    visual: false,
  });
  fence(COVE.x0, COVE.gate.x - COVE.gate.half, COVE.z1 - 0.15, COVE.z1 + 0.15);
  fence(COVE.gate.x + COVE.gate.half, COVE.x1, COVE.z1 - 0.15, COVE.z1 + 0.15);
  fence(COVE.x0, COVE.x1, COVE.z0 - 0.15, COVE.z0 + 0.15);
  fence(COVE.x0 - 0.15, COVE.x0 + 0.15, COVE.z0, COVE.z1);
  fence(COVE.x1 - 0.15, COVE.x1 + 0.15, COVE.z0, COVE.z1);
  // the two mini slide towers stand on the deck behind the pool
  for (const [mx, mz, hgt] of [[104, -53.6, 2.3], [109, -53.0, 2.0]]) {
    out.push({ pos: { x: mx, y: hgt / 2, z: mz }, half: { x: 0.9, y: hgt / 2, z: 0.9 }, color: 0xffd75e });
  }
  // mushroom fountain: a fat stalk with a shade cap over the shallow water
  out.push({ pos: { x: 95.5, y: 0.9, z: -47.5 }, half: { x: 0.55, y: 0.9, z: 0.55 }, radius: 0.55, color: 0x7df0c6 });

  // ---- raised lifeguard chairs: a platform on four posts, a seat and a
  // parasol, so the guards read from the sling and from the air ----
  for (const lg of LIFEGUARDS) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        out.push({
          pos: { x: lg.x + sx * 0.7, y: 1.05, z: lg.z + sz * 0.7 },
          half: { x: 0.08, y: 1.05, z: 0.08 },
          color: 0xdfe6ea,
          visual: false,
        });
      }
    }
    out.push({ pos: { x: lg.x, y: 2.2, z: lg.z }, half: { x: 0.9, y: 0.09, z: 0.9 }, color: 0xfff3b8, visual: false });
    // seat back
    out.push({ pos: { x: lg.x, y: 2.62, z: lg.z - Math.cos(lg.face) * 0.7 }, half: { x: 0.45, y: 0.42, z: 0.09 }, color: 0xfff3b8, visual: false });
    // parasol post
    out.push({ pos: { x: lg.x, y: 3.4, z: lg.z }, half: { x: 0.05, y: 1.2, z: 0.05 }, color: 0x8a6a45, visual: false });
  }

  // ---- the two slide chutes: generated from their paths, solid but drawn by
  // the scene builder so they can be round and bright ----
  for (const chute of CHUTES) {
    // Phase 5: a near-vertical drop slide pinches a ragdoll between the sharp
    // joins of its floor boxes, so it stalled halfway down. Like the bowl, the
    // drop is carried by ride()'s velocity controller instead of floor boxes;
    // the ride still catches any body that enters the drop's mouth.
    if (chute.kind === 'drop') continue;
    for (const seg of chute.segments) {
      out.push({
        pos: { x: seg.x, y: seg.y, z: seg.z },
        half: { x: seg.hx, y: seg.hy, z: seg.hz },
        quat: seg.quat,
        friction: 0.08,
        grow: 0.04,
        color: chute.color,
        visual: false,
      });
    }
  }

  // ---- the park's furniture: cabanas, gateways, zone signs, parasols, the
  // beach palapas and the tipping bucket's frame ----
  // All of it is drawn by the scene builder, which the physics never sees, so a
  // body walked straight through a cabana's posts and landed on the deck under
  // its roof. These boxes use the same measurements the meshes are built from.
  const cabanaSolid = (x, z) => {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(x + sx * 1.35, 1.2, z + sz * 1.15, 0.1, 1.2, 0.1, 0xf7f3ea, { visual: false });
      }
    }
    // the fabric roof, so you can land on a cabana instead of falling through it
    box(x, 2.75, z, 1.62, 0.45, 1.42, 0xff6b4a, { visual: false, friction: 0.7 });
  };
  for (let i = 0; i < 4; i += 1) cabanaSolid(13 + i * 8.2, 16.6);
  for (let i = 0; i < 5; i += 1) cabanaSolid(149 + i * 8.0, 26.4);
  for (let i = 0; i < 3; i += 1) cabanaSolid(57 + i * 6.4, -45.6);

  // a zone sign: two posts and the board over them
  const signSolid = (x, z, rot, width) => {
    const c = Math.cos(rot || 0);
    const s = Math.sin(rot || 0);
    for (const side of [-1, 1]) {
      const px = side * width * 0.4;
      box(x + px * c, 1.6, z - px * s, 0.14, 1.6, 0.14, 0xf7f3ea, { visual: false });
    }
    box(
      x, 3.1, z,
      Math.abs(c) * width * 0.5 + Math.abs(s) * 0.14,
      width * 0.125,
      Math.abs(s) * width * 0.5 + Math.abs(c) * 0.14,
      0x10222b, { visual: false },
    );
  };
  signSolid(12, -18.4, -Math.PI / 2, 6.4);
  signSolid(146.6, 21.6, -Math.PI / 2, 6.2);
  signSolid(61.8, 33.6, -Math.PI / 2, 6.0);
  signSolid(72, 3.8, -Math.PI / 2, 6.4);
  signSolid(-16.5, -25.5, Math.PI / 2, 6.2);
  signSolid(88, -37.4, 0, 6.2);
  signSolid(40, 21.6, -Math.PI / 2, 6.0);
  signSolid(163, 21.2, Math.PI, 5.8);
  signSolid(22, 37.4, 0, 5.4);
  signSolid(30.4, -33, Math.PI / 2, 6.0);
  signSolid(105.6, -20, Math.PI / 2, 5.8);
  signSolid(76.4, -27.5, -Math.PI / 2, 5.8);

  // a section gateway: two posts, and the beam they carry
  const gatewaySolid = (x, z, span, rot = 0) => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (const side of [-1, 1]) {
      const px = (side * span) / 2;
      box(x + px * c, 2.4, z - px * s, 0.24, 2.4, 0.24, 0xf7f3ea, { visual: false });
      box(x + px * c, 0.24, z - px * s, 0.34, 0.24, 0.34, 0xdfe6ea, { visual: false });
    }
    box(
      x, 4.9, z,
      Math.abs(c) * (span / 2 + 0.3) + Math.abs(s) * 0.24,
      0.3,
      Math.abs(s) * (span / 2 + 0.3) + Math.abs(c) * 0.24,
      0xff6b4a, { visual: false },
    );
  };
  gatewaySolid(70, 35.2, 5.0);
  gatewaySolid(118, 35.2, 5.0);
  gatewaySolid(141.6, 12.5, 4.6);
  gatewaySolid(62.2, 3.8, 5.6, Math.PI / 2);

  // Phase 13: landing-area furniture on the two shoulders beside the throw
  // lane. The centre lane stays clear; the check-in desk and towel cart are the
  // short-shot targets either side.
  box(1.8, 0.55, -7.1, 1.3, 0.55, 0.3, 0x2f8fa8, { visual: false });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(1.8 + sx * 1.15, 1.32, -7.3 + sz * 0.48, 0.07, 1.25, 0.07, 0xf7f3ea, { visual: false });
    }
  }
  box(1.8, 2.58, -7.3, 1.6, 0.11, 0.9, 0xff6b4a, { visual: false });
  box(0.8, 0.62, 7.6, 1.05, 0.62, 0.56, 0x2f8fa8, { visual: false });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(0.8 + sx * 0.95, 1.05, 7.6 + sz * 0.5, 0.055, 1.05, 0.055, 0xf7f3ea, { visual: false });
    }
  }
  box(0.8, 2.12, 7.6, 1.25, 0.08, 0.72, 0xffd75e, { visual: false });

  // a parasol over every food-court table: the pole and the canopy above it
  for (const [x, z] of COURT_SEATS) {
    box(x, 1.5, z, 0.1, 1.5, 0.1, 0xe8e2d4, { visual: false });
    box(x, 3.0, z, 1.32, 0.18, 1.32, 0xff6b4a, { visual: false });
  }

  // the beach palapas, posts and thatch roof
  const palapaSolid = (x, z, r) => {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(x + sx * r * 0.72, 1.3, z + sz * r * 0.72, 0.11, 1.3, 0.11, 0xb08e52, { visual: false });
      }
    }
    box(x, 2.8, z, r * 0.95, 0.3, r * 0.95, 0xb08e52, { visual: false });
  };
  palapaSolid(151.5, -31.2, 2.3);
  palapaSolid(172.5, -31.2, 2.3);
  palapaSolid(141.4, 9.5, 1.9);
  palapaSolid(141.4, -9.5, 1.9);

  // the tipping bucket's frame: four legs and the beams across the top
  {
    const bk = PLAY.bucket;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(bk.x + sx * 2.3, bk.top / 2, bk.z + sz * 2.3, 0.16, bk.top / 2, 0.16, 0xdfe6ea, { visual: false });
      }
      box(bk.x + sx * 2.3, bk.top, bk.z, 0.16, 0.16, 2.3, 0xdfe6ea, { visual: false });
    }
    box(bk.x, bk.top, bk.z, 2.3, 0.16, 0.16, 0xdfe6ea, { visual: false });
  }

  return out;
}

// --------------------------------------------------------------------- chutes
// A chute is a polyline from the tower platform down to a pool. Every segment is
// a thin box laid along the path, rotated to match: a body that lands on one
// keeps sliding because the surface is slick and the path is continuous.
function chutePath(points, width) {
  // Smooth the authored control points, then cut the curve into short segments:
  // one long box per pair would read as a staircase of planks instead of a slide.
  if (points.length > 2) {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
      false,
      'catmullrom',
      0.5,
    );
    const span = curve.getLength();
    const steps = Math.min(96, Math.max(points.length * 4, Math.ceil(span / 1.3)));
    points = curve.getPoints(steps).map((v) => ({ x: v.x, y: v.y, z: v.z }));
  }
  const segments = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    // A right-handed basis down the run: X across the trough, Y out of its
    // floor, Z along it. (Getting the handedness wrong here flattens every
    // segment onto the ground and the slide reads as a staircase.)
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
    const normal = up.clone().addScaledVector(dir, -up.dot(dir));
    if (normal.lengthSq() < 1e-4) normal.set(1, 0, 0);
    normal.normalize();
    const right = new THREE.Vector3().crossVectors(normal, dir).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, normal, dir);
    const quat = new THREE.Quaternion().setFromRotationMatrix(basis);
    segments.push({
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      z: (a.z + b.z) / 2,
      hx: width / 2,
      hy: 0.12,
      hz: len / 2,
      quat: { x: quat.x, y: quat.y, z: quat.z, w: quat.w },
      from: { ...a },
      to: { ...b },
      len,
    });
  }
  return segments;
}

/** Points on a descending helix: the skeleton of every spiral slide. */
function spiralPts(cx, cz, y0, y1, r0, r1, turns, a0, steps) {
  const out = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const a = a0 + t * turns * Math.PI * 2;
    const r = r0 + (r1 - r0) * t;
    out.push({ x: cx + Math.cos(a) * r, y: y0 + (y1 - y0) * t, z: cz + Math.sin(a) * r });
  }
  return out;
}

/** The four lanes of the racer, spaced across its tower platform. */
const RACER_LANES = [78.4, 80.8, 83.2, 85.6];

/** The centreline a rider is carried along: points, downhill tangents, length and
 *  a bounding box wide enough to cheaply reject a body that is nowhere near. */
function rideCurve(segments) {
  const pts = segments.map((s) => ({ x: s.x, y: s.y, z: s.z }));
  const n = pts.length;
  const tans = [];
  for (let i = 0; i < n; i += 1) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const l = Math.hypot(dx, dy, dz) || 1;
    tans.push({ x: dx / l, y: dy / l, z: dz / l });
  }
  let len = 0;
  for (let i = 1; i < n; i += 1) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
  }
  const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const p of pts) {
    box.x0 = Math.min(box.x0, p.x);
    box.x1 = Math.max(box.x1, p.x);
    box.z0 = Math.min(box.z0, p.z);
    box.z1 = Math.max(box.z1, p.z);
    box.y0 = Math.min(box.y0, p.y);
    box.y1 = Math.max(box.y1, p.y);
  }
  return { pts, tans, len, box };
}

export const CHUTES = [
  {
    id: 'kraken-main',
    color: 0xff6b4a,
    width: 2.4,
    from: { id: 'kraken', x: 32, y: 13.4, z: 32 },
    points: [
      { x: 32.0, y: 13.4, z: 30.0 },
      { x: 34.0, y: 12.2, z: 26.0 },
      { x: 39.0, y: 10.2, z: 24.0 },
      { x: 44.0, y: 8.0, z: 26.0 },
      { x: 47.0, y: 5.6, z: 30.0 },
      // Phase 10: a clear final turn. The old path dropped almost straight down
      // at X 51, Z 33 and let go under the surface. The last stretch now sweeps
      // east over the landing pool, turns to face north-to-south and lets go
      // heading out into open water at (55.0, 0.05, 34.0): about three metres of
      // free pool ahead of the runout, clear of the exit steps on the east wall.
      { x: 48.8, y: 4.7, z: 30.6 },
      { x: 50.8, y: 3.8, z: 30.9 },
      { x: 52.8, y: 2.9, z: 31.3 },
      { x: 54.4, y: 2.0, z: 31.9 },
      { x: 55.2, y: 1.0, z: 32.8 },
      { x: 55.0, y: 0.05, z: 34.0 },
    ],
  },
  {
    id: 'minnow-main',
    color: 0x37b6e8,
    width: 2.1,
    from: { id: 'minnow', x: 6, y: 7.6, z: -30 },
    points: [
      { x: 6.0, y: 7.6, z: -28.4 },
      { x: 8.5, y: 6.4, z: -26.0 },
      { x: 12.5, y: 5.0, z: -23.5 },
      { x: 15.4, y: 3.4, z: -20.0 },
      { x: 17.4, y: 1.6, z: -16.2 },
      { x: 18.2, y: 0.2, z: -14.2 },
      { x: 18.4, y: -0.2, z: -12.6 },
    ],
  },
  {
    id: 'cyclone-entry',
    color: 0xc9a4ff,
    width: 2.3,
    from: { id: 'cyclone', x: -36, y: 13.2, z: -20.6 },
    points: [
      { x: -36.0, y: 13.2, z: -20.6 },
      { x: -35.0, y: 12.4, z: -18.0 },
      { x: -33.4, y: 10.8, z: -15.6 },
      { x: -31.8, y: 9.2, z: -14.0 },
      { x: -30.6, y: 8.1, z: -13.2 },
      { x: -29.6, y: 7.6, z: -12.9 },
    ],
  },
  {
    id: 'racer-left',
    color: 0xff6b4a,
    width: 1.9,
    from: { id: 'kraken', x: 30.0, y: 13.4, z: 30.0 },
    points: [
      { x: 30.0, y: 13.4, z: 30.0 },
      { x: 28.5, y: 11.0, z: 26.0 },
      { x: 27.0, y: 8.0, z: 21.4 },
      { x: 25.4, y: 4.6, z: 16.6 },
      { x: 24.2, y: 1.2, z: 12.2 },
      { x: 24.4, y: -0.15, z: 8.4 },
    ],
  },
  {
    id: 'racer-right',
    color: 0x37b6e8,
    width: 1.9,
    from: { id: 'kraken', x: 34.0, y: 13.4, z: 30.0 },
    points: [
      { x: 34.0, y: 13.4, z: 30.0 },
      { x: 33.0, y: 11.0, z: 26.0 },
      { x: 31.5, y: 8.0, z: 21.4 },
      { x: 30.2, y: 4.6, z: 16.6 },
      { x: 29.4, y: 1.2, z: 12.2 },
      { x: 29.4, y: -0.15, z: 8.4 },
    ],
  },
  {
    id: 'minnow-speed',
    color: 0x7df0c6,
    width: 1.8,
    from: { id: 'minnow', x: 4.5, y: 7.6, z: -30.0 },
    points: [
      { x: 4.5, y: 7.6, z: -30.0 },
      { x: 4.0, y: 5.8, z: -27.0 },
      { x: 4.5, y: 3.6, z: -23.0 },
      { x: 5.5, y: 1.0, z: -18.4 },
      // Phase 5: the speed slide used to dump the rider onto the deck at
      // (6, -16.2). It now sweeps east into the main pool, so every slide ends
      // in water like the rest of the park.
      { x: 7.2, y: 0.25, z: -16.2 },
      { x: 10.2, y: 0.0, z: -15.2 },
      { x: 13.6, y: -0.05, z: -14.0 },
      { x: 17.0, y: -0.2, z: -12.6 },
    ],
  },
  {
    id: 'cove-drop',
    color: 0xffd75e,
    width: 1.5,
    from: { id: 'cove', x: 96.0, y: 4.6, z: -54.0 },
    points: [
      { x: 96.0, y: 4.6, z: -53.4 },
      { x: 97.0, y: 3.4, z: -51.0 },
      { x: 98.2, y: 1.8, z: -48.0 },
      { x: 99.0, y: 0.3, z: -46.0 },
      { x: 99.2, y: 0.0, z: -45.4 },
    ],
  },
  {
    id: 'cove-mini-a',
    color: 0xff9ac4,
    width: 1.2,
    from: { id: 'mini-a', x: 104.0, y: 2.3, z: -52.6 },
    points: [
      { x: 104.0, y: 2.3, z: -52.6 },
      { x: 104.6, y: 1.4, z: -49.6 },
      { x: 105.0, y: 0.2, z: -46.4 },
      { x: 105.0, y: 0.0, z: -45.8 },
    ],
  },
  {
    id: 'cove-mini-b',
    color: 0x7df0c6,
    width: 1.2,
    from: { id: 'mini-b', x: 109.0, y: 2.0, z: -52.0 },
    points: [
      { x: 109.0, y: 2.0, z: -52.0 },
      { x: 109.4, y: 1.2, z: -49.0 },
      { x: 109.6, y: 0.2, z: -46.2 },
      { x: 109.6, y: 0.0, z: -45.6 },
    ],
  },
  // ---- the slide yard: a spiral, a tube, a drop, a twister and four lanes ----
  {
    id: 'viper-tube',
    color: 0x2fbf63,
    kind: 'tube',
    width: 2.6,
    maxSpeed: 13,
    from: { id: 'viper', x: 41, y: 13.75, z: 53.15 },
    points: [
      { x: 41.0, y: 13.75, z: 53.15 },
      { x: 42.2, y: 13.0, z: 50.6 },
      { x: 44.2, y: 11.8, z: 48.4 },
      { x: 46.6, y: 10.6, z: 46.6 },
      { x: 48.6, y: 9.4, z: 44.8 },
      { x: 50.4, y: 8.0, z: 42.6 },
      { x: 51.2, y: 6.4, z: 43.6 },
      { x: 50.4, y: 4.8, z: 46.2 },
      { x: 48.6, y: 3.2, z: 47.6 },
      { x: 47.0, y: 1.4, z: 45.4 },
      { x: 46.6, y: -0.2, z: 43.2 },
    ],
  },
  {
    id: 'vertigo-spiral',
    color: 0x37b6e8,
    kind: 'open',
    width: 2.6,
    maxSpeed: 15,
    from: { id: 'vertigo', x: 63, y: 16.6, z: 54.8 },
    points: [
      ...spiralPts(63, 56, 16.6, 5.4, 4.7, 3.4, 1.55, -Math.PI / 2, 13),
      { x: 61.0, y: 3.0, z: 46.6 },
      { x: 58.6, y: 1.4, z: 44.2 },
      { x: 56.0, y: -0.2, z: 43.0 },
    ],
  },
  {
    id: 'twister',
    color: 0xff3b30,
    stripes: [0xff3b30, 0xffd75e],
    kind: 'open',
    width: 2.2,
    maxSpeed: 14,
    from: { id: 'twist', x: 95, y: 12.6, z: 55.2 },
    points: [
      ...spiralPts(95, 57, 12.6, 4.0, 4.2, 2.9, 1.75, -Math.PI / 2, 13),
      { x: 97.0, y: 2.2, z: 45.4 },
      { x: 95.4, y: 0.6, z: 43.8 },
      { x: 95.0, y: -0.2, z: 43.0 },
    ],
  },
  {
    id: 'plummet',
    color: 0xa77bff,
    kind: 'drop',
    width: 2.0,
    maxSpeed: 19,
    launch: true,
    from: { id: 'plummet', x: 110, y: 18.9, z: 54.1 },
    points: [
      { x: 110.0, y: 18.9, z: 54.1 },
      { x: 110.2, y: 18.2, z: 53.2 },
      { x: 110.3, y: 15.8, z: 52.2 },
      { x: 110.4, y: 12.2, z: 50.9 },
      { x: 110.5, y: 8.2, z: 49.5 },
      { x: 110.5, y: 4.4, z: 48.1 },
      { x: 110.5, y: 1.2, z: 46.9 },
    ],
  },
  ...RACER_LANES.map((x, i) => ({
    id: `race-${i + 1}`,
    color: 0xff9a3c,
    kind: 'racer',
    width: 1.5,
    maxSpeed: 16,
    lane: i,
    from: { id: 'racer', x, y: 12.15, z: 54.2 },
    points: [
      { x, y: 12.15, z: 54.2 },
      { x, y: 10.6, z: 53.0 },
      { x, y: 8.8, z: 51.0 },
      { x, y: 6.4, z: 48.8 },
      { x, y: 3.6, z: 46.4 },
      { x, y: 0.8, z: 44.2 },
      { x, y: -0.2, z: 43.0 },
    ],
  })),
  {
    id: 'twin-blue',
    color: 0x37b6e8,
    kind: 'open',
    width: 2.3,
    maxSpeed: 12,
    from: { id: 'twin', x: 2, y: 10.75, z: 23.5 },
    points: [
      ...spiralPts(2, 26, 10.75, 3.4, 2.6, 3.6, 1.05, -Math.PI / 2, 9),
      { x: 0.6, y: 2.6, z: 20.4 },
      { x: 1.0, y: 1.2, z: 18.6 },
      { x: 1.2, y: -0.2, z: 17.4 },
    ],
  },
  {
    id: 'twin-sun',
    color: 0xff3b30,
    stripes: [0xffd75e, 0xff3b30],
    kind: 'open',
    width: 1.9,
    maxSpeed: 13,
    from: { id: 'twin', x: 4.4, y: 10.75, z: 23.5 },
    points: [
      { x: 4.4, y: 10.75, z: 23.5 },
      { x: 4.6, y: 9.2, z: 22.2 },
      { x: 4.6, y: 6.6, z: 20.8 },
      { x: 4.4, y: 3.8, z: 19.4 },
      { x: 4.2, y: 1.2, z: 18.0 },
      { x: 4.0, y: -0.2, z: 17.0 },
    ],
  },
  {
    id: 'kraken-drop',
    color: 0xffd75e,
    width: 2.0,
    from: { id: 'kraken', x: 32, y: 13.4, z: 34 },
    points: [
      { x: 30.0, y: 13.4, z: 34.0 },
      { x: 26.0, y: 12.6, z: 36.5 },
      { x: 22.0, y: 11.4, z: 38.0 },
      { x: 20.0, y: 9.6, z: 35.0 },
      { x: 20.0, y: 7.0, z: 28.0 },
      { x: 20.6, y: 4.0, z: 18.0 },
      { x: 21.0, y: 1.0, z: 12.0 },
      { x: 21.2, y: -0.15, z: 8.2 },
    ],
  },
  // ---- the children's play tower: two little flumes into the paddle pond ----
  {
    id: 'junior-a',
    color: 0xffd75e,
    width: 1.5,
    maxSpeed: 8,
    from: { id: 'junior', x: 111.2, y: 5.0, z: -6.4 },
    points: [
      { x: 111.2, y: 5.0, z: -6.4 },
      { x: 109.8, y: 4.4, z: -5.9 },
      { x: 107.9, y: 3.2, z: -6.2 },
      { x: 106.4, y: 1.8, z: -7.2 },
      { x: 105.6, y: 0.5, z: -8.2 },
      { x: 105.4, y: -0.1, z: -8.8 },
    ],
  },
  {
    id: 'junior-b',
    color: 0x37b6e8,
    width: 1.5,
    maxSpeed: 8,
    from: { id: 'junior', x: 112.6, y: 5.0, z: -9.4 },
    points: [
      { x: 112.6, y: 5.0, z: -9.4 },
      { x: 111.0, y: 4.6, z: -10.0 },
      { x: 109.0, y: 3.4, z: -9.8 },
      { x: 107.4, y: 1.9, z: -9.2 },
      { x: 106.2, y: 0.5, z: -8.6 },
      { x: 105.8, y: -0.1, z: -8.2 },
    ],
  },
].map((c) => {
  const segments = chutePath(c.points, c.width);
  return { ...c, segments, ride: rideCurve(segments) };
});

/** Chute surfaces are slick: a body that touches one keeps going. */
export const CHUTE_FRICTION = 0.08;

// ---------------------------------------------------------------------- props
const TUBE = { x: 0.62, y: 0.18, z: 0.62 };
const LILO = { x: 0.95, y: 0.22, z: 0.22 };
const BALL = 0.42;

/* --------------------------------------------------------- the wave beach */
// The wave pool is the park's destination, so its deck is built like a place
// people spend the day: a terraced stand on the south side looking at the swell,
// a stair at each end, a bar on the east deck and a pump yard behind the
// machine. One description of the stand drives the colliders and the scenery
// both, so every step you can see is a step you can stand on, slide down or
// land on from the sling.
const WAVE_TERRACE = {
  x0: 147.0, x1: 177.0,
  frontZ: -21.2, depth: 2.0, rows: 3, rise: 0.24,
  stairs: 2.2, backZ: -27.6,
};

// The wave machine takes the whole east side of the pool, so the bar goes round
// the corner at the end of the stand and the pump house stands on the north
// deck beside the machine it feeds.
const WAVE_BEACH = {
  bar: { x: 185.2, z: -23.0, halfZ: 1.5, top: 1.1 },
  pump: { x: 184.0, z: 21.0, halfX: 2.6, halfZ: 2.6, top: 2.7 },
  showers: [[145.2, 18.9], [178.8, 18.9], [145.2, -18.9], [178.8, -18.9]],
  flags: [[148, 18.2], [154, 18.2], [160, 18.2], [166, 18.2], [172, 18.2], [178, 18.2]],
};

// Two lifeguard towers on the back of the beach, one at each end of the
// volleyball court. They are the tallest things on the sand, so the beach reads
// as a watched, staffed place from the sling and from the far side of the pool.
const WAVE_TOWERS = [
  { x: 152.5, z: 37.4 },
  { x: 167.5, z: 37.4 },
];

function waveBeachStatics(box) {
  const T = WAVE_TERRACE;
  // the wave machine takes the whole east side: make it the solid wall it looks
  // like, so a shot sent at it thumps off the building instead of the air
  const wp = POOLS.find((p) => p.id === WAVE_POOL.id);
  box(wp.x1 + 3.6, 3.4, (wp.z0 + wp.z1) / 2, 3.2, 3.4, (wp.z1 - wp.z0 - 1) / 2, 0xdfe6ea, { friction: 0.85 });
  const cx = (T.x0 + T.x1) / 2;
  const halfW = (T.x1 - T.x0) / 2;
  // three rows, each a solid step up from the one in front
  for (let i = 0; i < T.rows; i += 1) {
    const top = (i + 1) * T.rise;
    box(cx, top / 2, T.frontZ - (i + 0.5) * T.depth, halfW, top / 2, T.depth / 2,
      DECK_COLORS.terrace, { friction: 0.95 });
  }
  // a stair at each end: six shallow steps, so getting up the top row is a walk
  const STEPS = 6;
  const rise = (T.rows * T.rise) / STEPS;
  const run = (T.rows * T.depth) / STEPS;
  for (const sx of [-1, 1]) {
    const x = sx > 0 ? T.x1 + T.stairs / 2 : T.x0 - T.stairs / 2;
    for (let k = 0; k < STEPS; k += 1) {
      const top = (k + 1) * rise;
      box(x, top / 2, T.frontZ - (k + 0.5) * run, T.stairs / 2, top / 2, run / 2,
        DECK_COLORS.terrace, { friction: 0.95 });
    }
  }
  // the wall behind the top row: high enough to stop a roll, low enough to vault
  box(cx, 0.5, T.backZ, halfW + T.stairs + 0.3, 0.5, 0.18, DECK_COLORS.wall, { friction: 0.9 });
  // the pergola over the top row, on posts tall enough to walk under
  for (const px of [T.x0 + 1.6, cx, T.x1 - 1.6]) {
    for (const pz of [T.backZ + 0.7, T.backZ + 2.0]) {
      box(px, T.rows * T.rise + 1.25, pz, 0.09, 1.25, 0.09, 0xe9e2d2, { friction: 0.8 });
    }
  }
  // showers at the four corners of the deck, where you rinse the sand off
  for (const [x, z] of WAVE_BEACH.showers) box(x, 1.15, z, 0.1, 1.15, 0.1, 0xdfe6ea, { friction: 0.8 });
  // flag poles along the north coping, where the wave state is flown
  for (const [x, z] of WAVE_BEACH.flags) box(x, 2.2, z, 0.07, 2.2, 0.07, 0xf7f3ea, { friction: 0.8 });
  // the pump house: a solid block you can land on, with the machine's guts inside
  const P = WAVE_BEACH.pump;
  box(P.x, P.top / 2, P.z, P.halfX, P.top / 2, P.halfZ, 0xd7d0c2, { friction: 0.92 });
  // the beach bar: a counter, two posts and a roof you can stand on
  const B = WAVE_BEACH.bar;
  box(B.x, B.top / 2, B.z, 0.45, B.top / 2, B.halfZ, 0xe3cfa8, { friction: 0.9 });
  for (const sz of [-1, 1]) {
    box(B.x, 1.35, B.z + sz * (B.halfZ - 0.1), 0.1, 1.35, 0.1, 0xf7f3ea, { friction: 0.8 });
  }
  box(B.x, 2.72, B.z, 1.5, 0.08, B.halfZ + 0.35, 0xff6b4a, { friction: 0.7 });

  // the two lifeguard towers: four legs, a platform to land on, the canopy
  // above it and a ladder at the back. Everything you can see is something you
  // can hit, so a shot at a tower rings off real steel instead of passing through.
  for (const T of WAVE_TOWERS) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(T.x + sx * 0.82, 1.2, T.z + sz * 0.82, 0.09, 1.2, 0.09, 0xf7f3ea, { friction: 0.8 });
      }
    }
    box(T.x, 2.44, T.z, 0.95, 0.07, 0.95, 0xe9e2d2, { friction: 0.9 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        box(T.x + sx * 0.95, 3.65, T.z + sz * 0.95, 0.05, 1.2, 0.05, 0xf7f3ea, { friction: 0.8 });
      }
    }
    box(T.x, 4.85, T.z, 1.15, 0.1, 1.15, 0xff6b4a, { friction: 0.7 });
    for (const sx of [-1, 1]) {
      box(T.x + sx * 0.32, 1.2, T.z + 0.98, 0.045, 1.2, 0.045, 0xdfe6ea, { friction: 0.8 });
    }
  }
}

/** The wave beach's furniture: a sun bed on every terrace row, coolers on the
 *  deck, marker buoys riding the swell, beach toys on the sand and the pump
 *  yard's crates and chlorine. */
function waveBeachProps(add) {
  const T = WAVE_TERRACE;
  const COLORS = [0xf7f3ea, 0xffd75e, 0x37b6e8, 0xff6b4a, 0x7df0c6];

  // a bed on every terrace row: three rows of six, all facing the water
  for (let row = 0; row < T.rows; row += 1) {
    const y = (row + 1) * T.rise + 0.28;
    const z = T.frontZ - (row + 0.5) * T.depth;
    for (let i = 0; i < 6; i += 1) {
      add({
        id: `terraceBed${row + 1}-${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
        pos: { x: 149.6 + i * 4.7, y, z }, rotY: 0,
        half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26,
        // white beds with the odd pale accent, the way a resort pools its towels
        color: [0xfbf9f3, 0xf3efe6, 0xfbf9f3, 0xe6eff4, 0xfbf9f3, 0xf1ece0][i],
        restitution: 0.2, friction: 0.7, bonus: 400,
      });
    }
  }
  // parasols down the top row, so the stand reads as somewhere to spend the day
  for (let i = 0; i < 4; i += 1) {
    add({
      id: `terraceParasol${i + 1}`, type: 'parasol', name: 'PARASOL',
      pos: { x: [152.5, 157.5, 166.5, 171.5][i], y: T.rows * T.rise + 1.5, z: T.frontZ - (T.rows - 0.2) * T.depth },
      half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5,
      // navy-and-white awnings over the top row, like a resort's pool deck
      density: 14, color: [0x1f3557, 0x1f3557, 0x2b4a6f, 0x1f3557][i % 4], stripes: true,
      restitution: 0.2, friction: 0.6, bonus: 450,
    });
  }

  // coolers: the beach day's other essential, on both strips of deck
  const COOLERS = [
    [148.6, -19.9], [154.4, -19.9], [168.4, -19.9], [174.2, -19.9], [178.4, -19.9],
    [147.4, 19.9], [152.8, 19.9], [166.5, 19.9], [176.6, 19.9], [172.0, 19.9],
  ];
  COOLERS.forEach(([x, z], i) => add({
    id: `cooler${i + 1}`, type: 'cooler', name: 'ICE COOLER',
    pos: { x, y: 0.27, z }, half: { x: 0.34, y: 0.24, z: 0.22 }, density: 22,
    color: [0xf2f5f7, 0x6fd6c4, 0xffd75e, 0xff6b4a][i % 4],
    restitution: 0.25, friction: 0.65, bonus: 300,
  }));

  // marker buoys: a line down the deep middle of the pool, riding every swell
  for (let i = 0; i < 8; i += 1) {
    add({
      id: `buoy${i + 1}`, type: 'buoy', name: 'MARKER BUOY',
      // east of the beach shelf, so a buoy never gets pushed under its lip
      pos: { x: 156.5 + Math.floor(i / 2) * 6.6, y: -0.04, z: i % 2 ? 9.5 : -9.5 },
      radius: 0.26, shape: 'ball', density: 10,
      color: i % 2 ? 0xff6b4a : 0xffd75e,
      restitution: 0.5, friction: 0.4, bonus: 350,
    });
  }

  // beach toys on the sand, east of the volleyball court
  for (let i = 0; i < 5; i += 1) {
    add({
      id: `sandBall${i + 1}`, type: 'ball', name: 'BEACH BALL',
      pos: { x: 171.0 + (i % 3) * 2.6, y: 0.44, z: 31.0 + Math.floor(i / 3) * 2.4 },
      radius: BALL, shape: 'ball', density: 9, color: COLORS[i % COLORS.length],
      restitution: 0.62, friction: 0.35, bonus: 400,
    });
  }
  for (let i = 0; i < 4; i += 1) {
    add({
      id: `sandRing${i + 1}`, type: 'tube', name: 'POOL TUBE',
      pos: { x: 169.4 + i * 2.2, y: 0.3, z: 34.8 }, half: TUBE, density: 22,
      color: COLORS[(i + 2) % COLORS.length], restitution: 0.45, friction: 0.5, bonus: 500,
    });
  }

  // the pump yard: service crates, chlorine and the kit for getting up the tower
  const YARD = [
    ['crate', 181.6, 25.0, 0.42],
    ['crate', 182.6, 26.0, 0.42],
    ['crate', 183.8, 25.4, 0.42],
    ['bucket', 184.8, 24.8, 0.24],
    ['bucket', 185.6, 26.2, 0.24],
    ['cooler', 180.8, 24.4, 0.28],
    ['bin', 180.9, 26.8, 0.55],
  ];
  YARD.forEach(([kind, x, z, y], i) => {
    if (kind === 'crate') {
      add({ id: `yardCrate${i + 1}`, type: 'crate', name: 'CRATE', pos: { x, y, z }, half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, bonus: 300 });
    } else if (kind === 'bucket') {
      add({ id: `yardBucket${i + 1}`, type: 'bucket', name: 'DECK BUCKET', pos: { x, y, z }, radius: 0.22, halfHeight: 0.24, density: 8, color: 0xff6b4a, bonus: 160 });
    } else if (kind === 'cooler') {
      add({ id: `yardCooler${i + 1}`, type: 'cooler', name: 'ICE COOLER', pos: { x, y, z }, half: { x: 0.34, y: 0.24, z: 0.22 }, density: 22, color: 0x37b6e8, bonus: 300 });
    } else {
      add({ id: `yardBin${i + 1}`, type: 'bin', name: 'BIN', pos: { x, y, z }, radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, bonus: 250 });
    }
  });
  // chlorine for the pumps: two canisters that go off when the swell is busy
  for (let i = 0; i < 2; i += 1) {
    add({
      id: `waveChlorine${i + 1}`, type: 'barrel', name: 'CHLORINE BARREL',
      pos: { x: 182.2 + i * 1.2, y: 0.7, z: 17.6 },
      half: { x: 0.45, y: 0.7, z: 0.45 }, radius: 0.45, halfHeight: 0.7, density: 60,
      color: 0x8fd8e8, explosive: true, boomKind: 'canister', bonus: 4200, restitution: 0.1,
    });
  }
  // stools at the bar counter
  for (let i = 0; i < 3; i += 1) {
    add({
      id: `barStool${i + 1}`, type: 'chair', name: 'BAR STOOL',
      pos: { x: WAVE_BEACH.bar.x - 1.6, y: 0.46, z: WAVE_BEACH.bar.z - 1.1 + i * 1.1 }, rotY: -Math.PI / 2,
      half: { x: 0.24, y: 0.46, z: 0.24 }, density: 10, color: 0xff6b4a,
      restitution: 0.2, friction: 0.7, bonus: 200,
    });
  }
}

/** The beach around the wave pool: the day-long stuff of a resort beach —
 *  towels spread on the sand, parasols over them, four beds, two picnic tables,
 *  benches along the back, the volleyball court's ball and six inflatables
 *  riding the swell. Every one is a real body wired into the hit and combo
 *  systems, so the busiest corner of the park is also the richest to launch at. */
function waveBeachLifeProps(add) {
  const SANDS = [0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6, 0xff9ac4];

  // towels laid out on the sand, most of them west of the court where the
  // beach is quiet, the rest down the back where the towers watch
  const TOWELS = [
    [152.2, 30.6, 0.0, 0xff6b4a], [153.8, 33.2, 0.22, 0x37b6e8],
    [166.4, 31.6, -0.18, 0xffd75e], [167.8, 34.4, 0.1, 0x7df0c6],
    [148.6, 33.0, 0.15, 0xff9ac4], [174.8, 37.0, 0.3, 0xff6b4a],
    [178.4, 33.0, 0.12, 0x37b6e8],
  ];
  TOWELS.forEach(([x, z, yaw, color], i) => add({
    id: `beachTowel${i + 1}`, type: 'towel', name: 'BEACH TOWEL',
    pos: { x, y: 0.055, z }, rotY: yaw,
    half: { x: 0.62, y: 0.03, z: 0.4 }, density: 8, color,
    restitution: 0.02, friction: 0.9, bonus: 150,
  }));

  // parasols over two of them
  for (const [i, [x, z, color]] of [[151.4, 30.0, 0x1f3557], [167.2, 32.4, 0xff6b4a]].entries()) {
    add({
      id: `sandParasol${i + 1}`, type: 'parasol', name: 'PARASOL',
      pos: { x, y: 1.52, z }, half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5,
      density: 14, color, restitution: 0.2, friction: 0.6, bonus: 450,
    });
  }

  // four more beds on the sand, clear of the cabanas and the court
  for (const [i, [x, z, yaw, color]] of [
    [147.8, 28.6, Math.PI, 0xf7f3ea], [147.8, 31.8, Math.PI, 0xffd75e],
    [146.6, 34.6, Math.PI, 0x37b6e8], [176.4, 28.2, Math.PI, 0xff6b4a],
  ].entries()) {
    add({
      id: `beachLounger${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x, y: 0.36, z }, rotY: yaw,
      half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26, color,
      restitution: 0.2, friction: 0.7, bonus: 350,
    });
  }

  // two picnic tables on the sand, each with its own shade
  for (const [i, [x, z, px, pz, color]] of [
    [150.4, 34.6, 149.4, 34.0, 0xffd75e], [177.2, 38.4, 176.4, 38.4, 0x37b6e8],
  ].entries()) {
    add({
      id: `beachTable${i + 1}`, type: 'table', name: 'BEACH TABLE',
      pos: { x, y: 0.3, z }, half: { x: 0.45, y: 0.3, z: 0.45 },
      density: 30, color: 0xf7f3ea, restitution: 0.2, friction: 0.7,
      bonus: 380,
    });
    add({
      id: `sandTableParasol${i + 1}`, type: 'parasol', name: 'PARASOL',
      pos: { x: px, y: 1.52, z: pz }, half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5,
      density: 14, color, restitution: 0.2, friction: 0.6, bonus: 450,
    });
  }

  // a pair of loose beach chairs at each table: the most-hit things on the sand
  for (const [i, [x, z, color]] of [
    [149.5, 35.45, 0x37b6e8], [151.3, 35.45, 0xffd75e],
    [176.3, 37.4, 0xff6b4a], [178.1, 37.4, 0x7df0c6],
  ].entries()) {
    add({
      id: `beachChair${i + 1}`, type: 'chair', name: 'BEACH CHAIR',
      pos: { x, y: 0.44, z }, half: { x: 0.26, y: 0.44, z: 0.26 },
      density: 10, color, restitution: 0.2, friction: 0.7, bonus: 200,
    });
  }

  // benches across the back of the sand, facing the court
  for (const [i, [x, z]] of [[157.0, 38.6], [163.2, 38.6]].entries()) {
    add({
      id: `beachBench${i + 1}`, type: 'bench', name: 'BENCH',
      pos: { x, y: 0.42, z }, half: { x: 0.9, y: 0.42, z: 0.32 },
      density: 26, color: 0xf2b544, restitution: 0.2, friction: 0.7,
      bonus: 300,
    });
  }

  // a bin at each end of the beach
  for (const [i, [x, z]] of [[145.7, 36.8], [179.8, 34.2]].entries()) {
    add({
      id: `beachBin${i + 1}`, type: 'bin', name: 'BIN',
      pos: { x, y: 0.55, z }, radius: 0.42, halfHeight: 0.55, density: 18,
      color: 0x6fbf5a, restitution: 0.2, friction: 0.65, bonus: 250,
    });
  }

  // the two signs the beach needs: what not to do at the coping, and how the
  // sand works. Both are sling targets like every other sign in the park.
  for (const [id, x, z, yaw, text, bg] of [
    ['dive', 157.0, 17.7, 0, 'NO DIVING', 0x1f6f78],
    ['rules', 145.6, 25.6, 0.25, 'BEACH RULES', 0x2f6f6a],
  ]) {
    add({
      id: `beachSign-${id}`, type: 'parkSign', name: 'PARK SIGN',
      pos: { x, y: 0.85, z }, rotY: yaw,
      half: { x: 1.0, y: 0.85, z: 0.08 }, density: 22,
      signText: text, signBg: bg, signFg: 0xfdf6e6,
      restitution: 0.08, friction: 0.7, bonus: 400,
    });
  }

  // the court's ball, and a spare sitting in the sand by the net
  for (const [i, [x, z]] of [[156.9, 32.4], [165.8, 36.0]].entries()) {
    add({
      id: `volley${i + 1}`, type: 'volley', name: 'VOLLEYBALL',
      pos: { x, y: 0.15, z }, radius: 0.11, shape: 'ball', density: 9,
      color: i ? 0xff6b4a : 0x2f6fae,
      restitution: 0.72, friction: 0.5, bonus: 300,
    });
  }

  // more inflatables riding the swell: rings, balls and two lilos, kept off the
  // buoy lines so the pool reads busy rather than cluttered
  const TUBE_HALF = { x: 0.6, y: 0.22, z: 0.6 };
  for (const [i, [x, z, color]] of [
    [147.4, -2.6, 0xff6b4a], [157.2, 2.2, 0x37b6e8], [160.6, 12.2, 0xffd75e],
    [173.0, -12.6, 0x7df0c6], [176.6, 6.6, 0xff9ac4], [167.4, 13.6, 0xffd75e],
  ].entries()) {
    add({
      id: `waveTube${i + 1}`, type: 'tube', name: 'POOL TUBE',
      pos: { x, y: 0.05, z }, half: TUBE_HALF, density: 22, color,
      restitution: 0.45, friction: 0.5, bonus: 500,
    });
  }
  for (const [i, [x, z]] of [[149.8, 9.2], [172.8, 2.0]].entries()) {
    add({
      id: `waveBall${i + 1}`, type: 'ball', name: 'BEACH BALL',
      pos: { x, y: 0.3, z }, radius: BALL, shape: 'ball', density: 9,
      color: SANDS[(i + 2) % SANDS.length], restitution: 0.62, friction: 0.35, bonus: 400,
    });
  }
  for (const [i, [x, z, color]] of [
    [158.2, -11.4, 0xff9ac4], [164.2, -14.8, 0x7df0c6],
  ].entries()) {
    add({
      id: `waveLilo${i + 1}`, type: 'lilo', name: 'LILO',
      pos: { x, y: 0.12, z }, half: { x: 0.95, y: 0.2, z: 0.22 }, density: 18, color,
      restitution: 0.3, friction: 0.5, bonus: 450,
    });
  }
}

/** The toy yard behind the stand: stacks built to come down in an order. A
 *  crate pyramid, a line of cones, a tower of rings and a stack of chairs, all
 *  real bodies, so one body landing in the middle of them starts a cascade. */
function playYardProps(add) {
  // six crates in a 3-2-1 pyramid
  const P = { x: 157.0, z: -31.6 };
  const CRATES = [
    [-0.8, 0.42], [0, 0.42], [0.8, 0.42],
    [-0.4, 1.24], [0.4, 1.24],
    [0, 2.06],
  ];
  CRATES.forEach(([dx, y], i) => add({
    id: `pyramidCrate${i + 1}`, type: 'crate', name: 'CRATE',
    pos: { x: P.x + dx, y, z: P.z }, half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45,
    color: 0xb08a5a, bonus: 300,
  }));

  // eight deck buckets in a line: hit the first and the rest follow
  for (let i = 0; i < 8; i += 1) {
    add({
      id: `bucketLine${i + 1}`, type: 'bucket', name: 'DECK BUCKET',
      pos: { x: 164.4 + i * 0.78, y: 0.24, z: -32.5 },
      radius: 0.22, halfHeight: 0.24, density: 8, color: [0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6][i % 4], bonus: 160,
    });
  }

  // four rings piled up, ready to bowl off the lawn
  for (let i = 0; i < 4; i += 1) {
    add({
      id: `ringStack${i + 1}`, type: 'tube', name: 'POOL RING',
      pos: { x: 149.6, y: 0.4 + i * 0.72, z: -31.4 }, half: TUBE, density: 22,
      color: [0x37b6e8, 0xffd75e, 0x7df0c6, 0xff6b4a][i],
      restitution: 0.45, friction: 0.5, bonus: 500,
    });
  }

  // three chairs stacked, the way the crew leaves them overnight
  for (let i = 0; i < 3; i += 1) {
    add({
      id: `chairStack${i + 1}`, type: 'chair', name: 'CHAIR',
      pos: { x: 172.6, y: 0.46 + i * 0.9, z: -31.2 },
      half: { x: 0.28, y: 0.44, z: 0.28 }, density: 10, color: 0xf7f3ea,
      restitution: 0.2, friction: 0.7, bonus: 200,
    });
  }
}

/* ---------------------------------------------------- pool-deck detail kit */
/** Is this a clear patch of deck? The detail kit is hand-placed, so this keeps a
 *  ladder or a bench out of a pool, the river, the splash pad and the solid bits
 *  of the park even if a coordinate is a little off. */
export function deckClear(x, z, pad = 0.55) {
  if (poolAt(x, z)) return false;
  const near = riverAt(x, z);
  if (near.inside || near.dist < RIVER.width / 2 + RIVER.wall + 1.0 + pad) return false;
  if (VENTS.some((v) => Math.hypot(x - v.x, z - v.z) < 7.2)) return false;
  if (TOWERS.some((t) => Math.abs(x - t.x) < t.halfW + 0.8 + pad && Math.abs(z - t.z) < t.halfD + 0.8 + pad)) return false;
  if (KIOSKS.some((k) => Math.abs(x - k.x) < k.w / 2 + 0.35 && Math.abs(z - k.z) < k.d / 2 + 0.35)) return false;
  if (x > PLAY.x0 - 0.8 && x < PLAY.x1 + 0.8 && z > PLAY.z0 - 0.8 && z < PLAY.z1 + 0.8) return false;
  // the wave stand's terrace and the stairs at each end are solid step, not deck
  if (x > WAVE_TERRACE.x0 - WAVE_TERRACE.stairs - 0.6 && x < WAVE_TERRACE.x1 + WAVE_TERRACE.stairs + 0.6
    && z < WAVE_TERRACE.frontZ + 0.7 && z > WAVE_TERRACE.backZ - 1.2) return false;
  return true;
}

/** The detail kit: the loose, touchable things a water park leaves about between
 *  swims. Every one is a real Rapier body with a bonus, so they button straight
 *  into the existing hit, combo and break systems — a ladder is something to
 *  clang into, a diving board is something to land on, and a noodle is comedy.
 */
function parkDetailProps(add) {
  const place = (def) => {
    if (deckClear(def.pos.x, def.pos.z)) add(def);
  };

  // ---- pool ladders: the way out of the water, and a thing to fall onto ----
  // `yaw` turns the ladder's open side toward its pool
  const LADDERS = [
    ['mainN', 21.0, 11.0, Math.PI],
    ['mainS', 39.0, -15.0, 0],
    ['waveN', 150.0, 18.2, Math.PI],
    ['waveS', 175.0, -18.2, 0],
    ['familyN', 115.0, -15.3, Math.PI],
    ['deepN', 13.0, -26.8, Math.PI],
    ['kidsN', 57.0, -21.8, Math.PI],
    ['floatW', 76.6, -30.0, Math.PI / 2],
    ['twinW', -7.4, 18.0, Math.PI / 2],
    ['bowlE', -17.6, -16.0, -Math.PI / 2],
    ['juniorN', 110.0, -2.0, Math.PI],
    ['northS', 51.0, 38.8, 0],
    ['raceS', 82.0, 38.8, 0],
    ['plungeS', 110.0, 40.8, 0],
  ];
  for (const [id, x, z, yaw] of LADDERS) {
    place({
      id: `ladder-${id}`, type: 'ladder', name: 'POOL LADDER',
      pos: { x, y: 1.05, z }, rotY: yaw,
      half: { x: 0.38, y: 1.05, z: 0.1 }, density: 26,
      restitution: 0.18, friction: 0.6, bonus: 550,
    });
  }

  // ---- diving boards: three boards over three different pools ----
  // the tip hangs past the coping, so a body landing on it is over the water
  for (const [id, x, z, yaw] of [
    ['main', 30.5, -15.8, -Math.PI / 2],
    ['deep', 18.5, -27.0, Math.PI / 2],
    ['wave', 162.0, 18.6, Math.PI / 2],
  ]) {
    place({
      id: `diveBoard-${id}`, type: 'diveBoard', name: 'DIVING BOARD',
      pos: { x, y: 0.55, z }, rotY: yaw,
      half: { x: 1.5, y: 0.55, z: 0.43 }, density: 30,
      restitution: 0.42, friction: 0.7, bonus: 800,
    });
  }

  // ---- lifeguard kit: a rescue board and a can at the chairs on duty ----
  for (const id of ['lg-main-w', 'lg-deep', 'lg-family', 'lg-float']) {
    const guard = LIFEGUARDS.find((l) => l.id === id);
    if (!guard) continue;
    // the board lies along the guard's sight line, the can sits a stride behind
    const bx = guard.x + Math.cos(guard.face) * 1.35;
    const bz = guard.z + Math.sin(guard.face) * 1.35;
    place({
      id: `rescueBoard-${id}`, type: 'rescueBoard', name: 'RESCUE BOARD',
      pos: { x: bx, y: 0.12, z: bz }, rotY: guard.face + Math.PI / 2,
      half: { x: 1.12, y: 0.1, z: 0.3 }, density: 18,
      restitution: 0.25, friction: 0.7, bonus: 420,
    });
    const cx = guard.x + Math.cos(guard.face + 1.9) * 1.15;
    const cz = guard.z + Math.sin(guard.face + 1.9) * 1.15;
    place({
      id: `rescueCan-${id}`, type: 'rescueCan', name: 'RESCUE CAN',
      pos: { x: cx, y: 0.2, z: cz }, rotY: guard.face + 0.4,
      half: { x: 0.38, y: 0.2, z: 0.2 }, density: 14,
      restitution: 0.4, friction: 0.5, bonus: 360,
    });
  }
  // buckets by the chairs: the thing every guard actually carries
  for (const [id, x, z, c] of [
    ['main-e', 41.0, 11.6, 0xff6b4a], ['wave-e', 175.8, 20.2, 0xffd75e],
    ['pad', 133.4, 1.2, 0x37b6e8], ['slides', 46.6, 39.2, 0x7df0c6],
    ['cove', 96.8, 4.4, 0xff9ac4], ['float', 74.6, -37.2, 0xffd75e],
  ]) {
    place({
      id: `bucket-${id}`, type: 'bucket', name: 'DECK BUCKET',
      pos: { x, y: 0.24, z }, radius: 0.22, halfHeight: 0.24, density: 8,
      color: c, restitution: 0.45, friction: 0.45, bonus: 160,
    });
  }

  // ---- skimmers left lying where the crew put them down ----
  for (const [id, x, z, yaw] of [
    ['main', 45.5, 11.6, 0.4], ['float', 76.4, -38.6, -0.7],
    ['wave', 142.0, -19.8, -0.3],
  ]) {
    place({
      id: `skimmer-${id}`, type: 'skimmer', name: 'POOL SKIMMER',
      pos: { x, y: 0.16, z }, rotY: yaw,
      half: { x: 0.85, y: 0.16, z: 0.2 }, density: 8,
      restitution: 0.35, friction: 0.55, bonus: 240,
    });
  }

  // ---- foam: noodles and kickboards, dropped in twos and threes ----
  // laid out singly, not in piles: a noodle is two metres long, so a heap of
  // them would start the level already tangled
  const FOAM = [
    ['mainA', 24.0, 12.6, 0.1, 'noodle', 0xff6b4a],
    ['mainC', 28.6, 12.6, 0.2, 'kickboard', 0xffd75e],
    ['mainD', 31.0, 13.4, 1.4, 'noodle', 0x37b6e8],
    ['familyA', 118.6, -14.3, 0.3, 'noodle', 0xff9ac4],
    ['familyC', 121.6, -14.4, -0.2, 'kickboard', 0xffd75e],
    ['kidsA', 61.0, -21.6, 0.1, 'noodle', 0xffd75e],
    ['kidsC', 64.6, -21.6, 0.3, 'kickboard', 0xff9ac4],
    ['sandA', 165.0, 29.4, 0.2, 'noodle', 0x37b6e8],
    ['sandC', 168.4, 29.2, -0.3, 'kickboard', 0xffd75e],
    ['sandD', 172.6, 36.4, 1.2, 'noodle', 0xff6b4a],
    ['coveA', 94.8, -35.6, 0.2, 'noodle', 0x7df0c6],
    ['coveC', 104.0, -35.8, -0.2, 'kickboard', 0x37b6e8],
    ['padA', 133.4, 3.6, 0.2, 'noodle', 0x37b6e8],
    ['padC', 136.2, 5.6, 0.3, 'kickboard', 0xff6b4a],
    ['yardA', 60.5, 39.2, 0.1, 'noodle', 0xff9ac4],
    ['yardC', 64.0, 39.3, -0.2, 'kickboard', 0xffd75e],
    ['juniorA', 111.0, -1.9, 0.2, 'noodle', 0x7df0c6],
  ];
  for (const [id, x, z, yaw, kind, color] of FOAM) {
    const noodle = kind === 'noodle';
    place({
      id: `foam-${id}`, type: kind, name: noodle ? 'POOL NOODLE' : 'KICKBOARD',
      pos: { x, y: noodle ? 0.1 : 0.07, z }, rotY: yaw,
      half: noodle ? { x: 1.0, y: 0.1, z: 0.1 } : { x: 0.3, y: 0.07, z: 0.24 },
      density: 6, color, restitution: 0.5, friction: 0.45, bonus: noodle ? 260 : 220,
    });
  }

  // ---- promenade furniture: planters, benches, a table to stand at ----
  for (const [id, x, z, c] of [
    ['gate', 8.0, 23.8, 0x9a958c], ['gate2', 4.0, 26.0, 0xcbb492],
    ['mainE', 46.5, 23.8, 0x9a958c], ['mainW', 14.0, 24.4, 0xb9a98f],
    ['southB', 76.8, -23.0, 0x9a958c],
    ['food', 100.0, 23.8, 0x9a958c], ['waveW', 124.0, 20.0, 0xcbb492],
    ['waveS', 143.5, -21.0, 0x9a958c], ['lawn', 56.0, 7.6, 0xb9a98f],
    ['picnic', 20.0, 40.0, 0x9a958c],
  ]) {
    place({
      id: `detailPlanter-${id}`, type: 'planter', name: 'PLANTER',
      pos: { x, y: 0.4, z }, half: { x: 0.5, y: 0.4, z: 0.5 },
      density: 60, color: c, restitution: 0.15, friction: 0.8, bonus: 500,
    });
  }
  for (const [id, x, z, yaw] of [
    ['gate', -2.0, 26.5, Math.PI], ['mainE', 48.5, 23.0, Math.PI],
    ['southB', 74.6, -24.6, 0],
    ['food', 99.4, 25.6, Math.PI], ['waveW', 128.0, 27.0, Math.PI],
    ['waveS', 141.0, -24.5, 0], ['lawn', 20.0, 24.4, Math.PI],
  ]) {
    place({
      id: `detailBench-${id}`, type: 'bench', name: 'BENCH',
      pos: { x, y: 0.42, z }, rotY: yaw,
      half: { x: 0.9, y: 0.42, z: 0.32 }, density: 26, color: 0xf2b544,
      restitution: 0.2, friction: 0.7, bonus: 300,
    });
  }
  for (const [id, x, z] of [
    ['main', 6.0, 12.4], ['food', 82.0, 24.5],
    ['south', 100.0, -24.9], ['family', 132.5, -29.0], ['yard', 64.0, 33.0],
  ]) {
    place({
      id: `detailTable-${id}`, type: 'table', name: 'POOLSIDE TABLE',
      pos: { x, y: 0.3, z }, half: { x: 0.45, y: 0.3, z: 0.45 },
      density: 30, color: 0xf7f3ea, restitution: 0.2, friction: 0.7,
      bonus: 380,
    });
  }

  // ---- a few more sun beds and bins: the two things every deck runs out of --
  for (const [id, x, z, yaw, c] of [
    ['lawnA', 24.0, 44.0, Math.PI, 0xf7f3ea], ['lawnB', 27.0, 44.0, Math.PI, 0xffd75e],
    ['lawnC', 30.0, 44.0, Math.PI, 0x37b6e8], ['lawnD', 33.0, 44.0, Math.PI, 0x7df0c6],
    ['sandA', 164.0, 27.5, 0, 0xff6b4a], ['sandB', 170.0, 27.5, 0, 0xf7f3ea],
  ]) {
    place({
      id: `detailBed-${id}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x, y: 0.36, z }, rotY: yaw,
      half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26, color: c,
      restitution: 0.2, friction: 0.7, bonus: 350,
    });
  }
  for (const [id, x, z] of [
    ['northA', 82.6, 10.9], ['northB', 100.2, 10.9],
    ['southA', 84.0, 24.6], ['southB', 107.0, 24.6],
  ]) {
    place({
      id: `detailBin-${id}`, type: 'bin', name: 'BIN',
      pos: { x, y: 0.55, z }, radius: 0.42, halfHeight: 0.55, density: 18,
      color: 0x6fbf5a, restitution: 0.2, friction: 0.65, bonus: 250,
    });
  }

  // ---- the signs that keep nobody from running ----
  const SIGNS = [
    ['run', 34.5, 12.2, Math.PI, 'NO RUNNING', 0x1f6f78, 0xfdf6e6],
    ['deep', 15.0, -26.2, Math.PI, 'DEEP END', 0xc94a3a, 0xfff3e4],
    ['pad', 110.0, 4.6, Math.PI, 'SPLASH ZONE', 0xe0a52f, 0x21323a],
    ['wave', 160.0, 19.4, Math.PI, 'WAVE POOL', 0x1f6f78, 0xfdf6e6],
    ['cove', 88.0, -36.2, Math.PI, 'KIDDIE COVE', 0x2f8f8a, 0xfff3e4],
    ['float', 80.0, -22.6, Math.PI, 'TUBE HUT', 0x9b5ad8, 0xfdf6e6],
    ['showers', 143.0, 18.8, Math.PI, 'SHOWERS', 0x1f6f78, 0xfdf6e6],
    ['firstaid', 80.5, 12.4, Math.PI, 'FIRST AID', 0xc94a3a, 0xfff3e4],
    ['yard', 72.0, 39.4, Math.PI, 'SLIDE YARD', 0xe0a52f, 0x21323a],
  ];
  for (const [id, x, z, yaw, text, bg, fg] of SIGNS) {
    place({
      id: `parkSign-${id}`, type: 'parkSign', name: `${text} SIGN`,
      pos: { x, y: 0.85, z }, rotY: yaw,
      half: { x: 1.0, y: 0.85, z: 0.1 }, density: 16,
      signText: text, signBg: bg, signFg: fg,
      restitution: 0.2, friction: 0.65, bonus: 420,
    });
  }

  // ---- the zone signs: one wide board over each district entrance. They used to
  // be scenery; they are real props now, so a body that reaches one takes it apart.
  const addZoneSign = (id, x, z, text, bg, rot, width) => {
    place({
      id: `zoneSign-${id}`, type: 'zoneSign', name: `${text} SIGN`,
      pos: { x, y: 1.95, z }, rotY: rot,
      half: { x: width / 2, y: 1.95, z: 0.12 }, density: 22,
      signText: text, signBg: bg, signFg: 0x10222b,
      restitution: 0.05, friction: 0.7, bonus: 700, breakable: 'sign', kinematic: true,
    });
  };
  const ZONE_SIGNS = [
    ['main', 12, -18.4, 'MAIN POOL', 0x37b6e8, -Math.PI / 2, 6.4],
    ['wave', 146.6, 21.6, 'WAVE POOL', 0x37b6e8, -Math.PI / 2, 6.2],
    ['kraken', 61.8, 33.6, 'KRAKEN SLIDE', 0xff6b4a, -Math.PI / 2, 6.0],
    ['food', 72, 3.8, 'FOOD COURT', 0xffd75e, -Math.PI / 2, 6.4],
    ['bowl', -16.5, -25.5, 'THE BOWL', 0xc9a4ff, Math.PI * 0.5, 6.2],
    ['cove', 88, -37.4, 'KIDDIE COVE', 0xff9ac4, 0, 6.2],
    ['towers', 40, 21.6, 'SLIDE TOWERS', 0xff6b4a, -Math.PI / 2, 6.0],
    ['beach', 163, 21.2, 'BEACH CLUB', 0xf0e0b4, Math.PI, 5.8],
    ['picnic', 22, 37.4, 'PICNIC LAWN', 0x74c15a, 0, 5.4],
    ['deep', 30.4, -33, 'THE DEEP END', 0x1f7fa8, Math.PI * 0.5, 6.0],
    ['family', 105.6, -20, 'FAMILY POOL', 0x64d6ea, Math.PI * 0.5, 5.8],
    ['float', 76.4, -27.5, 'FLOAT ZONE', 0xff9ac4, -Math.PI * 0.5, 5.8],
    ['splash', 121, 22.6, 'SPLASH PAD', 0x7df0c6, 0, 6.4],
  ];
  for (const [id, x, z, text, bg, rot, width] of ZONE_SIGNS) addZoneSign(id, x, z, text, bg, rot, width);
  // the lazy river's own signs, set back from the bank so they read from the water
  const riverSign = (id, x, z, text, bg, width) => {
    const at = riverAt(x, z);
    if (at.dist > 12) return;
    const dx = x - at.x;
    const dz = z - at.z;
    const len = Math.hypot(dx, dz) || 1;
    const off = RIVER.width / 2 + RIVER.wall + 2.6;
    addZoneSign(id, at.x + (dx / len) * off, at.z + (dz / len) * off, text, bg, Math.atan2(-dx / len, -dz / len), width);
  };
  riverSign('riverA', 66, 36, 'LAZY RIVER', 0x37b6e8, 7.0);
  riverSign('riverB', 140, -42, 'LAZY RIVER', 0x37b6e8, 6.8);
  riverSign('riverIn', 112, -53, 'RIVER ENTRY', 0xffd75e, 5.6);
  riverSign('riverOut', 88, -53, 'RIVER EXIT', 0x7df0c6, 5.6);

  // ---- concession stock: crates of soda stacked where the staff leave them --
  const CRATES = [
    ['foodA', 87.0, 10.5, 0.18, 0xd94b3f], ['foodA2', 87.0, 10.5, 0.5, 0x2f6f9e],
    ['foodB', 95.0, 10.5, 0.18, 0x2f6f9e], ['foodC', 104.0, 10.5, 0.18, 0x8a4a1f],
    ['foodC2', 104.0, 10.5, 0.5, 0xd94b3f], ['foodD', 110.5, 10.5, 0.18, 0xd94b3f],
    ['southA', 89.5, 24.6, 0.18, 0x2f6f9e], ['southB', 98.0, 24.6, 0.18, 0xd94b3f],
    ['cart', 12.0, 14.4, 0.18, 0x2f6f9e], ['cart2', 12.0, 15.2, 0.18, 0xd94b3f],
  ];
  for (const [id, x, z, y, c] of CRATES) {
    place({
      id: `soda-${id}`, type: 'sodaCrate', name: 'SODA CRATE',
      pos: { x, y, z }, rotY: (x * 1.7) % 1.2,
      half: { x: 0.3, y: 0.17, z: 0.22 }, density: 10, color: c,
      restitution: 0.3, friction: 0.6, bonus: 200,
    });
  }
}

/* ----------------------------------------------------- park-wide dressing */
// One compact kit of things worth hitting, dropped in every district. Each
// cluster mixes a light prop, something solid and something that breaks, so no
// part of the park is a place you can only look at.
const DRESS_KIT = {
  cone: { type: 'cone', name: 'CONE', radius: 0.26, halfHeight: 0.32, density: 8, color: 0xff6b4a, y: 0.34, bonus: 150 },
  board: { type: 'board', name: 'A-BOARD', half: { x: 0.42, y: 0.62, z: 0.3 }, density: 12, color: 0xffd75e, y: 0.64, bonus: 250 },
  bin: { type: 'bin', name: 'BIN', radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, y: 0.57, bonus: 250 },
  crate: { type: 'crate', name: 'CRATE', half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, y: 0.42, bonus: 300 },
  ball: { type: 'ball', name: 'BEACH BALL', radius: BALL, shape: 'ball', density: 9, color: 0xffd75e, y: 0.44, bonus: 400, restitution: 0.62, friction: 0.35 },
  tube: { type: 'tube', name: 'POOL RING', half: TUBE, density: 22, color: 0x37b6e8, y: 0.3, bonus: 500, restitution: 0.45, friction: 0.5 },
  cooler: { type: 'cooler', name: 'ICE COOLER', half: { x: 0.34, y: 0.24, z: 0.22 }, density: 22, color: 0xf2f5f7, y: 0.27, bonus: 300 },
  barrel: { type: 'barrel', name: 'CHLORINE BARREL', half: { x: 0.45, y: 0.7, z: 0.45 }, radius: 0.45, halfHeight: 0.7, density: 60, color: 0x8fd8e8, y: 0.72, explosive: true, boomKind: 'canister', bonus: 4200 },
  chair: { type: 'chair', name: 'CHAIR', half: { x: 0.28, y: 0.44, z: 0.28 }, density: 10, color: 0xf7f3ea, y: 0.46, bonus: 200 },
  towel: { type: 'towel', name: 'BEACH TOWEL', half: { x: 0.42, y: 0.05, z: 0.31 }, density: 4, color: 0xffd75e, y: 0.06, bonus: 200 },
  bucket: { type: 'bucket', name: 'DECK BUCKET', radius: 0.22, halfHeight: 0.2, density: 6, color: 0xff6b4a, y: 0.22, bonus: 180 },
};

function parkDressingProps(add) {
  const KIT_COLORS = [0xffd75e, 0x37b6e8, 0xff6b4a, 0x7df0c6, 0xff9ac4];
  // One cluster per district, spread over the park: the arrival plaza, both
  // pool terraces, the food court, the lagoon, the cove, the deep end, the
  // family pool, the float zone, the slide yard, the picnic lawn, the bowl,
  // the promenades and both wave-beach strips.
  const CLUSTERS = [
    { id: 'gate', x: -6.0, z: 8.0, items: ['cooler', 'tube', 'towel', 'bin'] },
    { id: 'gate2', x: -3.5, z: -5.5, items: ['crate', 'ball', 'cooler'] },
    { id: 'mainN', x: 24.0, z: 30.0, items: ['crate', 'bin', 'ball', 'cooler'] },
    { id: 'mainS', x: 36.0, z: -22.5, items: ['bucket', 'towel', 'cooler', 'tube'] },
    { id: 'food', x: 66.0, z: 9.0, items: ['crate', 'bin', 'cooler'] },
    { id: 'food2', x: 84.0, z: 6.0, items: ['bucket', 'towel', 'ball'] },
    { id: 'lagoon', x: 78.0, z: -46.0, items: ['ball', 'tube', 'bin'] },
    { id: 'cove', x: 88.0, z: -49.0, items: ['ball', 'cooler', 'towel'] },
    { id: 'deep', x: 33.0, z: -34.0, items: ['cooler', 'chair', 'bin'] },
    { id: 'family', x: 118.0, z: -13.0, items: ['tube', 'ball', 'cooler'] },
    { id: 'float', x: 86.0, z: -21.0, items: ['tube', 'tube', 'ball'] },
    { id: 'slides', x: 72.0, z: 44.0, items: ['cooler', 'towel', 'crate'] },
    { id: 'picnic', x: 28.0, z: 40.0, items: ['crate', 'bin', 'ball', 'chair'] },
    { id: 'bowl', x: -27.0, z: -28.0, items: ['crate', 'barrel', 'bucket', 'bin'] },
    { id: 'waveN', x: 165.0, z: 19.8, items: ['bin', 'ball', 'bucket'] },
    { id: 'waveS', x: 170.0, z: -20.6, items: ['bin', 'towel', 'cooler'] },
    { id: 'river', x: 70.0, z: -48.0, items: ['bin', 'cooler', 'ball'] },
    { id: 'launcher', x: 4.0, z: 10.0, items: ['cooler', 'tube', 'ball'] },
  ];
  let n = 0;
  CLUSTERS.forEach((c, ci) => {
    // a phone keeps every other cluster: the park stays dressed, with half the
    // loose furniture to simulate, draw and shadow
    if (parkMobile && ci % 2 === 1) return;
    c.items.forEach((kind, i) => {
      const kit = DRESS_KIT[kind];
      if (!kit) return;
      n += 1;
      // a ring, so a four-item cluster never drops two things in one spot
      const angle = (i / c.items.length) * Math.PI * 2 + 0.7;
      const radius = 1.05 + (i % 2) * 0.3;
      const color = Array.isArray(kit.color) ? kit.color[i % kit.color.length] : KIT_COLORS[(n + i) % KIT_COLORS.length];
      add({
        ...kit,
        id: `dress-${c.id}-${i + 1}`,
        color: kind === 'crate' || kind === 'bin' || kind === 'barrel' ? kit.color : color,
        pos: { x: c.x + Math.cos(angle) * radius, y: kit.y, z: c.z + Math.sin(angle) * radius },
      });
    });
  });
}

/* ---------------------------------------- the park's interaction kit (S23) */
// The water park had the water, the crowd and the toys, but not Urban Jungle's
// spread of things to hit: 24 explosives against the street's 63, and decks with
// only scenery on them. This kit is what a real water park leaves about — drink
// stock and rubbish behind the counters, gas for the burners, chlorine and hose
// kit round the plant, towel and jacket stations by every pool, inflatables
// waiting on the lawns. Every one is an ordinary park prop, so it shoves,
// breaks, pays and chains through the systems the park already had. The colours
// and the words stay the park's own: awnings, foam, teal canisters.
const PARK_KIT = {
  crate: { type: 'crate', name: 'CRATE', half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, y: 0.42, bonus: 300 },
  barrier: { type: 'barrier', name: 'BARRIER', half: { x: 0.8, y: 0.5, z: 0.16 }, density: 14, color: 0xe0457e, y: 0.52, bonus: 260 },
  bin: { type: 'bin', name: 'BIN', radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, y: 0.57, bonus: 250 },
  bench: { type: 'bench', name: 'BENCH', half: { x: 0.9, y: 0.42, z: 0.32 }, density: 26, color: 0xf2b544, y: 0.44, bonus: 300 },
  planter: { type: 'planter', name: 'PLANTER', half: { x: 0.55, y: 0.45, z: 0.55 }, density: 26, color: 0x3f7a4a, y: 0.47, bonus: 320 },
  board: { type: 'board', name: 'A-BOARD', half: { x: 0.42, y: 0.62, z: 0.3 }, density: 12, color: 0xffd75e, y: 0.64, bonus: 250 },
  cone: { type: 'cone', name: 'CONE', radius: 0.26, halfHeight: 0.32, density: 8, color: 0xff6b4a, y: 0.34, bonus: 150 },
  chair: { type: 'chair', name: 'CHAIR', half: { x: 0.28, y: 0.44, z: 0.28 }, density: 10, color: 0xf7f3ea, y: 0.46, bonus: 200 },
  table: { type: 'table', name: 'PICNIC TABLE', half: { x: 1.0, y: 0.42, z: 1.0 }, density: 30, color: 0xf7f3ea, y: 0.44, bonus: 400 },
  parasol: { type: 'parasol', name: 'PARASOL', half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5, density: 14, color: 0xff6b4a, y: 1.5, bonus: 450 },
  cooler: { type: 'cooler', name: 'ICE COOLER', half: { x: 0.34, y: 0.24, z: 0.22 }, density: 22, color: 0xf2f5f7, y: 0.26, bonus: 300 },
  soda: { type: 'sodaCrate', name: 'SODA CRATE', half: { x: 0.3, y: 0.17, z: 0.22 }, density: 10, color: 0x2f6f9e, y: 0.19, bonus: 200 },
  pallet: { type: 'pallet', name: 'PALLET', half: { x: 0.62, y: 0.12, z: 0.5 }, density: 12, color: 0xc9a06a, y: 0.14, bonus: 220 },
  towel: { type: 'towel', name: 'BEACH TOWEL', half: { x: 0.42, y: 0.05, z: 0.31 }, density: 4, color: 0xffd75e, y: 0.06, bonus: 200 },
  tube: { type: 'tube', name: 'POOL RING', half: TUBE, density: 22, color: 0x37b6e8, y: 0.3, bonus: 500 },
  ball: { type: 'ball', name: 'BEACH BALL', radius: BALL, shape: 'ball', density: 9, color: 0xffd75e, y: 0.44, bonus: 400 },
  floatToy: { type: 'floatToy', name: 'FLOAT TOY', half: { x: 0.5, y: 0.32, z: 0.34 }, density: 8, color: 0x7df0c6, y: 0.34, bonus: 420 },
  bucket: { type: 'bucket', name: 'BUCKET', radius: 0.22, halfHeight: 0.2, density: 6, color: 0xff6b4a, y: 0.22, bonus: 180 },
  cart: { type: 'cart', name: 'SUPPLY CART', half: { x: 0.58, y: 0.5, z: 0.3 }, density: 16, color: 0x9aa0a8, y: 0.52, bonus: 320 },
  trash: { type: 'trash', name: 'RUBBISH', half: { x: 0.34, y: 0.26, z: 0.32 }, density: 6, color: 0x3f4740, y: 0.28, bonus: 160 },
  foodcart: { type: 'foodcart', name: 'SNACK CART', half: { x: 0.8, y: 0.7, z: 0.5 }, density: 30, color: 0xffd75e, y: 0.72, bonus: 700 },
  ladder: { type: 'ladder', name: 'POOL LADDER', half: { x: 0.38, y: 1.05, z: 0.1 }, density: 26, color: 0xdfe6ea, y: 1.05, bonus: 550 },
};

function parkInteractionProps(add) {
  let n = 0;
  const place = (def) => {
    if (deckClear(def.pos.x, def.pos.z)) add(def);
  };
  const put = (kind, id, x, z, rotY = 0) => {
    const kit = PARK_KIT[kind];
    if (!kit) return;
    place({ ...kit, id, pos: { x, y: kit.y, z }, rotY });
  };
  // A cluster is one believable pocket of park life. A phone keeps every second
  // one, the same way the rest of the park's dressing is thinned.
  const cluster = (id, x, z, items) => {
    n += 1;
    if (parkMobile && n % 2 === 0) return;
    items.forEach(([kind, dx, dz, rot], i) => put(kind, `${id}-${i + 1}`, x + dx, z + dz, rot || 0));
  };

  // ---- behind the counters: the day's stock, a cart and the rubbish ----
  cluster('s23-counterN', 82.4, 11.0, [
    ['soda', 0, 0], ['soda', 0.7, 0.12, 0.3], ['soda', 0.35, 0.7], ['pallet', 1.7, 0.3],
    ['trash', -0.9, 0.5], ['bin', 2.6, 0.2],
  ]);
  cluster('s23-counterS', 88.0, 25.3, [
    ['crate', 0, 0], ['crate', 0.86, 0.15, -0.2], ['soda', 1.7, 0.2], ['trash', 2.4, 0.4],
    ['cart', 3.2, 0.1, 0.6],
  ]);

  // ---- the wave beach: towel stations and foam on both deck strips ----
  cluster('s23-waveS', 161.0, -20.4, [
    ['towel', 0, 0], ['bucket', 0.9, 0.22], ['floatToy', 1.8, 0.1], ['cooler', 2.8, 0.24],
    ['bin', 3.8, 0.3],
  ]);
  cluster('s23-waveN', 155.6, 19.9, [
    ['tube', 0, 0], ['ball', 0.9, 0.42], ['parasol', 1.8, 0.25], ['chair', 2.6, 0.3],
    ['towel', 1.6, 0.9],
  ]);

  // ---- the plant: crates, hose kit and a cart round the pump house ----
  cluster('s23-pump', 182.6, 27.2, [
    ['crate', 0, 0], ['crate', 0.86, 0.12], ['pallet', 1.7, 0.3], ['cart', 2.5, 0.2],
    ['bucket', 3.3, 0.1], ['bin', -0.95, 0.3],
  ]);
  cluster('s23-plant', 98.6, 28.4, [
    ['pallet', 0, 0], ['crate', 1.0, 0.25], ['bucket', 1.9, 0.1], ['bin', 2.8, 0.3],
    ['trash', -0.95, 0.2],
  ]);

  // ---- the pools: a bench and a bin where the towels are dropped ----
  cluster('s23-mainN', 34.0, 12.0, [
    ['bench', 0, 0], ['bin', 1.42, 0.22], ['planter', 2.6, 0.25], ['towel', -1.62, 0.3, 0.4],
    ['table', 3.9, 0.4],
  ]);
  // the west end of the food court: a spare table under an awning, where the
  // deck is open between the pool's coping and the first counter
  cluster('s23-courtW', 80.0, 16.0, [
    ['parasol', 0, 0], ['table', 1.3, 0.4], ['chair', 2.1, 0.2], ['chair', 0.5, 0.4],
    ['cooler', 2.0, 0.95],
  ]);
  cluster('s23-familyW', 104.4, -22.0, [
    ['bench', 0, 0], ['bin', 1.3, 0.2], ['planter', 2.3, 0.2, 0.5], ['cart', -1.3, 0.3],
  ]);
  cluster('s23-float', 72.4, -30.0, [
    ['tube', 0, 0], ['floatToy', 0.9, 0.4], ['bucket', 1.6, 0.2], ['bin', 2.4, 0.3],
  ]);
  cluster('s23-deep', 18.0, -46.2, [
    ['bench', 0, 0], ['cooler', 1.25, 0.24], ['towel', 2.3, 0.4], ['bucket', 3.0, 0.2],
    ['bin', 3.9, 0.3],
  ]);
  cluster('s23-lagoon', 62.0, -44.6, [
    ['towel', 0, 0, 0.5], ['crate', 1.3, 0.25], ['planter', 2.3, 0.2], ['bucket', 3.1, 0.3],
    ['bin', -1.1, 0.2],
  ]);
  cluster('s23-cove', 99.6, -53.4, [
    ['bench', 0, 0], ['bin', 1.4, 0.2], ['bucket', 2.2, 0.3], ['towel', 3.0, 0.2],
  ]);

  // ---- the lawns and the yard: inflatables waiting, a cart at the gate ----
  cluster('s23-slideYard', 66.0, 34.6, [
    ['crate', 0, 0], ['crate', 0.86, 0.14], ['pallet', 1.8, 0.25], ['cart', 2.6, 0.3],
    ['bucket', 3.4, 0.3],
  ]);
  cluster('s23-picnic', 39.5, 34.0, [
    ['table', 0, 0], ['chair', 1.5, 0.2], ['chair', -1.5, 0.2], ['parasol', 0, 0.95],
    ['cooler', 2.4, 0.4],
  ]);
  cluster('s23-westLawn', -34.0, 24.0, [
    ['foodcart', 0, 0, 0.4], ['table', 1.6, 0.4], ['chair', 2.4, 0.2], ['chair', 0.8, 0.4],
    ['bin', -1.4, 0.2],
  ]);
  cluster('s23-entrance', -31.0, 4.0, [
    ['bench', 0, 0], ['bin', 1.4, 0.2], ['planter', 2.4, 0.25], ['towel', -1.6, 0.3, 0.5],
    ['trash', 3.2, 0.3],
  ]);
  cluster('s23-eastEdge', 133.0, 4.0, [
    ['parasol', 0, 0], ['chair', 0.9, 0.2], ['chair', -0.9, 0.2], ['cooler', 0.6, 0.9],
  ]);

  // ---- the park's own boards: painted, breakable, and worded for a water park
  // Each stands where a visitor would look for it: the lockers, the pool rules,
  // the ride times, the lagoon, the deep end and the wave beach.
  const SIGNS = [
    ['s23-signLockers', 77.0, -2.0, 0.4, 'TOWELS & LOCKERS', 0x2f8fa8, 0xfdf6e6],
    ['s23-signRules', 75.0, 14.0, -0.5, 'POOL RULES', 0x1f6f78, 0xffd75e],
    ['s23-signRides', 60.0, 12.0, 0.2, 'RIDE TIMES', 0xd94b3f, 0xfdf6e6],
    ['s23-signLagoon', 56.0, -46.0, 0.9, 'SPLASH LAGOON', 0x2f8f8a, 0xfdf6e6],
    ['s23-signDeep', 36.0, -20.0, -0.3, 'DEEP WATER', 0x1f3557, 0xffd75e],
    ['s23-signWave', 144.0, 24.0, 1.4, 'WAVE TIMES', 0xff6b4a, 0xfdf6e6],
    ['s23-signBowl', -20.0, -26.0, 2.2, 'THE BOWL', 0x7c4bd0, 0xfdf6e6],
  ];
  SIGNS.forEach(([id, x, z, yaw, text, bg, fg], i) => {
    if (parkMobile && i % 2 === 1) return;
    place({
      id, type: 'parkSign', name: `${text} SIGN`,
      pos: { x, y: 0.85, z }, rotY: yaw,
      half: { x: 1.0, y: 0.85, z: 0.08 }, density: 16,
      signText: text, signBg: bg, signFg: fg,
      restitution: 0.2, friction: 0.65, bonus: 420,
    });
  });

  // ---- the closed corners: a barrier and a crate where the crew keeps people out
  const BARRICADES = [
    ['s23-barA', 78.6, -3.2, 0.4], ['s23-barB', 74.5, 17.5, -0.5],
    ['s23-barC', 57.2, -44.8, 0.9], ['s23-barD', 143.2, 25.4, 1.4],
  ];
  BARRICADES.forEach(([id, x, z, yaw], i) => {
    if (parkMobile && i % 2 === 1) return;
    place({
      id, type: 'barrier', name: 'BARRIER',
      pos: { x, y: 0.52, z }, rotY: yaw,
      half: { x: 0.8, y: 0.5, z: 0.16 }, density: 14, color: 0xe0457e,
      restitution: 0.2, friction: 0.7, bonus: 260,
    });
    // a crate of stock just inside it, so the pair breaks together
    place({
      id: `${id}-crate`, type: 'crate', name: 'CRATE',
      pos: { x: x + 0.9, y: 0.42, z: z + 0.5 }, rotY: yaw,
      half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, bonus: 300,
    });
  });

  // ---- the gas and the chlorine: a bang beside every place that keeps stock ----
  // Propane for the burners and chlorine for the plant, each within a few metres
  // of loose props, so a blast pays twice. Light blue and grey, never street kit.
  const CANS = [
    ['s23-gasN1', 81.0, 11.4, 0x8fd8e8], ['s23-gasN2', 112.8, 11.4, 0x8fd8e8],
    ['s23-gasS1', 84.6, 25.6, 0xd9dde3], ['s23-gasS2', 110.0, 25.4, 0xd9dde3],
    ['s23-gasPump1', 182.4, 27.4, 0x8fd8e8], ['s23-gasPump2', 183.8, 27.4, 0x8fd8e8],
    ['s23-gasPlant1', 96.2, 29.0, 0x8fd8e8], ['s23-gasPlant2', 97.4, 29.0, 0x8fd8e8],
    ['s23-gasBar1', 183.6, -25.0, 0xd9dde3], ['s23-gasBar2', 183.6, -21.0, 0xd9dde3],
    ['s23-gasBowl1', -35.4, -14.0, 0x8fd8e8], ['s23-gasBowl2', -35.4, -18.0, 0x8fd8e8],
    ['s23-gasSlide1', 61.0, 34.2, 0xd9dde3], ['s23-gasSlide2', 62.4, 34.2, 0xd9dde3],
    ['s23-gasPicnic1', 32.0, 38.6, 0xd9dde3], ['s23-gasPicnic2', 33.4, 38.6, 0xd9dde3],
    ['s23-gasEast1', 133.2, 0.4, 0xd9dde3], ['s23-gasEast2', 133.2, 7.4, 0xd9dde3],
    // the plant's spare bottles, beside the pump-house stock
    ['s23-gasPump3', 181.0, 28.6, 0x8fd8e8], ['s23-gasPump4', 185.0, 26.0, 0x8fd8e8],
  ];
  // the bowl's service corner keeps its own stock, so its bottles chain like
  // every other can in the park
  place({ id: 's23-bowlStock1', type: 'crate', name: 'CRATE', pos: { x: -38.0, y: 0.42, z: -16.0 }, half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, bonus: 300 });
  place({ id: 's23-bowlStock2', type: 'pallet', name: 'PALLET', pos: { x: -37.4, y: 0.14, z: -19.0 }, half: { x: 0.62, y: 0.12, z: 0.5 }, density: 12, color: 0xc9a06a, bonus: 220 });

  CANS.forEach(([id, x, z, color], i) => {
    // a phone keeps half the charges, so the park stays armed but lighter
    if (parkMobile && i % 2 === 1) return;
    place({
      id, type: 'barrel', name: 'GAS CANISTER',
      pos: { x, y: 0.72, z }, half: { x: 0.45, y: 0.7, z: 0.45 },
      radius: 0.45, halfHeight: 0.7, density: 60, color,
      explosive: true, boomKind: 'canister', restitution: 0.1, friction: 0.65, bonus: 4200,
    });
  });
}

function parkPropDefs() {
  const defs = [];
  const add = (def) => defs.push(def);

  // ---- pool toys: light, bouncy and everywhere ----
  for (let i = 0; i < 7; i += 1) {
    add({
      id: `ball${i + 1}`, type: 'ball', name: 'BEACH BALL',
      pos: { x: 14 + (i % 3) * 1.4, y: 0.42 + Math.floor(i / 3) * 0.9, z: 18.2 + (i % 2) * 1.1 },
      radius: BALL, shape: 'ball', density: 9, color: [0xffd75e, 0xff6b4a, 0x37b6e8, 0x7df0c6][i % 4],
      restitution: 0.62, friction: 0.35, bonus: 400,
    });
  }
  for (let i = 0; i < 5; i += 1) {
    add({
      id: `tube${i + 1}`, type: 'tube', name: 'POOL TUBE',
      pos: { x: 24 + i * 2.2, y: 0.3, z: 20.6 },
      half: TUBE, density: 22, color: [0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6, 0xff9ac4][i % 5],
      restitution: 0.45, friction: 0.5, bonus: 500,
    });
  }

  // ---- the float zone: rings, lilos and a beach ball that will not sink ----
  const floatToys = [
    ['ring1', 82.5, -33.5, 0xff6b4a],
    ['ring2', 88.0, -31.0, 0xffd75e],
    ['ring3', 92.5, -34.2, 0x37b6e8],
    ['ring4', 84.0, -27.5, 0x7df0c6],
    ['ring5', 90.0, -25.6, 0xff9ac4],
    ['lilo1', 86.5, -29.5, 0xf7f3ea],
    ['lilo2', 93.0, -28.2, 0xffd75e],
  ];
  for (const [id, x, z, color] of floatToys) {
    const lilo = id.startsWith('lilo');
    add({
      id, type: lilo ? 'lilo' : 'tube', name: lilo ? 'POOL LILO' : 'POOL TUBE',
      pos: { x, y: -0.16, z },
      half: lilo ? LILO : TUBE, density: 16, color, restitution: 0.45, friction: 0.5, bonus: 500,
    });
  }
  for (const [id, x, z, color] of [
    ['floatBall1', 81.0, -30.0, 0xffd75e],
    ['floatBall2', 94.5, -33.0, 0x37b6e8],
    ['floatBall3', 87.0, -34.8, 0xff6b4a],
  ]) {
    add({
      id, type: 'ball', name: 'BEACH BALL', pos: { x, y: -0.1, z },
      radius: BALL, shape: 'ball', density: 9, color, restitution: 0.62, friction: 0.35, bonus: 400,
    });
  }
  // and a few toys drifting in the family and wave pools
  for (const [id, x, z, color] of [
    ['famRing1', 113.5, -22.0, 0xffd75e], ['famRing2', 126.0, -28.0, 0x37b6e8],
    ['famBall1', 120.0, -20.0, 0xff6b4a],
    ['waveRing1', 20.0, -6.0, 0x7df0c6], ['waveRing2', 36.0, -10.0, 0xffd75e],
  ]) {
    if (id.includes('Ball')) {
      add({ id, type: 'ball', name: 'BEACH BALL', pos: { x, y: 0.05, z }, radius: BALL, shape: 'ball', density: 9, color, restitution: 0.62, friction: 0.35, bonus: 400 });
    } else {
      add({ id, type: 'tube', name: 'POOL TUBE', pos: { x, y: -0.1, z }, half: TUBE, density: 16, color, restitution: 0.45, friction: 0.5, bonus: 500 });
    }
  }

  // ---- inflatables all over the park: rafts, rings, tubes, loungers, toys ----
  // Placed by pool fraction rather than by hand, so every pool gets the right
  // toy in the right water and nothing ends up on the deck.
  const floatPose = (poolId, fx, fz) => {
    const fp = POOLS.find((q) => q.id === poolId);
    if (!fp) return null;
    if (fp.channel) {
      // on the lazy river the two fractions mean "how far round the loop" and
      // "which side of the channel", so floats sit in the water, never on the island
      const pt = riverPointAt(fx);
      const lat = (fz - 0.5) * RIVER.width * 0.65;
      return { x: pt.x + pt.n.x * lat, z: pt.z + pt.n.z * lat, y: fp.surface + 0.06 };
    }
    return { x: fp.x0 + (fp.x1 - fp.x0) * fx, z: fp.z0 + (fp.z1 - fp.z0) * fz, y: fp.surface + 0.02 };
  };
  const INFLATABLES = [
    // rafts: big enough to lie on, light enough to send flying
    { id: 'raftWave1', pool: 'wave', fx: 0.3, fz: 0.35, type: 'raft', color: 0xff6b4a, half: { x: 0.95, y: 0.16, z: 0.7 } },
    { id: 'raftWave2', pool: 'wave', fx: 0.62, fz: 0.62, type: 'raft', color: 0x37b6e8, half: { x: 0.95, y: 0.16, z: 0.7 } },
    { id: 'raftFam1', pool: 'family', fx: 0.28, fz: 0.4, type: 'raft', color: 0xffd75e, half: { x: 0.95, y: 0.16, z: 0.7 } },
    { id: 'raftDeep1', pool: 'deep', fx: 0.55, fz: 0.45, type: 'raft', color: 0x7df0c6, half: { x: 0.95, y: 0.16, z: 0.7 } },
    // Phase 10: the raft used to sit right under the old slide exit. Moved to
    // the west side of the landing pool, out of the runout and the swim routes.
    { id: 'raftLanding', pool: 'landing', fx: 0.16, fz: 0.78, type: 'raft', color: 0xff9ac4, half: { x: 0.95, y: 0.16, z: 0.7 } },
    // the clear landing target in the main pool, straight down the throw lane
    { id: 'raftMain1', pool: 'main', fx: 0.45, fz: 0.58, type: 'raft', color: 0xffd75e, half: { x: 0.95, y: 0.16, z: 0.7 } },
    // inflatable loungers: the float you fall asleep on and wake up in the river
    { id: 'floatLounge1', pool: 'float', fx: 0.3, fz: 0.3, type: 'floatLounge', color: 0xffd75e, half: { x: 0.95, y: 0.16, z: 0.36 } },
    { id: 'floatLounge2', pool: 'float', fx: 0.7, fz: 0.7, type: 'floatLounge', color: 0xff9ac4, half: { x: 0.95, y: 0.16, z: 0.36 } },
    { id: 'floatLounge3', pool: 'wave', fx: 0.45, fz: 0.25, type: 'floatLounge', color: 0x37b6e8, half: { x: 0.95, y: 0.16, z: 0.36 } },
    { id: 'floatLounge4', pool: 'family', fx: 0.68, fz: 0.6, type: 'floatLounge', color: 0x7df0c6, half: { x: 0.95, y: 0.16, z: 0.36 } },
    // the lazy river, where a tube should be doing the work for you
    { id: 'riverTube1', pool: 'river', fx: 0.18, fz: 0.45, type: 'tube', color: 0xff6b4a, half: TUBE },
    { id: 'riverTube2', pool: 'river', fx: 0.42, fz: 0.6, type: 'tube', color: 0xffd75e, half: TUBE },
    { id: 'riverTube3', pool: 'river', fx: 0.66, fz: 0.4, type: 'tube', color: 0x7df0c6, half: TUBE },
    { id: 'riverTube4', pool: 'river', fx: 0.85, fz: 0.55, type: 'tube', color: 0x37b6e8, half: TUBE },
    // rings in every pool a child can reach
    { id: 'ringKids1', pool: 'kids', fx: 0.3, fz: 0.35, type: 'tube', color: 0xff9ac4, half: TUBE },
    { id: 'ringKids2', pool: 'kids', fx: 0.7, fz: 0.6, type: 'tube', color: 0x37b6e8, half: TUBE },
    { id: 'ringJunior', pool: 'junior', fx: 0.4, fz: 0.5, type: 'tube', color: 0xffd75e, half: TUBE },
    { id: 'ringCove', pool: 'cove', fx: 0.5, fz: 0.5, type: 'tube', color: 0x7df0c6, half: TUBE },
    { id: 'ringBowl', pool: 'bowl', fx: 0.42, fz: 0.5, type: 'tube', color: 0xff6b4a, half: TUBE },
    { id: 'ringDeep1', pool: 'deep', fx: 0.3, fz: 0.6, type: 'tube', color: 0xffd75e, half: TUBE },
    { id: 'ringTwin', pool: 'twin', fx: 0.55, fz: 0.5, type: 'tube', color: 0xff9ac4, half: TUBE },
    // long tubes: one to sprawl across, one to be rolled off
    { id: 'liloRiver1', pool: 'river', fx: 0.3, fz: 0.5, type: 'lilo', color: 0xff9ac4, half: LILO },
    { id: 'liloRiver2', pool: 'river', fx: 0.74, fz: 0.45, type: 'lilo', color: 0xffd75e, half: LILO },
    { id: 'liloDeep1', pool: 'deep', fx: 0.72, fz: 0.7, type: 'lilo', color: 0x37b6e8, half: LILO },
    { id: 'liloWave1', pool: 'wave', fx: 0.18, fz: 0.62, type: 'lilo', color: 0x7df0c6, half: LILO },
    // pool toys with faces
    { id: 'toyWhale1', pool: 'family', fx: 0.45, fz: 0.3, type: 'floatToy', color: 0x37b6e8, half: { x: 0.8, y: 0.3, z: 0.4 } },
    { id: 'toyWhale2', pool: 'wave', fx: 0.72, fz: 0.4, type: 'floatToy', color: 0xff9ac4, half: { x: 0.8, y: 0.3, z: 0.4 } },
    { id: 'toyWhale3', pool: 'kids', fx: 0.5, fz: 0.7, type: 'floatToy', color: 0xffd75e, half: { x: 0.6, y: 0.24, z: 0.32 } },
  ];
  const INFLATABLE_NAMES = {
    raft: 'INFLATABLE RAFT', floatLounge: 'FLOAT LOUNGER', floatToy: 'POOL TOY', tube: 'POOL RING', lilo: 'POOL LILO',
  };
  for (const f of INFLATABLES) {
    const at = floatPose(f.pool, f.fx, f.fz);
    if (!at) continue;
    add({
      id: f.id, type: f.type, name: INFLATABLE_NAMES[f.type] || 'POOL TOY',
      pos: at, rotY: (f.fx * 7.1 + f.fz * 3.3) % 6.28,
      half: f.half, density: f.type === 'raft' ? 11 : 9, color: f.color,
      restitution: 0.5, friction: 0.42, bonus: 450,
    });
  }

  // ---- Phase 10: the Kraken slide exit in ordinary Splash World free play ----
  // Only there: the gentle route uses an existing pool ring parked beside the
  // runout on the way to the shallow exit steps, and the higher-skill route is
  // a bright beach ball and a springy pool bell hung above the water. The steps
  // are statics in parkStatics(); no other map, Daily Launch or Challenge
  // Arena run ever builds these (`krakenExitOn` is false for them).
  if (krakenExitOn) {
    add({
      id: 'ringLandingExit', type: 'tube', name: 'POOL RING',
      pos: { x: 56.8, y: -0.16, z: 33.4 },
      half: TUBE, density: 16, color: 0x37b6e8, restitution: 0.45, friction: 0.5, bonus: 500,
    });
    add({
      id: 'landingBellBall', type: 'ball', name: 'BEACH BALL',
      pos: { x: 53.0, y: 0.30, z: 32.2 },
      radius: BALL, shape: 'ball', density: 9, color: 0xff6b4a, restitution: 0.62, friction: 0.35, bonus: 400,
    });
    add({
      id: 'poolBell-kraken', type: 'poolBell', name: 'POOL BELL',
      pos: { x: 50.4, y: 0.14, z: 33.6 },
      radius: 0.3, shape: 'ball', density: 22, color: 0xffd75e, restitution: 0.75, friction: 0.3, bonus: 600,
    });
    add({
      id: 'poolSign-kraken', type: 'parkSign', name: 'SHALLOW EXIT SIGN',
      pos: { x: 55.9, y: -0.12, z: 30.2 }, rotY: 0,
      half: { x: 0.62, y: 0.52, z: 0.07 }, density: 22,
      signText: 'SHALLOW EXIT', signBg: 0x2f9e6e, signFg: 0xfdf6e6,
      restitution: 0.05, friction: 0.7, bonus: 700, breakable: 'sign', kinematic: true,
    });
  }

  riverProps(add);

  // ---- pool bombs: a depth charge in every pool ----
  // They are ordinary explosives from the street's own blast system: touch one
  // and it goes off, throwing the water, the floats and the player with it. Every
  // pool gets at least one, so no pool can trap you: the big basins get two, one
  // toward each end, and the lazy river gets one in the channel itself.
  const bombs = [];
  for (const p of POOLS) {
    if (p.channel) {
      const pt = riverPointAt(0.42);
      bombs.push([`poolBomb-${p.id}`, p, pt.x, pt.z]);
      continue;
    }
    const wide = p.x1 - p.x0;
    const deep = p.z1 - p.z0;
    // off the middle on purpose: the centre of a pool is where bodies land, and a
    // depth charge you cannot see under the splash is not a way out, it is a trap
    const spans = wide * deep > 420 ? [0.26, 0.74] : [0.28];
    spans.forEach((f, i) => {
      const x = p.x0 + wide * f;
      const z = p.z0 + deep * 0.32;
      bombs.push([`poolBomb-${p.id}${spans.length > 1 ? i + 1 : ''}`, p, x, z]);
    });
  }
  for (const [id, bp, x, z] of bombs) {
    add({
      id, type: 'boom', name: 'POOL BOMB', boomKind: 'mine',
      // centre it at half its height above the surface: at +0.3 the charge sat
      // half under the water and could not be seen or aimed at from the sling
      pos: { x, y: bp.surface + 0.6, z },
      half: { x: 0.46, y: 0.52, z: 0.46 }, density: 24, color: 0xe0762a,
      // the river's charge belongs to the channel: the current carries it with
      // the floats instead of the level lifting it out onto the deck. Pool
      // charges must not claim this, or the river tries to sweep them away from
      // the pool they are guarding (and the river's own floats stop reading right)
      riverFloat: bp.channel === true,
      explosive: true, restitution: 0.18, friction: 0.6, bonus: 900,
    });
  }

  // ---- swimmers: people actually in the water, in every pool that has room --
  const swimSpots = [
    // the central pool
    [22, -11.0, 0.4, 0xff9ac4], [26, -8.0, -0.5, 0x37b6e8], [38, 4.0, 2.1, 0xffd75e],
    [19, -2.0, 1.2, 0x7df0c6], [41, -12.0, 2.6, 0x8fb6ff],
    // and the wave beach at the far end, where the swell is the whole point
    // (152, -6) is on the wave pool's shallow shelf: the swimmer's chest was in
    // the shelf, not the water, so this one treads water a few metres out
    [156, -8.0, 0.6, 0xff9ac4], [162, 6.0, 1.4, 0x37b6e8],
    [174, -9.0, -0.4, 0xffd75e], [158, 12.0, 2.2, 0x7df0c6], [170, 11.0, 0.9, 0x8fb6ff],
    [60, -33.0, 0.2, 0xff6b4a], [66, -28.0, 2.4, 0x8fb6ff], [58, -38.0, 1.1, 0xff9ac4],
    // moved off the family pool's floating charge at (114, -28)
    [118, -30.0, 0.1, 0xffd75e], [122, -22.0, 2.8, 0x37b6e8], [127, -30.0, -0.6, 0xff9ac4],
    [84, -30.0, 1.4, 0x7df0c6], [90, -27.0, -2.2, 0x37b6e8],
    [16, -37.0, 0.6, 0xffd75e], [22, -41.0, 3.0, 0x8fb6ff],
    // the rest of the park's bathers: rings, the paddling pond, the kiddie cove
    [82, -30.5, 1.8, 0x8fb6ff], [88, -33.0, -1.2, 0xff9ac4], [92, -27.5, 0.9, 0xffd75e],
    [104, -7.5, 0.3, 0x7df0c6], [97, -45.0, 2.2, 0x37b6e8], [60, -36.0, -0.8, 0xff6b4a],
    // Phase 10: this swimmer used to tread water right under the Kraken runout
    [46.0, 32.6, 1.6, 0x8fb6ff],
  ];
  swimSpots.forEach(([x, z, rotY, coat], i) => {
    const p = poolAt(x, z);
    if (!p) return;
    // a third of them are actually swimming a slow lap rather than treading: a
    // pool full of people standing still reads as a mannequin display
    const wide = p.x1 - p.x0;
    const deep = p.z1 - p.z0;
    const lap = i % 3 === 1 && wide > 10 && deep > 8
      ? {
        cx: (p.x0 + p.x1) / 2,
        cz: (p.z0 + p.z1) / 2,
        rx: wide * 0.26,
        rz: deep * 0.24,
        dir: i % 2 ? -1 : 1,
        speed: 0.46 + (i % 4) * 0.07,
        a: i * 1.9,
      }
      : null;
    add({
      id: `swimmer${i + 1}`, type: 'npc', name: 'SWIMMER',
      // a swimmer in the shallows floats higher than the waterline rule allows:
      // never place them below the basin floor or they tread water in the tiles
      pos: { x, y: Math.max(p.floor + 0.62, p.surface - 0.55), z }, rotY, density: 16,
      color: coat, kinematic: true, coat, pants: 0x2f4f72,
      look: ['parkSwim', 'parkSwimF', 'parkSwimCoral', 'parkSwimGreen', 'parkSwimMint'][i % 5],
      swim: true, poolId: p.id, water: p.surface, lap,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.24, y: 0.62, z: 0.22 } }],
    });
  });

  // ---- loungers along the wave pool, sunbeds along the lagoon ----
  for (let i = 0; i < 8; i += 1) {
    add({
      id: `lounger${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x: 12 + i * 4.2, y: 0.36, z: 17.6 }, rotY: Math.PI,
      half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26, color: [0xf7f3ea, 0xffd75e, 0x37b6e8, 0xff6b4a][i % 4],
      restitution: 0.2, friction: 0.7, bonus: 350,
    });
  }
  for (let i = 0; i < 5; i += 1) {
    add({
      id: `lagoonBed${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x: 56 + i * 4.0, y: 0.36, z: -44.6 },
      half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26, color: [0x7df0c6, 0xf7f3ea, 0xff9ac4][i % 3],
      restitution: 0.2, friction: 0.7, bonus: 350,
    });
  }

  // ---- the wave beach's own beds and parasols, and a couple of carts ----
  for (let i = 0; i < 6; i += 1) {
    add({
      id: `beachBed${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x: 148 + i * 6.0, y: 0.36, z: 22.4 }, rotY: 0,
      half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26, color: [0xf7f3ea, 0xffd75e, 0x37b6e8, 0xff6b4a][i % 4],
      restitution: 0.2, friction: 0.7, bonus: 350,
    });
  }
  for (let i = 0; i < 3; i += 1) {
    add({
      id: `beachParasol${i + 1}`, type: 'parasol', name: 'PARASOL',
      pos: { x: 151 + i * 12.0, y: 1.5, z: 24.2 },
      half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5,
      // the beach club flies the same awnings as the stand
      density: 14, color: [0x1f3557, 0x2b4a6f, 0x1f3557][i % 3], stripes: true,
      restitution: 0.2, friction: 0.6, bonus: 450,
    });
  }
  add({ id: 'cart3', type: 'foodcart', name: 'SNACK CART', pos: { x: 10.5, y: 0.8, z: 12.8 }, half: { x: 1.1, y: 0.8, z: 0.6 }, density: 40, color: 0x6fd6c4, foodKind: 'icecream', bonus: 900, restitution: 0.2 });
  add({ id: 'cart4', type: 'foodcart', name: 'BEACH CART', pos: { x: 141.0, y: 0.8, z: 24.6 }, half: { x: 1.1, y: 0.8, z: 0.6 }, density: 40, color: 0xffd75e, foodKind: 'hotdog', bonus: 900, restitution: 0.2 });

  // ---- parasols over the loungers ----
  for (let i = 0; i < 5; i += 1) {
    add({
      id: `parasolP${i + 1}`, type: 'parasol', name: 'PARASOL',
      pos: { x: 14 + i * 8.4, y: 1.5, z: 19.6 },
      half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5,
      density: 14, color: [0xff6b4a, 0xffd75e, 0x37b6e8][i % 3],
      restitution: 0.2, friction: 0.6, bonus: 450,
    });
  }

  // ---- food court: carts, tables and the queue ----
  add({ id: 'cart1', type: 'foodcart', name: 'ICE CREAM CART', pos: { x: 80.6, y: 0.8, z: 16.4 }, half: { x: 1.1, y: 0.8, z: 0.6 }, density: 40, color: 0x6fd6c4, foodKind: 'icecream', bonus: 900, restitution: 0.2 });
  add({ id: 'cart2', type: 'foodcart', name: 'HOT DOG CART', pos: { x: 112.6, y: 0.8, z: 16.4 }, half: { x: 1.1, y: 0.8, z: 0.6 }, density: 40, color: 0xffd75e, foodKind: 'hotdog', bonus: 900, restitution: 0.2 });
  // the seating: a table under every parasol, a chair each side of it
  COURT_SEATS.forEach(([tx, tz], i) => {
    add({
      id: `ptable${i + 1}`, type: 'table', name: 'PICNIC TABLE',
      pos: { x: tx, y: 0.42, z: tz },
      half: { x: 1.0, y: 0.42, z: 1.0 }, density: 30, color: 0xf7f3ea,
      restitution: 0.2, friction: 0.7, bonus: 400,
    });
    for (const sx of [-1, 1]) {
      add({
        id: `pchair${i * 2 + (sx > 0 ? 1 : 2)}`, type: 'chair', name: 'CHAIR',
        pos: { x: tx + sx * 1.5, y: 0.5, z: tz },
        half: { x: 0.34, y: 0.5, z: 0.34 }, density: 12, color: sx > 0 ? 0xff6b4a : 0x37b6e8,
        restitution: 0.3, friction: 0.5, bonus: 250,
      });
    }
  });

  // ---- the food itself: everything on the counters can be knocked off ----
  const FOOD_SHAPE = {
    hotdog: { half: { x: 0.15, y: 0.06, z: 0.07 }, bonus: 90 },
    burger: { half: { x: 0.15, y: 0.065, z: 0.15 }, bonus: 110 },
    fries: { half: { x: 0.07, y: 0.1, z: 0.055 }, bonus: 80 },
    pizza: { half: { x: 0.14, y: 0.03, z: 0.14 }, bonus: 120 },
    icecream: { half: { x: 0.07, y: 0.11, z: 0.07 }, bonus: 100 },
    cup: { half: { x: 0.065, y: 0.11, z: 0.065 }, bonus: 70 },
    popcorn: { half: { x: 0.08, y: 0.12, z: 0.08 }, bonus: 90 },
    candy: { half: { x: 0.11, y: 0.06, z: 0.09 }, bonus: 70 },
    nachos: { half: { x: 0.15, y: 0.035, z: 0.12 }, bonus: 110 },
  };
  const FOOD_NAMES = {
    hotdog: 'HOT DOG', burger: 'BURGER', fries: 'FRIES', pizza: 'PIZZA SLICE',
    icecream: 'ICE CREAM', cup: 'SODA', popcorn: 'POPCORN', candy: 'CANDY', nachos: 'NACHOS',
  };
  const foods = [
    // north counters, one or two items per stand
    [84.2, 1.28, 7.18, 'hotdog'], [83.1, 1.28, 7.18, 'hotdog'],
    [89.6, 1.28, 7.18, 'burger'], [90.6, 1.28, 7.18, 'burger'],
    [93.0, 1.28, 7.18, 'fries'], [94.1, 1.28, 7.18, 'fries'],
    [99.4, 1.28, 7.18, 'pizza'],
    [104.4, 1.28, 7.18, 'icecream'], [101.6, 1.28, 7.18, 'cup'],
    [111.2, 1.28, 7.18, 'cup'],
    // south counters
    [86.4, 1.28, 21.3, 'popcorn'], [85.0, 1.28, 21.3, 'popcorn'],
    [92.3, 1.28, 21.3, 'candy'],
    [96.2, 1.28, 21.3, 'nachos'], [97.3, 1.28, 21.3, 'nachos'],
    // on the tables
    [86.0, 0.96, 13.3, 'hotdog'], [92.6, 0.96, 13.9, 'fries'],
    [99.2, 0.96, 13.3, 'burger'], [105.8, 0.96, 13.9, 'pizza'],
    [86.0, 0.96, 18.5, 'icecream'], [92.6, 0.96, 18.5, 'cup'],
    [99.2, 0.96, 18.9, 'popcorn'], [105.8, 0.96, 18.5, 'candy'],
    // dropped on the floor, the way a food court always is
    [81.4, 0.11, 10.6, 'fries'], [110.4, 0.11, 19.2, 'candy'], [93.4, 0.1, 12.9, 'cup'],
  ];
  foods.forEach(([x, y, z, kind], i) => {
    add({
      id: `food${i + 1}`, type: 'food', name: FOOD_NAMES[kind], foodKind: kind,
      pos: { x, y, z }, half: FOOD_SHAPE[kind].half, density: 10, color: 0xffd75e,
      restitution: 0.34, friction: 0.6, bonus: FOOD_SHAPE[kind].bonus,
    });
  });

  // ---- maintenance corner: the big cans that go up ----
  add({ id: 'barrelP1', type: 'barrel', name: 'CHLORINE BARREL', pos: { x: 100, y: 0.7, z: 30 }, half: { x: 0.45, y: 0.7, z: 0.45 }, radius: 0.45, halfHeight: 0.7, density: 60, color: 0x8fd8e8, explosive: true, boomKind: 'canister', bonus: 4200, restitution: 0.1 });
  add({ id: 'barrelP2', type: 'barrel', name: 'CHLORINE BARREL', pos: { x: 101.2, y: 0.7, z: 31.1 }, half: { x: 0.45, y: 0.7, z: 0.45 }, radius: 0.45, halfHeight: 0.7, density: 60, color: 0x8fd8e8, explosive: true, boomKind: 'canister', bonus: 4200, restitution: 0.1 });
  add({ id: 'crateP1', type: 'crate', name: 'CRATE', pos: { x: 98.4, y: 0.4, z: 31.4 }, half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, bonus: 300 });
  add({ id: 'crateP2', type: 'crate', name: 'CRATE', pos: { x: 98.4, y: 1.2, z: 31.4 }, half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, bonus: 300 });
  // ---- deck wrecks: a delivery and a stack at every turn of the promenade ----
  // The park had 17 breakables and the street had 69. A crate a body can go
  // through is the cheapest way to make a landing pay, so the bare decks now
  // carry a delivery: two crates and one on top, with a barrier beside them.
  const WRECKS = [
    [46.0, -6.0, 0.4], [62.0, -12.0, -0.9], [90.0, -12.0, 1.2],
    [96.0, -4.0, 0.2], [118.0, 42.0, -0.5], [128.0, 40.0, 0.8],
  ];
  WRECKS.forEach(([wx, wz, ry], i) => {
    const crate = { x: 0.4, y: 0.4, z: 0.4 };
    add({ id: `wreck${i}a`, type: 'crate', name: 'DELIVERY CRATE', pos: { x: wx, y: 0.4, z: wz }, half: crate, density: 45, color: 0xb08a5a, bonus: 300, rotY: ry });
    add({ id: `wreck${i}b`, type: 'crate', name: 'DELIVERY CRATE', pos: { x: wx + 0.82, y: 0.4, z: wz }, half: crate, density: 45, color: 0xa07f50, bonus: 300, rotY: ry });
    add({ id: `wreck${i}c`, type: 'crate', name: 'DELIVERY CRATE', pos: { x: wx, y: 1.2, z: wz }, half: crate, density: 45, color: 0xb08a5a, bonus: 300, rotY: ry });
    add({ id: `wreck${i}bar`, type: 'barrier', name: 'BARRIER', pos: { x: wx + 0.4, y: 0.5, z: wz + 1.35 }, half: { x: 0.8, y: 0.5, z: 0.16 }, density: 14, color: 0xe0457e, bonus: 260, rotY: ry });
  });

  // ---- the sling bay: benches and bins around the apron, clear of the pouch ----
  for (const [bx, bz, rot] of [[-17.4, -7.6, Math.PI / 2], [-17.4, 7.6, Math.PI / 2], [-6.2, -12.6, 0], [-6.2, 12.6, Math.PI]]) {
    add({
      id: `slingBench${bx}${bz}`, type: 'bench', name: 'BENCH',
      pos: { x: bx, y: 0.42, z: bz }, rotY: rot,
      half: { x: 0.9, y: 0.42, z: 0.32 }, density: 26, color: 0xf2b544,
      restitution: 0.2, friction: 0.7, bonus: 300,
    });
  }
  add({ id: 'binSling1', type: 'bin', name: 'BIN', pos: { x: -15.2, y: 0.55, z: -10.4 }, radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, bonus: 250 });
  add({ id: 'binSling2', type: 'bin', name: 'BIN', pos: { x: -15.2, y: 0.55, z: 10.4 }, radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, bonus: 250 });
  add({ id: 'binP1', type: 'bin', name: 'BIN', pos: { x: 78, y: 0.55, z: 12.5 }, radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, bonus: 250 });
  add({ id: 'binP2', type: 'bin', name: 'BIN', pos: { x: 4, y: 0.55, z: 6.5 }, radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, bonus: 250 });
  // Phase 13: park equipment replaces the old road cones and sandwich boards
  // that were dotted around the splash decks.
  add({ id: 'coolerP1', type: 'cooler', name: 'ICE COOLER', pos: { x: 52, y: 0.28, z: 18 }, half: { x: 0.34, y: 0.24, z: 0.22 }, density: 22, color: 0x37b6e8, bonus: 300, rotY: 0.25 });
  add({ id: 'towelP1', type: 'towel', name: 'BEACH TOWEL', pos: { x: 53.2, y: 0.08, z: 18 }, rotY: -0.2, half: { x: 0.42, y: 0.05, z: 0.31 }, density: 4, color: 0xff6b4a, bonus: 200 });
  add({ id: 'bucketP1', type: 'bucket', name: 'DECK BUCKET', pos: { x: 2, y: 0.24, z: -3 }, radius: 0.22, halfHeight: 0.24, density: 8, color: 0xff6b4a, bonus: 160 });
  add({ id: 'coolerP2', type: 'cooler', name: 'ICE COOLER', pos: { x: 44, y: 0.28, z: 16 }, half: { x: 0.34, y: 0.24, z: 0.22 }, density: 22, color: 0xffd75e, bonus: 300 });

  // ---- Phase 13: landing-area kit on the shoulders of the throw lane ----
  // north shoulder: a cooler and a stack of pool tubes beside the towel cart
  add({ id: 'coolerLanding', type: 'cooler', name: 'ICE COOLER', pos: { x: 3.6, y: 0.28, z: 7.5 }, rotY: 0.12, half: { x: 0.34, y: 0.24, z: 0.22 }, density: 22, color: 0x37b6e8, bonus: 300 });
  for (let i = 0; i < 3; i += 1) {
    add({
      id: `tubeStack${i + 1}`, type: 'tube', name: 'STACKED POOL TUBE',
      pos: { x: 5.6, y: 0.3 + (i === 2 ? 0.36 : 0), z: 7.5 + (i === 1 ? 0.64 : 0) },
      half: TUBE, density: 22, color: [0xff6b4a, 0xffd75e, 0x37b6e8][i],
      restitution: 0.45, friction: 0.5, bonus: 500,
    });
  }
  // south shoulder: rescue gear laid out beside the lifeguard check-in desk
  add({ id: 'rescueBoard-checkin', type: 'rescueBoard', name: 'RESCUE BOARD', pos: { x: 3.9, y: 0.12, z: -6.9 }, rotY: 0.22, half: { x: 1.12, y: 0.1, z: 0.3 }, density: 18, bonus: 420 });
  add({ id: 'rescueCan-checkin', type: 'rescueCan', name: 'RESCUE CAN', pos: { x: 0.35, y: 0.2, z: -6.5 }, rotY: -0.3, half: { x: 0.38, y: 0.2, z: 0.2 }, density: 14, bonus: 360 });
  add({ id: 'towelCheckin', type: 'towel', name: 'BEACH TOWEL', pos: { x: 0.2, y: 0.08, z: -5.7 }, rotY: 0.18, half: { x: 0.42, y: 0.05, z: 0.31 }, density: 4, color: 0xff9ac4, bonus: 200 });

  // ---- the queue at the kiosks: visitors who just want a corn dog ----
  const guests = [
    // queues at the counters, facing the stand they are waiting at
    { x: 84.2, z: 6.6, rotY: 0.0, coat: 0xff9ac4, pants: 0x2f4f72, look: 'parkTourist' },
    { x: 93.5, z: 6.7, rotY: 0.2, coat: 0x7df0c6, pants: 0x33383f, look: 'parkKid' },
    { x: 102.8, z: 6.6, rotY: -0.1, coat: 0xffd75e, pants: 0x2b3038, look: 'parkTourist' },
    { x: 107.4, z: 6.7, rotY: 0.1, coat: 0x8fb6ff, pants: 0x30353d, look: 'parkAdult' },
    { x: 86.4, z: 20.5, rotY: Math.PI, coat: 0x9b7ad8, pants: 0x2f343c, look: 'parkAdultF' },
    { x: 96.0, z: 20.6, rotY: Math.PI + 0.1, coat: 0xff6b4a, pants: 0x2b3038, look: 'parkKidPink' },
    { x: 30.0, z: 18.0, rotY: Math.PI * 0.5, coat: 0x37b6e8, pants: 0x2f343c, look: 'parkLifeguard' },
    { x: 48.0, z: 15.0, rotY: Math.PI, coat: 0xff6b4a, pants: 0x2b3038, look: 'parkTourist' },
    { x: 74.0, z: -2.0, rotY: -0.4, coat: 0xf7f3ea, pants: 0x2f4f72, look: 'parkAdult' },
    { x: 60.0, z: -20.0, rotY: 0.6, coat: 0x7a5ad8, pants: 0x33383f, look: 'parkKid' },
  ];
  guests.forEach((g, i) => {
    // the first four are the faces at the counters: they always queue up
    if (!crowdOpen(i + 1, crowdDensity, i < 4)) return;
    add({
      id: `guest${i + 1}`, type: 'npc', name: 'VISITOR',
      pos: { x: g.x, y: 1.0, z: g.z }, rotY: g.rotY, density: 16,
      color: g.coat, kinematic: true, coat: g.coat, pants: g.pants, look: g.look,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
    });
  });
  // two walkers pacing the deck with an ice cream
  // both strolls follow the deck: the first starts east of the river (x 6 is the
  // channel), the second keeps outside the food court's queue rail at z 7.2
  add({
    id: 'guestWalk1', type: 'npc', name: 'VISITOR', pos: { x: 12, y: 1.0, z: 22.6 }, density: 16,
    color: 0xff9ac4, kinematic: true, coat: 0xff9ac4, pants: 0x2f343c, look: 'parkSwimF',
    walk: { from: { x: 12, y: 1.0, z: 22.6 }, to: { x: 40, y: 1.0, z: 22.6 }, speed: 0.13 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  });
  add({
    id: 'guestWalk2', type: 'npc', name: 'VISITOR', pos: { x: 101.5, y: 1.0, z: 13 }, density: 16,
    color: 0x37b6e8, kinematic: true, coat: 0x37b6e8, pants: 0x30353d, look: 'parkSwim',
    walk: { from: { x: 101.5, y: 1.0, z: 13 }, to: { x: 101.5, y: 1.0, z: 25.5 }, speed: 0.12 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  });

  // ---- the new zones: the bowl, the kiddie cove and the way there ----
  for (let i = 0; i < 4; i += 1) {
    add({
      id: `loungerC${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x: 116.5, y: 0.36, z: -46 + i * 3.2 },
      half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26, color: [0xf7f3ea, 0xffd75e, 0x37b6e8][i % 3],
      restitution: 0.2, friction: 0.7, bonus: 350,
    });
  }
  for (let i = 0; i < 3; i += 1) {
    add({
      id: `parasolC${i + 1}`, type: 'parasol', name: 'PARASOL',
      pos: { x: 119, y: 1.5, z: -45 + i * 4.4 },
      half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5,
      density: 14, color: [0xffd75e, 0x37b6e8, 0xff9ac4][i % 3],
      restitution: 0.2, friction: 0.6, bonus: 450,
    });
  }
  for (const [x, z, color] of [[104.5, -44.4, 0xffd75e], [99.5, -43.6, 0x37b6e8]]) {
    add({
      id: `coveBall${x}`, type: 'ball', name: 'BEACH BALL',
      pos: { x, y: 0.12, z }, radius: 0.36, shape: 'ball', density: 7, color,
      restitution: 0.6, friction: 0.35, bonus: 400,
    });
  }

  // beach club furniture, out on the sand
  for (let i = 0; i < 4; i += 1) {
    add({
      id: `loungerB${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x: 98 + (i % 2) * 20, y: 0.36, z: 18 + Math.floor(i / 2) * 15 },
      half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26, color: [0xffd75e, 0x37b6e8][i % 2],
      restitution: 0.2, friction: 0.7, bonus: 350,
    });
  }
  for (const [x, z, color] of [[112, 30, 0xff6b4a], [96, 33, 0x7df0c6]]) {
    add({
      id: `parasolB${x}`, type: 'parasol', name: 'PARASOL',
      pos: { x, y: 1.5, z }, half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5,
      density: 14, color, restitution: 0.2, friction: 0.6, bonus: 450,
    });
  }

  // the guards themselves, up on their chairs
  LIFEGUARDS.forEach((lg, i) => {
    // the chair's parasol post stands in the middle of the seat, and a guard
    // built at the chair's own x/z was modelled around that post. Half a metre
    // forward puts them on the front of the seat, looking at their water, clear
    // of the post and the backrest. `poseY` is the seat: without it the body is
    // posed at deck height and the chair looks empty from the sling.
    const gx = lg.x + Math.sin(lg.face) * 0.42;
    const gz = lg.z + Math.cos(lg.face) * 0.42;
    add({
      id: `guard${i + 1}`, type: 'npc', name: 'LIFEGUARD',
      pos: { x: gx, y: 3.2, z: gz }, rotY: lg.face, density: 16,
      color: 0xff6b4a, kinematic: true, coat: 0xff6b4a, pants: 0x2f4f72, look: 'parkLifeguard',
      poseY: 3.16,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
    });
  });

  // ---- slide guards: one on every tower deck, standing back from the flume
  // mouths. A rider setting off has someone watching, and the sling has someone
  // up there worth hitting. ----
  TOWERS.forEach((t) => {
    const exits = towerExits(t);
    if (!exits.length) return;
    const e = exits[0];
    const gx = Math.max(t.x - t.halfW + 0.55, Math.min(t.x + t.halfW - 0.55, e.x - e.ux * 1.9));
    const gz = Math.max(t.z - t.halfD + 0.55, Math.min(t.z + t.halfD - 0.55, e.z - e.uz * 1.9));
    add({
      id: `slideGuard-${t.id}`, type: 'npc', name: 'SLIDE GUARD',
      pos: { x: gx, y: t.deck + 0.95, z: gz }, rotY: Math.atan2(e.ux, e.uz),
      density: 16, kinematic: true, coat: 0xff6b4a, pants: 0x2f4f72, look: 'parkLifeguard',
      poseY: t.deck + 0.87,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.24, y: 0.95, z: 0.22 } }],
    });
  });

  // ---- riders on the flumes: a handful of visitors actually coming down the
  // slides on a loop, so the chutes are not running empty all day ----
  const RIDERS = [
    ['kraken-main', 0.03, 0xffd75e, 'parkKid'],
    ['kraken-main', 0.66, 0x8fb6ff, 'parkTourist'],
    ['minnow-main', 0.22, 0x37b6e8, 'parkAdult'],
    ['cyclone-entry', 0.48, 0xff9ac4, 'parkSwimF'],
    // not 0.1: that point is still on the tower deck, so the rider spawned inside it
    ['cove-drop', 0.3, 0x7df0c6, 'parkKidPink'],
    ['racer-left', 0.4, 0xff6b4a, 'parkSun'],
  ];
  RIDERS.forEach(([chuteId, frac, coat, look], i) => {
    const c = CHUTES.find((x) => x.id === chuteId);
    if (!c) return;
    const s = c.ride.len * frac;
    // start where the ride's clock starts, not all of them at the chute mouth
    const p0 = c.ride.pts[Math.min(c.ride.pts.length - 1, Math.round(frac * (c.ride.pts.length - 1)))];
    add({
      id: `slider${i + 1}`, type: 'npc', name: 'RIDER',
      pos: { x: p0.x, y: p0.y + 0.42, z: p0.z }, rotY: 0,
      density: 16, kinematic: true, coat, pants: 0x2f4f72, look,
      slide: { chute: c, s, s0: s, speed: 1.2 },
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.26, y: 0.5, z: 0.24 } }],
    });
  });

  // more visitors through the far zones, so the whole map feels open
  // on the deck, not in the water: these used to stand in the float pool and the
  // kiddie cove with their feet a metre of nothing above the basin floor
  const more = [
    { x: 88.6, z: -21.4, rotY: 0.4, coat: 0x7df0c6, pants: 0x2f343c, look: 'parkSwimMint' },
    { x: 92, z: -41.5, rotY: -0.3, coat: 0xff9ac4, pants: 0x30353d, look: 'parkKidPink' },
    { x: 103, z: -36, rotY: 0.2, coat: 0xffd75e, pants: 0x2b3038, look: 'parkAdultF' },
    { x: 115, z: -45, rotY: 1.1, coat: 0x8fb6ff, pants: 0x33383f, look: 'parkKid' },
    // off the dining chair at (94.1, 13.6), which already has a sitter on it
    { x: 91.5, z: 15.6, rotY: Math.PI, coat: 0xf7f3ea, pants: 0x2f4f72, look: 'parkSun' },
    { x: 30, z: -20.5, rotY: 0.2, coat: 0xff6b4a, pants: 0x2b3038, look: 'parkTourist' },
  ];
  more.forEach((m, i) => {
    if (!crowdOpen(i + 11, crowdDensity, i < 2)) return;
    add({
      id: `guest2-${i + 1}`, type: 'npc', name: 'VISITOR',
      pos: { x: m.x, y: 1.0, z: m.z }, rotY: m.rotY, density: 16,
      color: m.coat, kinematic: true, coat: m.coat, pants: m.pants, look: m.look,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
    });
  });
  // and one strolling the new promenade
  add({
    id: 'guestWalk3', type: 'npc', name: 'VISITOR', pos: { x: 66, y: 1.0, z: -20.2 }, density: 16,
    color: 0x7df0c6, kinematic: true, coat: 0x7df0c6, pants: 0x2f343c, look: 'parkSwimF',
    walk: { from: { x: 66, y: 1.0, z: -20.2 }, to: { x: 94, y: 1.0, z: -20.2 }, speed: 0.14 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  });

  // ---- the wave beach's own dressing, then one cluster per district ----
  waveBeachProps(add);
  waveBeachLifeProps(add);
  parkDressingProps(add);
  parkInteractionProps(add);
  playYardProps(add);
  parkDetailProps(add);

  // ---- the crowd: a busy day out, spread across the whole park ----
  // A phone carries a smaller cast, but not a different park: the same people
  // are dropped every visit (the pick is a hash of their number), and the queues,
  // the splash-pad kids and the guards on duty always stay.
  let crowdN = 0;
  const visitor = (o, keep = false) => {
    crowdN += 1;
    if (!crowdOpen(crowdN, crowdDensity, keep)) return;
    add({
      id: `visitor${crowdN}`, type: 'npc', name: 'VISITOR',
      pos: { x: o.x, y: o.y == null ? 1.0 : o.y, z: o.z }, rotY: o.rotY || 0,
      density: 16, kinematic: true, coat: 0xf7f3ea, pants: 0x2f4f72,
      look: o.look || 'parkAdult', activity: o.activity || null,
      sit: o.sit === true, animIdle: o.idle || null,
      walk: o.walk || null,
      // A sitter's collider starts above the tallest seat (a dining chair is a
      // 1 m box). With it around the body, every guest shoved their own lounger
      // or chair out from under them on the first frame, and swept the plates
      // off the food-court tables: 0.2-0.5 m of drift, and food 1.4 m away.
      boxes: [o.sit
        ? { offset: { x: 0, y: 1.28 - (o.y == null ? 1.0 : o.y), z: 0 }, half: { x: 0.22, y: 0.22, z: 0.2 } }
        : { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
    });
  };

  // visitors strolling the promenades, in both directions, at their own pace
  // Every stretch follows the paving. The numbers here are measured against the
  // level's own floor and walls: no route crosses a pool, the river or a fence,
  // and each one keeps half a metre clear of the posts it passes.
  const ROUTES = [
    { from: [12, 20.4], to: [40, 20.4], look: 'parkSwimF', speed: 0.16 },
    { from: [54, 0.5], to: [94, 0.5], look: 'parkTourist', speed: 0.15 },
    { from: [54, -20.6], to: [96, -20.6], look: 'parkAdultF', speed: 0.14 },
    { from: [12, -19.2], to: [44, -19.2], look: 'parkSwimPink', speed: 0.17 },
    { from: [74, 15.2], to: [96, 15.2], look: 'parkSun', speed: 0.13 },
    { from: [96, -16.9], to: [106, -16.9], look: 'parkAdult', speed: 0.14 },
    { from: [112, 4.8], to: [130, 4.8], look: 'parkSwimGreen', speed: 0.16 },
    { from: [118, 5.2], to: [134, 5.2], look: 'parkTourist', speed: 0.15 },
    { from: [148, 19.6], to: [180, 19.6], look: 'parkSun', speed: 0.14 },
    { from: [150, -18.8], to: [178, -18.8], look: 'parkAdultF', speed: 0.13 },
    { from: [54, -18.6], to: [72, -18.6], look: 'parkAdult', speed: 0.15 },
    { from: [22.5, 14.6], to: [34, 14.6], look: 'parkSwimCoral', speed: 0.15 },
    { from: [60, 5.4], to: [86, 5.4], look: 'parkTourist', speed: 0.14 },
    { from: [98, -21.2], to: [106, -21.2], look: 'parkKid', speed: 0.18 },
    { from: [78, -19.4], to: [88, -19.4], look: 'parkSun', speed: 0.13 },
  ];
  // the four longest promenades always have their stroller, even at the phone's
  // crowd share: an empty straight path is the one place the thinning shows
  ROUTES.forEach((r, i) => visitor({
    x: r.from[0], z: r.from[1], look: r.look, activity: 'walk',
    walk: { from: { x: r.from[0], y: 1.0, z: r.from[1] }, to: { x: r.to[0], y: 1.0, z: r.to[1] }, speed: r.speed },
  }, i < 4));

  // people on the sun loungers, facing the water
  const SITTERS = [
    { x: 12, z: 17.6, rot: Math.PI, look: 'parkSwimF' },
    { x: 20.4, z: 17.6, rot: Math.PI, look: 'parkSwimPink' },
    { x: 28.8, z: 17.6, rot: Math.PI, look: 'parkAdultF' },
    { x: 37.2, z: 17.6, rot: Math.PI, look: 'parkSwimCoral' },
    { x: 56, z: -44.6, rot: 0, look: 'parkSun' },
    { x: 64, z: -44.6, rot: 0, look: 'parkSwimMint' },
    { x: 116.5, z: -46, rot: 0, look: 'parkSwimF' },
    { x: 116.5, z: -39.6, rot: 0, look: 'parkAdult' },
    { x: 98, z: 18, rot: 0, look: 'parkSwimLilac' },
    { x: 118, z: 18, rot: 0, look: 'parkSun' },
    // on the beach beds at the far end
    { x: 148, z: 22.4, rot: 0, look: 'parkSwimPink' },
    { x: 164, z: 22.4, rot: 0, look: 'parkSun' },
    // eating at the food-court tables
    { x: 84.5, z: 13.6, rot: Math.PI / 2, look: 'parkTourist' },
    { x: 94.1, z: 13.6, rot: -Math.PI / 2, look: 'parkKid' },
    { x: 97.7, z: 13.6, rot: Math.PI / 2, look: 'parkAdultF' },
    { x: 107.3, z: 13.6, rot: -Math.PI / 2, look: 'parkSwimLilac' },
    { x: 84.5, z: 18.8, rot: Math.PI / 2, look: 'parkTourist' },
    { x: 107.3, z: 18.8, rot: -Math.PI / 2, look: 'parkAdult' },
  ];
  SITTERS.forEach((s) => visitor({ x: s.x, z: s.z, y: 0.72, rotY: s.rot, look: s.look, sit: true, idle: 'look' }));

  // the queue for the slides, shuffling forward two at a time
  // The first three queue on the deck north of the twin slides. They used to
  // stand at x 1.4-2.6, which is the river's west bend: 1.9 m of air under them.
  const QUEUE = [
    { x: 9.2, z: 24.2, rot: 0 }, { x: 10.8, z: 23.4, rot: 0.2 }, { x: 8.4, z: 22.8, rot: -0.1 },
    { x: 31.2, z: 26.6, rot: -0.2 }, { x: 33.0, z: 25.5, rot: 0.1 }, { x: 31.6, z: 24.4, rot: 0.3 },
  ];
  QUEUE.forEach((q, i) => visitor({
    x: q.x, z: q.z, rotY: q.rot, activity: 'wait',
    look: ['parkSwim', 'parkSwimF', 'parkKid', 'parkTourist', 'parkSwimGreen', 'parkKidPink'][i % 6],
  }, true));

  // children in the splash pad, running about in the spray
  const PAD_KIDS = [
    { x: 114.2, z: 0.4, look: 'parkKid' }, { x: 117.6, z: -2.4, look: 'parkKidPink' },
    { x: 120.8, z: -0.6, look: 'parkKid' }, { x: 124.4, z: -2.8, look: 'parkKidPink' },
    { x: 127.6, z: -0.8, look: 'parkKid' }, { x: 129.2, z: -8.2, look: 'parkKidPink' },
  ];
  PAD_KIDS.forEach((k) => visitor({ x: k.x, z: k.z, look: k.look, activity: 'play', idle: 'look' }, true));
  visitor({
    x: 111.0, z: -4.6, look: 'parkAdultF', activity: 'walk',
    walk: { from: { x: 111.0, y: 1.0, z: -4.6 }, to: { x: 111.0, y: 1.0, z: -11.0 }, speed: 0.12 },
  });

  // the watchers: at the edge of the water, keeping an eye on the ride
  const WATCHERS = [
    { x: 10, z: 14.2, rot: Math.PI }, { x: 24, z: 14.2, rot: Math.PI },
    { x: 38, z: 14.2, rot: Math.PI }, { x: 44, z: -19.4, rot: 0 },
    { x: 58, z: -19.4, rot: 0 },
    { x: 146, z: 19.2, rot: Math.PI }, { x: 160, z: -19.6, rot: 0 },
    { x: 176, z: 19.2, rot: Math.PI },
  ];
  WATCHERS.forEach((w, i) => visitor({
    x: w.x, z: w.z, rotY: w.rot, activity: 'spectate',
    look: ['parkSwimGreen', 'parkTourist', 'parkSwimNavy', 'parkAdultF', 'parkSun'][i % 5],
  }));

  // ---- the wave beach on a busy afternoon: guards up on the towers, people on
  // the towels and the court, kids in the sand, a queue at the bar and more
  // watchers at the coping. The beach is the park's main attraction, so it has
  // the park's biggest crowd. ----
  visitor({ x: 152.5, z: 37.4, y: 3.47, rotY: 0, look: 'parkLifeguard', activity: 'spectate' }, true);
  visitor({ x: 167.5, z: 37.4, y: 3.47, rotY: 0, look: 'parkLifeguardF', activity: 'spectate' }, true);
  // sunbathers on the beach towels, up on one elbow
  for (const s of [
    { x: 152.2, z: 30.6, rot: 0.15, look: 'parkSun' },
    { x: 166.4, z: 31.6, rot: -0.3, look: 'parkSwimPink' },
    { x: 174.8, z: 37.0, rot: 0.3, look: 'parkAdultF' },
  ]) visitor({ x: s.x, z: s.z, y: 0.5, rotY: s.rot, look: s.look, sit: true, idle: 'look' });
  // the volleyball court: one either side of the net
  visitor({ x: 157.2, z: 30.6, rotY: -1.5, look: 'parkSwimMint', activity: 'play', idle: 'look' });
  visitor({ x: 163.0, z: 28.4, rotY: 1.5, look: 'parkTourist', activity: 'play', idle: 'look' });
  // children digging in the sand where the beach is quiet
  [
    { x: 155.6, z: 35.8, look: 'parkKid' },
    { x: 164.6, z: 35.2, look: 'parkKidPink' },
    // not 176.6, 31: that is where the beach balls lie, and the kid started inside one
    { x: 177.8, z: 32.6, look: 'parkKid' },
  ].forEach((k, i) => visitor({ x: k.x, z: k.z, rotY: i * 1.1, look: k.look, activity: 'play', idle: 'look' }));
  // the bar queue, past the stools, facing the counter
  [
    { x: 182.1, z: -21.6, look: 'parkAdultF' },
    { x: 182.1, z: -23.2, look: 'parkTourist' },
    { x: 182.1, z: -24.8, look: 'parkSwimF' },
  ].forEach((q, i) => visitor({ x: q.x, z: q.z, rotY: Math.PI / 2, look: q.look, activity: 'wait' }, i < 2));
  // and a couple more at the coping, watching the swell come in
  visitor({ x: 157.8, z: 18.9, rotY: Math.PI, look: 'parkSwimNavy', activity: 'spectate' });
  visitor({ x: 168.6, z: 18.9, rotY: Math.PI, look: 'parkSun', activity: 'spectate' });
  // two more people stretched out on the beach beds, the kids at the sandcastle,
  // and a pair up on the lawn watching the swell roll in
  for (const [x, z, look] of [[154, 22.4, 'parkSun'], [172, 22.4, 'parkSwimMint']]) {
    visitor({ x, z, y: 0.72, rotY: 0, look, sit: true, idle: 'look' });
  }
  // the sandcastle kids
  for (const [x, z, look, rot] of [[154.0, 37.9, 'parkKid', 0.9], [155.6, 37.6, 'parkKidPink', -0.7]]) {
    visitor({ x, z, rotY: rot, look, activity: 'play', idle: 'look' });
  }
  for (const [x, z, look] of [[159.6, -28.6, 'parkAdultF'], [161.2, -28.8, 'parkTourist']]) {
    visitor({ x, z, rotY: Math.PI, look, activity: 'spectate', idle: 'look' });
  }

  // pairs standing about, talking about the one that got away
  const PAIRS = [
    { a: [74, 6.4], b: [75.9, 7.2], lookA: 'parkSwimPink', lookB: 'parkAdult' },
    { a: [90, 20], b: [91.7, 20.8], lookA: 'parkTourist', lookB: 'parkSwimF' },
  ];
  for (const p of PAIRS) {
    visitor({ x: p.a[0], z: p.a[1], rotY: 0.7, look: p.lookA, activity: 'chat', idle: 'chat' });
    visitor({ x: p.b[0], z: p.b[1], rotY: -2.4, look: p.lookB, activity: 'chat', idle: 'chat' });
  }

  // The quiet corners are not empty: the east bank of the main pool, the river
  // walk, the family-pool rail, the picnic lawn, the slide yard and the beach
  // club. Six people over a 200 m park — enough to fill the gaps, not enough to
  // turn a quiet lawn into a crowd.
  [
    { x: 62, z: -4, rotY: -1.4, look: 'parkSwimNavy', activity: 'spectate' },
    { x: 88, z: -4, rotY: 0.2, look: 'parkTourist', activity: 'look' },
    { x: 128, z: -16, rotY: Math.PI, look: 'parkAdultF', activity: 'spectate' },
    { x: 74, z: 20, rotY: 0.4, look: 'parkSwimPink', activity: 'chat' },
    { x: 136, z: 20, rotY: -0.8, look: 'parkSun', activity: 'look' },
    { x: 146, z: 32, rotY: -1.0, look: 'parkSwimGreen', activity: 'look' },
  ].forEach((v) => visitor({ ...v, idle: 'look' }));

  // guards on foot, patrolling their patch of deck
  visitor({ x: 26, z: -19.6, rotY: 0.3, look: 'parkLifeguard', activity: 'wait' }, true);
  visitor({ x: 8, z: 15.4, rotY: Math.PI, look: 'parkLifeguardF', activity: 'wait' }, true);
  visitor({ x: 104, z: -2.0, rotY: -1.2, look: 'parkLifeguardF', activity: 'wait' }, true);

  /* ------------------------------------------------- phase 5: the deck's gaps */
  // The park had its rides, its crowd and its loose kit. What it was missing was
  // the boring, believable layer: a sign at each zone entrance, benches and
  // planters where the promenade actually runs, coolers and crates outside the
  // kiosks, and rescue kit at the stations that never got any. Every piece is
  // checked against the pools, the river, the towers and the ride decks before it
  // is added, and every one is a real prop with a bonus.
  const put = (def) => { if (deckClear(def.pos.x, def.pos.z)) add(def); };

  // ---- zone signs: one at each entrance, facing the way people arrive ----
  for (const [id, x, z, yaw, text, bg] of [
    ['junior', 58.0, 12.6, Math.PI, 'JUNIOR SPLASH', 0x2f6f8a],
    ['pad', 118.0, 8.6, Math.PI, 'PLAY PAD', 0x3f7f5a],
    ['racer', 72.0, 34.0, 0, 'RACER ROW', 0x8a4a2f],
    ['wave', 170.0, 24.0, 0, 'WAVE BEACH', 0x1f6f78],
    ['float', 74.0, -44.0, 0, 'FLOAT ZONE', 0x6a4a8a],
  ]) {
    put({
      id: `p5sign-${id}`, type: 'parkSign', name: 'PARK SIGN',
      pos: { x, y: 0.85, z }, rotY: yaw,
      half: { x: 1.0, y: 0.85, z: 0.08 }, density: 22,
      signText: text, signBg: bg, signFg: 0xfdf6e6,
      restitution: 0.08, friction: 0.7, bonus: 400,
    });
  }

  // ---- benches where the promenade is long, each with a bin and a planter ----
  for (const [id, x, z, yaw] of [
    ['river', 70.0, 8.4, Math.PI],
    ['prom', 100.0, 22.0, 0],
    ['north', 58.2, -5.8, 0],
    ['mid', 121.0, 3.8, Math.PI],
  ]) {
    put({
      id: `p5bench-${id}`, type: 'bench', name: 'BENCH',
      pos: { x, y: 0.42, z }, rotY: yaw,
      half: { x: 0.9, y: 0.42, z: 0.32 }, density: 26, color: 0xf2b544,
      restitution: 0.2, friction: 0.7, bonus: 300,
    });
  }
  for (const [id, x, z] of [['north', 82.0, 4.0], ['pad', 120.0, 2.0], ['east', 130.0, 8.0], ['food', 104.0, 24.0]]) {
    put({
      id: `p5plant-${id}`, type: 'planter', name: 'PLANTER',
      pos: { x, y: 0.4, z }, half: { x: 0.5, y: 0.4, z: 0.5 },
      density: 60, color: 0x8a7f6a, restitution: 0.15, friction: 0.8, bonus: 500,
    });
  }
  for (const [id, x, z] of [['prom', 60.0, -4.0], ['food', 104.0, 22.0], ['kiosk', 116.0, 10.0], ['junior', 58.0, 6.0]]) {
    put({
      id: `p5bin-${id}`, type: 'bin', name: 'BIN',
      pos: { x, y: 0.55, z }, radius: 0.42, halfHeight: 0.55, density: 18,
      color: 0x6fbf5a, restitution: 0.2, friction: 0.65, bonus: 250,
    });
  }

  // ---- the kiosks' back door: a cooler, a crate of cups and a stack of cups on
  // the far side of each counter, where the staff keep them ----
  for (const [id, x, z, y, c] of [
    ['kioskA', 110.0, 22.0, 0.27, 0x6fd6c4],
    ['kioskB', 116.2, 6.6, 0.27, 0xffd75e],
    ['kioskC', 112.6, 22.4, 0.17, 0xff6b4a],
    ['kioskD', 117.8, 6.9, 0.17, 0x37b6e8],
  ]) {
    put({
      id: `p5kit-${id}`, type: id.includes('kioskC') || id.includes('kioskD') ? 'sodaCrate' : 'cooler',
      name: id.includes('kioskC') || id.includes('kioskD') ? 'SODA CRATE' : 'ICE COOLER',
      pos: { x, y, z }, rotY: 0.3,
      half: id.includes('kioskC') || id.includes('kioskD') ? { x: 0.3, y: 0.17, z: 0.22 } : { x: 0.34, y: 0.24, z: 0.22 },
      density: id.includes('kioskC') || id.includes('kioskD') ? 10 : 22, color: c,
      restitution: 0.25, friction: 0.65, bonus: 280,
    });
  }

  // ---- a second sun-bed row on the picnic lawn, with its parasol between the
  // beds, the way a pool deck is actually laid out ----
  for (const [i, [x, z]] of [[64.0, 22.0], [66.4, 22.0], [168.2, 24.2], [170.6, 24.2]].entries()) {
    put({
      id: `p5lounger${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x, y: 0.28, z }, rotY: 0, half: { x: 0.95, y: 0.28, z: 0.36 },
      density: 26, color: 0xfbf9f3, restitution: 0.2, friction: 0.7, bonus: 350,
    });
  }
  for (const [i, [x, z, c]] of [[65.2, 22.0, 0x1f3557], [169.4, 24.2, 0x2b4a6f]].entries()) {
    put({
      id: `p5parasol${i + 1}`, type: 'parasol', name: 'PARASOL',
      pos: { x, y: 1.5, z }, half: { x: 1.25, y: 1.5, z: 1.25 }, radius: 0.08, halfHeight: 1.5,
      density: 14, color: c, stripes: true, restitution: 0.2, friction: 0.6, bonus: 450,
    });
  }
  for (const [i, [x, z]] of [[71.3, 22.2], [73.3, 22.2]].entries()) {
    put({
      id: `p5chair${i + 1}`, type: 'chair', name: 'CHAIR',
      pos: { x, y: 0.44, z }, half: { x: 0.26, y: 0.44, z: 0.26 },
      density: 10, color: 0xf7f3ea, restitution: 0.2, friction: 0.7, bonus: 200,
    });
  }
  put({
    id: 'p5table', type: 'table', name: 'POOLSIDE TABLE',
    pos: { x: 72.3, y: 0.3, z: 22.2 }, half: { x: 0.45, y: 0.3, z: 0.45 },
    density: 30, color: 0xf7f3ea, restitution: 0.2, friction: 0.7, bonus: 380,
  });

  // ---- rescue kit at the stations that had none: a board along the guard's
  // sight line and a can a stride behind, the same layout as the four chairs
  // that already carry it ----
  for (const guard of LIFEGUARDS) {
    // the four chairs and the three wave towers already carry theirs (the tower
    // foot is where the beach crowd stands, so a board there would be underfoot)
    if (['lg-main-w', 'lg-deep', 'lg-family', 'lg-float', 'lg-wave-w', 'lg-wave-e', 'lg-wave-n'].includes(guard.id)) continue;
    const bx = guard.x + Math.cos(guard.face) * 1.35;
    const bz = guard.z + Math.sin(guard.face) * 1.35;
    put({
      id: `p5board-${guard.id}`, type: 'rescueBoard', name: 'RESCUE BOARD',
      pos: { x: bx, y: 0.12, z: bz }, rotY: guard.face + Math.PI / 2,
      half: { x: 1.12, y: 0.1, z: 0.3 }, density: 18,
      restitution: 0.25, friction: 0.7, bonus: 420,
    });
    const cx = guard.x + Math.cos(guard.face + 1.9) * 1.15;
    const cz = guard.z + Math.sin(guard.face + 1.9) * 1.15;
    put({
      id: `p5can-${guard.id}`, type: 'rescueCan', name: 'RESCUE CAN',
      pos: { x: cx, y: 0.2, z: cz }, rotY: guard.face + 0.4,
      half: { x: 0.38, y: 0.2, z: 0.2 }, density: 14,
      restitution: 0.4, friction: 0.5, bonus: 360,
    });
  }

  // ---- a bucket at the pools that had none, and a skimmer by the junior basin ----
  for (const [id, x, z, c] of [
    ['junior', 110.0, -2.0, 0x37b6e8],
    ['twin', -6.2, 18.0, 0xff9ac4],
    ['bowl', -16.4, -16.0, 0xffd75e],
    ['north', 52.2, 38.8, 0x7df0c6],
  ]) {
    put({
      id: `p5bucket-${id}`, type: 'bucket', name: 'DECK BUCKET',
      pos: { x, y: 0.24, z }, radius: 0.22, halfHeight: 0.24, density: 8,
      color: c, restitution: 0.45, friction: 0.45, bonus: 160,
    });
  }
  put({
    id: 'p5skimmer', type: 'skimmer', name: 'POOL SKIMMER',
    pos: { x: 56.4, y: 0.16, z: -6.2 }, rotY: -0.5,
    half: { x: 0.85, y: 0.16, z: 0.2 }, density: 8,
    restitution: 0.35, friction: 0.55, bonus: 240,
  });

  // ---- phase 5: the dead zones get hittables, so a chain never dies ----
  // Every prop here uses a type the park already knows, so it comes with a
  // collider, an impact entry and a reaction for free. put() keeps them all
  // off the deck plates and pool rims.

  // the two empty sand aprons either side of the wave pool (z 18..27 and -27..-18)
  // two rows set back from the rim, clear of the visitor path along z = 19.6
  const p5ApronBeds = [
    [147.5, 24.0, 0], [150.0, 24.0, 0], [152.5, 24.0, 0], [155.0, 24.0, 0],
    [166.0, 24.0, 0], [168.5, 24.0, 0], [171.0, 24.0, 0], [173.5, 24.0, 0],
    // the south beds stand on the beach strip behind the wave terrace, which is
    // solid step and keeps everything out of z -20.5..-28.8
    [146.6, -31.0, 0], [149.2, -31.0, 0], [151.8, -31.0, 0],
    [174.6, -31.0, 0], [176.8, -31.0, 0], [179.0, -31.0, 0],
  ];
  p5ApronBeds.forEach(([x, z, yaw], i) => {
    put({
      id: `p5apronLounger${i + 1}`, type: 'lounger', name: 'SUN LOUNGER',
      pos: { x, y: 0.36, z }, rotY: yaw,
      half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26,
      color: [0xf7f3ea, 0xffd75e, 0x37b6e8, 0xff6b4a][i % 4],
      restitution: 0.2, friction: 0.7, bonus: 350,
    });
  });

  // a tiki bar on the north apron: three stools, a counter and a stock of cups
  put({
    id: 'p5tikiBar', type: 'table', name: 'TIKI BAR',
    pos: { x: 160.5, y: 0.55, z: 21.0 }, rotY: 0,
    half: { x: 1.5, y: 0.55, z: 0.5 }, density: 30, color: 0xb9803e,
    restitution: 0.2, friction: 0.7, bonus: 520,
  });
  for (const [i, x] of [159.0, 160.5, 162.0].entries()) {
    put({
      id: `p5tikiStool${i + 1}`, type: 'chair', name: 'BAR STOOL',
      pos: { x, y: 0.44, z: 22.0 },
      half: { x: 0.26, y: 0.44, z: 0.26 }, density: 10, color: 0xff6b4a,
      restitution: 0.2, friction: 0.7, bonus: 200,
    });
  }

  // loose stock and toys on both aprons: crates, cones, coolers and balls
  const p5ApronStock = [
    ['crate', 146.4, 21.4, 0.42], ['crate', 147.3, 21.4, 0.42], ['bucket', 149.0, 21.6, 0.24],
    ['cooler', 152.0, 21.6, 0.28], ['bin', 174.4, 21.6, 0.57],
    ['crate', 146.4, -29.5, 0.42], ['crate', 147.3, -29.5, 0.42], ['bucket', 161.6, -29.4, 0.24],
    ['cooler', 175.4, -30.6, 0.28], ['bin', 158.0, -29.4, 0.57],
  ];
  const p5Shapes = {
    crate: { type: 'crate', name: 'CRATE', half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, bonus: 300 },
    bucket: { type: 'bucket', name: 'DECK BUCKET', radius: 0.22, halfHeight: 0.22, density: 8, color: 0xff6b4a, bonus: 180 },
    cooler: { type: 'cooler', name: 'COOLER', half: { x: 0.45, y: 0.3, z: 0.3 }, density: 16, color: 0x37b6e8, bonus: 260 },
    bin: { type: 'bin', name: 'LITTER BIN', half: { x: 0.34, y: 0.42, z: 0.34 }, density: 18, color: 0x4f7f5a, bonus: 220 },
  };
  p5ApronStock.forEach(([kind, x, z, y], i) => {
    const kit = p5Shapes[kind];
    put({ ...kit, id: `p5apronStock${i + 1}`, pos: { x, y, z } });
  });

  // beach balls scattered over both aprons: light, bouncy, easy to chain
  for (const [i, [x, z, color]] of [
    [148.8, 22.6, 0xffd75e], [156.4, 22.2, 0xff6b4a], [164.2, 22.4, 0x37b6e8],
    [170.4, 22.0, 0x7df0c6], [175.6, 22.6, 0xff9ac4],
    [149.0, -29.5, 0x7df0c6], [157.2, -30.4, 0xffd75e], [162.4, -31.2, 0xff9ac4],
    [177.6, -29.5, 0x37b6e8],
  ].entries()) {
    put({
      id: `p5apronBall${i + 1}`, type: 'ball', name: 'BEACH BALL', pos: { x, y: 0.44, z },
      radius: BALL, shape: 'ball', density: 9, color, restitution: 0.62, friction: 0.35, bonus: 400,
    });
  }

  // stacked ring floats: a pyramid of tubes on each apron corner
  for (const [set, sx, sz] of [['N', 176.6, 20.6], ['S', 144.6, -30.0]]) {
    for (let i = 0; i < 3; i += 1) {
      put({
        id: `p5ringStack${set}${i + 1}`, type: 'tube', name: 'POOL TUBE',
        pos: { x: sx, y: 0.3 + (i === 2 ? 0.34 : 0), z: sz + (i === 1 ? 0.62 : 0) },
        half: TUBE, density: 22, color: [0xff6b4a, 0xffd75e, 0x37b6e8][i % 3],
        restitution: 0.45, friction: 0.5, bonus: 500,
      });
    }
  }

  // (the east strip beside the wave pool is a solid building, so the sand
  // triangle there has no floor to stand props on and stays clear)

  // the south-west corner: the yard behind the bowl, empty lawn before
  for (const [i, [x, z]] of [[-34.0, -48.0], [-31.0, -50.4], [-28.4, -47.0], [-33.2, -52.6], [-29.0, -54.0]].entries()) {
    put({
      id: `p5swCrate${i + 1}`, type: 'crate', name: 'CRATE', pos: { x, y: 0.42, z },
      half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: 0xb08a5a, bonus: 300,
    });
  }
  for (const [i, [x, z]] of [[-35.6, -45.0], [-26.2, -51.4], [-31.8, -56.6]].entries()) {
    put({
      id: `p5swBall${i + 1}`, type: 'ball', name: 'BEACH BALL', pos: { x, y: 0.44, z },
      radius: BALL, shape: 'ball', density: 9, color: [0xffd75e, 0xff6b4a, 0x7df0c6][i],
      restitution: 0.62, friction: 0.35, bonus: 400,
    });
  }
  for (const [i, [x, z, yaw]] of [[-36.4, -50.2, 0.3], [-27.6, -45.6, -0.4]].entries()) {
    put({
      id: `p5swBench${i + 1}`, type: 'bench', name: 'BENCH',
      pos: { x, y: 0.42, z }, rotY: yaw,
      half: { x: 0.9, y: 0.42, z: 0.32 }, density: 26, color: 0xf2b544,
      restitution: 0.2, friction: 0.7, bonus: 300,
    });
  }

  // bare deck strips between the main pool and the lagoon: a row of stock
  for (const [i, [x, z, kind]] of [
    [47.0, -22.0, 'crate'], [47.8, -22.0, 'crate'], [47.4, -17.2, 'crate'],
    [48.6, -8.4, 'bucket'], [48.6, -7.2, 'bucket'], [49.4, -3.0, 'crate'],
    [56.2, -14.0, 'cooler'], [58.0, -6.0, 'bench'], [56.4, -2.4, 'bench'],
  ].entries()) {
    const kit = kind === 'bench' ? { type: 'bench', name: 'BENCH', half: { x: 0.9, y: 0.42, z: 0.32 }, density: 26, color: 0xf2b544, bonus: 300 } : p5Shapes[kind];
    put({ ...kit, id: `p5strip${i + 1}`, pos: { x, y: kit.half ? kit.half.y + 0.02 : 0.34, z } });
  }

  // the wave pool itself: an inflatable obstacle course of tubes and rings,
  // floating on the surface and shoved around by the wave machine
  for (const [i, x] of [150.2, 152.4, 154.6, 168.0, 170.2, 172.4].entries()) {
    add({
      id: `p5waveTube${i + 1}`, type: i % 2 ? 'lilo' : 'tube', name: i % 2 ? 'POOL LILO' : 'POOL TUBE',
      pos: { x, y: WAVE_POOL.surface ?? -0.08, z: (i % 2 ? 3.2 : -3.4) }, rotY: i * 0.4,
      half: i % 2 ? LILO : TUBE, density: 16, color: [0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6][i % 4],
      restitution: 0.45, friction: 0.5, bonus: 500,
    });
  }
  for (const [i, x] of [158.2, 161.0, 163.8, 166.6].entries()) {
    add({
      id: `p5waveBall${i + 1}`, type: 'ball', name: 'BEACH BALL',
      pos: { x, y: 0.1, z: (i % 2 ? 5.4 : -5.6) },
      radius: BALL, shape: 'ball', density: 9, color: [0xffd75e, 0xff6b4a, 0x37b6e8, 0x7df0c6][i],
      restitution: 0.62, friction: 0.35, bonus: 400,
    });
  }

  // ---- phase 5 extras: the landmark props the aprons were still missing ----
  // lifeguard towers at the apron ends: tall, heavy and easy to spot from the
  // sling, and they topple rather than break
  for (const [id, x, z, yaw] of [['N', 151.4, 26.0, Math.PI], ['S', 155.0, -30.6, 0]]) {
    put({
      id: `p5guardTower${id}`, type: 'lifeguardTower', name: 'LIFEGUARD TOWER',
      pos: { x, y: 1.6, z }, rotY: yaw,
      half: { x: 1.0, y: 1.6, z: 1.0 }, density: 55, color: 0xf7f3ea,
      restitution: 0.1, friction: 0.8, bonus: 950,
    });
  }

  // a volleyball net on the sand behind the wave terrace (the terrace itself is
  // solid step, so the beach strip past it is where the games are)
  put({
    id: 'p5volleyNet', type: 'volleyNet', name: 'VOLLEYBALL NET',
    pos: { x: 165.0, y: 1.05, z: -30.2 },
    half: { x: 2.0, y: 1.05, z: 0.12 }, density: 18, color: 0xf4f1e6,
    restitution: 0.15, friction: 0.7, bonus: 600,
  });

  // two cabanas on the same beach strip, cream posts and a coloured roof
  for (const [i, [x, c]] of [[168.4, 0xff6b4a], [171.6, 0x37b6e8]].entries()) {
    put({
      id: `p5cabana${i + 1}`, type: 'cabana', name: 'POOLSIDE CABANA',
      pos: { x, y: 1.05, z: -30.6 },
      half: { x: 1.05, y: 1.05, z: 1.05 }, density: 28, color: c,
      restitution: 0.15, friction: 0.75, bonus: 650,
    });
  }

  // an ice-cream cart on the north apron, clear of the lounger row
  put({
    id: 'p5iceCart', type: 'foodcart', name: 'ICE CREAM CART',
    pos: { x: 151.0, y: 0.8, z: 26.0 }, rotY: 0.25,
    half: { x: 1.1, y: 0.8, z: 0.6 }, density: 40, color: 0xffd75e, foodKind: 'icecream',
    restitution: 0.2, friction: 0.7, bonus: 900,
  });

  // NO RUNNING signposts on the two deck corners beside the wave pool
  for (const [id, x, z, yaw] of [['NW', 144.4, 18.8, 0], ['SE', 179.6, -18.8, Math.PI]]) {
    put({
      id: `p5runSign${id}`, type: 'parkSign', name: 'NO RUNNING SIGN',
      pos: { x, y: 0.85, z }, rotY: yaw,
      half: { x: 1.0, y: 0.85, z: 0.08 }, density: 22,
      signText: 'NO RUNNING', signBg: 0x1f6f78, signFg: 0xfdf6e6,
      restitution: 0.08, friction: 0.7, bonus: 400,
    });
  }

  // ---- phase 5: the perimeter edges ---------------------------------------
  // The middle of the park was full; the strips along the far west, the north
  // and the south edges still had 15 m stretches with nothing to hit. Small
  // beach-service stops on the open paving close those gaps, using types the
  // park already knows. `put` keeps the ones near the river or a vent out.
  const p5EdgeKits = {
    crate: { type: 'crate', name: 'SUPPLY CRATE', half: { x: 0.4, y: 0.4, z: 0.4 }, density: 45, color: [0xb08a5a, 0x9a7448], bonus: 300, y: 0.42 },
    barrel: { type: 'barrel', name: 'BARREL', radius: 0.36, halfHeight: 0.45, density: 30, color: [0x8d939b, 0x5a6b8a], bonus: 280, y: 0.47 },
    cooler: { type: 'cooler', name: 'COOLER', half: { x: 0.45, y: 0.3, z: 0.3 }, density: 16, color: [0x37b6e8, 0xffd75e], bonus: 260, y: 0.32 },
    bin: { type: 'bin', name: 'LITTER BIN', radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, bonus: 250, y: 0.57 },
    bucket: { type: 'bucket', name: 'DECK BUCKET', radius: 0.22, halfHeight: 0.22, density: 8, color: 0xff6b4a, bonus: 180, y: 0.24 },
    chair: { type: 'chair', name: 'BEACH CHAIR', half: { x: 0.26, y: 0.44, z: 0.26 }, density: 10, color: [0xf7f3ea, 0xffd75e, 0x37b6e8], bonus: 200, y: 0.46 },
    table: { type: 'table', name: 'PICNIC TABLE', half: { x: 0.5, y: 0.4, z: 0.5 }, density: 30, color: 0xd9cdb8, bonus: 380, y: 0.42 },
    bench: { type: 'bench', name: 'BENCH', half: { x: 0.9, y: 0.42, z: 0.32 }, density: 26, color: 0xf2b544, bonus: 300, y: 0.44 },
    ball: { type: 'ball', name: 'BEACH BALL', radius: BALL, shape: 'ball', density: 9, color: [0xffd75e, 0xff6b4a, 0x37b6e8, 0x7df0c6], bonus: 400, restitution: 0.62, friction: 0.35, y: 0.42 },
    lounger: { type: 'lounger', name: 'SUN LOUNGER', half: { x: 0.95, y: 0.28, z: 0.36 }, density: 26, color: 0xf7f3ea, bonus: 350, y: 0.34 },
  };
  const P5_EDGE_STOPS = [
    // north-west and west edge
    ['crate', -35.0, 51.5], ['bucket', -33.2, 52.4], ['bench', -36.0, 55.5],
    ['crate', -19.0, 51.8], ['barrel', -16.8, 52.6], ['bin', -4.5, 52.0],
    ['chair', -2.2, 52.6], ['table', 8.0, 52.0], ['lounger', 11.2, 53.0], ['ball', 13.4, 52.2],
    ['bench', -35.5, -28.0], ['crate', -36.0, -34.0], ['bucket', -34.2, -35.0],
    // south-west and south edge
    ['bin', -35.0, -42.5], ['crate', -33.0, -43.4], ['bucket', -19.0, -44.5],
    ['table', -4.0, -43.0], ['chair', -1.8, -43.8], ['crate', -6.0, -56.0],
    ['barrel', -3.5, -56.8], ['lounger', 5.0, -56.0], ['bench', 18.0, -56.5],
    ['table', 32.0, -56.0], ['chair', 34.2, -56.8], ['crate', 45.0, -55.5], ['ball', 47.2, -56.0],
    // north-east edge
    ['bench', 128.0, 51.8], ['bin', 130.5, 52.6], ['crate', 139.0, 55.0],
    ['barrel', 141.2, 55.8], ['lounger', 151.0, 53.5], ['table', 164.0, 54.0],
    ['chair', 166.2, 54.8], ['crate', 176.0, 52.5], ['bucket', 178.2, 53.3],
    // south-east edge
    ['crate', 139.0, -55.0], ['bucket', 141.2, -55.8], ['bench', 148.0, -56.0],
    ['bin', 150.2, -56.8], ['table', 163.0, -56.0], ['chair', 165.2, -56.8],
    ['crate', 176.0, -56.0], ['barrel', 178.2, -56.8],
    // phase 5: the remaining quiet cells in the west court and on the south deck
    ['crate', -11.5, 35.5], ['bucket', -9.5, 36.2], ['table', -1.0, 39.0], ['chair', 1.2, 39.6],
    ['crate', 4.0, 42.0], ['crate', -26.0, 39.5], ['barrel', -28.0, 40.4], ['crate', 8.5, -14.0],
    ['bucket', 10.2, -14.6], ['crate', -3.5, -29.2], ['barrel', 154.0, -44.2], ['crate', 181.0, -44.2],
    // phase 8: verified ground dead spots. The north slide yard (z 52-60,
    // x 21-124) had no service stops at all; these low kits fill it plus the
    // other measured gaps without blocking slide sightlines or launch lanes.
    ['crate', 31.0, 55.0], ['bucket', 33.0, 55.6],
    ['bench', 52.0, 56.0], ['bin', 54.2, 55.3],
    ['crate', 72.0, 56.0], ['cooler', 74.1, 55.4],
    ['bench', 89.0, 56.0], ['bin', 91.2, 55.3],
    ['crate', 103.0, 56.0], ['bucket', 105.0, 55.4],
    ['crate', 118.0, 55.5], ['barrel', 120.2, 55.0],
    // west lawn picnic kit
    ['table', -22.0, 23.0], ['chair', -20.2, 23.6], ['cooler', -23.5, 23.8], ['ball', -21.2, 24.9],
    // south deck dive crew
    ['lounger', 38.0, -46.5], ['cooler', 40.2, -46.0], ['bin', 41.4, -47.0],
    // east-north service and south beach east rental
    ['crate', 136.0, 42.0], ['bucket', 137.6, 42.6], ['bench', 134.5, 43.0],
    ['lounger', 166.0, -45.0], ['cooler', 168.0, -44.6], ['bin', 167.0, -46.6],
    // south-east filter yard, north-west and south-west corners
    ['crate', 133.0, -57.5], ['barrel', 134.4, -57.0],
    ['barrel', -36.0, 38.0], ['bench', -34.2, 38.6],
    ['crate', -18.0, -58.0], ['barrel', -19.4, -57.4],
  ];
  P5_EDGE_STOPS.forEach(([kind, x, z], i) => {
    const kit = p5EdgeKits[kind];
    const { y, ...rest } = kit;
    const color = Array.isArray(kit.color) ? kit.color[i % kit.color.length] : kit.color;
    const def = { ...rest, color, id: `p5edge${i + 1}`, type: kit.type, name: kit.name, pos: { x, y, z } };
    put(def);
  });

  /* ------------------------------------------- Phase 17: life between swims
   * The water park already has bathers, floats, queues and a food court. This
   * pass adds the activity that connects them: a few more swimmers in real
   * basins, tube-rental and tube-return stops on the decks, queue shuffles with
   * real pauses, and concession staff serving beside the carts. Every deck piece
   * goes through put() (so it obeys deckClear), every swimmer is placed only if
   * poolAt() finds a basin, and no crate or barrel is added. */

  // ---- more swimmers: treaders in the main, wave, family and float pools, and
  // a slow circle in the wave pool where riders actually swim. Each position is
  // chosen inside a real basin and clear of the existing swimmers and bombs. ----
  const p17Swimmers = [
    ['lapWave', 165.9, 1.3, 0.4, 0xffd75e, 'parkSwimMint',
      { cx: 162, cz: 0, rx: 4.2, rz: 3.4, dir: -1, speed: 0.52, a: 0.4 }],
    ['mainEast', 34, -10, 0.8, 0x37b6e8, 'parkSwimF', null],
    ['mainNorth', 25, 4.5, -0.7, 0xff9ac4, 'parkSwimCoral', null],
    ['waveWest', 164.5, -12.5, 0.3, 0x7df0c6, 'parkSwimGreen', null],
    ['familyShallow', 115, -20, 1.9, 0x8fb6ff, 'parkSwim', null],
    ['floatEast', 94, -32, -0.5, 0xff6b4a, 'parkSun', null],
  ];
  p17Swimmers.forEach(([key, x, z, rotY, coat, look, lap], i) => {
    const p = poolAt(x, z);
    if (!p) return;
    add({
      id: `p17Swimmer-${key}`, type: 'npc', name: 'SWIMMER',
      pos: { x, y: Math.max(p.floor + 0.62, p.surface - 0.55), z }, rotY, density: 16,
      color: coat, kinematic: true, coat, pants: 0x2f4f72, look,
      swim: true, poolId: p.id, water: p.surface, lap,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.24, y: 0.62, z: 0.22 } }],
    });
  });

  // ---- floating tubes in the water: dynamic props the existing water pass
  // already lifts and bobs on the surface (no new water rule is added). ----
  for (const [key, x, z, rotY, color] of [
    ['main', 39, -4, 0.4, 0xff6b4a],
    ['wave', 163.0, 11.5, -0.3, 0x37b6e8],
    ['family', 128, -20, 0.7, 0xffd75e],
    ['kids', 68, -37.5, 1.2, 0x7df0c6],
  ]) {
    const p = poolAt(x, z);
    if (!p) continue;
    add({
      id: `p17FloatRing-${key}`, type: 'tube', name: 'FLOATING POOL TUBE',
      pos: { x, y: p.surface + 0.02, z }, rotY, half: TUBE, density: 16, color,
      restitution: 0.45, friction: 0.5, bonus: 500,
    });
  }

  // ---- tube-rental rack beside the Float Zone (south deck, clear of the
  // lagoon dressing and the pool ladders) ----
  const p17TubePile = (prefix, x, z, colors) => {
    for (let i = 0; i < 3; i += 1) {
      put({
        id: `p17${prefix}Tube${i + 1}`, type: 'tube', name: 'STACKED POOL TUBE',
        pos: { x, y: 0.3 + (i === 2 ? 0.36 : 0), z: z + (i === 1 ? 0.64 : 0) },
        half: TUBE, density: 22, color: colors[i % colors.length],
        restitution: 0.45, friction: 0.5, bonus: 500,
      });
    }
  };
  p17TubePile('FloatRack', 79.8, -41.4, [0xff6b4a, 0xffd75e, 0x37b6e8]);
  put({
    id: 'p17FloatRackTable', type: 'table', name: 'TUBE RENTAL COUNTER',
    pos: { x: 81.9, y: 0.42, z: -41.4 }, half: { x: 0.5, y: 0.4, z: 0.5 },
    density: 30, color: 0xf7f3ea, restitution: 0.2, friction: 0.7, bonus: 400,
  });
  put({
    id: 'p17FloatRackSign', type: 'parkSign', name: 'TUBE RENTAL SIGN',
    pos: { x: 83.6, y: 0.85, z: -41.4 }, rotY: Math.PI / 2,
    half: { x: 1.0, y: 0.85, z: 0.08 }, density: 22,
    signText: 'TUBE RENTAL', signBg: 0x2f6f8a, signFg: 0xfdf6e6,
    restitution: 0.08, friction: 0.7, bonus: 400,
  });
  put({
    id: 'p17FloatRackCooler', type: 'cooler', name: 'ICE COOLER',
    pos: { x: 79.2, y: 0.28, z: -42.5 }, rotY: 0.2,
    half: { x: 0.34, y: 0.24, z: 0.22 }, density: 22, color: 0x37b6e8, bonus: 300,
  });
  put({
    id: 'p17FloatRackTowel', type: 'towel', name: 'BEACH TOWEL',
    pos: { x: 81.2, y: 0.08, z: -42.5 }, rotY: -0.2,
    half: { x: 0.42, y: 0.05, z: 0.31 }, density: 4, color: 0xff9ac4, bonus: 200,
  });
  put({
    id: 'p17FloatRackSoda', type: 'sodaCrate', name: 'SODA CRATE',
    pos: { x: 82.6, y: 0.17, z: -42.4 }, rotY: 0.25,
    half: { x: 0.3, y: 0.17, z: 0.22 }, density: 10, color: 0xff6b4a,
    restitution: 0.25, friction: 0.65, bonus: 280,
  });

  // ---- tube-return and souvenir stop on the wave beach's north apron ----
  p17TubePile('WaveReturn', 139.0, 30.8, [0x37b6e8, 0xffd75e, 0x7df0c6]);
  put({
    id: 'p17WaveReturnSign', type: 'parkSign', name: 'TUBE RETURN SIGN',
    pos: { x: 137.2, y: 0.85, z: 30.4 }, rotY: 0,
    half: { x: 1.0, y: 0.85, z: 0.08 }, density: 22,
    signText: 'TUBE RETURN', signBg: 0x1f6f78, signFg: 0xfdf6e6,
    restitution: 0.08, friction: 0.7, bonus: 400,
  });
  put({
    id: 'p17WaveSouvenirTable', type: 'table', name: 'SOUVENIR TABLE',
    pos: { x: 141.0, y: 0.42, z: 30.8 }, half: { x: 0.5, y: 0.4, z: 0.5 },
    density: 30, color: 0xf7f3ea, restitution: 0.2, friction: 0.7, bonus: 400,
  });
  put({
    id: 'p17WaveSouvenirToy', type: 'floatToy', name: 'PLUSH PRIZE',
    pos: { x: 141.0, y: 1.22, z: 30.8 }, rotY: 0.3,
    half: { x: 0.42, y: 0.4, z: 0.34 }, density: 6, color: 0xffd75e, bonus: 420,
  });
  put({
    id: 'p17WaveReturnTowel', type: 'towel', name: 'BEACH TOWEL',
    pos: { x: 139.2, y: 0.08, z: 32.0 }, rotY: 0.35,
    half: { x: 0.42, y: 0.05, z: 0.31 }, density: 4, color: 0x7df0c6, bonus: 200,
  });
  put({
    id: 'p17WaveReturnBall', type: 'ball', name: 'BEACH BALL',
    pos: { x: 137.6, y: 0.42, z: 32.1 }, radius: BALL, shape: 'ball', density: 9, color: 0xff6b4a,
    restitution: 0.62, friction: 0.35, bonus: 400,
  });
  put({
    id: 'p17WaveReturnBin', type: 'bin', name: 'BIN',
    pos: { x: 136.2, y: 0.55, z: 31.0 }, radius: 0.42, halfHeight: 0.55, density: 18, color: 0x6fbf5a, bonus: 250,
  });

  // ---- towel-hut corner on the main pool's east deck (inside the deck strip,
  // clear of the river's bank) ----
  put({
    id: 'p17TowelHutTable', type: 'table', name: 'TOWEL HUT',
    pos: { x: 45.3, y: 0.42, z: -11.5 }, half: { x: 0.5, y: 0.4, z: 0.5 },
    density: 30, color: 0xf7f3ea, restitution: 0.2, friction: 0.7, bonus: 400,
  });
  put({
    id: 'p17TowelHutTowel', type: 'towel', name: 'BEACH TOWEL',
    pos: { x: 44.9, y: 0.08, z: -10.2 }, rotY: 0.15,
    half: { x: 0.42, y: 0.05, z: 0.31 }, density: 4, color: 0xffd75e, bonus: 200,
  });
  put({
    id: 'p17TowelHutSign', type: 'parkSign', name: 'TOWEL RETURN SIGN',
    pos: { x: 45.3, y: 0.85, z: -13.2 }, rotY: 0,
    half: { x: 1.0, y: 0.85, z: 0.08 }, density: 22,
    signText: 'TOWEL RETURN', signBg: 0x2f6f8a, signFg: 0xfdf6e6,
    restitution: 0.08, friction: 0.7, bonus: 400,
  });

  // ---- queue shufflers: they advance and pause at the counter rail using the
  // shared walk.stops list (the main owner supports stops in updateWalkers) ----
  const p17Npc = (def) => add({
    type: 'npc', name: 'VISITOR', density: 16, kinematic: true, pants: 0x2f4f72,
    half: { x: 0.22, y: 0.95, z: 0.2 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
    ...def,
  });
  p17Npc({
    id: 'p17QueueA', pos: { x: 90.6, y: 1.0, z: 5.8 }, rotY: -Math.PI / 2,
    coat: 0x37b6e8, color: 0x37b6e8, look: 'parkTourist', activity: 'queue', animIdle: 'wait',
    walk: { from: { x: 90.6, y: 1.0, z: 5.8 }, to: { x: 85.4, y: 1.0, z: 5.8 }, speed: 0.07,
      stops: [{ t: 0.32, wait: 1.5 }, { t: 0.68, wait: 1.2 }] },
  });
  p17Npc({
    id: 'p17QueueB', pos: { x: 100.8, y: 1.0, z: 5.7 }, rotY: -Math.PI / 2,
    coat: 0xff9ac4, color: 0xff9ac4, look: 'parkKid', activity: 'queue', animIdle: 'wait',
    walk: { from: { x: 100.8, y: 1.0, z: 5.7 }, to: { x: 95.8, y: 1.0, z: 5.7 }, speed: 0.065,
      stops: [{ t: 0.36, wait: 1.8 }, { t: 0.74, wait: 1.1 }] },
  });
  p17Npc({
    id: 'p17SlideQueue', pos: { x: 24.4, y: 1.0, z: 25.2 }, rotY: Math.PI / 2,
    coat: 0xffd75e, color: 0xffd75e, look: 'parkSwimF', activity: 'queue', animIdle: 'wait',
    walk: { from: { x: 24.4, y: 1.0, z: 25.2 }, to: { x: 27.2, y: 1.0, z: 25.2 }, speed: 0.06,
      stops: [{ t: 0.34, wait: 1.2 }, { t: 0.7, wait: 1.5 }] },
  });

  // ---- concession staff beside three carts: a serving/beckoning pose from
  // the shared 'concession' activity, clear of the counters and queue lines ----
  p17Npc({
    id: 'p17ConcessionCart1', pos: { x: 78.6, y: 1.0, z: 17.8 }, rotY: 2.18,
    coat: 0xff6b4a, color: 0xff6b4a, pants: 0x2f4f72, look: 'parkAdultF',
    activity: 'concession', animIdle: 'busy',
  });
  p17Npc({
    id: 'p17ConcessionCart2', pos: { x: 110.2, y: 1.0, z: 15.5 }, rotY: 1.21,
    coat: 0x6fd6c4, color: 0x6fd6c4, pants: 0x2f4f72, look: 'parkAdult',
    activity: 'concession', animIdle: 'busy',
  });
  p17Npc({
    id: 'p17ConcessionCart3', pos: { x: 9.0, y: 1.0, z: 11.3 }, rotY: 0.79,
    coat: 0xffd75e, color: 0xffd75e, pants: 0x2f4f72, look: 'parkAdultF',
    activity: 'concession', animIdle: 'busy',
  });

  return defs;
}

// The prop list is built when the level is created, not when this file loads:
// the crowd share is a device decision, so it has to be known first.
export let PARK_PROP_DEFS = [];

// -------------------------------------------------------------------- level
function quatFromBox(s) {
  if (s.quat) return s.quat;
  if (s.rotX) return { x: Math.sin(s.rotX / 2), y: 0, z: 0, w: Math.cos(s.rotX / 2) };
  return { x: 0, y: 0, z: 0, w: 1 };
}

export const PARK_WATER = { yTop: -0.3, pos: { x: 75, y: -1.6, z: 0 }, half: { x: 120, y: 1.2, z: 70 } };

export function createParkLevel(RAPIER, world, opts = {}) {
  // device profile from CONFIG.performance: the park itself is the same place
  crowdDensity = Math.min(1, Math.max(0.15, opts.crowdDensity ?? 1));
  parkMobile = !!opts.mobile;
  waterDetail = Math.min(1.5, Math.max(0.35, opts.waterDetail ?? 1));
  krakenExitOn = opts.krakenExit === true;
  PARK_PROP_DEFS = parkPropDefs();
  // Phase 5: reset the wave machine for a fresh level. The first tickFx spawns
  // the first swell; wavePushAt has a quiet fallback for callers that step the
  // water without ticking the machine.
  waves.length = 0;
  // Slight head start: the first swell fires on the first tick and the next
  // follows just under one period later, so the machine is visibly running
  // from the first frame.
  waveTimer = -0.8;
  waveSeq = 0;
  const statics = parkStatics();
  const props = [];
  const staticBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

  for (const s of statics) {
    if (s.decor) continue;
    // Nothing solid is thinner than the body travels in a step (46 m/s at the
    // fast 1/240 step is 19 cm): a thinner barrier can be skipped entirely.
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(Math.max(MIN_WALL_HALF, s.half.x), s.half.y, Math.max(MIN_WALL_HALF, s.half.z))
        .setTranslation(s.pos.x, s.pos.y, s.pos.z)
        .setRotation(quatFromBox(s))
        .setFriction(s.friction ?? 0.9)
        .setRestitution(s.restitution ?? 0.02)
        .setCollisionGroups(s.groups || WORLD_GROUP),
      staticBody,
    );
  }

  // catch floor well beyond the painted park edge: a hard blast can throw a body
  // over the fence, and it still has to land on something solid
  for (const [cx, cz, hx, hz] of [
    [-112, 0, 73, 220],   // west apron
    [266, 0, 78, 220],    // east apron
    [75, -138, 120, 77],  // south apron
    [75, 138, 120, 77],   // north apron
  ]) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, 0.6, hz)
        .setTranslation(cx, -0.6, cz)
        .setFriction(0.9)
        .setRestitution(0.02)
        .setCollisionGroups(WORLD_GROUP),
      staticBody,
    );
  }

  // the lazy river: one surface, low walls already part of the pool
  for (const def of PARK_PROP_DEFS) {
    // nothing stands in the lazy river: anything that would start in the water is
    // lifted out onto the deck beside it, except the things meant to float there
    const start = { ...def.pos };
    // the air lifts' aprons are kept clear: no loungers parked on the plant
    if (VENTS.some((v) => Math.abs(def.pos.x - v.x) < 6.2 && Math.abs(def.pos.z - v.z) < 6.2)) continue;
    if (!def.riverFloat) {
      const near = riverAt(start.x, start.z);
      if (near.inside) {
        start.x += near.nx * (RIVER.width + 1.3);
        start.z += near.nz * (RIVER.width + 1.3);
      }
    }
    const desc = def.kinematic ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic();
    const body = world.createRigidBody(
      desc
        .setTranslation(start.x, start.y, start.z)
        .setLinearDamping(def.linearDamping ?? 0.05)
        .setAngularDamping(def.angularDamping ?? 0.25)
        .setCcdEnabled(true),
    );
    const colliders = [];
    const boxes = def.radius ? [] : def.boxes || [{ offset: { x: 0, y: 0, z: 0 }, half: def.half }];
    for (const b of boxes) {
      colliders.push(
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(b.half.x, b.half.y, b.half.z)
            .setTranslation(b.offset.x, b.offset.y, b.offset.z)
            .setDensity(def.density)
            .setFriction(def.friction ?? 0.8)
            .setRestitution(def.restitution ?? 0.05)
            .setCollisionGroups(def.groups || WORLD_GROUP)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          body,
        ),
      );
    }
    if (def.shape === 'ball') {
      colliders.push(
        world.createCollider(
          RAPIER.ColliderDesc.ball(def.radius)
            .setDensity(def.density)
            .setFriction(def.friction ?? 0.8)
            .setRestitution(def.restitution ?? 0.05)
            .setCollisionGroups(def.groups || WORLD_GROUP)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          body,
        ),
      );
    } else if (def.radius) {
      colliders.push(
        world.createCollider(
          RAPIER.ColliderDesc.cylinder(def.halfHeight, def.radius)
            .setDensity(def.density)
            .setFriction(def.friction ?? 0.8)
            .setRestitution(def.restitution ?? 0.05)
            .setCollisionGroups(def.groups || WORLD_GROUP)
            .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
          body,
        ),
      );
    }

    const prop = {
      id: def.id,
      type: def.type,
      name: def.name,
      body,
      colliders,
      boxes,
      color: def.color,
      kind: def.kind || null,
      radius: def.radius || 0,
      halfHeight: def.halfHeight || 0,
      shape: def.shape || null,
      craneBall: false,
      detached: false,
      explosive: def.explosive === true,
      armed: def.explosive === true,
      foodKind: def.foodKind || null,
      inPool: false,
      fountain: false,
      chainQueued: false,
      kinematic: def.kinematic === true,
      traffic: false,
      lights: null,
      axis: 'x',
      boomKind: def.boomKind || 'crate',
      route: null,
      lastBump: -99,
      npc: def.type === 'npc',
      swim: def.swim === true,
      poolId: def.poolId || null,
      // the water line this body floats on: the pose is built from it, so a
      // swimmer sits in their own pool instead of standing at deck height
      water: def.water ?? null,
      lap: def.lap || null,
      coat: def.coat,
      pants: def.pants,
      cap: def.cap,
      look: def.look || null,
      activity: def.activity || null,
      sit: def.sit === true,
      riverFloat: def.riverFloat === true,
      // a rider on a flume: which chute, how far along it, how fast
      slide: def.slide || null,
      slideTilt: 0,
      // an NPC who lives somewhere off the ground: the height their pose is built on
      poseY: def.poseY ?? null,
      seatId: def.seatId || null,
      gear: def.gear || null,
      courtSlot: 0,
      court: null,
      animIdle: def.animIdle || null,
      half: def.half,
      walk: def.walk
        ? { from: { ...def.walk.from }, to: { ...def.walk.to }, speed: def.walk.speed || 0.16, t: 0, dir: 1, pause: 0,
            // Phase 17: optional pauses on a route (queue shuffles, browsing stops).
            stops: def.walk.stops ? def.walk.stops.map((s) => ({ ...s })) : null }
        : null,
      bonus: def.bonus || 0,
      breakable: def.breakable || null,
      // a striped awning instead of a plain one (the resort umbrellas)
      stripes: def.stripes === true,
      // a painted park sign's wording and colours, from the detail kit
      signText: def.signText || null,
      signBg: def.signBg ?? null,
      signFg: def.signFg ?? null,
      ad: 0,
      home: {
        pos: start,
        rot: def.rotY ? { x: 0, y: Math.sin(def.rotY / 2), z: 0, w: Math.cos(def.rotY / 2) } : { x: 0, y: 0, z: 0, w: 1 },
      },
      hits: 0,
      lastHit: -99,
      prev: { x: 0, y: 0, z: 0 },
      park: true,
    };
    if (!prop.kinematic) {
      prepareProp(prop, def.density);
      prepareVehicle(prop, def.density);
    }
    props.push(prop);
  }

  const pool = POOLS.map((p) => ({ ...p, splashed: false }));
  // Phase 5: the water passes only ever touch dynamic props, and the river
  // current only touches dynamic props plus the kinematic river floaters.
  // Keeping these lists once avoids re-testing 973 props every frame.
  const dynamicProps = props.filter((p) => !p.kinematic && p.body.isDynamic());
  const riverKinematic = props.filter((p) => p.kinematic && p.riverFloat);
  const propById = new Map(props.map((p) => [p.id, p]));

  function reset() {
    for (const p of props) {
      p.body.setBodyType(
        p.kinematic ? RAPIER.RigidBodyType.KinematicPositionBased : RAPIER.RigidBodyType.Dynamic,
        true,
      );
      if (p.walk) {
        p.walk.t = 0;
        p.walk.dir = 1;
        p.body.setTranslation({ x: p.walk.from.x, y: p.walk.from.y, z: p.walk.from.z }, true);
        p.body.setNextKinematicTranslation({ x: p.walk.from.x, y: p.walk.from.y, z: p.walk.from.z });
      }
      if (p.slide) {
        p.slide.s = p.slide.s0;
        p.slide.speed = 1.2;
      }
      p.body.setTranslation(p.home.pos, true);
      p.body.setRotation(p.home.rot, true);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      p.broken = false;
      p.felled = false;
      p.hits = 0;
      p.lastHit = -99;
      p.armed = p.explosive;
      p.chainQueued = false;
      p.prev.x = 0;
      p.prev.y = 0;
      p.prev.z = 0;
      p.snap = null;
    }
    for (const p of pool) p.splashed = false;
    // A fresh run owns nothing from the last one: no active chute, no bowl or
    // vent trip, no pending water kick, no cooldown and no stored ride clock.
    // The rider and water controllers live in this closure, so clearing them
    // here is what makes level.reset() a genuine retry rather than only putting
    // the props back.
    ventRideFn.reset();
    ventFx.active = false;
    ventFx.burst = 0;
    ventFx.burstAt = null;
    rider.chute = null;
    rider.i = 0;
    rider.speed = 0;
    rider.cool = 0;
    rider.still = 0;
    rider.px = null;
    rider.py = null;
    rider.pz = null;
    waterState.poolId = null;
    waterState.channel = false;
    waterState.inWater = 0;
    waterState.idle = 0;
    waterState.outward = 0;
    waterState.climbCool = 0;
    waterState.bumpCool = 0;
    waterState.blastCool = 0;
    waterState.kick = null;
    bowlState.inside = false;
    bowlState.speed = 0;
    bowlState.dir = 1;
    bowlState.cool = 0;
    bowlState.sweep = 0;
    bowlState.angle = null;
    bowlState.splashAt = 0;
    gear.sprinklerCool = 0;
    gear.archCool = 0;
    gear.bucketCycle = -1;
    cannonCool.clear();
    waves.length = 0;
    waveTimer = -0.8;
    waveSeq = 0;
  }

  function snapshot() {
    const dt = world.timestep || 1 / 120;
    for (const p of props) {
      if (p.body.isSleeping() && p.snap) {
        p.prev.x = 0;
        p.prev.y = 0;
        p.prev.z = 0;
        continue;
      }
      const t = p.body.translation();
      const was = p.snap;
      if (was) {
        p.prev.x = (t.x - was.x) / dt;
        p.prev.y = (t.y - was.y) / dt;
        p.prev.z = (t.z - was.z) / dt;
        was.x = t.x;
        was.y = t.y;
        was.z = t.z;
      } else {
        p.snap = { x: t.x, y: t.y, z: t.z };
        p.prev.x = 0;
        p.prev.y = 0;
        p.prev.z = 0;
      }
    }
  }

  /** A pool entry, once per entry, for the splash and the call-out. Called with
   *  the pelvis position every frame: cheap rect tests. */
  function enterWater(pos) {
    for (const p of pool) {
      const inside = pos.x >= p.x0 && pos.x <= p.x1 && pos.z >= p.z0 && pos.z <= p.z1;
      if (!inside) { p.splashed = false; continue; }
      if (pos.y <= p.surface && !p.splashed) {
        p.splashed = true;
        // the surface answers: a ring of foam where the body went in, sized by
        // how far it fell
        const vy = Math.abs(pos.y - p.surface);
        spawnSplashFoam(pos.x, pos.z, p.surface, 1 + Math.min(1.4, vy * 0.5));
        return p;
      }
      if (pos.y > p.surface + 0.5) p.splashed = false;
    }
    return null;
  }

  /** Stand on a jet and it throws you. Once per lift, like the chimney. */
  const jetCooldown = new Map();
  function jetAt(pos, now) {
    for (const j of JETS) {
      const d = Math.hypot(pos.x - j.x, pos.z - j.z);
      if (d > j.radius) continue;
      const last = jetCooldown.get(j.id) || 0;
      if (now - last < 1.1) continue;
      if (pos.y > 1.6 || pos.y < -0.4) continue;
      jetCooldown.set(j.id, now);
      return j;
    }
    return null;
  }

  /** Buoyancy, gently: beach balls, tubes and loungers that end up in the water
   *  pop back up instead of lying on the bottom of the pool. */
  function buoyancy(dt) {
    const perf = CONFIG.performance;
    const awakeRadius = perf.floatAwake ?? 14;
    const riverWake = parkMobile ? perf.floatRiverWakeLow : perf.floatRiverWake;
    for (const p of dynamicProps) {
      // Phase 5: a sleeping body is already at rest. Skipping it here is the
      // single biggest saving in the water pass: most of the park is asleep.
      // A river float wakes again when the camera comes near its stretch.
      if (p.body.isSleeping()) {
        if (p.riverFloat && fxFocus) {
          const t = p.body.translation();
          if (Math.hypot(t.x - fxFocus.x, t.z - fxFocus.z) < riverWake) p.body.wakeUp();
        }
        continue;
      }
      const t = p.body.translation();
      const pool2 = poolAt(t.x, t.z);
      if (!pool2) {
        p.floats = false;
        // a dry prop far from the camera that is only jittering on its contact
        // stack is settled here instead of waking its neighbours every frame;
        // any touch wakes it again
        if (fxFocus && Math.hypot(t.x - fxFocus.x, t.z - fxFocus.z) > perf.floatSleep) {
          const v = p.body.linvel();
          if (v.x * v.x + v.y * v.y + v.z * v.z < 0.2) p.body.sleep();
        }
        continue;
      }
      // a float in the wave pool rides the actual crest, not the mean level
      const surf = pool2.id === WAVE_POOL.id ? pool2.surface + waveHeightAt(t.x) : pool2.surface;
      if (t.y > surf + 0.35) {
        p.floats = false;
        continue;
      }
      const depth = surf - t.y;
      if (depth <= 0) {
        p.floats = false;
        continue;
      }
      // anything in the water is floating, not settled: the anti-jitter pass
      // must leave it awake or it sleeps on the bottom of the pool
      p.floats = true;
      // a pool bomb is sealed and full of air: it rides high, so it can be seen
      // and aimed at from the sling instead of sulking under the surface. A
      // marker buoy is the same, only smaller, and a cooler is a heavy tub that
      // should roll and bob rather than pop out of the water.
      const buoyLift = p.explosive ? 88 : p.type === 'buoy' ? 130 : p.type === 'cooler' ? 46 : 34;
      const lift = Math.min(depth, 1.2) * buoyLift * dt;
      // Phase 5 float sleep: a float at rest on the surface is put to sleep
      // unless it is close to the camera or in the wave pool's active band.
      // The old rule kept every float within 62 m awake, which left sixty-odd
      // bodies bobbing in the main pool while the player stood at the sling.
      // A sleeping float still wakes on any contact, and the wave pool keeps
      // its swell riders awake while the player is near that pool.
      const v = p.body.linvel();
      const moving = Math.hypot(v.x, v.z) >= 0.8 || Math.abs(v.y) >= 0.8;
      const atSurface = t.y < surf + 0.16 && t.y > surf - 0.34;
      const away = fxFocus ? Math.hypot(t.x - fxFocus.x, t.z - fxFocus.z) : 0;
      // Phase 5: river floats stay awake even far from the camera. The lazy
      // river current is a gameplay feature (and the stress test checks it from
      // a corner focus), so a float in the channel must keep drifting. Calm-pool
      // and wave-pool floats still sleep when far from the camera.
      if (atSurface && !moving) {
        if (pool2.channel) {
          // a still float far from the camera is allowed to sleep
          if (!p.riverFloat && away > perf.floatSleep) {
            p.body.sleep();
            continue;
          }
        } else if (pool2.id === WAVE_POOL.id) {
          if (away > perf.floatSleep * 1.35) {
            p.body.sleep();
            continue;
          }
        } else if (away > awakeRadius) {
          p.body.sleep();
          continue;
        }
      }
      // the lift and the water's drag are written in one go: setting the velocity
      // afterwards used to throw the lift away, so nothing ever came up
      const drag = 1 - Math.min(0.5, dt * 2.2);
      // a float in the surf is carried along with the crest as well as lifted
      const push = pool2.id === WAVE_POOL.id ? wavePushAt(t.x) : 0;
      p.body.setLinvel(
        {
          x: push ? (v.x + (push - v.x) * Math.min(1, dt * 3)) * drag : v.x * drag,
          y: (v.y + lift) * (1 - Math.min(0.6, dt * 3)),
          z: v.z * drag,
        },
        true,
      );
    }
  }

  /** The lazy river pushes whatever is in it along +x. */
  function current(dt) {
    const apply = (p) => {
      // a far float put to sleep by the LOD stays asleep here; waking it every
      // frame with a new current velocity would defeat the sleep rule
      if (!p.kinematic && p.body.isSleeping()) return;
      const t = p.body.translation();
      if (t.x < RIVER_BOX.x0 - 2 || t.x > RIVER_BOX.x1 + 2 || t.z < RIVER_BOX.z0 - 2 || t.z > RIVER_BOX.z1 + 2) return;
      const at = riverAt(t.x, t.z);
      if (!at.inside && !p.riverFloat) return;
      // the water at this point of the loop, plus a nudge back into the channel
      // if the float has drifted onto a wall
      const cur = riverCurrent(t.x, t.z, waterClock);
      const vx = cur ? cur.x : at.tx * RIVER.speed;
      const vz = cur ? cur.z : at.tz * RIVER.speed;
      const out = Math.max(0, at.dist - RIVER.width * 0.32);
      const pullX = -at.nx * out * 1.8;
      const pullZ = -at.nz * out * 1.8;
      if (p.kinematic) {
        p.body.setNextKinematicTranslation({ x: t.x + (vx + pullX) * dt, y: t.y, z: t.z + (vz + pullZ) * dt });
        // a floater lies with their feet in the current, so they turn to follow it
        if (p.npc && p.riverFloat) {
          const q = p.body.rotation();
          const curYaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
          let want = Math.atan2(vx, vz) - curYaw;
          want = Math.atan2(Math.sin(want), Math.cos(want));
          setKinematicYaw(p.body, curYaw + want * Math.min(1, dt * 1.4));
        }
      } else {
        const v = p.body.linvel();
        const k = Math.min(1, dt * (p.riverFloat ? 9 : 2.4));
        p.body.setLinvel({
          x: v.x + (vx + pullX - v.x) * k,
          y: v.y,
          z: v.z + (vz + pullZ - v.z) * k,
        }, true);
      }
    };
    for (const p of dynamicProps) apply(p);
    for (const p of riverKinematic) apply(p);
  }

  // ------------------------------------------------------------ slide riding
  // A body that gets onto a flume is carried along its real centreline. Water
  // pushes it, gravity pulls it down the slope, the trough walls keep it in,
  // and every part is steered by velocity alone — so it still tumbles and
  // clatters over the joins instead of teleporting to the bottom.
  const rider = { chute: null, i: 0, speed: 0, cool: 0, still: 0, px: null, py: null, pz: null };
  const ventRideFn = createVentRide();
  const RIDE_MIN_SPEED = 2.2;

  function nearestIndex(curve, pos, hint) {
    const pts = curve.pts;
    let best = 0;
    let bestD = Infinity;
    const from = hint == null ? 0 : Math.max(0, hint - 12);
    const to = hint == null ? pts.length - 1 : Math.min(pts.length - 1, hint + 16);
    for (let i = from; i <= to; i += 1) {
      const q = pts[i];
      // height counts: on a drop slide every point shares the same x and z, so a
      // flat distance would not know how far down the shaft the body has got
      const d = (pos.x - q.x) ** 2 + (pos.z - q.z) ** 2 + (pos.y - q.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  /** Nearest path sample in the horizontal plane. Used for trough ownership so
   *  a body falling under a downhill chute cannot line up with a lower sample
   *  downstream and get caught through the floor. */
  function nearestHorizontal(curve, pos) {
    const pts = curve.pts;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < pts.length; i += 1) {
      const q = pts[i];
      const d = (pos.x - q.x) ** 2 + (pos.z - q.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  /** Is the body inside a chute's real trough, or merely near its plastic?
   *  Returns the lateral offset from the centreline and the height above the
   *  floor, or null when the body is outside the usable volume. The mouth is a
   *  little more forgiving because a rider arrives from above and off-centre. */
  function catchGeometry(c, pos, near) {
    const pts = c.ride.pts;
    const q = pts[near.index];
    const tan = c.ride.tans[near.index];
    const dy = pos.y - q.y;
    const mouth = near.index <= 2;
    let lat;
    if (c.kind === 'drop') {
      // The drop is a vertical shaft with no floor colliders of its own: only
      // the horizontal radius around its centreline matters.
      lat = Math.hypot(pos.x - q.x, pos.z - q.z);
      if (lat > c.width * 0.5 + 0.28) return null;
      return { lat, dy };
    }
    const tl = Math.hypot(tan.x, tan.z) || 1;
    const tx = tan.x / tl;
    const tz = tan.z / tl;
    // horizontal perpendicular to the run: this is the distance from the
    // trough centre, independent of how steep the chute is
    lat = Math.abs((pos.x - q.x) * -tz + (pos.z - q.z) * tx);
    // A body well behind the mouth is not on this flume even if it lines up
    // with the first sample; shared towers put several mouths close together.
    const along = (pos.x - q.x) * tx + (pos.z - q.z) * tz;
    if (near.index === 0 && along < -0.65) return null;
    if (near.index <= 2 && along < -1.35) return null;
    const half = c.width * 0.5;
    // a closed tube cannot be entered through its roof or side wall. Only the
    // open mouth (the first few samples) accepts a body above the centreline; a
    // body outside the bore elsewhere is beside or on top of the plastic.
    if (c.kind === 'tube') {
      if (lat > (mouth ? half + 0.28 : c.width * 0.46)) return null;
      const roof = c.width * 0.82;
      if (dy < -0.22 || dy > (mouth ? Math.max(2.2, roof) : roof)) return null;
      return { lat, dy };
    }
    // open flume: arrive above the mouth, but do not catch a body passing
    // underneath the floor or outside the trough walls
    if (lat > (mouth ? half + 0.3 : c.width * 0.56)) return null;
    if (dy < -0.3 || dy > (mouth ? 2.2 : 1.8)) return null;
    return { lat, dy };
  }

  /** One call per frame while the body is live. Returns the moment a ride starts
   *  or ends, so main.js can splash and whoosh about it. */
  function ride(dt, ragdoll, now) {
    if (!ragdoll || !ragdoll.pelvisPos) return null;
    const p = ragdoll.pelvisPos();
    const parts = () => dynParts(ragdoll);
    let chute = rider.chute;
    let index = rider.i;

    if (!chute) {
      if (now < rider.cool) return null;
      let best = null;
      let bestD = Infinity;
      let bestI = 0;
      for (const c of CHUTES) {
        const box = c.ride.box;
        if (p.x < box.x0 - 1.6 || p.x > box.x1 + 1.6) continue;
        if (p.z < box.z0 - 1.6 || p.z > box.z1 + 1.6) continue;
        if (p.y < box.y0 - 1.6 || p.y > box.y1 + 1.8) continue;
        const near = nearestIndex(c.ride, p, null);
        // only the business end of a chute is rideable: a body bobbing in the
        // pool at the exit used to re-attach every 0.8 s for as long as it floated
        if (near.index > c.ride.pts.length - 6) continue;
        // Reject a body that is below the chute floor at its horizontal
        // projection. The 3D nearest sample alone can pick a lower downstream
        // point on a fast slide and wrongly catch a body falling underneath;
        // a spiral's lower loop has the same idea, so this only checks the
        // underside and keeps the 3D sample as the owner.
        if (c.kind !== 'drop') {
          const hNear = nearestHorizontal(c.ride, p);
          if (hNear.index > c.ride.pts.length - 6) continue;
          const hdy = p.y - c.ride.pts[hNear.index].y;
          if (hdy < -0.32) continue;
          // a closed tube also rejects a body above its roof at the horizontal
          // owner: a steep stretch can make the 3D nearest sample sit higher up
          if (c.kind === 'tube' && near.index > 2 && hdy > c.width * 0.82) continue;
        }
        const inside = catchGeometry(c, p, near);
        if (!inside) continue;
        // Compare candidates by their offset in chute widths, not raw metres:
        // where two mouths nearly meet (Kraken main beside racer-right, the
        // racer lanes beside one another) the wider chute owns the middle.
        // A drop shaft has no lateral lead-in, so its score is just its radius.
        const base = c.kind === 'drop'
          ? inside.lat / c.width
          : Math.hypot(inside.lat, Math.max(0, inside.dy) * 0.4) / c.width;
        // Prefer the mouth a body is actually arriving at over a neighbouring
        // slide that happens to bend close to the same tower deck.
        const score = base + near.index * 0.06;
        if (score < bestD) {
          bestD = score;
          best = c;
          bestI = near.index;
        }
      }
      if (!best) return null;
      chute = best;
      index = bestI;
      rider.chute = chute;
      rider.i = index;
      const tan = chute.ride.tans[index];
      const v = ragdoll.pelvisLinvel ? ragdoll.pelvisLinvel() : { x: 0, y: 0, z: 0 };
      const along = v.x * tan.x + v.y * tan.y + v.z * tan.z;
      rider.speed = Math.max(RIDE_MIN_SPEED, Math.min(chute.maxSpeed || 14, along * 0.85));
      return { enter: chute, speed: rider.speed };
    }

    const curve = chute.ride;
    const near = nearestIndex(curve, p, rider.i);
    const max = chute.maxSpeed || 14;

    // A limb caught between the trough and a join can make the solver answer with
    // an enormous impulse: one step and the whole body is doing a thousand metres
    // a second, thrown clean across the park. The ride steers every part anyway,
    // so when a step has thrown them faster than water could ever carry them, take
    // that speed back before judging the ride: a hiccup beats a launch. This is a
    // safety valve for a badly posed hit, not the ride's normal speed limit.
    let runaway = false;
    for (const part of parts()) {
      const b = part.body || part;
      if (!b || !b.isDynamic || !b.isDynamic()) continue;
      const v = b.linvel();
      // the trigger is well above anything a player can do on purpose (a 45 m/s
      // entry into a 16 m/s chute is a legitimate hit), and well below the
      // thousand metres a second a jammed join can produce
      if (Math.hypot(v.x, v.y, v.z) > max * 3.5) {
        runaway = true;
        break;
      }
    }
    if (runaway) {
      for (const part of parts()) {
        const b = part.body || part;
        if (!b || !b.isDynamic || !b.isDynamic()) continue;
        const v = b.linvel();
        const sp = Math.hypot(v.x, v.y, v.z);
        if (sp > max * 1.6) {
          const k = (max * 1.6) / sp;
          b.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
        }
        const w = b.angvel();
        const spin = Math.hypot(w.x, w.y, w.z);
        if (spin > 24) {
          const k = 24 / spin;
          b.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true);
        }
      }
      rider.speed = Math.min(rider.speed, max);
    }

    // knocked clean off the flume (a bird, an explosion, a bad bounce): let go
    const cur = curve.pts[Math.min(rider.i, curve.pts.length - 1)];
    if (!runaway && (near.dist > chute.width * 2.6 || p.y > cur.y + 6 || p.y < cur.y - 6)) {
      rider.chute = null;
      rider.i = 0;
      rider.speed = 0;
      rider.cool = now + 0.8;
      return null;
    }
    if (near.index > rider.i || rider.i > curve.pts.length - 6) index = near.index;
    rider.i = index;
    const q = curve.pts[index];
    const tan = curve.tans[index];
    const slope = Math.max(0, -tan.y);
    // gravity down the slope plus the water: a flat run still pushes you on
    rider.speed = Math.min(max, rider.speed + (9.3 * slope + 1.5) * dt);

    const offX = q.x - p.x;
    const offZ = q.z - p.z;
    const along = offX * tan.x + offZ * tan.z;
    const latX = offX - along * tan.x;
    const latZ = offZ - along * tan.z;
    const latDist = Math.hypot(latX, latZ);
    const k = 1 - Math.exp(-dt * 12);
    // Anti-stall: a limb can catch on the lip between two flume segments and hold
    // the whole ride still while the water keeps saying it is doing 14 m/s. When
    // the body has not actually moved for a moment, lift it and set it down a
    // little further along the flume, which is what the water would have done.
    const moved = Math.hypot(
      p.x - (rider.px ?? p.x),
      p.y - (rider.py ?? p.y),
      p.z - (rider.pz ?? p.z),
    );
    rider.still = moved < 0.02 ? (rider.still || 0) + dt : 0;
    rider.px = p.x;
    rider.py = p.y;
    rider.pz = p.z;
    if (rider.still > 0.4) {
      rider.still = 0;
      for (const part of parts()) {
        const b = part.body || part;
        if (!b || !b.isDynamic || !b.isDynamic()) continue;
        const t = b.translation();
        b.setTranslation({ x: t.x + tan.x * 0.55, y: t.y + tan.y * 0.55 + 0.18, z: t.z + tan.z * 0.55 }, true);
      }
    }
    const wobble = Math.sin(now * 6.1 + index * 0.35) * 0.5;
    const floorY = q.y + 0.18;

    for (const part of parts()) {
      const b = part.body || part;
      if (!b || !b.isDynamic || !b.isDynamic()) continue;
      const t = b.translation();
      const v = b.linvel();
      let nx = v.x + (tan.x * rider.speed - v.x) * k;
      let ny = v.y + (tan.y * rider.speed - v.y) * k;
      let nz = v.z + (tan.z * rider.speed - v.z) * k;
      if (latDist > chute.width * 0.16) {
        const push = Math.min(2.2, (latDist - chute.width * 0.16) * 1.6);
        nx += (latX / (latDist || 1)) * push;
        nz += (latZ / (latDist || 1)) * push;
      }
      nx += tan.z * wobble * 0.5;
      nz -= tan.x * wobble * 0.5;
      // A drop slide's tangent is almost straight down. The floor lift used on
      // gentle flumes cancels that downward velocity and leaves the body
      // hovering at the top; the drop is carried by the tangent alone.
      if (chute.kind !== 'drop') {
        if (t.y < floorY) ny += Math.min(9, (floorY - t.y) * 18);
        else if (t.y > floorY + 0.75) ny -= Math.min(4, (t.y - floorY - 0.75) * 5);
      }
      b.setLinvel({ x: nx, y: ny, z: nz }, true);
    }

    const done = index >= curve.pts.length - 2 || p.y < q.y - 2.6;
    if (!done) return null;

    const speed = rider.speed;
    rider.chute = null;
    rider.i = 0;
    rider.speed = 0;
    rider.still = 0;
    rider.cool = now + 0.8;
    if (chute.launch) {
      // the drop slides spit you out over the pool instead of easing you in
      for (const part of parts()) {
        const b = part.body || part;
        if (!b || !b.isDynamic || !b.isDynamic()) continue;
        const v = b.linvel();
        b.setLinvel(
          { x: v.x + tan.x * speed * 0.42, y: v.y + speed * 0.26, z: v.z + tan.z * speed * 0.42 },
          true,
        );
      }
    }
    return { exit: chute, speed };
  }

  // ----------------------------------------------------- the children's pad
  // Every gadget on the splash pad is a real force on the ragdoll. The clock is
  // the same one the visuals spin on, so the arm that shoves you is the arm you
  // can see pointing at you.
  const gear = { sprinklerCool: 0, archCool: 0, bucketCycle: -1 };
  const cannonCool = new Map();

  /** The splash pad's gadgets, once a frame. Returns what fired, for the noise. */
  function playGear(dt, ragdoll) {
    if (!ragdoll || !ragdoll.pelvisPos) return null;
    const p = ragdoll.pelvisPos();
    if (p.x < PLAY.x0 - 8 || p.x > PLAY.x1 + 8 || p.z < PLAY.z0 - 8 || p.z > PLAY.z1 + 8) return null;
    const bodies = ragdoll.bodies instanceof Map ? [...ragdoll.bodies.values()] : ragdoll.parts;
    const now = waterClock;
    let event = null;

    const shove = (dx, dy, dz) => {
      for (const part of bodies) {
        const b = part.body || part;
        if (!b || !b.isDynamic || !b.isDynamic()) continue;
        const v = b.linvel();
        b.setLinvel({ x: v.x + dx, y: v.y + dy, z: v.z + dz }, true);
      }
    };

    // ---- rotating sprinklers: the arm sweeps the water, the water takes you ----
    for (const s of PLAY.sprinklers) {
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d > s.r || d < 0.35) continue;
      const bearing = Math.atan2(p.z - s.z, p.x - s.x);
      let diff = bearing - sprinklerArmAngle(s, now);
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) > 0.62) continue;
      if (now < gear.sprinklerCool) continue;
      gear.sprinklerCool = now + 0.2;
      const sgn = Math.sign(s.spin);
      const tx = -Math.sin(bearing) * sgn;
      const tz = Math.cos(bearing) * sgn;
      shove(tx * s.push, 0.75, tz * s.push);
      event = event || { kind: 'sprinkler', at: { x: p.x, z: p.z }, points: 120 };
    }

    // ---- water cannons: a shot in the chest knocks you off your feet ----
    PLAY.cannons.forEach((c, i) => {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist > c.range || dist < 0.5) return;
      if (p.y < -0.7 || p.y > 3.6) return;
      const facing = Math.cos(c.yaw) * (dx / dist) + Math.sin(c.yaw) * (dz / dist);
      if (facing < 0.5) return;
      const last = cannonCool.get(i) || -99;
      if (now - last < 2.2) return;
      cannonCool.set(i, now);
      c.flashUntil = now + 0.3;
      shove((dx / dist) * c.power, 1.7, (dz / dist) * c.power);
      event = { kind: 'cannon', at: { x: c.x, z: c.z }, points: 500 };
    });

    // ---- the tipping bucket: a few hundred litres on your head ----
    const bk = PLAY.bucket;
    const cycle = Math.floor(now / bk.cycle);
    const phase = now - cycle * bk.cycle;
    if (phase > bk.cycle - bk.tip && gear.bucketCycle !== cycle) {
      gear.bucketCycle = cycle;
      if (Math.hypot(p.x - bk.x, p.z - bk.z) < bk.radius) {
        const dx = p.x - bk.x;
        const dz = p.z - bk.z;
        const len = Math.hypot(dx, dz) || 1;
        shove((dx / len) * 2.6, -8, (dz / len) * 2.6);
        event = { kind: 'bucket', at: { x: bk.x, z: bk.z }, points: 1000 };
      }
    }

    // ---- the water arch: a curtain of rain you have to push through ----
    const a = PLAY.arch;
    if (Math.abs(p.x - a.x) < a.w / 2 && Math.abs(p.z - a.z) < 1.2 && p.y < a.h) {
      for (const part of bodies) {
        const b = part.body || part;
        if (!b || !b.isDynamic || !b.isDynamic()) continue;
        const v = b.linvel();
        b.setLinvel({ x: v.x, y: v.y - 3.2 * dt, z: v.z }, true);
      }
      if (now > gear.archCool) {
        gear.archCool = now + 1.4;
        event = event || { kind: 'arch', at: { x: a.x, z: a.z }, points: 80 };
      }
    }
    return event;
  }

  // ------------------------------------------------------------ the water
  // Pools are places, not pictures. A limb is buoyed by how deep it is, dragged
  // by the water around it, and can be paddled with the sling's pull; a swimmer
  // in the way gets knocked aside, and a wall within reach can be climbed out
  // of. Nothing here teleports the body: it is all velocity.
  // Phase 12: time in the water, inactivity and outward climb intent are three
  // separate clocks. Paddling resets inactivity, never the time spent in water;
  // climbing reads only a short, deliberate outward hold at a wall.
  const waterState = {
    poolId: null, channel: false,
    inWater: 0, idle: 0, outward: 0,
    climbCool: 0, bumpCool: 0, blastCool: 0, kick: null,
  };
  const CLIMB = {
    reach: 1.35,       // how close to a wall the climb can start
    outward: 0.35,     // input component pointing out of the pool
    hold: 0.14,        // seconds of deliberate outward input before climbing
    clearance: 0.9,    // metres beyond the water's edge for the landing spot
    runOut: 0.45,      // a little dry deck must sit behind the landing spot
    push: 0.75,        // clearing shove, small enough for a narrow strip of deck
    cooldown: 0.8,
  };
  const CLIMB_ROT = { x: 0, y: 0, z: 0, w: 1 };
  const clearWaterState = () => {
    waterState.poolId = null;
    waterState.channel = false;
    waterState.inWater = 0;
    waterState.idle = 0;
    waterState.outward = 0;
  };

  /** Every collider on the player, so a deck probe ignores the body itself. */
  function ownColliderHandles(ragdoll) {
    const own = new Set();
    for (const part of dynParts(ragdoll)) {
      for (const c of part.colliders || []) own.add(c.handle);
    }
    return own;
  }

  /** The landing height of a deck spot, or null if the spot is not a clean
   *  place to put the whole body: water, a wall, a fence, a prop or a roof. */
  function climbLandingHeight(x, z, ox, oz, own) {
    if (poolAt(x, z)) return null;
    if (x < PARK_GROUND.xMin + 1 || x > PARK_GROUND.xMax - 1 || z < PARK_GROUND.zMin + 1 || z > PARK_GROUND.zMax - 1) return null;
    // a little dry deck immediately behind the landing spot, so the clearing
    // shove cannot tip the body straight into an adjoining pool or the river
    for (const d of [0.2, CLIMB.runOut]) {
      const rx = x + ox * d;
      const rz = z + oz * d;
      if (poolAt(rx, rz)) return null;
      if (rx < PARK_GROUND.xMin + 0.5 || rx > PARK_GROUND.xMax - 0.5 || rz < PARK_GROUND.zMin + 0.5 || rz > PARK_GROUND.zMax - 0.5) return null;
    }
    const down = new RAPIER.Ray({ x, y: 2.4, z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(down, 4.0, true, undefined, undefined, undefined, undefined, (c) => !own.has(c.handle));
    if (!hit) return null;
    const top = 2.4 - hit.timeOfImpact;
    // the deck and its flush coping sit at 0-0.02 m; a higher hit is a wall,
    // fence, prop or raised structure that would catch or hide the body
    if (top < -0.08 || top > 0.35) return null;
    // clear air above the landing spot for a standing ragdoll
    const up = new RAPIER.Ray({ x, y: top + 0.2, z }, { x: 0, y: 1, z: 0 });
    const head = world.castRay(up, 1.9, true, undefined, undefined, undefined, undefined, (c) => !own.has(c.handle));
    if (head) return null;
    // no side geometry intruding on the body volume at pelvis, chest or head
    if (RAPIER.Ball && world.intersectionsWithShape) {
      const ball = new RAPIER.Ball(0.3);
      for (const h of [0.85, 1.3, 1.55]) {
        let blocked = false;
        world.intersectionsWithShape({ x, y: top + h, z }, CLIMB_ROT, ball, (c) => {
          if (own.has(c.handle)) return true;
          blocked = true;
          return false;
        });
        if (blocked) return null;
      }
    }
    return top;
  }

  /** A blast has just gone off in the pool: drop the water's grip for a moment so
   *  the impulse actually launches the body instead of being dragged away. */
  function blastKick(now) {
    waterState.blastCool = now + 1.2;
    waterState.poolId = null;
  }

  /**
   * An Ouch lunge taken in the water: a kick off the water itself. The looping
   * water holds a floating body still, so this asks it for a stroke rather than
   * only shoving a rigid body, which is what makes a lunge carry.
   */
  function swimKick(dx, dz, power = 1) {
    const len = Math.hypot(dx, dz) || 1;
    const first = CONFIG.ouch.powerByLunge[0] || 1;
    const scale = Math.max(0.4, Math.min(1.2, power / first));
    waterState.kick = {
      x: (dx / len) * CONFIG.ouch.waterKickSpeed * scale,
      z: (dz / len) * CONFIG.ouch.waterKickSpeed * scale,
      lift: CONFIG.ouch.waterKickLift,
      left: CONFIG.ouch.waterKickTime,
    };
    // a kick is play: the drift-ashore timer starts over
    waterState.idle = 0;
    return waterState.kick;
  }

  /** The player in a pool. Returns what happened for main.js to splash about. */
  // One iterable over the body map, made fresh per loop instead of snapshotting
  // the whole map into an array every frame (three arrays a frame, all garbage).
  const dynParts = (r) => (r.bodies instanceof Map ? r.bodies.values() : r.parts);

  function playerWater(dt, ragdoll, now, steer) {
    if (!ragdoll || !ragdoll.pelvisPos) return null;
    if (now < waterState.blastCool) {
      clearWaterState();
      return null;
    }
    const p = ragdoll.pelvisPos();
    const w = poolAt(p.x, p.z);
    if (!w || p.y > w.surface + 1.4) {
      clearWaterState();
      return null;
    }
    const surf = w.surface;
    let event = null;

    if (waterState.poolId !== w.id) {
      waterState.poolId = w.id;
      waterState.channel = !!w.channel;
      waterState.inWater = 0;
      waterState.idle = 0;
      waterState.outward = 0;
      const vy = ragdoll.pelvisLinvel ? ragdoll.pelvisLinvel().y : 0;
      event = { enter: w, fall: Math.max(0, -vy) };
    }
    // time in the pool always runs, whether the swimmer paddles or rests
    waterState.inWater += dt;

    const sx = steer && steer.x ? steer.x : 0;
    const sz = steer && steer.z ? steer.z : 0;
    const paddle = sx !== 0 || sz !== 0;
    // the kick is one stroke for the whole body, so its clock runs once a frame
    // here and not once per limb inside the loop below
    if (waterState.kick) {
      waterState.kick.left -= dt;
      if (waterState.kick.left <= 0) waterState.kick = null;
    }
    const kickState = waterState.kick;
    // inactivity: only paddling or a live kick resets it; floating calmly does not
    // trigger any drift or automatic climb-out
    const active = paddle || !!kickState;
    waterState.idle = active ? 0 : (waterState.idle || 0) + dt;
    // the pelvis sits at the waterline when a body swims; a body on the deck
    // rolling or sliding toward the pool is still dry and the water must not
    // touch it until it drops in
    const afloat = p.y < surf + 0.35;

    for (const part of dynParts(ragdoll)) {
      const b = part.body || part;
      if (!b || !b.isDynamic || !b.isDynamic()) continue;
      const t = b.translation();
      const v = b.linvel();
      // in the wave pool the water under you is the swell, not the mean level:
      // you rise up the face and drop into the trough, and the crest carries you
      let localSurf = surf;
      let pushX = 0;
      let pushZ = 0;
      if (w.id === WAVE_POOL.id) {
        localSurf = surf + waveHeightAt(t.x);
        pushX = wavePushAt(t.x);
      }
      if (w.channel) {
        // the river itself carries you: the current follows the channel's path,
        // so a body in the water is moved around the bends instead of east
        const cur = riverCurrent(t.x, t.z, waterClock);
        if (cur) { pushX = cur.x; pushZ = cur.z; }
      }
      const depth = localSurf - t.y;
      if (depth < -1.2) continue;
      const wet = Math.max(0, Math.min(1, (depth + 0.35) / 0.7));
      // a limb clear of the water feels no drag: only the wet ones are touched
      if (wet <= 0) continue;
      // buoyancy: the deeper the limb, the harder the water pushes back up. The
      // push is just under twice gravity, so the body settles with the waterline
      // across its chest instead of sitting on top of the water like a raft.
      const lift = depth > 0 ? Math.min(1, depth / 0.55) * 18 : 0;
      let nx = v.x * (1 - Math.min(0.9, dt * (0.7 + 3.6 * wet)));
      let nz = v.z * (1 - Math.min(0.9, dt * (0.7 + 3.6 * wet)));
      let ny = (v.y + lift * dt) * (1 - Math.min(0.9, dt * (1 + 5.0 * wet)));
      // the swell carries you: the crest shoves you along toward the beach
      if (pushX || pushZ) {
        // the river is not a swell that nudges you: it is a moving body of water,
        // so it takes hold of you quickly and then keeps you with it
        const blend = 1 - Math.exp(-dt * (w.channel ? 14 : 2.8));
        nx += (pushX - nx) * blend;
        nz += (pushZ - nz) * blend;
      }
      // a paddle stroke: hold and drag, and the body swims where you point
      if (paddle && wet > 0.35) {
        const k = 1 - Math.exp(-dt * 2.4);
        nx += (sx * 2.9 - nx) * k;
        nz += (sz * 2.9 - nz) * k;
        ny += Math.sin(now * 7.5 + t.y) * dt * 9;
      }
      // an Ouch kick: a stroke the water carries for a moment, so the drag that
      // keeps a swimmer afloat does not swallow the lunge in a single frame
      if (kickState && wet > 0.3) {
        const kk = 1 - Math.exp(-dt * 9);
        nx += (kickState.x - nx) * kk;
        nz += (kickState.z - nz) * kk;
        ny += kickState.lift * dt * 6;
      }
      b.setLinvel({ x: nx, y: ny, z: nz }, true);
      // water stops a body turning far faster than air does: at the old 2.4/s a
      // ragdoll thrown in spinning still cartwheeled for several seconds
      const av = b.angvel();
      const damp = 1 - Math.min(0.95, dt * 6.5);
      b.setAngvel({ x: av.x * damp, y: av.y * damp, z: av.z * damp }, true);
    }

    // a swimmer moving through the water leaves a directional wake behind them
    if (afloat && ragdoll.pelvisLinvel) {
      const pv = ragdoll.pelvisLinvel();
      const sp = Math.hypot(pv.x, pv.z);
      if (sp > 1.4) spawnWake(p.x, p.z, surf, pv.x, pv.z, sp, dt);
    }

    // hauling out: only deliberate outward input can climb. Each reachable wall
    // is a candidate with its own outward direction and a deck landing spot; a
    // corner never snaps to a wall the input is not pointing at.
    const sides = [];
    if (w.channel) {
      const at = riverAt(p.x, p.z);
      if (at && at.inside) {
        const halfW = RIVER.width / 2;
        const toPos = halfW - at.lateral;
        const toNeg = halfW + at.lateral;
        if (toPos <= CLIMB.reach) {
          sides.push({
            edge: 'bankPos', dist: toPos, ox: at.nx, oz: at.nz,
            tx: at.x + at.nx * (halfW + CLIMB.clearance),
            tz: at.z + at.nz * (halfW + CLIMB.clearance),
          });
        }
        if (toNeg <= CLIMB.reach) {
          sides.push({
            edge: 'bankNeg', dist: toNeg, ox: -at.nx, oz: -at.nz,
            tx: at.x - at.nx * (halfW + CLIMB.clearance),
            tz: at.z - at.nz * (halfW + CLIMB.clearance),
          });
        }
      }
    } else {
      const dW = p.x - w.x0;
      const dE = w.x1 - p.x;
      const dS = p.z - w.z0;
      const dN = w.z1 - p.z;
      if (dW <= CLIMB.reach) sides.push({ edge: 'west', dist: dW, ox: -1, oz: 0, tx: w.x0 - CLIMB.clearance, tz: p.z });
      if (dE <= CLIMB.reach) sides.push({ edge: 'east', dist: dE, ox: 1, oz: 0, tx: w.x1 + CLIMB.clearance, tz: p.z });
      if (dS <= CLIMB.reach) sides.push({ edge: 'south', dist: dS, ox: 0, oz: -1, tx: p.x, tz: w.z0 - CLIMB.clearance });
      if (dN <= CLIMB.reach) sides.push({ edge: 'north', dist: dN, ox: 0, oz: 1, tx: p.x, tz: w.z1 + CLIMB.clearance });
    }
    const inReach = afloat && p.y > surf - 0.85 && now > waterState.climbCool && sides.length > 0;
    const intended = inReach
      ? sides
        .map((s) => ({ ...s, align: sx * s.ox + sz * s.oz }))
        .filter((s) => s.align >= CLIMB.outward)
        .sort((a, b) => (b.align - a.align) || (a.dist - b.dist))
      : [];
    if (intended.length) waterState.outward += dt;
    else waterState.outward = 0;

    if (intended.length && waterState.outward >= CLIMB.hold) {
      const own = ownColliderHandles(ragdoll);
      for (const s of intended) {
        const top = climbLandingHeight(s.tx, s.tz, s.ox, s.oz, own);
        if (top === null) continue;
        const targetY = top + 0.92;
        const dx = s.tx - p.x;
        const dy = targetY - p.y;
        const dz = s.tz - p.z;
        waterState.climbCool = now + CLIMB.cooldown;
        waterState.outward = 0;
        // Move the whole ragdoll rigidly onto the validated deck spot, then
        // push it clear away from the wall so it cannot bounce back into water.
        for (const part of dynParts(ragdoll)) {
          const b = part.body || part;
          if (!b || !b.isDynamic || !b.isDynamic()) continue;
          const t = b.translation();
          b.setTranslation({ x: t.x + dx, y: t.y + dy, z: t.z + dz }, true);
          b.setLinvel({ x: s.ox * CLIMB.push, y: 1.4, z: s.oz * CLIMB.push }, true);
          const av = b.angvel();
          b.setAngvel({ x: av.x * 0.3, y: av.y * 0.3, z: av.z * 0.3 }, true);
        }
        event = event || { climb: w, zone: w.id, edge: s.edge, landing: { x: s.tx, y: targetY, z: s.tz } };
        break;
      }
    }

    // bashing into somebody: they get shoved off their spot, you bounce back
    if (now > waterState.bumpCool) {
      for (const pr of props) {
        if (!pr.swim) continue;
        const t = pr.body.translation();
        const dx = t.x - p.x;
        const dz = t.z - p.z;
        if (Math.hypot(dx, dz) > 1.35) continue;
        if (Math.abs(t.y - p.y) > 1.5) continue;
        waterState.bumpCool = now + 0.8;
        const len = Math.hypot(dx, dz) || 1;
        pr.shove = { dx: (dx / len) * 0.9, dz: (dz / len) * 0.9, life: 1.4 };
        for (const part of dynParts(ragdoll)) {
          const b = part.body || part;
          if (!b || !b.isDynamic || !b.isDynamic()) continue;
          const v = b.linvel();
          b.setLinvel({ x: v.x - (dx / len) * 1.7, y: v.y + 0.9, z: v.z - (dz / len) * 1.7 }, true);
        }
        event = event || { bump: pr };
        break;
      }
    }
    return event;
  }

  /** Buoyancy for anybody who is not the player: a visitor knocked into a pool
   *  floats, bobs on the swell and drifts, instead of lying on the tiles. */
  function npcWater(dt, ragdoll, state) {
    if (!ragdoll || !ragdoll.pelvisPos) return null;
    const p = ragdoll.pelvisPos();
    const w = poolAt(p.x, p.z);
    if (!w || p.y > w.surface + WATER_BAND) {
      if (state) state.poolId = null;
      return null;
    }
    let event = null;
    if (state && state.poolId !== w.id) {
      state.poolId = w.id;
      const vy = ragdoll.pelvisLinvel ? ragdoll.pelvisLinvel().y : 0;
      event = { enter: w, fall: Math.max(0, -vy) };
    }
    for (const part of dynParts(ragdoll)) {
      const b = part.body || part;
      if (!b || !b.isDynamic || !b.isDynamic()) continue;
      const t = b.translation();
      const v = b.linvel();
      let localSurf = w.surface;
      let pushX = 0;
      if (w.id === WAVE_POOL.id) {
        localSurf = w.surface + waveHeightAt(t.x);
        pushX = wavePushAt(t.x);
      }
      const depth = localSurf - t.y;
      if (depth < -1.2) continue;
      const wet = Math.max(0, Math.min(1, (depth + 0.35) / 0.7));
      const lift = depth > 0 ? Math.min(1, depth / 0.55) * 18 : 0;
      const nx = v.x * (1 - Math.min(0.9, dt * (0.7 + 3.6 * wet)));
      const nz = v.z * (1 - Math.min(0.9, dt * (0.7 + 3.6 * wet)));
      let ny = (v.y + lift * dt) * (1 - Math.min(0.9, dt * (1 + 5.0 * wet)));
      const carry = pushX ? nx + (pushX - nx) * (1 - Math.exp(-dt * 2.8)) : nx;
      b.setLinvel({ x: carry, y: ny, z: nz }, true);
      const av = b.angvel();
      const damp = 1 - Math.min(0.9, dt * 2.4);
      b.setAngvel({ x: av.x * damp, y: av.y * damp, z: av.z * damp }, true);
      void ny;
    }
    return event;
  }

  /** The water running down every flume, the swirl in the bowl, the ripples on
   *  every pool and the swimmers treading water in them. */
  function tickFx(dt) {
    if (flowTexture) {
      flowTexture.offset.y -= dt * 1.9;
      flowTexture.offset.y %= 1;
    }
    if (outletFoamTex) {
      outletFoamTex.offset.x += dt * 0.05;
      outletFoamTex.offset.y -= dt * 0.035;
    }
    if (krakenSprayTex) {
      // the spray trail and the pool fan run downstream, out of the flume mouth
      krakenSprayTex.offset.y -= dt * 1.35;
      krakenSprayTex.offset.y %= 1;
    }
    if (swirlTexture) {
      swirlTexture.offset.x -= dt * 0.4;
      swirlTexture.offset.x %= 1;
    }
    for (const sheet of swirlSheets) {
      sheet.userData.spin = (sheet.userData.spin || 0) + dt * 1.5;
      sheet.rotation.set(-Math.PI / 2, 0, sheet.userData.spin);
    }
    if (flowTime !== null) flowTime += dt;
    waterClock += dt;
    // the second ripple layer drifts under the first, at its own speed and its
    // own angle, so the two never settle into a pattern
    for (const d of waterDrifts) {
      d.value.x += dt * 0.038;
      d.value.y -= dt * 0.027;
    }
    // the splash pad moves on the same clock its shoves are timed on
    for (const arm of sprinklerArms) {
      arm.mesh.rotation.y = sprinklerArmAngle(arm.cfg, waterClock);
    }
    for (const c of cannonBarrels) {
      const firing = !!c.cfg.flashUntil && c.cfg.flashUntil > waterClock;
      c.mesh.position.z = c.base + (firing ? -0.3 : 0);
    }
    if (bucketRig) {
      const bk = PLAY.bucket;
      const phase = waterClock % bk.cycle;
      const tipStart = bk.cycle - bk.tip;
      const k = phase > tipStart ? Math.min(1, (phase - tipStart) / (bk.tip * 0.5)) : 0;
      bucketRig.pivot.rotation.z = -k * 1.75;
      if (bucketRig.water) bucketRig.water.visible = k < 0.15;
      if (bucketRig.pour) {
        bucketRig.pour.visible = k > 0.1 && k < 0.98;
        bucketRig.pour.scale.set(1, 0.6 + k * 0.4, 1);
      }
    }
    if (archSpray) archSpray.material.opacity = 0.26 + Math.sin(waterClock * 7) * 0.07;

    // the wave machine: a swell every few seconds, running west to the beach,
    // bigger every third one
    waveTimer -= dt;
    if (waveTimer <= 0) {
      waveTimer += WAVE_POOL.period;
      waveSeq += 1;
      const big = waveSeq % WAVE_POOL.bigEvery === 0;
      waves.push({
        x: WAVE_POOL.originX,
        amp: big ? WAVE_POOL.bigAmp : WAVE_POOL.amp,
        push: big ? WAVE_POOL.bigPush : WAVE_POOL.push,
        big,
      });
      if (waves.length > 6) waves.shift();
    }
    for (let i = waves.length - 1; i >= 0; i -= 1) {
      const w = waves[i];
      w.x -= WAVE_POOL.speed * dt;
      if (w.x < WAVE_POOL.endX - 6) waves.splice(i, 1);
    }

    // the foam rides every swell, so the waves read from the sling and from
    // the water itself
    // the machine's lamps: a slow turn all day, a hard strobe on the run-in to
    // every third, big swell
    if (waveLights.length) {
      const bigNext = (waveSeq + 1) % WAVE_POOL.bigEvery === 0;
      const warming = bigNext && waveTimer < 1.5;
      for (const L of waveLights) {
        if (L.vane) L.vane.rotation.y = waterClock * 2.4;
        const pulse = warming
          ? (Math.sin(waterClock * 18 + L.phase) > 0 ? 1 : 0.1)
          : 0.42 + Math.sin(waterClock * 3 + L.phase) * 0.14;
        if (L.lamp) L.lamp.color.setHSL(0.09, 1, 0.3 + pulse * 0.42);
      }
    }

    if (waveCrests.length) {
      for (let i = 0; i < waveCrests.length; i += 1) {
        const c = waveCrests[i];
        const w = waves[i];
        if (!w || w.x > c.x1 + 3 || w.x < c.x0 - 3) {
          c.mesh.visible = false;
          if (c.wash) c.wash.visible = false;
          continue;
        }
        c.mesh.visible = true;
        c.mesh.position.set(w.x, c.y + w.amp + 0.02, c.z);
        c.mesh.material.opacity = w.big ? 0.92 : 0.62;
        c.mesh.scale.x = w.big ? 1.5 : 1;
        // the whitewater trailing the crest: the swell is pushing water, not
        // just lifting a white line
        if (c.wash) {
          c.wash.visible = true;
          c.wash.position.set(w.x - (w.big ? 2.6 : 2.0), c.y + w.amp * 0.55 + 0.02, c.z);
          c.wash.material.opacity = (w.big ? 0.34 : 0.22) * (0.7 + 0.3 * Math.sin(waterClock * 5 + i));
          c.wash.scale.x = w.big ? 1.7 : 1.2;
        }
      }
    }

    // the pools breathe: a slow swell rolls each sheet, and its caustics drift
    // Only the pools around the player are rebuilt; the far ones keep their shape
    // (nobody reads a ripple from 130 m, and the upload is the expensive part).
    // A pool's vertices are uploaded to the GPU every time they change, and on a
    // phone that upload is what the frame is short of. Only the pools around the
    // player are rebuilt each frame; between that band and the cull distance a
    // pool is rebuilt every third frame, which nobody can see at 60 m.
    const nearBand = parkMobile ? 42 : 62;
    const frameNo = Math.floor(waterClock * 30);
    for (const w of waterSurfaces) {
      if (fxFocus) {
        const away = Math.hypot(w.cx - fxFocus.x, w.cz - fxFocus.z);
        if (away > CONFIG.performance.waterCull) continue;
        if (away > nearBand && (frameNo + Math.round(w.phase * 7)) % 3 !== 0) continue;
      }
      const arr = w.geo.attributes.position.array;
      const base = w.base;
      const isWave = w.id === WAVE_POOL.id;
      for (let i = 0; i < arr.length; i += 3) {
        const ripple = Math.sin(base[i] * 0.5 + waterClock * 1.5 + w.phase) * w.amp * 0.35;
        if (isWave) {
          // the travelling crests, in the same shape the physics feels
          const worldX = base[i] + w.cx;
          const swell = waveHeightAt(worldX);
          // foam chop on the face of the wave
          const chop = swell > 0.06 ? Math.sin(base[i + 1] * 2.3 + waterClock * 9) * swell * 0.16 : 0;
          arr[i + 2] = swell + ripple + chop;
        } else {
          // a still pool breathes too, but only a few centimetres: the body
          // floats on the mean level, so a bigger swell shows it clipping through
          arr[i + 2] = ripple * 1.3
            + Math.sin(base[i + 1] * 0.8 - waterClock * 1.1 + w.phase) * w.amp * 0.4;
        }
      }
      w.geo.attributes.position.needsUpdate = true;
      w.tex.offset.x += dt * 0.03;
      w.tex.offset.y -= dt * 0.02;
      w.nrm.offset.x += dt * 0.016;
      w.nrm.offset.y -= dt * 0.012;
      // the foam lace drifts along the coping, slowly, and rides the same swell
      // as the water under it: a still line of foam is what makes a pool read as
      // a decal instead of water against a wall
      if (w.foam) {
        w.foam.tex.offset.y += dt * 0.06;
        w.foam.tex.offset.x += dt * 0.02;
        w.foam.mesh.position.y = w.surface + 0.02 + Math.sin(waterClock * 1.3 + w.phase) * w.amp * 0.5;
      }
      // the bright line at the waterline drifts faster than the lace, and
      // breathes, so the edge is never a still painted band
      if (w.rim) {
        w.rim.tex.offset.y += dt * 0.14;
        w.rim.tex.offset.x += dt * 0.05;
        w.rim.mesh.material.opacity = 0.52 + 0.14 * Math.sin(waterClock * 1.7 + w.phase);
        w.rim.mesh.position.y = w.surface + 0.035 + Math.sin(waterClock * 1.3 + w.phase) * w.amp * 0.55;
      }
      // the caustic web on the tiles slides with the surface above it
      if (w.caustic) {
        w.caustic.offset.x += dt * 0.022;
        w.caustic.offset.y -= dt * 0.017;
      }
    }

    // Phase 13: blob shadows on the basin floors and contact ripples on the
    // surface follow every floating prop and swimmer. Two instanced draws total.
    if (floatShadowMesh && floatShadowSlots.length) {
      const m = new THREE.Matrix4();
      const zero = m.makeScale(0, 0, 0);
      for (let i = 0; i < floatShadowSlots.length; i += 1) {
        const slot = floatShadowSlots[i];
        const prop = propById.get(slot.id);
        const t = prop ? prop.body.translation() : null;
        const pool2 = t ? poolAt(t.x, t.z) : null;
        const wet = pool2 && t.y < pool2.surface + 0.45 && t.y > pool2.floor - 0.25;
        if (!wet) {
          floatShadowMesh.setMatrixAt(slot.i, zero);
          contactRippleMesh.setMatrixAt(slot.i, zero);
          continue;
        }
        const pulse = 1 + Math.sin(waterClock * 1.7 + slot.i * 0.9) * 0.045;
        m.makeScale(slot.size * pulse, 1, slot.size * pulse);
        m.setPosition(t.x, pool2.floor + 0.045, t.z);
        floatShadowMesh.setMatrixAt(slot.i, m);
        const rsize = slot.size * (1.0 + Math.sin(waterClock * 2.2 + slot.i * 1.3) * 0.13);
        const surf = pool2.surface + (pool2.id === WAVE_POOL.id ? waveHeightAt(t.x) : 0);
        m.makeScale(rsize, 1, rsize);
        m.setPosition(t.x, surf + 0.052, t.z);
        contactRippleMesh.setMatrixAt(slot.i, m);
      }
      floatShadowMesh.instanceMatrix.needsUpdate = true;
      contactRippleMesh.instanceMatrix.needsUpdate = true;
    }

    // the wake behind a swimmer: a pooled V ribbon, one draw call for all slots
    if (wakeMesh && wakeSlots.length) {
      let any = false;
      const pos = wakeGeo.attributes.position.array;
      const col = wakeGeo.attributes.color.array;
      for (let i = 0; i < wakeSlots.length; i += 1) {
        const s = wakeSlots[i];
        if (s.life <= 0) continue;
        any = true;
        s.life = Math.max(0, s.life - dt * 0.85);
        const k = 1 - s.life;
        s.x += s.vx * dt * 0.55;
        s.z += s.vz * dt * 0.55;
        const width = s.size * (0.55 + k * 1.5);
        const length = s.size * (1.1 + k * 2.3);
        const cx = s.x - s.vx * length * 0.32;
        const cz = s.z - s.vz * length * 0.32;
        const rx = -s.vz * width * 0.5;
        const rz = s.vx * width * 0.5;
        const fx = s.vx * length * 0.5;
        const fz = s.vz * length * 0.5;
        const v = i * 4;
        const corners = [
          [cx - rx - fx, cz - rz - fz],
          [cx + rx - fx, cz + rz - fz],
          [cx + rx + fx, cz + rz + fz],
          [cx - rx + fx, cz - rz + fz],
        ];
        const a = s.life * s.life * 0.62;
        for (let c = 0; c < 4; c += 1) {
          const o = (v + c) * 3;
          pos[o] = corners[c][0];
          pos[o + 1] = s.y;
          pos[o + 2] = corners[c][1];
          const co = (v + c) * 4;
          col[co] = 1; col[co + 1] = 1; col[co + 2] = 1; col[co + 3] = a;
        }
        if (s.life <= 0) {
          for (let c = 0; c < 4; c += 1) {
            const co = (v + c) * 4;
            col[co + 3] = 0;
          }
        }
      }
      if (any || wakeDirty) {
        wakeGeo.attributes.position.needsUpdate = true;
        wakeGeo.attributes.color.needsUpdate = true;
        wakeDirty = any;
      }
    }

    // the rings a body leaves when it breaks a pool's surface: spread, fade
    for (const s of splashFoam) {
      if (s.life <= 0) continue;
      s.life = Math.max(0, s.life - dt * 0.85);
      const k = 1 - s.life;
      s.mesh.scale.setScalar(s.size * (0.7 + k * 2.6));
      s.mesh.material.opacity = Math.max(0, 0.85 * (1 - k) * (1 - k));
      if (s.life <= 0) s.mesh.visible = false;
    }

    // the ride: the whirlpools never stop turning, and the mouths breathe water
    ventFx.clock += dt;
    const racing = ventFx.active;
    // the water in the flume runs whether or not anyone is riding it
    if (ventTubeTex) ventTubeTex.offset.x = (((ventTubeTex.offset.x - dt * (racing ? 2.4 : 0.8)) % 1) + 1) % 1;
    for (const f of ventFans) {
      f.mesh.rotation.z += dt * (racing ? 30 : 4.5) * f.dir;
    }
    for (const p of ventPuffs) {
      const ph = (((ventFx.clock * (racing ? 0.95 : 0.4) + p.offset) % 1) + 1) % 1;
      p.mesh.visible = ph < 0.98;
      p.mesh.position.z = p.base + ph * 4.0;
      p.mesh.scale.setScalar(0.6 + ph * 1.1);
      p.mesh.material.opacity = (1 - ph) * (racing ? 0.45 : 0.2);
    }
    if (ventFx.burst > 0) {
      ventFx.burst = Math.max(0, ventFx.burst - dt);
      const k = 1 - ventFx.burst / 0.9;
      for (const b of ventBursts) {
        const on = b.vent === ventFx.burstAt;
        b.mesh.visible = on;
        if (!on) continue;
        b.mesh.scale.setScalar(1 + k * 2.6);
        b.mesh.position.z = 2.52 + k * 1.6;
        b.mesh.material.opacity = (1 - k) * 0.8;
      }
      if (ventFx.burst === 0) for (const b of ventBursts) b.mesh.visible = false;
    }

    // the river's own surface drifts downstream, and its spouts pulse
    if (riverTex) {
      riverTex.offset.x -= dt * 0.05;
      riverTex.offset.y += dt * 0.012;
      riverNrm.offset.x -= dt * 0.032;
      riverNrm.offset.y += dt * 0.008;
    }
    if (riverFoamTex) {
      riverFoamTex.offset.x -= dt * 0.09;
      riverFoamTex.offset.y += dt * 0.02;
    }
    if (riverCausticTex) {
      riverCausticTex.offset.x -= dt * 0.03;
      riverCausticTex.offset.y += dt * 0.012;
    }
    for (const sp of riverSpoutMeshes) {
      const phase = ((waterClock / sp.sp.period) % 1 + 1) % 1;
      const on = phase < sp.sp.on / sp.sp.period;
      const puff = on ? Math.sin((phase / (sp.sp.on / sp.sp.period)) * Math.PI) : 0;
      sp.mesh.visible = puff > 0.02;
      sp.mesh.scale.y = 0.35 + puff * 0.85;
      sp.mesh.material.opacity = 0.14 + puff * 0.46;
    }

    // riders on the flumes: down the slide, then back to the top for the next
    // run. A park whose slides are running empty looks closed.
    for (const pr of props) {
      if (!pr.slide) continue;
      // a rider who has been hit is a ragdoll now, not a rider
      if (pr.body.bodyType && pr.body.bodyType() !== RAPIER.RigidBodyType.KinematicPositionBased) continue;
      const st = pr.slide;
      if (!st.segs) slideIndex(st);
      st.speed = Math.min(13, st.speed + 6.2 * dt);
      st.s += st.speed * dt;
      if (st.s >= st.total) {
        st.s = 0;
        st.speed = 1.1;
      }
      const at = slideSample(st, st.s);
      pr.body.setNextKinematicTranslation({ x: at.x, y: at.y + 0.42, z: at.z });
      setKinematicYaw(pr.body, Math.atan2(at.tx, at.tz));
      // lie with the chute: the pitch of the run right here, plus a little back
      const slope = Math.asin(Math.max(-1, Math.min(1, -at.ty)));
      pr.slideTilt = -(slope + 0.5);
    }

    // swimmers tread water, lap swimmers pull a slow circle of their pool, and
    // anyone shoved is pushed off their spot until they drift back to it
    for (const pr of props) {
      if (!pr.swim) continue;
      const home = pr.home.pos;
      let px = home.x;
      let pz = home.z;
      let py = home.y + Math.sin(waterClock * 1.3 + home.x * 0.7) * 0.05;
      let heading = null;
      if (pr.lap) {
        const l = pr.lap;
        l.a += (dt * l.speed * l.dir) / Math.max(1.6, (l.rx + l.rz) * 0.5);
        px = l.cx + Math.cos(l.a) * l.rx;
        pz = l.cz + Math.sin(l.a) * l.rz;
        // face the way the lap is going, so the stroke pulls them forward
        const tx = -Math.sin(l.a) * l.rx * l.dir;
        const tz = Math.cos(l.a) * l.rz * l.dir;
        heading = Math.atan2(tx, tz);
        py = home.y + Math.sin(waterClock * 0.9 + l.a * 2.2) * 0.035;
      }
      if (pr.shove && pr.shove.life > 0) {
        pr.shove.life -= dt;
        const k = Math.min(1, pr.shove.life / 1.4);
        px += pr.shove.dx * k;
        pz += pr.shove.dz * k;
        py += Math.sin((1 - k) * 7) * 0.16;
      }
      // a bather in the wave pool rides the swell: held at the mean level they
      // stood in the water while the crest broke through their chest
      if (pr.poolId === WAVE_POOL.id) py += waveHeightAt(px);
      pr.body.setNextKinematicTranslation({ x: px, y: py, z: pz });
      if (heading !== null) setKinematicYaw(pr.body, heading);
    }
  }

  // -------------------------------------------------------------- the bowl
  // A body that lands in the toilet bowl is carried around the funnel by the
  // water: the current keeps it circling, the slope drags it inward, and the
  // throat swallows it once it reaches the middle. Nothing is animated or
  // teleported — every limb is steered by its own velocity.
  const bowlState = { inside: false, speed: 0, dir: 1, cool: 0, splashAt: 0 };

  // -------------------------------------------------------------- the air vents
  // Being taken by a vent is the same kind of thing as riding the flume: the
  // body is held and carried, then handed back to gravity with a shove. The
  // fans spin up and the mouth flashes while it happens.
  function ventRide(dt, ragdoll, now) {
    const ev = ventRideFn.ride(dt, ragdoll, now);
    const st = ventRideFn.state();
    ventFx.active = st.phase !== 'idle';
    if (ev && ev.launch) {
      ventFx.burst = 0.9;
      ventFx.burstAt = ev.launch.to;
    }
    return ev;
  }

  function bowlRide(dt, ragdoll, now) {
    if (!ragdoll || !ragdoll.pelvisPos) return null;
    const p = ragdoll.pelvisPos();
    const dx = p.x - BOWL.x;
    const dz = p.z - BOWL.z;
    const r = Math.hypot(dx, dz);
    const surf = bowlSurface(r);

    if (!bowlState.inside) {
      if (now < bowlState.cool) return null;
      if (r > BOWL.rim + 0.7 || r < BOWL.neck * 0.55) return null;
      if (p.y > BOWL.top + 3.2 || p.y < surf - 2.8) return null;
      bowlState.inside = true;
      bowlState.speed = 7.0;
      bowlState.sweep = 0;
      bowlState.angle = null;
      const v = ragdoll.pelvisLinvel ? ragdoll.pelvisLinvel() : { x: 0, y: 0, z: 0 };
      if (r > 0.3) {
        const along = v.x * (-dz / r) + v.z * (dx / r);
        if (Math.abs(along) > 0.8) bowlState.dir = Math.sign(along);
      }
      bowlState.splashAt = now + 0.45;
      return { enter: true };
    }

    const bodies = ragdoll.bodies instanceof Map ? [...ragdoll.bodies.values()] : ragdoll.parts;
    const angle = Math.atan2(dz, dx);
    // how far round the bowl it has been carried, and in which direction
    if (bowlState.angle !== null && bowlState.angle !== undefined) {
      let d = angle - bowlState.angle;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      bowlState.sweep += d;
    }
    bowlState.angle = angle;
    // the current eases off a little with every lap, so the spiral tightens
    bowlState.speed = Math.max(5.0, bowlState.speed - dt * 0.22);
    // It sinks slowly at first, so the first lap is a proper orbit, then the
    // slope takes over and the spiral tightens toward the throat.
    const laps = Math.abs(bowlState.sweep || 0) / (Math.PI * 2);
    const inward = 0.34 + Math.min(1.1, laps * 0.34) + (1 - r / BOWL.rim) * 0.22;
    const k = 1 - Math.exp(-dt * 8);

    for (const part of bodies) {
      const b = part.body || part;
      if (!b || !b.isDynamic || !b.isDynamic()) continue;
      const t = b.translation();
      const bdx = t.x - BOWL.x;
      const bdz = t.z - BOWL.z;
      const br = Math.hypot(bdx, bdz) || 0.001;
      const a = Math.atan2(bdz, bdx);
      const yTarget = bowlSurface(br) + 0.35;
      const v = b.linvel();
      const nx = v.x + (-Math.sin(a) * bowlState.dir * bowlState.speed - v.x) * k - (bdx / br) * inward;
      const nz = v.z + (Math.cos(a) * bowlState.dir * bowlState.speed - v.z) * k - (bdz / br) * inward;
      const ny = v.y + ((yTarget - t.y) * 12 - v.y) * k;
      b.setLinvel({ x: nx, y: ny, z: nz }, true);
      // a spin about the bowl axis, so the body is visibly going round
      const w = b.angvel();
      b.setAngvel({ x: w.x * 0.92, y: w.y + (bowlState.dir * 5.5 - w.y) * k, z: w.z * 0.92 }, true);
    }

    // and down the throat. The pelvis of a body resting on the lip sits about a
    // body-width outside the neck, so the mouth of the throat is measured with
    // that in mind: without it the ride orbits the throat for ever.
    if (r <= BOWL.neck + 0.3) {
      bowlState.inside = false;
      bowlState.cool = now + 1.2;
      for (const part of bodies) {
        const b = part.body || part;
        if (!b || !b.isDynamic || !b.isDynamic()) continue;
        const v = b.linvel();
        b.setLinvel({ x: v.x * 0.45, y: -6.5, z: v.z * 0.45 }, true);
      }
      return { drop: true, radius: r };
    }

    if (now >= bowlState.splashAt) {
      bowlState.splashAt = now + 1.15;
      return { lap: true, angle, radius: r };
    }
    return null;
  }

  return {
    id: 'waterpark',
    name: 'SUNNYVALE SPLASH WORLD',
    statics,
    props,
    shops: [],
    water: PARK_WATER,
    bounds: PARK_BOUNDS,
    pools: pool,
    chutes: CHUTES,
    jets: JETS,
    towers: TOWERS,
    reset,
    snapshot,
    enterWater,
    jetAt,
    buoyancy,
    current,
    ride,
    bowlRide,
    playerWater,
    swimKick,
    npcWater,
    playGear,
    playCfg: PLAY,
    riverCfg: RIVER,
    riverAt: (x, z) => riverAt(x, z),
    riverCurrent: (x, z) => riverCurrent(x, z, waterClock),
    riverPath,
    blastKick,
    waveCfg: WAVE_POOL,
    waveInfo: () => ({
      seq: waveSeq,
      big: waves.length ? waves[waves.length - 1].big : false,
      count: waves.length,
      height: waves.length ? waves[waves.length - 1].amp : 0,
    }),
    inWater: (pos) => {
      const w = poolAt(pos.x, pos.z);
      return w && pos.y <= w.surface + WATER_BAND ? w : null;
    },
    // Phase 3: whether the body in the water has been paddling or kicked, and
    // which basin the water pass last held it in. Main uses this to stop idle
    // drift in the lazy river from paying distance or drag points.
    waterInfo: () => ({
      poolId: waterState.poolId,
      channel: !!waterState.channel,
      inWater: waterState.inWater || 0,
      idle: waterState.idle || 0,
      outward: waterState.outward || 0,
      kicked: !!waterState.kick,
    }),
    tickFx,
    rideState: () => ({ chute: rider.chute ? rider.chute.id : null, i: rider.i, speed: rider.speed }),
    ventRide,
    ventState: ventRideFn.state,
    ventCfg: VENT_CONFIG,
    vents: VENTS,
    ventMouth,
    ventPath,
    ventSample,
    ventById,
  };
}

// -------------------------------------------------------------------- visuals
const matCache = new Map();
function mat(color, opts = {}) {
  const key = `${color}-${opts.opacity ?? 1}-${opts.emissive ?? 0}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshLambertMaterial({
    color,
    transparent: (opts.opacity ?? 1) < 1,
    opacity: opts.opacity ?? 1,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
  matCache.set(key, m);
  return m;
}

/** The relief map for a surface: the one its texture was drawn with, or one
 *  derived from the same pixels now. Grain, joints and stones then catch the
 *  light instead of lying flat under it. */
function relief(surface, key, strength = 2.2) {
  if (surface && surface.userData && surface.userData.normal) return surface.userData.normal;
  return reliefFrom(surface && surface.image, key, strength);
}

const RELIEF = new THREE.Vector2(0.75, 0.75);

function boxMesh(parent, x, y, z, sx, sy, sz, color, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = opts?.shadow !== false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cylMesh(parent, x, y, z, rTop, rBottom, h, color, seg = 12, opts) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/* ---------------------------------------------------------------- palms
   The palms are the park's signature tree, so they are built properly: a
   curved, ringed trunk, a crown of pinnate fronds with individual leaflets and
   a yellow-green gradient to the tips, coconuts and a few dead fronds under the
   crown. All of it is baked into two vertex-coloured meshes per palm (wood and
   foliage), so a hundred palms cost two hundred draws instead of thousands. */
const PALM_FRONDS = new Map();
let palmLeafMat = null;
let palmWoodMat = null;

function palmLeafMaterial() {
  if (!palmLeafMat) {
    palmLeafMat = new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide, emissive: 0x0a0a0a,
    });
  }
  return palmLeafMat;
}

function palmWoodMaterial() {
  if (!palmWoodMat) {
    palmWoodMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x080705 });
  }
  return palmWoodMat;
}

/** Stamp one flat colour onto a geometry as a vertex-colour attribute. */
function paintGeo(geo, color) {
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i += 1) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** One frond of unit length, spine along +Z, leaflets out along ±X and drooping
 *  in −Y. Built once per shape and reused for every palm in the park. */
function palmFrondGeometry(variant, dead = false) {
  const key = `${dead ? 'd' : 'l'}${variant}`;
  if (PALM_FRONDS.has(key)) return PALM_FRONDS.get(key);
  const segs = 9;
  const droop = dead ? 0.62 : 0.2 + variant * 0.055;
  const arch = dead ? 0.05 : 0.26;
  const spread = dead ? 0.34 : 0.6 + variant * 0.05;
  const base = new THREE.Color(dead ? 0x6d5833 : 0x337f38);
  const mid = new THREE.Color(dead ? 0x9a7f4c : 0x5cb845);
  const tip = new THREE.Color(dead ? 0xb59b64 : 0xa8e06a);
  const pos = [];
  const col = [];
  const idx = [];
  const push = (x, y, z, c) => {
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };
  // the rachis rises out of the crown and then rolls over, the way a palm frond
  // arches before its weight takes it down
  const spine = (t) => [0, arch * t - (arch + droop) * t * t, t];
  for (let i = 0; i < segs; i += 1) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const a = spine(t0);
    const b = spine(t1);
    const ca = base.clone().lerp(mid, t0 * 1.4);
    const cb = base.clone().lerp(mid, t1 * 1.4);
    // the rachis: a thin ribbon down the middle of the frond
    const w0 = 0.055 - t0 * 0.042;
    const w1 = 0.055 - t1 * 0.042;
    const r0 = push(a[0] - w0, a[1], a[2], ca);
    const r1 = push(a[0] + w0, a[1], a[2], ca);
    const r2 = push(b[0] + w1, b[1], b[2], cb);
    const r3 = push(b[0] - w1, b[1], b[2], cb);
    idx.push(r0, r1, r2, r0, r2, r3);
    // a pair of leaflets at every joint: long in the middle, short at both ends
    const taper = Math.sin(Math.PI * Math.min(1, t0 * 1.02 + 0.04));
    const ll = spread * taper * (1 - t0 * 0.15) + 0.03;
    if (ll > 0.06) {
      for (const s of [-1, 1]) {
        const tipC = mid.clone().lerp(tip, Math.min(1, t0 * 1.25));
        // leaflets sweep forward toward the tip as well as out to the side, so
        // each frond reads as one feathered blade instead of a spray of grass
        const v0 = push(a[0], a[1], a[2], ca);
        const v1 = push(a[0] + s * ll * 0.4, a[1] + 0.014, a[2] + ll * 0.26, ca.clone().lerp(tipC, 0.3));
        const v2 = push(a[0] + s * ll * 0.72, a[1] - 0.006, a[2] + ll * 0.55, tipC);
        const v3 = push(a[0] + s * ll * 0.86, a[1] - 0.05 - t0 * 0.03, a[2] + ll * 0.9, tipC);
        idx.push(v0, v1, v2, v1, v3, v2);
      }
    }
  }
  // the tip: a last small pair of leaflets closing the frond off
  const end = spine(1);
  const e0 = push(end[0], end[1], end[2], tip);
  const e1 = push(end[0] + 0.09, end[1] - 0.06, end[2] - 0.04, tip);
  const e2 = push(end[0] - 0.09, end[1] - 0.06, end[2] - 0.04, tip);
  idx.push(e0, e1, e2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  PALM_FRONDS.set(key, geo);
  return geo;
}

/** A curved, ringed palm trunk as one vertex-coloured geometry: the base flares
 *  into the ground, the shaft leans out along a smooth curve, and every band is
 *  a slightly different brown so the trunk reads as bark, not a pipe. */
function palmTrunkGeometry(height, lean, seed) {
  const rings = 14;
  const sides = 7;
  const pos = [];
  const col = [];
  const idx = [];
  const tint = 0.94 + ((seed * 37) % 13) / 100;
  const dark = new THREE.Color(0x4f3823).multiplyScalar(tint);
  const light = new THREE.Color(0xb08a5e).multiplyScalar(tint);
  for (let i = 0; i <= rings; i += 1) {
    const t = i / rings;
    const y = t * height;
    const x = lean * height * Math.pow(t, 1.55);
    // thick at the foot, slim at the crown, with a proper root flare
    let r = (0.13 + 0.14 * (1 - t)) * (1 + 0.62 * Math.pow(1 - t, 9));
    // a visible bulge and a darker seam at every ring: the scars a palm leaves
    // as it grows, which is what makes a trunk read as a palm and not a pole
    r *= i % 2 ? 1.1 : 0.96;
    const c = (i % 2 ? dark : light).clone().lerp(light, t * 0.25);
    for (let j = 0; j <= sides; j += 1) {
      const a = (j / sides) * Math.PI * 2;
      pos.push(x + Math.cos(a) * r, y, Math.sin(a) * r);
      const shade = 0.82 + 0.18 * Math.cos(a + 1.1);
      col.push(c.r * shade, c.g * shade, c.b * shade);
    }
  }
  const stride = sides + 1;
  for (let i = 0; i < rings; i += 1) {
    for (let j = 0; j < sides; j += 1) {
      const a = i * stride + j;
      const b = a + stride;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A palm: curved ringed trunk, coconuts, a crown of pinnate fronds with a few
 *  short upright ones and a skirt of dead brown ones. Two meshes per tree. */
function palm(root, x, z, height = 5.2, lean = 0.12) {
  const yaw = (x * 0.7 + z * 0.3) % Math.PI;
  const topX = lean * height;

  // ---- the wood: trunk and the coconut cluster under the crown
  const woods = [palmTrunkGeometry(height, lean, x + z * 3)];
  const nutGeo = new THREE.SphereGeometry(0.18, 7, 6);
  nutGeo.deleteAttribute('uv');
  paintGeo(nutGeo, 0x5b4126);
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    const nut = nutGeo.clone();
    nut.applyMatrix4(new THREE.Matrix4().makeTranslation(
      topX + Math.cos(a) * 0.26, height - 0.5 - (i % 2) * 0.16, Math.sin(a) * 0.26,
    ));
    woods.push(nut);
  }
  nutGeo.dispose();
  const woodGeo = mergeGeometries(woods, false);
  for (const g of woods) g.dispose();
  if (woodGeo) {
    const wood = new THREE.Mesh(woodGeo, palmWoodMaterial());
    wood.position.set(x, 0, z);
    wood.rotation.y = yaw;
    wood.castShadow = true;
    wood.receiveShadow = true;
    root.add(wood);
  }

  // ---- the crown: eleven live fronds, four short upright ones and three dead
  const fronds = [];
  const crownY = height - 0.04;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2 + yaw * 0.7;
    const variant = i % 3;
    const s = (height / 5.2) * (2.3 + (i % 5) * 0.17);
    const tilt = 0.08 + (i % 3) * 0.13;
    const roll = ((i % 3) - 1) * 0.2;
    const frond = palmFrondGeometry(variant).clone();
    frond.scale(s, s, s);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, a, roll, 'YXZ'));
    m.setPosition(topX, crownY, 0);
    frond.applyMatrix4(m);
    fronds.push(frond);
  }
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + 0.4 + yaw * 0.7;
    const s = (height / 5.2) * 1.72;
    const frond = palmFrondGeometry(1).clone();
    frond.scale(s, s, s);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.4 - (i % 2) * 0.12, a, 0, 'YXZ'));
    m.setPosition(topX, crownY + 0.1, 0);
    frond.applyMatrix4(m);
    fronds.push(frond);
  }
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + 1.1 + yaw * 0.7;
    const s = (height / 5.2) * (1.55 + i * 0.1);
    const frond = palmFrondGeometry(i % 2, true).clone();
    frond.scale(s, s, s);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.15, a, 0, 'YXZ'));
    m.setPosition(topX, crownY - 0.12, 0);
    frond.applyMatrix4(m);
    fronds.push(frond);
  }
  const leafGeo = mergeGeometries(fronds, false);
  for (const g of fronds) g.dispose();
  if (leafGeo) {
    const leaves = new THREE.Mesh(leafGeo, palmLeafMaterial());
    leaves.position.set(x, 0, z);
    leaves.rotation.y = yaw;
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    root.add(leaves);
  }
}

/** Bunting: the cheapest way to make a flat deck look like a party. */
function bunting(root, from, to, sag = 1.2) {
  const g = new THREE.Group();
  const poles = [from, to];
  for (const p of poles) cylMesh(g, p.x, p.y / 2, p.z, 0.09, 0.12, p.y, 0xf7f3ea, 6);
  const cols = [0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6, 0xff9ac4];
  const at = (t) => ({
    x: from.x + (to.x - from.x) * t,
    z: from.z + (to.z - from.z) * t,
    y: from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * sag,
  });
  // the line, as a chain of short spans that follow the sag
  const n = 26;
  for (let i = 0; i < n; i += 1) {
    const a = at(i / n);
    const b = at((i + 1) / n);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 4), mat(0x3a3f45));
    seg.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    seg.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(dx / len, dy / len, dz / len),
    );
    g.add(seg);
    // a flag hanging off the middle of every span
    if (i % 2 === 0) {
      const p = at((i + 0.5) / n);
      const flag = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.58, 3), mat(cols[(i / 2) % cols.length], { side: THREE.DoubleSide }));
      flag.position.set(p.x, p.y - 0.3, p.z);
      flag.rotation.x = Math.PI;
      g.add(flag);
    }
  }
  root.add(g);
}

/** A cabana: a fabric roof on four posts with a curtain on the back. */
function cabana(root, x, z, color, rot = 0) {
  const g = new THREE.Group();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cylMesh(g, sx * 1.35, 1.2, sz * 1.15, 0.06, 0.06, 2.4, 0xf7f3ea, 5);
    }
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.1, 0.9, 4), mat(color, { side: THREE.DoubleSide }));
  roof.position.set(0, 2.75, 0);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);
  boxMesh(g, 0, 1.1, -1.1, 2.6, 2.2, 0.06, 0xf7f3ea, { shadow: false });
  boxMesh(g, 0, 0.34, 0, 2.6, 0.12, 2.0, 0xe9e2d2, { shadow: false });
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  root.add(g);
}

/** The wave machine at the far end of the wave pool: two big funnels in a shed. */
/** The white water on the face of each swell: crest bands that ride the wave
 *  machine's output, so the pool visibly rolls instead of just shimmering. */
function waveFoam(root, p) {
  const cz = (p.z0 + p.z1) / 2;
  const depth = p.z1 - p.z0 - 0.8;
  for (let i = 0; i < 5; i += 1) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, depth),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.62, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(p.x1, p.surface + 0.05, cz);
    mesh.visible = false;
    root.add(mesh);
    // the churned water behind the crest, wider and softer than the crest line
    const wash = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, depth * 0.98),
      new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.24, depthWrite: false }),
    );
    wash.rotation.x = -Math.PI / 2;
    wash.position.set(p.x1, p.surface + 0.04, cz);
    wash.visible = false;
    root.add(wash);
    waveCrests.push({ mesh, wash, y: p.surface, z: cz, x0: p.x0, x1: p.x1 });
  }
}

function waveMachine(root, p) {
  const g = new THREE.Group();
  const cx = p.x1 + 3.6;
  const cz = (p.z0 + p.z1) / 2;
  boxMesh(g, cx, 3.4, cz, 6.4, 6.8, p.z1 - p.z0 - 1, 0xdfe6ea);
  boxMesh(g, cx, 7.0, cz, 7.0, 0.4, p.z1 - p.z0 + 0.4, 0x37b6e8);
  // the two funnel mouths that push the waves
  for (const sz of [-1, 1]) {
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.7, 2.6, 12, 1, true), mat(0x8fd8e8, { side: THREE.DoubleSide }));
    funnel.rotation.z = Math.PI / 2;
    funnel.position.set(p.x1 + 0.5, 2.2, cz + sz * 4.2);
    g.add(funnel);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.12, 6, 14), mat(0xf7f3ea));
    ring.rotation.y = Math.PI / 2;
    ring.position.set(p.x1 + 0.55, 2.2, cz + sz * 4.2);
    g.add(ring);
  }
  // a big sign across the front
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0f5f78';
  c.fillRect(0, 0, 1024, 256);
  c.fillStyle = '#ffd75e';
  c.fillRect(12, 12, 1000, 232);
  c.fillStyle = '#0f5f78';
  c.font = '900 118px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('WAVE POOL', 512, 132);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(cx - 3.3, 5.4, cz);
  sign.rotation.y = -Math.PI / 2;
  g.add(sign);
  // the machine's front is the biggest wall on the pool and you stand in the
  // water looking straight at it, so it gets a painted sea rather than bare
  // render: a swell, a crest line and the company that runs the pumps
  const muralCanvas = document.createElement('canvas');
  muralCanvas.width = 1024;
  muralCanvas.height = 128;
  const m = muralCanvas.getContext('2d');
  const grad = m.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#8fe8f7');
  grad.addColorStop(0.55, '#2aa8c8');
  grad.addColorStop(1, '#0f5f78');
  m.fillStyle = grad;
  m.fillRect(0, 0, 1024, 128);
  m.fillStyle = '#f7f3ea';
  for (let i = 0; i < 8; i += 1) {
    const bx = i * 128 + 14;
    const by = 104 + (i % 2) * 12;
    m.beginPath();
    m.moveTo(bx, by);
    m.bezierCurveTo(bx + 30, by - 62, bx + 66, by - 58, bx + 96, by - 6);
    m.bezierCurveTo(bx + 62, by - 26, bx + 30, by - 20, bx, by);
    m.fill();
  }
  m.fillStyle = '#ffd75e';
  m.font = '900 40px sans-serif';
  m.textAlign = 'left';
  m.textBaseline = 'middle';
  m.fillText('SPLASH CITY WAVE CO.', 24, 30);
  const muralTex = new THREE.CanvasTexture(muralCanvas);
  muralTex.colorSpace = THREE.SRGBColorSpace;
  const mural = new THREE.Mesh(
    new THREE.PlaneGeometry(p.z1 - p.z0 - 2, 3.2),
    new THREE.MeshBasicMaterial({ map: muralTex }),
  );
  mural.position.set(cx - 3.21, 2.15, cz);
  mural.rotation.y = -Math.PI / 2;
  g.add(mural);
  // the plant's status lamps: a turning amber beacon on the roof and a pair of
  // swell lights over the funnels. They turn all day and strobe as the third,
  // big swell builds, so the pool reads as a machine that is actually running.
  boxMesh(g, cx, 7.24, cz, 0.6, 0.28, 0.6, 0x3a4048);
  cylMesh(g, cx, 7.9, cz, 0.07, 0.09, 1.35, 0x3a4048, 8);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffc65c });
  const beaconLamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 9), beaconMat);
  beaconLamp.position.set(cx, 8.42, cz);
  g.add(beaconLamp);
  const vane = boxMesh(g, cx, 8.42, cz, 0.72, 0.08, 0.08, 0xfff3c4, { shadow: false });
  waveLights.push({ lamp: beaconMat, vane, phase: 0 });
  // two swell lamps on the lip over the pool, so the strobe is seen from the water
  for (const sz of [-1, 1]) {
    boxMesh(g, p.x1 + 0.28, 7.08, cz + sz * 5.4, 0.3, 0.3, 0.36, 0x3a4048);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.19, 9, 7), bulbMat);
    bulb.position.set(p.x1 + 0.12, 7.08, cz + sz * 5.4);
    g.add(bulb);
    waveLights.push({ lamp: bulbMat, phase: sz > 0 ? 1.4 : 0 });
  }

  // the pump outlets at the waterline, under the mural
  for (let i = 0; i < 6; i += 1) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10), mat(0x9aa3aa));
    cap.rotation.z = Math.PI / 2;
    cap.position.set(cx - 3.28, 0.62, cz - 13.5 + i * 5.4);
    g.add(cap);
  }
  root.add(g);
}

/** The circulation: pale stone walkways linking the zones, edged in a darker
 *  curb so the park reads as designed rather than painted on. */
function paths(root) {
  const g = new THREE.Group();
  const walk = (x0, x1, z0, z1) => {
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const w = x1 - x0;
    const d = z1 - z0;
    const walkTex = makeSandTexture('#ded0b4');
    walkTex.repeat.set(Math.max(1, w / 4), Math.max(1, d / 4));
    const base = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshLambertMaterial({ map: walkTex, normalMap: relief(walkTex, 'walk'), normalScale: RELIEF }),
    );
    base.rotation.x = -Math.PI / 2;
    base.position.set(cx, 0.022, cz);
    g.add(base);
    // curbs on the two long sides
    const curbX = d > w;
    for (const s of [-1, 1]) {
      const curb = new THREE.Mesh(
        new THREE.PlaneGeometry(curbX ? w + 0.3 : 0.16, curbX ? 0.16 : d + 0.3),
        mat(0xb8a888),
      );
      curb.rotation.x = -Math.PI / 2;
      curb.position.set(cx + (curbX ? 0 : s * (w / 2)), 0.024, cz + (curbX ? s * (d / 2) : 0));
      g.add(curb);
    }
  };
  // the way in: the entrance gate to the sling bay, then the bay to the central
  // pool. The lane starts behind the sling, so the opening view is park.
  walk(-36, -22.5, -1.8, 1.8);
  walk(-18, 15.5, -1.8, 1.8);
  // the central pool's terraces, north and south, which are also the river's
  // west bank: each ends at a footbridge over the water
  walk(8, 47.4, 12.4, 15.4);
  walk(6.5, 46, -19.6, -16.6);
  walk(8, 47.4, 15.6, 19.2);
  // the lane along the outside of the main pool, up to the kraken landing
  walk(44.7, 47.4, 12, 24);
  walk(58.6, 63.6, 29.5, 38.6);
  // central promenade: food court, then the bridge east to the wave beach
  walk(62, 116, 2, 5.6);
  walk(115.5, 135.4, 5.6, 10.8);
  walk(119, 135.4, 7.2, 10.8);
  // the food court's back strip, where the river runs behind the stands
  walk(78, 114, 28.2, 30.6);
  // the slide yard's own promenade, along the river's north bank
  walk(60, 126, 35.4, 38.6);
  walk(64, 74, 31, 35.4);
  walk(114, 122, 31, 35.4);
  // the wave beach's deck: the approach outside the river's east bank, then the
  // two terraces either side of the pool
  walk(139.8, 143.5, -20.5, 20.5);
  walk(144, 182, 17.5, 21);
  walk(144, 182, -21, -17.5);
  // across to the bowl and the kiddie cove, and the river's south promenade
  walk(62, 99, -22, -18.4);
  walk(95.6, 99, -38, -19);
  walk(88, 116, -39.6, -36);
  walk(64, 126, -53.4, -50.6);
  walk(132.6, 135.2, -52, -34);
  g.traverse((o) => { o.receiveShadow = true; });
  root.add(g);
}

/** Planted beds and hedges: the green that stops a deck being a car park. */
function landscaped(root) {
  const g = new THREE.Group();
  const bed = (x, z, w, d) => {
    boxMesh(g, x, 0.16, z, w, 0.32, d, 0x6b5540, { shadow: false });
    boxMesh(g, x, 0.34, z, w - 0.2, 0.1, d - 0.2, 0x4f3f2e, { shadow: false });
    const nx = Math.max(1, Math.round(w / 2.2));
    const nz = Math.max(1, Math.round(d / 2.2));
    for (let i = 0; i < nx; i += 1) {
      for (let j = 0; j < nz; j += 1) {
        const px = x - w / 2 + (i + 0.5) * (w / nx);
        const pz = z - d / 2 + (j + 0.5) * (d / nz);
        const kind = (i * 3 + j) % 4;
        const color = [0x4f9e3a, 0x63b44a, 0xff6b4a, 0xffd75e][kind];
        const bush = new THREE.Mesh(new THREE.SphereGeometry(0.55 + (kind % 2) * 0.15, 7, 5), mat(color));
        bush.position.set(px, 0.6, pz);
        bush.scale.y = 0.75;
        bush.castShadow = true;
        g.add(bush);
      }
    }
  };
  // beds flanking the gate and the walkways
  bed(-14, 6.2, 9, 2.4);
  bed(-14, -6.2, 9, 2.4);
  bed(2, 22, 10, 2.6);
  bed(34, 22, 12, 2.6);
  bed(66, 10.4, 14, 2.6);
  bed(66, -27, 16, 2.6);
  bed(24, -24, 12, 2.6);
  bed(52, 40, 12, 2.6);
  bed(84, -46, 8, 2.4);
  // the river's banks, where a line of planting is what stops a waterway from
  // reading as a painted stripe
  bed(70, -52.4, 12, 1.8);
  bed(106, -52.4, 12, 1.8);
  bed(122, -51.6, 8, 1.8);
  bed(133.7, -16, 1.8, 12);
  bed(133.7, 4, 1.8, 10);
  // clipped hedge runs between the zones
  const hedge = (x0, x1, z0, z1, h = 1.1) => {
    boxMesh(g, (x0 + x1) / 2, h / 2, (z0 + z1) / 2, Math.max(0.5, x1 - x0), h, Math.max(0.5, z1 - z0), 0x3f8a34, { shadow: false });
    boxMesh(g, (x0 + x1) / 2, h - 0.08, (z0 + z1) / 2, Math.max(0.4, x1 - x0 - 0.3), 0.16, Math.max(0.4, z1 - z0 - 0.3), 0x4f9e3a, { shadow: false });
  };
  hedge(58, 62, 6, 18);
  hedge(72, 86, -45, -43.6);
  root.add(g);
}

/** A section gateway: two posts and a painted beam over the path, so crossing
 *  into a district reads as crossing into somewhere. The parks' signs do the
 *  naming; these do the arriving. */
function gateway(root, x, z, span, text, color, rot = 0) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    cylMesh(g, (s * span) / 2, 2.4, 0, 0.16, 0.2, 4.8, 0xf7f3ea, 8);
    boxMesh(g, (s * span) / 2, 0.24, 0, 0.52, 0.24, 0.52, 0xdfe6ea, { shadow: false });
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const c = canvas.getContext('2d');
  c.fillStyle = '#10222b';
  c.fillRect(0, 0, 1024, 160);
  c.fillStyle = `#${new THREE.Color(color).getHexString()}`;
  c.fillRect(8, 8, 1008, 144);
  c.fillStyle = '#10222b';
  c.font = '900 78px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, 512, 84);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(span + 0.8, (span + 0.8) * 0.156),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }),
  );
  board.position.y = 4.55;
  g.add(board);
  // the same words on the back, so the arch reads whichever way you cross it
  const back = board.clone();
  back.rotation.y = Math.PI;
  back.position.z = -0.03;
  g.add(back);
  boxMesh(g, 0, 4.92, 0, span + 1.0, 0.16, 0.14, 0xe8573f, { shadow: false });
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  root.add(g);
}

/** The wave beach's landmark: a striped beacon at the far end of the park. The
 *  wave machine already says what the place is; this is the thing you can see
 *  from the sling, so the far end reads as a destination and not an edge. */
function beacon(root) {
  const g = new THREE.Group();
  const bx = 184.5;
  const bz = 42;
  const bands = 6;
  const bottom = 1.2;
  const top = 23.0;
  const rBottom = 2.7;
  const rTop = 1.5;
  cylMesh(g, bx, 0.6, bz, 3.2, 3.4, 1.2, 0xdfe6ea, 14);
  for (let i = 0; i < bands; i += 1) {
    const y0 = bottom + ((top - bottom) * i) / bands;
    const y1 = bottom + ((top - bottom) * (i + 1)) / bands;
    const r0 = rBottom + ((rTop - rBottom) * i) / bands;
    const r1 = rBottom + ((rTop - rBottom) * (i + 1)) / bands;
    cylMesh(g, bx, (y0 + y1) / 2, bz, r1, r0, y1 - y0, i % 2 ? 0xe8573f : 0xf7f3ea, 14);
  }
  // the gallery, the lamp room and the roof
  cylMesh(g, bx, top + 0.2, bz, 2.35, 2.35, 0.4, 0x2c3b42, 16);
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    cylMesh(g, bx + Math.cos(a) * 2.2, top + 0.95, bz + Math.sin(a) * 2.2, 0.05, 0.05, 1.1, 0xf7f3ea, 4);
  }
  const ringRail = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.06, 5, 22), mat(0xf7f3ea));
  ringRail.rotation.x = Math.PI / 2;
  ringRail.position.set(bx, top + 1.5, bz);
  g.add(ringRail);
  cylMesh(g, bx, top + 1.85, bz, 1.5, 1.6, 0.5, 0xf7f3ea, 16);
  const lamp = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.35, 1.9, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff0b0 }),
  );
  lamp.position.set(bx, top + 3.05, bz);
  g.add(lamp);
  cylMesh(g, bx, top + 4.15, bz, 0.4, 1.05, 3.0, 0xf7f3ea, 14);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), mat(0xe8573f));
  finial.position.set(bx, top + 5.8, bz);
  g.add(finial);
  // a door and a painted board at the bottom, so it has a way in
  boxMesh(g, bx - 2.5, 1.1, bz, 0.16, 2.0, 1.0, 0x2c3b42, { shadow: false });
  g.position.set(0, 0, 0);
  root.add(g);
}

/** The beach club and the picnic lawn: the two quiet corners that stop the
 *  map reading as deck with rides dropped on it. */
function quietCorners(root) {
  const g = new THREE.Group();
  // The beach club sits on the wave beach, where a beach belongs: sand behind
  // the far pool's terrace, a net across it, cabanas down one side.
  const beachTex = makeSandTexture('#e6cf9e');
  beachTex.repeat.set(36 / 4, 17 / 4);
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 17),
    new THREE.MeshLambertMaterial({ map: beachTex, normalMap: relief(beachTex, 'beach'), normalScale: RELIEF }),
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(163, 0.026, 30.5);
  sand.receiveShadow = true;
  g.add(sand);
  // phase 5: the sand tapers across the bare triangle between the beach's east
  // edge and the lighthouse foot, so the corner does not stop at a hard line
  {
    const apronGeo = new THREE.BufferGeometry();
    apronGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      180.9, 0.028, 22.2,
      180.9, 0.028, 39.2,
      188.4, 0.028, 45.0,
    ]), 3));
    apronGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
      (180.9 - 145) / 36, (22.2 - 22) / 17,
      (180.9 - 145) / 36, (39.2 - 22) / 17,
      (188.4 - 145) / 36, (45.0 - 22) / 17,
    ]), 2));
    apronGeo.setIndex([0, 1, 2]);
    apronGeo.computeVertexNormals();
    const apron = new THREE.Mesh(apronGeo, sand.material);
    apron.receiveShadow = true;
    g.add(apron);
  }
  // rubbed-out drag marks, so the sand is not a flat rectangle of beige
  for (let i = 0; i < 9; i += 1) {
    const streak = new THREE.Mesh(new THREE.PlaneGeometry(9 + (i % 3) * 4, 0.5), mat(0xe6d5a6, { opacity: 0.7 }));
    streak.rotation.x = -Math.PI / 2;
    streak.rotation.z = 0.28;
    streak.position.set(150 + (i % 4) * 9, 0.03, 24 + Math.floor(i / 4) * 6);
    g.add(streak);
  }
  // volleyball net across the sand, posts and all
  for (const z of [24.4, 36.6]) cylMesh(g, 160, 1.3, z, 0.1, 0.12, 2.6, 0xf7f3ea, 6);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 1.2, 1, 1), mat(0xffffff, { opacity: 0.45 }));
  net.scale.set(1, 1, 11);
  net.rotation.y = Math.PI / 2;
  net.position.set(160, 2.2, 30.5);
  g.add(net);
  boxMesh(g, 160, 2.85, 30.5, 0.06, 0.12, 11.2, 0xf7f3ea, { shadow: false });
  // picnic lawn on the quiet west side
  const picnicTex = makeGrassTexture('#74c15a');
  picnicTex.repeat.set(26 / 12, 16 / 12);
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 16),
    new THREE.MeshLambertMaterial({ map: picnicTex, normalMap: relief(picnicTex, 'picnic', 1.8), normalScale: RELIEF }),
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(16, 0.026, 46);
  lawn.receiveShadow = true;
  g.add(lawn);
  for (let i = 0; i < 3; i += 1) {
    const px = 8 + i * 8;
    // table top on crossed legs, with two benches
    boxMesh(g, px, 0.74, 46, 2.0, 0.12, 1.0, 0xc79a63);
    boxMesh(g, px, 0.72, 44.9, 2.0, 0.1, 0.32, 0xb8874f, { shadow: false });
    boxMesh(g, px, 0.72, 47.1, 2.0, 0.1, 0.32, 0xb8874f, { shadow: false });
    for (const s of [-1, 1]) {
      boxMesh(g, px + s * 0.7, 0.36, 46, 0.16, 0.72, 1.3, 0x8a6a45, { shadow: false });
    }
    // a parasol for each
    cylMesh(g, px, 1.2, 46, 0.05, 0.05, 2.4, 0x8a6a45, 5);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.6, 8), mat([0xff6b4a, 0xffd75e, 0x37b6e8][i], { side: THREE.DoubleSide }));
    shade.position.set(px, 2.5, 46);
    shade.castShadow = true;
    g.add(shade);
  }
  root.add(g);
}

/** The swirl painted on the water inside the bowl: bands of foam that read as
 *  rotation when they scroll around the funnel. */
function makeSwirlTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const c = canvas.getContext('2d');
  c.fillStyle = '#8fd8ee';
  c.fillRect(0, 0, 256, 64);
  for (let line = 0; line < 7; line += 1) {
    c.strokeStyle = line % 2 ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.4)';
    c.lineWidth = line % 2 ? 4 : 2;
    c.beginPath();
    for (let x = 0; x <= 256; x += 4) {
      const y = 6 + line * 8 + Math.sin((x / 256) * Math.PI * 4 + line * 1.7) * 2.6;
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The toilet bowl, in the flesh: funnel, rim, swirling water and the throat
 *  down into the pool. */
function bowlVisual(root) {
  const g = new THREE.Group();
  swirlTexture = makeSwirlTexture();
  swirlTexture.repeat.set(3, 1);

  // the outside shell, so it reads as a bowl from the sling
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(BOWL.rim + 0.35, BOWL.neck + 0.15, BOWL.top - BOWL.base, 34, 1, true),
    mat(0xf2f7f8, { side: THREE.DoubleSide }),
  );
  shell.position.set(BOWL.x, (BOWL.top + BOWL.base) / 2, BOWL.z);
  shell.castShadow = true;
  shell.receiveShadow = true;
  g.add(shell);

  // the inside: the same funnel, lined with running water
  const inner = new THREE.Mesh(
    new THREE.CylinderGeometry(BOWL.rim - 0.05, BOWL.neck + 0.05, BOWL.top - BOWL.base - 0.2, 34, 1, true),
    new THREE.MeshLambertMaterial({
      map: swirlTexture,
      color: 0xdff6ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      emissive: 0x123a44,
    }),
  );
  inner.position.set(BOWL.x, (BOWL.top + BOWL.base) / 2, BOWL.z);
  g.add(inner);

  // rim lip
  const lip = new THREE.Mesh(new THREE.TorusGeometry(BOWL.rim + 0.18, 0.3, 8, 40), mat(0x37b6e8));
  lip.rotation.x = Math.PI / 2;
  lip.position.set(BOWL.x, BOWL.top + 0.05, BOWL.z);
  lip.castShadow = true;
  g.add(lip);

  // two sheets of water sitting in the funnel, spinning in tickFx
  for (let i = 0; i < 2; i += 1) {
    const r = BOWL.rim * (0.78 - i * 0.26);
    const sheet = new THREE.Mesh(
      new THREE.CircleGeometry(r, 30),
      new THREE.MeshLambertMaterial({
        map: swirlTexture,
        color: 0xbfefff,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(BOWL.x, bowlSurface(r) + 0.12, BOWL.z);
    swirlSheets.push(sheet);
    g.add(sheet);
  }

  // spray flung off the rim
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    const spray = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 1.1, 6, 1, true),
      mat(0xbfefff, { opacity: 0.45, side: THREE.DoubleSide }),
    );
    spray.position.set(BOWL.x + Math.cos(a) * (BOWL.rim - 0.4), BOWL.top + 0.5, BOWL.z + Math.sin(a) * (BOWL.rim - 0.4));
    g.add(spray);
  }

  // the throat: a tube from the bottom of the funnel into the catch pool
  const throat = new THREE.Mesh(
    new THREE.CylinderGeometry(BOWL.neck, BOWL.neck * 0.86, BOWL.base + 0.6, 22, 1, true),
    mat(0xdfeef5, { side: THREE.DoubleSide }),
  );
  throat.position.set(BOWL.x, (BOWL.base - 0.6) / 2 + 0.2, BOWL.z);
  g.add(throat);
  // and the water falling out of it
  const fall = new THREE.Mesh(
    new THREE.CylinderGeometry(BOWL.neck * 0.7, BOWL.neck * 0.5, BOWL.base, 16, 1, true),
    mat(0xbfefff, { opacity: 0.5, side: THREE.DoubleSide }),
  );
  fall.position.set(BOWL.x, BOWL.base / 2, BOWL.z);
  g.add(fall);

  root.add(g);
}

/** The funnel surface of the bowl at a given radius. */
function bowlSurface(r) {
  const t = Math.min(1, Math.max(0, (r - BOWL.neck) / (BOWL.rim - BOWL.neck)));
  return BOWL.base + (BOWL.top - BOWL.base) * t;
}

/** Lifeguard chairs: platform, seat, parasol and a board leaning on the legs. */
function lifeguardVisual(root, lg) {
  const g = new THREE.Group();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cylMesh(g, sx * 0.7, 1.05, sz * 0.7, 0.09, 0.1, 2.1, 0xdfe6ea, 6);
    }
  }
  boxMesh(g, 0, 2.2, 0, 1.8, 0.16, 1.8, 0xfff3b8);
  // the chair, facing `face`
  boxMesh(g, 0, 2.48, 0, 0.9, 0.12, 0.9, 0xffffff);
  boxMesh(g, 0, 2.86, -0.62, 0.9, 0.8, 0.12, 0xffffff);
  // parasol
  cylMesh(g, 0, 3.4, 0, 0.05, 0.05, 2.4, 0x8a6a45, 5);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(1.9, 0.7, 8), mat(0xff6b4a, { side: THREE.DoubleSide }));
  shade.position.set(0, 4.55, 0);
  shade.castShadow = true;
  g.add(shade);
  // rescue board
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.5, 0.1), mat(0xffd75e));
  board.position.set(1.0, 1.0, 0.4);
  board.rotation.z = 0.16;
  g.add(board);
  g.position.set(lg.x, 0, lg.z);
  g.rotation.y = lg.face;
  root.add(g);
}

/** The kiddie cove: fence, mushroom fountain, spouts and soft play. */
function coveVisual(root) {
  const g = new THREE.Group();
  // fence: posts and rails, leaving the gate open
  const post = (x, z) => cylMesh(g, x, 0.55, z, 0.08, 0.08, 1.1, 0x37b6e8, 5);
  const rail = (x0, x1, z0, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 4), mat(0x8fd8e8));
    m.position.set((x0 + x1) / 2, 0.95, (z0 + z1) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3((x1 - x0) / len, 0, (z1 - z0) / len));
    g.add(m);
  };
  const edges = [
    [COVE.x0, COVE.z1, COVE.gate.x - COVE.gate.half, COVE.z1],
    [COVE.gate.x + COVE.gate.half, COVE.z1, COVE.x1, COVE.z1],
    [COVE.x0, COVE.z0, COVE.x1, COVE.z0],
    [COVE.x0, COVE.z0, COVE.x0, COVE.z1],
    [COVE.x1, COVE.z0, COVE.x1, COVE.z1],
  ];
  for (const [x0, z0, x1, z1] of edges) {
    post(x0, z0);
    post(x1, z1);
    rail(x0, x1, z0, z1);
    const mid = (x0 + x1) / 2;
    // a couple of posts along the run so it does not sag visually
    post(mid, (z0 + z1) / 2);
  }
  // mushroom fountain
  cylMesh(g, 95.5, 0.9, -47.5, 0.45, 0.55, 1.8, 0x7df0c6, 10);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 0.9, 14), mat(0xff9ac4));
  cap.position.set(95.5, 2.0, -47.5);
  cap.castShadow = true;
  g.add(cap);
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2;
    const spout = cylMesh(g, 95.5 + Math.cos(a) * 1.6, 0.25, -47.5 + Math.sin(a) * 1.6, 0.12, 0.16, 0.5, 0xffd75e, 6);
    const jet = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 6), mat(0xbfefff, { opacity: 0.55 }));
    jet.position.set(spout.position.x, 0.95, spout.position.z);
    g.add(jet);
  }
  // soft play shapes in the shallow end
  for (let i = 0; i < 5; i += 1) {
    const shape = new THREE.Mesh(
      i % 2 ? new THREE.SphereGeometry(0.55, 8, 6) : new THREE.BoxGeometry(1.1, 1.1, 1.1),
      mat([0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6, 0xff9ac4][i]),
    );
    shape.position.set(97 + (i % 3) * 3.2, 0.42, -47 + Math.floor(i / 3) * 2.6);
    shape.castShadow = true;
    g.add(shape);
  }
  // little canopy over the mini slides
  boxMesh(g, 106.5, 3.4, -53.3, 8.4, 0.2, 3.2, 0xffd75e);
  for (const x of [102.8, 110.2]) {
    for (const z of [-54.6, -52.0]) cylMesh(g, x, 1.7, z, 0.08, 0.08, 3.4, 0xf7f3ea, 5);
  }
  root.add(g);
}

/** Painted deck graphics: big flat rings and arrows that read from the sling. */
function deckGraphics(root) {
  // Painted rings read the park from the air. None of them may sit over the
  // river: they are drawn on the deck plane, which is above the water line.
  const rings = [
    { x: 6, z: -22, r: 4.2, color: 0xffd75e },
    { x: 30, z: 18, r: 5.0, color: 0x37b6e8 },
    { x: 56, z: 10, r: 3.6, color: 0xff6b4a },
    { x: 78, z: -22, r: 4.4, color: 0x7df0c6 },
    { x: 116, z: -44, r: 3.4, color: 0xff9ac4 },
  ];
  for (const r of rings) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r.r * 0.82, r.r, 34), mat(r.color, { opacity: 0.5 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(r.x, 0.016, r.z);
    root.add(ring);
  }
  // a bright walkway stripe from the sling to the pool deck (it stops at the
  // water, or it would float over the pool)
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(34, 3.2), mat(0xffd75e, { opacity: 0.28 }));
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(-20, 0.014, 0);
  root.add(walk);
}

/** The pool deck band: a coloured edge around the water so the pools read from
 *  the air, plus depth markers on the coping. */
function poolBand(root, p, color) {
  const band = (x, z, w, d) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color, { opacity: 0.75 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.015, z);
    root.add(m);
  };
  const cx = (p.x0 + p.x1) / 2;
  const cz = (p.z0 + p.z1) / 2;
  band(cx, p.z0 - 1.4, p.x1 - p.x0 + 5.2, 1.6);
  band(cx, p.z1 + 1.4, p.x1 - p.x0 + 5.2, 1.6);
  band(p.x0 - 1.4, cz, 1.6, p.z1 - p.z0);
  band(p.x1 + 1.4, cz, 1.6, p.z1 - p.z0);
  // ladder rails at the near corner
  for (const sx of [-0.35, 0.35]) {
    cylMesh(root, p.x0 + 1.2 + sx, 0.55, p.z1 - 0.2, 0.05, 0.05, 1.1, 0xf7f3ea, 5);
  }
  boxMesh(root, p.x0 + 1.2, 0.62, p.z1 - 0.2, 0.9, 0.07, 0.07, 0xf7f3ea, { shadow: false });
}

/**
 * The finish every water surface shares: two ripple layers instead of one, and
 * a fresnel sheen. The second layer runs at another scale and drifts the other
 * way, so the two never line up and the surface stops looking like a printed
 * pattern. The fresnel term throws a pale sky colour over water seen edge-on and
 * leaves the water's own colour on water seen from above, which is the cheap
 * stand-in for a reflection: no second camera, no render target, one mix. A
 * phone gets the fresnel and the single ripple layer, saving one texture fetch
 * per water pixel.
 */
function shadeWater(material, { fresnel = 0.46, sky = [0.58, 0.82, 1.0], ripple = 0.55 } = {}) {
  const second = !parkMobile;
  const drift = { value: new THREE.Vector2(0, 0) };
  waterDrifts.push(drift);
  const skyV = `vec3(${sky.map((v) => v.toFixed(3)).join(', ')})`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterDrift = drift;
    shader.fragmentShader = `uniform vec2 uWaterDrift;\n${shader.fragmentShader}`;
    if (second) {
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        [
          'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
          `mapN += ( texture2D( normalMap, vNormalMapUv * 2.15 + uWaterDrift ).xyz * 2.0 - 1.0 ) * ${ripple.toFixed(2)};`,
          'mapN = normalize( mapN );',
        ].join('\n'),
      );
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      [
        'float waterFres = pow( 1.0 - clamp( abs( dot( normalize( vViewPosition ), normal ) ), 0.0, 1.0 ), 3.0 );',
        `outgoingLight = mix( outgoingLight, ${skyV}, waterFres * ${fresnel.toFixed(2)} );`,
        '#include <opaque_fragment>',
      ].join('\n'),
    );
  };
  // two materials that ask for the same finish share one compiled program
  material.customProgramCacheKey = () => `water|${second ? 1 : 0}|${fresnel}|${sky.join(',')}`;
  return material;
}

/** The water's own texture: soft caustic blotches that scroll, so the surface
 *  reads as moving even before a wave lifts it. */
function makeWaterTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#d8f2ff';
  c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 26; i += 1) {
    const x = (i * 37) % 128;
    const y = (i * 53) % 128;
    const r = 11 + ((i * 7) % 14);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A tiling ripple normal map. The pools move their vertices every frame, but
 *  their normals stay flat, so the sun slides over them like a sheet of glass.
 *  This gives the surface the fine ripple shading that makes water read as
 *  water, and it costs one extra texture instead of a normal rebuild per pool. */
let waterNormalBase = null;
function makeWaterNormalTexture() {
  // The ripple pattern is the same every time. Build it once, then hand each
  // water surface a clone with its own tiling: the clones share the generated
  // image, so the three sheets cost one canvas instead of three full passes.
  if (waterNormalBase) {
    const copy = waterNormalBase.clone();
    copy.needsUpdate = true;
    return copy;
  }
  const S = 160;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  // A sum of plane waves with integer wave vectors: the pattern tiles seamlessly
  // and, unlike one sine, no single direction wins — so the surface reads as
  // chop rather than as stripes.
  const WAVES = [
    [2, 1, 0.62, 0.0], [1, -3, 0.46, 1.7], [4, 2, 0.3, 0.9],
    [3, -5, 0.22, 4.2], [-2, 4, 0.18, 2.6], [5, 3, 0.12, 5.4],
  ];
  const height = (u, v) => {
    let h = 0;
    for (const [kx, ky, amp, ph] of WAVES) h += amp * Math.sin((u * kx + v * ky) * Math.PI * 2 + ph);
    return h;
  };
  const e = 1 / S;
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const u = x / S;
      const v = y / S;
      const du = (height(u + e, v) - height(u - e, v)) / (2 * e);
      const dv = (height(u, v + e) - height(u, v - e)) / (2 * e);
      const nx = -du * 0.028;
      const ny = -dv * 0.028;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * S + x) * 4;
      img.data[i] = Math.round((nx / l * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((ny / l * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  waterNormalBase = tex;
  return tex;
}

/** Foam: the white lace that collects where water meets the coping. */
function makeFoamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 96; i += 1) {
    const x = (i * 61) % 128;
    const y = (i * 37) % 128;
    const r = 2 + ((i * 13) % 7);
    c.fillStyle = `rgba(255,255,255,${0.22 + ((i * 7) % 5) * 0.11})`;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 14; i += 1) {
    c.fillStyle = 'rgba(255,255,255,0.32)';
    c.fillRect((i * 23) % 128, (i * 41) % 128, 18 + (i % 3) * 10, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Caustics: the bright web of light a rippling surface throws onto the pool
 * floor. It is drawn as the thin bright lines where a sum of waves crosses
 * zero, which is what makes a tiled floor under water read as lit water rather
 * than as a blue slab. One small tiling texture, added over the tiles.
 */
let causticCanvas = null;
function makeCausticTexture() {
  const S = 128;
  // the pixels are the same for every pool: paint them once, then wrap each
  // pool in its own texture so each one can scroll at its own offset
  if (!causticCanvas) {
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const c = canvas.getContext('2d');
    const img = c.createImageData(S, S);
    const WAVES = [
      [2, 1, 1.0, 0.0], [1, -3, 0.8, 1.7], [4, 2, 0.55, 0.9],
      [3, -5, 0.4, 4.2], [-2, 4, 0.34, 2.6],
    ];
    const height = (u, v) => {
      let h = 0;
      for (const [kx, ky, amp, ph] of WAVES) h += amp * Math.sin((u * kx + v * ky) * Math.PI * 2 + ph);
      return h;
    };
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const h = height(x / S, y / S);
        // a narrow bright ridge wherever the surface height crosses its mean
        const line = Math.pow(Math.max(0, 1 - Math.abs(h) * 0.85), 7);
        const i = (y * S + x) * 4;
        img.data[i] = 210 + Math.round(line * 45);
        img.data[i + 1] = 240 + Math.round(line * 15);
        img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(Math.min(255, line * 235));
      }
    }
    c.putImageData(img, 0, 0);
    causticCanvas = canvas;
  }
  const tex = new THREE.CanvasTexture(causticCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A band of drifting foam inside each pool's edge: one mesh, four strips. */
function foamFrame(parent, p) {
  const x0 = p.x0 + 0.5;
  const x1 = p.x1 - 0.5;
  const z0 = p.z0 + 0.5;
  const z1 = p.z1 - 0.5;
  const b = Math.min(1.0, Math.max(0.4, Math.min(x1 - x0, z1 - z0) * 0.16));
  const pos = [];
  const uvs = [];
  const idx = [];
  const quad = (ax, az, bx, bz) => {
    const i = pos.length / 3;
    pos.push(ax, 0, az, bx, 0, az, bx, 0, bz, ax, 0, bz);
    const u = Math.max(1, Math.hypot(bx - ax, bz - az) / 3);
    uvs.push(0, 0, u, 0, u, 1, 0, 1);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  quad(x0, z0, x1, z0 + b);
  quad(x1, z1, x0, z1 - b);
  quad(x0, z0 + b, x0 + b, z1 - b);
  quad(x1, z1 - b, x1 - b, z0 + b);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  const tex = makeFoamTexture();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  mesh.position.y = p.surface + 0.02;
  mesh.renderOrder = 1;
  parent.add(mesh);
  return { mesh, tex };
}

/**
 * The bright line right at the coping: a thin, fast-drifting band of foam that
 * sits between the wide lace and the tiles. It is what makes the water's edge
 * read as a waterline instead of a painted border.
 */
function foamRim(parent, p) {
  const b = 0.34;
  const x0 = p.x0 + 0.12;
  const x1 = p.x1 - 0.12;
  const z0 = p.z0 + 0.12;
  const z1 = p.z1 - 0.12;
  const pos = [];
  const uvs = [];
  const idx = [];
  const quad = (ax, az, bx, bz) => {
    const i = pos.length / 3;
    pos.push(ax, 0, az, bx, 0, az, bx, 0, bz, ax, 0, bz);
    const u = Math.max(1, Math.hypot(bx - ax, bz - az) / 2.4);
    uvs.push(0, 0, u, 0, u, 1, 0, 1);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  quad(x0, z0, x1, z0 + b);
  quad(x1, z1, x0, z1 - b);
  quad(x0, z0 + b, x0 + b, z1 - b);
  quad(x1, z1 - b, x1 - b, z0 + b);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  const tex = makeFoamTexture();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  mesh.position.y = p.surface + 0.035;
  mesh.renderOrder = 2;
  parent.add(mesh);
  return { mesh, tex };
}

/**
 * The splash a body leaves when it breaks a pool's surface: a ring of foam that
 * spreads and fades. The rings are built once and reused, so a launch that ends
 * in the water costs no allocation.
 */
function splashFoamRig(root) {
  const tex = makeFoamTexture();
  for (let i = 0; i < 10; i += 1) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 1.0, 26),
      new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 3;
    root.add(mesh);
    splashFoam.push({ mesh, life: 0, size: 1 });
  }
}

/** Break the surface at a point: the next free ring takes it. */
function spawnSplashFoam(x, z, surface, size = 1) {
  let slot = null;
  for (const s of splashFoam) {
    if (s.life <= 0) { slot = s; break; }
  }
  if (!slot) slot = splashFoam[0];
  if (!slot) return;
  slot.life = 1;
  slot.size = Math.max(0.6, Math.min(2.6, size));
  slot.mesh.position.set(x, surface + 0.06, z);
  slot.mesh.scale.setScalar(slot.size * 0.7);
  slot.mesh.material.opacity = 0.85;
  slot.mesh.visible = true;
}

/** A soft V-shaped wake texture: two foam arms opening behind the swimmer. */
function makeWakeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, 128, 128);
  c.lineCap = 'round';
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < 3; k += 1) {
      c.strokeStyle = `rgba(255,255,255,${0.34 - k * 0.08})`;
      c.lineWidth = 7 - k * 1.6;
      c.beginPath();
      c.moveTo(64, 18 + k * 9);
      c.quadraticCurveTo(64 + side * (18 + k * 5), 58, 64 + side * (44 + k * 4), 112);
      c.stroke();
    }
  }
  for (let i = 0; i < 18; i += 1) {
    c.fillStyle = `rgba(255,255,255,${0.12 + (i % 3) * 0.05})`;
    c.beginPath();
    c.arc(64 + Math.sin(i * 2.1) * 34, 28 + (i * 17) % 84, 2 + (i % 3), 0, Math.PI * 2);
    c.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** One mesh, eight quads, one draw call: the wake pool. */
function wakeRig(parent) {
  wakeSlots.length = 0;
  const COUNT = 8;
  for (let i = 0; i < COUNT; i += 1) {
    wakeSlots.push({ life: 0, x: 0, z: 0, y: 0, vx: 0, vz: 1, size: 1 });
  }
  const pos = new Float32Array(COUNT * 4 * 3);
  const col = new Float32Array(COUNT * 4 * 4);
  const uv = new Float32Array(COUNT * 4 * 2);
  const idx = new Uint16Array(COUNT * 6);
  for (let i = 0; i < COUNT; i += 1) {
    const v = i * 4;
    uv[v * 2] = 0; uv[v * 2 + 1] = 0;
    uv[(v + 1) * 2] = 1; uv[(v + 1) * 2 + 1] = 0;
    uv[(v + 2) * 2] = 1; uv[(v + 2) * 2 + 1] = 1;
    uv[(v + 3) * 2] = 0; uv[(v + 3) * 2 + 1] = 1;
    const o = i * 6;
    idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2;
    idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
    for (let k = 0; k < 4; k += 1) pos[(v + k) * 3 + 1] = -100;
  }
  wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  wakeGeo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  wakeGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  wakeGeo.setIndex(new THREE.BufferAttribute(idx, 1));
  wakeTex = makeWakeTexture();
  const mat = new THREE.MeshBasicMaterial({
    map: wakeTex,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  wakeMesh = new THREE.Mesh(wakeGeo, mat);
  wakeMesh.frustumCulled = false;
  wakeMesh.renderOrder = 3;
  parent.add(wakeMesh);
  wakeCooldown = 0;
  wakeDirty = false;
}

/** Leave a wake behind a body moving through water. Throttled so a fast
 *  swimmer lays a trail instead of filling every slot in one frame. */
function spawnWake(x, z, surface, vx, vz, speed, dt) {
  if (!wakeMesh || wakeSlots.length === 0) return;
  wakeCooldown -= dt;
  if (wakeCooldown > 0) return;
  const sp = Math.hypot(vx, vz);
  if (sp < 0.25) return;
  wakeCooldown = 0.09;
  let slot = wakeSlots.find((s) => s.life <= 0);
  if (!slot) {
    slot = wakeSlots.reduce((a, b) => (a.life < b.life ? a : b), wakeSlots[0]);
  }
  slot.life = 1;
  slot.x = x;
  slot.z = z;
  slot.y = surface + 0.055;
  slot.vx = vx / sp;
  slot.vz = vz / sp;
  slot.size = Math.max(0.7, Math.min(1.9, 0.65 + speed * 0.11));
  wakeDirty = true;
}

/** One pool's surface: a segmented sheet that ripples in tickFx, plus the
 *  painted band and lane line that make the pool legible from the sling. */
function waterPlane(parent, p) {
  const w = p.x1 - p.x0;
  const d = p.z1 - p.z0;
  const segX = Math.max(4, Math.round(w / (2.2 / waterDetail)));
  const segZ = Math.max(4, Math.round(d / (2.2 / waterDetail)));
  const g = new THREE.PlaneGeometry(w, d, segX, segZ);
  // A depth gradient: darker over the middle of a basin, paler where the water
  // shallows at the coping. Without it every pool is one flat sheet of blue no
  // matter how deep the hole under it is.
  {
    const px = g.attributes.position;
    const col = new Float32Array(px.count * 3);
    const halfW = Math.max(0.5, w / 2);
    const halfD = Math.max(0.5, d / 2);
    for (let i = 0; i < px.count; i += 1) {
      const edge = Math.max(Math.min(1, Math.abs(px.getX(i)) / halfW), Math.min(1, Math.abs(px.getY(i)) / halfD));
      // the shelf at the coping is pale and green, the middle of the basin is
      // deeper blue: the same water, read as depth. The old ramp ran the other
      // way, and every pool read darker at its rim than in its middle.
      const shelf = Math.pow(1 - edge, 1.6);
      // Phase 13: a stronger depth ramp. Centre water reads deeper and bluer,
      // the coping shelf reads pale aqua, so depth is clear even from the sling.
      const deep = Math.min(1, (p.surface - p.floor) / 3);
      const centre = 1.0 - deep * 0.2;
      col[i * 3] = THREE.MathUtils.lerp(0.68 * centre, 1.07, shelf);
      col[i * 3 + 1] = THREE.MathUtils.lerp(0.9 * centre, 1.08, shelf);
      col[i * 3 + 2] = THREE.MathUtils.lerp(1.05, 1.02, shelf);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const tex = makeWaterTexture();
  tex.repeat.set(Math.max(1, w / 10), Math.max(1, d / 10));
  // deeper water reads darker and greener: the same tint over more of it
  const deep = Math.min(1, (p.surface - p.floor) / 3);
  // a phong surface under the key light: the sun lays a specular streak across
  // the pool instead of an even wash, which is the closest cheap stand-in for
  // a reflection the low-poly park can carry
  const nrm = makeWaterNormalTexture();
  // a repeat of about 2.5 m: the ripples read as chop on the water rather than
  // as one big pattern laid over the whole basin
  nrm.repeat.set(Math.max(1, w / 2.5), Math.max(1, d / 2.5));
  const m = shadeWater(new THREE.MeshPhongMaterial({
    color: p.tint ?? 0x17a0cc,
    map: tex,
    vertexColors: true,
    normalMap: nrm,
    normalScale: new THREE.Vector2(0.85, 0.85),
    transparent: true,
    opacity: 0.44 + deep * 0.12,
    emissive: 0x062b36,
    specular: 0xc8ecff,
    // a broad highlight instead of a pin-point: the sun lies across the pool as
    // a sheen, which is what actually reads as water at this scale
    shininess: 64 + deep * 28,
  }), { fresnel: 0.38, sky: [0.56, 0.80, 1.0], ripple: 0.45 });
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((p.x0 + p.x1) / 2, p.surface, (p.z0 + p.z1) / 2);
  mesh.receiveShadow = false;
  parent.add(mesh);
  const foam = foamFrame(parent, p);
  const rim = foamRim(parent, p);
  // the light web on the tiles under the water, so the basin has a floor you can
  // see through the surface instead of a flat blue hole. Phase 28: that web is
  // an additive transparent pass beneath a transparent sheet; on a phone it is
  // the largest avoidable water overdraw, so the basin keeps its depth ramp and
  // surface texture and skips the separate floor-light mesh.
  let caustic = null;
  if (!parkMobile) {
    caustic = makeCausticTexture();
    // a wider repeat: the light web on the tiles used to line up into a grid that
    // read as bathroom tiling rather than as sunlight through moving water
    caustic.repeat.set(Math.max(1, w / 9), Math.max(1, d / 9));
    const floorLight = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.max(0.5, w - 0.3), Math.max(0.5, d - 0.3)),
      new THREE.MeshBasicMaterial({
        map: caustic,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    floorLight.rotation.x = -Math.PI / 2;
    floorLight.position.set((p.x0 + p.x1) / 2, p.floor + 0.04, (p.z0 + p.z1) / 2);
    parent.add(floorLight);
  }
  waterSurfaces.push({
    id: p.id,
    cx: (p.x0 + p.x1) / 2,
    cz: (p.z0 + p.z1) / 2,
    mesh,
    geo: g,
    base: Float32Array.from(g.attributes.position.array),
    tex,
    nrm,
    foam,
    rim,
    caustic,
    surface: p.surface,
    amp: p.wave ?? 0.045,
    phase: (p.x0 + p.z1) * 0.11,
  });
  return mesh;
}

function makeFlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, 64, 64);
  // the sheet of water itself. The texture used to be transparent apart from a
  // few white streaks, so every flume looked dry: this is the water the streaks
  // ride in.
  const body = c.createLinearGradient(0, 0, 64, 0);
  body.addColorStop(0, 'rgba(86,196,232,0.7)');
  body.addColorStop(0.5, 'rgba(132,224,249,0.92)');
  body.addColorStop(1, 'rgba(86,196,232,0.7)');
  c.fillStyle = body;
  c.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 4; i += 1) {
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.fillRect(8 + i * 15, 0, 4, 64);
    c.fillStyle = 'rgba(255,255,255,0.26)';
    c.fillRect(2 + i * 15, 0, 3, 64);
  }
  // a little foam chop across the run so the streaks are not a barcode
  for (let i = 0; i < 26; i += 1) {
    c.fillStyle = `rgba(255,255,255,${0.18 + ((i * 5) % 4) * 0.1})`;
    c.fillRect((i * 13) % 64, (i * 21) % 64, 6 + (i % 4) * 3, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The water running down one flume: a ribbon of scrolling streaks laid on the
 *  chute floor, plus foam where the ride starts and where it dumps out. */
function flumeWater(root, chute) {
  const pts = chute.ride.pts;
  const tans = chute.ride.tans;
  const R = chute.width / 2;
  const closed = chute.kind === 'tube';
  const dep = closed ? R : chute.kind === 'racer' ? R * 0.5 : R * 0.95;
  // the sheet fills most of the trough and curves up its sides, instead of a
  // flat ribbon laid down the middle like a painted stripe
  const phiMax = 1.02;
  const ACROSS = 10;

  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const right = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const pos = [];
  const uvs = [];
  const idx = [];
  let cum = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const t = tans[i];
    dir.set(t.x, t.y, t.z).normalize();
    right.crossVectors(up, dir);
    if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
    right.normalize();
    nrm.crossVectors(right, dir).normalize();
    if (nrm.y < 0) nrm.negate();
    if (i > 0) {
      const q = pts[i - 1];
      cum += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    }
    for (let k = 0; k <= ACROSS; k += 1) {
      const phi = (k / ACROSS - 0.5) * 2 * phiMax;
      const x = Math.sin(phi) * R * 0.96;
      const y = dep * (1 - Math.cos(phi)) + 0.022;
      pos.push(
        p.x + right.x * x + nrm.x * y,
        p.y + right.y * x + nrm.y * y,
        p.z + right.z * x + nrm.z * y,
      );
      uvs.push(k / ACROSS, cum / 4.5);
    }
    if (i > 0) {
      const ring = ACROSS + 1;
      const a0 = (i - 1) * ring;
      const b0 = i * ring;
      for (let k = 0; k < ACROSS; k += 1) {
        idx.push(a0 + k, a0 + k + 1, b0 + k, a0 + k + 1, b0 + k + 1, b0 + k);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  // Phase 5: every flume shares one water material, one normal map and one
  // foam material. mergeStaticTree then folds all 22 water ribbons and all 44
  // foam discs into two draw calls instead of 66.
  if (!flumeMat) {
    const flowNrm = makeWaterNormalTexture();
    flowNrm.repeat.set(2, 1);
    flumeMat = shadeWater(new THREE.MeshPhongMaterial({
      map: flowTexture,
      color: 0x66d0ee,
      normalMap: flowNrm,
      normalScale: new THREE.Vector2(0.35, 0.35),
      emissive: 0x11566b,
      specular: 0xbfe9fb,
      shininess: 62,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    }), { fresnel: 0.34, sky: [0.62, 0.86, 1.0], ripple: 0.4 });
  }
  const mesh = new THREE.Mesh(geo, flumeMat);
  mesh.renderOrder = 2;
  root.add(mesh);

  // foam where the ride starts and where it dumps out: the lace texture rather
  // than a flat disc, which read as a pale lozenge lying on the slide
  if (!flumeFoamTex) flumeFoamTex = makeFoamTexture();
  if (!flumeFoamMat) {
    flumeFoamMat = new THREE.MeshBasicMaterial({
      map: flumeFoamTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      color: 0xffffff,
    });
  }
  const foam = (p, r) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 16), flumeFoamMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(p.x, p.y + 0.06, p.z);
    m.renderOrder = 3;
    root.add(m);
  };
  foam(pts[0], chute.width * 0.36);
  foam(pts[pts.length - 1], chute.width * 0.44);
}

function chuteVisual(root, chute) {
  const g = new THREE.Group();
  const pts = chute.ride.pts;
  const tans = chute.ride.tans;
  const R = chute.width / 2;
  const closed = chute.kind === 'tube';
  // A real slide is a shell, not a plank: the cross-section is swept along the
  // ride curve, so an open run is a smooth half-pipe and a tube is a closed
  // round tube. The old build stood a flat box on every segment and read as a
  // staircase of boards.
  const depth = closed ? 0 : chute.kind === 'racer' ? R * 0.5 : R * 0.95;
  const across = closed ? 26 : 18;
  const ring = closed ? across : across + 1;

  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const right = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const frames = [];
  for (let i = 0; i < pts.length; i += 1) {
    const t = tans[i];
    dir.set(t.x, t.y, t.z).normalize();
    right.crossVectors(up, dir);
    if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
    right.normalize();
    nrm.crossVectors(right, dir).normalize();
    if (nrm.y < 0) nrm.negate();
    frames.push({ p: pts[i], r: right.clone(), n: nrm.clone() });
  }

  const pos = [];
  const idx = [];
  const rimA = [];
  const rimB = [];
  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i];
    for (let k = 0; k < ring; k += 1) {
      // phi runs around the tube, or across the half-pipe from lip to lip
      const phi = closed ? (k / across) * Math.PI * 2 : (k / across - 0.5) * Math.PI;
      const x = Math.sin(phi) * R;
      const y = closed ? R * (1 - Math.cos(phi)) : depth * (1 - Math.cos(phi));
      const vx = f.p.x + f.r.x * x + f.n.x * y;
      const vy = f.p.y + f.r.y * x + f.n.y * y;
      const vz = f.p.z + f.r.z * x + f.n.z * y;
      pos.push(vx, vy, vz);
      if (!closed && k === 0) rimA.push(new THREE.Vector3(vx, vy, vz));
      if (!closed && k === ring - 1) rimB.push(new THREE.Vector3(vx, vy, vz));
    }
  }
  for (let i = 0; i < frames.length - 1; i += 1) {
    for (let k = 0; k < (closed ? ring : ring - 1); k += 1) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      const c = a + ring;
      const d = b + ring;
      idx.push(a, b, c, b, d, c);
    }
  }
  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shellGeo.setIndex(idx);
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(
    shellGeo,
    new THREE.MeshLambertMaterial({ color: chute.color, side: THREE.DoubleSide }),
  );
  shell.castShadow = true;
  shell.receiveShadow = true;
  g.add(shell);

  // a white rail along each lip of an open run: the thing that reads as a slide
  // from across the park
  if (!closed && rimA.length > 2) {
    for (const rim of [rimA, rimB]) {
      const curve = new THREE.CatmullRomCurve3(rim);
      const rail = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(12, rim.length * 2), 0.075, 8, false),
        mat(0xf7f3ea),
      );
      rail.castShadow = true;
      g.add(rail);
    }
  }

  // support posts down to the deck: one every few metres, not a scaffold
  for (let i = 6; i < frames.length; i += 14) {
    const f = frames[i];
    if (f.p.y < 1.9) continue;
    const post = cylMesh(g, f.p.x, f.p.y / 2, f.p.z, 0.11, 0.14, f.p.y, 0xe9e2d2, 6);
    post.castShadow = false;
  }

  root.add(g);
  return g;
}

/** What sits on the counter: the appliance and the food that sells it. */
function kioskCounter(g, k) {
  const top = 1.16;
  const z = k.z - k.d / 2 + 0.58;
  const w = k.w * 0.56;
  const metal = 0xcfd6dc;
  const piece = (x, y, zz, sx, sy, sz, color) => boxMesh(g, x, y, zz, sx, sy, sz, color);
  const blob = (x, y, zz, r, color, squash = 1) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 7), mat(color));
    m.position.set(x, y, zz);
    m.scale.y = squash;
    m.castShadow = true;
    g.add(m);
  };
  const bar = (x, y, zz, r, len, color) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat(color));
    m.rotation.z = Math.PI / 2;
    m.position.set(x, y, zz);
    g.add(m);
  };
  switch (k.kind) {
    case 'hotdogs': {
      piece(k.x, top + 0.08, z, w, 0.16, 0.44, metal);
      for (let i = 0; i < 5; i += 1) bar(k.x, top + 0.18, z - 0.15 + i * 0.075, 0.032, w - 0.1, 0xb0b8c0);
      for (const dx of [-0.42, 0.34]) bar(k.x + dx, top + 0.23, z - 0.08, 0.042, 0.32, 0xc0503a);
      piece(k.x + k.w * 0.31, top + 0.07, z + 0.05, 0.1, 0.14, 0.1, 0xffd75e);
      break;
    }
    case 'burgers': {
      piece(k.x, top + 0.05, z, w, 0.1, 0.42, 0x4a4f56);
      for (const dx of [-0.34, 0, 0.34]) piece(k.x + dx, top + 0.12, z, 0.24, 0.05, 0.24, 0x5a3b22);
      for (let i = 0; i < 3; i += 1) blob(k.x + k.w * 0.3, top + 0.1 + i * 0.08, z + 0.04, 0.12, 0xe0a35c, 0.6);
      break;
    }
    case 'fries': {
      piece(k.x, top + 0.04, z, w, 0.08, 0.38, metal);
      for (const dx of [-0.36, 0.36]) {
        piece(k.x + dx, top + 0.19, z, 0.32, 0.26, 0.28, 0xe8573f);
        for (let i = 0; i < 4; i += 1) piece(k.x + dx - 0.09 + i * 0.06, top + 0.35, z, 0.028, 0.16, 0.028, 0xffd75e);
      }
      break;
    }
    case 'pizza': {
      piece(k.x, top + 0.24, z + 0.06, w * 0.86, 0.48, 0.46, 0x6b4a30);
      piece(k.x, top + 0.24, z - 0.18, w * 0.66, 0.34, 0.05, 0x2a2019);
      for (const dx of [-0.3, 0.26]) {
        const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 3), mat(0xe8b46a));
        slice.position.set(k.x + dx, top + 0.06, z + 0.16);
        slice.rotation.y = 0.4;
        g.add(slice);
      }
      break;
    }
    case 'icecream': {
      piece(k.x, top + 0.08, z, w, 0.16, 0.42, 0xe8eef4);
      for (let i = 0; i < 3; i += 1) {
        piece(k.x - 0.4 + i * 0.4, top + 0.2, z, 0.32, 0.12, 0.34, 0xcfd6dc);
        blob(k.x - 0.4 + i * 0.4, top + 0.25, z, 0.13, [0xfff1e0, 0xff9ac4, 0x8a5a2b][i], 0.5);
      }
      for (let i = 0; i < 3; i += 1) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), mat(0xd8a05a));
        cone.position.set(k.x + k.w * 0.33, top + 0.26 + i * 0.02, z - 0.1 + i * 0.09);
        g.add(cone);
      }
      break;
    }
    case 'slushie': {
      piece(k.x, top + 0.06, z, w, 0.12, 0.4, 0xdfe6ea);
      for (const [dx, color] of [[-0.32, 0x4bc4ff], [0.32, 0xff5a7a]]) {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(0xdfefff, { opacity: 0.45 }));
        dome.position.set(k.x + dx, top + 0.34, z);
        g.add(dome);
        blob(k.x + dx, top + 0.28, z, 0.15, color, 0.7);
      }
      piece(k.x, top + 0.14, z, w * 0.9, 0.1, 0.14, 0xf7f3ea);
      break;
    }
    case 'soda': {
      piece(k.x, top + 0.05, z, w, 0.1, 0.36, 0x2f4f72);
      piece(k.x, top + 0.3, z, w * 0.9, 0.4, 0.22, 0x8fb6ff);
      for (let i = 0; i < 4; i += 1) {
        const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.12, 6), mat(0xdfe6ea));
        noz.position.set(k.x - 0.36 + i * 0.24, top + 0.08, z + 0.12);
        g.add(noz);
      }
      for (let i = 0; i < 3; i += 1) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.038, 0.16, 8), mat([0xf7f3ea, 0xe8573f, 0x37b6e8][i]));
        cup.position.set(k.x - 0.3 + i * 0.3, top + 0.16, z - 0.18);
        g.add(cup);
      }
      break;
    }
    case 'popcorn': {
      piece(k.x, top + 0.05, z, w * 0.9, 0.1, 0.4, 0xe8573f);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.5, 0.36), mat(0xdfefff, { opacity: 0.35 }));
      glass.position.set(k.x, top + 0.35, z);
      g.add(glass);
      for (let i = 0; i < 10; i += 1) {
        blob(k.x - 0.28 + (i % 5) * 0.14, top + 0.2 + Math.floor(i / 5) * 0.14, z - 0.06 + (i % 2) * 0.1, 0.055, 0xffe9a8);
      }
      for (let i = 0; i < 2; i += 1) piece(k.x + k.w * 0.32, top + 0.18 + i * 0.02, z, 0.14, 0.22, 0.14, 0xf7f3ea);
      break;
    }
    case 'candy': {
      piece(k.x, top + 0.05, z, w, 0.1, 0.4, 0xf7f3ea);
      const jars = [0xff6fa8, 0xffd75e, 0x7df0c6, 0x9b7ad8];
      jars.forEach((color, i) => {
        const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 10), mat(0xdfefff, { opacity: 0.4 }));
        jar.position.set(k.x - 0.42 + i * 0.28, top + 0.24, z);
        g.add(jar);
        blob(k.x - 0.42 + i * 0.28, top + 0.18, z, 0.09, color, 0.9);
      });
      break;
    }
    default: {
      // nachos
      piece(k.x, top + 0.06, z, w, 0.12, 0.42, 0xffa53c);
      for (let i = 0; i < 8; i += 1) {
        piece(k.x - 0.32 + (i % 4) * 0.2, top + 0.16, z - 0.1 + Math.floor(i / 4) * 0.18, 0.14, 0.05, 0.12, 0xf0b84a);
      }
      piece(k.x + w * 0.42, top + 0.2, z, 0.16, 0.28, 0.16, 0xcfd6dc);
      break;
    }
  }
}

/** The board by the counter: every stand's prices, painted on a real menu. */
function kioskMenu(g, k) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 512, 320);
  c.fillStyle = `#${new THREE.Color(k.trim).getHexString()}`;
  c.fillRect(6, 6, 500, 58);
  c.fillStyle = '#0d1418';
  c.font = '900 38px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(k.sign, 256, 36);
  c.fillStyle = '#fff6e2';
  c.fillRect(6, 64, 500, 250);
  (k.menu || []).forEach(([item, price], i) => {
    const y = 104 + i * 64;
    c.font = '700 30px sans-serif';
    c.fillStyle = '#2a2f36';
    c.textAlign = 'left';
    c.fillText(item, 26, y);
    c.fillStyle = '#c0392b';
    c.textAlign = 'right';
    c.fillText(`$${price}`, 486, y);
    c.fillStyle = '#d8d2c4';
    c.fillRect(26, y + 26, 460, 3);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  // inside the booth, on the back wall, so it reads over the counter instead of
  // hanging in the customer's face
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(k.w * 0.82, k.w * 0.44),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }),
  );
  board.position.set(k.x, 2.2, k.z + 0.42);
  board.rotation.y = Math.PI;
  g.add(board);
}

function kioskVisual(root, k) {
  const g = new THREE.Group();
  const front = k.z - k.d / 2;
  boxMesh(g, k.x, 1.55, k.z + k.d / 2 - 0.12, k.w, 3.1, 0.24, k.wall);
  boxMesh(g, k.x - k.w / 2 + 0.12, 1.55, k.z, 0.24, 3.1, k.d, k.wall);
  boxMesh(g, k.x + k.w / 2 - 0.12, 1.55, k.z + 0.2, 0.24, 3.1, k.d - 0.4, k.wall);
  boxMesh(g, k.x, 1.05, front + 0.22, k.w, 0.18, 0.68, k.trim);
  boxMesh(g, k.x, 1.05, front + 0.55, k.w, 0.9, 0.1, 0xf7f3ea, { opacity: 1 });
  boxMesh(g, k.x, 3.2, k.z, k.w + 0.6, 0.32, k.d + 0.8, k.trim);
  // striped awning over the counter
  const stripes = Math.max(4, Math.round(k.w / 0.7));
  for (let i = 0; i < stripes; i += 1) {
    const sx = k.x - k.w / 2 + (i + 0.5) * (k.w / stripes);
    boxMesh(g, sx, 2.72, front - 0.55, k.w / stripes, 0.12, 1.2, i % 2 ? k.trim : 0xf7f3ea, { shadow: false });
  }
  // the sign over the counter, with the name on it
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 512, 128);
  c.fillStyle = `#${new THREE.Color(k.trim).getHexString()}`;
  c.fillRect(8, 8, 496, 112);
  c.fillStyle = '#0d1418';
  c.font = '900 62px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(k.sign, 256, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(k.w * 0.82, k.w * 0.2), new THREE.MeshBasicMaterial({ map: tex }));
  // the name sits on the roof band; the menu hangs under the awning where a
  // customer actually reads it
  sign.position.set(k.x, 3.36, front - 0.12);
  sign.rotation.y = Math.PI;
  g.add(sign);
  kioskMenu(g, k);
  kioskCounter(g, k);
  root.add(g);
}

/** The slide's name, hung on the front of its tower: readable from the sling. */
function slideBanner(root, t, label) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 512, 128);
  c.fillStyle = `#${new THREE.Color(t.accent).getHexString()}`;
  c.fillRect(8, 8, 496, 112);
  c.fillStyle = '#0d1418';
  c.font = '900 74px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, 256, 70);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(t.halfW * 1.9, t.halfW * 0.46),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  sign.position.set(t.x, t.deck + 1.75, t.z - t.halfD - 0.1);
  sign.rotation.y = Math.PI;
  root.add(sign);
}

/**
 * Where the flumes leave a tower deck. The colliders and the deck you can see
 * both read this, so the opening in the deck is the mouth you slide through
 * rather than a plank lying on the planks.
 */
function towerExits(t) {
  const out = [];
  for (const c of CHUTES) {
    if (!c.from || c.from.id !== t.id) continue;
    const pts = c.ride ? c.ride.pts : c.points;
    const p0 = pts[0];
    const p1 = pts[1] || p0;
    const ux = p1.x - p0.x;
    const uz = p1.z - p0.z;
    const d = Math.hypot(ux, uz) || 1;
    const width = c.width || 2.4;
    out.push({
      x: p0.x, z: p0.z,
      dx: p0.x - t.x, dz: p0.z - t.z,
      ux: ux / d, uz: uz / d,
      width,
      // a narrow shoulder either side of the trough: the opening hugs the flume
      half: width * 0.5 + 0.18,
    });
  }
  return out;
}

/** The rail spans on one side of a deck, opened where a flume leaves over it. */
function deckRailSpans(exits, along, axis) {
  let spans = [[-along, along]];
  for (const e of exits) {
    const across = axis === 'x' ? e.dz : e.dx;
    const alongDir = axis === 'x' ? e.dx : e.dz;
    if (Math.abs(across) <= Math.abs(alongDir) * 0.6) continue;
    spans = cutSpan(spans, Math.max(-along, Math.min(along, alongDir)), e.width * 0.5 + 0.55);
  }
  return spans;
}

/**
 * The deck: laid as boards, with the floor cut away where every flume leaves.
 * The opening runs out to the deck edge the flume drops over, so from below the
 * trough comes out of a notch in the platform instead of out of a solid slab,
 * and from the platform it is a hole with a painted rim you go down.
 */
function towerDeck(g, t, exits) {
  const x0 = t.x - t.halfW;
  const x1 = t.x + t.halfW;
  const z0 = t.z - t.halfD;
  const z1 = t.z + t.halfD;
  const y = t.deck - 0.2;

  // one opening per cluster of mouths: three flumes on one deck get one bank
  const holes = [];
  for (const e of exits) {
    const h = { x0: e.x - e.half, x1: e.x + e.half, z0: e.z - e.half, z1: e.z + e.half };
    // cut out to the edge the flume actually leaves over
    if (Math.abs(e.ux) > 0.3) {
      if (e.ux > 0) h.x1 = x1; else h.x0 = x0;
    }
    if (Math.abs(e.uz) > 0.3) {
      if (e.uz > 0) h.z1 = z1; else h.z0 = z0;
    }
    h.x0 = Math.max(x0, Math.min(h.x0, x1 - 0.45));
    h.x1 = Math.min(x1, Math.max(h.x1, h.x0 + 0.45));
    h.z0 = Math.max(z0, Math.min(h.z0, z1 - 0.45));
    h.z1 = Math.min(z1, Math.max(h.z1, h.z0 + 0.45));
    const hit = holes.find((o) => !(h.x0 > o.x1 + 0.2 || h.x1 < o.x0 - 0.2 || h.z0 > o.z1 + 0.2 || h.z1 < o.z0 - 0.2));
    if (hit) {
      hit.x0 = Math.min(hit.x0, h.x0);
      hit.x1 = Math.max(hit.x1, h.x1);
      hit.z0 = Math.min(hit.z0, h.z0);
      hit.z1 = Math.max(hit.z1, h.z1);
    } else holes.push(h);
  }

  const step = 0.8;
  const nx = Math.max(1, Math.round((x1 - x0) / step));
  const nz = Math.max(1, Math.round((z1 - z0) / step));
  const bw = (x1 - x0) / nx;
  const bd = (z1 - z0) / nz;
  for (let ix = 0; ix < nx; ix += 1) {
    for (let iz = 0; iz < nz; iz += 1) {
      const bx0 = x0 + ix * bw;
      const bz0 = z0 + iz * bd;
      const bx1 = bx0 + bw;
      const bz1 = bz0 + bd;
      if (holes.some((h) => bx1 > h.x0 && bx0 < h.x1 && bz1 > h.z0 && bz0 < h.z1)) continue;
      // two tones of board so the deck reads as decking, not one painted slab
      boxMesh(g, (bx0 + bx1) / 2, y, (bz0 + bz1) / 2, bw - 0.04, 0.4, bd - 0.04, ix % 2 ? 0xe9e2d2 : 0xe3dbc9);
    }
  }

  // the rim, on the sides of the opening that are still deck
  for (const h of holes) {
    const cx = (h.x0 + h.x1) / 2;
    const cz = (h.z0 + h.z1) / 2;
    const w = h.x1 - h.x0;
    const d = h.z1 - h.z0;
    if (h.z0 > z0 + 0.06) boxMesh(g, cx, t.deck + 0.05, h.z0, w + 0.22, 0.16, 0.13, t.accent);
    if (h.z1 < z1 - 0.06) boxMesh(g, cx, t.deck + 0.05, h.z1, w + 0.22, 0.16, 0.13, t.accent);
    if (h.x0 > x0 + 0.06) boxMesh(g, h.x0, t.deck + 0.05, cz, 0.13, 0.16, d + 0.22, t.accent);
    if (h.x1 < x1 - 0.06) boxMesh(g, h.x1, t.deck + 0.05, cz, 0.13, 0.16, d + 0.22, t.accent);
  }
}

function towerVisual(root, t) {
  const g = new THREE.Group();
  // legs
  const legOff = t.halfW - 0.4;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      boxMesh(g, t.x + sx * legOff, t.deck / 2, t.z + sz * legOff, 0.5, t.deck, 0.5, 0xdfe6ea);
    }
  }
  // the deck, with an opening over every flume mouth in it
  const exits = towerExits(t);
  towerDeck(g, t, exits);
  // rails, open where a flume leaves the deck: the same gaps the colliders use
  for (const sz of [-1, 1]) {
    for (const [a, b] of deckRailSpans(exits, t.halfW, 'x')) {
      boxMesh(g, t.x + (a + b) / 2, t.deck + 0.55, t.z + sz * (t.halfD - 0.12), b - a, 1.1, 0.18, t.accent);
    }
  }
  for (const sx of [-1, 1]) {
    for (const [a, b] of deckRailSpans(exits, t.halfD, 'z')) {
      boxMesh(g, t.x + sx * (t.halfW - 0.12), t.deck + 0.55, t.z + (a + b) / 2, 0.18, 1.1, b - a, t.accent);
    }
  }
  // canopy
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cylMesh(g, t.x + sx * (t.halfW - 0.5), (t.deck + t.roof) / 2, t.z + sz * (t.halfD - 0.5), 0.1, 0.1, t.roof - t.deck, 0xf7f3ea, 6);
    }
  }
  boxMesh(g, t.x, t.roof, t.z, (t.halfW + 0.5) * 2, 0.34, (t.halfD + 0.5) * 2, t.accent);
  // a cone hat: the tallest thing in the park, so the sling can see it
  const hat = new THREE.Mesh(new THREE.ConeGeometry(t.halfW * 1.1, 3.4, 8), mat(t.accent));
  hat.position.set(t.x, t.roof + 1.85, t.z);
  hat.castShadow = true;
  g.add(hat);
  // flag
  cylMesh(g, t.x, t.roof + 4.2, t.z, 0.05, 0.05, 2.4, 0xf7f3ea, 5);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.8), mat(0xffd75e, { side: THREE.DoubleSide }));
  flag.position.set(t.x + 0.78, t.roof + 4.9, t.z);
  g.add(flag);
  root.add(g);
}

function deckDecor(root) {
  // paving joints: a handful of long, thin strips, cheap and effective. Each one
  // is broken where the river crosses it, so no pale line runs over the water.
  const jointMat = mat(0xbdb5a6, { opacity: 0.75 });
  const lineZ = (z) => {
    let from = -38;
    for (const [a, b2] of riverSpansInBand(z - 0.12, z + 0.12, 0.12)) {
      if (a > from) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(a - from, 0.08), jointMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set((from + a) / 2, 0.012, z);
        root.add(m);
      }
      from = Math.max(from, b2);
    }
    if (from < 140) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(140 - from, 0.08), jointMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((from + 140) / 2, 0.012, z);
      root.add(m);
    }
  };
  const lineX = (x) => {
    let from = -60;
    for (const [a, b2] of riverSpansInColumn(x - 0.12, x + 0.12, 0.12)) {
      if (a > from) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.08, a - from), jointMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, 0.012, (from + a) / 2);
        root.add(m);
      }
      from = Math.max(from, b2);
    }
    if (from < 40) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 40 - from), jointMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.012, (from + 40) / 2);
      root.add(m);
    }
  };
  for (let z = -56; z <= 40; z += 8) lineZ(z);
  for (let x = -36; x <= 140; x += 8) lineX(x);
  // the big painted circle under the sling: the park's logo on the deck
  const ring = new THREE.Mesh(new THREE.RingGeometry(5.2, 5.7, 40), mat(0xffd75e, { opacity: 0.55 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(-10.5, 0.02, 0);
  root.add(ring);
}

/** The splash pad: a painted mat of fountains on the children's side of the
 *  park, next door to the play area and the paddling pond. It is laid out from
 *  one centre point, so the whole pad can be moved as a unit. */
function splashPad(root) {
  const g = new THREE.Group();
  const P = { x: 124, z: 12 };
  // the padded play surface, edged in white so it does not read as a pool
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(17, 15), mat(0x2fb7a8));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(P.x, 0.03, P.z);
  g.add(pad);
  for (const [dx, dz, w, d] of [[0, 7.7, 17.4, 0.4], [0, -7.7, 17.4, 0.4], [8.7, 0, 0.4, 15.4], [-8.7, 0, 0.4, 15.4]]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(0xf7f3ea));
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(P.x + dx, 0.032, P.z + dz);
    g.add(edge);
  }
  for (let i = 0; i < 9; i += 1) {
    const x = P.x - 6.5 + (i % 3) * 5.6;
    const z = P.z - 5.5 + Math.floor(i / 3) * 5.2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 16), mat(i % 2 ? 0x7df0c6 : 0x8fd8e8, { opacity: 0.9 }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, 0.04, z);
    g.add(disc);
  }
  // the jets themselves: a nozzle and a cone of water
  for (const j of JETS) {
    cylMesh(g, j.x, 0.18, j.z, 0.34, 0.42, 0.36, 0xdfe6ea, 10);
    const spray = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 2.4, 8, 1, true),
      mat(0xbfefff, { opacity: 0.45, side: THREE.DoubleSide }),
    );
    spray.position.set(j.x, 1.45, j.z);
    spray.userData.jet = true;
    g.add(spray);
  }
  // the giant bucket on its frame
  const bx = P.x + 6.5;
  const bz = P.z + 4.5;
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.1, 2.0, 14, 1, true), mat(0x37b6e8, { side: THREE.DoubleSide }));
  bucket.position.set(bx, 4.3, bz);
  bucket.rotation.z = 0.22;
  bucket.castShadow = true;
  g.add(bucket);
  for (const sx of [-1, 1]) {
    boxMesh(g, bx + sx * 2.1, 2.4, bz, 0.18, 4.8, 0.18, 0xdfe6ea);
  }
  boxMesh(g, bx, 4.9, bz, 4.6, 0.2, 0.5, 0xdfe6ea);
  root.add(g);
}

/** The children's water play area: a painted pad of pipes, sprinklers,
 *  cannons, a tipping bucket and an arch of falling water, with a little slide
 *  tower and a paddling pond at the west end. */
function playArea(root) {
  const g = new THREE.Group();
  const paint = [0xffd75e, 0xff9ac4, 0x7df0c6, 0x37b6e8];

  /** A straight run of pipe between two points. */
  const tube = (x1, y1, z1, x2, y2, z2, r, color) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz) || 0.01;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat(color));
    m.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
    m.castShadow = true;
    g.add(m);
    return m;
  };

  // ---- the padded floor: two colour-blocked mats, edged in white ----
  const pads = [
          { x: 120.8, z: -2.0, w: 22.4, d: 8.0, c: 0x35c2c8 },
    { x: 122, z: -9.8, w: 20, d: 6.6, c: 0x2fb7a8 },
  ];
  for (const p of pads) {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.d), mat(p.c));
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(p.x, 0.03, p.z);
    g.add(pad);
    for (const [dx, dz, ew, ed] of [[0, p.d / 2, p.w, 0.34], [0, -p.d / 2, p.w, 0.34], [p.w / 2, 0, 0.34, p.d], [-p.w / 2, 0, 0.34, p.d]]) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(ew, ed), mat(0xf7f3ea));
      e.rotation.x = -Math.PI / 2;
      e.position.set(p.x + dx, 0.035, p.z + dz);
      g.add(e);
    }
  }
  // painted puddles and flowers: not one square metre of plain deck
  for (let i = 0; i < 16; i += 1) {
    const x = 110.2 + (i % 8) * 2.72;
    const z = -12.7 + Math.floor(i / 8) * 12.2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.05, 14), mat(paint[i % paint.length], { opacity: 0.85 }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, 0.042, z);
    g.add(disc);
  }

  // ---- the pipe run along the back wall: four colours, valves, risers ----
  const pipeCols = [0xe8573f, 0xffd75e, 0x37b6e8, 0x7df0c6];
  for (let i = 0; i < 4; i += 1) {
    const y = 0.9 + i * 0.52;
    tube(110.4, y, -14.6, 131.2, y, -14.6, 0.2, pipeCols[i]);
    for (let j = 0; j < 5; j += 1) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 8), mat(0xdfe6ea));
      f.rotation.z = Math.PI / 2;
      f.position.set(112.0 + j * 4.6, y, -14.6);
      g.add(f);
    }
    // the valve a small person can stand on tiptoe and turn
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.08, 5, 12), mat(0xf7f3ea));
    wheel.position.set(113.6, y, -14.1);
    g.add(wheel);
  }
  // elbows: the header turns down the end wall and feeds the pad
  tube(131.2, 2.46, -14.6, 131.2, 2.46, -13.2, 0.2, pipeCols[3]);
  tube(131.2, 0.9, -14.6, 131.2, 0.9, -13.2, 0.2, pipeCols[0]);
  tube(110.4, 0.9, -14.6, 110.4, 2.8, -14.6, 0.2, pipeCols[2]);
  tube(108.6, 2.8, -14.6, 110.4, 2.8, -14.6, 0.2, pipeCols[2]);

  // ---- sprinklers: a post, a four-armed head, a ring of spray ----
  for (const s of PLAY.sprinklers) {
    tube(s.x, 0, s.z, s.x, s.height, s.z, 0.14, 0xdfe6ea);
    const arm = new THREE.Group();
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.14), mat(s.color));
      bar.position.set(Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8);
      bar.rotation.y = -a;
      bar.castShadow = true;
      arm.add(bar);
      const noz = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.44, 5), mat(0xbfefff, { opacity: 0.8 }));
      noz.position.set(Math.cos(a) * 1.56, -0.18, Math.sin(a) * 1.56);
      noz.rotation.z = Math.PI;
      arm.add(noz);
    }
    arm.position.set(s.x, s.height, s.z);
    g.add(arm);
    sprinklerArms.push({ mesh: arm, cfg: s });
    const ring = new THREE.Mesh(new THREE.RingGeometry(s.r - 0.55, s.r, 28), mat(0xbfefff, { opacity: 0.18 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(s.x, 0.05, s.z);
    g.add(ring);
  }

  // ---- water cannons on swivels: barrel, muzzle, seat ----
  for (const c of PLAY.cannons) {
    tube(c.x, 0, c.z, c.x, 1.05, c.z, 0.18, 0xdfe6ea);
    const yaw = new THREE.Group();
    yaw.position.set(c.x, 1.15, c.z);
    yaw.rotation.y = Math.PI / 2 - c.yaw;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 1.1, 10, 1, true), mat(c.color));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.2, 0.35);
    barrel.castShadow = true;
    yaw.add(barrel);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mat(0xf7f3ea));
    cap.position.set(0, 0.2, 0.92);
    yaw.add(cap);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.5), mat(0x2fb7a8));
    seat.position.set(0, -0.52, -0.32);
    yaw.add(seat);
    g.add(yaw);
    cannonBarrels.push({ mesh: barrel, cfg: c, base: 0.35, yaw });
  }

  // ---- the tipping bucket: legs, beam, drum, load, pour ----
  const bk = PLAY.bucket;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) tube(bk.x + sx * 2.3, 0, bk.z + sz * 2.3, bk.x + sx * 2.3, bk.top, bk.z + sz * 2.3, 0.13, 0xdfe6ea);
    tube(bk.x + sx * 2.3, bk.top, bk.z - 2.3, bk.x + sx * 2.3, bk.top, bk.z + 2.3, 0.13, 0xdfe6ea);
    tube(bk.x + sx * 2.3, 1.9, bk.z, bk.x + sx * 2.3, 1.9, bk.z + 2.3, 0.09, 0xffd75e);
  }
  tube(bk.x - 2.3, bk.top, bk.z, bk.x + 2.3, bk.top, bk.z, 0.13, 0xdfe6ea);

  const pivot = new THREE.Group();
  pivot.position.set(bk.x, bk.top, bk.z);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.28, 2.1, 16, 1, true), mat(0x37b6e8, { side: THREE.DoubleSide }));
  drum.position.y = -1.05;
  drum.castShadow = true;
  pivot.add(drum);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.12, 6, 18), mat(0xffd75e));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.02;
  pivot.add(rim);
  const load = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 0.14, 14), mat(0xbfefff, { opacity: 0.78 }));
  load.position.y = -0.3;
  pivot.add(load);
  g.add(pivot);
  const pour = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 2.3, bk.top, 14, 1, true),
    mat(0xbfefff, { opacity: 0.32, side: THREE.DoubleSide }),
  );
  pour.position.set(bk.x + 1.35, bk.top / 2, bk.z);
  pour.visible = false;
  g.add(pour);
  bucketRig = { pivot, water: load, pour, waterBase: -0.3 };

  // ---- the water arch over the pad's north entrance ----
  const a = PLAY.arch;
  for (const sx of [-1, 1]) {
    tube(a.x + sx * (a.w / 2), 0, a.z, a.x + sx * (a.w / 2), a.h, a.z, 0.19, 0x7df0c6);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mat(0xffd75e));
    finial.position.set(a.x + sx * (a.w / 2), a.h + 0.22, a.z);
    g.add(finial);
  }
  tube(a.x - a.w / 2, a.h, a.z, a.x - 0.95, a.h + 0.75, a.z, 0.19, 0x7df0c6);
  tube(a.x - 0.95, a.h + 0.75, a.z, a.x + 0.95, a.h + 0.75, a.z, 0.19, 0x7df0c6);
  tube(a.x + 0.95, a.h + 0.75, a.z, a.x + a.w / 2, a.h, a.z, 0.19, 0x7df0c6);
  const curtain = new THREE.Mesh(
    new THREE.PlaneGeometry(a.w - 0.7, a.h - 0.15),
    mat(0xbfefff, { opacity: 0.3, side: THREE.DoubleSide }),
  );
  curtain.position.set(a.x, (a.h - 0.15) / 2, a.z);
  g.add(curtain);
  archSpray = curtain;

  // ---- the mushroom fountain by the paddling pond ----
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.78, 1.8, 10), mat(0xf7f3ea));
  stem.position.set(104.4, 0.9, 1.0);
  g.add(stem);
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(1.75, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    mat(0xe8573f, { side: THREE.DoubleSide }),
  );
  cap.position.set(104.4, 2.0, 1.0);
  cap.castShadow = true;
  g.add(cap);
  for (let i = 0; i < 9; i += 1) {
    const ang = (i / 9) * Math.PI * 2;
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 7, 5), mat(0xf7f3ea));
    spot.position.set(104.4 + Math.cos(ang) * 1.36, 2.42, 1.0 + Math.sin(ang) * 1.36);
    g.add(spot);
  }
  const spill = new THREE.Mesh(
    new THREE.CylinderGeometry(1.82, 2.1, 0.9, 16, 1, true),
    mat(0xbfefff, { opacity: 0.3, side: THREE.DoubleSide }),
  );
  spill.position.set(104.4, 1.4, 1.0);
  g.add(spill);

  // ---- a rubber duck the size of a ride, because it is a landmark ----
  const duck = new THREE.Group();
  duck.position.set(110.4, 0, 1.6);
  duck.rotation.y = -0.5;
  const body = new THREE.Mesh(new THREE.SphereGeometry(1.05, 12, 9), mat(0xffd75e));
  body.scale.set(1.3, 0.95, 1.05);
  body.position.y = 1.05;
  body.castShadow = true;
  duck.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 9), mat(0xffd75e));
  head.position.set(0.7, 2.0, 0);
  head.castShadow = true;
  duck.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.56, 8), mat(0xff9a3c));
  beak.position.set(1.3, 1.96, 0);
  beak.rotation.z = -Math.PI / 2;
  duck.add(beak);
  for (const sz of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), mat(0x1c2b33));
    eye.position.set(0.94, 2.16, sz * 0.34);
    duck.add(eye);
  }
  g.add(duck);

  // ---- flower sprinklers dotted along the edges ----
  for (let i = 0; i < 7; i += 1) {
    const x = 110.0 + i * 3.2;
    const z = i % 2 ? 2.7 : -13.9;
    tube(x, 0, z, x, 0.85, z, 0.07, 0x7df0c6);
    for (let k = 0; k < 5; k += 1) {
      const ang = (k / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.24, 6, 5), mat(paint[(i + k) % paint.length]));
      petal.scale.set(1, 0.45, 0.75);
      petal.position.set(x + Math.cos(ang) * 0.28, 0.9, z + Math.sin(ang) * 0.28);
      g.add(petal);
    }
    const mid = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), mat(0xf7f3ea));
    mid.position.set(x, 0.98, z);
    g.add(mid);
  }

  bunting(g, { x: 110.4, y: 4.8, z: -14.2 }, { x: 131.2, y: 4.8, z: -14.2 }, 1.0);
  root.add(g);
}

/** The sling bay: a paved apron around the launcher, a painted throw lane,
 *  rope rails at the back and a board that lists what is in reach and which
 *  way to pull. Nothing solid sits within ten metres of the pouch. */
function launcherPlaza(root) {
  const g = new THREE.Group();
  const o = CONFIG_LAUNCH_ORIGIN;

  // the apron: warmer paving than the pool deck, so the bay reads as one place.
  // It is the surface the sling looks straight down on, so it carries the same
  // paving grain as the rest of the park instead of one flat colour.
  const apronTex = makeSandTexture('#d8c49a');
  apronTex.repeat.set(21 / 4, 27 / 4);
  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(21, 27),
    new THREE.MeshLambertMaterial({ map: apronTex, normalMap: relief(apronTex, 'apron'), normalScale: RELIEF }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(o.x - 1.5, 0.024, 0);
  pad.receiveShadow = true;
  g.add(pad);
  const edge = new THREE.Mesh(new THREE.RingGeometry(9.4, 10.2, 40), mat(0xd6c39a, { opacity: 0.9 }));
  edge.rotation.x = -Math.PI / 2;
  edge.position.set(o.x, 0.03, 0);
  g.add(edge);

  // the throw lane: painted stripes running out toward the park
  for (let i = 0; i < 9; i += 1) {
    const x = o.x + 5.4 + i * 2.3;
    for (const sz of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.28), mat(0xffd75e, { opacity: 0.85 }));
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(x, 0.032, sz * 1.1);
      g.add(stripe);
    }
  }
  for (const sz of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.PlaneGeometry(20.4, 0.16), mat(0xf7f3ea, { opacity: 0.7 }));
    rail.rotation.x = -Math.PI / 2;
    rail.position.set(o.x + 10.2, 0.033, sz * 2.5);
    g.add(rail);
  }

  // rope rails around the standing area, open toward the lane
  // the rail runs around the back of the bay only: the front is the throw lane
  const posts = [];
  for (let a = 124; a <= 236; a += 18.6) {
    const rad = (a * Math.PI) / 180;
    posts.push({ x: o.x + Math.cos(rad) * 9.6, z: Math.sin(rad) * 9.6 });
  }
  posts.forEach((p, i) => {
    cylMesh(g, p.x, 0.48, p.z, 0.055, 0.07, 0.96, 0xf7f3ea, 6);
    const next = posts[i + 1];
    if (!next) return;
    const dx = next.x - p.x;
    const dz = next.z - p.z;
    const len = Math.hypot(dx, dz);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 5), mat(0xe8573f));
    rope.rotation.z = Math.PI / 2;
    rope.rotation.y = -Math.atan2(dz, dx);
    rope.position.set((p.x + next.x) / 2, 0.78, (p.z + next.z) / 2);
    g.add(rope);
  });

  // the board behind the pouch: what to aim at, how far, which way
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 400;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 640, 400);
  c.fillStyle = '#fff6e2';
  c.fillRect(8, 8, 624, 384);
  c.fillStyle = '#0d1418';
  c.fillRect(8, 8, 624, 66);
  c.fillStyle = '#ffd75e';
  c.font = '900 40px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('SLING BAY', 320, 42);
  // the aim fan: the launcher's real envelope, with the water drawn in it
  const cx = 320;
  const cy = 348;
  const R = 190;
  const range = CONFIG_LAUNCH_YAW;
  c.strokeStyle = '#c9bda6';
  c.lineWidth = 2;
  for (const a of [-range, range]) {
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R);
    c.stroke();
  }
  const targets = [
    { name: 'MAIN POOL', x: 30, z: -2 },
    { name: 'KIDS COVE', x: 100, z: -45 },
    { name: 'KRAKEN SLIDE', x: 51, z: 32 },
    { name: 'FOOD COURT', x: 96, z: 12 },
    { name: 'DEEP END', x: 19, z: -36 },
    { name: 'WAVE BEACH', x: 150, z: 0 },
  ];
  c.font = '700 19px sans-serif';
  for (const t of targets) {
    const dx = t.x - o.x;
    const dz = t.z - o.z;
    const dist = Math.hypot(dx, dz);
    const yaw = Math.atan2(dz, dx);
    const reach = Math.min(1, dist / 95);
    const px = cx + Math.sin(yaw) * R * reach;
    const py = cy - Math.cos(yaw) * R * reach;
    c.fillStyle = '#c0392b';
    c.beginPath();
    c.arc(px, py, 4, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#2a2f36';
    c.textAlign = yaw > 0.12 ? 'left' : yaw < -0.12 ? 'right' : 'center';
    const tx = px + Math.sin(yaw) * 12;
    const ty = py - Math.cos(yaw) * 12 - 4;
    c.fillText(`${t.name} ${Math.round(dist)} m`, tx, ty);
  }
  c.textAlign = 'center';
  c.fillStyle = '#7a7468';
  c.font = '700 18px sans-serif';
  c.fillText('PULL BACK TO LOAD  •  AIM WITH THE ARC', 320, 378);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 2.9),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }),
  );
  board.position.set(o.x - 7.6, 2.3, 0);
  board.rotation.y = Math.PI / 2;
  g.add(board);
  for (const sz of [-1, 1]) {
    boxMesh(g, o.x - 7.6, 1.3, sz * 1.9, 0.18, 2.6, 0.18, 0x7a7468);
  }
  boxMesh(g, o.x - 7.6, 3.85, 0, 0.24, 0.2, 4.2, 0xe8573f);

  root.add(g);
}

function foodCourt(root) {
  const g = new THREE.Group();
  // the court floor: warm paving, a different colour to the pool deck. It stops
  // short of the river, so there is a walkable strip behind the back row.
  const courtTex = makeSandTexture('#d9c193');
  courtTex.repeat.set(39 / 5, 24 / 5);
  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(39, 24),
    new THREE.MeshLambertMaterial({ map: courtTex, normalMap: relief(courtTex, 'court'), normalScale: RELIEF }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(96, 0.02, 16);
  pad.receiveShadow = true;
  g.add(pad);
  // a checker inlay in the middle of the court, so the floor reads as a plaza
  for (let tx = 0; tx < 6; tx += 1) {
    for (let tz = 0; tz < 4; tz += 1) {
      if ((tx + tz) % 2) continue;
      const tile = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), mat(0xf0e6cf));
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(82.6 + tx * 2.4, 0.03, 10.2 + tz * 2.4);
      g.add(tile);
    }
  }
  // string lights between poles, with bunting on the wires
  for (let i = 0; i < 6; i += 1) {
    cylMesh(g, 80 + i * 6.4, 3.2, 26.5, 0.1, 0.12, 6.4, 0x8a6a45, 6);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
    bulb.position.set(80 + i * 6.4, 6.2, 26.5);
    g.add(bulb);
    if (i < 5) {
      for (let f = 1; f < 7; f += 1) {
        const sag = Math.sin((f / 7) * Math.PI) * 0.5;
        const flag = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 3), mat([0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6][(i + f) % 4], { side: THREE.DoubleSide }));
        flag.rotation.z = Math.PI;
        flag.position.set(80 + i * 6.4 + f * 0.92, 6.0 - sag, 26.5);
        g.add(flag);
      }
    }
  }

  // a parasol over every table
  COURT_SEATS.forEach(([x, z], i) => {
    cylMesh(g, x, 1.5, z, 0.045, 0.055, 3.0, 0xe8e2d4, 8);
    const top = new THREE.Mesh(
      new THREE.ConeGeometry(1.5, 0.5, 10),
      mat([0xff6b4a, 0x37b6e8, 0xffd75e, 0x7df0c6, 0xff9ac4][i % 5]),
    );
    top.position.set(x, 3.05, z);
    top.castShadow = true;
    g.add(top);
    // the pale underside, so it does not read as a solid block from below
    const under = new THREE.Mesh(new THREE.CircleGeometry(1.45, 10), mat(0xfff6e2));
    under.rotation.x = Math.PI / 2;
    under.position.set(x, 2.82, z);
    g.add(under);
  });

  // the court's own gate sign, facing the promenade
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 1024, 192);
  c.fillStyle = '#ffd75e';
  c.fillRect(10, 10, 1004, 172);
  c.fillStyle = '#0d1418';
  c.font = '900 86px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('FOOD COURT', 512, 78);
  c.font = '900 40px sans-serif';
  c.fillText('EAT • DRINK • THEN GET THROWN', 512, 145);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.8), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  sign.position.set(96, 5.2, 3.2);
  sign.rotation.y = Math.PI;
  g.add(sign);
  // the same words on the court side, so the sign reads from inside too
  const back = sign.clone();
  back.rotation.y = 0;
  back.scale.x = -1;
  back.position.set(96, 5.2, 3.26);
  g.add(back);
  for (const sx of [-1, 1]) boxMesh(g, 96 + sx * 4.6, 2.85, 3.2, 0.3, 5.7, 0.3, 0xff6b4a);
  boxMesh(g, 96, 5.95, 3.2, 10.2, 0.22, 0.26, 0xe8573f);

  // condiment island: ketchup, mustard, napkins, and a bin for the wreckage
  boxMesh(g, 80.2, 0.55, 12.4, 1.5, 1.1, 1.1, 0xf7f3ea);
  boxMesh(g, 80.2, 1.14, 12.4, 1.6, 0.1, 1.2, 0xe3cfa8);
  for (let i = 0; i < 3; i += 1) {
    cylMesh(g, 79.7 + i * 0.45, 1.32, 12.4, 0.1, 0.12, 0.28, [0xc0392b, 0xffd75e, 0x8a5a2b][i], 8);
  }
  root.add(g);
}

function entrance(root) {
  const g = new THREE.Group();
  // The gate stands at the back of the entrance plaza, behind the sling, so the
  // opening view runs down the throw lane into the park instead of into a sign.
  // The sling bay is the last thing inside the turnstiles: stand at the sling and
  // the park is in front of you, the way in is over your shoulder.
  const GATE_X = -36.5;
  for (const sz of [-1, 1]) {
    boxMesh(g, GATE_X, 5.0, sz * 8.0, 0.8, 10.0, 0.8, 0xff6b4a);
    // flags on top of each post
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7), mat(0xffd75e, { side: THREE.DoubleSide }));
    flag.position.set(GATE_X, 10.7, sz * 8.0 + sz * 0.7);
    flag.rotation.y = Math.PI / 2;
    g.add(flag);
  }
  boxMesh(g, GATE_X, 10.2, 0, 0.9, 0.9, 16.8, 0xffd75e);
  // the gate sign
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0d1418';
  c.fillRect(0, 0, 1024, 256);
  c.fillStyle = '#ffd75e';
  c.fillRect(10, 10, 1004, 236);
  c.fillStyle = '#0d1418';
  c.font = '900 96px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('SPLASH WORLD', 512, 96);
  c.font = '900 46px sans-serif';
  c.fillText('SLING • SPLASH • MAYHEM', 512, 186);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  // the sign hangs in the mouth of the gate, on the park side, facing the sling:
  // turning round at the bay shows the name over the way you came in
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.8), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  sign.position.set(GATE_X + 0.55, 8.85, 0);
  sign.rotation.y = Math.PI / 2;
  g.add(sign);

  // ticket booths behind the sling, so the aim view stays on the park
  for (const sz of [-1, 1]) {
    boxMesh(g, -13, 1.5, sz * 10.5, 1.8, 3.0, 1.8, 0x37b6e8);
    boxMesh(g, -13, 3.15, sz * 10.5, 2.1, 0.3, 2.1, 0xffd75e);
    boxMesh(g, -13, 1.05, sz * 10.5 - sz * 0.95, 1.4, 0.16, 0.3, 0xf7f3ea, { shadow: false });
  }

  // queue rails in the entrance plaza, out of the way of the shot
  for (let i = 0; i < 4; i += 1) {
    const x = -25 + i * 2.2;
    for (const sz of [-1, 1]) {
      cylMesh(g, x, 0.55, sz * 4.6, 0.06, 0.07, 1.1, 0xdfe6ea, 5);
    }
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 9.2, 4), mat(0xe8573f));
    rope.position.set(x, 1.0, 0);
    rope.rotation.x = Math.PI / 2;
    g.add(rope);
  }

  root.add(g);
}

/* ------------------------------------------------------------ the horizon */

/** A tiny deterministic RNG, so the skyline is the same on every visit and a
 *  phone gets the same hills as a desktop, only fewer of them. */
function backdropRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far a point sits outside the park fence. */
function fenceGap(x, z) {
  const dx = Math.max(PARK_GROUND.xMin - x, 0, x - PARK_GROUND.xMax);
  const dz = Math.max(PARK_GROUND.zMin - z, 0, z - PARK_GROUND.zMax);
  return Math.hypot(dx, dz);
}

/** Long, slow ground waves: the shape of the land outside the park, as one
 *  cheap continuous field rather than a stack of separate shapes. */
function ridgeAt(x, z) {
  return Math.sin(x * 0.0105 + 1.3) * Math.cos(z * 0.0089 - 0.7)
    + 0.55 * Math.sin(x * 0.026 - 2.1) * Math.cos(z * 0.0225 + 1.1)
    + 0.28 * Math.sin((x + z) * 0.047 + 0.4);
}

/** Four tints off one hill shell: same vertices, different light, so a ring of
 *  hills is not a ring of identical domes. */
const HILL_TINTS = [0xffffff, 0xe4efd2, 0xcfe4bd, 0xf3ead0];

/** One hill, built once and shared: a shell with a wrinkled silhouette and a
 *  colour ramp from dark grass at the foot to sunlit grass on the crown, so the
 *  hills have a lit side and a shaded side even before the fog reaches them. */
function hillShell() {
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  const low = new THREE.Color(0x3f6f2e);
  const mid = new THREE.Color(0x5f9a3f);
  const high = new THREE.Color(0x8fbb65);
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const wrinkle = 1
      + Math.sin(v.x * 5.1 + v.z * 2.7) * 0.085
      + Math.sin(v.z * 8.3 - v.x * 3.9 + 1.4) * 0.06
      + Math.sin((v.x + v.z) * 13.1) * 0.026;
    v.multiplyScalar(wrinkle);
    // the buried half is cut short: only the cap is ever seen
    if (v.y < 0) v.y *= 0.32;
    pos.setXYZ(i, v.x, v.y, v.z);
    const up = Math.max(0, Math.min(1, v.y * 1.2));
    c.copy(low).lerp(mid, Math.min(1, up * 1.7));
    c.lerp(high, Math.max(0, up - 0.38) * 0.95);
    const shade = 0.87 + 0.13 * (Math.sin(v.x * 11.3 + v.z * 6.1) * 0.5 + 0.5);
    colors[i * 3] = c.r * shade;
    colors[i * 3 + 1] = c.g * shade;
    colors[i * 3 + 2] = c.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A soft band of pale air for the horizon: clear at the top, dense at the foot.
 *  Drawn as a gradient, never as a flat wall, so the hills show through it. */
function hazeTexture() {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 128, 0, 0);
  grad.addColorStop(0, 'rgba(216,233,245,0.86)');
  grad.addColorStop(0.4, 'rgba(216,233,245,0.46)');
  grad.addColorStop(1, 'rgba(216,233,245,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 128);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * The city on the far east horizon: a small cluster of towers beyond the hills,
 * so Splash World has a skyline to fly against. It is scenery, like everything
 * else past the fence: no collider, no light of its own, one merged mesh.
 *
 * Only a little city: two towers carry the silhouette, the rest is low and mid
 * rise, and the hills in front of it hide the streets. The fog does the rest,
 * so it reads as distance and never competes with the park.
 */
const CITY = { x: 302, z: -44 };
const CITY_BLOCKS = [
  { x: 2, z: 0, w: 21, d: 17, h: 56, c: 0x93a7ba, spire: 11 },
  { x: 28, z: 7, w: 17, d: 15, h: 45, c: 0x8a9fb2, spire: 6 },
  { x: -25, z: -3, w: 22, d: 15, h: 33, c: 0x9fb2c2 },
  { x: 13, z: -17, w: 14, d: 13, h: 29, c: 0xaec0ce },
  { x: -11, z: 15, w: 18, d: 12, h: 24, c: 0x8499ad },
  { x: 45, z: -7, w: 16, d: 16, h: 21, c: 0x98abbb },
  { x: -46, z: 5, w: 15, d: 14, h: 19, c: 0x8fa3b4 },
  { x: 7, z: 24, w: 24, d: 11, h: 15, c: 0xb3c2ce },
  { x: -32, z: 24, w: 18, d: 12, h: 13, c: 0xa7b6bf },
  { x: 32, z: 25, w: 20, d: 12, h: 16, c: 0xabbac4 },
  { x: 60, z: 4, w: 14, d: 14, h: 26, c: 0x889daf },
  { x: -60, z: -8, w: 15, d: 15, h: 23, c: 0x9cadba },
  { x: 20, z: -32, w: 13, d: 12, h: 18, c: 0xb2c0ca },
  { x: -18, z: -33, w: 16, d: 12, h: 12, c: 0x93a5b2 },
  { x: 46, z: 20, w: 13, d: 11, h: 11, c: 0xaab8bf },
  { x: -54, z: 19, w: 12, d: 11, h: 10, c: 0xb3c0c8 },
  { x: 72, z: -14, w: 15, d: 13, h: 17, c: 0x95a9b8 },
  { x: -74, z: 2, w: 14, d: 12, h: 14, c: 0xa2b0ba },
  // two warm stone blocks, so the skyline is not one blue tone
  { x: -38, z: -18, w: 16, d: 12, h: 27, c: 0xc0ad8c },
  { x: 58, z: 14, w: 13, d: 12, h: 20, c: 0xb7a284 },
];

function distantCity(parent) {
  const parts = [];

  // one paint for the whole city: the face shade comes from the face normal, so
  // a box has a lit top and a shaded side without a light or a texture
  const paint = (geo, hex) => {
    const nrm = geo.getAttribute('normal');
    const base = new THREE.Color(hex);
    const c = new THREE.Color();
    const col = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < nrm.count; i += 1) {
      const lit = 0.7 + 0.3 * Math.max(0, nrm.getX(i) * 0.35 + nrm.getY(i) * 0.8 + nrm.getZ(i) * 0.22);
      c.copy(base).multiplyScalar(lit);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(geo);
  };

  for (const b of CITY_BLOCKS) {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d);
    g.rotateY((((b.x * 37 + b.z * 11) % 7) - 3) * 0.012);
    g.translate(CITY.x + b.x, b.h / 2, CITY.z + b.z);
    paint(g, b.c);
    if (b.spire) {
      const s = new THREE.BoxGeometry(1.6, b.spire, 1.6);
      s.translate(CITY.x + b.x, b.h + b.spire / 2, CITY.z + b.z);
      paint(s, 0xdfe8ee);
      // a red aircraft light on the very top: the one street sign of the skyline
      const lamp = new THREE.BoxGeometry(2.2, 1.4, 2.2);
      lamp.translate(CITY.x + b.x, b.h + b.spire + 0.7, CITY.z + b.z);
      paint(lamp, 0xff7a5c);
    }
  }

  const geo = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (!geo) return;
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  mesh.name = 'distant-city';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  parent.add(mesh);
}

/**
 * What is outside the fence: a field of grass running out to the haze, a
 * treeline along the hedge, two rings of low hills and one long ridge behind
 * them, all of it fading into a soft band of distance haze. All of it is
 * scenery — nothing here has a collider and every piece sits beyond the hedge,
 * so it reads from the deck and from the air but can never be landed on.
 *
 * The sky is left exactly as it is: buildSky paints the same blue day the
 * street has, and this only fills the empty ground beneath it.
 */
function backdrop(root) {
  const g = new THREE.Group();
  g.name = 'backdrop';
  const cx = (PARK_GROUND.xMin + PARK_GROUND.xMax) / 2;
  const cz = (PARK_GROUND.zMin + PARK_GROUND.zMax) / 2;
  const REACH = 380;   // past the fog, so the grass never shows an edge
  const rand = backdropRng(0x9e3779b9);

  // The field: one flat shape with the park cut out of it. The hole matters —
  // a plain plane would show green through the pool floors.
  const field = new THREE.Shape();
  field.moveTo(-REACH, -REACH);
  field.lineTo(REACH, -REACH);
  field.lineTo(REACH, REACH);
  field.lineTo(-REACH, REACH);
  field.lineTo(-REACH, -REACH);
  const pad = 3.5;
  const cut = new THREE.Path();
  // the shape is built in XY and laid down, so its y is the world's -z
  const hx0 = PARK_GROUND.xMin - pad;
  const hx1 = PARK_GROUND.xMax + pad;
  const hz0 = -(PARK_GROUND.zMax + pad);
  const hz1 = -(PARK_GROUND.zMin - pad);
  cut.moveTo(hx0, hz0);
  cut.lineTo(hx0, hz1);
  cut.lineTo(hx1, hz1);
  cut.lineTo(hx1, hz0);
  cut.lineTo(hx0, hz0);
  field.holes.push(cut);

  const fieldGeo = new THREE.ShapeGeometry(field);
  fieldGeo.rotateX(-Math.PI / 2);
  // a mown field, not a colour fill: the shape carries world-metre UVs, so one
  // tile is twelve metres of grass, which is the scale the mown bands want
  // the far field carries the largest texture in the level: one tile covers
  // twelve metres, so a 2048 source is about 170 pixels a metre up close and
  // still holds detail at the horizon. A phone draws the same tile at 512.
  const lawnTex = makeGrassTexture('#79b356', parkMobile ? 512 : 1024);
  lawnTex.repeat.set(1 / 16, 1 / 16);
  const lawn = new THREE.Mesh(fieldGeo, new THREE.MeshLambertMaterial({ map: lawnTex, normalMap: relief(lawnTex, 'field'), normalScale: RELIEF }));
  lawn.position.y = -0.08;
  lawn.receiveShadow = false;
  g.add(lawn);

  // A second, much larger pattern over the same field: soft clouds of tone about
  // ninety metres wide, laid on top with no depth write, so the field has ground
  // that rises and falls instead of a tile that repeats to the horizon. It has
  // the same hole as the field, so it never colours the park itself.
  const mottleTex = makeMottleTexture(parkMobile ? 256 : 512);
  mottleTex.repeat.set(1 / 95, 1 / 95);
  const mottleGeo = new THREE.ShapeGeometry(field);
  mottleGeo.rotateX(-Math.PI / 2);
  const mottle = new THREE.Mesh(mottleGeo, new THREE.MeshLambertMaterial({
    map: mottleTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }));
  mottle.position.y = -0.055;
  mottle.receiveShadow = false;
  g.add(mottle);

  // Hills: one shared shell with a rolled silhouette and its own grass ramp,
  // sunk so only the cap rises out of the field. Two rings give the horizon
  // depth instead of one silhouette, and four tints keep them from matching.
  const hillGeo = hillShell();
  const hillMats = HILL_TINTS.map((tint) => new THREE.MeshLambertMaterial({ vertexColors: true, color: tint }));
  const addHill = (x, z, rx, ry, rz, tint, rot) => {
    const m = new THREE.Mesh(hillGeo, hillMats[tint]);
    m.scale.set(rx, ry, rz);
    m.position.set(x, -ry * 0.42, z);
    m.rotation.y = rot;
    m.castShadow = false;
    m.receiveShadow = false;
    g.add(m);
  };

  const nearCount = parkMobile ? 10 : 16;
  for (let i = 0; i < nearCount; i += 1) {
    const a = (i / nearCount) * Math.PI * 2 + (rand() - 0.5) * 0.28;
    const rx = 24 + rand() * 26;
    const rz = 20 + rand() * 22;
    const ry = 7 + rand() * 9;
    let dist = 118 + rand() * 52;
    let x = cx + Math.cos(a) * dist;
    let z = cz + Math.sin(a) * dist * 0.92;
    // a hill must never sit on the fence: walk it out until it clears
    for (let guard = 0; guard < 8 && fenceGap(x, z) < Math.max(rx, rz) * 0.5 + 8; guard += 1) {
      dist += 15;
      x = cx + Math.cos(a) * dist;
      z = cz + Math.sin(a) * dist * 0.92;
    }
    addHill(x, z, rx, ry, rz, i % 4, rand() * Math.PI);
  }

  const farCount = parkMobile ? 6 : 10;
  for (let i = 0; i < farCount; i += 1) {
    const a = (i / farCount) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    addHill(
      cx + Math.cos(a) * (225 + rand() * 70),
      cz + Math.sin(a) * (225 + rand() * 70) * 0.9,
      50 + rand() * 55,
      16 + rand() * 16,
      44 + rand() * 48,
      (i + 1) % 4,
      rand() * Math.PI,
    );
  }

  // A treeline just outside the hedge, mixed conifers and round canopies: it is
  // what actually gives the field depth when you are standing on the deck.
  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1, 5);
  const canopyGeo = new THREE.SphereGeometry(1, 8, 5);
  const greens = [0x2f6b3a, 0x357a41, 0x3f8b46, 0x498f3f, 0x56a04a];
  const fencePoint = () => {
    const w = PARK_GROUND.xMax - PARK_GROUND.xMin;
    const d = PARK_GROUND.zMax - PARK_GROUND.zMin;
    const t = rand() * 2 * (w + d);
    if (t < w) return { x: PARK_GROUND.xMin + t, z: PARK_GROUND.zMin, nx: 0, nz: -1 };
    if (t < w + d) return { x: PARK_GROUND.xMax, z: PARK_GROUND.zMin + (t - w), nx: 1, nz: 0 };
    if (t < 2 * w + d) return { x: PARK_GROUND.xMax - (t - w - d), z: PARK_GROUND.zMax, nx: 0, nz: 1 };
    return { x: PARK_GROUND.xMin, z: PARK_GROUND.zMax - (t - 2 * w - d), nx: -1, nz: 0 };
  };

  const treeCount = parkMobile ? 70 : 130;
  for (let i = 0; i < treeCount; i += 1) {
    const p = fencePoint();
    const out = 4.5 + rand() * 17;
    const x = p.x + p.nx * out;
    const z = p.z + p.nz * out;
    const h = 5 + rand() * 4.5;
    const green = greens[i % greens.length];
    if (rand() < 0.45) {
      // conifer: a cone sitting straight on the grass
      const cone = new THREE.Mesh(coneGeo, mat(green));
      const r = 1.5 + rand() * 1.1;
      cone.scale.set(r, h, r);
      cone.position.set(x, h * 0.5, z);
      cone.castShadow = false;
      g.add(cone);
    } else {
      // broadleaf: a short trunk and a squashed canopy
      const trunkH = h * 0.38;
      const trunk = new THREE.Mesh(trunkGeo, mat(0x6b4f34));
      trunk.scale.set(1, trunkH, 1);
      trunk.position.set(x, trunkH * 0.5, z);
      trunk.castShadow = false;
      g.add(trunk);
      const r = 1.9 + rand() * 1.3;
      const canopy = new THREE.Mesh(canopyGeo, mat(green));
      canopy.scale.set(r, r * 0.82, r);
      canopy.position.set(x, trunkH + r * 0.55, z);
      canopy.castShadow = false;
      g.add(canopy);
    }
  }

  // a scatter of trees on the near hillsides, so the hills are not bald
  const hillTrees = parkMobile ? 16 : 34;
  for (let i = 0; i < hillTrees; i += 1) {
    const a = rand() * Math.PI * 2;
    const dist = 105 + rand() * 45;
    const x = cx + Math.cos(a) * dist;
    const z = cz + Math.sin(a) * dist * 0.92;
    if (fenceGap(x, z) < 8) continue;
    const h = 5 + rand() * 4;
    const cone = new THREE.Mesh(coneGeo, mat(greens[(i + 2) % greens.length]));
    const r = 1.4 + rand() * 1.2;
    cone.scale.set(r, h, r);
    cone.position.set(x, h * 0.5, z);
    cone.castShadow = false;
    g.add(cone);
  }

  // A long ridge behind the hills: one ring of displaced ground from 240 m out
  // to 430 m, with the crests lifted and the troughs dropped. It closes the gap
  // between the last hill and the sky, so the horizon is land, not an edge.
  {
    const rings = [[236, -3], [266, 11], [298, 19], [330, 15], [366, 5], [404, -12], [430, -26]];
    const seg = 108;
    const pos = [];
    const cols = [];
    const idx = [];
    const near = new THREE.Color(0x6a9c4b);
    const far = new THREE.Color(0xa8ca80);
    const c = new THREE.Color();
    for (let j = 0; j < rings.length; j += 1) {
      const [r, h] = rings[j];
      for (let i = 0; i < seg; i += 1) {
        const a = (i / seg) * Math.PI * 2;
        const sway = Math.sin(a * 3 + j * 0.7) * 7 + Math.sin(a * 7 - j) * 3;
        const x = cx + Math.cos(a) * (r + sway);
        const z = cz + Math.sin(a) * (r + sway) * 0.92;
        const y = h > 0 ? h + ridgeAt(x, z) * 5.2 : h;
        pos.push(x, y, z);
        // the far band is lighter and hazier than the near one: distance fading
        c.copy(near).lerp(far, Math.min(1, j / (rings.length - 1) * 1.15));
        const mottle = 0.9 + 0.1 * (Math.sin(x * 0.06 + z * 0.04) * 0.5 + 0.5);
        cols.push(c.r * mottle, c.g * mottle, c.b * mottle);
      }
    }
    for (let j = 0; j < rings.length - 1; j += 1) {
      for (let i = 0; i < seg; i += 1) {
        const a = j * seg + i;
        const b = j * seg + ((i + 1) % seg);
        const c2 = (j + 1) * seg + i;
        const d = (j + 1) * seg + ((i + 1) % seg);
        idx.push(a, c2, b, b, c2, d);
      }
    }
    const ridgeGeo = new THREE.BufferGeometry();
    ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ridgeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    ridgeGeo.setIndex(idx);
    ridgeGeo.computeVertexNormals();
    const ridge = new THREE.Mesh(ridgeGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    ridge.castShadow = false;
    ridge.receiveShadow = false;
    g.add(ridge);
  }

  // Bushes and a far forest belt: the near treeline alone left a bare band of
  // green between itself and the hills.
  const bushCount = parkMobile ? 90 : 190;
  for (let i = 0; i < bushCount; i += 1) {
    const p = fencePoint();
    const out = 3 + rand() * 60;
    const x = p.x + p.nx * out;
    const z = p.z + p.nz * out;
    const r = 0.8 + rand() * 1.0;
    const bush = new THREE.Mesh(canopyGeo, mat(greens[(i + 1) % greens.length]));
    bush.scale.set(r * 1.25, r * 0.72, r * 1.25);
    bush.position.set(x, r * 0.55, z);
    bush.castShadow = false;
    g.add(bush);
  }

  const beltCount = parkMobile ? 90 : 210;
  for (let i = 0; i < beltCount; i += 1) {
    const a = rand() * Math.PI * 2;
    const dist = 150 + rand() * 90;
    const x = cx + Math.cos(a) * dist;
    const z = cz + Math.sin(a) * dist * 0.92;
    if (fenceGap(x, z) < 40) continue;
    const h = 6 + rand() * 6;
    const tree = new THREE.Mesh(coneGeo, mat(greens[Math.floor(rand() * greens.length)]));
    const r = 1.8 + rand() * 1.6;
    tree.scale.set(r, h, r);
    tree.position.set(x, h * 0.5, z);
    tree.castShadow = false;
    g.add(tree);
  }

  // the city, far past the treeline: the only thing on this horizon that is
  // built, and small enough that the hills keep most of it hidden
  distantCity(g);

  // The haze: two soft bands of pale air at the horizon, in front of the ridge
  // and behind the hills. They are gradients, not a wall, so the land shows
  // through them and the ground edge at the far end of the field never reads.
  const haze = hazeTexture();
  if (haze) {
    for (const [r, h, opacity] of [[372, 70, 0.9], [300, 46, 0.5]]) {
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, h, 56, 1, true),
        new THREE.MeshBasicMaterial({
          map: haze,
          transparent: true,
          opacity,
          depthWrite: false,
          side: THREE.BackSide,
          fog: false,
        }),
      );
      band.position.set(cx, h * 0.5 - 4, cz);
      band.renderOrder = -1;
      g.add(band);
    }
  }

  root.add(g);
}

/** A hedge and fence around the whole park, so the horizon has an edge. */
function perimeter(root) {
  const g = new THREE.Group();
  const hedge = (x, z, w, d) => {
    boxMesh(g, x, 0.75, z, w, 1.5, d, 0x4f9e3a, { shadow: false });
    boxMesh(g, x, 1.55, z, w * 0.98, 0.2, d * 0.9, 0x63b44a, { shadow: false });
  };
  hedge((PARK_GROUND.xMin + PARK_GROUND.xMax) / 2, PARK_GROUND.zMin + 0.4, PARK_GROUND.xMax - PARK_GROUND.xMin, 1.2);
  hedge((PARK_GROUND.xMin + PARK_GROUND.xMax) / 2, PARK_GROUND.zMax - 0.4, PARK_GROUND.xMax - PARK_GROUND.xMin, 1.2);
  hedge(PARK_GROUND.xMin + 0.4, 0, 1.2, PARK_GROUND.zMax - PARK_GROUND.zMin);
  // and the new east edge, so the wave beach is inside a park and not on a shelf
  hedge(PARK_GROUND.xMax - 0.4, 0, 1.2, PARK_GROUND.zMax - PARK_GROUND.zMin);
  // a picket fence along the back, where the food court meets the hedge
  for (let x = 66; x <= 116; x += 2.2) {
    boxMesh(g, x, 0.6, PARK_GROUND.zMax - 1.4, 0.12, 1.2, 0.12, 0xf7f3ea, { shadow: false });
  }
  boxMesh(g, 91, 1.0, PARK_GROUND.zMax - 1.4, 51, 0.12, 0.1, 0xf7f3ea, { shadow: false });
  root.add(g);
}

/** Build every mesh the park needs that is not a plain statics box. Called from
 *  main.js once, on the park level only. */
/* The wave beach, drawn: the stand the colliders describe, plus the things that
 * make a deck feel lived in — rails, a pergola, flag poles flying the swell,
 * showers at the corners, a pump house with its guts on the outside and a bar. */
function waveBeach(root) {
  const T = WAVE_TERRACE;
  const cx = (T.x0 + T.x1) / 2;
  const halfW = (T.x1 - T.x0) / 2;
  const g = new THREE.Group();

  // ---- the terraces, with a pale nosing on every lip ----
  for (let i = 0; i < T.rows; i += 1) {
    const top = (i + 1) * T.rise;
    const zc = T.frontZ - (i + 0.5) * T.depth;
    boxMesh(g, cx, top / 2, zc, halfW * 2, top, T.depth, DECK_COLORS.terrace);
    boxMesh(g, cx, top + 0.014, T.frontZ - i * T.depth - 0.06, halfW * 2, 0.028, 0.14, DECK_COLORS.coping, { shadow: false });
  }
  // the stairs at each end
  const STEPS = 6;
  const rise = (T.rows * T.rise) / STEPS;
  const run = (T.rows * T.depth) / STEPS;
  for (const sx of [-1, 1]) {
    const x = sx > 0 ? T.x1 + T.stairs / 2 : T.x0 - T.stairs / 2;
    for (let k = 0; k < STEPS; k += 1) {
      const top = (k + 1) * rise;
      boxMesh(g, x, top / 2, T.frontZ - (k + 0.5) * run, T.stairs, top, run, DECK_COLORS.terrace);
    }
  }

  // ---- the wall behind the top row, with a rail you can vault ----
  boxMesh(g, cx, 0.5, T.backZ, (halfW + T.stairs + 0.3) * 2, 1.0, 0.36, DECK_COLORS.wall);
  for (let x = T.x0 - T.stairs; x <= T.x1 + T.stairs; x += 2.4) {
    cylMesh(g, x, 1.36, T.backZ, 0.045, 0.045, 0.72, 0xf7f3ea, 6);
  }
  boxMesh(g, cx, 1.72, T.backZ, (halfW + T.stairs) * 2, 0.09, 0.09, 0xf7f3ea, { shadow: false });

  // ---- the pergola over the top row: posts, beams and slats ----
  const beamY = T.rows * T.rise + 2.5;
  for (const px of [T.x0 + 1.6, cx, T.x1 - 1.6]) {
    for (const pz of [T.backZ + 0.7, T.backZ + 2.0]) {
      boxMesh(g, px, T.rows * T.rise + 1.25, pz, 0.18, 2.5, 0.18, 0xe9e2d2);
    }
    boxMesh(g, px, beamY, T.backZ + 1.35, 0.2, 0.16, 2.9, 0x8a6a45);
  }
  // open slats with room between them: shade that still lets the stand read
  for (let z = T.backZ + 0.3; z < T.backZ + 2.7; z += 0.42) {
    boxMesh(g, cx, beamY + 0.12, z, halfW * 2, 0.06, 0.1, 0xa98a5f, { shadow: false });
  }
  // shade cloth between the slats, so the top row is actually shaded
  boxMesh(g, cx, beamY - 0.06, T.backZ + 1.35, halfW * 2 - 0.4, 0.03, 2.5, 0xf0e0b4, { shadow: false, opacity: 0.55 });

  // ---- showers at the four corners ----
  for (const [x, z] of WAVE_BEACH.showers) {
    cylMesh(g, x, 1.15, z, 0.09, 0.11, 2.3, 0xdfe6ea, 7);
    const arm = boxMesh(g, x, 2.3, z, 0.06, 0.06, 0.46, 0xdfe6ea);
    arm.position.z += 0.2;
    cylMesh(g, x, 2.18, z + 0.42, 0.17, 0.13, 0.1, 0xbfc7cc, 10);
    // a thin fall of water, so the shower reads from a distance
    boxMesh(g, x, 1.2, z + 0.42, 0.16, 1.9, 0.05, 0x9fe6f7, { shadow: false, opacity: 0.42 });
    boxMesh(g, x, 0.03, z, 1.1, 0.06, 1.1, 0xcfc6b4, { shadow: false });
  }

  // ---- flag poles flying the state of the swell ----
  WAVE_BEACH.flags.forEach(([x, z], i) => {
    cylMesh(g, x, 2.2, z, 0.06, 0.08, 4.4, 0xf7f3ea, 6);
    const color = [0xe23b2e, 0xffd75e, 0x36b95a][i % 3];
    const flag = boxMesh(g, x + 0.55, 3.95, z, 1.05, 0.62, 0.04, color, { shadow: false });
    flag.rotation.z = -0.06;
  });

  // ---- the pump house: concrete, vents, pipes and its name over the door ----
  const P = WAVE_BEACH.pump;
  boxMesh(g, P.x, P.top / 2, P.z, P.halfX * 2, P.top, P.halfZ * 2, 0xd7d0c2);
  boxMesh(g, P.x, P.top + 0.08, P.z, P.halfX * 2 + 0.18, 0.16, P.halfZ * 2 + 0.18, 0xbfb6a4);
  boxMesh(g, P.x - 0.9, 1.0, P.z + P.halfZ + 0.02, 1.5, 2.0, 0.1, 0x6f757c);
  boxMesh(g, P.x - 0.9, 0.55, P.z + P.halfZ + 0.04, 0.16, 0.16, 0.08, 0xd9b23c, { shadow: false });
  for (let i = 0; i < 3; i += 1) {
    boxMesh(g, P.x - 1.6 + i * 1.6, 1.85, P.z + P.halfZ + 0.04, 1.1, 0.55, 0.08, 0x8f979e);
    for (let k = 0; k < 4; k += 1) {
      boxMesh(g, P.x - 1.6 + i * 1.6, 1.68 + k * 0.12, P.z + P.halfZ + 0.09, 0.96, 0.05, 0.03, 0x5f676e, { shadow: false });
    }
  }
  // the main pipe running up the outside and over the roof
  cylMesh(g, P.x - P.halfX - 0.16, 1.4, P.z - 1.2, 0.22, 0.22, 2.8, 0x9aa3aa, 10);
  cylMesh(g, P.x - P.halfX - 0.16, 2.86, P.z - 0.4, 0.22, 0.22, 1.6, 0x9aa3aa, 10).rotation.x = Math.PI / 2;
  ventPlate(g, P.x, P.top - 0.42, P.z + P.halfZ + 0.11, 3.4, 0.55, 'PUMP HOUSE / WAVE MACHINE', '#123038', '#f7f3ea', 0);
  // the swell schedule, right where the queue for the water reads it
  ventPlate(g, P.x, P.top - 0.95, P.z + P.halfZ + 0.11, 3.0, 0.3, 'BIG SWELL / EVERY 3RD WAVE', '#0f3b47', '#ffd75e', 0);

  // ---- the beach bar ----
  const B = WAVE_BEACH.bar;
  boxMesh(g, B.x, B.top / 2, B.z, 0.9, B.top, B.halfZ * 2, 0xe3cfa8);
  boxMesh(g, B.x, B.top + 0.05, B.z, 1.08, 0.1, B.halfZ * 2 + 0.16, 0xf7f3ea);
  for (const sz of [-1, 1]) {
    boxMesh(g, B.x, 1.35, B.z + sz * (B.halfZ - 0.1), 0.2, 2.7, 0.2, 0xf7f3ea);
    // stools tucked under the counter
    cylMesh(g, B.x - 1.2, 0.46, B.z + sz * 0.55, 0.2, 0.26, 0.9, 0xff6b4a, 8);
    cylMesh(g, B.x - 1.2, 0.03, B.z + sz * 0.55, 0.3, 0.3, 0.06, 0x8d939b, 8);
  }
  boxMesh(g, B.x, 2.72, B.z, 3.0, 0.16, B.halfZ * 2 + 0.7, 0xff6b4a);
  // a curled awning edge and the bar's name
  boxMesh(g, B.x - 1.5, 2.58, B.z, 0.14, 0.3, B.halfZ * 2 + 0.7, 0xf7f3ea, { shadow: false });
  ventPlate(g, B.x - 0.48, 2.15, B.z, 2.4, 0.42, 'BEACH BAR', '#7a1d12', '#f7f3ea', -Math.PI / 2);
  // ice tub and a stack of cups on the counter
  boxMesh(g, B.x - 0.1, B.top + 0.2, B.z - 0.9, 0.6, 0.32, 0.5, 0xbfefff, { shadow: false });
  for (let i = 0; i < 4; i += 1) {
    cylMesh(g, B.x + 0.1, B.top + 0.18 + i * 0.05, B.z + 0.75, 0.07, 0.06, 0.16, 0xf7f3ea, 8);
  }

  // a painted title on the terrace's back wall, readable from the water
  ventPlate(g, cx, 1.28, T.backZ - 0.2, 5.4, 0.78, 'CANNONBALL STAND', '#0f3b47', '#ffd75e', Math.PI);

  // bake it down: the stand is sixty little boxes and a phone draws each one
  const keep = [];
  g.traverse((o) => { if (o.isMesh && o.material && o.material.transparent) keep.push(o); });
  mergeStatic(g, { keep });
  root.add(g);
}

/** The resort trimmings the photographs of real water parks are full of: thatch
 *  palapas over the lawn behind the stand, lamp posts at the ends of it, a
 *  clipped hedge and palms leaning in over the water. None of it is solid: it
 *  frames the pool without putting anything else in the way. */
function waveResort(root) {
  const g = new THREE.Group();

  const palapa = (x, z, r) => {
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = x + Math.cos(a) * r * 0.8;
      const pz = z + Math.sin(a) * r * 0.8;
      cylMesh(g, px, 1.3, pz, 0.07, 0.1, 2.6, 0x7d6040, 6);
      // the palm-fibre binding at the head of every post
      cylMesh(g, px, 2.5, pz, 0.11, 0.11, 0.14, 0xc9a86a, 6);
    }
    // thatch in two courses, with straw hanging under the rim
    const lower = new THREE.Mesh(new THREE.ConeGeometry(r, 0.95, 16, 1), mat(0xc9a86a));
    lower.position.set(x, 2.96, z);
    lower.castShadow = true;
    g.add(lower);
    const upper = new THREE.Mesh(new THREE.ConeGeometry(r * 0.6, 0.94, 16, 1), mat(0xdcbd82));
    upper.position.set(x, 3.58, z);
    upper.castShadow = true;
    g.add(upper);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), mat(0x8a6a45));
    cap.position.set(x, 4.02, z);
    g.add(cap);
    const fringe = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.01, r * 0.96, 0.3, 16, 1, true),
      mat(0xb08e52, { side: THREE.DoubleSide }),
    );
    fringe.position.set(x, 2.62, z);
    g.add(fringe);
  };
  palapa(151.5, -31.2, 2.3);
  palapa(172.5, -31.2, 2.3);
  palapa(141.4, 9.5, 1.9);
  palapa(141.4, -9.5, 1.9);

  const lamp = (x, z) => {
    cylMesh(g, x, 0.16, z, 0.3, 0.36, 0.32, 0x8d939b, 8);
    cylMesh(g, x, 2.85, z, 0.07, 0.1, 5.3, 0x6f767d, 8);
    boxMesh(g, x, 5.52, z, 1.74, 0.09, 0.11, 0x6f767d, { shadow: false });
    for (const s of [-1, 1]) {
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.3, 0.26, 10, 1, true),
        mat(0x4f565c, { side: THREE.DoubleSide }),
      );
      shade.position.set(x + s * 0.82, 5.38, z);
      g.add(shade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mat(0xfff0bf));
      bulb.position.set(x + s * 0.82, 5.26, z);
      g.add(bulb);
    }
  };
  lamp(144.2, -29.6);
  lamp(179.8, -29.6);

  // a clipped hedge along the back of the lawn, and the lawn itself
  const stripTex = makeGrassTexture('#63b44a');
  stripTex.repeat.set(36 / 12, 4.6 / 12);
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 4.6),
    new THREE.MeshLambertMaterial({ map: stripTex, normalMap: relief(stripTex, 'strip', 1.8), normalScale: RELIEF }),
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(162, 0.018, -31.0);
  lawn.receiveShadow = true;
  g.add(lawn);
  let tall = false;
  for (let x = 146.5; x <= 178; x += 4.4) {
    const h = tall ? 0.72 : 0.6;
    const tone = tall ? 0x4a9636 : 0x4f9e3a;
    boxMesh(g, x, h / 2, -29.3, 4.0, h, 0.52, tone);
    // a rounded, uneven top: a hedge, not a row of bricks
    for (const dx of [-1.25, 0, 1.2]) {
      boxMesh(g, x + dx, h + 0.09, -29.3, 1.15, 0.2, 0.46, tone, { shadow: false });
    }
    tall = !tall;
  }

  // palms leaning in from the lawn and the west deck
  palm(g, 145.0, -30.9, 5.6, 0.14);
  palm(g, 161.5, -31.8, 6.1, -0.1);
  palm(g, 177.5, -30.9, 5.4, 0.1);
  palm(g, 137.8, 16.0, 5.0, 0.16);
  palm(g, 141.6, -14.0, 5.2, 0.14);
  // palms and flower beds round the beach, so the sand is framed on every side
  palm(g, 144.0, 41.2, 5.4, 0.1);
  palm(g, 156.2, 41.6, 5.9, -0.08);
  palm(g, 173.6, 41.4, 5.6, 0.08);
  palm(g, 186.6, 37.0, 6.0, 0.12);
  palm(g, 143.0, -20.8, 4.6, 0.14);
  for (let x = 146.2; x <= 179.4; x += 3.3) {
    const tall = Math.round(x * 10) % 2 === 0;
    const tone = tall ? 0x4f9e3a : 0x58a943;
    boxMesh(g, x, 0.16, 39.9, 2.7, 0.32, 0.7, tone);
    boxMesh(g, x + 0.7, 0.2, 39.9, 0.9, 0.2, 0.62, 0x74c15a, { shadow: false });
    // a few bright heads in each bed: enough colour to read as planting
    for (let k = 0; k < 3; k += 1) {
      const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), mat([0xff9ac4, 0xffd75e, 0xf7f3ea][k]));
      bloom.position.set(x - 0.7 + k * 0.7, 0.36, 39.9 + (k % 2 ? 0.14 : -0.12));
      g.add(bloom);
    }
  }
  // a timber boardwalk along the back of the sand: the walk between the two
  // towers, with the benches on it and the planting behind. Painted rather
  // than solid, so nobody trips over the beach furniture sitting on it.
  boxMesh(g, 162.6, 0.02, 38.6, 33.2, 0.04, 1.5, 0xc9a86a, { shadow: false });
  for (let x = 146.4; x <= 179.0; x += 0.62) {
    boxMesh(g, x, 0.041, 38.6, 0.03, 0.01, 1.46, 0xa98a5f, { shadow: false });
  }

  // the volleyball court, marked out in the sand: sidelines, baselines and the
  // centre line under the net, so the net reads as a court and not a loose net
  for (const cz of [24.9, 36.3]) boxMesh(g, 160, 0.03, cz, 7.6, 0.012, 0.09, 0xf7f3ea, { shadow: false });
  for (const cx of [156.4, 163.6]) boxMesh(g, cx, 0.03, 30.6, 0.09, 0.012, 11.4, 0xf7f3ea, { shadow: false });
  boxMesh(g, 160, 0.03, 30.6, 7.6, 0.012, 0.09, 0xf7f3ea, { shadow: false });

  // a sandcastle where the children are digging, bucket and all
  const castle = new THREE.Group();
  const sandTone = 0xe3cd97;
  cylMesh(castle, 0, 0.18, 0, 0.55, 0.7, 0.36, sandTone, 8);
  cylMesh(castle, 0, 0.44, 0, 0.36, 0.5, 0.3, 0xead9ab, 8);
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    cylMesh(castle, Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.5, 0.16, 0.22, 0.5, 0xead9ab, 6);
  }
  cylMesh(castle, 0, 0.66, 0, 0.12, 0.18, 0.28, 0xf0e0b4, 6);
  boxMesh(castle, 0, 0.02, 0, 1.4, 0.02, 1.4, 0xe6d5a6, { shadow: false });
  castle.position.set(154.6, 0.02, 36.8);
  g.add(castle);

  // a rope-and-post barrier along the back of the sand, with the planting
  // behind it: a decorative edge, not a wall, so the beach still opens out
  for (let x = 146.4; x <= 179.2; x += 3.3) {
    cylMesh(g, x, 0.52, 39.2, 0.07, 0.09, 1.04, 0xf7f3ea, 6);
    cylMesh(g, x, 1.0, 39.2, 0.1, 0.1, 0.08, 0xffd75e, 6);
  }
  for (let x = 146.4; x < 179.2; x += 3.3) {
    const rope = boxMesh(g, x + 1.65, 0.86, 39.2, 3.3, 0.035, 0.035, 0xf0e0b4, { shadow: false });
    rope.rotation.z = 0.03;
    const lower = boxMesh(g, x + 1.65, 0.5, 39.2, 3.3, 0.035, 0.035, 0xf0e0b4, { shadow: false });
    lower.rotation.z = -0.02;
  }

  // a clipped pair of shrubs at the foot of each tower
  for (const T of WAVE_TOWERS) {
    for (const sx of [-1, 1]) {
      boxMesh(g, T.x + sx * 1.32, 0.33, T.z + 0.34, 0.9, 0.66, 0.9, 0x4f9e3a);
      boxMesh(g, T.x + sx * 1.32, 0.72, T.z + 0.34, 0.62, 0.24, 0.62, 0x5fb246, { shadow: false });
    }
  }

  // bake it down: one mesh per material instead of one per box
  const keep = [];
  g.traverse((o) => { if (o.isMesh && o.material && o.material.transparent) keep.push(o); });
  mergeStatic(g, { keep });
  root.add(g);
}

/** The two lifeguard towers on the beach, drawn: white legs on the sand, a
 *  plank platform with rails, a coloured canopy and its flag, a ladder at the
 *  back and the kit a guard actually carries. The colliders live in
 *  waveBeachStatics, so every post and rail can be hit. */
function waveTowers(root) {
  const g = new THREE.Group();
  WAVE_TOWERS.forEach((T, ti) => {
    const accent = ti ? 0xff6b4a : 0x37b6e8;
    const { x, z } = T;
    // legs, splayed slightly at the sand so the tower reads as a tower
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        cylMesh(g, x + sx * 0.88, 1.2, z + sz * 0.88, 0.075, 0.1, 2.4, 0xf7f3ea, 6);
      }
    }
    // cross bracing on the two open faces
    for (const sz of [-1, 1]) {
      const brace = boxMesh(g, x, 1.12, z + sz * 0.84, 1.9, 0.07, 0.07, 0xdfe6ea, { shadow: false });
      brace.rotation.z = sz * 0.62;
    }
    // the platform, with plank lines so it is not a white slab
    boxMesh(g, x, 2.44, z, 1.9, 0.12, 1.9, 0xe9e2d2);
    for (let k = 0; k < 4; k += 1) {
      boxMesh(g, x - 0.72 + k * 0.48, 2.508, z, 0.03, 0.012, 1.8, 0xcdbfa6, { shadow: false });
    }
    // rails on the three sides away from the ladder
    for (const sz of [-1, 1]) {
      boxMesh(g, x, 3.08, z + sz * 0.93, 1.9, 0.07, 0.07, 0xf7f3ea, { shadow: false });
      for (const sx of [-1, 0, 1]) {
        boxMesh(g, x + sx * 0.86, 2.78, z + sz * 0.93, 0.06, 0.56, 0.06, 0xf7f3ea, { shadow: false });
      }
    }
    for (const sx of [-1, 1]) {
      boxMesh(g, x + sx * 0.93, 3.08, z, 0.07, 0.07, 1.9, 0xf7f3ea, { shadow: false });
    }
    // the canopy: four posts, an accent roof and a white ridge
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        cylMesh(g, x + sx * 0.95, 3.66, z + sz * 0.95, 0.05, 0.05, 1.8, 0xf7f3ea, 5);
      }
    }
    boxMesh(g, x, 4.62, z, 2.3, 0.12, 2.3, accent);
    boxMesh(g, x, 4.72, z, 1.1, 0.1, 2.34, 0xf7f3ea, { shadow: false });
    // its flag, and the rail of the little stair
    cylMesh(g, x, 5.16, z, 0.035, 0.035, 0.86, 0xf7f3ea, 5);
    const flag = boxMesh(g, x + 0.34, 5.44, z, 0.62, 0.34, 0.03, accent, { shadow: false });
    flag.rotation.z = -0.05;
    // the ladder at the back, down to the sand
    for (const sx of [-1, 1]) {
      cylMesh(g, x + sx * 0.32, 1.2, z + 1.02, 0.045, 0.045, 2.4, 0xdfe6ea, 5);
    }
    for (let k = 0; k < 5; k += 1) {
      boxMesh(g, x, 0.38 + k * 0.44, z + 1.02, 0.64, 0.05, 0.05, 0xdfe6ea, { shadow: false });
    }
    // the guard's seat, a rescue board against a leg and a ring on the rail
    boxMesh(g, x, 2.74, z - 0.55, 1.0, 0.1, 0.5, 0xf7f3ea);
    boxMesh(g, x, 3.0, z - 0.9, 1.0, 0.42, 0.08, 0xf7f3ea);
    const board = boxMesh(g, x - 0.56, 1.02, z + 1.06, 0.44, 1.7, 0.1, 0xffd75e);
    board.rotation.z = 0.16;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 7, 16), mat(0xff6b4a));
    ring.position.set(x + 0.7, 2.98, z + 0.95);
    ring.castShadow = true;
    g.add(ring);
    // stencilled name over the platform, facing the water
    ventPlate(g, x, 3.44, z - 0.97, 1.6, 0.36, 'LIFEGUARD', '#0f3b47', '#ffd75e', Math.PI);
  });
  const keep = [];
  g.traverse((o) => { if (o.isMesh && o.material && o.material.transparent) keep.push(o); });
  mergeStatic(g, { keep });
  root.add(g);
}

/** Phase 13: the landing area beside the throw lane. The lane stays bare; the
 *  south shoulder gets the lifeguard check-in and rescue kit, the north shoulder
 *  the towel cart. Painted mats make the shoulders read as places to aim at. */
function landingArea(root) {
  const g = new THREE.Group();
  // soft painted shoulder mats either side of the lane
  const matS = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 2.4), mat(0x2f8fa8, { opacity: 0.16 }));
  matS.rotation.x = -Math.PI / 2;
  matS.position.set(3.2, 0.018, -5.2);
  g.add(matS);
  const matN = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 2.4), mat(0xff6b4a, { opacity: 0.15 }));
  matN.rotation.x = -Math.PI / 2;
  matN.position.set(3.2, 0.018, 5.2);
  g.add(matN);

  // ---- a painted short-toss bullseye in the lane: where an easy pull lands ----
  {
    const sx = 6.5;
    const disc = (r, y, color, opacity = 0.9) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 28), mat(color, { opacity }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(sx, y, 0);
      g.add(m);
    };
    disc(1.62, 0.021, 0x2f8fa8, 0.82);
    disc(1.32, 0.022, 0xf7f3ea, 0.9);
    disc(0.98, 0.023, 0xffd75e, 0.86);
    disc(0.62, 0.024, 0xff6b4a, 0.9);
    // A small upright marker beside the lane makes the target readable from
    // the sling; a painted label on the deck foreshortens to a blur.
    const sz = -3.3;
    for (const dz of [-0.72, 0.72]) boxMesh(g, sx, 0.5, sz + dz, 0.06, 1.0, 0.06, 0xf7f3ea, { shadow: false });
    ventPlate(g, sx, 1.22, sz, 2.3, 0.66, 'SHORT / TARGET', '#2f8fa8', '#ffd75e', -Math.PI / 2);
  }

  // ---- south shoulder: lifeguard check-in desk with a striped canopy ----
  const cx = 1.8;
  const cz = -7.1;
  boxMesh(g, cx, 0.55, cz, 2.6, 1.0, 0.6, 0x2f8fa8);
  boxMesh(g, cx, 1.1, cz, 2.82, 0.12, 0.78, 0xf7f3ea);
  boxMesh(g, cx, 0.42, -6.78, 2.2, 0.18, 0.05, 0xffd75e, { shadow: false });
  // a little white counter pad and a check-in book, so the desk reads as staffed
  boxMesh(g, cx + 0.45, 1.2, cz + 0.02, 0.55, 0.08, 0.36, 0xfdf6e6, { shadow: false });
  boxMesh(g, cx + 0.45, 1.25, cz + 0.02, 0.34, 0.04, 0.24, 0xd94b3f, { shadow: false });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) cylMesh(g, cx + sx * 1.15, 1.4, -7.3 + sz * 0.48, 0.06, 0.07, 2.05, 0xf7f3ea, 6);
  }
  boxMesh(g, cx, 2.56, -7.3, 3.1, 0.16, 1.75, 0xff6b4a);
  boxMesh(g, cx, 2.65, -7.3, 0.75, 0.08, 1.78, 0xf7f3ea, { shadow: false });
  // the check-in board on the front of the canopy, facing the lane
  ventPlate(g, cx, 2.52, -6.40, 2.5, 0.62, 'LIFEGUARD / CHECK-IN', '#0f3b47', '#ffd75e', 0);
  // a rescue ring hung on the side of the desk
  {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.09, 8, 16), mat(0xff6b4a));
    ring.position.set(3.24, 1.16, -7.1);
    ring.rotation.y = Math.PI / 2;
    ring.castShadow = true;
    g.add(ring);
  }
  // a spare rescue board propped beside the desk (the loose one is a prop)
  const lean = boxMesh(g, -0.85, 0.62, -7.05, 1.3, 0.14, 0.42, 0xf4f1e8);
  lean.rotation.y = 0.24;
  lean.rotation.z = -0.28;
  boxMesh(g, -0.85, 0.98, -6.97, 0.7, 0.1, 0.3, 0xff6b4a, { shadow: false });

  // ---- north shoulder: a towel cart with rolled towels under a bright roof ----
  const tx = 0.8;
  const tz = 7.6;
  boxMesh(g, tx, 0.32, tz, 1.7, 0.16, 0.86, 0x2f8fa8);
  boxMesh(g, tx, 0.78, tz, 1.9, 0.1, 1.0, 0xf7f3ea);
  boxMesh(g, tx, 1.12, tz, 1.9, 0.1, 1.0, 0xf7f3ea);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 10), mat(0x25282c));
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(tx + sx * 0.62, 0.2, tz + sz * 0.44);
      wheel.castShadow = true;
      g.add(wheel);
      cylMesh(g, tx + sx * 0.92, 1.25, tz + sz * 0.48, 0.045, 0.05, 1.8, 0xf7f3ea, 5);
    }
  }
  boxMesh(g, tx, 2.2, tz, 2.3, 0.12, 1.25, 0xffd75e);
  for (let i = -2; i <= 2; i += 2) boxMesh(g, tx + i * 0.46, 2.27, tz, 0.23, 0.04, 1.28, 0xf7f3ea, { shadow: false });
  // folded towels on the lower shelf
  const towelCols = [0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6, 0xff9ac4];
  for (let i = 0; i < 4; i += 1) {
    boxMesh(g, tx - 0.6 + i * 0.4, 0.86, tz + 0.22, 0.32, 0.08, 0.28, towelCols[i], { shadow: false });
    boxMesh(g, tx - 0.6 + i * 0.4, 0.95, tz + 0.22, 0.32, 0.08, 0.28, towelCols[(i + 2) % 5], { shadow: false });
  }
  // rolled towels standing in rows on the top shelf, readable from the sling
  for (let i = 0; i < 6; i += 1) {
    const rx = tx - 0.56 + (i % 3) * 0.56;
    const rz = tz - 0.22 + Math.floor(i / 3) * 0.5;
    cylMesh(g, rx, 1.4, rz, 0.13, 0.13, 0.44, towelCols[(i + 1) % 5], 10);
  }
  ventPlate(g, tx, 1.46, tz - 0.505, 1.35, 0.34, 'TOWELS', '#2f8fa8', '#fdf6e6', Math.PI);

  root.add(g);
}

/** Phase 13: translucent floor hints under the shallows. They live on the basin
 *  floor, not the surface, so the water keeps its depth colour and the steps
 *  read through it as pale bands. One material per tone, merged by the scene. */
function shallowHintVisual(root) {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1, 1);
  const soft = new THREE.MeshBasicMaterial({ color: 0xd6f6ff, transparent: true, opacity: 0.15, depthWrite: false });
  const cream = new THREE.MeshBasicMaterial({ color: 0xfff0c4, transparent: true, opacity: 0.2, depthWrite: false });
  const at = (id) => POOLS.find((p) => p.id === id);
  const strip = (material, x0, x1, z0, z1, y) => {
    const m = new THREE.Mesh(geo, material);
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.scale.set(x1 - x0, z1 - z0, 1);
    g.add(m);
  };
  const steps = (pool, x0, x1, z0, z1, n) => {
    const w = (x1 - x0) / n;
    for (let i = 0; i < n; i += 1) {
      strip(i % 2 ? cream : soft, x0 + i * w, x0 + (i + 1) * w, z0, z1, pool.floor + 0.05 + i * 0.007);
    }
  };
  const wave = at('wave');
  if (wave) steps(wave, wave.x0 + 1, wave.x0 + 8, wave.z0 + 0.8, wave.z1 - 0.8, 4);
  const family = at('family');
  if (family) steps(family, family.x0 + 0.8, family.x0 + 7.2, family.z0 + 0.8, family.z1 - 0.8, 4);
  const main = at('main');
  if (main) steps(main, main.x0 + 0.6, main.x0 + 4.2, main.z0 + 0.8, main.z1 - 0.8, 3);
  const cove = at('cove');
  if (cove) {
    strip(soft, cove.x0 + 0.7, cove.x1 - 0.7, cove.z0 + 0.7, cove.z1 - 0.7, cove.floor + 0.05);
    steps(cove, cove.x0 + 1.0, cove.x0 + 7.0, cove.z0 + 1.2, cove.z1 - 1.2, 3);
  }
  for (const id of ['kids', 'junior']) {
    const p = at(id);
    if (p) strip(soft, p.x0 + 0.7, p.x1 - 0.7, p.z0 + 0.7, p.z1 - 0.7, p.floor + 0.05);
  }
  root.add(g);
  return g;
}

/** Phase 13: one merged foam mesh where the flumes dump into their pools. The
 *  old outlet disc sat on the slide lip; this one sits on the pool surface. */
function outletFoamVisual(root) {
  const tex = makeFoamTexture();
  tex.repeat.set(2, 2);
  outletFoamTex = tex;
  const geos = [];
  for (const chute of CHUTES) {
    const end = chute.ride.pts[chute.ride.pts.length - 1];
    const pool = poolAt(end.x, end.z);
    if (!pool) continue;
    const r = Math.max(1.4, chute.width * 0.75 + 0.75);
    const cg = new THREE.CircleGeometry(r, 18);
    cg.rotateX(-Math.PI / 2);
    cg.translate(end.x, pool.surface + 0.048, end.z);
    geos.push(cg);
  }
  if (!geos.length) return null;
  let merged = null;
  try { merged = mergeGeometries(geos, false); } catch { merged = null; }
  for (const cg of geos) if (cg !== merged) cg.dispose();
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0.68, depthWrite: false, side: THREE.DoubleSide,
  }));
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  root.add(mesh);
  return mesh;
}

/** Phase 13: one instanced blob-shadow mesh on the basin floors and one
 *  instanced contact-ripple mesh on the water surface for every floater and
 *  swimmer. Both are a single draw call and follow their body in tickFx. */
function floatMarkerVisuals(root) {
  floatShadowSlots.length = 0;
  contactRippleSlots.length = 0;
  floatShadowMesh = null;
  contactRippleMesh = null;
  const ids = [];
  const sizes = { raft: 1.2, lilo: 1.0, floatLounge: 1.0, floatToy: 0.6, tube: 0.62, ball: 0.34, buoy: 0.3 };
  for (const def of PARK_PROP_DEFS) {
    if (def.npc && !def.swim) continue;
    if (def.kinematic && !def.swim) continue;
    let inPool = false;
    for (const p of POOLS) {
      if (p.channel) continue;
      if (def.pos.x > p.x0 && def.pos.x < p.x1 && def.pos.z > p.z0 && def.pos.z < p.z1) { inPool = true; break; }
    }
    const floatType = Object.prototype.hasOwnProperty.call(sizes, def.type);
    if (!floatType || (!inPool && !def.riverFloat)) continue;
    let size = sizes[def.type];
    if (def.half) size = Math.max(size, Math.max(def.half.x || 0, def.half.z || 0) * 1.12);
    ids.push({ id: def.id, size });
  }
  for (const def of PARK_PROP_DEFS) {
    if (!def.swim) continue;
    ids.push({ id: def.id, size: 0.62 });
  }
  if (!ids.length) return;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const shadowGeo = new THREE.CircleGeometry(1, 14);
  shadowGeo.rotateX(-Math.PI / 2);
  floatShadowMesh = new THREE.InstancedMesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ color: 0x06202b, transparent: true, opacity: 0.22, depthWrite: false }),
    ids.length,
  );
  floatShadowMesh.frustumCulled = false;
  floatShadowMesh.renderOrder = 1;
  const rippleGeo = new THREE.RingGeometry(0.72, 1.0, 20);
  rippleGeo.rotateX(-Math.PI / 2);
  contactRippleMesh = new THREE.InstancedMesh(
    rippleGeo,
    new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    ids.length,
  );
  contactRippleMesh.frustumCulled = false;
  contactRippleMesh.renderOrder = 3;
  ids.forEach(({ id, size }, i) => {
    floatShadowMesh.setMatrixAt(i, zero);
    contactRippleMesh.setMatrixAt(i, zero);
    floatShadowSlots.push({ id, i, size: size * 1.22 });
    contactRippleSlots.push({ id, i, size });
  });
  floatShadowMesh.instanceMatrix.needsUpdate = true;
  contactRippleMesh.instanceMatrix.needsUpdate = true;
  root.add(floatShadowMesh);
  root.add(contactRippleMesh);
}

/** Phase 10: the Kraken pool bell's striped post and short diving arm. The bell
 *  itself is a prop (props.js), hung from the arm by a tether the Phase 10
 *  module draws, so the arm is the fixed thing a ball strike swings against. */
function krakenBellPost(root) {
  const bx = 50.0;
  const bz = 33.6;
  // the post rises from the pool floor (-1.05) to just above the arm (1.54)
  cylMesh(root, bx, 0.245, bz, 0.06, 0.085, 2.59, 0xf7f3ea, 10);
  cylMesh(root, bx, 0.92, bz, 0.088, 0.088, 0.18, 0xff6b4a, 10);
  cylMesh(root, bx, 0.0, bz, 0.092, 0.092, 0.18, 0xff6b4a, 10);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshLambertMaterial({ color: 0xffd75e }));
  cap.position.set(bx, 1.57, bz);
  root.add(cap);
  // the arm reaches out over the water to the bell's anchor at x 50.4
  boxMesh(root, bx + 0.21, 1.50, bz, 0.50, 0.09, 0.09, 0x2f6f6a);
  boxMesh(root, bx + 0.06, 1.38, bz, 0.10, 0.16, 0.07, 0x2f6f6a);
  // a painted plate on the post, facing the pool, so the target reads at range
  ventPlate(root, bx - 0.115, 1.08, bz, 0.72, 0.27, 'RING / THE BELL', '#1f6f78', '#ffd75e', -Math.PI / 2);
}

/** Phase 10: a bright scrolling spray trail with chevrons that run down the
 *  last turn of kraken-main and carry on across the pool surface from the true
 *  exit, straight to the shallow steps. It points where the slide really goes. */
function krakenSprayTrail(root) {
  const chute = CHUTES.find((c) => c.id === 'kraken-main');
  if (!chute || !chute.ride) return null;
  const pts = chute.ride.pts;
  const tans = chute.ride.tans;
  const n = pts.length;
  if (n < 3) return null;
  const R = chute.width / 2;
  const dep = R * 0.95;
  const phiMax = 0.66;
  const ACROSS = 8;
  const from = Math.max(0, n - 10);
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const right = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const pos = [];
  const uvs = [];
  const idx = [];
  let cum = 0;
  for (let i = from; i < n; i += 1) {
    const p = pts[i];
    const t = tans[i];
    dir.set(t.x, t.y, t.z).normalize();
    right.crossVectors(up, dir);
    if (right.lengthSq() < 1e-5) right.set(1, 0, 0);
    right.normalize();
    nrm.crossVectors(right, dir).normalize();
    if (nrm.y < 0) nrm.negate();
    if (i > from) {
      const q = pts[i - 1];
      cum += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    }
    for (let k = 0; k <= ACROSS; k += 1) {
      const phi = (k / ACROSS - 0.5) * 2 * phiMax;
      const x = Math.sin(phi) * R * 0.96;
      // 3 cm proud of the flume water sheet, so the trail reads on top of it
      const y = dep * (1 - Math.cos(phi)) + 0.052;
      pos.push(p.x + right.x * x + nrm.x * y, p.y + right.y * x + nrm.y * y, p.z + right.z * x + nrm.z * y);
      uvs.push(k / ACROSS, cum / 1.5);
    }
    if (i > from) {
      const ring = ACROSS + 1;
      const a0 = (i - from - 1) * ring;
      const b0 = (i - from) * ring;
      for (let k = 0; k < ACROSS; k += 1) idx.push(a0 + k, a0 + k + 1, b0 + k, a0 + k + 1, b0 + k + 1, b0 + k);
    }
  }

  // the fan on the landing pool: from the true exit straight to the steps
  const end = pts[n - 1];
  const tan = tans[n - 1];
  let tx = tan.x;
  let tz = tan.z;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl;
  tz /= tl;
  const rx = -tz;
  const rz = tx;
  const pool = POOLS.find((p) => p.id === 'landing') || { surface: -0.22 };
  const surf = pool.surface + 0.075;
  const FAN_LEN = 2.9;
  const FAN_N = 6;
  const FAN_ACROSS = 6;
  const base = pos.length / 3;
  for (let j = 0; j <= FAN_N; j += 1) {
    const f = j / FAN_N;
    const halfW = R * 0.52 + f * 1.25;
    const px = end.x + tx * (f * FAN_LEN);
    const pz = end.z + tz * (f * FAN_LEN);
    if (j > 0) cum += FAN_LEN / FAN_N;
    for (let k = 0; k <= FAN_ACROSS; k += 1) {
      const s = (k / FAN_ACROSS - 0.5) * 2 * halfW;
      pos.push(px + rx * s, surf + f * 0.01, pz + rz * s);
      uvs.push(k / FAN_ACROSS, cum / 1.5);
    }
    if (j > 0) {
      const ring = FAN_ACROSS + 1;
      const a0 = base + (j - 1) * ring;
      const b0 = base + j * ring;
      for (let k = 0; k < FAN_ACROSS; k += 1) idx.push(a0 + k, a0 + k + 1, b0 + k, a0 + k + 1, b0 + k + 1, b0 + k);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, 64, 64);
  // foam bubbles
  c.fillStyle = 'rgba(255,255,255,0.5)';
  for (const [x, y, r] of [[10, 8, 2.4], [50, 12, 1.8], [30, 26, 2], [16, 44, 1.6], [48, 50, 2.2], [8, 56, 1.4], [58, 36, 1.6]]) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  // two bright chevrons pointing downstream (toward +v, the flume exit)
  c.strokeStyle = 'rgba(255,255,255,0.95)';
  c.lineWidth = 7;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  for (const oy of [0, 32]) {
    c.beginPath();
    c.moveTo(10, oy + 24);
    c.lineTo(32, oy + 6);
    c.lineTo(54, oy + 24);
    c.stroke();
  }
  krakenSprayTex = new THREE.CanvasTexture(canvas);
  krakenSprayTex.wrapS = THREE.RepeatWrapping;
  krakenSprayTex.wrapT = THREE.RepeatWrapping;
  krakenSprayTex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshBasicMaterial({
    map: krakenSprayTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'kraken-exit-spray';
  mesh.renderOrder = 3;
  root.add(mesh);
  return mesh;
}

export function buildParkScene(scene, opts = {}) {
  // the device profile is known before the level's physics is built, so the
  // scenery (vents, crowd dressing, the backdrop) can size itself now rather
  // than after it has already been placed
  if (opts.mobile !== undefined) parkMobile = !!opts.mobile;
  // the same dusk sky, sun and clouds as the street: one world, two levels
  buildSky(scene);
  // The air beyond the fence: the street's fog closes at 520 m, which left the
  // park's hills flat and green against a pale sky. Here it starts past the
  // deck, where nothing is crisp any more, and blends the field, the hills and
  // the ridge into the same pale air the sky ends on. It is a soft fade, not a
  // wall: the near park keeps full contrast.
  if (scene.fog) {
    scene.fog.color.setHex(0xd8e9f5);
    scene.fog.near = 120;
    scene.fog.far = 540;
  }
  krakenExitOn = opts.krakenExit === true;
  krakenSprayMesh = null;
  krakenSprayTex = null;
  waterSurfaces.length = 0;
  splashFoam.length = 0;
  outletFoamTex = null;
  floatShadowMesh = null;
  contactRippleMesh = null;
  floatShadowSlots.length = 0;
  contactRippleSlots.length = 0;

  const root = new THREE.Group();
  root.name = 'waterpark';
  scene.add(root);

  // The park had no lamp of its own: the dusk sun lit everything, so the pools
  // and the kiosks read flat. Three warm pools of light give the deck a night
  // side and a focal point at each end.
  for (const [x, z, colour, power, dist] of [
    [-9, 0, 0xffc98a, 120, 48], // the launcher plaza
    [146, 0, 0xa9d8ff, 110, 62], // the wave pool
    [40, -26, 0xffd9a4, 90, 46], // the lazy river deck
  ]) {
    const lamp = new THREE.PointLight(colour, power, dist, 2);
    lamp.position.set(x, 9, z);
    root.add(lamp);
  }

  // The deck is paved AROUND the pools. A single plane would roof the water
  // over, so it is built as one merged mesh of 2 m tiles with the pool
  // rectangles cut out: one draw call, and the basins are really open.
  const paving = makeSandTexture();
  paving.wrapS = THREE.RepeatWrapping;
  paving.wrapT = THREE.RepeatWrapping;
  const pos = [];
  const uvs = [];
  const idx = [];
  const TILE = 2;
  // four metres of sand per tile: the deck is where the player lands, so it gets
  // the sharpest repeat in the park rather than the widest
  const uvScale = 1 / 4;
  let v = 0;
  const holes = POOLS.filter((p) => !p.channel).map((p) => ({ x0: p.x0 - 0.55, x1: p.x1 + 0.55, z0: p.z0 - 0.55, z1: p.z1 + 0.55 }));
  const channelReach = RIVER.width / 2 + RIVER.wall + 0.55;
  for (let x = PARK_GROUND.xMin; x < PARK_GROUND.xMax; x += TILE) {
    for (let z = PARK_GROUND.zMin; z < PARK_GROUND.zMax; z += TILE) {
      const cx = x + TILE / 2;
      const cz = z + TILE / 2;
      if (holes.some((h) => cx > h.x0 && cx < h.x1 && cz > h.z0 && cz < h.z1)) continue;
      if (riverAt(cx, cz).dist < channelReach) continue;
      const u0 = (x - PARK_GROUND.xMin) * uvScale;
      const u1 = (x + TILE - PARK_GROUND.xMin) * uvScale;
      const w0 = (z - PARK_GROUND.zMin) * uvScale;
      const w1 = (z + TILE - PARK_GROUND.zMin) * uvScale;
      pos.push(x, 0.005, z, x + TILE, 0.005, z, x + TILE, 0.005, z + TILE, x, 0.005, z + TILE);
      uvs.push(u0, w0, u1, w0, u1, w1, u0, w1);
      idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
      v += 4;
    }
  }
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  deckGeo.setIndex(idx);
  deckGeo.computeVertexNormals();
  const deck = new THREE.Mesh(deckGeo, new THREE.MeshLambertMaterial({ map: paving, normalMap: relief(paving, 'deck'), normalScale: RELIEF }));
  deck.receiveShadow = true;
  root.add(deck);

  deckDecor(root);
  riverVisuals(root);
  splashFoamRig(root);
  wakeRig(root);
  ventVisuals(root);
  entrance(root);
  splashPad(root);
  sprinklerArms.length = 0;
  cannonBarrels.length = 0;
  bucketRig = null;
  archSpray = null;
  wakeSlots.length = 0;
  wakeMesh = null;
  wakeGeo = null;
  wakeTex = null;
  wakeCooldown = 0;
  wakeDirty = false;
  playArea(root);
  foodCourt(root);
  launcherPlaza(root);
  landingArea(root);
  deckGraphics(root);
  const shallowHints = shallowHintVisual(root);
  const outletFoam = outletFoamVisual(root);
  floatMarkerVisuals(root);
  perimeter(root);
  // and the world beyond the fence: grass, hills and a treeline
  backdrop(root);

  // each pool gets its own painted deck band, so the shape of the park reads
  // from the sling before you can make out the water
  const bands = {
    wave: 0x37b6e8, main: 0x37b6e8, kids: 0x7df0c6, landing: 0xffd75e, river: 0x8fd8e8,
    bowl: 0xc9a4ff, cove: 0xff9ac4,
    north: 0x2fbf63, race: 0xff9a3c, twist: 0xffd75e, plunge: 0xa77bff,
    twin: 0x37b6e8, deep: 0x1f7fa8, family: 0x64d6ea, float: 0xff9ac4,
  };
  for (const p of POOLS) {
    // the river is a ribbon, not a basin: a painted rectangle round its bounding
    // box would draw a box across the whole park
    if (p.channel) continue;
    poolBand(root, p, bands[p.id] || 0x8fd8e8);
  }
  waveLights.length = 0;
  waveMachine(root, POOLS.find((p) => p.id === 'wave'));
  waveCrests.length = 0;
  waveFoam(root, POOLS.find((p) => p.id === WAVE_POOL.id));
  waveResort(root);
  waveBeach(root);
  waveTowers(root);

  // zone circulation, planting, the signature bowl and the kids' cove
  paths(root);
  landscaped(root);
  bowlVisual(root);
  coveVisual(root);
  for (const lg of LIFEGUARDS) lifeguardVisual(root, lg);
  quietCorners(root);

  // wayfinding: the zone signs are props now (see createParkLevel), so only the
  // gateways are built here: one at every place a bridge or a promenade drops you
  // into a new district.
  gateway(root, 70, 35.2, 5.0, 'SLIDE YARD', 0xff6b4a, 0);
  gateway(root, 118, 35.2, 5.0, 'SLIDE YARD', 0xff6b4a, 0);
  gateway(root, 141.6, 12.5, 4.6, 'WAVE BEACH', 0x37b6e8, 0);
  // Phase 13: the clear far-exit target at the end of the promenade beyond the
  // main pool, visible down the throw lane from the sling.
  gateway(root, 62.2, 3.8, 5.6, 'RIVER WALK · FOOD COURT', 0xffd75e, Math.PI / 2);
  beacon(root);

  // cabanas down the sunny side of the central pool, the wave beach and the lagoon
  const cabColors = [0xff6b4a, 0xffd75e, 0x37b6e8, 0x7df0c6, 0xff9ac4];
  for (let i = 0; i < 4; i += 1) cabana(root, 13 + i * 8.2, 16.6, cabColors[i % cabColors.length]);
  for (let i = 0; i < 5; i += 1) cabana(root, 149 + i * 8.0, 26.4, cabColors[(i + 1) % cabColors.length]);
  for (let i = 0; i < 3; i += 1) cabana(root, 57 + i * 6.4, -45.6, cabColors[(i + 2) % cabColors.length]);

  // bunting over the two busiest stretches of deck
  bunting(root, { x: -2, y: 5.6, z: 13 }, { x: 20, y: 5.6, z: 24 });
  bunting(root, { x: 22, y: 5.6, z: -10 }, { x: 46, y: 5.6, z: -20 });
  bunting(root, { x: 80, y: 5.6, z: 6 }, { x: 108, y: 5.6, z: 6 });
  bunting(root, { x: 146, y: 5.6, z: 18.6 }, { x: 176, y: 5.6, z: 18.6 });
  bunting(root, { x: 10, y: 5.2, z: 13.4 }, { x: 46, y: 5.2, z: 13.4 });
  bunting(root, { x: 66, y: 5.4, z: -52.2 }, { x: 92, y: 5.4, z: -52.2 });
  bunting(root, { x: 78, y: 5.4, z: 37.2 }, { x: 104, y: 5.4, z: 37.2 });

  for (const k of KIOSKS) kioskVisual(root, k);
  for (const t of TOWERS) towerVisual(root, t);

  // every flume carries its own running water and its name over the entrance
  flowTexture = makeFlowTexture();
  flumeMat = null;
  flumeFoamMat = null;
  flumeFoamTex = null;
  const banners = {
    viper: 'VIPER', vertigo: 'VERTIGO', racer: 'RACER', twist: 'TWISTER', plummet: 'PLUMMET',
    twin: 'TWIN SLIDES',
  };
  for (const chute of CHUTES) chuteVisual(root, chute);
  for (const chute of CHUTES) flumeWater(root, chute);
  if (krakenExitOn) {
    // the bell's post on the landing pool floor and the spray trail that runs
    // out of the flume mouth and straight to the shallow steps
    krakenBellPost(root);
    krakenSprayMesh = krakenSprayTrail(root);
  }
  for (const t of TOWERS) if (banners[t.id]) slideBanner(root, t, banners[t.id]);

  // pools: the water surface, plus a lane line so each pool reads at a glance
  const waters = [];
  for (const p of POOLS) {
    if (p.channel) continue; // the lazy river is a ribbon, drawn below
    const w = waterPlane(root, p);
    waters.push(w);
    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(p.x1 - p.x0 - 2, 0.14),
      mat(0xbfefff, { opacity: 0.5 }),
    );
    lane.rotation.x = -Math.PI / 2;
    lane.position.set((p.x0 + p.x1) / 2, p.surface + 0.01, (p.z0 + p.z1) / 2);
    root.add(lane);
  }

  // palms around the deck and the food court. Phase 5 moved the ones that stood
  // in front of a zone sign or gateway, so the wording reads from the path.
  const palms = [
    [-24, 18], [-24, -6], [-16, 22], [-2, -12], [4, 12], [8, -8],
    [26, 22], [35.5, 23.5], [48, 16], [52, -20], [56, -46], [66, -44],
    [78, 2], [82, 26.5], [96, 27.6], [109, 27.2], [111, 2], [46, 44],
    // the river's banks: a palm line is what makes a waterway read as designed
    [140.8, -23], [141.6, -33], [141.9, -46], [54.8, -9], [134.6, -7],
    [66, -51.2], [78, -51.4], [96, -51.4], [118, -51], [130, -50.4],
    [66.5, 21.5], [48.6, 26], [138.5, 20.5],
    // the river island's planting
    [59.5, -11.6], [64, -9.4], [72, -11.9], [79, -9.5], [85, -11.7], [88, -10.2],
    [63.5, 39.5], [30, 44], [12, 34], [-6, 30], [74.5, -39], [100, -18],
    // the central pool's corners, and the far beach behind the wave pool
    [10, 12.4], [45, 12.4], [6.8, -19.4], [45, -18.6],
    [138, -20], [138, -8], [138, 4], [138, 16],
    [137.5, 8.5], [156, 22.8], [168.5, 24.6], [176, 22.8], [184, 20],
    [152, -32.6], [168, -33.2], [182, -31.5], [184, 4],
    // clusters around the pools, where a real park plants them
    [4, -22], [7, -22.6], [50, -2], [54, 2], [68, 12],
    [30, 26], [44, 26], [48, 36], [76, 30], [86, 34], [104, 30],
    [-14, 34], [-8, -30], [2, 30], [60, 37], [94, -20], [110, -12],
    // the far zones: around the bowl, the cove and the new promenade
    [68, -26], [68, -40], [78, -44], [92, -44], [94, -55], [116, -56],
    [122, -40], [130, -10], [122, 8], [124, 27.5], [86, 36], [104, 38],
    [4, -36], [30, -46], [34, -40], [46, -50],
    // the slide yard: palms between the towers, none in the splash pools
    [38, 44], [36, 52], [57, 52], [68, 46], [74, 52], [90, 44],
    [102, 46], [118, 44], [120, 56], [46, 60], [66, 60], [84, 60],
    // around the toilet bowl by the entrance
    [-36, -6], [-36, -30], [-18, -32], [-12, -12], [-20, -4], [-30, -34],
  ];
  for (const [x, z] of palms) {
    // nothing grows on an air lift's apron
    if (VENTS.some((v) => Math.hypot(x - v.x, z - v.z) < 8.2)) continue;
    // no palms in the children's pad: that ground is for water, not roots
    if (x > PLAY.x0 - 1 && x < PLAY.x1 + 1 && z > PLAY.z0 - 1 && z < PLAY.z1 + 1) continue;
    // and none standing in the lazy river
    if (riverAt(x, z).dist < RIVER.width / 2 + RIVER.wall + 1.2) continue;
    palm(root, x, z, 4.8 + ((x * 3 + z) % 7) * 0.22);
  }

  // an inflatable crocodile patrolling the float zone, because a float zone
  // without one is just a pool
  {
    const g = new THREE.Group();
    const skin = mat(0x59c94f);
    const belly = mat(0xd8f0a8);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 3.0, 8), skin);
    body.rotation.z = Math.PI / 2;
    body.position.y = 0.2;
    g.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.5, 0.72), skin);
    head.position.set(1.85, 0.26, 0);
    g.add(head);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.26, 0.44), belly);
    snout.position.set(2.4, 0.16, 0);
    g.add(snout);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.5, 6), skin);
    tail.rotation.z = Math.PI / 2;
    tail.position.set(-2.1, 0.2, 0);
    g.add(tail);
    for (const [ex, ez] of [[0.9, 0.58], [0.9, -0.58], [-0.7, 0.62], [-0.7, -0.62]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 5), skin);
      leg.rotation.x = Math.PI / 2;
      leg.position.set(ex, 0.1, ez);
      g.add(leg);
    }
    for (const ez of [-0.22, 0.22]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), mat(0xf7f3ea));
      eye.position.set(1.55, 0.55, ez);
      g.add(eye);
    }
    const fp = POOLS.find((p) => p.id === 'float');
    g.position.set((fp.x0 + fp.x1) / 2 + 2.4, fp.surface + 0.02, (fp.z0 + fp.z1) / 2 + 3.2);
    g.rotation.y = -0.5;
    root.add(g);
  }

  // a couple of park benches on the deck, as statics so they read as furniture
  const benches = [
    [-14, 16], [36, 18.6], [76, -6], [30, -18.4], [142, 10.5], [150, 23.2],
    // the river promenades: somewhere to sit and watch the water go by
    [72, -52], [112, -52.4], [82, 37.4], [110, 37.4], [141.8, -30], [48.2, 8],
  ];
  for (const [x, z] of benches) {
    boxMesh(root, x, 0.42, z, 2.2, 0.16, 0.6, 0x8a6a45);
    boxMesh(root, x, 0.18, z, 1.9, 0.36, 0.4, 0x6f7f6a);
    boxMesh(root, x, 0.72, z - 0.26, 2.2, 0.5, 0.14, 0x8a6a45);
  }

  // life rings on posts around the wave pool: bright, readable from the air
  const rings = [
    [8, -19], [48, -19], [8, 15], [48, 15], [50, 24], [76, -14],
    [140.5, -20], [184.5, -20], [140.5, 20], [184.5, 20],
    // along the river, where the coping is the place people get out
    [60, -55.6], [132, -52.6], [143.2, -2], [60.6, 36.6],
  ];
  for (const [x, z] of rings) {
    cylMesh(root, x, 1.1, z, 0.07, 0.07, 2.2, 0xdfe6ea, 6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.12, 8, 14), mat(0xff6b4a));
    ring.position.set(x, 1.95, z);
    ring.rotation.y = Math.PI / 2;
    root.add(ring);
  }

  // Every painted part of the park is static scenery: bake each cluster into one
  // vertex-coloured mesh, so forty palms cost a few dozen draws instead of a
  // thousand. Water, jets and signs keep their own materials.
  //
  // Phase 5: then flatten every static opaque mesh across the whole park by
  // material. The animated meshes (water sheets, foam, wave crests, vents,
  // sprinklers, the bucket and the bowl swirl) stay separate in `keep`.
  const keep = new Set();
  const keepTree = (obj) => {
    if (!obj) return;
    if (obj.isMesh) keep.add(obj);
    if (obj.traverse) obj.traverse((n) => { if (n.isMesh) keep.add(n); });
  };
  for (const w of waterSurfaces) { keepTree(w.mesh); keepTree(w.foam && w.foam.mesh); keepTree(w.rim && w.rim.mesh); }
  keepTree(shallowHints);
  keepTree(outletFoam);
  keepTree(krakenSprayMesh);
  keepTree(floatShadowMesh);
  keepTree(contactRippleMesh);
  for (const c of waveCrests) { keepTree(c.mesh); keepTree(c.wash); }
  for (const s of splashFoam) keepTree(s.mesh);
  keepTree(wakeMesh);
  for (const a of sprinklerArms) keepTree(a.mesh);
  for (const c of cannonBarrels) keepTree(c.mesh);
  if (bucketRig) { keepTree(bucketRig.pivot); keepTree(bucketRig.water); keepTree(bucketRig.pour); }
  keepTree(archSpray);
  for (const L of waveLights) keepTree(L.vane);
  for (const f of ventFans) keepTree(f.mesh);
  for (const p of ventPuffs) keepTree(p.mesh);
  for (const b of ventBursts) keepTree(b.mesh);
  for (const sp of riverSpoutMeshes) keepTree(sp.mesh);
  for (const s of swirlSheets) keepTree(s);
  mergeStaticTree(root, keep);

  return { root, waters };
}
