// THEME PARK — level three.
//
// Planned as a park, not a scatter. The gate is on the west; the launch pad
// stands on the entry court inside it; the castle closes the main street, dead
// ahead of the pad, on the hub; and the four lands radiate around it the way a
// real park's do:
//
//   WEST   MAIN GATE — arch, ticket booths, shops, and the castle beyond
//   EAST   THE MIDWAY — one street of games, food stalls, prizes and tents
//   NORTH  RIDE DISTRICT — every ride, in two rings round the big wheel
//   SOUTH  HAUNTED HOLLOW — the manor, its graveyard and its fog
//   WSW    FRONTIERLAND — a saloon, a gold mine, a water tower and its stock
//   ESE    MOON PORT — a rocket, a planetarium and a fuel farm
//   E      THE BIG TOP — the circus behind the midway
//
// No quarter of the circle is lawn and nothing else: every sector of the ring
// carries a land, and every land carries something to hit.
//
// Built from the three supplied photographs: the blue-roofed castle with gold
// spires, the daylight midway of food stands and a big white wheel, and the
// dusk fairground of striped tents and a lit tower. The layout follows the
// planning rules in docs/themepark-zones-part11.md.
//
// The module owns two things, and only two:
//   createThemeParkLevel()  the solids the physics engine needs
//   buildThemeParkScene()   the meshes the player sees
// Both read the same layout table, so a wall the player can hit is always a wall
// the player can see. Nothing here touches the street, the water park or the
// daily venue.
//
// Stage 2 of docs/themepark-level3-plan.md: ground, plaza, landmark structures.
// Rides as props, game stalls to hit, the crowd and the audio bed come next, in
// that order.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeGrassTexture, makeLawnTexture, makeMottleTexture, reliefFrom } from './textures.js';
import { distantLand } from './distantLand.js';
import { prepareProp } from './interactive.js';
import { inHauntDoor, inCastleDoor } from './parkSpecial.js';

/**
 * The park is a circle. Everything in it is placed round one hub, so a player
 * looking across the park sees rides and tents on a curve, not a row. The hub is
 * the fountain; the ring road runs round it; the fence closes the circle.
 */
export const THEME_HUB = { x: 80, z: 0 };

/** The fence's radius, and the ring road's centre line and half width. */
export const THEME_FENCE_R = 114;
export const THEME_RING = 58;
const ROAD_HALF = 8.5;

/** The park's box, for the out-of-bounds test in main.js. It is the round park's
 *  bounding square, a little wider than the fence so a body that lands just past
 *  it is not reset the same frame. */
export const THEME_GROUND = { xMin: -38, xMax: 198, zMin: -118, zMax: 118 };

/**
 * The park's five lands, as one table. Each land owns a wedge of the circle
 * (angles are degrees round the hub, 0 = east) and every piece of the park is
 * placed by hand inside its own land, so a stall can never turn up beside the
 * castle or a ride in the middle of the games.
 */
export const THEME_ZONES = {
  gate: { deg: 180, r: THEME_FENCE_R, name: 'MAIN GATE' },
  castle: { deg: 0, r: 0, name: 'CASTLE COURT' },
  midway: { deg: 0, r: 120, name: 'THE MIDWAY' },
  haunted: { deg: 260, r: 79, name: 'HAUNTED HOLLOW' },
  rides: { deg: 88, r: 84, name: 'RIDE DISTRICT' },
  frontier: { deg: 203, r: 84, name: 'FRONTIERLAND' },
  future: { deg: 326, r: 86, name: 'MOON PORT' },
  adventure: { deg: 284, r: 44, name: 'ADVENTURELAND' },
};

/** Where the sling stands: on the deck of a launch tower on the entry court,
 *  just inside the gate and fourteen metres up. From there the whole round park
 *  — every land, the ring road, the castle and the weaving coaster — lies in
 *  front of the player, aimed east down the main street. */
export const THEME_SLING = { x: -26, y: 14, z: 0 };

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

/** A point `r` metres from the hub, `deg` degrees round it (0 is east, +X). */
export function polar(r, deg) {
  const a = deg * RAD;
  return { x: THEME_HUB.x + Math.cos(a) * r, z: THEME_HUB.z + Math.sin(a) * r };
}

/** Yaw that turns a piece's front (its local -Z) toward the hub. */
export const faceHub = (deg) => Math.PI / 2 - deg * RAD;
/** Yaw that turns it away from the hub, out toward the fence. */
export const faceOut = (deg) => -Math.PI / 2 - deg * RAD;
/** Yaw that lays a piece's long side along the ring, its front across the road. */
export const alongRing = (deg) => -deg * RAD;

/** Palette taken from the photographs, not from taste: white stone and cobalt
 *  roofs for the castle, carnival primaries for the midway, warm strings of
 *  lamps for the dusk shot. */
export const THEME_COLORS = {
  stone: 0xdbe4ee,
  stoneShade: 0xb3c0ce,
  stoneDark: 0x8696a8,
  roof: 0x1f4bb0,
  roofDeep: 0x16336f,
  gold: 0xe6b23c,
  goldDeep: 0xb5851c,
  paving: 0x7d7468,
  pavingWarm: 0x9a8c74,
  grass: 0x4f8f43,
  tentA: 0xe0457e,
  tentB: 0x2fb9c6,
  tentC: 0xf0a41d,
  tentD: 0x7c4bd0,
  stall: 0xf2e6d2,
  steel: 0xe9eef4,
  steelDark: 0x8d99a6,
  bulb: 0xffd27a,
  fence: 0x25313d,
  asphalt: 0x6f6a62,
};

/** The wheel: one table, so the rim, the spokes, the cabins and the two legs
 *  can never drift apart. It stands due north of the hub on the outer lawn, and
 *  its face looks back across the park: the plane of a wheel is its own view. */
const WHEEL = { x: 80, z: 84, hubY: 24, radius: 16, cabins: 18 };

/** The castle closes the main street: it stands on the hub, dead ahead of the
 *  launch pad, its gate facing west down the boulevard. The first thing a player
 *  sees when the sling loads is the castle filling the end of the street, and the
 *  four lands radiate around it. */
const CASTLE = { x: THEME_HUB.x, z: THEME_HUB.z, keepHalf: 8, keepY: 7.5 };

/** The open hall through the castle: the gatehouse doorway and the keep are cut
 *  along the centre line so a low shot can go in the front and come out of the
 *  back door. `floorY` is the top of the front steps. */
const CASTLE_HALL = {
  halfW: 2.5,        // z half-width of the clear hall (5 m wide)
  floorY: 1.04,      // top step / hallway floor
  ceilY: 6.6,        // underside of the lintel and roof of the hall
  frontX: CASTLE.x - CASTLE.keepHalf - 5.4, // 66.6: front face of the gatehouse
  backX: CASTLE.x + CASTLE.keepHalf,        // 88: back face of the keep
  archR: 2.4,        // radius of the arched doorway opening
};

/** The approach in front of the gate: one smooth paved ramp from the ground to
 *  the top landing, 1.04 m up over 6 m, 14 m wide. No steps, so a body can
 *  skid or slide straight up to the door. */
const CASTLE_STEPS = {
  front: CASTLE.x - CASTLE.keepHalf - 13.0, // 59.0: foot of the ramp
  run: 1.45,
  rise: 0.26,
  count: 4,
  halfW: 7.0,        // z half-width of the ramp and landing
};

/** The matching paved ramp down from the back door to the ground behind the keep. */
const CASTLE_BACK_RAMP = {
  run: 6.0,
  halfW: 4.0,
};

/** The catapult yard behind the keep: the open lane where the back door's launch
 *  comes down. The flyer first touches the ground around x 126-134 and rolls on
 *  east, so the yard packs that whole run with light, high-value targets: the
 *  touchdown starts a combo instead of rolling to a stop in an empty street. */
export const CASTLE_LANDING = {
  xMin: 133.2,
  xMax: 151.0,
  halfW: 3.5,
  z: CASTLE.z,
};

/** Where the castle chute catches a flyer, and where the back door throws it. */
const CASTLE_CHUTE_GATE = {
  zone: {
    x: CASTLE_HALL.frontX + 1.15,
    z: CASTLE.z,
    hx: 1.15,
    hz: CASTLE_HALL.halfW - 0.15,
    yMax: CASTLE_HALL.ceilY - 0.3,
  },
  door: { x: CASTLE_HALL.frontX, y: 1.7, z: CASTLE.z },
  exit: { x: CASTLE_HALL.backX + 1.3, y: 1.55, z: CASTLE.z },
};

/** The garden on the old castle site: the park's fountain, its parterres and its
 *  topiary. The castle moved to the hub, so the formal garden took its place. */
const GARDEN = { x: 30, z: -34 };

/** The castle's own stone: a warm cream, and its shadow tone, so the building
 *  reads apart from the grey park walls. The reference photographs show a
 *  cream castle under cobalt roofs. */
const CASTLE_STONE = 0xf0d8b8;
const CASTLE_SHADE = 0xd2b490;
const CASTLE_ROSE = 0xe8bfae;

/**
 * The parts of the castle that can be blown off, and nothing else. Each one is a
 * separate group with its own collider, so a blast takes that piece and leaves
 * the tower, the keep and the gate standing. The keep itself is never in here.
 */
/** The colours that mark every destructible castle section from the ground. */
export const CASTLE_MARKERS = { collar: 0xffd75e, lantern: 0xff5a4a };
export const CASTLE_SECTIONS = (() => {
  const { x, z, keepHalf: k } = CASTLE;
  const list = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      list.push({
        id: `tower-${sx}-${sz}`,
        kind: 'tower',
        label: 'TOWER',
        x: x + sx * k,
        y: 20.9,
        z: z + sz * k,
        half: { x: 2.6, y: 3.9, z: 2.6 },
        radius: 4.4,
        points: 3000,
        color: 0x2a5bd0,
      });
    }
  }
  for (const sz of [-1, 1]) {
    list.push({
      id: `turret-${sz}`,
      kind: 'turret',
      label: 'TURRET',
              x: x - k - 4.2,
        y: 14.3,
        z: z + sz * 6.6,
        half: { x: 1.9, y: 2.8, z: 1.9 },
        radius: 3.4,
      points: 2000,
      color: 0x2a5bd0,
    });
  }
  for (const sz of [-1, 1]) {
    list.push({
      id: `battlement-${sz}`,
      kind: 'battlement',
      label: 'BATTLEMENTS',
      x,
      y: 15.8,
      z: z + sz * k,
      half: { x: k, y: 0.5, z: 0.5 },
      radius: 6,
      points: 2500,
      color: 0xb3c0ce,
    });
  }
  return list;
})();

/**
 * Everything solid in the park, in one table. `half` is a half-extent, the same
 * convention as level.js and park.js. Collision only: the meshes are drawn by
 * buildThemeParkScene from the same numbers.
 */
function themeSolids() {
  const s = [];
  // `visual: false`: every one of these solids has a drawn mesh of its own, so
  // main.js must not also drop a plain box on top of it
  const add = (x, y, z, hx, hy, hz) =>
    s.push({ pos: { x, y, z }, half: { x: hx, y: hy, z: hz }, visual: false });
  // a round solid: a deck or a mast is a cylinder, not a square box, so the
  // player stands on the painted disc and not on its invisible corners
  const disc = (x, y, z, r, h) =>
    s.push({ pos: { x, y, z }, half: { x: r * Math.SQRT1_2, y: h, z: r * Math.SQRT1_2 }, cyl: { r, h }, visual: false });
  // a ring of short wall boxes round a centre, so a round mountain or a
  // round crater hole is blocked by the shape the player sees, not a square
  const ring = (cx, cz, rMid, y, halfY, radialHalf, count, opts = {}) => {
    const gap = opts.gapHalfDeg || 0;
    const from = opts.fromDeg ?? 0;
    const span = 360 - gap * 2;
    const step = span / count;
    const tangent = Math.max(0.35, rMid * Math.sin((step * RAD) / 2) + (opts.pad ?? 0.1));
    for (let i = 0; i < count; i += 1) {
      const a = (from + gap + (i + 0.5) * step) * RAD;
      s.push({
        pos: { x: cx + Math.cos(a) * rMid, y, z: cz + Math.sin(a) * rMid },
        half: { x: radialHalf, y: halfY, z: tangent },
        rot: -a,
        visual: false,
      });
    }
  };

  const g = THEME_GROUND;
  // ---- the floor. One slab under the whole park: the drawn floor is a plane,
  // the physics floor is a metre of solid ground whose top sits at y = 0.
  // the slab runs far past the fence: a body flung over the rail lands on the
  // park's own grass field, not in the void beyond it
  add((g.xMin + g.xMax) / 2, -0.5, (g.zMin + g.zMax) / 2, (g.xMax - g.xMin) / 2 + 180, 0.5, (g.zMax - g.zMin) / 2 + 180);

  // ---- the fence: the park's edge is a circle, made of short chords. A body
  // that leaves the park is put back, but nothing may pass through the rail.
  // The gate at 180deg is the one gap, where the entrance arch stands.
  // The rail the player sees is 2.3 m tall, but the wall behind it is far taller:
  // a hard shot must not sail over the fence and come down outside the park. The
  // gate chord is closed with the same wall: the arch is a picture, and a body
  // that flies through it would land on the grass outside the map.
  const fenceH = 200;
  const fenceT = 0.16;
  const FENCE_SEG = 48;
  const chord = 2 * THEME_FENCE_R * Math.sin(Math.PI / FENCE_SEG);
  for (let i = 0; i < FENCE_SEG; i += 1) {
    const deg = (i / FENCE_SEG) * 360;
    const p = polar(THEME_FENCE_R, deg);
    s.push({
      pos: { x: p.x, y: fenceH, z: p.z },
      half: { x: chord / 2 + 0.08, y: fenceH, z: fenceT },
      rot: -deg * RAD - Math.PI / 2,
      visual: false,
    });
  }

  // ---- the castle: keep, upper keep, four corner towers, the gatehouse.
  // The hall is cut straight through the middle of the keep, the central tower
  // and the gatehouse: two side masses and a bridge above the hall's ceiling.
  const k = CASTLE.keepHalf;
  const hall = CASTLE_HALL;
  const keepSide = (k - hall.halfW) / 2;
  for (const sz of [-1, 1]) {
    add(CASTLE.x, CASTLE.keepY, CASTLE.z + sz * (hall.halfW + keepSide), k, CASTLE.keepY, keepSide);
  }
  add(CASTLE.x, (hall.ceilY + CASTLE.keepY * 2) / 2, CASTLE.z, k, CASTLE.keepY - hall.ceilY / 2, hall.halfW);
  // the upper storey is drawn 15.0 to 21.4 m up: the collider has to reach it,
  // or the top of the keep is something a body passes through
  add(CASTLE.x, 18.2, CASTLE.z, k * 0.62, 3.2, k * 0.62);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add(CASTLE.x + sx * k, 8.4, CASTLE.z + sz * k, 2.7, 8.4, 2.7);
    }
  }
  // the central tower: its base is hollowed by the hall too
  const towerSide = (3.6 - hall.halfW) / 2;
  for (const sz of [-1, 1]) {
    add(CASTLE.x, 13, CASTLE.z + sz * (hall.halfW + towerSide), 3.6, 13, towerSide);
  }
  add(CASTLE.x, (hall.ceilY + 26) / 2, CASTLE.z, 3.6, 13 - hall.ceilY / 2, hall.halfW);
  // the gatehouse is drawn 2.4 m wide and 15.4 m deep: solid piers either side
  // of the open doorway and a lintel over it, so the gate is a real way in
  const ghX = CASTLE.x - k - 4.2;
  const ghSide = (7.7 - hall.halfW) / 2;
  for (const sz of [-1, 1]) {
    add(ghX, 4.5, CASTLE.z + sz * (hall.halfW + ghSide), 1.2, 4.5, ghSide);
  }
  add(ghX, (hall.ceilY + 9) / 2, CASTLE.z, 1.2, (9 - hall.ceilY) / 2, hall.halfW);
  // the long wings that give the castle its width, and the pavilion at each end
  for (const sz of [-1, 1]) {
    add(CASTLE.x, 4.3, CASTLE.z + sz * 14.6, 5.0, 4.3, 6.6);
    add(CASTLE.x, 7.8, CASTLE.z + sz * 21.6, 3.4, 7.8, 3.4);
    // the roofs above them: without these a body lands on the flat top of the
    // wall box and stands inside the visible roof
    add(CASTLE.x, 10.7, CASTLE.z + sz * 14.6, 5.3, 2.1, 6.9); // wing gable
    add(CASTLE.x, 20.0, CASTLE.z + sz * 21.6, 3.6, 4.2, 3.6); // pavilion cone
  }
  // the gate crown: tower, cornice and the four pinnacles over it
  add(CASTLE.x - k - 4.2, 11.1, CASTLE.z, 1.8, 1.9, 3.1);
  add(CASTLE.x - k - 4.2, 13.6, CASTLE.z, 2.0, 0.7, 3.3);
  for (const sx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      add(CASTLE.x - k - 4.2 + sx * 1.6, 15.2, CASTLE.z + dz * 2.9, 0.3, 1.8, 0.3);
    }
  }
  // the front approach: one smooth ramp across its whole width, then the flat
  // landing to the gate face. No stair blocks anywhere, so a low shot or a
  // skidding body goes up without an edge to stop it.
  {
    const { run, rise, count, halfW } = CASTLE_STEPS;
    const groundX = CASTLE_STEPS.front - run;
    const topX = CASTLE_STEPS.front + (count - 1) * run;
    const topY = count * rise;
    const spanX = topX - groundX;
    const angle = Math.atan2(topY, spanX);
    const len = Math.hypot(spanX, topY);
    const thick = 0.16;
    s.push({
      pos: {
        x: (groundX + topX) / 2 + thick * Math.sin(angle),
        y: topY / 2 - thick * Math.cos(angle),
        z: CASTLE.z,
      },
      half: { x: len / 2, y: thick, z: halfW },
      pitch: angle,
      visual: false,
    });
    // the landing from the head of the ramp to the open gate, level at top step height
    const landX0 = topX;
    const landX1 = hall.frontX;
    add((landX0 + landX1) / 2, topY / 2, CASTLE.z, (landX1 - landX0) / 2, topY / 2, halfW);
  }
  // the back door's smooth ramp, down to the ground behind the keep
  {
    const topY = CASTLE_STEPS.rise * CASTLE_STEPS.count;
    const spanX = CASTLE_BACK_RAMP.run;
    const angle = -Math.atan2(topY, spanX);
    const len = Math.hypot(spanX, topY);
    const thick = 0.16;
    s.push({
      pos: {
        x: hall.backX + spanX / 2 + thick * Math.sin(angle),
        y: topY / 2 - thick * Math.cos(angle),
        z: CASTLE.z,
      },
      half: { x: len / 2, y: thick, z: CASTLE_BACK_RAMP.halfW },
      pitch: angle,
      visual: false,
    });
  }
  // the hall floor: level with the landing, from the ramp to the open back door
  {
    const floorX0 = CASTLE_STEPS.front + (CASTLE_STEPS.count - 1) * CASTLE_STEPS.run;
    const floorX1 = hall.backX + 0.05;
    add((floorX0 + floorX1) / 2, hall.floorY - 0.25, CASTLE.z, (floorX1 - floorX0) / 2, 0.25, hall.halfW + 0.1);
  }
  for (const sz of [-1, 1]) {
    add(CASTLE.x - k - 5.4, 1.35, CASTLE.z + sz * 7.3, 3.8, 0.45, 0.3);
  }
  // the prize station's top shelf: the stuffed bears rest on it at y 3.03
  add(134, 2.93, 22.72, 2.6, 0.1, 0.7);

  // ---- the wheel: two A-frame legs each side, plus its boarding deck
  for (const sz of [-1, 1]) {
    add(WHEEL.x + 5.6, WHEEL.hubY / 2, WHEEL.z + sz * 5.2, 0.6, WHEEL.hubY / 2, 0.6);
    add(WHEEL.x - 5.6, WHEEL.hubY / 2, WHEEL.z + sz * 5.2, 0.6, WHEEL.hubY / 2, 0.6);
  }
  // the deck's collider is the height of the drawn deck (top 0.38), not taller:
  // a body that lands on it stands on the boards, not 30 cm above them
  add(WHEEL.x, 0.19, WHEEL.z, 10, 0.19, 7.5);

  // ---- the midway: every stall keeps its footprint solid, turned with it
  for (const stall of MIDWAY_STALLS) {
    s.push({
      pos: { x: stall.x, y: 1.35, z: stall.z },
      half: { x: stall.w / 2, y: 1.35, z: stall.d / 2 },
      rot: stall.rot || 0,
      visual: false,
    });
  }
  // ---- the tents behind them
  for (const tent of MIDWAY_TENTS) {
    add(tent.x, 1.4, tent.z, tent.r, 1.4, tent.r);
  }

  // ---- the second phase: two rides, three shops, a stage and the snack carts.
  // A turned piece is turned in the solver too, from the same table the meshes
  // are built from.
  const turn = (piece, lx, ly, lz, hx, hy, hz, yaw = 0) => {
    const c = Math.cos(piece.rot);
    const sn = Math.sin(piece.rot);
    s.push({
      pos: { x: piece.x + lx * c + lz * sn, y: ly, z: piece.z - lx * sn + lz * c },
      half: { x: hx, y: hy, z: hz },
      rot: piece.rot + yaw,
      visual: false,
    });
  };
  const L = NEW_LAND;

  // the drop tower: four legs and the shaft between them
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) turn(L.drop, sx * 2.1, 16.5, sz * 2.1, 0.3, 16.5, 0.3);
  }
  turn(L.drop, 0, 16, 0, 1.35, 16, 1.35);

  // the dodgem rink: its wall in eleven pieces, open on the hub side
  for (let i = 0; i < 12; i += 1) {
    if (i === 9) continue; // the way in
    const a = (i / 12) * TAU + 0.13;
    turn(L.dodgem, Math.cos(a) * 8.2, 0.85, Math.sin(a) * 8.2, 1.75, 0.85, 0.1, -Math.PI / 2 - a);
  }

  // the funhouse: side walls, back wall and two front panels, with the mouth
  // left open so a body can fly in through it
  for (const sx of [-1, 1]) turn(L.funhouse, sx * 4.5, 3.2, 0, 0.18, 3.2, 3.5);
  turn(L.funhouse, 0, 3.2, 3.5, 4.5, 3.2, 0.18);
  for (const sx of [-1, 1]) turn(L.funhouse, sx * 2.8, 3.2, -3.5, 1.7, 3.2, 0.2);

  // the shop, the parlour, the diner and the stage
  turn(L.gift, 0, 2.1, 0, 4.5, 2.1, 2.75);
  turn(L.scoops, 0, 2.3, 0, 3.6, 2.3, 3.6);
  turn(L.diner, 0, 2.05, 0, 5.0, 2.05, 3.0);
  turn(L.stage, 0, 0.45, 0, 3.4, 0.45, 3.4);
  turn(L.stage, 0, 1.9, 2.2, 2.8, 1.9, 0.15);

  // the snack carts: small solid bodies, so a body bounces off the counter
  for (const cart of SNACK_CARTS) turn(cart, 0, 0.8, 0, 1.15, 0.8, 0.65);

  // ---- the volcano: a real open crater. The top rim is a ring with one round
  // hole, the throat carries straight down to the chamber, and the ground mouth
  // is the only gap in the chamber wall. Every round hole is made from short
  // boxes so its edge follows the rock the player sees.
  {
    const V = VOLCANO;
    const mouthGap = (r) => Math.asin(Math.min(0.92, V.mouthHalf / r)) / RAD;
    // the chamber walls, open only at the plaza-facing mouth
    ring(V.x, V.z, V.chamber, 4.6, 4.6, 0.55, 16, {
      fromDeg: V.mouthDeg, gapHalfDeg: mouthGap(V.chamber), pad: 0.08,
    });
    // the outer rock shelves, matched to the tiers drawn below. Each ring's
    // OUTER face sits on the drawn rock surface (y 0-5: 10.0 to 9.67 m,
    // y 5-7: 9.67 to 9.5, then the 8.85 / 7.5 / 6.1 / 5.15 tiers), and each
    // one reaches in to the next tier so no shelf has a gap. Before, every
    // ring was centred on the drawn radius and so stood 0.5 m proud of the
    // rock as an invisible wall, with its 18-gon corners up to 1.1 m out.
    ring(V.x, V.z, 9.45, 2.5, 2.5, 0.5, 18, { fromDeg: V.mouthDeg, gapHalfDeg: mouthGap(9.45) });
    ring(V.x, V.z, 9.175, 6.0, 1.0, 0.325, 18, { fromDeg: V.mouthDeg, gapHalfDeg: mouthGap(9.175) });
    ring(V.x, V.z, 8.175, 8.75, 1.75, 0.675, 16);
    ring(V.x, V.z, 6.8, 13.25, 2.75, 0.7, 16);
    ring(V.x, V.z, 5.625, 18.6, 2.6, 0.475, 14);
    ring(V.x, V.z, 4.225, 23.35, 2.15, 0.925, 14);
    // the roof closes the chamber except for the circular throat, which lines
    // up with the crater opening above it
    ring(V.x, V.z, 6.18, V.roofY, 0.6, 2.83, 20);
    // the top rim is solid from the hole edge out to the last rock tier: a drop
    // that misses the hole lands on the rim, not inside an invisible mountain
    ring(V.x, V.z, (V.openR + 5.15) / 2, V.height - 0.55, 0.55, (5.15 - V.openR) / 2, 24);
  }

  // ---- the fountain at the plaza: four basin walls around open water
  const f = FOUNTAIN;
  add(f.x, 0.55, f.z - f.r, f.r, 0.55, 0.4);
  add(f.x, 0.55, f.z + f.r, f.r, 0.55, 0.4);
  add(f.x - f.r, 0.55, f.z, 0.4, 0.55, f.r);
  add(f.x + f.r, 0.55, f.z, 0.4, 0.55, f.r);
  add(f.x, 0.75, f.z, 1.1, 0.75, 1.1); // statue plinth

  // ---- the rides. Each one is solid where it is drawn: the deck a body can
  // stand on, the mast it can hit, the seats it can land in.
  add(RIDES.flyer.x, 1.4, RIDES.flyer.z, 2.2, 1.4, 2.2);
  add(RIDES.balloons.x, 1.0, RIDES.balloons.z, 2.2, 1.0, 2.2);
  add(RIDES.mill.x, 1.4, RIDES.mill.z, 2.0, 1.4, 2.0);
  // the masts above those pads were mesh only: a thrown body went straight
  // through a 33 m steel column
  add(RIDES.flyer.x, 16.5, RIDES.flyer.z, 1.05, 16.5, 1.05);
  add(RIDES.mill.x, 8.5, RIDES.mill.z, 1.45, 8.5, 1.45);
  // the balloon ride's pink column: also mesh only until phase 6, so a thrown
  // body passed through an 11 m mast
  disc(RIDES.balloons.x, 5.5, RIDES.balloons.z, 1.5, 5.5);
  // the carousel: its deck is a disc of radius 8 with its boards at y 0.95, and
  // the mast and the turning deck under the horses are solid too
  disc(RIDES.carousel.x, 0.475, RIDES.carousel.z, 8.0, 0.475);
  disc(RIDES.carousel.x, 0.7, RIDES.carousel.z, 7.4, 0.2);
  disc(RIDES.carousel.x, 3.0, RIDES.carousel.z, 1.5, 2.6);

  // the teacups: the platform the cups stand on, so a body that misses a cup
  // lands on the painted deck instead of half a metre inside it
  disc(TEACUPS.x, 0.26, TEACUPS.z, 9.05, 0.26);

  // the dodgem rink: its floor and the six cars that run on it
  disc(NEW_LAND.dodgem.x, 0.23, NEW_LAND.dodgem.z, 8.2, 0.23);

  // the drop tower: its boarding slab and the plinth round the mast foot
  add(NEW_LAND.drop.x, 0.2, NEW_LAND.drop.z, 3.7, 0.2, 3.7);
  disc(NEW_LAND.drop.x, 0.25, NEW_LAND.drop.z, 3.2, 0.25);

  // the kiddie loop: its boarding deck, the canopy posts and the rail round the
  // track, so the little coaster is a ride a body can stand on and not a drawing
  add(KIDDIE_LOOP.x, 0.17, KIDDIE_LOOP.z - KIDDIE_LOOP.radius - 1.4, 2.6, 0.17, 1.5);
  for (const sx of [-2.2, 2.2]) {
    add(KIDDIE_LOOP.x + sx, 1.3, KIDDIE_LOOP.z - KIDDIE_LOOP.radius - 1.4, 0.12, 1.3, 0.12);
  }
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * TAU;
    if (Math.abs(((a * 180) / Math.PI - 270 + 540) % 360 - 180) < 30) continue;
    const r = KIDDIE_LOOP.radius + 1.5;
    s.push({
      pos: { x: KIDDIE_LOOP.x + Math.cos(a) * r, y: 0.38, z: KIDDIE_LOOP.z + Math.sin(a) * r },
      half: { x: 0.1, y: 0.38, z: 0.1 },
      visual: false,
    });
  }

  // ---- the entrance arch and its two ticket booths, either side of the way in
  add(ARCH.x, 4.4, -ARCH.span, 0.9, 4.4, 0.9);
  add(ARCH.x, 4.4, ARCH.span, 0.9, 4.4, 0.9);
  for (const sz of [-1, 1]) {
    add(ARCH.x + 10, 1.4, sz * 11.5, 2.0, 1.4, 1.6);
  }

  // ---- the haunted manor on its own lawn: a real clear doorway cut through
  // the front wall, solid walls either side of it and a lintel above it. The
  // house stands in its own frame and is turned to face the sling, so every box
  // is placed through manorPoint and turned by the same yaw in the solver. The
  // porch posts and door leaves stay open so a body can fly in under the arch.
  {
    const O = MANOR_OPEN;
    const front = MANOR_FRONT;
    const wallX = front + O.wall / 2;
    const doorTop = O.threshold + O.height;
    const backX = 7.5;
    const sideHalf = (5.5 - O.halfW) / 2;
    const madd = (lx, y, lz, hx, hy, hz) => {
      const p = manorPoint(lx, lz);
      s.push({ pos: { x: p.x, y, z: p.z }, half: { x: hx, y: hy, z: hz }, rot: MANOR.yaw, visual: false });
    };
    // two shallow steps up to the threshold (the same boxes drawn below)
    madd(front - 1.3, 0.07, 0, 1.3, 0.07, 2.1);
    madd(front - 0.8, 0.14, 0, 0.8, 0.14, 1.8);
    // front wall left and right of the opening, and the lintel over it
    madd(wallX, 4, -(5.5 + O.halfW) / 2, O.wall / 2, 4, sideHalf);
    madd(wallX, 4, (5.5 + O.halfW) / 2, O.wall / 2, 4, sideHalf);
    madd(wallX, (doorTop + 8) / 2, 0, O.wall / 2, (8 - doorTop) / 2, O.halfW);
    // the solid house behind the shallow doorway hall
    madd((front + O.wall + backX) / 2, 4, 0, (backX - front - O.wall) / 2, 4, 5.5);
    // the offset tower and the one tall crooked chimney
    madd(6.4, 6, 3.6, 2.3, 6, 2.3);
    madd(MANOR_CHIMNEY.x, (8.1 + MANOR_CHIMNEY.top) / 2, MANOR_CHIMNEY.z, 0.72, (MANOR_CHIMNEY.top - 8.1) / 2, 0.72);
  }

  // ---- the food trucks parked along the boulevard
  // ---- the prize station: counter, back wall and the two side boards
  add(PRIZE_STATION.x, 0.65, PRIZE_STATION.z - 0.5, 4.0, 0.65, 0.5);
  add(PRIZE_STATION.x, 2.2, PRIZE_STATION.z + 0.9, 4.0, 2.2, 0.22);
  add(PRIZE_STATION.x - 3.9, 1.8, PRIZE_STATION.z + 0.2, 0.18, 1.8, 1.1);
  add(PRIZE_STATION.x + 3.9, 1.8, PRIZE_STATION.z + 0.2, 0.18, 1.8, 1.1);
  add(PRIZE_STATION.x, 2.45, PRIZE_STATION.z + 0.75, 3.9, 0.09, 0.28);
  add(PRIZE_STATION.x, 3.25, PRIZE_STATION.z + 0.75, 3.9, 0.09, 0.28);

  // ---- the outer lands: every block of every new building, the two round set
  // pieces and the rocket, turned with the piece they belong to
  s.push(...outerSolids());

  // the food trucks keep their bodies of their own: a truck that blows up has
  // to leave a gap, and a body in one shared static body could not be removed
  return s;
}

/**
 * Food stands round the ring road, from the second photograph. They come in
 * three arcades of six, each stand turned to face the road, so the midway curves
 * with the park instead of running down one side of it. The gaps between the
 * arcades are the four gateways to the big rides and the castle.
 */
const STALL_SIGNS = [
  'FRIES', 'CHICKEN', 'SODA', 'CANDY', 'DONUTS', 'HOT DOGS',
  'POPCORN', 'ICE CREAM', 'TAFFY', 'TACOS', 'LEMONADE', 'PRETZEL',
  'COTTON CANDY', 'CORN DOGS', 'FUNNEL CAKE', 'SHAKES', 'CHURROS', 'LEMON ICE',
];
const STALL_TINTS = [
  THEME_COLORS.tentA, THEME_COLORS.tentC, THEME_COLORS.tentB, THEME_COLORS.tentD, THEME_COLORS.tentA, THEME_COLORS.tentB,
  THEME_COLORS.tentC, THEME_COLORS.tentB, THEME_COLORS.tentA, THEME_COLORS.tentC, THEME_COLORS.tentD, THEME_COLORS.tentB,
  THEME_COLORS.tentA, THEME_COLORS.tentC, THEME_COLORS.tentB, THEME_COLORS.tentD, THEME_COLORS.tentA, THEME_COLORS.tentB,
];
/**
 * The midway is one street now, running east from the hub along the east spoke.
 * Food stalls line its south side, games line its north side, a food court sits
 * behind the games, and the prize booth holds the head of the lane. Every stand
 * faces the lane, so a player walking it passes counter after counter.
 */
const STREET_X = 98;
const STREET_STEP = 5.5;
const MIDWAY_STALLS = (() => {
  const out = [];
  const put = (x, z, rot, i) => out.push({
    x, z, rot, w: 4.2, d: 3.0,
    stripe: STALL_TINTS[i % STALL_TINTS.length],
    sign: STALL_SIGNS[i % STALL_SIGNS.length],
    deg: 0,
  });
  // the south side of the lane: nine food stalls, counters to the street
  for (let i = 0; i < 9; i += 1) put(STREET_X + i * STREET_STEP, -10, Math.PI, i);
  // the food court behind the games: nine more, counters to the court
  for (let i = 0; i < 9; i += 1) put(STREET_X + i * STREET_STEP, 20, 0, i + 9);
  return out;
})();

/** The big tops, behind the midway lane: four behind the food stalls and two
 *  by the prize booth, so the fairground reads as depth behind the street. */
const MIDWAY_TENTS = [
  ...[104, 116, 128, 140].map((x, i) => ({
    x, z: -20, deg: 0, rot: 0,
    r: 4.4 + (i % 2) * 0.3,
    color: [THEME_COLORS.tentA, THEME_COLORS.tentB, THEME_COLORS.tentC, THEME_COLORS.tentD][i % 4],
    cap: THEME_COLORS.stall,
  })),
  ...[{ x: 150, z: 30 }, { x: 142, z: 34 }].map((p, i) => ({
    ...p, deg: 0, rot: 0,
    r: 3.6 + i * 0.2,
    color: [THEME_COLORS.tentC, THEME_COLORS.tentA][i],
    cap: THEME_COLORS.stall,
  })),
];

/** The fountain is the hub of the circle: every path in the park starts here. */
const FOUNTAIN = { x: GARDEN.x, z: GARDEN.z, r: 4.4 };
/** The entrance arch stands in the gap in the fence, on the west side. */
const ARCH = { x: THEME_HUB.x - THEME_FENCE_R + 4, span: 8.2, height: 8.8 };

/** The haunted house: dark timber on the south-west lawn, just off the ring road,
 *  with its porch turned to face the sling. It used to stand square to the park
 *  axes in the far corner, so its door sat fifty-eight degrees off the line from
 *  the sling: outside the aim range and across the doorway at a slant. Now the
 *  house is set at a yaw of its own so the front door opens straight down a
 *  launch line, the way a manor at the end of its own walk would. Original, not
 *  a branded ride. */
const MANOR = { x: 66.7, z: -77.8, yaw: 0.6981 };
/** A point in the manor's own frame (x back into the house, z toward its left
 *  side) as a point of the park. The house, its doorway, its fence and its
 *  graveyard are all drawn and placed through this one turn, so the porch a
 *  player sees faces the sling and the trigger faces it too. */
function manorPoint(lx, lz) {
  const c = Math.cos(MANOR.yaw);
  const s = Math.sin(MANOR.yaw);
  return { x: MANOR.x + lx * c + lz * s, z: MANOR.z - lx * s + lz * c };
}
/** The manor's front face (local x), the clear doorway cut in it, and the single
 *  tall chimney the flyer comes back out of. The physics and the drawing both
 *  read these numbers, so the opening a player sees is the opening the trigger
 *  uses. The doorway is a grand double door: 3.4 m wide and 3.7 m tall, still
 *  well under the porch arch and narrower than the two bays of front wall. */
const MANOR_FRONT = -7.5;
const MANOR_OPEN = { halfW: 1.70, height: 3.7, wall: 2.0, threshold: 0.28 };
const MANOR_CHIMNEY = { x: 3.2, z: -1.35, top: 21.0 };

/**
 * The park's visitors, placed where people actually stand: queuing at the wheel,
 * watching the teacups, at the food trucks, at the game booths, and walking the
 * boulevard. Each is an ordinary NPC prop, so the street's crowd, ragdoll and
 * scare systems already know what to do with them.
 */
/**
 * The crowd stands where a crowd stands: at the gate, at every ride's queue,
 * at every midway counter, at the haunted house door and at the food court.
 * The list itself is filled in by parkVisitors() once every zone table above
 * has been read, so no guest is ever left standing in a ride's footprint.
 */
const PARK_VISITORS = [];

/**
 * The strollers. Two paced the boulevard when the park opened; the park is
 * busier now, so the crowd walks too: a ring of guests following the road, a
 * few crossing the plaza on the spokes, and a pair at each food court. Every
 * one of them is an ordinary walker on a straight beat, so the crowd system
 * already handles the panic, the startle and the knock-down.
 */
const RING_WALKERS = (() => {
  const out = [];
  // guests on the ring road, but only on the arcs the lanes leave open: the
  // midway cuts the east arc and the castle stands across the south-west one
  const BEATS = [
    45, 52, 65, 72, 85, 94, 105, 112, 125, 134, 142, 150, 158, 168,
    196, 224, 265, 272, 283, 290, 300, 308, 316, 324, 34,
  ];
  // a longer ring of walkers: the road is the one line every player takes, so
  // there is always a guest ahead on it and always one behind
  for (let i = 0; i < BEATS.length; i += 1) {
    const deg = BEATS[i];
    const span = 8;
    const a = polar(THEME_RING - 3.2, deg - span);
    const b = polar(THEME_RING - 3.2, deg + span);
    const back = i % 2 === 1;
    const from = back ? b : a;
    const to = back ? a : b;
    out.push({
      id: `parkRing${i}`,
      x: from.x, z: from.z, rotY: Math.atan2(to.z - from.z, to.x - from.x), y: 1.0,
      coat: [0xe0457e, 0x2fb9c6, 0xf0a41d, 0x7c4bd0, 0x3fb05f, 0xff9ac4][i % 6],
      pants: [0x2f4f72, 0x33383f, 0x2b3038, 0x30353d][i % 4],
      look: ['parkAdult', 'parkAdultF', 'parkTourist', 'parkKid', 'parkKidPink'][i % 5],
      walk: { from: { x: from.x, y: 1.0, z: from.z }, to: { x: to.x, y: 1.0, z: to.z }, speed: 0.1 + (i % 3) * 0.02 },
    });
  }
  // four guests walking the entry court: from the gate to the castle steps
  for (let i = 0; i < 4; i += 1) {
    const a = { x: -18 + i * 4, z: 6 - i * 3 };
    let b = { x: 34 - i * 2, z: -20 - i * 5 };
    if (i === 2) b = { x: 31, z: -25 };
    if (i === 3) b = { x: 20, z: -20 };
    const back = i % 2 === 1;
    const from = back ? b : a;
    const to = back ? a : b;
    out.push({
      id: `parkSpoke${i}`,
      x: from.x, z: from.z, rotY: Math.atan2(to.z - from.z, to.x - from.x), y: 1.0,
      coat: [0x37b6e8, 0xff6b4a, 0x9b7ad8, 0x3fb05f][i],
      pants: [0x2f343c, 0x2b3038][i % 2],
      look: ['parkTourist', 'parkAdult', 'parkAdultF', 'parkKid'][i],
      walk: { from: { x: from.x, y: 1.0, z: from.z }, to: { x: to.x, y: 1.0, z: to.z }, speed: 0.11 },
    });
  }
  // two at the food court, drifting between the trucks
  for (let i = 0; i < 2; i += 1) {
    const deg = 85 + i * 120;
    const a = polar(THEME_RING + 6, deg - 7);
    const b = polar(THEME_RING + 6, deg + (i === 1 ? 2 : 7));
    out.push({
      id: `parkFood${i}`,
      x: a.x, z: a.z, rotY: Math.atan2(b.z - a.z, b.x - a.x), y: 1.0,
      coat: [0xff9ac4, 0x2fb9c6][i],
      pants: 0x2f343c,
      look: ['parkAdultF', 'parkAdult'][i],
      walk: { from: { x: a.x, y: 1.0, z: a.z }, to: { x: b.x, y: 1.0, z: b.z }, speed: 0.08 },
    });
  }
  return out;
})();

/* Phase 17: moving guest clusters on the circular path. Only the arcs the
 * clearance grid left open are used (9.5-19 deg and 238-254.5 deg), so the
 * new strollers do not walk through a prop, a booth or a standing visitor. */
const RING_CLUSTERS = [
  { deg: 11.8, span: 1.8, back: false, coat: 0x2fb9c6, pants: 0x2f4f72, look: 'parkAdult' },
  { deg: 16.9, span: 1.8, back: true, coat: 0xff9ac4, pants: 0x33383f, look: 'parkKidPink', stops: [{ t: 0.5, wait: 0.9 }] },
  { deg: 241.0, span: 1.8, back: false, coat: 0xf0a41d, pants: 0x2b3038, look: 'parkTourist' },
  { deg: 246.2, span: 1.8, back: true, coat: 0x7c4bd0, pants: 0x30353d, look: 'parkAdultF', stops: [{ t: 0.55, wait: 1.1 }] },
  { deg: 251.5, span: 1.8, back: false, coat: 0x3fb05f, pants: 0x2f4f72, look: 'parkKid' },
];
for (let i = 0; i < RING_CLUSTERS.length; i += 1) {
  const c = RING_CLUSTERS[i];
  const a = polar(THEME_RING - 3.2, c.deg - c.span);
  const b = polar(THEME_RING - 3.2, c.deg + c.span);
  const from = c.back ? b : a;
  const to = c.back ? a : b;
  RING_WALKERS.push({
    id: `parkRingCluster${i}`,
    x: from.x, z: from.z, rotY: Math.atan2(to.z - from.z, to.x - from.x), y: 1.0,
    coat: c.coat, pants: c.pants, look: c.look,
    activity: 'stroll',
    walk: {
      from: { x: from.x, y: 1.0, z: from.z }, to: { x: to.x, y: 1.0, z: to.z },
      speed: 0.075 + (i % 3) * 0.011,
      ...(c.stops ? { stops: c.stops.map((s) => ({ ...s })) } : {}),
    },
  });
}

const PARK_WALKERS = [
  {
    id: 'parkWalk1', x: -22, z: 5.2, rotY: 0, coat: 0xff9ac4, pants: 0x2f343c, look: 'parkTourist',
    walk: { from: { x: -22, y: 1.0, z: 5.2 }, to: { x: 16, y: 1.0, z: 5.2 }, speed: 0.12 },
  },
  {
    id: 'parkWalk2', x: 16, z: -5.2, rotY: Math.PI, coat: 0x2fb9c6, pants: 0x33383f, look: 'parkAdult',
    walk: { from: { x: 16, y: 1.0, z: -5.2 }, to: { x: -22, y: 1.0, z: -5.2 }, speed: 0.1 },
  },
  ...RING_WALKERS,
];

/*
 * The costume characters. Each is an ordinary visitor body with a big fluffy head
 * and a padded suit hung on it, so the crowd, the ragdoll and the scoring treat a
 * mascot exactly like the guest standing next to it. They stand where the park is
 * busiest, so a flyer cannot miss them.
 */
const PARK_MASCOTS = [
  // at the gate, waving people in
  { id: 'mascotBunny1', name: 'BUNNY', mascot: 'bunny', x: 12.0, z: 12.0, rotY: -Math.PI * 0.55, coat: 0xf6f1ea, pants: 0xe7e0d6, look: 'parkAdult',
    walk: { from: { x: 12.0, y: 1.0, z: 12.0 }, to: { x: 24.0, y: 1.0, z: 12.0 }, speed: 0.09 } },
  // the midway: one at the mouth of the lane, one at the prize booth
  { id: 'mascotWasp1', name: 'WASP', mascot: 'wasp', x: 92.0, z: 6.0, rotY: Math.PI * 0.9, coat: 0xffcc2e, pants: 0xf0b429, look: 'parkAdult',
    walk: { from: { x: 92.0, y: 1.0, z: 6.0 }, to: { x: 92.0, y: 1.0, z: -6.0 }, speed: 0.09 } },
  { id: 'mascotCow2', name: 'COW', mascot: 'cow', x: 146.0, z: 6.0, rotY: Math.PI, coat: 0xf4f1ea, pants: 0xd8d3c8, look: 'parkAdult', activity: 'mascotWalk',
    walk: { from: { x: 146.0, y: 1.0, z: 6.0 }, to: { x: 148.7, y: 1.0, z: -0.5 }, speed: 0.075, stops: [{ t: 0.5, wait: 1.2 }] } },
  // the ride district: one at the wheel's queue, one at the family rides
  { id: 'mascotElf1', name: 'ELF', mascot: 'elf', x: 76.0, z: 70.0, rotY: Math.PI * 0.15, coat: 0x3fa05a, pants: 0x2f8a4e, look: 'parkKid',
    walk: { from: { x: 76.0, y: 1.0, z: 70.0 }, to: { x: 90.0, y: 1.0, z: 70.0 }, speed: 0.1 } },
  { id: 'mascotBunny2', name: 'BUNNY', mascot: 'bunny', x: 66.0, z: 24.0, rotY: -Math.PI * 0.35, coat: 0xf6f1ea, pants: 0xe7e0d6, look: 'parkAdultF', activity: 'mascotWalk',
    walk: { from: { x: 66.0, y: 1.0, z: 24.0 }, to: { x: 72.5, y: 1.0, z: 26.7 }, speed: 0.08, stops: [{ t: 0.55, wait: 0.9 }] } },
  // haunted hollow: one at the manor walk, one on the front lawn
  { id: 'mascotCow1', name: 'COW', mascot: 'cow', ...manorPoint(-17.4, 4.4), rotY: Math.PI * 0.85, coat: 0xf4f1ea, pants: 0xd8d3c8, look: 'parkAdultF',
    walk: { from: { ...manorPoint(-17.4, 4.4), y: 1.0 }, to: { ...manorPoint(-11.6, 0.7), y: 1.0 }, speed: 0.08 } },
  { id: 'mascotWasp2', name: 'WASP', mascot: 'wasp', ...manorPoint(-9.0, -12.6), rotY: 0.9, coat: 0xffcc2e, pants: 0xf0b429, look: 'parkKid', activity: 'mascotWalk',
    walk: { from: { ...manorPoint(-9.0, -12.6), y: 1.0 }, to: { ...manorPoint(-4.0, -10.8), y: 1.0 }, speed: 0.08 } },
  // either side of the sling, where a flyer waits for the pull
  { id: 'mascotElf2', name: 'ELF', mascot: 'elf', x: 26.0, z: 11.5, rotY: -1.5, coat: 0x3fa05a, pants: 0x2f8a4e, look: 'parkAdult', activity: 'mascotWalk',
    walk: { from: { x: 26.0, y: 1.0, z: 11.5 }, to: { x: 23.3, y: 1.0, z: 18.0 }, speed: 0.085, stops: [{ t: 0.5, wait: 1.0 }] } },
  { id: 'mascotBunny3', name: 'BUNNY', mascot: 'bunny', x: 26.0, z: -11.5, rotY: 1.5, coat: 0xf6f1ea, pants: 0xe7e0d6, look: 'parkTourist', activity: 'mascotWalk',
    walk: { from: { x: 26.0, y: 1.0, z: -11.5 }, to: { x: 21.1, y: 1.0, z: -6.6 }, speed: 0.08 } },
];

function createParkVisitors(RAPIER, world, crowdDensity = 1) {
  const npcs = [];
  // Same deterministic thinning the water park uses: the mascots always stay,
  // and the rest of the crowd keeps a steady share of the spots.
  const open = (n) => {
    if (crowdDensity >= 1) return true;
    return ((Math.imul(n, 2654435761) >>> 0) % 1000) < crowdDensity * 1000;
  };
  const add = (def, i, walk) => {
    const pos = { x: def.x, y: def.y ?? 1.0, z: def.z };
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z),
    );
    const half = { x: 0.22, y: 0.95, z: 0.2 };
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setFriction(0.8).setRestitution(0.05),
      body,
    );
    const rot = def.rotY || 0;
    npcs.push({
      id: def.id || `parkVisitor${i}`,
      type: 'npc',
      name: def.name || 'VISITOR',
      pos,
      home: { pos: { ...pos }, rot: { x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) } },
      body,
      colliders: [collider],
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half }],
      half,
      density: 16,
      color: def.coat,
      coat: def.coat,
      pants: def.pants,
      look: def.look,
      kinematic: true,
      npc: true,
      poseY: def.posY ?? null,
      // a beat needs its start: the walk update advances `t` from 0 to 1 and
      // back, and without it every park walker stood still at a NaN position
      walk: walk ? { t: 0, dir: 1, ...walk } : null,
      sit: false,
      activity: def.activity || null,
      animIdle: def.animIdle || null,
      gear: null,
      mascot: def.mascot || null,
      bonus: def.mascot ? 2000 : 0,
      hits: 0,
      lastHit: -99,
      prev: { x: 0, y: 0, z: 0 },
      park: true,
    });
  };
  PARK_VISITORS.forEach((def, i) => { if (open(i + 1)) add(def, i, null); });
  PARK_MASCOTS.forEach((def, i) => add(def, PARK_VISITORS.length + i, def.walk || null));
  PARK_WALKERS.forEach((def, i) => { if (open(i + 11)) add(def, PARK_VISITORS.length + PARK_MASCOTS.length + i, def.walk); });
  return npcs;
}

/** The prize station: a wide booth of shelves, plush and oversized toys, at the
 *  head of the midway lane where the games end and the prizes are handed out. */
const PRIZE_STATION = { x: 148, z: 18 };

/** The toys themselves are ordinary props: light bodies that roll, bounce and go
 *  up with the tent when something explodes beside them. */
function createPrizeToys(RAPIER, world) {
  const toys = [];
  const { x, z } = PRIZE_STATION;
  const add = (tx, ty, tz, type, color, half, id, name, density) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(tx, ty, tz)
        .setLinearDamping(0.2)
        .setAngularDamping(0.35),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
        .setDensity(density)
        .setFriction(0.55)
        .setRestitution(0.34),
      body,
    );
    toys.push({
      id,
      type,
      name,
      pos: { x: tx, y: ty, z: tz },
      half,
      boxes: [{ half, offset: { x: 0, y: 0, z: 0 } }],
      color,
      density,
      // a prize is worth something to hit, and the street's prop scoring pays it
      bonus: half.y > 0.6 ? 900 : 500,
      body,
      colliders: [collider],
    });
  };
  // beach balls on the counter, then the shelf above them
  const ballTones = [0xe0457e, 0x2fb9c6, 0xf0a41d, 0x7c4bd0, 0x3fb05f];
  for (let i = 0; i < 5; i += 1) {
    add(x - 2.6 + i * 1.3, 1.62, z - 0.45, 'ball', ballTones[i], { x: 0.3, y: 0.3, z: 0.3 }, `prizeBall${i}`, 'BEACH BALL', 5);
  }
  // stuffed animals on the top shelf, including two oversized ones at the ends
  for (let i = 0; i < 3; i += 1) {
    // on the shelf, not in the back wall: the shelf's own front edge is at 22.02
    add(x - 1.5 + i * 1.5, 3.45, z + 0.35, 'floatToy', [0xf0a41d, 0xe0457e, 0x3fb05f][i], { x: 0.34, y: 0.42, z: 0.3 }, `prizeToy${i}`, 'STUFFED BEAR', 4);
  }
  // the giant plush stand on the counter (top 1.3), not sunk into it
  add(x - 3.1, 2.12, z - 0.6, 'floatToy', 0xe0457e, { x: 0.62, y: 0.8, z: 0.55 }, 'prizeBig1', 'GIANT TEDDY', 3.2);
  add(x + 3.1, 2.12, z - 0.6, 'floatToy', 0x2fb9c6, { x: 0.62, y: 0.8, z: 0.55 }, 'prizeBig2', 'GIANT PANDA', 3.2);
  return toys;
}

/** The booth: a wide stall of shelves, with a big sign and a row of bulbs. */
function buildPrizeStation(root) {
  const C = THEME_COLORS;
  const { x, z } = PRIZE_STATION;
  const g = new THREE.Group();
  g.name = 'prize-station';

  // back wall in wide stripes, side boards and the counter
  for (let i = 0; i < 8; i += 1) {
    g.add(boxMesh(1.0, 4.0, 0.22, i % 2 ? C.tentA : C.stall, x - 3.5 + i, 2.2, z + 0.9, { shadow: false }));
  }
  for (const sx of [-1, 1]) {
    g.add(boxMesh(0.36, 3.6, 2.2, C.tentB, x + sx * 3.9, 1.8, z + 0.2));
  }
  g.add(boxMesh(8.2, 1.3, 1.0, C.stall, x, 0.65, z - 0.5));
  g.add(boxMesh(8.4, 0.14, 1.1, C.gold, x, 1.33, z - 0.5, { shadow: false }));
  // two shelves of prizes
  for (const sy of [2.45, 3.25]) {
    g.add(boxMesh(7.8, 0.18, 0.56, 0xd9cdb8, x, sy, z + 0.75, { shadow: false }));
    g.add(boxMesh(7.8, 0.06, 0.06, C.gold, x, sy + 0.12, z + 0.47, { shadow: false }));
  }
  // a striped canopy over the counter
  for (let i = 0; i < 8; i += 1) {
    const panel = boxMesh(1.0, 0.12, 1.7, i % 2 ? C.tentC : C.stall, x - 3.5 + i, 4.45, z - 0.1);
    panel.rotation.x = -0.2;
    g.add(panel);
  }
  // the sign, lit, over the canopy
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 1.2),
    new THREE.MeshBasicMaterial({ map: boardTexture('PRIZES!') }),
  );
  sign.rotation.y = Math.PI;
  sign.position.set(x, 5.3, z - 0.9);
  g.add(sign);
  for (let i = 0; i < 9; i += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.set(x - 4 + i, 4.62, z - 0.95);
    g.add(bulb);
  }
  // a bunting line across the front
  for (let i = 0; i < 10; i += 1) {
    g.add(boxMesh(0.26, 0.34, 0.04, i % 2 ? C.tentD : C.tentB, x - 4 + i * 0.9, 3.9 - Math.sin((i / 9) * Math.PI) * 0.35, z - 1.0, { shadow: false }));
  }
  root.add(g);
}

/** Food trucks on the boulevard, the way the midway feeds people. */
/** Five food trucks parked behind the midway's food court, nose to the lane. */
const FOOD_TRUCKS = [
  { x: 100, z: 30, color: 0x2fb9c6, sign: 'BURGERS', rot: 0 },
  { x: 106.4, z: 30, color: 0xe0457e, sign: 'TACOS', rot: 0 },
  { x: 112.8, z: 30, color: 0xf0a41d, sign: 'SHAKES', rot: 0 },
  { x: 119.2, z: 30, color: 0x7c4bd0, sign: 'PIZZA', rot: 0 },
  { x: 125.6, z: 30, color: 0x3fb05f, sign: 'JUICE', rot: 0 },
];

/* ---- the second phase of the park -----------------------------------------
 * Two more rides, a show stage, three shops, three snack carts and two stacks
 * of things to knock down. Every position comes from a clearance pass over the
 * older layout, so nothing here stands on a stand, a tent, a tree or a ride.
 */

/**
 * The new landmarks. Each is a point on the circle plus the yaw that turns its
 * front (its local -Z) toward the hub, the same convention as the stands. The
 * gap between them and the older pieces is at least three metres everywhere.
 */
const NEW_LAND = {
  // the ride district: the drop tower on its east rim, the dodgem rink on the
  // family ring, the funhouse on the west of the family ring
  drop: { ...polar(86, 38), deg: 38, rot: faceHub(38) },
  dodgem: { ...polar(39, 60), deg: 60, rot: faceHub(60) },
  funhouse: { ...polar(36, 150), deg: 150, rot: faceHub(150) },
  // the shops: ice cream and the gift shop either side of the main gate
  scoops: { x: 2, z: 24, deg: 0, rot: Math.PI },
  gift: { x: -14, z: 24, deg: 0, rot: Math.PI },
  // the diner at the mouth of the midway, and the bandstand on the plaza
  diner: { x: 88, z: 18, deg: 0, rot: 0 },
  stage: { ...polar(26, 150), deg: 150, rot: faceHub(150) },
};

/** Three snack carts on the midway lane, between the stalls and the court. */
const SNACK_CARTS = [
  { x: 110, z: 14.4, sign: 'POPCORN', color: 0xf0a41d, treat: 'popcorn', rot: 0 },
  { x: 126, z: -14.4, sign: 'PRETZELS', color: 0xd2452c, treat: 'pretzel', rot: Math.PI },
  { x: 142, z: 14.4, sign: 'LEMONADE', color: 0x3fb05f, treat: 'jug', rot: 0 },
  // the ride district's own carts, at its gate
  { x: 62, z: 44, sign: 'CANDY FLOSS', color: 0xe05a8f, treat: 'cotton', rot: Math.PI },
  { x: 98, z: 44, sign: 'ICE LOLLY', color: 0x37b6e8, treat: 'lolly', rot: 0 },
];

/** Two stacks of crates, pots and tins in the middle of the lane: the player can
 *  score without a slingshot, because a body thrown into a stack scatters it. */
const SMASH_SPOTS = [
  { x: 106, z: 0, deg: 0 },
  { x: 130, z: 0, deg: 0 },
];

/** Live state of each food truck: a truck only blows when something explosive
 *  reaches it, never on its own. */
const foodTruckState = [];
const foodTruckMeshes = [];
const foodTruckBodies = [];
let truckWorld = null;
let truckRapier = null;

function addTruckBody(i) {
  const truck = FOOD_TRUCKS[i];
  const rot = truck.rot || 0;
  const body = truckWorld.createRigidBody(
    truckRapier.RigidBodyDesc.fixed()
      .setTranslation(truck.x, 1.5, truck.z)
      .setRotation({ x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) }),
  );
  truckWorld.createCollider(
    truckRapier.ColliderDesc.cuboid(2.6, 1.5, 1.15).setFriction(0.9).setRestitution(0.04),
    body,
  );
  foodTruckBodies[i] = body;
}

function createFoodTruckBodies(RAPIER, world) {
  truckRapier = RAPIER;
  truckWorld = world;
  foodTruckBodies.length = 0;
  for (let i = 0; i < FOOD_TRUCKS.length; i += 1) addTruckBody(i);
}

/** The rides whose parts are drawn on the scene's clock rather than the solver's:
 *  the dodgem cars and the drop tower's cabin. The scene builder fills this in;
 *  the level then puts a kinematic body under each drawn part, so a body that
 *  lands on a dodgem meets the car it can see. */
const MOVING_RIDES = { dodgem: null, drop: null, balloon: null };

/** The teacup ride: a wide platform with eight cups on the family ring of the
 *  ride district, west of the carousel. */
const TEACUPS = { ...polar(38, 122), ring: 6.2, cups: 8, radius: 9.2 };

/** Live state of the teacups, shared by the physics and the meshes: the platform
 *  angle, each cup's own spin and where every cup is in the world right now. */
const teacups = {
  angle: 0,
  spin: [],
  cups: [],
  bodies: [],
};

/** Live state of the big wheel: the rim angle, and where every gondola hangs. */
const ferris = {
  angle: 0,
  cabins: [],
  bodies: [],
  seats: [],
  meshes: [],
  spin: null,
};

/** The kiddie coaster: a bright little circle on the outer ring of the ride
 *  district, west of the big wheel and low enough to see the whole loop. */
const KIDDIE_LOOP = { ...polar(84, 108), radius: 7 };

/**
 * The volcano: the mountain at the east end of the ride district. Its mouth
 * faces the hub, the chamber inside is open, and the roof has a hole over the
 * lava, so a body thrown up by the eruption leaves through the crater.
 */
const VOLCANO = {
  ...polar(84, 53),
  r: 9.6,
  height: 26,
  openR: 3.3,       // the open crater and the hole cut straight down from it
  chamber: 6.9,
  roofY: 9.4,
  mouthDeg: 233,    // the ground-level mouth, toward the plaza
  mouthHalf: 2.35,  // half the clear width of that mouth
  trigger: 3.45,    // one column under the crater, from the chamber floor to the open rim
  triggerTop: 25.85, // just under the visible rim top (height 26): the opening is the trigger
};

/** The coaster that runs round the volcano, on the same table as the mountain. */
const VOLCANO_RACER = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * TAU;
  const lift = i % 4 === 0 ? 6.2 : i % 2 === 0 ? 2.4 : 0.6;
  return {
    x: VOLCANO.x + Math.cos(a) * 11.5,
    y: 6.8 + lift,
    z: VOLCANO.z + Math.sin(a) * 11.5,
  };
});

/** The flat rides of the ride district: four on the outer ring round the big
 *  wheel, the carousel and the funhouse on the family ring inside the road. */
const RIDES = {
  flyer: polar(84, 70), // the swing tower, east of the wheel
  balloons: polar(84, 124), // the balloon gondolas, west of the wheel
  mill: polar(82, 138), // the windmill swings, on the west rim
  carousel: polar(34, 90), // the striped carousel, on the family ring
};

/**
 * The big coaster: a red track that weaves in and out across the whole park, the
 * way a real park's coaster threads between its lands. It leaves the station by
 * the fence, dives in over the ring road, turns over the middle of the park, and
 * runs back out: [degrees round the hub, metres from the hub, rail height].
 * The heights are the hills of a real circuit, and the low points are all where
 * the track crosses open lawn, so the train never passes through a building.
 * The posts are dropped wherever the ground below is road or a ride (see
 * `ringPostOk`), so the track stands on the lawns it crosses.
 */
const COASTER_KEYS = [
  [0, 99, 10], // the station, by the east fence
  [12, 99, 12],
  [25, 89, 14], // in over the midway's far end
  [45, 68, 17],
  [75, 48, 20], // over the inner lawn, east of the hub
  [95, 46, 20], // the deepest dive, north of the castle
  [115, 52, 19],
  [135, 60, 17],
  [150, 82, 15], // back out across the ride district
  [168, 98, 13],
  [190, 100, 12], // the west fence, high over Frontierland
  [212, 97, 14],
  [232, 76, 18], // in over the hub lawn
  [250, 57, 20],
  [265, 50, 19], // over the jungle camp, south of the castle
  [282, 54, 18],
  [300, 70, 16],
  [315, 78, 14],
  [330, 96, 12], // out past Moon Port's gate
  [345, 100, 11],
];
const COASTER_PLAN = COASTER_KEYS;
// Phase 16: cycle the closed track so the station stands on the west-north-west
// fence at deg 168, inside the sling's throw (about 23 m from the launch tower).
// The loop is closed, so a cyclic shift is the same track with a new point 0.
const COASTER_STATION_DEG = 168;
const COASTER = (() => {
  const pts = COASTER_PLAN.map(([deg, r, y]) => {
    const p = polar(r, deg);
    return { x: p.x, y, z: p.z };
  });
  const k = Math.max(0, COASTER_KEYS.findIndex(([deg]) => deg === COASTER_STATION_DEG));
  return pts.slice(k).concat(pts.slice(0, k));
})();

/** How long a coaster waits at its station, in seconds, and the lap times. */
export const COASTER_HOLD = 5;
/** Extra upward speed a deliberate OUCH lunge gets to clear a coaster car's rim. */
export const COASTER_LUNGE_LIFT = 5.5;

/**
 * Phase 16 — one shared cart shape for the drawing, the physical walls and the
 * rotating seat sensors. Local +z is forward along the track, +y is up and +x
 * is the loading-platform (open) side. The clear inner width grew from 1.60 m
 * to 1.96 m (+22.5%); the two seat sensors together cover 1.92 m (+20%).
 */
export const COASTER_CART = Object.freeze({
  previousOpenWidth: 1.60,
  openWidth: 1.96,
  innerHalfW: 0.98,
  innerHalfZ: 1.28,
  wall: 0.16,
  outerHalfW: 1.14,
  outerHalfZ: 1.44,
  floorTop: 0.34,
  floorThick: 0.16,
  sideTop: 1.55,
  frontTop: 0.98,
  backTop: 1.88,
  sillTop: 0.62,
  sideGapCenter: -0.35, // open side gate sits alongside both seat buckets
  sideGapHalf: 0.74, // 1.48 m open side gate in the platform-side panel
  seatX: 0.485,
  seatY: 0.88,
  seatZ: -0.60,
  seatHalfW: 0.495,
  seatHalfZ: 0.46,
  seatLow: -0.52,
  seatHigh: 0.74,
});

/** The lit loading platform beside each station (local to the station frame). */
export const COASTER_STATION = Object.freeze({
  deckX: 2.78,
  deckHalfX: 1.30,
  deckHalfZ: 4.70,
  deckTop: 0.84,
  deckThick: 0.28,
});

/**
 * Phase 11 — the last-seat prototype beside the Big Coaster station, in
 * station-local metres (x = platform side, +z = forward toward the sling, y
 * from the track point at the station). One table feeds the drawing, the
 * physics collider and the tests, so the canopy bulbs, the lit seat back and
 * the sprung luggage scale can never drift apart.
 */
export const COASTER_SEAT_PROTO = Object.freeze({
  rideId: 'ring',
  rideName: 'BIG COASTER',
  seatCar: 0,
  canopy: { x0: -1.9, x1: 2.5, z0: -2.6, z1: 2.6, y: 3.55, thick: 0.18 },
  bulbs: { n: 5, y: 3.30, z: 2.66, x: [-1.5, -0.65, 0.2, 1.05, 1.9], r: 0.135 },
  scale: {
    x: 2.55, y: 1.79, z: 4.05,
    half: { x: 0.55, y: 0.95, z: 0.38 },
    deckTop: 0.84,
  },
  boardingStrip: { z: -0.35, len: 1.72 },
});

/** A station-local point in world space, on the same frame the station group uses. */
export function stationLocalToWorld(ride, x, y, z) {
  const p0 = ride.curve.getPointAt(0);
  const tan = ride.curve.getTangentAt(0);
  const yaw = Math.atan2(tan.x, tan.z);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { x: p0.x + x * c + z * s, y: p0.y + y, z: p0.z - x * s + z * c };
}

/**
 * The station access ramps, in the same station-local frame as the platform.
 * A low station (Loop) gets one straight ramp from the ground. The high station
 * (Big) gets a three-flight switchback ramp tower outside the platform. Both
 * the drawing and the static colliders are built from this one list.
 */
export function coasterStationAccess(baseY) {
  const S = COASTER_STATION;
  const ground = -baseY;
  const ramps = [];
  const pads = [];
  const addRamp = (x, width, zLow, yLow, zHigh, yHigh) => {
    const dz = zHigh - zLow;
    const run = Math.abs(dz);
    const rise = yHigh - yLow;
    const len = Math.hypot(run, rise);
    const slope = dz === 0 ? 0 : rise / dz;
    ramps.push({
      x, width, halfY: 0.08, len, rotX: -Math.atan(slope),
      y: (yLow + yHigh) / 2, z: (zLow + zHigh) / 2,
      zLow, zHigh, yLow, yHigh,
    });
  };
  const x0 = S.deckX + S.deckHalfX + 0.82; // inner edge is flush with the deck edge
  if (baseY <= 3) {
    // one ramp along the platform side, from ground at +z up to the deck end
    const rise = S.deckTop - ground;
    const run = Math.max(3.8, rise / 0.62);
    addRamp(x0, 1.64, S.deckHalfZ + run, ground, S.deckHalfZ, S.deckTop);
  } else {
    const total = S.deckTop - ground;
    const flights = 3;
    const rise = total / flights;
    const xs = [x0, x0 + 1.44, x0 + 2.88];
    const zs = [[8.0, 1.6], [1.6, -4.8], [-4.8, 1.6]]; // ground -> top -> bottom -> top junction
    for (let i = 0; i < flights; i += 1) {
      const yBottom = ground + i * rise;
      const [za, zb] = zs[i];
      addRamp(xs[i], 1.64, za, yBottom, zb, yBottom + rise);
      if (i < flights - 1) {
        pads.push({ x: (xs[i] + xs[i + 1]) / 2, y: yBottom + rise - 0.07, z: zb, halfX: 1.24, halfY: 0.07, halfZ: 0.78 });
      }
    }
    // the last flight arrives at a top landing that reaches the platform edge
    const deckOuter = S.deckX + S.deckHalfX;
    const topOuter = xs[2] + 0.82;
    pads.push({ x: (deckOuter + topOuter) / 2, y: S.deckTop - 0.07, z: 1.6, halfX: (topOuter - deckOuter) / 2, halfY: 0.07, halfZ: 0.84 });
  }
  return { ramps, pads, ground };
}

/**
 * The LOOP COASTER: the park's second big track, on the south-east lawn. It has
 * a ground-level station, a 17 m lift, a steep drop, a vertical loop and a
 * barrel roll, so a rider can be carried upside down and thrown clear.
 * Points run in travel order and point 0 is the station.
 */
const LOOP_COASTER = (() => {
  const pts = [
    { x: 110, y: 1.8, z: -62 }, { x: 116, y: 1.8, z: -62 },
    { x: 122, y: 2.2, z: -63 }, { x: 127, y: 5, z: -66 },
    { x: 129, y: 10, z: -70 }, { x: 129, y: 16, z: -75 },
    { x: 127, y: 17, z: -79 }, { x: 124, y: 11, z: -83 },
    { x: 120, y: 4, z: -86 }, { x: 114, y: 2.6, z: -86 },
  ];
  // the vertical loop: entered heading west, up the near side, over the top and
  // back down, with a two metre drift in z so the spline never folds on itself
  const cx = 106;
  const cy = 8.5;
  const R = 6;
  for (let k = 0; k < 12; k += 1) {
    const phi = (k / 12) * Math.PI * 2;
    pts.push({ x: cx - R * Math.sin(phi), y: cy - R * Math.cos(phi), z: -86 + (2 * phi) / (Math.PI * 2) });
  }
  pts.push({ x: 99, y: 3, z: -85 }, { x: 95, y: 5, z: -83 }, { x: 93, y: 8, z: -80 }, { x: 93, y: 12, z: -76 });
  // the barrel roll: a helix round the line of travel, twelve metres long, so
  // the car is upside down in the middle of it
  const rollY = 11.2;
  const rollR = 3.2;
  for (let k = 0; k <= 8; k += 1) {
    const th = (k / 8) * Math.PI * 2;
    pts.push({ x: 95 + (12 * k) / 8, y: rollY + rollR * Math.cos(th), z: -75 - rollR * Math.sin(th) });
  }
  pts.push({ x: 111, y: 12, z: -73 }, { x: 113, y: 9, z: -69 }, { x: 111, y: 5, z: -65 }, { x: 107, y: 2.6, z: -62 });
  return pts;
})();
// Phase 16: start the same circuit on the exit straight (control point 22), facing
// the sling, and omit the two old station-hairpin points (0 and 38). The lift,
// loop and barrel roll are unchanged; the low nose and open loading side now face
// the launch platform instead of the high back wall.
const LOOP_ROUTE = [
  ...LOOP_COASTER.slice(22, 26),
  ...LOOP_COASTER.slice(26, 38),
  ...LOOP_COASTER.slice(1, 22),
];

/** The two coasters a rider can board, with their lap times in seconds. */
const COASTER_RIDES = {
  ring: { id: 'ring', points: COASTER, cars: 4, gap: 0.025, lap: 59, name: 'BIG COASTER', rail: 0xd6343f, car: 0xd6343f, carAlt: 0xf0a41d, station: { x: -15.86, z: 20.38 } },
  loop: { id: 'loop', points: LOOP_ROUTE, cars: 3, gap: 0.08, lap: 34, name: 'LOOP COASTER', rail: 0x2fb9c6, car: 0x2fb9c6, carAlt: 0xffd75e, station: { x: 99, z: -85 } },
};

/** The car groups each coaster draws, so a ride can drive the meshes it owns. */
const coasterCars = {};
/** Live station clocks shared with the visible dispatch cue. */
const coasterStates = {};

/** Every ride in this park that makes a noise, with the radius its sound
 *  carries. Built from the ride tables above, so a ride that moves takes its
 *  sound with it and the mixer can never point at an empty lawn. */
export const THEME_RIDE_SOUNDS = (() => {
  const spots = [
    // the big wheel: a motor you hear before you see the cabins
    { kind: 'wheel', x: WHEEL.x, z: WHEEL.z, radius: 54 },
    // the teacups play their own little waltz
    { kind: 'teacup', x: TEACUPS.x, z: TEACUPS.z, radius: 34 },
    // the carousel is a calliope: the tune carries further than the motor
    { kind: 'carousel', x: RIDES.carousel.x, z: RIDES.carousel.z, radius: 38 },
    { kind: 'swing', x: RIDES.flyer.x, z: RIDES.flyer.z, radius: 36 },
    { kind: 'swing', x: RIDES.mill.x, z: RIDES.mill.z, radius: 32 },
    { kind: 'wheel', x: RIDES.balloons.x, z: RIDES.balloons.z, radius: 30 },
    // the ride district: the drop tower's brake hiss carries a long way
    { kind: 'drop', x: NEW_LAND.drop.x, z: NEW_LAND.drop.z, radius: 50 },
    { kind: 'dodgem', x: NEW_LAND.dodgem.x, z: NEW_LAND.dodgem.z, radius: 30 },
    { kind: 'funhouse', x: NEW_LAND.funhouse.x, z: NEW_LAND.funhouse.z, radius: 28 },
    // the small tracks: scenery, but they still rattle
    { kind: 'coaster', x: KIDDIE_LOOP.x, z: KIDDIE_LOOP.z, radius: 20 },
  ];
  // the midway: the games lane calling, the prize booth and the bandstand
  spots.push({ kind: 'games', x: 104, z: 0, radius: 26 });
  spots.push({ kind: 'games', x: 124, z: 0, radius: 26 });
  spots.push({ kind: 'games', x: 142, z: 0, radius: 24 });
  spots.push({ kind: 'prize', x: PRIZE_STATION.x, z: PRIZE_STATION.z, radius: 24 });
  spots.push({ kind: 'band', x: NEW_LAND.stage.x, z: NEW_LAND.stage.z, radius: 30 });
  // the manor keeps its own weather: wind, a creak and a scream in the fog
  spots.push({ kind: 'haunted', x: MANOR.x, z: MANOR.z, radius: 36 });
  // the volcano's low rumble: heard before the glowing rim comes into view
  spots.push({ kind: 'volcano', x: VOLCANO.x, z: VOLCANO.z, radius: 40 });
  // the park express, six beats round its own ring
  for (let i = 0; i < 6; i += 1) {
    const p = polar(109, i * 60);
    spots.push({ kind: 'train', x: p.x, z: p.z, radius: 24 });
  }
  // the volcano racer, on its little cone of track
  for (let i = 0; i < VOLCANO_RACER.length; i += 2) {
    const p = VOLCANO_RACER[i];
    spots.push({ kind: 'coaster', x: p.x, z: p.z, radius: 16 });
  }
  return spots;
})();

/**
 * What the player hears of the park's rides from one point.
 *
 * Every ride inside its own radius is heard: quieter with the square of the
 * distance, duller with it, and panned to the side of the screen it stands on
 * (`right` is the camera's right vector, flattened). Only the `max` loudest get
 * a voice, so a busy corner of the park does not turn into a wash.
 *
 * Pure maths, no audio: the mixer in main.js calls it and the test proves it.
 */
export function mixRideHeard(spots, px, pz, right, max = 3) {
  const heard = [];
  for (const ride of spots) {
    const dx = ride.x - px;
    const dz = ride.z - pz;
    const d = Math.hypot(dx, dz);
    if (d > ride.radius) continue;
    const near = 1 - d / ride.radius;
    // squared falloff: two thirds of the way out is a fifth as loud, not a third
    const gain = near * near * (ride.moving ? 1 : 0.85);
    if (gain < 0.06) continue;
    const side = (dx * right.x + dz * right.z) / Math.max(6, d);
    heard.push({
      ride,
      near,
      pan: Math.max(-0.85, Math.min(0.85, side)),
      level: Math.min(1, gain * 1.15),
      // air eats the top end: a ride across the park is a dull thump
      cutoff: 900 + 9000 * near * near,
      id: ride.id || `${ride.kind}:${Math.round(ride.x)}:${Math.round(ride.z)}`,
    });
  }
  heard.sort((a, b) => b.level - a.level);
  return heard.slice(0, max);
}

/** The two big coasters are heard where their train is, not where the track
 *  stands: a lap passes you, fades, and comes back. Their station keeps a voice
 *  of its own so a stopped train still creaks while it waits. */
export const THEME_COASTER_STATIONS = [
  { kind: 'wheel', x: -15.86, z: 20.38, radius: 22 },
  { kind: 'wheel', x: 99, z: -85, radius: 22 },
];

/** The castle's destructible sections, as bodies. One fixed body each, so a
 *  broken section can be taken out of the world without touching the keep.
 *  They sit on the hub with the castle, dead ahead of the launch pad. */
let castleWorld = null;
let castleRapier = null;

function addCastleBody(sec) {
  sec.body = castleWorld.createRigidBody(
    castleRapier.RigidBodyDesc.fixed().setTranslation(sec.x, sec.y, sec.z),
  );
  castleWorld.createCollider(
    castleRapier.ColliderDesc.cuboid(sec.half.x, sec.half.y, sec.half.z).setFriction(0.8),
    sec.body,
  );
}

/** The firework rack behind the castle: the prop a player hits to start the
 *  thirty second show, and the wooden rack that stands there. */
// the pyro rack, out by the volcano. Kept clear of the rock: its FIREWORKS
// board stands 2.7 m west of the rack, and at the old spot (139, 76) the board
// and its south post sat 0.4-0.7 m inside the volcano's lower rock skirt.
const SHOW_RACK = { x: 140.1, z: 77.16 };
const showRack = [];

/** The rack itself: six tubes on a timber base, a fuse box and a lit sign. */
function buildFireworkRack(root) {
  const C = THEME_COLORS;
  const { x, z } = SHOW_RACK;
  const g = new THREE.Group();
  g.name = 'firework-rack';
  g.add(boxMesh(2.3, 0.3, 1.7, 0x8a5f34, x, 0.15, z));
  for (let i = 0; i < 6; i += 1) {
    const tx = x - 0.72 + (i % 3) * 0.72;
    const tz = z - 0.36 + Math.floor(i / 3) * 0.72;
    g.add(cylMesh(0.18, 1.0, 0xd2452c, tx, 0.8, tz, 8));
    g.add(cylMesh(0.19, 0.1, [0xe3b23c, 0x4f8f6a, 0x3f6e9e][i % 3], tx, 1.33, tz, 8, { shadow: false }));
  }
  // the fuse box and its lit bulb, so the rack reads as ready to go
  g.add(boxMesh(0.42, 0.36, 0.32, 0x3f3226, x + 1.0, 0.62, z + 0.6, { shadow: false }));
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
  bulb.position.set(x + 1.0, 0.94, z + 0.6);
  g.add(bulb);
  // the FIREWORKS board, on two posts, turned toward the castle
  for (const sz of [-1.4, 1.4]) {
    g.add(boxMesh(0.14, 3.2, 0.14, C.fence, x - 2.7, 1.6, z + sz, { shadow: false }));
  }
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 0.95),
    new THREE.MeshBasicMaterial({ map: boardTexture('FIREWORKS'), side: THREE.DoubleSide }),
  );
  board.rotation.y = -Math.PI / 2;
  board.position.set(x - 2.7, 3.35, z);
  g.add(board);
  root.add(g);
}

/** The rack's body: a fixed block a body can really hit, with the same layer and
 *  collision events every other breakable prop uses, so the hit is reported. */
function createShowRack(RAPIER, world) {
  showRack.length = 0;
  const HALF = { x: 1.15, y: 0.7, z: 0.85 };
  const pos = { x: SHOW_RACK.x, y: HALF.y, z: SHOW_RACK.z };
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z),
  );
  const collider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z)
      .setFriction(0.8)
      .setRestitution(0.05)
      .setCollisionGroups(0x00010007)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
    body,
  );
  showRack.push({
    id: 'fireworkRack',
    type: 'fireworks',
    name: 'FIREWORK RACK',
    pos,
    half: HALF,
    boxes: [{ half: HALF, offset: { x: 0, y: 0, z: 0 } }],
    density: 30,
    color: 0xd9b23c,
    kinematic: true,
    hidden: true,
    bonus: 6000,
    showRack: true,
    body,
    colliders: [collider],
    prev: { ...pos },
    lastHit: -99,
    hits: 0,
  });
  return showRack;
}

/** Explosive crates stood at the foot of the marked sections: the player's own
 *  way to bring one down. Each one is an ordinary explosive prop, so the street's
 *  blast, chain and scoring systems already know what to do with it. */
const CASTLE_CRATES = [
  // clear of the corner towers and the flight of steps: a crate that starts
  // inside the stone can never be hit, and the player cannot see it either
  { id: 'castleBoom1', x: CASTLE.x - 12.4, z: -9.6 },
  { id: 'castleBoom2', x: CASTLE.x - 12.4, z: 9.6 },
  { id: 'castleBoom3', x: CASTLE.x - 15.8, z: -7.9 },
  { id: 'castleBoom4', x: CASTLE.x - 15.8, z: 7.9 },
  { id: 'castleBoom5', x: CASTLE.x - 13.6, z: -14.8 },
];
const castleCrates = [];

function createCastleCrates(RAPIER, world) {
  castleCrates.length = 0;
  const HALF = { x: 0.42, y: 0.42, z: 0.42 };
  for (const def of CASTLE_CRATES) {
    const pos = { x: def.x, y: 0.44, z: def.z };
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setLinearDamping(0.3)
        .setAngularDamping(0.6),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z).setDensity(40).setFriction(0.8).setRestitution(0.1),
      body,
    );
    castleCrates.push({
      id: def.id,
      type: 'boom',
      name: 'EXPLOSIVE CRATE',
      pos,
      half: HALF,
      boxes: [{ half: HALF, offset: { x: 0, y: 0, z: 0 } }],
      density: 40,
      color: 0xd2452c,
      explosive: true,
      armed: true,
      boomKind: 'crate',
      body,
      colliders: [collider],
    });
  }
  return castleCrates;
}

/** Explosive crates at the volcano's mouth: the eruption sets them off, and a
 *  body thrown at them sets them off first. */
const VOLCANO_MOUTH = { x: Math.cos(VOLCANO.mouthDeg * RAD), z: Math.sin(VOLCANO.mouthDeg * RAD) };
const VOLCANO_CRATES = [
  // flanking the glowing path that runs from the plaza to the rotated mouth
  { id: 'volcanoBoom1', x: VOLCANO.x + VOLCANO_MOUTH.x * 10.4 - VOLCANO_MOUTH.z * 3.3, z: VOLCANO.z + VOLCANO_MOUTH.z * 10.4 + VOLCANO_MOUTH.x * 3.3 },
  { id: 'volcanoBoom2', x: VOLCANO.x + VOLCANO_MOUTH.x * 10.4 + VOLCANO_MOUTH.z * 3.3, z: VOLCANO.z + VOLCANO_MOUTH.z * 10.4 - VOLCANO_MOUTH.x * 3.3 },
  { id: 'volcanoBoom3', x: VOLCANO.x + VOLCANO_MOUTH.x * 13.6 + VOLCANO_MOUTH.z * 4.2, z: VOLCANO.z + VOLCANO_MOUTH.z * 13.6 - VOLCANO_MOUTH.x * 4.2 },
];
const volcanoCrates = [];

function createVolcanoCrates(RAPIER, world) {
  volcanoCrates.length = 0;
  const HALF = { x: 0.42, y: 0.42, z: 0.42 };
  for (const def of VOLCANO_CRATES) {
    const pos = { x: def.x, y: 0.44, z: def.z };
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setLinearDamping(0.3)
        .setAngularDamping(0.6),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z).setDensity(40).setFriction(0.8).setRestitution(0.1),
      body,
    );
    volcanoCrates.push({
      id: def.id,
      type: 'boom',
      name: 'EXPLOSIVE CRATE',
      pos,
      half: HALF,
      boxes: [{ half: HALF, offset: { x: 0, y: 0, z: 0 } }],
      density: 40,
      color: 0xd2452c,
      explosive: true,
      armed: true,
      boomKind: 'crate',
      body,
      colliders: [collider],
    });
  }
  return volcanoCrates;
}

/* ---- the outer lands -------------------------------------------------------
 * A park this size cannot be a hub, four spokes and lawn: the walk out to the
 * fence was empty on two whole sides of the compass, and an empty quarter of the
 * map is a quarter with nothing in it to hit, in a game that pays for hitting
 * things. Every quarter now holds a land of its own, built the way a real park
 * builds one: a landmark you can see from the hub, a short street round it, and
 * something to knock over at every step.
 *
 *   WEST-SOUTH-WEST   FRONTIERLAND — a saloon, a gold mine and a water tower
 *   EAST-SOUTH-EAST   MOON PORT    — a rocket, a planetarium and a fuel farm
 *   EAST              THE BIG TOP  — the circus behind the midway
 *   THE HUB LAWN      the picnic lawn south of the castle: benches and carts
 *
 * The last table, OUTER_PILES, is the park's own stock of crates, barrels, tins
 * and clay pots, set out in clusters down every one of those streets, so a
 * player can stand anywhere in the park and hit something within a few metres.
 */

/** The two new lands, as points on the same ring the rest of the park uses. */
export const FRONTIER = { deg: 203, r: 82, name: 'FRONTIERLAND' };
export const MOON_PORT = { deg: 326, r: 84, name: 'MOON PORT' };
export const BIG_TOP = { ...polar(90, 13), r: 7.6, name: 'THE BIG TOP' };
export const HUB_LAWN = { ...polar(40, 238), name: 'THE HUB LAWN' };

/** The rocket: tall enough to read as a landmark from the launch pad. */
const ROCKET = { ...polar(90, 318), r: 2.4, h: 21, gantry: 5.2 };

/** The planetarium: a round drum of twelve wall blocks under a painted dome. */
const PLANETARIUM = { ...polar(72, 336), r: 7.2, drum: 4.6 };

/** The colours of the two lands: weathered timber and rock for the west, white
 *  hull, dark steel and a red band for the space port. */
const WEST_WOOD = 0x8b5a33;
const WEST_WOOD_DARK = 0x5a3a22;
const WEST_ROOF = 0x3f2a1e;
const WEST_ROCK = 0x6d635a;
const WEST_ROCK_DARK = 0x51483f;
const SPACE_HULL = 0xe6ecf4;
const SPACE_DARK = 0x39414d;
const SPACE_TRIM = 0xd2452c;
const SPACE_GLOW = 0x2fb9c6;
const JG_STONE = 0x7d8a6a;
const JG_STONE_DARK = 0x5c6a4d;
const JG_WOOD = 0x6b4f2a;
const JG_LEAF = 0x2f7d3a;
const JG_GOLD = 0xd9b23c;

/** One block of a building, in the building's own metres: its width, height and
 *  depth, its centre, and its colour. `solid: false` marks a part that is only
 *  seen (a lit window, a sign), and `glow: true` a part that is lit. */
const ob = (w, h, d, x, y, z, color, extra = {}) => ({ w, h, d, x, y, z, color, ...extra });

/**
 * The new street buildings, as blocks. Each one faces the hub: its front is its
 * local -Z, the same convention as the stalls and the tents. The solver reads
 * this table through outerSolids() and the scene reads it in buildOuterLands(),
 * so a timber wall a player can see is a timber wall a player can hit.
 */
const OUTER_BUILDINGS = [
  {
    id: 'saloon',
    sign: 'SALOON',
    ...polar(78, 195),
    rot: faceHub(195),
    parts: [
      ob(12, 6.0, 7.0, 0, 3.0, 0, WEST_WOOD),
      // the false front, taller than the roof: the shape every western town has
      ob(12.4, 2.6, 0.5, 0, 7.3, -3.3, WEST_WOOD_DARK),
      ob(12.8, 0.4, 7.6, 0, 6.2, 0.1, WEST_ROOF),
      // the porch: a low roof on three posts, so a body can walk in under it
      ob(12.2, 0.3, 2.8, 0, 3.5, -4.6, WEST_ROOF),
      ob(0.3, 3.5, 0.3, -5.6, 1.75, -5.6, WEST_WOOD_DARK),
      ob(0.3, 3.5, 0.3, 0, 1.75, -5.6, WEST_WOOD_DARK),
      ob(0.3, 3.5, 0.3, 5.6, 1.75, -5.6, WEST_WOOD_DARK),
      // the doorway between the batwing doors, and two lit windows above it
      ob(1.7, 2.5, 0.2, 0, 1.25, -3.52, 0x2a1a12),
      ob(1.6, 1.5, 0.18, -3.8, 4.5, -3.52, 0xffd27a, { glow: true, solid: false }),
      ob(1.6, 1.5, 0.18, 3.8, 4.5, -3.52, 0xffd27a, { glow: true, solid: false }),
    ],
  },
  {
    id: 'mine',
    ...polar(92, 196),
    rot: faceHub(196),
    parts: [
      // the hill the gold is in, in three courses, so it reads as rock
      ob(11, 4.2, 9, 0, 2.1, 1.0, WEST_ROCK),
      ob(8.2, 3.0, 7.4, 0, 5.6, 1.0, WEST_ROCK_DARK),
      ob(5.2, 2.2, 5.0, 0, 7.9, 1.0, WEST_ROCK),
      // the adit in the front face, and its timber frame
      ob(2.8, 2.6, 0.4, 0, 1.3, -3.5, 0x120f0d),
      ob(0.35, 3.0, 0.35, -1.6, 1.5, -3.6, WEST_WOOD_DARK),
      ob(0.35, 3.0, 0.35, 1.6, 1.5, -3.6, WEST_WOOD_DARK),
      ob(3.7, 0.35, 0.35, 0, 3.1, -3.6, WEST_WOOD_DARK),
      // the headframe over the adit: four legs and a crown
      ob(0.4, 9.0, 0.4, -1.9, 4.5, -5.4, WEST_WOOD),
      ob(0.4, 9.0, 0.4, 1.9, 4.5, -5.4, WEST_WOOD),
      ob(0.4, 9.0, 0.4, -1.9, 4.5, -3.0, WEST_WOOD),
      ob(0.4, 9.0, 0.4, 1.9, 4.5, -3.0, WEST_WOOD),
      ob(4.6, 0.5, 3.2, 0, 9.2, -4.2, WEST_WOOD_DARK),
    ],
  },
  {
    id: 'waterTower',
    sign: 'PARK WATER',
    signY: 11.6,
    ...polar(87, 212),
    rot: faceHub(212),
    parts: [
      ob(0.42, 9.6, 0.42, -1.5, 4.8, -1.5, WEST_WOOD_DARK),
      ob(0.42, 9.6, 0.42, 1.5, 4.8, -1.5, WEST_WOOD_DARK),
      ob(0.42, 9.6, 0.42, -1.5, 4.8, 1.5, WEST_WOOD_DARK),
      ob(0.42, 9.6, 0.42, 1.5, 4.8, 1.5, WEST_WOOD_DARK),
      ob(4.8, 0.4, 4.8, 0, 9.7, 0, WEST_WOOD),
      // the tank: a drum, so its collider is the block below it and its shape is
      // drawn in buildOuterDetail
      ob(4.4, 3.8, 4.4, 0, 11.8, 0, WEST_WOOD),
      ob(4.8, 0.4, 4.8, 0, 13.8, 0, WEST_ROOF, { solid: false }),
    ],
  },
  {
    id: 'terminal',
    sign: 'MOON PORT',
    signY: 5.9,
    ...polar(88, 344),
    rot: faceHub(344),
    parts: [
      ob(9, 5.2, 6.4, 0, 2.6, 0, SPACE_HULL),
      ob(9.6, 0.4, 7.0, 0, 5.4, 0, SPACE_DARK),
      ob(3.2, 3.4, 3.2, 0, 7.1, 0, SPACE_HULL),
      ob(7.6, 1.5, 0.2, 0, 3.4, -3.24, SPACE_GLOW, { glow: true, solid: false }),
      ob(2.2, 2.6, 0.2, 0, 1.3, -3.24, 0x1b2530, { solid: false }),
      // the red band over the door, so the front reads from a distance
      ob(9.2, 0.5, 0.24, 0, 4.7, -3.3, SPACE_TRIM, { solid: false }),
    ],
  },
  // ---- ADVENTURELAND: the jungle camp on the inner lawn south-east of the
  // castle. Its temple gate is the way in, so the land needs no path of its own.
  {
    id: 'temple',
    sign: 'ADVENTURE',
    signY: 5.4,
    ...polar(46, 284),
    rot: faceHub(284),
    parts: [
      ob(3.6, 6.6, 3.6, -4.6, 3.3, 0, JG_STONE),
      ob(3.6, 6.6, 3.6, 4.6, 3.3, 0, JG_STONE),
      ob(13.4, 1.5, 4.2, 0, 7.35, 0, JG_STONE_DARK),
      ob(15.4, 0.5, 5.6, 0, 0.25, 0, JG_STONE_DARK),
      ob(15.4, 0.5, 5.6, 0, 0.75, 0, JG_STONE),
      ob(5.6, 0.5, 1.8, 0, 0.25, -3.6, JG_STONE_DARK),
      ob(13.4, 0.24, 0.24, 0, 8.22, -2.0, JG_GOLD, { solid: false }),
    ],
  },
  {
    id: 'hut1',
    ...polar(40, 272),
    rot: faceHub(272),
    parts: [
      ob(5.2, 0.4, 5.2, 0, 0.2, 0, JG_WOOD),
      ob(0.3, 3.4, 0.3, -2.1, 1.7, -2.1, JG_WOOD),
      ob(0.3, 3.4, 0.3, 2.1, 1.7, -2.1, JG_WOOD),
      ob(0.3, 3.4, 0.3, -2.1, 1.7, 2.1, JG_WOOD),
      ob(0.3, 3.4, 0.3, 2.1, 1.7, 2.1, JG_WOOD),
      ob(5.2, 0.3, 5.2, 0, 3.5, 0, JG_LEAF),
    ],
  },
  {
    id: 'hut2',
    ...polar(44, 298),
    rot: faceHub(298),
    parts: [
      ob(4.6, 0.4, 4.6, 0, 0.2, 0, JG_WOOD),
      ob(0.28, 3.2, 0.28, -1.8, 1.6, -1.8, JG_WOOD),
      ob(0.28, 3.2, 0.28, 1.8, 1.6, -1.8, JG_WOOD),
      ob(0.28, 3.2, 0.28, -1.8, 1.6, 1.8, JG_WOOD),
      ob(0.28, 3.2, 0.28, 1.8, 1.6, 1.8, JG_WOOD),
      ob(4.6, 0.3, 4.6, 0, 3.3, 0, JG_LEAF),
    ],
  },
  {
    id: 'hut3',
    ...polar(38, 306),
    rot: faceHub(306),
    parts: [
      ob(4.6, 0.4, 4.6, 0, 0.2, 0, JG_WOOD),
      ob(0.28, 3.2, 0.28, -1.8, 1.6, -1.8, JG_WOOD),
      ob(0.28, 3.2, 0.28, 1.8, 1.6, -1.8, JG_WOOD),
      ob(0.28, 3.2, 0.28, -1.8, 1.6, 1.8, JG_WOOD),
      ob(0.28, 3.2, 0.28, 1.8, 1.6, 1.8, JG_WOOD),
      ob(4.6, 0.3, 4.6, 0, 3.3, 0, JG_LEAF),
    ],
  },
  {
    id: 'ruin',
    ...polar(36, 288),
    rot: faceHub(288),
    parts: [
      ob(9, 3.2, 1.0, 0, 1.6, 0, JG_STONE),
      ob(1.0, 2.4, 6.4, 4.0, 1.2, 2.6, JG_STONE_DARK),
      ob(9.2, 0.3, 1.2, 0, 3.2, 0, JG_STONE_DARK, { solid: false }),
    ],
  },
];

/** Every solid block of the outer lands, turned with its building. */
function outerSolids() {
  const out = [];
  const put = (x, y, z, hx, hy, hz, rot = 0) =>
    out.push({ pos: { x, y, z }, half: { x: hx, y: hy, z: hz }, rot, visual: false });
  for (const b of OUTER_BUILDINGS) {
    const c = Math.cos(b.rot);
    const s = Math.sin(b.rot);
    for (const p of b.parts) {
      if (p.solid === false) continue;
      put(b.x + p.x * c + p.z * s, p.y, b.z - p.x * s + p.z * c, p.w / 2, p.h / 2, p.d / 2, b.rot);
    }
  }
  // the round set pieces: walls in short chords, so a drum is hit as a drum.
  // `door` is the index of an open flap (the big top has one on the west side);
  // it is a flag of its own, so the building keeps its real x and z.
  for (const drum of [
    { ...PLANETARIUM, h: PLANETARIUM.drum, seg: 12, door: -1 },
    { ...BIG_TOP, h: 3.0, seg: 12, door: 6 },
  ]) {
    for (let i = 0; i < drum.seg; i += 1) {
      if (i === drum.door) continue; // the way into the big top, west side
      const a = (i / drum.seg) * TAU;
      const chord = drum.r * Math.sin(Math.PI / drum.seg) + 0.25;
      put(drum.x + Math.cos(a) * drum.r, drum.h / 2, drum.z + Math.sin(a) * drum.r, chord, drum.h / 2, 0.35, -a - Math.PI / 2);
    }
  }
  // the rocket: its hull, and the gantry it stands on
  put(ROCKET.x, ROCKET.h / 2, ROCKET.z, ROCKET.r + 0.45, ROCKET.h / 2, ROCKET.r + 0.45);
  put(ROCKET.x + ROCKET.gantry, 12, ROCKET.z, 1.5, 12, 1.5);
  return out;
}

/**
 * The park's own stock, in clusters: crates, barrels, clay pots, tins and the
 * odd crate of dynamite. Every one is an ordinary loose prop, so a body thrown
 * into a pile scatters it, the blast of one pile reaches the next, and the walk
 * from the gate to the far fence is never a walk with nothing to hit.
 */
const OUTER_PILES = [
  // FRONTIERLAND: the mine's stock outside the adit, the saloon's yard, kegs
  { id: 'frCratesA', ...polar(85, 191), kind: 'crate', n: 6 },
  { id: 'frCratesB', ...polar(78, 190), kind: 'crate', n: 6 },
  { id: 'frBarrelsA', ...polar(80, 209), kind: 'barrel', n: 6 },
  { id: 'frBarrelsB', ...polar(72, 211), kind: 'barrel', n: 6 },
  { id: 'frKegs', ...polar(80, 216), kind: 'barrel', n: 4, boom: true },
  // MOON PORT: the fuel farm, the capsule crates and the tins of rations
  { id: 'moonFuelA', ...polar(84, 340), kind: 'barrel', n: 6, boom: true },
  { id: 'moonFuelB', ...polar(78, 314), kind: 'barrel', n: 6 },
  { id: 'moonCapsules', ...polar(84, 338), kind: 'crate', n: 6 },
  { id: 'moonTins', ...polar(78, 348), kind: 'can', n: 6 },
  { id: 'moonPods', ...polar(76, 322), kind: 'pot', n: 5 },
  // THE BIG TOP: the circus's own crates and water barrels
  { id: 'topCrates', ...polar(76, 6), kind: 'crate', n: 6 },
  { id: 'topBarrels', ...polar(88, 20), kind: 'barrel', n: 6 },
  // THE HUB LAWN: the pots and tins round the picnic tables
  { id: 'lawnPotsA', ...polar(38, 232), kind: 'pot', n: 5 },
  { id: 'lawnPotsB', ...polar(44, 246), kind: 'pot', n: 5 },
  { id: 'lawnTins', ...polar(36, 244), kind: 'can', n: 6 },
  // THE OUTER WALK: the gaps between the lands, so no arc of the ring is bare
  { id: 'walkA', ...polar(88, 158), kind: 'crate', n: 6 },
  { id: 'walkB', ...polar(78, 172), kind: 'barrel', n: 6 },
  { id: 'walkC', ...polar(74, 240), kind: 'crate', n: 6 },
  { id: 'walkD', ...polar(84, 292), kind: 'barrel', n: 6 },
  { id: 'walkE', ...polar(72, 300), kind: 'pot', n: 5 },
  { id: 'walkF', ...polar(94, 104), kind: 'can', n: 6 },
  { id: 'walkG', ...polar(76, 78), kind: 'crate', n: 6 },
  { id: 'walkH', ...polar(66, 230), kind: 'crate', n: 6 },
  { id: 'walkI', ...polar(74, 46), kind: 'barrel', n: 6 },
  { id: 'walkJ', ...polar(72, 130), kind: 'crate', n: 6 },
  { id: 'walkK', ...polar(68, 126), kind: 'pot', n: 5 },
  { id: 'walkL', ...polar(88, 148), kind: 'crate', n: 6 },
  { id: 'walkM', ...polar(70, 222), kind: 'barrel', n: 6 },
  { id: 'walkN', ...polar(67, 243), kind: 'crate', n: 6 },
  // ADVENTURELAND: the camp's own cargo, on the inner lawn by the temple
  { id: 'walkO', ...polar(68, 116), kind: 'crate', n: 6 },
  { id: 'walkP', ...polar(88, 142), kind: 'pot', n: 5 },
  { id: 'walkQ', ...polar(88, 312), kind: 'barrel', n: 6 },
  { id: 'walkR', ...polar(68, 238), kind: 'crate', n: 6 },
  { id: 'walkS', ...polar(92, 214), kind: 'barrel', n: 6 },
  { id: 'jnPots', ...polar(34, 266), kind: 'pot', n: 5 },
  { id: 'jnCrates', ...polar(32, 300), kind: 'crate', n: 6 },
  { id: 'jnBarrels', ...polar(40, 250), kind: 'barrel', n: 6 },
];

/**
 * THE RING ROAD. The road round the hub is the walk every player takes, and it
 * was the emptiest ground in the park: eight arcs of it had nothing to hit at
 * ground level, because the rides that front it stand 25 m back. The park's own
 * stock now lines it the way the street is lined: a cluster of two to six pieces
 * on one verge, furniture on the other, six metres of open path between clusters
 * so a throw has room. `r` is the radius from the hub: 51.5 is the inner verge
 * and 64.5 the outer, so nothing sits in the middle of the road.
 */
const RING_PILES = [
  // the ride district frontage, the arc that had nothing on it at all
  { id: 'ringA', deg: 48, r: 64.5, kind: 'crate', n: 5 },
  { id: 'ringB', deg: 56, r: 51.5, kind: 'barrel', n: 5 },
  { id: 'ringC', deg: 64, r: 64.5, kind: 'pot', n: 5 },
  { id: 'ringD', deg: 72, r: 51.5, kind: 'crate', n: 6 },
  { id: 'ringE', deg: 72, r: 64.5, kind: 'can', n: 6 },
  { id: 'ringF', deg: 88, r: 51.5, kind: 'crate', n: 5 },
  { id: 'ringG', deg: 96, r: 64.5, kind: 'barrel', n: 5 },
  // the east lawn, the big top side
  { id: 'ringH', deg: 104, r: 51.5, kind: 'crate', n: 5 },
  { id: 'ringI', deg: 112, r: 64.5, kind: 'pot', n: 5 },
  // adventureland and the south-east corner
  { id: 'ringJ', deg: 146, r: 64.5, kind: 'crate', n: 6 },
  { id: 'ringK', deg: 146, r: 51.5, kind: 'barrel', n: 5 },
  { id: 'ringL', deg: 154, r: 64.5, kind: 'can', n: 6 },
  { id: 'ringM', deg: 162, r: 51.5, kind: 'crate', n: 5 },
  // the frontier side of the south
  { id: 'ringN', deg: 174, r: 64.5, kind: 'barrel', n: 6 },
  { id: 'ringO', deg: 198, r: 51.5, kind: 'crate', n: 5 },
  { id: 'ringP', deg: 206, r: 52, kind: 'pot', n: 5 },
  // between the gate and frontierland
  { id: 'ringQ', deg: 222, r: 51.5, kind: 'crate', n: 5 },
  { id: 'ringR', deg: 270, r: 64.5, kind: 'crate', n: 6 },
  { id: 'ringS', deg: 278, r: 51.5, kind: 'barrel', n: 5 },
  { id: 'ringT', deg: 286, r: 64.5, kind: 'can', n: 6 },
  // the moon port side
  { id: 'ringU', deg: 316, r: 51.5, kind: 'crate', n: 6 },
  { id: 'ringV', deg: 324, r: 64.5, kind: 'barrel', n: 5 },
  { id: 'ringW', deg: 344, r: 51.5, kind: 'pot', n: 5 },
  // was deg 340, r 74: that put the pile inside the planetarium drum, so it
  // now sits on the open grass just south of it
  { id: 'ringX', deg: 350, r: 74, kind: 'crate', n: 5 },
  { id: 'ringY', deg: 12, r: 51.5, kind: 'can', n: 6 },
  { id: 'ringZ', deg: 4, r: 64.5, kind: 'crate', n: 5 },
  // the two thinnest corners left after the first pass
  { id: 'ringAA', deg: 168, r: 64.5, kind: 'crate', n: 5 },
  { id: 'ringAB', deg: 34, r: 52.0, kind: 'barrel', n: 5 },
  { id: 'ringAC', deg: 304, r: 52.0, kind: 'barrel', n: 5 },
];

/** The street furniture along the road: a bench to sit on, a bin, a menu board,
 *  a cone, a cart. Loose, so a low shot takes the row with it. */
const RING_FURNITURE = [
  // the ride district: benches and bins where the queue waits
  { id: 'ringBench1', deg: 50, r: 51.5, type: 'bench' },
  { id: 'ringBin1', deg: 58, r: 64.5, type: 'bin' },
  { id: 'ringBoard1', deg: 66, r: 51.5, type: 'board' },
  { id: 'ringPlanter1', deg: 74, r: 64.5, type: 'planter' },
  { id: 'ringBench2', deg: 82, r: 51.5, type: 'bench' },
  { id: 'ringCone1', deg: 90, r: 64.5, type: 'cone' },
  { id: 'ringBin2', deg: 98, r: 51.5, type: 'bin' },
  { id: 'ringCone2', deg: 106, r: 64.5, type: 'cone' },
  // the cafe corner at the adventureland gate
  { id: 'ringTable1', deg: 140, r: 51.5, type: 'table' },
  { id: 'ringChair1', deg: 142, r: 50.0, type: 'chair' },
  { id: 'ringChair2', deg: 143, r: 53.0, type: 'chair' },
  { id: 'ringParasol1', deg: 141, r: 52.0, type: 'parasol' },
  // the cafe's delivery pallet, set between the tables and the booth sign so a
  // low shot through the corner touches parasol, sign and pallet in one roll
  // (the CARNIVAL recipe had no reachable place with all three)
  { id: 'ringPallet1', deg: 141.4, r: 46.9, type: 'pallet' },
  { id: 'ringBoard2', deg: 150, r: 64.5, type: 'board' },
  { id: 'ringCart1', deg: 158, r: 51.5, type: 'foodcart' },
  // the west and the south: benches, a second cart, the bins by the gate
  { id: 'ringBench3', deg: 194, r: 51.5, type: 'bench' },
  { id: 'ringBin3', deg: 202, r: 64.5, type: 'bin' },
  { id: 'ringPlanter2', deg: 224, r: 64.5, type: 'planter' },
  { id: 'ringBench4', deg: 268, r: 51.5, type: 'bench' },
  { id: 'ringBoard3', deg: 276, r: 64.5, type: 'board' },
  { id: 'ringCart2', deg: 284, r: 51.5, type: 'foodcart' },
  { id: 'ringBin4', deg: 292, r: 64.5, type: 'bin' },
  // the moon port and the east end of the road
  { id: 'ringCone3', deg: 318, r: 64.5, type: 'cone' },
  { id: 'ringBench5', deg: 326, r: 51.5, type: 'bench' },
  // the table and its chair stood against the planetarium wall (the table
  // poked into the wall blocks); the pair is set a little south, on open grass
  { id: 'ringTable2', deg: 330, r: 64.5, type: 'table' },
  { id: 'ringChair3', deg: 331.5, r: 63.1, type: 'chair' },
  { id: 'ringBoard4', deg: 344, r: 51.5, type: 'board' },
  { id: 'ringPlanter3', deg: 10, r: 64.5, type: 'planter' },
  { id: 'ringBin5', deg: 166, r: 52.5, type: 'bin' },
  { id: 'ringBoard5', deg: 302, r: 64.5, type: 'board' },
  { id: 'ringTable3', deg: 36, r: 64.5, type: 'table' },
  { id: 'ringChair4', deg: 37.5, r: 63.2, type: 'chair' },
];

/** The shape of one piece of ring furniture. */
const RING_FURNITURE_SHAPES = {
  bench: { half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350, density: 16 },
  bin: { half: { x: 0.4, y: 0.55, z: 0.4 }, color: 0x6fbf5a, bonus: 250, density: 18 },
  planter: { half: { x: 0.5, y: 0.4, z: 0.5 }, color: 0x8a6a4a, bonus: 300, density: 22 },
  table: { half: { x: 0.7, y: 0.4, z: 0.7 }, color: 0xd9cdb8, bonus: 400, density: 14 },
  chair: { half: { x: 0.28, y: 0.44, z: 0.28 }, color: 0xf7f3ea, bonus: 200, density: 10 },
  board: { half: { x: 0.5, y: 0.6, z: 0.12 }, color: 0xf2e6d2, bonus: 300, density: 9 },
  cone: { half: { x: 0.24, y: 0.34, z: 0.24 }, color: 0xff6b4a, bonus: 150, density: 6 },
  parasol: { half: { x: 0.22, y: 1.3, z: 0.22 }, color: 0xe0457e, bonus: 450, density: 8 },
  foodcart: { half: { x: 0.8, y: 0.7, z: 0.5 }, color: 0xf0a41d, bonus: 700, density: 30 },
  pallet: { half: { x: 0.6, y: 0.12, z: 0.5 }, color: 0xb08a5a, bonus: 300, density: 12 },
};

/** Explosive packs on the road: three crates a pack, four packs round the circle,
 *  each one next to a pile so a blast pays twice. */
const RING_BOOMS = [
  { id: 'ringBoomA', deg: 60, r: 62.0 },
  { id: 'ringBoomB', deg: 148, r: 62.0 },
  { id: 'ringBoomC', deg: 274, r: 62.0 },
  { id: 'ringBoomD', deg: 336, r: 62.0 },
];

/** The picnic lawn south of the castle: benches, tables, parasols and carts, so
 *  the hub has a place to stand and something to knock over as well. */
const HUB_FURNITURE = [
  { id: 'lawnBench1', type: 'bench', ...polar(35, 228), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench2', type: 'bench', ...polar(42, 234), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench3', type: 'bench', ...polar(46, 243), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench4', type: 'bench', ...polar(40, 252), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnTable1', type: 'table', ...polar(38, 238), half: { x: 0.7, y: 0.4, z: 0.7 }, color: 0xd9cdb8, bonus: 400 },
  { id: 'lawnTable2', type: 'table', ...polar(44, 248), half: { x: 0.7, y: 0.4, z: 0.7 }, color: 0xd9cdb8, bonus: 400 },
  { id: 'lawnParasol1', type: 'parasol', ...polar(38, 242), half: { x: 0.22, y: 1.3, z: 0.22 }, color: 0xe0457e, bonus: 450 },
  { id: 'lawnParasol2', type: 'parasol', ...polar(43, 240), half: { x: 0.22, y: 1.3, z: 0.22 }, color: 0x2fb9c6, bonus: 450 },
  { id: 'lawnCart1', type: 'foodcart', ...polar(33, 236), half: { x: 0.8, y: 0.7, z: 0.5 }, color: 0xf0a41d, bonus: 700 },
  { id: 'lawnCart2', type: 'foodcart', ...polar(46, 250), half: { x: 0.8, y: 0.7, z: 0.5 }, color: 0x3fb05f, bonus: 700 },
  // phase 5: the empty grass round the lawn gets stalls, crates, balloons and
  // benches, so the way in and out of the hub has something to hit
  { id: 'lawnCart3', type: 'foodcart', ...polar(24, 232), half: { x: 0.8, y: 0.7, z: 0.5 }, color: 0xe0457e, bonus: 700 },
  { id: 'lawnCart4', type: 'foodcart', ...polar(58, 244), half: { x: 0.8, y: 0.7, z: 0.5 }, color: 0x2fb9c6, bonus: 700 },
  { id: 'lawnBench5', type: 'bench', ...polar(27, 238), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench6', type: 'bench', ...polar(55, 236), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench7', type: 'bench', ...polar(30, 262), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnParasol3', type: 'parasol', ...polar(26, 226), half: { x: 0.22, y: 1.3, z: 0.22 }, color: 0xffd75e, bonus: 450 },
  { id: 'lawnParasol4', type: 'parasol', ...polar(62, 252), half: { x: 0.22, y: 1.3, z: 0.22 }, color: 0x3fb05f, bonus: 450 },
  { id: 'lawnCrate1', type: 'crate', ...polar(21, 236), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xc9a06a, bonus: 400 },
  { id: 'lawnCrate2', type: 'crate', ...polar(22, 238), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xb08a5a, bonus: 400 },
  { id: 'lawnCrate3', type: 'crate', ...polar(64, 240), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xc9a06a, bonus: 400 },
  { id: 'lawnCrate4', type: 'crate', ...polar(65, 242), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xb08a5a, bonus: 400 },
  { id: 'lawnBalloon1', type: 'ball', ...polar(23, 230), half: { x: 0.3, y: 0.3, z: 0.3 }, color: 0xff6b4a, bonus: 400 },
  { id: 'lawnBalloon2', type: 'ball', ...polar(60, 248), half: { x: 0.3, y: 0.3, z: 0.3 }, color: 0xffd75e, bonus: 400 },
  // phase 5: more of the lawn and the edges of the midway, so there is a
  // hittable in every gap between the rides and the path back to the hub
  { id: 'lawnBench8', type: 'bench', ...polar(52, 224), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench9', type: 'bench', ...polar(50, 232), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench10', type: 'bench', ...polar(48, 258), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench11', type: 'bench', ...polar(36, 268), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench12', type: 'bench', ...polar(70, 236), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  // was polar(72, 256): that put the bench in the manor's front yard, in front
  // of the porch the house now turns toward the sling; it sits on the south lawn
  // outside the hollow instead
  { id: 'lawnBench13', type: 'bench', ...polar(78, 243), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnBench14', type: 'bench', ...polar(56, 268), half: { x: 0.9, y: 0.45, z: 0.4 }, color: 0x8a5f34, bonus: 350 },
  { id: 'lawnTable3', type: 'table', ...polar(53, 226), half: { x: 0.7, y: 0.4, z: 0.7 }, color: 0xd9cdb8, bonus: 400 },
  { id: 'lawnTable4', type: 'table', ...polar(46, 260), half: { x: 0.7, y: 0.4, z: 0.7 }, color: 0xd9cdb8, bonus: 400 },
  { id: 'lawnTable5', type: 'table', ...polar(66, 242), half: { x: 0.7, y: 0.4, z: 0.7 }, color: 0xd9cdb8, bonus: 400 },
  { id: 'lawnParasol5', type: 'parasol', ...polar(49, 261), half: { x: 0.22, y: 1.3, z: 0.22 }, color: 0xe0457e, bonus: 450 },
  { id: 'lawnParasol6', type: 'parasol', ...polar(67, 244), half: { x: 0.22, y: 1.3, z: 0.22 }, color: 0xffd75e, bonus: 450 },
  { id: 'lawnCrate5', type: 'crate', ...polar(20, 244), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xc9a06a, bonus: 400 },
  { id: 'lawnCrate6', type: 'crate', ...polar(19, 246), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xb08a5a, bonus: 400 },
  { id: 'lawnCrate7', type: 'crate', ...polar(66, 258), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xc9a06a, bonus: 400 },
  { id: 'lawnCrate8', type: 'crate', ...polar(67, 260), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xb08a5a, bonus: 400 },
  { id: 'lawnCrate9', type: 'crate', ...polar(52, 270), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xc9a06a, bonus: 400 },
  { id: 'lawnCrate10', type: 'crate', ...polar(53, 272), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xb08a5a, bonus: 400 },
  { id: 'lawnCrate11', type: 'crate', ...polar(28, 220), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xc9a06a, bonus: 400 },
  { id: 'lawnCrate12', type: 'crate', ...polar(29, 222), half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xb08a5a, bonus: 400 },
  { id: 'lawnBalloon3', type: 'ball', ...polar(25, 256), half: { x: 0.3, y: 0.3, z: 0.3 }, color: 0x2fb9c6, bonus: 400 },
  { id: 'lawnBalloon4', type: 'ball', ...polar(48, 222), half: { x: 0.3, y: 0.3, z: 0.3 }, color: 0xff6b4a, bonus: 400 },
  { id: 'lawnBalloon5', type: 'ball', ...polar(68, 246), half: { x: 0.3, y: 0.3, z: 0.3 }, color: 0xffd75e, bonus: 400 },
  { id: 'lawnBalloon6', type: 'ball', ...polar(33, 276), half: { x: 0.3, y: 0.3, z: 0.3 }, color: 0x3fb05f, bonus: 400 },
  { id: 'lawnBarrier1', type: 'barrier', ...polar(22, 252), half: { x: 0.8, y: 0.5, z: 0.16 }, color: 0xe0457e, bonus: 260 },
  { id: 'lawnBarrier2', type: 'barrier', ...polar(24, 254), half: { x: 0.8, y: 0.5, z: 0.16 }, color: 0xe0457e, bonus: 260 },
  { id: 'lawnBarrier3', type: 'barrier', ...polar(56, 230), half: { x: 0.8, y: 0.5, z: 0.16 }, color: 0xe0457e, bonus: 260 },
  { id: 'lawnBarrier4', type: 'barrier', ...polar(58, 232), half: { x: 0.8, y: 0.5, z: 0.16 }, color: 0xe0457e, bonus: 260 },
  { id: 'lawnBarrier5', type: 'barrier', ...polar(30, 246), half: { x: 0.8, y: 0.5, z: 0.16 }, color: 0xe0457e, bonus: 260 },
  { id: 'lawnBarrier6', type: 'barrier', ...polar(32, 248), half: { x: 0.8, y: 0.5, z: 0.16 }, color: 0xe0457e, bonus: 260 },
];

/** The shape of one loose prop in a pile. */
const PILE_SHAPES = {
  crate: { type: 'crate', name: 'CRATE', half: { x: 0.42, y: 0.42, z: 0.42 }, color: 0xc9a06a, density: 26, bonus: 400, pitch: 0.95 },
  barrel: { type: 'barrel', name: 'BARREL', half: { x: 0.38, y: 0.5, z: 0.38 }, color: 0x8a4423, density: 22, bonus: 450, pitch: 0.92 },
  pot: { type: 'pot', name: 'CLAY POT', half: { x: 0.3, y: 0.32, z: 0.3 }, color: 0xc4753f, density: 16, bonus: 350, pitch: 0.74 },
  can: { type: 'can', name: 'TIN CAN', half: { x: 0.2, y: 0.24, z: 0.2 }, color: 0xe9eef4, density: 10, bonus: 250, pitch: 0.54 },
};

function createOuterProps(RAPIER, world) {
  const out = [];
  const add = (id, type, name, x, y, z, half, color, density, bonus, extra) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinearDamping(0.25)
        .setAngularDamping(0.4),
    );
    // a piece set along the road is turned in the solver too, so the bench a
    // player sees is the bench the solver hits
    if (extra && extra.rotY) {
      body.setRotation(
        { x: 0, y: Math.sin(extra.rotY / 2), z: 0, w: Math.cos(extra.rotY / 2) },
        false,
      );
    }
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
        .setDensity(density)
        .setFriction(0.86)
        .setRestitution(0.12),
      body,
    );
    out.push({
      id,
      type,
      name,
      pos: { x, y, z },
      half,
      boxes: [{ half, offset: { x: 0, y: 0, z: 0 } }],
      color,
      density,
      bonus,
      body,
      colliders: [collider],
      ...(extra || {}),
    });
  };

  for (const pile of OUTER_PILES) {
    const shape = PILE_SHAPES[pile.kind];
    for (let i = 0; i < pile.n; i += 1) {
      const layer = Math.floor(i / 3);
      const col = i % 3;
      const x = pile.x + (col - 1) * shape.pitch;
      const z = pile.z;
      const y = shape.half.y + layer * (shape.half.y * 2 + 0.03);
      add(
        `${pile.id}-${i}`, shape.type, shape.name, x, y, z, shape.half, shape.color, shape.density,
        shape.bonus,
        pile.boom ? { explosive: true, boomKind: 'canister', color: 0xc0392b } : null,
      );
    }
  }

  // ---- the ring road: a row of stock beside the path, turned with the road
  for (const pile of RING_PILES) {
    const shape = PILE_SHAPES[pile.kind];
    const at = polar(pile.r, pile.deg);
    const yaw = alongRing(pile.deg);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    for (let i = 0; i < pile.n; i += 1) {
      const layer = Math.floor(i / 3);
      const col = i % 3;
      const lx = (col - 1) * shape.pitch;
      const lz = 0;
      const x = at.x + lx * c + lz * sn;
      const z = at.z - lx * sn + lz * c;
      const y = shape.half.y + layer * (shape.half.y * 2 + 0.03);
      add(
        `${pile.id}-${i}`, shape.type, shape.name, x, y, z, shape.half, shape.color,
        shape.density, shape.bonus,
      );
    }
  }

  // and the furniture on the other verge: a bench, a bin, a menu board, a cone
  for (const piece of RING_FURNITURE) {
    const shape = RING_FURNITURE_SHAPES[piece.type];
    const at = polar(piece.r, piece.deg);
    add(
      piece.id, piece.type, piece.type.toUpperCase().replace('FOODCART', 'FOOD CART'),
      at.x, shape.half.y + 0.02, at.z, shape.half, shape.color, shape.density, shape.bonus,
      { rotY: alongRing(piece.deg) },
    );
  }

  // ---- the explosive packs: three crates a pack, on the outer verge beside a
  // pile, so the blast reaches the stock and not only the road
  for (const pack of RING_BOOMS) {
    const at = polar(pack.r, pack.deg);
    const H = { x: 0.42, y: 0.42, z: 0.42 };
    const yaw = alongRing(pack.deg);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    for (let i = 0; i < 3; i += 1) {
      const lx = (i - 1) * 0.86;
      add(
        `${pack.id}-${i}`, 'boom', 'EXPLOSIVE CRATE',
        at.x + lx * c, 0.44, at.z - lx * sn, H, 0xd2452c, 40, 6000,
        { explosive: true, armed: true, boomKind: 'crate', rotY: yaw },
      );
    }
  }

  // the picnic lawn: its furniture is loose too, so a body that lands among the
  // tables takes the whole lunch with it
  for (const piece of HUB_FURNITURE) {
    add(
      piece.id, piece.type, piece.type.toUpperCase(), piece.x, piece.half.y + 0.02, piece.z,
      piece.half, piece.color, 14, piece.bonus,
    );
  }
  return out;
}

/** The buildings, drawn from the same blocks the solver reads. */
function buildOuterBuildings(deco) {
  for (const b of OUTER_BUILDINGS) {
    const g = new THREE.Group();
    g.position.set(b.x, 0, b.z);
    g.rotation.y = b.rot;
    for (const p of b.parts) {
      const m = p.glow
        ? new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), new THREE.MeshBasicMaterial({ color: p.color }))
        : boxMesh(p.w, p.h, p.d, p.color, p.x, p.y, p.z, { shadow: p.solid !== false });
      m.position.set(p.x, p.y, p.z);
      g.add(m);
    }
    buildOuterDetail(g, b);
    if (b.sign) {
      const board = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.min(6.4, b.parts[0].w * 0.62), 1.1),
        new THREE.MeshBasicMaterial({ map: boardTexture(b.sign, { bg: '#1b1226', fg: '#ffd75e' }) }),
      );
      board.position.set(0, b.signY ?? 4.2, -b.parts[0].d / 2 - 0.12);
      board.rotation.y = Math.PI;
      g.add(board);
    }
    deco.add(g);
  }
}

/** The parts of a building that are round: a tank, a dish, a mine wheel. They
 *  hang off the same local frame as its blocks. */
function buildOuterDetail(g, b) {
  if (b.id === 'waterTower') {
    g.add(cylMesh(2.1, 3.8, WEST_WOOD, 0, 11.8, 0, 14));
    for (const y of [10.4, 13.2]) g.add(cylMesh(2.16, 0.22, WEST_WOOD_DARK, 0, y, 0, 14, { shadow: false }));
    g.add(coneMesh(2.4, 1.5, WEST_ROOF, 0, 14.7, 0, 14));
  }
  if (b.id === 'mine') {
    // the winding wheel over the adit, on two bearings
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.14, 6, 16), mat(WEST_WOOD_DARK));
    wheel.position.set(0, 9.6, -4.2);
    g.add(wheel);
    for (let i = 0; i < 4; i += 1) {
      const spoke = boxMesh(2.4, 0.1, 0.1, WEST_WOOD_DARK, 0, 9.6, -4.24, { shadow: false });
      spoke.rotation.z = (i / 4) * Math.PI;
      g.add(spoke);
    }
  }
  if (b.id.startsWith('hut')) {
    // a thatched cone over the platform, with a palm ridge on the peak
    g.add(coneMesh(4.0, 3.0, 0x8f6f3a, 0, 4.9, 0, 10));
    g.add(boxMesh(0.4, 1.0, 0.4, JG_LEAF, 0, 6.2, 0, { shadow: false }));
  }
  if (b.id === 'temple') {
    // the sun disc in the arch, and two braziers at its feet
    const sun = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.22, 6, 18), mat(JG_GOLD));
    sun.position.set(0, 7.35, -2.2);
    g.add(sun);
    for (const sx of [-1, 1]) {
      const fire = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa62e }));
      fire.position.set(sx * 6.0, 2.0, -3.2);
      g.add(fire);
      g.add(cylMesh(0.18, 1.8, JG_STONE_DARK, sx * 6.0, 0.9, -3.2, 6));
    }
  }
  if (b.id === 'terminal') {
    // the dish on the roof: a shallow bowl on a post
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 8, 0, TAU, 0, Math.PI / 2.6), mat(SPACE_HULL, { side: THREE.DoubleSide }));
    dish.rotation.x = -Math.PI / 2.6;
    dish.position.set(1.9, 10.4, -0.6);
    g.add(dish);
    g.add(boxMesh(0.2, 4.0, 0.2, SPACE_DARK, 1.9, 8.4, -0.6, { shadow: false }));
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: SPACE_GLOW }));
    beacon.position.set(0, 9.0, 0);
    g.add(beacon);
  }
}

/** The moon rocket: a silver hull, a red band, four fins and the gantry it is
 *  fuelled from. It is the landmark a player can pick out from the launch pad. */
function buildRocket(root) {
  const { x, z, r, h } = ROCKET;
  const g = new THREE.Group();
  g.name = 'moon-rocket';
  g.add(cylMesh(r, h, SPACE_HULL, x, h / 2 + 2.2, z, 18));
  g.add(coneMesh(r, 4.6, SPACE_TRIM, x, h + 4.5, z, 18));
  g.add(cylMesh(r + 0.06, 1.3, SPACE_TRIM, x, h * 0.72, z, 18));
  // the engine bell and its four fins
  g.add(coneMesh(1.5, 2.2, SPACE_DARK, x, 1.4, z, 14));
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const fin = boxMesh(0.35, 4.6, 2.6, SPACE_TRIM, x + Math.cos(a) * (r + 0.9), 3.4, z + Math.sin(a) * (r + 0.9));
    fin.rotation.y = -a;
    g.add(fin);
  }
  // the gantry: four legs, three decks, two arms out to the hull
  const gx = x + ROCKET.gantry;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(boxMesh(0.3, 24, 0.3, SPACE_DARK, gx + sx * 1.3, 12, z + sz * 1.3));
    }
  }
  for (const y of [6, 12, 18]) {
    g.add(boxMesh(3.2, 0.28, 3.0, SPACE_DARK, gx, y, z, { shadow: false }));
    const arm = boxMesh(ROCKET.gantry - r - 0.4, 0.28, 0.8, SPACE_DARK, gx - (ROCKET.gantry - r - 0.4) / 2 - 0.6, y, z, { shadow: false });
    g.add(arm);
  }
  g.add(boxMesh(3.6, 0.4, 3.4, SPACE_DARK, gx, 24.1, z, { shadow: false }));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshBasicMaterial({ color: SPACE_TRIM }));
  beacon.position.set(gx, 24.6, z);
  g.add(beacon);
  root.add(g);
}

/** The planetarium: a ring of white panels under a dome painted with stars. */
function buildPlanetarium(root) {
  const { x, z, r, drum } = PLANETARIUM;
  const g = new THREE.Group();
  g.name = 'planetarium';
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU;
    const panel = boxMesh(r * Math.sin(Math.PI / 12) * 2 + 0.3, drum, 0.5, i % 2 ? SPACE_HULL : 0xd6dee8, x + Math.cos(a) * r, drum / 2, z + Math.sin(a) * r);
    panel.rotation.y = -a - Math.PI / 2;
    g.add(panel);
  }
  g.add(cylMesh(r + 0.2, 0.4, SPACE_DARK, x, drum, z, 24, { shadow: false }));
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(r - 0.1, 28, 14, 0, TAU, 0, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x1d3a63 }),
  );
  dome.position.set(x, drum, z);
  dome.castShadow = true;
  g.add(dome);
  // the ring of stars round the drum, and the door on the hub side
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * TAU;
    const star = new THREE.Mesh(new THREE.SphereGeometry(0.1, 5, 4), new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffd27a : SPACE_GLOW }));
    star.position.set(x + Math.cos(a) * (r - 0.3), drum + 0.3, z + Math.sin(a) * (r - 0.3));
    g.add(star);
  }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.6), new THREE.MeshBasicMaterial({ color: 0x0d1726 }));
  door.rotation.y = faceOut(336) + Math.PI;
  door.position.set(x + Math.cos(336 * RAD) * (r + 0.03), 1.4, z + Math.sin(336 * RAD) * (r + 0.03));
  g.add(door);
  root.add(g);
}

/** The big top: a striped drum of panels, a cone of red and white, a flag on the
 *  peak and an open flap toward the midway. */
function buildBigTop(root) {
  const { x, z, r } = BIG_TOP;
  const A = THEME_COLORS.tentA;
  const B = 0xf2e6d2;
  const g = new THREE.Group();
  g.name = 'big-top';
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * TAU;
    if (i === 6) continue; // the flap, on the side that faces the midway
    const panel = boxMesh(r * Math.sin(Math.PI / 12) * 2 + 0.3, 3.0, 0.4, i % 2 ? A : B, x + Math.cos(a) * r, 1.5, z + Math.sin(a) * r);
    panel.rotation.y = -a - Math.PI / 2;
    g.add(panel);
  }
  // the roof: two stacked cones, so the tent has a shoulder and a peak
  const roof = new THREE.Mesh(new THREE.ConeGeometry(r + 1.1, 4.4, 12), mat(A));
  roof.position.set(x, 5.2, z);
  roof.castShadow = true;
  g.add(roof);
  const peak = new THREE.Mesh(new THREE.ConeGeometry(r * 0.52, 3.2, 12), mat(B));
  peak.position.set(x, 8.2, z);
  peak.castShadow = true;
  g.add(peak);
  g.add(cylMesh(0.09, 3.0, THEME_COLORS.steelDark, x, 11.0, z, 6));
  const flag = boxMesh(1.6, 0.9, 0.06, THEME_COLORS.tentC, x + 0.85, 12.1, z, { shadow: false });
  g.add(flag);
  // the ring of bulbs over the flap, and the boards either side of it
  for (let i = 0; i < 9; i += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshBasicMaterial({ color: THEME_COLORS.bulb }));
    bulb.position.set(x - r - 0.2, 3.5 - Math.sin((i / 8) * Math.PI) * 0.4, z - 3.2 + i * 0.8);
    g.add(bulb);
  }
  root.add(g);
}

/** The two land gates, the rocket and the dome: the pieces that stand on `root`
 *  because they are lit or tall, and the buildings, which merge with the rest. */
function buildOuterLands(root, deco) {
  buildOuterBuildings(deco);
  buildRocket(root);
  buildPlanetarium(root);
  buildBigTop(root);
  zoneGate(deco, ...gateAt(203), faceOut(203), 'FRONTIERLAND', THEME_COLORS.tentC, 12);
  zoneGate(deco, ...gateAt(326), faceOut(326), 'MOON PORT', SPACE_GLOW, 12);
  zoneGate(deco, ...gateAt(13), faceOut(13), 'THE BIG TOP', THEME_COLORS.tentA, 10);
}

/** A land gate stands at the mouth of its own path, twelve metres off the ring. */
function gateAt(deg) {
  const p = polar(THEME_RING + 14, deg);
  return [p.x, p.z];
}

/** The guests of the new lands: a queue at the saloon, at the mine and at the
 *  rocket, a family at the dome and the crowd at the mouth of the big top. */
const OUTER_CROWD = [
  { ...polar(71, 195), rot: Math.PI / 2 }, // at the saloon's porch
  { ...polar(72, 198), rot: Math.PI / 2 },
  { ...polar(86, 196), rot: Math.PI / 2 }, // at the mine's adit
  { ...polar(81, 212), rot: Math.PI }, // under the water tower
  { ...polar(84, 318), rot: Math.PI / 2 }, // at the rocket's gantry
  { ...polar(79, 320), rot: Math.PI / 2 },
  { ...polar(76, 336), rot: Math.PI }, // at the planetarium door
  { ...polar(82, 344), rot: Math.PI }, // at the terminal
  { ...polar(80, 13), rot: -Math.PI / 2 }, // at the mouth of the big top
  { ...polar(79, 16), rot: -Math.PI / 2 },
  { ...polar(40, 236), rot: Math.PI / 2 }, // on the hub lawn
  { ...polar(43, 250), rot: -Math.PI / 2 },
  { ...polar(36, 280), rot: Math.PI / 2 }, // in the jungle camp
  { ...polar(42, 292), rot: -Math.PI / 2 },
];

/* The new lands make their own noise, and the mixer reads the same table: the
 * saloon's piano, the rocket's gantry and the big top's calliope. */
THEME_RIDE_SOUNDS.push(
  { kind: 'games', ...polar(74, 197), radius: 30 },
  { kind: 'drop', ...polar(88, 318), radius: 34 },
  { kind: 'band', ...polar(90, 13), radius: 30 },
  { kind: 'games', ...polar(40, 238), radius: 20 },
  { kind: 'swing', ...polar(46, 284), radius: 26 },
);

/* ---- the midway games: each booth keeps a collider of its own, and its target
 *  set goes down when a body or a blast reaches it. ---- */
const gameBodies = [];
const gameBroken = [];

function createGameBreaks(RAPIER, world) {
  gameBodies.length = 0;
  gameBroken.length = 0;
  for (const slot of GAME_SLOTS) {
    const rot = slot.rot || 0;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(slot.x, 1.05, slot.z)
        .setRotation({ x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) }),
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.5, 1.05, 1.1).setFriction(0.8), body);
    gameBodies.push(body);
    gameBroken.push(false);
  }
}

/** Knock down every game the hit reaches. The targets go, the booth stays. */
function breakGames(p, scale = 1) {
  const out = [];
  for (let i = 0; i < GAME_SLOTS.length; i += 1) {
    if (gameBroken[i]) continue;
    const slot = GAME_SLOTS[i];
    const reach = 3.4 + 2.0 * scale;
    const dx = p.x - slot.x;
    const dz = p.z - slot.z;
    if (dx * dx + dz * dz > reach * reach) continue;
    if (p.y < -2 || p.y > 7) continue;
    gameBroken[i] = true;
    const booth = gameBooths[i];
    if (booth) for (const t of booth.targets) t.visible = false;
    out.push({
      id: booth ? booth.id : slot.kind,
      label: slot.label,
      kind: slot.kind,
      x: slot.x,
      y: 1.8,
      z: slot.z,
      points: 1600,
    });
  }
  return out;
}

function resetGames() {
  for (let i = 0; i < gameBroken.length; i += 1) gameBroken[i] = false;
  for (const booth of gameBooths) {
    for (const t of booth.targets) t.visible = true;
  }
}

function createCastleBreaks(RAPIER, world) {
  castleRapier = RAPIER;
  castleWorld = world;
  for (const sec of CASTLE_SECTIONS) {
    sec.broken = false;
    addCastleBody(sec);
  }
}

/**
 * Take off every section a blast reaches, and only those. Returns what came
 * down, so main.js can throw the debris, pay the points and play the sound.
 */
function breakCastle(p, scale = 1) {
  const out = [];
  for (const sec of CASTLE_SECTIONS) {
    if (sec.broken) continue;
    // measured against the section's own footprint, so a hit on a roof, a wall
    // or a door does not take off a tower or a battlement metres away; a charge
    // at the foot of a tower still reaches the top it holds up
    const reach = 1.2 + 2.4 * scale;
    const dx = Math.max(0, Math.abs(p.x - sec.x) - sec.half.x);
    const dz = Math.max(0, Math.abs(p.z - sec.z) - sec.half.z);
    if (dx * dx + dz * dz > reach * reach) continue;
    const minY = sec.kind === 'battlement' ? sec.y - 4 : sec.y - 26;
    if (p.y < minY || p.y > sec.y + sec.half.y + 2) continue;
    sec.broken = true;
    if (sec.group) sec.group.visible = false;
    if (sec.body && castleWorld) {
      castleWorld.removeRigidBody(sec.body);
      sec.body = null;
    }
    out.push({ id: sec.id, label: sec.label, x: sec.x, y: sec.y, z: sec.z, points: sec.points, color: sec.color });
  }
  return out;
}

/** Put every section back: a retry starts with the castle whole again. */
function resetCastle() {
  if (!castleWorld || !castleRapier) return;
  for (const sec of CASTLE_SECTIONS) {
    if (sec.group) sec.group.visible = true;
    if (sec.broken) {
      sec.broken = false;
      addCastleBody(sec);
    }
  }
}

/**
 * The physics half. Returns the same contract every level returns, so main.js
 * does not need to know what a theme park is.
 */
/* ---- the sky pass ----------------------------------------------------------
 * The park was a ground-level toy box: more than a thousand things to hit in
 * the first two metres, and almost nothing above them, while the sling throws
 * the flyer forty metres up and the long arcs come down on the lawns. These
 * props give the flight something to touch. A ring of party balloons tethered
 * on the outer lawn, stray bunches adrift high over the park where the descent
 * crosses, the ring road's bulb strings made solid across the road, and six
 * trampolines on the grass that hand a landing back to the air. All of them are
 * ordinary kinematic props, so the hit, score, break and combo systems already
 * know them; the balloons and the bulb strings go through the same glass-break
 * path the street's windows use. */
// Every one of these stands inside the sling's aim fan AND inside the neutral
// reach: a full pull lands at most about 132 m from the sling, so a bunch past
// that distance (the old deg 60 / 280 / 290 / 310 anchors sat 136-156 m out)
// was out of reach for a normal pull (holding lift stretches the range to about
// 155-165 m, and even with lift those four east bunches were not hit in testing). The first six keep their places; the four re-sited
// ones now stand 48-105 m out on the south-west, frontier and balloon-ride
// approaches, and the fills cover the spots where shots used to land on bare
// paving: the entry court below the tower, the outer lawn at both yaw edges,
// the bounce line from skyTramp2 (SKY BOUNCE) and the ring string at deg 170
// (LIGHT SHOW).
const SKY_BALLOON_ANCHORS = [
  { r: 70, deg: 120 }, { r: 70, deg: 155 }, { r: 79, deg: 150 }, { r: 82, deg: 100 },
  { r: 79, deg: 115 }, { r: 70, deg: 190 },
  { r: 70, deg: 250 }, { r: 60, deg: 225 }, { r: 78, deg: 205 }, { r: 78, deg: 118 },
  { x: 30, z: 52 }, { x: 28, z: -50 }, { x: 63, z: 91 }, { x: 63, z: -91 },
  { x: -14, z: -6 }, { x: -14, z: 6 },
  { x: 33.0, z: 50.6 }, { x: 20.6, z: 9.4, y: 7.0 },
].map((k, i) => ({ ...(k.x !== undefined ? { x: k.x, z: k.z } : polar(k.r, k.deg)), deg: k.deg, y: k.y ?? 8.0, i }));
const SKY_DRIFTERS = [
  { x: 18, z: -6 }, { x: 38, z: 28 }, { x: 62, z: -44 }, { x: 86, z: -30 },
  { x: 52, z: 58 }, { x: 62, z: 62 }, { x: 73.8, z: 2.6, y: 20.0 }, { x: 70, z: -26 },
].map(({ x, z, y }, i) => ({ x, z, y: y ?? 24.5, i }));
// Every pad now stands inside the launch envelope. The four mid-field pads keep
// their places. skyTramp3 is moved to the far end of a full pull on the line to
// the swing tower: at 128 m a 98% pull lands on it and the 17 m/s bounce passes
// through the swing chairs (a landing there used to be a dead stop on the lawn).
// skyTramp0 and skyTramp6 sit on the north-west and north lawns below the party
// balloon bunches at (43.4, 68.9) and (30, 52), so a high-fall landing there
// bounces the flyer up into the bunch (SKY BOUNCE). The old three stood at
// 138-156 m, out of neutral reach. (The volcano's trigger column and the big
// wheel's gondolas are still out of reach by a normal throw.)
const SKY_TRAMPS = [
  { x: 41.0, z: 67.0 }, { ...polar(71, 104) }, { ...polar(71, 144) },
  { x: 85.1, z: 63.6 }, { x: 55.3, z: -13.1 }, { x: 42.0, z: 20.2 },
  { x: 26.4, z: 48.9 },
];
const RING_STRINGS = (() => {
  const COUNT = 18;
  const EDGE_IN = THEME_RING - ROAD_HALF - 1.4;
  const EDGE_OUT = THEME_RING + ROAD_HALF + 1.4;
  const out = [];
  for (let i = 0; i < COUNT; i += 1) {
    const deg = (i / COUNT) * 360 + 10;
    out.push({ i, deg, a: polar(EDGE_IN, deg), b: polar(EDGE_OUT, deg) });
  }
  return out;
})();
const skyVisuals = new Map();
function hideSkyVisual(id) { const g = skyVisuals.get(id); if (g) g.visible = false; }
function showSkyVisual(id) { const g = skyVisuals.get(id); if (g) g.visible = true; }

function createSkyProps(RAPIER, world) {
  const out = [];
  const EVENTS = RAPIER.ActiveEvents.COLLISION_EVENTS;
  const LAYER = 0x00010007;
  const kin = (x, y, z) => world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z),
  );
  for (const k of SKY_BALLOON_ANCHORS) {
    // a bunch of party balloons tied to a stake on the lawn, bobbing at 8 m
    const id = `skyBalloon${k.i}`;
    const body = kin(k.x, k.y, k.z);
    const colliders = [
      world.createCollider(
        RAPIER.ColliderDesc.ball(1.15).setFriction(0.2).setRestitution(0.55)
          .setCollisionGroups(LAYER).setActiveEvents(EVENTS), body,
      ),
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.13, 0.85, 0.13).setTranslation(0, 0.85 - k.y, 0)
          .setFriction(0.7).setRestitution(0.1)
          .setCollisionGroups(LAYER).setActiveEvents(EVENTS), body,
      ),
    ];
    out.push({
      id, type: 'balloon', name: 'PARTY BALLOONS', pos: { x: k.x, y: k.y, z: k.z },
      kinematic: true, bonus: 650, color: 0xef4f8a, breakable: 'glass',
      boxes: [{ half: { x: 1.0, y: 1.0, z: 1.0 }, offset: { x: 0, y: 0, z: 0 } }],
      body, colliders,
      hideVisual: () => hideSkyVisual(id), showVisual: () => showSkyVisual(id),
      prev: { x: k.x, y: k.y, z: k.z }, lastHit: -99, hits: 0,
    });
  }
  for (const k of SKY_DRIFTERS) {
    // a bunch that got away: high over the park, in the band the long arcs cross
    const id = `skyDrifter${k.i}`;
    const body = kin(k.x, k.y, k.z);
    const colliders = [
      world.createCollider(
        RAPIER.ColliderDesc.ball(1.15).setFriction(0.2).setRestitution(0.6)
          .setCollisionGroups(LAYER).setActiveEvents(EVENTS), body,
      ),
    ];
    out.push({
      id, type: 'balloon', name: 'STRAY BALLOONS', pos: { x: k.x, y: k.y, z: k.z },
      kinematic: true, bonus: 1100, color: 0xffd24a, breakable: 'glass',
      boxes: [{ half: { x: 1.0, y: 1.0, z: 1.0 }, offset: { x: 0, y: 0, z: 0 } }],
      body, colliders,
      hideVisual: () => hideSkyVisual(id), showVisual: () => showSkyVisual(id),
      prev: { x: k.x, y: k.y, z: k.z }, lastHit: -99, hits: 0,
    });
  }
  for (let i = 0; i < SKY_TRAMPS.length; i += 1) {
    // a sunken trampoline on the lawn: a hard, springy disc that sends a
    // landing back up and carries it on along the arc toward the outer stops
    const p = SKY_TRAMPS[i];
    const body = kin(p.x, 0.3, p.z);
    const colliders = [
      world.createCollider(
        RAPIER.ColliderDesc.cylinder(0.3, 2.25).setFriction(0.12).setRestitution(0.95)
          .setCollisionGroups(LAYER).setActiveEvents(EVENTS), body,
      ),
    ];
    out.push({
      id: `skyTramp${i}`, type: 'trampoline', name: 'TRAMPOLINE', pos: { x: p.x, y: 0.3, z: p.z },
      kinematic: true, bonus: 500, color: 0x2fb9c6,
      boxes: [{ half: { x: 2.2, y: 0.3, z: 2.2 }, offset: { x: 0, y: 0, z: 0 } }],
      body, colliders, bounce: true,
      prev: { x: p.x, y: 0.3, z: p.z }, lastHit: -99, hits: 0,
    });
  }
  for (const s of RING_STRINGS) {
    // the bulb catenary that was only a picture: a solid, breakable string
    // across the ring road at 4.2-5.3 m, so a low shot through the road takes
    // the lights out with it
    const ax = s.b.x - s.a.x;
    const az = s.b.z - s.a.z;
    const len = Math.hypot(ax, az);
    const ux = ax / len;
    const uz = az / len;
    const mx = (s.a.x + s.b.x) / 2;
    const mz = (s.a.z + s.b.z) / 2;
    const id = `ringString${s.i}`;
    const body = kin(mx, 4.75, mz);
    const ry = Math.atan2(ux, uz);
    const q = { x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) };
    const colliders = [];
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const along = (t - 0.5) * len;
      const y = 5.3 - Math.sin(t * Math.PI) * 1.1;
      colliders.push(world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.24, 0.3, len * 0.105)
          .setTranslation(ux * along, y - 4.75, uz * along).setRotation(q)
          .setFriction(0.3).setRestitution(0.35)
          .setCollisionGroups(LAYER).setActiveEvents(EVENTS), body,
      ));
    }
    out.push({
      id, type: 'lightString', name: 'LIGHT STRING', pos: { x: mx, y: 4.75, z: mz },
      kinematic: true, bonus: 450, color: 0xffe27a, breakable: 'glass',
      boxes: [{ half: { x: 0.24, y: 0.3, z: 1.0 }, offset: { x: 0, y: 0, z: 0 } }],
      body, colliders,
      hideVisual: () => hideSkyVisual(id), showVisual: () => showSkyVisual(id),
      prev: { x: mx, y: 4.75, z: mz }, lastHit: -99, hits: 0,
    });
  }
  return out;
}

/** Draws every sky prop: the balloon bunches, their stakes and strings, and the
trampolines. Each one is its own group, kept by prop id, so the break can hide
it and a restart can put it back (the bulb strings join the same table when
the ring road is built). */
function buildSkyDecor(root) {
  skyVisuals.clear();
  const C = THEME_COLORS;
  const palette = [0xef4f8a, 0xffd24a, 0x2fb9c6, 0xa77bff, 0xff7a18, 0x6fd36f, 0xff5a4a];
  const bunchMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  const bunchAt = (x, y, z, seed, tether) => {
    const g = new THREE.Group();
    if (tether) {
      // the stake and the string stay on the ground while the bunch bobs
      root.add(cylMesh(0.09, 1.1, 0x8a5f34, x, 0.55, z, 6));
      root.add(coneMesh(0.24, 0.42, 0xd9b23c, x, 1.28, z, 8));
      const h = Math.max(0.4, y - 2.7);
      root.add(cylMesh(0.018, h, 0xe6dfcc, x, 1.45 + h / 2, z, 4, { shadow: false }));
    }
    // seven balloons, one painted mesh: the colours live in the vertices so the
    // bunch costs one draw call instead of seven
    const balls = [
      [0, 0.05, 0.55], [0.46, 0.12, 0.05], [-0.46, 0.08, 0.12], [0.08, 0.36, -0.5],
      [-0.14, 0.42, 0.44], [0.38, -0.26, 0.48], [-0.4, -0.2, -0.44],
    ];
    const geos = balls.map(([ox, oy, oz], j) => {
      const geo = new THREE.SphereGeometry(0.43, 10, 8);
      geo.scale(1, 1.18, 1);
      geo.translate(x + ox, y + oy, z + oz);
      const c = new THREE.Color(palette[(seed + j) % palette.length]);
      const n = geo.attributes.position.count;
      const colors = new Float32Array(n * 3);
      for (let q = 0; q < n; q += 1) {
        colors[q * 3] = c.r;
        colors[q * 3 + 1] = c.g;
        colors[q * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return geo;
    });
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    const m = new THREE.Mesh(merged, bunchMat);
    m.castShadow = true;
    g.add(m);
    return g;
  };
  for (const k of SKY_BALLOON_ANCHORS) {
    const id = `skyBalloon${k.i}`;
    const g = bunchAt(k.x, k.y, k.z, k.i, true);
    skyVisuals.set(id, g);
    root.add(g);
  }
  for (const k of SKY_DRIFTERS) {
    const id = `skyDrifter${k.i}`;
    const g = bunchAt(k.x, k.y, k.z, k.i + 3, false);
    skyVisuals.set(id, g);
    root.add(g);
  }
  SKY_TRAMPS.forEach((p, i) => {
    const g = new THREE.Group();
    g.add(cylMesh(2.28, 0.16, 0x3f4550, p.x, 0.5, p.z, 24));
    g.add(cylMesh(2.02, 0.1, 0x2fb9c6, p.x, 0.555, p.z, 24));
    g.add(cylMesh(0.95, 0.06, 0xffd24a, p.x, 0.585, p.z, 20));
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * TAU;
      g.add(cylMesh(0.09, 0.5, 0x3f4550, p.x + Math.cos(a) * 2.05, 0.25, p.z + Math.sin(a) * 2.05, 6));
    }
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.42),
      new THREE.MeshBasicMaterial({ map: boardTexture('BOUNCE!', { bg: '#0f2f3a', fg: '#ffd24a' }) }),
    );
    sign.position.set(p.x, 1.5, p.z - 2.6);
    sign.rotation.y = 0;
    g.add(sign);
    g.add(cylMesh(0.05, 1.5, C.steelDark || 0x3f4550, p.x - 0.78, 0.75, p.z - 2.6, 5, { shadow: false }));
    g.add(cylMesh(0.05, 1.5, C.steelDark || 0x3f4550, p.x + 0.78, 0.75, p.z - 2.6, 5, { shadow: false }));
    mergeDressing(g);
    skyVisuals.set(`skyTramp${i}`, g);
    root.add(g);
  });
  // the bunches bob a hand's width on the night air, so they read as balloons
  // and not as painted sky; the colliders stay where the hit is scored
  const bob = [];
  for (const k of SKY_BALLOON_ANCHORS) bob.push({ g: skyVisuals.get(`skyBalloon${k.i}`), y: k.y, amp: 0.22, w: 0.9, p: k.i });
  for (const k of SKY_DRIFTERS) bob.push({ g: skyVisuals.get(`skyDrifter${k.i}`), y: k.y, amp: 0.35, w: 0.6, p: k.i * 1.7 });
  return (dt, t) => {
    for (const b of bob) {
      if (!b.g) continue;
      b.g.position.y = Math.sin(t * b.w + b.p) * b.amp;
    }
  };
}

export function createThemeParkLevel(RAPIER, world, opts = {}) {
  // Device profile: a phone carries the same park with a thinner crowd, as the
  // water park does. Tests and the desktop call it with no options, so they
  // keep the full cast.
  const crowdDensity = Math.min(1, Math.max(0.15, opts.crowdDensity ?? 1));
  const statics = themeSolids();
  const staticBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const MIN_HALF = 0.15; // nothing solid is thinner than a fast body's step
  for (const s of statics) {
    let desc = s.cyl
      ? RAPIER.ColliderDesc.cylinder(Math.max(MIN_HALF, s.cyl.h), Math.max(MIN_HALF, s.cyl.r))
      : RAPIER.ColliderDesc.cuboid(
        Math.max(MIN_HALF, s.half.x),
        Math.max(MIN_HALF, s.half.y),
        Math.max(MIN_HALF, s.half.z),
      );
    desc = desc
      .setTranslation(s.pos.x, s.pos.y, s.pos.z)
      .setFriction(0.9)
      .setRestitution(0.04);
    // a turned solid (a stall facing the ring, a chord of the round fence) is
    // turned in the solver too, or a visible wall would not be the wall it hits.
    // `pitch` turns a solid about the z axis as well (the castle's step ramp).
    if (s.rot || s.pitch) {
      const yaw = s.rot || 0;
      const pitch = s.pitch || 0;
      const sy = Math.sin(yaw / 2);
      const cy = Math.cos(yaw / 2);
      const sz = Math.sin(pitch / 2);
      const cz = Math.cos(pitch / 2);
      desc = desc.setRotation({ x: sy * sz, y: sy * cz, z: cy * sz, w: cy * cz });
    }
    world.createCollider(desc, staticBody);
  }

  createCastleBreaks(RAPIER, world);
  createGameBreaks(RAPIER, world);
  foodTruckState.length = 0;
  for (const truck of FOOD_TRUCKS) {
    foodTruckState.push({ id: `truck-${truck.sign.toLowerCase()}`, broken: false, points: 7000 });
  }
  createFoodTruckBodies(RAPIER, world);

  const teacupRide = createTeacupRide(RAPIER, world);
  const ferrisRide = createFerrisRide(RAPIER, world);
  const trainRide = createTrainRide(RAPIER, world);
  const coasterRing = createCoasterRide(RAPIER, world, { ...COASTER_RIDES.ring, id: 'ring' });
  const coasterLoop = createCoasterRide(RAPIER, world, { ...COASTER_RIDES.loop, id: 'loop' });
  // the two scenery coasters: physical track and moving cars, no seat score
  const coasterKiddie = createScenicCoasterRide(RAPIER, world, {
    id: 'kiddie', points: kiddieLoopPoints(), cars: 4, lap: 26, gap: 0.02,
  });
  const coasterVolcano = createScenicCoasterRide(RAPIER, world, {
    id: 'volcano', points: VOLCANO_RACER, cars: 4, lap: 30, gap: 0.014,
  });
  const extraRides = createExtraRides(RAPIER, world);
  // Phase 11: the sprung carnival luggage scale on the Big Coaster platform
  // edge. Built only for ordinary Theme Park free play (`opts.phase11`), so
  // every other mode and map has no extra body, collider or prop.
  let protoScale = null;
  if (opts.phase11 === true) {
    const P = COASTER_SEAT_PROTO;
    const tan = coasterRing.curve.getTangentAt(0);
    const yaw = Math.atan2(tan.x, tan.z);
    const w = stationLocalToWorld(coasterRing, P.scale.x, P.scale.y, P.scale.z);
    const bod = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(w.x, w.y, w.z)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }),
    );
    const col = world.createCollider(
      RAPIER.ColliderDesc.cuboid(P.scale.half.x, P.scale.half.y, P.scale.half.z)
        .setFriction(0.7)
        .setRestitution(0.22),
      bod,
    );
    protoScale = {
      id: 'p11Scale', type: 'luggageScale', name: 'LUGGAGE SCALE',
      pos: { x: w.x, y: w.y, z: w.z }, half: { ...P.scale.half },
      boxes: [{ half: { ...P.scale.half }, offset: { x: 0, y: 0, z: 0 } }],
      color: 0xd94a3d, density: 40, bonus: 500,
      body: bod, colliders: [col], kinematic: true,
      prev: { x: 0, y: 0, z: 0 },
      face: { x: Math.sin(yaw), z: Math.cos(yaw) },
      stationLocal: { ...P.scale },
      home: {
        pos: { x: w.x, y: w.y, z: w.z },
        rot: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
      },
      proto: 'last-seat',
    };
  }
  // ---- the two rides drawn on the scene clock: their bodies follow the drawn
  // part, one frame behind, so a thrown body meets the car or the cabin it sees
  const rigBodies = { dodgem: null, drop: null, balloon: null };
  const RV = new THREE.Vector3();
  const RQ = new THREE.Quaternion();
  function syncRig() {
    const dod = MOVING_RIDES.dodgem;
    if (dod && !rigBodies.dodgem) {
      rigBodies.dodgem = dod.cars.map(() => {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.95, 0.225, 0.65).setTranslation(0, 0.55, 0).setFriction(0.7).setRestitution(0.12),
          body,
        );
        return body;
      });
    }
    if (dod && rigBodies.dodgem) {
      for (let i = 0; i < dod.cars.length; i += 1) {
        const car = dod.cars[i].car;
        car.updateWorldMatrix(true, false);
        car.getWorldPosition(RV);
        car.getWorldQuaternion(RQ);
        rigBodies.dodgem[i].setNextKinematicTranslation({ x: RV.x, y: RV.y, z: RV.z });
        rigBodies.dodgem[i].setNextKinematicRotation({ x: RQ.x, y: RQ.y, z: RQ.z, w: RQ.w });
      }
    }
    const drop = MOVING_RIDES.drop;
    if (drop && !rigBodies.drop) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
      buildDropCabinColliders(RAPIER, world, body);
      rigBodies.drop = body;
    }
    if (drop && rigBodies.drop) {
      drop.cabin.updateWorldMatrix(true, false);
      drop.cabin.getWorldPosition(RV);
      rigBodies.drop.setNextKinematicTranslation({ x: RV.x, y: RV.y, z: RV.z });
    }
    const bal = MOVING_RIDES.balloon;
    if (bal && !rigBodies.balloon) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
      world.createCollider(RAPIER.ColliderDesc.ball(3.2).setFriction(0.4).setRestitution(0.15), body);
      rigBodies.balloon = body;
    }
    if (bal && rigBodies.balloon) {
      bal.group.updateWorldMatrix(true, false);
      bal.group.getWorldPosition(RV);
      rigBodies.balloon.setNextKinematicTranslation({ x: RV.x, y: RV.y, z: RV.z });
    }
  }

  const rides = {
    update(step, rider = null) {
      teacupRide.update(step);
      ferrisRide.update(step);
      trainRide.update(step);
      coasterRing.update(step, rider);
      coasterLoop.update(step, rider);
      coasterKiddie.update(step);
      coasterVolcano.update(step);
      swingFlyerAngle = (swingFlyerAngle + step * 0.5) % (Math.PI * 2);
      swingMillAngle = (swingMillAngle + step * 0.34) % (Math.PI * 2);
      extraRides.update(step);
      syncRig();
    },
    takeSeat(p, flyer = 'player') {
      return coasterRing.takeSeat(p, flyer) || coasterLoop.takeSeat(p, flyer)
        || teacupRide.takeSeat(p, flyer) || ferrisRide.takeSeat(p, flyer) || trainRide.takeSeat(p, flyer);
    },
    hit(seat) {
      if (seat && seat.kind === 'teacup') teacupRide.hit(seat.index);
    },
    /** Clear rider ownership without clearing any ride clock or seat award. */
    clearOwnership(flyer = 'player') {
      coasterRing.release(flyer);
      coasterLoop.release(flyer);
    },
    /** Is the flyer sitting inside a roller coaster car? (OUCH exit assist) */
    seatedOnCoaster(p) {
      return coasterRing.seated(p) || coasterLoop.seated(p);
    },
    seats: [...coasterRing.seats, ...coasterLoop.seats, ...teacupRide.seats, ...ferrisRide.seats, ...trainRide.seats],
    coasters: [coasterRing, coasterLoop],
    // the other rides: real physics halves for the physical tests and the report
    teacups: teacupRide,
    ferris: ferrisRide,
    carousel: extraRides.carousel,
    flyer: extraRides.flyer,
    mill: extraRides.mill,
    drop: extraRides.drop,
    dodgem: extraRides.dodgem,
    balloon: extraRides.balloon,
    extras: extraRides,
  };

  // the explosive crates at the foot of the castle's marked sections, and the
  // light toys of the prize station
  const props = [
    ...createCastleCrates(RAPIER, world),
    ...createShowRack(RAPIER, world),
    ...createVolcanoCrates(RAPIER, world),
    ...createPrizeToys(RAPIER, world),
    ...createSmashProps(RAPIER, world),
    ...createLandingYard(RAPIER, world),
    ...createParkProps(RAPIER, world),
    ...createSideShows(RAPIER, world),
    ...createOuterProps(RAPIER, world),
    ...createBreakableTrees(RAPIER, world),
    ...createSkyProps(RAPIER, world),
    ...createParkVisitors(RAPIER, world, crowdDensity),
    ...(protoScale ? [protoScale] : []),
  ];

  // Give the park's loose props the same physics as the street's: real mass, its
  // own grip and bounce, and a shove that pays. Without this a bench in the park
  // is scenery that only the solver can nudge, while the same bench in town flies.
  for (const p of props) {
    // Phase 17 props use their authored density so the new chains carry real
    // momentum; existing Theme Park props keep their old tuning so unrelated
    // castle and ride checks do not shift.
    const phase17Mass = typeof p.id === 'string' && (p.id.startsWith('p17') || p.id.startsWith('chain'));
    if (!p.npc && !p.kinematic) prepareProp(p, phase17Mass ? (p.density || 1) : 1);
    // Phase 17: the ticket rack -> balloon rig -> prize line is tuned to glide,
    // so one hit carries through all three stages instead of each light prop
    // stopping dead against the next. Only the chain props lose grip.
    if (typeof p.id === 'string' && p.id.startsWith('chain')) {
      for (const c of p.colliders || []) if (typeof c.setFriction === 'function') c.setFriction(0.035);
      if (p.body && typeof p.body.setLinearDamping === 'function') p.body.setLinearDamping(0.03);
    }
  }

  // Remember where every prop stands. The park's prop builders do not all set a
  // home, and without one a retry cannot put a broken crate or tree back.
  for (const p of props) {
    if (!p.home) {
      const t = p.body.translation();
      const r = p.body.rotation();
      p.home = { pos: { x: t.x, y: t.y, z: t.z }, rot: { x: r.x, y: r.y, z: r.z, w: r.w } };
    }
  }

  return {
    statics,
    props,
    shops: [],
    water: null,
    // the park express: the cars, the keg and the way out of it
    train: trainRide,
    bounds: THEME_GROUND,
    // the rides that move: main.js steps this inside the physics step, so a cup
    // hands its motion to the solver instead of teleporting under a resting body
    rides,
    // the castle's marked sections: a blast near one takes it off
    breakCastle,
    // the midway games: a hit near a booth knocks its targets down
    breakGames,
    // the food trucks: an explosion within reach sets one off
    boomTrucks,
    // the volcano's one trigger: a column under the open crater, from the
    // chamber floor to the throat. A drop through the rim falls into it; the
    // ground-level mouth reaches the same column. There is no second trigger.
    volcanoAt(p) {
      const dx = p.x - VOLCANO.x;
      const dz = p.z - VOLCANO.z;
      if (dx * dx + dz * dz > VOLCANO.trigger * VOLCANO.trigger) return null;
      if (p.y > VOLCANO.triggerTop || p.y < -0.5) return null;
      return {
        x: VOLCANO.x, y: VOLCANO.roofY - 1.0, z: VOLCANO.z,
        top: VOLCANO.height, openR: VOLCANO.openR,
      };
    },
    // the haunted manor: the clear doorway is the trigger, the walls either side
    // are not, and the tall chimney is where the flyer comes back out. The house
    // is turned to face the sling, so the zone carries the same yaw: the trigger
    // box is the entrance in the house's own frame, and it turns with the house.
    // It reaches from the porch steps to just inside the hall, so a flyer that
    // lands on the steps at the door is taken in as surely as one that flies
    // straight through the opening, while a miss beside the door still is not.
    haunt: (() => {
      const axis = { x: Math.cos(MANOR.yaw), z: -Math.sin(MANOR.yaw) }; // into the house
      const side = { x: Math.sin(MANOR.yaw), z: Math.cos(MANOR.yaw) };  // across the doorway
      const zoneFrom = MANOR_FRONT - 2.2;                           // the top step and the threshold
      const zoneTo = MANOR_FRONT + MANOR_OPEN.wall + 0.45;          // just inside the hall
      const zoneAt = manorPoint((zoneFrom + zoneTo) / 2, 0);
      const doorAt = manorPoint(MANOR_FRONT - 0.2, 0);
      const hallAt = manorPoint(MANOR_FRONT + MANOR_OPEN.wall * 0.5, 0);
      const exitAt = manorPoint(MANOR_CHIMNEY.x, MANOR_CHIMNEY.z);
      return {
        zone: {
          x: zoneAt.x,
          z: zoneAt.z,
          yaw: MANOR.yaw,
          hx: (zoneTo - zoneFrom) / 2,
          hz: MANOR_OPEN.halfW - 0.1,
          yMax: MANOR_OPEN.threshold + MANOR_OPEN.height,
        },
        axis,
        side,
        door: { x: doorAt.x, y: 1.7, z: doorAt.z },
        hall: { x: hallAt.x, y: 1.55, z: hallAt.z },
        exit: { x: exitAt.x, y: MANOR_CHIMNEY.top + 0.55, z: exitAt.z },
        opening: { ...MANOR_OPEN },
        chimney: { ...manorPoint(MANOR_CHIMNEY.x, MANOR_CHIMNEY.z), top: MANOR_CHIMNEY.top },
        // the chimney throws the flyer out over the front lawn, back toward the sling
        throwDir: { x: -axis.x * 0.74, y: 0.66, z: -axis.z * 0.74 },
        inDoor(p) { return inHauntDoor(this.zone, p); },
      };
    })(),
    // the castle chute: the open gate takes the flyer, the back door spits it
    // out into the east side of the park with force
    castleChute: {
      zone: { ...CASTLE_CHUTE_GATE.zone },
      door: { ...CASTLE_CHUTE_GATE.door },
      exit: { ...CASTLE_CHUTE_GATE.exit },
      hall: { ...CASTLE_HALL },
      inDoor(p) { return inCastleDoor(this.zone, p); },
    },
    // the catapult yard behind the keep: the back-door landing, packed with
    // light targets so the launch chains straight into a combo
    yard: {
      ...CASTLE_LANDING,
      count: LANDING_YARD_TARGETS.length,
      inYard(p) {
        return Math.abs(p.x - CASTLE_LANDING.xMin - (CASTLE_LANDING.xMax - CASTLE_LANDING.xMin) / 2)
          <= (CASTLE_LANDING.xMax - CASTLE_LANDING.xMin) / 2
          && Math.abs(p.z - CASTLE_LANDING.z) <= CASTLE_LANDING.halfW;
      },
    },
    reset() {
      // every prop goes home: a destroyed crate is parked far below the park on
      // a break (see creditDestroy), so without this a retry keeps the park empty
      for (const p of props) {
        // anything a blast parked below the park (Fixed, y -60) has to become a
        // real dynamic body again, or a restart leaves it frozen in place
        p.body.setBodyType(
          p.kinematic ? RAPIER.RigidBodyType.KinematicPositionBased : RAPIER.RigidBodyType.Dynamic,
          true,
        );
        if (p.home) {
          p.body.setTranslation(p.home.pos, true);
          p.body.setRotation(p.home.rot, true);
        }
        p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        p.broken = false;
        p.felled = false;
        p.hits = 0;
        p.lastHit = -99;
        p.armed = p.explosive;
        p.chainQueued = false;
        // a broken tree is out of the instanced wood as well as out of physics
        if (p.treeIndex !== undefined) showParkTree(p.treeIndex);
        // and a popped bunch of balloons or a dark string of bulbs comes back
        if (typeof p.showVisual === 'function') p.showVisual();
      }
      teacups.angle = 0;
      teacups.spin = teacups.spin.map(() => 0);
      ferris.angle = 0;
      trainRide.reset();
      coasterRing.reset();
      coasterLoop.reset();
      coasterKiddie.reset();
      coasterVolcano.reset();
      resetCastle();
      resetGames();
      resetFoodTrucks();
      for (const crate of castleCrates) {
        crate.armed = true;
        crate.chainQueued = false;
      }
      for (const crate of volcanoCrates) {
        crate.armed = true;
        crate.chainQueued = false;
      }
      rides.seats.forEach((s) => { s.used = false; });
    },
    snapshot() {},
  };
}

/**
 * The big wheel's physics half. Every gondola is a kinematic body with a floor
 * and four walls, hung under the rim and kept upright, so a body that lands in
 * one rides the wheel instead of falling through it.
 */
function createFerrisRide(RAPIER, world) {
  ferris.cabins = new Array(WHEEL.cabins).fill(null).map(() => ({ x: WHEEL.x, y: WHEEL.hubY - 1.9, z: WHEEL.z }));
  ferris.bodies = [];
  ferris.seats = [];
  for (let i = 0; i < WHEEL.cabins; i += 1) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(WHEEL.x, WHEEL.hubY - 1.9, WHEEL.z),
    );
    // the cabin floor, walls tall enough for a standing flyer (top +1.48), and
    // a solid roof slab (top +1.61). The front (+z) side is a low sill (the
    // drawn safety bar), so a rider can be thrown out under the roof.
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.05, 0.08, 0.85).setTranslation(0, 0.1, 0).setFriction(0.6), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.05, 0.11, 0.06).setTranslation(0, 0.29, 0.85).setRestitution(0.1), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.05, 0.65, 0.06).setTranslation(0, 0.83, -0.85).setRestitution(0.1), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.06, 0.65, 0.85).setTranslation(1.05, 0.83, 0).setRestitution(0.1), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.06, 0.65, 0.85).setTranslation(-1.05, 0.83, 0).setRestitution(0.1), body);
    // the drawn cabin roof slab (2.4 x 0.14 x 2.0 centred at +1.54): solid, so
    // a flyer thrown at the cabin from above lands on the roof
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.12, 0.07, 0.95).setTranslation(0, 1.54, 0).setRestitution(0.1), body);
    ferris.bodies.push(body);
    ferris.seats.push({ kind: 'ferris', index: i, x: WHEEL.x, y: WHEEL.hubY - 1.9, z: WHEEL.z, used: false });
  }

  function update(step) {
    // a slow wheel: one turn takes about seventy seconds, so a gondola is a
    // place to stand and watch the park from, not a ride that throws you
    ferris.angle = (ferris.angle + step * 0.09) % (Math.PI * 2);
    for (let i = 0; i < WHEEL.cabins; i += 1) {
      const a = ferris.angle + (i / WHEEL.cabins) * Math.PI * 2;
      const x = WHEEL.x + Math.cos(a) * WHEEL.radius;
      const y = WHEEL.hubY + Math.sin(a) * WHEEL.radius - 1.9;
      const z = WHEEL.z;
      const cab = ferris.cabins[i];
      cab.x = x;
      cab.y = y;
      cab.z = z;
      ferris.bodies[i].setNextKinematicTranslation({ x, y, z });
      const seat = ferris.seats[i];
      seat.x = x;
      seat.y = y;
      seat.z = z;
    }
  }

  update(0);

  return {
    update,
    seats: ferris.seats,
    hit() {},
    takeSeat(p) {
      for (const seat of ferris.seats) {
        if (seat.used) continue;
        if (Math.abs(p.x - seat.x) > 1.0) continue;
        if (Math.abs(p.z - seat.z) > 0.85) continue;
        if (p.y < seat.y - 0.3 || p.y > seat.y + 1.5) continue;
        seat.used = true;
        return seat;
      }
      for (const seat of ferris.seats) {
        if (seat.used && Math.hypot(p.x - seat.x, p.z - seat.z) > 3.5) seat.used = false;
      }
      return null;
    },
  };
}

/**
 * Phase 6 — headless and moving-collider half of the other rides. The carousel
 * deck and its ten horses, the two swing rotors, the drop cabin and the six
 * dodgem cars each get a kinematic body on the same table as the drawn parts.
 * The browser's scene builder already gives the drop cabin and the dodgem cars
 * their bodies (see syncRig), so those two are only built when no scene exists;
 * the carousel and swing seats are always physical, which closes the gap where
 * a body could stand on a turning deck and never be carried.
 */
function createExtraRides(RAPIER, world) {
  const qY = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
  const state = { angle: 0 };

  // ---- carousel: a spinning deck disc and ten solid horses
  const carBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(RIDES.carousel.x, 0, RIDES.carousel.z),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cylinder(0.06, 7.35).setTranslation(0, 0.97, 0).setFriction(0.9),
    carBody,
  );
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.75, 0.52, 0.28)
        .setTranslation(Math.cos(a) * 5.7, 2.0, Math.sin(a) * 5.7)
        .setRotation(qY(-a + Math.PI / 2))
        .setFriction(0.7),
      carBody,
    );
  }
  state.angle = 0;

  // ---- the swing tower: ten hanging seats on the rotating crown
  const flyerSeats = [];
  for (let i = 0; i < 10; i += 1) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.08, 0.45).setFriction(0.85), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.375, 0.06).setTranslation(0, 0.42, 0.42).setRestitution(0.15), body);
    flyerSeats.push({ body, phase: (i / 10) * Math.PI * 2, x: RIDES.flyer.x + Math.cos(i / 10 * Math.PI * 2) * 8, y: 25.3, z: RIDES.flyer.z + Math.sin(i / 10 * Math.PI * 2) * 8 });
  }
  // ---- the windmill swings: four wooden benches
  const millSeats = [];
  for (let i = 0; i < 4; i += 1) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.95, 0.09, 0.425).setFriction(0.85), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.95, 0.35, 0.07).setTranslation(0, 0.32, 0.45).setRestitution(0.15), body);
    millSeats.push({ body, phase: (i / 4) * Math.PI * 2, x: RIDES.mill.x + Math.cos(i / 4 * Math.PI * 2) * 3.8, y: 4.95, z: RIDES.mill.z - Math.sin(i / 4 * Math.PI * 2) * 3.8 });
  }

  // ---- the drifting sky balloon (headless only; the scene owns the drawn one)
  let balloon = null;
  if (!MOVING_RIDES.balloon) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(THEME_HUB.x + 40, 28, THEME_HUB.z),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(3.2).setFriction(0.4).setRestitution(0.15), body);
    balloon = { body, clock: 0, x: THEME_HUB.x + 40, y: 28, z: THEME_HUB.z };
  }
  // ---- the drop tower cabin (headless only; the scene owns the drawn one)
  let drop = null;
  if (!MOVING_RIDES.drop) {
    const { x, z } = NEW_LAND.drop;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 2.0, z),
    );
    buildDropCabinColliders(RAPIER, world, body);
    drop = { body, clock: 0, y: 2.0, x, z, height: (c) => dropHeight(c) };
  }
  // ---- the dodgem cars (headless only; the scene owns the drawn six)
  let dodgem = null;
  if (!MOVING_RIDES.dodgem) {
    const D = NEW_LAND.dodgem;
    const cars = [];
    for (let i = 0; i < 6; i += 1) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
      // the collider wraps the drawn body shell: the car group sits on the
      // rink floor (y 0.46) and its 1.9 x 0.45 x 1.3 shell is centred at +0.55
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.95, 0.225, 0.65).setTranslation(0, 0.55, 0).setFriction(0.65).setRestitution(0.14),
        body,
      );
      cars.push({ body, phase: i * 1.05, r: 3.2 + (i % 3) * 0.95, dir: i % 2 ? 1 : -1, x: D.x, z: D.z, y: 0.46 });
    }
    dodgem = { cars, clock: 0, x: D.x, z: D.z, rot: D.rot, radius: 8.2 };
  }

  function update(step) {
    state.angle = (state.angle + step * 0.26) % (Math.PI * 2);
    carBody.setNextKinematicRotation(qY(state.angle));
    // open seating positions are recomputed each frame so tests can aim at them
    for (const s of flyerSeats) {
      s.x = RIDES.flyer.x + Math.cos(s.phase - swingFlyerAngle) * 8;
      s.z = RIDES.flyer.z + Math.sin(s.phase - swingFlyerAngle) * 8;
      s.body.setNextKinematicTranslation({ x: s.x, y: s.y, z: s.z });
      s.body.setNextKinematicRotation(qY(swingFlyerAngle));
    }
    for (const s of millSeats) {
      const a = s.phase + swingMillAngle;
      s.x = RIDES.mill.x + Math.cos(a) * 3.8;
      s.z = RIDES.mill.z - Math.sin(a) * 3.8;
      s.body.setNextKinematicTranslation({ x: s.x, y: s.y, z: s.z });
      // the drawn bench sits at arm angle phase + rotor angle, so the collider
      // turns by the same total angle and its backrest stays under the drawing
      s.body.setNextKinematicRotation(qY(s.phase + swingMillAngle));
    }
    if (balloon) {
      balloon.clock += step;
      const a = balloon.clock * 0.05;
      balloon.x = THEME_HUB.x + Math.cos(a) * 40;
      balloon.y = 28 + Math.sin(balloon.clock * 0.5) * 1.6;
      balloon.z = THEME_HUB.z + Math.sin(a) * 40;
      balloon.body.setNextKinematicTranslation({ x: balloon.x, y: balloon.y, z: balloon.z });
    }
    if (drop) {
      drop.clock = (drop.clock + step) % 16;
      drop.y = dropHeight(drop.clock);
      drop.body.setNextKinematicTranslation({ x: drop.x, y: drop.y, z: drop.z });
    }
    if (dodgem) {
      dodgem.clock += step;
      const c = Math.cos(dodgem.rot);
      const sn = Math.sin(dodgem.rot);
      for (const car of dodgem.cars) {
        const a = dodgem.clock * 0.5 * car.dir + car.phase;
        const lx = Math.cos(a) * car.r;
        const lz = Math.sin(a) * car.r;
        car.x = dodgem.x + lx * c + lz * sn;
        car.z = dodgem.z - lx * sn + lz * c;
        const yaw = (car.dir > 0 ? -a - Math.PI / 2 : -a + Math.PI / 2) + dodgem.rot;
        car.body.setNextKinematicTranslation({ x: car.x, y: car.y, z: car.z });
        car.body.setNextKinematicRotation(qY(yaw));
      }
    }
  }

  return {
    update,
    state,
    carousel: { body: carBody, angle: () => state.angle },
    flyer: { seats: flyerSeats, angle: () => swingFlyerAngle },
    mill: { seats: millSeats, angle: () => swingMillAngle },
    drop,
    dodgem,
    balloon,
    reset() {
      state.angle = 0;
      swingFlyerAngle = 0;
      swingMillAngle = 0;
      if (balloon) { balloon.clock = 0; balloon.x = THEME_HUB.x + 40; balloon.y = 28; balloon.z = THEME_HUB.z; balloon.body.setTranslation({ x: balloon.x, y: balloon.y, z: balloon.z }, true); }
      if (drop) { drop.clock = 0; drop.y = 2.0; drop.body.setTranslation({ x: drop.x, y: drop.y, z: drop.z }, true); }
      if (dodgem) dodgem.clock = 0;
      update(0);
    },
  };
}

let swingFlyerAngle = 0;
let swingMillAngle = 0;
/** The drop tower cabin's physical parts, in cabin-local space: the base disc,
 *  the central sleeve, and eight seat pans with their backrests. The canopy
 *  is drawn above the seats but has no collider, so the empty seat stays open
 *  to a flyer dropped in from above. */
function buildDropCabinColliders(RAPIER, world, body) {
  const add = (desc) => world.createCollider(desc, body);
  add(RAPIER.ColliderDesc.cylinder(0.175, 2.4).setTranslation(0, 0.175, 0).setFriction(0.75));
  add(RAPIER.ColliderDesc.cylinder(1.0, 0.6).setTranslation(0, 1.0, 0).setFriction(0.6));
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    const yaw = -a + Math.PI / 2;
    const rot = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    const sx = Math.cos(a) * 2.0;
    const sz = Math.sin(a) * 2.0;
    add(RAPIER.ColliderDesc.cuboid(0.45, 0.11, 0.375).setTranslation(sx, 0.26, sz).setRotation(rot).setFriction(0.8));
    const bx = sx + Math.sin(yaw) * 0.34;
    const bz = sz + Math.cos(yaw) * 0.34;
    add(RAPIER.ColliderDesc.cuboid(0.45, 0.4, 0.07).setTranslation(bx, 0.62, bz).setRotation(rot).setRestitution(0.1));
  }
}
function dropHeight(clock) {
  if (clock < 10) return 2.0 + (clock / 10) * 24;
  if (clock < 10.8) return 26.0;
  if (clock < 11.9) {
    const k = (clock - 10.8) / 1.1;
    return 26.0 - (1 - (1 - k) * (1 - k)) * 24;
  }
  const k = Math.max(0, 1 - (clock - 11.9) / 2.2);
  return 2.0 + Math.abs(Math.sin((clock - 11.9) * 7)) * 0.4 * k;
}

/**
 * The teacup ride's physics half. Eight cups ride a turning platform; each cup
 * is its own kinematic body: a floor disc and a ring of twelve wall pieces, so
 * a body can drop in, get carried round and be thrown out again.
 */
function createTeacupRide(RAPIER, world) {
  teacups.spin = new Array(TEACUPS.cups).fill(0);
  teacups.cups = new Array(TEACUPS.cups).fill(null).map(() => ({ x: TEACUPS.x, y: 0, z: TEACUPS.z, rot: 0 }));
  teacups.bodies = [];
  const seats = [];
  const Y = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();

  for (let i = 0; i < TEACUPS.cups; i += 1) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(TEACUPS.x, 0, TEACUPS.z),
    );
    const fixed = { friction: 0.55, restitution: 0.08 };
    // the cup floor: a body lands on this and is carried by it
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(0.1, 1.78).setTranslation(0, 0.55, 0).setFriction(fixed.friction).setRestitution(fixed.restitution),
      body,
    );
    // twelve wall pieces round the rim: the inside face is what holds a body in
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2;
      q.setFromAxisAngle(Y, Math.PI / 2 - a);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.52, 0.66, 0.1)
          .setTranslation(Math.cos(a) * 1.90, 1.31, Math.sin(a) * 1.90)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.4)
          .setRestitution(0.2),
        body,
      );
    }
    teacups.bodies.push(body);
    seats.push({ kind: 'teacup', index: i, x: TEACUPS.x, y: 0, z: TEACUPS.z, used: false });
  }

  const tmp = new THREE.Quaternion();

  function update(step) {
    // the platform turns one way, the cups turn the other: the two motions add
    // up to a body that is never quite where it was a moment ago
    teacups.angle = (teacups.angle + step * 0.62) % (Math.PI * 2);
    for (let i = 0; i < TEACUPS.cups; i += 1) {
      const a = teacups.angle + (i / TEACUPS.cups) * Math.PI * 2;
      const x = TEACUPS.x + Math.cos(a) * TEACUPS.ring;
      const z = TEACUPS.z + Math.sin(a) * TEACUPS.ring;
      teacups.spin[i] = (teacups.spin[i] + step * (1.15 + 0.35 * ((i % 3) - 1))) % (Math.PI * 2);
      const cup = teacups.cups[i];
      cup.x = x;
      cup.z = z;
      cup.rot = teacups.spin[i];
      const body = teacups.bodies[i];
      body.setNextKinematicTranslation({ x, y: 0, z });
      tmp.setFromAxisAngle(Y, teacups.spin[i]);
      body.setNextKinematicRotation({ x: tmp.x, y: tmp.y, z: tmp.z, w: tmp.w });
      const seat = seats[i];
      seat.x = x;
      seat.y = 0.6;
      seat.z = z;
    }
  }

  // prime the first frame so the cups start where the meshes are drawn
  update(0);

  return {
    update,
    seats,
    /** A landing in cup `i`: pay once, then spin it harder for a moment. */
    hit(i) {
      teacups.spin[i] = (teacups.spin[i] + 0.9) % (Math.PI * 2);
    },
    /** The cup the pelvis is inside, if any. Each cup pays once per visit. */
    takeSeat(p) {
      for (const seat of seats) {
        const dx = p.x - seat.x;
        const dz = p.z - seat.z;
        if (dx * dx + dz * dz > 1.45 * 1.45) continue;
        if (p.y < seat.y - 0.5 || p.y > seat.y + 1.7) continue;
        if (seat.used) continue;
        seat.used = true;
        return seat;
      }
      // a body that has left a cup arms it again for the next drop
      for (const seat of seats) {
        const dx = p.x - seat.x;
        const dz = p.z - seat.z;
        if (seat.used && dx * dx + dz * dz > 9) seat.used = false;
      }
      return null;
    },
  };
}

// ------------------------------------------------------------------ drawing

/* One material per colour for the plain parts. A park of this size used to build
   a material for every box and every cylinder, so the renderer kept thousands of
   them and nothing could share a draw. The parts that need their own settings
   (opacity, a map, a side) still get their own material. */
const plainMats = new Map();
function mat(color, extra) {
  if (!extra) {
    let m = plainMats.get(color);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color });
      plainMats.set(color, m);
    }
    return m;
  }
  return new THREE.MeshLambertMaterial({ color, ...extra });
}

function boxMesh(w, h, d, color, x, y, z, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts.mat));
  mesh.position.set(x, y, z);
  if (opts.rotY) mesh.rotation.y = opts.rotY;
  if (opts.rotZ) mesh.rotation.z = opts.rotZ;
  mesh.castShadow = opts.shadow !== false;
  mesh.receiveShadow = true;
  return mesh;
}

function cylMesh(radius, height, color, x, y, z, seg = 12, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, seg), mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (opts.rotX) mesh.rotation.x = opts.rotX;
  return mesh;
}

function coneMesh(radius, height, color, x, y, z, seg = 12) {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, seg), mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * The park's walking path: dark brown sandy brick in a running bond, the way the
 * paths at a big theme park are laid. One tile of the canvas covers 3.4 m of
 * ground, and every surface maps its UVs from its own metres, so a brick is the
 * same size on the circle, the ring and every spoke.
 */
const PAVER_TILE = 3.4;

function makePaverTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const r = rng(77);
  // the sand in the joints
  g.fillStyle = '#8a6746';
  g.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const brickW = size / 4;
  for (let row = 0; row < rows; row += 1) {
    const offset = (row % 2) * (brickW / 2);
    const y = row * rowH;
    for (let i = -1; i <= 4; i += 1) {
      const x = i * brickW + offset;
      // every brick its own brown, from a warm clay to a dustier chocolate
      const k = r();
      const warm = 0.76 + k * 0.34;
      const rr = Math.round(108 * warm);
      const gg = Math.round(74 * warm);
      const bb = Math.round(48 * warm);
      g.fillStyle = `rgb(${rr},${gg},${bb})`;
      g.fillRect(x + 2.5, y + 2.5, brickW - 5, rowH - 5);
      // a worn lip along the top, and shadow under it
      g.fillStyle = 'rgba(255,228,192,0.11)';
      g.fillRect(x + 2.5, y + 2.5, brickW - 5, 3);
      g.fillStyle = 'rgba(28,16,8,0.2)';
      g.fillRect(x + 2.5, y + rowH - 6, brickW - 5, 3.5);
      // sand grain in the face
      for (let s = 0; s < 30; s += 1) {
        g.fillStyle = r() > 0.5 ? 'rgba(255,236,205,0.1)' : 'rgba(36,20,10,0.18)';
        g.fillRect(x + 4 + r() * (brickW - 10), y + 5 + r() * (rowH - 12), 1 + r() * 2, 1 + r() * 2);
      }
    }
  }

  // dust and wear over the whole tile, wrapped so the edges still meet
  for (let i = 0; i < 22; i += 1) {
    const x = r() * size;
    const y = r() * size;
    const rx = 22 + r() * 70;
    const ry = 14 + r() * 44;
    const dusty = r() > 0.5;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        g.fillStyle = dusty ? 'rgba(196,164,124,0.09)' : 'rgba(60,40,24,0.13)';
        g.beginPath();
        g.ellipse(x + ox, y + oy, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** One paver texture for the whole park, made on first use (never at import:
 *  the tests import this module with no DOM). */
let paverTex = null;
function parkPaverTexture() {
  if (!paverTex) paverTex = makePaverTexture();
  return paverTex;
}

/** Map a flat geometry's UVs from its own metres, so one brick size fits all. */
function paveUvs(geometry) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, pos.getX(i) / PAVER_TILE, pos.getY(i) / PAVER_TILE);
  }
  uv.needsUpdate = true;
  return geometry;
}

/** The castle that closes the view down the boulevard. */
function buildCastle(root) {
  const { x, z, keepHalf } = CASTLE;
  const C = THEME_COLORS;
  const g = new THREE.Group();
  g.name = 'castle';

  // keep and its upper storey
  g.add(boxMesh(keepHalf * 2, 15, keepHalf * 2, C.stone, x, 7.5, z));
  g.add(boxMesh(keepHalf * 1.24, 6.4, keepHalf * 1.24, C.stone, x, 18.2, z));
  // a balcony band, so the two masses read as one building, with a gold line
  g.add(boxMesh(keepHalf * 2.08, 0.55, keepHalf * 2.08, C.stoneShade, x, 15.1, z));
  g.add(boxMesh(keepHalf * 2.1, 0.16, keepHalf * 2.1, C.gold, x, 15.42, z, { shadow: false }));

  // a darker plinth at the foot, so the keep sits on the ground instead of
  // starting abruptly, and quoins up each corner: the two details that stop a
  // big flat wall reading as a box
  g.add(boxMesh(keepHalf * 2.12, 1.2, keepHalf * 2.12, C.stoneShade, x, 0.6, z));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let i = 0; i < 7; i += 1) {
        const qy = 1.55 + i * 1.95;
        const qw = i % 2 ? 0.5 : 0.72;
        g.add(boxMesh(qw, 1.6, qw, i % 2 ? C.stone : C.stoneShade, x + sx * (keepHalf + 0.02), qy, z + sz * (keepHalf + 0.02), { shadow: false }));
      }
    }
  }

  // four corner towers: the shafts stay, the roofs are destructible sections
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tx = x + sx * keepHalf;
      const tz = z + sz * keepHalf;
      g.add(cylMesh(2.7, 17, C.stone, tx, 8.5, tz, 14));
      g.add(boxMesh(1.5, 0.3, 1.5, C.stoneShade, tx, 17.1, tz, { shadow: false }));
    }
  }

  // central tower and its spire, the tallest point in the park: a shaft, a
  // gallery ringed with posts, a lit drum and a steep roof, so the crown reads
  // as a tower and not as a cone dropped on a box
  g.add(cylMesh(3.5, 24, C.stone, x, 12, z, 18));
  g.add(cylMesh(3.62, 0.24, C.gold, x, 8.2, z, 18));
  g.add(cylMesh(3.62, 0.24, C.gold, x, 16.6, z, 18));
  g.add(cylMesh(4.5, 0.6, C.stoneShade, x, 24.3, z, 18));
  g.add(cylMesh(4.56, 0.14, C.gold, x, 24.68, z, 20));
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * TAU;
    g.add(boxMesh(0.22, 0.8, 0.22, C.stone, x + Math.cos(a) * 4.2, 25.1, z + Math.sin(a) * 4.2, { shadow: false }));
  }
  g.add(cylMesh(2.9, 3.9, C.stone, x, 26.6, z, 16));
  g.add(cylMesh(3.3, 0.42, C.gold, x, 28.9, z, 18));
  g.add(coneMesh(4.2, 20, C.roof, x, 39.1, z, 18));
  g.add(cylMesh(4.26, 0.18, C.gold, x, 29.25, z, 18));
  g.add(boxMesh(0.26, 4.2, 0.26, C.gold, x, 51.2, z));
  g.add(coneMesh(0.5, 1.4, C.gold, x, 53.9, z, 8));

  // the star of the park: a lit gem on the tip, with a soft halo. It is the
  // brightest thing in the level and it stands on the launch line, so the castle
  // is the end of every throw from the pad.
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.2, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff2c4 }),
  );
  gem.position.set(x, 55.4, z);
  g.add(gem);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(2.1, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.24, depthWrite: false }),
  );
  halo.position.set(x, 55.4, z);
  g.add(halo);

  // the cluster of small spires round the tower is drawn by castleDetail()

  // the arched windows, the rose window, the gate and the spires are the work
  // of castleDetail(), called below, so this face is not a white box

  // ---- the destructible tops. Each is one group, so a blast takes that piece
  // off and leaves the tower under it standing
  for (const sec of CASTLE_SECTIONS) {
    const top = new THREE.Group();
    top.position.set(sec.x, 0, sec.z);
    if (sec.kind === 'tower') {
      top.add(cylMesh(3.22, 0.2, C.gold, 0, 17.15, 0, 14));
      top.add(coneMesh(3.15, 7.8, C.roof, 0, 20.9, 0, 14));
      top.add(boxMesh(0.22, 2.4, 0.22, C.gold, 0, 26.0, 0));
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mat(C.gold));
      ball.position.set(0, 27.3, 0);
      top.add(ball);
      // a banner on each tower, so the castle reads in colour from the gate
      top.add(boxMesh(0.06, 1.1, 0.9, 0xd83a4a, 0.95, 22.9, 0, { shadow: false }));
      top.add(boxMesh(0.06, 0.5, 0.9, C.gold, 0.95, 23.4, 0, { shadow: false }));
    } else if (sec.kind === 'turret') {
      top.add(cylMesh(2.4, 0.18, C.gold, 0, 11.6, 0, 12));
      top.add(coneMesh(2.35, 5.6, C.roof, 0, 14.3, 0, 12));
      top.add(boxMesh(0.18, 1.4, 0.18, C.gold, 0, 17.8, 0));
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat(C.gold));
      ball.position.set(0, 18.6, 0);
      top.add(ball);
    } else {
      const teeth = 9;
      for (let i = 0; i < teeth; i += 1) {
        const t = (i / teeth) * keepHalf * 2 - keepHalf;
        top.add(boxMesh(0.9, 0.9, 0.9, C.stone, t, 15.8, 0, { shadow: false }));
      }
    }
    // Phase 6: every destructible section wears a bright gold collar and red
    // target lanterns, so the parts a blast can take off read from the ground.
    const markY = sec.kind === 'battlement' ? 15.2 : sec.kind === 'tower' ? 17.35 : 11.75;
    const collar = sec.kind === 'battlement'
      ? boxMesh(keepHalf * 2, 0.22, 1.15, CASTLE_MARKERS.collar, 0, markY, 0, { shadow: false })
      : cylMesh(sec.kind === 'tower' ? 3.35 : 2.55, 0.26, CASTLE_MARKERS.collar, 0, markY, 0, 14);
    top.add(collar);
    const lanternMat = new THREE.MeshBasicMaterial({ color: CASTLE_MARKERS.lantern });
    for (const sx of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(sec.kind === 'tower' ? 0.3 : 0.24, 8, 6), lanternMat);
      lamp.position.set(sx * (sec.kind === 'battlement' ? keepHalf * 0.82 : sec.kind === 'tower' ? 2.8 : 2.05), markY + 0.35, 0);
      top.add(lamp);
    }
    g.add(top);
    sec.group = top;
  }

  // gatehouse: a tall stone block with two arched towers and a real open doorway
  // (two piers and a lintel, so the gate is a hole and not a painted dark box)
  {
    const ghX = x - keepHalf - 4.2;
    const halfW = CASTLE_HALL.halfW;
    for (const sz of [-1, 1]) {
      g.add(boxMesh(2.4, 9, 7.7 - halfW, C.stone, ghX, 4.5, z + sz * ((7.7 + halfW) / 2)));
    }
    g.add(boxMesh(2.4, 9 - CASTLE_HALL.ceilY, halfW * 2, C.stone, ghX, (CASTLE_HALL.ceilY + 9) / 2, z));
  }
  for (const sz of [-1, 1]) {
    g.add(cylMesh(2.0, 11.5, C.stone, x - keepHalf - 4.2, 5.75, z + sz * 6.6, 12));
  }
  // a gold rim over the gate
  g.add(boxMesh(2.8, 0.45, 7.4, C.gold, x - keepHalf - 3.0, 8.3, z, { shadow: false }));
  // a steep little roof over the gatehouse block, gold edged, so the front is
  // not all stone
  for (const sx of [-1, 1]) {
    const slope = boxMesh(2.4, 0.34, 16.4, C.roof, x - keepHalf - 4.2 + sx * 0.95, 9.7, z);
    slope.rotation.z = -sx * 0.62;
    g.add(slope);
  }
  g.add(boxMesh(0.4, 0.34, 16.6, C.gold, x - keepHalf - 4.2, 10.4, z, { shadow: false }));

  // hanging banners down the front face: the colour that carries from the gate
  for (const bz of [-7.0, -4.2, 4.2, 7.0]) {
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 2.7),
      new THREE.MeshLambertMaterial({ color: 0xd83a4a, side: THREE.DoubleSide }),
    );
    banner.rotation.y = -Math.PI / 2;
    banner.position.set(x - keepHalf - 0.08, 11.6, z + bz);
    g.add(banner);
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 2.7),
      new THREE.MeshLambertMaterial({ color: C.gold, side: THREE.DoubleSide }),
    );
    stripe.rotation.y = -Math.PI / 2;
    stripe.position.set(x - keepHalf - 0.06, 11.6, z + bz);
    g.add(stripe);
    g.add(boxMesh(1.5, 0.14, 0.14, C.gold, x - keepHalf - 0.1, 12.98, z + bz, { shadow: false }));
  }

  // the wings, the pavilions, the gate and the spire cluster are the work of
  // castleDetail(), so the whole building is drawn in one place

  // the approach to the gate: one smooth paved ramp and landing, no steps, so
  // a body slides or skids straight up without catching a stair edge
  {
    const { run, rise, count, halfW } = CASTLE_STEPS;
    const groundX = CASTLE_STEPS.front - run;
    const topX = CASTLE_STEPS.front + (count - 1) * run;
    const topY = count * rise;
    const spanX = topX - groundX;
    const angle = Math.atan2(topY, spanX);
    const len = Math.hypot(spanX, topY);
    const width = halfW * 2;
    const thick = 0.28;
    const midX = (groundX + topX) / 2;
    const paverMat = mat(0xffffff, { map: parkPaverTexture() });
    g.add(boxMesh(len, thick, width, C.stoneShade, midX + thick * Math.sin(angle), topY / 2 - thick * Math.cos(angle), z, { rotZ: angle, shadow: false }));
    const slope = new THREE.Mesh(paveUvs(new THREE.PlaneGeometry(spanX, width)), paverMat);
    slope.geometry.rotateX(-Math.PI / 2);
    slope.geometry.rotateZ(angle);
    slope.position.set(midX, topY / 2 + 0.006, z);
    g.add(slope);
    // flat landing between the ramp and the gate face, in the same paving
    const landSpan = CASTLE_HALL.frontX - topX;
    const landMid = (CASTLE_HALL.frontX + topX) / 2;
    g.add(boxMesh(landSpan, topY, width, C.stoneShade, landMid, topY / 2, z, { shadow: false }));
    const landing = new THREE.Mesh(paveUvs(new THREE.PlaneGeometry(landSpan, width)), paverMat);
    landing.rotation.x = -Math.PI / 2;
    landing.position.set(landMid, topY + 0.006, z);
    g.add(landing);
  }
  // a balustrade down each edge of the flight, with a gold cap
  for (const sz of [-1, 1]) {
    g.add(boxMesh(7.6, 0.9, 0.6, C.stone, x - keepHalf - 5.4, 1.35, z + sz * 7.3));
    g.add(boxMesh(7.8, 0.16, 0.7, C.gold, x - keepHalf - 5.4, 1.86, z + sz * 7.3, { shadow: false }));
  }

  // windows, arches, wings, pavilions and the spire ring, in one pass
  castleDetail(g);
  buildCastleHall(g);

  // the castle's own stone: every plain wall and moulding in the building is
  // remapped from the park's cool grey to a warm cream before the merge
  const recolor = (node) => {
    if (!node.isMesh || !node.material || !node.material.color) return;
    const hex = node.material.color.getHex();
    if (hex === C.stone) {
      // the four corner towers are the one part of the building in warm rose,
      // the colour that stops the front reading as one flat block
      const rose =
        Math.abs(Math.abs(node.position.x - x) - keepHalf) < 0.6 &&
        Math.abs(Math.abs(node.position.z - z) - keepHalf) < 0.6;
      node.material = mat(rose ? CASTLE_ROSE : CASTLE_STONE);
    } else if (hex === C.stoneShade) {
      node.material = mat(CASTLE_SHADE);
    }
  };
  for (const child of g.children) recolor(child);
  for (const sec of CASTLE_SECTIONS) {
    if (!sec.group) continue;
    for (const child of sec.group.children) recolor(child);
  }

  // the shell of the castle is one static mass; the breakable tops stay their
  // own groups so each can still come away on its own
  for (const sec of CASTLE_SECTIONS) if (sec.group) mergeDressing(sec.group, { local: true });
  const tops = new Set(CASTLE_SECTIONS.map((sec) => sec.group).filter(Boolean));
  // keep the two door halos as their own named planes (transparent glow, and
  // the live diagnostics look them up by name)
  for (const name of ['castle-gate-glow', 'castle-back-glow']) {
    const halo = g.getObjectByName(name);
    if (halo) tops.add(halo);
  }
  mergeDressing(g, { local: true, keep: tops });

  root.add(g);
}

/** The lit hall through the castle: the open gate, the warm yellow passage and
 *  the back door the chute spits the flyer out of. Drawn as bright unlit
 *  surfaces so it reads as a yellow-lit interior at night without adding another
 *  dynamic light to every shader. */
function buildCastleHall(g) {
  const { x, z } = CASTLE;
  const hall = CASTLE_HALL;
  const C = THEME_COLORS;
  const front = hall.frontX;
  const back = hall.backX;
  const keepFront = x - CASTLE.keepHalf;
  const floor = hall.floorY;
  const ceil = hall.ceilY;
  const W = hall.halfW;
  const length = keepFront - front;
  const midX = (front + keepFront) / 2;
  const wallH = ceil - floor;
  const archY = ceil - 0.12 - hall.archR;
  const flat = { shadow: false };
  const basic = (color) => new THREE.MeshBasicMaterial({ color });

  // the stone frame with the real arched doorway cut in it, on the gatehouse face
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-2.6, floor);
  frameShape.lineTo(2.6, floor);
  frameShape.lineTo(2.6, ceil);
  frameShape.lineTo(-2.6, ceil);
  frameShape.closePath();
  const doorway = new THREE.Path();
  doorway.moveTo(-hall.archR, archY);
  doorway.absarc(0, archY, hall.archR, Math.PI, 0, true);
  doorway.lineTo(hall.archR, floor);
  doorway.lineTo(-hall.archR, floor);
  doorway.closePath();
  frameShape.holes.push(doorway);
  const frame = new THREE.Mesh(new THREE.ShapeGeometry(frameShape, 14), mat(C.stone, { side: THREE.DoubleSide }));
  frame.rotation.y = -Math.PI / 2;
  frame.position.set(front - 0.03, 0, z);
  g.add(frame);

  // the first stretch of passage behind the gate, floor to ceiling
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(length, W * 2), basic(0x8a5a2c));
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(midX, floor + 0.012, z);
  g.add(floorMesh);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(length, 1.6), basic(0xa32828));
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(midX, floor + 0.02, z);
  g.add(carpet);
  for (const sz of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.14), basic(0xe3b23c));
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(midX, floor + 0.026, z + sz * 0.8);
    g.add(edge);
    // a side wall runs along x, so it faces inward across z: no quarter turn
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, wallH), basic(0xd9a64b));
    wall.rotation.y = sz > 0 ? Math.PI : 0;
    wall.position.set(midX, (floor + ceil) / 2, z + sz * (W - 0.015));
    g.add(wall);
    const dado = new THREE.Mesh(new THREE.PlaneGeometry(length, 0.9), basic(0x6e4424));
    dado.rotation.y = sz > 0 ? Math.PI : 0;
    dado.position.set(midX, floor + 0.45, z + sz * (W - 0.03));
    g.add(dado);
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(length, W * 2), basic(0x4a2e18));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(midX, ceil - 0.015, z);
  g.add(ceiling);

  // a painted hallway on the keep face: the corridor runs all the way through
  // the castle to a bright yellow back door
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  const vgrad = ctx.createLinearGradient(0, 0, 256, 0);
  vgrad.addColorStop(0, '#7a4a22');
  vgrad.addColorStop(0.32, '#d9a64b');
  vgrad.addColorStop(0.5, '#ffe27a');
  vgrad.addColorStop(0.68, '#d9a64b');
  vgrad.addColorStop(1, '#7a4a22');
  ctx.fillStyle = vgrad;
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#3c2414';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(256, 0); ctx.lineTo(150, 52); ctx.lineTo(106, 52);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6e4424';
  ctx.beginPath();
  ctx.moveTo(0, 160); ctx.lineTo(256, 160); ctx.lineTo(150, 114); ctx.lineTo(106, 114);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a32828';
  ctx.beginPath();
  ctx.moveTo(64, 160); ctx.lineTo(192, 160); ctx.lineTo(140, 114); ctx.lineTo(116, 114);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#e3b23c';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(66, 160); ctx.lineTo(116, 114); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(190, 160); ctx.lineTo(140, 114); ctx.stroke();
  ctx.strokeStyle = 'rgba(90, 52, 22, 0.7)';
  ctx.lineWidth = 2;
  for (const yy of [34, 62, 92, 128]) {
    const vy = 80 + (yy - 80) * 0.32;
    ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(116, vy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(256, yy); ctx.lineTo(140, vy); ctx.stroke();
  }
  ctx.fillStyle = '#fff0a0';
  for (const [lx, ly] of [[34, 58], [58, 68], [84, 74], [222, 58], [198, 68], [172, 74]]) {
    ctx.beginPath(); ctx.arc(lx, ly, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  const doorGlow = ctx.createRadialGradient(128, 84, 2, 128, 84, 34);
  doorGlow.addColorStop(0, '#fffbe0');
  doorGlow.addColorStop(0.5, '#ffe27a');
  doorGlow.addColorStop(1, 'rgba(255, 210, 90, 0)');
  ctx.fillStyle = doorGlow;
  ctx.beginPath();
  ctx.moveTo(109, 114); ctx.lineTo(109, 72); ctx.arc(128, 72, 19, Math.PI, 0, false); ctx.lineTo(147, 114);
  ctx.closePath(); ctx.fill();
  const hallTex = new THREE.CanvasTexture(canvas);
  if ('colorSpace' in hallTex) hallTex.colorSpace = THREE.SRGBColorSpace;
  const portal = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2 - 0.08, wallH - 0.04),
    new THREE.MeshBasicMaterial({ map: hallTex }),
  );
  portal.rotation.y = -Math.PI / 2;
  // 15 cm proud of the keep face, in front of the stone course lines and any trim
  portal.position.set(keepFront - 0.16, (floor + ceil) / 2, z);
  g.add(portal);

  // open timber door leaves swung out flat on both faces
  for (const [face, dir] of [[front, -1], [back, 1]]) {
    for (const sz of [-1, 1]) {
      const lx = face + dir * 1.25;
      const lz = z + sz * (W + 0.2);
      g.add(boxMesh(2.1, 4.4, 0.16, 0x7a4a28, lx, floor + 2.24, lz, flat));
      g.add(boxMesh(2.1, 0.18, 0.22, C.gold, lx, floor + 1.3, lz, flat));
      g.add(boxMesh(2.1, 0.18, 0.22, C.gold, lx, floor + 3.4, lz, flat));
    }
  }

  // the back door's smooth paved ramp, from the arch down to the ground behind
  {
    const topY = CASTLE_STEPS.rise * CASTLE_STEPS.count;
    const spanX = CASTLE_BACK_RAMP.run;
    const angle = -Math.atan2(topY, spanX);
    const len = Math.hypot(spanX, topY);
    const width = CASTLE_BACK_RAMP.halfW * 2;
    const thick = 0.28;
    const midX = back + spanX / 2;
    const paverMat = mat(0xffffff, { map: parkPaverTexture() });
    g.add(boxMesh(len, thick, width, C.stoneShade, midX + thick * Math.sin(angle), topY / 2 - thick * Math.cos(angle), z, { rotZ: angle, shadow: false }));
    const slope = new THREE.Mesh(paveUvs(new THREE.PlaneGeometry(spanX, width)), paverMat);
    slope.geometry.rotateX(-Math.PI / 2);
    slope.geometry.rotateZ(angle);
    slope.position.set(midX, topY / 2 + 0.006, z);
    g.add(slope);
  }

  // the back door, a bright warm arch with a gold rim on the back face of the keep
  const backShape = new THREE.Shape();
  backShape.moveTo(-hall.archR, floor);
  backShape.lineTo(hall.archR, floor);
  backShape.lineTo(hall.archR, archY);
  backShape.absarc(0, archY, hall.archR, 0, Math.PI, false);
  backShape.lineTo(-hall.archR, floor);
  backShape.closePath();
  const backDoor = new THREE.Mesh(new THREE.ShapeGeometry(backShape, 14), basic(0xffd35e));
  backDoor.rotation.y = Math.PI / 2;
  backDoor.position.set(back + 0.03, 0, z);
  g.add(backDoor);
  const backRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 6, 24, Math.PI), mat(C.gold));
  backRing.rotation.y = Math.PI / 2;
  backRing.position.set(back + 0.12, archY, z);
  g.add(backRing);

  // soft yellow glow in front of both doors (one shared additive material)
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const gctx = glowCanvas.getContext('2d');
  const grad = gctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 232, 130, 0.95)');
  grad.addColorStop(0.45, 'rgba(255, 200, 70, 0.42)');
  grad.addColorStop(1, 'rgba(255, 180, 40, 0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 64, 64);
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  if ('colorSpace' in glowTex) glowTex.colorSpace = THREE.SRGBColorSpace;
  const haloMat = new THREE.MeshBasicMaterial({
    map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.9,
  });
  const haloFront = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), haloMat);
  haloFront.name = 'castle-gate-glow';
  haloFront.rotation.y = -Math.PI / 2;
  haloFront.position.set(front - 0.4, 3.7, z);
  g.add(haloFront);
  const haloBack = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), haloMat);
  haloBack.name = 'castle-back-glow';
  haloBack.rotation.y = Math.PI / 2;
  haloBack.position.set(back + 0.45, 3.3, z);
  g.add(haloBack);
}

/** The fine work of the castle: stone courses, corbels, arched windows, the rose
 *  window, the gate arch with its raised portcullis, the two flank wings with
 *  their pavilions, and the cluster of spires round the central tower. Every
 *  piece is a plain mesh in the castle group, so the merge flattens all of it
 *  into the shell and the detail costs a handful of draw calls. */
function castleDetail(g) {
  const C = THEME_COLORS;
  const { x, z, keepHalf: k } = CASTLE;
  const front = x - k;
  const back = x + k;
  const flat = { shadow: false };

  /** An arched opening on a wall: a rectangle with a half disc on top. `nx` and
   *  `nz` are the outward normal of the wall, `out` how far it sits proud. */
  const arch = (w, h, color, px, py, pz, nx, nz, out, lit = false) => {
    const material = lit
      ? new THREE.MeshBasicMaterial({ color })
      : new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
    const rotY = Math.atan2(nx, nz);
    const bodyH = h - w / 2;
    const body = new THREE.Mesh(new THREE.PlaneGeometry(w, bodyH), material);
    body.rotation.y = rotY;
    body.position.set(px + nx * out, py + bodyH / 2, pz + nz * out);
    g.add(body);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(w / 2, 12, 0, Math.PI), material);
    cap.rotation.y = rotY;
    cap.position.set(px + nx * out, py + bodyH, pz + nz * out);
    g.add(cap);
  };
  /** A window: a stone surround, then the glass, lit warm or cold blue. */
  const windowAt = (w, h, px, py, pz, nx, nz, lit = false) => {
    arch(w + 0.34, h + 0.17, C.stoneShade, px, py, pz, nx, nz, 0.05);
    arch(w, h, lit ? 0xffd58a : 0x2a4f8f, px, py, pz, nx, nz, 0.09, lit);
  };

  // ---- a pale course line at every storey, on all four faces of the keep, so
  // the wall reads as stone and not as a white panel
  for (const y of [3.7, 6.7, 9.7, 12.7]) {
    g.add(boxMesh(0.12, 0.18, k * 2, C.stoneShade, front - 0.06, y, z, flat));
    g.add(boxMesh(0.12, 0.18, k * 2, C.stoneShade, back + 0.06, y, z, flat));
    g.add(boxMesh(k * 2, 0.18, 0.12, C.stoneShade, x, y, z - k - 0.06, flat));
    g.add(boxMesh(k * 2, 0.18, 0.12, C.stoneShade, x, y, z + k + 0.06, flat));
  }

  // ---- corbels under the balcony band: the shadow line gives the wall a top
  for (let i = -6; i <= 6; i += 1) {
    const t = i * 1.1;
    g.add(boxMesh(0.5, 0.8, 0.5, C.stoneShade, front - 0.2, 14.6, z + t, flat));
    g.add(boxMesh(0.5, 0.8, 0.5, C.stoneShade, back + 0.2, 14.6, z + t, flat));
    g.add(boxMesh(0.5, 0.8, 0.5, C.stoneShade, x + t, 14.6, z - k - 0.2, flat));
    g.add(boxMesh(0.5, 0.8, 0.5, C.stoneShade, x + t, 14.6, z + k + 0.2, flat));
  }

  // ---- windows on the back face and the gate face: arched, framed, and a few
  // of them lit, so the castle is lived in
  for (const rowY of [4.4, 10.0]) {
    for (const dz of [-5.2, -1.8, 1.8, 5.2]) {
      // the lower central bays are where the back door of the hall now stands
      if (rowY < 7 && Math.abs(dz) < 2.5) continue;
      windowAt(1.15, 2.2, back + 0.02, rowY, z + dz, 1, 0, dz > 0);
    }
  }
  for (const dz of [-5.3, 5.3]) {
    windowAt(1.1, 1.8, front - 0.02, 12.9, z + dz, -1, 0, false);
  }

  // ---- a blind arcade along the foot of each wing, so the base has depth
  for (const sz of [-1, 1]) {
    const wz = z + sz * 14.6;
    for (let i = -2; i <= 2; i += 1) {
      arch(1.5, 2.8, C.stoneShade, x - 5.02, 0.7, wz + i * 2.5, -1, 0, 0.04);
    }
  }

  // ---- a gold-railed balcony under the rose window
  const balX = x - k * 0.62 - 0.06;
  g.add(boxMesh(1.7, 0.3, 4.8, C.stoneShade, balX - 0.7, 16.1, z));
  for (let i = 0; i < 9; i += 1) {
    g.add(boxMesh(0.1, 0.62, 0.1, C.gold, balX - 1.5, 16.55, z - 2.2 + i * 0.55, flat));
  }
  g.add(boxMesh(0.14, 0.14, 4.8, C.gold, balX - 1.55, 16.92, z, flat));

  // ---- the rose window over the gate: gold tracery in a stone hood
  const roseX = x - k * 0.62 - 0.06;
  const roseY = 18.3;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.95, 24), new THREE.MeshBasicMaterial({ color: 0x2a4f8f }));
  disc.rotation.y = -Math.PI / 2;
  disc.position.set(roseX, roseY, z);
  g.add(disc);
  const hood = new THREE.Mesh(new THREE.RingGeometry(1.95, 2.45, 28), mat(C.stoneShade, { side: THREE.DoubleSide }));
  hood.rotation.y = -Math.PI / 2;
  hood.position.set(roseX + 0.02, roseY, z);
  g.add(hood);
  const roseRing = new THREE.Mesh(new THREE.RingGeometry(1.95, 2.08, 28), mat(C.gold, { side: THREE.DoubleSide }));
  roseRing.rotation.y = -Math.PI / 2;
  roseRing.position.set(roseX - 0.02, roseY, z);
  g.add(roseRing);
  for (let i = 0; i < 8; i += 1) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 3.5), mat(C.gold, { side: THREE.DoubleSide }));
    bar.rotation.set(0, -Math.PI / 2, (i / 8) * Math.PI);
    bar.position.set(roseX - 0.04, roseY, z);
    g.add(bar);
  }
  const hub = new THREE.Mesh(new THREE.CircleGeometry(0.42, 12), mat(C.gold));
  hub.rotation.y = -Math.PI / 2;
  hub.position.set(roseX - 0.05, roseY, z);
  g.add(hub);

  // ---- the four corner towers: a plinth, two gold bands and a ring of arched
  // windows on the quarters that face out from the building
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tx = x + sx * k;
      const tz = z + sz * k;
      g.add(cylMesh(3.05, 1.1, C.stoneShade, tx, 0.55, tz, 14));
      g.add(cylMesh(2.86, 0.26, C.gold, tx, 9.0, tz, 14));
      g.add(cylMesh(2.86, 0.26, C.gold, tx, 14.4, tz, 14));
      for (const [nx, nz] of [[sx * 0.707, sz * 0.707], [sx, 0], [0, sz]]) {
        for (const wy of [5.6, 10.2]) {
          windowAt(0.9, 2.1, tx + nx * 2.7, wy, tz + nz * 2.7, nx, nz, false);
        }
      }
    }
  }

  // ---- the two flank wings: the width of the castle. A gable roof, a gold
  // ridge and a pinnacle at each corner, so the flanks read as a palace
  for (const sz of [-1, 1]) {
    const wz = z + sz * 14.6;
    g.add(boxMesh(10, 8.6, 13.2, C.stone, x, 4.3, wz));
    g.add(boxMesh(10.6, 1.0, 13.8, C.stoneShade, x, 0.5, wz));
    g.add(boxMesh(10.4, 0.42, 13.6, C.stoneShade, x, 8.75, wz));
    g.add(boxMesh(10.5, 0.14, 13.7, C.gold, x, 9.02, wz, flat));
    for (const sx of [-1, 1]) {
      const slope = boxMesh(6.4, 0.42, 13.6, C.roof, x + sx * 2.6, 10.7, wz);
      slope.rotation.z = -sx * 0.62;
      g.add(slope);
    }
    g.add(boxMesh(0.5, 0.5, 13.9, C.gold, x, 12.5, wz, flat));
    // a gold fascia along each eave, so the thin roof edge reads as a gutter
    for (const sx of [-1, 1]) {
      g.add(boxMesh(0.36, 0.5, 13.8, C.gold, x + sx * 5.14, 8.92, wz, flat));
    }
    for (const sx of [-1, 1]) {
      for (const dz of [-1, 1]) {
        const px = x + sx * 4.9;
        const pz = wz + dz * 6.4;
        g.add(boxMesh(0.8, 1.5, 0.8, C.stone, px, 9.8, pz));
        g.add(coneMesh(0.7, 2.6, C.roof, px, 11.85, pz, 4));
        g.add(boxMesh(0.1, 1.0, 0.1, C.gold, px, 13.6, pz, flat));
      }
    }
    // windows on the wall that faces the park, and one on the outer end
    for (const wy of [3.6, 6.2]) {
      for (const dz of [-4.4, 0, 4.4]) {
        windowAt(1.0, 2.1, x - 5.02, wy, wz + dz, -1, 0, dz === 0);
      }
    }
    windowAt(1.2, 2.4, x, 5.0, wz + sz * 6.62, 0, sz, true);
    // a banner between the windows, so the wings carry the castle colour
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 2.2),
      new THREE.MeshLambertMaterial({ color: 0xd83a4a, side: THREE.DoubleSide }),
    );
    banner.rotation.y = -Math.PI / 2;
    banner.position.set(x - 5.06, 6.4, wz + sz * 2.2);
    g.add(banner);
  }

  // ---- a pavilion at the end of each wing: a round tower and a steep roof
  for (const sz of [-1, 1]) {
    const pz = z + sz * 21.6;
    g.add(cylMesh(3.9, 1.2, C.stoneShade, x, 0.6, pz, 16));
    g.add(cylMesh(3.3, 15.5, C.stone, x, 7.75, pz, 16));
    g.add(cylMesh(3.5, 0.26, C.gold, x, 7.4, pz, 16));
    g.add(cylMesh(3.6, 0.6, C.stoneShade, x, 15.4, pz, 16));
    g.add(cylMesh(3.68, 0.14, C.gold, x, 15.74, pz, 18));
    g.add(coneMesh(3.55, 8.4, C.roof, x, 20.0, pz, 16));
    g.add(boxMesh(0.16, 2.0, 0.16, C.gold, x, 25.3, pz, flat));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), mat(C.gold));
    ball.position.set(x, 26.5, pz);
    g.add(ball);
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      windowAt(0.95, 2.2, x + nx * 3.3, 9.4, pz + nz * 3.3, nx, nz, i === 0);
      windowAt(0.95, 2.2, x + nx * 3.3, 12.6, pz + nz * 3.3, nx, nz, i === 2);
    }
  }

  // ---- the gate: a gold arch around the open doorway. The dark plane and the
  // portcullis are gone: the gate stands open, with a yellow light inside
  const gateFace = x - k - 5.4;
  const gateArchY = CASTLE_HALL.ceilY - 0.12 - CASTLE_HALL.archR;
  for (const sz of [-1, 1]) {
    g.add(boxMesh(0.34, 6.4, 0.5, C.stoneShade, gateFace - 0.1, 3.2, z + sz * 2.65, flat));
    g.add(boxMesh(0.5, 0.5, 0.6, C.stone, gateFace - 0.12, 6.2, z + sz * 2.65, flat));
  }
  const gateRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 6, 22, Math.PI), mat(C.gold));
  gateRing.rotation.y = -Math.PI / 2;
  gateRing.position.set(gateFace - 0.1, gateArchY, z);
  g.add(gateRing);
  // yellow lanterns on the gate jambs, brighter than before: the light that
  // marks the way into the castle
  for (const sz of [-1, 1]) {
    g.add(boxMesh(0.5, 0.12, 0.12, C.gold, gateFace - 0.34, 5.1, z + sz * 2.95, flat));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
    lamp.position.set(gateFace - 0.55, 4.86, z + sz * 2.95);
    g.add(lamp);
    g.add(coneMesh(0.34, 0.4, 0x2f3a44, gateFace - 0.55, 5.25, z + sz * 2.95, 6));
  }
  // two small windows in the gatehouse face, and gold fascia under its eaves
  for (const sz of [-1, 1]) {
    windowAt(1.0, 2.0, gateFace - 0.02, 4.5, z + sz * 5.1, -1, 0, false);
  }
  for (const sx of [-1, 1]) {
    g.add(boxMesh(0.3, 0.42, 16.6, C.gold, x - k - 4.2 + sx * 1.9, 9.02, z, flat));
  }
  // keystone, and two red shields over the arch
  g.add(boxMesh(0.3, 1.0, 0.7, C.stone, gateFace - 0.16, 6.95, z, flat));
  for (const sz of [-1, 1]) {
    g.add(boxMesh(0.22, 1.2, 0.9, 0xd83a4a, gateFace - 0.12, 7.8, z + sz * 3.4, flat));
    g.add(boxMesh(0.1, 0.3, 1.0, C.gold, gateFace - 0.18, 8.0, z + sz * 3.4, flat));
  }

  // ---- a low tower over the gate, with crenellations and four gold-tipped
  // pinnacles, so the entrance has a crown of its own
  const gx = x - k - 4.2;
  g.add(boxMesh(3.6, 3.8, 6.2, C.stone, gx, 11.1, z));
  g.add(boxMesh(3.9, 0.4, 6.5, C.stoneShade, gx, 13.15, z));
  g.add(boxMesh(4.0, 0.14, 6.6, C.gold, gx, 13.42, z, flat));
  windowAt(1.2, 2.2, gx - 1.82, 10.0, z, -1, 0, false);
  for (let i = 0; i < 5; i += 1) {
    g.add(boxMesh(0.7, 0.8, 0.7, C.stone, gx, 13.9, z - 2.4 + i * 1.2, flat));
  }
  for (const sx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      const px = gx + sx * 1.6;
      const pz = z + dz * 2.9;
      g.add(boxMesh(0.6, 1.2, 0.6, C.stone, px, 14.1, pz, flat));
      g.add(coneMesh(0.55, 2.2, C.roof, px, 15.8, pz, 4));
      g.add(boxMesh(0.09, 0.8, 0.09, C.gold, px, 17.2, pz, flat));
    }
  }

  // ---- the cluster of spires round the central tower: the silhouette that
  // reads as a fairy-tale castle from across the park
  const ring = [
    [0, 9.0, 7.0], [45, 7.0, 5.6], [90, 8.2, 6.4], [135, 6.2, 5.0],
    [180, 9.4, 7.2], [225, 7.2, 5.8], [270, 8.6, 6.6], [315, 6.4, 5.2],
  ];
  for (const [deg, body, roof] of ring) {
    const a = deg * RAD;
    const sx = x + Math.cos(a) * 7;
    const sz = z + Math.sin(a) * 7;
    const base = 15.4;
    g.add(cylMesh(1.15, body, C.stone, sx, base + body / 2, sz, 9));
    g.add(cylMesh(1.3, 0.22, C.gold, sx, base + body - 0.2, sz, 9));
    g.add(coneMesh(1.5, roof, C.roof, sx, base + body + roof / 2, sz, 9));
    g.add(boxMesh(0.12, 1.4, 0.12, C.gold, sx, base + body + roof + 0.6, sz, flat));
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.42),
      new THREE.MeshLambertMaterial({ color: 0xd83a4a, side: THREE.DoubleSide }),
    );
    flag.rotation.y = -Math.PI / 2;
    flag.position.set(sx, base + body + roof + 0.95, sz + 0.36);
    g.add(flag);
  }

  // ---- the lit windows of the tower drum, seen above the roofs
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + 0.2;
    const nx = Math.cos(a);
    const nz = Math.sin(a);
    windowAt(0.7, 2.0, x + nx * 2.92, 25.4, z + nz * 2.92, nx, nz, true);
  }
}

/** The forecourt of the castle: a paved plaza with its own fountain, parterres,
 *  banners and topiary, so the castle is the end of a walk and not a wall on a
 *  lawn. Everything here is static dressing. */
function buildCastlePlaza(root) {
  const C = THEME_COLORS;
  const px = GARDEN.x;
  const pz = GARDEN.z;
  const g = new THREE.Group();

  const floor = new THREE.Mesh(paveUvs(new THREE.CircleGeometry(13.5, 44)), mat(0xffffff, { map: parkPaverTexture() }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(px, 0.04, pz);
  floor.receiveShadow = true;
  g.add(floor);
  for (const r of [13.5, 9.2]) {
    const kerb = new THREE.Mesh(new THREE.RingGeometry(r - 0.16, r + 0.16, 64, 1), mat(0xd9b98c));
    kerb.rotation.x = -Math.PI / 2;
    kerb.position.set(px, 0.05, pz);
    g.add(kerb);
  }

  // the plaza's own fountain is the park fountain (FOUNTAIN), built with its
  // flower beds at the centre of this garden

  // parterres either side of the fountain: box hedges with flowers in them
  for (const sz of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const bx = px - 4.6 + i * 4.6;
      const bz = pz + sz * 6.8;
      g.add(boxMesh(3.6, 0.46, 3.0, 0x8f8577, bx, 0.23, bz));
      g.add(boxMesh(3.4, 0.18, 2.8, C.grass, bx, 0.47, bz, { shadow: false }));
      for (let k = 0; k < 5; k += 1) {
        const flower = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 6, 5),
          new THREE.MeshBasicMaterial({ color: k % 2 ? 0xef4f8a : 0xffd24a }),
        );
        flower.position.set(bx - 1.1 + k * 0.55, 0.6, bz + (k % 2 ? 0.62 : -0.62));
        g.add(flower);
      }
    }
  }

  // topiary round the rim, the neat cones of a formal garden
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2 + 0.31;
    const tx = px + Math.cos(a) * 11.6;
    const tz = pz + Math.sin(a) * 11.6;
    g.add(cylMesh(0.16, 1.2, 0x4a3a28, tx, 0.6, tz, 6));
    g.add(coneMesh(0.85, 2.2, C.grass, tx, 2.0, tz, 8));
  }

  // banner poles down both sides; the flags face back down the main street
  for (const sz of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const fx = px - 7.8 + i * 5.2;
      const fz = pz + sz * 9.4;
      g.add(cylMesh(0.1, 7.2, C.steel, fx, 3.6, fz, 6));
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(1.05, 1.7),
        new THREE.MeshLambertMaterial({ color: 0xb42b3a, side: THREE.DoubleSide }),
      );
      flag.rotation.y = Math.PI / 2;
      flag.position.set(fx, 6.0, fz);
      g.add(flag);
      const stripe = new THREE.Mesh(
        new THREE.PlaneGeometry(0.26, 1.7),
        new THREE.MeshLambertMaterial({ color: C.gold, side: THREE.DoubleSide }),
      );
      stripe.rotation.y = Math.PI / 2;
      stripe.position.set(fx - 0.04, 6.0, fz);
      g.add(stripe);
    }
  }

  // two tall lantern pillars at the foot of the castle steps
  for (const sz of [-1, 1]) {
          const lx = px + 7.4;
      const lz = pz + sz * 8.2;
    g.add(boxMesh(1.2, 0.5, 1.2, C.stoneShade, lx, 0.25, lz));
    g.add(cylMesh(0.34, 5.6, C.stone, lx, 3.1, lz, 8));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe6a8 }));
    lamp.position.set(lx, 6.3, lz);
    g.add(lamp);
    g.add(coneMesh(0.9, 1.2, C.roofDeep, lx, 7.0, lz, 8));
  }

  root.add(g);
}

/**
 * The castle court: the paved forecourt in front of the gate, with lamps round
 * its rim, topiary either side of the way in and bunting across the steps. The
 * castle is the first landmark past the gate, so its court is the park's
 * threshold: the player launches from it.
 */
function buildCastleCourt(root) {
  const C = THEME_COLORS;
  const { x, z } = CASTLE;
  const front = x - 24;
  const g = new THREE.Group();
  // the court paving, a wide apron between the gate and the entry arch
  const slab = new THREE.Mesh(paveUvs(new THREE.PlaneGeometry(30, 30)), mat(0xffffff, { map: parkPaverTexture() }));
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(front, 0.035, z);
  slab.receiveShadow = true;
  g.add(slab);

  // lamps down both sides of the court
  for (let i = 0; i < 4; i += 1) {
    for (const sz of [-1, 1]) {
      const lx = front - 12 + i * 8;
      const lz = z + sz * 13.5;
      g.add(cylMesh(0.12, 5.4, C.fence, lx, 2.7, lz, 8));
      g.add(boxMesh(0.48, 0.14, 0.48, C.fence, lx, 5.35, lz, { shadow: false }));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: C.bulb }));
      bulb.position.set(lx, 5.5, lz);
      g.add(bulb);
    }
  }

  // topiary and bunting across the way in, at the foot of the steps
  for (const sz of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const tx = front + 2 + i * 3.4;
      const tz = z + sz * 8.6;
      g.add(cylMesh(0.18, 1.4, 0x4a3a28, tx, 0.7, tz, 6));
      g.add(coneMesh(1.15, 2.9, C.grass, tx, 2.6, tz, 8));
    }
  }
  const colors = [C.tentA, C.tentB, C.tentC, C.tentD];
  for (let k = 1; k < 9; k += 1) {
    const t = k / 9;
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.5),
      new THREE.MeshBasicMaterial({ color: colors[k % colors.length], side: THREE.DoubleSide }),
    );
    flag.position.set(front + 6.5, 5.4 - Math.sin(t * Math.PI) * 1.0, z - 13 + t * 26);
    flag.rotation.y = Math.PI / 2;
    g.add(flag);
  }
  root.add(g);
}

/** Sparks that turn round the castle spire, so the landmark reads as magic from
 *  the gate. One point cloud, updated on the ride clock. */
function buildCastleSparkles(root) {
  const COUNT = 84;
  const pos = new Float32Array(COUNT * 3);
  const data = [];
  for (let i = 0; i < COUNT; i += 1) {
    data.push({
      a: (i / COUNT) * Math.PI * 2 + (i % 7) * 0.31,
      r: 4.4 + ((i * 37) % 100) / 26,
      y: 31 + ((i * 53) % 100) / 5.6,
      sp: 0.16 + ((i * 29) % 100) / 320,
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffe9a8,
    size: 0.46,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    fog: false,
  });
  const points = new THREE.Points(geo, sparkMat);
  points.position.set(CASTLE.x, 0, CASTLE.z);
  points.name = 'castle-sparkles';
  root.add(points);

  return (dt, t) => {
    const arr = geo.attributes.position.array;
    for (let i = 0; i < COUNT; i += 1) {
      const d = data[i];
      const a = d.a + t * d.sp;
      arr[i * 3] = Math.cos(a) * d.r;
      arr[i * 3 + 1] = d.y + Math.sin(t * 1.5 + d.a) * 0.5;
      arr[i * 3 + 2] = Math.sin(a) * d.r;
    }
    geo.attributes.position.needsUpdate = true;
    sparkMat.opacity = 0.55 + Math.sin(t * 2.1) * 0.28;
  };
}

/** The big wheel: the park's landmark, tall enough to see from the gate. */
function buildFerrisWheel(root) {
  const C = THEME_COLORS;
  const g = new THREE.Group();
  g.name = 'ferris-wheel';
  g.position.set(WHEEL.x, 0, WHEEL.z);
  const R = WHEEL.radius;

  // boarding deck and its rail
  g.add(boxMesh(20, 0.38, 15, C.steelDark, 0, 0.19, 0));
  for (const sz of [-1, 1]) {
    g.add(boxMesh(20, 0.1, 0.14, C.steel, 0, 1.0, sz * 7.4, { shadow: false }));
  }

  // two A-frames, each with a cross bar and a diagonal brace
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const leg = boxMesh(0.7, WHEEL.hubY + 1.6, 0.7, C.steel, sx * 5.6, WHEEL.hubY / 2 + 0.4, sz * 5.2);
      leg.rotation.z = sx * 0.23;
      g.add(leg);
    }
    g.add(boxMesh(11.6, 0.28, 0.28, C.steel, 0, 8.5, sz * 5.2, { shadow: false }));
    g.add(boxMesh(8.6, 0.24, 0.24, C.steel, 0, 15.5, sz * 5.2, { shadow: false }));
    const brace = boxMesh(0.22, 12.5, 0.22, C.steelDark, 0, 12, sz * 5.2, { shadow: false });
    brace.rotation.z = 0.62;
    g.add(brace);
  }
  // the two frames are tied together across the axle
  g.add(cylMesh(0.9, 11.4, C.steelDark, 0, WHEEL.hubY, 0, 12, { rotX: Math.PI / 2 }));

  const spin = new THREE.Group();
  spin.position.y = WHEEL.hubY;
  g.add(spin);
  // the lamp ring and every spoke are children of this group: it is the piece
  // that turns, so the wheel the player sees matches the gondola bodies
  ferris.spin = spin;

  // rim: outer and inner hoops, both facing down the park
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.3, 8, 56), mat(C.steel));
  rim.castShadow = true;
  spin.add(rim);
  spin.add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.62, 0.2, 6, 44), mat(C.steel)));
  spin.add(new THREE.Mesh(new THREE.TorusGeometry(R * 0.3, 0.16, 6, 30), mat(C.steelDark)));

  // spokes, and the cross bracing between them
  const spokes = 24;
  for (let i = 0; i < spokes; i += 1) {
    const a = (i / spokes) * Math.PI * 2;
    const spoke = boxMesh(R, 0.12, 0.12, C.steel, Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, 0, { shadow: false });
    spoke.rotation.z = a;
    spin.add(spoke);
    const b = ((i + 1) / spokes) * Math.PI * 2;
    const mx = (Math.cos(a) + Math.cos(b)) * 0.5 * R * 0.62;
    const my = (Math.sin(a) + Math.sin(b)) * 0.5 * R * 0.62;
    const tie = boxMesh(R * 0.36, 0.08, 0.08, C.steelDark, mx, my, 0, { shadow: false });
    tie.rotation.z = (a + b) / 2 + Math.PI / 2;
    spin.add(tie);
  }

  // a ring of bulbs on the rim: warm, ice and pink, turning with the wheel
  const RIM_LIGHTS = [0xffd27a, 0xfff0b8, 0x7fe4ff, 0xff7fb8];
  for (let i = 0; i < 32; i += 1) {
    const a = (i / 32) * Math.PI * 2;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 6, 5),
      new THREE.MeshBasicMaterial({ color: RIM_LIGHTS[i % RIM_LIGHTS.length], toneMapped: false }),
    );
    bulb.position.set(Math.cos(a) * (R + 0.45), Math.sin(a) * (R + 0.45), 0.34);
    spin.add(bulb);
    const mirror = bulb.clone();
    mirror.position.z = -0.34;
    spin.add(mirror);
  }

  // the gondolas are not part of the spinning group: they hang upright and are
  // placed every frame from the physics state, so the cabin a player stands in
  // is exactly the cabin that is drawn
  for (let i = 0; i < WHEEL.cabins; i += 1) {
    const cabin = new THREE.Group();
    const tone = i % 3 === 0 ? C.tentA : i % 3 === 1 ? C.tentB : C.tentC;
    cabin.add(boxMesh(2.2, 0.16, 1.8, 0xf3eee2, 0, 0.1, 0));
    // walls are 1.3 m tall (top +1.48) so a standing flyer fits under the roof;
    // front side: a low safety bar and two corner posts, open above the bar
    // so a rider can be thrown out through the front
    cabin.add(boxMesh(2.2, 0.22, 0.1, tone, 0, 0.29, 0.85));
    cabin.add(boxMesh(0.16, 1.3, 0.1, tone, 1.02, 0.83, 0.85));
    cabin.add(boxMesh(0.16, 1.3, 0.1, tone, -1.02, 0.83, 0.85));
    cabin.add(boxMesh(2.2, 1.3, 0.1, tone, 0, 0.83, -0.85));
    cabin.add(boxMesh(0.1, 1.3, 1.8, tone, 1.05, 0.83, 0));
    cabin.add(boxMesh(0.1, 1.3, 1.8, tone, -1.05, 0.83, 0));
    cabin.add(boxMesh(2.4, 0.14, 2.0, 0xffffff, 0, 1.54, 0, { shadow: false }));
    cabin.add(boxMesh(2.3, 0.1, 1.9, C.bulb, 0, 1.44, 0, { shadow: false }));
    // the hanger: a bar from the roof up to the rim
    cabin.add(boxMesh(0.12, 1.5, 0.12, C.steelDark, 0, 1.9, 0, { shadow: false }));
    // phase 5: a lit canopy strip and four corner bulbs, so every gondola reads
    // as a lit cabin at night and not a dark box on a turning wheel
    const canopyLight = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.045, 1.7),
      new THREE.MeshBasicMaterial({ color: 0xfff0c2, toneMapped: false }),
    );
    canopyLight.position.set(0, 1.235, 0);
    cabin.add(canopyLight);
    for (const bx of [-0.98, 0.98]) {
      for (const bz of [-0.76, 0.76]) {
        const lamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 6, 5),
          new THREE.MeshBasicMaterial({ color: [C.bulb, 0xff8fc0, 0x8fe8ff][i % 3], toneMapped: false }),
        );
        lamp.position.set(bx, 1.27, bz);
        cabin.add(lamp);
      }
    }
    g.add(cabin);
    ferris.meshes[i] = cabin;
  }

  // 18 cabins of seven parts, a wheel of 56 spokes and 32 bulbs, and a tower:
  // merged in place, so the wheel still turns and every cabin still hangs upright.
  for (const cabin of ferris.meshes) if (cabin) mergeDressing(cabin, { local: true });
  mergeDressing(spin, { local: true });
  mergeDressing(g, { local: true, keep: new Set([spin, ...ferris.meshes]) });
  root.add(g);
}

/** Keep the turning wheel and the hanging gondolas on the bodies that carry them. */
function updateFerrisMeshes() {
  if (ferris.spin) ferris.spin.rotation.z = ferris.angle;
  for (let i = 0; i < ferris.meshes.length; i += 1) {
    const mesh = ferris.meshes[i];
    const state = ferris.cabins[i];
    if (!mesh || !state) continue;
    // the cabins live inside the wheel group (at WHEEL.x, WHEEL.z), while the
    // physics state is in world space: convert before setting the local position
    mesh.position.set(state.x - WHEEL.x, state.y, state.z - WHEEL.z);
  }
}

/** One striped food stand: counter, awning, sign board. */
function buildStall(root, stall) {
  const C = THEME_COLORS;
  const g = new THREE.Group();
  g.position.set(stall.x, 0, stall.z);
  // the front of the stall is its local -Z, and the layout table turns it to
  // face the ring road
  g.rotation.y = stall.rot ?? (stall.z < 0 ? Math.PI : 0);

  g.add(boxMesh(stall.w, 1.5, stall.d, C.stall, 0, 0.75, 0));
  g.add(boxMesh(stall.w + 0.3, 0.22, stall.d + 0.3, C.steelDark, 0, 1.56, 0, { shadow: false }));

  // awning: alternating stripe panels, tilted toward the path
  const stripes = 6;
  const sw = stall.w / stripes;
  for (let i = 0; i < stripes; i += 1) {
    const panel = boxMesh(sw, 0.1, 1.5, i % 2 ? C.stall : stall.stripe, -stall.w / 2 + sw / 2 + i * sw, 2.55, -0.25);
    panel.rotation.x = -0.32;
    g.add(panel);
  }
  for (const sx of [-1, 1]) {
    g.add(boxMesh(0.12, 1.1, 0.12, C.steelDark, sx * (stall.w / 2 - 0.15), 2.05, -0.9, { shadow: false }));
  }

  // the sign board: the name of the food, in a warm frame
  g.add(boxMesh(stall.w * 0.9, 0.85, 0.12, 0x2a1c10, 0, 3.15, 0, { shadow: false }));
  g.add(boxMesh(stall.w * 0.94, 0.1, 0.16, C.gold, 0, 3.62, 0, { shadow: false }));
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(stall.w * 0.8, 0.6),
    new THREE.MeshBasicMaterial({ map: signTexture(stall.sign, stall.stripe), transparent: true }),
  );
  label.position.set(0, 3.15, -0.08);
  label.rotation.y = Math.PI;
  g.add(label);

  // the counter, its till and a warm work light
  g.add(boxMesh(stall.w * 0.86, 0.12, 0.5, 0xd9cdb8, 0, 1.05, -stall.d / 2 - 0.1, { shadow: false }));
  g.add(boxMesh(0.5, 0.4, 0.4, 0x39424c, stall.w * 0.28, 1.3, -stall.d / 2 - 0.1, { shadow: false }));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
  lamp.position.set(0, 2.95, -0.55);
  g.add(lamp);

  root.add(g);
}

/** A washed sign panel with the food word burned into it. */
function signTexture(text, tint) {
  const w = 256;
  const h = 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#2a1c10';
  g.fillRect(0, 0, w, h);
  g.fillStyle = `#${tint.toString(16).padStart(6, '0')}`;
  g.fillRect(0, 0, w, 10);
  g.fillRect(0, h - 10, w, 10);
  g.fillStyle = '#ffe9b8';
  g.font = '900 52px ui-sans-serif, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  // painted sign colours are sRGB, like boardTexture and the city signs
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A big top: a drum, a striped roof and a flag. */
/** A striped skin for the big tops: vertical bands on the canvas become wedges
 *  round the cone, which is the way a fairground tent is made. Cached per colour,
 *  so eight tents still share four textures. */
const tentTexCache = new Map();
function tentStripeTexture(color) {
  const cached = tentTexCache.get(color);
  if (cached) return cached;
  const W = 192;
  const H = 32;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#f7f2e8';
  const bands = 16;
  const bw = W / bands;
  for (let i = 0; i < bands; i += 2) {
    g.fillRect(Math.round(i * bw), 0, Math.ceil(bw), H);
  }
  // a soft shade at the foot of each panel, so the cone is not flat colour
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tentTexCache.set(color, tex);
  return tex;
}

/**
 * Bake the park's dressing into as few meshes as the materials allow.
 *
 * The park is thousands of little boxes and cones: fence posts, bunting, flowers,
 * canopy ribs. Each one is a draw call, and a large level at two thousand draw
 * calls drops frames on a phone before anything moves. The dressing never
 * animates, so every plain mesh below `group` is flattened into one mesh per
 * material and attribute set, with its world transform baked into the verts.
 * A bucket whose merge fails leaves its meshes exactly as they were.
 */
function mergeDressing(group, { local = false, keep = null } = {}) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  const meshes = [];
  const walk = (node) => {
    for (const child of node.children) {
      if (keep && keep.has(child)) continue;
      if (child.isMesh && !child.isInstancedMesh && child.material && !Array.isArray(child.material)) {
        meshes.push(child);
      } else if (!child.isMesh) {
        walk(child);
      }
    }
  };
  walk(group);
  // one shared material per plain colour: every builder here makes its own
  // material, and merging by material identity would still leave a thousand
  // meshes. Textured and see-through parts keep their own material.
  const shared = new Map();
  const materialFor = (mat) => {
    if (mat.map || mat.transparent || mat.vertexColors || Array.isArray(mat)) return mat;
    const key = `${mat.type}:${mat.color ? mat.color.getHexString() : 'none'}:${mat.emissive ? mat.emissive.getHexString() : '-'}:${mat.opacity}`;
    const had = shared.get(key);
    if (had) return had;
    const clone = mat.clone();
    shared.set(key, clone);
    return clone;
  };
  for (const mesh of meshes) {
    const geo = mesh.geometry.clone();
    // `local` bakes each part into its parent's space, so a group that turns
    // (a cabin, a cup, a wheel) can be merged and still turn as one
    geo.applyMatrix4(local ? mesh.matrix : mesh.matrixWorld);
    let attrs = Object.keys(geo.attributes).sort().join(',');
    if (geo.index) attrs += '|i';
    const material = materialFor(mesh.material);
    const key = `${material.uuid}|${attrs}`;
    if (!buckets.has(key)) buckets.set(key, { material, geos: [], owners: [], shadow: false });
    const bucket = buckets.get(key);
    bucket.geos.push(geo);
    bucket.owners.push(mesh);
    if (mesh.castShadow) bucket.shadow = true;
  }
  const made = [];
  const drop = [];
  for (const bucket of buckets.values()) {
    const geo = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (!geo) {
      for (const g of bucket.geos) g.dispose();
      continue;
    }
    for (const g of bucket.geos) if (g !== geo) g.dispose();
    const mesh = new THREE.Mesh(geo, bucket.material);
    mesh.castShadow = bucket.shadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    made.push(mesh);
    drop.push(...bucket.owners);
  }
  for (const mesh of drop) if (mesh.parent) mesh.parent.remove(mesh);
  for (const mesh of made) group.add(mesh);
  return made.length;
}

function buildTent(root, tent) {
  const C = THEME_COLORS;
  const g = new THREE.Group();
  g.position.set(tent.x, 0, tent.z);

  g.add(cylMesh(tent.r, 2.8, C.stall, 0, 1.4, 0, 16));
  // a striped skirt under the roof, so the drum is not one flat colour
  const stripes = 12;
  for (let i = 0; i < stripes; i += 1) {
    const a = (i / stripes) * Math.PI * 2;
    if (i % 2) continue;
    const stripeW = (Math.PI * 2 * tent.r) / stripes;
    const panel = boxMesh(stripeW, 2.6, 0.06, tent.color, Math.cos(a) * tent.r, 1.3, Math.sin(a) * tent.r, { shadow: false });
    panel.rotation.y = -a + Math.PI / 2;
    g.add(panel);
  }
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(tent.r + 0.5, 3.1, 18, 1, true),
    new THREE.MeshLambertMaterial({ map: tentStripeTexture(tent.color), side: THREE.DoubleSide }),
  );
  roof.position.y = 4.35;
  roof.castShadow = true;
  g.add(roof);
  // a gold rim at the foot of the roof catches the edge
  g.add(cylMesh(tent.r + 0.55, 0.16, C.gold, 0, 2.86, 0, 18, { shadow: false }));
  g.add(boxMesh(0.12, 1.5, 0.12, C.gold, 0, 6.5, 0, { shadow: false }));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7), new THREE.MeshBasicMaterial({ color: tent.color, side: THREE.DoubleSide }));
  flag.position.set(0.65, 7.0, 0);
  g.add(flag);

  root.add(g);
}

/** Lamp posts round both edges of the ring road, with strings of bulbs across
 *  the road and bunting between neighbouring posts: the fairground's light, hung
 *  on the circle instead of down one street. */
function buildLampsAndFlags(root) {
  const C = THEME_COLORS;
  const COUNT = 18;
  const EDGE_IN = THEME_RING - ROAD_HALF - 1.4;
  const EDGE_OUT = THEME_RING + ROAD_HALF + 1.4;
  const posts = [];
  for (let i = 0; i < COUNT; i += 1) {
    const deg = (i / COUNT) * 360 + 10;
    for (const r of [EDGE_IN, EDGE_OUT]) posts.push({ ...polar(r, deg), deg, r });
  }
  for (const p of posts) {
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.add(cylMesh(0.13, 5.4, C.fence, 0, 2.7, 0, 8));
    g.add(boxMesh(0.5, 0.16, 0.5, C.fence, 0, 5.35, 0, { shadow: false }));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.y = 5.5;
    g.add(bulb);
    root.add(g);
  }

  // a catenary of bulbs right across the road, at every pair of posts. Each
  // string is its own group, so the level can hand it a collider and take the
  // lights out when a flyer goes through them (see RING_STRINGS and the sky
  // pass). The same sag curve is used by the colliders.
  for (const s of RING_STRINGS) {
    const g = new THREE.Group();
    const a = s.a;
    const b = s.b;
    const count = 11;
    for (let k = 0; k <= count; k += 1) {
      const t = k / count;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 6, 5),
        new THREE.MeshBasicMaterial({ color: C.bulb }),
      );
      bulb.position.set(
        a.x + (b.x - a.x) * t,
        5.3 - Math.sin(t * Math.PI) * 1.1,
        a.z + (b.z - a.z) * t,
      );
      g.add(bulb);
    }
    // one mesh per string, so taking the lights out hides all twelve at once
    mergeDressing(g);
    skyVisuals.set(`ringString${s.i}`, g);
    root.add(g);
  }

  // bunting along each edge: flags hanging between neighbouring posts
  const colors = [C.tentA, C.tentB, C.tentC, C.tentD];
  for (const r of [EDGE_IN, EDGE_OUT]) {
    for (let i = 0; i < COUNT; i += 1) {
      const a = polar(r, (i / COUNT) * 360 + 10);
      const b = polar(r, ((i + 1) / COUNT) * 360 + 10);
      const flags = 7;
      for (let f = 1; f < flags; f += 1) {
        const t = f / flags;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        const sag = Math.sin(t * Math.PI) * 0.6;
        const flag = new THREE.Mesh(
          new THREE.PlaneGeometry(0.42, 0.5),
          new THREE.MeshBasicMaterial({ color: colors[f % colors.length], side: THREE.DoubleSide }),
        );
        flag.position.set(x, 5.4 - sag - 0.25, z);
        flag.rotation.y = faceHub((i / COUNT) * 360 + 10);
        root.add(flag);
      }
    }
  }
}

/** The fountain under the statue, and the flower beds that ring it. */
function buildFountainAndBeds(root) {
  const C = THEME_COLORS;
  const f = FOUNTAIN;
  const g = new THREE.Group();
  g.position.set(f.x, 0, f.z);

  g.add(cylMesh(f.r + 0.5, 0.55, C.stone, 0, 0.28, 0, 20));
  g.add(cylMesh(f.r - 0.2, 0.35, 0x2f6f8c, 0, 0.5, 0, 20));
  g.add(boxMesh(2.0, 1.6, 2.0, C.stoneShade, 0, 1.1, 0));
  g.add(cylMesh(0.5, 2.6, C.stone, 0, 3.0, 0, 10));
  g.add(cylMesh(0.9, 0.3, C.stone, 0, 4.2, 0, 12));

  // flower beds: rings of low green with bright heads
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    const bx = Math.cos(a) * (f.r + 2.0);
    const bz = Math.sin(a) * (f.r + 2.0);
    g.add(cylMesh(0.7, 0.35, C.grass, bx, 0.17, bz, 8));
    const flower = new THREE.Mesh(new THREE.SphereGeometry(0.34, 6, 5), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xef4f8a : 0xffd24a }));
    flower.position.set(bx, 0.62, bz);
    g.add(flower);
  }
  root.add(g);
}

/** Little striped game booths along the near end of the road, so the first thing
 *  the player sees is a fairground and not a car park. */
/** The twelve midway games, down the north side of the lane, counters facing
 *  the street. Each booth has a counter, a name board, a prize shelf and a
 *  target set that can be knocked flat. */
const GAME_SLOTS = [
  ['balloon', 'BALLOON POP'], ['can', 'CAN KNOCK'], ['duck', 'DUCK POND'],
  ['bottle', 'RING TOSS'], ['bottle', 'BOTTLE BASH'], ['balloon', 'POP A PRIZE'],
  ['can', 'TIN CAN ALLEY'], ['duck', 'QUACK ATTACK'], ['hammer', 'BELL RINGER'],
  ['dunk', 'DUNK TANK'], ['pins', 'BOWLING PINS'], ['darts', 'BALLOON DARTS'],
].map(([kind, label], i) => ({
  kind,
  label,
  x: 96 + i * 4.6,
  z: 10,
  rot: 0,
}));
const gameBooths = [];

/**
 * The guests who belong to a place: a queue at each ride gate, a family at the
 * castle, a shopper at each gate shop, a crowd at the midway court. Built from
 * the zone tables, so a ride that moves takes its queue with it.
 */
function parkVisitors() {
  const out = [];
  const looks = ['parkAdult', 'parkAdultF', 'parkTourist', 'parkKid', 'parkKidPink'];
  const coats = [0x2fb9c6, 0xe0457e, 0xf0a41d, 0x7c4bd0, 0x3fb05f, 0xff6b4a, 0x37b6e8, 0x9b7ad8, 0xff9ac4, 0xffd75e];
  const pants = [0x2f4f72, 0x33383f, 0x2b3038, 0x30353d];
  let n = 0;
  const put = (x, z, rotY, y = 1.0) => {
    out.push({ x, z, rotY, y, coat: coats[n % coats.length], pants: pants[n % pants.length], look: looks[n % looks.length] });
    n += 1;
  };

  // a queue at every ride in the district, in the gap its fence leaves
  const RIDE_GATES = [
    { ...RIDES.flyer, facing: 70 }, { ...RIDES.balloons, facing: 124 },
    { ...RIDES.mill, facing: 138 }, { ...RIDES.carousel, facing: 0 },
    { ...TEACUPS, facing: 122 }, { ...KIDDIE_LOOP, facing: 108 },
    { x: VOLCANO.x, z: VOLCANO.z, facing: 53 },
    { x: WHEEL.x, z: WHEEL.z - 8.5, facing: 90, deck: true },
    { x: NEW_LAND.drop.x, z: NEW_LAND.drop.z, facing: 38 },
    { x: NEW_LAND.dodgem.x, z: NEW_LAND.dodgem.z, facing: 60, queue: 2 },
    { x: NEW_LAND.funhouse.x, z: NEW_LAND.funhouse.z, facing: 150 },
  ];
  for (const gate of RIDE_GATES) {
    const a = (gate.facing + 180) * RAD; // the queue stands on the hub side
    for (let i = 0; i < (gate.queue || 3); i += 1) {
      const r = 12.5 + i * 1.7;
      put(gate.x + Math.cos(a) * r, gate.z + Math.sin(a) * r, gate.facing * RAD + Math.PI,
        gate.deck ? 1.25 : 1.0);
    }
  }

  // the castle court: two visitors at the foot of the steps
  put(CASTLE.x - 14.5, CASTLE.z - 9.0, Math.PI * 0.5);
  put(CASTLE.x - 14.5, CASTLE.z + 9.0, Math.PI * 0.5);

  // the gate shops: a shopper outside each
  put(NEW_LAND.gift.x + 6.0, NEW_LAND.gift.z - 4.4, Math.PI);
  put(NEW_LAND.scoops.x + 6.2, NEW_LAND.scoops.z - 4.4, Math.PI);

  // the midway food court: a table full, and a queue at the prize booth
  for (const x of [100, 106.4, 112.8, 119.2, 125.6]) put(x, 26.6, 0);
  put(PRIZE_STATION.x - 2.0, PRIZE_STATION.z - 2.6, 0);
  put(PRIZE_STATION.x + 1.6, PRIZE_STATION.z - 2.6, 0);

  // haunted hollow: one brave guest beside the porch, clear of the walk
  {
    const v = manorPoint(-11.8, 3.6);
    put(v.x, v.z, 2.966);
  }

  // the main street and the hub: people walking in, people standing about
  for (const [x, z, r] of [
    [34, -6, 0.2], [44, 8, 3.4], [52, -6, 0.4], [66, 10, 2.2],
    [70, -12, 0.9], [88, 14, -0.6],
  ]) put(x, z, r);

  // the castle court: a family at the steps and one at each wing
  for (const [x, z, r] of [[34, -24, 1.6], [34, -44, -1.6], [24, -34, 0.2]]) put(x, z, r);

  // the midway lane, families walking the stalls
  for (const [x, z, r] of [
    [105, -6, 0.3], [112, 6, 3.1], [122, -6, 0.1], [132, 6, 3.0],
    [138, -6, 0.2], [145, 6, 2.9],
  ]) put(x, z, r);

  // the ride district: watchers by the carousel, the dodgem, the funhouse
  for (const [x, z, r] of [
    [92, 26, 0.9], [106, 26, 2.2], [40, 14, 0.5], [44, 26, 2.4],
    [64, 30, 0.6], [96, 30, 2.4],
  ]) put(x, z, r);

  // round the big wheel, the kiddie loop, the drop tower and the volcano
  for (const [x, z, r] of [
    [66, 76, 0.3], [94, 76, 2.8], [74, 66, 0.2], [88, 66, 3.0],
    [44, 74, 1.0], [46, 90, 2.0], [138, 44, 0.8], [156, 44, 2.4],
    [120, 76, 1.2], [140, 58, 2.0],
  ]) put(x, z, r);

  // the path down to the manor: two guests at the edge of the front lawn,
  // facing the porch; the walk inside the gate is left clear
  for (const [lx, lz, r] of [[-14.6, -6.6, 1.52], [-12.4, 5.0, 3.064]]) {
    const v = manorPoint(lx, lz);
    put(v.x, v.z, r);
  }

  // ---- the ring road: pairs on both verges, facing the rides. This is the walk
  // the player takes, and it used to run past people standing on nothing.
  for (const [deg, r] of [
    [50, 52.5], [54, 63.5], [66, 52.5], [70, 63.5], [84, 52.5], [92, 63.5],
    [108, 52.5], [114, 63.5], [142, 52.5], [150, 63.5], [164, 63.5],
    [204, 63.5], [280, 63.5], [312, 52.5], [320, 63.5],
  ]) {
    const a = polar(r, deg);
    const b = polar(r, deg + 1.8);
    put(a.x, a.z, faceHub(deg));
    put(b.x, b.z, faceHub(deg + 1.8));
  }
  return out;
}

/**
 * The rest of the crowd. The park is 228 m across, and the fixed list alone
 * leaves whole lawns empty: so there is a queue at every ride, two players at
 * every game, a customer at every other food stand, and people watching the
 * kiddie loop, the volcano mouth and the castle steps.
 */
function parkCrowd() {
  const out = [];
  const looks = ['parkAdult', 'parkAdultF', 'parkTourist', 'parkKid', 'parkKidPink'];
  const coats = [0x2fb9c6, 0xe0457e, 0xf0a41d, 0x7c4bd0, 0x3fb05f, 0xff6b4a, 0x37b6e8, 0x9b7ad8, 0xff9ac4, 0xffd75e];
  const pants = [0x2f4f72, 0x33383f, 0x2b3038, 0x30353d];
  let n = 0;
  const put = (x, z, rotY) => {
    out.push({
      x,
      z,
      rotY,
      y: 1.0,
      coat: coats[n % coats.length],
      pants: pants[n % pants.length],
      look: looks[n % looks.length],
    });
    n += 1;
  };

  // two players at every game, standing at its counter
  for (const slot of GAME_SLOTS) {
    const rot = slot.rot || 0;
    for (const side of [-0.85, 0.85]) {
      const fx = -Math.sin(rot) * 2.3 + Math.cos(rot) * side;
      const fz = -Math.cos(rot) * 2.3 - Math.sin(rot) * side;
      put(slot.x + fx, slot.z + fz, rot);
    }
  }

  // a customer at every other food stand, on the road side of its counter
  for (let i = 0; i < MIDWAY_STALLS.length; i += 2) {
    const st = MIDWAY_STALLS[i];
    put(st.x - Math.sin(st.rot) * 3.1, st.z - Math.cos(st.rot) * 3.1, st.rot);
  }

  // the midway lane: families walking it, and a crowd at the prize booth
  for (const [x, z] of [[100, 4], [108, -4], [118, 5], [126, -5], [134, 4], [142, -4]]) {
    put(x, z, Math.PI * 0.5);
  }
  put(146, 14, Math.PI);
  put(150, 14, Math.PI);

  // the castle court, the haunted walk and the family rides
  put(40.0, -24.0, Math.PI); // at the foot of the castle steps
  put(40.0, -44.0, 2.4);
  {
    const c1 = manorPoint(-13.4, -0.4);
    const c2 = manorPoint(-16.6, 1.8);
    put(c1.x, c1.z, 2.2); // beside the walk to the manor, facing the porch
    put(c2.x, c2.z, 2.46);
  }
  put(70.0, 24.0, -1.2); // watching the carousel from the district gate
  put(90.0, 24.4, -1.2);
  put(122.0, 60.0, 1.4); // in front of the volcano mouth
  put(136.0, 60.0, 1.0);

  // the outer lands: the queue at the saloon, the mine, the rocket and the tent
  for (const c of OUTER_CROWD) put(c.x, c.z, c.rot);
  return out;
}

PARK_VISITORS.push(...parkVisitors(), ...parkCrowd());
// one more stroller on the road by the gate, so the way in is not still
PARK_WALKERS.push({
      id: 'parkWalk3', x: 70, z: 60, rotY: Math.PI / 2, coat: 0xffd75e, pants: 0x30353d, look: 'parkTourist',
    walk: { from: { x: 70, y: 1.0, z: 60 }, to: { x: 92, y: 1.0, z: 60 }, speed: 0.11 },
});
PARK_WALKERS.push({
      id: 'parkWalk4', x: 36, z: -6, rotY: 0, coat: 0x37b6e8, pants: 0x2f4f72, look: 'parkAdultF',
    walk: { from: { x: 36, y: 1.0, z: -6 }, to: { x: 58, y: 1.0, z: -6 }, speed: 0.1 },
});
PARK_WALKERS.push({
      id: 'parkWalk5', x: 40, z: 6, rotY: Math.PI, coat: 0xff9ac4, pants: 0x33383f, look: 'parkKid',
    walk: { from: { x: 40, y: 1.0, z: 6 }, to: { x: 58, y: 1.0, z: 6 }, speed: 0.12 },
});
// four strollers in the new lands, one beat each: the walk out to the fence is
// never a walk with nobody on it
for (const [id, a, b] of [
  ['walkFrontier', polar(70, 195), { x: 16, z: -44 }],
  ['walkMine', polar(68, 200), polar(70, 190)],
  ['walkMoon', polar(70, 320), polar(88, 332)],
  // was deg 8..20 at r 96: that line cut through the big top's back wall. It
  // now walks the open rim road east of the tent
  ['walkTop', polar(96, 24), polar(96, 34)],
]) {
  PARK_WALKERS.push({
    id, x: a.x, z: a.z, rotY: Math.atan2(b.z - a.z, b.x - a.x), y: 1.0,
    coat: 0xf0a41d, pants: 0x2b3038, look: 'parkTourist',
    walk: { from: { x: a.x, y: 1.0, z: a.z }, to: { x: b.x, y: 1.0, z: b.z }, speed: 0.1 },
  });
}

/** One target set on the shelf: balloons, cans, bottles or rubber ducks. */
function buildTargets(g, kind, tint) {
  const targets = [];
  const add = (mesh) => { g.add(mesh); targets.push(mesh); };
  if (kind === 'balloon') {
    const tones = [0xe0457e, 0x2fb9c6, 0xf0a41d, 0x7c4bd0, 0x3fb05f, 0xe0457e];
    for (let i = 0; i < 6; i += 1) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), mat(tones[i % tones.length]));
      b.position.set(-0.95 + (i % 3) * 0.95, 1.72 + Math.floor(i / 3) * 0.42, -0.95);
      b.scale.y = 1.18;
      add(b);
      const string = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.26, 0.02), mat(0xe8e2d6));
      string.position.set(b.position.x, b.position.y - 0.36, -0.95);
      add(string);
    }
  } else if (kind === 'can') {
    const tones = [0xd2452c, 0xe9eef4, 0xd2452c, 0xe9eef4, 0xd2452c, 0x2fb9c6];
    for (let i = 0; i < 6; i += 1) {
      const row = i < 3 ? 0 : i < 5 ? 1 : 2;
      const idx = i < 3 ? i : i < 5 ? i - 3 : 0;
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.36, 10), mat(tones[i]));
      can.position.set(-0.4 + row * 0.4 + idx * 0.4 - 0.4, 1.6 + row * 0.38, -0.95);
      add(can);
    }
  } else if (kind === 'bottle') {
    for (let i = 0; i < 5; i += 1) {
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.52, 9), mat(0x3fb05f));
      bottle.position.set(-1.0 + i * 0.5, 1.72, -0.95);
      add(bottle);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 8), mat(0x2a7b45));
      neck.position.set(bottle.position.x, 2.06, -0.95);
      add(neck);
    }
  } else if (kind === 'pins') {
    // ten skittles in a triangle, so a good hit takes the lot
    for (let row = 0; row < 4; row += 1) {
      for (let k = 0; k <= row; k += 1) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.52, 8), mat(0xf7f2e8));
        pin.position.set(-0.72 + row * 0.48, 1.66, -0.78 - (k - row / 2) * 0.28);
        add(pin);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.1, 8), mat(0xd2452c));
        band.position.set(pin.position.x, 1.78, pin.position.z);
        add(band);
      }
    }
  } else if (kind === 'hammer') {
    // the strike pad on the counter, a rail up to the bell and its markers
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.2, 10), mat(0xd2452c));
    pad.position.set(0, 1.58, -0.8);
    add(pad);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), mat(0xc9d2dc));
    rail.position.set(0, 2.0, -1.02);
    add(rail);
    for (let i = 0; i < 5; i += 1) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), mat(i > 2 ? 0xffd24a : 0xe9eef4));
      lamp.position.set(0, 1.5 + i * 0.24, -1.02);
      add(lamp);
    }
    const bell = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.3, 10), mat(THEME_COLORS.gold));
    bell.position.set(0, 2.72, -1.02);
    add(bell);
  } else if (kind === 'dunk') {
    // a little tank on the counter, the seat over it and the target plate
    const tank = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.8, 0.7),
      new THREE.MeshLambertMaterial({ color: 0x2f6f8c, transparent: true, opacity: 0.72 }),
    );
    tank.position.set(-0.35, 1.72, -0.8);
    add(tank);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.3), mat(0xc9d2dc));
    arm.position.set(0.85, 2.36, -1.0);
    add(arm);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.44), mat(0x8a5f34));
    seat.position.set(0.85, 2.24, -0.42);
    add(seat);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 10), mat(0xd2452c));
    plate.rotation.x = Math.PI / 2;
    plate.position.set(1.05, 1.9, -1.05);
    add(plate);
  } else if (kind === 'darts') {
    // a dartboard of ten balloons on the back board, and one dart stuck in it
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 0.12), mat(0x4a3a2a));
    board.position.set(0.1, 1.95, -1.06);
    add(board);
    for (let ring = 0; ring < 3; ring += 1) {
      const count = 3 + ring * 2;
      const radius = 0.2 + ring * 0.26;
      for (let k = 0; k < count; k += 1) {
        const a = (k / count) * Math.PI * 2 + ring * 0.4;
        const tone = [0xe0457e, 0x2fb9c6, 0xf0a41d, 0x7c4bd0][(k + ring) % 4];
        const balloon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat(tone));
        balloon.position.set(0.1 + Math.cos(a) * radius, 1.85 + Math.sin(a) * radius, -0.98);
        add(balloon);
      }
    }
    const bull = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat(0xffd75e));
    bull.position.set(0.1, 1.85, -0.97);
    add(bull);
    const dart = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6), mat(0xf7f2e8));
    dart.rotation.x = Math.PI / 2;
    dart.position.set(-0.5, 1.72, -1.06);
    add(dart);
  } else {
    for (let i = 0; i < 5; i += 1) {
      const duck = new THREE.Mesh(new THREE.SphereGeometry(0.2, 9, 7), mat(0xf7c948));
      duck.position.set(-1.0 + i * 0.5, 1.62, -0.95);
      duck.scale.set(1, 0.9, 1.15);
      add(duck);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 6), mat(0xf08a1d));
      beak.rotation.x = Math.PI / 2;
      beak.position.set(duck.position.x, 1.64, -0.76);
      add(beak);
    }
  }
  return targets;
}

function buildGameBooths(root) {
  const C = THEME_COLORS;
  const tints = [C.tentA, C.tentB, C.tentC, C.tentD];
  gameBooths.length = 0;
  let n = 0;
  for (const slot of GAME_SLOTS) {
    const { x, z } = slot;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = slot.rot ?? (z < 0 ? Math.PI : 0);
    const tint = tints[n % tints.length];
    n += 1;
    // an open stall, not a closed box: a waist-high counter with a back panel and
    // two sides, so the target set on its shelf is in plain view from the path
    g.add(boxMesh(3.0, 1.0, 2.2, C.stall, 0, 0.5, 0));
    g.add(boxMesh(3.0, 0.45, 0.12, tint, 0, 1.22, -1.09)); // the counter's front
    g.add(boxMesh(3.0, 1.2, 0.24, C.stall, 0, 1.6, 0.98));
    for (const sx of [-1, 1]) g.add(boxMesh(0.24, 1.2, 2.2, C.stall, sx * 1.38, 1.6, 0));
    // striped awning over the counter
    for (let i = 0; i < 4; i += 1) {
      g.add(boxMesh(0.75, 0.1, 1.3, i % 2 ? tint : C.stall, -1.125 + i * 0.75, 2.35, -0.45, { shadow: false }));
    }
    g.add(boxMesh(3.2, 0.35, 0.26, tint, 0, 2.15, 1.0, { shadow: false }));
    // the prize shelf and a warm light under the awning
    g.add(boxMesh(2.6, 0.1, 0.5, 0xd9cdb8, 0, 1.5, -0.92, { shadow: false }));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.set(0, 2.05, -0.9);
    g.add(bulb);
    // the name board over the awning, so every game is readable from the path
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 0.62),
      new THREE.MeshBasicMaterial({ map: boardTexture(slot.label) }),
    );
    board.position.set(0, 3.0, -0.62);
    board.rotation.y = Math.PI;
    g.add(board);
    // the same board printed on the back: a booth on the midway is walked round
    // from both sides, and a blank dark plate is the first thing seen
    const backBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 0.62),
      new THREE.MeshBasicMaterial({ map: boardTexture(slot.label) }),
    );
    backBoard.position.set(0, 3.0, 0.62);
    g.add(backBoard);
    // plush prizes on the shelf: three little boxes of colour
    for (let i = 0; i < 3; i += 1) {
      g.add(boxMesh(0.26, 0.26, 0.22, tints[(n + i) % tints.length], -0.7 + i * 0.7, 1.63, -0.86, { shadow: false }));
      g.add(boxMesh(0.1, 0.1, 0.1, 0xf7f2e8, -0.7 + i * 0.7, 1.8, -0.86, { shadow: false }));
    }
    // a string of bulbs across the counter, and two soft toys hanging from it,
    // so a booth reads as a prize game from the path even far away
    for (let i = 0; i < 7; i += 1) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
      b.position.set(-1.35 + i * 0.45, 2.02, -1.14);
      g.add(b);
    }
    // two soft toys hung on strings from the awning's front edge
    for (const hx of [-0.95, 0.95]) {
      g.add(boxMesh(0.04, 0.34, 0.04, 0x3f3226, hx, 1.95, -1.14, { shadow: false }));
      g.add(boxMesh(0.26, 0.5, 0.22, tints[(n + 1) % tints.length], hx, 1.52, -1.14, { shadow: false }));
      g.add(boxMesh(0.19, 0.19, 0.19, 0xf7f2e8, hx, 1.82, -1.14, { shadow: false }));
    }
    const targets = buildTargets(g, slot.kind, tint);
    root.add(g);
    gameBooths.push({
      id: `${slot.kind}-${x}-${z}`,
      label: slot.label,
      kind: slot.kind,
      x,
      z,
      points: 1600,
      radius: 3.4,
      group: g,
      targets,
      broken: false,
    });
  }
}

/**
 * The park map board: the circle, the ring road, the four spokes and the two
 * landmarks, drawn once from the same numbers the park is built from. It is the
 * one sign that tells a player where they are standing, so it is placed on the
 * west lawn where every shot into the park passes it.
 */
function parkMapTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, '#1d2a3a');
  bg.addColorStop(1, '#0e1722');
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#ffb02e';
  g.lineWidth = S * 0.012;
  g.strokeRect(S * 0.03, S * 0.03, S * 0.94, S * 0.94);

  const cx = S * 0.5;
  const cy = S * 0.55;
  const R = S * 0.31;
  const at = (r, deg) => ({ x: cx + Math.cos(deg * RAD) * R * r, y: cy + Math.sin(deg * RAD) * R * r });

  // the lawn inside the fence
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fillStyle = '#20402a';
  g.fill();
  g.strokeStyle = '#7df0c6';
  g.lineWidth = S * 0.008;
  g.stroke();
  // the ring road, and the four spokes
  g.beginPath();
  g.arc(cx, cy, R * (THEME_RING / THEME_FENCE_R), 0, Math.PI * 2);
  g.strokeStyle = '#d9b98c';
  g.lineWidth = S * 0.022;
  g.stroke();
  g.strokeStyle = '#d9b98c';
  g.lineWidth = S * 0.014;
  for (const deg of [0, 90, 180, 270]) {
    const a = deg * RAD;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * R * 0.12, cy + Math.sin(a) * R * 0.12);
    g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    g.stroke();
  }
  // the fountain at the hub
  g.beginPath();
  g.arc(cx, cy, R * 0.06, 0, Math.PI * 2);
  g.fillStyle = '#7df0c6';
  g.fill();

  // the four lands, painted as wedges of one circle
  const wedge = (from, to, colour) => {
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, R * 0.96, from * RAD, to * RAD);
    g.closePath();
    g.fillStyle = colour;
    g.globalAlpha = 0.22;
    g.fill();
    g.globalAlpha = 1;
  };
  wedge(150, 215, '#f0d8b8'); // the gate and the castle
  wedge(335, 45, '#ff4d8d'); // the midway
  wedge(45, 145, '#2fb9c6'); // the rides
  wedge(225, 295, '#7c4bd0'); // haunted hollow
  // the outer lands, painted over the lawn they stand on, so the board shows a
  // park with a land in every quarter and not a hub with empty grass round it
  wedge(188, 220, '#d9a24a'); // frontierland
  wedge(308, 344, '#6fc4ff'); // moon port
  wedge(2, 24, '#ff6b4a'); // the big top
  wedge(266, 308, '#4fa860'); // adventureland, on the inner lawn

  // the landmarks: the gate, the castle, the wheel, the manor, the midway lane
  const gate = at(1, 180);
  g.fillStyle = '#ff4d8d';
  g.fillRect(gate.x - S * 0.018, gate.y - S * 0.018, S * 0.036, S * 0.036);

  const castle = at(0, 0);
  g.fillStyle = '#f0d8b8';
  g.fillRect(castle.x - S * 0.03, castle.y - S * 0.03, S * 0.06, S * 0.06);

  const wheel = at(0.74, 90);
  g.beginPath();
  g.arc(wheel.x, wheel.y, S * 0.032, 0, Math.PI * 2);
  g.strokeStyle = '#ffd27a';
  g.lineWidth = S * 0.012;
  g.stroke();

  const manor = at(Math.hypot(MANOR.x - THEME_HUB.x, MANOR.z - THEME_HUB.z) / THEME_FENCE_R, (Math.atan2(MANOR.z - THEME_HUB.z, MANOR.x - THEME_HUB.x) * 180 / Math.PI + 360) % 360);
  g.fillStyle = '#c9a8ff';
  g.fillRect(manor.x - S * 0.018, manor.y - S * 0.018, S * 0.036, S * 0.036);

  const lane = at(0.86, 0);
  g.strokeStyle = '#ff9ac4';
  g.lineWidth = S * 0.02;
  g.beginPath();
  g.moveTo(cx + R * 0.1, cy);
  g.lineTo(lane.x, lane.y);
  g.stroke();

  // the two new landmarks: the gold mine and the moon rocket
  const mine = at(0.81, 196);
  g.fillStyle = '#ffd27a';
  g.beginPath();
  g.moveTo(mine.x, mine.y - S * 0.026);
  g.lineTo(mine.x + S * 0.024, mine.y + S * 0.018);
  g.lineTo(mine.x - S * 0.024, mine.y + S * 0.018);
  g.closePath();
  g.fill();

  const rocket = at(0.79, 318);
  g.fillStyle = '#6fc4ff';
  g.fillRect(rocket.x - S * 0.011, rocket.y - S * 0.03, S * 0.022, S * 0.06);

  const top = at(0.79, 13);
  g.beginPath();
  g.arc(top.x, top.y, S * 0.022, 0, Math.PI * 2);
  g.strokeStyle = '#ff6b4a';
  g.lineWidth = S * 0.01;
  g.stroke();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffb02e';
  g.font = `900 ${Math.round(S * 0.082)}px system-ui, sans-serif`;
  g.fillText('OUCH PARK', cx, S * 0.13);
  g.fillStyle = '#cfe3ff';
  g.font = `800 ${Math.round(S * 0.032)}px system-ui, sans-serif`;
  g.fillText('YOU ARE HERE', cx, S * 0.2);
  g.fillStyle = '#8fb6ff';
  g.font = `700 ${Math.round(S * 0.026)}px system-ui, sans-serif`;
  g.fillText('CASTLE', castle.x, castle.y + S * 0.055);
  g.fillText('BIG WHEEL', wheel.x, wheel.y - S * 0.055);
  g.fillText('MIDWAY', lane.x, lane.y + S * 0.05);
  g.fillText('HAUNTED', manor.x, manor.y + S * 0.05);
  g.fillText('GATE', gate.x + S * 0.06, gate.y + S * 0.05);
  g.fillText('FRONTIER', mine.x - S * 0.02, mine.y + S * 0.06);
  g.fillText('MOON PORT', rocket.x, rocket.y + S * 0.07);
  g.fillText('BIG TOP', top.x + S * 0.005, top.y + S * 0.052);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The map board itself: two posts, a lit face and a lamp over it. */
function buildParkMap(root) {
  const C = THEME_COLORS;
  const g = new THREE.Group();
  g.position.set(THEME_HUB.x - 18, 0, -10.5);
  // the face looks west, down the boulevard every shot arrives along
  g.rotation.y = -Math.PI / 2;
  for (const sx of [-1, 1]) g.add(boxMesh(0.22, 2.5, 0.22, C.fence, sx * 1.5, 1.25, 0));
  g.add(boxMesh(3.7, 2.7, 0.18, C.fence, 0, 1.9, 0));
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 2.4),
    new THREE.MeshBasicMaterial({ map: parkMapTexture() }),
  );
  board.position.set(0, 1.9, 0.13);
  g.add(board);
  g.add(boxMesh(0.1, 0.5, 0.1, C.fence, 0, 3.15, 0.3, { shadow: false }));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: C.bulb }));
  lamp.position.set(0, 3.42, 0.3);
  g.add(lamp);
  root.add(g);
}

/** A land's gate: two posts, a lit board and a line of bulbs over the way in. */
function zoneGate(root, x, z, rotY, text, tint, span = 11.5) {
  const C = THEME_COLORS;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  for (const sx of [-1, 1]) {
    g.add(boxMesh(0.6, 6.2, 0.6, C.stone, sx * span / 2, 3.1, 0));
    g.add(coneMesh(0.75, 1.5, C.roof, sx * span / 2, 6.9, 0, 8));
  }
  g.add(boxMesh(span + 1.2, 0.35, 0.5, C.stoneShade, 0, 6.25, 0, { shadow: false }));
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(span * 0.84, 1.6),
    new THREE.MeshBasicMaterial({ map: boardTexture(text, { bg: '#1b1226', fg: '#ffd75e' }), transparent: true }),
  );
  board.position.set(0, 5.1, 0.28);
  g.add(board);
  for (let i = 0; i < 7; i += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshBasicMaterial({ color: tint }));
    bulb.position.set(-span * 0.42 + (i * span * 0.84) / 6, 6.7, 0);
    g.add(bulb);
  }
  root.add(g);
}

/**
 * HAUNTED HOLLOW: the manor's own plot on the south-west lawn. The house stands
 * just off the ring road with its porch turned to face the sling, so the hollow
 * is laid out in the house's own frame and turns with it: a low iron fence round
 * the side and back lawns, open on the road side where the HAUNTED HOLLOW gate
 * stands at the mouth of a pale stone walk to the porch, a graveyard of leaning
 * stones round the walls, bare trees, violet lanterns down the walk, pumpkins at
 * the top step and a low fog that sits in the grass. The player walks in under
 * the arch and is flung out of the chimney.
 */
function buildHauntedHollow(root) {
  const g = new THREE.Group();
  g.position.set(MANOR.x, 0, MANOR.z);
  g.rotation.y = MANOR.yaw;

  // The plot's iron fence: an arc round the side and back lawns at 17.5 m, with
  // its one gap on the road side. The gap covers every degree of the circle the
  // ring road comes near, plus the mouth of the walk, so no post stands in the
  // road or in the path. Posts every 12 degrees, staggered half a step so a
  // post lands on each side of the gap.
  const fenceR = 17.5;
  const gapFrom = 60 * RAD;
  const gapTo = 174 * RAD;
  const gapOpen = (a) => {
    const ang = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return ang > gapFrom && ang < gapTo;
  };
  const fencePosts = 30;
  for (let i = 0; i < fencePosts; i += 1) {
    const a = ((i + 0.5) / fencePosts) * Math.PI * 2;
    const next = ((i + 1.5) / fencePosts) * Math.PI * 2;
    const fx = Math.cos(a) * fenceR;
    const fz = Math.sin(a) * fenceR;
    if (!gapOpen(a)) {
      g.add(boxMesh(0.12, 1.7, 0.12, 0x2a2532, fx, 0.85, fz, { shadow: false }));
      g.add(boxMesh(0.1, 0.12, 0.55, 0x2a2532, fx, 1.5, fz, { shadow: false }));
    }
    if (!gapOpen(a) && !gapOpen(next)) {
      const nx = Math.cos(next) * fenceR;
      const nz = Math.sin(next) * fenceR;
      const mid = { x: (fx + nx) / 2, z: (fz + nz) / 2 };
      const len = Math.hypot(nx - fx, nz - fz);
      const rail = boxMesh(len, 0.1, 0.1, 0x2a2532, mid.x, 1.1, mid.z, { shadow: false });
      rail.rotation.y = -Math.atan2(nz - fz, nx - fx);
      g.add(rail);
    }
  }

  // The clear path: a pale stone walk from the HAUNTED HOLLOW gate on the ring
  // road to the porch steps, bending past the graves. The slabs and the amber
  // porch spill make the entrance obvious from the road and from the sling.
  const pathPts = [
    [-18.6, 4.4], [-16.8, 4.2], [-15.0, 3.3],
    [-13.4, 2.0], [-12.1, 0.9], [-10.9, 0.1],
  ].map(([lx, lz]) => ({ x: lx, z: lz }));
  const pathSegs = [];
  let pathLen = 0;
  for (let i = 0; i < pathPts.length - 1; i += 1) {
    const a = pathPts[i];
    const b = pathPts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    pathSegs.push({ a, b, len, start: pathLen, ang: Math.atan2(b.z - a.z, b.x - a.x) });
    pathLen += len;
  }
  const pathAt = (d) => {
    const dist = Math.max(0, Math.min(pathLen, d));
    for (const seg of pathSegs) {
      if (dist <= seg.start + seg.len || seg === pathSegs[pathSegs.length - 1]) {
        const u = seg.len > 0 ? Math.max(0, Math.min(1, (dist - seg.start) / seg.len)) : 0;
        return { x: seg.a.x + (seg.b.x - seg.a.x) * u, z: seg.a.z + (seg.b.z - seg.a.z) * u, ang: seg.ang };
      }
    }
    return { ...pathPts[0], ang: 0 };
  };
  const slabs = Math.floor(pathLen / 0.82);
  for (let i = 0; i < slabs; i += 1) {
    const at = pathAt((i + 0.5) * (pathLen / slabs));
    const tone = i % 3 === 0 ? 0x807983 : i % 3 === 1 ? 0x6e6874 : 0x77717c;
    g.add(boxMesh(0.78, 0.07, 2.2, tone, at.x, 0.04, at.z, { rotY: -at.ang, shadow: false }));
  }
  // edge stones keep the walk readable as a made path, not a patch of colour
  for (let d = 1.2; d < pathLen - 1; d += 1.65) {
    const at = pathAt(d);
    const nx = Math.sin(at.ang);
    const nz = -Math.cos(at.ang);
    for (const side of [-1, 1]) {
      g.add(boxMesh(0.22, 0.12, 0.55, 0x5a5360, at.x + nx * 1.16 * side, 0.06, at.z + nz * 1.16 * side, { rotY: -at.ang, shadow: false }));
    }
  }

  // the grave stones: rows round the walls and two beside the walk, each leaning
  // its own way, names worn off
  const stones = [
    [-11.0, -3.8, 0.1], [-11.2, -5.6, -0.16], [-10.8, -7.4, 0.22], [-11.0, -9.2, -0.08],
    [-8.6, -4.2, 0.14], [-8.7, -6.2, -0.2], [-8.5, -8.2, 0.06], [-8.8, -10.2, -0.12],
    [-5.6, 7.5, 0.18], [-3.4, 8.2, -0.1], [-1.2, 7.8, 0.12], [1.0, 8.6, -0.18], [3.2, 8.2, 0.1],
    [-4.2, -7.6, 0.16], [-1.8, -8.3, -0.12], [0.8, -7.8, 0.2], [3.4, -8.5, -0.1],
    [9.9, -4.8, 0.12], [10.4, -2.2, -0.16], [10.0, 2.4, 0.1], [9.6, 5.2, -0.14],
    [-11.3, 5.4, 0.12], [-12.4, 6.2, -0.16],
  ];
  for (const [dx, dz, lean] of stones) {
    const h = 1.1 + ((Math.abs(dx * 3) + Math.abs(dz * 2)) % 5) * 0.14;
    const stone = boxMesh(0.9, h, 0.26, 0x8d8f96, dx, h / 2, dz);
    stone.rotation.z = lean;
    stone.rotation.y = lean * 0.6;
    g.add(stone);
    g.add(boxMesh(0.76, 0.1, 0.3, 0x6f7178, dx, h + 0.02, dz, { shadow: false }));
  }

  // bare trees: a trunk and four crooked branches, no leaves
  for (const [dx, dz] of [[-13.2, -9.6], [5.4, -13.4], [12.2, 8.2], [11.4, -9.4], [-2.2, 11.0], [-14.6, -4.6]]) {
    g.add(cylMesh(0.34, 5.2, 0x2c241f, dx, 2.6, dz, 6));
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + 0.5;
      const br = boxMesh(0.14, 2.6, 0.14, 0x2c241f, dx + Math.cos(a) * 0.9, 5.1 + (i % 2) * 0.7, dz + Math.sin(a) * 0.9, { shadow: false });
      br.rotation.z = Math.cos(a) * 0.7;
      br.rotation.x = Math.sin(a) * 0.7;
      g.add(br);
    }
  }

  // violet lanterns alternate down both sides of the walk; pumpkins flank the
  // top step, clear of the doorway lane itself
  const lampAt = (d, side) => {
    const at = pathAt(d);
    const nx = Math.sin(at.ang);
    const nz = -Math.cos(at.ang);
    return { x: at.x + nx * 1.78 * side, z: at.z + nz * 1.78 * side };
  };
  for (let i = 0; i < 5; i += 1) {
    const lp = lampAt(1.5 + i * ((pathLen - 3.0) / 4), i % 2 ? 1 : -1);
    g.add(cylMesh(0.1, 2.4, 0x241d2a, lp.x, 1.2, lp.z, 6));
    g.add(boxMesh(0.42, 0.08, 0.42, 0x2a2532, lp.x, 2.5, lp.z, { shadow: false }));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xc9a8ff }));
    lamp.position.set(lp.x, 2.72, lp.z);
    g.add(lamp);
  }
  for (const [px, pz] of [[-9.3, -3.4], [-9.3, 3.4]]) {
    const pumpkin = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), mat(0xd9822b));
    pumpkin.position.set(px, 0.42, pz);
    pumpkin.scale.y = 0.8;
    g.add(pumpkin);
    g.add(cylMesh(0.06, 0.3, 0x3f6b2a, px, 0.86, pz, 5));
  }

  // restrained ground fog: three thin sheets just off the grass, kept low and
  // drifting slowly so the walk, graves and house stay readable through them
  const fogs = [];
  for (const [dx, dz, w, d, y, op, phase] of [
    [-3, -2, 27, 18, 0.3, 0.05, 0.0],
    [-5, 4, 17, 11, 0.34, 0.055, 1.7],
    [6, 3, 15, 11, 0.28, 0.045, 3.1],
  ]) {
    const fogMat = new THREE.MeshBasicMaterial({
      color: 0x8f8fb8, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide,
    });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, d), fogMat);
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(dx, y, dz);
    g.add(sheet);
    fogs.push({ mesh: sheet, baseX: dx, baseZ: dz, y, opacity: op, phase });
  }
  root.add(g);

  // the gate into the hollow: on the road edge at the mouth of the walk, its
  // board turned to face the road and the park
  const gate = polar(67.6, 248.5);
  zoneGate(root, gate.x, gate.z, Math.atan2(THEME_HUB.x - gate.x, THEME_HUB.z - gate.z), 'HAUNTED HOLLOW', 0xc9a8ff, 8);
  return (dt, t) => {
    for (const f of fogs) {
      f.mesh.position.x = f.baseX + Math.sin(t * 0.17 + f.phase) * 0.7;
      f.mesh.position.z = f.baseZ + Math.cos(t * 0.13 + f.phase) * 0.45;
      f.mesh.material.opacity = f.opacity * (0.86 + 0.14 * Math.sin(t * 0.42 + f.phase));
    }
  };
}

/** The ride district's gate, its map board and the picnic lawn by the wheel. */
function buildRideDistrictGate(root) {
  zoneGate(root, 80, 20, Math.PI, 'RIDE DISTRICT', 0xffd75e, 13);
  zoneGate(root, 92, 0, Math.PI / 2, 'THE MIDWAY', 0xff9ac4, 12);
}

/** Two ticket booths and the entrance arch, west of the boulevard. */
function buildEntrance(root) {
  const C = THEME_COLORS;
  const arch = new THREE.Group();
  arch.position.set(ARCH.x, 0, 0);
  for (const sz of [-1, 1]) {
    arch.add(boxMesh(1.8, ARCH.height, 1.8, C.stone, 0, ARCH.height / 2, sz * ARCH.span));
    arch.add(cylMesh(1.15, 10.2, C.stone, 0, 5.1, sz * ARCH.span, 10));
    arch.add(coneMesh(1.4, 3.4, C.roof, 0, 11.8, sz * ARCH.span, 10));
  }
  arch.add(boxMesh(2.2, 1.4, ARCH.span * 2 + 3.6, C.stone, 0, ARCH.height + 0.2, 0));
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(ARCH.span * 1.4, 1.5),
    new THREE.MeshBasicMaterial({ map: signTexture('OUCH PARK', C.tentA), transparent: true }),
  );
  banner.rotation.y = -Math.PI / 2;
  banner.position.set(-1.15, ARCH.height + 0.2, 0);
  arch.add(banner);
  root.add(arch);

  // the ticket booths, either side of the way in, windows toward the lane
  for (const sz of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(ARCH.x + 10, 0, sz * 11.5);
    g.rotation.y = sz > 0 ? 0 : Math.PI;
    g.add(boxMesh(4.0, 2.8, 3.2, C.stall, 0, 1.4, 0));
    g.add(boxMesh(4.4, 0.4, 3.6, C.roof, 0, 3.0, 0, { shadow: false }));
    g.add(boxMesh(1.6, 0.9, 0.12, 0x1b2530, 0, 1.75, -1.65, { shadow: false }));
    root.add(g);
  }
}

/** A vertical-striped skin for the balloons, drawn once and shared. */
function balloonTexture() {
  const w = 128;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const bands = [THEME_COLORS.tentA, THEME_COLORS.gold, THEME_COLORS.tentB, THEME_COLORS.tentD];
  const bandW = w / 16;
  for (let i = 0; i < 16; i += 1) {
    g.fillStyle = `#${bands[i % bands.length].toString(16).padStart(6, '0')}`;
    g.fillRect(Math.round(i * bandW), 0, Math.ceil(bandW), h);
  }
  // a soft top-to-bottom shade, so the balloon is a shape and not a circle of paint
  const shade = g.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(255,255,255,0.45)');
  shade.addColorStop(0.55, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.3)');
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  // a canvas is drawn in sRGB, and a texture that says so keeps its colour
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A board with a ride's name on it, on two posts, with bulbs over it. The board
 * prints both ways, so a rider walking past knows the ride from either side.
 */
function rideSign(root, pos, rotY, text, tint = 0xffd75e) {
  const C = THEME_COLORS;
  const g = new THREE.Group();
  g.position.set(pos.x, 0, pos.z);
  g.rotation.y = rotY;
  for (const sx of [-1.7, 1.7]) {
    g.add(boxMesh(0.16, 3.5, 0.16, C.fence, sx, 1.75, 0, { shadow: false }));
    g.add(boxMesh(0.42, 0.16, 0.42, C.stoneShade, sx, 0.08, 0, { shadow: false }));
  }
  const map = boardTexture(text, { bg: '#241d2a', fg: '#ffd75e' });
  for (const flip of [0, Math.PI]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.0), new THREE.MeshBasicMaterial({ map }));
    board.rotation.y = flip;
    board.position.set(0, 3.4, flip ? 0.07 : -0.07);
    g.add(board);
  }
  for (let i = 0; i < 8; i += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), new THREE.MeshBasicMaterial({ color: tint }));
    bulb.position.set(-1.75 + i * 0.5, 3.98, -0.09);
    g.add(bulb);
  }
  root.add(g);
}

/** A rider on a seat: hips, chest, head, arms and legs. Small figures on the
 *  rides are what make a swing look like a swing and not a row of planks. */
function rider(parent, x, y, z, rotY, coat, pants = 0x2f343c) {
  const f = new THREE.Group();
  f.position.set(x, y, z);
  f.rotation.y = rotY;
  f.add(boxMesh(0.34, 0.3, 0.26, pants, 0, 0, 0, { shadow: false }));
  f.add(boxMesh(0.42, 0.5, 0.26, coat, 0, 0.36, 0, { shadow: false }));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mat(0xe8b98f));
  head.position.y = 0.72;
  f.add(head);
  for (const sx of [-0.3, 0.3]) f.add(boxMesh(0.12, 0.44, 0.12, coat, sx, 0.34, 0.06, { shadow: false }));
  for (const sx of [-0.12, 0.12]) f.add(boxMesh(0.15, 0.42, 0.15, pants, sx, -0.3, 0.2, { shadow: false }));
  // the parts go into the parent flat, with the rider's own turn baked in. A
  // merge that bakes local matrices then puts every limb where it is drawn; a
  // nested group would be collapsed onto the parent's own origin instead.
  f.updateMatrix();
  for (const part of f.children.slice()) {
    part.applyMatrix4(f.matrix);
    parent.add(part);
  }
  return f;
}

/** A low fence round a ride: posts on a circle, two rails between them and a gap
 *  left open where the queue walks in. */
function rideFence(root, centre, radius, gapDeg = 40) {
  const C = THEME_COLORS;
  const n = 20;
  const hubDeg = (Math.atan2(THEME_HUB.z - centre.z, THEME_HUB.x - centre.x) / RAD + 360) % 360;
  const posts = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * 360;
    const off = Math.abs(((a - hubDeg + 540) % 360) - 180);
    if (off < gapDeg / 2) {
      posts.push(null); // the way in, in front of the hub
      continue;
    }
    const x = centre.x + Math.cos(a * RAD) * radius;
    const z = centre.z + Math.sin(a * RAD) * radius;
    root.add(boxMesh(0.14, 1.05, 0.14, C.fence, x, 0.52, z, { shadow: false }));
    posts.push({ x, z });
  }
  for (let i = 0; i < n; i += 1) {
    const a = posts[i];
    const b = posts[(i + 1) % n];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    for (const y of [0.5, 0.92]) {
      const rail = boxMesh(len, 0.07, 0.07, C.fence, (a.x + b.x) / 2, y, (a.z + b.z) / 2, { shadow: false });
      rail.rotation.y = -Math.atan2(dz, dx);
      root.add(rail);
    }
  }
}

/** The carousel's roof: hard red, cream, blue and gold stripes, drawn once.
 *  The balloon skin is paler than this, and a pale roof under a bright sky
 *  loses its stripes from any distance. */
function canopyTexture() {
  const w = 256;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const bands = ['#9c1b2c', '#e6dcc2', '#12457f', '#c08a1c'];
  const bandW = w / 12;
  for (let i = 0; i < 12; i += 1) {
    g.fillStyle = bands[i % bands.length];
    g.fillRect(Math.round(i * bandW), 0, Math.ceil(bandW), h);
  }
  const shade = g.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(255,255,255,0.16)');
  shade.addColorStop(1, 'rgba(0,0,0,0.14)');
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * The three tall rides. Every moving part is a group whose rotation or height is
 * written from one update function, so nothing here needs the physics step and
 * the whole set costs three transform writes a frame.
 */
function buildRides(root) {
  const C = THEME_COLORS;
  const updates = [];

  // ---- the swing tower: a tall mast, a crown of lights, and seats on chains
  {
    const g = new THREE.Group();
    g.position.set(RIDES.flyer.x, 0, RIDES.flyer.z);
    g.add(boxMesh(5.0, 0.5, 5.0, C.steelDark, 0, 0.25, 0, { shadow: false }));
    g.add(cylMesh(1.05, 33, 0x9fa9b5, 0, 17, 0, 12));
    // the crown, with a ring of bulbs
    g.add(cylMesh(1.7, 1.8, C.steelDark, 0, 33.6, 0, 12));
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
      bulb.position.set(Math.cos(a) * 2.0, 34.4, Math.sin(a) * 2.0);
      g.add(bulb);
    }
    const rotor = new THREE.Group();
    rotor.position.y = 31.8;
    g.add(rotor);
    const arms = 10;
    for (let i = 0; i < arms; i += 1) {
      const a = (i / arms) * Math.PI * 2;
      const arm = boxMesh(8.6, 0.18, 0.18, C.steel, Math.cos(a) * 4.3, 0, Math.sin(a) * 4.3, { shadow: false });
      arm.rotation.y = -a;
      rotor.add(arm);
      const sx = Math.cos(a) * 8.0;
      const sz = Math.sin(a) * 8.0;
      // two chains and a hanging seat, one pair per arm
      rotor.add(boxMesh(0.07, 6.4, 0.07, C.steelDark, sx, -3.2, sz - 0.22, { shadow: false }));
      rotor.add(boxMesh(0.07, 6.4, 0.07, C.steelDark, sx, -3.2, sz + 0.22, { shadow: false }));
      rotor.add(boxMesh(1.0, 0.16, 0.9, C.tentA, sx, -6.5, sz, { shadow: false }));
      rotor.add(boxMesh(1.0, 0.75, 0.12, C.tentA, sx, -6.1, sz + 0.4, { shadow: false }));
      // a rider in every other seat, feet over the edge
      if (i % 2 === 0) rider(rotor, sx, -6.4, sz, -a, i % 4 ? 0x2fb9c6 : 0xe0457e);
    }
    // the operator's kiosk and the queue rail at the foot of the mast
    g.add(boxMesh(2.2, 2.2, 2.0, 0xf2e6d2, 3.4, 1.1, 2.4));
    g.add(boxMesh(2.4, 0.24, 2.2, C.tentA, 3.4, 2.3, 2.4, { shadow: false }));
    g.add(boxMesh(1.4, 0.8, 0.1, 0x1b2530, 3.4, 1.55, 1.38, { shadow: false }));
    for (let i = 0; i < 5; i += 1) {
      g.add(boxMesh(0.1, 1.0, 0.1, C.fence, -3.2, 0.5, 1.2 + i * 1.1, { shadow: false }));
      g.add(boxMesh(0.1, 1.0, 0.1, C.fence, 1.6, 0.5, 1.2 + i * 1.1, { shadow: false }));
    }
    root.add(g);
    rideFence(root, RIDES.flyer, 10.5, 46);
    rideSign(root, polar(72, 135), faceHub(135), 'SWING TOWER', 0x7ad7e6);
    updates.push((dt) => { rotor.rotation.y += dt * 0.5; });
  }

  // ---- the balloon ride: pink column, six striped balloons on wicker baskets
  {
    const g = new THREE.Group();
    g.position.set(RIDES.balloons.x, 0, RIDES.balloons.z);
    g.add(boxMesh(5.2, 0.4, 5.2, 0xd9cbb4, 0, 0.2, 0, { shadow: false }));
    g.add(cylMesh(1.5, 11, 0xe05a8f, 0, 5.5, 0, 14));
    g.add(cylMesh(1.7, 0.8, 0xf2a3c4, 0, 11.2, 0, 14));
    const skin = balloonTexture();
    const skinMat = new THREE.MeshLambertMaterial({ map: skin });
    const rotor = new THREE.Group();
    rotor.position.y = 9.4;
    g.add(rotor);
    const gondolas = [];
    for (let i = 0; i < 6; i += 1) {
      const arm = new THREE.Group();
      arm.rotation.y = (i / 6) * Math.PI * 2;
      rotor.add(arm);
      arm.add(boxMesh(5.0, 0.16, 0.16, 0x3f6fb5, 2.5, 0, 0, { shadow: false }));
      const gond = new THREE.Group();
      gond.position.x = 4.6;
      arm.add(gond);
      const balloon = new THREE.Mesh(new THREE.SphereGeometry(2.1, 18, 14), skinMat);
      balloon.position.y = 3.5;
      balloon.castShadow = true;
      gond.add(balloon);
      gond.add(boxMesh(2.0, 1.25, 1.8, 0xd8b06a, 0, -0.75, 0));
      for (const sx of [-0.7, 0.7]) {
        for (const sz of [-0.6, 0.6]) {
          gond.add(boxMesh(0.06, 1.5, 0.06, 0x8b939c, sx, 0.75, sz, { shadow: false }));
        }
      }
      // a rim of bulbs under the basket, so the ride reads at dusk
      gond.add(boxMesh(2.05, 0.1, 1.85, C.bulb, 0, -1.4, 0, { shadow: false }));
      // two riders in each basket, hands on the rim
      rider(gond, -0.45, -0.32, 0, 0, i % 2 ? 0xff9ac4 : 0x2fb9c6);
      rider(gond, 0.45, -0.32, 0, 0, i % 3 ? 0xf0a41d : 0x7c4bd0);
      gondolas.push({ gond, phase: i * 0.9, y: 0 });
    }
    // boarding deck and steps, so the ride has a way in
    g.add(boxMesh(4.0, 0.3, 4.0, C.pavingWarm, 0, 0.15, 7.6, { shadow: false }));
    for (let i = 0; i < 3; i += 1) {
      g.add(boxMesh(2.6, 0.16, 0.6, C.stoneShade, 0, 0.08 + i * 0.1, 9.8 + i * 0.6, { shadow: false }));
    }
    root.add(g);
    rideFence(root, RIDES.balloons, 9.0, 44);
    rideSign(root, polar(73, 225), faceHub(225), 'BALLOON RIDE', 0xff9ac4);
    updates.push((dt, t) => {
      rotor.rotation.y += dt * 0.32;
      for (const item of gondolas) {
        item.gond.position.y = Math.sin(t * 1.5 + item.phase) * 0.5;
      }
    });
  }

  // ---- the windmill: a wooden tower, turning blades, swings underneath
  {
    const g = new THREE.Group();
    g.position.set(RIDES.mill.x, 0, RIDES.mill.z);
    g.add(boxMesh(4.6, 0.5, 4.6, 0x5a4632, 0, 0.25, 0, { shadow: false }));
    g.add(cylMesh(1.45, 17, 0x7a5a3c, 0, 8.5, 0, 12));
    g.add(cylMesh(1.55, 0.9, 0x5a4632, 0, 17.2, 0, 12));
    // the mill head and its eight sails
    const head = new THREE.Group();
    head.position.set(0, 15.4, -1.5);
    g.add(head);
    head.add(cylMesh(0.7, 1.2, 0x3f3226, 0, 0, 0, 10, { rotX: Math.PI / 2 }));
    const sails = new THREE.Group();
    head.add(sails);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const blade = boxMesh(0.32, 4.6, 0.08, 0xe4d8c2, Math.cos(a) * 2.5, Math.sin(a) * 2.5, 0, { shadow: false });
      blade.rotation.z = a;
      sails.add(blade);
    }
    // the swing rotor and its wooden benches
    const rotor = new THREE.Group();
    rotor.position.y = 8.2;
    g.add(rotor);
    for (let i = 0; i < 4; i += 1) {
      const arm = new THREE.Group();
      arm.rotation.y = (i / 4) * Math.PI * 2;
      rotor.add(arm);
      arm.add(boxMesh(4.2, 0.16, 0.16, 0x5a4632, 2.1, 0, 0, { shadow: false }));
      arm.add(boxMesh(0.06, 3.2, 0.06, 0x3f3226, 3.8, -1.6, -0.4, { shadow: false }));
      arm.add(boxMesh(0.06, 3.2, 0.06, 0x3f3226, 3.8, -1.6, 0.4, { shadow: false }));
      arm.add(boxMesh(1.9, 0.18, 0.85, 0x8a5f34, 3.8, -3.25, 0, { shadow: false }));
      arm.add(boxMesh(1.9, 0.7, 0.14, 0x8a5f34, 3.8, -2.95, 0.45, { shadow: false }));
      // two riders on each wooden bench
      rider(arm, 3.4, -3.1, 0, Math.PI, i % 2 ? 0x3fb05f : 0xe0457e);
      rider(arm, 4.2, -3.1, 0, Math.PI, i % 2 ? 0xf0a41d : 0x2fb9c6);
    }
    // the mill's old stone base and a ticket hut beside it
    g.add(cylMesh(2.4, 0.6, C.stoneShade, 0, 0.3, 0, 12));
    g.add(boxMesh(2.0, 2.0, 1.8, 0xf2e6d2, 3.6, 1.0, 2.2));
    g.add(boxMesh(2.2, 0.22, 2.0, C.tentB, 3.6, 2.1, 2.2, { shadow: false }));
    root.add(g);
    rideFence(root, RIDES.mill, 9.2, 46);
    rideSign(root, polar(73, 45), faceHub(45), 'WHIRLING SWINGS', 0xffd75e);
    updates.push((dt) => {
      sails.rotation.z -= dt * 1.15;
      rotor.rotation.y += dt * 0.34;
    });
  }

  return updates;
}

/** Planters and benches round both edges of the ring road, so the walk round the
 *  park is furnished and not a bare slab. */
/**
 * Where the boulevard's own lamps stand: both sides of every spoke, clear of the
 * ring road. One table, so the posts and the pools of light under them agree.
 */
function spokeLampSpots() {
  const out = [];
  for (const deg of [0, 90, 180, 270]) {
    const a = deg * RAD;
    for (const r of [26, 44, 74, 92]) {
      for (const side of [-1, 1]) {
        const p = polar(r, deg);
        const x = p.x - Math.sin(a) * side * (ROAD_HALF + 1.2);
        const z = p.z + Math.cos(a) * side * (ROAD_HALF + 1.2);
        // never under the big wheel: a post there would stand in the ride, not
        // beside the path. The castle is clear of every lamp spot.
        if (Math.hypot(x - 80, z - 84) < 20) continue;
        out.push({ x, z });
      }
    }
  }
  return out;
}

/** The boulevard's lamp posts, the same post the ring road uses. */
function buildSpokeLamps(root) {
  const C = THEME_COLORS;
  for (const p of spokeLampSpots()) {
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.add(cylMesh(0.13, 5.4, C.fence, 0, 2.7, 0, 8));
    g.add(boxMesh(0.5, 0.16, 0.5, C.fence, 0, 5.35, 0, { shadow: false }));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.y = 5.5;
    g.add(bulb);
    root.add(g);
  }
}

/**
 * A pale kerb down each edge of every spoke, matching the ring road's own. The
 * paths were bare planes before: the kerb gives the boulevard an edge to read
 * at night, and it is dressing only, so no collider and no gameplay change.
 */
function buildSpokeKerbs(root) {
  const kerbMat = mat(0xd9b98c);
  for (const deg of [0, 90, 180, 270]) {
    const g = new THREE.Group();
    g.position.set(THEME_HUB.x, 0.035, THEME_HUB.z);
    g.rotation.y = -deg * RAD;
    for (const [r0, r1] of [[30, THEME_RING - ROAD_HALF], [THEME_RING + ROAD_HALF, 98]]) {
      for (const side of [-1, 1]) {
        const kerb = new THREE.Mesh(new THREE.BoxGeometry(r1 - r0, 0.06, 0.3), kerbMat);
        kerb.position.set((r0 + r1) / 2, 0, side * (ROAD_HALF - 0.15));
        kerb.receiveShadow = true;
        g.add(kerb);
      }
    }
    root.add(g);
  }
}

function buildRoadside(root) {
  const C = THEME_COLORS;
  const COUNT = 16;
  for (let i = 0; i < COUNT; i += 1) {
    const deg = (i / COUNT) * 360 + 5;
    const p = polar(THEME_RING + ROAD_HALF + 1.7, deg);
    const planter = new THREE.Group();
    planter.position.set(p.x, 0, p.z);
    planter.rotation.y = -deg * RAD - Math.PI / 2;
    planter.add(boxMesh(1.7, 0.5, 1.1, 0x8f8577, 0, 0.25, 0));
    planter.add(boxMesh(1.6, 0.16, 1.0, C.grass, 0, 0.52, 0, { shadow: false }));
    for (let k = 0; k < 3; k += 1) {
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 6, 5),
        new THREE.MeshBasicMaterial({ color: k % 2 ? 0xef4f8a : 0xffd24a }),
      );
      flower.position.set(-0.5 + k * 0.5, 0.66, 0);
      planter.add(flower);
    }
    root.add(planter);

    const bDeg = deg + 180 / COUNT;
    const b = polar(THEME_RING - ROAD_HALF - 1.7, bDeg);
    const bench = new THREE.Group();
    bench.position.set(b.x, 0, b.z);
    bench.rotation.y = faceHub(bDeg);
    bench.add(boxMesh(2.0, 0.12, 0.6, 0x8a5f34, 0, 0.55, 0));
    bench.add(boxMesh(2.0, 0.5, 0.1, 0x8a5f34, 0, 0.85, -0.25));
    for (const sx of [-0.8, 0.8]) {
      bench.add(boxMesh(0.12, 0.55, 0.5, 0x3f3226, sx, 0.28, 0, { shadow: false }));
    }
    root.add(bench);
  }
}

/** The approach from the gate to the ring road: a lamp on each side, planters
 *  and benches between them, and a low hedge along the edge. The sling sits in
 *  this apron, so without it the first thing a player sees is empty paving. */
function buildApproach(root) {
  const C = THEME_COLORS;
  const X0 = ARCH.x + 2;
  const X1 = THEME_HUB.x - THEME_RING + ROAD_HALF + 0.5;
  const bays = 5;
  for (let i = 0; i <= bays; i += 1) {
    const x = X0 + ((X1 - X0) * i) / bays;
    for (const sz of [-1, 1]) {
      const z = sz * 10.5;
      const lamp = new THREE.Group();
      lamp.position.set(x, 0, z);
      lamp.add(cylMesh(0.12, 5.0, C.fence, 0, 2.5, 0, 8));
      lamp.add(boxMesh(0.46, 0.14, 0.46, C.fence, 0, 4.95, 0, { shadow: false }));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), new THREE.MeshBasicMaterial({ color: C.bulb }));
      bulb.position.y = 5.1;
      lamp.add(bulb);
      root.add(lamp);

      // planter and bench between this lamp and the next one
      if (i < bays) {
        const px = x + (X1 - X0) / bays / 2;
        const planter = new THREE.Group();
        planter.position.set(px, 0, sz * 13.4);
        planter.add(boxMesh(2.2, 0.5, 1.1, 0x8f8577, 0, 0.25, 0));
        planter.add(boxMesh(2.1, 0.16, 1.0, C.grass, 0, 0.52, 0, { shadow: false }));
        for (let k = 0; k < 4; k += 1) {
          const flower = new THREE.Mesh(
            new THREE.SphereGeometry(0.17, 6, 5),
            new THREE.MeshBasicMaterial({ color: k % 2 ? 0xef4f8a : 0xffd24a }),
          );
          flower.position.set(-0.75 + k * 0.5, 0.66, 0);
          planter.add(flower);
        }
        root.add(planter);

        const bench = new THREE.Group();
        bench.position.set(px, 0, sz * 8.9);
        bench.rotation.y = sz > 0 ? Math.PI : 0;
        bench.add(boxMesh(2.0, 0.12, 0.6, 0x8a5f34, 0, 0.55, 0));
        bench.add(boxMesh(2.0, 0.5, 0.1, 0x8a5f34, 0, 0.85, -0.25));
        for (const sx of [-0.8, 0.8]) {
          bench.add(boxMesh(0.12, 0.55, 0.5, 0x3f3226, sx, 0.28, 0, { shadow: false }));
        }
        root.add(bench);
      }
    }
  }

  // a low hedge down each side, closing the apron off from the paving round it
  for (const sz of [-1, 1]) {
    const len = X1 - X0;
    root.add(boxMesh(len, 0.95, 1.2, C.grass, (X0 + X1) / 2, 0.47, sz * 15.6));
  }

  // a flower bed across the middle of the apron, either side of the sling
  for (const sx of [-1, 1]) {
    const bed = new THREE.Group();
    bed.position.set(ARCH.x + 6.5, 0, sx * 6.2);
    bed.add(cylMesh(1.5, 0.4, 0x8f8577, 0, 0.2, 0, 12));
    bed.add(cylMesh(1.35, 0.16, C.grass, 0, 0.44, 0, 12));
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2;
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 6, 5),
        new THREE.MeshBasicMaterial({ color: k % 2 ? 0xef4f8a : 0xffd24a }),
      );
      flower.position.set(Math.cos(a) * 0.85, 0.6, Math.sin(a) * 0.85);
      bed.add(flower);
    }
    root.add(bed);
  }
}

/** The carousel pavilion from the first photograph: a striped roof on a red
 *  drum, wooden horses on brass poles, turning slowly. */
function buildCarousel(root) {
  const C = THEME_COLORS;
  const g = new THREE.Group();
  g.position.set(RIDES.carousel.x, 0, RIDES.carousel.z);

  g.add(cylMesh(8.0, 0.5, 0xd9cbb4, 0, 0.25, 0, 28));
  const spin = new THREE.Group();
  spin.position.y = 0.5;
  g.add(spin);
  spin.add(cylMesh(7.4, 0.45, 0x8a3d52, 0, 0.22, 0, 28));
  spin.add(cylMesh(1.5, 3.2, 0xf0d9a8, 0, 1.8, 0, 16));

  // horses: a body, a head and four legs, on a gold pole, spaced round the deck
  const horses = 10;
  for (let i = 0; i < horses; i += 1) {
    const a = (i / horses) * Math.PI * 2;
    const x = Math.cos(a) * 5.7;
    const z = Math.sin(a) * 5.7;
    spin.add(cylMesh(0.08, 4.2, C.gold, x, 2.4, z, 8));
    const horse = new THREE.Group();
    horse.position.set(x, 1.5, z);
    horse.rotation.y = -a + Math.PI / 2;
    const coat = i % 2 ? 0xf6f2e6 : 0xe7b3c4;
    horse.add(boxMesh(1.5, 0.55, 0.45, coat, 0, 0, 0));
    horse.add(boxMesh(0.42, 0.7, 0.3, coat, 0.72, 0.32, 0));
    horse.add(boxMesh(0.18, 0.55, 0.16, coat, 0.86, 0.72, 0));
    // ears, mane, saddle and tail: the small parts that say "horse"
    for (const hz of [-0.1, 0.1]) {
      horse.add(boxMesh(0.1, 0.2, 0.08, coat, 0.8, 1.03, hz, { shadow: false }));
    }
    horse.add(boxMesh(0.16, 0.52, 0.08, 0x3f3226, 0.62, 0.66, 0, { shadow: false }));
    horse.add(boxMesh(0.52, 0.16, 0.52, 0xd2452c, 0.06, 0.34, 0, { shadow: false }));
    horse.add(boxMesh(0.12, 0.62, 0.1, 0x3f3226, -0.78, 0.12, 0, { shadow: false }));
    for (const lx of [-0.5, 0.5]) {
      for (const lz of [-0.16, 0.16]) {
        horse.add(boxMesh(0.13, 0.9, 0.13, coat, lx, -0.6, lz, { shadow: false }));
      }
    }
    // a rider on every other horse, so the carousel reads as a ride in use
    if (i !== 3 && i !== 7) rider(spin, x, 1.78, z, -a + Math.PI / 2, i % 4 ? 0x7c4bd0 : 0x3fb05f);
    spin.add(horse);
  }

  // the canopy, striped from apex to rim, and its gold finial
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(8.6, 3.0, 28, 1, true),
    new THREE.MeshLambertMaterial({ map: canopyTexture(), side: THREE.DoubleSide }),
  );
  canopy.position.y = 5.9;
  canopy.castShadow = true;
  spin.add(canopy);
  spin.add(cylMesh(8.7, 0.35, 0xe8d9b4, 0, 4.45, 0, 28));
  spin.add(boxMesh(0.18, 2.2, 0.18, C.gold, 0, 7.9, 0, { shadow: false }));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.6), new THREE.MeshBasicMaterial({ color: C.tentA, side: THREE.DoubleSide }));
  flag.position.set(0.55, 8.7, 0);
  spin.add(flag);

  // a ring of bulbs under the rim
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.set(Math.cos(a) * 8.4, 4.35, Math.sin(a) * 8.4);
    spin.add(bulb);
  }

  // the boarding deck's steps up, and the ticket hut beside the pavilion
  for (let i = 0; i < 3; i += 1) {
    g.add(boxMesh(3.0, 0.15, 0.7, C.stoneShade, 0, 0.1 + i * 0.12, 9.0 + i * 0.7, { shadow: false }));
  }
  g.add(boxMesh(2.4, 2.3, 2.0, 0xf2e6d2, -9.6, 1.15, 6.4));
  g.add(boxMesh(2.7, 0.26, 2.3, C.tentA, -9.6, 2.4, 6.4, { shadow: false }));
  g.add(boxMesh(1.6, 0.9, 0.1, 0x1b2530, -9.6, 1.6, 5.36, { shadow: false }));
  const tk = new THREE.Mesh(
    new THREE.PlaneGeometry(2.0, 0.5),
    new THREE.MeshBasicMaterial({ map: boardTexture('TICKETS', { bg: '#241d2a', fg: '#ffd75e' }) }),
  );
  tk.position.set(-9.6, 2.85, 5.3);
  tk.rotation.y = Math.PI;
  g.add(tk);

  root.add(g);
  rideSign(root, polar(64, 305), faceHub(305), 'CAROUSEL', 0xff9ac4);
  return (dt) => { spin.rotation.y += dt * 0.26; };
}

/** The gate into the games midway: two striped posts across the ring road, a
 *  banner over them and bunting between, set in a gap between two food arcades. */
function buildMidwayGate(root, deg) {
  const C = THEME_COLORS;
  const p = polar(THEME_RING, deg);
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = deg * RAD + Math.PI / 2;
  for (const sx of [-9.0, 9.0]) {
    g.add(boxMesh(0.9, 7.4, 0.9, C.tentB, sx, 3.7, 0));
    for (let i = 0; i < 6; i += 1) {
      g.add(boxMesh(0.94, 0.62, 0.94, i % 2 ? C.stall : C.tentB, sx, 0.7 + i * 1.2, 0, { shadow: false }));
    }
    g.add(boxMesh(1.4, 0.5, 1.4, C.stoneShade, sx, 7.55, 0, { shadow: false }));
  }
  const map = boardTexture('THE MIDWAY', { bg: '#241d2a', fg: '#ffd75e' });
  // one bright banner, printed on both faces, so it never hides inside a frame
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(16.4, 1.5),
    new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }),
  );
  board.position.set(0, 6.6, 0);
  g.add(board);
  // bunting and bulbs, so the gate reads from across the park
  for (let i = 0; i < 16; i += 1) {
    const x = -7.5 + i;
    const dog = 5.3 - Math.sin((i / 15) * Math.PI) * 0.5;
    g.add(boxMesh(0.3, 0.42, 0.04, i % 2 ? C.tentB : C.tentC, x, dog, -0.16, { shadow: false }));
  }
  for (let i = 0; i < 9; i += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.set(-8 + i * 2, 5.75, -0.16);
    g.add(bulb);
  }
  root.add(g);
}

/** The red coaster from the second photograph: one closed curve, two rails, ties,
 *  posts, and a train that runs round it. The track is decoration only. */
function coasterFrames(curve, N) {
  const pts = [];
  const tans = [];
  for (let i = 0; i <= N; i += 1) {
    const t = i / N;
    pts.push(curve.getPointAt(t));
    tans.push(curve.getTangentAt(t).normalize());
  }
  const ups = [];
  const up = new THREE.Vector3(0, 1, 0);
  up.addScaledVector(tans[0], -up.dot(tans[0])).normalize();
  const q = new THREE.Quaternion();
  const tmp = new THREE.Vector3();
  for (let i = 0; i < tans.length; i += 1) {
    if (i > 0) {
      q.setFromUnitVectors(tans[i - 1], tans[i]);
      up.applyQuaternion(q);
      up.addScaledVector(tans[i], -up.dot(tans[i])).normalize();
    }
    ups.push(up.clone());
  }
  // close the ring: the transport leaves a small twist at the seam, so spread
  // it over the whole lap rather than snapping the car once a circuit
  const first = ups[0];
  const last = ups[ups.length - 1];
  const cross = tmp.crossVectors(first, last);
  let twist = Math.atan2(cross.dot(tans[0]), first.dot(last));
  if (twist > Math.PI) twist -= Math.PI * 2;
  if (twist < -Math.PI) twist += Math.PI * 2;
  for (let i = 0; i < ups.length; i += 1) {
    const a = (-twist * i) / (ups.length - 1);
    ups[i].applyAxisAngle(tans[i], a);
    ups[i].addScaledVector(tans[i], -ups[i].dot(tans[i])).normalize();
  }
  return { pts, tans, ups };
}

function coasterCurve(points) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
    true,
    'catmullrom',
    0.35,
  );
  // the loop coaster turns inside a few metres, and the default 200-sample
  // arc-length table is too coarse there: the cars would jump a metre in a frame
  curve.arcLengthDivisions = 2000;
  curve.updateArcLengths();
  return curve;
}

/** Where the big coaster may not stand a post: the ring road and its kerbs, the
 *  castle court, and the footprint of every ride and building it weaves past.
 *  Read from the park's own tables, so a ride that moves takes its keep-out
 *  circle with it. */
let coasterKeepOut = null;
function ringPostOk(x, z) {
  const r = Math.hypot(x - THEME_HUB.x, z - THEME_HUB.z);
  if (r < 27) return false; // the castle's court
  if (Math.abs(r - THEME_RING) < ROAD_HALF + 2.5) return false; // the road
  if (!coasterKeepOut) {
    coasterKeepOut = [
      { ...WHEEL, r: 17 }, { ...VOLCANO, r: 12 }, { ...KIDDIE_LOOP, r: 8 },
      { ...RIDES.flyer, r: 10 }, { ...RIDES.balloons, r: 10 }, { ...RIDES.mill, r: 10 },
      { ...RIDES.carousel, r: 9 }, { ...TEACUPS, r: 11 }, { ...NEW_LAND.drop, r: 7 },
      { ...NEW_LAND.dodgem, r: 10 }, { ...NEW_LAND.funhouse, r: 7 }, { ...NEW_LAND.stage, r: 6 },
      { ...MANOR, r: 13 }, { ...GARDEN, r: 12 }, { ...BIG_TOP, r: 9 },
      { ...PLANETARIUM, r: 8.5 }, { ...ROCKET, r: 6 }, { ...PRIZE_STATION, r: 5 },
      // the outer lands: their own buildings and their round set pieces
      ...OUTER_BUILDINGS.map((b) => ({ x: b.x, z: b.z, r: b.id === 'temple' ? 9 : 6 })),
    ];
  }
  return !coasterKeepOut.some((o) => Math.hypot(x - o.x, z - o.z) < o.r);
}

/**
 * Phase 16 moulded coaster cart: a real seat bucket for each rider, a high
 * back with contrasting headrest pads, a recessed dark footwell, side panels
 * with a low boarding sill and open side gate, a grab bar per seat and visible
 * wheels, axles, bogies and hubs. Every solid part matches COASTER_CART.
 */
function buildMouldedCart(i, opts, C) {
  const Cart = COASTER_CART;
  const main = i % 2 ? (opts.carAlt || C.tentC) : (opts.car || 0xd6343f);
  const alt = i % 2 ? (opts.car || 0xd6343f) : (opts.carAlt || C.tentC);
  const dark = 0x222a33;
  const pad = 0xf4e6d2;
  const foot = 0x10151b;
  const glowMat = new THREE.MeshBasicMaterial({ color: alt, toneMapped: false });
  const brightMat = new THREE.MeshBasicMaterial({ color: 0xffe6a8, toneMapped: false });
  const g = new THREE.Group();
  const wallX = Cart.innerHalfW + Cart.wall / 2;
  const sideH = Cart.sideTop - Cart.floorTop;
  const sideY = (Cart.sideTop + Cart.floorTop) / 2;
  const gapRear = Cart.sideGapCenter - Cart.sideGapHalf;
  const gapFront = Cart.sideGapCenter + Cart.sideGapHalf;
  const rearLen = gapRear + Cart.outerHalfZ;
  const rearZ = (-Cart.outerHalfZ + gapRear) / 2;
  const frontLen = Cart.outerHalfZ - gapFront;
  const frontZ = (gapFront + Cart.outerHalfZ) / 2;

  // chassis floor and pan, flush with the physical floor top
  g.add(boxMesh(Cart.outerHalfW * 2 - 0.08, Cart.floorThick, Cart.outerHalfZ * 2 - 0.10, dark, 0, Cart.floorTop - Cart.floorThick / 2, 0, { shadow: false }));
  g.add(boxMesh(Cart.outerHalfW * 2 - 0.16, 0.05, Cart.outerHalfZ * 2 - 0.26, 0x48515c, 0, Cart.floorTop - 0.025, 0, { shadow: false }));
  // recessed dark footwell with anti-slip ribs in front of the seats
  g.add(boxMesh(1.82, 0.012, 1.12, foot, 0, Cart.floorTop + 0.008, 0.58, { shadow: false }));
  for (let k = 0; k < 6; k += 1) {
    g.add(boxMesh(1.56, 0.012, 0.045, 0x2b323a, 0, Cart.floorTop + 0.022, 0.08 + k * 0.18, { shadow: false }));
  }

  // side panels: closed outer panel, platform-side panel split round the gate,
  // and the low boarding sill that a flyer can step or lunge over
  g.add(boxMesh(Cart.wall, sideH, Cart.outerHalfZ * 2, main, -wallX, sideY, 0));
  g.add(boxMesh(Cart.wall, sideH, rearLen, main, wallX, sideY, rearZ));
  g.add(boxMesh(Cart.wall, sideH, frontLen, main, wallX, sideY, frontZ));
  g.add(boxMesh(Cart.wall, Cart.sillTop - Cart.floorTop, Cart.sideGapHalf * 2, alt, wallX, (Cart.sillTop + Cart.floorTop) / 2, Cart.sideGapCenter));
  const stripe = (x, z, len) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.07, len), glowMat);
    s.position.set(x, Cart.sideTop - 0.08, z);
    g.add(s);
  };
  stripe(-(wallX + Cart.wall / 2 + 0.015), 0, Cart.outerHalfZ * 2 - 0.12);
  stripe(wallX + Cart.wall / 2 + 0.015, rearZ, Math.max(0.1, rearLen - 0.06));
  stripe(wallX + Cart.wall / 2 + 0.015, frontZ, Math.max(0.1, frontLen - 0.06));

  // nose panel with bright trim and two headlamps
  g.add(boxMesh(Cart.outerHalfW * 2 - 0.04, Cart.frontTop - Cart.floorTop, Cart.wall, main, 0, (Cart.frontTop + Cart.floorTop) / 2, Cart.innerHalfZ + Cart.wall / 2));
  g.add(boxMesh(Cart.outerHalfW * 2 - 0.24, 0.055, 0.05, alt, 0, Cart.frontTop - 0.02, Cart.outerHalfZ + 0.015, { shadow: false }));
  for (const sx of [-0.78, 0.78]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), brightMat);
    lamp.position.set(sx, Cart.frontTop - 0.16, Cart.outerHalfZ + 0.02);
    g.add(lamp);
  }

  // high back shell with a coloured centre panel
  g.add(boxMesh(Cart.outerHalfW * 2 - 0.04, Cart.backTop - Cart.floorTop, Cart.wall, dark, 0, (Cart.backTop + Cart.floorTop) / 2, -(Cart.innerHalfZ + Cart.wall / 2)));
  g.add(boxMesh(2.12, 0.42, 0.08, main, 0, 1.36, -Cart.innerHalfZ + 0.015, { shadow: false }));

  for (const sx of [-Cart.seatX, Cart.seatX]) {
    // moulded bucket: seat shell, cushion, side bolsters and matching front lip
    g.add(boxMesh(0.88, 0.20, 0.88, dark, sx, 0.50, Cart.seatZ + 0.02));
    g.add(boxMesh(0.78, 0.10, 0.76, 0x3f4955, sx, 0.65, Cart.seatZ + 0.03, { shadow: false }));
    for (const side of [-1, 1]) {
      g.add(boxMesh(0.10, 0.26, 0.76, alt, sx + side * 0.44, 0.68, Cart.seatZ + 0.03));
    }
    g.add(boxMesh(0.80, 0.64, 0.10, main, sx, 0.66, Cart.seatZ + Cart.seatHalfZ + 0.05));
    // back cushion and contrasting cream headrest pad
    g.add(boxMesh(0.80, 0.92, 0.14, dark, sx, 1.04, -1.23, { shadow: false }));
    g.add(boxMesh(0.68, 0.74, 0.07, main, sx, 1.02, -1.15, { shadow: false }));
    g.add(boxMesh(0.62, 0.36, 0.16, pad, sx, 1.68, -1.19));
    // U-shaped grab bar in front of each seat
    for (const side of [-1, 1]) {
      g.add(cylMesh(0.035, 0.86, 0xc7d0da, sx + side * 0.30, 0.78, -0.07, 8));
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.07), brightMat);
    bar.position.set(sx, 1.21, -0.07);
    g.add(bar);
  }

  // Phase 11: the boardable car at the Big Coaster station reads from the
  // sling through shape and light: a black recess across the back wall, a
  // bright seat back in each bucket, and a bright frame round the wide open
  // boarding gate on the platform side. MeshBasic panels stay unlit, so they
  // still read at night. Only the ring car with `seatGlow` gets them.
  if (opts.seatGlow) {
    const recess = new THREE.MeshBasicMaterial({ color: 0x05070c, toneMapped: false });
    const seatLight = new THREE.MeshBasicMaterial({ color: 0xfff3c4, toneMapped: false });
    const panel = (w, h, d, material, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      m.position.set(x, y, z);
      g.add(m);
    };
    panel(1.90, 1.04, 0.05, recess, 0, 1.32, -1.285);
    for (const sx of [-Cart.seatX, Cart.seatX]) {
      panel(0.72, 0.82, 0.05, seatLight, sx, 1.27, -1.225);
      panel(0.32, 0.16, 0.06, seatLight, sx, 1.80, -1.25);
    }
    const gateX = wallX + Cart.wall / 2 + 0.02;
    for (const gz of [gapRear, gapFront]) panel(0.05, 0.62, 0.07, seatLight, gateX, 1.10, gz);
    panel(0.05, 0.07, gapFront - gapRear + 0.07, seatLight, gateX, 0.78, (gapRear + gapFront) / 2);
  }

  // visible wheel hardware: two bogies, axles, four wheels and coloured hubs
  for (const z of [-0.82, 0.82]) {
    const axle = cylMesh(0.055, 1.92, 0x6e7884, 0, -0.24, z, 8);
    axle.rotation.z = Math.PI / 2;
    g.add(axle);
    for (const side of [-1, 1]) {
      g.add(boxMesh(0.20, 0.14, 0.78, dark, side * 0.94, -0.04, z, { shadow: false }));
      const wheel = cylMesh(0.27, 0.16, 0x15191e, side * 0.99, -0.24, z, 12);
      wheel.rotation.z = Math.PI / 2;
      g.add(wheel);
      const hub = cylMesh(0.11, 0.05, alt, side * 1.085, -0.24, z, 10);
      hub.rotation.z = Math.PI / 2;
      g.add(hub);
    }
  }
  return g;
}

function buildCoaster(root, points = COASTER, opts = {}) {
  const C = THEME_COLORS;
  const curve = coasterCurve(points);
  const segments = opts.segments || 420;
  const railGeo = new THREE.BoxGeometry(0.16, 0.16, 1);
  // the rail carries its own light: at night a plain orange box turns black, and
  // the track is the shape of the whole ride
  const railColour = opts.rail || 0xd6343f;
  const railMat = new THREE.MeshLambertMaterial({ color: railColour, emissive: railColour, emissiveIntensity: 0.5 });
  const rails = new THREE.InstancedMesh(railGeo, railMat, segments * 2);
  rails.castShadow = false;
  const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 1.1), mat(0x8d99a6), Math.floor(segments / 3));
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const p = new THREE.Vector3();
  const segLen = curve.getLength() / segments;
  for (let i = 0; i < segments; i += 1) {
    const t = i / segments;
    curve.getPointAt(t, p);
    curve.getTangentAt(t, tangent);
    side.crossVectors(tangent, up).normalize();
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
    for (let s = -1; s <= 1; s += 2) {
      dummy.position.copy(p).addScaledVector(side, 0.42 * s);
      dummy.scale.set(1, 1, segLen + 0.05);
      dummy.updateMatrix();
      rails.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), dummy.matrix);
    }
    dummy.scale.set(1, 1, 1);
  }
  rails.instanceMatrix.needsUpdate = true;
  let tie = 0;
  for (let i = 0; i < segments && tie < ties.count; i += 3) {
    curve.getPointAt(i / segments, p);
    curve.getTangentAt(i / segments, tangent);
    dummy.position.copy(p);
    dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
    dummy.updateMatrix();
    ties.setMatrixAt(tie, dummy.matrix);
    tie += 1;
  }
  ties.instanceMatrix.needsUpdate = true;
  root.add(rails);
  root.add(ties);

  // posts: one every 12 samples, from the ground up to the rail
  const postCount = Math.floor(segments / 12);
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 1, 0.22), mat(0xc9d2dc), postCount);
  const clear = opts.postsOk || (() => true);
  let post = 0;
  for (let i = 0; i < postCount; i += 1) {
    curve.getPointAt(i / postCount, p);
    // a post on the road or on top of a ride would stand in a place nothing
    // stands: the track spans those gaps instead
    if (!clear(p.x, p.z)) continue;
    dummy.quaternion.identity();
    dummy.position.set(p.x, p.y / 2, p.z);
    dummy.scale.set(1, Math.max(0.4, p.y), 1);
    dummy.updateMatrix();
    posts.setMatrixAt(post, dummy.matrix);
    post += 1;
  }
  // instances left after the last post would be drawn at the origin
  posts.count = post;
  posts.instanceMatrix.needsUpdate = true;
  root.add(posts);

  // the train: the boardable coasters get the moulded cart (no static riders
  // inside the seats the flyer can take); scenery coasters keep their riders
  const cars = [];
  const train = new THREE.Group();
  root.add(train);
  const carCount = opts.cars || 4;
  for (let i = 0; i < carCount; i += 1) {
    const car = opts.driven && opts.cartShape === 'moulded'
      ? buildMouldedCart(i, opts, C)
      : new THREE.Group();
    if (!(opts.driven && opts.cartShape === 'moulded')) {
      car.add(boxMesh(1.9, 0.8, 2.3, i % 2 ? (opts.carAlt || C.tentC) : (opts.car || 0xd6343f), 0, 0, 0));
      car.add(boxMesh(2.0, 0.18, 2.4, 0x2a2f36, 0, -0.45, 0, { shadow: false }));
      car.add(boxMesh(1.8, 0.5, 0.12, 0x1b2530, 0, 0.4, -1.1, { shadow: false }));
      // two riders a car, so the scenery circuit reads as a ride in use
      rider(car, -0.34, 0.44, 0.1, 0, i % 2 ? 0x2fb9c6 : 0xff9ac4);
      rider(car, 0.34, 0.44, 0.1, 0, i % 3 ? 0xf0a41d : 0x3fb05f);
    }
    train.add(car);
    cars.push(car);
  }
  // the riders merge into their car, so a full circuit adds one draw a colour
  for (const car of cars) mergeDressing(car, { local: true });
  if (opts.id) coasterCars[opts.id] = cars;

  // a driven coaster is moved by its ride, which puts the physics cars on the
  // same curve: the drawing must not move them a second time
  if (opts.driven) return () => {};

  // a coaster that nobody boards still works a station: five seconds stopped,
  // then one lap. Small rides keep their own slow speed.
  const lap = opts.lap || 30;
  const gap = opts.gap || 0.012;
  let run = 0;
  let hold = 0;
  let waiting = true;
  return (dt) => {
    if (waiting) {
      hold += dt;
      if (hold >= COASTER_HOLD) { waiting = false; hold = 0; }
    } else {
      run += dt / lap;
      if (run >= 1) { run = 0; waiting = true; hold = 0; }
    }
    cars.forEach((car, i) => {
      const t = (run + i * gap) % 1;
      curve.getPointAt(t, p);
      curve.getTangentAt(t, tangent);
      car.position.set(p.x, p.y + 0.6, p.z);
      car.lookAt(p.x + tangent.x, p.y + 0.6 + tangent.y, p.z + tangent.z);
    });
  };
}

/** A coaster's loading station: a platform beside the track at point 0, a name
 *  board, a lamp at each end and a queue rail. Built from the ride's own curve,
 *  so the deck always sits where the cars stop. */
/**
 * The launch tower. The slingshot does not stand on the pavement here: it stands
 * fourteen metres up on a steel tower on the entry court, so the player looks
 * down on the whole round park instead of across one street. Four braced legs
 * straddle the court, a hazard-striped deck holds the rig, a ladder climbs the
 * west face and lit lamps mark the corners. It is scenery only: nothing here is
 * solid, so nothing can snag a launch off the deck.
 */
function buildLaunchTower(root) {
  const C = THEME_COLORS;
  const { x, z } = THEME_SLING;
  // the deck top sits exactly under the sling rig's own deck: the pad is 1.63 m
  // above that deck on every map, so the tower and the machine never drift apart
  const deckY = THEME_SLING.y - 1.63 - 0.12;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const legX = 2.5;
  // four legs and three ring braces, so the tower reads as a machine and not a box
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(boxMesh(0.46, deckY, 0.46, C.steelDark, sx * legX, deckY / 2, sz * legX));
    }
  }
  for (const y of [3.0, 7.0, 10.6]) {
    for (const sz of [-1, 1]) g.add(boxMesh(legX * 2, 0.20, 0.20, C.steel, 0, y, sz * legX, { shadow: false }));
    for (const sx of [-1, 1]) g.add(boxMesh(0.20, 0.20, legX * 2, C.steel, sx * legX, y, 0, { shadow: false }));
  }
  // the deck: a dark steel frame, a warm top plate and a hazard edge
  g.add(boxMesh(6.6, 0.46, 6.6, C.steelDark, 0, deckY - 0.22, 0));
  g.add(boxMesh(6.4, 0.14, 6.4, C.pavingWarm, 0, deckY + 0.05, 0));
  for (const sz of [-1, 1]) g.add(boxMesh(6.6, 0.22, 0.22, C.gold, 0, deckY + 0.02, sz * 3.2, { shadow: false }));
  for (const sx of [-1, 1]) g.add(boxMesh(0.22, 0.22, 6.6, C.gold, sx * 3.2, deckY + 0.02, 0, { shadow: false }));
  // the railing, open on the east side where the shot leaves
  for (let i = -2; i <= 2; i += 1) {
    g.add(boxMesh(0.10, 1.15, 0.10, C.steel, i * 1.5, deckY + 0.75, -3.1, { shadow: false }));
    g.add(boxMesh(0.10, 1.15, 0.10, C.steel, i * 1.5, deckY + 0.75, 3.1, { shadow: false }));
    g.add(boxMesh(0.10, 1.15, 0.10, C.steel, -3.1, deckY + 0.75, i * 1.5, { shadow: false }));
  }
  for (const sz of [-1, 1]) g.add(boxMesh(6.2, 0.10, 0.10, C.steel, 0, deckY + 1.32, sz * 3.1, { shadow: false }));
  g.add(boxMesh(0.10, 0.10, 6.2, C.steel, -3.1, deckY + 1.32, 0, { shadow: false }));
  // a ladder up the west face: two rails and a rung every forty centimetres
  for (const sz of [-0.5, 0.5]) g.add(boxMesh(0.10, deckY, 0.10, C.steel, -3.5, deckY / 2, sz, { shadow: false }));
  for (let y = 0.7; y < deckY; y += 0.4) g.add(boxMesh(0.08, 0.06, 1.1, C.steel, -3.5, y, 0, { shadow: false }));
  // the winch under the deck, and the lamps at the open corners
  g.add(boxMesh(1.2, 0.8, 0.9, C.steelDark, 2.0, deckY - 0.9, 2.0, { shadow: false }));
  for (const sz of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), new THREE.MeshBasicMaterial({ color: C.bulb }));
    lamp.position.set(3.0, deckY + 0.75, sz * 3.0);
    g.add(lamp);
  }
  // the board on the tower, so it reads as the park's launch point from below
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 0.95),
    new THREE.MeshBasicMaterial({ map: boardTexture('LAUNCH', { bg: '#241d2a', fg: '#ffd75e' }), side: THREE.DoubleSide }),
  );
  // on the exterior fascia below the deck so the lower aim camera sees the rig
  // and the park beyond it, not the back of the sign
  board.position.set(-3.45, deckY - 1.15, 0);
  board.rotation.y = -Math.PI / 2;
  g.add(board);
  root.add(g);
}

function buildCoasterStation(root, cfg, opts = {}) {
  const C = THEME_COLORS;
  const S = COASTER_STATION;
  const curve = coasterCurve(cfg.points);
  const p0 = curve.getPointAt(0);
  const tan = curve.getTangentAt(0);
  const g = new THREE.Group();
  g.position.set(p0.x, p0.y, p0.z);
  g.rotation.y = Math.atan2(tan.x, tan.z);
  const access = coasterStationAccess(p0.y);
  const ground = access.ground;

  // support legs under the platform, from the ground to the deck underside
  const deckBottom = S.deckTop - S.deckThick;
  for (const dx of [-S.deckHalfX + 0.24, S.deckHalfX - 0.24]) {
    for (const dz of [-S.deckHalfZ + 0.35, S.deckHalfZ - 0.35]) {
      const h = deckBottom - ground;
      if (h > 0.2) g.add(boxMesh(0.24, h, 0.24, C.steelDark, S.deckX + dx, ground + h / 2, dz));
    }
  }
  // solid deck slab, warm top layer and bright edge lights
  g.add(boxMesh(S.deckHalfX * 2, S.deckThick - 0.04, S.deckHalfZ * 2, 0xb9a88c, S.deckX, S.deckTop - 0.04 - (S.deckThick - 0.04) / 2, 0));
  g.add(boxMesh(S.deckHalfX * 2 - 0.12, 0.04, S.deckHalfZ * 2 - 0.12, 0xf0dfc0, S.deckX, S.deckTop - 0.02, 0, { shadow: false }));
  const edgeWarm = new THREE.MeshBasicMaterial({ color: 0xffc24d, toneMapped: false });
  const edgeAmber = new THREE.MeshBasicMaterial({ color: 0xff8a3a, toneMapped: false });
  const addEdge = (w, d, x, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, d), mat);
    m.position.set(x, S.deckTop + 0.018, z);
    g.add(m);
  };
  addEdge(0.13, S.deckHalfZ * 2 - 0.28, S.deckX - S.deckHalfX + 0.08, 0, edgeWarm);
  addEdge(0.13, S.deckHalfZ * 2 - 0.28, S.deckX + S.deckHalfX - 0.08, 0, edgeAmber);
  for (const sz of [-1, 1]) addEdge(S.deckHalfX * 2 - 0.28, 0.13, S.deckX, sz * (S.deckHalfZ - 0.08), edgeWarm);

  // lit boarding pad with a bright arrow toward the open side gate
  const padMat = new THREE.MeshBasicMaterial({ color: 0x7dffa0, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false });
  const pad = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 22), padMat);
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(S.deckX - 0.70, S.deckTop + 0.024, 0);
  g.add(pad);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x9dffb0, toneMapped: false });
  for (const cx of [S.deckX - 0.05, S.deckX + 0.22]) {
    for (const sz of [-1, 1]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.022, 0.10), arrowMat);
      bar.position.set(cx, S.deckTop + 0.03, sz * 0.17);
      bar.rotation.y = sz * 0.62;
      g.add(bar);
    }
  }

  // ramp access: same list as the static colliders in createCoasterRide
  for (const r of access.ramps) {
    const ramp = new THREE.Group();
    ramp.position.set(r.x, r.y, r.z);
    ramp.rotation.x = r.rotX;
    ramp.add(boxMesh(r.width, 0.16, r.len, 0xd2c1a0, 0, 0, 0));
    const rampGlow = new THREE.MeshBasicMaterial({ color: 0xffc24d, toneMapped: false });
    for (const sx of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, r.len - 0.15), rampGlow);
      strip.position.set(sx * (r.width / 2 - 0.07), 0.095, 0);
      ramp.add(strip);
    }
    for (let s = -r.len / 2 + 0.28; s < r.len / 2 - 0.12; s += 0.55) {
      ramp.add(boxMesh(r.width - 0.22, 0.03, 0.05, 0xa89982, 0, 0.09, s, { shadow: false }));
    }
    g.add(ramp);
    // slim support posts under the raised ends
    for (const [zz, yy] of [[r.zLow, r.yLow], [r.zHigh, r.yHigh]]) {
      const h = yy - ground;
      if (h < 0.5) continue;
      for (const sx of [-1, 1]) {
        g.add(boxMesh(0.13, h, 0.13, C.steelDark, r.x + sx * (r.width / 2 - 0.12), ground + h / 2, zz, { shadow: false }));
      }
    }
  }
  for (const p of access.pads) {
    g.add(boxMesh(p.halfX * 2, p.halfY * 2, p.halfZ * 2, 0xd2c1a0, p.x, p.y, p.z));
    const lip = new THREE.Mesh(new THREE.BoxGeometry(p.halfX * 2 - 0.12, 0.03, 0.09), edgeWarm);
    lip.position.set(p.x, p.y + p.halfY + 0.015, p.z + p.halfZ - 0.08);
    g.add(lip);
    if (p.y - ground > 1.0) {
      for (const sx of [-1, 1]) {
        const h = p.y - ground;
        g.add(boxMesh(0.14, h, 0.14, C.steelDark, p.x + sx * (p.halfX - 0.15), ground + h / 2, p.z, { shadow: false }));
      }
    }
  }

  // four lit lamp posts round the deck
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false });
  for (const dx of [-S.deckHalfX + 0.16, S.deckHalfX - 0.16]) {
    for (const dz of [-S.deckHalfZ + 0.26, S.deckHalfZ - 0.26]) {
      const px = S.deckX + dx;
      g.add(boxMesh(0.10, 1.75, 0.10, C.steelDark, px, S.deckTop + 0.875, dz));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.20, 10, 8), bulbMat);
      lamp.position.set(px, S.deckTop + 1.85, dz);
      g.add(lamp);
      g.add(boxMesh(0.28, 0.08, 0.28, C.gold, px, S.deckTop + 1.63, dz, { shadow: false }));
    }
  }
  // The four lamp bulbs stay lit geometry on every device; the extra real light
  // is a per-fragment cost over the whole deck, so a phone skips it and keeps
  // the warm bulbs. Phase 28: two stations x one light saved on mobile.
  if (!opts.mobile) {
    const light = new THREE.PointLight(0xffc98a, 16, 17, 2);
    light.position.set(S.deckX, S.deckTop + 2.3, 0);
    g.add(light);
  }

  // name board and boarding sign on the outer edge, readable from both sides
  const outerX = S.deckX + S.deckHalfX - 0.02;
  const nameBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 1.05),
    new THREE.MeshBasicMaterial({ map: boardTexture(cfg.name, { bg: '#2a1d33', fg: '#ffd75e' }), side: THREE.DoubleSide, toneMapped: false }),
  );
  nameBoard.position.set(outerX, S.deckTop + 2.75, 2.6);
  nameBoard.rotation.y = Math.PI / 2;
  g.add(nameBoard);
  g.add(boxMesh(0.06, 1.12, 4.26, 0x1c1722, outerX - 0.035, S.deckTop + 2.75, 2.6, { shadow: false }));
  const boardHere = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 0.64),
    new THREE.MeshBasicMaterial({ map: boardTexture('BOARD HERE', { bg: '#123526', fg: '#b9ffc4' }), side: THREE.DoubleSide, toneMapped: false }),
  );
  boardHere.position.set(outerX, S.deckTop + 1.95, -2.55);
  boardHere.rotation.y = Math.PI / 2;
  g.add(boardHere);

  // dispatch signal post: three lamps, a raised semaphore arm and a board
  const sigX = outerX - 0.06;
  const sigZ = -S.deckHalfZ + 0.48;
  g.add(boxMesh(0.16, 3.55, 0.16, C.steelDark, sigX, S.deckTop + 1.775, sigZ));
  g.add(boxMesh(0.38, 0.16, 0.38, C.gold, sigX, S.deckTop + 0.02, sigZ, { shadow: false }));
  g.add(boxMesh(0.50, 1.65, 0.66, 0x1b2029, sigX, S.deckTop + 2.68, sigZ));
  const redMat = new THREE.MeshBasicMaterial({ color: 0x381b1b, toneMapped: false });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0x382c16, toneMapped: false });
  const greenMat = new THREE.MeshBasicMaterial({ color: 0x18351f, toneMapped: false });
  for (const sx of [-1, 1]) {
    for (const [yy, m] of [[3.18, redMat], [2.68, amberMat], [2.18, greenMat]]) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.20, 10, 8), m);
      ball.position.set(sigX + sx * 0.30, S.deckTop + yy, sigZ);
      g.add(ball);
    }
  }
  const dispatchBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 0.56),
    new THREE.MeshBasicMaterial({ map: boardTexture('DISPATCH', { bg: '#111a2c', fg: '#ffd75e' }), side: THREE.DoubleSide, toneMapped: false }),
  );
  dispatchBoard.position.set(sigX + 0.09, S.deckTop + 3.86, sigZ);
  dispatchBoard.rotation.y = Math.PI / 2;
  g.add(dispatchBoard);
  const armPivot = new THREE.Group();
  armPivot.position.set(sigX, S.deckTop + 1.74, sigZ + 0.35);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.08), edgeAmber);
  arm.position.x = 0.48;
  armPivot.add(arm);
  const armTip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), edgeAmber);
  armTip.position.x = 0.95;
  armPivot.add(armTip);
  g.add(armPivot);

  // Phase 11: the last-seat canopy at the Big Coaster station only. A dark
  // roof covers the boardable car and the platform edge, held up by posts on
  // the deck; five bulbs sit on the valance that faces the sling, and a lit
  // strip runs along the deck edge at the wide open boarding gate. The bulbs
  // are driven by src/phase11Station.js from the live coaster clock.
  if (opts.phase11 === true && cfg.id === COASTER_SEAT_PROTO.rideId) {
    const P = COASTER_SEAT_PROTO;
    const canopy = new THREE.Group();
    canopy.name = 'p11Canopy';
    const cx = (P.canopy.x0 + P.canopy.x1) / 2;
    const cz = (P.canopy.z0 + P.canopy.z1) / 2;
    const cw = P.canopy.x1 - P.canopy.x0;
    const cd = P.canopy.z1 - P.canopy.z0;
    canopy.add(boxMesh(cw, P.canopy.thick, cd, 0x2a2f6a, cx, P.canopy.y, cz));
    canopy.add(boxMesh(cw + 0.12, 0.10, 0.12, C.gold, cx, P.canopy.y + P.canopy.thick / 2 + 0.02, P.canopy.z1 + 0.02, { shadow: false }));
    canopy.add(boxMesh(cw + 0.12, 0.10, 0.12, C.gold, cx, P.canopy.y + P.canopy.thick / 2 + 0.02, P.canopy.z0 - 0.02, { shadow: false }));
    for (const pz of [-2.35, 2.35]) {
      const h = P.canopy.y - S.deckTop - 0.2;
      canopy.add(boxMesh(0.16, h, 0.16, C.steelDark, P.canopy.x1 - 0.25, S.deckTop + h / 2, pz));
      canopy.add(boxMesh(cw - 0.25, 0.12, 0.12, C.steelDark, cx - 0.12, P.canopy.y - 0.16, pz, { shadow: false }));
    }
    canopy.add(boxMesh(3.9, 0.42, 0.10, 0x1b1f3a, cx, P.bulbs.y + 0.02, P.bulbs.z - 0.06));
    canopy.add(boxMesh(3.98, 0.07, 0.13, C.gold, cx, P.bulbs.y + 0.25, P.bulbs.z - 0.06, { shadow: false }));
    const bulbs = new THREE.Group();
    bulbs.name = 'p11CanopyBulbs';
    P.bulbs.x.forEach((bx, i) => {
      canopy.add(boxMesh(P.bulbs.r * 2.2, 0.055, 0.10, 0x111426, bx, P.bulbs.y, P.bulbs.z - 0.05, { shadow: false }));
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(P.bulbs.r, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xfff3c4, toneMapped: false }),
      );
      bulb.name = `p11Bulb${i}`;
      bulb.position.set(bx, P.bulbs.y, P.bulbs.z);
      bulbs.add(bulb);
    });
    canopy.add(bulbs);
    canopy.add(boxMesh(0.10, 0.03, P.boardingStrip.len, 0xfff0b8, S.deckX - S.deckHalfX + 0.12, S.deckTop + 0.035, P.boardingStrip.z, { shadow: false }));
    g.add(canopy);
  }

  // live cue: green boarding while stopped, amber flashing for the last second,
  // red and a raised arm once the train has dispatched
  const cue = (dt, t) => {
    const st = coasterStates[cfg.id] || { initialWait: true, hold: 0, running: false };
    let isRed = false, isAmber = false, isGreen = false, padColour = 0x7dffa0, armTarget = 0;
    if (st.running) {
      isRed = true; padColour = 0x7a3030; armTarget = 1.12;
    } else if (!st.initialWait && COASTER_HOLD - st.hold <= 1.0) {
      isAmber = Math.floor((t || 0) * 8) % 2 === 0;
      padColour = isAmber ? 0xffb347 : 0x8a5a22; armTarget = 0;
    } else {
      isGreen = true; padColour = 0x7dffa0; armTarget = 0;
    }
    redMat.color.setHex(isRed ? 0xff4938 : 0x381b1b);
    amberMat.color.setHex(isAmber ? 0xffb23a : 0x382c16);
    greenMat.color.setHex(isGreen ? 0x55ff8a : 0x18351f);
    padMat.color.setHex(padColour);
    padMat.opacity = 0.68 + 0.27 * Math.sin((t || 0) * 5);
    const k = Math.min(1, (dt || 0) * 8);
    armPivot.rotation.z += (armTarget - armPivot.rotation.z) * k;
  };
  root.add(g);
  return cue;
}

/**
 * The kiddie coaster: a plain circle of track with a gentle lift, a little train,
 * a boarding deck and a sign. Low and bright, so it reads as the ride for the
 * small visitors beside the big tracks.
 */
/** The kiddie loop's track points, shared by the drawn ride and its physics. */
function kiddieLoopPoints() {
  const centre = KIDDIE_LOOP;
  return Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * TAU;
    return {
      x: centre.x + Math.cos(a) * centre.radius,
      y: 1.9 + Math.sin(i * 1.3) * 0.45 + (i === 5 ? 1.1 : 0),
      z: centre.z + Math.sin(a) * centre.radius,
    };
  });
}

function buildKiddieLoop(root) {
  const C = THEME_COLORS;
  const centre = KIDDIE_LOOP;
  const points = kiddieLoopPoints();
  const update = buildCoaster(root, points, {
    id: 'kiddie', driven: true, cars: 4,
    rail: 0xffd75e,
    car: 0xe0457e,
    carAlt: 0x2fb9c6,
    segments: 200,
    lap: 26,
    gap: 0.02,
  });

  const g = new THREE.Group();
  g.position.set(centre.x, 0, centre.z);
  // the boarding deck on the plaza side, with a striped canopy
  g.add(boxMesh(5.2, 0.34, 3.0, 0xd9cbb4, 0, 0.17, -centre.radius - 1.4));
  for (const sx of [-2.2, 2.2]) {
    g.add(boxMesh(0.16, 2.6, 0.16, C.steel, sx, 1.5, -centre.radius - 2.6, { shadow: false }));
  }
  g.add(boxMesh(5.4, 0.22, 3.2, C.tentA, 0, 2.9, -centre.radius - 1.4));
  // a low rail round the track, open where the deck is
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * TAU;
    if (Math.abs(((a * 180) / Math.PI - 270 + 540) % 360 - 180) < 30) continue;
    g.add(boxMesh(0.1, 0.75, 0.1, C.steel, Math.cos(a) * (centre.radius + 1.5), 0.38, Math.sin(a) * (centre.radius + 1.5), { shadow: false }));
  }
  // the sign over the deck
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 0.7),
    new THREE.MeshBasicMaterial({ map: boardTexture('KIDDIE LOOP', { bg: '#3a1c2e', fg: '#ffd75e' }) }),
  );
  board.position.set(0, 2.45, -centre.radius - 2.55);
  board.rotation.y = Math.PI;
  g.add(board);
  const back = board.clone();
  back.rotation.y = 0;
  back.position.z += 0.1;
  g.add(back);
  root.add(g);
  return update;
}

/**
 * The volcano: an open crater with an honest rim, layered rock shelves,
 * glowing fissures, two flowing lava trails, a molten throat and embers.
 * The whole group is turned so the ground-level mouth, the signs and the
 * collider gap all face the plaza.
 */
function buildVolcano(root, opts = {}) {
  const V = VOLCANO;
  const { x, z } = V;
  const g = new THREE.Group();
  g.name = 'volcano';
  g.position.set(x, 0, z);
  // local +z is the mouth direction; turn it to the world mouth azimuth
  g.rotation.y = Math.PI / 2 - V.mouthDeg * RAD;

  let seed = (Math.round(x * 17 + z * 7) & 0xffff) || 1234;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const rockA = mat(0x3a3240);
  const rockB = mat(0x2e2834);
  const rockDark = mat(0x211c27);
  const ledgeMat = mat(0x544354);
  const hotMat = new THREE.MeshBasicMaterial({ color: 0xff8a24, toneMapped: false });
  const hotBright = new THREE.MeshBasicMaterial({ color: 0xffc24a, toneMapped: false });

  const mouthGap = Math.asin(Math.min(0.92, V.mouthHalf / 9.7));

  // ---- outer rock: a gapped lower skirt round the mouth, then full tiers ----
  const lowerProfile = [
    new THREE.Vector2(10.0, 0), new THREE.Vector2(9.93, 2.5),
    new THREE.Vector2(9.67, 5.0), new THREE.Vector2(9.5, 7.0),
  ];
  const lower = new THREE.Mesh(
    new THREE.LatheGeometry(lowerProfile, 44, mouthGap, Math.PI * 2 - mouthGap * 2),
    new THREE.MeshLambertMaterial({ color: 0x302a37, flatShading: true }),
  );
  lower.receiveShadow = true;
  lower.castShadow = true;
  g.add(lower);

  const outerProfile = [
    [9.5, 7.0], [8.85, 7.0],          // first shelf top
    [8.85, 7.0], [8.85, 10.5],        // tier 2 wall
    [8.85, 10.5], [7.5, 10.5],        // second shelf
    [7.5, 10.5], [7.5, 16.0],         // tier 3 wall
    [7.5, 16.0], [6.1, 16.0],         // third shelf
    [6.1, 16.0], [6.1, 21.2],         // tier 4 wall
    [6.1, 21.2], [5.15, 21.2],        // fourth shelf
    [5.15, 21.2], [5.15, 25.4],       // upper cliff
    [5.15, 25.4], [5.0, 25.9],        // rim lip outside
    [5.0, 25.9], [4.85, 26.0],        // rim lip top
    [4.85, 26.0], [V.openR, 26.0],    // flat rim top to the hole edge
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const outer = new THREE.Mesh(
    new THREE.LatheGeometry(outerProfile, 44),
    new THREE.MeshLambertMaterial({ color: 0x2e2834, flatShading: true }),
  );
  outer.receiveShadow = true;
  outer.castShadow = true;
  g.add(outer);

  // lighter shelf rings give the stacked rock ledges a clear, readable edge
  for (const [rIn, rOut, sy] of [
    [8.85, 9.5, 7.03], [7.5, 8.85, 10.53], [6.1, 7.5, 16.03],
    [5.15, 6.1, 21.23], [V.openR, 5.15, 26.03],
  ]) {
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(rIn, rOut, 44),
      new THREE.MeshLambertMaterial({ color: 0x544354, side: THREE.DoubleSide }),
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = sy;
    ringMesh.name = 'volcano-ledge';
    g.add(ringMesh);
  }
  // broken rock outcrops on the shelves break up the silhouette
  for (let i = 0; i < 30; i += 1) {
    const tier = i % 4;
    const r = [8.95, 7.72, 6.32, 5.38][tier] + (rand() - 0.5) * 0.5;
    const ry = [7.25, 10.75, 16.25, 21.45][tier] + (rand() - 0.5) * 0.3;
    const a = -Math.PI + rand() * Math.PI * 2;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.45 + rand() * 0.55, 0),
      rand() > 0.5 ? rockA : rockDark,
    );
    rock.position.set(Math.sin(a) * r, ry, Math.cos(a) * r);
    rock.scale.set(0.8 + rand() * 0.9, 0.55 + rand() * 0.5, 0.8 + rand() * 0.9);
    rock.rotation.set(rand() * 2, rand() * 2, rand() * 2);
    g.add(rock);
  }

  // ---- the open crater, chamber lining and molten throat ----------------------
  const chamberWall = new THREE.Mesh(
    new THREE.CylinderGeometry(V.chamber, V.chamber, V.roofY + 0.5, 28, 1, true),
    new THREE.MeshLambertMaterial({
      color: 0x2a1716, emissive: 0x4a1608, emissiveIntensity: 0.45, side: THREE.BackSide,
    }),
  );
  chamberWall.position.y = (V.roofY + 0.5) / 2;
  g.add(chamberWall);
  // the roof over the chamber (seen from below at the mouth) leaves the throat open
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x23141a, side: THREE.BackSide });
  const roofPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(V.chamber, V.chamber, 0.25, 28, 1, true),
    roofMat,
  );
  roofPlate.position.y = V.roofY;
  g.add(roofPlate);
  const roofCap = new THREE.Mesh(
    new THREE.RingGeometry(V.openR, V.chamber, 28),
    new THREE.MeshBasicMaterial({ color: 0x1c1119, side: THREE.DoubleSide }),
  );
  roofCap.rotation.x = Math.PI / 2;
  roofCap.position.y = V.roofY - 0.12;
  g.add(roofCap);

  // floor and a broad molten pool deep in the chamber
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(V.chamber, 28),
    new THREE.MeshBasicMaterial({ color: 0x1c1116 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.03;
  g.add(floor);
  const poolGlow = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const rad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    rad.addColorStop(0, '#fff3a0');
    rad.addColorStop(0.28, '#ffd35a');
    rad.addColorStop(0.55, '#ff8a24');
    rad.addColorStop(0.82, '#c84612');
    rad.addColorStop(1, '#5a1d10');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(5.6, 28),
    new THREE.MeshBasicMaterial({ map: poolGlow, toneMapped: false }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.12;
  g.add(pool);

  // the throat: a glowing tube straight down from the crater hole
  const throatTex = (() => {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 128;
    const ctx = c.getContext('2d');
    const vert = ctx.createLinearGradient(0, 0, 0, 128);
    vert.addColorStop(0, '#ff9a2a');
    vert.addColorStop(0.22, '#ff6a1c');
    vert.addColorStop(0.55, '#b23412');
    vert.addColorStop(0.85, '#7a2410');
    vert.addColorStop(1, '#ffb43a');
    ctx.fillStyle = vert;
    ctx.fillRect(0, 0, 8, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const throat = new THREE.Mesh(
    new THREE.CylinderGeometry(V.openR - 0.02, V.openR + 0.08, V.height, 28, 1, true),
    new THREE.MeshBasicMaterial({ map: throatTex, side: THREE.BackSide, toneMapped: false }),
  );
  throat.position.y = V.height / 2;
  g.add(throat);
  // molten bands down the throat and a bright ring at the rim
  for (let i = 0; i < 8; i += 1) {
    const yy = 2.4 + i * 3.1;
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(V.openR - 0.07, 0.075, 5, 24),
      i % 2 ? hotMat : hotBright,
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = yy;
    g.add(band);
  }
  const rimGlow = new THREE.Mesh(
    new THREE.TorusGeometry(V.openR + 0.03, 0.12, 6, 28),
    hotBright,
  );
  rimGlow.rotation.x = Math.PI / 2;
  rimGlow.position.y = V.height + 0.02;
  g.add(rimGlow);

  // ---- two flowing emissive lava trails down the outer face -------------------
  const lavaTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 12;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e84a12';
    ctx.fillRect(0, 0, 64, 12);
    for (let i = 0; i < 5; i += 1) {
      const bx = i * 13 + 3;
      const band = ctx.createLinearGradient(bx, 0, bx + 10, 0);
      band.addColorStop(0, '#ff7a1f');
      band.addColorStop(0.45, '#ffe07a');
      band.addColorStop(1, '#ff5a14');
      ctx.fillStyle = band;
      ctx.fillRect(bx, 1.5, 10, 9);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.5, 1);
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  const lavaMat = new THREE.MeshBasicMaterial({ map: lavaTex, toneMapped: false });
  const trailR = (y) => {
    if (y >= 21.2) return 5.16;
    if (y >= 16) return 6.11;
    if (y >= 10.5) return 7.51;
    if (y >= 7) return 8.86;
    if (y >= 5) return 9.68;
    return 10.0;
  };
  for (const [phi0, wiggle] of [[0.95, 0.12], [-0.86, -0.13]]) {
    const ys = [
      25.15, 23.2, 21.3, 19.4, 17.3, 16.05, 14.2, 12.0, 10.6,
      9.4, 7.15, 5.6, 3.4, 1.6, 0.45,
    ];
    const pts = ys.map((yy, i) => {
      const tt = i / (ys.length - 1);
      const phi = phi0 + Math.sin(tt * 8.5 + phi0) * wiggle * 0.35 + tt * wiggle;
      const r = trailR(yy) + 0.14;
      return new THREE.Vector3(Math.sin(phi) * r, yy, Math.cos(phi) * r);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const outerTube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 56, 0.36, 7),
      new THREE.MeshBasicMaterial({
        color: 0xff4a14, transparent: true, opacity: 0.36,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
    );
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 56, 0.21, 7), lavaMat);
    tube.name = 'volcano-lava-trail';
    g.add(outerTube, tube);
    // a small glowing splash where the trail reaches the ground
    const end = pts[pts.length - 1];
    const splash = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 16),
      new THREE.MeshBasicMaterial({ color: 0xff6a1e, transparent: true, opacity: 0.8 }),
    );
    splash.rotation.x = -Math.PI / 2;
    splash.position.set(end.x * 0.94, 0.055, end.z * 0.94);
    g.add(splash);
  }

  // ---- glowing fissures across the rock faces ---------------------------------
  const fissureDefs = [
    [-1.35, 12.0, 15.4, 7.5], [-0.62, 8.0, 10.1, 8.85], [0.62, 11.6, 15.2, 7.5],
    [1.42, 8.2, 10.0, 8.85], [2.25, 12.4, 15.1, 7.5], [-1.82, 17.2, 20.4, 6.1],
    [1.9, 17.0, 20.3, 6.1], [-0.52, 22.0, 24.8, 5.15], [0.8, 22.3, 24.7, 5.15],
    [2.7, 17.4, 20.0, 6.1],
  ];
  for (const [phi0, y0, y1, r] of fissureDefs) {
    const pts = [];
    for (let i = 0; i < 5; i += 1) {
      const tt = i / 4;
      const yy = y0 + (y1 - y0) * tt;
      const phi = phi0 + Math.sin(tt * 7 + phi0 * 3) * 0.07;
      pts.push(new THREE.Vector3(Math.sin(phi) * (r + 0.1), yy, Math.cos(phi) * (r + 0.1)));
    }
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.11, 5),
      hotMat,
    );
    mesh.name = 'volcano-fissure';
    g.add(mesh);
  }

  // ---- glowing mouth frame and low warm light at the ground-level entrance ---
  const archPts = [
    new THREE.Vector3(-2.5, 0.15, 9.45), new THREE.Vector3(-2.52, 3.5, 9.35),
    new THREE.Vector3(-1.8, 5.55, 9.38), new THREE.Vector3(0, 6.45, 9.5),
    new THREE.Vector3(1.8, 5.55, 9.38), new THREE.Vector3(2.52, 3.5, 9.35),
    new THREE.Vector3(2.5, 0.15, 9.45),
  ];
  const arch = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 26, 0.14, 6),
    hotMat,
  );
  arch.name = 'volcano-mouth-arch';
  g.add(arch);
  // dark rock jamb blocks either side of the mouth, clear of the 4.7 m opening
  for (const sx of [-1, 1]) {
    g.add(boxMesh(0.8, 6.4, 0.9, 0x241b25, sx * 2.95, 3.2, 8.95, { shadow: false }));
    g.add(boxMesh(0.6, 1.0, 0.7, 0x382c37, sx * 2.9, 6.5, 8.9, { shadow: false }));
  }
  g.add(boxMesh(4.2, 0.5, 1.1, 0x241b25, 0, 6.85, 8.75, { shadow: false }));
  // scorched apron and a hot path of cracked lava from the plaza to the mouth
  const apron = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 20),
    new THREE.MeshBasicMaterial({ color: 0x3a1e13, transparent: true, opacity: 0.8 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.05, 9.2);
  g.add(apron);
  const hotPath = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 7.0),
    new THREE.MeshBasicMaterial({ map: lavaTex, toneMapped: false }),
  );
  hotPath.rotation.x = -Math.PI / 2;
  hotPath.position.set(0, 0.085, 12.6);
  hotPath.name = 'volcano-hot-path';
  g.add(hotPath);
  const mouthGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(7.0, 10.0),
    new THREE.MeshBasicMaterial({
      color: 0xff6a20, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }),
  );
  mouthGlow.rotation.x = -Math.PI / 2;
  mouthGlow.position.set(0, 0.075, 11.2);
  g.add(mouthGlow);

  // a low inner glow and a stronger crater glow. The phone keeps the emissive
  // lava materials and glow planes; the 48 m point light is skipped because it
  // shades every lit surface around the volcano for one local highlight.
  if (!opts.mobile) {
    const coreGlow = new THREE.PointLight(0xff6a22, 85, 48, 2);
    coreGlow.position.set(0, 24.5, 0);
    g.add(coreGlow);
  }

  // the name boards beside the mouth, facing the plaza with the opening
  for (const [text, bg, fg, bx, by] of [
    ['VOLCANO COVE', '#2a1010', '#ffb02e', -5.6, 5.0],
    ['KEEP OUT', '#2a1010', '#ff6a4a', 5.6, 3.6],
  ]) {
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(3.1, 0.8),
      new THREE.MeshBasicMaterial({ map: boardTexture(text, { bg, fg }) }),
    );
    board.position.set(bx, by, 11.0);
    g.add(board);
    g.add(boxMesh(0.12, by + 0.2, 0.12, THEME_COLORS.steelDark, bx, (by + 0.2) / 2, 11.05, { shadow: false }));
  }

  // ---- embers drifting up from the crater -------------------------------------
  const emberCount = 84;
  const emberPos = new Float32Array(emberCount * 3);
  const embers = [];
  for (let i = 0; i < emberCount; i += 1) {
    const a = rand() * Math.PI * 2;
    const r = 1.2 + rand() * 6.0;
    embers.push({
      x: Math.sin(a) * r, z: Math.cos(a) * r,
      y: 6 + rand() * 20, speed: 1.2 + rand() * 2.2,
      phase: rand() * Math.PI * 2, sway: 0.3 + rand() * 0.7,
    });
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberPoints = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      color: 0xffb24a, size: 0.2, transparent: true, opacity: 0.85,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }),
  );
  emberPoints.name = 'volcano-embers';
  g.add(emberPoints);

  root.add(g);
  return (dt, t) => {
    // the two trails visibly flow downhill and the hot path runs toward the mouth
    lavaTex.offset.x -= dt * 0.32;
    // throat bands and rim breathe gently
    const pulse = 0.82 + 0.18 * Math.sin(t * 1.8);
    hotMat.color.setRGB(1.0, 0.48 + 0.12 * pulse, 0.12);
    hotBright.color.setRGB(1.0, 0.68 + 0.12 * pulse, 0.24);
    // embers rise and loop back into the crater
    const arr = emberGeo.attributes.position.array;
    for (let i = 0; i < emberCount; i += 1) {
      const e = embers[i];
      e.y += dt * e.speed;
      if (e.y > 28) e.y = 6 + (e.y - 28);
      arr[i * 3] = e.x + Math.sin(t * 0.8 + e.phase) * e.sway;
      arr[i * 3 + 1] = e.y;
      arr[i * 3 + 2] = e.z + Math.cos(t * 0.65 + e.phase) * e.sway;
    }
    emberGeo.attributes.position.needsUpdate = true;
  };
}

/** The coaster round the volcano: a bright orange track with three lifts and a
 *  dip, so the volcano is the centre of its own little section. */
function buildVolcanoRacer(root) {
  return buildCoaster(root, VOLCANO_RACER, {
    id: 'volcano', driven: true, cars: 4,
    rail: 0xff8a2a,
    car: 0x2f4fb0,
    carAlt: 0xffc23e,
    segments: 260,
    lap: 30,
    gap: 0.014,
  });
}

/** The hot-air balloon from the first photograph, drifting over the park. */
function buildSkyBalloon(root) {
  const C = THEME_COLORS;
  const g = new THREE.Group();
  const envelope = new THREE.Mesh(new THREE.SphereGeometry(3.2, 18, 14), new THREE.MeshLambertMaterial({ map: balloonTexture() }));
  envelope.scale.y = 1.12;
  g.add(envelope);
  g.add(boxMesh(1.1, 0.8, 1.1, 0x8a5f34, 0, -3.9, 0));
  for (const sx of [-0.45, 0.45]) {
    for (const sz of [-0.45, 0.45]) {
      g.add(boxMesh(0.05, 1.1, 0.05, 0x3f3226, sx, -3.0, sz, { shadow: false }));
    }
  }
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: C.bulb }));
  flame.position.y = -2.4;
  g.add(flame);
  // two passengers in the basket, waving over the park
  rider(g, -0.24, -3.44, 0.05, 0.3, 0xff9ac4);
  rider(g, 0.24, -3.44, -0.05, -0.3, 0x2fb9c6);
  g.position.set(THEME_HUB.x + 40, 28, THEME_HUB.z);
  root.add(g);
  // the level gives this drawn balloon a kinematic body on the same table
  MOVING_RIDES.balloon = { group: g };
  return (dt, t) => {
    // a slow circuit of the hub, so the balloon drifts round the park
    const a = t * 0.05;
    g.position.set(THEME_HUB.x + Math.cos(a) * 40, 28 + Math.sin(t * 0.5) * 1.6, THEME_HUB.z + Math.sin(a) * 40);
    g.rotation.y = -a;
  };
}

/** Low hedges along the inner edge of the ring road, the way the first
 *  photograph edges its lawns. They are left open at the four gateways. */
function buildHedges(root) {
  const C = THEME_COLORS;
  for (let deg = 0; deg < 360; deg += 6) {
    let near = false;
    for (const spoke of [0, 90, 180, 270]) {
      const d = Math.abs(((deg - spoke + 540) % 360) - 180);
      if (180 - d < 16) near = true;
    }
    if (near) continue;
    const p = polar(THEME_RING - ROAD_HALF - 5.4, deg);
    const hedge = boxMesh(3.4, 1.0, 1.6, C.grass, p.x, 0.5, p.z, { shadow: false });
    hedge.rotation.y = -deg * RAD - Math.PI / 2;
    root.add(hedge);
  }
}

/** The fence, as posts and rails rather than a wall. */
function buildFence(root) {
  const C = THEME_COLORS;
  // two rails, as rings: a torus laid flat draws the whole circle in one mesh
  for (const y of [1.15, 0.62]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(THEME_FENCE_R, 0.07, 4, 190), mat(C.fence));
    rail.rotation.x = Math.PI / 2;
    rail.position.set(THEME_HUB.x, y, THEME_HUB.z);
    rail.castShadow = false;
    rail.receiveShadow = false;
    root.add(rail);
  }
  // posts every four degrees, with the gate left open on the west side
  for (let deg = 0; deg < 360; deg += 4) {
    if (Math.abs(deg - 180) < 12) continue;
    const p = polar(THEME_FENCE_R, deg);
    root.add(boxMesh(0.16, 1.3, 0.16, C.fence, p.x, 0.65, p.z, { shadow: false }));
  }
}

/* ------------------------------------------------------------ the outside */

/** A small seeded random, so the woods outside the fence are the same every
 *  time the level loads. */
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** The country past the fence: the field round the park, and then the far land
 *  from `distantLand` — rolling hills, a mountain range, the rivers out of it
 *  and the night haze. Everything past the field is drawn, never simulated, so
 *  it costs the physics world nothing. */
function buildBackdrop(scene, opts = {}) {
  // the field: one disc of tiled grass, tucked under the park floor. The far
  // land takes over from its edge, inside the flat band, so the two never show
  // a seam and the field never cuts across a river.
  const grassTex = makeGrassTexture('#34572a', 1024);
  // 30 m to the tile instead of 10: fewer repeats is what kills a visible grid,
  // and the mottle disc below carries the large-scale variation instead
  grassTex.repeat.set(9, 9);
  const field = new THREE.Mesh(
    new THREE.CircleGeometry(137, 80),
    new THREE.MeshLambertMaterial({
      map: grassTex,
      normalMap: reliefFrom(grassTex.image, 'theme-field', 1.8),
      normalScale: new THREE.Vector2(0.7, 0.7),
    }),
  );
  field.rotation.x = -Math.PI / 2;
  field.position.set(THEME_HUB.x, -0.08, THEME_HUB.z);
  field.receiveShadow = false;
  scene.add(field);

  // A second disc of soft tone about ninety metres across, over the same field:
  // no two parts of the park's grass look the same, so the tile below it never
  // reads as a repeat. It writes no depth, so it cannot hide the rides.
  const mottleTex = makeMottleTexture(512);
  mottleTex.repeat.set(2.9, 2.9);
  const mottle = new THREE.Mesh(
    new THREE.CircleGeometry(137, 64),
    new THREE.MeshLambertMaterial({
      map: mottleTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  mottle.rotation.x = -Math.PI / 2;
  mottle.position.set(THEME_HUB.x, -0.06, THEME_HUB.z);
  mottle.receiveShadow = false;
  scene.add(mottle);

  distantLand.build(scene, opts);
  buildDistantParks(scene, opts);
}

/**
 * The other parks on the far horizon: a safari park, a lagoon water park and a
 * world showcase, all past this park's fence and none of them reachable. They
 * exist for the out-of-bounds backdrop and nothing else, the way a real park's
 * neighbours stand on the skyline behind its own icons.
 *
 * Each one is built from forms that match what it is: a layered rock massif
 * with acacias and giraffes, spiral slide tubes that drop from a lit tower into
 * a turquoise lagoon, a globe on a fountain ring with a curving monorail beside
 * it. Everything is merged into one mesh in vertex colours with no light of its
 * own — no collider, no rigid body, no texture, one draw call for the whole
 * skyline. Shading comes from the vertex normal, so the forms keep their depth
 * at night, the warm lights are painted bright, and the fog walks the rest back
 * into the dark. Each landmark stands on its own patch of the far land, so none
 * of them floats or sinks into a hillside.
 */
function buildDistantParks(scene, opts = {}) {
  const parts = [];
  const mobile = !!opts.mobile;

  const paint = (geo, hex) => {
    const nrm = geo.getAttribute('normal');
    const base = new THREE.Color(hex);
    const c = new THREE.Color();
    const col = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < nrm.count; i += 1) {
      // the far parks are unlit at night, so the shading floor stays high and
      // the colours get a small lift: they read across the dark field instead
      // of sinking into it
      const lit = 0.78 + 0.22 * Math.max(0, nrm.getX(i) * 0.35 + nrm.getY(i) * 0.8 + nrm.getZ(i) * 0.22);
      c.copy(base).multiplyScalar(lit * 1.08);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(geo);
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const put = (geo, hex, x, y, z, ry = 0) => {
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    paint(geo, hex);
  };
  // a cylinder standing on its centre y
  const drum = (rBottom, rTop, h, seg, hex, x, y, z) =>
    put(new THREE.CylinderGeometry(rTop, rBottom, h, seg), hex, x, y, z);
  // a flattened disc: the pools, lawns and plazas of the far parks
  const disc = (r, h, seg, hex, x, y, z, sx = 1, sz = 1) => {
    const g = new THREE.CylinderGeometry(r, r * 1.02, h, seg);
    g.scale(sx, 1, sz);
    put(g, hex, x, y, z);
  };
  // a rounded tube along a list of [x, y, z] points; returns the curve so a
  // train or a row of posts can sit on it
  const tube = (pts, radius, hex, tubular = 40, radial = 8) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const geo = new THREE.TubeGeometry(
      curve,
      mobile ? Math.max(14, Math.round(tubular * 0.6)) : tubular,
      radius,
      mobile ? Math.max(5, radial - 2) : radial,
      false,
    );
    paint(geo, hex);
    return curve;
  };
  // the far land's own height under a point: every landmark is bedded into it
  const ground = (x, z) => distantLand.landHeight(x, z);

  /* ---- WILDERNESS LAND: a safari park, right of the gate sight line ---- */
  {
    const x = 236;
    const z = 76;
    const b = ground(x, z) - 0.3;
    const at = (dx, dy, dz) => [x + dx, b + dy, z + dz];

    // the savannah rise: a low grass disc beds the whole park into the land
    disc(33, 1.4, 14, 0x3f5c33, x, b + 0.4, z);

    // Pride Rock: a low massif of tilted slabs, grass-capped and moonlit
    const R = (w, h, d, hex, dx, dy, dz, ry = 0) => {
      const [px, py, pz] = at(dx, dy + h / 2, dz);
      put(box(w, h, d), hex, px, py, pz, ry);
    };
    R(50, 8, 30, 0x4f463c, 0, 0, 0, 0.06);
    R(42, 9, 24, 0x584d41, -3, 7, 2, -0.14);
    R(30, 8, 17, 0x615546, -7, 15, 2, 0.1);
    R(19, 7, 12, 0x6c5f4f, -9, 22, 3, -0.2);
    // the forward ledge the pride looks out from, with its grass cap
    R(15, 3.2, 8.6, 0x7b6d5b, -7, 28, 4, 0.12);
    R(12.5, 1.2, 6.4, 0x466338, -6.6, 31.2, 4, 0.12);
    // sleeping lions on the top ledge: two warm shapes low against the stone
    R(3.2, 1.3, 1.5, 0xc79c5e, -9.4, 32.4, 4.4, 0.1);
    R(1.6, 1.6, 1.6, 0xbb8d50, -7.3, 32.9, 4.6, 0.1);
    R(3.0, 1.3, 1.4, 0xc79c5e, -4.6, 32.4, 4.2, -0.3);
    R(1.5, 1.5, 1.5, 0xbb8d50, -6.1, 32.8, 4.1, -0.3);
    // fallen boulders at the foot of the rock, so the base is not a straight line
    for (const [dx, dz, r, hex] of [[-20, 12, 3.6, 0x5c5146], [-14, 15, 2.6, 0x655948], [12, 14, 3.0, 0x544a40], [20, 9, 4.2, 0x5e5347], [24, -4, 2.8, 0x574d42], [-25, -4, 3.2, 0x5f5448], [2, 16, 2.2, 0x665a4a]]) {
      const boulder = new THREE.SphereGeometry(r, 6, 4);
      boulder.scale(1.2, 0.75, 1);
      boulder.rotateY(dx);
      put(boulder, hex, x + dx, b + r * 0.42, z + dz);
    }
    // dark cracks down the face, so the rock reads as rock and not a box
    R(0.8, 7, 0.5, 0x3f3831, 8, 0.5, 15.3, 0.1);
    R(0.7, 7, 0.5, 0x3f3831, -8, 8, 14.2, -0.1);
    R(0.7, 6, 0.5, 0x443c34, 2, 16, 10.7, 0.16);

    // acacias: thin trunks under a flat, wide umbrella crown
    const acacia = (dx, dz, h) => {
      const tx = x + dx;
      const tz = z + dz;
      drum(0.62, 0.36, h, 6, 0x3a2e22, tx, b + h / 2, tz);
      const crown = new THREE.CylinderGeometry(6.4, 5.6, 1.7, 9);
      put(crown, 0x3f5a33, tx, b + h + 0.85, tz);
      const crown2 = new THREE.CylinderGeometry(4.2, 3.7, 1.5, 8);
      put(crown2, 0x487039, tx + 0.6, b + h + 2.0, tz - 0.3);
    };
    acacia(-26, 13, 8.5);
    acacia(-20, -20, 9.5);
    acacia(-34, -5, 7.5);
    acacia(27, -17, 8.5);
    acacia(32, 9, 7.0);
    acacia(-7, 25, 9.0);
    acacia(-16, 28, 7.0);

    // the safari lodge: stone walls, stepped thatch, a lit veranda and a room
    const lx = x + 23;
    const lz = z + 14;
    put(box(26, 5, 11), 0x62503b, lx, b + 2.5, lz);
    put(box(28, 1.8, 13), 0x6f5a3a, lx, b + 5.9, lz);
    put(box(22, 1.7, 9.4), 0x836c42, lx, b + 7.6, lz);
    put(box(15, 1.5, 6.2), 0x9a7e4c, lx, b + 9.1, lz);
    put(box(8, 1.2, 3.6), 0xb08f56, lx, b + 10.4, lz);
    // veranda: posts, a beam and the lit room behind them
    for (const dx of [-12, -6, 0, 6, 12]) {
      put(box(0.6, 4.4, 0.6), 0x3c2d1f, lx + dx, b + 2.2, lz + 6.4);
    }
    put(box(27, 0.6, 0.7), 0x3c2d1f, lx, b + 4.5, lz + 6.4);
    for (const dx of [-9, -3.2, 3.2, 9]) {
      put(box(3.0, 2.0, 0.3), 0xffd27a, lx + dx, b + 2.7, lz + 5.56);
    }
    put(box(2.0, 3.0, 0.4), 0xffe6ad, lx, b + 1.9, lz + 5.58);
    // the stone chimney at the lodge's east end
    put(box(1.8, 9.8, 1.8), 0x7d6a58, lx + 10, b + 6.0, lz - 2.4);

    // the waterhole: a dark pool ringed with pale mud, the moon lying on it
    const wx = x + 9;
    const wz = z - 23;
    disc(11, 0.5, 22, 0x4a5746, wx, b + 0.15, wz, 1, 0.72);
    disc(9.2, 0.5, 22, 0x18303c, wx, b + 0.32, wz, 1, 0.72);
    disc(2.2, 0.5, 12, 0x9dc3d8, wx - 2.2, b + 0.42, wz + 0.6, 1, 0.42);
    // a few boulders round the bank
    for (const [dx, dz, r] of [[-11, 2, 1.6], [9, 4, 1.3], [4, -8, 1.9], [-4, 8, 1.2]]) {
      const boulder = new THREE.SphereGeometry(r, 7, 5);
      boulder.scale(1.2, 0.8, 1);
      put(boulder, 0x6b6357, wx + dx, b + r * 0.6, wz + dz, dx);
    }

    // giraffes at the water's edge: long legs, a sloping body and a tall neck
    const giraffe = (dx, dz, h, flip) => {
      const gx = x + dx;
      const gz = z + dz;
      for (const lx2 of [-1.0, 1.0]) {
        for (const lz2 of [-0.7, 0.7]) {
          put(box(0.36, h * 0.46, 0.36), 0xa5824a, gx + lx2 * 1.1, b + h * 0.23, gz + lz2 * 0.5);
        }
      }
      put(box(2.6, 1.8, 1.5), 0xc39a58, gx, b + h * 0.52, gz);
      const neck = new THREE.CylinderGeometry(0.42, 0.62, h * 0.42, 6);
      neck.rotateZ(flip ? 0.4 : -0.4);
      put(neck, 0xc9a05e, gx + (flip ? -1.0 : 1.0), b + h * 0.81, gz);
      put(box(1.3, 0.8, 0.7), 0xd1a968, gx + (flip ? -1.9 : 1.9), b + h * 0.99, gz);
      const mane = new THREE.CylinderGeometry(0.16, 0.2, h * 0.36, 5);
      mane.rotateZ(flip ? 0.4 : -0.4);
      put(mane, 0x7e5f36, gx + (flip ? -1.4 : 1.4), b + h * 0.82, gz - 0.38);
    };
    giraffe(15, -9, 7.6, false);
    giraffe(20, -13, 6.6, true);

    // warm lanterns round the lodge and the waterhole, so the park reads at night
    for (const [dx, dz] of [[-17, 9], [11, 9], [13, 21], [-9, -12], [22, -7], [-22, -16]]) {
      put(box(0.4, 3.6, 0.4), 0x2e241a, x + dx, b + 1.8, z + dz);
      put(box(1.0, 1.0, 1.0), 0xffc46b, x + dx, b + 3.9, z + dz);
    }
  }

  /* ---- LAGOON LAND: a water park, left of the gate sight line ---- */
  {
    const x = 234;
    const z = -80;
    const b = ground(x, z) - 0.3;

    // the lagoon: a sand rim, a turquoise shelf and a deep middle, all oval
    disc(30, 0.6, 26, 0xa39a78, x, b + 0.2, z, 1, 0.8);
    disc(27.5, 0.6, 26, 0x35b6d0, x, b + 0.42, z, 1, 0.8);
    disc(23.5, 0.5, 26, 0x2199b8, x, b + 0.56, z, 1, 0.8);
    disc(14, 0.5, 22, 0x14758f, x, b + 0.7, z, 1, 0.8);
    // a pale foam ring where the surf turns over, and a sand island with palms
    const foam = new THREE.TorusGeometry(20.6, 0.45, 5, 34);
    foam.rotateX(Math.PI / 2);
    foam.scale(1, 1, 0.8);
    put(foam, 0xb9eef5, x, b + 0.84, z);
    disc(5.2, 0.9, 14, 0xb7ac8a, x + 5, b + 0.5, z + 4, 1, 0.8);

    // palms: a leaning trunk under a fan of drooping fronds
    const palm = (dx, dz, h, lean = 0) => {
      const px = x + dx;
      const pz = z + dz;
      const trunk = new THREE.CylinderGeometry(0.32, 0.55, h, 6);
      trunk.rotateZ(lean);
      put(trunk, 0x7a5e40, px, b + h / 2, pz);
      const topX = px - Math.sin(lean) * (h / 2);
      const topY = b + h / 2 + Math.cos(lean) * (h / 2);
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        const frond = new THREE.ConeGeometry(1.0, 4.6, 4);
        frond.rotateZ(-Math.PI / 2 - 0.32);
        frond.rotateY(a);
        frond.translate(topX + Math.cos(a) * 1.3, topY - 0.2, pz + Math.sin(a) * 1.3);
        paint(frond, i % 2 ? 0x3f7c4b : 0x356d42);
      }
      const nut = new THREE.SphereGeometry(0.8, 6, 4);
      put(nut, 0x6b5a2e, topX, topY - 0.3, pz);
    };
    palm(5, 4, 8.5, 0.14);
    palm(-31, -12, 9.0, -0.1);
    palm(-30, 16, 8.2, 0.08);
    palm(20, -24, 8.8, 0.12);
    palm(32, -18, 7.6, -0.12);
    palm(-14, 27, 8.0, 0.1);
    palm(14, 27, 7.4, -0.08);

    // the slide tower: a cool shaft with lit decks, a bright hood and a flag
    const tx = x - 7;
    const tz = z + 3;
    // the base station with a thatched roof
    put(box(13, 6, 10), 0x7b5f43, tx, b + 3, tz);
    const baseRoof = new THREE.ConeGeometry(9.4, 3.4, 4);
    baseRoof.rotateY(Math.PI / 4);
    baseRoof.scale(1.15, 1, 0.9);
    put(baseRoof, 0xb18a50, tx, b + 7.6, tz);
    const TH = 34;
    drum(2.6, 2.1, TH, 12, 0xc7d5e2, tx, b + TH / 2, tz);
    // lit bands up the shaft, so the tower reads at night
    for (let i = 1; i <= 4; i += 1) {
      drum(2.56 - i * 0.06, 2.5 - i * 0.06, 0.5, 12, 0xa6f0ff, tx, b + i * 7.4, tz);
    }
    // the top deck, a rail round it, the hood and the flag
    drum(6.6, 7.0, 1.3, 14, 0xe8f1f8, tx, b + TH + 0.6, tz);
    const rail = new THREE.TorusGeometry(6.8, 0.28, 4, 20);
    rail.rotateX(Math.PI / 2);
    put(rail, 0xb9e6f2, tx, b + TH + 2.2, tz);
    put(new THREE.ConeGeometry(7.6, 4.4, 8), 0xff8a4a, tx, b + TH + 4.0, tz);
    put(box(0.5, 5.5, 0.5), 0xd9e2ea, tx, b + TH + 7.6, tz);
    put(box(2.8, 1.6, 0.2), 0xffd166, tx + 1.4, b + TH + 9.6, tz);

    // two flumes off the top deck: spiral tubes, one turquoise and one orange,
    // with support posts down to the lawn
    const flume = (turns, drop, r0, r1, start, hex, dir) => {
      const pts = [];
      for (let i = 0; i <= 7; i += 1) {
        const k = i / 7;
        const ang = start + dir * turns * k * Math.PI * 2;
        const rr = r0 + (r1 - r0) * k;
        pts.push([tx + Math.cos(ang) * rr, b + drop * (1 - k) + 1.2, tz + Math.sin(ang) * rr]);
      }
      tube(pts, 1.5, hex, 46, 8);
      // a pale lip where the flume meets the pool
      const end = pts[pts.length - 1];
      const lip = new THREE.TorusGeometry(1.7, 0.38, 5, 12);
      lip.rotateX(Math.PI / 2);
      put(lip, 0xd8f6fb, end[0], end[1] - 0.4, end[2]);
      // two slim posts under the run
      for (const k of [0.42, 0.72]) {
        const p = pts[Math.round(k * 7)];
        drum(0.36, 0.3, p[1] - b, 6, 0x8f9aa6, p[0], b + (p[1] - b) / 2, p[2]);
      }
    };
    flume(0.85, 31, 3.2, 12.5, 0.6, 0x2cc6d6, 1);
    flume(0.7, 28, 3.2, 11, 3.6, 0xf2a13a, -1);

    // the wave pool: a broad lit basin with lane lines and a pale deck
    const px2 = x + 20;
    const pz2 = z + 8;
    put(box(32, 0.7, 22), 0xc4d3da, px2, b + 0.35, pz2);
    put(box(28, 0.7, 18), 0x37b4cf, px2, b + 0.55, pz2);
    for (let i = -1; i <= 1; i += 1) {
      put(box(1.6, 0.72, 16), 0xa8e9f4, px2 + i * 8, b + 0.6, pz2);
    }
    for (let i = 0; i < 3; i += 1) {
      put(box(26, 0.85, 0.9), 0xd9f6fa, px2, b + 0.64, pz2 - 5 + i * 5);
    }

    // the lazy river: a flat blue ring on a sandy bank to the south
    const bank = new THREE.TorusGeometry(13.4, 1.8, 5, 28);
    bank.rotateX(Math.PI / 2);
    bank.scale(1.25, 1, 1);
    put(bank, 0xa7a07e, x + 4, b + 0.35, z - 30);
    const river = new THREE.TorusGeometry(11, 2.1, 6, 28);
    river.rotateX(Math.PI / 2);
    river.scale(1.25, 1, 1);
    put(river, 0x2c9fbb, x + 4, b + 0.68, z - 30);

    // parasols with loungers, spaced round the lagoon
    const parasol = (dx, dz, hex) => {
      const sx2 = x + dx;
      const sz2 = z + dz;
      const h = 3.6;
      drum(0.22, 0.22, h, 6, 0xd7e2ea, sx2, b + h / 2, sz2);
      put(new THREE.ConeGeometry(3.4, 1.9, 8), hex, sx2, b + h + 1.1, sz2);
      put(box(2.6, 0.5, 1.1), 0xe8e2d2, sx2 + 1.4, b + 0.35, sz2 + 0.4, 0.3);
    };
    parasol(-33, 10, 0xf07a46);
    parasol(16, 26, 0xf2cf6a);
    parasol(-26, -19, 0xf2cf6a);
    parasol(33, -10, 0xf07a46);
    parasol(4, 27, 0x37c6d8);

    // the gates: two posts and a lit arch, facing the park
    const gx2 = x - 33;
    for (const dz of [-6, 6]) put(box(1.1, 9, 1.1), 0xc9d6e2, gx2, b + 4.5, z + dz);
    put(box(1.2, 1.4, 13), 0xd9e8f2, gx2, b + 9.6, z);
    for (let i = -3; i <= 3; i += 1) {
      put(box(0.4, 0.7, 0.7), 0xffd27a, gx2 - 0.7, b + 8.6, z + i * 1.7);
    }
  }

  /* ---- WORLD SHOWCASE: the globe, its fountain plaza and a monorail ---- */
  {
    const x = 258;
    const z = -56;
    const b = ground(x, z) - 0.3;

    // the plaza: a round pool and a pale stone rim, with the globe over it
    disc(31, 1.2, 30, 0x7f8b99, x, b + 0.6, z, 1, 0.85);
    disc(28.4, 0.8, 30, 0x1e7290, x, b + 1.35, z, 1, 0.85);
    const rim = new THREE.TorusGeometry(30.2, 1.0, 5, 34);
    rim.rotateX(Math.PI / 2);
    rim.scale(1, 1, 0.85);
    put(rim, 0xb8c2ce, x, b + 1.25, z);

    // the plinth, then the globe: a cool blue shell that reads as a building,
    // not a second moon, with lit seams along its meridians and latitudes
    drum(18, 20, 6, 22, 0x4d596b, x, b + 3, z);
    drum(13, 14.6, 6, 20, 0x5d6b80, x, b + 9, z);
    drum(21, 21.6, 1.4, 22, 0x8a98a8, x, b + 12.2, z);
    const R = 21;
    const CY = b + 12.2 + 0.6 + R;
    put(new THREE.SphereGeometry(R, mobile ? 18 : 30, mobile ? 12 : 20), 0xa3b7cd, x, CY, z);
    const seam = (ry, rx) => {
      const t = new THREE.TorusGeometry(R + 0.55, 0.55, 5, mobile ? 26 : 40);
      if (rx) t.rotateX(rx);
      if (ry) t.rotateY(ry);
      put(t, 0x8fe6ff, x, CY, z);
    };
    seam(0, Math.PI / 2);
    seam(0, 0);
    seam(Math.PI / 3, 0);
    seam((2 * Math.PI) / 3, 0);
    for (const lat of [0.66, -0.66]) {
      const lr = Math.cos(lat) * (R + 0.45);
      const ly = CY + Math.sin(lat) * (R + 0.45);
      const ring = new THREE.TorusGeometry(lr, 0.5, 5, mobile ? 24 : 36);
      ring.rotateX(Math.PI / 2);
      put(ring, 0x8fe6ff, x, ly, z);
    }
    // gold finial and needle on the north pole
    drum(1.6, 0.7, 2.2, 8, 0xd9c27a, x, CY + R + 0.8, z);
    drum(0.28, 0.28, 7, 6, 0xe6d391, x, CY + R + 5.2, z);

    // the fountain: eight arcs of lit water off the plaza rim
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const ca = Math.cos(a);
      const sa = Math.sin(a) * 0.85;
      const ex = x + ca * 25.0;
      const ez = z + sa * 25.0;
      const ix = x + ca * 20.4;
      const iz = z + sa * 20.4;
      tube(
        [[ex, b + 1.6, ez], [(ex + ix) / 2, b + 7.2, (ez + iz) / 2], [ix, b + 2.2, iz]],
        0.42, 0xcfeefb, 14, 5,
      );
    }

    // a columned hall on the right: pale columns, a lit band behind them, a
    // gilt entablature and a dark hipped roof with a lit rosette on its face
    const qx = x + 35;
    const qz = z + 13;
    const qb = b + 0.4;
    put(box(15, 6.5, 22), 0x77869a, qx, qb + 3.25, qz);
    for (let i = 0; i < 7; i += 1) {
      drum(0.5, 0.42, 5.6, 8, 0xd6dde6, qx - 8, qb + 2.8, qz - 9 + i * 3);
    }
    put(box(0.5, 0.8, 22), 0xffd08a, qx - 7.72, qb + 4.4, qz);
    for (let i = 0; i < 5; i += 1) {
      put(box(0.35, 2.4, 1.4), 0xffe0a0, qx - 7.66, qb + 1.6, qz - 7 + i * 3.5);
    }
    put(box(17.4, 1.3, 24.4), 0xb6a07a, qx - 0.6, qb + 7.1, qz);
    put(box(19.4, 0.8, 26.4), 0x3f4d62, qx - 0.6, qb + 8.15, qz);
    const roof1 = new THREE.ConeGeometry(15.6, 4.4, 4);
    roof1.rotateY(Math.PI / 4);
    roof1.scale(0.95, 1, 1.25);
    put(roof1, 0x36445a, qx - 0.6, qb + 10.6, qz);
    put(box(1.6, 1.6, 1.6), 0xffe6ad, qx - 9.4, qb + 7.1, qz);

    // and a pagoda on the left: three timber tiers, each under a teal roof
    const gx3 = x - 33;
    const gz3 = z - 12;
    let py = qb;
    for (const [body, roofR, bh, rh] of [[16, 14.6, 5.2, 2.4], [11, 10.4, 3.6, 2.2], [7, 7.0, 3.0, 2.0]]) {
      put(box(body, bh, body), 0x8a5040, gx3, py + bh / 2, gz3);
      put(box(body + 0.4, 1.0, body * 0.66), 0xffd08a, gx3, py + bh - 1.4, gz3);
      put(box(body * 0.66, 1.0, body + 0.4), 0xffd08a, gx3, py + bh - 1.4, gz3);
      const roof = new THREE.ConeGeometry(roofR, rh, 4);
      roof.rotateY(Math.PI / 4);
      put(roof, 0x355a63, gx3, py + bh + rh / 2, gz3);
      py += bh + rh - 0.4;
    }
    drum(0.3, 0.3, 3.2, 6, 0xd9c27a, gx3, py + 1.4, gz3);
    put(new THREE.SphereGeometry(0.8, 8, 6), 0xe6c87a, gx3, py + 1.6, gz3);

    // the monorail: a curving beam on pylons past the globe, a warm strip
    // under it, and a three-car train sliding along the curve
    const mx = x + 42;
    const beamPts = [];
    for (let i = 0; i <= 10; i += 1) {
      const k = i / 10;
      const bx2 = mx + Math.sin(k * Math.PI) * 4;
      const bz2 = -132 + k * 216;
      beamPts.push([bx2, ground(bx2, bz2) + 12 + k * 3, bz2]);
    }
    const curve = tube(beamPts, 1.15, 0xd6dee8, 64, 8);
    const under = beamPts.map(([px3, py3, pz3]) => [px3, py3 - 1.35, pz3]);
    tube(under, 0.38, 0xffc46b, 64, 5);
    for (let i = 1; i <= 5; i += 1) {
      const p = curve.getPointAt(i / 6);
      const g0 = ground(p.x, p.z);
      drum(1.1, 0.7, p.y - g0, 8, 0x95a1b0, p.x, g0 + (p.y - g0) / 2, p.z);
      put(box(4.2, 0.6, 1.2), 0xc9d3df, p.x, p.y - 1.2, p.z);
    }
    const carAt = (t, hex) => {
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const ry = Math.atan2(tan.x, tan.z);
      const body = new THREE.BoxGeometry(2.8, 2.6, 7.2);
      body.rotateY(ry);
      put(body, hex, p.x, p.y + 2.2, p.z);
      const strip = new THREE.BoxGeometry(2.86, 0.9, 5.6);
      strip.rotateY(ry);
      put(strip, 0xffd98a, p.x, p.y + 2.4, p.z);
      const roof = new THREE.BoxGeometry(2.3, 0.5, 6.6);
      roof.rotateY(ry);
      put(roof, 0xaeb9c6, p.x, p.y + 3.75, p.z);
    };
    carAt(0.5, 0xe9eff5);
    carAt(0.535, 0xe9eff5);
    carAt(0.57, 0xf2f6fa);
  }

  const geo = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (!geo) return;
  // no scene fog here: the night fog is a near-black navy, and at ~280 m it
  // pulled the whole far skyline halfway into the dark. The haze bands in
  // distantLand already tie the parks to the hills without dimming them.
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  mesh.name = 'distant-parks';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  scene.add(mesh);
}

/* ------------------------------------------------------------- the extras */

/** A painted board: the sign above a stall, the name over the manor door. */
function boardTexture(text, { bg = '#241d2a', fg = '#ffb02e' } = {}) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);
  g.strokeStyle = fg;
  g.lineWidth = 7;
  g.strokeRect(9, 9, 494, 110);
  g.fillStyle = fg;
  g.font = 'bold 58px system-ui, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A gable roof with its ridge along local X. One mesh, flat-shaded, so the
 *  manor can have several offset peaks and a deliberately uneven skyline. */
function gableMesh(w, span, h, color, x, y, z, opts = {}) {
  const hw = w / 2;
  const hd = span / 2;
  const v = new Float32Array([
    // south slope
    -hw, 0, hd, hw, 0, hd, hw, h, 0,
    -hw, 0, hd, hw, h, 0, -hw, h, 0,
    // north slope
    hw, 0, -hd, -hw, 0, -hd, -hw, h, 0,
    hw, 0, -hd, -hw, h, 0, hw, h, 0,
    // west gable end
    -hw, 0, -hd, -hw, 0, hd, -hw, h, 0,
    // east gable end
    hw, 0, hd, hw, 0, -hd, hw, h, 0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, flatShading: true }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = opts.rotY || 0;
  mesh.rotation.z = opts.rotZ || 0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = opts.name || 'manor-gable';
  return mesh;
}

/** A warm gradient for the light spilling out of the manor door: bright toward
 *  the threshold (u = 1) and fading into the path to the west. */
function doorSpillTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, 'rgba(255,140,30,0)');
  grad.addColorStop(0.35, 'rgba(255,160,45,0.18)');
  grad.addColorStop(0.72, 'rgba(255,196,86,0.58)');
  grad.addColorStop(1, 'rgba(255,230,150,0.96)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // soft falloff across the width so the spill reads as a pool of light
  const side = g.createLinearGradient(0, 0, 0, 128);
  side.addColorStop(0, 'rgba(0,0,0,0.55)');
  side.addColorStop(0.25, 'rgba(0,0,0,0)');
  side.addColorStop(0.75, 'rgba(0,0,0,0)');
  side.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = side;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The bright warm interior seen through the open manor doors. */
function doorGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#c76a1c');
  grad.addColorStop(0.32, '#ffc247');
  grad.addColorStop(0.6, '#fff09a');
  grad.addColorStop(1, '#ffd65c');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 128);
  // a darker frame at the top corners, so it reads as a lit room and not a flat card
  const v = g.createLinearGradient(0, 0, 64, 0);
  v.addColorStop(0, 'rgba(70,25,8,0.6)');
  v.addColorStop(0.25, 'rgba(70,25,8,0)');
  v.addColorStop(0.75, 'rgba(70,25,8,0)');
  v.addColorStop(1, 'rgba(70,25,8,0.6)');
  g.fillStyle = v;
  g.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The haunted manor: crooked gables, one tall chimney, an open arched porch
 *  with a warm bright doorway, uneven windows and one moving silhouette.
 *  Drawn in its own frame and placed at MANOR's position and yaw, so the porch
 *  faces the sling exactly as the colliders and the doorway trigger do. */
function buildManor(root, opts = {}) {
  const g = new THREE.Group();
  g.name = 'haunted-manor';
  g.position.set(MANOR.x, 0, MANOR.z);
  g.rotation.y = MANOR.yaw;
  // the house is built around its own centre: x runs from the porch (neg) to the
  // back wall (pos), z from the right side (neg) to the left side (pos)
  const x = 0;
  const z = 0;
  const front = MANOR_FRONT;
  const O = MANOR_OPEN;
  const C = MANOR_CHIMNEY;
  const wall = 0x46362f;
  const trim = 0x7a6252;
  const stone = 0x7b6a60;
  const roofC = 0x392f45;
  const roofD = 0x47394a;
  const darkWood = 0x33201a;

  const doorTop = O.threshold + O.height;
  const wallX = front + O.wall / 2;
  const sideLen = 5.5 - O.halfW;
  const sideMid = (5.5 + O.halfW) / 2;
  const backX = 7.5;

  // ---- house shell: solid walls either side of a real doorway tunnel ---------
  for (const sz of [-1, 1]) {
    g.add(boxMesh(O.wall, 8, sideLen, wall, wallX, 4, z + sz * sideMid));
    g.add(boxMesh(backX - front - O.wall, 8, 0.5, wall, (front + O.wall + backX) / 2, 4, z + sz * 5.25));
    g.add(boxMesh(0.3, 0.55, sideLen + 0.15, stone, front - 0.1, 0.275, z + sz * sideMid, { shadow: false }));
  }
  g.add(boxMesh(O.wall, 8 - doorTop, O.halfW * 2, wall, wallX, (8 + doorTop) / 2, z));
  g.add(boxMesh(0.5, 8, 11, wall, backX - 0.25, 4, z));
  g.add(boxMesh(15.5, 0.34, 11.5, trim, x, 8.06, z, { shadow: false }));

  // ---- crooked roofline: long leaning ridge, two offset gables and a tilted tower
  g.add(gableMesh(15.9, 12.0, 4.9, roofC, x, 8.1, z, { rotZ: 0.035, rotY: 0.02, name: 'manor-roof-main' }));
  g.add(gableMesh(4.5, 7.0, 5.9, roofD, x - 4.2, 8.12, z - 0.9, { rotZ: 0.055, rotY: -0.06, name: 'manor-gable-left' }));
  g.add(gableMesh(5.4, 6.0, 5.0, roofC, x + 4.1, 8.14, z + 2.2, { rotZ: -0.045, rotY: 0.10, name: 'manor-gable-right' }));
  g.add(cylMesh(2.3, 12, wall, x + 6.4, 6, z + 3.6, 10));
  const towerRoof = coneMesh(2.9, 5.2, roofC, x + 6.4, 14.9, z + 3.6, 10);
  towerRoof.rotation.z = 0.10;
  towerRoof.rotation.x = -0.06;
  g.add(towerRoof);
  g.add(boxMesh(0.16, 1.4, 0.16, THEME_COLORS.gold, x + 6.72, 17.9, z + 3.75));

  // ---- one tall crooked chimney, high above every gable; its flue is the exit
  const stackShades = [0x33262f, 0x3c2c36, 0x32242c, 0x392a34];
  const stack = [
    { w: 1.56, h: 4.2, dx: 0.0 }, { w: 1.4, h: 4.1, dx: -0.12 },
    { w: 1.22, h: 4.1, dx: 0.08 }, { w: 1.06, h: 3.6, dx: 0.04 },
  ];
  let stackY = 8.1;
  stack.forEach((seg, i) => {
    g.add(boxMesh(seg.w, seg.h, seg.w, stackShades[i], C.x + seg.dx, stackY + seg.h / 2, C.z, {
      rotZ: i % 2 ? -0.018 : 0.018,
    }));
    stackY += seg.h;
    if (i < stack.length - 1) {
      g.add(boxMesh(seg.w + 0.34, 0.32, seg.w + 0.34, trim, C.x + seg.dx * 0.6, stackY, C.z, { shadow: false }));
    }
  });
  g.add(boxMesh(1.9, 0.48, 1.9, 0x3a2b30, C.x, C.top - 0.32, C.z));
  g.add(boxMesh(1.46, 0.26, 1.46, trim, C.x, C.top - 0.68, C.z, { shadow: false }));
  const flue = new THREE.Mesh(new THREE.CircleGeometry(0.52, 16), new THREE.MeshBasicMaterial({ color: 0xff7a24 }));
  flue.rotation.x = -Math.PI / 2;
  flue.position.set(C.x, C.top - 0.05, C.z);
  g.add(flue);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.12, 6, 20), new THREE.MeshBasicMaterial({ color: 0xc9a8ff }));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(C.x, C.top + 0.1, C.z);
  g.add(rim);
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 0.7),
    new THREE.MeshBasicMaterial({ map: boardTexture('EXIT') }),
  );
  exitSign.rotation.y = -Math.PI / 2;
  exitSign.position.set(C.x - 0.62, C.top - 1.15, C.z);
  g.add(exitSign);

  // ---- windows: frames, sills and uneven, mostly dim panes --------------------
  const windowMatCache = new Map();
  const paneMat = (color) => {
    if (!windowMatCache.has(color)) windowMatCache.set(color, new THREE.MeshBasicMaterial({ color }));
    return windowMatCache.get(color);
  };
  const addWindow = (wy, wz, w, h, color) => {
    g.add(boxMesh(0.12, h + 0.28, w + 0.28, 0x211716, front - 0.1, wy, wz, { shadow: false }));
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paneMat(color));
    pane.rotation.y = -Math.PI / 2;
    pane.position.set(front - 0.175, wy, wz);
    g.add(pane);
    // glazing bars and a stone sill
    g.add(boxMesh(0.05, h, 0.065, 0x1a1112, front - 0.2, wy, wz, { shadow: false }));
    g.add(boxMesh(0.05, 0.065, w, 0x1a1112, front - 0.2, wy, wz, { shadow: false }));
    g.add(boxMesh(0.26, 0.12, w + 0.5, trim, front - 0.12, wy - h / 2 - 0.14, wz, { shadow: false }));
  };
  // upper storey: five windows, only the middle one holds the moving silhouette
  const upper = [
    [-4.15, 0.92, 1.55, 0x2a1a16],
    [-2.35, 1.0, 1.65, 0x6a411f],
    [-0.35, 1.5, 2.05, 0x9c5d21],
    [1.55, 0.95, 1.55, 0x3a2419],
    [3.35, 1.0, 1.65, 0x7a4a1d],
  ];
  for (const [wz, w, h, color] of upper) addWindow(6.25, z + wz, w, h, color);
  // lower storey: four dim windows flank the bright doorway
  const lower = [
    [-4.35, 0.85, 1.5, 0x5c371c],
    [-3.0, 0.8, 1.6, 0x8a541f],
    [3.0, 0.8, 1.6, 0x2b1b16],
    [4.35, 0.85, 1.5, 0x6f431e],
  ];
  for (const [wz, w, h, color] of lower) addWindow(2.8, z + wz, w, h, color);

  // the tower's window, dim amber like the rest of the house
  g.add(boxMesh(0.25, 1.75, 1.2, 0x211716, x + 4.075, 9.5, z + 3.6, { shadow: false }));
  const towerPane = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.35), paneMat(0x8a521f));
  towerPane.rotation.y = -Math.PI / 2;
  towerPane.position.set(x + 3.94, 9.5, z + 3.6);
  g.add(towerPane);
  g.add(boxMesh(0.3, 0.12, 1.35, trim, x + 3.98, 8.75, z + 3.6, { shadow: false }));

  // one moving silhouette behind the middle upper window
  const silhouette = new THREE.Group();
  silhouette.name = 'manor-silhouette';
  const shade = new THREE.MeshBasicMaterial({ color: 0x150d13 });
  const silBody = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), shade);
  silBody.scale.set(1.0, 1.65, 1);
  silBody.rotation.y = -Math.PI / 2;
  const silHead = new THREE.Mesh(new THREE.CircleGeometry(0.185, 12), shade);
  silHead.position.y = 0.55;
  silHead.rotation.y = -Math.PI / 2;
  silhouette.add(silBody, silHead);
  silhouette.position.set(front - 0.215, 6.12, z - 0.35);
  g.add(silhouette);

  // ---- open arched porch, two shallow steps and the warm bright doorway -------
  for (const sz of [-1, 1]) {
    g.add(boxMesh(0.6, 0.36, 0.6, stone, front - 2.6, 0.18, z + sz * 2.6));
    g.add(boxMesh(0.38, 3.6, 0.38, trim, front - 2.6, 1.98, z + sz * 2.6));
    g.add(boxMesh(0.66, 0.26, 0.66, stone, front - 2.6, 3.5, z + sz * 2.6));
  }
  // rounded stone arch across the two porch posts, with a lighter keystone
  for (let i = 0; i < 9; i += 1) {
    const t = (i - 4) / 4;
    const az = z + t * 2.6;
    const ay = 3.62 + 1.36 * Math.sqrt(Math.max(0, 1 - t * t));
    g.add(boxMesh(0.5, i === 4 ? 0.56 : 0.38, i === 4 ? 0.58 : 0.74, i === 4 ? 0x8b7a68 : stone, front - 2.6, ay, az));
  }
  // a low iron crest over the arch finishes the porch without hiding the
  // upper windows, the sign or the moving silhouette behind them
  g.add(boxMesh(0.14, 0.62, 0.14, 0x2a1f1c, front - 2.6, 5.34, z, { shadow: false }));
  g.add(boxMesh(0.16, 0.14, 0.7, 0x2a1f1c, front - 2.6, 5.64, z, { shadow: false }));
  g.add(boxMesh(0.18, 4.5, 0.24, trim, front - 2.74, 2.25, z - 2.76));
  g.add(boxMesh(0.18, 4.5, 0.24, trim, front - 2.74, 2.25, z + 2.76));
  // two steps, matched to their colliders above
  g.add(boxMesh(2.6, 0.14, 4.2, stone, front - 1.3, 0.07, z));
  g.add(boxMesh(1.6, 0.28, 3.6, 0x7b6a60, front - 0.8, 0.14, z));
  for (const sz of [-1, 1]) {
    g.add(boxMesh(0.34, 0.48, 0.34, trim, front - 0.08, 2.2, z + sz * (O.halfW + 0.18)));
    g.add(boxMesh(0.46, 0.18, 0.46, stone, front - 0.08, 4.42, z + sz * (O.halfW + 0.18)));
  }

  // the doorway itself: a bright yellow room seen down a short hall
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(O.halfW * 2, O.height),
    new THREE.MeshBasicMaterial({ map: doorGlowTexture(), toneMapped: false }),
  );
  glow.name = 'manor-door-glow';
  glow.rotation.y = -Math.PI / 2;
  glow.position.set(front + O.wall - 0.07, O.threshold + O.height / 2, z);
  g.add(glow);
  // open door leaves, hinged at the jambs and swung out toward the porch
  for (const sz of [-1, 1]) {
    const leaf = new THREE.Group();
    leaf.position.set(front - 0.04, O.threshold, z + sz * O.halfW);
    leaf.rotation.y = -sz * 1.28;
    leaf.add(boxMesh(0.13, 3.38, 1.56, darkWood, 0, 1.69, -sz * 0.78));
    leaf.add(boxMesh(0.17, 0.2, 1.44, 0x3b2a21, 0, 0.55, -sz * 0.78, { shadow: false }));
    leaf.add(boxMesh(0.17, 0.2, 1.44, 0x3b2a21, 0, 2.78, -sz * 0.78, { shadow: false }));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd8a33c }));
    knob.position.set(-0.11, 1.7, -sz * 1.38);
    leaf.add(knob);
    g.add(leaf);
  }

  // amber light spilling across both steps and out onto the path
  const spillTex = doorSpillTexture();
  const spillAt = (w, d, px, py, pz, opacity) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({
        map: spillTex, transparent: true, opacity, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false,
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(px, py, pz);
    m.name = 'manor-door-spill';
    g.add(m);
    return m;
  };
  spillAt(3.3, 5.2, front - 3.75, 0.065, z, 0.9);
  spillAt(1.05, 3.9, front - 2.1, 0.145, z, 0.92);
  spillAt(1.62, 3.5, front - 0.8, 0.285, z, 0.95);

  // the hanging lamp in the porch arch and the name board over the door
  g.add(boxMesh(0.06, 0.42, 0.06, 0x2a1f1c, front - 2.6, 4.82, z, { shadow: false }));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  lamp.position.set(front - 2.6, 4.54, z);
  g.add(lamp);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 0.64),
    new THREE.MeshBasicMaterial({ map: boardTexture('OUCH MANOR') }),
  );
  sign.rotation.y = -Math.PI / 2;
  sign.position.set(front - 0.075, 4.56, z);
  g.add(sign);

  // a real warm lamp in front of the entrance on desktop; mobile keeps the
  // unlit spill planes and the bright doorway so the frame budget stays small
  if (!opts.mobile) {
    const warm = new THREE.PointLight(0xffb347, 52, 24, 2);
    warm.position.set(front - 0.5, 2.5, z);
    g.add(warm);
  }

  root.add(g);
  return (dt, t) => {
    // one silhouette drifts slowly across the middle upper window and bobs
    silhouette.position.z = z - 0.35 + Math.sin(t * 0.55) * 0.3;
    silhouette.position.y = 6.12 + Math.sin(t * 0.9) * 0.045;
    silhouette.rotation.z = Math.sin(t * 0.55) * 0.045;
    // the porch lamp and the flue ember breathe gently, never flashing
    const soft = 0.94 + 0.06 * Math.sin(t * 2.2);
    lamp.scale.setScalar(soft);
    flue.material.color.setRGB(1.0, 0.44 + 0.06 * Math.sin(t * 3.3), 0.12);
  };
}

/** The lawns: four grass quadrants round the fountain plaza, and four bands under
 *  the tents and the big rides. Each one is a ring sector, so grass curves with
 *  the park. The gaps between the sectors are the four paved gateways. */
const LAWNS = [];
for (const band of [{ r0: 16, r1: 46 }, { r0: 70, r1: 100 }]) {
  for (const from of [11, 101, 191, 281]) {
    LAWNS.push({ ...band, from, to: from + 68 });
  }
}

/** Grass panels under one material, with world-space UVs so the tile is the same
 *  size on every lawn. One mesh, one draw call. */
function buildLawns(root) {
  const pos = [];
  const uv = [];
  const idx = [];
  let v = 0;
  const Y = 0.018;
  const TILE = 6;
  const SEG = 16;
  for (const l of LAWNS) {
    for (let i = 0; i < SEG; i += 1) {
      const a0 = (l.from + (l.to - l.from) * (i / SEG)) * RAD;
      const a1 = (l.from + (l.to - l.from) * ((i + 1) / SEG)) * RAD;
      const x0 = THEME_HUB.x + Math.cos(a0) * l.r0;
      const z0 = THEME_HUB.z + Math.sin(a0) * l.r0;
      const x1 = THEME_HUB.x + Math.cos(a0) * l.r1;
      const z1 = THEME_HUB.z + Math.sin(a0) * l.r1;
      const x2 = THEME_HUB.x + Math.cos(a1) * l.r1;
      const z2 = THEME_HUB.z + Math.sin(a1) * l.r1;
      const x3 = THEME_HUB.x + Math.cos(a1) * l.r0;
      const z3 = THEME_HUB.z + Math.sin(a1) * l.r0;
      pos.push(x0, Y, z0, x1, Y, z1, x2, Y, z2, x3, Y, z3);
      uv.push(x0 / TILE, z0 / TILE, x1 / TILE, z1 / TILE, x2 / TILE, z2 / TILE, x3 / TILE, z3 / TILE);
      idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
      v += 4;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // the park's own lawn: blades, shade and wildflower flecks on a smaller tile,
  // so the grass still has detail where the player stands on it
  const tex = makeLawnTexture();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const lawn = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
    map: tex,
    color: 0xd7e2d0,
    normalMap: reliefFrom(tex.image, 'theme-lawn', 2),
    normalScale: new THREE.Vector2(0.8, 0.8),
    side: THREE.DoubleSide,
  }));
  lawn.receiveShadow = true;
  root.add(lawn);
}

/** One tuft: three blades on a two-sided triangle each, so a clump costs three
 *  triangles and still reads as grass from any side. */
function tuftGeometry() {
  const parts = [];
  for (let i = 0; i < 3; i += 1) {
    const a = (i / 3) * Math.PI * 2 + 0.35;
    const bx = Math.cos(a) * 0.045;
    const bz = Math.sin(a) * 0.045;
    const tipX = Math.cos(a) * 0.12;
    const tipZ = Math.sin(a) * 0.12;
    const sx = Math.cos(a + Math.PI / 2) * 0.085;
    const sz = Math.sin(a + Math.PI / 2) * 0.085;
    const h = 0.26 + i * 0.06;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      bx - sx, 0, bz - sz,
      bx + sx, 0, bz + sz,
      tipX, h, tipZ,
    ], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    parts.push(g);
  }
  return mergeGeometries(parts);
}

/** The flower colours of the park's beds: bright enough to read at night. */
const LAWN_FLOWERS = [
  [1.0, 0.42, 0.58], [1.0, 0.82, 0.3], [1.0, 0.98, 0.88], [0.72, 0.52, 1.0],
  [1.0, 0.55, 0.22], [0.95, 0.3, 0.7], [0.55, 0.85, 1.0], [1.0, 0.95, 0.45],
];

/**
 * The lawn dressing: tufts of grass over every lawn, drifts of wildflowers, and
 * eight round flower beds with a stone kerb. Three instanced draws for the lot,
 * so the grass is detailed without costing a draw call per clump.
 */
function buildLawnDetail(root) {
  const r = rng(605);
  const tufts = [];
  const flowers = [];

  const onLawn = (pad) => {
    const l = LAWNS[Math.floor(r() * LAWNS.length)];
    const a = (l.from + 3 + r() * (l.to - l.from - 6)) * RAD;
    const rad = l.r0 + pad + r() * (l.r1 - l.r0 - pad * 2);
    return { x: THEME_HUB.x + Math.cos(a) * rad, z: THEME_HUB.z + Math.sin(a) * rad };
  };

  // ---- tufts: dense near the paths, thinning out across the lawn
  for (let i = 0; i < 4200; i += 1) {
    const p = onLawn(0.9);
    tufts.push({ x: p.x, z: p.z, s: 0.6 + r() * 0.7, rot: r() * 6.283 });
  }

  // ---- wildflowers: drifts of one colour, the way they seed themselves
  for (let c = 0; c < 72; c += 1) {
    const centre = onLawn(3.5);
    const colour = LAWN_FLOWERS[Math.floor(r() * LAWN_FLOWERS.length)];
    const spread = 1.5 + r() * 2.8;
    const n = 12 + Math.floor(r() * 18);
    for (let i = 0; i < n; i += 1) {
      const a = r() * 6.283;
      const d = Math.sqrt(r()) * spread;
      flowers.push({
        x: centre.x + Math.cos(a) * d,
        z: centre.z + Math.sin(a) * d,
        h: 0.22 + r() * 0.26,
        s: 0.85 + r() * 0.5,
        c: colour,
      });
    }
  }

  // ---- the beds: a soil disc, a stone kerb, and a full planting of flowers
  const beds = [
    [45, 31], [135, 31], [225, 31], [315, 31],
    [65, 86], [155, 86], [245, 86], [335, 86],
  ];
  for (const [deg, rad] of beds) {
    const p = polar(rad, deg);
    const soil = cylMesh(2.3, 0.24, 0x3b2f22, p.x, 0.12, p.z, 24);
    root.add(soil);
    const kerb = new THREE.Mesh(new THREE.TorusGeometry(2.32, 0.15, 6, 26), mat(0x9d9384));
    kerb.rotation.x = Math.PI / 2;
    kerb.position.set(p.x, 0.22, p.z);
    root.add(kerb);
    const colour = LAWN_FLOWERS[Math.floor(r() * LAWN_FLOWERS.length)];
    for (let i = 0; i < 92; i += 1) {
      const a = r() * 6.283;
      const d = Math.sqrt(r()) * 2.1;
      flowers.push({
        x: p.x + Math.cos(a) * d,
        z: p.z + Math.sin(a) * d,
        h: 0.3 + r() * 0.34,
        s: 1.0 + r() * 0.45,
        c: r() > 0.72 ? LAWN_FLOWERS[Math.floor(r() * LAWN_FLOWERS.length)] : colour,
      });
    }
    // a ring of tufts round the kerb, so the bed sits in the grass
    for (let i = 0; i < 22; i += 1) {
      const a = r() * 6.283;
      const d = 2.5 + r() * 0.7;
      tufts.push({ x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, s: 0.9 + r() * 0.6, rot: r() * 6.283 });
    }
  }

  // ---- one instanced draw per kind of thing
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const tuftMesh = new THREE.InstancedMesh(
    tuftGeometry(),
    new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
    tufts.length,
  );
  for (let i = 0; i < tufts.length; i += 1) {
    const t = tufts[i];
    dummy.position.set(t.x, 0.02, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.set(1.3, t.s, 1.3);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);
    const k = 0.5 + r() * 0.5;
    tint.setRGB(0.12 * k + 0.06, 0.46 * k + 0.2, 0.09 * k + 0.05);
    tuftMesh.setColorAt(i, tint);
  }
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  tuftMesh.frustumCulled = false;
  tuftMesh.name = 'lawn-tufts';
  root.add(tuftMesh);

  const stemMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.012, 0.02, 0.42, 3),
    new THREE.MeshLambertMaterial({ color: 0x3f6f33 }),
    flowers.length,
  );
  const headMesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.09, 0),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    flowers.length,
  );
  for (let i = 0; i < flowers.length; i += 1) {
    const f = flowers[i];
    const stemH = 0.42 * f.h * 2.0;
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(f.x, stemH * 0.5, f.z);
    dummy.scale.set(1, f.h * 2.0, 1);
    dummy.updateMatrix();
    stemMesh.setMatrixAt(i, dummy.matrix);

    dummy.position.set(f.x, stemH + 0.02, f.z);
    dummy.rotation.set(f.h * 4, f.s * 3, f.h * 2);
    dummy.scale.setScalar(f.s);
    dummy.updateMatrix();
    headMesh.setMatrixAt(i, dummy.matrix);
    tint.setRGB(f.c[0], f.c[1], f.c[2]);
    headMesh.setColorAt(i, tint);
  }
  stemMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
  stemMesh.frustumCulled = false;
  headMesh.frustumCulled = false;
  stemMesh.name = 'flower-stems';
  headMesh.name = 'flower-heads';
  root.add(stemMesh, headMesh);

  return { tufts: tufts.length, flowers: flowers.length };
}

/**
 * Every tree in the park, worked out once: where it stands, its size, its turn
 * and its leaf tone. The instanced wood and the breakable props both read this
 * table, so the tree the player hits is the tree the player sees.
 */
const PARK_TREES = (() => {
  // on the inner lawns and the outer band, on their own angles, so the trees
  // ring the park instead of lining a road
  const spots = [
    [24, 30], [34, 52], [26, 140], [38, 155], [24, 215], [34, 245], [26, 310], [38, 330],
    [21, 68], [21, 112], [21, 190], [21, 250], [21, 292], [21, 350],
    [78, 16], [88, 8], [78, 68], [88, 76], [78, 112], [88, 122], [78, 160], [88, 168],
    [78, 200], [88, 208], [78, 248], [88, 256], [78, 296], [88, 302], [78, 340], [88, 348],
  ].map(([r, deg]) => { const p = polar(r, deg); return [p.x, p.z]; });
  const r = rng(7);
  return spots.map(([x, z], i) => {
    const s = 0.85 + r() * 0.5;
    const rot = r() * Math.PI;
    return { index: i, x, z, s, rot, leaf: i % 3 === 0 ? 0x356b30 : 0x3f7a37 };
  });
})();

/** The two instanced meshes of the wood, kept so one tree can be taken out. */
let parkTreeWood = null;
/** Each tree's standing matrix, so a retry puts the broken ones back. */
let parkTreeBase = null;

/** Trees inside the fence, on the lawns and along the boulevard: one instanced
 *  pair of meshes for the whole wood. */
function buildParkTrees(root) {
  const count = PARK_TREES.length;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.26, 0.36, 2.4, 6), mat(0x6b4a2f), count);
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(2.1, 6.4, 7), mat(0x46823a), count);
  const dummy = new THREE.Object3D();
  const base = { trunks: [], leaves: [] };
  for (const tree of PARK_TREES) {
    const { s, x, z, index: i } = tree;
    dummy.rotation.y = tree.rot;
    dummy.scale.set(s, s, s);
    dummy.position.set(x, 1.2 * s, z);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    base.trunks[i] = dummy.matrix.clone();
    dummy.position.y = 4.2 * s;
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
    base.leaves[i] = dummy.matrix.clone();
  }
  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;
  trunks.castShadow = true;
  leaves.castShadow = true;
  root.add(trunks);
  root.add(leaves);
  parkTreeWood = { trunks, leaves };
  parkTreeBase = base;
}

/** A tree that has been hit hard is gone from the wood: its instance is drawn at
 *  nothing, and the debris carries the trunk and crown away. */
function hideParkTree(i) {
  if (!parkTreeWood) return;
  const gone = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
  parkTreeWood.trunks.setMatrixAt(i, gone);
  parkTreeWood.leaves.setMatrixAt(i, gone);
  parkTreeWood.trunks.instanceMatrix.needsUpdate = true;
  parkTreeWood.leaves.instanceMatrix.needsUpdate = true;
}

/** A broken tree stands again: its own matrix back in both instanced meshes. */
function showParkTree(i) {
  if (!parkTreeWood || !parkTreeBase || !parkTreeBase.trunks[i]) return;
  parkTreeWood.trunks.setMatrixAt(i, parkTreeBase.trunks[i]);
  parkTreeWood.leaves.setMatrixAt(i, parkTreeBase.leaves[i]);
  parkTreeWood.trunks.instanceMatrix.needsUpdate = true;
  parkTreeWood.leaves.instanceMatrix.needsUpdate = true;
}

/**
 * The park's trees as props: a fixed trunk and a crown the body can really hit.
 * Each prop points at its instanced tree, so a break takes that one tree out of
 * the wood without touching the rest.
 */
function createBreakableTrees(RAPIER, world) {
  const out = [];
  for (const tree of PARK_TREES) {
    const s = tree.s;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(tree.x, 0, tree.z),
    );
    const boxes = [
      { offset: { x: 0, y: 1.2 * s, z: 0 }, half: { x: 0.28 * s, y: 1.2 * s, z: 0.28 * s } },
      { offset: { x: 0, y: 3.9 * s, z: 0 }, half: { x: 1.5 * s, y: 1.5 * s, z: 1.5 * s } },
    ];
    // the same layer and the same collision events every other level's prop has,
    // or the solver would stop the body on a tree that never reports the hit
    const colliders = boxes.map((b) =>
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(b.half.x, b.half.y, b.half.z)
          .setTranslation(b.offset.x, b.offset.y, b.offset.z)
          .setFriction(0.9)
          .setRestitution(0.05)
          .setCollisionGroups(0x00010007)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
        body,
      ),
    );
    out.push({
      id: `parkTree${tree.index}`,
      type: 'tree',
      name: 'TREE',
      pos: { x: tree.x, y: 0, z: tree.z },
      kinematic: true,
      density: 14,
      bonus: 150,
      color: tree.leaf,
      boxes,
      body,
      colliders,
      // the wood is already drawn instanced: no second tree is built here
      hidden: true,
      treeIndex: tree.index,
      hideVisual: () => hideParkTree(tree.index),
      crownY: 3.9 * s,
      scale: s,
    });
  }
  return out;
}

/** The teacup ride's shell: a striped platform, a canopy and eight cups that
 *  follow the physics state every frame, so what is drawn is where the colliders
 *  actually are. */
const teacupMeshes = [];

function teacupWedgeTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#f7f1e4';
  g.fillRect(0, 0, S, S);
  const wedges = 16;
  for (let i = 0; i < wedges; i += 1) {
    if (i % 2) continue;
    g.fillStyle = i % 4 === 0 ? '#ffd7e4' : '#cfe9f2';
    g.beginPath();
    g.moveTo(S / 2, S / 2);
    g.arc(S / 2, S / 2, S * 0.72, (i / wedges) * Math.PI * 2, ((i + 1) / wedges) * Math.PI * 2);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildTeacups(root) {
  const g = new THREE.Group();
  g.name = 'teacups';
  const { x, z, radius, ring, cups } = TEACUPS;
  const C = THEME_COLORS;

  // the base drum, the striped deck on top of it, and the centre pillar
  g.add(cylMesh(radius - 0.15, 0.5, 0xe6dfd1, x, 0.25, z, 40));
  const deck = new THREE.Mesh(
    new THREE.CircleGeometry(radius - 0.2, 44),
    new THREE.MeshLambertMaterial({ map: teacupWedgeTexture() }),
  );
  deck.rotation.x = -Math.PI / 2;
  deck.position.set(x, 0.52, z);
  deck.receiveShadow = true;
  g.add(deck);
  g.add(cylMesh(0.95, 3.6, C.steel, x, 2.3, z, 14));
  g.add(cylMesh(1.25, 0.4, C.gold, x, 4.2, z, 14));

  // no canopy over the cups: the player has to see the cups from the sling to
  // aim into one, so the ride stays open to the sky
  g.add(cylMesh(0.18, 2.4, C.gold, x, 5.0, z, 8));
  g.add(coneMesh(0.5, 1.1, C.gold, x, 6.7, z, 8));
  // a low rail round the platform, so the ride reads as its own place
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    g.add(boxMesh(0.14, 0.9, 0.14, C.steelDark, x + Math.cos(a) * (radius + 1.1), 0.45, z + Math.sin(a) * (radius + 1.1), { shadow: false }));
  }
  const railRing = new THREE.Mesh(new THREE.TorusGeometry(radius + 1.1, 0.07, 6, 40), mat(C.steel));
  railRing.rotation.x = Math.PI / 2;
  railRing.position.set(x, 0.9, z);
  g.add(railRing);

  // eight cups. The group origin is the cup's own centre; its height is set to
  // match the physics floor, so a body that lands on the collider sits on the paint
  const tones = [0xe0457e, 0x2fb9c6, 0xf0a41d, 0x7c4bd0, 0x3fb05f, 0xe0457e, 0x2fb9c6, 0xf0a41d];
  for (let i = 0; i < cups; i += 1) {
    const cup = new THREE.Group();
    const tone = tones[i % tones.length];
    cup.add(cylMesh(2.05, 0.2, 0xf2ece0, 0, 0.6, 0, 18)); // saucer
    cup.add(cylMesh(1.86, 0.16, 0xf7f2e8, 0, 0.7, 0, 18)); // inner floor
    const shell = new THREE.Mesh(
      new THREE.CylinderGeometry(1.98, 1.8, 1.25, 20, 1, true),
      new THREE.MeshLambertMaterial({ color: tone, side: THREE.DoubleSide }),
    );
    shell.position.y = 1.35;
    shell.castShadow = true;
    cup.add(shell);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.96, 0.09, 8, 24), mat(0xfdf8ee));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.97;
    cup.add(rim);
    // the handle, on the outside of the cup
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.11, 8, 14, Math.PI), mat(0xfdf8ee));
    handle.position.set(1.98, 1.35, 0);
    handle.rotation.z = Math.PI / 2;
    cup.add(handle);
    cup.position.set(x + Math.cos((i / cups) * Math.PI * 2) * ring, 0, z + Math.sin((i / cups) * Math.PI * 2) * ring);
    g.add(cup);
    // two riders in the cup, so it is full when the player lands in it
    rider(cup, -0.62, 0.88, 0.2, 0.4, i % 2 ? 0x2fb9c6 : 0xff9ac4);
    rider(cup, 0.62, 0.88, -0.15, -0.4, i % 3 ? 0xf0a41d : 0x7c4bd0);
    teacupMeshes[i] = cup;
    // five parts per cup, merged in the cup's own space: still spins as one
    mergeDressing(cup, { local: true });
  }

  mergeDressing(g, { local: true, keep: new Set(teacupMeshes) });
  root.add(g);
}

/** Keep the cup meshes on the colliders they belong to. */
function updateTeacupMeshes() {
  for (let i = 0; i < teacupMeshes.length; i += 1) {
    const cup = teacupMeshes[i];
    const state = teacups.cups[i];
    if (!cup || !state) continue;
    cup.position.x = state.x;
    cup.position.z = state.z;
    cup.rotation.y = -state.rot;
  }
}

/** Food trucks on the boulevard: body, awning, wheels and a painted roof sign. */
function buildFoodTrucks(root) {
  foodTruckMeshes.length = 0;
  for (const truck of FOOD_TRUCKS) {
    const g = new THREE.Group();
    g.position.set(truck.x, 0, truck.z);
    // the truck's serving hatch is its local +Z side, so it is turned to face
    // in across the road from wherever it is parked
    g.rotation.y = truck.rot ?? (truck.z > 0 ? Math.PI : 0);
    g.name = `food-truck-${truck.sign.toLowerCase()}`;

    g.add(boxMesh(5.2, 2.4, 2.2, 0xf3efe4, 0, 1.6, 0));
    g.add(boxMesh(5.24, 0.5, 2.24, truck.color, 0, 2.98, 0, { shadow: false }));
    g.add(boxMesh(1.7, 1.9, 2.1, 0xe4dfd3, 3.1, 1.25, 0));
    g.add(boxMesh(1.1, 0.7, 0.08, 0x1b2530, 3.2, 2.0, 1.06, { shadow: false }));
    // serving hatch and its awning
    g.add(boxMesh(2.7, 1.0, 0.06, 0x3a2b1e, -0.5, 1.95, 1.13, { shadow: false }));
    // a warm strip and a counter edge, so the hatch reads as a lit galley rather
    // than a black hole cut in the side
    g.add(boxMesh(2.4, 0.07, 0.04, 0xffe0a3, -0.5, 2.4, 1.16, { shadow: false }));
    g.add(boxMesh(2.5, 0.08, 0.14, 0xd9cbb4, -0.5, 1.44, 1.2, { shadow: false }));
    const awning = boxMesh(2.9, 0.12, 1.2, truck.color, -0.5, 2.55, 1.6);
    awning.rotation.x = -0.26;
    g.add(awning);
    for (const sx of [-1.5, 1.5]) {
      for (const sz of [-1, 1]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 10), mat(0x23272c));
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(sx, 0.46, sz * 1.02);
        g.add(wheel);
      }
    }
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 0.75),
      new THREE.MeshBasicMaterial({ map: boardTexture(truck.sign, { bg: '#1a1418', fg: '#ffe9b8' }) }),
    );
    sign.rotation.y = Math.PI / 2;
    sign.position.set(-1.4, 3.3, 1.14);
    g.add(sign);
    root.add(g);
    foodTruckMeshes.push(g);
  }
}

/** Explosions reach a truck, never the other way round: a blast or a fast body
 *  within reach sets one off, and only that one. */
function boomTrucks(p, scale = 1) {
  const out = [];
  for (let i = 0; i < FOOD_TRUCKS.length; i += 1) {
    const st = foodTruckState[i];
    if (!st || st.broken) continue;
    const truck = FOOD_TRUCKS[i];
    const reach = 4.0 + 2.0 * scale;
    const dx = p.x - truck.x;
    const dz = p.z - truck.z;
    if (dx * dx + dz * dz > reach * reach) continue;
    if (p.y < -2 || p.y > 7) continue;
    st.broken = true;
    const g = foodTruckMeshes[i];
    if (g) g.visible = false;
    // the truck leaves a gap too: the body goes with it
    const body = foodTruckBodies[i];
    if (body && truckWorld) {
      truckWorld.removeRigidBody(body);
      foodTruckBodies[i] = null;
    }
    out.push({ id: st.id, x: truck.x, y: 2.2, z: truck.z, sign: truck.sign, points: st.points });
  }
  return out;
}

function resetFoodTrucks() {
  for (let i = 0; i < foodTruckState.length; i += 1) {
    const wasBroken = foodTruckState[i].broken;
    foodTruckState[i].broken = false;
    if (wasBroken && truckWorld) addTruckBody(i);
  }
  for (const g of foodTruckMeshes) g.visible = true;
}

/* ---- the second phase: the rides, shops, food and things to smash ---------- */

/**
 * A drop tower: four legs, a braced mast, and a ring of seats that climbs to the
 * top and then lets go. The seats are drawn and timed here; the tower is solid,
 * so a body that lands on the collar has something to stand on.
 */
function buildDropTower(root) {
  const C = THEME_COLORS;
  const { x, z, rot } = NEW_LAND.drop;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  g.name = 'drop-tower';

  // the base: a slab, a ring of boarding planking and a low queue rail
  g.add(boxMesh(7.4, 0.4, 7.4, 0x757d86, 0, 0.2, 0, { shadow: false }));
  g.add(cylMesh(3.2, 0.5, C.steel, 0, 0.5, 0, 16));
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + 0.2;
    g.add(boxMesh(0.12, 0.9, 0.12, C.fence, Math.cos(a) * 5.4, 0.45, Math.sin(a) * 5.4, { shadow: false }));
  }

  // the legs and their bracing, so the mast reads as lattice from the lawn
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(boxMesh(0.42, 33, 0.42, 0xe4e9ef, sx * 2.1, 16.9, sz * 2.1));
    }
  }
  for (let y = 4.5; y < 32; y += 4.5) {
    g.add(boxMesh(4.9, 0.22, 0.22, 0xb9c3cd, 0, y, 2.1, { shadow: false }));
    g.add(boxMesh(4.9, 0.22, 0.22, 0xb9c3cd, 0, y, -2.1, { shadow: false }));
    g.add(boxMesh(0.22, 0.22, 4.9, 0xb9c3cd, 2.1, y, 0, { shadow: false }));
    g.add(boxMesh(0.22, 0.22, 4.9, 0xb9c3cd, -2.1, y, 0, { shadow: false }));
  }

  // the head, its red cap and two beacons
  g.add(boxMesh(5.0, 1.2, 5.0, C.steelDark, 0, 33.9, 0));
  g.add(coneMesh(1.5, 2.4, C.tentA, 0, 35.7, 0, 10));
  for (const sx of [-1, 1]) {
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff5a4a }));
    beacon.position.set(sx * 2.6, 34.1, 0);
    g.add(beacon);
  }

  // the seat ring: eight seats round a sleeve that climbs and drops
  const cabin = new THREE.Group();
  g.add(cabin);
  cabin.add(cylMesh(2.4, 0.35, 0x39424c, 0, 0, 0, 16));
  cabin.add(cylMesh(0.6, 2.0, 0xb9c3cd, 0, 1.0, 0, 10));
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    const seat = new THREE.Group();
    seat.position.set(Math.cos(a) * 2.0, 0, Math.sin(a) * 2.0);
    seat.rotation.y = -a + Math.PI / 2;
    seat.add(boxMesh(0.9, 0.22, 0.75, C.tentC, 0, 0.26, 0));
    seat.add(boxMesh(0.9, 0.8, 0.14, C.tentC, 0, 0.62, 0.34));
    for (const sx of [-0.3, 0.3]) {
      seat.add(boxMesh(0.1, 0.9, 0.1, C.steelDark, sx, 0.75, -0.3, { shadow: false }));
    }
    // a rider on every seat but one, the empty one the player is meant to take
    if (i !== 5) rider(seat, 0, 0.42, -0.02, 0, [0xff6b4a, 0x2fb9c6, 0xff9ac4, 0x3fb05f][i % 4]);
    cabin.add(seat);
  }
  cabin.add(cylMesh(2.55, 0.22, 0xf3eee2, 0, 1.28, 0, 16));
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU + 0.4;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.set(Math.cos(a) * 2.5, 1.12, Math.sin(a) * 2.5);
    cabin.add(bulb);
  }

  // the name at the foot of the tower, turned toward the path
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.15),
    new THREE.MeshBasicMaterial({ map: boardTexture('FREE FALL', { bg: '#241d2a', fg: '#ff5a4a' }) }),
  );
  sign.position.set(0, 3.2, -3.95);
  sign.rotation.y = Math.PI;
  g.add(sign);

  // each seat is merged in its own space, then kept: the seat transforms sit in
  // a nested group, and a merge at cabin level would collapse them onto the axis
  const seats = cabin.children.filter((child) => child.isGroup);
  for (const seat of seats) mergeDressing(seat, { local: true });
  mergeDressing(cabin, { local: true, keep: new Set(seats) });
  mergeDressing(g, { local: true, keep: new Set([cabin]) });
  // the seat ring climbs and drops on the scene clock: the level gives it a body
  MOVING_RIDES.drop = { group: g, cabin };
  root.add(g);

  // the ride's clock: climb for ten seconds, hang, drop, then settle
  let clock = 0;
  return (dt) => {
    clock = (clock + dt) % 16;
    let y;
    if (clock < 10) {
      y = 2.0 + (clock / 10) * 24;
    } else if (clock < 10.8) {
      y = 26.0;
    } else if (clock < 11.9) {
      const k = (clock - 10.8) / 1.1;
      y = 26.0 - (1 - (1 - k) * (1 - k)) * 24;
    } else {
      const k = Math.max(0, 1 - (clock - 11.9) / 2.2);
      y = 2.0 + Math.abs(Math.sin((clock - 11.9) * 7)) * 0.4 * k;
    }
    cabin.position.y = y;
  };
}

/**
 * A dodgem rink: a low wall round a painted floor, a striped canopy on posts and
 * six cars that run round each other. The wall is solid, so a body can be thrown
 * into the rink and bounce off it.
 */
function buildDodgem(root) {
  const C = THEME_COLORS;
  const { x, z, rot } = NEW_LAND.dodgem;
  const R = 8.2;
  const PANELS = 12;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  g.name = 'dodgem';

  g.add(cylMesh(R + 0.4, 0.34, 0x39424c, 0, 0.17, 0, 28));
  g.add(cylMesh(R, 0.12, 0x5a636d, 0, 0.4, 0, 28));
  const paint = new THREE.Mesh(new THREE.RingGeometry(R - 0.75, R - 0.25, 32), mat(C.gold));
  paint.rotation.x = -Math.PI / 2;
  paint.position.y = 0.47;
  g.add(paint);

  // the wall, open at panel 9 so the way in faces the hub
  for (let i = 0; i < PANELS; i += 1) {
    const a = (i / PANELS) * TAU + 0.13;
    if (i !== 9) {
      const panel = boxMesh(3.4, 0.85, 0.16, i % 2 ? 0xf3eee2 : C.tentB, Math.cos(a) * R, 0.82, Math.sin(a) * R, { shadow: false });
      panel.rotation.y = -Math.PI / 2 - a;
      g.add(panel);
    }
    g.add(boxMesh(0.18, 4.6, 0.18, C.steelDark, Math.cos(a) * (R + 0.15), 2.3, Math.sin(a) * (R + 0.15), { shadow: false }));
  }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.15, 0.09, 6, 40), mat(C.steel));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 4.6;
  g.add(rim);
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(R + 1.7, 2.6, PANELS, 1, true),
    new THREE.MeshLambertMaterial({ map: tentStripeTexture(C.tentB), side: THREE.DoubleSide }),
  );
  canopy.position.y = 5.9;
  canopy.castShadow = true;
  g.add(canopy);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 0.9),
    new THREE.MeshBasicMaterial({ map: boardTexture('DODGEM', { bg: '#241d2a', fg: '#7ad7e6' }) }),
  );
  sign.position.set(0, 4.0, -R - 0.25);
  sign.rotation.y = Math.PI;
  g.add(sign);

  // six cars, each on its own lane and its own way round
  const traffic = new THREE.Group();
  g.add(traffic);
  const cars = [];
  const tones = [C.tentA, C.tentB, C.tentC, C.tentD, 0x3fb05f, 0xf7f2e8];
  for (let i = 0; i < 6; i += 1) {
    const car = new THREE.Group();
    car.add(boxMesh(1.9, 0.45, 1.3, tones[i], 0, 0.55, 0));
    car.add(boxMesh(1.7, 0.1, 1.15, 0x2f3a44, 0, 0.8, 0, { shadow: false }));
    car.add(boxMesh(0.7, 0.7, 0.2, 0x2f3a44, 0, 0.95, 0.55, { shadow: false }));
    for (const sx of [-0.65, 0.65]) {
      for (const sz of [-0.5, 0.5]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.22, 8), mat(0x23272c));
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(sx, 0.26, sz);
        car.add(wheel);
      }
    }
    car.add(boxMesh(0.06, 1.5, 0.06, C.steel, 0, 1.5, -0.45, { shadow: false }));
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
    spark.position.set(0, 2.3, -0.45);
    car.add(spark);
    // a driver, so the dodgem floor is a ride and not a car park
    rider(car, 0, 0.86, -0.05, 0, tones[(i + 3) % tones.length]);
    traffic.add(car);
    cars.push({ car, phase: i * 1.05, r: 3.2 + (i % 3) * 0.95, dir: i % 2 ? 1 : -1 });
  }

  let clock = 0;
  const update = (dt) => {
    clock += dt;
    for (const item of cars) {
      const a = clock * 0.5 * item.dir + item.phase;
      item.    // the wheels (radius 0.26, centre 0.26) rest on the drawn rink floor top 0.46
    car.position.set(Math.cos(a) * item.r, 0.46, Math.sin(a) * item.r);
      item.car.rotation.y = item.dir > 0 ? -a - Math.PI / 2 : -a + Math.PI / 2;
    }
  };
  update(0);

  for (const item of cars) mergeDressing(item.car, { local: true });
  mergeDressing(traffic, { local: true, keep: new Set(cars.map((c) => c.car)) });
  mergeDressing(g, { local: true, keep: new Set([traffic]) });
  // the six cars are drawn here and given a kinematic body by the level, so a
  // thrown body meets the car it can see instead of passing through it
  MOVING_RIDES.dodgem = { group: g, cars };
  root.add(g);
  return update;
}

/**
 * The funhouse: a crooked box with a clown's open mouth for a door. The mouth is
 * a real gap in the wall, so a body can be thrown in and the inside is visible
 * from the path.
 */
function buildFunhouse(root) {
  const C = THEME_COLORS;
  const { x, z, rot } = NEW_LAND.funhouse;
  const W = 9;
  const D = 7;
  const H = 6.4;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  g.name = 'funhouse';

  g.add(boxMesh(W, 0.3, D, 0x6b5a4a, 0, 0.15, 0, { shadow: false }));
  // side walls lean out a little, so the house looks built in a hurry
  for (const sx of [-1, 1]) {
    const wall = boxMesh(0.3, H, D, sx > 0 ? C.tentA : C.tentB, sx * (W / 2), H / 2, 0);
    wall.rotation.z = sx * 0.05;
    g.add(wall);
  }
  g.add(boxMesh(W, H, 0.32, C.tentD, 0, H / 2, D / 2));
  // the front, in two panels with the mouth between them
  for (const sx of [-1, 1]) {
    g.add(boxMesh(W / 2 - 1.15, H, 0.34, C.tentC, sx * (W / 4 + 0.55), H / 2, -D / 2));
  }
  g.add(boxMesh(2.3, 1.5, 0.34, C.tentC, 0, H - 0.75, -D / 2));
  // the mouth: a dark opening, a row of teeth and a tongue-red floor
  g.add(boxMesh(2.25, 2.2, 0.12, 0x140f14, 0, 1.1, -D / 2 + 0.03, { shadow: false }));
  g.add(boxMesh(2.25, 0.18, 1.4, 0xa8404a, 0, 0.36, -D / 2 + 0.6, { shadow: false }));
  for (let i = 0; i < 5; i += 1) {
    const tooth = coneMesh(0.13, 0.34, 0xf7f2e8, -0.8 + i * 0.4, 2.06, -D / 2 - 0.08, 6);
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  }
  // the roof: two slabs meeting at a ridge, so the house has a silhouette
  for (const sz of [-1, 1]) {
    const slab = boxMesh(W + 0.7, 0.24, D / 2 + 0.5, sz > 0 ? C.tentD : C.tentB, 0, H + 0.55, sz * (D / 4));
    slab.rotation.x = -sz * 0.34;
    g.add(slab);
  }
  g.add(boxMesh(W + 0.8, 0.26, 0.3, C.gold, 0, H + 1.2, 0, { shadow: false }));
  // the clown's head sits on the roof line, leaning over the mouth
  const FACE = H + 0.5;
  const face = new THREE.Mesh(new THREE.SphereGeometry(2.0, 16, 12), mat(0xfbf6ea));
  face.position.set(0, FACE, -D / 2 + 0.5);
  face.scale.set(1.15, 1, 0.62);
  g.add(face);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), mat(0xf7f2e8));
    eye.position.set(sx * 0.64, FACE + 0.55, -D / 2 - 0.55);
    g.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), mat(0x1b2530));
    pupil.position.set(sx * 0.64, FACE + 0.55, -D / 2 - 0.8);
    g.add(pupil);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), mat(0xd2452c));
  nose.position.set(0, FACE, -D / 2 - 0.85);
  g.add(nose);
  const grin = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.13, 8, 16, Math.PI), mat(0xd2452c));
  grin.position.set(0, FACE - 0.55, -D / 2 - 0.72);
  grin.rotation.z = Math.PI;
  g.add(grin);
  // hair: five tufts on the crown, and a crooked chimney behind
  for (let i = 0; i < 5; i += 1) {
    const tuft = coneMesh(0.26, 0.7, i % 2 ? C.tentA : C.tentC, -1.2 + i * 0.6, FACE + 1.9, -D / 2 + 0.6, 6);
    tuft.rotation.z = (i - 2) * 0.22;
    g.add(tuft);
  }
  const stack = boxMesh(1.1, 3.2, 1.1, C.tentB, -2.6, H + 1.4, D / 2 - 1.6);
  stack.rotation.z = 0.12;
  g.add(stack);
  // the name over the roof, on two posts
  for (const sx of [-1, 1]) {
    g.add(boxMesh(0.14, 4.4, 0.14, C.steelDark, sx * 2.0, H + 2.5, 1.4, { shadow: false }));
  }
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.2),
    new THREE.MeshBasicMaterial({ map: boardTexture('FUNHOUSE', { bg: '#2a1c2f', fg: '#ffd75e' }) }),
  );
  sign.position.set(0, H + 4.4, 1.32);
  sign.rotation.y = Math.PI;
  sign.rotation.z = 0.05;
  g.add(sign);
  const signBack = sign.clone();
  signBack.rotation.y = 0;
  signBack.position.z = 1.48;
  g.add(signBack);
  // the inside: a bright mirror wall and a barrel, so the room is not a hole
  g.add(boxMesh(6.2, 2.8, 0.18, 0xcfe9f2, 0, 1.9, D / 2 - 0.35, { shadow: false }));
  g.add(cylMesh(0.5, 1.1, 0x8a5f34, -1.6, 0.85, 1.0, 10));
  g.add(cylMesh(0.5, 1.1, 0x8a5f34, 1.6, 0.85, 1.0, 10));

  root.add(g);
}

/** The souvenir shop: a warm front with glass, an awning and a lit name. */
function buildGiftShop(root) {
  const C = THEME_COLORS;
  const { x, z, rot } = NEW_LAND.gift;
  const W = 9;
  const D = 5.5;
  const H = 4.2;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  g.name = 'gift-shop';

  g.add(boxMesh(W, H, D, 0xf6efe2, 0, H / 2, 0));
  g.add(boxMesh(W + 0.5, 0.4, D + 0.5, C.tentD, 0, H + 0.2, 0, { shadow: false }));
  g.add(boxMesh(W, 0.35, D, 0x8a6a52, 0, 0.17, 0, { shadow: false }));
  // the shopfront: a long window in four panes, and the door in the middle
  for (let i = 0; i < 4; i += 1) {
    const px = -3.1 + i * 2.05;
    g.add(boxMesh(1.75, 1.9, 0.14, 0x2b3b46, px, 2.15, -D / 2 - 0.07, { shadow: false }));
    g.add(boxMesh(0.12, 1.9, 0.18, 0xf6efe2, px + 0.95, 2.15, -D / 2 - 0.09, { shadow: false }));
  }
  g.add(boxMesh(1.4, 2.2, 0.16, 0x3a2b1e, 0, 1.1, -D / 2 - 0.08, { shadow: false }));
  // awning over the front, in five striped panels
  for (let i = 0; i < 5; i += 1) {
    const panel = boxMesh(W / 5, 0.12, 1.35, i % 2 ? C.tentA : 0xfdf8ee, -W / 2 + W / 10 + i * (W / 5), 3.4, -D / 2 - 0.55);
    panel.rotation.x = -0.3;
    g.add(panel);
  }
  // the name on the parapet, with a row of bulbs under it
  g.add(boxMesh(5.4, 1.1, 0.2, 0x241d2a, 0, H + 0.95, -D / 2 + 0.1, { shadow: false }));
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.0, 0.95),
    new THREE.MeshBasicMaterial({ map: boardTexture('WISHES GIFTS', { bg: '#241d2a', fg: '#ffd75e' }) }),
  );
  sign.position.set(0, H + 0.95, -D / 2 - 0.02);
  sign.rotation.y = Math.PI;
  g.add(sign);
  for (let i = 0; i < 9; i += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.set(-2.0 + i * 0.5, H + 0.35, -D / 2 - 0.12);
    g.add(bulb);
  }
  // a giant gift box by the door, and two display barrels of plush
  g.add(boxMesh(1.3, 1.3, 1.3, C.tentA, -3.6, 0.65, -D / 2 - 1.0));
  g.add(boxMesh(1.34, 0.16, 1.34, C.gold, -3.6, 0.65, -D / 2 - 1.0, { shadow: false }));
  g.add(boxMesh(0.16, 1.34, 1.34, C.gold, -3.6, 0.65, -D / 2 - 1.0, { shadow: false }));
  for (const sx of [-1, 1]) {
    g.add(cylMesh(0.62, 1.0, 0x8a5f34, sx * 3.1, 0.5, -D / 2 - 1.5, 12));
    g.add(cylMesh(0.66, 0.1, C.gold, sx * 3.1, 1.0, -D / 2 - 1.5, 12, { shadow: false }));
  }
  // the back is walked round too: a service door, two vents and a drainpipe
  g.add(boxMesh(1.2, 2.2, 0.16, 0x5a6470, 0, 1.1, D / 2 + 0.09, { shadow: false }));
  for (const sx of [-1, 1]) {
    g.add(boxMesh(1.1, 0.7, 0.34, 0xb9c3cd, sx * 2.6, 3.1, D / 2 + 0.2, { shadow: false }));
    g.add(boxMesh(0.16, H, 0.16, 0x8d99a6, sx * (W / 2 - 0.2), H / 2, D / 2 + 0.16, { shadow: false }));
  }

  root.add(g);
}

/** The ice-cream parlour: a round kiosk with a giant cone on the roof, and tea
 *  tables under parasols on the lawn in front of it. */
function buildIceCreamParlour(root) {
  const C = THEME_COLORS;
  const { x, z, rot } = NEW_LAND.scoops;
  const R = 4.2;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  g.name = 'ice-cream-parlour';

  g.add(cylMesh(R + 0.8, 0.4, 0xd9cdb8, 0, 0.2, 0, 22));
  g.add(cylMesh(R, 4.4, 0xfae6ef, 0, 2.4, 0, 22));
  g.add(cylMesh(R + 0.12, 1.5, 0x2b3b46, 0, 2.55, 0, 22)); // the window band
  for (const y of [1.75, 3.3]) g.add(cylMesh(R + 0.18, 0.16, 0xfdf8ee, 0, y, 0, 22, { shadow: false }));
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * TAU;
    g.add(boxMesh(0.12, 1.5, 0.12, 0xfdf8ee, Math.cos(a) * (R + 0.1), 2.55, Math.sin(a) * (R + 0.1), { shadow: false }));
  }
  g.add(cylMesh(R + 0.85, 0.3, 0xf7f2e8, 0, 4.65, 0, 22, { shadow: false }));
  g.add(coneMesh(R + 1.1, 1.9, C.tentA, 0, 5.75, 0, 22));
  g.add(cylMesh(R + 1.15, 0.2, C.gold, 0, 4.85, 0, 22, { shadow: false }));

  // the giant cone: a wafer cone, three scoops and a cherry
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.4, 14), mat(0xd8a86a));
  cone.rotation.x = Math.PI;
  cone.position.set(0, 7.7, 0);
  cone.castShadow = true;
  g.add(cone);
  const scoops = [[0.85, 8.95, 0xfdf3d8], [0.75, 9.75, 0xf7b8ce], [0.62, 10.45, 0xbde8c4]];
  for (const [r, y, tone] of scoops) {
    const scoop = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(tone));
    scoop.position.set(0.1, y, 0);
    scoop.castShadow = true;
    g.add(scoop);
  }
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat(0xd2452c));
  cherry.position.set(0.1, 11.0, 0);
  g.add(cherry);

  // the name over the counter, and the serving hatch
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 0.95),
    new THREE.MeshBasicMaterial({ map: boardTexture('SCOOPS', { bg: '#3a1c2e', fg: '#ffd7e4' }) }),
  );
  sign.position.set(0, 3.9, -R - 0.2);
  sign.rotation.y = Math.PI;
  g.add(sign);
  g.add(boxMesh(2.0, 0.9, 0.5, 0xd9cdb8, 0, 1.0, -R - 0.35, { shadow: false }));

  // three tea tables with parasols on the lawn in front
  const tables = [[-3.4, -6.4], [0.4, -7.6], [4.0, -6.0]];
  for (const [tx, tz] of tables) {
    g.add(cylMesh(0.75, 0.1, 0xf7f2e8, tx, 1.05, tz, 12));
    g.add(cylMesh(0.09, 1.0, C.steelDark, tx, 0.55, tz, 8));
    g.add(cylMesh(0.42, 0.08, C.steelDark, tx, 0.1, tz, 10, { shadow: false }));
    for (let k = 0; k < 2; k += 1) {
      const a = k * Math.PI + 0.6;
      g.add(boxMesh(0.46, 0.08, 0.46, C.tentC, tx + Math.cos(a) * 1.15, 0.55, tz + Math.sin(a) * 1.15, { shadow: false }));
      g.add(boxMesh(0.46, 0.5, 0.1, C.tentC, tx + Math.cos(a) * 1.38, 0.8, tz + Math.sin(a) * 1.38, { shadow: false }));
    }
    g.add(cylMesh(0.05, 2.3, C.steelDark, tx, 1.9, tz, 6, { shadow: false }));
    const parasol = new THREE.Mesh(new THREE.ConeGeometry(1.25, 0.5, 8), mat(C.tentB));
    parasol.position.set(tx, 3.0, tz);
    g.add(parasol);
  }

  root.add(g);
}

/** The diner: a long low building with a lit name on the roof and a terrace of
 *  tables in front of it. */
function buildDiner(root) {
  const C = THEME_COLORS;
  const { x, z, rot } = NEW_LAND.diner;
  const W = 10;
  const D = 6;
  const H = 4.0;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  g.name = 'diner';

  g.add(boxMesh(W, 0.4, D, 0x6b5a4a, 0, 0.2, 0, { shadow: false }));
  g.add(boxMesh(W, H, D, 0xf3ece0, 0, H / 2, 0));
  g.add(boxMesh(W + 0.4, 0.35, D + 0.4, 0xd2452c, 0, H + 0.18, 0, { shadow: false }));
  // a long band of windows and the door
  for (let i = 0; i < 5; i += 1) {
    g.add(boxMesh(1.5, 1.7, 0.14, 0x2b3b46, -3.8 + i * 1.9, 2.3, -D / 2 - 0.07, { shadow: false }));
  }
  g.add(boxMesh(1.6, 2.3, 0.16, 0x3a2b1e, 2.9, 1.15, -D / 2 - 0.08, { shadow: false }));
  for (let i = 0; i < 6; i += 1) {
    g.add(boxMesh(0.16, 1.7, 0.18, C.gold, -4.75 + i * 1.9, 2.3, -D / 2 - 0.09, { shadow: false }));
  }
  // the name on a frame over the roof
  for (const sx of [-1, 1]) g.add(boxMesh(0.16, 1.9, 0.16, C.steelDark, sx * 3.4, H + 1.15, -1.4, { shadow: false }));
  g.add(boxMesh(7.6, 1.3, 0.24, 0x241d2a, 0, H + 2.2, -1.4, { shadow: false }));
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.15),
    new THREE.MeshBasicMaterial({ map: boardTexture('THE MIDWAY DINER', { bg: '#241d2a', fg: '#ffb02e' }) }),
  );
  sign.position.set(0, H + 2.2, -1.55);
  sign.rotation.y = Math.PI;
  g.add(sign);
  for (let i = 0; i < 14; i += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: C.bulb }));
    bulb.position.set(-3.6 + i * 0.55, H + 1.5, -1.28);
    g.add(bulb);
  }

  // the terrace: four tables, parasols in the same stripe as the old stands
  const tables = [[-3.2, -5.4], [0.2, -6.4], [3.4, -5.2], [6.0, -3.0]];
  for (const [tx, tz] of tables) {
    g.add(cylMesh(0.8, 0.1, 0xf7f2e8, tx, 1.05, tz, 12));
    g.add(cylMesh(0.09, 1.0, C.steelDark, tx, 0.55, tz, 8));
    g.add(cylMesh(0.44, 0.08, C.steelDark, tx, 0.1, tz, 10, { shadow: false }));
    g.add(cylMesh(0.05, 2.4, C.steelDark, tx, 1.95, tz, 6, { shadow: false }));
    const parasol = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.55, 8), mat(C.tentA));
    parasol.position.set(tx, 3.1, tz);
    g.add(parasol);
    for (let k = 0; k < 2; k += 1) {
      const a = k * Math.PI + 1.2;
      g.add(boxMesh(0.5, 0.08, 0.5, C.tentC, tx + Math.cos(a) * 1.25, 0.55, tz + Math.sin(a) * 1.25, { shadow: false }));
      g.add(boxMesh(0.5, 0.55, 0.1, C.tentC, tx + Math.cos(a) * 1.5, 0.85, tz + Math.sin(a) * 1.5, { shadow: false }));
    }
  }
  // a chalk board menu by the door
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.0),
    new THREE.MeshBasicMaterial({ map: boardTexture('MENU', { bg: '#2a3326', fg: '#f7f2e8' }) }),
  );
  board.position.set(-3.4, 1.5, -D / 2 - 1.2);
  board.rotation.y = Math.PI - 0.3;
  g.add(board);
  g.add(boxMesh(0.14, 1.1, 0.14, 0x3f3226, -3.4, 0.55, -D / 2 - 1.2, { shadow: false }));
  // the back of the diner: a service door, vents and the kitchen's flue
  g.add(boxMesh(1.4, 2.3, 0.16, 0x5a6470, 0, 1.15, D / 2 + 0.09, { shadow: false }));
  for (const sx of [-1, 1]) g.add(boxMesh(1.2, 0.7, 0.34, 0xb9c3cd, sx * 2.8, 3.0, D / 2 + 0.2, { shadow: false }));
  g.add(cylMesh(0.32, 3.2, 0x8d99a6, -3.8, H + 1.6, D / 2 - 0.8, 10));
  g.add(cylMesh(0.46, 0.4, 0x5a6470, -3.8, H + 3.3, D / 2 - 0.8, 10, { shadow: false }));

  root.add(g);
}

/** The bandstand: an octagonal stage with a striped roof, a back wall for the
 *  band and a row of benches facing it. */
function buildBandstand(root) {
  const C = THEME_COLORS;
  const { x, z, rot } = NEW_LAND.stage;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  g.name = 'bandstand';

  g.add(cylMesh(3.4, 0.9, 0x8a6a4a, 0, 0.45, 0, 8));
  g.add(cylMesh(3.55, 0.14, C.gold, 0, 0.92, 0, 8, { shadow: false }));
  g.add(boxMesh(5.6, 2.4, 0.28, 0xf3ece0, 0, 2.1, 2.2));
  for (let i = 0; i < 5; i += 1) {
    g.add(boxMesh(0.14, 2.0, 0.3, C.tentD, -2.2 + i * 1.1, 2.1, 2.24, { shadow: false }));
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(boxMesh(0.16, 3.4, 0.16, C.tentD, sx * 2.8, 2.6, sz * 2.4, { shadow: false }));
    }
  }
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(4.3, 1.7, 8, 1, true),
    new THREE.MeshLambertMaterial({ map: tentStripeTexture(C.tentD), side: THREE.DoubleSide }),
  );
  canopy.position.y = 5.15;
  canopy.castShadow = true;
  g.add(canopy);
  g.add(cylMesh(4.32, 0.15, C.gold, 0, 4.32, 0, 8, { shadow: false }));
  g.add(cylMesh(0.08, 1.6, C.gold, 0, 6.6, 0, 6, { shadow: false }));
  // bunting from the front posts, and the name over the deck
  const flagTones = [C.tentA, C.tentC, C.tentB];
  for (let i = 0; i <= 8; i += 1) {
    const t = i / 8;
    g.add(boxMesh(0.22, 0.3, 0.04, flagTones[i % 3], -2.8 + t * 5.6, 4.1 - Math.sin(t * Math.PI) * 0.45, -2.4, { shadow: false }));
  }
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 0.85),
    new THREE.MeshBasicMaterial({ map: boardTexture('SHOWTIME', { bg: '#2a1c2f', fg: '#ffd75e' }) }),
  );
  sign.position.set(0, 3.55, -2.5);
  sign.rotation.y = Math.PI;
  g.add(sign);
  // the band: a drum kit, two speakers and a microphone on the deck
  g.add(cylMesh(0.42, 0.6, 0xd2452c, -1.5, 1.3, 0.6, 12));
  for (const sx of [-1, 1]) g.add(boxMesh(0.6, 1.1, 0.5, 0x2f3a44, sx * 2.0, 1.45, -0.6, { shadow: false }));
  g.add(boxMesh(0.06, 1.5, 0.06, C.steelDark, 0.9, 1.65, -1.0, { shadow: false }));
  const mic = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mat(0x2f3a44));
  mic.position.set(0.9, 2.4, -1.0);
  g.add(mic);

  // benches in front, on the lawn
  for (let i = 0; i < 3; i += 1) {
    const bz = -4.0 - i * 1.5;
    g.add(boxMesh(4.4, 0.14, 0.6, 0x8a5f34, 0, 0.55, bz, { shadow: false }));
    g.add(boxMesh(4.4, 0.5, 0.1, 0x8a5f34, 0, 0.85, bz + 0.25, { shadow: false }));
    for (const sx of [-1, 1]) g.add(boxMesh(0.14, 0.55, 0.5, 0x3f3226, sx * 1.9, 0.28, bz, { shadow: false }));
  }

  root.add(g);
}

/** Three snack carts on the grass: a striped body, an umbrella and the treat it
 *  sells on the top, so each one is readable from the road. */
function buildSnackCarts(root) {
  const C = THEME_COLORS;
  for (const cart of SNACK_CARTS) {
    const g = new THREE.Group();
    g.position.set(cart.x, 0, cart.z);
    g.rotation.y = cart.rot;
    g.name = `snack-cart-${cart.sign.toLowerCase()}`;

    g.add(boxMesh(2.2, 1.15, 1.2, 0xfdf8ee, 0, 0.85, 0));
    g.add(boxMesh(2.3, 0.14, 1.3, cart.color, 0, 1.5, 0, { shadow: false }));
    g.add(boxMesh(1.9, 0.55, 0.12, 0x2b3b46, 0, 1.1, -0.63, { shadow: false }));
    for (const sx of [-0.72, 0.72]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.16, 10), mat(0x23272c));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx, 0.36, 0.55);
      g.add(wheel);
    }
    // the umbrella
    g.add(cylMesh(0.05, 2.1, C.steelDark, 0, 2.0, 0.25, 6, { shadow: false }));
    const shades = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.55, 8), mat(cart.color));
    shades.position.set(0, 3.0, 0.25);
    shades.castShadow = true;
    g.add(shades);
    // the treat on the counter: popcorn box, pretzel ring or lemon jug
    if (cart.treat === 'popcorn') {
      g.add(boxMesh(0.62, 0.7, 0.5, C.tentA, -0.4, 1.85, -0.2, { shadow: false }));
      for (let i = 0; i < 6; i += 1) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.13, 6, 5), mat(0xffe9b8));
        puff.position.set(-0.62 + (i % 3) * 0.22, 2.22 + Math.floor(i / 3) * 0.1, -0.2);
        g.add(puff);
      }
    } else if (cart.treat === 'pretzel') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.12, 8, 14), mat(0xc98b3f));
      ring.position.set(-0.4, 1.92, -0.2);
      g.add(ring);
    } else {
      g.add(cylMesh(0.3, 0.75, 0xffd75e, -0.4, 1.9, -0.2, 12, { shadow: false }));
      g.add(cylMesh(0.16, 0.2, 0xf0a41d, -0.4, 2.35, -0.2, 10, { shadow: false }));
    }
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.55),
      new THREE.MeshBasicMaterial({ map: boardTexture(cart.sign, { bg: '#241d2a', fg: '#ffe9b8' }) }),
    );
    sign.position.set(0, 1.5, -0.72);
    sign.rotation.y = Math.PI;
    g.add(sign);

    root.add(g);
  }
}

/**
 * The things to smash: two stacks of crates, clay pots and tins on the lawn.
 * They are ordinary dynamic props, so a thrown body, a roll or a blast scatters
 * them, and the street's prop scoring pays for every one that lands.
 */
/**
 * The park's loose furniture: the things a guest walks past and a rolling body
 * can still hit. Every piece belongs where it stands — benches and bins on the
 * boulevard, boards outside the booths, parasols and chairs at the food court,
 * cones and barriers at the ride gates, pallets by the castle, inflatables on
 * the lawn, plush outside the prize station — so the park reads as a park and
 * not as a scatter of crates. Each one is an ordinary prop: it is solid, it
 * breaks, and the street's scoring already knows what to do with it.
 */
const PARK_PROPS = (() => {
  const out = [];
  const at = (r, deg) => polar(r, deg);
  // `p.y` is optional: a prop that stands on a raised deck says so, and every
  // other prop sits on the ground by its own half height
  const push = (type, name, p, half, color, density, bonus, extra = {}) => {
    out.push({ type, name, x: p.x, z: p.z, y: p.y ?? half.y + 0.02, half, color, density, bonus, ...extra });
  };

  // benches and bins down the boulevard, facing the road. The crowd is placed
  // from the ride data and the furniture from the ring, so the two can land on
  // each other: a bench a queue already stands on is simply not built.
  const crowdedAt = (x, z, r) =>
    PARK_VISITORS.some((v) => Math.hypot(v.x - x, v.z - z) < r);
  // a bench and a bin down every walk in the park. The bench on the manor walk
  // stands on the front lawn beside the path to the porch, clear of the doorway.
  const manorBench = manorPoint(-15.6, -2.6);
  for (const [x, z, rot] of [
    [30, 8, Math.PI], [30, -8, Math.PI], [64, 8, Math.PI], [64, -8, Math.PI],
    [98, 4, Math.PI], [104, -4, 0], [116, 4, Math.PI], [128, -4, 0], [140, 4, Math.PI],
    [manorBench.x, manorBench.z, 0.8], [44, -72, 0.8], [88, 24, Math.PI], [96, 24, Math.PI],
  ]) {
    if (!crowdedAt(x, z, 1.4)) push('bench', 'PARK BENCH', { x, z }, { x: 0.95, y: 0.42, z: 0.34 }, 0x8a5a2b, 20, 320, { rot });
    if (!crowdedAt(x + 2.4, z, 0.85)) push('bin', 'LITTER BIN', { x: x + 2.4, z }, { x: 0.28, y: 0.5, z: 0.28 }, 0x2f6b4f, 12, 260);
  }

  // a sandwich board outside the lane's stalls, and planters at the gate
  for (const [x, z] of [[100, -13.5], [114, -13.5], [128, -13.5]]) {
    push('board', 'BOOTH SIGN', { x, z }, { x: 0.46, y: 0.6, z: 0.14 }, 0xf0a41d, 10, 260, { rot: 0 });
  }
  for (const [x, z] of [[12, 16], [-8, 16]]) {
    push('planter', 'PLANTER', { x, z }, { x: 0.55, y: 0.42, z: 0.55 }, 0x3f7a4a, 24, 300);
  }

  // the food court: a parasol, a table and two chairs at every truck
  for (const t of FOOD_TRUCKS) {
    const x = t.x;
    push('parasol', 'PARASOL', { x, z: 26 }, { x: 0.16, y: 1.05, z: 0.16 }, 0xe0457e, 8, 300);
    push('table', 'CAFE TABLE', { x, z: 24.4 }, { x: 0.5, y: 0.4, z: 0.5 }, 0xf2efe6, 14, 280);
    push('chair', 'CAFE CHAIR', { x: x - 1.0, z: 24.4 }, { x: 0.24, y: 0.42, z: 0.24 }, 0x2fb9c6, 8, 200);
    push('chair', 'CAFE CHAIR', { x: x + 1.0, z: 24.4 }, { x: 0.24, y: 0.42, z: 0.24 }, 0xf0a41d, 8, 200);
  }

  // the ride gates: cones and a barrier where the queue starts
  // the wheel's gate cones stand on the boarding deck (top 0.38), the rest on grass
  for (const [x, z, y] of [[76, 78, 0.72], [84, 78, 0.72]]) {
    push('cone', 'TRAFFIC CONE', { x, z, y: y ?? undefined }, { x: 0.22, y: 0.34, z: 0.22 }, 0xff7a18, 6, 160);
  }

  // the castle's service side: pallets and a stack of pipes
  for (const [x, z] of [[CASTLE.x + 10, CASTLE.z - 12], [CASTLE.x + 10, CASTLE.z + 12]]) {
    push('pallet', 'PALLET', { x, z }, { x: 0.62, y: 0.09, z: 0.5 }, 0xc9a06a, 10, 220);
  }

  // the lawn inflatables: a heap of beach balls and pool rings
  for (const [x, z] of [[128, 12.8], [120, -14]]) {
    const p = { x, z };
    for (let i = 0; i < 3; i += 1) {
      push('ball', 'BEACH BALL', { x: p.x + (i - 1) * 0.9, z: p.z + (i % 2) * 0.7 }, { x: 0.3, y: 0.3, z: 0.3 }, [0xe0457e, 0x2fb9c6, 0xf0a41d][i], 4, 220);
    }
    push('tube', 'POOL RING', { x: p.x, z: p.z + 1.6 }, { x: 0.42, y: 0.42, z: 0.42 }, 0x7c4bd0, 4, 220);
  }

  // plush outside the prize station, so the queue has something to knock over
  for (const [x, z] of [[PRIZE_STATION.x - 3, PRIZE_STATION.z - 8], [PRIZE_STATION.x - 3, PRIZE_STATION.z + 8]]) {
    push('floatToy', 'PLUSH PRIZE', { x, z }, { x: 0.42, y: 0.46, z: 0.36 }, 0xf0a41d, 4, 400);
  }

  // ---- haunted hollow: the manor's yard -------------------------------------
  // The one land with nothing loose in it, and the one the crowd walks to last.
  // A body that lands out here had a long walk back. Now the yard has a stack by
  // the porch, pots round the house, and one crate that takes the fog with it.
  for (const [type, name, lx, lz, half, color, density, bonus, extra] of [
    ['crate', 'CRATE', -9.3, 5.05, { x: 0.4, y: 0.4, z: 0.4 }, 0x6b5a3f, 26, 400, null],
    ['crate', 'CRATE', -8.4, 5.05, { x: 0.4, y: 0.4, z: 0.4 }, 0x7a6849, 26, 400, null],
    ['crate', 'CRATE', -8.85, 5.9, { x: 0.4, y: 0.4, z: 0.4 }, 0x6b5a3f, 26, 400, null],
    ['pot', 'CLAY POT', -13.0, -2.2, { x: 0.32, y: 0.34, z: 0.32 }, 0xc4753f, 16, 350, null],
    ['pot', 'CLAY POT', -13.9, -2.6, { x: 0.32, y: 0.34, z: 0.32 }, 0xc4753f, 16, 350, null],
    ['barrel', 'BARREL', 11.8, 2.2, { x: 0.42, y: 0.62, z: 0.42 }, 0x4a5a3f, 24, 380, null],
    ['boom', 'EXPLOSIVE CRATE', -15.2, -0.4, { x: 0.42, y: 0.42, z: 0.42 }, 0xd2452c, 40, 3000, { explosive: true, boomKind: 'crate' }],
  ]) {
    const { x, z } = manorPoint(lx, lz);
    if (!crowdedAt(x, z, 1.0)) push(type, name, { x, z }, half, color, density, bonus, extra || {});
  }

  // ---- ride district: the maintenance corner behind the wheel -----------------
  for (const [type, name, x, z, half, color, density, bonus, extra] of [
    ['crate', 'CRATE', 70.0, 71.5, { x: 0.4, y: 0.4, z: 0.4 }, 0x8a7a5a, 26, 380, null],
    ['crate', 'CRATE', 70.9, 71.5, { x: 0.4, y: 0.4, z: 0.4 }, 0x8a7a5a, 26, 380, null],
    ['crate', 'CRATE', 70.45, 70.6, { x: 0.4, y: 0.4, z: 0.4 }, 0x94845f, 26, 380, null],
    ['barrel', 'BARREL', 72.2, 71.4, { x: 0.42, y: 0.62, z: 0.42 }, 0x5a6b8a, 24, 380, null],
    ['cone', 'TRAFFIC CONE', 73.6, 72.4, { x: 0.22, y: 0.34, z: 0.22 }, 0xff7a18, 6, 160, null],
    ['cone', 'TRAFFIC CONE', 73.6, 70.4, { x: 0.22, y: 0.34, z: 0.22 }, 0xff7a18, 6, 160, null],
    ['boom', 'EXPLOSIVE CRATE', 68.6, 71.2, { x: 0.42, y: 0.42, z: 0.42 }, 0xd2452c, 40, 3000, { explosive: true, boomKind: 'crate' }],
  ]) {
    if (!crowdedAt(x, z, 1.0)) push(type, name, { x, z }, half, color, density, bonus, extra || {});
  }

  // ---- the midway: a delivery stack past the second smash spot ----------------
  for (const [type, name, x, z, half, color, density, bonus, extra] of [
    ['crate', 'CRATE', 140.0, 8.0, { x: 0.4, y: 0.4, z: 0.4 }, 0x8a7a5a, 26, 380, null],
    ['crate', 'CRATE', 140.9, 8.0, { x: 0.4, y: 0.4, z: 0.4 }, 0x8a7a5a, 26, 380, null],
    ['crate', 'CRATE', 140.45, 8.9, { x: 0.4, y: 0.4, z: 0.4 }, 0x94845f, 26, 380, null],
    ['barrel', 'BARREL', 142.2, 8.2, { x: 0.42, y: 0.62, z: 0.42 }, 0x8a5a3f, 24, 380, null],
    ['boom', 'EXPLOSIVE CRATE', 138.2, 8.2, { x: 0.42, y: 0.42, z: 0.42 }, 0xd2452c, 40, 3000, { explosive: true, boomKind: 'crate' }],
  ]) {
    if (!crowdedAt(x, z, 1.0)) push(type, name, { x, z }, half, color, density, bonus, extra || {});
  }

  /* ---- SECTION 23: the working yards and picnic stops round the outer ring ---
   * Urban Jungle's lesson is that a level is fun where people work and queue,
   * not only where the rides are. The Theme Park already has its stock piles,
   * its ring road furniture and its smash spots; what it did not have was the
   * backstage half of a park: a mine's stock behind the adit, the fuel farm, the
   * wheel's service yard, an overflow queue, the picnic ground inside the gate, a
   * maintenance compound, the big top's popcorn cart and its fireworks store.
   *
   * Every cluster stands on open lawn on the outer ring (r 84-104 from the hub),
   * measured against every static box, every loose prop and every visitor before
   * it went in: no piece starts inside a wall, on the road or in a crowd. Each
   * cluster mixes something light, something solid and something that breaks, and
   * each one carries its own explosives, so every corner of the park has a bang
   * and a chain of props to feed it. The park stays an amusement park: these are
   * the props an amusement park actually owns. */
  const OUTER_KIT = {
    crate: { type: 'crate', name: 'CRATE', half: { x: 0.4, y: 0.4, z: 0.4 }, color: [0xc9a06a, 0x8a7a5a], density: 26, bonus: 400 },
    barrel: { type: 'barrel', name: 'BARREL', half: { x: 0.4, y: 0.62, z: 0.4 }, color: [0x8a4423, 0x5a6b8a], density: 22, bonus: 450 },
    pallet: { type: 'pallet', name: 'PALLET', half: { x: 0.62, y: 0.09, z: 0.5 }, color: 0xc9a06a, density: 10, bonus: 220 },
    cone: { type: 'cone', name: 'TRAFFIC CONE', half: { x: 0.22, y: 0.34, z: 0.22 }, color: 0xff7a18, density: 6, bonus: 160 },
    bench: { type: 'bench', name: 'PARK BENCH', half: { x: 0.95, y: 0.42, z: 0.34 }, color: 0x8a5f34, density: 20, bonus: 320 },
    bin: { type: 'bin', name: 'LITTER BIN', half: { x: 0.28, y: 0.5, z: 0.28 }, color: 0x2f6b4f, density: 12, bonus: 260 },
    table: { type: 'table', name: 'PICNIC TABLE', half: { x: 0.5, y: 0.4, z: 0.5 }, color: 0xd9cdb8, density: 14, bonus: 400 },
    chair: { type: 'chair', name: 'CAFE CHAIR', half: { x: 0.24, y: 0.42, z: 0.24 }, color: [0x2fb9c6, 0xf0a41d], density: 8, bonus: 200 },
    parasol: { type: 'parasol', name: 'PARASOL', half: { x: 0.16, y: 1.05, z: 0.16 }, color: 0xe0457e, density: 8, bonus: 450 },
    board: { type: 'board', name: 'BOOTH SIGN', half: { x: 0.46, y: 0.6, z: 0.14 }, color: 0xf0a41d, density: 9, bonus: 300 },
    planter: { type: 'planter', name: 'PLANTER', half: { x: 0.55, y: 0.42, z: 0.55 }, color: 0x3f7a4a, density: 22, bonus: 300 },
    barrier: { type: 'barrier', name: 'QUEUE BARRIER', half: { x: 0.8, y: 0.5, z: 0.16 }, color: 0xe0457e, density: 14, bonus: 260 },
    foodcart: { type: 'foodcart', name: 'CONCESSION CART', half: { x: 0.8, y: 0.7, z: 0.5 }, color: 0xf0a41d, density: 30, bonus: 700 },
    cart: { type: 'cart', name: 'SOUVENIR TROLLEY', half: { x: 0.45, y: 0.55, z: 0.32 }, color: 0x9aa2aa, density: 12, bonus: 320 },
    ball: { type: 'ball', name: 'BEACH BALL', half: { x: 0.3, y: 0.3, z: 0.3 }, color: [0xe0457e, 0x2fb9c6, 0xf0a41d], density: 4, bonus: 220 },
    can: { type: 'can', name: 'RATIONS TIN', half: { x: 0.2, y: 0.24, z: 0.2 }, color: 0xe9eef4, density: 10, bonus: 250 },
  };

  const OUTER_CLUSTERS = [
    // FRONTIERLAND: the mine's stock behind the adit, with its powder kegs
    { id: 'frMine', x: -16.4, z: -39.0, items: ['crate', 'crate', 'pallet', 'barrel'], boom: 3, boomName: 'POWDER KEG', boomKind: 'crate' },
    // MOON PORT: the fuel farm, and the cargo pad with the gantry's cart
    { id: 'moonFuel', x: 164.8, z: -45.1, items: ['barrel', 'barrel', 'crate', 'can'], boom: 2, boomName: 'FUEL CANISTER', boomKind: 'canister' },
    { id: 'moonCargo', x: 158.0, z: -48.8, items: ['crate', 'crate', 'pallet', 'cone', 'bin', 'foodcart', 'cart'] },
    // RIDE DISTRICT: the wheel's service yard, the overflow queue, the tower gate
    { id: 'wheelYard', x: 90.5, z: 99.5, items: ['crate', 'crate', 'barrel', 'pallet', 'cone'], boom: 2, boomName: 'GAS BOTTLE', boomKind: 'canister' },
    { id: 'wheelQueue', x: 83.5, z: 99.9, items: ['barrier', 'barrier', 'cone', 'board', 'bin'] },
    { id: 'towerGate', x: 104.2, z: 97.0, items: ['bench', 'bin', 'board', 'cone'] },
    // the picnic ground on the west lawn, inside the gate
    { id: 'westPicnic', x: 15.8, z: 71.3, items: ['bench', 'bench', 'table', 'table', 'chair', 'chair', 'parasol', 'bin'] },
    // the service road behind the lawn, and the maintenance compound on the south
    { id: 'swService', x: 21.6, z: -60.4, items: ['pallet', 'pallet', 'crate', 'crate', 'barrel', 'bin', 'barrier'], boom: 3, boomName: 'GAS BOTTLE', boomKind: 'canister' },
    // was x 82.8, z -80.0: that compound now stands inside the manor's back
    // yard, so it moves round the lawn to the open grass south-south-east of it
    { id: 'southYard', x: polar(80, 285).x, z: polar(80, 285).z, items: ['barrier', 'barrier', 'cone', 'pallet', 'crate'], boom: 2, boomName: 'EXPLOSIVE CRATE', boomKind: 'crate' },
    // THE BIG TOP: its popcorn cart, and the fireworks store behind the tent
    { id: 'topCart', x: 177.8, z: 20.8, items: ['foodcart', 'cart', 'barrel', 'crate', 'bin'] },
    { id: 'topFireworks', x: 181.7, z: 21.6, items: ['crate', 'crate', 'barrel'], boom: 3, boomName: 'FIREWORK CRATE', boomKind: 'crate', spread: 0.75 },
    // the north-east walk: a service bay on the outer lawn
    { id: 'neService', x: 151.9, z: 69.5, items: ['crate', 'crate', 'pallet', 'barrel', 'cone'], boom: 1, boomName: 'GAS BOTTLE', boomKind: 'canister' },
  ];

  for (const c of OUTER_CLUSTERS) {
    const spread = c.spread ?? 1.15;
    c.items.forEach((kind, i) => {
      const kit = OUTER_KIT[kind];
      if (!kit) return;
      // a ring, so a cluster never drops two pieces in one spot
      const a = (i / c.items.length) * Math.PI * 2 + 0.6;
      const r = spread + (i % 2) * 0.35;
      const x = +(c.x + Math.cos(a) * r).toFixed(2);
      const z = +(c.z + Math.sin(a) * r).toFixed(2);
      if (crowdedAt(x, z, 1.0)) return;
      const color = Array.isArray(kit.color) ? kit.color[i % kit.color.length] : kit.color;
      push(kit.type, kit.name, { x, z }, kit.half, color, kit.density, kit.bonus);
    });
    // the explosives stand off the ring, so the blast has the stock to throw
    for (let k = 0; k < (c.boom || 0); k += 1) {
      const a = 2.1 + (k / Math.max(1, c.boom)) * Math.PI * 2;
      const r = spread + 0.55;
      const x = +(c.x + Math.cos(a) * r).toFixed(2);
      const z = +(c.z + Math.sin(a) * r).toFixed(2);
      if (crowdedAt(x, z, 1.0)) continue;
      push('boom', c.boomName, { x, z }, { x: 0.42, y: 0.42, z: 0.42 }, 0xd2452c, 40, 3000, { explosive: true, boomKind: c.boomKind });
    }
  }

  /* ---- SECTION 23, second pass: the lawn ring and the head-height stop ------
   * The first pass put the working yards back on the map. This one takes the
   * band of grass between the last ride and the fence at r 96, where six angles
   * had nothing standing on them at all, and gives each one a small stop with
   * its own painted, breakable sign. Two crate towers put a hit at 2 m, so a
   * body on the long arc still finds something above the grass. */
  const LAWN_STOPS = [
    { id: 's23b-lawnA', deg: 22, items: ['bench', 'bin', 'board', 'table', 'chair'], sign: ['PICNIC LAWN', 0x2fb9c6] },
    { id: 's23b-lawnB', deg: 62, items: ['planter', 'bin', 'ball', 'crate', 'board'], sign: ['RING TOSS', 0xe0457e] },
    { id: 's23b-lawnC', deg: 122, items: ['bench', 'table', 'chair', 'parasol', 'bin'], sign: ['SHADE GROVE', 0x3fb05f] },
    { id: 's23b-lawnD', deg: 156, items: ['crate', 'pallet', 'barrel', 'foodcart', 'bin'], sign: ['SNACK STOP', 0xf0a41d], boom: 2 },
    { id: 's23b-lawnE', deg: 252, items: ['bench', 'bin', 'planter', 'cart'], sign: ['TAXI POST', 0x2f6f9e] },
    { id: 's23b-lawnF', deg: 312, items: ['crate', 'crate', 'pallet', 'cone', 'bin'], sign: ['SERVICE LANE', 0x8a4423], boom: 2 },
  ];
  for (const c of LAWN_STOPS) {
    const spot = polar(96, c.deg);
    const count = c.items.length;
    c.items.forEach((kind, i) => {
      const kit = OUTER_KIT[kind];
      if (!kit) return;
      const a = (i / count) * Math.PI * 2 + 0.4;
      const x = +(spot.x + Math.cos(a) * 1.15).toFixed(2);
      const z = +(spot.z + Math.sin(a) * 1.15).toFixed(2);
      if (crowdedAt(x, z, 1.0)) return;
      const color = Array.isArray(kit.color) ? kit.color[i % kit.color.length] : kit.color;
      push(kit.type, kit.name, { x, z }, kit.half, color, kit.density, kit.bonus, { rot: (i * 1.7) % 6.28 });
    });
    // the painted board stands in front of the stop, facing back at the hub
    const s = polar(94, c.deg);
    if (!crowdedAt(s.x, s.z, 1.2)) {
      push('parkSign', `${c.sign[0]} SIGN`, { x: +s.x.toFixed(2), z: +s.z.toFixed(2) },
        { x: 1.0, y: 0.85, z: 0.08 }, 0x1f4f55, 16, 420,
        { rot: faceHub(c.deg), signText: c.sign[0], signBg: c.sign[1], signFg: 0xfdf6e6 });
    }
    // the stop's gas bottle, close enough that the blast has stock to throw
    for (let k = 0; k < (c.boom || 0); k += 1) {
      const a = -0.6 + k * 2.1;
      const x = +(spot.x + Math.cos(a) * 2.4).toFixed(2);
      const z = +(spot.z + Math.sin(a) * 2.4).toFixed(2);
      if (crowdedAt(x, z, 1.0)) continue;
      push('boom', 'GAS BOTTLE', { x, z }, { x: 0.42, y: 0.42, z: 0.42 }, 0xd2452c, 40, 3000, { explosive: true, boomKind: 'canister' });
    }
  }
  // two tight towers: 0.42, 1.24, 2.06 m, so the top crate is at head height
  for (const deg of [40, 140]) {
    const spot = polar(92, deg);
    for (let k = 0; k < 3; k += 1) {
      push('crate', 'CRATE', { x: +spot.x.toFixed(2), z: +spot.z.toFixed(2), y: 0.42 + k * 0.82 },
        { x: 0.4, y: 0.4, z: 0.4 }, k % 2 ? 0x8a7a5a : 0xc9a06a, 26, 400);
    }
  }

  /* ---- SECTION 23, phase 5: the outer verge --------------------------------
   * The band between the lawn ring and the fence was the last long arc with
   * gaps: a body that cleared the outer lands could travel 30 m without a hit.
   * One small signposted stop per empty bearing at r 102 closes the whole
   * circumference; each gets a painted board and a nearby gas bottle on some,
   * so there is always a target and a chain. */
  const P5_OUTER_STOPS = [
    { deg: 1, sign: ['EAST GATE', 0xf0a41d], items: ['bench', 'bin', 'planter', 'board', 'crate'] },
    { deg: 34, sign: ['SIGHTSEEING', 0x2fb9c6], items: ['bench', 'bin', 'board', 'cone', 'planter'] },
    { deg: 67, sign: ['NORTHEAST BAY', 0xe0457e], items: ['crate', 'crate', 'pallet', 'barrel', 'cone'], boom: 1 },
    { deg: 96, sign: ['RIDE QUEUE', 0x2f6f9e], items: ['barrier', 'barrier', 'cone', 'cone', 'board', 'can'] },
    { deg: 110, sign: ['CANDY CART', 0xf0a41d], items: ['foodcart', 'chair', 'chair', 'table', 'bin'] },
    { deg: 141, sign: ['GATE STOP', 0x3f7f5a], items: ['foodcart', 'cart', 'bin', 'crate', 'board'] },
    { deg: 167, r: 106, sign: ['SUNSET LAWN', 0xe0457e], items: ['bench', 'chair', 'barrel', 'ball', 'crate'] },
    { deg: 176, sign: ['WEST LAWN', 0x2fb9c6], items: ['table', 'chair', 'parasol', 'bench', 'bin'] },
    { deg: -8, sign: ['SUNSET DECK', 0xf0a41d], items: ['bench', 'bin', 'crate', 'cone', 'board'] },
    { deg: -16, sign: ['FUEL DEPOT', 0x2f6f9e], items: ['crate', 'crate', 'barrel', 'pallet', 'bin'], boom: 1 },
    { deg: -56, sign: ['RIDE YARD', 0x8a4423], items: ['pallet', 'crate', 'barrel', 'cone', 'bin'], boom: 1 },
    { deg: -64, sign: ['NIGHT MARKET', 0xe0457e], items: ['foodcart', 'cart', 'bin', 'table', 'chair'] },
    { deg: -78, sign: ['SOUTH GATE', 0x3f7f5a], items: ['bench', 'bin', 'board', 'planter', 'cone'] },
    { deg: -86, sign: ['COOLERS', 0x2f6f9e], items: ['crate', 'crate', 'barrel', 'pallet', 'cone'], boom: 1 },
    { deg: -101, sign: ['PICNIC ROW', 0xf0a41d], items: ['table', 'table', 'chair', 'chair', 'parasol', 'bin'] },
    { deg: -114, sign: ['GAMES STOP', 0xe0457e], items: ['foodcart', 'bin', 'ball', 'ball', 'chair'] },
    { deg: -132, sign: ['SERVICE BAY', 0x8a4423], items: ['pallet', 'pallet', 'crate', 'barrel', 'barrier'], boom: 2 },
    { deg: -141, sign: ['GARDEN SHED', 0x3f7f5a], items: ['planter', 'planter', 'bench', 'bin', 'ball'] },
    { deg: -150, sign: ['WEST YARD', 0x8a4423], items: ['crate', 'barrel', 'pallet', 'cone', 'board'], boom: 1 },
    { deg: -169, sign: ['FRONTIER STOCK', 0x8a4423], items: ['crate', 'crate', 'barrel', 'pallet', 'bin'], boom: 1 },
    { deg: -179, r: 105, sign: ['OLD MINE ROAD', 0x2f6f9e], items: ['bench', 'bin', 'board', 'cone', 'planter'] },
  ];
  for (const c of P5_OUTER_STOPS) {
    // Phase 8: the measured empty band sat at r 105-111, so move the default
    // ring 3.5 m outward from r102 without adding another ring of props.
    const R = c.r ?? 105.5;
    const spot = polar(R, c.deg);
    const count = c.items.length;
    c.items.forEach((kind, i) => {
      const kit = OUTER_KIT[kind];
      if (!kit) return;
      const a = (i / count) * Math.PI * 2 + 0.3;
      const x = +(spot.x + Math.cos(a) * 1.15).toFixed(2);
      const z = +(spot.z + Math.sin(a) * 1.15).toFixed(2);
      if (crowdedAt(x, z, 1.0)) return;
      const color = Array.isArray(kit.color) ? kit.color[i % kit.color.length] : kit.color;
      push(kit.type, kit.name, { x, z }, kit.half, color, kit.density, kit.bonus, { rot: (i * 1.4) % 6.28 });
    });
    const sp = polar(R - 1.9, c.deg);
    if (!crowdedAt(sp.x, sp.z, 1.2)) {
      push('parkSign', `${c.sign[0]} SIGN`, { x: +sp.x.toFixed(2), z: +sp.z.toFixed(2) },
        { x: 1.0, y: 0.85, z: 0.08 }, 0x1f4f55, 16, 420,
        { rot: faceHub(c.deg), signText: c.sign[0], signBg: c.sign[1], signFg: 0xfdf6e6 });
    }
    for (let k = 0; k < (c.boom || 0); k += 1) {
      const a = -0.5 + k * 2.2;
      const x = +(spot.x + Math.cos(a) * 2.4).toFixed(2);
      const z = +(spot.z + Math.sin(a) * 2.4).toFixed(2);
      if (crowdedAt(x, z, 1.0)) continue;
      push('boom', 'GAS BOTTLE', { x, z }, { x: 0.42, y: 0.42, z: 0.42 }, 0xd2452c, 40, 3000, { explosive: true, boomKind: 'canister' });
    }
  }

  // ---- phase 8: verified dead spots between the big theme stops ------------
  // Each centre was checked for floor, static and prop clearance at r/deg.
  // They use the outer stop kit and stay low; signs face the hub.
  const P8_GAP_STOPS = [
    { r: 107.6, deg: -25.6, sign: ['MOON PORT FREIGHT', 0x2f6f9e], items: ['crate', 'crate', 'barrel', 'pallet', 'can'] },
    { r: 84.6, deg: -2.7, sign: ['BIG TOP TICKETS', 0xe0457e], items: ['foodcart', 'cart', 'bin', 'board', 'ball'] },
    { r: 105.8, deg: -94.3, sign: ['LANTERN WALK', 0x8a4423], items: ['bench', 'bin', 'crate', 'can', 'barrel'] },
    { r: 108.8, deg: 104.1, sign: ['NORTH FAIR', 0xf0a41d], items: ['foodcart', 'table', 'chair', 'bin', 'board'] },
    { r: 82.8, deg: -58.3, sign: ['COASTER VIEW', 0x2f6f9e], items: ['pallet', 'crate', 'barrel', 'cone', 'barrier'] },
    { r: 80, deg: 143.1, sign: ['FRONTIER TRAIL', 0x3f7f5a], items: ['pallet', 'barrel', 'crate', 'cart', 'bench'] },
  ];
  for (const c of P8_GAP_STOPS) {
    const spot = polar(c.r, c.deg);
    const count = c.items.length;
    c.items.forEach((kind, i) => {
      const kit = OUTER_KIT[kind];
      if (!kit) return;
      const a = (i / count) * Math.PI * 2 + 0.3;
      const x = +(spot.x + Math.cos(a) * 1.15).toFixed(2);
      const z = +(spot.z + Math.sin(a) * 1.15).toFixed(2);
      if (crowdedAt(x, z, 1.0)) return;
      const color = Array.isArray(kit.color) ? kit.color[i % kit.color.length] : kit.color;
      push(kit.type, kit.name, { x, z }, kit.half, color, kit.density, kit.bonus, { rot: (i * 1.4) % 6.28 });
    });
    const sp = polar(c.r - 1.9, c.deg);
    if (!crowdedAt(sp.x, sp.z, 1.2)) {
      push('parkSign', `${c.sign[0]} SIGN`, { x: +sp.x.toFixed(2), z: +sp.z.toFixed(2) },
        { x: 1.0, y: 0.85, z: 0.08 }, 0x1f4f55, 16, 420,
        { rot: faceHub(c.deg), signText: c.sign[0], signBg: c.sign[1], signFg: 0xfdf6e6 });
    }
  }

  // ---- phase 5: small rest stops in the gaps between the big clusters ----
  // The outer ring stops and the lawn stops stand about 25 m apart; the cells
  // between them were still 12-16 m from a loose prop. These compact stops sit
  // on the open grass in the widest gaps, including the inner lawn west of the
  // castle, so every walkable 7.5 m cell is within reach of something to hit.
  const P5_INNER_STOPS = [
    { x: 48.0, z: 0.5, items: ['crate', 'barrel', 'pallet', 'cone', 'bin'] },
    // was x 49.2, z 11.5: the bench there landed inside the funhouse front
    // wall (its lower corner stands at 49.6, 12.4), so the stop sits a little
    // further out on the open grass
    { x: 45.5, z: 7.5, items: ['bench', 'bin', 'cone', 'chair'] },
    { x: 48.2, z: -11.5, items: ['table', 'chair', 'parasol', 'bin'] },
    { x: 55.0, z: 43.3, items: ['table', 'chair', 'chair', 'bin'] },
    { r: 82, deg: 32, items: ['table', 'chair', 'chair', 'crate', 'bin', 'ball'] },
    { r: 82, deg: 64, items: ['table', 'chair', 'parasol', 'bin', 'crate'] },
    { r: 82, deg: 119, items: ['bench', 'bin', 'planter', 'crate'] },
    { r: 84, deg: 112, items: ['bench', 'table', 'parasol', 'bin', 'ball'] },
    { r: 84, deg: -78, items: ['crate', 'crate', 'barrel', 'bin'] },
    // was deg -99: that stop stood where the haunted manor now stands
    { r: 85, deg: -84, items: ['pallet', 'crate', 'cone', 'bin'] },
    { r: 102, deg: -37, items: ['crate', 'barrel', 'pallet', 'cone'] },
    { r: 103, deg: 54, items: ['bench', 'bin', 'cone', 'crate'] },
    { r: 103, deg: 120, items: ['crate', 'barrel', 'pallet', 'cone'] },
    { r: 103, deg: -50, items: ['crate', 'pallet', 'cone', 'bin'] },
    { r: 104, deg: 21, items: ['bench', 'bin', 'board', 'cone', 'crate'] },
    { r: 104, deg: 134, items: ['bench', 'bin', 'planter', 'crate'] },
    { r: 104, deg: 154, items: ['bench', 'bin', 'crate', 'cone'] },
    { r: 105, deg: 80, items: ['crate', 'barrel', 'pallet', 'cone', 'bin'] },
  ];
  for (const c of P5_INNER_STOPS) {
    const spot = c.r === undefined ? { x: c.x, z: c.z } : polar(c.r, c.deg);
    const count = c.items.length;
    c.items.forEach((kind, i) => {
      const kit = OUTER_KIT[kind];
      if (!kit) return;
      const a = (i / count) * Math.PI * 2 + 0.8;
      const x = +(spot.x + Math.cos(a) * 1.2).toFixed(2);
      const z = +(spot.z + Math.sin(a) * 1.2).toFixed(2);
      if (crowdedAt(x, z, 1.0)) return;
      const color = Array.isArray(kit.color) ? kit.color[i % kit.color.length] : kit.color;
      push(kit.type, kit.name, { x, z }, kit.half, color, kit.density, kit.bonus, { rot: (i * 1.4) % 6.28 });
    });
  }

  // ---- phase 6: themed walk stops in the empty reachable cells ----
  // These sit on the open ground along the inner paths between attractions,
  // where the 16 m interaction audit still had zero targets. Each is a small
  // themed cluster (food, seating, photo, prizes, maintenance, carnival) so the
  // walk between rides has something to hit without turning the park into a
  // crate warehouse.
  const P6_WALK_STOPS = [
    { x: 34.0, z: 2.0, items: ['foodcart', 'cart', 'ball', 'ball', 'barrier', 'bin'] },
    { x: 34.0, z: 18.0, items: ['table', 'chair', 'chair', 'parasol', 'bench', 'bin'] },
    // kept clear of the booths at x=50,z=18 and the stalls along z=20
    { x: 46.0, z: 29.0, items: ['barrier', 'barrier', 'board', 'bucket', 'bin'] },
    { x: 114.0, z: 11.0, items: ['cart', 'crate', 'ball', 'ball', 'bin', 'board'] },
    { x: 130.0, z: -14.0, items: ['pallet', 'crate', 'barrel', 'cone', 'bin', 'barrier'] },
    { x: 114.0, z: 34.0, items: ['foodcart', 'bench', 'barrier', 'board', 'cone', 'bin'] },
    // clear of the hub centre: the ride bodies stage at the origin until the
    // first rides.update(), and a bin there is kicked across the map
    { x: 6.0, z: 2.0, items: ['foodcart', 'ball', 'bench', 'bin', 'barrier'] },
    // north of the carousel deck, which fills x=74..86, z=28..40
    { x: 80.0, z: 43.0, items: ['table', 'chair', 'parasol', 'board', 'bin'] },
    { x: 114.0, z: -94.0, items: ['crate', 'pallet', 'barrel', 'cone', 'bin'] },
    { x: 18.0, z: 82.0, items: ['bench', 'planter', 'ball', 'bin', 'crate'] },
  ];
  const WALK_KIT = {
    ...OUTER_KIT,
    bucket: { type: 'can', name: 'POPCORN BUCKET', half: { x: 0.2, y: 0.24, z: 0.2 }, color: 0xffd75e, density: 8, bonus: 250 },
  };
  for (const c of P6_WALK_STOPS) {
    const count = c.items.length;
    c.items.forEach((kind, i) => {
      const kit = WALK_KIT[kind];
      if (!kit) return;
      const a = (i / count) * Math.PI * 2 + 0.55;
      const x = +(c.x + Math.cos(a) * 1.35).toFixed(2);
      const z = +(c.z + Math.sin(a) * 1.35).toFixed(2);
      if (crowdedAt(x, z, 1.0)) return;
      const color = Array.isArray(kit.color) ? kit.color[i % kit.color.length] : kit.color;
      const extra = { rot: (i * 1.3) % 6.28 };
      if (kind === 'board' && c.z > 10 && c.x < 60) Object.assign(extra, { signText: 'PHOTO BOOTH', signBg: '#e0457e', signFg: '#fdf6e6' });
      if (kind === 'board' && c.x > 100 && c.z < 25) Object.assign(extra, { signText: 'PRIZE DISPLAY', signBg: '#2f6f9e', signFg: '#ffd75e' });
      if (kind === 'board' && c.z > 30) Object.assign(extra, { signText: c.x === 82 ? 'TOURIST MAP' : 'CARNIVAL', signBg: '#f0a41d', signFg: '#241d2a' });
      push(kit.type, kit.name, { x, z }, kit.half, color, kit.density, kit.bonus, extra);
    });
  }

  /* ---- PHASE 17: midway life, souvenir stops, popcorn and the ticket chain ---
   * No crates or barrels are added: every new piece is an existing themed prop
   * chosen for the place, set clear of the lane, the ride queues, the castle
   * front and the walk routes. */
  const p17 = (type, name, p, half, color, density, bonus, extra = {}) =>
    push(type, name, { x: p.x, z: p.z, ...(p.y != null ? { y: p.y } : {}) }, half, color, density, bonus, extra);
  const P17 = {
    table: { x: 0.5, y: 0.4, z: 0.5 },
    plush: { x: 0.42, y: 0.46, z: 0.36 },
    ball: { x: 0.3, y: 0.3, z: 0.3 },
    can: { x: 0.2, y: 0.24, z: 0.2 },
    cart: { x: 0.45, y: 0.55, z: 0.32 },
    board: { x: 0.46, y: 0.6, z: 0.14 },
    foodcart: { x: 0.8, y: 0.7, z: 0.5 },
    sign: { x: 0.95, y: 0.75, z: 0.08 },
    tube: { x: 0.42, y: 0.42, z: 0.42 },
    pot: { x: 0.32, y: 0.34, z: 0.32 },
  };
  const MIDWAY_PRIZE_COLOURS = [0xe0457e, 0x2fb9c6, 0xf0a41d, 0x7c4bd0];

  // 1. Midway prizes right beside the games: a rack in every open bay between
  // the north-side booths, with a plush on the counter and a ball peeking out
  // from behind the game fronts, clear of the two players at each counter.
  for (let i = 0; i < 4; i += 1) {
    const bay = [98.3, 107.5, 121.3, 135.1][i];
    const tone = MIDWAY_PRIZE_COLOURS[i];
    p17('table', 'PRIZE RACK', { x: bay, z: 8.1 }, P17.table, 0xf2efe6, 14, 420, { id: `p17PrizeRack${i}` });
    p17('floatToy', 'PLUSH PRIZE', { x: bay, z: 8.1, y: 1.30 }, P17.plush, tone, 4, 500, { id: `p17PrizePlush${i}` });
    p17('ball', 'PRIZE BALL', { x: bay, z: 9.7 }, P17.ball, MIDWAY_PRIZE_COLOURS[(i + 1) % 4], 4, 280, { id: `p17PrizeBall${i}` });
  }

  // 2. Souvenir trolleys and boards beside four ride queues, on the side of
  // the queue path, never on it.
  const SOUVENIR_STOPS = [
    { id: 'wheel', cx: 76.4, cz: 65.8, bx: 76.4, bz: 64.9, tone: 0x2fb9c6 },
    { id: 'teacups', cx: 62.9, cz: 20.3, bx: 62.9, bz: 18.7, tone: 0xe0457e },
    { id: 'flyer', cx: 100.2, cz: 66.8, bx: 100.2, bz: 65.2, tone: 0xf0a41d },
    { id: 'dodgem', cx: 88.9, cz: 22.3, bx: 88.9, bz: 20.7, tone: 0x3fb05f },
  ];
  for (const s of SOUVENIR_STOPS) {
    p17('cart', 'SOUVENIR TROLLEY', { x: s.cx, z: s.cz }, P17.cart, s.tone, 12, 420, { id: `p17SouvenirCart-${s.id}` });
    p17('board', 'SOUVENIRS', { x: s.bx, z: s.bz }, P17.board, 0xffd75e, 10, 300, {
      id: `p17SouvenirBoard-${s.id}`, signText: 'SOUVENIRS', signBg: '#e0457e', signFg: '#fdf6e6', rot: 0,
    });
  }

  // 3. Breakaway popcorn carts: yellow food carts that go up in a chain with
  // their own loose popcorn buckets, on open ground at the gate, the ride
  // district and the midway court.
  const POPCORN_CARTS = [
    { id: 'entry', x: 6.0, z: 12.0 },
    { id: 'ride', x: 70.0, z: 42.0 },
    { id: 'midway', x: 138.4, z: 15.4 },
  ];
  for (const c of POPCORN_CARTS) {
    p17('foodcart', 'POPCORN CART', { x: c.x, z: c.z }, P17.foodcart, 0xf0a41d, 30, 900, {
      id: `p17PopcornCart-${c.id}`, rot: 0, explosive: true, boomKind: 'food', foodKind: 'lemonade',
    });
    p17('can', 'POPCORN BUCKET', { x: c.x - 1.1, z: c.z + 0.35 }, P17.can, 0xffd75e, 8, 250, { id: `p17PopcornBucket-${c.id}-0` });
    p17('can', 'POPCORN BUCKET', { x: c.x + 1.1, z: c.z - 0.25 }, P17.can, 0xffd75e, 8, 250, { id: `p17PopcornBucket-${c.id}-1` });
  }

  // 4. The memorable chain, ticket rack -> balloon rig -> prize cascade. The
  // three stages stand 4.4 m apart in a straight line across the open court
  // behind the games: hit the ticket rack and it pushes into the balloon rig,
  // whose balls roll on into the prize rows. The painted sign faces the lane.
  p17('table', 'TICKET RACK', { x: 112.2, z: 15.4 }, P17.table, 0xf2efe6, 14, 520, { id: 'chainTicketRack' });
  p17('can', 'TICKET ROLL', { x: 111.96, z: 15.35, y: 1.08 }, P17.can, 0xffd75e, 10, 300, { id: 'chainTicketRoll0' });
  p17('can', 'TICKET ROLL', { x: 112.44, z: 15.35, y: 1.08 }, P17.can, 0xe0457e, 10, 300, { id: 'chainTicketRoll1' });
  p17('parkSign', 'TICKETS · BALLOONS · PRIZES', { x: 112.2, z: 17.05 }, P17.sign, 0x1f4f55, 16, 420, {
    id: 'chainTicketSign', rot: 0, signText: 'TICKET · BALLOON · PRIZE', signBg: '#e0457e', signFg: '#fdf6e6',
  });

  p17('table', 'BALLOON RIG', { x: 114.6, z: 15.5 }, P17.table, 0x2fb9c6, 14, 520, { id: 'chainBalloonRig' });
  // four balloons sit on the rig's counter in a tight cluster: when the ticket
  // rack shoves the rig, the whole bunch is carried off into the prize fan
  const BALLOON_SPOTS = [[-0.33, -0.33], [0.33, -0.33], [-0.33, 0.33], [0.33, 0.33]];
  for (const [k, [dx, dz]] of BALLOON_SPOTS.entries()) {
    p17('ball', 'BALLOON', { x: 114.6 + dx, z: 15.5 + dz, y: 1.13 }, P17.ball,
      [0xe0457e, 0x2fb9c6, 0xf0a41d, 0x7c4bd0][k], 4, 320,
      { id: k === 0 ? 'chainBalloonTop' : `chainBalloon${k}` });
  }

  // A compact fan of plush, balls, tins, a ring and a prize pot: each row
  // starts within a finger's width of the one before it, so a small push on
  // the rig travels from toy to toy across the whole prize cascade.
  p17('floatToy', 'PLUSH PRIZE', { x: 115.53, z: 15.35 }, P17.plush, MIDWAY_PRIZE_COLOURS[0], 4, 500, { id: 'chainPrizePlush0' });
  p17('floatToy', 'PLUSH PRIZE', { x: 116.38, z: 14.82 }, P17.plush, MIDWAY_PRIZE_COLOURS[1], 4, 500, { id: 'chainPrizePlush1' });
  p17('floatToy', 'PLUSH PRIZE', { x: 116.38, z: 15.88 }, P17.plush, MIDWAY_PRIZE_COLOURS[2], 4, 500, { id: 'chainPrizePlush2' });
  for (let k = 0; k < 3; k += 1) {
    p17('ball', 'PRIZE BALL', { x: 117.2, z: 14.45 + k * 0.9 }, P17.ball, MIDWAY_PRIZE_COLOURS[(k + 1) % 4], 4, 300, { id: `chainPrizeBall${k}` });
  }
  p17('can', 'PRIZE TIN', { x: 117.72, z: 15.15 }, P17.can, 0xe9eef4, 10, 280, { id: 'chainPrizeCan0' });
  p17('can', 'PRIZE TIN', { x: 117.72, z: 15.75 }, P17.can, 0xffd75e, 10, 280, { id: 'chainPrizeCan1' });
  p17('can', 'PRIZE TIN', { x: 117.72, z: 15.15, y: 0.76 }, P17.can, 0xffd75e, 10, 280, { id: 'chainPrizeCan2' });
  p17('tube', 'PRIZE RING', { x: 118.4, z: 15.4 }, P17.tube, 0x7c4bd0, 4, 300, { id: 'chainPrizeTube' });
  p17('pot', 'PRIZE POT', { x: 119.18, z: 15.55 }, P17.pot, 0xc4753f, 16, 400, { id: 'chainPrizePot' });

  return out;
})();

function createParkProps(RAPIER, world) {
  const out = [];
  PARK_PROPS.forEach((def, i) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(def.x, def.y, def.z)
        .setLinearDamping(0.25)
        .setAngularDamping(0.45),
    );
    if (def.rot) body.setRotation({ x: 0, y: Math.sin(def.rot / 2), z: 0, w: Math.cos(def.rot / 2) }, true);
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(def.half.x, def.half.y, def.half.z)
        .setDensity(def.density)
        .setFriction(0.82)
        .setRestitution(0.14),
      body,
    );
    out.push({
      id: def.id || `parkProp${i}`,
      type: def.type,
      name: def.name,
      pos: { x: def.x, y: def.y, z: def.z },
      half: def.half,
      boxes: [{ half: def.half, offset: { x: 0, y: 0, z: 0 } }],
      color: def.color,
      density: def.density,
      bonus: def.bonus,
      body,
      colliders: [collider],
      // a crate the yard or the midway leaves out can be armed: the street's
      // blast, chain and scoring all act on these three fields and nothing else
      ...(def.explosive ? { explosive: true, armed: true, boomKind: def.boomKind || 'crate' } : {}),
      // a food cart keeps its own palette so a popcorn cart bursts in warm yellow
      ...(def.foodKind ? { foodKind: def.foodKind } : {}),
      // a painted board carries its wording and its paint through to the mesh
      ...(def.signText ? { signText: def.signText, signBg: def.signBg, signFg: def.signFg } : {}),
    });
  });
  return out;
}

function createSmashProps(RAPIER, world) {
  const out = [];
  const add = (id, type, name, x, y, z, half, color, density, bonus) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinearDamping(0.25)
        .setAngularDamping(0.4),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
        .setDensity(density)
        .setFriction(0.86)
        .setRestitution(0.12),
      body,
    );
    out.push({
      id,
      type,
      name,
      pos: { x, y, z },
      half,
      boxes: [{ half, offset: { x: 0, y: 0, z: 0 } }],
      color,
      density,
      bonus,
      body,
      colliders: [collider],
    });
  };

  SMASH_SPOTS.forEach((spot, i) => {
    const H = 0.42;
    // a pyramid of crates: three, two, one
    // three straight columns of three, and one crate on the top of the middle:
    // a column stands where a pyramid of crates would settle into a heap
    const crates = [
      [-0.9, 0.44], [0, 0.44], [0.9, 0.44],
      [-0.9, 1.32], [0, 1.32], [0.9, 1.32],
      [-0.9, 2.2], [0, 2.2], [0.9, 2.2],
      [0, 3.08],
    ];
    crates.forEach(([dx, y], k) => {
      add(`smashCrate${i}-${k}`, 'crate', 'CRATE', spot.x + dx, y, spot.z, { x: H, y: H, z: H }, 0xc9a06a, 26, 400);
    });
    // clay pots on the left, tins on the right
    for (let k = 0; k < 3; k += 1) {
      add(`smashPot${i}-${k}`, 'pot', 'CLAY POT', spot.x - 2.3, 0.34 + k * 0.72, spot.z, { x: 0.3, y: 0.32, z: 0.3 }, 0xc4753f, 16, 350);
    }
    for (let k = 0; k < 3; k += 1) {
      add(`smashTin${i}-${k}`, 'can', 'TIN CAN', spot.x + 2.3, 0.25 + k * 0.55, spot.z, { x: 0.2, y: 0.24, z: 0.2 }, 0xe9eef4, 10, 250);
    }
  });
  return out;
}

/** Every kind of target in the catapult yard: its prop type, name, size,
 *  density and the bonus a hit pays before the level's own trim. */
const LANDING_KIT = {
  plush: { type: 'floatToy', name: 'PLUSH PRIZE', half: { x: 0.42, y: 0.46, z: 0.36 }, density: 4, bonus: 800 },
  giant: { type: 'floatToy', name: 'GIANT TEDDY', half: { x: 0.5, y: 0.54, z: 0.44 }, density: 4, bonus: 1400 },
  ball: { type: 'ball', name: 'PRIZE BALL', half: { x: 0.3, y: 0.3, z: 0.3 }, density: 4, bonus: 500 },
  can: { type: 'can', name: 'PRIZE TIN', half: { x: 0.2, y: 0.24, z: 0.2 }, density: 10, bonus: 500 },
  pot: { type: 'pot', name: 'GOLD POT', half: { x: 0.3, y: 0.32, z: 0.3 }, density: 16, bonus: 600 },
  crate: { type: 'crate', name: 'PRIZE CRATE', half: { x: 0.42, y: 0.42, z: 0.42 }, density: 26, bonus: 900 },
  keg: { type: 'boom', name: 'FIREWORK CRATE', half: { x: 0.42, y: 0.42, z: 0.42 }, density: 40, bonus: 3000 },
};

/** The catapult yard, target by target. Every row is one prop: its kind, where
 *  it stands and its colour. Six clusters sit along the roll line behind the
 *  keep: a plush heap on the touchdown mark, tin and pot towers either side, a
 *  tin totem in the lane, a prize crate wall, a prize line, and a firework
 *  crate finale. The gaps between them clear every visitor, stall and walk
 *  route behind the castle. */
const LANDING_YARD_TARGETS = (() => {
  const out = [];
  const PLUSH = [0xe0457e, 0x2fb9c6, 0xf0a41d, 0x7c4bd0, 0x3fb05f, 0xff6b4a];
  const TINS = [0xffd75e, 0xe0457e, 0x2fb9c6, 0xe9eef4];
  const POTS = [0xe3b23c, 0xc9922c, 0xf0c452];
  const BALLS = [0xe0457e, 0xf0a41d, 0x2fb9c6, 0x7c4bd0];
  // every stacked layer sits a hand's width above the one under it (4 cm), so a
  // stack starts clear of its neighbour and settles cleanly into place
  const STEP = { plush: 0.96, can: 0.52, pot: 0.68, crate: 0.88, giant: 1.04 };
  const add = (kind, x, y, z, color) => out.push({ id: `castleYard${out.length}`, kind, x, y, z, color });
  const floor = (kind, y0 = 0.005) => LANDING_KIT[kind].half.y + y0;

  // 1. PLUSH HEAP on the touchdown mark (x 134-135): a wide soft carpet of two
  //    rows on the ground, three more bridging them, and a golden giant teddy
  //    on the crown
  for (let i = 0; i < 5; i += 1) add('plush', 134.25, floor('plush'), +(-1.8 + i * 0.9).toFixed(2), PLUSH[i % PLUSH.length]);
  for (let i = 0; i < 4; i += 1) add('plush', 135.15, floor('plush'), +(-1.35 + i * 0.9).toFixed(2), PLUSH[(i + 3) % PLUSH.length]);
  for (let i = 0; i < 3; i += 1) {
    add('plush', 134.7, +(floor('plush') + STEP.plush).toFixed(3), +(-0.9 + i * 0.9).toFixed(2), PLUSH[(i + 1) % PLUSH.length]);
  }
  add('giant', 134.7, +(floor('plush') + STEP.plush + STEP.giant).toFixed(3), 0, 0xffd75e);

  // 2. SKITTLE TOWERS either side: four prize tins on each tower, a stack of
  //    three gold pots outside each one
  for (const z of [-2.35, 2.15]) {
    for (let i = 0; i < 4; i += 1) add('can', 137.15, +(floor('can') + i * STEP.can).toFixed(3), z, TINS[i]);
  }
  for (const z of [-3.05, 2.95]) {
    for (let i = 0; i < 3; i += 1) add('pot', 136.55, +(floor('pot', 0.015) + i * STEP.pot).toFixed(3), z, POTS[i]);
  }

  // 3. TIN TOTEM in the lane before the crates: three prize tins, so the roll
  //    from the plush heap always touches a tin as well as a toy
  for (let i = 0; i < 3; i += 1) add('can', 138.45, +(floor('can') + i * STEP.can).toFixed(3), 0, TINS[i]);

  // 4. PRIZE CRATE WALL at x 140.35: three columns two high and a gold cap on
  //    the middle one (each crate stands square on the one under it)
  for (const z of [-0.9, 0, 0.9]) {
    add('crate', 140.35, floor('crate'), z, 0xe8b23a);
    add('crate', 140.35, +(floor('crate') + STEP.crate).toFixed(3), z, 0xf0a41d);
  }
  add('crate', 140.35, +(floor('crate') + STEP.crate * 2).toFixed(3), 0, 0xffd75e);

  // 5. PRIZE LINE on the touchdown mark (x 133.4), just in front of the plush
  //    heap: four beach balls across the lane. The line stood at 143.9, past
  //    the crate wall, but the roll from the chute comes to rest at x 141.5-142.6
  //    against that wall, so the flyer never touched a ball and the plush-and-
  //    ball recipe (PRIZE FIGHT) never fired; behind the heap the plush scatter
  //    knocked the balls away before the flyer arrived. Here the first slide
  //    meets a ball and then the plush (z -0.9 .. 0.9, touching, no middle gap)
  for (let i = 0; i < 4; i += 1) add('ball', 133.4, floor('ball'), [-0.9, -0.3, 0.3, 0.9][i], BALLS[i]);

  // 6. THE FINALE at x 146.4-150.5: a firework crate in the lane, a giant teddy
  //    on each flank, a tin tower and a pot stack behind them, and a crate
  //    goalpost (two high in the middle, one either side)
  add('keg', 146.8, floor('keg'), 0, 0xd2452c);
  add('giant', 146.2, floor('giant'), -2.35, 0xffd75e);
  add('giant', 146.2, floor('giant'), 2.35, 0x2fb9c6);
  for (let i = 0; i < 4; i += 1) add('can', 149.1, +(floor('can') + i * STEP.can).toFixed(3), -2.55, TINS[i]);
  for (let i = 0; i < 3; i += 1) add('pot', 149.1, +(floor('pot', 0.015) + i * STEP.pot).toFixed(3), 2.5, POTS[i]);
  add('crate', 150.1, floor('crate'), 0, 0xe8b23a);
  add('crate', 150.1, +(floor('crate') + STEP.crate).toFixed(3), 0, 0xffd75e);
  add('crate', 150.1, floor('crate'), -0.95, 0xf0a41d);
  add('crate', 150.1, floor('crate'), 0.95, 0xe8b23a);
  return out;
})();

/** The catapult yard as ordinary loose props: every one scatters, breaks, tops
 *  the combo up and pays like the rest of the park's kit. */
function createLandingYard(RAPIER, world) {
  const out = [];
  for (const def of LANDING_YARD_TARGETS) {
    const kit = LANDING_KIT[def.kind];
    if (!kit) continue;
    const h = kit.half;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(def.x, def.y, def.z)
        .setLinearDamping(0.25)
        .setAngularDamping(0.4),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z)
        .setDensity(kit.density)
        .setFriction(0.86)
        .setRestitution(0.14),
      body,
    );
    out.push({
      id: def.id,
      type: kit.type,
      name: kit.name,
      pos: { x: def.x, y: def.y, z: def.z },
      half: { x: h.x, y: h.y, z: h.z },
      boxes: [{ half: { x: h.x, y: h.y, z: h.z }, offset: { x: 0, y: 0, z: 0 } }],
      color: def.color,
      density: kit.density,
      bonus: kit.bonus,
      body,
      colliders: [collider],
      ...(kit.type === 'boom' ? { explosive: true, armed: true, boomKind: 'fireworks' } : {}),
    });
  }
  return out;
}

/**
 * Two side shows either side of the west spoke, so the first thing in front of
 * the sling is something to hit: a pile of powder kegs and a shy of milk
 * bottles. Both are ordinary props, so they scatter, break and pay.
 */
const SIDE_SHOWS = [
  { id: 'kegs', x: 96, z: 6, sign: 'POWDER KEGS', colour: 0x8a4423, mat: 0x3a1c2e },
  { id: 'bottles', x: 96, z: -6, sign: 'BOTTLE ALLEY', colour: 0xf2efe6, mat: 0x1e3a2c },
];

function createSideShows(RAPIER, world) {
  const out = [];
  const add = (id, type, name, x, y, z, half, color, density, bonus, extra) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinearDamping(0.25)
        .setAngularDamping(0.4),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
        .setDensity(density)
        .setFriction(0.86)
        .setRestitution(0.14),
      body,
    );
    out.push({
      id,
      type,
      name,
      pos: { x, y, z },
      half,
      boxes: [{ half, offset: { x: 0, y: 0, z: 0 } }],
      color,
      density,
      bonus,
      body,
      colliders: [collider],
      ...(extra || {}),
    });
  };

  // powder kegs: three on the ground, two, then one, with the top keg charged
  const keg = SIDE_SHOWS[0];
  // the kegs touch: a 0.95 m pitch left 7 cm cracks, and the upper kegs stood
  // over them rather than on them, so the stack fell apart on the first frame
  const rows = [[-0.88, 0], [0, 0], [0.88, 0], [-0.44, 1], [0.44, 1], [0.22, 2]];
  rows.forEach(([dx, row], k) => {
    add(
      `sideKeg${k}`, 'barrel', 'POWDER KEG',
      keg.x + dx, 0.5 + row * 0.96, keg.z,
      { x: 0.44, y: 0.46, z: 0.44 }, 0x8a4423, 20, 800,
      k === 5 ? { explosive: true, boomKind: 'canister', color: 0xc0392b } : null,
    );
  });

  // milk bottles: two rows of five, shoulder to shoulder
  const bot = SIDE_SHOWS[1];
  for (let row = 0; row < 2; row += 1) {
    for (let i = 0; i < 5; i += 1) {
      add(
        `sideBottle${row * 5 + i}`, 'can', 'MILK BOTTLE',
        bot.x + (i - 2) * 0.42, 0.34, bot.z + (row - 0.5) * 0.6,
        { x: 0.17, y: 0.34, z: 0.17 }, 0xf2efe6, 8, 300,
      );
    }
  }
  return out;
}

/** The paint and the boards of the two side shows. */
function buildSideShows(root) {
  const C = THEME_COLORS;
  for (const spot of SIDE_SHOWS) {
    const g = new THREE.Group();
    g.position.set(spot.x, 0, spot.z);
    // the mat they stand on, so a loose bottle still reads as part of the game
    g.add(boxMesh(3.4, 0.06, 2.6, spot.mat, 0, 0.03, 0, { shadow: false }));
    for (const sx of [-1.5, 1.5]) {
      for (const sz of [-1.2, 1.2]) {
        const post = boxMesh(0.12, 0.9, 0.12, C.fence, sx, 0.45, sz, { shadow: false });
        g.add(post);
      }
    }
    // a board on two posts behind the game, facing the sling
    const back = new THREE.Group();
    back.position.set(2.4, 0, 0);
    back.rotation.y = -Math.PI / 2;
    for (const sx of [-1.05, 1.05]) back.add(boxMesh(0.12, 2.1, 0.12, C.steelDark, sx, 1.05, 0, { shadow: false }));
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 0.72),
      new THREE.MeshBasicMaterial({ map: boardTexture(spot.sign, { bg: '#2a1622', fg: '#ffd75e' }) }),
    );
    board.position.set(0, 2.0, 0.08);
    back.add(board);
    const twin = board.clone();
    twin.position.z = -0.02;
    twin.rotation.y = Math.PI;
    twin.material = new THREE.MeshBasicMaterial({ map: boardTexture(spot.sign, { bg: '#2a1622', fg: '#ffd75e' }) });
    back.add(twin);
    g.add(back);
    root.add(g);
  }
}

/** The painted boards at the mouth of the catapult yard, so the landing reads as
 *  a place to aim for from the back door. */
const LANDING_SIGNS = [
  { x: 131.6, z: -4.6 },
  { x: 131.6, z: 4.6 },
];

function buildLandingYardSigns(root) {
  const C = THEME_COLORS;
  for (const spot of LANDING_SIGNS) {
    const g = new THREE.Group();
    g.position.set(spot.x, 0, spot.z);
    g.rotation.y = Math.PI / 2;
    g.add(boxMesh(0.14, 2.9, 0.14, C.steelDark, 0, 1.45, 0, { shadow: false }));
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.72),
      new THREE.MeshBasicMaterial({ map: boardTexture('CASTLE CASCADE', { bg: '#3a1c2e', fg: '#ffd75e' }) }),
    );
    board.position.set(0, 2.7, -0.08);
    board.rotation.y = Math.PI;
    g.add(board);
    const back = board.clone();
    back.position.z = 0.08;
    back.rotation.y = 0;
    g.add(back);
    root.add(g);
  }
}

/** Every new piece, built in one place. The two rides go on `root` because they
 *  move; everything that never moves goes on `deco` and is merged. */
function buildNewLand(root, deco) {
  const updates = [buildDropTower(root), buildDodgem(root)];
  buildSideShows(deco);
  buildFunhouse(deco);
  buildGiftShop(deco);
  buildIceCreamParlour(deco);
  buildDiner(deco);
  buildBandstand(deco);
  buildSnackCarts(deco);
  buildSmashSigns(deco);
  buildLandingYardSigns(deco);
  return updates;
}

/** A board over each stack of crates, so the pile reads as a place to aim at and
 *  not as lost cargo. */
function buildSmashSigns(root) {
  const C = THEME_COLORS;
  for (const spot of SMASH_SPOTS) {
    const dx = Math.cos(spot.deg * RAD);
    const dz = Math.sin(spot.deg * RAD);
    const g = new THREE.Group();
    g.position.set(spot.x - dx * 3.2, 0, spot.z - dz * 3.2);
    g.rotation.y = faceHub(spot.deg);
    g.add(boxMesh(0.14, 2.5, 0.14, C.steelDark, 0, 1.25, 0, { shadow: false }));
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.72),
      new THREE.MeshBasicMaterial({ map: boardTexture('SMASH ALLEY', { bg: '#3a1c2e', fg: '#ffd75e' }) }),
    );
    board.position.set(0, 2.35, -0.08);
    board.rotation.y = Math.PI;
    g.add(board);
    const back = board.clone();
    back.position.z = 0.08;
    back.rotation.y = 0;
    g.add(back);
    root.add(g);
  }
}

/**
 * The night sky over the park: a deep blue dome, a field of stars and a moon.
 * The moon sits on the same line the key light comes from, so the shadows on
 * the ground agree with the moon in the sky.
 */
const NIGHT = {
  // A big moon low over the mountains east of the park: it stands in the pass
  // the far land opens for it (see distantLand.js), so it rises out of a notch
  // in the range instead of behind a peak. The key light stays high, so the
  // park keeps its own shadow length while the moon reads as a moon near the
  // horizon. Its line is the land's line: one table, read by both.
  moonDir: distantLand.moonDir.clone(),
  moonDist: distantLand.MOON.dist,
  moonRadius: distantLand.MOON.radius,
  stars: 1500,
};

function nightSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#03050e');
  grad.addColorStop(0.3, '#060c20');
  grad.addColorStop(0.45, '#0f1a3a');
  grad.addColorStop(0.51, '#22305a');
  grad.addColorStop(0.55, '#3b3358'); // the warm haze the park throws up at the sky
  grad.addColorStop(0.62, '#221d33');
  grad.addColorStop(1, '#0a0912');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The moon's face: a pale disc with a few soft seas, so it is not a flat ball.
 *  Drawn at 256 px because the moon is now big enough to need the detail. */
function moonTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f1e2';
  g.fillRect(0, 0, S, S);
  const r = rng(17);
  // the seas go right round the texture, because the sphere shows any half of it
  // depending on where the camera stands, and a blank quarter looks like a lamp
  const blob = (x, y, rad, alpha) => {
    for (const dx of [-S, 0, S]) {
      const grd = g.createRadialGradient(x + dx, y, 0, x + dx, y, rad);
      grd.addColorStop(0, `rgba(188,188,172,${alpha})`);
      grd.addColorStop(0.7, `rgba(196,196,182,${alpha * 0.45})`);
      grd.addColorStop(1, 'rgba(196,196,182,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(x + dx, y, rad, 0, Math.PI * 2);
      g.fill();
    }
  };
  for (let i = 0; i < 26; i += 1) {
    blob(r() * S, 24 + r() * (S - 48), 12 + r() * 34, 0.42);
  }
  // small bright craters with a rim, so the face has some relief up close
  for (let i = 0; i < 14; i += 1) {
    const x = r() * S;
    const y = 30 + r() * (S - 60);
    const rad = 3 + r() * 7;
    g.strokeStyle = 'rgba(232,232,220,0.5)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(214,214,200,0.34)';
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildNightSky(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(560, 32, 22),
    new THREE.MeshBasicMaterial({ map: nightSkyTexture(), side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }),
  );
  sky.name = 'night-sky';
  scene.add(sky);

  // ---- stars: one cloud, each with its own colour and its own twinkle clock
  const n = NIGHT.stars;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const clock = new Float32Array(n);
  const bright = new Float32Array(n);
  const r = rng(53);
  for (let i = 0; i < n; i += 1) {
    const a = r() * Math.PI * 2;
    const up = Math.pow(r(), 0.72); // more stars low, where the air is thick
    const rad = 535;
    const side = Math.sqrt(Math.max(0, 1 - up * up)) * rad;
    pos[i * 3] = Math.cos(a) * side;
    pos[i * 3 + 1] = up * rad * 0.92 + 6;
    pos[i * 3 + 2] = Math.sin(a) * side;
    const t = r();
    // a few warm giant stars among the white ones
    const warm = t > 0.9;
    const k = 0.5 + r() * 0.5;
    col[i * 3] = (warm ? 1 : 0.8) * k;
    col[i * 3 + 1] = (warm ? 0.84 : 0.87) * k;
    col[i * 3 + 2] = (warm ? 0.62 : 1) * k;
    clock[i] = r() * 6.283;
    bright[i] = 0.55 + r() * 0.45;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const starMat = new THREE.PointsMaterial({
    size: 1.9,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const stars = new THREE.Points(geo, starMat);
  stars.frustumCulled = false;
  stars.name = 'stars';
  scene.add(stars);

  // ---- the moon and its halo
  const moonPos = NIGHT.moonDir.clone().multiplyScalar(NIGHT.moonDist);
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(NIGHT.moonRadius, 32, 24),
    new THREE.MeshBasicMaterial({ map: moonTexture(), fog: false, toneMapped: false }),
  );
  moon.position.copy(moonPos);
  moon.name = 'moon';
  scene.add(moon);

  const halo = document.createElement('canvas');
  halo.width = 128;
  halo.height = 128;
  const hg = halo.getContext('2d');
  const hgrad = hg.createRadialGradient(64, 64, 0, 64, 64, 64);
  hgrad.addColorStop(0, 'rgba(226,236,255,0.55)');
  hgrad.addColorStop(0.24, 'rgba(202,220,255,0.2)');
  hgrad.addColorStop(0.58, 'rgba(180,205,255,0.07)');
  hgrad.addColorStop(1, 'rgba(170,195,255,0)');
  hg.fillStyle = hgrad;
  hg.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(halo), transparent: true, depthWrite: false, fog: false, toneMapped: false }),
  );
  glow.scale.setScalar(NIGHT.moonRadius * 6.5);
  glow.position.copy(moonPos).multiplyScalar(1.03);
  glow.name = 'moon-halo';
  scene.add(glow);

  // the stars breathe on one clock: cheap, and the sky never looks like a still
  return (dt, t) => {
    starMat.opacity = 0.82 + Math.sin(t * 0.7) * 0.1;
  };
}

/**
 * Every light in the park, as one instanced mesh of small glowing bulbs: the
 * rides, the castle, the stalls, the ring road and the plaza. One draw call for
 * the whole park, plus a handful of real lamps so the ground is lit too.
 */
function buildParkLights(root, opts = {}) {
  const WARM = [1.0, 0.74, 0.36];
  const CANDLE = [1.0, 0.9, 0.68];
  const PINK = [1.0, 0.42, 0.72];
  const ICE = [0.46, 0.78, 1.0];
  const GOLD = [1.0, 0.58, 0.14];
  const LIME = [0.66, 1.0, 0.5];
  const bulbs = [];
  const add = (x, y, z, c, s = 1) => bulbs.push({ x, y, z, c, s });
  const ring = (cx, cz, radius, y, count, colour, lift = 0) => {
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const c = Array.isArray(colour[0]) ? colour[i % colour.length] : colour;
      add(cx + Math.cos(a) * radius, y + (i % 2 ? lift : 0), cz + Math.sin(a) * radius, c);
    }
  };

  // ---- the ring road: a lamp every twelve degrees, warm white
  for (let deg = 0; deg < 360; deg += 12) {
    const p = polar(THEME_RING + ROAD_HALF + 1.4, deg);
    add(p.x, 5.1, p.z, CANDLE, 1.5);
    add(p.x, 4.75, p.z, WARM, 0.7);
  }

  // ---- the castle: window rows on the gate side, the keep edge, the towers
  const cw = CASTLE.x - CASTLE.keepHalf - 0.16;
  for (let row = 0; row < 3; row += 1) {
    for (let i = -2; i <= 2; i += 1) {
      add(cw, 4.4 + row * 4.1, CASTLE.z + i * 2.4, CANDLE, 1.35);
    }
  }
  for (let i = 0; i < 14; i += 1) {
    const z = CASTLE.z - CASTLE.keepHalf + (i / 13) * CASTLE.keepHalf * 2;
    add(CASTLE.x - CASTLE.keepHalf - 0.1, 15.7, z, WARM, 0.8);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      ring(CASTLE.x + sx * CASTLE.keepHalf, CASTLE.z + sz * CASTLE.keepHalf, 2.9, 17.3, 10, [WARM, CANDLE], 0.14);
    }
  }
  ring(CASTLE.x, CASTLE.z, 3.8, 24.2, 16, [CANDLE, GOLD], 0.2);
  for (let i = 0; i < 7; i += 1) add(CASTLE.x, 25.4 + i * 1.15, CASTLE.z, GOLD, 0.6);
  // the gate arch
  for (let i = 0; i <= 10; i += 1) {
    const a = (i / 10) * Math.PI;
    add(cw - 0.05, 0.5 + Math.sin(a) * 3.4, CASTLE.z + Math.cos(a) * 3.4, WARM, 1.1);
  }

  // ---- the rides
  const carousel = RIDES.carousel;
  ring(carousel.x, carousel.z, 8.0, 4.9, 30, [CANDLE, WARM], 0.22);
  ring(carousel.x, carousel.z, 8.6, 3.6, 30, [PINK, GOLD], 0.18);
  const flyer = RIDES.flyer;
  for (let i = 0; i < 12; i += 1) add(flyer.x, 5 + i * 2.2, flyer.z, i % 2 ? CANDLE : ICE, 0.85);
  ring(flyer.x, flyer.z, 2.5, 30.6, 12, [CANDLE, PINK], 0.3);
  const balloons = RIDES.balloons;
  for (let i = 0; i < 10; i += 1) add(balloons.x, 3.2 + i * 1.15, balloons.z, i % 2 ? PINK : CANDLE, 0.8);
  ring(balloons.x, balloons.z, 2.2, 14.2, 10, [PINK, CANDLE], 0.16);
  const mill = RIDES.mill;
  for (let i = 0; i < 10; i += 1) add(mill.x, 4 + i * 1.6, mill.z, i % 3 ? WARM : GOLD, 0.8);
  ring(mill.x, mill.z, 2.0, 17.6, 10, [GOLD, CANDLE], 0.2);
  ring(80, 84, 16, WHEEL.hubY, 48, [CANDLE, ICE, CANDLE, PINK], 0);
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    add(80 + Math.cos(a) * 14.6, WHEEL.hubY + Math.sin(a) * 14.6, 83.0, GOLD, 1.15);
  }
  const loop = KIDDIE_LOOP;
  if (loop) ring(loop.x, loop.z, 7.2, 3.1, 24, [ICE, LIME], 0.2);

  // ---- the midway: a string of bulbs down the front of every stall
  for (const st of MIDWAY_STALLS) {
    const ax = Math.cos(st.rot);
    const az = -Math.sin(st.rot);
    for (let i = -2; i <= 2; i += 1) {
      add(st.x + ax * i * 1.05, 3.15 - Math.abs(i) * 0.16, st.z + az * i * 1.05, i % 2 ? CANDLE : WARM, 1.0);
    }
  }

  // ---- the plaza fountains and the hub
  ring(THEME_HUB.x, THEME_HUB.z, 3.4, 0.9, 16, ICE, 0);
  ring(THEME_HUB.x, THEME_HUB.z, 6.4, 0.35, 20, WARM, 0);

  const geo = new THREE.SphereGeometry(0.15, 6, 5);
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    bulbs.length,
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < bulbs.length; i += 1) {
    const b = bulbs[i];
    d.position.set(b.x, b.y, b.z);
    d.scale.setScalar(b.s);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
    col.setRGB(b.c[0], b.c[1], b.c[2]);
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = 'park-bulbs';
  root.add(mesh);

  // ---- pools of light on the paving. The bulbs above are unlit dots, so the
  // ground under the ring road's lamps, the midway and the fountain gets a warm
  // wash of its own: one additive disc, instanced, so the whole park's pools
  // cost one draw call and no extra lights.
  const poolCanvas = document.createElement('canvas');
  poolCanvas.width = 128;
  poolCanvas.height = 128;
  const pg = poolCanvas.getContext('2d');
  const pgrad = pg.createRadialGradient(64, 64, 0, 64, 64, 64);
  pgrad.addColorStop(0, 'rgba(255, 214, 150, 0.85)');
  pgrad.addColorStop(0.45, 'rgba(255, 190, 110, 0.32)');
  pgrad.addColorStop(1, 'rgba(255, 170, 80, 0)');
  pg.fillStyle = pgrad;
  pg.fillRect(0, 0, 128, 128);
  const poolTex = new THREE.CanvasTexture(poolCanvas);
  if ('colorSpace' in poolTex) poolTex.colorSpace = THREE.SRGBColorSpace;
  const pools = [];
  for (let deg = 0; deg < 360; deg += 12) {
    for (const r of [THEME_RING - ROAD_HALF - 1.4, THEME_RING + ROAD_HALF + 1.4]) {
      const p = polar(r, deg);
      pools.push({ x: p.x, z: p.z, s: 11 });
    }
  }
  for (const st of MIDWAY_STALLS) pools.push({ x: st.x, z: st.z, s: 8 });
  for (const p of spokeLampSpots()) pools.push({ x: p.x, z: p.z, s: 9 });
  pools.push({ x: THEME_HUB.x, z: THEME_HUB.z, s: 20 });
  // the wheel and the outer walks get a broad warm wash of their own, so the
  // far fields stay readable at night and not only the entrance and the hub
  pools.push({ x: WHEEL.x, z: WHEEL.z, s: 30 });
  pools.push({ x: NEW_LAND.drop.x, z: NEW_LAND.drop.z, s: 16 });
  pools.push({ x: NEW_LAND.dodgem.x, z: NEW_LAND.dodgem.z, s: 16 });
  const poolMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.55,
    }),
    pools.length,
  );
  const poolDummy = new THREE.Object3D();
  for (let i = 0; i < pools.length; i += 1) {
    const p = pools[i];
    poolDummy.position.set(p.x, 0.06, p.z);
    poolDummy.rotation.set(-Math.PI / 2, 0, 0);
    poolDummy.scale.set(p.s, p.s, 1);
    poolDummy.updateMatrix();
    poolMesh.setMatrixAt(i, poolDummy.matrix);
  }
  poolMesh.instanceMatrix.needsUpdate = true;
  poolMesh.frustumCulled = false;
  poolMesh.name = 'park-light-pools';
  root.add(poolMesh);

  // a few real lamps, so the ground and the body are lit by something warm.
  // Every one of them costs a pass over every lit pixel, so a phone keeps the
  // three that carry the entrance, the castle and the carousel and drops the two
  // fill lamps; the bulbs above still read as light, they just do not light.
  const lamps = [
    [THEME_HUB.x, 9, THEME_HUB.z, 0xffc98a, 62, 90],
    [CASTLE.x - 14, 14, CASTLE.z, 0xffd9a4, 84, 170],
    [carousel.x, 7, carousel.z, 0xffb0d8, 46, 90],
    [carousel.x, 3.4, carousel.z, 0xffe1ef, 22, 45],
    [80, 20, 84, 0xa9c6ff, 50, 80],
  ].slice(0, opts.mobile ? 3 : 5);
  for (const [x, y, z, colour, dist, power] of lamps) {
    const lamp = new THREE.PointLight(colour, power, dist, 2);
    lamp.position.set(x, y, z);
    root.add(lamp);
  }
  return bulbs.length;
}

/* ------------------------------------------------------------- the park train */
/**
 * The park express: a small steam train on a loop inside the fence, running
 * past the rides and under the trees. Every car is a kinematic body with an open
 * top, so a flyer can be thrown into one and carried round the park. A keg of
 * powder stands on the middle car: that is the way off, and the way to score.
 */
const TRAIN = {
  radius: 109, // the coaster owns r 100; the train runs outside it
  y: 0.55,
  cars: 3,
  speed: 5.2, // m/s round the loop
  floorY: 0.95,
};

const TRAIN_POINTS = (() => {
  const pts = [];
  for (let deg = 0; deg < 360; deg += 18) {
    // a slight wobble round the circle: a real line curves, a ring does not
    const r = TRAIN.radius + Math.sin(deg * RAD * 3) * 1.8 + Math.cos(deg * RAD * 2) * 1.4;
    const p = polar(r, deg);
    pts.push(new THREE.Vector3(p.x, TRAIN.y, p.z));
  }
  return pts;
})();

let trainCurve = null;
function trainPath() {
  if (!trainCurve) trainCurve = new THREE.CatmullRomCurve3(TRAIN_POINTS, true, 'catmullrom', 0.35);
  return trainCurve;
}

/** The moving parts the scene keeps: one group per car, and the powder keg. */
const trainVisual = { cars: [], keg: null, smoke: [] };

/** The track, the station and the three cars. */
function buildTrain(root) {
  const curve = trainPath();
  const len = curve.getLength();
  const segs = Math.max(80, Math.round(len / 1.3));
  const railGeo = new THREE.BoxGeometry(0.1, 0.13, 1);
  // unlit steel and timber: at night a Lambert rail turns blue and disappears.
  // Kept dark, so the lit train is the bright thing and not the track.
  const rails = new THREE.InstancedMesh(railGeo, new THREE.MeshBasicMaterial({ color: 0x7f8a96, toneMapped: false }), segs * 2);
  const tieCount = Math.round(len / 1.9);
  const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(1.95, 0.11, 0.28), new THREE.MeshBasicMaterial({ color: 0x4b3524, toneMapped: false }), tieCount);
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const p = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, 1);
  const segLen = len / segs;
  for (let i = 0; i < segs; i += 1) {
    const u = i / segs;
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tan);
    side.crossVectors(tan, up).normalize();
    dummy.quaternion.setFromUnitVectors(forward, tan);
    for (const s of [-1, 1]) {
      dummy.position.copy(p).addScaledVector(side, 0.72 * s);
      dummy.scale.set(1, 1, segLen + 0.06);
      dummy.updateMatrix();
      rails.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), dummy.matrix);
    }
    dummy.scale.set(1, 1, 1);
  }
  rails.instanceMatrix.needsUpdate = true;
  rails.castShadow = false;
  for (let i = 0; i < tieCount; i += 1) {
    const u = (i * 1.9) / len;
    curve.getPointAt(u % 1, p);
    curve.getTangentAt(u % 1, tan);
    dummy.position.copy(p);
    dummy.position.y = TRAIN.y + 0.02;
    dummy.quaternion.setFromUnitVectors(forward, tan);
    dummy.updateMatrix();
    ties.setMatrixAt(i, dummy.matrix);
  }
  ties.instanceMatrix.needsUpdate = true;
  root.add(rails, ties);

  // the station: the west side of the loop, where the entrance path crosses the
  // line, so the train is the first thing a player sees on the way in
  let su = 0;
  let best = 1e9;
  for (let i = 0; i < 360; i += 1) {
    const q = curve.getPointAt(i / 360);
    const d = Math.hypot(q.x + 24, q.z + 14);
    if (d < best) {
      best = d;
      su = i / 360;
    }
  }
  const sp = curve.getPointAt(su);
  const st = curve.getTangentAt(su);
  const syaw = Math.atan2(st.x, st.z);
  const station = new THREE.Group();
  station.position.set(sp.x, 0, sp.z);
  station.rotation.y = syaw;
  // the platform sits on the outside of the loop, clear of the rails
  station.add(boxMesh(3.2, 0.34, 9.0, 0xc9b394, 2.5, 0.17, 0));
  station.add(boxMesh(3.2, 0.12, 9.0, 0xe0cba8, 2.5, 0.38, 0, { shadow: false }));
  for (const sz of [-1, 1]) {
    station.add(cylMesh(0.1, 3.0, 0x3c4550, 4.0, 1.7, sz * 4.2, 8));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2b0, toneMapped: false }));
    lamp.position.set(4.0, 3.3, sz * 4.2);
    station.add(lamp);
  }
  const board = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), mat(0x2a3a5c, { map: boardTexture('PARK EXPRESS', { bg: '#1f3358', fg: '#ffe6a8' }) }));
  board.position.set(3.0, 2.5, -3.0);
  board.rotation.y = -Math.PI / 2;
  station.add(board);
  root.add(station);

  // ---- the three cars
  trainVisual.cars = [];
  for (let i = 0; i < TRAIN.cars; i += 1) {
    const g = new THREE.Group();
    const loco = i === 0;
    const bodyColour = loco ? 0x2f7a5a : 0xb04a38;
    const trim = 0xffc95a;
    // chassis and wheels
    g.add(boxMesh(2.2, 0.3, 5.0, 0x2b2f36, 0, 0.2, 0, { shadow: false }));
    for (const dx of [-0.95, 0.95]) {
      for (const dz of [-1.6, 0, 1.6]) {
        const wheel = cylMesh(0.34, 0.16, 0x1c1f24, dx, 0.34, dz, 10);
        wheel.rotation.z = Math.PI / 2;
        g.add(wheel);
      }
    }
    // the open box a flyer lands in: a floor, four walls, no roof
    g.add(boxMesh(2.2, 0.18, 5.0, bodyColour, 0, 0.44, 0));
    g.add(boxMesh(2.2, 0.7, 0.16, bodyColour, 0, 0.85, -2.42));
    g.add(boxMesh(2.2, 0.7, 0.16, bodyColour, 0, 0.85, 2.42));
    for (const dx of [-1.02, 1.02]) {
      g.add(boxMesh(0.16, 0.7, 5.0, bodyColour, dx, 0.85, 0));
    }
    // gold rail along the top edge: a strip that carries its own light, so the
    // train reads as a lit line against the dark park
    for (const dx of [-1.02, 1.02]) {
      const lip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 5.0), new THREE.MeshBasicMaterial({ color: trim, toneMapped: false }));
      lip.position.set(dx, 1.24, 0);
      g.add(lip);
    }
    for (const dz of [-1.5, 0.2]) {
      g.add(boxMesh(1.7, 0.1, 0.5, 0x8a5f34, 0, 0.68, dz, { shadow: false }));
      g.add(boxMesh(1.7, 0.5, 0.1, 0x8a5f34, 0, 0.92, dz - 0.24, { shadow: false }));
    }
    if (loco) {
      // boiler, cab, chimney and cowcatcher
      const boiler = cylMesh(0.62, 2.2, 0x2f6b4f, 0, 1.0, 1.2, 12);
      boiler.rotation.x = Math.PI / 2;
      g.add(boiler);
      g.add(cylMesh(0.2, 0.75, 0x2b2f36, 0, 1.9, 2.0, 8));
      g.add(cylMesh(0.34, 0.18, 0x1c1f24, 0, 2.3, 2.0, 10));
      g.add(boxMesh(1.9, 1.5, 1.7, 0x275b45, 0, 1.4, -1.5));
      g.add(boxMesh(1.5, 0.5, 0.1, 0x0f1720, 0, 1.75, -2.35, { shadow: false }));
      g.add(boxMesh(1.9, 0.5, 0.5, 0xd94a35, 0, 0.35, 2.65, { shadow: false }));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0c4, toneMapped: false }));
      lamp.position.set(0, 1.5, 2.55);
      g.add(lamp);
    }
    g.visible = true;
    root.add(g);
    trainVisual.cars.push(g);
  }

  // the powder keg on the middle car: red, banded and clearly a way out
  const keg = new THREE.Group();
  keg.add(cylMesh(0.42, 0.95, 0xb23a2a, 0, 0.48, 0, 12));
  for (const y of [0.2, 0.76]) keg.add(cylMesh(0.45, 0.09, 0x2b2f36, 0, y, 0, 12));
  keg.add(cylMesh(0.1, 0.22, 0x2b2f36, 0, 1.05, 0, 8));
  const fuse = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }));
  fuse.position.y = 1.18;
  keg.add(fuse);
  const kegSign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.4), mat(0x2a3a5c, { map: boardTexture('OUCH TO BAIL', { bg: '#5b1f1f', fg: '#ffd9a0' }) }));
  kegSign.position.set(0, 1.45, 0.05);
  kegSign.rotation.y = Math.PI;
  keg.add(kegSign);
  keg.position.set(0, 0, 0);
  root.add(keg);
  trainVisual.keg = keg;
  return { length: len, station: { x: sp.x, z: sp.z } };
}

/**
 * A boardable coaster. The cars are kinematic bodies that follow the track, with
 * a floor and four low walls each, so a rider can land in one and be carried.
 * The ride holds the cars at the station for five seconds, runs one lap, then
 * holds again: a still car is always there to aim at.
 */
function createCoasterRide(RAPIER, world, cfg) {
  const curve = coasterCurve(cfg.points);
  const segs = 480;
  const frames = coasterFrames(curve, segs);
  const bodies = [];
  const seats = [];
  const state = { t: 0, hold: 0, running: false, v: 0, initialWait: true };
  const Cart = COASTER_CART;
  const Station = COASTER_STATION;
  const p0 = curve.getPointAt(0);
  const t0 = curve.getTangentAt(0);
  const stationYaw = Math.atan2(t0.x, t0.z);
  coasterStates[cfg.id] = state;

  // the lit loading platform is solid, flush with the door sill and aligned
  // with the same station transform the drawing uses
  const stationBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
      .setTranslation(p0.x, p0.y, p0.z)
      .setRotation({ x: 0, y: Math.sin(stationYaw / 2), z: 0, w: Math.cos(stationYaw / 2) }),
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(Station.deckHalfX, Station.deckThick / 2, Station.deckHalfZ)
      .setTranslation(Station.deckX, Station.deckTop - Station.deckThick / 2, 0)
      .setFriction(0.88),
    stationBody,
  );
  // the access ramps share the same station-local frame and list as the drawing
  const stationAccess = coasterStationAccess(p0.y);
  for (const r of stationAccess.ramps) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(r.width / 2, r.halfY, r.len / 2)
        .setTranslation(r.x, r.y, r.z)
        .setRotation({ x: Math.sin(r.rotX / 2), y: 0, z: 0, w: Math.cos(r.rotX / 2) })
        .setFriction(0.82),
      stationBody,
    );
  }
  for (const p of stationAccess.pads) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(p.halfX, p.halfY, p.halfZ)
        .setTranslation(p.x, p.y, p.z)
        .setFriction(0.88),
      stationBody,
    );
  }
  const q = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const right = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const point = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const inv = new THREE.Quaternion();
  const assistQ = new THREE.Quaternion();
  const assistTarget = new THREE.Vector3();
  const offsets = [
    { x: -Cart.seatX, y: Cart.seatY, z: Cart.seatZ },
    { x: Cart.seatX, y: Cart.seatY, z: Cart.seatZ },
  ];
  // Occupancy is tracked per flyer and physical car: the two adjacent seat
  // regions in one car are one boarding, and the flyer must leave every car on
  // this ride before another boarding can pay.
  const occupants = new Map();
  // A gentle, capped velocity assist while a body is sitting inside a car keeps
  // it aboard through launch shove and ordinary banked turns. The cap and the
  // upright test below leave drops, loops, collisions and deliberate moves free
  // to throw the rider clear: the body is never parented or position-locked.
  const assistCfg = { maxAccel: 18, maxRel: 6.0, minUp: 0.4, gain: 0.85, minCarSpeed: 0.8, centerPull: 1.2 };

  // One collider recipe in car-local coordinates, shared by every cart. The
  // floor, full -x side wall, split +x side panel with its low boarding sill,
  // nose wall and high back all line up with the moulded drawing and seats.
  function buildCarColliders(body) {
    const add = (hx, hy, hz, x, y, z, friction = 0.25, restitution = 0.05) => {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z)
          .setFriction(friction).setRestitution(restitution),
        body,
      );
    };
    add(Cart.outerHalfW, Cart.floorThick / 2, Cart.outerHalfZ, 0, Cart.floorTop - Cart.floorThick / 2, 0, 0.9, 0.02);
    // low moulded kick lip at the front of each seat base: it keeps a body that
    // lands in the bucket from sliding forward into the footwell, while leaving
    // the cavity open above the floor so a hold pose or an OUCH lunge cannot
    // snag on an internal seat pan
    for (const sx of [-Cart.seatX, Cart.seatX]) {
      add(0.40, 0.32, 0.05, sx, 0.66, Cart.seatZ + Cart.seatHalfZ + 0.05, 0.7, 0.02);
    }
    const sideY = (Cart.sideTop + Cart.floorTop) / 2;
    const sideHalfY = (Cart.sideTop - Cart.floorTop) / 2;
    const wallX = Cart.innerHalfW + Cart.wall / 2;
    // closed outer (-x) side panel
    add(Cart.wall / 2, sideHalfY, Cart.outerHalfZ, -wallX, sideY, 0);
    // platform-side (+x) panel, split beside the seats around the open gate
    const gapRear = Cart.sideGapCenter - Cart.sideGapHalf;
    const gapFront = Cart.sideGapCenter + Cart.sideGapHalf;
    const rearLen = gapRear + Cart.outerHalfZ;
    const rearZ = (-Cart.outerHalfZ + gapRear) / 2;
    const frontLen = Cart.outerHalfZ - gapFront;
    const frontZ = (gapFront + Cart.outerHalfZ) / 2;
    add(Cart.wall / 2, sideHalfY, rearLen / 2, wallX, sideY, rearZ);
    add(Cart.wall / 2, sideHalfY, frontLen / 2, wallX, sideY, frontZ);
    // low sill across the gate: a body can step or lunge over it, not through
    add(Cart.wall / 2, (Cart.sillTop - Cart.floorTop) / 2, Cart.sideGapHalf, wallX, (Cart.sillTop + Cart.floorTop) / 2, Cart.sideGapCenter, 0.3, 0.08);
    // nose and high back
    add(Cart.outerHalfW, (Cart.frontTop - Cart.floorTop) / 2, Cart.wall / 2, 0, (Cart.frontTop + Cart.floorTop) / 2, Cart.innerHalfZ + Cart.wall / 2);
    add(Cart.outerHalfW, (Cart.backTop - Cart.floorTop) / 2, Cart.wall / 2, 0, (Cart.backTop + Cart.floorTop) / 2, -(Cart.innerHalfZ + Cart.wall / 2));
  }

  for (let i = 0; i < cfg.cars; i += 1) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p0.x, 30, p0.z),
    );
    buildCarColliders(body);
    bodies.push(body);
    for (let slot = 0; slot < offsets.length; slot += 1) {
      const off = offsets[slot];
      seats.push({
        kind: 'coaster', name: cfg.name, index: i, car: i, slot,
        x: 0, y: 0, z: 0, used: false, offset: off,
        vx: 0, vy: 0, vz: 0, quat: { x: 0, y: 0, z: 0, w: 1 },
      });
    }
  }

  // Rapier 0.14 can leave a kinematic car's collision shape stale if the body is
  // teleported onto the track on the first step; rebuild the shapes once the
  // cars have reached the station, before a rider can board.
  let collidersFresh = false;
  function refreshCarColliders() {
    for (let i = 0; i < bodies.length; i += 1) {
      const body = bodies[i];
      const stale = [];
      world.colliders.forEach((c) => {
        if (c.parent() && c.parent().handle === body.handle) stale.push(c);
      });
      for (const c of stale) world.removeCollider(c, false);
      buildCarColliders(body);
    }
  }

  /** Put car `i` on the curve at `t`, and carry its seats and its mesh with it. */
  function place(i, t) {
    const wrap = ((t % 1) + 1) % 1;
    // the point comes from the curve itself (a frame table would step the car a
    // metre at a time), and the frame is blended between its two neighbours
    curve.getPointAt(wrap, point);
    const f = wrap * segs;
    const i0 = Math.min(segs, Math.floor(f));
    const i1 = Math.min(segs, i0 + 1);
    const mix = f - i0;
    tan.copy(frames.tans[i0]).lerp(frames.tans[i1], mix).normalize();
    nrm.copy(frames.ups[i0]).lerp(frames.ups[i1], mix).normalize();
    right.crossVectors(nrm, tan).normalize();
    basis.makeBasis(right, nrm, tan);
    q.setFromRotationMatrix(basis);
    pos.copy(point).addScaledVector(nrm, 0.6);
    bodies[i].setNextKinematicTranslation({ x: pos.x, y: pos.y, z: pos.z });
    bodies[i].setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    const mesh = coasterCars[cfg.id] && coasterCars[cfg.id][i];
    if (mesh) {
      mesh.position.copy(pos);
      mesh.quaternion.copy(q);
    }
    for (const seat of seats) {
      if (seat.index !== i) continue;
      tmpV.set(seat.offset.x, seat.offset.y, seat.offset.z).applyQuaternion(q);
      seat.x = pos.x + tmpV.x;
      seat.y = pos.y + tmpV.y;
      seat.z = pos.z + tmpV.z;
      seat.quat = { x: q.x, y: q.y, z: q.z, w: q.w };
    }
  }

  /** Whether a pelvis point is inside car `seat`'s own bucket opening. */
  function inside(seat, p) {
    const l = localOf(seat, p);
    return Math.abs(l.x) <= Cart.seatHalfW
      && Math.abs(l.z) <= Cart.seatHalfZ
      && l.y >= Cart.seatLow && l.y <= Cart.seatHigh;
  }

  /** Is a point still inside the physical cavity of the car the flyer owns? */
  function inCarCavity(seat, p) {
    const l = localOf(seat, p);
    const off = seat.offset;
    const cx = l.x + off.x;
    const cy = l.y + off.y;
    const cz = l.z + off.z;
    return Math.abs(cx) <= Cart.innerHalfW + 0.03
      && Math.abs(cz) <= Cart.innerHalfZ + 0.03
      && cy >= Cart.floorTop - 0.06 && cy <= Cart.backTop + 0.16;
  }

  /** Local coordinates of a world point in a seat's own frame. */
  function localOf(seat, p) {
    inv.set(seat.quat.x, seat.quat.y, seat.quat.z, seat.quat.w).invert();
    tmpV.set(p.x - seat.x, p.y - seat.y, p.z - seat.z).applyQuaternion(inv);
    return tmpV;
  }

  /** Gentle capped velocity assist for a body sitting inside a car. */
  function assistRider(rider, step) {
    if (!rider || !rider.pelvisPos || !rider.pushAir || !(step > 1e-6)) return;
    const p = rider.pelvisPos();
    const v = rider.pelvisLinvel();
    let seat = null;
    let seatLocal = null;
    for (const s of seats) {
      if (!inside(s, p)) continue;
      const l = localOf(s, p);
      const q = s.quat;
      // loops, barrel rolls and steep banked drops release the rider naturally
      const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
      if (upY < assistCfg.minUp) return;
      seat = s;
      seatLocal = { x: l.x, y: l.y, z: l.z };
      break;
    }
    if (!seat) return;
    const svx = seat.vx || 0, svy = seat.vy || 0, svz = seat.vz || 0;
    // A parked car needs no assistance: the rider sits and can always lunge out.
    if (Math.hypot(svx, svy, svz) < assistCfg.minCarSpeed) return;
    // A small pull back toward the seat's own footprint keeps a rider from
    // sliding down the lift hill into the back wall. It is only horizontal in
    // the car frame, is capped with the rest of the assist, and does not touch
    // the vertical velocity, so a drop or a lunge still lifts the body clear.
    assistQ.set(seat.quat.x, seat.quat.y, seat.quat.z, seat.quat.w);
    assistTarget.set(-seatLocal.x * assistCfg.centerPull, 0, -seatLocal.z * assistCfg.centerPull).applyQuaternion(assistQ);
    const dx = svx + assistTarget.x - v.x;
    const dy = svy - v.y;
    const dz = svz + assistTarget.z - v.z;
    const rel = Math.hypot(dx, dy, dz);
    // A real exit, collision or strong OUCH move makes the relative speed jump
    // past the cap; from there the body is on its own and can fly clear.
    if (!(rel > 1e-4) || rel > assistCfg.maxRel) return;
    const maxDv = assistCfg.maxAccel * step;
    const k = Math.min(1, maxDv / rel) * assistCfg.gain;
    if (k > 0) rider.pushAir(dx * k, dy * k, dz * k);
  }

  // The first stop waits for the sling flyer to come into the station approach
  // lane. Once it has, the normal five-second station hold runs, and every
  // return to the station later uses the same five-second stop.
  function riderNear(rider) {
    if (!rider || !rider.pelvisPos) return false;
    const p = rider.pelvisPos();
    const reach = cfg.approach || 70;
    return Math.hypot(p.x - p0.x, p.z - p0.z) <= reach && Math.abs(p.y - p0.y) <= 45;
  }

  function update(step, rider = null) {
    if (state.running) {
      // ease away from the station instead of snapping to full speed in one
      // step: a real rider is not left behind by the launch
      state.v = Math.min(1, state.v + step / 1.1);
      state.t += (step * state.v) / cfg.lap;
      if (state.t >= 1) { state.t = 0; state.running = false; state.hold = 0; state.v = 0; }
    } else if (step > 1e-6) {
      if (state.initialWait && (!rider || riderNear(rider))) state.initialWait = false;
      if (!state.initialWait) state.hold += step;
      state.v = 0;
      if (state.hold >= COASTER_HOLD) { state.running = true; state.hold = 0; state.initialWait = false; }
    }
    const prev = seats.map((s) => ({ x: s.x, y: s.y, z: s.z }));
    for (let i = 0; i < cfg.cars; i += 1) place(i, state.t - i * cfg.gap);
    for (let i = 0; i < seats.length; i += 1) {
      const s = seats[i];
      if (step > 1e-6) {
        s.vx = (s.x - prev[i].x) / step;
        s.vy = (s.y - prev[i].y) / step;
        s.vz = (s.z - prev[i].z) / step;
      } else {
        s.vx = 0; s.vy = 0; s.vz = 0;
      }
    }
    assistRider(rider, step);
    if (!collidersFresh && bodies.length && bodies[0].translation().y < 25) {
      collidersFresh = true;
      refreshCarColliders();
    }
  }

  update(0);

  return {
    name: cfg.name,
    curve,
    seats,
    update,
    /** The station clock, for the tests and for the diagnostics hook. */
    phase: () => ({ running: state.running, t: state.t, hold: state.hold, initialWait: state.initialWait }),
    /** The car's up vector at track position `t`: negative means upside down. */
    upAt(t) {
      const idx = Math.min(segs, Math.max(0, Math.round((((t % 1) + 1) % 1) * segs)));
      return frames.ups[idx].clone();
    },
    reset() {
      state.t = 0; state.hold = 0; state.running = false; state.v = 0; state.initialWait = true;
      occupants.clear();
      for (const seat of seats) { seat.used = false; seat.vx = 0; seat.vy = 0; seat.vz = 0; }
      update(0);
    },
    /** Clear coaster ownership (pause, quit, death or restart). */
    release(flyer = 'player') {
      return occupants.delete(flyer);
    },
    hit() {},
    /**
     * Occupancy is per flyer, ride and physical car. The two adjacent seat
     * regions of a car overlap on purpose, so a body between them used to take
     * both seats on consecutive frames. Now the first entry takes one seat and
     * occupies the car; moving between its seat regions returns null, and the
     * flyer must leave every car on this ride before a new boarding can pay.
     */
    takeSeat(p, flyer = 'player') {
      // Which physical car is the pelvis inside? A body in the narrow bolster
      // gap between the two buckets still belongs to the car it is already in.
      let hitCar = -1;
      let hitSeat = null;
      const occ = occupants.get(flyer);
      for (const seat of seats) {
        if (!inside(seat, p)) continue;
        if (occ && seat.index === occ.car) { hitCar = seat.index; hitSeat = seat; break; }
        if (hitCar < 0) { hitCar = seat.index; hitSeat = seat; }
      }
      if (occ) {
        if (hitCar >= 0) {
          // Still inside the car. Changing buckets in the same contact is not
          // a new boarding and never pays a second time.
          if (occ.car !== hitCar) occ.car = hitCar;
          return null;
        }
        const owned = occ.seat || seats.find((s) => s.index === occ.car && s.used) || null;
        if (owned && inCarCavity(owned, p)) return null;
        // A real exit: the pelvis is outside the physical cavity of this ride.
        // Keep a seat another flyer still holds marked as used.
        for (const seat of seats) {
          let heldByOther = false;
          for (const [key, other] of occupants) {
            if (key !== flyer && other.seat === seat) { heldByOther = true; break; }
          }
          if (!heldByOther) seat.used = false;
        }
        occupants.delete(flyer);
        return null;
      }
      if (hitCar < 0 || !hitSeat) {
        // No contact: a seat left marked from before a pause or quit is stale,
        // so rearm it for the next real boarding (unless another flyer holds it).
        for (const s of seats) {
          if (!s.used) continue;
          let heldByOther = false;
          for (const [key, other] of occupants) {
            if (key !== flyer && other.seat === s) { heldByOther = true; break; }
          }
          if (!heldByOther) s.used = false;
        }
        return null;
      }
      // One bucket pays once; a body in the centre bolster of an unused car
      // takes occupancy without a second catch volume or an award.
      let seat = null;
      for (const s of seats) {
        if (s.index === hitCar && !s.used && inside(s, p)) { seat = s; break; }
      }
      if (!seat) {
        occupants.set(flyer, { car: hitCar, seat: null });
        return null;
      }
      seat.used = true;
      occupants.set(flyer, { car: hitCar, seat });
      return seat;
    },
    /** Read-only occupancy for tests and diagnostics. */
    occupant(flyer = 'player') {
      const occ = occupants.get(flyer);
      return occ ? { ride: cfg.name, car: occ.car, seat: occ.seat ? occ.seat.slot : null } : null;
    },
    /** Is a point inside any car's seat region or physical cavity right now? */
    seated(p) {
      return seats.some((seat) => inside(seat, p) || inCarCavity(seat, p));
    },
  };
}

/**
 * The two scenery coasters (the kiddie loop and the volcano racer) are physical
 * after all: a fixed chain of rail boxes follows the drawn track, and four
 * kinematic cars ride the curve with the same hold-and-lap clock the drawing
 * uses. They pay no seat score: the cars have no seats and no takeSeat hook.
 */
function createScenicCoasterRide(RAPIER, world, cfg) {
  const curve = coasterCurve(cfg.points);
  const len = curve.getLength();
  const segCount = Math.max(32, Math.round(len / 1.2));
  const segHalf = len / segCount / 2 + 0.08;
  const track = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const yAxis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const basis = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const frame = (u) => {
    curve.getPointAt(u, p);
    curve.getTangentAt(u, tan).normalize();
    xAxis.crossVectors(up, tan).normalize();
    yAxis.crossVectors(tan, xAxis).normalize();
    basis.makeBasis(xAxis, yAxis, tan);
    q.setFromRotationMatrix(basis);
  };
  for (let i = 0; i < segCount; i += 1) {
    frame(i / segCount);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.55, 0.09, segHalf)
        .setTranslation(p.x, p.y, p.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.6)
        .setRestitution(0.1),
      track,
    );
  }
  const cars = cfg.cars || 4;
  const bodies = [];
  for (let i = 0; i < cars; i += 1) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    // drawn car shell: 1.9 x 0.8 x 2.3 around p.y + 0.6, with the base skirt
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.95, 0.45, 1.15).setTranslation(0, -0.05, 0).setFriction(0.6).setRestitution(0.1),
      body,
    );
    bodies.push(body);
  }
  const state = { run: 0, hold: 0, waiting: true };
  function place(i, t) {
    const u = ((t % 1) + 1) % 1;
    frame(u);
    bodies[i].setNextKinematicTranslation({ x: p.x, y: p.y + 0.6, z: p.z });
    bodies[i].setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    const mesh = coasterCars[cfg.id] && coasterCars[cfg.id][i];
    if (mesh) {
      mesh.position.set(p.x, p.y + 0.6, p.z);
      mesh.quaternion.copy(q);
    }
  }
  function update(step) {
    // the same station rhythm as the drawn scenery coaster: wait, then lap
    if (state.waiting) {
      state.hold += step;
      if (state.hold >= COASTER_HOLD) { state.waiting = false; state.hold = 0; }
    } else {
      state.run += step / cfg.lap;
      if (state.run >= 1) { state.run = 0; state.waiting = true; state.hold = 0; }
    }
    for (let i = 0; i < cars; i += 1) place(i, state.run + i * cfg.gap);
  }
  update(0);
  return {
    update,
    reset() {
      state.run = 0;
      state.hold = 0;
      state.waiting = true;
      update(0);
    },
  };
}

/** The train's physics: three kinematic cars, the keg, and the ride state. */
function createTrainRide(RAPIER, world) {
  const curve = trainPath();
  const len = curve.getLength();
  const bodies = [];
  const seats = [];
  const state = { t: 0, kegBlown: false, charge: { x: 0, y: TRAIN.floorY + 1, z: 0 } };
  const yawQ = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < TRAIN.cars; i += 1) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, TRAIN.floorY, 0),
    );
    // the floor a body stands on, and four low walls: solid enough to hold a
    // rider in, low enough that a blast throws them clear. The body sits at
    // TRAIN.floorY and every collider matches the drawn carriage's own
    // local space: floor box centre +0.44 (half 0.09), walls centre +0.85
    // (half 0.35, drawn 0.7 tall).
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.09, 2.5).setTranslation(0, 0.44, 0).setFriction(0.85), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.35, 0.08).setTranslation(0, 0.85, 2.42).setRestitution(0.12), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.1, 0.35, 0.08).setTranslation(0, 0.85, -2.42).setRestitution(0.12), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.08, 0.35, 2.5).setTranslation(1.02, 0.85, 0).setRestitution(0.12), body);
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.08, 0.35, 2.5).setTranslation(-1.02, 0.85, 0).setRestitution(0.12), body);
    bodies.push(body);
    seats.push({ kind: 'train', index: i, x: 0, y: TRAIN.floorY, z: 0, yaw: 0, used: false });
  }

  /** Car-local coordinates of a world point, so a body inside a car knows it. */
  function local(seat, p) {
    const dx = p.x - seat.x;
    const dz = p.z - seat.z;
    const c = Math.cos(seat.yaw);
    const s = Math.sin(seat.yaw);
    return { x: dx * c - dz * s, z: dx * s + dz * c };
  }

  function inside(seat, p) {
    const l = local(seat, p);
    if (Math.abs(l.x) > 1.0 || Math.abs(l.z) > 2.3) return false;
    // seat.y is the car origin (TRAIN.floorY); the drawn floor top is +0.53,
    // so the vertical envelope shifts up with it
    return p.y > seat.y - 0.02 && p.y < seat.y + 2.13;
  }

  function update(step) {
    state.t = (state.t + (step * TRAIN.speed) / len) % 1;
    const carGap = 6.6 / len;
    for (let i = 0; i < TRAIN.cars; i += 1) {
      const u = (state.t - i * carGap + 1) % 1;
      const p = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      const yaw = Math.atan2(tan.x, tan.z);
      bodies[i].setNextKinematicTranslation({ x: p.x, y: TRAIN.floorY, z: p.z });
      yawQ.setFromAxisAngle(Y, yaw);
      bodies[i].setNextKinematicRotation({ x: yawQ.x, y: yawQ.y, z: yawQ.z, w: yawQ.w });
      const seat = seats[i];
      seat.x = p.x;
      seat.y = TRAIN.floorY;
      seat.z = p.z;
      seat.yaw = yaw;
      const g = trainVisual.cars[i];
      if (g) {
        g.position.set(p.x, TRAIN.floorY, p.z);
        g.rotation.y = yaw;
      }
    }
    // the keg rides the middle car, just behind its front bench
    const mid = seats[1];
    const kx = mid.x - Math.sin(mid.yaw) * 0.1;
    const kz = mid.z - Math.cos(mid.yaw) * 0.1;
    state.charge.x = kx;
    state.charge.y = mid.y + 0.9;
    state.charge.z = kz;
    if (trainVisual.keg) {
      trainVisual.keg.position.set(kx, mid.y, kz);
      trainVisual.keg.rotation.y = mid.yaw;
    }
  }

  update(0);

  return {
    update,
    seats,
    hit() {},
    takeSeat(p) {
      for (const seat of seats) {
        if (seat.used) continue;
        if (!inside(seat, p)) continue;
        seat.used = true;
        return seat;
      }
      for (const seat of seats) {
        if (seat.used && !inside(seat, p)) seat.used = false;
      }
      return null;
    },
    /** Is the flyer in a car right now? */
    seated(p) {
      return seats.some((seat) => inside(seat, p));
    },
    kegAt() {
      return state.kegBlown ? null : { ...state.charge };
    },
    /** Blow the charge: the keg goes, and this is where the bang happens. */
    blow() {
      if (state.kegBlown) return null;
      state.kegBlown = true;
      if (trainVisual.keg) trainVisual.keg.visible = false;
      return { ...state.charge };
    },
    reset() {
      state.t = 0;
      state.kegBlown = false;
      if (trainVisual.keg) trainVisual.keg.visible = true;
      for (const seat of seats) seat.used = false;
      update(0);
    },
  };
}

/**
 * The layout, for the zone test and for any tool that needs to know where a
 * land is. Read-only: every build and every collider above uses these same
 * objects, so a test that passes here is a test against the park the player
 * gets.
 */
export const THEME_LAYOUT = {
  zones: THEME_ZONES,
  sling: THEME_SLING,
  gate: { x: ARCH.x, z: 0 },
  castle: { ...CASTLE },
  castleChute: {
    zone: { ...CASTLE_CHUTE_GATE.zone },
    door: { ...CASTLE_CHUTE_GATE.door },
    exit: { ...CASTLE_CHUTE_GATE.exit },
    hall: { ...CASTLE_HALL },
  },
  castleLanding: { ...CASTLE_LANDING, count: LANDING_YARD_TARGETS.length },
  manor: {
    ...MANOR,
    frontX: MANOR_FRONT,
    opening: { ...MANOR_OPEN },
    chimney: { ...manorPoint(MANOR_CHIMNEY.x, MANOR_CHIMNEY.z), top: MANOR_CHIMNEY.top },
    door: { ...manorPoint(MANOR_FRONT - 0.2, 0), y: 1.7 },
    hall: { ...manorPoint(MANOR_FRONT + MANOR_OPEN.wall * 0.5, 0), y: 1.55 },
    exit: { ...manorPoint(MANOR_CHIMNEY.x, MANOR_CHIMNEY.z), y: MANOR_CHIMNEY.top + 0.55 },
    axis: { x: Math.cos(MANOR.yaw), z: -Math.sin(MANOR.yaw) },
    side: { x: Math.sin(MANOR.yaw), z: Math.cos(MANOR.yaw) },
    point: manorPoint,
  },
  wheel: { ...WHEEL },
  teacups: { ...TEACUPS },
  kiddie: { ...KIDDIE_LOOP },
  volcano: { ...VOLCANO },
  // the big coaster's own track, point by point, so a test can prove it weaves
  // through the park and still clears every tall ride it passes
  coaster: COASTER.map((p) => ({ ...p })),
  coasterPlan: COASTER_PLAN.map(([deg, r, y]) => ({ deg, r, y })),
  rides: { ...RIDES },
  newLand: { ...NEW_LAND },
  midway: {
    stalls: MIDWAY_STALLS,
    tents: MIDWAY_TENTS,
    games: GAME_SLOTS,
    prize: { ...PRIZE_STATION },
    trucks: FOOD_TRUCKS,
    carts: SNACK_CARTS,
  },
  // the outer lands: their points, their buildings and every pile of props, so
  // the zone test can prove no quarter of the park is left bare
  frontier: { ...FRONTIER, gate: { ...polar(THEME_RING + 14, FRONTIER.deg) } },
  moonPort: { ...MOON_PORT, gate: { ...polar(THEME_RING + 14, MOON_PORT.deg) } },
  bigTop: { ...BIG_TOP },
  hubLawn: { ...HUB_LAWN },
  rocket: { ...ROCKET },
  planetarium: { ...PLANETARIUM },
  outerBuildings: OUTER_BUILDINGS.map((b) => ({ id: b.id, x: b.x, z: b.z, rot: b.rot })),
  outerPiles: OUTER_PILES.map((p) => ({ id: p.id, x: p.x, z: p.z, kind: p.kind, n: p.n })),
  hubFurniture: HUB_FURNITURE.map((f) => ({ id: f.id, x: f.x, z: f.z })),
};

/**
 * The visible half. Called once, from buildScene, with the same device profile
 * the water park gets.
 */
export function buildThemeParkScene(scene, opts = {}) {
  const skyUpdate = buildNightSky(scene);
  // Night: the haze is a deep blue, and it starts nearer than the day's, so the
  // far hills read as a dark edge rather than daylight country. It reaches out
  // far enough for the mountain range to stand in it, and closes well before
  // the last ring of land, so the land never shows an edge.
  if (scene.fog) {
    scene.fog.near = 100;
    scene.fog.far = 460;
    scene.fog.color.setHex(0x0b1226);
  }
  scene.background = new THREE.Color(0x060a16);
  const root = new THREE.Group();
  root.name = 'themepark';
  scene.add(root);

  // the floor: one painted disc, exactly to the fence, so the park is a circle.
  // The material is tinted below white: the park's sky light is bright, and a
  // pure white map over it loses all of its drawn contrast.
  const paverMat = mat(0xffffff, { map: parkPaverTexture() });
  const floor = new THREE.Mesh(
    paveUvs(new THREE.CircleGeometry(THEME_FENCE_R, 96)),
    paverMat,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(THEME_HUB.x, 0.01, THEME_HUB.z);
  floor.receiveShadow = true;
  root.add(floor);

  // the ring road round the hub, and a pale sand kerb line down each edge of it
  const roadMat = paverMat;
  const ring = new THREE.Mesh(
    paveUvs(new THREE.RingGeometry(THEME_RING - ROAD_HALF, THEME_RING + ROAD_HALF, 128, 1)),
    roadMat,
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(THEME_HUB.x, 0.02, THEME_HUB.z);
  ring.receiveShadow = true;
  root.add(ring);
  for (const r of [THEME_RING - ROAD_HALF + 0.1, THEME_RING + ROAD_HALF - 0.1]) {
    const kerb = new THREE.Mesh(new THREE.RingGeometry(r - 0.14, r + 0.14, 128, 1), mat(0xd9b98c));
    kerb.rotation.x = -Math.PI / 2;
    kerb.position.set(THEME_HUB.x, 0.03, THEME_HUB.z);
    root.add(kerb);
  }

  // the gateways: four spokes from the plaza to the ring, and four from the ring
  // out to the big rides. A spoke is its own group, so its length is one number.
  const spoke = (deg, r0, r1) => {
    const g = new THREE.Group();
    g.position.set(THEME_HUB.x, 0.02, THEME_HUB.z);
    g.rotation.y = -deg * RAD;
    const path = new THREE.Mesh(paveUvs(new THREE.PlaneGeometry(r1 - r0, ROAD_HALF * 2)), roadMat);
    path.rotation.x = -Math.PI / 2;
    path.position.x = (r0 + r1) / 2;
    path.receiveShadow = true;
    g.add(path);
    root.add(g);
  };
  for (const deg of [0, 90, 180, 270]) {
    // the spokes start at the castle's court, not at the middle of the castle:
    // the castle stands on the hub now, so a path under it would be under stone
    spoke(deg, 30, THEME_RING - ROAD_HALF);
    spoke(deg, THEME_RING + ROAD_HALF, 98);
  }
  // the outer lands open off the ring road, the way a real park's do: their
  // paths run from the ring out to the fence, and no path cuts the hub lawn
  for (const deg of [203, 326]) spoke(deg, THEME_RING + ROAD_HALF, 96);

  // the plaza at the hub, round the fountain
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(14, 40), mat(0xc6b8a2));
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(THEME_HUB.x, 0.025, THEME_HUB.z);
  plaza.receiveShadow = true;
  root.add(plaza);
  // two inlaid rings in the plaza paving, so the hub reads as a made place and
  // not a plain disc of colour under the fountain
  for (const r of [9.4, 12.4]) {
    const inlay = new THREE.Mesh(new THREE.RingGeometry(r - 0.18, r + 0.18, 96, 1), mat(0xb3a58f));
    inlay.rotation.x = -Math.PI / 2;
    inlay.position.set(THEME_HUB.x, 0.032, THEME_HUB.z);
    inlay.receiveShadow = true;
    root.add(inlay);
  }

  // Dressing that never moves goes into one bucket, so the whole park's fences,
  // bunting, flowers, hedges and trees cost a handful of draw calls, not
  // thousands. Anything that breaks, rides, opens or explodes stays on `root`.
  const deco = new THREE.Group();
  deco.name = 'themepark-dressing';
  root.add(deco);
  buildEntrance(deco);
  buildLaunchTower(deco);
  buildParkMap(deco);
  buildSpokeKerbs(deco);
  buildSpokeLamps(deco);
  buildGameBooths(root);
  // the gate into the games midway, in the gap between two food arcades
  buildMidwayGate(deco, 98);
  buildFountainAndBeds(deco);
  for (const stall of MIDWAY_STALLS) buildStall(deco, stall);
  for (const tent of MIDWAY_TENTS) buildTent(deco, tent);
  buildFerrisWheel(root);
  buildTrain(root);
  buildCastle(root);
  buildFireworkRack(deco);
  buildCastlePlaza(deco);
  buildCastleCourt(deco);
  const rideUpdates = buildRides(root);
  buildParkLights(root, opts);
  const ringStationCue = buildCoasterStation(root, COASTER_RIDES.ring, opts);
  const loopStationCue = buildCoasterStation(root, COASTER_RIDES.loop, opts);
  rideUpdates.push(
    skyUpdate,
    buildCastleSparkles(root),
    buildCarousel(root),
    buildCoaster(root, COASTER, {
      id: 'ring', driven: true, cartShape: 'moulded', cars: COASTER_RIDES.ring.cars,
      car: COASTER_RIDES.ring.car, carAlt: COASTER_RIDES.ring.carAlt,
      postsOk: ringPostOk, segments: 700,
      seatGlow: opts.phase11 === true && COASTER_RIDES.ring.id === COASTER_SEAT_PROTO.rideId,
    }),
    buildCoaster(root, LOOP_ROUTE, {
      id: 'loop', driven: true, cartShape: 'moulded', cars: COASTER_RIDES.loop.cars, rail: 0x2fb9c6,
      car: COASTER_RIDES.loop.car, carAlt: COASTER_RIDES.loop.carAlt, segments: 520,
    }),
    ringStationCue,
    loopStationCue,
    buildSkyBalloon(root),
    buildKiddieLoop(root),
    buildVolcano(root, opts),
    buildVolcanoRacer(root),
  );
  const skyBob = buildSkyDecor(root);
  if (typeof skyBob === 'function') rideUpdates.push(skyBob);
  buildLampsAndFlags(deco);
  buildApproach(deco);
  buildRoadside(deco);
  buildHedges(deco);
  const manorUpdate = buildManor(root, opts);
  const hollowUpdate = buildHauntedHollow(deco);
  if (typeof manorUpdate === 'function') rideUpdates.push(manorUpdate);
  if (typeof hollowUpdate === 'function') rideUpdates.push(hollowUpdate);
  buildRideDistrictGate(deco);
  buildPrizeStation(root);
  buildFoodTrucks(root);
  buildLawns(deco);
  buildLawnDetail(root);
  buildOuterLands(root, deco);
  buildParkTrees(deco);
  buildTeacups(root);
  buildFence(deco);
  rideUpdates.push(...buildNewLand(root, deco));
  // the bulb strings are moved out of the dressing so the merge there cannot
  // swallow them: a string has to stay its own mesh, to go dark when it breaks
  for (const s of RING_STRINGS) {
    const g = skyVisuals.get(`ringString${s.i}`);
    if (g && g.parent) root.add(g);
  }
  const dressingDraws = mergeDressing(deco);
  root.userData.dressingDraws = dressingDraws;
  buildBackdrop(scene, opts);

  // the rides move on their own clock; main.js hands it the frame time
  root.userData.update = (dt, t) => {
    // a builder that draws a ride but drives it itself returns nothing, so the
    // list is filtered rather than trusted: an undefined entry used to throw on
    // every frame, and one throw stops the whole level dead
    for (const step of rideUpdates) if (typeof step === 'function') step(dt, t);
    // the cups and the gondolas follow the kinematic bodies that main.js steps,
    // so the ride a player sees is the ride the solver is actually moving
    updateTeacupMeshes();
    updateFerrisMeshes();
  };

  return root;
}
