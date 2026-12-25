// One grey-box pier, now with a far end to reach. X runs down the pier, Z is across it.
import { prepareProp } from './interactive.js';
import { SITE, siteColliders } from './site.js';
import { prepareVehicle } from './vehicles.js';

const WORLD_GROUP = 0x00010007; // membership: world/props, filter: world + hero ragdoll + npc ragdolls
// No solid wall is thinner than the distance the body covers in one physics step,
// or a fast throw can step straight over it. 46 m/s at the fast 1/240 step is 19 cm.
const MIN_WALL_HALF = 0.15;
// Traffic drives on its own collision layer: it hits the flyer, never the props, so
// the street is not bulldozed flat after a couple of laps.
const TRAFFIC_GROUP = 0x00040002;

const DECK = { xMin: -13, xMax: 22, zHalf: 11 };
// The painted block. The play area (DECK) is still the middle of the street, but the
// world the body can be thrown across runs from the slingshot, past a cross street,
// to a plaza at the far end.
export const GROUND = { xMin: -64, xMax: 136, zMin: -54, zMax: 54 };
// The block the street actually builds on: deck, shop row, plaza, court, yard and the
// hotel. GROUND is the painted street plane and runs ~50 m further out on every side;
// out there the body lands on bare ground, so main.js ends the run instead of leaving
// it lying in an empty lot. Every solid and prop that is meant to be played on is inside.
export const CITY_FIELD = { xMin: -16, xMax: 136, zMin: -40, zMax: 34 };

/** The cross street at the far end of the block (the same numbers as textures.js). */
export const CROSS = { x0: 50, x1: 58 };
/** The paved plaza across the junction: a destination worth flying to. */
export const PLAZA = { x0: 61, x1: 90, zMin: -18, zMax: 18 };

/** The plaza's landmark: a wide stone pool with two tiers of bowls over it. Four
 *  explosive crates sit in the water, and the first one to go up takes the whole
 *  fountain with it. */
export const FOUNTAIN = {
  x: 67.5,
  z: 0,
  rim: 3.8,      // outer half-width of the stone surround
  rimTop: 0.92,  // the coping you can stand on
  poolR: 2.9,    // the water surface
  surface: 0.74,
  floorTop: 0.3,
};

/** The pocket basketball court on the quiet east side of the plaza. */
export const COURT = {
  x: 84.2, z: -12.0,
  halfW: 4.0, halfD: 3.6,
  hoopX: 88.7, hoopZ: -12.0,
};

/** The landmark hotel on the south side of the plaza. Its front faces the
 *  square, its roof carries a pool, and a service door on that roof feeds a
 *  pneumatic chute that fires the body back out through the lobby doors. */
export const HOTEL = {
  x: 77.0,
  z: -28.5,
  halfW: 7.0,      // 14 m wide, taking the place of two plaza lots
  halfD: 7.0,      // 14 m deep, with a forecourt onto the square
  height: 27.0,
  frontZ: -21.5,
  entrance: { x: 77.0, y: 1.05, z: -20.2 },
  // The lobby doors are the hotel's way in: a generous box over the carpet, not
  // a pin-point. Anything slow that reaches it is taken inside and sent up.
  // the trigger is the carpet: 4.6 m wide and 6 m deep, so a body that reaches
  // the red runner is taken in, and the place to walk to is the place drawn
  lobbyDoor: { x: 77.0, y: 1.05, z: -19.4, hx: 2.5, hy: 2.2, hz: 2.8 },
  // and this is the way out: a steel mouth above the parapet, aimed at the
  // square. The launch origin sits outside the mouth so a body never starts a
  // flight inside the housing.
  roofVent: { x: 77.0, y: 28.35, z: -19.6 },
  launchDir: { x: 0, y: 0.55, z: 1 },
  launchSpeed: 17,
  bulkhead: { x: 80.6, z: -24.9, halfW: 1.5, halfD: 1.1, height: 2.7 },
  // The door sits in the west face of the bulkhead, turned square at the sling
  // and the chase camera. From the launch you see a lit doorway rather than an
  // anonymous blank wall on the far side of the roof.
  roofDoor: { x: 78.96, y: 27.75, z: -24.9, hx: 0.55, hy: 1.2, hz: 0.9 },
  // A real 3 m dive basin. The tower collider is split around this opening, so
  // the body can fall all the way to the tiled floor instead of stopping at roof
  // level; the three pool bombs sit on that floor.
  pool: { x: 75.0, z: -29.4, halfW: 3.0, halfD: 2.6, bottom: 24.2, surface: 27.16 },
};

/** Glazed panes on the hotel's plaza front. They are ordinary breakable windows,
 *  so a launch that reaches one takes the whole sheet out; the entrance itself
 *  stays clear, because the roof chute fires the body back out through it. */
export const HOTEL_GLASS = (() => {
  const H = HOTEL;
  const z = H.frontZ + 0.3;
  const pane = (id, name, x, y, w, h, bonus) => ({
    id,
    type: 'window',
    name,
    pos: { x, y, z },
    rotY: 0, // the pane's face looks out at the plaza
    kinematic: true,
    density: 26,
    bonus,
    breakable: 'glass',
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: w / 2, y: h / 2, z: 0.07 } }],
  });
  return [
    // the two lobby bays either side of the doors
    pane('hotelGlassW', 'HOTEL LOBBY GLASS', H.x - 4.2, 1.75, 2.4, 3.0, 900),
    pane('hotelGlassE', 'HOTEL LOBBY GLASS', H.x + 4.2, 1.75, 2.4, 3.0, 900),
    // two bands of upper windows, between the balcony floors
    pane('hotelBand1', 'HOTEL WINDOW', H.x, 8.9, 6.0, 2.2, 1200),
    pane('hotelBand2', 'HOTEL WINDOW', H.x, 13.3, 6.0, 2.2, 1200),
  ];
})();

/** The city builder hands over the faces of the blocks it glazed; each one becomes
 *  the same breakable window a shopfront has, on a building the flyer can reach. */
function blockGlassDefs(list) {
  return (list || []).map((g, i) => ({
    id: `blockGlass${i + 1}`,
    type: 'window',
    name: 'BUILDING GLASS',
    pos: { x: g.x, y: g.y, z: g.z },
    rotY: g.dir > 0 ? Math.PI : 0,
    kinematic: true,
    density: 26,
    bonus: 750,
    breakable: 'glass',
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: g.w / 2, y: g.h / 2, z: 0.07 } }],
  }));
}

/** Solid parts of the hotel: the tower, the roof deck around the pool, the pool
 *  floor and the roof-access bulkhead. The door itself is a trigger in main.js,
 *  not a hole in the building shell. */
function hotelStaticBoxes() {
  const H = HOTEL;
  const roof = H.height;
  const top = roof - 0.1;
  const p0 = H.pool.x - H.pool.halfW;
  const p1 = H.pool.x + H.pool.halfW;
  const q0 = H.pool.z - H.pool.halfD;
  const q1 = H.pool.z + H.pool.halfD;
  const out = [];

  // The tower shell is split around the pool rather than being one solid box.
  // That leaves a genuine open shaft from the roof down to the basin floor, so
  // the body can sink, the water column can rise and the bombs can sit deep.
  const tower = (x0, x1, z0, z1) => out.push({
    pos: { x: (x0 + x1) / 2, y: top / 2, z: (z0 + z1) / 2 },
    half: { x: (x1 - x0) / 2, y: top / 2, z: (z1 - z0) / 2 },
    color: 0x8d7d6c,
    visual: false,
  });
  tower(H.x - H.halfW, p0, H.z - H.halfD, H.z + H.halfD);
  tower(p1, H.x + H.halfW, H.z - H.halfD, H.z + H.halfD);
  tower(p0, p1, H.z - H.halfD, q0);
  tower(p0, p1, q1, H.z + H.halfD);
  // solid foundation under the open pool shaft
  out.push({
    pos: { x: H.pool.x, y: (H.pool.bottom - 0.2) / 2, z: H.pool.z },
    half: { x: H.pool.halfW, y: (H.pool.bottom - 0.2) / 2, z: H.pool.halfD },
    color: 0x6f7a72,
    visual: false,
  });

  // roof deck: four bands around the pool opening
  const deck = (x0, x1, z0, z1) => out.push({
    pos: { x: (x0 + x1) / 2, y: roof - 0.02, z: (z0 + z1) / 2 },
    half: { x: Math.max(0.01, (x1 - x0) / 2), y: 0.12, z: Math.max(0.01, (z1 - z0) / 2) },
    visual: false,
  });
  deck(H.x - H.halfW, p0, H.z - H.halfD, H.z + H.halfD);
  deck(p1, H.x + H.halfW, H.z - H.halfD, H.z + H.halfD);
  deck(p0, p1, H.z - H.halfD, q0);
  deck(p0, p1, q1, H.z + H.halfD);

  // the pool floor sits just below the waterline, so a body can land in it and
  // still roll back out over the low coping
  out.push({
    pos: { x: H.pool.x, y: H.pool.bottom - 0.1, z: H.pool.z },
    half: { x: H.pool.halfW, y: 0.1, z: H.pool.halfD },
    visual: false,
  });

  // stair bulkhead on the roof; its street-side face carries the door trigger
  const b = H.bulkhead;
  out.push({
    pos: { x: b.x, y: roof + b.height / 2, z: b.z },
    half: { x: b.halfW, y: b.height / 2, z: b.halfD },
    visual: false,
  });

  // phase 6: the little facade balconies are real landing ledges too. Their
  // drawn ledges are 2.2 x 0.13 x 0.9 at z front + 0.55 on four floors.
  for (const y of [6.7, 11.1, 15.5, 19.9]) {
    for (const bx of [-4.8, 0, 4.8]) {
      out.push({
        pos: { x: H.x + bx, y, z: H.frontZ + 0.55 },
        half: { x: 1.1, y: 0.065, z: 0.45 },
        visual: false,
      });
    }
  }

  // low parapet: enough to read as a roof, low enough to fly over
  const parapet = (x0, x1, z0, z1) => out.push({
    pos: { x: (x0 + x1) / 2, y: roof + 0.3, z: (z0 + z1) / 2 },
    half: { x: Math.max(0.06, (x1 - x0) / 2), y: 0.3, z: Math.max(0.06, (z1 - z0) / 2) },
    visual: false,
  });
  parapet(H.x - H.halfW, H.x + H.halfW, H.z - H.halfD, H.z - H.halfD + 0.18);
  parapet(H.x - H.halfW, H.x + H.halfW, H.z + H.halfD - 0.18, H.z + H.halfD);
  parapet(H.x - H.halfW, H.x - H.halfW + 0.18, H.z - H.halfD, H.z + H.halfD);
  parapet(H.x + H.halfW - 0.18, H.x + H.halfW, H.z - H.halfD, H.z + H.halfD);

  return out;
}

/** Shop shell geometry, shared with city.js so the shell, the colliders and the
 *  shopfront all come from the same numbers. */
export const SHOP = {
  halfW: 3.5,   // 7 m wide
  halfD: 2.2,   // 4.4 m deep: enough room to be thrown right inside
  wallH: 4.0,
  post: 0.45,   // brick pier either side of the glass
  openTop: 3.2, // clear height of the entrance
};

/** The shops along the street: one definition drives the shell, the colliders,
 *  the breakable window and whatever is inside. */
export const SHOPS = [
  { id: 'A', x: 7.5, z: 14.6, face: -1, wall: 0x9c6b4a, trim: 0xd9d3c4, sign: 'CORNER STORE', signBg: '#1f5f4a', windowId: 'window1', bombs: 1, kind: 'store', boomKind: 'crate' },
  { id: 'B', x: 1.0, z: -14.6, face: 1, wall: 0x7d8790, trim: 0xe4dfd2, sign: 'PAWN & GOLD', signBg: '#6a2c1e', windowId: 'window2', bombs: 0, kind: 'pawn', boomKind: 'crate', chimney: true },
  { id: 'C', x: 17.0, z: -14.6, face: 1, wall: 0x8a5a3c, trim: 0xe8e0cf, sign: 'HARDWARE', signBg: '#2f3f52', windowId: 'window3', bombs: 2, kind: 'hardware', boomKind: 'canister' },
  { id: 'D', x: -8.0, z: 14.6, face: -1, wall: 0x77705f, trim: 0xdfd8c8, sign: 'DINER', signBg: '#7a2f28', windowId: 'window4', bombs: 0, kind: 'diner', boomKind: 'crate', chimney: true },
  // the next stretch of the block: more glass to go through
  { id: 'E', x: 27.0, z: 14.6, face: -1, wall: 0x6f7f6a, trim: 0xe6dfcd, sign: 'FLOWERS', signBg: '#3c5a36', windowId: 'window5', bombs: 1, kind: 'flowers', boomKind: 'canister' },
  { id: 'F', x: 33.5, z: -14.6, face: 1, wall: 0x8d6f52, trim: 0xefe6d4, sign: 'PIZZA', signBg: '#8c2b22', windowId: 'window6', bombs: 0, kind: 'pizza', boomKind: 'bbq', chimney: true },
  { id: 'G', x: 45.5, z: 14.6, face: -1, wall: 0x6d7684, trim: 0xdfe3e6, sign: 'BOOKS', signBg: '#2c4257', windowId: 'window7', bombs: 2, kind: 'books', boomKind: 'fireworks' },
];

// Brick chimney stacks on some of the shop roofs. The stack is a square flue
// open at the top: drop the body in and the backdraft fires it into the sky.
// The numbers live here so the renderer, the colliders and the tests all agree.
export const CHIMNEY = { half: 0.56, height: 2.05, wall: 0.14 };

export const CHIMNEYS = SHOPS.filter((s) => s.chimney).map((s) => {
  const x = s.x + 1.6;
  const z = s.z - s.face * 0.45;
  const { half, height, wall } = CHIMNEY;
  const base = SHOP.wallH;
  const top = base + height;
  const wallY = base + height / 2;
  return {
    shop: s.id,
    x,
    z,
    base,
    top,
    half,
    wall,
    inner: half - wall,
    colliders: [
      { x, y: wallY, z: z - half + wall / 2, hx: half, hy: height / 2, hz: wall / 2 },
      { x, y: wallY, z: z + half - wall / 2, hx: half, hy: height / 2, hz: wall / 2 },
      { x: x - half + wall / 2, y: wallY, z, hx: wall / 2, hy: height / 2, hz: half - wall },
      { x: x + half - wall / 2, y: wallY, z, hx: wall / 2, hy: height / 2, hz: half - wall },
    ],
  };
});

/** Every shell box that makes up a shop, generated so every shop matches. */
function shopStaticBoxes() {
  const out = [];
  const S = SHOP;
  for (const s of SHOPS) {
    const front = s.z + s.face * S.halfD;   // the glass line, toward the street
    const back = s.z - s.face * S.halfD;    // the solid wall, away from the street
    const add = (x, y, z, hx, hy, hz, part) => out.push({
      pos: { x, y, z },
      half: { x: hx, y: hy, z: hz },
      color: part === 'roof' ? 0x5b5f66 : s.wall,
      visual: false,
      shop: s.id,
      shopPart: part,
    });
    // the back of the shop, well behind the entrance
    add(s.x, S.wallH / 2, back - s.face * 0.1, S.halfW, S.wallH / 2, 0.1, 'back');
    // side walls run the full depth
    add(s.x - S.halfW + 0.1, S.wallH / 2, s.z, 0.1, S.wallH / 2, S.halfD, 'side');
    add(s.x + S.halfW - 0.1, S.wallH / 2, s.z, 0.1, S.wallH / 2, S.halfD, 'side');
    add(s.x, S.wallH - 0.1, s.z, S.halfW + 0.15, 0.1, S.halfD + 0.15, 'roof');
    // brick piers either side of the glass
    const px = S.halfW - S.post / 2;
    add(s.x - px, S.openTop / 2, front, S.post, S.openTop / 2, 0.12, 'front');
    add(s.x + px, S.openTop / 2, front, S.post, S.openTop / 2, 0.12, 'front');
    // header above head height, so a launched body flies straight under it
    add(s.x, (S.openTop + S.wallH) / 2, front, S.halfW, (S.wallH - S.openTop) / 2, 0.12, 'header');
    // a counter inside, off to one side so the doorway stays clear
    add(s.x + 1.5, 0.5, s.z + s.face * 0.35, 0.85, 0.5, 0.32, 'counter');
  }
  return out;
}

/** Big fixed set pieces around the block. Their colliders come from these boxes;
 *  city.js draws the dressing from the same list, tagged by material. */
export const SET_PIECES = [
  // ---- the plaza across the junction: a stage and a fountain to land on ----
  { tag: 'stone', pos: { x: 78, y: 0.3, z: 0 }, half: { x: 4.6, y: 0.3, z: 3.2 } },
  { tag: 'stone', pos: { x: 78, y: 0.64, z: -3.25 }, half: { x: 4.6, y: 0.08, z: 0.45 } },
  // the fountain: a square coping you can land on, a sunk pool floor inside it,
  // and the two tiers of the centrepiece to bounce off
  { tag: 'stone', noDraw: true, pos: { x: 67.5, y: 0.46, z: -3.35 }, half: { x: 3.8, y: 0.46, z: 0.45 } },
  { tag: 'stone', noDraw: true, pos: { x: 67.5, y: 0.46, z: 3.35 }, half: { x: 3.8, y: 0.46, z: 0.45 } },
  { tag: 'stone', noDraw: true, pos: { x: 64.15, y: 0.46, z: 0 }, half: { x: 0.45, y: 0.46, z: 2.9 } },
  { tag: 'stone', noDraw: true, pos: { x: 70.85, y: 0.46, z: 0 }, half: { x: 0.45, y: 0.46, z: 2.9 } },
  { tag: 'stone', noDraw: true, pos: { x: 67.5, y: 0.2, z: 0 }, half: { x: 2.9, y: 0.1, z: 2.9 } },
  { tag: 'stone', noDraw: true, pos: { x: 67.5, y: 1.14, z: 0 }, half: { x: 1.2, y: 0.8, z: 1.2 } },
  { tag: 'stone', noDraw: true, pos: { x: 67.5, y: 1.95, z: 0 }, half: { x: 2.0, y: 0.17, z: 2.0 } },
  // ---- construction site behind the shops: scaffolding decks you can land on ----
  { tag: 'steel', pos: { x: 35, y: 2.6, z: 15.2 }, half: { x: 2.6, y: 0.08, z: 1.7 } },
  { tag: 'steel', pos: { x: 35, y: 5.2, z: 15.2 }, half: { x: 2.6, y: 0.08, z: 1.7 } },
  { tag: 'brick', pos: { x: 41.5, y: 3.0, z: 26 }, half: { x: 4.0, y: 3.0, z: 0.18 } },
  { tag: 'brick', pos: { x: 37.5, y: 3.0, z: 24 }, half: { x: 0.18, y: 3.0, z: 2.0 } },
  { tag: 'brick', pos: { x: 45.5, y: 3.0, z: 24 }, half: { x: 0.18, y: 3.0, z: 2.0 } },

  // ---- service alley between the pawn shop and the hardware store ----
  // two low annexes leave a 3.8 m passage running back from the pavement
  { tag: 'brick', pos: { x: 5.85, y: 1.8, z: -15.7 }, half: { x: 1.35, y: 1.8, z: 2.9 } },
  { tag: 'brick', pos: { x: 12.25, y: 1.8, z: -15.7 }, half: { x: 1.25, y: 1.8, z: 2.9 } },
  // an overhead catwalk: something to land on, and something to duck under
  { tag: 'steel', pos: { x: 9.1, y: 3.45, z: -15.2 }, half: { x: 1.9, y: 0.07, z: 0.6 } },
  { tag: 'steel', pos: { x: 7.35, y: 1.72, z: -14.8 }, half: { x: 0.06, y: 1.72, z: 0.06 } },
  { tag: 'steel', pos: { x: 10.85, y: 1.72, z: -14.8 }, half: { x: 0.06, y: 1.72, z: 0.06 } },

  // ---- a loading dock behind the bookshop, inside the service yard ----
  { tag: 'stone', pos: { x: 46.6, y: 0.24, z: 17.35 }, half: { x: 1.1, y: 0.24, z: 0.5 } },

  // ---- a produce shelf outside the flower shop ----
  { tag: 'wood', pos: { x: 24.9, y: 0.3, z: 9.6 }, half: { x: 1.0, y: 0.3, z: 0.42 } },

  // ---- bus shelter on the near pavement ----
  { tag: 'steel', pos: { x: 22.5, y: 2.35, z: 6.1 }, half: { x: 2.2, y: 0.08, z: 0.85 } },
  { tag: 'steel', pos: { x: 20.5, y: 1.15, z: 6.1 }, half: { x: 0.07, y: 1.15, z: 0.07 } },
  { tag: 'steel', pos: { x: 24.5, y: 1.15, z: 6.1 }, half: { x: 0.07, y: 1.15, z: 0.07 } },
  { tag: 'wood', pos: { x: 22.5, y: 0.45, z: 6.1 }, half: { x: 1.9, y: 0.06, z: 0.34 } },

  // ---- rooftop plant on the shops: reachable, and solid when you land on it ----
  { tag: 'steel', pos: { x: 6.0, y: 4.4, z: 15.2 }, half: { x: 0.72, y: 0.4, z: 0.5 } },
  { tag: 'steel', pos: { x: 1.6, y: 4.75, z: -15.2 }, half: { x: 0.24, y: 0.75, z: 0.24 } },
  { tag: 'steel', pos: { x: 18.4, y: 4.45, z: -15.4 }, half: { x: 0.9, y: 0.45, z: 0.55 } },
  { tag: 'wood', pos: { x: 26.0, y: 4.55, z: 15.4 }, half: { x: 1.1, y: 0.55, z: 0.35 } },
  { tag: 'brick', pos: { x: 34.6, y: 4.9, z: -15.2 }, half: { x: 0.45, y: 0.9, z: 0.45 } },
  { tag: 'steel', pos: { x: 46.2, y: 4.5, z: 15.0 }, half: { x: 0.8, y: 0.5, z: 0.6 } },

  // ---- the plaza: a stage backdrop and a row of bollards by the crossing ----
  { tag: 'wood', pos: { x: 78, y: 3.4, z: -5.2 }, half: { x: 4.4, y: 1.2, z: 0.14 } },
  { tag: 'stone', pos: { x: 61.6, y: 0.35, z: 5.4 }, half: { x: 0.16, y: 0.35, z: 0.16 } },
  { tag: 'stone', pos: { x: 61.6, y: 0.35, z: 1.8 }, half: { x: 0.16, y: 0.35, z: 0.16 } },
  { tag: 'stone', pos: { x: 61.6, y: 0.35, z: -1.8 }, half: { x: 0.16, y: 0.35, z: 0.16 } },
  { tag: 'stone', pos: { x: 61.6, y: 0.35, z: -5.4 }, half: { x: 0.16, y: 0.35, z: 0.16 } },

  // ---- phase 5: rooftop plant, drawn in city.js ----------------------------
  // The water tank on the pizza roof and the vent stack on the hardware roof are
  // solid, so a body can land on them and knock the roof clutter off. `noDraw`
  // keeps the placeholder box out of the scene: the drum and the vent have their
  // own geometry.
  { tag: 'steel', noDraw: true, pos: { x: 32.0, y: 5.55, z: -15.0 }, half: { x: 0.85, y: 0.65, z: 0.85 } },
  { tag: 'steel', noDraw: true, pos: { x: 15.6, y: 4.5, z: -15.2 }, half: { x: 0.3, y: 0.5, z: 0.3 } },
];

// ---- phase 5: rooftop kicker ramps -----------------------------------------
// Every shop roof gets a low wooden ramp on its quiet back half, rising away
// from the street. A body that rolls or lunges into it leaves the roof with a
// lift instead of dropping off the edge, and it is solid like the rest of the
// roof kit. The collider and the drawn plank share these numbers.
export const ROOF_RAMP = { angle: 0.55, halfW: 0.5, halfT: 0.07, halfL: 0.55 };
// The one free bay on the back half of each roof, clear of the roof plant,
// chimney stacks, laundry baskets and the resident who keeps watch there.
export const ROOF_RAMPS = {
  A: { dx: 0.2, dz: 1.6 },
  B: { dx: 0.45, dz: 1.6 },
  C: { dx: -1.0, dz: 1.6 },
  D: { dx: -0.9, dz: 1.6 },
  E: { dx: 0.7, dz: 1.6 },
  F: { dx: 0.0, dz: 1.6 },
  G: { dx: 0.45, dz: 1.6 },
};
for (const s of SHOPS) {
  const R = ROOF_RAMP;
  const spot = ROOF_RAMPS[s.id];
  SET_PIECES.push({
    tag: 'wood',
    id: `roofRamp${s.id}`,
    pos: {
      x: s.x + spot.dx,
      y: SHOP.wallH + R.halfT * Math.cos(R.angle) + Math.sin(R.angle) * R.halfL,
      z: s.z - s.face * spot.dz,
    },
    half: { x: R.halfW, y: R.halfT, z: R.halfL },
    rotX: s.face * R.angle,
    ramp: true,
  });
}

const STATIC_BOXES = [
  // deck
  { pos: { x: 4.5, y: -0.5, z: 0 }, half: { x: 17.5, y: 0.5, z: 11 }, color: 0x6f757e },
  // pilings around the deck
  { pos: { x: -11, y: -2.8, z: -9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: -11, y: -2.8, z: 9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: -3, y: -2.8, z: -9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: -3, y: -2.8, z: 9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: 5, y: -2.8, z: -9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: 5, y: -2.8, z: 9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: 13, y: -2.8, z: -9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: 13, y: -2.8, z: 9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: 21, y: -2.8, z: -9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  { pos: { x: 21, y: -2.8, z: 9.6 }, half: { x: 0.18, y: 2.3, z: 0.18 }, color: 0x474c54 },
  // ground under the whole block, invisible (the street plane draws it)
  {
    pos: { x: (GROUND.xMin + GROUND.xMax) / 2, y: -1, z: (GROUND.zMin + GROUND.zMax) / 2 },
    half: { x: (GROUND.xMax - GROUND.xMin) / 2, y: 1, z: (GROUND.zMax - GROUND.zMin) / 2 },
    color: 0x4d6a3c,
    visual: false,
  },
  // pocket basketball court: only the hoop hardware is solid
  { pos: { x: COURT.hoopX + 0.12, y: 1.75, z: COURT.z }, half: { x: 0.08, y: 1.75, z: 0.08 }, visual: false },
  { pos: { x: COURT.hoopX, y: 2.95, z: COURT.z }, half: { x: 0.07, y: 0.56, z: 0.82 }, visual: false },
  // sign gantries: posts on the kerbs, beam overhead, so the road stays open
  { pos: { x: 7, y: 1.7, z: 4.1 }, half: { x: 0.09, y: 1.7, z: 0.09 }, color: 0x555a62 },
  { pos: { x: 7, y: 1.7, z: -4.1 }, half: { x: 0.09, y: 1.7, z: 0.09 }, color: 0x555a62 },
  { pos: { x: 7, y: 3.45, z: 0 }, half: { x: 0.09, y: 0.09, z: 4.1 }, color: 0x555a62 },
  { pos: { x: 16.5, y: 1.9, z: 4.2 }, half: { x: 0.1, y: 1.9, z: 0.1 }, color: 0x555a62 },
  { pos: { x: 16.5, y: 1.9, z: -4.2 }, half: { x: 0.1, y: 1.9, z: 0.1 }, color: 0x555a62 },
  { pos: { x: 16.5, y: 3.85, z: 0 }, half: { x: 0.1, y: 0.1, z: 4.2 }, color: 0x555a62 },

  // ---- shop shells: solid walls, an open glass front you can smash into ----
  ...shopStaticBoxes(),
  // ---- the hotel: tower, roof pool deck and roof-access bulkhead ----
  ...hotelStaticBoxes(),
  // ---- fixed set pieces: plaza stage, fountain, scaffolding, bus shelter ----
  ...SET_PIECES.map((p) => ({ ...p, visual: false })),
];

// ---- the yard: hoarding, scaffolds, shell, crane and cabins are all solid ----
STATIC_BOXES.push(...siteColliders());

const CRATE = { x: 0.4, y: 0.4, z: 0.4 };

// ---- the roofs: the street's second floor ----
// A full pull leaves the sling at 30 m/s and peaks near 14 m, so a launch passes
// over the shop row more often than it passes through it. Those roofs were bare:
// the middle of the arc, where a body actually spends its time, had nothing to
// hit. Every shop roof now carries a small stack, two of them carry an explosive
// crate, and the hotel roof has a service corner by the bulkhead.
const ROOF_PROPS = (() => {
  const out = [];
  for (const s of SHOPS) {
    // the street side of the roof slab, clear of the block behind and the chimney
    const z = s.z + s.face * 0.9;
    const y = SHOP.wallH;
    out.push(
      { id: `roofCrate${s.id}1`, type: 'crate', name: 'CRATE', pos: { x: s.x - 2.2, y: y + 0.4, z }, half: CRATE, density: 45, color: 0x9aa0a8 },
      { id: `roofCrate${s.id}2`, type: 'crate', name: 'CRATE', pos: { x: s.x - 1.35, y: y + 0.4, z }, half: CRATE, density: 45, color: 0xa6acb4 },
      // straight on top of the first crate, not straddling the seam between the
      // two: a crate balanced on a 5 cm gap falls down it
      { id: `roofCrate${s.id}3`, type: 'crate', name: 'CRATE', pos: { x: s.x - 2.2, y: y + 1.2, z }, half: CRATE, density: 45, color: 0x9aa0a8 },
      { id: `roofBarrel${s.id}`, type: 'barrel', name: 'BARREL', pos: { x: s.x + 0.4, y: y + 0.45, z }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
      // phase 5: an AC unit, a skylight and a water tank on every roof, so the
      // middle of the arc has something to hit and the chain keeps going
      { id: `roofAC${s.id}`, type: 'crate', name: 'AC UNIT', pos: { x: s.x + 1.9, y: y + 0.35, z }, half: { x: 0.55, y: 0.35, z: 0.45 }, density: 50, color: 0xb8bec6 },
      { id: `roofSkylight${s.id}`, type: 'crate', name: 'SKYLIGHT', pos: { x: s.x - 0.45, y: y + 0.1, z }, half: { x: 0.45, y: 0.1, z: 0.5 }, density: 18, color: 0x9fd8ff },
      { id: `roofTank${s.id}`, type: 'barrel', name: 'WATER TANK', pos: { x: s.x + 2.85, y: y + 0.6, z }, radius: 0.4, halfHeight: 0.6, density: 26, color: 0x8a6a4a },
    );
  }
  // one explosive crate on two roofs: the blast takes the stack, and the pieces
  // come down on the pavement where the next hit is waiting
  for (const id of ['C', 'G']) {
    const s = SHOPS.find((x) => x.id === id);
    out.push({
      id: `roofBoom${id}`, type: 'boom', name: 'EXPLOSIVE CRATE',
      pos: { x: s.x + 2.0, y: SHOP.wallH + 0.4, z: s.z + s.face * 1.78 },
      half: CRATE, density: 40, color: 0xd2452c, explosive: true, boomKind: 'crate',
    });
  }
  // the hotel's roof, in the service corner east of the pool
  const ry = HOTEL.height;
  out.push(
    { id: 'hotelRoofCrate1', type: 'crate', name: 'CRATE', pos: { x: 81.2, y: ry + 0.4, z: -33.3 }, half: CRATE, density: 45, color: 0x9aa0a8 },
    { id: 'hotelRoofCrate2', type: 'crate', name: 'CRATE', pos: { x: 82.3, y: ry + 0.4, z: -33.3 }, half: CRATE, density: 45, color: 0xa6acb4 },
    { id: 'hotelRoofCrate3', type: 'crate', name: 'CRATE', pos: { x: 81.2, y: ry + 1.2, z: -33.3 }, half: CRATE, density: 45, color: 0x9aa0a8 },
    { id: 'hotelRoofBarrel', type: 'barrel', name: 'BARREL', pos: { x: 81.2, y: ry + 0.45, z: -32.0 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
    { id: 'hotelRoofBoom', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 82.4, y: ry + 0.4, z: -31.6 }, half: CRATE, density: 40, color: 0xd2452c, explosive: true, boomKind: 'crate' },
    // phase 5: the window washer's kit on the west deck and laundry baskets under
    // the clotheslines on two roofs, so the roof dressing is also something to hit
    { id: 'hotelWasherKit', type: 'crate', name: 'WINDOW WASHER KIT', pos: { x: 71.1, y: ry + 0.38, z: -24.2 }, half: { x: 0.45, y: 0.35, z: 0.38 }, density: 18, color: 0xd8c7a4 },
    { id: 'roofLaundryA', type: 'crate', name: 'LAUNDRY BASKET', pos: { x: 9.8, y: 4.35, z: 15.7 }, half: { x: 0.5, y: 0.35, z: 0.4 }, density: 18, color: 0xd8c7a4 },
    { id: 'roofLaundryD', type: 'crate', name: 'LAUNDRY BASKET', pos: { x: -7.6, y: 4.35, z: 15.7 }, half: { x: 0.5, y: 0.35, z: 0.4 }, density: 18, color: 0xcbb892 },
  );
  // phase 5: a resident on the quiet half of four shop roofs, so a body on the
  // roofline has someone to hit and not only crates. They use the street's own
  // bystander rig, held at roof height until the hit turns them into a ragdoll.
  const ROOF_NPCS = [
    ['A', 0x2f4f72, 'parkTourist', -1.5, 1.5],
    ['C', 0x8c5a2b, 'shopper', 0.15, 1.3],
    ['E', 0x3c7a5a, 'student', -1.6, 1.5],
    ['G', 0x6f4b8a, 'parkAdult', 1.9, 1.45],
  ];
  for (const [id, coat, look, dx, dz] of ROOF_NPCS) {
    const s = SHOPS.find((x) => x.id === id);
    out.push({
      id: `roofNpc${id}`, type: 'npc', name: 'ROOF RESIDENT',
      pos: { x: s.x + dx, y: SHOP.wallH + 1.0, z: s.z - s.face * dz },
      poseY: SHOP.wallH + 0.87,
      rotY: s.face < 0 ? Math.PI : 0,
      density: 16, color: coat, coat, pants: 0x30353d, look,
      kinematic: true,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
    });
  }
  return out;
})();

const PROP_DEFS = [
  // ---- near end: the first things a launch meets ----
  // everything in this group sits on the pavement now: the lanes belong to traffic
  { id: 'crate1', type: 'crate', name: 'CRATE', pos: { x: -9.6, y: 0.4, z: 5.6 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'crate2', type: 'crate', name: 'CRATE', pos: { x: -8.75, y: 0.4, z: 5.6 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'crate3', type: 'crate', name: 'CRATE', pos: { x: -9.6, y: 1.2, z: 5.6 }, half: CRATE, density: 45, color: 0xa6acb4 },
  { id: 'crate4', type: 'crate', name: 'CRATE', pos: { x: 15.52, y: 0.4, z: -6.93 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'barrel4', type: 'barrel', name: 'BARREL', pos: { x: -3.4, y: 0.45, z: 6.4 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel8', type: 'barrel', name: 'BARREL', pos: { x: 3.0, y: 0.45, z: 5.0 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel9', type: 'barrel', name: 'BARREL', pos: { x: 3.0, y: 1.35, z: 5.0 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x999fa7 },
  { id: 'crate11', type: 'crate', name: 'CRATE', pos: { x: 14.57, y: 0.4, z: -7.33 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'barrel10', type: 'barrel', name: 'BARREL', pos: { x: -2.3, y: 0.45, z: -5.6 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'crate17', type: 'crate', name: 'CRATE', pos: { x: 13.67, y: 0.4, z: -7.56 }, half: CRATE, density: 45, color: 0xa6acb4 },

  // ---- mid: the prop field ----
  {
    id: 'dumpster', type: 'dumpster', name: 'DUMPSTER', pos: { x: -1.0, y: 0.62, z: 6.6 }, density: 38, color: 0x7d838b,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.85, y: 0.62, z: 0.6 } },
      { offset: { x: 0, y: 0.68, z: 0 }, half: { x: 0.85, y: 0.06, z: 0.6 } },
    ],
  },
  { id: 'crate10', type: 'crate', name: 'CRATE', pos: { x: 0.6, y: 0.4, z: 6.2 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  {
    id: 'canopy', type: 'canopy', name: 'STALL CANOPY', pos: { x: 0.7, y: 0, z: -6.0 }, density: 35, color: 0xb0b6bd,
    boxes: [
      { offset: { x: 1.15, y: 1.15, z: 0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: -1.15, y: 1.15, z: 0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: 1.15, y: 1.15, z: -0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: -1.15, y: 1.15, z: -0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: 0, y: 2.38, z: 0 }, half: { x: 1.35, y: 0.08, z: 0.75 } },
    ],
  },
  { id: 'barrel0', type: 'barrel', name: 'BARREL', pos: { x: 4.8, y: 0.45, z: 7.4 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel5', type: 'barrel', name: 'BARREL', pos: { x: 5.6, y: 0.45, z: 6.9 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel11', type: 'barrel', name: 'BARREL', pos: { x: 8.6, y: 0.45, z: 4.9 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel12', type: 'barrel', name: 'BARREL', pos: { x: 8.6, y: 1.35, z: 4.9 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x999fa7 },
  { id: 'crate18', type: 'crate', name: 'CRATE', pos: { x: 6.8, y: 0.4, z: 6.0 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'crate8', type: 'crate', name: 'CRATE', pos: { x: 2.2, y: 0.4, z: 7.0 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'crate9', type: 'crate', name: 'CRATE', pos: { x: 6.0, y: 0.4, z: 8.2 }, half: CRATE, density: 45, color: 0xa6acb4 },
  { id: 'sign', type: 'sign', name: 'PIER SIGN', pos: { x: 7, y: 3.0, z: 0 }, half: { x: 0.06, y: 0.3, z: 0.5 }, density: 70, color: 0xcfd4da },
  { id: 'barrel1', type: 'barrel', name: 'BARREL', pos: { x: 8.6, y: 0.45, z: -6.6 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel2', type: 'barrel', name: 'BARREL', pos: { x: 9.38, y: 0.45, z: -6.6 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel3', type: 'barrel', name: 'BARREL', pos: { x: 8.6, y: 1.35, z: -6.6 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x999fa7 },
  { id: 'crate5', type: 'crate', name: 'CRATE', pos: { x: 10.5, y: 0.4, z: 7.2 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'crate6', type: 'crate', name: 'CRATE', pos: { x: 11.3, y: 0.4, z: 7.2 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'crate7', type: 'crate', name: 'CRATE', pos: { x: 10.5, y: 1.2, z: 7.2 }, half: CRATE, density: 45, color: 0xa6acb4 },
  { id: 'crate12', type: 'crate', name: 'CRATE', pos: { x: 12.81, y: 0.4, z: -7.78 }, half: CRATE, density: 45, color: 0x9aa0a8 },

  // ---- far end: worth flying for ----
  {
    id: 'dumpster2', type: 'dumpster', name: 'DUMPSTER', pos: { x: 13.6, y: 0.62, z: -5.6 }, density: 38, color: 0x7d838b,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.85, y: 0.62, z: 0.6 } },
      { offset: { x: 0, y: 0.68, z: 0 }, half: { x: 0.85, y: 0.06, z: 0.6 } },
    ],
  },
  { id: 'crate13', type: 'crate', name: 'CRATE', pos: { x: 16.2, y: 0.4, z: 7.6 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'barrel13', type: 'barrel', name: 'BARREL', pos: { x: 16.4, y: 0.45, z: 5.25 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel14', type: 'barrel', name: 'BARREL', pos: { x: 14.9, y: 0.45, z: -5.2 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'crate14', type: 'crate', name: 'CRATE', pos: { x: 17.0, y: 0.4, z: 7.6 }, half: CRATE, density: 45, color: 0x9aa0a8 },
  { id: 'crate15', type: 'crate', name: 'CRATE', pos: { x: 16.2, y: 1.2, z: 7.6 }, half: CRATE, density: 45, color: 0xa6acb4 },
  { id: 'barrel6', type: 'barrel', name: 'BARREL', pos: { x: 17.9, y: 0.45, z: -4.6 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel7', type: 'barrel', name: 'BARREL', pos: { x: 20.6, y: 0.45, z: -5.6 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  {
    id: 'canopy2', type: 'canopy', name: 'CAFE AWNING', pos: { x: 24.35, y: 0, z: -7.1 }, rotY: 0.04, density: 35, color: 0xb0b6bd,
    boxes: [
      { offset: { x: 1.15, y: 1.15, z: 0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: -1.15, y: 1.15, z: 0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: 1.15, y: 1.15, z: -0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: -1.15, y: 1.15, z: -0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: 0, y: 2.38, z: 0 }, half: { x: 1.35, y: 0.08, z: 0.75 } },
    ],
  },
  { id: 'crate16', type: 'crate', name: 'CRATE', pos: { x: 20.9, y: 0.4, z: 5.4 }, half: CRATE, density: 45, color: 0xa6acb4 },

  // ---- street furniture, vehicles and the crowd ----
  {
    id: 'table1', type: 'table', name: 'TABLE', pos: { x: 5.6, y: 0.28, z: -5.9 }, density: 30, color: 0xb9b3a5,
    boxes: [
      { offset: { x: 0, y: 0.26, z: 0 }, half: { x: 0.4, y: 0.04, z: 0.4 } },
      { offset: { x: 0.32, y: -0.02, z: 0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
      { offset: { x: -0.32, y: -0.02, z: 0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
      { offset: { x: 0.32, y: -0.02, z: -0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
      { offset: { x: -0.32, y: -0.02, z: -0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
    ],
  },
  {
    id: 'chair1', type: 'chair', name: 'CHAIR', pos: { x: 4.75, y: 0.44, z: -5.9 }, density: 26, color: 0xa8a294,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.03, z: 0.22 } },
      { offset: { x: 0, y: 0.26, z: -0.19 }, half: { x: 0.22, y: 0.23, z: 0.025 } },
      { offset: { x: 0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: 0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
    ],
  },
  {
    id: 'chair2', type: 'chair', name: 'CHAIR', pos: { x: 6.45, y: 0.44, z: -5.9 }, density: 26, color: 0xa8a294,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.03, z: 0.22 } },
      { offset: { x: 0, y: 0.26, z: -0.19 }, half: { x: 0.22, y: 0.23, z: 0.025 } },
      { offset: { x: 0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: 0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
    ],
  },
  { id: 'bin1', type: 'bin', name: 'GARBAGE CAN', pos: { x: -5.8, y: 0.48, z: 4.9 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x5f6b63 },
  { id: 'bin2', type: 'bin', name: 'GARBAGE CAN', pos: { x: 11.6, y: 0.48, z: -5.2 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x636a72 },
  { id: 'bin3', type: 'bin', name: 'GARBAGE CAN', pos: { x: 18.4, y: 0.48, z: 5.0 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x5f6b63 },
  {
    id: 'lamp1', type: 'lamp', name: 'LAMPPOST', pos: { x: -5.4, y: 1.72, z: -6.4 }, density: 26, color: 0x4a5057,
    boxes: [
      { offset: { x: 0, y: -1.66, z: 0 }, half: { x: 0.18, y: 0.06, z: 0.18 } },
      { offset: { x: 0, y: -0.15, z: 0 }, half: { x: 0.05, y: 1.5, z: 0.05 } },
      { offset: { x: 0, y: 1.36, z: 0.26 }, half: { x: 0.12, y: 0.06, z: 0.18 } },
    ],
  },
  {
    id: 'lamp2', type: 'lamp', name: 'LAMPPOST', pos: { x: 12.6, y: 1.72, z: 6.8 }, density: 26, color: 0x4a5057,
    boxes: [
      { offset: { x: 0, y: -1.66, z: 0 }, half: { x: 0.18, y: 0.06, z: 0.18 } },
      { offset: { x: 0, y: -0.15, z: 0 }, half: { x: 0.05, y: 1.5, z: 0.05 } },
      { offset: { x: 0, y: 1.36, z: 0.26 }, half: { x: 0.12, y: 0.06, z: 0.18 } },
    ],
  },
  {
    id: 'street1', type: 'street', name: 'STREET SIGN', pos: { x: -4.35, y: 1.16, z: 6.0 }, density: 28, color: 0xd8dde3,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.045, y: 1.1, z: 0.045 } },
      { offset: { x: 0, y: 1.0, z: 0.05 }, half: { x: 0.31, y: 0.17, z: 0.02 } },
      { offset: { x: 0, y: -1.1, z: 0 }, half: { x: 0.12, y: 0.06, z: 0.12 } },
    ],
  },
  {
    // The glass company's van: a parked delivery van with a rack of sheets on the
    // roof. It stands solid (no suspension rock) so the load stays where the livery
    // and the rack put it; the sheets themselves are the breakable panes below.
    id: 'van', type: 'vehicle', kind: 'van', name: 'GLASS CO. VAN', pos: { x: 17.6, y: 0.56, z: -5.7 },
    density: 34, color: 0xeef5fc, kinematic: true, livery: 'glass',
    boxes: [
      { offset: { x: 0, y: 0.06, z: 0 }, half: { x: 1.7, y: 0.6, z: 0.8 } },
      { offset: { x: 0.5, y: 0.62, z: 0 }, half: { x: 0.9, y: 0.42, z: 0.72 } },
    ],
  },
  // The two sheets loaded in that van's roof rack. They ride at the height of the
  // rack, stand proud of the roof and break like any other glass in the street.
  // The two sheets loaded in that van's roof rack. They stand over the cab, above
  // the roofline, and break like any other glass in the street.
  {
    id: 'vanGlass1', type: 'vanGlass', name: 'CARRIED SHEET', pos: { x: 18.0, y: 2.4, z: -5.98 },
    density: 26, kinematic: true, breakable: 'glass', bonus: 650,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.95, y: 0.62, z: 0.03 } }],
  },
  {
    id: 'vanGlass2', type: 'vanGlass', name: 'CARRIED SHEET', pos: { x: 18.0, y: 2.4, z: -5.42 },
    density: 26, kinematic: true, breakable: 'glass', bonus: 650,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.95, y: 0.62, z: 0.03 } }],
  },
  {
    id: 'car1', type: 'vehicle', kind: 'sedan', name: 'CAR', pos: { x: 12.6, y: 0.44, z: 4.05 }, density: 32, color: 0x9b3b3b,
    boxes: [
      { offset: { x: 0, y: -0.04, z: 0 }, half: { x: 1.55, y: 0.38, z: 0.72 } },
      { offset: { x: -0.1, y: 0.33, z: 0 }, half: { x: 0.85, y: 0.32, z: 0.66 } },
    ],
  },
  {
    id: 'car2', type: 'vehicle', kind: 'hatch', name: 'HATCHBACK', pos: { x: 27.9, y: 0.42, z: 5.6 }, density: 32, color: 0x3f5a7a,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 1.5, y: 0.4, z: 0.76 } },
      { offset: { x: -0.1, y: 0.46, z: 0 }, half: { x: 0.86, y: 0.3, z: 0.66 } },
    ],
  },
  {
    id: 'car3', type: 'vehicle', kind: 'pickup', name: 'PICKUP', pos: { x: 44.8, y: 0.5, z: -5.8 }, density: 34, color: 0x2f4f70,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 2.05, y: 0.44, z: 0.82 } },
      { offset: { x: 0.8, y: 0.86, z: 0 }, half: { x: 0.78, y: 0.42, z: 0.78 } },
      { offset: { x: -1.15, y: 0.56, z: 0.79 }, half: { x: 0.82, y: 0.24, z: 0.05 } },
      { offset: { x: -1.15, y: 0.56, z: -0.79 }, half: { x: 0.82, y: 0.24, z: 0.05 } },
      { offset: { x: -1.99, y: 0.56, z: 0 }, half: { x: 0.05, y: 0.24, z: 0.8 } },
    ],
  },
  {
    id: 'car4', type: 'vehicle', kind: 'compact', name: 'COMPACT', pos: { x: 66.5, y: 0.4, z: 5.8 }, density: 30, color: 0xd9b23c,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 1.35, y: 0.36, z: 0.7 } },
      { offset: { x: -0.08, y: 0.4, z: 0 }, half: { x: 0.74, y: 0.28, z: 0.62 } },
    ],
  },
  {
    id: 'car5', type: 'vehicle', kind: 'sedan', name: 'TAXI', pos: { x: 87.2, y: 0.44, z: -6.0 }, density: 32, color: 0xe0a92e,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 1.8, y: 0.4, z: 0.74 } },
      { offset: { x: -0.15, y: 0.46, z: 0 }, half: { x: 0.92, y: 0.3, z: 0.66 } },
    ],
  },
  {
    id: 'npc1', type: 'npc', name: 'BYSTANDER', pos: { x: -2.2, y: 1.0, z: 5.6 }, rotY: Math.PI, density: 16, color: 0x2f4f72,
    kinematic: true, coat: 0x2f4f72, pants: 0x30353d,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc2', type: 'npc', name: 'BYSTANDER', pos: { x: 24.2, y: 1.0, z: -5.0 }, rotY: Math.PI, density: 16, color: 0x8c5a2b,
    kinematic: true, coat: 0x8c5a2b, pants: 0x2b3038, cap: 0x22262c,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    // Phase 14: the south pavement at x 9–16 is now the delivery route, so this
    // pedestrian uses the zebra crossing west of the junction, pausing at each
    // kerb for traffic before stepping onto the road
    id: 'npc3', type: 'npc', name: 'PEDESTRIAN', pos: { x: 48.8, y: 1.0, z: 8.6 }, density: 16, color: 0x2c6b4f,
    kinematic: true, coat: 0x3c7a5a, pants: 0x33383f, walk: { from: { x: 48.8, y: 1.0, z: 8.6 }, to: { x: 48.8, y: 1.0, z: -8.6 }, speed: 0.2, crossings: [{ t: 0.215, wait: 2.4 }, { t: 0.785, wait: 2.2 }] },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc4', type: 'npc', name: 'PEDESTRIAN', pos: { x: 18.1, y: 1.0, z: 6.2 }, density: 16, color: 0xb6552f,
    kinematic: true, coat: 0xc2643a, pants: 0x2f343c, cap: 0x2a2e35, walk: { from: { x: 18.1, y: 1.0, z: 6.2 }, to: { x: 18.1, y: 1.0, z: 10.2 }, speed: 0.15 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },

  // ---- explosive crates: three on the deck, two stacked on other props ----
    // ---- the rest of the crowd: a living pavement, not four mannequins ----
  {
    id: 'npc5', type: 'npc', name: 'CITIZEN', pos: { x: 4.2, y: 1.0, z: 6.0 }, rotY: Math.PI, density: 16, color: 0x4a7f6a,
    kinematic: true,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc6', type: 'npc', name: 'CITIZEN', pos: { x: 8.8, y: 1.0, z: 6.5 }, density: 16, color: 0x3a6a9a,
    kinematic: true, walk: { from: { x: 8.8, y: 1.0, z: 6.35 }, to: { x: 17.2, y: 1.0, z: 6.35 }, speed: 0.17 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc7', type: 'npc', name: 'CITIZEN', pos: { x: 26.5, y: 1.0, z: 7.2 }, rotY: Math.PI, density: 16, color: 0x8a3f5a,
    kinematic: true,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc8', type: 'npc', name: 'CITIZEN', pos: { x: 29.4, y: 1.0, z: 8.2 }, density: 16, color: 0x6a5a8a,
    kinematic: true, walk: { from: { x: 29.4, y: 1.0, z: 8.2 }, to: { x: 35.2, y: 1.0, z: 8.2 }, speed: 0.15 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc9', type: 'npc', name: 'CITIZEN', pos: { x: 38.0, y: 1.0, z: 6.2 }, rotY: Math.PI, density: 16, color: 0x9a6a2f,
    kinematic: true,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc10', type: 'npc', name: 'CITIZEN', pos: { x: 44.2, y: 1.0, z: 7.8 }, density: 16, color: 0x3a6a6a,
    kinematic: true, walk: { from: { x: 44.2, y: 1.0, z: 7.8 }, to: { x: 48.2, y: 1.0, z: 7.8 }, speed: 0.18 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc11', type: 'npc', name: 'CITIZEN', pos: { x: -8.5, y: 1.0, z: -6.2 }, rotY: 0, density: 16, color: 0x4a6a8a,
    kinematic: true,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc12', type: 'npc', name: 'CITIZEN', pos: { x: 59.3, y: 1.0, z: 8.4 }, density: 16, color: 0x8a5a3a,
    kinematic: true, walk: { from: { x: 59.3, y: 1.0, z: 8.4 }, to: { x: 59.3, y: 1.0, z: -8.4 }, speed: 0.19, crossings: [{ t: 0.2, wait: 2.0 }, { t: 0.8, wait: 2.3 }] },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc13', type: 'npc', name: 'CITIZEN', pos: { x: 28.2, y: 1.0, z: -6.6 }, rotY: 0, density: 16, color: 0x6a4a6a,
    kinematic: true,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc14', type: 'npc', name: 'CITIZEN', pos: { x: 32.0, y: 1.0, z: -6.2 }, density: 16, color: 0x4a6a4a,
    kinematic: true, walk: { from: { x: 32.0, y: 1.0, z: -6.2 }, to: { x: 38.0, y: 1.0, z: -6.2 }, speed: 0.17 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc15', type: 'npc', name: 'CITIZEN', pos: { x: 41.4, y: 1.0, z: -6.0 }, rotY: 0, density: 16, color: 0x8a6a3a,
    kinematic: true,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc16', type: 'npc', name: 'CITIZEN', pos: { x: 62.0, y: 1.0, z: -2.2 }, rotY: 0, density: 16, color: 0x4a4a7a,
    kinematic: true,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc17', type: 'npc', name: 'CITIZEN', pos: { x: 71.0, y: 1.0, z: 4.2 }, density: 16, color: 0x7a4a3a,
    kinematic: true, walk: { from: { x: 71.0, y: 1.0, z: 4.2 }, to: { x: 79.0, y: 1.0, z: 4.2 }, speed: 0.14 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },
  {
    id: 'npc18', type: 'npc', name: 'CITIZEN', pos: { x: 85.5, y: 1.0, z: -2.8 }, rotY: 0, density: 16, color: 0x3a5a7a,
    kinematic: true,
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  },

  {
    id: 'boom1', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: -1.0, y: 0.4, z: -5.6 }, half: CRATE, density: 40, color: 0xd2452c, explosive: true },
  { id: 'boom6', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 1.6, y: 0.4, z: 5.4 }, half: CRATE, density: 40, color: 0xd2452c, explosive: true },
  { id: 'boom7', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: -1.0, y: 1.76, z: 6.6 }, half: CRATE, density: 40, color: 0xc23a22, explosive: true },
  { id: 'boom2', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 7.6, y: 0.4, z: 5.4 }, half: CRATE, density: 40, color: 0xd2452c, explosive: true },
  { id: 'boom3', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 15.0, y: 0.4, z: 4.85 }, half: CRATE, density: 40, color: 0xd2452c, explosive: true },
  // ---- end-of-the-road bomb piles ------------------------------------------
  // A body dragged the whole way down the street has no way back on its own, so
  // each end of the traffic routes gets a couple of crates waiting just past the
  // point where the cars loop around. Out of the lanes' path, close enough that a
  // body dumped at the end of the street rolls straight into them.
  // These eight used to sit past the ends of the traffic routes, at x -36 and
  // z +-48: outside CITY_FIELD, so the invisible wall put them out of reach, and
  // the four at z +-48 were sunk into a raised surface as well. They now stand on
  // the pavement at the two ends of the street and on the four corners of the
  // junction, where a body dumped at the end of a run actually rolls into them.
  // the two spare charges live in the west end's kit now (see WEST_PROPS): one on
  // the shop's delivery stack, one among the gas bottles by the service bay
  { id: 'boom10', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: -14.5, y: 0.4, z: 10.5 }, half: CRATE, density: 40, color: 0xd2452c, explosive: true, boomKind: 'crate' },
  { id: 'boom11', type: 'boom', name: 'PROPANE TANK', pos: { x: -14.6, y: 0.6, z: -11.0 }, half: { x: 0.3, y: 0.6, z: 0.3 }, density: 40, color: 0xe0762a, explosive: true, boomKind: 'canister' },
  { id: 'boom12', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 134.0, y: 0.4, z: 6.0 }, half: CRATE, density: 40, color: 0xc23a22, explosive: true, boomKind: 'crate' },
  { id: 'boom13', type: 'boom', name: 'FIREWORKS RACK', pos: { x: 134.0, y: 0.4, z: -6.0 }, half: CRATE, density: 40, color: 0xd9b23c, explosive: true, boomKind: 'fireworks' },
  { id: 'boom14', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 48.0, y: 0.4, z: 6.0 }, half: CRATE, density: 40, color: 0xd2452c, explosive: true, boomKind: 'crate' },
  { id: 'boom15', type: 'boom', name: 'PROPANE TANK', pos: { x: 48.0, y: 0.4, z: -6.0 }, half: CRATE, density: 40, color: 0xe0762a, explosive: true, boomKind: 'canister' },
  { id: 'boom16', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 60.0, y: 0.4, z: 6.0 }, half: CRATE, density: 40, color: 0xc23a22, explosive: true, boomKind: 'crate' },
  { id: 'boom17', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 60.0, y: 0.4, z: -6.0 }, half: CRATE, density: 40, color: 0xd2452c, explosive: true, boomKind: 'fireworks' },

  { id: 'boom4', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 11.3, y: 1.2, z: 7.2 }, half: CRATE, density: 40, color: 0xc23a22, explosive: true },
  { id: 'boom5', type: 'boom', name: 'EXPLOSIVE CRATE', pos: { x: 13.6, y: 1.76, z: -5.6 }, half: CRATE, density: 40, color: 0xc23a22, explosive: true },

  // ---- street trees: hit one and it gives way, paying out as it goes ----
  { id: 'tree1', type: 'tree', name: 'TREE', pos: { x: -9.4, y: 0, z: 9.7 }, kinematic: true, density: 14, bonus: 120, color: 0x4f7a3d,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },
  { id: 'tree2', type: 'tree', name: 'TREE', pos: { x: -5.6, y: 0, z: 9.9 }, kinematic: true, density: 14, bonus: 120, color: 0x5f8c47,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },
  { id: 'tree3', type: 'tree', name: 'TREE', pos: { x: -1.8, y: 0, z: 9.7 }, kinematic: true, density: 14, bonus: 120, color: 0x4f7a3d,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },
  { id: 'tree4', type: 'tree', name: 'TREE', pos: { x: 2.0, y: 0, z: 9.9 }, kinematic: true, density: 14, bonus: 120, color: 0x5f8c47,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },
  { id: 'tree7', type: 'tree', name: 'TREE', pos: { x: 16.2, y: 0, z: 9.7 }, kinematic: true, density: 14, bonus: 120, color: 0x4f7a3d,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },
  { id: 'tree8', type: 'tree', name: 'TREE', pos: { x: 20.0, y: 0, z: 9.9 }, kinematic: true, density: 14, bonus: 120, color: 0x5f8c47,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },
  { id: 'tree9', type: 'tree', name: 'TREE', pos: { x: -7.6, y: 0, z: -9.8 }, kinematic: true, density: 14, bonus: 120, color: 0x4f7a3d,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },
  { id: 'tree11', type: 'tree', name: 'TREE', pos: { x: 8.6, y: 0, z: -9.8 }, kinematic: true, density: 14, bonus: 120, color: 0x4f7a3d,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },
  { id: 'tree12', type: 'tree', name: 'TREE', pos: { x: 17.6, y: 0, z: -9.8 }, kinematic: true, density: 14, bonus: 120, color: 0x5f8c47,
    boxes: [{ offset: { x: 0, y: 1.15, z: 0 }, half: { x: 0.22, y: 1.15, z: 0.22 } }, { offset: { x: 0, y: 2.95, z: 0 }, half: { x: 1.05, y: 1.0, z: 1.05 } }] },

  // ---- insurance billboards: they come apart board by board ----
  // Section 22: the first board stood on the pavement under the viaduct, its top
  // 25 cm below the deck. A 4 m hoarding tucked under the railway reads as a
  // mistake, so it now stands on the open pavement across the street, angled to
  // the traffic the way a real street hoarding is. Same board, same art, same
  // colliders.
  { id: 'billboard1', type: 'billboard', name: 'BILLBOARD', pos: { x: 33.0, y: 0, z: -9.6 }, rotY: -0.55, kinematic: true, density: 55, bonus: 350, breakable: 'board', ad: 0,
    boxes: [{ offset: { x: 0, y: 2.75, z: 0 }, half: { x: 2.4, y: 1.05, z: 0.12 } }, { offset: { x: -1.85, y: 1.35, z: 0 }, half: { x: 0.09, y: 1.35, z: 0.09 } }, { offset: { x: 1.85, y: 1.35, z: 0 }, half: { x: 0.09, y: 1.35, z: 0.09 } }] },
  { id: 'billboard2', type: 'billboard', name: 'BILLBOARD', pos: { x: 4.8, y: 0, z: -8.6 }, rotY: -1.059, kinematic: true, density: 55, bonus: 350, breakable: 'board', ad: 1,
    boxes: [{ offset: { x: 0, y: 2.75, z: 0 }, half: { x: 2.4, y: 1.05, z: 0.12 } }, { offset: { x: -1.85, y: 1.35, z: 0 }, half: { x: 0.09, y: 1.35, z: 0.09 } }, { offset: { x: 1.85, y: 1.35, z: 0 }, half: { x: 0.09, y: 1.35, z: 0.09 } }] },

  // ---- shop windows: clear glass across the whole entrance, and the only way in ----
  ...SHOPS.map((s) => ({
    id: s.windowId,
    type: 'window',
    name: 'SHOP WINDOW',
    pos: { x: s.x, y: 1.6, z: s.z + s.face * SHOP.halfD },
    rotY: s.face > 0 ? Math.PI : 0,
    kinematic: true,
    density: 26,
    bonus: 180,
    breakable: 'glass',
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 2.6, y: 1.55, z: 0.07 } }],
  })),
];

/* ------------------------------------------------------- street life + dressing */

// Traffic and cyclists are ordinary props with a route: kinematic, so they stick to
// their line, and they carry a collider, so the flyer (and only the flyer) meets them.
const LANE = { near: 2.3, far: -2.3 };

// Each kind of vehicle has its own shape, its own collider and, in the pickup's
// case, a real open bed the body can be thrown into.
const SEDAN_BOXES = [
  { offset: { x: 0, y: 0, z: 0 }, half: { x: 1.85, y: 0.45, z: 0.78 } },
  { offset: { x: -0.2, y: 0.52, z: 0 }, half: { x: 0.92, y: 0.32, z: 0.68 } },
];
const HATCH_BOXES = [
  { offset: { x: 0, y: 0, z: 0 }, half: { x: 1.5, y: 0.4, z: 0.76 } },
  { offset: { x: -0.1, y: 0.46, z: 0 }, half: { x: 0.86, y: 0.3, z: 0.66 } },
];
const PICKUP_BOXES = [
  { offset: { x: 0, y: 0, z: 0 }, half: { x: 2.05, y: 0.44, z: 0.82 } },
  { offset: { x: 0.8, y: 0.86, z: 0 }, half: { x: 0.78, y: 0.42, z: 0.78 } },
  { offset: { x: -1.15, y: 0.56, z: 0.79 }, half: { x: 0.82, y: 0.24, z: 0.05 } },
  { offset: { x: -1.15, y: 0.56, z: -0.79 }, half: { x: 0.82, y: 0.24, z: 0.05 } },
  { offset: { x: -1.99, y: 0.56, z: 0 }, half: { x: 0.05, y: 0.24, z: 0.8 } },
];
const PICKUP_BED = { x0: -1.95, x1: -0.1, z: 0.74, y0: 0.2, y1: 1.4 };
const CAR_BOXES = SEDAN_BOXES;
const BIKE_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.92, y: 0.78, z: 0.32 } }];
// cross traffic runs down the side street, so its boxes point the other way
const CROSS_CAR_BOXES = [
  { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.8, y: 0.52, z: 1.85 } },
  { offset: { x: 0, y: 0.58, z: -0.12 }, half: { x: 0.7, y: 0.4, z: 0.92 } },
];

/** Where cars wait for the lights, and how long one full light cycle takes. */
export const CROSSING = {
  eastStop: 47.2,
  westStop: 60.6,
  northStop: -7.2,
  southStop: 7.2,
  green: 13,
  amber: 3,
};

const SAME_LANE = (kind, boxes) => (kind === 'pickup' ? PICKUP_BOXES : boxes);

export const TRAFFIC = [
  // route heights are filled in below from the body and wheel size, so every
  // tyre meets the road instead of sinking into it or hovering above it
  // near lane, all at the same speed so nobody rear-ends nobody
  { id: 'drive1', type: 'car', name: 'RED SEDAN', color: 0xb8423a, kind: 'sedan', route: { from: { x: -34, y: 0.62, z: LANE.near }, to: { x: 94, y: 0.62, z: LANE.near }, speed: 4.2, t: 0.1 }, boxes: SEDAN_BOXES },
  { id: 'drive2', type: 'car', name: 'WHITE HATCH', color: 0xdfe3e6, kind: 'hatch', route: { from: { x: -34, y: 0.62, z: LANE.near }, to: { x: 94, y: 0.62, z: LANE.near }, speed: 4.2, t: 0.43 }, boxes: HATCH_BOXES },
  { id: 'drive7', type: 'car', name: 'PICKUP', color: 0xc07a3a, kind: 'pickup', bed: PICKUP_BED, route: { from: { x: -34, y: 0.62, z: LANE.near }, to: { x: 94, y: 0.62, z: LANE.near }, speed: 4.2, t: 0.76 }, boxes: PICKUP_BOXES },
  // far lane
  { id: 'drive3', type: 'car', name: 'BLUE PICKUP', color: 0x2f4f70, kind: 'pickup', bed: PICKUP_BED, route: { from: { x: 94, y: 0.62, z: LANE.far }, to: { x: -34, y: 0.62, z: LANE.far }, speed: 3.9, t: 0.22 }, boxes: PICKUP_BOXES },
  { id: 'drive4', type: 'car', name: 'VAN', color: 0xd8cfae, kind: 'van', route: { from: { x: 94, y: 0.66, z: LANE.far }, to: { x: -34, y: 0.66, z: LANE.far }, speed: 3.9, t: 0.52 },
    boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 2.1, y: 0.66, z: 0.85 } }, { offset: { x: 0.5, y: 0.82, z: 0 }, half: { x: 1.05, y: 0.52, z: 0.82 } }] },
  { id: 'drive8', type: 'car', name: 'GREEN SEDAN', color: 0x3f6b52, kind: 'sedan', route: { from: { x: 94, y: 0.62, z: LANE.far }, to: { x: -34, y: 0.62, z: LANE.far }, speed: 3.9, t: 0.82 }, boxes: SEDAN_BOXES },
  { id: 'cycle1', type: 'bike', name: 'CYCLIST', color: 0x2f5f8a, route: { from: { x: 46, y: 0.92, z: 7.6 }, to: { x: -16, y: 0.92, z: 7.6 }, speed: 3.1, t: 0.2 }, boxes: BIKE_BOXES },
  { id: 'cycle2', type: 'bike', name: 'CYCLIST', color: 0x9a4f2f, route: { from: { x: -16, y: 0.92, z: -7.6 }, to: { x: 46, y: 0.92, z: -7.6 }, speed: 2.8, t: 0.55 }, boxes: BIKE_BOXES },
  // the side street is not a dead end: traffic crosses the junction too
  { id: 'drive5', type: 'car', name: 'YELLOW HATCH', color: 0xd9b23c, kind: 'hatch', axis: 'z', cross: true, lights: 'ns', route: { from: { x: 52.4, y: 0.62, z: -46 }, to: { x: 52.4, y: 0.62, z: 46 }, speed: 3.6, t: 0.2 }, boxes: CROSS_CAR_BOXES },
  { id: 'drive6', type: 'car', name: 'GREEN SEDAN', color: 0x4a7f6a, kind: 'sedan', axis: 'z', cross: true, lights: 'ns', route: { from: { x: 55.6, y: 0.62, z: 46 }, to: { x: 55.6, y: 0.62, z: -46 }, speed: 3.2, t: 0.7 }, boxes: CROSS_CAR_BOXES },
];

// Tyre contact: origin height = body half-height + hub drop + wheel radius +
// a 2 cm squash into the road. This matches the wheel geometry in props.js.
for (const t of TRAFFIC) {
  if (t.type !== 'car') continue;
  const halfY = t.boxes[0].half.y;
  const wheelR = t.kind === 'van' ? 0.4 : 0.34;
  const y = +(halfY + 0.02 + wheelR + 0.02).toFixed(2);
  t.route.from.y = y;
  t.route.to.y = y;
}

for (const t of TRAFFIC) {
  PROP_DEFS.push({
    ...t,
    pos: { ...t.route.from },
    density: t.type === 'bike' ? 20 : 70,
    kinematic: true,
    traffic: true,
    // street cars stop for the lights; cyclists filter past on the pavement
    lights: t.lights || (t.type === 'car' ? 'ew' : null),
    groups: TRAFFIC_GROUP,
  });
}

// Pavement dressing: benches, planters, hydrants and site clutter, spread down the
// block instead of piled in one heap in the middle of the road.
const BENCH_BOXES = [
  { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.95, y: 0.24, z: 0.3 } },
  { offset: { x: 0, y: 0.34, z: -0.24 }, half: { x: 0.95, y: 0.3, z: 0.06 } },
];
const PLANTER_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.5, y: 0.4, z: 0.5 } }];
const PALLET_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.6, y: 0.08, z: 0.5 } }];
const CONE_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.16, y: 0.32, z: 0.16 } }];
const CART_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.45, y: 0.5, z: 0.34 } }];
const HANDCART_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.62, y: 0.62, z: 0.42 } }];
const FENCE_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 1.0, y: 0.9, z: 0.06 } }];
const PIPE_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 1.2, y: 0.32, z: 0.5 } }];
const MIXER_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.7, y: 0.7, z: 0.55 } }];
const TRASH_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.4, y: 0.3, z: 0.35 } }];
const BOARD_BOXES = [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.5, y: 0.55, z: 0.26 } }];

const dressing = [
  // ---- near pavement ----
  { id: 'bench1', type: 'bench', name: 'BENCH', pos: { x: 12.2, y: 0.24, z: 10.9 }, rotY: Math.PI, color: 0x8f6a44, density: 45, boxes: BENCH_BOXES },
  { id: 'planter1', type: 'planter', name: 'PLANTER', pos: { x: 5.2, y: 0.4, z: 9.3 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },
  { id: 'planter2', type: 'planter', name: 'PLANTER', pos: { x: 31.6, y: 0.4, z: 9.2 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },
  { id: 'parking1', type: 'meter', name: 'PARKING METER', pos: { x: 3.4, y: 0.9, z: 5.3 }, color: 0x5d646c, density: 28, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.07, y: 0.9, z: 0.07 } }] },
  { id: 'mail1', type: 'mailbox', name: 'MAILBOX', pos: { x: 8.6, y: 0.75, z: 5.5 }, color: 0x2f4f8f, density: 40, boxes: [{ offset: { x: 0, y: 0.35, z: 0 }, half: { x: 0.32, y: 0.3, z: 0.26 } }, { offset: { x: 0, y: -0.35, z: 0 }, half: { x: 0.06, y: 0.4, z: 0.06 } }] },
  { id: 'news1', type: 'newsbox', name: 'NEWS BOX', pos: { x: 15.2, y: 0.44, z: 5.6 }, color: 0xb8463a, density: 32, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.3, y: 0.44, z: 0.26 } }] },
  { id: 'cone1', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 24.2, y: 0.32, z: 4.9 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'cone2', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 25.2, y: 0.32, z: 5.2 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'cone3', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 26.2, y: 0.32, z: 4.8 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'barrier1', type: 'barrier', name: 'ROAD BARRIER', pos: { x: 36.4, y: 0.55, z: 4.9 }, color: 0xe8e2d4, density: 34, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 1.0, y: 0.55, z: 0.12 } }] },
  { id: 'barrier2', type: 'barrier', name: 'ROAD BARRIER', pos: { x: 38.6, y: 0.55, z: 4.9 }, color: 0xe8e2d4, density: 34, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 1.0, y: 0.55, z: 0.12 } }] },
  { id: 'pallet1', type: 'pallet', name: 'PALLET', pos: { x: 33.5, y: 0.09, z: 10.9 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'crate19', type: 'crate', name: 'CRATE', pos: { x: 34.7, y: 0.4, z: 9.8 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'barrel15', type: 'barrel', name: 'BARREL', pos: { x: 32.2, y: 0.45, z: 10.3 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },

  // ---- far pavement ----
  { id: 'bench2', type: 'bench', name: 'BENCH', pos: { x: 6.4, y: 0.24, z: -10.8 }, color: 0x8f6a44, density: 45, boxes: BENCH_BOXES },
  { id: 'bench3', type: 'bench', name: 'BENCH', pos: { x: 26.5, y: 0.24, z: -10.9 }, color: 0x8f6a44, density: 45, boxes: BENCH_BOXES },
  { id: 'planter3', type: 'planter', name: 'PLANTER', pos: { x: -2.6, y: 0.4, z: -9.3 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },
  { id: 'planter4', type: 'planter', name: 'PLANTER', pos: { x: 39.4, y: 0.4, z: -9.2 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },
  { id: 'mail2', type: 'mailbox', name: 'MAILBOX', pos: { x: 21.2, y: 0.75, z: -6.4 }, color: 0x2f4f8f, density: 40, boxes: [{ offset: { x: 0, y: 0.35, z: 0 }, half: { x: 0.32, y: 0.3, z: 0.26 } }, { offset: { x: 0, y: -0.35, z: 0 }, half: { x: 0.06, y: 0.4, z: 0.06 } }] },
  { id: 'hydrant1', type: 'hydrant', name: 'HYDRANT', pos: { x: -6.6, y: 0.42, z: 5.3 }, color: 0xb8342c, density: 45, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.16, y: 0.42, z: 0.16 } }] },
  { id: 'hydrant2', type: 'hydrant', name: 'HYDRANT', pos: { x: 29.6, y: 0.42, z: -5.2 }, color: 0xc9a12f, density: 45, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.16, y: 0.42, z: 0.16 } }] },
  { id: 'bin4', type: 'bin', name: 'GARBAGE CAN', pos: { x: -11.4, y: 0.48, z: -5.8 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x5f6b63 },
  { id: 'cone4', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 40.6, y: 0.32, z: -4.9 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'cone5', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 41.8, y: 0.32, z: -5.3 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },

  // ---- the construction site behind the shops ----
  { id: 'pallet2', type: 'pallet', name: 'PALLET', pos: { x: 33.2, y: 0.09, z: 19.2 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'pallet3', type: 'pallet', name: 'PALLET', pos: { x: 33.2, y: 0.26, z: 19.2 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'crate20', type: 'crate', name: 'CRATE', pos: { x: 37.4, y: 0.4, z: 18.6 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'crate21', type: 'crate', name: 'CRATE', pos: { x: 38.3, y: 0.4, z: 19.1 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'crate22', type: 'crate', name: 'CRATE', pos: { x: 37.4, y: 1.2, z: 18.6 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'barrel16', type: 'barrel', name: 'BARREL', pos: { x: 40.4, y: 0.45, z: 20.6 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'barrel17', type: 'barrel', name: 'BARREL', pos: { x: 41.1, y: 0.45, z: 21.2 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'boom8', type: 'boom', name: 'PROPANE TANK', pos: { x: 35.6, y: 0.6, z: 19.6 }, half: { x: 0.3, y: 0.6, z: 0.3 }, density: 40, color: 0xd2452c, explosive: true, boomKind: 'canister' },

  // ---- the plaza across the junction ----
  { id: 'bench4', type: 'bench', name: 'BENCH', pos: { x: 72.4, y: 0.24, z: 6.6 }, rotY: Math.PI, color: 0x8f6a44, density: 45, boxes: BENCH_BOXES },
  { id: 'bench5', type: 'bench', name: 'BENCH', pos: { x: 62.8, y: 0.24, z: -6.4 }, color: 0x8f6a44, density: 45, boxes: BENCH_BOXES },
  { id: 'planter5', type: 'planter', name: 'PLANTER', pos: { x: 65.2, y: 0.4, z: 8.4 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },
  { id: 'planter6', type: 'planter', name: 'PLANTER', pos: { x: 84.4, y: 0.4, z: 8.4 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },
  { id: 'crate23', type: 'crate', name: 'CRATE', pos: { x: 70.5, y: 0.4, z: -6.4 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'barrel18', type: 'barrel', name: 'BARREL', pos: { x: 71.3, y: 0.45, z: -7.1 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'boom9', type: 'boom', name: 'FIREWORKS', pos: { x: 85.6, y: 0.42, z: 4.4 }, half: { x: 0.45, y: 0.42, z: 0.36 }, density: 40, color: 0xd2452c, explosive: true, boomKind: 'fireworks' },

  // ---- four explosives stood in the plaza fountain: one hit erupts the pool ----
  // orange gas bottles read against the blue water from the sling and from the air
  { id: 'fountBoom1', type: 'boom', name: 'FOUNTAIN CHARGE', pos: { x: 65.1, y: 0.9, z: 0 }, half: { x: 0.3, y: 0.6, z: 0.3 }, density: 40, color: 0xe0762a, explosive: true, boomKind: 'canister', fountain: true },
  { id: 'fountBoom2', type: 'boom', name: 'FOUNTAIN CHARGE', pos: { x: 69.9, y: 0.9, z: 0 }, half: { x: 0.3, y: 0.6, z: 0.3 }, density: 40, color: 0xd2452c, explosive: true, boomKind: 'canister', fountain: true },
  { id: 'fountBoom3', type: 'boom', name: 'FOUNTAIN CHARGE', pos: { x: 67.5, y: 0.9, z: -2.4 }, half: { x: 0.3, y: 0.6, z: 0.3 }, density: 40, color: 0xe0762a, explosive: true, boomKind: 'canister', fountain: true },
  { id: 'fountBoom4', type: 'boom', name: 'FOUNTAIN CHARGE', pos: { x: 67.5, y: 0.9, z: 2.4 }, half: { x: 0.3, y: 0.6, z: 0.3 }, density: 40, color: 0xd2452c, explosive: true, boomKind: 'canister', fountain: true },

  // ---- the plaza cafe: parasols, chairs, a stall and a few crates to send flying
  { id: 'para1', type: 'parasol', name: 'PARASOL', pos: { x: 71.4, y: 0.75, z: 9.6 }, color: 0xd9534f, density: 26, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.5, y: 0.75, z: 0.5 } }] },
  { id: 'para2', type: 'parasol', name: 'PARASOL', pos: { x: 75.4, y: 0.75, z: 9.6 }, color: 0x4f8f6a, density: 26, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.5, y: 0.75, z: 0.5 } }] },
  { id: 'para3', type: 'parasol', name: 'PARASOL', pos: { x: 83.0, y: 0.75, z: -9.4 }, color: 0x3f6e9e, density: 26, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.5, y: 0.75, z: 0.5 } }] },
  { id: 'chair3', type: 'chair', name: 'CAFE CHAIR', pos: { x: 22.2, y: 0.44, z: -5.72 }, density: 26, color: 0xa8a294,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.03, z: 0.22 } },
      { offset: { x: 0, y: 0.26, z: -0.19 }, half: { x: 0.22, y: 0.23, z: 0.025 } },
      { offset: { x: 0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: 0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
    ] },
  { id: 'chair4', type: 'chair', name: 'CAFE CHAIR', pos: { x: 22.78, y: 0.44, z: -6.25 }, density: 26, color: 0xa8a294,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.03, z: 0.22 } },
      { offset: { x: 0, y: 0.26, z: -0.19 }, half: { x: 0.22, y: 0.23, z: 0.025 } },
      { offset: { x: 0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: 0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
    ] },
  { id: 'canopy3', type: 'canopy', name: 'MARKET STALL', pos: { x: 66.4, y: 0, z: 12.6 }, density: 35, color: 0xb0b6bd,
    boxes: [
      { offset: { x: 1.15, y: 1.15, z: 0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: -1.15, y: 1.15, z: 0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: 1.15, y: 1.15, z: -0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: -1.15, y: 1.15, z: -0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
      { offset: { x: 0, y: 2.38, z: 0 }, half: { x: 1.35, y: 0.08, z: 0.75 } },
    ] },
  { id: 'crate24', type: 'crate', name: 'CRATE', pos: { x: 68.7, y: 0.4, z: 12.2 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'crate25', type: 'crate', name: 'CRATE', pos: { x: 70.15, y: 0.4, z: 12.4 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'barrel19', type: 'barrel', name: 'BARREL', pos: { x: 86.2, y: 0.45, z: 8.2 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'lamp5', type: 'lamp', name: 'LAMPPOST', pos: { x: 60.6, y: 1.72, z: 7.4 }, density: 26, color: 0x4a5057,
    boxes: [
      { offset: { x: 0, y: -1.66, z: 0 }, half: { x: 0.18, y: 0.06, z: 0.18 } },
      { offset: { x: 0, y: -0.15, z: 0 }, half: { x: 0.05, y: 1.5, z: 0.05 } },
      { offset: { x: 0, y: 1.36, z: 0.26 }, half: { x: 0.12, y: 0.06, z: 0.18 } },
    ] },

  // ---- phase 9: the service alley behind the pawn shop ----
  {
    id: 'dumpster3', type: 'dumpster', name: 'DUMPSTER', pos: { x: 9.55, y: 0.62, z: -16.4 }, rotY: Math.PI / 2, density: 38, color: 0x6f7a6a,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.85, y: 0.62, z: 0.6 } },
      { offset: { x: 0, y: 0.68, z: 0 }, half: { x: 0.85, y: 0.06, z: 0.6 } },
    ],
  },
  { id: 'crate26', type: 'crate', name: 'CRATE', pos: { x: 7.9, y: 0.4, z: -13.9 }, rotY: 0.2, half: CRATE, density: 45, color: 0xa9784a },
  { id: 'crate27', type: 'crate', name: 'CRATE', pos: { x: 8.45, y: 0.4, z: -14.9 }, rotY: -0.14, half: CRATE, density: 45, color: 0x9a6b3f },
  { id: 'trash1', type: 'trash', name: 'TRASH BAGS', pos: { x: 10.45, y: 0.3, z: -13.5 }, rotY: 0.5, color: 0x3f4740, density: 18, boxes: TRASH_BOXES },
  { id: 'cart1', type: 'cart', name: 'SHOPPING CART', pos: { x: 7.75, y: 0.5, z: -17.4 }, rotY: 0.3, color: 0x8d99a3, density: 20, boxes: CART_BOXES },

  // ---- phase 9: outdoor displays on the shopfront pavement ----
  {
    id: 'table2', type: 'table', name: 'CAFE TABLE', pos: { x: -6.85, y: 0.28, z: 8.15 }, rotY: 0.4, density: 30, color: 0xb9b3a5,
    boxes: [
      { offset: { x: 0, y: 0.26, z: 0 }, half: { x: 0.4, y: 0.04, z: 0.4 } },
      { offset: { x: 0.32, y: -0.02, z: 0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
      { offset: { x: -0.32, y: -0.02, z: 0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
      { offset: { x: 0.32, y: -0.02, z: -0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
      { offset: { x: -0.32, y: -0.02, z: -0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
    ],
  },
  { id: 'chair5', type: 'chair', name: 'CHAIR', pos: { x: -7.65, y: 0.44, z: 8.45 }, rotY: 1.1, density: 26, color: 0xa8a294,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.03, z: 0.22 } },
      { offset: { x: 0, y: 0.26, z: -0.19 }, half: { x: 0.22, y: 0.23, z: 0.025 } },
      { offset: { x: 0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: 0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
    ],
  },
  { id: 'chair6', type: 'chair', name: 'CHAIR', pos: { x: -6.05, y: 0.44, z: 8.4 }, rotY: -0.9, density: 26, color: 0xa8a294,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.03, z: 0.22 } },
      { offset: { x: 0, y: 0.26, z: -0.19 }, half: { x: 0.22, y: 0.23, z: 0.025 } },
      { offset: { x: 0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: 0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
      { offset: { x: -0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
    ],
  },
  { id: 'crate28', type: 'crate', name: 'PRODUCE CRATE', pos: { x: 24.5, y: 1.0, z: 9.45 }, rotY: 0.12, half: CRATE, density: 45, color: 0xa9784a },
  { id: 'crate29', type: 'crate', name: 'PRODUCE CRATE', pos: { x: 24.5, y: 1.8, z: 9.45 }, rotY: 0.12, half: CRATE, density: 45, color: 0x9a6b3f },
  { id: 'board1', type: 'board', name: 'SANDWICH BOARD', pos: { x: 12.1, y: 0.55, z: 5.5 }, rotY: 0.15, color: 0xc94a3a, density: 20, boxes: BOARD_BOXES },
  // clear of the bench at (25.0, 7.4): the two used to spawn overlapping, so the
  // board was shoved 30 cm across the pavement on the first step of every run
  // Section 22: this A-board stood under the deck edge; it now stands at the kerb,
  // in the open, outside the flower shop like a real pavement sign.
  { id: 'board2', type: 'board', name: 'SANDWICH BOARD', pos: { x: 30.0, y: 0.55, z: 6.4 }, rotY: -0.2, color: 0x2f6f9e, density: 20, boxes: BOARD_BOXES },
  { id: 'board3', type: 'board', name: 'SANDWICH BOARD', pos: { x: 31.9, y: 0.55, z: 6.0 }, rotY: 0.3, color: 0x3c5a36, density: 20, boxes: BOARD_BOXES },
  { id: 'board4', type: 'board', name: 'SANDWICH BOARD', pos: { x: 46.2, y: 0.55, z: 6.2 }, rotY: -0.15, color: 0xd9a52f, density: 20, boxes: BOARD_BOXES },
  { id: 'cart2', type: 'cart', name: 'SHOPPING CART', pos: { x: 15.45, y: 0.5, z: 8.55 }, rotY: 0.5, color: 0xb04a3a, density: 20, boxes: CART_BOXES },
  { id: 'cart3', type: 'cart', name: 'SHOPPING CART', pos: { x: 30.15, y: 0.5, z: 7.25 }, rotY: -0.4, color: 0x8d99a3, density: 20, boxes: CART_BOXES },
  { id: 'cart4', type: 'cart', name: 'SHOPPING CART', pos: { x: 42.8, y: 0.5, z: 8.4 }, rotY: 0.9, color: 0x4f8f6a, density: 20, boxes: CART_BOXES },
  { id: 'cart5', type: 'handcart', name: 'DELIVERY HANDCART', pos: { x: 11.7, y: 0.62, z: -8.05 }, rotY: 0.14, color: 0x9a7444, density: 28, boxes: HANDCART_BOXES },
  { id: 'trash2', type: 'trash', name: 'TRASH BAGS', pos: { x: 13.85, y: 0.3, z: 9.85 }, rotY: 0.2, color: 0x3f4740, density: 18, boxes: TRASH_BOXES },
  { id: 'trash3', type: 'trash', name: 'TRASH BAGS', pos: { x: 22.6, y: 0.3, z: -8.9 }, rotY: -0.4, color: 0x4b544b, density: 18, boxes: TRASH_BOXES },
  { id: 'trash4', type: 'trash', name: 'TRASH BAGS', pos: { x: 44.9, y: 0.3, z: 6.9 }, rotY: 0.7, color: 0x3f4740, density: 18, boxes: TRASH_BOXES },
  { id: 'news2', type: 'newsbox', name: 'NEWS BOX', pos: { x: 21.6, y: 0.44, z: 5.2 }, color: 0x2f6f9e, density: 32, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.3, y: 0.44, z: 0.26 } }] },
  { id: 'news3', type: 'newsbox', name: 'NEWS BOX', pos: { x: 40.9, y: 0.44, z: 5.5 }, color: 0x3c5a36, density: 32, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.3, y: 0.44, z: 0.26 } }] },
  { id: 'bin5', type: 'bin', name: 'GARBAGE CAN', pos: { x: 42.4, y: 0.48, z: 7.0 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x636a72 },
  { id: 'street2', type: 'street', name: 'STREET SIGN', pos: { x: 32.4, y: 1.16, z: -4.9 }, density: 28, color: 0xd8dde3,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.045, y: 1.1, z: 0.045 } },
      { offset: { x: 0, y: 1.0, z: 0.05 }, half: { x: 0.31, y: 0.17, z: 0.02 } },
      { offset: { x: 0, y: -1.1, z: 0 }, half: { x: 0.12, y: 0.06, z: 0.12 } },
    ] },
  { id: 'cart6', type: 'cart', name: 'SHOPPING CART', pos: { x: 64.0, y: 0.5, z: -8.6 }, rotY: 0.2, color: 0x9aa2aa, density: 20, boxes: CART_BOXES },

  // ---- phase 9: the service yard and its parking bays ----
  {
    id: 'yardVan', type: 'vehicle', kind: 'van', name: 'VAN', pos: { x: 45.6, y: 0.56, z: 18.9 }, density: 34, color: 0xe3e0d6,
    boxes: [
      { offset: { x: 0, y: 0.06, z: 0 }, half: { x: 1.7, y: 0.6, z: 0.8 } },
      { offset: { x: 0.5, y: 0.62, z: 0 }, half: { x: 0.9, y: 0.42, z: 0.72 } },
    ],
  },
  {
    id: 'yardPickup', type: 'vehicle', kind: 'pickup', name: 'PICKUP', pos: { x: 38.6, y: 0.5, z: 11.3 }, density: 34, color: 0x6a4a34,
    boxes: PICKUP_BOXES,
  },
  { id: 'fence1', type: 'fence', name: 'SITE FENCE', pos: { x: 32.2, y: 0.9, z: 12.9 }, rotY: 0.15, color: 0xe07a2a, density: 24, boxes: FENCE_BOXES },
  { id: 'fence2', type: 'fence', name: 'SITE FENCE', pos: { x: 39.4, y: 0.9, z: 13.0 }, rotY: -0.15, color: 0xe07a2a, density: 24, boxes: FENCE_BOXES },
  { id: 'mixer1', type: 'mixer', name: 'CEMENT MIXER', pos: { x: 39.8, y: 0.7, z: 15.6 }, rotY: 0.25, color: 0xe0a52f, density: 40, boxes: MIXER_BOXES },
  { id: 'pipes1', type: 'pipes', name: 'PIPE STACK', pos: { x: 31.3, y: 0.32, z: 15.5 }, rotY: Math.PI / 2, color: 0x8d939b, density: 40, boxes: PIPE_BOXES },
  { id: 'trash5', type: 'trash', name: 'TRASH BAGS', pos: { x: 40.5, y: 0.3, z: 14.1 }, rotY: -0.3, color: 0x4b544b, density: 18, boxes: TRASH_BOXES },
  { id: 'cone6', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 34.2, y: 0.32, z: 12.9 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'meter2', type: 'meter', name: 'PARKING METER', pos: { x: 42.4, y: 0.9, z: 17.3 }, color: 0x5d646c, density: 28, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.07, y: 0.9, z: 0.07 } }] },
  { id: 'barrier3', type: 'barrier', name: 'ROAD BARRIER', pos: { x: 40.9, y: 0.55, z: 15.8 }, rotY: Math.PI / 2, color: 0xe8e2d4, density: 34, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 1.0, y: 0.55, z: 0.12 } }] },
  { id: 'street3', type: 'street', name: 'STREET SIGN', pos: { x: 41.6, y: 1.16, z: 17.15 }, density: 28, color: 0xd8dde3,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.045, y: 1.1, z: 0.045 } },
      { offset: { x: 0, y: 1.0, z: 0.05 }, half: { x: 0.31, y: 0.17, z: 0.02 } },
      { offset: { x: 0, y: -1.1, z: 0 }, half: { x: 0.12, y: 0.06, z: 0.12 } },
    ] },
];

for (const d of dressing) PROP_DEFS.push(d);

// ---- the crowd: placements are grouped by what the space is actually for ----
const crowdNpc = (id, x, z, extra = {}) => ({
  id,
  type: 'npc',
  name: 'CITIZEN',
  pos: { x, y: extra.y ?? 1.0, z },
  density: 16,
  kinematic: true,
  boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.95, z: 0.2 } }],
  ...extra,
});

const seatedNpc = (id, x, z, rotY, seatId, look) => crowdNpc(id, x, z, {
  y: 0.63,
  rotY,
  sit: true,
  seatId,
  activity: 'sit',
  look,
  // the collider is torso-height, so a seated body does not shove its bench
  boxes: [{ offset: { x: 0, y: 0.3, z: 0 }, half: { x: 0.2, y: 0.3, z: 0.18 } }],
});

const benchSeat = (x, z, rotY) => {
  const bench = dressing.find((d) => d.type === 'bench' && Math.abs(d.pos.x - x) < 0.2 && Math.abs(d.pos.z - z) < 0.2);
  return bench ? bench.id : null;
};

const CROWD_DEFS = [
  // benches: a quiet read, a coffee and a phone call
  seatedNpc('npc19', 12.2, 10.9, Math.PI, benchSeat(12.2, 10.9), 'office'),
  seatedNpc('npc20', 6.4, -10.8, 0, benchSeat(6.4, -10.8), 'student'),
  seatedNpc('npc21', 72.4, 6.6, Math.PI, benchSeat(72.4, 6.6), 'tourist'),

  // friends outside the corner store, facing each other rather than the camera
  crowdNpc('npc22', 3.0, 8.5, { rotY: Math.PI / 2, activity: 'chat', look: 'shopper', animIdle: 'chat' }),
  crowdNpc('npc23', 3.8, 8.9, { rotY: Math.PI, activity: 'chat', look: 'student', animIdle: 'chat' }),
  crowdNpc('npc24', 4.6, 8.5, { rotY: -Math.PI / 2, activity: 'chat', look: 'neighbour', animIdle: 'chat' }),

  // a pair beside the plaza fountain, taking their time. They stood on the
  // fountain itself before, with their boots inside the stone rim and the
  // coping; now they wait on the paving outside it.
  crowdNpc('npc25', 62.4, 4.9, { rotY: Math.PI / 2, activity: 'chat', look: 'musician', animIdle: 'chat' }),
  crowdNpc('npc26', 64.0, 4.9, { rotY: -Math.PI / 2, activity: 'chat', look: 'busker', animIdle: 'chat' }),

  // someone window-shopping at the hardware shop
  crowdNpc('npc27', 18.5, -11.2, { rotY: Math.PI, activity: 'window', look: 'shopper', animIdle: 'look' }),

  // waiting at the junction, watching the traffic
  crowdNpc('npc28', 49.2, 6.6, { rotY: Math.PI / 2, activity: 'wait', look: 'business', animIdle: 'look' }),
  crowdNpc('npc29', 58.6, -6.2, { rotY: -Math.PI / 2, activity: 'wait', look: 'courier', animIdle: 'look' }),

  // joggers use the open pavement ends, not the middle of a crowd
  crowdNpc('npc30', -12.4, 6.8, {
    activity: 'jog', look: 'runner',
    walk: { from: { x: -12.4, y: 1.0, z: 6.8 }, to: { x: -6.8, y: 1.0, z: 6.8 }, speed: 0.28 },
  }),
  crowdNpc('npc31', 33.0, -7.8, {
    activity: 'jog', look: 'runner',
    walk: { from: { x: 33.0, y: 1.0, z: -7.8 }, to: { x: 39.0, y: 1.0, z: -7.8 }, speed: 0.3 },
  }),

  // skateboarders take the long, flat south edge of the plaza
  crowdNpc('npc32', 74.5, -7.0, {
    activity: 'skate', look: 'punk', gear: 'skate',
    walk: { from: { x: 74.5, y: 1.0, z: -7.0 }, to: { x: 83.8, y: 1.0, z: -7.0 }, speed: 0.24 },
  }),
  crowdNpc('npc33', 84.0, -7.8, {
    activity: 'skate', look: 'student', gear: 'skate',
    walk: { from: { x: 84.0, y: 1.0, z: -7.8 }, to: { x: 75.5, y: 1.0, z: -7.8 }, speed: 0.21 },
  }),

  // the pocket court: three players moving around the half-court
  // the players start on their own spot of the ring, not both on the centre spot
  // (they share the court's middle, so `pos` is the same only if nobody looked)
  crowdNpc('npc34', COURT.x + Math.cos(0.4) * 1.7, COURT.z + Math.sin(0.4) * 1.2, {
    activity: 'basketball', look: 'basketballHome', courtSlot: 0, rotY: Math.PI / 2,
    court: { cx: COURT.x, cz: COURT.z, rx: 1.7, rz: 1.2, angle: 0.4, speed: 0.46 },
  }),
  crowdNpc('npc35', COURT.x + Math.cos(2.6) * 2.5, COURT.z + Math.sin(2.6) * 1.8, {
    activity: 'basketball', look: 'basketballAway', courtSlot: 1, rotY: Math.PI / 2,
    court: { cx: COURT.x, cz: COURT.z, rx: 2.5, rz: 1.8, angle: 2.6, speed: 0.38 },
  }),
  crowdNpc('npc36', 86.2, -12.0, {
    activity: 'basketball', look: 'basketballHome', courtSlot: 2, rotY: Math.PI / 2,
    court: { cx: COURT.x, cz: COURT.z, rx: 2.8, rz: 2.4, angle: 4.7, speed: 0.3 },
  }),

  // on the sideline, watching the game
  crowdNpc('npc37', 79.4, -10.3, { rotY: Math.PI / 2, activity: 'spectate', look: 'tourist', animIdle: 'look' }),
  crowdNpc('npc38', 79.4, -13.8, { rotY: Math.PI / 2, activity: 'spectate', look: 'neighbour', animIdle: 'look' }),

  // the yard crew: five builders with hard hats, working the site
  crowdNpc('npc40', 108.4, 6.6, { rotY: 1.2, activity: 'wait', look: 'builder', animIdle: 'look', y: 1.0 }),
  crowdNpc('npc41', 121.0, -6.2, { rotY: -0.6, activity: 'chat', look: 'builder', animIdle: 'chat', y: 1.0 }),
  crowdNpc('npc42', 121.9, -6.8, { rotY: 2.4, activity: 'chat', look: 'builder', animIdle: 'chat', y: 1.0 }),
  crowdNpc('npc43', 134.6, 16.4, { rotY: -1.8, activity: 'wait', look: 'builder', animIdle: 'look', y: 1.0 }),
  crowdNpc('npc44', 112.0, 13.6, { rotY: 0.4, activity: 'wait', look: 'builder', animIdle: 'look', y: 1.0 }),
  crowdNpc('npc45', 128.0, 22.0, { rotY: -2.2, activity: 'wait', look: 'builder', animIdle: 'look', y: 1.0 }),

  // the dog walker takes the shaded south edge of the plaza
  crowdNpc('npc39', 65.0, -13.0, {
    activity: 'dogwalk', look: 'gardener', gear: 'dog',
    walk: { from: { x: 65.0, y: 1.0, z: -13.0 }, to: { x: 71.5, y: 1.0, z: -13.0 }, speed: 0.12 },
  }),

  // The long, quiet lengths of the block: someone waiting at the crossing, a
  // site worker at the yard gate, and a courier walking the east pavement. Three
  // people between the junction and the yard, where the pavement had nobody.
  crowdNpc('npc49', 48.4, -2.2, { rotY: Math.PI / 2, activity: 'wait', look: 'business', animIdle: 'look' }),
  crowdNpc('npc50', 98.6, 6.2, { rotY: -1.2, activity: 'look', look: 'builder', animIdle: 'look' }),
  crowdNpc('npc51', 133.6, -2.6, {
    activity: 'walk', look: 'delivery',
    walk: { from: { x: 133.6, y: 1.0, z: -2.6 }, to: { x: 118.0, y: 1.0, z: -2.6 }, speed: 0.2 },
  }),
];

for (const d of CROWD_DEFS) PROP_DEFS.push(d);

// ---- Phase 17: pavement life — crossing, delivery and shopping behaviours ----
// Seven more walkers use the shared `walk.stops` (pause at a route fraction once
// per direction) and the shared activity poses. Routes stay on the clear
// pavement lanes between the kerb and the shopfront displays; none crosses a prop.
const PHASE17_CROWD = [
  // two pedestrians on the junction crossings, pausing at each kerb for traffic
  crowdNpc('npc52', 49.4, 8.5, {
    name: 'CROSSING PEDESTRIAN', activity: 'cross', look: 'shopper', animIdle: 'look',
    coat: 0x3f6f9a, pants: 0x2f343c, cap: 0x26303a,
    walk: {
      from: { x: 49.4, y: 1.0, z: 8.5 }, to: { x: 49.4, y: 1.0, z: -8.5 }, speed: 0.16,
      crossings: [{ t: 0.23, wait: 2.2 }, { t: 0.77, wait: 2.3 }],
    },
  }),
  crowdNpc('npc53', 57.8, 8.5, {
    name: 'CROSSING PEDESTRIAN', activity: 'cross', look: 'business', animIdle: 'look',
    coat: 0x7a4a6a, pants: 0x33383f,
    walk: {
      from: { x: 57.8, y: 1.0, z: 8.5 }, to: { x: 57.8, y: 1.0, z: -8.5 }, speed: 0.18,
      crossings: [{ t: 0.23, wait: 2.4 }, { t: 0.77, wait: 2.1 }],
    },
  }),
  // delivery rounds: one at the pizza loading drop, one at the bookshop bay
  crowdNpc('npc54', 35.6, -10.4, {
    name: 'DELIVERY WORKER', activity: 'deliver', look: 'delivery', animIdle: 'busy',
    coat: 0xd98a2b, pants: 0x2f343c, cap: 0xd98a2b,
    walk: {
      from: { x: 35.6, y: 1.0, z: -10.4 }, to: { x: 45.0, y: 1.0, z: -10.4 }, speed: 0.15,
      stops: [{ t: 0.14, wait: 2.2 }, { t: 0.64, wait: 1.7 }],
    },
  }),
  crowdNpc('npc55', 41.4, 9.8, {
    name: 'DELIVERY WORKER', activity: 'deliver', look: 'courier', animIdle: 'busy',
    coat: 0x9a5a3a, pants: 0x2b3038, cap: 0x22262c,
    walk: {
      from: { x: 41.4, y: 1.0, z: 9.8 }, to: { x: 50.8, y: 1.0, z: 9.8 }, speed: 0.14,
      stops: [{ t: 0.42, wait: 2.4 }, { t: 0.94, wait: 1.6 }],
    },
  }),
  // shoppers browsing the shopfront displays, turning to each window
  crowdNpc('npc56', 22.0, 10.8, {
    name: 'SHOPPER', activity: 'shop', look: 'shopper', animIdle: 'look',
    coat: 0x8a3f5a, pants: 0x30353d,
    walk: {
      from: { x: 22.0, y: 1.0, z: 10.8 }, to: { x: 31.6, y: 1.0, z: 10.8 }, speed: 0.11,
      stops: [{ t: 0.26, wait: 2.0 }, { t: 0.54, wait: 3.0 }, { t: 0.9, wait: 1.7 }],
    },
  }),
  crowdNpc('npc57', 41.8, 10.8, {
    name: 'SHOPPER', activity: 'shop', look: 'student', animIdle: 'look',
    coat: 0x2fb9c6, pants: 0x2f343c, cap: 0x26303a,
    walk: {
      from: { x: 41.8, y: 1.0, z: 10.8 }, to: { x: 50.8, y: 1.0, z: 10.8 }, speed: 0.12,
      stops: [{ t: 0.46, wait: 3.0 }, { t: 0.91, wait: 1.8 }],
    },
  }),
  crowdNpc('npc58', 32.0, -7.9, {
    name: 'SHOPPER', activity: 'shop', look: 'neighbour', animIdle: 'look',
    coat: 0x3f8a5a, pants: 0x33383f,
    walk: {
      from: { x: 32.0, y: 1.0, z: -7.9 }, to: { x: 39.0, y: 1.0, z: -7.9 }, speed: 0.11,
      stops: [{ t: 0.36, wait: 2.8 }, { t: 0.9, wait: 1.6 }],
    },
  }),
];
for (const d of PHASE17_CROWD) PROP_DEFS.push(d);

// ---- the yard's loose kit: timber, pallets, ducts, cones, and the dynamite ----
// Everything here sits on the concrete apron inside the hoarding. The wood is
// real physics: a launch into a timber stack throws planks across the yard.
const SITE_PROPS = [];
const siteProp = (id, type, name, x, z, half, extra = {}) => {
  SITE_PROPS.push({
    id,
    type,
    name,
    pos: { x, y: half.y + SITE.floorY + 0.02, z },
    half,
    density: extra.density ?? 26,
    color: extra.color ?? 0xa9803f,
    ...extra,
  });
};

// pallets of block and bags of cement, stacked where the gate drops them
// the second pallet sat inside the yard shell at (109.5, 0.55, -2.0): it is on
// the apron beside the others now, not buried in the structure.
for (const [px, pz] of [[106.2, -2.4], [104.6, -2.7], [106.6, -4.1], [121.0, 8.2], [112.0, -13.2], [119.8, 6.2], [128.4, -1.6], [106.0, 1.2]]) {
  siteProp(`sitePallet${SITE_PROPS.length}`, 'pallet', 'PALLET', px, pz, { x: 0.62, y: 0.12, z: 0.54 }, { density: 18, color: 0xa9803f });
}
// timber stacks: long planks laid in courses, the yard's main stock.
//
// Five piles, three courses each. The courses are lifted by their own height
// (the old loop gave every course the same y and the same x/z, so fifteen planks
// were born inside each other and the solver threw them across the yard in the
// first second of every run).
for (let i = 0; i < 5; i += 1) {
  for (let row = 0; row < 3; row += 1) {
    const half = { x: 1.2, y: 0.14, z: 0.34 };
    SITE_PROPS.push({
      id: `siteTimber${i}${row}`,
      type: 'crate',
      name: 'TIMBER STACK',
      pos: { x: 113.5, y: SITE.floorY + 0.02 + half.y * (2 * row + 1), z: -8.4 - i * 0.95 },
      half,
      density: 22,
      color: 0xb08a52,
    });
  }
}
for (let i = 0; i < 4; i += 1) {
  siteProp(`sitePlank${i}`, 'crate', 'PLANK BUNDLE', 128.3, -19.4 + i * 0.9, { x: 1.6, y: 0.16, z: 0.4 }, { color: 0xa87f48, density: 20 });
}
for (let i = 0; i < 4; i += 1) {
  siteProp(`sitePlankB${i}`, 'crate', 'PLANK BUNDLE', 132.4, 8.0 + i * 0.9, { x: 2.4, y: 0.16, z: 0.4 }, { color: 0xa87f48, density: 20 });
}
// one tall pile of three courses, not three piles in the same place.
// It stands beside the gate lane, not in it: the entrance has to stay open.
for (let row = 0; row < 3; row += 1) {
  const half = { x: 2.2, y: 0.35, z: 0.5 };
  SITE_PROPS.push({
    id: `siteStack${row}`,
    type: 'crate',
    name: 'TIMBER STACK',
    pos: { x: 110.5, y: SITE.floorY + 0.02 + half.y * (2 * row + 1), z: 12.8 },
    half,
    density: 24,
    color: 0xb08a52,
  });
}
// sawhorses and trestles out on the apron
for (const [sx, sz, ry] of [[114.6, 2.0, 0.2], [115.9, 4.0, -0.3], [131.0, 6.0, 0.5]]) {
  siteProp(`siteHorse${SITE_PROPS.length}`, 'crate', 'SAWHORSE', sx, sz, { x: 1.1, y: 0.5, z: 0.22 }, { color: 0xa07a44, density: 16, rotY: ry });
}
// the cement mixer, a duct stack and site fencing round the crane base
siteProp('siteMixer', 'mixer', 'CEMENT MIXER', 117.0, -18.2, { x: 0.8, y: 0.7, z: 0.7 }, { density: 55, color: 0xcf6a2c });
siteProp('sitePipes', 'pipes', 'DUCT STACK', 128.6, 20.6, { x: 1.4, y: 0.8, z: 0.7 }, { density: 60, color: 0x9d9b95 });
for (const [fx, fz, ry] of [[114.6, 20.2, 0.0], [116.0, 20.2, 0.0], [108.0, -18.0, 1.57], [109.4, -18.0, 1.57]]) {
  siteProp(`siteFence${SITE_PROPS.length}`, 'fence', 'SITE FENCE', fx, fz, { x: 0.7, y: 0.7, z: 0.25 }, { density: 20, color: 0xdfb02c, rotY: ry });
}
// cones and barriers along the gate and the shell
for (let i = 0; i < 6; i += 1) {
  siteProp(`siteCone${i}`, 'cone', 'TRAFFIC CONE', 103.2 + (i % 2) * 1.2, -6.0 + Math.floor(i / 2) * 2.2, { x: 0.22, y: 0.3, z: 0.22 }, { density: 6, color: 0xe0612c });
}

// ---- the gate drop: fresh stock just inside the entrance, on both shoulders,
// so the first thing a body meets after rolling in is a pile that moves.
siteProp('siteGatePallet', 'pallet', 'PALLET', 104.6, 10.0, { x: 0.62, y: 0.12, z: 0.54 }, { density: 18, color: 0xa9803f });
siteProp('siteGateCrate', 'crate', 'SUPPLY CRATE', 106.5, 2.5, { x: 0.5, y: 0.45, z: 0.5 }, { density: 20, color: 0x9a7448 });
siteProp('siteGateCrate2', 'crate', 'SUPPLY CRATE', 107.5, 3.3, { x: 0.5, y: 0.45, z: 0.5 }, { density: 20, color: 0xa07a44 });
SITE_PROPS.push({
  id: 'siteGateBarrel',
  type: 'barrel',
  name: 'BARREL',
  pos: { x: 101.9, y: 0.47 + SITE.floorY, z: -1.6 },
  radius: 0.36,
  halfHeight: 0.45,
  density: 30,
  color: 0x8d939b,
});

// dynamite: bundles by the shell, the mixer, the stock and the crane base, so a
// body that gets into the yard can chain the whole sector
const DYNAMITE_POINTS = [
  [134.4, -13.6], [134.8, -13.4], [134.0, -12.8],
  [116.9, -20.0], [117.6, -19.7],
  [113.0, -6.8], [113.8, -6.6], [114.4, -7.0],
  [121.4, 21.0], [122.1, 21.3],
  [129.6, 2.2], [130.4, 2.4], [129.2, 2.7],
  [107.2, 12.0], [107.9, 12.3],
  [104.2, -9.0], [104.9, -9.3], [103.5, -8.1],
  [119.5, -13.4], [120.2, -13.1],
  [132.0, 12.0], [132.7, 12.2],
  [115.4, 12.6], [116.1, 12.9],
];
DYNAMITE_POINTS.forEach(([dx, dz], i) => {
  SITE_PROPS.push({
    id: `siteDynamite${i}`,
    type: 'boom',
    name: 'DYNAMITE',
    pos: { x: dx, y: 0.42 + SITE.floorY, z: dz },
    half: { x: 0.16, y: 0.4, z: 0.16 },
    density: 34,
    color: 0xc8402a,
    explosive: true,
    boomKind: 'dynamite',
    rotY: i * 0.7,
  });
});
// and two crates of the stuff, in case the sticks are not enough
for (const [cx, cz] of [[134.4, -10.4], [125.0, -14.0]]) {
  SITE_PROPS.push({
    id: `siteCharge${SITE_PROPS.length}`,
    type: 'boom',
    name: 'EXPLOSIVE SUPPLIES',
    pos: { x: cx, y: 0.5 + SITE.floorY, z: cz },
    half: { x: 0.55, y: 0.45, z: 0.45 },
    density: 40,
    color: 0xd2452c,
    explosive: true,
    boomKind: 'crate',
  });
}

for (const d of SITE_PROPS) PROP_DEFS.push(d);

// ---- the west end: the block behind the slingshot ---------------------------
// The sling stands at x -10.5 and the playable ground runs back to the city wall
// at x -16. That 5 m strip used to hold two loose charges and a garbage can, so
// a body thrown backwards - or blown backwards - landed on empty pavement. It is
// the pavement behind the start of the street, so it is dressed the way that
// stretch of a real block is: a shop's delivery stack at one end, a newsstand
// with its canopy, a cafe table outside a doorway, and the service bay at the
// other end with the dumpster and the gas bottles. Nothing stands in the road:
// the kerb is at |z| 4.2 and every piece here sits behind it, on the pavement
// between the wall and the lane the sling throws down.
const WEST_PROPS = [];
const westProp = (id, type, name, x, z, extra = {}) => {
  WEST_PROPS.push({ id, type, name, pos: { x, y: extra.y ?? 0, z }, ...extra });
};

// the shop on the corner (the hardware's west wall is at z 12.25): its delivery
// stack, the shop's bin and the board that stands in the doorway
westProp('westCrate1', 'crate', 'CRATE', -14.5, 11.3, { y: 0.4, half: CRATE, density: 45, color: 0xa9784a });
westProp('westCrate2', 'crate', 'CRATE', -14.5, 11.3, { y: 1.2, half: CRATE, density: 45, color: 0xb08a52 });
westProp('westBoard1', 'board', 'SANDWICH BOARD', -13.3, 11.5, { y: 0.55, rotY: 0.22, color: 0x2f6f9e, density: 20, boxes: BOARD_BOXES });
westProp('westBin1', 'bin', 'GARBAGE CAN', -13.4, 10.6, { y: 0.48, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x5f6b63 });

// the newsstand: a striped canopy over a counter of stock crates, with the paper
// box and a bin at its open side. It faces the street, the way a stand does.
westProp('westStand', 'canopy', 'NEWSSTAND CANOPY', -14.1, 8.9, {
  y: 0, rotY: Math.PI / 2, density: 35, color: 0xb0b6bd,
  boxes: [
    { offset: { x: 1.15, y: 1.15, z: 0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
    { offset: { x: -1.15, y: 1.15, z: 0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
    { offset: { x: 1.15, y: 1.15, z: -0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
    { offset: { x: -1.15, y: 1.15, z: -0.5 }, half: { x: 0.06, y: 1.15, z: 0.06 } },
    { offset: { x: 0, y: 2.38, z: 0 }, half: { x: 1.35, y: 0.08, z: 0.75 } },
  ],
});
westProp('westCrate3', 'crate', 'NEWSPAPER STACK', -14.25, 9.6, { y: 0.4, half: CRATE, density: 45, color: 0xd8d2c4 });
westProp('westCrate4', 'crate', 'NEWSPAPER STACK', -14.25, 9.6, { y: 1.2, half: CRATE, density: 45, color: 0xcfc8b8 });
westProp('westCrate5', 'crate', 'NEWSPAPER STACK', -14.25, 8.2, { y: 0.4, half: CRATE, density: 45, color: 0xd8d2c4 });
westProp('westNews1', 'newsbox', 'NEWS BOX', -13.4, 9.9, { y: 0.44, rotY: -0.3, color: 0xb8463a, density: 32, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.3, y: 0.44, z: 0.26 } }] });

// the cafe table outside the next doorway, two chairs turned to it, and the
// parking meter at the kerb where the pavement starts
westProp('westTable', 'table', 'CAFE TABLE', -14.35, 5.3, { y: 0.28, density: 30, color: 0xb9b3a5,
  boxes: [
    { offset: { x: 0, y: 0.26, z: 0 }, half: { x: 0.4, y: 0.04, z: 0.4 } },
    { offset: { x: 0.32, y: -0.02, z: 0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
    { offset: { x: -0.32, y: -0.02, z: 0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
    { offset: { x: 0.32, y: -0.02, z: -0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
    { offset: { x: -0.32, y: -0.02, z: -0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
  ] });
const WEST_CHAIR = [
  { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.03, z: 0.22 } },
  { offset: { x: 0, y: 0.26, z: -0.19 }, half: { x: 0.22, y: 0.23, z: 0.025 } },
  { offset: { x: 0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
  { offset: { x: -0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
  { offset: { x: 0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
  { offset: { x: -0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
];
westProp('westChair1', 'chair', 'CHAIR', -14.35, 4.5, { y: 0.44, density: 26, color: 0xa8a294, boxes: WEST_CHAIR });
westProp('westChair2', 'chair', 'CHAIR', -14.35, 6.1, { y: 0.44, rotY: Math.PI, density: 26, color: 0xa8a294, boxes: WEST_CHAIR });
// the bench between the two: against the wall, facing the street, the way the
// pavement outside a takeaway is furnished
westProp('westBench', 'bench', 'BENCH', -14.5, 7.0, { y: 0.24, color: 0x8f6a44, density: 45, boxes: BENCH_BOXES });
westProp('westMeter', 'meter', 'PARKING METER', -13.0, 4.6, { y: 0.9, color: 0x5d646c, density: 28, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.07, y: 0.9, z: 0.07 } }] });

// the service bay at the other end: the dumpster against the wall, the gas
// bottles the kitchen leaves beside it, and the bags waiting for the pickup
westProp('westDumpster', 'dumpster', 'DUMPSTER', -14.5, -9.9, { y: 0.62, rotY: 0.08, density: 38, color: 0x7d838b,
  boxes: [
    { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.85, y: 0.62, z: 0.6 } },
    { offset: { x: 0, y: 0.68, z: 0 }, half: { x: 0.85, y: 0.06, z: 0.6 } },
  ] });
westProp('westBoom2', 'boom', 'PROPANE TANK', -13.7, -11.0, { y: 0.6, half: { x: 0.3, y: 0.6, z: 0.3 }, density: 40, color: 0xe0762a, explosive: true, boomKind: 'canister' });
westProp('westTrash1', 'trash', 'TRASH BAGS', -14.6, -8.3, { y: 0.3, rotY: 0.5, color: 0x3f4740, density: 18, boxes: TRASH_BOXES });
westProp('westPallet', 'pallet', 'PALLET', -12.7, -9.2, { y: 0.09, color: 0xa9803f, density: 18, boxes: PALLET_BOXES });

// the street furniture on the way back to the crossing: hydrant, mailbox, a cart
// that never made it to the trolley park, and the corner signs
westProp('westHydrant', 'hydrant', 'HYDRANT', -13.2, -4.5, { y: 0.42, color: 0xb8342c, density: 45, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.16, y: 0.42, z: 0.16 } }] });
westProp('westMail', 'mailbox', 'MAILBOX', -14.5, -4.9, { y: 0.75, color: 0x2f4f8f, density: 40,
  boxes: [{ offset: { x: 0, y: 0.35, z: 0 }, half: { x: 0.32, y: 0.3, z: 0.26 } }, { offset: { x: 0, y: -0.35, z: 0 }, half: { x: 0.06, y: 0.4, z: 0.06 } }] });
westProp('westCart1', 'cart', 'SHOPPING CART', -13.9, -6.6, { y: 0.5, rotY: -0.6, color: 0x8d99a3, density: 20, boxes: CART_BOXES });
westProp('westSign1', 'street', 'STREET SIGN', -12.3, 11.9, { y: 1.16, density: 28, color: 0xd8dde3,
  boxes: [
    { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.045, y: 1.1, z: 0.045 } },
    { offset: { x: 0, y: 1.0, z: 0.05 }, half: { x: 0.31, y: 0.17, z: 0.02 } },
    { offset: { x: 0, y: -1.1, z: 0 }, half: { x: 0.12, y: 0.06, z: 0.12 } },
  ] });
westProp('westSign2', 'street', 'STREET SIGN', -12.8, -11.3, { y: 1.16, density: 28, color: 0xd8dde3,
  boxes: [
    { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.045, y: 1.1, z: 0.045 } },
    { offset: { x: 0, y: 1.0, z: 0.05 }, half: { x: 0.31, y: 0.17, z: 0.02 } },
    { offset: { x: 0, y: -1.1, z: 0 }, half: { x: 0.12, y: 0.06, z: 0.12 } },
  ] });

for (const d of WEST_PROPS) PROP_DEFS.push(d);

// ---- the plaza food court: three carts, three food explosions ---------------
// An open stretch of the west plaza, clear of the side-street lanes and the hotel
// forecourt. Each cart carries its own gas bottle, so touching one sets off the
// row in a chain of salsa, gelato and lemonade.
const FOOD_CARTS = [
  {
    id: 'foodcart1', name: 'TACO CART', foodKind: 'taco',
    pos: { x: 59.4, y: 0.55, z: -11.4 }, rotY: 0.2,
    color: 0xd9482f, accent: 0xf2b632,
  },
  {
    id: 'foodcart2', name: 'GELATO CART', foodKind: 'gelato',
    pos: { x: 62.9, y: 0.55, z: -13.2 }, rotY: -0.4,
    color: 0x5fb9b0, accent: 0xff9ecb,
  },
  {
    id: 'foodcart3', name: 'LEMONADE CART', foodKind: 'lemonade',
    pos: { x: 66.5, y: 0.55, z: -11.2 }, rotY: 0.55,
    color: 0xe0b52f, accent: 0x9be36a,
  },
];
for (const cart of FOOD_CARTS) {
  PROP_DEFS.push({
    ...cart,
    type: 'foodcart',
    density: 46,
    half: { x: 0.66, y: 0.55, z: 0.48 },
    explosive: true,
    interactive: true,
  });
}

// The food-cart customers get their own ids: npc40-42 are the builder crew in the
// yard, and two people sharing an id share one mesh map and one reaction state.
const foodCrowd = [
  crowdNpc('npc46', 57.4, -9.8, { rotY: Math.PI / 2, activity: 'look', look: 'shopper', animIdle: 'look' }),
  crowdNpc('npc47', 60.6, -15.4, { rotY: 0, activity: 'look', look: 'student', animIdle: 'look' }),
  crowdNpc('npc48', 68.5, -13.2, { rotY: -Math.PI / 2, activity: 'look', look: 'neighbour', animIdle: 'look' }),
];
for (const d of foodCrowd) PROP_DEFS.push(d);

// ---- three bombs on the floor of the deep hotel pool -----------------------
// They sit almost 3 m under the surface. Landing in the pool wakes them, each
// blast throws the body back out and the chain makes a proper pool eruption.
const POOL_BOMBS = [
  { id: 'poolBoom1', x: 74.1, z: -28.4, kind: 'canister', name: 'CHLORINE BOMB', color: 0xe0b52f },
  { id: 'poolBoom2', x: 75.8, z: -30.2, kind: 'fireworks', name: 'POOL FIREWORK', color: 0xd9482f },
  { id: 'poolBoom3', x: 76.4, z: -28.3, kind: 'canister', name: 'PROPANE TANK', color: 0xe0762a },
];
for (const b of POOL_BOMBS) {
  PROP_DEFS.push({
    id: b.id,
    type: 'boom',
    name: b.name,
    pos: { x: b.x, y: HOTEL.pool.bottom + 0.61, z: b.z },
    half: { x: 0.32, y: 0.6, z: 0.32 },
    density: 42,
    color: b.color,
    explosive: true,
    boomKind: b.kind,
    inPool: true,
  });
}

// a few shops are hiding something behind the counter
const BOOM_BOX = {
  crate: CRATE,
  canister: { x: 0.3, y: 0.6, z: 0.3 },
  fireworks: { x: 0.45, y: 0.42, z: 0.36 },
  bbq: { x: 0.55, y: 0.5, z: 0.42 },
};
for (const s of SHOPS) {
  for (let i = 0; i < s.bombs; i += 1) {
    const kind = s.boomKind || 'crate';
    const boxHalf = BOOM_BOX[kind] || CRATE;
    PROP_DEFS.push({
      id: `shopBoom${s.id}${i + 1}`,
      type: 'boom',
      name: kind === 'crate' ? 'EXPLOSIVE CRATE' : kind === 'canister' ? 'PROPANE TANK' : kind === 'bbq' ? 'GAS GRILL' : 'FIREWORKS',
      // kept clear of the counter at x + 1.5, which is a solid collider
      pos: { x: s.x - 1.6 + i * 0.9, y: boxHalf.y, z: s.z - s.face * 0.15 },
      half: boxHalf,
      density: 40,
      color: i % 2 ? 0xc23a22 : 0xd2452c,
      explosive: true,
      boomKind: s.boomKind || 'crate',
    });
  }
}

// ---- phase 5: the pieces the street was still missing ----------------------
// The pavement already carries its lamps, sign gantries, bins and cafe tables.
// These fill the gaps between them with what the block would really stand there:
// a bin where the pizza queue waits, a second bench at the bus stop, a hydrant at
// the far kerb, a mailbox outside the diner, a newspaper box at the crossing, a
// bike left against the hardware store, and the street sign at the end of the row.
// All of them are small and light enough to be thrown without ever blocking a launch.
const STREET_DETAIL = [
  { id: 'bin9', type: 'bin', name: 'GARBAGE CAN', pos: { x: 35.8, y: 0.48, z: 6.2 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x5f6b63 },
  { id: 'bin10', type: 'bin', name: 'GARBAGE CAN', pos: { x: 41.6, y: 0.48, z: -7.2 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x636a72 },
  { id: 'bench6', type: 'bench', name: 'BENCH', pos: { x: 25.0, y: 0.24, z: 7.4 }, rotY: Math.PI, color: 0x8f6a44, density: 45, boxes: BENCH_BOXES },
  { id: 'bench7', type: 'bench', name: 'BENCH', pos: { x: 30.6, y: 0.24, z: -6.7 }, color: 0x8f6a44, density: 45, boxes: BENCH_BOXES },
  { id: 'planter7', type: 'planter', name: 'PLANTER', pos: { x: 26.8, y: 0.4, z: 8.4 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },
  { id: 'planter8', type: 'planter', name: 'PLANTER', pos: { x: 30.6, y: 0.4, z: -8.3 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },
  { id: 'mail3', type: 'mailbox', name: 'MAILBOX', pos: { x: -4.2, y: 0.75, z: 7.4 }, color: 0x2f4f8f, density: 40, boxes: [{ offset: { x: 0, y: 0.35, z: 0 }, half: { x: 0.32, y: 0.3, z: 0.26 } }, { offset: { x: 0, y: -0.35, z: 0 }, half: { x: 0.06, y: 0.4, z: 0.06 } }] },
  { id: 'news4', type: 'newsbox', name: 'NEWS BOX', pos: { x: 21.6, y: 0.44, z: -5.4 }, color: 0x8a5aa8, density: 32, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.3, y: 0.44, z: 0.26 } }] },
  { id: 'hydrant3', type: 'hydrant', name: 'HYDRANT', pos: { x: 42.6, y: 0.42, z: 5.3 }, color: 0xb8342c, density: 45, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.16, y: 0.42, z: 0.16 } }] },
  { id: 'bikeParked', type: 'bike', name: 'PARKED BIKE', pos: { x: 23.2, y: 0.8, z: -11.2 }, rotY: 0.25, color: 0x2f5f8a, density: 20, boxes: BIKE_BOXES },
  { id: 'street5', type: 'street', name: 'STREET SIGN', pos: { x: 47.4, y: 1.16, z: 5.5 }, density: 28, color: 0xd8dde3,
    boxes: [
      { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.045, y: 1.1, z: 0.045 } },
      { offset: { x: 0, y: 1.0, z: 0.05 }, half: { x: 0.31, y: 0.17, z: 0.02 } },
      { offset: { x: 0, y: -1.1, z: 0 }, half: { x: 0.12, y: 0.06, z: 0.12 } },
    ] },

  // ---- the yard's remaining kit: a second pipe stack by the crane, a pallet of
  // blocks, the cones round the trench and the panel that closes the yard mouth
  { id: 'pipes2', type: 'pipes', name: 'PIPE STACK', pos: { x: 34.0, y: 0.32, z: 30.0 }, rotY: 0.1, color: 0x9aa2aa, density: 60, boxes: PIPE_BOXES },
  { id: 'pallet4', type: 'pallet', name: 'PALLET', pos: { x: 38.6, y: 0.09, z: 31.4 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'crate30', type: 'crate', name: 'CRATE', pos: { x: 36.2, y: 0.4, z: 28.2 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'barrel21', type: 'barrel', name: 'BARREL', pos: { x: 29.6, y: 0.45, z: 29.2 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'cone7', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 31.0, y: 0.32, z: 26.4 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'cone8', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 32.2, y: 0.32, z: 26.9 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'fence3', type: 'fence', name: 'SITE FENCE', pos: { x: 43.4, y: 0.9, z: 22.6 }, rotY: 0.0, color: 0xd8cfae, density: 50, boxes: FENCE_BOXES },

  // ---- rooftop clutter: the bits and pieces left up on the shop roofs, light
  // enough to knock clean off the building and watch them land on the pavement
  { id: 'crate31', type: 'crate', name: 'CRATE', pos: { x: 8.6, y: 4.4, z: 15.3 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'crate32', type: 'crate', name: 'CRATE', pos: { x: -0.4, y: 4.4, z: -15.4 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'barrel20', type: 'barrel', name: 'BARREL', pos: { x: -9.4, y: 4.45, z: 15.3 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'pallet5', type: 'pallet', name: 'PALLET', pos: { x: 44.3, y: 4.09, z: 15.5 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
];
for (const d of STREET_DETAIL) PROP_DEFS.push(d);

// ---- Phase 17: shopfront displays and delivery drops -----------------------
// Placement first, variety second, no new crates or barrels. Each cluster sits
// outside a real shopfront and beside the new pavement routes: the FLOWERS
// display at x 24-31 on the north pavement, the BOOKS display and delivery bay
// at x 43-51, and the PIZZA pavement tables plus its loading drop at x 32-38.
// Every piece uses an existing prop type and visual, and stays clear of the
// shopping and delivery lanes (z 10.8/9.8 north, z -10.1/-10.9 south).
const PHASE17_CHAIR_BOXES = [
  { offset: { x: 0, y: 0, z: 0 }, half: { x: 0.22, y: 0.03, z: 0.22 } },
  { offset: { x: 0, y: 0.26, z: -0.19 }, half: { x: 0.22, y: 0.23, z: 0.025 } },
  { offset: { x: 0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
  { offset: { x: -0.18, y: -0.22, z: 0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
  { offset: { x: 0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
  { offset: { x: -0.18, y: -0.22, z: -0.18 }, half: { x: 0.02, y: 0.22, z: 0.02 } },
];
const PHASE17_TABLE_BOXES = [
  { offset: { x: 0, y: 0.26, z: 0 }, half: { x: 0.4, y: 0.04, z: 0.4 } },
  { offset: { x: 0.32, y: -0.02, z: 0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
  { offset: { x: -0.32, y: -0.02, z: 0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
  { offset: { x: 0.32, y: -0.02, z: -0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
  { offset: { x: -0.32, y: -0.02, z: -0.32 }, half: { x: 0.03, y: 0.26, z: 0.03 } },
];
const PHASE17_DETAIL = [
  // FLOWERS: a display table, a flower cart, clay pots and the shop's board + bin
  { id: 'flowerTable', type: 'table', name: 'FLOWER DISPLAY', pos: { x: 27.2, y: 0.28, z: 11.8 }, rotY: 0.04, density: 30, color: 0xb9b3a5, boxes: PHASE17_TABLE_BOXES },
  { id: 'flowerBoard', type: 'board', name: 'FLOWER BOARD', pos: { x: 25.5, y: 0.55, z: 11.75 }, rotY: -0.2, density: 20, color: 0x3c5a36, boxes: BOARD_BOXES },
  { id: 'flowerCart', type: 'cart', name: 'FLOWER CART', pos: { x: 29.3, y: 0.5, z: 11.7 }, rotY: 0.2, density: 20, color: 0x3f9a6a, boxes: CART_BOXES },
  { id: 'flowerBin', type: 'bin', name: 'GARBAGE CAN', pos: { x: 30.9, y: 0.48, z: 11.65 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x5f6b63 },
  { id: 'flowerPot1', type: 'pot', name: 'FLOWER POT', pos: { x: 24.0, y: 0.34, z: 11.72 }, density: 16, color: 0xc4753f, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.3, y: 0.32, z: 0.3 } }] },
  { id: 'flowerPot2', type: 'pot', name: 'FLOWER POT', pos: { x: 28.2, y: 0.34, z: 11.72 }, density: 16, color: 0xc4753f, boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 0.3, y: 0.32, z: 0.3 } }] },
  { id: 'flowerPlanter', type: 'planter', name: 'PLANTER', pos: { x: 31.55, y: 0.4, z: 11.68 }, color: 0x9a958c, density: 60, boxes: PLANTER_BOXES },

  // BOOKS: a reading table and chair, a trolley, an A-board and the delivery bay
  { id: 'booksTable', type: 'table', name: 'BOOK TABLE', pos: { x: 45.4, y: 0.28, z: 11.8 }, rotY: -0.03, density: 30, color: 0xb9b3a5, boxes: PHASE17_TABLE_BOXES },
  { id: 'booksChair', type: 'chair', name: 'READING CHAIR', pos: { x: 44.55, y: 0.44, z: 11.82 }, rotY: Math.PI / 2, density: 26, color: 0xa8a294, boxes: PHASE17_CHAIR_BOXES },
  { id: 'booksBoard', type: 'board', name: 'BOOK BOARD', pos: { x: 47.6, y: 0.55, z: 11.75 }, rotY: 0.25, density: 20, color: 0x2c4257, boxes: BOARD_BOXES },
  { id: 'booksCart', type: 'cart', name: 'BOOK TROLLEY', pos: { x: 43.2, y: 0.5, z: 11.7 }, rotY: -0.35, density: 20, color: 0x4f8f6a, boxes: CART_BOXES },
  { id: 'booksHandcart', type: 'handcart', name: 'DELIVERY HANDCART', pos: { x: 49.4, y: 0.62, z: 11.78 }, rotY: 0.15, density: 28, color: 0x9a7444, boxes: HANDCART_BOXES },
  { id: 'booksPallet', type: 'pallet', name: 'BOOK PALLET', pos: { x: 51.1, y: 0.09, z: 11.7 }, rotY: 0.1, density: 26, color: 0xa9803f, boxes: PALLET_BOXES },

  // PIZZA: two pavement chairs and a table, the loading handcart, pallet, board and bin
  { id: 'pizzaTable', type: 'table', name: 'PIZZA TABLE', pos: { x: 33.6, y: 0.28, z: -11.8 }, rotY: 0.03, density: 30, color: 0xb9b3a5, boxes: PHASE17_TABLE_BOXES },
  { id: 'pizzaChairA', type: 'chair', name: 'CAFE CHAIR', pos: { x: 32.75, y: 0.44, z: -11.82 }, rotY: 1.2, density: 26, color: 0xa8a294, boxes: PHASE17_CHAIR_BOXES },
  { id: 'pizzaChairB', type: 'chair', name: 'CAFE CHAIR', pos: { x: 34.45, y: 0.44, z: -11.82 }, rotY: -1.2, density: 26, color: 0xa8a294, boxes: PHASE17_CHAIR_BOXES },
  { id: 'pizzaBoard', type: 'board', name: 'PIZZA BOARD', pos: { x: 35.35, y: 0.55, z: -11.75 }, rotY: -0.18, density: 20, color: 0x8c2b22, boxes: BOARD_BOXES },
  { id: 'pizzaHandcart', type: 'handcart', name: 'DELIVERY HANDCART', pos: { x: 36.6, y: 0.62, z: -11.78 }, rotY: 0.08, density: 28, color: 0x9a7444, boxes: HANDCART_BOXES },
  { id: 'pizzaPallet', type: 'pallet', name: 'PIZZA PALLET', pos: { x: 38.0, y: 0.09, z: -11.75 }, rotY: -0.1, density: 26, color: 0xa9803f, boxes: PALLET_BOXES },
  { id: 'pizzaBin', type: 'bin', name: 'GARBAGE CAN', pos: { x: 31.9, y: 0.48, z: -11.65 }, radius: 0.3, halfHeight: 0.48, density: 22, color: 0x636a72 },
];
for (const d of PHASE17_DETAIL) PROP_DEFS.push(d);

// ---- phase 5: the road centre chain ----------------------------------------
// Realistic roadworks props down the middle of the road between the two traffic
// lanes: a cone, a barrier, a cone, a barrier from the end of the sling rig to
// the crossing. Crates do not belong in live traffic; cones and striped road
// barriers do. Each one is clear of the cars (the lanes run at z +-2.3), is the
// first thing a low shot meets, and a hard hit sends one into the next.
// Phase 14: the centre line keeps only the first pair at the sling rig. The
// rest of the roadworks walk along the kerbs in little worksite pockets, so
// the middle of the avenue is marked by paint instead of a wall of orange.
const ROAD_CHAIN = [
  ['cone', 1, -6.4, 0.05], ['barrier', 1, -3.1, -0.05],
  ['cone', 2, 0.2, 4.15], ['barrier', 2, 3.5, -4.15], ['cone', 3, 6.9, -4.15], ['barrier', 3, 9.2, 4.15],
  ['cone', 4, 13.5, -4.15], ['barrier', 4, 16.3, -4.25], ['cone', 5, 20.1, 4.15], ['barrier', 5, 23.4, -4.15],
  ['cone', 6, 26.7, -4.15], ['barrier', 6, 30.0, 4.15], ['cone', 7, 33.3, 4.15], ['barrier', 7, 36.6, -4.15],
  ['cone', 8, 39.9, -4.15], ['barrier', 8, 43.2, 4.15],
];
for (const [type, n, x, z] of ROAD_CHAIN) {
  if (type === 'barrier') {
    PROP_DEFS.push({
      id: `chainBarrier${n}`, type: 'barrier', name: 'ROAD BARRIER',
      pos: { x, y: 0.55, z }, color: 0xe8e2d4, density: 34,
      // intentional roadworks furniture down the centre line, not a stray prop
      median: true,
      boxes: [{ offset: { x: 0, y: 0, z: 0 }, half: { x: 1.0, y: 0.55, z: 0.12 } }],
    });
  } else {
    PROP_DEFS.push({
      id: `chainCone${n}`, type: 'cone', name: 'TRAFFIC CONE',
      pos: { x, y: 0.32, z }, color: 0xe06a2a, density: 14,
      median: true,
      boxes: CONE_BOXES,
    });
  }
}

// ---- phase 5: the back lanes and the far corners -------------------------
// The middle of the block was busy; the lanes behind the shops and the far
// ends of the field still had long stretches with nothing a thrown body could
// touch. These small service piles sit on the open ground along the south and
// north edges, so the chain keeps going after a shot clears the shop row.
const P5_EDGE_PROPS = [
  // south lane, west to east
  { id: 'edgeSpallet1', type: 'pallet', name: 'PALLET', pos: { x: -11.5, y: 0.09, z: -32.5 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeScrate1', type: 'crate', name: 'CRATE', pos: { x: -9.1, y: 0.4, z: -33.4 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeSbarrel1', type: 'barrel', name: 'BARREL', pos: { x: 1.0, y: 0.45, z: -33.2 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'edgeSpallet2', type: 'pallet', name: 'PALLET', pos: { x: 11.8, y: 0.09, z: -32.8 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeScrate2', type: 'crate', name: 'CRATE', pos: { x: 14.6, y: 0.4, z: -33.6 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeScrate3', type: 'crate', name: 'CRATE', pos: { x: 27.0, y: 0.4, z: -33.0 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeSbarrel2', type: 'barrel', name: 'BARREL', pos: { x: 29.2, y: 0.45, z: -34.0 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x999fa7 },
  { id: 'edgeSpallet3', type: 'pallet', name: 'PALLET', pos: { x: 42.5, y: 0.09, z: -32.8 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeScrate4', type: 'crate', name: 'CRATE', pos: { x: 44.8, y: 0.4, z: -33.6 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeScone1', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 56.0, y: 0.32, z: -33.2 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'edgeScrate5', type: 'crate', name: 'CRATE', pos: { x: 59.2, y: 0.4, z: -34.2 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeScone3', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 67.4, y: 0.32, z: -34.1 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'edgeScrate8', type: 'crate', name: 'CRATE', pos: { x: 68.9, y: 0.4, z: -35.0 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeSpallet4', type: 'pallet', name: 'PALLET', pos: { x: 86.8, y: 0.09, z: -36.8 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeScrate6', type: 'crate', name: 'CRATE', pos: { x: 102.6, y: 0.4, z: -32.9 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeScone2', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 114.8, y: 0.32, z: -36.2 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'edgeScrate7', type: 'crate', name: 'CRATE', pos: { x: 117.2, y: 0.4, z: -37.2 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeSpallet5', type: 'pallet', name: 'PALLET', pos: { x: 125.0, y: 0.09, z: -36.0 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeSbarrel3', type: 'barrel', name: 'BARREL', pos: { x: 128.4, y: 0.45, z: -37.1 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  // north lane, west to east
  { id: 'edgeNpallet1', type: 'pallet', name: 'PALLET', pos: { x: -12.5, y: 0.09, z: 30.0 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeNcrate1', type: 'crate', name: 'CRATE', pos: { x: -9.6, y: 0.4, z: 31.2 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeNbarrel1', type: 'barrel', name: 'BARREL', pos: { x: 1.8, y: 0.45, z: 30.2 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x999fa7 },
  { id: 'edgeNcrate2', type: 'crate', name: 'CRATE', pos: { x: 12.2, y: 0.4, z: 30.4 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeNpallet2', type: 'pallet', name: 'PALLET', pos: { x: 15.5, y: 0.09, z: 31.3 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeNcrate8', type: 'crate', name: 'CRATE', pos: { x: 44.35, y: 0.4, z: 24.4 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeNcone2', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 43.9, y: 0.32, z: 25.7 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'edgeNcrate3', type: 'crate', name: 'CRATE', pos: { x: 57.4, y: 0.4, z: 30.0 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeNcone1', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 60.2, y: 0.32, z: 29.4 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'edgeNcrate9', type: 'crate', name: 'CRATE', pos: { x: 60.0, y: 0.4, z: 31.8 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeNcrate10', type: 'crate', name: 'CRATE', pos: { x: 60.1, y: 0.4, z: 23.7 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeNcone3', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 61.9, y: 0.32, z: 24.6 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'edgeNpallet3', type: 'pallet', name: 'PALLET', pos: { x: 74.2, y: 0.09, z: 28.4 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeNcrate4', type: 'crate', name: 'CRATE', pos: { x: 77.0, y: 0.4, z: 29.3 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeNbarrel2', type: 'barrel', name: 'BARREL', pos: { x: 87.2, y: 0.45, z: 28.0 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'edgeNcrate5', type: 'crate', name: 'CRATE', pos: { x: 90.2, y: 0.4, z: 27.2 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeNpallet4', type: 'pallet', name: 'PALLET', pos: { x: 101.0, y: 0.09, z: 29.2 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeNcrate6', type: 'crate', name: 'CRATE', pos: { x: 104.4, y: 0.4, z: 28.4 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeNcrate7', type: 'crate', name: 'CRATE', pos: { x: 133.6, y: 0.4, z: 31.0 }, half: CRATE, color: 0xa9784a, density: 45 },
  // one service crate on the east pavement, filling the last quiet cell there
  { id: 'edgeEcrate8', type: 'crate', name: 'CRATE', pos: { x: 92.2, y: 0.4, z: -22.2 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  // ---- phase 8: verified ground dead spots (see files/phase8-report.md) ----
  // hotel service strip behind the hotel (edgeSpallet4 moved here from x99.5)
  { id: 'edgeSbarrel4', type: 'barrel', name: 'BARREL', pos: { x: 88.25, y: 0.45, z: -36.05 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'edgeScrate9', type: 'crate', name: 'CRATE', pos: { x: 85.35, y: 0.4, z: -35.65 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeScone4', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 87.15, y: 0.32, z: -34.8 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  // south shop backlots: delivery stock behind the shop row
  { id: 'edgeScrate10', type: 'crate', name: 'CRATE', pos: { x: 27.0, y: 0.4, z: -23.0 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeSpallet6', type: 'pallet', name: 'PALLET', pos: { x: 28.55, y: 0.09, z: -23.55 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeScrate11', type: 'crate', name: 'CRATE', pos: { x: 40.0, y: 0.4, z: -23.0 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeSbarrel5', type: 'barrel', name: 'BARREL', pos: { x: 41.35, y: 0.45, z: -23.5 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x999fa7 },
  { id: 'edgeSpallet7', type: 'pallet', name: 'PALLET', pos: { x: 60.0, y: 0.09, z: -23.0 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeScone5', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 61.35, y: 0.32, z: -23.45 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  // west-south lot and plaza north-east back strip
  { id: 'edgeSbarrel6', type: 'barrel', name: 'BARREL', pos: { x: -5.0, y: 0.45, z: -27.0 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'edgeScrate12', type: 'crate', name: 'CRATE', pos: { x: -3.65, y: 0.4, z: -27.45 }, half: CRATE, color: 0x9a6b3f, density: 45 },
  { id: 'edgeScrate13', type: 'crate', name: 'CRATE', pos: { x: 88.0, y: 0.4, z: 17.5 }, half: CRATE, color: 0xa9784a, density: 45 },
  { id: 'edgeScone6', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 89.35, y: 0.32, z: 17.9 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  // north shop back lane and construction-site stock areas
  { id: 'edgeNpallet5', type: 'pallet', name: 'PALLET', pos: { x: 0.0, y: 0.09, z: 25.0 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeNcone4', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 1.3, y: 0.32, z: 25.5 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'edgeNpallet6', type: 'pallet', name: 'PALLET', pos: { x: 118.0, y: 0.09, z: 30.2 }, color: 0xa9803f, density: 26, boxes: PALLET_BOXES },
  { id: 'edgeNbarrel3', type: 'barrel', name: 'BARREL', pos: { x: 119.4, y: 0.45, z: 30.55 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x8d939b },
  { id: 'edgeScone7', type: 'cone', name: 'TRAFFIC CONE', pos: { x: 132.5, y: 0.32, z: -31.0 }, color: 0xe06a2a, density: 14, boxes: CONE_BOXES },
  { id: 'edgeSbarrel7', type: 'barrel', name: 'BARREL', pos: { x: 133.35, y: 0.45, z: -30.45 }, radius: 0.36, halfHeight: 0.45, density: 30, color: 0x999fa7 },
];
for (const d of P5_EDGE_PROPS) PROP_DEFS.push(d);

export const WATER = { yTop: -1.15, pos: { x: 20, y: -4.15, z: 0 }, half: { x: 100, y: 3, z: 76 } };
export const BOUNDS = DECK;

function quatZ(angle) {
  return { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) };
}

function quatY(angle) {
  return { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) };
}

export const WRECKING_BALL_HOME = { x: 63.4, y: 16.1, z: -18.2 };

export function createLevel(RAPIER, world, options = {}) {
  const statics = STATIC_BOXES.map((s) => ({ ...s }));
  // four invisible walls on the play edge: the block used to end in a logical
  // reset only, so a hard shot rolled out onto the bare ground beyond it and lay
  // there until the clock ran out. Nothing draws these.
  //
  // They are 60 m tall, not 6 or 24. A full pull leaves the sling at 35 m/s and
  // peaks near 14 m, and a hard sideways pull crosses the side line while it is
  // still high up: anything shorter let those shots sail over it and end the run
  // in the void. Nothing in the level is taller than the wall, so a body that
  // clears a roof still comes back down inside the block.
  const wallH = 200;
  const wcx = (CITY_FIELD.xMin + CITY_FIELD.xMax) / 2;
  const wcz = (CITY_FIELD.zMin + CITY_FIELD.zMax) / 2;
  const whx = (CITY_FIELD.xMax - CITY_FIELD.xMin) / 2;
  const whz = (CITY_FIELD.zMax - CITY_FIELD.zMin) / 2;
  // `visual: false` is the flag buildScene reads. This used to say `noDraw`,
  // which nothing checked, so the four walls were painted as blank white boxes
  // 24 m tall around the whole block: a grey cage over the city.
  statics.push(
    { visual: false, pos: { x: CITY_FIELD.xMin, y: wallH, z: wcz }, half: { x: 0.4, y: wallH, z: whz + 0.4 } },
    { visual: false, pos: { x: CITY_FIELD.xMax, y: wallH, z: wcz }, half: { x: 0.4, y: wallH, z: whz + 0.4 } },
    { visual: false, pos: { x: wcx, y: wallH, z: CITY_FIELD.zMin }, half: { x: whx + 0.4, y: wallH, z: 0.4 } },
    { visual: false, pos: { x: wcx, y: wallH, z: CITY_FIELD.zMax }, half: { x: whx + 0.4, y: wallH, z: 0.4 } },
  );
  const props = [];
  // The skyline crane hangs one very heavy ball over the plaza. Its roof anchor
  // comes from the city builder; tests get the same spot without a renderer.
  const ballHome = options.wreckingBall || WRECKING_BALL_HOME;
  const defs = [
    ...PROP_DEFS,
    ...ROOF_PROPS,
    ...HOTEL_GLASS,
    ...blockGlassDefs(options.glass),
    {
      id: 'wreckingBall',
      type: 'wreckingBall',
      name: 'WRECKING BALL',
      pos: { x: ballHome.x, y: ballHome.y, z: ballHome.z },
      radius: 1.35,
      shape: 'ball',
      density: 700, // a 7 tonne steel ball, sized to read from the sling
      kinematic: true,
      craneBall: true,
      bonus: 25000,
      linearDamping: 0.02,
      angularDamping: 0.04,
      friction: 0.62,
      restitution: 0.08,
    },
  ];

  const staticBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

  const shopWalls = new Map(SHOPS.map((s) => [s.id, []]));

  for (const s of statics) {
    if (s.decor) continue; // pure set dressing: no collider at all
    const rotation = s.rotX ? { x: Math.sin(s.rotX / 2), y: 0, z: 0, w: Math.cos(s.rotX / 2) } : null;
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(Math.max(MIN_WALL_HALF, s.half.x), s.half.y, Math.max(MIN_WALL_HALF, s.half.z))
        .setTranslation(s.pos.x, s.pos.y, s.pos.z)
        .setRotation(rotation ?? { x: 0, y: 0, z: 0, w: 1 })
        .setFriction(0.9)
        .setRestitution(0.02)
        .setCollisionGroups(s.groups || WORLD_GROUP),
      staticBody
    );
    if (s.shop) shopWalls.get(s.shop).push(collider);
  }

  // a shop is only ever opened up by an explosion, never by a body hitting it
  const shops = SHOPS.map((def) => ({ id: def.id, def, walls: shopWalls.get(def.id), broken: false }));

  // the sea: one big slab under and around the pier
  const waterBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(WATER.pos.x, WATER.pos.y, WATER.pos.z)
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(WATER.half.x, WATER.half.y, WATER.half.z)
      .setFriction(0.9)
      .setRestitution(0)
      .setCollisionGroups(WORLD_GROUP),
    waterBody
  );

  for (const def of defs) {
    const desc = def.kinematic ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic();
    const body = world.createRigidBody(
      desc
        .setTranslation(def.pos.x, def.pos.y, def.pos.z)
        .setLinearDamping(def.linearDamping ?? 0.05)
        .setAngularDamping(def.angularDamping ?? 0.25)
        .setCcdEnabled(true)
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
          body
        )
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
          body
        )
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
          body
        )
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
      livery: def.livery || null,
      bed: def.bed || null,
      radius: def.radius || 0,
      halfHeight: def.halfHeight || 0,
      shape: def.shape || null,
      craneBall: def.craneBall === true,
      detached: false,
      explosive: def.explosive === true,
      armed: def.explosive === true,
      foodKind: def.foodKind || null,
      inPool: def.inPool === true,
      fountain: def.fountain === true,
      chainQueued: false,
      kinematic: def.kinematic === true,
      traffic: def.traffic === true,
      // roadworks chain along the centre line: kept apart from lane traffic
      median: def.median === true,
      // a route (traffic, cyclists) or a there-and-back walk (pedestrians)
      lights: def.lights || null,
      axis: def.axis || 'x',
      boomKind: def.boomKind || 'crate',
      route: def.route
        ? {
            from: { ...def.route.from },
            to: { ...def.route.to },
            speed: def.route.speed,
            t: def.route.t || 0,
            t0: def.route.t || 0,
            length:
              Math.hypot(
                def.route.to.x - def.route.from.x,
                def.route.to.z - def.route.from.z
              ) || 1,
          }
        : null,
      lastBump: -99,
      npc: def.type === 'npc',
      coat: def.coat,
      pants: def.pants,
      cap: def.cap,
      look: def.look || null,
      activity: def.activity || null,
      poseY: def.poseY ?? null,
      sit: def.sit === true,
      seatId: def.seatId || null,
      gear: def.gear || null,
      courtSlot: def.courtSlot ?? 0,
      court: def.court ? { ...def.court } : null,
      animIdle: def.animIdle || null,
      half: def.half,
      walk: def.walk
        ? {
            from: { ...def.walk.from }, to: { ...def.walk.to }, speed: def.walk.speed || 0.16, t: 0, dir: 1, pause: 0,
            crossings: def.walk.crossings ? def.walk.crossings.map((c) => ({ ...c })) : null,
            crossDone: null,
            // Phase 17: optional browsing/delivery pauses along the beat
            stops: def.walk.stops ? def.walk.stops.map((s) => ({ ...s })) : null,
            stopDone: null,
          }
        : null,
      bonus: def.bonus || 0,
      breakable: def.breakable || null,
      ad: def.ad || 0,
      home: { pos: { ...def.pos }, rot: def.rotY ? quatY(def.rotY) : quatZ(def.rotZ || 0) },
      hits: 0,
      lastHit: -99,
      prev: { x: 0, y: 0, z: 0 },
    };
    // phase 6: the objects in the interactive selection get real masses, their own
    // grip and damping. Everything else keeps the plain physics until it is tested.
    if (!prop.kinematic) {
      prepareProp(prop, def.density);
      prepareVehicle(prop, def.density);
    }
    props.push(prop);
  }

  // hanging sign: revolute joint across the gantry beam
  const sign = props.find((p) => p.id === 'sign');
  const jointData = RAPIER.JointData.revolute(
    { x: 7, y: 3.3, z: 0 },
    { x: 0, y: 0.3, z: 0 },
    { x: 0, y: 0, z: 1 }
  );
  world.createImpulseJoint(jointData, staticBody, sign.body, true);

  function reset() {
    for (const shop of shops) {
      shop.broken = false;
      for (const wall of shop.walls) wall.setEnabled(true);
    }
    for (const p of props) {
      if (p.craneBall) {
        p.kinematic = true;
        p.detached = false;
      }
      p.body.setBodyType(
        p.kinematic ? RAPIER.RigidBodyType.KinematicPositionBased : RAPIER.RigidBodyType.Dynamic,
        true
      );
      if (p.walk) {
        p.walk.t = 0;
        p.walk.dir = 1;
        p.walk.crossDone = null;
        p.walk.pause = 0;
        p.body.setTranslation(
          { x: p.walk.from.x, y: p.walk.from.y, z: p.walk.from.z },
          true
        );
        p.body.setNextKinematicTranslation({ x: p.walk.from.x, y: p.walk.from.y, z: p.walk.from.z });
      }
      if (p.route) {
        p.route.t = p.route.t0;
        p.body.setTranslation(p.route.from, true);
        p.body.setNextKinematicTranslation(p.route.from);
      }
      p.lastBump = -99;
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
      // the next snapshot starts a fresh history, so a teleport home is never
      // mistaken for a 400 m/s collision on the first step of the new turn
      p.snap = null;
    }
  }

  /** Velocity of every prop, measured from where it actually moved. Kinematic
   *  bodies (pedestrians, cars, bikes) do not report a useful linvel, so measuring
   *  the step keeps the closing speed honest for every kind of prop. */
  function snapshot() {
    const dt = world.timestep || 1 / 120;
    for (const p of props) {
      // a sleeping prop has not moved: no query, no allocation, no velocity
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
        // one allocation per prop per reset, instead of per prop per substep
        p.snap = { x: t.x, y: t.y, z: t.z };
        p.prev.x = 0;
        p.prev.y = 0;
        p.prev.z = 0;
      }
    }
  }

  return { statics, props, shops, water: WATER, bounds: DECK, reset, snapshot };
}
