// One record of everything that hit something in a launch.
//
// Gameplay, the results card, the challenge counters and Replay Studio all read
// this log, so the four can never tell different stories about the same run:
// every impact is written once, here, with the object's name, the speed it
// arrived at, the damage it did and the bone it broke.
//
// Pure arithmetic and a list: no physics, no DOM, so the counting rules can be
// checked in Node.

/** What was hit. `landing` is the body meeting the ground, a roof or a wall. */
export const IMPACT_KINDS = ['prop', 'vehicle', 'npc', 'critter', 'landing', 'water', 'chain', 'blast'];

const ZERO = Object.freeze({ x: 0, y: 0, z: 0 });

/**
 * Landings, measured from the flight itself: a part that was dropping fast and
 * has suddenly stopped dropping has met the ground, a roof or a wall. A body
 * sliding along the road never triggers it, because a slide does not fall, and
 * a body that only touches down slowly is not a landing worth counting.
 *
 * `step(parts, dt)` is fed the same bodies the physics moves, so the number it
 * reports is the speed the part arrived at.
 */
export function createLandingWatch(options = {}) {
  const minSpeed = options.minSpeed ?? 6.5;
  const cooldown = options.cooldown ?? 0.35;
  const smoothing = options.smoothing ?? 0.5;
  const tracks = new Map();

  function reset() {
    tracks.clear();
  }

  function step(parts = [], dt = 0) {
    const found = [];
    if (!(dt > 0)) return found;
    for (const part of parts) {
      if (!part || !part.body) continue;
      const t = part.body.translation();
      let track = tracks.get(part);
      if (!track) {
        track = { y: t.y, vy: 0, cool: 0 };
        tracks.set(part, track);
        continue; // the first sample is a place, not a speed
      }
      const drop = (track.y - t.y) / dt;
      const was = track.vy;
      track.vy = was * (1 - smoothing) + drop * smoothing;
      track.y = t.y;
      track.cool = Math.max(0, track.cool - dt);
      // was falling hard, and no longer is: something stopped it
      if (was >= minSpeed && track.vy < was * 0.55 && track.cool <= 0) {
        track.cool = cooldown;
        found.push({ part, speed: was });
      }
    }
    return found;
  }

  return { reset, step };
}

/**
 * `minSpeed` is the floor below which a touch is not an impact at all: a body
 * leaning on a wall is not a collision. `merge` is how close two hits on the
 * same thing have to be to be the same contact, counted once.
 */
export function createImpactLog(options = {}) {
  const minSpeed = options.minSpeed ?? 1.4;
  const merge = options.merge ?? 0.12;
  const maxEvents = options.maxEvents ?? 400;

  let events = [];
  let recent = new Map(); // key -> event, for merging one contact
  let startedAt = 0;
  let origin = ZERO;

  function reset({ time = 0, at = ZERO } = {}) {
    events = [];
    recent = new Map();
    startedAt = time;
    origin = at && Number.isFinite(at.x) ? { x: at.x, y: at.y || 0, z: at.z || 0 } : ZERO;
  }

  function keyOf(ev) {
    const what = ev.id || `${ev.part || ''}:${ev.type || ev.surface || ev.name || ''}`;
    return `${ev.kind}:${what}`;
  }

  /**
   * Write one impact. Returns the event, or null when it was too gentle to be
   * one. A contact that arrives twice in the same instant is merged into the
   * first entry and keeps the harder of the two numbers, so nothing is lost and
   * nothing is counted twice.
   */
  function note(ev = {}) {
    const speed = Number.isFinite(Number(ev.speed)) ? Number(ev.speed) : 0;
    // a wreck is logged whatever speed it broke at: the object is gone
    if (speed < minSpeed && ev.destroyed !== true) return null;
    const kind = IMPACT_KINDS.includes(ev.kind) ? ev.kind : 'prop';
    const time = Number.isFinite(ev.time) ? ev.time : 0;
    const key = keyOf({ ...ev, kind });
    const before = recent.get(key);
    if (before && time - before.time <= merge) {
      before.speed = Math.max(before.speed, speed);
      before.strength = Math.max(before.strength, Number(ev.strength) || 0);
      before.damage = Math.max(before.damage, Number(ev.damage) || 0);
      before.points = Math.max(before.points, Number(ev.points) || 0);
      before.multiplier = Math.max(before.multiplier, Number(ev.multiplier) || 1);
      before.fracture = before.fracture || ev.fracture || null;
      before.destroyed = before.destroyed || ev.destroyed === true;
      return before;
    }
    const at = ev.at || ev;
    const event = {
      seq: events.length,
      time,
      kind,
      id: ev.id || null,
      name: ev.name || ev.type || (kind === 'landing' ? (ev.surface || 'GROUND') : kind.toUpperCase()),
      type: ev.type || null,
      part: ev.part || null,
      surface: ev.surface || null,
      speed: Math.round(speed * 100) / 100,
      strength: Number(ev.strength) || 0,
      tier: ev.tier || null,
      rank: Number(ev.rank) || 0,
      damage: Math.max(0, Math.round(Number(ev.damage) || 0)),
      fracture: ev.fracture || null,
      destroyed: ev.destroyed === true,
      points: Math.max(0, Math.round(Number(ev.points) || 0)),
      multiplier: Number(ev.multiplier) || 1,
      combo: Math.max(0, Math.round(Number(ev.combo) || 0)),
      x: Number(at.x) || 0,
      y: Number(at.y) || 0,
      z: Number(at.z) || 0,
    };
    events.push(event);
    recent.set(key, event);
    if (events.length > maxEvents) events.shift();
    return event;
  }

  function list() {
    return events.slice();
  }

  function count(kind) {
    let n = 0;
    for (const e of events) if (e.kind === kind) n += 1;
    return n;
  }

  /** Every bone the log says broke, worst first. */
  function fractures() {
    const bones = [];
    for (const e of events) if (e.fracture && !bones.includes(e.fracture)) bones.push(e.fracture);
    return bones;
  }

  /**
   * What the results card and the challenge counters read: one set of numbers,
   * taken from the same events the HUD showed while the run was happening.
   */
  function summary() {
    const objects = new Set();
    let destroyed = 0;
    let damage = 0;
    let points = 0;
    let bestImpact = 0;
    let bestCombo = 1;
    let vehicles = 0;
    let npcs = 0;
    const byKind = {};
    const named = [];
    for (const e of events) {
      byKind[e.kind] = (byKind[e.kind] || 0) + 1;
      if (e.id) objects.add(e.id);
      if (e.destroyed) destroyed += 1;
      damage += e.damage;
      points += e.points;
      if (e.points > bestImpact) bestImpact = e.points;
      if (e.multiplier > bestCombo) bestCombo = e.multiplier;
      if (e.kind === 'vehicle') vehicles += 1;
      if (e.kind === 'npc') npcs += 1;
      if (named.length < 8 && e.name && !named.includes(e.name)) named.push(e.name);
    }
    return {
      impacts: events.length,
      objects: objects.size,
      destroyed,
      vehicles,
      npcs,
      landings: byKind.landing || 0,
      waters: byKind.water || 0,
      chains: byKind.chain || 0,
      blasts: byKind.blast || 0,
      damage,
      points,
      bestImpact,
      bestCombo,
      fractures: fractures().length,
      bones: fractures(),
      byKind,
      named,
      start: startedAt,
      origin,
    };
  }

  return { reset, note, list, count, summary, fractures };
}
