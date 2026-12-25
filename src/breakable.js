// Breakables: durability, impact damage and the debris a broken object becomes.
//
// A prop only breaks when it is hit hard enough, and weaker hits chip away at its
// durability instead. Damage comes from the impact strength the rest of the game
// already computes (closing speed × prop hardness × body part), so a nudge does
// nothing and a full-power hit takes a crate apart.
//
// Everything here is plain data: what a break looks like (piece sizes, offsets,
// speeds) is returned to the caller, which owns the meshes and the physics bodies.

import { CONFIG } from './config.js';

const cfg = () => CONFIG.breakable;

/** Which kind of breakable a prop type is, or null if it does not break. */
export function kindOf(type) {
  return (cfg().types || {})[type] || null;
}

export function profileOf(kind) {
  return (cfg().kinds || {})[kind] || null;
}

/** Damage a hit of this strength does. Below the minimum it does nothing at all. */
export function damageFrom(kind, strength) {
  const profile = profileOf(kind);
  if (!profile || !Number.isFinite(strength)) return 0;
  const over = strength - profile.minStrength;
  return over > 0 ? over : 0;
}

/** A tiny deterministic generator so a break looks the same twice in a test. */
function rng(seed) {
  let s = (seed | 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const WOOD_COLORS = [0xa9784a, 0x9a6b3f, 0xb2865a, 0x8d6136];
const PANEL_COLORS = [0xe8e2d4, 0xd7d0bf, 0xf0ebdf];

/**
 * The pieces a broken object turns into, in the object's own local space.
 * Each piece: offset (x,y,z), size, colour, launch velocity, spin, life, density.
 */
export function pieceSpec(kind, { strength = 1, seed = 1, color = null, pane: paneSize = null, span: spanSize = null } = {}) {
  const profile = profileOf(kind);
  if (!profile) return [];
  const rand = rng(seed + Math.round(strength * 100));
  const burst = Math.min(2.4, Math.max(0.6, strength)) * 1.6;
  const pieces = [];

  if (kind === 'wood') {
    // planks, battens and a couple of blocky chunks: a crate coming apart
    const shapes = [
      [0.78, 0.09, 0.3, 0.9],
      [0.78, 0.09, 0.3, 0.9],
      [0.56, 0.09, 0.34, 0.75],
      [0.56, 0.09, 0.26, 0.7],
      [0.3, 0.26, 0.3, 0.6],
      [0.26, 0.26, 0.24, 0.55],
      [0.62, 0.07, 0.14, 0.5],
    ];
    for (let i = 0; i < (profile.pieces || shapes.length); i += 1) {
      const shape = shapes[i % shapes.length];
      const a = (i / shapes.length) * Math.PI * 2 + rand() * 0.7;
      pieces.push({
        x: Math.cos(a) * 0.22 * rand() + (rand() - 0.5) * 0.24,
        y: (rand() - 0.5) * 0.5,
        z: Math.sin(a) * 0.22 * rand() + (rand() - 0.5) * 0.24,
        size: [shape[0], shape[1], shape[2]],
        color: color ?? WOOD_COLORS[i % WOOD_COLORS.length],
        vx: Math.cos(a) * burst * shape[3],
        vz: Math.sin(a) * burst * shape[3],
        vy: burst * (0.55 + rand() * 0.75),
        push: 1,
        spin: 6 + rand() * 8,
        life: 7 + rand() * 3,
        density: 2.2,
      });
    }
    return pieces;
  }

  if (kind === 'panel') {
    // a barrier splits into its boards and stands
    const shapes = [
      [0.92, 0.5, 0.1, -0.5, 0.3],
      [0.92, 0.5, 0.1, 0.5, 0.3],
      [0.16, 0.5, 0.12, -0.5, -0.28],
      [0.16, 0.5, 0.12, 0.5, -0.28],
    ];
    for (let i = 0; i < Math.min(profile.pieces || shapes.length, shapes.length); i += 1) {
      const [w, h, d, ox, oy] = shapes[i];
      pieces.push({
        x: ox,
        y: oy,
        z: 0,
        size: [w, h, d],
        color: color ?? PANEL_COLORS[i % PANEL_COLORS.length],
        vx: ox * 2.2 * burst * 0.5,
        vz: (rand() - 0.5) * burst,
        vy: burst * (0.4 + rand() * 0.5),
        push: 0.8,
        spin: 5 + rand() * 6,
        life: 7 + rand() * 3,
        density: 2.6,
      });
    }
    return pieces;
  }

  if (kind === 'sign') {
    // A painted board on two posts. The board comes away in flat shards that keep
    // its colour, the posts snap into lengths and the cap rail goes with them, so
    // the wreck still reads as the sign it was and not as a pile of planks.
    const span = Math.max(1.2, spanSize || 2.4);
    const board = color ?? 0x2f8fa8;
    const shards = [
      [0.36, 0.44, 0.05, -0.62, 0.36],
      [0.3, 0.36, 0.05, -0.2, 0.3],
      [0.38, 0.42, 0.05, 0.26, 0.34],
      [0.28, 0.3, 0.05, 0.66, 0.26],
      [0.26, 0.24, 0.05, 0.02, -0.12],
    ];
    const wide = Math.min(1.7, Math.max(0.75, span * 0.42));
    for (let i = 0; i < shards.length; i += 1) {
      const [w, h, d, ox, oy] = shards[i];
      const a = (i / shards.length) * Math.PI * 2 + rand() * 0.6;
      pieces.push({
        x: ox * span * 0.5,
        y: Math.min(1.2, span * 0.2) + oy * 0.9,
        z: (rand() - 0.5) * 0.06,
        size: [w * wide, h, d],
        color: i === 4 ? PANEL_COLORS[0] : board,
        vx: Math.cos(a) * burst * 0.45 + ox * 1.8,
        vz: Math.sin(a) * burst * 0.45 + 0.9,
        vy: burst * (0.5 + rand() * 0.6),
        push: 1,
        spin: 5 + rand() * 7,
        life: 8 + rand() * 3,
        density: 1.6,
      });
    }
    // the two posts, each snapped into a length that still stands where it was
    for (const sx of [-1, 1]) {
      pieces.push({
        x: sx * span * 0.4,
        y: -Math.min(1.1, span * 0.22),
        z: 0,
        size: [0.12, Math.min(1.5, span * 0.34), 0.12],
        color: 0xe8e2d4,
        vx: sx * burst * 0.5,
        vz: (rand() - 0.5) * burst * 0.4,
        vy: burst * (0.2 + rand() * 0.3),
        push: 0.7,
        spin: 4 + rand() * 5,
        life: 9 + rand() * 3,
        density: 2.4,
      });
    }
    // and the cap rail off the top
    pieces.push({
      x: 0,
      y: Math.min(1.35, span * 0.24) + 0.3,
      z: 0,
      size: [Math.min(2.6, span * 0.9), 0.08, 0.16],
      color: 0x2b3a3f,
      vx: (rand() - 0.5) * burst,
      vz: burst * 0.5,
      vy: burst * (0.7 + rand() * 0.5),
      push: 0.9,
      spin: 6 + rand() * 6,
      life: 8 + rand() * 3,
      density: 2.0,
    });
    return pieces;
  }

  if (kind === 'glass') {
    // A pane shatters where it was hit: the whole sheet is tiled into small
    // shards, so a big window comes apart into visibly more pieces than a small
    // one, and the shards start spread across the glass instead of bunched in
    // the middle. Nothing survives a hit, so this is where the damage reads.
    const pane = paneSize || { w: 2.4, h: 2.0 };
    const cap = Math.max(4, profile.pieces || 40);
    const CELL = 0.42;
    let cols = Math.max(2, Math.round(pane.w / CELL));
    let rows = Math.max(2, Math.round(pane.h / CELL));
    while (cols * rows > cap && (cols > 2 || rows > 2)) {
      if (cols >= rows && cols > 2) cols -= 1;
      else if (rows > 2) rows -= 1;
      else cols -= 1;
    }
    const cw = pane.w / cols;
    const ch = pane.h / rows;
    const reach = Math.max(0.6, Math.hypot(pane.w, pane.h) * 0.5);
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const px = -pane.w / 2 + (col + 0.5) * cw + (rand() - 0.5) * cw * 0.3;
        const py = -pane.h / 2 + (row + 0.5) * ch + (rand() - 0.5) * ch * 0.3;
        const a = Math.atan2(py, px) + (rand() - 0.5) * 0.5;
        const out = 0.35 + Math.min(1, Math.hypot(px, py) / reach) * 0.9;
        const shrink = 0.72 + rand() * 0.24;
        pieces.push({
          x: px,
          y: py,
          z: (rand() - 0.5) * 0.05,
          size: [cw * shrink, ch * shrink, 0.05],
          // a few frosted shards keep the burst from reading as one flat colour
          color: color ?? (rand() < 0.22 ? 0xe8f8ff : 0xc9edf8),
          vx: Math.cos(a) * burst * out * 1.35,
          vz: Math.sin(a) * burst * out * 0.75,
          vy: burst * out * (0.35 + rand() * 0.6),
          push: 0.55,
          spin: 7 + rand() * 11,
          life: 8,
          density: 1.8,
        });
      }
    }
    return pieces;
  }

  return pieces;
}

/**
 * One breakable object's state, kept for the whole level. Each prop carries its own
 * damage; the system only enforces the per-launch break budget and answers the
 * questions the game asks ("is this broken?", "what does it become?").
 */
export function createBreakables(options = {}) {
  const referenceSpeed = Number(options.referenceSpeed) || CONFIG.score.referenceSpeed;
  const state = new Map(); // prop.id -> { kind, hp, max, broken }
  let breaks = 0;
  let clock = 0;

  /** damage with the chain cooldown applied, so a resting pile stays quiet */
  function chip(prop, strength, dirX, dirZ) {
    if (!prop || prop.broken) return null;
    if (clock - (prop.lastChip ?? -99) < cfg().chainCooldown) return null;
    prop.lastChip = clock;
    return hit(prop, strength, dirX, dirZ);
  }

  function hit(prop, strength, dirX = 0, dirZ = 0) {
    const s = prop && state.get(prop.id);
    if (!s || s.broken) return null;
    const damage = damageFrom(s.kind, strength);
    if (damage <= 0) return { prop, kind: s.kind, damage: 0, hp: s.hp, broke: false, strength, dirX, dirZ };
    s.hp -= damage;
    if (s.hp > 0) return { prop, kind: s.kind, damage, hp: s.hp, broke: false, strength, dirX, dirZ };
    if (breaks >= cfg().maxBreaksPerLaunch) {
      // budget spent: it stays cracked but standing, so the frame rate stays honest
      s.hp = 0.001;
      return { prop, kind: s.kind, damage, hp: s.hp, broke: false, capped: true, strength, dirX, dirZ };
    }
    breaks += 1;
    s.broken = true;
    s.hp = 0;
    return { prop, kind: s.kind, damage, hp: 0, broke: true, strength, dirX, dirZ };
  }

  return {
    step(dt) {
      clock += dt;
    },

    register(prop) {
      if (!prop || !prop.id) return null;
      const kind = kindOf(prop.type);
      if (!kind) return null;
      const profile = profileOf(kind);
      state.set(prop.id, { kind, hp: profile.hp, max: profile.hp, broken: false });
      return kind;
    },

    kindOf,

    isBreakable(prop) {
      return !!prop && !!state.get(prop.id);
    },

    isBroken(prop) {
      const s = prop && state.get(prop.id);
      return !!s && s.broken;
    },

    /** Remaining durability, 0..1, for anyone who wants to show a cracked prop. */
    health(prop) {
      const s = prop && state.get(prop.id);
      return s ? Math.max(0, s.hp / s.max) : 1;
    },

    /**
     * Land a hit. Returns null if the prop is not breakable or is already broken,
     * otherwise { prop, kind, damage, hp, broke }. Damage under the threshold is 0
     * and changes nothing, so a weak bump never destroys anything.
     */
    hit(prop, strength) {
      return hit(prop, strength);
    },

    /**
     * Prop into prop: a crate that lands on another crate can break it. Uses each
     * prop's last measured velocity, needs a real collision speed, and cools down
     * per prop so a settled pile never damages itself.
     */
    chain(a, b) {
      if (!a || !b || a === b || a.broken || b.broken) return [];
      const speed = Math.hypot(a.prev.x - b.prev.x, a.prev.y - b.prev.y, a.prev.z - b.prev.z);
      if (speed < cfg().chainMinSpeed) return [];
      const strength = (speed / referenceSpeed) * 1.25;
      const dx = a.prev.x - b.prev.x;
      const dz = a.prev.z - b.prev.z;
      const out = [];
      const ra = chip(a, strength, -dx, -dz);
      if (ra && ra.damage > 0) out.push(ra);
      const rb = chip(b, strength, dx, dz);
      if (rb && rb.damage > 0) out.push(rb);
      return out;
    },

    /** A flying chunk of debris chips a prop, but only if it is really moving. */
    debrisHit(prop, speed) {
      if (!prop || prop.broken) return null;
      if (!(speed >= cfg().debrisMinSpeed)) return null;
      const over = (speed - cfg().debrisMinSpeed) / cfg().debrisMinSpeed;
      const strength = Math.min(2, 0.5 + over * cfg().debrisChipGain);
      return chip(prop, strength, 0, 1);
    },

    /** The debris a prop becomes, in its own local space. Glass carries the pane's
     *  real size so a wide window shatters into more (and smaller) shards. */
    piecesFor(prop, opts = {}) {
      const s = prop && state.get(prop.id);
      if (!s) return [];
      let pane;
      let span;
      const box = prop.boxes && prop.boxes[0] && prop.boxes[0].half;
      if (s.kind === 'glass' && box && box.x > 0 && box.y > 0) pane = { w: box.x * 2, h: box.y * 2 };
      // a sign carries its own width, so a wide zone board breaks into wider shards
      if (s.kind === 'sign' && prop.half && prop.half.x > 0) span = prop.half.x * 2;
      return pieceSpec(s.kind, { seed: prop.id.length * 97 + (opts.seed || 0), pane, span, ...opts });
    },

    breakCount: () => breaks,
    maxBreaks: () => cfg().maxBreaksPerLaunch,

    /** A new throw gets a fresh break budget, but the damage already done stays. */
    resetBudget() {
      breaks = 0;
    },

    /** The level restarting puts every object back together. */
    restore() {
      breaks = 0;
      for (const s of state.values()) {
        s.hp = s.max;
        s.broken = false;
      }
    },
  };
}
