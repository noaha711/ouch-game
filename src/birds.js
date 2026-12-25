// The flock overhead: birds cross the street on their own wandering loops, high
// enough to read against the sky and low enough to reach in a good arc. They are
// drawn, not simulated -- no rigid bodies, no colliders -- so a launch through the
// flock costs nothing until it actually connects, which is a single swept-sphere
// test against the flyer's body parts.
//
// Every bird owns a closed spline through a handful of random waypoints over the
// road; when it finishes a lap it picks a fresh track, so no two passes are the
// same and there is always something new to lead.

import * as THREE from 'three';

const TAU = Math.PI * 2;
const BODY_MAT = new THREE.MeshLambertMaterial({ color: 0xe8edf1 });
const WING_MAT = new THREE.MeshLambertMaterial({ color: 0x9fabb5 });
const BEAK_MAT = new THREE.MeshLambertMaterial({ color: 0xe2a13c });

/** One low-poly gull: body, head and beak in one shape, two wings on pivots. */
function buildBird() {
  const g = new THREE.Group();

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.15, 0.17), BODY_MAT);
  g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.14, 0.14), BODY_MAT);
  head.position.set(0.3, 0.06, 0);
  g.add(head);
  const beak = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.05), BEAK_MAT);
  beak.position.set(0.42, 0.03, 0);
  g.add(beak);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.2), WING_MAT);
  tail.position.set(-0.35, 0.02, 0);
  g.add(tail);

  // the wings are the only animated parts: a pivot at the shoulder each
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(0.03, 0.04, side * 0.08);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.56), WING_MAT);
    wing.position.set(-0.04, 0, side * 0.27);
    wing.rotation.x = side * 0.08;
    pivot.add(wing);
    g.add(pivot);
    wings.push({ pivot, side });
  }

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  return { group: g, wings };
}

/** A closed loop through random waypoints over the road, so every lap differs. */
function randomTrack() {
  const cx = -20 + Math.random() * 112;          // anywhere over the street
  const cz = -5 + Math.random() * 10;
  const spreadX = 12 + Math.random() * 26;
  const spreadZ = 5 + Math.random() * 5;
  const baseY = 7 + Math.random() * 10;
  const points = [];
  const n = 6;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU + (Math.random() - 0.5) * 0.5;
    const r = 0.62 + Math.random() * 0.45;
    points.push(new THREE.Vector3(
      THREE.MathUtils.clamp(cx + Math.cos(a) * spreadX * r, -28, 94),
      THREE.MathUtils.clamp(baseY + Math.sin(a * 2) * 3.2 + Math.random() * 2.2, 6, 19),
      THREE.MathUtils.clamp(cz + Math.sin(a) * spreadZ * r, -9.5, 9.5)
    ));
  }
  const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.45);
  return curve;
}

/** Distance from a point to a segment: how a fast body is swept, not sampled. */
function segmentDistance(a, b, p) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / len2)) : 0;
  const dx = apx - abx * t;
  const dy = apy - aby * t;
  const dz = apz - abz * t;
  return Math.hypot(dx, dy, dz);
}

export function createBirds(scene, { count = 9, hitRadius = 1.2, points = 3000 } = {}) {
  const birds = [];
  const prev = new Map();

  for (let i = 0; i < count; i += 1) {
    const { group, wings } = buildBird();
    // a shade larger than life: at 15-25 m a true-scale gull is a speck to aim at
    group.scale.setScalar(1.45);
    scene.add(group);
    const curve = randomTrack();
    const b = {
      mesh: group,
      wings,
      curve,
      len: Math.max(8, curve.getLength()),
      u: Math.random(),
      speed: 6.5 + Math.random() * 5,
      flap: Math.random() * TAU,
      flapRate: 7 + Math.random() * 4,
      startle: 0,
      down: false,
      downFor: 0,
      vel: { x: 0, y: 0, z: 0 },
      spin: 0,
      lastHit: -99,
      points,
      time: Math.random() * 20,
      phase: Math.random() * TAU,
    };
    group.position.copy(curve.getPointAt(b.u));
    birds.push(b);
  }

  /** Put a bird on a fresh track, back in the air. */
  function respawn(b) {
    b.curve = randomTrack();
    b.len = Math.max(8, b.curve.getLength());
    b.u = Math.random();
    b.speed = 6.5 + Math.random() * 5;
    b.down = false;
    b.downFor = 0;
    b.startle = 0;
    b.spin = 0;
    b.phase = Math.random() * TAU;
    b.mesh.visible = true;
    b.mesh.position.copy(b.curve.getPointAt(b.u));
    b.mesh.rotation.set(0, 0, 0);
  }

  /** Knocked out of the sky: it tumbles down, then comes back on a new track. */
  function knockDown(b, vx, vy, vz) {
    if (b.down) return;
    b.down = true;
    b.downFor = 2.4 + Math.random() * 0.8;
    b.vel = { x: vx * 0.4 + (Math.random() - 0.5) * 2, y: Math.max(1.5, Math.abs(vy) * 0.3), z: vz * 0.4 + (Math.random() - 0.5) * 2 };
    b.spin = (Math.random() - 0.5) * 9;
    // its neighbours bolt: the rest of the flock wheels away from the hit
    for (const other of birds) {
      if (other === b || other.down) continue;
      if (other.mesh.position.distanceTo(b.mesh.position) < 9) other.startle = 1.6;
    }
  }

  function update(dt) {
    for (const b of birds) {
      if (b.down) {
        b.vel.y -= 15 * dt;
        const p = b.mesh.position;
        p.x += b.vel.x * dt;
        p.y += b.vel.y * dt;
        p.z += b.vel.z * dt;
        b.mesh.rotation.z += b.spin * dt;
        b.mesh.rotation.x += b.spin * 0.5 * dt;
        for (const w of b.wings) w.pivot.rotation.x = w.side * (0.9 + Math.sin(b.flap * 3) * 0.5);
        b.flap += dt * 18;
        if (p.y <= 0.3) {
          p.y = 0.28;
          b.vel.x *= 0.4;
          b.vel.z *= 0.4;
          b.vel.y = 0;
          b.spin *= 0.85;
        }
        b.downFor -= dt;
        if (b.downFor <= 0) respawn(b);
        continue;
      }

      if (b.startle > 0) b.startle = Math.max(0, b.startle - dt);
      const rush = 1 + b.startle * 0.8;
      b.u = (b.u + (b.speed * rush * dt) / b.len) % 1;
      b.time += dt;
      // the loop is fixed but the bird never quite flies the same line twice:
      // a slow wander is layered on top of the spline
      const p = b.curve.getPointAt(b.u);
      p.x += Math.sin(b.time * 0.23 + b.phase) * 2.2;
      p.y += Math.sin(b.time * 0.31 + b.phase * 2) * 0.9;
      p.z += Math.cos(b.time * 0.19 + b.phase) * 1.8;
      b.mesh.position.copy(p);

      // heading from a point just ahead, plus a bank into the turn
      const ahead = b.curve.getPointAt((b.u + 0.012) % 1);
      const dx = ahead.x - p.x;
      const dz = ahead.z - p.z;
      const yaw = Math.atan2(-dz, dx);
      b.mesh.rotation.set(0, yaw, 0);
      b.mesh.rotation.x = Math.atan2(-(ahead.y - p.y), Math.hypot(dx, dz) + 0.001) * 0.7;
      b.mesh.rotation.z = Math.sin(b.flap * 0.4) * 0.12;

      b.flap += dt * b.flapRate * rush;
      const swing = Math.sin(b.flap) * (0.62 + b.startle * 0.25);
      for (const w of b.wings) w.pivot.rotation.x = w.side * swing;
    }
  }

  /**
   * Swept test against the flyer: every body part's move this frame is treated as
   * a segment, so a 40 m/s launch cannot tunnel straight through a bird.
   */
  function checkHits(ragdoll) {
    const hits = [];
    if (!ragdoll || !ragdoll.parts) return hits;
    for (const part of ragdoll.parts) {
      const t = part.body.translation();
      const p = prev.get(part);
      if (!p) {
        prev.set(part, { x: t.x, y: t.y, z: t.z });
        continue;
      }
      // A teleport (the flyer snapped back to the sling between turns) is not a
      // 40 m sweep through the sky: only real frame-sized moves can hit a bird.
      const move = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z);
      if (move > 3) {
        p.x = t.x;
        p.y = t.y;
        p.z = t.z;
        continue;
      }
      for (const b of birds) {
        if (b.down) continue;
        const c = b.mesh.position;
        // cheap reject on the box, then the real swept distance
        if (Math.abs(c.x - e(t.x, p.x)) > 2.4 || Math.abs(c.y - e(t.y, p.y)) > 2.4) continue;
        if (segmentDistance(p, t, c) > hitRadius) continue;
        hits.push({ bird: b, x: c.x, y: c.y, z: c.z, vx: t.x - p.x, vy: t.y - p.y, vz: t.z - p.z });
        knockDown(b, t.x - p.x, t.y - p.y, t.z - p.z);
      }
      p.x = t.x;
      p.y = t.y;
      p.z = t.z;
    }
    return hits;
  }

  function reset() {
    prev.clear();
    for (const b of birds) respawn(b);
  }

  return { birds, update, checkHits, reset, points, hitRadius };
}

/** Middle of two numbers, written out so the reject test stays readable. */
function e(a, b) {
  return (a + b) * 0.5;
}
