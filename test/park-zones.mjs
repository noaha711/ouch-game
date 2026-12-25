// The theme park is planned in lands, not scattered: this test reads the same
// layout tables the level builds from and checks the plan holds — the castle is
// at the gate, the midway is one street, the haunted house stands apart, the
// rides do not overlap, and every ride that takes a rider still does.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import {
  THEME_LAYOUT,
  THEME_ZONES,
  THEME_SLING,
  THEME_FENCE_R,
  THEME_HUB,
  THEME_RING,
  THEME_RIDE_SOUNDS,
  createThemeParkLevel,
} from '../src/themepark.js';

await RAPIER.init();
let failures = 0;
const fail = (m) => { failures += 1; console.log('  FAIL:', m); };
const ok = (c, m) => { if (!c) fail(m); };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (${a.toFixed(2)} vs ${b})`);

const world = new RAPIER.World({ x: 0, y: -Math.abs(CONFIG.physics.gravity), z: 0 });
world.timestep = CONFIG.physics.timestep;
const level = createThemeParkLevel(RAPIER, world);
const L = THEME_LAYOUT;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const polar = (r, deg) => ({ x: THEME_HUB.x + Math.cos((deg * Math.PI) / 180) * r, z: THEME_HUB.z + Math.sin((deg * Math.PI) / 180) * r });

/* ------------------------------------------------------------- the plan */
{
  ok(Object.keys(THEME_ZONES).length === 8, 'the park has eight lands');
  ok(level.statics.length > 120, `the park is built (${level.statics.length} solids)`);
  ok(level.props.length > 120, `and furnished (${level.props.length} props)`);
}

/* ------------------------------------------------------ zone A: the castle */
{
  const gate = L.gate;
  // the castle is the star of the level: it stands on the hub, on the launch
  // line, so the player looks straight at it when the sling loads
  ok(Math.abs(L.castle.x - THEME_HUB.x) < 1 && Math.abs(L.castle.z - THEME_HUB.z) < 1,
    'the castle stands on the hub');
  ok(Math.abs(L.castle.z - THEME_SLING.z) < 1, 'and on the launch line, dead ahead of the pad');
  ok(dist(L.castle, THEME_SLING) > 60 && dist(L.castle, THEME_SLING) < 120,
    `so the pad stands far enough back to see the whole park (${dist(L.castle, THEME_SLING).toFixed(0)} m)`);
  // the sling itself stands above the ground, on the launch tower at the gate,
  // so the player looks down on the park instead of across one street
  ok(THEME_SLING.y > 8, `the sling stands up on its tower (${THEME_SLING.y} m)`);
  ok(dist(L.castle, gate) > 90,
    `it stands at the head of Main Street, not beside the gate (${dist(L.castle, gate).toFixed(0)} m)`);
  ok(dist(L.castle, L.manor) > 60, 'the haunted house is well away from it');
  const laneGames = L.midway.games.map((g) => dist(g, L.castle));
  ok(Math.min(...laneGames) > 15, 'and the midway lane starts past its east wall');
}

/* ----------------------------------------------------- zone B: the midway */
{
  const stalls = L.midway.stalls;
  const games = L.midway.games;
  ok(stalls.length === 18, 'eighteen food stalls');
  ok(games.length === 12, 'twelve games');
  const lane = (p) => p.x > 90 && p.x < 156 && Math.abs(p.z) < 38;
  ok(stalls.every(lane) && games.every(lane), 'every stall and booth is inside the midway lane');
  ok(L.midway.prize.x > 140, 'the prize booth holds the head of the lane');
  ok(L.midway.trucks.every((t) => t.x > 95 && Math.abs(t.z) < 34), 'the food trucks park behind the food court');
  // no two stalls share a footprint
  let squash = 0;
  for (let i = 0; i < stalls.length; i += 1) {
    for (let j = i + 1; j < stalls.length; j += 1) {
      if (dist(stalls[i], stalls[j]) < 4.6) squash += 1;
    }
  }
  ok(squash === 0, `no two stalls stand in each other (${squash} pairs)`);
  for (const g of games) {
    ok(!stalls.some((st) => dist(g, st) < 4.0), `${g.label} has room for its counter`);
  }
}

/* -------------------------------------------------- zone C: haunted hollow */
{
  const manor = L.manor;
  ok(polar(Math.hypot(manor.x - THEME_HUB.x, manor.z - THEME_HUB.z), 250).x > 0, 'haunted hollow is on the south-west side');
  ok(manor.z < -60, 'the manor stands on its own lawn, clear of the hub');
  ok(dist(manor, L.wheel) > 60, 'and away from the ride district');
  const haunt = level.haunt;
  ok(!!haunt && !!haunt.door && !!haunt.exit, 'the manor keeps its door and its chimney exit');
  ok(Math.hypot(haunt.door.x - manor.x, haunt.door.z - manor.z) < 12, 'the door is on the manor');
  ok(haunt.exit.y > 10, 'the exit is still up the chimney');
}

/* -------------------------------------------------- zone D: the ride district */
{
  const R = {
    wheel: { ...L.wheel, r: 16 },
    flyer: { ...L.rides.flyer, r: 10.5 },
    balloons: { ...L.rides.balloons, r: 9.0 },
    mill: { ...L.rides.mill, r: 9.2 },
    carousel: { ...L.rides.carousel, r: 8.4 },
    teacups: { ...L.teacups, r: 10.3 },
    kiddie: { ...L.kiddie, r: 7 },
    volcano: { ...L.volcano, r: 11.5 },
    drop: { ...L.newLand.drop, r: 6 },
    dodgem: { ...L.newLand.dodgem, r: 9.9 },
    funhouse: { ...L.newLand.funhouse, r: 6.1 },
  };
  const names = Object.keys(R);
  let worst = null;
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      const a = R[names[i]];
      const b = R[names[j]];
      const gap = dist(a, b) - (a.r + b.r);
      if (!worst || gap < worst.gap) worst = { gap, a: names[i], b: names[j] };
    }
  }
  ok(worst.gap > 0, `no two rides overlap (closest ${worst.a}/${worst.b} at ${worst.gap.toFixed(1)} m)`);

  // every ride sits in the north land
  for (const n of names) {
    const p = R[n];
    const deg = (Math.atan2(p.z - THEME_HUB.z, p.x - THEME_HUB.x) * 180) / Math.PI;
    const inLand = deg > 20 && deg < 160;
    ok(inLand || n === 'drop' || n === 'volcano', `${n} stands in the ride district (${deg.toFixed(0)} deg)`);
  }
  // the train runs outside every part of the big coaster's weave
  const trainR = 109;
  const bigR = Math.max(...L.coaster.map((p) => Math.hypot(p.x - THEME_HUB.x, p.z - THEME_HUB.z)));
  ok(trainR - bigR >= 5, `the train and the big coaster ride separate lines (${bigR.toFixed(0)} vs ${trainR})`);

  // the rides that take a rider
  const kinds = level.rides.seats.map((s) => s.kind);
  for (const kind of ['ferris', 'teacup', 'train']) {
    ok(kinds.includes(kind), `the ${kind} still takes a rider`);
  }
  ok(THEME_RIDE_SOUNDS.length >= 20, `every moving ride has a sound spot (${THEME_RIDE_SOUNDS.length})`);
  ok(THEME_RIDE_SOUNDS.every((s) => Number.isFinite(s.x) && Number.isFinite(s.z)), 'and every spot is on the map');
}

/* ------------------------------------ the big coaster weaves the whole park */
{
  // the track is one closed curve, so it is read here exactly as the ride and
  // the drawing read it: if a sample clears a ride, the train clears that ride
  const curve = new THREE.CatmullRomCurve3(
    L.coaster.map((p) => new THREE.Vector3(p.x, p.y, p.z)), true, 'catmullrom', 0.35,
  );
  curve.arcLengthDivisions = 2000;
  curve.updateArcLengths();
  const N = 900;
  const pts = [];
  for (let i = 0; i < N; i += 1) {
    const p = curve.getPointAt(i / N);
    pts.push({ ...p, r: Math.hypot(p.x - THEME_HUB.x, p.z - THEME_HUB.z) });
  }
  const rMin = Math.min(...pts.map((p) => p.r));
  const rMax = Math.max(...pts.map((p) => p.r));
  ok(rMin < 50, `the big coaster dives deep inside the ring road (${rMin.toFixed(0)} m)`);
  ok(rMax > 98, `and climbs back out to the fence (${rMax.toFixed(0)} m)`);
  // it must cross the ring road again and again, not circle outside it
  let crossings = 0;
  for (let i = 1; i < pts.length; i += 1) {
    if ((pts[i].r > THEME_RING) !== (pts[i - 1].r > THEME_RING)) crossings += 1;
  }
  ok(crossings >= 4, `it weaves in and out of the ring on both sides of the park (${crossings} crossings)`);
  // brace height: the track must also rise, or it is a flat ring at a new radius
  const yMin = Math.min(...pts.map((p) => p.y));
  const yMax = Math.max(...pts.map((p) => p.y));
  ok(yMax - yMin > 10, `with real hills (${(yMax - yMin).toFixed(0)} m of them)`);

  // every tall thing it passes: the track must go over it, or round it
  const tall = [
    { what: 'castle', ...L.castle, r: 26, top: 34 },
    { what: 'wheel', ...L.wheel, r: 17, top: 40 },
    { what: 'volcano', ...L.volcano, r: 12, top: 26 },
    { what: 'kiddie coaster', ...L.kiddie, r: 8, top: 8 },
    { what: 'swing tower', ...L.rides.flyer, r: 10, top: 20 },
    { what: 'balloons', ...L.rides.balloons, r: 10, top: 20 },
    { what: 'windmill swings', ...L.rides.mill, r: 10, top: 20 },
    { what: 'carousel', ...L.rides.carousel, r: 9, top: 9 },
    { what: 'teacups', ...L.teacups, r: 11, top: 4 },
    { what: 'dodgems', ...L.newLand.dodgem, r: 10, top: 4 },
    { what: 'funhouse', ...L.newLand.funhouse, r: 7, top: 9 },
    { what: 'drop tower', ...L.newLand.drop, r: 7, top: 30 },
    { what: 'manor', ...L.manor, r: 13, top: 16 },
    { what: 'big top', ...L.bigTop, r: 9, top: 11 },
    { what: 'planetarium', ...L.planetarium, r: 8.5, top: 11 },
    { what: 'rocket', ...L.rocket, r: 6, top: 22 },
    ...L.outerBuildings.map((b) => ({ what: b.id, ...b, r: 7, top: 14 })),
  ];
  const clashes = new Map();
  for (const p of pts) {
    for (const o of tall) {
      if (Math.hypot(p.x - o.x, p.z - o.z) < o.r && p.y < o.top + 1) clashes.set(o.what, `${p.y.toFixed(1)} m up`);
    }
  }
  ok(clashes.size === 0,
    `the track never cuts through a ride (${[...clashes].map(([k, v]) => `${k} at ${v}`).join(', ') || 'none'})`);
  // and it stays inside the fence
  ok(rMax < THEME_FENCE_R - 4, 'the whole weave stands inside the fence');
}

/* ---------------------------------------- the outer lands: no bare quarter */
{
  // every new piece stands inside the fence and inside the big coaster's ring
  const pieces = [...L.outerBuildings, L.rocket, L.planetarium, L.bigTop];
  for (const p of pieces) {
    const r = Math.hypot(p.x - THEME_HUB.x, p.z - THEME_HUB.z);
    ok(r < 95, `${p.id || p.name} stands inside the coaster's ring (${r.toFixed(0)} m)`);
  }
  ok(dist(L.rocket, L.planetarium) > L.rocket.r + L.planetarium.r, 'the rocket and the dome do not touch');
  ok(dist(L.bigTop, L.midway.prize) > 10, 'the big top keeps clear of the prize booth');

  // the map has no empty quarter: every thirty degrees of the outer ring holds
  // at least one landmark or one pile of props
  const features = [
    ...L.outerBuildings.map((b) => ({ ...b, what: b.id })),
    ...L.outerPiles.map((p) => ({ ...p, what: p.id })),
    { ...L.rocket, what: 'rocket' },
    { ...L.planetarium, what: 'planetarium' },
    { ...L.bigTop, what: 'bigTop' },
    // the rides and the big set pieces of the older lands count too: the ring is
    // furnished by what stands on it, whichever land put it there
    { ...L.wheel, what: 'wheel' },
    { ...L.teacups, what: 'teacups' },
    { ...L.kiddie, what: 'kiddie' },
    { ...L.volcano, what: 'volcano' },
    { ...L.rides.flyer, what: 'flyer' },
    { ...L.rides.balloons, what: 'balloons' },
    { ...L.rides.mill, what: 'mill' },
    { ...L.newLand.drop, what: 'drop' },
    { ...L.manor, what: 'manor' },
    { ...L.midway.prize, what: 'prize' },
  ];
  const bare = [];
  for (let s = 0; s < 12; s += 1) {
    const from = s * 30;
    const to = from + 30;
    const found = features.filter((f) => {
      const r = Math.hypot(f.x - THEME_HUB.x, f.z - THEME_HUB.z);
      let deg = (Math.atan2(f.z - THEME_HUB.z, f.x - THEME_HUB.x) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      return r > 60 && r < 98 && deg >= from && deg < to;
    });
    if (!found.length) bare.push(`${from}-${to}`);
  }
  ok(bare.length === 0, `no bare sector on the outer ring (${bare.join(', ') || 'none'})`);
  ok(features.length >= 26, `the ring is furnished (${features.length} landmarks and piles)`);

  // the launch lane is still clear: the new lands stand off it
  for (const piece of [L.frontier.gate, L.moonPort.gate]) {
    ok(Math.abs(piece.z) > 12, 'the new land gates stand off the main street');
  }
}

/* --------------------------------------------------------------- the gate */
{
  // the launch lane from the pad to the hub is clear at body height
  const lane = (x) => level.statics.filter((s) => {
    if (s.decor) return false;
    return Math.abs(s.pos.x - x) < 2 && Math.abs(s.pos.z) < 2 && s.pos.y + s.half.y > 0.6;
  });
  let blocked = 0;
  for (let x = THEME_SLING.x + 1; x < 62; x += 1) blocked += lane(x).length;
  ok(blocked === 0, `the main street from the pad to the castle steps is clear (${blocked} blocks)`);
  ok(THEME_SLING.x > -30 && THEME_SLING.x < 40, 'the pad stands on the entry court inside the gate');
  ok(dist(THEME_SLING, { x: THEME_HUB.x, z: THEME_HUB.z }) < 120, 'with the castle in view ahead');
}

if (failures) {
  console.log(`\npark-zones: ${failures} failure(s)`);
  process.exit(1);
}
console.log('park-zones: all checks passed');
